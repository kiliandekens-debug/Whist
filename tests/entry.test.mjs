import test from "node:test";
import assert from "node:assert/strict";
import {closedBid, placeBid, placeTricks, speakingOrder} from "../score.mjs";

const table = (count, hook = true) => ({type:"rikiki", players:Array.from({length:count}, (_, seat) => "J" + seat), dealer:0, rounds:[], hook});

test("the player after the dealer speaks first and the dealer last", () => {
  assert.deepEqual(speakingOrder(table(4), 0), [1, 2, 3, 0]);
  assert.deepEqual(speakingOrder(table(4), 1), [2, 3, 0, 1]);
});

test("the dealer cannot make the announcements add up to the cards", () => {
  assert.equal(closedBid(table(3), 0, [null, 1, 0], 3), 2);
  assert.equal(closedBid(table(3), 0, [null, 1, null], 3), null);
  assert.equal(closedBid(table(3), 0, [null, 3, 2], 3), null);
  assert.equal(closedBid(table(3, false), 0, [null, 1, 0], 3), null);
});

test("correcting an announcement asks the dealer again when theirs is no longer allowed", () => {
  assert.deepEqual(placeBid(table(3), 0, [2, 0, 0], 3, 1, 1), [null, 1, 0]);
  assert.deepEqual(placeBid(table(3), 0, [2, 0, 0], 3, 1, 2), [2, 2, 0]);
});

test("the tricks that are no longer a choice are filled in", () => {
  assert.deepEqual(placeTricks([null, null, null], [], 3, 1, 3), {tricks:[0, 3, 0], auto:[0, 2]});
  assert.deepEqual(placeTricks([null, 1, null], [], 3, 2, 1), {tricks:[1, 1, 1], auto:[0]});
  assert.deepEqual(placeTricks([1, 1, 1], [0], 3, 2, 0), {tricks:[2, 1, 0], auto:[0]});
  assert.deepEqual(placeTricks([1, 2], [], 3, 0, 3), {tricks:[3, 0], auto:[1]});
});
