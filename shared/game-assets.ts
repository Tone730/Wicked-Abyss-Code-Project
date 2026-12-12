export type GameMeshShape = 'box' | 'cylinder' | 'cone' | 'sphere' | 'torus' | 'plane' | 'stairs' | 'low_poly_rock'

export interface GameMeshOptions {
  shape: GameMeshShape
  width?: number
  depth?: number
  height?: number
  segments?: number
  name?: string
}

export interface GameMeshFiles {
  obj: string
  mtl: string
  vertices: number
  faces: number
}

export function generateGameMesh(options: GameMeshOptions): GameMeshFiles {
  const width = options.width ?? 1
  const depth = options.depth ?? width
  const height = options.height ?? width
  const segments = Math.floor(options.segments ?? 24)
  if (![width, depth, height].every(value => Number.isFinite(value) && value > 0 && value <= 10_000)) throw new Error('Mesh dimensions must be finite values greater than 0 and at most 10000.')
  if (!Number.isInteger(segments) || segments < 6 || segments > 96) throw new Error('Segments must be an integer from 6 to 96.')
  const name = (options.name ?? 'WickedGameAsset').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'WickedGameAsset'
  const vertices: Array<[number, number, number]> = []
  const faces: number[][] = []
  const addVertex = (x: number, y: number, z: number) => { vertices.push([x, y, z]); return vertices.length }
  const halfW = width / 2
  const halfD = depth / 2
  const halfH = height / 2

  if (options.shape === 'box') {
    const points: Array<[number, number, number]> = [
      [-halfW,-halfD,-halfH],[halfW,-halfD,-halfH],[halfW,halfD,-halfH],[-halfW,halfD,-halfH],
      [-halfW,-halfD,halfH],[halfW,-halfD,halfH],[halfW,halfD,halfH],[-halfW,halfD,halfH],
    ]
    points.forEach(point => addVertex(...point))
    faces.push([1,4,3,2],[5,6,7,8],[1,2,6,5],[2,3,7,6],[3,4,8,7],[4,1,5,8])
  } else if (options.shape === 'cylinder' || options.shape === 'cone') {
    const bottom: number[] = []
    const top: number[] = []
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2
      bottom.push(addVertex(Math.cos(angle) * halfW, Math.sin(angle) * halfD, -halfH))
      if (options.shape === 'cylinder') top.push(addVertex(Math.cos(angle) * halfW, Math.sin(angle) * halfD, halfH))
    }
    if (options.shape === 'cone') {
      const tip = addVertex(0, 0, halfH)
      for (let i = 0; i < segments; i++) faces.push([bottom[i]!, bottom[(i + 1) % segments]!, tip])
    } else {
      for (let i = 0; i < segments; i++) {
        const next = (i + 1) % segments
        faces.push([bottom[i]!, bottom[next]!, top[next]!, top[i]!])
      }
    }
    faces.push([...bottom].reverse())
    if (options.shape === 'cylinder') faces.push(top)
  } else if (options.shape === 'plane') {
    addVertex(-halfW, -halfD, 0); addVertex(halfW, -halfD, 0); addVertex(halfW, halfD, 0); addVertex(-halfW, halfD, 0)
    faces.push([1, 2, 3, 4])
  } else if (options.shape === 'stairs') {
    // A single closed extruded stair profile avoids overlapping boxes and hidden internal faces.
    const count = Math.max(3, Math.min(24, Math.floor(segments / 2)))
    const profile: Array<[number, number]> = [[-halfD, -halfH], [halfD, -halfH], [halfD, halfH]]
    for (let step = count - 1; step >= 0; step--) {
      const y = -halfD + depth * step / count
      const zTop = -halfH + height * (step + 1) / count
      const zBottom = -halfH + height * step / count
      profile.push([y, zTop])
      // The final bottom point is the profile's first vertex; do not duplicate it.
      if (step > 0) profile.push([y, zBottom])
    }
    const left: number[] = []
    const right: number[] = []
    for (const [y, z] of profile) {
      left.push(addVertex(-halfW, y, z))
      right.push(addVertex(halfW, y, z))
    }
    // Keep the concave end caps as polygons; a simple fan would cross the stair notches.
    faces.push([...left].reverse(), [...right])
    for (let i = 0; i < profile.length; i++) {
      const next = (i + 1) % profile.length
      faces.push([left[i]!, right[i]!, right[next]!, left[next]!])
    }
  } else if (options.shape === 'torus') {
    const majorSegments = segments
    const minorSegments = Math.max(6, Math.floor(segments / 2))
    const radius = Math.min(halfW, halfD) * 0.62
    const tube = Math.min(halfW, halfD, halfH) * 0.22
    const rings: number[][] = []
    for (let major = 0; major < majorSegments; major++) {
      const u = 2 * Math.PI * major / majorSegments
      const ring: number[] = []
      for (let minor = 0; minor < minorSegments; minor++) {
        const v = 2 * Math.PI * minor / minorSegments
        const radial = radius + tube * Math.cos(v)
        ring.push(addVertex(radial * Math.cos(u), radial * Math.sin(u), tube * Math.sin(v)))
      }
      rings.push(ring)
    }
    for (let major = 0; major < majorSegments; major++) for (let minor = 0; minor < minorSegments; minor++) {
      const nextMajor = (major + 1) % majorSegments
      const nextMinor = (minor + 1) % minorSegments
      faces.push([rings[major]![minor]!, rings[nextMajor]![minor]!, rings[nextMajor]![nextMinor]!, rings[major]![nextMinor]!])
    }
  } else if (options.shape === 'sphere' || options.shape === 'low_poly_rock') {
    const latitude = Math.max(6, Math.floor(segments / 2))
    const roughness = (lat: number, lon: number) => options.shape === 'low_poly_rock'
      ? 0.82 + 0.18 * Math.sin((lat + 1) * 12.9898 + (lon + 1) * 78.233)
      : 1
    const north = addVertex(0, 0, halfH)
    const rings: number[][] = []
    for (let lat = 1; lat < latitude; lat++) {
      const phi = Math.PI * lat / latitude
      const ring: number[] = []
      for (let lon = 0; lon < segments; lon++) {
        const theta = 2 * Math.PI * lon / segments
        const rough = roughness(lat, lon)
        ring.push(addVertex(halfW * rough * Math.sin(phi) * Math.cos(theta), halfD * rough * Math.sin(phi) * Math.sin(theta), halfH * rough * Math.cos(phi)))
      }
      rings.push(ring)
    }
    const south = addVertex(0, 0, -halfH)
    const first = rings[0]!
    const last = rings[rings.length - 1]!
    for (let lon = 0; lon < segments; lon++) {
      const next = (lon + 1) % segments
      faces.push([north, first[lon]!, first[next]!])
      faces.push([last[lon]!, south, last[next]!])
    }
    for (let lat = 0; lat < rings.length - 1; lat++) {
      for (let lon = 0; lon < segments; lon++) {
        const next = (lon + 1) % segments
        faces.push([rings[lat]![lon]!, rings[lat]![next]!, rings[lat + 1]![next]!, rings[lat + 1]![lon]!])
      }
    }

  } else {
    throw new Error('Unsupported mesh shape.')
  }

  const min = [0, 1, 2].map(axis => Math.min(...vertices.map(vertex => vertex[axis]!)))
  const max = [0, 1, 2].map(axis => Math.max(...vertices.map(vertex => vertex[axis]!)))
  const textureCoordinates: string[] = []
  const normals: string[] = []
  const objFaces: string[] = []
  for (const face of faces) {
    const points = face.map(index => vertices[index - 1]!)
    let nx = 0, ny = 0, nz = 0
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!, b = points[(i + 1) % points.length]!
      nx += (a[1] - b[1]) * (a[2] + b[2])
      ny += (a[2] - b[2]) * (a[0] + b[0])
      nz += (a[0] - b[0]) * (a[1] + b[1])
    }
    const length = Math.hypot(nx, ny, nz) || 1
    nx /= length; ny /= length; nz /= length
    const normalIndex = normals.length + 1
    normals.push(`vn ${nx.toFixed(6)} ${ny.toFixed(6)} ${nz.toFixed(6)}`)
    const dropAxis = Math.abs(nx) >= Math.abs(ny) && Math.abs(nx) >= Math.abs(nz) ? 0 : Math.abs(ny) >= Math.abs(nz) ? 1 : 2
    const axes = [0, 1, 2].filter(axis => axis !== dropAxis)
    const textureIndices = points.map(point => {
      const uAxis = axes[0]!, vAxis = axes[1]!
      const uRange = max[uAxis]! - min[uAxis]! || 1
      const vRange = max[vAxis]! - min[vAxis]! || 1
      const u = (point[uAxis]! - min[uAxis]!) / uRange
      const v = (point[vAxis]! - min[vAxis]!) / vRange
      textureCoordinates.push(`vt ${u.toFixed(6)} ${v.toFixed(6)}`)
      return textureCoordinates.length
    })
    objFaces.push(`f ${face.map((vertex, index) => `${vertex}/${textureIndices[index]}/${normalIndex}`).join(' ')}`)
  }
  const obj = [
    '# Generated by Wicked AI — editable Wavefront OBJ',
    `mtllib ${name}.mtl`,
    `o ${name}`,
    ...vertices.map(([x,y,z]) => `v ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`),
    ...textureCoordinates,
    ...normals,
    'usemtl WickedDefault',
    's off',
    ...objFaces,
    '',
  ].join('\n')
  const mtl = [
    '# Wicked AI neutral material starter',
    'newmtl WickedDefault',
    'Ka 0.100000 0.100000 0.100000',
    'Kd 0.720000 0.740000 0.780000',
    'Ks 0.150000 0.150000 0.150000',
    'Ns 32.000000',
    'd 1.000000',
    '',
  ].join('\n')
  return { obj, mtl, vertices: vertices.length, faces: faces.length }
}

