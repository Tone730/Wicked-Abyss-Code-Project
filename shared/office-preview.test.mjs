import test from 'node:test'
import assert from 'node:assert/strict'
import { previewOfficeDocument } from './office-preview.ts'

function crc32(data) {
  let crc = 0xffffffff
  for (const byte of data) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function zip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, value] of entries) {
    const filename = Buffer.from(name)
    const body = Buffer.from(value)
    const crc = crc32(body)
    const local = Buffer.alloc(30 + filename.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(body.length, 22)
    local.writeUInt16LE(filename.length, 26)
    filename.copy(local, 30)
    locals.push(local, body)
    const central = Buffer.alloc(46 + filename.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(body.length, 24)
    central.writeUInt16LE(filename.length, 28)
    filename.copy(central, 46)
    central.writeUInt32LE(offset, 42)
    centrals.push(central)
    offset += local.length + body.length
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

test('extracts DOCX paragraph text without executing embedded content', () => {
  const data = zip([['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>Hello &amp; world</w:t></w:r></w:p><w:p><w:r><w:t>Second paragraph</w:t></w:r></w:p></w:body></w:document>']])
  const result = previewOfficeDocument(data, 'docx')
  assert.equal(result.text, 'Hello & world\\nSecond paragraph')
  assert.equal(result.format, 'docx')
})

test('extracts PPTX slide text in slide order', () => {
  const data = zip([
    ['ppt/slides/slide2.xml', '<a:p><a:r><a:t>Second</a:t></a:r></a:p>'],
    ['ppt/slides/slide1.xml', '<a:p><a:r><a:t>First</a:t></a:r></a:p>'],
  ])
  const result = previewOfficeDocument(data, 'pptx')
  assert.equal(result.text, 'First\\n\\nSecond')
  assert.equal(result.parts, 2)
})

test('extracts XLSX shared strings and labels formulas without calculating them', () => {
  const data = zip([
    ['xl/sharedStrings.xml', '<sst><si><t>Revenue</t></si></sst>'],
    ['xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><f>SUM(B2:B4)</f><v>12</v></c></row></sheetData></worksheet>'],
  ])
  const result = previewOfficeDocument(data, 'xlsx')
  assert.match(result.text, /A1=Revenue/)
  assert.match(result.text, /B1==SUM\\(B2:B4\\) \\[cached: 12\\]/)
})

test('rejects XML entity declarations', () => {
  const data = zip([['word/document.xml', '<!DOCTYPE x [<!ENTITY boom "bad">]><w:p><w:t>&boom;</w:t></w:p>']])
  assert.throws(() => previewOfficeDocument(data, 'docx'), /entities are not accepted/)
})
