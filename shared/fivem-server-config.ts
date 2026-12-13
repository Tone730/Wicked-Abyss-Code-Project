export interface FiveMServerConfigAudit {
  resources: Array<{ name: string; command: 'ensure' | 'start'; line: number }>
  execFiles: Array<{ path: string; line: number }>
  findings: Array<{ severity: 'error' | 'warning' | 'review'; line: number; rule: string; message: string }>
}

export function stripFiveMConfigComments(source: string): string {
  return source.split(/\r?\n/).map(line => {
    let quote: "'" | '"' | null = null
    for (let i = 0; i < line.length; i++) {
      const char = line[i]!
      if (quote) {
        if (char === '\\') i++
        else if (char === quote) quote = null
      } else if (char === "'" || char === '"') quote = char
      else if (char === '#' || (char === '/' && line[i + 1] === '/')) return line.slice(0, i)
    }
    return line
  }).join('\n')
}

/** Static review only. Secret values are never included in the returned report. */
export function auditFiveMServerConfig(source: string, installedResources?: Iterable<string>): FiveMServerConfigAudit {
  const lines = stripFiveMConfigComments(source).split(/\r?\n/)
  const resources: FiveMServerConfigAudit['resources'] = []
  const execFiles: FiveMServerConfigAudit['execFiles'] = []
  const findings: FiveMServerConfigAudit['findings'] = []
  const add = (line: number, rule: string, message: string, severity: FiveMServerConfigAudit['findings'][number]['severity'] = 'review') => findings.push({ severity, line, rule, message })
  const known = installedResources ? new Set([...installedResources].map(name => name.toLowerCase())) : null
  const builtins = new Set(['monitor','chat','spawnmanager','sessionmanager','mapmanager','basic-gamemode','hardcap','rconlog','baseevents','playernames'])
  const singleton = new Map<string, number[]>()
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim()
    const match = line.match(/^([a-z_][a-z0-9_]*)\s+(?:"([^"]*)"|'([^']*)'|(\S+))/i)
    if (!match) continue
    let command = match[1]!.toLowerCase(), value = match[2] ?? match[3] ?? match[4] ?? ''
    const lineNo = i + 1
    if (command === 'set' || command === 'setr' || command === 'sets') {
      const setting = line.match(/^set(?:r|s)?\\s+([a-z_][a-z0-9_]*)\\s+(?:\"([^\"]*)\"|'([^']*)'|(\\S+))/i)
      if (setting) { command = setting[1]!.toLowerCase(); value = setting[2] ?? setting[3] ?? setting[4] ?? '' }
    }
    const locations = singleton.get(command) ?? []
    locations.push(lineNo); singleton.set(command, locations)
    if (command === 'ensure' || command === 'start') {
      resources.push({ name: value, command, line: lineNo })
      if (known && value && !value.startsWith('[') && !known.has(value.toLowerCase()) && !builtins.has(value.toLowerCase())) add(lineNo, 'fivem.cfg.resource-missing', 'Started resource "' + value + '" was not found in the bounded local resources scan; verify its folder name and installation.')
    }
    if (command === 'exec') {
      if (value) execFiles.push({ path: value, line: lineNo })
      else add(lineNo, 'fivem.cfg.exec-empty', 'exec command has no configuration path.', 'error')
    }
    if (/^(sv_licensekey|sv_tebexsecret|steam_webapikey|mysql_connection_string|mysql_connectionstring)$/.test(command) && value && !/^\$\{?[A-Z0-9_]+\}?$/i.test(value)) add(lineNo, 'fivem.cfg.secret-inline', 'Sensitive setting "' + command + '" appears to contain an inline value; move it to a protected environment variable or secret store.', 'warning')
    if (command === 'sv_scripthookallowed' && /^(1|true|yes)$/i.test(value)) add(lineNo, 'fivem.cfg.scripthook', 'sv_scriptHookAllowed is enabled; disable it on public servers unless a controlled trusted use case requires it.', 'warning')
    if (command === 'sv_endpointprivacy' && /^(0|false|no)$/i.test(value)) add(lineNo, 'fivem.cfg.endpoint-privacy', 'Endpoint privacy is explicitly disabled; review whether player endpoint addresses should be hidden.', 'warning')
    if (command === 'sv_maxclients') {
      const n = Number(value)
      if (!Number.isInteger(n) || n < 1 || n > 2048) add(lineNo, 'fivem.cfg.maxclients', 'sv_maxclients must be an integer from 1 through 2048.', 'error')
    }
    if (command === 'sv_purelevel') {
      const n = Number(value)
      if (!Number.isInteger(n) || n < 0 || n > 2) add(lineNo, 'fivem.cfg.pure-level', 'sv_pureLevel should be an integer from 0 through 2; verify the intended asset integrity policy.', 'warning')
    }
    if (command === 'endpoint_add_tcp' || command === 'endpoint_add_udp') {
      const port = value.match(/:(\d+)$/)?.[1]
      if (!port || Number(port) < 1 || Number(port) > 65535) add(lineNo, 'fivem.cfg.endpoint-port', 'Endpoint declaration should end with a valid port from 1 through 65535.', 'error')
    }
  }
  for (const [command, locations] of singleton) {
    if (['sv_hostname','sv_maxclients','sv_licensekey','sv_tebexsecret','onesync','sv_endpointprivacy'].includes(command) && locations.length > 1) add(locations[1]!, 'fivem.cfg.duplicate-setting', 'Setting "' + command + '" is declared more than once; later values may override earlier values.', 'warning')
  }
  const started = new Map<string, number>()
  for (const item of resources) {
    const key = item.name.toLowerCase(), first = started.get(key)
    if (first !== undefined) add(item.line, 'fivem.cfg.duplicate-resource', 'Resource "' + item.name + '" is started more than once (first declared on line ' + first + ').', 'warning')
    else started.set(key, item.line)
  }
  return { resources, execFiles, findings }
}
