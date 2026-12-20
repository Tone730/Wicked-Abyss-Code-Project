import test from "node:test";
import assert from "node:assert/strict";
import { fetchCliHubRegistry, CLI_HUB_REGISTRY_URL } from "./cli-anything";
import { normalizeCliHubEntries, searchCliHubEntries, listCliHubCategories } from "../shared/cli-anything";

const response = (body, headers = { "content-type": "application/json" }, status = 200) =>
  new Response(body, { status, headers });

test("fetches the fixed CLI-Hub registry and normalizes upstream entries", async () => {
  let requestedUrl = "";
  let requestOptions;
  const entries = await fetchCliHubRegistry(async (url, options) => {
    requestedUrl = String(url);
    requestOptions = options;
    return response(JSON.stringify({ clis: [{
      name: "gimp",
      display_name: "GIMP",
      description: "Image editing",
      version: "1.0.0",
      category: "image",
      homepage: "https://www.gimp.org",
      install_cmd: "pip install unreviewed-package",
    }] }));
  });
  assert.equal(requestedUrl, CLI_HUB_REGISTRY_URL);
  assert.equal(requestOptions.redirect, "error");
  assert.equal(requestOptions.method, "GET");
  assert.equal(entries[0].name, "GIMP");
  assert.equal(entries[0].installable, false);
  assert.equal("install_cmd" in entries[0], false);
});

test("rejects non-JSON and failed registry responses", async () => {
  await assert.rejects(
    fetchCliHubRegistry(async () => response("<html>blocked</html>", { "content-type": "text/html" })),
    /non-JSON/,
  );
  await assert.rejects(
    fetchCliHubRegistry(async () => response("{}", { "content-type": "application/json" }, 503)),
    /HTTP 503/,
  );
});

test("rejects oversized registry responses", async () => {
  await assert.rejects(
    fetchCliHubRegistry(async () => response("{}", {
      "content-type": "application/json",
      "content-length": "2000000",
    })),
    /size limit/,
  );
});

test("rejects invalid JSON and empty registries", async () => {
  await assert.rejects(
    fetchCliHubRegistry(async () => response("{", { "content-type": "application/json" })),
    /invalid JSON/,
  );
  await assert.rejects(
    fetchCliHubRegistry(async () => response(JSON.stringify({ clis: [] }))),
    /no valid entries/,
  );
});


test("searches registry entries by metadata and optional category", () => {
  const entries = normalizeCliHubEntries({ clis: [
    { name: "blender", display_name: "Blender", description: "3D modeling", category: "3d" },
    { name: "gimp", display_name: "GIMP", description: "Image editing", category: "image" },
    { name: "krita", display_name: "Krita", description: "Digital painting", category: "image" },
  ] });
  assert.deepEqual(searchCliHubEntries(entries, "editing").map(item => item.id), ["gimp"]);
  assert.deepEqual(searchCliHubEntries(entries, "", "image").map(item => item.id), ["gimp", "krita"]);
  assert.deepEqual(listCliHubCategories(entries), ["3d", "image"]);
  assert.deepEqual(searchCliHubEntries(entries, "3d", "image"), []);
});
