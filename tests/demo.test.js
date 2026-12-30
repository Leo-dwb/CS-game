import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decodeDemo, grenadeTracks, project, splitRounds } from '../server/replay.js'
import { numberRounds, position, throwTrail } from '../shared/demo.js'
import { boardLayout } from '../client/board-layout.js'
import { arenas } from '../shared/arenas.js'
import { areaRadius } from '../shared/overview.js'
import { importDemo } from '../server/demo.js'

test('demo numbers follow sides, keep seats on reorder and migrate saved snapshots', () => {
  const players = Array.from({ length: 10 }, (_, id) => ({ id, team: id < 5 ? 3 : 2 }))
  const rounds = numberRounds([
    { players },
    { players: [...players].reverse().filter((p) => p.id !== 2) },
    { players: players.map((p) => ({ ...p, team: 5 - p.team })) },
  ])
  assert.deepEqual(
    rounds[0].players.map((p) => p.slot),
    [...'1234567890'],
  )
  assert.deepEqual(
    rounds[1].players.map((p) => p.slot),
    [...'124567890'],
  )
  assert.equal(rounds[1].players.at(-1).id, 9)
  assert.equal(rounds[2].players.find((p) => p.id === 4).slot, '0')
  assert.equal(rounds[2].players.find((p) => p.id === 5).slot, '1')
  const saved = {
    map: 'Mirage',
    floor: 0,
    layout: 2,
    snapshot: 'R1',
    items: [
      { tool: 'CT', text: 'C2' },
      { tool: 'T', text: 'T5' },
      { tool: 'text', text: 'T5' },
    ],
  }
  assert.deepEqual(
    boardLayout(saved).items.map((item) => item.text),
    ['2', '0', 'T5'],
  )
})

test('all radar projections agree with the reference overviews, including the Nuke boundary', () => {
  for (const map of arenas) {
    const id = 'de_' + map.slug
    const text = readFileSync('map-review/references/' + id + '.txt', 'utf8')
    const value = (key) => Number(text.match(new RegExp('"' + key + '"\\s+"([^"]+)"'))[1])
    const x = value('pos_x'),
      y = value('pos_y'),
      scale = value('scale')
    assert.deepEqual(project(id, x + scale * 250, y - scale * 700, 0), [250, 700, 0])
    assert.equal(areaRadius(map.slug, 'smoke'), 144 / scale)
    assert.equal(areaRadius(map.slug, 'fire'), 150 / scale)
    assert.equal(areaRadius(map.slug, 'incendiary'), 110 / scale)
    for (const kind of ['he', 'flash']) assert.equal(areaRadius(map.slug, kind), null)
  }
  assert.equal(project('de_nuke', 10, 10, -495)[2], 0)
  assert.equal(project('de_nuke', 10, 10, -496)[2], 1)
  assert.equal(project('de_mirage', null, 0, 0), null)
})

test('position interpolates the short yaw arc but never blends floors, hit points or a disconnect', () => {
  const samples = [
    [10, 10, 20, 0, 179, 100, 'AK'],
    [18, 20, 30, 0, -179, 80, 'AK'],
    [26, 50, 90, 1, 10, 0, null],
  ]
  assert.equal(position(samples, 9), null)
  assert.deepEqual(position(samples, 14), {
    x: 15,
    y: 25,
    floor: 0,
    yaw: 180,
    hp: 100,
    weapon: 'AK',
    primary: null,
    fallbackWeapon: null,
    inventory: null,
    cash: null,
    armor: null,
    helmet: null,
    kills: null,
    deaths: null,
    index: 0,
  })
  assert.equal(position(samples, 24).x, 20)
  assert.equal(position(samples, 26).hp, 0)
  assert.equal(position(samples, 50), null)
})

const event = (event_name, tick, extra = {}) => ({ event_name, tick, ...extra })

