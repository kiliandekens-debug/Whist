// The iPhone app carries its own copy of the pages, so it names the site that answers.
const endpoint = (globalThis.whistNative?.origin ?? "") + "/api/whist-state";
// Longer than the server-side proxy timeout, so a slow write is never abandoned midway.
const timeout = 15000;

export function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function failure(code) {
  return Object.assign(Error("Cloud " + code), {code});
}

// Brings together what two members changed since `base`, the last version they shared.
// Returns null when both changed the same game: then someone has to choose.
export function mergeNotebooks(base, mine, theirs) {
  const same = (a, b) => canonical(a ?? null) === canonical(b ?? null);
  const nameOf = player => player.nickname.normalize("NFKC").trim().toLocaleLowerCase("fr-BE");
  // The same new player written down on both sides is one person: keep a single identity.
  const before = new Set((base.roster ?? []).map(player => player.id));
  let text = JSON.stringify(mine);
  for (const player of mine.roster ?? []) {
    if (before.has(player.id)) continue;
    const twin = (theirs.roster ?? []).find(other => !before.has(other.id) && other.id !== player.id && nameOf(other) === nameOf(player));
    if (twin) text = text.replaceAll(JSON.stringify(player.id), JSON.stringify(twin.id));
  }
  mine = JSON.parse(text);
  let clash = false;
  function list(name, key, onBoth) {
    const index = items => new Map((items ?? []).map(item => [key(item), item]));
    const [old, here, there] = [index(base[name]), index(mine[name]), index(theirs[name])];
    const added = [];
    for (const [id, item] of here) {
      // Added here, or removed there while it was being changed here.
      if (!there.has(id) && (!old.has(id) || !same(old.get(id), item))) added.push(item);
    }
    const kept = [];
    for (const [id, item] of there) {
      if (!here.has(id)) {
        if (!old.has(id) || !same(old.get(id), item)) kept.push(item);
      } else if (same(here.get(id), item) || same(old.get(id), here.get(id))) kept.push(item);
      else if (same(old.get(id), item)) kept.push(here.get(id));
      else kept.push(onBoth(here.get(id)));
    }
    return {added, kept};
  }
  const result = {...theirs};
  const roster = list("roster", player => player.id, item => item);
  result.roster = [...roster.kept, ...roster.added];
  const groups = list("groups", group => group.name.toLocaleLowerCase("fr-BE"), item => item);
  result.groups = [...groups.kept, ...groups.added];
  const history = list("history", game => game.id, item => { clash = true; return item; });
  // Two members may both have closed the same game: it counts once.
  const played = game => canonical({...game, id:null, finished:null});
  const closed = new Set(history.kept.map(played));
  result.history = [...history.added.filter(game => !base.active || !closed.has(played(game))), ...history.kept]
    .sort((a, b) => b.finished - a.finished);
  const choose = names => {
    const pick = state => names.map(name => state[name] ?? null);
    if (same(pick(mine), pick(base))) return true;
    const free = same(pick(theirs), pick(base)) || same(pick(theirs), pick(mine));
    for (const name of names) result[name] = mine[name];
    return free;
  };
  if (!choose(["active"])) clash = true;
  choose(["last", "lastPlayerIds", "lastType"]);
  for (const name of ["overrides", "piccolo", "rikikiSettings"]) choose([name]);
  return clash ? null : result;
}

async function request(query, options, authorize) {
  const headers = new Headers(options?.headers);
  if (authorize) headers.set("Authorization", "Bearer " + await authorize());
  const response = await fetch(endpoint + (query.size ? "?" + query : ""), {
    ...options,
    headers,
    cache:"no-store",
    signal:AbortSignal.timeout(timeout),
  });
  if (response.status === 401) throw failure("session");
  if (response.status === 403) throw failure("access");
  if (response.status === 413) throw failure("size");
  return response;
}

