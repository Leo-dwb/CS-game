import { byMap, dist, lanePosition } from '../shared/maps.js'
import { terrain, clearLine, openSegment } from './terrain.js'
import { columnGap, trackPosition } from '../shared/tracks.js'
import { speedFor } from '../shared/tactics.js'
import { blockedBySmoke, burning, crossesFire } from './utility.js'

// Sample only locations connected by a walkable segment to the landmark. Cache
// static geometry; the final choice depends on the other living players.
const locations = new Map()
function segmentGap(a, b, p) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y)
}
function options(map, key) {
  const id = map.slug + ':' + key
  if (locations.has(id)) return locations.get(id)
  const anchor = map.points[key],
    grid = terrain(map.slug, anchor.f)
  const entrances = map.adj[key]
    .filter((k) => map.points[k].f === anchor.f)
    .map((k) => {
      const len = map.costs[key + k]
      return { key: k, ...lanePosition(map, key, k, Math.min(100, len)) }
    })
  const candidates = [],
    aroundCorner = []
  function add(p, via = []) {
    const cover = [
      [13, 0],
      [-13, 0],
      [0, 13],
      [0, -13],
    ].some(([x, y]) => !clearLine(grid, p, { x: p.x + x, y: p.y + y }))
    const angles = entrances.filter((e) => clearLine(grid, p, e))
    candidates.push({
      ...p,
      r: dist(anchor, p),
      bearing: Math.atan2(p.y - anchor.y, p.x - anchor.x),
      cover,
      angles,
      via,
    })
  }
  for (const r of [0, 20, 31, 44, 56, 72, 89, 104]) {
    const count = r ? Math.ceil(r * 0.56) : 1
    for (let i = 0; i < count; i++) {
      const t = (i * 2 * Math.PI) / count
      const p = {
        x: Math.round(anchor.x + r * Math.cos(t)),
        y: Math.round(anchor.y + r * Math.sin(t)),
        f: anchor.f,
      }
      if (!openSegment(grid, anchor, p)) {
        if (r >= 31 && clearLine(grid, p, p)) aroundCorner.push(p)
        continue
      }
      add(p)
    }
  }
  // Some sites are divided by cover. Search one additional visible leg
  // around it, bounded by the site's radius and a small detour budget.
  const direct = candidates.slice()
  for (const p of aroundCorner) {
    let via,
      best = dist(anchor, p) + 35
    for (const q of direct) {
      const cost = q.r + dist(p, q)
      if (cost >= best || !openSegment(grid, p, q)) continue
      best = cost
      via = { x: q.x, y: q.y }
    }
    if (via) add(p, [via])
  }
  for (const e of entrances) {
    const edge = key + e.key
    for (let d = 32; d < Math.min(142, map.costs[edge]); d += 12) {
      const { x, y, i } = lanePosition(map, key, e.key, d)
      const via = map.segments[edge].slice(1, i).map(({ x, y }) => ({ x, y }))
      if (via.length) add({ x, y, f: anchor.f }, via)
    }
  }
  const data = { candidates, entrances }
  locations.set(id, data)
  return data
}

