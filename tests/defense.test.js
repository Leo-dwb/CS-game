import { test } from 'node:test'
import assert from 'node:assert/strict'
import { maps, dist } from '../shared/maps.js'
import { ctDefault, ctPressA, choices, pressEntries, presetPlan, timing } from '../shared/tactics.js'
import { newGame, gameAction, tick } from '../server/game.js'
import { terrain, walkableLine } from '../server/terrain.js'

function round(map, plan = {}) {
  const s = newGame({ map: map.id, bot: false, openingSide: 'CT' })
  gameAction(s, 'A', { op: 'ready', plan: { ...s.teams.A.plan, ...plan } })
  gameAction(s, 'B', { op: 'ready', plan: s.teams.B.plan })
  const guards = s.units.slice(0, 5)
  // Keep the opposing team out of sight to check the exact routes and positions.
  for (const u of s.units.slice(5)) Object.assign(u, { mode: 'hold', stage: null, f: 2 })
  return { s, guards }
}

function settle(s, guards, map) {
  for (let i = 0; i < 300 && guards.some((u) => u.path.length || !u.post); i++) {
    const last = guards.map(({ x, y, f }) => ({ x, y, f }))
    tick(s, 0.1)
    for (const [j, u] of guards.entries()) {
      if (u.f !== last[j].f) continue
      assert.ok(dist(u, last[j]) <= 10.1, map.id + ' step limit')
      assert.ok(walkableLine(terrain(map.slug, u.f), last[j], u), map.id + ' walkability')
    }
  }
  assert.ok(
    guards.every((u) => u.post && !u.path.length),
    map.id + ' arrival',
  )
}

test('all seven maps offer two different A approaches and keep the 1 mid and 2 B defenders', () => {
  assert.deepEqual(
    choices('C').map(({ id }) => id),
    [ctDefault, ctPressA],
  )
  for (const map of maps) {
    const { guards: base } = round(map)
    assert.deepEqual(
      base.map((u) => u.dest),
      ['A', 'A', 'M', 'B', 'B'],
    )
    const options = pressEntries(map)
    assert.equal(new Set(options.map((e) => e.key)).size, 2)
    for (const { key } of options) {
      const plan = { ...presetPlan('C', ctPressA), pressEntry: key, tempo: 'rush' }
      const { s, guards } = round(map, plan)
      const { routes } = timing(map, 'C', plan)
      assert.deepEqual(
        guards.map((u) => u.dest),
        [key, key, 'M', 'B', 'B'],
      )
      for (const u of guards) {
        assert.deepEqual(u.path, routes[u.group])
        assert.equal(u.mode, 'normal')
        assert.equal(u.stage, null)
      }
      settle(s, guards, map)
    }
  }
})

test('mid-round CT pressure sends exactly the A pair, rejects invalid orders and yields to post-plant retake', () => {
  for (const map of maps) {
    const { s, guards } = round(map)
    settle(s, guards, map)
    const entry = pressEntries(map)[1].key
    assert.throws(() => gameAction(s, 'B', { op: 'pressA', pressEntry: entry }))
    assert.throws(() => gameAction(s, 'A', { op: 'pressA', pressEntry: 'B' }))
    for (const card of ['quiet', 'rush']) {
      assert.throws(() => gameAction(s, 'A', { op: 'order', card, group: -1 }))
    }
    const others = structuredClone(guards.slice(2))
    gameAction(s, 'A', { op: 'pressA', pressEntry: entry })
    assert.deepEqual(guards.slice(2), others)
    assert.ok(guards.slice(0, 2).every((u) => u.dest === entry && u.pressuring))
    assert.throws(() => gameAction(s, 'A', { op: 'pressA', pressEntry: entry }))
    settle(s, guards, map)
    s.planted = 'B'
    s.clock = 20
    s.time += 5
    tick(s, 0.1)
    assert.ok(guards.slice(0, 2).every((u) => u.dest === 'B' && !u.pressuring))
  }
})
