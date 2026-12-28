import fs from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

const dir = path.resolve(process.argv[2] ?? 'dist')
const assets = path.join(dir, 'assets')
if (!fs.existsSync(assets)) throw new Error(`Missing build assets: ${assets}`)

const files = fs
  .readdirSync(assets)
  .filter((name) => /\.(js|css)$/.test(name))
  .map((name) => {
    const bytes = fs.readFileSync(path.join(assets, name))
    return { name, bytes: bytes.length, gzip: gzipSync(bytes).length }
  })
  .sort((a, b) => b.bytes - a.bytes)

const total = (extension) => {
  const matches = files.filter(({ name }) => name.endsWith(extension))
  return {
    files: matches.length,
    bytes: matches.reduce((sum, file) => sum + file.bytes, 0),
    gzip: matches.reduce((sum, file) => sum + file.gzip, 0),
  }
}

console.log(JSON.stringify({ javascript: total('.js'), css: total('.css'), files }, null, 2))
