// Buy menu prices, checked 2026-12-28. Slot zero keeps the issued pistol.
// Keep indices stable for saved rooms. Damage and fire rates are simulation values.
export const kits = [
  { gun: 'Glock-18', ct: 'USP-S', cost: 0, damage: 27, delay: 0.8 },
  { gun: 'P250', cost: 300, damage: 31, delay: 0.67 },
  { gun: 'MAC-10', ct: 'MP9', cost: 1050, ctCost: 1250, damage: 25, delay: 0.42 },
  { gun: 'AK-47', ct: 'M4A1-S', cost: 2700, ctCost: 2900, damage: 37, delay: 0.47 },
  { gun: 'Tec-9', ct: 'Five-SeveN', cost: 500, damage: 28, delay: 0.56 },
  { gun: '沙漠之鹰', cost: 700, damage: 58, delay: 1.05 },
  { gun: 'MP7', cost: 1400, damage: 29, delay: 0.44 },
  { gun: 'SSG 08', cost: 1700, damage: 82, delay: 1.34 },
  { gun: 'Galil AR', ct: 'FAMAS', cost: 1800, ctCost: 1950, damage: 34, delay: 0.49 },
  { gun: 'AWP', cost: 4750, damage: 135, delay: 1.95 },
]
export const gunCost = (id, attack) => (!attack && kits[id].ctCost != null ? kits[id].ctCost : kits[id].cost)
export const weaponOrder = kits.map((_, i) => i).sort((a, b) => kits[a].cost - kits[b].cost)
export const gunName = (index, attack) => (!attack && kits[index].ct) || kits[index].gun
export const armorOptions = [
  { label: '无甲', cost: 0, protection: 0 },
  { label: '半甲', cost: 650, protection: 0.17 },
  { label: '全甲', cost: 1000, protection: 0.25 },
]
export const grenades = {
  smoke: { name: '烟雾弹', short: '烟', limit: 1, cost: 300 },
  flash: { name: '闪光弹', short: '闪', limit: 2, cost: 200 },
  flame: { name: '燃烧瓶', ct: '燃烧弹', short: '火', limit: 1, cost: 400, ctCost: 500 },
  he: { name: '高爆雷', short: '雷', limit: 1, cost: 300 },
}
export const kinds = Object.keys(grenades)
export const grenadeCost = (kind, attack) =>
  !attack && grenades[kind].ctCost != null ? grenades[kind].ctCost : grenades[kind].cost
export const grenadeName = (kind, attack) => (!attack && grenades[kind].ct) || grenades[kind].name
export const emptyGear = () => ({ armor: 0, smoke: 0, flash: 0, flame: 0, he: 0 })
export const gearFor = (plan) => plan.gear ?? Array.from({ length: 5 }, emptyGear)
export const grenadeCount = (gear) => kinds.reduce((n, kind) => n + gear[kind], 0)
export const validGear = (g) =>
  g &&
  typeof g === 'object' &&
  !Array.isArray(g) &&
  Object.keys(g).every((k) => k === 'armor' || kinds.includes(k)) &&
  Number.isInteger(g.armor) &&
  !!armorOptions[g.armor] &&
  kinds.every((kind) => Number.isInteger(g[kind]) && g[kind] >= 0 && g[kind] <= grenades[kind].limit) &&
  grenadeCount(g) <= 4
export const gearCost = (gear, attack) =>
  armorOptions[gear.armor].cost + kinds.reduce((n, k) => n + grenadeCost(k, attack) * gear[k], 0)
