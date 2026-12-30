import test from 'node:test'
import assert from 'node:assert/strict'
import { maps, path, pool } from '../shared/maps.js'
import { createBP, bpView, actBP, swap } from '../shared/bp.js'
import { day, enterQuiz, newQuiz, quizView, quizAction } from '../server/guess.js'
import { loadPool, selectTeams } from '../server/data.js'
import { gameAction, newGame, tick, gameView } from '../server/game.js'
import { recommendedBuy, balancesFor, grenadeCount, roundSeconds, bombSeconds } from '../shared/cards.js'
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs'
import { deploymentRoute, byMap } from '../shared/maps.js'

for (const bo of [1, 3, 5])
  test('BO' + bo + ' order, both starting teams, both side rules', () => {
    for (const first of ['A', 'B'])
      for (const knife of [true, false]) {
        const opt = { bo, knife, first, teams: { A: '蓝队', B: '黄队' } }
        const bp = createBP(opt),
          a = first,
          b = swap(a)
        const steps =
          bo === 1 ? [a, a, b, b, b, a] : bo === 3 ? [a, b, a, b, b, a, b, a] : [a, b, a, b, b, a, a, b, b, a]
        if (!knife) steps.push(b)
        const bans = bo === 1 ? 'bbbbbb' : bo === 3 ? 'bbpspsbb' : 'bbpspspsps'
        const kinds = bans + (knife ? '' : 's')
        for (const [version, team] of steps.entries()) {
          const { current, available } = bpView(bp)
          assert.equal(current.team, team)
          assert.equal(current.kind, { p: 'pick', s: 'side', b: 'ban' }[kinds[version]])
          const msg = { op: 'choose', version, map: available[0], side: 'CT' }
          assert.throws(() => actBP(bp, swap(team), msg))
          assert.throws(() => actBP(bp, 'viewer', msg))
          actBP(bp, team, msg)
          assert.throws(() => actBP(bp, team, msg))
        }
        const end = bpView(bp)
        assert.equal(end.finished, true)
        assert.equal(end.picks.length, bo)
        assert.equal(end.available.length, 1)
        for (const p of end.picks.slice(0, -1)) {
          assert.equal(p.ct, swap(p.team))
          assert.equal(p.t, p.team)
        }
        if (knife) assert.equal(end.picks.at(-1).knife, true)
        else assert.equal(end.picks.at(-1).ct, b)
      }
  })