export function validateObj(source: string): { vertices: number; faces: number; textureCoordinates: number; normals: number; errors: string[] } {
  const errors: string[] = []
  const positions: Array<[number, number, number]> = []
  let faces = 0
  let textureCoordinates = 0
  let normals = 0
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const validIndex = (raw: string, count: number): number | null => {
    if (!/^-?\d+$/.test(raw)) return null
    const index = Number(raw)
    if (!Number.isSafeInteger(index) || index === 0) return null
    const resolved = index > 0 ? index - 1 : count + index
    return resolved >= 0 && resolved < count ? resolved : null
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim()
    if (!line || line.startsWith('#')) continue
    const parts = line.split(/\s+/)
    if (parts[0] === 'v') {
      const values = parts.slice(1, 4).map(Number)
      if (parts.length < 4 || values.some(value => !Number.isFinite(value))) errors.push(`Line ${i + 1}: invalid vertex.`)
      else positions.push([values[0]!, values[1]!, values[2]!])
    } else if (parts[0] === 'vt') {
      const values = parts.slice(1, 3).map(Number)
      if (parts.length < 3 || values.some(value => !Number.isFinite(value))) errors.push(`Line ${i + 1}: invalid texture coordinate.`)
      else textureCoordinates++
    } else if (parts[0] === 'vn') {
      const values = parts.slice(1, 4).map(Number)
      if (parts.length < 4 || values.some(value => !Number.isFinite(value))) {
        errors.push(`Line ${i + 1}: invalid normal.`)
      } else {
        if (Math.hypot(values[0]!, values[1]!, values[2]!) < 1e-10) errors.push(`Line ${i + 1}: zero-length normal.`)
        normals++
      }
    } else if (parts[0] === 'f') {
      if (parts.length < 4) { errors.push(`Line ${i + 1}: face needs at least 3 vertices.`); continue }
      const vertexRefs: number[] = []
      let invalidReference = false
      for (const token of parts.slice(1)) {
        const refs = token.split('/')
        if (refs.length > 3 || refs[0] === '') { invalidReference = true; continue }
        const vertex = validIndex(refs[0]!, positions.length)
        const texture = refs.length > 1 && refs[1] !== '' ? validIndex(refs[1]!, textureCoordinates) : null
        const normal = refs.length > 2 && refs[2] !== '' ? validIndex(refs[2]!, normals) : null
        if (vertex === null
          || (refs.length > 1 && refs[1] !== '' && texture === null)
          || (refs.length > 2 && refs[2] !== '' && normal === null)
          || (refs.length === 2 && refs[1] === '')
          || (refs.length === 3 && (refs[2] === '' || (refs[1] === '' && refs[2] === '')))) {
          invalidReference = true
        } else vertexRefs.push(vertex)
      }
      if (invalidReference) {
        errors.push(`Line ${i + 1}: face references an invalid vertex index, UV index, or normal index.`)
        continue
      }
      if (new Set(vertexRefs).size !== vertexRefs.length) {
        errors.push(`Line ${i + 1}: face repeats a vertex index.`)
        continue
      }
      // Newell's polygon normal detects zero-area triangles and n-gons without
      // incorrectly rejecting valid concave polygons such as extruded stairs.
      let nx = 0, ny = 0, nz = 0
      for (let j = 0; j < vertexRefs.length; j++) {
        const a = positions[vertexRefs[j]!]!
        const b = positions[vertexRefs[(j + 1) % vertexRefs.length]!]!
        nx += (a[1] - b[1]) * (a[2] + b[2])
        ny += (a[2] - b[2]) * (a[0] + b[0])
        nz += (a[0] - b[0]) * (a[1] + b[1])
      }
      if (Math.hypot(nx, ny, nz) < 1e-10) errors.push(`Line ${i + 1}: face has zero area or degenerate geometry.`)
      else faces++
    }
  }
  if (!positions.length) errors.push('No vertices found.')
  if (!faces) errors.push('No valid faces found.')
  return { vertices: positions.length, faces, textureCoordinates, normals, errors }
}


