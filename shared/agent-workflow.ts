export type WorkflowTaskStatus = "queued" | "running" | "succeeded" | "failed" | "skipped" | "cancelled";
export type WorkflowEventType = "task-started" | "task-succeeded" | "task-failed" | "task-skipped" | "task-cancelled";

export interface WorkflowTaskContext {
  readonly signal: AbortSignal;
  readonly taskId: string;
  readonly dependencies: Readonly<Record<string, unknown>>;
}

export interface WorkflowTask {
  readonly id: string;
  readonly dependsOn?: readonly string[];
  run(context: WorkflowTaskContext): unknown | Promise<unknown>;
}

export interface WorkflowEvent {
  readonly sequence: number;
  readonly taskId: string;
  readonly type: WorkflowEventType;
  readonly message?: string;
}

export interface WorkflowRunOptions {
  concurrency?: number;
  signal?: AbortSignal;
  onEvent?: (event: WorkflowEvent) => void;
}

export interface WorkflowRunResult {
  readonly status: "succeeded" | "failed" | "cancelled";
  readonly tasks: Readonly<Record<string, WorkflowTaskStatus>>;
  readonly outputs: Readonly<Record<string, unknown>>;
  readonly errors: Readonly<Record<string, string>>;
  readonly events: readonly WorkflowEvent[];
  readonly observerErrors: readonly string[];
}

function validateTasks(tasks: readonly WorkflowTask[]): Map<string, WorkflowTask> {
  const byId = new Map<string, WorkflowTask>();
  for (const task of tasks) {
    if (!task || typeof task.id !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(task.id)) {
      throw new TypeError("Every workflow task needs a stable identifier.");
    }
    if (byId.has(task.id)) throw new Error("Duplicate workflow task: " + task.id);
    if (typeof task.run !== "function") throw new TypeError("Workflow task " + task.id + " needs a run function.");
    byId.set(task.id, task);
  }
  for (const task of tasks) {
    const dependencies = task.dependsOn ?? [];
    if (new Set(dependencies).size !== dependencies.length) throw new Error("Workflow task " + task.id + " has duplicate dependencies.");
    for (const dependency of dependencies) {
      if (!byId.has(dependency)) throw new Error("Workflow task " + task.id + " depends on unknown task " + dependency + ".");
      if (dependency === task.id) throw new Error("Workflow task " + task.id + " cannot depend on itself.");
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string) => {
    if (visiting.has(id)) throw new Error("Workflow dependency cycle detected at " + id + ".");
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of byId.get(id)?.dependsOn ?? []) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of byId.keys()) visit(id);
  return byId;
}

/**
 * Runs a validated task DAG with bounded concurrency.
 * Failed branches are skipped while independent branches continue.
 * Task code must cooperate with AbortSignal for prompt cancellation.
 */
export async function runAgentWorkflow(
  tasks: readonly WorkflowTask[],
  options: WorkflowRunOptions = {},
): Promise<WorkflowRunResult> {
  const byId = validateTasks(tasks);
  const concurrency = options.concurrency ?? 3;
  if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 32) {
    throw new RangeError("Workflow concurrency must be an integer from 1 to 32.");
  }

  const controller = new AbortController();
  const abortFromParent = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) abortFromParent();
  else options.signal?.addEventListener("abort", abortFromParent, { once: true });

  const statuses = new Map<string, WorkflowTaskStatus>(tasks.map(task => [task.id, "queued"]));
  const outputs: Record<string, unknown> = Object.create(null);
  const errors: Record<string, string> = Object.create(null);
  const events: WorkflowEvent[] = [];
  const observerErrors: string[] = [];
  const active = new Map<string, Promise<void>>();

  const emit = (taskId: string, type: WorkflowEventType, message?: string) => {
    const event = Object.freeze({ sequence: events.length + 1, taskId, type, ...(message ? { message } : {}) });
    events.push(event);
    try {
      options.onEvent?.(event);
    } catch (error) {
      // Observability callbacks must never change task outcomes or break cleanup.
      observerErrors.push(error instanceof Error ? error.message : String(error));
    }
  };

  const settleSkipped = (task: WorkflowTask, reason: string) => {
    statuses.set(task.id, "skipped");
    errors[task.id] = reason;
    emit(task.id, "task-skipped", reason);
  };

  try {
    while ([...statuses.values()].some(status => status === "queued" || status === "running")) {
      let changed = false;

      for (const task of tasks) {
        if (statuses.get(task.id) !== "queued") continue;
        if (controller.signal.aborted) {
          statuses.set(task.id, "cancelled");
          emit(task.id, "task-cancelled", "Workflow cancelled before task start.");
          changed = true;
          continue;
        }
        const dependencies = (task.dependsOn ?? []).map(id => statuses.get(id));
        if (dependencies.some(status => status === "failed" || status === "skipped" || status === "cancelled")) {
          settleSkipped(task, "A dependency did not succeed.");
          changed = true;
        }
      }

      for (const task of tasks) {
        if (active.size >= concurrency || controller.signal.aborted) break;
        if (statuses.get(task.id) !== "queued") continue;
        const dependencies = task.dependsOn ?? [];
        if (!dependencies.every(id => statuses.get(id) === "succeeded")) continue;

        statuses.set(task.id, "running");
        emit(task.id, "task-started");
        const dependencyOutputs: Record<string, unknown> = Object.create(null);
        for (const dependency of dependencies) dependencyOutputs[dependency] = outputs[dependency];

        const work = (async () => {
          try {
            const value = await task.run(Object.freeze({
              taskId: task.id,
              signal: controller.signal,
              dependencies: Object.freeze(dependencyOutputs),
            }));
            if (controller.signal.aborted) {
              statuses.set(task.id, "cancelled");
              emit(task.id, "task-cancelled", "Task completed after cancellation was requested.");
            } else {
              outputs[task.id] = value;
              statuses.set(task.id, "succeeded");
              emit(task.id, "task-succeeded");
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (controller.signal.aborted) {
              statuses.set(task.id, "cancelled");
              errors[task.id] = message;
              emit(task.id, "task-cancelled", message);
            } else {
              statuses.set(task.id, "failed");
              errors[task.id] = message;
              emit(task.id, "task-failed", message);
            }
          }
        })();
        active.set(task.id, work);
        void work.finally(() => active.delete(task.id));
      }

      if (active.size > 0) {
        await Promise.race(active.values());
        continue;
      }

      if ([...statuses.values()].some(status => status === "queued" || status === "running")) {
        if (controller.signal.aborted) continue;
        throw new Error("Workflow scheduler reached a state with no runnable tasks.");
      }
      if (!changed) break;
    }

    await Promise.all(active.values());
  } finally {
    options.signal?.removeEventListener("abort", abortFromParent);
  }

  const finalStatuses = Object.fromEntries(statuses);
  const values = Object.values(finalStatuses);
  const status: WorkflowRunResult["status"] = values.some(value => value === "failed")
    ? "failed"
    : values.some(value => value === "cancelled")
      ? "cancelled"
      : "succeeded";
  return Object.freeze({
    status,
    tasks: Object.freeze(finalStatuses),
    outputs: Object.freeze(outputs),
    errors: Object.freeze(errors),
    events: Object.freeze(events),
    observerErrors: Object.freeze(observerErrors),
  });
}
