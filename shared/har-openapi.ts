export interface HarOpenApiResult {
  openapi: '3.0.3'
  info: { title: string; version: '0.1.0'; description: string }
  servers: { url: string }[]
  paths: Record<string, Record<string, unknown>>
  tags: { name: string }[]
}

export interface HarAnalysis {
  spec: HarOpenApiResult
  entriesRead: number
  operations: number
  skipped: number
  hosts: string[]
  warnings: string[]
}

const METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options'])
const SENSITIVE = /^(authorization|proxy-authorization|cookie|set-cookie|token|access_token|refresh_token|api[_-]?key|password|passwd|secret|session|signature|sig)$/i
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i
const LONG_ID = /^[a-z0-9_-]{24,}$/i

function safePath(pathname: string): string {
  return pathname.split('/').map(segment => {
    if (/^\d+$/.test(segment) || UUID.test(segment) || LONG_ID.test(segment)) return '{id}'
    return segment.replace(/[{}]/g, '').slice(0, 120)
  }).join('/') || '/'
}

function safeOperationId(method: string, pathname: string): string {
  const slug = pathname.split('/').filter(Boolean).map(part => part === '{id}' ? 'by_id' : part.replace(/[^a-zA-Z0-9]+/g, '_')).filter(Boolean).join('_')
  return (method.toLowerCase() + (slug ? '_' + slug : '_root')).slice(0, 120)
}

function headerValue(headers: unknown, name: string): string | undefined {
  if (!Array.isArray(headers)) return undefined
  const item = headers.find((entry: any) => entry && typeof entry.name === 'string' && entry.name.toLowerCase() === name)
  return item && typeof item.value === 'string' ? item.value.slice(0, 160) : undefined
}

/** Build a conservative OpenAPI draft from HAR metadata. It never replays requests or copies secrets/body samples. */
export function analyzeHarToOpenApi(input: unknown, title = 'Captured API'): HarAnalysis {
  const root = input as any
  if (!root || typeof root !== 'object' || !root.log || !Array.isArray(root.log.entries)) {
    throw new Error('Input is not a valid HAR file: expected log.entries.')
  }
  const entries: unknown[] = root.log.entries
  if (entries.length > 10000) throw new Error('HAR contains more than 10,000 entries; split the capture before analysis.')
  const paths: Record<string, Record<string, any>> = {}
  const hosts = new Set<string>()
  const warnings = new Set<string>()
  let skipped = 0
  for (const raw of entries) {
    const entry = raw as any
    const request = entry?.request
    const response = entry?.response
    if (!request || typeof request.method !== 'string' || typeof request.url !== 'string') { skipped++; continue }
    let url: URL
    try { url = new URL(request.url) } catch { skipped++; continue }
    if (!['http:', 'https:'].includes(url.protocol)) { skipped++; continue }
    const method = request.method.toLowerCase()
    if (!METHODS.has(method)) { skipped++; continue }
    hosts.add(url.origin)
    const route = safePath(url.pathname)
    const pathItem = paths[route] ?? (paths[route] = {})
    if (pathItem[method]) {
      pathItem[method]['x-har-sample-count']++
      continue
    }
    const parameters: any[] = []
    for (const match of route.matchAll(/\{([^}]+)\}/g)) {
      parameters.push({ name: match[1], in: 'path', required: true, schema: { type: 'string' }, description: 'Inferred path placeholder; confirm its meaning.' })
    }
    for (const [name] of url.searchParams) {
      if (SENSITIVE.test(name)) { warnings.add('Sensitive query parameter names were omitted.'); continue }
      if (!parameters.some(p => p.in === 'query' && p.name === name)) {
        parameters.push({ name: name.slice(0, 80), in: 'query', required: false, schema: { type: 'string' } })
      }
    }
    const status = Number.isInteger(response?.status) && response.status >= 100 && response.status <= 599 ? response.status : 200
    const contentType = headerValue(response?.headers, 'content-type')?.split(';')[0]
    const responseContent = contentType ? { [contentType]: { schema: { type: 'object', additionalProperties: true } } } : undefined
    const operation: Record<string, any> = {
      operationId: safeOperationId(method, route),
      summary: method.toUpperCase() + ' ' + route,
      description: 'Generated from HAR request metadata. Review and complete schemas, authentication, and error responses before use.',
      parameters,
      responses: {
        [String(status)]: {
          description: 'Observed response status; response body schema was not inferred.',
          ...(responseContent ? { content: responseContent } : {}),
        },
      },
      'x-har-sample-count': 1,
    }
    if (request.postData) warnings.add('Request body samples were deliberately excluded; define requestBody schemas manually.')
    if (Array.isArray(request.headers) && request.headers.some((h: any) => h && typeof h.name === 'string' && SENSITIVE.test(h.name))) {
      warnings.add('Authentication and cookie headers were excluded.')
    }
    pathItem[method] = operation
  }
  if (hosts.size > 1) warnings.add('Capture contains multiple origins; each origin is listed as a separate server.')
  if (skipped) warnings.add(String(skipped) + ' malformed or unsupported entries were skipped.')
  const sortedPaths: Record<string, Record<string, unknown>> = {}
  for (const key of Object.keys(paths).sort()) sortedPaths[key] = Object.fromEntries(Object.entries(paths[key]).sort(([a], [b]) => a.localeCompare(b)))
  return {
    spec: {
      openapi: '3.0.3',
      info: {
        title: title.trim().slice(0, 120) || 'Captured API',
        version: '0.1.0',
        description: 'Conservative draft generated from HAR metadata. No credentials, request bodies, or response samples are included. Review before use.',
      },
      servers: [...hosts].sort().map(url => ({ url })),
      paths: sortedPaths,
      tags: [],
    },
    entriesRead: entries.length,
    operations: Object.values(sortedPaths).reduce((n, item) => n + Object.keys(item).length, 0),
    skipped,
    hosts: [...hosts].sort(),
    warnings: [...warnings],
  }
}
