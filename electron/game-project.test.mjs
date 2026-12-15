import assert from 'node:assert/strict'
import test from 'node:test'
import { auditFiveMNui, auditRobloxScripts, detectFiveMFrameworks, inspectGameProjectManifest } from '../shared/game-project.ts'

test('parses Roblox Rojo mappings and validates the DataModel root', () => {
  const result = inspectGameProjectManifest('auto', {
    rojo: JSON.stringify({
      tree: {
        $className: 'DataModel',
        ReplicatedStorage: { Shared: { $path: 'src/shared' } },
        ServerScriptService: { Server: { $path: 'src/server' } },
      },
    }),
  })
  assert.equal(result.engine, 'roblox')
  assert.deepEqual(result.references.sort(), ['src/server', 'src/shared'])
  assert.deepEqual(result.issues, [])
})

test('reports invalid Rojo JSON and missing source mappings', () => {
  const malformed = inspectGameProjectManifest('roblox', { rojo: '{not json' })
  assert.ok(malformed.issues.some(issue => issue.includes('Invalid Rojo JSON')))
  const empty = inspectGameProjectManifest('roblox', { rojo: JSON.stringify({ tree: { $className: 'DataModel' } }) })
  assert.ok(empty.issues.some(issue => issue.includes('no $path source mappings')))
})

test('auto-detects FiveM and collects script, NUI, file, and data-file references', () => {
  const result = inspectGameProjectManifest('auto', {
    cfx: "fx_version 'cerulean'\ngame 'gta5'\nclient_script 'client.lua'\nserver_scripts { 'server.lua', 'server/*.lua' }\nui_page 'html/index.html'\nfiles { 'html/index.html', 'html/*.css' }\ndata_file 'HANDLING_FILE' 'data/handling.meta'\n",
  })
  assert.equal(result.engine, 'fivem')
  for (const reference of ['client.lua', 'server.lua', 'server/*.lua', 'html/index.html', 'html/*.css', 'data/handling.meta']) {
    assert.ok(result.references.includes(reference), `includes ${reference}`)
  }
  assert.deepEqual(result.issues, [])
})

test('auto-detects RedM and reports a mismatched GTA V target', () => {
  const redm = inspectGameProjectManifest('auto', {
    cfx: "fx_version 'cerulean'\ngame 'rdr3'\nclient_script 'client.lua'\n",
  })
  assert.equal(redm.engine, 'redm')
  assert.deepEqual(redm.issues, [])
  const mismatch = inspectGameProjectManifest('redm', {
    cfx: "fx_version 'cerulean'\ngame 'gta5'\n",
  })
  assert.ok(mismatch.issues.some(issue => issue.includes('expected rdr3')))
})

test('reports missing manifests and unknown project types', () => {
  assert.ok(inspectGameProjectManifest('roblox', {}).issues.includes('Missing default.project.json.'))
  assert.ok(inspectGameProjectManifest('fivem', {}).issues.includes('Missing fxmanifest.lua.'))
  assert.equal(inspectGameProjectManifest('auto', {}).engine, 'unknown')
})

import { discoverGhidra } from '../shared/re-tools.ts'

test('Ghidra discovery identifies launcher and headless analyzer without executing them', () => {
  const files = new Set(['/tools/ghidra/ghidraRun', '/tools/ghidra/analyzeHeadless'])
  const report = discoverGhidra({
    platform: 'linux',
    home: '/tools/ghidra',
    exists: file => files.has(file),
  })
  assert.equal(report.installed, true)
  assert.equal(report.home, '/tools/ghidra')
  assert.equal(report.launcher, '/tools/ghidra/ghidraRun')
  assert.equal(report.headlessAnalyzer, '/tools/ghidra/analyzeHeadless')
  assert.ok(report.limitations.some(note => note.includes('does not launch Ghidra')))
})

test('Ghidra discovery supports Windows launcher names and reports absence honestly', () => {
  const windows = discoverGhidra({
    platform: 'win32',
    pathEntries: ['C:/Tools/Ghidra'],
    exists: file => file === 'C:/Tools/Ghidra/ghidraRun.bat',
  })
  assert.equal(windows.installed, true)
  assert.equal(windows.launcher, 'C:/Tools/Ghidra/ghidraRun.bat')
  assert.equal(windows.headlessAnalyzer, null)

  const missing = discoverGhidra({ platform: 'linux', exists: () => false })
  assert.equal(missing.installed, false)
  assert.equal(missing.home, null)
  assert.ok(missing.limitations.some(note => note.includes('not found')))
})

import { inspectBinaryHeader, inspectPeDirectories, inspectElfMetadata, inspectMachOMetadata } from '../shared/re-binary.ts'

test('identifies PE architecture and bitness from a bounded header', () => {
  const b = Buffer.alloc(512)
  b.write('MZ', 0, 'ascii'); b.writeUInt32LE(0x80, 0x3c)
  Buffer.from([0x50, 0x45, 0, 0]).copy(b, 0x80); b.writeUInt16LE(0x8664, 0x84)
  b.writeUInt16LE(3, 0x86); b.writeUInt16LE(0x00f0, 0x94); b.writeUInt16LE(0x20b, 0x98)
  const report = inspectBinaryHeader(b)
  assert.equal(report.format, 'PE')
  assert.equal(report.architecture, 'x86-64')
  assert.equal(report.bitness, 64)
  assert.equal(report.endian, 'little')
  assert.equal(report.details[0], 'Sections: 3')
})

test('identifies ELF class, endianness, machine, and file type', () => {
  const b = Buffer.alloc(64)
  b.set([0x7f, 0x45, 0x4c, 0x46, 2, 2, 1])
  b.writeUInt16BE(2, 16); b.writeUInt16BE(183, 18)
  const report = inspectBinaryHeader(b)
  assert.equal(report.format, 'ELF')
  assert.equal(report.architecture, 'ARM64')
  assert.equal(report.bitness, 64)
  assert.equal(report.endian, 'big')
  assert.equal(report.fileType, 'executable')
})

test('identifies Mach-O and safely reports unknown/truncated data', () => {
  const mach = Buffer.alloc(32)
  mach.writeUInt32BE(0xfeedfacf, 0); mach.writeInt32BE(0x01000007, 4)
  assert.equal(inspectBinaryHeader(mach).architecture, 'x86-64')
  assert.equal(inspectBinaryHeader(Buffer.from([0x7f, 0x45, 0x4c, 0x46])).format, 'ELF')
  assert.equal(inspectBinaryHeader(Buffer.from('plain text')).format, 'unknown')
})

test('reads PE import DLL and export names from bounded section data', () => {
  const b = Buffer.alloc(0x500)
  b.write('MZ', 0, 'ascii'); b.writeUInt32LE(0x80, 0x3c)
  Buffer.from([0x50, 0x45, 0, 0]).copy(b, 0x80)
  b.writeUInt16LE(0x8664, 0x84); b.writeUInt16LE(1, 0x86)
  b.writeUInt16LE(0x00f0, 0x94); b.writeUInt16LE(0x20b, 0x98)
  const opt = 0x98
  b.writeUInt32LE(16, opt + 108)
  b.writeUInt32LE(0x1000, opt + 112); b.writeUInt32LE(0x100, opt + 116)
  b.writeUInt32LE(0x1040, opt + 120); b.writeUInt32LE(40, opt + 124)
  const section = 0x188
  b.writeUInt32LE(0x400, section + 8); b.writeUInt32LE(0x1000, section + 12)
  b.writeUInt32LE(0x300, section + 16); b.writeUInt32LE(0x200, section + 20)

  // Export directory: one named function at ordinal base 1.
  const exp = 0x200
  b.writeUInt32LE(1, exp + 16)
  b.writeUInt32LE(1, exp + 20)
  b.writeUInt32LE(1, exp + 24)
  b.writeUInt32LE(0x1090, exp + 28)
  b.writeUInt32LE(0x10a0, exp + 32)
  b.writeUInt32LE(0x10b0, exp + 36)
  b.writeUInt32LE(0x1200, 0x290) // function RVA outside export-directory range
  b.writeUInt32LE(0x10c0, 0x2a0) // name pointer
  b.writeUInt16LE(0, 0x2b0) // name ordinal index
  b.write('ExportedFn', 0x2c0, 'ascii')

  // Import descriptor and a valid empty PE32+ thunk table.
  b.writeUInt32LE(0x1100, 0x240)
  b.writeUInt32LE(0x10d8, 0x24c)
  b.writeUInt32LE(0x1100, 0x250)
  b.write('KERNEL32.dll', 0x2d8, 'ascii')
  b.writeBigUInt64LE(0n, 0x300)
  const report = inspectPeDirectories(b)
  assert.equal(report.isPe, true)
  assert.deepEqual(report.exports, ['ExportedFn'])
  assert.deepEqual(report.imports, ['KERNEL32.dll'])
  assert.deepEqual(report.issues, [])
})

