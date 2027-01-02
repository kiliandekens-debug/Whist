// Runs first in the iPhone and Android apps and gives the pages what the browser normally offers.
import {Capacitor, registerPlugin, SystemBars, SystemBarsStyle} from "@capacitor/core";
import {Directory, Filesystem} from "@capacitor/filesystem";
import {Share} from "@capacitor/share";
import {KeepAwake} from "@capacitor-community/keep-awake";

const root = document.documentElement;
const platform = root.dataset.native = Capacitor.getPlatform();
// The app's own: AppleSignIn.swift and GoogleSignIn.swift on iPhone, WebSignIn.java and GoogleSignIn.java on Android.
window.whistNative = {platform, origin:WHIST_ORIGIN, back, google:registerPlugin("GoogleSignIn"),
  apple:platform === "android" ? appleOnAndroid(registerPlugin("WebSignIn")) : registerPlugin("AppleSignIn")};

// Apple's page answers the site (api/apple.mjs), which hands the answer to this app and to no other.
function appleOnAndroid(browser) {
  return {
    async authorize({nonce}) {
      const state = crypto.randomUUID();
      const {url} = await browser.open({url:"https://appleid.apple.com/auth/authorize?" + new URLSearchParams({
        client_id:"be.kadeon.whist.web", redirect_uri:WHIST_ORIGIN + "/api/apple", response_type:"code id_token",
        response_mode:"form_post", scope:"name email", state, nonce,
      }).toString().replaceAll("+", "%20")});
      const answer = new URL(url).searchParams;
      if (answer.get("state") !== state) throw Error("Another answer");
      if (answer.get("error") === "user_cancelled_authorize") throw Object.assign(Error("Canceled"), {code:"canceled"});
      if (!answer.get("id_token")) throw Error("No token");
      return {token:answer.get("id_token"), name:answer.get("name") ?? ""};
    },
    // Android does not know whether someone took the app off their Apple account.
    state:async () => ({revoked:false}),
  };
}

// Android's back gesture, asked by MainActivity.java. False on the first page: the app then steps aside.
function back() {
  const dialog = document.querySelector("dialog[open]");
  if (dialog) dialog.close();
  else if (!document.body.dataset.page || document.body.dataset.page === "home") return false;
  else if (history.length > 1) history.back();
  else location.replace("/accueil");
  return true;
}

const offer = (name, value) => Object.defineProperty(navigator, name, {configurable:true, value});

const base64 = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

offer("canShare", () => true);
offer("share", async ({title, text, url, files = []}) => {
  const paths = [];
  for (const file of files) {
    const {uri} = await Filesystem.writeFile({path:file.name, data:await base64(file), directory:Directory.Cache});
    paths.push(uri);
  }
  try {
    await Share.share({title, text, url, ...(paths.length ? {files:paths} : {})});
  } catch (error) {
    // The pages expect the browser's own signal when the sheet is closed.
    if (/cancel/i.test(error?.message ?? "")) throw new DOMException("Share canceled", "AbortError");
    throw error;
  }
});

offer("wakeLock", {
  async request() {
    await KeepAwake.keepAwake();
    const lock = new EventTarget();
    lock.release = async () => {
      await KeepAwake.allowSleep();
      lock.dispatchEvent(new Event("release"));
    };
    return lock;
  },
});

// The clock is white on a dark theme and on the colour of a game, black on a white page.
// Before version 140, Android's web view stays below the clock, on the plain colour of the theme.
const behindClock = platform !== "android" || Number(navigator.userAgent.match(/Chrome\/(\d+)/)?.[1]) >= 140;
const matchClock = () => {
  const light = root.dataset.theme === "dark" || behindClock && document.body.hasAttribute("data-painted");
  void SystemBars.setStyle({style:light ? SystemBarsStyle.Dark : SystemBarsStyle.Light}).catch(() => {});
};
new MutationObserver(matchClock).observe(root, {attributes:true, attributeFilter:["data-theme"]});
new MutationObserver(matchClock).observe(document.body, {attributes:true, attributeFilter:["data-painted"]});
matchClock();
const markScroll = () => root.toggleAttribute("data-scrolled", window.scrollY > 0);
window.addEventListener("scroll", markScroll, {passive:true});
