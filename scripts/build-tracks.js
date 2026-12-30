// Generate four walkable alternatives for each authored corridor.
// Run after build-routes.js. All tracks use the same entrances and exits.
import { writeFileSync } from 'node:fs'
import { maps, dist, lanePosition } from '../shared/maps.js'
import { terrain, openSegment as clearLine } from '../server/terrain.js'

function sections(map, a, b, grid) {
  const pts = map.segments[a + b]
  const samples = []
  let t = 0
  for (let i = 1; i < pts.length; i++) {
    const start = pts[i - 1],
      end = pts[i],
      length = dist(start, end)
    const count = Math.max(1, Math.ceil(length / 14))
    for (let j = 0; j < count; j++) {
      const d = t + (j * length) / count
      const p = j === 0 ? start : lanePosition(map, a, b, d)
      const lo = lanePosition(map, a, b, Math.max(0, d - 15)),
        hi = lanePosition(map, a, b, d + 15)
      const norm = dist(lo, hi) || 1
      const row = [{ x: +p.x.toFixed(4), y: +p.y.toFixed(4), offset: 0 }]
      if (d > 0)
        for (const sign of [-1, 1]) {
          for (let w = 2; w <= 40; w += w < 16 ? 2 : 4) {
            const offset = sign * w
            const q = {
              x: Math.round(p.x + ((lo.y - hi.y) * offset) / norm),
              y: Math.round(p.y + ((hi.x - lo.x) * offset) / norm),
              offset,
            }
            if (
              !clearLine(grid, p, q) ||
              ![
                [3, 0],
                [-3, 0],
                [0, 3],
                [0, -3],
              ].every(([dx, dy]) => clearLine(grid, q, { x: q.x + dx, y: q.y + dy }))
            )
              break
            row.push(q)
          }
        }
      samples.push(row)
    }
    t += length
  }
  samples.push([{ ...pts.at(-1), offset: 0 }])
  // Precompute all legal transitions once for the four paths.
  for (let i = 1; i < samples.length; i++) {
    const prior = samples[i - 1],
      span = dist(prior[0], samples[i][0])
    for (const q of samples[i]) {
      q.links = []
      for (const p of prior) {
        const delta = Math.abs(p.offset - q.offset)
        if (delta > span + 5 || !clearLine(grid, p, q)) continue
        q.links.push({ p, weight: dist(p, q) * 1.5 + delta * 0.75 })
      }
    }
  }
  return samples
}

function solve(rows, desired, grid, length, bias = 0.68) {
  rows[0][0].score = 0
  for (const row of rows.slice(1)) {
    // Even in a narrow hall the inside player should not aim at the
    // same strip of floor as the outside player.
    const sign = Math.sign(desired)
    const available = Math.max(...row.map((q) => q.offset * sign))
    const target = sign * available * (Math.abs(desired) === 2 ? 1 : 0.4)
    for (const q of row) {
      q.score = Infinity
      for (const { p, weight } of q.links) {
        const score = p.score + weight + Math.abs(target - q.offset) * bias
        if (score < q.score) {
          q.score = score
          q.prev = p
        }
      }
    }
  }
  let p = rows.at(-1)[0]
  if (!Number.isFinite(p.score)) return null
  const trace = []
  for (; p; p = p.prev) trace.push(p)
  trace.reverse()
  // Remove nearly collinear samples, checking the shortcut against the mask.
  const out = [trace[0]]
  for (let i = 1; i < trace.length - 1; i++) {
    const a = out.at(-1),
      b = trace[i],
      c = trace[i + 1]
    if (dist(a, b) + dist(b, c) - dist(a, c) > 0.24 || !clearLine(grid, a, c)) out.push(b)
  }
  out.push(trace.at(-1))
  // Round sharp changes in heading, without drifting across a doorway.
  // A correction is legal only if both adjacent segments stay traversable.
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1],
        p = out[i],
        b = out[i + 1]
      const da = dist(a, p),
        db = dist(p, b)
      const weight = Math.min(0.28, 4 / (da + db || 1))
      const q = {}
      for (const axis of ['x', 'y'])
        q[axis] = +(
          p[axis] +
          (weight * ((a[axis] - p[axis]) * db + (b[axis] - p[axis]) * da)) / (da + db || 1)
        ).toFixed(4)
      if (
        clearLine(grid, a, q) &&
        clearLine(grid, q, b) &&
        [
          [2, 0],
          [-2, 0],
          [0, 2],
          [0, -2],
        ].every(([x, y]) => clearLine(grid, q, { x: q.x + x, y: q.y + y }))
      )
        out[i] = q
    }
  }
  const len = out.slice(1).reduce((s, q, i) => s + dist(q, out[i]), 0)
  // Ease back toward the shortest walk on tight bends instead of dropping
  // the entire alternative when a wide swing would miss the rendezvous.
  if (len > length * 1.18) return bias > 0.2 ? solve(rows, desired, grid, length, bias * 0.7) : null
  return out.slice(1, -1).map(({ x, y }) => [+x.toFixed(4), +y.toFixed(4)])
}

const result = {}
for (const map of maps) {
  const data = (result[map.slug] = {})
  for (const [a, b] of map.edges) {
    if (map.points[a].f !== map.points[b].f) continue
    const grid = terrain(map.slug, map.points[a].f)
    const rows = sections(map, a, b, grid)
    data[a + b] = [-2, -1, 1, 2].map((side) => solve(rows, side, grid, map.costs[a + b]))
  }
  console.log(map.id, Object.values(data).flat().filter(Boolean).length, '/', Object.keys(data).length * 4)
}
writeFileSync(new URL('../shared/tracks.json', import.meta.url), JSON.stringify(result) + '\n')
