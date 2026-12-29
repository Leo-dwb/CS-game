import express from 'express'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import { accounts, who, canTest } from './db.js'
import { attach, poolInfo } from './rooms.js'
import { importDemo } from './demo.js'
const app = express(),
  http = createServer(app)
const port = Number(process.env.PORT || 4173),
  dev = process.argv.includes('--dev')
const localIP = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip)
const addresses = Object.values(networkInterfaces())
  .flat()
  .filter((x) => x.family === 'IPv4' && localIP(x.address))
  .map((x) => x.address)
const lan = process.argv.includes('--lan')
const allow = new Set(['localhost', '127.0.0.1', ...(lan ? addresses : [])])
app.disable('x-powered-by')
app.use((req, res, next) => {
  if (!allow.has(req.hostname)) return res.status(403).send('仅限内测网络')
  if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return res.status(403).end()
  res.set('Referrer-Policy', 'no-referrer')
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('X-Frame-Options', 'DENY')
  next()
})
app.use('/api', express.json({ limit: '3mb' }), (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
app.get('/api/me', (req, res) =>
  res.json({
    email: who(req) || null,
    test: canTest(req),
    smtp: !!process.env.SMTP_HOST,
    lan: lan ? addresses.map((a) => 'http://' + a + ':' + port) : [],
    pool: poolInfo,
  }),
)
app.post('/api/demo', importDemo)
accounts(app)
attach(app, http, allow)
app.use('/api', (err, req, res, next) => {
  if (err.name === 'ZodError' || err instanceof TypeError || err instanceof SyntaxError)
    return res.status(400).json({ error: '请检查输入内容' })
  res.status(400).json({ error: err.message || '请求失败' })
})
if (dev) {
  const { createServer: createVite } = await import('vite')
  const vite = await createVite({ server: { middlewareMode: true, hmr: { server: http } } })
  app.use(vite.middlewares)
} else {
  app.use(express.static(resolve('dist')))
}
const start = () => {
  console.log('赛点 MATCHPOINT  http://127.0.0.1:' + port)
  if (lan) for (const a of addresses) console.log('内网 http://' + a + ':' + port)
}
http.on('connection', (socket) => {
  if (!localIP(socket.remoteAddress) && socket.remoteAddress !== '127.0.0.1') socket.destroy()
})
http.listen(port, lan ? '0.0.0.0' : '127.0.0.1', start)
