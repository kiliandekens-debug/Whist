// Turns on "Sign in with Apple" for the app's identifier at Apple, once. Uses KEY_ID, ISSUER_ID and the key file.
import {createPrivateKey, sign} from "node:crypto";
import {readFileSync} from "node:fs";

const identifier = "be.kadeon.whist";
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const body = encode({alg:"ES256", kid:process.env.KEY_ID, typ:"JWT"}) + "." +
  encode({iss:process.env.ISSUER_ID, iat:now, exp:now + 600, aud:"appstoreconnect-v1"});
const signature = sign("sha256", Buffer.from(body), {key:createPrivateKey(readFileSync(process.argv[2])), dsaEncoding:"ieee-p1363"});
const token = body + "." + signature.toString("base64url");

async function api(path, data) {
  const response = await fetch("https://api.appstoreconnect.apple.com/v1/" + path, {
    method:data ? "POST" : "GET",
    headers:{Authorization:"Bearer " + token, "Content-Type":"application/json"},
    body:data && JSON.stringify({data}),
  });
  const answer = await response.json();
  if (!response.ok) throw Error(response.status + " " + (answer.errors ?? []).map(error => error.detail).join(" "));
  return answer.data;
}

const found = (await api("bundleIds?filter[identifier]=" + identifier + "&limit=200")).find(item => item.attributes.identifier === identifier);
if (!found) throw Error("Identifiant " + identifier + " introuvable chez Apple.");
const capabilities = await api("bundleIds/" + found.id + "/bundleIdCapabilities");
if (capabilities.some(item => item.attributes.capabilityType === "APPLE_ID_AUTH")) console.log("« Se connecter avec Apple » est déjà activé.");
else {
  await api("bundleIdCapabilities", {
    type:"bundleIdCapabilities",
    attributes:{capabilityType:"APPLE_ID_AUTH", settings:[{key:"APPLE_ID_AUTH_APP_CONSENT", options:[{key:"PRIMARY_APP_CONSENT"}]}]},
    relationships:{bundleId:{data:{type:"bundleIds", id:found.id}}},
  });
  console.log("« Se connecter avec Apple » vient d'être activé.");
}
