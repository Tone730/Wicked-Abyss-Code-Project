export interface CliHubEntry {
  id: string;
  name: string;
  description?: string;
  version?: string;
  repositoryUrl?: string;
  license?: string;
  category?: string;
  requirements?: string;
  homepageUrl?: string;
  sourceUrl?: string;
  source: "cli-hub";
  installable: false;
  reviewRequired: true;
}

const textField = (value: unknown, max = 240): string | undefined =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= max
    ? value.trim()
    : undefined;

const safeHttpsUrl = (value: unknown): string | undefined => {
  const raw = textField(value, 2048);
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
};

/**
 * Normalize untrusted CLI-Hub metadata for display only.
 * This deliberately never returns install commands or executable paths.
 */
export function normalizeCliHubEntry(input: unknown): CliHubEntry | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  const id = textField(value.id ?? value.slug ?? value.name, 120);
  const name = textField(value.display_name ?? value.title ?? value.name ?? value.id, 120);
  if (!id || !name || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(id)) return null;

  const repositoryUrl = safeHttpsUrl(value.repositoryUrl ?? value.repository ?? value.repo ?? value.github);
  const sourceUrl = safeHttpsUrl(value.sourceUrl ?? value.source_url);
  const homepageUrl = safeHttpsUrl(value.homepageUrl ?? value.homepage);
  const description = textField(value.description ?? value.summary, 500);
  const version = textField(value.version, 80);
  const license = textField(value.license, 80);
  const category = textField(value.category, 80);
  const requirements = textField(value.requires ?? value.requirements, 300);

  return Object.freeze({
    id,
    name,
    ...(description ? { description } : {}),
    ...(version ? { version } : {}),
    ...(repositoryUrl ? { repositoryUrl } : {}),
    ...(license ? { license } : {}),
    ...(category ? { category } : {}),
    ...(requirements ? { requirements } : {}),
    ...(homepageUrl ? { homepageUrl } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    source: "cli-hub",
    installable: false,
    reviewRequired: true,
  });
}

export function normalizeCliHubEntries(input: unknown): CliHubEntry[] {
  const envelope = input && typeof input === "object" && !Array.isArray(input)
    ? input as Record<string, unknown>
    : undefined;
  const candidates = Array.isArray(input)
    ? input
    : Array.isArray(envelope?.clis)
      ? envelope.clis
      : Array.isArray(envelope?.items)
        ? envelope.items
        : Array.isArray(envelope?.tools)
          ? envelope.tools
          : [];
  const seen = new Set<string>();
  const entries: CliHubEntry[] = [];
  for (const candidate of candidates) {
    const entry = normalizeCliHubEntry(candidate);
    if (!entry || seen.has(entry.id.toLowerCase())) continue;
    seen.add(entry.id.toLowerCase());
    entries.push(entry);
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name));
}


/** Search only normalized display metadata; never interprets registry commands. */
export function searchCliHubEntries(
  entries: readonly CliHubEntry[],
  query = "",
  category = "",
): CliHubEntry[] {
  const needle = query.trim().toLocaleLowerCase();
  const selectedCategory = category.trim().toLocaleLowerCase();
  return entries.filter(entry => {
    if (selectedCategory && (entry.category ?? "").toLocaleLowerCase() !== selectedCategory) return false;
    if (!needle) return true;
    return [entry.id, entry.name, entry.description, entry.category, entry.requirements]
      .some(value => value?.toLocaleLowerCase().includes(needle));
  });
}

/** Stable, alphabetically sorted category list for a filter control. */
export function listCliHubCategories(entries: readonly CliHubEntry[]): string[] {
  return [...new Set(entries.map(entry => entry.category?.trim()).filter((value): value is string => Boolean(value)))]
    .sort((a, b) => a.localeCompare(b));
}
