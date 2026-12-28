import { readFileSync } from 'node:fs'

// One cell covers 2 × 2 radar units. Sample polygon interiors at the cell centers.
// Only the redistributable navigation diagrams are used for movement and vision.
export const stride = 512
const cache = new Map()
// Traversable height changes with a gap between the two projected landings.
// Keep solid wall gaps elsewhere, even when narrower than a doorway.
const steps = {
  mirage: [[232, 212, 248, 220]], // B apartments ledge
  dust2: [[474, 400, 522, 414]], // Xbox jump to short
  inferno: [[510, 219, 538, 233]], // B fountain step
}
export function terrain(slug, floor = 0) {
  const id = slug + (floor ? '_lower' : '')
  if (cache.has(id)) return cache.get(id)
  const mesh = readFileSync(new URL('../shared/navigation/de_' + id + '.svg', import.meta.url), 'utf8')
  const grid = new Uint8Array(stride ** 2)
  for (const [, polygon] of mesh.matchAll(/M([0-9.,L]+)Z/g)) {
    const p = polygon.split('L').map((pair) => pair.split(',').map((n) => Number(n) / 2))
    const ys = p.map((v) => v[1])
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(stride, Math.max(...ys)); y++) {
      const cuts = []
      for (let i = 0; i < p.length; i++) {
        const [x1, y1] = p[i],
          [x2, y2] = p[(i + 1) % p.length]
        if (y1 > y + 0.5 !== y2 > y + 0.5) cuts.push(x1 + ((x2 - x1) * (y + 0.5 - y1)) / (y2 - y1))
      }
      cuts.sort((a, b) => a - b)
      for (let j = 0; j < cuts.length; j += 2) {
        const begin = Math.max(0, Math.ceil(cuts[j] - 0.5)),
          end = Math.min(stride, Math.ceil(cuts[j + 1] - 0.5))
        grid.fill(1, y * stride + begin, y * stride + end)
      }
    }
  }
  // Close one-cell seams at changes in elevation.
  const raw = grid.slice()
  for (let i = stride; i < grid.length - stride; i++)
    if ((raw[i - 1] && raw[i + 1]) || (raw[i - stride] && raw[i + stride])) grid[i] = 1
  for (const [x, y, right, bottom] of steps[id] ?? [])
    for (let row = y >> 1; row < bottom / 2; row++)
      grid.fill(1, row * stride + (x >> 1), row * stride + (right >> 1))
  cache.set(id, grid)
  return grid
}
export function clearLine(grid, a, b) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)))
  for (let i = 0; i <= n; i++) {
    const x = Math.floor((a.x + ((b.x - a.x) * i) / n) / 2)
    const y = Math.floor((a.y + ((b.y - a.y) * i) / n) / 2)
    if (!grid[y * stride + x]) return false
  }
  return true
}