export interface ObjTransformOptions {
  centerAtOrigin?: boolean
  targetSize?: number
}

export interface ObjTransformReport {
  obj: string
  scale: number
  offset: [number, number, number]
}

/** Center an OBJ on its bounds and/or uniformly scale its largest dimension. */
export function transformObjMesh(source: string, options: ObjTransformOptions = {}): ObjTransformReport {
  const validation = validateObj(source)
  if (validation.errors.length) throw new Error('Cannot transform invalid OBJ: ' + validation.errors.slice(0, 5).join('; '))
  const bounds = analyzeObjBounds(source)
  const targetSize = options.targetSize
  if (targetSize !== undefined && (!Number.isFinite(targetSize) || targetSize <= 0)) throw new Error('Target size must be a positive finite number.')
  const largest = Math.max(...bounds.dimensions)
  if (targetSize !== undefined && largest <= 0) throw new Error('Cannot scale a mesh with zero dimensions.')
  const scale = targetSize === undefined ? 1 : targetSize / largest
  const offset: [number, number, number] = options.centerAtOrigin ? bounds.center.map(value => -value) as [number, number, number] : [0, 0, 0]
  const obj = source.replace(/\r\n?/g, '\n').split('\n').map(raw => {
    const trimmed = raw.trim()
    if (!trimmed || trimmed.startsWith('#')) return raw
    const parts = trimmed.split(/\s+/)
    if (parts[0] !== 'v') return raw
    const point = parts.slice(1, 4).map(Number)
    if (point.length !== 3 || !point.every(Number.isFinite)) throw new Error('Cannot transform OBJ with an invalid vertex.')
    const transformed = point.map((value, axis) => (value + offset[axis]!) * scale)
    return 'v ' + transformed.map(value => Number(value.toFixed(9))).join(' ') + (parts.length > 4 ? ' ' + parts.slice(4).join(' ') : '')
  }).join('\n')
  const result = validateObj(obj)
  if (result.errors.length) throw new Error('Transformed OBJ failed validation: ' + result.errors.slice(0, 5).join('; '))
  return { obj, scale, offset }
}