export function choosePost(s, u, objective = false, spawn = false) {
  const map = byMap[s.map],
    key = u.at
  const { candidates, entrances } = options(map, key)
  const allies = s.units.filter(
    (a) => a.hp > 0 && a.team === u.team && a !== u && a.f === u.f && (spawn || a.post),
  )
  const taken = allies.map((a) => a.post ?? a)
  // Leave the last stretch of each incoming friendly route clear for
  // players who are still moving in. A planted bomb can override this.
  const incoming = new Set()
  if (!spawn && !objective) {
    for (const ally of s.units) {
      if (ally.team !== u.team || ally.hp <= 0 || ally.path.at(-1) !== key) continue
      const from = ally.path.at(-2) ?? ally.at
      if (map.points[from].f === u.f) incoming.add(from)
    }
  }
  const traffic = []
  for (const from of incoming) {
    for (let d = 22; d < Math.min(map.costs[key + from], 136); d += 16)
      traffic.push(lanePosition(map, key, from, d))
  }
  const watched = new Set(taken.map((p) => p.watch))
  const candidatesToWatch = entrances.filter((e) => e.key !== u.entry)
  const entering = !spawn && !u.joining && dist(u, map.points[key]) > 0.01
  const grid = terrain(map.slug, u.f)
  let best = -Infinity,
    post
  for (const p of candidates) {
    if (p.r > (spawn ? 92 : objective ? 33 : 104) || ((spawn || objective) && p.via.length)) continue
    const separation = Math.min(85, ...taken.map((a) => dist(a, p)))
    const clearance = Math.min(36, ...traffic.map((a) => dist(a, p)))
    const direct = entering && openSegment(grid, u, p)
    const room = entering ? Math.min(28, ...taken.map((a) => segmentGap(u, p, a))) : 28
    const aims = p.angles.length ? p.angles : candidatesToWatch
    const watch =
      aims.find((e) => !watched.has(e.key) && e.key !== u.entry) ??
      aims.find((e) => !watched.has(e.key)) ??
      aims[0] ??
      entrances[0]
    const score =
      separation * 1.3 -
      (36 - clearance) * 2 -
      Math.max(0, 35 - separation) * 15 -
      (separation < 30 ? 180 : 0) +
      (spawn
        ? -p.r * 0.6
        : (p.cover ? 15 : 0) +
          12 * Math.cos((u.style ?? 0.5) * 2 * Math.PI - p.bearing) -
          (entering ? (direct ? dist(u, p) * 0.25 : 58) + (28 - room) * 1.8 : 0) +
          (p.angles.length ? 16 : 0) +
          (watch && !watched.has(watch.key) ? 13 : 0) -
          Math.abs(p.r - (objective ? 14 : 58)) * 0.34)
    if (score > best) {
      best = score
      post = {
        key,
        x: p.x,
        y: p.y,
        f: p.f,
        via: p.via,
        walked: 0,
        watch: watch?.key,
        angle: watch ? Math.atan2(watch.y - p.y, watch.x - p.x) : 0,
      }
    }
  }
  return post
}
export function spreadSpawn(s, u) {
  const map = byMap[s.map],
    origin = map.points[u.at],
    to = u.path[0]
  const allies = s.units.filter((a) => a.team === u.team)
  const ahead = allies.findLast((a) => a.path[0] === to)
  // Line up on the chosen exit, keeping the second group free to depart
  // immediately when it has a different corridor.
  const end = Math.min(
    66,
    map.costs[u.at + to] - 1,
    (u.stage?.remaining ?? Infinity) - 1,
    ahead ? ahead.travel - columnGap - 2 : Infinity,
  )
  for (let d = end; d >= 0; d -= 3) {
    const p = trackPosition(map, u.at, to, u.lane, d)
    if (!openSegment(terrain(map.slug, u.f), origin, p) || allies.some((a) => dist(a, p) < 36)) continue
    u.x = p.x
    u.y = p.y
    u.travel = d
    if (u.stage) u.stage.remaining -= d
    return
  }
  const p = choosePost(s, u, false, true)
  u.x = p.x
  u.y = p.y
  u.joining = dist(origin, p) > 0
  if (ahead)
    u.delay = Math.max(
      0,
      ahead.delay +
        (dist(ahead, origin) * (ahead.joining ? 1 : 0) - dist(origin, p)) / u.speed +
        (columnGap + 3 - ahead.travel) / speedFor(u.mode, u.speed),
    )
}
export function walkTo(u, p, step) {
  const d = dist(p, u)
  if (d > 0) u.angle = Math.atan2(p.y - u.y, p.x - u.x)
  if (d <= step) {
    u.x = p.x
    u.y = p.y
    return true
  }
  u.x += ((p.x - u.x) * step) / d
  u.y += ((p.y - u.y) * step) / d
  return false
}
export function leavePosition(s, u) {
  if (!u.post) return
  if (!u.joining) {
    u.backtrack = u.post.via.slice(0, u.post.walked).reverse()
    u.joining = u.backtrack.length > 0 || dist(u, byMap[s.map].points[u.at]) > 0.01
  }
  u.post = null
}
// A guard rotating off a site can often step directly onto the outbound
// lane. Keep a way back if another command arrives during the connection.
export function connectExit(s, u) {
  delete u.exit
  const to = u.path[0],
    map = byMap[s.map]
  if (!to || !u.joining || !u.backtrack || u.peek || u.aid || u.returnPoint || map.points[to].f !== u.f)
    return
  const grid = terrain(map.slug, u.f)
  const from = map.points[u.at]
  for (let d = Math.min(112, map.costs[u.at + to] - 1); d > 8; d -= 8) {
    const p = trackPosition(map, u.at, to, u.lane, d)
    if (dist(u, p) + 12 >= dist(from, u) + d || !openSegment(grid, u, p) || crossesFire(s, u, p)) continue
    if (s.units.some((v) => v !== u && v.hp && v.team === u.team && v.f === u.f && dist(v, p) < 25)) continue
    u.exit = { x: p.x, y: p.y, travel: d }
    u.backtrack.unshift({ x: u.x, y: u.y })
    break
  }
}