test('does not treat arbitrary data as a PE directory table', () => {
  const report = inspectPeDirectories(Buffer.from('not a binary'))
  assert.equal(report.isPe, false)
  assert.deepEqual(report.imports, [])
  assert.deepEqual(report.exports, [])
})


test('reads ELF section names and global function symbols from bounded tables', () => {
  const b = Buffer.alloc(0x500)
  b.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1])
  b.writeBigUInt64LE(0x300n, 40)
  b.writeUInt16LE(64, 58); b.writeUInt16LE(4, 60); b.writeUInt16LE(1, 62)
  Buffer.from([0, ...Buffer.from('.shstrtab'), 0, ...Buffer.from('.strtab'), 0, ...Buffer.from('.symtab'), 0]).copy(b, 0x200)
  Buffer.from([0, ...Buffer.from('entry_point'), 0]).copy(b, 0x240)
  const section = (index, name, type, offset, size, link = 0, entrySize = 0) => {
    const at = 0x300 + index * 64
    b.writeUInt32LE(name, at); b.writeUInt32LE(type, at + 4)
    b.writeBigUInt64LE(BigInt(offset), at + 24)
    b.writeBigUInt64LE(BigInt(size), at + 32)
    b.writeUInt32LE(link, at + 40)
    b.writeBigUInt64LE(BigInt(entrySize), at + 56)
  }
  section(1, 1, 3, 0x200, 28)
  section(2, 11, 3, 0x240, 13)
  section(3, 19, 2, 0x260, 48, 2, 24)
  b.writeUInt32LE(1, 0x278)
  b[0x27c] = 0x12
  b.writeUInt16LE(1, 0x27e)
  const report = inspectElfMetadata(b)
  assert.equal(report.isElf, true)
  assert.deepEqual(report.sections, ['.shstrtab', '.strtab', '.symtab'])
  assert.deepEqual(report.symbols, [{ name: 'entry_point', binding: 'global', type: 'function', defined: true }])
  assert.deepEqual(report.issues, [])
})

test('ELF metadata inspection reports truncated section tables without throwing', () => {
  const b = Buffer.alloc(64)
  b.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1])
  b.writeBigUInt64LE(0x1000n, 40)
  b.writeUInt16LE(64, 58); b.writeUInt16LE(2, 60); b.writeUInt16LE(1, 62)
  const report = inspectElfMetadata(b)
  assert.equal(report.isElf, true)
  assert.deepEqual(report.sections, [])
  assert.ok(report.issues.some(issue => issue.includes('section table')))
})


test('reads Mach-O load commands, linked dylibs, and external symbols', () => {
  const b = Buffer.alloc(160)
  b.writeUInt32LE(0xfeedfacf, 0); b.writeInt32LE(0x01000007, 4)
  b.writeUInt32LE(2, 12); b.writeUInt32LE(2, 16); b.writeUInt32LE(72, 20)
  const dylib = 32
  b.writeUInt32LE(0xc, dylib); b.writeUInt32LE(48, dylib + 4); b.writeUInt32LE(24, dylib + 8)
  b.write('libSystem.B.dylib', dylib + 24, 'ascii')
  const sym = 80
  b.writeUInt32LE(2, sym); b.writeUInt32LE(24, sym + 4)
  b.writeUInt32LE(104, sym + 8); b.writeUInt32LE(1, sym + 12)
  b.writeUInt32LE(120, sym + 16); b.writeUInt32LE(14, sym + 20)
  b.writeUInt32LE(1, 104); b[108] = 0x0f; b[109] = 1
  b.write('_entry', 121, 'ascii')
  const report = inspectMachOMetadata(b)
  assert.equal(report.isMachO, true)
  assert.equal(report.fileType, 'executable')
  assert.ok(report.commands.includes('LC_LOAD_DYLIB'))
  assert.ok(report.commands.includes('LC_SYMTAB'))
  assert.deepEqual(report.dylibs, ['libSystem.B.dylib'])
  assert.deepEqual(report.symbols, [{ name: '_entry', type: 0x0f, section: 1, external: true }])
  assert.deepEqual(report.issues, [])
})

test('Mach-O metadata inspection reports truncated load commands without throwing', () => {
  const b = Buffer.alloc(32)
  b.writeUInt32LE(0xfeedfacf, 0); b.writeUInt32LE(1, 16); b.writeUInt32LE(16, 20)
  const report = inspectMachOMetadata(b)
  assert.equal(report.isMachO, true)
  assert.ok(report.issues.some(issue => issue.includes('load-command area')))
})


import { auditFiveMManifest, auditFiveMServerEvents, stripLuaComments } from '../shared/game-project.ts'

test('FiveM static audit ignores commented declarations and reports duplicate declarations', () => {
  const audit = auditFiveMManifest(`
-- game 'rdr3'
fx_version 'cerulean'
fx_version 'cerulean'
game 'gta5'
client_script 'client.lua'
--[[ server_script 'missing.lua' ]]
`)
  assert.equal(audit.fxVersion, 'cerulean')
  assert.equal(audit.game, 'gta5')
  assert.ok(audit.findings.some(item => item.severity === 'warning' && item.message.includes('Duplicate fx_version')))
  assert.ok(!audit.findings.some(item => item.message.includes('missing.lua')))
  assert.deepEqual(audit.findings.filter(item => item.severity === 'error'), [])
})

test('FiveM static audit catches missing declarations, bad targets, and malformed tables', () => {
  const audit = auditFiveMManifest(`
client_scripts {
  'client.lua'
  'other.lua'
`)
  assert.ok(audit.findings.some(item => item.message.includes('Missing fx_version')))
  assert.ok(audit.findings.some(item => item.message.includes('Missing game target')))
  assert.ok(audit.findings.some(item => item.message.includes('unclosed table brace')))
  const wrong = auditFiveMManifest("fx_version 'cerulean'\ngame 'minecraft'\n")
  assert.ok(wrong.findings.some(item => item.message.includes('Unsupported game target')))
})

test('Lua comment stripping preserves comment markers inside quoted strings', () => {
  const cleaned = stripLuaComments("files { 'html/https://example.test/a.css' } -- hidden\n--[[ client_script 'fake.lua' ]]")
  assert.ok(cleaned.includes('https://example.test/a.css'))
  assert.ok(!cleaned.includes('fake.lua'))
})


test('Lua comment stripping preserves comment markers inside long-bracket strings', () => {
  const source = [
    'local sample = [=[',
    '  -- this is string content, not a Lua comment',
    "  FakeRemote.OnServerEvent:Connect(function() end)",
    ']=]',
    "--[=[ this is a real comment with FakeRemote.OnServerEvent ]=]",
    "RealRemote.OnServerInvoke = function() return true end",
  ].join(String.fromCharCode(10))
  const cleaned = stripLuaComments(source)
  assert.match(cleaned, /-- this is string content/)
  assert.doesNotMatch(cleaned, /real comment with FakeRemote/)
  const audit = auditRobloxScripts(source)
  assert.deepEqual(audit.remoteHandlers.map(handler => handler.name), ['RealRemote'])
})

