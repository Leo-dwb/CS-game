import { arenas } from '../shared/arenas.js'
import { tickRate, sampleStep } from '../shared/demo.js'
import { overviews } from '../shared/overview.js'

export function project(map, x, y, z) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  const [left, top, scale] = overviews[map]
  return [
    Math.round((x - left) / scale),
    Math.round((top - y) / scale),
    map === 'de_nuke' && z < -495 ? 1 : 0,
  ]
}

const effects = {
  smokegrenade_detonate: ['smoke', 'smokegrenade_expired', 20],
  inferno_startburn: ['fire', 'inferno_expire', 7],
  flashbang_detonate: ['flash', null, 0.65],
  hegrenade_detonate: ['he', null, 0.65],
}
const bombs = { bomb_planted: 'plant', bomb_defused: 'defuse', bomb_exploded: 'explode' }
// Sample these changes at the event tick without adding entries to the kill feed.
const statusEvents = [
  'item_pickup',
  'item_remove',
  'bomb_pickup',
  'bomb_dropped',
  'item_purchase',
  'player_hurt',
]
const eventTypes = [
  'round_start',
  'round_freeze_end',
  'round_end',
  'player_death',
  ...Object.keys(bombs),
  ...Object.keys(effects),
  ...statusEvents,
  'smokegrenade_expired',
  'grenade_thrown',
  'weapon_fire',
  'molotov_detonate',
  'inferno_extinguish',
  'inferno_expire',
]

export function splitRounds(events) {
  const live = events.filter((e) => !e.is_warmup_period).sort((a, b) => a.tick - b.tick)
  const rounds = []
  let current
  for (const e of live) {
    if (e.event_name === 'round_start' || e.event_name === 'round_freeze_end') {
      current = { start: e.tick, events: [], frozen: e.event_name === 'round_start' }
    } else if (current && e.event_name === 'round_end') {
      // A surrender can end the game in freeze time without a playable round.
      if (!current.frozen || current.events.some((v) => !statusEvents.includes(v.event_name))) {
        const prev = rounds.at(-1)
        if (prev) prev.end = Math.min(prev.end, current.start - 1)
        rounds.push({ ...current, end: e.tick + 2 * tickRate, winner: e.winner })
      }
      current = null
    } else if (current) current.events.push(e)
  }
  return rounds.filter((r) => r.end > r.start)
}

// Some demos only identify the thrower at detonation. Prefer the recorded
// weapon over team because a player can pick up an enemy grenade.
const fireWeapon = /^(weapon_)?(molotov|incgrenade)$/
function fireType(events, burn) {
  const detonation = events
    .filter((e) => e.event_name === 'molotov_detonate' && Math.abs(e.tick - burn.tick) <= 2)
    .map((e) => ({ e, distance: Math.hypot(e.x - burn.x, e.y - burn.y, (e.z ?? 0) - (burn.z ?? 0)) }))
    .filter((d) => d.distance <= 64)
    .sort((a, b) => a.distance - b.distance)[0]?.e
  const owner = burn.user_steamid && burn.user_steamid !== '0' ? burn : (detonation ?? burn)
  const thrown =
    owner.user_steamid &&
    owner.user_steamid !== '0' &&
    events.findLast(
      (e) =>
        (e.event_name === 'grenade_thrown' || e.event_name === 'weapon_fire') &&
        e.user_steamid === owner.user_steamid &&
        e.tick <= owner.tick &&
        owner.tick - e.tick <= 4 * tickRate &&
        fireWeapon.test(e.weapon),
    )
  const ct = thrown ? thrown.weapon.endsWith('incgrenade') : (owner.user_team_num ?? burn.user_team_num) === 3
  return ct ? 'incendiary' : 'fire'
}

