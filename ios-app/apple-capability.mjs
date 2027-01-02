// Turns on "Sign in with Apple" for the app's identifier at Apple, once. Uses KEY_ID, ISSUER_ID and the key file.
import {api, identifier} from "./apple-api.mjs";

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
