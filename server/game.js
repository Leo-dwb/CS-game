import { terrain, clearLine, openSegment, walkableLine } from './terrain.js'
import { stepPeek, cancelPeek } from './peek.js'
import { exchange, loss, dispatch, advanceAid, cancelAid, chooseThreat, rejoin } from './assist.js'
import { coordinateEntry, splitSite, approach, watchApproach } from './entry.js'
import { byMap, dist, path, pool, lanePosition } from '../shared/maps.js'
import {
  choices,
  controlPreset,
  ctDefault,
  ctPressA,
  ctPreset,
  pressEntries,
  playInfo,
  presetPlan,
  tempos,
  timing,
  routeLength,
  walkSpeed,
  speedFor,
  mirageMidSplit,
} from '../shared/tactics.js'
import previous from '../shared/legacy-points.json' with { type: 'json' }
import { actBP, bpView, check, createBP, swap } from '../shared/bp.js'
import {
  kits,
  cards,
  cardAllowed,
  balancesFor,
  loadoutFor,
  armorOptions,
  grenadeName,
  grenadeCount,
  kinds,
  emptyGear,
  validGear,
  gearFor,
  recommendedBuy,
  pistolBuy,
  shoppingList,
  keepEquipment,
  payersFor,
  roundSeconds,
  bombSeconds,
} from '../shared/cards.js'
import { autoUtility, blockedBySmoke, deploy, utilityHits } from './utility.js'
import {
  spaceStep,
  spreadSpawn,
  takePosition,
  walkTo,
  leavePosition,
  connectExit,
  passGuard,
} from './positions.js'
import { columnGap, formation, track, trackPosition } from '../shared/tracks.js'

