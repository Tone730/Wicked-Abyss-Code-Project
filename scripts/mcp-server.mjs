#!/usr/bin/env node
/**
 * AbyssCode as an MCP server: expose file/command/git tools to any MCP
 * client (Claude Desktop, Cursor, VS Code, another AbyssCode...).
 *
 * Usage: node scripts/mcp-server.mjs [workspace-dir]
 * Client config example:
 *   { "mcpServers": { "abysscode": { "command": "node",
 *       "args": ["C:/path/to/AbyssCode/scripts/mcp-server.mjs", "C:/my/project"] } } }
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'

const workspace = path.resolve(process.argv[2] ?? process.cwd())

const TOOLS = [
  {
    name: 'read_file', description: 'Read a text file in the workspace.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    run: ({ path: p }) => fs.readFileSync(resolve(p), 'utf8').slice(0, 30000),
  },
  {
    name: 'write_file', description: 'Write a text file in the workspace.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] },
    run: ({ path: p, content }) => {
      const file = resolve(p)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, content)
      return `Wrote ${file}`
    },
  },
  {
    name: 'list_dir', description: 'List a workspace directory.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' } } },
    run: ({ path: p = '.' }) => fs.readdirSync(resolve(p)).join('\n'),
  },
  {
    name: 'run_command', description: 'Run a command in the workspace (no shell).',
    inputSchema: { type: 'object', properties: { command: { type: 'string' }, args: { type: 'array', items: { type: 'string' } } }, required: ['command'] },
    run: ({ command, args = [] }) => new Promise(resolvePromise => {
      const child = spawn(command, args, { cwd: workspace, shell: false, windowsHide: true })
      let out = ''
      child.stdout.on('data', d => { out += d })
      child.stderr.on('data', d => { out += d })
      child.on('error', err => resolvePromise(`Error: ${err.message}`))
      child.on('close', code => resolvePromise(`${out.trim()}\n[exit ${code}]`))
    }),
  },
  {
    name: 'git_status', description: 'git status of the workspace.',
    inputSchema: { type: 'object', properties: {} },
    run: () => TOOLS.find(t => t.name === 'run_command').run({ command: 'git', args: ['status', '--short', '--branch'] }),
  },
]

function resolve(p) {
  const file = path.resolve(workspace, p)
  if (!file.startsWith(workspace)) throw new Error('Path escapes the workspace')
  return file
}

process.stdout.on('error', () => process.exit(0))

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`)
}

const rl = readline.createInterface({ input: process.stdin })
rl.on('line', async line => {
  let message
  try { message = JSON.parse(line) } catch { return }
  const { id, method, params } = message
  if (method === 'initialize') {
    send({
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: params?.protocolVersion ?? '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'abysscode', version: '1.0.0' },
      },
    })
  } else if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools: TOOLS.map(({ run, ...tool }) => tool) } })
  } else if (method === 'tools/call') {
    const tool = TOOLS.find(t => t.name === params?.name)
    if (!tool) {
      send({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool ${params?.name}` } })
      return
    }
    try {
      const text = await tool.run(params.arguments ?? {})
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(text) }] } })
    } catch (error) {
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true } })
    }
  } else if (method === 'ping') {
    send({ jsonrpc: '2.0', id, result: {} })
  } else if (id !== undefined && !method?.startsWith('notifications/')) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown method ${method}` } })
  }
})
