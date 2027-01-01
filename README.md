# Whist & Rikiki
## Vercel

`npm ci` puis `npm run build`. Le build utilise `SUPABASE_URL` et
`SUPABASE_PUBLISHABLE_KEY`. La clé publique Supabase est destinée au navigateur.
Les clés serveur et les identifiants de connexion restent hors du dépôt.

L’entrée Vercel `vercel/auth.mjs` connecte le propriétaire par mot de passe, ou
par lien e-mail avec PKCE, puis charge le carnet. Le premier lien crée le compte ; le
mot de passe se choisit ensuite dans l’application. Ajouter l’URL Vercel exacte et le domaine final
aux Redirect URLs de Supabase Auth. Les e-mails nécessitent un expéditeur
configuré ou une adresse autorisée par le service SMTP par défaut de Supabase.

L’Edge Function vérifie la session auprès de Supabase Auth et retrouve le
propriétaire autorisé dans `whist_account_access`. Cette table est privée avec
RLS et accès limité au service serveur. La configuration du propriétaire se
fait directement dans Supabase, sans adresse personnelle dans le dépôt.
Le proxy Vercel transmet uniquement le jeton Supabase et le contexte de
déploiement. Les aperçus utilisent un espace de sauvegarde distinct.


## Synchronisation et hors connexion

`sw.js` garde une copie de l’application et l’affiche tout de suite ; chaque
ouverture en récupère une nouvelle en arrière-plan et prévient quand elle
change. `vercel/boot.mjs`, minuscule, ouvre le carnet avant de charger le code
de connexion. Sur Vercel, le carnet s’ouvre
alors avec les données de l’appareil, pour le dernier compte qui s’y est
connecté, et les modifications partent dès le retour du réseau.

En cas de conflit entre deux appareils, on choisit la version à garder. Seule
l’adresse du propriétaire, inscrite dans `whist_account_access`, ouvre le carnet.

## Tests

`npm test` vérifie le barème, le répertoire de joueurs et la synchronisation.

## Versions

Le numéro de version est dans `package.json` et s’affiche en bas de
l’application (avec le commit sur les aperçus Vercel). Pour publier une
version : `npm version patch`, `minor` ou `major` selon le changement, puis
ajouter son entrée en tête de `CHANGELOG.md`. `npm test` vérifie que les deux
correspondent.

## Lien de suivi

`supabase/whist-share.sql` crée la table et les fonctions du lien de suivi :
à exécuter une fois dans l’éditeur SQL de Supabase. Le propriétaire crée ou
désactive le lien depuis « Lien de suivi » en bas de page. L’adresse
`/suivre/<jeton>` affiche, sans compte et en lecture seule, la partie en cours
et la dernière partie terminée, rien d’autre.

## App iPhone

`ios-app/` emballe les mêmes pages dans une app iPhone avec Capacitor.
`npm run prepare-app` (Node 24) construit les pages, puis les copie dans le projet
Xcode. `native.mjs` remplace ce que Safari offre d’habitude : partage, écran
allumé, couleur de l’heure. `site.json` contient l’adresse du site et la clé
publique Supabase, déjà visible dans le navigateur.

Chaque pull request compile l’app et l’ouvre dans un simulateur ; les captures
sont jointes au résultat. Pour envoyer une version à TestFlight : onglet Actions
de GitHub, « Envoyer sur TestFlight », « Run workflow ». Le numéro de version est
celui de `package.json`. Il faut un secret GitHub, `APPLE_PRIVATE_KEY` : le contenu
du fichier `.p8`. Les identifiants de la clé et de l’équipe, qui ne sont pas
secrets, sont dans `testflight.yml` et `ExportOptions.plist`. La clé App Store Connect doit avoir le rôle Admin, sinon Apple refuse de
signer l’app.

Une version mise en ligne sur le site n’arrive dans l’app qu’au prochain envoi.

## App Store

La fiche est dans `ios-app/fastlane/` : textes (`metadata/`), classification par âge
et images. `node ios-app/fastlane/screenshots.mjs` redessine les images à partir des
vrais écrans, avec des joueurs inventés (Playwright nécessaire).

Après l’envoi sur TestFlight, l’action « Envoyer sur l’App Store » remplit la fiche
de la version de `package.json`. Avec la case cochée, elle l’envoie aussi à la
validation d’Apple. La version acceptée attend ensuite une mise en vente manuelle.
Les coordonnées de contact et le compte de démonstration pour Apple, les réponses
« App Privacy » et le statut de commerçant se remplissent dans App Store Connect.
L’adresse de contact publique est dans `confidentialite.html`.
