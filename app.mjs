import {createCloudStore, canonical} from "./cloud.mjs";
import {modes, contracts, byId, rolesFor, calculateRound, declarationWon, passedDeal, passedRound, removeRound, rikikiPlan, rikikiPoints, speakingOrder, closedBid, placeBid, placeTricks, changeChair} from "./score.mjs";
import {cleanNotebook, validGame, playerKey, findPlayer, matchingPlayers, migratePlayers, registerPlayer, renamePlayer, playerStatistics, overallStatistics, playerSummary} from "./players.mjs";
import {createSolo} from "./solo.mjs";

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
  const state = {...defaults, ...cleanNotebook(snapshot)};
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
  home:"/accueil", setup:"/nouvelle-partie", rikiki:"/nouvelle-partie/rikiki", board:"/partie", help:"/regles",
  history:"/historique", rules:"/bareme", groups:"/groupes", settings:"/reglages", players:"/joueurs", statistics:"/classements", solo:"/contre-l-app",
};
const pagesByPath = new Map(Object.entries(pagePaths).map(([screen,path]) => [path,screen]));
let page = "home";
let draft = null;
// The deal being written down at the foot of the game, and the one set aside while another is corrected.
let pad = null;
let parked = null;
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
// Who is still at the table, in order; players who left stay in the scores.
const present = game => rolesFor(game, game.rounds.length).seats;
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
// What was last seen online, kept to bring together the changes of several members.
const baseKey = storageKey + ":base";
let sharedBase = null;
if (document.body.dataset.storage === "supabase") {
  // The copy is worth keeping only while it differs from the notebook itself.
  if (syncMeta?.dirty) try { sharedBase = JSON.parse(localStorage.getItem(baseKey)); } catch {}
  else if (syncMeta?.revision) sharedBase = savedGame;
}
const cloud = document.body.dataset.storage === "supabase" ? createCloudStore({
  notebook:window.whistAuth?.notebook?.id,
  base:sharedBase,
  keepBase(snapshot) {
    try { localStorage.setItem(baseKey, JSON.stringify(snapshot)); } catch {}
  },
  onAccessLost:() => window.whistAuth?.accessLost?.(),
  onMerged() { if (ready) showNews(); },
  authorize:window.whistAuth?.getAccessToken,
  onSessionLost:window.whistAuth?.sessionLost,
  read:() => data,
  write(snapshot, meta) {
    if (snapshot !== data) {
      // Keep the same objects when nothing changed: an open score window writes into them.
      const next = normalize(snapshot);
      if (canonical(next) !== canonical(data)) {
        // A deal being written down belongs to these very objects, so what did not change stays.
        const known = new Map(data.history.map(game => [game.id, game]));
        const kept = (now, before) => before && canonical(now) === canonical(before) ? before : now;
        next.active = kept(next.active, data.active);
        next.history = next.history.map(game => kept(game, known.get(game.id)));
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
  if (!samePath || window.location.hash) {
    const method = replace || samePath ? "replaceState" : "pushState";
    window.history[method](null, "", path + (replace ? window.location.search : ""));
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
  let next = path === "/nouvelle-partie/table" ? "setup" : pagesByPath.get(path) ?? "home";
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
  // News from the notebook also pass here; they must not take anyone away from the table.
  if (next === "solo" && page !== "solo") solo.enter();
  if (next === "rikiki" && !(draft?.type === "rikiki" && validNames(draft.players, "rikiki"))) next = "setup";
  if (next === "setup" && !draft) draft = makeDraft();
  go(next,true);
}
function render() {
  const screens = {solo:solo.view, watch:watchView, help:helpPage, rikiki:rikikiOptions, home, setup, board, history, archive, rules, groups, settings:settingsPage, players:playersPage, profile:playerProfile, statistics:statisticsPage};
  try {
    app.innerHTML = screens[page]();
  } catch (error) {
    // Never leave a blank page: the notebook is safe and can still be exported.
    console.error(error);
    app.innerHTML = `<section class="screen"><div class="wrap narrow section">${head("Oups, cet écran a planté", "Ton carnet n’est pas perdu. Recharge l’application ; si ça recommence, exporte une sauvegarde.")}
      <div class="stack-actions"><button class="btn secondary" data-action="export-data">Exporter le carnet</button><button class="btn primary" data-action="reload">Recharger</button></div></div></section>`;
  }
  // Screens that belong to one game take its colours and its name.
  document.body.dataset.game = page === "solo" ? solo.kind : ["board", "watch"].includes(page) ? kindOf(data.active ?? data.history[0]) : page === "archive" ? kindOf(viewedGame)
    : ["setup", "rikiki"].includes(page) ? kindOf(draft) : page === "statistics" && statsContract === "rikiki" ? "rikiki" : "whist";
  document.body.dataset.page = page;
  // The iPhone app carries the colour at the top of a screen behind the clock, and the last one of the home screen behind the tabs.
  const painted = app.querySelector(".screen.field,.screen.play,.screen > .field:first-child");
  document.body.toggleAttribute("data-painted", !!painted);
  document.querySelector(".status-bar-fill").dataset.kind = painted?.dataset.kind ?? "";
  document.querySelector(".tabbar").dataset.kind = page === "home" ? app.querySelector(".home-panel:last-child")?.dataset.kind ?? "" : "";
  // A message never covers the keys of the deal being written down.
  const keys = app.querySelector(".play > .pad");
  toast.style.bottom = keys ? keys.offsetHeight + 12 + "px" : "";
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
// The table that last played a game, ready to start again.
const lastGame = kind => data.history.find(game => kindOf(game) === kind);
function home() {
  const game = data.active;
  // The game being played, or the one played last, comes first.
  const lead = game ? kindOf(game) : data.lastType === "rikiki" ? "rikiki" : "whist";
  const notebook = window.whistAuth?.notebook;
  const badge = window.whistAuth?.openNotebooks ? `<button type="button" class="pill" data-action="notebooks">${icon("users")}<span>${notebook ? escape(notebook.name) : "Partager"}</span></button>` : "";
  const panel = (kind, index) => {
    const name = index ? "h2" : "h1";
    const bar = index ? "" : `<div class="field-bar">${badge}${roundButton("settings", "Réglages et barème", "tune")}</div>`;
    const start = `<div class="field-actions"><button class="btn primary" data-action="new" data-value="${kind}">Jouer</button></div>`;
    let body = `<p class="field-note">${kind === "rikiki" ? "De 2 à 8 joueurs" : "À 4 ou 5 joueurs"}</p>${start}`;
    const last = lastGame(kind);
    if (game && index === 0) {
      const sums = totals(game);
      const ranks = ranksFor(sums);
      const round = game.rounds.length + 1;
      const note = kind === "whist" ? `Tour ${round}` : round > game.plan.length ? "Toutes les donnes sont jouées" : `Donne ${round} sur ${escape(game.plan.length)}, ${escape(game.plan[round - 1])} carte${plural(game.plan[round - 1])}`;
      body = `<p class="field-note">${note}</p>
        <ol class="home-scores${game.players.length > 5 ? " is-long" : ""}" role="list" aria-label="Scores de la partie">${standing(sums).map(seat => `<li class="${game.rounds.length && ranks[seat] === 1 ? "is-first" : ""}">${avatar(seat)}<span>${escape(game.players[seat])}</span><strong>${signed(sums[seat])}</strong></li>`).join("")}</ol>
        <div class="field-actions"><button class="btn primary" data-action="resume">Continuer</button><button class="btn on-field" data-action="new" data-value="${kind}">Nouvelle</button></div>`;
    } else if (last) body = `<div class="last-table"><span class="stack">${present(last).map((_, chair) => avatar(chair)).join("")}</span><p class="field-note">${present(last).map(seat => escape(last.players[seat])).join(", ")}</p></div>
        <div class="field-actions"><button class="btn primary" data-action="replay" data-value="${kind}">Rejouer ensemble</button><button class="btn on-field" data-action="new" data-value="${kind}">Autre table</button></div>`;
    return `<section class="field home-panel${game && index === 0 ? " is-playing" : ""}" data-kind="${kind}">${gameArt(kind)}<div class="wrap">${bar}<div class="home-body"><${name}>${gameNames[kind]}</${name}>${body}<button type="button" class="pill solo-link" data-action="solo" data-value="${kind}">${icon("dealer")}Jouer contre l’app</button></div></div></section>`;
  };
  return `<div class="screen home-screen">${[lead, lead === "whist" ? "rikiki" : "whist"].map(panel).join("")}</div>`;
}
const playerCounts = {whist:[4, 5], rikiki:[2, 3, 4, 5, 6, 7, 8]};
const tableSize = {whist:"Choisis 4 ou 5 joueurs", rikiki:"Choisis au moins 2 joueurs"};
// Players are touched in the order they sit; the last table's players come first.
function setup() {
  const kind = kindOf(draft);
  const ready = validNames(draft.players, kind);
  const ids = draftPlayerIds();
  const games = new Map();
  for (const game of data.history) for (const id of game.playerIds) games.set(id, (games.get(id) ?? 0) + 1);
  const recent = player => data.lastPlayerIds?.includes(player.id) ? 1 : 0;
  const known = [...data.roster].sort((a, b) => recent(b) - recent(a) || (games.get(b.id) ?? 0) - (games.get(a.id) ?? 0) || a.nickname.localeCompare(b.nickname, "fr-BE"));
  const face = (name, seat, value, action) => `<button type="button" class="face${seat < 0 ? "" : " is-picked"}" aria-pressed="${seat >= 0}" data-action="${action}" data-value="${escape(value)}">${seat < 0 ? initial({nickname:name}) : `${avatar(seat)}<i><span class="sr-only">Place </span>${seat + 1}</i>`}<strong>${escape(name)}</strong></button>`;
  const dealer = draft.players[draft.dealer] ?? draft.players[0];
  const options = kind === "rikiki" && ready ? rikikiSettings() : null;
  const shapeNote = options && {updown:"puis retour", up:"en montant", downup:"en descendant d’abord"}[options.shape];
  return `<section class="screen setup-page field" data-kind="${kind}">${gameArt(kind)}
    <div class="wrap narrow">
      <div class="field-bar">${back("home")}</div>
      <div><h1>Qui joue ?</h1><p class="field-note">${gameNames[kind]}. Touche les joueurs dans l’ordre de la table.</p></div>
      ${data.groups.length ? `<div class="pills">${data.groups.map((group, index) => !playerCounts[kind].includes(group.players.length) ? "" : `<button type="button" class="pill" data-action="use-group" data-value="${index}">${icon("users")}${escape(group.name)}</button>`).join("")}</div>` : ""}
      <div class="faces">${draft.players.map((name, seat) => ids[seat] ? "" : face(name, seat, name, "drop-name")).join("")}${known.map(player => face(player.nickname, ids.indexOf(player.id), player.id, "pick-player")).join("")}
        <button type="button" class="face" data-action="new-player"><span class="avatar initial" aria-hidden="true">${icon("plus")}</span><strong>Nouveau</strong></button></div>
      <div class="pills"><button class="pill" type="button" data-action="groups">Groupes</button><button class="pill" type="button" data-action="help">Comment jouer ?</button></div>
    </div>
    <div class="setup-foot"><div class="wrap narrow">
      ${draft.players.length ? `<button type="button" class="option" data-action="next-dealer"><span>${escape(dealer)} distribue en premier</span><small>Changer</small></button>` : ""}
      ${options ? `<button type="button" class="option" data-action="rikiki-options"><span>De ${options.min} à ${options.max} carte${plural(options.max)}, ${shapeNote}</span><small>Régler</small></button>` : ""}
      ${kind === "whist" && draft.players.length === 5 ? '<p class="field-note">À cinq, le joueur après le donneur fait le mort.</p>' : ""}
      <button type="button" class="btn primary wide" data-action="start" ${ready ? "" : "disabled"}>${ready ? "C’est parti" : tableSize[kind]}</button>
    </div></div>
  </section>`;
}
// The settings of the last rikiki game, as far as they fit this table.
function rikikiSettings() {
  const count = draft.players.length;
  const limit = Math.floor(52 / count);
  const settings = draft.rikiki ??= {min:1, shape:"updown", success:10, trick:2, miss:2, hook:true, ...data.rikikiSettings, max:Math.min(Math.floor(51 / count), data.rikikiSettings?.max ?? Infinity)};
  settings.max = Math.min(settings.max, limit);
  settings.min = Math.min(settings.min, settings.max);
  return settings;
}
function rikikiOptions() {
  const count = draft.players.length;
  const limit = Math.floor(52 / count);
  const settings = rikikiSettings();
  const numbers = selected => Array.from({length:limit}, (_, index) => index + 1).map(value => `<option ${value === selected ? "selected" : ""}>${value}</option>`).join("");
  const points = (name, label, sign) => `<label>${label}<span class="rule-input"><span aria-hidden="true">${sign}</span><input type="number" name="${name}" min="0" max="999" step="1" inputmode="numeric" required value="${settings[name]}"></span></label>`;
  return `<form class="screen" id="rikiki-form">
    <header class="field" data-kind="rikiki">${gameArt("rikiki")}<div class="wrap narrow"><div class="field-bar">${back("setup", "Joueurs")}</div><h1>Règle la partie</h1><p class="field-note">Rikiki, ${count} joueurs, jusqu’à ${limit} cartes chacun</p></div></header>
    <div class="wrap narrow section">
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
    </div>
    <div class="bottom"><div class="wrap narrow"><button class="btn primary" type="submit">C’est bon</button></div></div>
  </form>`;
}
function board() {
  const game = data.active;
  if (pad?.game !== game || (pad.index === null && pad.at !== game.rounds.length) || (pad.index !== null && pad.index >= game.rounds.length)) {
    pad = parked?.game === game && parked.at === game.rounds.length ? parked : newPad(game);
    parked = null;
  }
  return gameView(game, false);
}
function watchView() {
  if (data.active) return gameView(data.active, false);
  if (data.history[0]) return gameView(data.history[0], true);
  return `<section class="screen"><div class="wrap narrow section">${head("Suivi en direct", "Les scores de la table, mis à jour tout seuls.")}${empty("club", "Aucune partie en cours", "Les scores apparaîtront ici dès qu’une partie commence.")}</div></section>`;
}
function archive() {return gameView(viewedGame, true);}
// What a player has said or done in the deal being written down.
function liveNote(game, seat, roles) {
  const chip = text => `<span class="live-note is-set">${text}</span>`;
  const now = pad?.game === game && pad.index === null ? pad : null;
  if (kindOf(game) === "whist") return seat === roles?.dead ? '<span class="live-note">mort</span>' : roles && !roles.seats.includes(seat) ? '<span class="live-note">parti</span>' : now?.entries.some(entry => entry.seat === seat) ? chip("prend") : '<span class="live-note"></span>';
  const bid = (now?.bids ?? game.pending?.bids)?.[seat];
  const made = now?.tricks[seat];
  return bid == null ? '<span class="live-note"></span>' : chip(escape(made == null ? (game.players.length > 5 ? "" : "dit ") + bid : made + "/" + bid));
}
function scoreHead(game, seat, points, rank, roles) {
  const name = escape(game.players[seat]);
  const dealer = seat === roles?.dealer;
  return `<li${dealer ? ' class="is-dealer"' : ""}>${avatar(seat)}<span class="tile-name" title="${name}">${name}</span>
    <strong data-seat="${seat}" class="tile-score${game.rounds.length && rank === 1 ? " is-first" : ""}">${signed(points)}</strong>
    <span class="sr-only">${ordinal(rank)}${dealer ? ", donneur" : ""}</span>${roles ? liveNote(game, seat, roles) : ""}</li>`;
}
function podium(game, sums, ranks) {
  const floor = Math.min(0, ...sums);
  const span = Math.max(...sums) - floor || 1;
  return `<ol class="podium" role="list">${standing(sums).map(seat => `<li class="${ranks[seat] === 1 ? "is-first" : ""}"><strong>${signed(sums[seat])}</strong>
    <span class="podium-step" style="height:${Math.round((sums[seat] - floor) / span * 50) + 32}%">${avatar(seat)}<span class="tile-name" title="${escape(game.players[seat])}">${escape(game.players[seat])}</span><span class="sr-only">${ordinal(ranks[seat])}</span></span></li>`).join("")}</ol>`;
}
function gameView(game, finished) {
  const sums = totals(game);
  const ranks = ranksFor(sums);
  const order = standing(sums);
  const played = game.rounds.length;
  const kind = kindOf(game);
  const rikikiGame = kind === "rikiki";
  // Every planned rikiki deal has been played; only finishing is left.
  const complete = rikikiGame && played >= game.plan.length;
  const roles = finished || complete ? null : rolesFor(game, played);
  const winners = game.players.filter((_, index) => ranks[index] === 1).map(escape);
  const heading = finished ? (winners.length > 3 ? "Égalité à " + winners.length : new Intl.ListFormat("fr").format(winners) + (winners.length > 1 ? " gagnent !" : " gagne !"))
    : complete ? "Partie complète" : rikikiGame ? `Donne ${played + 1} sur ${escape(game.plan.length)}` : "Tour " + (played + 1);
  const cards = rikikiGame ? game.plan[played] : null;
  const trump = pad?.game === game && pad.index === null ? pad.trump : game.pending?.trump;
  const note = finished ? gameNames[kind] + ", " + formatDate(game.finished) : complete ? "Toutes les donnes sont jouées"
    : (rikikiGame ? escape(cards + " carte" + plural(cards) + (trump ? ", " + trumpLabel(trump) : "") + ". ") : "") + escape(game.players[roles.dealer]) + " distribue";
  const live = '<span class="live-badge"><i aria-hidden="true"></i>En direct</span>';
  const menu = roundButton("game-menu", "Options de la partie", "more");
  const title = `<h1>${heading}</h1><p class="field-note">${note}</p>`;
  const deals = played ? dealList(game) : `<p class="play-empty">${viewer ? "Les scores s’afficheront ici, donne après donne." : rikikiGame ? "Note les annonces, jouez la donne, puis note les plis." : "Jouez la donne, puis touche ici qui a pris le contrat."}</p>`;
  if (finished) return `<section class="screen play is-finished" data-kind="${kind}" style="--players:${game.players.length}">${gameArt(kind)}
    <div class="wrap"><div class="field-bar">${viewer ? live : back("history", "Historique") + menu}</div>${title}${podium(game, sums, ranks)}</div>
    <div class="play-rows"><div class="wrap">${scoreChart(game, true)}
      <div class="deal-names" aria-hidden="true"><span>Donnes</span>${order.map(seat => `<span class="tile-name">${escape(game.players[seat])}</span>`).join("")}</div>${deals}</div></div>
    ${viewer ? "" : `<div class="bottom"><div class="wrap"><button class="btn primary" data-action="rematch">Rejouer ensemble</button><button class="btn secondary" data-action="share-game">${icon("share")}Partager</button></div></div>`}
  </section>`;
  return `<section class="screen play" data-kind="${kind}" style="--players:${game.players.length}">${gameArt(kind)}
    <div class="wrap play-top"><div class="field-bar">${viewer ? "" : back("home")}<div class="field-title">${title}</div>${viewer ? live : menu}</div>
      <ol class="score-heads" role="list" aria-label="Scores cumulés, du premier au dernier">${order.map(seat => scoreHead(game, seat, sums[seat], ranks[seat], roles)).join("")}</ol></div>
    <div class="play-rows"><div class="wrap">${deals}${scoreChart(game)}</div></div>
    ${viewer ? "" : `<section class="pad" aria-labelledby="pad-title">${padView("pad-title")}</section>`}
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
  const link = (part, title, note) => `<a class="row-link" href="${native?.origin ?? ""}/confidentialite${part}" target="_blank" rel="noopener"><span class="row-main"><strong>${title}</strong><small>${note}</small></span>${icon("next")}</a>`;
  const notebook = window.whistAuth?.notebook;
  return `<section class="screen"><div class="wrap narrow section"><div class="page-bar">${back("home")}</div>${head("Réglages")}
    <div class="rows">${!window.whistAuth?.openNotebooks ? "" : notebook ? row("notebooks", "/reglages", "Carnet « " + escape(notebook.name) + " »", notebook.members > 1 ? notebook.members + " membres" : "Inviter les joueurs du groupe")
        : row("notebooks", "/reglages", "Partager avec un groupe", "Le même carnet sur tous les téléphones")}
      ${row("rules", "/bareme", "Barème du whist", "Les points de chaque contrat")}
      ${row("groups", "/groupes", "Groupes de joueurs", data.groups.length ? data.groups.length + " groupe" + plural(data.groups.length) + " enregistré" + plural(data.groups.length) : "Retrouver ses tables habituelles")}
      ${row("help", "/regles", "Comment jouer", "L’essentiel du Whist et du Rikiki")}
      ${window.whistAuth?.reports ? row("reports", "/reglages", "Signalements à lire", window.whistAuth.reports + " en attente") : ""}
      ${link("#aide", "Signaler un problème", "Une panne ou un contenu déplacé")}
      ${link("", "Confidentialité", "Ce que deviennent tes données")}
      ${window.whistAuth?.openNotebooks ? `<a class="row-link" href="${native?.origin ?? ""}/conditions" target="_blank" rel="noopener"><span class="row-main"><strong>Conditions d’utilisation</strong><small>Les règles des carnets partagés</small></span>${icon("next")}</a>` : ""}</div>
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
  const editing = pad?.game === game ? pad.index : null;
  return `<ol class="deals" role="list" reversed>${game.rounds.map((round, index) => {
    const {dead, seats} = rolesFor(game, index);
    const {title, note, detail} = rikikiGame ? describeDeal(round, index, game.players.length > 5) : describeRound(game, round, index);
    const said = seats.map(seat => `${game.players[seat]} ${signed(round.values[seat])}`).join(", ");
    const value = seat => {
      if (!rikikiGame && seat === dead) return '<span class="is-dead"><small>mort</small></span>';
      if (!seats.includes(seat)) return '<span class="is-dead"><small aria-label="absent">·</small></span>';
      const taker = !rikikiGame && round.entries.some(entry => entry.seat === seat);
      return `<span class="${color(round.values[seat])}${taker ? " is-taker" : ""}"><b>${signed(round.values[seat])}</b>${rikikiGame ? `<small>${escape(round.tricks[seat] + "/" + round.bids[seat])}</small>` : ""}</span>`;
    };
    const inner = `<span class="deal-name"><strong>${escape(title)}</strong><small>${escape(note)}</small></span>${order.map(value).join("")}`;
    return `<li>${viewer ? `<div class="deal">${inner}</div>`
      : `<button class="deal${editing === index ? " is-editing" : ""}" data-action="edit-round" data-value="${index}" aria-label="${escape(`Modifier ${rikikiGame ? "" : "le tour " + (index + 1) + ", "}${title}, ${detail} : ${said}`)}">${inner}</button>`}</li>`;
  }).reverse().join("")}</ol>`;
}
function describeDeal(round, index, crowded = false) {
  const cards = round.cards + " carte" + plural(round.cards);
  return {title:"Donne " + (index + 1), note:(crowded && round.trump ? round.cards : cards) + (!round.trump ? "" : round.trump === "none" ? " SA" : " " + round.trump), detail:cards + (round.trump ? ", " + trumpLabel(round.trump) : "")};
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
  return `<section class="screen"><div class="wrap narrow section"><div class="page-bar">${draft ? back("setup", "Joueurs") : back("settings", "Réglages")}</div>${head("Groupes", "Retrouve tes tables habituelles sans ressaisir les noms.")}
    ${data.groups.length ? `<div class="game-cards">${data.groups.map((group, index) => `<article class="group-card field" data-kind="${groupKind(group)}">${gameArt(groupKind(group))}
      <div><h2>${escape(group.name)}</h2><p class="field-note">${gameNames[groupKind(group)]} : ${group.players.map(escape).join(", ")}</p></div>
      <div class="field-actions"><button class="btn primary" data-action="use-group" data-value="${index}" aria-label="Jouer avec ${escape(group.name)}">Jouer</button><button class="btn on-field" data-action="rename-group" data-value="${index}">Renommer</button><button class="btn on-field" data-action="delete-group" data-value="${index}">Supprimer</button></div></article>`).join("")}</div>` : empty("diamond", "Aucun groupe enregistré", "Tu peux enregistrer les joueurs que tu viens de choisir ou ceux de ta dernière partie.")}
    <div class="stack-actions"><button class="btn secondary" data-action="save-group" ${validNames(draft?.players, draft?.type) || data.last ? "" : "disabled"}>${icon("plus")}Enregistrer un groupe</button>${data.last ? `<button class="btn secondary" data-action="last-group">Reprendre les derniers joueurs</button>` : ""}</div>
  </div></section>`;
}
function playerCards(query = "") {
  const players = query.trim() ? matchingPlayers(data.roster, query) : [...data.roster].sort((a,b) => a.nickname.localeCompare(b.nickname,"fr-BE"));
  const games = player => data.history.filter(game => game.playerIds.includes(player.id)).length;
  return players.length ? `<div class="faces">${players.map(player => `<a class="face" href="/joueurs/${encodeURIComponent(player.id)}" data-action="view-player" data-value="${escape(player.id)}">${initial(player)}<strong>${escape(player.nickname)}</strong><small>${player.aliases.length ? "avant " + player.aliases.map(escape).join(", ") : games(player) ? games(player) + " partie" + plural(games(player)) : "Aucune partie"}</small></a>`).join("")}</div>`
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
    // On iPhone and iPad, and in the apps, only the share sheet can keep a picture; it also offers to send it.
    const sheet = native || "standalone" in navigator && window.matchMedia("(pointer: coarse)").matches;
    if (sheet && navigator.canShare?.({files:[file]})) await navigator.share({files:[file]});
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
const ruleValue = (contract, field) => data.overrides[contract.id]?.[field] ?? contract[field];
function ruleInput(items, fields, sign, label) {
  const name = items.map(item => item.id).join(",") + ":" + fields.join(",");
  const disabled = items[0].id === "piccolo" && !data.piccolo ? "disabled" : "";
  return `<label class="rule-input"><span aria-hidden="true">${sign}</span><input aria-label="${label}" type="number" min="0" max="9999" step="1" inputmode="numeric" required ${disabled} name="${name}" value="${escape(ruleValue(items[0], fields[0]))}"></label>`;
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
function dialogHead(title, note = "") {
  return `<header class="dialog-head"><div><h2 id="dialog-title">${title}</h2>${note ? `<p>${note}</p>` : ""}</div><button class="dialog-close" data-action="close" aria-label="Fermer">×</button></header>`;
}
function openMenu(title, items) {
  showDialog(`${dialogHead(title)}<div class="dialog-main menu">${items.filter(Boolean).map(([action, label, danger]) => `<button class="row-link${danger ? " danger" : ""}" data-action="${action}" data-value="${viewedPlayerId ?? ""}"><strong>${label}</strong>${icon("next")}</button>`).join("")}</div>`);
}
dialog.addEventListener("close", () => {
  if (page === "archive" && !dialog.open) pad = null;
  if (restoreFocus?.isConnected) restoreFocus.focus();
  restoreFocus = null;
});
function ask(title, copy, action, label, dismissLabel = "Annuler") {
  showDialog(`${dialogHead(title)}<div class="dialog-main"><p class="body-copy">${copy}</p></div><div class="dialog-actions"><button class="btn secondary" data-action="close">${dismissLabel}</button><button class="btn primary" data-action="${action}">${label}</button></div>`);
}
// A deal is written down at the foot of the game, one question at a time; the scores stay in view above.
function newPad(game, index = null) {
  const round = index === null ? null : game.rounds[index];
  const at = index ?? game.rounds.length;
  if (kindOf(game) === "rikiki") {
    const cards = round?.cards ?? game.plan[at];
    if (cards == null) return null;
    const blank = game.players.map(() => null);
    const bids = [...(round?.bids ?? game.pending?.bids ?? blank)];
    return {game, index, at, cards, bids, tricks:[...(round?.tricks ?? blank)], auto:[], trump:round ? round.trump ?? null : game.pending?.trump ?? null,
      phase:round ? "sum" : bids.includes(null) ? "bids" : "tricks", seat:speakingOrder(game, at)[0]};
  }
  const contract = byId[round?.contract];
  return {game, index, at, contract:contract?.id ?? null, tricks:contract?.outcomeOnly ? null : round?.tricks ?? null, doubled:round?.doubled ?? false, rules:contract ? {...round.rules} : null,
    entries:contract ? round.entries.map(entry => ({seat:entry.seat, tricks:null, ...(contract.outcomeOnly
      ? {won:declarationWon(contract, entry, round.entries.length === 2 ? entry.tricks : round.tricks)} : {})})) : []};
}
function drawPad(action, value, seat) {
  if (page === "archive") {
    showDialog(`<section class="pad" data-kind="${kindOf(pad.game)}">${padView("dialog-title")}</section>`);
  } else {
    const top = app.querySelector(".play-rows")?.scrollTop ?? 0;
    render();
    const rows = app.querySelector(".play-rows");
    if (rows) rows.scrollTop = top;
  }
  const root = page === "archive" ? dialog : app;
  // A choice that stays on screen keeps the focus; otherwise the next question takes it.
  const same = action && [...root.querySelectorAll(`.pad [data-action="${action}"]`)].find(button => button.dataset.value === value && button.dataset.seat === seat);
  const title = root.querySelector(".pad h2");
  if (title) title.tabIndex = -1;
  (same ?? title)?.focus({preventScroll:true, focusVisible:false});
}
function padView(titleId) {
  if (!pad) return `<h2 id="${titleId}" class="sr-only">Partie complète</h2><button class="btn primary wide" data-action="confirm-finish">Voir le résultat</button>`;
  return kindOf(pad.game) === "rikiki" ? rikikiPad(titleId) : whistPad(titleId);
}
const askLine = (id, title, note, before = "", after = "") => `<div class="ask">${before}<h2 id="${id}">${title}${note ? `<small>${note}</small>` : ""}</h2>${after}</div>`;
const padButton = (action, label) => `<button type="button" class="pad-button" data-action="${action}">${label}</button>`;
const leaveEdit = () => pad.index === null ? "" : padButton("pad-close", page === "archive" ? "Fermer" : "Annuler");
const removeLink = () => pad.index === null || !canRemoveRound(pad.game) ? "" : `<button type="button" class="text-action danger" data-action="remove-round" data-value="${pad.index}">Supprimer cette donne</button>`;
const sumOf = values => values.reduce((sum, value) => sum + (value ?? 0), 0);
function numberKeys(action, count, {selected = null, target = null, closed = null, most = Infinity, seat = "", who = ""}) {
  const columns = count <= 6 ? count : count <= 10 ? 5 : 7;
  return `<div class="keys${count > 14 ? " is-dense" : ""}" style="--columns:${columns}">${Array.from({length:count}, (_, n) => `<button type="button" data-action="${action}" data-value="${n}" data-seat="${seat}" aria-pressed="${n === selected}" class="${n === target ? "target" : ""}${n === closed ? " closed" : ""}" aria-label="${n} pli${plural(n)}${who ? " pour " + who : ""}${n === target ? ", annoncé" : ""}${n === closed ? ", interdit au donneur" : ""}" ${n === closed || n > most ? "disabled" : ""}>${n}</button>`).join("")}</div>`;
}
const padValues = () => {
  const {game, cards, bids, tricks} = pad;
  if (kindOf(game) === "rikiki") return bids.includes(null) || tricks.includes(null) || sumOf(tricks) !== cards || (game.hook && sumOf(bids) === cards) ? null
    : bids.map((bid, seat) => rikikiPoints(bid, tricks[seat], game.rules));
  const contract = byId[pad.contract];
  if (!contract || pad.entries.length < contract.players) return null;
  if (contract.outcomeOnly ? pad.entries.some(entry => typeof entry.won !== "boolean") : tricks === null) return null;
  return calculateRound(game, pad.at, contract, pad.entries, tricks, pad.doubled, pad.rules ?? game.overrides?.[contract.id]);
};
function rikikiPad(titleId) {
  const {game, at, cards, bids, tricks, phase, seat} = pad;
  const order = speakingOrder(game, at);
  const name = escape(game.players[seat]);
  const {dealer} = rolesFor(game, at);
  if (phase === "fix") return `${askLine(titleId, name, `Donne ${at + 1}, ${cards} carte${plural(cards)}`, avatar(seat), padButton("pad-sum", "Retour"))}
    <p class="pad-label">Annonce</p>${numberKeys("fix-bid", cards + 1, {selected:bids[seat], closed:seat === dealer ? closedBid(game, at, bids, cards) : null, seat, who:name})}
    <p class="pad-label">Plis faits</p>${numberKeys("fix-made", cards + 1, {selected:tricks[seat], target:bids[seat], seat, who:name})}`;
  if (phase === "sum") {
    const values = padValues();
    const made = sumOf(tricks);
    const problem = made !== cards ? `Les plis font ${made}, il en faut ${cards}.` : values ? "" : "Le total des annonces ne peut pas être égal au nombre de cartes.";
    return `${askLine(titleId, pad.index === null ? "C’est bon ?" : "Donne " + (at + 1), "Touche un joueur pour corriger.", "", leaveEdit())}
      <div class="pad-sum">${order.map(who => {
        const points = rikikiPoints(bids[who], tricks[who], game.rules);
        return `<button type="button" data-action="pad-fix" data-seat="${who}"><span class="tile-name">${escape(game.players[who])}</span><strong class="${color(points)}">${signed(points)}</strong><small>${tricks[who]} sur ${bids[who]}</small></button>`;
      }).join("")}</div>
      ${problem ? `<p class="error" role="alert">${problem}</p>` : ""}
      <button type="button" class="btn primary wide" data-action="pad-save" ${values ? "" : "disabled"}>Enregistrer</button>${removeLink()}`;
  }
  const saying = phase === "bids";
  const list = saying ? bids : tricks;
  const said = sumOf(bids);
  const others = tricks.reduce((sum, value, who) => sum + (who === seat || pad.auto.includes(who) ? 0 : value ?? 0), 0);
  const note = !saying ? `avait annoncé ${bids[seat]}` : seat === order[0] && said === 0 ? "Parle en premier" : `${said - (bids[seat] ?? 0)} annoncé${plural(said - (bids[seat] ?? 0))} sur ${cards}`;
  const suitKeys = `<div class="trumps" role="group" aria-label="Atout">${trumps.map(([value, label]) => `<button type="button" aria-label="${value === "none" ? label : "Atout " + label.toLowerCase()}" aria-pressed="${pad.trump === value}" class="${["♥", "♦"].includes(value) ? "red-suit" : ""}" data-action="pad-trump" data-value="${value}">${value === "none" ? "SA" : shape({"♥":"heart", "♦":"diamond", "♣":"club", "♠":"spade"}[value])}</button>`).join("")}</div>`;
  return `${askLine(titleId, saying ? name + " annonce\u00a0?" : `Plis de ${name} ?`, note, avatar(seat), saying ? suitKeys : padButton("pad-bids", "Annonces"))}
    ${numberKeys("pad-number", cards + 1, {selected:list[seat], target:saying ? null : bids[seat], closed:saying && seat === dealer ? closedBid(game, at, bids, cards) : null, most:saying || tricks[seat] !== null ? cards : cards - others, who:name})}
    <div class="turns" role="group" aria-label="Joueurs">${order.map((who, turn) => `<button type="button" data-action="pad-turn" data-seat="${who}" aria-label="${escape(game.players[who])}${list[who] === null ? "" : ", " + list[who]}" aria-current="${who === seat}" ${who !== seat && list[who] === null && order.slice(0, turn).some(before => list[before] === null) ? "disabled" : ""}>${avatar(who)}${list[who] ?? ""}</button>`).join("")}</div>`;
}
// Contracts for one player alone, or for two: two against two, or two misères in the same deal.
const contractRows = {1:[["solo6", "solo7", "solo8"], ["ab9", "ab10", "ab11"], ["small", "large"], ["solo8small", "largetrou"], ["piccolo"], ["smallslam", "slam"]],
  2:[["duo8", "duo9", "duo10"], ["duo11", "duo12", "duo13"], ["trou", "small"], ["large", "largetrou"]]};
function whistPad(titleId) {
  const {game, at, entries, tricks} = pad;
  const {dead, first, seats:table} = rolesFor(game, at);
  const contract = byId[pad.contract];
  const seats = table.map((_, offset) => table[(table.indexOf(first) + offset) % table.length]).filter(seat => seat !== dead);
  const names = entries.map(entry => escape(game.players[entry.seat]));
  const who = names.join(" et ");
  if (!contract) {
    const rows = contractRows[entries.length] ?? [];
    return `${askLine(titleId, entries.length === 2 ? "Quel contrat ?" : entries.length ? who + " joue quoi ?" : "Qui a pris ?", entries.length === 2 ? who : entries.length ? "Pour un duo, touche aussi son partenaire." : "Un joueur seul, ou deux partenaires.", "", leaveEdit())}
      <div class="takers">${seats.map(seat => `<button type="button" data-action="pad-taker" data-seat="${seat}" aria-pressed="${entries.some(entry => entry.seat === seat)}">${avatar(seat)}<span class="tile-name">${escape(game.players[seat])}</span></button>`).join("")}</div>
      ${rows.length ? `<div class="contracts">${rows.map(row => row.filter(id => id !== "piccolo" || game.piccolo).map(id => `<button type="button" style="--span:${6 / row.length}" data-action="pad-contract" data-value="${id}">${byId[id].label}</button>`).join("")).join("")}</div>`
        : `<p class="suit-order">Cœur bat carreau, qui bat trèfle, qui bat pique.</p>${pad.index === null ? `<div class="pad-links"><button type="button" class="text-action" data-action="pad-pass">Tout le monde passe</button>${game.rounds.length ? '<button type="button" class="text-action" data-action="finish">Terminer la partie</button>' : ""}</div>` : ""}`}${entries.length ? "" : removeLink()}`;
  }
  const label = contract.label;
  const values = padValues();
  const change = leaveEdit() + padButton("pad-contracts", "Changer");
  if (!values && contract.outcomeOnly) return `${askLine(titleId, label, entries.length > 1 ? who : who + " a réussi ?", "", change)}
    ${entries.map(entry => `${entries.length > 1 ? `<p class="pad-label">${escape(game.players[entry.seat])}</p>` : ""}<div class="keys" style="--columns:2">${[true, false].map(won => `<button type="button" aria-pressed="${entry.won === won}" aria-label="${won ? "Gagné" : "Perdu"} pour ${escape(game.players[entry.seat])}" data-action="pad-won" data-value="${Number(won)}" data-seat="${entry.seat}">${won ? "Gagné" : "Perdu"}</button>`).join("")}</div>`).join("")}`;
  if (!values) return `${askLine(titleId, "Combien de plis ?", `${who}, ${label} : ${contract.target} demandé${plural(contract.target)}`, "", change)}
    ${numberKeys("pad-number", 14, {target:contract.target})}`;
  const results = contract.outcomeOnly ? entries.map(entry => entry.won) : [declarationWon(contract, entries[0], tricks)];
  const outcome = results.every(Boolean) ? "Gagné" : results.some(Boolean) ? "Un gagné, un perdu" : "Perdu";
  return `${askLine(titleId, outcome + (tricks === null ? "" : `, ${tricks} pli${plural(tricks)}`), `${who}, ${label}`, "", leaveEdit() + padButton("pad-result", "Corriger"))}
    <div class="pad-sum">${seats.map(seat => `<div><span class="tile-name">${escape(game.players[seat])}</span><strong class="${color(values[seat])}">${signed(values[seat])}</strong></div>`).join("")}</div>
    <div class="pad-actions"><button type="button" class="double" aria-pressed="${pad.doubled}" aria-label="Donne doublée" data-action="pad-double">×2</button><button type="button" class="btn primary" data-action="pad-save">Enregistrer</button></div>${removeLink()}`;
}
// Announcements are kept as soon as everyone has spoken: a phone put down between two tricks loses nothing.
function keepBids() {
  const {game, index, bids, trump} = pad;
  if (index !== null || bids.includes(null)) return;
  game.pending = {bids:[...bids], ...(trump ? {trump} : {})};
  save();
}
function recordPad(passed = false) {
  const values = passed ? null : padValues();
  if (!passed && !values) return;
  const {game, index} = pad;
  const written = pad;
  const {rounds, pending} = game;
  const before = totals(game);
  const round = passed ? passedRound(game) : kindOf(game) === "rikiki"
    ? {cards:pad.cards, bids:[...pad.bids], tricks:[...pad.tricks], values, ...(pad.trump ? {trump:pad.trump} : {})}
    : {contract:pad.contract, entries:pad.entries, tricks:byId[pad.contract].target === 0 && pad.entries.length === 2 ? null : pad.tricks, doubled:pad.doubled, rules:{...(pad.rules ?? game.overrides?.[pad.contract])}, values};
  const dealer = rounds[index]?.dealer;
  if (dealer != null) round.dealer = dealer;
  game.rounds = index === null ? [...rounds, round] : rounds.map((kept, at) => at === index ? round : kept);
  if (index === null) delete game.pending;
  save();
  if (dialog.open) dialog.close();
  pad = null;
  render();
  animateScoreChanges(before, totals(game));
  const screen = page;
  if (index === null) app.querySelector(".deal")?.classList.add("is-new");
  const title = app.querySelector(".pad h2");
  if (title) {
    title.tabIndex = -1;
    title.focus({preventScroll:true, focusVisible:false});
  }
  tell(index !== null ? "Donne corrigée." : passed ? "Donne passée." : "C’est noté !", {label:"Annuler", run() {
    // The notebook may have been replaced since, for example by another device.
    if (data.active !== game && !data.history.includes(game)) return tell("Cette partie a changé entre-temps.");
    game.rounds = rounds;
    if (pending) game.pending = pending;
    else delete game.pending;
    // Straight back to the deal as it was written, ready to be corrected.
    pad = index === null ? written : null;
    parked = null;
    save();
    if (page === screen) render();
  }});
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
  if (dialog.open) dialog.close();
  pad = null;
  render();
  tell("Donne supprimée.", {label:"Annuler", run() {
    // The notebook may have been replaced since, for example by another device.
    if (data.active !== game && !data.history.includes(game)) return tell("Cette partie a changé entre-temps.");
    Object.assign(game, {rounds, lineups}, plan && {plan}, pending && {pending});
    pad = null;
    save();
    if (page === screen) render();
  }});
}
// Seats a player at the table being set up, or frees their place.
function sit(player) {
  const most = playerCounts[kindOf(draft)].at(-1);
  if (draft.players.length >= most) return tell(`La table est complète à ${most} joueurs.`);
  draft.players.push(player.nickname);
  draft.playerIds.push(player.id);
}
function leave(seat) {
  draft.players.splice(seat, 1);
  draft.playerIds.splice(seat, 1);
  if (draft.dealer > seat || draft.dealer >= draft.players.length) draft.dealer = Math.max(0, draft.dealer - 1);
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
  // The deal being written down starts over with the new table.
  pad = parked = null;
  save();
  dialog.close();
  render();
  const left = dead === null ? "" : game.players[dead];
  tell(!joining ? `${left} quitte la partie, vous continuez à 4.` : left ? `${joining.nickname} remplace ${left}.` : `${joining.nickname} rejoint la partie.`, {label:"Annuler", run() {
    if (data.active !== game) return tell("Cette partie a changé entre-temps.");
    Object.assign(game, {players, playerIds, dealer, rounds, lineups});
    data.roster = roster;
    pad = parked = null;
    save();
    if (page === "board") render();
  }});
}
dialog.addEventListener("input", event => {
  if (event.target.form?.id !== "chair-form") return;
  dialog.querySelector(".error").hidden = true;
  dialog.querySelector("#chair-candidates").innerHTML = chairCandidates(event.target.value);
});
function replay(game) {
  if (!game) return;
  const seats = present(game);
  draft = makeDraft(seats.map(seat => game.players[seat]), seats.map(seat => game.playerIds[seat]));
  draft.type = kindOf(game);
  // The next player still at the table deals first.
  let dealer = game.settings?.dealer ?? game.dealer ?? 0;
  do dealer = (dealer + 1) % game.players.length; while (!seats.includes(dealer));
  draft.dealer = seats.indexOf(dealer);
  if (game.settings) draft.rikiki = {...game.settings};
  actions.start();
}
function validNames(names, kind = "whist") {
  return (playerCounts[kind] ?? playerCounts.whist).includes(names?.length) && names.every(name => name.trim()) &&
    new Set(names.map(name => findPlayer(data.roster,name)?.id ?? "name:" + playerKey(name))).size === names.length;
}
function makeDraft(names, ids = []) {
  const blank = !names;
  names ??= [];
  const players = names.map((name,index) => data.roster.find(player => player.id === ids[index]) ?? findPlayer(data.roster,name));
  return {players:names.map((name,index) => players[index]?.nickname ?? name),playerIds:players.map(player => player?.id ?? null), dealer:0,
    type:blank ? data.lastType ?? "whist" : playerCounts.whist.includes(names.length) ? "whist" : "rikiki"};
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
function launchGame() {
  const playerIds = draftPlayerIds().map((id,index) => id ?? registerPlayer(data.roster,draft.players[index],data).id);
  if (draft.type === "rikiki") {
    const settings = {...rikikiSettings(), dealer:draft.dealer};
    const {dealer, min, max, shape, success, trick, miss, hook} = settings;
    data.active = {type:"rikiki", players:[...draft.players], playerIds, dealer, rounds:[], scoringVersion:2, overrides:{}, piccolo:false,
      plan:rikikiPlan(min, max, shape), rules:{success, trick, miss}, hook, settings};
    data.rikikiSettings = {...settings};
  } else data.active = {players:[...draft.players], playerIds, dealer:draft.dealer, rounds:[], scoringVersion:2, overrides:data.overrides, piccolo:data.piccolo};
  data.last = [...draft.players];
  data.lastPlayerIds = [...playerIds];
  data.lastType = draft.type ?? "whist";
  draft = null;
  save();
  if (dialog.open) dialog.close();
  go("board");
}
const undo = (restore, next) => ({label:"Annuler", run() {
  restore();
  save();
  go(next);
}});
let pendingImport = null;
// Set by the iPhone and Android apps, which have a share sheet but no downloads.
const native = window.whistNative;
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
    if ((native || window.matchMedia("(display-mode: standalone)").matches) && navigator.canShare?.({files:[file]})) {
      await navigator.share({files:[file]});
      return;
    }
  } catch (error) {
    if (error?.name === "AbortError") return;
    if (native) return tell("La sauvegarde n’a pas pu être créée.");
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
  app.querySelector(`[data-action="${action}"]${value === undefined ? "" : `[data-value="${CSS.escape(value)}"]`}`)?.focus({preventScroll:true});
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
// Playing alone: kept on this device whatever the notebook. It uses the points this notebook is set to.
const solo = createSolo({app, render, isOpen:() => page === "solo" && !viewer,
  rulesFor:kind => kind === "whist" ? {overrides:structuredClone(data.overrides), piccolo:data.piccolo}
    : {success:10, trick:2, miss:2, hook:true, ...data.rikikiSettings},
  ui:{shape, icon, avatar, gameArt, gameShape, gameNames, roundButton, signed, plural}});
const actions = {
  ...solo.actions,
  solo(kind) { draft = null; solo.enter(kind); go("solo"); },
  home() { draft = null; go("home"); },
  new(kind) {
    draft = makeDraft();
    if (kind) draft.type = kind;
    go("setup");
  },
  // Same players, same game, same settings: the next player deals first.
  replay(kind) { replay(lastGame(kind)); },
  "pick-player"(id) {
    const seat = draftPlayerIds().indexOf(id);
    if (seat < 0) sit(data.roster.find(player => player.id === id));
    else leave(seat);
    refocus("pick-player", id);
  },
  "drop-name"(name) { leave(draft.players.indexOf(name)); render(); },
  "next-dealer"() { draft.dealer = (draft.dealer + 1) % draft.players.length; refocus("next-dealer"); },
  "rikiki-options"() { go("rikiki"); },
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
      data.active.rounds.length && ["finish", data.active.pending ? "Terminer sans jouer cette donne" : "Terminer la partie"],
      ["cancel-game", "Annuler la partie", true]]);
  },
  "player-menu"() { openMenu("Options", [["edit-player", "Modifier le pseudo"], ["delete-player", "Supprimer le joueur", true]]); },
  chair() { openChair(); },
  "chair-leave"() { takeChair(); },
  "chair-player"(id) { takeChair(data.roster.find(player => player.id === id).nickname); },
  notebooks() { void window.whistAuth?.openNotebooks?.(); },
  reports() { void window.whistAuth?.openReports?.().catch(() => tell("Connexion impossible pour l’instant.")); },
  "follow-link"() { followButton()?.click(); },
  rules() { if (dialog.open) dialog.close(); if (page !== "rules") fromRules = page; go("rules"); },
  help() { if (dialog.open) dialog.close(); if (page !== "help") fromHelp = page; go("help"); },
  "help-back"() { go(["setup", "rikiki"].includes(fromHelp) && !draft ? "home" : fromHelp === "archive" && !viewedGame ? "history" : fromHelp); },
  "rules-back"() { go(fromRules); },
  "reset-rules"() { ask("Rétablir le barème ?", "Les nouvelles parties utiliseront le barème par défaut.", "confirm-reset", "Rétablir"); },
  "confirm-reset"() { data.overrides = {}; data.piccolo = false; save(); dialog.close(); render(); tell("Barème rétabli."); },
  setup() { go("setup"); },
  start() {
    if (data.active) ask("Remplacer la partie en cours ?", "Cette action efface les donnes de la partie en cours. Tu pourras annuler juste après.", "confirm-start", "Remplacer et lancer");
    else launchGame();
  },
  "confirm-start"() {
    const before = {active:data.active, last:data.last, lastPlayerIds:data.lastPlayerIds, lastType:data.lastType, rikikiSettings:data.rikikiSettings};
    launchGame();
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
  "use-group"(value) {
    const group = data.groups[Number(value)];
    // On the way to a game, the group plays that game when its size allows it.
    const kind = page === "setup" && playerCounts[kindOf(draft)].includes(group.players.length) ? kindOf(draft) : groupKind(group);
    draft = makeDraft(group.players, group.playerIds);
    draft.type = kind;
    go("setup");
  },
  "last-group"() {
    draft = makeDraft(data.last, data.lastPlayerIds);
    draft.type = data.lastType ?? draft.type;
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
  "edit-round"(value) {
    const game = page === "archive" ? viewedGame : data.active;
    if (!game?.rounds[Number(value)]) return;
    if (pad?.game === game && pad.index === null) parked = pad;
    pad = newPad(game, Number(value));
    drawPad();
  },
  "pad-close"() {
    if (dialog.open) dialog.close();
    pad = null;
    if (page === "board") drawPad();
  },
  "pad-trump"(value) {
    pad.trump = pad.trump === value ? null : value;
    keepBids();
    drawPad("pad-trump", value);
  },
  "pad-turn"(value, seat) { pad.seat = Number(seat); drawPad(); },
  "pad-bids"() { pad.phase = "bids"; pad.seat = speakingOrder(pad.game, pad.at)[0]; drawPad(); },
  "pad-number"(value) {
    const number = Number(value);
    const {game, at, cards, seat} = pad;
    if (kindOf(game) === "whist") pad.tricks = number;
    else {
      const order = speakingOrder(game, at);
      if (pad.phase === "bids") {
        pad.bids = placeBid(game, at, pad.bids, cards, seat, number);
        if (!pad.bids.includes(null)) {
          keepBids();
          pad.phase = "tricks";
        } else delete game.pending;
      } else Object.assign(pad, placeTricks(pad.tricks, pad.auto, cards, seat, number));
      // On to the next player who has not answered yet.
      const next = order.find(who => (pad.phase === "bids" ? pad.bids : pad.tricks)[who] === null);
      if (next === undefined) pad.phase = "sum";
      else pad.seat = next;
    }
    drawPad();
  },
  "pad-fix"(value, seat) { pad.seat = Number(seat); pad.phase = "fix"; drawPad(); },
  "fix-bid"(value, seat) { pad.bids = pad.bids.map((bid, who) => who === pad.seat ? Number(value) : bid); keepBids(); drawPad("fix-bid", value, seat); },
  "fix-made"(value, seat) { Object.assign(pad, placeTricks(pad.tricks, pad.auto, pad.cards, pad.seat, Number(value))); drawPad("fix-made", value, seat); },
  "pad-sum"() { pad.phase = "sum"; drawPad(); },
  "pad-taker"(value, seat) {
    const who = Number(seat);
    // A third player takes the place of the first one chosen.
    pad.entries = pad.entries.some(entry => entry.seat === who) ? pad.entries.filter(entry => entry.seat !== who) : [...pad.entries.slice(-1), {seat:who, tricks:null}];
    drawPad("pad-taker", undefined, seat);
  },
  "pad-contract"(value) { Object.assign(pad, {contract:value, tricks:null, rules:pad.index !== null && pad.game.rounds[pad.index].contract === value ? {...pad.game.rounds[pad.index].rules} : null}); drawPad(); },
  "pad-contracts"() { Object.assign(pad, {contract:null, tricks:null}); actions["pad-result"](); },
  "pad-result"() { pad.tricks = null; pad.entries = pad.entries.map(({seat}) => ({seat, tricks:null})); drawPad(); },
  "pad-won"(value, seat) {
    pad.entries = pad.entries.map(entry => entry.seat === Number(seat) ? {...entry, won:value === "1"} : entry);
    drawPad("pad-won", value, seat);
  },
  "pad-double"() { pad.doubled = !pad.doubled; drawPad("pad-double"); },
  "pad-pass"() { recordPad(true); },
  "pad-save"() { recordPad(); },
  close() { dialog.close(); },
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
    pad = null;
    save();
    dialog.close();
    go("home");
    tell("Carnet importé.", undo(() => { data = before; }, "home"));
  },
  rematch() { if (viewedGame) replay(viewedGame); },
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

app.addEventListener("input", event => {
  if (event.target.id === "roster-search") {
    app.querySelector("#roster-list").innerHTML = playerCards(event.target.value);
    return;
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
  if (event.target.id !== "piccolo") return;
  app.querySelectorAll(".piccolo-row input").forEach(input => {
    input.disabled = !event.target.checked;
  });
});
document.addEventListener("submit", event => {
  const form = event.target;
  const fields = new FormData(form);
  switch (form.id) {
    case "rikiki-form": {
      event.preventDefault();
      const number = name => Number(fields.get(name));
      const settings = {min:number("min"), max:number("max"), shape:fields.get("shape"),
        success:number("success"), trick:number("trick"), miss:number("miss"), hook:fields.has("hook")};
      draft.rikiki = settings;
      if (settings.min > settings.max) {
        app.querySelector("#rikiki-error").hidden = false;
        return;
      }
      go("setup");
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
      const added = id ? null : registerPlayer(data.roster,nickname,data);
      if (id) {
        const relabel = (names,ids) => names.map((name,index) => ids?.[index] === id ? nickname : name);
        if (data.active) data.active.players = relabel(data.active.players,data.active.playerIds);
        if (data.last) data.last = relabel(data.last,data.lastPlayerIds);
        data.groups.forEach(group => {group.players = relabel(group.players,group.playerIds);});
      }
      save();
      dialog.close();
      if (added && page === "setup") {
        sit(added);
        render();
        break;
      }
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
    <p class="body-copy">La même partie a été modifiée ailleurs, sur un autre appareil ou par un autre membre. Choisis la version à garder.</p>
    <p class="hint">« Garder cet appareil » remplace le carnet en ligne. « Charger la version en ligne » télécharge d’abord une copie de cet appareil, puis la remplace.</p></div>
    <div class="dialog-actions"><button class="btn secondary" data-action="keep-local">Garder cet appareil</button><button class="btn primary" data-action="accept-cloud">Charger la version en ligne</button></div>`);
});
actions["keep-local"] = () => {
  dialog.close();
  void cloud.keepLocal();
};
actions["accept-cloud"] = async () => {
  const copy = new File([JSON.stringify(data, null, 2)], "carnet-whist-sauvegarde.json", {type:"application/json"});
  if (native) {
    // The notebook on this device is only replaced once its copy has been kept somewhere.
    try { await navigator.share({files:[copy]}); }
    catch { return tell("Enregistre d’abord la copie de cet appareil pour charger la version en ligne."); }
  } else downloadFile(copy);
  dialog.close();
  void reloadCloud(true);
};

let ready = false;
// Shows what came from elsewhere without moving the page. A pending "Annuler" would undo it too.
function showNews(message = "") {
  replaced = false;
  if (dialog.open) dialog.close();
  const offset = window.scrollY;
  openPath();
  window.scrollTo(0, offset);
  tell(message);
}
const news = () => window.whistAuth?.notebook?.members > 1 ? "Carnet mis à jour." : "Carnet mis à jour depuis un autre appareil.";
// Pick up changes made on another device, and send what could not be sent earlier.
async function refreshCloud(quiet = false) {
  if (!ready || document.hidden || cloud.conflicted()) return;
  replaced = false;
  await cloud.load({quiet});
  if (replaced) showNews(quiet ? "" : news());
}
// While a shared notebook is on screen, follow what the others write down. Never under someone's fingers.
function followOthers() {
  if (!(window.whistAuth?.notebook?.members > 1) || dialog.open || !["home", "board", "history", "statistics"].includes(page)) return;
  if (document.activeElement?.matches("input,select,textarea")) return;
  void refreshCloud(true);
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
    void cloud.load({remote}).then(() => { if (replaced) showNews(news()); });
  }
  setInterval(followOthers, 15000);
  window.addEventListener("online", () => {void refreshCloud();});
  document.addEventListener("visibilitychange", () => {void refreshCloud();});
} else startNavigation();
// The name or the members of the notebook changed: these two screens show them.
if (window.whistAuth) window.whistAuth.refresh = () => { if (ready && ["home", "settings"].includes(page) && !dialog.open) render(); };
if (!viewer) {
  const backup = document.querySelector("#backup-button");
  backup.hidden = false;
  backup.addEventListener("click", openBackup);
}
if (!native && "serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
  // The app opens on its stored copy; the worker says when a newer one has been fetched.
  navigator.serviceWorker.addEventListener("message", event => {
    if (event.data?.type === "whist-updated") tell("Nouvelle version disponible.", {label:"Recharger", run() { window.location.reload(); }});
  });
}
