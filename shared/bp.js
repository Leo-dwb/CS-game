import { pool } from './maps.js'
export const types = ['bp', 'board', 'guess', 'game']
export function check(condition, message = '当前操作无效') {
  if (!condition) throw Error(message)
}
export const swap = (x) => (x === 'A' ? 'B' : 'A')
export function schedule({ bo, first, knife }) {
  const a = first,
    b = swap(a)
  const order = []
  function ban(team) {
    order.push({ kind: 'ban', team })
  }
  function pick(team) {
    order.push({ kind: 'pick', team }, { kind: 'side', team: swap(team) })
  }
  if (bo === 1) {
    ;[a, a, b, b, b, a].forEach(ban)
  } else {
    ban(a)
    ban(b)
    pick(a)
    pick(b)
    if (bo === 3) {
      ban(b)
      ban(a)
    } else {
      pick(a)
      pick(b)
    }
  }
  if (!knife) order.push({ kind: 'side', team: b, decider: true })
  return order
}
export function createBP({ bo = 3, knife = false, first = 'A', teams, mode }) {
  check([1, 3, 5].includes(bo) && typeof knife === 'boolean')
  if (first === 'random') first = Math.random() < 0.5 ? 'A' : 'B'
  check(['A', 'B'].includes(first))
  check(typeof teams?.A === 'string' && typeof teams.B === 'string')
  const names = { A: teams.A.trim().slice(0, 16) || '蓝队', B: teams.B.trim().slice(0, 16) || '黄队' }
  check(names.A !== names.B, '两支队伍请用不同名称')
  return { bo, first, knife, teams: names, mode, log: [], undo: null, version: 0 }
}
export function bpView(bp) {
  const steps = schedule(bp),
    available = pool.filter((id) => !bp.log.some((l) => l.map === id && l.kind !== 'side'))
  const current = steps[bp.log.length]
  const picks = bp.log.filter((l) => l.kind === 'pick').map((l) => ({ ...l }))
  // In BO5 one map is left while the opponent still has to choose sides on map four.
  if (available.length === 1 && (!current || current.decider)) picks.push({ map: available[0], team: null })
  for (const pick of picks) {
    const s = bp.log.find((l) => l.kind === 'side' && l.map === pick.map)
    if (s) {
      pick.ct = s.side === 'CT' ? s.team : swap(s.team)
      pick.t = swap(pick.ct)
    } else if (!pick.team && bp.knife) pick.knife = true
  }
  return { steps, available, current, picks, finished: !current }
}
export function actBP(bp, role, { op, map, side, version, allow }, local = false) {
  check(local || ['A', 'B'].includes(role), '观众只能查看')
  check(bp.version === version, '进度已更新，请重新选择')
  if (op === 'undo') {
    check(bp.log.length && !bp.undo)
    if (local) bp.log.pop()
    else bp.undo = role
  } else if (op === 'respond') {
    check(bp.undo && (!allow || role !== bp.undo), '须经对方同意')
    if (allow === true) bp.log.pop()
    bp.undo = null
  } else {
    check(op === 'choose' && !bp.undo)
    const { current, available, picks } = bpView(bp)
    check(current && (local || current.team === role), '还没有轮到你')
    if (current.kind === 'side') {
      check(side === 'T' || side === 'CT')
      bp.log.push({ ...current, map: picks.at(-1).map, side })
    } else {
      check(available.includes(map), '地图不可选')
      bp.log.push({ ...current, map })
    }
  }
  bp.version++
  return bp
}
