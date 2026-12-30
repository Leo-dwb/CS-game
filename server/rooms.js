import { WebSocketServer } from 'ws'
import { randomInt } from 'node:crypto'
import { check, createBP, actBP, bpView, types } from '../shared/bp.js'
import { newQuiz, quizAction, quizView, enterQuiz, day } from './guess.js'
import { newGame, gameAction, gameView, tick, restoreGame } from './game.js'
import { loadPool } from './data.js'
import { mapRevision } from '../shared/maps.js'
import { boardSchema, save, read, secret, token, limit, dailySnapshot } from './db.js'

const snapshot = loadPool()
export const poolInfo = { demo: snapshot.demo, count: snapshot.players.length, asOf: snapshot.asOf }
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const rooms = new Map()
const find = (code) => {
  check(typeof code === 'string' && /^[A-Z0-9]{6,12}$/.test(code), '房间码格式无效')
  if (!rooms.has(code)) {
    const data = read(code)
    check(data && data.code === code, '房间不存在或已过期')
    if (data.type === 'game') restoreGame(data.s)
    rooms.set(code, { r: data, clients: new Set() })
  }
  return rooms.get(code)
}
function allocate(type, s) {
  let code
  do {
    code = Array.from({ length: type === 'board' ? 10 : 6 }, () => alphabet[randomInt(alphabet.length)]).join(
      '',
    )
  } while (rooms.has(code) || read(code))
  const r = { code, type, keys: { A: token() }, s, invite: type === 'bp' ? token() : null }
  rooms.set(code, { r, clients: new Set() })
  save(r)
  return r
}
const online = (room) => new Set([...room.clients].map((c) => c.role))
const info = (r, role) => ({
  code: r.code,
  type: r.type,
  role,
  key: r.keys[role],
  invite: role === 'A' && !r.keys.B ? r.invite : null,
})
const nameOf = (str) =>
  typeof str === 'string' && str.trim() ? str.trim().slice(0, 14) : '选手' + randomInt(100, 1000)
