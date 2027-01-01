import {byId, declarationWon, passedDeal, rolesFor} from "./score.mjs";

export function playerKey(name) {
  return name.normalize("NFKC").trim().toLocaleLowerCase("fr-BE");
}

export function searchKey(name) {
  return playerKey(name).normalize("NFD").replace(/\p{M}/gu, "");
}

export function findPlayer(roster, name) {
  const key = playerKey(name);
  return roster.find(player => [player.nickname, ...player.aliases].some(alias => playerKey(alias) === key));
}

export function matchingPlayers(roster, query) {
  const key = searchKey(query);
  if (!key) return [];
  return roster.filter(player => [player.nickname, ...player.aliases].some(alias => searchKey(alias).startsWith(key)))
    .sort((a, b) => a.nickname.localeCompare(b.nickname, "fr-BE"));
}

// The identity a player had before leaving the directory, so coming back brings their games along.
function formerId(state, nickname) {
  const key = playerKey(nickname);
  for (const game of [...(state.active ? [state.active] : []), ...state.history]) {
    const id = game.playerIds?.find((id, seat) => playerKey(game.players[seat]) === key &&
      !id.startsWith("legacy:") && !state.roster.some(player => player.id === id));
    if (id) return id;
  }
}

// Pass the whole notebook as `state` to give a returning player their former identity.
export function registerPlayer(roster, nickname, state = null) {
  const existing = findPlayer(roster, nickname);
  if (existing) return existing;
  const player = {id:(state && formerId(state, nickname)) ?? crypto.randomUUID(), nickname:nickname.trim(), aliases:[]};
  roster.push(player);
  return player;
}

export function renamePlayer(roster, id, nickname) {
  const player = roster.find(item => item.id === id);
  const name = nickname.trim();
  const existing = findPlayer(roster, name);
  if (!player || !name || name.length > 24 || (existing && existing.id !== id)) return false;
  if (playerKey(player.nickname) !== playerKey(name)) {
    player.aliases = [...new Set([...player.aliases, player.nickname])].filter(alias => playerKey(alias) !== playerKey(name));
  }
  player.nickname = name;
  return true;
}

const names = value => Array.isArray(value) && value.every(name => typeof name === "string");
export const validGame = game => names(game?.players) && Array.isArray(game.rounds) && game.rounds.every(round => Array.isArray(round?.values));

// A notebook also comes from other people: a shared notebook, a follow link, a backup file.
// Only names and identifiers are free text, escaped wherever they are shown. Everything else is a
// number or a code, so a text with markup in it has no place there. What cannot be read is left out.
const freeText = new Set(["id", "name", "nickname", "players", "playerIds", "aliases", "last", "lastPlayerIds"]);
function plain(value, key) {
  if (typeof value === "string") return !freeText.has(key) && /[<>&"'`]/.test(value) ? null : value;
  if (Array.isArray(value)) return value.map(item => plain(item, key));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, plain(item, name)]));
  return value;
}
export function cleanNotebook(snapshot) {
  const state = plain(snapshot ?? {}, "");
  const list = (name, valid) => { if (name in state) state[name] = Array.isArray(state[name]) ? state[name].filter(valid) : []; };
  list("history", validGame);
  list("groups", group => typeof group?.name === "string" && names(group.players));
  list("roster", player => typeof player?.id === "string" && typeof player.nickname === "string" && (player.aliases == null || names(player.aliases)));
  if (state.active && !validGame(state.active)) state.active = null;
  if (state.last && !names(state.last)) state.last = null;
  return state;
}

// Keep historical identities separate from the editable directory.
export function migratePlayers(state) {
  const roster = (state.rosterVersion === 2 ? state.roster ?? [] : [])
    .map(player => ({...player, aliases:[...(player.aliases ?? [])]}));
  function link(names, ids = []) {
    return names.map((name, index) => ids?.[index] ?? findPlayer(roster,name)?.id ??
      "legacy:" + encodeURIComponent(playerKey(name)));
  }
  const game = value => value ? {...value,playerIds:link(value.players,value.playerIds)} : null;
  return {...state,roster,rosterVersion:2,active:game(state.active),history:state.history.map(game),
    groups:state.groups.map(group => ({...group,playerIds:link(group.players,group.playerIds)})),
    lastPlayerIds:state.last ? link(state.last,state.lastPlayerIds) : null};
}


export function playerStatistics(state, playerId) {
  const stats = {completedGames:0,roundsPlayed:0,contracts:{}};
  for (const game of [...state.history,...(state.active ? [state.active] : [])]) {
    // Contract statistics only make sense for whist.
    if (game.type === "rikiki") continue;
    const seat = game.playerIds.indexOf(playerId);
    if (seat === -1) continue;
    if (game !== state.active) stats.completedGames++;
    game.rounds.forEach((round,index) => {
      const {dead,seats} = rolesFor(game,index);
      if (round.contract === passedDeal || dead === seat || !seats.includes(seat)) return;
      stats.roundsPlayed++;
      const entry = round.entries.find(item => item.seat === seat);
      const contract = byId[round.contract];
      if (!entry || !contract) return;
      const record = stats.contracts[contract.id] ??= {attempts:0,wins:0,losses:0,points:0};
      const tricks = contract.target === 0 && round.entries.length === 2 ? entry.tricks : round.tricks;
      const won = declarationWon(contract,entry,tricks);
      record.attempts++;
      record.wins += Number(won);
      record.losses += Number(!won);
      record.points += round.values[seat];
    });
  }
  return stats;
}

// Finished games only: games played, first places (ties included) and cumulative points.
export function overallStatistics(state, type = "whist") {
  const stats = new Map();
  for (const game of state.history) {
    // Points of different games are not comparable, so each game has its own ranking.
    if ((game.type ?? "whist") !== type) continue;
    const totals = game.players.map((_, seat) => game.rounds.reduce((sum, round) => sum + round.values[seat], 0));
    const best = Math.max(...totals);
    game.playerIds.forEach((id, seat) => {
      const record = stats.get(id) ?? {games:0, wins:0, points:0};
      record.games++;
      record.wins += Number(totals[seat] === best);
      record.points += totals[seat];
      stats.set(id, record);
    });
  }
  return stats;
}

// One player's record in finished games, kept apart for each game since their points differ.
export function playerSummary(state, playerId) {
  const blank = () => ({games:0, wins:0, points:0, best:null, worst:null, rounds:0, exact:0, recent:[]});
  const summary = {whist:blank(), rikiki:blank()};
  for (const game of state.history) {
    const seat = game.playerIds.indexOf(playerId);
    if (seat === -1) continue;
    const record = summary[game.type === "rikiki" ? "rikiki" : "whist"];
    const totals = game.players.map((_, index) => game.rounds.reduce((sum, round) => sum + round.values[index], 0));
    const points = totals[seat];
    const rank = 1 + totals.filter(other => other > points).length;
    record.games++;
    record.wins += Number(rank === 1);
    record.points += points;
    if (record.best === null || points > record.best) record.best = points;
    if (record.worst === null || points < record.worst) record.worst = points;
    if (record.recent.length < 5) record.recent.push({id:game.id, finished:game.finished, points, rank, players:game.players.length});
    if (game.type === "rikiki") for (const round of game.rounds) {
      record.rounds++;
      record.exact += Number(round.bids[seat] === round.tricks[seat]);
    }
  }
  return summary;
}
