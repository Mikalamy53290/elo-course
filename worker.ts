// Ma ruche virtuelle — Worker Cloudflare (version complète)
// Sert la page du jeu (index.html), gère les comptes des joueurs
// (inscription, connexion, session), répond aux actions du jeu en
// lisant/écrivant dans la base D1 liée sous le nom DB, et sert la
// page d'administration /admin au premier compte créé (celui de
// Mickael, à créer avant de partager le lien) ou au compte dont
// l'e-mail est dans la variable ADMIN_EMAIL si elle est définie.
// Aucun secret dans ce fichier : les mots de passe sont hachés
// (PBKDF2 + sel), les sessions sont des jetons aléatoires dont seul
// le hachage est gardé en base.

import {
  adminStats,
  ensureSchema,
  runAction,
  type Account,
  type D1DatabaseLike,
} from "./serveur/actions-d1";

interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  DB: D1DatabaseLike;
  ADMIN_EMAIL?: string;
}

const SESSION_COOKIE = "ruche_session";
// Référencement (Google et partages) : titre, description et mots-clés
// du jeu, en français et en anglais (bee, hive, beekeeping).
const SITE_URL = "https://ma-ruche-virtuelle.mickaellamy.workers.dev";
const SEO_TITLE = "Ma ruche virtuelle — jeu d'apiculture gratuit, abeilles et miel";
const SEO_DESCRIPTION =
  "Ma ruche virtuelle : jeu d'apiculture gratuit et pédagogique. Fais grandir ta colonie d'abeilles, visite les cadres, récolte le miel des hausses, traverse les saisons et apprends avec l'encyclopédie. Enfants et adultes, sans publicité ni payer-pour-gagner. Free bee hive beekeeping game: raise your honey bee colony, harvest honey and learn beekeeping.";
const SEO_KEYWORDS =
  "jeu apiculture, ruche virtuelle, abeille, abeilles, miel, apiculteur, colonie d'abeilles, jeu abeille, jeu éducatif, bee game, hive game, beekeeping game, honey bee, virtual hive";
const SESSION_DAYS = 180;
const PBKDF2_ITERATIONS = 100_000;

// ---------- Petits outils ----------

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function base64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replaceAll("-", "+").replaceAll("_", "/")
    + "=".repeat((4 - (text.length % 4)) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}
async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    key, 256,
  );
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${base64Url(salt)}$${base64Url(new Uint8Array(bits))}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256") return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 2_000_000) return false;
  const salt = fromBase64Url(parts[2] ?? "");
  const expected = fromBase64Url(parts[3] ?? "");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"],
  );
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256,
  ));
  if (bits.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i++) diff |= (bits[i] ?? 0) ^ (expected[i] ?? 0);
  return diff === 0;
}

function sessionCookie(token: string, url: URL, maxAgeSeconds: number): string {
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax${secure}`;
}
function cookieValue(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return null;
}

function htmlPage(
  title: string, body: string, status = 200,
  options: { indexable?: boolean; canonicalPath?: string } = {},
): Response {
  const fullTitle = title.includes("Ma ruche virtuelle") ? title : `${title} — Ma ruche virtuelle`;
  const robots = options.indexable ? "index, follow" : "noindex, nofollow";
  const canonical = `${SITE_URL}${options.canonicalPath ?? "/"}`;
  return new Response(`<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="light dark" />
<meta name="google-site-verification" content="2RHicFbXqu9ys-sLDNWqhz30UdRJrcQrNCh7DZt6NZQ" />
<link rel="icon" href="data:," />
<title>${escapeHtml(fullTitle)}</title>
<meta name="description" content="${escapeHtml(SEO_DESCRIPTION)}" />
<meta name="keywords" content="${escapeHtml(SEO_KEYWORDS)}" />
<meta name="robots" content="${robots}" />
<link rel="canonical" href="${canonical}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Ma ruche virtuelle" />
<meta property="og:title" content="${escapeHtml(SEO_TITLE)}" />
<meta property="og:description" content="${escapeHtml(SEO_DESCRIPTION)}" />
<meta property="og:url" content="${canonical}" />
<meta property="og:locale" content="fr_FR" />
<meta name="twitter:card" content="summary" />
<meta name="twitter:title" content="${escapeHtml(SEO_TITLE)}" />
<meta name="twitter:description" content="${escapeHtml(SEO_DESCRIPTION)}" />
<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "VideoGame",
    name: "Ma ruche virtuelle",
    alternateName: "Virtual Hive — bee beekeeping game",
    url: SITE_URL + "/",
    description: SEO_DESCRIPTION,
    genre: ["Simulation", "Éducatif", "Apiculture"],
    gamePlatform: "Web",
    inLanguage: "fr",
    isAccessibleForFree: true,
    author: { "@type": "Organization", name: "Les Ruchers de la Fuie" },
  })}</script>
