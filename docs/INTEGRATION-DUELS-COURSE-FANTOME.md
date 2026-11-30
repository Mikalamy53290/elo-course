# Intégration ELO COURSE v0.9.14 — état de travail

Branche de travail : `integration/duels-course-fantome`

## Éléments déjà présents dans le dépôt principal

- La fiche coureur contient déjà une comparaison entre deux coureurs, avec les indicateurs, chronos communs, face-à-face et score indicatif.
- Un mécanisme de défis existe déjà dans la table Supabase `runner_duel_challenges`, avec les RPC `elo_respond_duel_challenge` et `elo_cancel_duel_challenge`.
- Les courses futures officielles proviennent des courses importées par Klikego, Breizh Chrono et IPITOS.
- Pour éviter une seconde architecture de défis et une migration risquée, l'intégration conserve la table et les RPC de défis existantes.

## Intégration réalisée sur cette branche

- Ajout de « Course fantôme » dans l'onglet Duel du profil personnel.
- Sélection d'un ancien résultat avec distance reconnue, chronomètre, comparaison de distance, boutons +1 km / -1 km et suivi GPS optionnel.
- La séance fantôme reste locale et n'écrit aucune donnée dans Supabase.
- Ajout d'une déclaration « Je participe » aux courses futures importées.
- Affichage des participants déclarés sur les profils.
- Possibilité de lancer un défi lorsqu'un autre coureur et le compte connecté sont tous deux inscrits à la même course.
- Acceptation, refus et annulation réutilisent les RPC déjà présentes sur le site.
- Les défis sont liés à l'identifiant UUID de la course publiée. Le résultat importé n'est reconnu que si nom normalisé, date et distance correspondent et qu'une seule course importée correspond ; en cas d'ambiguïté, aucun vainqueur n'est annoncé.
- Ajout d'un bilan individuel des victoires, nuls, défaites, points et premières médailles de défi.
- Le code JavaScript a passé un contrôle syntaxique après les modifications.

## SQL fourni

Le fichier `elo_duels.sql` ne crée qu'une seule nouvelle table : `elo_course_entries`, pour les participations.

- La lecture publique est limitée aux colonnes nécessaires : `id, created_at, course_id, runner_id`.
- La colonne `user_id` n'est pas accordée aux visiteurs.
- L'insertion exige un compte coureur approuvé et lié.
- La suppression est limitée à l'auteur de la participation.
- Les défis continuent d'utiliser `runner_duel_challenges`. Aucune table concurrente `elo_duels` n'est créée.

Important : ce SQL n'a pas été exécuté sur Supabase. Il suppose que `runner_duel_challenges` et ses deux RPC existent déjà, comme dans le projet de production actuel. Le projet `ELO-COURSE-TEST` ne possède pas encore cette table ni ces RPC ; il ne peut donc pas servir à un test complet sans préparation supplémentaire. Aucune table ni donnée Supabase n'a été modifiée.

## Points restant à traiter avant livraison

1. Ajouter un classement général des duels et la médaille « Roi du duel ». Les règles RLS actuelles autorisent uniquement les participants à lire leurs défis ; il faudra concevoir une exposition publique minimale, sans ouvrir la table complète.
2. Tester l'expiration des invitations sans réponse avec deux comptes. Le SQL ajoute le statut `expired` et une fonction `SECURITY INVOKER` limitée aux défis du coureur connecté ; cette migration n'a pas encore été exécutée.
4. Tester la déclaration de participation et les actions de défi avec deux comptes réels après installation du SQL.
5. Le GPS n'a pas encore été testé sur un téléphone réel.
6. Effectuer un test visuel et fonctionnel complet dans un navigateur mobile et ordinateur.

## Règles de livraison

- Ne pas remplacer le `index.html` du site actuel par celui du ZIP : le ZIP est une version monolithique ancienne, alors que le dépôt actuel sépare `index.html` et `app.js`.
- Le fichier de test final devra inclure au minimum `index.html` et `app.js) correspondants, ainsi que les ressources nécessaires.
- Ne pas toucher au calcul ELO V2, aux classements, aux ELOCOINS ni aux données existantes.
- Ne pas fusionner cette branche dans `main` ni déployer avant validation fonctionnelle.
