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
    const count = Math.max(3, Math.min(24, Math.floor(segments / 2)))
    for (let step = 0; step < count; step++) {
      const z0 = -halfH + (height * step / count)
      const z1 = -halfH + (height * (step + 1) / count)
      const y0 = -halfD + (depth * step / count)
      const y1 = -halfD + (depth * (step + 1) / count)
      const base = vertices.length
      ;[[-halfW,y0,z0],[halfW,y0,z0],[halfW,y1,z0],[-halfW,y1,z0],[-halfW,y0,z1],[halfW,y0,z1],[halfW,y1,z1],[-halfW,y1,z1]].forEach(point => addVertex(...point as [number,number,number]))
      const o = base
      faces.push([o+1,o+4,o+3,o+2],[o+5,o+6,o+7,o+8],[o+1,o+2,o+6,o+5],[o+2,o+3,o+7,o+6],[o+3,o+4,o+8,o+7],[o+4,o+1,o+5,o+8])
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
    const rings: number[][] = []
    for (let lat = 0; lat <= latitude; lat++) {
      const phi = Math.PI * lat / latitude
      const ring: number[] = []
      for (let lon = 0; lon < segments; lon++) {
        const theta = 2 * Math.PI * lon / segments
        const rough = options.shape === 'low_poly_rock' ? 0.82 + 0.18 * Math.sin((lat + 1) * 12.9898 + (lon + 1) * 78.233) : 1\n        ring.push(addVertex(halfW * rough * Math.sin(phi) * Math.cos(theta), halfD * rough * Math.sin(phi) * Math.sin(theta), halfH * rough * Math.cos(phi)))
      }
      rings.push(ring)
    }
    for (let lat = 0; lat < latitude; lat++) {
      for (let lon = 0; lon < segments; lon++) {
        const next = (lon + 1) % segments
        faces.push([rings[lat]![lon]!, rings[lat]![next]!, rings[lat + 1]![next]!, rings[lat + 1]![lon]!])
      }
    }
  } else {
    throw new Error('Unsupported mesh shape.')
  }

  const obj = [
    '# Generated by Wicked AI — editable Wavefront OBJ',
    `mtllib ${name}.mtl`,
    `o ${name}`,
    ...vertices.map(([x,y,z]) => `v ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`),
    'usemtl WickedDefault',
    ...faces.map(face => `f ${face.join(' ')}`),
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

export function validateObj(source: string): { vertices: number; faces: number; errors: string[] } {
  const errors: string[] = []
  let vertices = 0
  let faces = 0
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim()
    if (!line || line.startsWith('#')) continue
    const parts = line.split(/\s+/)
    if (parts[0] === 'v') {
      if (parts.length < 4 || parts.slice(1,4).some(value => !Number.isFinite(Number(value)))) errors.push(`Line ${i + 1}: invalid vertex.`)
      else vertices++
    } else if (parts[0] === 'f') {
      if (parts.length < 4) { errors.push(`Line ${i + 1}: face needs at least 3 vertices.`); continue }
      const indices = parts.slice(1).map(part => Number(part.split('/')[0]))
      if (indices.some(index => !Number.isInteger(index) || index === 0 || Math.abs(index) > vertices)) errors.push(`Line ${i + 1}: face references an invalid vertex index.`)
      else faces++
    }
  }
  if (!vertices) errors.push('No vertices found.')
  if (!faces) errors.push('No faces found.')
  return { vertices, faces, errors }
}
