import test from "node:test";
import assert from "node:assert/strict";
import {contracts, byId, calculate, calculateRound, rolesFor} from "../score.mjs";

const sum = values => values.reduce((total, value) => total + value, 0);

test("every contract gives whole, zero-sum scores", () => {
  for (const version of [1, 2]) for (const contract of contracts) {
    if (version === 1 && contract.id === "piccolo") continue;
    for (let tricks = 0; tricks <= 13; tricks++) for (const doubled of [false, true]) {
      const declarations = contract.players === 2 ? [[{seat:0},{seat:2}]]
        : contract.multiple ? [[{seat:1,won:true}],[{seat:1,won:false}],[{seat:1,won:true},{seat:3,won:false}],
          [{seat:0,won:true},{seat:3,won:true}],[{seat:0,won:false},{seat:3,won:false}]]
        : [[{seat:1,won:tricks >= contract.target}]];
      for (const entries of declarations) {
        const scores = calculate(contract, entries, tricks, doubled, {}, version);
        assert.equal(sum(scores), 0, contract.id);
        assert.ok(scores.every(Number.isInteger), contract.id);
      }
    }
  }
});

test("duo scores follow the barème", () => {
  assert.deepEqual(calculate(byId.duo8, [{seat:0},{seat:1}], 8, false), [5, 5, -5, -5]);
  assert.deepEqual(calculate(byId.duo8, [{seat:0},{seat:1}], 10, false), [9, 9, -9, -9]);
  assert.deepEqual(calculate(byId.duo8, [{seat:0},{seat:1}], 6, false), [-9, -9, 9, 9]);
  assert.deepEqual(calculate(byId.duo8, [{seat:0},{seat:1}], 13, true), [40, 40, -40, -40]);
});

test("solo bonuses stop at the eighth trick", () => {
  assert.deepEqual(calculate(byId.solo6, [{seat:2}], 8, false), [-5, -5, 15, -5]);
  assert.deepEqual(calculate(byId.solo6, [{seat:2}], 11, false), [-5, -5, 15, -5]);
  assert.deepEqual(calculate(byId.solo6, [{seat:2}], 5, false), [4, 4, -12, 4]);
});

test("two misery players are scored separately", () => {
  assert.deepEqual(calculate(byId.small, [{seat:0,won:true},{seat:1,won:false}], null, false), [15, -21, 3, 3]);
  assert.deepEqual(calculate(byId.small, [{seat:0,won:true},{seat:1,won:true}], null, false), [9, 9, -9, -9]);
});

test("overrides replace the default points", () => {
  assert.deepEqual(calculate(byId.ab9, [{seat:0}], 9, false, {win:60}), [60, -20, -20, -20]);
});

test("the dead player of a five-player table scores nothing", () => {
  const game = {players:["a","b","c","d","e"], dealer:0, scoringVersion:2};
  assert.deepEqual(rolesFor(game, 0), {dealer:0, dead:1, first:2, seats:[0,1,2,3,4], vacant:false});
  assert.deepEqual(calculateRound(game, 0, byId.ab9, [{seat:0}], 9, false, {}), [30, 0, -10, -10, -10]);
  assert.equal(calculateRound(game, 0, byId.ab9, [{seat:1}], 9, false, {}), null);
});

test("games from the first barème keep their scoring", () => {
  const game = {players:["a","b","c","d"], dealer:0, scoringVersion:1};
  assert.deepEqual(calculateRound(game, 0, byId.ab10, [{seat:0}], 10, false, {}), [42, -14, -14, -14]);
});

test("rikiki deals climb and come back down", async () => {
  const {rikikiPlan} = await import("../score.mjs");
  assert.deepEqual(rikikiPlan(1, 3), [1, 2, 3, 2, 1]);
  assert.deepEqual(rikikiPlan(1, 3, "up"), [1, 2, 3]);
  assert.deepEqual(rikikiPlan(2, 4, "downup"), [4, 3, 2, 3, 4]);
  assert.equal(rikikiPlan(1, 26).length, 51);
});

test("rikiki pays an exact announcement and charges each trick of difference", async () => {
  const {rikikiPoints} = await import("../score.mjs");
  assert.equal(rikikiPoints(0, 0), 10);
  assert.equal(rikikiPoints(3, 3), 16);
  assert.equal(rikikiPoints(3, 1), -4);
  assert.equal(rikikiPoints(0, 2), -4);
  assert.equal(rikikiPoints(2, 2, {success:5, trick:1, miss:3}), 7);
  assert.equal(rikikiPoints(2, 4, {success:5, trick:1, miss:3}), -6);
});

test("nobody sits out at a five-player rikiki table", () => {
  assert.equal(rolesFor({players:["a","b","c","d","e"], dealer:4, type:"rikiki"}, 1).dead, null);
  assert.deepEqual(rolesFor({players:["a","b","c"], dealer:2, type:"rikiki"}, 0), {dealer:2, dead:null, first:0, seats:[0,1,2], vacant:false});
});

test("removing a round keeps the dealer of the others", async () => {
  const {removeRound} = await import("../score.mjs");
  const round = {values:[0, 0, 0, 0, 0]};
  const game = {players:["a","b","c","d","e"], dealer:3, rounds:[round, round, round, round]};
  const before = [0, 1, 2, 3, 4].map(index => rolesFor(game, index).dealer);
  assert.deepEqual(before, [3, 4, 0, 1, 2]);
  removeRound(game, 1);
  assert.deepEqual([0, 1, 2, 3].map(index => rolesFor(game, index).dealer), [3, 0, 1, 2]);
  // Taking out the last round hands the deal back to the same player.
  removeRound(game, 2);
  assert.equal(rolesFor(game, 2).dealer, 1);
  assert.equal(rolesFor(game, 3).dealer, 2);
});

