# Journal des versions

Chaque version mise en ligne a une entrée ici. Le numéro affiché en bas de
l’application vient de `package.json`.

- Premier chiffre : changement qui modifie les données ou les habitudes.
- Deuxième chiffre : nouvelle fonctionnalité.
- Troisième chiffre : correction.

## 1.29.1 — 2027-01-02

### Modifié
- Contre l’app, la table est redessinée : chaque carte est devant le joueur qui l’a posée, et la carte en tête est indiquée.
- Contre l’app, au Whist : une phrase dit ce que tu dois faire et avec qui. Ton camp est en jaune, l’autre en bleu, avec les plis faits et ceux qu’il faut.
- Contre l’app, les joueurs portent le début de leur nom au lieu d’un signe de carte, que l’on confondait avec l’atout. Les scores s’affichent pendant les annonces et à la fin de chaque donne.

## 1.28.1 — 2027-01-02

### Modifié
- Contre l’app, au Whist : chaque bouton dit l’annonce entière, comme « Emballer Annie » ou « Proposer » avec la couleur. Il n’y a plus de couleur à choisir d’abord.
- Les abondances et les misères s’ouvrent à part. Pour une abondance, on touche l’atout sur la ligne du contrat.

## 1.28.0 — 2027-01-02

### Ajouté
- Contre l’app, au Whist : quand le contrat est connu, un écran dit qui joue avec qui, le contrat et les plis à faire. La partie attend que tu touches « Jouer ». Ensuite, chaque joueur porte « avec toi » ou « contre toi ».
- Le rythme se choisit avant la partie : tranquille, normal ou rapide. Le rythme normal est plus lent qu’avant.

### Modifié
- Les propositions à emballer sont en premier, et chaque annonce montre sa couleur.
- « Nouvelle partie » s’ouvre sur un écran qui dit que les scores repartent à zéro et qui donne.

### Corrigé
- Quitter la table en pleine donne ne fait plus recommencer les annonces : « Continuer » reprend au même point.
- « Tu donnes » ne passe plus par-dessus les scores sur un écran bas.

## 1.27.1 — 2027-01-02

### Modifié
- Les identifiants publics de la connexion Google sont en place. Le bouton apparaît dès que Google est activé.

## 1.27.0 — 2027-01-02

### Ajouté
- Créer un compte ou se connecter avec Apple ou Google, en plus de l’adresse e-mail.

## 1.26.1 — 2027-01-01

### Modifié
- Contre l’app, pendant les annonces : les quatre joueurs sont alignés dans l’ordre de parole, du premier au dernier. Une phrase dit qui donne et quand tu parles, et le donneur porte le mot « donne ».
- Pendant les plis, un numéro sur chaque joueur montre l’ordre dans lequel on joue.

## 1.26.0 — 2027-01-01

### Ajouté
- « Jouer contre l’app », depuis l’accueil : une vraie partie de Whist ou de Rikiki contre trois adversaires, sans connexion, en trois niveaux. Ces parties restent sur l’appareil et ne comptent pas dans les classements.
- Whist : propositions, maintien, solo quand personne ne suit, donne double quand tout le monde passe, surenchères, trou, misères, piccolo, abondances et chelems, avec les points du barème.
- Un conseil à la demande, et après chaque donne les quatre mains ouvertes avec l’erreur la plus coûteuse.
- Rikiki : une donne du jour, la même pour tout le monde.

## 1.24.0 — 2027-01-01

### Ajouté
- « Revenir en arrière », dans le carnet partagé : la personne qui le gère retrouve une version récente après une erreur. Les copies se font toutes seules.

### Corrigé
- Un carnet reçu d’ailleurs (carnet partagé, lien de suivi, sauvegarde importée) est vérifié avant d’être affiché.
- Le site n’exécute plus que ses propres scripts et ceux des services de connexion.

## 1.23.0 — 2027-01-01

### Ajouté
- Une page d’aide et de confidentialité, ouverte depuis les réglages : comment nous écrire, signaler un problème, et ce que deviennent les données.

## 1.22.0 — 2027-01-01

