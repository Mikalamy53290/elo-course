# Intégration ELO COURSE v0.9.14 — état de travail

Branche de travail : `integration/duels-course-fantome`

## Déjà présent dans le dépôt principal

- La fiche coureur contient déjà une comparaison entre deux coureurs.
- Elle affiche cinq indicateurs (ELO, rang général, nombre de courses, ELO maximum, progression ELO), les meilleurs chronos sur distances communes, les courses courues ensemble et un score indicatif.
- Un ancien mécanisme de défi existe déjà, basé sur la prochaine course déclarée du profil.

Ces éléments ne doivent pas être dupliqués ni remplacés par la version monolithique du ZIP.

## Première intégration sur cette branche

- Ajout de « Course fantôme » dans l'onglet Duel du profil personnel.
- Sélection d'un ancien résultat avec distance reconnue, chronomètre, comparaison de distance, boutons +1 km / -1 km et suivi GPS optionnel.
- La séance est locale et n'écrit aucune donnée dans Supabase.
- Le code JavaScript a passé un contrôle syntaxique après modification.
- Aucun déploiement Cloudflare et aucune modification de `main`.

## Points à corriger avant d'activer le nouveau système de duels

1. Dans le SQL du ZIP, `elo_course_entries` autorise la lecture publique de toutes les colonnes avec `select *` et une policy `using (true)`. Cela expose aussi `user_id`. Il faut limiter les droits de lecture aux seules colonnes publiques nécessaires.
2. L'expiration des défis est uniquement calculée dans l'interface. Le statut reste `pending` en base et l'index unique continue donc à bloquer un nouveau défi pour la même paire et la même course.
3. L'association automatique d'un résultat à une course par nom approximatif et date à ±1 jour peut associer le mauvais événement. Il faut privilégier un identifiant de course stable et ne pas attribuer automatiquement un résultat ambigu.
4. Le SQL n'a pas été exécuté sur le projet Supabase réel. Aucune table ni donnée Supabase n'a été modifiée.
5. Le GPS n'a pas encore été testé sur un téléphone réel.

## Règles de livraison

- Ne pas remplacer `index.html` du site actuel par celui du ZIP.
- Ne pas exécuter le SQL en production avant correction et validation.
- Ne pas toucher au calcul ELO V2, aux classements, aux ELOCOINS ni aux données existantes.
- Ne pas fusionner cette branche dans `main` ni déployer avant validation fonctionnelle.
