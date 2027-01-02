import {mkdir, readFile, writeFile, copyFile, cp, rm} from "node:fs/promises";
import {build} from "esbuild";
import {stamp} from "./version.mjs";
import {asBeta, betaManifest, betaStorage} from "./beta.mjs";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
const beta = process.env.WHIST_BETA === "1";
const site = JSON.parse(await readFile(new URL("../ios-app/site.json", import.meta.url), "utf8"));
// Without a database of its own, the beta keeps everything on the device and has no accounts.
const accounts = !beta || betaStorage(url, site.supabaseUrl);
if (accounts && (!url?.startsWith("https://") || !key || key.startsWith("sb_secret_"))) {
  throw Error("Configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY before building.");
}
const output = new URL("../vercel-public/", import.meta.url);
await rm(output, {recursive:true,force:true});
await mkdir(output, {recursive:true});
for (const name of ["app.mjs","cloud.mjs","score.mjs","players.mjs","engine.mjs","solo.mjs","style.css","confidentialite.html","conditions.html","cards.svg","icon.svg","apple-touch-icon.png","sw.js","manifest.webmanifest","icon-192.png","icon-512.png","icon-maskable-512.png"]) {
  await copyFile(new URL("../" + name, import.meta.url), new URL(name, output));
}
await cp(new URL("../fonts/", import.meta.url), new URL("fonts/", output), {recursive:true});
let html = await readFile(new URL("../index.html", import.meta.url), "utf8");
if (accounts) html = html.replace('src="/app.mjs"', 'src="/boot.mjs"');
const commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7);
html = await stamp(html, beta ? "bêta " + (commit ?? "") : process.env.VERCEL_ENV !== "production" && commit ? "aperçu " + commit : "");
if (beta) {
  html = asBeta(html);
  const manifest = await readFile(new URL("../manifest.webmanifest", import.meta.url), "utf8");
  await writeFile(new URL("manifest.webmanifest", output), betaManifest(manifest));
  // Same names as the real icons, so the two apps can be told apart on a home screen.
  await cp(new URL("../beta/", import.meta.url), output, {recursive:true});
}
await writeFile(new URL("index.html", output), html);
if (accounts) {
  const preview = process.env.VERCEL_ENV !== "production";
  const common = {bundle:true, format:"esm", platform:"browser", target:"es2022", minify:true, external:["./app.mjs", "./auth.mjs"]};
  // The boot script only needs to know which notebook it is; the sign-in entry carries Supabase.
  await build({...common, entryPoints:["vercel/boot.mjs"], outfile:"vercel-public/boot.mjs", define:{WHIST_CONFIG:JSON.stringify({preview})}});
  await build({...common, entryPoints:["vercel/auth.mjs"], outfile:"vercel-public/auth.mjs", define:{WHIST_CONFIG:JSON.stringify({url, key, preview})}});
}