export function createCloudStore({read, write, report, hasLocal, revision, dirty, authorize, onSessionLost, onAccessLost, onMerged, notebook = null, base = null, keepBase}) {
  let onlineRevision = null;
  let busy = false;
  let changes = 0;
  let conflict = false;
  // Snapshots sent without receiving an answer: the server may have stored any of them.
  let unconfirmed = [];

  function mark(snapshot) {
    write(snapshot, {revision,dirty});
  }

  const address = extra => new URLSearchParams({...(notebook ? {notebook} : {}), ...extra});

  // The last version known to be online: what this device and the others both started from.
  function share(snapshot) {
    base = snapshot;
    keepBase?.(snapshot);
  }

  // Someone else saved in the meantime. True when both sets of changes fit together.
  function combine(remote) {
    const merged = base && remote.snapshot ? mergeNotebooks(base, read(), remote.snapshot) : null;
    if (!merged) return false;
    revision = onlineRevision = remote.revision;
    dirty = canonical(merged) !== canonical(remote.snapshot);
    share(remote.snapshot);
    mark(merged);
    onMerged?.();
    return true;
  }

  function explain(error) {
    if (error?.code === "session") {
      report("Ta session a expiré. Recharge la page pour te reconnecter.", "retry");
      onSessionLost?.();
    }
    else if (error?.code === "access") {
      report("Tu n’as plus accès à ce carnet.", "retry");
      onAccessLost?.();
    }
    else if (error?.code === "size") report("Le carnet est trop volumineux pour être sauvegardé en ligne.", "retry");
    else report("Hors connexion. Le carnet est gardé sur cet appareil.", "retry");
  }

  async function fetchRemote(since = null) {
    const response = await request(address(since === null ? {} : {since}), undefined, authorize);
    if (!response.ok) throw failure("read");
    return response.json();
  }

  async function flush() {
    if (busy || conflict || onlineRevision === null || !dirty) return;
    busy = true;
    report("On sauvegarde…");
    try {
      while (dirty) {
        const sent = changes;
        const snapshot = JSON.stringify(read());
        unconfirmed.push(snapshot);
        if (unconfirmed.length > 3) unconfirmed.shift();
        const response = await request(address(), {
          method:"PUT",
          headers:{"Content-Type":"application/json"},
          body:'{"revision":' + onlineRevision + ',"snapshot":' + snapshot + "}",
        }, authorize);
        if (response.status === 409) {
          // A write whose answer was lost looks like a conflict. Compare before asking.
          const remote = await fetchRemote();
          const stored = remote.snapshot ? canonical(remote.snapshot) : null;
          const mine = unconfirmed.some(item => canonical(JSON.parse(item)) === stored);
          unconfirmed = [];
          if (mine) {
            revision = onlineRevision = remote.revision;
            share(remote.snapshot);
            dirty = changes !== sent || canonical(JSON.parse(snapshot)) !== stored;
            mark(read());
            continue;
          }
          if (combine(remote)) continue;
          conflict = true;
          report("Deux versions à comparer", "resolve");
          return;
        }
        if (!response.ok) throw failure("write");
        const updated = await response.json();
        unconfirmed = [];
        revision = onlineRevision = updated.revision;
        share(JSON.parse(snapshot));
        dirty = changes !== sent;
        mark(read());
      }
      report("Tout est sauvegardé");
    } catch (error) {
      explain(error);
    } finally {
      busy = false;
    }
  }

  async function load({replace = false, remote = null, quiet = false} = {}) {
    if (busy) return;
    busy = true;
    if (!quiet) report("On vérifie le carnet…");
    try {
      remote ??= await fetchRemote(dirty || replace ? null : revision);
      if (remote.unchanged) {
        onlineRevision = revision;
        if (!quiet) report("Ton carnet est à jour");
      } else {
        const local = read();
        const same = !!remote.snapshot && canonical(local) === canonical(remote.snapshot);
        const apart = !replace && remote.snapshot && (dirty || (revision === null && hasLocal(local))) &&
          revision !== remote.revision && !same;
        if (apart && !combine(remote)) {
          conflict = true;
          report("Deux versions à comparer", "resolve");
          return;
        }
        conflict = false;
        if (!apart) {
          onlineRevision = revision = remote.revision;
          share(remote.snapshot);
          if (same) {
            dirty = false;
            mark(local);
          } else if (remote.snapshot && (replace || !dirty)) {
            dirty = false;
            mark(remote.snapshot);
          } else {
            dirty ||= hasLocal(local);
            mark(local);
          }
        }
        report("Ton carnet est à jour");
      }
    } catch (error) {
      explain(error);
      return;
    } finally {
      busy = false;
    }
    await flush();
  }

  // Resolve a conflict by publishing this device's notebook over the online one.
  async function keepLocal() {
    if (busy) return;
    busy = true;
    report("On sauvegarde…");
    try {
      const remote = await fetchRemote();
      onlineRevision = revision = remote.revision;
      conflict = false;
      share(remote.snapshot);
      dirty = true;
      mark(read());
    } catch (error) {
      explain(error);
      return;
    } finally {
      busy = false;
    }
    await flush();
  }

  return {
    load,
    keepLocal,
    pending:() => dirty,
    conflicted:() => conflict,
    save() {
      changes++;
      dirty = true;
      mark(read());
      // Without a known online revision the first load never succeeded, so try it again.
      if (onlineRevision === null) void load();
      else void flush();
    },
  };
}
