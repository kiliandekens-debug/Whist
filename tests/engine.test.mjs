import test from "node:test";
import assert from "node:assert/strict";
import {deal, choices, speak, chooseTrump, discard, announce, closedTo, play, playable, takeTurn, putAside, pointsOf, contractMade, viewFor, weighCards, adviseBid, randomFrom} from "../engine.mjs";
import {readSolo} from "../solo.mjs";

const clubs = 0, diamonds = 1, hearts = 2, spades = 3;
const bid = (game, want) => speak(game, choices(game).find(item => Object.entries(want).every(([key, value]) => item[key] === value)) ?? want);
const pass = game => bid(game, {type:"pass"});
// A whist deal without a trou, in which everyone holds every suit.
function table(rules) {
  for (let seed = 1; ; seed++) {
    const game = deal("whist", 13, 3, seed, rules);
    if (!game.trou && game.hands.every(hand => [0, 1, 2, 3].every(suit => hand.some(card => Math.floor(card / 13) === suit)))) return game;
  }
}
function finish(game, level = "easy", random = randomFrom(5)) {
  while (!["end", "passed"].includes(game.phase)) {
    if (game.phase === "discard") for (let seat = 0; seat < 4; seat++) putAside(game, seat, level, random);
    else takeTurn(game, level, random);
  }
  return game;
}

test("whole games follow the rules and every whist deal adds up to zero", () => {
  const seen = new Set();
  for (let seed = 0; seed < 120; seed++) {
    const whist = finish(deal("whist", 13, seed % 4, seed, {piccolo:true}));
    assert.equal(pointsOf(whist).reduce((a, b) => a + b), 0);
    if (whist.phase === "end") {
      seen.add(whist.contract);
      assert.equal(whist.made.reduce((a, b) => a + b), whist.contract === "small" ? 12 : 13);
    }
    const rikiki = finish(deal("rikiki", 1 + seed % 12, seed % 4, seed));
    assert.equal(rikiki.made.reduce((a, b) => a + b), rikiki.cards);
    assert.notEqual(rikiki.bids.reduce((a, b) => a + b), rikiki.cards);
  }
  assert.ok(seen.has("duo8") && seen.has("trou") && seen.size > 4, [...seen].join());
});

test("a player never uses the cards the others hide", () => {
  const random = randomFrom(9);
  for (let seed = 0; seed < 25; seed++) {
    for (const kind of ["whist", "rikiki"]) {
      const game = deal(kind, kind === "whist" ? 13 : 6, seed % 4, seed);
      if (game.trou) continue;
      while (!["end", "passed", "discard"].includes(game.phase)) {
        // The same spot, with the hidden cards swapped between the others.
        const other = structuredClone(game);
        const seats = [0, 1, 2, 3].filter(seat => seat !== game.turn);
        const hidden = seats.flatMap(seat => other.hands[seat]).sort(() => random() - .5);
        for (const seat of seats) other.hands[seat] = hidden.splice(0, other.hands[seat].length);
        takeTurn(game, "normal", randomFrom(seed));
        takeTurn(other, "normal", randomFrom(seed));
        assert.deepEqual([game.bids, game.log, game.played], [other.bids, other.log, other.played]);
      }
    }
  }
});

test("a proposal, its answer and a raise", () => {
  const game = table();
  bid(game, {type:"propose", suit:clubs});
  bid(game, {type:"accept", suit:clubs});
  assert.deepEqual([game.high.id, game.high.takers], ["duo8", [0, 1]]);
  // Hearts beat clubs at the same height.
  bid(game, {type:"propose", suit:hearts});
  bid(game, {type:"accept", suit:hearts});
  assert.deepEqual([game.high.id, game.high.suit, game.high.takers], ["duo8", hearts, [2, 3]]);
  // The one who accepted speaks for the pair.
  assert.equal(game.turn, 1);
  bid(game, {type:"raise"});
  assert.deepEqual([game.high.id, game.high.suit], ["duo9", clubs]);
  assert.equal(game.turn, 3);
  pass(game);
  assert.deepEqual([game.phase, game.contract, game.trump, game.turn], ["play", "duo9", clubs, 0]);
});

