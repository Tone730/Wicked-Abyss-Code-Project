import { appendDesktopAuditRecord } from './desktop-control-audit.ts'
import {
  decideDesktopPermission,
  DesktopApprovalLedger,
  type DesktopAction,
  type DesktopPermissionContext,
} from './desktop-control-policy.ts'

interface PendingApproval {
  requestId: string
  action: DesktopAction
  expiresAt: number
}

export type DesktopRequestResult =
  | { status: 'approval-required'; requestId: string; action: DesktopAction; expiresAt: number; reason: string }
  | { status: 'containment-action'; action: 'stop-process' }
  | { status: 'blocked'; reason: string }

const MAX_PENDING = 100
const DESKTOP_ACTIONS = new Set<DesktopAction>([
  'capture-screen', 'move-pointer', 'click', 'type-text',
  'press-key', 'scroll', 'start-process', 'stop-process',
])

function validRequestId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200 &&
    value === value.trim() && !/[\x00-\x1f\x7f]/u.test(value)
}

function validAction(value: unknown): value is DesktopAction {
  return typeof value === 'string' && DESKTOP_ACTIONS.has(value as DesktopAction)
}

/**
 * Main-process coordinator for native desktop permissions.
 *
 * It deliberately has no OS-control implementation. The main process must
 * request approval here, show the action-specific prompt, then consume the
 * one-shot grant immediately before invoking a separately implemented adapter.
 */
export class DesktopControlCoordinator {
  private readonly ledger: DesktopApprovalLedger
  private readonly pending = new Map<string, PendingApproval>()
  private readonly inFlight = new Map<string, DesktopAction>()
  private emergencyStopped = false

  private readonly auditPath: string
  private readonly approvalTtlMs: number

  constructor(auditPath: string, approvalTtlMs = 30_000) {
    this.auditPath = auditPath
    this.approvalTtlMs = approvalTtlMs
    this.ledger = new DesktopApprovalLedger(approvalTtlMs)
  }

  async request(
    requestId: string,
    action: DesktopAction,
    context: DesktopPermissionContext,
    now = Date.now(),
  ): Promise<DesktopRequestResult> {
    if (!validRequestId(requestId) || !Number.isFinite(now)) {
      throw new TypeError('A valid desktop request ID and timestamp are required.')
    }
    if (!validAction(action)) throw new TypeError('A valid desktop action is required.')
    await this.expirePending(now)
    if (!context || typeof context !== 'object' || typeof context.enabled !== 'boolean' || typeof context.sessionApproved !== 'boolean' ||
        (context.emergencyStopped !== undefined && typeof context.emergencyStopped !== 'boolean')) {
      throw new TypeError('A valid desktop permission context is required.')
    }
    if (action === 'stop-process') {
      return { status: 'containment-action', action }
    }
    const decision = decideDesktopPermission(action, {
      ...context,
      emergencyStopped: this.emergencyStopped || context.emergencyStopped,
    })
    if (!context.enabled || this.emergencyStopped || context.emergencyStopped) {
      await this.audit(requestId, action, 'blocked', now)
      return { status: 'blocked', reason: decision.reason }
    }
    if (this.pending.has(requestId) || this.inFlight.has(requestId) || this.pending.size + this.ledger.size + this.inFlight.size >= MAX_PENDING) {
      return { status: 'blocked', reason: 'A request is already active or the approval queue is full.' }
    }
    const expiresAt = now + this.approvalTtlMs
    this.pending.set(requestId, { requestId, action, expiresAt })
    return {
      status: 'approval-required',
      requestId,
      action,
      expiresAt,
      reason: decision.reason,
    }
  }

