import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  gunCost,
  gearCost,
  emptyGear,
  shoppingList,
  recommendedBuy,
  validGear,
  grenadeCount,
} from '../shared/cards.js'
import { presetPlan } from '../shared/tactics.js'
import { newGame, gameAction, gameView, tick } from '../server/game.js'
import { deploy } from '../server/utility.js'
import { byMap } from '../shared/maps.js'

const create = () => newGame({ map: 'Mirage', bot: false })
const plan = (side, gear = {}) => ({
  ...presetPlan(side, side === 'T' ? '32B' : undefined, 'rush', 0),
  gear: Array.from({ length: 5 }, () => ({ ...emptyGear(), ...gear })),
})
const lock = (s, k, plan) => gameAction(s, k, { op: 'ready', plan })
test('weapon, armor and grenade price lists are independent and side-specific', () => {
  for (const [attack, prices] of [
    [true, [0, 300, 1050, 2700, 500, 700, 1400, 1700, 1800, 4750]],
    [false, [0, 300, 1250, 2900, 500, 700, 1400, 1700, 1950, 4750]],
  ]) {
    assert.deepEqual(
      prices.map((v, i) => gunCost(i, attack)),
      prices,
    )
    const bag = { ...emptyGear(), armor: 2, smoke: 1, flash: 1, flame: 1, he: 1 }
    assert.equal(gearCost(bag, attack), attack ? 2200 : 2300)
    assert.equal(gearCost({ ...emptyGear(), armor: 1 }, attack), 650)
    for (let cash = 0; cash <= 16000; cash += 50) {
      const p = recommendedBuy(Array(5).fill(cash), attack)
      assert.ok(shoppingList(p, attack).every((n) => n <= cash))
      assert.ok(p.gear.every(validGear))
    }
  }
})
test('reject malformed bags, excess utility and purchases exceeding even one individual balance', () => {
  const s = create()
  for (const bad of [
    { armor: 3 },
    { armor: -1 },
    { he: 2 },
    { flash: 3 },
    { smoke: -1 },
    { smoke: 0.5 },
    { flame: 2 },
    { smoke: 1, flash: 2, flame: 1, he: 1 },
    { armor: 1, flash: 1 },
    { smoke: 1, cost: -300 },
  ]) {
    const p = plan('T')
    Object.assign(p.gear[3], bad)
    assert.throws(() => lock(s, 'A', p))
  }
  const buy = plan('T', { flame: 1, flash: 2 })
  lock(s, 'A', buy)
  assert.throws(() => lock(s, 'B', plan('C', { flame: 1, flash: 2 })), /余额不足/)
  assert.equal(gameView(s, 'B').team.plan.gear[0].flame, 0)
  lock(s, 'B', plan('C', { flame: 1, smoke: 1 }))
  assert.deepEqual(s.teams.A.balances, Array(5).fill(0))
  assert.deepEqual(s.teams.B.balances, Array(5).fill(0))
  assert.equal(grenadeCount(s.units[0].gear), 3)
})
test('manual throw consumes only the ordered type and group, no automatic substitution', () => {
  const s = create(),
    p = plan('T')
  p.gear[4].he = 1
  p.gear[1].flame = 1
  lock(s, 'A', p)
  lock(s, 'B', plan('C'))
  const order = (group, grenade) => gameAction(s, 'A', { op: 'order', group, card: 'burst', grenade })
  assert.throws(() => order(0, 'he'))
  assert.throws(() => order(1, 'flash'))
  assert.throws(() => order(1, 'bad'))
  order(1, 'he')
  assert.equal(s.fx[0].kind, 'he')
  assert.equal(s.units[4].gear.he, 0)
  assert.equal(s.units[1].gear.flame, 1)
  assert.equal(gameView(s, 'A').fx[0].owner, undefined)
  assert.equal(s.teams.A.plan.gear[4].he, 1)
})
test('HE hits once, armor reduces damage, flame burns until smoke extinguishes it', () => {
  const s = create()
  s.teams.B.cash = 1000
  const defense = plan('C')
  defense.gear[1].armor = 1
  defense.gear[2].armor = 2
  lock(s, 'A', plan('T', { he: 1, flame: 1 }))
  lock(s, 'B', defense)
  const center = byMap.Mirage.points.A
  const victims = s.units.slice(5, 8)
  for (const u of s.units) {
    u.mode = 'hold'
    u.nextShot = 99
  }
  for (const u of victims) Object.assign(u, center)
  assert.ok(deploy(s, s.units[0], 'he', center))
  const hp = () => victims.map((u) => u.hp)
  tick(s, 0.1)
  assert.deepEqual(hp(), [32, 44, 49])
  tick(s, 0.1)
  assert.deepEqual(hp(), [32, 44, 49])
  assert.ok(deploy(s, s.units[0], 'flame', center))
  tick(s, 0.1)
  tick(s, 0.1)
  assert.deepEqual(hp(), [28, 40, 45])
  s.units[2].gear.smoke = 1
  deploy(s, s.units[2], 'smoke', center)
  tick(s, 0.1)
  tick(s, 0.1)
  assert.deepEqual(hp(), [28, 40, 45])
  assert.ok(!s.fx.some((f) => f.kind === 'flame'))
})
test('auto entry uses only the purchased smoke and flash and preserves fire and HE', () => {
  for (const gear of [
    { smoke: 1, he: 1 },
    { flash: 1, flame: 1 },
    { he: 1, flame: 1 },
  ]) {
    const s = create()
    lock(s, 'A', plan('T', gear))
    lock(s, 'B', plan('C'))
    for (const u of s.units) u.nextShot = 99
    for (let n = 0; n < 170; n++) tick(s, 0.1)
    assert.equal(s.log.filter((line) => line.includes('封烟')).length, gear.smoke ?? 0)
    assert.equal(s.log.filter((line) => line.includes('丢闪')).length, gear.flash ?? 0)
    for (const u of s.units.slice(0, 5)) {
      assert.equal(u.gear.flame, gear.flame ?? 0)
      assert.equal(u.gear.he, gear.he ?? 0)
    }
  }
})
