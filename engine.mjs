// A full game of whist or rikiki for one person and three players run by the app.
// Nothing here touches the page or the notebook, so the same code runs in the tests.
// A card is suit * 13 + rank (0 = two … 12 = ace); suits are 0 clubs, 1 diamonds, 2 hearts, 3 spades.
import {byId, calculate, rikikiPoints} from "./score.mjs";

export const suitOf = card => Math.floor(card / 13);
export const rankOf = card => card % 13;
const count = 4;
const everyone = [0, 1, 2, 3];
const sum = values => values.reduce((total, value) => total + value, 0);
const inSuit = (hand, suit) => hand.filter(card => suitOf(card) === suit).length;
const aces = hand => hand.filter(card => rankOf(card) === 12);

export function randomFrom(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}
function shuffle(cards, random) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

// `worlds`: how many possible deals a player imagines before choosing. `slip`: how often it plays at random.
export const levels = {easy:{worlds:2, slip:.3}, normal:{worlds:10, slip:.04}, hard:{worlds:120, slip:0}};

// `rules`: {overrides, piccolo} of the barème for whist, {success, trick, miss, hook} for rikiki.
// `doubled`: a whist deal counts double after one that everyone passed.
export function deal(kind, cards, dealer, seed, rules = {}, doubled = false) {
  const deck = shuffle(Array.from({length:52}, (_, card) => card), randomFrom(seed));
  const hands = everyone.map(seat => deck.slice(seat * cards, (seat + 1) * cards));
  // The card after the last one dealt gives the trump of a rikiki deal.
  const turned = kind === "rikiki" && cards * count < 52 ? deck[cards * count] : null;
  const first = (dealer + 1) % count;
  const game = {
    kind, cards, dealer, first, rules, doubled, hands, start:hands.map(hand => [...hand]), turned, trump:turned === null ? -1 : suitOf(turned),
    phase:"bid", turn:first, bids:everyone.map(() => null), log:[], high:null, contract:null, takers:[], trou:null,
    // Whist: what each player has committed to, who has left the auction, and who plays with whom.
    said:everyone.map(() => null), passed:everyone.map(() => false), partner:everyone.map(() => null),
    trick:[], made:everyone.map(() => 0), played:everyone.map(() => []), voids:everyone.map(() => [false, false, false, false]),
    out:everyone.map(() => null), history:[],
  };
  if (kind === "whist") findTrou(game);
  return game;
}

export const beats = (card, best, trump) => suitOf(card) === suitOf(best) ? card > best : suitOf(card) === trump;
export function winnerOf(trick, trump) {
  let best = trick[0];
  for (const play of trick) if (beats(play.card, best.card, trump)) best = play;
  return best;
}
function follow(hand, suit) {
  const same = hand.filter(card => suitOf(card) === suit);
  return same.length ? same : hand;
}
export const playable = game => game.trick.length ? follow(game.hands[game.turn], suitOf(game.trick[0].card)) : game.hands[game.turn];

// Plays a card for whoever's turn it is; gives the winner once the trick is full.
export function play(game, card) {
  if (game.phase !== "play" || !playable(game).includes(card)) throw Error("This card cannot be played.");
  const seat = game.turn;
  const led = game.trick.length ? suitOf(game.trick[0].card) : null;
  if (led !== null && suitOf(card) !== led) game.voids[seat][led] = true;
  game.hands[seat] = game.hands[seat].filter(other => other !== card);
  game.played[seat].push(card);
  game.trick.push({seat, card});
  game.turn = (seat + 1) % count;
  if (game.trick.length < count) return null;
  const winner = winnerOf(game.trick, game.trump).seat;
  game.made[winner]++;
  game.history.push({trick:game.trick, winner});
  game.trick = [];
  game.turn = winner;
  if (!game.hands[winner].length) game.phase = "end";
  return winner;
}

