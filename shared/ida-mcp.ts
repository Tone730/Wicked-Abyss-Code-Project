/** Official Hex-Rays IDA MCP stdio profile. Creating this object never installs or starts anything. */
export interface IdaMcpServerConfig {
  command: string
  args: string[]
  enabled: boolean
}

export function officialIdaMcpServerConfig(agent = 'wicked-ai'): IdaMcpServerConfig {
  const safeAgent = agent.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'wicked-ai'
  return {
    command: 'uvx',
    args: ['--exclude-newer=1s', 'ida-mcp', 'stdio', `--agent=${safeAgent}`],
    enabled: true,
  }
}
