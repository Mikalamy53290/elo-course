# Ma ruche virtuelle — mise en ligne Cloudflare

Préparé le 22/12/2026, corrigé le 22/12/2026 (comptes et sauvegarde
branchés pour de vrai). Jeu gratuit, sans publicité, sans
payer-pour-gagner. Polices Baloo 2 et Nunito intégrées dans le
fichier : aucun appel à Google.

## Ce qu'il y a dans le ZIP

- `index.html` : la page complète du jeu en un seul fichier
  (environ 1,8 Mo). Dessins, coloriages et polices sont dedans.
- `worker.ts` : le serveur Cloudflare. Il sert la page du jeu,
  gère les comptes (inscription, connexion, déconnexion), répond
  aux actions du jeu et sert la page d'administration `/admin`.
- `serveur/` : le moteur du jeu branché dans le Worker
  (`actions-d1.ts` pour les colonies en base D1, `sim.ts` pour la
  simulation, départements et encyclopédie).
- `wrangler.jsonc` : la configuration Cloudflare Workers, avec la
  base D1 `ma-ruche-virtuelle` liée sous le nom `DB`.
- `.assetsignore` : les fichiers à ne pas publier sur le site
  (seul `index.html` est servi aux visiteurs).
- `schema-d1.sql` : les tables de la base (comptes, colonies,
  journal, présence, sessions). Le Worker les crée tout seul si
  elles manquent : ce fichier est une référence.

## Comment ça marche pour les joueurs

1. Le joueur ouvre l'adresse du jeu : page de compte.
2. Il crée son compte (prénom ou pseudo, e-mail, mot de passe).
   Le mot de passe est haché, jamais gardé en clair, et l'e-mail
   n'est pas affiché aux autres joueurs.
3. Sa colonie principale (vitesse 1, ligue x1), son essai x3 hors
   classement et son mode enfant sont sauvegardés dans D1, sur son
   compte. Il peut aussi créer ses colonies x2/x3 classées, sur le
   même compte, vitesse bloquée à la création.
4. Le classement ne montre que de vrais comptes, une ligue par
   vitesse. Le compteur en haut affiche les vrais joueurs en ligne
   (signal de moins de 2 minutes) et le nombre d'inscrits.
5. Le temps avance tout seul, même page fermée, comme en test.

## Administration

Le **premier compte créé** est l'administrateur : il ouvre
`/admin` (à la fin de l'adresse du jeu) pour voir inscrits, joueurs
en ligne, classement et colonies. Crée donc ton compte avant de
partager le lien. (Option : une variable `ADMIN_EMAIL` dans
Cloudflare peut désigner un autre compte administrateur.)

Pas encore de récupération de mot de passe par e-mail : les joueurs
sont prévenus à l'inscription de noter leur mot de passe. En cas
d'oubli, réinitialisation manuelle dans la base, ensemble.

## Mise en ligne (déjà faite le 22/12/2026)

1. Dépôt GitHub privé `ma-ruche-virtuelle`, contenu du ZIP à la racine.
2. Cloudflare Workers relié au dépôt, déploiement automatique.
3. Base D1 `ma-ruche-virtuelle` créée, tables en place, liaison `DB`.
4. Vérifier `/sante` (affiche `ok`), créer le compte administrateur,
   tester avec un deuxième compte avant d'ouvrir aux écoles.
   Objectif : fluide à 100 joueurs, aucun paiement sans accord.

## Mises à jour ensuite

Comme pour ton site Les Ruchers : je préparerai un nouveau ZIP
téléchargeable, tu enverras son contenu dans GitHub, Cloudflare
republiera tout seul. Les parties des joueurs sont dans D1, pas
dans les fichiers : une mise à jour n'efface aucune colonie.
