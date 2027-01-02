# Whist & Rikiki
## Vercel

`npm ci` puis `npm run build`. Le build utilise `SUPABASE_URL` et
`SUPABASE_PUBLISHABLE_KEY`. La clé publique Supabase est destinée au navigateur.
Les clés serveur et les identifiants de connexion restent hors du dépôt.

Sans compte, le carnet reste sur l’appareil. `vercel/auth.mjs` ajoute le compte
(Apple, Google, ou adresse e-mail) et `vercel/notebooks.mjs` les carnets
partagés. Ajouter l’URL Vercel exacte et le domaine final aux Redirect URLs de
Supabase Auth. Le service d’e-mails par défaut de Supabase n’écrit qu’aux membres
de l’équipe : pour des comptes ouverts à tous, il faut configurer un expéditeur SMTP.

`supabase/whist-notebooks.sql`, à exécuter une fois après les trois autres fichiers
SQL, crée les carnets, leurs membres et leurs invitations. Les tables sont privées
avec RLS ; l’application n’appelle que les fonctions, qui vérifient qui demande.
L’Edge Function `whist-state` vérifie la session auprès de Supabase Auth, puis que la
personne est membre du carnet demandé. Mettre en place le SQL et la fonction avant le site.
Le proxy Vercel transmet uniquement le jeton Supabase et le contexte de
déploiement. Les aperçus utilisent un espace de sauvegarde distinct.

`vercel/providers.mjs` ajoute « Continuer avec Apple » et « Continuer avec Google » dès que
ces fournisseurs sont activés dans Supabase. Aucune clé ni aucun secret n’est nécessaire.
- Apple : « Client IDs » `be.kadeon.whist.web,be.kadeon.whist`. Le premier est le Services ID
  du site, avec le domaine `whist.kadeon.be` et l’adresse de retour `https://whist.kadeon.be`.
- Google : un client « Web » (origine `https://whist.kadeon.be`) et un client « iOS »
  (`be.kadeon.whist`), à écrire dans `vercel/google.json` et dans Supabase, le client Web en premier.

`supabase/whist-backups.sql`, à exécuter ensuite, garde les versions récentes de chaque
carnet. Un déclencheur les crée à chaque changement important ; seule la personne qui gère
le carnet peut y revenir, par `whist_backups` et `whist_restore_backup`.

La `Content-Security-Policy` de `vercel.json` contient l’empreinte du script écrit dans
`index.html` : si ce script change, un test donne l’erreur et l’empreinte est à refaire.

## Version bêta

Un second projet Vercel, `carnet-whist-beta`, construit la branche `beta` avec `WHIST_BETA=1`,
à l’adresse https://whist-rikiki-beta.vercel.app.
`scripts/beta.mjs` lui donne un nom, une icône (`beta/`) et un repère « Bêta ». Sans
`SUPABASE_URL`, elle garde tout sur l’appareil, sans comptes. Avec une base, il faut la sienne :
le build refuse celle du vrai site. Ajouter alors son adresse à `connect-src` dans `vercel.json`.
On fusionne d’abord dans `beta` pour essayer, puis dans `main` pour mettre en ligne.

## Synchronisation et hors connexion

`sw.js` garde une copie de l’application et l’affiche tout de suite ; chaque
ouverture en récupère une nouvelle en arrière-plan et prévient quand elle
change. `vercel/boot.mjs`, minuscule, ouvre le carnet avant de charger le code
de connexion. Sur Vercel, le carnet s’ouvre
alors avec les données de l’appareil, pour le dernier compte qui s’y est
connecté, et les modifications partent dès le retour du réseau.

Quand deux membres modifient le carnet en même temps, `mergeNotebooks` (`cloud.mjs`)
réunit leurs changements. On ne choisit une version que si la même partie a changé
des deux côtés.

## Jouer contre l’app

`engine.mjs` contient les règles et les adversaires, `solo.mjs` les écrans. Un adversaire
imagine des donnes possibles d’après ce qu’il voit et entend, joue chaque carte permise
jusqu’au bout de ces donnes et garde la meilleure. Il ne reçoit jamais les mains cachées
(`viewFor`, vérifié par un test). Ces parties sont gardées sous `whist-solo-v1` sur
l’appareil, hors du carnet et de sa synchronisation.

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
à exécuter une fois dans l’éditeur SQL de Supabase. Un membre crée ou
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

## App Android

La même app, dans `ios-app/android/`, avec les mêmes pages et le même `native.mjs`.
`WebSignIn.java` ouvre la page d’Apple dans le navigateur, et `api/apple.mjs` renvoie la
réponse à l’app. `GoogleSignIn.java` affiche la fenêtre de comptes de Google : il faut, dans
le projet Google Cloud, un identifiant « Android » avec `be.kadeon.whist` et l’empreinte
SHA-1 de chaque signature (celle de Google Play et celle de l’envoi).

Chaque pull request compile l’app, l’ouvre dans un téléphone simulé et joint les captures.
L’action « Préparer l’envoi sur Google Play » produit le fichier signé `.aab`, à déposer dans
Google Play Console. Il faut deux secrets GitHub : `ANDROID_KEYSTORE` (le fichier de clé en
base64) et `ANDROID_KEYSTORE_PASSWORD`.

## Signalements

`supabase/whist-reports.sql` est à exécuter une fois, après `whist-notebooks.sql`. Les
comptes de `whist_moderator` voient les signalements dans « Réglages ».

## App Store

La fiche est dans `ios-app/fastlane/` : textes (`metadata/`), classification par âge
et images. `node ios-app/fastlane/screenshots.mjs` redessine les images à partir des
vrais écrans, avec des joueurs inventés (Playwright nécessaire).
Avec `--android`, il dessine celles de Google Play dans `ios-app/play-store/`, à côté de `fiche.md`.

Après l’envoi sur TestFlight, l’action « Envoyer sur l’App Store » remplit la fiche
de la version de `package.json`, vérifie la clé et l’état de la version, ou l’envoie à
la validation d’Apple. L’envoi demande un brouillon, préparé dans App Store Connect avec
« Add for Review » et les notes de `review_notes.txt`. La version acceptée attend ensuite une mise en vente manuelle.
Les coordonnées de contact et le compte de démonstration pour Apple, les réponses
« App Privacy » et le statut de commerçant se remplissent dans App Store Connect.
L’adresse de contact publique est dans `confidentialite.html`.
