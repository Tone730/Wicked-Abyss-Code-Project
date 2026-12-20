import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { tr } from './i18n'
import { expandHome } from './paths'
import type { Tool, ToolContext, ToolResult } from './tools'

/**
 * File-type tools: see images, read documents (PDF/Word/Excel/CSV/JSON),
 * create documents/spreadsheets/PDFs/SVGs, download files, save into
 * Downloads/Desktop/Documents, scaffold projects, run lint/format/tests,
 * install dependencies, hash and diff files, HTTP requests.
 */

function str(input: Record<string, unknown>, key: string, required = true): string {
  const value = input[key]
  if (typeof value === 'string' && (value.length > 0 || !required)) return value
  if (!required && (value === undefined || value === null)) return ''
  throw new Error(tr(`Falta el parámetro "${key}" (texto).`, `Missing the "${key}" parameter (text).`))
}

const FOLDERS: Record<string, string> = {
  downloads: path.join(os.homedir(), 'Downloads'),
  desktop: path.join(os.homedir(), 'Desktop'),
  documents: path.join(os.homedir(), 'Documents'),
  pictures: path.join(os.homedir(), 'Pictures'),
  music: path.join(os.homedir(), 'Music'),
  videos: path.join(os.homedir(), 'Videos'),
  home: os.homedir(),
}

/** Resolve a path; also accepts downloads:/desktop:/documents: prefixes. */
export function resolveAny(p: string, workspace: string): string {
  const m = p.trim().match(/^(downloads|desktop|documents|pictures|music|videos|home):[/\\]?(.*)$/i)
  if (m) return path.join(FOLDERS[m[1]!.toLowerCase()]!, m[2] ?? '')
  return path.resolve(workspace, expandHome(p.trim()))
}

function schema(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { name, description, input_schema: { type: 'object', properties, required } }
}
const P = { type: 'string' }

function run(cmd: string, args: string[], cwd: string, ctx?: ToolContext, timeoutMs = 600_000): Promise<ToolResult> {
  return new Promise(resolve => {
    const child = spawn(cmd, args, { cwd, shell: false, windowsHide: true })
    let out = ''
    const timer = setTimeout(() => child.kill(), timeoutMs)
    child.stdout.on('data', d => { out += d; ctx?.onOutput(String(d)) })
    child.stderr.on('data', d => { out += d; ctx?.onOutput(String(d)) })
    child.on('error', err => { clearTimeout(timer); resolve({ text: `${cmd}: ${err.message}`, isError: true }) })
    child.on('close', code => {
      clearTimeout(timer)
      const text = out.trim().slice(-24_000) || `(exit ${code})`
      resolve({ text: code === 0 ? text : `${text}\n[exit ${code}]`, isError: code !== 0 })
    })
  })
}

// ── see images / read any file ───────────────────────────────────────────────

const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp',
}

export const imageView: Tool = {
  schema: schema('image_view', 'Look at an image file (png/jpg/gif/webp/bmp) — returns it so you can see it. Path may use downloads:/desktop: prefixes.', { path: P }, ['path']),
  kind: 'read',
  paths: (i, w) => [resolveAny(str(i, 'path'), w)],
  async run(i, ctx) {
    const file = resolveAny(str(i, 'path'), ctx.workspace)
    const type = IMAGE_TYPES[path.extname(file).toLowerCase()]
    if (!type) return { text: `Not a supported image: ${file}`, isError: true }
    const data = fs.readFileSync(file)
    if (data.length > 12_000_000) return { text: `Image too large (${data.length} bytes).`, isError: true }
    return { text: `Image ${file} (${data.length} bytes)`, image: { data: data.toString('base64'), mediaType: type } }
  },
}

function unzipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>()
  let offset = 0
  while (offset + 30 <= buffer.length) {
    const sig = buffer.readUInt32LE(offset)
    if (sig !== 0x04034b50) break
    const method = buffer.readUInt16LE(offset + 8)
    const compressedSize = buffer.readUInt32LE(offset + 18)
    const nameLen = buffer.readUInt16LE(offset + 26)
    const extraLen = buffer.readUInt16LE(offset + 28)
    const name = buffer.subarray(offset + 30, offset + 30 + nameLen).toString('utf8')
    const start = offset + 30 + nameLen + extraLen
    const compressed = buffer.subarray(start, start + compressedSize)
    try {
      entries.set(name, method === 8 ? zlib.inflateRawSync(compressed) : Buffer.from(compressed))
    } catch { /* skip unreadable entry */ }
    offset = start + compressedSize
  }
  return entries
}

