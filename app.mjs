import {createCloudStore, canonical} from "./cloud.mjs";
import {modes, contracts, byId, rolesFor, calculateRound, declarationWon, passedDeal, passedRound, removeRound, rikikiPlan, rikikiPoints, changeChair} from "./score.mjs";
import {playerKey, findPlayer, matchingPlayers, migratePlayers, registerPlayer, renamePlayer, playerStatistics, overallStatistics, playerSummary} from "./players.mjs";

const app = document.querySelector("#app");
const dialog = document.querySelector("#dialog");
const toast = document.querySelector("#toast");
const storageKey = document.body.dataset.storageKey || "carnet-whist-v1";
const defaults = {active:null, history:[], groups:[], last:null, overrides:{}, piccolo:false, roster:[], lastPlayerIds:null, lastType:null, rikikiSettings:null};
// A follow link shows one notebook read-only: nothing is read from or written to this device.
const viewer = document.body.dataset.viewer === "true";
const watched = state => ({active:state?.active ?? null, history:state?.last ? [state.last] : []});
let saved = {};
if (!viewer) try {
  saved = JSON.parse(localStorage.getItem(storageKey) || "{}") ?? {};
} catch {}
const {_supabase: syncMeta, ...savedGame} = saved;
let data = normalize(viewer ? watched(window.whistViewer?.state) : savedGame);
function normalize(snapshot) {
  const state = {...defaults, ...snapshot};
  if (state.active && !state.active.scoringVersion) {
    state.active = {...state.active, scoringVersion:1, overrides:state.overrides, piccolo:false};
  }
  const gameIds = new Set(state.history.map(game => game.id).filter(Boolean));
  state.history = state.history.map(game => {
    // Games archived before the barème update must keep the scoring they were played with.
    if (!game.scoringVersion) game = {...game, scoringVersion:1, overrides:game.overrides ?? {}, piccolo:false};
    else if (!game.overrides) game = {...game, overrides:{}};
    if (game.id) return game;
    const base = "partie-" + game.finished;
    let id = base;
    for (let suffix = 2; gameIds.has(id); suffix++) id = base + "-" + suffix;
    gameIds.add(id);
    return {...game,id};
  });
  return migratePlayers(state);
}
const pagePaths = {
  home:"/accueil", setup:"/nouvelle-partie", table:"/nouvelle-partie/table", rikiki:"/nouvelle-partie/rikiki", board:"/partie", help:"/regles",
  history:"/historique", rules:"/bareme", groups:"/groupes", settings:"/reglages", players:"/joueurs", statistics:"/classements",
};
const pagesByPath = new Map(Object.entries(pagePaths).map(([screen,path]) => [path,screen]));
let page = "home";
let draft = null;
let score = null;
let swap = null;
let viewedGame = null;
let viewedPlayerId = null;
let playerToDelete = null;
let statsContract = "all";
let statsOrder = "wins";
let overallOrder = "wins";
let chart = null;
let chartOpen = null;
let historyType = "all";
let historyPlayer = "";
let rulesTab = "duo";
let groupToRename = null;
let rikiki = null;
let fromRules = "settings";
let fromHelp = "settings";
let toastTimer;
let restoreFocus;
const gameNames = {whist:"Whist", rikiki:"Rikiki"};
const kindOf = game => game?.type === "rikiki" ? "rikiki" : "whist";
const suits = ["♠", "♥", "♣", "♦", "★", "●", "▲", "■"];
const icons = {
  plus:'<path d="M12 5v14M5 12h14"/>',
  back:'<path d="m14 6-6 6 6 6"/>',
  users:'<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m1-16a3 3 0 0 1 0 6m4 10v-2a5 5 0 0 0-3-4"/>',
  dealer:'<rect x="5" y="7" width="12" height="14" rx="2"/><path d="M8 4h10a2 2 0 0 1 2 2v11M11 11l2 3-2 3-2-3Z"/>',
  pause:'<path d="M9 5v14M15 5v14"/>',
  out:'<path d="M10 4H5v16h5M10 12h10m-4-4 4 4-4 4"/>',
  first:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  swap:'<path d="M4 8h15m-4-4 4 4-4 4m5 4H5m4-4-4 4 4 4"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  share:'<path d="M12 15V4m-4 4 4-4 4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  download:'<path d="M12 4v11m-4-4 4 4 4-4M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
  next:'<path d="m9 5 7 7-7 7"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  more:'<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/>',
  tune:'<path d="M4 7h9m6 0h1M4 17h1m6 0h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  search:'<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + '</svg>';
// Filled card suits and signs, drawn so that no phone turns them into emoji.
const shapes = {
  spade:'<path d="M12 2C9 6.5 3 9.5 3 14.2A4.6 4.6 0 0 0 11 17.3C10.8 19.4 10 21 8.5 22h7C14 21 13.200 19.400 13 17.300A4.600 4.600 0 0 0 21 14.200C21 9.5 15 6.5 12 2Z"/>',
  heart:'<path d="M12 21C5 15.5 2.5 12 2.5 8.300A5 5 0 0 1 12 6.300 5 5 0 0 1 21.5 8.300C21.5 12 19 15.5 12 21Z"/>',
  club:'<path d="M12 2.5a4.600 4.600 0 0 0-4 6.900 4.600 4.600 0 1 0 3 7.600c-.2 2-1 4-2.5 5h7c-1.5-1-2.300-3-2.5-5a4.600 4.600 0 1 0 3-7.600 4.600 4.600 0 0 0-4-6.900Z"/>',
  diamond:'<path d="M12 2 20 12 12 22 4 12Z"/>',
  star:'<path d="m12 1.800 3.100 6.5 7.100.9-5.200 4.900 1.300 7.100-6.300-3.5-6.300 3.5L7 14.100 1.800 9.200l7.100-.9Z"/>',
  circle:'<circle cx="12" cy="12" r="8"/>',
  triangle:'<path d="M12 3 22 20.5H2Z"/>',
  square:'<rect x="4.5" y="4.5" width="15" height="15" rx="1.5"/>',
};
function shape(name, className = "") {
  return `<svg class="shape ${className}" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">${shapes[name]}</svg>`;
}
const gameShape = kind => shape(kind === "rikiki" ? "star" : "spade");
const gameArt = kind => shape(kind === "rikiki" ? "star" : "spade", "art");
const roundButton = (action, label, name) => `<button type="button" class="round" data-action="${action}" aria-label="${label}">${icon(name)}</button>`;
const initial = player => `<span class="avatar initial" aria-hidden="true">${escape([...player.nickname][0].toLocaleUpperCase("fr-BE"))}</span>`;
const escape = value => String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const avatar = index => `<span class="avatar tone${index % 8}" aria-hidden="true">${shape(Object.keys(shapes)[index % 8])}</span>`;
const back = (action, label = "Accueil") => roundButton(action, "Retour : " + label, "back");
const head = (title, desc = "") => `<div class="page-head"><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ""}</div>`;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const signed = value => value > 0 ? "+" + value : value < 0 ? "−" + Math.abs(value) : "0";
const color = value => value > 0 ? "pos" : value < 0 ? "neg" : "";
const totals = game => game.rounds.reduce((values, round) => values.map((value, index) => value + round.values[index]), game.players.map(() => 0));
const ranksFor = scores => scores.map(points => 1 + scores.filter(other => other > points).length);
const ordinal = rank => `${rank}<sup>${rank === 1 ? "er" : "e"}</sup>`;
// The seats from first to last; players level on points keep their order at the table.
const standing = sums => sums.map((_, seat) => seat).sort((a, b) => sums[b] - sums[a] || a - b);
const plural = n => n > 1 ? "s" : "";
const formatDate = value => new Intl.DateTimeFormat("fr-BE", {dateStyle:"medium", timeStyle:"short"}).format(new Date(value));
const empty = (name, title, copy) => `<div class="empty">${shape(name)}<strong>${title}</strong><p>${copy}</p></div>`;

// `action` adds a button to the message, e.g. to undo what was just done.
function tell(message, action = null) {
  toast.textContent = message;
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "toast-action";
    button.textContent = action.label;
    button.addEventListener("click", () => {
      toast.textContent = "";
      action.run();
    });
    toast.append(button);
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {toast.textContent = "";}, action ? 8000 : 3200);
}
const storageStatus = document.querySelector("#cloud-status");
const storageAction = document.querySelector("#cloud-action");
let storageMode;
let replaced = false;
const cloud = document.body.dataset.storage === "supabase" ? createCloudStore({
  authorize:window.whistAuth?.getAccessToken,
  onSessionLost:window.whistAuth?.sessionLost,
  read:() => data,
  write(snapshot, meta) {
    if (snapshot !== data) {
      // Keep the same objects when nothing changed: an open score window writes into them.
      const next = normalize(snapshot);
      if (canonical(next) !== canonical(data)) {
        data = next;
        replaced = true;
      }
    }
    persist({...data,_supabase:meta});
  },
  report(message, action) {
    storageStatus.textContent = message;
    storageMode = action;
    storageAction.hidden = !action;
    storageAction.textContent = action === "resolve" ? "Voir les options" : "Réessayer";
  },
  hasLocal:state => !!(state.active || state.last || state.piccolo || state.history.length ||
    state.groups.length || state.roster.length || Object.keys(state.overrides).length),
  revision:syncMeta?.revision ?? null,
  dirty:syncMeta?.dirty === true,
}) : null;

