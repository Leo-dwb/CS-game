// Render static thumbnails for the Demo review table from the OBJ files in
// https://www.counter-strike.net/workshop/workshopresources (CS2 weapon models).
// node scripts/build-replay-weapons.js <directory containing the extracted OBJs>
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const source = process.argv[2]
if (!source) throw Error('请指定 CS2 创意工坊模型的解压目录')
const target = 'client/demo-weapons'
mkdirSync(target, { recursive: true })

// The workshop meshes use Y up, Z towards the muzzle. Project all triangles
// onto the side plane. A silhouette only needs coverage, not depth sorting.
async function render(file) {
  const obj = readFileSync(join(source, file), 'utf8')
  const vertices = Array.from(obj.matchAll(/^v\s+\S+\s+(\S+)\s+(\S+)/gm), (m) => [+m[2], -m[1]])
  const xs = vertices.map((p) => p[0]),
    ys = vertices.map((p) => p[1])
  const left = Math.min(...xs),
    top = Math.min(...ys)
  const w = Math.max(...xs) - left,
    h = Math.max(...ys) - top
  const scale = Math.min(384 / w, 144 / h)
  const width = Math.ceil(w * scale),
    height = Math.ceil(h * scale)
  const aa = 4,
    stride = width * aa
  const mask = Buffer.alloc(stride * height * aa)
  const points = vertices.map(([x, y]) => [(x - left) * scale * aa, (y - top) * scale * aa])
  for (const match of obj.matchAll(/^f\s+(.+)$/gm)) {
    const triangle = match[1]
      .trim()
      .split(/\s+/)
      .map((token) => points[parseInt(token, 10) - 1])
    if (triangle.length !== 3 || triangle.includes(undefined)) throw Error('Invalid face in ' + file)
    const [a, b, c] = triangle.sort((p, q) => p[1] - q[1])
    const edge = (p, q, y) => p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1])
    for (let row = Math.ceil(a[1] - 0.5); row + 0.5 < c[1]; row++) {
      const y = row + 0.5
      const x1 = edge(a, c, y),
        x2 = y < b[1] ? edge(a, b, y) : edge(b, c, y)
      mask.fill(255, row * stride + Math.floor(Math.min(x1, x2)), row * stride + Math.ceil(Math.max(x1, x2)))
    }
  }
  const alpha = await sharp(mask, { raw: { width: stride, height: height * aa, channels: 1 } })
    .resize(width, height)
    .greyscale()
    .raw()
    .toBuffer()
  const name = file.replace(/^weapon_[a-z]+_/, '').replace(/\.obj$/, '.png')
  await sharp({ create: { width, height, channels: 3, background: '#fff' } })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png({ compressionLevel: 9 })
    .toFile(join(target, name))
}

for (const file of readdirSync(source).filter((f) => /^weapon_\w+\.obj$/.test(f))) await render(file)
