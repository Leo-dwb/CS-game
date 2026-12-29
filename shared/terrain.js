// One cell covers 2 × 2 radar units. Sample polygon interiors at the cell centers.
// Only the redistributable navigation diagrams are used for movement and vision.
export const stride = 512
// Traversable height changes with a gap between the two projected landings.
// Keep solid wall gaps elsewhere, even when narrower than a doorway.
const steps = {
  mirage: [[232, 212, 248, 220]], // B apartments ledge
  dust2: [[474, 400, 522, 414]], // Xbox jump to short
  inferno: [[510, 219, 538, 233]], // B fountain step
}
export function buildGrid(id, mesh) {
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
  return grid
}

// A grenade can land just outside the player navigation mesh. Start rays
// from nearby floor, keeping the original landing point and radius intact.
export function areaOutline(grid, x, y, radius) {
  const open = (x, y) =>
    x >= 0 && x < 1024 && y >= 0 && y < 1024 && grid[Math.floor(y / 2) * stride + Math.floor(x / 2)]
  let ox = 0,
    oy = 0
  if (!open(x, y)) {
    let best = Infinity
    for (let i = Math.floor(x / 2) * 2 - 5; i <= x + 6; i += 2) {
      for (let j = Math.floor(y / 2) * 2 - 5; j <= y + 6; j += 2) {
        const d = Math.hypot(i - x, j - y)
        if (d > 6 || d >= best || !open(i, j)) continue
        best = d
        ox = i - x
        oy = j - y
      }
    }
    // No nearby floor to infer which side of the wall the mark belongs to.
    if (!Number.isFinite(best)) return null
  }
  const points = []
  let clipped = false
  for (let i = 0; i < 128; i++) {
    const angle = (i * Math.PI) / 64
    const vx = Math.cos(angle) * radius - ox,
      vy = Math.sin(angle) * radius - oy
    const steps = Math.ceil(Math.hypot(vx, vy))
    const dx = vx / steps,
      dy = vy / steps
    let n = 1
    while (n <= steps && open(x + ox + dx * n, y + oy + dy * n)) n++
    if (n <= steps) clipped = true
    const limit = Math.min(steps, n - 0.5)
    points.push((ox + dx * limit).toFixed(2) + ',' + (oy + dy * limit).toFixed(2))
  }
  return clipped ? points.join(' ') : null
}