function timeline(round, map, identify) {
  const events = [],
    areas = []
  let plant
  for (const e of round.events) {
    if (
      statusEvents.includes(e.event_name) ||
      ['grenade_thrown', 'weapon_fire', 'molotov_detonate'].includes(e.event_name)
    )
      continue
    const tick = e.tick
    const point = project(map, e.user_X, e.user_Y, e.user_Z)
    const user = identify(e.user_steamid, e.user_name)
    if (e.event_name === 'player_death') {
      const killer = identify(e.attacker_steamid, e.attacker_name)
      const enemy = killer != null && user !== killer && e.attacker_team_num !== e.user_team_num
      events.push({
        type: 'death',
        tick,
        user,
        killer,
        enemy,
        point,
        from: project(map, e.attacker_X, e.attacker_Y, e.attacker_Z),
        weapon: e.weapon,
        headshot: e.headshot,
      })
    } else if (bombs[e.event_name]) {
      const type = bombs[e.event_name]
      if (type === 'plant') plant = point
      events.push({ type, tick, user, point: plant || (type === 'explode' ? null : point) })
    } else if (effects[e.event_name]) {
      const center = project(map, e.x, e.y, e.z)
      if (!center) continue
      const [kind, expire, seconds] = effects[e.event_name]
      const type = kind === 'fire' ? fireType(round.events, e) : kind
      const stop =
        expire &&
        round.events.find(
          (v) =>
            (v.event_name === expire || (kind === 'fire' && v.event_name === 'inferno_extinguish')) &&
            v.entityid === e.entityid &&
            v.tick >= tick,
        )
      areas.push({ type, tick, point: center, end: stop?.tick ?? tick + seconds * tickRate })
    }
  }
  const kills = events.filter((e) => e.enemy)
  if (kills.length) kills[0].first = true
  for (const kill of kills) {
    kill.traded = kills.some(
      (e) => e.user === kill.killer && e.tick >= kill.tick && e.tick - kill.tick <= 5 * tickRate,
    )
  }
  return { events, areas }
}

const projectiles = {
  CSmokeGrenadeProjectile: 'smoke',
  CFlashbangProjectile: 'flash',
  CHEGrenadeProjectile: 'he',
  CMolotovProjectile: 'fire',
  CIncendiaryGrenadeProjectile: 'fire',
  CDecoyProjectile: 'decoy',
}

// Smoke and HE entities can remain in the demo long after detonation.
// Molotov projectiles disappear on impact and spawn a different fire entity.
export function grenadeTracks(rows, rounds, map, onRelease) {
  const tracks = rounds.map(() => [])
  const active = new Map()
  let index = 0
  rows.sort((a, b) => a.tick - b.tick)
  for (const row of rows) {
    const { tick, grenade_entity_id: id, grenade_type } = row
    const type = projectiles[grenade_type]
    if (!type || id == null || !Number.isFinite(tick)) continue
    while (index + 1 < rounds.length && tick >= rounds[index + 1].start) {
      index++
      active.clear()
    }
    const round = rounds[index]
    if (tick < round.start || tick > round.end) continue
    const point = project(map, row.x, row.y, row.z)
    if (!point) continue
    let current = active.get(id)
    if (!current || current.type !== type || tick - current.last > sampleStep) {
      const impact =
        type === 'fire'
          ? null
          : round.events.find(
              (e) => e.entityid === id && e.tick >= tick && effects[e.event_name]?.[0] === type,
            )
      current = { type, last: tick, impact: impact?.tick, samples: [] }
      active.set(id, current)
      tracks[index].push(current)
      onRelease?.(index, row, type)
    }
    current.last = tick
    if (current.impact != null && tick > current.impact) continue
    const samples = current.samples
    const prev = samples.at(-1)
    if (prev && (prev[0] === tick || point.every((v, i) => v === prev[i + 1]))) continue
    samples.push([tick, ...point])
  }
  return tracks.map((list) =>
    list
      .filter((t) => t.samples.length > 1)
      .map(({ type, samples, impact, last }) => ({
        type,
        samples,
        end:
          impact != null && impact <= last + sampleStep
            ? impact
            : Math.min(last + 1, samples.at(-1)[0] + sampleStep),
      })),
  )
}

