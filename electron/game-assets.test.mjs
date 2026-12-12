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