function xmlText(xml: string): string {
  return xml
    .replace(/<w:tab[^>]*\/>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<\/a:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/\n{3,}/g, '\n\n').trim()
}

function pdfText(buffer: Buffer): string {
  const parts: string[] = []
  const latin = buffer.toString('latin1')
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g
  let m: RegExpExecArray | null
  while ((m = streamRe.exec(latin)) !== null) {
    let content: Buffer
    try { content = zlib.inflateSync(Buffer.from(m[1]!, 'latin1')) }
    catch { content = Buffer.from(m[1]!, 'latin1') }
    const text = content.toString('latin1')
    for (const tj of text.matchAll(/\((?:\\.|[^()\\])*\)\s*Tj/g)) {
      parts.push(tj[0].slice(1, tj[0].lastIndexOf(')')).replace(/\\([()\\])/g, '$1'))
    }
    for (const tj of text.matchAll(/\[((?:\((?:\\.|[^()\\])*\)|[^\]])*)\]\s*TJ/g)) {
      const pieces = [...tj[1]!.matchAll(/\((?:\\.|[^()\\])*\)/g)]
        .map(x => x[0].slice(1, -1).replace(/\\([()\\])/g, '$1'))
      if (pieces.length) parts.push(pieces.join(''))
    }
  }
  return parts.join('\n').trim()
}

export const documentRead: Tool = {
  schema: schema('document_read', 'Read text from PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), CSV, JSON, XML, HTML or any text file.', { path: P }, ['path']),
  kind: 'read',
  paths: (i, w) => [resolveAny(str(i, 'path'), w)],
  async run(i, ctx) {
    const file = resolveAny(str(i, 'path'), ctx.workspace)
    const ext = path.extname(file).toLowerCase()
    const buffer = fs.readFileSync(file)
    let text = ''
    if (ext === '.pdf') text = pdfText(buffer)
    else if (ext === '.docx' || ext === '.pptx' || ext === '.xlsx' || ext === '.odt') {
      const entries = unzipEntries(buffer)
      const wanted = [...entries.keys()].filter(n =>
        n === 'word/document.xml' || n === 'content.xml'
        || /^ppt\/slides\/slide\d+\.xml$/.test(n)
        || n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
      text = wanted.map(n => xmlText(entries.get(n)!.toString('utf8'))).filter(Boolean).join('\n')
    } else {
      text = buffer.toString('utf8')
    }
    if (!text.trim()) return { text: `No extractable text in ${file} (scanned/image PDF?)`, isError: true }
    return { text: text.slice(0, 28_000) }
  },
}

export const fileInfo: Tool = {
  schema: schema('file_info', 'Size, dates, type and SHA-256 of a file; folder listing summary for directories.', { path: P }, ['path']),
  kind: 'read',
  paths: (i, w) => [resolveAny(str(i, 'path'), w)],
  async run(i, ctx) {
    const file = resolveAny(str(i, 'path'), ctx.workspace)
    const stat = fs.statSync(file)
    if (stat.isDirectory()) {
      const names = fs.readdirSync(file)
      return { text: `${file}\ndirectory, ${names.length} entries\nmodified ${stat.mtime.toISOString()}\n${names.slice(0, 80).join('\n')}` }
    }
    const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    return { text: `${file}\n${stat.size} bytes, modified ${stat.mtime.toISOString()}\nsha256 ${hash}` }
  },
}

export const fileDiff: Tool = {
  schema: schema('file_diff', 'Unified diff between two text files.', { a: P, b: P }, ['a', 'b']),
  kind: 'read',
  paths: (i, w) => [resolveAny(str(i, 'a'), w), resolveAny(str(i, 'b'), w)],
  async run(i, ctx) {
    const a = resolveAny(str(i, 'a'), ctx.workspace)
    const b = resolveAny(str(i, 'b'), ctx.workspace)
    const result = await run('git', ['diff', '--no-index', '--', a, b], ctx.workspace, ctx, 60_000)
    return { text: result.text === '(exit 0)' ? 'Files are identical.' : result.text }
  },
}

// ── create any file type, anywhere ───────────────────────────────────────────

function crc32(buffer: Buffer): number {
  let table = (crc32 as unknown as { table?: Uint32Array }).table
  if (!table) {
    table = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
    ;(crc32 as unknown as { table?: Uint32Array }).table = table
  }
  let crc = 0xffffffff
  for (const byte of buffer) crc = table[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function zipStore(entries: [string, Buffer][]): Buffer {
  const chunks: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const [name, data] of entries) {
    const nameBuf = Buffer.from(name, 'utf8')
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4)
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    chunks.push(local, nameBuf, data)
    const cen = Buffer.alloc(46)
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6)
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(data.length, 24)
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42)
    central.push(cen, nameBuf)
    offset += 30 + nameBuf.length + data.length
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...chunks, ...central, end])
}

