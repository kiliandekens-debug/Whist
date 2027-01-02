// Apple's page answers here when someone signs in from the Android app. The answer goes back to that app, by name,
// so that no other app can receive it. Nothing is kept, and the app checks that it asked for this answer.
const pattern = {id_token:/^[\w-]+\.[\w-]+\.[\w-]+$/, state:/^[\w-]{1,100}$/, error:/^\w{1,60}$/};

function firstName(user) {
  try { return String(JSON.parse(user).name.firstName ?? "").trim().slice(0, 30); }
  catch { return ""; }
}

export default {
  async fetch(request) {
    if (request.method !== "POST") return new Response(null, {status:405, headers:{Allow:"POST"}});
    let form;
    try { form = await request.formData(); }
    catch { return new Response(null, {status:400}); }
    const answer = [];
    for (const [name, allowed] of Object.entries(pattern)) {
      const value = form.get(name);
      if (typeof value === "string" && allowed.test(value)) answer.push(name + "=" + value);
    }
    const name = firstName(form.get("user"));
    if (name) answer.push("name=" + encodeURIComponent(name).replaceAll("'", "%27"));
    const address = "intent://apple?" + answer.join("&amp;") + "#Intent;scheme=be.kadeon.whist;package=be.kadeon.whist;end";
    return new Response(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark">
<title>Whist &amp; Rikiki</title><meta http-equiv="refresh" content="0;url=${address}">
<style>body{display:grid;place-content:center;min-height:90vh;margin:0;padding:20px;text-align:center;font:18px/1.5 system-ui,sans-serif}a{display:block;padding:14px 24px;border-radius:99px;background:#0b5b3e;color:#fff;font-weight:600;text-decoration:none}</style></head>
<body><p>Presque fini.</p><a href="${address}">Revenir dans l’app</a></body></html>`, {headers:{"Content-Type":"text/html; charset=utf-8", "Cache-Control":"no-store"}});
  },
};
