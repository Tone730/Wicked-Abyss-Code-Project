export const PLUGIN_API_VERSION = 1 as const;

export const PLUGIN_CAPABILITIES = [
  "workspace:read",
  "workspace:write",
  "process:execute",
  "network:request",
] as const;

export type PluginCapability = (typeof PLUGIN_CAPABILITIES)[number];
export type PluginStatus = "registered" | "enabling" | "enabled" | "disabling" | "failed";

export interface PluginManifest {
  id: string;
  version: string;
  apiVersion: number;
  capabilities?: readonly PluginCapability[];
}

export interface PluginContext {
  readonly pluginId: string;
  readonly signal: AbortSignal;
  readonly permissions: readonly PluginCapability[];
  hasPermission(capability: PluginCapability): boolean;
  assertPermission(capability: PluginCapability): void;
}

export type PluginDisposer = () => void | Promise<void>;
export type PluginActivator = (context: PluginContext) => void | PluginDisposer | Promise<void | PluginDisposer>;

export interface PluginDefinition {
  manifest: PluginManifest;
  activate: PluginActivator;
}

export interface PluginSnapshot {
  id: string;
  version: string;
  apiVersion: number;
  capabilities: readonly PluginCapability[];
  status: PluginStatus;
  error?: string;
}

interface PluginEntry {
  definition: PluginDefinition;
  capabilities: readonly PluginCapability[];
  status: PluginStatus;
  controller?: AbortController;
  activation?: Promise<void>;
  disposer?: PluginDisposer;
  error?: string;
}

const ID_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const CAPABILITY_SET = new Set<string>(PLUGIN_CAPABILITIES);

function validateDefinition(definition: PluginDefinition): readonly PluginCapability[] {
  if (!definition || typeof definition !== "object" || !definition.manifest || typeof definition.activate !== "function") {
    throw new TypeError("A plugin requires a manifest and an activate function.");
  }
  const { id, version, apiVersion } = definition.manifest;
  if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new TypeError("Plugin id must be a lowercase, stable identifier.");
  if (typeof version !== "string" || !VERSION_PATTERN.test(version)) throw new TypeError("Plugin " + id + " must use a valid semantic version.");
  if (apiVersion !== PLUGIN_API_VERSION) throw new Error("Plugin " + id + " requires API " + apiVersion + "; host supports API " + PLUGIN_API_VERSION + ".");
  const requested = definition.manifest.capabilities ?? [];
  if (!Array.isArray(requested)) throw new TypeError("Plugin " + id + " capabilities must be an array.");
  const unique = new Set<PluginCapability>();
  for (const capability of requested) {
    if (typeof capability !== "string" || !CAPABILITY_SET.has(capability)) {
      throw new Error("Plugin " + id + " requested an unsupported capability: " + String(capability) + ".");
    }
    if (unique.has(capability as PluginCapability)) throw new Error("Plugin " + id + " declared duplicate capability " + capability + ".");
    unique.add(capability as PluginCapability);
  }
  return Object.freeze([...unique]);
}

/** Lifecycle manager for trusted, statically bundled host plugins only. */
export class PluginRuntime {
  private readonly entries = new Map<string, PluginEntry>();
  private shuttingDown = false;

  register(definition: PluginDefinition): PluginSnapshot {
    if (this.shuttingDown) throw new Error("Plugin runtime is shutting down.");
    const capabilities = validateDefinition(definition);
    const id = definition.manifest.id;
    if (this.entries.has(id)) throw new Error("Plugin " + id + " is already registered.");
    const entry: PluginEntry = { definition, capabilities, status: "registered" };
    this.entries.set(id, entry);
    return this.snapshot(entry);
  }

  list(): PluginSnapshot[] {
    return [...this.entries.values()].map((entry) => this.snapshot(entry));
  }

  get(id: string): PluginSnapshot | undefined {
    const entry = this.entries.get(id);
    return entry ? this.snapshot(entry) : undefined;
  }

