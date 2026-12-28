import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { check } from '../shared/bp.js'

const origins = [
  '瑞典',
  '法国',
  '美国',
  '俄罗斯',
  '巴西',
  '德国',
  '乌克兰',
  '丹麦',
  '波兰',
  '挪威',
  '中国',
  '蒙古',
  '芬兰',
  '哈萨克斯坦',
]
const stems =
  'nova echo polar aqua pix lynx omen glint fern onyx jade lunar wave cloud mist ember quartz iris steel kilo drift axis solar halo cobalt comet spark prime'.split(
    ' ',
  )
const suffix = ['Fx', 'zen', 'boT', 'rey', 'Sky']
function demo() {
  return stems.map((name, i) => ({
    name: '虚构 · ' + name.toUpperCase(),
    rank: i + 1,
    china: [8, 20, 21, 22, 23, 24, 25, 26].includes(i),
    players: suffix.map((s, j) => ({
      id: name + s,
      age: 17 + ((i * 5 + j * 3) % 14),
      country: [8, 20, 21, 22, 23, 24, 25, 26].includes(i)
        ? '中国'
        : origins[(i + (j === 2 ? 2 : 0)) % origins.length],
    })),
  }))
}
const source = z.url().refine((v) => {
  const url = new URL(v)
  return url.protocol === 'https:' && ['www.hltv.org', 'hltv.org'].includes(url.hostname)
})
const schema = z.object({
  asOf: z.iso.date(),
  source,
  authorization: z.string().trim().min(1),
  teams: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(42),
        rank: z.int().positive(),
        china: z.boolean(),
        source,
        players: z
          .array(
            z.object({
              id: z.string().trim().min(1).max(30),
              country: z.string().trim().min(1).max(24),
              age: z.int().positive().max(99),
              source,
            }),
          )
          .max(5),
      }),
    )
    .min(20),
})
export function selectTeams(teams, custom) {
  const sorted = [...teams].sort((a, b) => a.rank - b.rank)
  const chosen = sorted.filter((t) => t.rank <= 20)
  const chinese = sorted.filter((t) => t.china)
  const extra = custom ? chinese.filter((t) => custom.includes(t.name)) : chinese.slice(0, 5)
  if (custom)
    check(
      custom.every((n) => extra.find((t) => t.name === n)),
      '中国队名单包含快照中不存在的队名',
    )
  const seen = new Set()
  return [...new Set([...chosen, ...extra])].flatMap((t) =>
    t.players.flatMap(({ id, age, country }) => {
      if (seen.has(id.toLowerCase())) return []
      seen.add(id.toLowerCase())
      return [{ id, age, country, team: t.name }]
    }),
  )
}
export function loadPool(file = process.env.HLTV_SNAPSHOT, custom = process.env.CHINA_TEAMS) {
  custom = custom?.trim() || undefined
  let teams = demo(),
    asOf = null
  if (file) {
    check(existsSync(file), '没有找到已授权的 HLTV 快照')
    const parsed = schema.parse(JSON.parse(readFileSync(file, 'utf8')))
    teams = parsed.teams
    asOf = parsed.asOf
    check(new Set(teams.map((t) => t.rank)).size === teams.length, '排名重复')
    check(teams.filter((t) => t.rank <= 20).length === 20, '请提供完整世界前 20')
    check(custom || teams.filter((t) => t.china).length >= 5, '请补充中国队资料')
  }
  const players = selectTeams(
    teams,
    custom
      ?.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )
  check(players.length >= 8, '题库太小')
  return { demo: !file, asOf, players }
}
if (import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const p = loadPool()
  console.log(
    p.demo ? '内测虚构题库' : 'HLTV 快照 ' + p.asOf,
    p.players.length,
    '人',
    new Set(p.players.map((x) => x.team)).size,
    '队',
  )
}
