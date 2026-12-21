import { handleEloCourseAI } from "./elo-course-ai-worker.js";
const SITE = "https://elo-course.eu";
const SUPABASE_URL = "https://gkxsxaeexbxyswlsftsz.supabase.co";
const SUPABASE_KEY = "sb_publishable_jiboviI5BaRii9_Lz9JK_A_qwXsVC-O";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const slug = (v) => String(v ?? "fiche").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "fiche";
const validName = (v) => {
  const n = String(v ?? "").trim();
  if (!n) return false;
  const x = n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return !/(^|\s)(xxx+|anonyme|anonymous|inconnu|inconnue|masked)(\s|$)/.test(x);
};
const profilePath = r => "/coureur/" + slug(r.name) + "--" + encodeURIComponent(String(r.id));
const runnerResultNewsPath = (runner,race) => "/actualites/coureur/" + slug(runner.name) + "--" + encodeURIComponent(String(runner.id)) + "/" + slug(race.name) + "--" + encodeURIComponent(String(race.id));
const racePath = r => "/course/" + slug(r.name) + "--" + encodeURIComponent(String(r.id));
const upcomingPath = c => "/agenda/" + slug(c.race_name) + "--" + encodeURIComponent(String(c.id));
const distanceKm = value => {
  const d=String(value||"").toLowerCase().replace(/,/g,".");
  if(/semi[- ]?marathon|21\s*km/.test(d)) return 21.0975;
  if(/marathon|42\s*km/.test(d)) return 42.195;
  const m=d.match(/(\d+(?:\.\d+)?)\s*(?:km|kilom[eè]tres?)/i);
  return m?Number(m[1]):null;
};
const racePace = (seconds,km) => {
  const n=Number(seconds);
  if(!km||!Number.isFinite(n)||n<=0) return null;
  const p=Math.round(n/km),m=Math.floor(p/60),s=p%60;
  return m+"'"+String(s).padStart(2,"0")+'" /km';
};
const raceSpeed = (seconds,km) => {
  const n=Number(seconds);
  return km&&Number.isFinite(n)&&n>0?(km/(n/3600)).toFixed(1).replace(".",",")+" km/h":null;
};
const fmtTime = value => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  const h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), s = Math.round(n % 60);
  return (h ? h + ":" + String(m).padStart(2,"0") : String(m)) + ":" + String(s).padStart(2,"0");
};
const dateFR = value => {
  if (!value) return "";
  const d = new Date(String(value).slice(0,10) + "T12:00:00");
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("fr-FR",{day:"numeric",month:"long",year:"numeric"}).format(d);
};
function layout({title,description,canonical,body,robots="index,follow",extraHead=""}) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=20261209"><title>${esc(title)}</title><meta name="description" content="${esc(description)}"><meta name="robots" content="${robots}">
<link rel="canonical" href="${esc(canonical)}"><meta property="og:type" content="website"><meta property="og:site_name" content="ELO COURSE"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(canonical)}">
<style>body{margin:0;background:#0b1724;color:#f1f5f9;font:16px/1.6 system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:900px;margin:auto;padding:28px 18px 60px}a{color:#7dd3fc}header{border-bottom:1px solid #294155;padding:16px 18px}header a{font-weight:800;text-decoration:none;color:#fff}h1{line-height:1.2;font-size:clamp(1.8rem,5vw,2.8rem)}.muted{color:#b8c7d6}.panel{background:#172b3d;border:1px solid #294155;border-radius:14px;padding:16px;margin:16px 0}.stats{display:flex;flex-wrap:wrap;gap:10px}.stat{background:#1b3348;border-radius:10px;padding:12px 16px}.stat strong{display:block;font-size:1.3rem}.list{padding-left:20px}.list li{margin:8px 0}.cta{display:inline-block;background:#ef8618;color:#111827;text-decoration:none;font-weight:800;padding:10px 16px;border-radius:9px;margin:8px 8px 8px 0}footer{border-top:1px solid #294155;margin-top:30px;padding-top:18px;font-size:.9rem;color:#b8c7d6}</style>${extraHead}</head><body><header><a href="/" class="home-back-link" aria-label="Retour à l’accueil">← Accueil · ELO COURSE</a> <span class="muted">· Sarthe · Mayenne · Maine-et-Loire</span></header><main>${body}<footer><a href="/actualites">Actualités ELO COURSE</a> · Résultats issus des classements publics des courses. Pour demander la correction ou le retrait d’une fiche, <a href="mailto:mimi.6q@live.fr?subject=Contact%20ELO%20COURSE">écris-nous</a> ou consultez notre <a href="/confidentialite.html">page de confidentialité</a>.<br><a href="/confidentialite.html">Confidentialité</a> · <a href="/cgu.html">Conditions d’utilisation</a> · <a href="/mentions-legales.html">Mentions légales</a></footer></main></body></html>`;
}
let siteDataCache = { expiresAt: 0, data: null, pending: null };
let upcomingCoursesCache = { day: null, expiresAt: 0, data: null, pending: null };
async function getData(env) {
  if (siteDataCache.data && siteDataCache.expiresAt > Date.now()) return siteDataCache.data;
  if (siteDataCache.pending) return siteDataCache.pending;
  siteDataCache.pending = (async function() {
    const url = SUPABASE_URL + "/rest/v1/site_data?select=data&id=eq.1";
    const cacheKey = new Request(SITE + "/__worker-cache/site-data-v1");
    let edgeCache = null;
    try {
      if (typeof caches !== "undefined" && caches.default) {
        edgeCache = caches.default;
        const cached = await edgeCache.match(cacheKey);
        if (cached) {
          const cachedRows = await cached.json();
          const cachedData = cachedRows?.[0]?.data;
          if (cachedData && Array.isArray(cachedData.runners) && Array.isArray(cachedData.races)) {
            siteDataCache.data = cachedData;
            siteDataCache.expiresAt = Date.now() + 3600000;
            return cachedData;
          }
        }
      }
    } catch (_) {}
    const response = await fetch(url,{headers:{apikey:SUPABASE_KEY,Authorization:"Bearer "+SUPABASE_KEY}});
    if (!response.ok) throw new Error("Supabase HTTP " + response.status);
    const rows = await response.json();
    const data = rows?.[0]?.data;
    if (!data || !Array.isArray(data.runners) || !Array.isArray(data.races)) throw new Error("Données publiques indisponibles");
    try {
      if (edgeCache) await edgeCache.put(cacheKey,new Response(JSON.stringify(rows),{
        headers:{"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=3600"}
      }));
    } catch (_) {}
    siteDataCache.data = data;
    siteDataCache.expiresAt = Date.now() + 3600000;
    return data;
  })().finally(function(){siteDataCache.pending=null;});
  return siteDataCache.pending;
}
async function getConsentIds() {
  try {
    const response = await fetch(SUPABASE_URL + "/rest/v1/rpc/elo_seo_public_runner_ids", {
      method:"POST",
      headers:{apikey:SUPABASE_KEY,Authorization:"Bearer "+SUPABASE_KEY,"content-type":"application/json"},
      body:"{}"
    });
    if (!response.ok) return new Set();
    const rows = await response.json();
    return new Set((Array.isArray(rows)?rows:[]).map(row=>String(row?.runner_id ?? row)).filter(Boolean));
  } catch (_) { return new Set(); }
}
function parseId(path, prefix) {
  const rest = path.slice(prefix.length).replace(/\/$/,"");
  const cut = rest.lastIndexOf("--");
  if (cut < 0) return decodeURIComponent(rest);
  return decodeURIComponent(rest.slice(cut + 2));
}
function publicRunners(data) {
  const used = new Set();
  for (const race of data.races) for (const result of (race.results || [])) if (!result.pending && result.id != null) used.add(String(result.id));
  return (data.runners || []).filter(r => r && r.id != null && used.has(String(r.id)) && validName(r.name));
}
function consentedRunners(data, consentedIds) {
  // L’indexation nominative est conditionnée à un compte approuvé et à un accord explicite.
  return publicRunners(data).filter(r => consentedIds.has(String(r.id)));
}
async function getSections(env) {
  try {
    const asset = await env.ASSETS.fetch(new Request(SITE + "/"));
    if (!asset.ok) return [];
    const html = await asset.text();
    const found = [], seen = new Set();
    const buttons = html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi);
    const privateViews = new Set(["me","organizer"]);
    for (const match of buttons) {
      const attrs = match[1], inner = match[2];
      if (!/data-act=["']view["']/.test(attrs)) continue;
      const viewMatch = attrs.match(/data-v=["']([^"']+)["']/);
      if (!viewMatch) continue;
      const view = viewMatch[1];
      if (privateViews.has(view) || view === "upcoming" || seen.has(view)) continue;
      seen.add(view);
      const fullLabel = inner.match(/<span[^>]*class=["'][^"']*full[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
      const label = String((fullLabel ? fullLabel[1] : inner).replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/\s+/g," ").trim() || view);
      if (view === "accueil") continue;      found.push({view,label,path:"/rubrique/"+slug(label)});
    }
    return found;
  } catch (_) { return []; }
}
async function getUpcomingCourses() {
  const today = new Intl.DateTimeFormat("fr-CA",{timeZone:"Europe/Paris"}).format(new Date());
  if (upcomingCoursesCache.day === today && upcomingCoursesCache.data && upcomingCoursesCache.expiresAt > Date.now()) return upcomingCoursesCache.data;
  if (upcomingCoursesCache.day === today && upcomingCoursesCache.pending) return upcomingCoursesCache.pending;
  upcomingCoursesCache.day = today;
  upcomingCoursesCache.pending = (async function() {
    const cacheKey = new Request(SITE + "/__worker-cache/upcoming-v1-" + today);
    let edgeCache = null;
    try {
      if (typeof caches !== "undefined" && caches.default) {
        edgeCache = caches.default;
        const cached = await edgeCache.match(cacheKey);
        if (cached) {
          const cachedCourses = await cached.json();
          if (Array.isArray(cachedCourses)) {
            upcomingCoursesCache.data = cachedCourses;
            upcomingCoursesCache.expiresAt = Date.now() + 900000;
            return cachedCourses;
          }
        }
      }
    } catch (_) {}
    const headers={apikey:SUPABASE_KEY,Authorization:"Bearer "+SUPABASE_KEY};
    const baseUrl=SUPABASE_URL + "/rest/v1/elo_upcoming_courses?select=id,race_name,race_date,department,discipline,distance,location,organization_name,registration_url,description,poster_url&is_published=eq.true&race_date=gte." + today + "&order=race_date.asc";
    const editorialUrl=SUPABASE_URL + "/rest/v1/elo_editorial_upcoming_courses?select=id,race_name,race_date,department,discipline,distance,location,registration_url,description,poster_url,date_status,source_url&is_published=eq.true&race_date=gte." + today + "&order=race_date.asc";
    const responses=await Promise.all([fetch(baseUrl,{headers}),fetch(editorialUrl,{headers})]);
    if (!responses[0].ok) throw new Error("Supabase upcoming courses HTTP " + responses[0].status);
    const rows=await responses[0].json();
    // Une indisponibilité de la table éditoriale ne doit pas faire tomber l’agenda historique.
    const editorialRows=responses[1].ok?await responses[1].json():[];
    if (!responses[1].ok) console.warn("Supabase editorial upcoming courses HTTP " + responses[1].status);
    // Le calendrier public reste strictement limité aux trois départements ELO COURSE.
    const allowedDepartments = new Set(["Sarthe","Mayenne","Maine-et-Loire"]);
    const allowed = row => allowedDepartments.has(String(row.department||"")) && ["route","nature","trail"].includes(String(row.discipline||"").toLowerCase());
    const combined = [
      ...(Array.isArray(rows)?rows.filter(allowed):[]),
      ...(Array.isArray(editorialRows)?editorialRows.filter(allowed).map(row=>({...row,is_editorial:true})):[])
    ];
    // Une même épreuve peut exister dans les deux tables. On conserve une seule carte
    // publique, en privilégiant la fiche principale et en récupérant ses liens/affiches.
    const byEvent = new Map();
    for (const row of combined) {
      const key = [
        slug(row.race_name),
        String(row.race_date || "").slice(0,10),
        String(row.department || "").trim().toLowerCase(),
        slug(row.location || "")
      ].join("|");
      const previous = byEvent.get(key);
      if (!previous) {
        byEvent.set(key,{...row});
        continue;
      }
      const primary = previous.is_editorial && !row.is_editorial ? row : previous;
      const secondary = primary === previous ? row : previous;
      byEvent.set(key,{
        ...secondary,
        ...primary,
        registration_url: primary.registration_url || secondary.registration_url || null,
        poster_url: primary.poster_url || secondary.poster_url || null,
        description: primary.description || secondary.description || "",
        source_url: primary.source_url || secondary.source_url || null,
        date_status: primary.date_status || secondary.date_status || null,
        is_editorial: !!(primary.is_editorial || secondary.is_editorial)
      });
    }
    const result = Array.from(byEvent.values()).sort((a,b)=>String(a.race_date||"").localeCompare(String(b.race_date||"")));
    try {
      if (edgeCache) await edgeCache.put(cacheKey,new Response(JSON.stringify(result),{
        headers:{"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=900"}
      }));
    } catch (_) {}
    upcomingCoursesCache.data = result;
    upcomingCoursesCache.expiresAt = Date.now() + 900000;
    return result;
  })().finally(function(){upcomingCoursesCache.pending=null;});
  return upcomingCoursesCache.pending;
}


const EDITORIAL_NEWS = [
  {
    slug:"mayenne-foulees-laubertines-record-2026",
    date:"2026-12-06",
    department:"Mayenne",
    title:"Foulées Laubertines : Baptiste Demas signe un nouveau record sur 10 km",
    description:"Baptiste Demas remporte le 10 km des Foulées Laubertines en 30 min 34 s. L'épreuve organisée à Laubrières a compté 574 classés.",
    paragraphs:[
      "Les Foulées Laubertines pour le Téléthon ont marqué le rendez-vous running du dimanche 6 décembre en Mayenne. Sur le 10 km, Baptiste Demas s'est imposé en 30 min 34 s, un temps qui établit un nouveau record de l'épreuve.",
      "Les archives de résultats Timepulse recensent 574 classés sur les différentes courses de la manifestation. Le podium masculin du 10 km est complété par Maël Ferron et Victor Bâle.",
      "Cette performance illustre le niveau relevé de cette édition organisée à Laubrières. Les résultats détaillés sont consultables auprès de l'organisateur et du chronométrage."
    ],
    sources:[
      {label:"Résultats officiels – Timepulse",url:"https://timepulsesports.com/archives-resultats/3584"},
      {label:"Actualité running – Ouest-France",url:"https://www.ouest-france.fr/sport/running/"}
    ]
  },
  {
    slug:"sarthe-isalys-huet-florian-lecot-cross-court-2026",
    date:"2026-12-06",
    department:"Sarthe",
    title:"Cross court en Sarthe : Isalys Huet et Florian Lecot sacrés à Montfort-le-Gesnois",
    description:"Les athlètes d'Endurance 72 Isalys Huet et Florian Lecot remportent les titres départementaux de cross court à Montfort-le-Gesnois.",
    paragraphs:[
      "Les championnats départementaux de cross court se sont déroulés le dimanche 6 décembre à Montfort-le-Gesnois. Isalys Huet et Florian Lecot, tous deux licenciés à Endurance 72, ont remporté les titres sarthois.",
      "La victoire d'Isalys Huet a une résonance particulière : la coureuse a dédié son succès à une proche disparue. Florian Lecot décroche pour sa part un quatrième sacre départemental.",
      "Cette journée a rassemblé les clubs sarthois autour des épreuves de cross court, avec le club de Montfort-le-Gesnois à l'organisation."
    ],
    sources:[
      {label:"Article Ouest-France – Isalys Huet et Florian Lecot",url:"https://synapse.adserver.fr/a/cross-court-avant-qu-elle-parte-je-lui-ai-dit-qu-f190a2132a1e"},
      {label:"Comité Sarthe Athlétisme – calendrier et documents",url:"https://comite72athletisme.sportsregions.fr/"}
    ]
  },
  {
    slug:"maine-et-loire-course-peres-noel-angers-2026",
    date:"2026-12-06",
    department:"Maine-et-Loire",
    title:"À Angers, plus de 400 participants pour la première course des Pères Noël",
    description:"La première course des Pères Noël organisée par le Lions Club du Roi René a réuni plus de 400 coureurs et marcheurs sur un parcours solidaire de 5 km.",
    paragraphs:[
      "Le centre-ville d'Angers a accueilli le dimanche 6 décembre la première course des Pères Noël. Organisée par le Lions Club du Roi René, cette manifestation de 5 km a rassemblé plus de 400 coureurs et marcheurs malgré le froid.",
      "Le rendez-vous avait une dimension solidaire, au profit des enfants atteints de cancers. Trois joëlettes ont notamment ouvert le cortège, permettant à des personnes en situation de handicap de prendre part à l'événement.",
      "Entre le marché de Noël, la place du Ralliement et la cathédrale Saint-Maurice, cette première édition a mêlé activité physique, convivialité et engagement associatif."
    ],
    sources:[
      {label:"Reportage Angers Info – course des Pères Noël",url:"https://my-angers.info/12/06/a-angers-plus-de-400-peres-noel-ont-envahi-le-centre-ville-pour-une-course-solidaire-malgre-le-froid/203659/amp"},
      {label:"Actualité running – Ouest-France",url:"https://www.ouest-france.fr/sport/running/"}
    ]
  },
  {
    slug:"maine-et-loire-cross-es-haut-anjou-segre-decembre-2026",
    date:"2026-12-06",
    department:"Maine-et-Loire",
    title:"Cross de l’ES Haut Anjou : Segré au rendez-vous du cross départemental",
    description:"Le Cross de l’ES Haut Anjou 2026 s’est déroulé le 6 décembre à Segré-en-Anjou Bleu, dans le cadre du calendrier départemental d’athlétisme.",
    paragraphs:[
      "Le dimanche 6 décembre 2026, Segré-en-Anjou Bleu accueillait le Cross de l’ES Haut Anjou 2026. Cette épreuve figurait au calendrier officiel des compétitions du Comité d’Athlétisme de Maine-et-Loire.",
      "La journée s’inscrivait dans le temps fort du cross de début d’hiver pour les clubs et les licenciés du département. Les résultats détaillés doivent être consultés sur la fiche officielle de la compétition lorsqu’ils sont publiés.",
      "ELO COURSE suit les compétitions du Maine-et-Loire, de la Mayenne et de la Sarthe afin de rendre plus visibles les courses locales et les performances enregistrées."
    ],
    sources:[
      {label:"Fédération Française d’Athlétisme – résultats des compétitions du Maine-et-Loire",url:"https://www.athle.fr/base/resultats/1320"}
    ]
  },
  {
    slug:"sarthe-guecel-yard-course-solidaire-guecelard-novembre-2026",
    date:"2026-11-28",
    department:"Sarthe",
    title:"À Guécélard, la première édition du Guécé’yard rassemble plus de 400 participants",
    description:"Pour sa première édition, le Guécé’yard a enregistré 403 inscrits et 277 coureurs au départ à Guécélard, le 28 novembre 2026.",
    paragraphs:[
      "La Sarthe a accueilli un nouveau rendez-vous de course à pied le samedi 28 novembre 2026 : le Guécé’yard, organisé à Guécélard sur une distance de 6,7 km.",
      "Le comité organisateur annonce 403 inscrits au total. À 9 h, 277 athlètes se sont élancés. La course proposait plusieurs formules : un défi en solo, des équipes de deux ou trois, et des équipes de quatre à six.",
      "Le suivi de la journée montre l’endurance demandée par le format : 245 concurrents étaient encore sur le circuit à 14 h, puis 182 à 18 h. Le Guécé’yard a ainsi lancé un nouveau rendez-vous solidaire dans le calendrier sarthois."
    ],
    sources:[
      {label:"Comité des Fêtes de Guécélard – bilan officiel du Guécé’yard",url:"https://guecelardenfetes.com/5-decembre-2026-le-gueceyard-67/"},
      {label:"Comité des Fêtes de Guécélard – galerie photos et vidéos",url:"https://guecelardenfetes.com/photos/"}
    ]
  },
  {
    slug:"agenda-running-sarthe-mayenne-maine-et-loire-decembre-2026",
    date:"2026-12-07",
    department:"Sarthe · Mayenne · Maine-et-Loire",
    title:"Décembre en course : plusieurs rendez-vous running se préparent dans les trois départements",
    description:"Corrida de Saint-Saturnin, rendez-vous à La Bazouge-des-Alleux et Cross du Houssay à Spay : le calendrier de décembre reste animé en Sarthe, Mayenne et Maine-et-Loire.",
    paragraphs:[
      "Après les compétitions du premier week-end de décembre, le calendrier local propose encore plusieurs rendez-vous pour les coureurs des trois départements suivis par ELO COURSE.",
      "En Sarthe, la Corrida de Saint-Saturnin est annoncée le 12 décembre, puis le Cross du Houssay est programmé à Spay le 20 décembre. En Mayenne, la Chouette Alleuzienne figure au calendrier du 12 décembre à La Bazouge-des-Alleux.",
      "En Maine-et-Loire, la Corrida de la Tim Muco Méo est annoncée à Bouzillé le 12 décembre. Les horaires, distances et modalités d’inscription pouvant évoluer, il est recommandé de vérifier les informations auprès des organisateurs avant le déplacement.",
      "Retrouvez les épreuves à venir et leurs liens d’inscription dans la rubrique Courses à venir d’ELO COURSE."
    ],
    sources:[
      {label:"Calendrier running Pays de la Loire – Ouest-France",url:"https://www.ouest-france.fr/sport/running/pays-de-la-loire/calendrier-des-courses/"},
      {label:"Calendrier des courses à pied en Sarthe – Twende",url:"https://twende.fr/courses/course-a-pied/sarthe"},
      {label:"Calendrier des courses à pied en Pays de la Loire – Twende",url:"https://twende.fr/courses/course-a-pied/pays-de-la-loire"}
    ]
  },
  {
    slug:"sable-jeremy-brevard-defi-250-tours-decembre-2026",
    date:"2026-12-09",
    department:"Sarthe",
    title:"Jérémy Brévard vise 100 km à Sablé-sur-Sarthe : 250 tours de stade le 13 décembre",
    description:"Jérémy Brévard, alias Pitch Run Run, se lance dans 100 km, soit 250 tours de piste au stade Rémy-Lambert à Sablé-sur-Sarthe, le dimanche 13 décembre 2026 à partir de 5 h. Chacun peut venir partager quelques tours à son allure, dans un esprit convivial.",
    paragraphs:[
      "À Sablé-sur-Sarthe, Jérémy Brévard prépare un défi d’endurance de 100 kilomètres : 250 tours de piste au stade Rémy-Lambert. Dans un message adressé à sa communauté, il confirme le rendez-vous au dimanche 13 décembre 2026, avec un départ prévu à 5 h du matin.",
      "Ce nouveau rendez-vous s’inscrit dans une série de défis personnels. Le 21 octobre 2026, pour célébrer ses 46 ans, Jérémy avait déjà gravi 46 fois la côte de la Grange, à Juigné-sur-Sarthe. Chaque boucle représentait environ 700 mètres ; au total, près de 30 kilomètres et quelque 1 700 mètres de dénivelé positif. Un effort de quatre à cinq heures, avec les montées effectuées en marche rapide et les descentes en trottinant.",
      "Âgé de 46 ans et connu dans le monde du running sous le surnom de Pitch Run Run, le coureur sabolien s’attaque cette fois à une distance qui demande patience, régularité et détermination. Après les répétitions de la côte de la Grange, les 250 tours de piste représenteront un autre défi physique et mental.",
      "Ce défi ne se veut pas seulement individuel. Jérémy invite les habitants de Sablé-sur-Sarthe et des environs à venir partager quelques tours avec lui, chacun à son allure. « Le but est le partage et de prendre plaisir », explique-t-il. Pour évaluer le nombre de participants, il demande aux personnes intéressées de laisser simplement un commentaire « présent » sous son message.",
      "Le 100 km est une distance que Jérémy connaît déjà. Son profil de résultats auprès de la Fédération Française d’Athlétisme recense notamment un 100 km bouclé en 12 h 32 à Crevin en 2025, puis une performance de 12 h 19 min 19 s à Steenwerck en 2026. Ce nouveau défi sur piste s’inscrit donc dans la continuité de son expérience des longues distances.",
      "Pour accueillir les participants, Jérémy prévoit de l’eau, de l’eau gazeuse et quelques petites choses à grignoter, ainsi qu’une petite table. Chacun pourra également apporter ce qu’il souhaite. Une poubelle sera mise à disposition et il demande à tous de respecter la piste et de ne laisser aucun déchet. Les Nouvelles de Sablé seront également présentes pour couvrir ce défi. Une belle matinée sportive placée sous le signe de la convivialité et du partage."
    ],
    sources:[
      {label:"Fédération Française d’Athlétisme – profil et résultats de Jérémie Brévard",url:"https://www.athle.fr/athletes/2439521/resultats"},
      {label:"Actu.fr – portrait vidéo de Jérémy Brévard lors d’un précédent défi en Sarthe",url:"https://www.dailymotion.com/video/xbq670i"}
    ]
  },
  {
    slug:"mayenne-l2a53-domine-cross-court-laval-decembre-2026",
    date:"2026-12-06",
    department:"Mayenne",
    title:"Cross court à Laval : le L2A53 place cinq athlètes sur six possibles sur les podiums",
    description:"Lors des championnats départementaux de cross court du 6 décembre 2026, Laval Agglo Athlétisme a dominé les podiums sur ses terres.",
    paragraphs:[
      "Les championnats départementaux de cross court se sont déroulés à Laval le dimanche 6 décembre 2026. À domicile, Laval Agglo Athlétisme (L2A53) a réalisé une journée particulièrement réussie.",
      "Selon le compte rendu de la presse locale, le club a placé cinq de ses athlètes sur les six places de podium possibles. Cette présence massive illustre la densité de l’effectif mayennais sur les formats courts du cross-country.",
      "Cette compétition ouvre une nouvelle séquence de la saison hivernale pour les clubs du département, avant les prochaines échéances de cross."
    ],
    sources:[
      {label:"Ouest-France – résultats des championnats départementaux à Laval",url:"https://www.ouest-france.fr/sport/pays-de-la-loire/mayenne/"},
      {label:"Ligue d’Athlétisme des Pays de la Loire",url:"https://paysdelaloire-athletisme.fr/"}
    ]
  },
  {
    slug:"maine-et-loire-trail-source-chapelle-genet-decembre-2026",
    date:"2026-12-06",
    department:"Maine-et-Loire",
    title:"Trail de la Source : plus de 600 coureurs réunis à La Chapelle-du-Genêt",
    description:"La 7e édition du Trail de la Source a rassemblé plus de 600 participants. Antoine Rochereau et Louise Emeriau se sont imposés sur la distance de 22 km.",
    paragraphs:[
      "La Chapelle-du-Genêt a accueilli la 7e édition du Trail de la Source le dimanche 6 décembre 2026. Plus de 600 coureurs ont pris le départ des différentes distances proposées.",
      "Sur le parcours de 22 km, Antoine Rochereau s’est imposé chez les hommes et Louise Emeriau chez les femmes. Cette édition confirme l’ancrage de l’épreuve dans le calendrier des courses nature du Maine-et-Loire.",
      "ELO COURSE suivra les résultats des courses nature du département afin de faire connaître les épreuves locales et les performances de leurs participants."
    ],
    sources:[
      {label:"Ouest-France – reportage sur le Trail de la Source",url:"https://www.ouest-france.fr/sport/running/trail/"},
      {label:"Actualités sportives du Maine-et-Loire",url:"https://www.ouest-france.fr/sport/pays-de-la-loire/maine-et-loire/"}
    ]
  },
  {
    slug:"angers-defi-24h-telethon-record-2026",
    date:"2026-12-06",
    department:"Maine-et-Loire",
    title:"Défi 24 h d’Angers : plus de 5 900 participants et un record de kilomètres",
    description:"L’édition 2026 du Défi 24 h au profit du Téléthon a réuni plus de 5 900 participants autour de l’étang Saint-Nicolas et dépassé les 86 000 km parcourus.",
    paragraphs:[
      "Le Défi 24 h Angers Téléthon a connu une édition 2026 exceptionnelle les 4 et 5 décembre autour de l’étang Saint-Nicolas. Selon le bilan communiqué par l’association organisatrice, plus de 5 900 personnes ont participé en courant ou en marchant.",
      "Le collectif a parcouru plus de 86 000 km, dépassant le précédent record de l’événement. Les participants pouvaient effectuer les boucles de 5 ou 8 km à leur rythme, pendant tout ou partie des 24 heures.",
      "Corentin Ragneau a parcouru 200 km en 24 heures et Véronique Bourdy 143 km. L’événement a également mobilisé 201 bénévoles et 120 partenaires. Le montant définitif reversé au Téléthon doit être communiqué ultérieurement par les organisateurs."
    ],
    sources:[
      {label:"Bilan 2026 publié par l’association Défi 24 h Angers Téléthon",url:"https://www.infolocale.fr/associations/organisme-association-defi-24-h-angers-telethon-561304/article-angers-le-defi24h-angers-telethon-2026-bat-tous-les-records-92216"},
      {label:"Ville d’Angers – présentation du Défi 24 h",url:"https://www.angers.fr/"}
    ]
  },
  {
    slug:"doue-en-anjou-premier-urban-trail-faluns-2027",
    date:"2026-10-27",
    department:"Maine-et-Loire",
    title:"Doué-en-Anjou accueillera la première édition de l’Urban Trail des Faluns en avril 2027",
    description:"Le nouvel événement est annoncé le 11 avril 2027 avec un trail de 23 km, une course de 10 km et une marche de 10 km au cœur du patrimoine douessin.",
    paragraphs:[
      "Une nouvelle épreuve fera son arrivée dans le calendrier du Maine-et-Loire au printemps 2027. L’Urban Trail des Faluns organisera sa première édition à Doué-en-Anjou le dimanche 11 avril.",
      "La présentation touristique officielle annonce trois formats : un trail de 23 km, une course de 10 km et une marche de 10 km. Les parcours doivent mettre en valeur les paysages et le patrimoine local, notamment les faluns, les sites troglodytiques, le château et les vignobles.",
      "Au moment de la mise à jour de la fiche officielle, les informations pratiques et les inscriptions étaient annoncées comme devant être communiquées prochainement. Il convient donc de consulter l’organisateur avant de préparer sa participation."
    ],
    sources:[
      {label:"Anjou Tourisme – fiche officielle de l’Urban Trail des Faluns",url:"https://www.anjou-tourisme.com/fr/diffusio/agenda/urban-trail-des-faluns-doue-en-anjou_TFOFMAPDL049V50IUQI"}
    ]
  },
  {
    slug:"maine-et-loire-corrida-tim-muco-meo-bouzille-decembre-2026",
    date:"2026-12-09",
    department:"Maine-et-Loire",
    title:"À Bouzillé, une première corrida solidaire pour Timéo et la recherche contre la mucoviscidose",
    description:"La Corrida de la Tim Muco Méo se tient samedi 12 décembre à Bouzillé : 8,4 km pour les adultes et courses jeunes, au cœur du marché de Noël.",
    paragraphs:[
      "Bouzillé accueillera samedi 12 décembre la première Corrida de la Tim Muco Méo. L’association Tous ensemble avec la Tim Muco Méo ajoute ce rendez-vous sportif à la troisième édition de son marché de Noël, dans une journée placée sous le signe de la convivialité et de la solidarité.",
      "Les enfants prendront le départ à 17 h pour 700 mètres. Les adolescents disposeront d’un parcours de 2,1 km, tandis que la course adultes proposera deux boucles de 4,2 km, soit 8,4 km au total, avec un départ à 18 h. L’épreuve adulte n’est pas chronométrée : l’objectif est de courir ensemble et de soutenir la cause.",
      "Deux euros sur chaque dossard adulte seront reversés à l’association Grégory Lemarchal. Le marché de Noël, les animations, la restauration et les stands permettront de prolonger la soirée. Les inscriptions sont obligatoires pour la course adulte et la billetterie annonce une clôture le 10 décembre à 19 h."
    ],
    sources:[
      {label:"Organisateur – Tous ensemble avec la Tim Muco Méo",url:"https://tousensembleaveclatimmucomeo.fr/"},
      {label:"Inscriptions et programme – Klikego",url:"https://www.klikego.com/inscription/corrida-de-la-tim-muco-meo-2026/running-course-a-pied/1786942826595-1"},
      {label:"Commune d’Orée-d’Anjou – marché et corrida de Noël",url:"https://www.oreedanjou.fr/events/event/marche-de-noel-tim-muco-meo/"}
    ]
  },
  {
    slug:"sarthe-cross-houssay-spay-decembre-2026",
    date:"2026-12-09",
    department:"Sarthe",
    title:"Le Cross du Houssay revient à Spay le 20 décembre avec quatre formats",
    description:"La 15e édition du Cross du Houssay est annoncée dimanche 20 décembre au Domaine du Houssay, à Spay, avec des courses pour les jeunes, les adultes et une boucle familiale.",
    paragraphs:[
      "Le Domaine du Houssay accueillera dimanche 20 décembre la 15e édition de son cross. Le rendez-vous est annoncé à partir de 10 h par la commune de Spay et le Comité Sarthe Athlétisme.",
      "Le programme comprend quatre formats : un cross court, une épreuve pour les benjamins et minimes, un cross long et une boucle des familles. Cette dernière est ouverte aux adultes et aux enfants, sans dossard ni classement : il suffit de se présenter au départ.",
      "Les inscriptions aux épreuves compétitives sont annoncées sur Klikego. Pour la boucle familiale, aucune inscription n’est nécessaire. Le rendez-vous offre une occasion de retrouver les clubs et les coureurs du département avant les fêtes."
    ],
    sources:[
      {label:"Comité Sarthe Athlétisme – programme officiel du Cross du Houssay",url:"https://comite72athletisme.sportsregions.fr/evenements/2026/12/20/cross-du-houssay-spay-2565636"},
      {label:"Commune de Spay – annonce de l’événement",url:"https://spay.fr/event/cross-du-houssay/"}
    ]
  },
  {
    slug:"mayenne-corrida-chateau-gontier-decembre-2026",
    date:"2026-12-09",
    department:"Mayenne",
    title:"La Corrida de Château-Gontier affiche complet pour ses 5 et 10 km du 27 décembre",
    description:"La 39e Corrida de Château-Gontier se déroulera dimanche 27 décembre. Les deux courses de 5 et 10 km sont annoncées complètes, avec une bourse d’échange de dossards.",
    paragraphs:[
      "La Corrida de Château-Gontier retrouvera les rues du centre-ville dimanche 27 décembre 2026 pour sa 39e édition. Le rendez-vous fait partie des grands classiques de fin d’année en Mayenne et attire habituellement un peloton important.",
      "Deux courses mesurées et qualificatives sont au programme : le 5 km à 14 h et le 10 km Serge et Brigitte Heuvelinne à 15 h 15. La plateforme officielle d’inscription indique que les deux formats sont complets. Une bourse d’échange de dossards est proposée pour les coureurs qui souhaitent céder ou récupérer une place.",
      "Le retrait des dossards est prévu à la salle des fêtes, avenue Carnot, le jour de la course entre 9 h 30 et 14 h 30. Les coureurs doivent consulter la page de l’organisateur pour les dernières consignes et les disponibilités de la bourse."
    ],
    sources:[
      {label:"Inscriptions officielles – Klikego / UPAC",url:"https://www.klikego.com/inscription/corrida-chateau-gontier-2026/running-course-a-pied/1789369836432-1"},
      {label:"UPAC – site du club organisateur",url:"https://upac.asso.fr/"}
    ]
  },
  {
    slug:"sarthe-corrida-arnage-janvier-2027",
    date:"2026-12-09",
    department:"Sarthe",
    title:"La Corrida d’Arnage ouvrira l’année running sarthoise le 3 janvier 2027",
    description:"La Corrida d’Arnage est programmée dimanche 3 janvier 2027 avec des courses de 5 et 10 km au cœur de la commune.",
    paragraphs:[
      "Après les fêtes, les coureurs sarthois retrouveront rapidement un rendez-vous bien installé : la Corrida d’Arnage, programmée dimanche 3 janvier 2027. La compétition est inscrite au calendrier de la Fédération Française d’Athlétisme.",
      "Le programme annonce un 5 km et un 10 km sur route. La fiche FFA confirme notamment le départ du 5 km à 13 h 30 et précise que le parcours effectue un tour en ville. Les informations détaillées du 10 km et les dernières modalités sont à vérifier auprès de l’organisateur.",
      "La Corrida d’Arnage constitue l’un des premiers rendez-vous de la nouvelle année dans la Sarthe. Les coureurs peuvent retrouver le règlement et les informations pratiques sur le site officiel de l’épreuve."
    ],
    sources:[
      {label:"Fédération Française d’Athlétisme – fiche compétition",url:"https://www.athle.fr/competitions/742846904843688846609831380831270840"},
      {label:"Site officiel de la Corrida d’Arnage",url:"https://www.arnagecorrida.com/"}
    ]
  },
  {
    slug:"sarthe-cross-ouest-france-44e-edition-janvier-2027",
    date:"2026-12-09",
    department:"Sarthe",
    title:"Le Cross Ouest-France prépare sa 44e édition à l’Arche de la Nature au Mans",
    description:"Du 15 au 17 janvier 2027, le Cross Ouest-France revient pour trois jours au Mans. L’organisation annonce 27 courses et un programme ouvert aux clubs, aux familles et aux scolaires.",
    image:"https://www.cross-ouestfrance.fr/media/uploaded/sites/26482/kcupload/images/%C2%A9REMI_BLOMME-258.jpg",
    imageAlt:"Photo d’archive du Cross Ouest-France : deux coureurs disputent un cross dans la boue",
    imageCredit:"Photo d’archive du Cross Ouest-France — © Rémi Blomme.",
    paragraphs:[
      "Le Cross Ouest-France retrouvera l’Arche de la Nature, au Mans, du vendredi 15 au dimanche 17 janvier 2027. Cette 44e édition s’annonce comme l’un des grands rendez-vous de l’hiver sportif dans la Sarthe.",
      "L’organisation annonce trois jours de compétition, 27 courses et près de 10 000 participants attendus. Le programme s’adresse à plusieurs publics : cross, courses nature, courses scolaires, marche nordique, relais Open et entreprises, ainsi qu’une boucle des familles.",
      "Les inscriptions sont ouvertes sur le site officiel. Les clubs peuvent également consulter les documents d’engagement et le règlement de l’édition 2027. Les horaires précis et les formats sont à vérifier dans le programme actualisé avant le déplacement."
    ],
    sources:[
      {label:"Site officiel du Cross Ouest-France – édition 2027",url:"https://www.cross-ouestfrance.fr/"},
      {label:"Inscriptions et informations pratiques",url:"https://www.cross-ouestfrance.fr/en-savoir-plus/inscriptions-166941"},
      {label:"Annonce officielle de la 44e édition",url:"https://www.cross-ouestfrance.fr/saison-2026/actualites-du-club/rendez-vous-en-2027-1205697"}
    ]
  },
  {
    slug:"mayenne-kangoucourse-martigne-janvier-2027",
    date:"2026-12-09",
    department:"Mayenne",
    title:"La Kangoucourse de Martigné-sur-Mayenne attend les coureurs le 23 janvier",
    description:"La Kangoucourse revient samedi 23 janvier 2027 avec un 10 km en soirée et plusieurs courses pour les jeunes.",
    paragraphs:[
      "Martigné-sur-Mayenne accueillera la Kangoucourse samedi 23 janvier 2027. L’épreuve propose un rendez-vous en soirée qui associe course adulte et courses pour les jeunes catégories.",
      "Le 10 km est annoncé à 18 h. Le parcours se compose de trois boucles et alterne route et sentiers. Les courses enfants et jeunes débuteront à 17 h 30 et 17 h 45, sur des distances adaptées aux catégories.",
      "Les inscriptions sont ouvertes sur la plateforme Espace Compétition. Une lampe frontale ou ventrale est nécessaire pour le 10 km, qui se déroule à la tombée de la nuit. L’organisateur annonce également la possibilité de s’inscrire sur place, sous réserve des conditions précisées dans le règlement."
    ],
    sources:[
      {label:"Inscriptions, horaires et règlement – Espace Compétition",url:"https://www.espace-competition.com/index.php?comp=3252&module=inscription"},
      {label:"Club organisateur – Martigné Running",url:"http://martignerunning.fr"}
    ]
  },
  {
    slug:"mayenne-semi-marathon-laval-foulees-viaduc-mars-2027",
    date:"2026-12-09",
    department:"Mayenne",
    title:"Le Semi-marathon de Laval donne rendez-vous le 7 mars 2027 à l’Espace Mayenne",
    description:"La 48e édition du Semi-marathon de Laval proposera 21,1 km et les Foulées du Viaduc sur 6 km, au départ de l’Espace Mayenne.",
    paragraphs:[
      "Le Semi-marathon de Laval est programmé dimanche 7 mars 2027. Organisée par l’association Cross Corporatif 53, cette 48e édition partira de l’Espace Mayenne, rue Joséphine Baker, à Laval.",
      "L’épreuve principale couvre 21,1 km sur une boucle vallonnée qui traverse les vallées de la Mayenne et de l’Ernée. Le parcours présente environ 280 mètres de dénivelé positif et sa distance est certifiée par les officiels de la Fédération Française d’Athlétisme.",
      "Les Foulées du Viaduc proposeront en complément un format d’environ 6 km, ouvert à un public plus large. L’organisateur annonce l’ouverture des inscriptions le 4 janvier 2027 pour les licenciés FFA, puis le 11 janvier pour tous les participants."
    ],
    sources:[
      {label:"Organisateur – Cross Corporatif 53 : informations du semi-marathon",url:"https://www.crosscorpo53.fr/le-semi-marathon/"},
      {label:"Fiche de l’épreuve – Le Sportif",url:"https://www.le-sportif.ca/calendrier/234490/semi-marathon-de-laval-foulees-du-viaduc-2027/course-a-pied-sur-route/"}
    ]
  },
  {
    slug:"maine-et-loire-semi-dix-sylvanais-mars-2027",
    date:"2026-12-09",
    department:"Maine-et-Loire",
    title:"Le Semi Sylvanais se tiendra le 7 mars avec un semi et un 10,3 km",
    description:"À Verrières-en-Anjou, le Semi Sylvanais revient dimanche 7 mars 2027. Le semi-marathon est complet et le Dix Sylvanais propose un format de 10,3 km.",
    paragraphs:[
      "Le Semi Sylvanais a confirmé son retour dimanche 7 mars 2027 à Verrières-en-Anjou. La 17e édition sera organisée par l’Association Sportive Saint-Sylvain Athlétisme, avec départ et arrivée au complexe sportif du Bois de la Salle.",
      "Deux distances sont au programme : le semi-marathon de 21,1 km, prévu à 9 h 15, et le Dix Sylvanais de 10,3 km, dont le départ est annoncé à 10 h 15. Le semi se court sur deux boucles et bénéficie du label FFA Bronze, avec une qualification possible pour les championnats de France.",
      "La plateforme d’inscription indique que le semi-marathon est complet. Le Dix Sylvanais reste proposé aux coureurs éligibles, dans la limite des places disponibles. Les organisateurs prévoient une bourse d’échange pour les dossards et invitent les participants à consulter le règlement avant la course."
    ],
    sources:[
      {label:"Organisateur – ASSSA : annonce du Semi Sylvanais 2027",url:"https://athletisme-asssa.com/en-savoir-plus/le-semi-sylvanais-126788"},
      {label:"Inscriptions et état des places – Espace Compétition",url:"https://www.espace-competition.com/index.php?comp=3243&module=inscription"},
      {label:"Ville de Verrières-en-Anjou – agenda officiel",url:"https://www.verrieresenanjou.fr/agenda/semi-marathon-le-sylvanais/"}
    ]
  },
  {
    slug:"mayenne-ekiden-laval-relais-equipe-six-mars-2027",
    date:"2026-12-09",
    department:"Mayenne",
    title:"L’Ekiden de Laval revient le 14 mars 2027 avec un marathon en relais à six",
    description:"L’US Laval Athlétisme prépare le retour de l’Ekiden dimanche 14 mars 2027 au Square de Boston. Les équipes de six coureurs parcourront ensemble 42,195 km.",
    paragraphs:[
      "L’Ekiden de Laval fera son retour dimanche 14 mars 2027 au Square de Boston. L’US Laval Athlétisme invite les coureurs à constituer une équipe de six, entre amis, en famille, avec leur club, leur association ou leur entreprise.",
      "Le format retenu est celui du marathon en relais : les six équipiers se répartissent les 42,195 km. Le départ est annoncé à 9 h. Cette formule permet de vivre une distance mythique en équipe, avec une préparation collective et des relais successifs.",
      "Les inscriptions sont déjà ouvertes sur Klikego. Les informations de retrait des dossards et le règlement sont disponibles sur le site de l’US Laval Athlétisme et sur la page officielle d’inscription."
    ],
    sources:[
      {label:"US Laval Athlétisme – annonce officielle de l’Ekiden 2027",url:"https://athletisme.uslaval.fr/"},
      {label:"Inscriptions et règlement – Klikego",url:"https://www.klikego.com/inscription/ekiden-de-laval-2027/running-course-a-pied/1731830941286-3"}
    ]
  },
  {
    slug:"sable-christmas-run-course-nocturne-decembre-2026",
    date:"2026-12-09",
    department:"Sarthe",
    title:"Christmas Run de Sablé-sur-Sarthe : une première édition nocturne le 26 décembre",
    description:"La Christmas Run organisée par Sablé Jog 72 se déroulera le samedi 26 décembre 2026 à Sablé-sur-Sarthe. Au programme : un parcours semi-urbain de 8 km, une marche de 8 km et une course de 16 km en deux boucles.",
    image:"https://www.payssabolien.fr/wp-content/uploads/2026/07/christmas-run-trail-semi-urbain-et-marche-en-nocturne.png",
    imageAlt:"Affiche officielle de la Christmas Run de Sablé-sur-Sarthe, première édition du 26 décembre 2026",
    imageCredit:"Affiche officielle publiée par la Communauté de communes du Pays sabolien.",
    headings:["Une première édition organisée par Sablé Jog 72","Trois formats pour participer","Horaires et inscriptions"],
    paragraphs:[
      "La Christmas Run fera sa première apparition dans le calendrier sportif de Sablé-sur-Sarthe le samedi 26 décembre 2026. Organisée par Sablé Jog 72, cette soirée de course et de marche proposera des parcours semi-urbains dans une ambiance de fêtes.",
      "Trois formats sont annoncés pour permettre à différents publics de participer : une course de 8 km, une marche de 8 km et une épreuve de 16 km réalisée en deux boucles. L’événement se déroule en nocturne et invite les participants à découvrir Sablé-sur-Sarthe autrement, dans une atmosphère conviviale.",
      "Les départs sont annoncés à 17 h 30 pour le 8 km, 17 h 45 pour la marche de 8 km et 18 h 45 pour le 16 km. Les coureurs et marcheurs doivent consulter les informations de l’organisateur et leur confirmation d’inscription pour connaître les dernières consignes pratiques.",
      "Cette première édition complète le calendrier des courses de fin d’année en Sarthe. ELO COURSE relaie les événements du territoire aux côtés des actualités de la Mayenne et du Maine-et-Loire, sans limiter son suivi à une seule commune."
    ],
    sources:[
      {label:"Communauté de communes du Pays sabolien – affiche officielle de la Christmas Run",url:"https://www.payssabolien.fr/wp-content/uploads/2026/07/christmas-run-trail-semi-urbain-et-marche-en-nocturne.png"},
      {label:"Inscriptions – Christmas Run 2026 sur Klikego",url:"https://www.klikego.com/inscription/christmas-run-2026/running-course-a-pied/1768267476778-1"}
    ]
  },
  {
    slug:"sarthe-corrida-saint-saturnin-decembre-2026",
    date:"2026-12-13",
    department:"Sarthe",
    title:"Résultats de la Corrida Nature de Saint-Saturnin 2026 : 5 km et 10 km",
    description:"Retrouvez les résultats de la Corrida Nature de Saint-Saturnin du 12 décembre 2026 : 199 résultats publiés sur 5 km et 394 sur 10 km.",
    headings:["Les résultats du 5 km et du 10 km sont disponibles","Deux classements à consulter","La Corrida Nature en Sarthe"],
    paragraphs:[
      "La Corrida Nature de Saint-Saturnin s’est déroulée le samedi 12 décembre 2026 en Sarthe. Les classements des deux distances sont maintenant disponibles sur ELO COURSE.",
      "Le 5 km compte 199 résultats publiés et le 10 km en compte 394. Les coureurs peuvent consulter leur place, retrouver les chronos disponibles et vérifier les performances enregistrées.",
      "Chaque distance dispose de sa propre fiche de résultats. Les classements sont accessibles directement depuis cette actualité, sans avoir à rechercher séparément les deux épreuves.",
      "ELO COURSE rassemble les résultats des courses sur route et des courses nature organisées en Sarthe (72), Mayenne (53) et Maine-et-Loire (49). Les résultats validés contribuent au suivi des performances et au classement ELO."
    ],
    sources:[
      {label:"Résultats du 5 km – Corrida Nature de Saint-Saturnin 2026",url:"https://elo-course.eu/course/corrida-nature--mxlvpq27snu5"},
      {label:"Résultats du 10 km – Corrida Nature de Saint-Saturnin 2026",url:"https://elo-course.eu/course/corrida-nature--mxlvhcz7on2t"}
    ]
  },
  {
    slug:"mayenne-nuille-sur-vicoin-resultats-2026",
    date:"2026-12-13",
    department:"Mayenne",
    title:"Résultats de la course nature de Nuillé-sur-Vicoin 2026 : 8,9 km",
    description:"Consultez les résultats de la course nature de Nuillé-sur-Vicoin du 13 décembre 2026 : 960 résultats publiés sur 8,9 km.",
    headings:["Le classement de Nuillé-sur-Vicoin est disponible","960 résultats publiés sur 8,9 km","Une course nature en Mayenne"],
    paragraphs:[
      "La course nature de Nuillé-sur-Vicoin s’est déroulée le dimanche 13 décembre 2026 en Mayenne. Le classement est maintenant disponible sur ELO COURSE.",
      "L’épreuve proposait un parcours de 8,9 kilomètres. Le classement publié rassemble 960 résultats, avec les places et les chronos disponibles pour retrouver sa performance.",
      "La fiche permet de consulter le classement complet et de rechercher un coureur par son nom. Les résultats intégrés sur ELO COURSE contribuent au suivi des performances et au classement ELO.",
      "ELO COURSE référence les résultats des courses sur route et des courses nature en Mayenne (53), Sarthe (72) et Maine-et-Loire (49)."
    ],
    sources:[
      {label:"Résultats de la course nature de Nuillé-sur-Vicoin 2026 – 8,9 km",url:"https://elo-course.eu/course/nuille-sur-vicoin--mxlzqr7qnmn4"}
    ]
  },
  {
    slug:"mayenne-foulees-gorronnaises-mars-2027",
    date:"2026-12-09",
    department:"Mayenne",
    title:"Les Foulées Gorronnaises reviennent le 13 mars 2027 avec un 10 km",
    description:"Rendez-vous à Gorron le samedi 13 mars 2027 : les Foulées Gorronnaises proposeront notamment un 10 km sur route et une course de 6 km.",
    headings:["Un rendez-vous de printemps à Gorron","Des courses pour plusieurs catégories","Le programme annoncé"],
    paragraphs:[
      "Le calendrier mayennais se tourne déjà vers le printemps 2027. Les Foulées Gorronnaises sont annoncées le samedi 13 mars à Gorron, avec plusieurs courses destinées aux jeunes et aux adultes.",
      "Le programme référencé comprend notamment un 10 km sur route et une course de 6 km. Des épreuves pour les jeunes catégories sont également prévues, avec des distances adaptées aux âges.",
      "Les départs adultes sont annoncés à 15 h pour le 6 km et le 10 km. Les courses jeunes doivent se dérouler dans l’après-midi. Les horaires et conditions d’inscription restent à confirmer auprès de l’organisateur, le CA Nord-Ouest Mayenne.",
      "Cette épreuve donnera une nouvelle occasion aux coureurs du Nord-Mayenne de se retrouver sur route à la sortie de l’hiver. ELO COURSE suivra les informations officielles et les résultats dès leur publication."
    ],
    sources:[
      {label:"Fiche des Foulées Gorronnaises 2027 – programme et horaires",url:"https://fr.milesrepublic.com/event/foulees-gorronnaises-4722"},
      {label:"Calendrier et descriptif des épreuves – Le-Sportif.com",url:"https://www.le-sportif.com/calendrier/234493/foulees-gorronnaises-2027/course-a-pied-sur-route/"}
    ]
  },
  {
    slug:"sarthe-10km-sarge-mars-2027",
    date:"2026-12-09",
    department:"Sarthe",
    title:"Le 10 km de Sargé programmé le 14 mars 2027 avec deux courses sur route",
    description:"Le dimanche 14 mars 2027, Sargé-lès-le-Mans accueillera deux épreuves labellisées : un 5 km à 10 h et un 10 km à 10 h 45.",
    headings:["Deux départs le dimanche matin","Un 10 km labellisé en Sarthe","Les informations à suivre"],
    paragraphs:[
      "Les coureurs sarthois peuvent déjà noter la date du dimanche 14 mars 2027. Le 10 km de Sargé, organisé à Sargé-lès-le-Mans, proposera deux distances sur route : 5 kilomètres et 10 kilomètres.",
      "Le programme publié prévoit un départ à 10 h pour le 5 km, puis à 10 h 45 pour le 10 km. Les deux épreuves sont annoncées avec un label FFA bronze dans le calendrier de la course.",
      "Le rendez-vous est organisé par l’UA Sargé. Les informations concernant les inscriptions, le parcours et le retrait des dossards devront être suivies auprès du club à mesure de leur publication.",
      "Avec cette date de mars, le calendrier sarthois propose un nouveau 10 km sur route après les corridas de fin d’année et les rendez-vous de janvier. ELO COURSE continuera de relayer les courses des départements 72, 53 et 49."
    ],
    sources:[
      {label:"Fiche 10 km de Sargé 2027 – distances et horaires",url:"https://www.le-sportif.com/calendrier/232510/10-km-de-sarge-2027-sarge-les-le-mans/course-a-pied-sur-route/"},
      {label:"Calendrier du 10 km de Sargé – UA Sargé",url:"https://twende.fr/courses/4fa664b6-bf6a-48d8-ace0-be177b9e55f2"}
    ]
  },
  {
    "slug": "guide-classement-elo",
    "date": "2026-12-12",
    "department": "ELO COURSE · Guide pratique",
    "title": "Classement ELO des coureurs : comprendre les points",
    "description": "Le classement ELO situe les coureurs les uns par rapport aux autres et complète la lecture des chronos.",
    "headings": [
      "Les repères à connaître",
      "Les points importants",
      "À retenir"
    ],
    "paragraphs": [
      "Un classement ELO est un indicateur de niveau relatif. Il ne se limite pas au temps réalisé sur une course et propose une autre façon de situer les performances.",
      "Les points évoluent au fil des résultats pris en compte. Une performance se lit dans son contexte : distance, discipline, historique sportif et épreuves intégrées.",
      "Sur ELO COURSE, les fiches permettent de retrouver les résultats associés lorsqu’ils sont disponibles. Le classement complète les chronos, il ne les remplace pas."
    ],
    "sources": [
      {
        "label": "Informations complémentaires – ELO COURSE",
        "url": "https://elo-course.eu/rubrique/classement"
      }
    ]
  },
  {
    "slug": "guide-comparer-chronos",
    "date": "2026-12-12",
    "department": "ELO COURSE · Guide pratique",
    "title": "Comparer deux chronos : distance, parcours et conditions comptent",
    "description": "Un temps brut ne raconte pas toute une performance : distance, dénivelé, météo et profil du parcours comptent aussi.",
    "headings": [
      "Les repères à connaître",
      "Les points importants",
      "À retenir"
    ],
    "paragraphs": [
      "Comparer deux chronos demande de vérifier que les distances sont comparables. Un 10 km, un semi-marathon et une course nature ne sollicitent pas exactement les mêmes qualités.",
      "Le dénivelé, les relances, les virages, le sol, le vent et la température influencent l’allure. Un parcours roulant et un tracé vallonné ne se comparent pas directement.",
      "Pour analyser une progression, comparez de préférence des épreuves proches en distance et en caractéristiques. Le classement ELO apporte une lecture complémentaire."
    ],
    "sources": [
      {
        "label": "Informations complémentaires – Fédération Française d’Athlétisme",
        "url": "https://www.athle.fr/"
      }
    ]
  },
  {
    "slug": "guide-premier-10-km",
    "date": "2026-12-12",
    "department": "ELO COURSE · Guide pratique",
    "title": "Préparer son premier 10 km : construire une progression régulière",
    "description": "Pour réussir un premier 10 km, mieux vaut avancer progressivement, varier les séances et arriver reposé le jour de la course.",
    "headings": [
      "Les repères à connaître",
      "Les points importants",
      "À retenir"
    ],
    "paragraphs": [
      "Un premier 10 km se prépare avec de la régularité. Commencez par des sorties faciles adaptées à votre niveau, puis augmentez progressivement la durée ou le volume.",
      "Une préparation peut associer footings tranquilles, séquences à allure maîtrisée et accélérations courtes selon l’expérience. Les jours de récupération permettent d’assimiler le travail.",
      "À l’approche de la course, réduisez progressivement la charge. Le jour J, partir à une allure contrôlée aide à éviter un départ trop rapide. En cas de douleur inhabituelle, interrompez l’effort."
    ],
    "sources": [
      {
        "label": "Informations complémentaires – Fédération Française d’Athlétisme",
        "url": "https://www.athle.fr/"
      }
    ]
  },
  {
    "slug": "guide-premier-semi-marathon",
    "date": "2026-12-12",
    "department": "ELO COURSE · Guide pratique",
    "title": "Premier semi-marathon : gérer son allure et préparer les 21,1 km",
    "description": "Le semi-marathon demande de la patience et une préparation progressive pour aborder ses 21,1 km avec méthode.",
    "headings": [
      "Les repères à connaître",
      "Les points importants",
      "À retenir"
    ],
    "paragraphs": [
      "Le semi-marathon représente une étape importante. Sa distance officielle est de 21,0975 km et demande de développer l’endurance ainsi que la capacité à maintenir un effort régulier.",
      "Les sorties longues progressives peuvent être complétées par des footings faciles et des séances à allure contrôlée. La récupération fait partie intégrante de la préparation.",
      "Le jour de l’épreuve, partir prudemment permet de garder des réserves. Repérez le parcours et les ravitaillements ; testez à l’entraînement vos habitudes d’hydratation et d’alimentation."
    ],
    "sources": [
      {
        "label": "Informations complémentaires – World Athletics",
        "url": "https://worldathletics.org/"
      }
    ]
  },
  {
    "slug": "guide-lire-resultats-course",
    "date": "2026-12-12",
    "department": "ELO COURSE · Guide pratique",
    "title": "Comment lire les résultats officiels d’une course à pied ?",
    "description": "Temps officiel, temps réel, classement général et catégorie : les résultats comportent plusieurs informations utiles.",
    "headings": [
      "Les repères à connaître",
      "Les points importants",
      "À retenir"
    ],
    "paragraphs": [
      "Le temps officiel est celui retenu par l’organisation selon le règlement et le chronométrage. Certaines épreuves affichent aussi un temps réel, calculé entre les franchissements des lignes de départ et d’arrivée.",
      "Le classement général situe un participant parmi les concurrents. Le rang par catégorie permet une comparaison dans une catégorie d’âge ou de compétition, selon les règles de l’épreuve.",
      "Avant de comparer des performances, vérifiez le nom de la course, la date, la distance, le coureur et le temps publié par l’organisateur. Le classement officiel reste la référence."
    ],
    "sources": [
      {
        "label": "Informations complémentaires – Fédération Française d’Athlétisme",
        "url": "https://www.athle.fr/"
      }
    ]
  },
  {
    "slug": "guide-signaler-erreur-resultat",
    "date": "2026-12-12",
    "department": "ELO COURSE · Informations pratiques",
    "title": "Une erreur dans un résultat de course ? Les bons réflexes pour la signaler",
    "description": "Nom mal orthographié, temps incorrect ou résultat absent : les étapes utiles pour faire vérifier une fiche.",
    "headings": [
      "Les repères à connaître",
      "Les points importants",
      "À retenir"
    ],
    "paragraphs": [
      "Une erreur peut apparaître dans un classement : faute dans un nom, temps manquant, catégorie incorrecte ou résultat associé à la mauvaise personne. Retrouvez d’abord la page officielle de l’épreuve.",
      "Pour faciliter la vérification, réunissez le nom de la course, sa date, la distance, le nom figurant au classement et le lien vers le résultat officiel. Une capture de la ligne concernée peut aussi aider.",
      "Sur ELO COURSE, les données affichées dépendent des résultats disponibles et intégrés. Une demande accompagnée d’une source officielle permet de vérifier plus facilement une anomalie."
    ],
    "sources": [
      {
        "label": "Informations complémentaires – ELO COURSE",
        "url": "https://elo-course.eu/"
      }
    ]
  },
  {
    "slug": "guide-route-course-nature",
    "date": "2026-12-12",
    "department": "Sarthe · Mayenne · Maine-et-Loire",
    "title": "Course sur route et course nature : quelles différences ?",
    "description": "Revêtement, terrain, relances et dénivelé : ces deux pratiques proposent des expériences différentes.",
    "headings": [
      "Les repères à connaître",
      "Les points importants",
      "À retenir"
    ],
    "paragraphs": [
      "La course sur route se déroule principalement sur des chaussées ou voies aménagées. Les parcours sont souvent plus réguliers, même si les virages et la météo influencent l’effort.",
      "La course nature emprunte des chemins, sentiers ou terrains variés. Le sol peut être irrégulier et le profil changeant ; le coureur adapte sa foulée et son rythme aux conditions.",
      "Pour interpréter un résultat, identifiez la discipline, la distance et le profil. ELO COURSE distingue les courses sur route et les courses nature dans son périmètre."
    ],
    "sources": [
      {
        "label": "Informations complémentaires – ELO COURSE",
        "url": "https://elo-course.eu/courses-a-venir"
      }
    ]
  },
  {
    "slug": "guide-reprise-course-coupure",
    "date": "2026-12-12",
    "department": "ELO COURSE · Guide pratique",
    "title": "Reprendre la course à pied après une coupure : repartir progressivement",
    "description": "Après plusieurs semaines sans courir, une reprise progressive aide à retrouver des sensations sans augmenter trop vite la charge.",
    "headings": [
      "Les repères à connaître",
      "Les points importants",
      "À retenir"
    ],
    "paragraphs": [
      "Après une coupure, le niveau d’avant l’arrêt ne doit pas devenir l’objectif immédiat. Reprenez par des sorties faciles et courtes pour retrouver progressivement vos repères.",
      "Il est possible d’alterner marche et course au début, puis d’augmenter peu à peu la durée si les sensations restent bonnes. Évitez d’augmenter simultanément kilomètres, vitesse et séances intenses.",
      "Une fatigue persistante ou une douleur qui s’installe doit inciter à ralentir ou à arrêter. Après une blessure ou un problème de santé, suivez les recommandations du professionnel qui vous accompagne."
    ],
    "sources": [
      {
        "label": "Informations complémentaires – Fédération Française d’Athlétisme",
        "url": "https://www.athle.fr/"
      }
    ]
  },
  {
    "slug": "guide-choisir-course-49-53-72",
    "date": "2026-12-12",
    "department": "Sarthe · Mayenne · Maine-et-Loire",
    "title": "Choisir une course près de chez soi en Sarthe, Mayenne ou Maine-et-Loire",
    "description": "Distance, date, terrain et organisation : quelques critères pour trouver une épreuve adaptée dans les trois départements suivis par ELO COURSE.",
    "headings": [
      "Les repères à connaître",
      "Les points importants",
      "À retenir"
    ],
    "paragraphs": [
      "Le calendrier local offre différentes occasions de courir. En Sarthe, en Mayenne et en Maine-et-Loire, choisissez une épreuve selon votre disponibilité, votre expérience et la distance souhaitée.",
      "Regardez si l’épreuve se déroule sur route ou en nature, si le parcours présente du dénivelé et si plusieurs formats sont proposés. Une distance plus longue demande une préparation adaptée.",
      "Les dates, horaires, parcours et inscriptions peuvent évoluer. Vérifiez les informations auprès de l’organisateur. La rubrique Courses à venir rassemble les rendez-vous annoncés dans les départements 49, 53 et 72."
    ],
    "sources": [
      {
        "label": "Informations complémentaires – ELO COURSE",
        "url": "https://elo-course.eu/courses-a-venir"
      }
    ]
  },
  {
    "slug": "guide-suivre-progression-running",
    "date": "2026-12-12",
    "department": "ELO COURSE · Guide pratique",
    "title": "Suivre sa progression : regarder au-delà du meilleur chrono",
    "description": "La progression se mesure aussi par la régularité, les sensations et l’évolution des résultats, pas seulement par un record personnel.",
    "headings": [
      "Les repères à connaître",
      "Les points importants",
      "À retenir"
    ],
    "paragraphs": [
      "Un record personnel est motivant, mais il ne résume pas toute la progression. La régularité des entraînements, la capacité à terminer une course dans de bonnes conditions et la stabilité des performances comptent également.",
      "Comparer plusieurs résultats demande de tenir compte de la distance, du terrain, de la météo et de la période de la saison. Un temps moins rapide sur un parcours difficile ne signifie pas nécessairement une baisse de niveau.",
      "Conserver les dates, distances, temps et classements permet de construire un historique utile. Les résultats intégrés sur ELO COURSE aident à suivre l’évolution du classement ELO en complément des chronos."
    ],
    "sources": [
      {
        "label": "Informations complémentaires – ELO COURSE",
        "url": "https://elo-course.eu/rubrique/classement"
      }
    ]
  }
];
const EDITORIAL_RUNNING_PHOTOS = [
  {url:"https://images.unsplash.com/photo-1667791275929-5701d83734c1?auto=format&fit=crop&w=1400&q=82",credit:"Photo d’illustration : coureurs en peloton sur route — Unsplash."},
  {url:"https://images.unsplash.com/photo-1778000291753-57f8abef4396?auto=format&fit=crop&w=1400&q=82",credit:"Photo d’illustration : participants d’une course sur route — Miguel A. Amutio / Unsplash."},
  {url:"https://images.unsplash.com/photo-1596460658047-1826d5921c56?auto=format&fit=crop&w=1400&q=82",credit:"Photo d’illustration : groupe de coureurs sur route — Capstone Events / Unsplash."},
  {url:"https://images.unsplash.com/photo-1762709753316-591427724237?auto=format&fit=crop&w=1400&q=82",credit:"Photo d’illustration : deux coureurs en action — Mathias Reding / Unsplash."}
];
function editorialPhotoIndex(item) {
  const key = String(item && (item.slug || item.title) || "elo-course");
  let hash = 0;
  for (let i=0;i<key.length;i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return hash % EDITORIAL_RUNNING_PHOTOS.length;
}
function editorialVisual(item) {
  return EDITORIAL_RUNNING_PHOTOS[editorialPhotoIndex(item)].url;
}
function editorialVisualCredit(item) {
  return EDITORIAL_RUNNING_PHOTOS[editorialPhotoIndex(item)].credit + " Cette photo illustre la course à pied et ne représente pas nécessairement l’événement cité.";
}

const EDITORIAL_NEWS_LATEST = [...EDITORIAL_NEWS]
  .sort((a,b) => String(b.date||"").localeCompare(String(a.date||"")));


function getEditorialNews(data) {
  const custom = Array.isArray(data && data.editorialNews) ? data.editorialNews : [];
  const deleted = Array.isArray(data && data.editorialNewsDeleted) ? data.editorialNewsDeleted.map(String) : [];
  const customSlugs = new Set(custom.map(item => String(item && item.slug || "")));
  return [
    ...EDITORIAL_NEWS_LATEST.filter(item => !deleted.includes(String(item.slug)) && !customSlugs.has(String(item.slug))),
    ...custom.filter(item => item && item.slug)
  ].filter(item => item.published !== false).sort((a,b) => String(b.date||"").localeCompare(String(a.date||"")));
}

async function renderHomepageNews(response, env) {
  if (!response.ok) return response;
  let originalHtml = null;
  try {
    const latest = EDITORIAL_NEWS_LATEST
      .filter(item => item && item.slug && item.title && item.published !== false)
      .slice(0, 3)
      .map(item => ({ slug: String(item.slug), title: String(item.title) }));
    if (!latest.length) return response;
    originalHtml = await response.text();
    const listItems = latest.map(item =>
      '<li><a href="/actualites/' + esc(encodeURIComponent(item.slug)) + '">' + esc(item.title) + '</a></li>'
    ).join("");
    const updated = originalHtml.replace(
      /(<ul\b[^>]*id=["']homeLatestNews["'][^>]*>)[\s\S]*?(<\/ul>)/i,
      "$1" + listItems + "$2"
    );
    if (updated === originalHtml) return new Response(originalHtml, {
      status: response.status, statusText: response.statusText, headers: response.headers
    });
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-md5");
    headers.delete("content-encoding");
    headers.delete("etag");
    return new Response(updated, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  } catch (_) {
    return originalHtml === null ? response : new Response(originalHtml, {
      status: response.status, statusText: response.statusText, headers: response.headers
    });
  }
}

const NEWS_SUBPAGE_CSS = '<style>' +
'main:has(.news-subpage){max-width:1220px;padding:18px 20px 60px}.story-hero-image{display:flex;flex-direction:column;align-items:center;margin:0 0 22px}.story-hero-image img{display:block;width:100%;height:auto;max-height:min(86vh,900px);object-fit:contain;object-position:center;border-radius:15px;background:#091729}.story-hero-image figcaption{margin-top:7px;color:#aebdcd;font-size:.78rem}.story-body h2{margin:25px 0 8px;color:#fff;font-size:1.2rem}.story-body h2:first-child{margin-top:0}.news-subpage{font-family:Inter,system-ui,sans-serif;color:#f1f5f9}.news-subpage a{color:inherit;text-decoration:none}.news-subpage .news-nav{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:13px 16px;margin-bottom:16px;border:1px solid #2b4562;border-radius:14px;background:#0d1b32}.news-subpage .news-brand{font-size:1.15rem;font-weight:900}.news-subpage .news-brand b{color:#f59e0b}.news-subpage .news-nav div{display:flex;gap:6px;flex-wrap:wrap}.news-subpage .news-nav div a{padding:7px 10px;border-radius:8px;color:#b8c7d6;font-size:.82rem;font-weight:700}.news-subpage .news-nav div a:hover,.news-subpage .news-nav .active{background:#263c5c;color:#fff}.news-subhero{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:20px;align-items:center;padding:clamp(20px,4vw,34px);margin-bottom:20px;border:1px solid #2a4260;border-radius:20px;background:radial-gradient(circle at 90% 15%,#315274 0,transparent 36%),linear-gradient(135deg,#142f52,#0d1c34);box-shadow:0 14px 34px #0003}.news-kicker{display:inline-flex;padding:5px 10px;margin-bottom:12px;border-radius:30px;background:#4b3017;color:#ffd69c;font-size:.72rem;font-weight:900;letter-spacing:.07em;text-transform:uppercase}.news-subhero h1{max-width:850px;margin:0 0 12px;font-size:clamp(1.8rem,4vw,2.7rem);line-height:1.12;color:#fff}.news-subhero p{max-width:850px;margin:0;color:#c1cfdd;font-size:1rem}.news-subhero-aside{padding:17px;border:1px solid #385575;border-radius:14px;background:#0b1a2e;color:#b9c9d9}.news-subhero-aside strong{display:block;margin-bottom:6px;color:#fbbf24;font-size:1.2rem}.news-subhero-aside span{font-size:.82rem}.news-subcontent{display:grid;grid-template-columns:minmax(0,1fr) 270px;gap:18px;align-items:start}.story-card,.story-aside,.calendar-card{border:1px solid #29415e;border-radius:16px;background:linear-gradient(160deg,#122640,#0e1e33);box-shadow:0 10px 24px #0002}.story-card{padding:clamp(18px,3vw,30px)}.story-meta{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:20px}.story-meta span{padding:6px 10px;border-radius:8px;background:#203a56;color:#c9d8e6;font-size:.76rem;font-weight:800}.story-meta span:first-child{background:#3e2d17;color:#ffd18b}.story-body{color:#d4deea;font-size:1.02rem;line-height:1.85}.story-body p{margin:0 0 18px}.story-body p:first-child{font-size:1.08rem;color:#fff}.story-sources{margin-top:26px;padding:18px;border:1px solid #2a4562;border-radius:13px;background:#0b1a2e}.story-sources h2,.story-aside h2{margin:0 0 12px;font-size:1.05rem;color:#fff}.story-sources ul{margin:0;padding-left:20px}.story-sources li{margin:8px 0;color:#b9c9d9}.story-sources a,.story-aside a{color:#f8cc82;text-decoration:underline;text-underline-offset:3px}.story-sources li{position:relative}.story-sources .source-preview-link{position:relative;display:inline-flex;align-items:center;gap:6px}.story-sources .source-preview-link:after{content:"↗";font-size:.78em;opacity:.8}.source-hover-card{display:none;position:absolute;z-index:30;left:0;top:calc(100% + 9px);width:min(340px,78vw);padding:14px 15px;border:1px solid #54718f;border-radius:12px;background:#10243d;box-shadow:0 12px 32px #0009;color:#e8f0f8;text-decoration:none;white-space:normal}.source-hover-card strong,.source-hover-card span,.source-hover-card small{display:block}.source-hover-card strong{margin-bottom:7px;color:#f8cc82;font-size:.82rem}.source-hover-card span{color:#e2ebf5;font-size:.82rem;line-height:1.45}.source-hover-card small{margin-top:8px;color:#a9bbce;font-size:.72rem;line-height:1.35}.source-preview-link:hover .source-hover-card,.source-preview-link:focus-visible .source-hover-card{display:block}.story-aside{padding:18px}.story-aside p{color:#b8c7d6;font-size:.88rem}.story-aside a{display:block;padding:10px 0;border-top:1px solid #29415e;text-decoration:none;font-weight:750}.story-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:22px}.story-button,.calendar-cta{display:inline-flex;justify-content:center;align-items:center;padding:11px 15px;border-radius:9px;background:#f59e0b;color:#211307!important;font-size:.84rem;font-weight:900;text-decoration:none!important}.story-button.secondary{border:1px solid #385575;background:#1a3450;color:#e4edf7!important}.news-backline{display:flex;gap:10px;flex-wrap:wrap;margin-top:18px}.news-backline a{padding:9px 12px;border:1px solid #385575;border-radius:9px;background:#142b45;color:#dce7f2;font-size:.82rem;font-weight:800}.calendar-summary{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:0 0 16px;padding:15px 18px;border:1px solid #29415e;border-radius:13px;background:#10213a;color:#b9c9d9}.calendar-summary strong{color:#fbbf24;font-size:1.25rem}.calendar-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.calendar-card{overflow:hidden;display:flex;flex-direction:column}.calendar-card-main{display:flex;gap:14px;padding:17px;flex:1}.calendar-datebox{flex:0 0 62px;height:70px;display:flex;flex-direction:column;justify-content:center;align-items:center;border:1px solid #75501f;border-radius:12px;background:linear-gradient(145deg,#543614,#2b251d)}.calendar-datebox b{font-size:1.7rem;line-height:1;color:#fff}.calendar-datebox small{margin-top:5px;color:#fbbf24;font-weight:900;text-transform:uppercase}.calendar-details{min-width:0;flex:1}.calendar-details h2{margin:0 0 7px;font-size:1.05rem;line-height:1.3;color:#fff}.calendar-details p{margin:5px 0;color:#b8c7d6;font-size:.82rem}.calendar-tags{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.calendar-tags span{padding:4px 7px;border-radius:7px;background:#203a56;color:#c8d7e5;font-size:.7rem;font-weight:800}.calendar-poster{display:block;width:100%;max-height:250px;object-fit:contain;background:#091729}.calendar-card-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 16px;border-top:1px solid #29415e;background:#0b1a2e}.calendar-card-footer small{color:#9eafc2;font-size:.72rem}.calendar-empty{padding:28px;border:1px dashed #385575;border-radius:14px;background:#10213a;color:#c2d0de;text-align:center}.news-subfooter{margin-top:20px;padding:16px;border:1px solid #29415e;border-radius:13px;background:#0d1b2e;color:#aebfd1;font-size:.82rem}.news-subfooter a{color:#f8cc82;text-decoration:underline}@media(max-width:850px){.news-subhero{grid-template-columns:1fr}.news-subcontent{grid-template-columns:1fr}.story-aside{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.calendar-grid{grid-template-columns:1fr}}@media(max-width:640px){main:has(.news-subpage){padding:12px 10px 44px}.news-subpage .news-nav{align-items:flex-start;flex-direction:column}.news-subpage .news-nav div{width:100%}.news-subpage .news-nav div a{font-size:.73rem;padding:6px 7px}.news-subhero{padding:19px}.news-subhero h1{font-size:1.8rem}.news-subcontent{gap:12px}.story-aside{display:block}.calendar-card-main{padding:13px;gap:10px}.calendar-datebox{flex-basis:54px;height:64px}.calendar-datebox b{font-size:1.45rem}.calendar-card-footer{align-items:flex-start;flex-direction:column}.calendar-cta{width:100%;box-sizing:border-box}}' +
'</style>';

function newsSubpageShell({eyebrow,title,subtitle,meta,content,asideTitle="Explorer ELO COURSE",asideText="Retrouvez les actualités, les résultats et les prochaines courses dans les trois départements suivis par ELO COURSE."}) {
  return '<div class="news-subpage">' +
    '<nav class="news-nav" aria-label="Navigation ELO COURSE"><a class="news-brand" href="/">ELO <b>COURSE</b></a><div><a href="/" class="news-home-back">← Retour à l’accueil</a><a href="/">Accueil</a><a href="/rubrique/classement">Classement ELO</a><a href="/courses-a-venir">Courses à venir</a><a class="active" href="/actualites">Actualités</a><a href="/boutique">Boutique</a><a id="news-admin-entry" href="/?newsadmin=1" hidden>Administration</a></div></nav>' +
    '<header class="news-subhero"><div><span class="news-kicker">'+esc(eyebrow||"ELO COURSE")+'</span><h1>'+esc(title)+'</h1><p>'+esc(subtitle||"")+'</p></div><div class="news-subhero-aside"><strong>'+esc(meta||"49 · 53 · 72")+'</strong><span>Les courses et les performances de la Sarthe, de la Mayenne et du Maine-et-Loire.</span></div></header>' +
    '<div class="news-subcontent"><main>'+content+'</main><aside class="story-aside"><h2>'+esc(asideTitle)+'</h2><p>'+esc(asideText)+'</p><a href="/actualites">← Toutes les actualités</a><a href="/courses-a-venir">Voir le calendrier complet →</a><a href="/rubrique/classement">Consulter les classements ELO →</a></aside></div>' +
    '<div class="news-subfooter">ELO COURSE · Courses sur route, courses nature et trails en Sarthe (72), Mayenne (53) et Maine-et-Loire (49).</div></div>';
}

function editorialNewsPath(item) {
  return "/actualites/" + item.slug;
}
function editorialNewsArticle(item) {
  const sources = (Array.isArray(item.sources) ? item.sources : [])
    .filter(s => s && s.url && s.label)
    .map(s => "<li><a class=\"source-preview-link\" href=\"" + esc(s.url) + "\" target=\"_blank\" rel=\"noopener noreferrer\"><span>" + esc(s.label) + "</span><span class=\"source-hover-card\" role=\"tooltip\"><strong>Source et informations complémentaires</strong><span>" + esc(item.description || "Consulter cette source externe pour les informations complémentaires.") + "</span><small>La page complète s’ouvre uniquement si vous cliquez sur le lien.</small></span></a></li>").join("");
  const itemParagraphs = Array.isArray(item.paragraphs) ? item.paragraphs : [];

  if (item.slug === "sable-jeremy-brevard-defi-250-tours-decembre-2026") {
    const sections = itemParagraphs.map((p,index) => {
      const heading = index === 0 ? "<h2>Un défi de 100 km sur la piste</h2>" :
        index === 1 ? "<h2>46 montées de la côte de la Grange pour ses 46 ans</h2>" :
        index === 3 ? "<h2>Un défi à partager avec les habitants</h2>" :
        index === 4 ? "<h2>Un coureur habitué aux longues distances</h2>" :
        index === 5 ? "<h2>Un rendez-vous sportif à Sablé-sur-Sarthe</h2>" : "";
      return heading + "<p>" + esc(p) + "</p>";
    }).join("");
    const content = '<article class="story-card jeremy-story"><div class="story-meta"><span>Portrait · Défi d’endurance</span><span>Sarthe (72)</span><span>' + esc(dateFR(item.date)) + '</span></div>' +
      (item.image ? '<figure class="story-hero-image"><img src="' + esc(item.image) + '" alt="' + esc(item.imageAlt || item.title) + '" loading="eager"></figure>' : "") +
      '<div class="jeremy-feature" role="img" aria-label="Illustration du défi de 250 tours de stade, soit 100 kilomètres"><div class="jeremy-feature-kicker">LE DÉFI DE PITCH RUN RUN</div><div class="jeremy-feature-number">250</div><div class="jeremy-feature-label">TOURS DE STADE</div><div class="jeremy-feature-distance">100 KM · SABLÉ-SUR-SARTHE</div><div class="jeremy-feature-date">DIMANCHE 13 DÉCEMBRE 2026</div></div>' +
      '<p class="jeremy-lead">250 tours, 100 kilomètres et une journée placée sous le signe de l’endurance et du partage : Jérémy Brévard prépare un nouveau défi à Sablé-sur-Sarthe.</p>' +
      '<div class="jeremy-stats"><div><strong>250</strong><span>tours de piste</span></div><div><strong>100 km</strong><span>distance annoncée</span></div><div><strong>13 déc.</strong><span>rendez-vous 2026</span></div></div>' +
      '<div class="story-body jeremy-body">' + sections + '</div>' +
      '<div class="jeremy-invite"><strong>Envie de l’encourager ?</strong><p>Les habitants de Sablé et des environs sont invités à venir partager quelques tours avec Jérémy, chacun à son rythme.</p></div>' +
      '<div class="jeremy-practical"><strong>Informations pratiques</strong><div><span>Date annoncée</span><b>Dimanche 13 décembre 2026</b></div><div><span>Adresse</span><b>Stade Rémy-Lambert, Sablé-sur-Sarthe (Sarthe)</b></div><div><span>Départ</span><b>5 h du matin</b></div><div><span>Défi</span><b>250 tours · 100 km</b></div><p>Le rendez-vous est annoncé au stade Rémy-Lambert à Sablé-sur-Sarthe. Pensez à vérifier les dernières consignes publiées par Jérémy avant de vous déplacer.</p></div>' +
      '<section class="story-sources"><h2>Pour aller plus loin</h2><ul>' + sources + '</ul></section>' +
      '<div class="story-actions"><a class="story-button" href="/actualites">Toutes les actualités</a><a class="story-button secondary" href="/courses-a-venir">Courses à venir</a></div></article>';
    return newsSubpageShell({eyebrow:"Portrait · Running en Sarthe",title:item.title,subtitle:item.description,meta:"Sablé-sur-Sarthe · Sarthe (72)",content,asideTitle:"Le défi en bref",asideText:"Jérémy Brévard, alias Pitch Run Run, annonce 250 tours de stade, soit 100 km, le dimanche 13 décembre 2026 à Sablé-sur-Sarthe."});
  }
  const storyImage = item.image || editorialVisual(item);
  const storyAlt = item.imageAlt || (item.image ? item.title : "Photographie d’illustration : groupe de coureurs sur une course sur route");
  const storyCredit = item.imageCredit || editorialVisualCredit(item);
  const imageFigure = '<figure class="story-hero-image"><img src="' + esc(storyImage) + '" alt="' + esc(storyAlt) + '" loading="eager"><figcaption>' + esc(storyCredit) + '</figcaption></figure>';
  const paragraphs = itemParagraphs.map((p,index) => (item.headings && item.headings[index] ? "<h2>" + esc(item.headings[index]) + "</h2>" : (index === 1 ? "<h2>Les faits marquants</h2>" : index === 2 ? "<h2>Le contexte et la suite</h2>" : "")) + "<p>" + esc(p) + "</p>").join("");
  const resultLinks = Array.isArray(item.resultLinks) && item.resultLinks.length
    ? '<section class="story-sources"><h2>Consulter les résultats ELO COURSE</h2><ul>' + item.resultLinks.filter(link => link && link.path && link.label).map(link => '<li><a href="' + esc(link.path) + '">' + esc(link.label) + '</a></li>').join("") + '</ul></section>'
    : item.slug === "sarthe-corrida-saint-saturnin-decembre-2026"
      ? '<section class="story-sources"><h2>Consulter les classements</h2><ul><li><a href="/course/corrida-nature--mxlvpq27snu5">Résultats du 5 km · 199 résultats publiés</a></li><li><a href="/course/corrida-nature--mxlvhcz7on2t">Résultats du 10 km · 394 résultats publiés</a></li></ul></section>'
      : item.slug === "mayenne-nuille-sur-vicoin-resultats-2026"
        ? '<section class="story-sources"><h2>Consulter le classement</h2><ul><li><a href="/course/nuille-sur-vicoin--mxlzqr7qnmn4">Résultats · 8,9 km · 960 résultats publiés</a></li></ul></section>'
        : "";
  const content = '<article class="story-card"><div class="story-meta"><span>Résultats de course</span><span>' + esc(item.department) + '</span><span>' + esc(dateFR(item.date)) + '</span></div>' +
    imageFigure + '<div class="story-body">' + paragraphs + '</div>' + resultLinks + '<section class="story-sources"><h2>Sources et informations complémentaires</h2><ul>' + sources + '</ul></section>' +
    '<div class="story-actions"><a class="story-button" href="/actualites">Toutes les actualités</a><a class="story-button secondary" href="/rubrique/classement">Classement ELO</a></div></article>';
  return newsSubpageShell({eyebrow:"Actualité locale · Compte rendu",title:item.title,subtitle:item.description,meta:item.department+" · "+dateFR(item.date),content});
}

function getNewsWeeks(data) {
  const today = new Intl.DateTimeFormat("fr-CA",{timeZone:"Europe/Paris"}).format(new Date());
  const grouped = new Map();
  for (const race of (data.races || [])) {
    const raceDate = String(race?.date || "").slice(0,10);
    if (!race || race.id == null || !/^\d{4}-\d{2}-\d{2}$/.test(raceDate) || raceDate > today) continue;
    const results = (race.results || []).filter(item => item && !item.pending);
    if (!results.length) continue;
    const monday = new Date(raceDate + "T12:00:00Z");
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const weekStart = monday.toISOString().slice(0,10);
    if (!grouped.has(weekStart)) grouped.set(weekStart,{start:weekStart,races:[],totalResults:0});    const group = grouped.get(weekStart);
    group.races.push({race,count:results.length});
    group.totalResults += results.length;
  }
  return Array.from(grouped.values())
    .filter(group => group.races.length >= 2 || group.totalResults >= 300)
    .map(group => {
      group.races.sort((a,b) => String(b.race.date || "").localeCompare(String(a.race.date || "")));
      return group;
    })
    .sort((a,b) => b.start.localeCompare(a.start));
}

function getRunnerResultNews(data, consentedIds) {
  const runners = new Map(consentedRunners(data, consentedIds).map(r => [String(r.id), r]));
  const entries = [];
  for (const race of (data.races || [])) {
    if (!race || race.id == null) continue;
    for (const result of (race.results || [])) {
      if (!result || result.pending || result.id == null) continue;
      const runner = runners.get(String(result.id));
      if (runner) entries.push({runner,race,result,path:runnerResultNewsPath(runner,race)});
    }
  }
  entries.sort((a,b) => String(b.race.date || "").localeCompare(String(a.race.date || "")));
  return entries.slice(0,1000);
}
function runnerResultArticleSchema(entry) {
  const {runner,race,result,path} = entry;
  const eventDate = String(race.date || "").slice(0,10);
  const place = result.rk ? Number(result.rk) + "e" : "place non renseignée";
  const time = fmtTime(result.time);
  const title = runner.name + " : " + place + " à " + (race.name || "la course");
  const description = runner.name + " termine " + place + " à " + (race.name || "la course") + (time ? " en " + time : "") + ". Résultat publié sur ELO COURSE.";
  const schema = {
    "@context":"https://schema.org",
    "@type":"Article",
    "headline":title,
    "description":description,
    "mainEntityOfPage":{"@type":"WebPage","@id":SITE+path},
    "author":{"@type":"Organization","name":"ELO COURSE"},
    "publisher":{"@type":"Organization","name":"ELO COURSE","url":SITE+"/"},
    "articleSection":"Résultats de course",
    "inLanguage":"fr-FR",
    ...(race.name ? {"about":{"@type":"SportsEvent","name":race.name,...(/^\d{4}-\d{2}-\d{2}$/.test(eventDate)?{"startDate":eventDate}:{})}} : {})
  };
  return '<script type="application/ld+json">' + JSON.stringify(schema).replace(/</g,"\\u003c") + '</script>';
}

function runnerResultNewsArticle(entry) {
  const {runner,race,result,path} = entry;
  const place = result.rk ? Number(result.rk) + "e" : "place non renseignée";
  const time = fmtTime(result.time) || "chrono non renseigné";
  const title = runner.name + " : " + place + " à " + (race.name || "la course");
  const description = runner.name + " termine " + place + " à " + (race.name || "la course") + (fmtTime(result.time) ? " en " + time : "") + ". Résultat publié sur ELO COURSE.";
  const shareText = title + " · " + dateFR(race.date) + " · " + time + " · " + SITE + path;
  const shareUrl = "https://wa.me/?text=" + encodeURIComponent(shareText);
  const placeName = race.location || race.department || race.departement || "Sarthe, Mayenne et Maine-et-Loire";
  const club = runner.club ? '<p><strong>Club :</strong> ' + esc(runner.club) + '</p>' : "";
  const category = runner.cat ? '<p><strong>Catégorie :</strong> ' + esc(runner.cat) + '</p>' : "";
  const content = '<article class="story-card"><div class="story-meta"><span>Performance coureur</span><span>' + esc(dateFR(race.date)) + '</span><span>' + esc(placeName) + '</span></div>' +
    '<div class="story-body"><p><strong>' + esc(runner.name) + '</strong> a participé à <strong>' + esc(race.name || "cette course") + '</strong>.</p></div>' +
    '<div class="hero-stats"><div><b>' + esc(place) + '</b><small>Classement</small></div><div><b>' + esc(time) + '</b><small>Chrono</small></div><div><b>' + esc(race.dist || "Distance non précisée") + '</b><small>Distance</small></div></div>' +
    club + category + '<p class="story-body">Cette performance est issue des résultats intégrés à ELO COURSE. Retrouvez les autres résultats de ' + esc(runner.name) + ' sur son <a href="' + esc(SITE + profilePath(runner)) + '">profil coureur</a>.</p>' +
    '<div class="story-actions"><a class="story-button" href="' + esc(shareUrl) + '" target="_blank" rel="noopener noreferrer">Partager sur WhatsApp</a><a class="story-button secondary" href="' + esc(SITE + racePath(race)) + '">Classement complet</a></div></article>';
  return {title,description,body:newsSubpageShell({eyebrow:"Résultat individuel",title,subtitle:description,meta:dateFR(race.date)+" · "+placeName,content})};
}

function newsWeekPath(group) {
  return "/actualites/semaine-" + group.start;
}
function newsWeekRange(group) {
  const end = new Date(group.start + "T12:00:00Z");
  end.setUTCDate(end.getUTCDate() + 6);
  return dateFR(group.start) + " au " + dateFR(end.toISOString().slice(0,10));
}
function newsWeekDescription(group) {
  return "Bilan ELO COURSE de la semaine du " + newsWeekRange(group) + " : " +
    group.races.length + " épreuve" + (group.races.length > 1 ? "s" : "") + " et " + group.totalResults.toLocaleString("fr-FR") +
    " résultat" + (group.totalResults > 1 ? "s" : "") + " enregistré" + (group.totalResults > 1 ? "s" : "") + " en Sarthe, Mayenne et Maine-et-Loire.";
}
function newsWeekArticle(group) {
  const rows = group.races.map(({race,count}) => {
    const place = race.department || race.location || "Pays de la Loire";
    return '<li><a href="' + esc(SITE + racePath(race)) + '"><strong>' + esc(race.name || "Course à pied") + '</strong></a><span> · ' +
      esc(dateFR(race.date)) + ' · ' + esc(race.dist || "Distance non précisée") + ' · ' +
      count.toLocaleString("fr-FR") + " résultat" + (count > 1 ? "s" : "") + " · " + esc(place) + '</span></li>';
  }).join("");
  const departments = Array.from(new Set(group.races.map(x => x.race.department).filter(Boolean)));
  const departmentText = departments.length ? departments.join(", ") : "Pays de la Loire";
  const intro = "Cette synthèse est générée automatiquement à partir des résultats validés intégrés dans ELO COURSE. Elle recense " +
    group.races.length + " épreuve" + (group.races.length > 1 ? "s" : "") + " et " +
    group.totalResults.toLocaleString("fr-FR") + " résultat" + (group.totalResults > 1 ? "s" : "") + " publiés, sur le périmètre " + departmentText + ".";
  const content = '<article class="story-card"><div class="story-meta"><span>Bilan hebdomadaire</span><span>' + esc(newsWeekRange(group)) + '</span><span>' + esc(departmentText) + '</span></div>' +
    '<div class="hero-stats"><div><b>' + group.races.length + '</b><small>Épreuves</small></div><div><b>' + group.totalResults.toLocaleString("fr-FR") + '</b><small>Résultats validés</small></div><div><b>3</b><small>Départements suivis</small></div></div>' +
    '<p class="story-body">' + esc(intro) + '</p><section class="story-sources"><h2>Les épreuves de la semaine</h2><ol class="list">' + rows + '</ol></section>' +
    '<p class="story-body">Les résultats détaillés sont consultables sur chaque fiche de course. Les identités des coureurs ne sont affichées que lorsque leur publication est autorisée.</p>' +
    '<div class="story-actions"><a class="story-button" href="/rubrique/classement">Consulter le classement ELO</a><a class="story-button secondary" href="/courses-a-venir">Prochaines courses</a></div></article>';
  return newsSubpageShell({eyebrow:"Résultats & ELO · Synthèse",title:"Bilan des courses du " + newsWeekRange(group),subtitle:intro,meta:group.totalResults.toLocaleString("fr-FR")+" résultats · "+group.races.length+" épreuves",content});
}

const SEO_RANK_SCOPES = [
  {key:"general",label:"Général · Route et courses nature",discipline:"all",department:"all"},
  {key:"route",label:"Général · Route",discipline:"route",department:"all"},
  {key:"nature",label:"Général · Courses nature",discipline:"nature",department:"all"},
  {key:"route-sarthe",label:"Route · Sarthe (72)",discipline:"route",department:"Sarthe"},
  {key:"route-mayenne",label:"Route · Mayenne (53)",discipline:"route",department:"Mayenne"},
  {key:"route-maine-et-loire",label:"Route · Maine-et-Loire (49)",discipline:"route",department:"Maine-et-Loire"},
  {key:"nature-sarthe",label:"Courses nature · Sarthe (72)",discipline:"nature",department:"Sarthe"},
  {key:"nature-mayenne",label:"Courses nature · Mayenne (53)",discipline:"nature",department:"Mayenne"},
  {key:"nature-maine-et-loire",label:"Courses nature · Maine-et-Loire (49)",discipline:"nature",department:"Maine-et-Loire"}
];
async function getSeoRankCache() {
  const response = await fetch(SUPABASE_URL + "/rest/v1/rpc/elo_seo_get_rank_cache", {
    method:"POST",
    headers:{apikey:SUPABASE_KEY,Authorization:"Bearer "+SUPABASE_KEY,"content-type":"application/json"},
    body:"{}"
  });
  if (!response.ok) throw new Error("Cache ELO Supabase HTTP " + response.status);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("Format du cache ELO invalide");
  return rows;
}
function seoRankingPage(cacheRows,key) {
  const scope=SEO_RANK_SCOPES.find(x=>x.key===key);
  if(!scope)return null;
  const allRows=Array.isArray(cacheRows)?cacheRows:[];
  const rows=allRows.filter(item=>item.scope_key===key&&item.rank!=null&&item.runner_id&&item.runner_name);
  const current=allRows.length>0&&allRows[0].is_current===true;
  const generated=allRows.length>0?dateFR(allRows[0].generated_at):"";
  const title="Classement ELO "+scope.label+" | ELO COURSE";
  const description="Top 50 ELO COURSE : "+scope.label+" en Sarthe, Mayenne et Maine-et-Loire. Classement calculé à partir des résultats validés des courses enregistrées.";
  const tableRows=rows.map(item=>{
    const allowed=!!(item.runner_id&&item.runner_name);
    const name=allowed?'<a href="'+esc(SITE+profilePath({name:item.runner_name,id:item.runner_id}))+'">'+esc(item.runner_name)+'</a>':'<span class="rank-private">Identité protégée</span>';
    return '<tr><td class="rank-place">'+Number(item.rank)+'</td><td>'+name+'</td><td class="rank-score">'+Number(item.elo).toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+'</td><td>'+Number(item.race_count||0)+'</td></tr>';
  }).join("");
  const freshness=current
    ? '<p class="rank-fresh">Classement actualisé le '+esc(generated)+'.</p>'
    : '<p class="rank-stale">Ce classement affiche la dernière version calculée. Une actualisation est en attente après la mise à jour des résultats.</p>';
  const links=SEO_RANK_SCOPES.map(s=>'<li><a href="/classement-elo/'+s.key+'"'+(s.key===key?' aria-current="page"':'')+'>'+esc(s.label)+'</a></li>').join("");
  const body='<nav class="rank-crumb"><a href="/">Accueil</a> › <a href="/rubrique/classement">Classement ELO</a> › '+esc(scope.label)+'</nav><h1>Classement ELO – '+esc(scope.label)+'</h1><p class="rank-lead">Ce classement présente les 50 meilleurs scores ELO calculés à partir des résultats validés enregistrés dans ELO COURSE. Le périmètre couvre uniquement la Sarthe (72), la Mayenne (53) et le Maine-et-Loire (49), pour les courses sur route et les courses nature.</p><p class="rank-explain">Le score évolue au fil des confrontations entre les participants d’une même épreuve. Les résultats sont traités chronologiquement et le calcul reprend la formule ELO utilisée par l’application ELO COURSE.</p>'+freshness+'<div class="rank-summary"><strong>'+rows.length+'</strong><span>coureurs classés dans ce Top 50</span></div><div class="rank-table-wrap"><table class="rank-table"><thead><tr><th>Rang</th><th>Coureur</th><th>Score ELO</th><th>Courses</th></tr></thead><tbody>'+(tableRows||'<tr><td colspan="4">Aucun coureur classé pour cette sélection.</td></tr>')+'</tbody></table></div><p class="rank-privacy">Les noms sont affichés uniquement lorsque le coureur a autorisé leur publication. Les autres identités restent masquées ; aucun identifiant de coureur n’est rendu public.</p><section class="rank-other"><h2>Les neuf classements ELO</h2><ul>'+links+'</ul></section><p><a class="cta" href="/?view=rank">Ouvrir le classement interactif ELO COURSE</a></p>';
  const schema={'@context':'https://schema.org','@type':'CollectionPage','name':title,'description':description,'url':SITE+'/classement-elo/'+key};
  return new Response(layout({title,description,canonical:SITE+'/classement-elo/'+key,robots:rows.length?"index,follow":"noindex,follow",body:body+'<script type="application/ld+json">'+JSON.stringify(schema).replace(/</g,"\\u003c")+'</script>',extraHead:'<style>.rank-crumb{margin:0 0 18px;color:#aebfd1;font-size:.88rem}.rank-crumb a{color:#f4c879;text-decoration:none}.rank-lead,.rank-explain{max-width:780px;color:#d4e0e9;line-height:1.75}.rank-fresh,.rank-stale{font-size:.86rem;color:#b8c7d6}.rank-stale{color:#f4c879}.rank-summary{display:flex;align-items:center;gap:12px;margin:22px 0;padding:16px;border:1px solid #385575;border-radius:12px;background:#172b3d}.rank-summary strong{font-size:2rem;color:#f4c879}.rank-summary span{color:#d4e0e9}.rank-table-wrap{overflow-x:auto;border:1px solid #385575;border-radius:12px}.rank-table{width:100%;border-collapse:collapse;min-width:520px}.rank-table th,.rank-table td{padding:11px 13px;border-bottom:1px solid #294155;text-align:left}.rank-table th{background:#1b344a;color:#f4c879;font-size:.84rem}.rank-table tr:nth-child(even){background:#122638}.rank-place{font-weight:900;color:#f4c879;width:65px}.rank-score{font-variant-numeric:tabular-nums;font-weight:800}.rank-table a{color:#f4c879;font-weight:750;text-decoration:none}.rank-private{color:#b8c7d6;font-style:italic}.rank-privacy{margin:13px 0;color:#aebfd1;font-size:.84rem;line-height:1.6}.rank-other{margin-top:28px;padding:18px;border:1px solid #294155;border-radius:14px;background:#172b3d}.rank-other h2{margin-top:0}.rank-other ul{columns:2;column-gap:28px;padding-left:20px}.rank-other li{break-inside:avoid;margin:7px 0}.rank-other a{color:#f4c879}@media(max-width:560px){.rank-other ul{columns:1}.rank-table th,.rank-table td{padding:9px 10px}}</style>'}),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}});
}

async function sitemap(data, consentedIds, sections) {
  const runners = consentedRunners(data, consentedIds);
  const upcoming = await getUpcomingCourses();
  const today = new Intl.DateTimeFormat("fr-CA",{timeZone:"Europe/Paris"}).format(new Date());
  const races = (data.races || []).filter(r => r && r.id != null && (
    (r.results || []).some(x => x && !x.pending) ||
    (r.date && String(r.date).slice(0,10) >= today)
  ));
  const editorialNews = getEditorialNews(data);
  const newsWeeks = getNewsWeeks(data);
  const runnerNews = getRunnerResultNews(data, consentedIds);
  const fixed = ["/","/actualites","/courses-a-venir","/boutique","/training","/carnet-seances.html","/rubrique/classement","/rubrique/courses","/rubrique/reglement-du-site","/rubrique/mode-ghost","/ghost-mode.html","/ghost-duel.html","/ghost-toi-vs-toi.html","/ghost-course-virtuelle.html","/ghost-calculateur-allure.html","/ghost-parcours-records.html"];
  const urls = [];
  const included = new Set();
  const addPath = path => {
    if (!path || included.has(path)) return;
    included.add(path);
    urls.push(`<url><loc>${esc(SITE+path)}</loc></url>`);
  };
  for (const p of [...fixed,...sections.map(section=>section.path)]) addPath(p);
  try {
    const rankRows=await getSeoRankCache();
    if(rankRows.length&&rankRows[0].is_current===true) {
      for(const scope of SEO_RANK_SCOPES) {
        if(rankRows.some(row=>row.scope_key===scope.key&&row.rank!=null&&row.runner_id&&row.runner_name)) addPath("/classement-elo/"+scope.key);
      }
    }
  } catch (_) { /* Ne pas publier des URL de classement indisponibles dans le sitemap. */ }
  for (const group of newsWeeks) addPath(newsWeekPath(group));
  for (const item of runnerNews) addPath(item.path);
  for (const item of editorialNews) addPath(editorialNewsPath(item));
  for (const c of upcoming) addPath(upcomingPath(c));
  for (const r of runners) addPath(profilePath(r));
  for (const r of races) addPath(racePath(r));
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`;
}
async function routeSEO(request, env) {
  const url = new URL(request.url), path = decodeURI(url.pathname);
  if (path.startsWith("/classement-elo/")) {
    const key=path.slice("/classement-elo/".length).replace(/\/$/,"");
    if(!SEO_RANK_SCOPES.some(scope=>scope.key===key))return new Response("Classement introuvable.",{status:404,headers:{"content-type":"text/plain; charset=utf-8","x-robots-tag":"noindex"}});
    try {
      const cacheRows=await getSeoRankCache();
      if(!cacheRows.length) throw new Error("Le cache ELO n’a pas encore été initialisé.");
      return seoRankingPage(cacheRows,key);
    } catch(error) {
      return new Response(layout({title:"Classement ELO momentanément indisponible | ELO COURSE",description:"Les classements ELO COURSE seront de nouveau disponibles dans quelques instants.",canonical:SITE+path,robots:"noindex,follow",body:"<h1>Classement momentanément indisponible</h1><p>Les données du classement ne sont pas accessibles pour le moment. Réessayez dans quelques instants.</p><p><a href=\"/rubrique/classement\">Retour aux classements ELO</a></p>"}),{status:503,headers:{"content-type":"text/html; charset=utf-8","retry-after":"60","cache-control":"no-store"}});
    }
  }
  if (path === "/api/home-latest-races" && request.method === "GET") {
    try {
      const data = await getData(env);
      const latest = (data.races || [])
        .filter(race => race && race.date)
        .map(race => {
          const batches = Array.isArray(race.importBatches) ? race.importBatches : [];
          const importedAt = batches.reduce((latestAt, batch) => {
            const at = String(batch && batch.createdAt || "");
            return at > latestAt ? at : latestAt;
          }, "");
          return {
            id: String(race.id),
            name: String(race.name || race.event || "Course"),
            dist: String(race.dist || ""),
            date: String(race.date),
            importedAt,
            resultsCount: Array.isArray(race.results) ? race.results.length : 0,
            sortAt: importedAt || String(race.date) + "T00:00:00"
          };
        })
        .sort((a, b) => b.sortAt.localeCompare(a.sortAt))
        .slice(0, 3)
        .map(({sortAt, ...race}) => race);
      return new Response(JSON.stringify(latest), {
        headers: {"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=60"}
      });
    } catch (_) {
      return new Response(JSON.stringify({error:"Dernières courses indisponibles"}), {
        status:503,
        headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}
      });
    }
  }
  if (path === "/api/editorial-news" && request.method === "GET") {
    try { const data = await getData(env); return new Response(JSON.stringify(getEditorialNews(data)),{headers:{"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=60","access-control-allow-origin":SITE}}); }
    catch (_) { return new Response(JSON.stringify({error:"Actualités indisponibles"}),{status:503,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}}); }
  }
  // Les URL propres /boutique et /training sont résolues par ASSETS.fetch(request).
  // Ne pas demander directement les fichiers .html : html_handling les redirige
  // vers leur URL propre, ce qui créerait une boucle avec le Worker.
  // Ancienne rubrique retirée du site : conserver les données Supabase et rediriger les anciens liens.
  if (path === "/rubrique/chronometreurs" || path === "/rubrique/chronometreur") {
    return new Response(null,{status:301,headers:{"location":SITE+"/rubrique/courses","cache-control":"public, max-age=86400"}});
  }
  // /rubrique sans identifiant ne correspond à aucune rubrique : retour à l’accueil.
  if (path === "/rubrique" || path === "/rubrique/") {
    return new Response(null,{status:301,headers:{"location":SITE+"/","cache-control":"public, max-age=3600"}});
  }
  if (path === "/robots.txt") {
    const robots = [
      "User-agent: *",
      "Allow: /",
      "Disallow: /admin",
      "Disallow: /compte",
      "",
      "User-agent: OAI-SearchBot",
      "Allow: /",
      "Disallow: /admin",
      "Disallow: /compte",
      "",
      "User-agent: PerplexityBot",
      "Allow: /",
      "Disallow: /admin",
      "Disallow: /compte",
      "",
      "User-agent: ClaudeBot",
      "Allow: /",
      "Disallow: /admin",
      "Disallow: /compte",
      "",
      "User-agent: Claude-SearchBot",
      "Allow: /",
      "Disallow: /admin",
      "Disallow: /compte",
      "",
      "User-agent: Claude-User",
      "Allow: /",
      "Disallow: /admin",
      "Disallow: /compte",
      "",
      "User-agent: ChatGPT-User",
      "Allow: /",
      "Disallow: /admin",
      "Disallow: /compte",
      "",
      "User-agent: Perplexity-User",
      "Allow: /",
      "Disallow: /admin",
      "Disallow: /compte",
      "",
      "Sitemap: https://elo-course.eu/sitemap.xml"
    ].join("\n") + "\n";
    return new Response(robots, {
      status: 200,
      headers: {        "content-type": "text/plain; charset=utf-8",
        "cache-control": "public, max-age=3600"
      }
    });
  }
  if (path === "/sitemap.xml") {
    try {
      const data=await getData(env);
      const consentedIds=await getConsentIds();
      const sections=await getSections(env);
      return new Response(await sitemap(data,consentedIds,sections),{headers:{"content-type":"application/xml; charset=utf-8","cache-control":"public, max-age=300"}});
    } catch(e) {
      // En cas d'indisponibilité temporaire de Supabase, ne pas renvoyer une erreur 503 à Google.
      // On sert le sitemap statique de secours depuis les assets, puis un sitemap minimal si nécessaire.
      try {
        const fallback=await env.ASSETS.fetch(new Request(new URL("/sitemap.xml",url)));
        if(fallback.ok) return new Response(fallback.body,{status:200,headers:{"content-type":"application/xml; charset=utf-8","cache-control":"public, max-age=300"}});
      } catch(_) {}
      const minimal='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+SITE+'/</loc></url></urlset>';
      return new Response(minimal,{status:200,headers:{"content-type":"application/xml; charset=utf-8","cache-control":"public, max-age=300"}});
    }
  }


  if (path.startsWith("/actualites/coureur/")) {
    try {
      const parts = path.split("/").filter(Boolean);
      if (parts.length !== 4) return new Response("Actualité introuvable.",{status:404,headers:{"content-type":"text/plain; charset=utf-8","x-robots-tag":"noindex"}});
      const runnerId = parseId(parts[2], "");
      const raceId = parseId(parts[3], "");
      const data = await getData(env);
      const consentedIds = await getConsentIds();
      const entry = getRunnerResultNews(data, consentedIds).find(item => String(item.runner.id) === runnerId && String(item.race.id) === raceId);
      if (!entry) return new Response("Cette actualité n’est pas publiée. Le coureur doit avoir autorisé l’affichage public de son nom et de ses résultats.",{status:404,headers:{"content-type":"text/plain; charset=utf-8","x-robots-tag":"noindex","cache-control":"no-store"}});
      const article = runnerResultNewsArticle(entry);
      return new Response(layout({title:article.title+" | ELO COURSE",description:article.description,canonical:SITE+entry.path,body:article.body,extraHead:NEWS_SUBPAGE_CSS + runnerResultArticleSchema(entry) + '<style>.calendar-department-filters{display:flex;flex-wrap:wrap;gap:9px;margin:12px 0 8px}.calendar-department-filters button{min-height:42px;padding:9px 17px;border:1px solid #385575;border-radius:999px;background:#172d47;color:#dce7f2;font:700 .88rem system-ui;cursor:pointer;transition:background .15s,border-color .15s}.calendar-department-filters button:hover{border-color:#fbbf24}.calendar-department-filters button.active{background:#f59e0b;border-color:#f59e0b;color:#211307}.calendar-filter-count{margin:0 0 14px;color:#b8c7d6;font-size:.82rem}.calendar-card[hidden]{display:none!important}@media(max-width:560px){.calendar-department-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.calendar-department-filters button{padding:9px 6px;font-size:.78rem}}</style>'}),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"public, max-age=300"}});
    } catch(e) {
      return new Response("Actualité momentanément indisponible.",{status:503,headers:{"content-type":"text/plain; charset=utf-8","retry-after":"60"}});
    }
  }
  const editorialData = path.startsWith("/actualites/") ? await getData(env) : null;
  const editorialNews = editorialData ? getEditorialNews(editorialData) : EDITORIAL_NEWS_LATEST;
  const editorialItem = editorialNews.find(item => path === editorialNewsPath(item));
  if (editorialItem) {
    return new Response(layout({
      title:editorialItem.title + " | ELO COURSE",
      description:editorialItem.description,
      canonical:SITE+editorialNewsPath(editorialItem),
      body:editorialNewsArticle(editorialItem),
      extraHead:NEWS_SUBPAGE_CSS + (editorialItem.image ? '<meta property="og:image" content="' + esc(editorialItem.image) + '">' : '') + (editorialItem.slug === "sable-jeremy-brevard-defi-250-tours-decembre-2026" ? '<style>.jeremy-feature{position:relative;overflow:hidden;margin:4px 0 22px;padding:26px 22px 22px;border:1px solid #a96520;border-radius:18px;text-align:center;background:radial-gradient(circle at 50% 40%,#5a3a1c 0,#182d47 52%,#0b1a2e 100%);box-shadow:inset 0 0 35px #f59e0b12}.jeremy-feature:before,.jeremy-feature:after{content:"";position:absolute;width:230px;height:230px;border:1px solid #f59e0b33;border-radius:50%;left:50%;top:48%;transform:translate(-50%,-50%);pointer-events:none}.jeremy-feature:after{width:280px;height:280px;border-style:dashed;opacity:.5}.jeremy-feature>*{position:relative;z-index:1}.jeremy-feature-kicker{color:#ffd08c;font-size:.72rem;font-weight:900;letter-spacing:.14em}.jeremy-feature-number{margin:4px 0 -12px;color:#fff;font-size:clamp(5rem,16vw,8.5rem);font-weight:950;line-height:1;letter-spacing:-.07em;text-shadow:0 7px 25px #0008}.jeremy-feature-label{color:#fbbf24;font-size:clamp(1rem,3vw,1.35rem);font-weight:950;letter-spacing:.2em}.jeremy-feature-distance{margin-top:16px;color:#e5edf6;font-size:.82rem;font-weight:800}.jeremy-feature-date{display:inline-block;margin-top:14px;padding:7px 12px;border:1px solid #f59e0b66;border-radius:30px;background:#f59e0b18;color:#ffdb9c;font-size:.75rem;font-weight:900}.jeremy-lead{margin:0 0 20px;color:#fff;font-size:1.13rem;line-height:1.65;font-weight:650}.jeremy-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:20px 0 26px}.jeremy-stats div{padding:14px 8px;border:1px solid #385575;border-radius:12px;background:#0b1a2e;text-align:center}.jeremy-stats strong,.jeremy-stats span{display:block}.jeremy-stats strong{color:#fbbf24;font-size:1.55rem;font-weight:950}.jeremy-stats span{margin-top:3px;color:#b9c9d9;font-size:.72rem}.jeremy-body h2{margin:26px 0 9px;color:#fff;font-size:1.25rem}.jeremy-body h2:first-child{margin-top:0}.jeremy-invite{margin-top:24px;padding:18px;border-left:4px solid #f59e0b;border-radius:0 12px 12px 0;background:#3a2a17;color:#ffe1b4}.jeremy-invite strong{font-size:1rem}.jeremy-invite p{margin:6px 0 0;color:#f5d9b2}.jeremy-practical{margin-top:16px;padding:18px;border:1px solid #385575;border-radius:13px;background:#0b1a2e}.jeremy-practical>strong{display:block;margin-bottom:12px;color:#fbbf24;font-size:1.05rem}.jeremy-practical div{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid #29415e}.jeremy-practical div span{color:#aebfd1}.jeremy-practical div b{text-align:right;color:#fff}.jeremy-practical p{margin:12px 0 0;color:#aebfd1;font-size:.82rem}@media(max-width:520px){.jeremy-feature{padding:22px 12px}.jeremy-stats{gap:6px}.jeremy-stats div{padding:11px 4px}.jeremy-stats strong{font-size:1.25rem}.jeremy-stats span{font-size:.66rem}.jeremy-practical div{align-items:flex-start;flex-direction:column;gap:3px}.jeremy-practical div b{text-align:left}}</style>' : '') + '<script type="application/ld+json">' + JSON.stringify({"@context":"https://schema.org","@type":"NewsArticle","headline":editorialItem.title,"description":editorialItem.description,...(editorialItem.image?{"image":[editorialItem.image]}:{}),"datePublished":editorialItem.date+"T09:00:00+01:00","dateModified":editorialItem.date+"T09:00:00+01:00","mainEntityOfPage":{"@type":"WebPage","@id":SITE+editorialNewsPath(editorialItem)},"author":{"@type":"Organization","name":"ELO COURSE"},"publisher":{"@type":"Organization","name":"ELO COURSE","url":SITE+"/"},"articleSection":"Actualités running","inLanguage":"fr-FR"}).replace(/</g,"\\u003c") + '</script>'
    }),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"public, max-age=300"}});
  }
  if (path === "/actualites" || path === "/actualites/") {
    try {
      const data = await getData(env);
      // Toujours fusionner les articles éditoriaux intégrés au site avec les articles personnalisés de Supabase.
      // Une entrée personnalisée (ex. le portrait de Jérémy) remplace uniquement son doublon, jamais toute la liste.
      const editorialNews = getEditorialNews(data);
      const weeks = getNewsWeeks(data);
      const consentedIds = await getConsentIds();
      const runnerNews = getRunnerResultNews(data, consentedIds);
      const upcoming = await getUpcomingCourses();
      const deptCode = value => {
        const name = String(value || "").toLowerCase();
        if (name.includes("sarthe") || /\b72\b/.test(name)) return "72";
        if (name.includes("mayenne") || /\b53\b/.test(name)) return "53";
        if (name.includes("maine-et-loire") || /\b49\b/.test(name)) return "49";
        return "ALL";
      };
      const deptLabel = code => code === "72" ? "Sarthe (72)" : code === "53" ? "Mayenne (53)" : code === "49" ? "Maine-et-Loire (49)" : "49 · 53 · 72";
      const deptClass = code => code === "72" ? "dept-72" : code === "53" ? "dept-53" : code === "49" ? "dept-49" : "dept-all";
      const currentMonth = new Intl.DateTimeFormat("fr-CA",{timeZone:"Europe/Paris"}).format(new Date()).slice(0,7);
      const monthLabel = month => new Intl.DateTimeFormat("fr-FR",{month:"long",year:"numeric"}).format(new Date(month+"-01T12:00:00"));
      const availableMonths = Array.from(new Set([
        ...editorialNews.map(item => String(item.date || "").slice(0,7)),
        ...weeks.slice(0,6).map(group => String(group.start || "").slice(0,7))
      ])).filter(month => /^\d{4}-\d{2}$/.test(month)).sort((a,b) => b.localeCompare(a));
      const archiveMonths = availableMonths.filter(month => month !== currentMonth);
      const monthButtons = '<section class="month-archive-bar" aria-label="Navigation des actualités par mois"><div class="month-archive-title">Parcourir les actualités</div><div class="month-archive-buttons"><button type="button" class="active" data-month="CURRENT">Mois en cours</button>' +
        archiveMonths.map(month => '<button type="button" data-month="' + esc(month) + '">' + esc(monthLabel(month)) + '</button>').join("") +
        '<button type="button" data-month="ALL">Tout afficher</button></div><p>Les actualités de ' + esc(monthLabel(currentMonth)) + ' restent toujours visibles, même lorsque vous consultez une archive.</p></section>';
      const currentEditorialCount = editorialNews.filter(item => String(item.date || "").slice(0,7) === currentMonth).length;
      const currentWeekCount = weeks.slice(0,6).filter(group => String(group.start || "").slice(0,7) === currentMonth).length;

      const editorialCards = editorialNews.map(item => {
        const dept = deptCode(item.department);
        const search = [item.title,item.description,item.department].join(" ");
        const cardImage = item.image || editorialVisual(item);
        const cardAlt = item.imageAlt || (item.image ? item.title : "Photographie d’illustration : groupe de coureurs sur une course sur route");
        const image = '<img class="news-card-image" src="' + esc(cardImage) + '" alt="' + esc(cardAlt) + '" loading="lazy">';
        return '<article class="news-card" data-dept="' + dept + '" data-cat="local" data-month="' + esc(String(item.date || "").slice(0,7)) + '" data-search="' + esc(search) + '">' +
          image + '<div><div class="card-meta"><div><span class="badge-dept ' + deptClass(dept) + '">' + esc(deptLabel(dept)) + '</span><span class="badge-type">Actualité locale</span></div><time>' + esc(dateFR(item.date)) + '</time></div>' +
          '<h3><a href="' + esc(editorialNewsPath(item)) + '">' + esc(item.title) + '</a></h3><p>' + esc(item.description) + '</p></div>' +
          '<div class="card-footer"><span>Actualité ELO COURSE</span><a class="btn-read" href="' + esc(editorialNewsPath(item)) + '">Lire →</a></div></article>';
      }).join("");

      const weekCards = weeks.slice(0,6).map(group => {
        const departments = Array.from(new Set(group.races.map(x => x.race.department || x.race.location || "").filter(Boolean)));
        const deptCodes = Array.from(new Set(departments.map(deptCode))).filter(code => code !== "ALL");
        const dept = deptCodes.length === 1 ? deptCodes[0] : "ALL";
        const title = "Bilan des courses du " + newsWeekRange(group);
        const names = group.races.map(x => x.race.name || "Course à pied").join(" ");
        const description = group.races.length + " épreuve" + (group.races.length > 1 ? "s" : "") + " et " +
          group.totalResults.toLocaleString("fr-FR") + " résultat" + (group.totalResults > 1 ? "s" : "") + " validés dans ELO COURSE.";
        return '<article class="news-card" data-dept="' + dept + '" data-cat="results" data-month="' + esc(String(group.start || "").slice(0,7)) + '" data-search="' + esc(title + " " + names + " " + description) + '">' +
          '<div><div class="card-meta"><div><span class="badge-dept ' + deptClass(dept) + '">' + esc(deptLabel(dept)) + '</span><span class="badge-type">Résultats &amp; ELO</span></div><time>' + esc(dateFR(group.start)) + '</time></div>' +
          '<h3><a href="' + esc(newsWeekPath(group)) + '">' + esc(title) + '</a></h3><p>' + esc(description) + '</p>' +
          '<div class="result-stats"><strong>' + group.races.length + '</strong> épreuves · <strong>' + group.totalResults.toLocaleString("fr-FR") + '</strong> résultats</div></div>' +
          '<div class="card-footer"><span>Bilan automatique</span><a class="btn-read" href="' + esc(newsWeekPath(group)) + '">Voir →</a></div></article>';
      }).join("");

      const upcomingItems = upcoming.slice(0,6).map(course => {
        const d = new Date(String(course.race_date || "").slice(0,10) + "T12:00:00");
        const day = Number.isNaN(d.getTime()) ? "" : String(d.getDate());
        const month = Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("fr-FR",{month:"short"}).format(d).replace(".","");
        const poster = course.poster_url && /^https:\/\//i.test(course.poster_url)
          ? '<img class="agenda-poster" src="' + esc(course.poster_url) + '" alt="Affiche ' + esc(course.race_name || "course") + '" loading="lazy">' : "";
        return '<a class="agenda-item" href="' + esc(upcomingPath(course)) + '"><span class="agenda-date"><b>' + esc(day) + '</b><small>' + esc(month) + '</small></span>' + poster +
          '<span><b>' + esc(course.race_name || "Course à venir") + '</b><small>' + esc(dateFR(course.race_date)) + ' · ' + esc(course.location || course.department || "") + '</small><small>' + esc(course.distance || "Distance à préciser") + '</small></span></a>';
      }).join("");

      const runnerItems = runnerNews.slice(0,12).map(entry => {
        const place = entry.result.rk ? Number(entry.result.rk) + "e" : "classement";
        const time = fmtTime(entry.result.time);
        return '<li><a href="' + esc(entry.path) + '"><strong>' + esc(entry.runner.name) + '</strong></a> · ' +
          esc(entry.race.name || "Course") + ' · ' + esc(dateFR(entry.race.date)) + ' · ' + esc(place) + (time ? ' · ' + esc(time) : '') + '</li>';
      }).join("");

      const body = '<div class="news-portal">' +
        '<nav class="news-nav" aria-label="Navigation actualités"><a class="news-brand" href="/">ELO <b>COURSE</b></a><div><a href="/">Accueil</a><a href="/rubrique/classement">Classement ELO</a><a href="/courses-a-venir">Courses à venir</a><a class="active" href="/actualites">Actualités</a><a href="/boutique">Boutique</a></div></nav>' +
        '<section class="news-hero"><div class="hero-main"><label>ACTUALITÉS RUNNING · 49 · 53 · 72</label><h1>Toute l’actualité running en Sarthe, Mayenne et Maine-et-Loire</h1>' +
        '<p>Comptes rendus des courses locales, résultats validés, performances des coureurs et calendrier des prochaines épreuves. Toutes les informations ELO COURSE réunies au même endroit.</p>' +
        '<div class="hero-stats"><div><b>3</b><small>départements</small></div><div><b>' + editorialNews.length + '</b><small>actualités locales</small></div><div><b>' + weeks.length + '</b><small>bilans de résultats</small></div></div></div>' +
        '' +
        '</section>' +
        '<section class="controls-bar"><div class="filter-group" id="deptFilters"><strong>Département :</strong><button class="active" type="button" data-dept="ALL">Tous</button><button type="button" data-dept="49">49</button><button type="button" data-dept="53">53</button><button type="button" data-dept="72">72</button></div>' +
        '<div class="filter-group" id="catFilters"><strong>Rubrique :</strong><button class="active" type="button" data-cat="ALL">Tout</button><button type="button" data-cat="local">Actualités locales</button><button type="button" data-cat="results">Résultats &amp; ELO</button></div>' +
        '<input type="search" id="newsSearch" placeholder="Rechercher une course, une ville..." aria-label="Rechercher une actualité"></section>' +
        monthButtons +
        '<div class="main-grid"><section><div class="section-header"><h2>Actualités du mois et archives</h2><span id="resultsCount">' + (currentEditorialCount + currentWeekCount) + ' articles</span></div>' +
        '<div class="news-grid" id="newsGrid">' + (editorialCards + weekCards || '<p>Aucune actualité pour le moment.</p>') + '</div>' +
        '<section class="runner-news"><div class="section-header"><h2>Les performances des coureurs</h2><span>Résultats publiés</span></div>' +
        (runnerItems ? '<ol>' + runnerItems + '</ol>' : '<p>Les actualités des coureurs apparaîtront lorsque des participants auront autorisé la publication de leur nom et de leurs résultats.</p>') + '</section></section>' +
        '<aside class="news-sidebar"><section class="side-widget"><div class="section-header"><h2>Prochains rendez-vous</h2><a href="/courses-a-venir">Tout voir →</a></div>' +
        (upcomingItems ? '<div class="agenda-list">' + upcomingItems + '</div>' : '<p>Aucune course future publiée pour le moment.</p>') +
        '<a class="sidebar-cta" href="/courses-a-venir">Consulter le calendrier complet</a></section>' +
        '<section class="side-widget"><h2>Le périmètre ELO COURSE</h2><p>Actualités et résultats en Sarthe, Mayenne et Maine-et-Loire. Les bilans sont établis à partir des performances validées présentes sur le site.</p><div class="territory-tags"><span>49 · Maine-et-Loire</span><span>53 · Mayenne</span><span>72 · Sarthe</span></div></section>' +
        '<section class="side-widget"><h2>Explorer ELO COURSE</h2><a class="side-link" href="/rubrique/classement">Classements ELO →</a><a class="side-link" href="/rubrique/courses">Résultats des courses →</a><a class="side-link" href="/courses-a-venir">Calendrier des épreuves →</a></section></aside></div></div>' +
        '<script>(function(){var dept="ALL",cat="ALL",month="CURRENT",currentMonth="' + currentMonth + '",grid=document.getElementById("newsGrid");if(!grid)return;var cards=Array.prototype.slice.call(grid.querySelectorAll(".news-card")),count=document.getElementById("resultsCount"),search=document.getElementById("newsSearch");function apply(){var q=(search&&search.value||"").trim().toLowerCase(),shown=0;cards.forEach(function(card){var d=card.getAttribute("data-dept")||"ALL",c=card.getAttribute("data-cat")||"local",m=card.getAttribute("data-month")||"",monthMatch=m===currentMonth||month==="ALL"||m===month,match=monthMatch&&(dept==="ALL"||d==="ALL"||d===dept)&&(cat==="ALL"||c===cat)&&(!q||(card.getAttribute("data-search")||"").toLowerCase().indexOf(q)!==-1);card.hidden=!match;if(match)shown++;});if(count)count.textContent=shown+" article"+(shown>1?"s":"");}document.querySelectorAll(".month-archive-buttons [data-month]").forEach(function(b){b.addEventListener("click",function(){month=b.getAttribute("data-month");document.querySelectorAll(".month-archive-buttons [data-month]").forEach(function(x){x.classList.toggle("active",x===b);});apply();});});document.querySelectorAll("#deptFilters [data-dept]").forEach(function(b){b.addEventListener("click",function(){dept=b.getAttribute("data-dept");document.querySelectorAll("#deptFilters [data-dept]").forEach(function(x){x.classList.toggle("active",x===b);});apply();});});document.querySelectorAll("#catFilters [data-cat]").forEach(function(b){b.addEventListener("click",function(){cat=b.getAttribute("data-cat");document.querySelectorAll("#catFilters [data-cat]").forEach(function(x){x.classList.toggle("active",x===b);});apply();});});if(search)search.addEventListener("input",apply);apply();})();</script>';

      const structuredData = {"@context":"https://schema.org","@type":"CollectionPage","name":"Actualités des courses en Sarthe, Mayenne et Maine-et-Loire","url":SITE+"/actualites","inLanguage":"fr-FR","mainEntity":{"@type":"ItemList","itemListElement":editorialNews.map((item,index)=>({"@type":"ListItem","position":index+1,"name":item.title,"url":SITE+editorialNewsPath(item)}))}};
      const portalCss = '<style>' +
        'main:has(.news-portal){max-width:1220px;padding:18px 20px 60px}.news-portal{font-family:Inter,system-ui,sans-serif;color:#f1f5f9}.news-portal a{color:inherit;text-decoration:none}.news-hero{grid-template-columns:1fr}.news-card-image{display:block;width:100%;height:auto;max-height:260px;object-fit:contain;object-position:center;background:#091729;border-radius:13px 13px 0 0;margin:-1px -1px 14px;max-width:calc(100% + 2px)}.news-card:has(.news-card-image){overflow:hidden;padding-top:0}.news-card:has(.news-card-image)>div{padding-left:16px;padding-right:16px}.news-card:has(.news-card-image) .card-footer{padding-left:16px;padding-right:16px}.news-nav{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:13px 16px;margin-bottom:12px;border:1px solid #2b4562;border-radius:14px;background:#0d1b32}.news-brand{font-size:1.15rem;font-weight:900}.news-brand b{color:#f59e0b}.news-nav div{display:flex;gap:6px;flex-wrap:wrap}.news-nav div a{padding:7px 10px;border-radius:8px;color:#b8c7d6;font-size:.82rem;font-weight:700}.news-nav .active,.news-nav div a:hover{background:#263c5c;color:#fff}.news-ticker{display:flex;gap:12px;align-items:center;padding:10px 14px;margin-bottom:20px;border:1px solid #284766;border-radius:12px;background:linear-gradient(90deg,#152f51,#123549)}.news-ticker span{padding:4px 9px;border-radius:20px;background:#b45309;color:#fff;font-size:.7rem;font-weight:900;white-space:nowrap}.news-ticker a{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.news-hero{display:grid;grid-template-columns:1.4fr 1fr;gap:18px;margin-bottom:20px}.hero-main,.hero-featured{padding:25px;border:1px solid #2a4260;border-radius:19px;background:linear-gradient(145deg,#132b4c,#0d1c34);box-shadow:0 12px 30px #0003}.hero-main label{display:inline-block;margin-bottom:12px;padding:5px 10px;border-radius:20px;background:#472b15;color:#ffd6a2;font-size:.72rem;font-weight:900;letter-spacing:.06em}.news-portal h1{font-size:clamp(1.7rem,3vw,2.4rem);line-height:1.15;margin:0 0 12px}.news-portal h2{font-size:1.25rem;line-height:1.25;margin:0;color:#fff}.hero-main>p,.hero-featured p{color:#bac9d9}.hero-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:18px}.hero-stats div{padding:12px;border:1px solid #29415e;border-radius:11px;background:#0b1a2e}.hero-stats b{display:block;color:#fbbf24;font-size:1.4rem}.hero-stats small{color:#9eafc2;font-size:.72rem}.hero-featured{display:flex;flex-direction:column;justify-content:space-between;background:linear-gradient(150deg,#543312,#182b45);border-color:#9b611e}.featured-date{margin-bottom:13px;color:#fbbf24;font-size:.75rem;font-weight:900}.hero-featured h2{margin-bottom:10px}.btn-primary,.sidebar-cta{display:inline-flex;justify-content:center;padding:11px 15px;border-radius:9px;background:#f59e0b;color:#211307!important;font-size:.84rem;font-weight:900}.controls-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:14px;margin-bottom:20px;border:1px solid #263d58;border-radius:14px;background:#10213a}.filter-group{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.filter-group strong{color:#9eafc2;font-size:.73rem;text-transform:uppercase}.filter-group button{padding:7px 10px;border:1px solid #324c6a;border-radius:8px;background:#142b49;color:#ccd8e5;font-size:.77rem;cursor:pointer}.filter-group button.active,.filter-group button:hover{border-color:#f59e0b;background:#633b13;color:#fff}.controls-bar input{min-width:190px;max-width:270px;padding:9px 11px;border:1px solid #324c6a;border-radius:8px;background:#08172b;color:#fff;font:inherit;font-size:.82rem}.main-grid{display:grid;grid-template-columns:minmax(0,1fr) 315px;gap:20px;align-items:start}.section-header{display:flex;justify-content:space-between;align-items:center;gap:9px;margin-bottom:13px}.section-header span,.section-header>a{color:#9eafc2;font-size:.78rem}.news-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}.news-card{display:flex;flex-direction:column;justify-content:space-between;min-width:0;padding:16px;border:1px solid #263d58;border-radius:14px;background:#10213a}.news-card:hover{border-color:#b7791f;background:#142b49}.news-card[hidden]{display:none!important}.card-meta{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:11px;color:#9eafc2;font-size:.72rem}.badge-dept,.badge-type{display:inline-block;margin-right:5px;padding:3px 7px;border-radius:6px;background:#243951;font-size:.68rem;font-weight:900}.dept-49{background:#123a55;color:#7dd3fc}.dept-53{background:#124235;color:#6ee7b7}.dept-72{background:#594012;color:#fcd34d}.dept-all{background:#35304f;color:#c4b5fd}.news-card h3{margin:0 0 9px;font-size:1.03rem;line-height:1.35}.news-card h3 a:hover{color:#fbbf24}.news-card p{margin:0 0 13px;color:#aebfd1;font-size:.84rem}.card-footer{display:flex;justify-content:space-between;gap:8px;padding-top:11px;border-top:1px solid #263d58;color:#9eafc2;font-size:.72rem}.btn-read{padding:6px 9px;border-radius:7px;background:#3d2a16;color:#ffd08c!important;font-weight:900}.result-stats{margin:10px 0;color:#9eafc2;font-size:.8rem}.result-stats strong{color:#fbbf24}.news-sidebar{display:flex;flex-direction:column;gap:14px}.side-widget,.runner-news{padding:16px;border:1px solid #263d58;border-radius:14px;background:#10213a}.side-widget h2{font-size:1.05rem}.agenda-list{display:flex;flex-direction:column;gap:8px;margin-top:12px}.agenda-item{display:flex;align-items:center;gap:8px;padding:8px;border:1px solid #263d58;border-radius:10px;background:#0b1a2e}.agenda-date{flex:0 0 42px;padding:5px 3px;border-radius:7px;background:#3b2a14;text-align:center}.agenda-date b,.agenda-date small,.agenda-item>span:last-child b,.agenda-item>span:last-child small{display:block}.agenda-date b{font-size:1.1rem}.agenda-date small{color:#fbbf24;font-size:.65rem}.agenda-poster{width:42px;height:50px;object-fit:cover;border-radius:5px}.agenda-item>span:last-child{min-width:0;font-size:.78rem}.agenda-item>span:last-child small{color:#9eafc2;font-size:.68rem}.sidebar-cta{width:100%;margin-top:12px}.side-widget p{color:#aebfd1;font-size:.82rem}.territory-tags{display:flex;gap:5px;flex-wrap:wrap}.territory-tags span{padding:5px 7px;border-radius:7px;background:#1b334d;font-size:.69rem}.side-link{display:block;padding:8px 0;border-top:1px solid #263d58;color:#f7c77b!important;font-size:.82rem}.runner-news{margin-top:22px}.runner-news ol{padding-left:20px;color:#aebfd1;font-size:.84rem}.runner-news li{margin:8px 0}.runner-news a{color:#f8cf8c!important}@media(max-width:980px){main:has(.news-portal){max-width:900px}.news-hero,.main-grid{grid-template-columns:1fr}.news-sidebar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:640px){main:has(.news-portal){padding:12px 10px 48px}.news-nav{align-items:flex-start;flex-direction:column}.news-nav div{width:100%}.news-nav div a{font-size:.73rem;padding:6px 7px}.hero-main,.hero-featured{padding:18px}.hero-stats{gap:6px}.hero-stats div{padding:9px 6px}.hero-stats small{font-size:.64rem}.controls-bar{align-items:stretch}.filter-group{width:100%}.controls-bar input{max-width:none;width:100%}.news-grid,.news-sidebar{grid-template-columns:1fr;display:grid}}.month-archive-bar{position:sticky;top:6px;z-index:15;margin:0 0 16px;padding:12px 14px;border:1px solid #385575;border-radius:13px;background:rgba(11,26,46,.97);box-shadow:0 8px 24px #0006;backdrop-filter:blur(10px)}.month-archive-title{margin-bottom:8px;color:#fbbf24;font-size:.8rem;font-weight:900;letter-spacing:.04em}.month-archive-buttons{display:flex;gap:7px;flex-wrap:wrap}.month-archive-buttons button{padding:7px 10px;border:1px solid #385575;border-radius:8px;background:#142b45;color:#d5e1ec;font:700 .78rem system-ui;cursor:pointer}.month-archive-buttons button.active{border-color:#f59e0b;background:#f59e0b;color:#211307}.month-archive-bar p{margin:8px 0 0;color:#aebfd1;font-size:.73rem}.news-hero{grid-template-columns:1fr!important}' +
        '</style>';
      const adminAccessScript = '<script>(function(){function reveal(){try{var keys=Object.keys(localStorage);for(var i=0;i<keys.length;i++){if(!/-auth-token$/.test(keys[i]))continue;var d=JSON.parse(localStorage.getItem(keys[i])||"{}");var u=d.user||(d.currentSession&&d.currentSession.user);if(u&&u.id==="26789cc4-2ac3-4129-95c8-2234b1dc748d"){var a=document.getElementById("news-admin-entry");if(a)a.hidden=false;return;}}}catch(e){}}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",reveal);else reveal();})();</script>';
      const extraHead = '<script type="application/ld+json">' + JSON.stringify(structuredData).replace(/</g,"\\u003c") + '</script>' + portalCss + adminAccessScript;
      return new Response(layout({
        title:"Actualités running en Sarthe, Mayenne et Maine-et-Loire (49, 53, 72) | ELO COURSE",
        description:"Suivez les actualités des courses locales, les résultats validés, les performances des coureurs et le calendrier running en Sarthe (72), Mayenne (53) et Maine-et-Loire (49).",
        canonical:SITE+"/actualites",body,extraHead
      }),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"public, max-age=300"}});
    } catch(e) {
      return new Response(layout({
        title:"Actualités ELO COURSE",
        description:"Actualités et bilans des résultats de courses en Sarthe, Mayenne et Maine-et-Loire.",
        canonical:SITE+"/actualites",
        body:"<h1>Actualités ELO COURSE</h1><p>Les actualités sont momentanément indisponibles. Réessayez dans quelques instants.</p>"
      }),{status:503,headers:{"content-type":"text/html; charset=utf-8","retry-after":"60"}});
    }
  }
  if (path.startsWith("/actualites/semaine-")) {
    try {
      const weekStart = path.slice("/actualites/semaine-".length);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
        return new Response("Actualité introuvable.",{status:404,headers:{"content-type":"text/plain; charset=utf-8","x-robots-tag":"noindex"}});
      }
      const data = await getData(env);
      const group = getNewsWeeks(data).find(item => item.start === weekStart);
      if (!group) return new Response("Cette actualité n’est plus disponible.",{status:404,headers:{"content-type":"text/plain; charset=utf-8","x-robots-tag":"noindex"}});
      return new Response(layout({
        title:"Bilan des courses du " + newsWeekRange(group) + " | ELO COURSE",
        description:newsWeekDescription(group),
        canonical:SITE+newsWeekPath(group),
        body:newsWeekArticle(group),
        extraHead:NEWS_SUBPAGE_CSS
      }),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"public, max-age=300"}});
    } catch(e) {
      return new Response("Actualité momentanément indisponible.",{status:503,headers:{"content-type":"text/plain; charset=utf-8","retry-after":"60"}});
    }
  }

  if (path === "/courses-a-venir") {
    try {
      const upcoming = await getUpcomingCourses();
      const items = upcoming.map(c => {
        const d = new Date(String(c.race_date || "").slice(0,10) + "T12:00:00");
        const day = Number.isNaN(d.getTime()) ? "" : String(d.getDate());
        const month = Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("fr-FR",{month:"short"}).format(d).replace(".","");
        const poster = c.poster_url && /^https:\/\//i.test(c.poster_url)
          ? '<img class="calendar-poster" src="' + esc(c.poster_url) + '" alt="Affiche ' + esc(c.race_name || "course") + '" loading="lazy">' : "";
        const registration = c.registration_url && /^https:\/\//i.test(c.registration_url)
          ? '<a class="calendar-cta" href="' + esc(c.registration_url) + '" target="_blank" rel="noopener noreferrer">Inscription / informations</a>'
          : '<span class="calendar-card-footer"><small>Informations d’inscription à confirmer auprès de l’organisateur</small></span>';
        const dateNote = c.is_editorial && c.date_status === "estimated" ? '<p class="calendar-date-note"><strong>Date prévisionnelle · à confirmer</strong></p>' : "";
        const source = c.is_editorial && c.source_url && /^https:\/\//i.test(c.source_url) ? '<a class="calendar-source" href="' + esc(c.source_url) + '" target="_blank" rel="noopener noreferrer">Calendrier source ↗</a>' : "";
        const deptCode = c.department === "Sarthe" ? "72" : c.department === "Mayenne" ? "53" : c.department === "Maine-et-Loire" ? "49" : "";
        return '<article class="calendar-card" data-calendar-department="' + esc(deptCode) + '"><div class="calendar-card-main"><div class="calendar-datebox"><b>' + esc(day) + '</b><small>' + esc(month) + '</small></div><div class="calendar-details"><h2><a href="' + esc(SITE+upcomingPath(c)) + '">' + esc(c.race_name || "Course à venir") + '</a></h2><p>' + esc(dateFR(c.race_date)) + ' · ' + esc(c.location || c.department || "") + '</p>' + dateNote + '<p>' + esc(c.distance || "Distance à préciser") + '</p><div class="calendar-tags"><span>' + esc(c.department || "Pays de la Loire") + '</span><span>' + esc(c.discipline || "Course") + '</span></div></div></div>' + poster +
          '<div class="calendar-card-footer"><small>Fiche événement ELO COURSE</small>' + registration + source + '</div></article>';
      }).join("");
      const intro = "Toutes les épreuves annoncées en Sarthe (72), Mayenne (53) et Maine-et-Loire (49) : courses sur route, courses nature et trails. Les trails figurent dans l’agenda et les actualités, mais ne sont pas intégrés au classement ELO des courses sur route et courses nature. Les informations sont celles communiquées publiquement par les organisateurs.";
      const filters = '<div class="calendar-department-filters" role="group" aria-label="Filtrer les épreuves par département"><button type="button" class="active" data-calendar-dept="all" aria-pressed="true">Toutes</button><button type="button" data-calendar-dept="72" aria-pressed="false">72 · Sarthe</button><button type="button" data-calendar-dept="53" aria-pressed="false">53 · Mayenne</button><button type="button" data-calendar-dept="49" aria-pressed="false">49 · Maine-et-Loire</button></div><p class="calendar-filter-count" id="calendar-filter-count" aria-live="polite">' + upcoming.length + ' épreuves affichées</p>';
      const filterScript = '<script>(function(){var buttons=document.querySelectorAll("[data-calendar-dept]"),cards=document.querySelectorAll(".calendar-card[data-calendar-department]"),count=document.getElementById("calendar-filter-count");buttons.forEach(function(button){button.addEventListener("click",function(){var selected=button.getAttribute("data-calendar-dept"),visible=0;buttons.forEach(function(b){var active=b===button;b.classList.toggle("active",active);b.setAttribute("aria-pressed",active?"true":"false");});cards.forEach(function(card){var show=selected==="all"||card.getAttribute("data-calendar-department")===selected;card.hidden=!show;if(show)visible++;});if(count)count.textContent=visible+" épreuve"+(visible>1?"s":"")+" affichée"+(visible>1?"s":"");});});})();</script>';
      const content = '<div class="calendar-summary"><span>Épreuves à venir publiées</span><strong>' + upcoming.length + '</strong></div>' + filters +
        (items ? '<div class="calendar-grid">' + items + '</div>' : '<div class="calendar-empty"><h2>Aucune course future publiée pour le moment</h2><p>Le calendrier sera enrichi dès que de nouvelles épreuves seront annoncées.</p></div>') +
        '<div class="news-backline"><a href="/actualites">← Retour aux actualités</a><a href="/">Accueil ELO COURSE</a></div>' + filterScript;
      const body = newsSubpageShell({eyebrow:"Agenda running · 49 · 53 · 72",title:"Le calendrier complet des courses à venir",subtitle:intro,meta:upcoming.length+" épreuve"+(upcoming.length>1?"s":"")+" publiée"+(upcoming.length>1?"s":""),content,asideTitle:"Préparer sa prochaine course",asideText:"Consultez la fiche de chaque événement pour retrouver les informations disponibles et le lien d’inscription communiqué par l’organisateur."});
      return new Response(layout({title:"Courses à venir en Sarthe, Mayenne et Maine-et-Loire | ELO COURSE",description:"Agenda des courses sur route, courses nature et trails en Sarthe (72), Mayenne (53) et Maine-et-Loire (49). Dates, distances, lieux et liens d’inscription.",canonical:SITE+"/courses-a-venir",body,extraHead:NEWS_SUBPAGE_CSS}),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"public, max-age=300"}});
    } catch(e) {
      return new Response(layout({title:"Courses à venir | ELO COURSE",description:"Calendrier running en Sarthe, Mayenne et Maine-et-Loire.",canonical:SITE+"/courses-a-venir",body:newsSubpageShell({eyebrow:"Agenda running",title:"Le calendrier des courses à venir",subtitle:"Le calendrier est momentanément indisponible.",content:'<div class="calendar-empty">Réessayez dans quelques instants.</div>'}),extraHead:NEWS_SUBPAGE_CSS}),{status:503,headers:{"content-type":"text/html; charset=utf-8","retry-after":"60"}});
    }
  }
  if (path.startsWith("/agenda/")) {
    try {
      const id=parseId(path,"/agenda/");
      const upcoming=await getUpcomingCourses();
      const course=upcoming.find(c=>String(c.id)===id);
      if(!course) return new Response("Cette annonce n’est plus publiée.",{status:404,headers:{"content-type":"text/plain; charset=utf-8","x-robots-tag":"noindex"}});
      const title=(course.race_name||"Course à venir")+" – "+dateFR(course.race_date)+" | ELO COURSE";
      const description=(course.race_name||"Course à venir")+" : "+dateFR(course.race_date)+", "+(course.distance||"distance à préciser")+", "+(course.location||course.department||"Sarthe, Mayenne ou Maine-et-Loire")+". Informations publiques sur ELO COURSE.";
      const poster=course.poster_url&&/^https:\/\//i.test(course.poster_url)?"<p><img src=\""+esc(course.poster_url)+"\" alt=\"Affiche "+esc(course.race_name||"la course")+"\" style=\"max-width:100%;height:auto\"></p>":"";
      const registration=course.registration_url&&/^https:\/\//i.test(course.registration_url)?"<p><strong>Lien d’inscription :</strong><br><span style=\"display:block;overflow-wrap:anywhere;word-break:break-word;color:#f4f7fa\">"+esc(course.registration_url)+"</span><small class=\"muted\">Copiez ce lien et collez-le dans votre navigateur.</small></p>":"";
      const dateNote=course.is_editorial&&course.date_status==="estimated"?"<p><strong>Date prévisionnelle · à confirmer auprès de l’organisateur.</strong></p>":"";
      const source=course.is_editorial&&course.source_url&&/^https:\/\//i.test(course.source_url)?"<p><a href=\""+esc(course.source_url)+"\" target=\"_blank\" rel=\"noopener noreferrer\">Consulter le calendrier source ↗</a></p>":"";
      // Enrichissement ciblé des deux fiches signalées dans Search Console.
      // Les lieux, organisateurs et liens sont confirmés par les sources officielles.
      const verifiedEventDetails = {
        "29954371-3dd6-4d97-bb45-3095fe7dee71": {
          streetAddress:"Rue du Collège",
          addressLocality:"Longué-Jumelles",
          postalCode:"49160",
          organizer:"Longué Run & Trail 49",
          offerUrl:"https://www.timepulse.fr/evenements/voir/3529/corrida-de-longue-2026-longue-jumelles"
        },
        "d98a1f82-c54b-4982-8f58-4ee2c9d14123": {
          streetAddress:"Route du Plessis, à hauteur de la place du 8-Mai-1945",
          addressLocality:"La Meignanne",
          postalCode:"49770",
          organizer:"Association Course à pied La Meignanne",
          offerUrl:"https://www.rondedenoel.com/"
        }
      };
      const verifiedDetails = verifiedEventDetails[String(course.id)] || null;
      const eventSchema = {
        "@context":"https://schema.org",
        "@type":"SportsEvent",
        "name":course.race_name||"Course à venir",
        "startDate":String(course.race_date||"").slice(0,10),
        ...(verifiedDetails?{"endDate":String(course.race_date||"").slice(0,10)}:{}),
        ...(course.is_editorial&&course.date_status==="estimated"?{}:{eventStatus:"https://schema.org/EventScheduled"}),
        "url":SITE+upcomingPath(course),
        "description":(course.description||("Course à venir en "+(course.department||"Sarthe, Mayenne ou Maine-et-Loire")))+(course.is_editorial&&course.date_status==="estimated"?" Date prévisionnelle, à confirmer auprès de l’organisateur.":""),
        ...(course.location?{location:{"@type":"Place","name":course.location,...(verifiedDetails?{"address":{"@type":"PostalAddress","streetAddress":verifiedDetails.streetAddress,"addressLocality":verifiedDetails.addressLocality,"postalCode":verifiedDetails.postalCode,"addressCountry":"FR"}}:{})}}:{}),
        ...(verifiedDetails?{
          "organizer":{"@type":"Organization","name":verifiedDetails.organizer},
          "offers":{"@type":"Offer","url":verifiedDetails.offerUrl,"availability":"https://schema.org/SoldOut"}
        }:{}),
        ...(course.poster_url&&/^https:\/\//i.test(course.poster_url)?{image:course.poster_url}:{})
      };
      const schemaScript = "<script type=\"application/ld+json\">"+JSON.stringify(eventSchema).replace(/</g,"\\u003c")+"</script>";
      const body="<h1>"+esc(course.race_name||"Course à venir")+"</h1><p>"+esc(dateFR(course.race_date))+" · "+esc(course.distance||"Distance à préciser")+" · "+esc(course.department||"")+"</p><p>"+esc(course.location||"")+"</p>"+dateNote+poster+"<p>"+esc(course.description||"Retrouvez les informations publiques de cette épreuve sur ELO COURSE.")+"</p>"+registration+source+"<p><a href=\"/courses-a-venir\">Retour au calendrier des courses à venir</a></p>"+schemaScript;
      return new Response(layout({title,description,canonical:SITE+upcomingPath(course),body}),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"public, max-age=300"}});
    } catch(e) {
      return new Response("Fiche de course momentanément indisponible.",{status:503,headers:{"content-type":"text/plain; charset=utf-8","retry-after":"60"}});
    }
  }
  const sections = path.startsWith("/rubrique/") ? await getSections(env) : [];
  const section = sections.find(item => item.path === path);
  if (section) {
    const copyByView = {
      rank:["Classement ELO des coureurs en Sarthe, Mayenne et Maine-et-Loire","Consultez le classement ELO des coureurs établi à partir des résultats de courses sur route et de courses nature en Sarthe (72), Mayenne (53) et Maine-et-Loire (49). ELO COURSE propose des classements généraux et territoriaux, ainsi que des vues par discipline, sexe et catégorie."],
      races:["Résultats des courses sur route et courses nature en Sarthe, Mayenne et Maine-et-Loire","Consultez les résultats, classements et chronos des courses sur route et des courses nature en Sarthe (72), Mayenne (53) et Maine-et-Loire (49). Chaque fiche présente la date, la distance et les résultats disponibles. Les résultats publiés alimentent le classement ELO des coureurs."],
      ghost:["Mode Ghost – simulation ELO COURSE","Le Mode Ghost est un espace de simulation permettant de comparer des performances, des chronos et des évolutions ELO. Les simulations sont indépendantes du classement officiel et ne modifient aucun résultat publié."],
      chrono:["Chronométreurs et résultats de course","ELO COURSE rassemble les classements et chronos communiqués par les organisateurs et chronométreurs des courses en Sarthe, Mayenne et Maine-et-Loire. Les résultats vérifiés servent de base aux fiches de courses et au calcul du classement ELO."],
      help:["Règlement du classement ELO COURSE","Le classement ELO COURSE mesure les performances relatives des coureurs à partir des résultats des épreuves enregistrées. Chaque résultat validé peut faire évoluer le score du coureur. Le classement est conservé dans le temps et permet de comparer les performances au sein des territoires et des disciplines couvertes."]
    };
    const known = copyByView[section.view] || ["Rubrique "+section.label,"Retrouvez cette rubrique publique du site ELO COURSE, consacré aux classements et aux résultats de course à pied en Sarthe, Mayenne et Maine-et-Loire."];
    const title = known[0];
    const description = known[1];
    const details = section.view === "rank"
      ? `<section class="panel"><h2>Un classement construit à partir des résultats</h2><p>Le score ELO évolue en fonction des confrontations entre les coureurs présents sur une même épreuve. Il tient compte du niveau relatif des participants et de leur performance chronométrique. Un coureur peut ainsi progresser au fil des courses, sans repartir de zéro à chaque nouvelle saison.</p><h2>Neuf classements pour suivre les performances</h2><p>Les classements couvrent les courses sur route et les courses nature dans les trois départements : Sarthe (72), Mayenne (53) et Maine-et-Loire (49). Ils comprennent les classements par territoire et discipline, ainsi que les classements généraux. Des vues par sexe et par catégorie d’âge permettent de situer chaque performance. Les neuf classements sont également accessibles directement en HTML, avec un Top 50 lisible par les moteurs de recherche.</p><ul><li><a href="/classement-elo/general">Général · Route et courses nature</a></li><li><a href="/classement-elo/route">Général · Route</a></li><li><a href="/classement-elo/nature">Général · Courses nature</a></li><li><a href="/classement-elo/route-sarthe">Route · Sarthe</a></li><li><a href="/classement-elo/route-mayenne">Route · Mayenne</a></li><li><a href="/classement-elo/route-maine-et-loire">Route · Maine-et-Loire</a></li><li><a href="/classement-elo/nature-sarthe">Nature · Sarthe</a></li><li><a href="/classement-elo/nature-mayenne">Nature · Mayenne</a></li><li><a href="/classement-elo/nature-maine-et-loire">Nature · Maine-et-Loire</a></li></ul><a class="cta" href="/?view=rank">Consulter les classements ELO interactifs</a></section>`
      : section.view === "races"
      ? `<section class="panel"><h2>Des fiches de courses et des résultats vérifiés</h2><p>Chaque fiche de course regroupe les informations disponibles sur l’épreuve : nom, date, distance, classement d’arrivée et chronos. Les résultats incomplets ou en attente de vérification ne sont pas présentés comme des résultats validés.</p><p>Les résultats validés contribuent au classement ELO. Les identités des participants ne sont affichées publiquement que dans le respect des autorisations de publication. Les résultats anonymisés restent comptabilisés sans révéler l’identité des coureurs.</p><h2>Un calendrier sur trois départements</h2><p>ELO COURSE se concentre sur la Sarthe (72), la Mayenne (53) et le Maine-et-Loire (49), pour les courses sur route et les courses nature.</p><a class="cta" href="/?view=races">Consulter les résultats des courses</a><a class="cta" href="/courses-a-venir">Découvrir les courses à venir</a></section>`
      : section.view === "help"
      ? `<section class="panel"><h2>Comment fonctionne le classement ?</h2><p>Le classement ELO compare les performances relatives des participants à une même course. Le score d’un coureur évolue selon le résultat obtenu par rapport au niveau ELO des autres participants. Le calcul tient également compte de l’écart chronométrique lorsque les temps sont disponibles.</p><h2>Progression et historique</h2><p>Les points ELO évoluent au fil des résultats validés. Le classement conserve l’historique des performances : il ne repart pas automatiquement à 1 500 points au début d’une nouvelle saison. Une course ajoutée au site peut donc enrichir l’historique sportif et faire évoluer le classement des coureurs concernés.</p><h2>Territoire et disciplines</h2><p>Le périmètre public d’ELO COURSE couvre la Sarthe (72), la Mayenne (53) et le Maine-et-Loire (49), avec des classements pour les courses sur route et les courses nature. Les classements généraux et par département permettent de suivre les performances à différentes échelles.</p><h2>Fiabilité des résultats</h2><p>Seuls les résultats validés sont pris en compte dans le classement. Les lignes en attente de vérification ne sont pas considérées comme des résultats définitifs. Les données nominatives ne sont publiées que lorsque les conditions d’autorisation sont réunies.</p><a class="cta" href="/?view=help">Lire le règlement dans ELO COURSE</a><a class="cta" href="/?view=rank">Voir le classement</a></section>`
      : `<a class="cta" href="/?view=${encodeURIComponent(section.view)}">Ouvrir cette rubrique dans ELO COURSE</a>`;
    return new Response(layout({title,description,canonical:SITE+section.path,body:`<h1>${esc(title)}</h1><p>${esc(description)}</p><p>Le site couvre la Sarthe, la Mayenne et le Maine-et-Loire.</p>${details}`}),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"public, max-age=300"}});
  }
  if (!path.startsWith("/coureur/") && !path.startsWith("/course/")) return null;
  let data;
  try { data=await getData(env); } catch(e) { return new Response("Fiche momentanément indisponible. Réessayez dans quelques instants.",{status:503,headers:{"content-type":"text/plain; charset=utf-8","retry-after":"60"}}); }
  if (path.startsWith("/coureur/")) {
    const id=parseId(path,"/coureur/");
    const runner=publicRunners(data).find(r=>String(r.id)===id);
    const consentedIds=await getConsentIds();
    if (!runner || !consentedIds.has(String(runner.id))) return new Response("Cette fiche coureur n’est pas publiée.",{status:404,headers:{"content-type":"text/plain; charset=utf-8","x-robots-tag":"noindex","cache-control":"no-store"}});
    const results=[];
    for (const race of data.races || []) for (const item of race.results || []) if (!item.pending && String(item.id)===id) results.push({race,item});
    results.sort((a,b)=>String(b.race.date||"").localeCompare(String(a.race.date||"")));
    const latest=results.slice(0,30);
    const title=runner.name+" – Profil coureur ELO COURSE";
    const description="Retrouvez les résultats de "+runner.name+" en course à pied en Sarthe, Mayenne et Maine-et-Loire sur ELO COURSE.";
    const body=`<h1>${esc(runner.name)}</h1><p class="muted">Profil coureur · ELO COURSE</p><div class="stats"><div class="stat"><strong>${results.length}</strong>course(s) classée(s)</div></div><section class="panel"><h2>Résultats de course</h2>${latest.length?'<ol class="list">'+latest.map(({race,item})=>'<li><a href="'+esc(SITE+racePath(race))+'"><strong>'+esc(race.name||"Course")+'</strong></a> · '+esc(dateFR(race.date))+' · '+esc(race.dist||"Distance non précisée")+(item.rk?' · '+esc(item.rk)+'e':'')+(fmtTime(item.time)?' · '+esc(fmtTime(item.time)):'')+'</li>').join("")+'</ol>':'<p>Aucun résultat détaillé disponible.</p>'}${results.length>30?'<p class="muted">Les 30 résultats les plus récents sont affichés sur cette page.</p>':''}</section><p>Découvrez également le <a href="/rubrique/classement">classement ELO des coureurs</a> et les <a href="/rubrique/courses">résultats des courses</a> en Sarthe, Mayenne et Maine-et-Loire.</p><a class="cta" href="/#profil=${encodeURIComponent(String(runner.id))}">Ouvrir le profil dans ELO COURSE</a><a href="/">Retour au site</a>`;
    return new Response(layout({title,description,canonical:SITE+profilePath(runner),body,robots:"index,follow"}),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"public, max-age=300"}});
  }
  const id=parseId(path,"/course/");
  const race=(data.races||[]).find(r=>String(r.id)===id);
  const today = new Intl.DateTimeFormat("fr-CA",{timeZone:"Europe/Paris"}).format(new Date());
  const hasResults = !!(race && (race.results||[]).some(x=>x && !x.pending));
  const isUpcoming = !!(race && race.date && String(race.date).slice(0,10) >= today && !hasResults);
  if (!race || (!hasResults && !isUpcoming)) return new Response("Course introuvable",{status:404,headers:{"content-type":"text/plain; charset=utf-8","x-robots-tag":"noindex"}});
  const consentedIds=await getConsentIds();
  const byId=new Map(publicRunners(data).map(r=>[String(r.id),r]));
  const results=(race.results||[]).filter(Boolean).slice().sort((a,b)=>(Number(a.rk)||999999)-(Number(b.rk)||999999));
  const raceDistanceKm=distanceKm(race.dist);
  const raceYear=race.date?String(race.date).slice(0,4):"";
  const isMaineLibre = String(race.id) === "mws0hb9ed72c";
  const isSaintSaturninCorrida = ["mxlvpq27snu5","mxlvhcz7on2t"].includes(String(race.id));
  const isNuilleSurVicoin = ["mxlzqr7qnmn4","mxlzupveb859"].includes(String(race.id));
  const raceName = String(race.name||"Course à pied").trim();
  const raceTitleName = isSaintSaturninCorrida ? "Corrida Nature de Saint-Saturnin" : (isNuilleSurVicoin ? "Course nature de Nuillé-sur-Vicoin" : (raceName.replace(/\s*\([^)]*\)\s*$/, "").trim() || raceName));
  const raceCity = isSaintSaturninCorrida ? "Saint-Saturnin" : (isNuilleSurVicoin ? "Nuillé-sur-Vicoin" : String(race.city||race.commune||race.town||race.location||"").trim());
  const raceDepartment = String(race.department||race.departement||"").trim();
  const racePlaceLabel = raceCity || raceDepartment;
  const racePlaceText = raceCity
    ? " à "+raceCity+(raceDepartment?" ("+raceDepartment+")":"")
    : (raceDepartment?" en "+raceDepartment:"");
  const racePlaceH1 = raceCity ? " à "+raceCity : (raceDepartment?" en "+raceDepartment:"");
  const raceDateLabel = dateFR(race.date);
  const raceDistanceLabel = String(race.dist||"course à pied").trim();
  const sameRaceYearCount=(data.races||[]).filter(other=>other&&other.name&&slug(other.name)===slug(race.name)&&String(other.date||"").slice(0,4)===raceYear).length;
  const raceDisambiguator=sameRaceYearCount>1?" – "+raceDistanceLabel:"";
  const title = isUpcoming
    ? raceName+" – Course à venir"+(raceYear?" "+raceYear:"")+" | ELO COURSE"
    : "Résultats "+raceTitleName+(raceYear?" "+raceYear:"")+racePlaceText+raceDisambiguator+" | ELO COURSE";
  const descriptionSource = isUpcoming
    ? "Course à venir : "+raceName+" · "+raceDistanceLabel+" · "+raceDateLabel+". Calendrier des courses en Sarthe, Mayenne et Maine-et-Loire sur ELO COURSE."
    : "Résultats "+raceName+" du "+raceDateLabel+racePlaceText+" : "+raceDistanceLabel+", "+results.length+" classés, chronos et classement ELO COURSE.";
  const description = descriptionSource.length>160
    ? descriptionSource.slice(0,157).replace(/\s+\S*$/,"")+"…"
    : descriptionSource;
  const relatedEditions=(data.races||[]).filter(other=>{
    if(!race.name||!other||!other.name||String(other.id)===String(race.id)||slug(other.name)!==slug(race.name)||String(other.dist||"")!==String(race.dist||"")) return false;
    const sameDepartment=raceDepartment&&String(other.department||other.departement||"")===raceDepartment;
    const sameLocation=race.location&&String(other.location||"")===String(race.location);
    return !!(sameDepartment||sameLocation);
  }).sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")));
  const relatedEditionsHtml=relatedEditions.length
    ? '<section class="race-panel"><h2>Autres éditions de cette course</h2><ul class="list">'+relatedEditions.map(other=>'<li><a href="'+esc(SITE+racePath(other))+'">'+esc(other.name||raceName)+' · '+esc(String(other.date||"").slice(0,4)||dateFR(other.date))+' · '+esc(other.dist||"distance non précisée")+'</a></li>').join("")+'</ul></section>'
    : "";
  // Les classements officiels publiés par les organisateurs sont affichés nominativement.
  // Une demande de retrait peut être adressée à ELO COURSE via la page de contact.
  const resultRunnerName=x=>{const r=x.id!=null?byId.get(String(x.id)):null;return r&&validName(r.name)?r.name:(x.pendingName&&validName(x.pendingName)?x.pendingName:"");};
  const publicResultRows=results.map(x=>{const rawName=resultRunnerName(x);if(!rawName)return "";const name=esc(rawName);const pace=racePace(x.time,raceDistanceKm),speed=raceSpeed(x.time,raceDistanceKm);return '<li>'+(x.rk?'<strong>'+esc(x.rk)+'e</strong> · ':'')+name+(fmtTime(x.time)?' · <span class="race-time">'+esc(fmtTime(x.time))+'</span>':'')+(pace?'<span class="race-pace">'+esc(pace)+'</span>':'')+(speed?'<span class="race-speed">'+esc(speed)+'</span>':'')+'</li>';}).filter(Boolean);
  const resultList=results.map(x=>{
    const r=byId.get(String(x.id));
    const rawName=resultRunnerName(x);
    const name=rawName?esc(rawName):'<span>Nom non disponible</span>';
    const pace=racePace(x.time,raceDistanceKm),speed=raceSpeed(x.time,raceDistanceKm); return '<li>'+(x.rk?'<strong>'+esc(x.rk)+'e</strong> · ':'')+name+(fmtTime(x.time)?' · <span class="race-time">'+esc(fmtTime(x.time))+'</span>':'')+(pace?'<span class="race-pace">'+esc(pace)+'</span>':'')+(speed?'<span class="race-speed">'+esc(speed)+'</span>':'')+'</li>';
  }).join("");
  const anonymizedCount=Math.max(0,results.length-publicResultRows.length);
  const podium=results.slice(0,3).map((x,i)=>{const rawName=resultRunnerName(x);const name=rawName?esc(rawName):'Nom non disponible';return '<div class="race-podium-card"><span class="race-podium-place">'+(x.rk||i+1)+'e</span><strong>'+name+'</strong><span>'+esc(fmtTime(x.time)||"Chrono non renseigné")+'</span></div>';}).join("");
  const winnerResult=results.find(x=>Number(x.rk)===1)||results[0]||null;
  const winnerRunner=winnerResult?byId.get(String(winnerResult.id)):null;
  const winnerLabel=winnerResult&&resultRunnerName(winnerResult)
    ? String(resultRunnerName(winnerResult))
    : (Number(winnerResult?.rk)===1?"Le premier classé":"Le meilleur résultat disponible");
  const winnerTime=winnerResult?fmtTime(winnerResult.time):"";
  const resultIntro="La "+raceTitleName+" a eu lieu le "+(raceDateLabel||"à la date indiquée")+racePlaceText+(race.dist?" sur "+race.dist:"")+". "+results.length.toLocaleString("fr-FR")+" participant(s) classé(s) figurent sur cette fiche. "+(winnerTime?(winnerLabel+" a réalisé "+winnerTime+"."):"Les chronos disponibles sont présentés dans le classement ci-dessous.")+" Les résultats validés alimentent le classement ELO COURSE.";
  const resultHeading="Résultats "+raceTitleName+(raceYear?" "+raceYear:"")+racePlaceH1+raceDisambiguator;
  const pageSize=results.length>1000?200:100;
  const resultRows=resultList?'<div class="race-runner-search"><label for="race-runner-search-input">Rechercher un coureur dans ce classement</label><div class="race-runner-search-line"><input id="race-runner-search-input" type="search" placeholder="Nom ou prénom du coureur" autocomplete="off"><button type="button" id="race-runner-search-go">Rechercher</button></div><p id="race-runner-search-status" aria-live="polite">Tape le nom ou le prénom pour retrouver directement sa place.</p></div><div class="race-pagination" data-page-size="'+pageSize+'"><button type="button" data-page-prev disabled>← Précédent</button><span data-page-status>Page 1</span><label>Aller au rang <input type="number" min="1" max="'+results.length+'" value="1" data-rank-input></label><button type="button" data-rank-go>Voir</button><button type="button" data-page-next>Suivant →</button></div><ol class="race-ranking-list">'+resultList+'</ol><div class="race-pagination race-pagination-bottom" data-page-size="'+pageSize+'"><button type="button" data-page-prev disabled>← Précédent</button><span data-page-status>Page 1</span><label>Aller au rang <input type="number" min="1" max="'+results.length+'" value="1" data-rank-input></label><button type="button" data-rank-go>Voir</button><button type="button" data-page-next>Suivant →</button></div><script>(()=>{const start=()=>{const list=document.querySelector(".race-ranking-list");if(!list||list.dataset.paginated)return;list.dataset.paginated="1";const rows=Array.from(list.querySelectorAll(":scope > li"));const size=Number(document.querySelector(".race-pagination").dataset.pageSize)||100;const pages=Math.max(1,Math.ceil(rows.length/size));let page=0;const controls=Array.from(document.querySelectorAll(".race-pagination"));const searchInput=document.getElementById("race-runner-search-input"),searchStatus=document.getElementById("race-runner-search-status");const normalize=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");const searchRunner=()=>{const q=normalize(searchInput?.value);if(!q){if(searchStatus)searchStatus.textContent="Saisis un nom ou un prénom pour lancer la recherche.";searchInput?.focus();return}const terms=q.split(" ");const found=rows.findIndex(row=>{const txt=normalize(row.textContent);return terms.every(term=>txt.includes(term))});if(found<0){if(searchStatus)searchStatus.textContent="Aucun coureur trouvé dans ce classement. Vérifie l’orthographe.";return}page=Math.floor(found/size);show();const row=rows[found];if(searchStatus){const rank=row.querySelector("strong")?.textContent.trim(),name=row.querySelector("a, span:not(.race-time):not(.race-pace):not(.race-speed)")?.textContent.trim(),time=row.querySelector(".race-time")?.textContent.trim(),pace=row.querySelector(".race-pace")?.textContent.trim(),speed=row.querySelector(".race-speed")?.textContent.trim();const details=[rank,name,time,pace,speed].filter(Boolean).join(" · ");searchStatus.textContent="Trouvé : "+details+" · rang "+(found+1)+"."; }row.scrollIntoView({behavior:"smooth",block:"center"});row.style.outline="2px solid #f59e0b";row.style.borderRadius="8px";setTimeout(()=>{row.style.outline="";},2600)};document.getElementById("race-runner-search-go")?.addEventListener("click",searchRunner);searchInput?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();searchRunner()}});const show=()=>{rows.forEach((row,i)=>{row.hidden=i<page*size||i>=(page+1)*size});controls.forEach(c=>{const status=c.querySelector("[data-page-status]"),prev=c.querySelector("[data-page-prev]"),next=c.querySelector("[data-page-next]"),input=c.querySelector("[data-rank-input]");if(status)status.textContent="Page "+(page+1)+" / "+pages+" · "+Math.min(rows.length,page*size+1)+" à "+Math.min(rows.length,(page+1)*size);if(prev)prev.disabled=page===0;if(next)next.disabled=page>=pages-1;if(input)input.value=String(page*size+1)});};controls.forEach(c=>{c.querySelector("[data-page-prev]")?.addEventListener("click",()=>{page=Math.max(0,page-1);show();list.scrollIntoView({behavior:"smooth",block:"start"})});c.querySelector("[data-page-next]")?.addEventListener("click",()=>{page=Math.min(pages-1,page+1);show();list.scrollIntoView({behavior:"smooth",block:"start"})});c.querySelector("[data-rank-go]")?.addEventListener("click",()=>{const n=Number(c.querySelector("[data-rank-input]")?.value||1);if(Number.isFinite(n)&&n>=1&&n<=rows.length){page=Math.min(pages-1,Math.floor((n-1)/size));show();list.scrollIntoView({behavior:"smooth",block:"start"})}})});show();document.getElementById("race-results")?.scrollIntoView({behavior:"instant",block:"start"})};if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start()})();</script>':'<p class="race-empty">Les résultats de cette épreuve sont comptabilisés, mais aucune identité de participant n’est actuellement publiée sur cette fiche.</p>';
  const body=isUpcoming
    ? '<main class="race-page" id="top"><a class="race-top" href="#top" aria-label="Remonter en haut de la page">↑ Haut de page</a><a class="race-back" href="/courses-a-venir">← Toutes les courses à venir</a><header class="race-hero"><span class="race-eyebrow">ELO COURSE · AGENDA RUNNING</span><h1>'+esc(race.name||"Course à venir")+'</h1><p class="race-subtitle">'+esc(dateFR(race.date))+' · '+esc(race.dist||"Distance non précisée")+' · '+esc(racePlaceLabel||"Sarthe · Mayenne · Maine-et-Loire")+'</p><div class="race-stats"><div><strong>À venir</strong><span>Statut de l’épreuve</span></div><div><strong>'+esc(race.dist||"—")+'</strong><span>Distance</span></div><div><strong>'+esc(race.department||race.departement||"49 · 53 · 72")+'</strong><span>Territoire</span></div></div></header><section class="race-panel"><h2>À propos de cette course</h2><p>Cette épreuve figure au calendrier public d’ELO COURSE. Les résultats seront affichés lorsqu’ils auront été publiés et intégrés au classement.</p></section><a class="race-cta" href="/courses-a-venir">Voir toutes les courses à venir</a></main>'
    : '<main class="race-page"><a class="race-back" href="/rubrique/courses">← Tous les résultats des courses</a><header class="race-hero"><span class="race-eyebrow">ELO COURSE · FICHE RÉSULTAT</span><h1>'+esc(isUpcoming?raceName:resultHeading)+'</h1><p class="race-subtitle">'+(isMaineLibre?"21 novembre 2026 · 10 km · départ du Mans, arrivée à Allonnes (Sarthe)":esc(dateFR(race.date))+" · "+esc(race.dist||"Distance non précisée")+(racePlaceLabel?" · "+esc(racePlaceLabel):""))+'</p><p class="race-intro">'+(isUpcoming?"Cette épreuve figure au calendrier public d’ELO COURSE. Les résultats seront affichés lorsqu’ils auront été publiés et intégrés au classement.":esc(resultIntro))+'</p><div class="race-stats"><div><strong>'+results.length.toLocaleString("fr-FR")+'</strong><span>Résultats intégrés</span></div><div><strong>'+publicResultRows.length.toLocaleString("fr-FR")+'</strong><span>Noms affichés</span></div><div><strong>'+esc(race.dist||"—")+'</strong><span>Distance</span></div></div></header>'+(podium?'<section class="race-panel"><h2>Le podium</h2><div class="race-podium">'+podium+'</div></section>':'')+'<section class="race-panel" id="race-results" style="scroll-margin-top:16px"><div class="race-ranking-heading"><div><span class="race-eyebrow">CLASSEMENT OFFICIEL</span><h2>Résultats détaillés</h2></div><span class="race-count">'+results.length.toLocaleString("fr-FR")+' classé(s)</span></div>'+resultRows+(anonymizedCount?'<p class="race-privacy">'+anonymizedCount.toLocaleString("fr-FR")+' résultat(s) ne disposent pas d’un nom exploitable dans les données reçues.</p>':'')+'</section>'+relatedEditionsHtml+'<nav class="race-bottom-links"><a class="race-cta" href="/?course='+encodeURIComponent(String(race.id))+'">Voir le classement interactif complet</a><a class="race-secondary" href="/rubrique/classement">Consulter le classement ELO</a><a class="race-secondary" href="/courses-a-venir">Prochaines courses</a></nav></main>';
  const raceUrl = SITE+racePath(race);
  const eventSchema = {
    "@context":"https://schema.org",
    "@type":"SportsEvent",
    "name":raceTitleName||"Course à pied",
    ...(race.date?{"startDate":String(race.date).slice(0,10)}:{}),
    "eventStatus":isUpcoming?"https://schema.org/EventScheduled":"https://schema.org/EventCompleted",
    "url":raceUrl,
    "description":description,
    ...(race.location?{"location":{"@type":"Place","name":race.location}}:{})
  };
  const breadcrumbSchema = {
    "@context":"https://schema.org",
    "@type":"BreadcrumbList",
    "itemListElement":[
      {"@type":"ListItem","position":1,"name":"Accueil","item":SITE+"/"},
      {"@type":"ListItem","position":2,"name":"Résultats des courses","item":SITE+"/rubrique/courses"},
      {"@type":"ListItem","position":3,"name":race.name||"Course","item":raceUrl}
    ]
  };
  const structuredData = '<script type="application/ld+json">'+JSON.stringify(eventSchema).replace(/</g,"\\u003c")+'</script>'
    +'<script type="application/ld+json">'+JSON.stringify(breadcrumbSchema).replace(/</g,"\\u003c")+'</script>';
  const internalLinks = '<nav aria-label="Explorer ELO COURSE"><p><a href="/rubrique/courses">Tous les résultats des courses</a> · <a href="/rubrique/classement">Classement ELO des coureurs</a> · <a href="/courses-a-venir">Courses à venir</a></p></nav>';
  return new Response(layout({title,description,canonical:raceUrl,body:body+internalLinks+structuredData,extraHead:"<style>.race-page{max-width:980px;margin:26px auto 48px;padding:0 16px;color:#eaf1f5;font-family:system-ui,-apple-system,Segoe UI,sans-serif}.race-page a{color:inherit}.race-back{display:inline-flex;margin:0 0 14px;color:#b9c9d7!important;text-decoration:none;font-weight:700;font-size:.9rem}.race-hero{position:relative;overflow:hidden;padding:clamp(22px,5vw,42px);border:1px solid rgba(226,190,112,.3);border-radius:24px;background:radial-gradient(circle at 90% 10%,rgba(228,166,75,.22),transparent 34%),linear-gradient(140deg,#10263a,#1b3c4b 70%,#243f45);box-shadow:0 18px 42px rgba(0,0,0,.2)}.race-eyebrow{display:block;color:#f0c77b;font-size:.72rem;font-weight:900;letter-spacing:.14em;text-transform:uppercase}.race-hero h1{max-width:800px;margin:12px 0;font-size:clamp(1.8rem,5vw,3rem);line-height:1.12;color:#fff}.race-subtitle{margin:0;color:#d4e0e6;font-weight:700;line-height:1.6}.race-intro{max-width:780px;color:#e1e9ed;line-height:1.75;margin:20px 0 0}.race-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:25px}.race-stats>div{padding:14px 15px;border:1px solid rgba(255,255,255,.13);border-radius:14px;background:rgba(255,255,255,.07);min-width:0}.race-stats strong{display:block;color:#f4d28f;font-size:clamp(1.05rem,3vw,1.55rem);overflow-wrap:anywhere}.race-stats span{display:block;margin-top:4px;color:#c7d4da;font-size:.78rem}.race-panel{margin:18px 0;padding:clamp(17px,3vw,26px);border:1px solid #385266;border-radius:20px;background:linear-gradient(145deg,#172d40,#102334);color:#eaf1f5;box-shadow:0 10px 28px rgba(0,0,0,.2)}.race-panel h2{margin:0 0 16px;color:#f2d18f;font-size:1.35rem}.race-podium{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.race-podium-card{display:flex;flex-direction:column;gap:8px;min-width:0;padding:15px 12px;border:1px solid #38566b;border-radius:14px;background:#20384a;color:#f1f5f8}.race-podium-card:first-child{background:linear-gradient(145deg,#4a3a20,#263b4b);border-color:#b88b43}.race-podium-place{color:#a87927;font-size:1.5rem;font-weight:900}.race-podium-card strong{overflow-wrap:anywhere;font-size:.95rem}.race-podium-card strong a{text-decoration:none;color:#f4d28f}.race-podium-card>span:last-child{color:#c3d2dc;font-variant-numeric:tabular-nums;font-weight:800}.race-ranking-heading{display:flex;align-items:end;justify-content:space-between;gap:12px;flex-wrap:wrap}.race-ranking-heading h2{margin:5px 0 0}.race-count{padding:7px 11px;border-radius:999px;background:#263f52;color:#dbe8ef;font-size:.8rem;font-weight:800}.race-pagination{display:flex;align-items:center;justify-content:center;gap:9px;flex-wrap:wrap;margin:16px 0;padding:12px;border:1px solid #385266;border-radius:13px;background:#1b3448;color:#eaf1f5;font-size:.85rem}.race-pagination button{border:1px solid #60798b;border-radius:8px;padding:8px 11px;background:#29475d;color:#fff;font-weight:800;cursor:pointer}.race-pagination button:disabled{opacity:.4;cursor:not-allowed}.race-pagination label{display:flex;align-items:center;gap:6px}.race-pagination input{width:82px;padding:7px;border:1px solid #60798b;border-radius:7px;background:#102638;color:#fff}.race-ranking-list li[hidden]{display:none!important}.race-pagination-bottom{margin-top:18px}.race-runner-search{margin:14px 0 18px;padding:14px;border:1px solid #345168;border-radius:12px;background:#102235}.race-runner-search label{display:block;margin-bottom:7px;font-weight:800;color:#f1f5f9}.race-runner-search-line{display:flex;gap:8px;align-items:center}.race-runner-search-line input{flex:1;min-width:0;margin:0;padding:11px 12px;border:1px solid #45627a;border-radius:9px;background:#091729;color:#fff;font:inherit}.race-runner-search-line button{flex:none;padding:11px 15px;border:0;border-radius:9px;background:#f59e0b;color:#172033;font-weight:900;cursor:pointer}.race-runner-search p{margin:7px 0 0;color:#b8c7d6;font-size:.86rem}.race-ranking-list{list-style:none;counter-reset:none;margin:0;padding:0}.race-ranking-list li{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:44px;padding:9px 10px;border-bottom:1px solid #30495c;color:#e0eaf0;font-variant-numeric:tabular-nums}.race-ranking-list li:nth-child(odd){background:rgba(255,255,255,.035)}.race-ranking-list li strong{min-width:34px;color:#b17d2b}.race-ranking-list li a{color:#f2cd84;text-decoration:none;font-weight:750}.race-ranking-list li a:hover{text-decoration:underline}.race-privacy,.race-empty{color:#b7c8d3;font-size:.85rem;line-height:1.6}.race-time{font-weight:850;color:#fff}.race-pace,.race-speed{padding:3px 7px;border-radius:7px;background:#29475d;color:#dbe9f0;font-size:.78rem;font-weight:750;white-space:nowrap}.race-top{position:sticky;top:8px;float:right;z-index:5;margin:0 0 8px;padding:8px 11px;border:1px solid #526c7d;border-radius:999px;background:#1a3448;color:#f4d28f!important;text-decoration:none;font-size:.8rem;font-weight:800}.race-cta,.race-secondary{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 16px;border-radius:12px;background:#d78a32;color:#1c2630!important;text-decoration:none;font-weight:850}.race-secondary{background:#eaf0f3;color:#29465a!important}.race-bottom-links{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}@media(max-width:600px){.race-stats{gap:7px}.race-stats>div{padding:11px 9px}.race-stats span{font-size:.7rem}.race-podium{grid-template-columns:1fr}.race-podium-card{display:grid;grid-template-columns:42px minmax(0,1fr);align-items:center;gap:3px 9px}.race-podium-card>span:last-child{grid-column:2}.race-ranking-list li{padding:9px 5px;font-size:.9rem}}</style>"}),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"public, max-age=300"}});
}
async function addEloCourseAIWidget(response) {
  if (!response || !String(response.headers.get("content-type") || "").includes("text/html")) return response;
  const html=await response.text();
  if (html.includes("/elo-course-ai.js")) return new Response(html,{status:response.status,statusText:response.statusText,headers:response.headers});
  const script='<script defer src="/elo-course-ai.js"></script>';
  const updated=html.includes("</body>")?html.replace("</body>",script+"</body>"):html+script;
  const headers=new Headers(response.headers);headers.delete("content-length");
  return new Response(updated,{status:response.status,statusText:response.statusText,headers});
}

let ghostDataCache = { at: 0, data: null, pending: null };
async function getGhostDataCached(env) {
  if (ghostDataCache.data && Date.now() - ghostDataCache.at < 20000) return ghostDataCache.data;
  if (ghostDataCache.pending) return ghostDataCache.pending;
  ghostDataCache.pending = getData(env).then(data => {
    ghostDataCache = { at: Date.now(), data, pending: null };
    return data;
  }).catch(error => {
    ghostDataCache.pending = null;
    throw error;
  });
  return ghostDataCache.pending;
}
function ghostNormalize(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function ghostSeconds(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const raw = String(value == null ? "" : value).trim();
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  if (raw.includes(":")) {
    const parts = raw.split(":").map(Number);
    if (parts.every(Number.isFinite)) return parts.reduce((total, part) => total * 60 + part, 0);
  }
  return 0;
}
function ghostFormatTime(value) {
  const total = Math.round(value), h = Math.floor(total / 3600), m = Math.floor(total % 3600 / 60), s = total % 60;
  return (h ? String(h).padStart(2, "0") + ":" : "") + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}
function ghostDepartment(course) {
  const raw = String(course.department || course.departement || course.dept || course.location || course.city || course.commune || "");
  const n = ghostNormalize(raw);
  if (/\b49\b/.test(raw) || n.includes("maine et loire")) return "49";
  if (/\b53\b/.test(raw) || n.includes("mayenne")) return "53";
  if (/\b72\b/.test(raw) || n.includes("sarthe")) return "72";
  return "";
}
function ghostDiscipline(course) {
  const values = [course.discipline, course.category, course.type, course.race_type, course.kind, course.name, course.nom].filter(Boolean).map(ghostNormalize);
  const distance = ghostNormalize(course.dist || course.distance);
  if (values.some(value => value.includes("trail")) || distance.includes("trail")) {
    const match = distance.match(/\d+(?:[.,]\d+)?/);
    let km = match ? Number(match[0].replace(",", ".")) : 0;
    if (!km && distance.includes("semi")) km = 21.0975;
    if (!km && distance.includes("marathon")) km = 42.195;
    return km > 0 && km < 21 ? "nature" : "trail";
  }
  if (values.some(value => value.includes("nature") || value.includes("cross")) || distance.includes("nature")) return "nature";
  if (values.some(value => value.includes("route") || value.includes("road"))) return "route";
  return "route";
}
function ghostDistance(course) {
  return distanceKm(course.dist || course.distance) || 0;
}
function ghostSex(value) {
  const v = String(value || "").trim().toUpperCase();
  if (["H", "M", "HOMME", "HOMMES", "MASCULIN", "MALE"].includes(v)) return "H";
  if (["F", "FEMME", "FEMMES", "FEMININ", "FÉMININ", "FEMALE"].includes(v)) return "F";
  return "";
}
function ghostRaceSummaries(data) {
  const runners = new Map((data.runners || []).filter(r => r && r.id != null).map(r => [String(r.id), r]));
  return (data.races || []).filter(course => course && course.id != null &&
    ["49", "53", "72"].includes(ghostDepartment(course)) &&
    ["route", "nature"].includes(ghostDiscipline(course)) &&
    Array.isArray(course.results) && course.results.some(result => result && !result.pending)
  ).map(course => {
    let count = 0, bestH = null, bestF = null;
    const seen = new Set();
    for (const result of course.results || []) {
      if (!result || result.pending || result.id == null || seen.has(String(result.id))) continue;
      const runner = runners.get(String(result.id));
      const time = ghostSeconds(result.time);
      if (!runner || !validName(runner.name) || !(time > 0)) continue;
      seen.add(String(result.id)); count++;
      const item = { time, timeText: ghostFormatTime(time), name: String(runner.name || "Coureur") };
      const sex = ghostSex(runner.sex);
      if (sex === "H" && (!bestH || time < bestH.time)) bestH = item;
      if (sex === "F" && (!bestF || time < bestF.time)) bestF = item;
    }
    if (!count) return null;
    return {
      id: String(course.id), name: String(course.name || course.nom || "Course"),
      date: String(course.date || ""), distance: ghostDistance(course),
      type: ghostDiscipline(course), participantCount: count,
      city: String(course.city || course.location || course.commune || ""),
      department: ghostDepartment(course), bestH, bestF
    };
  }).filter(Boolean).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
async function handleGhostData(request, env) {
  const url = new URL(request.url);
  try {
    const data = await getGhostDataCached(env);
    const type = url.searchParams.get("type") || "races";
    let payload;
    if (type === "races") {
      payload = { races: ghostRaceSummaries(data) };
    } else if (type === "participants") {
      const raceId = String(url.searchParams.get("raceId") || "");
      const course = (data.races || []).find(item => String(item && item.id) === raceId);
      if (!course) return Response.json({ error: "Cette course n'a pas été retrouvée dans les données ELO COURSE." }, { status: 404 });
      const runners = new Map((data.runners || []).filter(r => r && r.id != null).map(r => [String(r.id), r]));
      const all = [];
      const seen = new Set();
      for (const result of course.results || []) {
        if (!result || result.pending || result.id == null || seen.has(String(result.id))) continue;
        const runner = runners.get(String(result.id));
        const name = String(runner && (runner.name || runner.nom) || result.name || result.nom || "").trim();
        const time = ghostSeconds(result.time);
        if (!runner || !validName(name) || !(time > 0)) continue;
        seen.add(String(result.id));
        const rankRaw = result.rk != null ? result.rk : (result.rank != null ? result.rank : result.position);
        const rank = Number(rankRaw);
        all.push({
          id: String(runner.id), name,
          club: String(runner.club || result.club || ""),
          category: String(runner.cat || runner.category || ""),
          rank: Number.isFinite(rank) && rank > 0 ? rank : null,
          time, timeText: ghostFormatTime(time)
        });
      }
      all.sort((a, b) => {
        if (a.rank !== null && b.rank !== null && a.rank !== b.rank) return a.rank - b.rank;
        if (a.rank !== null && b.rank === null) return -1;
        if (a.rank === null && b.rank !== null) return 1;
        return a.time - b.time;
      });
      const query = ghostNormalize(url.searchParams.get("query") || "");
      const matches = query ? all.filter(r => ghostNormalize(r.name + " " + r.club).includes(query)) : all;
      payload = { raceId, totalParticipants: all.length, matchingCount: matches.length, participants: matches.slice(0, query ? 40 : 60), distance: ghostDistance(course) };
    } else {
      return Response.json({ error: "Type de données Ghost inconnu." }, { status: 400 });
    }
    return Response.json(payload, { headers: { "cache-control": "public, max-age=15, stale-while-revalidate=30" } });
  } catch (error) {
    return Response.json({ error: "Les données des courses sont momentanément indisponibles." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if(url.pathname==="/api/ghost-data" && request.method==="GET") return handleGhostData(request,env);
    if(url.pathname==="/api/elo-course-ai"){
      const origin=request.headers.get("origin")||"";
      const allowedOrigins=new Set(["https://elo-course.eu","https://www.elo-course.eu"]);
      if(request.method==="OPTIONS"){
        if(!allowedOrigins.has(origin))return new Response(null,{status:403});
        return new Response(null,{status:204,headers:{
          "access-control-allow-origin":origin,
          "access-control-allow-methods":"POST, OPTIONS",
          "access-control-allow-headers":"content-type",
          "access-control-max-age":"86400",
          "vary":"Origin"
        }});
      }
      if(request.method==="POST"){
        const response=await handleEloCourseAI(request,env);
        if(!allowedOrigins.has(origin))return response;
        const headers=new Headers(response.headers);
        headers.set("access-control-allow-origin",origin);
        headers.set("vary","Origin");
        return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
      }
    }
    if(request.method!=="GET"&&request.method!=="HEAD")return env.ASSETS.fetch(request);
    const response=await routeSEO(request,env);
    if(response){
      if(request.method==="HEAD")return new Response(null,{status:response.status,statusText:response.statusText,headers:response.headers});
      return addEloCourseAIWidget(response);
    }
    const assetResponse=await env.ASSETS.fetch(request);
    if(url.pathname==="/"&&url.search){
      const headers=new Headers(assetResponse.headers);headers.set("x-robots-tag","noindex, follow");
      const adjusted=new Response(assetResponse.body,{status:assetResponse.status,statusText:assetResponse.statusText,headers});
      return request.method==="HEAD"?new Response(null,{status:adjusted.status,headers:adjusted.headers}):addEloCourseAIWidget(adjusted);
    }
    if(url.pathname==="/"&&!url.search&&request.method==="GET"){
      const rendered=await renderHomepageNews(assetResponse,env);
      return addEloCourseAIWidget(rendered);
    }
    return request.method==="HEAD"?new Response(null,{status:assetResponse.status,statusText:assetResponse.statusText,headers:assetResponse.headers}):addEloCourseAIWidget(assetResponse);
  }
};

// Redéploiement de la version stable antérieure au chantier SEO.