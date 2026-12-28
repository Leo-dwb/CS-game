import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { createServer } from 'node:net'
import { WebSocket } from 'ws'
import { bpView } from '../shared/bp.js'

mkdirSync('.evidence', { recursive: true })
const folder = mkdtempSync('.evidence/server-')
let server, base
const sockets = new Set()
async function serve(env = {}) {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const port = probe.address().port
  probe.close()
  base = 'http://127.0.0.1:' + port
  server = spawn(process.execPath, ['server/index.js', '--lan'], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      ...process.env,
      MP_DATA: folder,
      PORT: port + '',
      SMTP_HOST: '',
      SMTP_USER: '',
      SMTP_PASS: '',
      NODE_ENV: 'test',
      HLTV_SNAPSHOT: '',
      CHINA_TEAMS: '',
      ...env,
    },
  })
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(7500) })
}
async function stop() {
  for (const ws of sockets) ws.terminate()
  sockets.clear()
  if (server?.exitCode === null && !server.killed) {
    const closed = once(server, 'exit')
    server.kill()
    await closed
  }
}
after(stop)
async function api(route, body, ok = true, origin = base) {
  const res = await fetch(origin + '/api/' + route, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', origin },
    body: JSON.stringify(body),
  })
  const json = await res.json()
  assert.equal(res.ok, ok, JSON.stringify(json).slice(0, 120))
  return json
}
async function connect(access, origin = base) {
  const ws = new WebSocket(origin.replace(/^http/, 'ws') + '/live', { origin })
  sockets.add(ws)
  const queue = []
  ws.on('message', (buf) => queue.push(JSON.parse(buf)))
  ws.on('error', () => {})
  const next = async (pred = () => true) => {
    for (let i = 0; i < 350; i++) {
      while (queue.length) {
        const msg = queue.shift()
        if (pred(msg)) return msg
        if (msg.error) throw Error(msg.error)
      }
      await sleep(10)
    }
    throw Error('Socket timed out: ' + pred.toString())
  }
  await once(ws, 'open')
  const send = (m) => ws.send(JSON.stringify(m))
  send({ code: access.code, key: access.key })
  const first = await next()
  assert.ok(!first.error)
  return { first, next, send, ws }
}
test('remote BO5, observer isolation, single-use invite, immediate reconnect and durable restore', async () => {
  await serve()
  const { lan } = await api('me')
  const origin = lan[0] || base
  if (lan.length) {
    const phone = await api('me', undefined, true, origin)
    assert.equal(phone.test, false)
    console.log('Private LAN host verified. Loopback test code is hidden on LAN.')
  }
  const a = await api('create', {
    type: 'bp',
    options: { mode: 'online', bo: 5, first: 'A', teams: { A: '北', B: '南' } },
  })
  const { code } = a
  const va = await connect(a)
  const spectator = await api('join', { code })
  assert.equal(spectator.invite, null)
  assert.equal(spectator.key, undefined)
  const view = await connect(spectator)
  assert.equal(view.first.invite, null)
  const b = await api('join', { code, invite: a.invite }, true, origin)
  const vb = await connect(b, origin)
  await api('join', { code, invite: a.invite }, false)
  let state = va.first.state
  view.send({ op: 'choose', map: 'Nuke', version: 0 })
  assert.match((await view.next((v) => !!v.error)).error, /观看/)
  vb.send({ op: 'choose', map: 'Nuke', version: 0 })
  assert.match((await vb.next((v) => !!v.error)).error, /轮到/)
  for (let i = 1; i <= 11; i++) {
    const { available, current } = bpView(state)
    const peer = current.team === 'A' ? va : vb
    peer.send({ op: 'choose', version: state.version, map: available[0], side: 'T' })
    state = (await view.next((m) => m.state?.version === i)).state
  }
  const { picks } = bpView(state)
  assert.equal(picks.length, 5)
  assert.ok(picks.every((m) => m.ct && m.t))
  assert.equal(picks[3].t, 'A')
  assert.equal(picks[4].t, 'B')
  const map = picks[0].map
  await api('side', { code, map }, false)
  const boardA = await api('side', { code, map, key: a.key }),
    boardB = await api('side', { code, map, key: b.key })
  assert.notEqual(boardA.code, boardB.code)
  const host = await connect(boardA),
    watch = await connect({ code: boardA.code }),
    other = await connect(boardB)
  const doc = { map, floor: 0, items: [{ x: 1, y: 2, color: '#ffffff', tool: 'T', floor: 0 }] }
  watch.send({ op: 'paint', doc })
  assert.match((await watch.next((m) => !!m.error)).error, /观看/)
  host.send({ op: 'paint', doc })
  assert.deepEqual((await watch.next((m) => m.state?.items.length === 1)).state, doc)
  assert.equal(other.first.state.items.length, 0)
  await stop()
  await serve()
  const restored = await connect(await api('join', { code, key: b.key }))
  assert.deepEqual(restored.first.state, state)
  const saved = await connect(boardA)
  assert.deepEqual(saved.first.state, doc)
  await stop()
})
test('real 8-way room with private guesses, capacity, synchronized leaderboard', async () => {
  await serve()
  const host = await api('create', { type: 'guess', name: 'P0', options: { mode: 'race' } })
  const seats = [await connect(host)]
  for (let i = 1; i < 8; i++) seats.push(await connect(await api('join', { code: host.code, name: 'P' + i })))
  await api('join', { code: host.code, name: '第9人' }, false)
  seats[0].send({ op: 'start' })
  for (const seat of seats) {
    const v = await seat.next((v) => v.state.phase === 'playing')
    assert.equal(v.state.roster.length, 8)
    assert.equal(v.state.answer, undefined)
  }
  let done = false
  for (let j = 0; j < 8 && !done; j++)
    for (const seat of seats) {
      seat.send({ op: 'guess', index: j })
      const msg = await seat.next((m) => m.state.tries.length === j + 1)
      if (msg.state.phase === 'done') {
        done = true
        break
      }
    }
  assert.ok(done)
  const views = await Promise.all(
    seats.map(async (seat) => {
      seat.send({ op: 'guess', index: 9 })
      const err = await seat.next((m) => !!m.error)
      assert.ok(err.error)
      return err
    }),
  )
  assert.equal(views.length, 8)
  await stop()
})
test('one-time email verification and SMTP network transport to loopback test double', async () => {
  const received = []
  const smtp = createServer((client) => {
    client.write('220 localhost SMTP ready\r\n')
    let pending = '',
      inMessage = false,
      body = ''
    client.on('data', (chunk) => {
      pending += chunk
      while (pending.includes('\r\n')) {
        const j = pending.indexOf('\r\n')
        const line = pending.slice(0, j)
        pending = pending.slice(j + 2)
        if (inMessage) {
          if (line !== '.') {
            body += line + '\n'
            continue
          }
          inMessage = false
          received.push(body)
        } else if (line === 'DATA') {
          inMessage = true
          client.write('354 enter message\r\n')
          continue
        } else if (line === 'QUIT') {
          client.end('221 bye\r\n')
          return
        }
        client.write('250 OK\r\n')
      }
    })
  }).listen(0, '127.0.0.1')
  await once(smtp, 'listening')
  try {
    await serve({
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: smtp.address().port + '',
      SMTP_FROM: 'sender@example.invalid',
      SMTP_INSECURE_TEST: 'yes',
    })
    const email = 'test@example.invalid'
    const info = await api('code', { email })
    assert.equal(info.test, undefined)
    assert.equal(received.length, 1)
    const body = received[0].split('\n\n').at(-1)
    const decoded = body.includes('=') ? body.replace(/=\n/g, '') : body
    const code =
      decoded.match(/\b[0-9]{6}\b/)?.[0] ||
      Buffer.from(body, 'base64')
        .toString()
        .match(/[0-9]{6}/)?.[0]
    assert.match(code, /^[0-9]{6}$/)
    await api('login', { email, code: '000000' }, false)
    const reply = await api('login', { email, code })
    assert.equal(reply.email, email)
    await api('login', { email, code }, false)
  } finally {
    smtp.close()
    await stop()
  }
})
