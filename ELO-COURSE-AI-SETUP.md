# ELO COURSE AI — mise en service

L'assistant est intégré au Worker Cloudflare et à l'interface publique. La clé OpenAI n'est jamais stockée dans GitHub ni envoyée au navigateur.

## 1. Ajouter la clé OpenAI comme secret Cloudflare

Dans Cloudflare :
1. Ouvrir **Workers & Pages**.
2. Sélectionner le Worker \`elo-course-sarthe-mayenne-maineetloire\`.
3. Ouvrir **Settings → Variables and Secrets**.
4. Ajouter un secret nommé exactement \`OPENAI_API_KEY\`.
5. Coller la clé API créée dans le projet OpenAI, puis enregistrer.

Alternative depuis un terminal connecté à Cloudflare :
\`\`\`bash
npx wrangler secret put OPENAI_API_KEY
\`\`\`

Ne jamais placer cette clé dans \`index.html\`, \`app.js\`, un fichier public ou GitHub.

## 2. Régler le budget OpenAI

Dans le projet API OpenAI, définir une limite de dépenses mensuelle et activer les alertes. Commencer bas (par exemple 5 USD/mois), observer l'usage, puis ajuster si nécessaire.

Le code utilise \`gpt-6-luna\`, limite les réponses à 280 tokens et applique six questions par minute et par adresse IP (limitation locale à l'instance Worker). Cette limitation applicative ne remplace pas le plafond de dépenses du projet OpenAI.

## 3. Périmètre de la première version

- Assistant public en français, accessible sur les pages du site.
- Réponses sur les profils, les courses et résultats présents dans \`site_data\`.
- Calcul du classement à la demande à partir des résultats disponibles, avec les coefficients du moteur actuel.
- Aucun droit d'écriture sur Supabase.
- Aucun historique conservé par le site ; \`store: false\` côté API.
- Les actualités sportives en direct et leur publication automatique ne sont pas incluses dans cette première version.

## 4. Vérifications après déploiement

- Ouvrir \`https://elo-course.eu\` sur mobile et ordinateur.
- Vérifier le bouton **Demander à ELO COURSE AI**.
- Tester une question générale, une recherche de coureur et une question de classement.
- Vérifier le plafond et les alertes de dépenses dans le tableau de bord OpenAI.
