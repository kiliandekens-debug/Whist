// Writes the App Store Connect key from PRIVATE_KEY to the given file.
// A key pasted from a phone often loses its line breaks or gets long dashes: only its content matters.
import {createPrivateKey} from "node:crypto";
import {writeFileSync} from "node:fs";

const pasted = process.env.PRIVATE_KEY ?? "";
const stop = message => { console.log("::error::" + message); process.exit(1); };
if (!pasted.trim()) stop("Le secret APPLE_PRIVATE_KEY manque dans GitHub.");
const body = pasted.replace(/\\n/g, "\n")
  .replace(/[-\u2010-\u2015\u2212\s]*(BEGIN|END)\s*PRIVATE\s*KEY[-\u2010-\u2015\u2212\s]*/gi, "")
  .replace(/[^A-Za-z0-9+/=]/g, "");
const key = "-----BEGIN PRIVATE KEY-----\n" + (body.match(/.{1,64}/g) ?? []).join("\n") + "\n-----END PRIVATE KEY-----\n";
try {
  if (createPrivateKey(key).asymmetricKeyType !== "ec") throw Error();
} catch {
  // Sizes only: nothing here reveals the key.
  stop("APPLE_PRIVATE_KEY n'est pas une clé complète (BEGIN : " + /BEGIN/i.test(pasted) + ", END : " + /END/i.test(pasted) +
    ", " + body.length + " caractères utiles sur environ 200). Colle tout le texte du fichier .p8.");
}
writeFileSync(process.argv[2], key, {mode:0o600});
console.log("Clé Apple lisible.");