test('mutual consent, cancellation, offline and stale lock', () => {
  const bp = createBP({ teams: { A: 'A', B: 'B' } })
  actBP(bp, 'A', { op: 'choose', map: pool[0], version: 0 })
  actBP(bp, 'B', { op: 'undo', version: 1 })
  assert.throws(() => actBP(bp, 'B', { op: 'respond', allow: true, version: 2 }))
  assert.throws(() => actBP(bp, 'B', { op: 'choose', map: pool[1], version: 2 }))
  actBP(bp, 'A', { op: 'respond', allow: false, version: 2 })
  assert.equal(bp.log.length, 1)
  actBP(bp, 'local', { op: 'undo', version: 3 }, true)
  assert.equal(bp.log.length, 0)
})
test('top 20 plus top 5 China, active IDs deduplicated, optional override', () => {
  const teams = Array.from({ length: 28 }, (_, i) => ({
    rank: i + 1,
    name: 'T' + i,
    china: i === 1 || i >= 20,
    players: [{ id: 'p' + i }],
  }))
  const p = selectTeams(teams.reverse())
  assert.equal(p.length, 24)
  assert.deepEqual(
    p.slice(20).map((x) => x.id),
    ['p20', 'p21', 'p22', 'p23'],
  )
  assert.equal(selectTeams(teams, ['T26']).at(-1).id, 'p26')
  teams[0].players = [{ id: 'P0' }]
  assert.equal(selectTeams(teams, ['T27']).length, 20)
  assert.throws(() => selectTeams(teams, ['unknown']))
})
test('Beijing midnight and deterministic daily, 8 guesses, only three clues', () => {
  const snap = loadPool(null, null)
  assert.equal(day(Date.parse('2026-11-09T15:59:59Z')), '2026-11-09')
  assert.equal(day(Date.parse('2026-11-09T16:00:00Z')), '2026-11-10')
  const daily = () => newQuiz('daily', 'a', snap, 'test-key')
  const s = daily()
  assert.equal(s.answer, daily().answer)
  const online = new Set(['A'])
  const attempt = (i) => quizAction(s, 'A', { op: 'guess', index: i }, online)
  for (let j = 1; j <= 8; j++) {
    const i = (s.answer + j) % snap.players.length
    attempt(i)
    assert.throws(() => attempt(i))
    const v = quizView(s, 'A')
    assert.equal(v.tries.length, j)
    assert.deepEqual(Object.keys(v.tries[0]).sort(), ['age', 'country', 'hit', 'i', 'team'])
    if (j < 8) assert.equal(v.answer, undefined)
  }
  assert.equal(s.phase, 'done')
  assert.throws(() => attempt(s.answer))
  assert.throws(() => quizAction(s, 'A', { op: 'again' }, online))
})
test('8-player sprint hides guesses, locks on the first correct guess, and resets', () => {
  const s = newQuiz('race', 'P1', loadPool(null, null), '')
  const ids = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    online = new Set(ids)
  for (const i of ids.slice(1)) enterQuiz(s, i, i)
  assert.throws(() => enterQuiz(s, 'I', 'I'))
  assert.throws(() => quizAction(s, 'C', { op: 'start' }, online))
  quizAction(s, 'A', { op: 'start' }, online)
  quizAction(s, 'B', { op: 'guess', index: (s.answer + 1) % s.snapshot.players.length }, online)
  const v = quizView(s, 'A')
  assert.deepEqual(v.roster[1], { id: 'B', name: 'B', count: 1 })
  assert.equal(v.tries.length, 0)
  assert.equal(v.answer, undefined)
  quizAction(s, 'D', { op: 'guess', index: s.answer }, online)
  assert.equal(s.winner, 'D')
  assert.throws(() => quizAction(s, 'A', { op: 'guess', index: s.answer }, online))
  const answer = s.answer
  quizAction(s, 'A', { op: 'again' }, online)
  assert.notEqual(s.answer, answer)
  assert.equal(s.phase, 'lobby')
  assert.equal(s.roster.D.tries.length, 0)
})
function ready(s, k, groups = [0, 0, 0, 1, 1], routes = ['A', 'B']) {
  const buy = recommendedBuy(balancesFor(s.teams[k]), s.attack === k)
  return gameAction(s, k, { op: 'ready', plan: { groups, routes, ...buy } })
}
for (const m of maps)
  test(m.id + ' full 5v5, both lengths, AI and human commands', () => {
    for (const v of Object.keys(m.points))
      for (const target of ['A', 'B', 'M', 'C', 'T']) {
        const route = path(m, v, target)
        assert.equal(route.at(-1) ?? v, target)
      }
    for (const bot of [true, false])
      for (const goal of [7, 13]) {
        const s = newGame({ map: m.id, bot, goal })
        let limit = 0
        while (s.phase !== 'done' && limit++ < 20000) {
          if (s.phase === 'plan') {
            ready(s, 'A')
            if (!bot) ready(s, 'B')
            assert.equal(s.phase, 'live')
            const me = gameView(s, 'A')
            assert.equal(me.units.length, 5)
            assert.ok(me.units.every((u) => u.team === 'A'))
            assert.equal(me.teams, undefined)
            assert.equal(s.units.length, 10)
            assert.equal(s.attack, s.round < goal || s.round === 2 * goal - 1 ? 'A' : 'B')
            for (const team of Object.values(s.teams)) assert.ok(team.cash >= 0)
          } else if (s.phase === 'live') {
            if (s.time < 0.1 && s.attack === 'A') gameAction(s, 'A', { op: 'order', card: 'quiet', group: 1 })
            if (
              !bot &&
              s.planted &&
              s.attack === 'A' &&
              !s.teams.B.cd &&
              s.units.some((u) => u.team === 'B' && u.hp > 0)
            )
              gameAction(s, 'B', { op: 'order', card: 'back', group: -1 })
            tick(s, 0.1)
          } else gameAction(s, 'A', { op: 'next' })
        }
        assert.equal(s.phase, 'done')
        assert.equal(s.score[s.winner], goal)
        assert.equal(s.history.length, s.round)
        assert.ok(s.round <= 2 * goal - 1)
        gameAction(s, 'A', { op: 'rematch' })
        assert.equal(s.phase, 'plan')
        assert.equal(s.round, 1)
      }
  })