test('FiveM manifest path collection ignores commented-out script declarations', () => {
  const result = inspectGameProjectManifest('fivem', {
    cfx: "fx_version 'cerulean'\ngame 'gta5'\n-- client_script 'ghost.lua'\nclient_script 'real.lua'\n",
  })
  assert.deepEqual(result.references, ['real.lua'])
})


test('FiveM server event audit ignores registrations embedded in Lua strings', () => {
  const report = auditFiveMServerEvents([
    'local documentation = "RegisterNetEvent(\\'fake:shop\\')"',
    "local longDocumentation = [[RegisterServerEvent('fake:admin')]]",
    "RegisterNetEvent('real:shop')",
    "AddEventHandler('real:shop', function() print('safe') end)",
  ].join('\n'))
  assert.deepEqual(report.events.map(event => event.name), ['real:shop'])
})

test('FiveM server event review flags unguarded remote economy events for human review', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('shop:buy')
AddEventHandler('shop:buy', function(item, price)
  Player.Functions.AddMoney('cash', price)
end)
`)
  assert.equal(report.events.length, 1)
  assert.equal(report.events[0].name, 'shop:buy')
  assert.ok(report.findings.some(item => item.message.includes('permission or caller-validation guard')))
  assert.ok(report.findings.some(item => item.message.includes('economy, inventory')))
})


test('FiveM event audit does not treat local names as sensitive mutation calls', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('shop:helper')
AddEventHandler('shop:helper', function()
  local AddMoney = 'not a function'
  local RemoveItem = false
  print(AddMoney, RemoveItem)
end)
`)
  assert.ok(!report.findings.some(item => item.message.includes('economy, inventory')))
  assert.ok(!report.findings.some(item => item.message.includes('per-player cooldown guard')))
})

test('FiveM event review flags unchecked numeric inputs and missing cooldowns on state changes', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('shop:buy')
AddEventHandler('shop:buy', function(item, price)
  Player.Functions.RemoveMoney('cash', price)
  Player.Functions.AddItem(item, 1)
end)
`)
  assert.ok(report.findings.some(item => item.message.includes('numeric conversion and range check')))
  assert.ok(report.findings.some(item => item.message.includes('per-player cooldown guard')))
})

test('FiveM numeric conversion without bounds remains a review finding', () => {
  const samples = [
    "local amount = tonumber(price)",
    "if type(price) == 'number' then print('numeric') end",
  ]
  for (const validation of samples) {
    const report = auditFiveMServerEvents([
      "RegisterNetEvent('shop:weak-validation')",
      "AddEventHandler('shop:weak-validation', function(price)",
      "  " + validation,
      "  Player.Functions.RemoveMoney('cash', price)",
      "end)",
    ].join('\n'))
    assert.ok(report.findings.some(item => item.message.includes('numeric conversion and range check')))
  }
})

test('FiveM event review recognizes explicit numeric bounds and cooldown markers', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('shop:buy')
AddEventHandler('shop:buy', function(item, price)
  local amount = tonumber(price)
  if not amount or amount < 1 or amount > 500 then return end
  local now = GetGameTimer()
  if cooldown[source] and now - cooldown[source] < 1000 then return end
  Player.Functions.RemoveMoney('cash', amount)
  Player.Functions.AddItem(item, 1)
end)
`)
  assert.ok(!report.findings.some(item => item.message.includes('numeric conversion and range check')))
  assert.ok(!report.findings.some(item => item.message.includes('per-player cooldown guard')))
})

test('FiveM event audit does not accept timer or cooldown labels without a per-player denial guard', () => {
  const timerOnly = auditFiveMServerEvents(`
RegisterNetEvent('shop:timer-only')
AddEventHandler('shop:timer-only', function(price)
  local now = GetGameTimer()
  Player.Functions.RemoveMoney('cash', price)
end)
`)
  assert.ok(timerOnly.findings.some(item => item.message.includes('per-player cooldown guard')))

  const labelOnly = auditFiveMServerEvents(`
RegisterNetEvent('shop:label-only')
AddEventHandler('shop:label-only', function(price)
  local cooldown = 1000
  local now = os.time()
  Player.Functions.RemoveMoney('cash', price)
end)
`)
  assert.ok(labelOnly.findings.some(item => item.message.includes('per-player cooldown guard')))

  const noDenial = auditFiveMServerEvents(`
RegisterNetEvent('shop:no-denial')
AddEventHandler('shop:no-denial', function(price)
  local now = GetGameTimer()
  cooldown[source] = now
  Player.Functions.RemoveMoney('cash', price)
end)
`)
  assert.ok(noDenial.findings.some(item => item.message.includes('per-player cooldown guard')))
})

test('FiveM event audit accepts a timer-backed per-player early-return cooldown', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('shop:buy')
AddEventHandler('shop:buy', function(item, price)
  local amount = tonumber(price)
  if not amount or amount < 1 or amount > 500 then return end
  local now = GetGameTimer()
  if cooldown[source] and now - cooldown[source] < 1000 then return end
  cooldown[source] = now
  Player.Functions.RemoveMoney('cash', amount)  Player.Functions.AddItem(item, 1)end)
`)
  assert.ok(!report.findings.some(item => item.message.includes('per-player cooldown guard')))
})

test('FiveM event review flags global source reads after a yield', () => {
  const unsafe = auditFiveMServerEvents(`
RegisterNetEvent('player:lookup')
AddEventHandler('player:lookup', function()
  Wait(100)
  local playerName = GetPlayerName(source)
end)
`)
  assert.ok(unsafe.findings.some(item => item.message.includes('global source after Wait/await')))

  const safe = auditFiveMServerEvents(`
RegisterNetEvent('player:lookup')
AddEventHandler('player:lookup', function()
  local playerSource = source
  Wait(100)
  local playerName = GetPlayerName(playerSource)
end)
`)
  assert.ok(!safe.findings.some(item => item.message.includes('global source after Wait/await')))
})

test('FiveM server event audit separates registrations sharing one source line', () => {
  const report = auditFiveMServerEvents([
    "RegisterNetEvent('shop:unguarded'); AddEventHandler('shop:unguarded', function(price)",
    "  Player.Functions.RemoveMoney('cash', price)",
    "end); RegisterNetEvent('admin:guarded'); AddEventHandler('admin:guarded', function()",
    "  if not IsPlayerAceAllowed(source, 'admin') then return end",
    "end)",
  ].join('\n'))
  const shop = report.findings.filter(item => item.event === 'shop:unguarded')
  const admin = report.findings.filter(item => item.event === 'admin:guarded')
  assert.ok(shop.some(item => item.message.includes('permission or caller-validation guard')))
  assert.equal(admin.length, 0)
})

test('FiveM server event review keeps authorization evidence inside each registration', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('shop:unguarded')
AddEventHandler('shop:unguarded', function(price)
  Player.Functions.RemoveMoney('cash', price)
end)

RegisterNetEvent('admin:guarded')
AddEventHandler('admin:guarded', function()
  if not IsPlayerAceAllowed(source, 'admin') then return end
  print('authorized')
end)
`)
  assert.deepEqual(report.events.map(item => item.name), ['shop:unguarded', 'admin:guarded'])
  const first = report.findings.filter(item => item.event === 'shop:unguarded')
  const second = report.findings.filter(item => item.event === 'admin:guarded')
  assert.ok(first.some(item => item.message.includes('permission or caller-validation guard')))
  assert.ok(first.some(item => item.message.includes('per-player cooldown guard')))
  assert.equal(second.length, 0)
})

