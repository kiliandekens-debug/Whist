import test from "node:test";
import assert from "node:assert/strict";
import {mergeNotebooks} from "../cloud.mjs";

const player = (id, nickname = id) => ({id, nickname, aliases:[]});
const played = (id, finished, points = 1) => ({id, finished, players:["A"], playerIds:["a"], rounds:[{values:[points]}]});
const base = {active:null, history:[played("g1", 1)], groups:[], roster:[player("a")], last:null, overrides:{}, piccolo:false};

test("games and players added on both sides are all kept, newest first", () => {
  const merged = mergeNotebooks(base, {...base, history:[played("g3", 3), ...base.history], roster:[player("a"), player("b")]},
    {...base, history:[played("g2", 2), ...base.history], roster:[player("a"), player("c")]});
  assert.deepEqual(merged.history.map(game => game.id), ["g3", "g2", "g1"]);
  assert.deepEqual(merged.roster.map(item => item.id), ["a", "c", "b"]);
});

test("a deletion holds, unless the other side changed what was deleted", () => {
  assert.deepEqual(mergeNotebooks(base, {...base, history:[]}, {...base, piccolo:true}).history, []);
  assert.deepEqual(mergeNotebooks(base, {...base, piccolo:true}, {...base, history:[]}).history, []);
  assert.equal(mergeNotebooks(base, {...base, history:[]}, {...base, history:[played("g1", 1, 5)]}).history[0].rounds[0].values[0], 5);
});

test("the same new player written down twice keeps one identity", () => {
  const mine = {...base, roster:[player("a"), player("x", "Zoé")], active:{players:["Zoé"], playerIds:["x"], rounds:[]}};
  const merged = mergeNotebooks(base, mine, {...base, roster:[player("a"), player("y", "zoé")]});
  assert.deepEqual(merged.roster.map(item => item.id), ["a", "y"]);
  assert.deepEqual(merged.active.playerIds, ["y"]);
});

test("a game closed by two members counts once", () => {
  const open = {...base, active:{players:["A"], playerIds:["a"], rounds:[{values:[4]}]}};
  const close = (id, finished) => ({...open, active:null, history:[played(id, finished, 4), ...base.history]});
  assert.deepEqual(mergeNotebooks(open, close("mine", 5), close("theirs", 6)).history.map(game => game.id), ["theirs", "g1"]);
});

test("two versions of the same game are never merged silently", () => {
  const deal = points => ({...base, active:{players:["A"], playerIds:["a"], rounds:[{values:[points]}]}});
  assert.equal(mergeNotebooks(base, deal(1), deal(2)), null);
  assert.equal(mergeNotebooks(base, {...base, history:[played("g1", 1, 2)]}, {...base, history:[played("g1", 1, 3)]}), null);
  assert.deepEqual(mergeNotebooks(base, {...base, piccolo:true}, deal(2)).active, deal(2).active);
});