test('custom waypoint follows selected route, with locked plans', () => {
  const s = newGame({ map: 'Mirage', bot: false })
  const plan = { kit: 0, groups: [0, 0, 1, 1, 1], routes: ['A', 'B'], via: ['p', 't'] }
  assert.throws(() => gameAction(s, 'A', { op: 'ready', plan: { ...plan, via: ['missing', 'p'] } }))
  gameAction(s, 'A', { op: 'ready', plan })
  assert.throws(() => gameAction(s, 'A', { op: 'ready', plan }))
  ready(s, 'B')
  assert.deepEqual(s.units[0].path, ['p', 'A'])
  assert.ok(s.units[2].path.includes('t'))
  assert.deepEqual(s.units[2].path, deploymentRoute(byMap.Mirage, 'T', 't', 'B'))
})
test('snapshot contract rejects foreign sources and incomplete ranks without mixing in demo data', () => {
  mkdirSync('.evidence', { recursive: true })
  const file = mkdtempSync('.evidence/pool-') + '/fixture.json'
  const source = 'https://www.hltv.org/'
  const data = {
    source,
    asOf: '2026-12-20',
    authorization: 'LOCAL SCHEMA TEST, FICTIONAL DATA',
    teams: Array.from({ length: 25 }, (_, i) => ({
      source,
      name: 'fiction' + i,
      rank: i + 1,
      china: i >= 20,
      players: [{ source, country: 'Test', age: 23, id: 'fiction' + i }],
    })),
  }
  writeFileSync(file, JSON.stringify(data))
  const loaded = loadPool(file, null)
  assert.equal(loaded.asOf, data.asOf)
  assert.equal(loaded.players.length, 25)
  assert.equal(loadPool(file, 'fiction22').players.length, 21)
  data.teams[1].players[0].source = 'https://example.com'
  writeFileSync(file, JSON.stringify(data))
  assert.throws(() => loadPool(file, null))
  data.teams.splice(1, 1)
  writeFileSync(file, JSON.stringify(data))
  assert.throws(() => loadPool(file, null))
})
test('cooldown, fog, utility and groups, objective outcomes', () => {
  const s = newGame({ map: 'Nuke', bot: false })
  assert.throws(() =>
    gameAction(s, 'A', { op: 'ready', plan: { groups: [0, 1, 1, 0, 0], routes: ['A', 'B'], kit: 3 } }),
  )
  ready(s, 'A')
  ready(s, 'B')
  gameAction(s, 'A', { op: 'order', group: 1, card: 'burst' })
  assert.equal(
    s.units.slice(0, 5).reduce((n, u) => n + grenadeCount(u.gear), 0),
    9,
  )
  assert.throws(() => gameAction(s, 'A', { op: 'order', group: 1, card: 'burst' }))
  assert.ok(!gameView(s, 'B').log.join(' ').includes('爆弹'))
  for (let i = 0; i < 17; i++) tick(s, 0.1)
  gameAction(s, 'A', { op: 'order', group: 1, card: 'M' })
  assert.deepEqual(
    s.units.slice(0, 5).map((u) => u.dest),
    ['A', 'A', 'A', 'M', 'M'],
  )
  const start = () => {
    const x = newGame({ map: 'Mirage', bot: false })
    ready(x, 'A', [0, 0, 0, 0, 0])
    ready(x, 'B', [0, 0, 0, 0, 0], ['B', 'A'])
    return x
  }
  const plant = start()
  for (let j = 0; j < 300 && !plant.planted; j++) tick(plant, 0.1)
  assert.equal(plant.planted, 'A')
  assert.equal(plant.clock, bombSeconds)
  assert.ok(plant.units.slice(5).every((u) => u.dest === 'A' && u.intent === '回防'))
  const defuse = structuredClone(plant)
  for (const u of defuse.units) {
    if (u.team === 'A') u.hp = 0
    else {
      // Place the defenders on A with their previous rotation completed.
      // A pending exit or return leg would still walk them back toward B.
      Object.assign(u, {
        x: byMap.Mirage.points.A.x,
        y: byMap.Mirage.points.A.y,
        at: 'A',
        path: [],
        travel: 0,
        joining: false,
        backtrack: [],
        exit: null,
        post: null,
      })
    }
  }
  for (let j = 0; j < 40; j++) tick(defuse, 0.1)
  assert.equal(defuse.last.reason, '成功拆包')
  // Hold the defenders away from the bomb to exercise the full countdown.
  gameAction(plant, 'B', { op: 'order', card: 'hold', group: -1 })
  for (let j = 0; j < bombSeconds * 10 - 1; j++) tick(plant, 0.1)
  assert.equal(plant.phase, 'live')
  tick(plant, 0.1)
  assert.equal(plant.last.reason, '爆破成功')
  const stall = start()
  gameAction(stall, 'A', { op: 'order', group: -1, card: 'hold' })
  assert.equal(stall.clock, roundSeconds)
  for (let j = 0; j < roundSeconds * 10 - 1; j++) tick(stall, 0.1)
  assert.equal(stall.phase, 'live')
  tick(stall, 0.1)
  assert.equal(stall.last.reason, '时间耗尽')
})
