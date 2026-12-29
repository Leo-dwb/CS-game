import { arenas } from './arenas.js'
import lanes from './lanes.json' with { type: 'json' }

// Bump when the wire format for positions, routes or team orders changes.
export const mapRevision = 'movement-11'

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const maps = arenas.map((map) => {
  const segments = {},
    costs = {}
  for (const [a, b] of map.edges) {
    const start = map.points[a],
      end = map.points[b]
    const pts = [start, ...(lanes[map.slug][a + b] ?? []).map(([x, y]) => ({ x, y, f: start.f })), end]
    segments[a + b] = pts
    segments[b + a] = [...pts].reverse()
    costs[a + b] = costs[b + a] =
      pts.slice(1).reduce((len, p, i) => len + dist(p, pts[i]), 0) + (start.f === end.f ? 0 : 42)
  }
  return { ...map, segments, costs }
})
export const byMap = Object.fromEntries(maps.map((m) => [m.id, m]))
export const pool = Object.keys(byMap)
export const mapFile = (map, floor = 0) => map.slug + (floor ? '_lower' : '')
export const sceneUrl = (map, floor = 0) => '/maps/' + mapFile(map, floor) + '.png'
export const radarUrl = (map, floor = 0) => '/maps/' + mapFile(map, floor) + '-radar.png'

// Sample the same polyline for simulation, resuming a saved round, and the route overlay.
export function lanePosition(map, from, to, travel) {
  return sampleLine(map.segments[from + to], travel)
}
export function sampleLine(pts, travel) {
  let x = pts[0].x,
    y = pts[0].y
  let i = 1
  if (pts[0].f === pts.at(-1).f) {
    for (; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i],
        len = dist(a, b)
      if (travel < len) {
        x = a.x + ((b.x - a.x) * travel) / len
        y = a.y + ((b.y - a.y) * travel) / len
        break
      }
      travel -= len
      x = b.x
      y = b.y
    }
  }
  return { x, y, i }
}

export function path(map, from, to) {
  if (from === to) return []
  const costs = { [from]: 0 },
    via = {},
    seen = new Set()
  while (true) {
    const a = Object.keys(costs)
      .filter((k) => !seen.has(k))
      .sort((i, j) => costs[i] - costs[j])[0]
    if (a === to || !a) break
    seen.add(a)
    for (const b of map.adj[a]) {
      const len = costs[a] + map.costs[a + b]
      if (costs[b] === undefined || len < costs[b]) {
        costs[b] = len
        via[b] = a
      }
    }
  }
  const route = []
  for (let k = to; k !== from; k = via[k]) {
    if (!via[k]) throw Error('断开的战场路线')
    route.unshift(k)
  }
  return route
}
export function deploymentRoute(map, spawn, via, goal) {
  if (!via) return path(map, spawn, goal)
  return [...path(map, spawn, via), ...path(map, via, goal)]
}
