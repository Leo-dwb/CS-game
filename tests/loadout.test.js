import { test } from 'node:test'
import assert from 'node:assert/strict'
import { presetPlan, timing, tempos } from '../shared/tactics.js'
import {
  balancesFor,
  loadoutFor,
  grenadeCount,
  gunName,
  keepEquipment,
  bill,
  giveGun,
  chooseOwnGun,
  emptyGear,
  shoppingList,
} from '../shared/cards.js'
import { byMap } from '../shared/maps.js'
import { gameAction, gameView, newGame, tick } from '../server/game.js'

const lock = (s, k, plan) => gameAction(s, k, { op: 'ready', plan })
const start = () => newGame({ map: 'Mirage', bot: false })

test('survivors on both teams keep only unspent equipment and pay for additions once', () => {
  const s = start()
  const kit = { ...emptyGear(), armor: 1, flash: 2, smoke: 1 }
  for (const [team, side] of [
    ['A', 'T'],
    ['B', 'C'],
  ]) {
    s.teams[team].balances = Array(5).fill(7000)
    lock(s, team, {
      ...presetPlan(side),
      auto: false,
      loadout: [3, 9, 0, 0, 0],
      gear: Array.from({ length: 5 }, () => ({ ...kit })),
    })
  }
  for (const u of s.units) {
    if (u.index === 1) u.hp = 0
    else Object.assign(u, { blind: 20, hp: 50, gear: { ...kit, flash: 1 } })
  }
  s.clock = 0.05
  tick(s, 0.1)
  assert.equal(s.phase, 'review')
  gameAction(s, 'A', { op: 'next' })
  const before = {}
  for (const k of ['A', 'B']) {
    const t = s.teams[k]
    before[k] = t.balances.slice()
    assert.equal(t.saved[1], null)
    assert.equal(t.plan.loadout[0], 3)
    assert.deepEqual(t.plan.gear[0], { ...kit, flash: 1 })
    const plan = { ...t.plan, ...keepEquipment(t.saved) }
    assert.deepEqual(shoppingList(plan, k === 'A', t.saved), [0, 0, 0, 0, 0])
    plan.gear[0].armor = 2
    plan.gear[0].flash++
    assert.equal(t.saved[0].gear.flash, 1)
    assert.equal(bill(plan, k === 'A', t.saved)[0].total, 550)
    lock(s, k, plan)
    assert.deepEqual(gameView(s, k).team.saved[0], { kit: 3, gear: { ...kit, flash: 1 } })
  }
  for (const k of ['A', 'B']) {
    assert.equal(s.teams[k].balances[0], before[k][0] - 550)
    const [first, second] = s.units.filter((u) => u.team === k)
    assert.equal(first.hp, 100)
    assert.equal(first.kit, 3)
    assert.deepEqual(first.gear, { ...kit, armor: 2 })
    assert.equal(second.kit, 0)
    assert.deepEqual(second.gear, emptyGear())
  }
})

test('a saved gun transfers once, a second copy costs the sender, and the receiver keeps it next round', () => {
  const s = start(),
    t = s.teams.A
  t.saved = [{ kit: 3, gear: emptyGear() }, null, null, null, null]
  t.balances = [2700, 0, 0, 700, 0]
  const plan = { ...t.plan, ...keepEquipment(t.saved) }
  const free = giveGun(plan, t.saved, 0, 1, 3)
  assert.deepEqual(free.loadout, [0, 3, 0, 0, 0])
  assert.deepEqual(shoppingList(free, true, t.saved), [0, 0, 0, 0, 0])
  const paid = giveGun(giveGun(free, t.saved, 0, 2, 3), t.saved, 3, 4, 5)
  assert.deepEqual(shoppingList(paid, true, t.saved), [2700, 0, 0, 700, 0])
  const oneCopy = chooseOwnGun(paid, t.saved, 1, 0)
  assert.deepEqual(oneCopy.loadout, [0, 0, 3, 0, 5])
  assert.deepEqual(shoppingList(oneCopy, true, t.saved), [0, 0, 0, 700, 0])
  const reassigned = giveGun(oneCopy, t.saved, 3, 2, 1)
  assert.deepEqual(reassigned.loadout, [3, 0, 1, 0, 5])
  assert.deepEqual(shoppingList(reassigned, true, t.saved), [0, 0, 0, 1000, 0])
  for (const payers of [null, [], [0, 0, 0, 3, 7], [0, 0, 0, 3, 1.2], [1, 0, 0, 3, 3]])
    assert.throws(() => lock(s, 'A', { ...paid, payers }), /发枪队员无效/)
  assert.throws(() => lock(s, 'A', { ...paid, loadout: [3, 3, 3, 0, 5] }), /余额不足/)
  lock(s, 'A', paid)
  gameAction(s, 'A', { op: 'cancel' })
  lock(s, 'A', JSON.parse(JSON.stringify(t.plan)))
  lock(s, 'B', s.teams.B.plan)
  assert.deepEqual(t.balances, [0, 0, 0, 0, 0])
  assert.deepEqual(
    s.units.slice(0, 5).map((u) => u.kit),
    [0, 3, 3, 0, 5],
  )
  for (const u of s.units.slice(5)) u.hp = 0
  tick(s, 0.1)
  gameAction(s, 'A', { op: 'next' })
  assert.equal(t.plan.payers, undefined)
  assert.deepEqual(t.plan.loadout, [0, 3, 3, 0, 5])
  assert.deepEqual(shoppingList(t.plan, true, t.saved), [0, 0, 0, 0, 0])
  s.round = s.goal * 2 - 2
  s.phase = 'review'
  gameAction(s, 'A', { op: 'next' })
  assert.deepEqual(t.saved, [])
})

