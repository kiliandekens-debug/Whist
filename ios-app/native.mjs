// Runs first in the iPhone app and gives the pages what Safari normally offers.
import {registerPlugin, SystemBars, SystemBarsStyle} from "@capacitor/core";
import {Directory, Filesystem} from "@capacitor/filesystem";
import {Share} from "@capacitor/share";
import {KeepAwake} from "@capacitor-community/keep-awake";

// The app's own, in AppleSignIn.swift and GoogleSignIn.swift.
window.whistNative = {origin:WHIST_ORIGIN, apple:registerPlugin("AppleSignIn"), google:registerPlugin("GoogleSignIn")};
const root = document.documentElement;
root.dataset.native = "ios";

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
const matchClock = () => {
  const light = root.dataset.theme === "dark" || document.body.hasAttribute("data-painted");
  void SystemBars.setStyle({style:light ? SystemBarsStyle.Dark : SystemBarsStyle.Light}).catch(() => {});
};
new MutationObserver(matchClock).observe(root, {attributes:true, attributeFilter:["data-theme"]});
new MutationObserver(matchClock).observe(document.body, {attributes:true, attributeFilter:["data-painted"]});
matchClock();
const markScroll = () => root.toggleAttribute("data-scrolled", window.scrollY > 0);
window.addEventListener("scroll", markScroll, {passive:true});
