import {createClient} from "@supabase/supabase-js";
import qrcode from "qrcode-generator";
import {call, createForm, explain, invitationPath, joinForm, notebookScreens, panel} from "./notebooks.mjs";
import {offerProviders} from "./providers.mjs";

const config = WHIST_CONFIG;
// The iPhone app runs from its own address: the site stays the one to call and to share.
const native = window.whistNative;
const site = native?.origin ?? location.origin;
const client = createClient(config.url, config.key, {
  auth:{flowType:"pkce",storageKey:"whist-supabase-auth",persistSession:true,autoRefreshToken:true,detectSessionInUrl:true},
});
const app = document.querySelector("#app");
const navigation = document.querySelector("nav");
// Remembers who last opened the notebook here, so it can open without a connection.
const suffix = config.preview ? ":preview" : "";
const marker = "whist-last-user" + suffix;
const signedOut = "whist-signed-out";
const pendingInvitation = "whist-invitation";
// Something to say once the page has started again.
const notice = "whist-notice";
let loadedUser = null;
let starting = false;
let failed = false;
let rejectedToken = null;
let recovering = false;
let leaving = false;
// The account already looking at a form below: a refreshed session must not draw it again.
let asking = null;
// A follow link is public and read-only: it never goes through sign-in.
const watching = /^\/suivre\/([0-9a-f]{64})\/?$/.exec(location.pathname);
const invited = invitationPath.exec(location.pathname);
const wait = text => { app.innerHTML = '<p class="wrap app-wait"></p>'; app.firstChild.textContent = text; };
// The boot script may already have opened the notebook; then this module only joins in.
const boot = window.whistBoot;
if (!boot) {
  navigation.hidden = true;
  wait("Connexion au carnet…");
}

const stored = name => { try { return localStorage.getItem(name); } catch { return null; } };
const keep = (name, value) => { try { value === null ? localStorage.removeItem(name) : localStorage.setItem(name, value); } catch {} };
const lastUser = () => stored(marker);
const forgetUser = () => keep(marker, null);
// Which notebook this account has open on this device, and where its copy is kept.
const choiceKey = userId => "whist-notebook:" + userId + suffix;
const copyKey = (userId, notebook) => "carnet-whist-v1:" + userId + (notebook ? ":" + notebook.id : "") + suffix;
function chosen(userId) {
  try { return JSON.parse(stored(choiceKey(userId))); } catch { return null; }
}
// The invitation survives the trip through the mailbox when someone creates their account.
if (invited) {
  keep(pendingInvitation, invited[1].toUpperCase());
  history.replaceState(null, "", "/accueil");
}
// The first name given by Apple or Google, before the account can carry it. Google's own "name" is the full one.
let givenName = "";
const nameFrom = session => {
  const known = session?.user.user_metadata;
  return (known?.first_name || givenName || known?.name || "").slice(0, 30);
};
const signsInWith = (user, way) => !!user?.app_metadata?.providers?.includes(way);
// Read without waiting for the session, which may need the network.
const savedUser = () => { try { return JSON.parse(stored("whist-supabase-auth")).user; } catch { return null; } };
let memberName = "";

const passwordProblem = error => error.name === "AuthRetryableFetchError"
  ? "Connexion interrompue. Réessaie quand le réseau est disponible."
  : error.code === "weak_password" ? "Choisis un mot de passe plus long ou moins courant."
  : ["user_already_exists", "email_exists"].includes(error.code) ? "Un compte existe déjà pour cette adresse. Connecte-toi."
  : error.code === "email_address_invalid" ? "Cette adresse e-mail n’est pas acceptée."
  : "Le compte n’a pas pu être créé. Réessaie dans un instant.";

