export const modes = {
  duo: {name: "Duo", suit: "♣"},
  solo: {name: "Solo", suit: "♠"},
  misery: {name: "Misère", suit: "♥"},
  other: {name: "Autres", suit: "♦"},
};

export const contracts = [
  ...[5, 5, 7, 9, 15, 20].map((points, index) => {
    const target = index + 8;
    return {
      id: "duo" + target, mode: "duo", label: "Duo " + target, target, players: 2,
      win: points, loss: points, bonus: 2, penalty: 2, capot: 20,
    };
  }),
  ...[9, 12, 18].map((points, index) => {
    const target = index + 6;
    return {
      id: "solo" + target, mode: "solo", label: "Solo " + target, target, players: 1,
      win: points, loss: points, bonus: 3, penalty: 3, maximum: 8,
    };
  }),
  {id:"small", mode:"misery", label:"Petite misère", target:0, players:1, multiple:true, outcomeOnly:true, win:18, loss:21},
  {id:"solo8small", mode:"misery", label:"Solo 8 sur petite misère", target:8, players:1, outcomeOnly:true, win:18, loss:21},
  {id:"large", mode:"misery", label:"Grande misère", target:0, players:1, multiple:true, outcomeOnly:true, win:36, loss:42},
  {id:"largetrou", mode:"misery", label:"Grande misère sur trou", target:0, players:1, multiple:true, outcomeOnly:true, win:42, loss:48},
  {id:"piccolo", mode:"misery", label:"Piccolo", target:1, players:1, exact:true, win:24, loss:24},
  {id:"trou", mode:"other", label:"Trou", target:9, players:2, win:10, loss:10, bonus:3, penalty:3, capot:30},
  {id:"ab9", mode:"other", label:"Abondance", target:9, players:1, win:30, loss:36},
  {id:"ab10", mode:"other", label:"Abondance 10", target:10, players:1, win:33, loss:39},
  {id:"ab11", mode:"other", label:"Abondance 11", target:11, players:1, win:36, loss:42},
  {id:"smallslam", mode:"other", label:"Petit Solo Chelem", target:12, players:1, win:60, loss:72},
  {id:"slam", mode:"other", label:"Solo Chelem", target:13, players:1, win:90, loss:102},
];

export const byId = Object.fromEntries(contracts.map(contract => [contract.id, contract]));
export const seats = [0, 1, 2, 3];

export function declarationWon(contract, entry, tricks) {
  if (contract.outcomeOnly && typeof entry.won === "boolean") return entry.won;
  return contract.target === 0 || contract.exact ? tricks === contract.target : tricks >= contract.target;
}

// Who sits on each chair for a deal. Players keep their number for the whole game, even after leaving:
// `lineups` says from which deal the chairs changed, and an empty chair holds null.
function chairsAt({players, lineups = []}, roundIndex) {
  return lineups.findLast(lineup => lineup.from <= roundIndex)?.chairs ?? players.map((_, seat) => seat);
}

export function rolesFor(game, roundIndex = 0) {
  const {dealer:openingDealer, type, rounds = []} = game;
  // The deal passes to the left each round. A round keeps its own dealer once an earlier one was removed.
  let known = Math.min(roundIndex, rounds.length - 1);
  while (known >= 0 && rounds[known].dealer == null) known--;
  let chairs = chairsAt(game, Math.max(known, 0));
  const taken = start => {
    let chair = start % chairs.length;
    while (chairs[chair] === null) chair = (chair + 1) % chairs.length;
    return chair;
  };
  let chair = taken(known < 0 ? openingDealer : Math.max(0, chairs.indexOf(rounds[known].dealer)));
  for (let at = Math.max(known, 0) + 1; at <= roundIndex; at++) {
    chairs = chairsAt(game, at);
    chair = taken(chair + 1);
  }
  const seats = chairs.filter(seat => seat !== null);
  const after = seat => seats[(seats.indexOf(seat) + 1) % seats.length];
  const dealer = chairs[chair];
  // Only whist sits a fifth player out; everyone plays every round of rikiki.
  const dead = type !== "rikiki" && seats.length === 5 ? after(dealer) : null;
  return {dealer, dead, first:after(dead ?? dealer), seats, vacant:chairs.includes(null)};
}

