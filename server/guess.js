import { randomInt, createHmac } from 'node:crypto'
import { check } from '../shared/bp.js'
export const day = (now = Date.now()) => new Date(now + 28800000).toISOString().slice(0, 10)
export const dailyIndex = (key, date, count) =>
  createHmac('sha256', key).update(date).digest().readUInt32LE(0) % count
const player = (name) => ({ name, tries: [] })
export function newQuiz(mode, name, snapshot, secret) {
  check(['daily', 'unlimited', 'race'].includes(mode))
  const date = day(),
    n = snapshot.players.length
  return {
    mode,
    snapshot,
    date,
    answer: mode === 'daily' ? dailyIndex(secret, date, n) : randomInt(n),
    roster: { A: player(name) },
    phase: mode === 'race' ? 'lobby' : 'playing',
    round: 1,
    winner: null,
  }
}
export function enterQuiz(s, role, name) {
  check(s.mode === 'race' && s.phase === 'lobby', '对局已开始')
  check(Object.keys(s.roster).length < 8, '房间已满')
  check(!Object.values(s.roster).some((p) => p.name === name), '昵称已使用，请换一个')
  s.roster[role] = player(name)
}
export function quizAction(s, role, { op, index }, online) {
  const p = s.roster[role]
  check(p)
  if (op === 'start') {
    check(role === 'A' && s.phase === 'lobby')
    check(Object.keys(s.roster).filter((k) => online.has(k)).length >= 2, '至少需要两人在线')
    s.phase = 'playing'
  } else if (op === 'again') {
    check(role === 'A' && s.phase === 'done' && s.mode !== 'daily')
    s.round++
    s.phase = s.mode === 'race' ? 'lobby' : 'playing'
    for (const [id, v] of Object.entries(s.roster)) {
      if (!online.has(id)) delete s.roster[id]
      v.tries = []
    }
    s.winner = null
    s.answer = (s.answer + randomInt(1, s.snapshot.players.length)) % s.snapshot.players.length
  } else {
    check(op === 'guess' && s.phase === 'playing' && p.tries.length < 8, '本轮无法再猜')
    check(s.mode !== 'daily' || s.date === day(), '新的一天，请重新进入每日挑战')
    check(Number.isInteger(index) && s.snapshot.players[index], '请从候选名单选择')
    check(!p.tries.includes(index), '已经猜过此选手')
    p.tries.push(index)
    if (index === s.answer) {
      s.winner = role
      s.phase = 'done'
    }
    if (Object.entries(s.roster).every(([k, v]) => v.tries.length >= 8 || !online.has(k))) s.phase = 'done'
  }
}
export function quizView(s, role) {
  const { players, demo, asOf } = s.snapshot
  const answer = players[s.answer]
  const tries = s.roster[role].tries.map((i) => {
    const p = players[i]
    return {
      i,
      hit: i === s.answer,
      country: p.country === answer.country,
      team: p.team === answer.team,
      age: Math.sign(answer.age - p.age),
    }
  })
  return {
    mode: s.mode,
    phase: s.phase,
    round: s.round,
    winner: s.winner,
    date: s.date,
    players,
    demo,
    asOf,
    tries,
    answer: s.phase === 'done' ? answer : undefined,
    roster: Object.entries(s.roster).map(([id, v]) => ({ id, name: v.name, count: v.tries.length })),
  }
}
