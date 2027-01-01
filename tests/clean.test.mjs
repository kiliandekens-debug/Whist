import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {cleanNotebook} from "../players.mjs";

const read = name => readFile(new URL("../" + name, import.meta.url), "utf8");
const game = extra => ({id:"g1", type:"rikiki", players:["L'Ami & <Co>", "B"], playerIds:["a", "b"], plan:[1, 2], dealer:0, finished:5,
  rounds:[{cards:1, trump:"♥", bids:[0, 1], tricks:[0, 1], values:[10, 12]}], ...extra});

test("an ordinary notebook goes through unchanged, names included", () => {
  const notebook = {active:game({finished:undefined, pending:{bids:[null, 1], trump:"none"}}), history:[game()], last:["L'Ami & <Co>", "B"], lastType:"rikiki",
    groups:[{name:"<3 & co", players:["A", "B"], playerIds:["a", "b"], type:"rikiki"}], overrides:{duo8:{win:5}},
    roster:[{id:"a", nickname:"L'Ami", aliases:["O'Neil"]}], rosterVersion:2, piccolo:false, rikikiSettings:{min:1, shape:"up", hook:true}};
  assert.deepEqual(cleanNotebook(notebook), notebook);
});

test("markup never stands where a number or a code belongs", () => {
  const bad = '<img src=x onerror="alert(1)">';
  const text = JSON.stringify(cleanNotebook({overrides:{duo8:{win:bad}}, rikikiSettings:{success:bad}, active:game({plan:{length:bad}, pending:{bids:[[bad]], trump:bad}}),
    history:[game({plan:[bad], rounds:[{cards:bad, trump:bad, bids:[bad], tricks:[{deep:bad}], values:[bad]}]})]}));
  assert.ok(!text.includes("onerror"));
});

test("what cannot be read is left out instead of blocking the whole notebook", () => {
  const notebook = cleanNotebook({history:[null, {players:[1], rounds:[]}, game()], groups:[{}], roster:[{id:"a"}], active:{}, last:[3]});
  assert.deepEqual([notebook.history.length, notebook.groups, notebook.roster, notebook.active, notebook.last], [1, [], [], null, null]);
});

test("the site only runs the scripts it knows", async () => {
  const policy = JSON.parse(await read("vercel.json")).headers[0].headers.find(header => header.key === "Content-Security-Policy").value;
  const inline = [...(await read("index.html")).matchAll(/<script>([^]*?)<\/script>/g)];
  assert.equal(inline.length, 1);
  assert.ok(policy.includes("'sha256-" + createHash("sha256").update(inline[0][1]).digest("base64") + "'"));
  assert.ok(policy.includes(JSON.parse(await read("ios-app/site.json")).supabaseUrl));
  assert.ok(!/script-src[^;]*unsafe/.test(policy));
});
