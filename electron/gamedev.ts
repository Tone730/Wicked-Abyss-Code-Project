import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { tr } from './i18n'
import { resolveAny } from './files'
import type { Tool, ToolContext, ToolResult } from './tools'

/**
 * Game-development connectors: Blender (headless Python + render), Roblox
 * Studio (Rojo project + .rbxmx place generation, Luau), FiveM resources,
 * Unity/Godot/Unreal detection + headless build, binary/modding tools
 * (PE info, strings, hex patch with backup) and expanded passive OSINT
 * (DNS, RDAP whois, certificate transparency, IP geo, username presence).
 */

function str(input: Record<string, unknown>, key: string, required = true): string {
  const value = input[key]
  if (typeof value === 'string' && (value.length > 0 || !required)) return value
  if (!required && (value === undefined || value === null)) return ''
  throw new Error(tr(`Falta el parámetro "${key}" (texto).`, `Missing the "${key}" parameter (text).`))
}

function schema(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { name, description, input_schema: { type: 'object', properties, required } }
}
const P = { type: 'string' }

function run(cmd: string, args: string[], cwd: string, ctx?: ToolContext, timeoutMs = 900_000): Promise<ToolResult> {
  return new Promise(resolve => {
    const child = spawn(cmd, args, { cwd, shell: false, windowsHide: true })
    let out = ''
    const timer = setTimeout(() => child.kill(), timeoutMs)
    child.stdout.on('data', d => { out += d; ctx?.onOutput(String(d)) })
    child.stderr.on('data', d => { out += d; ctx?.onOutput(String(d)) })
    child.on('error', err => {
      clearTimeout(timer)
      resolve({
        text: /ENOENT/.test(err.message)
          ? `${cmd} is not installed or not on PATH. Install it, then retry.`
          : `${cmd}: ${err.message}`,
        isError: true,
      })
    })
    child.on('close', code => {
      clearTimeout(timer)
      const text = out.trim().slice(-24_000) || `(exit ${code})`
      resolve({ text: code === 0 ? text : `${text}\n[exit ${code}]`, isError: code !== 0 })
    })
  })
}

function writeFiles(dir: string, files: Record<string, string>): string[] {
  const written: string[] = []
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(dir, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content)
    written.push(rel)
  }
  return written
}

// ── Blender ──────────────────────────────────────────────────────────────────

export const blenderScript: Tool = {
  schema: schema('blender_script',
    'Run a Blender Python (bpy) script headless: create/modify scenes, models, materials, animation. Saves .blend when save_path given; renders PNG when render_path given.',
    { script: P, blend_path: P, save_path: P, render_path: P }, ['script']),
  kind: 'exec',
  paths: (i, w) => [str(i, 'save_path', false), str(i, 'render_path', false)].filter(Boolean).map(p => resolveAny(p, w)),
  async run(i, ctx) {
    const scriptFile = path.join(ctx.workspace, '.abyss-blender-script.py')
    let script = str(i, 'script')
    const save = str(i, 'save_path', false)
    const render = str(i, 'render_path', false)
    if (render) {
      script += `\nimport bpy\nbpy.context.scene.render.filepath = r"${resolveAny(render, ctx.workspace)}"\nbpy.ops.render.render(write_still=True)\n`
    }
    if (save) {
      script += `\nimport bpy\nbpy.ops.wm.save_as_mainfile(filepath=r"${resolveAny(save, ctx.workspace)}")\n`
    }
    fs.writeFileSync(scriptFile, script)
    const args = ['--background']
    const blend = str(i, 'blend_path', false)
    if (blend) args.push(resolveAny(blend, ctx.workspace))
    args.push('--python', scriptFile)
    const result = await run('blender', args, ctx.workspace, ctx)
    return { text: `${result.text}${save ? `\nSaved ${save}` : ''}${render ? `\nRendered ${render} (view it with image_view)` : ''}`, isError: result.isError }
  },
}

