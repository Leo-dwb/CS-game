import { deploymentRoute } from './maps.js'
import { columnGap, formation, track } from './tracks.js'

export const controlPreset = 'mapControl'
const controlRoutes = {
  dust2: ['mM', 'h', 'tb'],
  mirage: ['mM', 'a', 'tub'],
  inferno: ['thM', 'mp', 'tb'],
  nuke: ['kM', 'mh', 'mr'],
  ancient: ['mM', 'la', 'b'],
  anubis: ['mM', 'ua', 'xb'],
  cache: ['mM', 'xa', 'pb'],
}
export const controlGroups = ['中路组', 'A 侧', 'B 侧']
export const ctDefault = 'ctDefault'
export const ctPressA = 'ctPressA'
export const ctGroups = ['A 组', '中路组', 'B 组']
const ctEntries = {
  dust2: ['r', 'k'],
  mirage: ['a', 'p'],
  inferno: ['k', 's'],
  nuke: ['h', 's'],
  ancient: ['a', 'd'],
  anubis: ['a', 'r'],
  cache: ['a', 'k'],
}
export const pressEntries = (map) =>
  ctEntries[map.slug].map((key, i) => ({
    key,
    label: (map.slug === 'mirage' ? ['A1 · ', 'A2 · '][i] : '') + map.points[key].name,
  }))
export const ctPreset = (id) => id === ctDefault || id === ctPressA

export const walkSpeed = 68
export const speedFor = (mode, speed = walkSpeed) =>
  speed * (mode === 'quiet' ? 0.6 : mode === 'rush' ? 1.48 : 1)
export const mirageMidSplit = (map, spawn, preset) =>
  map.slug === 'mirage' && spawn === 'T' && ['32A', '23A'].includes(preset)

export const tempos = [
  { id: 'rush', name: 'Rush', hint: '全速抢点', mode: 'rush' },
  { id: 'second', name: '第二时间', hint: '集结后爆发', mode: 'normal' },
  { id: 'control', name: '慢打控图', hint: '静步占位', mode: 'quiet' },
]

// Each string is an ordered list of edges from T spawn, ending at the same
// site through a different entrance. Never let a shortest-path tie merge a split.
export const entries = {
  dust2: { A: ['hrA', 'mMskA'], B: ['tbxB', 'mMdgB'] },
  mirage: { A: ['aA', 'pA'], B: ['tubB', 'mMsB'] },
  inferno: { A: ['thMsA', 'mpA'], B: ['tbB', 'thMkCcB'] },
  nuke: { A: ['mhA', 'ksA'], B: ['mrxB', 'kMgpezB'] },
  ancient: { A: ['laA', 'mMdA'], B: ['bB', 'mMxB'] },
  anubis: { A: ['uaA', 'mMrA'], B: ['xbB', 'mMdB'] },
  cache: { A: ['xaA', 'mMvA'], B: ['pbB', 'mMsB'] },
}

const offensive = ['A', 'B'].flatMap((site) =>
  [3, 2, 4, 1, 5].map((n) => ({
    id: String(n) + (5 - n) + site,
    label: n === 5 ? '五人打 ' + site : String(n) + (5 - n) + ' 夹 ' + site,
    n,
    goals: [site, site],
  })),
)
const defensive = [
  { id: ctDefault, label: '默认', goals: ['A', 'M', 'B'] },
  { id: ctPressA, label: '前压 A', goals: ['A', 'M', 'B'] },
]
// Existing rooms can finish a round using their saved CT deployment.
const legacyDefense = [
  [3, 'A', 'B'],
  [2, 'A', 'B'],
  [4, 'A', 'B'],
  [1, 'A', 'B'],
  [3, 'A', 'M'],
  [3, 'B', 'M'],
  [2, 'A', 'M'],
  [2, 'B', 'M'],
].map(([n, a, b]) => ({
  id: 'ct' + n + a + b,
  label: n + a + ' · ' + (5 - n) + (b === 'M' ? '中' : b),
  n,
  goals: [a, b],
}))
const attackPlays = [{ id: controlPreset, label: '默认控图', goals: ['M', 'A', 'B'] }, ...offensive]
export const choices = (side) => (side === 'T' ? attackPlays : defensive)
export const defaultPlay = (side) => (side === 'T' ? controlPreset : ctDefault)
export const playInfo = (side, id) =>
  choices(side).find((p) => p.id === id) ??
  (side === 'T' ? undefined : legacyDefense.find((p) => p.id === id))
export function presetPlan(
  side,
  id = defaultPlay(side),
  tempo = id === controlPreset ? 'control' : side === 'T' ? 'rush' : 'second',
  kit = 1,
) {
  const play = playInfo(side, id)
  if (!play) throw Error('战术与当前阵营不符')
  return {
    preset: id,
    auto: true,
    tempo: side === 'T' ? tempo : undefined,
    kit,
    groups:
      id === controlPreset
        ? [0, 0, 0, 1, 2]
        : ctPreset(id)
          ? [0, 0, 1, 2, 2]
          : Array.from({ length: 5 }, (_, i) => (i < play.n ? 0 : 1)),
    routes: [...play.goals],
    via: play.goals.map(() => ''),
  }
}
export function plannedRoute(map, spawn, plan, group) {
  if (spawn === 'T' && plan.preset === controlPreset) return Array.from(controlRoutes[map.slug][group])
  if (spawn === 'C' && plan.preset === ctPressA && group === 0)
    return deploymentRoute(map, spawn, 'A', plan.pressEntry ?? pressEntries(map)[0].key)
  if (mirageMidSplit(map, spawn, plan.preset)) {
    if (group === 0) return ['m', 'M', 'w', 'A']
    return [plan.entry === 'A2' ? 'p' : 'a', 'A']
  }
  if (plan.preset && spawn === 'T') return Array.from(entries[map.slug][plan.routes[group]][group])
  return deploymentRoute(map, spawn, plan.via?.[group], plan.routes[group])
}
export function routeLength(map, spawn, keys) {
  return keys.reduce((sum, k, i) => sum + map.costs[(i ? keys[i - 1] : spawn) + k], 0)
}

// All members of a split share the same release time. A manual order takes
// precedence over a pending release. Durations use the simulation clock.
export function timing(map, spawn, plan, flank = 1) {
  const strategy = spawn === 'T' ? tempos.find((t) => t.id === plan.tempo) : undefined
  const routes = plan.routes.map((_, i) => plannedRoute(map, spawn, plan, i))
  const lengths = routes.map((route) => routeLength(map, spawn, route))
  const slow = strategy?.id === 'control'
  const stage = slow ? 0.68 : 0.62
  const len = Math.max(...plan.groups.map((g) => lengths[g]))
  const stops = lengths.map((d) => d * stage)
  const mode = strategy?.mode ?? 'normal'
  let release = 0
  if (strategy && strategy.id !== 'rush' && plan.preset !== controlPreset) {
    // Include the actual walk to each staging point and the staggered start.
    const speed = speedFor(mode)
    release = (len * stage) / speed + 1.6
    plan.groups.forEach((group, i) => {
      const { lane, stop } = formation(plan, { routes, stops }, i)
      let remain = stop,
        from = spawn,
        length = plan.groups.slice(0, i).filter((g) => routes[g][0] === routes[group][0]).length * columnGap
      for (const to of routes[group]) {
        const d = Math.min(remain, map.costs[from + to])
        length += d * track(map, from, to, lane * flank).ratio
        remain -= d
        if (remain <= 0) break
        from = to
      }
      release = Math.max(release, length / speed + 2.6)
    })
  }
  return { routes, mode, release, stops }
}
