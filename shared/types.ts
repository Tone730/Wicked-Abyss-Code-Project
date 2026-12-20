// Types shared by the Electron main process and the React interface.

export type Language = 'es' | 'en'
export type LogoId = 1 | 2 | 3 | 4
export type ThemeId = 'abyss' | 'crimson' | 'emerald' | 'ocean' | 'amber' | 'mono' | 'cyberpunk'
export type Effort = 'off' | 'low' | 'high' | 'max'
/** ask: confirm edits and commands. auto-edit: edits run alone, commands ask. full: everything runs. */
export type AccessMode = 'ask' | 'auto-edit' | 'full'
export type ChatMode = 'chat' | 'build-plugin'

/** A SKILL.md the user added in Settings. The file stays where they picked it. */
export interface SkillEntry {
  id: string
  name: string
  file: string
  enabled: boolean
}

/** llama-server flags chosen by "Optimize for your PC". */
export interface LocalTune {
  ctx: number
  batch: number
  cacheType: 'q4_0' | 'q8_0'
  /** Hardware the tune was measured on, for the settings screen. */
  summary: string
}

export interface Settings {
  language: Language
  logo: LogoId
  model: string
  effort: Effort
  access: AccessMode
  workspace: string | null
  plugins: Record<string, boolean>
  /** Folder with catalog.json. Null uses the built-in library path. */
  libraryPath: string | null
  skills: SkillEntry[]
  localTune: LocalTune | null
  /** Base URL for the "custom" OpenAI-compatible provider (e.g. http://localhost:9999/v1). */
  customBaseUrl: string
  /** Model id to retry with once when the selected model is unreachable/rate-limited. Empty = off. */
  fallbackModel: string
  /** On rate-limit/down errors, auto-rotate through fallback + keyless models. */
  autoRotate: boolean
  /** Cloudflare account id, needed in the Workers AI URL. Empty = use CLOUDFLARE_ACCOUNT_ID. */
  cloudflareAccountId: string
  /** The image_generate tool (Pollinations keyless + local Stable Diffusion). */
  imageGenEnabled: boolean
  /** AUTOMATIC1111 / Forge WebUI base URL for local image generation. */
  a1111Url: string
  /** ComfyUI base URL for local image generation. */
  comfyUrl: string
  /** Interface accent theme. */
  theme: ThemeId
  /** Read assistant answers aloud (text to speech). */
  ttsEnabled: boolean
  /** OpenAI-compatible base URL for Whisper transcription (mic input). */
  whisperUrl: string
  /** Whisper model id sent to the transcription endpoint. */
  whisperModel: string
  /** Bottom-panel terminal (spawns a real shell). Off by default. */
  terminalEnabled: boolean
  /** Local codebase semantic index (@codebase, semantic_search). */
  codebaseEnabled: boolean
  /** Embedding model for the codebase index (Ollama name, or transformers:<id>). */
  embeddingModel: string
  /** Ollama base URL used for embeddings. */
  ollamaUrl: string
  /** Dev server manager (starts project scripts). Off by default. */
  devServerEnabled: boolean
  /** Global database-write switch. Off by default; per-connection toggle also required. */
  dbWritesEnabled: boolean
  /** Azure OpenAI resource endpoint, e.g. https://my-resource.openai.azure.com */
  azureEndpoint: string
  /** AWS region for Bedrock. */
  bedrockRegion: string
  /** Google Cloud project id for Vertex AI. */
  vertexProject: string
  /** Vertex AI location (global, us-central1, ...). */
  vertexLocation: string
  /** Toast when an agent run finishes. */
  notifyOnFinish: boolean
  /** Play a sound when an agent run finishes. Off by default. */
  notifySound: boolean
  /** Tray icon + OS notification when a run finishes. Off by default. */
  trayEnabled: boolean
  /** Scheduled agent tasks master switch. Off by default. */
  scheduledTasksEnabled: boolean
  /** Desktop Commander-style system tools. Off by default. */
  powerToolsEnabled: boolean
  /** Per-plugin setting values: pluginId -> key -> value. */
  pluginSettings: Record<string, Record<string, string>>
  /** AI inline autocomplete in the editor. Off by default. */
  editorAutocompleteEnabled: boolean
  /** Model for autocomplete; empty = the main selected model. */
  autocompleteModel: string
  /** LAN mobile companion server. Off by default. */
  companionEnabled: boolean
  /** Local mock API / webhook receiver. Off by default. */
  mockServerEnabled: boolean
  /** Smart model router rules. Off by default. */
  routerEnabled: boolean
  /** Offline mode: local models only, queue cloud prompts. */
  offlineMode: boolean
  /** High-contrast accessibility theme. */
  highContrast: boolean
  /** Dyslexia-friendly font/spacing. */
  dyslexiaFont: boolean
  /** LAN collaborative session sharing. Off by default. */
  collabEnabled: boolean
  networkToolsEnabled: boolean
  reToolsEnabled: boolean
  nvdApiKey: string
  secKnowledgeEnabled: boolean
  updateChannel: string
  telemetryEnabled: boolean
  learningEnabled: boolean
  learningApprovalRequired: boolean
  wicked730LearningEnabled: boolean
  wicked730DataDir: string
  uncensoredMode: boolean
  /** John's custom prompt (Lewis persona). Preserved exactly across updates/migrations; never truncated or overwritten by defaults. */
  uncensoredPrompt: string
  /** Custom prompt presets (built-ins live in shared/prompt-presets.ts). */
  promptPresets: import('./prompt-presets').PromptPreset[]
  /** Active preset id appended after uncensoredPrompt. Empty = none. */
  activePromptPresetId: string
  /** model/agent key -> preset id assignment. */
  promptAssignments: Record<string, string>
  agentMode: 'build' | 'plan' | 'explore'
  autonomousEnabled: boolean
  autonomyLevel: 'supervised' | 'semi-auto' | 'full-auto'
  obsidianVaultPath: string
  /** WickedCode operator command policy: off | warn (approval) | enforce (block destructive). */
  operatorPolicy: 'off' | 'warn' | 'enforce'
  /** Infinity loop guard: block repeated identical tool calls / repetitive prose. */
  infinityLoopGuard: boolean
  /** Identical tool call count that gets blocked (default 3 = third call). */
  infinityThreshold: number
  /** Infinite continuation: no fixed step cap (guard + Stop + budget still apply). Default off. */
  infiniteContinuation: boolean
  /** Step budget when infiniteContinuation is on. 0 = unlimited until Stop/guard. */
  infiniteMaxSteps: number
}