export const blenderScene: Tool = {
  schema: schema('blender_scene',
    'Create a Blender scene from a JSON spec: objects [{type: cube|sphere|cylinder|cone|torus|plane|monkey, location:[x,y,z], scale:[x,y,z], color:[r,g,b], name}], plus camera/light defaults. Saves .blend and renders PNG.',
    { spec: P, save_path: P, render_path: P }, ['spec', 'save_path']),
  kind: 'exec',
  paths: (i, w) => [resolveAny(str(i, 'save_path'), w)],
  async run(i, ctx) {
    let objects: Record<string, unknown>[]
    try {
      const parsed = JSON.parse(str(i, 'spec')) as { objects?: Record<string, unknown>[] }
      objects = parsed.objects ?? []
    } catch {
      return { text: 'spec must be JSON like {"objects":[...]}', isError: true }
    }
    const adders: Record<string, string> = {
      cube: 'primitive_cube_add', sphere: 'primitive_uv_sphere_add', cylinder: 'primitive_cylinder_add',
      cone: 'primitive_cone_add', torus: 'primitive_torus_add', plane: 'primitive_plane_add',
      monkey: 'primitive_monkey_add',
    }
    const lines = [
      'import bpy, math',
      'bpy.ops.object.select_all(action="SELECT")',
      'bpy.ops.object.delete()',
    ]
    for (const obj of objects) {
      const adder = adders[String(obj.type ?? 'cube')] ?? 'primitive_cube_add'
      const loc = Array.isArray(obj.location) ? obj.location : [0, 0, 0]
      lines.push(`bpy.ops.mesh.${adder}(location=(${loc.join(',')}))`)
      lines.push('ob = bpy.context.active_object')
      if (obj.name) lines.push(`ob.name = ${JSON.stringify(String(obj.name))}`)
      if (Array.isArray(obj.scale)) lines.push(`ob.scale = (${obj.scale.join(',')})`)
      if (Array.isArray(obj.rotation)) lines.push(`ob.rotation_euler = (${(obj.rotation as number[]).map(r => `math.radians(${r})`).join(',')})`)
      if (Array.isArray(obj.color)) {
        const [r, g, b] = obj.color as number[]
        lines.push('mat = bpy.data.materials.new(name="Mat")', 'mat.use_nodes = True',
          `mat.node_tree.nodes["Principled BSDF"].inputs[0].default_value = (${r},${g},${b},1)`,
          'ob.data.materials.append(mat)')
      }
    }
    lines.push(
      'bpy.ops.object.camera_add(location=(7,-7,5), rotation=(math.radians(65),0,math.radians(45)))',
      'bpy.context.scene.camera = bpy.context.active_object',
      'bpy.ops.object.light_add(type="SUN", location=(5,-5,10))',
      'bpy.context.scene.render.engine = "BLENDER_EEVEE_NEXT"',
    )
    return blenderScript.run(
      { script: lines.join('\n'), save_path: str(i, 'save_path'), render_path: str(i, 'render_path', false) },
      ctx,
    )
  },
}

// ── Roblox Studio ────────────────────────────────────────────────────────────

export const robloxProject: Tool = {
  schema: schema('roblox_project',
    'Scaffold a Roblox Studio project (Rojo layout): default.project.json, ServerScriptService/Client/StarterPlayerScripts/ReplicatedStorage Luau files. Open with Rojo in Studio, or generate a place with roblox_place.',
    { name: P, path: P }, ['name']),
  kind: 'write',
  paths: (i, w) => [resolveAny(str(i, 'path', false) || str(i, 'name'), w)],
  async run(i, ctx) {
    const name = str(i, 'name')
    const dir = resolveAny(str(i, 'path', false) || name, ctx.workspace)
    const written = writeFiles(dir, {
      'default.project.json': JSON.stringify({
        name,
        tree: {
          $className: 'DataModel',
          ServerScriptService: { $path: 'src/server' },
          StarterPlayer: { StarterPlayerScripts: { $path: 'src/client' } },
          ReplicatedStorage: { $path: 'src/shared' },
          Workspace: { $properties: { FilteringEnabled: true } },
        },
      }, null, 2),
      'src/server/init.server.luau': `-- ${name} server\nprint("${name} server started")\n\nlocal Players = game:GetService("Players")\nPlayers.PlayerAdded:Connect(function(player)\n\tprint(player.Name .. " joined")\nend)\n`,
      'src/client/init.client.luau': `-- ${name} client\nlocal Players = game:GetService("Players")\nlocal player = Players.LocalPlayer\nprint("Hello, " .. player.Name)\n`,
      'src/shared/Config.luau': 'return {\n\tGameName = "' + name + '",\n\tVersion = "1.0.0",\n}\n',
      'README.md': `# ${name} (Roblox)\n\n1. Install Rojo (rojo.space) and the Rojo Studio plugin.\n2. \`rojo serve\` here, connect from Studio.\n3. Edit Luau in src/server, src/client, src/shared.\n`,
    })
    return { text: `Roblox project at ${dir}: ${written.join(', ')}` }
  },
}

