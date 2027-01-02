// Draws the App Store pictures (1320 x 2868) from the real screens, with made-up players and games.
// Needs Playwright: node fastlane/screenshots.mjs
// With --android, draws the ones of Google Play (1080 x 1920), its banner and its icon.
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {extname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {byId, calculateRound, rikikiPlan, rikikiPoints} from "../../score.mjs";

const {chromium} = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("../../", import.meta.url));
const android = process.argv.includes("--android");
const output = fileURLToPath(new URL(android ? "../play-store/" : "screenshots/fr-FR/", import.meta.url));
const types = {".mjs":"text/javascript", ".css":"text/css", ".svg":"image/svg+xml", ".png":"image/png", ".woff2":"font/woff2", ".html":"text/html"};
const server = createServer(async (request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  const file = extname(path) ? path : "/index.html";
  try {
    const body = await readFile(join(root, file));
    response.writeHead(200, {"Content-Type":types[extname(file)] ?? "application/octet-stream"}).end(body);
  } catch { response.writeHead(404).end(); }
}).listen(0);
const origin = "http://localhost:" + server.address().port;

const names = ["Louise", "Karim", "Sophie", "Thomas", "Nora"];
const roster = names.map((nickname, index) => ({id:"p" + index, nickname, aliases:[]}));
const base = {scoringVersion:2, overrides:{}, piccolo:false};
const day = 86400000;
const evening = Date.parse("2027-01-08T22:40:00+01:00");

function whist(deals, dealer, count = 4) {
  const game = {...base, players:names.slice(0, count), playerIds:roster.slice(0, count).map(player => player.id), dealer, rounds:[]};
  for (const [contract, takers, tricks] of deals) {
    const entries = takers.map(seat => ({seat, tricks:null, ...(byId[contract].outcomeOnly ? {won:tricks === byId[contract].target} : {})}));
    const values = calculateRound(game, game.rounds.length, byId[contract], entries, tricks, false, {});
    game.rounds.push({contract, entries, tricks, doubled:false, rules:{}, values});
  }
  return game;
}
function rikiki(deals, dealer, max) {
  const rules = {success:10, trick:2, miss:2};
  const settings = {min:1, max, shape:"updown", ...rules, hook:true, dealer};
  const plan = rikikiPlan(1, max);
  return {...base, type:"rikiki", players:names, playerIds:roster.map(player => player.id), dealer, plan, rules, hook:true, settings,
    rounds:deals.map(([bids, tricks], index) => {
      if (tricks.reduce((sum, made) => sum + made, 0) !== plan[index]) throw Error("Deal " + index + " does not add up");
      return {cards:plan[index], bids, tricks, values:bids.map((bid, seat) => rikikiPoints(bid, tricks[seat], rules))};
    })};
}
const evenings = [
  whist([["duo8", [0, 2], 9], ["solo6", [1], 7], ["duo9", [1, 3], 10], ["small", [2], 0], ["duo10", [0, 3], 9], ["ab9", [0], 10], ["duo8", [2, 3], 8], ["solo7", [1], 7]], 1),
  whist([["duo9", [1, 2], 9], ["duo8", [0, 1], 10], ["solo6", [3], 5], ["large", [1], 0], ["duo8", [0, 2], 8]], 2),
  whist([["solo7", [2], 8], ["duo8", [0, 3], 11], ["duo10", [1, 2], 10], ["solo6", [0], 6], ["trou", [2, 3], 9]], 0),
  whist([["duo8", [0, 1], 9], ["small", [3], 1], ["ab9", [2], 9], ["duo9", [0, 1], 11], ["solo6", [0], 7]], 3),
];
const cards = rikiki([
  [[0, 1, 0, 0, 1], [0, 1, 0, 0, 0]],
  [[1, 0, 1, 0, 1], [1, 0, 0, 0, 1]],
  [[1, 1, 0, 1, 1], [1, 1, 0, 1, 0]],
  [[2, 1, 0, 1, 1], [2, 1, 0, 0, 1]],
  [[1, 3, 1, 0, 2], [1, 2, 0, 0, 2]],
], 0, 7);
const finished = (game, id, ago) => ({...game, id, finished:evening - ago * day});
const notebook = {
  active:null, groups:[], last:names.slice(0, 4), lastPlayerIds:roster.slice(0, 4).map(player => player.id), lastType:"whist",
  overrides:{}, piccolo:false, roster, rosterVersion:2, rikikiSettings:null,
  history:[finished(evenings[0], "g1", 0), finished(cards, "g2", 7), finished(evenings[1], "g3", 14), finished(evenings[2], "g4", 21), finished(evenings[3], "g5", 28)],
};
const playing = whist([["duo8", [0, 2], 9], ["solo6", [1], 7], ["duo9", [1, 3], 10], ["small", [2], 0], ["duo10", [0, 3], 9], ["duo8", [2, 3], 8]], 1);