test('FiveM authorization audit rejects permission names without an invoked conditional guard', () => {
  const samples = [
    `RegisterNetEvent('shop:name-only')
local hasPermission = false
print(hasPermission)`,
    `RegisterNetEvent('shop:call-only')
hasPermission(source)`,
    `RegisterNetEvent('shop:helper-name')
local helper = hasPermission
if helper then print('not a permission check') end`,
  ]
  for (const source of samples) {
    const report = auditFiveMServerEvents(source)
    assert.ok(report.findings.some(item => item.message.includes('permission or caller-validation guard')))
  }
})


test('FiveM authorization audit does not borrow a nearby helper permission guard', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('shop:unguarded')
local function unrelatedPermissionCheck()
  if not IsPlayerAceAllowed(source, 'admin') then return end
end
AddEventHandler('shop:unguarded', function(price)
  Player.Functions.RemoveMoney('cash', price)
end)
`)
  assert.ok(report.findings.some(item => item.event === 'shop:unguarded' &&
    item.message.includes('permission or caller-validation guard')))
})


test('FiveM audit scopes every security heuristic to the complete event callback', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('shop:long-unguarded')
local function unrelated()
  if not IsPlayerAceAllowed(source, 'admin') then return end
  cooldown[source] = GetGameTimer()
end
AddEventHandler('shop:long-unguarded', function(amount)
  local unused0 = 0\n  local unused1 = 1\n  local unused2 = 2\n  local unused3 = 3\n  local unused4 = 4\n  local unused5 = 5\n  local unused6 = 6\n  local unused7 = 7\n  local unused8 = 8\n  local unused9 = 9\n  local unused10 = 10\n  local unused11 = 11\n  local unused12 = 12\n  local unused13 = 13\n  local unused14 = 14\n  local unused15 = 15\n  local unused16 = 16\n  local unused17 = 17\n  local unused18 = 18\n  local unused19 = 19\n  local unused20 = 20\n  local unused21 = 21\n  local unused22 = 22\n  local unused23 = 23\n  local unused24 = 24\n  local unused25 = 25\n  local unused26 = 26\n  local unused27 = 27\n  local unused28 = 28\n  local unused29 = 29\n  local unused30 = 30\n  local unused31 = 31\n  local unused32 = 32\n  local unused33 = 33\n  local unused34 = 34\n  local unused35 = 35\n  local unused36 = 36\n  local unused37 = 37\n  local unused38 = 38\n  local unused39 = 39\n  local unused40 = 40\n  local unused41 = 41
  Player.Functions.RemoveMoney('cash', amount)
end)
`)
  assert.ok(report.findings.some(item => item.event === 'shop:long-unguarded' &&
    item.message.includes('permission or caller-validation guard')))
  assert.ok(report.findings.some(item => item.event === 'shop:long-unguarded' &&
    item.message.includes('per-player cooldown guard')))
})

test('FiveM authorization audit accepts invoked permission checks in conditional guards', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('admin:guarded')
AddEventHandler('admin:guarded', function()
  if not IsPlayerAceAllowed(source, 'admin') then return end
  print('authorized')
end)
`)
  assert.ok(!report.findings.some(item => item.message.includes('permission or caller-validation guard')))
})

test('FiveM authorization audit rejects permission checks that do not stop unauthorized execution', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('shop:weak-guard')
AddEventHandler('shop:weak-guard', function(price)
  if IsPlayerAceAllowed(source, 'admin') then
    print('authorized')
  end
  Player.Functions.RemoveMoney('cash', price)
end)
`)
  assert.ok(report.findings.some(item => item.message.includes('permission or caller-validation guard')))
})

test('FiveM authorization audit only accepts explicit console-only caller guards', () => {
  const weak = auditFiveMServerEvents(`
RegisterNetEvent('admin:weak-console-check')
if source == 0 then print('console') end
`)
  assert.ok(weak.findings.some(item => item.message.includes('permission or caller-validation guard')))

  const strong = auditFiveMServerEvents(`
RegisterNetEvent('admin:console-only')
if source ~= 0 then return end
`)
  assert.ok(!strong.findings.some(item => item.message.includes('permission or caller-validation guard')))
})

test('FiveM authorization audit accepts an explicit asserted permission result', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('admin:asserted')
assert(IsPlayerAceAllowed(source, 'admin'))
`)
  assert.ok(!report.findings.some(item => item.message.includes('permission or caller-validation guard')))
})

test('FiveM event audit ignores security markers inside Lua strings', () => {
  const report = auditFiveMServerEvents(`
RegisterNetEvent('shop:string-noise')
AddEventHandler('shop:string-noise', function(price)
  Player.Functions.AddMoney('cash', price)
  print("IsPlayerAceAllowed cooldown rate_limit")
  print([[HasPermission GetGameTimer isAdmin]])
end)
`)
  assert.ok(report.findings.some(item => item.message.includes('permission or caller-validation guard')))
  assert.ok(report.findings.some(item => item.message.includes('per-player cooldown guard')))
  assert.ok(report.findings.some(item => item.message.includes('economy, inventory')))
})

test('FiveM server event review recognizes obvious authorization guards and ignores comments', () => {
  const report = auditFiveMServerEvents(`
-- RegisterNetEvent('comment:fake')
RegisterNetEvent('admin:grant')
if not IsPlayerAceAllowed(source, 'admin') then return end
print('authorized')
`)
  assert.equal(report.events.length, 1)
  assert.equal(report.events[0].name, 'admin:grant')
  assert.equal(report.findings.length, 0)
})


import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { findTool, runTool } from './tools.ts'

test('FiveM validator resolves wildcard and NUI references inside the resource', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-fivem-audit-'))
  try {
    await fs.mkdir(path.join(root, 'html'), { recursive: true })
    await fs.mkdir(path.join(root, 'server'), { recursive: true })
    await fs.writeFile(path.join(root, 'fxmanifest.lua'), [
      "fx_version 'cerulean'",
      "game 'gta5'",
      "server_scripts { 'server/*.lua' }",
      "ui_page 'html/index.html'",
      "files { 'html/index.html', 'html/*.css' }",
    ].join('\n'))
    await fs.writeFile(path.join(root, 'server', 'main.lua'), "RegisterNetEvent('shop:buy')\nAddMoney('cash', 5)\n")
    await fs.writeFile(path.join(root, 'html', 'index.html'), '<main></main>')
    await fs.writeFile(path.join(root, 'html', 'app.css'), 'body {}')
    const tool = findTool('validate_game_project')
    assert.ok(tool)
    const result = await runTool(tool, { path: root, engine: 'fivem' }, {
      workspace: root, signal: new AbortController().signal, onOutput() {},
    })
    assert.equal(result.isError, undefined)
    assert.match(result.text, /Manifest references checked: 3/)
    assert.match(result.text, /Manifest references and local paths passed/)
    assert.match(result.text, /shop:buy/)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('FiveM validator refuses server-script symlinks that escape the resource', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-fivem-link-'))
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-fivem-outside-'))
  try {
    await fs.writeFile(path.join(outside, 'outside.lua'), "RegisterNetEvent('outside:event')\n")
    await fs.symlink(path.join(outside, 'outside.lua'), path.join(root, 'linked.lua'))
    await fs.writeFile(path.join(root, 'fxmanifest.lua'), [
      "fx_version 'cerulean'",
      "game 'gta5'",
      "server_script 'linked.lua'",
    ].join('\n'))
    const tool = findTool('validate_game_project')
    assert.ok(tool)
    const result = await runTool(tool, { path: root, engine: 'fivem' }, {
      workspace: root, signal: new AbortController().signal, onOutput() {},
    })
    assert.match(result.text, /symbolic link|resolves outside project folder/i)
    assert.doesNotMatch(result.text, /outside:event/)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
    await fs.rm(outside, { recursive: true, force: true })
  }
})


test('Roblox Luau audit flags weak remote validation, risky persistence, and unsafe dynamic code', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, amount)
  Coins.Value += amount
  store:SetAsync(player.UserId, amount)
end)
local code = loadstring(source)
`, 'src/server/main.server.lua')
  assert.equal(report.remoteHandlers.length, 1)
  assert.equal(report.remoteHandlers[0].kind, 'RemoteEvent')
  assert.equal(report.datastoreCalls.length, 1)
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.validation'))
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.sensitive'))
  assert.ok(report.findings.some(item => item.rule === 'roblox.datastore.pcall'))
  assert.ok(report.findings.some(item => item.rule === 'roblox.loadstring'))
})