  async enable(id: string): Promise<PluginSnapshot> {
    const entry = this.requireEntry(id);
    if (this.shuttingDown) throw new Error("Plugin runtime is shutting down.");
    if (entry.status === "enabled") return this.snapshot(entry);
    if (entry.activation) {
      await entry.activation;
      if ((entry.status as PluginStatus) === "failed") throw new Error(entry.error ?? "Plugin activation failed.");
      return this.snapshot(entry);
    }

    const controller = new AbortController();
    entry.controller = controller;
    entry.status = "enabling";
    entry.error = undefined;
    const context = this.createContext(id, entry.capabilities, controller.signal);
    const activation = (async () => {
      try {
        // Defer invocation so entry.activation is assigned before a synchronous
        // throw can reach the cleanup finally block.
        const result = await Promise.resolve().then(() => entry.definition.activate(context));
        const disposer = typeof result === "function" ? result : undefined;
        if (controller.signal.aborted || this.shuttingDown) {
          await disposer?.();
          entry.status = "registered";
          entry.disposer = undefined;
          return;
        }
        entry.disposer = disposer;
        entry.status = "enabled";
      } catch (error) {
        entry.disposer = undefined;
        entry.error = error instanceof Error ? error.message : String(error);
        entry.status = controller.signal.aborted ? "registered" : "failed";
      } finally {
        entry.activation = undefined;
        if (entry.controller === controller && entry.status !== "enabled") entry.controller = undefined;
      }
    })();
    entry.activation = activation;
    await activation;
    if ((entry.status as PluginStatus) === "failed") throw new Error(entry.error ?? "Plugin activation failed.");
    return this.snapshot(entry);
  }

  async disable(id: string): Promise<PluginSnapshot> {
    const entry = this.requireEntry(id);
    if (entry.activation) {
      entry.controller?.abort(new Error("Plugin disabled during activation."));
      await entry.activation;
    }
    if (entry.status !== "enabled") return this.snapshot(entry);

    entry.status = "disabling";
    entry.controller?.abort(new Error("Plugin disabled."));
    const disposer = entry.disposer;
    entry.disposer = undefined;
    try {
      await disposer?.();
      entry.status = "registered";
      entry.error = undefined;
    } catch (error) {
      entry.status = "failed";
      entry.error = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      entry.controller = undefined;
    }
    return this.snapshot(entry);
  }

  unregister(id: string): void {
    const entry = this.requireEntry(id);
    if (entry.activation || entry.status === "enabled" || entry.status === "enabling" || entry.status === "disabling") {
      throw new Error("Plugin " + id + " must be inactive before it can be unregistered.");
    }
    this.entries.delete(id);
  }

  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    const entries = [...this.entries.values()];
    for (const entry of entries) entry.controller?.abort(new Error("Plugin runtime shutting down."));
    await Promise.all(entries.map((entry) => entry.activation).filter((value): value is Promise<void> => Boolean(value)));
    const failures: unknown[] = [];
    for (const entry of entries.reverse()) {
      if (entry.status !== "enabled") continue;
      try {
        await this.disable(entry.definition.manifest.id);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw new AggregateError(failures, "One or more plugins failed to shut down cleanly.");
  }

  private requireEntry(id: string): PluginEntry {
    const entry = this.entries.get(id);
    if (!entry) throw new Error("Plugin " + id + " is not registered.");
    return entry;
  }

  private createContext(id: string, capabilities: readonly PluginCapability[], signal: AbortSignal): PluginContext {
    const granted = new Set<PluginCapability>(capabilities);
    return Object.freeze({
      pluginId: id,
      signal,
      permissions: capabilities,
      hasPermission: (capability: PluginCapability) => granted.has(capability),
      assertPermission: (capability: PluginCapability) => {
        if (!granted.has(capability)) throw new Error("Plugin " + id + " does not have " + capability + " permission.");
      },
    });
  }

  private snapshot(entry: PluginEntry): PluginSnapshot {
    return Object.freeze({
      id: entry.definition.manifest.id,
      version: entry.definition.manifest.version,
      apiVersion: entry.definition.manifest.apiVersion,
      capabilities: entry.capabilities,
      status: entry.status,
      ...(entry.error ? { error: entry.error } : {}),
    });
  }
}