// One form for both doors: `creating` shows what a new account needs.
function showLogin(message = "", creating = false) {
  navigation.hidden = true;
  app.innerHTML = `<section class="wrap narrow page">
    <div class="page-head"><h1>${creating ? "Crée ton compte" : "Connecte-toi"}</h1><p id="login-message"></p></div>
    <div class="account-form login-providers" id="login-providers" hidden></div>
    <form id="login-form" class="account-form">
      ${creating ? '<label>Ton prénom<input id="login-name" autocomplete="given-name" required maxlength="30"></label>' : ""}
      <label>Ton adresse e-mail<input id="login-email" type="email" autocomplete="username" inputmode="email" required maxlength="254" placeholder="prenom@exemple.be"></label>
      <label>Ton mot de passe<input id="login-password" type="password" autocomplete="${creating ? "new-password" : "current-password"}" ${creating ? 'required minlength="8"' : ""} maxlength="200"></label>
      ${creating ? '<p class="hint">Au moins 8 caractères. <a href="' + site + '/confidentialite" target="_blank" rel="noopener">Ce que deviennent tes données</a></p>' : ""}
      <button class="btn primary" type="submit">${creating ? "Créer mon compte" : "Se connecter"}</button>
      <p id="login-status" role="status" aria-live="polite"></p>
      ${creating ? "" : `<div class="pills"${native ? " hidden" : ""}><button class="pill" type="button" id="login-link">Recevoir un lien par e-mail</button>
        <button class="pill" type="button" id="login-reset">Mot de passe oublié ?</button></div>`}
    </form>
    <div class="account-others"><button class="btn secondary" type="button" id="login-other">${creating ? "J’ai déjà un compte" : "Créer un compte"}</button>
      <button class="text-action" type="button" id="login-skip">Continuer sans compte</button></div>
    ${creating ? "" : `<p class="hint">${native
      // An e-mail link opens in the browser and cannot sign the app in.
      ? "Mot de passe oublié ? Choisis-en un nouveau sur " + new URL(site).host + ", puis reviens ici."
      : "Si tu demandes un lien, ouvre-le dans le navigateur utilisé pour cette demande."}</p>`}
    ${config.preview ? '<p class="hint">Les parties jouées dans cet aperçu restent ici.</p>' : ""}
  </section>`;
  document.querySelector("#login-message").textContent = message || (creating
    ? "Il sert à partager un carnet avec ton groupe et à le retrouver sur tous tes appareils."
    : "Retrouve tes carnets sur tous tes appareils.");
  const form = document.querySelector("#login-form");
  const status = document.querySelector("#login-status");
  const email = () => document.querySelector("#login-email").value.trim();
  async function attempt(waiting, action) {
    const buttons = document.querySelectorAll("#login-form button, #login-providers button");
    buttons.forEach(button => {button.disabled = true;});
    status.textContent = waiting;
    try {
      status.textContent = await action();
    } catch {
      status.textContent = "Connexion interrompue. Réessaie quand le réseau est disponible.";
    } finally {
      buttons.forEach(button => {button.disabled = false;});
    }
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    const password = document.querySelector("#login-password").value;
    if (creating) {
      const name = document.querySelector("#login-name").value.trim();
      if (!name) return;
      void attempt("Création de ton compte…", async () => {
        const {data, error} = await client.auth.signUp({email:email(), password, options:{data:{name}, emailRedirectTo:site + "/"}});
        if (error) return passwordProblem(error);
        return data.session ? "Chargement…" : "Un e-mail vient de partir. Touche son lien pour confirmer ton adresse"
          + (native ? ", puis reviens ici te connecter." : ".") + " Rien reçu ? Regarde les indésirables, ou connecte-toi si tu as déjà un compte.";
      });
      return;
    }
    if (!password) {
      status.textContent = native ? "Saisis ton mot de passe." : "Saisis ton mot de passe, ou demande un lien par e-mail.";
      return;
    }
    void attempt("Connexion…", async () => {
      const {error} = await client.auth.signInWithPassword({email:email(), password});
      if (!error) return "Chargement de ton carnet…";
      return error.name === "AuthRetryableFetchError"
        ? "Connexion interrompue. Réessaie quand le réseau est disponible."
        : error.code === "email_not_confirmed" ? "Confirme d’abord ton adresse avec le lien reçu par e-mail."
        : "Adresse ou mot de passe incorrect.";
    });
  });
  void offerOthers(attempt, creating);
  document.querySelector("#login-other").addEventListener("click", () => showLogin(message, !creating));
  document.querySelector("#login-skip").addEventListener("click", () => {
    keep(signedOut, null);
    keep(pendingInvitation, null);
    location.replace("/accueil");
  });
  if (creating) return;
  document.querySelector("#login-reset").addEventListener("click", () => {
    if (!form.querySelector("#login-email").reportValidity()) return;
    void attempt("Envoi de l’e-mail…", async () => {
      const {error} = await client.auth.resetPasswordForEmail(email(), {redirectTo:location.origin + "/"});
      return error?.name === "AuthRetryableFetchError"
        ? "Connexion interrompue. Réessaie quand le réseau est disponible."
        : "Si un compte existe pour cette adresse, un e-mail vient de partir. Ouvre son lien dans ce navigateur pour choisir un nouveau mot de passe.";
    });
  });
  document.querySelector("#login-link").addEventListener("click", () => {
    if (!form.querySelector("#login-email").reportValidity()) return;
    void attempt("Envoi du lien…", async () => {
      const {error} = await client.auth.signInWithOtp({
        email:email(),
        options:{emailRedirectTo:location.origin + "/",shouldCreateUser:false},
      });
      return error?.name === "AuthRetryableFetchError"
        ? "Connexion interrompue. Réessaie quand le réseau est disponible."
        : "Si un compte existe pour cette adresse, le lien est envoyé. Consulte ta boîte mail et tes courriers indésirables.";
    });
  });
}

