import { byMap, dist } from '../shared/maps.js'
import { terrain, clearLine, walkableLine } from './terrain.js'
import { blockedBySmoke, burning } from './utility.js'
import { walkTo } from './positions.js'
import { kits } from '../shared/cards.js'

const point = ({ x, y, f }) => ({ x, y, f })
const directions = Array.from({ length: 24 }, (_, i) => [
  Math.cos((i * Math.PI) / 12),
  Math.sin((i * Math.PI) / 12),
])

// Find a short walk into real shadow behind a wall. The exposed point lies
// on that same walk. A single straight segment makes every exit reversible.
export function findPeek(s, u, enemy) {
  const grid = terrain(byMap[s.map].slug, u.f)
  if (u.f !== enemy.f || !clearLine(grid, u, enemy) || blockedBySmoke(s, u, enemy)) return null
  const mates = s.units.filter((v) => v !== u && v.team === u.team && v.hp > 0 && v.f === u.f)
  const range = dist(u, enemy)
  let best = -Infinity,
    choice = null
  for (const [dx, dy] of directions) {
    const along = (d) => ({ x: u.x + dx * d, y: u.y + dy * d, f: u.f })
    const retreat = (dx * (u.x - enemy.x) + dy * (u.y - enemy.y)) / (range || 1)
    if (retreat < -0.55) continue
    for (const d of [16, 24, 34, 46, 60]) {
      const hide = along(d)
      if (!walkableLine(grid, u, hide) || burning(s, hide)) break
      if (clearLine(grid, hide, enemy) || clearLine(grid, along(d - 5), enemy)) continue
      const spacing = Math.min(44, ...mates.flatMap((v) => [dist(v, hide), dist(v.peek?.hide ?? v, hide)]))
      if (spacing < 25) continue
      let edge = d - 6
      while (edge > 0 && !clearLine(grid, along(edge), enemy)) edge -= 3
      const out = along(Math.max(0, edge - 6))
      if (
        !clearLine(grid, out, enemy) ||
        !walkableLine(grid, out, hide) ||
        blockedBySmoke(s, out, enemy) ||
        burning(s, out)
      )
        continue
      // Favor a lateral shoulder peek and room for a teammate to trade.
      const score = spacing * 0.55 - d * 0.7 - Math.abs(retreat) * 11 - dist(hide, out) * 0.35
      if (score > best) {
        best = score
        choice = { origin: point(u), hide, out, aim: point(enemy), phase: 'hide' }
      }
      break
    }
  }
  return choice
}

function onObjective(s, u) {
  if (u.id === s.bomb.retriever || u.returnPoint) return true
  const points = byMap[s.map].points
  if (s.bomb.carrier === u.id) return ['A', 'B'].some((k) => u.f === points[k].f && dist(u, points[k]) < 76)
  return s.planted && u.team !== s.attack && u.f === points[s.planted].f && dist(u, points[s.planted]) < 66
}

export function cancelPeek(u) {
  if (u.peek && u.peek.phase !== 'rejoin') {
    u.peek.phase = 'rejoin'
    u.intent = '归位'
  }
}

// Called after the regular sight and weapon checks. Remember only the last
// visible position. An empty peek cannot fire on a target hidden by fog.
export function stepPeek(s, u, enemy, fired, dt, waiting) {
  if (u.mode === 'hold' || u.delay > 0) return false
  const blocked = waiting || u.joining || u.blind > 0 || u.stage?.remaining === 0 || onObjective(s, u)
  if (!u.peek) {
    if (!enemy || blocked || u.nextShot > kits[u.kit].delay || u.peekAfter > s.time || s.clock < 3)
      return false
    u.peekAfter = s.time + 0.45
    const choice = findPeek(s, u, enemy)
    if (!choice) return false
    u.peek = choice
    u.peek.resume = u.intent
  }
  const p = u.peek
  if (blocked || burning(s, p.hide) || s.clock < 2.5) cancelPeek(u)
  if (enemy && !u.blind) p.aim = point(enemy)
  const step = dt * u.speed * 1.38
  if (p.phase === 'rejoin') {
    if (walkTo(u, p.origin, step)) {
      if (u.intent === '归位') u.intent = p.resume ?? null
      delete u.peek
      u.peekAfter = s.time + 1.65
    }
    return true
  }
  if (p.phase === 'hide' || p.phase === 'duck') {
    const first = p.phase === 'hide'
    u.intent = first ? '找掩体' : '回掩体'
    if (walkTo(u, p.hide, step)) {
      p.phase = first ? 'wait' : 'recover'
      p.until = s.time + (first ? 0.16 + 0.04 * (u.index % 3) : 0.25)
    }
  } else if (p.phase === 'wait') {
    u.intent = '隐蔽'
    if (s.time >= p.until && u.nextShot <= dist(p.hide, p.out) / (u.speed * 1.38) + 0.05) {
      p.phase = 'peek'
    }
  } else if (p.phase === 'peek' || p.phase === 'aim') {
    u.intent = '探身'
    if (fired || burning(s, p.out) || (p.phase === 'aim' && s.time >= p.until)) {
      p.phase = 'duck'
      u.intent = '回掩体'
      walkTo(u, p.hide, step)
    } else if (p.phase === 'peek' && walkTo(u, p.out, step)) {
      p.phase = 'aim'
      p.until = s.time + 0.3
    }
  } else if (p.phase === 'recover' && s.time >= p.until) {
    // A guard can keep the new cover. A moving player goes back to their
    // exact point on the route before resuming the original maneuver.
    const map = byMap[s.map],
      anchor = map.points[u.at]
    if (
      u.post &&
      !u.aid &&
      !u.path.length &&
      !u.post.objective &&
      !enemy &&
      dist(p.hide, anchor) <= 104 &&
      walkableLine(terrain(map.slug, u.f), anchor, p.hide)
    ) {
      u.post = { ...u.post, ...p.hide, via: [], walked: 0, adjusting: false, angle: u.angle }
      u.checkAt = s.time + 1.2
      u.intent = null
      delete u.peek
      u.peekAfter = s.time + 0.8
    } else {
      u.intent = '归位'
      p.phase = 'rejoin'
    }
  }
  u.angle = Math.atan2(p.aim.y - u.y, p.aim.x - u.x)
  return true
}