export interface ObjMaterialReport {
  materialLibraries: string[]
  materialNames: string[]
  materialUsage: Array<{ name: string; faces: number }>
  facesWithoutMaterial: number
  objects: string[]
  groups: string[]
}

/** Summarize OBJ material-library references, material assignments, objects and groups. */
export function analyzeObjMaterials(source: string): ObjMaterialReport {
  const materialLibraries = new Set<string>()
  const materialNames = new Set<string>()
  const usage = new Map<string, number>()
  const objects = new Set<string>()
  const groups = new Set<string>()
  let activeMaterial: string | null = null
  let facesWithoutMaterial = 0
  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const split = line.search(/\s/)
    const directive = split < 0 ? line : line.slice(0, split)
    const value = split < 0 ? '' : line.slice(split).trim()
    if (directive === 'mtllib' && value) for (const name of value.split(/\s+/)) materialLibraries.add(name)
    else if (directive === 'usemtl') activeMaterial = value || null
    else if (directive === 'o' && value) objects.add(value)
    else if (directive === 'g' && value) for (const name of value.split(/\s+/)) groups.add(name)
    else if (directive === 'f') {
      if (activeMaterial) {
        materialNames.add(activeMaterial)
        usage.set(activeMaterial, (usage.get(activeMaterial) ?? 0) + 1)
      } else facesWithoutMaterial++
    }
  }
  return {
    materialLibraries: [...materialLibraries],
    materialNames: [...materialNames],
    materialUsage: [...usage].map(([name, faces]) => ({ name, faces })),
    facesWithoutMaterial,
    objects: [...objects],
    groups: [...groups],
  }
}


export interface MtlMaterial {
  name: string
  properties: Record<string, string[]>
  textureMaps: Array<{ directive: string; value: string }>
}

/** Parse common Wavefront MTL material properties without interpreting texture paths. */
export function analyzeMtlMaterials(source: string): MtlMaterial[] {
  const materials: MtlMaterial[] = []
  let active: MtlMaterial | null = null
  const textureDirectives = new Set(['map_Ka', 'map_Kd', 'map_Ks', 'map_Ns', 'map_d', 'map_Ke', 'map_Bump', 'bump', 'norm', 'disp', 'decal', 'refl'])
  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const split = line.search(/\s/)
    const directive = split < 0 ? line : line.slice(0, split)
    const value = split < 0 ? '' : line.slice(split).trim()
    if (directive === 'newmtl') {
      if (!value) { active = null; continue }
      active = { name: value, properties: {}, textureMaps: [] }
      materials.push(active)
      continue
    }
    if (!active || !value) continue
    if (textureDirectives.has(directive)) active.textureMaps.push({ directive, value })
    else if (['Ka', 'Kd', 'Ks', 'Ke', 'Tf', 'Ns', 'Ni', 'd', 'Tr', 'illum'].includes(directive)) {
      (active.properties[directive] ??= []).push(value)
    }
  }
  return materials
}


export interface MtlTexturePath {
  directive: string
  authoredValue: string
  path: string
}

