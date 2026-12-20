import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { tr } from './i18n'
import { expandHome } from './paths'
import { getSettings } from './settings'
import type { Tool, ToolContext, ToolResult } from './tools'

/**
 * Image generation: Pollinations (keyless cloud) plus local Stable Diffusion
 * through AUTOMATIC1111/Forge or ComfyUI. "auto" prefers a running local
 * engine (free and private) and falls back to Pollinations. The whole tool
 * can be switched off in Settings -> Connection.
 */

type Engine = 'auto' | 'pollinations' | 'a1111' | 'comfyui'

function str(input: Record<string, unknown>, key: string, required = true): string {
  const value = input[key]
  if (typeof value === 'string' && (value.length > 0 || !required)) return value
  if (!required && (value === undefined || value === null)) return ''
  throw new Error(tr(`Falta el parámetro "${key}" (texto).`, `Missing the "${key}" parameter (text).`))
}

function num(input: Record<string, unknown>, key: string): number | undefined {
  const value = input[key]
  if (value === undefined || value === null) return undefined
  const n = typeof value === 'string' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isFinite(n)) {
    throw new Error(tr(`El parámetro "${key}" debe ser un número.`, `The "${key}" parameter must be a number.`))
  }
  return n
}

function clampSize(value: number | undefined): number {
  const n = Math.round(value ?? 1024)
  return Math.min(2048, Math.max(256, n - (n % 8)))
}

function slug(text: string): string {
  const clean = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return clean || 'image'
}

function outputPath(input: Record<string, unknown>, workspace: string): string {
  const given = str(input, 'output', false).trim()
  if (given) {
    const resolved = path.resolve(workspace, expandHome(given))
    return /\.(png|jpe?g|webp)$/i.test(resolved) ? resolved : `${resolved}.png`
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  return path.join(workspace, 'abyss-images', `${slug(str(input, 'prompt'))}-${stamp}.png`)
}

async function probe(url: string, signal: AbortSignal): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(900)]) })
    return res.ok
  } catch {
    return false
  }
}

interface Generated {
  bytes: Buffer
  engine: string
  detail: string
}

