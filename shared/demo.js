export const maxDemoBytes = 512 * 1024 * 1024
export const tickRate = 64
export const sampleStep = 8
export const demoNumbers = { CT: ['1', '2', '3', '4', '5'], T: ['6', '7', '8', '9', '0'] }

// Reserve seats before filling vacancies. Parser order can vary between rounds.
export function numberRounds(rounds) {
  const seats = { CT: [], T: [] }
  return rounds.map((round) => {
    const players = []
    for (const team of [3, 2]) {
      const side = team === 3 ? 'CT' : 'T'
      const roster = round.players.filter((p) => p.team === team)
      const lineup = seats[side].map((id) => roster.find((p) => p.id === id))
      for (const player of roster) {
        if (lineup.includes(player)) continue
        const vacancy = lineup.indexOf(undefined)
        if (vacancy < 0) lineup.push(player)
        else lineup[vacancy] = player
      }
      seats[side] = lineup.map((p) => p?.id)
      lineup.forEach((player, i) => {
        if (!player) return
        const slot = demoNumbers[side][i] ?? String(11 + player.id)
        players.push({ ...player, slot })
      })
    }
    return { ...round, players }
  })
}

// Rebuild the visible portion from the playhead so seeking backwards never
// reveals the rest of the throw. Start a new subpath after each floor change.
export function throwTrail({ samples, end }, tick, floor) {
  if (!samples.length || tick < samples[0][0] || tick >= end + tickRate) return null
  let path = '',
    head = null
  for (let i = 0; i < samples.length; i++) {
    const [time, x, y, f] = samples[i]
    if (time > tick) break
    if (floor !== f) {
      head = null
      continue
    }
    path += (head ? 'L' : 'M') + x + ' ' + y
    head = [x, y]
    const next = samples[i + 1]
    if (next && next[0] > tick && next[3] === floor && next[0] - time <= sampleStep) {
      const fraction = (tick - time) / (next[0] - time)
      head = [x + (next[1] - x) * fraction, y + (next[2] - y) * fraction]
      path += 'L' + head.join(' ')
    }
  }
  if (!path) return null
  return { path, head: tick < end ? head : null, opacity: Math.min(1, (end + tickRate - tick) / tickRate) }
}

// Keep equipment, health and cash at their last recorded values until the next
// sample. Never interpolate movement through a floor or a gap.
export function position(samples, tick) {
  let lo = 0,
    hi = samples.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (samples[mid][0] <= tick) lo = mid + 1
    else hi = mid
  }
  const a = samples[lo - 1],
    b = samples[lo]
  if (!a || tick - a[0] > sampleStep * 2) return null
  const [time, x, y, floor, yaw, hp, weapon, inventory, cash, armor, helmet, kills, deaths, primary, fallbackWeapon] = a
  const mix = b && hp && floor === b[3] && b[0] - time <= sampleStep * 2 ? (tick - time) / (b[0] - time) : 0
  return {
    x: mix ? x + (b[1] - x) * mix : x,
    y: mix ? y + (b[2] - y) * mix : y,
    yaw: mix ? yaw + (((b[4] - yaw + 540) % 360) - 180) * mix : yaw,
    floor,
    hp,
    weapon,
    primary: primary ?? null,
    fallbackWeapon: fallbackWeapon ?? null,
    inventory: hp ? (inventory ?? null) : [],
    cash: cash ?? null,
    armor: hp ? (armor ?? null) : 0,
    helmet: hp ? (helmet ?? null) : false,
    kills: kills ?? null,
    deaths: deaths ?? null,
    index: lo - 1,
  }
}