/** Extract the filename from common MTL map options while preserving paths containing spaces. */
export function parseMtlTexturePath(directive: string, value: string): MtlTexturePath {
  const tokens = value.trim().match(/(?:[^\s"]+|"[^"]*")+/g) ?? []
  const unquote = (token: string) => token.startsWith('"') && token.endsWith('"') ? token.slice(1, -1) : token
  const numericOptions = new Set(['-boost', '-mm', '-o', '-s', '-t', '-texres', '-bm'])
  const counts: Record<string, number> = { '-blendu': 1, '-blendv': 1, '-boost': 1, '-mm': 2, '-o': 3, '-s': 3, '-t': 3, '-texres': 1, '-clamp': 1, '-bm': 1, '-imfchan': 1, '-type': 1, '-cc': 1 }
  let i = 0
  while (i < tokens.length && tokens[i]!.startsWith('-')) {
    const option = tokens[i++]!
    const count = counts[option]
    if (count === undefined) { i--; break }
    let consumed = 0
    while (consumed < count && i < tokens.length) {
      const candidate = unquote(tokens[i]!)
      if (numericOptions.has(option) && !Number.isFinite(Number(candidate))) break
      if (!numericOptions.has(option) && candidate.startsWith('-')) break
      i++
      consumed++
    }
  }
  const filePath = tokens.slice(i).map(unquote).join(' ').trim()
  return { directive, authoredValue: value, path: filePath }
}

export interface ObjUvReport {
  textureCoordinates: number
  faces: number
  corners: number
  cornersWithoutUv: number
  facesWithoutUv: number
  outOfRangeReferences: number
  degenerateUvTriangles: number
  uvBounds: { min: [number, number]; max: [number, number] } | null
  notes: string[]
}

/** Inspect Wavefront per-corner texture coordinates; does not modify or unwrap UVs. */
export function analyzeObjUvs(source: string): ObjUvReport {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const uvs: Array<[number, number]> = []
  const faces: string[][] = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const parts = line.split(/\s+/)
    if (parts[0] === 'vt') {
      const u = Number(parts[1]), v = Number(parts[2])
      if (parts.length < 3 || !Number.isFinite(u) || !Number.isFinite(v)) throw new Error('Invalid texture-coordinate record.')
      uvs.push([u, v])
    } else if (parts[0] === 'f') faces.push(parts.slice(1))
  }
  let corners = 0, cornersWithoutUv = 0, facesWithoutUv = 0, outOfRangeReferences = 0, degenerateUvTriangles = 0
  const used = new Set<number>()
  const resolve = (raw: string): number | null => {
    if (!raw) return null
    const value = Number(raw)
    if (!Number.isInteger(value) || value === 0) throw new Error('Invalid texture-coordinate index.')
    const index = value > 0 ? value - 1 : uvs.length + value
    if (index < 0 || index >= uvs.length) throw new Error('Texture-coordinate index is out of range.')
    return index
  }
  for (const face of faces) {
    const indices = face.map(token => {
      corners++
      const index = resolve(token.split('/')[1] ?? '')
      if (index === null) cornersWithoutUv++
      else used.add(index)
      return index
    })
    if (indices.every(index => index === null)) facesWithoutUv++
    for (let i = 1; i < indices.length - 1; i++) {
      const a = indices[0], b = indices[i], c = indices[i + 1]
      if (a === null || a === undefined || b === null || b === undefined || c === null || c === undefined) continue
      const p = uvs[a]!, q = uvs[b]!, r = uvs[c]!
      const area2 = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
      if (Math.abs(area2) <= 1e-12) degenerateUvTriangles++
    }
  }
  for (const index of used) {
    const uv = uvs[index]!
    if (uv[0] < 0 || uv[0] > 1 || uv[1] < 0 || uv[1] > 1) outOfRangeReferences++
  }
  const coords = [...used].map(index => uvs[index]!)
  const uvBounds = coords.length ? {
    min: [Math.min(...coords.map(uv => uv[0])), Math.min(...coords.map(uv => uv[1]))] as [number, number],
    max: [Math.max(...coords.map(uv => uv[0])), Math.max(...coords.map(uv => uv[1]))] as [number, number],
  } : null
  const notes: string[] = []
  if (!uvs.length) notes.push('No texture-coordinate records were found.')
  if (cornersWithoutUv) notes.push('Some face corners have no UV assignment.')
  if (outOfRangeReferences) notes.push('UVs outside 0..1 may be intentional tiling or atlas coordinates.')
  if (degenerateUvTriangles) notes.push('Zero-area UV triangles can cause texture pinching or missing texels.')
  if (!notes.length) notes.push('No missing, out-of-range, or zero-area UV issues were detected by these checks.')
  return { textureCoordinates: uvs.length, faces: faces.length, corners, cornersWithoutUv, facesWithoutUv, outOfRangeReferences, degenerateUvTriangles, uvBounds, notes }
}


export interface ObjLodLevel {
  ratio: number
  targetTriangles: number
  reductionPercent: number
}
export interface ObjLodReport {
  vertices: number
  faces: number
  triangles: number
  levels: ObjLodLevel[]
  notes: string[]
}

/** Estimate useful LOD triangle budgets; does not alter or decimate the source mesh. */
export function analyzeObjLod(source: string, ratios: number[] = [0.75, 0.5, 0.25, 0.1]): ObjLodReport {
  const checked = validateObj(source)
  if (checked.errors.length) throw new Error('Cannot estimate LOD budgets for invalid OBJ: ' + checked.errors.slice(0, 5).join('; '))
  const triangleCount = source.replace(/\r\n?/g, '\n').split('\n').reduce((total, raw) => {
    const line = raw.trim()
    if (!line.startsWith('f ')) return total
    return total + line.split(/\s+/).length - 3
  }, 0)
  const normalized = [...new Set(ratios)]
  if (!normalized.length || normalized.some(ratio => !Number.isFinite(ratio) || ratio <= 0 || ratio >= 1)) {
    throw new Error('LOD ratios must be unique finite values greater than 0 and less than 1.')
  }
  normalized.sort((a, b) => b - a)
  const levels = normalized.map(ratio => {
    const targetTriangles = Math.max(1, Math.min(triangleCount, Math.round(triangleCount * ratio)))
    return { ratio, targetTriangles, reductionPercent: Number(((1 - targetTriangles / triangleCount) * 100).toFixed(1)) }
  })
  const notes = [
    'Triangle budgets are estimates only; no geometry is generated or removed.',
    'Automatic decimation must preserve silhouette, UV seams, material boundaries, normals, and rig weights; review every generated LOD visually.',
  ]
  if (triangleCount < 100) notes.push('Low triangle count: additional LOD levels may provide little benefit.')
  if (checked.vertices > triangleCount * 3) notes.push('Many vertices relative to triangles: inspect disconnected geometry and unused vertices before decimation.')
  return { vertices: checked.vertices, faces: checked.faces, triangles: triangleCount, levels, notes }
}


export interface ObjCleanupReport {
  obj: string
  mergedVertices: number
  removedFaces: number
}

/** Weld exact duplicate positions, remap face position indices, and drop collapsed faces. */
export function cleanupObjMesh(source: string): ObjCleanupReport {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const remap: number[] = []
  const firstByPosition = new Map<string, number>()
  let mergedVertices = 0
  let removedFaces = 0
  const output: string[] = []
  for (const raw of lines) {
    const trimmed = raw.trim()
    if (!trimmed || trimmed.startsWith('#')) { output.push(raw); continue }
    const parts = trimmed.split(/\s+/)
    if (parts[0] === 'v') {
      const point = parts.slice(1, 4).map(Number)
      if (point.length !== 3 || !point.every(Number.isFinite)) throw new Error('Cannot clean OBJ with an invalid vertex record.')
      const key = point.map(value => Object.is(value, -0) ? '0' : String(value)).join(',')
      const existing = firstByPosition.get(key)
      if (existing !== undefined) { remap.push(existing); mergedVertices++ }
      else {
        const index = remap.length
        firstByPosition.set(key, index)
        remap.push(index)
        output.push(raw)
      }
      continue
    }
    if (parts[0] === 'f') {
      if (parts.length < 4) { removedFaces++; continue }
      const rewritten = parts.slice(1).map(token => {
        const refs = token.split('/')
        if (!/^-?\d+$/.test(refs[0]!)) throw new Error('Cannot clean OBJ with an invalid face position index.')
        const parsed = Number(refs[0])
        const original = parsed > 0 ? parsed - 1 : parsed < 0 ? remap.length + parsed : -1
        if (!Number.isSafeInteger(original) || original < 0 || original >= remap.length) throw new Error('Cannot clean OBJ with an out-of-range face position index.')
        refs[0] = String(remap[original]! + 1)
        return refs.join('/')
      })
      const indices = rewritten.map(token => Number(token.split('/')[0]))
      if (new Set(indices).size < 3) { removedFaces++; continue }
      output.push('f ' + rewritten.join(' '))
      continue
    }
    output.push(raw)
  }
  if (!remap.length) throw new Error('Cannot clean OBJ without valid vertex records.')
  return { obj: output.join('\n'), mergedVertices, removedFaces }
}


export interface ObjBoundsReport {
  vertices: number
  min: [number, number, number]
  max: [number, number, number]
  center: [number, number, number]
  dimensions: [number, number, number]
}

/** Return axis-aligned bounds for valid OBJ vertex records. */
export function analyzeObjBounds(source: string): ObjBoundsReport {
  const checked = validateObj(source)
  if (checked.errors.length) throw new Error(`Cannot inspect bounds of invalid OBJ: ${checked.errors.slice(0, 5).join('; ')}`)
  const min: [number, number, number] = [Infinity, Infinity, Infinity]
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
  let vertices = 0
  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const parts = raw.trim().split(/\s+/)
    if (parts[0] !== 'v') continue
    const point = parts.slice(1, 4).map(Number)
    if (point.length !== 3 || !point.every(Number.isFinite)) continue
    vertices++
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis]!, point[axis]!)
      max[axis] = Math.max(max[axis]!, point[axis]!)
    }
  }
  if (!vertices) throw new Error('OBJ contains no valid vertices.')
  const dimensions: [number, number, number] = [0, 1, 2].map(axis => max[axis]! - min[axis]!) as [number, number, number]
  const center: [number, number, number] = [0, 1, 2].map(axis => (max[axis]! + min[axis]!) / 2) as [number, number, number]
  return { vertices, min, max, center, dimensions }
}


