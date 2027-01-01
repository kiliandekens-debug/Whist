// The first script of the page. It is tiny on purpose: a device that already opened the
// notebook shows it straight from its own copy, and the sign-in code loads afterwards.
const config = WHIST_CONFIG;
const marker = "whist-last-user" + (config.preview ? ":preview" : "");
const read = name => { try { return localStorage.getItem(name); } catch { return null; } };
const known = read(marker);
let notebook = null;
try { notebook = JSON.parse(read("whist-notebook:" + known + (config.preview ? ":preview" : ""))); } catch {}
const apart = /^\/(suivre\/[0-9a-f]{64}|rejoindre\/[A-Za-z0-9]{8})\/?$/.test(location.pathname);
// Someone who never signed in here keeps a notebook on this device, without an account.
const guest = !known && !read("whist-supabase-auth") && !read("whist-signed-out") && !read("whist-invitation");

// A follow link, an invitation, a sign-in link (it carries a code) or an account whose
// notebook is not known yet all need the full entry.
if (apart || location.search || (!guest && !notebook)) await import("./auth.mjs");
else {
  const boot = window.whistBoot = {user:guest ? null : known, guest, auth:null};
  const auth = () => boot.auth ??= import("./auth.mjs");
  document.body.dataset.storage = guest ? "local" : "supabase";
  if (!guest) document.body.dataset.storageKey = "carnet-whist-v1:" + known + ":" + notebook.id + (config.preview ? ":preview" : "");
  window.whistAuth = {
    notebook:guest ? null : notebook,
    openNotebooks:async () => (await auth()).openNotebooks(),
    getAccessToken:async () => (await auth()).getAccessToken(),
    sessionLost:async () => (await auth()).sessionLost(),
    accessLost:async () => (await auth()).accessLost(),
  };
  try {
    await import("./app.mjs");
  } catch {
    // The copy of the app is missing: let the full entry say so.
    delete window.whistBoot;
    delete document.body.dataset.storage;
    delete document.body.dataset.storageKey;
  }
  await auth();
}
