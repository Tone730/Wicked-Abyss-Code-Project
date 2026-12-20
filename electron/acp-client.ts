// Harvested from Tone730/WickedCode (wicked/runtime ACP tests — client itself
// was never committed there), implemented for Wicked Abyss: Agent Client
// Protocol (ACP) v2 JSON-RPC client + exact-approval stdio launcher, so
// external ACP agents (Goose, etc.) can be driven from Wicked Abyss.
import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'

export interface AcpMessage { jsonrpc: '2.0'; id?: number | string; method?: string; params?: unknown; result?: unknown; error?: { code: number; message: string } }
export interface AcpTransport {
  send(message: AcpMessage): void
  onMessage(listener: (message: AcpMessage) => void): () => void
  onClose(listener: (reason?: Error) => void): () => void
  close(): void
}
export interface AcpClientOptions {
  requestTimeoutMs?: number
  onNotification?: (method: string, params: unknown) => void
  clientName?: string
}

/** Newline-delimited JSON decoder tolerant of arbitrary chunk boundaries. */
export function createAcpLineDecoder(onMessage: (m: AcpMessage) => void, onInvalid?: (line: string) => void) {
  let buffer = ''
  return (chunk: string) => {
    buffer += chunk
    let idx: number
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim()
      buffer = buffer.slice(idx + 1)
      if (!line) continue
      try { onMessage(JSON.parse(line) as AcpMessage) } catch { onInvalid?.(line) }
    }
  }
}

export class AcpAgentClient {
  capabilities: Record<string, unknown> | null = null
  private seq = 0
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>()
  private initialized = false
  private sessionId: string | null = null
  private offMessage: () => void
  private offClose: () => void

  constructor(private transport: AcpTransport, private opts: AcpClientOptions = {}) {
    this.offMessage = transport.onMessage(m => this.handle(m))
    this.offClose = transport.onClose(reason => this.failAll(reason ?? new Error('ACP transport closed')))
  }
  private handle(m: AcpMessage) {
    if (m.id !== undefined && this.pending.has(Number(m.id))) {
      const p = this.pending.get(Number(m.id))!
      this.pending.delete(Number(m.id)); clearTimeout(p.timer)
      if (m.error) p.reject(new Error(`ACP error ${m.error.code}: ${m.error.message}`))
      else p.resolve(m.result)
      return
    }
    if (m.method) this.opts.onNotification?.(m.method, m.params)
  }
  private failAll(e: Error) {
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(e) }
    this.pending.clear()
  }
  private request(method: string, params: unknown): Promise<unknown> {
    const id = ++this.seq
    const timeout = this.opts.requestTimeoutMs ?? 120_000
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`ACP request timed out: ${method}`)) }, timeout)
      this.pending.set(id, { resolve, reject, timer })
      this.transport.send({ jsonrpc: '2.0', id, method, params })
    })
  }
  async initialize(): Promise<{ protocolVersion: number; [k: string]: unknown }> {
    const result = await this.request('initialize', {
      protocolVersion: 2,
      info: { name: this.opts.clientName ?? 'wicked-abyss', version: '1' },
      capabilities: {},
    }) as { protocolVersion: number; capabilities?: Record<string, unknown> }
    if (result.protocolVersion !== 2) throw new Error(`ACP protocol version mismatch: agent speaks ${result.protocolVersion}, Wicked Abyss speaks 2`)
    this.capabilities = result.capabilities ?? {}
    this.initialized = true
    return result
  }
  async newSession(cwd: string, mcpServers: unknown[] = []): Promise<{ sessionId: string }> {
    if (!this.initialized) throw new Error('Call initialize() before session/new')
    if (!path.isAbsolute(cwd)) throw new Error('ACP session cwd must be an absolute path')
    const result = await this.request('session/new', { cwd, mcpServers }) as { sessionId: string }
    this.sessionId = result.sessionId
    return result
  }
  async prompt(text: string): Promise<unknown> {
    if (!this.sessionId) throw new Error('No ACP session: call newSession() first')
    if (!text.trim()) throw new Error('Prompt must not be empty')
    return this.request('session/prompt', { sessionId: this.sessionId, prompt: [{ type: 'text', text }] })
  }
  async cancel(): Promise<void> {
    if (this.sessionId) this.transport.send({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: this.sessionId } })
  }
  close(): void { this.offMessage(); this.offClose(); this.failAll(new Error('ACP client closed')); this.transport.close() }
}

export interface AcpLaunchSpec { command: string; args: string[]; cwd: string }
/**
 * Launch an ACP agent over stdio with no shell. The approved spec must match
 * the requested spec exactly (command, args, cwd) — approval is per exact
 * command, harvested from WickedCode's launcher contract.
 */
export function launchApprovedAcpAgent(spec: AcpLaunchSpec, approved: AcpLaunchSpec): { transport: AcpTransport; terminate(): void; child: ChildProcess } {
  if (!path.isAbsolute(spec.cwd)) throw new Error('ACP agent cwd must be an absolute path')
  const exact = spec.command === approved.command && spec.cwd === approved.cwd
    && spec.args.length === approved.args.length && spec.args.every((a, i) => a === approved.args[i])
  if (!exact) throw new Error('ACP launch refused: requested command does not match the exact approved command')
  const child = spawn(spec.command, spec.args, { cwd: spec.cwd, shell: false, windowsHide: true })
  const messageListeners = new Set<(m: AcpMessage) => void>()
  const closeListeners = new Set<(reason?: Error) => void>()
  const decode = createAcpLineDecoder(m => { for (const l of messageListeners) l(m) })
  child.stdout?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => decode(chunk))
  child.on('error', e => { for (const l of closeListeners) l(e) })
  child.on('close', () => { for (const l of closeListeners) l() })
  const transport: AcpTransport = {
    send: m => { child.stdin?.write(JSON.stringify(m) + '\n') },
    onMessage: l => { messageListeners.add(l); return () => messageListeners.delete(l) },
    onClose: l => { closeListeners.add(l); return () => closeListeners.delete(l) },
    close: () => { child.stdin?.end() },
  }
  return { transport, child, terminate: () => { child.kill() } }
}