export interface ObjTopologyReport {
  vertices: number
  faces: number
  boundaryEdges: number
  nonManifoldEdges: number
  inconsistentWindingEdges: number
  connectedComponents: number
  isolatedVertices: number
  invalidFaces: number
}

/** Inspect edge sharing and connected components; this is structural, not a full mesh-quality guarantee. */
export function analyzeObjTopology(source: string): ObjTopologyReport {
  const vertices: Array<[number, number, number]> = []
  const faces: number[][] = []
  let invalidFaces = 0
  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const parts = raw.trim().split(/\s+/)
    if (parts[0] === 'v' && parts.length >= 4) {
      const point = parts.slice(1, 4).map(Number)
      if (point.every(Number.isFinite)) vertices.push([point[0]!, point[1]!, point[2]!])
    } else if (parts[0] === 'f' && parts.length >= 4) {
      const refs = parts.slice(1).map(token => token.split('/')[0]!)
      const indices = refs.map(rawIndex => {
        if (!/^-?\d+$/.test(rawIndex)) return -1
        const index = Number(rawIndex)
        return index > 0 ? index - 1 : index < 0 ? vertices.length + index : -1
      })
      if (indices.length >= 3 && indices.every(index => index >= 0 && index < vertices.length) && new Set(indices).size === indices.length) faces.push(indices)
      else invalidFaces++
    } else if (parts[0] === 'f') {
      invalidFaces++
    }
  }
  const edges = new Map<string, { count: number; direction: number }>()
  const adjacency = vertices.map(() => new Set<number>())
  for (const face of faces) {
    for (let i = 0; i < face.length; i++) {
      const from = face[i]!, to = face[(i + 1) % face.length]!
      const low = Math.min(from, to), high = Math.max(from, to)
      const key = `${low}:${high}`
      const edge = edges.get(key) ?? { count: 0, direction: 0 }
      edge.count++
      edge.direction += from === low ? 1 : -1
      edges.set(key, edge)
      adjacency[from]!.add(to)
      adjacency[to]!.add(from)
    }
  }
  let connectedComponents = 0
  let isolatedVertices = 0
  const visited = new Set<number>()
  for (let start = 0; start < vertices.length; start++) {
    if (visited.has(start)) continue
    if (adjacency[start]!.size === 0) { isolatedVertices++; visited.add(start); continue }
    connectedComponents++
    const stack = [start]
    visited.add(start)
    while (stack.length) {
      const current = stack.pop()!
      for (const next of adjacency[current]!) {
        if (!visited.has(next)) { visited.add(next); stack.push(next) }
      }
    }
  }
  return {
    vertices: vertices.length,
    faces: faces.length,
    boundaryEdges: [...edges.values()].filter(edge => edge.count === 1).length,
    nonManifoldEdges: [...edges.values()].filter(edge => edge.count > 2).length,
    inconsistentWindingEdges: [...edges.values()].filter(edge => edge.count === 2 && edge.direction !== 0).length,
    connectedComponents,
    isolatedVertices,
    invalidFaces,
  }
}