function identify(r, key) {
  return Object.keys(r.keys).find((k) => r.keys[k] === key)
}
function openBoard(doc) {
  return allocate('board', boardSchema.parse(doc))
}
function join(room, { key, invite, name }) {
  const { r } = room
  let role = identify(r, key)
  if (!role) {
    if (r.type === 'board' || (r.type === 'bp' && !invite)) role = 'viewer'
    else if (r.type === 'bp') {
      check(!r.keys.B && invite === r.invite, '队长邀请已使用或失效，请用原设备重连')
      role = 'B'
      r.invite = null
    } else if (r.type === 'guess') {
      role = token().slice(0, 6)
      enterQuiz(r.s, role, nameOf(name))
    } else {
      check(!r.s.bot && !r.keys.B, '房间已满或为单人模式')
      role = 'B'
    }
    if (role !== 'viewer') {
      r.keys[role] = token()
      save(r)
    }
  }
  return info(r, role)
}
function canRun(room) {
  const present = online(room)
  return present.has('A') && (room.r.s.bot || present.has('B'))
}
function push(room) {
  const { r, clients } = room
  const ids = [...online(room)]
  for (const ws of clients) {
    if (ws.readyState !== 1 || ws.bufferedAmount > 250000) continue
    const role = ws.role
    const state = r.type === 'game' ? gameView(r.s, role) : r.type === 'guess' ? quizView(r.s, role) : r.s
    ws.send(
      JSON.stringify({
        engine: mapRevision,
        paintAck: ws.paintAck,
        state,
        online: ids,
        watchers: [...clients].filter((c) => c.role === 'viewer').length,
        paused: r.type === 'game' && !canRun(room),
        invite: role === 'A' && !r.keys.B ? r.invite : null,
      }),
    )
  }
}
function act(room, ws, a) {
  const { r } = room,
    role = ws.role
  check(role && role !== 'viewer', '仅限观看')
  if (r.type === 'bp') actBP(r.s, role, a)
  else if (r.type === 'board') {
    check(role === 'A' && a.op === 'paint', '只有房主能编辑')
    const doc = boardSchema.parse(a.doc)
    if (a.preview === true) {
      for (const c of room.clients)
        if (c !== ws && c.readyState === 1 && c.bufferedAmount < 200000)
          c.send(JSON.stringify({ preview: doc, engine: mapRevision, paintAck: c.paintAck }))
      return
    }
    if (Number.isSafeInteger(a.paintId)) ws.paintAck = a.paintId
    r.s = doc
  } else if (r.type === 'guess') {
    quizAction(r.s, role, a, online(room))
    if (a.op === 'again') for (const k of Object.keys(r.keys)) if (!r.s.roster[k]) delete r.keys[k]
  } else {
    if (['order', 'auto', 'pressA', 'startSeries', 'nextMap'].includes(a.op))
      check(canRun(room), '等待对手重新连接')
    gameAction(r.s, role, a)
  }
  save(r)
  push(room)
}
export function attach(app, http, allow) {
  app.post('/api/create', (req, res) => {
    limit('create' + req.ip, 100, 60000)
    const { type, options: o = {}, name } = req.body
    check(types.includes(type))
    let r
    if (type === 'bp') r = allocate(type, createBP({ ...o, mode: o.mode === 'scan' ? 'scan' : 'online' }))
    if (type === 'board') r = openBoard(o)
    if (type === 'game') r = allocate(type, newGame(o))
    if (type === 'guess')
      r = allocate(
        type,
        newQuiz(o.mode, nameOf(name), o.mode === 'daily' ? dailySnapshot(day(), snapshot) : snapshot, secret),
      )
    res.json(info(r, 'A'))
  })
  app.post('/api/join', (req, res) => {
    limit('join' + req.ip, 100, 60000)
    res.json(join(find(req.body.code), req.body))
  })
  app.post('/api/side', (req, res) => {
    const { code, key, map } = req.body,
      { r } = find(code),
      role = identify(r, key)
    check(r.type === 'bp' && ['A', 'B'].includes(role), '仅限两方队长')
    const { finished, picks } = bpView(r.s)
    check(finished && picks.some((p) => p.map === map))
    r.boards ??= {}
    const id = role + '-' + map
    if (!r.boards[id]) {
      r.boards[id] = openBoard({ items: [], map, floor: 0 }).code
      save(r)
    }
    res.json(info(find(r.boards[id]).r, 'A'))
  })
  const wss = new WebSocketServer({ noServer: true, maxPayload: 180000 })
  http.on('upgrade', (req, socket, head) => {
    if (req.url !== '/live') {
      if (!process.argv.includes('--dev')) socket.destroy()
      return
    }
    if (
      !allow.has(req.headers.host?.split(':')[0]) ||
      !['http://' + req.headers.host, 'https://' + req.headers.host].includes(req.headers.origin)
    )
      return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws))
  })
  wss.on('connection', (ws) => {
    let room
    const timer = setTimeout(() => {
      if (!room) ws.close()
    }, 6000)
    ws.alive = true
    ws.on('pong', () => (ws.alive = true))
    ws.on('error', () => ws.terminate())
    ws.on('message', (raw) => {
      try {
        const a = JSON.parse(raw)
        if (!room) {
          const candidate = find(a.code),
            r = candidate.r
          const role = identify(r, a.key) || (['board', 'bp'].includes(r.type) ? 'viewer' : null)
          check(role, '身份已过期，请重新加入')
          room = candidate
          ws.role = role
          room.clients.add(ws)
          push(room)
        } else {
          limit('ws' + room.r.code + ws.role, 65, 1000)
          act(room, ws, a)
        }
      } catch (err) {
        ws.send(
          JSON.stringify({
            error: err.name === 'ZodError' ? '画板内容过大或格式不对' : err.message,
            fatal: !room,
          }),
        )
        if (!room) ws.close(4003)
      }
    })
    ws.on('close', () => {
      clearTimeout(timer)
      if (!room) return
      room.clients.delete(ws)
      if (room.r.type === 'game') save(room.r)
      push(room)
      if (!room.clients.size) room.idle = Date.now()
    })
  })
  let frames = 0
  const clock = setInterval(() => {
    frames++
    for (const [code, room] of rooms) {
      const { r } = room
      if (!room.clients.size) {
        room.idle ??= Date.now()
        if (Date.now() - room.idle > 90000) rooms.delete(code)
      } else if (r.type === 'game' && r.s.phase === 'live' && canRun(room)) {
        tick(r.s, 0.1)
        push(room)
        if (frames % 15 === 0 || r.s.phase !== 'live') save(r)
      }
    }
  }, 100)
  const beat = setInterval(() => {
    for (const w of wss.clients) {
      if (!w.alive) w.terminate()
      else {
        w.alive = false
        w.ping()
      }
    }
  }, 15000)
  http.on('close', () => {
    clearInterval(clock)
    clearInterval(beat)
    wss.close()
  })
}
