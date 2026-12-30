import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bpView, swap } from '../shared/bp.js'
import { gearFor, gunName, loadoutFor, shoppingList } from '../shared/cards.js'
import { gameAction, newGame, restoreGame, tick } from '../server/game.js'

function assertPistolRound(s) {
  for (const k of ['A', 'B']) {
    const plan = s.teams[k].plan
    const attack = k === s.attack
    assert.deepEqual(loadoutFor(plan), Array(5).fill(0))
    assert.equal(gunName(plan.kit, attack), attack ? 'Glock-18' : 'USP-S')
    assert.ok(gearFor(plan).every((gear) => gear.armor === 1))
    assert.deepEqual(shoppingList(plan, attack), Array(5).fill(650))
  }
}

test('solo can start on either side and keeps that choice for a rematch', () => {
  for (const openingSide of ['CT', 'T']) {
    const s = newGame({ map: 'Mirage', bot: true, openingSide })
    const attack = openingSide === 'T' ? 'A' : 'B'
    assert.equal(s.attack, attack)
    assertPistolRound(s)
    gameAction(s, 'A', { op: 'ready', plan: s.teams.A.plan })
    assert.equal(s.bomb.carrier, attack + '1')
    assert.deepEqual(s.teams.A.balances, Array(5).fill(150))
    s.phase = 'review'
    s.round = s.goal - 1
    gameAction(s, 'A', { op: 'next' })
    assert.equal(s.attack, swap(attack))
    assertPistolRound(s)
    s.phase = 'done'
    gameAction(s, 'A', { op: 'rematch' })
    assert.equal(s.attack, attack)
    assertPistolRound(s)
  }
})

for (const bo of [1, 3, 5]) {
  test('BO' + bo + ' locks BP picks and sides, plays in sequence and ends at a majority', () => {
    let s = newGame({ bo, bot: false, goal: 7, first: 'B' })
    const choose = (role, data) =>
      gameAction(s, role, {
        op: 'veto',
        move: { version: s.series.veto.version, op: 'choose', ...data },
      })
    assert.throws(() => gameAction(s, 'A', { op: 'startSeries' }))
    assert.throws(() => choose('A', { map: 'Mirage' }), /还没有轮到你/)
    for (let step = 0; !bpView(s.series.veto).finished; step++) {
      const { current, available } = bpView(s.series.veto)
      choose(current.team, current.kind === 'side' ? { side: step % 2 ? 'CT' : 'T' } : { map: available[0] })
    }
    const { picks } = bpView(s.series.veto)
    assert.equal(picks.length, bo)
    s = JSON.parse(JSON.stringify(s))
    restoreGame(s)
    assert.throws(() => gameAction(s, 'B', { op: 'startSeries' }))
    gameAction(s, 'A', { op: 'startSeries' })
    assert.throws(() => choose('B', { side: 'T' }))
    const mapsToWin = Math.floor(bo / 2) + 1
    for (let i = 0; i < mapsToWin; i++) {
      assert.equal(s.map, picks[i].map)
      assert.equal(s.attack, picks[i].t)
      assert.equal(s.round, 1)
      assert.deepEqual(s.score, { A: 0, B: 0 })
      assertPistolRound(s)
      for (const k of ['A', 'B']) gameAction(s, k, { op: 'ready', plan: s.teams[k].plan })
      s.score.A = s.goal - 1
      for (const u of s.units) if (u.team === 'B') u.hp = 0
      tick(s, 0.1)
      assert.deepEqual(s.series.results[i], { map: picks[i].map, winner: 'A', score: { A: 7, B: 0 } })
      if (i < mapsToWin - 1) {
        assert.throws(() => gameAction(s, 'A', { op: 'rematch' }))
        assert.throws(() => gameAction(s, 'B', { op: 'nextMap' }))
        gameAction(s, 'A', { op: 'nextMap' })
      }
    }
    assert.equal(s.series.winner, 'A')
    assert.throws(() => gameAction(s, 'A', { op: 'nextMap' }))
    gameAction(s, 'A', { op: 'rematch' })
    assert.equal(s.phase, 'veto')
    assert.equal(s.series.veto.bo, bo)
    assert.equal(s.series.results.length, 0)
    assert.equal(s.match, 2)
  })
}
