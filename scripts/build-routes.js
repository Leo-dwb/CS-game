// Compile walkable polylines once. Rebuild after updating a navigation diagram or landmark.
import { writeFileSync } from 'node:fs'
import { arenas } from '../shared/arenas.js'
import { openSegment, terrain, stride as W } from '../server/terrain.js'

const offset = (p) => Math.floor(p.x / 2) + Math.floor(p.y / 2) * W
const center = (i) => ({ x: (i % W) * 2 + 1, y: Math.floor(i / W) * 2 + 1 })
const dirs = [-1, 1, W, -W]
function clearance(grid) {
  const d = grid.slice()
  for (let n = 1; n <= 7; n++) {
    for (let i = W; i < grid.length - W; i++) if (d[i] === n && dirs.every((k) => d[i + k] >= n)) d[i]++
  }
  return d
}
// Integer distance buckets, with a higher traversal cost near a wall.
function route(grid, d, start, end) {
  const source = offset(start),
    target = offset(end)
  if (!grid[source] || !grid[target])
    throw Error('Point outside navigation area: ' + start.name + ' / ' + end.name)
  const costs = new Int32Array(grid.length).fill(2147483647),
    prev = new Int32Array(grid.length)
  const buckets = [[source]]
  costs[source] = 0
  for (let cost = 0; cost < buckets.length && cost < costs[target]; cost++) {
    if (!buckets[cost]) continue
    for (const i of buckets[cost]) {
      if (cost !== costs[i]) continue
      for (const k of dirs) {
        const j = i + k
        if (!grid[j]) continue
        const next = cost + 10 + Math.max(0, 7 - d[j]) * 2
        if (costs[j] <= next) continue
        costs[j] = next
        prev[j] = i
        ;(buckets[next] ??= []).push(j)
      }
    }
  }
  if (!prev[target]) throw Error('Disconnected: ' + start.name + ' / ' + end.name)
  const path = [end]
  for (let i = target; i !== source; i = prev[i]) path.push(center(i))
  path.push(center(source), start)
  path.reverse()
  // Keep the turns needed to clear each corner. Prefer some space from the wall.
  const out = []
  for (let i = 0; i < path.length - 1;) {
    let j = path.length - 1
    for (; j > i + 1; j--) {
      if (!openSegment(grid, path[i], path[j])) continue
      const len = Math.hypot(path[j].x - path[i].x, path[j].y - path[i].y)
      let ok = true
      for (let a = 2; a < len - 2; a += 2) {
        const x = path[i].x + ((path[j].x - path[i].x) * a) / len,
          y = path[i].y + ((path[j].y - path[i].y) * a) / len
        if (d[offset({ x, y })] < Math.min(3, d[offset(path[i])], d[offset(path[j])])) {
          ok = false
          break
        }
      }
      if (ok) break
    }
    i = j
    if (i < path.length - 1) out.push([path[i].x, path[i].y])
  }
  return out
}

const lanes = {}
let errors = 0
for (const map of arenas) {
  const floors = map.frames.map((_, i) => terrain(map.slug, i)),
    distances = floors.map(clearance)
  const lines = (lanes[map.slug] = {})
  for (const [a, b] of map.edges) {
    const start = map.points[a],
      end = map.points[b]
    if (start.f !== end.f) continue
    try {
      const turns = route(floors[start.f], distances[start.f], start, end)
      if (turns.length) lines[a + b] = turns
      if (process.argv.includes('--inspect')) {
        const pts = [[start.x, start.y], ...turns, [end.x, end.y]]
        const length = pts
          .slice(1)
          .reduce((sum, [x, y], i) => sum + Math.hypot(x - pts[i][0], y - pts[i][1]), 0)
        const ratio = length / Math.hypot(start.x - end.x, start.y - end.y)
        if (ratio > 1.9)
          console.log(map.slug, a + b, start.name, end.name, ratio.toFixed(1), Math.round(length))
      }
    } catch (e) {
      errors++
      console.error(map.id, a + b, e.message)
    }
  }
}
if (errors) throw Error(errors + ' invalid lanes')
writeFileSync(new URL('../shared/lanes.json', import.meta.url), JSON.stringify(lanes) + '\n')
