import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = process.cwd()
const shared = fs.readFileSync(path.join(root, 'shared', 'game-assets.ts'), 'utf8')
const tools = fs.readFileSync(path.join(root, 'electron', 'tools.ts'), 'utf8')
const skills = fs.readFileSync(path.join(root, 'electron', 'skills.ts'), 'utf8')
const prompts = fs.readFileSync(path.join(root, 'electron', 'prompts.ts'), 'utf8')
const pipeline = fs.readFileSync(path.join(root, 'resources', 'skills', 'media-production-pipeline', 'SKILL.md'), 'utf8')

test('creative media tools are registered and discoverable', () => {
  for (const [constant, name] of [
    ['createMediaProject', 'create_media_project'],
    ['registerMediaAsset', 'register_media_asset'],
    ['inspectMediaFile', 'inspect_media_file'],
    ['videoToAscii', 'video_to_ascii'],
    ['asciiPlayerExport', 'ascii_player_export'],
    ['asciiSequenceRender', 'ascii_sequence_render'],
    ['extractVideoFrames', 'extract_video_frames'],
    ['framesToAscii', 'frames_to_ascii'],
    ['subtitleValidate', 'subtitle_validate'],
    ['subtitleConvert', 'subtitle_convert'],
    ['subtitleBurnIn', 'subtitle_burn_in'],
    ['mediaCapabilities', 'media_capabilities'],
  ]) {
    assert.match(tools, new RegExp(`const ${constant}: Tool = \\{`), `missing implementation: ${constant}`)
    assert.match(tools, new RegExp(`name: ['"]${name}['"]`), `missing schema name: ${name}`)
    assert.match(tools, new RegExp(`\\b${constant}\\b`), `missing registry reference: ${constant}`)
  }
  const registry = tools.slice(tools.lastIndexOf('export const TOOLS'), tools.indexOf('export function findTool'))
  for (const name of ['createMediaProject', 'registerMediaAsset', 'inspectMediaFile', 'videoToAscii', 'asciiPlayerExport', 'asciiSequenceRender', 'extractVideoFrames', 'framesToAscii', 'subtitleValidate', 'subtitleConvert', 'subtitleBurnIn', 'mediaCapabilities']) {
    assert.match(registry, new RegExp(`\\b${name}\\b`), `not registered: ${name}`)
  }
})

test('media project workspace includes a stable folder map and refuses overwrites', () => {
  for (const folder of ['source', 'frames', 'ascii', 'subtitles', 'assets', 'exports']) {
    assert.ok(tools.includes("'" + folder + "'"), `missing project folder: ${folder}`)
  }
  assert.ok(tools.includes('schemaVersion: 1'))
  assert.ok(tools.includes('Project folder already exists'))
  assert.ok(tools.includes("'ffmpeg-showinfo-presentation-timestamp'"))
  assert.ok(tools.includes('timestampMs: sampledTimestamps[index]'))
  assert.ok(tools.includes("'nominal-fallback'"))
  assert.ok(tools.includes("application: 'Wicked AI'"))
})

test('creative player exports use rollback-safe atomic file replacement', () => {
  for (const snippet of [
    'async function writeTextAtomically(',
    'await fs.promises.rename(destination, backup)',
    'await fs.promises.rename(backup, destination)',
    'writeTextAtomically(outputPath, html, input.overwrite === true)',
    'writeTextAtomically(destination, output, input.overwrite === true)',
  ]) assert.ok(tools.includes(snippet), `missing atomic export behavior: ${snippet}`)
})

test('subtitle renderer publishes with a no-overwrite atomic link', () => {
  assert.ok(tools.includes('await fs.promises.link(outputTemp, output)'))
  assert.ok(tools.includes('await fs.promises.unlink(outputTemp)'))
  assert.ok(tools.includes('without replacing an existing file'))
})