// Adds Apple's and Google's buttons above the form, where they work.
async function offerOthers(attempt, creating) {
  const place = document.querySelector("#login-providers");
  const box = document.createElement("div");
  box.className = "provider-buttons";
  place.hidden = false;
  place.append(box);
  const offered = await offerProviders(config, box, ask => {
    void attempt("Connexion…", async () => {
      const failure = "La connexion n’a pas abouti. Réessaie, ou utilise ton adresse e-mail.";
      let answer;
      try { answer = await ask(); }
      catch { return failure; }
      if (!answer) return "";
      givenName = (answer.name ?? "").trim().slice(0, 30);
      const {data, error} = await client.auth.signInWithIdToken({provider:answer.provider, token:answer.token, nonce:answer.nonce});
      if (error) return failure;
      if (givenName && !data.user.user_metadata?.first_name) await client.auth.updateUser({data:{first_name:givenName}});
      return "Chargement…";
    });
  });
  if (!offered) return place.hidden = true;
  // A hidden address looks like someone new, and would open an empty account.
  place.insertAdjacentHTML("beforeend", (creating || !box.querySelector("#login-apple") ? "" : '<p class="hint">Tu as déjà un compte ? Chez Apple, choisis « Partager mon adresse e-mail » pour le retrouver.</p>')
    + '<p class="or">ou avec ton adresse</p>');
}

// The door to show when nobody is signed in: an invitation leads to a new account.
async function welcome(message = "") {
  const code = stored(pendingInvitation);
  const door = stored(signedOut);
  if (!code) return showLogin(message || (door === "expired" ? "Ta connexion a expiré. Reconnecte-toi pour retrouver ton carnet." : ""), door === "create");
  wait("Ouverture de l’invitation…");
  let name = null;
  try { name = await call(client, "whist_invitation", {code}); }
  catch { return showLogin(message, true); }
  if (name) return showLogin("Tu es invité dans le carnet « " + name + " ». Il te faut un compte pour le rejoindre.", true);
  keep(pendingInvitation, null);
  showLogin(explain({message:"invitation"}));
}