<style>
  :root { --bg:#fdf6e3; --surface:#fffdf5; --text:#292018; --dim:#7a6a55; --border:#e8dcc0; --accent:#b45309; --on-accent:#fff; --danger:#b91c1c; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#1c1508; --surface:#2a2010; --text:#f7ecd4; --dim:#c4ae87; --border:#4a3a1e; --accent:#f59e0b; --on-accent:#292018; --danger:#f87171; }
  }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 560px; margin: 0 auto; padding: 32px 16px 64px; }
  h1 { font-size: 1.7rem; margin: 0 0 4px; }
  h2 { font-size: 1.15rem; margin: 28px 0 8px; }
  p { line-height: 1.5; }
  .dim { color: var(--dim); }
  .carte { background:var(--surface); border:2px solid var(--border); border-radius:16px; padding:20px; margin-top:16px; }
  label { display:block; font-weight:700; margin:14px 0 4px; }
  input { width:100%; min-height:48px; padding:10px 12px; font-size:1rem; border:2px solid var(--border); border-radius:12px; background:var(--bg); color:var(--text); }
  button, .bouton { display:inline-flex; align-items:center; justify-content:center; min-height:52px; padding:10px 22px; margin-top:18px; border:0; border-radius:999px; background:var(--accent); color:var(--on-accent); font-size:1.05rem; font-weight:800; cursor:pointer; text-decoration:none; width:100%; }
  .bouton-secondaire { background:var(--surface); color:var(--text); border:2px solid var(--border); }
  .erreur { border:2px solid var(--danger); color:var(--danger); border-radius:12px; padding:12px 14px; font-weight:700; }
  .onglets { display:flex; gap:8px; margin-top:16px; }
  .onglets a { flex:1; text-align:center; padding:12px 8px; border-radius:999px; border:2px solid var(--border); color:var(--dim); font-weight:800; text-decoration:none; }
  .onglets a.actif { background:var(--accent); border-color:var(--accent); color:var(--on-accent); }
  table { width:100%; border-collapse:collapse; font-size:.92rem; }
  th, td { text-align:left; padding:7px 6px; border-bottom:1px solid var(--border); vertical-align:top; }
  .chiffres { display:grid; grid-template-columns:repeat(2,1fr); gap:10px; margin-top:14px; }
  .chiffre { background:var(--surface); border:2px solid var(--border); border-radius:14px; padding:14px; text-align:center; }
  .chiffre strong { display:block; font-size:1.6rem; }
  @media (min-width:640px){ .chiffres{grid-template-columns:repeat(4,1fr);} }
