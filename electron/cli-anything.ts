import { normalizeCliHubEntries, type CliHubEntry } from "../shared/cli-anything";

export const CLI_HUB_REGISTRY_URL = "https://clianything.cc/registry.json";
const MAX_REGISTRY_BYTES = 1_500_000;
const REQUEST_TIMEOUT_MS = 10_000;

/** Fetch only the fixed upstream registry. No caller-provided URL or install command is accepted. */
export async function fetchCliHubRegistry(fetchImpl: typeof fetch = fetch): Promise<CliHubEntry[]> {
  const response = await fetchImpl(CLI_HUB_REGISTRY_URL, {
    method: "GET",
    headers: { accept: "application/json" },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(\`CLI-Hub registry request failed (HTTP \${response.status}).\`);
  if (!response.headers.get("content-type")?.toLowerCase().includes("json")) {
    throw new Error("CLI-Hub returned a non-JSON response.");
  }
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_REGISTRY_BYTES) throw new Error("CLI-Hub registry exceeds the size limit.");
  if (!response.body) throw new Error("CLI-Hub registry response had no body.");

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_REGISTRY_BYTES) {
        await reader.cancel();
        throw new Error("CLI-Hub registry exceeds the size limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error("CLI-Hub returned invalid JSON.");
  }
  const entries = normalizeCliHubEntries(payload);
  if (entries.length === 0) throw new Error("CLI-Hub registry contained no valid entries.");
  return entries;
}