// Source 2 item definition IDs.
const primaryWeapons = {
  7: 'AK-47',
  8: 'AUG',
  9: 'AWP',
  10: 'FAMAS',
  11: 'G3SG1',
  13: 'Galil AR',
  14: 'M249',
  16: 'M4A4',
  17: 'MAC-10',
  19: 'P90',
  23: 'MP5-SD',
  24: 'UMP-45',
  25: 'XM1014',
  26: 'PP-Bizon',
  27: 'MAG-7',
  28: 'Negev',
  29: 'Sawed-Off',
  33: 'MP7',
  34: 'MP9',
  35: 'Nova',
  38: 'SCAR-20',
  39: 'SG 553',
  40: 'SSG 08',
  60: 'M4A1-S',
}
const pistols = {
  1: 'Desert Eagle',
  2: 'Dual Berettas',
  3: 'Five-SeveN',
  4: 'Glock-18',
  30: 'Tec-9',
  32: 'P2000',
  36: 'P250',
  61: 'USP-S',
  63: 'CZ75-Auto',
  64: 'R8 Revolver',
}
function sidearmOrKnife(items, team) {
  const pistol = items.find((id) => pistols[id])
  if (pistol != null) return pistols[pistol]
  const knife = items.find((id) => id === 42 || id === 59 || (id >= 500 && id <= 526))
  if (knife == null) return null
  return knife === 59 || (knife !== 42 && team === 2) ? 'knife_t' : 'knife'
}

// Keep duplicate entries for a pair of flashes.
const utilityKinds = {
  43: 'flash',
  44: 'he',
  45: 'smoke',
  46: 'fire',
  47: 'decoy',
  48: 'incendiary',
  49: 'c4',
}
function inventory(items, defuser) {
  if (!Array.isArray(items)) return null
  const bag = items.map((id) => utilityKinds[id]).filter(Boolean)
  if (defuser) bag.push('kit')
  return bag
}

// The last grenade entity can linger in the player's inventory during the
// throw animation. Compare with the tick before release to avoid double
// subtraction when one of two flashes has already left the inventory.
function reconcileThrow(samples, tick, type, pickup) {
  const i = samples.findIndex((s) => s[0] === tick)
  if (i < 1 || samples[i - 1][0] !== tick - 1) return
  const before = samples[i - 1][7]
  if (!before) return
  const kind = type === 'fire' && before.includes('incendiary') ? 'incendiary' : type
  const count = before.filter((item) => item === kind).length
  if (!count) return
  for (let j = i; j < samples.length && samples[j][0] < Math.min(tick + tickRate / 2, pickup); j++) {
    const bag = samples[j][7]
    if (!bag || bag.filter((item) => item === kind).length !== count) break
    bag.splice(bag.indexOf(kind), 1)
  }
}

