import paths from './tracks.json' with { type: 'json' }
import { dist, sampleLine } from './maps.js'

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
  const result = { points, length, ratio: length / map.costs[edge] }
  cache.set(key, result)
  return result
}
// Store progress in corridor units for spacing, staging and exact reversals.
export function trackPosition(map, from, to, lane, travel) {
  const { points, ratio } = track(map, from, to, lane)
  return sampleLine(points, travel * ratio)
}
