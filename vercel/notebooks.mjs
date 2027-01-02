// The notebooks of an account: create one for a group, invite its players, join, switch, leave.
import qrcode from "qrcode-generator";

export const invitationPath = /^\/rejoindre\/([A-Za-z0-9]{8})\/?$/;
const escape = value => String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const plural = count => count > 1 ? "s" : "";
const down = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9.5 6 6 6-6"/></svg>';
const arrow = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m10 6 6 6-6 6"/></svg>';
const offline = "Connexion impossible pour l’instant. Vérifie le réseau et réessaie.";
const problems = {
  invitation:"Cette invitation n’est plus valable. Demande un nouveau lien à la personne qui tient le carnet.",
  full:"Ce carnet a déjà 50 membres, le maximum.",
  too_many:"Tu as déjà 20 carnets, le maximum.",
  not_member:"Tu n’as plus accès à ce carnet.",
  not_owner:"Seule la personne qui gère le carnet peut faire ça.",
  backup:"Cette version n’est plus gardée. Choisis-en une autre.",
  unsaved:"Des modifications ne sont pas encore sauvegardées en ligne. Attends un instant, puis réessaie.",
  session:"Ta session a expiré. Recharge la page pour te reconnecter.",
  too_many_reports:"Tu as déjà envoyé dix signalements aujourd’hui. Écris à contact@kadeon.be pour la suite.",
};
export const explain = error => problems[error?.message] ?? offline;

export async function call(client, name, values) {
  const {data, error} = await client.rpc(name, values).abortSignal(AbortSignal.timeout(15000));
  if (error) throw error;
  return data;
}

// Draws into the shared dialog and returns it, with one handler per [data-do] button.
export function panel(title, body, handlers = {}) {
  const dialog = document.querySelector("#dialog");
  dialog.innerHTML = `<header class="dialog-head"><div><h2 id="dialog-title">${title}</h2></div><button class="dialog-close" data-action="close" aria-label="Fermer">×</button></header>
    <div class="dialog-main share-link">${body}<p class="error" role="alert" hidden></p></div>`;
  const problem = dialog.querySelector(".error");
  const run = async (source, action) => {
    const buttons = dialog.querySelectorAll(".dialog-main button");
    buttons.forEach(button => {button.disabled = true;});
    problem.hidden = true;
    try { await action(source); }
    catch (error) {
      problem.textContent = explain(error);
      problem.hidden = false;
    } finally {
      buttons.forEach(button => {button.disabled = false;});
    }
  };
  for (const button of dialog.querySelectorAll("[data-do]")) {
    button.addEventListener("click", () => {void run(button, handlers[button.dataset.do]);});
  }
  dialog.querySelector(".dialog-main form")?.addEventListener("submit", event => {
    event.preventDefault();
    void run(event.target, handlers.submit);
  });
  if (!dialog.open) dialog.showModal();
  return dialog;
}

const field = (name, label, value, attributes) => `<label>${label}<input name="${name}" value="${escape(value ?? "")}" required ${attributes}></label>`;
export const memberField = name => field("member", "Ton prénom, pour les autres membres", name, 'maxlength="30" autocomplete="given-name"');
export const notebookField = name => field("notebook", "Nom du groupe", name, 'maxlength="40" autocomplete="off" placeholder="Les mardis de Louis"');
// A name made of spaces passes the browser's own check, but not the server's.
const typed = (form, name) => {
  const input = form.elements[name];
  input.value = input.value.trim();
  return form.reportValidity() ? input.value : null;
};

// What the local notebook holds, offered as the start of a new shared one.
function localGames() {
  try { return JSON.parse(localStorage.getItem("carnet-whist-v1"))?.history?.length ?? 0; } catch { return 0; }
}
const bringField = () => {
  const count = localGames();
  return count ? `<label class="check-line"><input type="checkbox" name="bring" checked> <span>Y mettre ${count > 1 ? "les " + count + " parties déjà notées" : "la partie déjà notée"} sur cet appareil</span></label>` : "";
};
// Agreed to before someone can write anything that others will read.
const termsField = () => `<label class="check-line"><input type="checkbox" name="terms" required> <span>J’accepte les <a href="${window.whistNative?.origin ?? ""}/conditions" target="_blank" rel="noopener">conditions d’utilisation</a></span></label>`;
export const createForm = member => `<form>${notebookField("")}${memberField(member)}${bringField()}${termsField()}<button class="btn primary" type="submit">Créer le carnet</button></form>`;
export const joinForm = (member, code = "") => `<form>${code ? "" : field("code", "Code d’invitation", "", 'maxlength="9" autocapitalize="characters" autocomplete="off" spellcheck="false"')}${memberField(member)}${termsField()}<button class="btn primary" type="submit">Rejoindre le carnet</button></form>`;