  /** Only a boolean, action-bound decision is accepted; generic chat grants cannot be passed here. */
  async decide(
    requestId: string,
    action: DesktopAction,
    approved: boolean,
    now = Date.now(),
  ): Promise<boolean> {
    if (!validRequestId(requestId) || !Number.isFinite(now)) return false
    await this.expirePending(now)
    const pending = this.pending.get(requestId)
    if (!pending) return false
    if (!validAction(action) || pending.action !== action) {
      this.pending.delete(requestId)
      await this.audit(requestId, pending.action, 'blocked', Number.isFinite(now) ? now : Date.now())
      return false
    }
    this.pending.delete(requestId)
    if (this.emergencyStopped || !Number.isFinite(now) || now > pending.expiresAt || approved !== true) {
      await this.audit(requestId, action, 'denied', Number.isFinite(now) ? now : Date.now())
      return false
    }
    this.ledger.issue(requestId, action, now)
    try {
      // Persist the approval before making the one-use ticket available.
      await this.audit(requestId, action, 'approved', now)
    } catch {
      this.ledger.revoke(requestId)
      return false
    }
    return true
  }

  /** Consumes the grant exactly once. A failed audit write blocks execution. */
  async consumeApproval(requestId: string, action: DesktopAction, now = Date.now()): Promise<boolean> {
    if (!validRequestId(requestId) || !validAction(action) || !Number.isFinite(now)) return false
    const consumed = this.ledger.consume(requestId, action, now)
    if (!consumed || this.emergencyStopped || this.inFlight.has(requestId)) {
      await this.audit(requestId, action, 'blocked', Number.isFinite(now) ? now : Date.now()).catch(() => undefined)
      return false
    }
    this.inFlight.set(requestId, action)
    return true
  }

  async recordResult(requestId: string, action: DesktopAction, succeeded: boolean, now = Date.now()): Promise<boolean> {
    if (!validRequestId(requestId) || !validAction(action) || typeof succeeded !== 'boolean' || !Number.isFinite(now)) return false
    if (this.inFlight.get(requestId) !== action) return false
    this.inFlight.delete(requestId)
    await this.audit(requestId, action, succeeded ? 'completed' : 'failed', now)
    return true
  }

  async cancel(requestId: string, now = Date.now()): Promise<boolean> {
    if (!validRequestId(requestId) || !Number.isFinite(now)) return false
    const pending = this.pending.get(requestId)
    const action = pending?.action
    const removedPending = this.pending.delete(requestId)
    const revokedTicket = this.ledger.revoke(requestId)
    // This coordinator has no native cancellation handle. Once execution has
    // started, keep the in-flight record until the adapter reports its result;
    // claiming cancellation here would hide an operation that may still run.
    if ((removedPending || revokedTicket) && action) {
      await this.audit(requestId, action, 'blocked', now)
    }
    return removedPending || revokedTicket
  }

  /** Blocks future grants and invalidates every queued or not-yet-consumed grant. */
  async emergencyStop(now = Date.now()): Promise<void> {
    if (!Number.isFinite(now)) throw new TypeError('A valid emergency-stop timestamp is required.')
    this.emergencyStopped = true
    const affected = [
      ...this.pending.values(),
      ...[...this.inFlight.entries()].map(([requestId, action]) => ({ requestId, action, expiresAt: now })),
    ]
    this.pending.clear()
    // A consumed approval may already be executing in an adapter. The coordinator
    // cannot forcibly stop that OS operation, so retain its in-flight record until
    // the adapter reports its actual result; only queued and unconsumed grants die.
    this.ledger.clear()
    await Promise.all(affected.map(item => this.audit(item.requestId, item.action, 'emergency-stop', now).catch(() => undefined)))
  }

  isEmergencyStopped(): boolean {
    return this.emergencyStopped
  }

  /** Remove stale approval prompts before capacity checks or decisions. */
  private async expirePending(now: number): Promise<void> {
    const expired = [...this.pending.values()].filter(item => now > item.expiresAt)
    for (const item of expired) this.pending.delete(item.requestId)
    await Promise.all(expired.map(item => this.audit(item.requestId, item.action, 'denied', now).catch(() => undefined)))
  }

  private audit(
    requestId: string,
    action: DesktopAction,
    outcome: 'approved' | 'denied' | 'blocked' | 'completed' | 'failed' | 'emergency-stop',
    timestamp: number,
  ): Promise<void> {
    return appendDesktopAuditRecord(this.auditPath, { requestId, action, outcome, timestamp })
  }
}
