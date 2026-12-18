import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectFileType } from '../shared/file-intelligence.ts'

test('identifies PDF and image signatures regardless of extension',()=>{
 assert.equal(inspectFileType(Buffer.from('%PDF-1.7'),'wrong.png').format,'PDF')
 assert.equal(inspectFileType(Buffer.from([137,80,78,71,13,10,26,10]),'image.bin').category,'image')
})
test('identifies archive containers without guessing their inner format',()=>{
 const result=inspectFileType(Buffer.from([80,75,3,4]),'report.docx')
 assert.equal(result.format,'ZIP container');assert.equal(result.category,'archive');assert.match(result.note,/verify package entries/)
})
test('recognizes executable, database, capture, and audio signatures',()=>{
 assert.equal(inspectFileType(Buffer.from([127,69,76,70]),'app.bin').format,'ELF')
 assert.equal(inspectFileType(Buffer.from('SQLite format 3\0'),'data.bin').category,'database')
 assert.equal(inspectFileType(Buffer.from([0xd4,0xc3,0xb2,0xa1]),'capture.bin').category,'network')
 assert.equal(inspectFileType(Buffer.from('ID3'),'song.bin').category,'audio')
})
test('distinguishes content detection from extension-only hints',()=>{
 assert.equal(inspectFileType(Buffer.from('hello world'),'data.unknown').confidence,'text-encoding')
 assert.equal(inspectFileType(Buffer.from([0,1,2,3]),'report.pdf').confidence,'extension-only')
})
test('does not trust an unrelated executable extension',()=>{
 const result=inspectFileType(Buffer.from([0,1,2,3]),'run.exe')
 assert.equal(result.category,'unknown');assert.equal(result.confidence,'unknown');assert.match(result.note,/never execute/)
})
