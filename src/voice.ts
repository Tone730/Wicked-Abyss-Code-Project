/**
 * Voice in/out for the composer.
 *
 * Speech recognition: the Web Speech API first (free where the browser
 * supports it); Electron usually has no recognition service, so callers fall
 * back to recording audio and transcribing it with Whisper (see main.ts
 * voice:transcribe). Read-aloud uses speechSynthesis, fully local.
 */

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  start(): void
  stop(): void
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
}

function recognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as Record<string, unknown>
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
  return typeof ctor === 'function' ? ctor as new () => SpeechRecognitionLike : null
}

/**
 * Try the Web Speech API once. Resolves with the transcript, or null when it
 * is unavailable/fails so the caller can record + Whisper instead.
 */
export function recognizeOnce(lang: string): Promise<string | null> {
  const Ctor = recognitionCtor()
  if (!Ctor) return Promise.resolve(null)
  return new Promise(resolve => {
    let settled = false
    const done = (value: string | null) => {
      if (!settled) {
        settled = true
        resolve(value)
      }
    }
    try {
      const recognition = new Ctor()
      recognition.lang = lang
      recognition.interimResults = false
      recognition.continuous = false
      recognition.onresult = event => {
        const transcript = event.results[0]?.[0]?.transcript ?? ''
        done(transcript.trim() || null)
      }
      recognition.onerror = () => done(null)
      recognition.onend = () => done(null)
      recognition.start()
      // Some builds hang without a service; do not wait forever.
      setTimeout(() => {
        try { recognition.stop() } catch { /* already stopped */ }
        done(null)
      }, 12_000)
    } catch {
      done(null)
    }
  })
}

/** Record from the microphone until stop() is called; returns base64 audio. */
export interface Recording {
  stop(): Promise<{ base64: string; mimeType: string }>
  cancel(): void
}

export async function startRecording(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
    .find(type => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) ?? ''
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
  const chunks: Blob[] = []
  recorder.ondataavailable = event => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  recorder.start(250)
  const release = () => stream.getTracks().forEach(track => track.stop())
  return {
    stop() {
      return new Promise(resolve => {
        recorder.onstop = async () => {
          release()
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
          const buffer = await blob.arrayBuffer()
          let binary = ''
          const bytes = new Uint8Array(buffer)
          for (let i = 0; i < bytes.length; i += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
          }
          resolve({ base64: btoa(binary), mimeType: blob.type })
        }
        recorder.stop()
      })
    },
    cancel() {
      try { recorder.stop() } catch { /* already stopped */ }
      release()
    },
  }
}

/** Strip markdown/code so read-aloud sounds like speech, not syntax. */
export function speakable(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~|-]{1,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4_000)
}

export function speak(text: string, lang: string): void {
  const clean = speakable(text)
  if (!clean || typeof speechSynthesis === 'undefined') return
  speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(clean)
  utterance.lang = lang === 'es' ? 'es-ES' : 'en-US'
  utterance.rate = 1.05
  speechSynthesis.speak(utterance)
}

export function stopSpeaking(): void {
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
}
