import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { randomBytes, randomInt, createHash } from 'node:crypto'
import nodemailer from 'nodemailer'
import { z } from 'zod'
import { check, types } from '../shared/bp.js'
import { pool } from '../shared/maps.js'

export const token = () => randomBytes(24).toString('base64url')
const hash = (v) => createHash('sha256').update(v).digest('hex')
const dir = process.env.MP_DATA || 'data'
mkdirSync(dir, { recursive: true })
const db = new DatabaseSync(dir + '/matchpoint.sqlite')
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS saved(code TEXT PRIMARY KEY,doc TEXT,updated INTEGER);
CREATE TABLE IF NOT EXISTS params(id TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, email TEXT, until INTEGER);
CREATE TABLE IF NOT EXISTS records(email TEXT,id TEXT,payload TEXT,ts INTEGER,PRIMARY KEY(email,id));`)
db.prepare('DELETE FROM saved WHERE updated<?').run(Date.now() - 7 * 86400000)
db.prepare('DELETE FROM sessions WHERE until<?').run(Date.now())
db.prepare('INSERT OR IGNORE INTO params VALUES(?,?)').run('seed', token())
export const secret = db.prepare('SELECT value FROM params WHERE id=?').get('seed').value
export const save = (r) =>
  db.prepare('INSERT OR REPLACE INTO saved VALUES(?,?,?)').run(r.code, JSON.stringify(r), Date.now())
export function read(code) {
  const row = db
    .prepare('SELECT doc FROM saved WHERE code=? AND updated>?')
    .get(code, Date.now() - 7 * 86400000)
  return row ? JSON.parse(row.doc) : null
}
export function dailySnapshot(date, snapshot) {
  const key = 'day-' + date
  db.prepare('INSERT OR IGNORE INTO params VALUES(?,?)').run(key, JSON.stringify(snapshot))
  return JSON.parse(db.prepare('SELECT value FROM params WHERE id=?').get(key).value)
}
const throttle = new Map()
export function limit(key, max, window) {
  const now = Date.now()
  let v = throttle.get(key)
  if (!v || v.end < now) {
    v = { n: 0, end: now + window }
    throttle.set(key, v)
  }
  check(++v.n <= max, '操作频繁，请稍后再试')
}
const challenges = new Map()
setInterval(() => {
  for (const set of [throttle, challenges])
    for (const [key, v] of set) if (v.end < Date.now()) set.delete(key)
}, 60000).unref()
const local = (req) =>
  ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
  ['127.0.0.1', 'localhost', '[::1]'].includes(req.hostname)
const sender = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 465),
      secure: Number(process.env.SMTP_PORT || 465) === 465,
      requireTLS: !(
        process.env.NODE_ENV === 'test' &&
        process.env.SMTP_HOST === '127.0.0.1' &&
        process.env.SMTP_INSECURE_TEST === 'yes'
      ),
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      connectionTimeout: 9000,
      greetingTimeout: 9000,
      socketTimeout: 12000,
    })
  : null
export const canTest = (req) => !sender && local(req) && process.env.NODE_ENV !== 'production'
const cookie = (req) => hash((req.headers.cookie || '').match(/(?:^|; *)mp=([\w-]+)/)?.[1] || '')
export const who = (req) =>
  db.prepare('SELECT email FROM sessions WHERE id=? AND until>?').get(cookie(req), Date.now())?.email
const coords = z.number().min(-1000).max(2000)
const shape = z.object({
  tool: z.enum([
    'pen',
    'arrow',
    'line',
    'text',
    'T',
    'CT',
    'bomb',
    'smoke',
    'flash',
    'fire',
    'incendiary',
    'he',
    'death',
    'projectile',
  ]),
  x: coords,
  y: coords,
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  text: z.string().max(36).optional(),
  player: z
    .object({
      name: z.string().max(96),
      yaw: z.number().min(-720).max(720),
      hp: z.number().positive(),
      weapon: z.string().max(64).optional(),
      c4: z.boolean().optional(),
    })
    .optional(),
  points: z
    .array(z.tuple([coords, coords]))
    .max(300)
    .optional(),
  floor: z.int().min(0).max(1),
})
export const boardSchema = z.object({
  layout: z.literal(2).optional(),
  snapshot: z.string().max(32).optional(),
  map: z.enum(pool),
  floor: z.int().min(0).max(1),
  items: z.array(shape).max(200),
})
const recordSchema = z.object({
  id: z.string().max(80),
  type: z.enum(types),
  title: z.string().max(120),
  detail: z.string().max(250),
  ts: z.int().nonnegative(),
  board: boardSchema.optional(),
  result: z
    .object({
      teams: z.object({ A: z.string().max(20), B: z.string().max(20) }),
      picks: z
        .array(
          z.object({
            map: z.enum(pool),
            ct: z.string().max(1).optional(),
            t: z.string().max(1).optional(),
            knife: z.boolean().optional(),
          }),
        )
        .max(5),
    })
    .optional(),
})
export function accounts(app) {
  app.post('/api/code', async (req, res) => {
    const email = z.email().max(160).parse(req.body.email?.toLowerCase())
    check(sender || canTest(req), '未配置发信服务，测试验证码仅限本机访问')
    limit('mail' + email, 1, 45000)
    limit('ip' + req.ip, 15, 600000)
    const code = randomInt(100000, 1000000).toString()
    if (sender) {
      try {
        await sender.sendMail({
          from: process.env.SMTP_FROM || process.env.SMTP_USER,
          to: email,
          subject: '赛点 MATCHPOINT 登录验证码',
          text: '验证码 ' + code + '，5 分钟内使用一次。请勿转发。',
        })
      } catch {
        throw Error('邮件发送失败，请检查 SMTP 配置')
      }
    }
    challenges.set(email, { h: hash(code + secret), tries: 0, end: Date.now() + 300000 })
    res.json({ test: canTest(req) ? code : undefined })
  })
  app.post('/api/login', (req, res) => {
    const email = z.email().parse(req.body.email?.toLowerCase())
    const c = challenges.get(email)
    check(
      c &&
        c.end > Date.now() &&
        ++c.tries <= 5 &&
        typeof req.body.code === 'string' &&
        c.h === hash(req.body.code + secret),
      '验证码错误或已失效',
    )
    challenges.delete(email)
    const value = token(),
      maxAge = 30 * 86400000
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(value), email, Date.now() + maxAge)
    res
      .cookie('mp', value, { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge })
      .json({ email })
  })
  app.post('/api/logout', (req, res) => {
    db.prepare('DELETE FROM sessions WHERE id=?').run(cookie(req))
    res.clearCookie('mp').json({})
  })
  app.get('/api/records', (req, res) => {
    const email = who(req)
    check(email, '请登录')
    res.json(
      db
        .prepare('SELECT payload FROM records WHERE email=? ORDER BY ts DESC LIMIT 80')
        .all(email)
        .map((v) => JSON.parse(v.payload)),
    )
  })
  app.post('/api/records', (req, res) => {
    const email = who(req)
    check(email, '请重新登录')
    for (const rec of z.array(recordSchema).max(80).parse(req.body.items)) {
      const v = JSON.stringify(rec)
      check(v.length <= 85000, '存档太大')
      db.prepare(
        'INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(email,id) DO UPDATE SET payload=excluded.payload,ts=excluded.ts WHERE excluded.ts>=records.ts',
      ).run(email, rec.id, v, rec.ts)
    }
    db.prepare(
      'DELETE FROM records WHERE email=? AND id NOT IN (SELECT id FROM records WHERE email=? ORDER BY ts DESC LIMIT 80)',
    ).run(email, email)
    res.json({ ok: true })
  })
}
