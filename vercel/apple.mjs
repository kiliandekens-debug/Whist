// "Continuer avec Apple": the system sheet in the iPhone app, Apple's own window on the site.
// Both hand over a token that Supabase checks; no Apple secret is involved.
const serviceId = "be.kadeon.whist.web";
const script = "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/fr_FR/appleid.auth.js";
const native = window.whistNative;
const logo = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>';
export const appleButton = `<button class="btn apple" type="button" id="login-apple">${logo}Continuer avec Apple</button>`;

let ready;
// Loaded ahead: the window only opens as the direct answer to a touch.
function load() {
  return ready ??= new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = script;
    tag.onload = resolve;
    tag.onerror = () => { ready = null; reject(Error("network")); };
    document.head.append(tag);
  });
}

const fingerprint = async text => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))]
  .map(byte => byte.toString(16).padStart(2, "0")).join("");
let proof;
async function renew() {
  const nonce = crypto.randomUUID();
  proof = {nonce, hashed:await fingerprint(nonce)};
}

// Gets everything ready, and tells whether it can work here: Supabase accepts Apple, and Apple knows this address.
export async function prepareApple({url, key, preview}) {
  if (preview) return false;
  try {
    const response = await fetch(url + "/auth/v1/settings", {headers:{apikey:key}, signal:AbortSignal.timeout(8000)});
    if (!(await response.json()).external?.apple) return false;
    await Promise.all([renew(), native || load()]);
    return true;
  } catch { return false; }
}

// Returns {token, nonce, name}, or null when the person closed Apple's window.
export async function askApple() {
  const {nonce, hashed} = proof;
  void renew();
  try {
    if (native) return {nonce, ...await native.apple.authorize({nonce:hashed})};
    AppleID.auth.init({clientId:serviceId, scope:"name email", redirectURI:location.origin, usePopup:true, nonce:hashed});
    const {authorization, user} = await AppleID.auth.signIn();
    return {nonce, token:authorization.id_token, name:user?.name?.firstName ?? ""};
  } catch (error) {
    if (error?.code === "canceled" || ["popup_closed_by_user", "user_cancelled_authorize", "user_trigger_new_signin_flow"].includes(error?.error)) return null;
    throw error;
  }
}