test('grenade flights keep bounces, stop at detonation and split reused entities and rounds', () => {
  const row = (tick, x) => ({
    tick,
    x: -3230 + 5 * x,
    y: 1213,
    z: 0,
    grenade_type: 'CSmokeGrenadeProjectile',
    grenade_entity_id: 9,
  })
  const [first, second] = grenadeTracks(
    [
      row(1, 9),
      row(10, 10),
      row(12, 20),
      row(11, 25),
      row(13, 20),
      row(14, 60),
      row(90, 70),
      row(91, 80),
      row(92, 13),
      row(93, 14),
    ],
    [
      { start: 10, end: 91, events: [event('smokegrenade_detonate', 13, { entityid: 9 })] },
      { start: 92, end: 130, events: [] },
    ],
    'de_mirage',
  )
  assert.equal(first.length, 2)
  assert.equal(first[0].end, 13)
  assert.deepEqual(
    first[0].samples.map((p) => p[1]),
    [10, 25, 20],
  )
  assert.deepEqual(second[0].samples, [
    [92, 13, 100, 0],
    [93, 14, 100, 0],
  ])
})

test('throw trails seek in either direction, break across floors and fade after impact', () => {
  const track = {
    end: 30,
    samples: [
      [10, 0, 0, 0],
      [14, 20, 10, 0],
      [18, 40, 10, 1],
      [22, 65, 40, 0],
    ],
  }
  assert.equal(throwTrail(track, 9, 0), null)
  assert.equal(throwTrail(track, 23, 0).path, 'M0 0L20 10M65 40')
  assert.deepEqual(throwTrail(track, 12, 0).head, [10, 5])
  assert.equal(throwTrail(track, 12, 1), null)
  assert.equal(throwTrail(track, 20, 0).head, null)
  assert.deepEqual(throwTrail(track, 20, 1).head, [40, 10])
  assert.equal(throwTrail(track, 30, 0).head, null)
  assert.equal(throwTrail(track, 62, 0).opacity, 0.5)
  assert.equal(throwTrail(track, 94, 0), null)
})

test('skip warmup, freeze deaths, surrender and incomplete rounds', () => {
  const r = splitRounds([
    event('round_freeze_end', 1, { is_warmup_period: true }),
    event('player_death', 5),
    event('round_end', 8),
    event('round_start', 9),
    event('player_death', 12),
    event('round_freeze_end', 14),
    event('bomb_planted', 40),
    event('round_end', 100, { winner: 2 }),
    event('round_start', 300),
    event('item_pickup', 320, { defindex: 45 }),
    event('bomb_pickup', 340),
    event('round_end', 400),
    event('round_freeze_end', 500),
  ])
  assert.equal(r.length, 1)
  assert.equal(r[0].start, 14)
  assert.deepEqual(r[0].events, [event('bomb_planted', 40)])
})

test('cash, armor and helmet follow the selected tick without interpolation or stale armor after death', () => {
  const samples = [
    [100, 10, 10, 0, 5, 100, 'AK-47', [], 0, 100, true],
    [107, 15, 10, 0, 5, 35, 'AK-47', [], 300, 73, true],
    [115, 15, 10, 0, 5, 0, null, [], 300, 73, true],
    [123, 15, 10, 0, 5, 0, null, [], 1700, 0, false],
  ]
  const stats = (tick) => {
    const { cash, armor, helmet } = position(samples, tick)
    return [cash, armor, helmet]
  }
  assert.deepEqual(stats(106.9), [0, 100, true])
  assert.deepEqual(stats(107), [300, 73, true])
  assert.deepEqual(stats(115), [300, 0, false])
  assert.deepEqual(stats(123), [1700, 0, false])
  assert.deepEqual(stats(100), [0, 100, true])
})

