export interface SubtitleCue {
  id?: string
  startMs: number
  endMs: number
  text: string
  settings?: string
}
export interface SubtitleParseResult {
  format: 'srt' | 'vtt'
  cues: SubtitleCue[]
  errors: string[]
  overlaps: number
}

function timestampMs(value: string): number | null {
  const match = value.trim().match(/^(?:(\d{2,}):)?(\d{2}):(\d{2})[,.](\d{3})$/)
  if (!match) return null
  const hours = Number(match[1] ?? 0)
  const minutes = Number(match[2])
  const seconds = Number(match[3])
  const millis = Number(match[4])
  if (minutes > 59 || seconds > 59) return null
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis
}

export function parseSubtitles(source: string): SubtitleParseResult {
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const format = /^\s*WEBVTT(?:\s|$)/m.test(normalized) ? 'vtt' : 'srt'
  const errors: string[] = []
  const cues: SubtitleCue[] = []
  const blocks = normalized.split(/\n\s*\n/)
  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex++) {
    const block = blocks[blockIndex]!.trim()
    if (!block || /^WEBVTT(?:\s|$)/.test(block) || /^(NOTE|STYLE|REGION)(?:\s|$)/.test(block)) continue
    const lines = block.split('\n')
    const timingIndex = lines.findIndex(line => line.includes('-->'))
    if (timingIndex < 0) continue
    const timing = lines[timingIndex]!.match(/^\s*(\S+)\s+-->\s+(\S+)(?:\s+(.*))?$/)
    if (!timing) {
      errors.push(`Block ${blockIndex + 1}: malformed timing line.`)
      continue
    }
    const startMs = timestampMs(timing[1]!)
    const endMs = timestampMs(timing[2]!)
    if (startMs === null || endMs === null || endMs <= startMs) {
      errors.push(`Block ${blockIndex + 1}: invalid or reversed timestamp.`)
      continue
    }
    const text = lines.slice(timingIndex + 1).join('\n').trim()
    if (!text) errors.push(`Block ${blockIndex + 1}: cue has no subtitle text.`)
    cues.push({
      ...(timingIndex > 0 ? { id: lines.slice(0, timingIndex).join(' ').trim() } : {}),
      startMs, endMs, text, ...(timing[3] ? { settings: timing[3] } : {}),
    })
  }
  let overlaps = 0
  for (let index = 1; index < cues.length; index++) {
    if (cues[index]!.startMs < cues[index - 1]!.startMs) errors.push(`Cue ${index + 1}: starts before the previous cue (timestamps are out of order).`)
    if (cues[index]!.startMs < cues[index - 1]!.endMs) overlaps++
  }
  if (!cues.length) errors.push('No valid subtitle cues were found.')
  return { format, cues, errors, overlaps }
}

function stamp(ms: number, separator: '.' | ','): string {
  const safe = Math.max(0, Math.floor(ms))
  const hours = Math.floor(safe / 3_600_000)
  const minutes = Math.floor((safe % 3_600_000) / 60_000)
  const seconds = Math.floor((safe % 60_000) / 1000)
  const millis = safe % 1000
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}${separator}${String(millis).padStart(3, '0')}`
}

export function formatSubtitles(cues: SubtitleCue[], format: 'srt' | 'vtt'): string {
  const separator = format === 'srt' ? ',' : '.'
  const blocks = cues.map((cue, index) => {
    const id = format === 'srt' ? String(index + 1) : (cue.id || String(index + 1))
    const settings = format === 'vtt' && cue.settings ? ` ${cue.settings}` : ''
    return `${id}\n${stamp(cue.startMs, separator)} --> ${stamp(cue.endMs, separator)}${settings}\n${cue.text}`
  })
  return (format === 'vtt' ? 'WEBVTT\n\n' : '') + blocks.join('\n\n') + '\n'
}
