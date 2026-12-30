import { emptyGear } from '../shared/cards.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byMap, dist, maps } from '../shared/maps.js'
import { track, trackPosition } from '../shared/tracks.js'
import { choices, presetPlan, tempos, timing } from '../shared/tactics.js'
import { newGame, gameAction, tick, restoreGame, gameView } from '../server/game.js'
import { terrain, clearLine } from '../server/terrain.js'
import { boardLayout } from '../client/board-layout.js'

function match(map, attack, defense = presetPlan('C')) {
  const s = newGame({ map, bot: false })
  gameAction(s, 'A', { op: 'ready', plan: attack })
  gameAction(s, 'B', { op: 'ready', plan: defense })
  // Isolate movement. Neither party can interrupt a deployment by shooting.
  for (const u of s.units) u.blind = 99
  return s
}
function checkSpacing(s) {
  for (const [i, u] of s.units.entries()) {
    for (const v of s.units.slice(i + 1)) {
      if (v.team === u.team && v.f === u.f)
        assert.ok(dist(u, v) >= 30, s.map + ' ' + u.id + ' overlaps ' + v.id + ' at ' + s.time)
    }
  }
}
const distanceToLane = (p, pts) =>
  Math.min(
    ...pts.slice(1).map((b, i) => {
      const a = pts[i],
        dx = b.x - a.x,
        dy = b.y - a.y
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
      return dist(p, { x: a.x + t * dx, y: a.y + t * dy })
    }),
  )
for (const map of maps) {
  test(
    map.id + ' teammates follow distinct lines even at equal travel, and turning retraces each line',
    () => {
      for (const side of ['T', 'C'])
        for (const play of choices(side)) {
          const plan = presetPlan(side, play.id)
          const s = side === 'T' ? match(map.id, plan) : match(map.id, presetPlan('T'), plan)
          const units = s.units.filter((u) => u.at === side)
          for (const u of units)
            for (const v of units) {
              if (v.index <= u.index || v.group !== u.group) continue
              let from = side,
                spread = 0
              for (const to of u.path) {
                const length = map.costs[from + to]
                if (map.points[from].f === map.points[to].f)
                  for (let d = 10; d < length; d += 10) {
                    const p = trackPosition(map, from, to, u.lane, d)
                    const q = trackPosition(map, from, to, v.lane, d)
                    assert.ok(dist(p, trackPosition(map, to, from, -u.lane, length - d)) < 1e-6)
                    spread = Math.max(spread, dist(p, q))
                  }
                from = to
              }
              assert.ok(spread >= 4, play.id + ' identical walking lines ' + u.id + ' ' + v.id)
            }
        }
    },
  )
  test(map.id + ' lanes stay on navigable ground and meet their anchors', () => {
    for (const [a, b] of map.edges) {
      for (const lane of [-2, -1, 1, 2]) {
        const { points } = track(map, a, b, lane)
        assert.deepEqual(points, track(map, b, a, -lane).points.slice().reverse())
        for (let i = 1; i < points.length; i++)
          if (points[i].f === points[i - 1].f)
            assert.ok(
              clearLine(terrain(map.slug, points[i].f), points[i - 1], points[i]),
              map.id + ' ' + a + b + ' ' + lane + ' ' + i,
            )
      }
      const pts = map.segments[a + b]
      assert.deepEqual(pts[0], map.points[a])
      assert.deepEqual(pts.at(-1), map.points[b])
      assert.deepEqual(pts.slice().reverse(), map.segments[b + a])
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1],
          q = pts[i]
        if (p.f !== q.f) {
          assert.equal(map.id, 'Nuke')
          continue
        }
        assert.ok(clearLine(terrain(map.slug, p.f), p, q), map.id + ' ' + a + b + ' #' + i)
      }
    }
  })
  test(map.id + ' all tempos and all attack/defense presets follow their preview to the last bend', () => {
    for (const { id: tempo } of tempos)
      for (const [n, choice] of choices('T')
        .filter((play) => play.goals[0] === play.goals[1])
        .entries()) {
        const attack = presetPlan('T', choice.id, tempo)
        const defense = presetPlan('C', choices('C')[n % choices('C').length].id, tempo)
        const s = match(map.id, attack, defense)
        checkSpacing(s)
        const plans = { A: timing(map, 'T', attack), B: timing(map, 'C', defense) }
        for (const u of s.units) assert.deepEqual(u.path, plans[u.team].routes[u.group])
        const routes = plans.A.routes
        assert.equal(routes[0].at(-1), routes[1].at(-1))
        assert.notEqual(routes[0].at(-2), routes[1].at(-2))
        assert.equal(s.units.filter((u) => u.team === 'A' && u.group === 0).length, choice.n)
        const observed = s.units.map(() => [])
        const waits = new Set()
        const entered = []
        while (
          s.phase === 'live' &&
          s.units.some((u) => u.path.length || !u.post || dist(u, u.post) > 0.01)
        ) {
          tick(s, 0.1)
          for (const [i, u] of s.units.entries()) {
            const site = map.points[u.dest]
            if (u.team === 'A' && u.f === site.f && dist(u, site) <= 46) entered[u.group] ??= s.time
            if (u.stage?.remaining === 0) waits.add(i)
            const trace = observed[i]
            if ((trace.at(-1) ?? (i < 5 ? 'T' : 'C')) !== u.at) trace.push(u.at)
            if (u.joining) {
              assert.ok(clearLine(terrain(map.slug, u.f), u, u.backtrack?.[0] ?? map.points[u.at]))
            } else if (u.path.length) {
              const lane = track(map, u.at, u.path[0], u.lane).points
              assert.ok(distanceToLane(u, lane) < 1e-5, 'off route ' + u.id + ' ' + choice.id)
              assert.equal(u.f, lane[0].f)
            }
          }
        }
        assert.equal(waits.size, tempo === 'rush' ? 0 : 5)
        if (choice.n !== 5)
          assert.ok(
            Math.abs(entered[0] - entered[1]) <= 0.201,
            map.id + ' ' + choice.id + ' ' + tempo + ' entry times ' + entered,
          )
        checkSpacing(s)
        for (const [i, u] of s.units.entries()) {
          assert.deepEqual(observed[i], plans[u.team].routes[u.group])
          assert.equal(u.at, u.dest)
          assert.ok(
            u.post && dist(u, u.post) < 0.01,
            'did not reach post ' + choice.id + ' ' + tempo + ' ' + u.id,
          )
          assert.ok(dist(u, map.points[u.dest]) <= 105)
          assert.ok(Number.isFinite(u.angle))
          if (u.id === s.bomb.carrier || u.post.objective) assert.ok(dist(u, map.points[u.dest]) < 46)
          const steps = [map.points[u.dest], ...u.post.via, u]
          for (let j = 1; j < steps.length; j++)
            assert.ok(clearLine(terrain(map.slug, u.f), steps[j - 1], steps[j]))
        }
      }
  })
}

