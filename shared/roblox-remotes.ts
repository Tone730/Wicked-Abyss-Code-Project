import { maskLuaStrings, stripLuaComments } from './game-project'

export type RobloxRemoteOperation = 'OnServerEvent' | 'OnServerInvoke' | 'FireServer' | 'InvokeServer' | 'OnClientEvent' | 'OnClientInvoke' | 'FireClient' | 'FireAllClients' | 'InvokeClient'
export interface RobloxRemoteSourceFile { path: string; source: string }
export interface RobloxRemoteContract {
  name: string
  kind?: 'RemoteEvent' | 'RemoteFunction'
  declarations: Array<{ file: string; line: number; kind: 'RemoteEvent' | 'RemoteFunction' }>
  operations: Array<{ file: string; line: number; operation: RobloxRemoteOperation }>
  findings: Array<{ severity: 'review' | 'warning'; message: string }>
}
const operations: RobloxRemoteOperation[] = ['OnServerEvent','OnServerInvoke','FireServer','InvokeServer','OnClientEvent','OnClientInvoke','FireClient','FireAllClients','InvokeClient']

/** Heuristic cross-file matcher for literal Roblox remotes; no scripts are executed. */
export function analyzeRobloxRemoteContracts(files: RobloxRemoteSourceFile[]): RobloxRemoteContract[] {
  const contracts = new Map<string, RobloxRemoteContract>()
  const ensure = (name: string) => {
    let item = contracts.get(name)
    if (!item) { item = { name, declarations: [], operations: [], findings: [] }; contracts.set(name, item) }
    return item
  }
  for (const file of files) {
    const lines = stripLuaComments(file.source).split(/\r?\n/)
    const aliases = new Map<string, string>()
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!
      const create = line.match(/\blocal\s+([A-Za-z_]\w*)\s*=\s*Instance\.new\s*\(\s*['"](RemoteEvent|RemoteFunction)['"]\s*\)/)
      if (create) {
        const variable = create[1]!
        const kind = create[2] as 'RemoteEvent' | 'RemoteFunction'
        const nameLine = lines.slice(i, Math.min(lines.length, i + 5)).join('\n')
        const explicitName = nameLine.match(new RegExp('\\b' + variable + '\\.Name\\s*=\\s*[\\x27"]([^\\x27"]+)[\\x27"]'))
        if (explicitName) {
          aliases.set(variable, explicitName[1]!)
          const item = ensure(explicitName[1]!)
          item.kind ??= kind
          item.declarations.push({ file: file.path, line: i + 1, kind })
        }
      }
      const wait = line.match(/\blocal\s+([A-Za-z_]\w*)\s*=\s*[\w.:]+\s*:\s*(?:WaitForChild|FindFirstChild)\s*\(\s*['"]([^'"]+)['"]\s*\)/)
      if (wait) aliases.set(wait[1]!, wait[2]!)
    }
    const operationLines = maskLuaStrings(lines.join('\n')).split(/\r?\n/)
    for (let i = 0; i < operationLines.length; i++) {
      const line = operationLines[i]!
      for (const [variable, name] of aliases) {
        for (const operation of operations) {
          const operationPattern = new RegExp('\\b' + variable + '\\s*[:.]\\s*' + operation + '\\b')
          if (operationPattern.test(line)) {
            ensure(name).operations.push({ file: file.path, line: i + 1, operation })
          }
        }
      }
    }
  }
  for (const item of contracts.values()) {
    const has = (...names: RobloxRemoteOperation[]) => item.operations.some(op => names.includes(op.operation))
    const eventOperations: RobloxRemoteOperation[] = ['OnServerEvent', 'FireServer', 'OnClientEvent', 'FireClient', 'FireAllClients']
    const functionOperations: RobloxRemoteOperation[] = ['OnServerInvoke', 'InvokeServer', 'OnClientInvoke', 'InvokeClient']
    const declaredKinds = [...new Set(item.declarations.map(declaration => declaration.kind))]
    if (declaredKinds.length > 1) {
      item.findings.push({ severity: 'warning', message: 'The same literal remote name is declared as both RemoteEvent and RemoteFunction; verify the client and server agree on one instance type.' })
    }
    if (item.kind === 'RemoteEvent' && item.operations.some(operation => functionOperations.includes(operation.operation))) {
      item.findings.push({ severity: 'review', message: 'RemoteEvent is used with RemoteFunction-only APIs (OnServerInvoke, InvokeServer, OnClientInvoke, or InvokeClient).' })
    }
    if (item.kind === 'RemoteFunction' && item.operations.some(operation => eventOperations.includes(operation.operation))) {
      item.findings.push({ severity: 'review', message: 'RemoteFunction is used with RemoteEvent-only APIs (OnServerEvent, FireServer, OnClientEvent, FireClient, or FireAllClients).' })
    }
    if (has('FireServer','InvokeServer') && !has('OnServerEvent','OnServerInvoke')) item.findings.push({ severity:'review', message:'Client sends to this remote, but no matching server listener was found in the scanned files.' })
    if (has('FireClient','FireAllClients','InvokeClient') && !has('OnClientEvent','OnClientInvoke')) item.findings.push({ severity:'review', message:'Server sends to this remote, but no matching client listener was found in the scanned files.' })
    if (has('OnServerEvent','OnServerInvoke') && !has('FireServer','InvokeServer')) item.findings.push({ severity:'warning', message:'Server listener found without a matching client send in the scanned files; the client may be dynamically generated or omitted.' })
    if (item.declarations.length > 1) item.findings.push({ severity:'warning', message:'Multiple literal declarations share this remote name; verify they are intentional and refer to the same instance.' })
  }
  return [...contracts.values()].sort((a,b)=>a.name.localeCompare(b.name))
}
