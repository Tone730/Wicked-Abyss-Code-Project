import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { buildAsciiRenderFilters } from '../shared/video-ascii.ts'

const available = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status === 0
const fontCandidates = [
  '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
  '/usr/share/fonts/truetype/liberation2/LiberationMono-Regular.ttf',
]
const fontFile = fontCandidates.find(file => fs.existsSync(file))
const canRender = available && Boolean(fontFile)

test('FFmpeg renders the same ASCII filter pipeline to valid animated GIF and MP4 files', { skip: !canRender && 'FFmpeg and a monospace font are required for this integration test' }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-ascii-render-'))
  try {
    fs.writeFileSync(path.join(root, 'frame-0001.txt'), 'WICKED\nASCII')
    fs.writeFileSync(path.join(root, 'frame-0002.txt'), 'AI\nSTUDIO')
    const fps = 2
    const duration = '1.000000'
    const width = 640
    const height = 360
    const drawFilters = buildAsciiRenderFilters(2, fps, fontFile, 24, '#7dff9a')
    const colorInput = `color=c=0x0b0e14:s=${width}x${height}:r=${fps}:d=${duration}`
    const gif = path.join(root, 'animation.gif')
    const mp4 = path.join(root, 'animation.mp4')

    execFileSync('ffmpeg', [
      '-y', '-nostdin', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', colorInput,
      '-filter_complex', `${drawFilters},split[base][palette];[palette]palettegen=stats_mode=diff[pal];[base][pal]paletteuse=dither=sierra2_4a`,
      '-t', duration, '-loop', '0', gif,
    ], { cwd: root, stdio: 'pipe' })

    execFileSync('ffmpeg', [
      '-y', '-nostdin', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', colorInput,
      '-vf', drawFilters, '-t', duration, '-r', String(fps), '-an',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4,
    ], { cwd: root, stdio: 'pipe' })

    for (const [file, codec] of [[gif, 'gif'], [mp4, 'h264']]) {
      assert.ok(fs.statSync(file).size > 256, `${path.basename(file)} should contain rendered data`)
      const probe = JSON.parse(execFileSync('ffprobe', [
        '-v', 'error', '-select_streams', 'v:0', '-count_frames',
        '-show_entries', 'stream=codec_name,width,height,nb_read_frames',
        '-of', 'json', file,
      ], { encoding: 'utf8' }))
      const stream = probe.streams?.[0]
      assert.equal(stream?.codec_name, codec)
      assert.equal(stream?.width, width)
      assert.equal(stream?.height, height)
      assert.equal(Number(stream?.nb_read_frames), 2)
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})


test('FFmpeg frame extraction captures actual sampled presentation timestamps', { skip: !available && 'FFmpeg is required for this integration test' }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-frame-pts-'))
  try {
    const pattern = path.join(root, 'frame-%05d.png')
    const result = spawnSync('ffmpeg', [
      '-y', '-nostdin', '-hide_banner', '-nostats', '-loglevel', 'info',
      '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=8:duration=1',
      '-vf', 'fps=2,showinfo', '-frames:v', '2', pattern,
    ], { encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    const names = fs.readdirSync(root).filter(name => /^frame-\d{5}\.png$/.test(name)).sort()
    assert.equal(names.length, 2)
    const timestamps = [...result.stderr.matchAll(/pts_time:([+-]?(?:\d+(?:\.\d*)?|\.\d+))/g)].map(match => Number(match[1]))
    assert.equal(timestamps.length, names.length)
    assert.deepEqual(timestamps.map(value => Math.round(value * 1000)), [0, 500])
    const manifest = {
      timestampSource: timestamps.length >= names.length ? 'ffmpeg-showinfo-presentation-timestamp' : 'nominal-fallback',
      frames: names.map((file, index) => ({ file, timestampMs: timestamps[index] !== undefined ? Math.round(timestamps[index] * 1000) : Math.round(index * 500) })),
    }
    assert.equal(manifest.timestampSource, 'ffmpeg-showinfo-presentation-timestamp')
    assert.deepEqual(manifest.frames.map(frame => frame.timestampMs), [0, 500])
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
