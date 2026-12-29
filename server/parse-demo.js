import { buffer } from 'node:stream/consumers'
import { decodeDemo } from './replay.js'

async function parse() {
  const data = await buffer(process.stdin)
  if (data.subarray(0, 8).toString() !== 'PBDEMS2\0')
    return { error: '文件头无效，请先解压并选择 CS2 的 .dem 文件。' }
  const parser = await import('@laihoe/demoparser2').catch(() => null)
  if (!parser) return { error: '本机未安装解析器，请在项目目录运行 npm ci 并重启赛点。' }
  try {
    return decodeDemo(parser.default, data)
  } catch {
    return { error: '无法解析这份录像，请检查文件是否完整或版本是否兼容。' }
  }
}

const result = await parse()
if (result.error) process.exitCode = 2
process.stdout.write(JSON.stringify(result))