export interface GitFileEntry {
  path: string
  /** Porcelain XY code, e.g. " M", "A ", "??". */
  code: string
  staged: boolean
  unstaged: boolean
  untracked: boolean
}

export interface GitStatus {
  isRepo: boolean
  branch: string
  ahead: number
  behind: number
  entries: GitFileEntry[]
  error?: string
}

export interface CheckpointFile {
  path: string
  /** Content before the agent edit; null when the file did not exist. */
  before: string | null
  /** Current content; null when the file no longer exists. */
  after: string | null
  binary: boolean
}

export interface Checkpoint {
  id: string
  chatId: string
  tool: string
  createdAt: string
  files: { path: string; existed: boolean }[]
}

export interface ModelUsage {
  model: string
  messages: number
  tokensIn: number
  tokensOut: number
  /** Rough estimate from public list prices; local/keyless models are 0. */
  estCostUsd: number
}

export interface UsageData {
  totalMessages: number
  totalTokensIn: number
  totalTokensOut: number
  avgResponseMs: number
  toolCalls: number
  knowledgeEntries: number
  estCostUsd: number
  byModel: ModelUsage[]
  created: string
  lastUsed: string | null
}

export interface SettingsView extends Settings {
  /** Whether an Wicked Abyss API key is stored. The key itself never reaches the interface. */
  connected: boolean
  /** Last four characters of the stored key, for display. */
  keyHint: string | null
  /** Messages can be sent: a key is stored or the selected model runs on this PC. */
  ready: boolean
  /** Provider id -> last four chars of its stored key (key itself never reaches the interface). */
  providerKeys: Record<string, string>
  defaultWorkspace: string
}

/** The interface translates each model's description from its id. */
export interface ModelInfo {
  id: string
  label: string
  vision: boolean
  badges?: string[]
}

// ── Messages API (DeepSeek Anthropic-compatible wire format) ────────────────

