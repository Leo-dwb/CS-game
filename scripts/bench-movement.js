// Offline reproducible simulations. No network, rooms, or user data.
import { newGame, gameAction, tick } from '../server/game.js'
import { maps, dist } from '../shared/maps.js'
import { presetPlan, choices, tempos } from '../shared/tactics.js'
import { cardAllowed } from '../shared/cards.js'
import { terrain, walkableLine } from '../server/terrain.js'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

// node scripts/bench-movement.js 5 .evidence/rounds.json [mirage] [--orders|--routes]
const orders = process.argv.includes('--orders')
const routesOnly = process.argv.includes('--routes')
const args = process.argv.slice(2).filter((v) => !v.startsWith('--'))
const rounds = Number(args[0] || 1)
if (
  !Number.isSafeInteger(rounds) ||
  rounds < 0 ||
  (orders && routesOnly) ||
  (args[2] && !maps.some((m) => m.slug === args[2]))
)
  throw Error('Expected a nonnegative repeat count, optional report path and map slug, and at most one mode')
const rows = []
const originalRandom = Math.random
function seeded(n) {
  return () => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0
    return n / 4294967296
  }
}
function simulate(map, attack, defense, quiet, seed) {
  Math.random = seeded(seed)
  const commands = seeded(seed + 71)
  const s = newGame({ map: map.id, bot: false })
  // Freeze combat in the first pass to separate routing from firefights.
  for (const [side, plan] of [
    ['A', attack],
    ['B', defense],
  ]) {
    gameAction(s, side, { op: 'ready', plan: quiet ? plan : { ...s.teams[side].plan, ...plan } })
  }
  if (quiet) for (const u of s.units) u.blind = 99
  const row = {
    map: map.id,
    attack: attack.preset,
    mode: attack.tempo,
    defense: defense.preset,
    quiet,
    seed,
    frames: 0,
    crowd: 0,
    stack: 0,
    stuck: 0,
    waiting: 0,
    reverse: 0,
    wall: 0,
    clip: 0,
    jump: 0,
    maxIdle: 0,
    ready: 0,
    start: 0,
    plant: 0,
    timeout: 0,
    orders: 0,
    holdMove: 0,
    overlap: 0,
  }
  const enter = [],
    started = [],
    run = s.units.map(() => ({ idle: 0, prev: null }))
  const example = (type, u) => {
    row[type + 'At'] ??= [
      +s.time.toFixed(1),
      u.id,
      Math.round(u.x),
      Math.round(u.y),
      u.at,
      u.path.join(''),
      u.intent,
    ]
  }
  const active = () => s.units.some((u) => u.path.length || !u.post || dist(u, u.post) > 0.01)
  for (let n = 0; n < 750 && s.phase === 'live' && (!quiet || active()); n++) {
    if (orders && n % 21 === 10 && n < 370)
      for (const k of ['A', 'B']) {
        const card = ['rush', 'quiet', 'hold', 'back', 'A', 'B', 'M', 'rush', 'A', 'B'][
          Math.floor(commands() * 10)
        ]
        const group = Math.floor(commands() * 3) - 1
        if (
          !cardAllowed(card, s.attack === k) ||
          !s.units.some((u) => u.team === k && u.hp && (group === -1 || u.group === group))
        )
          continue
        gameAction(s, k, { op: 'order', card, group })
        row.orders++
      }
    const prev = s.units.map(({ x, y, f, mode }) => ({ x, y, f, mode }))
    tick(s, 0.1)
    for (const [i, u] of s.units.entries()) {
      if (u.hp <= 0) continue
      const before = prev[i],
        r = run[i],
        step = dist(u, before)
      const anchor = map.points[u.dest]
      if (u.team === 'A' && u.f === anchor.f && dist(u, anchor) <= 46) enter[u.group] ??= s.time
      if (step > 0.1) started[i] ??= s.time
      row.frames++
      const grid = terrain(map.slug, u.f)
      if (!Number.isFinite(step)) throw Error('Invalid movement at seed ' + seed + ' for ' + u.id)
      if (before.mode === 'hold' && step > 0.01) {
        row.holdMove++
        example('holdMove', u)
      }
      if (!walkableLine(grid, u, u)) {
        row.wall++
        example('wall', u)
      }
      if (before.f === u.f && step > 0 && !walkableLine(grid, before, u)) {
        row.clip++
        example('clip', u)
      }
      if (before.f === u.f && step > 10.1) {
        row.jump++
        example('jump', u)
      }
      if (u.waiting || u.stage?.remaining === 0) row.waiting++
      if (
        step < 0.1 &&
        u.path.length &&
        !u.waiting &&
        u.stage?.remaining !== 0 &&
        u.delay <= 0 &&
        !u.peek &&
        !u.aid &&
        u.mode !== 'hold' &&
        map.points[u.path[0]].f === u.f
      ) {
        r.idle++
        if (r.idle === 15) {
          row.stuck++
          example('stuck', u)
        }
        row.maxIdle = Math.max(r.idle, row.maxIdle)
      } else r.idle = 0
      const delta = { x: u.x - before.x, y: u.y - before.y, d: step }
      if (
        r.prev &&
        r.prev.d > 2 &&
        step > 2 &&
        !u.peek &&
        before.f === u.f &&
        r.prev.x * delta.x + r.prev.y * delta.y < -0.6 * step * r.prev.d
      ) {
        row.reverse++
        example('reverse', u)
      }
      r.prev = delta
      for (let j = 0; j < i; j++) {
        const v = s.units[j]
        if (!v.hp || v.team !== u.team || v.f !== u.f) continue
        const d = dist(u, v)
        if (d < 25) row.crowd++
        if (d < 14) {
          row.stack++
          example('stack', u)
        }
      }
    }
    if (s.planted) row.plant = 1
  }
  row.start = +Math.max(0, ...started.filter(Boolean)).toFixed(2)
  row.timeout = Number(s.last?.reason === '时间耗尽')
  row.ready = +s.time.toFixed(1)
  if (attack.preset[0] !== '5')
    row.split = enter[0] && enter[1] ? +Math.abs(enter[0] - enter[1]).toFixed(2) : null
  if (quiet && !orders) {
    row.incomplete = Number(active() || row.split === null || row.split > 0.201)
    for (const [i, u] of s.units.entries()) {
      const crowded = s.units.slice(0, i).some((v) => v.team === u.team && v.f === u.f && dist(u, v) < 30)
      if (crowded) {
        row.overlap++
        example('overlap', u)
      }
    }
  }
  rows.push(row)
}

