import assert from 'node:assert/strict'
import test from 'node:test'
import { videoFrameToAscii } from '../shared/video-ascii.ts'

test('maps dark pixels to dense characters and bright pixels to light characters', () => {
  assert.equal(videoFrameToAscii(new Uint8Array([0, 127, 255]), 3, 1, '@. '), '@. ')
})

test('preserves frame dimensions and line boundaries', () => {
  assert.equal(videoFrameToAscii(new Uint8Array([0, 255, 255, 0]), 2, 2, '#.'), '#.\n.#')
})

test('rejects malformed dimensions, byte counts, and ramps', () => {
  assert.throws(() => videoFrameToAscii(new Uint8Array([0]), 0, 1))
  assert.throws(() => videoFrameToAscii(new Uint8Array([0]), 2, 1))
  assert.throws(() => videoFrameToAscii(new Uint8Array([0]), 1, 1, 'x'))
})

test('builds a standalone animated HTML player with working playback controls', async () => {
  const { buildAsciiPlayerHtml } = await import('../shared/video-ascii.ts')
  const html = buildAsciiPlayerHtml({ frames: ['first frame', 'second frame'], fps: 6, title: 'My ASCII clip', theme: 'green' })
  assert.match(html, /<button id="toggle"/)
  assert.match(html, /<input id="seek"/)
  assert.match(html, /const frames=\["first frame","second frame"\]/)
  assert.match(html, /Works offline in this browser/)
  assert.match(html, /#7dff9a/)
})

test('escapes markup in embedded frame data and validates player settings', async () => {
  const { buildAsciiPlayerHtml } = await import('../shared/video-ascii.ts')
  const html = buildAsciiPlayerHtml({ frames: ['</script><script>alert(1)</script>'], fps: 8 })
  assert.ok(!html.includes('</script><script>alert(1)</script>'))
  assert.throws(() => buildAsciiPlayerHtml({ frames: [], fps: 6 }))
  assert.throws(() => buildAsciiPlayerHtml({ frames: ['x'], fps: 0 }))
  assert.doesNotThrow(() => buildAsciiPlayerHtml({ frames: ['x'], fps: 0.5 }))
})


test('builds time-gated native ASCII video filters and validates render settings', async () => {
  const { buildAsciiRenderFilters } = await import('../shared/video-ascii.ts')
  const graph = buildAsciiRenderFilters(2, 6, '/fonts/Mono.ttf', 18, '#7dff9a')
  assert.match(graph, /fontcolor=#7dff9a/)
  assert.match(graph, /frame-0001\.txt/)
  assert.match(graph, /gte\(t\\,0\.000000\)/)
  assert.match(graph, /frame-0002\.txt/)
  assert.throws(() => buildAsciiRenderFilters(0, 6, '/fonts/Mono.ttf', 18))
  assert.throws(() => buildAsciiRenderFilters(2, 0, '/fonts/Mono.ttf', 18))
  assert.throws(() => buildAsciiRenderFilters(2, 6, '/fonts/Mono.ttf', 100))
  assert.throws(() => buildAsciiRenderFilters(2, 6, '/fonts/Mono.ttf', 18, 'red'))
})

test('parses numbered text animation frames and sample rate', async () => {
  const { parseAsciiSequence } = await import('../shared/video-ascii.ts')
  const parsed = parseAsciiSequence('WICKED AI — VIDEO TO ASCII\nSample rate: 8 fps\n\nFRAME 0001\n@.\n\nFRAME 0002\n.#\n')
  assert.equal(parsed.fps, 8)
  assert.deepEqual(parsed.frames, ['@.', '.#'])
  assert.throws(() => parseAsciiSequence('no frames here'))
})


test('parses exact FFmpeg showinfo timestamps and rejects unrelated log lines', async () => {
  const { parseFfmpegShowInfoTimestamp } = await import('../shared/video-ascii.ts')
  assert.equal(parseFfmpegShowInfoTimestamp('[Parsed_showinfo] n: 0 pts: 0 pts_time:0.000000'), 0)
  assert.equal(parseFfmpegShowInfoTimestamp('[Parsed_showinfo] n: 1 pts: 4 pts_time:0.500000'), 0.5)
  assert.equal(parseFfmpegShowInfoTimestamp('pts_time:-0.125'), -0.125)
  assert.equal(parseFfmpegShowInfoTimestamp('ordinary ffmpeg error'), null)
  assert.equal(parseFfmpegShowInfoTimestamp('pts_time:nan'), null)
})
