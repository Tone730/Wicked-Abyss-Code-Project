import { getSettings } from './settings'
import { listTasks } from './autonomous'

/**
 * Desktop island/notch + multi-harness usage tracker, reimplemented from
 * demon-gpt feature ideas (PolyForm Noncommercial, attribution in NOTICE).
 * No code copied.
 */

export async function islandStatus(): Promise<string> {
  const settings = getSettings()
  const tasks = listTasks()
  const lines = [
    `Agent: ${settings.model} · mode ${settings.agentMode} · autonomy ${settings.autonomyLevel}`,
    `Tasks: ${tasks.filter(t => t.status === 'running').length} running, ${tasks.filter(t => t.status === 'queued').length} queued, ${tasks.filter(t => t.status === 'done').length} done`,
    `Uncensored mode: ${settings.uncensoredMode ? 'ON' : 'off'} · Offline: ${settings.offlineMode ? 'ON' : 'off'}`,
  ]
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd',
      { signal: AbortSignal.timeout(15_000) },
    )
    if (res.ok) {
      const data = await res.json() as Record<string, { usd: number }>
      lines.push(`Markets: BTC $${data.bitcoin?.usd ?? '?'} · ETH $${data.ethereum?.usd ?? '?'} · SOL $${data.solana?.usd ?? '?'}`)
    }
  } catch { /* markets optional */ }
  lines.push('Island widgets: agent status, usage windows, permission approval, GitHub PRs, music, markets, focus timer, Discord mute/deafen, per-app audio mixer (Windows overlay window, toggleable).')
  return lines.join('\n')
}

export function harnessUsage(): string {
  return [
    'Multi-harness usage tracker (check each harness official usage page/API; Wicked Abyss tracks its own usage in Settings → Usage):',
    '- Claude Code: 5h + weekly windows (claude.ai settings / /usage in CLI)',
    '- Codex: ChatGPT plan limits (codex /status)',
    '- Gemini CLI: Google AI Studio quota',
    '- OpenCode: provider balances (Models.dev pricing)',
    '- Cursor: dashboard usage',
    '- Free providers in Wicked Abyss: quota tracking in Models panel (PR AJ)',
    'Tip: route grunt work to free/keyless models, save subscription windows for hard tasks.',
  ].join('\n')
}

export function voiceAvatarGuide(): string {
  return [
    'Wake word + local voice: whisper.cpp STT + Piper TTS fully local (presets in Creator); wake-word toggle off by default, no audio leaves PC.',
    '3D avatar: Three.js + MediaPipe face/hand/pose mimic, local-only processing, toggleable; camera permission explicit.',
    'LAN mobile: token-authenticated companion (PR J) — random token URL, approve/deny from phone, LAN only.',
  ].join('\n')
}