// A signed-in account without a notebook, or with an invitation to answer.
function showChoice(title, text, form, submit, others) {
  navigation.hidden = true;
  asking = currentUser;
  app.innerHTML = `<section class="wrap narrow page"><div class="page-head"><h1></h1><p></p></div>
    <div class="account-form">${form}<p class="error" role="alert" hidden></p></div>
    <div class="account-others">${others.map(([label], index) => `<button type="button" class="${index ? "text-action" : "btn secondary"}" data-other="${index}">${label}</button>`).join("")}</div></section>`;
  app.querySelector("h1").textContent = title;
  app.querySelector(".page-head p").textContent = text;
  const problem = app.querySelector(".error");
  app.querySelector("form").addEventListener("submit", async event => {
    event.preventDefault();
    const button = event.target.querySelector('[type="submit"]');
    button.disabled = true;
    problem.hidden = true;
    try { await submit(event.target); }
    catch (error) {
      problem.textContent = explain(error);
      problem.hidden = false;
    }
    button.disabled = false;
  });
  for (const button of app.querySelectorAll("[data-other]")) button.addEventListener("click", others[button.dataset.other][1]);
}
// Returns false when the server could not be reached: the session is then still there.
async function signOut() {
  leaving = true;
  const {error} = await client.auth.signOut({scope:"local"});
  if (error) return leaving = false;
  forgetUser();
  openDoor("login");
}
function takeNotice() {
  const text = stored(notice);
  keep(notice, null);
  return text ? text + " " : "";
}
const leaveAccount = ["Me déconnecter", () => {void signOut();}];
const showFirst = () => showChoice("Crée le carnet de ton groupe", takeNotice() + "Tu pourras ensuite inviter les joueurs : tout le monde verra et notera les mêmes parties.",
  createForm(memberName), screens.create, [["J’ai reçu une invitation", showJoin], leaveAccount]);
const showJoin = () => showChoice("Rejoins un carnet", "Ouvre le lien reçu, ou recopie ici le code de huit caractères.",
  joinForm(memberName), form => screens.join(form), [["Créer un carnet", showFirst], leaveAccount]);

// Returns true when the invitation takes over the screen.
async function answerInvitation(notebooks) {
  const code = stored(pendingInvitation);
  if (!code) return false;
  const name = await call(client, "whist_invitation", {code});
  keep(pendingInvitation, null);
  if (!name) {
    if (!notebooks.length) return false;
    showChoice("Invitation expirée", explain({message:"invitation"}), '<form><button class="btn primary" type="submit">Ouvrir mon carnet</button></form>', () => location.reload(), []);
    return true;
  }
  showChoice("Rejoins « " + name + " »", "Tu verras toutes les parties de ce carnet et tu pourras en noter.",
    joinForm(memberName, code), form => screens.join(form, code), [[notebooks.length ? "Ouvrir plutôt mon carnet" : "Créer plutôt mon carnet", () => location.reload()]]);
  return true;
}

function showFailure() {
  failed = true;
  navigation.hidden = true;
  app.innerHTML = '<section class="wrap narrow page"><h1>Connexion interrompue</h1><p>Ton carnet sera disponible dès que la connexion sera rétablie.</p><button class="btn primary" id="retry-login">Réessayer</button></section>';
  document.querySelector("#retry-login").addEventListener("click", () => location.reload());
}

async function getAccessToken() {
  if (!navigator.onLine) throw Error("Offline");
  const {data:{session},error} = await client.auth.getSession();
  if (error?.name === "AuthRetryableFetchError") throw Error("Offline");
  if (error || !session || session.user.id !== loadedUser) throw Object.assign(Error("Session expired"), {code:"session"});
  return session.access_token;
}

// Lets the signed-in owner choose the password used by the sign-in form.
function choosePassword() {
  const dialog = document.querySelector("#dialog");
  dialog.innerHTML = `<header class="dialog-head"><div><h2 id="dialog-title">Mot de passe</h2></div><button class="dialog-close" data-action="close" aria-label="Fermer">×</button></header>
    <form id="password-form"><div class="dialog-main">
      <label>Nouveau mot de passe<input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="200"></label>
      <p class="hint">Au moins 8 caractères. Il servira à te connecter sans attendre un e-mail.</p>
      <p class="error" role="alert" hidden></p></div>
    <div class="dialog-actions"><button type="button" class="btn secondary" data-action="close">Annuler</button><button type="submit" class="btn primary">Enregistrer</button></div></form>`;
  const form = dialog.querySelector("form");
  const problem = form.querySelector(".error");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    problem.hidden = true;
    let failed = true;
    try {
      const {error} = await client.auth.updateUser({password:form.elements.password.value});
      failed = !!error;
    } catch {}
    if (failed) {
      problem.textContent = "Le mot de passe n’a pas pu être enregistré. Vérifie ta connexion, ou choisis-en un plus long.";
      problem.hidden = false;
      button.disabled = false;
      return;
    }
    dialog.close();
    document.querySelector("#toast").textContent = "Mot de passe enregistré.";
    setTimeout(() => {document.querySelector("#toast").textContent = "";}, 3200);
  });
  if (!dialog.open) dialog.showModal();
  form.elements.password.focus();
}