export const robloxPlace: Tool = {
  schema: schema('roblox_place',
    'Generate a Roblox place file (.rbxmx) Studio can open directly: baseplate + parts + scripts from a JSON spec {parts:[{name,position:[x,y,z],size:[x,y,z],color:[r,g,b],anchored}], server_script, client_script}.',
    { spec: P, path: P }, ['path']),
  kind: 'write',
  paths: (i, w) => [resolveAny(str(i, 'path'), w)],
  async run(i, ctx) {
    const file = resolveAny(str(i, 'path'), ctx.workspace)
    let spec: { parts?: Record<string, unknown>[]; server_script?: string; client_script?: string } = {}
    try { spec = JSON.parse(str(i, 'spec', false) || '{}') } catch { return { text: 'spec must be JSON', isError: true } }
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const part = (p: Record<string, unknown>, ref: number) => {
      const pos = (p.position as number[] | undefined) ?? [0, 5, 0]
      const size = (p.size as number[] | undefined) ?? [4, 1, 4]
      const color = (p.color as number[] | undefined) ?? [0.6, 0.6, 0.6]
      return `<Item class="Part" referent="${ref}"><Properties>
<string name="Name">${esc(String(p.name ?? 'Part'))}</string>
<bool name="Anchored">${p.anchored === false ? 'false' : 'true'}</bool>
<Color3 name="Color"><R>${color[0]}</R><G>${color[1]}</G><B>${color[2]}</B></Color3>
<Vector3 name="size"><X>${size[0]}</X><Y>${size[1]}</Y><Z>${size[2]}</Z></Vector3>
<CoordinateFrame name="CFrame"><X>${pos[0]}</X><Y>${pos[1]}</Y><Z>${pos[2]}</Z><R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22></CoordinateFrame>
</Properties></Item>`
    }
    const parts = [
      part({ name: 'Baseplate', position: [0, -1, 0], size: [128, 2, 128], color: [0.35, 0.55, 0.35] }, 10),
      ...(spec.parts ?? []).map((p, idx) => part(p, 11 + idx)),
    ].join('\n')
    const script = (className: string, name: string, source: string, ref: number) =>
      `<Item class="${className}" referent="${ref}"><Properties><string name="Name">${name}</string><ProtectedString name="Source"><![CDATA[${source}]]></ProtectedString></Properties></Item>`
    const xml = `<roblox version="4">
<Item class="Workspace" referent="0"><Properties><string name="Name">Workspace</string></Properties>
${parts}
</Item>
<Item class="ServerScriptService" referent="1"><Properties><string name="Name">ServerScriptService</string></Properties>
${script('Script', 'Main', spec.server_script ?? 'print("Wicked Abyss place loaded")', 20)}
</Item>
<Item class="StarterPlayer" referent="2"><Properties><string name="Name">StarterPlayer</string></Properties>
<Item class="StarterPlayerScripts" referent="3"><Properties><string name="Name">StarterPlayerScripts</string></Properties>
${script('LocalScript', 'Client', spec.client_script ?? 'print("Hello from client")', 21)}
</Item></Item>
<Item class="Lighting" referent="4"><Properties><string name="Name">Lighting</string></Properties></Item>
</roblox>`
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, xml)
    return { text: `Roblox place written: ${file} (open it in Roblox Studio)` }
  },
}

// ── FiveM ────────────────────────────────────────────────────────────────────

