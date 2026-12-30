import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byMap, maps, dist, lanePosition } from '../shared/maps.js'
import { newGame, gameAction, gameView, tick } from '../server/game.js'
import { terrain, clearLine } from '../server/terrain.js'
import { findPeek } from '../server/peek.js'
import { presetPlan } from '../shared/tactics.js'

function duel() {
  const s = newGame({ map: 'Mirage', bot: false })
  for (const [k, side] of [
    ['A', 'T'],
    ['B', 'C'],
  ])
    gameAction(s, k, { op: 'ready', plan: presetPlan(side) })
  const u = s.units[0],
    e = s.units[5],
    m = byMap.Mirage
  s.units = [u, e]
  s.teams.A.sync = null
  s.bomb.carrier = null
  Object.assign(u, m.points.A, {
    at: 'A',
    travel: 0,
    path: ['k'],
    dest: 'k',
    nextShot: 0,
    delay: 0,
    joining: false,
  })
  Object.assign(e, m.points.k, {
    at: 'k',
    travel: 0,
    path: [],
    dest: 'k',
    nextShot: 99,
    mode: 'hold',
    joining: false,
  })
  return { s, u, e }
}
test('every map offers walkable corners that break actual sight and give a short exposure', () => {
  for (const m of maps) {
    const grid = terrain(m.slug)
    let found
    for (const [a, b] of m.edges) {
      if (m.points[a].f || m.points[b].f || m.costs[a + b] < 75) continue
      const enemy = m.points[a],
        u = { ...lanePosition(m, a, b, Math.min(m.costs[a + b], 125)), f: 0 }
      found = findPeek({ map: m.id, units: [], fx: [] }, u, enemy)
      if (found) break
    }
    assert.ok(found, m.id)
    assert.ok(clearLine(grid, found.origin, found.hide))
    assert.ok(clearLine(grid, found.out, found.hide))
    assert.ok(!clearLine(grid, found.hide, found.aim))
    assert.ok(clearLine(grid, found.out, found.aim))
  }
})
test('takes cover after first shot, peeks, fires, ducks and rejoins without skipping route distance', () => {
  const { s, u, e } = duel()
  const phases = new Set(),
    shots = [],
    grid = terrain('mirage')
  for (let i = 0; i < 36; i++) {
    const prior = { x: u.x, y: u.y }
    tick(s, 0.1)
    if (u.peek) phases.add(u.peek.phase)
    assert.ok(dist(u, prior) < 10)
    assert.equal(u.travel, 0)
    for (const fx of s.fx)
      if (fx.life === 0.22) {
        assert.ok(clearLine(grid, fx, e))
        shots.push(s.time)
      }
    if (u.peek?.phase === 'wait' || u.peek?.phase === 'recover') {
      assert.ok(!clearLine(grid, u, e))
      assert.equal(gameView(s, 'B').units.length, 1)
      assert.equal(shots.length, u.peek.phase === 'wait' ? 1 : 2)
    }
    if (!u.peek) break
  }
  assert.deepEqual([...phases], ['hide', 'wait', 'peek', 'aim', 'duck', 'recover', 'rejoin'])
  // The enemy can become visible again when the original route resumes.
  for (let i = 1; i < shots.length; i++) assert.ok(shots[i] - shots[i - 1] >= 0.67)
  assert.ok(dist(u, byMap.Mirage.points.A) < 0.001)
})
test('smoke prevents a follow-up shot and hold interrupts a peek without teleporting', () => {
  for (const hold of [false, true]) {
    const { s, u } = duel()
    for (let i = 0; i < 6 && u.peek?.phase !== 'wait'; i++) tick(s, 0.1)
    assert.equal(u.peek.phase, 'wait')
    const before = { x: u.x, y: u.y }
    if (hold) gameAction(s, 'A', { op: 'order', group: -1, card: 'hold' })
    else s.fx.push({ kind: 'smoke', f: 0, x: 510, y: 800, radius: 46, life: 5 })
    for (let i = 0; i < 18; i++) {
      tick(s, 0.1)
      assert.ok(!s.fx.some((f) => f.kind === 'fire' && f.life === 0.22))
      if (hold) assert.equal(dist(before, u), 0)
    }
    if (hold) {
      gameAction(s, 'A', { op: 'order', group: -1, card: 'B' })
      tick(s, 0.1)
      assert.ok(dist(u, before) > 0 && dist(u, before) < 10)
    }
  }
})
test('no detour while planting or defusing', () => {
  for (const defusing of [true, false]) {
    const { s, u } = duel()
    if (defusing) {
      s.attack = 'B'
      s.planted = 'A'
    } else s.bomb.carrier = u.id
    tick(s, 0.1)
    assert.ok(!u.peek)
  }
})