// ---- Rikiki announcements
// The number closed to the dealer, who speaks last.
export function closedTo(game) {
  const left = game.cards - sum(game.bids);
  return game.rules.hook !== false && game.turn === game.dealer && left >= 0 ? left : null;
}
export function announce(game, value) {
  if (game.phase !== "bid" || !(value >= 0 && value <= game.cards) || value === closedTo(game)) throw Error("This announcement is closed.");
  game.bids[game.turn] = value;
  game.turn = (game.turn + 1) % count;
  if (game.turn === game.first) game.phase = "play";
}

// ---- Whist auction
// From the weakest contract to the strongest. At the same height the suit decides: hearts, diamonds, clubs, spades.
const ladder = ["duo8", "duo9", "solo6", "duo10", "solo7", "duo11", "small", "duo12", "solo8", "piccolo", "duo13", "ab9", "trou", "large", "ab10", "ab11", "smallslam", "slam"];
const sameHeight = {solo8small:"solo8", largetrou:"large"};
const suitHeight = [1, 2, 3, 0];
const heightOf = ({id, suit}) => ladder.indexOf(sameHeight[id] ?? id) * 10 + (suit == null ? 0 : suitHeight[suit]);
const family = id => id.startsWith("duo") ? "duo" : id.startsWith("solo") ? "solo" : ["small", "large", "largetrou", "piccolo"].includes(id) ? "misery" : "abundance";
const misery = id => byId[id].mode === "misery" && byId[id].target === 0;
const leads = id => family(id) === "abundance";

