# ELO COURSE AI — assistant conversationnel

L'assistant est intégré au Worker Cloudflare et à l'interface publique. Il utilise le binding Cloudflare Workers AI avec le modèle multilingue `@cf/zai-org/glm-4.7-flash`.

## Fonctionnement
- Le visiteur peut écrire librement : salutations, questions naturelles, formulations familières et fautes de frappe.
- Le navigateur transmet les huit derniers messages au Worker pour permettre les questions de suivi. L'historique reste dans la session du navigateur et n'est pas stocké dans Supabase.
- Le Worker lit les données sportives publiques de `site_data` dans Supabase.
- Le moteur de données existant fournit les informations vérifiées sur les coureurs, courses, résultats et classements. Le modèle reformule et comprend la demande ; il ne doit jamais inventer un rang, un score, un résultat ou une date.
- Si Workers AI est indisponible ou si le quota est épuisé, l'assistant revient aux réponses déterministes existantes et indique le mode de secours.
- Le moteur reste en lecture seule : aucun compte, résultat ni score officiel n'est modifié. Les calculs ELO du site ne sont pas modifiés.

## Coûts et limites
- Le modèle choisi est annoncé par Cloudflare comme accessible sur le forfait Workers Free.
- Le quota gratuit Workers AI est partagé à l'échelle du compte Cloudflare et soumis aux conditions et tarifs Cloudflare en vigueur. Aucune activation de forfait payant ni de dépassement payant n'est effectuée par ce code.
- Limitation applicative conservée : 20 requêtes par minute et par adresse IP, locale aux instances Worker.

## Binding requis
Le fichier `wrangler.jsonc` déclare `ai: { "binding": "AI" }`. Le Worker utilise `env.AI.run()`.

## Vérifications après déploiement
- Tester « Bonjour », puis une question de suivi.
- Tester une recherche de coureur, ses derniers résultats, une course et un classement départemental.
- Vérifier le retour en mode de secours si Workers AI ne répond pas.
- Vérifier que les classements et les calculs ELO du site restent inchangés.