// Take the shortest visible connection into the post's approach. Keep
// the exact travelled legs until arrival so an order can interrupt safely.
function approachPost(s, u, p) {
  const map = byMap[s.map],
    grid = terrain(map.slug, u.f)
  const origin = map.points[u.at]
  const legs = [{ x: origin.x, y: origin.y }, ...p.via, p]
  const first = legs.findLastIndex((q) => openSegment(grid, u, q))
  if (first < 0) return
  const allies = s.units.filter((v) => v !== u && v.team === u.team && v.hp && v.f === u.f && v.post)
  const via = [{ x: u.x, y: u.y }]
  for (let i = first; i < legs.length; i++) {
    const a = via.at(-1),
      b = legs[i]
    const room = (start, end) => Math.min(25, ...allies.map((v) => segmentGap(start, end, v.post)))
    const gap = room(a, b),
      len = dist(a, b)
    if (gap < 22 && len > 18) {
      // If the straight run crosses a reserved angle, try both shoulders.
      // In single-file doors we keep the original walkable path.
      let best = gap,
        turn
      for (const width of [18, -18, 30, -30]) {
        const q = {
          x: (a.x + b.x) / 2 + ((b.y - a.y) * width) / len,
          y: (a.y + b.y) / 2 - ((b.x - a.x) * width) / len,
        }
        const score = Math.min(room(a, q), room(q, b)) - (dist(a, q) + dist(q, b) - len) * 0.27
        if (
          score > best + 2 &&
          openSegment(grid, a, q) &&
          openSegment(grid, q, b) &&
          !burning(s, { ...q, f: u.f })
        ) {
          best = score
          turn = q
        }
      }
      if (turn) via.push(turn)
    }
    if (b !== p && dist(a, b) > 0.01) via.push(b)
  }
  p.finalVia = p.via
  p.via = via
  p.walked = 1
  p.adjusting = true
}
// At a settled post, peek from another piece of cover, take over an
// uncovered angle or break sight after contact. Never use a hidden enemy.
function adjustPost(s, u, enemy) {
  const p = u.post,
    map = byMap[s.map],
    grid = terrain(map.slug, u.f)
  if (
    u.blind > 0 ||
    (u.id === s.bomb.carrier && !u.mapControl) ||
    (s.planted === p.key && p.objective && u.team !== s.attack)
  )
    return
  const danger = burning(s, u)
  if (u.mapControl && !danger && !enemy && !s.teams[u.team].controlReady) return
  u.checkAt ??= s.time + 1.35 + (u.style ?? 0.5) * 1.6 + u.index * 0.16
  if (!danger && s.time < u.checkAt && (!enemy || s.time < (u.evadeAt ?? 0))) return
  u.checkAt = s.time + (u.mapControl ? 3.8 : 2.6) + (u.style ?? 0.5) * 1.2 + (u.index % 3) * 0.3
  u.evadeAt = s.time + 1.3
  const mates = s.units.filter((v) => v !== u && v.team === u.team && v.hp && v.f === u.f)
  const watched = new Set(mates.map((v) => v.post?.watch))
  const { candidates, entrances } = options(map, u.at)
  const focus = entrances.find((a) => a.key === p.watch)
  const smoked = focus && blockedBySmoke(s, u, focus)
  const escape = enemy && (u.hp <= 55 || u.nextShot > 0.4)
  let best = -Infinity,
    next
  for (const q of candidates) {
    if (p.objective && u.team !== s.attack && q.r > 33) continue
    const walk = dist(q, u)
    const limit = danger ? 100 : u.mapControl && !enemy ? 48 : 68
    if (q.r > 104 || walk < 23 || walk > limit || burning(s, q) || !openSegment(grid, u, q)) continue
    const spacing = Math.min(75, ...mates.flatMap((v) => [dist(v, q), dist(v.post ?? v, q)]))
    if (spacing < 36) continue
    const open = q.angles.filter((a) => !blockedBySmoke(s, q, a))
    const watch =
      open.find((a) => !watched.has(a.key) && a.key !== p.watch) ??
      open.find((a) => a.key === p.watch) ??
      open[0]
    const visible = enemy && clearLine(grid, q, enemy) && !blockedBySmoke(s, q, enemy)
    const score =
      (q.cover ? 20 : 0) +
      spacing * 0.42 -
      Math.abs(walk - (u.mapControl && !enemy ? 32 : 44)) * 0.48 +
      (watch ? 18 : 0) +
      (watch && !watched.has(watch.key) ? 16 : 0) +
      (watch && watch.key !== p.watch ? 9 : 0) +
      (enemy && (escape ? !visible : visible) ? 65 : 0) -
      (u.previousPost && dist(q, u.previousPost) < 18 ? 34 : 0)
    if (score > best) {
      best = score
      next = {
        key: u.at,
        x: q.x,
        y: q.y,
        f: u.f,
        watch: watch?.key,
        objective: p.objective,
        angle: watch ? Math.atan2(watch.y - q.y, watch.x - q.x) : p.angle,
        via: [...p.via, { x: u.x, y: u.y }],
        finalVia: q.via,
        walked: p.via.length + 1,
        adjusting: true,
      }
    }
  }
  if (!next) return
  u.previousPost = { x: u.x, y: u.y }
  u.post = next
  u.intent = danger
    ? '避火'
    : enemy
      ? escape
        ? '找掩体'
        : '拉枪线'
      : smoked
        ? '绕烟'
        : next.watch !== p.watch
          ? '补位'
          : '换位'
}