function persist(snapshot) {
  try { localStorage.setItem(storageKey, JSON.stringify(snapshot)); }
  catch { tell("Le navigateur ne peut pas sauvegarder cette partie."); }
}
function save() {
  if (viewer) return;
  if (cloud) cloud.save();
  else persist(data);
}
function go(next, replace = false) {
  page = next;
  const path = next === "archive" ? "/historique/" + encodeURIComponent(viewedGame.id)
    : next === "profile" ? "/joueurs/" + encodeURIComponent(viewedPlayerId) : pagePaths[next];
  const samePath = window.location.pathname === path;
  if (!samePath || window.location.hash || next === "table") {
    const method = replace || samePath ? "replaceState" : "pushState";
    window.history[method](next === "table" ? {draft} : null, "", path + (replace ? window.location.search : ""));
  }
  render();
  window.scrollTo(0, 0);
  if (!reducedMotion.matches) app.firstElementChild?.animate?.([
    {opacity:.55,transform:"translateY(7px)"}, {opacity:1,transform:"translateY(0)"},
  ], {duration:200,easing:"ease-out"});
  const heading = app.querySelector("h1");
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({preventScroll:true, focusVisible:false});
  }
}
function openPath() {
  const path = window.location.pathname.replace(/\/+$/, "");
  let next = pagesByPath.get(path) ?? "home";
  const detail = /^\/(historique|joueurs)\/([^/]+)$/.exec(path);
  if (detail) {
    let id;
    try { id = decodeURIComponent(detail[2]); } catch {}
    if (detail[1] === "historique") {
      viewedGame = data.history.find(game => game.id === id);
      next = viewedGame ? "archive" : "history";
    } else {
      viewedPlayerId = data.roster.find(player => player.id === id)?.id;
      next = viewedPlayerId ? "profile" : "players";
    }
  }
  if (next === "board" && !data.active) next = "home";
  if (next === "table") {
    const placed = window.history.state?.draft;
    if (placed && validNames(placed.players)) draft = placed;
    if (!validNames(draft?.players)) next = "setup";
  }
  if (next === "rikiki" && !(draft?.type === "rikiki" && validNames(draft.players, "rikiki"))) next = "setup";
  if (next === "setup" && !draft) draft = makeDraft();
  go(next,true);
}
function render() {
  const screens = {watch:watchView, help:helpPage, rikiki:rikikiOptions, home, setup, table, board, history, archive, rules, groups, settings:settingsPage, players:playersPage, profile:playerProfile, statistics:statisticsPage};
  try {
    app.innerHTML = screens[page]();
  } catch (error) {
    // Never leave a blank page: the notebook is safe and can still be exported.
    console.error(error);
    app.innerHTML = `<section class="screen"><div class="wrap narrow section">${head("Oups, cet écran a planté", "Ton carnet n’est pas perdu. Recharge l’application ; si ça recommence, exporte une sauvegarde.")}
      <div class="stack-actions"><button class="btn secondary" data-action="export-data">Exporter le carnet</button><button class="btn primary" data-action="reload">Recharger</button></div></div></section>`;
  }
  // Screens that belong to one game take its colours and its name.
  document.body.dataset.game = ["board", "watch"].includes(page) ? kindOf(data.active ?? data.history[0]) : page === "archive" ? kindOf(viewedGame)
    : ["setup", "table", "rikiki"].includes(page) ? kindOf(draft) : page === "statistics" && statsContract === "rikiki" ? "rikiki" : "whist";
  document.body.dataset.page = page;
  void syncWakeLock();
  document.querySelectorAll("[data-nav]").forEach(button => {
    if (button.dataset.nav.split(" ").includes(page)) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}
// Keep the screen on while a game is on the table.
let wakeLock = null;
let wakeLockPending = false;
async function syncWakeLock() {
  if (!navigator.wakeLock || wakeLockPending) return;
  const wanted = !document.hidden && !!data.active && ["board", "watch"].includes(page);
  if (wanted && !wakeLock) {
    wakeLockPending = true;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } catch {}
    wakeLockPending = false;
  } else if (!wanted && wakeLock) {
    const lock = wakeLock;
    wakeLock = null;
    lock.release().catch(() => {});
  }
}
document.addEventListener("visibilitychange", () => {void syncWakeLock();});
function home() {
  const game = data.active;
  // The game being played, or the one played last, takes the first and largest field.
  const lead = game ? kindOf(game) : data.lastType === "rikiki" ? "rikiki" : "whist";
  const other = lead === "whist" ? "rikiki" : "whist";
  const sums = game ? totals(game) : [];
  const ranks = ranksFor(sums);
  const round = game ? game.rounds.length + 1 : 0;
  const note = !game ? "Carnet de score"
    : lead === "whist" ? `Whist, tour ${round} en cours`
    : round > game.plan.length ? "Rikiki, toutes les donnes sont jouées" : `Rikiki, donne ${round} sur ${game.plan.length}`;
  return `<div class="screen home-screen">
    <header class="field home-lead" data-kind="${lead}">${gameArt(lead)}<div class="wrap">
      <div class="field-bar"><span class="field-note">${note}</span>${roundButton("settings", "Réglages et barème", "tune")}</div>
      <h1>${game ? "On reprend la partie&nbsp;?" : "On se fait une partie&nbsp;?"}</h1>
      ${game ? `<ul class="home-scores" role="list" aria-label="Scores de la partie">${game.players.map((name, seat) => `<li><span title="${escape(name)}">${escape(name)}</span><strong class="${game.rounds.length && ranks[seat] === 1 ? "is-first" : ""}">${signed(sums[seat])}</strong></li>`).join("")}</ul>
        <div class="field-actions"><button class="btn primary" data-action="resume">Reprendre ${icon("next")}</button><button class="btn on-field" data-action="new" data-value="${lead}">Nouvelle</button></div>`
      : `<div class="field-actions"><button class="btn primary" data-action="new" data-value="${lead}">Jouer au ${gameNames[lead]} ${icon("next")}</button></div>`}
    </div></header>
    <section class="field home-other" data-kind="${other}" aria-labelledby="home-other-title">${gameArt(other)}<div class="wrap">
      <div><h2 id="home-other-title">${gameNames[other]}</h2><p class="field-note">${other === "rikiki" ? "De 2 à 8 joueurs" : "À 4 ou 5 joueurs"}</p></div>
      <button class="btn primary" data-action="new" data-value="${other}" aria-label="Jouer au ${gameNames[other]}">Jouer</button>
    </div></section>
    ${homeCards()}
  </div>`;
}
// What happened last and who leads overall, so the home screen says something between games.
function homeCards() {
  const game = data.history[0];
  if (!game) return `<section class="wrap section">${empty("club", "Ton carnet est vide", "Lance une partie : ses scores et le classement apparaîtront ici.")}</section>`;
  const sums = totals(game);
  const ranks = ranksFor(sums);
  const rows = sums.map((points, seat) => ({points, seat})).sort((a, b) => b.points - a.points);
  const line = (rank, name, note, points) => `<li><span class="rank">${rank}</span><span class="row-main"><strong>${name}</strong>${note ? `<small>${note}</small>` : ""}</span><strong class="row-value ${color(points)}">${signed(points)}</strong></li>`;
  const kind = kindOf(game);
  const last = `<section aria-labelledby="home-last-title">
    <div class="section-head"><h2 id="home-last-title">Dernière partie</h2><a class="text-action" href="/historique/${encodeURIComponent(game.id)}" data-action="view-game" data-value="${escape(game.id)}">Revoir</a></div>
    <p class="hint">${gameNames[kind]}, ${formatDate(game.finished)}</p>
    <ol class="rows" role="list">${rows.map(({points, seat}) => line(ranks[seat], escape(game.players[seat]), "", points)).join("")}</ol>
  </section>`;
  const games = data.history.filter(item => kindOf(item) === kind).length;
  const general = overallStatistics(data, kind);
  const leaders = games < 2 ? [] : data.roster.map(player => ({player, record:general.get(player.id)}))
    .filter(item => item.record).sort((a, b) => b.record.wins - a.record.wins || b.record.points - a.record.points);
  const places = ranksFor(leaders.map(item => item.record.wins));
  const podium = leaders.length ? `<section aria-labelledby="home-podium-title">
    <div class="section-head"><h2 id="home-podium-title">Meilleurs au ${gameNames[kind]}</h2><button class="text-action" data-action="ranking-of" data-value="${kind}">Tout voir</button></div>
    <p class="hint">${games} parties terminées</p>
    <ol class="rows" role="list">${leaders.slice(0, 3).map(({player, record}, index) => line(places[index], escape(player.nickname), record.wins + " victoire" + plural(record.wins), record.points)).join("")}</ol>
  </section>` : "";
  return `<div class="wrap section home-cards">${podium}${last}</div>`;
}
const playerCounts = {whist:[4, 5], rikiki:[2, 3, 4, 5, 6, 7, 8]};
function setup() {
  const count = draft.players.length;
  const kind = draft.type ?? "whist";
  const note = kind === "rikiki" ? "Chacun annonce ses plis avant de jouer la donne."
    : count === 5 ? "Le joueur après le donneur est mort à chaque donne." : "";
  return `<form class="screen setup-page" id="setup-form">
    <header class="field" data-kind="${kind}">${gameArt(kind)}<div class="wrap narrow">
      <div class="field-bar">${back("home")}</div>
      <h1>Qui joue ?</h1>
      <fieldset class="segmented"><legend class="sr-only">Jeu</legend>${["whist", "rikiki"].map(value => `<label><input type="radio" name="game" value="${value}" ${kind === value ? "checked" : ""}><span>${gameShape(value)}${gameNames[value]}</span></label>`).join("")}</fieldset>
    </div></header>
    <div class="wrap narrow section">
      <fieldset><legend>Nombre de joueurs</legend><div class="choices" style="--columns:7">
        ${playerCounts[kind].map(size => `<label class="choice"><input type="radio" name="size" value="${size}" ${count === size ? "checked" : ""}><span>${size}</span></label>`).join("")}
      </div>${note ? `<p class="hint">${note}</p>` : ""}</fieldset>
      <div class="setup-players"><div class="section-head"><h2>À table</h2><small>${kind === "rikiki" ? "dans l’ordre de jeu" : "l’ordre se règle ensuite"}</small></div>
      ${draft.players.map((name, index) => `<div class="player-input">
        ${avatar(index)}
        <label><span class="sr-only">Joueur ${index + 1}</span><input class="player-name" name="player${index}" maxlength="24"
          placeholder="Pseudo du joueur ${index + 1}" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false"
          role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="player-suggestions-${index}"
          enterkeyhint="${index < count - 1 ? "next" : "go"}" required value="${escape(name)}"></label>
        <div class="player-suggestions" role="listbox" aria-label="Joueurs proposés" id="player-suggestions-${index}" hidden></div>
      </div>`).join("")}</div>
      <p class="error" id="setup-error" role="alert" hidden>Choisis un joueur différent à chaque place, y compris pour les anciens pseudos.</p>
      <div class="pills">${data.groups.map((group, index) => `<button type="button" class="pill" data-action="use-group" data-value="${index}">${icon("users")}${escape(group.name)}</button>`).join("")}<button class="pill" type="button" data-action="groups">${data.groups.length ? "Gérer les groupes" : icon("users") + "Groupes de joueurs"}</button><button class="pill" type="button" data-action="help">Comment jouer ?</button></div>
    </div>
    <div class="bottom"><div class="wrap narrow"><button class="btn primary" type="submit">${kind === "rikiki" ? "Régler la partie" : "Placer les joueurs"} ${icon("next")}</button></div></div>
  </form>`;
}
// Rikiki settings, chosen once before the first deal.
function rikikiOptions() {
  const count = draft.players.length;
  const limit = Math.floor(52 / count);
  // Start from the settings of the last rikiki game, as far as they fit this table.
  const settings = draft.rikiki ??= {dealer:0, min:1, shape:"updown", success:10, trick:2, miss:2, hook:true, ...data.rikikiSettings, max:Math.min(Math.floor(51 / count), data.rikikiSettings?.max ?? Infinity)};
  settings.max = Math.min(settings.max, limit);
  settings.min = Math.min(settings.min, settings.max);
  if (settings.dealer >= count) settings.dealer = 0;
  const numbers = selected => Array.from({length:limit}, (_, index) => index + 1).map(value => `<option ${value === selected ? "selected" : ""}>${value}</option>`).join("");
  const points = (name, label, sign) => `<label>${label}<span class="rule-input"><span aria-hidden="true">${sign}</span><input type="number" name="${name}" min="0" max="999" step="1" inputmode="numeric" required value="${settings[name]}"></span></label>`;
  return `<form class="screen" id="rikiki-form">
    <header class="field" data-kind="rikiki">${gameArt("rikiki")}<div class="wrap narrow"><div class="field-bar">${back("setup", "Prénoms")}</div><h1>Règle la partie</h1><p class="field-note">Rikiki, ${count} joueurs, jusqu’à ${limit} cartes chacun</p></div></header>
    <div class="wrap narrow section">
      <fieldset><legend>Qui distribue en premier ?</legend><div class="choices names">
        ${draft.players.map((name, seat) => `<label class="choice"><input type="radio" name="dealer" value="${seat}" ${settings.dealer === seat ? "checked" : ""}><span>${avatar(seat)}<b>${escape(name)}</b></span></label>`).join("")}
      </div></fieldset>
      <fieldset><legend>Cartes par joueur</legend><div class="pair"><label class="select-field"><span>Au minimum</span><select name="min">${numbers(settings.min)}</select>${icon("down")}</label>
        <label class="select-field"><span>Au maximum</span><select name="max">${numbers(settings.max)}</select>${icon("down")}</label></div></fieldset>
      <fieldset><legend>Déroulement</legend><div class="choices" style="--columns:1">
        ${[["updown", "Monter puis redescendre"], ["up", "Monter seulement"], ["downup", "Descendre puis remonter"]].map(([value, label]) => `<label class="choice"><input type="radio" name="shape" value="${value}" ${settings.shape === value ? "checked" : ""}><span>${label}</span></label>`).join("")}
      </div></fieldset>
      <fieldset><legend>Points</legend><div class="rikiki-points">
        ${points("success", "Annonce réussie", "+")}${points("trick", "Par pli réussi", "+")}${points("miss", "Par pli d’écart", "−")}
      </div></fieldset>
      <div class="switch-row">
        <label for="rikiki-hook"><strong>Le donneur est contraint</strong><small>Le total des annonces ne peut pas être égal au nombre de cartes.</small></label>
        <input type="checkbox" role="switch" id="rikiki-hook" name="hook" ${settings.hook ? "checked" : ""}>
      </div>
      <p class="error" id="rikiki-error" role="alert" hidden>Le minimum de cartes ne peut pas dépasser le maximum.</p>
      <div class="pills"><button class="pill" type="button" data-action="help">Comment jouer ?</button></div>
    </div>
    <div class="bottom"><div class="wrap narrow"><button class="btn primary" type="submit">Lancer la partie ${icon("next")}</button></div></div>
  </form>`;
}
function table() {
  const {dealer, dead, first} = rolesFor(draft);
  return `<section class="screen"><header class="field" data-kind="whist">${gameArt("whist")}<div class="wrap narrow"><div class="field-bar">${back("setup", "Prénoms")}</div><h1>À table</h1><p class="field-note">Mets les joueurs dans l’ordre et choisis qui distribue.</p>
    <div class="table-felt" data-player-count="${draft.players.length}">${draft.players.map((name, index) => `<article class="seat ${index === dealer ? "is-dealer" : ""} ${index === dead ? "is-dead" : ""} ${swap === index ? "is-swapping" : ""}">
      ${avatar(index)}<strong title="${escape(name)}">${escape(name)}</strong><small>${index === dealer ? "Donneur" : index === dead ? "Mort" : index === first ? "Parle" : "Place " + (index + 1)}</small>
      <div class="seat-controls"><button aria-label="${escape(name)} comme donneur" aria-pressed="${index === dealer}" data-action="dealer" data-value="${index}">${icon("dealer")}</button><button aria-label="Échanger la place de ${escape(name)}" aria-pressed="${swap === index}" data-action="swap" data-value="${index}">${icon("swap")}</button></div>
    </article>`).join("")}</div></div></header>
    <div class="wrap narrow section"><ul class="key" role="list"><li>${icon("dealer")}<span>Choisir le donneur</span></li><li>${icon("swap")}<span role="status">${swap === null ? "Échanger deux places" : "Choisis maintenant la deuxième place."}</span></li></ul></div>
    <div class="bottom"><div class="wrap narrow"><button class="btn primary" data-action="start">Lancer la partie ${icon("next")}</button></div></div>
  </section>`;
}
function roleLine(game, index) {
  const {dealer, dead, first} = rolesFor(game, index);
  const name = seat => escape(game.players[seat]);
  return `${name(dealer)} distribue, ${name(first)} parle en premier${dead === null ? "" : ", " + name(dead) + " fait le mort"}`;
}
function board() {return gameView(data.active, false);}
function watchView() {
  if (data.active) return gameView(data.active, false);
  if (data.history[0]) return gameView(data.history[0], true);
  return `<section class="screen"><div class="wrap narrow section">${head("Suivi en direct", "Les scores de la table, mis à jour tout seuls.")}${empty("club", "Aucune partie en cours", "Les scores apparaîtront ici dès qu’une partie commence.")}</div></section>`;
}
function archive() {return gameView(viewedGame, true);}
function scoreHead(game, seat, points, rank, roles, bid) {
  const name = escape(game.players[seat]);
  const wide = game.players.length < 6;
  const [role, label] = seat === roles?.dealer ? ["dealer", "Donneur"] : seat === roles?.dead ? ["pause", "Mort"] : seat === roles?.first ? ["first", "Parle"] : roles && !roles.seats.includes(seat) ? ["out", "Parti"] : [];
  return `<li>${avatar(seat)}<span class="tile-name" title="${name}">${name}</span>
    <strong data-seat="${seat}" class="tile-score${game.rounds.length && rank === 1 ? " is-first" : ""}">${signed(points)}</strong>
    <span class="sr-only">${ordinal(rank)}</span>
    ${bid == null ? "" : `<span class="tile-bid">${game.players.length < 5 ? "annonce" : "dit"} <b>${bid}</b></span>`}
    ${role ? `<span class="tile-role" data-role="${role}" title="${label}">${wide ? label : icon(role) + `<span class="sr-only">${label}</span>`}</span>` : ""}</li>`;
}
function resultBars(game, sums, ranks) {
  const floor = Math.min(0, ...sums);
  const span = Math.max(...sums) - floor || 1;
  return `<ol class="result" role="list">${standing(sums).map(seat => [game.players[seat], seat]).map(([name, seat]) => `<li class="${ranks[seat] === 1 ? "is-first" : ""}">
    <span class="result-column"><strong>${signed(sums[seat])}</strong><i style="height:${Math.round((sums[seat] - floor) / span * 76) + 3}%"></i></span>
    ${avatar(seat)}<span class="tile-name" title="${escape(name)}">${escape(name)}</span><span class="tile-rank">${ordinal(ranks[seat])}</span></li>`).join("")}</ol>`;
}
function gameView(game, finished) {
  const sums = totals(game);
  const ranks = ranksFor(sums);
  const played = game.rounds.length;
  const kind = kindOf(game);
  const rikikiGame = kind === "rikiki";
  const cards = rikikiGame ? game.plan[played] : null;
  // Every planned rikiki deal has been played; only finishing is left.
  const complete = rikikiGame && played >= game.plan.length;
  const roles = finished || complete ? null : rolesFor(game, played);
  const winners = game.players.filter((_, index) => ranks[index] === 1).map(escape);
  const heading = finished ? (winners.length > 3 ? "Égalité à " + winners.length : new Intl.ListFormat("fr").format(winners) + (winners.length > 1 ? " gagnent" : " gagne") + " la partie")
    : complete ? "Partie complète" : rikikiGame ? `Donne ${played + 1} sur ${game.plan.length}` : "Tour " + (played + 1);
  const note = finished ? gameNames[kind] + ", " + formatDate(game.finished)
    : !rikikiGame ? "Whist, " + (roles?.seats ?? game.players).length + " joueurs"
    : complete ? "Rikiki, toutes les donnes sont jouées"
    : "Rikiki, " + cards + " carte" + plural(cards) + (cards > 1 ? " chacun" : "") + (game.pending?.trump ? ", " + trumpLabel(game.pending.trump) : "");
  const bids = rikikiGame && !finished ? game.pending?.bids : null;
  const primary = (action, label, name = "plus") => `<button class="btn primary" data-action="${action}">${icon(name)}${label}</button>`;
  const secondary = (action, label, disabled = false) => `<button class="btn secondary" data-action="${action}" ${disabled ? "disabled" : ""}>${label}</button>`;
  const controls = viewer ? ""
    : finished ? primary("share-game", "Partager", "share") + secondary("rematch", "Rejouer")
    : !rikikiGame ? primary("add-score", "Ajouter un score") + secondary("finish", "Terminer", !played)
    : complete ? primary("finish", "Terminer la partie", "check")
    : bids ? primary("rk-tricks", "Noter les plis") + secondary("rk-bids", "Annonces")
    : primary("rk-bids", "Noter les annonces") + secondary("finish", "Terminer", !played);
  const live = '<span class="live-badge"><i aria-hidden="true"></i>En direct</span>';
  const menu = roundButton("game-menu", "Options de la partie", "more");
  const title = `<h1>${heading}</h1><p class="field-note">${note}</p>`;
  return `<section class="screen board" style="--players:${game.players.length}">
    <header class="field${finished ? " is-finished" : ""}" data-kind="${kind}">${gameArt(kind)}<div class="wrap">
      ${finished ? `<div class="field-bar">${viewer ? live : back("history", "Historique")}${viewer ? "" : menu}</div>${title}${resultBars(game, sums, ranks)}`
      : `<div class="field-bar">${viewer ? "" : back("home")}<div class="field-title">${title}</div>${viewer ? live : menu}</div>
      <ol class="score-heads" role="list" aria-label="Scores cumulés, du premier au dernier">${standing(sums).map(seat => scoreHead(game, seat, sums[seat], ranks[seat], roles, bids?.[seat])).join("")}</ol>`}
    </div></header>
    <div class="wrap section">
      ${finished ? scoreChart(game, true) : ""}
      <div class="section-head deals-head"><h2>Donnes</h2><small>${!played ? "" : rikikiGame ? "points, puis plis faits / annoncés" : '<i class="taker-key"></i> a joué le contrat'}</small></div>
      ${played ? dealList(game) : empty(rikikiGame ? "star" : "club", "À vous de jouer !", rikikiGame ? "Note les annonces, jouez la donne, puis note les plis." : "Après la première donne, ajoute le score ici.")}
      ${finished ? "" : scoreChart(game)}
    </div>
    ${controls ? `<div class="bottom"><div class="wrap">${controls}</div></div>` : ""}
  </section>`;
}
const trumps = [["♥", "Cœur"], ["♦", "Carreau"], ["♣", "Trèfle"], ["♠", "Pique"], ["none", "Sans atout"]];
const trumpLabel = trump => trump === "none" ? "sans atout" : "atout " + trump;
// The rules in a nutshell, with the points this notebook is set to.
function helpPage() {
  const rules = {success:10, trick:2, miss:2, ...data.rikikiSettings};
  return `<section class="screen help-page"><div class="wrap narrow section">
    <div class="page-bar">${back("help-back", "Retour")}</div>${head("Comment jouer", "L’essentiel du Rikiki et du Whist, et comment les noter ici.")}</div>
    <div class="field help-title" data-kind="rikiki">${gameArt("rikiki")}<div class="wrap narrow"><h2>Rikiki</h2><p>À chaque donne, chacun annonce combien de plis il pense faire. Le but est de tomber juste : ni plus, ni moins.</p></div></div>
    <div class="wrap narrow section"><ol class="help-steps">
      <li><strong>La donne.</strong> Le donneur distribue le nombre de cartes prévu, le même pour tous. Il retourne la carte suivante : sa couleur est l’atout. S’il ne reste pas de carte, la donne se joue sans atout.</li>
      <li><strong>Les annonces.</strong> Le joueur à gauche du donneur parle en premier, le donneur en dernier. Si la contrainte est activée, le total des annonces ne peut pas être égal au nombre de cartes : quelqu’un sera forcément déçu.</li>
      <li><strong>Le jeu.</strong> Le premier à avoir parlé entame. On doit fournir la couleur demandée ; sinon on peut couper à l’atout ou se défausser. Le pli va au plus fort atout, à défaut à la plus forte carte de la couleur demandée. Celui qui remporte le pli entame le suivant.</li>
      <li><strong>Les points.</strong> Annonce réussie : +${rules.success}, plus ${rules.trick} par pli fait. Annonce ratée : −${rules.miss} par pli d’écart, en plus ou en moins.</li>
      <li><strong>La suite.</strong> Le donneur passe au joueur suivant et le nombre de cartes change selon le déroulement choisi, par exemple de 1 jusqu’au maximum puis retour à 1.</li>
    </ol>
    <p class="hint">Dans le carnet : note les annonces, jouez la donne, puis note les plis. Les chiffres impossibles sont barrés ou remplis tout seuls.</p></div>
    <div class="field help-title" data-kind="whist">${gameArt("whist")}<div class="wrap narrow"><h2>Whist</h2><p>À quatre (ou cinq avec un mort), chaque donne commence par les annonces. Le contrat le plus fort l’emporte ; à hauteur égale, la couleur la plus forte gagne : cœur, carreau, trèfle, pique.</p></div></div>
    <div class="wrap narrow section"><ol class="help-steps">
      <li><strong>Duo.</strong> Deux joueurs s’associent pour faire au moins le nombre de plis annoncé, de 8 à 13.</li>
      <li><strong>Solo.</strong> Un joueur s’engage seul sur 6, 7 ou 8 plis.</li>
      <li><strong>Misères.</strong> Le déclarant ne doit faire aucun pli ; en grande misère il joue cartes sur table selon vos habitudes.</li>
      <li><strong>Abondance et chelems.</strong> Un joueur seul vise 9 plis ou plus dans la couleur de son choix.</li>
    </ol>
    <p class="hint">Les points de chaque contrat se règlent dans <a class="text-action" href="/bareme" data-action="rules">le barème</a>. Les règles varient d’une table à l’autre : mettez-vous d’accord avant de distribuer.</p></div>
  </section>`;
}
function settingsPage() {
  const row = (action, path, title, note) => `<a class="row-link" href="${path}" data-action="${action}"><span class="row-main"><strong>${title}</strong><small>${note}</small></span>${icon("next")}</a>`;
  return `<section class="screen"><div class="wrap narrow section"><div class="page-bar">${back("home")}</div>${head("Réglages")}
    <div class="rows">${row("rules", "/bareme", "Barème du whist", "Les points de chaque contrat")}
      ${row("groups", "/groupes", "Groupes de joueurs", data.groups.length ? data.groups.length + " groupe" + plural(data.groups.length) + " enregistré" + plural(data.groups.length) : "Retrouver ses tables habituelles")}
      ${row("help", "/regles", "Comment jouer", "L’essentiel du Whist et du Rikiki")}</div>
  </div></section>`;
}
// Validated together as a categorical palette on the app surface; names are always shown beside them.
// The picture to share keeps these light values; on screen the theme supplies --series-0 to --series-7.
const chartColors = ["#2f7fe0", "#e8623a", "#12935f", "#b87a00", "#d3508a", "#0e8a9c", "#7a5af0", "#8a6a4f"];
const seriesColor = seat => "var(--series-" + seat + ")";
const chartBox = {width:360, height:180, left:36, right:70, top:10, bottom:22};
const shortName = name => name.length > 9 ? name.slice(0, 8) + "…" : name;
function scoreChart(game, finished = false) {
  chart = null;
  const count = game.rounds.length;
  if (count < 2) return "";
  const series = game.players.map(() => [0]);
  game.rounds.forEach(round => round.values.forEach((value, seat) => series[seat].push(series[seat].at(-1) + value)));
  const {width, height, left, right, top, bottom} = chartBox;
  const values = series.flat();
  const rough = (Math.max(...values) - Math.min(...values) || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find(factor => factor * power >= rough) * power;
  const low = Math.floor(Math.min(...values) / step) * step;
  const high = Math.ceil(Math.max(...values) / step) * step;
  const x = index => left + index / count * (width - left - right);
  const y = value => top + (high - value) / (high - low) * (height - top - bottom);
  chart = {game, series, count, x, y};
  const ticks = Array.from({length:Math.round((high - low) / step) + 1}, (_, index) => low + index * step);
  const every = Math.ceil(count / 6);
  // Keep the names at the line ends from sitting on top of each other.
  const ends = series.map((line, seat) => ({seat, at:y(line.at(-1))})).sort((a, b) => a.at - b.at);
  ends.forEach((end, index) => { if (index) end.at = Math.max(end.at, ends[index - 1].at + 12); });
  const overflow = Math.max(0, ends.at(-1).at - (height - bottom + 6));
  ends.forEach(end => { end.at -= overflow; });
  // Folded while a game is being played, so the deals stay in view; open on a finished game.
  return `<details class="chart-fold" ${chartOpen ?? finished ? "open" : ""}><summary><span>Évolution des scores</span>${icon("down")}</summary>
  <figure class="score-chart">
    ${game.players.length < 6 ? "" : `<ul class="chart-legend" role="list">${game.players.map((name, seat) => `<li><span class="chart-key" style="background:${seriesColor(seat)}"></span>${escape(name)}</li>`).join("")}</ul>`}
    <div class="chart-plot"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Évolution des points cumulés, donne après donne. Le détail figure dans le tableau des donnes.">
      ${ticks.map(tick => `<line class="${tick === 0 ? "chart-zero" : "chart-grid"}" x1="${left}" x2="${x(count)}" y1="${y(tick)}" y2="${y(tick)}"/><text class="chart-tick" x="${left - 6}" y="${y(tick) + 3.5}" text-anchor="end">${signed(tick)}</text>`).join("")}
      ${Array.from({length:count}, (_, index) => index + 1).filter(round => round % every === 0 || round === count).map(round => `<text class="chart-tick" x="${x(round)}" y="${height - 6}" text-anchor="middle">${round}</text>`).join("")}
      ${series.map((line, seat) => `<polyline class="chart-line" style="stroke:${seriesColor(seat)}" points="${line.map((value, index) => x(index).toFixed(1) + "," + y(value).toFixed(1)).join(" ")}"/>`).join("")}
      <line class="chart-cursor" y1="${top}" y2="${height - bottom}" hidden/>
      ${series.map((line, seat) => `<circle class="chart-dot" data-seat="${seat}" r="4" style="fill:${seriesColor(seat)}" cx="${x(count)}" cy="${y(line.at(-1))}"/>`).join("")}
      ${ends.map(({seat, at}) => `<text class="chart-name" x="${x(count) + 9}" y="${(at + 3.5).toFixed(1)}">${escape(shortName(game.players[seat]))}</text>`).join("")}
    </svg><div class="chart-tip" hidden></div></div>
  </figure></details>`;
}
function moveChartCursor(index) {
  const figure = app.querySelector(".score-chart");
  if (!chart || !figure) return;
  const cursor = figure.querySelector(".chart-cursor");
  const tip = figure.querySelector(".chart-tip");
  const at = index ?? chart.count;
  cursor.toggleAttribute("hidden", index === null);
  tip.hidden = index === null;
  cursor.setAttribute("x1", chart.x(at));
  cursor.setAttribute("x2", chart.x(at));
  figure.querySelectorAll(".chart-dot").forEach(dot => {
    dot.setAttribute("cx", chart.x(at));
    dot.setAttribute("cy", chart.y(chart.series[dot.dataset.seat][at]));
  });
  if (index === null) return;
  const rows = chart.series.map((line, seat) => ({seat, points:line[index]})).sort((a, b) => b.points - a.points);
  tip.innerHTML = `<strong>${index ? "Après la donne " + index : "Départ"}</strong>${rows.map(({seat, points}) => `<span><i style="background:${seriesColor(seat)}"></i>${escape(chart.game.players[seat])}<b>${signed(points)}</b></span>`).join("")}`;
  const share = chart.x(index) / chartBox.width;
  tip.style.left = share < .5 ? "calc(" + share * 100 + "% + 10px)" : "auto";
  tip.style.right = share < .5 ? "auto" : "calc(" + (1 - share) * 100 + "% + 10px)";
}
function followChart(event) {
  const plot = event.target.closest?.(".chart-plot svg");
  if (!plot || !chart) return;
  const box = plot.getBoundingClientRect();
  const position = (event.clientX - box.left) / box.width * chartBox.width;
  const index = Math.round((position - chartBox.left) / (chart.x(chart.count) - chartBox.left) * chart.count);
  moveChartCursor(Math.min(chart.count, Math.max(0, index)));
}
app.addEventListener("toggle", event => {
  if (event.target.matches?.(".chart-fold")) chartOpen = event.target.open;
}, true);
app.addEventListener("pointermove", followChart);
app.addEventListener("pointerdown", followChart);
app.addEventListener("pointerleave", event => {
  if (event.target.matches?.(".chart-plot svg") && event.pointerType === "mouse") moveChartCursor(null);
}, true);

function shareText(game) {
  const sums = totals(game);
  const ranks = ranksFor(sums);
  const lines = sums.map((points, seat) => ({points, seat})).sort((a, b) => b.points - a.points)
    .map(({points, seat}) => ranks[seat] + (ranks[seat] === 1 ? "er" : "e") + " " + game.players[seat] + " " + signed(points));
  return (game.type === "rikiki" ? "Rikiki du " : "Whist du ") + formatDate(game.finished) + "\n" + lines.join("\n") + "\n" + game.rounds.length + " donne" + plural(game.rounds.length);
}
// The highest score a declarer took in a single round, for the picture's closing line.
function bestRound(game) {
  let best = null;
  if (game.type === "rikiki") {
    game.rounds.forEach(round => round.values.forEach((points, seat) => {
      if (points > (best?.points ?? 0)) best = {seat, points, contract:round.tricks[seat] + " pli" + plural(round.tricks[seat]) + " sur " + round.cards};
    }));
    return best;
  }
  game.rounds.forEach(round => round.entries.forEach(({seat}) => {
    if (round.values[seat] > (best?.points ?? 0)) best = {seat, points:round.values[seat], contract:byId[round.contract]?.label};
  }));
  return best;
}
// Each game keeps its own colour in the picture to share, as on screen.
const shareLooks = {
  whist:{title:"♠  Whist", field:"#0b5b3e", shape:"#0f6d4b", soft:"#c4e4d5", accent:"#ffc83d", deep:"#123524"},
  rikiki:{title:"★  Rikiki", field:"#231f6b", shape:"#312c88", soft:"#cfccf5", accent:"#ff8066", deep:"#1b1750"},
};
const shareWidth = 1080;
// The table every shared picture is laid on, with its title, its fanned cards and the tools to draw the rest.
function shareCanvas(kind, height, caption) {
  const look = shareLooks[kind];
  const width = shareWidth;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d");
  const font = (size, weight = 700, family = "Figtree, system-ui, -apple-system, sans-serif") => { pen.font = weight + " " + size + "px " + family; };
  const display = "Gabarito, system-ui, -apple-system, sans-serif";
  const fit = (text, room) => {
    while (text.length > 1 && pen.measureText(text).width > room) text = text.slice(0, -2) + "…";
    return text;
  };
  const panel = (top, height) => {
    pen.fillStyle = "#ffffff";
    pen.beginPath();
    pen.roundRect(56, top, width - 112, height, 40);
    pen.fill();
  };

  // One flat field with the sign of the game, cropped by the edge.
  pen.fillStyle = look.field;
  pen.fillRect(0, 0, width, height);
  const art = new DOMParser().parseFromString("<svg xmlns='http://www.w3.org/2000/svg'>" + shapes[kind === "rikiki" ? "star" : "spade"] + "</svg>", "image/svg+xml").querySelector("path");
  pen.save();
  pen.translate(520, -60);
  pen.scale(30, 30);
  pen.fillStyle = look.shape;
  pen.fill(new Path2D(art.getAttribute("d")));
  pen.restore();

  pen.textBaseline = "alphabetic";
  pen.fillStyle = look.accent;
  font(58, 800, display);
  pen.fillText(look.title, 82, 130);
  pen.fillStyle = look.soft;
  font(32, 500);
  pen.textAlign = "right";
  pen.fillText(caption, width - 84, 122);
  pen.textAlign = "left";

  // Fanned cards, as on the home screen.
  const card = (x, y, angle, paper, ink, suit, rank = "A") => {
    pen.save();
    pen.translate(x, y);
    pen.rotate(angle * Math.PI / 180);
    pen.shadowColor = "#0d1f1870";
    pen.shadowBlur = 30;
    pen.shadowOffsetY = 14;
    pen.fillStyle = paper;
    pen.beginPath();
    pen.roundRect(-112, -158, 224, 316, 26);
    pen.fill();
    pen.shadowColor = "transparent";
    pen.fillStyle = ink;
    pen.textAlign = "center";
    font(40, 800, display);
    pen.fillText(rank, -74, -98);
    font(34, 700);
    pen.fillText(suit, -74, -60);
    font(140, 700);
    pen.fillText(rank === "A" ? suit : rank, 0, 52);
    pen.restore();
  };
  if (kind === "rikiki") {
    // Rikiki is about hitting your announcement: three small cards numbered like bids.
    card(838, 398, -17, "#ff8066", "#1b1750", "★", "0");
    card(878, 374, -3, "#cfccf5", "#231f6b", "★", "1");
    card(918, 398, 11, "#ffffff", "#bf321e", "★", "2");
  } else {
    card(822, 372, -13, "#ffc83d", "#bf321e", "♥");
    card(900, 396, 9, "#ffffff", "#0b5b3e", "♣");
  }

  const medals = [[look.accent, look.deep], ["#dfe3dc", "#13211a"], ["#f0c7a4", "#5a3018"]];
  const medal = (rank, middle) => {
    const [fill, ink] = medals[rank - 1] ?? ["#ffffff", "#55645b"];
    pen.fillStyle = fill;
    pen.beginPath();
    pen.arc(140, middle, 40, 0, Math.PI * 2);
    pen.fill();
    if (rank > 3) {
      pen.strokeStyle = "#dfe7e1";
      pen.lineWidth = 3;
      pen.stroke();
    }
    pen.fillStyle = ink;
    pen.textAlign = "center";
    font(42, 800, display);
    pen.fillText(rank, 140, middle + 15);
    pen.textAlign = "left";
  };
  const separator = y => {
    pen.strokeStyle = "#dfe7e1";
    pen.lineWidth = 2;
    pen.beginPath();
    pen.moveTo(96, y);
    pen.lineTo(width - 96, y);
    pen.stroke();
  };
  const toFile = name => new Promise(resolve => canvas.toBlob(blob => resolve(blob && new File([blob], name, {type:"image/png"})), "image/png"));
  return {pen, font, fit, panel, medal, separator, display, toFile};
}
function shareImage(game) {
  const look = shareLooks[kindOf(game)];
  const sums = totals(game);
  const ranks = ranksFor(sums);
  const rows = sums.map((points, seat) => ({points, seat})).sort((a, b) => b.points - a.points);
  const winners = rows.filter(row => ranks[row.seat] === 1);
  const count = game.rounds.length;
  const feat = bestRound(game);
  const width = shareWidth;
  const listTop = 640;
  const listHeight = 44 + rows.length * 122;
  const chartTop = listTop + listHeight + 32;
  const chartHeight = count > 1 ? 400 : 0;
  const featTop = chartTop + (chartHeight ? chartHeight + 32 : 0);
  const {pen, font, fit, panel, medal, separator, display, toFile} = shareCanvas(kindOf(game), featTop + (feat ? 190 : 40), formatDate(game.finished));

  pen.fillStyle = look.soft;
  font(30, 700);
  pen.letterSpacing = "6px";
  pen.fillText(winners.length > 1 ? "VAINQUEURS EX ÆQUO" : "VAINQUEUR", 86, 250);
  pen.letterSpacing = "0px";
  pen.fillStyle = look.accent;
  let size = 190;
  const champion = winners.map(row => game.players[row.seat]).join(" & ");
  do { font(size, 800, display); size -= 10; } while (size > 70 && pen.measureText(champion).width > 590);
  pen.fillText(fit(champion, 590), 80, 420);
  pen.fillStyle = "#ffffff";
  font(64, 800, display);
  const lead = signed(winners[0].points) + " point" + plural(Math.abs(winners[0].points));
  pen.fillText(lead, 84, 512);
  pen.fillStyle = look.soft;
  font(32, 500);
  pen.fillText(count + " donne" + plural(count) + " · " + game.players.length + " joueurs", 86, 568);

  // Final ranking.
  panel(listTop, listHeight);
  rows.forEach(({points, seat}, index) => {
    const middle = listTop + 22 + index * 122 + 61;
    if (index) separator(middle - 61);
    medal(ranks[seat], middle);
    pen.fillStyle = chartColors[seat];
    pen.beginPath();
    pen.roundRect(206, middle - 24, 12, 48, 6);
    pen.fill();
    const score = signed(points);
    font(64, 800, display);
    pen.fillStyle = points > 0 ? "#13211a" : points < 0 ? "#bf321e" : "#13211a";
    pen.textAlign = "right";
    pen.fillText(score, width - 100, middle + 22);
    const room = width - 100 - pen.measureText(score).width - 40 - 244;
    pen.fillStyle = "#13211a";
    pen.textAlign = "left";
    font(54, 750, display);
    pen.fillText(fit(game.players[seat], room), 244, middle + 19);
  });

  // How the scores moved, in the same colours as the bars beside the names.
  if (chartHeight) {
    panel(chartTop, chartHeight);
    pen.fillStyle = "#55645b";
    font(30, 650);
    pen.fillText("Évolution des scores", 100, chartTop + 62);
    const series = game.players.map(() => [0]);
    game.rounds.forEach(round => round.values.forEach((value, seat) => series[seat].push(series[seat].at(-1) + value)));
    const values = series.flat();
    const low = Math.min(...values);
    const high = Math.max(...values);
    const left = 104, right = width - 112, top = chartTop + 104, bottom = chartTop + chartHeight - 48;
    const x = index => left + index / count * (right - left);
    const y = value => top + (high - value) / (high - low || 1) * (bottom - top);
    pen.strokeStyle = "#55645b80";
    pen.lineWidth = 2;
    pen.setLineDash([8, 10]);
    pen.beginPath();
    pen.moveTo(left, y(0));
    pen.lineTo(right, y(0));
    pen.stroke();
    pen.setLineDash([]);
    pen.lineJoin = "round";
    pen.lineCap = "round";
    // Draw the winner last so the leading line stays on top.
    [...rows].reverse().forEach(({seat}) => {
      pen.strokeStyle = chartColors[seat];
      pen.lineWidth = 7;
      pen.beginPath();
      series[seat].forEach((value, index) => pen[index ? "lineTo" : "moveTo"](x(index), y(value)));
      pen.stroke();
      pen.fillStyle = chartColors[seat];
      pen.strokeStyle = "#ffffff";
      pen.lineWidth = 5;
      pen.beginPath();
      pen.arc(x(count), y(series[seat].at(-1)), 12, 0, Math.PI * 2);
      pen.fill();
      pen.stroke();
    });
  }

  if (feat) {
    pen.textAlign = "center";
    pen.fillStyle = look.accent;
    font(28, 700);
    pen.letterSpacing = "5px";
    pen.fillText("LE COUP DE LA PARTIE", width / 2, featTop + 54);
    pen.letterSpacing = "0px";
    pen.fillStyle = "#ffffff";
    font(44, 750, display);
    pen.fillText(fit(game.players[feat.seat] + " · " + (feat.contract ?? "Contrat") + " · " + signed(feat.points), width - 180), width / 2, featTop + 116);
  }
  return toFile(kindOf(game) + ".png");
}
// The canvas draws with a fallback face unless the fonts are loaded first.
const shareFonts = () => Promise.all(["800 60px Gabarito", "500 30px Figtree"].map(font => document.fonts.load(font))).catch(() => {});
async function shareGame(game) {
  const text = shareText(game);
  try {
    await shareFonts();
    const file = await shareImage(game).catch(() => null);
    if (file && navigator.canShare?.({files:[file]})) await navigator.share({files:[file], text});
    else if (navigator.share) await navigator.share({text});
    else {
      await navigator.clipboard.writeText(text);
      tell("Résultat copié, prêt à coller.");
    }
  } catch (error) {
    if (error?.name === "AbortError") return;
    try {
      await navigator.clipboard.writeText(text);
      tell("Résultat copié, prêt à coller.");
    } catch { tell("Le partage n’est pas disponible sur cet appareil."); }
  }
}
// One line for each deal, with the players in the same columns as the totals above.
function dealList(game) {
  const rikikiGame = game.type === "rikiki";
  const order = standing(totals(game));
  return `<ol class="deals" role="list" reversed>${game.rounds.map((round, index) => {
    const {dead, seats} = rolesFor(game, index);
    const {title, note, detail} = rikikiGame ? describeDeal(round, index) : describeRound(game, round, index);
    const said = seats.map(seat => `${game.players[seat]} ${signed(round.values[seat])}`).join(", ");
    const value = seat => {
      if (!rikikiGame && seat === dead) return '<span class="is-dead"><small>mort</small></span>';
      if (!seats.includes(seat)) return '<span class="is-dead"><small aria-label="absent">·</small></span>';
      const taker = !rikikiGame && round.entries.some(entry => entry.seat === seat);
      return `<span class="${color(round.values[seat])}${taker ? " is-taker" : ""}"><b>${signed(round.values[seat])}</b>${rikikiGame ? `<small>${round.tricks[seat]}/${round.bids[seat]}</small>` : ""}</span>`;
    };
    const inner = `<span class="deal-name"><strong>${escape(title)}</strong><small>${escape(note)}</small></span>${order.map(value).join("")}`;
    return `<li>${viewer ? `<div class="deal">${inner}</div>`
      : `<button class="deal" data-action="${rikikiGame ? "rk-edit" : "edit-score"}" data-value="${index}" aria-label="${escape(`Modifier ${rikikiGame ? "" : "le tour " + (index + 1) + ", "}${title}, ${detail} : ${said}`)}">${inner}</button>`}</li>`;
  }).reverse().join("")}</ol>`;
}
function describeDeal(round, index) {
  const cards = round.cards + " carte" + plural(round.cards);
  return {title:"Donne " + (index + 1), note:cards + (!round.trump ? "" : round.trump === "none" ? " SA" : " " + round.trump), detail:cards + (round.trump ? ", " + trumpLabel(round.trump) : "")};
}
function describeRound(game, round, index) {
  if (round.contract === passedDeal) return {title:"Passe", note:"tout le monde", detail:"tout le monde passe"};
  const contract = byId[round.contract];
  const names = round.entries.map(entry => game.players[entry.seat]);
  const results = round.entries.map(entry => declarationWon(contract, entry, round.entries.length === 2 && contract.target === 0 ? entry.tricks : round.tricks));
  const mixed = results.some(won => won !== results[0]);
  const outcome = mixed ? "partagé" : results[0] ? "gagné" : "perdu";
  const tricks = contract.outcomeOnly || round.tricks === null ? "" : ", " + round.tricks + " pli" + plural(round.tricks);
  const who = mixed ? names.map((name, at) => name + " " + (results[at] ? "gagne" : "perd")).join(", ") : names.join(" et ") + ", " + outcome;
  return {title:contract.label + (round.doubled ? " ×2" : ""), note:outcome + tricks, detail:who + tricks};
}
function history() {
  const known = data.roster.filter(player => data.history.some(game => game.playerIds.includes(player.id)))
    .sort((a, b) => a.nickname.localeCompare(b.nickname, "fr-BE"));
  if (historyPlayer && !known.some(player => player.id === historyPlayer)) historyPlayer = "";
  const games = data.history.filter(game => (historyType === "all" || kindOf(game) === historyType) &&
    (!historyPlayer || game.playerIds.includes(historyPlayer)));
  const filters = data.history.length > 1 ? `<div class="segmented neutral" role="group" aria-label="Jeu">${[["all", "Tous"], ["whist", "Whist"], ["rikiki", "Rikiki"]].map(([value, label]) => `<button aria-pressed="${historyType === value}" data-action="history-type" data-value="${value}">${label}</button>`).join("")}</div>
    <label class="select-pill"><span class="sr-only">Joueur</span><select id="history-player"><option value="">Tous les joueurs</option>${known.map(player => `<option value="${escape(player.id)}" ${historyPlayer === player.id ? "selected" : ""}>${escape(player.nickname)}</option>`).join("")}</select>${icon("down")}</label>` : "";
  const months = new Map();
  for (const game of games) {
    const month = new Intl.DateTimeFormat("fr-BE", {month:"long", year:"numeric"}).format(new Date(game.finished));
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(game);
  }
  const item = game => {
    const kind = kindOf(game);
    const sums = totals(game);
    const best = Math.max(...sums);
    const won = game.players.filter((_, seat) => sums[seat] === best).map(escape);
    const others = game.players.filter((_, seat) => sums[seat] !== best).map(escape);
    return `<a class="game-card field" data-kind="${kind}" href="/historique/${encodeURIComponent(game.id)}" data-action="view-game" data-value="${escape(game.id)}">${gameArt(kind)}
      <span class="game-day">${new Date(game.finished).getDate()}</span><span class="row-main"><span class="game-label">${gameNames[kind]}, ${game.rounds.length} donne${plural(game.rounds.length)}</span><strong>${new Intl.ListFormat("fr").format(won)} ${won.length > 1 ? "gagnent" : "gagne"}</strong>${others.length ? `<small>contre ${others.join(", ")}</small>` : ""}</span><strong class="row-value">${signed(best)}</strong></a>`;
  };
  return `<section class="screen"><div class="wrap narrow section">${head("Historique")}
    ${filters}
    ${games.length ? [...months].map(([month, list]) => `<div class="section-head"><h2 class="month">${month}</h2><small>${list.length} partie${plural(list.length)}</small></div><div class="game-cards">${list.map(item).join("")}</div>`).join("")
      : data.history.length ? empty("heart", "Aucune partie pour ce filtre", "Change de jeu ou de joueur pour voir d’autres parties.")
      : empty("heart", "Aucune partie terminée", "Tes parties apparaîtront ici à la fin du jeu.")}
  </div></section>`;
}
const groupKind = group => group.type ?? (playerCounts.whist.includes(group.players.length) ? "whist" : "rikiki");
function groups() {
  return `<section class="screen"><div class="wrap narrow section"><div class="page-bar">${draft ? back("setup", "Prénoms") : back("settings", "Réglages")}</div>${head("Groupes", "Retrouve tes tables habituelles sans ressaisir les noms.")}
    ${data.groups.length ? `<div class="rows">${data.groups.map((group, index) => `<article class="group-item"><div class="row-main"><strong>${escape(group.name)}</strong><small>${gameNames[groupKind(group)]} : ${group.players.map(escape).join(", ")}</small>
      <span class="group-tools"><button class="text-action" data-action="rename-group" data-value="${index}">Renommer</button><button class="text-action danger" data-action="delete-group" data-value="${index}">Supprimer</button></span></div>
      <button class="btn primary small" data-kind="${groupKind(group)}" data-action="use-group" data-value="${index}" aria-label="Jouer avec ${escape(group.name)}">Jouer</button></article>`).join("")}</div>` : empty("diamond", "Aucun groupe enregistré", "Tu peux enregistrer les joueurs que tu viens de saisir ou ceux de ta dernière partie.")}
    <div class="stack-actions"><button class="btn secondary" data-action="save-group" ${validNames(draft?.players, draft?.type) || data.last ? "" : "disabled"}>${icon("plus")}Enregistrer un groupe</button>${data.last ? `<button class="btn secondary" data-action="last-group">Reprendre les derniers joueurs</button>` : ""}</div>
  </div></section>`;
}
function playerCards(query = "") {
  const players = query.trim() ? matchingPlayers(data.roster, query) : [...data.roster].sort((a,b) => a.nickname.localeCompare(b.nickname,"fr-BE"));
  const games = player => data.history.filter(game => game.playerIds.includes(player.id)).length;
  return players.length ? `<div class="rows">${players.map(player => `<a class="row-link" href="/joueurs/${encodeURIComponent(player.id)}" data-action="view-player" data-value="${escape(player.id)}">${initial(player)}<span class="row-main"><strong>${escape(player.nickname)}</strong><small>${games(player) ? games(player) + " partie" + plural(games(player)) : "Aucune partie terminée"}${player.aliases.length ? ", avant " + player.aliases.map(escape).join(", ") : ""}</small></span>${icon("next")}</a>`).join("")}</div>`
    : empty("spade", "Aucun joueur", query.trim() ? "Aucun pseudo ne correspond à ta recherche." : "Ajoute ton premier joueur. Les autres suivront.");
}
function playersPage() {
  return `<section class="screen"><div class="wrap narrow section"><div class="title-row">${head("Joueurs")}<button class="btn primary small" data-action="new-player">${icon("plus")}Ajouter</button></div>
    <label class="search"><span class="sr-only">Rechercher un pseudo</span>${icon("search")}<input id="roster-search" type="search" autocomplete="off" placeholder="Rechercher un pseudo" maxlength="24"></label>
    <div id="roster-list">${playerCards()}</div>
    <div class="pills"><button class="pill" data-action="groups">${icon("users")}Groupes de joueurs</button>${data.roster.length ? '<button class="pill danger" data-action="clear-players">Vider le répertoire</button>' : ""}</div>
  </div></section>`;
}
const successRate = record => Math.round(record.wins / record.attempts * 100) + " %";
function playerProfile() {
  const player = data.roster.find(item => item.id === viewedPlayerId);
  const stats = playerStatistics(data,player.id);
  const records = Object.entries(stats.contracts);
  const summary = playerSummary(data, player.id);
  const metric = (value, label) => `<div><strong>${value}</strong><span>${label}</span></div>`;
  const block = (kind, record, big, label, more) => record.games ? `<section class="field profile-field" data-kind="${kind}" aria-label="${gameNames[kind]}">${gameArt(kind)}<div class="wrap narrow">
    <div class="profile-top"><h2>${gameNames[kind]}</h2><p><strong>${big}</strong><span>${label}</span></p></div>
    <div class="metrics">${metric(record.games, "partie" + plural(record.games))}${metric(record.wins, "victoire" + plural(record.wins))}${more}</div>
    <p class="field-note">Meilleure partie ${signed(record.best)}, moins bonne ${signed(record.worst)}</p></div></section>` : "";
  const {whist, rikiki} = summary;
  const games = whist.games + rikiki.games;
  const wins = whist.wins + rikiki.wins;
  const recent = [...whist.recent.map(game => ({...game, kind:"whist"})), ...rikiki.recent.map(game => ({...game, kind:"rikiki"}))].sort((a, b) => b.finished - a.finished);
  return `<section class="screen"><div class="wrap narrow section"><div class="page-bar">${back("players","Joueurs")}${roundButton("player-menu", "Modifier ou supprimer le joueur", "more")}</div>
      <div class="profile-name">${initial(player)}<div><h1>${escape(player.nickname)}</h1><p>${games ? games + " partie" + plural(games) + ", " + wins + " victoire" + plural(wins) : "Aucune partie terminée"}${player.aliases.length ? "<br>Avant, " + player.aliases.map(escape).join(", ") : ""}</p></div></div></div>
    ${block("whist", whist, whist.games ? signed(whist.points) : "", "points", whist.games ? metric(average(whist), "de moyenne") : "")}
    ${block("rikiki", rikiki, rikiki.rounds ? Math.round(rikiki.exact / rikiki.rounds * 100) + " %" : "–", "annonces réussies", rikiki.games ? metric(signed(rikiki.points), "points") + metric(average(rikiki), "de moyenne") : "")}
    <div class="wrap narrow section">
    ${games || records.length ? "" : empty("spade", "Aucune partie terminée", "Ses résultats apparaîtront à la fin de sa première partie.")}
    ${recent.length ? `<div class="section-head"><h2>Dernières parties</h2></div><div class="rows">${recent.map(game => `<a class="row-link" href="/historique/${encodeURIComponent(game.id)}" data-action="view-game" data-value="${escape(game.id)}"><span class="kind-dot" data-kind="${game.kind}">${gameShape(game.kind)}</span><span class="row-main"><strong>${ordinal(game.rank)} sur ${game.players}</strong><small>${gameNames[game.kind]}, ${formatDate(game.finished)}</small></span><strong class="row-value ${color(game.points)}">${signed(game.points)}</strong></a>`).join("")}</div>` : ""}
    ${records.length ? `<div class="section-head"><h2>Contrats de whist</h2></div>
    <p class="hint">${stats.roundsPlayed} donne${plural(stats.roundsPlayed)} jouée${plural(stats.roundsPlayed)}, partie en cours comprise. Les donnes où le joueur est mort sont exclues.</p>
    <div class="rows">${records.map(([id,record]) => `<div class="row"><span class="row-main"><strong>${escape(byId[id].label)}</strong><small>${record.wins} gagné${plural(record.wins)}, ${record.losses} perdu${plural(record.losses)}, ${successRate(record)} de réussite</small></span><strong class="row-value ${color(record.points)}">${signed(record.points)}</strong></div>`).join("")}</div>` : ""}
    </div>
  </section>`;
}
const average = record => signed(Math.round(record.points / record.games * 10) / 10).replace(".", ",");
// The ranking picked on the statistics page: its lines in order, and the places with ties.
function currentRanking() {
  const overall = ["all", "rikiki"].includes(statsContract);
  const order = overall ? overallOrder : statsOrder;
  const kind = statsContract === "rikiki" ? "rikiki" : "whist";
  const general = overallStatistics(data, kind);
  const value = record => order === "rate" ? record.wins / record.attempts
    : order === "average" ? record.points / record.games : record[order];
  const ranking = data.roster.map(player => ({player,
    record:overall ? general.get(player.id) : playerStatistics(data, player.id).contracts[statsContract]}))
    .filter(item => item.record).sort((a, b) => value(b.record) - value(a.record)
      || (overall ? b.record.games - a.record.games : b.record.attempts - a.record.attempts)
      || a.player.nickname.localeCompare(b.player.nickname, "fr-BE"));
  return {overall, order, kind, ranking, ranks:ranksFor(ranking.map(item => value(item.record)))};
}
function rankingImage() {
  const {overall, order, kind, ranking, ranks} = currentRanking();
  const look = shareLooks[kind];
  const width = shareWidth;
  const listTop = 640;
  const headHeight = 84;
  const listHeight = headHeight + ranking.length * 122 + 14;
  const today = new Intl.DateTimeFormat("fr-BE", {dateStyle:"medium"}).format(new Date());
  const {pen, font, fit, panel, medal, separator, display, toFile} = shareCanvas(kind, listTop + listHeight + 72, "Classement au " + today);
  const shrink = (text, room, size, smallest, weight) => {
    do { font(size, weight, display); size -= 2; } while (size >= smallest && pen.measureText(text).width > room);
    return fit(text, room);
  };
  const tone = points => points > 0 ? "#13211a" : points < 0 ? "#bf321e" : "#13211a";

  const leaders = ranking.filter((_, index) => ranks[index] === 1);
  const {record} = leaders[0];
  const lead = {
    wins:overall ? record.wins + " victoire" + plural(record.wins) : record.wins + " contrat" + plural(record.wins) + " gagné" + plural(record.wins),
    points:signed(record.points) + " point" + plural(Math.abs(record.points)),
    average:overall && average(record) + " par partie",
    games:record.games + " partie" + plural(record.games),
    losses:record.losses + " contrat" + plural(record.losses) + " perdu" + plural(record.losses),
    rate:!overall && successRate(record) + " de réussite",
  }[order];
  const played = overall ? data.history.filter(game => kindOf(game) === kind).length : 0;
  const scope = overall ? played + " partie" + plural(played) + " terminée" + plural(played) : byId[statsContract].label;
  pen.fillStyle = look.soft;
  font(30, 700);
  pen.letterSpacing = "6px";
  pen.fillText(leaders.length > 1 ? "EN TÊTE EX ÆQUO" : "EN TÊTE", 86, 250);
  pen.letterSpacing = "0px";
  pen.fillStyle = look.accent;
  const names = leaders.length > 3 ? leaders.length + " joueurs" : leaders.map(item => item.player.nickname).join(" & ");
  pen.fillText(shrink(names, 590, 190, 70, 800), 80, 420);
  pen.fillStyle = "#ffffff";
  font(64, 800, display);
  pen.fillText(lead, 84, 512);
  pen.fillStyle = look.soft;
  font(32, 500);
  pen.fillText(fit(scope + " · " + ranking.length + " joueur" + plural(ranking.length), 640), 86, 568);

  // Same columns as on the page; the one that decides the order stands out.
  const columns = overall
    ? [["wins", "Victoires", item => item.wins], ["points", "Points", item => signed(item.points), true], ["average", "Moyenne", average, true]]
    : [["wins", "Gagnés", item => item.wins], ["losses", "Perdus", item => item.losses], ["rate", "Réussite", successRate]];
  const edges = overall ? [636, 808, 980] : [610, 770, 980];
  panel(listTop, listHeight);
  columns.forEach(([id, label], index) => {
    pen.textAlign = "right";
    pen.fillStyle = id === order ? "#13211a" : "#55645b";
    font(28, id === order ? 800 : 550);
    pen.fillText(label, edges[index], listTop + 56);
  });
  ranking.forEach(({player, record}, index) => {
    const top = listTop + headHeight + index * 122;
    const middle = top + 61;
    separator(top);
    medal(ranks[index], middle);
    pen.textAlign = "left";
    pen.fillStyle = "#13211a";
    pen.fillText(shrink(player.nickname, 300, 48, 32, 750), 206, middle + 2);
    const count = overall ? record.games : record.attempts;
    pen.fillStyle = order === "games" ? "#13211a" : "#55645b";
    font(28, order === "games" ? 800 : 500);
    pen.fillText(count + (overall ? " partie" : " tentative") + plural(count), 206, middle + 38);
    pen.textAlign = "right";
    columns.forEach(([id, , show, points], column) => {
      pen.fillStyle = points ? tone(record.points) : "#13211a";
      const text = shrink(String(show(record)), column ? edges[column] - edges[column - 1] - 18 : 110, id === order ? 52 : 42, 28, id === order ? 800 : 500);
      pen.fillText(text, edges[column], middle + 17);
    });
  });
  return toFile("classement-" + (overall ? kind : statsContract) + ".png");
}
async function saveRankingImage() {
  try {
    await shareFonts();
    const file = await rankingImage();
    if (!file) throw Error("empty picture");
    // On iPhone and iPad only the share sheet can put a picture in Photos; it also offers to send it.
    const apple = "standalone" in navigator && window.matchMedia("(pointer: coarse)").matches;
    if (apple && navigator.canShare?.({files:[file]})) await navigator.share({files:[file]});
    else {
      downloadFile(file);
      tell("Image téléchargée.");
    }
  } catch (error) {
    if (error?.name !== "AbortError") tell("L’image n’a pas pu être créée.");
  }
}
function statisticsPage() {
  const {overall, order, kind, ranking, ranks} = currentRanking();
  const orders = overall
    ? [["wins","Victoires"],["points","Points"],["average","Moyenne"],["games","Parties"]]
    : [["wins","Gagnés"],["losses","Perdus"],["rate","Réussite"]];
  const measure = record => order === "rate" ? record.wins / record.attempts : order === "average" ? record.points / record.games : record[order];
  const show = record => order === "rate" ? successRate(record) : order === "average" ? average(record) : order === "points" ? signed(record.points) : String(record[order]);
  const top = Math.max(...ranking.map(item => Math.abs(measure(item.record)))) || 1;
  const count = record => overall ? record.games + " partie" + plural(record.games) : record.attempts + " tentative" + plural(record.attempts);
  // Everything the big number does not say.
  const details = record => (overall
    ? [order !== "games" && count(record), order !== "wins" && record.wins + " vict.", order !== "points" && signed(record.points) + " pts", order !== "average" && "moy. " + average(record)]
    : [count(record), order !== "wins" && record.wins + " gagné" + plural(record.wins), order !== "losses" && record.losses + " perdu" + plural(record.losses), order !== "rate" && successRate(record)]).filter(Boolean).join(", ");
  const leaders = ranking.filter((_, index) => ranks[index] === 1);
  const first = leaders[0]?.record;
  const many = first ? plural(Math.abs(measure(first))) : "";
  const unit = first && {wins:overall ? "victoire" + many : "contrat" + many + " gagné" + many, points:"point" + many, average:"de moyenne", games:"partie" + many,
    losses:"contrat" + many + " perdu" + many, rate:"de réussite"}[order];
  const names = leaders.length > 2 ? leaders.length + " joueurs" : leaders.map(item => item.player.nickname).join(" et ");
  return `<section class="screen"><header class="field" data-kind="${kind}">${gameArt(kind)}<div class="wrap narrow"><h1>Classements</h1>
      <div class="segmented" role="group" aria-label="Jeu">${["whist", "rikiki"].map(value => `<button aria-pressed="${kind === value}" data-action="stats-kind" data-value="${value}">${gameShape(value)}${gameNames[value]}</button>`).join("")}</div>
      ${first ? `<div class="leader"><p><strong style="--length:${names.length}">${escape(names)}</strong><span>${leaders.length > 1 ? "En tête ex æquo" : "En tête, " + count(first)}</span></p><p><strong style="--length:${show(first).length}">${show(first)}</strong><span>${unit}</span></p></div>` : ""}
    </div></header>
    <div class="wrap narrow section">
      ${kind === "whist" ? `<label class="select-pill"><span class="sr-only">Contrat</span><select id="stats-contract"><option value="all">Toutes les parties</option>${contracts.map(contract => `<option value="${contract.id}" ${statsContract === contract.id ? "selected" : ""}>${escape(contract.label)}</option>`).join("")}</select>${icon("down")}</label>` : ""}
      ${ranking.length ? `<div class="sorts" role="group" aria-label="Classer par">${orders.map(([value,label]) => `<button aria-pressed="${order === value}" data-action="stats-order" data-value="${value}">${label}</button>`).join("")}</div>
      <ol class="ranking" role="list">${ranking.map(({player, record}, index) => `<li><a href="/joueurs/${encodeURIComponent(player.id)}" data-action="view-player" data-value="${escape(player.id)}"><span class="rank">${ranks[index]}</span><span class="ranking-main"><span class="ranking-line"><strong>${escape(player.nickname)}</strong><small>${details(record)}</small></span><span class="meter"><i class="${measure(record) < 0 ? "is-negative" : ""}" style="width:${Math.abs(measure(record)) / top * 100}%"></i></span></span><strong class="ranking-value ${order === "points" || order === "average" ? color(record.points) : ""}">${show(record)}</strong></a></li>`).join("")}</ol>
      <p class="hint">${overall ? "Seules les parties terminées comptent. Une première place ex æquo est une victoire. La moyenne est le nombre de points par partie." : "Le taux de réussite porte uniquement sur les annonces de chaque joueur. Le nombre de tentatives permet de comparer leur expérience."}</p>
      <button class="btn secondary wide" data-action="save-ranking">${icon("download")}Télécharger l’image</button>`
      : overall ? empty(kind === "rikiki" ? "star" : "club","Aucune partie terminée","Le classement apparaîtra après la première partie terminée.") : empty("club","Aucune annonce pour ce contrat","Personne n’a encore tenté ce contrat.")}
    </div>
  </section>`;
}
function editPlayer(id = "") {
  const player = data.roster.find(item => item.id === id);
  showDialog(`${dialogHead(player ? "Modifier le pseudo" : "Nouveau joueur")}<form id="player-form">
    <div class="dialog-main"><input type="hidden" name="playerId" value="${escape(id)}"><label>Pseudo<input name="nickname" required maxlength="24" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Ex. KDE" value="${escape(player?.nickname ?? "")}"></label>
    <p class="hint">${player ? "Ses parties restent reliées à sa fiche. Son ancien pseudo permettra aussi de le retrouver." : "Le joueur pourra être sélectionné dans tes prochaines parties."}</p><p class="error" role="alert" hidden>Ce pseudo est déjà utilisé par un autre joueur.</p></div>
    <div class="dialog-actions"><button type="button" class="btn secondary" data-action="close">Annuler</button><button type="submit" class="btn primary">Enregistrer</button></div></form>`);
  dialog.querySelector('[name="nickname"]')?.focus();
}
function draftPlayerIds(names = draft.players) {
  return names.map((name,index) => {
    const selected = data.roster.find(player => player.id === draft.playerIds[index]);
    return selected && [selected.nickname,...selected.aliases].some(alias => playerKey(alias) === playerKey(name))
      ? selected.id : findPlayer(data.roster,name)?.id ?? null;
  });
}
function updateSuggestions(input) {
  const index = Number(input.name.slice(6));
  const list = app.querySelector("#player-suggestions-" + index);
  const selected = new Set(draftPlayerIds().filter((_,seat) => seat !== index));
  const matches = matchingPlayers(data.roster,input.value).filter(player => !selected.has(player.id) && playerKey(player.nickname) !== playerKey(input.value)).slice(0,4);
  list.innerHTML = matches.map(player => `<button type="button" role="option" aria-selected="false" data-action="select-player" data-value="${escape(player.id)}" data-seat="${index}"><strong>${escape(player.nickname)}</strong>${player.aliases.length ? `<small>${player.aliases.map(escape).join(", ")}</small>` : ""}</button>`).join("");
  list.hidden = !matches.length;
  input.setAttribute("aria-expanded",String(!!matches.length));
  if (matches.length) keepPlayerInputVisible();
}
const ruleValue = (contract, field) => data.overrides[contract.id]?.[field] ?? contract[field];
function ruleInput(items, fields, sign, label) {
  const name = items.map(item => item.id).join(",") + ":" + fields.join(",");
  const disabled = items[0].id === "piccolo" && !data.piccolo ? "disabled" : "";
  return `<label class="rule-input"><span aria-hidden="true">${sign}</span><input aria-label="${label}" type="number" min="0" max="9999" step="1" inputmode="numeric" required ${disabled} name="${name}" value="${ruleValue(items[0], fields[0])}"></label>`;
}
function ruleRow(contract) {
  const {label, target, bonus, id} = contract;
  // Winning a Duo 13 is always a capot, so its points are set on the capot row.
  const allTricks = target === 13 && contract.capot != null;
  const base = allTricks ? "<small>Voir capot</small>" : ruleInput([contract], ["win"], "+", label + ", Gagné");
  const loss = ruleInput([contract], ["loss"], "−", label + ", Perdu");
  const step = bonus == null ? "" : (allTricks ? "" : ruleInput([contract], ["bonus"], "+", label + ", Pli en plus")) +
    ruleInput([contract], ["penalty"], "−", label + ", Pli manquant");
  return `<tr class="${id === "piccolo" ? "piccolo-row" : ""}"><th scope="row">${label}</th><td>${base}</td><td><div class="rule-steps">${step}</div></td><td>${loss}</td></tr>`;
}
function capotRow(label, items) {
  return `<tr><th scope="row">${label}</th><td>${ruleInput(items, ["capot"], "+", label + ", Points")}</td><td colspan="2"><small>les 13 plis</small></td></tr>`;
}
function rules() {
  const duos = contracts.filter(contract => contract.mode === "duo");
  const duoCapots = duos.every(contract => ruleValue(contract, "capot") === ruleValue(duos[0], "capot"))
    ? capotRow("Capot", duos)
    : duos.map(contract => capotRow("Capot, " + contract.label, [contract])).join("");
  const rows = {
    duo:duos.map(ruleRow).join("") + duoCapots,
    solo:contracts.filter(contract => contract.mode === "solo").map(ruleRow).join(""),
    misery:[byId.small, byId.solo8small, byId.piccolo, byId.large, byId.largetrou].map(ruleRow).join(""),
    other:ruleRow(byId.trou) + capotRow("Capot sur trou", [byId.trou]) + [byId.ab9, byId.ab10, byId.ab11, byId.smallslam, byId.slam].map(ruleRow).join(""),
  };
  const notes = {
    duo:"Points de chaque joueur du duo.", solo:"Points du joueur seul. Les bonus s’arrêtent au huitième pli.",
    misery:"Points de chaque déclarant.", other:"Points du déclarant, ou de chaque joueur pour un trou.",
  };
  return `<form class="screen rule-list" id="rules-form" data-tab="${rulesTab}">
    <header class="field" data-kind="whist">${gameArt("whist")}<div class="wrap narrow"><div class="field-bar">${back("rules-back", "Retour")}</div><h1>Barème du whist</h1>
      <div class="segmented" role="group" aria-label="Contrats">${Object.entries(modes).map(([key, mode]) => `<button type="button" aria-pressed="${key === rulesTab}" data-action="rules-tab" data-value="${key}">${mode.name}</button>`).join("")}</div></div></header>
    <div class="wrap narrow section">
    ${Object.entries(rows).map(([key, body]) => `<div class="rule-group" data-group="${key}"><p class="hint">${notes[key]}</p>
      ${key === "misery" ? `<div class="switch-row"><label for="piccolo"><strong>Jouer le piccolo</strong><small>Contrat à exactement un pli.</small></label><input type="checkbox" role="switch" id="piccolo" name="piccolo" ${data.piccolo ? "checked" : ""}></div>` : ""}
      <table class="rule-table" aria-label="Points, ${modes[key].name}"><thead><tr><th scope="col"><span class="sr-only">Contrat</span></th><th scope="col">Gagné</th><th scope="col">Par pli</th><th scope="col">Perdu</th></tr></thead><tbody>${body}</tbody></table></div>`).join("")}
    <p class="hint">« Par pli » ajoute des points pour chaque pli en plus d’un contrat gagné, et en retire pour chaque pli manquant d’un contrat perdu. Le barème vaut pour tes prochaines parties.</p>
    </div>
    <div class="bottom"><div class="wrap narrow"><button class="btn primary" type="submit">Enregistrer</button><button class="btn secondary" type="button" data-action="reset-rules">Par défaut</button></div></div></form>`;
}
function showDialog(html) {
  if (!dialog.open) restoreFocus = document.activeElement;
  dialog.innerHTML = html;
  if (!dialog.open) dialog.showModal();
}
// The totals, from first to last, stay in view while a deal is being written down.
function standingStrip(game) {
  const sums = totals(game);
  const ranks = ranksFor(sums);
  const count = game.players.length;
  return `<ol class="standing" role="list" style="--columns:${count > 5 ? Math.ceil(count / 2) : count}" aria-label="Classement">${standing(sums).map(seat => `<li class="${game.rounds.length && ranks[seat] === 1 ? "is-first" : ""}"><span title="${escape(game.players[seat])}">${ordinal(ranks[seat])} ${escape(game.players[seat])}</span><strong>${signed(sums[seat])}</strong></li>`).join("")}</ol>`;
}
function dialogHead(title, note = "", extra = "") {
  return `<header class="dialog-head"><div><h2 id="dialog-title">${title}</h2>${note ? `<p>${note}</p>` : ""}</div><button class="dialog-close" data-action="close" aria-label="Fermer">×</button>${extra}</header>`;
}
function openMenu(title, items) {
  showDialog(`${dialogHead(title)}<div class="dialog-main menu">${items.filter(Boolean).map(([action, label, danger]) => `<button class="row-link${danger ? " danger" : ""}" data-action="${action}" data-value="${viewedPlayerId ?? ""}"><strong>${label}</strong>${icon("next")}</button>`).join("")}</div>`);
}
dialog.addEventListener("close", () => {
  if (restoreFocus?.isConnected) restoreFocus.focus();
  restoreFocus = null;
});
function ask(title, copy, action, label, dismissLabel = "Annuler") {
  showDialog(`${dialogHead(title)}<div class="dialog-main"><p class="body-copy">${copy}</p></div><div class="dialog-actions"><button class="btn secondary" data-action="close">${dismissLabel}</button><button class="btn primary" data-action="${action}">${label}</button></div>`);
}
function openScore(index = null) {
  const game = page === "archive" ? viewedGame : data.active;
  const round = index === null ? null : game?.rounds[index];
  if (!game || (index !== null && !round)) return;
  score = round && round.contract !== passedDeal ? {game, index, mode:byId[round.contract].mode, contract:round.contract, entries:round.entries.map(entry => ({...entry})), tricks:round.tricks, doubled:round.doubled, rules:{...round.rules}}
    : {game, index, mode:"duo", contract:null, entries:[], tricks:null, doubled:false, rules:null};
  if (byId[round?.contract]?.outcomeOnly) {
    score.entries = round.entries.map(entry => ({seat:entry.seat,
      won:declarationWon(byId[round.contract], entry, round.entries.length === 2 ? entry.tricks : round.tricks)}));
    score.tricks = null;
  }
  renderScore();
}
function scoreValues() {
  const game = score.game;
  const contract = byId[score.contract];
  if (!contract || score.entries.length < contract.players) return null;
  const individual = contract.target === 0 && score.entries.length === 2;
  if (contract.outcomeOnly) {
    if (score.entries.some(entry => typeof entry.won !== "boolean")) return null;
  } else if (individual) {
    if (score.entries.some(entry => entry.tricks === null)) return null;
    const count = score.entries.reduce((sum, entry) => sum + entry.tricks, 0);
    if (count > (contract.id === "small" ? 12 : 13)) return null;
  } else if (score.tricks === null) return null;
  return calculateRound(game, score.index ?? game.rounds.length, contract, score.entries, score.tricks, score.doubled, score.rules ?? game.overrides?.[contract.id]);
}
function trickPicker(selected, max, target, seat = "all") {
  return `<div class="tricks">${Array.from({length:max + 1}, (_, n) => `<button aria-label="${n} pli${plural(n)}${seat === "all" ? "" : " pour " + escape(score.game.players[seat])}" aria-pressed="${n === selected}" class="${n === target ? "target" : ""}" data-action="tricks" data-value="${n}" data-seat="${seat}">${n}</button>`).join("")}</div>`;
}
function outcomePicker(entry) {
  const name = escape(score.game.players[entry.seat]);
  return `<div class="trick-row"><p class="hint">${name}</p><div class="segmented outcome-picker" role="group" aria-label="Résultat de ${name}">${[true,false].map(won => `<button aria-pressed="${entry.won === won}" data-action="outcome" data-value="${Number(won)}" data-seat="${entry.seat}">${won ? "Gagné" : "Perdu"}</button>`).join("")}</div></div>`;
}
function scorePreview(game, index, values) {
  const {dead, seats} = rolesFor(game, index ?? game.rounds.length);
  const sums = totals(game);
  const replaced = game.rounds[index]?.values;
  return `<ul class="score-preview" role="list" style="--players:${game.players.length}" aria-label="Points de la donne et nouveaux totaux">${standing(sums).map(seat => {
    const name = escape(game.players[seat]);
    return `<li><span title="${name}">${name}</span><strong class="${color(values[seat])}">${seat === dead ? "mort" : !seats.includes(seat) ? '<span aria-label="absent">·</span>' : signed(values[seat])}</strong><small>${game.players.length < 5 ? "total " : ""}${signed(sums[seat] + values[seat] - (replaced?.[seat] ?? 0))}</small></li>`;
  }).join("")}</ul>`;
}
function renderScore() {
  const game = score.game;
  const contract = byId[score.contract];
  const index = score.index ?? game.rounds.length;
  const {dead, seats} = rolesFor(game, index);
  const values = scoreValues();
  const individual = contract?.target === 0 && score.entries.length === 2;
  const active = dialog.open ? document.activeElement : null;
  const focusData = active?.dataset ? {...active.dataset} : null;
  const scroll = dialog.scrollTop;
  const max = contract?.id === "small" ? 12 : 13;
  const entriesTotal = score.entries.reduce((sum, entry) => sum + (entry.tricks ?? 0), 0);
  const playerHint = contract?.multiple ? "un ou deux joueurs" : contract?.players === 2 ? "deux joueurs" : contract ? "un joueur" : "choisis d’abord le contrat";
  showDialog(`${dialogHead((score.index === null ? "Score du tour " : "Modifier le tour ") + (index + 1), roleLine(game, index), standingStrip(game))}
    <div class="dialog-main score-entry">
      <fieldset><legend>Contrat</legend><div class="segmented mode-tabs" role="group" aria-label="Famille de contrats">${Object.entries(modes).map(([key, mode]) => `<button aria-pressed="${key === score.mode}" data-action="mode" data-value="${key}">${mode.name}</button>`).join("")}</div>
      <div class="chips" data-mode="${score.mode}">${contracts.filter(item => item.mode === score.mode && (item.id !== "piccolo" || game.piccolo)).map(item => `<button aria-pressed="${item.id === score.contract}" data-action="contract" data-value="${item.id}">${item.label}</button>`).join("")}</div></fieldset>
      <fieldset><legend>Qui joue ? <small>${playerHint}</small></legend><div class="pick-players">
      ${seats.map(seat => [game.players[seat], seat]).map(([name, seat]) => seat === dead ? "" : `<button ${contract ? "" : "disabled"} aria-label="${escape(name)}" aria-pressed="${score.entries.some(entry => entry.seat === seat)}" data-action="player" data-value="${seat}">${avatar(seat)}<span class="pick-name">${escape(name)}</span></button>`).join("")}</div></fieldset>
      ${contract ? `<fieldset><legend>${contract.outcomeOnly ? "Résultat" : "Plis gagnés"}${contract.outcomeOnly || individual ? "" : ` <small>${contract.target} demandé${plural(contract.target)}</small>`}</legend>${contract.outcomeOnly
        ? (score.entries.length ? score.entries.map(outcomePicker).join("") : '<p class="hint">Sélectionne le ou les déclarants pour encoder leur résultat.</p>') : individual
        ? score.entries.map(entry => `<div class="trick-row"><p class="hint">${escape(game.players[entry.seat])}</p>${trickPicker(entry.tricks,max,0,entry.seat)}</div>`).join("")
        : trickPicker(score.tricks,max,contract.target)}
        ${!contract.outcomeOnly && individual && entriesTotal > max ? `<p class="error" role="alert">Le total des deux joueurs dépasse ${max} plis.</p>` : ""}
      </fieldset>` : ""}
      <div class="double-row"><span id="double-label">Donne doublée</span><div class="segmented" role="group" aria-labelledby="double-label">${[false,true].map(option => `<button aria-pressed="${score.doubled === option}" data-action="double" data-value="${Number(option)}">${option ? "Oui, ×2" : "Non"}</button>`).join("")}</div></div>
      ${game.rounds[score.index]?.contract === passedDeal ? "" : '<button class="text-action" data-action="pass-deal">Tout le monde passe</button>'}
      <p class="suit-order"><span>Ordre des couleurs</span><span class="suit-rank" role="img" aria-label="De la plus forte à la moins forte : cœur, carreau, trèfle, pique">${[["♥","Cœur",true],["♦","Carreau",true],["♣","Trèfle"],["♠","Pique"]].map(([suit, name, red]) => `<b class="${red ? "red-suit" : ""}">${suit}</b> ${name}`).join('<i aria-hidden="true">›</i>')}</span></p>
      ${score.index === null || !canRemoveRound(game) ? "" : `<button class="text-action danger" data-action="remove-round" data-value="${score.index}">Supprimer cette donne</button>`}
    </div>
    <div class="score-footer">
      ${values ? scorePreview(game, score.index, values) : ""}
      <button class="btn primary wide" data-action="confirm-score" ${values ? "" : "disabled"}>${icon("check")}${score.index === null ? "Enregistrer le score" : "Enregistrer"}</button>
    </div>`);
  if (focusData?.action) {
    const same = Array.from(dialog.querySelectorAll("[data-action]")).find(button =>
      button.dataset.action === focusData.action && button.dataset.value === focusData.value && button.dataset.seat === focusData.seat);
    same?.focus({preventScroll:true});
  }
  dialog.scrollTop = scroll;
}
// A finished game keeps at least one deal.
const canRemoveRound = game => game === data.active || game.rounds.length > 1;
function deleteRound(index) {
  const game = page === "archive" ? viewedGame : data.active;
  if (!game?.rounds[index] || !canRemoveRound(game)) return;
  const {rounds, plan, pending, lineups} = game;
  const screen = page;
  removeRound(game, index);
  save();
  dialog.close();
  render();
  tell("Donne supprimée.", {label:"Annuler", run() {
    // The notebook may have been replaced since, for example by another device.
    if (data.active !== game && !data.history.includes(game)) return tell("Cette partie a changé entre-temps.");
    Object.assign(game, {rounds, lineups}, plan && {plan}, pending && {pending});
    save();
    if (page === screen) render();
  }});
}
// At a five-player whist table, whoever sits out can leave or give up their chair before the next deal.
function chairCandidates(query = "") {
  const game = data.active;
  const ids = rolesFor(game, game.rounds.length).seats.map(seat => game.playerIds[seat]);
  const free = (query.trim() ? matchingPlayers(data.roster, query) : [...data.roster].sort((a, b) => a.nickname.localeCompare(b.nickname, "fr-BE")))
    .filter(player => !ids.includes(player.id));
  return free.slice(0, 8).map(player => `<button class="pill" type="button" data-action="chair-player" data-value="${escape(player.id)}">${escape(player.nickname)}</button>`).join("");
}
function openChair() {
  const game = data.active;
  const {dead, vacant} = rolesFor(game, game.rounds.length);
  if (dead === null && !vacant) return;
  const name = dead === null ? "" : escape(game.players[dead]);
  showDialog(`${dialogHead(name ? name + " fait le mort" : "Cinquième joueur", name ? "Ses points restent dans la partie." : "Il prend la chaise libre dès la prochaine donne.")}<form id="chair-form">
    <div class="dialog-main">${name ? `<button class="btn secondary" type="button" data-action="chair-leave">${icon("out")}${name} part, on continue à 4</button>` : ""}
    <label>${name ? "Ou quelqu’un prend sa place" : "Qui arrive ?"}<input name="nickname" required maxlength="24" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" placeholder="Pseudo du joueur"></label>
    <div class="pills" id="chair-candidates">${chairCandidates()}</div>
    <p class="hint">Un nouveau joueur commence à 0. Quelqu’un qui revient retrouve ses points.</p>
    <p class="error" role="alert" hidden>Ce joueur est déjà à table.</p></div>
    <div class="dialog-actions"><button type="button" class="btn secondary" data-action="close">Annuler</button><button type="submit" class="btn primary">${name ? "Remplacer" : "Ajouter"}</button></div></form>`);
}
function takeChair(nickname = null) {
  const game = data.active;
  const {dead, seats, vacant} = rolesFor(game, game.rounds.length);
  if (dead === null && !vacant) return dialog.close();
  if (nickname !== null) {
    const known = findPlayer(data.roster, nickname);
    if (!nickname || seats.some(seat => game.playerIds[seat] === known?.id || playerKey(game.players[seat]) === playerKey(nickname))) {
      dialog.querySelector(".error").hidden = false;
      return;
    }
  }
  const {players, playerIds, dealer, rounds, lineups} = game;
  const roster = [...data.roster];
  const joining = nickname === null ? null : registerPlayer(data.roster, nickname, data);
  changeChair(game, dead, joining);
  save();
  dialog.close();
  render();
  const left = dead === null ? "" : game.players[dead];
  tell(!joining ? `${left} quitte la partie, vous continuez à 4.` : left ? `${joining.nickname} remplace ${left}.` : `${joining.nickname} rejoint la partie.`, {label:"Annuler", run() {
    if (data.active !== game) return tell("Cette partie a changé entre-temps.");
    Object.assign(game, {players, playerIds, dealer, rounds, lineups});
    data.roster = roster;
    save();
    if (page === "board") render();
  }});
}
dialog.addEventListener("input", event => {
  if (event.target.form?.id !== "chair-form") return;
  dialog.querySelector(".error").hidden = true;
  dialog.querySelector("#chair-candidates").innerHTML = chairCandidates(event.target.value);
});
function openRikiki(phase, index = null) {
  const game = page === "archive" ? viewedGame : data.active;
  if (game?.type !== "rikiki") return;
  const round = index === null ? null : game.rounds[index];
  const at = index ?? game.rounds.length;
  const cards = round?.cards ?? game.plan[at];
  if ((index !== null && !round) || cards == null || (phase === "tricks" && !game.pending)) return;
  const blank = game.players.map(() => null);
  rikiki = {game, index, phase, cards, at, values:null, auto:new Set(),
    trump:round?.trump ?? game.pending?.trump ?? null,
    bids:[...(round?.bids ?? game.pending?.bids ?? blank)], tricks:[...(round?.tricks ?? blank)]};
  renderRikiki();
  dialog.scrollTop = 0;
}
// Tricks always add up to the cards dealt, so fill in every number that is no longer a choice.
function settleTricks(changed) {
  const {tricks, cards} = rikiki;
  rikiki.auto.delete(changed);
  // At a table of two, one player's tricks always decide the other's.
  if (tricks.length === 2) rikiki.auto = new Set([1 - changed]);
  const open = tricks.map((_, seat) => seat).filter(seat => tricks[seat] === null || rikiki.auto.has(seat));
  const left = cards - tricks.reduce((total, value, seat) => total + (open.includes(seat) ? 0 : value), 0);
  rikiki.auto = new Set();
  for (const seat of open) {
    const forced = left === 0 ? 0 : open.length === 1 && left > 0 ? left : null;
    tricks[seat] = forced;
    if (forced !== null) rikiki.auto.add(seat);
  }
}
function rikikiPicker(kind, seat, selected, max, target, closed = null) {
  const action = kind === "bids" ? "rk-bid" : "rk-made";
  const who = escape(rikiki.game.players[seat]);
  // A long row of numbers stops being readable past a normal hand; step instead.
  if (max > 13) {
    // Step over the number closed to the dealer.
    const less = (selected ?? 0) - 1 - Number((selected ?? 0) - 1 === closed);
    const more = (selected ?? -1) + 1 + Number((selected ?? -1) + 1 === closed);
    return `<div class="stepper">
    <button aria-label="Un de moins pour ${who}" data-action="${action}" data-step="-1" data-value="${less}" data-seat="${seat}" ${less < 0 ? "disabled" : ""}>−</button>
    <output>${selected ?? "–"}</output>
    <button aria-label="Un de plus pour ${who}" data-action="${action}" data-step="1" data-value="${more}" data-seat="${seat}" ${more > max ? "disabled" : ""}>+</button></div>`;
  }
  return `<div class="tricks">${Array.from({length:max + 1}, (_, n) => `<button aria-label="${n} pli${plural(n)} pour ${who}${n === closed ? ", interdit au donneur" : ""}" aria-pressed="${n === selected}" class="${n === target ? "target" : ""}${n === closed ? " closed" : ""}" data-action="${action}" data-value="${n}" data-seat="${seat}" ${n === closed ? "disabled" : ""}>${n}</button>`).join("")}</div>`;
}
function renderRikiki() {
  const {game, phase, cards, at, bids, tricks} = rikiki;
  const {dealer, first} = rolesFor(game, at);
  const sums = totals(game);
  const count = game.players.length;
  const order = game.players.map((_, offset) => (first + offset) % count);
  const sum = list => list.reduce((total, value) => total + (value ?? 0), 0);
  const filled = list => list.every(value => value !== null);
  const showBids = phase !== "tricks";
  const showTricks = phase !== "bids";
  const hooked = game.hook && filled(bids) && sum(bids) === cards;
  const tricksDone = filled(tricks) && sum(tricks) === cards;
  const ready = (!showBids || (filled(bids) && !hooked)) && (!showTricks || tricksDone);
  rikiki.values = showTricks && ready && filled(bids) ? game.players.map((_, seat) => rikikiPoints(bids[seat], tricks[seat], game.rules)) : null;
  // Once the others have spoken, tell the dealer which number is closed to them.
  const others = bids.filter((_, seat) => seat !== dealer);
  const closed = game.hook && showBids && filled(others) && cards - sum(others) >= 0 ? cards - sum(others) : null;
  // A number chosen before the others spoke may have become the closed one.
  // With steppers the others only pass through it, so the dealer's number stays and the message explains.
  if (closed !== null && bids[dealer] === closed && cards <= 13) bids[dealer] = null;
  // With a single card, the closed number leaves the dealer only one thing to say.
  if (closed !== null && cards === 1) bids[dealer] = 1 - closed;
  const warning = closed === null ? "" : ", ne peut pas dire " + closed;
  const active = dialog.open ? document.activeElement : null;
  const focusData = active?.dataset ? {...active.dataset} : null;
  const scroll = dialog.scrollTop;
  const title = (phase === "bids" ? "Annonces, donne " : phase === "tricks" ? "Plis de la donne " : "Modifier la donne ") + (at + 1);
  const problems = [];
  if (showBids && hooked) problems.push("Le total des annonces ne peut pas être égal au nombre de cartes : le donneur doit changer la sienne.");
  if (showTricks && sum(tricks) > cards) problems.push("Le total des plis dépasse " + cards + ".");
  else if (showTricks && filled(tricks) && !tricksDone) problems.push("Le total des plis doit faire " + cards + ".");
  showDialog(`${dialogHead(title, `${cards} carte${plural(cards)}${cards > 1 ? " chacun" : ""}${!showBids && rikiki.trump ? ", " + trumpLabel(rikiki.trump) : ""}. ${escape(game.players[dealer])} distribue.`, standingStrip(game))}
    <div class="dialog-main score-entry">
      ${showBids ? `<fieldset class="trump-row"><legend>Atout</legend><div class="trumps">${trumps.map(([value, label]) => `<button aria-label="${label}" aria-pressed="${rikiki.trump === value}" class="${["♥", "♦"].includes(value) ? "red-suit" : ""}" data-action="rk-trump" data-value="${value}">${value === "none" ? "Sans" : shape({"♥":"heart", "♦":"diamond", "♣":"club", "♠":"spade"}[value])}</button>`).join("")}</div></fieldset>` : ""}
      <h3 class="${phase === "edit" ? "legend" : "sr-only"}">${phase === "bids" ? "Combien de plis ?" : phase === "tricks" ? "Plis faits" : "Annonces et plis faits"}</h3>
      ${order.map(seat => `<div class="rikiki-row"><p class="rikiki-name">${avatar(seat)}<strong>${escape(game.players[seat])}</strong><small>${seat === dealer ? "Donneur" + warning : seat === first ? "Parle en premier" : ""}${phase === "tricks" ? (seat === dealer || seat === first ? ", " : "") + "a annoncé " + bids[seat] : ""}</small></p>
        ${showBids ? (phase === "edit" ? '<small class="rikiki-label">Annonce</small>' : "") + rikikiPicker("bids", seat, bids[seat], cards, null, seat === dealer ? closed : null) : ""}
        ${showTricks ? (phase === "edit" ? '<small class="rikiki-label">Plis faits</small>' : "") + rikikiPicker("tricks", seat, tricks[seat], cards, bids[seat]) : ""}
      </div>`).join("")}
      ${rikiki.index === null || !canRemoveRound(game) ? "" : `<button class="text-action danger" data-action="remove-round" data-value="${rikiki.index}">Supprimer cette donne</button>`}
    </div>
    <div class="score-footer">
      ${problems.map(text => `<p class="error" role="alert">${text}</p>`).join("")}
      ${rikiki.values ? scorePreview(game, rikiki.index, rikiki.values) : ""}
      <div class="score-confirm"><p>${showBids ? `<strong>${sum(bids)} annoncé${plural(sum(bids))}</strong>` : ""}${showTricks ? `<strong>${sum(tricks)} pli${plural(sum(tricks))}</strong>` : ""}<span>pour ${cards} carte${plural(cards)}</span></p><button class="btn primary" data-action="rk-confirm" ${ready ? "" : "disabled"}>${icon("check")}${phase === "edit" ? "Enregistrer" : "Valider"}</button></div>
    </div>`);
  if (focusData?.action) {
    const same = Array.from(dialog.querySelectorAll("[data-action]")).find(button =>
      button.dataset.action === focusData.action && button.dataset.seat === focusData.seat &&
      (focusData.step ? button.dataset.step === focusData.step : button.dataset.value === focusData.value));
    if (same && !same.disabled) same.focus({preventScroll:true});
  }
  dialog.scrollTop = scroll;
}
function recordRikiki() {
  const {game, index, phase, cards, bids, tricks, values} = rikiki;
  const live = page === "board";
  if (phase === "bids") {
    game.pending = {bids:[...bids], ...(rikiki.trump ? {trump:rikiki.trump} : {})};
    save();
    render();
    tell("Annonces notées. Bonne donne !");
    // The tricks come next: keep the window open on them instead of asking for another tap.
    if (live) openRikiki("tricks");
    else dialog.close();
    return;
  }
  if (!values) return;
  const before = totals(game);
  const round = {cards, bids:[...bids], tricks:[...tricks], values, ...(rikiki.trump ? {trump:rikiki.trump} : {})};
  const dealer = game.rounds[index]?.dealer;
  if (dealer != null) round.dealer = dealer;
  if (index === null) {
    game.rounds.push(round);
    delete game.pending;
  } else game.rounds[index] = round;
  save();
  render();
  tell(index === null ? "C’est noté !" : "Voilà, c’est corrigé.");
  // The next deal starts with its announcements: open them without another tap.
  if (index === null && live && game.rounds.length < game.plan.length) openRikiki("bids");
  else {
    dialog.close();
    animateScoreChanges(before, totals(game));
  }
}
function validNames(names, kind = "whist") {
  return (playerCounts[kind] ?? playerCounts.whist).includes(names?.length) && names.every(name => name.trim()) &&
    new Set(names.map(name => findPlayer(data.roster,name)?.id ?? "name:" + playerKey(name))).size === names.length;
}
function makeDraft(names, ids = []) {
  // An empty table opens on the game played last time.
  const blank = !names;
  names ??= ["", "", "", ""];
  const players = names.map((name,index) => data.roster.find(player => player.id === ids[index]) ?? findPlayer(data.roster,name));
  return {players:names.map((name,index) => players[index]?.nickname ?? name),playerIds:players.map(player => player?.id ?? null), dealer:0,
    type:blank ? data.lastType ?? "whist" : playerCounts.whist.includes(names.length) ? "whist" : "rikiki"};
}
function newDraft(names, ids) {
  draft = makeDraft(names,ids);
  swap = null;
  go("setup");
}
function changePlayer(seat) {
  const contract = byId[score.contract];
  const existing = score.entries.find(entry => entry.seat === seat);
  if (existing) {
    score.entries = score.entries.filter(entry => entry !== existing);
    if (contract.target === 0 && score.entries.length === 1) score.tricks = score.entries[0].tricks;
  } else if (contract.players === 1 && !contract.multiple) {
    score.entries = [{seat, tricks:null}];
  } else if (score.entries.length < 2) {
    if (contract.target === 0 && score.entries.length === 1) score.entries[0].tricks = score.tricks;
    score.entries.push({seat, tricks:null});
  }
}
function animateScoreChanges(before, after) {
  if (reducedMotion.matches || !window.requestAnimationFrame) return;
  app.querySelectorAll(".tile-score").forEach(label => {
    const seat = Number(label.dataset.seat);
    if (before[seat] === after[seat]) return;
    label.animate?.([{transform:"scale(1)"},{transform:"scale(1.13)",offset:.45},{transform:"scale(1)"}],
      {duration:380,easing:"ease-out"});
    const start = performance.now();
    function tick(now) {
      if (!label.isConnected) return;
      const progress = Math.min(1, (now - start) / 360);
      label.textContent = signed(Math.round(before[seat] + (after[seat] - before[seat]) * progress));
      if (progress < 1) window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  });
}
function celebrateGame() {
  if (reducedMotion.matches) return;
  const burst = document.createElement("div");
  burst.className = "suit-burst";
  burst.setAttribute("aria-hidden", "true");
  for (let index = 0; index < 15; index++) {
    const piece = document.createElement("span");
    piece.textContent = suits[index % 4];
    piece.style.setProperty("--left", 8 + index * 6 + "%");
    piece.style.setProperty("--delay", (index % 5) * 45 + "ms");
    piece.style.setProperty("--spin", (index % 2 ? -1 : 1) * (55 + index * 12) + "deg");
    burst.append(piece);
  }
  document.body.append(burst);
  setTimeout(() => burst.remove(), 1600);
}
function recordScore(passed = false) {
  const values = passed ? null : scoreValues();
  if (!passed && !values) return;
  const {game, index, contract, entries, tricks, doubled} = score;
  const before = totals(game);
  const rules = {...(score.rules ?? game.overrides?.[contract])};
  const round = passed ? passedRound(game)
    : {contract, entries, tricks:byId[contract].target === 0 && entries.length === 2 ? null : tricks, doubled, rules, values};
  const dealer = game.rounds[index]?.dealer;
  if (dealer != null) round.dealer = dealer;
  if (index === null) game.rounds.push(round);
  else game.rounds[index] = round;
  save();
  dialog.close();
  render();
  animateScoreChanges(before, totals(game));
  const button = app.querySelector(index === null ? '[data-action="add-score"]' : '[data-action="edit-score"][data-value="' + index + '"]');
  button?.focus({preventScroll:true});
  if (index === null) button?.scrollIntoView({block:"nearest"});
  tell(index !== null ? "Voilà, c’est corrigé." : passed ? "Donne passée, le donneur change." : "C’est noté !");
}
function launchGame(announce = true) {
  const playerIds = draftPlayerIds().map((id,index) => id ?? registerPlayer(data.roster,draft.players[index],data).id);
  if (draft.type === "rikiki") {
    const {dealer, min, max, shape, success, trick, miss, hook} = draft.rikiki;
    data.active = {type:"rikiki", players:[...draft.players], playerIds, dealer, rounds:[], scoringVersion:2, overrides:{}, piccolo:false,
      plan:rikikiPlan(min, max, shape), rules:{success, trick, miss}, hook, settings:{...draft.rikiki}};
    data.rikikiSettings = {...draft.rikiki};
  } else data.active = {players:[...draft.players], playerIds, dealer:draft.dealer, rounds:[], scoringVersion:2, overrides:data.overrides, piccolo:data.piccolo};
  data.last = [...draft.players];
  data.lastPlayerIds = [...playerIds];
  data.lastType = draft.type ?? "whist";
  draft = null;
  save();
  if (dialog.open) dialog.close();
  go("board");
  if (announce && data.active.type === "rikiki") openRikiki("bids");
}
const undo = (restore, next) => ({label:"Annuler", run() {
  restore();
  save();
  go(next);
}});
let pendingImport = null;
function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const download = document.createElement("a");
  download.href = url;
  download.download = file.name;
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function exportData() {
  const text = JSON.stringify(data, null, 2);
  const name = "carnet-whist-" + new Date().toISOString().slice(0, 10) + ".json";
  const file = new File([text], name, {type:"application/json"});
  try {
    // An installed iPhone app cannot download; it hands the file to the share sheet instead.
    if (window.matchMedia("(display-mode: standalone)").matches && navigator.canShare?.({files:[file]})) {
      await navigator.share({files:[file]});
      return;
    }
  } catch (error) {
    if (error?.name === "AbortError") return;
  }
  downloadFile(file);
}
const counts = state => state.history.length + " partie" + plural(state.history.length) + " et " + (state.roster?.length ?? 0) + " joueur" + plural(state.roster?.length ?? 0);
function openBackup() {
  showDialog(`${dialogHead("Sauvegarde")}<div class="dialog-main share-link">
    <p class="body-copy">Ton carnet contient ${counts(data)}. Exporte-le de temps en temps : le fichier permet de tout retrouver, ici ou sur un autre appareil.</p>
    <button class="btn primary" type="button" data-action="export-data">Exporter le carnet</button>
    <label class="btn secondary import-file">Importer une sauvegarde<input type="file" id="import-file" accept="application/json,.json"></label>
    <p class="hint">L’import remplace tout le carnet actuel. Tu pourras annuler juste après.</p>
    <p class="error" id="import-error" role="alert" hidden>Ce fichier n’est pas une sauvegarde du carnet.</p></div>`);
}
const validGame = game => Array.isArray(game?.players) && Array.isArray(game.rounds) && game.rounds.every(round => Array.isArray(round?.values));
dialog.addEventListener("change", async event => {
  if (event.target.id !== "import-file" || !event.target.files[0]) return;
  let snapshot = null;
  try { snapshot = JSON.parse(await event.target.files[0].text()); } catch {}
  const valid = snapshot && Array.isArray(snapshot.history) && snapshot.history.every(validGame) &&
    (snapshot.active == null || validGame(snapshot.active)) && (snapshot.roster == null || Array.isArray(snapshot.roster)) &&
    (snapshot.groups == null || Array.isArray(snapshot.groups));
  if (!valid) {
    dialog.querySelector("#import-error").hidden = false;
    return;
  }
  pendingImport = snapshot;
  ask("Remplacer le carnet ?", "La sauvegarde contient " + counts(snapshot) + ". Elle remplacera le carnet actuel, qui contient " + counts(data) + ".", "confirm-import", "Remplacer le carnet");
});
const followButton = () => document.querySelector('[data-account="follow"]');
// Draws the screen again and keeps the keyboard focus on the button that changed it.
function refocus(action, value) {
  render();
  app.querySelector(`[data-action="${action}"][data-value="${value}"]`)?.focus({preventScroll:true});
}
function showRules(tab) {
  rulesTab = tab;
  app.querySelector("#rules-form").dataset.tab = tab;
  app.querySelectorAll('[data-action="rules-tab"]').forEach(button => button.setAttribute("aria-pressed", button.dataset.value === tab));
}
// A field left empty in a hidden group would block the form without a word: show its group.
app.addEventListener("invalid", event => {
  const group = event.target.closest?.(".rule-group");
  if (group && group.dataset.group !== rulesTab) showRules(group.dataset.group);
}, true);
const actions = {
  home() { draft = null; go("home"); },
  new(kind) { newDraft(); if (kind) { draft.type = kind; render(); } },
  resume() { go("board"); },
  history() { go("history"); },
  "view-game"(id) { viewedGame = data.history.find(game => game.id === id); go("archive"); },
  settings() { draft = null; go("settings"); },
  "ranking-of"(kind) { statsContract = kind === "rikiki" ? "rikiki" : "all"; go("statistics"); },
  "stats-kind"(kind) { statsContract = kind === "rikiki" ? "rikiki" : "all"; refocus("stats-kind", kind); },
  "stats-order"(order) {
    if (["all", "rikiki"].includes(statsContract)) overallOrder = order;
    else statsOrder = order;
    refocus("stats-order", order);
  },
  "history-type"(type) { historyType = type; refocus("history-type", type); },
  "rules-tab"(tab) { showRules(tab); },
  "game-menu"() {
    const finished = page === "archive";
    // The follow link belongs to the signed-in account; its button lives with the account controls.
    const roles = finished || data.active.type === "rikiki" ? null : rolesFor(data.active, data.active.rounds.length);
    openMenu("Options", finished ? [["delete-game", "Supprimer la partie", true]] : [
      roles && roles.dead !== null && ["chair", escape(data.active.players[roles.dead]) + " fait le mort : départ ou remplacement"],
      roles?.vacant && ["chair", "Ajouter un cinquième joueur"],
      followButton() && ["follow-link", "Lien de suivi en direct"],
      data.active.type === "rikiki" ? null : ["rules", "Barème"], ["help", "Comment jouer"],
      data.active.pending && data.active.rounds.length && ["finish", "Terminer sans jouer cette donne"],
      ["cancel-game", "Annuler la partie", true]]);
  },
  "player-menu"() { openMenu("Options", [["edit-player", "Modifier le pseudo"], ["delete-player", "Supprimer le joueur", true]]); },
  chair() { openChair(); },
  "chair-leave"() { takeChair(); },
  "chair-player"(id) { takeChair(data.roster.find(player => player.id === id).nickname); },
  "follow-link"() { followButton()?.click(); },
  rules() { if (dialog.open) dialog.close(); if (page !== "rules") fromRules = page; go("rules"); },
  help() { if (dialog.open) dialog.close(); if (page !== "help") fromHelp = page; go("help"); },
  "help-back"() { go(["setup", "rikiki", "table"].includes(fromHelp) && !draft ? "home" : fromHelp === "archive" && !viewedGame ? "history" : fromHelp); },
  "rk-trump"(value) { rikiki.trump = rikiki.trump === value ? null : value; renderRikiki(); },
  "rules-back"() { go(fromRules); },
  "reset-rules"() { ask("Rétablir le barème ?", "Les nouvelles parties utiliseront le barème par défaut.", "confirm-reset", "Rétablir"); },
  "confirm-reset"() { data.overrides = {}; data.piccolo = false; save(); dialog.close(); render(); tell("Barème rétabli."); },
  setup() { swap = null; go("setup"); },
  dealer(value) { draft.dealer = Number(value); window.history.replaceState({draft}, ""); render(); app.querySelector('[data-action="dealer"][data-value="' + value + '"]')?.focus(); },
  swap(value) {
    const seat = Number(value);
    if (swap === null) swap = seat;
    else {
      if (swap !== seat) {
        [draft.players[swap], draft.players[seat]] = [draft.players[seat], draft.players[swap]];
        [draft.playerIds[swap], draft.playerIds[seat]] = [draft.playerIds[seat], draft.playerIds[swap]];
      }
      swap = null;
    }
    window.history.replaceState({draft}, "");
    render();
    app.querySelector('[data-action="swap"][data-value="' + value + '"]')?.focus();
  },
  start() {
    if (data.active) ask("Remplacer la partie en cours ?", "Cette action efface les donnes de la partie en cours. Tu pourras annuler juste après.", "confirm-start", "Remplacer et lancer");
    else launchGame();
  },
  "confirm-start"() {
    const before = {active:data.active, last:data.last, lastPlayerIds:data.lastPlayerIds, lastType:data.lastType, rikikiSettings:data.rikikiSettings};
    // An open window would cover the message, so the first announcements wait for a tap here.
    launchGame(false);
    tell("Partie remplacée.", undo(() => { Object.assign(data, before); }, "board"));
  },
  groups() { go("groups"); },
  players() { go("players"); },
  "view-player"(id) { viewedPlayerId = id; go("profile"); },
  statistics() { go("statistics"); },
  "new-player"() { editPlayer(); },
  "edit-player"(id) { editPlayer(id); },
  "delete-player"(id) {
    playerToDelete = id;
    const player = data.roster.find(item => item.id === id);
    ask("Supprimer " + escape(player.nickname) + " ?", "Ce joueur sera retiré du répertoire, des suggestions et des classements. Ses anciennes parties resteront consultables. Si tu le recrées avec le même pseudo, il retrouvera ses statistiques.", "confirm-delete-player", "Supprimer le joueur");
  },
  "confirm-delete-player"() {
    const before = data.roster;
    data.roster = data.roster.filter(player => player.id !== playerToDelete);
    playerToDelete = null;
    viewedPlayerId = null;
    save();
    dialog.close();
    go("players");
    tell("Joueur supprimé du répertoire.", undo(() => { data.roster = before; }, "players"));
  },
  "clear-players"() {
    ask("Vider le répertoire ?", "Toutes les fiches joueurs seront retirées du répertoire, des suggestions et des classements. Les anciennes parties et leurs scores resteront consultables.", "confirm-clear-players", "Vider le répertoire");
  },
  "confirm-clear-players"() {
    const before = data.roster;
    data.roster = [];
    viewedPlayerId = null;
    save();
    dialog.close();
    go("players");
    tell("Le répertoire est vide.", undo(() => { data.roster = before; }, "players"));
  },
  "select-player"(id,seat) {
    const index = Number(seat);
    const player = data.roster.find(item => item.id === id);
    draft.players[index] = player.nickname;
    draft.playerIds[index] = player.id;
    const input = app.querySelector('[name="player' + index + '"]');
    input.value = player.nickname;
    app.querySelector("#player-suggestions-" + index).hidden = true;
    input.setAttribute("aria-expanded","false");
    input.focus({preventScroll:true});
  },
  "use-group"(value) {
    const group = data.groups[Number(value)];
    draft = makeDraft(group.players, group.playerIds);
    draft.type = groupKind(group);
    swap = null;
    go("setup");
  },
  "last-group"() {
    draft = makeDraft(data.last, data.lastPlayerIds);
    draft.type = data.lastType ?? draft.type;
    swap = null;
    go("setup");
  },
  "delete-group"(value) {
    const before = data.groups;
    data.groups = data.groups.filter((_, index) => index !== Number(value));
    save();
    render();
    tell("Groupe supprimé.", undo(() => { data.groups = before; }, "groups"));
  },
  "rename-group"(value) { actions["save-group"](Number(value)); },
  "save-group"(index = null) {
    groupToRename = typeof index === "number" ? index : null;
    const current = groupToRename === null ? "" : data.groups[groupToRename].name;
    showDialog(`${dialogHead(groupToRename === null ? "Enregistrer un groupe" : "Renommer le groupe")}<form id="group-form">
      <div class="dialog-main"><label>Nom du groupe<input name="group" required maxlength="32" autofocus placeholder="Ex. La table du vendredi" value="${escape(current)}"></label><p class="error" hidden>Choisis un nom de groupe différent.</p></div>
      <div class="dialog-actions"><button class="btn secondary" data-action="close" type="button">Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div></form>`);
  },
  "add-score"() { openScore(); },
  "rk-bids"() { openRikiki("bids"); },
  "rk-tricks"() { openRikiki("tricks"); },
  "rk-edit"(value) { openRikiki("edit", Number(value)); },
  "rk-bid"(value, seat) { rikiki.bids[Number(seat)] = Number(value); renderRikiki(); },
  "rk-made"(value, seat) {
    rikiki.tricks[Number(seat)] = Number(value);
    settleTricks(Number(seat));
    renderRikiki();
  },
  "rk-confirm"() { recordRikiki(); },
  "edit-score"(value) { openScore(Number(value)); },
  close() { dialog.close(); },
  mode(value) {
    if (value === score.mode) return;
    Object.assign(score, {mode:value, contract:null, entries:[], tricks:null, rules:null});
    renderScore();
  },
  contract(value) {
    if (value === score.contract) return;
    Object.assign(score, {contract:value, entries:[], tricks:null, rules:null});
    renderScore();
  },
  player(value) { changePlayer(Number(value)); renderScore(); },
  outcome(value, seat) {
    score.entries.find(entry => entry.seat === Number(seat)).won = value === "1";
    renderScore();
  },
  tricks(value, seat) {
    if (seat === "all") score.tricks = Number(value);
    else score.entries.find(entry => entry.seat === Number(seat)).tricks = Number(value);
    renderScore();
  },
  double(value) { score.doubled = value === "1"; renderScore(); },
  "confirm-score"() { recordScore(); },
  "pass-deal"() { recordScore(true); },
  "remove-round"(value) { deleteRound(Number(value)); },
  "cancel-game"() {
    ask("Annuler la partie ?", "Cette partie et ses scores seront effacés.", "confirm-cancel-game", "Oui, annuler la partie", "Garder la partie");
  },
  "confirm-cancel-game"() {
    if (page !== "board" || !data.active) return;
    const before = data.active;
    data.active = null;
    save();
    dialog.close();
    go("home", true);
    tell("Partie annulée.", undo(() => { data.active ??= before; }, "board"));
  },
  "save-ranking"() { void saveRankingImage(); },
  "share-game"() { if (viewedGame) void shareGame(viewedGame); },
  reload() { window.location.reload(); },
  "export-data"() { void exportData(); },
  "confirm-import"() {
    const before = data;
    try {
      const {_supabase, ...snapshot} = pendingImport;
      data = normalize(snapshot);
    } catch {
      data = before;
      dialog.close();
      tell("Cette sauvegarde est illisible.");
      return;
    }
    pendingImport = null;
    draft = null;
    score = null;
    save();
    dialog.close();
    go("home");
    tell("Carnet importé.", undo(() => { data = before; }, "home"));
  },
  // Same players, same game, same settings: straight back to the names to start again.
  rematch() {
    const game = viewedGame;
    if (!game) return;
    // Whoever left along the way is not at the table any more.
    const {seats} = rolesFor(game, game.rounds.length);
    draft = makeDraft(seats.map(seat => game.players[seat]), seats.map(seat => game.playerIds[seat]));
    draft.type = game.type ?? "whist";
    if (game.settings) draft.rikiki = {...game.settings, dealer:(game.settings.dealer + 1) % game.players.length};
    swap = null;
    go("setup");
  },
  "delete-game"() {
    ask("Supprimer cette partie ?", "Elle sera retirée de l’historique, des fiches joueurs et des classements. Cette action est définitive.", "confirm-delete-game", "Supprimer la partie", "Garder la partie");
  },
  "confirm-delete-game"() {
    if (page !== "archive" || !viewedGame) return;
    const before = data.history;
    data.history = data.history.filter(game => game !== viewedGame);
    viewedGame = null;
    save();
    dialog.close();
    go("history", true);
    tell("Partie supprimée.", undo(() => { data.history = before; }, "history"));
  },
  finish() { ask("Terminer la partie ?", "Les scores et les donnes seront consultables dans l’historique.", "confirm-finish", "Terminer la partie"); },
  "confirm-finish"() {
    const {pending, ...played} = data.active;
    viewedGame = {...played, id:crypto.randomUUID(), finished:Date.now()};
    data.history.unshift(viewedGame);
    data.active = null;
    save();
    dialog.close();
    go("archive");
    celebrateGame();
  },
};
document.addEventListener("click", event => {
  const control = event.target.closest("button[data-action],a[data-action]");
  if (!control || control.disabled || event.defaultPrevented) return;
  if (control.tagName === "A") {
    if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
  }
  if (viewer) return;
  actions[control.dataset.action]?.(control.dataset.value, control.dataset.seat);
});

const compactSetup = window.matchMedia("(max-width:650px)");
let playerFocusTimer;
function keepPlayerInputVisible() {
  if (!compactSetup.matches || !document.activeElement?.matches(".player-name")) return;
  clearTimeout(playerFocusTimer);
  playerFocusTimer = setTimeout(() => {
    const input = document.activeElement;
    if (!compactSetup.matches || !input?.matches(".player-name")) return;

    // Put the player's card at the top of what the keyboard leaves visible,
    // so the suggestions under the field are never hidden behind the keys.
    const offset = window.visualViewport?.offsetTop ?? 0;
    const top = (input.closest(".player-input") ?? input).getBoundingClientRect().top - offset;
    if (top >= 6 && top <= 28) return;
    window.scrollBy(0, top - 10);
  }, 90);
}
app.addEventListener("focusin", keepPlayerInputVisible);
app.addEventListener("focusin", event => {
  if (event.target.matches(".player-name")) updateSuggestions(event.target);
});
function dismissSuggestionsOutside(target) {
  for (const list of app.querySelectorAll(".player-suggestions:not([hidden])")) {
    if (list.parentElement.contains(target)) continue;
    list.hidden = true;
    list.parentElement.querySelector(".player-name").setAttribute("aria-expanded","false");
  }
}
document.addEventListener("focusin", event => dismissSuggestionsOutside(event.target));
document.addEventListener("pointerdown", event => {
  // On touch screens a button tap can blur the field before the click arrives.
  if (event.button === 0 && event.target.closest(".player-suggestions button")) event.preventDefault();
  dismissSuggestionsOutside(event.target);
});
window.visualViewport?.addEventListener("resize", keepPlayerInputVisible);
window.addEventListener("resize", keepPlayerInputVisible);
app.addEventListener("keydown", event => {
  const input = event.target;
  const option = input.closest(".player-suggestions button");
  if (option && ["ArrowDown","ArrowUp","Escape"].includes(event.key)) {
    event.preventDefault();
    const list = option.parentElement;
    if (event.key === "Escape") {
      const field = list.parentElement.querySelector(".player-name");
      field.focus();
      list.hidden = true;
      field.setAttribute("aria-expanded","false");
    } else {
      const options = [...list.querySelectorAll("button")];
      const next = options.indexOf(option) + (event.key === "ArrowDown" ? 1 : -1);
      options[(next + options.length) % options.length].focus();
    }
    return;
  }
  if (input.matches(".player-name")) {
    const list = app.querySelector("#player-suggestions-" + input.name.slice(6));
    if (event.key === "Escape") { list.hidden = true; input.setAttribute("aria-expanded","false"); return; }
    if (event.key === "ArrowDown" && !list.hidden) {
      event.preventDefault();
      list.querySelector("button")?.focus();
      return;
    }
  }
  if (!compactSetup.matches || event.key !== "Enter" || event.isComposing || !input.matches(".player-name")) return;
  event.preventDefault();

  const form = input.form;
  const index = Number(input.name.slice("player".length));
  const next = form.elements.namedItem("player" + (index + 1));
  if (next) next.focus({preventScroll:true});
  else form.requestSubmit();
});
app.addEventListener("input", event => {
  if (event.target.id === "roster-search") {
    app.querySelector("#roster-list").innerHTML = playerCards(event.target.value);
    return;
  }
  if (event.target.form?.id === "setup-form" && event.target.name.startsWith("player")) {
    draft.players[Number(event.target.name.slice(6))] = event.target.value;
    draft.playerIds[Number(event.target.name.slice(6))] = null;
    app.querySelector("#setup-error").hidden = true;
    updateSuggestions(event.target);
  }
});
// Keep the rikiki settings as they are typed, so reading the rules or going back does not lose them.
app.addEventListener("input", event => {
  const field = event.target;
  if (field.form?.id !== "rikiki-form" || !draft?.rikiki) return;
  if (field.type === "checkbox") draft.rikiki[field.name] = field.checked;
  else if (field.name === "shape") draft.rikiki.shape = field.value;
  else if (field.value !== "" && field.validity.valid) draft.rikiki[field.name] = Number(field.value);
});
app.addEventListener("change", event => {
  if (event.target.id === "history-player") {
    historyPlayer = event.target.value;
    render();
    app.querySelector("#history-player").focus({preventScroll:true});
    return;
  }
  if (event.target.id === "stats-contract") {
    statsContract = event.target.value;
    render();
    app.querySelector("#stats-contract").focus({preventScroll:true});
    return;
  }
  if (event.target.form?.id === "setup-form" && ["size", "game"].includes(event.target.name)) {
    const field = event.target.name;
    if (field === "game") draft.type = event.target.value;
    const sizes = playerCounts[draft.type ?? "whist"];
    const count = field === "size" ? Number(event.target.value) : sizes.includes(draft.players.length) ? draft.players.length : 4;
    // Names taken off the end come back if the table grows again.
    draft.spare ??= [];
    while (draft.players.length > count) draft.spare.push([draft.players.pop(), draft.playerIds.pop()]);
    while (draft.players.length < count) {
      const [name, id] = draft.spare.pop() ?? ["", null];
      draft.players.push(name);
      draft.playerIds.push(id);
    }
    if (draft.dealer >= count) draft.dealer = 0;
    render();
    app.querySelector('[name="' + field + '"]:checked').focus();
    return;
  }
  if (event.target.id !== "piccolo") return;
  app.querySelectorAll(".piccolo-row input").forEach(input => {
    input.disabled = !event.target.checked;
  });
});
document.addEventListener("submit", event => {
  const form = event.target;
  const fields = new FormData(form);
  switch (form.id) {
    case "setup-form": {
      event.preventDefault();
      const names = draft.players.map((_, index) => fields.get("player" + index).trim());
      if (!validNames(names, draft.type)) {
        app.querySelector("#setup-error").hidden = false;
        return;
      }
      draft.players = names;
      draft.playerIds = draftPlayerIds(names);
      draft.players = names.map((name,index) => data.roster.find(player => player.id === draft.playerIds[index])?.nickname ?? name);
      go(draft.type === "rikiki" ? "rikiki" : "table");
      break;
    }
    case "rikiki-form": {
      event.preventDefault();
      const number = name => Number(fields.get(name));
      const settings = {dealer:number("dealer"), min:number("min"), max:number("max"), shape:fields.get("shape"),
        success:number("success"), trick:number("trick"), miss:number("miss"), hook:fields.has("hook")};
      draft.rikiki = settings;
      if (settings.min > settings.max) {
        app.querySelector("#rikiki-error").hidden = false;
        return;
      }
      actions.start();
      break;
    }
    case "rules-form": {
      event.preventDefault();
      const overrides = !fields.has("piccolo") && data.overrides.piccolo
        ? {piccolo:data.overrides.piccolo}
        : {};
      for (const [key, value] of fields) {
        if (key === "piccolo") continue;
        const [ids, fieldNames] = key.split(":");
        const points = Number(value);
        for (const id of ids.split(",")) {
          for (const field of fieldNames.split(",")) {
            if (points !== byId[id][field]) (overrides[id] ??= {})[field] = points;
          }
        }
      }
      data.overrides = overrides;
      data.piccolo = fields.has("piccolo");
      save();
      render();
      tell("Barème enregistré.");
      break;
    }
    case "player-form": {
      event.preventDefault();
      const nickname = fields.get("nickname").trim();
      const id = fields.get("playerId");
      if (!nickname || nickname.length > 24 || (id ? !renamePlayer(data.roster,id,nickname) : findPlayer(data.roster,nickname))) {
        form.querySelector(".error").hidden = false;
        return;
      }
      if (!id) registerPlayer(data.roster,nickname,data);
      if (id) {
        const relabel = (names,ids) => names.map((name,index) => ids?.[index] === id ? nickname : name);
        if (data.active) data.active.players = relabel(data.active.players,data.active.playerIds);
        if (data.last) data.last = relabel(data.last,data.lastPlayerIds);
        data.groups.forEach(group => {group.players = relabel(group.players,group.playerIds);});
      }
      save();
      dialog.close();
      go("players");
      tell(id ? "Pseudo mis à jour." : "Joueur enregistré.");
      break;
    }
    case "chair-form": {
      event.preventDefault();
      takeChair(fields.get("nickname").trim());
      break;
    }
    case "group-form": {
      event.preventDefault();
      const name = fields.get("group").trim();
      if (!name || data.groups.some((group, index) => index !== groupToRename && group.name.toLocaleLowerCase("fr-BE") === name.toLocaleLowerCase("fr-BE"))) {
        form.querySelector(".error").hidden = false;
        return;
      }
      if (groupToRename !== null) {
        data.groups[groupToRename].name = name;
        groupToRename = null;
        save();
        dialog.close();
        render();
        tell("Groupe renommé.");
        break;
      }
      const fromDraft = validNames(draft?.players, draft?.type);
      const players = (validNames(draft?.players, draft?.type) ? draft.players : data.last).map(player => player.trim());
      const playerIds = players.map(player => registerPlayer(data.roster,player,data).id);
      data.groups.push({name, players, playerIds, type:fromDraft ? draft.type ?? "whist" : data.lastType ?? "whist"});
      save();
      dialog.close();
      render();
      tell("Groupe enregistré.");
      break;
    }
  }
});
async function reloadCloud(replace = false) {
  await cloud.load({replace});
  openPath();
}

storageAction.addEventListener("click", () => {
  if (storageMode !== "resolve") {
    void reloadCloud();
    return;
  }
  showDialog(`${dialogHead("Deux versions du carnet")}<div class="dialog-main">
    <p class="body-copy">Le carnet en ligne a été modifié depuis un autre appareil et ne correspond plus à celui-ci. Choisis la version à garder.</p>
    <p class="hint">« Garder cet appareil » remplace le carnet en ligne. « Charger la version en ligne » télécharge d’abord une copie de cet appareil, puis la remplace.</p></div>
    <div class="dialog-actions"><button class="btn secondary" data-action="keep-local">Garder cet appareil</button><button class="btn primary" data-action="accept-cloud">Charger la version en ligne</button></div>`);
});
actions["keep-local"] = () => {
  dialog.close();
  void cloud.keepLocal();
};
actions["accept-cloud"] = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type:"application/json"}));
  const download = document.createElement("a");
  download.href = url;
  download.download = "carnet-whist-sauvegarde.json";
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  dialog.close();
  void reloadCloud(true);
};

