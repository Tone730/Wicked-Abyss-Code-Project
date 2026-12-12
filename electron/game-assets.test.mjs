import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectTextureImage, transformObjUvs, analyzeMtlMaterials, analyzeObjLod, analyzeObjBounds, analyzeObjMaterials, analyzeObjTopology, analyzeObjUvs, parseMtlTexturePath, cleanupObjMesh, transformObjMesh, generateCollisionProxy, generateGameMesh, validateObj } from '../shared/game-assets.ts'

test('generates valid box, cylinder, cone, and sphere OBJ meshes', () => {
  for (const shape of ['box', 'cylinder', 'cone', 'sphere', 'torus', 'plane', 'stairs', 'low_poly_rock']) {
    const mesh = generateGameMesh({ shape, width: 2, depth: 1.5, height: 3, segments: 24 })
    const checked = validateObj(mesh.obj)
    assert.equal(checked.errors.length, 0, shape)
    assert.equal(checked.vertices, mesh.vertices)
    assert.equal(checked.faces, mesh.faces)
    assert.ok(checked.textureCoordinates > 0, `${shape} has UV coordinates`)
    assert.ok(checked.normals > 0, `${shape} has face normals`)
    assert.match(mesh.obj, /^vt /m)
    assert.match(mesh.obj, /^vn /m)
    assert.match(mesh.obj, /^f \d+\/\d+\/\d+/m)
    assert.match(mesh.obj, /mtllib WickedGameAsset\.mtl/)
    assert.match(mesh.mtl, /newmtl WickedDefault/)
  }
})

test('sphere and rock meshes use single poles without degenerate faces', () => {
  for (const shape of ['sphere', 'low_poly_rock']) {
    const mesh = generateGameMesh({ shape, segments: 24 })
    const vertices = mesh.obj.split('\n').filter(line => line.startsWith('v ')).map(line => line.split(/\s+/).slice(1).map(Number))
    const faces = mesh.obj.split('\n').filter(line => line.startsWith('f ')).map(line => line.split(/\s+/).slice(1).map(token => Number(token.split('/')[0]) - 1))
    for (const face of faces) {
      assert.ok(face.length >= 3)
      const a = vertices[face[0]], b = vertices[face[1]], d = vertices[face[2]]
      assert.ok(a && b && d, `${shape} face references an existing vertex`)
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const ad = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]
      const cross = [ab[1] * ad[2] - ab[2] * ad[1], ab[2] * ad[0] - ab[0] * ad[2], ab[0] * ad[1] - ab[1] * ad[0]]
      assert.ok(Math.hypot(...cross) > 1e-8, `${shape} contains a degenerate face`)
    }
  }
})

test('stair mesh is a single extruded profile with concave end caps', () => {
  const mesh = generateGameMesh({ shape: 'stairs', segments: 24 })
  const faceLines = mesh.obj.split('\n').filter(line => line.startsWith('f '))
  assert.equal(faceLines.length, 4 + 2 * (Math.max(3, Math.min(24, Math.floor(24 / 2)))))
  assert.ok(faceLines.some(line => line.trim().split(/\s+/).length > 10), 'stair end caps retain their concave profile')
})

test('rejects invalid dimensions and segment counts', () => {
  assert.throws(() => generateGameMesh({ shape: 'box', width: 0 }))
  assert.throws(() => generateGameMesh({ shape: 'sphere', segments: 5 }))
})

test('OBJ validator catches malformed vertices and face references', () => {
  const result = validateObj('v 0 0 0\nf 1 2 3')
  assert.ok(result.errors.some(error => error.includes('invalid vertex index')))
})

test('OBJ validator rejects invalid UV and normal references', () => {
  const result = validateObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nvn 0 0 1\nf 1/2/1 2/1/1 3/1/1')
  assert.ok(result.errors.some(error => error.includes('UV index')))
})

test('OBJ validator accepts relative negative indices and rejects degenerate geometry', () => {
  const valid = validateObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nf -3 -2 -1')
  assert.equal(valid.errors.length, 0)
  assert.equal(valid.faces, 1)

  const repeated = validateObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 2')
  assert.ok(repeated.errors.some(error => error.includes('repeats a vertex')))

  const zeroArea = validateObj('v 0 0 0\nv 1 0 0\nv 2 0 0\nf 1 2 3')
  assert.ok(zeroArea.errors.some(error => error.includes('zero area')))

  const zeroNormal = validateObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nvn 0 0 0\nf 1//1 2//1 3//1')
  assert.ok(zeroNormal.errors.some(error => error.includes('zero-length normal')))
})


