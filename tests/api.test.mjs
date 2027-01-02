import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/whist-state.mjs";
import apple from "../api/apple.mjs";

const call = (method, origin) => handler.fetch(new Request("https://whist.test/api/whist-state", {method, headers:origin ? {Origin:origin} : {}}));

test("the iPhone and Android apps may call the notebook, other sites may not", async () => {
  for (const origin of ["capacitor://localhost", "https://localhost"]) {
    const preflight = await call("OPTIONS", origin);
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), origin);
    assert.match(preflight.headers.get("Access-Control-Allow-Headers"), /Authorization/);
  }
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

test("Apple's answer goes back to the Android app only, without anything that could be run", async () => {
  const post = values => apple.fetch(new Request("https://whist.test/api/apple", {method:"POST", body:new URLSearchParams(values)}));
  const page = await (await post({id_token:"a.b-c.d_e", state:"s-1", code:"secret", user:JSON.stringify({name:{firstName:"Zoé <b>'\"#;"}})})).text();
  const address = page.match(/<a href="([^"]+)"/)[1].replaceAll("&amp;", "&");
  assert.match(address, /^intent:\/\/apple\?[^#]+#Intent;scheme=be\.kadeon\.whist;package=be\.kadeon\.whist;end$/);
  const answer = new URLSearchParams(address.slice(address.indexOf("?") + 1, address.indexOf("#")));
  assert.deepEqual(Object.fromEntries(answer), {id_token:"a.b-c.d_e", state:"s-1", name:"Zoé <b>'\"#;"});
  assert.ok(!page.includes("<b>") && !page.includes("secret"));
  const forged = await (await post({id_token:'"><script>', state:"a;package=other", user:"{"})).text();
  assert.ok(!forged.includes("script") && !forged.includes("other"));
  assert.equal((await apple.fetch(new Request("https://whist.test/api/apple"))).status, 405);
});