// Three aces or more in one hand must be announced: that player teams up with the holder of the fourth ace,
// or of the highest heart missing from a hand with all four.
function findTrou(game) {
  const taker = game.hands.findIndex(hand => aces(hand).length >= 3);
  if (taker === -1) return;
  const four = aces(game.hands[taker]).length === 4;
  const called = four ? Array.from({length:12}, (_, rank) => 2 * 13 + 11 - rank).find(card => !game.hands[taker].includes(card)) : null;
  const partner = game.hands.findIndex((hand, seat) => seat !== taker && (four ? hand.includes(called) : aces(hand).length));
  game.trou = {taker, partner, called};
  game.high = {id:"trou", takers:[taker, partner]};
  for (const seat of [taker, partner]) game.passed[seat] = true;
  game.log.push({seat:taker, type:"trou"}, {seat:partner, type:"with"});
  game.turn = nextSpeaker(game, game.dealer);
}
function nextSpeaker(game, from) {
  for (let step = 1; step <= count; step++) {
    const seat = (from + step) % count;
    if (game.passed[seat] || game.high?.takers.includes(seat)) continue;
    // In a pair, the one who accepted speaks for both.
    if (game.partner[seat] !== null && game.said[seat].type === "propose") continue;
    return seat;
  }
  return null;
}
// Everything the player whose turn it is may say.
export function choices(game) {
  const me = game.turn;
  const hand = game.hands[me];
  const mine = game.said[me];
  const above = bid => !game.high || heightOf(bid) > heightOf(game.high);
  const list = [{type:"pass"}];
  // The lowest partnership in this suit that is still above the current contract.
  const duo = suit => [8, 9, 10, 11, 12, 13].map(tricks => "duo" + tricks).find(id => above({id, suit}));
  if (game.partner[me] !== null) {
    const id = duo(mine.suit);
    if (id) list.push({type:"raise", id, suit:mine.suit, with:game.partner[me]});
    return list;
  }
  const waiting = mine?.type === "propose";
  if (!game.trou && (!mine || waiting)) for (const seat of everyone) {
    const bid = game.said[seat];
    if (seat === me || game.passed[seat] || game.partner[seat] !== null || bid?.type !== "propose" || !inSuit(hand, bid.suit)) continue;
    const id = duo(bid.suit);
    if (id) list.push({type:"accept", id, suit:bid.suit, with:seat});
  }
  const held = mine ? [mine.suit] : everyone;
  const suits = held.filter(suit => suit != null && inSuit(hand, suit));
  if (!game.trou && !mine) for (const suit of suits) {
    if (duo(suit) && !game.said.some(bid => bid?.type === "propose" && bid.suit === suit)) list.push({type:"propose", suit});
  }
  const may = id => !mine || waiting || family(mine.id) === family(id);
  // Someone else proposes a higher suit: hold on to this one, and hear them out before playing alone.
  const rival = waiting && !mine.held && !game.high ? everyone.filter(seat => seat !== me && !game.passed[seat] && game.said[seat]?.type === "propose" && suitHeight[game.said[seat].suit] > suitHeight[mine.suit])
    .sort((a, b) => suitHeight[game.said[b].suit] - suitHeight[game.said[a].suit])[0] : undefined;
  if (rival !== undefined) list.push({type:"hold", suit:mine.suit, with:rival});
  // A solo comes after a proposal in the same suit that nobody took up.
  if (!game.trou && mine && rival === undefined && may("solo6")) for (const suit of suits) for (const id of ["solo6", "solo7", "solo8"]) {
    if (above({id, suit})) list.push({type:"alone", id:id === "solo8" && game.high?.id === "small" ? "solo8small" : id, suit});
  }
  if (may("ab9")) for (const suit of suits) for (const id of ["ab9", "ab10", "ab11", "smallslam", "slam"]) {
    if (above({id, suit})) list.push({type:"alone", id, suit});
  }
  if (may("small")) {
    for (const id of ["small", ...(game.rules.piccolo ? ["piccolo"] : []), "large"]) {
      if (above({id})) list.push({type:"alone", id:id === "large" && game.trou ? "largetrou" : id});
    }
    // Two players may play the same misère side by side.
    if (!mine && game.high && misery(game.high.id) && game.high.takers.length === 1) list.push({type:"join", id:game.high.id, with:game.high.takers[0]});
  }
  return list;
}
export function speak(game, bid) {
  const me = game.turn;
  if (game.phase !== "bid" || !choices(game).some(({type, id, suit, with:other}) => type === bid.type && id === bid.id && suit === bid.suit && other === bid.with)) throw Error("This bid is not allowed.");
  const {type, id, suit} = bid;
  game.log.push({seat:me, type, id, suit, with:bid.with});
  if (type === "pass") {
    game.passed[me] = true;
    if (game.partner[me] !== null) game.passed[game.partner[me]] = true;
  } else if (type === "propose") game.said[me] = {type, suit};
  else if (type === "hold") game.said[me] = {type:"propose", suit, held:true};
  else if (type === "join") {
    game.said[me] = {type:"alone", id};
    game.high = {id, takers:[...game.high.takers, me]};
  } else {
    if (type === "accept") {
      game.partner[me] = bid.with;
      game.partner[bid.with] = me;
    }
    game.said[me] = {type:type === "raise" ? "accept" : type, id, suit};
    game.high = {id, suit, takers:game.partner[me] === null ? [me] : [game.partner[me], me]};
  }
  const next = nextSpeaker(game, me);
  if (next !== null) {
    game.turn = next;
    return;
  }
  if (!game.high) {
    game.phase = "passed";
    return;
  }
  game.contract = game.high.id;
  game.takers = game.high.takers;
  if (game.contract === "trou") {
    game.phase = "trump";
    game.turn = game.trou.partner;
    return;
  }
  game.trump = game.high.suit ?? -1;
  game.turn = leads(game.contract) ? game.takers[0] : game.first;
  game.phase = game.contract === "small" ? "discard" : "play";
}
// Trou: the partner names the trump, then the holder of the aces leads.
export function chooseTrump(game, suit) {
  if (game.phase !== "trump") throw Error("The trump is already known.");
  game.trump = suit;
  game.turn = game.takers[0];
  game.phase = "play";
}
// Small misère: everyone first puts one card aside, face down.
export function discard(game, seat, card) {
  if (game.phase !== "discard" || game.out[seat] !== null || !game.hands[seat].includes(card)) throw Error("This card cannot be put aside.");
  game.out[seat] = card;
  game.hands[seat] = game.hands[seat].filter(other => other !== card);
  if (!game.out.includes(null)) game.phase = "play";
}