test('topology analyzer distinguishes closed, open, disconnected and non-manifold meshes', () => {
  const closed = generateGameMesh({ shape: 'box' })
  const closedReport = analyzeObjTopology(closed.obj)
  assert.equal(closedReport.boundaryEdges, 0)
  assert.equal(closedReport.nonManifoldEdges, 0)
  assert.equal(closedReport.inconsistentWindingEdges, 0)
  assert.equal(closedReport.connectedComponents, 1)

  const open = analyzeObjTopology('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3')
  assert.equal(open.boundaryEdges, 3)
  assert.equal(open.connectedComponents, 1)

  const disconnected = analyzeObjTopology('v 0 0 0\nv 1 0 0\nv 0 1 0\nv 3 0 0\nv 4 0 0\nv 3 1 0\nf 1 2 3\nf 4 5 6')
  assert.equal(disconnected.connectedComponents, 2)

  const nonManifold = analyzeObjTopology('v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 -1 0\nv 0 0 1\nf 1 2 3\nf 2 1 4\nf 1 2 5')
  assert.ok(nonManifold.nonManifoldEdges > 0)

  const malformed = analyzeObjTopology('v 0 0 0\nv 1 0 0\nv 0 1 0\nv 9 9 9\nf 1 2 3\nf 1 nope 3\nf 1 2')
  assert.equal(malformed.invalidFaces, 2)
  assert.equal(malformed.isolatedVertices, 1)
})


test('collision proxy encloses source bounds and rejects invalid input', () => {
  const source = generateGameMesh({ shape: 'sphere', width: 4, depth: 2, height: 6 }).obj
  const proxy = generateCollisionProxy(source, 'SphereProxy')
  const checked = validateObj(proxy.obj)
  assert.equal(checked.errors.length, 0)
  const points = proxy.obj.split('\n').filter(line => line.startsWith('v ')).map(line => line.trim().split(/\s+/).slice(1).map(Number))
  const bounds = [0, 1, 2].map(axis => [Math.min(...points.map(point => point[axis])), Math.max(...points.map(point => point[axis]))])
  assert.deepEqual(bounds, [[-2, 2], [-1, 1], [-3, 3]])

  for (const shape of ['sphere', 'cylinder']) {
    const primitive = generateCollisionProxy(source, `SphereProxy_${shape}`, shape)
    const primitiveCheck = validateObj(primitive.obj)
    assert.equal(primitiveCheck.errors.length, 0)
    assert.ok(primitiveCheck.faces > 10)
    const primitivePoints = primitive.obj.split('\n').filter(line => line.startsWith('v ')).map(line => line.trim().split(/\s+/).slice(1).map(Number))
    const primitiveBounds = [0, 1, 2].map(axis => [Math.min(...primitivePoints.map(point => point[axis])), Math.max(...primitivePoints.map(point => point[axis]))])
    const scale = shape === 'sphere' ? Math.sqrt(3) : Math.SQRT2
    const expectedBounds = [[-2 * scale, 2 * scale], [-1 * scale, 1 * scale], shape === 'sphere' ? [-3 * scale, 3 * scale] : [-3, 3]]
    for (let axis = 0; axis < 3; axis++) for (let side = 0; side < 2; side++) assert.ok(Math.abs(primitiveBounds[axis][side] - expectedBounds[axis][side]) < 1e-5)
    const sourcePoints = source.split('\n').filter(line => line.startsWith('v ')).map(line => line.trim().split(/\s+/).slice(1).map(Number))
    for (const point of sourcePoints) {
      const x = (point[0] ?? 0) / 2, y = (point[1] ?? 0) / 1, z = (point[2] ?? 0) / 3
      const inside = shape === 'sphere' ? (x * x + y * y + z * z) / 3 <= 1 + 1e-8 : (x * x + y * y) / 2 <= 1 + 1e-8 && Math.abs(z) <= 1 + 1e-8
      assert.ok(inside, `source vertex is contained by ${shape} proxy`)
    }
  }

  const offsetSource = generateGameMesh({ shape: 'box', width: 2, depth: 4, height: 6 }).obj.replace(/^v ([^\n]+)$/gm, line => {
    const p = line.slice(2).split(/\s+/).map(Number)
    return `v ${p[0] + 10} ${p[1] - 5} ${p[2] + 2}`
  })
  const offsetProxy = generateCollisionProxy(offsetSource, 'OffsetProxy', 'box')
  const offsetPoints = offsetProxy.obj.split('\n').filter(line => line.startsWith('v ')).map(line => line.trim().split(/\s+/).slice(1).map(Number))
  const offsetBounds = [0, 1, 2].map(axis => [Math.min(...offsetPoints.map(point => point[axis])), Math.max(...offsetPoints.map(point => point[axis]))])
  assert.deepEqual(offsetBounds, [[9, 11], [-7, -3], [-1, 5]])
  assert.throws(() => generateCollisionProxy('not an obj'), /invalid OBJ/i)
})