### Ajouté
- Un carnet par groupe : chacun crée le sien, lui donne un nom et invite les joueurs avec un lien, un code QR ou un code à recopier. Tous les membres voient et notent les mêmes parties.
- Plusieurs carnets par compte : on passe de l’un à l’autre depuis le nom du carnet, sur l’accueil.
- L’application s’utilise sans compte. Le carnet reste alors sur l’appareil et peut devenir celui d’un groupe plus tard.
- Création de compte ouverte à tous, et suppression du compte depuis les réglages.
- La personne qui gère un carnet peut le renommer, retirer ou bloquer un membre et remplacer l’invitation.

### Modifié
- Les ajouts de plusieurs membres se réunissent tout seuls. Le choix entre deux versions ne reste que si la même partie a été modifiée des deux côtés.
- Un carnet partagé se met à jour pendant qu’on le regarde.

## 1.21.1 — 2027-01-01

### Corrigé
- App iPhone : la couleur de l’écran monte derrière l’heure et la Dynamic Island, et la barre du bas de l’accueil prend la couleur du dernier jeu.

## 1.21.0 — 2026-12-31

### Ajouté
- App iPhone « Whist & Rikiki », à installer avec TestFlight : même carnet, même compte, utilisable hors connexion.

## 1.20.0 — 2026-12-31

### Modifié
- L’application s’appelle maintenant « Whist & Rikiki ».
- Nouvelle icône, avec une carte par jeu : le pique vert du Whist et l’étoile bleu nuit du Rikiki.

## 1.19.0 — 2026-12-31

### Ajouté
- Whist à cinq : depuis « … », le mort peut quitter la partie, qui continue à quatre, ou laisser sa place à un autre joueur. Ses points restent dans la partie.
- Whist : après un départ, un cinquième joueur peut prendre la chaise libre.

## 1.18.0 — 2026-12-31

### Modifié
- Partie : l’écran entier prend la couleur du jeu et l’encodage se fait dans un pavé en bas, toujours ouvert. Les scores et les donnes restent visibles au-dessus.
- Rikiki : les annonces et les plis se notent un joueur à la fois, dans l’ordre de parole. Les chiffres impossibles sont barrés et le dernier résultat se remplit tout seul.
- Whist : on touche qui a pris, puis le contrat, puis les plis. Seuls les contrats possibles à un ou à deux joueurs sont proposés.
- Toucher une donne permet de la corriger sans perdre celle en cours.
- Nouvelle partie : un seul écran, où l’on touche les joueurs dans l’ordre de la table.
- Accueil : un grand panneau par jeu, avec le classement de la partie en cours.
- Fin de partie : le gagnant en grand et un podium.
- Joueurs et groupes présentés en cartes.

### Ajouté
- « Rejouer ensemble » relance la dernière table en un geste, sur l’accueil et en fin de partie. Le joueur suivant distribue en premier.

## 1.15.1 — 2026-12-31

### Modifié
- Partie : chaque donne tient sur une ligne, pour en voir une douzaine sans défiler sur un grand iPhone.
- Partie : les joueurs sont affichés du premier au dernier, dans les totaux comme dans les donnes.
- Encodage : le classement et les points restent affichés en haut de la fenêtre.
- Whist : les joueurs qui ont pris le contrat sont encadrés dans chaque donne.

### Corrigé
- iPhone : la bande blanche entre l’heure et l’en-tête coloré est plus fine.

## 1.15.0 — 2026-12-31

### Modifié
- Nouveau visuel sur tous les écrans, en clair comme en sombre : aplats verts et or pour le Whist, bleu nuit et corail pour le Rikiki, chiffres plus grands et nouvelle typographie.
- Navigation en bas de l’écran sur téléphone, en haut sur ordinateur.
- Partie : les totaux, les rôles et les annonces tiennent dans un seul bandeau, avec les options sous « … ».
- Historique regroupé par mois, avec un filtre par jeu.
- Images partagées de la partie et du classement dans le même style.

### Ajouté
- Écran « Réglages », ouvert depuis l’accueil : barème, groupes, règles, sauvegarde, thème et compte.