test("a proposal nobody answers leaves the choice to play alone or pass", () => {
  const game = table();
  bid(game, {type:"propose", suit:spades});
  pass(game); pass(game); pass(game);
  assert.equal(game.turn, 0);
  assert.ok(choices(game).every(item => item.type !== "propose" && (item.suit == null || item.suit === spades)));
  pass(game);
  assert.equal(game.phase, "passed");
  assert.deepEqual(pointsOf(game), [0, 0, 0, 0]);
});

test("a solo only comes after a proposal nobody took up", () => {
  const game = table();
  const solos = () => choices(game).filter(item => item.id?.startsWith("solo"));
  assert.equal(solos().length, 0);
  bid(game, {type:"propose", suit:clubs});
  assert.equal(solos().length, 0);
  // Someone announces a higher suit: hold on to this one first, and let them answer.
  bid(game, {type:"propose", suit:hearts});
  pass(game); pass(game);
  assert.equal(solos().length, 0);
  bid(game, {type:"hold"});
  assert.equal(game.turn, 1);
  assert.ok(choices(game).some(item => item.type === "accept" && item.suit === clubs && item.with === 0));
  assert.ok(!choices(game).some(item => item.type === "hold"));
  pass(game);
  assert.equal(game.turn, 0);
  assert.deepEqual(solos().map(({id, suit}) => [id, suit]), [["solo6", clubs], ["solo7", clubs], ["solo8", clubs]]);
  bid(game, {type:"alone", id:"solo6"});
  assert.deepEqual([game.phase, game.contract, game.trump, game.takers], ["play", "solo6", clubs, [0]]);
});

test("a held suit can still be answered by the one who spoke higher", () => {
  const game = table();
  bid(game, {type:"propose", suit:clubs});
  bid(game, {type:"propose", suit:hearts});
  pass(game); pass(game);
  bid(game, {type:"hold"});
  bid(game, {type:"accept", suit:clubs});
  assert.deepEqual([game.phase, game.contract, game.trump, game.takers], ["play", "duo8", clubs, [0, 1]]);
});

test("the deal after one that everyone passed counts double", () => {
  const points = doubled => pointsOf(Object.assign(deal("whist", 13, 0, 1, {}, doubled), {phase:"end", contract:"duo8", takers:[0, 1], made:[5, 4, 2, 2]}));
  assert.deepEqual(points(true), points(false).map(value => value * 2));
});

test("the ladder: a weaker contract can no longer be said", () => {
  const game = table({piccolo:true});
  bid(game, {type:"alone", id:"small"});
  const ids = choices(game).map(item => item.id);
  assert.ok(!ids.includes("solo6") && !ids.includes("solo8"));
  assert.ok(["piccolo", "large", "ab9", "slam"].every(id => ids.includes(id)));
  assert.throws(() => speak(game, {type:"alone", id:"solo6", suit:hearts}));
  assert.ok(!choices(table()).some(item => item.id === "piccolo"));
});

test("two players may play the same misère, each for themselves", () => {
  const game = table();
  bid(game, {type:"alone", id:"small"});
  bid(game, {type:"join"});
  pass(game); pass(game);
  assert.deepEqual([game.phase, game.takers], ["discard", [0, 1]]);
  for (let seat = 0; seat < 4; seat++) discard(game, seat, game.hands[seat][0]);
  finish(game);
  assert.equal(pointsOf(game).reduce((a, b) => a + b), 0);
  assert.equal(contractMade("small", [0, 1], [0, 2, 5, 5], 0), true);
  assert.equal(contractMade("small", [0, 1], [0, 2, 5, 5], 1), false);
});