async function viaPollinations(
  prompt: string, width: number, height: number, seed: number | undefined, model: string, signal: AbortSignal,
): Promise<Generated> {
  const params = new URLSearchParams({
    width: String(width),
    height: String(height),
    model: model || 'flux',
    nologo: 'true',
    ...(seed !== undefined ? { seed: String(Math.round(seed)) } : {}),
  })
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${params}`
  const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(180_000)]) })
  if (!res.ok) {
    throw new Error(tr(
      `Pollinations respondió ${res.status}. Puede ser el límite gratuito; espera un momento o arranca AUTOMATIC1111/ComfyUI en local.`,
      `Pollinations answered ${res.status}. It may be the free rate limit; wait a moment or start AUTOMATIC1111/ComfyUI locally.`,
    ))
  }
  const type = res.headers.get('content-type') ?? ''
  if (!type.startsWith('image/')) {
    throw new Error(tr('Pollinations no devolvió una imagen.', 'Pollinations did not return an image.'))
  }
  return { bytes: Buffer.from(await res.arrayBuffer()), engine: 'Pollinations', detail: `model ${model || 'flux'}` }
}

async function viaA1111(
  base: string, prompt: string, negative: string, width: number, height: number,
  seed: number | undefined, steps: number | undefined, signal: AbortSignal,
): Promise<Generated> {
  const res = await fetch(`${base}/sdapi/v1/txt2img`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      prompt,
      negative_prompt: negative,
      width,
      height,
      steps: Math.round(steps ?? 28),
      seed: seed !== undefined ? Math.round(seed) : -1,
      cfg_scale: 7,
      sampler_name: 'DPM++ 2M',
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(600_000)]),
  })
  if (!res.ok) {
    throw new Error(tr(
      `AUTOMATIC1111 respondió ${res.status} en ${base}. ¿Está arrancado con --api?`,
      `AUTOMATIC1111 answered ${res.status} at ${base}. Is it running with --api?`,
    ))
  }
  const data = await res.json() as { images?: string[]; info?: string }
  const first = data.images?.[0]
  if (!first) throw new Error(tr('AUTOMATIC1111 no devolvió ninguna imagen.', 'AUTOMATIC1111 returned no image.'))
  const base64 = first.replace(/^data:image\/\w+;base64,/, '')
  return { bytes: Buffer.from(base64, 'base64'), engine: 'AUTOMATIC1111', detail: base }
}

async function viaComfy(
  base: string, prompt: string, negative: string, width: number, height: number,
  seed: number | undefined, steps: number | undefined, checkpointWanted: string,
  signal: AbortSignal, onOutput: (chunk: string) => void,
): Promise<Generated> {
  // Pick a checkpoint that actually exists on that ComfyUI install.
  const infoRes = await fetch(`${base}/object_info/CheckpointLoaderSimple`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  })
  if (!infoRes.ok) {
    throw new Error(tr(`ComfyUI no respondió en ${base}.`, `ComfyUI did not answer at ${base}.`))
  }
  const info = await infoRes.json() as {
    CheckpointLoaderSimple?: { input?: { required?: { ckpt_name?: [string[]] } } }
  }
  const checkpoints = info.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] ?? []
  if (checkpoints.length === 0) {
    throw new Error(tr(
      'ComfyUI no tiene ningún checkpoint en models/checkpoints. Descarga uno (p. ej. SDXL o Flux) y vuelve a intentarlo.',
      'ComfyUI has no checkpoint in models/checkpoints. Download one (e.g. SDXL or Flux) and try again.',
    ))
  }
  const checkpoint = checkpoints.includes(checkpointWanted) ? checkpointWanted : checkpoints[0]!
  const workflow = {
    '3': {
      class_type: 'KSampler',
      inputs: {
        seed: seed !== undefined ? Math.round(seed) : Math.floor(Math.random() * 2 ** 31),
        steps: Math.round(steps ?? 28),
        cfg: 7,
        sampler_name: 'dpmpp_2m',
        scheduler: 'karras',
        denoise: 1,
        model: ['4', 0],
        positive: ['6', 0],
        negative: ['7', 0],
        latent_image: ['5', 0],
      },
    },
    '4': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: checkpoint } },
    '5': { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: 1 } },
    '6': { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: ['4', 1] } },
    '7': { class_type: 'CLIPTextEncode', inputs: { text: negative, clip: ['4', 1] } },
    '8': { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['4', 2] } },
    '9': { class_type: 'SaveImage', inputs: { filename_prefix: 'abysscode', images: ['8', 0] } },
  }
  const queued = await fetch(`${base}/prompt`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: workflow, client_id: randomUUID() }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
  })
  if (!queued.ok) {
    const detail = (await queued.text()).slice(0, 300)
    throw new Error(tr(`ComfyUI rechazó el trabajo (${queued.status}): ${detail}`, `ComfyUI rejected the job (${queued.status}): ${detail}`))
  }
  const { prompt_id: promptId } = await queued.json() as { prompt_id: string }
  onOutput(tr(`ComfyUI generando con ${checkpoint}…\n`, `ComfyUI generating with ${checkpoint}…\n`))

  const deadline = Date.now() + 600_000
  while (Date.now() < deadline) {
    if (signal.aborted) throw new Error(tr('Cancelado.', 'Cancelled.'))
    await new Promise(resolve => setTimeout(resolve, 1_500))
    const historyRes = await fetch(`${base}/history/${promptId}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    }).catch(() => null)
    if (!historyRes?.ok) continue
    const history = await historyRes.json() as Record<string, {
      outputs?: Record<string, { images?: { filename: string; subfolder: string; type: string }[] }>
      status?: { status_str?: string }
    }>
    const entry = history[promptId]
    if (!entry) continue
    if (entry.status?.status_str === 'error') {
      throw new Error(tr('ComfyUI falló generando la imagen; mira su consola.', 'ComfyUI failed generating the image; check its console.'))
    }
    const image = Object.values(entry.outputs ?? {}).flatMap(o => o.images ?? [])[0]
    if (!image) continue
    const view = new URLSearchParams({ filename: image.filename, subfolder: image.subfolder, type: image.type })
    const fileRes = await fetch(`${base}/view?${view}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
    })
    if (!fileRes.ok) throw new Error(tr('No se pudo descargar la imagen de ComfyUI.', 'Could not download the image from ComfyUI.'))
    return { bytes: Buffer.from(await fileRes.arrayBuffer()), engine: 'ComfyUI', detail: checkpoint }
  }
  throw new Error(tr('ComfyUI tardó demasiado (10 min).', 'ComfyUI took too long (10 min).'))
}

const imageGenerate: Tool = {
  kind: 'write',
  schema: {
    name: 'image_generate',
    description:
      'Generate an image from a text prompt and save it in the workspace; the image is also returned so you can see it. ' +
      'Engines: "auto" (default) uses a running local AUTOMATIC1111/Forge or ComfyUI if there is one, otherwise Pollinations (keyless cloud, rate-limited). ' +
      'Force one with engine="pollinations" | "a1111" | "comfyui". Local engine URLs are set in Settings -> Connection. ' +
      'Use it for artwork, logos, mockups, textures, game assets and page imagery.',
    input_schema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'What to draw, in detail. English prompts usually work best.' },
        engine: { type: 'string', description: 'auto (default), pollinations, a1111 or comfyui.' },
        negative_prompt: { type: 'string', description: 'What to avoid. Local engines only. Optional.' },
        width: { type: 'number', description: 'Width in pixels (256-2048, default 1024).' },
        height: { type: 'number', description: 'Height in pixels (256-2048, default 1024).' },
        seed: { type: 'number', description: 'Seed for reproducible results. Optional.' },
        steps: { type: 'number', description: 'Sampling steps for local engines (default 28). Optional.' },
        model: { type: 'string', description: 'Pollinations model (default flux) or ComfyUI checkpoint file name. Optional.' },
        output: { type: 'string', description: 'Where to save it, relative to the workspace. Defaults to abyss-images/<prompt>-<time>.png.' },
      },
      required: ['prompt'],
    },
  },
  paths: (input, ws) => {
    const given = typeof input.output === 'string' ? input.output.trim() : ''
    return [given ? path.resolve(ws, expandHome(given)) : path.join(ws, 'abyss-images')]
  },
  async run(input, ctx: ToolContext): Promise<ToolResult> {
    const settings = getSettings()
    if (!settings.imageGenEnabled) {
      return {
        text: tr(
          'La generación de imágenes está apagada. Actívala en Ajustes → Conexión.',
          'Image generation is switched off. Turn it on in Settings → Connection.',
        ),
        isError: true,
      }
    }
    const prompt = str(input, 'prompt')
    const negative = str(input, 'negative_prompt', false)
    const width = clampSize(num(input, 'width'))
    const height = clampSize(num(input, 'height'))
    const seed = num(input, 'seed')
    const steps = num(input, 'steps')
    const model = str(input, 'model', false).trim()
    const wanted = (str(input, 'engine', false).trim().toLowerCase() || 'auto') as Engine
    if (!['auto', 'pollinations', 'a1111', 'comfyui'].includes(wanted)) {
      return { text: tr(`Motor desconocido: ${wanted}. Usa auto, pollinations, a1111 o comfyui.`, `Unknown engine: ${wanted}. Use auto, pollinations, a1111 or comfyui.`), isError: true }
    }

    let engine: Exclude<Engine, 'auto'> = wanted === 'auto' ? 'pollinations' : wanted
    if (wanted === 'auto') {
      if (await probe(`${settings.a1111Url}/sdapi/v1/options`, ctx.signal)) engine = 'a1111'
      else if (await probe(`${settings.comfyUrl}/system_stats`, ctx.signal)) engine = 'comfyui'
    }
    ctx.onOutput(tr(`Generando imagen con ${engine}…\n`, `Generating image with ${engine}…\n`))

    const generated = engine === 'pollinations'
      ? await viaPollinations(prompt, width, height, seed, model, ctx.signal)
      : engine === 'a1111'
        ? await viaA1111(settings.a1111Url, prompt, negative, width, height, seed, steps, ctx.signal)
        : await viaComfy(settings.comfyUrl, prompt, negative, width, height, seed, steps, model, ctx.signal, ctx.onOutput)

    const file = outputPath(input, ctx.workspace)
    await fs.promises.mkdir(path.dirname(file), { recursive: true })
    await fs.promises.writeFile(file, generated.bytes)
    const kb = Math.round(generated.bytes.length / 1024)
    const text = tr(
      `Imagen generada con ${generated.engine} (${generated.detail}), ${width}x${height}, ${kb} KB.\nGuardada en: ${file}`,
      `Image generated with ${generated.engine} (${generated.detail}), ${width}x${height}, ${kb} KB.\nSaved to: ${file}`,
    )
    // Show it to the model too, unless it is huge.
    return generated.bytes.length <= 4 * 1024 * 1024
      ? { text, image: { data: generated.bytes.toString('base64'), mediaType: 'image/png' } }
      : { text }
  },
}

export const IMAGE_TOOLS: Tool[] = [imageGenerate]