export const fivemResource: Tool = {
  schema: schema('fivem_resource',
    'Scaffold a FiveM resource: fxmanifest.lua, client.lua, server.lua, config.lua, html UI optional. framework: standalone|esx|qbcore.',
    { name: P, path: P, framework: { type: 'string', enum: ['standalone', 'esx', 'qbcore'] }, ui: { type: 'boolean' } },
    ['name']),
  kind: 'write',
  paths: (i, w) => [resolveAny(str(i, 'path', false) || str(i, 'name'), w)],
  async run(i, ctx) {
    const name = str(i, 'name')
    const framework = str(i, 'framework', false) || 'standalone'
    const dir = resolveAny(str(i, 'path', false) || name, ctx.workspace)
    const frameworkLine = framework === 'esx'
      ? "ESX = exports['es_extended']:getSharedObject()"
      : framework === 'qbcore'
        ? "QBCore = exports['qb-core']:GetCoreObject()"
        : '-- standalone'
    const files: Record<string, string> = {
      'fxmanifest.lua': `fx_version 'cerulean'\ngame 'gta5'\nauthor 'Wicked Abyss'\ndescription '${name}'\nversion '1.0.0'\n\nshared_script 'config.lua'\nclient_script 'client.lua'\nserver_script 'server.lua'\n${i.ui ? "\nui_page 'html/index.html'\nfiles { 'html/index.html', 'html/app.js', 'html/style.css' }\n" : ''}`,
      'config.lua': `Config = {}\nConfig.Debug = true\n`,
      'client.lua': `${frameworkLine}\n\nRegisterCommand('${name.replace(/[^a-z0-9_]/gi, '_')}', function()\n    print('${name} client works')\nend, false)\n`,
      'server.lua': `${frameworkLine}\n\nRegisterNetEvent('${name}:server:ping', function()\n    local src = source\n    print(('[${name}] ping from %s'):format(src))\nend)\n`,
      'README.md': `# ${name} (FiveM ${framework})\n\nPut this folder in your server resources, add \`ensure ${name}\` to server.cfg, restart.\n`,
    }
    if (i.ui) {
      files['html/index.html'] = `<!doctype html><html><head><link rel="stylesheet" href="style.css"></head><body><div id="app" hidden><h1>${name}</h1></div><script src="app.js"></script></body></html>\n`
      files['html/app.js'] = "window.addEventListener('message', e => { document.getElementById('app').hidden = !e.data.open })\n"
      files['html/style.css'] = 'body{font-family:sans-serif;color:#fff}#app{background:rgba(0,0,0,.7);padding:24px;border-radius:12px}\n'
    }
    const written = writeFiles(dir, files)
    return { text: `FiveM resource at ${dir}: ${written.join(', ')} — add "ensure ${name}" to server.cfg` }
  },
}

// ── Unity / Godot / Unreal ───────────────────────────────────────────────────

export const gameEngine: Tool = {
  schema: schema('game_engine',
    'Detect a Unity/Godot/Unreal project in the workspace and build it headless (Unity batchmode, Godot --export-release, Unreal Build.bat), or report the engine + version.',
    { action: { type: 'string', enum: ['detect', 'build'] }, target: P }, ['action']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const ws = ctx.workspace
    const isUnity = fs.existsSync(path.join(ws, 'ProjectSettings', 'ProjectVersion.txt'))
    const isGodot = fs.existsSync(path.join(ws, 'project.godot'))
    const uproject = fs.readdirSync(ws).find(f => f.endsWith('.uproject'))
    if (str(i, 'action') === 'detect') {
      const found = [
        isUnity && `Unity (${fs.readFileSync(path.join(ws, 'ProjectSettings', 'ProjectVersion.txt'), 'utf8').trim()})`,
        isGodot && 'Godot',
        uproject && `Unreal (${uproject})`,
      ].filter(Boolean)
      return { text: found.length ? found.join('\n') : 'No Unity/Godot/Unreal project in workspace.' }
    }
    if (isGodot) {
      const target = str(i, 'target', false) || 'Windows Desktop'
      return run('godot', ['--headless', '--export-release', target, path.join(ws, 'build', 'game.exe')], ws, ctx)
    }
    if (isUnity) {
      const target = str(i, 'target', false) || 'Win64'
      return run('Unity', ['-batchmode', '-quit', '-projectPath', ws, '-buildTarget', target,
        '-executeMethod', 'BuildScript.Build', '-logFile', '-'], ws, ctx)
    }
    if (uproject) {
      return run('UnrealBuildTool', [path.basename(uproject, '.uproject'), 'Win64', 'Development',
        `-Project=${path.join(ws, uproject)}`], ws, ctx)
    }
    return { text: 'No engine project detected to build.', isError: true }
  },
}

// ── binary / modding tools ───────────────────────────────────────────────────

