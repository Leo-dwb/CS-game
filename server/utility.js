import { byMap, dist, lanePosition, path } from '../shared/maps.js'
import { routeLength } from '../shared/tactics.js'
import { clearLine, terrain } from './terrain.js'
import { kinds } from '../shared/cards.js'
import { areaRadius } from '../shared/overview.js'

export function burning(s, p) {
  return s.fx.some(
    (e) =>
      e.kind === 'flame' &&
      e.life > 0 &&
      p.f === e.f &&
      dist(e, p) < e.radius &&
      clearLine(terrain(byMap[s.map].slug, e.f), e, p),
  )
}

// Smoothing a route must not turn a safe detour into a run through fire.
export function crossesFire(s, a, b) {
  return s.fx.some((e) => {
    if (e.kind !== 'flame' || e.life <= 0 || e.f !== a.f || e.team === a.team) return false
    const dx = b.x - a.x,
      dy = b.y - a.y
    const t = Math.max(0, Math.min(1, ((e.x - a.x) * dx + (e.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
    const p = { x: a.x + t * dx, y: a.y + t * dy }
    return dist(p, e) < e.radius && clearLine(terrain(byMap[s.map].slug, a.f), e, p)
  })
}

export function blockedBySmoke(s, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = dx * dx + dy * dy
  if (a.f !== b.f || len < 18 ** 2) return false
  return s.fx.some((f) => {
    if (f.kind !== 'smoke' || f.f !== a.f || f.life <= 0) return false
    const k = Math.max(0, Math.min(1, ((f.x - a.x) * dx + (f.y - a.y) * dy) / len))
    const nearest = { x: a.x + dx * k, y: a.y + dy * k }
    const gap = f.radius ** 2 - ((nearest.x - f.x) ** 2 + (nearest.y - f.y) ** 2)
    if (gap <= 0) return false
    const grid = terrain(byMap[s.map].slug, f.f)
    if (clearLine(grid, f, nearest)) return true
    // The nearest point may be behind a corner while the rest of the
    // sightline crosses the visible edge of the smoke.
    const step = 2 / Math.sqrt(len)
    for (let d = step; d * d * len < gap; d += step) {
      for (const t of [k - d, k + d]) {
        if (t >= 0 && t <= 1) {
          const p = { x: a.x + dx * t, y: a.y + dy * t }
          if (dist(f, p) < f.radius && clearLine(grid, f, p)) return true
        }
      }
    }
    return false
  })
}

export function deploy(s, u, kind, point) {
  if (!kinds.includes(kind) || !u.gear[kind] || u.hp <= 0 || u.f !== point.f) return false
  u.gear[kind]--
  const life = { smoke: 5.5, flash: 1.1, he: 0.75, flame: 4 }[kind]
  const type = kind === 'flame' ? (u.team === s.attack ? 'fire' : 'incendiary') : kind
  const radius = areaRadius(byMap[s.map].slug, type) ?? { flash: 144, he: 95 }[kind]
  const fx = {
    kind,
    team: u.team,
    x: point.x,
    y: point.y,
    f: u.f,
    life,
    radius,
    owner: u.id,
  }
  s.fx.push(fx)
  if (kind === 'flash') {
    const grid = terrain(byMap[s.map].slug, point.f)
    for (const e of s.units) {
      if (e.hp <= 0 || e.team === u.team || e.f !== point.f || dist(point, e) > fx.radius) continue
      if (clearLine(grid, point, e) && !blockedBySmoke(s, point, e)) e.blind = Math.max(e.blind, 1.65)
    }
  }
  return true
}

// Resolve these alongside gunfire so eliminations and C4 drops share one path.
export function utilityHits(s, dt) {
  const hits = []
  for (const fx of s.fx) {
    if (fx.kind !== 'flame' && fx.kind !== 'he') continue
    const flame = fx.kind === 'flame'
    if (!flame && fx.exploded) continue
    const grid = terrain(byMap[s.map].slug, fx.f)
    if (
      flame &&
      s.fx.some(
        (e) =>
          e.kind === 'smoke' &&
          e.f === fx.f &&
          e.life > 0 &&
          dist(e, fx) <= e.radius &&
          clearLine(grid, e, fx),
      )
    ) {
      fx.life = 0
      continue
    }
    if (!flame) fx.exploded = true
    const owner = s.units.find((u) => u.id === fx.owner)
    for (const e of s.units) {
      if (e.hp <= 0 || e.team === fx.team || e.f !== fx.f) continue
      const d = dist(fx, e)
      if (d >= fx.radius || !clearLine(grid, fx, e)) continue
      hits.push([owner, e, flame ? 20 * dt : Math.max(1, 68 * (1 - d / fx.radius)), fx.kind])
    }
  }
  return hits
}

// Choose an approach from the other spawn, avoiding the entrances our own
// groups are using. Only the map and friendly orders inform the decision.
function screenPoint(s, k, site, attackers) {
  const map = byMap[s.map],
    anchor = map.points[site]
  const other = k === s.attack ? 'C' : 'T'
  const approaches = map.adj[site].filter((key) => map.points[key].f === anchor.f)
  const friendly = new Set(attackers.map((u) => u.path.at(-2) ?? u.at))
  const cost = (key) => routeLength(map, other, path(map, other, key)) + (friendly.has(key) ? 2000 : 0)
  const key = approaches.sort((a, b) => cost(a) - cost(b))[0]
  const length = map.costs[site + key]
  let d = Math.min(85, length)
  let pos = lanePosition(map, site, key, d)
  while (dist(pos, anchor) < 62 && d + 8 <= Math.min(length, 146))
    pos = lanePosition(map, site, key, (d += 8))
  return { ...pos, f: anchor.f }
}

export function autoUtility(s, notify) {
  const map = byMap[s.map]
  const waiting = new Set()
  for (const k of ['A', 'B']) {
    const team = s.teams[k]
    if (team.plan.auto === false || team.sync) continue
    if (k === s.attack ? s.planted : !s.planted) continue
    const done = (team.executions ??= {})
    for (const site of ['A', 'B']) {
      if (done[site]?.flash || (s.planted && site !== s.planted)) continue
      const anchor = map.points[site]
      const wave = s.units.filter(
        (u) => u.team === k && u.hp > 0 && u.dest === site && u.path.at(-1) === site && u.mode !== 'hold',
      )
      const approaching = wave
        .map((u) => ({ u, left: routeLength(map, u.at, u.path) - u.travel }))
        .filter(({ u, left }) => !u.joining && !u.stage && u.delay <= 0 && left <= 365)
        .sort((a, b) => a.left - b.left)
      const close = approaching.filter(({ u }) => u.f === anchor.f)
      if (!close.length) continue
      const lead = close[0],
        range = dist(lead.u, anchor)
      if (lead.left > 225 && (lead.left > 305 || range > 128)) continue
      const available = close.map((a) => a.u).filter((u) => u.blind <= 0)
      const smoke = available.findLast((u) => u.gear.smoke)
      const flash = available.find((u) => u.gear.flash)
      const incomingFlash = approaching.some(({ u }) => u.blind <= 0 && u.gear.flash)
      if (!smoke && !incomingFlash) continue
      const action = (done[site] ??= {})
      // A teammate carrying the flash can still be on the stairs. Wait
      // outside the site briefly, never for an entire rotation or lost kit.
      if (
        action.smoke != null &&
        incomingFlash &&
        s.time - action.smoke < 2 &&
        (!flash || s.time - action.smoke < 0.35)
      ) {
        for (const { u, left } of close) if (left <= 78 || dist(u, anchor) <= 70) waiting.add(u)
      }
      if (action.smoke == null && smoke && lead.left > 58) {
        const u = smoke
        deploy(s, u, 'smoke', screenPoint(s, k, site, wave))
        action.smoke = s.time
        notify(s, k + ' 队 · ' + u.id + ' 自动封烟 · ' + site + ' 区')
      } else if (
        flash &&
        (lead.left <= 157 || range <= 110 || (action.smoke != null && s.time - action.smoke >= 0.9)) &&
        (action.smoke == null || s.time - action.smoke >= 0.35)
      ) {
        const u = flash
        deploy(s, u, 'flash', anchor)
        action.flash = true
        notify(s, k + ' 队 · ' + u.id + ' 自动丢闪 · ' + site + ' 区')
      }
    }
  }
  return waiting
}
