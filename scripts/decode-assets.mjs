// Binary brand assets ship as .b64 text (GitHub connector pushes are UTF-8 only).
// Decode assets-b64/**.b64 -> same path without .b64, before dev/build/dist.
// Non-fatal: warn and continue so a decode hiccup never blocks the app.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = path.join(root, 'assets-b64')

function walk(dir) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])
}

let decoded = 0
for (const file of walk(srcDir).filter(f => f.endsWith('.b64'))) {
  try {
    const rel = path.relative(srcDir, file).slice(0, -4)
    const dest = path.join(root, rel)
    const data = Buffer.from(fs.readFileSync(file, 'utf8').replace(/\s/g, ''), 'base64')
    if (fs.existsSync(dest) && fs.readFileSync(dest).equals(data)) continue
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, data)
    decoded++
  } catch (error) {
    console.warn(`decode-assets: skipped ${file}: ${error.message}`)
  }
}
if (decoded) console.log(`decode-assets: wrote ${decoded} brand asset(s)`)
