import assert from 'node:assert/strict'
import { test } from 'node:test'
import { byMap, dist } from '../shared/maps.js'
import { terrain, clearLine, walkableLine } from '../server/terrain.js'
import { newGame, gameAction, gameView, tick } from '../server/game.js'
import { exchange, loss, chooseThreat, dispatch } from '../server/assist.js'
import { presetPlan } from '../shared/tactics.js'

const m = byMap.Mirage,
  grid = terrain('mirage')
function setup(side = 'A') {
  const s = newGame({ map: 'Mirage', bot: false })
  for (const [k, role] of [
    ['A', 'T'],
    ['B', 'C'],
  ])
    gameAction(s, k, { op: 'ready', plan: presetPlan(role) })
  s.teams.A.sync = null
  s.bomb.carrier = null
  const [caller, helper, other] = s.units.filter((u) => u.team === side)
  const foe = s.units.find((u) => u.team !== side)
  s.units = [caller, helper, foe]
  for (const u of [caller, helper, other, foe])
    Object.assign(u, {
      path: [],
      at: 'M',
      dest: 'A',
      delay: 0,
      nextShot: 99,
      joining: false,
      stage: null,
      peekAfter: 90,
      mode: 'hold',
    })
  Object.assign(caller, m.points.A)
  Object.assign(foe, m.points.k)
  Object.assign(helper, { x: 430, y: 630, f: 0, mode: 'normal', nextShot: 0 })
  Object.assign(other, { x: 450, y: 630, f: 0, mode: 'normal' })
  return { s, caller, helper, other, foe }
}
for (const team of ['A', 'B'])
  test(team + ' sends a nearby teammate around the wall to a shooting angle, then resumes', () => {
    const { s, caller, helper, foe } = setup(team)
    const start = { x: helper.x, y: helper.y }
    assert.ok(!clearLine(grid, helper, foe))
    caller.nextShot = 0
    tick(s, 0.1)
    caller.nextShot = 99
    tick(s, 0.1)
    assert.ok(helper.aid.path.length >= 3)
    assert.equal(gameView(s, team).units.find((v) => v.id === helper.id).helping, '支援')
    assert.ok(!gameView(s, foe.team).log.some((line) => line.includes('支援')))
    assert.equal(gameView(s, team).calls, undefined)
    assert.equal(gameView(s, team).units.find((v) => v.id === helper.id).aid, undefined)
    let shot = false
    for (let i = 0; i < 80 && helper.aid; i++) {
      const last = { x: helper.x, y: helper.y }
      tick(s, 0.1)
      assert.ok(dist(last, helper) <= 10)
      assert.ok(walkableLine(grid, last, helper))
      if (s.fx.some((e) => e.kind === 'fire' && e.life === 0.22 && e.x === last.x && e.y === last.y)) {
        assert.ok(clearLine(grid, last, foe))
        assert.equal(helper.covering, '集火')
        shot = true
      }
    }
    assert.ok(shot)
    assert.equal(helper.aid, undefined)
    assert.ok(dist(helper, start) < 0.01)
  })

test('a nearby kill takes priority for five seconds only with personal visibility', () => {
  const { s, caller, helper, foe } = setup()
  Object.assign(helper, { x: 555, y: 780 })
  const nearer = { ...foe, id: 'B2', x: 490, y: 777 }
  exchange(s, foe, caller, true)
  caller.hp = 0
  loss(s, caller, foe)
  assert.equal(chooseThreat(s, helper, [nearer, foe]).target, foe)
  assert.equal(chooseThreat(s, helper, [nearer]).target, nearer)
  assert.equal(chooseThreat(s, helper, []).target, undefined)
  tick(s, 0.1)
  assert.equal(helper.covering, '补枪')
  assert.ok(s.fx.some((f) => f.kind === 'fire' && f.X === foe.x))
  s.time = 5.1
  assert.equal(chooseThreat(s, helper, [nearer, foe]).target, nearer)
})

test('one reinforcement per fight, an explicit hold stops it immediately', () => {
  const { s, caller, helper, other, foe } = setup()
  s.units.push(other)
  exchange(s, caller, foe, true)
  tick(s, 0.1)
  const responding = s.units.filter((u) => u.aid)
  assert.equal(responding.length, 1)
  const [u] = responding
  exchange(s, u, foe, true)
  tick(s, 0.1)
  assert.equal(s.units.filter((v) => v.aid).length, 1)
  const pos = { x: u.x, y: u.y }
  gameAction(s, 'A', { op: 'order', card: 'hold', group: -1 })
  for (let i = 0; i < 20; i++) tick(s, 0.1)
  assert.equal(dist(pos, u), 0)
  gameAction(s, 'A', { op: 'order', card: 'B', group: -1 })
  tick(s, 0.1)
  assert.equal(u.dest, 'B')
  assert.ok(dist(pos, u) <= 10)
})

test('no detours across floors, away from C4, during a manual order, or during staged entry', () => {
  for (const state of [
    { f: 1 },
    { manualUntil: 5 },
    { mode: 'hold' },
    { blind: 1 },
    { waiting: true },
    { stage: { remaining: 0 } },
    { x: 950, y: 820 },
    { carrier: true },
  ]) {
    const { s, helper, caller, foe } = setup()
    Object.assign(helper, state)
    if (state.carrier) s.bomb.carrier = helper.id
    exchange(s, caller, foe, true)
    dispatch(
      s,
      () => false,
      () => assert.fail(JSON.stringify(state)),
    )
    assert.equal(helper.aid, undefined)
  }
})
test('a one-cell corner cannot be clipped by relief or peek movement', () => {
  const a = { x: 227.3736906675702, y: 591.3408040020329 }
  const b = { x: 238.68739916655497, y: 602.6545125010176 }
  assert.equal(walkableLine(terrain('anubis'), a, b), false)
  assert.equal(walkableLine(terrain('anubis'), b, a), false)
})
