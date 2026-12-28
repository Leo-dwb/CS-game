import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
const offline = {
  name: 'matchpoint-offline',
  writeBundle(opts, bundle) {
    const files = [
      '/',
      '/mark.svg',
      ...['art', 'maps'].flatMap((dir) => readdirSync('public/' + dir).map((f) => '/' + dir + '/' + f)),
      ...Object.keys(bundle)
        .filter((f) => f.startsWith('assets/'))
        .map((f) => '/' + f),
    ]
    const src = readFileSync('client/offline.js', 'utf8')
    const hash = createHash('sha256').update(src)
    for (const f of files) hash.update(readFileSync(opts.dir + (f === '/' ? '/index.html' : f)))
    const id = 'matchpoint-' + hash.digest('hex').slice(0, 12)
    writeFileSync(
      opts.dir + '/sw.js',
      'const VERSION=' + JSON.stringify(id) + ', FILES=' + JSON.stringify(files) + ';\n' + src,
    )
  },
}
export default defineConfig({
  plugins: [react(), offline],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Keep the large vector diagrams cacheable separately from UI updates.
          if (id.includes('/shared/navigation/'))
            return /de_(dust2|mirage|nuke)/.test(id) ? 'radars-1' : 'radars-2'
        },
      },
    },
  },
  server: { watch: { ignored: ['**/data/**', '**/.evidence/**', '**/map-review/**'] } },
})