// ---- Results
const teamTricks = (contract, takers, made) => misery(contract) ? made[takers[0]] : sum(takers.map(seat => made[seat]));
// Whether the contract is made; in a shared misère, whether this player's is.
export function contractMade(contract, takers, made, seat = null) {
  const {target, exact} = byId[contract];
  if (misery(contract)) return seat !== null && takers.includes(seat) ? made[seat] === 0 : takers.every(taker => made[taker] === 0);
  const tricks = teamTricks(contract, takers, made);
  return exact ? tricks === target : tricks >= target;
}
function whistPoints(contract, takers, made, rules, doubled = false) {
  const entries = takers.map(seat => ({seat, tricks:made[seat], ...(byId[contract].outcomeOnly ? {won:contractMade(contract, takers, made, seat)} : {})}));
  return calculate(byId[contract], entries, teamTricks(contract, takers, made), doubled, rules?.overrides?.[contract]);
}
export function pointsOf(game) {
  if (game.kind === "rikiki") return game.bids.map((bid, seat) => rikikiPoints(bid, game.made[seat], pointRules(game.rules)));
  return game.contract && game.phase === "end" ? whistPoints(game.contract, game.takers, game.made, game.rules, game.doubled) : everyone.map(() => 0);
}
const pointRules = ({success = 10, trick = 2, miss = 2} = {}) => ({success, trick, miss});

// ---- What one player knows, and nothing more: their hand, the cards played and everything said aloud.
export function viewFor(game, seat) {
  const seen = new Set([...game.hands[seat], ...game.played.flat()]);
  if (game.turned !== null) seen.add(game.turned);
  if (game.out[seat] !== null) seen.add(game.out[seat]);
  return {
    kind:game.kind, cards:game.cards, rules:game.rules, seat, first:game.first, dealer:game.dealer, hand:[...game.hands[seat]], sizes:game.hands.map(hand => hand.length),
    unseen:Array.from({length:52}, (_, card) => card).filter(card => !seen.has(card)),
    played:game.played.map(cards => [...cards]), voids:game.voids.map(list => [...list]), trick:game.trick.map(item => ({...item})), made:[...game.made],
    bids:[...game.bids], said:game.said.map(bid => bid && {...bid}), passed:[...game.passed], partner:[...game.partner], high:game.high, trou:game.trou,
    trump:game.trump, contract:game.contract, takers:[...game.takers], put:game.out[seat],
  };
}