test('entry waits for the actual second group, holds utility and lets a manual rush override', () => {
  const s = match('Mirage', presetPlan('T', '32B', 'rush'))
  for (const u of s.units.slice(0, 5)) {
    u.blind = 0
    u.gear = { ...emptyGear(), flash: 1, smoke: 1 }
    if (u.group === 1) u.delay += 1.7
  }
  gameAction(s, 'B', { op: 'order', card: 'hold', group: -1 })
  for (let i = 0; i < 200 && !s.units[0].waiting; i++) tick(s, 0.1)
  assert.ok(s.units[0].waiting)
  assert.deepEqual(s.teams.A.executions, {})
  const command = structuredClone(s)
  gameAction(command, 'A', { op: 'order', card: 'rush', group: 0 })
  tick(command, 0.1)
  assert.equal(command.teams.A.sync, null)
  assert.ok(!command.units[0].waiting)
  assert.ok(dist(command.units[0], s.units[0]) > 0)
  for (let i = 0; i < 80 && s.teams.A.sync; i++) tick(s, 0.1)
  assert.ok(s.log.some((line) => line.includes('两路就位')))
  assert.ok(s.teams.A.executions.B.smoke)
  for (let i = 0; i < 10; i++) tick(s, 0.1)
  assert.ok(s.teams.A.executions.B.flash)
})

test('guards change angles on walkable ground, hold overrides autonomous positioning', () => {
  for (const map of maps) {
    const s = match(map.id, presetPlan('T', '32B'), presetPlan('C', 'ct3AB', 'rush'))
    gameAction(s, 'A', { op: 'order', card: 'hold', group: -1 })
    const guards = s.units.slice(5)
    for (let i = 0; i < 260 && guards.some((u) => !u.post || dist(u, u.post) > 0.01); i++) tick(s, 0.1)
    for (const u of guards) u.blind = 0
    const old = structuredClone(guards)
    gameAction(s, 'B', { op: 'order', card: 'hold', group: 1 })
    const moved = new Set()
    for (let i = 0; i < 75; i++) {
      const last = structuredClone(guards)
      tick(s, 0.1)
      for (const u of guards) {
        assert.ok(dist(u, last[u.index]) <= 6.81)
        if (u.group === 1) assert.equal(dist(u, old[u.index]), 0)
        else if (dist(u, old[u.index]) > 19) moved.add(u.id)
        if (u.post.adjusting) assert.ok(clearLine(terrain(map.slug, u.f), u.post.via.at(-1), u.post))
      }
    }
    assert.ok(moved.size >= 1, map.id + ' defenders did not adjust')
  }
})