/** Build a simple axis-aligned box collision proxy around an OBJ mesh. */
export type CollisionProxyShape = 'box' | 'sphere' | 'cylinder'

export function generateCollisionProxy(source: string, name = 'WickedCollision', shape: CollisionProxyShape = 'box'): GameMeshFiles {
  const checked = validateObj(source)
  if (checked.errors.length) throw new Error(`Cannot build collision proxy from invalid OBJ: ${checked.errors.slice(0, 5).join('; ')}`)
  const points: Array<[number, number, number]> = []
  for (const line of source.replace(/\r\n?/g, '\n').split('\n')) {
    const parts = line.trim().split(/\s+/)
    if (parts[0] !== 'v') continue
    const point = parts.slice(1, 4).map(Number)
    if (point.length === 3 && point.every(Number.isFinite)) points.push([point[0]!, point[1]!, point[2]!])
  }
  if (!points.length) throw new Error('Source OBJ contains no vertices.')
  const min = [0, 1, 2].map(axis => Math.min(...points.map(point => point[axis]!)))
  const max = [0, 1, 2].map(axis => Math.max(...points.map(point => point[axis]!)))
  const center = min.map((value, axis) => (value + max[axis]!) / 2)
  const size = min.map((value, axis) => Math.max(max[axis]! - value, 0.001))
  // Expand curved primitives so their volume conservatively contains every corner of the source AABB.
  // An ellipsoid needs sqrt(3) scaling on all radii; an elliptical cylinder needs sqrt(2) in XY.
  const conservativeSize = shape === 'sphere'
    ? size.map(value => value * Math.sqrt(3))
    : shape === 'cylinder'
      ? [size[0]! * Math.SQRT2, size[1]! * Math.SQRT2, size[2]!]
      : size
  const proxy = generateGameMesh({ shape, width: conservativeSize[0]!, depth: conservativeSize[1]!, height: conservativeSize[2]!, name })
  const obj = proxy.obj.replace(/^v ([^\n]+)$/gm, line => {
    const values = line.slice(2).trim().split(/\s+/).map(Number)
    return `v ${(values[0]! + center[0]!).toFixed(6)} ${(values[1]! + center[1]!).toFixed(6)} ${(values[2]! + center[2]!).toFixed(6)}`
  })
  return { ...proxy, obj }
}