// Roughly how many tricks a rikiki hand is worth.
function strength(hand, trump, cards) {
  const many = Math.min(1, (cards - 1) / 8);
  let total = 0;
  for (const card of hand) {
    const rank = rankOf(card);
    total += suitOf(card) === trump ? .42 + .045 * rank + .05 * many : rank === 12 ? .78 - .08 * many : [.02, .1, .24, .45][Math.max(0, rank - 8)];
  }
  return total;
}
// A trou tells everyone where the aces are.
function knownCards(view, random) {
  const known = everyone.map(() => []);
  if (!view.trou) return known;
  const {taker, partner, called} = view.trou;
  const hidden = view.unseen.filter(card => rankOf(card) === 12);
  if (called !== null) {
    if (view.seat !== taker) known[taker] = hidden;
    if (view.seat !== partner && view.unseen.includes(called)) known[partner] = [called];
  } else if (view.seat === taker) known[partner] = hidden;
  else if (view.seat === partner || aces(view.played[partner]).length) known[taker] = hidden;
  else if (hidden.length) {
    // The partner still holds one of them: an ace the taker has already shown is not it.
    const theirs = hidden.filter(card => !view.voids[partner][suitOf(card)]);
    const ace = (theirs.length ? theirs : hidden)[Math.floor(random() * (theirs.length || hidden.length))];
    known[partner] = [ace];
    known[taker] = hidden.filter(card => card !== ace);
  }
  return known.map((cards, seat) => cards.slice(0, view.sizes[seat]));
}
// Deals the unseen cards in one possible way, given the suits each player has run out of.
function possibleHands(view, random) {
  const others = everyone.filter(seat => seat !== view.seat);
  for (let attempt = 0; attempt < 12; attempt++) {
    const strict = attempt < 11;
    const known = knownCards(view, random);
    const placed = new Set(known.flat());
    const room = view.sizes.map((size, seat) => seat === view.seat ? 0 : size - known[seat].length);
    const cards = shuffle(view.unseen.filter(card => !placed.has(card)), random);
    // Seat 4 stands for the cards nobody holds.
    room.push(cards.length - sum(room));
    const can = (seat, suit) => seat === count || !strict || !view.voids[seat][suit];
    const open = everyone.map(suit => others.filter(seat => can(seat, suit)).length);
    cards.sort((a, b) => open[suitOf(a)] - open[suitOf(b)]);
    const hands = known.map((list, seat) => seat === view.seat ? view.hand : [...list]);
    let complete = true;
    for (const card of cards) {
      let total = 0;
      for (let seat = 0; seat <= count; seat++) if (room[seat] > 0 && can(seat, suitOf(card))) total += room[seat];
      if (!total) {
        complete = false;
        break;
      }
      let pick = random() * total;
      let chosen = -1;
      for (let seat = 0; seat <= count; seat++) {
        if (!(room[seat] > 0 && can(seat, suitOf(card)))) continue;
        chosen = seat;
        pick -= room[seat];
        if (pick < 0) break;
      }
      room[chosen]--;
      if (chosen < count) hands[chosen].push(card);
    }
    if (complete) return hands;
  }
  return null;
}
// How badly these hands fit what was said aloud.
function mismatch(view, hands) {
  let gap = 0;
  for (const seat of everyone) {
    if (seat === view.seat) continue;
    const full = [...hands[seat], ...view.played[seat]];
    if (view.kind === "rikiki") {
      if (view.bids[seat] !== null) gap += Math.abs(strength(full, view.trump, view.cards) - view.bids[seat]);
      continue;
    }
    const bid = view.said[seat];
    if (bid) {
      if (bid.type === "alone" && family(bid.id) === "misery") gap += full.filter(card => rankOf(card) > 8).length;
      else gap += Math.max(0, {propose:5, alone:6, accept:3}[bid.type] - inSuit(full, bid.suit)) * 2;
    } else if (view.passed[seat] && !view.trou) gap += Math.max(0, aces(full).length - 2) * 2 + Math.max(0, Math.max(...everyone.map(suit => inSuit(full, suit))) - 5);
  }
  return gap;
}
function imagine(view, random) {
  let best = null;
  let least = Infinity;
  for (let attempt = 0; attempt < 4 && least > 0; attempt++) {
    const hands = possibleHands(view, random);
    const gap = hands ? mismatch(view, hands) : Infinity;
    if (gap < least) [best, least] = [hands, gap];
  }
  return best;
}

