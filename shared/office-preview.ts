import { previewZipEntry } from './archive-preview.ts'

export interface OfficePreview {
  format: 'docx' | 'pptx' | 'xlsx'
  text: string
  parts: number
  truncated: boolean
}

const MAX_XML_PART = 4 * 1024 * 1024
const MAX_TOTAL = 1024 * 1024
const MAX_PARTS = 80

function decodeXml(value: string): string {
  return value.replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&')
}

function rejectXmlDeclarations(xml: string): void {
  // XML declarations are forbidden before any tag stripping or entity decoding.
  if (/<!\\s*(?:DOCTYPE|ENTITY)\\b/i.test(xml)) {
    throw new Error('XML document types and entities are not accepted.')
  }
}

function xmlText(xml: string): string {
  if (xml.length > MAX_XML_PART) throw new Error('Office XML part exceeds the 4 MiB parsing limit.')
  rejectXmlDeclarations(xml)
  return decodeXml(xml.replace(/<\/?(?:w|a):tab\b[^>]*\/>/g, '\t')
    .replace(/<\/?(?:w|a):(?:br|cr)\b[^>]*\/>/g, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/[\t ]+/g, ' ').replace(/\n[ \t]+/g, '\n').trim()
}

function getPart(data: Buffer, name: string): string {
  const result = previewZipEntry(data, name)
  rejectXmlDeclarations(result.text)
  if (Buffer.byteLength(result.text, 'utf8') > MAX_XML_PART) throw new Error('Office XML part exceeds the 4 MiB parsing limit.')
  return result.text
}

function appendBounded(chunks: string[], value: string): boolean {
  const current = chunks.reduce((sum, item) => sum + item.length + 1, 0)
  if (current >= MAX_TOTAL) return false
  const remaining = MAX_TOTAL - current
  chunks.push(value.slice(0, remaining))
  return value.length <= remaining
}

function extractDocx(data: Buffer): OfficePreview {
  const xml = getPart(data, 'word/document.xml')
  const chunks: string[] = []
  const paragraphs = xml.match(/<w:p(?:\s|>)[\s\S]*?<\/w:p>/g) ?? []
  for (const paragraph of paragraphs) {
    const text = xmlText(paragraph)
    if (text && !appendBounded(chunks, text)) return { format: 'docx', text: chunks.join('\n'), parts: 1, truncated: true }
  }
  return { format: 'docx', text: chunks.join('\n'), parts: 1, truncated: false }
}

function extractPptx(data: Buffer): OfficePreview {
  const names = [...data.toString('latin1').matchAll(/ppt\/slides\/slide(\d+)\.xml/g)].map(match => match[0])
  const unique = [...new Set(names)].sort((a, b) => Number(a.match(/slide(\d+)/)?.[1]) - Number(b.match(/slide(\d+)/)?.[1]))
  if (!unique.length) throw new Error('No PowerPoint slide XML parts were found.')
  if (unique.length > MAX_PARTS) throw new Error('Presentation exceeds the 80-slide preview limit.')
  const chunks: string[] = []
  for (const name of unique) {
    const xml = getPart(data, name)
    const text = xmlText(xml)
    if (text && !appendBounded(chunks, text)) return { format: 'pptx', text: chunks.join('\n\n'), parts: unique.length, truncated: true }
  }
  return { format: 'pptx', text: chunks.join('\n\n'), parts: unique.length, truncated: false }
}

function extractXlsx(data: Buffer): OfficePreview {
  const names = [...data.toString('latin1').matchAll(/xl\/worksheets\/sheet\d+\.xml/g)].map(match => match[0])
  const unique = [...new Set(names)].sort((a, b) => Number(a.match(/sheet(\d+)/)?.[1]) - Number(b.match(/sheet(\d+)/)?.[1]))
  if (!unique.length) throw new Error('No spreadsheet worksheet XML parts were found.')
  if (unique.length > MAX_PARTS) throw new Error('Workbook exceeds the 80-sheet preview limit.')
  let shared: string[] = []
  try {
    const xml = getPart(data, 'xl/sharedStrings.xml')
    shared = [...xml.matchAll(/<si(?:\s|>)[\s\S]*?<\/si>/g)].map(match => xmlText(match[0]))
  } catch { /* shared strings are optional */ }
  const chunks: string[] = []
  for (const name of unique) {
    const xml = getPart(data, name)
    const rows = [...xml.matchAll(/<row(?:\s|>)[\s\S]*?<\/row>/g)]
    const rendered: string[] = []
    for (const row of rows) {
      const cells = [...row[0].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)]
      const values = cells.map(cell => {
        const type = /\bt="([^"]+)"/.exec((cell[1] ?? ''))?.[1]
        const formula = /<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/.exec((cell[2] ?? ''))?.[1]
        const raw = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec((cell[2] ?? ''))?.[1] ?? ''
        const value = type === 's' ? (shared[Number(raw)] ?? raw) : type === 'inlineStr' ? xmlText((cell[2] ?? '')) : decodeXml(raw)
        const ref = /\br="([^"]+)"/.exec((cell[1] ?? ''))?.[1] ?? ''
        return ref + '=' + (formula ? '=' + decodeXml(formula) + (value ? ' [cached: ' + value + ']' : '') : value)
      }).filter(value => !value.endsWith('='))
      if (values.length) rendered.push(values.join(' | '))
      if (rendered.length >= 2000) break
    }
    if (!appendBounded(chunks, 'Sheet ' + name.split('/').pop() + '\n' + rendered.join('\n'))) {
      return { format: 'xlsx', text: chunks.join('\n\n'), parts: unique.length, truncated: true }
    }
  }
  return { format: 'xlsx', text: chunks.join('\n\n'), parts: unique.length, truncated: false }
}

/** Extracts text from Office Open XML in memory; macros, formulas, and embedded objects are never executed. */
export function previewOfficeDocument(data: Buffer, format: 'docx' | 'pptx' | 'xlsx'): OfficePreview {
  if (data.length > 256 * 1024 * 1024) throw new Error('Office document exceeds the 256 MiB read limit.')
  if (format === 'docx') return extractDocx(data)
  if (format === 'pptx') return extractPptx(data)
  return extractXlsx(data)
}
