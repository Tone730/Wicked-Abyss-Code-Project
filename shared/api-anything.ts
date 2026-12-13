/** API Anything local MCP profile. Creating it never installs or starts the package. */
export function apiAnythingMcpServerConfig() { return { command: 'npx', args: ['-y', 'api-anything', 'mcp'], enabled: true } }
