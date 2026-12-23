# Correction boucle de redirections après inscription — 22/12/2026

## Ce qui n'allait pas

Deux boucles se sont succédé, toutes les deux côté Cloudflare :

1. « Session expirée » en boucle : Cloudflare servait la page du jeu
   avant le contrôle de connexion. Corrigé par
   `"run_worker_first": true` dans `wrangler.jsonc` : le programme de
   connexion passe avant la page du jeu.
2. « Trop nombreuses redirections » (ERR_TOO_MANY_REDIRECTS) juste
   après l'inscription : Cloudflare renvoie automatiquement
   `/index.html` vers `/`, et le programme renvoyait ce renvoi au
   navigateur, qui revenait sur `/`, sans fin. Corrigé de deux
   façons : `"html_handling": "none"` dans `wrangler.jsonc` (plus de
   renvoi automatique), et le programme suit lui-même ce renvoi en
   interne au lieu de le renvoyer au navigateur. En plus, si la
   session tombe, le jeu affiche un bouton « Se connecter / créer
   mon compte » au lieu de boucler.

**Ton compte est probablement déjà créé** (l'inscription avait réussi,
c'est l'ouverture de la ruche qui bouclait). Après cette correction,
ouvre l'adresse du jeu : soit ta ruche s'ouvre directement, soit
clique « J'ai déjà un compte » et connecte-toi avec l'e-mail et le
mot de passe que tu viens de choisir. Ne crée pas un deuxième compte.

## Ce qu'il faut faire sur GitHub (5 minutes)

1. Décompresse le ZIP de correction sur ton ordinateur.
2. Sur GitHub, dépôt `ma-ruche-virtuelle` → **Add file** → **Upload files**.
3. Glisse **tout le contenu** du ZIP décompressé dans la zone d'envoi,
   **dossier `serveur` compris** (pas le ZIP lui-même).
   Les fichiers déjà présents (`index.html`, `worker.ts`,
   `wrangler.jsonc`…) seront remplacés automatiquement.
4. Clique **Commit changes** en bas, sans rien changer d'autre.
5. Cloudflare redéploie tout seul : dans Workers et Pages →
   `ma-ruche-virtuelle`, le build doit passer au vert (1 à 2 minutes).

Tu n'as **rien à refaire dans la base D1** : tes tables sont déjà là,
la liaison DB déjà faite reste valable.

## Première ouverture du jeu