function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function makeXlsx(rows: string[][]): Buffer {
  const colName = (n: number) => {
    let s = ''
    for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
    return s
  }
  const sheetRows = rows.map((row, r) =>
    `<row r="${r + 1}">${row.map((cell, c) => {
      const num = Number(cell)
      return cell !== '' && Number.isFinite(num)
        ? `<c r="${colName(c)}${r + 1}"><v>${num}</v></c>`
        : `<c r="${colName(c)}${r + 1}" t="inlineStr"><is><t>${escXml(cell)}</t></is></c>`
    }).join('')}</row>`).join('')
  return zipStore([
    ['[Content_Types].xml', Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')],
    ['_rels/.rels', Buffer.from('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')],
    ['xl/workbook.xml', Buffer.from('<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>')],
    ['xl/_rels/workbook.xml.rels', Buffer.from('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')],
    ['xl/worksheets/sheet1.xml', Buffer.from(`<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`)],
  ])
}

function makePdf(title: string, body: string): Buffer {
  const lines = body.split('\n').flatMap(line => {
    const wrapped: string[] = []
    for (let i = 0; i < line.length; i += 95) wrapped.push(line.slice(i, i + 95))
    return wrapped.length ? wrapped : ['']
  })
  const pages: string[][] = []
  for (let i = 0; i < lines.length; i += 45) pages.push(lines.slice(i, i + 45))
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7e]/g, '?')
  const objects: string[] = []
  const pageIds = pages.map((_, i) => 4 + i * 2)
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  pages.forEach((pageLines, i) => {
    const contentId = 5 + i * 2
    objects[4 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`
    const text = ['BT /F1 11 Tf 56 740 Td 14 TL',
      ...(i === 0 && title ? [`/F1 16 Tf (${esc(title)}) Tj T* /F1 11 Tf T*`] : []),
      ...pageLines.map(line => `(${esc(line)}) Tj T*`), 'ET'].join('\n')
    objects[contentId] = `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`
  })
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = Buffer.byteLength(pdf)
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`
  }
  const xref = Buffer.byteLength(pdf)
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`
  for (let id = 1; id < objects.length; id++) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return Buffer.from(pdf, 'latin1')
}

export const createFile: Tool = {
  schema: schema('create_file',
    'Create a file of any type anywhere: .txt/.md/.csv/.json/.html/.svg/.py/.js/... as text, .xlsx from CSV rows in content, .pdf from text content. Path may use downloads:/desktop:/documents: prefixes, e.g. downloads:report.pdf.',
    { path: P, content: P, title: P }, ['path', 'content']),
  kind: 'write',
  paths: (i, w) => [resolveAny(str(i, 'path'), w)],
  async run(i, ctx) {
    const file = resolveAny(str(i, 'path'), ctx.workspace)
    const content = str(i, 'content')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const ext = path.extname(file).toLowerCase()
    if (ext === '.xlsx') {
      const rows = content.split('\n').filter(l => l.length).map(l => l.split(',').map(c => c.trim()))
      fs.writeFileSync(file, makeXlsx(rows))
    } else if (ext === '.pdf') {
      fs.writeFileSync(file, makePdf(str(i, 'title', false), content))
    } else {
      fs.writeFileSync(file, content, 'utf8')
    }
    return { text: `Created ${file} (${fs.statSync(file).size} bytes)` }
  },
}

export const downloadFile: Tool = {
  schema: schema('download_file', 'Download a URL to a file (downloads: prefix puts it in Downloads).',
    { url: P, path: P }, ['url', 'path']),
  kind: 'write',
  paths: (i, w) => [resolveAny(str(i, 'path'), w)],
  async run(i, ctx) {
    const url = str(i, 'url')
    const file = resolveAny(str(i, 'path'), ctx.workspace)
    const res = await fetch(url, { signal: ctx.signal })
    if (!res.ok) return { text: `Download failed: HTTP ${res.status}`, isError: true }
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()))
    return { text: `Downloaded ${url} -> ${file} (${fs.statSync(file).size} bytes)` }
  },
}

export const httpRequest: Tool = {
  schema: schema('http_request', 'Make an HTTP request (API testing): method, url, headers JSON, body. Returns status + body.',
    { method: P, url: P, headers: P, body: P }, ['url']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const res = await fetch(str(i, 'url'), {
      method: str(i, 'method', false) || 'GET',
      headers: str(i, 'headers', false) ? JSON.parse(str(i, 'headers')) as Record<string, string> : undefined,
      body: str(i, 'body', false) || undefined,
      signal: ctx.signal,
    })
    const text = (await res.text()).slice(0, 20_000)
    return { text: `HTTP ${res.status}\n${text}`, isError: res.status >= 400 }
  },
}

// ── developer tools ──────────────────────────────────────────────────────────

export const scaffoldProject: Tool = {
  schema: schema('scaffold_project',
    'Create a new project skeleton: node, typescript, python, rust, go, csharp, electron, react-vite. Creates folder with starter files, README and .gitignore.',
    { kind: { type: 'string', enum: ['node', 'typescript', 'python', 'rust', 'go', 'csharp', 'electron', 'react-vite'] }, name: P, path: P },
    ['kind', 'name']),
  kind: 'write',
  paths: (i, w) => [resolveAny(str(i, 'path', false) || str(i, 'name'), w)],
  async run(i, ctx) {
    const kind = str(i, 'kind')
    const name = str(i, 'name')
    const dir = resolveAny(str(i, 'path', false) || name, ctx.workspace)
    const files: Record<string, Record<string, string>> = {
      node: { 'package.json': JSON.stringify({ name, version: '1.0.0', main: 'index.js', scripts: { start: 'node index.js', test: 'node --test' } }, null, 2), 'index.js': `console.log('Hello from ${name}')\n` },
      typescript: { 'package.json': JSON.stringify({ name, version: '1.0.0', scripts: { build: 'tsc', start: 'node dist/index.js' }, devDependencies: { typescript: '^5.9.0', '@types/node': '^24.0.0' } }, null, 2), 'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'commonjs', outDir: 'dist', strict: true } }, null, 2), 'src/index.ts': `console.log('Hello from ${name}')\n` },
      python: { 'main.py': `def main():\n    print("Hello from ${name}")\n\n\nif __name__ == "__main__":\n    main()\n`, 'requirements.txt': '', 'test_main.py': 'def test_smoke():\n    assert True\n' },
      rust: { 'Cargo.toml': `[package]\nname = "${name.replace(/[^a-z0-9_-]/gi, '_')}"\nversion = "0.1.0"\nedition = "2021"\n`, 'src/main.rs': `fn main() {\n    println!("Hello from ${name}");\n}\n` },
      go: { 'go.mod': `module ${name}\n\ngo 1.23\n`, 'main.go': `package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Hello from ${name}")\n}\n` },
      csharp: { [`${name}.csproj`]: '<Project Sdk="Microsoft.NET.Sdk">\n  <PropertyGroup>\n    <OutputType>Exe</OutputType>\n    <TargetFramework>net9.0</TargetFramework>\n  </PropertyGroup>\n</Project>\n', 'Program.cs': `Console.WriteLine("Hello from ${name}");\n` },
      electron: { 'package.json': JSON.stringify({ name, version: '1.0.0', main: 'main.js', scripts: { start: 'electron .', dist: 'electron-builder --win' }, devDependencies: { electron: '^44.0.0', 'electron-builder': '^26.0.0' } }, null, 2), 'main.js': "const { app, BrowserWindow } = require('electron')\napp.whenReady().then(() => { const win = new BrowserWindow({ width: 1100, height: 750 }); win.loadFile('index.html') })\n", 'index.html': `<!doctype html><title>${name}</title><h1>${name}</h1>\n` },
      'react-vite': { 'package.json': JSON.stringify({ name, version: '1.0.0', type: 'module', scripts: { dev: 'vite', build: 'vite build' }, dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0' }, devDependencies: { vite: '^8.0.0', '@vitejs/plugin-react': '^5.0.0' } }, null, 2), 'index.html': `<div id="root"></div><script type="module" src="/src/main.jsx"></script>\n`, 'src/main.jsx': "import { createRoot } from 'react-dom/client'\ncreateRoot(document.getElementById('root')).render(<h1>Hello</h1>)\n", 'vite.config.js': "import { defineConfig } from 'vite'\nimport react from '@vitejs/plugin-react'\nexport default defineConfig({ plugins: [react()] })\n" },
    }
    const chosen = files[kind]
    if (!chosen) return { text: `Unknown kind ${kind}`, isError: true }
    for (const [rel, content] of Object.entries(chosen)) {
      const file = path.join(dir, rel)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, content)
    }
    fs.writeFileSync(path.join(dir, 'README.md'), `# ${name}\n\nCreated with Wicked Abyss (${kind}).\n`)
    fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\ndist/\ntarget/\n__pycache__/\n.env\n')
    return { text: `Scaffolded ${kind} project at ${dir}: ${Object.keys(chosen).join(', ')}, README.md, .gitignore` }
  },
}

export const devCheck: Tool = {
  schema: schema('dev_check', 'Run the project lint/format-check/tests that exist (npm scripts, cargo, go vet/test, pytest, dotnet test). action: lint|format|test|all.',
    { action: { type: 'string', enum: ['lint', 'format', 'test', 'all'] } }, ['action']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const action = str(i, 'action')
    const jobs: [string, string[]][] = []
    if (fs.existsSync(path.join(ctx.workspace, 'package.json'))) {
      try {
        const pkg = JSON.parse(fs.readFileSync(path.join(ctx.workspace, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }
        for (const name of ['lint', 'format', 'test']) {
          if ((action === 'all' || action === name) && pkg.scripts?.[name]) jobs.push(['npm', ['run', name]])
        }
        if ((action === 'all' || action === 'test') && !pkg.scripts?.test && fs.existsSync(path.join(ctx.workspace, 'tsconfig.json'))) {
          jobs.push(['npx', ['tsc', '--noEmit']])
        }
      } catch { /* ignore */ }
    }
    if (fs.existsSync(path.join(ctx.workspace, 'Cargo.toml'))) {
      if (action !== 'format') jobs.push(['cargo', ['test']])
      if (action === 'all' || action === 'lint') jobs.push(['cargo', ['clippy']])
    }
    if (fs.existsSync(path.join(ctx.workspace, 'go.mod'))) {
      jobs.push(['go', ['vet', './...']], ['go', ['test', './...']])
    }
    if (fs.existsSync(path.join(ctx.workspace, 'pyproject.toml')) || fs.existsSync(path.join(ctx.workspace, 'requirements.txt'))) {
      if (action !== 'format') jobs.push(['python', ['-m', 'pytest', '-q']])
    }
    if (!jobs.length) return { text: 'No lint/format/test setup detected.', isError: true }
    const results: string[] = []
    let failed = false
    for (const [cmd, args] of jobs) {
      const result = await run(cmd, args, ctx.workspace, ctx)
      results.push(`$ ${cmd} ${args.join(' ')}\n${result.text}`)
      if (result.isError) failed = true
    }
    return { text: results.join('\n\n'), isError: failed }
  },
}

export const installDeps: Tool = {
  schema: schema('install_deps', 'Install dependencies for the detected stack, or specific packages when given (npm/pip/cargo/go).',
    { packages: { type: 'array', items: P } }),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const packages = Array.isArray(i.packages) ? i.packages.map(String) : []
    if (fs.existsSync(path.join(ctx.workspace, 'package.json'))) {
      return run('npm', packages.length ? ['install', ...packages] : ['install'], ctx.workspace, ctx)
    }
    if (fs.existsSync(path.join(ctx.workspace, 'requirements.txt')) || fs.existsSync(path.join(ctx.workspace, 'pyproject.toml'))) {
      return run('python', ['-m', 'pip', 'install', ...(packages.length ? packages : ['-r', 'requirements.txt'])], ctx.workspace, ctx)
    }
    if (fs.existsSync(path.join(ctx.workspace, 'Cargo.toml')) && packages.length) {
      return run('cargo', ['add', ...packages], ctx.workspace, ctx)
    }
    if (fs.existsSync(path.join(ctx.workspace, 'go.mod'))) {
      return run('go', packages.length ? ['get', ...packages] : ['mod', 'tidy'], ctx.workspace, ctx)
    }
    return { text: 'No known stack to install for.', isError: true }
  },
}

export const portCheck: Tool = {
  schema: schema('port_check', 'Check whether a localhost port is listening and by what (best effort).', { port: { type: 'number' } }, ['port']),
  kind: 'read',
  paths: () => [],
  async run(i, ctx) {
    const port = Math.round(Number(i.port) || 0)
    if (process.platform === 'win32') {
      return run('powershell.exe', ['-NoProfile', '-Command',
        `Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object LocalAddress,LocalPort,OwningProcess | Format-Table -AutoSize | Out-String`],
        ctx.workspace, ctx, 60_000)
    }
    return run('ss', ['-tlnp'], ctx.workspace, ctx, 60_000)
  },
}

export const FILE_TOOLS: Tool[] = [
  imageView, documentRead, fileInfo, fileDiff,
  createFile, downloadFile, httpRequest,
  scaffoldProject, devCheck, installDeps, portCheck,
]