// The server no longer accepts this session: back to the sign-in form.
async function sessionLost() {
  if (leaving) return;
  leaving = true;
  try { await client.auth.signOut({scope:"local"}); } catch {}
  forgetUser();
  keep(signedOut, "expired");
  location.reload();
}

// Remembers the notebook to open, then opens it.
function select(item, {bring = false} = {}) {
  const userId = currentUser;
  if (bring) {
    // The games noted without an account become the start of the new notebook.
    try {
      const {_supabase, ...games} = JSON.parse(localStorage.getItem("carnet-whist-v1"));
      localStorage.setItem(copyKey(userId, item), JSON.stringify({...games, _supabase:{revision:null, dirty:true}}));
      localStorage.removeItem("carnet-whist-v1");
    } catch {}
  }
  keep(choiceKey(userId), JSON.stringify(item));
  keep(pendingInvitation, null);
  location.replace("/accueil");
}
function update(item) {
  keep(choiceKey(loadedUser), JSON.stringify(item));
  if (window.whistAuth) window.whistAuth.notebook = item;
}
// This notebook is gone for this account: its copy leaves the device, and another one opens.
function accessLost() {
  const item = chosen(loadedUser);
  if (item) keep(notice, "Tu n’as plus accès au carnet « " + item.name + " ».");
  closeNotebook();
}
function closeNotebook() {
  const item = chosen(loadedUser);
  if (item) for (const name of [copyKey(loadedUser, item), copyKey(loadedUser, item) + ":base"]) keep(name, null);
  keep(choiceKey(loadedUser), null);
  location.replace("/accueil");
}
const busy = () => !!window.whistAuth?.hasUnsaved?.() && !confirm("Des modifications ne sont pas encore sauvegardées en ligne. Elles partiront quand tu rouvriras ce carnet. Changer quand même ?");
let currentUser = null;
const screens = notebookScreens({client, site, preview:config.preview, signedIn:() => !!loadedUser, member:() => memberName,
  notebook:() => window.whistAuth?.notebook, select, update, unsaved:() => !!window.whistAuth?.hasUnsaved?.(), refresh:() => window.whistAuth?.refresh?.(), leftNotebook:closeNotebook, busy, guest:openGuest, reported:setReports});
const openNotebooks = () => screens.open();
// What the person who runs the application still has to read. Nobody else ever receives a report.
function setReports(count) {
  if (!window.whistAuth || (window.whistAuth.reports ?? 0) === count) return;
  window.whistAuth.reports = count;
  window.whistAuth.refresh?.();
}
async function checkReports() {
  try { setReports((await call(client, "whist_reports")).length); } catch {}
}

// Without an account, the notebook stays on this device. This says what an account adds.
function openGuest() {
  panel("Partager avec ton groupe", `<p class="body-copy">Ce carnet est gardé sur cet appareil seulement. Avec un compte gratuit, tu crées le carnet de ton groupe et tu invites les joueurs : tout le monde voit et note les mêmes parties.</p>
    <button class="btn primary" type="button" data-do="create">Créer un compte</button>
    <button class="btn secondary" type="button" data-do="login">J’ai déjà un compte</button>`, {create:() => openDoor("create"), login:() => openDoor("login")});
}
// The account screens take the whole page: it starts again without the notebook.
function openDoor(name) {
  keep(signedOut, name);
  location.replace("/accueil");
}

