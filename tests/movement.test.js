import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byMap, maps, dist } from '../shared/maps.js'
import { presetPlan } from '../shared/tactics.js'
import { track, trackPosition } from '../shared/tracks.js'
import { terrain, walkableLine, openSegment, stride } from '../server/terrain.js'
import { newGame, gameAction, tick, restoreGame } from '../server/game.js'

function match(map, preset = '32B', tempo = 'rush') {
  const s = newGame({ map, bot: false })
  gameAction(s, 'A', { op: 'ready', plan: presetPlan('T', preset, tempo) })
  gameAction(s, 'B', { op: 'ready', plan: presetPlan('C', 'ct3AB', 'rush') })
  for (const u of s.units) u.blind = 99
  return s
}

test('continuous walkability catches a blocked corner even between two open endpoints', () => {
  const grid = new Uint8Array(stride ** 2).fill(1)
  grid[stride + 2] = 0
  const a = { x: 3, y: 3 },
    b = { x: 5, y: 5 }
  assert.equal(walkableLine(grid, a, b), false)
  assert.equal(walkableLine(grid, b, a), false)
  assert.equal(walkableLine(grid, a, { x: -1, y: 3 }), false)
})

test('full length of every generated leg is traversable in both directions', () => {
  for (const map of maps)
    for (const [from, to] of map.edges) {
      if (map.points[from].f !== map.points[to].f) continue
      const grid = terrain(map.slug, map.points[from].f)
      for (const lane of [-2, -1, 0, 1, 2]) {
        const { points, stops } = track(map, from, to, lane)
        for (let i = 1; i < points.length; i++) {
          assert.ok(
            openSegment(grid, points[i - 1], points[i]),
            map.id + ' ' + from + to + ' ' + lane + ' ' + i,
          )
          assert.ok(dist(trackPosition(map, from, to, lane, stops[i]), points[i]) < 1e-6)
        }
      }
    }
})

test('formation varies between rounds and survives a save without changing the ordered entrances', (t) => {
  let roll = 0.24
  t.mock.method(Math, 'random', () => roll)
  const s = match('Mirage', '32A')
  roll = 0.76
  const mirror = match('Mirage', '32A')
  const a = s.units.slice(0, 5),
    b = mirror.units.slice(0, 5)
  assert.notDeepEqual(
    a.map((u) => u.lane),
    b.map((u) => u.lane),
  )
  assert.deepEqual(
    a.map((u) => u.path.join('')),
    ['mMwA', 'mMwA', 'mMwA', 'aA', 'aA'],
  )
  assert.deepEqual(
    a.map((u) => u.path),
    b.map((u) => u.path),
  )
  for (let n = 0; n < 40; n++) tick(s, 0.1)
  const saved = JSON.parse(JSON.stringify(s))
  restoreGame(saved)
  for (let n = 0; n < 150; n++) {
    tick(s, 0.1)
    tick(saved, 0.1)
  }
  const view = (state) => state.units.map((u) => [u.x, u.y, u.angle, u.at, u.dest, u.post?.watch])
  assert.deepEqual(view(saved), view(s))
})

test('old saves reconnect to the current lane once and do not jump on the next tick', () => {
  const s = match('Mirage')
  const u = s.units[0],
    m = byMap.Mirage
  const from = { x: u.x, y: u.y }
  delete s.routeRevision
  u.travel = 1
  restoreGame(s)
  assert.ok(u.travel > 50)
  const saved = structuredClone(s)
  restoreGame(s)
  assert.deepEqual(s, saved)
  tick(s, 0.1)
  assert.ok(dist(u, from) <= 10.1)
  assert.ok(walkableLine(terrain(m.slug), from, u))
})

test('a parked squad never blocks the other group using the same corridor', () => {
  const s = match('Cache')
  const guards = s.units.slice(5, 8),
    moving = s.units.slice(8)
  const map = byMap.Cache
  for (const [index, u] of s.units.slice(5).entries()) {
    const travel = [189, 278, 235, 109, 149][index]
    const lane = [0, -2, 2, -2, 2][index]
    const { x, y } = trackPosition(map, 'C', 'g', lane, travel)
    Object.assign(u, { x, y, at: 'C', dest: 'A', path: ['g', 'A'], lane, travel, delay: 0, joining: false })
  }
  gameAction(s, 'B', { op: 'order', group: 0, card: 'hold' })
  const parked = structuredClone(guards)
  for (let n = 0; n < 60; n++) {
    const prev = structuredClone(moving)
    tick(s, 0.1)
    for (const [i, u] of moving.entries()) {
      assert.ok(dist(u, prev[i]) <= 10.1)
      assert.ok(walkableLine(terrain(map.slug, u.f), prev[i], u))
    }
  }
  for (const [i, u] of guards.entries()) assert.equal(dist(u, parked[i]), 0)
  for (const u of moving) assert.notEqual(u.at, 'C')
})

test('a lone guard leaves cover and recovers a bomb on the same landmark', () => {
  const s = match('Mirage')
  const u = s.units[1],
    grid = terrain('mirage')
  for (const v of s.units) if (v.team === 'A' && v !== u) v.hp = 0
  const via = [{ x: 275, y: 292 }]
  const post = { x: 293, y: 330, f: 0, key: 'B', via, walked: 1, angle: 0 }
  Object.assign(u, {
    x: post.x,
    y: post.y,
    travel: 0,
    at: 'B',
    dest: 'B',
    path: [],
    post,
    delay: 0,
    joining: false,
  })
  const spot = { x: 217, y: 279, f: 0, travel: 0, next: null }
  assert.equal(openSegment(grid, u, spot), false)
  Object.assign(s.bomb, { carrier: null, drop: 'B', spot })
  for (let n = 0; n < 60 && !s.planted; n++) {
    const prev = { x: u.x, y: u.y }
    tick(s, 0.1)
    assert.ok(dist(prev, u) <= 10.1 && walkableLine(grid, prev, u))
  }
  assert.equal(s.planted, 'B')
})

test('two quick drops finish the previous approach before starting a different recovery', () => {
  const s = match('Mirage')
  const u = s.units[1],
    m = byMap.Mirage
  const origin = m.points.T
  const point = (d) => ({ ...trackPosition(m, 'T', u.path[0], 0, d), f: 0 })
  Object.assign(u, point(12), {
    travel: 0,
    joining: false,
    delay: 0,
    returnPoint: { x: origin.x, y: origin.y, target: point(55) },
  })
  Object.assign(s.bomb, { carrier: null, drop: 'T', spot: point(90), retriever: u.id })
  for (const v of s.units) if (v !== u) v.mode = 'hold'
  const d = dist(u, origin)
  tick(s, 0.1)
  assert.ok(dist(u, origin) < d)
  for (let n = 0; n < 40 && !s.bomb.carrier; n++) tick(s, 0.1)
  assert.ok(s.bomb.carrier)
})
