import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { maxDemoBytes } from '../shared/demo.js'

let busy = false
export function importDemo(req, res) {
  // The LAN host can serve the rest of the app. Only loopback can run this parser.
  if (req.socket.remoteAddress !== '127.0.0.1' || !['127.0.0.1', 'localhost'].includes(req.hostname))
    return res.status(403).json({ error: '请在运行赛点的电脑上打开本机地址。' })
  const size = Number(req.headers['content-length'])
  if (!req.is('application/octet-stream') || !Number.isSafeInteger(size) || size < 16)
    return res.status(400).json({ error: '请选择完整的 CS2 .dem 文件。' })
  if (size > maxDemoBytes) return res.status(413).json({ error: '文件超过 512 MB。' })
  if (busy) return res.status(429).json({ error: '本机正在解析另一份录像，请稍后再试。' })

  // Native parsing is synchronous. Isolate crashes and allow immediate cancellation.
  const child = spawn(process.execPath, [fileURLToPath(new URL('./parse-demo.js', import.meta.url))], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
    env: { ...process.env, RAYON_NUM_THREADS: '4' },
  })
  busy = true
  const output = []
  const timer = setTimeout(() => child.kill(), 120000)
  res.on('close', () => child.kill())
  child.stdout.on('data', (chunk) => output.push(chunk))
  child.stdin.on('error', () => child.kill())
  child.on('error', () => child.kill())
  child.on('close', (code) => {
    busy = false
    clearTimeout(timer)
    if (res.destroyed) return
    if (![0, 2].includes(code) || !output.length)
      return res.status(422).json({ error: '解析中断或超时，请检查录像是否完整，或尝试较小的文件。' })
    const body = Buffer.concat(output)
    res
      .status(code === 2 ? 422 : 200)
      .type('json')
      .send(body)
  })
  req.pipe(child.stdin)
}