function openDeleteAccount() {
  const apple = signsInWith(savedUser(), "apple");
  panel("Supprimer ton compte ?", `<p class="body-copy">Ton compte, ton adresse et ton prénom de membre seront effacés. Les carnets dont tu es le seul membre aussi, avec leurs parties. Les carnets partagés restent aux autres membres.</p>
    <p class="hint">C’est définitif. Pour garder une copie de tes parties, utilise d’abord « Sauvegarde ».</p>
    <button class="btn danger" type="button" data-do="yes">Supprimer mon compte</button>
    <button class="btn secondary" type="button" data-action="close">Annuler</button>`, {
    async yes() {
      await call(client, "whist_delete_account");
      leaving = true;
      const own = Object.keys(localStorage).filter(name => name.includes(loadedUser));
      try { await client.auth.signOut({scope:"local"}); } catch {}
      own.forEach(name => keep(name, null));
      forgetUser();
      const restart = () => location.replace("/accueil");
      if (!apple) return restart();
      // Only the person can cut the last tie, which is kept by Apple and not by us.
      const dialog = panel("Ton compte est supprimé", `<p class="body-copy">Apple garde encore Whist & Rikiki dans la liste de tes apps. Pour l’en retirer sur ton iPhone : Réglages, ton nom, « Se connecter avec Apple », Whist & Rikiki, puis « Supprimer ».</p>
        <p class="hint"><a href="https://support.apple.com/fr-be/102571" target="_blank" rel="noopener">Voir l’aide d’Apple</a></p>
        <button class="btn primary" type="button" data-action="close">Terminer</button>`);
      dialog.addEventListener("close", restart, {once:true});
    },
  });
}

// Opens the notebook. Without `initial`, the app starts from the copy kept on this device.
async function launch(userId, notebook, initial) {
  if (loadedUser) return;
  document.body.dataset.storage = "supabase";
  document.body.dataset.storageKey = copyKey(userId, notebook);
  window.whistAuth = {initial, notebook, openNotebooks};
  adopt(userId);
  await import("./app.mjs");
  const message = takeNotice();
  if (message) {
    document.querySelector("#toast").textContent = message;
    setTimeout(() => {document.querySelector("#toast").textContent = "";}, 6000);
  }
  if (recovering) choosePassword();
  void checkReports();
}

function accountButtons(list) {
  const buttons = document.createElement("span");
  buttons.className = "cloud-buttons";
  for (const [label, action, name] of list) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quiet";
    button.textContent = label;
    if (name) button.dataset.account = name;
    button.addEventListener("click", () => {void action(button);});
    buttons.append(button);
  }
  document.querySelector(".cloud-controls").append(buttons);
}

// Connects the account to a notebook that is on screen: real session functions and account buttons.
function adopt(userId) {
  loadedUser = currentUser = userId;
  Object.assign(window.whistAuth, {getAccessToken, sessionLost, accessLost, openReports:screens.openReports});
  navigation.hidden = false;
  accountButtons([
    // A preview has its own games, which the follow link does not reach, and never deletes an account.
    ...(config.preview ? [] : [["Lien de suivi", () => manageFollowLink(), "follow"]]),
    ...(signsInWith(savedUser(), "email") ? [["Mot de passe", choosePassword]] : []),
    ["Déconnexion", async button => {
      if (window.whistAuth.hasUnsaved?.() && !confirm("Des modifications ne sont pas encore sauvegardées en ligne. Elles resteront sur cet appareil jusqu’à ta prochaine connexion. Te déconnecter quand même ?")) return;
      button.disabled = true;
      if (await signOut() === false) button.disabled = false;
    }],
    ...(config.preview ? [] : [["Supprimer mon compte", openDeleteAccount]]),
  ]);
}