export interface TextureImageMetadata { format: 'PNG' | 'JPEG' | 'DDS' | 'BMP' | 'WebP'; width: number; height: number; bitDepth?: number; colorType?: number; compression?: string; channels?: number }
/** Read common game-texture dimensions from headers without decoding pixel data. */
export function inspectTextureImage(data: Uint8Array): TextureImageMetadata {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const has = (o: number, n: number) => o >= 0 && n >= 0 && o + n <= data.byteLength
  const u32le = (o: number) => view.getUint32(o, true)
  const fail = (): never => { throw new Error('Unsupported, truncated, or malformed texture image header.') }
  if (has(0,26) && [137,80,78,71,13,10,26,10].every((v,i) => data[i] === v)) {
    if (view.getUint32(8,false) !== 13 || String.fromCharCode(...data.slice(12,16)) !== 'IHDR') return fail()
    const width = view.getUint32(16,false), height = view.getUint32(20,false), bitDepth = data[24]!, colorType = data[25]!
    if (!width || !height || ![0,2,3,4,6].includes(colorType) || ![1,2,4,8,16].includes(bitDepth)) return fail()
    return { format:'PNG', width, height, bitDepth, colorType, compression:'PNG' }
  }
  if (has(0,128) && String.fromCharCode(...data.slice(0,4)) === 'DDS ') {
    if (u32le(4) !== 124 || u32le(76) !== 32) return fail()
    const height = u32le(12), width = u32le(16), flags = u32le(80), fourCC = String.fromCharCode(...data.slice(84,88))
    if (!width || !height) return fail()
    return { format:'DDS', width, height, bitDepth:(flags & 4) ? undefined : u32le(88), compression:(flags & 4) ? (fourCC === 'DX10' ? 'DX10' : fourCC.replace(/\0/g,'').trim() || 'FourCC') : 'uncompressed' }
  }
  if (has(0,54) && data[0] === 66 && data[1] === 77) {
    const dib = u32le(14), width = Math.abs(view.getInt32(18,true)), height = Math.abs(view.getInt32(22,true)), bitDepth = view.getUint16(28,true), code = u32le(30)
    if (dib < 40 || !has(14,40) || !width || !height || ![1,4,8,16,24,32].includes(bitDepth)) return fail()
    return { format:'BMP', width, height, bitDepth, compression:code === 0 ? 'BI_RGB' : code === 3 ? 'BI_BITFIELDS' : 'BMP compression ' + code }
  }
  if (has(0,20) && String.fromCharCode(...data.slice(0,4)) === 'RIFF' && String.fromCharCode(...data.slice(8,12)) === 'WEBP') {
    const riffSize = u32le(4)
    if (riffSize < 4 || riffSize + 8 > data.byteLength) return fail()
    const chunk = String.fromCharCode(...data.slice(12,16))
    if (chunk === 'VP8X') {
      if (u32le(16) < 10) return fail()
      const width = 1 + data[24]! + (data[25]! << 8) + (data[26]! << 16)
      const height = 1 + data[27]! + (data[28]! << 8) + (data[29]! << 16)
      if (!width || !height) return fail()
      return { format:'WebP', width, height, compression:'VP8X extended' }
    }
    if (chunk === 'VP8 ' && u32le(16) >= 10 && has(20,10) && data[23] === 157 && data[24] === 1 && data[25] === 42) {
      const width = (view.getUint16(26,true) & 16383), height = (view.getUint16(28,true) & 16383)
      if (!width || !height) return fail()
      return { format:'WebP', width, height, compression:'VP8 lossy' }
    }
    if (chunk === 'VP8L' && u32le(16) >= 5 && has(20,5) && data[20] === 47) {
      const width = 1 + data[21]! + ((data[22]! & 63) << 8)
      const height = 1 + (data[22]! >> 6) + (data[23]! << 2) + ((data[24]! & 15) << 10)
      if (!width || !height) return fail()
      return { format:'WebP', width, height, compression:'VP8L lossless' }
    }
    return fail()
  }
  if (has(0,4) && data[0] === 255 && data[1] === 216) {
    let o = 2
    while (o + 4 <= data.length) {
      if (data[o] !== 255) { o++; continue }
      while (o < data.length && data[o] === 255) o++
      if (o >= data.length) break
      const marker = data[o++]!
      if (marker === 217 || marker === 218) break
      if (marker === 1 || (marker >= 208 && marker <= 215)) continue
      if (!has(o,2)) return fail()
      const length = view.getUint16(o,false)
      if (length < 2 || !has(o,length)) return fail()
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)) {
        if (length < 8) return fail()
        const bitDepth = data[o+2]!, height = view.getUint16(o+3,false), width = view.getUint16(o+5,false), channels = data[o+7]!
        if (!width || !height || !channels) return fail()
        return { format:'JPEG', width, height, bitDepth, channels, compression:marker === 194 ? 'progressive' : 'baseline/extended' }
      }
      o += length
    }
    return fail()
  }
  return fail()
}
export interface ObjUvTransformOptions { scaleU?: number; scaleV?: number; offsetU?: number; offsetV?: number }
export interface ObjUvTransformReport { obj: string; coordinates: number; boundsBefore: { min: [number, number]; max: [number, number] } | null; boundsAfter: { min: [number, number]; max: [number, number] } | null }
/** Apply a global affine scale/offset to every OBJ vt record, preserving seams and allowing intentional tiling outside 0..1. */
export function transformObjUvs(source: string, options: ObjUvTransformOptions = {}): ObjUvTransformReport {
  const scaleU = options.scaleU ?? 1, scaleV = options.scaleV ?? 1, offsetU = options.offsetU ?? 0, offsetV = options.offsetV ?? 0
  if (![scaleU, scaleV, offsetU, offsetV].every(Number.isFinite) || scaleU === 0 || scaleV === 0) throw new Error('UV scales must be finite and non-zero; offsets must be finite.')
  const before: Array<[number, number]> = [], after: Array<[number, number]> = []
  let coordinates = 0
  const lines = source.replace(/\r\n?/g, '\n').split('\n').map(raw => {
    const match = /^(\s*vt\s+)(\S+)\s+(\S+)(.*)$/.exec(raw)
    if (!match) return raw
    const u = Number(match[2]), v = Number(match[3])
    if (!Number.isFinite(u) || !Number.isFinite(v)) throw new Error('Cannot transform invalid OBJ texture-coordinate values.')
    const nextU = u * scaleU + offsetU, nextV = v * scaleV + offsetV
    if (!Number.isFinite(nextU) || !Number.isFinite(nextV)) throw new Error('UV transform produced a non-finite coordinate.')
    before.push([u, v]); after.push([nextU, nextV]); coordinates++
    return match[1] + Number(nextU.toFixed(9)).toString() + ' ' + Number(nextV.toFixed(9)).toString() + match[4]
  })
  if (!coordinates) throw new Error('OBJ contains no texture-coordinate (vt) records.')
  const bounds = (values: Array<[number, number]>) => values.length ? { min:[Math.min(...values.map(p => p[0])),Math.min(...values.map(p => p[1]))] as [number,number], max:[Math.max(...values.map(p => p[0])),Math.max(...values.map(p => p[1]))] as [number,number] } : null
  return { obj: lines.join('\n'), coordinates, boundsBefore: bounds(before), boundsAfter: bounds(after) }
}