## 1.14.0 — 2026-12-31

### Ajouté
- Classements : « Télécharger l’image » enregistre ou partage le classement affiché, aux couleurs du Whist ou du Rikiki.

## 1.13.0 — 2026-12-31

### Ajouté
- Supprimer une donne encodée par erreur, depuis sa fenêtre de modification, avec « Annuler ».
- Whist : « Tout le monde passe » note une donne sans points et fait tourner le donneur.
- Whist et Rikiki ont chacun leurs couleurs et leur étiquette : partie, annonces, accueil, historique, groupes et fiches.
- Accueil : un bouton pour lancer un Whist, un autre pour un Rikiki.

### Corrigé
- L’image partagée d’une partie de Rikiki affiche Rikiki, avec ses propres couleurs et ses cartes.
- Un score encodé pendant une synchronisation ne peut plus se perdre.
- Rikiki au-delà de 13 cartes : le donneur peut dépasser le chiffre qui lui est interdit.
- Remplacer une partie en cours peut s’annuler juste après.
- Un joueur supprimé puis recréé avec le même pseudo retrouve ses statistiques.
- Rikiki : la partie peut se terminer même quand les annonces sont déjà notées.
- Barème : les points d’un Duo 13 gagné se règlent uniquement sur la ligne Capot, qui les fixait déjà.
- Rikiki : les réglages saisis restent en place après un passage par « Comment jouer ? ».

## 1.12.1 — 2026-11-16

### Modifié
- Feuille de score plus compacte : en-tête réduit, donnes juste sous les scores, de la plus récente à la plus ancienne.
- Le graphique passe sous les donnes, replié pendant la partie et ouvert sur une partie terminée.

## 1.12.0 — 2026-11-13

### Ajouté
- Rikiki : l’atout de la donne peut être noté avec les annonces ; il reste affiché pendant la donne et dans le tableau.
- Page « Comment jouer » : l’essentiel du Rikiki et du Whist, avec les points réglés dans le carnet.

## 1.11.0 — 2026-11-13

### Ajouté
- Fiche joueur complète : parties, victoires, points, moyenne, meilleure et moins bonne partie, dernières parties, pour le Whist et pour le Rikiki (avec le taux d’annonces réussies).
- Groupes : renommer, supprimer, groupes de Rikiki, et choix direct d’un groupe sur l’écran « Qui joue ? ».
- Historique : filtres par jeu et par joueur, et vainqueur affiché pour chaque partie.

## 1.10.0 — 2026-11-13

### Ajouté
- Sauvegarde : export du carnet dans un fichier et import d’une sauvegarde, depuis le bas de page.
- « Annuler » pendant quelques secondes après la suppression d’un joueur ou d’une partie, le vidage du répertoire, l’annulation d’une partie ou un import.
- « Rejouer » en fin de partie : mêmes joueurs, même jeu, mêmes réglages.
- L’écran reste allumé pendant une partie.
- Si un écran plante, un message propose de recharger ou d’exporter le carnet au lieu d’une page blanche.

### Modifié
- Démarrage instantané : l’application s’ouvre sur sa copie locale, se met à jour en arrière-plan et prévient quand une nouvelle version est prête. Le code de connexion se charge après l’affichage.
- Une couleur et un symbole par joueur, identiques à sa courbe, jusqu’à 8 joueurs.
- Rikiki : les réglages de la dernière partie sont repris, et une nouvelle partie s’ouvre sur le dernier jeu joué.

### Retiré
- L’ancienne version « Sites » de l’application, remplacée par Vercel.

## 1.9.2 — 2026-11-13

### Modifié
- Rikiki : la saisie des plis s’ouvre toute seule après les annonces.
- Rikiki : les plis qui ne sont plus un choix se remplissent tout seuls (dernier joueur, ou zéro pour tous quand tous les plis sont attribués).

## 1.9.1 — 2026-11-13

### Modifié
- Rikiki : les annonces s’ouvrent toutes seules au lancement de la partie et après chaque donne.
- Rikiki : le chiffre interdit au donneur est grisé.
- Saisie des pseudos : la fiche du joueur remonte en haut de l’écran pour que les suggestions restent visibles au-dessus du clavier.

