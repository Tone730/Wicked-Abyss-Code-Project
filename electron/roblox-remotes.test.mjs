import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeRobloxRemoteContracts } from '../shared/roblox-remotes.ts'

test('matches remote declaration, client send, and server handler across files', () => {
  const result = analyzeRobloxRemoteContracts([
    { path: 'server/Remotes.server.lua', source: "local remote = Instance.new('RemoteEvent')\nremote.Name = 'PurchaseItem'\nremote.OnServerEvent:Connect(function(player, itemId)\nend)\n" },
    { path: 'client/Shop.client.lua', source: "local purchase = ReplicatedStorage:WaitForChild('PurchaseItem')\npurchase:FireServer('sword')\n" },
  ])
  assert.equal(result.length, 1)
  assert.equal(result[0]?.kind, 'RemoteEvent')
  assert.equal(result[0]?.declarations.length, 1)
  assert.deepEqual(result[0]?.findings, [])
  assert.deepEqual(result[0]?.operations.map(x => x.operation).sort(), ['FireServer', 'OnServerEvent'])
})

test('flags unmatched client and server remote operations', () => {
  const result = analyzeRobloxRemoteContracts([
    { path: 'client/a.client.lua', source: "local x = ReplicatedStorage:WaitForChild('OnlyClient')\nx:FireServer()\n" },
    { path: 'server/b.server.lua', source: "local y = ReplicatedStorage:WaitForChild('OnlyServer')\ny:FireClient(player)\n" },
  ])
  assert.ok(result.find(x => x.name === 'OnlyClient')?.findings.some(x => x.message.includes('no matching server listener')))
  assert.ok(result.find(x => x.name === 'OnlyServer')?.findings.some(x => x.message.includes('no matching client listener')))
})

test('ignores commented remote calls and reports duplicate declarations', () => {
  const result = analyzeRobloxRemoteContracts([
    { path: 'server/a.lua', source: "local r = Instance.new('RemoteFunction')\nr.Name = 'GetData'\n-- r.OnServerInvoke = function() end\nr.OnServerInvoke = function() end\n" },
    { path: 'server/b.lua', source: "local r = Instance.new('RemoteFunction')\nr.Name = 'GetData'\nr.OnServerInvoke = function() end\n" },
  ])
  const item = result[0]
  assert.equal(item?.declarations.length, 2)
  assert.ok(item?.findings.some(x => x.message.includes('Multiple literal declarations')))
  assert.equal(item?.operations.length, 2)
})

test('flags RemoteEvent and RemoteFunction API mismatches', () => {
  const eventMismatch = analyzeRobloxRemoteContracts([
    { path: 'server/events.server.lua', source: "local r = Instance.new('RemoteEvent')\nr.Name = 'WrongEventApi'\nr.OnServerInvoke = function() return true end\n" },
    { path: 'client/events.client.lua', source: "local r = ReplicatedStorage:WaitForChild('WrongEventApi')\nr:InvokeServer()\n" },
  ])
  assert.ok(eventMismatch[0]?.findings.some(x => x.message.includes('RemoteEvent-only') || x.message.includes('RemoteFunction-only')))

  const functionMismatch = analyzeRobloxRemoteContracts([
    { path: 'server/functions.server.lua', source: "local r = Instance.new('RemoteFunction')\nr.Name = 'WrongFunctionApi'\nr.OnServerEvent:Connect(function() end)\n" },
    { path: 'client/functions.client.lua', source: "local r = ReplicatedStorage:WaitForChild('WrongFunctionApi')\nr:FireServer()\n" },
  ])
  assert.ok(functionMismatch[0]?.findings.some(x => x.message.includes('RemoteFunction is used with RemoteEvent-only APIs')))
})

test('reports conflicting declaration kinds for the same literal remote name', () => {
  const result = analyzeRobloxRemoteContracts([
    { path: 'server/a.lua', source: "local a = Instance.new('RemoteEvent')\na.Name = 'SharedName'\n" },
    { path: 'server/b.lua', source: "local b = Instance.new('RemoteFunction')\nb.Name = 'SharedName'\n" },
  ])
  assert.ok(result[0]?.findings.some(x => x.message.includes('declared as both RemoteEvent and RemoteFunction')))
})

test('matches exact remote identifiers with optional member-access whitespace', () => {
  const result = analyzeRobloxRemoteContracts([
    { path: 'client/shop.client.lua', source: "local remote = ReplicatedStorage:WaitForChild('PurchaseItem')\nmyremote:FireServer('false-positive')\nremote : FireServer('valid')\n" },
  ])
  const item = result.find(x => x.name === 'PurchaseItem')
  assert.deepEqual(item?.operations.map(x => x.operation), ['FireServer'])
  assert.deepEqual(item?.operations.map(x => x.line), [3])
})


test('ignores remote API text inside quoted and long-bracket Lua strings', () => {
  const result = analyzeRobloxRemoteContracts([
    {
      path: 'client/shop.client.lua',
      source: [
        "local remote = ReplicatedStorage:WaitForChild('PurchaseItem')",
        'local quoted = "remote:FireServer()"',
        'local block = [[',
        'remote:FireServer()',
        ']]',
        'remote:FireServer()',
      ].join('\\n'),
    },
  ])
  const item = result.find(x => x.name === 'PurchaseItem')
  assert.deepEqual(item?.operations.map(x => x.operation), ['FireServer'])
  assert.deepEqual(item?.operations.map(x => x.line), [6])
})