test('preset roles are validated and assignments cannot be overridden by a client', () => {
  const s = newGame({ map: 'Mirage', bot: false })
  const p = presetPlan('T', '32B', 'rush')
  const send = (plan) => gameAction(s, 'A', { op: 'ready', plan })
  assert.throws(() => send({ ...p, tempo: 'warp' }))
  assert.throws(() => send({ ...p, preset: 'ct3AB' }))
  send({ ...p, routes: ['M', 'M'], groups: [1, 1, 1, 1, 1] })
  assert.deepEqual(s.teams.A.plan, { ...p, gear: Array.from({ length: 5 }, emptyGear) })
  assert.deepEqual(timing(byMap.Mirage, 'T', p).routes, [
    ['t', 'u', 'b', 'B'],
    ['m', 'M', 's', 'B'],
  ])
  assert.equal(gameView(s, 'B').team.plan.preset, 'ctDefault')
})
test('mid-lane turn does not teleport, other group keeps its original route and tempo', () => {
  const s = match('Mirage', presetPlan('T', '32B', 'control'))
  for (let i = 0; i < 38; i++) tick(s, 0.1)
  const original = structuredClone(s.units)
  gameAction(s, 'A', { op: 'order', card: 'A', group: 0 })
  tick(s, 0.1)
  for (const u of s.units.slice(0, 5)) {
    assert.ok(dist(u, original[u.index]) <= 8.01)
    if (u.group === 0) {
      assert.equal(u.dest, 'A')
      assert.equal(u.stage, null)
    } else {
      assert.equal(u.dest, 'B')
      assert.equal(u.mode, 'quiet')
    }
  }
})
test('legacy rooms use the current physical map exactly once', () => {
  const s = match('Mirage', presetPlan('T', '32B'))
  const u = s.units[0]
  Object.assign(u, { at: 'M', x: 512, y: 270, path: [], dest: 'M' })
  delete u.travel
  restoreGame(s)
  assert.equal(dist(u, byMap.Mirage.points.M), 0)
  const current = structuredClone(s)
  restoreGame(s)
  assert.deepEqual(s, current)
  const doc = { map: 'Mirage', floor: 0, items: [{ tool: 'CT', x: 489, y: 920, floor: 0 }] }
  const fixed = boardLayout(doc)
  assert.deepEqual(fixed.items, doc.items)
  assert.deepEqual(boardLayout(fixed), fixed)
  assert.equal(doc.layout, undefined)
})

test('a dropped bomb stays on its lane, and only one teammate is assigned without a detour', () => {
  const s = match('Mirage', presetPlan('T', '32B', 'rush'))
  gameAction(s, 'A', { op: 'order', group: 1, card: 'hold' })
  for (let n = 0; n < 15; n++) tick(s, 0.1)
  const [carrier, mate] = s.units
  const order = mate.path.slice()
  const spot = { x: carrier.x, y: carrier.y, f: carrier.f, travel: carrier.travel, next: carrier.path[0] }
  carrier.hp = 0
  // Simulate a longer gap to the next player to force a designated retrieval.
  mate.travel = 0
  Object.assign(mate, { x: byMap.Mirage.points.T.x, y: byMap.Mirage.points.T.y })
  s.units[2].hp = 0
  Object.assign(s.bomb, { carrier: null, drop: carrier.at, spot })
  tick(s, 0.1)
  assert.equal(s.bomb.retriever, mate.id)
  assert.deepEqual(mate.path, order)
  assert.equal(gameView(s, 'B').bomb.spot, undefined)
  for (let i = 0; i < 25 && !s.bomb.carrier; i++) tick(s, 0.1)
  assert.equal(s.bomb.carrier, mate.id)
  assert.equal(s.bomb.spot, null)
  assert.equal(s.log.filter((m) => m.includes('前往回收')).length, 1)
  assert.equal(mate.dest, 'B')
  assert.equal(s.units[3].mode, 'hold')
})