test('Roblox remote audit does not mistake variable names for state mutations', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, amount)
  local Coins = amount
  local Purchase = 'preview'
  print(Coins, Purchase)
end)
`)
  assert.ok(!report.findings.some(item => item.rule === 'roblox.remote.numeric-bounds'))
  assert.ok(!report.findings.some(item => item.rule === 'roblox.remote.rate-limit'))
})

test('Roblox remote audit still detects actual currency mutations and persistence calls', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, amount)
  Coins.Value += amount
  store:SetAsync(player.UserId, amount)
end)
`)
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.numeric-bounds'))
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.rate-limit'))
})

test('Roblox remote audit flags unbounded sensitive numeric input and missing rate limits', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, amount)
  Coins.Value += amount
  player.leaderstats.Cash.Value += amount
end)
`)
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.numeric-bounds'))
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.rate-limit'))
})

test('Roblox remote audit keeps validation evidence inside each handler', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, amount)
  Coins.Value += amount
end)

OtherRemote.OnServerEvent:Connect(function(player, amount)
  if typeof(amount) ~= 'number' or amount < 0 or amount > 500 then return end
  local now = os.clock()
  if cooldowns[player] and now - cooldowns[player] < 1 then return end
  cooldowns[player] = now
  Coins.Value += amount
end)
`)
  const firstHandlerValidation = report.findings.find(item =>
    item.rule === 'roblox.remote.validation' && item.line === 2)
  assert.ok(firstHandlerValidation, 'first handler should not borrow validation from the second handler')
  assert.ok(report.findings.some(item =>
    item.rule === 'roblox.remote.numeric-bounds' && item.line === 2))
  assert.ok(report.findings.some(item =>
    item.rule === 'roblox.remote.rate-limit' && item.line === 2))
  assert.ok(!report.findings.some(item =>
    item.rule === 'roblox.remote.validation' && item.line === 6))
  assert.ok(!report.findings.some(item =>
    item.rule === 'roblox.remote.numeric-bounds' && item.line === 6))
  assert.ok(!report.findings.some(item =>
    item.rule === 'roblox.remote.rate-limit' && item.line === 6))
})

test('Roblox remote audit flags client-selected items without server catalog validation', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, itemId)
  local itemName = itemId
  Purchase(itemName)
  store:SetAsync(player.UserId, itemName)
end)
`)
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.item-validation'))
})

test('Roblox remote audit does not treat a DataStore write as item catalog validation', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, itemId)
  local itemName = itemId
  Purchase(itemName)
  store:UpdateAsync(player.UserId, function(old) return itemName end)
end)
`)
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.item-validation'))
})

test('Roblox remote audit accepts server-side item catalog validation', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, itemId)
  local item = ServerItems:FindFirstChild(itemId)
  if not item then return end
  Purchase(item)
end)
`)
  assert.ok(!report.findings.some(item => item.rule === 'roblox.remote.item-validation'))
})

test('Roblox remote audit flags target ownership operations without a server ownership check', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, targetUserId, tool)
  local owner = targetUserId
  tool:Destroy()
end)
`)
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.ownership'))
})

test('Roblox remote audit accepts explicit invoking-player ownership checks', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, tool)
  if tool:GetAttribute('Owner') ~= player.UserId then return end
  tool:Destroy()
end)
`)
  assert.ok(!report.findings.some(item => item.rule === 'roblox.remote.ownership'))
})

test('Roblox remote audit does not accept a bare player UserId as ownership proof', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, targetUserId, tool)
  local requestedBy = player.UserId
  local owner = targetUserId
  tool:Destroy()
end)
`)
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.ownership'))
})

test('Roblox remote audit accepts an explicit Owner value comparison', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, tool)
  if tool.Owner.Value ~= player.UserId then return end
  tool:Destroy()
end)
`)
  assert.ok(!report.findings.some(item => item.rule === 'roblox.remote.ownership'))
})

test('Roblox remote audit accepts a server ownership helper inside a guard', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, tool)
  if not IsOwner(player, tool) then return end
  tool:Destroy()
end)
`)
  assert.ok(!report.findings.some(item => item.rule === 'roblox.remote.ownership'))
})
 
test('Roblox remote audit rejects generic object checks as ownership proof', () => {
  for (const guard of [
    'if tool:IsDescendantOf(player.Character) then return end',
    'if Players:GetPlayerFromCharacter(tool.Parent) then return end',  ]) {
    const report = auditRobloxScripts(`Remote.OnServerEvent:Connect(function(player, tool)
  ${guard}
  tool:Destroy()
end)
`)
    assert.ok(report.findings.some(item => item.rule === 'roblox.remote.ownership'), guard)
  }
})

test('Roblox remote audit requires ownership guard before the sensitive mutation', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, tool)
  tool:Destroy()
  if not IsOwner(player, tool) then return end
end)
`)
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.ownership'))
})

test('Roblox remote audit accepts a guarded CanAccess permission helper', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, tool)
  if not CanAccess(player, tool) then return end
  tool:Destroy()
end)
`)
  assert.ok(!report.findings.some(item => item.rule === 'roblox.remote.ownership'))
})


test('Roblox remote audit flags repeated DataStore writes inside loops', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, amount)
  for index = 1, 10 do
    store:SetAsync(player.UserId, amount)
  end
end)
`)
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.datastore-abuse'))
})

test('Roblox remote audit recognizes numeric bounds and per-player cooldown patterns', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, amount)
  local now = os.clock()
  if cooldowns[player] and now - cooldowns[player] < 1 then return end
  cooldowns[player] = now
  if typeof(amount) ~= 'number' or amount ~= amount or amount < 0 or amount > 500 then return end
  Coins.Value += amount
end)
`)
  assert.ok(!report.findings.some(item => item.rule === 'roblox.remote.numeric-bounds'))
  assert.ok(!report.findings.some(item => item.rule === 'roblox.remote.rate-limit'))
})


