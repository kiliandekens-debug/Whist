import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/whist-state.mjs";

const call = (method, origin) => handler.fetch(new Request("https://whist.test/api/whist-state", {method, headers:origin ? {Origin:origin} : {}}));

test("the iPhone app may call the notebook, other sites may not", async () => {
  const preflight = await call("OPTIONS", "capacitor://localhost");
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "capacitor://localhost");
  assert.match(preflight.headers.get("Access-Control-Allow-Headers"), /Authorization/);
  const refused = await call("GET", "capacitor://localhost");
  assert.equal(refused.status, 401);
  assert.equal(refused.headers.get("Access-Control-Allow-Origin"), "capacitor://localhost");
  const other = await call("OPTIONS", "https://example.com");
  assert.equal(other.status, 405);
  assert.equal(other.headers.get("Access-Control-Allow-Origin"), null);
});

test("the notebook asked for reaches the storage function, and nothing else does", async () => {
  process.env.SUPABASE_URL = "https://base.test";
  let asked;
  globalThis.fetch = async url => { asked = url; return Response.json({}); };
  await handler.fetch(new Request("https://whist.test/api/whist-state?notebook=n1&since=4&other=x", {headers:{Authorization:"Bearer t"}}));
  assert.equal(asked, "https://base.test/functions/v1/whist-state?notebook=n1&since=4");
});