// ---- A quick, simple way to play, used to imagine the rest of a deal.
function lowest(cards, trump) {
  let best = cards[0];
  let least = Infinity;
  for (const card of cards) {
    const value = rankOf(card) + (suitOf(card) === trump ? 13 : 0);
    if (value < least) [best, least] = [card, value];
  }
  return best;
}
function highest(cards, trump, bonus) {
  let best = cards[0];
  let most = -1;
  for (const card of cards) {
    const value = rankOf(card) + (suitOf(card) === trump ? bonus : 0);
    if (value > most) [best, most] = [card, value];
  }
  return best;
}
const planFor = (contract, takers, trump, goals = null) => ({trump, goals, takers, misery:!goals && misery(contract), piccolo:contract === "piccolo"});
// Leads the suit in which the misère player is least able to stay low. Good opponents find it out as the deal goes.
function trap(hand, hands, target) {
  let best = null;
  let most = 0;
  for (const card of hand) {
    const theirs = hands[target].filter(other => suitOf(other) === suitOf(card));
    if (!theirs.length) continue;
    const gap = Math.min(...theirs) - card;
    const safe = hands.every((cards, seat) => seat === target || cards === hand || !inSuit(cards, suitOf(card)) || Math.min(...cards.filter(other => suitOf(other) === suitOf(card))) < Math.min(...theirs));
    if (gap > 0 && safe && (!best || gap < most)) [best, most] = [card, gap];
  }
  return best;
}
// Against a misère: stay under its player, or get rid of high cards once someone else has the trick.
function against(cards, trick, best, target, hands) {
  if (!best) return trap(cards, hands, target) ?? lowest(cards, -1);
  if (!trick.some(item => item.seat === target)) return lowest(cards, -1);
  if (best.seat !== target) return highest(cards, -1, 0);
  const under = cards.filter(card => !beats(card, best.card, -1));
  return under.length ? highest(under, -1, 0) : lowest(cards, -1);
}
function quickCard(hands, trick, seat, plan, made) {
  const hand = hands[seat];
  const {trump, takers} = plan;
  const cards = trick.length ? follow(hand, suitOf(trick[0].card)) : hand;
  if (cards.length === 1) return cards[0];
  const best = trick.length ? winnerOf(trick, trump) : null;
  let want = true;
  let ally = false;
  if (plan.goals) want = made[seat] < plan.goals[seat];
  else if (plan.misery) {
    if (!takers.includes(seat)) return against(cards, trick, best, takers.find(taker => !made[taker]) ?? takers[0], hands);
    want = false;
  } else if (plan.piccolo) {
    if (seat === takers[0]) want = !made[seat];
    else if (made[takers[0]]) return against(cards, trick, best, takers[0], hands);
    else ally = best && best.seat !== takers[0];
  } else ally = best && takers.includes(best.seat) === takers.includes(seat);
  if (!best) {
    if (!want) return lowest(cards, trump);
    if (plan.goals || takers.includes(seat)) return highest(cards, trump, 5);
    const side = cards.filter(card => suitOf(card) !== trump);
    if (!side.length) return lowest(cards, trump);
    const top = highest(side, trump, 0);
    return rankOf(top) >= 11 ? top : lowest(side, trump);
  }
  const closing = trick.length === count - 1;
  if (want) {
    if (ally && (closing || rankOf(best.card) >= 9 || suitOf(best.card) === trump)) return lowest(cards, trump);
    const winners = cards.filter(card => beats(card, best.card, trump));
    if (!winners.length) return lowest(cards, trump);
    return closing || suitOf(winners[0]) !== suitOf(trick[0].card) ? lowest(winners, trump) : highest(winners, trump, 13);
  }
  const losers = cards.filter(card => !beats(card, best.card, trump));
  return losers.length ? highest(losers, trump, 8) : closing ? highest(cards, trump, 13) : lowest(cards, trump);
}
// Plays the deal to its end; `card` is the one being tried first.
function finish(start, opening, turn, tricks, plan, card = null) {
  const hands = start.map(hand => [...hand]);
  const made = [...tricks];
  let trick = [...opening];
  while (trick.length || hands[turn].length) {
    card ??= quickCard(hands, trick, turn, plan, made);
    hands[turn].splice(hands[turn].indexOf(card), 1);
    trick.push({seat:turn, card});
    card = null;
    if (trick.length === count) {
      turn = winnerOf(trick, plan.trump).seat;
      made[turn]++;
      trick = [];
    } else turn = (turn + 1) % count;
  }
  return made;
}

