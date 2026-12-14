import { app } from 'electron'
import { isTrustedInstallerUrl, readBoundedResponse, verifySha256Digest } from './update-integrity'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { APP_ROOT, RESOURCES } from './paths'

const REPO = 'Tone730/Wicked-Abyss-Code-Project'

export interface UpdateStatus {
  behind: boolean
  local: string
  remote: string
  message: string
}

/**
 * Commit the installer was built from. Installed copies have no .git, so the
 * publish script leaves this file next to the resources and it is what
 * "Check Update" compares against.
 */
function builtSha(): string {
  try {
    // PowerShell writes build.json as UTF-8 with a BOM; strip it or JSON.parse throws
    // and Check Update would always report "up to date" on an installed copy.
    const raw = fs.readFileSync(path.join(RESOURCES, 'build.json'), 'utf8').replace(/^\\uFEFF/, '')
    const data = JSON.parse(raw) as { commit?: string }
    return (data.commit ?? '').trim()
  } catch {
    return ''
  }
}

function localSha(): string {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: APP_ROOT, encoding: 'utf8', windowsHide: true }).trim()
  } catch {
    return builtSha()
  }
}

export async function checkForUpdate(): Promise<UpdateStatus> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/commits/main`, {
    headers: { 'User-Agent': 'Wicked AI', Accept: 'application/vnd.github+json' },
  })
  if (!res.ok) throw new Error(`GitHub respondió ${res.status}`)
  const data = await res.json() as { sha?: string; commit?: { message?: string } }
  const remote = data.sha ?? ''
  const local = localSha()
  return {
    behind: remote.length > 0 && local.length > 0 && remote !== local,
    local: local.slice(0, 7),
    remote: remote.slice(0, 7),
    message: (data.commit?.message ?? '').split('\\n')[0] ?? '',
  }
}

async function downloadInstaller(): Promise<string> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { 'User-Agent': 'Wicked AI', Accept: 'application/vnd.github+json' },
  })
  if (!res.ok) throw new Error(`GitHub respondió ${res.status}`)
  const data = await res.json() as { assets?: { name: string; browser_download_url: string; digest?: string | null }[] }
  const asset = data.assets?.find(item => typeof item.name === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}\\.exe$/i.test(item.name))
  if (!asset) throw new Error('La release no tiene un instalador con nombre válido.')
  if (!asset.digest || !/^sha256:[a-f0-9]{64}$/i.test(asset.digest)) {
    throw new Error('La release no publica un SHA-256 verificable; por seguridad, la actualización se ha detenido.')
  }
  if (!isTrustedInstallerUrl(asset.browser_download_url)) {
    throw new Error('La URL del instalador no es un enlace HTTPS de GitHub.')
  }
  const file = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'Wicked AI' } })
  if (!file.ok) throw new Error(`No se pudo bajar el instalador (${file.status}).`)
  if (!isTrustedInstallerUrl(file.url)) {
    await file.body?.cancel()
    throw new Error('La descarga del instalador redirigió a un host no autorizado.')
  }
  const bytes = await readBoundedResponse(file, 512 * 1024 * 1024)
  if (bytes.length === 0 || bytes.length > 512 * 1024 * 1024) throw new Error('El tamaño del instalador no es válido.')
  if (!verifySha256Digest(bytes, asset.digest)) {
    throw new Error('La verificación SHA-256 del instalador ha fallado; no se ejecutará.')
  }

  // A fresh private directory and exclusive create prevent predictable temp-file
  // collisions or following/replacing a pre-created path in the shared temp folder.
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-ai-update-'))
  const dest = path.join(directory, asset.name)
  try {
    fs.writeFileSync(dest, bytes, { flag: 'wx', mode: 0o600 })
    return dest
  } catch (error) {
    fs.rmSync(directory, { recursive: true, force: true })
    throw error
  }
}

/** Pull the latest push, or download the installer, then close so the new copy can open. */
export async function installUpdate(): Promise<void> {
  if (fs.existsSync(path.join(APP_ROOT, '.git'))) {
    execFileSync('git', ['pull', '--ff-only', 'origin', 'main'], { cwd: APP_ROOT, windowsHide: true })
    app.relaunch()
    app.exit(0)
    return
  }
  const installer = await downloadInstaller()
  spawn(installer, [], { detached: true, stdio: 'ignore' }).unref()
  app.exit(0)
}
