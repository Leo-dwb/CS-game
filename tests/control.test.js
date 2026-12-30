import { test } from 'node:test'
import assert from 'node:assert/strict'
import { maps, dist } from '../shared/maps.js'
import { controlPreset, ctDefault } from '../shared/tactics.js'
import { gameAction, gameView, newGame, tick } from '../server/game.js'
import { terrain, walkableLine } from '../server/terrain.js'

function round(map, openingSide = 'T') {
  const s = newGame({ map: map.id, bot: false, openingSide })
  const attack = s.attack
  const defense = attack === 'A' ? 'B' : 'A'
  assert.equal(s.teams[attack].plan.preset, controlPreset)
  assert.deepEqual(s.teams[attack].plan.groups, [0, 0, 0, 1, 2])
  assert.equal(s.teams[defense].plan.preset, ctDefault)
  for (const k of ['A', 'B']) gameAction(s, k, { op: 'ready', plan: s.teams[k].plan })
  const attackers = s.units.filter((u) => u.team === attack)
  // Isolate the movement and plant rules from combat and retreat orders.
  for (const u of s.units.filter((u) => u.team === defense)) {
    Object.assign(u, { f: 2, mode: 'hold', stage: null })
  }
  return { s, attack, attackers }
}

test('T sends three through mid and one to each approach, then adjusts positions while waiting', () => {
  for (const map of maps) {
    const { s, attack, attackers } = round(map)
    const goals = attackers.map((u) => u.dest)
    assert.deepEqual(goals.slice(0, 3), ['M', 'M', 'M'])
    assert.equal(new Set(goals).size, 3)
    assert.ok(goals.slice(3).every((key) => key !== 'A' && key !== 'B'))
    let positions
    const moved = Array(5).fill(false)
    for (let i = 0; i < 360; i++) {
      const prev = attackers.map(({ x, y }) => ({ x, y }))
      tick(s, 0.1)
      if (s.teams[attack].controlReady && attackers.every((u) => u.post && !u.post.adjusting)) {
        positions ??= attackers.map(({ x, y }) => ({ x, y }))
      }
      for (const [j, u] of attackers.entries()) {
        assert.ok(dist(u, prev[j]) <= 10.1, map.id + ' step limit')
        assert.ok(walkableLine(terrain(map.slug, u.f), prev[j], u), map.id + ' walkability')
        assert.equal(u.dest, goals[j])
        if (positions && dist(u, positions[j]) >= 12) moved[j] = true
      }
    }
    assert.ok(gameView(s, attack).team.controlReady, map.id + ' mid ready')
    assert.ok(moved.every(Boolean), map.id + ' all five should adjust their position')
    assert.equal(s.planted, null)
  }
})

test('when the host starts CT, T can command a flank alone or send everyone to A or B', () => {
  const mirage = maps.find((map) => map.id === 'Mirage')
  for (const site of ['A', 'B']) {
    const { s, attack, attackers } = round(mirage, 'CT')
    assert.equal(attack, 'B')
    while (!s.teams[attack].controlReady && s.time < 25) tick(s, 0.1)
    assert.ok(s.teams[attack].controlReady)
    gameAction(s, attack, { op: 'order', group: 2, card: 'hold' })
    const flank = { ...attackers[4] }
    for (let i = 0; i < 20; i++) tick(s, 0.1)
    assert.equal(dist(attackers[4], flank), 0)
    assert.ok(attackers.slice(0, 4).every((u) => u.mode !== 'hold'))
    gameAction(s, attack, { op: 'order', group: -1, card: site })
    assert.ok(attackers.every((u) => u.dest === site && !u.mapControl))
    while (s.phase === 'live' && !s.planted) tick(s, 0.1)
    assert.equal(s.planted, site)
  }
})