export const binaryInfo: Tool = {
  schema: schema('binary_info', 'Inspect a binary: format (PE/ELF/Mach-O), architecture, sections, imports hint, size, entropy.', { path: P }, ['path']),
  kind: 'read',
  paths: (i, w) => [resolveAny(str(i, 'path'), w)],
  async run(i, ctx) {
    const file = resolveAny(str(i, 'path'), ctx.workspace)
    const buffer = fs.readFileSync(file)
    const lines = [`${file}`, `${buffer.length} bytes`]
    const counts = new Array(256).fill(0) as number[]
    for (const byte of buffer) counts[byte] = (counts[byte] ?? 0) + 1
    const entropy = -counts.filter(c => c > 0)
      .reduce((sum, c) => { const p = c / buffer.length; return sum + p * Math.log2(p) }, 0)
    lines.push(`entropy ${entropy.toFixed(2)} bits/byte${entropy > 7.2 ? ' (packed/encrypted?)' : ''}`)
    if (buffer[0] === 0x4d && buffer[1] === 0x5a) {
      const peOffset = buffer.readUInt32LE(0x3c)
      const machine = buffer.readUInt16LE(peOffset + 4)
      const sections = buffer.readUInt16LE(peOffset + 6)
      lines.push(`PE executable, machine ${machine === 0x8664 ? 'x64' : machine === 0x14c ? 'x86' : `0x${machine.toString(16)}`}, ${sections} sections`)
      let offset = peOffset + 24 + buffer.readUInt16LE(peOffset + 20)
      for (let s = 0; s < sections && offset + 40 <= buffer.length; s++, offset += 40) {
        const name = buffer.subarray(offset, offset + 8).toString('ascii').replace(/\0.*$/, '')
        const size = buffer.readUInt32LE(offset + 16)
        lines.push(`  ${name} ${size} bytes`)
      }
    } else if (buffer.subarray(0, 4).toString('latin1') === '\x7fELF') {
      lines.push(`ELF, ${buffer[4] === 2 ? '64-bit' : '32-bit'}, ${buffer[5] === 1 ? 'little-endian' : 'big-endian'}`)
    } else if ([0xfeedface, 0xfeedfacf, 0xcafebabe].includes(buffer.readUInt32BE(0))) {
      lines.push('Mach-O')
    } else {
      lines.push('unknown format')
    }
    return { text: lines.join('\n') }
  },
}

export const stringsExtract: Tool = {
  schema: schema('strings_extract', 'Extract printable strings from a binary (min length, optional filter).', { path: P, min: { type: 'number' }, filter: P }, ['path']),
  kind: 'read',
  paths: (i, w) => [resolveAny(str(i, 'path'), w)],
  async run(i, ctx) {
    const file = resolveAny(str(i, 'path'), ctx.workspace)
    const min = Math.max(3, Number(i.min) || 5)
    const filter = str(i, 'filter', false).toLowerCase()
    const buffer = fs.readFileSync(file)
    const found: string[] = []
    let current = ''
    for (const byte of buffer) {
      if (byte >= 0x20 && byte < 0x7f) current += String.fromCharCode(byte)
      else {
        if (current.length >= min && (!filter || current.toLowerCase().includes(filter))) found.push(current)
        current = ''
      }
    }
    if (current.length >= min) found.push(current)
    return { text: `${found.length} strings\n${found.slice(0, 400).join('\n')}` }
  },
}

export const hexPatch: Tool = {
  schema: schema('hex_patch', 'Patch bytes at an offset in a binary (hex string), keeping a .bak backup. For modding your own programs/games.',
    { path: P, offset: { type: 'number' }, hex: P }, ['path', 'offset', 'hex']),
  kind: 'write',
  paths: (i, w) => [resolveAny(str(i, 'path'), w)],
  async run(i, ctx) {
    const file = resolveAny(str(i, 'path'), ctx.workspace)
    const offset = Math.round(Number(i.offset) || 0)
    const bytes = Buffer.from(str(i, 'hex').replace(/[^0-9a-f]/gi, ''), 'hex')
    if (!bytes.length) return { text: 'hex must contain bytes like "90 90 C3"', isError: true }
    const buffer = fs.readFileSync(file)
    if (offset < 0 || offset + bytes.length > buffer.length) {
      return { text: `Offset ${offset} out of range (file ${buffer.length} bytes)`, isError: true }
    }
    fs.copyFileSync(file, `${file}.bak`)
    const before = buffer.subarray(offset, offset + bytes.length).toString('hex')
    bytes.copy(buffer, offset)
    fs.writeFileSync(file, buffer)
    return { text: `Patched ${file} at ${offset}: ${before} -> ${bytes.toString('hex')} (backup ${file}.bak)` }
  },
}