test('OBJ bounds report exact minimum, maximum, dimensions, and center', () => {
  const source = generateGameMesh({ shape: 'box', width: 2, depth: 4, height: 6 }).obj.replace(/^v ([^\n]+)$/gm, line => {
    const point = line.slice(2).trim().split(/\s+/).map(Number)
    return `v ${point[0] + 10} ${point[1] - 5} ${point[2] + 2}`
  })
  const bounds = analyzeObjBounds(source)
  assert.equal(bounds.vertices, 8)
  assert.deepEqual(bounds.min, [9, -7, -1])
  assert.deepEqual(bounds.max, [11, -3, 5])
  assert.deepEqual(bounds.dimensions, [2, 4, 6])
  assert.deepEqual(bounds.center, [10, -5, 2])
  assert.throws(() => analyzeObjBounds('not an OBJ'), /invalid OBJ/i)
})


test('OBJ cleanup welds exact duplicate positions and drops collapsed faces', () => {
  const source = [
    'v 0 0 0',
    'v 1 0 0',
    'v 0 1 0',
    'v 0 0 0',
    'vt 0 0',
    'vn 0 0 1',
    'f 1/1/1 2/1/1 3/1/1',
    'f 1/1/1 4/1/1 2/1/1',
  ].join('\n')
  const result = cleanupObjMesh(source)
  assert.equal(result.mergedVertices, 1)
  assert.equal(result.removedFaces, 1)
  assert.equal(validateObj(result.obj).errors.length, 0)
  assert.match(result.obj, /f 1\/1\/1 2\/1\/1 3\/1\/1/)
  assert.throws(() => cleanupObjMesh('v 0 0 0\nf 1 2 3'), /face position index/i)
})


test('OBJ transform centers bounds and uniformly scales while retaining face references', () => {
  const source = [
    'v 9 -7 -1',
    'v 11 -7 -1',
    'v 9 -3 -1',
    'v 9 -7 5',
    'vt 0 0',
    'vn 0 0 1',
    'f 1/1/1 2/1/1 3/1/1',
  ].join('\n')
  const result = transformObjMesh(source, { centerAtOrigin: true, targetSize: 12 })
  const bounds = analyzeObjBounds(result.obj)
  assert.deepEqual(bounds.center, [0, 0, 0])
  assert.deepEqual(bounds.dimensions, [4, 8, 12])
  assert.equal(result.scale, 2)
  assert.match(result.obj, /f 1\/1\/1 2\/1\/1 3\/1\/1/)
  assert.equal(validateObj(result.obj).errors.length, 0)
  assert.throws(() => transformObjMesh(source, { targetSize: 0 }), /positive finite/i)
})


test('OBJ material inspection counts faces and records libraries, objects and groups', () => {
  const report = analyzeObjMaterials([
    'mtllib body.mtl extra.mtl',
    'o Character',
    'g Body Hands',
    'usemtl Skin',
    'f 1 2 3',
    'f 1 3 4',
    'usemtl Metal',
    'f 5 6 7',
    'usemtl',
    'f 8 9 10',
  ].join('\n'))
  assert.deepEqual(report.materialLibraries, ['body.mtl', 'extra.mtl'])
  assert.deepEqual(report.materialUsage, [{ name: 'Skin', faces: 2 }, { name: 'Metal', faces: 1 }])
  assert.equal(report.facesWithoutMaterial, 1)
  assert.deepEqual(report.objects, ['Character'])
  assert.deepEqual(report.groups, ['Body', 'Hands'])
})


