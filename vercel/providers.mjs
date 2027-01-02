// "Continuer avec Apple" and "Continuer avec Google": the system sheets in the phone apps, their own windows on the site.
// Each hands over a token that Supabase checks; no secret is involved.
import googleIds from "./google.json";

const native = window.whistNative;
const appleId = "be.kadeon.whist.web";
// Public identifiers given by Google, empty until they exist: its button then stays hidden.
// Android asks with the one of the site, and Google recognises the app by its signature.
const googleId = googleIds[native?.platform === "ios" ? "ios" : "web"];

const appleLogo = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>';
const googleLogo = '<svg aria-hidden="true" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.27 14.29a7.1 7.1 0 0 1 0-4.58V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42A11.97 11.97 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"/></svg>';

const scripts = {};
// Loaded ahead: a window only opens as the direct answer to a touch.
function load(address) {
  return scripts[address] ??= new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = address;
    tag.onload = resolve;
    tag.onerror = () => { delete scripts[address]; reject(Error("network")); };
    document.head.append(tag);
  });
}

// The provider signs the fingerprint; Supabase gets the original, which proves that the answer is ours.
async function newProof() {
  const nonce = crypto.randomUUID();
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce)));
  return {nonce, hashed:[...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("")};
}

function button(kind, logo, label) {
  const element = document.createElement("button");
  element.type = "button";
  element.className = "btn " + kind;
  element.id = "login-" + kind;
  element.innerHTML = logo + label;
  return element;
}

// `use` receives a function that returns {provider, token, nonce, name}, or null when the person closed the window.
async function apple(box, use) {
  if (!native) await load("https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/fr_FR/appleid.auth.js");
  let proof = await newProof();
  const element = button("apple", appleLogo, "Continuer avec Apple");
  element.addEventListener("click", () => use(async () => {
    const {nonce, hashed} = proof;
    void newProof().then(next => { proof = next; });
    try {
      if (native) return {provider:"apple", nonce, ...await native.apple.authorize({nonce:hashed})};
      AppleID.auth.init({clientId:appleId, scope:"name email", redirectURI:location.origin, usePopup:true, nonce:hashed});
      const {authorization, user} = await AppleID.auth.signIn();
      return {provider:"apple", nonce, token:authorization.id_token, name:user?.name?.firstName ?? ""};
    } catch (error) {
      if (error?.code === "canceled" || ["popup_closed_by_user", "user_cancelled_authorize", "user_trigger_new_signin_flow"].includes(error?.error)) return null;
      throw error;
    }
  }));
  box.append(element);
}

function firstName(token) {
  try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)))).given_name ?? ""; }
  catch { return ""; }
}

async function google(box, use) {
  const {nonce, hashed} = await newProof();
  const answer = token => ({provider:"google", nonce, token, name:firstName(token)});
  if (native) {
    const element = button("google", googleLogo, "Continuer avec Google");
    element.addEventListener("click", () => use(async () => {
      try { return answer((await native.google.authorize({clientId:googleId, nonce:hashed})).token); }
      catch (error) {
        if (error?.code === "canceled") return null;
        throw error;
      }
    }));
    return box.append(element);
  }
  await load("https://accounts.google.com/gsi/client");
  // On a site, Google only hands its token to the button that it draws itself.
  const place = document.createElement("div");
  place.className = "google-place";
  box.append(place);
  window.google.accounts.id.initialize({client_id:googleId, nonce:hashed, callback:({credential}) => use(async () => answer(credential))});
  window.google.accounts.id.renderButton(place, {type:"standard", theme:"outline", size:"large", shape:"pill", text:"continue_with", locale:"fr", width:Math.min(400, box.clientWidth)});
}

// Adds the buttons that can work here: Supabase accepts the provider, and the provider knows this address.
export async function offerProviders({url, key, preview}, box, use) {
  if (preview) return false;
  let external;
  try {
    const response = await fetch(url + "/auth/v1/settings", {headers:{apikey:key}, signal:AbortSignal.timeout(8000)});
    external = (await response.json()).external ?? {};
  } catch { return false; }
  if (external.apple) await apple(box, use).catch(() => {});
  if (external.google && googleId) await google(box, use).catch(() => {});
  return box.childElementCount > 0;
}