export const loadoutFor = (plan) => plan.loadout ?? Array(5).fill(plan.kit)
export const balancesFor = (team) => team.balances ?? Array(5).fill(team.cash)
export const payersFor = (plan) => plan.payers ?? [0, 1, 2, 3, 4]
// A surviving gun can cover one slot, including a teammate's. A duplicate
// is a new purchase. Discarding old equipment never gives a cash refund.
export function bill(plan, attack, saved = []) {
  const ids = loadoutFor(plan),
    gear = gearFor(plan),
    payers = payersFor(plan)
  const invoices = gear.map((g, i) => {
    const old = saved[i]?.gear ?? emptyGear()
    const armor = Math.max(0, armorOptions[g.armor].cost - armorOptions[old.armor].cost)
    const utility = kinds.reduce((n, k) => n + Math.max(0, g[k] - old[k]) * grenadeCost(k, attack), 0)
    return { armor, utility, gun: 0, gifts: 0, total: armor + utility, retained: false }
  })
  const claimed = new Set()
  // Explicit handoffs take priority if the donor also buys a replacement.
  for (const gift of [true, false])
    for (const [i, id] of ids.entries()) {
      const from = payers[i]
      if (gift !== (from !== i)) continue
      const retained = id !== 0 && saved[from]?.kit === id && !claimed.has(from)
      if (retained) claimed.add(from)
      const price = retained ? 0 : gunCost(id, attack)
      invoices[i].retained = retained
      invoices[from][gift ? 'gifts' : 'gun'] += price
      invoices[from].total += price
    }
  return invoices
}
export function shoppingList(plan, attack, saved) {
  return bill(plan, attack, saved).map((item) => item.total)
}
// Replacing a gift returns an unclaimed saved weapon to its owner.
export function chooseOwnGun(plan, saved, to, id) {
  const loadout = [...loadoutFor(plan)],
    payers = [...payersFor(plan)]
  const sender = payers[to],
    gun = loadout[to]
  payers[to] = to
  loadout[to] = id
  if (
    sender !== to &&
    saved?.[sender]?.kit === gun &&
    !loadout[sender] &&
    !payers.some((p, i) => p === sender && loadout[i] === gun)
  )
    loadout[sender] = gun
  return { ...plan, loadout, payers }
}
export function giveGun(plan, saved, from, to, id) {
  const next = chooseOwnGun(plan, saved, to, 0)
  const { loadout, payers } = next
  if (
    saved?.[from]?.kit === id &&
    loadout[from] === id &&
    payers[from] === from &&
    !payers.some((payer, i) => i !== from && payer === from && loadout[i] === id)
  )
    loadout[from] = 0
  loadout[to] = id
  payers[to] = from
  return next
}
export function keepEquipment(saved = [], fallback) {
  const loadout = Array.from({ length: 5 }, (_, i) => saved[i]?.kit ?? fallback?.loadout[i] ?? 0)
  const gear = loadout.map((_, i) => ({ ...(saved[i]?.gear ?? fallback?.gear[i] ?? emptyGear()) }))
  return { kit: loadout[0], loadout, gear, payers: undefined }
}
export const pistolBuy = () => ({
  kit: 0,
  loadout: Array(5).fill(0),
  gear: Array.from({ length: 5 }, () => ({ ...emptyGear(), armor: 1 })),
  payers: undefined,
})
// Recommendations are explicit purchases, subject to the same budget check.
export function recommendedBuy(balances, attack, saved = []) {
  const loadout = [],
    gear = []
  for (const cash of balances) {
    const old = saved[loadout.length]
    const g = { ...(old?.gear ?? emptyGear()) }
    const held = old?.kit ?? 0
    const id =
      [3, 8, 2, 1, 0].find(
        (k) =>
          gunCost(k, attack) > gunCost(held, attack) &&
          gunCost(k, attack) + (k > 1 && !g.armor ? 650 : 0) <= cash,
      ) ?? held
    let left = cash - (held === id ? 0 : gunCost(id, attack))
    const oldArmor = armorOptions[g.armor].cost
    g.armor = Math.max(g.armor, left + oldArmor >= 1500 ? 2 : left >= 650 ? 1 : 0)
    left -= armorOptions[g.armor].cost - oldArmor
    for (const kind of kinds) {
      const cost = grenadeCost(kind, attack)
      if (!g[kind] && grenadeCount(g) < 4 && left >= cost) {
        g[kind] = 1
        left -= cost
      }
    }
    loadout.push(id)
    gear.push(g)
  }
  return { kit: loadout[0], loadout, gear, payers: undefined }
}
export const roundSeconds = 50
export const bombSeconds = 20
export const cards = [
  { id: 'A', label: '转 A', info: '前往 A 区' },
  { id: 'M', label: '控中', info: '压进中路' },
  { id: 'B', label: '转 B', info: '前往 B 区' },
  { id: 'burst', label: '爆弹', info: '优先丢闪，其次烟、雷、火。也可以在下方点选具体道具。' },
  { id: 'quiet', label: '静步', info: '降低移动与暴露距离' },
  { id: 'rush', label: '提速', info: '快速推进，牺牲准度' },
  { id: 'hold', label: '架枪', info: '就地防守，提高命中' },
  { id: 'back', label: '回防', info: '回到包点或己方出生地' },
]
export const cardAllowed = (id, attack) =>
  cards.some((card) => card.id === id) && (attack || !['quiet', 'rush', 'M'].includes(id))
export const sideName = { T: '进攻', C: '防守' }
export const orderName = { quiet: '静步', rush: '提速', hold: '架枪', normal: '推进' }
