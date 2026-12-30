import { byMap, dist } from '../shared/maps.js'
import { terrain, clearLine, walkableLine } from './terrain.js'
import { blockedBySmoke, burning, crossesFire } from './utility.js'
import { walkTo } from './positions.js'
import { trackPosition } from '../shared/tracks.js'

const point = ({ x, y, f }) => ({ x, y, f })
const nearby = (u, call) =>
  u.team === call.team && u.id !== call.ally && u.f === call.at.f && dist(u, call.at) <= 235

// Reports contain a snapshot, never a live reference to an unseen opponent.
// An incoming shot gives away the teammate's location, not a hidden shooter's.
function report(s, ally, foe, seen) {
  const calls = (s.calls ??= [])
  let call = calls.find((c) => c.ally === ally.id && c.foe === foe.id)
  if (!call) {
    call = { team: ally.team, ally: ally.id, group: ally.group, foe: foe.id }
    calls.push(call)
  }
  call.at = point(ally)
  if (seen) call.last = point(foe)
  call.until = s.time + 2.4
}

export function exchange(s, u, e, seen) {
  report(s, u, e, true)
  report(s, e, u, seen)
}

export function loss(s, victim, killer) {
  const call = s.calls?.find((c) => c.ally === victim.id && c.foe === killer.id)
  if (call) {
    call.down = true
    call.until = s.time + 5
    call.retry = 0
  }
}

// Prioritize an immediate trade, then support a teammate's duel. A close
// personal threat still takes precedence over a distant supporting shot.
export function chooseThreat(s, u, visible) {
  let best = Infinity,
    target,
    call
  for (const e of visible) {
    const d = dist(u, e)
    const request = s.calls?.find((c) => c.foe === e.id && nearby(u, c) && c.until > s.time)
    const score = d - (request?.down ? 270 : request ? 115 : 0) - (d < 40 ? 310 : 0)
    if (score < best) {
      target = e
      best = score
      call = request
    }
  }
  return { target, call }
}

const steps = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
]
// Search nearby reachable floor for a second firing angle. Sample only a
// bounded local patch. Each shortcut must pass the same wall test as vision.
export function reliefPath(s, u, c) {
  const grid = terrain(byMap[s.map].slug, u.f),
    start = point(u)
  const allies = s.units.filter((v) => v.team === u.team && v !== u && v.hp && v.f === u.f)
  const queue = [{ ...start, d: 0 }],
    seen = new Set([0])
  let best = Infinity,
    goal
  for (let i = 0; i < queue.length && i < 900; i++) {
    const p = queue[i],
      range = dist(p, c.at)
    if (p.d > best + 15) continue
    if (
      p.d > 0 &&
      range <= 92 &&
      range >= 30 &&
      (!c.last
        ? clearLine(grid, p, c.at)
        : dist(p, c.last) <= 192 && clearLine(grid, p, c.last) && !blockedBySmoke(s, p, c.last)) &&
      allies.every((v) => dist(p, v) >= 27 && (!v.aid || dist(v.aid.goal, p) >= 30))
    ) {
      const score = p.d + Math.abs(52 - range) * 0.4
      if (score < best) {
        best = score
        goal = p
      }
    }
    for (const [dx, dy] of steps) {
      const x = p.x + dx * 10,
        y = p.y + dy * 10,
        d = p.d + (dx && dy ? 14.15 : 10)
      const key = Math.round(x - start.x) * 1024 + Math.round(y - start.y)
      if (d > 205 || seen.has(key)) continue
      const q = { x, y, f: u.f, d, prev: p }
      if (d + dist(q, c.at) > 297 || !walkableLine(grid, p, q) || burning(s, q)) continue
      seen.add(key)
      queue.push(q)
    }
  }
  if (!goal) return
  const waypoints = []
  for (let p = goal; p; p = p.prev) waypoints.unshift(point(p))
  const path = [start]
  for (let i = 0; i < waypoints.length - 1;) {
    let j = waypoints.length - 1
    while (
      j > i + 1 &&
      (!walkableLine(grid, waypoints[i], waypoints[j]) || crossesFire(s, waypoints[i], waypoints[j]))
    )
      j--
    path.push(waypoints[j])
    i = j
  }
  return path
}

function free(s, u, c) {
  if (
    !nearby(u, c) ||
    u.hp <= 0 ||
    u.blind ||
    u.mode === 'hold' ||
    u.delay > 0 ||
    u.manualUntil > s.time ||
    u.joining ||
    (u.mapControl && u.post && !u.path.length) ||
    u.returnPoint ||
    u.waiting ||
    u.stage?.remaining === 0 ||
    u.id === s.bomb.retriever ||
    u.id === s.bomb.carrier ||
    s.clock < 4
  )
    return false
  if (s.teams[u.team].sync && u.group !== c.group) return false
  if (s.planted && u.team !== s.attack && (u.post?.objective || dist(u, byMap[s.map].points[s.planted]) < 80))
    return false
  return true
}