test('MTL parser reports common material properties and texture directives', () => {
  const materials = analyzeMtlMaterials([
    '# sample material',
    'newmtl Skin',
    'Ka 0.1 0.1 0.1',
    'Kd 0.8 0.5 0.4',
    'Ks 0.2 0.2 0.2',
    'Ns 32',
    'd 0.9',
    'map_Kd -s 1 1 1 textures/skin_diffuse.png',
    'newmtl Metal Trim',
    'illum 2',
    'map_Bump -bm 0.5 textures/metal_normal.png',
  ].join('\n'))
  assert.equal(materials.length, 2)
  assert.equal(materials[0].name, 'Skin')
  assert.deepEqual(materials[0].properties.Kd, ['0.8 0.5 0.4'])
  assert.equal(materials[0].textureMaps[0].directive, 'map_Kd')
  assert.match(materials[0].textureMaps[0].value, /textures\/skin_diffuse\.png/)
  assert.equal(materials[1].name, 'Metal Trim')
  assert.deepEqual(materials[1].properties.illum, ['2'])
  assert.equal(materials[1].textureMaps[0].directive, 'map_Bump')
})


test('LOD analysis estimates triangle budgets without changing source geometry', () => {
  const source = [
    'v 0 0 0', 'v 1 0 0', 'v 1 1 0', 'v 0 1 0', 'v 0 0 1',
    'f 1 2 3 4',
    'f 1 4 5',
  ].join('\n')
  const report = analyzeObjLod(source, [0.5, 0.25, 0.5])
  assert.equal(report.vertices, 5)
  assert.equal(report.faces, 2)
  assert.equal(report.triangles, 3)
  assert.deepEqual(report.levels.map(level => level.ratio), [0.5, 0.25])
  assert.deepEqual(report.levels.map(level => level.targetTriangles), [2, 1])
  assert.match(source, /f 1 2 3 4/)
  assert.throws(() => analyzeObjLod(source, [1]), /greater than 0 and less than 1/)
  assert.throws(() => analyzeObjLod('not an OBJ'), /invalid OBJ/i)
})


test('OBJ UV analysis detects missing corners, out-of-range coordinates and zero-area triangles', () => {
  const obj = [
    'v 0 0 0', 'v 1 0 0', 'v 0 1 0',
    'vt 0 0', 'vt 1 0', 'vt 2 0', 'vt 1.5 1',
    'f 1/1 2/2 3/3',
    'f 1 2/2 3/4',
    'f 1 2 3',
  ].join('\n')
  const report = analyzeObjUvs(obj)
  assert.equal(report.textureCoordinates, 4)
  assert.equal(report.faces, 3)
  assert.equal(report.corners, 9)
  assert.equal(report.cornersWithoutUv, 4)
  assert.equal(report.facesWithoutUv, 1)
  assert.equal(report.outOfRangeReferences, 2)
  assert.equal(report.degenerateUvTriangles, 1)
  assert.deepEqual(report.uvBounds, { min: [0, 0], max: [2, 1] })
})

test('OBJ UV analysis supports negative texture-coordinate indices', () => {
  const obj = ['v 0 0 0', 'v 1 0 0', 'v 0 1 0', 'vt 0 0', 'vt 1 0', 'vt 0 1', 'f 1/-3 2/-2 3/-1'].join('\n')
  const report = analyzeObjUvs(obj)
  assert.equal(report.cornersWithoutUv, 0)
  assert.equal(report.degenerateUvTriangles, 0)
  assert.deepEqual(report.uvBounds, { min: [0, 0], max: [1, 1] })
})

test('MTL texture path parser handles map options and filenames with spaces', () => {
  const parsed = parseMtlTexturePath('map_Kd', '-s 1 1 1 -o 0 0 0 "textures/diffuse map.png"')
  assert.equal(parsed.path, 'textures/diffuse map.png')
  assert.equal(parsed.authoredValue, '-s 1 1 1 -o 0 0 0 "textures/diffuse map.png"')
  assert.equal(parseMtlTexturePath('map_Bump', '-bm 0.25 -clamp on textures/normal.png').path, 'textures/normal.png')
  assert.equal(parseMtlTexturePath('map_Kd', '-o 0 textures/offset.png').path, 'textures/offset.png')
  assert.equal(parseMtlTexturePath('map_Kd', '-s 1 1 textures/scaled.png').path, 'textures/scaled.png')
})

