import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import { safeStorage } from 'electron'
import type { ConnectorInfo, ConnectorPreset } from '../shared/types'
import { tr } from './i18n'
import { userPath, writeFileAtomic } from './paths'
import type { Tool } from './tools'

/**
 * Connector builder + preset catalog.
 * A connector is a saved REST API: base URL, auth style, encrypted key, and
 * named endpoints. Presets only cover services with a real public API; every
 * preset says what key it needs. OAuth2 presets are labeled as such — the
 * token you paste is used as a Bearer token (refresh is the service's flow).
 */

export const CONNECTOR_PRESETS: ConnectorPreset[] = [
  // chat / social
  { id: 'slack', label: 'Slack', baseUrl: 'https://slack.com/api', auth: 'bearer', keyLabel: 'Bot token (xoxb-…)', docs: 'https://api.slack.com/web' },
  { id: 'discord', label: 'Discord', baseUrl: 'https://discord.com/api/v10', auth: 'bearer', keyLabel: 'Bot token (prefix "Bot " in value if needed)', docs: 'https://discord.com/developers/docs' },
  { id: 'telegram', label: 'Telegram Bot', baseUrl: 'https://api.telegram.org', auth: 'none', keyLabel: 'Bot token goes in the path: /bot<token>/getMe', docs: 'https://core.telegram.org/bots/api' },
  { id: 'reddit', label: 'Reddit', baseUrl: 'https://oauth.reddit.com', auth: 'bearer', keyLabel: 'OAuth2 access token', docs: 'https://www.reddit.com/dev/api' },
  { id: 'youtube', label: 'YouTube Data', baseUrl: 'https://www.googleapis.com/youtube/v3', auth: 'api-key', keyLabel: 'API key (sent as x-goog-api-key)', docs: 'https://developers.google.com/youtube/v3' },
  { id: 'twitch', label: 'Twitch Helix', baseUrl: 'https://api.twitch.tv/helix', auth: 'bearer', keyLabel: 'OAuth token (+ Client-Id header via endpoint headers)', docs: 'https://dev.twitch.tv/docs/api' },
  { id: 'spotify', label: 'Spotify', baseUrl: 'https://api.spotify.com/v1', auth: 'bearer', keyLabel: 'OAuth2 access token', docs: 'https://developer.spotify.com/documentation/web-api' },
  { id: 'whatsapp', label: 'WhatsApp Business', baseUrl: 'https://graph.facebook.com/v21.0', auth: 'bearer', keyLabel: 'Meta access token', docs: 'https://developers.facebook.com/docs/whatsapp/cloud-api' },
  // work / docs
  { id: 'notion', label: 'Notion', baseUrl: 'https://api.notion.com/v1', auth: 'bearer', keyLabel: 'Internal integration token', docs: 'https://developers.notion.com' },
  { id: 'linear', label: 'Linear', baseUrl: 'https://api.linear.app', auth: 'api-key', keyLabel: 'Personal API key (Authorization header)', docs: 'https://developers.linear.app' },
  { id: 'jira', label: 'Jira Cloud', baseUrl: 'https://your-site.atlassian.net/rest/api/3', auth: 'basic', keyLabel: 'email:api_token (edit base URL to your site)', docs: 'https://developer.atlassian.com/cloud/jira/platform/rest/v3' },
  { id: 'trello', label: 'Trello', baseUrl: 'https://api.trello.com/1', auth: 'none', keyLabel: 'key+token go in query params', docs: 'https://developer.atlassian.com/cloud/trello/rest' },
  { id: 'airtable', label: 'Airtable', baseUrl: 'https://api.airtable.com/v0', auth: 'bearer', keyLabel: 'Personal access token', docs: 'https://airtable.com/developers/web/api' },
  { id: 'calendly', label: 'Calendly', baseUrl: 'https://api.calendly.com', auth: 'bearer', keyLabel: 'Personal access token', docs: 'https://developer.calendly.com' },
  { id: 'zoom', label: 'Zoom', baseUrl: 'https://api.zoom.us/v2', auth: 'bearer', keyLabel: 'Server-to-server OAuth token', docs: 'https://developers.zoom.us/docs/api' },
  // dev / hosting
  { id: 'gitlab', label: 'GitLab', baseUrl: 'https://gitlab.com/api/v4', auth: 'bearer', keyLabel: 'Personal access token', docs: 'https://docs.gitlab.com/ee/api' },
  { id: 'bitbucket', label: 'Bitbucket', baseUrl: 'https://api.bitbucket.org/2.0', auth: 'basic', keyLabel: 'username:app_password', docs: 'https://developer.atlassian.com/cloud/bitbucket/rest' },
  { id: 'sentry', label: 'Sentry', baseUrl: 'https://sentry.io/api/0', auth: 'bearer', keyLabel: 'Auth token', docs: 'https://docs.sentry.io/api' },
  { id: 'vercel', label: 'Vercel', baseUrl: 'https://api.vercel.com', auth: 'bearer', keyLabel: 'Access token', docs: 'https://vercel.com/docs/rest-api' },
  { id: 'netlify', label: 'Netlify', baseUrl: 'https://api.netlify.com/api/v1', auth: 'bearer', keyLabel: 'Personal access token', docs: 'https://docs.netlify.com/api/get-started' },
  { id: 'cloudflare', label: 'Cloudflare', baseUrl: 'https://api.cloudflare.com/client/v4', auth: 'bearer', keyLabel: 'API token', docs: 'https://developers.cloudflare.com/api' },
  { id: 'digitalocean', label: 'DigitalOcean', baseUrl: 'https://api.digitalocean.com/v2', auth: 'bearer', keyLabel: 'Personal access token', docs: 'https://docs.digitalocean.com/reference/api' },
  { id: 'supabase', label: 'Supabase', baseUrl: 'https://api.supabase.com/v1', auth: 'bearer', keyLabel: 'Management API token', docs: 'https://supabase.com/docs/reference/api' },
  { id: 'firebase', label: 'Firebase / GCP', baseUrl: 'https://firebase.googleapis.com/v1beta1', auth: 'bearer', keyLabel: 'Google OAuth access token', docs: 'https://firebase.google.com/docs/reference' },
  { id: 'aws', label: 'AWS (via CLI presets)', baseUrl: 'https://sts.amazonaws.com', auth: 'none', keyLabel: 'AWS uses SigV4 — use the aws CLI connector instead', docs: 'https://docs.aws.amazon.com/cli' },
  { id: 'azure', label: 'Azure Resource Manager', baseUrl: 'https://management.azure.com', auth: 'bearer', keyLabel: 'Entra ID access token', docs: 'https://learn.microsoft.com/rest/api/azure' },
  { id: 'gcp', label: 'Google Cloud', baseUrl: 'https://cloudresourcemanager.googleapis.com/v1', auth: 'bearer', keyLabel: 'Google OAuth access token', docs: 'https://cloud.google.com/apis' },
  // commerce / marketing / support
  { id: 'stripe', label: 'Stripe', baseUrl: 'https://api.stripe.com/v1', auth: 'bearer', keyLabel: 'Secret key (sk_…)', docs: 'https://docs.stripe.com/api' },
  { id: 'shopify', label: 'Shopify', baseUrl: 'https://your-store.myshopify.com/admin/api/2024-10', auth: 'api-key', keyLabel: 'Admin API token (edit base URL to your store)', docs: 'https://shopify.dev/docs/api/admin-rest' },
  { id: 'wordpress', label: 'WordPress REST', baseUrl: 'https://your-site.com/wp-json/wp/v2', auth: 'basic', keyLabel: 'username:application_password (edit base URL)', docs: 'https://developer.wordpress.org/rest-api' },
  { id: 'hubspot', label: 'HubSpot', baseUrl: 'https://api.hubapi.com', auth: 'bearer', keyLabel: 'Private app token', docs: 'https://developers.hubspot.com/docs/api' },
  { id: 'salesforce', label: 'Salesforce', baseUrl: 'https://your-instance.my.salesforce.com/services/data/v62.0', auth: 'bearer', keyLabel: 'OAuth2 access token (edit base URL)', docs: 'https://developer.salesforce.com/docs/apis' },
  { id: 'zendesk', label: 'Zendesk', baseUrl: 'https://your-subdomain.zendesk.com/api/v2', auth: 'basic', keyLabel: 'email/token:api_token (edit base URL)', docs: 'https://developer.zendesk.com/api-reference' },
  { id: 'intercom', label: 'Intercom', baseUrl: 'https://api.intercom.io', auth: 'bearer', keyLabel: 'Access token', docs: 'https://developers.intercom.com/docs' },
  { id: 'mailchimp', label: 'Mailchimp', baseUrl: 'https://us1.api.mailchimp.com/3.0', auth: 'basic', keyLabel: 'anystring:api_key (dc in base URL)', docs: 'https://mailchimp.com/developer/marketing/api' },
  { id: 'sendgrid', label: 'SendGrid', baseUrl: 'https://api.sendgrid.com/v3', auth: 'bearer', keyLabel: 'API key', docs: 'https://docs.sendgrid.com/api-reference' },
  { id: 'twilio', label: 'Twilio', baseUrl: 'https://api.twilio.com/2010-04-01', auth: 'basic', keyLabel: 'account_sid:auth_token', docs: 'https://www.twilio.com/docs/usage/api' },
  // google / microsoft
  { id: 'google-drive', label: 'Google Drive', baseUrl: 'https://www.googleapis.com/drive/v3', auth: 'bearer', keyLabel: 'Google OAuth access token', docs: 'https://developers.google.com/drive/api' },
  { id: 'gmail', label: 'Gmail API', baseUrl: 'https://gmail.googleapis.com/gmail/v1', auth: 'bearer', keyLabel: 'Google OAuth access token', docs: 'https://developers.google.com/gmail/api' },
  { id: 'google-calendar', label: 'Google Calendar', baseUrl: 'https://www.googleapis.com/calendar/v3', auth: 'bearer', keyLabel: 'Google OAuth access token', docs: 'https://developers.google.com/calendar/api' },
  { id: 'runpod', label: 'RunPod (cloud GPU)', baseUrl: 'https://api.runpod.io/graphql', auth: 'bearer', keyLabel: 'RunPod API key (billing applies)', docs: 'https://docs.runpod.io' },
  { id: 'vastai', label: 'Vast.ai (cloud GPU)', baseUrl: 'https://console.vast.ai/api/v0', auth: 'bearer', keyLabel: 'Vast.ai API key (billing applies)', docs: 'https://docs.vast.ai' },
  { id: 'lambda', label: 'Lambda Cloud GPU', baseUrl: 'https://cloud.lambdalabs.com/api/v1', auth: 'bearer', keyLabel: 'Lambda API key (billing applies)', docs: 'https://docs.lambdalabs.com' },
  { id: 'home-assistant', label: 'Home Assistant', baseUrl: 'http://homeassistant.local:8123/api', auth: 'bearer', keyLabel: 'Long-lived access token (edit base URL to your instance)', docs: 'https://developers.home-assistant.io/docs/api/rest' },
  { id: 'etherscan', label: 'Etherscan', baseUrl: 'https://api.etherscan.io/v2/api', auth: 'none', keyLabel: 'API key goes in query: ?chainid=1&apikey=…', docs: 'https://docs.etherscan.io' },
  { id: 'openai-assistants', label: 'OpenAI Assistants/Files/Vector Stores', baseUrl: 'https://api.openai.com/v1', auth: 'bearer', keyLabel: 'OpenAI API key', docs: 'https://platform.openai.com/docs/assistants' },
  { id: 'anthropic-api', label: 'Anthropic API', baseUrl: 'https://api.anthropic.com/v1', auth: 'api-key', keyLabel: 'Anthropic API key (x-api-key header)', docs: 'https://docs.anthropic.com' },
  { id: 'gemini-api', label: 'Google Gemini / AI Studio', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', auth: 'api-key', keyLabel: 'Gemini API key (x-goog-api-key header)', docs: 'https://ai.google.dev/gemini-api/docs' },
  { id: 'xai', label: 'xAI Grok', baseUrl: 'https://api.x.ai/v1', auth: 'bearer', keyLabel: 'xAI API key', docs: 'https://docs.x.ai' },
  { id: 'perplexity-api', label: 'Perplexity', baseUrl: 'https://api.perplexity.ai', auth: 'bearer', keyLabel: 'Perplexity API key', docs: 'https://docs.perplexity.ai' },
  { id: 'poe', label: 'Poe API', baseUrl: 'https://api.poe.com/v1', auth: 'bearer', keyLabel: 'Poe API key', docs: 'https://creator.poe.com/docs' },
  { id: 'huggingface-api', label: 'Hugging Face (Inference/Spaces/Datasets)', baseUrl: 'https://huggingface.co/api', auth: 'bearer', keyLabel: 'HF token (optional for public)', docs: 'https://huggingface.co/docs/api-inference' },
  { id: 'replicate', label: 'Replicate', baseUrl: 'https://api.replicate.com/v1', auth: 'bearer', keyLabel: 'Replicate API token', docs: 'https://replicate.com/docs' },
  { id: 'fal', label: 'Fal.ai', baseUrl: 'https://fal.run', auth: 'api-key', keyLabel: 'Fal key (Authorization: Key header)', docs: 'https://docs.fal.ai' },
  { id: 'together', label: 'Together AI', baseUrl: 'https://api.together.xyz/v1', auth: 'bearer', keyLabel: 'Together API key', docs: 'https://docs.together.ai' },
  { id: 'fireworks-api', label: 'Fireworks AI', baseUrl: 'https://api.fireworks.ai/inference/v1', auth: 'bearer', keyLabel: 'Fireworks API key', docs: 'https://docs.fireworks.ai' },
  { id: 'groq-api', label: 'GroqCloud', baseUrl: 'https://api.groq.com/openai/v1', auth: 'bearer', keyLabel: 'Groq API key', docs: 'https://console.groq.com/docs' },
  { id: 'mistral-api', label: 'Mistral AI', baseUrl: 'https://api.mistral.ai/v1', auth: 'bearer', keyLabel: 'Mistral API key', docs: 'https://docs.mistral.ai' },
  { id: 'cohere-api', label: 'Cohere', baseUrl: 'https://api.cohere.com/v2', auth: 'bearer', keyLabel: 'Cohere API key', docs: 'https://docs.cohere.com' },
  { id: 'ai21-api', label: 'AI21 Studio', baseUrl: 'https://api.ai21.com/studio/v1', auth: 'bearer', keyLabel: 'AI21 API key', docs: 'https://docs.ai21.com' },
  { id: 'stability', label: 'Stability AI', baseUrl: 'https://api.stability.ai/v2beta', auth: 'bearer', keyLabel: 'Stability API key', docs: 'https://platform.stability.ai/docs' },
  { id: 'leonardo', label: 'Leonardo.Ai', baseUrl: 'https://cloud.leonardo.ai/api/rest/v1', auth: 'bearer', keyLabel: 'Leonardo API key', docs: 'https://docs.leonardo.ai' },
  { id: 'ideogram', label: 'Ideogram', baseUrl: 'https://api.ideogram.ai', auth: 'api-key', keyLabel: 'Ideogram API key (Api-Key header)', docs: 'https://developer.ideogram.ai' },
  { id: 'runway', label: 'Runway', baseUrl: 'https://api.dev.runwayml.com/v1', auth: 'bearer', keyLabel: 'Runway API key', docs: 'https://docs.dev.runwayml.com' },
  { id: 'luma', label: 'Luma Dream Machine', baseUrl: 'https://api.lumalabs.ai/dream-machine/v1', auth: 'bearer', keyLabel: 'Luma API key', docs: 'https://docs.lumalabs.ai' },
  { id: 'elevenlabs', label: 'ElevenLabs', baseUrl: 'https://api.elevenlabs.io/v1', auth: 'api-key', keyLabel: 'ElevenLabs API key (xi-api-key header)', docs: 'https://elevenlabs.io/docs' },
  { id: 'heygen', label: 'HeyGen', baseUrl: 'https://api.heygen.com/v2', auth: 'api-key', keyLabel: 'HeyGen API key (X-Api-Key header)', docs: 'https://docs.heygen.com' },
  { id: 'd-id', label: 'D-ID', baseUrl: 'https://api.d-id.com', auth: 'basic', keyLabel: 'D-ID API key (Basic auth)', docs: 'https://docs.d-id.com' },
  { id: 'langsmith', label: 'LangChain / LangSmith', baseUrl: 'https://api.smith.langchain.com', auth: 'api-key', keyLabel: 'LangSmith API key (x-api-key header)', docs: 'https://docs.smith.langchain.com' },
  { id: 'dify', label: 'Dify', baseUrl: 'https://api.dify.ai/v1', auth: 'bearer', keyLabel: 'Dify app API key', docs: 'https://docs.dify.ai' },
  { id: 'flowise', label: 'Flowise (self-hosted)', baseUrl: 'http://localhost:3000/api/v1', auth: 'bearer', keyLabel: 'Flowise API key (edit base URL)', docs: 'https://docs.flowiseai.com' },
  { id: 'langflow', label: 'Langflow (self-hosted)', baseUrl: 'http://localhost:7860/api/v1', auth: 'api-key', keyLabel: 'Langflow API key (x-api-key header)', docs: 'https://docs.langflow.org' },
  { id: 'pipedream', label: 'Pipedream', baseUrl: 'https://api.pipedream.com/v1', auth: 'bearer', keyLabel: 'Pipedream API key', docs: 'https://pipedream.com/docs/api' },
  { id: 'activepieces', label: 'Activepieces (self-hosted)', baseUrl: 'http://localhost:8080/api/v1', auth: 'bearer', keyLabel: 'Activepieces API key (edit base URL)', docs: 'https://www.activepieces.com/docs' },
  { id: 'arcade', label: 'Arcade.dev', baseUrl: 'https://api.arcade.dev/v1', auth: 'bearer', keyLabel: 'Arcade API key', docs: 'https://docs.arcade.dev' },
  { id: 'shodan', label: 'Shodan', baseUrl: 'https://api.shodan.io', auth: 'none', keyLabel: 'Shodan API key in query: ?key=YOUR_KEY', docs: 'https://developer.shodan.io/api' },
  { id: 'censys', label: 'Censys', baseUrl: 'https://search.censys.io/api/v2', auth: 'basic', keyLabel: 'Censys API ID:secret (Basic auth)', docs: 'https://docs.censys.com' },
  { id: 'greynoise', label: 'GreyNoise', baseUrl: 'https://api.greynoise.io/v3', auth: 'api-key', keyLabel: 'GreyNoise API key (key header)', docs: 'https://docs.greynoise.io' },
  { id: 'virustotal', label: 'VirusTotal', baseUrl: 'https://www.virustotal.com/api/v3', auth: 'api-key', keyLabel: 'VirusTotal API key (x-apikey header)', docs: 'https://docs.virustotal.com/reference' },
  { id: 'urlscan', label: 'urlscan.io', baseUrl: 'https://urlscan.io/api/v1', auth: 'api-key', keyLabel: 'urlscan.io API key (API-Key header)', docs: 'https://urlscan.io/docs/api' },
  { id: 'abuseipdb', label: 'AbuseIPDB', baseUrl: 'https://api.abuseipdb.com/api/v2', auth: 'api-key', keyLabel: 'AbuseIPDB API key (Key header)', docs: 'https://docs.abuseipdb.com' },
  { id: 'securitytrails', label: 'SecurityTrails', baseUrl: 'https://api.securitytrails.com/v1', auth: 'api-key', keyLabel: 'SecurityTrails API key (APIKEY header)', docs: 'https://docs.securitytrails.com' },
  { id: 'figma', label: 'Figma', baseUrl: 'https://api.figma.com/v1', auth: 'api-key', keyLabel: 'Figma personal access token (X-Figma-Token header)', docs: 'https://www.figma.com/developers/api' },
  { id: 'unsplash', label: 'Unsplash (stock photos)', baseUrl: 'https://api.unsplash.com', auth: 'api-key', keyLabel: 'Unsplash access key (Client-ID)', docs: 'https://unsplash.com/developers' },
  { id: 'pexels', label: 'Pexels (stock photos)', baseUrl: 'https://api.pexels.com/v1', auth: 'api-key', keyLabel: 'Pexels API key (Authorization header)', docs: 'https://www.pexels.com/api' },
  { id: 'pixabay', label: 'Pixabay (stock media)', baseUrl: 'https://pixabay.com/api', auth: 'none', keyLabel: 'API key goes in query: ?key=YOUR_KEY&q=cats', docs: 'https://pixabay.com/api/docs' },
  { id: 'removebg', label: 'remove.bg (background remover)', baseUrl: 'https://api.remove.bg/v1.0', auth: 'api-key', keyLabel: 'remove.bg API key (X-Api-Key header)', docs: 'https://www.remove.bg/api' },
  { id: 'microsoft-graph', label: 'Microsoft 365 / Outlook / Teams', baseUrl: 'https://graph.microsoft.com/v1.0', auth: 'bearer', keyLabel: 'Microsoft Graph access token', docs: 'https://learn.microsoft.com/graph/api/overview' },
]

interface StoredConnector {
  id: string
  name: string
  baseUrl: string
  auth: 'none' | 'api-key' | 'bearer' | 'basic' | 'oauth2'
  authHeader: string
  key: string
  endpoints: { name: string; method: string; path: string; description: string }[]
}

const FILE = () => userPath('connectors.bin')

function readAll(): StoredConnector[] {
  try {
    const raw = fs.readFileSync(FILE())
    const text = safeStorage.isEncryptionAvailable() && !raw.toString('utf8').trimStart().startsWith('[')
      ? safeStorage.decryptString(raw)
      : raw.toString('utf8')
    const parsed = JSON.parse(text) as StoredConnector[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeAll(list: StoredConnector[]): void {
  const text = JSON.stringify(list)
  writeFileAtomic(FILE(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : text)
}

export function listConnectors(): ConnectorInfo[] {
  return readAll().map(c => ({
    id: c.id, name: c.name, baseUrl: c.baseUrl, auth: c.auth,
    hasKey: Boolean(c.key), endpoints: c.endpoints,
  }))
}

export function saveConnector(input: {
  id?: string; name: string; baseUrl: string
  auth: StoredConnector['auth']; authHeader?: string; key?: string
  endpoints?: StoredConnector['endpoints']
}): ConnectorInfo[] {
  const name = input.name.trim().slice(0, 60)
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, '')
  if (!name || !/^https?:\/\//.test(baseUrl)) {
    throw new Error(tr('Nombre y URL base http(s) son obligatorios.', 'Name and an http(s) base URL are required.'))
  }
  const all = readAll()
  const existing = input.id ? all.find(c => c.id === input.id) : all.find(c => c.name.toLowerCase() === name.toLowerCase())
  const connector: StoredConnector = {
    id: existing?.id ?? randomUUID(),
    name,
    baseUrl,
    auth: input.auth,
    authHeader: input.authHeader?.trim() || 'x-api-key',
    key: input.key?.trim() ? input.key.trim() : existing?.key ?? '',
    endpoints: (input.endpoints ?? existing?.endpoints ?? []).slice(0, 200),
  }
  writeAll([...all.filter(c => c.id !== connector.id), connector])
  return listConnectors()
}

export function removeConnector(id: string): ConnectorInfo[] {
  writeAll(readAll().filter(c => c.id !== id))
  return listConnectors()
}

export async function callConnector(
  idOrName: string, method: string, path: string, body = '',
): Promise<{ status: number; text: string }> {
  const connector = readAll().find(c => c.id === idOrName || c.name.toLowerCase() === idOrName.toLowerCase())
  if (!connector) throw new Error(tr(`No existe el conector "${idOrName}".`, `There is no "${idOrName}" connector.`))
  const url = path.startsWith('http') ? path : `${connector.baseUrl}${path.startsWith('/') ? '' : '/'}${path}`
  const headers: Record<string, string> = { accept: 'application/json' }
  if (connector.key) {
    if (connector.auth === 'bearer' || connector.auth === 'oauth2') headers.Authorization = `Bearer ${connector.key}`
    else if (connector.auth === 'basic') headers.Authorization = `Basic ${Buffer.from(connector.key).toString('base64')}`
    else if (connector.auth === 'api-key') headers[connector.authHeader] = connector.key
  }
  const upper = (method || 'GET').toUpperCase()
  if (body && !['GET', 'HEAD'].includes(upper)) headers['content-type'] = 'application/json'
  const res = await fetch(url, {
    method: upper,
    headers,
    body: body && !['GET', 'HEAD'].includes(upper) ? body : undefined,
    signal: AbortSignal.timeout(60_000),
  })
  const text = (await res.text()).slice(0, 60_000)
  let pretty = text
  try { pretty = JSON.stringify(JSON.parse(text), null, 2) } catch { /* not JSON */ }
  return { status: res.status, text: pretty }
}

/** Import an OpenAPI/Swagger JSON spec (URL) and turn operations into endpoints. */
export async function importOpenApi(specUrl: string, name: string, key: string): Promise<ConnectorInfo[]> {
  const res = await fetch(specUrl, { signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching the spec`)
  const spec = await res.json() as {
    info?: { title?: string }
    servers?: { url: string }[]
    host?: string; basePath?: string; schemes?: string[]
    paths?: Record<string, Record<string, { operationId?: string; summary?: string }>>
  }
  const baseUrl = spec.servers?.[0]?.url
    ?? (spec.host ? `${spec.schemes?.[0] ?? 'https'}://${spec.host}${spec.basePath ?? ''}` : new URL(specUrl).origin)
  const endpoints: StoredConnector['endpoints'] = []
  for (const [path, operations] of Object.entries(spec.paths ?? {})) {
    for (const [method, op] of Object.entries(operations)) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue
      endpoints.push({
        name: op.operationId ?? `${method} ${path}`,
        method: method.toUpperCase(),
        path,
        description: op.summary ?? '',
      })
    }
  }
  if (!endpoints.length) throw new Error(tr('La especificación no tiene operaciones.', 'The spec has no operations.'))
  return saveConnector({
    name: name.trim() || spec.info?.title || 'Imported API',
    baseUrl: baseUrl.startsWith('http') ? baseUrl : new URL(baseUrl, specUrl).toString(),
    auth: key ? 'bearer' : 'none',
    key,
    endpoints,
  })
}

const P = { type: 'string' }
function schema(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { name, description, input_schema: { type: 'object', properties, required } }
}

export const connectorListTool: Tool = {
  schema: schema('connector_list',
    'List saved connectors (custom + preset APIs) with their endpoints, and the preset catalog available to add in the Toolbox panel.',
    { catalog: { type: 'boolean' } }),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const saved = listConnectors()
    const lines = saved.length
      ? saved.map(c => `- ${c.name} ${c.baseUrl} [${c.auth}${c.hasKey ? ', key set' : ''}]${c.endpoints.length ? `\n${c.endpoints.slice(0, 30).map(e => `    ${e.method} ${e.path} — ${e.name}`).join('\n')}` : ''}`)
      : ['No connectors saved yet. Add one in the Toolbox panel.']
    if (input.catalog === true) {
      lines.push('\nPreset catalog:', ...CONNECTOR_PRESETS.map(p => `- ${p.label}: ${p.baseUrl} (needs: ${p.keyLabel})`))
    }
    return { text: lines.join('\n').slice(0, 24_000) }
  },
}

export const connectorCallTool: Tool = {
  schema: schema('connector_call',
    'Call a saved connector endpoint by connector name + method + path (path may include query string; {param} placeholders should already be filled). Body is JSON text for writes.',
    { connector: P, method: P, path: P, body: P }, ['connector', 'path']),
  kind: 'exec',
  paths: () => [],
  async run(input) {
    const result = await callConnector(
      String(input.connector ?? ''), String(input.method ?? 'GET'),
      String(input.path ?? ''), String(input.body ?? ''),
    )
    return { text: `HTTP ${result.status}\n${result.text}`.slice(0, 28_000), isError: result.status >= 400 }
  },
}

export const CONNECTOR_TOOLS: Tool[] = [connectorListTool, connectorCallTool]
