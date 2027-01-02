// Shows where the version stands at Apple and, when asked, sends the draft submission to review.
import {api, identifier} from "./apple-api.mjs";

const send = process.argv[3] === "Envoyer à la validation";
const app = (await api("apps?filter[bundleId]=" + identifier)).find(item => item.attributes.bundleId === identifier);
if (!app) throw Error("App introuvable chez Apple.");
const version = (await api("apps/" + app.id + "/appStoreVersions?filter[platform]=IOS&limit=1"))[0];
const review = await api("appStoreVersions/" + version.id + "/appStoreReviewDetail");
const {versionString, appVersionState, releaseType} = version.attributes;
const demo = review.attributes.demoAccountRequired && !!review.attributes.demoAccountName && !!review.attributes.demoAccountPassword;
console.log(`Version ${versionString} : ${appVersionState}, mise en vente ${releaseType}, compte de démonstration ${demo ? "présent" : "absent"}.`);
const submissions = await api("reviewSubmissions?filter[app]=" + app.id + "&filter[platform]=IOS");
for (const {attributes} of submissions) console.log("Envoi : " + attributes.state + ", " + (attributes.submittedDate ?? "pas encore envoyé"));

if (send) {
  const draft = submissions.find(item => item.attributes.state === "READY_FOR_REVIEW");
  if (!draft) throw Error("Aucun brouillon prêt à envoyer.");
  if (!demo) throw Error("Le compte de démonstration manque.");
  const sent = await api("reviewSubmissions/" + draft.id, {type:"reviewSubmissions", id:draft.id, attributes:{submitted:true}}, "PATCH");
  console.log("Envoyé à Apple : " + sent.attributes.state);
}