export function takePosition(s, u, step, enemy) {
  const key = u.at
  if (u.dest !== key || (s.bomb.drop && u.id === s.bomb.retriever)) return
  const site = key === 'A' || key === 'B'
  const needsBomb = site && s.bomb.carrier === u.id
  const needsDefuser =
    site &&
    u.team !== s.attack &&
    !s.units.some((v) => v !== u && v.hp > 0 && v.team === u.team && v.post?.key === key && v.post.objective)
  const near = needsBomb || needsDefuser
  if (!u.post || u.post.key !== key || (near && !u.post.objective)) {
    leavePosition(s, u)
    const p = choosePost(s, u, near)
    if (!u.joining) approachPost(s, u, p)
    u.post = { ...p, objective: near }
    u.intent = '选位'
    u.checkAt = null
  }
  if (u.joining) return
  if (u.post.walked < u.post.via.length) {
    if (walkTo(u, u.post.via[u.post.walked], step)) u.post.walked++
    return
  }
  if (walkTo(u, u.post, step)) {
    if (u.post.adjusting) {
      u.post.via = u.post.finalVia ?? []
      u.post.walked = u.post.via.length
      delete u.post.finalVia
      delete u.post.adjusting
    }
    u.angle = u.post.angle
    u.intent = null
    adjustPost(s, u, enemy)
  }
}