test('inventory follows pickups and releases, keeps the second flash and clears on death', () => {
  const parser = {
    parseHeader: () => ({ map_name: 'de_mirage' }),
    parseEvents: () => [
      event('round_freeze_end', 100),
      event('item_purchase', 103),
      event('player_hurt', 113),
      event('item_pickup', 125, { user_steamid: 'a', defindex: 45 }),
      event('round_end', 150),
    ],
    parseGrenades: () => [
      { tick: 110, steamid: 'a', grenade_entity_id: 1, grenade_type: 'CFlashbangProjectile', x: 0, y: 0 },
      { tick: 120, steamid: 'a', grenade_entity_id: 2, grenade_type: 'CSmokeGrenadeProjectile', x: 0, y: 0 },
    ],
    parseTicks: (_data, fields, ticks) => {
      assert.ok(fields.includes('inventory_as_ids') && fields.includes('has_defuser'))
      for (const field of ['balance', 'armor_value', 'has_helmet', 'kills_total', 'deaths_total'])
        assert.ok(fields.includes(field))
      for (const t of [103, 109, 110, 113, 119, 120, 125]) assert.ok(ticks.includes(t))
      return {
        tick: ticks,
        team_num: ticks.map(() => 3),
        steamid: ticks.map(() => 'a'),
        name: ticks.map(() => 'A'),
        X: ticks.map(() => 0),
        Y: ticks.map(() => 0),
        Z: ticks.map(() => 0),
        yaw: ticks.map(() => 0),
        health: ticks.map(() => 80),
        is_alive: ticks.map((t) => t < 132),
        active_weapon_name: ticks.map(() => 'USP-S'),
        inventory_as_ids: ticks.map((t) => {
          if (t < 110) return [42, 61, 43, 43, 45, 60]
          if (t < 120) return [42, 61, 43, 45]
          if (t < 125) return [42, 43, 45]
          return [42, 61, 7, 43, 45]
        }),
        has_defuser: ticks.map(() => true),
        balance: ticks.map((t) => (t < 103 ? 650 : 0)),
        armor_value: ticks.map((t) => (t < 113 ? 100 : 68)),
        has_helmet: ticks.map(() => false),
        kills_total: ticks.map((t) => (t < 113 ? 4 : 5)),
        deaths_total: ticks.map((t) => (t < 132 ? 0 : 1)),
      }
    },
  }
  const samples = decodeDemo(parser, Buffer.alloc(0)).rounds[0].players[0].samples
  const bag = (tick) => position(samples, tick).inventory
  assert.equal(position(samples, 103).primary, 'M4A1-S')
  assert.equal(position(samples, 110).primary, null)
  assert.equal(position(samples, 110).fallbackWeapon, 'USP-S')
  assert.equal(position(samples, 120).fallbackWeapon, 'knife')
  assert.equal(position(samples, 125).primary, 'AK-47')
  assert.equal(position(samples, 132).primary, null)
  assert.equal(position(samples, 132).fallbackWeapon, null)
  assert.equal(position(samples, 103).cash, 0)
  assert.equal(position(samples, 113).armor, 68)
  assert.equal(position(samples, 113).helmet, false)
  assert.equal(position(samples, 113).kills, 5)
  assert.equal(position(samples, 132).deaths, 1)
  assert.equal(position(samples, 112).kills, 4)
  assert.equal(position(samples, 112).deaths, 0)
  assert.deepEqual(bag(109.9), ['flash', 'flash', 'smoke', 'kit'])
  assert.deepEqual(bag(110), ['flash', 'smoke', 'kit'])
  assert.deepEqual(bag(120), ['flash', 'kit'])
  assert.deepEqual(bag(125), ['flash', 'smoke', 'kit'])
  assert.deepEqual(bag(132), [])
  assert.deepEqual(bag(119), ['flash', 'smoke', 'kit'])
})