// `account` carries: client, site, preview, member(), notebook(), select(item, {bring}), leftNotebook(), busy(), reported(count)
export function notebookScreens(account) {
  const {client, site} = account;
  const rpc = (name, values) => call(client, name, values);

  async function create(form) {
    const [notebook_name, member_name] = [typed(form, "notebook"), typed(form, "member")];
    if (!notebook_name || !member_name) return;
    const id = await rpc("whist_create_notebook", {notebook_name, member_name});
    account.select({id, name:notebook_name, owner:true, members:1}, {bring:!!form.elements.bring?.checked});
  }
  async function join(form, invitation) {
    const member_name = typed(form, "member");
    const code = (invitation ?? typed(form, "code") ?? "").replace(/[\s-]/g, "").toUpperCase();
    if (!member_name || !code) return;
    const id = await rpc("whist_join", {code, member_name});
    const item = (await rpc("whist_notebooks")).find(notebook => notebook.id === id);
    account.select(item);
  }

  const openCreate = () => panel("Nouveau carnet", `<p class="body-copy">Un carnet par groupe : ses parties, ses joueurs et ses classements restent à part.</p>${createForm(account.member())}`, {submit:create});
  const openJoin = () => panel("Rejoindre un carnet", `<p class="body-copy">Ouvre le lien reçu, ou recopie ici le code de huit caractères.</p>${joinForm(account.member())}`, {submit:form => join(form)});

  async function openInvite(notebook, renew = false) {
    const code = await rpc("whist_invite", {notebook:notebook.id, renew});
    const url = site + "/rejoindre/" + code;
    const picture = qrcode(0, "M");
    picture.addData(url);
    picture.make();
    const dialog = panel("Inviter des joueurs", `<p class="body-copy">Fais scanner ce code, ou envoie le lien. Chacun crée son compte, puis voit et note les parties de « ${escape(notebook.name)} ».</p>
      <div class="share-qr" role="img" aria-label="Code QR de l’invitation">${picture.createSvgTag({scalable:true, margin:2})}</div>
      <p class="invite-code"><small>Code à recopier dans l’app</small><strong>${code.slice(0, 4)} ${code.slice(4)}</strong></p>
      <button class="btn primary" type="button" data-do="send">${navigator.share ? "Envoyer l’invitation" : "Copier le lien"}</button>
      ${notebook.owner && !account.preview ? '<button class="btn secondary" type="button" data-do="renew">Remplacer ce lien</button><p class="hint">L’ancien lien et l’ancien code ne marcheront plus.</p>' : ""}
      <button class="text-action" type="button" data-do="back">Retour au carnet</button>`, {
      async send(button) {
        const text = "Rejoins le carnet « " + notebook.name + " » dans Whist & Rikiki. Code : " + code;
        if (navigator.share) {
          try { await navigator.share({title:"Carnet « " + notebook.name + " »", text, url}); }
          catch (error) { if (error?.name !== "AbortError") throw error; }
          return;
        }
        try {
          await navigator.clipboard.writeText(url);
          button.textContent = "Lien copié";
        } catch {
          button.insertAdjacentHTML("beforebegin", `<input readonly aria-label="Lien d’invitation" value="${url}">`);
          dialog.querySelector("input").select();
        }
      },
      renew:() => openInvite(notebook, true),
      back:() => open(),
    });
  }

  const confirmPanel = (title, text, label, action) => panel(title, `<p class="body-copy">${text}</p>
    <button class="btn danger" type="button" data-do="yes">${label}</button><button class="btn secondary" type="button" data-do="back">Annuler</button>`, {yes:action, back:() => open()});

  function openRemove(notebook, person) {
    const remove = block => async () => {
      await rpc("whist_remove_member", {notebook:notebook.id, person:person.id, block});
      await open();
    };
    panel("Retirer " + escape(person.name ?? "ce membre") + " ?", `<p class="body-copy">Cette personne n’aura plus accès au carnet, et les liens d’invitation et de suivi actuels ne marcheront plus. Ses parties restent.</p>
      <button class="btn danger" type="button" data-do="remove">Retirer</button>
      <button class="btn danger" type="button" data-do="block">Retirer et bloquer</button>
      <p class="hint">Un compte bloqué ne peut plus revenir, même avec une nouvelle invitation.</p>
      <button class="btn secondary" type="button" data-do="back">Annuler</button>`, {remove:remove(false), block:remove(true), back:() => open()});
  }

  function openRename(notebook) {
    const dialog = panel("Renommer le carnet", `<form>${notebookField(notebook.name)}<button class="btn primary" type="submit">Enregistrer</button></form>`, {
      async submit(form) {
        const name = typed(form, "notebook");
        if (!name) return;
        await rpc("whist_rename_notebook", {notebook:notebook.id, notebook_name:name});
        account.update({...notebook, name});
        dialog.close();
        account.refresh();
      },
    });
  }

  const reasons = {content:"Contenu déplacé", name:"Nom ou pseudo déplacé", behaviour:"Comportement d’un membre", other:"Autre chose"};
  const select = (name, label, options) => `<label class="select-field"><span>${label}</span><select name="${name}">${options.map(([value, text]) => `<option value="${escape(value)}">${escape(text)}</option>`).join("")}</select>${down}</label>`;
  function openReport(notebook, members) {
    const others = members.filter(person => !person.me).map(person => [person.id, person.name ?? "Membre sans prénom"]);
    panel("Signaler", `<p class="body-copy">Ton signalement part chez Kadeon, qui gère l’application. Les membres du carnet ne le voient pas.</p>
      <form>${select("person", "Qui ou quoi ?", [["", "Le carnet et ses parties"], ...others])}${select("reason", "Pourquoi ?", Object.entries(reasons))}
        <label>Ce qui se passe<textarea name="details" rows="4" maxlength="1000" required placeholder="Par exemple, le nom du joueur ou la date de la partie"></textarea></label>
        <button class="btn primary" type="submit">Envoyer le signalement</button></form>
      <button class="btn secondary" type="button" data-do="back">Annuler</button>`, {
      async submit(form) {
        const details = typed(form, "details");
        if (!details) return;
        await rpc("whist_report", {notebook:notebook.id, person:form.elements.person.value || null, reason:form.elements.reason.value, details});
        panel("Signalement envoyé", `<p class="body-copy">Merci. Nous le lisons dès que possible et nous retirons ce qui ne respecte pas les conditions d’utilisation.</p>
          <p class="hint">${notebook.owner ? "Tu gères ce carnet : tu peux aussi retirer ou bloquer un membre toi-même." : "Tu peux aussi quitter ce carnet, ou demander à la personne qui le gère de retirer un membre."}</p>
          <button class="btn primary" type="button" data-do="back">Retour au carnet</button>`, {back:() => open()});
      },
      back:() => open(),
    });
  }

  // For the person who runs the application: what members reported, in every notebook.
  async function openReports() {
    const list = await rpc("whist_reports");
    account.reported(list.length);
    panel("Signalements", list.length ? `<ul class="rows" role="list">${list.map(item => `<li><span class="row-main"><strong>${reasons[item.reason] ?? reasons.other}</strong>
      <small>${escape(item.about_person ? item.person ?? "Ancien membre" : "Le carnet")} · « ${escape(item.notebook)} » · ${moment(item.at)}</small>
      <span>${escape(item.details)}</span><small>De ${escape(item.reporter ?? "quelqu’un qui a quitté le carnet")}</small></span><button type="button" class="pill" data-do="done" data-value="${Number(item.id)}">Traité</button></li>`).join("")}</ul>`
      : '<p class="body-copy">Rien à lire pour l’instant.</p>', {
      async done(button) {
        await rpc("whist_close_report", {report:Number(button.dataset.value)});
        await openReports();
      },
    });
  }

  const moment = value => {
    const text = new Intl.DateTimeFormat("fr-BE", {weekday:"long", day:"numeric", month:"long", hour:"2-digit", minute:"2-digit"}).format(new Date(value));
    return text[0].toUpperCase() + text.slice(1);
  };
  const content = ({games, playing}) => (games ? games + " partie" + plural(games) + " terminée" + plural(games) : "Aucune partie terminée") + (playing ? ", une en cours" : "");
  async function openBackups(notebook) {
    const versions = await rpc("whist_backups", {notebook:notebook.id});
    panel("Revenir en arrière", `<p class="body-copy">${versions.length
      ? "Une partie effacée, une erreur ? Choisis le moment où « " + escape(notebook.name) + " » était encore bon."
      : "Aucune version gardée pour l’instant. Une copie se fait toute seule quand le carnet change."}</p>
      <div class="rows">${versions.map(version => row("restore", moment(version.saved_at), content(version), version.revision)).join("")}</div>
      <button class="btn secondary" type="button" data-do="back">Retour au carnet</button>`, {
      restore:button => {
        const version = versions.find(item => String(item.revision) === button.dataset.value);
        panel("Reprendre cette version ?", `<p class="body-copy">${moment(version.saved_at)} : ${content(version).toLowerCase()}. Elle remplacera le carnet pour tous ses membres.</p>
          <p class="hint">Le carnet actuel est gardé aussi : tu pourras y revenir.</p>
          <button class="btn primary" type="button" data-do="yes">Reprendre cette version</button><button class="btn secondary" type="button" data-do="back">Annuler</button>`, {
          async yes() {
            if (account.unsaved()) throw Error("unsaved");
            await rpc("whist_restore_backup", {notebook:notebook.id, backup:version.revision});
            location.replace("/accueil");
          },
          back:() => openBackups(notebook),
        });
      },
      back:() => open(),
    });
  }

  const row = (action, title, note, value = "") => `<button type="button" class="row-link" data-do="${action}" data-value="${escape(value)}"><span class="row-main"><strong>${title}</strong>${note ? `<small>${note}</small>` : ""}</span>${arrow}</button>`;
  async function open() {
    if (!account.signedIn()) return account.guest();
    panel("Carnet", '<p class="body-copy">Un instant…</p>');
    let all;
    let members;
    const id = account.notebook()?.id;
    try {
      [all, members] = await Promise.all([rpc("whist_notebooks"), id ? rpc("whist_members", {notebook:id}) : []]);
    } catch (error) {
      panel("Carnet", `<p class="body-copy">${explain(error)}</p>`);
      return;
    }
    const notebook = all.find(item => item.id === id);
    if (!notebook) {
      // Opened before this device knew which notebook it holds: the next opening settles it.
      if (!id) location.reload();
      else account.leftNotebook();
      return;
    }
    account.update(notebook);
    const others = all.filter(item => item.id !== id);
    // A preview shares its accounts and notebooks with the real site: nothing there may remove anything.
    const manage = account.preview ? "" : `<div class="pills">${notebook.owner ? '<button type="button" class="pill" data-do="rename">Renommer</button><button type="button" class="pill" data-do="backups">Revenir en arrière</button>' : ""}
      ${members.length > 1 ? '<button type="button" class="pill" data-do="report">Signaler</button><button type="button" class="pill danger" data-do="leave">Quitter ce carnet</button>' : ""}
      ${notebook.owner ? '<button type="button" class="pill danger" data-do="delete">Supprimer ce carnet</button>' : ""}</div>`;
    panel(escape(notebook.name), `<button class="btn primary" type="button" data-do="invite">Inviter des joueurs</button>
      <h3>${members.length} membre${plural(members.length)}</h3>
      <ul class="rows" role="list">${members.map(person => `<li><span class="row-main"><strong>${escape(person.name ?? (person.me ? "Toi" : "Sans prénom"))}</strong><small>${[person.me && person.name ? "Toi" : "", person.owner ? "Gère le carnet" : ""].filter(Boolean).join(" · ") || "Voit et note les parties"}</small></span>${notebook.owner && !person.me && !account.preview ? `<button type="button" class="pill" data-do="remove" data-value="${person.id}">Retirer</button>` : ""}</li>`).join("")}</ul>
      ${manage}
      <h3>${others.length ? "Changer de carnet" : "Un autre groupe ?"}</h3>
      <div class="rows">${others.map(item => row("switch", escape(item.name), item.members + " membre" + plural(item.members), item.id)).join("")}
        ${row("create", "Créer un carnet")}${row("join", "Rejoindre avec un code")}</div>`, {
      invite:() => openInvite(notebook),
      rename:() => openRename(notebook),
      backups:() => openBackups(notebook),
      report:() => openReport(notebook, members),
      remove:button => openRemove(notebook, members.find(person => person.id === button.dataset.value)),
      leave:() => confirmPanel("Quitter le carnet ?", `Tu n’auras plus accès à « ${escape(notebook.name)} ». Les autres gardent toutes les parties${notebook.owner ? ", et le membre le plus ancien gérera le carnet" : ""}.`, "Quitter", async () => {
        await rpc("whist_leave", {notebook:id});
        account.leftNotebook();
      }),
      delete:() => confirmPanel("Supprimer le carnet ?", `Les parties, les joueurs et les classements de « ${escape(notebook.name)} » seront effacés pour ${members.length > 1 ? "ses " + members.length + " membres" : "de bon"}. C’est définitif.`, "Supprimer pour tous", async () => {
        await rpc("whist_delete_notebook", {notebook:id});
        account.leftNotebook();
      }),
      switch:button => { if (!account.busy()) account.select(others.find(item => item.id === button.dataset.value)); },
      create:openCreate,
      join:openJoin,
    });
  }

  return {open, create, join, openReports};
}