1. Clique **Visiter** dans Cloudflare (ou ouvre l'adresse du jeu).
2. Tu arrives sur la page de compte : clique **Créer mon compte**.
3. Prénom ou pseudo, ton e-mail, un mot de passe de 8 caractères
   minimum (note-le : pas encore de récupération par e-mail).
4. Ta ruche s'ouvre : essaim hiverné du 1er mars, environ
   10 000 ouvrières. Ta partie est sauvegardée dans D1, sur ton compte.

**Important : crée ton compte en premier, avant de partager le lien.**
Le premier compte créé est l'administrateur du jeu : c'est lui qui
peut ouvrir la page `/admin` (inscrits, en ligne, classement,
colonies), en ajoutant `/admin` à la fin de l'adresse du jeu.

## Vérifier que ça marche

- Adresse du jeu + `/sante` : doit afficher `ok`.
- Adresse du jeu : page de compte, puis la ruche après inscription.
- Dans le jeu, en haut : compteur « en ligne · inscrits » avec les
  vrais chiffres (plus de « mode test »).
- Classement : vrais comptes seulement, une ligue par vitesse.
- Adresse du jeu + `/admin` : tes chiffres d'administration.
- Bouton **Se déconnecter** en bas de la page du jeu.

## Si quelque chose coince

- « Trop nombreuses redirections » ou « session expirée » revient :
  vérifie que le build Cloudflare est bien vert après l'envoi du ZIP,
  puis recharge la page une fois. Si ton navigateur propose de
  supprimer les cookies du site, accepte, puis reconnecte-toi avec
  « J'ai déjà un compte ».
- Build rouge sur Cloudflare : copie-moi le message d'erreur exact.
- « Base non branchée » : Paramètres du Worker → Liaisons → la base
  D1 doit s'appeler **DB** (en majuscules) et pointer sur
  `ma-ruche-virtuelle`, puis redéployer.
- Mot de passe oublié : dis-le-moi, on le réinitialisera ensemble
  dans la base (aucun mot de passe n'est gardé en clair).

Jeu gratuit, sans publicité, sans payer-pour-gagner. Aucun paiement
sans ton accord. Ne mets aucun mot de passe ni secret dans GitHub.

## Bouton x3 classée bien visible (22/12/2026)

Juste sous le choix des colonies en haut du jeu, un gros bouton violet
« 🏆 Passer en x3 classée » crée (ou ouvre) ta colonie x3 classée :
ligue x3 séparée, même compte, sans autre inscription. Ta colonie x1
reste bloquée en x1 et ne change pas ; l'essai x3 reste hors
classement. Un petit bouton « x2 classée » est à côté pour la ligue x2.

## Référencement Google (22/12/2026)

Le jeu est prêt pour Google : page d'accueil publique qui présente le
jeu (ce que voient Google et les visiteurs pas encore connectés),
titre « Ma ruche virtuelle — jeu d'apiculture gratuit, abeilles et
miel », description et mots-clés en français et en anglais (jeu
apiculture, ruche virtuelle, abeille, miel, bee, hive, beekeeping
game), fichier `/robots.txt` et plan du site `/sitemap.xml`.
La page d'administration reste cachée de Google (noindex).

Après l'envoi du ZIP et le build vert, pour aider Google à trouver
le jeu plus vite (facultatif, gratuit) :

1. Va sur Google Search Console (search.google.com/search-console)
   avec ton compte Google.
2. Ajoute la propriété « Préfixe d'URL » :
   `https://ma-ruche-virtuelle.mickaellamy.workers.dev/`
3. Validation par balise HTML : copie-moi la balise que Google te
   donne, je l'ajouterai au jeu, puis tu cliqueras Valider.
4. Ensuite, menu Sitemaps : envoie `sitemap.xml`.

Le référencement prend ensuite quelques jours à quelques semaines.
Les liens depuis ton site Les Ruchers de la Fuie et tes partages
(Facebook, groupes d'apiculture, écoles) aident beaucoup Google.


## Départ des nouvelles colonies le 1er mars (22/12/2026)

Avant, une nouvelle colonie commençait début février : neige,
abeilles en grappe, il fallait attendre plusieurs jours avant de
voir les abeilles sortir. C'était embêtant pour un nouveau joueur
ou une école qui teste le jeu.

Maintenant, **toute nouvelle colonie commence le 1er mars au
matin** : essaim hiverné sur 6 cadres, environ 10 000 ouvrières,
reine déjà en ponte, couvain et réserves. Les abeilles sortent
déjà chercher le pollen les jours doux, on peut faire une première
visite courte tout de suite, poser les pièges à fondatrices
frelons, lire les premières fiches : de l'action dès le premier
jour. Objectif inchangé : hausse vers 8 cadres occupés, avant le
colza de début avril.

**Les colonies déjà créées ne changent pas** : ni remise à zéro,
ni déplacement dans le calendrier. Ta colonie et celles des
joueurs déjà inscrits continuent exactement comme avant. Rien à
faire dans la base D1.

Pour publier : comme d'habitude, décompresse le ZIP, envoie tout
son contenu dans GitHub (**Add file → Upload files**, dossier
`serveur` compris), **Commit changes**, et Cloudflare redéploie
tout seul en 1 à 2 minutes.

## Correction : page qui affichait du code (22/12/2026)

Le premier ZIP du départ au 1er mars avait un défaut dans
`index.html` : la page affichait le code du jeu en texte brut au
lieu du jeu. C'est corrigé dans ce ZIP-ci (le code est de nouveau
bien rangé dans la page, vérifié : un seul script, aucun texte de
code visible). Si tu as déjà envoyé le ZIP précédent sur GitHub,
renvoie simplement le contenu de celui-ci par-dessus, comme
d'habitude : **Add file → Upload files**, tout le contenu,
**Commit changes**, build vert, puis recharge la page du jeu
(Ctrl+R). Les colonies des joueurs, dans D1, ne sont pas touchées.