export interface TextBlock { type: 'text'; text: string }
export interface ThinkingBlock { type: 'thinking'; thinking: string; signature?: string }
export interface ImageBlock { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }
export interface ToolUseBlock { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
export interface ToolResultBlock {
  type: 'tool_result'
  tool_use_id: string
  content: (TextBlock | ImageBlock)[]
  is_error?: boolean
}
export type ContentBlock = TextBlock | ThinkingBlock | ImageBlock | ToolUseBlock | ToolResultBlock

export interface AttachmentMeta { name: string; kind: 'text' | 'image'; size: number }

export type UserMessageKind = 'normal' | 'quick' | 'autoprompt' | 'verifier'

export interface StoredMessage {
  role: 'user' | 'assistant'
  content: ContentBlock[]
  /** Interface-only data; stripped before the request is sent. */
  meta?: {
    kind?: UserMessageKind
    label?: string
    attachments?: AttachmentMeta[]
    stopped?: boolean
    model?: string
  }
}

export interface ToolRunMeta {
  status: 'ok' | 'error' | 'denied' | 'cancelled'
  durationMs: number
}

export interface VerifierStep { tool: string; summary: string }

/** Interface-only events stored with the chat, shown after a message index. */
export type ChatNotice =
  | { type: 'verifier'; afterIndex: number; name: string; verdict: 'ok' | 'fix' | 'error'; report: string; steps: VerifierStep[] }
  | { type: 'error'; afterIndex: number; message: string }

export interface Chat {
  id: string
  title: string
  mode: ChatMode
  createdAt: number
  updatedAt: number
  workspace: string
  messages: StoredMessage[]
  toolMeta: Record<string, ToolRunMeta>
  notices: ChatNotice[]
}

export interface ChatSummary {
  id: string
  title: string
  mode: ChatMode
  updatedAt: number
}

// ── Sending ─────────────────────────────────────────────────────────────────

export interface OutgoingAttachment {
  name: string
  kind: 'text' | 'image'
  /** Text content, or base64 image data. */
  data: string
  mediaType?: string
  size: number
}

export interface SendInput {
  text: string
  attachments: OutgoingAttachment[]
  kind?: UserMessageKind
  label?: string
}

export type ApprovalDecision = 'allow' | 'allow-chat' | 'deny'

// ── Agent events (main → interface) ─────────────────────────────────────────

export type AgentEvent =
  | { type: 'busy'; chatId: string; busy: boolean }
  | { type: 'message'; chatId: string; index: number; message: StoredMessage }
  | { type: 'stream-start'; chatId: string }
  | { type: 'stream-block'; chatId: string; index: number; block: ContentBlock }
  | { type: 'stream-delta'; chatId: string; index: number; text: string }
  | { type: 'stream-end'; chatId: string }
  | { type: 'tool-start'; chatId: string; toolUseId: string }
  | { type: 'tool-output'; chatId: string; toolUseId: string; chunk: string }
  | { type: 'tool-end'; chatId: string; toolUseId: string; meta: ToolRunMeta }
  | { type: 'approval'; chatId: string; requestId: string; toolUseId: string; name: string; input: Record<string, unknown>; reason: string }
  | { type: 'approval-done'; chatId: string; requestId: string }
  | { type: 'verifier'; chatId: string; status: 'running'; name: string; steps: VerifierStep[] }
  | { type: 'notice'; chatId: string; notice: ChatNotice }
  | { type: 'title'; chatId: string; title: string }

// ── Plugins ─────────────────────────────────────────────────────────────────

export interface PluginCommand { name: string; description: string; prompt: string }

export interface PluginSettingDef {
  key: string
  label: string
  type: 'text' | 'number' | 'boolean'
  default: string
}

export interface PluginInfo {
  id: string
  name: string
  version: string
  author: string
  description: string
  type: 'behavior' | 'subagent'
  commands: PluginCommand[]
  builtin: boolean
  enabled: boolean
  /** Declared permissions (informational; plugins run sandboxed with no IO). */
  permissions: string[]
  /** Settings the plugin declares; values are stored per plugin. */
  settings: PluginSettingDef[]
  settingValues: Record<string, string>
}

export interface ConnectorPreset {
  id: string
  label: string
  baseUrl: string
  auth: 'none' | 'api-key' | 'bearer' | 'basic'
  keyLabel: string
  docs: string
}

export interface ConnectorInfo {
  id: string
  name: string
  baseUrl: string
  auth: 'none' | 'api-key' | 'bearer' | 'basic' | 'oauth2'
  hasKey: boolean
  endpoints: { name: string; method: string; path: string; description: string }[]
}

export interface CodebaseStatus {
  workspace: string
  indexed: boolean
  files: number
  chunks: number
  backend: string
  model: string
  updatedAt: number | null
}

export interface CodebaseHit {
  path: string
  startLine: number
  endLine: number
  score: number
  snippet: string
}

export interface DevScript {
  name: string
  command: string
  detail: string
  web: boolean
}

export interface DevServerState {
  running: boolean
  script: string
  command: string
  url: string | null
  port: number | null
  pid: number | null
  startedAt: number | null
  exitCode: number | null
  logs: string[]
}

export type DbKind = 'sqlite' | 'postgres' | 'mysql' | 'redis'

export interface DbConnectionInfo {
  id: string
  name: string
  kind: DbKind
  /** Masked target (passwords never reach the renderer). */
  detail: string
  writeEnabled: boolean
}

export interface DbTable {
  name: string
  kind: string
  columns: string[]
}

export interface DbQueryResult {
  columns: string[]
  rows: Record<string, string | null>[]
  rowCount: number
  message: string
}

export interface ApiRequestDef {
  id: string
  name: string
  method: string
  url: string
  headers: string
  body: string
  auth: 'none' | 'bearer' | 'basic' | 'api-key'
  authValue: string
  authHeader: string
}

export interface ApiCollection {
  id: string
  name: string
  requests: ApiRequestDef[]
}

export interface ApiClientState {
  collections: ApiCollection[]
  /** Values are masked when sent to the renderer. */
  env: { name: string; value: string }[]
}

export interface ApiResponse {
  status: number
  statusText: string
  ms: number
  headers: string
  body: string
}

export interface EnvEntry {
  key: string
  masked: string
}

export interface ParallelResult {
  model: string
  text: string
  ms: number
  tokensIn: number
  tokensOut: number
  error?: string
}

export interface ScheduledTask {
  id: string
  name: string
  cron: string
  prompt: string
  model: string
  enabled: boolean
  lastRun: number | null
  nextRun: number | null
  lastResult: string
}

export interface TestRunResult {
  runner: string
  command: string
  exitCode: number | null
  passed: number
  failed: number
  output: string
  failures: string[]
}

export interface ProfileInfo {
  name: string
  savedAt: number
  model: string
}

export interface ChatSearchHit {
  id: string
  title: string
  updatedAt: number
  snippet: string
}

export interface ReviewFinding {
  file: string
  line: number
  severity: 'high' | 'medium' | 'low'
  title: string
  detail: string
  suggestion: string
}

export interface SecurityFinding {
  kind: 'secret' | 'sast' | 'dependency'
  severity: 'high' | 'medium' | 'low'
  file: string
  line: number
  title: string
  detail: string
}

export interface DockerState {
  available: boolean
  version: string
  containers: { id: string; name: string; image: string; status: string; ports: string }[]
  images: { name: string; size: string; id: string }[]
  compose: { name: string; service: string; state: string }[]
}

export interface SshConnectionInfo {
  id: string
  name: string
  host: string
  user: string
  port: number
  remoteDir: string
}

export interface WorkflowNode {
  id: string
  kind: 'prompt' | 'condition' | 'loop'
  label: string
  text: string
}

export interface LabWorkflow {
  id: string
  name: string
  nodes: WorkflowNode[]
}

export interface WorkflowRun {
  id: string
  workflowId: string
  name: string
  startedAt: number
  ms: number
  ok: boolean
  error?: string
  steps: { label: string; kind: string; output: string }[]
}

export interface EvalSuite {
  id: string
  name: string
  cases: { name: string; prompt: string; contains: string; regex: string }[]
}

export interface KanbanCard {
  id: string
  title: string
  column: 'todo' | 'doing' | 'done'
  minutes: number
  createdAt: number
}

export interface NotebookCell {
  id: string
  kind: 'code' | 'markdown' | 'ai'
  source: string
  output: string
}

export interface Notebook {
  cells: NotebookCell[]
}

export interface MockRequest {
  at: number
  method: string
  path: string
  headers: string
  body: string
}

export interface RouterRule {
  id: string
  name: string
  pattern: string
  model: string
  enabled: boolean
}

export interface CouncilAnswer {
  model: string
  text: string
  ms: number
  tokensIn: number
  tokensOut: number
  cost: number
  error?: string
}

export interface CouncilResult {
  question: string
  answers: CouncilAnswer[]
  consensus: string
  judgeModel: string
  debateRounds: number
}

export interface CouncilPreset {
  id: string
  name: string
  models: string[]
  judgeModel: string
  debateRounds: number
}

export interface ContextInfo {
  model: string
  windowTokens: number
  usedTokens: number
  messages: number
  carriedMessages: number
  compressed: boolean
  lastModel: string
  switched: boolean
}

export interface BrowserState {
  url: string
  title: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
}

export interface PluginInstallResult {
  ok: boolean
  plugin?: PluginInfo
  error?: string
}