export function cancelAid(u) {
  if (u.aid && !u.aid.back) {
    u.aid.back = true
    u.aid.index--
  }
}

export function dispatch(s, sight, notify) {
  s.calls = (s.calls ?? [])
    .filter((c) => c.until > s.time && s.units.some((e) => e.id === c.foe && e.hp > 0))
    .sort((a, b) => Number(!!b.down) - Number(!!a.down) || b.until - a.until)
  for (const u of s.units) {
    if (!u.aid || u.aid.back) continue
    const c = s.calls.find((c) => c.ally === u.aid.ally && c.foe === u.aid.foe)
    if (!c || !free(s, u, c) || s.time > u.aid.until) cancelAid(u)
  }
  for (const c of s.calls) {
    if (c.retry > s.time || c.sent) continue
    c.retry = s.time + 0.5
    const foe = s.units.find((v) => v.id === c.foe)
    const nearbyTeam = s.units.filter((v) => v.hp > 0 && nearby(v, c))
    // A helper may become a caller after making contact. Do not let that
    // chain pull the whole team into a single fight.
    if (
      s.units.some(
        (v) =>
          v.team === c.team &&
          v.aid &&
          !v.aid.back &&
          (v.aid.foe === c.foe || v.aid.ally === c.ally || (v.f === c.at.f && dist(v.aid.goal, c.at) < 120)),
      )
    )
      continue
    if (nearbyTeam.some((v) => !v.blind && sight(s, v, foe))) continue
    const candidates = nearbyTeam.filter(
      (v) =>
        free(s, v, c) &&
        !v.peek &&
        !v.aid &&
        !(v.aidAfter > s.time) &&
        !s.units.some((e) => e.hp > 0 && e.team !== v.team && sight(s, v, e)),
    )
    let helper,
      path,
      best = Infinity
    for (const u of candidates) {
      const via = reliefPath(s, u, c)
      if (!via) continue
      const cost = via.slice(1).reduce((len, q, i) => len + dist(via[i], q), u.group === c.group ? 0 : 25)
      if (cost < best) {
        best = cost
        helper = u
        path = via
      }
    }
    if (!helper) continue
    c.sent = true
    helper.aid = { ally: c.ally, foe: c.foe, goal: path.at(-1), path, index: 1, until: s.time + 3.4 }
    notify(s, c.team + ' 队 · ' + helper.id + ' 支援 ' + c.ally)
  }
}

// If the support run crossed the player's route, rejoin it there. No
// shortcut through a wall or across a waypoint, even after a new order.
export function rejoin(s, u, step) {
  if (!u.path.length || u.joining || u.stage || u.manualUntil > s.time) return false
  const map = byMap[s.map],
    to = u.path[0],
    grid = terrain(map.slug, u.f)
  if (map.points[to].f !== u.f) return false
  const limit = Math.min(map.costs[u.at + to] - 1, u.travel + 205)
  for (let d = limit; d > u.travel + 6; d -= 6) {
    const p = trackPosition(map, u.at, to, u.lane, d)
    if (dist(p, u) > step || !walkableLine(grid, u, p) || crossesFire(s, u, p)) continue
    if (s.units.some((v) => v !== u && v.team === u.team && v.hp && v.f === u.f && dist(v, p) < 28)) continue
    walkTo(u, p, step)
    u.travel = d
    return true
  }
  return false
}

export function advanceAid(s, u, target, dt) {
  const a = u.aid
  if (!a || u.mode === 'hold') return false
  if (!a.back && (burning(s, a.path[a.index]) || crossesFire(s, u, a.path[a.index]))) cancelAid(u)
  if (a.back) {
    const step = dt * u.speed * 1.35
    if (rejoin(s, u, step) || (walkTo(u, a.path[a.index], step) && --a.index < 0)) {
      delete u.aid
      u.aidAfter = s.time + 1
    }
  } else if (!target) {
    if (walkTo(u, a.path[a.index], dt * u.speed * 1.43) && a.index < a.path.length - 1) a.index++
    const c = s.calls.find((c) => c.ally === a.ally && c.foe === a.foe)
    if (c?.last) u.angle = Math.atan2(c.last.y - u.y, c.last.x - u.x)
  }
  if (target) u.angle = Math.atan2(target.y - u.y, target.x - u.x)
  return true
}