test('Roblox rate-limit audit does not accept unrelated cooldown labels or clock calls', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent:Connect(function(player, amount)
  local cooldown = 5
  local now = os.clock()
  if amount < 0 then return end
  Coins.Value += amount
end)
`)
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.rate-limit'))
})


test('Roblox audit isolates complete callbacks from neighboring helper functions', () => {
  const report = auditRobloxScripts(`
local function unrelatedHelper(player, amount)
  if typeof(amount) == 'number' then return true end
  cooldowns[player] = os.clock()
end
Remote.OnServerEvent:Connect(function(player, amount)
  local unused0 = 0\n  local unused1 = 1\n  local unused2 = 2\n  local unused3 = 3\n  local unused4 = 4\n  local unused5 = 5\n  local unused6 = 6\n  local unused7 = 7\n  local unused8 = 8\n  local unused9 = 9\n  local unused10 = 10\n  local unused11 = 11\n  local unused12 = 12\n  local unused13 = 13\n  local unused14 = 14\n  local unused15 = 15\n  local unused16 = 16\n  local unused17 = 17\n  local unused18 = 18\n  local unused19 = 19\n  local unused20 = 20\n  local unused21 = 21\n  local unused22 = 22\n  local unused23 = 23\n  local unused24 = 24\n  local unused25 = 25\n  local unused26 = 26\n  local unused27 = 27\n  local unused28 = 28\n  local unused29 = 29\n  local unused30 = 30\n  local unused31 = 31\n  local unused32 = 32\n  local unused33 = 33\n  local unused34 = 34\n  local unused35 = 35\n  local unused36 = 36\n  local unused37 = 37\n  local unused38 = 38\n  local unused39 = 39\n  local unused40 = 40\n  local unused41 = 41
  Coins.Value += amount
end)
`)
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.validation'))
  assert.ok(report.findings.some(item => item.rule === 'roblox.remote.rate-limit'))
})

test('Roblox audit does not borrow validation or rate-limit evidence from a later callback', () => {
  const report = auditRobloxScripts(`
First.OnServerEvent:Connect(function(player, amount)
  Coins.Value += amount
end)
Second.OnServerEvent:Connect(function(player, amount)
  if typeof(amount) ~= 'number' then return end
  cooldowns[player] = os.clock()
  if cooldowns[player] < os.clock() then return end
end)
`)
  const first = report.findings.filter(item => item.file === undefined &&
    ['roblox.remote.validation','roblox.remote.rate-limit'].includes(item.rule))
  assert.equal(first.length, 2)
})

test('Roblox RemoteFunction audit flags a missing obvious response but accepts return statements', () => {
  const missing = auditRobloxScripts(`
Remote.OnServerInvoke = function(player, item)
  processItem(item)
end
`)
  assert.ok(missing.findings.some(item => item.rule === 'roblox.remote-function.response'))

  const responding = auditRobloxScripts(`
Remote.OnServerInvoke = function(player, item)
  if not player then return false end
  return processItem(item)
end
`)
  assert.ok(!responding.findings.some(item => item.rule === 'roblox.remote-function.response'))

  const nestedOnly = auditRobloxScripts(`
Remote.OnServerInvoke = function(player)
  local helper = function()
    return true
  end
  helper()
end
`)
  assert.ok(nestedOnly.findings.some(item => item.rule === 'roblox.remote-function.response'),
    'a nested helper return must not count as the handler response')

  const nestedAndOuter = auditRobloxScripts(`
Remote.OnServerInvoke = function(player)
  local helper = function()
    return true
  end
  return helper()
end
`)
  assert.ok(!nestedAndOuter.findings.some(item => item.rule === 'roblox.remote-function.response'),
    'an outer handler return should count even when a nested helper also returns')

  const unrelatedAfterHandler = auditRobloxScripts(`
Remote.OnServerInvoke = function(player)
  processItem(player)
end

local function unrelatedHelper()
  return true
end
`)
  assert.ok(unrelatedAfterHandler.findings.some(item => item.rule === 'roblox.remote-function.response'),
    'a later unrelated function return must not count as the handler response')
})


test('Roblox RemoteFunction response audit tracks nested Luau control-flow blocks', () => {
  const nestedBranch = auditRobloxScripts(`
Remote.OnServerInvoke = function(player)
  if player then
    for index = 1, 3 do
      while index > 0 do
        return true
      end
    end
  end
end
`)
  assert.ok(!nestedBranch.findings.some(item => item.rule === 'roblox.remote-function.response'),
    'a handler-level return inside nested if/for/while blocks should count')

  const repeatBranch = auditRobloxScripts(`
Remote.OnServerInvoke = function(player)
  repeat
    if not player then return false end
  until player
end
`)
  assert.ok(!repeatBranch.findings.some(item => item.rule === 'roblox.remote-function.response'),
    'a handler-level return inside repeat/until and if blocks should count')

  const nestedOnly = auditRobloxScripts(`
Remote.OnServerInvoke = function(player)
  local helper = function()
    if player then
      for index = 1, 3 do
        return true
      end
    end
  end
  helper()
end
`)
  assert.ok(nestedOnly.findings.some(item => item.rule === 'roblox.remote-function.response'),
    'returns inside nested helper control flow must not count as the handler response')
})

test('Roblox Luau audit recognizes multiline remote handler declarations', () => {
  const report = auditRobloxScripts(`
Remote.OnServerEvent
  :Connect(function(player, amount)
    if typeof(amount) ~= 'number' then return end
    Coins.Value += amount
  end)
`)
  assert.equal(report.remoteHandlers.length, 1)
  assert.equal(report.remoteHandlers[0].name, 'Remote')
  assert.equal(report.remoteHandlers[0].line, 2)
  assert.ok(!report.findings.some(item => item.rule === 'roblox.remote.validation'))
})

test('Roblox Luau audit ignores fake handlers and datastore calls inside strings', () => {
  const report = auditRobloxScripts([
    'local message = "FakeRemote.OnServerEvent:Connect(function() end)"',
    'local sample = [[',
    '  FakeStore:SetAsync("key", "value")',
    '  OtherRemote.OnServerInvoke = function() end',
    ']]',
    'RealRemote.OnServerInvoke = function(player, value)',
    "  if typeof(value) == 'number' then return value end",
    'end',
  ].join('\n'))
  assert.equal(report.remoteHandlers.length, 1)
  assert.equal(report.remoteHandlers[0].name, 'RealRemote')
  assert.equal(report.remoteHandlers[0].kind, 'RemoteFunction')
  assert.equal(report.datastoreCalls.length, 0)
})

test('Roblox Luau audit recognizes multiple remote handlers on one line', () => {
  const report = auditRobloxScripts([
    'First.OnServerEvent:Connect(function(player) end); Second.OnServerInvoke = function(player) return true end',
  ].join('\n'))
  assert.deepEqual(report.remoteHandlers.map(item => [item.name, item.kind]), [
    ['First', 'RemoteEvent'],
    ['Second', 'RemoteFunction'],
  ])
})

test('Roblox Luau audit ignores commented-out remote handlers', () => {
  const report = auditRobloxScripts(`
-- FakeRemote.OnServerEvent:Connect(function(player) end)
Remote.OnServerInvoke = function(player, value)
  if typeof(value) == 'number' then return value end
end
`)
  assert.equal(report.remoteHandlers.length, 1)
  assert.equal(report.remoteHandlers[0].kind, 'RemoteFunction')
  assert.ok(!report.findings.some(item => item.rule === 'roblox.remote.validation'))
})

test('FiveM NUI audit checks callback responses, strict mode, and browser endpoint mapping', () => {
  const report = auditFiveMNui(`
RegisterNUICallback('saveProfile', function(data, cb)
  SaveProfile(data)
end)
`, 'client.lua', `
fx_version 'cerulean'
game 'gta5'
ui_page 'html/index.html'
`)
  assert.equal(report.callbacks.length, 1)
  assert.equal(report.callbacks[0].responds, false)
  assert.ok(report.findings.some(item => item.rule === 'fivem.nui.callback-response'))
  assert.ok(report.findings.some(item => item.rule === 'fivem.nui.strict-mode'))
})

test('FiveM NUI callback response checks do not leak into the next callback', () => {
  const report = auditFiveMNui(`
RegisterNUICallback('missingReply', function(data, cb)
  SaveProfile(data)
end)
RegisterNUICallback('hasReply', function(data, cb)
  cb({ ok = true })
end)
`, 'client.lua')
  assert.deepEqual(report.callbacks.map(item => [item.name, item.responds]), [
    ['missingReply', false],
    ['hasReply', true],
  ])
  assert.equal(report.findings.filter(item => item.rule === 'fivem.nui.callback-response').length, 1)
})

test('FiveM NUI callback response audit ignores cb calls hidden inside nested helpers', () => {
  const report = auditFiveMNui(`
RegisterNUICallback('nestedOnly', function(data, cb)
  local function deferredResponse()
    cb({ ok = true })
  end
  SaveProfile(data)
end)
`, 'client.lua')
  assert.deepEqual(report.callbacks.map(item => [item.name, item.responds]), [['nestedOnly', false]])
  assert.ok(report.findings.some(item => item.rule === 'fivem.nui.callback-response'))
})

test('FiveM NUI audit finds unmatched browser bridge endpoints', () => {
  const report = auditFiveMNui("RegisterNUICallback('loadProfile', function(data, cb) cb({ ok = true }) end)\\nfetch('https://${GetParentResourceName()}/loadInventory', { method: 'POST' })", 'html/app.js', `
fx_version 'cerulean'
game 'gta5'
ui_page 'html/index.html'
nui_callback_strict_mode 'true'
`)
  assert.deepEqual(report.fetchEndpoints.map(item => item.name), ['loadInventory'])
  assert.ok(report.findings.some(item => item.rule === 'fivem.nui.unmatched-endpoint'))
})


test('Roblox audit tool scans Luau files without executing them', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-roblox-audit-'))
  try {
    await fs.mkdir(path.join(root, 'src', 'server'), { recursive: true })
    await fs.writeFile(path.join(root, 'src', 'server', 'main.server.lua'), [
      "Remote.OnServerEvent:Connect(function(player, amount)",
      "  Coins.Value += amount",
      "end)",
    ].join('\n'))
    const tool = findTool('audit_roblox_project')
    assert.ok(tool)
    const result = await runTool(tool, { path: root }, {
      workspace: root, signal: new AbortController().signal, onOutput() {},
    })
    assert.match(result.text, /Luau files scanned: 1\/1/)
    assert.match(result.text, /roblox.remote.validation/)
    assert.match(result.text, /Static heuristic only/)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('Roblox audit tool includes native .luau source files', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-roblox-luau-audit-'))
  try {
    await fs.mkdir(path.join(root, 'src', 'server'), { recursive: true })
    await fs.writeFile(path.join(root, 'src', 'server', 'main.server.luau'), [
      "Remote.OnServerEvent:Connect(function(player, amount)",
      "  Coins.Value += amount",
      "end)",
    ].join('\n'))
    const tool = findTool('audit_roblox_project')
    assert.ok(tool)
    const result = await runTool(tool, { path: root }, {
      workspace: root, signal: new AbortController().signal, onOutput() {},
    })
    assert.match(result.text, /Luau files scanned: 1\/1/)
    assert.match(result.text, /Remote server handlers: 1/)
    assert.match(result.text, /roblox.remote.validation/)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('FiveM NUI audit tool matches browser endpoints to Lua callbacks', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-fivem-nui-'))
  try {
    await fs.mkdir(path.join(root, 'html'), { recursive: true })
    await fs.writeFile(path.join(root, 'fxmanifest.lua'), [
      "fx_version 'cerulean'",
      "game 'gta5'",
      "ui_page 'html/index.html'",
    ].join('\n'))
    await fs.writeFile(path.join(root, 'client.lua'), [
      "RegisterNUICallback('loadProfile', function(data, cb)",
      "  cb({ ok = true })",
      "end)",
    ].join('\n'))
    await fs.writeFile(path.join(root, 'html', 'app.js'), [
      "fetch(`https://${GetParentResourceName()}/loadInventory`, { method: 'POST' })",
    ].join('\n'))
    const tool = findTool('audit_fivem_nui')
    assert.ok(tool)
    const result = await runTool(tool, { path: root }, {
      workspace: root, signal: new AbortController().signal, onOutput() {},
    })
    assert.match(result.text, /Lua NUI callbacks: 1/)
    assert.match(result.text, /Browser bridge endpoints: 1/)
    assert.match(result.text, /fivem.nui.strict-mode/)
    assert.match(result.text, /fivem.nui.unmatched-endpoint/)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})