test("removing a rikiki deal replays the last one and drops an earlier one from the plan", async () => {
  const {removeRound} = await import("../score.mjs");
  const game = () => ({type:"rikiki", players:["a","b","c"], dealer:0, plan:[1, 2, 3, 2, 1],
    rounds:[1, 2, 3].map(cards => ({cards})), pending:{bids:[0, 0, 0]}});
  const last = game();
  removeRound(last, 2);
  assert.equal(last.plan[last.rounds.length], 3);
  assert.equal(rolesFor(last, 2).dealer, 2);
  assert.equal(last.pending, undefined);
  const early = game();
  removeRound(early, 0);
  assert.deepEqual(early.plan, [2, 3, 2, 1]);
  assert.equal(early.plan[early.rounds.length], 2);
  assert.equal(rolesFor(early, 2).dealer, 0);
  assert.ok(early.pending);
});

const five = () => ({players:["a","b","c","d","e"], playerIds:["a","b","c","d","e"], dealer:0, scoringVersion:2, rounds:[]});
const deal = game => {
  const {dead, seats} = rolesFor(game, game.rounds.length);
  const seat = seats.find(item => item !== dead);
  const values = calculateRound(game, game.rounds.length, byId.ab9, [{seat}], 9, false, {});
  game.rounds.push({contract:"ab9", entries:[{seat}], tricks:9, values});
  return values;
};

test("the dead player can leave and the other four play on", async () => {
  const {changeChair} = await import("../score.mjs");
  const game = five();
  deal(game); deal(game);
  assert.equal(rolesFor(game, 2).dead, 3);
  changeChair(game, 3);
  assert.deepEqual(rolesFor(game, 2), {dealer:2, dead:null, first:4, seats:[0,1,2,4], vacant:true});
  assert.deepEqual([3, 4, 5, 6].map(index => rolesFor(game, index).dealer), [4, 0, 1, 2]);
  assert.deepEqual(deal(game), [30, -10, -10, 0, -10]);
  // The deals before the change keep their five players.
  assert.deepEqual(rolesFor(game, 1), {dealer:1, dead:2, first:3, seats:[0,1,2,3,4], vacant:false});
  // Someone takes the empty chair later on.
  changeChair(game, null, {id:"f", nickname:"f"});
  assert.deepEqual(rolesFor(game, 3), {dealer:5, dead:4, first:0, seats:[0,1,2,5,4], vacant:false});
});

test("a replacement takes the chair of the dead player and starts at zero", async () => {
  const {changeChair} = await import("../score.mjs");
  const game = five();
  deal(game); deal(game);
  changeChair(game, 3, {id:"f", nickname:"f"});
  assert.deepEqual(game.players, ["a","b","c","d","e","f"]);
  assert.deepEqual(rolesFor(game, 2), {dealer:2, dead:5, first:4, seats:[0,1,2,5,4], vacant:false});
  assert.equal(rolesFor(game, 3).dealer, 5);
  deal(game);
  assert.deepEqual(deal(game), [30, -10, -10, 0, 0, -10]);
  for (const round of game.rounds) {
    assert.equal(round.values.length, 6);
    assert.equal(sum(round.values), 0);
  }
  // The deals played before the arrival keep their own table, and can still be corrected.
  assert.deepEqual(rolesFor(game, 0), {dealer:0, dead:1, first:2, seats:[0,1,2,3,4], vacant:false});
  assert.deepEqual(calculateRound(game, 1, byId.ab9, [{seat:0}], 9, false, {}), [30, -10, 0, -10, -10, 0]);
  // Coming back gives the same player their points again.
  const {dead} = rolesFor(game, 4);
  changeChair(game, dead, {id:"d", nickname:"d"});
  assert.equal(game.players.length, 6);
  assert.ok(rolesFor(game, 4).seats.includes(3));
});

test("removing deals keeps the change of players on the right one", async () => {
  const {changeChair, removeRound} = await import("../score.mjs");
  const game = five();
  deal(game); deal(game); deal(game);
  changeChair(game, rolesFor(game, 3).dead);
  deal(game);
  const before = rolesFor(game, 3);
  removeRound(game, 0);
  assert.deepEqual(rolesFor(game, 2), before);
  assert.equal(rolesFor(game, 1).seats.length, 5);
  while (game.rounds.length) removeRound(game, game.rounds.length - 1);
  assert.equal(rolesFor(game, 0).seats.length, 4);
  assert.equal(game.lineups.length, 1);
});

test("a change before the first deal only changes who starts", async () => {
  const {changeChair} = await import("../score.mjs");
  const left = {...five(), dealer:4};
  changeChair(left, 0);
  assert.deepEqual(left.players, ["b","c","d","e"]);
  assert.deepEqual(rolesFor(left, 0), {dealer:3, dead:null, first:0, seats:[0,1,2,3], vacant:false});
  const replaced = five();
  changeChair(replaced, 1, {id:"f", nickname:"f"});
  assert.deepEqual(replaced.players, ["a","f","c","d","e"]);
  assert.equal(rolesFor(replaced, 0).dead, 1);
});
