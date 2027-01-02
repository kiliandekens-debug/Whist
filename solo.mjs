// The screens for playing alone against three players run by the app.
// These games stay on this device: they never reach the notebook, its history or its rankings.
import {byId} from "./score.mjs";
import {levels, deal, suitOf, rankOf, winnerOf, playable, play, closedTo, announce, choices, speak, chooseTrump, discard, contractMade, pointsOf, viewFor,
  randomFrom, weighCards, weighAnnouncements, weighDiscards, weighTrumps, adviseBid, takeTurn, putAside} from "./engine.mjs";

const names = ["Toi", "Annie", "Bob", "Cathy"];
const habits = ["", "prudente", "audacieux", "équilibrée"];
const boldness = [0, -1, 1, 0];
const suitNames = ["trèfle", "carreau", "cœur", "pique"];
const suitShapes = ["club", "diamond", "heart", "spade"];
const suitOrder = [2, 1, 0, 3];
const isRed = suit => suit === 1 || suit === 2;
const rankSigns = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "V", "D", "R", "A"];
const rankNames = ["le 2", "le 3", "le 4", "le 5", "le 6", "le 7", "le 8", "le 9", "le 10", "le valet", "la dame", "le roi", "l’as"];
// How long each step stays on the table, in milliseconds: a bid, a card, a full trick.
const paces = {calm:[2300, 1700, 3200], normal:[1500, 1050, 2100], quick:[800, 600, 1200]};
const paceNames = {calm:"Tranquille", normal:"Normal", quick:"Rapide"};
const levelNames = {easy:"Facile", normal:"Normal", hard:"Fort"};
const climb = most => Array.from({length:most}, (_, index) => index + 1);
const plans = {
  rikiki:{short:climb(7), long:[...climb(8), ...climb(7).reverse()]},
  whist:{short:Array(8).fill(13), long:Array(16).fill(13)},
};
const planNames = {rikiki:{short:"1 à 7 cartes", long:"1 à 8 et retour"}, whist:{short:"8 tours", long:"16 tours"}};
const cardName = card => rankNames[rankOf(card)] + " de " + suitNames[suitOf(card)];
// Shorter than in the barème, to fit on a key.
const shortNames = {solo8small:"Solo 8", largetrou:"Grande misère", smallslam:"Petit chelem", slam:"Chelem"};
const familyOf = id => id.startsWith("solo") ? "solo" : byId[id].mode === "misery" || id === "piccolo" ? "misery" : "abundance";
const contractName = id => shortNames[id] ?? byId[id].label;
const sum = values => values.reduce((total, value) => total + value, 0);
const today = () => {
  const now = new Date();
  return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
};
// Sorted for the eye: colours alternate, high cards first.
const sorted = hand => [...hand].sort((a, b) => [1, 0, 2, 3][suitOf(b)] - [1, 0, 2, 3][suitOf(a)] || b - a);
const chance = hit => {
  const times = Math.round(hit * 10);
  return times <= 0 ? "presque jamais" : times >= 10 ? "presque toujours" : `environ ${times} fois sur 10`;
};

// A deal left half-way; one that does not look right is dealt again from the start.
function readTable({kind, table}) {
  const game = table?.game;
  const four = list => Array.isArray(list) && list.length === 4;
  const held = list => four(list) && list.every(cards => Array.isArray(cards) && cards.every(card => Number.isInteger(card) && card >= 0 && card < 52));
  const fits = game && game.kind === kind && ["bid", "trump", "discard", "play"].includes(game.phase) && [0, 1, 2, 3].includes(game.turn) && [0, 1, 2, 3].includes(game.first) && [0, 1, 2, 3].includes(game.dealer) &&
    held(game.hands) && held(game.start) && held(game.played) && [game.bids, game.said, game.passed, game.partner, game.voids, game.made, game.out].every(four) &&
    [game.log, game.takers, game.trick, game.history].every(Array.isArray) && (!game.contract || byId[game.contract]);
  return fits ? {game, mistake:table.mistake ?? null, pause:["new", "teams"].includes(table.pause) ? table.pause : null, told:table.told === true} : null;
}
// What was kept on the device, or a fresh start if it cannot be read.
export function readSolo(text) {
  const fresh = {pace:"normal", level:"normal", length:"short", match:null, record:{whist:[0, 0], rikiki:[0, 0]}, daily:null};
  try {
    const {pace, level, length, match, record, daily} = JSON.parse(text) ?? {};
    const pair = value => Array.isArray(value) && value.length === 2 && value.every(Number.isInteger) ? value : [0, 0];
    const whole = match && plans[match.kind] && levels[match.level] && Number.isInteger(match.seed) && Number.isInteger(match.dealer) && Array.isArray(match.plan) && match.plan.length &&
      match.plan.every(cards => Number.isInteger(cards) && cards > 0 && cards <= 13) && Array.isArray(match.rounds) && match.rounds.every(round => Array.isArray(round) && round.length === 4 && round.every(Number.isFinite));
    return {
      pace:paces[pace] ? pace : fresh.pace, level:levels[level] ? level : fresh.level, length:length === "long" ? "long" : "short", match:whole ? {...match, rules:match.rules ?? {}, table:readTable(match)} : null,
      record:{whist:pair(record?.whist), rikiki:pair(record?.rikiki)}, daily:Number.isInteger(daily?.date) && Number.isFinite(daily?.points) ? {date:daily.date, points:daily.points} : null,
    };
  } catch { return fresh; }
}