test('match timeline distinguishes trades from team kills and keeps C4 at the plant position', () => {
  const kill = (tick, killer, user, a, b) =>
    event('player_death', tick, {
      user_name: user,
      user_steamid: user,
      attacker_name: killer,
      attacker_steamid: killer,
      attacker_team_num: a,
      user_team_num: b,
      user_X: -1000,
      user_Y: 0,
    })
  const parser = {
    parseHeader: () => ({ map_name: 'de_mirage' }),
    parseGrenades: () =>
      [127, 128, 129, 130, 131, 132].map((tick) => ({
        tick,
        grenade_entity_id: 12,
        grenade_type: 'CSmokeGrenadeProjectile',
        x: (tick - 130) * 10,
        y: 0,
        z: 0,
      })),
    parseEvents: () => [
      event('round_freeze_end', 100),
      kill(110, 'A', 'D', 2, 2),
      kill(120, 'A', 'B', 2, 3),
      event('smokegrenade_detonate', 130, { entityid: 12, x: 0, y: 0 }),
      event('grenade_thrown', 131, { user_steamid: 'A', weapon: 'incgrenade' }),
      event('weapon_fire', 132, { user_steamid: 'B', weapon: 'weapon_molotov' }),
      event('weapon_fire', 146, { user_steamid: 'B', weapon: 'weapon_ak47' }),
      event('molotov_detonate', 200, { user_steamid: 'A', user_team_num: 2, x: 100, y: 60 }),
      event('inferno_startburn', 200, { entityid: 15, x: 101, y: 60 }),
      event('inferno_startburn', 200, { entityid: 16, x: 700, y: 600, user_steamid: 'B', user_team_num: 3 }),
      event('inferno_extinguish', 320, { entityid: 15 }),
      event('inferno_expire', 330, { entityid: 15 }),
      event('inferno_expire', 380, { entityid: 16 }),
      event('smokegrenade_expired', 400, { entityid: 12 }),
      kill(440, 'C', 'A', 3, 2),
      kill(761, 'E', 'C', 2, 3),
      event('bomb_planted', 800, { user_X: 100, user_Y: 0 }),
      event('bomb_exploded', 1000, { user_X: 400, user_Y: 400 }),
      event('round_end', 1000, { winner: 2 }),
    ],
    parseTicks: (_data, _fields, ticks) => {
      assert.ok(ticks.includes(761))
      const fields = {
        tick: 100,
        team_num: 2,
        X: 600,
        Y: 500,
        Z: 0,
        steamid: 'A',
        name: 'same',
        yaw: 0,
        health: 100,
        is_alive: true,
        active_weapon_name: 'AK',
      }
      return { ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, [v, v]])), tick: [100, 1000] }
    },
  }
  const {
    rounds: [r],
  } = decodeDemo(parser, Buffer.alloc(0))
  assert.equal(r.events[0].enemy, false)
  assert.equal(r.events[1].first, true)
  assert.equal(r.events[1].killer, r.players[0].id)
  assert.equal(r.events[1].traded, true)
  assert.equal(r.events[2].traded, false)
  assert.deepEqual(r.events[4].point, r.events[5].point)
  assert.equal(r.areas[0].end, 400)
  assert.equal(r.throws.length, 1)
  assert.equal(r.throws[0].end, r.areas[0].tick)
  assert.deepEqual(r.throws[0].samples.at(-1), [r.areas[0].tick, ...r.areas[0].point])
  assert.deepEqual(
    r.areas.slice(1).map((a) => [a.type, a.end]),
    [
      ['incendiary', 320],
      ['fire', 380],
    ],
  )
})

test('demo import refuses non-loopback clients and oversized bodies before starting a parser', () => {
  const response = {
    status(code) {
      return { json: () => code }
    },
  }
  const req = { socket: { remoteAddress: '192.168.1.15' }, hostname: '127.0.0.1' }
  assert.equal(importDemo(req, response), 403)
  req.socket.remoteAddress = '127.0.0.1'
  req.is = () => true
  req.headers = { 'content-length': '536870913' }
  assert.equal(importDemo(req, response), 413)
})
