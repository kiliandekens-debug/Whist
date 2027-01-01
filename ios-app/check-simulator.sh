#!/usr/bin/env bash
# Opens the simulator build and takes pictures: sign-in, notebook, dark theme, share sheet, home screen.
set -euo pipefail
app=build/sim/Build/Products/Debug-iphonesimulator/App.app
id=be.kadeon.whist
mkdir -p build/shots
device=$(xcrun simctl list devices available -j | node -e '
  const {devices} = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const phone = Object.values(devices).flat().filter(d => /^iPhone 1\d Pro Max/.test(d.name)).at(-1);
  if (!phone) throw Error("No iPhone simulator");
  console.error(phone.name);
  console.log(phone.udid);')
xcrun simctl bootstatus "$device" -b >/dev/null
open_app() {
  xcrun simctl terminate "$device" $id 2>/dev/null || true
  xcrun simctl install "$device" "$app"
  xcrun simctl launch "$device" $id
  sleep "$2"
  xcrun simctl io "$device" screenshot "build/shots/$1.png"
}
open_app 1-connexion 25
# Closing the app leaves the home screen, where the name and the icon can be checked.
xcrun simctl terminate "$device" $id
sleep 4
xcrun simctl io "$device" screenshot build/shots/5-accueil-iphone.png

# Without an account in CI, the notebook opens directly, and a script tries what the app adds.
page="$app/public/index.html"
cp "$page" build/index.html
sed 's#/boot\.js#/app.js#' build/index.html > "$page"
open_app 2-carnet 12
xcrun simctl ui "$device" appearance dark
open_app 3-sombre 12
xcrun simctl ui "$device" appearance light
cat > "$app/public/check.js" <<'JS'
const say = [];
const attempt = async (name, run) => { try { say.push(name + " ok " + ((await run()) ?? "")); } catch (error) { say.push(name + " ÉCHEC " + error); } };
await attempt("écran allumé", async () => { const lock = await navigator.wakeLock.request("screen"); await lock.release(); });
await attempt("site", async () => {
  const response = await fetch(window.whistNative.origin + "/api/whist-state", {headers:{Authorization:"Bearer x"}});
  return response.status;
});
await attempt("Apple", async () => JSON.stringify(await window.whistNative.apple.state({user:"x"})));
await attempt("Google", () => window.whistNative.google.authorize({}).catch(error => error.code));
document.body.insertAdjacentHTML("afterbegin", '<pre style="padding:80px 20px 0;white-space:pre-wrap;font-size:14px"></pre>');
document.querySelector("pre").textContent = say.join("\n");
await navigator.share({files:[new File(["{}"], "carnet-whist.json", {type:"application/json"})]});
JS
sed 's#/boot\.js"></script>#/app.js"></script><script type="module" src="/check.js"></script>#' build/index.html > "$page"
open_app 4-partage 20

# Small copies in the log, readable where the full-size pictures cannot be downloaded.
for shot in build/shots/*.png; do
  sips -s format jpeg -s formatOptions 55 --resampleWidth 420 "$shot" --out build/small.jpg >/dev/null
  echo "PICTURE $(basename "$shot" .png) $(base64 -i build/small.jpg | tr -d '\n')"
done
