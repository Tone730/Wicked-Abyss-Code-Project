/**
 * Fail-closed permission policy for future native desktop-control tools.
 *
 * This module deliberately does not perform OS input or capture. Callers must
 * obtain an explicit user decision for each sensitive action and record it.
 */
export type DesktopAction =
  | 'capture-screen'
  | 'move-pointer'
  | 'click'
  | 'type-text'
  | 'press-key'
  | 'scroll'
  | 'start-process'
  | 'stop-process'

export type DesktopApprovalMode = 'per-action' | 'session' | 'none'

export interface DesktopPermissionContext {
  /** True only after a user explicitly enabled desktop control in app settings. */
  enabled: boolean
  /** Session approval never substitutes for approval of input or process launch. */
  sessionApproved: boolean
  /** A live, user-triggered emergency stop disables all actions except stop-process. */
  emergencyStopped?: boolean
}

export interface DesktopPermissionDecision {
  allowed: boolean
  approval: DesktopApprovalMode
  reason: string
}

const decisions: Record<DesktopAction, { approval: DesktopApprovalMode; reason: string }> = {
  'capture-screen': { approval: 'per-action', reason: 'Screen contents can contain private information.' },
  'move-pointer': { approval: 'per-action', reason: 'Pointer movement changes the visible desktop.' },
  click: { approval: 'per-action', reason: 'A click can trigger an irreversible interface action.' },
  'type-text': { approval: 'per-action', reason: 'Typed text can submit data or issue commands.' },
  'press-key': { approval: 'per-action', reason: 'Key presses can invoke shortcuts or confirm dialogs.' },
  scroll: { approval: 'per-action', reason: 'Scrolling can change the target of a later action.' },
  'start-process': { approval: 'per-action', reason: 'Starting a process executes code on the computer.' },
  'stop-process': { approval: 'none', reason: 'Stopping a process is an explicit containment action.' },
}

export function decideDesktopPermission(
  action: DesktopAction,
  context: DesktopPermissionContext,
): DesktopPermissionDecision {
  if (context.emergencyStopped && action !== 'stop-process') {
    return { allowed: false, approval: 'none', reason: 'Emergency stop is active.' }
  }
  if (action === 'stop-process') {
    return { allowed: true, approval: 'none', reason: decisions[action].reason }
  }
  if (!context.enabled) {
    return { allowed: false, approval: 'none', reason: 'Desktop control is disabled in settings.' }
  }
  const rule = decisions[action]
  // Session grants are intentionally insufficient for all current desktop actions.
  return { allowed: false, approval: rule.approval, reason: rule.reason }
}

/** Only a fresh, affirmative user decision authorizes one action. */
export function isFreshDesktopApproval(value: unknown): value is 'allow' | 'allow-once' {
  // 'allow' is the existing one-action decision emitted by the approval UI.
  // 'allow-chat' is deliberately excluded: a persistent chat grant is not fresh consent.
  return value === 'allow' || value === 'allow-once'
}

/**
 * Main-process ledger for one-action approvals.
 * A ticket is bound to one request and one action, expires quickly,
 * and is consumed even when presented for the wrong action.
 */
export interface DesktopApprovalTicket {
  requestId: string
  action: DesktopAction
  expiresAt: number
}

export class DesktopApprovalLedger {
  private readonly tickets = new Map<string, DesktopApprovalTicket>()
  private readonly ttlMs: number

  constructor(ttlMs = 30_000) {
    this.ttlMs = ttlMs
    if (!Number.isInteger(ttlMs) || ttlMs < 1_000 || ttlMs > 120_000) {
      throw new RangeError('Desktop approval lifetime must be 1–120 seconds.')
    }
  }

  issue(requestId: string, action: DesktopAction, now = Date.now()): DesktopApprovalTicket {
    if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 200) throw new TypeError('A valid approval request ID is required.')
    if (this.tickets.has(requestId)) throw new Error('An approval already exists for this request.')
    const ticket = Object.freeze({ requestId, action, expiresAt: now + this.ttlMs })
    this.tickets.set(requestId, ticket)
    return ticket
  }

  consume(requestId: string, action: DesktopAction, now = Date.now()): boolean {
    const ticket = this.tickets.get(requestId)
    if (!ticket) return false
    // Delete before returning: every attempt is one-shot, including mismatches and expiry.
    this.tickets.delete(requestId)
    return ticket.action === action && now <= ticket.expiresAt
  }

  revoke(requestId: string): boolean {
    return this.tickets.delete(requestId)
  }

  clear(): void {
    this.tickets.clear()
  }

  get size(): number {
    return this.tickets.size
  }
}