test('FiveM framework detector distinguishes Qbox, QBCore, ESX, ox_core, VORP, and standalone projects', () => {
  assert.equal(detectFiveMFrameworks([
    { path: 'fxmanifest.lua', source: "dependency 'qbx_core'" },
    { path: 'server/main.lua', source: "local core = exports.qbx_core:GetCoreObject()" },
  ])[0].framework, 'Qbox')
  assert.equal(detectFiveMFrameworks([{ path: 'server.lua', source: "local QBCore = exports['qb-core']:GetCoreObject()" }])[0].framework, 'QBCore')
  assert.equal(detectFiveMFrameworks([{ path: 'server.lua', source: 'ESX.GetPlayerFromId(source)' }])[0].framework, 'ESX')
  assert.equal(detectFiveMFrameworks([{ path: 'server.lua', source: 'exports.ox_core:GetPlayer(source)' }])[0].framework, 'ox_core')
  assert.equal(detectFiveMFrameworks([{ path: 'server.lua', source: 'VORPcore.getUser(source)' }])[0].framework, 'VORP')
  assert.equal(detectFiveMFrameworks([{ path: 'fxmanifest.lua', source: "dependency 'rsg-core'" }])[0].framework, 'RSG')
  assert.equal(detectFiveMFrameworks([{ path: 'fxmanifest.lua', source: "fx_version 'cerulean'" }])[0].framework, 'standalone')
})

test('FiveM framework detection tool scans bounded local files without execution', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-fivem-framework-'))
  try {
    await fs.mkdir(path.join(root, 'server'), { recursive: true })
    await fs.writeFile(path.join(root, 'fxmanifest.lua'), "fx_version 'cerulean'\ngame 'gta5'\ndependency 'qbx_core'\n")
    await fs.writeFile(path.join(root, 'server', 'main.lua'), "local core = exports.qbx_core:GetCoreObject()\n")
    const tool = findTool('detect_fivem_framework')
    assert.ok(tool)
    const result = await runTool(tool, { path: root }, {      workspace: root, signal: new AbortController().signal, onOutput() {},
    })
    assert.match(result.text, /Qbox/)
    assert.match(result.text, /high confidence/)
    assert.match(result.text, /Read-only/)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})


test('detects Qbox and QBCore from independent resource evidence', () => {
  const report = detectFiveMFrameworks([
    { path: 'resources/[core]/qbx_core/fxmanifest.lua', source: "name 'qbx_core'\ndependency 'qbx_core'\n" },
    { path: 'resources/[jobs]/job/client.lua', source: "local player = exports.qbx_core:GetPlayerData()\n" },
    { path: 'resources/[legacy]/qb-core/fxmanifest.lua', source: "dependency 'qb-core'\n" },
  ])
  assert.deepEqual(report.map(item => item.framework), ['Qbox', 'QBCore'])
  assert.equal(report.find(item => item.framework === 'Qbox').confidence, 'high')
  assert.equal(report.find(item => item.framework === 'QBCore').confidence, 'medium')
})

test('detects ESX, ox_core, VORP, and RSG markers without assuming exclusivity', () => {
  const report = detectFiveMFrameworks([
    { path: 'resources/es_extended/fxmanifest.lua', source: '' },
    { path: 'resources/ox_core/server.lua', source: 'local player = Ox.GetPlayer(source)' },
    { path: 'resources/vorp_core/fxmanifest.lua', source: '' },
    { path: 'resources/rsg-core/server.lua', source: 'RSGCore = {}' },
  ])
  assert.deepEqual(report.map(item => item.framework), ['ox_core', 'RSG', 'VORP', 'ESX'].sort((a, b) => (report.find(item => item.framework === b).confidence === 'high' ? 2 : report.find(item => item.framework === b).confidence === 'medium' ? 1 : 0) - (report.find(item => item.framework === a).confidence === 'high' ? 2 : report.find(item => item.framework === a).confidence === 'medium' ? 1 : 0) || a.localeCompare(b)))
})

test('reports standalone only when an fxmanifest exists and no framework markers match', () => {
  assert.deepEqual(detectFiveMFrameworks([{ path: 'fxmanifest.lua', source: "fx_version 'cerulean'" }]), [
    { framework: 'standalone', confidence: 'low', evidence: ['fxmanifest.lua present; no recognized framework markers found'] },
  ])
  assert.deepEqual(detectFiveMFrameworks([{ path: 'README.md', source: 'plain project' }]), [])
})