// ── expanded passive OSINT ───────────────────────────────────────────────────

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(url, { signal, headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export const osintDns: Tool = {
  schema: schema('osint_dns', 'DNS records for a domain (A/AAAA/MX/TXT/NS/CNAME) via DNS-over-HTTPS.', { domain: P }, ['domain']),
  kind: 'read',
  paths: () => [],
  async run(i, ctx) {
    const domain = str(i, 'domain')
    const lines: string[] = []
    for (const type of ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME']) {
      try {
        const data = await getJson(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${type}`, ctx.signal) as { Answer?: { data: string }[] }
        const answers = (data.Answer ?? []).map(a => a.data)
        if (answers.length) lines.push(`${type}: ${answers.join(' | ')}`)
      } catch { /* skip */ }
    }
    return { text: lines.join('\n') || `No DNS records for ${domain}` }
  },
}

export const osintWhois: Tool = {
  schema: schema('osint_whois', 'RDAP whois for a domain or IP: registrar, dates, status, nameservers.', { query: P }, ['query']),
  kind: 'read',
  paths: () => [],
  async run(i, ctx) {
    const query = str(i, 'query')
    const isIp = /^[\d.]+$/.test(query) || query.includes(':')
    const data = await getJson(`https://rdap.org/${isIp ? 'ip' : 'domain'}/${encodeURIComponent(query)}`, ctx.signal) as Record<string, unknown>
    const events = (data.events as { eventAction: string; eventDate: string }[] | undefined) ?? []
    const nameservers = (data.nameservers as { ldhName: string }[] | undefined) ?? []
    return {
      text: [
        `handle: ${String(data.handle ?? query)}`,
        `status: ${((data.status as string[]) ?? []).join(', ')}`,
        ...events.map(e => `${e.eventAction}: ${e.eventDate}`),
        nameservers.length ? `nameservers: ${nameservers.map(n => n.ldhName).join(', ')}` : '',
      ].filter(Boolean).join('\n'),
    }
  },
}

export const osintCerts: Tool = {
  schema: schema('osint_certs', 'Certificate transparency (crt.sh): subdomains seen in TLS certificates for a domain.', { domain: P }, ['domain']),
  kind: 'read',
  paths: () => [],
  async run(i, ctx) {
    const domain = str(i, 'domain')
    const data = await getJson(`https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json`, ctx.signal) as { name_value: string }[]
    const names = [...new Set(data.flatMap(c => c.name_value.split('\n')))].sort()
    return { text: `${names.length} names\n${names.slice(0, 200).join('\n')}` }
  },
}

export const osintIp: Tool = {
  schema: schema('osint_ip', 'IP geolocation + ASN/ISP lookup.', { ip: P }, ['ip']),
  kind: 'read',
  paths: () => [],
  async run(i, ctx) {
    const data = await getJson(`http://ip-api.com/json/${encodeURIComponent(str(i, 'ip'))}`, ctx.signal) as Record<string, unknown>
    return {
      text: ['country', 'regionName', 'city', 'isp', 'org', 'as', 'timezone', 'lat', 'lon']
        .map(k => `${k}: ${String(data[k] ?? '')}`).join('\n'),
    }
  },
}

export const osintUsername: Tool = {
  schema: schema('osint_username', 'Check where a username exists across public sites (GitHub, GitLab, Reddit, Twitch, Steam, Keybase, Hacker News, npm, PyPI, Docker Hub).', { username: P }, ['username']),
  kind: 'read',
  paths: () => [],
  async run(i, ctx) {
    const username = encodeURIComponent(str(i, 'username'))
    const sites: [string, string][] = [
      ['GitHub', `https://github.com/${username}`],
      ['GitLab', `https://gitlab.com/${username}`],
      ['Reddit', `https://www.reddit.com/user/${username}/about.json`],
      ['Twitch', `https://www.twitch.tv/${username}`],
      ['Steam', `https://steamcommunity.com/id/${username}`],
      ['Keybase', `https://keybase.io/${username}`],
      ['Hacker News', `https://news.ycombinator.com/user?id=${username}`],
      ['npm', `https://www.npmjs.com/~${username}`],
      ['PyPI', `https://pypi.org/user/${username}/`],
      ['Docker Hub', `https://hub.docker.com/u/${username}`],
    ]
    const results = await Promise.all(sites.map(async ([name, url]) => {
      try {
        const res = await fetch(url, { method: 'GET', redirect: 'manual', signal: ctx.signal })
        return `${name}: ${res.status === 200 ? `FOUND ${url}` : `not found (${res.status})`}`
      } catch {
        return `${name}: check failed`
      }
    }))
    return { text: results.join('\n') }
  },
}

export const GAMEDEV_TOOLS: Tool[] = [
  blenderScript, blenderScene, robloxProject, robloxPlace, fivemResource, gameEngine,
  binaryInfo, stringsExtract, hexPatch,
  osintDns, osintWhois, osintCerts, osintIp, osintUsername,
]
