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
 * Enforce a fresh approval at the action boundary.
 * Call this immediately before a native action; never cache its result.\n * The caller must supply the decision from this exact pending approval request.
 */
export function authorizeDesktopAction(
  action: DesktopAction,
  context: DesktopPermissionContext,
  approval: unknown,
): DesktopPermissionDecision {
  const baseline = decideDesktopPermission(action, context)
  if (!baseline.allowed && baseline.approval === 'per-action' && isFreshDesktopApproval(approval)) {
    return { allowed: true, approval: 'per-action', reason: 'Explicit one-time user approval received.' }
  }
  return baseline
}