test('FiveM framework detector ignores framework markers in Lua comments', () => {
  const report = detectFiveMFrameworks([
    { path: 'fxmanifest.lua', source: `fx_version 'cerulean'
game 'gta5'
-- dependency 'qbx_core'
-- local core = exports['qb-core']:GetCoreObject()
--[[
local ESX = exports['es_extended']:getSharedObject()
local player = Ox.GetPlayer(source)
VORPcore.getUser(source)
RSGCore = {}
]]` },
  ])
  assert.deepEqual(report, [{
    framework: 'standalone',
    confidence: 'low',
    evidence: ['fxmanifest.lua present; no recognized framework markers found'],
  }])
  const active = detectFiveMFrameworks([
    { path: 'server/main.lua', source: `-- local QBCore = exports['qb-core']:GetCoreObject()
local ESX = exports['es_extended']:getSharedObject()` },
  ])
  assert.deepEqual(active.map(item => item.framework), ['ESX'])
})


test('FiveM NUI audit flags duplicate callbacks and incomplete focus cleanup', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-fivem-nui-lifecycle-'))
  try {
    await fs.mkdir(path.join(root, 'html'), { recursive: true })
    await fs.writeFile(path.join(root, 'fxmanifest.lua'), [
      "fx_version 'cerulean'",
      "game 'gta5'",
      "ui_page 'html/index.html'",
      "nui_callback_strict_mode 'true'",
    ].join('\n'))
    await fs.writeFile(path.join(root, 'client.lua'), [
      "RegisterNUICallback('close', function(_, cb)",
      "  SetNuiFocus(false, false)",
      "  cb({ ok = true })",
      "end)",
      "RegisterNUICallback('close', function(_, cb)",
      "  cb({ ok = true })",
      "end)",
      "RegisterCommand('openui', function()",
      "  SetNuiFocus(true, true)",
      "end)",
    ].join('\n'))
    const tool = findTool('audit_fivem_nui')
    assert.ok(tool)
    const result = await runTool(tool, { path: root }, {
      workspace: root, signal: new AbortController().signal, onOutput() {},
    })
    assert.match(result.text, /fivem.nui.duplicate-callback/)
    assert.match(result.text, /fivem.nui.resource-stop-cleanup/)
    assert.doesNotMatch(result.text, /fivem.nui.focus-release/)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})


test('FiveM framework confidence separates API evidence from resource path hints', () => {
  const pathOnly = detectFiveMFrameworks([
    { path: 'resources/[core]/qbx_core/fxmanifest.lua', source: "fx_version 'cerulean'" },
  ])
  assert.equal(pathOnly[0]?.framework, 'Qbox')
  assert.equal(pathOnly[0]?.confidence, 'low')

  const documentedOnly = detectFiveMFrameworks([
    { path: 'README.md', source: "This resource uses QBCore and exports['qb-core']." },
  ])
  assert.deepEqual(documentedOnly, [])

  const confirmed = detectFiveMFrameworks([
    { path: 'resources/job/fxmanifest.lua', source: "dependency 'qbx_core'" },
    { path: 'resources/job/server.lua', source: 'local player = exports.qbx_core:GetPlayer(source)' },
  ])
  assert.equal(confirmed.find(item => item.framework === 'Qbox')?.confidence, 'high')
})

test('framework detection ignores documentation, comments, and quoted fake API text', () => {
  const result = detectFiveMFrameworks([
    { path: 'README.md', source: 'QBCore.Functions.GetPlayer and qbx_core' },
    { path: 'docs/framework.lua', source: "-- QBCore.Functions.GetPlayer\nlocal note = 'QBX.PlayerData'" },
    { path: 'client/main.lua', source: "local note = [[QBCore.Functions.GetPlayer]]\n-- qbx_core: GetPlayer\nprint('hello')" },
    { path: 'fxmanifest.lua', source: "fx_version 'cerulean'\ngame 'gta5'\n" },
  ])
  assert.deepEqual(result.map(item => item.framework), ['standalone'])
})

test('framework detection reports mixed QBCore and Qbox evidence independently', () => {
  const result = detectFiveMFrameworks([
    { path: 'fxmanifest.lua', source: "fx_version 'cerulean'\ngame 'gta5'\ndependency 'qb-core'\ndependency 'qbx_core'" },
    { path: 'client/qb.lua', source: 'local player = QBCore.Functions.GetPlayerData()' },
    { path: 'server/qbx.lua', source: 'local player = qbx_core:GetPlayer(source)' },
  ])
  assert.deepEqual(result.map(item => item.framework).sort(), ['QBCore', 'Qbox'])
  assert.equal(result.find(item => item.framework === 'QBCore')?.confidence, 'high')
  assert.equal(result.find(item => item.framework === 'Qbox')?.confidence, 'high')
})

test('FiveM NUI resource-stop cleanup is scoped to the matching handler after unrelated events', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-fivem-nui-stop-scope-'))
  try {
    await fs.writeFile(path.join(root, 'fxmanifest.lua'), "fx_version 'cerulean'\ngame 'gta5'\nnui_callback_strict_mode 'true'\n")
    await fs.writeFile(path.join(root, 'client.lua'), [
      'SetNuiFocus(true, true)',
      'SetNuiFocus(false, false)',
      "AddEventHandler('some:otherEvent', function() print('unrelated') end)",
      "AddEventHandler('onResourceStop', function(resourceName)",
      "  if resourceName == GetCurrentResourceName() then print('missing cleanup') end",
      'end)',
    ].join('\n'))
    const tool = findTool('audit_fivem_nui')
    assert.ok(tool)
    const context = { workspace: root, signal: new AbortController().signal, onOutput() {} }
    const missing = await runTool(tool, { path: root }, context)
    assert.match(missing.text, /fivem.nui.resource-stop-cleanup/)
    await fs.writeFile(path.join(root, 'client.lua'), [
      'SetNuiFocus(true, true)',
      'SetNuiFocus(false, false)',
      "AddEventHandler('some:otherEvent', function() print('unrelated') end)",
      "AddEventHandler('onResourceStop', function(resourceName)",
      '  if resourceName == GetCurrentResourceName() then SetNuiFocus(false, false) end',
      'end)',
    ].join('\n'))
    const present = await runTool(tool, { path: root }, context)
    assert.doesNotMatch(present.text, /fivem.nui.resource-stop-cleanup/)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})


test('FiveM NUI resource-stop cleanup cannot borrow focus release from later unrelated code', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-fivem-nui-stop-false-positive-'))
  try {
    await fs.writeFile(path.join(root, 'fxmanifest.lua'), "fx_version 'cerulean'\ngame 'gta5'\nnui_callback_strict_mode 'true'\n")
    await fs.writeFile(path.join(root, 'client.lua'), [
      'SetNuiFocus(true, true)',
      "AddEventHandler('onResourceStop', function(resourceName)",
      "  if resourceName == GetCurrentResourceName() then print('no focus cleanup here') end",
      'end)',
      'SetNuiFocus(false, false)',
    ].join('\n'))
    const tool = findTool('audit_fivem_nui')
    assert.ok(tool)
    const result = await runTool(tool, { path: root }, {
      workspace: root, signal: new AbortController().signal, onOutput() {},
    })
    assert.match(result.text, /fivem.nui.resource-stop-cleanup/)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('FiveM NUI callback response audit handles CRLF source offsets', () => {
  const source = [
    '-- preceding comment',
    'local function unrelatedHelper()',
    '  print("not a callback response")',
    'end',
    "RegisterNUICallback('nestedOnly', function(data, cb)",
    '  local function deferredResponse()',
    '    cb({ ok = true })',
    '  end',
    '  SaveProfile(data)',
    'end)',
  ].join('\r\n')
  const report = auditFiveMNui(source, 'client.lua')
  assert.deepEqual(report.callbacks.map(item => [item.name, item.responds]), [['nestedOnly', false]])
  assert.ok(report.findings.some(item => item.rule === 'fivem.nui.callback-response'))
})
