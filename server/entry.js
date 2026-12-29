import { byMap, dist } from '../shared/maps.js'
import { track, trackPosition } from '../shared/tracks.js'

// Both groups must actually be on the approach. A shared start time does
// not account for the long way around, fights, stairs or a fallen leader.
export function splitSite(plan, routes) {
  const [a, b] = plan.routes
  return a === b &&
    ['A', 'B'].includes(a) &&
    plan.groups.includes(0) &&
    plan.groups.includes(1) &&
    routes[0].at(-2) !== routes[1].at(-2)
    ? a
    : null
}

function remaining(map, u) {
  let from = u.at,
    length = 0
  for (const [i, to] of u.path.entries()) {
    const line = track(map, from, to, u.lane)
    length += line.length - (i === 0 ? u.travel * line.ratio : 0)
    from = to
  }
  return length
}

// Measure to the first crossing of the plant circle, not its center.
// A curved entrance (notably Nuke hut) can skim the site well before
// the final waypoint. Cache that crossing once per deployed player.
export function approach(map, u) {
  const target = map.points[u.dest]
  let left = remaining(map, u),
    from = u.at,
    travel = 0
  for (const to of u.path) {
    const line = track(map, from, to, u.lane)
    if (map.points[from].f === target.f && map.points[to].f === target.f)
      for (let d = 0; d < line.length; d += 3)
        if (dist(trackPosition(map, from, to, u.lane, d / line.ratio), target) <= 46)
          return { offset: left - d, stop: travel + (d - 120) / line.ratio }
    left -= line.length
    travel += map.costs[from + to]
    from = to
  }
  return { offset: 0, stop: travel - 120 }
}

export function coordinateEntry(s, notify) {
  const team = s.teams[s.attack],
    sync = team.sync
  for (const u of s.units) {
    if (u.waiting) delete u.waiting
    if (u.syncPace) delete u.syncPace
  }
  if (!sync) return
  const map = byMap[s.map],
    site = map.points[sync.site]
  const wave = s.units.filter((u) => u.team === s.attack && u.hp && u.dest === sync.site && u.mode !== 'hold')
  const leads = [Infinity, Infinity]
  const atGate = []
  for (const u of wave) {
    const left = remaining(map, u) - u.entryOffset
    leads[u.group] = Math.min(leads[u.group], left)
    if (!u.joining && !u.stage && u.f === site.f && left <= 105) atGate.push(u)
  }
  const slow = Math.max(...leads)
  const both = atGate.some((u) => u.group === 0) && atGate.some((u) => u.group === 1)
  if (s.planted || s.bomb.drop || s.clock <= 5 || !Number.isFinite(slow) || both) {
    if (both) notify(s, s.attack + ' 队 · 两路就位，夹击 ' + sync.site + ' 区')
    team.sync = null
    return
  }
  // The shorter group clears its approach at a measured pace rather
  // than sprinting all the way to the door and waiting in the open.
  for (const u of wave) {
    const lead = leads[u.group]
    const shared = wave.some((v) => v.group !== u.group && v.at === u.at && v.path[0] === u.path[0])
    if (!shared && !u.stage && lead > 145 && slow - lead > 80 && s.clock > 9)
      u.syncPace = Math.max(0.56, (lead - 105) / (slow - 175))
  }
  if (!atGate.length) return
  if (sync.best == null || slow < sync.best - 4) {
    sync.best = slow
    sync.progress = s.time
  }
  // An indefinitely pinned group cannot hold the entire team outside.
  if (s.time - sync.progress > 3.5) {
    team.sync = null
    return
  }
  for (const u of atGate) {
    u.waiting = true
    u.angle = Math.atan2(site.y - u.y, site.x - u.x)
  }
}