test('Mirage 32 and 23 split mid through connector with either ramp or palace, in preview and in play', () => {
  for (const entry of ['A1', 'A2'])
    for (const { id: tempo } of tempos)
      for (const id of ['32A', '23A']) {
        const s = start()
        const plan = { ...presetPlan('T', id, tempo), entry }
        const expected = [
          ['m', 'M', 'w', 'A'],
          [entry === 'A2' ? 'p' : 'a', 'A'],
        ]
        const midCount = Number(id[0])
        assert.deepEqual(timing(byMap.Mirage, 'T', plan).routes, expected)
        lock(s, 'A', { ...plan, via: ['p', 'p'], groups: [0, 0, 0, 0, 0] })
        assert.equal(gameView(s, 'A').team.plan.entry, entry)
        assert.equal(gameView(s, 'B').team.plan.entry, undefined)
        lock(s, 'B', presetPlan('C'))
        const team = s.units.filter((u) => u.team === 'A')
        for (const u of team) assert.deepEqual(u.path, expected[Number(u.index >= midCount)])
        for (const u of s.units) u.blind = 99
        const visits = team.map(() => [])
        while (s.phase === 'live' && team.some((u) => u.path.length)) {
          tick(s, 0.1)
          for (const u of team) {
            const route = visits[u.index]
            if (u.at !== (route.at(-1) ?? 'T')) route.push(u.at)
          }
        }
        for (const u of team) assert.deepEqual(visits[u.index], expected[u.group])
      }
})

test('five independent buys determine starting equipment and individual balances, then round income and side reset', () => {
  const s = start()
  const loadout = [0, 1, 4, 5, 1]
  const plan = { ...presetPlan('T', '32A'), loadout, entry: 'A2' }
  lock(s, 'A', plan)
  assert.deepEqual(balancesFor(s.teams.A), Array(5).fill(800))
  gameAction(s, 'A', { op: 'cancel' })
  lock(s, 'A', plan)
  lock(s, 'B', { ...presetPlan('C'), loadout: [4, 1, 1, 0, 1] })
  const team = s.units.slice(0, 5)
  assert.deepEqual(
    team.map((u) => u.kit),
    loadout,
  )
  assert.deepEqual(
    team.map((u) => u.hp),
    Array(5).fill(100),
  )
  assert.deepEqual(
    team.map((u) => grenadeCount(u.gear)),
    [0, 0, 0, 0, 0],
  )
  assert.deepEqual(s.teams.A.balances, [800, 500, 300, 100, 500])
  assert.deepEqual(s.teams.B.balances, [300, 500, 500, 800, 500])
  assert.equal(gunName(3, true), 'AK-47')
  assert.equal(gunName(3, false), 'M4A1-S')
  assert.equal(gunName(9, false), 'AWP')
  for (const u of s.units.slice(5)) u.hp = 0
  tick(s, 0.1)
  assert.deepEqual(s.teams.A.balances, [4050, 3750, 3550, 3350, 3750])
  assert.deepEqual(s.teams.B.balances, [2300, 2500, 2500, 2800, 2500])
  gameAction(s, 'A', { op: 'next' })
  assert.deepEqual(loadoutFor(s.teams.A.plan), loadout)
  assert.throws(() => lock(s, 'A', { ...plan, loadout: [0, 9, 0, 0, 0] }), /2 号队员余额不足/)
  lock(s, 'A', { ...plan, loadout: [3, 7, 8, 0, 2] })
  lock(s, 'B', s.teams.B.plan)
  assert.deepEqual(s.teams.A.balances, [1350, 2050, 1750, 3350, 2700])
  s.round = s.goal - 1
  s.phase = 'review'
  gameAction(s, 'A', { op: 'next' })
  assert.equal(s.attack, 'B')
  for (const k of ['A', 'B']) {
    assert.deepEqual(balancesFor(s.teams[k]), Array(5).fill(800))
    assert.deepEqual(loadoutFor(s.teams[k].plan), Array(5).fill(0))
    assert.ok(s.teams[k].plan.gear.every((g) => g.armor === 1))
    assert.equal(s.teams[k].plan.entry, undefined)
  }
})

test('invalid menus are rejected before lock, including overspending by one player and unsupported entrances', () => {
  const s = start()
  const plan = presetPlan('T', '32A')
  for (const loadout of [
    null,
    [],
    [1, 2, 3],
    [0, 0, 0, 0, 0, 0],
    [0, 1, 1, 0, '4'],
    [0, 1, 1, 0, -1],
    [999, 0, 0, 0, 0],
    [9, 0, 0, 0, 0],
  ]) {
    assert.throws(() => lock(s, 'A', { ...plan, loadout }))
    assert.equal(s.teams.A.ready, false)
  }
  assert.throws(() => lock(s, 'A', { ...plan, entry: 'B' }))
  assert.throws(() => lock(s, 'A', { ...plan, preset: '32B', entry: 'A2' }))
  assert.throws(() => lock(s, 'B', { ...presetPlan('C'), entry: 'A1' }))
  lock(s, 'A', plan)
  assert.equal(s.teams.A.plan.entry, 'A1')
  lock(s, 'B', presetPlan('C'))
  assert.equal(s.clock, 50)
  assert.equal(s.units[0].speed, 68)
})
