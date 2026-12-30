import previous from '../shared/legacy-points.json' with { type: 'json' }
import { byMap } from '../shared/maps.js'
import { demoNumbers } from '../shared/demo.js'

// Old rooms used hand-placed points on a 1000 × 760 diagram. Warp a copy using nearby
// landmarks on the same floor. Never write to a saved record simply because it was opened.
export function boardLayout(doc) {
  const map = byMap[doc.map]
  const floor = map.frames[doc.floor] ? doc.floor : 0
  // Older demo boards stored C1..C5 and T1..T5. Keep the original team slots.
  if (doc.snapshot) {
    const items = doc.items.map((item) => {
      const numbers = demoNumbers[item.tool]
      if (!numbers || !/^[CT][1-5]$/.test(item.text)) return item
      return { ...item, text: numbers[Number(item.text[1]) - 1] }
    })
    return { ...doc, floor, items }
  }
  if (doc.layout === 2) return floor === doc.floor ? doc : { ...doc, floor }
  // A previous backend stripped the layout field from some new-radar documents.
  // Points below the old canvas cannot safely be projected a second time.
  if (doc.items.some((p) => p.y > 760 || p.x > 1000 || p.points?.some(([x, y]) => x > 1000 || y > 760)))
    return { ...doc, layout: 2, floor }
  function migrate(item) {
    const layer = map.frames[item.floor] ? item.floor : 0
    const [left, top, width, height] = map.frames[layer]
    const anchors = Object.entries(previous[doc.map]).filter(([k]) => map.points[k].f === layer)
    function project(x, y) {
      let dx = 0,
        dy = 0,
        total = 0
      for (const [key, [oldX, oldY]] of anchors) {
        const w = 1 / Math.max(1, (x - oldX) ** 2 + (y - oldY) ** 2)
        dx += (map.points[key].x + ((x - oldX) * width) / 1000) * w
        dy += (map.points[key].y + ((y - oldY) * height) / 760) * w
        total += w
      }
      return [
        Math.round(Math.min(left + width, Math.max(left, dx / total))),
        Math.round(Math.min(top + height, Math.max(top, dy / total))),
      ]
    }
    const [x, y] = project(item.x, item.y)
    return { ...item, x, y, floor: layer, points: item.points?.map(([x, y]) => project(x, y)) }
  }
  return { ...doc, layout: 2, floor, items: doc.items.map(migrate) }
}