// ---- Weighing choices: each is tried in the same possible deals. `value` is in points, `hit` how often it works out.
function average(rows, worlds) {
  for (const row of rows) {
    row.value /= worlds || 1;
    row.hit /= worlds || 1;
  }
  return rows.sort((a, b) => b.value - a.value);
}
function score(view, row, made, contract = view.contract, takers = view.takers) {
  if (view.kind === "rikiki") {
    const points = made.map((tricks, seat) => rikikiPoints(view.bids[seat], tricks, pointRules(view.rules)));
    row.value += points[view.seat] - (sum(points) - points[view.seat]) / 12;
    row.hit += made[view.seat] === view.bids[view.seat];
    return;
  }
  row.value += whistPoints(contract, takers, made, view.rules)[view.seat];
  row.hit += contractMade(contract, takers, made, view.seat) === takers.includes(view.seat);
}
export function weighCards(view, worlds, random) {
  const cards = view.trick.length ? follow(view.hand, suitOf(view.trick[0].card)) : view.hand;
  const rows = [...cards].sort((a, b) => rankOf(a) - rankOf(b)).map(card => ({card, value:0, hit:0}));
  const plan = planFor(view.contract, view.takers, view.trump, view.kind === "rikiki" ? view.bids : null);
  let tried = 0;
  for (let index = 0; index < worlds; index++) {
    const hands = imagine(view, random);
    if (!hands) continue;
    tried++;
    for (const row of rows) score(view, row, finish(hands, view.trick, view.seat, view.made, plan, row.card));
  }
  return average(rows, tried);
}
export function weighAnnouncements(view, worlds, random) {
  const shut = view.rules.hook !== false && view.seat === view.dealer ? view.cards - sum(view.bids) : null;
  const guess = Math.round(strength(view.hand, view.trump, view.cards));
  const rows = [];
  for (let bid = Math.max(0, guess - 2); bid <= Math.min(view.cards, guess + 3); bid++) if (bid !== shut) rows.push({bid, value:0, hit:0});
  let tried = 0;
  for (let index = 0; index < worlds; index++) {
    const hands = imagine(view, random);
    if (!hands) continue;
    tried++;
    const goals = hands.map((hand, seat) => view.bids[seat] ?? Math.round(strength(hand, view.trump, view.cards)));
    for (const row of rows) {
      goals[view.seat] = row.bid;
      const made = finish(hands, [], view.first, view.made, planFor(null, [], view.trump, goals));
      row.value += rikikiPoints(row.bid, made[view.seat], pointRules(view.rules));
      row.hit += made[view.seat] === row.bid;
    }
  }
  return average(rows, tried);
}
// Puts one card aside in every hand but this player's own.
const lighten = (hands, seat, takers) => hands.map((hand, other) => {
  // Some may have put theirs aside already.
  if (other === seat || hand.length < 13) return hand;
  const card = takers.includes(other) ? highest(hand, -1, 0) : lowest(hand, -1);
  return hand.filter(item => item !== card);
});
export function weighDiscards(view, worlds, random) {
  const rows = view.hand.map(card => ({card, value:0, hit:0}));
  const plan = planFor("small", view.takers, -1);
  let tried = 0;
  for (let index = 0; index < worlds; index++) {
    const dealt = imagine(view, random);
    if (!dealt) continue;
    tried++;
    const hands = lighten(dealt, view.seat, view.takers);
    for (const row of rows) score(view, row, finish(hands.map((hand, seat) => seat === view.seat ? hand.filter(card => card !== row.card) : hand), [], view.first, view.made, plan));
  }
  return average(rows, tried);
}
export function weighTrumps(view, worlds, random) {
  const rows = everyone.map(suit => ({suit, value:0, hit:0}));
  let tried = 0;
  for (let index = 0; index < worlds; index++) {
    const hands = imagine(view, random);
    if (!hands) continue;
    tried++;
    for (const row of rows) score(view, row, finish(hands, [], view.takers[0], view.made, planFor("trou", view.takers, row.suit)));
  }
  return average(rows, tried);
}
// Whoever would most likely answer a proposal in this suit.
function helper(view, hands, suit) {
  let most = -1;
  let who = (view.seat + 1) % count;
  for (const seat of everyone) {
    if (seat === view.seat || view.passed[seat] || view.said[seat]) continue;
    const worth = inSuit(hands[seat], suit) * 1.5 + aces(hands[seat]).length * 2 + hands[seat].filter(card => rankOf(card) === 11).length;
    if (worth > most) [who, most] = [seat, worth];
  }
  return who;
}
export function weighBids(view, options, worlds, random) {
  const possible = Array.from({length:worlds}, () => imagine(view, random)).filter(Boolean);
  const high = view.hand.filter(card => rankOf(card) > 8).length;
  // Contracts that differ only by their height share the same imagined deals.
  const runs = new Map();
  const run = (key, takersOf, contract, suit, lead) => {
    if (!runs.has(key)) runs.set(key, possible.map(dealt => {
      const takers = takersOf(dealt);
      let hands = dealt;
      if (contract === "small") {
        const card = highest(dealt[view.seat], -1, 0);
        hands = lighten(dealt, view.seat, takers).map((hand, seat) => seat === view.seat ? hand.filter(item => item !== card) : hand);
      }
      return {takers, made:finish(hands, [], lead, view.made, planFor(contract, takers, suit ?? -1))};
    }));
    return runs.get(key);
  };
  return options.map(option => {
    const {type, suit} = option;
    const row = {...option, value:0, hit:0};
    if (type === "pass") return row;
    const contract = option.id ?? "duo8";
    const mine = suit == null ? 0 : inSuit(view.hand, suit);
    if ((["propose", "hold"].includes(type) || type === "alone" && suit != null) && mine < 5 || suit == null && high > 5) return {...row, value:-20};
    const played = type === "propose" ? run("propose" + suit, hands => [view.seat, helper(view, hands, suit)], contract, suit, view.first)
      : ["accept", "raise", "hold"].includes(type) ? run("pair" + suit, () => [option.with, view.seat], contract, suit, view.first)
      : type === "join" ? run("join", () => [option.with, view.seat], contract, null, view.first)
      : family(contract) === "misery" ? run(contract, () => [view.seat], contract, null, view.first)
      : run(family(contract) + suit, () => [view.seat], contract, suit, leads(contract) ? view.seat : view.first);
    for (const {takers, made} of played) score(view, row, made, contract, takers);
    average([row], played.length);
    // A hand good enough to play alone has to be proposed first.
    if (["propose", "hold"].includes(type)) {
      const alone = run("solo" + suit, () => [view.seat], "solo6", suit, view.first);
      for (const id of ["solo6", "solo7", "solo8"]) {
        const other = {value:0, hit:0};
        for (const {takers, made} of alone) score(view, other, made, id, takers);
        average([other], alone.length);
        if (other.value - margins.alone > row.value) Object.assign(row, {value:other.value - margins.alone, hit:other.hit});
      }
    }
    return row;
  });
}