## 1.9.0 — 2026-11-13

### Ajouté
- Mode Rikiki, de 2 à 8 joueurs : annonces puis plis à chaque donne, nombre de cartes qui monte et redescend, points réglables, contrainte du donneur, classement séparé.

## 1.8.1 — 2026-11-13

### Modifié
- Le carnet s’ouvre tout de suite avec les données de l’appareil ; la vérification en ligne se fait en arrière-plan.

## 1.8.0 — 2026-11-12

### Ajouté
- Accueil : résultat de la dernière partie et, dès deux parties terminées, podium du classement général.

### Modifié
- Bas de page plus net : état de la sauvegarde avec un voyant, actions du compte en boutons discrets.

## 1.7.0 — 2026-11-12

### Ajouté
- Code QR du lien de suivi, à faire scanner autour de la table.

## 1.6.0 — 2026-11-12

### Ajouté
- Lien de suivi : les autres joueurs suivent la partie en direct, en lecture seule et sans compte.
- Mode sombre, automatique selon l’appareil ou choisi avec le bouton « Thème » en bas de page.
- Installation sur l’écran d’accueil avec nom, icône et couleurs propres, y compris sur Android.
- « Mot de passe oublié ? » sur l’écran de connexion.

## 1.5.0 — 2026-11-12

### Ajouté
- Rappel de l’ordre des couleurs (cœur, carreau, trèfle, pique) dans la saisie d’un score.

## 1.4.1 — 2026-11-12

### Modifié
- Image de partage redessinée : vainqueur mis en avant, classement, évolution des scores et coup de la partie.

## 1.4.0 — 2026-11-12

### Ajouté
- Classement général des joueurs : parties, victoires, points cumulés et moyenne par partie.
- Graphique d’évolution des scores, donne après donne, dans chaque partie.
- Partage du résultat d’une partie terminée, en image et en texte.

### Modifié
- Barème : gain et perte, ainsi que pli en plus et pli manquant, se règlent séparément pour tous les contrats.

## 1.3.0 — 2026-11-12

### Ajouté
- Suppression d’une partie de l’historique, avec confirmation.

## 1.2.0 — 2026-11-12

### Ajouté
- Connexion par adresse e-mail et mot de passe. Le lien par e-mail reste disponible.
- Bouton « Mot de passe » en bas de page pour choisir ou changer son mot de passe.

### Corrigé
- Le lien par e-mail fonctionne à nouveau pour une première connexion.

## 1.1.0 — 2026-11-12

### Ajouté
- Le carnet s’ouvre sans connexion, avec les données gardées sur l’appareil.
- En cas de conflit entre deux appareils, choix de la version à garder.
- Numéro de version affiché en bas de l’application.
- Tests automatiques du barème, des joueurs et de la synchronisation.

### Corrigé
- Une sauvegarde lente n’est plus signalée comme un conflit.
- La synchronisation reprend seule au retour du réseau et à la réouverture de l’application.
- Les parties archivées avec le premier barème le conservent quand on corrige une donne.
- Session expirée et carnet trop volumineux ont leur propre message.
- L’écran du barème se met à jour après l’enregistrement.

### Modifié
- La connexion par e-mail ne crée plus de compte.
- La déconnexion ne demande confirmation que s’il reste des modifications non sauvegardées.

## 1.0.0 — 2026-11-11

Première version complète.

- Feuille de score à 4 ou 5 joueurs, avec donneur, mort et premier à parler.
- Barème modifiable, Piccolo en option, donnes doublées.
- Misères encodées comme gagnées ou perdues par déclarant.
- Répertoire de joueurs, pseudos, groupes, fiches et classements par contrat.
- Historique des parties, correction des scores, annulation d’une partie.
- Adresses directes pour chaque écran et navigation avec le bouton retour.
- Synchronisation en ligne avec Supabase et connexion du propriétaire par e-mail.
- Présentation pensée pour le mobile et l’écran d’accueil de l’iPhone.
