import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {asBeta, betaManifest, betaStorage} from "../scripts/beta.mjs";

const read = name => readFile(new URL("../" + name, import.meta.url), "utf8");

test("the beta refuses the real database and works without one", async () => {
  const real = JSON.parse(await read("ios-app/site.json")).supabaseUrl;
  assert.throws(() => betaStorage(real + "/", real));
  assert.equal(betaStorage(undefined, real), false);
  assert.equal(betaStorage("https://example.supabase.co", real), true);
});

test("the beta can be told apart from the real app", async () => {
  const html = asBeta(await read("index.html"));
  for (const part of ["<title>Bêta Whist", 'application-name" content="Whist bêta"', 'web-app-title" content="Whist bêta"', 'content="noindex"', 'class="beta-mark"']) {
    assert.ok(html.includes(part), part);
  }
  assert.equal(JSON.parse(betaManifest(await read("manifest.webmanifest"))).short_name, "Whist bêta");
});
