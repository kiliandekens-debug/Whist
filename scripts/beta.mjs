// The beta is the same app at another address. It must be recognisable and must never reach the real notebooks.
const name = "Whist &amp; Rikiki";

// True when the beta has its own database; refuses the one of the real site.
export function betaStorage(url, realUrl) {
  if (!url) return false;
  if (new URL(url).host === new URL(realUrl).host) throw Error("The beta must not use the real database.");
  return true;
}

export function asBeta(html) {
  return html
    .replace("<title>" + name, "<title>Bêta " + name)
    .replace(`name="application-name" content="${name}"`, 'name="application-name" content="Whist bêta"')
    .replace(`name="apple-mobile-web-app-title" content="${name}"`, 'name="apple-mobile-web-app-title" content="Whist bêta"')
    .replace('href="/icon.svg" type="image/svg+xml"', 'href="/icon-192.png" type="image/png"')
    .replace("</title>", '</title>\n  <meta name="robots" content="noindex">')
    .replace('<main id="app">', '<div class="beta-mark" role="note">Bêta</div>\n  <main id="app">');
}

export function betaManifest(text) {
  const manifest = JSON.parse(text);
  // The drawn icon carries no beta mark.
  const icons = manifest.icons.filter(icon => icon.type === "image/png");
  return JSON.stringify({...manifest, name:"Whist bêta", short_name:"Whist bêta", icons}, null, 2) + "\n";
}