// From the next deal on, `joining` ({id, nickname}) takes the chair of `leaving`; without one the chair stays empty.
// Leave out `leaving` to fill the empty chair. The points of whoever leaves stay in the game.
export function changeChair(game, leaving, joining = null) {
  const from = game.rounds.length;
  // The first change also writes down who started: the player list may grow afterwards.
  const lineups = game.lineups ?? [{from:0, chairs:chairsAt(game, 0)}];
  const chairs = [...chairsAt(game, from)];
  const chair = chairs.indexOf(leaving);
  if (chair === -1) return;
  const {dealer} = rolesFor(game, from);
  chairs[chair] = null;
  if (joining) {
    let seat = game.playerIds.indexOf(joining.id);
    if (seat === -1) {
      seat = game.players.length;
      game.players = [...game.players, joining.nickname];
      game.playerIds = [...game.playerIds, joining.id];
      game.rounds = game.rounds.map(round => ({...round, values:[...round.values, 0]}));
    }
    chairs[chair] = seat;
  }
  if (!from) {
    // Nothing played yet: the table simply starts with other players.
    const seats = chairs.filter(seat => seat !== null);
    game.players = seats.map(seat => game.players[seat]);
    game.playerIds = seats.map(seat => game.playerIds[seat]);
    game.dealer = seats.indexOf(dealer);
    delete game.lineups;
    return;
  }
  game.lineups = [...lineups.filter(lineup => lineup.from < from), {from, chairs}];
}

// Everyone passed: nobody scores, but the deal moves on.
export const passedDeal = "pass";
export const passedRound = game => ({contract:passedDeal, entries:[], tricks:null, doubled:false, rules:{}, values:game.players.map(() => 0)});

// Takes a round out without changing who dealt the ones after it.
export function removeRound(game, index) {
  const last = index === game.rounds.length - 1;
  const rounds = game.rounds.map((round, at) => at > index ? {...round, dealer:rolesFor(game, at).dealer} : round);
  rounds.splice(index, 1);
  game.rounds = rounds;
  // Later changes of players move up with their deal; two landing on the same one leave only the latest.
  if (game.lineups) {
    const moved = game.lineups.map(lineup => lineup.from > index ? {...lineup, from:lineup.from - 1} : lineup);
    game.lineups = moved.filter((lineup, at) => lineup.from !== moved[at + 1]?.from);
  }
  if (!game.plan) return;
  // The last rikiki deal is played again; an earlier one leaves the plan with its number of cards.
  if (last) delete game.pending;
  else game.plan = game.plan.filter((_, at) => at !== index);
}

export function calculateRound(game, roundIndex, contract, entries, tricks, doubled, overrides) {
  const {dead, seats:present} = rolesFor(game, roundIndex);
  const active = present.filter(seat => seat !== dead);
  const declarations = entries.map(entry => ({...entry, seat:active.indexOf(entry.seat)}));
  if (declarations.some(entry => entry.seat === -1)) return null;
  const scores = calculate(contract, declarations, tricks, doubled, overrides, game.scoringVersion);
  return game.players.map((_, seat) => active.includes(seat) ? scores[active.indexOf(seat)] : 0);
}

// Keep the first barème available for games started before the update.
const legacyPoints = {
  small:18, solo8small:27, large:36, largetrou:42, trou:16,
  ab9:30, ab10:42, ab11:60, smallslam:120, slam:200,
};
function legacyRules(contract) {
  const {mode, target, id} = contract;
  if (mode === "duo") {
    const base = 8 + (target - 8) * 3;
    return {win:base, loss:base, bonus:3, penalty:3, capot:30};
  }
  if (mode === "solo") {
    const base = 12 + (target - 6) * 3;
    return {win:base, loss:base};
  }
  return {win:legacyPoints[id], loss:legacyPoints[id], bonus:0, penalty:0};
}