let ready = false;
// Pick up changes made on another device, and send what could not be sent earlier.
async function refreshCloud() {
  if (!ready || document.hidden || cloud.conflicted()) return;
  replaced = false;
  await cloud.load();
  if (!replaced) return;
  if (dialog.open) dialog.close();
  score = null;
  openPath();
  tell("Carnet mis à jour depuis un autre appareil.");
}
function startNavigation() {
  ready = true;
  openPath();
  window.addEventListener("popstate", () => {
    if (dialog.open) dialog.close();
    openPath();
  });
}
if (viewer) {
  page = "watch";
  render();
  window.whistViewer.update = state => {
    const offset = window.scrollY;
    data = normalize(watched(state));
    render();
    window.scrollTo(0, offset);
  };
} else if (cloud) {
  if (window.whistAuth) window.whistAuth.hasUnsaved = cloud.pending;
  const remote = window.whistAuth?.initial ?? null;
  if (syncMeta?.revision == null) {
    // Nothing has ever been synchronised here: wait for the online notebook before showing anything.
    app.innerHTML = '<p class="wrap app-wait">Chargement du carnet…</p>';
    void cloud.load({remote}).then(startNavigation);
  } else {
    // Open at once on the copy kept on this device, then catch up in the background.
    startNavigation();
    replaced = false;
    void cloud.load({remote}).then(() => {
      if (!replaced) return;
      if (dialog.open) dialog.close();
      score = null;
      openPath();
      tell("Carnet mis à jour depuis un autre appareil.");
    });
  }
  window.addEventListener("online", () => {void refreshCloud();});
  document.addEventListener("visibilitychange", () => {void refreshCloud();});
} else startNavigation();
if (!viewer) {
  const backup = document.querySelector("#backup-button");
  backup.hidden = false;
  backup.addEventListener("click", openBackup);
}
if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
  // The app opens on its stored copy; the worker says when a newer one has been fetched.
  navigator.serviceWorker.addEventListener("message", event => {
    if (event.data?.type === "whist-updated") tell("Nouvelle version disponible.", {label:"Recharger", run() { window.location.reload(); }});
  });
}
