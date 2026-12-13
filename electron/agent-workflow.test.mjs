import test from "node:test";
import assert from "node:assert/strict";
import { runAgentWorkflow } from "../shared/agent-workflow.ts";

test("runs dependency phases in order and passes dependency outputs", async () => {
  const order = [];
  const result = await runAgentWorkflow([
    { id: "plan", run: () => { order.push("plan"); return { approved: true }; } },
    { id: "build", dependsOn: ["plan"], run: ({ dependencies }) => { order.push("build"); return dependencies.plan.approved ? "built" : "blocked"; } },
    { id: "verify", dependsOn: ["build"], run: ({ dependencies }) => { order.push("verify"); return dependencies.build; } },
  ]);
  assert.equal(result.status, "succeeded");
  assert.deepEqual(order, ["plan", "build", "verify"]);
  assert.equal(result.outputs.verify, "built");
});

test("respects bounded concurrency", async () => {
  let active = 0;
  let peak = 0;
  const tasks = Array.from({ length: 8 }, (_, index) => ({
    id: "task-" + index,
    run: async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 5));
      active -= 1;
    },
  }));
  const result = await runAgentWorkflow(tasks, { concurrency: 2 });
  assert.equal(result.status, "succeeded");
  assert.equal(peak, 2);
});

test("failure skips dependent work but independent branches continue", async () => {
  const ran = [];
  const result = await runAgentWorkflow([
    { id: "broken", run: () => { throw new Error("compile failed"); } },
    { id: "dependent", dependsOn: ["broken"], run: () => ran.push("dependent") },
    { id: "independent", run: () => ran.push("independent") },
  ]);
  assert.equal(result.status, "failed");
  assert.equal(result.tasks.dependent, "skipped");
  assert.deepEqual(ran, ["independent"]);
  assert.match(result.errors.broken, /compile failed/);
});

test("cancellation prevents queued tasks from starting and signals running work", async () => {
  const controller = new AbortController();
  let observedAbort = false;
  let startedQueued = false;
  const resultPromise = runAgentWorkflow([
    { id: "long", run: async ({ signal }) => {
      await new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }));
      observedAbort = signal.aborted;
    } },
    { id: "queued", run: () => { startedQueued = true; } },
  ], { concurrency: 1, signal: controller.signal });
  await new Promise(resolve => setTimeout(resolve, 0));
  controller.abort(new Error("user stopped"));
  const result = await resultPromise;
  assert.equal(result.status, "cancelled");
  assert.equal(observedAbort, true);
  assert.equal(startedQueued, false);
  assert.equal(result.tasks.queued, "cancelled");
});

test("rejects duplicate IDs, unknown dependencies, and dependency cycles", async () => {
  await assert.rejects(runAgentWorkflow([{ id: "same", run() {} }, { id: "same", run() {} }]), /Duplicate/);
  await assert.rejects(runAgentWorkflow([{ id: "a", dependsOn: ["missing"], run() {} }]), /unknown task/);
  await assert.rejects(runAgentWorkflow([
    { id: "a", dependsOn: ["b"], run() {} },
    { id: "b", dependsOn: ["a"], run() {} },
  ]), /cycle/);
});

test("emits stable, ordered workflow event sequence", async () => {
  const seen = [];
  const result = await runAgentWorkflow([{ id: "one", run: () => 1 }], { onEvent: event => seen.push(event) });
  assert.deepEqual(seen, result.events);
  assert.deepEqual(seen.map(event => event.sequence), [1, 2]);
  assert.deepEqual(seen.map(event => event.type), ["task-started", "task-succeeded"]);
});


test("isolates event observer failures from task execution", async () => {
  const result = await runAgentWorkflow([{ id: "safe", run: () => "completed" }], {
    onEvent: () => { throw new Error("observer unavailable"); },
  });
  assert.equal(result.status, "succeeded");
  assert.equal(result.outputs.safe, "completed");
  assert.equal(result.tasks.safe, "succeeded");
  assert.equal(result.observerErrors.length, 2);
  assert.ok(result.observerErrors.every(message => message === "observer unavailable"));
});