// `ui` holds the drawing helpers of the app, `rulesFor(kind)` the points this notebook is set to.
export function createSolo({app, render, isOpen, rulesFor, ui}) {
  const {shape, icon, gameArt, roundButton, signed, plural} = ui;
  const key = "whist-solo-v1";
  let text = null;
  try { text = localStorage.getItem(key); } catch {}
  const state = readSolo(text);
  const save = () => { try { localStorage.setItem(key, JSON.stringify(state)); } catch {} };
  // The deal under way is kept too, so leaving the table loses nothing.
  const keep = () => {
    state.match.table = {game, mistake, pause, told};
    save();
  };
  let screen = "lobby";
  let kind = "whist";
  let game = null;
  let random = null;
  let tip = null;
  // The announcements laid open on the pad: "abundance", "misery", or none.
  let menu = null;
  // The costliest card the person played in this deal.
  let mistake = null;
  // The trick that has just ended stays on the table for a moment.
  let shown = null;
  let latest = null;
  // What waits for a touch before going on: "new" before the first deal of a game, "teams" once the contract is known.
  let pause = null;
  let told = false;
  let run = 0;
  let hurry = () => {};
  const live = document.createElement("div");
  live.className = "sr-only";
  live.setAttribute("role", "status");
  document.body.append(live);

  const wait = time => new Promise(resolve => {
    const timer = setTimeout(resolve, time);
    hurry = () => { clearTimeout(timer); resolve(); };
  });
  const totals = () => names.map((_, seat) => sum(state.match.rounds.map(round => round[seat])));
  const unfinished = () => !!state.match && !state.match.daily && state.match.rounds.length < state.match.plan.length;
  const atTable = () => screen === "table" && game;
  function draw() {
    if (!isOpen()) return;
    const held = document.activeElement?.closest?.("#app [data-action]");
    const same = held && `[data-action="${held.dataset.action}"]${held.dataset.value === undefined ? "" : `[data-value="${CSS.escape(held.dataset.value)}"]`}`;
    render();
    if (same) app.querySelector(same)?.focus({preventScroll:true, focusVisible:false});
    const said = atTable() ? message() : "";
    if (live.textContent !== said) live.textContent = said;
  }

  // ---- The course of a game
  function start(daily = false) {
    const seed = daily ? today() : Math.floor(Math.random() * 1e9);
    state.match = {kind, daily, level:daily ? "hard" : state.level, seed, dealer:seed % 4, plan:daily ? [8] : plans[kind][state.length], rounds:[], rules:daily ? {} : rulesFor(kind)};
    nextDeal("new");
  }
  // A deal follows from its seed, so coming back to a game starts the same deal again.
  function nextDeal(first = null) {
    const {match} = state;
    match.table = null;
    const at = match.rounds.length;
    kind = match.kind;
    if (at >= match.plan.length) {
      screen = "result";
      save();
      draw();
      return;
    }
    game = deal(kind, match.plan[at], (match.dealer + at) % 4, match.seed + at * 977, match.rules, match.doubled === true);
    random = randomFrom(match.seed + at);
    tip = menu = mistake = shown = latest = null;
    told = false;
    pause = first;
    screen = "table";
    void proceed();
  }
  function resume() {
    const {match} = state;
    if (!match.table) return nextDeal();
    kind = match.kind;
    ({game, mistake, pause, told} = match.table);
    random = randomFrom(match.seed + match.rounds.length + 31 * game.history.length + game.log.length);
    tip = menu = shown = latest = null;
    screen = "table";
    void proceed();
  }
  const mine = () => game.phase === "discard" ? game.out[0] === null : ["bid", "trump", "play"].includes(game.phase) && game.turn === 0;
  // Lets the others act until it is the person's turn, or the deal is over.
  async function proceed() {
    const id = ++run;
    const stopped = () => id !== run || !isOpen();
    const [bidTime, cardTime] = paces[state.pace];
    while (!stopped()) {
      if (kind === "whist" && !told && ["discard", "play"].includes(game.phase)) pause = "teams";
      keep();
      if (pause) return draw();
      if (game.phase === "passed" || game.phase === "end") {
        draw();
        await wait(game.phase === "passed" ? 2 * bidTime : 400);
        if (stopped()) return;
        closeDeal();
        return;
      }
      if (game.phase === "discard") for (const seat of [1, 2, 3]) if (game.out[seat] === null) putAside(game, seat, state.match.level, random);
      draw();
      if (mine()) return;
      await wait(game.phase === "play" ? cardTime : bidTime);
      if (stopped()) return;
      if (takeTurn(game, state.match.level, random, boldness[game.turn]) !== null && await showTrick(stopped)) return;
    }
  }
  async function showTrick(stopped) {
    shown = game.history.at(-1);
    draw();
    await wait(paces[state.pace][2]);
    if (stopped()) return true;
    shown = null;
    return false;
  }
  function closeDeal() {
    const {match} = state;
    match.table = null;
    match.rounds.push(pointsOf(game));
    // Everyone passed: that deal is played again by the next dealer, and counts double.
    if (game.phase === "passed") match.plan = [...match.plan, game.cards];
    match.doubled = game.phase === "passed";
    if (match.daily && state.daily?.date !== match.seed) state.daily = {date:match.seed, points:match.rounds[0][0]};
    if (!match.daily && match.rounds.length === match.plan.length) {
      const sums = totals();
      const [played, won] = state.record[kind];
      state.record[kind] = [played + 1, won + (sums[0] === Math.max(...sums))];
      match.counted = true;
    }
    screen = "deal";
    save();
    draw();
    window.scrollTo(0, 0);
  }
  // The same advice whenever it is asked twice in the same spot.
  const steady = () => randomFrom(state.match.seed + 31 * game.history.length + game.log.length);
  async function playMine(card) {
    if (game.phase !== "play" || game.turn !== 0 || shown || !playable(game).includes(card)) return;
    const rows = weighCards(viewFor(game, 0), 120, steady());
    const row = rows.find(item => item.card === card);
    const loss = rows[0].value - row.value;
    if (loss > 1.5 && loss > (mistake?.loss ?? 0)) mistake = {loss, card, better:rows[0].card, trick:game.history.length + 1, hit:row.hit, could:rows[0].hit};
    tip = null;
    const id = ++run;
    if (play(game, card) !== null && await showTrick(() => id !== run || !isOpen())) return;
    if (id === run) void proceed();
  }
  function advise() {
    const view = viewFor(game, 0);
    if (game.phase === "play") {
      const best = weighCards(view, 120, steady())[0];
      tip = {card:best.card, text:`Joue ${cardName(best.card)}. ${kind === "rikiki" ? "Tu tombes juste" : game.takers.includes(0) ? "Ton contrat passe" : "Le contrat chute"} ${chance(best.hit)}.`};
    } else if (game.phase === "discard") {
      const best = weighDiscards(view, 60, steady())[0];
      tip = {card:best.card, text:`Écarte ${cardName(best.card)}.`};
    } else if (game.phase === "trump") {
      const best = weighTrumps(view, 120, steady())[0];
      tip = {suit:best.suit, text:`Choisis ${suitNames[best.suit]}.`};
    } else if (kind === "rikiki") {
      const best = weighAnnouncements(view, 200, steady())[0];
      tip = {bid:best.bid, text:`Annonce ${best.bid}. Tu tombes juste ${chance(best.hit)}.`};
    } else {
      // Judged the way the others judge their own hands.
      const best = adviseBid(view, choices(game), 120, steady(), state.match.level);
      tip = {choice:best, text:best.type === "pass" ? "Passe : aucun contrat ne vaut le risque." : `${bidName(best)}. ${best.appeal > 4 ? "Ta main s’y prête bien." : "C’est jouable, sans garantie."}`};
      menu = best.type === "alone" && familyOf(best.id) !== "solo" ? familyOf(best.id) : null;
    }
    draw();
  }

  // ---- Words
  const bidName = bid => bid.type === "pass" ? "Passe" : bid.type === "propose" ? "Propose " + suitNames[bid.suit] : bid.type === "hold" ? "Maintiens " + suitNames[bid.suit]
    : bid.type === "accept" ? `Emballe ${names[bid.with]} à ${suitNames[bid.suit]}${bid.id === "duo8" ? "" : ", " + contractName(bid.id)}`
    : bid.type === "raise" ? `Monte à ${contractName(bid.id)}` : bid.type === "join" ? `${contractName(bid.id)} avec ${names[bid.with]}`
    : contractName(bid.id) + (bid.suit == null ? "" : " à " + suitNames[bid.suit]);
  const signOf = value => value == null ? "" : `<span class="${isRed(value) ? "red-card" : ""}"><span class="sr-only"> ${suitNames[value]}</span>${shape(suitShapes[value])}</span>`;
  const people = seats => seats.map(seat => seat ? names[seat] : "toi").sort((a, b) => (a === "toi") - (b === "toi")).join(" et ");
  const waiting = seat => game.turn !== seat ? ["", ""] : seat ? ["", "réfléchit"] : ["is-good", "à toi"];
  const turnNames = ["1er", "2e", "3e", "Dernier"];
  const orderFrom = first => names.map((_, step) => (first + step) % names.length);
  // Who deals, who speaks first and where the person comes in.
  function speaking() {
    const high = pause === "new" ? null : game.high;
    if (high) {
      const named = contractName(high.id) + (high.suit == null ? "" : " à " + suitNames[high.suit]);
      return [capital(people(high.takers)) + (high.takers.length > 1 ? " ensemble" : ""), named];
    }
    const place = orderFrom(game.first).indexOf(0);
    const opener = names[game.first] + " parle en premier";
    return [game.dealer ? names[game.dealer] + " donne." : "Tu donnes.", place === 0 ? "Tu parles en premier." : `${opener}, toi en ${place === 3 ? "dernier" : turnNames[place]}.`];
  }
  function noteOf(seat) {
    if (pause === "new") return ["", ""];
    if (kind === "rikiki") {
      const bid = game.bids[seat];
      if (bid === null) return waiting(seat);
      return game.phase === "bid" ? ["is-set", "annonce " + bid] : [game.made[seat] === bid ? "is-good" : "is-set", `${game.made[seat]} sur ${bid}`];
    }
    if (["bid", "trump", "passed"].includes(game.phase)) {
      const bid = game.log.findLast(item => item.seat === seat);
      if (!bid) return waiting(seat);
      if (bid.type === "pass") return ["", "passe"];
      const partner = game.partner[seat];
      if (partner !== null && !game.trou && bid.type !== "raise") return ["is-good", "avec " + (partner ? names[partner] : "toi")];
      return ["is-set", bid.type === "trou" ? "trou" : bid.type === "with" ? "avec " + (game.trou.taker ? names[game.trou.taker] : "toi") : ["propose", "hold"].includes(bid.type) ? (bid.type === "hold" ? "maintient" : "propose") + signOf(bid.suit)
        : contractName(bid.id) + signOf(bid.suit)];
    }
    return ["", ""];
  }
  const capital = value => value[0].toUpperCase() + value.slice(1);
  function title() {
    const {match} = state;
    const at = match.rounds.length + 1;
    if (kind === "rikiki") {
      const total = sum(game.bids);
      return [match.daily ? "Donne du jour" : `Donne ${at} sur ${match.plan.length}`, `${game.cards} carte${plural(game.cards)}, ${game.phase === "bid" ? (game.dealer ? names[game.dealer] + " donne" : "tu donnes") : `${total} annoncé${plural(total)} en tout`}`];
    }
    if (!game.contract) return [`Tour ${at} sur ${match.plan.length}`, (game.doubled ? "Donne double. " : "") + (game.high && pause !== "new" ? `${contractName(game.high.id)}${game.high.suit == null ? "" : " à " + suitNames[game.high.suit]} : ${people(game.high.takers)}` : "Les annonces")];
    return [contractName(game.contract) + (game.trump < 0 || game.contract === "trou" ? "" : " à " + suitNames[game.trump]), `Tour ${at} sur ${match.plan.length}${game.doubled ? ", donne double" : ""}`];
  }
  // Who plays with whom, and for what: shown until the person is ready.
  function pauseWords() {
    if (pause === "new") return [state.match.daily ? "Donne du jour" : "Nouvelle partie", `${state.match.daily ? "8 cartes." : `Les scores repartent à zéro, pour ${state.match.plan.length} ${kind === "whist" ? "tours" : "donnes"}.`} ${game.dealer ? names[game.dealer] + " donne" : "Tu donnes"}, ${game.first ? names[game.first] + " parle" : "tu parles"} en premier.`];
    const {takers, contract} = game;
    const {target, exact} = byId[contract];
    const others = [1, 2, 3].filter(seat => !takers.includes(seat));
    const mates = takers.filter(seat => seat);
    const inside = takers.includes(0);
    const shared = takers.length > 1 && byId[contract].mode === "misery";
    const name = takers.length === 1 ? inside ? "Tu joues contre les trois autres" : `${names[takers[0]]} joue contre vous trois`
      : shared ? inside ? `Toi et ${people(mates)} jouez la même misère` : `${people(takers)} jouent la même misère`
      : inside ? `Tu joues avec ${people(mates)}` : `${people(takers)} jouent ensemble`;
    const goal = target ? `${exact ? "exactement " : ""}${target} pli${plural(target)} à faire${takers.length > 1 ? " à deux" : ""}` : "aucun pli à faire";
    const facing = inside ? takers.length > 1 ? ` Contre ${people(others)}.` : "" : ` Tu défends avec ${people(others)}.`;
    return [name, `${contractName(contract)}${game.trump < 0 ? "" : (contract === "trou" ? ", atout " : " à ") + suitNames[game.trump]} : ${goal}.${facing}`];
  }
  function message() {
    if (pause) return pauseWords().join(". ");
    if (tip) return tip.text;
    if (game.phase === "passed") return "Tout le monde passe.";
    if (shown) return shown.winner ? names[shown.winner] + " ramasse le pli." : "Le pli est à toi !";
    if (game.phase === "discard") return "Écarte une carte, face cachée.";
    if (game.phase === "end") return "";
    if (game.turn) return names[game.turn] + " réfléchit.";
    return game.phase !== "play" ? "À toi de parler." : game.trick.length === 3 ? "À toi de jouer, en dernier." : game.trick.length ? "À toi de jouer." : "À toi d’entamer.";
  }

  // ---- Drawing
  // Players carry the start of their name: a card sign would read as a suit, and a lone A as an ace.
  const avatar = seat => `<span class="avatar letter tone${seat}" aria-hidden="true">${seat ? names[seat].slice(0, 2) : names[0]}</span>`;
  const allied = seat => game.takers.includes(seat) === game.takers.includes(0);
  const sideOf = seat => kind === "rikiki" ? "" : allied(seat) ? " is-ally" : " is-foe";
  // What the person has to do, in one sentence, each side in its own colour.
  function goal() {
    const {takers} = game;
    const {target, exact, mode} = byId[game.contract];
    const inside = takers.includes(0);
    const named = (seats, side) => `<em class="${side}">${people(seats)}</em>`;
    const mates = [1, 2, 3].filter(allied);
    const what = mode !== "misery" ? `faire ${target} plis` : exact ? "faire exactement un pli" : "";
    if (!inside) {
      const start = `Avec ${named(mates, "is-ally")}, `;
      return start + (what ? `empêche ${named(takers, "is-foe")} de ${what}.` : `fais prendre un pli à ${takers.map(seat => named([seat], "is-foe")).join(" ou à ")}.`);
    }
    const mine = mode !== "misery" ? `fais ${target} plis` : exact ? "prends exactement un pli" : "ne prends aucun pli";
    return mates.length ? `${mode === "misery" ? "Comme" : "Avec"} ${named(mates, "is-ally")}, ${mine}.` : mode === "misery" ? capital(mine) + "." : `${capital(mine)} contre <em class="is-foe">les trois autres</em>.`;
  }
  // The tricks of each side and how many it needs. In a misère, only the tricks of those who play it count.
  function race() {
    const {target, mode} = byId[game.contract];
    const line = (seats, need) => {
      const tricks = sum(seats.map(seat => game.made[seat]));
      const name = seats.length === 1 ? names[seats[0]] : allied(seats[0]) ? "Vous" : "Eux";
      return `<li class="${sideOf(seats[0])}" style="flex:${need ?? 1}"><span>${name} <b>${tricks}</b> ${need ? "sur " + need : "pli" + plural(tricks)}</span>${need ? `<i aria-hidden="true">${Array.from({length:need}, (_, step) => `<u${step < tricks ? ' class="is-on"' : ""}></u>`).join("")}</i>` : ""}</li>`;
    };
    const others = [0, 1, 2, 3].filter(seat => !game.takers.includes(seat));
    const lines = mode === "misery" ? game.takers.map(seat => line([seat])) : [line(game.takers, target), line(others, 14 - target)];
    return `<ol class="solo-race" role="list" aria-label="Plis de chaque camp">${(mode !== "misery" && !allied(game.takers[0]) ? lines.reverse() : lines).join("")}</ol>`;
  }
  const cardFace = (card, extra = "") => `<span class="card ${isRed(suitOf(card)) ? "red-card" : ""} ${extra}"><b>${rankSigns[rankOf(card)]}</b>${shape(suitShapes[suitOf(card)])}${shape(suitShapes[suitOf(card)])}</span>`;
  const topBar = ([name, note], action = "solo-lobby", label = "Quitter la table") => `<div class="field-bar">${roundButton(action, label, "back")}<div class="field-title"><h1>${name}</h1><p class="field-note">${note}</p></div></div>`;
  const adviceButton = (style = "pad-button") => `<button type="button" class="${style}" data-action="solo-tip">Conseil</button>`;
  const keyButton = (action, value, label, {on = false, off = false, span = 2, hint = false, name = ""} = {}) =>
    `<button type="button" style="--span:${span}" data-action="${action}" data-value="${value}"${name ? ` aria-label="${name}"` : ""}${on === null ? "" : ` aria-pressed="${on}"`} class="${hint ? "target" : ""}" ${off ? "disabled" : ""}>${label}</button>`;
  const suitKeys = (action, picked, allowed = suitOrder) => `<div class="keys solo-suits" style="--columns:4" role="group" aria-label="Couleur">${suitOrder.map(value => keyButton(action, value, `<span class="${isRed(value) && picked !== value ? "red-suit" : ""}">${shape(suitShapes[value])}</span>`, {on:picked === value, off:!allowed.includes(value), hint:tip?.suit === value, name:capital(suitNames[value])})).join("")}</div>`;
  const ask = (name, note, button = adviceButton()) => `<div class="ask"><h2 id="solo-pad">${name}<small>${tip ? tip.text : note}</small></h2>${button}</div>`;

  function announcePad() {
    const shut = closedTo(game);
    const total = sum(game.bids);
    const columns = game.cards < 6 ? game.cards + 1 : Math.ceil((game.cards + 1) / 2);
    return ask("Tu annonces ?", shut !== null ? `Tu donnes, donc tu parles en dernier : ${shut} est interdit.` : `${total} annoncé${plural(total)} sur ${game.cards}`) +
      `<div class="keys" style="--columns:${columns}">${Array.from({length:game.cards + 1}, (_, bid) => `<button type="button" data-action="solo-announce" data-value="${bid}" class="${tip?.bid === bid ? "target" : ""}${bid === shut ? " closed" : ""}" aria-label="${bid} pli${plural(bid)}${bid === shut ? ", interdit au donneur" : ""}" ${bid === shut ? "disabled" : ""}>${bid}</button>`).join("")}</div>`;
  }
  // Each key is a whole announcement, said with one touch. Abundances and misères open from a key of their own.
  function auctionPad() {
    const list = choices(game);
    const same = bid => tip?.choice && ["type", "id", "suit", "with"].every(field => bid[field] === tip.choice[field]);
    const label = bid => bid.type === "pass" ? "Passer" : bid.type === "propose" ? "Proposer" + signOf(bid.suit) : bid.type === "hold" ? "Maintenir" + signOf(bid.suit)
      : bid.type === "accept" ? `Emballer ${names[bid.with]}${signOf(bid.suit)}${bid.id === "duo8" ? "" : " " + contractName(bid.id)}`
      : bid.type === "alone" ? contractName(bid.id) + signOf(bid.suit) : bidName(bid).replace("Monte", "Monter");
    const button = (bid, span, text = label(bid), name = "") => keyButton("solo-bid", list.indexOf(bid), text, {on:null, span, hint:same(bid), name});
    // As many keys on a line as fit: four go two by two, the odd one out takes the line.
    const lines = (bids, across = bids.length === 3 ? 3 : 2) => bids.map((bid, index) => button(bid, bids.length % across && index === bids.length - 1 ? 6 : 6 / across)).join("");
    const of = (...types) => list.filter(bid => types.includes(bid.type));
    const group = name => of("alone").filter(bid => familyOf(bid.id) === name);
    const back = '<button type="button" class="pad-button" data-action="solo-menu" data-value="">Retour</button>';
    if (menu === "abundance" && group(menu).length) {
      const bids = group(menu);
      return ask("Quelle abondance ?", "Touche l’atout sur la ligne de ton contrat.", back) + `<div class="solo-grid">${[...new Set(bids.map(bid => bid.id))].map(id => `<span>${id === "ab9" ? "Abondance 9" : contractName(id)}</span>${suitOrder.map(value => {
        const bid = bids.find(item => item.id === id && item.suit === value);
        return bid ? button(bid, 1, signOf(value), `${contractName(id)} à ${suitNames[value]}`) : "<i></i>";
      }).join("")}`).join("")}</div>`;
    }
    if (menu === "misery" && group(menu).length) return ask("Quelle misère ?", "Chacun pour soi, sans atout.", back) + `<div class="contracts">${group(menu).map(bid => button(bid, 6)).join("")}</div>`;
    const offers = of("accept");
    const proposals = of("propose").sort((a, b) => suitOrder.indexOf(a.suit) - suitOrder.indexOf(b.suit));
    const said = game.said[0];
    const holding = of("hold").length;
    const note = game.trou ? "Il faut plus fort qu’un trou." : said?.type === "propose" ? holding ? "Une couleur plus haute est annoncée. Tu maintiens la tienne ?" : game.high ? "Il faut plus fort pour jouer seul." : offers.length ? "Personne ne t’a emballé. Emballe, joue seul, ou passe." : "Personne n’a emballé. Seul, ou passe ?" : said ? "Quelqu’un est passé devant. Tu montes ?"
      : offers.length === 1 ? `${names[offers[0].with]} propose ${suitNames[offers[0].suit]}. Tu emballes ?` : offers.length ? "Tu emballes quelqu’un ?" : proposals.length ? "Propose une couleur, ou passe." : "Il faut plus fort pour prendre la main.";
    const menus = [["abundance", "Abondance…"], ["misery", "Misère…"]].filter(([name]) => group(name).length);
    const foot = 6 / (menus.length + 1);
    return ask("Tu annonces ?", note) + `<div class="contracts">${lines(offers, 2)}${lines(of("raise", "join"), 2)}${lines(of("hold"))}${lines(group("solo"))}${lines(proposals)}
      ${menus.map(([name, text]) => keyButton("solo-menu", name, text, {on:null, span:foot})).join("")}${button(list[0], foot)}</div>`;
  }
  const pausePad = () => {
    const [name, note] = pauseWords();
    return `<h2 id="solo-pad">${name}</h2><p>${note}</p><button type="button" class="btn primary wide" data-action="solo-go">${pause === "new" ? "Distribuer" : "Jouer"}</button>`;
  };
  const trumpPad = () => ask("Trou ! Quel atout ?", `${names[game.trou.taker]} a les as. À deux, il vous faut 9 plis.`) + suitKeys("solo-trump", null);

  function tableView() {
    const trick = shown ? shown.trick : game.trick;
    const best = trick.length ? winnerOf(trick, game.trump) : null;
    const yours = mine() && !shown && !pause;
    const pad = pause || yours && ["bid", "trump"].includes(game.phase);
    const talking = ["bid", "trump", "passed"].includes(game.phase);
    const allowed = yours && game.phase === "play" ? playable(game) : game.hands[0];
    const arrived = trick.at(-1) ?? null;
    const fresh = arrived !== latest;
    latest = arrived;
    const hand = sorted(game.hands[0]);
    const half = Math.ceil(hand.length / 2);
    const rows = hand.length > 7 ? [hand.slice(0, half), hand.slice(half)] : [hand];
    const sums = totals();
    const top = Math.max(...sums);
    const turning = seat => !shown && !pause && ["bid", "trump", "play"].includes(game.phase) && game.turn === seat ? " is-turn" : "";
    const order = talking ? orderFrom(game.first) : [];
    const face = seat => `<span class="solo-face${turning(seat)}">${avatar(seat)}${game.dealer === seat ? "<em>donne</em>" : ""}</span>`;
    // Everyone keeps a place, with the card they played in front of them.
    const place = seat => {
      const item = trick.find(one => one.seat === seat);
      const [style, note] = noteOf(seat);
      const spot = pause ? "" : item ? cardFace(item.card, item === arrived && fresh ? "is-new" : "") : `<span class="card-slot${turning(seat)}"></span>`;
      const lead = best?.seat === seat && trick.length > 1;
      return `<div class="seat seat${seat}${sideOf(seat)}"><strong class="${turning(seat)}">${names[seat]}</strong>${note ? `<small class="${style}">${note}</small>` : ""}<div class="seat-card">${spot}${lead ? `<span class="seat-lead">${shown ? "gagne" : "en tête"}</span>` : ""}</div></div>`;
    };
    const speaker = (seat, step) => {
      const [style, note] = noteOf(seat);
      return `<li class="${turning(seat)}"><b>${turnNames[step]}</b>${face(seat)}<strong>${names[seat]}</strong><small class="${style}">${note}</small></li>`;
    };
    const trump = pause === "new" ? "" : game.turned !== null ? `<p class="solo-trump">Atout ${rankSigns[rankOf(game.turned)]}${signOf(game.trump)}</p>` : game.contract && game.trump >= 0 ? `<p class="solo-trump">Atout${signOf(game.trump)}</p>` : "";
    const playing = kind === "whist" && !talking && !pause;
    return `<section class="screen play solo-table" data-kind="${kind}">${talking ? gameArt(kind) : ""}
      <div class="wrap${playing ? " solo-goal" : ""}">${topBar(playing ? [goal(), game.doubled ? "Donne double" : ""] : title())}
        ${state.match.daily || !talking && !pause ? "" : `<ol class="solo-scores" role="list" aria-label="Scores">${sums.map((points, seat) => `<li class="${state.match.rounds.length && points === top ? "is-first" : ""}"><span>${names[seat]}</span><b>${signed(points)}</b></li>`).join("")}</ol>`}${playing ? race() : ""}</div>
      <div class="solo-felt${talking ? " is-talking" : ""}">${talking ? `<p class="solo-speaking">${speaking().map(line => `<span>${line}</span>`).join(" ")}</p>
        <ol class="solo-order" role="list" aria-label="Ordre de parole">${order.map(speaker).join("")}</ol>${trump}</div>` : `${trump}${names.map((_, seat) => place(seat)).join("")}</div>`}
      <div class="wrap solo-hand">
        ${pad ? "" : `<div class="solo-line">${talking ? avatar(0) : ""}<p>${message()}</p>${yours ? adviceButton("btn small on-field") : ""}</div>`}
        ${(pause === "new" ? [] : rows).map(row => `<div class="hand-row">${row.map(card => `<button type="button" data-action="solo-card" data-value="${card}" aria-label="${capital(cardName(card))}" class="${allowed.includes(card) ? "" : "is-shut"}${tip?.card === card ? " is-tip" : ""}" ${pad ? 'tabindex="-1"' : ""}>${cardFace(card)}</button>`).join("")}</div>`).join("")}</div>
      ${pad ? `<section class="pad${pause ? " solo-pause" : ""}" aria-labelledby="solo-pad">${pause ? pausePad() : game.phase === "trump" ? trumpPad() : kind === "rikiki" ? announcePad() : auctionPad()}</section>` : ""}
    </section>`;
  }
  const small = card => `<i class="${isRed(suitOf(card)) ? "red-card" : ""}"><span aria-hidden="true">${rankSigns[rankOf(card)]}</span>${shape(suitShapes[suitOf(card)])}<span class="sr-only">${cardName(card)}, </span></i>`;
  function dealView() {
    const {match} = state;
    const points = match.rounds.at(-1);
    const passed = game.phase === "passed";
    const made = !passed && kind === "whist" && contractMade(game.contract, game.takers, game.made);
    const feminine = ["misery", "other"].includes(byId[game.contract]?.mode) && /misère|^Abondance/.test(byId[game.contract].label) && game.contract !== "solo8small" ? "e" : "";
    const off = passed || kind === "whist" ? 0 : Math.abs(game.bids[0] - game.made[0]);
    const name = passed ? "Tout le monde passe" : kind === "rikiki" ? (off ? "Raté de " + off : "Tombé juste !") : `${contractName(game.contract)} ${made ? "réussi" : "chuté"}${feminine}`;
    const review = passed ? "" : mistake ? `<section class="solo-box"><h2>Le tournant, au pli ${mistake.trick}</h2><p>Tu as joué ${cardName(mistake.card)}. Avec ${cardName(mistake.better)}, ${kind === "rikiki" ? "tu tombais juste" : "ton camp y arrivait"} ${chance(mistake.could)}, contre ${chance(mistake.hit)}. L’app ne compte que ce que tu pouvais savoir à ce moment-là.</p></section>`
      : `<section class="solo-box"><h2>Rien à redire</h2><p>L’app n’a pas trouvé de carte nettement meilleure que les tiennes. Le reste, c’est la chance.</p></section>`;
    const order = [0, 1, 2, 3].sort((a, b) => points[b] - points[a]);
    const noteFor = seat => passed ? "" : kind === "rikiki" ? `${game.made[seat]} pli${plural(game.made[seat])}, annoncé ${game.bids[seat]}` : `${game.made[seat]} pli${plural(game.made[seat])}${game.takers.includes(seat) ? ", au contrat" : ""}`;
    return `<section class="screen play solo-page" data-kind="${kind}">${gameArt(kind)}<div class="wrap narrow">${topBar([name, passed ? "On redonne, et la donne suivante compte double." : "La donne, cartes ouvertes"])}${review}
      <ol class="solo-hands" role="list">${order.map(seat => `<li><div>${avatar(seat)}<strong>${names[seat]}<small>${noteFor(seat)}</small></strong><b>${signed(points[seat])}</b></div><p>${sorted(game.start[seat]).map(small).join("")}</p></li>`).join("")}</ol></div>
      <div class="solo-foot"><div class="wrap narrow">${passed || match.counted ? "" : '<button class="btn on-field" data-action="solo-again">Rejouer la donne</button>'}<button class="btn primary" data-action="solo-next">${match.rounds.length < match.plan.length ? "Donne suivante" : "Résultat"}</button></div></div></section>`;
  }
  function resultView() {
    const {match} = state;
    const sums = totals();
    const order = [0, 1, 2, 3].sort((a, b) => sums[b] - sums[a]);
    const winners = order.filter(seat => sums[seat] === sums[order[0]]);
    const name = winners[0] && !winners.includes(0) ? winners.map(seat => names[seat]).join(" et ") + (winners.length > 1 ? " gagnent" : " gagne") : winners.length > 1 ? "Égalité en tête !" : "Tu gagnes !";
    return `<section class="screen play solo-page" data-kind="${kind}">${gameArt(kind)}<div class="wrap narrow"><div class="field-bar">${roundButton("solo-lobby", "Retour : Contre l’app", "back")}</div><h1 class="solo-result">${name}</h1>
      <p class="field-note">${match.daily ? "Donne du jour, la même pour tout le monde." : `Niveau ${levelNames[match.level].toLowerCase()}. Cette partie ne compte pas dans les classements.`}</p>
      <ol class="solo-hands" role="list">${order.map(seat => `<li><div>${avatar(seat)}<strong>${names[seat]}</strong><b>${signed(sums[seat])}</b></div></li>`).join("")}</ol></div>
      <div class="solo-foot"><div class="wrap narrow"><button class="btn on-field" data-action="home">Accueil</button><button class="btn primary" data-action="${match.daily ? "solo-daily" : "solo-start"}">${match.daily ? "Réessayer" : "Revanche"}</button></div></div></section>`;
  }
  const segmented = (label, action, options, current) => `<div><p class="legend" id="${action}">${label}</p><div class="segmented" role="group" aria-labelledby="${action}">${Object.entries(options).map(([value, name]) => `<button type="button" data-action="${action}" data-value="${value}" aria-pressed="${value === current}">${name}</button>`).join("")}</div></div>`;
  const houseRules = {
    rikiki:["Trois adversaires, quatre joueurs en tout. La carte retournée donne l’atout.", "Les points et la contrainte du donneur sont ceux de ta dernière partie de Rikiki.", "Touche la table pour faire jouer les autres plus vite."],
    whist:["On propose d’abord une couleur. Un autre peut emballer : vous jouez ensemble. Si personne n’emballe, on part en solo dans cette couleur, ou on passe.",
      "Une couleur plus haute est annoncée ? On peut maintenir la sienne. L’autre passe, emballe, ou part en solo dans la sienne.",
      "Tout le monde passe : on redonne, et la donne suivante compte double. Elle reste à ×2 si tout le monde passe encore.",
      "Une misère ou une abondance s’annonce directement. Qui est dépassé peut monter ou passer.",
      "Trois as dans une main : c’est un trou, annoncé d’office. Le joueur qui a le dernier as est son partenaire et choisit l’atout. Il faut 9 plis.",
      "Petite misère : chacun écarte une carte. Grande misère : 13 cartes, sans étaler son jeu. Deux joueurs peuvent jouer la même misère.",
      "Abondance et chelem : le déclarant choisit l’atout et entame. Pour le reste, c’est le joueur après le donneur.",
      "Les points suivent ton barème. Le piccolo se joue s’il y est activé.", "Touche la table pour faire jouer les autres plus vite."],
  };
  function lobbyView() {
    const [played, won] = state.record[kind];
    const going = unfinished() && state.match.kind === kind;
    const done = state.daily?.date === today() ? state.daily.points : null;
    return `<section class="screen setup-page field solo-lobby" data-kind="${kind}">${gameArt(kind)}<div class="wrap narrow">
        <div class="field-bar">${roundButton("home", "Retour : Accueil", "back")}</div>
        <div><h1>Contre l’app</h1><p class="field-note">${played ? `${won} victoire${plural(won)} sur ${played} partie${plural(played)} de ${ui.gameNames[kind]}.` : "Seul, sans connexion, et sans toucher aux classements."}</p></div>
        <div class="segmented" role="group" aria-label="Jeu">${["whist", "rikiki"].map(value => `<button type="button" data-action="solo-kind" data-value="${value}" aria-pressed="${kind === value}">${ui.gameShape(value)}${ui.gameNames[value]}</button>`).join("")}</div>
        <ul class="solo-rivals" role="list">${[1, 2, 3].map(seat => `<li>${avatar(seat)}<strong>${names[seat]}</strong><small>${habits[seat]}</small></li>`).join("")}</ul>
        ${segmented("Niveau", "solo-level", levelNames, state.level)}${segmented("Longueur", "solo-length", planNames[kind], state.length)}${segmented("Rythme", "solo-pace", paceNames, state.pace)}
        <details class="solo-rules"><summary>Les règles de l’app${icon("down")}</summary><ul>${houseRules[kind].map(rule => `<li>${rule}</li>`).join("")}</ul></details></div>
      <div class="setup-foot"><div class="wrap narrow">
        ${kind === "rikiki" ? `<button type="button" class="option" data-action="solo-daily"><span>Donne du jour, 8 cartes</span><small>${done === null ? "La même pour tous" : "Premier essai : " + signed(done)}</small></button>` : ""}
        ${going ? `<div class="field-actions"><button type="button" class="btn primary" data-action="solo-resume">Continuer</button><button type="button" class="btn on-field" data-action="solo-start">Nouvelle partie</button></div>` : '<button type="button" class="btn primary wide" data-action="solo-start">C’est parti</button>'}
      </div></div></section>`;
  }

  // A touch on the table hurries the others along.
  app.addEventListener("click", event => {
    if (isOpen() && event.target.closest(".solo-felt")) hurry();
  });
  const acting = phase => atTable() && game.phase === phase && mine() && !shown && !pause;
  function said() {
    tip = menu = null;
    void proceed();
  }
  return {
    get kind() { return kind; },
    view:() => ({lobby:lobbyView, table:tableView, deal:dealView, result:resultView})[screen](),
    enter(value) {
      run++;
      if (value) kind = value;
      else if (unfinished()) kind = state.match.kind;
      screen = "lobby";
    },
    actions:{
      "solo-lobby"() { run++; screen = "lobby"; draw(); window.scrollTo(0, 0); },
      "solo-kind"(value) { kind = value; draw(); },
      "solo-level"(value) { state.level = value; save(); draw(); },
      "solo-length"(value) { state.length = value; save(); draw(); },
      "solo-pace"(value) { state.pace = value; save(); draw(); },
      "solo-go"() {
        if (!atTable() || !pause) return;
        told ||= pause === "teams";
        pause = null;
        void proceed();
      },
      "solo-start"() { start(); },
      "solo-daily"() { kind = "rikiki"; start(true); },
      "solo-resume"() { if (unfinished()) resume(); },
      "solo-next"() { if (screen === "deal") nextDeal(); },
      "solo-again"() {
        if (screen !== "deal" || state.match.counted) return;
        state.match.rounds.pop();
        state.match.doubled = game.doubled;
        nextDeal();
      },
      "solo-tip"() { if (["bid", "trump", "play", "discard"].some(acting)) advise(); },
      "solo-announce"(value) { if (acting("bid")) { announce(game, Number(value)); said(); } },
      "solo-bid"(value) { if (acting("bid")) { speak(game, choices(game)[Number(value)]); said(); } },
      "solo-menu"(value) { menu = value || null; draw(); },
      "solo-trump"(value) { if (acting("trump")) { chooseTrump(game, Number(value)); said(); } },
      "solo-card"(value) {
        if (acting("discard")) {
          discard(game, 0, Number(value));
          said();
        } else if (acting("play")) void playMine(Number(value));
      },
    },
  };
}
