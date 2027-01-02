// Talks to App Store Connect. Uses KEY_ID, ISSUER_ID and the key file given as first argument.
import {createPrivateKey, sign} from "node:crypto";
import {readFileSync} from "node:fs";

export const identifier = "be.kadeon.whist";
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const body = encode({alg:"ES256", kid:process.env.KEY_ID, typ:"JWT"}) + "." +
  encode({iss:process.env.ISSUER_ID, iat:now, exp:now + 600, aud:"appstoreconnect-v1"});
const signature = sign("sha256", Buffer.from(body), {key:createPrivateKey(readFileSync(process.argv[2])), dsaEncoding:"ieee-p1363"});
const token = body + "." + signature.toString("base64url");

export async function api(path, data, method = data ? "POST" : "GET") {
  const response = await fetch("https://api.appstoreconnect.apple.com/v1/" + path, {
    method,
    headers:{Authorization:"Bearer " + token, "Content-Type":"application/json"},
    body:data && JSON.stringify({data}),
  });
  const answer = await response.json();
  if (!response.ok) throw Error(response.status + " " + (answer.errors ?? []).map(error => error.detail).join(" "));
  return answer.data;
}
