// Opens the Android app on a running emulator, tries what it adds to the pages, and takes pictures.
import {execFileSync} from "node:child_process";
import {mkdirSync, writeFileSync} from "node:fs";
import assert from "node:assert/strict";

const id = "be.kadeon.whist";
const shots = "build/shots-android/";
mkdirSync(shots, {recursive:true});
const adb = (...args) => execFileSync("adb", args, {maxBuffer:64e6});
const shell = (...args) => adb("shell", ...args).toString().trim();
const pause = ms => new Promise(done => setTimeout(done, ms));
const picture = name => writeFileSync(shots + name + ".png", adb("exec-out", "screencap", "-p"));
async function until(what, ready, seconds = 60) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await pause(500)) {
    try { const value = await ready(); if (value) return value; } catch {}
  }
  picture("echec");
  console.log(shell("dumpsys", "window").split("\n").filter(line => /mCurrentFocus|mFocusedApp/.test(line)).join("\n"));
  console.log(adb("logcat", "-d", "-t", "250").toString());
  // A frozen app: why the phone says so, the load at that time, and what the app was doing.
  const frozen = shell("dumpsys", "dropbox", "--print", "data_app_anr");
  for (const [start, length] of [["Subject:", 3000], ["CPU usage", 2500], ['"main" prio', 5000]]) {
    const at = frozen.indexOf(start);
    if (at >= 0) console.log("FROZEN", frozen.slice(at, at + length));
  }
  throw Error("Never happened: " + what);
}
const inFront = () => shell("dumpsys", "activity", "activities").split("\n").some(line => /ResumedActivity/.test(line) && line.includes(id));
const launch = () => shell("am", "start", "-W", "-n", id + "/.MainActivity");

// The pages of a debug build answer on a local socket, as in Chrome's own tools.
let socket, asked = 0;
async function connect() {
  const pid = await until("the app's process", () => shell("pidof", id));
  adb("forward", "tcp:9333", "localabstract:webview_devtools_remote_" + pid);
  const target = await until("the page", async () => (await (await fetch("http://127.0.0.1:9333/json")).json()).find(item => item.type === "page"));
  socket?.close();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
}
const run = code => new Promise((resolve, reject) => {
  const number = ++asked;
  const late = setTimeout(() => reject(Error("No answer: " + code)), 8000);
  const answer = ({data}) => {
    const message = JSON.parse(data);
    if (message.id !== number) return;
    clearTimeout(late);
    socket.removeEventListener("message", answer);
    const problem = message.error ?? message.result.exceptionDetails;
    if (problem) reject(Error(JSON.stringify(problem)));
    else resolve(message.result.result.value);
  };
  socket.addEventListener("message", answer);
  socket.send(JSON.stringify({id:number, method:"Runtime.evaluate", params:{expression:code, awaitPromise:true, returnByValue:true, userGesture:true}}));
});
// A web view can swap the page it starts with for another one: ask again from the start.
const page = name => until("the page " + name, async () => {
  if (await run(`document.body?.dataset.page === ${JSON.stringify(name)}`).catch(() => false)) return true;
  await connect();
});
const back = () => shell("input", "keyevent", "4");

shell("settings", "put", "secure", "immersive_mode_confirmations", "confirmed");
shell("cmd", "uimode", "night", "no");
adb("install", "-r", "android/app/build/outputs/apk/debug/app-debug.apk");
launch();
await connect();
await page("home");
await pause(5000);
picture("1-accueil");
console.log("WebView", await run("navigator.userAgent"), "| haut", await run("getComputedStyle(document.querySelector('.status-bar-fill')).height"));
assert.equal(await run("matchMedia('(prefers-color-scheme: dark)').matches"), false);
assert.equal(await run("document.documentElement.dataset.native + window.whistNative.platform"), "androidandroid");

// What the app adds to the pages.
await run("navigator.wakeLock.request('screen').then(lock => lock.release())");
console.log("site", await run("fetch(whistNative.origin + '/api/whist-state', {headers:{Authorization:'Bearer x'}}).then(answer => answer.status, String)"));
assert.equal(await run("whistNative.google.authorize({}).catch(error => error.code)"), "failed");
console.log("Google sans compte", await Promise.race([pause(5000).then(() => "fenêtre ouverte"),
  run("whistNative.google.authorize({clientId:'1-a.apps.googleusercontent.com', nonce:'x'}).catch(error => error.code + ' ' + error.message)")]));
// Without an account on the phone, Google may offer to add one on a screen of its own, which takes a while to come.
await pause(4000);
launch();
await pause(3000);
await page("home");

// Apple: the browser opens, a wrong answer is refused, and closing it counts as a change of mind.
const apple = "window.answer = null, whistNative.apple.authorize({nonce:'x'}).then(() => answer = 'ok', error => answer = error.code ?? error.message), 1";
const comeBack = query => shell("am", "start", "-a", "android.intent.action.VIEW", "-d", `'be.kadeon.whist://apple?${query}'`, id);
await run(apple);
await until("the browser", () => !inFront());
await pause(3000);
picture("2-apple-navigateur");
comeBack("state=other\\&id_token=a.b.c");
await until("the app again", inFront);
assert.equal(await until("the refusal", () => run("answer")), "Another answer");
await run(apple);
await until("the browser", () => !inFront());
// The browser may open a second screen of its own.
await pause(3000);
launch();
assert.equal(await until("the change of mind", () => run("answer")), "canceled");
await until("the app again", inFront);

// The back gesture: a dialog, then the previous page, then out of the app, which stays as it was.
await run("document.querySelector('[data-action=settings]').click()");
await page("settings");
await pause(3000);
picture("3-reglages");
await run("document.querySelector('#backup-button').click()");
await until("the dialog", () => run("!!document.querySelector('dialog[open]')"));
back();
await until("the dialog closed", () => run("!document.querySelector('dialog[open]')"));
assert.equal(await run("document.body.dataset.page"), "settings");
back();
await page("home");
back();
await until("the phone's home screen", () => !inFront());
await pause(1000);
picture("4-sortie");
launch();
await until("the app again", inFront);

// A game against the app, in both themes, then the share sheet.
await run("location.assign('/contre-l-app')");
await pause(3000);
await connect();
picture("5-contre-l-app");
shell("cmd", "uimode", "night", "yes");
await run("location.assign('/accueil')");
await pause(3000);
await connect();
await page("home");
await pause(1500);
picture("6-accueil-sombre");
await run("document.querySelector('[data-action=settings]').click()");
await pause(1000);
picture("7-reglages-sombre");
await run(`window.shared = null, navigator.share({files:[new File(["{}"], "carnet-whist.json", {type:"application/json"})]}).then(() => shared = "ok", error => shared = error.name), 1`);
await until("the share sheet", () => !inFront());
await pause(2500);
picture("8-partage");
back();
await until("the sheet closed", inFront);
assert.equal(await until("its answer", () => run("shared")), "AbortError");
shell("cmd", "uimode", "night", "no");

// The version meant for Google Play is reduced and optimised: it has to open as well.
socket.close();
adb("uninstall", id);
adb("logcat", "-c");
adb("install", "android/app/build/outputs/apk/release/app-release.apk");
launch();
await pause(9000);
picture("9-version-finale");
assert.ok(inFront());
assert.ok(!/FATAL EXCEPTION/.test(adb("logcat", "-d").toString()));
console.log("Tout est passé.");
