import assert from 'node:assert/strict'
import test from 'node:test'
import { generateGameMesh, validateObj } from '../shared/game-assets.ts'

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
    assert.match(mesh.obj, /^f \\d+\\/\\d+\\/\\d+/m)
    assert.match(mesh.obj, /mtllib WickedGameAsset\.mtl/)
    assert.match(mesh.mtl, /newmtl WickedDefault/)
  }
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
  const result = validateObj('v 0 0 0\\nv 1 0 0\\nv 0 1 0\\nvt 0 0\\nvn 0 0 1\\nf 1/2/1 2/1/1 3/1/1')
  assert.ok(result.errors.some(error => error.includes('UV or normal index')))
})
