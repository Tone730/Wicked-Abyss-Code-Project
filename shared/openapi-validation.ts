export interface OpenApiDiagnostic { severity: 'error' | 'warning'; location: string; message: string }
export interface OpenApiValidation { valid: boolean; version: string | null; operations: number; paths: number; diagnostics: OpenApiDiagnostic[] }
const HTTP_METHODS = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'])
/** Structural, offline validation only; this function never fetches servers or resolves remote references. */
export function validateOpenApiDocument(input: unknown): OpenApiValidation {
  const root = input as any
  const diagnostics: OpenApiDiagnostic[] = []
  const add = (severity: 'error' | 'warning', location: string, message: string) => diagnostics.push({ severity, location, message })
  if (!root || typeof root !== 'object' || Array.isArray(root)) {
    add('error', '$', 'The document root must be a JSON object.')
    return { valid: false, version: null, operations: 0, paths: 0, diagnostics }
  }
  const version = typeof root.openapi === 'string' ? root.openapi : null
  if (!version || !/^3\.(0|1)\.\d+(?:[-+].*)?$/.test(version)) add('error', 'openapi', 'Expected an OpenAPI 3.0.x or 3.1.x version string.')
  if (!root.info || typeof root.info !== 'object' || typeof root.info.title !== 'string' || !root.info.title.trim() || typeof root.info.version !== 'string' || !root.info.version.trim()) {
    add('error', 'info', 'info.title and info.version are required non-empty strings.')
  }
  if (!root.paths || typeof root.paths !== 'object' || Array.isArray(root.paths)) {
    add('error', 'paths', 'paths must be an object.')
    return { valid: false, version, operations: 0, paths: 0, diagnostics }
  }
  const operationIds = new Set<string>()
  let operations = 0
  const pathNames = Object.keys(root.paths)
  for (const route of pathNames) {
    const item = root.paths[route]
    const loc = 'paths.' + route
    if (!route.startsWith('/')) add('error', loc, 'Path keys must begin with /.')
    if (!item || typeof item !== 'object' || Array.isArray(item)) { add('error', loc, 'Path item must be an object.'); continue }
    const routeParams = [...route.matchAll(/\{([^}]+)\}/g)].map(match => match[1])
    const pathLevelParams = Array.isArray(item.parameters) ? item.parameters : []
    for (const parameter of pathLevelParams) {
      if (parameter && parameter.in === 'path' && parameter.required !== true) add('error', loc + '.parameters', 'Path parameter ' + String(parameter.name) + ' must set required: true.')
    }
    for (const [method, operation] of Object.entries(item)) {
      if (['$ref', 'summary', 'description', 'servers', 'parameters'].includes(method)) continue
      if (!HTTP_METHODS.has(method.toLowerCase())) continue
      operations++
      const opLoc = loc + '.' + method
      if (!operation || typeof operation !== 'object' || Array.isArray(operation)) { add('error', opLoc, 'Operation must be an object.'); continue }
      const op = operation as any
      if (typeof op.operationId === 'string' && op.operationId.trim()) {
        if (operationIds.has(op.operationId)) add('error', opLoc + '.operationId', 'operationId must be unique: ' + op.operationId)
        operationIds.add(op.operationId)
      } else add('warning', opLoc + '.operationId', 'Add a stable operationId for SDK generation.')
      if (!op.responses || typeof op.responses !== 'object' || Array.isArray(op.responses) || Object.keys(op.responses).length === 0) {
        add('error', opLoc + '.responses', 'Every operation must define at least one response.')
      }
      const params = Array.isArray(op.parameters) ? op.parameters : []
      const pathParamNames = new Set([...pathLevelParams, ...params].filter((p: any) => p && p.in === 'path').map((p: any) => p.name))
      for (const name of routeParams) {
        if (!pathParamNames.has(name)) add('error', opLoc + '.parameters', 'Missing required path parameter: ' + name)
      }
      for (const parameter of params) {
        if (parameter && parameter.in === 'path' && parameter.required !== true) add('error', opLoc + '.parameters', 'Path parameter ' + String(parameter.name) + ' must set required: true.')
      }
    }
  }
  if (operations === 0) add('warning', 'paths', 'No HTTP operations were found.')
  if (Array.isArray(root.servers)) {
    for (let i = 0; i < root.servers.length; i++) {
      const url = root.servers[i]?.url
      if (typeof url !== 'string' || !url.trim()) add('error', 'servers[' + i + '].url', 'Server URL must be a non-empty string.')
    }
  }
  if (root.components?.securitySchemes && typeof root.components.securitySchemes !== 'object') add('error', 'components.securitySchemes', 'securitySchemes must be an object.')
  return { valid: !diagnostics.some(item => item.severity === 'error'), version, operations, paths: pathNames.length, diagnostics }
}
