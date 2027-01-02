// Builds the same pages as the site, then adds what the iPhone and Android apps need. Output: www/.
import {execFileSync} from "node:child_process";
import {cp, readdir, readFile, rename, rm, writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";

const here = path => new URL(path, import.meta.url);
const site = JSON.parse(await readFile(here("site.json"), "utf8"));
execFileSync(process.execPath, ["scripts/build-vercel.mjs"], {
  cwd:fileURLToPath(here("../")),
  stdio:"inherit",
  // "production" opens the real notebook, as the site does.
  env:{...process.env, VERCEL_ENV:"production", SUPABASE_URL:site.supabaseUrl, SUPABASE_PUBLISHABLE_KEY:site.supabasePublishableKey},
});
await rm(here("www/"), {recursive:true, force:true});
await cp(here("../vercel-public/"), here("www/"), {recursive:true});
// The app already carries its pages, so the site's offline copy has no use here.
await rm(here("www/sw.js"));
await build({
  bundle:true, format:"esm", platform:"browser", target:"es2022", minify:true,
  entryPoints:[fileURLToPath(here("native.mjs"))], outfile:fileURLToPath(here("www/native.mjs")),
  define:{WHIST_ORIGIN:JSON.stringify(site.origin)},
});
const page = await readFile(here("www/index.html"), "utf8");
const entry = '<script type="module" src="/boot.mjs">';
if (!page.includes(entry)) throw Error("The page no longer starts with boot.mjs.");
// Module scripts run in order: the app's functions are in place before the notebook opens.
await writeFile(here("www/index.html"), page.replace(entry, '<script type="module" src="/native.mjs"></script>\n  ' + entry));
// iOS may not know the .mjs extension and would then refuse the scripts, so the app uses .js.
for (const name of await readdir(here("www/"))) {
  if (!/\.(mjs|html)$/.test(name)) continue;
  const text = await readFile(here("www/" + name), "utf8");
  await writeFile(here("www/" + name), text.replace(/(["'`][./\w-]+)\.mjs(?=["'`])/g, "$1.js"));
  if (name.endsWith(".mjs")) await rename(here("www/" + name), here("www/" + name.replace(/mjs$/, "js")));
}