test('texture headers report PNG, JPEG, DDS and BMP dimensions', () => {
  const png = new Uint8Array(33); png.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,2,0,0,0,1,0,8,6,0,0,0])
  assert.deepEqual(inspectTextureImage(png), { format:'PNG', width:512, height:256, bitDepth:8, colorType:6, compression:'PNG' })
  const jpg = new Uint8Array([255,216,255,192,0,8,8,0,64,0,96,3,255,217])
  assert.deepEqual(inspectTextureImage(jpg), { format:'JPEG', width:96, height:64, bitDepth:8, channels:3, compression:'baseline/extended' })
  const dds = new Uint8Array(128); dds.set([68,68,83,32]); const dv = new DataView(dds.buffer)
  dv.setUint32(4,124,true); dv.setUint32(12,128,true); dv.setUint32(16,256,true); dv.setUint32(76,32,true); dv.setUint32(80,4,true); dds.set([68,88,84,49],84)
  assert.deepEqual(inspectTextureImage(dds), { format:'DDS', width:256, height:128, bitDepth:undefined, compression:'DXT1' })
  const bmp = new Uint8Array(54); bmp.set([66,77]); const bv = new DataView(bmp.buffer)
  bv.setUint32(14,40,true); bv.setInt32(18,320,true); bv.setInt32(22,-200,true); bv.setUint16(28,24,true); bv.setUint32(30,0,true)
  assert.deepEqual(inspectTextureImage(bmp), { format:'BMP', width:320, height:200, bitDepth:24, compression:'BI_RGB' })
  const webp = new Uint8Array(30); webp.set([82,73,70,70,22,0,0,0,87,69,66,80,86,80,56,88,10,0,0,0,0,0,0,0,255,1,0,127,0,0])
  assert.deepEqual(inspectTextureImage(webp), { format:'WebP', width:512, height:128, compression:'VP8X extended' })
})
test('WebP inspector handles lossy VP8 and lossless VP8L frame headers', () => {
  const lossy = new Uint8Array(30); lossy.set([82,73,70,70,22,0,0,0,87,69,66,80,86,80,56,32,10,0,0,0,0,0,0,157,1,42,64,1,200,0])
  assert.deepEqual(inspectTextureImage(lossy), { format:'WebP', width:320, height:200, compression:'VP8 lossy' })
  const lossless = new Uint8Array(25); lossless.set([82,73,70,70,17,0,0,0,87,69,66,80,86,80,56,76,5,0,0,0,47,63,193,49,0])
  assert.deepEqual(inspectTextureImage(lossless), { format:'WebP', width:320, height:200, compression:'VP8L lossless' })
})
test('WebP inspector rejects a RIFF length that extends beyond the available bytes', () => {
  const truncated = new Uint8Array(30); truncated.set([82,73,70,70,255,255,255,127,87,69,66,80,86,80,56,88,10,0,0,0])
  assert.throws(() => inspectTextureImage(truncated), /Unsupported, truncated, or malformed/)
})

test('texture header inspection rejects truncated and unknown data', () => {
  assert.throws(() => inspectTextureImage(new Uint8Array([137,80,78,71])), /Unsupported, truncated, or malformed/)
  assert.throws(() => inspectTextureImage(new Uint8Array([1,2,3,4,5])), /Unsupported, truncated, or malformed/)
})
test('OBJ UV transform applies global scale and offset while preserving seams and vt suffixes', () => {
  const source = ['# keep this comment', 'vt 0 0 0.5', 'vt 1 0 0.5', 'vt 0 1 0.5', 'v 0 0 0', 'v 1 0 0', 'v 0 1 0', 'f 1/1 2/2 3/3'].join('\n')
  const result = transformObjUvs(source, { scaleU:2, scaleV:0.5, offsetU:-1, offsetV:0.25 })
  assert.equal(result.coordinates, 3)
  assert.deepEqual(result.boundsBefore, { min:[0,0], max:[1,1] })
  assert.deepEqual(result.boundsAfter, { min:[-1,0.25], max:[1,0.75] })
  assert.ok(result.obj.includes('vt -1 0.25 0.5'))
  assert.ok(result.obj.includes('f 1/1 2/2 3/3'))
  assert.ok(result.obj.includes('# keep this comment'))
})
test('OBJ UV transform rejects missing records and invalid scales', () => {
  assert.throws(() => transformObjUvs('v 0 0 0', {}), /no texture-coordinate/)
  assert.throws(() => transformObjUvs('vt 0 0', { scaleU:0 }), /finite and non-zero/)
  assert.throws(() => transformObjUvs('vt 0 0', { offsetV:Number.NaN }), /finite and non-zero/)
})