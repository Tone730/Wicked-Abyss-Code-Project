/**
 * Infinity loop guard — reimplemented for Wicked Abyss, inspired by the
 * opencode-infinity-loop-guard plugin (MIT, Joel Buchholz).
 *
 * Blocks the Nth identical tool call (same name + same input) in a turn,
 * so an agent stuck repeating itself gets a clear tool-result error and a
 * chance to change approach instead of burning steps forever. Different
 * calls are never blocked. Repetitive prose is handled by repeat.ts.
 */

export function toolCallSignature(name: string, input: unknown): string {
  return `${name}:${stableStringify(input)}`
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`
}

export class InfinityLoopGuard {
  private counts = new Map<string, number>()
  private blocked = 0

  constructor(
    private enabled = true,
    private threshold = 3,
  ) {}

  /** Returns a block reason when this identical call hits the threshold, else null. */
  check(name: string, input: unknown): string | null {
    if (!this.enabled) return null
    const sig = toolCallSignature(name, input)
    const count = (this.counts.get(sig) ?? 0) + 1
    this.counts.set(sig, count)
    if (count >= this.threshold) {
      this.blocked++
      return (
        `Infinity loop guard: identical tool call "${name}" blocked at attempt ${count} ` +
        `(threshold ${this.threshold}). It already ran ${count - 1} time(s) with the same input ` +
        `this turn. Change the input, use a different tool, or finish and report — do not repeat it.`
      )
    }
    return null
  }

  get blockedCount(): number {
    return this.blocked
  }

  reset(): void {
    this.counts.clear()
    this.blocked = 0
  }
}

/** Effective step cap: infinite continuation removes the fixed cap (budget 0 = until Stop/guard). */
export function effectiveMaxSteps(
  settings: { infiniteContinuation: boolean; infiniteMaxSteps: number },
  defaultMax: number,
): number {
  if (!settings.infiniteContinuation) return defaultMax
  return settings.infiniteMaxSteps > 0 ? settings.infiniteMaxSteps : Number.POSITIVE_INFINITY
}