// The last deal of a Rikiki against the app: the advice plays until the table has cards on it and it is our turn.
const against = {level:"normal", length:"short", record:{whist:[3, 5], rikiki:[6, 9]}, daily:null,
  match:{kind:"rikiki", daily:false, level:"normal", seed:20270108, dealer:2, plan:[1, 2, 3, 4, 5, 6, 7], rules:{},
    rounds:[[10, 12, -2, 10], [12, 10, 10, -2], [14, -2, 12, 10], [-2, 12, 14, 12], [14, 10, -4, 12], [12, -2, 14, 10]]}};
async function playAgainst(page) {
  await page.locator('[data-action="solo-resume"]').click();
  const tip = page.locator('[data-action="solo-tip"]');
  for (let step = 0; step < 6; step++) {
    await tip.waitFor({timeout:20000});
    if (step > 1 && await page.locator(".solo-trick > *").count() >= 2) break;
    await tip.click();
    await page.locator(".pad .target, .hand-row .is-tip").first().click();
    await page.waitForTimeout(700);
  }
}

const shots = [
  {name:"1-whist", title:"Touchez.<br>C’est compté.", kind:"whist", path:"/partie", data:{...notebook, active:playing}},
  {name:"2-rikiki", title:"Le Rikiki,<br>pli par pli", kind:"rikiki", path:"/partie", data:{...notebook, active:cards, lastType:"rikiki"}},
  {name:"3-contre-l-app", title:"Seul ? Jouez<br>contre l’app", kind:"rikiki", path:"/contre-l-app", data:{...notebook, lastType:"rikiki"}, solo:against, before:playAgainst},
  {name:"4-classement", title:"Qui mène<br>la bande ?", kind:"whist", path:"/classements", data:notebook},
  {name:"5-fin", title:"Le podium<br>de la soirée", kind:"rikiki", path:"/historique/g2", data:notebook},
  {name:"6-accueil", title:"Deux jeux,<br>un carnet", kind:"whist", path:"/accueil", data:notebook, dark:true, shared:{name:"Les vendredis", members:5}},
];
const phone = android
  ? {page:{width:412, height:892}, insets:{top:36, bottom:24}, poster:{width:432, height:768}, scale:2.5, top:176, text:50, body:30, screen:22, hole:"left:50%;top:10px;width:16px;height:16px;margin-left:-8px;border-radius:8px", clock:"left:22px;top:7px"}
  : {page:{width:440, height:956}, insets:{top:62, bottom:34}, poster:{width:440, height:956}, scale:3, top:196, text:54, body:58, screen:50, hole:"left:50%;top:11px;width:100px;height:29px;margin-left:-50px;border-radius:15px", clock:"left:46px;top:15px"};
const fonts = `@font-face {font-family:Gabarito;src:url(${origin}/fonts/gabarito.woff2) format("woff2");font-weight:400 900}
      @font-face {font-family:Figtree;src:url(${origin}/fonts/figtree.woff2) format("woff2");font-weight:300 900}`;
