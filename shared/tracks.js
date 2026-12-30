import paths from './tracks.json' with { type: 'json' }
import { dist } from './maps.js'

export const columnGap = 40
const formations = [[], [0], [-2, 2], [0, -2, 2], [-1, 1, -2, 2], [0, -2, 2, -1, 1]]
export function formation(plan, tactic, i) {
  const route = tactic.routes[plan.groups[i]].join('')
  const peers = plan.groups
    .map((g, j) => (tactic.routes[g].join('') === route ? j : -1))
    .filter((j) => j >= 0)
  const rank = peers.indexOf(i)
  return {
    lane: formations[peers.length][rank],
    stop: Math.max(20, tactic.stops[plan.groups[i]] - rank * (columnGap + 3)),
  }
}

const cache = new Map()
export function track(map, from, to, lane = 0) {
  const edge = from + to,
    key = map.slug + edge + ':' + lane
  if (cache.has(key)) return cache.get(key)
  const choices = paths[map.slug]
  const forward = choices[edge]
  const side = forward ? lane : -lane
  const via = (forward ?? choices[to + from])?.[[-2, -1, 1, 2].indexOf(side)]
  let points = map.segments[edge],
    length = map.costs[edge]
  if (via) {
    const turns = via.map(([x, y]) => ({ x, y, f: points[0].f }))
    points = [points[0], ...(forward ? turns : turns.reverse()), points.at(-1)]
    length = points.slice(1).reduce((sum, p, i) => sum + dist(p, points[i]), 0)
  }
  const ratio = length / map.costs[edge]
  const stops = [0]
  for (let i = 1; i < points.length; i++) stops.push(stops[i - 1] + dist(points[i - 1], points[i]) / ratio)
  stops[stops.length - 1] = map.costs[edge]
  const result = { points, length, ratio, stops }
  cache.set(key, result)
  return result
}
// Store progress in corridor units for spacing, staging and exact reversals.
export function trackPosition(map, from, to, lane, travel) {
  const { points, stops } = track(map, from, to, lane)
  if (points[0].f !== points.at(-1).f) return { x: points[0].x, y: points[0].y, i: 1 }
  let i = 1,
    hi = points.length - 1
  while (i < hi) {
    const mid = (i + hi) >> 1
    if (stops[mid] <= travel + 1e-8) i = mid + 1
    else hi = mid
  }
  const a = points[i - 1],
    b = points[i]
  const t = Math.max(0, Math.min(1, (travel - stops[i - 1]) / (stops[i] - stops[i - 1] || 1)))
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, i }
}
