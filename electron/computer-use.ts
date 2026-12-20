// Harvested from Tone730/WickedCode (wicked/operator/computer-use.ts), adapted:
// scoped desktop permissions (screen/accessibility/input/external), per-action
// confirmation for external actions, emergency stop. Host adapter stays in
// desktop.ts screen tools; this is the safety/controller layer above them.
export type DesktopScope = 'screen-read' | 'accessibility-read' | 'input-control' | 'external-actions'
export type DesktopAction =
  | { kind: 'screenshot' } | { kind: 'accessibility-tree' }
  | { kind: 'click'; x: number; y: number; button?: 'left' | 'right' | 'middle' }
  | { kind: 'type-text'; text: string } | { kind: 'press-keys'; keys: string[] }
  | { kind: 'scroll'; x: number; y: number; deltaX: number; deltaY: number }
  | { kind: 'open-url'; url: string } | { kind: 'launch-app'; appId: string }
  | { kind: 'submit' | 'delete' | 'purchase' | 'publish' | 'send-message' | 'account-change'; target: string }
  | { kind: 'emergency-stop' }
type PerformAction = Exclude<DesktopAction, { kind: 'screenshot' | 'accessibility-tree' | 'emergency-stop' }>
export interface ComputerUseHost {
  captureScreen(): Promise<unknown>
  accessibilityTree(): Promise<unknown>
  classify(action: PerformAction): Promise<{ requiresConfirmation: boolean; reason?: string }>
  perform(action: PerformAction): Promise<unknown>
  stop(): Promise<void>
}
export interface DesktopPermissionBroker {
  request(scope: DesktopScope, reason: string): Promise<boolean>
  confirmExternalAction(action: DesktopAction): Promise<boolean>
}
export type ComputerUseResult =
  | { status: 'completed'; result?: unknown }
  | { status: 'denied'; reason: string }
  | { status: 'stopped' }
  | { status: 'unavailable'; reason: string }

const EXTERNAL = new Set(['open-url','launch-app','submit','delete','purchase','publish','send-message','account-change'])
const PROMPTS: Record<DesktopScope, string> = {
  'screen-read': 'Allow Wicked Abyss to capture the desktop when you request it.',
  'accessibility-read': 'Allow Wicked Abyss to inspect accessible window and control labels.',
  'input-control': 'Allow Wicked Abyss to click, type, and control applications.',
  'external-actions': 'Allow Wicked Abyss to open applications, URLs, and perform external actions after confirmation.',
}

export function createComputerUseController(host: ComputerUseHost, permissions: DesktopPermissionBroker) {
  const granted = new Set<DesktopScope>()
  let active = false
  const state = () => ({
    active,
    screenRead: granted.has('screen-read'),
    accessibilityRead: granted.has('accessibility-read'),
    inputControl: granted.has('input-control'),
    externalActions: granted.has('external-actions'),
  })
  async function stopAll(): Promise<ComputerUseResult> {
    await host.stop(); granted.clear(); active = false
    return { status: 'stopped' }
  }
  return {
    get state() { return state() },
    async start(scopes: DesktopScope[] = ['screen-read']): Promise<ComputerUseResult> {
      granted.clear(); active = false
      const unique = [...new Set(scopes)]
      if (!unique.length) return { status: 'denied', reason: 'Choose at least one desktop permission to start a session.' }
      for (const scope of unique) if (await permissions.request(scope, PROMPTS[scope])) granted.add(scope)
      active = granted.size > 0
      return active ? { status: 'completed', result: state() } : { status: 'denied', reason: 'No desktop permissions were granted.' }
    },
    async grant(scope: DesktopScope): Promise<ComputerUseResult> {
      if (!await permissions.request(scope, PROMPTS[scope])) return { status: 'denied', reason: 'The requested desktop permission was not granted.' }
      granted.add(scope); active = true
      return { status: 'completed', result: state() }
    },
    async revoke(scope: DesktopScope): Promise<void> {
      granted.delete(scope); active = granted.size > 0
      if (!active) await host.stop()
    },
    async execute(action: DesktopAction): Promise<ComputerUseResult> {
      if (action.kind === 'emergency-stop') return stopAll()
      if (!active) return { status: 'unavailable', reason: 'Start a user-authorized computer-use session first.' }
      if (action.kind === 'screenshot')
        return granted.has('screen-read') ? { status: 'completed', result: await host.captureScreen() }
          : { status: 'denied', reason: 'Screen capture permission is missing.' }
      if (action.kind === 'accessibility-tree')
        return granted.has('accessibility-read') ? { status: 'completed', result: await host.accessibilityTree() }
          : { status: 'denied', reason: 'Accessibility inspection permission is missing.' }
      if (['click','type-text','press-keys','scroll'].includes(action.kind) && !granted.has('input-control'))
        return { status: 'denied', reason: 'Input-control permission is missing.' }
      const classification = await host.classify(action)
      if (EXTERNAL.has(action.kind) || classification.requiresConfirmation) {
        if (!granted.has('external-actions')) return { status: 'denied', reason: 'External-action permission is missing for this sensitive control.' }
        if (!await permissions.confirmExternalAction(action))
          return { status: 'denied', reason: classification.reason ?? 'User declined the sensitive desktop action.' }
      }
      if (action.kind === 'open-url') {
        try {
          const url = new URL(action.url)
          if (!['https:','http:'].includes(url.protocol)) return { status: 'denied', reason: 'Only HTTP(S) URLs can be opened.' }
        } catch { return { status: 'denied', reason: 'URL is invalid.' } }
      }
      return { status: 'completed', result: await host.perform(action) }
    },
    stop: stopAll,
  }
}