// Lets a member create, share or switch off the read-only link to the current game.
async function manageFollowLink(action = "get") {
  const dialog = document.querySelector("#dialog");
  const frame = body => {
    dialog.innerHTML = `<header class="dialog-head"><div><h2 id="dialog-title">Lien de suivi</h2></div><button class="dialog-close" data-action="close" aria-label="Fermer">×</button></header>
      <div class="dialog-main share-link">${body}</div>`;
    if (!dialog.open) dialog.showModal();
  };
  frame('<p class="body-copy">Un instant…</p>');
  let token = null;
  let problem = null;
  try {
    const {data, error} = await client.rpc("whist_follow_link", {notebook:window.whistAuth.notebook?.id, action});
    token = data;
    problem = error;
  } catch (error) { problem = error; }
  if (problem) {
    frame('<p class="body-copy">Le lien de suivi n’est pas disponible pour l’instant. Vérifie ta connexion et réessaie.</p>');
    return;
  }
  if (!token) {
    frame(`<p class="body-copy">Crée un lien à envoyer aux autres joueurs : ils verront la partie en cours et ses scores se mettre à jour, sans compte et sans pouvoir rien modifier.</p>
      <button class="btn primary" type="button" id="follow-create">Créer le lien de suivi</button>`);
    dialog.querySelector("#follow-create").addEventListener("click", () => {void manageFollowLink("create");});
    return;
  }
  const url = site + "/suivre/" + token;
  const code = qrcode(0, "M");
  code.addData(url);
  code.make();
  frame(`<p class="body-copy">Fais scanner ce code, ou envoie le lien : on y voit la partie en cours et la dernière partie terminée, sans pouvoir rien modifier.</p>
    <div class="share-qr" role="img" aria-label="Code QR du lien de suivi">${code.createSvgTag({scalable:true, margin:2})}</div>
    <input readonly aria-label="Lien de suivi" value="${url}">
    <button class="btn primary" type="button" id="follow-send">${navigator.share ? "Envoyer le lien" : "Copier le lien"}</button>
    <button class="btn secondary" type="button" id="follow-revoke">Désactiver ce lien</button>
    <p class="hint" role="status" id="follow-status"></p>`);
  dialog.querySelector("input").addEventListener("focus", event => event.target.select());
  dialog.querySelector("#follow-send").addEventListener("click", async () => {
    try {
      if (navigator.share) await navigator.share({title:"Partie en direct", url});
      else {
        await navigator.clipboard.writeText(url);
        dialog.querySelector("#follow-status").textContent = "Lien copié.";
      }
    } catch (error) {
      if (error?.name !== "AbortError") dialog.querySelector("#follow-status").textContent = "Sélectionne le lien ci-dessus pour le copier.";
    }
  });
  dialog.querySelector("#follow-revoke").addEventListener("click", () => {
    if (confirm("Les personnes qui ont ce lien ne pourront plus suivre la partie. Désactiver le lien ?")) void manageFollowLink("revoke");
  });
}

// The public, read-only page behind a follow link.
async function startWatching(token) {
  wait("Chargement de la partie…");
  const read = async () => {
    const {data, error} = await client.rpc("whist_shared", {share_token:token});
    if (error) throw error;
    return data;
  };
  let state;
  try { state = await read(); }
  catch { return showFailure(); }
  if (!state) {
    app.innerHTML = '<section class="wrap narrow page"><div class="page-head"><h1>Lien inactif</h1><p>Ce lien de suivi a été désactivé. Demande un nouveau lien à la personne qui tient les scores.</p></div></section>';
    return;
  }
  document.body.dataset.viewer = "true";
  window.whistViewer = {state};
  try { await import("./app.mjs"); }
  catch { return showFailure(); }
  let revision = state.revision;
  let busy = false;
  async function refresh() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const next = await read();
      if (!next) location.reload();
      else if (next.revision !== revision) {
        revision = next.revision;
        window.whistViewer.update(next);
      }
    } catch {}
    busy = false;
  }
  setInterval(refresh, 8000);
  document.addEventListener("visibilitychange", refresh);
}

// Opens the copy kept here, when the server cannot say anything.
async function startOffline(userId) {
  if (loadedUser || failed) return;
  try { await launch(userId, chosen(userId)); }
  catch { showFailure(); }
}