test('native ASCII renderer is registered for actual GIF and MP4 output', () => {
  assert.match(tools, /name: 'ascii_sequence_render'/)
  assert.match(tools, /let preserveStagingForRecovery = false/)
  assert.match(tools, /if \(!preserveStagingForRecovery\) await fs\.promises\.rm\(stagingRoot/)
  assert.match(tools, /buildAsciiRenderFilters/)
  assert.match(tools, /palettegen=stats_mode=diff/)
  assert.match(tools, /'libx264'/)
  assert.match(tools, /commitBinaryAtomically/)
})

test('frame-to-ASCII export uses rollback-safe atomic replacement', () => {
  const start = tools.indexOf('const framesToAscii: Tool = {')
  const end = tools.indexOf('const imageToAscii: Tool = {', start)
  assert.ok(start >= 0 && end > start, 'framesToAscii implementation not found')
  const implementation = tools.slice(start, end)
  assert.ok(implementation.includes('writeTextAtomically(destination, output, input.overwrite === true)'))
  assert.ok(!implementation.includes('fs.promises.rm(destination, { force: true })'), 'must not delete the previous export before replacement')
})

test('video, ASCII, subtitle, and media inspection workflows are routed to the model', () => {
  for (const term of ['inspect_media_file', 'extract_video_frames', 'video_to_ascii', 'ascii_player_export', 'frames_to_ascii', 'subtitle_burn_in', 'media-production-pipeline']) {
    assert.ok(skills.includes(term) || prompts.includes(term) || pipeline.includes(term), `missing workflow routing: ${term}`)
  }
})

test('pipeline skill documents the actual executable stages and their limitations', () => {
  for (const term of ['inspect_media_file', 'extract_video_frames', 'video_to_ascii', 'ascii_player_export', 'frames_to_ascii', 'subtitle_validate', 'subtitle_convert', 'subtitle_burn_in', 'libass']) {
    assert.ok(pipeline.includes(term), `pipeline documentation missing: ${term}`)
  }
})

test('Blender LOD generator invokes real decimation and publishes separate no-overwrite outputs', () => {
  const start = tools.indexOf('const generateGameMeshLods: Tool = {')
  const end = tools.indexOf('const analyzeGameMeshLod: Tool = {', start)
  assert.ok(start >= 0 && end > start, 'Blender LOD generator implementation not found')
  const implementation = tools.slice(start, end)
  for (const term of [
    "name: 'generate_game_mesh_lods'",
    "spawn('blender'",
    "modifier.decimate_type = 'COLLAPSE'",
    'modifier.ratio = ratio',
    "bpy.ops.wm.obj_import",
    "bpy.ops.wm.obj_export",
    "bpy.ops.import_scene.obj",
    "bpy.ops.export_scene.obj",
    "await fs.promises.mkdir(output)",
    "await fs.promises.rename(path.join(exportDir, name), path.join(output, name))",
    'lod-manifest.json',
    'Source OBJ was not modified',
  ]) assert.ok(implementation.includes(term), 'missing Blender LOD behavior: ' + term)
  assert.ok(implementation.includes("if (fs.existsSync(output))"), 'must refuse an existing output folder')
  assert.ok(implementation.includes('ctx.signal.addEventListener'), 'must support cancellation')
  const registry = tools.slice(tools.lastIndexOf('export const TOOLS'), tools.indexOf('export function findTool'))
  assert.ok(registry.includes('generateGameMeshLods'), 'Blender LOD generator must be registered')
})


test('OBJ UV analyzer exposes missing, out-of-range, and degenerate UV diagnostics', () => {
  const start = shared.indexOf('export function analyzeObjUvs')
  const end = shared.indexOf('export interface ObjLodLevel', start)
  assert.ok(start >= 0 && end > start, 'OBJ UV analyzer implementation not found')
  const implementation = shared.slice(start, end)
  for (const term of ['cornersWithoutUv', 'facesWithoutUv', 'outOfRangeReferences', 'degenerateUvTriangles', 'uvBounds']) assert.ok(implementation.includes(term), 'missing UV diagnostic: ' + term)
})

test('OBJ UV inspection tool is registered and explicitly diagnostic-only', () => {
  const start = tools.indexOf('const inspectGameMeshUvs: Tool = {')
  const end = tools.indexOf('const analyzeGameMeshTopology: Tool = {', start)
  assert.ok(start >= 0 && end > start, 'OBJ UV inspection tool not found')
  const implementation = tools.slice(start, end)
  assert.ok(implementation.includes("name: 'inspect_game_mesh_uvs'"))
  assert.ok(implementation.includes('analyzeObjUvs(source)'))
  assert.ok(implementation.includes('does not unwrap or repair UVs'))
  const registry = tools.slice(tools.lastIndexOf('export const TOOLS'), tools.indexOf('export function findTool'))
  assert.ok(registry.includes('inspectGameMeshUvs'), 'UV inspection tool must be registered')
})


test('MTL texture path parser handles common map options and preserves spaced filenames', () => {
  const start = shared.indexOf('export function parseMtlTexturePath')
  const end = shared.indexOf('export interface ObjUvReport', start)
  assert.ok(start >= 0 && end > start, 'MTL texture path parser not found')
  const implementation = shared.slice(start, end)
  for (const term of ['-o', '-s', '-t', '-mm', 'authoredValue', 'tokens.slice(i)']) assert.ok(implementation.includes(term), 'MTL parser missing ' + term)
})

test('OBJ material inspection checks texture files relative to MTL and skips workspace escapes', () => {
  const start = tools.indexOf('const inspectGameMeshMaterials: Tool = {')
  const end = tools.indexOf('const inspectGameMeshUvs: Tool = {', start)
  assert.ok(start >= 0 && end > start, 'OBJ material inspection tool not found')
  const implementation = tools.slice(start, end)
  assert.ok(implementation.includes('parseMtlTexturePath(map.directive, map.value)'))
  assert.ok(implementation.includes('path.dirname(libraryPath)'))
  assert.ok(implementation.includes('isInside(texturePath, ctx.workspace)'))
  assert.ok(implementation.includes('MISSING or not a file'))
  assert.ok(implementation.includes('fs.promises.realpath(texturePath)'))
  assert.ok(implementation.includes('resolved symlink leaves workspace'))
})


test('texture image inspector is registered and documents header-only validation', () => {
  const start = tools.indexOf('const inspectTextureImageTool: Tool = {')
  const end = tools.indexOf('const inspectGameMeshUvs: Tool = {', start)
  assert.ok(start >= 0 && end > start, 'texture image inspector not found')
  const implementation = tools.slice(start, end)
  assert.ok(implementation.includes("name: 'inspect_texture_image'"))
  assert.ok(implementation.includes('inspectTextureImage(data)'))
  assert.ok(implementation.includes('Header metadata only'))
  assert.ok(tools.includes('inspectTextureImageTool'))
})

test('UV transform tool is registered and writes a separate output without unwrapping claims', () => {
  const start = tools.indexOf('const transformGameMeshUvs: Tool = {')
  const end = tools.indexOf('const inspectGameMeshUvs: Tool = {', start)
  assert.ok(start >= 0 && end > start, 'UV transform tool not found')
  const implementation = tools.slice(start,end)
  assert.ok(implementation.includes("name: 'transform_game_mesh_uvs'"))
  assert.ok(implementation.includes('transformObjUvs(source'))
  assert.ok(implementation.includes('fs.promises.link(temporary,outputPath)'))
  assert.ok(implementation.includes('Source preserved'))
  assert.ok(tools.includes('transformGameMeshUvs, inspectGameMeshUvs'))
})