# Intégration ELO COURSE v0.9.14 — état de travail

Branche de travail : `integration/duels-course-fantome`

## Éléments déjà présents dans le dépôt principal

- La fiche coureur contient déjà une comparaison entre deux coureurs.
- Elle affiche cinq indicateurs, les meilleurs chronos sur distances communes, les courses courues ensemble et un score indicatif.
- Un ancien mécanisme de défis existe déjà, avec la table Supabase `runner_duel_challenges` et la déclaration de prochaine course.
- Le ZIP propose un second modèle de défis (`elo_duels` et `elo_course_entries`). Il ne faut pas activer les deux modèles en parallèle sans migration réfléchie.

## Première intégration sur cette branche

- Ajout de « Course fantôme » dans l'onglet Duel du profil personnel.
- Sélection d'un ancien résultat avec distance reconnue, chronomètre, comparaison de distance, boutons +1 km / -1 km et suivi GPS optionnel.
- La séance reste locale et n'écrit aucune donnée dans Supabase.
- Les commandes de démarrage, d'ajout/retrait de kilomètres, de GPS et d'arrêt sont raccordées au gestionnaire d'actions du site.
- Le code JavaScript a passé un contrôle syntaxique après modification.
- Aucun déploiement Cloudflare et aucune modification de `main`.

## Corrections de sécurité apportées au SQL du ZIP

Le fichier `elo_duels.sql` ajouté sur cette branche est une version de travail corrigée :

1. Les droits de lecture des participations sont limités à `id, created_at, course_id, runner_id`. La colonne `user_id` n'est pas accordée aux visiteurs.
2. Les droits sur les colonnes des duels sont explicitement limités ; `challenger_user_id` n'est pas lisible publiquement.
3. Le statut `expired` est matérialisé par la fonction `elo_expire_duels()`, afin qu'un défi arrivé à échéance ne bloque pas indéfiniment l'index unique.
4. L'expiration intervient après sept jours ou à partir de la veille de la date de course.

Important : ce SQL est une proposition de migration pour le nouveau modèle du ZIP. Il n'est pas encore raccordé à l'interface actuelle, qui utilise encore `runner_duel_challenges`. Ne pas l'exécuter dans Supabase à ce stade.

## Points restant à traiter avant livraison

1. Décider comment migrer l'ancien mécanisme `runner_duel_challenges` vers `elo_duels` sans perdre les défis déjà existants, ou conserver un seul modèle.
2. Raccorder la déclaration « Je participe » aux courses programmées, la liste des participants et les actions envoyer/accepter/refuser/annuler au modèle retenu.
3. Remplacer l'association automatique d'un résultat par nom approximatif et date ±1 jour par une association non ambiguë (identifiant stable ou validation explicite). Un résultat ne doit jamais être attribué au mauvais événement.
4. Ne pas afficher un défi comme terminé sans les deux résultats validés de la bonne course.
5. Le SQL n'a pas été exécuté sur le projet Supabase réel ; aucune table ni donnée Supabase n'a été modifiée.
6. Le GPS n'a pas encore été testé sur un téléphone réel.

## Règles de livraison

- Ne pas remplacer le `index.html` du site actuel par celui du ZIP : le ZIP est une version monolithique ancienne, alors que le dépôt actuel sépare `index.html` et `app.js`.
- Le fichier de test final devra inclure au minimum `index.html` et `app.js` correspondants, et les ressources nécessaires.
- Ne pas toucher au calcul ELO V2, aux classements, aux ELOCOINS ni aux données existantes.
- Ne pas fusionner cette branche dans `main` ni déployer avant validation fonctionnelle.
