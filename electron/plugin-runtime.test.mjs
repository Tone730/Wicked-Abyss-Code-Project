import test from "node:test";
import assert from "node:assert/strict";
import { PluginRuntime } from "../shared/plugin-runtime.ts";

const manifest = (id, capabilities = []) => ({ id, version: "1.0.0", apiVersion: 1, capabilities });
const plugin = (id, activate, capabilities = []) => ({ manifest: manifest(id, capabilities), activate });

test("validates manifests, capabilities, API version, and duplicate IDs", () => {
  const runtime = new PluginRuntime();
  runtime.register(plugin("sample.plugin", () => {}));
  assert.throws(() => runtime.register(plugin("sample.plugin", () => {})), /already registered/);
  assert.throws(() => runtime.register({ manifest: manifest("Bad_ID"), activate() {} }), /lowercase/);
  assert.throws(() => runtime.register({ manifest: { ...manifest("future"), apiVersion: 2 }, activate() {} }), /supports API/);
  assert.throws(() => runtime.register(plugin("bad-capability", () => {}, ["filesystem:root"])), /unsupported capability/);
  assert.throws(() => runtime.register(plugin("duplicate-capability", () => {}, ["workspace:read", "workspace:read"])), /duplicate capability/);
});

test("activation context exposes only declared permissions and disable disposes", async () => {
  const runtime = new PluginRuntime();
  let context;
  let disposed = false;
  runtime.register(plugin("scoped", (value) => {
    context = value;
    return () => { disposed = true; };
  }, ["workspace:read"]));
  await runtime.enable("scoped");
  assert.equal(context.hasPermission("workspace:read"), true);
  assert.equal(context.hasPermission("workspace:write"), false);
  assert.throws(() => context.assertPermission("process:execute"), /does not have/);
  const signal = context.signal;
  await runtime.disable("scoped");
  assert.equal(signal.aborted, true);
  assert.equal(disposed, true);
  assert.equal(runtime.get("scoped").status, "registered");
});

test("concurrent enable requests activate a plugin once", async () => {
  const runtime = new PluginRuntime();
  let activations = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  runtime.register(plugin("single-flight", async () => {
    activations += 1;
    await gate;
    return () => {};
  }));
  const first = runtime.enable("single-flight");
  const second = runtime.enable("single-flight");
  await Promise.resolve();
  assert.equal(activations, 1);
  release();
  await Promise.all([first, second]);
  assert.equal(runtime.get("single-flight").status, "enabled");
});

test("activation failures are recorded and can be retried", async () => {
  const runtime = new PluginRuntime();
  let attempts = 0;
  runtime.register(plugin("retryable", () => {
    attempts += 1;
    if (attempts === 1) throw new Error("temporary failure");
    return () => {};
  }));
  let activationError;
  try {
    await runtime.enable("retryable");
  } catch (error) {
    activationError = error;
  }
  assert.match(activationError?.message ?? "", /temporary failure/);
  assert.equal(runtime.get("retryable").status, "failed");
  assert.match(runtime.get("retryable").error, /temporary failure/);
  await runtime.enable("retryable");
  assert.equal(attempts, 2);
  assert.equal(runtime.get("retryable").status, "enabled");
});

test("shutdown disposes enabled plugins in reverse activation order", async () => {
  const runtime = new PluginRuntime();
  const order = [];
  for (const id of ["first", "second", "third"]) {
    runtime.register(plugin(id, () => () => { order.push(id); }));
    await runtime.enable(id);
  }
  await runtime.shutdown();
  assert.deepEqual(order, ["third", "second", "first"]);
  assert.ok(runtime.list().every((entry) => entry.status === "registered"));
  await assert.rejects(runtime.enable("first"), /shutting down/);
});

test("unregister requires an inactive plugin", async () => {
  const runtime = new PluginRuntime();
  runtime.register(plugin("remove-me", () => () => {}));
  await runtime.enable("remove-me");
  assert.throws(() => runtime.unregister("remove-me"), /must be inactive/);
  await runtime.disable("remove-me");
  runtime.unregister("remove-me");
  assert.equal(runtime.get("remove-me"), undefined);
});
