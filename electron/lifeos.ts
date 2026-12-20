import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { userPath, writeFileAtomic } from './paths'

/** Productivity / life OS storage: calendar, tasks, notes, habits, journal, goals. */

export interface LifeData {
  events: { id: string; title: string; date: string; time: string }[]
  tasks: { id: string; title: string; done: boolean; due: string }[]
  notes: { id: string; title: string; body: string; updatedAt: number }[]
  habits: { id: string; name: string; days: string[] }[]
  journal: { id: string; date: string; body: string }[]
  goals: { id: string; title: string; progress: number }[]
  contacts: { id: string; name: string; email: string; phone: string }[]
}

const EMPTY: LifeData = { events: [], tasks: [], notes: [], habits: [], journal: [], goals: [], contacts: [] }

export function loadLife(): LifeData {
  try {
    return { ...EMPTY, ...(JSON.parse(fs.readFileSync(userPath('lifeos.json'), 'utf8')) as LifeData) }
  } catch {
    return structuredClone(EMPTY)
  }
}

export function saveLife(data: LifeData): LifeData {
  writeFileAtomic(userPath('lifeos.json'), JSON.stringify(data, null, 2))
  return data
}

export function newLifeId(): string { return randomUUID() }

/** Minimal PDF merge/split info: page count via /Type /Page markers. */
export function pdfInfo(file: string): string {
  const buf = fs.readFileSync(file)
  const text = buf.toString('latin1')
  const pages = (text.match(/\/Type\s*\/Page[^s]/g) ?? []).length
  const title = text.match(/\/Title\s*\(([^)]*)\)/)?.[1] ?? ''
  return `${file}\nSize: ${(buf.length / 1024).toFixed(1)} KB\nPages (approx): ${pages}\nTitle: ${title || '(none)'}\nMerge/split/rotate/sign: use the agent with qpdf/pypdf presets, or Studio document tools.`
}

export const LIFE_PRESETS = [
  { id: 'qpdf', name: 'qpdf (PDF merge/split/rotate)', note: 'qpdf --empty --pages a.pdf b.pdf -- out.pdf', docs: 'https://qpdf.readthedocs.io' },
  { id: 'pypdf', name: 'pypdf + reportlab', note: 'pip install pypdf reportlab; merge/split/sign/annotate via agent.', docs: 'https://pypdf.readthedocs.io' },
  { id: 'tesseract', name: 'Tesseract OCR', note: 'OCR document scanner for images/PDFs.', docs: 'https://github.com/tesseract-ocr/tesseract' },
  { id: 'ffmpeg', name: 'ffmpeg converter', note: 'Audio/video conversion hub via agent commands.', docs: 'https://ffmpeg.org/documentation.html' },
  { id: 'pandoc', name: 'pandoc converter', note: 'Documents: md/docx/pdf/html/epub conversion.', docs: 'https://pandoc.org/MANUAL.html' },
  { id: 'imagemagick', name: 'ImageMagick', note: 'Batch image conversion/resize.', docs: 'https://imagemagick.org/script/command-line-tools.php' },
  { id: 'excalidraw', name: 'Excalidraw whiteboard', note: 'Built-in whiteboard below; export .excalidraw JSON compatible.', docs: 'https://excalidraw.com' },
]