const refused = error => error?.code === "42501" || /^PGRST30/.test(error?.code ?? "");
async function start(session) {
  if (loadedUser || starting || failed) return;
  if (!session) return welcome();
  if (session.access_token === rejectedToken || session.user.id === asking) return;
  starting = true;
  const userId = currentUser = session.user.id;
  memberName = nameFrom(session);
  keep(signedOut, null);
  wait("Chargement de ton carnet…");
  const reject = async () => {
    rejectedToken = session.access_token;
    await client.auth.signOut({scope:"local"});
    forgetUser();
    await welcome("Ta connexion a expiré. Reconnecte-toi.");
  };
  try {
    let notebooks;
    try { notebooks = await call(client, "whist_notebooks"); }
    catch (error) {
      if (refused(error)) return await reject();
      // No answer from the server: open the copy kept here if this account already used it.
      if (lastUser() !== userId) throw error;
      await launch(userId, chosen(userId));
      return;
    }
    if (await answerInvitation(notebooks)) return;
    if (!notebooks.length) return showFirst();
    // Before there were several notebooks, the copy on this device had no name: it is the first one.
    const old = stored(copyKey(userId));
    if (old && !stored(copyKey(userId, notebooks[0]))) {
      localStorage.setItem(copyKey(userId, notebooks[0]), old);
      localStorage.removeItem(copyKey(userId));
    }
    const notebook = notebooks.find(item => item.id === chosen(userId)?.id) ?? notebooks[0];
    let response = null;
    try {
      response = await fetch((native?.origin ?? "") + "/api/whist-state?" + new URLSearchParams({notebook:notebook.id}), {
        headers:{Authorization:"Bearer " + session.access_token},cache:"no-store",signal:AbortSignal.timeout(15000),
      });
    } catch {}
    if (response?.status === 401) return await reject();
    // Without an answer, only a copy already kept here can open.
    if (!response?.ok && !stored(copyKey(userId, notebook))) throw Error("Storage unavailable");
    keep(marker, userId);
    keep(choiceKey(userId), JSON.stringify(notebook));
    await launch(userId, notebook, response?.ok ? await response.json() : undefined);
  } catch {
    showFailure();
  } finally {
    starting = false;
  }
}

client.auth.onAuthStateChange((event, session) => {
  if (watching) return;
  if (event === "SIGNED_OUT") forgetUser();
  if (event === "PASSWORD_RECOVERY") {
    recovering = true;
    if (loadedUser) choosePassword();
  }
  if (loadedUser) {
    if (leaving) return;
    if (event === "SIGNED_OUT" || (session && session.user.id !== loadedUser)) location.reload();
  } else if (session) setTimeout(() => {void start(session);}, 0);
});

// Someone who takes the app off their Apple account on this iPhone is signed out here.
async function appleRevoked(session) {
  const apple = session.user.identities?.find(identity => identity.provider === "apple");
  if (!native || !apple) return false;
  try { return (await native.apple.state({user:apple.identity_data?.sub ?? apple.id})).revoked; }
  catch { return false; }
}

// Checks in the background that the server still knows the session of a notebook already on screen,
// and picks up its current name and members.
async function verifySession(userId) {
  const {data, error} = await client.auth.getSession();
  memberName = nameFrom(data?.session);
  if (!navigator.onLine || error?.name === "AuthRetryableFetchError") return;
  if (!data?.session || data.session.user.id !== userId) return sessionLost();
  if (await appleRevoked(data.session)) return sessionLost();
  let notebooks;
  try { notebooks = await call(client, "whist_notebooks"); }
  catch { return; }
  const open = window.whistAuth.notebook;
  const current = notebooks.find(item => item.id === open?.id);
  if (!open || leaving) return;
  if (!current) return accessLost();
  void checkReports();
  if (JSON.stringify(current) === JSON.stringify(open)) return;
  update(current);
  window.whistAuth.refresh?.();
}

document.addEventListener("visibilitychange", () => { if (!document.hidden && loadedUser && !leaving) void verifySession(loadedUser); });

if (boot?.guest) {
  navigation.hidden = false;
  accountButtons([["Se connecter", () => openDoor("login")], ["Créer un compte", () => openDoor("create")]]);
} else if (boot) {
  adopt(boot.user);
  void verifySession(boot.user);
} else if (watching) await startWatching(watching[1]);
else {
  const outcome = await client.auth.getSession();
  if (location.search) history.replaceState(null, "", location.pathname);
  const known = lastUser();
  if (outcome.data?.session) await start(outcome.data.session);
  // The session could not be renewed without a connection: the copy kept here still opens.
  else if (known && (!navigator.onLine || outcome.error?.name === "AuthRetryableFetchError")) await startOffline(known);
  else {
    if (known) forgetUser();
    await welcome(outcome.error ? "Ce lien a expiré ou a été ouvert dans un autre navigateur. Si tu viens de confirmer ton adresse, connecte-toi avec ton mot de passe. Sinon, demande un nouveau lien." : "");
  }
}

export {getAccessToken, sessionLost, accessLost, openNotebooks};
