import { byMap, dist, lanePosition } from '../shared/maps.js'
import { terrain, clearLine } from './terrain.js'
import { columnGap } from '../shared/tracks.js'

// Sample only locations connected by a walkable segment to the landmark. Cache
// static geometry; the final choice depends on the other living players.
const locations = new Map()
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
  const candidates = []
  function add(p, via = []) {
    const cover = [
      [13, 0],
      [-13, 0],
      [0, 13],
      [0, -13],
    ].some(([x, y]) => !clearLine(grid, p, { x: p.x + x, y: p.y + y }))
    const angles = entrances.filter((e) => clearLine(grid, p, e))
    candidates.push({ ...p, r: dist(anchor, p), cover, angles, via })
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
      if (!clearLine(grid, anchor, p)) continue
      add(p)
    }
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
  let best = -Infinity,
    post
  for (const p of candidates) {
    if (p.r > (spawn ? 75 : objective ? 33 : 104) || ((spawn || objective) && p.via.length)) continue
    const separation = Math.min(85, ...taken.map((a) => dist(a, p)))
    const clearance = Math.min(36, ...traffic.map((a) => dist(a, p)))
    const aims = p.angles.length ? p.angles : candidatesToWatch
    const watch =
      aims.find((e) => !watched.has(e.key) && e.key !== u.entry) ??
      aims.find((e) => !watched.has(e.key)) ??
      aims[0] ??
      entrances[0]
    const score =
      separation * 1.3 -
      (36 - clearance) * 2 -
      Math.max(0, 35 - separation) * 10 +
      (spawn
        ? -p.r * 0.6
        : (p.cover ? 15 : 0) +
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
  const p = choosePost(s, u, false, true)
  u.x = p.x
  u.y = p.y
  u.joining = p.x !== byMap[s.map].points[u.at].x || p.y !== byMap[s.map].points[u.at].y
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
export function takePosition(s, u, step) {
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
    u.post = { ...p, objective: near }
  }
  if (u.joining) return
  if (u.post.walked < u.post.via.length) {
    if (walkTo(u, u.post.via[u.post.walked], step)) u.post.walked++
    return
  }
  if (walkTo(u, u.post, step)) u.angle = u.post.angle
}

// Keep a column behind a teammate on the same stretch of corridor. This is
// applied to travel distance, not a graphics offset, so visibility stays exact.
export function spaceStep(s, u, step) {
  const key = u.path[0]
  for (const v of s.units) {
    if (v === u || v.team !== u.team || v.hp <= 0 || v.joining || v.delay > 0) continue
    if ((v.dest !== u.dest || v.path[1] !== u.path[1]) && (v.stage?.remaining === 0 || v.mode === 'hold'))
      continue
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
    if (v.at !== u.at || v.path[0] !== key) continue
    const gap = v.travel - u.travel
    if (gap > 0 || (gap === 0 && v.index < u.index)) step = Math.min(step, Math.max(0, gap - columnGap))
  }
  return step
}
