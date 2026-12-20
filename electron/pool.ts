/**
 * Legit keyless-pool pacing: per-lane token buckets from published limits,
 * Retry-After cooldowns, response/catalog caches, queue-aware dispatch.
 * No proxy/IP rotation, no limit circumvention — we spread our own requests
 * across lanes we are allowed to use and back off when a lane says so.
 */

export interface LaneLimit { capacity: number; refillPerMs: number; note: string }

/** Published anonymous/free limits; conservative where unpublished. */
export const LANE_LIMITS: Record<string, LaneLimit> = {
  // OVH anonymous: 2 req/min per IP per model — bucket per provider+model.
  ovh: { capacity: 2, refillPerMs: 2 / 60_000, note: '2/min/model anonymous' },
  // Kilo anonymous free: ~200 req/hr/IP.
  kilo: { capacity: 10, refillPerMs: 200 / 3_600_000, note: '~200/hr/IP anonymous' },
  blockrun: { capacity: 4, refillPerMs: 4 / 60_000, note: 'capacity 429s rotate' },
  jarvisclaw: { capacity: 4, refillPerMs: 4 / 60_000, note: 'unpublished — conservative' },
  pollinations: { capacity: 2, refillPerMs: 2 / 60_000, note: 'anonymous tier rate-limited' },
  vlmrun: { capacity: 2, refillPerMs: 10 / 60_000, note: '10/min, 30/hr, 100/day per IP' },
  flm: { capacity: 2, refillPerMs: 2 / 60_000, note: 'unpublished — conservative' },
  // AI Horde anonymous: lowest queue priority, volunteer capacity varies.
  aihorde: { capacity: 1, refillPerMs: 1 / 60_000, note: 'anonymous lowest priority; health-gated last lane' },
}

const DEFAULT_LIMIT: LaneLimit = { capacity: 8, refillPerMs: 8 / 60_000, note: 'default pacing' }

export class TokenBucket {
  private tokens: number
  private last: number
  constructor(private limit: LaneLimit, now = Date.now()) {
    this.tokens = limit.capacity
    this.last = now
  }
  private refill(now: number) {
    const dt = Math.max(0, now - this.last)
    this.tokens = Math.min(this.limit.capacity, this.tokens + dt * this.limit.refillPerMs)
    this.last = Math.max(this.last, now)
  }
  available(now = Date.now()): number { this.refill(now); return this.tokens }
  tryTake(now = Date.now()): boolean {
    this.refill(now)
    if (this.tokens < 1) return false
    this.tokens -= 1
    return true
  }
  /** Milliseconds until one token is available (0 if ready). */
  waitMs(now = Date.now()): number {
    this.refill(now)
    if (this.tokens >= 1) return 0
    return Math.ceil((1 - this.tokens) / this.limit.refillPerMs)
  }
}

/** Parse a Retry-After header (seconds or HTTP-date) into milliseconds. */
export function parseRetryAfter(header: string | null | undefined, now = Date.now()): number | null {
  if (!header) return null
  const secs = Number(header.trim())
  if (Number.isFinite(secs) && secs >= 0) return Math.min(secs * 1000, 30 * 60_000)
  const when = Date.parse(header)
  if (!Number.isNaN(when)) return Math.max(0, Math.min(when - now, 30 * 60_000))
  return null
}

export class LanePool {
  private buckets = new Map<string, TokenBucket>()
  private cooldownUntil = new Map<string, number>()
  private failures = new Map<string, number>()

  private bucket(lane: string): TokenBucket {
    let b = this.buckets.get(lane)
    if (!b) {
      const provider = lane.split('/')[0] ?? lane
      b = new TokenBucket(LANE_LIMITS[provider] ?? DEFAULT_LIMIT)
      this.buckets.set(lane, b)
    }
    return b
  }

  /** OVH limits are per model; other lanes pace per provider. */
  laneKey(modelId: string): string {
    const provider = modelId.split('/')[0] ?? modelId
    return provider === 'ovh' ? modelId : provider
  }

  coolingDown(modelId: string, now = Date.now()): boolean {
    return (this.cooldownUntil.get(this.laneKey(modelId)) ?? 0) > now
  }

  /** Try to spend a pacing token. False = skip this lane for now (don't hammer). */
  tryAcquire(modelId: string, now = Date.now()): boolean {
    if (this.coolingDown(modelId, now)) return false
    return this.bucket(this.laneKey(modelId)).tryTake(now)
  }

  recordSuccess(modelId: string) {
    this.failures.delete(this.laneKey(modelId))
    this.cooldownUntil.delete(this.laneKey(modelId))
  }

  /** Back off on 429/5xx: honor Retry-After, else exponential 5s→5min cap. */
  recordFailure(modelId: string, retryAfterMs?: number | null, now = Date.now()): number {
    const lane = this.laneKey(modelId)
    const streak = (this.failures.get(lane) ?? 0) + 1
    this.failures.set(lane, streak)
    const backoff = retryAfterMs != null
      ? Math.max(retryAfterMs, 1000)
      : Math.min(5000 * 2 ** (streak - 1), 5 * 60_000)
    this.cooldownUntil.set(lane, now + backoff)
    return backoff
  }

  /**
   * Queue-aware dispatch order: ready lanes first (most tokens first),
   * cooling/paced-out lanes last. Stable within groups. AI Horde always
   * last among ready lanes (volunteer capacity, lowest priority).
   */
  order(models: string[], now = Date.now()): string[] {
    const score = (m: string) => {
      if (this.coolingDown(m, now)) return -1000 - ((this.cooldownUntil.get(this.laneKey(m)) ?? now) - now) / 1000
      const tokens = this.bucket(this.laneKey(m)).available(now)
      const hordePenalty = m.startsWith('aihorde/') ? 500 : 0
      return tokens - hordePenalty
    }
    return [...models].sort((a, b) => score(b) - score(a))
  }
}

export const lanePool = new LanePool()

/** Small TTL cache for identical non-sensitive keyless responses + catalogs. */
export class TtlCache<V> {
  private map = new Map<string, { value: V; expires: number }>()
  constructor(private ttlMs: number, private maxEntries = 128) {}
  get(key: string, now = Date.now()): V | undefined {
    const hit = this.map.get(key)
    if (!hit) return undefined
    if (hit.expires <= now) { this.map.delete(key); return undefined }
    return hit.value
  }
  set(key: string, value: V, now = Date.now()) {
    if (this.map.size >= this.maxEntries) {
      const oldest = this.map.keys().next().value
      if (oldest !== undefined) this.map.delete(oldest)
    }
    this.map.set(key, { value, expires: now + this.ttlMs })
  }
  get size() { return this.map.size }
}

export const catalogCache = new TtlCache<unknown>(10 * 60_000, 64)
export const responseCache = new TtlCache<string>(5 * 60_000, 128)

/** Cache key for an identical prompt; only used for keyless non-sensitive lanes. */
export function responseCacheKey(modelId: string, promptText: string): string {
  let hash = 5381
  const s = `${modelId}\n${promptText}`
  for (let i = 0; i < s.length; i++) hash = ((hash << 5) + hash + s.charCodeAt(i)) >>> 0
  return `${modelId}:${hash.toString(36)}:${promptText.length}`
}
