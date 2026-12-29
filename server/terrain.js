import { readFileSync } from 'node:fs'
import { buildGrid, stride } from '../shared/terrain.js'

export { stride }
const cache = new Map()
export function terrain(slug, floor = 0) {
  const id = slug + (floor ? '_lower' : '')
  if (cache.has(id)) return cache.get(id)
  const mesh = readFileSync(new URL('../shared/navigation/de_' + id + '.svg', import.meta.url), 'utf8')
  const grid = buildGrid(id, mesh)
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

// Local footwork can skim a blocked cell for less than one radar unit.
// Visit every grid crossing instead of sampling the segment at intervals.
export function walkableLine(grid, a, b) {
  let x = Math.floor(a.x / 2),
    y = Math.floor(a.y / 2)
  const endX = Math.floor(b.x / 2),
    endY = Math.floor(b.y / 2)
  const dx = b.x - a.x,
    dy = b.y - a.y,
    sx = Math.sign(dx),
    sy = Math.sign(dy)
  const stepX = 2 / Math.abs(dx),
    stepY = 2 / Math.abs(dy)
  let tx = dx ? ((sx > 0 ? x + 1 : x) * 2 - a.x) / dx : Infinity
  let ty = dy ? ((sy > 0 ? y + 1 : y) * 2 - a.y) / dy : Infinity
  while (grid[y * stride + x]) {
    if (x === endX && y === endY) return true
    if (x === endX || (y !== endY && ty < tx)) {
      y += sy
      ty += stepY
    } else {
      x += sx
      tx += stepX
    }
  }
  return false
}