const looks = {
  whist:{back:"#ffc83d", ink:"#123524"},
  rikiki:{back:"#ff8066", ink:"#1b1750"},
};
const browser = await chromium.launch();
try {
  for (const {name, title, kind, path, data, dark, shared, solo, before} of shots) {
    const context = await browser.newContext({viewport:phone.page, deviceScaleFactor:phone.scale, isMobile:true, hasTouch:true,
      colorScheme:dark ? "dark" : "light", locale:"fr-BE", timezoneId:"Europe/Brussels", reducedMotion:"reduce"});
    const page = await context.newPage();
    const failures = [];
    page.on("pageerror", error => failures.push(error.message));
    await (await context.newCDPSession(page)).send("Emulation.setSafeAreaInsetsOverride", {insets:phone.insets});
    await page.addInitScript(([value, notebook, solo, platform]) => {
      localStorage.setItem("carnet-whist-v1", value);
      if (solo) localStorage.setItem("whist-solo-v1", solo);
      window.whistNative = {origin:""};
      if (notebook) window.whistAuth = {notebook, openNotebooks() {}};
      document.addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.native = platform; });
    }, [JSON.stringify(data), shared ?? null, solo ? JSON.stringify(solo) : null, android ? "android" : "ios"]);
    await page.goto(origin + path);
    await page.locator("#app h1, #app h2").first().waitFor();
    await before?.(page);
    await page.evaluate(() => document.fonts.ready);
    const white = await page.evaluate(() => document.body.hasAttribute("data-painted") || document.documentElement.dataset.theme === "dark");
    const screen = (await page.screenshot()).toString("base64");
    if (failures.length) throw Error(name + ": " + failures.join(", "));
    // The same page then becomes the poster, so the fonts are at hand.
    const {back, ink} = looks[kind];
    await page.goto(origin + "/confidentialite.html");
    await page.setViewportSize(phone.poster);
    await page.setContent(`<!doctype html><style>
      ${fonts}
      * {box-sizing:border-box}
      body {margin:0;width:${phone.poster.width}px;height:${phone.poster.height}px;overflow:hidden;background:${back};color:${ink}}
      h1 {margin:0;padding:44px 32px 0;font:800 ${phone.text}px/1 Gabarito;letter-spacing:-.02em}
      .phone {position:absolute;left:50%;top:${phone.top}px;width:368px;height:791px;margin-left:-184px;padding:8px;border-radius:${phone.body}px;background:#0c0f0d}
      .screen {position:relative;width:352px;height:${352 * phone.page.height / phone.page.width}px;border-radius:${phone.screen}px;overflow:hidden}
      img {display:block;width:100%}
      .island {position:absolute;${phone.hole};background:#000}
      .clock {position:absolute;${phone.clock};font:600 15px/22px Figtree;color:${white ? "#fff" : "#13211a"}}
    </style><h1>${title}</h1><div class="phone"><div class="screen"><img src="data:image/png;base64,${screen}"><div class="clock">21:41</div><div class="island"></div></div></div>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({path:output + name + ".png", omitBackground:false});
    await context.close();
  }
  if (android) {
    const icon = await readFile(join(root, "icon.svg"), "utf8");
    // Google rounds the corners itself.
    const square = icon.replace('rx="21"', "");
    const draw = async (name, width, height, body) => {
      const page = await browser.newPage({viewport:{width, height}});
      await page.goto(origin + "/confidentialite.html");
      await page.setContent(`<!doctype html><style>${fonts} body {margin:0;width:${width}px;height:${height}px;overflow:hidden}</style>${body}`);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({path:output + name + ".png"});
      await page.close();
    };
    await draw("icone-512", 512, 512, square.replace("<svg", '<svg width="512" height="512"'));
    await draw("banniere-1024x500", 1024, 500, `<style>body {display:flex;align-items:center;gap:36px;box-sizing:border-box;padding:0 72px;background:#ffc83d;color:#123524}
      h1 {margin:0;font:800 104px/.95 Gabarito;letter-spacing:-.02em} p {margin:20px 0 0;font:600 30px/1.25 Figtree}</style>
      ${square.replace("<svg", '<svg width="380" height="380" style="flex:none"')}<div><h1>Whist<br>& Rikiki</h1><p>Le carnet de scores du groupe</p></div>`);
  }
} finally {
  await browser.close();
  server.close();
}