const ids = ['A', 'B']
const initial = (side) => ({
  cash: 800,
  plan: { ...presetPlan(side), ...pistolBuy() },
  ready: false,
  cd: 0,
})
const living = (s, k) => s.units.filter((u) => u.team === k && u.hp > 0)
const notify = (s, line) => {
  s.log = [line, ...s.log].slice(0, 10)
}
const at = (s, key) => byMap[s.map].points[key]
const side = (s, k) => (s.attack === k ? 'T' : 'C')
const pace = (u) => speedFor(u.mode, u.speed)
function setBalances(team, balances) {
  team.balances = balances
  // The common budget is the most everyone can spend on a single quick buy.
  team.cash = Math.min(...balances)
}
export function newGame({ map, goal = 7, bot = true, openingSide = 'T', bo, first = 'A' }) {
  check([7, 13].includes(goal) && typeof bot === 'boolean')
  check(openingSide === 'T' || openingSide === 'CT', '请选择首发阵营')
  check(bo === undefined ? pool.includes(map) : !bot && [1, 3, 5].includes(bo), '地图或赛制无效')
  const attack = openingSide === 'T' ? 'A' : 'B'
  const s = {
    map,
    bot,
    openingSide,
    goal,
    match: 1,
    phase: 'plan',
    round: 1,
    attack,
    score: { A: 0, B: 0 },
    history: [],
    log: [],
    teams: { A: initial(attack === 'A' ? 'T' : 'C'), B: initial(attack === 'B' ? 'T' : 'C') },
    units: [],
    fx: [],
    time: 0,
    clock: 0,
    planted: null,
    winner: null,
  }
  if (bo !== undefined) {
    const veto = createBP({ bo, first, teams: { A: 'A 队', B: 'B 队' }, mode: 'online' })
    s.phase = 'veto'
    s.series = { veto, first, results: [], score: { A: 0, B: 0 }, winner: null }
  }
  nextAI(s)
  return s
}
function nextAI(s) {
  if (!s.bot) return
  const b = s.teams.B
  b.ready = true
  const spawn = side(s, 'B')
  const options = choices(spawn).filter((play) => play.id !== controlPreset)
  const tactic =
    spawn === 'C' && Math.random() < 0.75 ? options[0] : options[Math.floor(Math.random() * options.length)]
  b.plan = {
    ...presetPlan(
      spawn,
      tactic.id,
      spawn === 'T' ? tempos[Math.floor(Math.random() * tempos.length)].id : undefined,
    ),
    ...(tactic.id === ctPressA
      ? {
          pressEntry: pressEntries(byMap[s.map])[Math.floor(Math.random() * 2)].key,
        }
      : {}),
    ...(s.round === 1 || s.round === s.goal
      ? pistolBuy()
      : recommendedBuy(balancesFor(b), spawn === 'T', b.saved)),
  }
}
export function restoreGame(s) {
  const map = byMap[s.map]
  for (const u of s.units) {
    if (u.gear) continue
    u.gear = { ...emptyGear(), flash: u.util > 0 ? 1 : 0, smoke: u.util > 1 ? 1 : 0 }
    delete u.util
  }
  const legacy = s.units.some((u) => u.travel == null)
  if (!legacy && (s.phase !== 'live' || s.routeRevision === 1)) return
  const prior = previous[s.map]
  for (const u of s.units) {
    if (u.travel != null) continue
    const p = map.points[u.at]
    const original = prior[u.at],
      next = prior[u.path[0]]
    const edge = u.at + u.path[0]
    if (u.path.some((key, i) => !map.segments[(u.path[i - 1] || u.at) + key]))
      u.path = path(map, u.at, u.dest)
    u.travel = 0
    if (original && next && map.segments[edge] && u.at + u.path[0] === edge) {
      const dx = next[0] - original[0],
        dy = next[1] - original[1]
      const fraction = ((u.x - original[0]) * dx + (u.y - original[1]) * dy) / (dx * dx + dy * dy || 1)
      u.travel = map.costs[edge] * Math.max(0, Math.min(1, fraction))
    }
    const pos = u.path.length ? lanePosition(map, u.at, u.path[0], u.travel) : p
    u.x = pos.x
    u.y = pos.y
    u.f = p.f
  }
  // Before the first snapshot of an old room, project each walking
  // player onto the updated version of the same edge. Old travel alone
  // is ambiguous when bends or the length of a side lane changed.
  for (const u of s.units) {
    const to = u.path[0]
    if (!u.hp || !to || u.joining || u.post) continue
    const line = track(map, u.at, to, u.lane)
    if (map.points[to].f !== u.f) continue
    const origin = u.returnPoint ?? u.aid?.path[0] ?? u.peek?.origin ?? u
    let best = Infinity
    for (let i = 1; i < line.points.length; i++) {
      const a = line.points[i - 1],
        b = line.points[i]
      const dx = b.x - a.x,
        dy = b.y - a.y
      const t = Math.max(
        0,
        Math.min(1, ((origin.x - a.x) * dx + (origin.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
      )
      const d = Math.hypot(origin.x - a.x - t * dx, origin.y - a.y - t * dy)
      if (d >= best) continue
      best = d
      u.travel = line.stops[i - 1] + t * (line.stops[i] - line.stops[i - 1])
    }
    u.travel = Math.min(u.travel, map.costs[u.at + to] - 0.0001)
    const p = trackPosition(map, u.at, to, u.lane, u.travel)
    if (best > 0.001) {
      delete u.peek
      delete u.aid
      delete u.returnPoint
      u.intent = null
      if (openSegment(terrain(map.slug, u.f), u, p)) u.returnPoint = { x: p.x, y: p.y }
      else {
        u.x = p.x
        u.y = p.y
      }
    }
    if (s.teams[u.team].sync) u.entryOffset = approach(map, { ...u, travel: 0 }).offset
  }
  s.routeRevision = 1
  if (legacy) s.fx = []
  notify(s, '已按新版地图恢复对局')
}
function setRoute(s, u, dest) {
  cancelAid(u)
  cancelPeek(u)
  u.stage = null
  u.intent = null
  u.checkAt = null
  if (u.post && dest === u.at) {
    u.mode = 'normal'
    return
  }
  leavePosition(s, u)
  const map = byMap[s.map]
  const next = u.path[0]
  const backwards = path(map, u.at, dest)
  if (next && u.travel > 0) {
    // Orders issued partway around a bend must follow the same lane in reverse.
    const forward = path(map, next, dest)
    const length = (from, route) =>
      route.reduce((sum, k, i) => sum + map.costs[(route[i - 1] || from) + k], 0)
    const total = map.costs[u.at + next]
    if (total - u.travel + length(next, forward) <= u.travel + length(u.at, backwards)) {
      u.path = [next, ...forward]
    } else if (at(s, u.at).f !== at(s, next).f) {
      u.travel = 0
      u.path = backwards
    } else {
      u.path = [u.at, ...backwards]
      u.at = next
      u.travel = total - u.travel
      u.lane = -(u.lane ?? 0)
    }
  } else {
    u.path = backwards
    u.travel = 0
  }
  u.dest = dest
  u.mode = 'normal'
  connectExit(s, u)
}
function start(s) {
  s.routeRevision = 1
  s.phase = 'live'
  s.clock = roundSeconds
  s.time = 0
  s.planted = null
  s.units = []
  s.fx = []
  s.log = []
  s.calls = []
  s.bomb = { carrier: null, drop: null, progress: 0, defuse: 0 }
  for (const id of ids) {
    const team = s.teams[id],
      plan = team.plan,
      spawn = side(s, id)
    const purchases = loadoutFor(plan)
    const gear = gearFor(plan)
    const costs = shoppingList(plan, spawn === 'T', team.saved)
    // Mirror the lateral formation as a unit. The group still takes the
    // selected entrance and every member keeps a distinct lane all round.
    const flank = Math.random() < 0.5 ? -1 : 1
    const tactic = timing(byMap[s.map], spawn, plan, flank)
    setBalances(
      team,
      balancesFor(team).map((cash, i) => cash - costs[i]),
    )
    team.cd = 0
    team.controlReady = false
    team.controlContact = 0
    team.executions = {}
    team.supported = {}
    team.nextCheck = 0
    const site = spawn === 'T' && splitSite(plan, tactic.routes)
    team.sync = site ? { site } : null
    const roster = []
    plan.groups.forEach((group, i) => {
      const pos = at(s, spawn)
      const u = {
        id: id + (i + 1),
        team: id,
        index: i,
        group,
        hp: 100,
        x: pos.x,
        y: pos.y,
        f: pos.f,
        at: spawn,
        travel: 0,
        path: [],
        kit: purchases[i],
        delay: 0,
        gear: { ...gear[i] },
        blind: 0,
        speed: walkSpeed,
        nextShot: 0.1 + Math.random() * 0.4,
      }
      u.path = [...tactic.routes[group]]
      u.dest = u.path.at(-1) ?? plan.routes[group]
      if (plan.preset === controlPreset) u.mapControl = true
      if (plan.preset === ctPressA && group === 0) u.pressuring = true
      u.mode = tactic.mode
      const { lane, stop } = formation(plan, tactic, i)
      u.lane = lane * flank
      u.style = Math.random()
      u.stage = tactic.release ? { remaining: stop, release: tactic.release } : null
      if (team.sync) {
        const gate = approach(byMap[s.map], u)
        u.entryOffset = gate.offset
        if (u.stage) {
          const ahead = roster.findLast((v) => v.group === group)
          u.stage.remaining = Math.max(
            20,
            Math.min(stop, gate.stop, ahead ? ahead.stage.remaining - columnGap - 3 : Infinity),
          )
        }
      }
      roster.push(u)
    })
    // Resolve spawn positions in departure order while keeping the
    // roster in player-number order for simulation, purchases and UI.
    const queue = [...roster]
    if (site) {
      const lengths = tactic.routes.map((route) => routeLength(byMap[s.map], spawn, route))
      const shared = tactic.routes[0][0] === tactic.routes[1][0]
      const rank = (u) => roster.filter((a) => a.group === u.group && a.index < u.index).length
      const longFirst = (a, b) => lengths[b.group] - lengths[a.group]
      // A single door favors the longer trip. Two exits put each
      // group's lead first, then alternate the support players.
      queue.sort(
        shared
          ? longFirst
          : (a, b) => rank(a) - rank(b) || (rank(a) === 0 ? a.index - b.index : longFirst(a, b)),
      )
    }
    const deployment = { map: s.map, units: [] }
    for (const u of queue) {
      spreadSpawn(deployment, u)
      deployment.units.push(u)
    }
    s.units.push(...roster)
  }
  s.bomb.carrier = s.attack + '1'
  s.aiNext = 3
  notify(s, '行动开始 · ' + s.attack + ' 队进攻')
}
const samePlane = (a, b) => a.f === b.f
function sight(s, a, b) {
  if (!samePlane(a, b)) return false
  const d = dist(a, b)
  if (d > (b.mode === 'quiet' ? 124 : b.mode === 'rush' ? 247 : 203)) return false
  return !blockedBySmoke(s, a, b) && clearLine(terrain(byMap[s.map].slug, a.f), a, b)
}
const canSee = (s, team, enemy) => living(s, team).some((a) => sight(s, a, enemy) && a.blind <= 0)
function applyCard(s, k, card, group, grenade) {
  const t = s.teams[k]
  check(t.cd <= 0, '战术卡冷却中')
  const recipients = living(s, k).filter((u) => group === -1 || u.group === group)
  check(recipients.length, '小组已无人可行动')
  if (card === 'burst') {
    const kind =
      grenade ?? ['flash', 'smoke', 'he', 'flame'].find((type) => recipients.some((u) => u.gear[type] > 0))
    check(kinds.includes(kind), '没有可用道具')
    const tosser = recipients.find((u) => u.gear[kind] > 0)
    check(tosser, '小组没有这种道具')
    const target = living(s, swap(k))
      .filter((u) => samePlane(tosser, u) && canSee(s, k, u))
      .sort((a, b) => dist(a, tosser) - dist(b, tosser))[0]
    const point = target && dist(target, tosser) < 255 ? target : at(s, tosser.path[0] || tosser.at)
    check(deploy(s, tosser, kind, samePlane(tosser, point) ? point : tosser), '无法投掷')
    notify(s, k + ' 队 · ' + tosser.id + ' 投掷' + grenadeName(kind, k === s.attack))
  } else {
    if (card !== 'quiet') t.sync = null
    for (const u of recipients) {
      cancelAid(u)
      cancelPeek(u)
      u.peekAfter = s.time + 0.5
      u.manualUntil = s.time + 5
      u.intent = null
      if (['A', 'B', 'M'].includes(card)) {
        delete u.mapControl
        delete u.pressuring
        if (u.dest === card && u.path.length) {
          u.stage = null
          u.mode = 'normal'
        } else setRoute(s, u, card)
      } else if (card === 'back') {
        delete u.mapControl
        delete u.pressuring
        setRoute(s, u, s.planted || side(s, k))
      } else {
        u.stage = null
        u.mode = card
      }
    }
  }
  t.cd = 1.6
  notify(
    s,
    k +
      ' 队 · ' +
      (group === -1 ? '全队' : group + 1 + ' 组') +
      ' · ' +
      cards.find((c) => c.id === card).label,
  )
}
function startSeriesMap(s) {
  const { series, match, goal } = s
  const { picks } = bpView(series.veto)
  const { map, t } = picks[series.results.length]
  Object.assign(s, newGame({ map, goal, bot: false, openingSide: t === 'A' ? 'T' : 'CT' }), {
    match,
    series,
    last: null,
    bomb: null,
  })
}
export function gameAction(s, k, action) {
  check(ids.includes(k), '无队伍权限')
  const { op, card, group, enabled, grenade, pressEntry } = action
  let { plan } = action
  if (s.phase === 'veto') {
    if (op === 'startSeries') {
      check(k === 'A' && bpView(s.series.veto).finished && !s.series.veto.undo, '请先完成禁选和选边')
      startSeriesMap(s)
    } else {
      check(op === 'veto')
      actBP(s.series.veto, k, action.move)
    }
    return
  }
  if (op === 'nextMap') {
    check(s.phase === 'done' && s.series && !s.series.winner && k === 'A', '暂不能开始下一张图')
    startSeriesMap(s)
    return
  }
  const team = s.teams[k]
  if (op === 'next') {
    check(s.phase === 'review')
    s.phase = 'plan'
    s.round++
    if (s.round === s.goal || s.round >= s.goal * 2 - 1) {
      s.attack = swap(s.attack)
      for (const i of ids) {
        setBalances(s.teams[i], Array(5).fill(s.round === s.goal ? 800 : 5000))
        s.teams[i].saved = []
      }
    }
    for (const k of ids) {
      const t = s.teams[k],
        spawn = side(s, k)
      if ((spawn === 'C' && !ctPreset(t.plan.preset)) || (t.plan.preset && !playInfo(spawn, t.plan.preset)))
        t.plan = { ...presetPlan(spawn), auto: t.plan.auto ?? true }
      t.ready = false
      const buy = s.round === s.goal ? pistolBuy() : recommendedBuy(balancesFor(t), spawn === 'T')
      Object.assign(t.plan, keepEquipment(t.saved, buy))
    }
    nextAI(s)
  } else if (op === 'ready') {
    check(s.phase === 'plan' && !team.ready, '已锁定部署')
    check(plan && (plan.tempo === undefined || tempos.some((t) => t.id === plan.tempo)), '无效的战术节奏')
    const auto = plan.auto ?? true
    check(typeof auto === 'boolean', '无效的爆弹设置')
    const { loadout, entry } = plan
    const split = mirageMidSplit(byMap[s.map], side(s, k), plan.preset)
    check(entry === undefined || (split && (entry === 'A1' || entry === 'A2')), '无效的夹击入口')
    const pressure = side(s, k) === 'C' && plan.preset === ctPressA
    const entries = pressure ? pressEntries(byMap[s.map]) : []
    check(plan.pressEntry === undefined || entries.some((e) => e.key === plan.pressEntry), '无效的前压入口')
    const openingEntry = pressure ? (plan.pressEntry ?? entries[0].key) : undefined
    check(Number.isInteger(plan.kit) && kits[plan.kit], '无效的武器')
    const balances = balancesFor(team)
    const purchases = loadoutFor(plan)
    check(loadout !== null && Array.isArray(purchases) && purchases.length === 5, '请为五名队员配枪')
    for (const index of purchases) check(Number.isInteger(index) && kits[index], '无效的武器')
    const gear = gearFor(plan)
    check(
      plan.gear !== null && Array.isArray(gear) && gear.length === 5 && [...gear].every(validGear),
      '护甲或投掷物配置无效',
    )
    const payers = payersFor(plan)
    check(
      plan.payers !== null &&
        Array.isArray(payers) &&
        payers.length === 5 &&
        [...payers].every(
          (p, i) => Number.isInteger(p) && p >= 0 && p < 5 && (p === i || purchases[i] !== 0),
        ),
      '发枪队员无效',
    )
    const costs = shoppingList(plan, s.attack === k, team.saved)
    costs.forEach((amount, i) => check(amount <= balances[i], i + 1 + ' 号队员余额不足'))
    if (plan.preset != null) {
      check(playInfo(side(s, k), plan.preset), '无效的分组战术')
      plan = presetPlan(side(s, k), plan.preset, plan.tempo, plan.kit)
    }
    const groupCount = plan.preset === controlPreset || ctPreset(plan.preset) ? 3 : 2
    check(
      Array.isArray(plan?.groups) &&
        plan.groups.length === 5 &&
        plan.groups.every((g) => Number.isInteger(g) && g >= 0 && g < groupCount),
    )
    check(
      Array.isArray(plan.routes) &&
        plan.routes.length === groupCount &&
        plan.routes.every((r) => ['A', 'M', 'B'].includes(r)),
    )
    const via = plan.via ?? Array(groupCount).fill('')
    check(
      Array.isArray(via) &&
        via.length === groupCount &&
        via.every((k) => k === '' || (typeof k === 'string' && Object.hasOwn(byMap[s.map].points, k))),
      '途经点无效',
    )
    team.plan = {
      groups: plan.groups,
      routes: plan.routes,
      kit: plan.kit,
      ...(loadout ? { loadout: [...loadout] } : {}),
      ...(payers.some((p, i) => p !== i) ? { payers: [...payers] } : {}),
      gear: gear.map((g) => ({ ...g })),
      ...(split ? { entry: entry ?? 'A1' } : {}),
      ...(pressure ? { pressEntry: openingEntry } : {}),
      via,
      tempo: k === s.attack ? plan.tempo : undefined,
      preset: plan.preset,
      auto,
    }
    team.ready = true
    if (s.teams.A.ready && s.teams.B.ready) start(s)
  } else if (op === 'cancel') {
    check(s.phase === 'plan')
    team.ready = false
  } else if (op === 'auto') {
    check(s.phase === 'live' && typeof enabled === 'boolean')
    team.plan.auto = enabled
  } else if (op === 'pressA') {
    check(
      s.phase === 'live' && k !== s.attack && team.plan.preset === ctDefault && !s.planted,
      '默认防守时才能派出 A 组前压',
    )
    check(team.cd <= 0, '战术卡冷却中')
    const entry = pressEntries(byMap[s.map]).find((e) => e.key === pressEntry)
    check(entry, '无效的前压入口')
    const pair = living(s, k).filter((u) => u.group === 0)
    check(pair.length === 2, 'A 组需要两名存活队员')
    for (const u of pair) {
      setRoute(s, u, entry.key)
      u.manualUntil = s.time + 5
      u.peekAfter = s.time + 0.5
      u.intent = '前压'
      u.pressuring = true
    }
    team.cd = 1.6
    notify(s, k + ' 队 · A 组 · 前压 ' + entry.label)
  } else if (op === 'order') {
    check(
      s.phase === 'live' &&
        cardAllowed(card, k === s.attack) &&
        (group === -1 || team.plan.groups.includes(group)),
    )
    applyCard(s, k, card, group, grenade)
  } else if (op === 'rematch') {
    check(s.phase === 'done' && k === 'A' && (!s.series || s.series.winner))
    const options = s.series ? { ...s, bo: s.series.veto.bo, first: s.series.first } : s
    Object.assign(s, newGame(options), { match: (s.match || 1) + 1, last: null, bomb: null })
  } else throw Error('指令不可用')
}
function finish(s, team, reason) {
  s.score[team]++
  s.history.push({ team, reason, attack: s.attack })
  s.phase = 'review'
  s.last = { team, reason }
  if (s.score[team] >= s.goal) {
    s.phase = 'done'
    s.winner = team
    if (s.series) {
      s.series.results.push({ map: s.map, score: { ...s.score }, winner: team })
      if (++s.series.score[team] > s.series.veto.bo / 2) s.series.winner = team
    }
  }
  for (const k of ids) {
    const t = s.teams[k]
    t.saved = Array(5).fill(null)
    for (const u of living(s, k)) t.saved[u.index] = { kit: u.kit, gear: { ...u.gear } }
    const income = (k === team ? 3250 : 2000) + (s.planted && k === s.attack ? 800 : 0)
    setBalances(
      t,
      balancesFor(t).map((cash) => Math.min(16000, cash + income)),
    )
    t.cd = 0
  }
  notify(s, team + ' 队取胜 · ' + reason)
}
function move(s, u, dt, enemy) {
  if (u.delay > 0 || u.mode === 'hold') return
  const map = byMap[s.map]
  // Leave spawn at walking pace, then quiet down on the final approach.
  const clearApproach =
    u.mapControl &&
    u.mode === 'quiet' &&
    !u.manualUntil &&
    !enemy &&
    (u.path.length > 1 || map.costs[u.at + u.path[0]] - u.travel > 160)
  let step = dt * (clearApproach ? u.speed : pace(u)) * (enemy ? 1 : (u.syncPace ?? 1))
  if (u.returnPoint) {
    // The first carrier can fall again while a previous pickup is
    // unwinding. A second drop is not on the validated return segment.
    const spot = s.bomb.spot
    const target =
      s.bomb.retriever === u.id &&
      spot &&
      spot.x === u.returnPoint.target?.x &&
      spot.y === u.returnPoint.target?.y &&
      spot.f === u.f &&
      spot
    if (!target && rejoin(s, u, step)) delete u.returnPoint
    else if (walkTo(u, target || u.returnPoint, step) && !target) delete u.returnPoint
    return
  }
  if (u.joining) {
    if (u.exit) {
      if (walkTo(u, u.exit, dt * u.speed)) {
        u.travel = u.exit.travel
        u.joining = false
        delete u.exit
        delete u.backtrack
      }
    } else if (u.backtrack?.length) {
      if (walkTo(u, u.backtrack[0], dt * u.speed)) u.backtrack.shift()
    } else if (walkTo(u, map.points[u.at], dt * u.speed)) u.joining = false
    return
  }
  if (!u.path.length) {
    const postSpeed = u.mapControl && u.post?.adjusting && !enemy ? pace(u) : u.speed
    takePosition(s, u, dt * postSpeed, enemy)
    return
  }
  if (passGuard(s, u, step)) return
  const previous = { x: u.x, y: u.y, f: u.f }
  while (u.path.length) {
    const edge = u.at + u.path[0]
    const { ratio, stops } = track(map, u.at, u.path[0], u.lane)
    let amount = Math.min(
      spaceStep(s, u, step / ratio),
      map.costs[edge] - u.travel,
      u.stage?.remaining ?? Infinity,
    )
    if (amount <= 0) return
    let pos = trackPosition(map, u.at, u.path[0], u.lane, u.travel + amount)
    // A frame may span a sharp corner or even a junction. Stop at the
    // bend if the straight interpolation between frames would cross a wall.
    if (previous.f === u.f && !walkableLine(terrain(map.slug, u.f), previous, pos)) {
      if (u.travel === 0 && dist(previous, u) > 0) return
      const bend = stops[trackPosition(map, u.at, u.path[0], u.lane, u.travel).i]
      amount = Math.min(amount, bend - u.travel)
      pos = trackPosition(map, u.at, u.path[0], u.lane, u.travel + amount)
    }
    if (u.stage) u.stage.remaining -= amount
    u.travel += amount
    step -= amount * ratio
    if (u.travel >= map.costs[edge]) {
      u.travel -= map.costs[edge]
      u.entry = u.at
      u.at = u.path.shift()
      const p = at(s, u.at)
      u.x = p.x
      u.y = p.y
      u.f = p.f
      continue
    }
    const goal = map.points[u.path[0]]
    if (dist(u, pos) > 0.01) {
      // Look through a gentle turn without aiming through a solid corner.
      const look = trackPosition(map, u.at, u.path[0], u.lane, u.travel + 24 / ratio)
      const focus = walkableLine(terrain(map.slug, u.f), u, look) ? look : pos
      u.angle = Math.atan2(focus.y - u.y, focus.x - u.x)
    }
    u.x = pos.x
    u.y = pos.y
    // Fan out as soon as the last landmark is reached. Only cut the
    // final bend if the path back to the landmark is itself clear.
    if (
      u.path.length === 1 &&
      !u.stage &&
      u.dest === u.path[0] &&
      u.id !== s.bomb.retriever &&
      u.f === goal.f &&
      dist(u, goal) <= 45.9 &&
      openSegment(terrain(map.slug, u.f), u, goal)
    ) {
      u.entry = u.at
      u.at = u.path.shift()
      u.travel = 0
      takePosition(s, u, 0, enemy)
    }
    return
  }
  u.travel = 0
}
function ai(s) {
  if (!s.bot || s.time < s.aiNext || s.teams.B.cd > 0) return
  s.aiNext = s.time + 2 + Math.random() * 2
  const visible = living(s, 'A').filter((u) => canSee(s, 'B', u))
  const team = living(s, 'B')
  if (!team.length) return
  if (visible.length && team.some((u) => grenadeCount(u.gear)) && Math.random() < 0.6)
    applyCard(s, 'B', 'burst', -1)
}

// Respond to confirmed contact, leaving an anchor on the other site.
// The plant is public information. Hold and recent explicit orders win.
function support(s, def) {
  const team = s.teams[def],
    allies = living(s, def)
  const free = (u) => u.mode !== 'hold' && !(u.manualUntil > s.time) && !u.blind
  if (s.planted) {
    for (const u of allies)
      if (free(u) && (u.dest !== s.planted || u.stage)) {
        setRoute(s, u, s.planted)
        delete u.pressuring
        u.intent = '回防'
      }
    return
  }
  if (team.nextCheck > s.time) return
  team.nextCheck = s.time + 0.45
  const seen = living(s, s.attack).filter((u) => canSee(s, def, u))
  if (seen.length < 2) return
  const sent = (team.supported ??= {})
  for (const site of ['A', 'B']) {
    const point = at(s, site)
    if (sent[site] || seen.filter((e) => e.f === point.f && dist(point, e) < 210).length < 2) continue
    const help = allies
      .filter(
        (u) =>
          u.dest !== site &&
          !u.pressuring &&
          free(u) &&
          (u.dest === 'M' || allies.some((v) => v !== u && v.dest === u.dest)),
      )
      .sort((a, b) => dist(a, point) - dist(b, point))[0]
    if (!help) continue
    setRoute(s, help, site)
    help.intent = '支援'
    sent[site] = true
    notify(s, def + ' 队 · ' + help.id + ' 支援 ' + site + ' 区')
  }
}
// Drop at the carrier's actual coordinate. A teammate already following the
// carrier can collect the bomb without being sent back to the last landmark.
function recoverBomb(s) {
  const b = s.bomb,
    spot = b.spot ?? at(s, b.drop),
    alive = living(s, s.attack)
  const near = (u) => dist(spot, u) + (u.f === spot.f ? 0 : 1024)
  const picked = alive.find((u) => near(u) < 28 && clearLine(terrain(byMap[s.map].slug, u.f), u, spot))
  const assigned = alive.find((u) => u.id === b.retriever)
  if (picked) {
    b.carrier = picked.id
    b.drop = null
    b.spot = null
    b.retriever = null
    if (assigned?.resume) {
      setRoute(s, assigned, assigned.resume)
      assigned.resume = null
    }
    notify(s, picked.id + ' 已回收 C4')
    return
  }
  // A follower on a parallel track steps out to the dropped C4 and
  // returns to the same point before continuing along their own route.
  if (assigned?.mode === 'hold') {
    delete assigned.resume
    b.retriever = null
    return
  }
  if (assigned) {
    if (assigned.returnPoint) return
    // Finish an existing side trip first. Remembering a recovery origin
    // in the middle of a peek would later snap the player back off their lane.
    if (assigned.aid || assigned.peek) {
      cancelAid(assigned)
      cancelPeek(assigned)
      return
    }
    const onSite = !spot.next && assigned.at === b.drop && assigned.f === spot.f
    if (
      (near(assigned) < 90 || onSite) &&
      openSegment(terrain(byMap[s.map].slug, assigned.f), assigned, spot)
    ) {
      assigned.returnPoint = { x: assigned.x, y: assigned.y, target: { x: spot.x, y: spot.y } }
      return
    }
    if (assigned.path.length || assigned.joining) return
  }
  const follows = (u) =>
    spot.next && u.at === b.drop && u.path[0] === spot.next && u.travel <= spot.travel && u.mode !== 'hold'
  const nearest =
    assigned ??
    alive.find(follows) ??
    alive.filter((u) => u.mode !== 'hold').sort((a, c) => near(a) - near(c))[0]
  if (!nearest) return
  if (!assigned) notify(s, nearest.id + ' 前往回收 C4')
  b.retriever = nearest.id
  if (follows(nearest)) return
  nearest.resume ??= nearest.dest
  const other = spot.next
  const viaEnd = other && dist(nearest, at(s, other)) < dist(nearest, at(s, b.drop))
  setRoute(s, nearest, viaEnd ? other : b.drop)
  // A guard can already be at the correct landmark, but behind cover.
  // Leave the post along its walkable legs even for a drop on that site.
  leavePosition(s, nearest)
  if (other) nearest.path.push(viaEnd ? b.drop : other)
}
export function tick(s, dt) {
  if (s.phase !== 'live') return
  const atk = s.attack,
    def = swap(atk)
  s.time += dt
  s.clock = Math.max(0, s.clock - dt)
  s.fx = s.fx.filter((x) => (x.life -= dt) > 0)
  for (const team of Object.values(s.teams)) team.cd = Math.max(0, team.cd - dt)
  ai(s)
  support(s, def)
  coordinateEntry(s, notify)
  const waiting = autoUtility(s, notify)
  for (const u of s.units) if (u.waiting) waiting.add(u)
  dispatch(s, sight, notify)
  const hits = utilityHits(s, dt)
  const attack = s.teams[atk]
  for (const u of s.units) {
    if (u.hp <= 0) continue
    if (u.stage && s.time >= u.stage.release) {
      u.mode = u.mode === 'quiet' ? 'normal' : 'rush'
      u.stage = null
    }
    u.delay -= dt
    u.blind = Math.max(0, u.blind - dt)
    u.nextShot -= dt
    const { target, call } =
      !u.blind && u.delay <= 0
        ? chooseThreat(
            s,
            u,
            living(s, swap(u.team)).filter((e) => sight(s, u, e)),
          )
        : {}
    if (call) {
      u.covering = call.down ? '补枪' : '集火'
      u.coverUntil = s.time + 0.4
    } else if (u.coverUntil <= s.time) delete u.covering
    let fired = false
    if (target) {
      if (u.mapControl && u.group === 0) attack.controlContact = s.time
      if (u.nextShot <= 0) {
        fired = true
        exchange(s, u, target, !target.blind && sight(s, target, u))
        const kit = kits[u.kit]
        const hit = Math.random() < (u.mode === 'hold' ? 0.81 : u.mode === 'rush' ? 0.4 : 0.64)
        if (hit) hits.push([u, target, kit.damage, undefined, call?.down])
        s.fx.push({
          kind: 'fire',
          team: u.team,
          x: u.x,
          y: u.y,
          X: target.x,
          Y: target.y,
          f: u.f,
          life: 0.22,
        })
        u.nextShot = kit.delay
      }
    }
    if (stepPeek(s, u, target, fired, dt, waiting.has(u))) continue
    if (advanceAid(s, u, target, dt)) continue
    if (target) {
      // Move between bursts. A defender with a visible target can still
      // reach cover, while an explicit hold keeps the exact position.
      if (!waiting.has(u) && (u.mode === 'rush' || !u.path.length || u.nextShot > 0.18)) {
        move(s, u, dt * (u.mode === 'rush' ? 0.65 : 0.48), target)
      }
      u.angle = Math.atan2(target.y - u.y, target.x - u.x)
    } else if (u.waiting || u.stage?.remaining === 0) watchApproach(s, u)
    else if (!waiting.has(u)) move(s, u, dt)
  }
  for (const [u, e, damage, kind, trade] of hits) {
    if (!e.hp) continue
    const reduction = kind === 'flame' ? 0 : armorOptions[e.gear.armor].protection
    e.hp = Math.max(0, e.hp - Math.round(damage * (1 - reduction)))
    if (!e.hp) {
      delete e.peek
      delete e.aid
      if (!kind) loss(s, e, u)
      notify(s, u.id + (trade ? '  补枪击倒  ' : '  击倒  ') + e.id)
      if (s.bomb.carrier === e.id) {
        s.bomb.carrier = null
        const next = e.path[0]
        const along = next && at(s, next).f === e.f
        s.bomb.drop = e.at
        s.bomb.spot = { x: e.x, y: e.y, f: e.f, travel: e.travel, next: along ? next : null }
        s.bomb.retriever = null
        s.bomb.progress = 0
      }
    }
  }
  const attackers = living(s, atk)
  if (attack.plan.preset === controlPreset) {
    const mid = attackers.filter((u) => u.group === 0 && u.mapControl)
    attack.controlReady =
      mid.length > 0 &&
      s.time - attack.controlContact >= 2 &&
      mid.every(
        (u) =>
          u.at === 'M' &&
          !u.path.length &&
          !u.joining &&
          u.post &&
          (u.post.adjusting || dist(u, u.post) < 1) &&
          !u.blind &&
          !u.peek &&
          !u.aid,
      )
  }
  if (!living(s, def).length && attackers.length) return finish(s, atk, '歼灭防守方')
  if (!s.planted) {
    if (!attackers.length) return finish(s, def, '歼灭进攻方')
    const b = s.bomb
    const carrier = attackers.find((u) => u.id === b.carrier)
    if (!carrier && b.drop) recoverBomb(s)
    const site =
      carrier &&
      !carrier.mapControl &&
      ['A', 'B'].find((n) => dist(carrier, at(s, n)) <= 46 && carrier.f === at(s, n).f)
    b.progress = site ? b.progress + dt : 0
    if (b.progress >= 2) {
      s.planted = site
      b.carrier = null
      s.clock = bombSeconds
      notify(s, '已在 ' + site + ' 区安放 · ' + bombSeconds + ' 秒')
      support(s, def)
    } else if (s.clock <= 0) finish(s, def, '时间耗尽')
  } else {
    const p = at(s, s.planted)
    const onSite = living(s, def).some((u) => dist(u, p) < 46 && samePlane(u, p) && !u.blind)
    s.bomb.defuse = onSite ? s.bomb.defuse + dt : 0
    if (s.bomb.defuse >= 3.5) finish(s, def, '成功拆包')
    else if (s.clock <= 0) finish(s, atk, '爆破成功')
  }
}
export function gameView(s, k) {
  const visible = (u) => u.team === k || s.phase !== 'live' || (u.hp > 0 && canSee(s, k, u))
  const units = s.units.filter(visible).map((u) => {
    const { id, team, index, x, y, f, hp, blind } = u
    if (team !== k) return { id, team, index, x, y, f, hp, blind }
    if (!u.peek && !u.aid) return u
    const { peek, aid, ...own } = u
    return {
      ...own,
      peeking: peek?.phase === 'peek' || peek?.phase === 'aim',
      helping: aid ? (aid.back ? '归位' : '支援') : undefined,
    }
  })
  const { map, goal, bot, round, phase, history, score, attack, last, winner, clock, planted } = s
  return {
    map,
    goal,
    bot,
    round,
    phase,
    history,
    score,
    attack,
    last,
    winner,
    clock,
    planted,
    match: s.match || 1,
    series: s.series,
    team: s.teams[k],
    otherReady: s.teams[swap(k)].ready,
    units,
    alive: ids.map((t) => living(s, t).length),
    bomb: k === s.attack || phase !== 'live' ? s.bomb : { defuse: s.bomb?.defuse },
    fx: s.fx
      .filter(
        (f) =>
          f.team === k ||
          living(s, k).some(
            (u) =>
              u.f === f.f &&
              dist(u, f) < 200 &&
              (f.kind !== 'fire' ||
                (!u.blind && !blockedBySmoke(s, u, f) && clearLine(terrain(byMap[s.map].slug, u.f), u, f))),
          ),
      )
      .map(({ owner, exploded, ...effect }) => effect),
    log: s.log.filter((line) => !line.startsWith(swap(k) + ' 队 · ') || phase !== 'live'),
  }
}