for (const [mapIndex, m] of maps.entries()) {
  if (args[2] && args[2] !== m.slug) continue
  for (let r = 0; r <= rounds; r++)
    for (const [index, t] of tempos.entries())
      for (const [i, a] of choices('T')
        .filter((play) => play.goals[0] === play.goals[1])
        .entries()) {
        const plan = presetPlan('T', a.id, t.id)
        if (m.slug === 'mirage' && r % 2 === 0 && ['32A', '23A'].includes(a.id) && r) plan.entry = 'A2'
        const ct = choices('C')[(i + r * 3) % choices('C').length]
        const defense = presetPlan('C', ct.id, tempos[(index + r) % 3].id)
        simulate(m, plan, defense, routesOnly || r === 0, 1000003 * mapIndex + r * 1009 + index * 31 + i + 27)
      }
}
Math.random = originalRandom
for (const quiet of [true, false]) {
  const set = rows.filter((r) => r.quiet === quiet)
  const sum = (k) => set.reduce((s, r) => s + (r[k] ?? 0), 0)
  if (!set.length) continue
  console.log(
    quiet ? 'Unopposed' : 'Live',
    set.length,
    'rounds',
    Object.fromEntries(
      [
        'frames',
        'crowd',
        'stack',
        'reverse',
        'clip',
        'wall',
        'jump',
        'stuck',
        'incomplete',
        'plant',
        'timeout',
        'orders',
        'holdMove',
        'overlap',
      ].map((k) => [k, sum(k)]),
    ),
    'longest block',
    Math.max(...set.map((r) => r.maxIdle)) / 10,
    'mean start',
    +(sum('start') / set.length).toFixed(2),
    'mean wait/player',
    +(sum('waiting') / set.length / 100).toFixed(2),
    'mean duration',
    +(sum('ready') / set.length).toFixed(2),
  )
  const defects = ['clip', 'wall', 'jump', 'incomplete', 'holdMove', 'overlap']
  if (quiet && !orders) defects.push('stuck')
  if (defects.some((k) => sum(k))) process.exitCode = 1
}
if (args[1]) {
  mkdirSync(dirname(args[1]), { recursive: true })
  writeFileSync(args[1], JSON.stringify(rows, null, 2))
}