// A hold order parks one group, not the entire column. If another lane
// passes wider, change over only where a regular step can actually reach
// it. Never move the guard or switch the requested entrance.
export function passGuard(s, u, step) {
  const to = u.path[0]
  if (u.stage || !to || step < 1) return false
  const guard = s.units.find(
    (v) =>
      v.team === u.team &&
      v.hp &&
      v.mode === 'hold' &&
      v.at === u.at &&
      v.path[0] === to &&
      v.travel > u.travel &&
      v.travel - u.travel < 110 &&
      v.f === u.f,
  )
  if (!guard) return false
  const map = byMap[s.map]
  if (map.points[to].f !== u.f) return false
  const gap = (lane) => dist(guard, trackPosition(map, u.at, to, lane, guard.travel))
  const clearance = gap(u.lane)
  if (clearance >= 24) return false
  const progress = u.travel + step * 0.5
  if (progress >= guard.travel) return false
  let best = clearance + 6,
    choice
  for (const lane of [-2, 2, -1, 1, 0]) {
    const width = gap(lane)
    if (width <= best) continue
    const p = trackPosition(map, u.at, to, lane, progress)
    if (dist(u, p) > step || !openSegment(terrain(map.slug, u.f), u, p) || crossesFire(s, u, p)) continue
    best = width
    choice = { p, lane }
  }
  if (!choice) return false
  const { p, lane } = choice
  u.angle = Math.atan2(p.y - u.y, p.x - u.x)
  u.x = p.x
  u.y = p.y
  u.lane = lane
  u.travel = progress
  return true
}

// Keep a column behind a teammate on the same stretch of corridor. This is
// applied to travel distance, not a graphics offset, so visibility stays exact.
export function spaceStep(s, u, step) {
  const key = u.path[0]
  const map = byMap[s.map]
  const entryStep = step
  for (const v of s.units) {
    if (
      v === u ||
      v.team !== u.team ||
      v.hp <= 0 ||
      v.mode === 'hold' ||
      v.joining ||
      v.delay > 0 ||
      v.f !== u.f
    )
      continue
    if ((v.dest !== u.dest || v.path[1] !== u.path[1]) && v.stage?.remaining === 0) continue
    // The leader's original track position is stale while taking cover
    // or backing up a teammate. Use the space occupied by the player.
    if (v.aid || v.peek || v.returnPoint) {
      if (dist(u, v) > 66) continue
      const next = trackPosition(map, u.at, key, u.lane, u.travel + step)
      const d = dist(u, v)
      if (dist(next, v) < d) step = Math.min(step, Math.max(0, d - 25))
      continue
    }
    // The front player may already be on the next leg. Retain the gap
    // across the junction, including when the leader stops to engage.
    if (
      v.at === key &&
      v.path.length &&
      v.path[0] !== u.at &&
      (v.path[0] === u.path[1] || v.stage?.remaining !== 0)
    ) {
      if (v.entry !== u.at && u.path[1] !== v.path[0]) continue
      const gap = byMap[s.map].costs[u.at + key] - u.travel + v.travel
      step = Math.min(step, Math.max(0, gap - columnGap))
      continue
    }
    if (v.at !== u.at || v.path[0] !== key) {
      // Two separate lanes can cross. Yield early to the member
      // already ahead, never enter a mutual wait and keep the split
      // leaders in step for their final push.
      if (
        !v.path.length ||
        v.index >= u.index ||
        v.waiting ||
        v.stage?.remaining === 0 ||
        dist(u, v) > 68 ||
        (key === u.dest && map.costs[u.at + key] - u.travel < 170)
      )
        continue
      if (u.stage && u.stage.release - s.time < u.stage.remaining / speedFor(u.mode, u.speed) + 1.6) continue
      const ahead = trackPosition(map, u.at, key, u.lane, u.travel + step * 3)
      const other = trackPosition(
        map,
        v.at,
        v.path[0],
        v.lane,
        v.travel + speedFor(v.mode, v.speed) * (v.syncPace ?? 1) * 0.2,
      )
      if (dist(ahead, other) < 24 && dist(ahead, v) < dist(u, v)) step = Math.min(step, entryStep * 0.6)
      continue
    }
    const gap = v.travel - u.travel
    // A teammate can overtake while the original leader peeks. Once
    // the reordered column has formed up, stage behind its actual lead.
    if (u.stage && v.stage?.remaining === 0 && v.dest === u.dest && gap > 0 && gap <= columnGap + 3) {
      u.stage.remaining = 0
      return 0
    }
    if (gap > 0 || (gap === 0 && v.index < u.index)) step = Math.min(step, Math.max(0, gap - columnGap))
  }
  return step
}
