import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byMap, maps, dist } from '../shared/maps.js'
import { presetPlan } from '../shared/tactics.js'
import { gameAction, gameView, newGame, tick } from '../server/game.js'
import { blockedBySmoke, deploy } from '../server/utility.js'
import { terrain, clearLine } from '../server/terrain.js'

import { emptyGear, grenadeCount } from '../shared/cards.js'
const standard = () => Array.from({ length: 5 }, () => ({ ...emptyGear(), smoke: 1, flash: 1 }))
function match(map = 'Mirage', preset = '32B', changes = {}) {
  const s = newGame({ map, bot: false })
  gameAction(s, 'A', {
    op: 'ready',
    plan: { ...presetPlan('T', preset, 'rush'), gear: standard(), ...changes },
  })
  gameAction(s, 'B', { op: 'ready', plan: { ...presetPlan('C', 'ct3AB', 'rush'), gear: standard() } })
  for (const u of s.units) u.nextShot = 99
  return s
}
const inventory = (s, k) => s.units.filter((u) => u.team === k).reduce((n, u) => n + grenadeCount(u.gear), 0)
const advance = (s, n) => {
  for (let i = 0; i < n; i++) tick(s, 0.1)
}

test('all seven maps execute one smoke followed by one flash before entry, including the lower floor', () => {
  for (const map of maps)
    for (const preset of ['32B', '23A', '41A', '50B']) {
      const s = match(map.id, preset),
        site = map.points[preset.at(-1)]
      const check = map.id + ' ' + preset
      let first, flash
      for (let i = 0; i < 200 && !s.planted; i++) {
        tick(s, 0.1)
        const smoke = s.fx.find((e) => e.kind === 'smoke')
        if (smoke && !first) {
          first = s.time
          assert.equal(smoke.f, site.f)
          assert.equal(inventory(s, 'A'), 9, check)
          assert.ok(dist(smoke, site) > smoke.radius)
          assert.ok(clearLine(terrain(map.slug, site.f), smoke, smoke))
        }
        if (!flash) {
          flash = s.fx.find((e) => e.kind === 'flash')
          assert.ok(
            !s.units.some((u) => u.team === 'A' && u.f === site.f && dist(u, site) <= 46),
            check + ' entered too early',
          )
          if (flash) {
            assert.ok(first && s.time - first >= 0.35, check)
            assert.equal(dist(flash, site), 0)
            assert.equal(flash.f, site.f)
            assert.equal(inventory(s, 'A'), 8)
          }
        }
      }
      assert.ok(flash, check)
      assert.equal(inventory(s, 'A'), 8, check)
      assert.equal(inventory(s, 'B'), 10, check)
      assert.equal(s.log.filter((l) => l.includes('自动')).length, 2)
      assert.equal(
        gameView(s, 'B').log.some((l) => l.includes('自动')),
        false,
      )
    }
})
test('auto preference survives switching and halftime, costs no card cooldown and does not control the opponent', () => {
  const s = match('Mirage', '32B', { auto: false })
  assert.throws(() => gameAction(s, 'A', { op: 'auto', enabled: 'off' }))
  gameAction(s, 'A', { op: 'auto', enabled: true })
  assert.equal(s.teams.A.cd, 0)
  gameAction(s, 'A', { op: 'auto', enabled: false })
  assert.equal(s.teams.B.plan.auto, true)
  advance(s, 88)
  assert.equal(inventory(s, 'A'), 10)
  assert.ok(!s.log.some((line) => line.includes('自动')))
  gameAction(s, 'A', { op: 'order', card: 'burst', group: 1 })
  assert.equal(inventory(s, 'A'), 9)
  assert.equal(s.units[3].gear.flash, 0)
  assert.ok(s.fx.some((e) => e.kind === 'flash'))
  s.phase = 'review'
  s.round = s.goal - 1
  gameAction(s, 'A', { op: 'next' })
  assert.equal(s.attack, 'B')
  assert.equal(s.teams.A.plan.auto, false)
  assert.equal(s.teams.B.plan.auto, true)
})
test('empty kit never throws, a lone remaining grenade is used for the entry flash', () => {
  const s = match('Mirage', '32A', { kit: 0, gear: Array.from({ length: 5 }, emptyGear) })
  advance(s, 125)
  assert.ok(!s.log.some((line) => line.includes('自动')))
  assert.throws(() => gameAction(s, 'A', { op: 'order', card: 'burst', group: 0 }))
  const t = match('Mirage', '32B')
  for (const u of t.units) if (u.team === 'A') u.gear = { ...emptyGear(), flash: u.index === 0 ? 1 : 0 }
  advance(t, 125)
  assert.ok(t.log.some((line) => line.includes('自动丢闪')))
  assert.ok(!t.log.some((line) => line.includes('封烟')))
  assert.equal(inventory(t, 'A'), 0)
})
test('CT saves utility during deployment and uses it on the ordered retake', () => {
  const s = match('Mirage', '32B', { auto: false })
  gameAction(s, 'B', { op: 'order', card: 'hold', group: -1 })
  for (let i = 0; i < 200 && !s.planted; i++) tick(s, 0.1)
  assert.equal(s.planted, 'B')
  assert.equal(inventory(s, 'B'), 10)
  gameAction(s, 'B', { op: 'order', card: 'back', group: -1 })
  advance(s, 120)
  assert.equal(inventory(s, 'B'), 8)
  assert.ok(s.teams.B.executions.B.flash)
  assert.equal(s.teams.B.executions.A, undefined)
})
test('smoke blocks both views and incoming flashes, expires, and never crosses floors', () => {
  const s = match()
  const a = s.units[0],
    b = s.units[5],
    center = byMap.Mirage.points.A
  s.units = [a, b]
  s.bomb.carrier = null
  Object.assign(a, center, { mode: 'hold', gear: { ...emptyGear(), smoke: 1, flash: 2 } })
  Object.assign(b, center, { mode: 'hold', x: center.x + 24 })
  const visible = (k) => gameView(s, k).units.length
  assert.equal(visible('A'), 2)
  assert.equal(visible('B'), 2)
  assert.ok(deploy(s, a, 'smoke', center))
  assert.ok(blockedBySmoke(s, a, b))
  assert.equal(blockedBySmoke(s, { ...a, f: 1 }, { ...b, f: 1 }), false)
  assert.equal(visible('A'), 1)
  assert.equal(visible('B'), 1)
  deploy(s, a, 'flash', center)
  assert.equal(b.blind, 0)
  advance(s, 56)
  assert.equal(visible('A'), 2)
  deploy(s, a, 'flash', center)
  assert.equal(a.blind, 0)
  assert.ok(b.blind > 1.5)
  assert.equal(visible('B'), 1)
  advance(s, 17)
  assert.equal(visible('B'), 2)
  a.gear.flash = 1
  b.f = 1
  assert.equal(deploy(s, a, 'flash', b), false)
  assert.equal(a.gear.flash, 1)
  deploy(s, a, 'flash', center)
  assert.equal(b.blind, 0)
})