</style>
</head>
<body><main>${body}</main></body>
</html>`, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "x-content-type-options": "nosniff",
      "referrer-policy": "same-origin",
      "x-frame-options": "SAMEORIGIN",
      "cache-control": "no-store",
    },
  });
}

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, {
    status,
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

// ---------- Comptes et sessions ----------

interface AccountRow {
  id: number; email: string; password_hash: string;
  display_name: string; department_code: string | null;
}
const toAccount = (row: AccountRow): Account => ({
  id: row.id,
  email: row.email,
  displayName: row.display_name,
  departmentCode: row.department_code,
});

async function currentAccount(request: Request, env: Env): Promise<Account | null> {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT a.id, a.email, a.password_hash, a.display_name, a.department_code
     FROM sessions s JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).bind(tokenHash, Date.now()).first<AccountRow>();
  return row ? toAccount(row) : null;
}

async function startSession(env: Env, accountId: number, url: URL): Promise<string> {
  const token = randomToken();
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
  ).bind(await sha256Hex(token), accountId, now, now + SESSION_DAYS * 86400_000).run();
  return sessionCookie(token, url, SESSION_DAYS * 86400);
}

// Frein simple aux essais de mot de passe répétés (par e-mail + adresse).
const loginFailures = new Map<string, { count: number; until: number }>();
function loginBlocked(key: string): boolean {
  const entry = loginFailures.get(key);
  return entry != null && entry.count >= 10 && entry.until > Date.now();
}
function noteLoginFailure(key: string): void {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || entry.until <= now) {
    loginFailures.set(key, { count: 1, until: now + 15 * 60_000 });
  } else {
    entry.count += 1;
    entry.until = now + 15 * 60_000;
  }
  if (loginFailures.size > 5000) loginFailures.clear();
}

// ---------- Pages compte ----------

function accountPage(
  mode: "connexion" | "inscription",
  error: string | null, email: string, displayName: string,
): Response {
  const inscription = mode === "inscription";
  const body = `
    <h1>🐝 Ma ruche virtuelle</h1>
    <p class="dim">Le jeu d'apiculture des Ruchers de la Fuie : fais grandir ta colonie,
    récolte le surplus des hausses, traverse les saisons. Gratuit, sans publicité,
    sans payer-pour-gagner. Ta partie est sauvegardée sur ton compte.</p>
    <nav class="onglets" aria-label="Compte">
      <a href="/connexion" class="${inscription ? "" : "actif"}">J'ai déjà un compte</a>
      <a href="/inscription" class="${inscription ? "actif" : ""}">Créer mon compte</a>
    </nav>
    <form class="carte" method="post" action="${inscription ? "/inscription" : "/connexion"}">
      ${error ? `<p class="erreur" role="alert">${escapeHtml(error)}</p>` : ""}
      ${inscription ? `
      <label for="nom">Ton prénom ou ton pseudo</label>
      <input id="nom" name="display_name" type="text" autocomplete="nickname" maxlength="60"
             value="${escapeHtml(displayName)}" placeholder="Ex. Camille" />` : ""}
      <label for="email">Adresse e-mail</label>
      <input id="email" name="email" type="email" autocomplete="email" required maxlength="120"
             value="${escapeHtml(email)}" placeholder="toi@exemple.fr" />
      <label for="motdepasse">Mot de passe${inscription ? " (8 caractères minimum)" : ""}</label>
      <input id="motdepasse" name="password" type="password" required minlength="8" maxlength="200"
             autocomplete="${inscription ? "new-password" : "current-password"}" />
      <button type="submit">${inscription ? "Créer mon compte et ouvrir ma ruche" : "Ouvrir ma ruche"}</button>
      ${inscription ? `<p class="dim">Choisis un mot de passe que tu n'utilises pas ailleurs,
      et note-le : la récupération par e-mail n'est pas encore branchée.
      Ton e-mail sert uniquement à te connecter, il n'est pas affiché aux autres joueurs.</p>` : ""}
    </form>`;
  return htmlPage(
    inscription ? "Créer mon compte gratuit" : "Connexion",
    body, error ? 400 : 200,
    { indexable: !error, canonicalPath: inscription ? "/inscription" : "/connexion" },
  );
}

// Page d'accueil publique : ce que voient Google et les visiteurs pas
// encore connectés. Le jeu lui-même reste réservé aux comptes.
function landingPage(): Response {
  const body = `
    <h1>🐝 Ma ruche virtuelle</h1>
    <p><strong>Le jeu d'apiculture gratuit et pédagogique des Ruchers de la Fuie.</strong>
    Fais grandir ta colonie d'abeilles, visite les cadres, récolte le miel des hausses,
    traverse les saisons et apprends le métier d'apiculteur avec l'encyclopédie du jeu.</p>
    <div class="carte">
      <h2 style="margin-top:0">Dans le jeu</h2>
      <p>🐝 Une vraie colonie : reine, ouvrières, faux-bourdons, couvain œuf-larve-nymphe.<br />
      🍯 Le miel des hausses à récolter, jamais celui du corps des abeilles.<br />
      🌸 Les saisons, les floraisons de ton département, le varroa et le frelon asiatique.<br />
      📚 Une encyclopédie de 188 leçons et 380 questions, du mode enfant CP-CM2 au mode expert.<br />
      🏆 Des ligues classées par vitesse (x1, x2, x3), ta partie sauvegardée sur ton compte.</p>
      <p class="dim">Gratuit, sans publicité, sans payer-pour-gagner. Enfants et adultes.
      Free bee hive beekeeping game: raise your honey bee colony, harvest honey,
      follow the seasons and learn beekeeping.</p>
    </div>
    <a class="bouton" href="/inscription">Créer mon compte gratuit et ouvrir ma ruche</a>
    <a class="bouton bouton-secondaire" href="/connexion">J'ai déjà un compte</a>
    <p class="dim" style="text-align:center">Un jeu des Ruchers de la Fuie — Bouessay, en Mayenne.</p>`;
  return htmlPage(SEO_TITLE, body, 200, { indexable: true, canonicalPath: "/" });
}

async function handleAccountPost(
  request: Request, env: Env, mode: "connexion" | "inscription",
): Promise<Response> {
  const url = new URL(request.url);
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const displayName = String(form.get("display_name") ?? "").trim().slice(0, 60);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    return accountPage(mode, "Cette adresse e-mail ne semble pas complète : vérifie-la, puis réessaie.", email, displayName);
  }
  if (password.length < 8) {
    return accountPage(mode, "Mot de passe trop court : 8 caractères minimum.", email, displayName);
  }

  if (mode === "inscription") {
    const existing = await env.DB.prepare(
      "SELECT id FROM accounts WHERE email = ?",
    ).bind(email).first<{ id: number }>();
    if (existing) {
      return accountPage("connexion",
        "Un compte existe déjà avec cette adresse e-mail : connecte-toi avec ton mot de passe.",
        email, displayName);
    }
    const inserted = await env.DB.prepare(
      `INSERT INTO accounts (email, password_hash, display_name, department_code, created_at)
       VALUES (?, ?, ?, NULL, ?) RETURNING id`,
    ).bind(email, await hashPassword(password), displayName, Date.now())
      .first<{ id: number }>();
    if (!inserted) {
      return accountPage(mode, "L'inscription n'a pas abouti : réessaie dans un instant.", email, displayName);
    }
    const cookie = await startSession(env, inserted.id, url);
    return new Response(null, {
      status: 303,
      headers: { location: "/", "set-cookie": cookie, "cache-control": "no-store" },
    });
  }

  const ip = request.headers.get("cf-connecting-ip") ?? "";
  const failKey = `${email}|${ip}`;
  if (loginBlocked(failKey)) {
    return accountPage(mode,
      "Trop d'essais avec un mauvais mot de passe : attends 15 minutes, puis réessaie tranquillement.",
      email, displayName);
  }
  const row = await env.DB.prepare(
    `SELECT id, email, password_hash, display_name, department_code
     FROM accounts WHERE email = ?`,
  ).bind(email).first<AccountRow>();
  // Même message que l'e-mail existe ou non, et même travail de hachage,
  // pour ne pas révéler quelles adresses ont un compte.
  const ok = row
    ? await verifyPassword(password, row.password_hash)
    : await verifyPassword(password, await hashPassword(randomToken()));
  if (!row || !ok) {
    noteLoginFailure(failKey);
    return accountPage(mode,
      "E-mail ou mot de passe incorrect : vérifie les deux, puis réessaie.",
      email, displayName);
  }
  loginFailures.delete(failKey);
  const cookie = await startSession(env, row.id, url);
  return new Response(null, {
    status: 303,
    headers: { location: "/", "set-cookie": cookie, "cache-control": "no-store" },
  });
}

// ---------- Administration ----------

async function isAdmin(env: Env, account: Account): Promise<boolean> {
  if (env.ADMIN_EMAIL && account.email === env.ADMIN_EMAIL.trim().toLowerCase()) {
    return true;
  }
  const first = await env.DB.prepare(
    "SELECT MIN(id) AS id FROM accounts",
  ).first<{ id: number | null }>();
  return first?.id === account.id;
}

async function adminPage(env: Env, account: Account): Promise<Response> {
  if (!(await isAdmin(env, account))) {
    return htmlPage("Administration", `
      <h1>Administration</h1>
      <p class="erreur">Cette page est réservée au compte administrateur du jeu.</p>
      <a class="bouton" href="/">Retour à ma ruche</a>`, 403);
  }
  const stats = await adminStats(env.DB);
  const c = stats.counts ?? { registered: 0, online: 0, colonies: 0, journalEntries: 0 };
  const dateFmt = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    timeZone: "Europe/Paris",
  });
  const slotLabel = (slot: number) =>
    slot === 4 ? "x2" : slot === 5 ? "x3" : slot === 2 ? "essai" : slot === 3 ? "enfant" : "x1";
  const body = `
    <h1>🐝 Administration — Ma ruche virtuelle</h1>
    <p class="dim">Connecté comme ${escapeHtml(account.email)} (administrateur).
    « En ligne » = signal de présence de moins de 2 minutes.</p>
    <div class="chiffres">
      <div class="chiffre"><strong>${c.registered}</strong>inscrits</div>
      <div class="chiffre"><strong>${c.online}</strong>en ligne</div>
      <div class="chiffre"><strong>${c.colonies}</strong>colonies</div>
      <div class="chiffre"><strong>${c.journalEntries}</strong>lignes de journal</div>
    </div>
    <h2>Classement (vrais comptes)</h2>
    ${stats.top.length === 0 ? `<p class="dim">Aucune colonie classée pour l'instant.</p>` : `
    <table><thead><tr><th>Ligue</th><th>Joueur</th><th>Rucher</th><th>Points</th><th>Ouvrières</th></tr></thead>
    <tbody>${stats.top.map((r) => `<tr>
      <td>${slotLabel(r.slot)}</td><td>${escapeHtml(r.name ?? "Apiculteur")}</td>
      <td>${escapeHtml(r.apiaryName ?? "Mon rucher")}</td>
      <td>${Math.round(r.points ?? 0)}</td><td>${Math.round(r.workers ?? 0).toLocaleString("fr-FR")}</td>
    </tr>`).join("")}</tbody></table>`}
    <h2>Comptes inscrits (${stats.accounts.length})</h2>
    ${stats.accounts.length === 0 ? `<p class="dim">Aucun compte pour l'instant.</p>` : `
    <table><thead><tr><th>Joueur</th><th>E-mail</th><th>Dép.</th><th>Colonies</th><th>Inscrit le</th><th>Vu le</th></tr></thead>
    <tbody>${stats.accounts.map((a) => `<tr>
      <td>${escapeHtml(a.displayName || "—")}</td><td>${escapeHtml(a.email)}</td>
      <td>${escapeHtml(a.departmentCode ?? "—")}</td><td>${a.colonies}</td>
      <td>${dateFmt.format(new Date(a.createdAt))}</td>
      <td>${a.lastSeenAt ? dateFmt.format(new Date(a.lastSeenAt)) : "—"}</td>
    </tr>`).join("")}</tbody></table>`}
    <a class="bouton" href="/">Retour à ma ruche</a>
    <a class="bouton bouton-secondaire" href="/deconnexion">Se déconnecter</a>`;
  return htmlPage("Administration", body);
}

// ---------- Entrée du Worker ----------

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // Référencement : robots.txt et sitemap.xml pour Google.
    if (path === "/robots.txt") {
      return new Response(
        [
          "User-agent: *",
          "Allow: /",
          "Disallow: /admin",
          "Disallow: /actions",
          "Disallow: /deconnexion",
          "Disallow: /sante",
          "",
          `Sitemap: ${SITE_URL}/sitemap.xml`,
          "",
        ].join("\n"),
        { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } },
      );
    }
    if (path === "/sitemap.xml") {
      const urls = ["/", "/inscription", "/connexion"];
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
          urls.map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`).join("\n") +
          `\n</urlset>\n`,
        { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } },
      );
    }

    // Petit contrôle simple : /sante doit afficher « ok ».
    if (path === "/sante") {
      try {
        if (!env.DB) throw new Error("liaison DB absente");
        await ensureSchema(env.DB);
        await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts").first();
        return new Response("ok", {
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
        });
      } catch {
        return new Response(
          "base D1 non branchée : vérifie la liaison DB dans Cloudflare (Paramètres, Liaisons)",
          { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } },
        );
      }
    }

    if (!env.DB) {
      return htmlPage("Base non branchée", `
        <h1>🐝 Ma ruche virtuelle</h1>
        <p class="erreur">La base de données du jeu n'est pas encore branchée :
        dans Cloudflare, Paramètres du Worker, Liaisons, ajoute la base D1
        « ma-ruche-virtuelle » avec le nom de variable DB, puis redéploie.</p>`, 503);
    }

    try {
      await ensureSchema(env.DB);
    } catch {
      return jsonError(
        "La base du jeu ne répond pas pour le moment : réessaie dans un instant.", 503,
      );
    }

    // Protection simple contre les envois depuis un autre site.
    if (request.method === "POST") {
      const origin = request.headers.get("origin");
      if (origin && new URL(origin).host !== url.host) {
        return jsonError("Envoi refusé : il ne vient pas de la page du jeu.", 403);
      }
    }

    if (path === "/connexion" || path === "/inscription") {
      const mode = path === "/inscription" ? "inscription" : "connexion";
      if (request.method === "POST") return handleAccountPost(request, env, mode);
      const account = await currentAccount(request, env);
      if (account) {
        return new Response(null, { status: 303, headers: { location: "/", "cache-control": "no-store" } });
      }
      return accountPage(mode, null, "", "");
    }

    if (path === "/deconnexion") {
      const token = cookieValue(request, SESSION_COOKIE);
      if (token) {
        await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
          .bind(await sha256Hex(token)).run();
      }
      return new Response(null, {
        status: 303,
        headers: {
          location: "/connexion",
          "set-cookie": sessionCookie("", url, 0),
          "cache-control": "no-store",
        },
      });
    }

    if (path === "/actions" || path.startsWith("/actions/")) {
      if (request.method !== "POST") {
        return jsonError("Méthode non autorisée.", 405);
      }
      const account = await currentAccount(request, env);
      if (!account) {
        return jsonError(
          "Ta session a expiré ou tu n'es pas connecté : recharge la page pour te reconnecter, ta partie est sauvegardée.",
          401,
        );
      }
      let payload: { action?: unknown; args?: unknown };
      try {
        payload = await request.json() as { action?: unknown; args?: unknown };
      } catch {
        return jsonError("Demande illisible : recharge la page du jeu, puis réessaie.", 400);
      }
      const action = typeof payload.action === "string" ? payload.action : "";
      const args = payload.args && typeof payload.args === "object"
        ? payload.args as Record<string, unknown> : {};
      try {
        account.isAdmin = await isAdmin(env, account);
        const data = await runAction(env.DB, account, action, args);
        return Response.json({ data }, {
          headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
        });
      } catch (err) {
        const message = err instanceof Error && err.message
          ? err.message
          : "Quelque chose a coincé côté serveur : réessaie dans un instant, ta partie est sauvegardée.";
        return jsonError(message, 400);
      }
    }

    if (path === "/admin") {
      const account = await currentAccount(request, env);
      if (!account) {
        return new Response(null, { status: 303, headers: { location: "/connexion", "cache-control": "no-store" } });
      }
      return adminPage(env, account);
    }

    // La page du jeu : réservée aux comptes connectés.
    // (wrangler.jsonc doit garder "run_worker_first": true, sinon
    // Cloudflare sert index.html avant ce contrôle et le jeu boucle
    // sur « session expirée » sans jamais proposer la connexion.)
    if (path === "/" || path === "/index.html") {
      const account = await currentAccount(request, env);
      if (!account) {
        // Visiteur non connecté (et Google) : page d'accueil publique
        // qui présente le jeu, avec les boutons compte/connexion.
        return landingPage();
      }
      // Demander la page aux fichiers statiques. Si Cloudflare répond
      // par une redirection interne (html_handling par défaut :
      // /index.html -> /), la suivre ICI, côté serveur, sans jamais la
      // renvoyer au navigateur : sinon / -> /index.html -> / en boucle
      // (ERR_TOO_MANY_REDIRECTS juste après l'inscription).
      let page = await env.ASSETS.fetch(new Request(new URL("/index.html", url), request));
      for (let hop = 0; hop < 3 && page.status >= 300 && page.status < 400; hop++) {
        const target = page.headers.get("location");
        if (!target) break;
        page = await env.ASSETS.fetch(new Request(new URL(target, url), request));
      }
      const headers = new Headers(page.headers);
      // Pas de copie en cache : chaque ouverture revérifie le compte,
      // sinon une page gardée par le navigateur rouvre le jeu sans
      // session après une déconnexion.
      headers.set("cache-control", "no-store");
      return new Response(page.body, { status: page.status, headers });
    }

    // Tout le reste : fichiers statiques (index.html seulement, le reste
    // est exclu par .assetsignore).
    return env.ASSETS.fetch(request);
  },
};