export function decodeDemo(parser, data) {
  const map = parser.parseHeader(data).map_name?.split('/').pop()
  const arena = arenas.find((m) => 'de_' + m.slug === map)
  if (!arena || !overviews[map])
    return { error: '暂不支持这张地图（' + (map || '未知') + '），请使用图池内的录像。' }
  const rounds = splitRounds(
    parser
      .parseEvents(data, eventTypes, ['X', 'Y', 'Z', 'team_num'], ['is_warmup_period'])
      .filter((e) => e.event_name !== 'weapon_fire' || fireWeapon.test(e.weapon)),
  )
  if (!rounds.length) return { error: '没有找到完整的比赛回合，请使用 CS2 比赛录像。' }
  const wanted = new Set()
  for (const r of rounds) {
    if (r.end - r.start > 15 * 60 * tickRate || r.start < 0) return { error: '录像回合时间异常。' }
    for (let t = r.start; t < r.end; t += sampleStep) wanted.add(t)
    wanted.add(r.end)
    for (const e of r.events) {
      if (e.event_name === 'player_death' || bombs[e.event_name] || statusEvents.includes(e.event_name))
        wanted.add(e.tick)
    }
    if (wanted.size > 80000) return { error: '录像过长，请使用单场比赛录像。' }
  }
  // Older recordings can still be reviewed when projectile positions are unavailable.
  let grenades = []
  try {
    grenades = parser.parseGrenades?.(data, [], false) ?? []
  } catch {
    // Keep player tracks and detonation events.
  }
  const releases = rounds.map(() => [])
  const throws = grenadeTracks(grenades, rounds, map, (index, { tick, steamid, name }, type) => {
    if (tick <= rounds[index].start) return
    wanted.add(tick - 1)
    wanted.add(tick)
    releases[index].push({ tick, steamid, name, type })
  })
  if (wanted.size > 80000) return { error: '录像过长，请使用单场比赛录像。' }
  const rows = parser.parseTicks(
    data,
    [
      'X',
      'Y',
      'Z',
      'yaw',
      'team_num',
      'health',
      'is_alive',
      'active_weapon_name',
      'inventory_as_ids',
      'has_defuser',
      'balance',
      'armor_value',
      'has_helmet',
      'kills_total',
      'deaths_total',
    ],
    [...wanted].sort((a, b) => a - b),
    null,
    true,
  )
  const ids = new Map(),
    names = []
  const playerKey = (steam, name) => (steam && steam !== '0' ? steam : 'bot:' + name)
  function identify(steam, name) {
    if (!name && (!steam || steam === '0')) return null
    const key = playerKey(steam, name)
    if (!ids.has(key)) {
      ids.set(key, names.length)
      names.push(name || '未知选手')
    }
    return ids.get(key)
  }

  // Keep each player's track separate so a disconnect never shifts other players' IDs.
  const tracks = rounds.map(() => new Map())
  let index = 0
  for (let i = 0; i < rows.tick.length; i++) {
    const tick = rows.tick[i]
    while (index > 0 && tick < rounds[index].start) index--
    while (index + 1 < rounds.length && tick >= rounds[index + 1].start) index++
    const team = rows.team_num[i]
    if (tick < rounds[index].start || tick > rounds[index].end || (team !== 2 && team !== 3)) continue
    const point = project(map, rows.X[i], rows.Y[i], rows.Z[i])
    const id = identify(rows.steamid[i], rows.name[i])
    if (!point || id == null) continue
    const track = tracks[index]
    if (!track.has(id)) track.set(id, { id, team, samples: [] })
    const hp = rows.is_alive[i] ? rows.health[i] : 0
    const items = rows.inventory_as_ids?.[i]
    const primary = hp && Array.isArray(items) ? items.find((id) => primaryWeapons[id]) : null
    const bag = hp ? inventory(items, rows.has_defuser?.[i]) : []
    track
      .get(id)
      .samples.push([
        tick,
        ...point,
        Math.round(rows.yaw[i] || 0),
        hp,
        rows.active_weapon_name[i],
        bag,
        rows.balance?.[i] ?? null,
        rows.armor_value?.[i] ?? null,
        rows.has_helmet?.[i] ?? null,
        rows.kills_total?.[i] ?? null,
        rows.deaths_total?.[i] ?? null,
        primaryWeapons[primary] ?? null,
        hp && primary == null && Array.isArray(items) ? sidearmOrKnife(items, rows.team_num[i]) : null,
      ])
  }
  const replay = rounds.flatMap((r, i) => {
    const players = [...tracks[i].values()]
    if (!players.length) return []
    for (const p of players) p.samples.sort((a, b) => a[0] - b[0])
    for (const { tick, steamid, name, type } of releases[i]) {
      const owner = tracks[i].get(ids.get(playerKey(steamid, name)))
      if (!owner) continue
      const pickup = r.events.find(
        (e) =>
          e.event_name === 'item_pickup' &&
          e.tick > tick &&
          playerKey(e.user_steamid, e.user_name) === playerKey(steamid, name) &&
          (utilityKinds[e.defindex] === type || (type === 'fire' && e.defindex === 48)),
      )
      reconcileThrow(owner.samples, tick, type, pickup?.tick ?? Infinity)
    }
    const end = Math.max(...players.map((p) => p.samples.at(-1)[0]))
    if (end <= r.start) return []
    return [
      { start: r.start, end, winner: r.winner, players, throws: throws[i], ...timeline(r, map, identify) },
    ]
  })
  if (!replay.length) return { error: '录像中没有可以显示的选手位置。' }
  return { map: arena.id, names, rounds: replay }
}
