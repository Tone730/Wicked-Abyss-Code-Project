import assert from 'node:assert/strict'
import test from 'node:test'
import { formatSubtitles, parseSubtitles } from '../shared/subtitles.ts'

test('parses SRT cues and reports overlaps', () => {
  const parsed = parseSubtitles('1\n00:00:01,000 --> 00:00:03,000\nHello\n\n2\n00:00:02,500 --> 00:00:04,000\nWorld')
  assert.equal(parsed.format, 'srt')
  assert.equal(parsed.cues.length, 2)
  assert.equal(parsed.overlaps, 1)
  assert.equal(parsed.errors.length, 0)
})

test('parses WebVTT settings and converts to SRT', () => {
  const parsed = parseSubtitles('WEBVTT\n\nintro\n00:00:00.500 --> 00:00:02.000 align:start\nHello')
  assert.equal(parsed.format, 'vtt')
  assert.match(formatSubtitles(parsed.cues, 'srt'), /00:00:00,500 --> 00:00:02,000/)
})

test('rejects invalid timestamps and empty subtitle tracks', () => {
  assert.match(parseSubtitles('1\n00:99:00,000 --> 00:00:02,000\nBad').errors[0] ?? '', /invalid/)
  assert.match(parseSubtitles('not a subtitle file').errors[0] ?? '', /No valid/)
})

test('formats WebVTT with header and stable cue numbering', () => {
  const parsed = parseSubtitles('1\n00:00:01,000 --> 00:00:02,000\nText')
  assert.match(formatSubtitles(parsed.cues, 'vtt'), /^WEBVTT\n\n1\n/)
})
