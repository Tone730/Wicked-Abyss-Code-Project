/** Convert one grayscale video frame (8-bit luminance) into fixed-width text art. */
export function videoFrameToAscii(
  pixels: Uint8Array,
  width: number,
  height: number,
  ramp = '@%#*+=-:. ',
): string {
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
    throw new Error('Frame dimensions must be positive integers.')
  }
  if (pixels.length !== width * height) throw new Error('Frame byte count does not match its dimensions.')
  if (ramp.length < 2 || ramp.length > 128) throw new Error('ASCII ramp must contain between 2 and 128 characters.')
  const last = ramp.length - 1
  const lines: string[] = []
  for (let y = 0; y < height; y++) {
    let line = ''
    for (let x = 0; x < width; x++) {
      const luminance = pixels[y * width + x] ?? 0
      line += ramp[Math.round((luminance / 255) * last)] ?? ' '
    }
    lines.push(line)
  }
  return lines.join('\n')
}


/** Build time-gated drawtext filters. Frame text files are staged beside the FFmpeg process. */
export function buildAsciiRenderFilters(frameCount: number, fps: number, fontFile: string, fontSize: number, fontColor = 'white'): string {
  if (!Number.isInteger(frameCount) || frameCount < 1 || frameCount > 600) throw new Error('ASCII render requires 1–600 frames.')
  if (!Number.isFinite(fps) || fps < 0.1 || fps > 30) throw new Error('ASCII render FPS must be between 0.1 and 30.')
  if (!Number.isInteger(fontSize) || fontSize < 8 || fontSize > 64) throw new Error('ASCII render font size must be 8–64.')
  if (!/^(white|#[0-9a-f]{6})$/i.test(fontColor)) throw new Error('ASCII render font color must be white or a six-digit RGB hex value.')
  const escapedFont = fontFile.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'").replace(/,/g, '\\,').replace(/\[/g, '\\[').replace(/\]/g, '\\]')
  return Array.from({ length: frameCount }, (_, index) => {
    const start = (index / fps).toFixed(6)
    const end = ((index + 1) / fps).toFixed(6)
    const file = `frame-${String(index + 1).padStart(4, '0')}.txt`
    return `drawtext=fontfile='${escapedFont}':fontsize=${fontSize}:fontcolor=${fontColor}:x=(w-text_w)/2:y=(h-text_h)/2:line_spacing=1:expansion=none:textfile=${file}:enable=gte(t\\,${start})*lt(t\\,${end})`
  }).join(',')
}

export interface AsciiPlayerOptions {
  frames: string[]
  fps: number
  title?: string
  theme?: 'dark' | 'light' | 'green'
}

export function buildAsciiPlayerHtml(options: AsciiPlayerOptions): string {
  if (!Array.isArray(options.frames) || options.frames.length < 1 || options.frames.length > 600) {
    throw new Error('ASCII player requires between 1 and 600 frames.')
  }
  if (!Number.isFinite(options.fps) || options.fps < 0.1 || options.fps > 30) {
    throw new Error('ASCII player FPS must be between 0.1 and 30.')
  }
  const theme = options.theme ?? 'dark'
  const themes = {
    dark: { background: '#0b0e14', foreground: '#e7edf7', accent: '#8b9cff', panel: '#151b27' },
    light: { background: '#f4f6fb', foreground: '#182033', accent: '#465dd8', panel: '#ffffff' },
    green: { background: '#020b06', foreground: '#7dff9a', accent: '#2bff70', panel: '#07150b' },
  }
  const colors = themes[theme]
  if (!colors) throw new Error('Unsupported ASCII player theme.')
  const title = (options.title ?? 'Wicked ASCII Player').replace(/[<>]/g, '').slice(0, 120)
  const safeFrames = JSON.stringify(options.frames).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title>
<style>
:root{color-scheme:${theme === 'light' ? 'light' : 'dark'};font-family:Inter,system-ui,sans-serif}*{box-sizing:border-box}body{margin:0;min-height:100vh;background:${colors.background};color:${colors.foreground};display:grid;place-items:center;padding:24px}.player{width:min(100%,1200px);background:${colors.panel};border:1px solid color-mix(in srgb,${colors.foreground} 18%,transparent);border-radius:18px;padding:18px;box-shadow:0 18px 60px #0003}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}h1{font-size:16px;margin:0}#frame{overflow:auto;min-height:240px;display:grid;place-items:center;padding:20px;margin:16px 0;border-radius:12px;background:${colors.background};color:${colors.foreground};font:clamp(5px,1vw,12px)/1.12 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre;letter-spacing:0;tab-size:2}.controls{display:grid;grid-template-columns:auto minmax(100px,1fr) auto auto;gap:12px;align-items:center}button,select{border:1px solid color-mix(in srgb,${colors.foreground} 22%,transparent);background:${colors.background};color:inherit;border-radius:9px;padding:9px 13px;font:inherit}button{cursor:pointer}button.primary{background:${colors.accent};color:#fff;border-color:transparent}input{accent-color:${colors.accent};width:100%}.meta{font-size:12px;opacity:.7;margin-top:12px}@media(max-width:620px){.controls{grid-template-columns:1fr 1fr}#frame{justify-content:start}}
</style></head><body><main class="player"><div class="top"><h1>${safeTitle}</h1><span id="count">Frame 1 / ${options.frames.length}</span></div><pre id="frame" aria-live="off"></pre><div class="controls"><button id="toggle" class="primary" type="button">Play</button><input id="seek" type="range" min="0" max="${options.frames.length - 1}" value="0" aria-label="Frame position"><select id="speed" aria-label="Playback speed"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select><button id="restart" type="button">Restart</button></div><p class="meta">Animated ASCII · ${options.fps} source FPS · ${options.frames.length} frames · Works offline in this browser</p></main>
<script>
const frames=${safeFrames};const sourceFps=${options.fps};const frame=document.getElementById('frame');const count=document.getElementById('count');const seek=document.getElementById('seek');const toggle=document.getElementById('toggle');const speed=document.getElementById('speed');let index=0;let playing=false;let timer=null;
function show(next){index=Math.max(0,Math.min(frames.length-1,next));frame.textContent=frames[index];seek.value=String(index);count.textContent='Frame '+(index+1)+' / '+frames.length}
function stop(){playing=false;toggle.textContent='Play';if(timer!==null)clearInterval(timer);timer=null}
function play(){if(playing)return;if(index>=frames.length-1)show(0);playing=true;toggle.textContent='Pause';timer=setInterval(()=>{if(index>=frames.length-1){stop();return}show(index+1)},1000/(sourceFps*Number(speed.value)))}
toggle.addEventListener('click',()=>playing?stop():play());seek.addEventListener('input',()=>{show(Number(seek.value));if(playing){stop();play()}});speed.addEventListener('change',()=>{if(playing){stop();play()}});document.getElementById('restart').addEventListener('click',()=>{stop();show(0)});document.addEventListener('keydown',event=>{if(event.code==='Space'&&event.target.tagName!=='INPUT'&&event.target.tagName!=='SELECT'){event.preventDefault();playing?stop():play()}else if(event.code==='ArrowRight')show(index+1);else if(event.code==='ArrowLeft')show(index-1)});show(0);
</script></body></html>
`
}

export function parseAsciiSequence(source: string): { frames: string[]; fps: number } {
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const markers = [...normalized.matchAll(/^FRAME\s+\d{4,}\s*$/gm)]
  if (!markers.length) throw new Error('No FRAME markers found in the ASCII sequence.')
  if (markers.length > 600) throw new Error('ASCII sequence exceeds the 600-frame playback limit.')
  const frames: string[] = []
  for (let index = 0; index < markers.length; index++) {
    const marker = markers[index]!
    const start = (marker.index ?? 0) + marker[0].length
    const end = index + 1 < markers.length ? markers[index + 1]!.index! : normalized.length
    const frame = normalized.slice(start, end).replace(/^\n/, '').replace(/\n+$/, '')
    if (!frame) throw new Error(`ASCII frame ${index + 1} is empty.`)
    frames.push(frame)
  }
  const fpsMatch = normalized.match(/Sample rate:\s*(\d+(?:\.\d+)?)\s*fps/i)
  const fps = fpsMatch ? Number(fpsMatch[1]) : 6
  if (!Number.isFinite(fps) || fps < 0.1 || fps > 30) throw new Error('ASCII sequence sample rate must be between 0.1 and 30 FPS.')
  return { frames, fps }
}


export function parseFfmpegShowInfoTimestamp(line: string): number | null {
  const match = line.match(/pts_time:([+-]?(?:\d+(?:\.\d*)?|\.\d+))/)
  if (!match) return null
  const timestamp = Number(match[1])
  return Number.isFinite(timestamp) ? timestamp : null
}