// ---- The players run by the app. `boldness`: −1 careful, 0 even, 1 daring.
// Alone, they keep a margin; as a pair they dare a little more, or too many deals would be passed.
const margins = {pass:0, propose:-1, hold:-1, accept:-2.5, raise:1, alone:2, join:2};
// The better the others play, the more often they break a misère that looked safe in the quick play above.
const risky = {small:11, large:20, largetrou:20, piccolo:17};
const danger = {easy:.6, normal:.7, hard:1};
export function adviseBid(view, options, worlds, random, level, boldness = 0) {
  return weighBids(view, options, worlds, random)
    .map(row => ({...row, appeal:row.type === "pass" ? 0 : row.value - margins[row.type] - (risky[row.id] ?? 0) * danger[level] + boldness * 1.2}))
    .sort((a, b) => b.appeal - a.appeal)[0];
}
// Does whatever the player whose turn it is has to do. Gives the winner of a trick that has just ended.
export function takeTurn(game, level, random, boldness = 0) {
  const {worlds, slip} = levels[level];
  const view = viewFor(game, game.turn);
  if (game.phase === "trump") {
    chooseTrump(game, weighTrumps(view, worlds * 2, random)[0].suit);
    return null;
  }
  if (game.phase === "bid" && game.kind === "whist") {
    speak(game, adviseBid(view, choices(game), Math.max(30, worlds), random, level, boldness));
    return null;
  }
  if (game.phase === "bid") {
    const rows = weighAnnouncements(view, worlds, random);
    const slipped = random() < slip ? rows[Math.floor(random() * Math.min(3, rows.length))] : null;
    announce(game, (slipped ?? rows.map(row => ({...row, value:row.value + boldness * row.bid * .9})).sort((a, b) => b.value - a.value)[0]).bid);
    return null;
  }
  const cards = playable(game);
  const card = cards.length === 1 ? cards[0] : random() < slip ? cards[Math.floor(random() * cards.length)] : weighCards(view, worlds, random)[0].card;
  return play(game, card);
}
export function putAside(game, seat, level, random) {
  discard(game, seat, weighDiscards(viewFor(game, seat), Math.min(40, levels[level].worlds), random)[0].card);
}
