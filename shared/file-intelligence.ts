import path from 'node:path'

export type FileCategory = 'text'|'image'|'audio'|'video'|'archive'|'document'|'executable'|'database'|'network'|'font'|'unknown'
export interface FileTypeReport { format:string; mime:string; category:FileCategory; confidence:'signature'|'text-encoding'|'extension-only'|'unknown'; note:string }

const signatures: Array<{match:(b:Buffer)=>boolean;format:string;mime:string;category:FileCategory;note:string}> = [
 {match:b=>b.length>=5&&b.toString('ascii',0,5)==='%PDF-',format:'PDF',mime:'application/pdf',category:'document',note:'PDF document; text extraction requires a PDF parser.'},
 {match:b=>b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),format:'PNG',mime:'image/png',category:'image',note:'Raster image.'},
 {match:b=>b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255,format:'JPEG',mime:'image/jpeg',category:'image',note:'Raster image.'},
 {match:b=>b.length>=6&&/^GIF8[79]a$/.test(b.toString('ascii',0,6)),format:'GIF',mime:'image/gif',category:'image',note:'Static or animated raster image.'},
 {match:b=>b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP',format:'WebP',mime:'image/webp',category:'image',note:'Raster image; may be animated.'},
 {match:b=>b.length>=12&&b.toString('ascii',4,8)==='ftyp',format:'ISO Base Media (MP4/MOV family)',mime:'video/mp4',category:'video',note:'MP4/MOV-family container; inspect streams for exact codecs.'},
 {match:b=>b.length>=4&&b.toString('ascii',0,4)==='OggS',format:'Ogg',mime:'application/ogg',category:'audio',note:'Ogg container; inspect streams to identify codecs.'},
 {match:b=>b.length>=4&&b.toString('ascii',0,4)==='fLaC',format:'FLAC',mime:'audio/flac',category:'audio',note:'Lossless audio.'},
 {match:b=>(b.length>=3&&b.toString('ascii',0,3)==='ID3')||(b.length>=2&&b[0]===255&&(b[1]!&224)===224),format:'MP3',mime:'audio/mpeg',category:'audio',note:'MPEG audio stream.'},
 {match:b=>b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WAVE',format:'WAVE',mime:'audio/wav',category:'audio',note:'Wave audio.'},
 {match:b=>b.length>=4&&b[0]===80&&b[1]===75&&[3,5,7].includes(b[2]!)&&[4,6,8].includes(b[3]!),format:'ZIP container',mime:'application/zip',category:'archive',note:'ZIP-based format; could be Office, ODT/ODS, APK, or another archive. Inspect entries before extraction.'},
 {match:b=>b.length>=6&&b.subarray(0,6).equals(Buffer.from([55,122,188,175,39,28])),format:'7-Zip',mime:'application/x-7z-compressed',category:'archive',note:'Archive; list entries before extraction.'},
 {match:b=>b.length>=7&&b.toString('ascii',0,7)==='Rar!\x1a\x07',format:'RAR',mime:'application/vnd.rar',category:'archive',note:'Archive; list entries before extraction.'},
 {match:b=>b.length>=2&&b.toString('ascii',0,2)==='MZ',format:'Windows PE/DOS executable candidate',mime:'application/vnd.microsoft.portable-executable',category:'executable',note:'Validate PE header and architecture. Never execute automatically.'},
 {match:b=>b.length>=4&&b.subarray(0,4).equals(Buffer.from([127,69,76,70])),format:'ELF',mime:'application/x-elf',category:'executable',note:'Executable/linkable format. Static inspection only.'},
 {match:b=>b.length>=4&&['feedface','feedfacf','cefaedfe','cffaedfe'].includes(b.subarray(0,4).toString('hex')),format:'Mach-O',mime:'application/x-mach-binary',category:'executable',note:'Apple executable format. Static inspection only.'},
 {match:b=>b.length>=16&&b.toString('ascii',0,15)==='SQLite format 3',format:'SQLite',mime:'application/vnd.sqlite3',category:'database',note:'Database; inspect schema and query read-only first.'},
 {match:b=>b.length>=4&&b.toString('ascii',0,4)==='PAR1',format:'Apache Parquet',mime:'application/vnd.apache.parquet',category:'database',note:'Columnar data; requires a Parquet reader.'},
 {match:b=>b.length>=4&&b.subarray(0,4).equals(Buffer.from([0,97,115,109])),format:'WebAssembly',mime:'application/wasm',category:'executable',note:'WebAssembly module; validate statically before runtime.'},
 {match:b=>b.length>=4&&['d4c3b2a1','a1b2c3d4','4d3cb2a1','a1b23c4d'].includes(b.subarray(0,4).toString('hex')),format:'PCAP',mime:'application/vnd.tcpdump.pcap',category:'network',note:'Packet capture; analyze as data, never execute.'},
 {match:b=>b.length>=4&&b.toString('ascii',0,4)==='wOFF',format:'WOFF font',mime:'font/woff',category:'font',note:'Web font.'},
 {match:b=>b.length>=4&&b.toString('ascii',0,4)==='wOF2',format:'WOFF2 font',mime:'font/woff2',category:'font',note:'Web font.'},
]
const hints:Record<string,Pick<FileTypeReport,'format'|'mime'|'category'|'note'>> = {
 '.docx':{format:'Office Open XML Word document (extension hint)',mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',category:'document',note:'ZIP-based document; verify package entries before parsing.'},
 '.xlsx':{format:'Office Open XML spreadsheet (extension hint)',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',category:'document',note:'ZIP-based workbook; verify package entries before parsing.'},
 '.pptx':{format:'Office Open XML presentation (extension hint)',mime:'application/vnd.openxmlformats-officedocument.presentationml.presentation',category:'document',note:'ZIP-based presentation; verify package entries before parsing.'},
 '.json':{format:'JSON text (extension hint)',mime:'application/json',category:'text',note:'Parse and validate before use.'},
 '.xml':{format:'XML text (extension hint)',mime:'application/xml',category:'text',note:'Use an entity-safe parser; disable external entities.'},
 '.csv':{format:'CSV text (extension hint)',mime:'text/csv',category:'text',note:'Inspect encoding and delimiter.'},
 '.txt':{format:'Plain text (extension hint)',mime:'text/plain',category:'text',note:'Text file.'},
 '.md':{format:'Markdown text (extension hint)',mime:'text/markdown',category:'text',note:'Markdown document.'},
 '.yaml':{format:'YAML text (extension hint)',mime:'application/yaml',category:'text',note:'Use safe parser settings.'},
 '.yml':{format:'YAML text (extension hint)',mime:'application/yaml',category:'text',note:'Use safe parser settings.'},
 '.srt':{format:'SubRip subtitles (extension hint)',mime:'application/x-subrip',category:'text',note:'Validate cue structure and timestamps.'},
 '.vtt':{format:'WebVTT subtitles (extension hint)',mime:'text/vtt',category:'text',note:'Validate cue structure and timestamps.'},
 '.psd':{format:'Photoshop document (extension hint)',mime:'image/vnd.adobe.photoshop',category:'image',note:'Layered image; requires a compatible parser.'},
 '.dcm':{format:'DICOM medical image (extension hint)',mime:'application/dicom',category:'document',note:'Potentially sensitive medical data; use a DICOM parser.'},
 '.blend':{format:'Blender project (extension hint)',mime:'application/x-blender',category:'document',note:'Requires Blender for scene inspection.'},
}
export function inspectFileType(sample:Buffer,filename:string):FileTypeReport {
 for(const s of signatures) if(s.match(sample)) return {format:s.format,mime:s.mime,category:s.category,confidence:'signature',note:s.note}
 if(sample.length>0&&!sample.includes(0)){try{new TextDecoder('utf-8',{fatal:true}).decode(sample);return {format:'UTF-8 text',mime:'text/plain; charset=utf-8',category:'text',confidence:'text-encoding',note:'Valid UTF-8 text; parse according to its actual format.'}}catch{/* fall through */}}
 const hint=hints[path.extname(filename).toLowerCase()]
 if(hint) return {...hint,confidence:'extension-only'}
 return {format:'Unknown binary or unsupported format',mime:'application/octet-stream',category:'unknown',confidence:'unknown',note:'No supported signature recognized. Preserve the source and use a matching parser/plugin; never execute it automatically.'}
}