test("three aces are announced, and only stronger contracts go over them", () => {
  let seen = 0;
  for (let seed = 0; seed < 200; seed++) {
    const game = deal("whist", 13, seed % 4, seed);
    const holders = game.hands.map(hand => hand.filter(card => card % 13 === 12).length);
    assert.equal(!!game.trou, holders.some(count => count >= 3));
    if (!game.trou) continue;
    seen++;
    const {taker, partner, called} = game.trou;
    assert.ok(holders[taker] === 4 ? game.hands[partner].includes(called) : holders[partner] === 1);
    assert.ok(choices(game).every(item => item.type === "pass" || ["largetrou", "ab10", "ab11", "smallslam", "slam"].includes(item.id)));
    pass(game); pass(game);
    assert.deepEqual([game.phase, game.turn], ["trump", partner]);
    chooseTrump(game, hearts);
    assert.equal(game.turn, taker);
    if (seen < 4) finish(game);
  }
  assert.ok(seen > 10);
});

test("points follow the barème of the notebook", () => {
  const game = table({overrides:{solo6:{win:30, loss:30}}});
  bid(game, {type:"propose", suit:hearts});
  pass(game); pass(game); pass(game);
  bid(game, {type:"alone", id:"solo6", suit:hearts});
  finish(game);
  assert.ok(Math.abs(pointsOf(game)[0]) >= 30);
});

test("the rikiki dealer may not complete the count, unless the table allows it", () => {
  const game = deal("rikiki", 3, 3, 1);
  announce(game, 1); announce(game, 0); announce(game, 1);
  assert.equal(closedTo(game), 1);
  assert.throws(() => announce(game, 1));
  const free = deal("rikiki", 3, 3, 1, {hook:false});
  announce(free, 1); announce(free, 0); announce(free, 1); announce(free, 1);
  assert.equal(free.phase, "play");
});

test("a card that does not follow suit is refused", () => {
  const game = deal("rikiki", 10, 3, 4);
  for (let seat = 0; seat < 4; seat++) announce(game, 0);
  play(game, game.hands[0][0]);
  const allowed = playable(game);
  const wrong = game.hands[1].find(card => !allowed.includes(card));
  assert.ok(wrong !== undefined);
  assert.throws(() => play(game, wrong));
});

test("the last winning card is found", () => {
  // Two cards left, one trick still announced: the ace of trumps must not be wasted on a lost cause.
  const game = deal("rikiki", 2, 3, 1);
  Object.assign(game, {phase:"play", turn:0, trump:spades, bids:[1, 0, 0, 0], hands:[[spades * 13 + 12, clubs * 13], [diamonds * 13, diamonds * 13 + 1], [hearts * 13, hearts * 13 + 1], [diamonds * 13 + 2, hearts * 13 + 2]]});
  const rows = weighCards(viewFor(game, 0), 40, randomFrom(1));
  assert.ok(rows.every(row => row.hit > .5));
  assert.equal(adviseBid(viewFor(table(), 0), [{type:"pass"}], 5, randomFrom(1), "normal").type, "pass");
});

test("a damaged copy on the device starts afresh", () => {
  for (const text of [null, "", "{", "[]", '{"level":"x","match":{"kind":"whist"}}', '{"match":{"kind":"whist","level":"hard","seed":1,"dealer":0,"plan":[99],"rounds":[]}}']) {
    const state = readSolo(text);
    assert.equal(state.match, null);
    assert.equal(state.level, "normal");
  }
  const match = {kind:"rikiki", level:"hard", seed:1, dealer:0, plan:[1, 2], rounds:[[10, -2, 12, 10]], rules:{}};
  assert.deepEqual(readSolo(JSON.stringify({level:"hard", match})).match, {...match, table:null});
  // A deal left half-way comes back as it was, unless it was damaged.
  const game = deal("rikiki", 5, 0, 3, {});
  announce(game, 1);
  const kept = {...match, table:{game, mistake:null, pause:null, told:false}};
  assert.deepEqual(readSolo(JSON.stringify({match:kept})).match.table, kept.table);
  for (const damage of [{hands:null}, {phase:"end"}, {turn:7}, {kind:"whist"}]) {
    assert.equal(readSolo(JSON.stringify({match:{...kept, table:{game:{...game, ...damage}}}})).match.table, null);
  }
});
