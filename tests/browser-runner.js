import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { createServer } from 'node:net'
const probe = createServer().listen(0, '127.0.0.1')
await once(probe, 'listening')
const port = probe.address().port
probe.close()
mkdirSync('.evidence', { recursive: true })
const folder = mkdtempSync('.evidence/browser-')
const app = spawn(process.execPath, ['server/index.js', '--lan'], {
  stdio: ['ignore', 'pipe', 'inherit'],
  env: {
    ...process.env,
    PORT: String(port),
    MP_DATA: folder,
    SMTP_HOST: '',
    NODE_ENV: 'test',
    HLTV_SNAPSHOT: '',
    CHINA_TEAMS: '',
  },
})
try {
  await once(app.stdout, 'data', { signal: AbortSignal.timeout(7500) })
  for (const script of process.argv.includes('--match')
    ? ['tests/long_match.py']
    : ['tests/layout.py', 'tests/demo_browser.py', 'tests/map_browser.py', 'tests/browser.py']) {
    const test = spawn(process.env.PYTHON || 'python', ['-X', 'utf8', '-u', script], {
      stdio: 'inherit',
      env: { ...process.env, MP_URL: 'http://127.0.0.1:' + port },
    })
    const [status] = await once(test, 'exit')
    if (status !== 0) throw Error(script + ' failed')
  }
} finally {
  app.kill()
}
