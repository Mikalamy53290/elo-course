# ELO COURSE AI — fonctionnement gratuit

L'assistant est intégré au Worker Cloudflare et à l'interface publique. Il fonctionne sans modèle génératif externe, sans clé API et sans abonnement payant.

## Fonctionnement
- Le visiteur pose une question depuis le bouton **Demander à ELO COURSE AI**.
- Le Worker interroge les données sportives publiques de `site_data` dans Supabase.
- Le moteur recherche les coureurs, courses et résultats, et peut recalculer un classement indicatif à partir des résultats disponibles.
- Les réponses sont préparées par des règles de recherche et de calcul déterministes ; ce n'est pas un grand modèle conversationnel. Il peut donc ne pas comprendre certaines formulations complexes.
- Aucun historique de conversation n'est conservé côté serveur et aucune question n'est envoyée à OpenAI ou à un autre fournisseur d'IA.
- Le moteur ne modifie aucun compte, résultat ou score officiel.

## Coûts et limites
- Aucun coût OpenAI ou coût par question.
- Le fonctionnement utilise les ressources déjà prévues pour le site (Cloudflare Worker et lecture de Supabase), dans les limites des offres et quotas de ces services.
- Limitation applicative : 20 requêtes par minute et par adresse IP, locale aux instances Worker. Elle protège contre les abus simples et ne constitue pas un quota global infaillible.
- Les actualités sportives en direct et leur publication automatique ne sont pas incluses.

## Vérifications après déploiement
- Ouvrir https://elo-course.eu sur mobile et ordinateur.
- Vérifier le bouton **Demander à ELO COURSE AI**.
- Tester une recherche de coureur, une recherche de course, les dernières courses et un classement départemental.
- Vérifier qu'une question ne nécessite aucune clé ou variable secrète.