export function calculate(contract, entries, tricks, doubled, overrides = {}, version = 2) {
  const previousRules = version === 1 ? legacyRules(contract) : {};
  const {target, win, loss, bonus = 0, penalty = 0, capot, maximum = 13} = {...contract, ...previousRules, ...overrides};
  const scores = seats.map(() => 0);
  const factor = doubled ? 2 : 1;
  if (contract.players === 2) {
    const points = tricks >= target
      ? (tricks === 13 && capot != null ? capot : win + (tricks - target) * bonus)
      : -(loss + (target - tricks) * penalty);
    if (!points) return scores;
    return scores.map((_, index) => points * factor * (entries.some(entry => entry.seat === index) ? 1 : -1));
  }
  if (target === 0 && entries.length === 2) {
    const [first, second] = entries;
    const firstWon = declarationWon(contract, first, first.tricks);
    const secondWon = declarationWon(contract, second, second.tricks);
    const bothWon = firstWon && secondWon;
    const bothLost = !firstWon && !secondWon;
    const winPer = Math.floor(win / 2);
    const lossPer = Math.floor(loss / 2);
    if (bothWon || bothLost) {
      const points = (bothWon ? winPer : -lossPer) * factor;
      if (!points) return scores;
      return scores.map((_, index) => entries.some(entry => entry.seat === index) ? points : -points);
    }
    const winner = firstWon ? first : second;
    const loser = winner === first ? second : first;
    const wonPoints = win - Math.floor(win / 6);
    const lostPoints = version === 1 ? wonPoints + 2 * Math.floor(loss / 6) : loss;
    const difference = lostPoints - wonPoints;
    const defenders = seats.filter(seat => seat !== winner.seat && seat !== loser.seat);
    scores[winner.seat] = wonPoints * factor;
    scores[loser.seat] = -lostPoints * factor;
    scores[defenders[0]] = Math.floor(difference / 2) * factor;
    scores[defenders[1]] = Math.ceil(difference / 2) * factor;
    return scores.map(value => value || 0);
  }
  const won = declarationWon({...contract,target}, entries[0], tricks);
  const scoredTricks = contract.outcomeOnly ? target : tricks;
  const points = won ? win + Math.max(0, Math.min(maximum, scoredTricks) - target) * bonus
    : -(loss + Math.max(0, target - scoredTricks) * penalty);
  const declarer = entries[0].seat;
  scores[declarer] = points * factor;
  const split = Math.floor(Math.abs(points) / 3);
  const remainder = Math.abs(points) % 3;
  for (let offset = 1; offset <= 3; offset++) {
    scores[(declarer + offset) % 4] = (split + Number(offset <= remainder)) * factor * -Math.sign(points);
  }
  return scores.map(value => value || 0);
}

// Rikiki: each player announces a number of tricks, and is paid for hitting it exactly.
export const rikikiDefaults = {success:10, trick:2, miss:2};

// The number of cards dealt in each round, e.g. 1, 2, 3, 2, 1.
export function rikikiPlan(min, max, shape = "updown") {
  const up = Array.from({length:max - min + 1}, (_, index) => min + index);
  const down = [...up].reverse();
  if (shape === "up") return up;
  if (shape === "downup") return [...down, ...up.slice(1)];
  return [...up, ...down.slice(1)];
}

export function rikikiPoints(bid, made, rules = rikikiDefaults) {
  return bid === made ? rules.success + rules.trick * made : -rules.miss * Math.abs(bid - made);
}

// The seats in the order they speak: from the dealer's left round to the dealer.
export function speakingOrder(game, roundIndex) {
  const {first} = rolesFor(game, roundIndex);
  return game.players.map((_, offset) => (first + offset) % game.players.length);
}

const total = (values, skip) => values.reduce((sum, value, seat) => sum + (seat === skip ? 0 : value ?? 0), 0);

// The number closed to the dealer once everyone else has spoken, or null.
export function closedBid(game, roundIndex, bids, cards) {
  const {dealer} = rolesFor(game, roundIndex);
  if (!game.hook || bids.some((bid, seat) => seat !== dealer && bid === null)) return null;
  const left = cards - total(bids, dealer);
  return left >= 0 ? left : null;
}

// Writes one announcement; the dealer speaks again if theirs has just become the closed one.
export function placeBid(game, roundIndex, bids, cards, seat, value) {
  const {dealer} = rolesFor(game, roundIndex);
  const next = bids.map((bid, index) => index === seat ? value : bid);
  if (seat !== dealer && next[dealer] !== null && next[dealer] === closedBid(game, roundIndex, next, cards)) next[dealer] = null;
  return next;
}

// Tricks always add up to the cards dealt, so every number that is no longer a choice is filled in.
// `auto` holds the seats filled that way: they follow when another number is corrected.
export function placeTricks(tricks, auto, cards, seat, value) {
  const next = tricks.map((made, index) => index === seat ? value : made);
  // At a table of two, one player's tricks always decide the other's.
  const free = tricks.length === 2 ? [1 - seat] : next.map((_, index) => index).filter(index => index !== seat && (next[index] === null || auto.includes(index)));
  const left = cards - next.reduce((sum, made, index) => sum + (free.includes(index) ? 0 : made), 0);
  const forced = left === 0 ? 0 : free.length === 1 && left > 0 ? left : null;
  for (const index of free) next[index] = forced;
  return {tricks:next, auto:forced === null ? [] : free};
}
