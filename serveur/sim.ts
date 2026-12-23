// Simulation de la ruche virtuelle — fidèle à l'apiculture réelle :
// - le miel du corps appartient aux abeilles (réserves, on n'y touche jamais)
// - l'apiculteur ne récolte que le surplus operculé des hausses, dès la première année, au printemps comme en été ; jamais le miel du corps
// - couvain d’ouvrière : œuf 3 j, larve en cellule ouverte 6 j, puis prénymphe et nymphe sous opercule environ 12 j ; imago à 21 j
// - varroa qui se reproduit dans le couvain operculé, traitement sans hausses
// - frelon asiatique fin d'été / automne devant la planche d'envol
// - grappe hivernale, reprise de ponte fin d'hiver, miellées printemps puis été
//
// Le temps du jeu avance tout seul, même page fermée : par défaut
// 1 jour réel = 7 jours dans la ruche (réglable).

import {
  LECONS_EXPERT,
  LECONS_INTERMEDIAIRE,
  QUESTIONS_EXPERT,
  QUESTIONS_INTERMEDIAIRE,
} from "./encyclopedie";
import {
  LECONS_CONFIRME_LOT2,
  LECONS_INTERMEDIAIRE_LOT2,
  QUESTIONS_CONFIRME_LOT2,
  QUESTIONS_INTERMEDIAIRE_LOT2,
} from "./encyclopedie-lot2";
import {
  LECONS_CONFIRME_LOT3,
  LECONS_INTERMEDIAIRE_LOT3,
  QUESTIONS_CONFIRME_LOT3,
  QUESTIONS_INTERMEDIAIRE_LOT3,
} from "./encyclopedie-lot3";
import {
  LECONS_CONFIRME_LOT4,
  QUESTIONS_CONFIRME_LOT4,
} from "./encyclopedie-lot4";
import {
  climateProfileOf,
  departmentByCode,
  departmentView,
  effectiveDoy,
  DEPARTMENTS,
  OTHER_PLACE_CODE,
  type ClimateProfile,
  type DepartmentView,
} from "./departements";

export { DEPARTMENTS, OTHER_PLACE_CODE, departmentByCode, departmentView };
export type { DepartmentView };

/** Climat du département choisi par le joueur (plaine tempérée tant
 *  qu'il n'a pas encore choisi : on demande, on n'impose pas la Mayenne). */
export function climateOf(s: GameState): ClimateProfile {
  return climateProfileOf(s.departmentCode);
}

export interface Cohort {
  laidDay: number; // jour de jeu de la ponte (absolu)
  count: number;
}

/** Ouvrières adultes regroupées par jour de naissance, pour suivre leurs métiers selon l'âge. */
export interface WorkerCohort {
  birthDay: number; // jour de jeu de naissance (peut être négatif pour les 4 du départ)
  count: number;
}

export interface JournalEvent {
  gameDay: number;
  kind: string;
  message: string;
}

export type ActionType =
  | "nourrir"
  | "hausse"
  | "retirerHausse"
  | "traiter"
  | "pieges"
  | "recolter"
  | "diviser"
  | "laisserEssaimer"
  | "cueillirEssaim"
  | "choisirRace"
  | "signalerNidFrelons"
  | "planterFleurs"
  | "transhumer"
  | "recolterPollen"
  | "fabriquerBougies"
  | "lancerHydromel"
  | "livrerCommande"
  | "reduireEntree"
  | "vendreMiel"
  | "vendreBougies"
  | "vendrePollen"
  | "vendrePropolis"
  | "vendreHydromel"
  | "emprunter"
  | "rembourserPret"
  | "acheterRuchette"
  | "acheterRuche"
  | "acheterEnfumoir" | "acheterMateriel" | "basculerPlaqueFond" | "basculerGrilleReine" | "basculerVolets"
  | "compterVarroaSucre"
  | "compterVarroaLange"
  | "ouvrirVisite"
  | "refermerVisite" | "cocherReineVue"
  | "lireLecon" | "repondreQuiz" | "repondreDiagnostic"
  | "poserPointEau" | "ombragerRuche" | "testerHygiene" | "lirePlancheEnvol" | "missionHiver";

export type QueenRace = "noire" | "buckfast";
export type GameMode = "debutant" | "intermediaire" | "confirme";
export const GAME_MODES: { id: GameMode; label: string; desc: string }[] = [
  { id: "debutant", label: "Débutant · enfants", desc: "Mots très simples, conseils à chaque étape, questions faciles, erreurs très adoucies : la colonie ne meurt pas, prix divisés par deux." },
  { id: "intermediaire", label: "Intermédiaire", desc: "Le jeu complet avec conseils, parcours de première année et diagnostics." },
  { id: "confirme", label: "Confirmé · expert", desc: "Peu de conseils, décisions fines, conséquences réelles : faim, varroa, essaim perdu. Questions difficiles mises en avant." },
];
export function gameModeOf(s: GameState): GameMode { return s.gameMode ?? "intermediaire"; }

// ---------- Encyclopédie par niveaux ----------
// Base enfant : 47 leçons, 95 questions (déjà dans ce fichier).
// Objectifs cumulés : intermédiaire = le double (94 leçons, 190 questions),
// expert = le double encore (188 leçons, 380 questions). Les lots vérifiés
// s'ajoutent dans encyclopedie.ts, sans doublons et sans jamais effacer la
// progression : leçons lues et questions réussies restent acquises quand on
// change de mode, seul le niveau ouvert suit le mode de la colonie.
export const ENCYCLOPEDIA_LEVELS: {
  id: GameMode; label: string; short: string;
  targetLessons: number; targetQuestions: number; desc: string;
}[] = [
  { id: "debutant", label: "Enfant · base", short: "Enfant", targetLessons: 47, targetQuestions: 95, desc: "Mots simples, gros dessins, phrases courtes." },
  { id: "intermediaire", label: "Intermédiaire", short: "Intermédiaire", targetLessons: 94, targetQuestions: 190, desc: "Le double de la base : conduite, santé, miellées." },
  { id: "confirme", label: "Expert", short: "Expert", targetLessons: 188, targetQuestions: 380, desc: "Le double encore : élevage, sélection, maladies, qualité." },
];
export const LEVEL_RANK: Record<GameMode, number> = { debutant: 0, intermediaire: 1, confirme: 2 };
export function quizLevelOf(q: { level?: GameMode }): GameMode { return q.level ?? "debutant"; }
export function lessonLevelOf(l: { level?: GameMode }): GameMode { return l.level ?? "debutant"; }
export function levelLabelOf(level: GameMode): string {
  return ENCYCLOPEDIA_LEVELS.find((l) => l.id === level)?.label ?? level;
}
// Ensembles d'identifiants en cache par état : lessonUnlocked & co sont
// appelés des centaines de fois par snapshot, et un includes() linéaire
// sur 600 déblocages coûtait cher sur Cloudflare Workers (CPU limité).
// Le cache se reconstruit si le tableau change d'identité ou de taille.
type IdListField = "encyclopediaUnlocked" | "lessonsRead" | "quizDone" | "diagDone" | "questsDone" | "missionsDone" | "discoveries";
const idSetCache = new WeakMap<GameState, Map<IdListField, { arr: string[]; len: number; set: Set<string> }>>();
function idSet(s: GameState, field: IdListField): Set<string> {
  const arr = (s[field] ?? []) as string[];
  let byField = idSetCache.get(s);
  if (!byField) { byField = new Map(); idSetCache.set(s, byField); }
  const hit = byField.get(field);
  if (hit && hit.arr === arr && hit.len === arr.length) return hit.set;
  const set = new Set(arr);
  byField.set(field, { arr, len: arr.length, set });
  return set;
}

export function encyclopediaOf(s: GameState) {
  const mode = gameModeOf(s);
  const read = new Set(s.lessonsRead ?? []);
  const quizDone = new Set(s.quizDone ?? []);
  const levels = ENCYCLOPEDIA_LEVELS.map((level) => {
    const lessons = LESSONS.filter((l) => lessonLevelOf(l) === level.id);
    const questions = QUIZ.filter((q) => quizLevelOf(q) === level.id);
    return {
      id: level.id,
      label: level.label,
      short: level.short,
      desc: level.desc,
      unlocked: encyclopediaTestUnlockAll(s) || LEVEL_RANK[level.id] <= LEVEL_RANK[mode],
      current: level.id === mode,
      lessonsTotal: lessons.length,
      lessonsDone: lessons.filter((l) => read.has(l.id)).length,
      lessonsUnlocked: lessons.filter((l) => lessonUnlocked(s, l)).length,
      questionsTotal: questions.length,
      questionsDone: questions.filter((q) => quizDone.has(q.id)).length,
      questionsUnlocked: questions.filter((q) => quizUnlocked(s, q)).length,
      targetLessons: level.targetLessons,
      targetQuestions: level.targetQuestions,
    };
  });
  return {
    levels,
    lessonsTotal: LESSONS.length,
    lessonsDone: LESSONS.filter((l) => read.has(l.id)).length,
    lessonsUnlocked: LESSONS.filter((l) => lessonUnlocked(s, l)).length,
    questionsTotal: QUIZ.length,
    questionsDone: QUIZ.filter((q) => quizDone.has(q.id)).length,
    questionsUnlocked: QUIZ.filter((q) => quizUnlocked(s, q)).length,
    casesTotal: DIAGNOSTICS.length,
    casesDone: DIAGNOSTICS.filter((d) => idSet(s, "diagDone").has(d.id)).length,
    casesUnlocked: DIAGNOSTICS.filter((d) => diagnosticUnlocked(s, d)).length,
    testUnlockAll: encyclopediaTestUnlockAll(s),
    nextUnlockHint: nextEncyclopediaUnlockHint(s),
    targetLessons: 188,
    targetQuestions: 380,
  };
}
// ---------- Déblocage progressif de l'encyclopédie ----------
// Le joueur ne découvre pas toute la lecture d'un coup : chaque leçon,
// question et cas visuel se débloque au fil de l'année de la ruche, selon
// sa saison (nouvelles colonies : départ le 1er mars ; jour 0 = 2 mars
// dans le repère historique des dates) et peut arriver plus tôt si
// le geste ou l'événement correspondant a lieu (première visite, hausse
// posée, récolte, comptage varroa, pièges, division, fiche liée lue…).
// Un déblocage acquis reste acquis : il est rangé dans
// s.encyclopediaUnlocked et ne se reverrouille jamais, même si la saison
// passe ou si on change de mode. Leçons déjà lues, questions et cas déjà
// réussis restent toujours ouverts. Le bouton test « Tout débloquer »
// (s.encyclopediaTestUnlockAll) ouvre tout pour vérifier le contenu,
// sans rien enregistrer : en le coupant, ce qui n'a pas été lu ou réussi
// se reverrouille comme pour un joueur.
export const ESSENTIAL_LESSON_IDS = new Set([
  "magasin-depart", "acheter-essaim", "emplacement-rucher", "choisir-race",
  "securite-tenue", "securite-visite-piqure", "securite-allergie",
  "declaration-voisinage", "petite-colonie", "enfumoir",
]);

// Dates pédagogiques des fiches de base : le bon geste au bon moment de
// la première année, avant le calcul par thème. Les dates négatives
// sont en février : au départ du 1er mars, ces fiches de démarrage
// (reprise de ponte, réserves, première visite) sont donc déjà
// ouvertes, pour jouer et apprendre tout de suite.
const LESSON_UNLOCK_DAY_OVERRIDES: Record<string, number> = {
  "visite-douce": -21, "preparer-visite": -16, "hygiene-outils": -11,
  "nourrir-saisons": -6, "ponte-couvain": -1, "nectar-pollen-miel": 4,
  "lire-planche-envol": 9, "calendrier-saisons": 14,
  "calendrier-mois-par-mois": 17, "fiche-visite": 19,
  "metiers-ouvrieres": 24, "lire-un-cadre": 29, "frequence-visites": 34,
  "organisation-ruche": 39, "eau-abreuvoir": 44, "cire-construction": 52,
  "marquage-reine": 62, "faux-bourdons": 72, "fleurs-races-produits": 82,
  "barbe-ventilation": 92, "chasse-abeilles-isolant": 102,
  "grandir-rucher": 122, "planter-pour-abeilles": 152,
  "plaque-fond-hiver": 200,
};

// Premières pages ouvertes dès le départ, pour jouer tout de suite :
// la question de l'enfumoir, le premier cadre de couvain à observer, et
// la première visite de printemps en intermédiaire.
const STARTER_UNLOCK_DAY_OVERRIDES: Record<string, number> = {
  "question:quiz-enfumoir": -28,
  "cas:couvain-sain": -28,
  "lecon:int2-ouvrir-printemps": -18,
};

interface UnlockTheme {
  id: string;
  start: number; // jour de jeu le plus tôt dans la saison (départ : -0,65 = 1er mars)
  end: number; // jour de jeu le plus tard : tout est ouvert avant la fin d'année
  label: string; // quand ça se débloque, dit simplement
  eventLabel: string; // le geste qui peut l'ouvrir plus tôt
  event: (s: GameState) => boolean;
}

function normalizeUnlockText(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function unlockThemeOf(text: string, season?: string): UnlockTheme {
  const t = normalizeUnlockText(text);
  const has = (...words: string[]) => words.some((w) => t.includes(w));
  const visits = (s: GameState) => (s.flags.visitsDone ?? 0) > 0 || (s.flags.framesObserved ?? 0) > 0;
  let theme: UnlockTheme;
  if (has("oxalique", "hors couvain", "traitement d'hiver", "traitement hiver")) {
    theme = { id: "varroa-hiver", start: 235, end: 335, label: "en hiver, hors couvain", eventLabel: "si tu comptes ou traites le varroa", event: (s) => (s.varroaCounts ?? []).length > 0 || s.lastTreatDay > startGameDayOf(s) - 1 };
  } else if (has("fondatrice", "piegeage")) {
    theme = { id: "frelon-printemps", start: 3, end: 85, label: "au printemps, quand les fondatrices frelon sortent", eventLabel: "si tu poses tes pièges", event: (s) => s.trapsUntilDay > startGameDayOf(s) || s.hornetCapturedQueens > 0 };
  } else if (has("frelon", "harpe", "museliere")) {
    theme = { id: "frelon", start: 105, end: 210, label: "en fin d'été et en automne, quand les frelons attaquent", eventLabel: "si tu poses pièges ou porte anti-frelon, ou signales un nid", event: (s) => s.trapsUntilDay > startGameDayOf(s) || s.hornetCapturedWorkers > 0 || s.hornetNestReportedDay != null || s.entranceReduced };
  } else if (has("varroa", "amitraz", "thymol", "formique", "lange", "comptage", "compter-varroa", "traitement")) {
    theme = { id: "varroa", start: 85, end: 175, label: "en été et en fin d'été, au moment de compter et traiter le varroa", eventLabel: "si tu comptes ou traites le varroa", event: (s) => (s.varroaCounts ?? []).length > 0 || s.lastTreatDay > startGameDayOf(s) - 1 };
  } else if (has("essaimage", "essaim", "division", "cellule-royale", "cellules-royales", "cellule royale")) {
    theme = { id: "essaimage", start: 20, end: 125, label: "au printemps et au début de l'été, la saison de l'essaimage", eventLabel: "si des cellules royales apparaissent ou si tu divises", event: (s) => s.divisionsDone > 0 || s.swarmPendingUntilDay != null || s.queenCellStartedDay != null || s.essaims.length > 0 };
  } else if (has("recolte", "recolter", "extraction", "hausse", "miellee", "chasse-abeilles", "desopercul", "maturateur", "refractometre", "humidite", "opercul")) {
    theme = { id: "recolte", start: 40, end: 175, label: "à la fin du printemps et en été, quand les hausses se remplissent", eventLabel: "si tu poses une hausse ou récoltes du miel operculé", event: (s) => s.hausses > 0 || s.harvestCount > 0 };
  } else if (has("reine", "elevage", "greffage", "fecondation", "insemination", "nuclei", "banque", "acceptation", "remerage", "bourdonneuse", "orpheline", "pondeuse", "spermatheque", "cupule")) {
    theme = { id: "reine", start: 30, end: 200, label: "au printemps et en été, quand on élève et remplace les reines", eventLabel: "si une cellule royale, une division ou un remérage arrive", event: (s) => s.divisionsDone > 0 || s.queenCellStartedDay != null || s.queenless || s.queenCount > 1 };
  } else if (has("nourrir", "nourrissement", "sirop", "pillage", "disette", "reserve", "famine", "abreuvoir")) {
    theme = { id: "nourrir", start: 0, end: 240, label: "au fil de la saison, quand il faut surveiller les réserves", eventLabel: "si tu nourris ta colonie", event: (s) => s.lastFeedDay > startGameDayOf(s) - 1 };
  } else if (has("hivernage", "hiver", "grappe", "candi", "plaque-fond", "plaque fond", "isolation", "condensation", "souris", "musaraigne", "entree-reduite", "entree reduite")) {
    theme = { id: "hiver", start: 170, end: 290, label: "à l'automne, en préparant l'hiver", eventLabel: "quand l'automne arrive ou si tu réduis l'entrée", event: (s) => s.gameDay >= 183 || s.entranceReduced };
  } else if (has("visite", "enfumoir", "securite", "tenue", "hygiene", "planche-envol", "planche d'envol", "observer", "lire-un-cadre", "cadre")) {
    theme = { id: "visite", start: 0, end: 90, label: "au printemps, avec tes premières visites", eventLabel: "après ta première visite enfumée", event: visits };
  } else if (has("magasin", "acheter", "emplacement", "race", "declaration", "assurance", "depart", "kit", "budget", "rucher")) {
    theme = { id: "depart", start: 0, end: 70, label: "au départ, en installant ton rucher", eventLabel: "quand tu places ton rucher sur la carte", event: (s) => s.apiaryPlaced === true };
  } else if (has("loque", "nosemose", "virus", "maladie", "platre", "sacciforme", "pesticide", "intoxication", "paralysie", "ravageur", "aethina", "fausse-teigne", "fausse teigne", "dwv")) {
    theme = { id: "maladies", start: 55, end: 280, label: "quand tu visites et observes ta colonie régulièrement", eventLabel: "après tes premières visites des cadres", event: (s) => (s.flags.visitsDone ?? 0) >= 2 };
  } else if (has("couvain", "ponte", "oeuf", "larve", "metiers", "danse", "orientation", "colonie", "nectar")) {
    theme = { id: "colonie", start: 0, end: 120, label: "au printemps, quand la colonie démarre et grandit", eventLabel: "quand les premières abeilles naissent", event: (s) => s.totalBirths > 0 || s.workers >= 100 };
  } else if (has("produit", "propolis", "pollen", "hydromel", "cire", "bougie", "vente", "vendre", "etiquetage", "hmf", "cremeux", "monofloral", "adulteration", "qualite")) {
    theme = { id: "produits", start: 70, end: 300, label: "après les premières récoltes, quand les produits de la ruche arrivent", eventLabel: "si tu récoltes ou vends tes premiers produits", event: (s) => s.harvestCount > 0 || s.honeyStockKg > 0 || s.ordersDelivered > 0 || s.totalEarnedCents > 0 };
  } else if (has("fleur", "plant", "prairie", "bocage", "phacelie", "transhumance", "colza", "acacia", "chataignier", "tilleul", "floraison")) {
    theme = { id: "fleurs", start: 10, end: 230, label: "au fil des floraisons, du printemps à l'automne", eventLabel: "si tu plantes des fleurs ou pars en transhumance", event: (s) => s.flowerPatches > 0 || s.location !== "rucher" };
  } else {
    theme = { id: "saison", start: 0, end: 300, label: "au fil de l'année, quand ta colonie grandit", eventLabel: "quand ta colonie grandit et que les premières abeilles naissent", event: (s) => s.totalBirths > 0 || s.workers >= 1000 };
  }
  // Une saison écrite sur la question commande la fenêtre ; le geste du
  // thème peut toujours l'ouvrir un peu plus tôt.
  const seasonWindows: Record<string, { start: number; end: number; label: string }> = {
    printemps: { start: 0, end: 90, label: "au printemps" },
    "été": { start: 91, end: 182, label: "en été" },
    automne: { start: 183, end: 273, label: "en automne" },
    hiver: { start: 250, end: 340, label: "en hiver" },
  };
  const sw = season ? seasonWindows[season] : undefined;
  if (sw && theme.id === "saison") return { ...theme, ...sw };
  if (sw) {
    // Fenêtre commune saison + thème, sans jamais dépasser l'année.
    const start = Math.max(Math.min(theme.start, sw.end), Math.min(sw.start, theme.end));
    const end = Math.max(start + 14, Math.min(340, Math.max(theme.end, sw.end) > 340 ? 340 : Math.max(Math.min(theme.end, sw.end + 45), start + 14)));
    return { ...theme, start, end, label: sw.label };
  }
  return theme;
}

interface UnlockPlan { day: number; hint: string; theme: UnlockTheme }
let unlockPlanCache: Map<string, UnlockPlan> | null = null;

function unlockPlans(): Map<string, UnlockPlan> {
  if (unlockPlanCache) return unlockPlanCache;
  const plans = new Map<string, UnlockPlan>();
  const addCollection = (
    kind: "lecon" | "question" | "cas",
    items: { id: string; level: GameMode; text: string; season?: string }[],
  ) => {
    for (const level of ENCYCLOPEDIA_LEVELS) {
      const group = items
        .map((item, index) => ({ ...item, index, theme: unlockThemeOf(item.text, item.season) }))
        .filter((item) => item.level === level.id)
        .sort((a, b) => a.theme.start - b.theme.start || a.theme.end - b.theme.end || a.index - b.index);
      const themeCounts = new Map<string, number>();
      for (const item of group) themeCounts.set(item.theme.id, (themeCounts.get(item.theme.id) ?? 0) + 1);
      const themeSeen = new Map<string, number>();
      group.forEach((item, rank) => {
        const inTheme = themeSeen.get(item.theme.id) ?? 0;
        themeSeen.set(item.theme.id, inTheme + 1);
        const themeTotal = themeCounts.get(item.theme.id) ?? 1;
        // Étalé régulièrement sur l'année de la ruche (les thèmes sont
        // triés par saison), puis ramené dans la fenêtre de sa saison :
        // pas d'hiver en mars, pas de récolte en décembre, et pas tout
        // d'un coup la même semaine.
        // Surtout la place parmi les sujets du même thème, dans sa
        // fenêtre de saison ; un peu l'étalement global sur l'année
        // pour ne pas tout ouvrir la même semaine.
        const themeDay = item.theme.start + ((inTheme + 0.5) / themeTotal) * (item.theme.end - item.theme.start);
        const pacingDay = Math.min(item.theme.end, Math.max(item.theme.start, ((rank + 0.5) / Math.max(1, group.length)) * 330));
        let day = Math.round(0.7 * themeDay + 0.3 * pacingDay);
        void rank;
        if (kind === "lecon" && ESSENTIAL_LESSON_IDS.has(item.id)) day = 0;
        const override = kind === "lecon"
          ? LESSON_UNLOCK_DAY_OVERRIDES[item.id]
          : STARTER_UNLOCK_DAY_OVERRIDES[`${kind}:${item.id}`];
        if (override != null) day = override;
        const hint = kind === "lecon" && ESSENTIAL_LESSON_IDS.has(item.id)
          ? "Ouverte dès le départ : c'est une fiche de démarrage et de sécurité."
          : override != null
            ? `Se débloque au fil de l'année de la ruche, vers le ${dateLabel(day)} de la première année, ou plus tôt ${item.theme.eventLabel}.`
            : `Se débloque ${item.theme.label}, vers le ${dateLabel(day)} de la première année, ou plus tôt ${item.theme.eventLabel}.`;
        plans.set(`${kind}:${item.id}`, { day, hint, theme: item.theme });
      });
    }
  };
  addCollection("lecon", LESSONS.map((l) => ({
    id: l.id, level: lessonLevelOf(l), text: `${l.id} ${l.title}`,
  })));
  addCollection("question", QUIZ.map((q) => ({
    id: q.id, level: quizLevelOf(q), season: q.season,
    text: `${q.id} ${q.question} ${q.lessonId ?? ""}`,
  })));
  addCollection("cas", DIAGNOSTICS.map((d) => ({
    id: d.id, level: diagnosticLevelOf(d),
    text: `${d.id} ${d.title} ${d.lessonId} ${d.lessonTitle}`,
  })));
  unlockPlanCache = plans;
  return plans;
}

export function unlockPlanOf(kind: "lecon" | "question" | "cas", id: string): UnlockPlan | null {
  return unlockPlans().get(`${kind}:${id}`) ?? null;
}

export function encyclopediaTestUnlockAll(s: GameState): boolean {
  return s.encyclopediaTestUnlockAll === true;
}

function levelOpen(s: GameState, level: GameMode): boolean {
  return encyclopediaTestUnlockAll(s) || LEVEL_RANK[level] <= LEVEL_RANK[gameModeOf(s)];
}

function itemUnlocked(
  s: GameState,
  kind: "lecon" | "question" | "cas",
  id: string,
  level: GameMode,
  done: boolean,
  extraEvent: boolean,
  opts: { immediate?: boolean; ignoreTest?: boolean } = {},
): boolean {
  if (!opts.ignoreTest && encyclopediaTestUnlockAll(s)) return true;
  if (done) return true; // déjà lu / réussi : jamais reverrouillé
  if (LEVEL_RANK[level] > LEVEL_RANK[gameModeOf(s)]) return false;
  if (opts.immediate) return true;
  if (idSet(s, "encyclopediaUnlocked").has(`${kind}:${id}`)) return true;
  const plan = unlockPlanOf(kind, id);
  if (!plan) return true;
  if (s.gameDay >= plan.day) return true;
  // Le geste ou l'événement peut avancer l'ouverture, jusqu'à environ
  // six semaines de jeu avant la date de saison.
  if ((extraEvent || plan.theme.event(s)) && s.gameDay >= plan.day - 45) return true;
  return false;
}

export function lessonUnlocked(s: GameState, l: Lesson): boolean {
  return itemUnlocked(s, "lecon", l.id, lessonLevelOf(l),
    idSet(s, "lessonsRead").has(l.id), false,
    { immediate: ESSENTIAL_LESSON_IDS.has(l.id) || (l.urgent?.(s) ?? false) });
}

export function quizUnlocked(s: GameState, q: QuizQuestion): boolean {
  return itemUnlocked(s, "question", q.id, quizLevelOf(q),
    idSet(s, "quizDone").has(q.id),
    q.lessonId != null && idSet(s, "lessonsRead").has(q.lessonId));
}

export function diagnosticUnlocked(s: GameState, d: Diagnostic): boolean {
  return itemUnlocked(s, "cas", d.id, diagnosticLevelOf(d),
    idSet(s, "diagDone").has(d.id),
    idSet(s, "lessonsRead").has(d.lessonId));
}

export function unlockHintOf(
  s: GameState,
  kind: "lecon" | "question" | "cas",
  id: string,
  level: GameMode,
): string {
  const plan = unlockPlanOf(kind, id);
  const hint = plan?.hint ?? "Se débloque au fil de l'année de la ruche.";
  if (!encyclopediaTestUnlockAll(s) && LEVEL_RANK[level] > LEVEL_RANK[gameModeOf(s)]) {
    return `Niveau ${levelLabelOf(level)} : change de mode dans Apprendre pour l'ouvrir. ${hint}`;
  }
  return hint;
}

/** Range les déblocages acquis et annonce les nouveaux au journal, une
 * seule ligne de résumé. Le mode test n'enregistre rien de plus que ce
 * qu'un joueur aurait débloqué au même moment. */
export function refreshEncyclopediaUnlocks(s: GameState, events?: JournalEvent[]): void {
  const existed = s.encyclopediaUnlocked != null;
  const set = new Set(s.encyclopediaUnlocked ?? []);
  const fresh = { lecon: 0, question: 0, cas: 0 };
  const consider = (kind: "lecon" | "question" | "cas", id: string, unlocked: boolean) => {
    const key = `${kind}:${id}`;
    if (unlocked && !set.has(key)) {
      set.add(key);
      if (existed) fresh[kind] += 1;
    }
  };
  for (const l of LESSONS) {
    if (LEVEL_RANK[lessonLevelOf(l)] > LEVEL_RANK[gameModeOf(s)]) continue;
    consider("lecon", l.id, itemUnlocked(s, "lecon", l.id, lessonLevelOf(l),
      idSet(s, "lessonsRead").has(l.id), false,
      { immediate: ESSENTIAL_LESSON_IDS.has(l.id) || (l.urgent?.(s) ?? false), ignoreTest: true }));
  }
  for (const q of QUIZ) {
    if (LEVEL_RANK[quizLevelOf(q)] > LEVEL_RANK[gameModeOf(s)]) continue;
    consider("question", q.id, itemUnlocked(s, "question", q.id, quizLevelOf(q),
      idSet(s, "quizDone").has(q.id),
      q.lessonId != null && idSet(s, "lessonsRead").has(q.lessonId),
      { ignoreTest: true }));
  }
  for (const d of DIAGNOSTICS) {
    if (LEVEL_RANK[diagnosticLevelOf(d)] > LEVEL_RANK[gameModeOf(s)]) continue;
    consider("cas", d.id, itemUnlocked(s, "cas", d.id, diagnosticLevelOf(d),
      idSet(s, "diagDone").has(d.id),
      idSet(s, "lessonsRead").has(d.lessonId),
      { ignoreTest: true }));
  }
  s.encyclopediaUnlocked = [...set];
  const total = fresh.lecon + fresh.question + fresh.cas;
  if (events && existed && total > 0 && !encyclopediaTestUnlockAll(s)) {
    const parts: string[] = [];
    if (fresh.lecon > 0) parts.push(`${fresh.lecon} fiche${fresh.lecon > 1 ? "s" : ""} de l'encyclopédie`);
    if (fresh.question > 0) parts.push(`${fresh.question} question${fresh.question > 1 ? "s" : ""}`);
    if (fresh.cas > 0) parts.push(`${fresh.cas} cas de l'œil de l'apiculteur`);
    events.push({
      gameDay: s.gameDay, kind: "encyclopedie",
      message: `📚 Nouvelles pages débloquées dans l'encyclopédie : ${parts.join(", ")}. Elles arrivent au fil de l'année de la ruche, selon la saison, tes gestes et ce qui se passe dans la colonie.`,
    });
  }
}

/** Le prochain déblocage à venir, pour donner envie sans tout montrer. */
export function nextEncyclopediaUnlockHint(s: GameState): string | null {
  if (encyclopediaTestUnlockAll(s)) return null;
  let best: { day: number; label: string; hint: string } | null = null;
  const consider = (kind: "lecon" | "question" | "cas", id: string, level: GameMode, unlocked: boolean, label: string) => {
    if (unlocked || LEVEL_RANK[level] > LEVEL_RANK[gameModeOf(s)]) return;
    const plan = unlockPlanOf(kind, id);
    if (!plan || plan.day <= s.gameDay) return;
    if (!best || plan.day < best.day) best = { day: plan.day, label, hint: plan.hint };
  };
  for (const l of LESSONS) consider("lecon", l.id, lessonLevelOf(l), lessonUnlocked(s, l), `une fiche : « ${l.title} »`);
  for (const q of QUIZ) consider("question", q.id, quizLevelOf(q), quizUnlocked(s, q), "une question du parcours");
  for (const d of DIAGNOSTICS) consider("cas", d.id, diagnosticLevelOf(d), diagnosticUnlocked(s, d), `un cas de l'œil de l'apiculteur : « ${d.title} »`);
  return best ? `Prochain déblocage : ${(best as { label: string }).label}. ${(best as { hint: string }).hint}` : null;
}

export type LocationId = "rucher" | "colza" | "acacia" | "chataignier";

export interface Order {
  id: number;
  client: string;
  kind: "miel" | "bougies";
  qty: number; // pots de 250 g, ou bougies
  rewardPoints: number;
  rewardEuros?: number; // payé en euros à la livraison, en plus des points
  deadlineDay: number;
}
export interface Essaim {
  workers: number;
  queenRace: QueenRace;
  createdDay: number;
  housing?: "preparation" | "ruchette" | "ruche";
}
export interface VisitRecord {
  gameDay: number; dateLabel: string; framesBees: number; brood: number;
  reservesKg: number; eggsSeen: boolean; queenSeen: boolean;
  queenCells: boolean; mood: string; gesture: string;
}
export interface VarroaCount {
  gameDay: number; dateLabel: string; method: "sucre glace" | "chute naturelle (lange)";
  per100: number; season: string; advice: string;
}
export interface MoneyEntry {
  gameDay: number;
  label: string;
  amountCents: number; // positif = entrée, négatif = sortie
  balanceCents: number;
}

export interface GameState {
  version: number;
  // Préférences d'affichage du joueur (colonie active, page, position),
  // gardées côté serveur dans la colonie principale : après une mise à
  // jour du jeu, on rouvre là où il était (essai rapide compris).
  uiPrefs?: { colony: number; page?: string; anchorId?: string | null; scrollTop?: number };
  waterPoint?: boolean; // point d'eau posé près du rucher (canicule)
  shadeNet?: boolean; // ombrage posé sur la ruche (canicule)
  hygieneTests?: { gameDay: number; cleanedPercent: number }[]; // test d'hygiène expert
  exteriorReads?: number; // lectures guidées de la planche d'envol
  beekeeperName: string; // nom du joueur, pour le futur classement
  apiaryName: string; // nom de son rucher, choisi par le joueur
  departmentCode?: string | null; // département du joueur : climat et floraisons adaptés (null = pas encore demandé/choisi)
  apiaryPlaced?: boolean; // rucher placé sur la carte du territoire
  apiaryX?: number | null; // position sur la carte, en unités (100 = 1 km)
  apiaryY?: number | null;
  startedAtMs: number;
  lastTickMs: number;
  gameDay: number; // repère calendaire : -0,65 = matin du 1er mars, 0,35 = 2 mars (anciennes colonies : -28,65 = 1er février)
  startGameDay?: number; // gameDay de création (anciennes parties : 0,35, départ en mars)
  speed: number; // jours de jeu par jour réel
  workers: number;
  dead: boolean;
  queenBirthDay: number; // jour de jeu de naissance de la reine (vit ~3 ans)
  queenCount: number; // nombre de reines qu'a connues la colonie
  queenCellStartedDay: number | null; // cellule royale de remérage (naissance à 16 jours)
  queenMatingUntilDay: number | null; // pause de ponte le temps de la fécondation
  cohorts: Cohort[];
  workerCohorts?: WorkerCohort[]; // âges des ouvrières adultes, pour leurs métiers
  nectarKg: number; // nectar / sirop en cours de maturation, dans le corps
  syrupKg: number; // sirop restant DANS le nourrisseur, jamais plus que sa capacité (compris dans nectarKg)
  syrupStoredKg?: number; // sirop déjà pris et stocké dans les cadres (compris dans nectarKg) : réserves, pas nectar butiné
  honeyCorpsKg: number; // réserves des abeilles — jamais récoltées
  honeyHausseKg: number; // miel dans les hausses
  honeyHausseCappedKg: number; // part operculée, récoltable
  storedFramesKg: number; // cadres de miel gardés au rucher quand on retire une hausse
  storedFramesCappedKg: number;
  pollenKg: number;
  framesBuilt: number; // cadres bâtis du corps (max 10)
  hausses: number; // 0..4
  hausseFramesBuilt: number; // cadres bâtis dans les hausses (9 par hausse)
  varroaMites: number;
  trapsUntilDay: number;
  lastFeedDay: number;
  lastTreatDay: number;
  harvestedTotalKg: number;
  harvestCount: number;
  biggestHarvestKg: number; // pour le futur classement des apiculteurs
  seasonsCrossed: number;
  wintersCrossed: number;
  peakWorkers: number;
  totalBirths: number;
  levelIndex: number;
  lastSeason: string;
  flags: Record<string, number>; // anti-répétition des alertes (jour du dernier envoi)
  congestionDays: number;
  // --- Progression, produits, rucher (prêt pour la version publique) ---
  points: number; // points d'apiculteur (quêtes, commandes, récoltes)
  questsDone: string[];
  discoveries: string[];
  queenRace: QueenRace;
  // Choix de race fait à la création. Absent/false sur une partie ancienne :
  // le joueur le fait une seule fois, sans recommencer sa colonie.
  raceChoiceDone?: boolean;
  nextQueenRace: QueenRace | null;
  drones: number; // faux-bourdons (printemps-été, chassés à l'automne)
  swarmPendingUntilDay: number | null; // cellules royales : choix à faire
  queenless: boolean; // sans reine (après division/essaimage) : pas de ponte
  essaims: Essaim[]; // essaims artificiels en préparation (division)
  swarmInTree?: { workers: number; queenRace: QueenRace; sinceDay: number; expiresDay: number } | null;
  visitLog?: VisitRecord[];
  varroaCounts?: VarroaCount[];
  lastVarroaCountDay?: number;
  weightLog?: { gameDay: number; totalKg: number; reservesKg: number }[];
  gameMode?: GameMode;
  divisionsDone: number;
  honeyStockKg: number; // miel récolté en stock (pots à venir)
  honeyStockType: string;
  hausseHoneyType: string;
  waxKg: number;
  propolisG: number;
  pollenStockG: number;
  candles: number;
  hydromelLiters: number;
  hydromelReadyDay: number | null;
  orders: Order[];
  nextOrderId: number;
  lastOrderDay: number;
  ordersDelivered: number;
  flowerPatches: number; // massifs mellifères plantés autour du rucher
  lastPlantDay: number;
  location: LocationId; // emplacement de miellée (transhumance)
  travelUntilDay: number;
  lastPollenTrapDay: number;
  treatWaitUntilDay: number; // délai après traitement avant de remettre une hausse
  hornetCapturedQueens: number; // fondatrices capturées au printemps
  hornetCapturedWorkers: number; // ouvrières capturées ensuite
  hornetNestReportedDay?: number | null; // signalement mairie/référent, jamais destruction soi-même
  hornetNestTreatedDay?: number | null; // destruction par un professionnel, après délai
  hornetNestTransferredDay?: number | null; // mairie -> destructeur professionnel
  hornetNestX?: number; hornetNestY?: number; hornetNestPlace?: string;
  hornetNestId?: number; hornetNestPresent?: boolean; hornetNestSizeFactor?: number;
  hornetNestSpawnDay?: number; hornetNextNestCheckDay?: number | null;
  hornetQueensThisSpring?: number; hornetTrapSpringDays?: number; hornetSpringCycle?: number;
  hornetKilledByBees?: number; // rare : frelon posé à l'entrée tué par les gardiennes
  entranceReduced: boolean; // porte anti-frelon / muselière en place
  // --- Porte-monnaie (en centimes, pour des comptes exacts) ---
  moneyCents: number;
  totalEarnedCents: number;
  totalSpentCents: number;
  moneyHistory: MoneyEntry[];
  loanDebtCents: number; // prêt de la coopérative à rembourser
  ownedHausses: number; // hausses achetées (posées ou rangées au rucher)
  entranceDoorOwned: boolean; // porte anti-frelon déjà achetée
  spareRuchettes: number; // ruchettes achetées, prêtes pour un essaim
  spareHives: number; // deuxièmes ruches achetées, en attente du multi-ruches
  spareHiveRaces?: QueenRace[]; // race choisie pour chaque ruche ajoutée, libre choix par ruche
  honeyStockPriceKg: number; // prix au kilo du miel en stock, selon son type
  hydromelReady: boolean;
  lessonsRead: string[]; // leçons du guide du débutant déjà comprises
  encyclopediaUnlocked?: string[]; // déblocages acquis ("lecon:id", "question:id", "cas:id"), jamais retirés
  encyclopediaTestUnlockAll?: boolean; // bouton test : tout voir, sans enregistrer les déblocages
  lastLessonReadMs: number; // pour ne pas enchaîner les cartes sans pause
  missionsDone: string[]; // parcours « Ma première année d'apiculteur »
  quizDone: string[]; // questions du parcours réussies (points une seule fois)
  diagDone?: string[]; // diagnostics visuels réussis (+3 points une seule fois par cas)
  smokerOwned?: boolean;
  materiel?: Record<string, number>; // stock magasin : tenue, nourrisseur, cadres, pots, extracteur // enfumoir acheté (25 €, une fois par colonie)
  // Équipement installé sur la ruche (le reste du stock est rangé au rucher) :
  // plaque de fond posée ou retirée, fond bois ou plastique type Nicot,
  // nourrisseur bois ou plastique type Nicot. Le reste de la ruche est en bois.
  equipment?: { plaquePosee?: boolean; fondType?: "bois" | "plastique"; nourrisseurType?: "bois" | "plastique"; grilleReinePosee?: boolean; corpsVitre?: boolean; hausseVitree?: boolean; voletsOuverts?: boolean };
  visitUntilMs?: number; // fin de la visite en cours (temps réel) : cadres visibles jusque-là
  queenSeenVisit?: boolean; // case du carnet : reine aperçue pendant la visite en cours
  tutorialEnabled: boolean; // « Je veux le tutoriel » oui/non, au choix du joueur
  lessonCardsEnabled: boolean; // « Afficher les fiches pendant la partie » oui/non
}

export const START_DOY = 60; // repère historique : gameDay 0 = 2 mars
// Nouvelles colonies : départ le matin du 1er mars, quand les abeilles
// sortent déjà chercher le pollen et qu'une première visite courte est
// possible par temps doux — de l'action dès le premier jour, surtout
// pour les écoles, au lieu d'attendre la fin de la grappe de février.
// Les colonies déjà créées gardent leur date : aucun reset, aucun
// déplacement dans le calendrier.
export const START_GAME_DAY = -0.65; // matin du 1er mars : la reine pond déjà
export const LEGACY_FEB_START_GAME_DAY = -28.65; // anciennes colonies : matin du 1er février
export const START_WORKERS = 10000; // essaim hiverné sur 6 cadres au 1er mars : environ 10 000 ouvrières
export function startGameDayOf(s: GameState): number {
  // Sans startGameDay enregistré, une partie en cours avant mars est
  // forcément une ancienne colonie de février : on ne la déplace pas.
  return s.startGameDay ?? (s.gameDay < 0 ? LEGACY_FEB_START_GAME_DAY : 0.35);
}
export function colonyAgeDays(s: GameState): number {
  return Math.max(0, s.gameDay - startGameDayOf(s));
}
export function hourOfDay(gameDay: number): number {
  return (((gameDay % 1) + 1) % 1) * 24;
}
export const MAX_HAUSSES = 4;
export const FRAMES_PER_CORPS = 10; // corps Dadant : 10 grands cadres
export const FRAMES_PER_HAUSSE = 9; // hausse Dadant : 9 cadres plus courts
export const HONEY_PER_HAUSSE_FRAME_KG = 1.8;
export const CORPS_HONEY_TARGET_KG = 15;

// La vitesse se choisit à la création de la colonie, puis elle est bloquée :
// le classement aura une ligue par vitesse, pour que ce soit juste.
export const SPEED_LEAGUES = [
  { speed: 7, league: 1, label: "Vitesse 1 — tranquille", sub: "1 jour chez toi = 1 semaine dans la ruche" },
  { speed: 14, league: 2, label: "Vitesse 2 — moyenne", sub: "1 jour chez toi = 2 semaines dans la ruche" },
  { speed: 30, league: 3, label: "Vitesse 3 — rapide", sub: "1 jour chez toi = 1 mois dans la ruche" },
] as const;
export function speedLeagueLabel(speed: number): string {
  return SPEED_LEAGUES.find((l) => l.speed === speed)?.label ?? "Vitesse 1 — tranquille";
}

export const LEVELS = [
  { name: "Essaim hiverné", threshold: 0 },
  { name: "Belle colonie", threshold: 15000 },
  { name: "Forte colonie", threshold: 25000 },
  { name: "Ruche de production", threshold: 35000 },
  { name: "Colonie exceptionnelle", threshold: 45000 },
] as const;

// ---------- Porte-monnaie et points ----------
// L'argent (euros) sert à dépenser : sirop, hausses, traitements, pièges…
// Les points d'apiculteur ne se dépensent pas : c'est le score pour le
// futur classement entre apiculteurs (une ligue par vitesse) et les badges.
export const START_MONEY_CENTS = 100000; // budget réaliste de départ : 1 000 € (ruche, tenue, enfumoir, lève-cadre…)
export const LOAN_CENTS = 5000; // petit prêt de la coopérative : 50 €
export const LOAN_REPAY_CENTS = 5500; // à rembourser : 55 € (5 € de frais)

export const PRICES = {
  sirop: 600, // sirop d'une colonie forte (3 kg) ; dose et prix adaptés à la taille de la colonie
  candi: 800, // pain de candi
  hausse: 3500, // hausse Dadant + 9 cadres
  traitement: 1800, // traitement anti-varroa pour une ruche
  pieges: 4500, // piège sélectif à 2 blocs de capture (durable), appât de 3 semaines inclus la première fois
  appatPiege: 700, // renouvellement de l'appât du piège sélectif, pour 3 semaines
  porteAntiFrelon: 1500, // achetée une fois, ensuite on la pose/retire gratis
  fleurs: 2000, // plants et graines d'un massif mellifère
  transhumance: 2500, // carburant et déplacement
  bougies: 300, // mèches et pots pour 2 bougies
  trappePollen: 1000, // pose de la trappe à pollen
  hydromel: 400, // levure et bouteilles
  ruchette: 7000, // ruchette 6 cadres
  ruche: 19000, // ruche Dadant complète
  enfumoir: 2500, // enfumoir, acheté une fois par colonie
  bougieVente: 600, // prix de vente d'une bougie
  pollen100g: 800, // prix de vente de 100 g de pollen
  propolis50g: 1000, // prix de vente de 50 g de propolis
  hydromelLitre: 1200, // prix de vente d'un litre d'hydromel
} as const;

export function euros(cents: number): string {
  return (cents / 100).toLocaleString("fr-FR", {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }) + " €";
}


export const MAGASIN: { id: string; label: string; priceCents: number; desc: string; category: string }[] = [
  { id: "essaim", label: "Essaim hiverné sur 6 cadres, reine en ponte", priceCents: 17000, desc: "Prix : 170 €. Reine de l’année précédente déjà en ponte, environ 10 000 ouvrières, couvain à tous les stades et réserves sur 6 cadres bâtis. Acheté au départ, le 1er mars, dans le kit des nouvelles colonies : ce n’est pas une division avec quelques abeilles." , category: "Kit et ruche" },
  { id: "rucheCadresFiles", label: "Ruche Dadant 10 cadres avec cadres filés", priceCents: 15000, desc: "Prix de référence : 150 €. Corps Dadant de 10 grands cadres filés inclus, cire à ajouter ; les hausses, elles, comptent 9 cadres plus courts." , category: "Kit et ruche" },
  { id: "tenue", label: "Tenue d'apiculteur (vareuse + voile + gants)", priceCents: 4500, desc: "Pour visiter sans piqûre, tenue fermée et gants propres." , category: "Visite et tenue" },
  { id: "pots", label: "Lot de pots de miel 250 g", priceCents: 1000, desc: "Pots et couvercles pour la récolte et les commandes." , category: "Récolte et pots" },
  { id: "extracteur", label: "Extracteur manuel", priceCents: 18000, desc: "Pour extraire les hausses operculées ; gros achat, plus tard dans la saison." , category: "Récolte et pots" },
  { id: "plaqueFond", label: "Plaque de fond amovible (tiroir sous la ruche)", priceCents: 900, desc: "À mettre sous la ruche en hiver contre le froid et pour compter les varroas tombés sur un lange ; à retirer pour aérer quand il fait chaud. Geste « Poser / retirer la plaque » dans Gestes." , category: "Fonds, plaque et nourrisseurs" },
  { id: "fondPlastique", label: "Fond plastique type Nicot", priceCents: 1800, desc: "Fond plastique aéré, très facile à nettoyer, tiroir de comptage varroa pratique : comptage sur lange plus fiable. Un peu moins isolant que le bois en plein hiver. Le reste de la ruche peut rester en bois." , category: "Fonds, plaque et nourrisseurs" },
  { id: "fondBois", label: "Fond bois grillagé", priceCents: 2200, desc: "Plancher bois avec grillage et tiroir : plus isolant et plus lourd que le plastique, nettoyage plus lent, comptage varroa correct avec la plaque et un lange." , category: "Fonds, plaque et nourrisseurs" },
  { id: "nourrisseurPlastique", label: "Nourrisseur plastique type Nicot", priceCents: 1400, desc: "Nourrisseur de toit plastique, léger, très facile à laver, flotteurs anti-noyade : les abeilles boivent proprement, presque aucune noyée." , category: "Fonds, plaque et nourrisseurs" },
  { id: "nourrisseurBois", label: "Nourrisseur bois", priceCents: 2000, desc: "Nourrisseur couvre-cadres en bois, plus lourd et isolant : le sirop reste tiède en saison fraîche et les abeilles le prennent un peu mieux, mais nettoyage plus lent." , category: "Fonds, plaque et nourrisseurs" },
  { id: "corpsBois", label: "Corps bois Dadant (10 cadres)", priceCents: 5500, desc: "Corps en bois pour 10 grands cadres, à peindre, comme le reste de la ruche en bois. Cadres et cire du corps à part." , category: "Kit et ruche" },
  { id: "hausseBois", label: "Hausse bois Dadant 9 cadres (cadres à part)", priceCents: 3000, desc: "Hausse en bois seule, prévue pour 9 cadres plus courts que ceux du corps ; cadres et cire de hausse à part." , category: "Kit et ruche" },
  { id: "corpsVitre", label: "Corps vitré Dadant 10 cadres + volets isolants (observation école)", priceCents: 9500, desc: "Corps avec vitres sur les côtés et volets isolants, pour observer les deux cadres de rive n°1 et n°10 du corps de 10 cadres sans ouvrir la ruche et sans enfumer : parfait pour les enfants et les écoles. Beaucoup plus cher qu'un corps bois (55 €) : vitres, joints et volets. On ouvre les volets le temps de regarder, puis on les referme : la lumière et le froid dérangent les abeilles, et elles propolisent la vitre peu à peu. Installé sur la ruche dès l'achat." , category: "Observation vitrée (école)" },
  { id: "hausseVitree", label: "Hausse vitrée Dadant 9 cadres + volets isolants (observation école)", priceCents: 6500, desc: "Hausse avec vitres sur les côtés et volets isolants, pour voir les cadres de rive n°1 et n°9 de la hausse de 9 cadres se remplir et s'operculer, sans ouvrir ni enfumer. Beaucoup plus chère qu'une hausse bois (30 €). Compte comme une hausse de plus au rucher : pose-la avec le geste « Poser une hausse » quand la colonie est forte. Volets refermés après l'observation : lumière, chaleur et froid passent par la vitre." , category: "Observation vitrée (école)" },
  { id: "toitBois", label: "Toit bois chalet", priceCents: 3500, desc: "Toit bois type chalet, isolant dessous en hiver." , category: "Kit et ruche" },
  { id: "couvreCadres", label: "Couvre-cadres", priceCents: 1200, desc: "Ferme le dessus, trou de nourrissement." , category: "Kit et ruche" },
  { id: "toit", label: "Toit tôle Dadant", priceCents: 2500, desc: "Protège de la pluie, isolant dessous en hiver." , category: "Kit et ruche" },
  { id: "grilleReine", label: "Grille à reine", priceCents: 900, desc: "Entre corps et hausse : la reine, plus grosse, ne passe pas. Elle reste pondre dans le corps, donc pas de reine ni de couvain dans la hausse. Geste « Grille à reine » dans Gestes pour la poser ou la retirer." , category: "Kit et ruche" },
  { id: "cadresCorps", label: "Lot de 10 cadres de corps filés", priceCents: 2000, desc: "10 grands cadres Dadant de corps, filés, prêts à cirer : de quoi équiper un corps complet." , category: "Cadres et cire" },
  { id: "cadresHausse", label: "Lot de 9 cadres de hausse filés", priceCents: 1600, desc: "9 cadres de hausse plus courts, filés, prêts à cirer : de quoi équiper une hausse complète." , category: "Cadres et cire" },
  { id: "cireCorps", label: "Cire gaufrée du corps (10 grandes feuilles)", priceCents: 2500, desc: "10 grandes feuilles pour les 10 cadres du corps, environ 25 € le lot." , category: "Cadres et cire" },
  { id: "cireHausse", label: "Cire gaufrée de hausse (9 demi-feuilles)", priceCents: 1500, desc: "9 demi-feuilles pour les 9 cadres d'une hausse, moins chères que les grandes feuilles du corps." , category: "Cadres et cire" },
  { id: "support", label: "Support de ruche / parpaings", priceCents: 1500, desc: "Ruche surélevée, dos épargné, moins d'humidité." , category: "Kit et ruche" },
  { id: "peinture", label: "Peinture ruche (pot)", priceCents: 1400, desc: "Protège le bois, couleur claire contre la chaleur." , category: "Kit et ruche" },
  { id: "gants", label: "Gants d'apiculteur", priceCents: 1200, desc: "Cuir ou nitrile épais, manchettes longues." , category: "Visite et tenue" },
  { id: "bottes", label: "Bottes", priceCents: 2500, desc: "Chevilles protégées au rucher." , category: "Visite et tenue" },
  { id: "granules", label: "Granulés pour enfumoir (sachet, 10 visites)", priceCents: 800, desc: "Combustible : 1 dose par visite enfumée. Sans granulés, pas d'enfumage !" , category: "Visite et tenue" },
  { id: "leveCadre", label: "Lève-cadre", priceCents: 900, desc: "L'outil indispensable : décoller cadres et hausses propolisés." , category: "Visite et tenue" },
  { id: "brosse", label: "Brosse à abeilles", priceCents: 700, desc: "Balayer doucement les abeilles des cadres." , category: "Visite et tenue" },
  { id: "supportCadres", label: "Support de cadres", priceCents: 1800, desc: "Poser les cadres visités sans les mettre par terre." , category: "Visite et tenue" },
  { id: "pulverisateur", label: "Pulvérisateur d'eau", priceCents: 800, desc: "Eau claire pour calmer / éviter le pillage en visite." , category: "Visite et tenue" },
  { id: "lange", label: "Langes graissés (lot)", priceCents: 600, desc: "Chute naturelle varroa, comptage sans ouvrir." , category: "Nourrissement et santé" },
  { id: "appatFrelon", label: "Appât sucré piège sélectif", priceCents: 700, desc: "Appât sucré à mettre dans le réservoir central du piège sélectif à 2 blocs, sans noyade. À renouveler environ toutes les 3 semaines en saison." , category: "Frelons et hiver" },
  { id: "museliere", label: "Muselière anti-frelon", priceCents: 1600, desc: "Grillage devant l'entrée : les butineuses passent, le frelon reste dehors." , category: "Frelons et hiver" },
  { id: "reductionEntree", label: "Réduction d'entrée", priceCents: 500, desc: "Entrée resserrée : pillage et frelons repoussés, colonie faible protégée." , category: "Frelons et hiver" },
  { id: "isolant", label: "Isolant sous toit (isobulle)", priceCents: 1000, desc: "Protection d'hiver sous le toit : moins de condensation, grappe au chaud." , category: "Frelons et hiver" },
  { id: "partitions", label: "Partitions isolantes (paire)", priceCents: 1600, desc: "Resserrer le nid à couvain des petites colonies, surtout en hiver." , category: "Frelons et hiver" },
  { id: "chasseAbeilles", label: "Chasse-abeilles", priceCents: 1100, desc: "Posé la veille, 12 à 18 h avant la récolte : la hausse se vide presque toute seule." , category: "Récolte et pots" },
  { id: "couteauDesoperculer", label: "Couteau + herse à désoperculer", priceCents: 2200, desc: "Ouvrir les opercules avant extraction." , category: "Récolte et pots" },
  { id: "bacDesoperculation", label: "Bac de désoperculation", priceCents: 3500, desc: "Récupère cire d'opercules et miel qui s'égoutte." , category: "Récolte et pots" },
  { id: "filtre", label: "Filtre à miel", priceCents: 1200, desc: "Double tamis inox, miel propre." , category: "Récolte et pots" },
  { id: "maturateur", label: "Maturateur 40 kg", priceCents: 4500, desc: "Le miel repose, les bulles et impuretés remontent." , category: "Récolte et pots" },
  { id: "etiquettes", label: "Étiquettes pots (lot)", priceCents: 600, desc: "Nom, poids, date : pots prêts à vendre." , category: "Récolte et pots" },
  { id: "cageReine", label: "Cage + pince à reine", priceCents: 800, desc: "Attraper et introduire une reine en sécurité." , category: "Reine et carnet" },
  { id: "marqueur", label: "Marqueur pastilles reine (kit couleurs)", priceCents: 1000, desc: "Pastille sur le thorax, couleur de l'année de naissance." , category: "Reine et carnet" },
  { id: "carnet", label: "Carnet de rucher", priceCents: 600, desc: "Noter visites, traitements, récoltes : la mémoire de l'apiculteur." , category: "Reine et carnet" },
  { id: "bandelettesAmitraz", label: "Bandelettes anti-varroa type Apivar (amitraz, 1 ruche)", priceCents: 1800, desc: "Traitement de fin d'été, après la récolte et sans hausses : 2 bandelettes suspendues entre les cadres du nid à couvain, laissées la durée du produit autorisé (souvent 6 à 10 semaines), puis retirées et éliminées selon les consignes, jamais laissées en permanence ni réutilisées. Compter le varroa avant et après. Dans le jeu, le geste « Traiter » en Santé applique le traitement choisi." , category: "Nourrissement et santé" },
  { id: "thymol", label: "Traitement au thymol (1 ruche)", priceCents: 1500, desc: "Vapeurs de thymol après la récolte, sans hausses, dans la plage de températures du produit autorisé : trop froid il diffuse mal, trop chaud il agite les abeilles. Peut marquer le miel si les hausses sont présentes. Compter avant et après." , category: "Nourrissement et santé" },
  { id: "acideOxalique", label: "Acide oxalique autorisé (1 ruche)", priceCents: 1200, desc: "Traitement hors couvain, en hiver : agit par contact sur les varroas présents sur les abeilles, pas sous les opercules. Produit autorisé, dose exacte, protections sérieuses pour yeux, peau et poumons." , category: "Nourrissement et santé" },
  { id: "acideFormique", label: "Acide formique autorisé (1 ruche)", priceCents: 1400, desc: "Vapeurs d'été après récolte, sans hausses : atteint une partie des varroas sous opercules, mais la température commande tout, trop chaud blesse abeilles, couvain et reine. Produit autorisé et protections sérieuses." , category: "Nourrissement et santé" },
  { id: "sirop1L", label: "Sirop de nourrissement — 1 L", priceCents: 300, desc: "Petit bidon de 1 litre de sirop prêt à l'emploi, pour une petite colonie ou une stimulation légère au printemps. À verser dans le nourrisseur le soir, sans renverser pour éviter le pillage. Jamais avec les hausses de récolte. Dans le jeu, 1 L versé fait environ 1 kg dans le nourrisseur." , category: "Nourrissement et santé" },
  { id: "sirop5L", label: "Sirop de nourrissement — 5 L", priceCents: 1100, desc: "Bidon de 5 litres, le choix fréquent : stimulation de printemps et complément de réserves en fin d'été et automne, versé petit à petit dans le nourrisseur (3 kg maximum à la fois), le soir, sans renverser. Jamais avec les hausses de récolte, pas de sirop liquide en plein hiver." , category: "Nourrissement et santé" },
  { id: "sirop10L", label: "Sirop de nourrissement — 10 L", priceCents: 1900, desc: "Gros bidon de 10 litres, prix au litre le plus bas, pour préparer les réserves d'automne d'une colonie forte ou plusieurs nourrissages. Stocké au rucher, versé dans le nourrisseur par petites doses selon la taille de la colonie. Jamais avec les hausses, pas en plein hiver." , category: "Nourrissement et santé" },
  { id: "candi1kg", label: "Candi — 1 kg (hiver)", priceCents: 400, desc: "Pain de candi de 1 kg, nourriture solide pour l'hiver : posé sur les têtes de cadres au-dessus de la grappe quand la ruche est trop légère. En hiver, pas de sirop liquide froid." , category: "Nourrissement et santé" },
  { id: "candi25kg", label: "Candi — 2,5 kg (hiver)", priceCents: 800, desc: "Pain de candi de 2,5 kg, le format classique d'hivernage : posé au-dessus de la grappe en urgence hivernale, les abeilles le prennent lentement sans se refroidir. Surveiller le poids de la ruche avant et après." , category: "Nourrissement et santé" },
  { id: "candi5kg", label: "Candi — 5 kg (hiver)", priceCents: 1400, desc: "Gros pain de candi de 5 kg pour un hiver long ou une colonie qui consomme beaucoup, prix au kilo le plus bas. Posé par morceaux au-dessus de la grappe, jamais de sirop liquide en plein hiver." , category: "Nourrissement et santé" },
  { id: "piegeFrelonNasse", label: "Piège sélectif frelon — 2 blocs de capture", priceCents: 4500, desc: "Modèle à 45 €, durable : un bloc de capture grillagé de chaque côté, appât sucré au centre dans un réservoir séparé. Le frelon attiré entre dans un bloc par le cône nasse et y reste pris ; la grille sélective des blocs laisse ressortir les abeilles et petits insectes. À poser au printemps pour les fondatrices et en saison près des ruches, relevé souvent, captures notées, appât renouvelé environ toutes les 3 semaines (7 €). Jamais de bouteille qui noie tout." , category: "Frelons et hiver" },
  { id: "harpeFrelon", label: "Harpe électrique anti-frelon", priceCents: 4500, desc: "Fils sous tension devant l'entrée en fin d'été : les frelons en vol stationnaire sont tués, les abeilles plus petites passent. À installer avant l'affaiblissement des colonies, dispositif sécurisé et entretenu." , category: "Frelons et hiver" },
  { id: "refractometre", label: "Réfractomètre à miel", priceCents: 2900, desc: "Mesure l'humidité du miel avant extraction et mise en pot : miel prêt sous environ 18 pour cent d'eau, limite légale 20 pour cent. L'outil qui évite les fermentations." , category: "Récolte et pots" },
  { id: "balanceRuche", label: "Balance de ruche", priceCents: 3900, desc: "Pesée régulière d'une ruche témoin : rentrées de miellée, consommation hivernale, réserves estimées sans ouvrir. À lire avec la météo et les floraisons." , category: "Visite et tenue" },
  { id: "ruchetteElevage", label: "Ruchette d'élevage / nucléus de fécondation", priceCents: 3500, desc: "Mini-colonie pour naissance, fécondation et début de ponte d'une jeune reine avant introduction. Fragile : pillage et famine y arrivent vite, surveillance rapprochée." , category: "Reine et carnet" },
  { id: "cupules", label: "Cupules et cadre d'élevage (lot)", priceCents: 900, desc: "Pour greffer de très jeunes larves et élever des reines en série, avec un calendrier écrit du greffage à la ponte." , category: "Reine et carnet" },
];
/** Équipement installé sur la ruche, avec valeurs par défaut sûres. */
export function equipmentOf(s: GameState): { plaquePosee: boolean; fondType: "bois" | "plastique"; nourrisseurType: "bois" | "plastique"; grilleReinePosee: boolean; corpsVitre: boolean; hausseVitree: boolean; voletsOuverts: boolean } {
  return {
    plaquePosee: s.equipment?.plaquePosee === true,
    fondType: s.equipment?.fondType === "bois" ? "bois" : "plastique",
    nourrisseurType: s.equipment?.nourrisseurType === "bois" ? "bois" : "plastique",
    grilleReinePosee: s.equipment?.grilleReinePosee === true,
    corpsVitre: s.equipment?.corpsVitre === true,
    hausseVitree: s.equipment?.hausseVitree === true,
    voletsOuverts: s.equipment?.voletsOuverts === true,
  };
}
/** Conseil simple pour les volets des vitres, selon la saison et la météo. */
export function vitreAdvice(s: GameState): string {
  const eq = equipmentOf(s);
  if (!eq.corpsVitre && !eq.hausseVitree) {
    return "Pas encore de vitre : le corps vitré (95 €) et la hausse vitrée (65 €) sont au Magasin, beaucoup plus chers que le bois, mais on observe les cadres de rive sans ouvrir ni enfumer. Idéal pour les enfants et les écoles.";
  }
  const season = seasonOf(dayOfYear(s.gameDay));
  const temp = weatherOf(s.gameDay, climateOf(s)).tempC;
  if (eq.voletsOuverts) {
    if (season === "hiver" || temp <= 8) return "Volets ouverts en saison froide : regarde vite fait, puis referme. La vitre laisse passer le froid, la grappe consomme plus de réserves pour se réchauffer.";
    if (season === "été" && temp >= 28) return "Volets ouverts en pleine chaleur : observe à l'ombre et referme vite, le soleil derrière la vitre chauffe la ruche comme une serre.";
    return "Volets ouverts : observe les cadres de rive en douceur, sans taper la vitre. Referme les volets après : les abeilles vivent dans le noir, la lumière les dérange et elles propolisent la vitre.";
  }
  if (season === "hiver" || temp <= 8) return "Volets fermés : bon choix en saison froide, les volets isolants protègent la grappe du froid qui passe par la vitre. Une petite observation courte reste possible.";
  if (season === "été" && temp >= 28) return "Volets fermés en pleine chaleur : bon choix, ils font de l'ombre et évitent l'effet de serre derrière la vitre.";
  return "Volets fermés, les abeilles sont dans le noir comme dans une vraie ruche. Ouvre-les pour observer les cadres de rive sans ouvrir la ruche, puis referme-les après.";
}
export function fondLabel(t: "bois" | "plastique"): string {
  return t === "bois" ? "Fond bois grillagé" : "Fond plastique type Nicot";
}
export function nourrisseurLabel(t: "bois" | "plastique"): string {
  return t === "bois" ? "Nourrisseur bois" : "Nourrisseur plastique type Nicot";
}
/** Conseil saisonnier pour la plaque de fond, en mots simples. */
export function plaqueAdvice(s: GameState): string {
  const season = seasonOf(dayOfYear(s.gameDay));
  const owned = ((s.materiel ?? {}).plaqueFond ?? 0) > 0;
  const pose = equipmentOf(s).plaquePosee;
  if (!owned) return "Tu n'as pas encore de plaque de fond : elle se met sous la ruche en hiver contre le froid, et sert au comptage varroa sur lange. Au Magasin, 9 €.";
  if (season === "hiver" || season === "automne") {
    return pose
      ? "Plaque posée : bon choix en saison froide, moins de courant d'air sous la grappe, consommation d'hiver réduite, et comptage varroa sur lange fiable."
      : "Plaque retirée en saison froide : le froid passe sous la grappe et la consommation monte. Pose-la pour l'hiver.";
  }
  if (season === "été") {
    return pose
      ? "Plaque posée en été : aération réduite, la ruche chauffe, plus de ventileuses et de barbe. Retire-la quand il fait chaud."
      : "Plaque retirée en été : bonne aération par le fond grillagé, la ruche respire.";
  }
  return pose
    ? "Plaque posée au printemps : utile pour compter les varroas sur lange, surveille la chaleur les beaux jours."
    : "Plaque retirée au printemps : bonne aération ; remets-la le temps d'un comptage varroa sur lange.";
}
/**
 * Normalise le stock et l'équipement des parties existantes, sans débit
 * ni reset : anciens articles génériques convertis vers les articles
 * conservés, fond et nourrisseur type Nicot installés par défaut comme
 * chez Mickael (le reste de la ruche en bois).
 */
export const FEEDER_CAPACITY_KG = 3; // capacité normale d'un nourrisseur de toit

/** Cohérence du sirop, sans perdre de réserves : le nourrisseur ne peut
 * pas contenir plus que sa capacité. Le surplus des anciens
 * nourrissages cumulés (ex. 5,99 kg affichés pour 3 kg de capacité)
 * devient du sirop déjà pris et stocké dans les cadres. Le total des
 * réserves (nectarKg) ne change pas. */
export function normalizeSyrup(s: GameState): void {
  s.syrupStoredKg ??= 0;
  s.syrupKg = Math.max(0, s.syrupKg ?? 0);
  if (s.syrupKg > FEEDER_CAPACITY_KG) {
    s.syrupStoredKg += s.syrupKg - FEEDER_CAPACITY_KG;
    s.syrupKg = FEEDER_CAPACITY_KG;
  }
  // Le sirop stocké fait partie des réserves liquides, hors nourrisseur.
  s.syrupStoredKg = Math.max(0, Math.min(s.syrupStoredKg, Math.max(0, s.nectarKg - s.syrupKg)));
}

/** Stock de nourrissement au rucher : bidons de sirop en litres et pains
 * de candi en kg, achetés au Magasin puis versés/posés par le geste
 * Nourrir. Un bidon entamé garde son reste (siropResteLitres). */
export const SYRUP_SIZES: { id: string; liters: number }[] = [
  { id: "sirop1L", liters: 1 }, { id: "sirop5L", liters: 5 }, { id: "sirop10L", liters: 10 },
];
export const CANDI_SIZES: { id: string; kg: number }[] = [
  { id: "candi1kg", kg: 1 }, { id: "candi25kg", kg: 2.5 }, { id: "candi5kg", kg: 5 },
];
export function syrupStockLiters(s: GameState): number {
  const m = s.materiel ?? {};
  return (m.siropResteLitres ?? 0) + SYRUP_SIZES.reduce((a, x) => a + (m[x.id] ?? 0) * x.liters, 0);
}
export function candiStockKg(s: GameState): number {
  const m = s.materiel ?? {};
  return (m.candiResteKg ?? 0) + CANDI_SIZES.reduce((a, x) => a + (m[x.id] ?? 0) * x.kg, 0);
}
/** Verse jusqu'à `liters` depuis le stock (reste entamé d'abord, puis on
 * ouvre le plus petit bidon suffisant). Renvoie la quantité versée. */
function consumeSyrupStock(s: GameState, liters: number): number {
  s.materiel ??= {}; const m = s.materiel;
  let need = liters;
  const fromReste = Math.min(m.siropResteLitres ?? 0, need);
  m.siropResteLitres = Math.max(0, (m.siropResteLitres ?? 0) - fromReste); need -= fromReste;
  while (need > 0.001) {
    const avail = SYRUP_SIZES.filter((x) => (m[x.id] ?? 0) > 0);
    if (avail.length === 0) break;
    const pick = avail.find((x) => x.liters >= need) ?? avail[avail.length - 1]!;
    m[pick.id] = (m[pick.id] ?? 0) - 1;
    const use = Math.min(pick.liters, need);
    m.siropResteLitres = (m.siropResteLitres ?? 0) + (pick.liters - use);
    need -= use;
  }
  return Math.round((liters - need) * 100) / 100;
}
function consumeCandiStock(s: GameState, kg: number): number {
  s.materiel ??= {}; const m = s.materiel;
  let need = kg;
  const fromReste = Math.min(m.candiResteKg ?? 0, need);
  m.candiResteKg = Math.max(0, (m.candiResteKg ?? 0) - fromReste); need -= fromReste;
  while (need > 0.001) {
    const avail = CANDI_SIZES.filter((x) => (m[x.id] ?? 0) > 0);
    if (avail.length === 0) break;
    const pick = avail.find((x) => x.kg >= need) ?? avail[avail.length - 1]!;
    m[pick.id] = (m[pick.id] ?? 0) - 1;
    const use = Math.min(pick.kg, need);
    m.candiResteKg = (m.candiResteKg ?? 0) + (pick.kg - use);
    need -= use;
  }
  return Math.round((kg - need) * 100) / 100;
}

export function normalizeEquipment(s: GameState): void {
  normalizeSyrup(s);
  s.materiel ??= {};
  const m = s.materiel;
  const move = (from: string, to: string) => {
    if ((m[from] ?? 0) > 0) { m[to] = (m[to] ?? 0) + (m[from] ?? 0); delete m[from]; }
  };
  move("nourrisseur", "nourrisseurPlastique"); // ancien nourrisseur de toit générique
  move("corps", "corpsBois"); // ancien corps générique
  move("plancher", "fondBois"); // ancien plancher grillagé générique
  if ((m.siropBidon ?? 0) > 0) { m.siropResteLitres = (m.siropResteLitres ?? 0) + (m.siropBidon ?? 0) * 2; delete m.siropBidon; } // ancien bidon générique = 2 L en stock
  move("candiPain", "candi25kg"); // ancien pain de candi = format 2,5 kg
  if ((m.cadresCire ?? 0) > 0) { // ancien lot cadres + cire : rien n'est perdu
    m.cadresCorps = (m.cadresCorps ?? 0) + (m.cadresCire ?? 0);
    m.cireCorps = (m.cireCorps ?? 0) + (m.cadresCire ?? 0);
    delete m.cadresCire;
  }
  // La ruche de départ comprend un fond et un nourrisseur : type Nicot
  // par défaut, sauf si le joueur ne possède que la version bois.
  if ((m.fondPlastique ?? 0) === 0 && (m.fondBois ?? 0) === 0) m.fondPlastique = 1;
  if ((m.nourrisseurPlastique ?? 0) === 0 && (m.nourrisseurBois ?? 0) === 0) m.nourrisseurPlastique = 1;
  s.equipment ??= {};
  if (s.equipment.fondType == null) {
    s.equipment.fondType = (m.fondPlastique ?? 0) > 0 ? "plastique" : "bois";
  }
  if (s.equipment.nourrisseurType == null) {
    s.equipment.nourrisseurType = (m.nourrisseurPlastique ?? 0) > 0 ? "plastique" : "bois";
  }
  // Plaque déjà achetée avant ce geste : elle était comptée posée en hiver.
  if (s.equipment.plaquePosee == null) s.equipment.plaquePosee = (m.plaqueFond ?? 0) > 0;
}

function recordMoney(s: GameState, label: string, amountCents: number, countAsEarned = true) {
  s.moneyCents += amountCents;
  if (amountCents > 0 && countAsEarned) s.totalEarnedCents += amountCents;
  else if (amountCents < 0) s.totalSpentCents += -amountCents;
  s.moneyHistory = [
    ...(s.moneyHistory ?? []),
    { gameDay: s.gameDay, label, amountCents, balanceCents: s.moneyCents },
  ].slice(-40);
}

/** Titres d'apiculteur selon les points (score, pas de la monnaie). */
export const BEEKEEPER_TITLES = [
  { points: 0, label: "Débutant" },
  { points: 50, label: "Apiculteur du dimanche" },
  { points: 150, label: "Apiculteur confirmé" },
  { points: 300, label: "Apiculteur chevronné" },
  { points: 500, label: "Maître apiculteur" },
  { points: 800, label: "Grand maître apiculteur" },
] as const;
export function titleFor(points: number): {
  title: string;
  nextTitle: string | null;
  pointsToNext: number | null;
} {
  let idx = 0;
  for (let i = 0; i < BEEKEEPER_TITLES.length; i++) {
    const t = BEEKEEPER_TITLES[i];
    if (t && points >= t.points) idx = i;
  }
  const cur = BEEKEEPER_TITLES[idx];
  const next = BEEKEEPER_TITLES[idx + 1];
  return {
    title: cur?.label ?? "Débutant",
    nextTitle: next?.label ?? null,
    pointsToNext: next ? Math.max(0, next.points - points) : null,
  };
}

/** Prix au kilo selon le type de miel (mêmes prix que les miellées). */
export function priceForHoneyType(type: string): number {
  if (type.includes("bruyère")) return 18;
  if (type.includes("acacia")) return 18;
  if (type.includes("châtaignier")) return 17;
  if (type.includes("tilleul")) return 16;
  if (type.includes("printemps")) return 13;
  if (type.includes("colza")) return 12;
  return 14; // toutes fleurs
}

/** Couvain déjà présent le 1er mars : la reine a repris sa ponte en
 * fin d'hiver, œufs, larves et couvain operculé sont déjà là. Les
 * premières naissances arrivent donc dès les premiers jours de jeu. */
function starterBroodCohorts(gameDay: number, scale = 1): Cohort[] {
  const cohorts: Cohort[] = [];
  for (let age = 20; age >= 0; age--) {
    const rate = age > 14 ? 70 : age > 8 ? 110 : age > 2 ? 170 : 220;
    cohorts.push({ laidDay: gameDay - age, count: rate * scale });
  }
  return cohorts;
}
function starterWorkerCohorts(gameDay: number, workers: number): WorkerCohort[] {
  // Abeilles d'hiver : nées à l'automne, longues vies, encore nombreuses au 1er mars.
  return ([[55, 0.18], [80, 0.32], [110, 0.32], [140, 0.18]] as [number, number][])
    .map(([age, share]) => ({ birthDay: gameDay - age, count: workers * share }));
}

export function newGame(nowMs: number): GameState {
  return {
    version: 1,
    beekeeperName: "Apiculteur",
    apiaryName: "Mon rucher",
    departmentCode: null, // demandé au joueur : les floraisons suivront son département
    apiaryPlaced: false, // à placer sur la carte au départ
    apiaryX: null,
    apiaryY: null,
    startedAtMs: nowMs,
    lastTickMs: nowMs,
    gameDay: START_GAME_DAY, // matin du 1er mars
    startGameDay: START_GAME_DAY,
    speed: 7,
    workers: START_WORKERS, // essaim hiverné sur cadres + 1 reine
    dead: false,
    queenBirthDay: START_GAME_DAY - 220, // reine de l'année précédente, déjà en ponte
    queenCount: 1,
    queenCellStartedDay: null,
    queenMatingUntilDay: null,
    cohorts: starterBroodCohorts(START_GAME_DAY, 1.8), // environ 5 000 cellules, tous stades
    workerCohorts: starterWorkerCohorts(START_GAME_DAY, START_WORKERS),
    nectarKg: 0,
    syrupKg: 0,
    syrupStoredKg: 0,
    honeyCorpsKg: 10, // réserves restantes de l'hivernage, à surveiller en mars (mois de la faim)
    honeyHausseKg: 0,
    honeyHausseCappedKg: 0,
    storedFramesKg: 0,
    storedFramesCappedKg: 0,
    pollenKg: 1.2, // pain d'abeille en réserve pour relancer le couvain
    framesBuilt: 6, // environ 6 cadres bâtis et occupés au printemps : couvain au centre, réserves sur les rives
    hausses: 0,
    hausseFramesBuilt: 0,
    varroaMites: 0,
    trapsUntilDay: -1000,
    lastFeedDay: -100,
    lastTreatDay: -1000,
    harvestedTotalKg: 0,
    harvestCount: 0,
    biggestHarvestKg: 0,
    seasonsCrossed: 0,
    wintersCrossed: 0,
    peakWorkers: START_WORKERS,
    totalBirths: 0, // naissances depuis l'installation chez le joueur
    levelIndex: 0,
    lastSeason: "printemps", // départ le 1er mars : pas de faux passage hiver -> printemps
    flags: { budget1000Equilibre: 1, developpementFevrier2026: 1, hausseErreur20261221: 1, retraitX2X3SansDemande20261221: 1 }, // départ 1 000 € le 1er mars ; drapeau historique gardé pour ne jamais rééquilibrer une colonie existante
    congestionDays: 0,
    points: 0,
    questsDone: [],
    missionsDone: [],
    quizDone: [],
    diagDone: [],
    discoveries: [],
    queenRace: "noire",
    raceChoiceDone: false,
    nextQueenRace: null,
    drones: 0,
    swarmPendingUntilDay: null,
    queenless: false,
    essaims: [],
    swarmInTree: null,
    visitLog: [],
    varroaCounts: [],
    lastVarroaCountDay: -100,
    weightLog: [],
    gameMode: "intermediaire",
    divisionsDone: 0,
    honeyStockKg: 0,
    honeyStockType: "",
    hausseHoneyType: "",
    waxKg: 0,
    propolisG: 0,
    pollenStockG: 0,
    candles: 0,
    hydromelLiters: 0,
    hydromelReadyDay: null,
    orders: [],
    nextOrderId: 1,
    lastOrderDay: -100,
    ordersDelivered: 0,
    flowerPatches: 0,
    lastPlantDay: -100,
    location: "rucher",
    travelUntilDay: -1000,
    lastPollenTrapDay: -100,
    treatWaitUntilDay: -1000,
    hornetCapturedQueens: 0,
    hornetCapturedWorkers: 0,
    hornetNestReportedDay: null,
    hornetNestTreatedDay: null,
    hornetNestTransferredDay: null,
    hornetNestX: 170, hornetNestY: 105,
    hornetNestPlace: "grand arbre en lisière du bois de châtaigniers",
    hornetNestId: 1, hornetNestPresent: true, hornetNestSizeFactor: 1,
    hornetNestSpawnDay: START_GAME_DAY, hornetNextNestCheckDay: null,
    hornetQueensThisSpring: 0, hornetTrapSpringDays: 0, hornetSpringCycle: 0,
    hornetKilledByBees: 0,
    entranceReduced: false,
    moneyCents: START_MONEY_CENTS - 40700, // kit de départ acheté : essaim hiverné 6 cadres 170 + ruche cadres filés 150 + tenue 45 + enfumoir 25 + granulés 8 + lève-cadre 9 = 407 €, reste 593 €
    totalEarnedCents: 0,
    totalSpentCents: 40700,
    moneyHistory: [
      {
        gameDay: START_GAME_DAY,
        label: "Budget d'apiculteur de départ",
        amountCents: START_MONEY_CENTS,
        balanceCents: START_MONEY_CENTS,
      },
      {
        gameDay: START_GAME_DAY,
        label: "Kit de départ : essaim hiverné sur 6 cadres 170 €, ruche avec cadres filés 150 €, tenue 45 €, enfumoir 25 €, granulés 8 €, lève-cadre 9 €",
        amountCents: -40700,
        balanceCents: START_MONEY_CENTS - 40700,
      },
    ],
    loanDebtCents: 0,
    ownedHausses: 0,
    entranceDoorOwned: false,
    spareRuchettes: 0,
    spareHives: 0,
    spareHiveRaces: [],
    honeyStockPriceKg: 14,
    hydromelReady: false,
    lessonsRead: [],
    encyclopediaUnlocked: [],
    encyclopediaTestUnlockAll: false,
    lastLessonReadMs: 0,
    smokerOwned: true, // acheté dans le kit de départ
    materiel: { tenue: 1, leveCadre: 1, granules: 10, carnet: 1, fondPlastique: 1, nourrisseurPlastique: 1, plaqueFond: 1 },
    equipment: { plaquePosee: false, fondType: "plastique", nourrisseurType: "plastique" },
    visitUntilMs: 0,
    tutorialEnabled: true,
    lessonCardsEnabled: true,
  };
}

/**
 * Rééquilibrage unique (21/12/2026) des parties commencées avec
 * l'ancien départ de 4 ouvrières en mars : la colonie est alignée, à
 * sa date actuelle, sur la trajectoire d'un essaim hiverné parti le
 * 1er février. Argent, points, journal, leçons, matériel et choix du
 * joueur sont conservés : aucun reset. Une colonie déjà forte, déjà
 * récoltée, divisée, sans reine ou au-delà du premier printemps n'est
 * pas touchée.
 */
export function rebalanceYoungColony(s: GameState): string | null {
  s.flags ??= {};
  if (s.flags.developpementFevrier2026) return null;
  s.flags.developpementFevrier2026 = 1;
  s.startGameDay ??= s.gameDay < 0 ? LEGACY_FEB_START_GAME_DAY : 0.35;
  if (
    s.dead || s.queenless || s.gameDay > 75 || (s.wintersCrossed ?? 0) > 0 ||
    (s.harvestCount ?? 0) > 0 || (s.divisionsDone ?? 0) > 0
  ) return null;
  const trajectory: [number, number][] = [
    [LEGACY_FEB_START_GAME_DAY, START_WORKERS], [0.35, 13000], [14, 16500],
    [28, 21000], [42, 26000], [60, 31000], [75, 35000],
  ];
  let target = START_WORKERS;
  for (let i = 1; i < trajectory.length; i++) {
    const prev = trajectory[i - 1];
    const cur = trajectory[i];
    if (prev && cur && s.gameDay <= cur[0]) {
      target = prev[1] + ((s.gameDay - prev[0]) / (cur[0] - prev[0])) * (cur[1] - prev[1]);
      break;
    }
    if (cur) target = cur[1];
  }
  // Reine de l'essaim hiverné : née l'année précédente, pas à la création.
  if (queenAgeDays(s) < 180) s.queenBirthDay = LEGACY_FEB_START_GAME_DAY - 220;
  if (s.workers >= target * 0.75) return null;
  const before = Math.round(s.workers);
  s.workers = Math.max(s.workers, target);
  s.peakWorkers = Math.max(s.peakWorkers ?? 0, s.workers);
  s.workerCohorts = s.gameDay < 0
    ? starterWorkerCohorts(s.gameDay, s.workers)
    : ([[1.5, 0.1], [7, 0.34], [15, 0.27], [19.5, 0.11], [28, 0.18]] as [number, number][])
        .map(([age, share]) => ({ birthDay: s.gameDay - age, count: s.workers * share }));
  const broodTarget = Math.min(22000, s.workers * 0.9);
  if (broodCounts(s).total < broodTarget * 0.75) {
    s.cohorts = starterBroodCohorts(s.gameDay, broodTarget / 2760);
  }
  s.framesBuilt = Math.max(s.framesBuilt, Math.min(9, 6 + Math.max(0, s.gameDay) / 18));
  s.honeyCorpsKg = Math.max(s.honeyCorpsKg, s.gameDay < 0 ? 8 : 5);
  s.pollenKg = Math.max(s.pollenKg, 1);
  s.totalBirths = Math.max(s.totalBirths ?? 0, Math.round(s.workers * 0.55));
  if (s.swarmPendingUntilDay != null) {
    // La congestion venait de l'ancien départ trop lent : on laisse au
    // joueur le temps de poser la hausse avant toute cellule royale.
    s.swarmPendingUntilDay = null;
    s.congestionDays = 0;
  }
  return `Rééquilibrage du développement : ta colonie, partie avec l'ancien départ de 4 ouvrières, est alignée sur un essaim hiverné parti le 1er février avec la reine déjà en ponte. Au ${dateLabel(s.gameDay)}, elle passe d'environ ${before.toLocaleString("fr-FR")} à ${Math.round(s.workers).toLocaleString("fr-FR")} ouvrières, avec le couvain, les cadres bâtis et les réserves qui vont avec. Argent, points, journal, leçons et matériel sont inchangés : aucune remise à zéro. Surveille la place : la hausse se prépare avant le colza de début avril.`;
}

// ---------- Calendrier & météo ----------

export function dayOfYear(gameDay: number): number {
  return (START_DOY + Math.floor(gameDay)) % 365;
}
export function yearOf(gameDay: number): number {
  return Math.floor((START_DOY + gameDay) / 365) + 1;
}
export function seasonOf(doy: number): string {
  if (doy >= 59 && doy < 151) return "printemps"; // mars-mai
  if (doy >= 151 && doy < 243) return "été"; // juin-août
  if (doy >= 243 && doy < 334) return "automne"; // sept-nov
  return "hiver";
}

const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export function dateLabel(gameDay: number): string {
  let doy = dayOfYear(gameDay);
  for (let m = 0; m < 12; m++) {
    const len = MONTH_DAYS[m] ?? 30;
    if (doy < len) return `${doy + 1} ${MONTHS[m] ?? ""}`;
    doy -= len;
  }
  return "31 décembre";
}

export interface CalendarMonth {
  monthIndex: number; month: string; season: string; icon: string;
  flowers: string; colony: string; gestures: string[]; watch: string; avoid: string;
}
// Calendrier de base (plaine) : les fleurs sont adaptées au département
// du joueur dans calendarOf. Repères à adapter à la météo et aux
// floraisons de l'année. Il guide, il ne remplace pas l'observation.
export const ANNUAL_CALENDAR: CalendarMonth[] = [
  { monthIndex: 0, month: "Janvier", season: "hiver", icon: "❄️", flowers: "Presque rien dehors ; noisetier en fin de mois les années douces.", colony: "Grappe serrée autour de la reine, ponte presque arrêtée, consommation lente des réserves.", gestures: ["Soupeser la ruche sans ouvrir", "Écouter le bourdonnement en collant l'oreille", "Candi seulement si la ruche est légère", "Préparer et réparer le matériel"], watch: "Le poids : une Dadant prête pour l'hiver pèse environ 32 à 35 kg au total.", avoid: "Ouvrir la ruche : la grappe perd sa chaleur." },
  { monthIndex: 1, month: "Février", season: "hiver", icon: "🌤️", flowers: "Noisetier, premiers saules : le premier pollen rentre les jours doux.", colony: "La reine a repris sa ponte : le couvain grandit, la consommation augmente, la colonie prépare le printemps.", gestures: ["Surveiller les réserves, c'est le mois de la faim", "Observer les pelotes de pollen les jours doux", "Préparer hausse, cadres et cire pour le colza", "Première visite très courte seulement par temps doux et calme"], watch: "Une ruche qui s'allège vite : candi au-dessus de la grappe.", avoid: "Sirop liquide froid que les abeilles ne peuvent pas traiter." },
  { monthIndex: 2, month: "Mars", season: "printemps", icon: "🌱", flowers: "Saule, prunellier, premiers fruitiers : pollen abondant.", colony: "Démarrage : ponte en hausse, premières visites par beau temps doux.", gestures: ["Première visite courte et enfumée par temps doux", "Vérifier ponte, réserves et place", "Piéger les fondatrices frelon après les gelées", "Sirop léger en petites quantités seulement si besoin"], watch: "Faim de fin d'hiver : beaucoup de colonies meurent en mars, pas en janvier.", avoid: "Visiter par vent ou froid, ou nourrir fort d'un coup." },
  { monthIndex: 3, month: "Avril", season: "printemps", icon: "🌼", flowers: "Colza en pleine floraison dès le début du mois, pissenlit et fruitiers : grande miellée de printemps.", colony: "Couvain en pleine expansion, cirières actives, risque d'essaimage qui monte.", gestures: ["Hausse déjà posée avant le colza, deuxième si la première se remplit", "Visites tous les 7 à 10 jours : cellules royales ?", "Donner de la place, cadres bâtis au centre", "Préparer ruchettes et essaims artificiels"], watch: "Les cellules royales operculées : départ possible dans 1 à 4 jours.", avoid: "Laisser la colonie à l'étroit en pleine miellée." },
  { monthIndex: 4, month: "Mai", season: "printemps", icon: "🌸", flowers: "Fin du colza puis acacia : grandes miellées, miel qui monte vite.", colony: "Pic de ponte, environ 1 500 œufs par jour pour une reine forte ; essaimage maximal.", gestures: ["Surveiller l'essaimage chaque semaine", "Ajouter une hausse si la première se remplit", "Récolter le surplus operculé de la hausse si la colonie a de quoi vivre", "Diviser les colonies trop fortes"], watch: "Dès la première année, un vrai surplus operculé dans la hausse peut se récolter au printemps ; le miel du corps reste toujours aux abeilles. Le colza s'extrait vite, il cristallise dans les cadres.", avoid: "Récolter du miel non operculé, trop humide." },
  { monthIndex: 5, month: "Juin", season: "été", icon: "☀️", flowers: "Tilleul, ronce, trèfle : miellées d'été, jours longs.", colony: "Population au maximum, ventileuses et barbe les jours chauds.", gestures: ["Donner de la place : deuxième, troisième hausse", "Veiller à l'eau proche pour rafraîchir", "Retirer la plaque de fond quand il fait chaud", "Compter le varroa pour savoir où on en est"], watch: "La chaleur : barbe, ventilation, eau ; ombre l'après-midi si possible.", avoid: "Traiter le varroa avec les hausses de récolte en place." },
  { monthIndex: 6, month: "Juillet", season: "été", icon: "🌻", flowers: "Châtaignier, tournesol : dernières grandes miellées.", colony: "Ponte qui ralentit, faux-bourdons encore présents, frelons qui arrivent.", gestures: ["Récolter les hausses operculées aux trois quarts", "Chasse-abeilles la veille de la récolte", "Après la récolte : compter et traiter le varroa", "Protéger l'entrée contre les frelons"], watch: "Le varroa : les abeilles d'hiver naissent bientôt, il faut les protéger.", avoid: "Laisser les hausses trop longtemps et retarder le traitement." },
  { monthIndex: 7, month: "Août", season: "été", icon: "🍯", flowers: "Tournesol, bruyère par endroits, disette possible entre miellées.", colony: "Population qui baisse, pillage possible, pression frelon en hausse.", gestures: ["Traitement varroa de fin d'été, sans hausses", "Réduire l'entrée, surveiller le pillage", "Nourrir au sirop épais si les réserves sont basses", "Pièges et porte anti-frelon en place"], watch: "Le pillage en disette : combats à l'entrée, abeilles aux fissures.", avoid: "Exposer du miel ou du sirop à l'air libre au rucher." },
  { monthIndex: 8, month: "Septembre", season: "automne", icon: "🍂", flowers: "Lierre, aster : dernières réserves avant l'hiver.", colony: "Abeilles d'hiver qui naissent, faux-bourdons chassés, ponte en baisse.", gestures: ["Vérifier le poids : 12 à 15 kg de réserves minimum", "Compléter au sirop épais assez tôt pour être operculé", "Déclarer ses ruches entre le 1er septembre et le 31 décembre", "Signaler les nids de frelons à la mairie ou au référent"], watch: "La pression frelon au maximum : entrées protégées.", avoid: "Nourrir tard au sirop liquide que les abeilles ne stockeront plus." },
  { monthIndex: 9, month: "Octobre", season: "automne", icon: "🎃", flowers: "Lierre en fin de floraison, puis plus grand-chose.", colony: "Grappe qui se forme les nuits froides, dernières sorties les jours doux.", gestures: ["Dernière visite courte si besoin, puis on laisse tranquille", "Plaque de fond posée, isolant sous le toit", "Entrée réduite contre frelons, pillage et souris", "Peser et noter le poids de départ d'hiver"], watch: "Les souris qui cherchent un abri chaud dans les ruches faibles.", avoid: "Ouvrir par temps froid pour « vérifier »." },
  { monthIndex: 10, month: "Novembre", season: "automne", icon: "🌧️", flowers: "Rien à butiner : la colonie vit sur ses réserves.", colony: "Grappe hivernale, ponte arrêtée ou presque, varroa surtout sur les abeilles.", gestures: ["Traitement d'hiver hors couvain selon le produit autorisé", "Soupeser sans ouvrir", "Nettoyer, réparer, peindre le matériel rangé", "Relire son carnet de rucher et préparer la saison"], watch: "Une ruche trop légère : candi au-dessus de la grappe.", avoid: "Déranger la grappe par des chocs ou des visites." },
  { monthIndex: 11, month: "Décembre", season: "hiver", icon: "🎄", flowers: "Aucune floraison : repos du rucher.", colony: "Grappe serrée, consommation lente, reine au centre bien au chaud.", gestures: ["Déclaration des ruches avant le 31 décembre si pas faite", "Contrôler le poids une fois, sans ouvrir", "Préparer les commandes de printemps : cire, cadres, pots", "Planter haies et fleurs mellifères pour l'année suivante"], watch: "Le vent qui peut renverser un toit mal arrimé.", avoid: "Ouvrir entre Noël et le Nouvel An pour montrer les abeilles." },
];
export function monthIndexOf(gameDay: number): number {
  let doy = dayOfYear(gameDay);
  for (let m = 0; m < 12; m++) {
    const len = MONTH_DAYS[m] ?? 30;
    if (doy < len) return m;
    doy -= len;
  }
  return 11;
}
export function calendarOf(s: GameState) {
  const currentMonthIndex = monthIndexOf(s.gameDay);
  // Les fleurs du calendrier suivent le département du joueur : en
  // Méditerranée on ne parle pas du colza d'avril comme en plaine, et en
  // montagne tout arrive plus tard. Les gestes restent les mêmes repères.
  const profile = climateOf(s);
  const months = ANNUAL_CALENDAR.map((m) => ({
    ...m,
    flowers: profile.flowersByMonth[m.monthIndex] ?? m.flowers,
  }));
  return { currentMonthIndex, months };
}

// Courbe annuelle douce à partir de points clés (jour de l'année -> valeur)
function curve(points: [number, number][], doy: number): number {
  // Points toujours écrits triés par jour aux appels : pas de tri à
  // chaque pas de simulation (coûteux sur Cloudflare Workers).
  const pts = points;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return 0;
  if (doy <= first[0]) {
    // interpolation entre le dernier point (année précédente) et le premier
    const span = first[0] + 365 - last[0];
    const t = (doy + 365 - last[0]) / span;
    return last[1] + (first[1] - last[1]) * t;
  }
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    if (prev && cur && doy <= cur[0]) {
      const t = (doy - prev[0]) / (cur[0] - prev[0]);
      return prev[1] + (cur[1] - prev[1]) * t;
    }
  }
  const span = first[0] + 365 - last[0];
  const t = (doy - last[0]) / span;
  return last[1] + (first[1] - last[1]) * t;
}

// Miellées : printemps (colza, fruitiers, acacia) puis été (tilleul, châtaignier, tournesol)
const nectarFlowBase = (doy: number) =>
  curve([[15, 0], [45, 0.08], [60, 0.22], [75, 0.42], [90, 0.72], [105, 0.95], [120, 1], [150, 0.92], [195, 0.85], [225, 0.5], [255, 0.25], [285, 0.08], [315, 0.01], [345, 0]], doy);
const pollenFlowBase = (doy: number) =>
  curve([[15, 0], [45, 0.35], [60, 0.65], [75, 0.9], [90, 1], [120, 0.95], [165, 0.6], [195, 0.5], [225, 0.5], [255, 0.45], [285, 0.2], [315, 0.02], [345, 0]], doy);
/** Apports adaptés au département : floraisons décalées (Sud tôt,
 *  montagne tard), creux sec de plein été dans le Sud, belles
 *  floraisons d'automne méditerranéennes, plancher tropical. */
function adaptedFlow(s: GameState, doy: number, base: (d: number) => number): number {
  const profile = climateOf(s);
  let flow = base(effectiveDoy(profile, doy));
  if (profile.summerDearth > 0 && doy >= 190 && doy < 255) {
    // Sécheresse de plein été : le creux est au plus fort fin juillet-août.
    const peak = 1 - Math.abs(doy - 222) / 40;
    flow *= 1 - profile.summerDearth * Math.max(0, Math.min(1, peak));
  }
  if (profile.autumnBoost !== 1 && doy >= 250 && doy < 330) {
    flow = Math.min(1, flow * profile.autumnBoost);
  }
  return Math.max(profile.flowFloor, Math.min(1, flow));
}
export function nectarFlowOf(s: GameState, doy: number): number {
  return adaptedFlow(s, doy, nectarFlowBase);
}
export function pollenFlowOf(s: GameState, doy: number): number {
  return adaptedFlow(s, doy, pollenFlowBase);
}
// Ponte de la reine : déjà reprise début février, forte en mars,
// plein régime avril-juin, arrêt en hiver.
const layingSeasonBase = (doy: number) =>
  curve([[15, 0.03], [31, 0.15], [45, 0.28], [60, 0.42], [75, 0.58], [90, 0.75], [105, 0.88], [135, 1], [165, 1], [195, 0.8], [225, 0.45], [255, 0.22], [285, 0.08], [315, 0.03], [345, 0.01]], doy);
/** Ponte selon le climat du département : reprise plus tôt dans le Sud,
 *  plus tard en montagne, presque continue sous les tropiques. */
export function layingSeasonOf(s: GameState, doy: number): number {
  const profile = climateOf(s);
  const base = layingSeasonBase(effectiveDoy(profile, doy));
  return profile.flowFloor > 0 ? Math.max(0.45, base) : base;
}
// Frelon asiatique : surtout août-octobre
const hornetPressureBase = (doy: number) =>
  curve([[15, 0], [150, 0.02], [195, 0.25], [225, 0.75], [255, 1], [285, 0.7], [315, 0.1], [345, 0]], doy);
/** Pression frelon selon le climat : saison plus longue dans le Sud. */
export function hornetPressureOf(s: GameState, doy: number): number {
  return hornetPressureBase(effectiveDoy(climateOf(s), doy));
}

// Nid de frelons asiatiques du territoire fictif : dans un grand arbre en
// lisière du bois de châtaigniers. Il est visible sur la carte pour que le
// choix d'emplacement tienne aussi compte de la distance au nid. La
// prédation est surtout sensible à moins d'environ 2 km ; plus loin, il
// reste une pression de fond, car d'autres nids peuvent exister hors carte.
export const HORNET_NEST = {
  x: 170,
  y: 105,
  label: "Nid de frelons asiatiques",
  place: "grand arbre en lisière du bois de châtaigniers",
} as const;
export const HORNET_NEST_TREATMENT_DELAY_DAYS = 14;
export const HORNET_NEST_TRANSFER_DELAY_DAYS = 3;
const HORNET_NEST_SPOTS = [
  { x: 170, y: 105, place: "grand arbre en lisière du bois de châtaigniers" },
  { x: 95, y: 300, place: "vieux chêne près de la lande et des haies" },
  { x: 455, y: 95, place: "grand peuplier près de la rivière et des saules" },
  { x: 520, y: 315, place: "haie haute en bordure de prairie" },
  { x: 330, y: 390, place: "arbre isolé près du village et des jardins" },
  { x: 250, y: 55, place: "lisière du bois d'acacias et de tilleuls" },
] as const;
export function currentHornetNest(s: GameState) {
  return {
    x: s.hornetNestX ?? HORNET_NEST.x, y: s.hornetNestY ?? HORNET_NEST.y,
    place: s.hornetNestPlace ?? HORNET_NEST.place,
    present: s.hornetNestPresent !== false,
    sizeFactor: s.hornetNestSizeFactor ?? 1,
    id: s.hornetNestId ?? 1,
  };
}
/** Poids estimé de la ruche : matériel Dadant vide ~18 kg (cadres inclus) + abeilles + réserves + hausses.
 *  Évaluation des réserves PAR SAISON, un seul texte partout (bandeau, Santé,
 *  alertes) : 7,8 kg en mars, ce n'est pas la famine, c'est correct pour le
 *  printemps. Le repère 12 à 15 kg minimum (15 à 20 en sécurité, 32 à 35 kg
 *  au total) est celui de l'HIVERNAGE : il ne s'applique qu'en automne/hiver.
 *  Printemps/été : famine seulement sous 2 kg, basses de 2 à 4 kg.
 *  Automne : rouge sous 8, orange 8-12, minimum 12-15, sécurité dès 15.
 *  Hiver : rouge sous 4, orange 4-8, correct 8-12, confort dès 12. */
export function hiveWeight(s: GameState) {
  const materialKg = 18;
  const beesKg = s.workers * 0.0001;
  const reservesKg = s.honeyCorpsKg + s.nectarKg;
  const haussesKg = s.hausses * 4 + s.honeyHausseKg;
  const totalKg = materialKg + beesKg + reservesKg + haussesKg + s.framesBuilt * 0.1;
  const season = seasonOf(dayOfYear(s.gameDay));
  const smallColony = (season === "printemps" || season === "été") && s.workers < 5000 && reservesKg >= 2 && reservesKg < 8;
  let readiness: string;
  let label: string;
  let advice: string;
  if (smallColony) {
    readiness = "neutre";
    label = "petite colonie en développement";
    advice = "Réserves adaptées à sa petite taille pour la saison : surveille la ponte et la place, nourris seulement si les réserves tombent sous 2 kg.";
  } else if (season === "printemps" || season === "été") {
    if (reservesKg < 2) {
      readiness = "rouge";
      label = "réserves très basses : nourrir vite, risque de famine";
      advice = `En ${season}, sous 2 kg de réserves la colonie peut mourir de faim, surtout par mauvais temps : nourris le soir au sirop, en petites quantités, sans renverser.`;
    } else if (reservesKg < 4) {
      readiness = "orange";
      label = `réserves basses pour le ${season} : surveiller de près`;
      advice = `Entre 2 et 4 kg en ${season}, la colonie tient quelques semaines mais sans marge : surveille le poids et la météo, nourris si le mauvais temps dure.`;
    } else if (reservesKg < 8) {
      readiness = "vert";
      label = `réserves correctes pour le ${season} : de quoi tenir`;
      advice = season === "printemps"
        ? "Au printemps, 4 à 8 kg de réserves, c'est correct : la colonie a de quoi nourrir le couvain en attendant les floraisons. Le repère 12-15 kg, c'est pour l'hiver, pas pour mars."
        : "En été, 4 à 8 kg dans le corps, c'est correct pendant la miellée : le surplus va dans les hausses. Le repère 12-15 kg, c'est pour l'hiver.";
    } else {
      readiness = "vert";
      label = `réserves confortables pour le ${season}`;
      advice = "Réserves confortables pour la saison : pas besoin de nourrir, surveille la place pour la ponte et les hausses.";
    }
  } else if (season === "automne") {
    if (reservesKg < 8) {
      readiness = "rouge";
      label = "trop légère pour l'hiver : nourrir au sirop épais";
      advice = "Automne : sous 8 kg, la colonie ne passera pas l'hiver. Nourris tôt au sirop épais pour viser 15 kg de réserves environ, puis laisse la grappe tranquille.";
    } else if (reservesKg < 12) {
      readiness = "orange";
      label = "légère pour l'hiver : compléter les réserves";
      advice = "Automne : entre 8 et 12 kg, c'est léger pour l'hiver (minimum 12 à 15 kg). Complète au sirop épais tant qu'il fait assez doux.";
    } else if (reservesKg < 15) {
      readiness = "vert-orange";
      label = "minimum d'hivernage atteint, marge faible";
      advice = "Minimum d'hivernage atteint (12 à 15 kg) : ça peut passer, mais 15 à 20 kg serait plus sûr. Surveille le varroa, une ruche lourde mais parasitée peut mourir au printemps.";
    } else {
      readiness = "vert";
      label = "prête pour l'hiver en sécurité";
      advice = "Réserves confortables pour l'hiver (15 kg et plus). Surveille quand même le varroa : une ruche lourde mais parasitée peut mourir au printemps.";
    }
  } else {
    // Hiver
    if (reservesKg < 4) {
      readiness = "rouge";
      label = "très légère en hiver : candi, risque de famine";
      advice = "En hiver, sous 4 kg la grappe peut mourir de faim avant le printemps : pose du candi au-dessus de la grappe, sans ouvrir.";
    } else if (reservesKg < 8) {
      readiness = "orange";
      label = "légère en hiver : surveiller, candi si ça baisse";
      advice = "Entre 4 et 8 kg en hiver, la marge est faible : soupèse sans ouvrir, et pose du candi si le poids baisse encore.";
    } else if (reservesKg < 12) {
      readiness = "vert-orange";
      label = "correcte pour l'hiver, marge à surveiller";
      advice = "Réserves correctes pour passer l'hiver, sans grande marge : soupèse de temps en temps, candi seulement si ça baisse fort en fin d'hiver.";
    } else {
      readiness = "vert";
      label = "confortable pour l'hiver";
      advice = "On soupèse sans ouvrir : poids correct, la grappe garde sa chaleur jusqu'au printemps.";
    }
  }
  return {
    totalKg: Math.round(totalKg * 10) / 10,
    reservesKg: Math.round(reservesKg * 10) / 10,
    materialKg, beesKg: Math.round(beesKg * 10) / 10,
    haussesKg: Math.round(haussesKg * 10) / 10,
    framesKg: Math.round(s.framesBuilt * 0.1 * 10) / 10,
    readiness, label, advice, season,
  };
}
export function varroaThreshold(season: string): number {
  return season === "printemps" ? 1 : season === "été" ? 2 : season === "automne" ? 2 : 1;
}
export function varroaAdvice(per100: number, season: string, hausses: number): string {
  const th = varroaThreshold(season);
  if (per100 > 3) return `Danger : plus de 3 varroas pour 100 abeilles. Traiter dès que possible${hausses > 0 ? ", mais jamais avec les hausses : récolte et retire-les d'abord" : ""}, produit autorisé selon la notice.`;
  if (per100 > th) return `Au-dessus du seuil de saison (${th} pour 100 abeilles en ${season}) : préparer le traitement au bon moment${hausses > 0 ? ", après retrait des hausses, jamais avec" : ""} — fin d'été après récolte et hiver hors couvain sont les deux rendez-vous clés.`;
  return `Sous le seuil de saison (${th} pour 100 abeilles en ${season}) : continuer à compter régulièrement, traitement aux rendez-vous clés (après récolte d'été sans hausses, hiver hors couvain).`;
}
/** L'essaim parti se pose en grappe dans l'arbre : 2 jours de jeu pour le cueillir. */
export function swarmLeavesToTree(s: GameState, gone: number): void {
  s.swarmInTree = { workers: Math.round(gone), queenRace: s.queenRace, sinceDay: s.gameDay, expiresDay: s.gameDay + (gameModeOf(s) === "debutant" ? 4 : 2) };
}
export function hornetNestRisk(s: GameState): { percent: number; label: string } {
  const queens = s.hornetQueensThisSpring ?? 0;
  const trapDays = s.hornetTrapSpringDays ?? 0;
  const percent = Math.round(Math.max(15, Math.min(85, 78 - queens * 9 - Math.min(18, trapDays * 0.45))));
  return { percent, label: percent <= 35 ? "faible" : percent <= 60 ? "moyen" : "fort" };
}

function annualCycleStartDay(gameDay: number): number {
  return Math.floor((START_DOY + gameDay) / 365) * 365 - START_DOY;
}
export function hornetNestDistanceKm(x: number, y: number, nestX: number = HORNET_NEST.x, nestY: number = HORNET_NEST.y): number {
  return Math.hypot(x - nestX, y - nestY) / 100;
}
export function hornetNestRiskLabel(distanceKm: number): string {
  if (distanceKm <= 0.7) return "très proche : forte pression fin d'été";
  if (distanceKm <= 1.5) return "proche : pression sensible fin d'été";
  if (distanceKm <= 2.2) return "à portée : pression modérée fin d'été";
  return "loin : pression faible de ce nid";
}
function hornetNestDistanceFactor(distanceKm: number | null): number {
  if (distanceKm == null) return 0.65; // rucher pas encore placé : territoire inconnu
  return Math.min(1.15, 0.18 + 0.97 * Math.exp(-distanceKm / 1.65));
}
export function hornetNestReported(s: GameState): boolean {
  return currentHornetNest(s).present && s.hornetNestReportedDay != null &&
    s.hornetNestReportedDay >= (s.hornetNestSpawnDay ?? 0);
}
export function hornetNestTreated(s: GameState): boolean {
  return currentHornetNest(s).present && s.hornetNestTreatedDay != null &&
    s.hornetNestTreatedDay >= (s.hornetNestSpawnDay ?? 0) && s.hornetNestTreatedDay <= s.gameDay;
}
export function hornetNestSeasonState(gameDay: number): {
  code: "fondatrice" | "croissance" | "predation" | "vide";
  label: string;
  detail: string;
} {
  const doy = dayOfYear(gameDay);
  if (doy >= 55 && doy < 150) {
    return {
      code: "fondatrice",
      label: "Fondatrice et nid primaire",
      detail: "Au printemps, une fondatrice démarre un petit nid abrité. Le piégeage sélectif des fondatrices est le geste utile.",
    };
  }
  if (doy >= 150 && doy < 213) {
    return {
      code: "croissance",
      label: "Nid en croissance",
      detail: "Le nid grossit pendant l'été. La prédation devant les ruches augmente ensuite, surtout fin d'été.",
    };
  }
  if (doy >= 213 && doy < 315) {
    return {
      code: "predation",
      label: "Prédation fin d'été / automne",
      detail: "Les ouvrières frelons se postent devant la planche d'envol : le principal dégât est la paralysie du butinage.",
    };
  }
  return {
    code: "vide",
    label: "Nid vide / inactif en hiver",
    detail: "En hiver, l'ancien nid est vide : seules les jeunes fondatrices hivernent ailleurs. On ne détruit pas un nid vide.",
  };
}
/** Pression réellement subie par cette colonie : saison × distance au nid. */
export function effectiveHornetPressure(s: GameState): number {
  if (s.dead) return 0;
  const seasonal = hornetPressureOf(s, dayOfYear(s.gameDay));
  if (seasonal <= 0) return 0;
  const nest = currentHornetNest(s);
  const distanceKm =
    s.apiaryPlaced && s.apiaryX != null && s.apiaryY != null
      ? hornetNestDistanceKm(s.apiaryX, s.apiaryY, nest.x, nest.y)
      : null;
  // En transhumance, la colonie n'est plus devant ce nid : pression de fond.
  const placeFactor =
    s.location === "rucher" ? hornetNestDistanceFactor(distanceKm) : 0.3;
  const nestFactor = !nest.present
    ? 0.16
    : hornetNestTreated(s)
      ? 0.18
      : hornetNestReported(s)
        ? 0.92
        : 1;
  return Math.min(1, seasonal * placeFactor * nestFactor * nest.sizeFactor);
}
// Durée de vie d'une ouvrière : ~38 j en saison, ~150 j pour les abeilles d'hiver
const workerLifespan = (doy: number) =>
  curve([[15, 150], [60, 110], [105, 55], [150, 38], [210, 38], [240, 42], [270, 65], [300, 120], [345, 150]], doy);

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export type WeatherKind = "soleil" | "nuageux" | "bruine" | "pluie";
export interface Weather {
  label: string;
  kind: WeatherKind;
  factor: number; // 0..1, effet sur le butinage (pluie franche : 0)
  tempC: number;
  rain: boolean; // bruine ou pluie : le fond sonore s'en sert
  windKmh: number;
}
export function weatherOf(gameDay: number, profile?: ClimateProfile): Weather {
  const dayIndex = Math.floor(gameDay);
  const doy = dayOfYear(gameDay);
  const r = hash01(dayIndex + 7);
  const season = seasonOf(doy);
  // Climat du département : températures décalées (Sud plus chaud,
  // montagne plus froid) et pluie plus ou moins fréquente.
  const tempOffset = profile?.tempOffsetC ?? 0;
  const rainFactor = profile?.rainFactor ?? 1;
  const rainProb = Math.min(0.85, (season === "hiver" ? 0.4 : season === "automne" ? 0.35 : 0.22) * rainFactor);
  const baseTemp = curve([[15, 4], [60, 11], [105, 15], [150, 19], [195, 24], [225, 24], [255, 19], [300, 11], [345, 5]], doy) + tempOffset;
  const tempC = Math.round(baseTemp + (hash01(dayIndex + 99) - 0.5) * 8);
  const windKmh = Math.round(4 + hash01(dayIndex + 55) * 34);
  // Vent fort et froid réduisent les sorties, même sans pluie.
  const windColdFactor = (windKmh >= 32 ? 0.55 : windKmh >= 25 ? 0.8 : 1) * (tempC < 12 ? 0.55 : 1);
  if (r < rainProb) {
    // Bruine très légère et chaude seulement : sorties très réduites.
    // Pluie franche : les butineuses ne sortent pas, aucun apport.
    if (tempC >= 15 && r < rainProb * 0.35) {
      return { label: "Bruine", kind: "bruine", factor: 0.15 * windColdFactor, tempC, rain: true, windKmh };
    }
    return { label: "Pluie", kind: "pluie", factor: 0, tempC, rain: true, windKmh };
  }
  if (r < rainProb + 0.3) {
    return { label: "Nuageux", kind: "nuageux", factor: 0.6 * windColdFactor, tempC, rain: false, windKmh };
  }
  return { label: "Soleil", kind: "soleil", factor: windColdFactor, tempC, rain: false, windKmh };
}


// Floraisons du moment et couleurs des pelotes de pollen rapportées
export interface Floraison {
  nom: string;
  pollenColors: string[];
}
export function floraisonOf(doy: number, profile?: ClimateProfile): Floraison {
  // Floraison du moment selon le département : on prend les fleurs du
  // mois du profil climatique du département, les mêmes que le
  // calendrier apicole affiché, pour ne jamais annoncer par exemple le
  // colza de plaine en mars dans l'Hérault (bruyère blanche là-bas).
  if (profile) {
    const monthEnds = [31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
    const month = Math.max(0, monthEnds.findIndex((end) => doy < end));
    const entry = profile.flowersByMonth[month] ?? "";
    const nom = entry.split(" :")[0]?.replace(/\.$/, "") ?? entry;
    const lower = nom.toLowerCase();
    const pollenColors =
      /romarin|bruyère|lavande|aster/.test(lower) ? ["#a855f7", "#f59e0b", "#ffffff"]
      : /colza|pissenlit|saule|noisetier|tournesol/.test(lower) ? ["#fde047", "#f97316", "#fef3c7"]
      : /acacia|fruitiers|aubépine|cistes|arbousier|lierre/.test(lower) ? ["#fef3c7", "#f59e0b", "#ffffff"]
      : /châtaignier|tilleul|trèfle|ronce/.test(lower) ? ["#fef08a", "#fb923c", "#a855f7"]
      : ["#facc15", "#f59e0b"];
    return { nom, pollenColors };
  }
  // Sans département choisi : repère de plaine tempérée, en attendant le choix.
  if (doy < 45) return { nom: "Fin d'hiver : sorties de propreté et premier pollen les jours doux", pollenColors: ["#facc15"] };
  if (doy < 75) return { nom: "Noisetier et saule : le pollen relance le couvain", pollenColors: ["#facc15", "#eab308"] };
  if (doy < 90) return { nom: "Saule, prunellier et premiers fruitiers", pollenColors: ["#facc15", "#fef3c7", "#f97316"] };
  if (doy < 105) return { nom: "Colza, pissenlit et fruitiers", pollenColors: ["#fde047", "#f97316", "#fef3c7"] };
  if (doy < 130) return { nom: "Colza en pleine floraison", pollenColors: ["#fde047", "#f97316"] };
  if (doy < 165) return { nom: "Acacia et aubépine", pollenColors: ["#fef3c7", "#fde68a", "#ffffff"] };
  if (doy < 195) return { nom: "Tilleul, ronce et trèfle", pollenColors: ["#fef08a", "#e7e5e4", "#a855f7"] };
  if (doy < 225) return { nom: "Châtaignier et tournesol", pollenColors: ["#facc15", "#fb923c", "#c2410c"] };
  if (doy < 255) return { nom: "Tournesol et sarrasin", pollenColors: ["#fb923c", "#ffffff", "#a855f7"] };
  if (doy < 295) return { nom: "Lierre et aster", pollenColors: ["#f59e0b", "#8b5cf6", "#dc2626"] };
  return { nom: "Fin de saison : les abeilles préparent l'hiver", pollenColors: ["#f59e0b"] };
}

// ---------- État dérivé ----------

export interface BroodCounts {
  eggs: number;
  larvae: number;
  capped: number;
  total: number;
}
export function broodCounts(s: GameState): BroodCounts {
  let eggs = 0, larvae = 0, capped = 0;
  for (const c of s.cohorts) {
    const age = s.gameDay - c.laidDay;
    if (age < 3) eggs += c.count;
    else if (age < 9) larvae += c.count;
    else if (age < 21) capped += c.count;
  }
  return { eggs, larvae, capped, total: eggs + larvae + capped };
}

export function hausseCapacityKg(s: GameState): number {
  return s.hausseFramesBuilt * HONEY_PER_HAUSSE_FRAME_KG;
}
export function varroaPercent(s: GameState): number {
  return s.workers > 0 ? (s.varroaMites / s.workers) * 100 : 0;
}
export function trapsActive(s: GameState): boolean {
  return s.gameDay <= s.trapsUntilDay;
}
/** Le piège sélectif à 2 blocs (45 €) est durable : acheté une fois,
 *  ensuite on ne renouvelle que l'appât. Les parties qui avaient déjà
 *  posé un piège avant ce modèle le gardent sans repayer 45 €. */
export function trapOwned(s: GameState): boolean {
  return ((s.materiel ?? {}).piegeFrelonNasse ?? 0) > 0 || (s.flags.trapsEver ?? 0) > 0;
}

export function queenAgeDays(s: GameState): number {
  return Math.max(0, s.gameDay - (s.queenBirthDay ?? 0));
}
/** Année calendaire du jeu : le départ (1er mars, jour 0) est en 2026. */
export function queenBirthYear(s: GameState): number {
  return 2025 + yearOf(s.queenBirthDay ?? 0);
}
/** Code international de marquage des reines, selon le dernier chiffre de l'année de naissance. */
export function queenMarkForYear(year: number): { name: string; adjective: string; hex: string; digits: string } {
  switch (((year % 10) + 10) % 10) {
    case 1: case 6: return { name: "blanc", adjective: "blanche", hex: "#ffffff", digits: "1/6" };
    case 2: case 7: return { name: "jaune", adjective: "jaune", hex: "#facc15", digits: "2/7" };
    case 3: case 8: return { name: "rouge", adjective: "rouge", hex: "#dc2626", digits: "3/8" };
    case 4: case 9: return { name: "vert", adjective: "verte", hex: "#16a34a", digits: "4/9" };
    default: return { name: "bleu", adjective: "bleue", hex: "#2563eb", digits: "5/0" };
  }
}
/** Ponte au mieux les premières années, puis baisse progressive. */
export function queenLayingFactor(s: GameState): number {
  if (s.queenMatingUntilDay != null && s.gameDay < s.queenMatingUntilDay) return 0;
  const years = queenAgeDays(s) / 365;
  if (years < 1.5) return 1;
  if (years < 2.5) return 1 - (years - 1.5) * 0.2; // -> 0,8 à 2 ans et demi
  if (years < 3.2) return 0.8 - (years - 2.5) * 0.45; // -> ~0,49
  return 0.45;
}
/**
 * Ponte de la reine, en œufs par jour de jeu, comme en vrai :
 * - plafond d'environ 1 500 œufs/jour en pleine saison (mai-juin),
 * - déjà reprise début février sur l'essaim hiverné, puis de plus en
 *   plus fort quand la population et les nourrices grandissent,
 * - freinée par le manque de place dans les cadres bâtis, le manque de
 *   pollen/réserves, la saison et l'âge de la reine.
 * Une seule formule pour la simulation et pour l'affichage, pour que le
 * chiffre montré à l'apiculteur soit celui du modèle.
 */
/**
 * Stress frelons devant la planche d'envol (0 à 1) : pression de saison,
 * pire en période sans miellée et sur colonie faible ; les pièges et la
 * porte anti-frelon le réduisent. Effets : moins de sorties (apports en
 * baisse), ponte ralentie, gardiennes mobilisées à l'entrée.
 */
export function hornetStress(s: GameState): number {
  const doy = dayOfYear(s.gameDay);
  const pressure = effectiveHornetPressure(s);
  if (pressure < 0.03 || s.dead) return 0;
  const trapFactor = trapsActive(s) ? 0.45 : 1;
  const entranceFactor = s.entranceReduced ? 0.55 : 1;
  const strengthFactor = s.workers < 3000 ? 1.15 : s.workers > 20000 ? 0.8 : 1;
  const dearthFactor = nectarFlowOf(s, doy) < 0.35 ? 1.2 : 1;
  // L'abeille noire, plus défensive, met des gardiennes plus réactives à
  // l'entrée : paralysie un peu moindre, jamais immunité. La Buckfast,
  // très douce, laisse un peu plus le frelon s'installer devant l'entrée.
  const raceDefenseFactor = s.queenRace === "noire" ? 0.82 : 1.05;
  return Math.min(
    1,
    pressure * trapFactor * entranceFactor * strengthFactor * dearthFactor * raceDefenseFactor,
  );
}

/**
 * Âges des ouvrières adultes. Les anciennes parties n'avaient qu'un total :
 * on reconstruit une répartition plausible sans toucher à la population.
 * Une très petite colonie garde toutes ses ouvrières dedans, au chaud et
 * aux soins du couvain : aucune butineuse, donc aucun apport extérieur.
 */
export function ensureWorkerCohorts(s: GameState): WorkerCohort[] {
  if (s.dead || s.workers <= 0) {
    s.workerCohorts = [];
    return s.workerCohorts;
  }
  const raw = s.workerCohorts ?? [];
  const existing = raw.every(
    (c) => Number.isFinite(c.birthDay) && Number.isFinite(c.count) && c.count > 0.001,
  ) ? raw : raw.filter(
    (c) => Number.isFinite(c.birthDay) && Number.isFinite(c.count) && c.count > 0.001,
  );
  const existingTotal = existing.reduce((sum, c) => sum + c.count, 0);
  if (existingTotal > 0) {
    const scale = s.workers / existingTotal;
    // En place, sans réallouer ni retrier à chaque pas de simulation :
    // les cohortes restent triées par naissance (ajouts en fin).
    const kept: WorkerCohort[] = [];
    for (const c of existing) {
      c.count *= scale;
      if (c.count > 0.001) kept.push(c);
    }
    let sorted = true;
    for (let i = 1; i < kept.length; i++) {
      if ((kept[i]?.birthDay ?? 0) < (kept[i - 1]?.birthDay ?? 0)) { sorted = false; break; }
    }
    if (!sorted) kept.sort((a, b) => a.birthDay - b.birthDay);
    s.workerCohorts = kept;
    return s.workerCohorts;
  }
  if (s.workers <= 25 && (s.totalBirths ?? 0) < 25) {
    // Ancienne petite colonie sans âges connus : jeunes nourrices.
    s.workerCohorts = [{ birthDay: s.gameDay - 6, count: s.workers }];
    return s.workerCohorts;
  }
  const season = seasonOf(dayOfYear(s.gameDay));
  const profile: [number, number][] =
    season === "hiver"
      ? [[45, 0.18], [70, 0.32], [100, 0.32], [130, 0.18]]
      : season === "printemps"
        ? [[1.5, 0.1], [7, 0.34], [15, 0.27], [19.5, 0.11], [28, 0.18]]
        : season === "été"
          ? [[1.5, 0.08], [7, 0.3], [15, 0.25], [19.5, 0.1], [28, 0.27]]
          : [[1.5, 0.06], [7, 0.24], [15, 0.24], [19.5, 0.11], [32, 0.35]];
  s.workerCohorts = profile.map(([age, share]) => ({
    birthDay: s.gameDay - age,
    count: s.workers * share,
  }));
  return s.workerCohorts;
}

function addWorkerBirths(s: GameState, births: number) {
  if (births <= 0) return;
  const cohorts = ensureWorkerCohorts(s);
  const birthDay = Math.floor(s.gameDay);
  const last = cohorts[cohorts.length - 1];
  if (last && Math.abs(last.birthDay - birthDay) < 1) last.count += births;
  else cohorts.push({ birthDay, count: births });
  s.workerCohorts = cohorts;
}

/** Retire des ouvrières des cohortes, surtout les plus âgées si olderBias > 1. */
function removeWorkersFromCohorts(s: GameState, amount: number, olderBias = 1) {
  if (amount <= 0) return;
  const cohorts = ensureWorkerCohorts(s);
  let remaining = Math.min(amount, cohorts.reduce((sum, c) => sum + c.count, 0));
  for (let pass = 0; pass < 4 && remaining > 0.0001; pass++) {
    const weights = cohorts.map((c) => {
      const age = s.gameDay - c.birthDay;
      const base = age < 3 ? 0.45 : age < 12 ? 0.7 : age < 18 ? 1 : age < 21 ? 1.2 : 1.65;
      return c.count * Math.pow(base, olderBias);
    });
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    if (totalWeight <= 0) break;
    let removedThisPass = 0;
    cohorts.forEach((c, i) => {
      const wanted = remaining * ((weights[i] ?? 0) / totalWeight);
      const removed = Math.min(c.count, wanted);
      c.count -= removed;
      removedThisPass += removed;
    });
    remaining -= removedThisPass;
    if (removedThisPass <= 0.0001) break;
  }
  s.workerCohorts = cohorts.filter((c) => c.count > 0.001);
}

export interface WorkerRoles {
  cleaners: number; // nettoyeuses, environ 1 à 3 jours
  nurses: number; // nourrices et réchauffage du couvain, environ 3 à 12 jours
  buildersStores: number; // cirières + magasinières (total, pour le modèle)
  builders: number; // cirières : bâtissent les rayons de cire
  storekeepers: number; // magasinières : rangent nectar, pollen, propolis
  ventilators: number; // ventileuses, surtout 12 à 21 jours, très variables selon chaleur
  guards: number; // gardiennes en rotation, surtout 18 à 21 jours ; visibles à l'entrée : quelques dizaines
  foragers: number; // butineuses, après environ 3 semaines
  reserve: number; // en réserve / petits travaux : repos, grappe, renforts prêts à changer de métier
  activeForagers: number; // dehors maintenant, selon heure et météo
  waterForagers: number; // parmi les butineuses, celles qui rapportent de l'eau
  beardBees: number; // abeilles en barbe devant la ruche
  heatLevel: number; // 0 à 1
  beardLevel: number; // 0 à 1
  congestionLevel: number; // 0 à 1, manque de place possible
  explanation: string;
}

/**
 * Répartition des métiers : d'abord l'âge, ensuite les besoins du moment.
 * Les âges sont des repères, pas des cases rigides : si le couvain demande
 * beaucoup de soins, des abeilles un peu plus âgées reviennent nourrir ;
 * si la chaleur ou les frelons montent, ventileuses et gardiennes sont
 * renforcées. Une colonie de moins de 100 ouvrières ne fait pas sortir de
 * butineuse : tout le monde reste réchauffer et soigner le couvain.
 */
export function workerRoles(s: GameState): WorkerRoles {
  const W = s.dead ? 0 : Math.max(0, s.workers);
  const empty: WorkerRoles = {
    cleaners: 0, nurses: 0, buildersStores: 0, builders: 0, storekeepers: 0, ventilators: 0, guards: 0,
    foragers: 0, reserve: 0, activeForagers: 0, waterForagers: 0, beardBees: 0,
    heatLevel: 0, beardLevel: 0, congestionLevel: 0,
    explanation: "La colonie s'est éteinte : plus aucun métier à répartir.",
  };
  if (W <= 0) return empty;

  const doy = dayOfYear(s.gameDay);
  const season = seasonOf(doy);
  const winter = season === "hiver";
  const weather = weatherOf(s.gameDay, climateOf(s));
  const brood = broodCounts(s);
  const stress = hornetStress(s);
  const cohorts = ensureWorkerCohorts(s);
  const pools = { young: 0, nurseAge: 0, builderAge: 0, transition: 0, old: 0 };
  for (const c of cohorts) {
    const age = s.gameDay - c.birthDay;
    if (age < 3) pools.young += c.count;
    else if (age < 12) pools.nurseAge += c.count;
    else if (age < 18) pools.builderAge += c.count;
    else if (age < 21) pools.transition += c.count;
    else pools.old += c.count;
  }
  const take = (amount: number, keys: (keyof typeof pools)[]) => {
    let need = Math.max(0, amount);
    let taken = 0;
    for (const key of keys) {
      const used = Math.min(pools[key], need);
      pools[key] -= used;
      need -= used;
      taken += used;
      if (need <= 0.0001) break;
    }
    return taken;
  };

  const capacity = Math.max(1000, s.framesBuilt * 3200 + s.hausses * 6500);
  // Plaque de fond posée quand il fait chaud : aération réduite par le
  // fond grillagé, congestion et chaleur montent (conseil : la retirer).
  const plaqueChaud = equipmentOf(s).plaquePosee && !winter && weather.tempC >= 24;
  const congestionLevel = Math.max(0, Math.min(1,
    (W / capacity - 0.45) * 1.15 +
    (brood.total > 18000 ? 0.18 : 0) +
    (s.hausses === 0 && s.honeyCorpsKg > 10 ? 0.18 : 0) +
    (plaqueChaud ? 0.07 : 0),
  ));
  // Atelier intermédiaire/expert : l'ombrage baisse la chaleur reçue par
  // le toit, le point d'eau proche raccourcit les trajets des porteuses
  // d'eau : moins de ventilation et de barbe en canicule, pour de vrai
  // dans les compteurs de métiers.
  const shadeBonus = s.shadeNet && !winter && weather.tempC >= 24 ? 0.18 : 0;
  const waterBonus = s.waterPoint && !winter && weather.tempC >= 24 ? 0.1 : 0;
  const heatLevel = winter
    ? 0
    : Math.max(0, Math.min(1, (weather.tempC - 24) / 10 + congestionLevel * 0.28 + (season === "été" ? 0.08 : 0) + (plaqueChaud ? 0.14 : 0) - shadeBonus - waterBonus));
  const beardLevel = W < 5000 || weather.tempC < 25 || weather.kind === "pluie"
    ? 0
    : Math.max(0, Math.min(1, (weather.tempC - 25) / 8 * 0.72 + congestionLevel * 0.48 + heatLevel * 0.22));

  if (W < 100) {
    const cleaners = Math.min(pools.young, W * 0.25);
    return {
      ...empty,
      cleaners,
      nurses: W - cleaners,
      heatLevel,
      congestionLevel,
      explanation:
        "Petite colonie : les ouvrières restent dedans pour réchauffer et soigner le couvain. Aucune butineuse, donc aucun nectar ni pollen de l'extérieur ; seul le sirop du nourrisseur peut aider.",
    };
  }

  // Pourcentages vérifiés (recherche du 22/12/2026) : les métiers se
  // succèdent avec l'âge (nettoyeuses 1-3 j, nourrices 3-12 j,
  // cirières/magasinières/ventileuses 12-21 j, gardiennes vers 18-21 j,
  // butineuses après ~3 semaines), mais à un instant donné toutes les
  // abeilles d'un âge ne font pas le métier : gardiennes visibles à
  // l'entrée = quelques dizaines seulement, ventileuses très variables
  // selon la chaleur, butineuses environ 1/4 à 1/3 en pleine saison, et
  // une vraie part de la colonie est en réserve (repos, grappe, petits
  // travaux, renforts). Le reste n'est donc plus versé en nourrices ou
  // en magasinières : il est affiché en réserve, la somme fait 100 %.
  const cleanersTarget = Math.max(W * (winter ? 0.01 : 0.035), Math.min(W * 0.08, pools.young * 0.9));
  const cleaners = take(cleanersTarget, ["young", "nurseAge", "builderAge", "old"]);

  const nurseNeed = brood.larvae * 0.45 + brood.eggs * 0.06 + brood.capped * 0.04;
  const nursesTarget = winter
    ? Math.max(W * 0.35, Math.min(W * 0.55, nurseNeed))
    : Math.max(W * 0.16, Math.min(W * 0.32, nurseNeed));
  // En hiver, ce sont les abeilles d'hiver, âgées, qui soignent et
  // réchauffent : le vivier "old" sert alors aussi de nourrices.
  const nurses = take(nursesTarget, ["nurseAge", "builderAge", "transition", "young", "old"]);

  // Gardiennes : quelques dizaines visibles à l'entrée d'une colonie
  // établie, en rotation avec des renforts juste derrière, soit environ
  // 0,25 % des ouvrières au calme. Pillage ou frelons : jusqu'à ~2,5 %.
  const guardShare = winter
    ? 0.0005
    : Math.min(0.025, 0.0025 + stress * (s.queenRace === "noire" ? 0.022 : 0.018) +
      (effectiveHornetPressure(s) > 0.25 ? 0.004 : 0));
  const guards = W >= 500
    ? take(Math.max(winter ? 3 : 10, W * guardShare), ["transition", "old", "builderAge", "nurseAge"])
    : 0;

  // Ventileuses, surtout d'âge moyen (12-21 jours) : par temps doux,
  // quelques dizaines à quelques centaines renouvellent l'air et sèchent
  // le nectar (environ 0,2 à 1,2 %) ; en forte chaleur, à l'entrée et
  // sur les rayons, elles montent jusqu'à environ 5 % au maximum.
  const ventilatorsShare = winter
    ? 0.0003
    : weather.tempC < 20
      ? 0.002 + Math.min(0.004, s.nectarKg * 0.0015)
      : weather.tempC < 25
        ? Math.min(0.012, 0.004 + Math.min(0.004, s.nectarKg * 0.0015) + congestionLevel * 0.003)
        : Math.min(0.05, 0.008 + heatLevel * 0.032 + congestionLevel * 0.01);
  const ventilators = W >= 500
    ? take(Math.max(winter ? 2 : 8, W * ventilatorsShare), ["builderAge", "transition", "old", "nurseAge"])
    : take(W * ventilatorsShare, ["builderAge", "transition", "old", "nurseAge"]);

  const unbuilt = Math.max(0, FRAMES_PER_CORPS - s.framesBuilt) + Math.max(0, s.hausses * FRAMES_PER_HAUSSE - s.hausseFramesBuilt);
  // Cirières : seulement une partie des abeilles d'âge moyen bâtit à un
  // instant donné, environ 1,5 à 8 % selon les cadres à bâtir.
  const buildersShare = winter
    ? 0.005
    : 0.02 + Math.min(0.05, unbuilt * 0.006) + Math.min(0.02, s.nectarKg * 0.01);
  const builders = take(W * buildersShare, ["builderAge", "transition", "nurseAge", "old"]);
  // Magasinières / receveuses : environ 4 % au calme, jusqu'à ~16 % en
  // pleine miellée quand le nectar rentre fort et doit être séché.
  const storekeepersShare = winter
    ? 0.03
    : Math.min(0.18, 0.06 + (season === "printemps" || season === "été" ? 0.04 : 0) +
      Math.min(0.08, s.nectarKg * 0.03));
  const storekeepers = take(W * storekeepersShare, ["builderAge", "transition", "nurseAge", "old"]);
  const buildersStores = builders + storekeepers;

  const foragerShareCap =
    W < 500 ? 0.08 : W < 2000 ? 0.16 : W < 10000 ? 0.24 : 0.32;
  const foodNeed = (s.honeyCorpsKg + s.nectarKg < 2 || s.pollenKg < 0.25) ? 1.1 : 1;
  // Fin d'hiver : les jours doux, une petite partie des abeilles sort
  // en vol de propreté et rapporte le premier pollen (noisetier, saule).
  const lateWinterFlight = winter && doy >= 45 && weather.tempC >= 10 && weather.kind !== "pluie";
  const foragersTarget = winter
    ? (lateWinterFlight ? W * 0.05 : 0)
    : W * Math.min(0.35, foragerShareCap * foodNeed);
  // En principe après 3 semaines ; en cas de besoin alimentaire, quelques
  // abeilles de 18-21 jours peuvent avancer leur premier vol.
  const foragers = take(foragersTarget, foodNeed > 1 ? ["old", "transition"] : ["old"]);

  // Tout le reste : réserve de la colonie (repos, grappe d'hiver,
  // croque-morts, vols d'orientation, renforts prêts à changer de
  // métier). C'est réel et souvent important, surtout hors miellée.
  const reserve = Math.max(0, pools.young + pools.nurseAge + pools.builderAge + pools.transition + pools.old);

  const hour = hourOfDay(s.gameDay);
  const sun = season === "été" ? { rise: 6, set: 21.5 } : season === "automne" ? { rise: 7.5, set: 19 } : season === "hiver" ? { rise: 8.5, set: 17.5 } : { rise: 7, set: 20 };
  const canFlyNow = (!winter || lateWinterFlight) && hour >= sun.rise && hour <= sun.set && weather.tempC >= 9 &&
    weather.kind !== "pluie" && s.gameDay >= s.travelUntilDay;
  const activeForagers = canFlyNow ? foragers * (1 - 0.55 * stress) : 0;
  const waterShare = weather.tempC >= 29 ? 0.22 : weather.tempC >= 26 ? 0.13 : brood.larvae > 3000 && weather.tempC >= 23 ? 0.05 : 0;
  const waterForagers = foragers * waterShare;
  const beardBees = W * beardLevel * 0.16;

  const explanation = winter
    ? (lateWinterFlight
        ? "Fin d'hiver, jour doux : la grappe se desserre, quelques abeilles sortent en vol de propreté et rapportent le premier pollen du noisetier et du saule. Dedans, les nourrices réchauffent le couvain que la reine a relancé."
        : "En hiver, la grappe tient chaud : les abeilles d'hiver réchauffent le couvain qui repart en février et puisent dans les réserves. Les sorties attendent un jour doux.")
    : stress > 0.12
      ? "Frelons devant l'entrée : les gardiennes sont renforcées, l'entrée doit rester réduite et protégée, et les butineuses sortent moins."
      : beardLevel > 0.12
        ? "Chaleur et colonie serrée : des ventileuses battent des ailes à l'entrée, des butineuses rapportent de l'eau et une partie des abeilles fait la barbe dehors. Cela peut signaler un manque de place, mais ce n'est pas un essaimage certain."
        : heatLevel > 0.25
          ? "Il fait chaud : les ventileuses battent des ailes à l'entrée et des butineuses rapportent de l'eau pour refroidir la ruche."
          : "Les métiers suivent l'âge, puis les besoins : jeunes dedans, nourrices au couvain, cirières, magasinières et ventileuses d'âge moyen, gardiennes près de l'entrée, butineuses dehors après environ 3 semaines. Les pourcentages sont ceux du moment : gardiennes et ventileuses sont peu nombreuses au calme (quelques dizaines visibles à l'entrée) et montent fort si danger ou chaleur ; le reste des ouvrières est en réserve, prêt à changer de métier.";

  return {
    cleaners,
    nurses,
    buildersStores,
    builders,
    storekeepers,
    ventilators,
    guards,
    foragers,
    reserve,
    activeForagers,
    waterForagers,
    beardBees,
    heatLevel,
    beardLevel,
    congestionLevel,
    explanation,
  };
}

export function layingRatePerDay(s: GameState): number {
  if (s.dead || s.queenless) return 0; // sans reine, pas de ponte
  const doy = dayOfYear(s.gameDay);
  const W = s.workers;
  const brood = broodCounts(s);
  const stores = s.honeyCorpsKg + s.nectarKg;
  // Ce que les nourrices peuvent élever : ça grimpe avec leur nombre
  // réel et sature vers le plafond de saison quand la colonie est forte.
  const nurses = workerRoles(s).nurses;
  const nurseCap = 8 + (1700 * nurses) / (nurses + 1500) + 10 * Math.exp(-W / 50);
  // Place dans les cadres bâtis : un cadre Dadant compte environ 7 000 à
  // 8 000 alvéoles les deux faces (~3 750 par face), dont environ 5 000
  // utilisables pour le couvain (le reste : miel, pollen, coins vides).
  // À 1 500 œufs/jour, le couvain total (~31 500 cellules sur 21 jours)
  // tient donc dans les 10 cadres (capacité ~50 000) sans la dépasser.
  // Le frein ne mord vraiment que quand le nid à couvain est presque plein.
  // Plancher de démarrage : avec 3-4 nourrices, W*20+150 tombait sous le
  // couvain déjà operculé et la ponte passait brutalement à 0 œuf, alors que
  // la reine, la saison et les réserves allaient bien. Le vrai frein au
  // démarrage, ce sont les nourrices (nurseCap), pas un mur de capacité.
  const broodCapacity = Math.min(Math.max(W * 20 + 600, 600), s.framesBuilt * 5000);
  const spaceFactor = Math.max(0, 1 - Math.pow(brood.total / Math.max(1, broodCapacity), 3));
  const foodFactor =
    stores <= 0.02
      ? 0
      : Math.min(1, s.pollenKg / 0.05 + 0.45) * Math.min(1, stores / 0.3 + 0.2);
  // Nourrissement de stimulation au début du printemps : le sirop léger
  // dans le nourrisseur simule une miellée, la reine augmente sa ponte.
  const stimulation =
    seasonOf(doy) === "printemps" && (s.syrupKg ?? 0) > 0.1 && s.hausses === 0 ? 1.35 : 1;
  // Plafond de population d'une Dadant 10 cadres : pic fin de printemps
  // 30 000 à 50 000 abeilles, ~60 000 seulement pour une colonie
  // exceptionnelle (un cadre couvert ≈ 2 500 à 3 000 abeilles).
  // Frein doux au-delà de 45 000, ponte nulle à 60 000.
  const popFactor = W <= 45000 ? 1 : Math.max(0, 1 - Math.pow((W - 45000) / 15000, 2));
  return (
    Math.min(1500, Math.min(1500 * layingSeasonOf(s, doy), nurseCap) * stimulation) *
    foodFactor *
    spaceFactor *
    popFactor *
    queenLayingFactor(s) *
    raceLayingFactor(s) *
    (1 - 0.3 * hornetStress(s))
  );
}
/** Durée de vie de cette reine : environ 3 ans, un peu variable. */
function queenLifespanDays(s: GameState): number {
  return 365 * (2.85 + hash01((s.queenCount ?? 1) * 31 + 7) * 0.5);
}

function levelFor(workers: number): number {
  let idx = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    const lvl = LEVELS[i];
    if (lvl && workers >= lvl.threshold) idx = i;
  }
  return idx;
}

function warn(s: GameState, events: JournalEvent[], key: string, cooldownDays: number, kind: string, message: string) {
  const last = s.flags[key] ?? -10000;
  if (s.gameDay - last >= cooldownDays) {
    s.flags[key] = s.gameDay;
    events.push({ gameDay: s.gameDay, kind, message });
  }
}


// ---------- Reine, miellées, progression ----------

export const QUEEN_RACES: Record<QueenRace, {
  label: string;
  douceur: number;
  productivite: number;
  tenue: number;
  defense: number;
  essaimage: number;
  economie: number;
  desc: string;
}> = {
  noire: {
    label: "Abeille noire",
    douceur: 2,
    productivite: 3,
    tenue: 2,
    defense: 5,
    essaimage: 4,
    economie: 5,
    desc: "Abeille locale sombre, rustique et économe en hiver. Ponte prudente calée sur les ressources, bonne sur les miellées diffuses ou tardives, gardiennes réactives ; mais plus nerveuse sur les cadres et essaimage modéré à marqué selon les souches.",
  },
  buckfast: {
    label: "Buckfast",
    douceur: 5,
    productivite: 5,
    tenue: 5,
    defense: 3,
    essaimage: 2,
    economie: 2,
    desc: "Lignée sélectionnée très douce et calme sur les cadres, peu essaimeuse si on lui donne de la place. Colonies populeuses et productives surtout sur les grandes miellées ; en échange, elle consomme davantage et ses réserves sont à surveiller.",
  },
};

/**
 * Effets de race : des tendances moyennes, pas des certitudes. Il y a de
 * grands écarts selon les souches et la sélection. Aucune race ne gagne
 * partout : la Buckfast produit en général plus en bon environnement et
 * sur grande miellée ; la noire dépense moins, suit les ressources et peut
 * faire mieux en milieu difficile, diffus ou tardif.
 */
function raceLayingFactor(s: GameState): number {
  const doy = dayOfYear(s.gameDay);
  const season = seasonOf(doy);
  const stores = s.honeyCorpsKg + s.nectarKg;
  let factor: number;
  if (s.queenRace === "buckfast") {
    factor = season === "printemps" || season === "été" ? 1.06 : season === "automne" ? 0.99 : 1;
    // Développement soutenu, mais il lui faut de quoi nourrir le couvain.
    if (stores < 0.8 || s.pollenKg < 0.08) factor *= 0.9;
  } else {
    factor = season === "printemps" ? 0.97 : season === "été" ? 0.99 : season === "automne" ? 0.92 : 0.86;
    // Ponte prudente : elle ralentit tôt quand les ressources baissent,
    // ce qui protège les réserves au lieu de produire du couvain affamé.
    if (stores < 0.8 || s.pollenKg < 0.08) factor *= 0.94;
  }
  return factor;
}

function raceForageFactor(s: GameState, kind: "nectar" | "pollen"): number {
  const doy = dayOfYear(s.gameDay);
  const weather = weatherOf(s.gameDay, climateOf(s));
  const bigFlow = s.location !== "rucher";
  let diversity = 50;
  let dominant = "";
  if (!bigFlow && s.apiaryPlaced && s.apiaryX != null && s.apiaryY != null) {
    const analysis = analyzeApiarySpot(s.apiaryX, s.apiaryY, s.gameDay);
    diversity = analysis.diversity;
    dominant = analysis.dominant.join(" ").toLowerCase();
  }
  const diffuseOrLate = diversity >= 65 || doy >= 225;
  const monotoneBigFlow = bigFlow || diversity < 45 || dominant.includes("colza");
  let factor = 1;
  if (s.queenRace === "buckfast") {
    if (monotoneBigFlow) factor = kind === "nectar" ? 1.08 : 1.03;
    else if (diffuseOrLate) factor = kind === "nectar" ? 1 : 1;
    if (weather.tempC >= 9 && weather.tempC < 14) factor *= 0.96;
  } else {
    if (diffuseOrLate) factor = kind === "nectar" ? 1.03 : 1.03;
    else if (monotoneBigFlow) factor = kind === "nectar" ? 0.98 : 1;
    // Rustique : elle sort un peu plus tôt par temps frais.
    if (weather.tempC >= 9 && weather.tempC < 14) factor *= 1.08;
  }
  return factor;
}

function raceAdultFoodFactor(s: GameState, winter: boolean): number {
  if (s.queenRace === "noire") return winter ? 0.88 : 0.96;
  return winter ? 1.1 : 1.04;
}

function raceSwarmPressureFactor(s: GameState): number {
  return s.queenRace === "noire" ? 1.35 : 0.68;
}

export function raceVisitMinutes(s: GameState): number {
  // Douceur/tenue au cadre : visite plus courte avec une noire nerveuse,
  // plus tranquille avec une Buckfast calme. L'enfumage reste obligatoire.
  return s.queenRace === "buckfast" ? 12 : 8;
}

// ---------- Carte du territoire : placer son rucher ----------
// Paysage bocager fictif de Mayenne, 6 km × 4,5 km (100 unités = 1 km).
// Les abeilles butinent surtout dans 1,5 km quand les ressources proches
// suffisent, et jusqu'à 3 km si besoin — mais plus le vol est long, plus
// il coûte d'énergie, donc l'apport net baisse : pondération par distance.
export type ParcelKind =
  | "colza" | "prairie" | "haies" | "bois-chataignier" | "bois-acacia"
  | "lande" | "riviere" | "mare" | "village" | "culture" | "route";
export interface MapParcel {
  id: string;
  kind: ParcelKind;
  label: string;
  points: [number, number][];
  labelX: number;
  labelY: number;
  // Ressources nectar + pollen par saison (printemps, été, automne), 0..10
  yields: [number, number, number];
}
export const MAP_W = 600;
export const MAP_H = 450;
export const MAP_PARCELS: MapParcel[] = [
  { id: "bois-chataignier", kind: "bois-chataignier", label: "Bois de châtaigniers",
    points: [[0, 0], [195, 0], [175, 118], [92, 162], [0, 142]], labelX: 82, labelY: 72, yields: [5, 9, 4] },
  { id: "haies-nord", kind: "haies", label: "Haies & fruitiers",
    points: [[195, 0], [362, 0], [352, 82], [205, 92], [175, 118]], labelX: 278, labelY: 42, yields: [8, 5, 6] },
  { id: "colza", kind: "colza", label: "Champ de colza",
    points: [[362, 0], [600, 0], [600, 148], [472, 172], [352, 82]], labelX: 492, labelY: 72, yields: [10, 1, 0] },
  { id: "prairie-ouest", kind: "prairie", label: "Prairie fleurie & pissenlit",
    points: [[0, 142], [92, 162], [175, 118], [205, 92], [212, 232], [122, 282], [0, 262]], labelX: 92, labelY: 212, yields: [7, 7, 4] },
  { id: "bocage", kind: "haies", label: "Bocage, haies & pissenlit",
    points: [[205, 92], [352, 82], [382, 202], [302, 262], [212, 232]], labelX: 292, labelY: 168, yields: [8, 6, 6] },
  { id: "bois-acacia", kind: "bois-acacia", label: "Bois d'acacias & tilleuls",
    points: [[382, 202], [472, 172], [600, 148], [600, 262], [502, 282], [432, 232]], labelX: 512, labelY: 212, yields: [6, 9, 3] },
  { id: "village", kind: "village", label: "Village & jardins",
    points: [[302, 262], [382, 202], [432, 232], [502, 282], [482, 342], [398, 362]], labelX: 402, labelY: 292, yields: [4, 4, 3] },
  { id: "lande", kind: "lande", label: "Lande & bruyère",
    points: [[0, 262], [122, 282], [152, 450], [0, 450]], labelX: 66, labelY: 362, yields: [2, 5, 8] },
  { id: "prairie-sud", kind: "prairie", label: "Prairie & trèfle",
    points: [[122, 282], [302, 262], [398, 362], [332, 450], [152, 450]], labelX: 262, labelY: 372, yields: [6, 8, 4] },
  { id: "culture", kind: "culture", label: "Maïs & ray-grass (peu mellifère)",
    points: [[502, 282], [600, 262], [600, 450], [332, 450], [398, 362], [482, 342]], labelX: 512, labelY: 382, yields: [1, 2, 1] },
  { id: "riviere", kind: "riviere", label: "Rivière & saules",
    points: [[0, 298], [122, 284], [232, 300], [342, 286], [472, 312], [600, 296], [600, 316], [472, 332], [342, 306], [232, 320], [122, 304], [0, 318]], labelX: 182, labelY: 292, yields: [7, 4, 3] },
  { id: "mare", kind: "mare", label: "Mare & saules",
    points: [[238, 338], [278, 332], [292, 356], [262, 374], [232, 362]], labelX: 262, labelY: 354, yields: [6, 4, 3] },
  { id: "route", kind: "route", label: "Route",
    points: [[354, 0], [367, 0], [386, 450], [373, 450]], labelX: 376, labelY: 120, yields: [0, 0, 0] },
];

function parcelAreaKm2(p: MapParcel): number {
  let a = 0;
  for (let i = 0; i < p.points.length; i++) {
    const [x1, y1] = p.points[i] ?? [0, 0];
    const [x2, y2] = p.points[(i + 1) % p.points.length] ?? [0, 0];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2 / 10000; // 100 unités = 1 km
}
function parcelCenter(p: MapParcel): [number, number] {
  const n = p.points.length;
  return [
    p.points.reduce((t, pt) => t + pt[0], 0) / n,
    p.points.reduce((t, pt) => t + pt[1], 0) / n,
  ];
}
export function pointInParcel(x: number, y: number, p: MapParcel): boolean {
  let inside = false;
  for (let i = 0, j = p.points.length - 1; i < p.points.length; j = i++) {
    const [xi, yi] = p.points[i] ?? [0, 0];
    const [xj, yj] = p.points[j] ?? [0, 0];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Parcelle sous le doigt (la plus petite d'abord : mare, route, rivière). */
export function parcelAt(x: number, y: number): MapParcel | null {
  const hits = MAP_PARCELS.filter((p) => pointInParcel(x, y, p));
  hits.sort((a, b) => parcelAreaKm2(a) - parcelAreaKm2(b));
  return hits[0] ?? null;
}

export interface ApiaryAnalysis {
  spring: number; summer: number; autumn: number; // scores 0..100
  springLabel: string; summerLabel: string; autumnLabel: string;
  diversity: number; diversityLabel: string;
  waterKm: number; waterNear: boolean;
  dearthRisk: string; // faible / moyen / élevé
  dominant: string[]; // ressources principales autour
  parcelLabel: string; // parcelle touchée
  forbidden: string | null; // pourquoi on ne peut pas placer ici
  factorPercent: number; // effet actuel sur les apports, en % (+12, -8…)
  hornetNestDistanceKm: number;
  hornetNestRisk: string;
  raceFit: {
    noire: { score: number; label: string; reasons: string[] };
    buckfast: { score: number; label: string; reasons: string[] };
  };
}
const scoreLabel = (v: number) => (v >= 60 ? "fort" : v >= 38 ? "moyen" : "faible");

export function analyzeApiarySpot(x: number, y: number, gameDay: number, nest?: { x: number; y: number; present: boolean }): ApiaryAnalysis {
  const seasonScores = [0, 0, 0];
  const kindWeight = new Map<string, number>();
  let waterKm = 99;
  for (const p of MAP_PARCELS) {
    const [cx, cy] = parcelCenter(p);
    const area = parcelAreaKm2(p);
    // Distance au bord de la parcelle, pas seulement à son centre.
    const dCenter = Math.hypot(x - cx, y - cy) / 100;
    const d = Math.max(0, dCenter - Math.sqrt(area / Math.PI) * 0.7);
    if (p.kind === "riviere" || p.kind === "mare") waterKm = Math.min(waterKm, d);
    if (p.kind === "route") continue;
    // Énergie du vol : pleine valeur près du rucher, faible à 3 km.
    const w = area * Math.exp(-d / 1.1);
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      seasonScores[sIdx] = (seasonScores[sIdx] ?? 0) + w * (p.yields[sIdx] ?? 0);
    }
    kindWeight.set(p.label, (kindWeight.get(p.label) ?? 0) + w * ((p.yields[0] + p.yields[1] + p.yields[2]) / 3));
  }
  // Normalisation calibrée par simulations : un très bon emplacement
  // approche 85, une zone pauvre tombe vers 25. Aucun emplacement parfait
  // partout : le colza s'effondre après le printemps, la lande monte tard.
  const norm = (raw: number) => Math.max(3, Math.min(97, Math.round((raw / 75) * 100)));
  const spring = norm(seasonScores[0] ?? 0);
  const summer = norm(seasonScores[1] ?? 0);
  const autumn = norm(seasonScores[2] ?? 0);
  const totalKind = [...kindWeight.values()].reduce((t, v) => t + v, 0) || 1;
  const maxShare = Math.max(...[...kindWeight.values()].map((v) => v / totalKind));
  const diversity = Math.max(5, Math.min(100, Math.round((1 - maxShare) * 115)));
  const dominant = [...kindWeight.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([label]) => label);
  const here = parcelAt(x, y);
  const forbidden =
    here == null
      ? "Hors de la carte."
      : here.kind === "village"
        ? "Pas au milieu du village : voisins, allées et venues, et les abeilles iraient boire dans les piscines. Choisis une lisière, une prairie ou un bord de bois."
        : here.kind === "route"
          ? "Pas sur la route : les butineuses se feraient écraser et la visite serait dangereuse."
          : here.kind === "riviere" || here.kind === "mare"
            ? "Pas dans l'eau : pose le rucher sur la berge, au sec, les saules resteront à portée d'ailes."
            : null;
  const minSeason = Math.min(spring, summer, autumn);
  const nestKm = hornetNestDistanceKm(x, y, nest?.x, nest?.y);
  const dominantText = dominant.join(" ").toLowerCase();
  const bigFlow = dominantText.includes("colza") || diversity < 45 || Math.max(spring, summer) >= 78;
  const diffuse = diversity >= 65 || dominantText.includes("bocage") || dominantText.includes("haies");
  const late = autumn >= 48 || dominantText.includes("bruyère") || dominantText.includes("lande");
  const hornetNear = Math.max(0, 2.2 - nestKm);
  const fitLabel = (score: number) =>
    score >= 75 ? "très adaptée ici" : score >= 62 ? "adaptée ici" : score >= 48 ? "possible ici" : "plus difficile ici";
  const noireScore = Math.max(5, Math.min(97, Math.round(
    (spring + summer + autumn) / 3
    + (diversity - 50) * 0.18
    + (autumn - 45) * 0.1
    + hornetNear * 5
    - (bigFlow && !diffuse ? 5 : 0),
  )));
  const buckfastScore = Math.max(5, Math.min(97, Math.round(
    (spring + summer + autumn) / 3
    + (Math.max(spring, summer) - 55) * 0.16
    + (bigFlow ? 6 : 0)
    - hornetNear * 4
    - Math.max(0, 42 - autumn) * 0.18,
  )));
  const raceFit = {
    noire: {
      score: noireScore,
      label: fitLabel(noireScore),
      reasons: [
        diffuse ? "miellées diffuses et pollen varié : son terrain" : "ressources moins diffuses : elle y sera plus régulière que spectaculaire",
        late ? "ressources tardives utiles à sa ponte prudente" : "automne à surveiller, mais elle dépense peu",
        nestKm <= 2.2 ? `nid de frelons à ${nestKm.toFixed(1).replace(".", ",")} km : gardiennes plus réactives` : "nid de frelons loin : défense moins décisive",
        "plus nerveuse : voisinage et visites à gérer en douceur",
      ],
    },
    buckfast: {
      score: buckfastScore,
      label: fitLabel(buckfastScore),
      reasons: [
        bigFlow ? "grande miellée ou ressource concentrée : elle peut y produire fort" : "pas de très grande miellée dominante : production plus ordinaire",
        `printemps ${spring}/100, été ${summer}/100 : développement soutenu si les réserves suivent`,
        nestKm <= 2.2 ? `nid de frelons à ${nestKm.toFixed(1).replace(".", ",")} km : piège, porte et signalement importants` : "nid de frelons loin : moins de pression à l'entrée",
        "très douce : agréable près d'un voisinage ou pour débuter les visites",
      ],
    },
  };
  return {
    spring, summer, autumn,
    springLabel: scoreLabel(spring), summerLabel: scoreLabel(summer), autumnLabel: scoreLabel(autumn),
    diversity,
    diversityLabel: diversity >= 65 ? "riche et variée" : diversity >= 45 ? "correcte" : "pauvre, trop d'une seule ressource",
    waterKm: Math.round(waterKm * 10) / 10,
    waterNear: waterKm <= 0.8,
    dearthRisk: minSeason < 28 ? "élevé" : minSeason < 42 ? "moyen" : "faible",
    dominant,
    parcelLabel: here?.label ?? "Hors carte",
    forbidden,
    factorPercent: Math.round((mapFactorForScores(spring, summer, autumn, gameDay) - 1) * 100),
    hornetNestDistanceKm: Math.round(nestKm * 10) / 10,
    hornetNestRisk: hornetNestRiskLabel(nestKm),
    raceFit,
  };
}
/** Effet de l'emplacement sur les apports : modéré, jamais mortel à lui seul. */
function mapFactorForScores(spring: number, summer: number, autumn: number, gameDay: number): number {
  const doy = dayOfYear(gameDay);
  let score: number;
  if (doy < 59 || doy >= 334) score = 50; // hiver : pas de butinage, neutre
  else if (doy < 151) score = spring;
  else if (doy < 243) score = summer;
  else score = autumn;
  return 0.82 + score * 0.0036; // score 50 → ×1,00 ; 85 → ×1,13 ; 25 → ×0,91
}
export function apiaryMapFactors(s: GameState): { nectar: number; pollen: number } {
  if (!s.apiaryPlaced || s.apiaryX == null || s.apiaryY == null || s.location !== "rucher") {
    return { nectar: 1, pollen: 1 }; // pas encore placé, ou en transhumance : neutre
  }
  const a = analyzeApiarySpot(s.apiaryX, s.apiaryY, s.gameDay);
  return {
    nectar: mapFactorForScores(a.spring, a.summer, a.autumn, s.gameDay),
    pollen: 0.92 + a.diversity * 0.0016, // diversité 50 → ×1,00
  };
}

/** Placer (gratuit la 1re fois) ou déménager (25 €, 1 jour de trajet) le rucher. */
export function placeApiary(
  s: GameState, x: number, y: number, name: string,
): { ok: boolean; message: string } {
  if (x < 8 || x > MAP_W - 8 || y < 8 || y > MAP_H - 8) {
    return { ok: false, message: "Touche un endroit sur la carte, pas le bord extrême." };
  }
  const nest = { x: s.hornetNestX ?? 170, y: s.hornetNestY ?? 105, present: s.hornetNestPresent !== false };
  const analysis = analyzeApiarySpot(x, y, s.gameDay, nest);
  const before = s.apiaryPlaced && s.apiaryX != null && s.apiaryY != null
    ? analyzeApiarySpot(s.apiaryX, s.apiaryY, s.gameDay, nest) : null;
  if (analysis.forbidden) return { ok: false, message: analysis.forbidden };
  const already = s.apiaryPlaced && s.apiaryX != null && s.apiaryY != null;
  const movedKm = already ? Math.hypot(x - (s.apiaryX ?? 0), y - (s.apiaryY ?? 0)) / 100 : 0;
  const isMove = already && movedKm > 0.2;
  if (isMove) {
    const cost = 2500; // 25 € de carburant et de manutention, comme une transhumance
    if ((s.moneyCents ?? 0) < cost) {
      return { ok: false, message: "Déménager le rucher coûte 25 € et ton porte-monnaie ne les a pas. Vends un peu de miel d'abord, ou reste ici." };
    }
    s.moneyCents -= cost;
    s.totalSpentCents = (s.totalSpentCents ?? 0) + cost;
    s.moneyHistory.push({
      gameDay: s.gameDay, label: `Déménagement du rucher « ${name} »`,
      amountCents: -cost, balanceCents: s.moneyCents,
    });
    s.travelUntilDay = s.gameDay + 1; // 1 jour de trajet sans butinage ni récolte
    s.flags.moveArrivalPending = 1;
    s.location = "rucher";
  }
  s.apiaryPlaced = true;
  s.apiaryX = Math.round(x);
  s.apiaryY = Math.round(y);
  s.apiaryName = name;
  const summary = `Printemps ${analysis.springLabel}, été ${analysis.summerLabel}, automne ${analysis.autumnLabel} ; pollen ${analysis.diversityLabel} ; eau ${analysis.waterNear ? `à ${analysis.waterKm.toLocaleString("fr-FR")} km` : "loin"} ; risque de disette ${analysis.dearthRisk}.`;
  return {
    ok: true,
    message: isMove
      ? `Départ du déménagement du rucher « ${name} » vers « ${analysis.parcelLabel} » (−25 €) : colonie fermée et transportée, 1 jour de jeu de trajet sans aucun apport de nectar ni de pollen et sans récolte. Bilan estimé : distance au nid de frelons ${before ? before.hornetNestDistanceKm.toLocaleString("fr-FR") : "?"} km → ${analysis.hornetNestDistanceKm.toLocaleString("fr-FR")} km (${analysis.hornetNestDistanceKm > (before?.hornetNestDistanceKm ?? 0) ? "plus loin du nid : moins de frelons, sorties et apports meilleurs ensuite, petit bénéfice durable" : analysis.hornetNestDistanceKm < (before?.hornetNestDistanceKm ?? 99) ? "plus près du nid : pression frelon plus forte ensuite, à compenser par piège et porte" : "distance au nid inchangée"}) ; floraison printemps ${before?.spring ?? "?"} → ${analysis.spring}, été ${before?.summer ?? "?"} → ${analysis.summer}, automne ${before?.autumn ?? "?"} → ${analysis.autumn}. ${summary}`
      : `Rucher « ${name} » placé sur « ${analysis.parcelLabel} ». ${summary} Les abeilles butineront surtout dans 1,5 km, et jusqu'à 3 km si les fleurs proches ne suffisent pas.`,
  };
}

/** Miellée en cours : type de miel des hausses et prix indicatif au kilo. */
export function mielleeOf(s: GameState): { nom: string; typeMiel: string; prixKg: number } {
  // Miellée selon le département : le colza du Sud arrive plus tôt,
  // celui de montagne plus tard.
  const doy = effectiveDoy(climateOf(s), dayOfYear(s.gameDay));
  if (s.location === "colza") return { nom: "Transhumance sur colza", typeMiel: "Miel de colza", prixKg: 12 };
  if (s.location === "acacia") return { nom: "Transhumance sur acacia", typeMiel: "Miel d'acacia", prixKg: 18 };
  if (s.location === "chataignier") return { nom: "Transhumance sur châtaignier", typeMiel: "Miel de châtaignier", prixKg: 17 };
  if (doy >= 90 && doy < 130) return { nom: "Miellée de colza et fruitiers", typeMiel: "Miel de colza", prixKg: 12 };
  if (doy >= 130 && doy < 160) return { nom: "Miellée d'acacia", typeMiel: "Miel d'acacia", prixKg: 18 };
  if (doy >= 160 && doy < 190) return { nom: "Miellée de tilleul et ronce", typeMiel: "Miel de tilleul", prixKg: 16 };
  if (doy >= 190 && doy < 225) return { nom: "Miellée de châtaignier et tournesol", typeMiel: "Miel de châtaignier", prixKg: 17 };
  if (doy >= 45 && doy < 90) return { nom: "Premières fleurs de printemps", typeMiel: "Miel de printemps", prixKg: 13 };
  // Rucher placé près de la lande : la bruyère de fin d'été peut donner
  // son miel, sombre et gélatineux, très recherché.
  if (
    s.location === "rucher" && s.apiaryPlaced && s.apiaryX != null && s.apiaryY != null &&
    doy >= 225 && doy < 295
  ) {
    const a = analyzeApiarySpot(s.apiaryX, s.apiaryY, s.gameDay);
    if (a.dominant.some((d) => d.includes("bruyère")) && a.autumn >= 45) {
      return { nom: "Miellée de bruyère (lande proche)", typeMiel: "Miel de bruyère", prixKg: 18 };
    }
  }
  return { nom: "Hors miellée", typeMiel: "Miel toutes fleurs", prixKg: 14 };
}
// Maximum 24 ruches par rucher, soit 6 palettes de 4 ruches : au-delà,
// la zone mellifère ne nourrit plus assez toutes les abeilles (repère
// courant ~20 ruches en rucher sédentaire). Pour grandir davantage : un
// deuxième rucher, sur une autre zone, à 2-3 km. Structure
// multi-ruchers prête : chaque rucher aura sa carte, son nom, ses scores
// et ses 24 ruches maximum.
export const HIVES_PER_PALLET = 4;
export const PALLETS_PER_APIARY = 6;
export const MAX_HIVES_PER_APIARY = HIVES_PER_PALLET * PALLETS_PER_APIARY;
export function hivesInApiary(s: GameState): number {
  return 1 + (s.spareHives ?? 0) + s.essaims.filter((e) => e.housing === "ruche").length;
}
/** Concurrence : les ressources de la zone se partagent entre ruches.
 * Plus on approche de 24, plus les apports par ruche baissent, surtout
 * en zone faible et en automne (score saisonnier bas). */
export function apiaryCompetitionFactor(s: GameState): number {
  const hives = hivesInApiary(s);
  if (hives <= 1) return 1;
  let score = 50;
  if (s.apiaryPlaced && s.apiaryX != null && s.apiaryY != null) {
    const a = analyzeApiarySpot(s.apiaryX, s.apiaryY, s.gameDay);
    const season = seasonOf(dayOfYear(s.gameDay));
    score = season === "printemps" ? a.spring : season === "été" ? a.summer : a.autumn;
  }
  const k = score >= 70 ? 0.012 : score >= 45 ? 0.018 : 0.026;
  return Math.max(0.35, 1 - (hives - 1) * k);
}
function locationFlowFactor(s: GameState): number {
  const doy = effectiveDoy(climateOf(s), dayOfYear(s.gameDay));
  const flowers = 1 + s.flowerPatches * (doy >= 60 && doy < 260 ? 0.05 : 0.02);
  let loc = 1;
  if (s.location === "colza") loc = doy >= 88 && doy < 132 ? 1.5 : 0.85;
  else if (s.location === "acacia") loc = doy >= 125 && doy < 165 ? 1.6 : 0.85;
  else if (s.location === "chataignier") loc = doy >= 170 && doy < 225 ? 1.5 : 0.85;
  // Au rucher, l'emplacement choisi sur la carte compte (ressources
  // saisonnières pondérées par la distance) ; en transhumance, c'est
  // l'emplacement de miellée qui compte, la carte redevient neutre.
  return flowers * loc * apiaryMapFactors(s).nectar * apiaryCompetitionFactor(s) * raceForageFactor(s, "nectar");
}
function locationPollenFactor(s: GameState): number {
  const doy = effectiveDoy(climateOf(s), dayOfYear(s.gameDay));
  const flowers = 1 + s.flowerPatches * (doy >= 60 && doy < 260 ? 0.05 : 0.02);
  let loc = 1;
  if (s.location === "colza") loc = doy >= 88 && doy < 132 ? 1.5 : 0.85;
  else if (s.location === "acacia") loc = doy >= 125 && doy < 165 ? 1.6 : 0.85;
  else if (s.location === "chataignier") loc = doy >= 170 && doy < 225 ? 1.5 : 0.85;
  return flowers * loc * apiaryMapFactors(s).pollen * apiaryCompetitionFactor(s) * raceForageFactor(s, "pollen");
}

export interface QuestDef {
  id: string; label: string; points: number;
  check: (s: GameState) => boolean;
  progress: (s: GameState) => string;
}
const num = (n: number) => Math.round(n).toLocaleString("fr-FR");
export const QUESTS: QuestDef[] = [
  { id: "placer-rucher", label: "Placer son rucher sur la carte du territoire", points: 10,
    check: (s) => s.apiaryPlaced === true, progress: () => "Bloc « Carte de mon rucher » : touche un emplacement, lis le résumé des saisons, puis place ton rucher" },
  { id: "premiere-ponte", label: "Premiers œufs dans les alvéoles", points: 5,
    check: (s) => (broodCounts(s).eggs >= 1 && (s.flags.framesObserved ?? 0) > 0) || s.totalBirths >= 1, progress: () => "Enfume, ouvre la visite et regarde les cadres du centre" },
  { id: "premieres-naissances", label: "Premiers imagos adultes (21 jours après la ponte)", points: 10,
    check: (s) => s.totalBirths >= 1, progress: (s) => `${num(s.totalBirths)} imago(s) émergé(s)` },
  { id: "colonie-100", label: "Atteindre 15 000 abeilles", points: 15,
    check: (s) => s.workers >= 15000, progress: (s) => `${num(s.workers)} / 15 000 abeilles` },
  { id: "colonie-2000", label: "Atteindre 25 000 abeilles", points: 25,
    check: (s) => s.workers >= 25000, progress: (s) => `${num(s.workers)} / 25 000 abeilles` },
  { id: "premiere-hausse", label: "Poser la première hausse avant l'été", points: 20,
    check: (s) => s.hausses >= 1 || s.harvestedTotalKg > 0, progress: () => "Quand environ 8 cadres sont occupés, avant le colza si la colonie suit ; au plus tard en été" },
  { id: "colonie-10000", label: "Atteindre 40 000 abeilles", points: 40,
    check: (s) => s.workers >= 40000, progress: (s) => `${num(s.workers)} / 40 000 abeilles` },
  { id: "premiere-recolte", label: "Première récolte de miel operculé des hausses", points: 30,
    check: (s) => s.harvestedTotalKg > 0, progress: (s) => `${s.harvestedTotalKg.toFixed(1)} kg récolté(s) · surplus operculé des hausses, jamais le corps` },
  { id: "traiter-varroa", label: "Traiter le varroa au bon moment", points: 20,
    check: (s) => s.lastTreatDay > startGameDayOf(s) - 1, progress: () => "Après la récolte, sans hausses" },
  { id: "planter-fleurs", label: "Planter des fleurs mellifères au rucher", points: 10,
    check: (s) => s.flowerPatches >= 1, progress: (s) => `${s.flowerPatches} massif(s) planté(s)` },
  { id: "division", label: "Diviser une colonie forte (essaim artificiel)", points: 35,
    check: (s) => s.divisionsDone >= 1, progress: () => "Quand la colonie est forte au printemps" },
  { id: "transhumance", label: "Partir en transhumance sur une miellée", points: 25,
    check: (s) => (s.flags.transhumanceDone ?? 0) > 0, progress: () => "Colonie forte, au printemps ou en été" },
  { id: "commande", label: "Livrer une première commande de client", points: 20,
    check: (s) => s.ordersDelivered >= 1, progress: () => "Quand il y a du stock à vendre" },
  { id: "passer-hiver", label: "Passer un hiver en grappe", points: 40,
    check: (s) => s.wintersCrossed >= 1, progress: (s) => `${s.wintersCrossed} hiver(s) traversé(s)` },
  { id: "premiere-vente", label: "Première vente (marché ou commande payée)", points: 15,
    check: (s) => s.totalEarnedCents > 0, progress: () => "Vendre du miel, des bougies, du pollen…" },
  { id: "rucher-grandit", label: "Acheter une ruchette ou une deuxième ruche", points: 20,
    check: (s) => s.spareRuchettes + s.spareHives > 0 || s.essaims.some((e) => e.housing === "ruchette" || e.housing === "ruche"),
    progress: () => "Quand le porte-monnaie le permet" },
];

export const DISCOVERIES: { id: string; label: string; check: (s: GameState) => boolean }[] = [
  { id: "oeuf", label: "L’œuf, debout au fond de l’alvéole (3 jours, couvain ouvert)", check: (s) => broodCounts(s).eggs >= 1 && (s.flags.framesObserved ?? 0) > 0 },
  { id: "larve", label: "La larve en cellule ouverte, nourrie par les nourrices", check: (s) => broodCounts(s).larvae >= 1 },
  { id: "opercule", label: "Prénymphe puis nymphe sous l’opercule (couvain operculé)", check: (s) => broodCounts(s).capped >= 1 },
  { id: "naissance", label: "Le premier imago : l’abeille adulte sort de l’alvéole", check: (s) => s.totalBirths >= 1 },
  { id: "faux-bourdons", label: "Les faux-bourdons du printemps", check: (s) => s.drones > 10 },
  { id: "cellule-royale", label: "La cellule royale, en forme de cacahuète (reine en 16 jours)", check: (s) => s.queenCellStartedDay != null || s.queenCount > 1 },
  { id: "varroa", label: "Le varroa, parasite du couvain operculé", check: (s) => s.varroaMites >= 1 },
  { id: "frelon", label: "Le frelon asiatique devant la planche d'envol", check: (s) => hornetPressureOf(s, dayOfYear(s.gameDay)) > 0.25 || s.hornetCapturedQueens >= 1 || s.hornetCapturedWorkers >= 1 },
  { id: "miellee", label: "La miellée qui remplit les hausses", check: (s) => s.honeyHausseKg > 0.5 },
  { id: "grappe", label: "La grappe hivernale qui garde la chaleur", check: (s) => seasonOf(dayOfYear(s.gameDay)) === "hiver" && !s.dead },
  { id: "essaim", label: "L'essaimage et la division", check: (s) => s.swarmPendingUntilDay != null || s.divisionsDone > 0 },
  { id: "hydromel", label: "L'hydromel qui fermente doucement", check: (s) => s.hydromelLiters > 0 },
  { id: "vitre", label: "Observer par la vitre, sans ouvrir la ruche", check: (s) => (s.flags.vitreObserve ?? 0) > 0 },
];


// ---------------------------------------------------------------------------
// Parcours pédagogique « Ma première année d'apiculteur »
// Boucle : observer → décider → comprendre la conséquence → refaire mieux
// la saison suivante. Missions liées à l'état réel, validées toutes seules
// quand l'action ou l'observation le prouve, rétroactives pour une partie
// déjà commencée. Questions sans punition : on explique, on réessaie.
// ---------------------------------------------------------------------------
export interface Mission {
  id: string;
  season: string;
  title: string;
  why: string;
  how: string;
  lessonId: string;
  points: number;
  check: (s: GameState) => boolean;
}
const readLesson = (s: GameState, id: string) => idSet(s, "lessonsRead").has(id);
export const MISSIONS: Mission[] = [
  { id: "enfumoir-visite", season: "printemps", title: "Préparer sa première visite : l'enfumoir",
    why: "On n'ouvre jamais une ruche sans enfumer : la fumée froide brouille le signal d'alarme des gardiennes et incite les abeilles à se gorger de miel, elles sont alors moins promptes à piquer.",
    how: "Achète un enfumoir (25 €) dans « Dans la ruche », puis suis les 4 étapes : allumer, 2-3 bouffées à l'entrée, attendre, soulever le toit, ouvrir doucement le couvre-cadres.",
    lessonId: "enfumoir", points: 5,
    // Achat + première visite effective après enfumage, pas l'achat seul.
    check: (s) => (s.smokerOwned ?? false) === true && (s.flags.visitsDone ?? 0) > 0 },
  { id: "observer-ponte", season: "printemps", title: "Observer la ponte au centre du nid",
    why: "Le couvain se développe au milieu, sur les cadres 5 et 6 d'abord, puis vers les bords.",
    how: "Enfume, ouvre la visite dans « Dans la ruche », puis touche un cadre du centre pour voir les œufs dans les alvéoles.",
    lessonId: "ponte-couvain", points: 5,
    // Observation effective : de vrais œufs ET une visite ouverte après enfumage.
    check: (s) => broodCounts(s).eggs >= 1 && (s.flags.framesObserved ?? 0) > 0 },
  { id: "stimuler-printemps", season: "printemps", title: "Stimuler la ponte au sirop léger",
    why: "Au début du printemps, un sirop léger simule une miellée : la reine augmente sa ponte. En petites quantités régulières, le soir, sans renverser.",
    how: "Bouton « Nourrir au sirop » : le nourrisseur se pose au-dessus du corps, on l'enlève quand on pose une hausse.",
    lessonId: "nourrir-saisons", points: 5,
    check: (s) => s.lastFeedDay > startGameDayOf(s) - 1 || s.syrupKg > 0 },
  { id: "piege-fondatrices", season: "printemps", title: "Piéger les fondatrices frelon",
    why: "Au printemps, après les gelées, chaque fondatrice capturée, c'est un nid de frelons en moins.",
    how: "Bouton « Piège à frelons » : un piège à côté de la ruche, captures comptées dans Santé de la colonie.",
    lessonId: "frelon", points: 5,
    check: (s) => trapsActive(s) || (s.flags.trapsEver ?? 0) > 0 },
  { id: "fleurs-pollen", season: "printemps", title: "Des fleurs et du pollen pour le couvain",
    why: "Le pollen nourrit les larves ; les floraisons se succèdent au fil des saisons, du premier pollen de fin d'hiver aux dernières fleurs d'automne.",
    how: "Plante un massif mellifère dans le bloc Rucher : la mission se valide quand un massif est vraiment planté.",
    lessonId: "nectar-pollen-miel", points: 5,
    // Le pollen de départ ne compte pas : il faut un massif planté par le joueur.
    check: (s) => s.flowerPatches > 0 },
  { id: "poser-hausse", season: "printemps", title: "Poser la première hausse, au plus tard en été",
    why: "On pose une hausse quand environ 8 cadres du corps sont occupés et qu'une miellée arrive : avant le colza de début avril si la colonie suit, et au plus tard en été. Si on traîne, la colonie manque de place et fait des cellules royales pour essaimer.",
    how: "Surveille la congestion et le bouton « Ajouter une hausse » en jaune : c'est le moment conseillé. La hausse donne de la place et reçoit le surplus : dès la première année, son miel operculé peut se récolter au printemps si la colonie a de quoi vivre.",
    lessonId: "poser-hausse", points: 8,
    check: (s) => s.hausses > 0 || (s.ownedHausses ?? 0) > 0 },
  { id: "surveiller-essaimage", season: "été", title: "Surveiller les cellules royales",
    why: "Des cellules royales operculées annoncent un départ d'essaim possible dans 1 à 4 jours. Visites tous les 7 à 9 jours en saison d'essaimage.",
    how: "Lis la fiche essaimage, et si les cellules arrivent : divise ou laisse partir, en connaissance de cause.",
    lessonId: "essaimage-division", points: 5,
    check: (s) => s.divisionsDone > 0 || readLesson(s, "essaimage-division") },
  { id: "recolter-opercule", season: "printemps", title: "Récolter seulement le miel operculé des hausses",
    why: "Le miel du corps appartient aux abeilles, on n'y touche jamais. Dès la première année, au printemps comme en été, on peut récolter le vrai surplus operculé des hausses, aux trois quarts au moins, si la colonie garde de quoi vivre dans le corps : le miel trop humide fermente.",
    how: "Bouton « Récolter le miel » au printemps ou en été quand il y a du miel operculé en surplus dans les hausses, dès la première année. Jamais le miel du corps.",
    lessonId: "vendre-sans-affamer", points: 8,
    check: (s) => s.harvestCount > 0 },
  { id: "traiter-varroa", season: "automne", title: "Compter et traiter le varroa après la récolte",
    why: "Plus de 3 varroas pour 100 abeilles en fin d'été, c'est le danger. Le traitement de fin d'été protège les abeilles d'hiver ; jamais avec les hausses.",
    how: "Après la récolte, hausses retirées : bouton « Traiter le varroa ». Ou lis la fiche varroa pour apprendre le comptage.",
    lessonId: "varroa", points: 8,
    check: (s) => s.lastTreatDay > startGameDayOf(s) - 1 || readLesson(s, "varroa") },
  { id: "frelon-automne", season: "automne", title: "Protéger l'entrée contre les frelons",
    why: "Fin d'été et automne, pic de pression : les abeilles stressées défendent l'entrée et sortent moins, les réserves baissent.",
    how: "Piège en place et porte anti-frelon posée : les captures et le stress sont dans l'encadré Piégeage du frelon.",
    lessonId: "frelon", points: 5,
    check: (s) => (s.entranceDoorOwned ?? s.entranceReduced) && (trapsActive(s) || (s.flags.trapsEver ?? 0) > 0) },
  { id: "reserves-hiver", season: "automne", title: "Préparer les réserves d'hiver",
    why: "Une colonie hiverne sur ses réserves de miel du corps. Si la ruche est légère, sirop épais après la récolte, candi en hiver.",
    how: "Surveille les réserves dans Santé de la colonie ; nourris si elles sont basses, sans affamer ni gaver.",
    lessonId: "nourrir-saisons", points: 5,
    check: (s) => s.honeyCorpsKg >= 8 || readLesson(s, "hiver-grappe") },
  { id: "grappe-hiver", season: "hiver", title: "Laisser la grappe tranquille en hiver",
    why: "En hiver, les abeilles se serrent en grappe pour garder la chaleur. On n'ouvre pas : on soupèse, on écoute, on attend.",
    how: "Observe la ruche sans l'ouvrir ; candi seulement si la ruche est légère.",
    lessonId: "hiver-grappe", points: 5,
    check: (s) => (seasonOf(dayOfYear(s.gameDay)) === "hiver" && !s.dead) || s.wintersCrossed > 0 || readLesson(s, "hiver-grappe") },
  { id: "bilan-annee", season: "hiver", title: "Faire le bilan de ta première année",
    why: "Observer, décider, comprendre, refaire mieux la saison suivante : c'est comme ça qu'on devient apiculteur.",
    how: "Relis ton journal et ton bilan en bas de page : récoltes, émergences d’imagos, saisons traversées.",
    lessonId: "calendrier-saisons", points: 8,
    check: (s) => colonyAgeDays(s) >= 330 || s.wintersCrossed >= 1 },
];

export interface QuizQuestion {
  id: string;
  level?: GameMode; // absent = base enfant
  question: string;
  choices: string[];
  answer: number;
  hint: string; // indice après une mauvaise réponse, sans donner la solution
  explain: string;
  season?: string;
  lessonId?: string;
}
export const QUIZ: QuizQuestion[] = [
  { id: "quiz-enfumoir", question: "Pourquoi enfume-t-on avant d'ouvrir la ruche ?",
    choices: ["Pour endormir les abeilles", "Pour brouiller le signal d'alarme et inciter les abeilles à se gorger de miel", "Pour réchauffer le couvain"],
    answer: 1,
    hint: "La fumée ne sert pas à endormir ni à réchauffer : pense au signal d'alarme des gardiennes et au miel dans leur jabot.",
    explain: "La fumée froide et blanche n'endort pas les abeilles : elle masque la phéromone d'alarme des gardiennes (odeur de banane) qui appelle les autres à défendre, et beaucoup d'abeilles se gorgent de miel, moins promptes à piquer. 2-3 petites bouffées à l'entrée, on attend 1 à 2 minutes, puis on ouvre doucement." },
  { id: "quiz-couvain", question: "Où se trouve le couvain dans un Dadant ?",
    choices: ["Sur les cadres de rive", "Au milieu, cadres 5 et 6 d'abord", "Dans les hausses"],
    answer: 1,
    hint: "La chaleur du couvain se garde mieux au centre du corps, pas sur les bords ni dans les hausses.",
    explain: "Au milieu : la colonie développe les cadres du centre vers les bords. Les cadres de rive, eux, portent surtout le miel du corps." },
  { id: "quiz-sirop", question: "Au printemps, comment stimuler la ponte sans faire de bêtise ?",
    choices: ["Beaucoup de sirop d'un coup", "Petites quantités régulières de sirop léger, le soir", "Du sirop seulement en plein hiver"],
    answer: 1,
    hint: "Le but est de simuler une petite miellée sans remplir le nid à couvain.",
    explain: "Trop de sirop d'un coup remplit le nid à couvain et laisse moins de place à la reine pour pondre : l'inverse du but. Petites quantités régulières, le soir sans renverser pour éviter le pillage, et on vérifie le flotteur anti-noyade du nourrisseur, posé au-dessus du corps et enlevé quand on pose une hausse." },
  { id: "quiz-hausse", question: "Quand pose-t-on la première hausse ?",
    choices: ["Dès le premier jour de printemps", "Quand les cadres du bas, dans le corps, sont quasiment pleins", "En plein hiver, pour isoler"],
    answer: 1,
    hint: "Regarde d'abord si les cadres du corps sont quasiment pleins et si une miellée démarre.",
    explain: "Quand les cadres du bas sont quasiment pleins et qu'une miellée démarre. Trop tôt, ça refroidit ; trop tard, la colonie à l'étroit fait des cellules royales pour essaimer." },
  { id: "quiz-recolte", question: "Quel miel peut-on récolter ?",
    choices: ["Le miel du corps", "Le surplus operculé des hausses, au printemps comme en été", "Tout le miel, toute l'année"],
    answer: 1,
    hint: "Le miel du corps appartient aux abeilles ; cherche celui qui est mûr et fermé par la cire.",
    explain: "Le miel du corps appartient aux abeilles, jamais récolté. On récolte seulement le surplus operculé des hausses, aux trois quarts au moins, dès la première année au printemps comme en été, si la colonie garde de quoi vivre. Le miel non operculé est trop humide et peut fermenter." },
  { id: "quiz-varroa", question: "Quand traite-t-on le varroa ?",
    choices: ["Avec les hausses en place", "Fin d'été après la récolte, et en hiver hors couvain", "Jamais, ça se soigne tout seul"],
    answer: 1,
    hint: "On protège les abeilles d'hiver après la récolte, puis on finit le travail quand il n'y a plus de couvain.",
    explain: "Deux temps : fin d'été juste après la récolte pour protéger les abeilles d'hiver, puis en hiver hors couvain. Jamais avec les hausses. Plus de 3 varroas pour 100 abeilles en fin d'été, c'est le danger." },
  { id: "quiz-frelon", question: "Au printemps, pourquoi piéger les fondatrices frelon ?",
    choices: ["Pour les manger", "Une fondatrice capturée, c'est un nid en moins", "Ça ne sert à rien"],
    answer: 1,
    hint: "Au printemps, chaque fondatrice cherche à fonder un nid pour toute la saison.",
    explain: "Après les gelées, au-dessus de 12 °C, les fondatrices cherchent un nid. Pièges nasses sélectifs, jamais de bouteille qui noie tout." },
  { id: "quiz-essaimage", question: "Des cellules royales operculées, ça veut dire quoi ?",
    choices: ["La colonie est malade", "Un départ d'essaim possible dans 1 à 4 jours", "Il faut récolter tout de suite"],
    answer: 1,
    hint: "Une cellule royale fermée annonce un événement proche dans la colonie, pas une récolte.",
    explain: "C'est le signal d'essaimage : visites tous les 7 à 9 jours en saison, et division si on veut garder les abeilles." },
  { id: "quiz-hiver", question: "En hiver, que fait un bon apiculteur ?",
    choices: ["Il ouvre la ruche chaque semaine", "Il laisse la grappe tranquille et soupèse la ruche", "Il pose une hausse"],
    answer: 1,
    hint: "En hiver, la grappe garde la chaleur : on vérifie sans ouvrir.",
    explain: "La grappe garde la chaleur autour de la reine. On n'ouvre pas : on soupèse pour vérifier les réserves, candi seulement si la ruche est légère." },
  { id: "quiz-race-depart", season: "printemps", lessonId: "choisir-race",
    question: "Au départ, que faut-il retenir pour choisir entre abeille noire et Buckfast ?",
    choices: ["La noire donne toujours plus de miel", "Aucune race ne gagne partout : noire économe et défensive, Buckfast douce et souvent plus productive sur les grandes miellées", "La Buckfast ne consomme presque rien en hiver"],
    answer: 1,
    hint: "Pense compromis : économie, douceur, essaimage, défense et type de miellée.",
    explain: "La noire locale est rustique, économe, régulière sur les miellées diffuses ou tardives et plus défensive, mais plus nerveuse et plus essaimeuse. La Buckfast est très douce, peu essaimeuse si elle a de la place et en général plus productive en bon environnement, mais elle consomme davantage. Les souches comptent beaucoup." },
  { id: "quiz-nid-frelon", season: "été", lessonId: "frelon",
    question: "Tu repères un gros nid de frelons asiatiques dans un arbre. Que fais-tu ?",
    choices: ["Je le détruis moi-même avec une échelle", "Je le signale à la mairie ou au référent : un professionnel le détruira", "Je secoue l'arbre pour le faire tomber"],
    answer: 1,
    hint: "La sécurité passe avant tout : signaler, ne pas s'approcher, laisser faire un professionnel.",
    explain: "Un nid de frelons asiatiques se signale à la mairie ou au référent local. La destruction est faite par un professionnel équipé. En attendant, piège sélectif et porte anti-frelon protègent la ruche." },
  { id: "quiz-oeuf-larve", season: "printemps", lessonId: "ponte-couvain",
    question: "Combien de temps un œuf d'ouvrière reste-t-il un œuf avant d'éclore en larve ?",
    choices: ["1 jour", "3 jours", "9 jours"],
    answer: 1,
    hint: "Le calendrier complet de l'ouvrière fait 21 jours : œuf, larve ouverte, puis prénymphe et nymphe sous opercule.",
    explain: "Œuf 3 jours, larve en cellule ouverte environ 6 jours, operculation vers le 9e jour, prénymphe puis nymphe environ 12 jours, imago à 21 jours. Reine environ 16 jours, faux-bourdon environ 24 jours." },
  { id: "quiz-pluie", season: "printemps", lessonId: "visite-douce",
    question: "Il pleut franchement. Que font les butineuses ?",
    choices: ["Elles sortent comme d'habitude", "Elles restent à la ruche ou rentrent se mettre à l'abri : pas d'apport pendant la pluie", "Elles récoltent deux fois plus de pollen"],
    answer: 1,
    hint: "Sous une vraie pluie, voler coûte cher et rapporte peu. Une bruine légère et chaude est différente.",
    explain: "Sous pluie franche, les butineuses ne sortent pas et celles dehors rentrent : aucun apport de nectar ni de pollen. Dedans, la colonie soigne le couvain et mature le nectar. Sous bruine très légère et chaude, quelques sorties réduites restent possibles." },
  { id: "quiz-emplacement", season: "printemps", lessonId: "emplacement-rucher",
    question: "Pour placer un rucher, quelle zone regarder en premier ?",
    choices: ["Seulement le champ juste devant la ruche", "Les ressources surtout dans 1,5 km, et jusqu'à 3 km si besoin, saison par saison", "Uniquement les fleurs à plus de 5 km"],
    answer: 1,
    hint: "Les abeilles peuvent aller loin, mais le vol coûte de l'énergie.",
    explain: "Si les ressources proches suffisent, les abeilles butinent surtout dans environ 1,5 km ; elles peuvent aller jusqu'à 3 km, mais le vol long coûte de l'énergie et réduit l'apport net. Il faut une succession de floraisons, de l'eau, un abri du vent et un accès sûr." },
  { id: "quiz-pollen", season: "printemps", lessonId: "nectar-pollen-miel",
    question: "À quoi sert surtout le pollen rapporté à la ruche ?",
    choices: ["À nourrir les larves et les jeunes abeilles", "À faire uniquement de la cire", "À remplacer le miel en hiver"],
    answer: 0,
    hint: "Le nectar donne l'énergie ; le pollen apporte les protéines du couvain.",
    explain: "Le pollen, stocké en pain d'abeille autour du couvain, nourrit les larves et les jeunes abeilles. Sans pollen varié, la ponte et l'élevage du couvain ralentissent, même s'il y a du miel." },
  { id: "quiz-pillage", season: "été", lessonId: "visite-douce",
    question: "En disette, des abeilles se battent à l'entrée et cherchent toutes les fissures. Que faut-il faire ?",
    choices: ["Ouvrir grand et nourrir en plein jour avec du sirop renversé", "Réduire l'entrée, fermer les fissures, ne pas exposer de miel et nourrir le soir sans renverser", "Mettre un cadre de miel devant la ruche"],
    answer: 1,
    hint: "C'est du pillage : il faut rendre l'entrée défendable et supprimer les odeurs de miel.",
    explain: "Le pillage arrive surtout en disette : agitation, combats à l'entrée, abeilles qui cherchent les fissures. On réduit l'entrée, on ferme les passages, on ne laisse ni miel ni sirop à l'air libre et on nourrit le soir, proprement." },
  { id: "quiz-orpheline", season: "été", lessonId: "reine-remérage",
    question: "Plus d'œufs, plus de jeunes larves, cellules de sauveté : quel premier réflexe ?",
    choices: ["Conclure tout de suite que tout est perdu", "Vérifier calmement l'absence de ponte et, si besoin, faire un cadre test avec œufs et très jeunes larves", "Récolter les hausses immédiatement"],
    answer: 1,
    hint: "Un cadre test aide à savoir si la colonie se sent orpheline.",
    explain: "Une colonie orpheline ne montre plus d'œufs ni de très jeunes larves et peut élever des cellules de sauveté. Un cadre test portant œufs et jeunes larves d'une colonie saine aide au diagnostic : si les abeilles y élèvent des cellules royales, elles se sentent sans reine. Il faut ensuite décider vite, avant les ouvrières pondeuses." },
  { id: "quiz-loque", season: "été", lessonId: "organisation-ruche",
    question: "Opercules affaissés et percés, masse brune filante : quelle conduite ?",
    choices: ["Déplacer le cadre dans une ruche forte", "Fermer, ne rien déplacer, photos, et contacter DDPP, vétérinaire ou groupement sanitaire", "Goûter le miel pour vérifier"],
    answer: 1,
    hint: "Suspicion de maladie grave du couvain : on ne conclut pas seul et on ne déplace rien.",
    explain: "Ces signes font penser à la loque américaine, maladie grave et réglementée. On ne conclut pas seul : on ferme, on ne déplace ni cadres ni miel, on prend des photos et on contacte les services compétents. Le diagnostic de certitude se fait en laboratoire." },
  { id: "quiz-reserves-automne", season: "automne", lessonId: "nourrir-saisons",
    question: "À l'automne, après la récolte, que faut-il vérifier avant l'hiver ?",
    choices: ["Seulement la couleur des hausses", "Les réserves du corps, le varroa traité à temps et la protection contre les frelons", "Qu'il reste beaucoup de faux-bourdons"],
    answer: 1,
    hint: "Les abeilles d'hiver se préparent dès la fin d'été.",
    explain: "À l'automne, on vérifie les réserves du corps, on nourrit au sirop épais si la ruche est légère, on a traité le varroa après la récolte et on protège l'entrée contre les frelons. Les faux-bourdons sont chassés : c'est normal." },
  { id: "quiz-essaim", season: "printemps", lessonId: "essaimage-division",
    question: "Un essaim est posé en grappe sur une branche basse. Quel est le bon réflexe ?",
    choices: ["Le secouer sans tenue au milieu des passants", "Tenue, enfumoir, ruchette dessous, secouer doucement et laisser les abeilles rentrer, en sécurité", "L'arroser pour le faire partir"],
    answer: 1,
    hint: "Un essaim posé est souvent doux, mais la sécurité des personnes passe d'abord.",
    explain: "On écarte les passants, on met la tenue, on place une ruchette sous la grappe, on secoue doucement la branche et on laisse les abeilles rentrer en battant le rappel. Si l'essaim est haut ou dangereux, on appelle un apiculteur expérimenté." },
  { id: "quiz-poids-hiver", season: "automne", lessonId: "poids-hivernage",
    question: "Une Dadant 10 cadres prête pour l'hiver pèse environ combien, au total ?",
    choices: ["22 kg, ça suffit", "32 à 35 kg, dont 12 à 15 kg de réserves minimum", "60 kg minimum"],
    answer: 1,
    hint: "Le matériel vide pèse déjà environ 18 kg : ajoute les abeilles et les réserves.",
    explain: "Environ 32 à 35 kg au total, dont 12 à 15 kg de réserves minimum, 15 à 20 kg en sécurité. À 22 kg, c'est à peine le matériel et les abeilles, presque sans réserves : risque de famine." },
  { id: "quiz-compter-varroa", season: "été", lessonId: "compter-varroa",
    question: "Au comptage au sucre glace en été, tu trouves 4 varroas pour 100 abeilles. Que conclure ?",
    choices: ["C'est normal, rien à faire", "Danger : préparer le traitement dès la récolte faite, jamais avec les hausses", "Il faut nourrir au sirop"],
    answer: 1,
    hint: "Seuil d'été environ 2 pour 100, danger au-delà de 3.",
    explain: "4 pour 100 en été, c'est au-dessus du seuil d'environ 2 et dans la zone de danger au-delà de 3 : les abeilles d'hiver seront parasitées. On récolte et on retire les hausses, puis on traite sans attendre." },
  { id: "quiz-fiche-visite", season: "printemps", lessonId: "fiche-visite",
    question: "À la visite, tu ne vois pas la reine mais des œufs frais bien au fond des cellules. Conclusion ?",
    choices: ["La colonie est orpheline", "La reine pondait il y a moins de 3 jours : pas besoin de la chercher à tout prix", "Il faut acheter une reine tout de suite"],
    answer: 1,
    hint: "Un œuf ne dure que 3 jours avant de devenir larve.",
    explain: "Des œufs frais prouvent une ponte récente, donc une reine présente il y a moins de 3 jours. On note « œufs vus, reine non vue » sur la fiche de visite et on referme sans déranger davantage." },
  { id: "quiz-demenager", season: "été", lessonId: "emplacement-rucher",
    question: "Tu déménages ton rucher loin du nid de frelons. Quel est le bilan ?",
    choices: ["Gratuit et instantané", "25 € et 1 jour de trajet sans apport ni récolte, puis moins de frelons et de meilleures sorties ensuite", "La colonie meurt pendant le trajet"],
    answer: 1,
    hint: "On paie le trajet une fois, le bénéfice de distance dure toute la saison.",
    explain: "Déménager coûte 25 € et 1 jour de jeu, colonie fermée sans apport ni récolte. Ensuite, plus loin du nid, la pression des frelons baisse, les sorties et les apports s'améliorent : petit bénéfice durable." },
  { id: "quiz-mode-debutant", season: "printemps", lessonId: "securite-tenue",
    question: "En mode débutant/enfants, que se passe-t-il si la colonie est en grand danger ?",
    choices: ["Elle meurt tout de suite", "Elle est sauvée avec de l'aide, pour apprendre sans perdre sa ruche", "On perd tous ses points"],
    answer: 1,
    hint: "Le mode débutant adoucit les erreurs pour apprendre tranquillement.",
    explain: "En mode débutant, les erreurs sont très adoucies : la colonie ne meurt pas, un voisin apiculteur aide à la sauver. En intermédiaire et confirmé, les conséquences sont réelles." },
  { id: "quiz-plaque-ete", lessonId: "plaque-fond-hiver",
    question: "En été chaud, que faire de la plaque de fond sous la ruche ?",
    choices: ["La laisser, elle protège de la chaleur", "La retirer pour aérer la ruche", "La mettre sur le toit"],
    answer: 1,
    hint: "La plaque coupe le courant d'air du bas.",
    explain: "Plaque posée en hiver contre le froid et pour compter les varroas ; retirée en été chaud pour aérer, sinon chaleur, congestion et ventileuses épuisées." },
  { id: "quiz-fond-nicot", lessonId: "plaque-fond-hiver",
    question: "Le fond plastique type Nicot, c'est quoi son point fort ?",
    choices: ["Il isole mieux que tout", "Léger, aéré, très facile à nettoyer, tiroir de comptage pratique", "Il remplace le toit"],
    answer: 1,
    hint: "Pense nettoyage et comptage des varroas.",
    explain: "Fond plastique type Nicot : léger, aéré, facile à nettoyer, comptage lange fiable, un peu moins isolant que le bois en plein hiver. Le reste de la ruche peut rester en bois." },
  { id: "quiz-nourrisseur", lessonId: "nourrir-saisons",
    question: "Nourrisseur bois ou plastique type Nicot : quelle différence ?",
    choices: ["Aucune", "Bois plus isolant, sirop tiède ; plastique léger, facile à laver, flotteurs anti-noyade", "Le bois est interdit"],
    answer: 1,
    hint: "L'un garde le sirop tiède, l'autre se lave facilement.",
    explain: "Nourrisseur bois : isolant, sirop tiède pris un peu mieux en saison fraîche, nettoyage plus lent. Plastique type Nicot : léger, facile à laver, flotteurs anti-noyade." },
  { id: "quiz-planche-envol", lessonId: "lire-planche-envol",
    question: "Du pollen qui rentre régulièrement par beau temps, ça veut dire quoi ?",
    choices: ["La reine est morte", "Il y a du couvain à nourrir, la reine pond probablement", "Les abeilles préparent l'hiver"],
    answer: 1,
    hint: "Le pollen nourrit les larves.",
    explain: "Pollen régulier = couvain à nourrir, reine qui pond probablement. Aucun pollen par beau temps alors que les voisines s'activent : signal d'alarme." },
  { id: "quiz-declaration", lessonId: "declaration-voisinage",
    question: "Faut-il déclarer une seule ruche au fond du jardin ?",
    choices: ["Non, une seule ce n'est rien", "Oui, déclaration annuelle obligatoire dès la première colonie, numéro NAPI à vie", "Seulement si on vend du miel"],
    answer: 1,
    hint: "Dès la première colonie, même sans vendre.",
    explain: "Déclaration annuelle gratuite en ligne entre le 1er septembre et le 31 décembre, dès la première colonie, numéro d'apiculteur NAPI à vie affiché au rucher, registre d'élevage." },
  { id: "quiz-extraction-humidite", lessonId: "extraction-miel",
    question: "Un miel prêt à extraire contient environ combien d'eau ?",
    choices: ["Moins d'environ 18 %", "Environ 30 %", "Peu importe, le maturateur sèche le miel"],
    answer: 0,
    hint: "Trop d'eau = fermentation dans le pot.",
    explain: "Miel mûr : moins d'environ 18 % d'eau, limite légale 20 %. Cadre operculé aux trois quarts, test de secouement, réfractomètre pour trancher. Le maturateur ne sèche pas le miel." },
  { id: "quiz-kit-depart", lessonId: "magasin-depart",
    question: "Avec 1 000 € de départ, le kit essaim + ruche + tenue + enfumoir + granulés + lève-cadre coûte combien dans le jeu ?",
    choices: ["407 €, il reste 593 € de réserve", "1 000 €, il ne reste rien", "100 €"],
    answer: 0,
    hint: "170 + 150 + 45 + 25 + 8 + 9.",
    explain: "Essaim hiverné sur 6 cadres 170 € + ruche Dadant 10 cadres filés 150 € + tenue 45 € + enfumoir 25 € + granulés 8 € + lève-cadre 9 € = 407 €. Il reste 593 € de réserve pour nourrir, traiter, piéger." },
  { id: "quiz-stock", lessonId: "magasin-depart",
    question: "Où voir tout ce que tu possèdes et tes achats ?",
    choices: ["Nulle part", "Dans « Mon stock — mes achats », en haut du Magasin, en tableau", "Seulement dans le Journal"],
    answer: 1,
    hint: "C'est en haut du Magasin, impossible à manquer.",
    explain: "« 📦 Mon stock — mes achats » en haut du Magasin : tableau Article, J'en ai, Posé/utilisé, Reste, Prix, plus l'historique des achats avec dates et prix." },
  { id: "quiz-porte-frelon-europeen", lessonId: "frelon",
    question: "Le frelon européen est-il sans danger pour une ruche faible ?",
    choices: ["Oui, il ne touche jamais aux abeilles", "Non : il peut entrer dans une ruche très faible et la détruire, porte et entrée réduite protègent", "Il protège la ruche"],
    answer: 1,
    hint: "Utile dans la nature, mais dangereux pour une petite colonie.",
    explain: "Le frelon européen imite l'asiatique et entre carrément dans les ruches très faibles : pertes d'abeilles, miel pillé. Porte anti-frelon, réduction d'entrée et partitions protègent." },
  { id: "quiz-granules", lessonId: "enfumoir",
    question: "Les granulés de l'enfumoir, comment ça marche dans le jeu ?",
    choices: ["Un sachet dure toujours", "1 dose par visite enfumée, sachet de 10 doses au Magasin, sans granulés pas d'enfumage", "On enfume sans combustible"],
    answer: 1,
    hint: "Sans combustible, pas de fumée, pas de visite.",
    explain: "Chaque visite enfumée consomme 1 dose de granulés. Le sachet du Magasin contient 10 doses. Sans granulés, on n'ouvre pas : on n'ouvre jamais sans enfumer." },
  { id: "quiz-eau", lessonId: "eau-abreuvoir",
    question: "Pourquoi les abeilles rapportent-elles de l'eau ?",
    choices: ["Pour laver la ruche", "Pour diluer le miel des larves et rafraîchir la ruche quand il fait chaud", "Pour noyer les frelons"],
    answer: 1,
    hint: "Eau + ventileuses = climatisation de la ruche.",
    explain: "L'eau sert à diluer le miel pour les larves et à rafraîchir le nid : les ventileuses étalent des gouttelettes et battent des ailes. Point d'eau proche et sûr, avec de quoi se poser sans se noyer." },
  { id: "quiz-maturateur", lessonId: "extraction-miel",
    question: "À quoi sert le maturateur après l'extraction ?",
    choices: ["À sécher le miel trop humide", "À laisser remonter bulles et débris pour écumer avant la mise en pots", "À chauffer le miel"],
    answer: 1,
    hint: "Il clarifie, il ne sèche pas.",
    explain: "Après extracteur et filtre, le maturateur laisse remonter bulles et débris pendant quelques jours ; on écume, puis on met en pots. Il ne corrige pas un miel trop humide." },
  { id: "quiz-grille-reine", lessonId: "chasse-abeilles-isolant",
    question: "Avec une grille à reine entre le corps et la hausse, que se passe-t-il ?",
    choices: ["La reine monte pondre dans la hausse", "La reine reste dans le corps : pas de reine ni de couvain dans la hausse", "Les ouvrières ne peuvent plus monter"],
    answer: 1,
    hint: "La reine est plus grosse que les ouvrières : elle ne passe pas les barreaux.",
    explain: "Les ouvrières passent la grille, pas la reine. Elle continue de pondre dans le corps, donc la hausse ne contient que du miel, sans couvain." },
  { id: "quiz-sans-grille", lessonId: "chasse-abeilles-isolant",
    question: "Sans grille à reine, avant de poser le chasse-abeilles la veille de la récolte, il faut…",
    choices: ["Vérifier qu'il n'y a ni reine ni couvain dans la hausse", "Secouer tous les cadres", "Fermer l'entrée de la ruche"],
    answer: 0,
    hint: "Si la reine est au-dessus, elle resterait coincée.",
    explain: "Sans grille, la reine a pu monter pondre dans la hausse. On vérifie reine et couvain avant le chasse-abeilles, sinon elle reste bloquée au-dessus." },
  { id: "quiz-chasse-veille", lessonId: "chasse-abeilles-isolant",
    question: "Quand pose-t-on le chasse-abeilles ?",
    choices: ["Juste avant d'extraire", "La veille de la récolte, 12 à 18 h avant", "Une semaine avant"],
    answer: 1,
    hint: "Il laisse descendre les abeilles sans les laisser remonter.",
    explain: "Posé la veille, le chasse-abeilles vide presque la hausse en 12 à 18 h : récolte calme, sans brossage." },
  { id: "quiz-tenue", lessonId: "securite-tenue",
    question: "Avant la première visite, quel équipement faut-il absolument ?",
    choices: ["Tenue, enfumoir avec granulés et lève-cadre", "Juste des gants", "Un extracteur"],
    answer: 0,
    hint: "Sans tenue ni fumée, la visite est dangereuse.",
    explain: "Tenue fermée, enfumoir allumé aux granulés et lève-cadre : c'est le kit de base avant d'ouvrir." },
  { id: "quiz-leve-cadre", lessonId: "visite-douce",
    question: "À quoi sert le lève-cadre ?",
    choices: ["À soulever la ruche entière", "À décoller cadres et hausses collés à la propolis, en douceur", "À nourrir les abeilles"],
    answer: 1,
    hint: "Les abeilles collent tout avec la propolis.",
    explain: "Le lève-cadre décolle sans forcer les éléments propolisés ; on évite les chocs qui énervent la colonie." },
  { id: "quiz-propolis", lessonId: "organisation-ruche",
    question: "La propolis sert aux abeilles à…",
    choices: ["Nourrir les larves", "Colmater les fissures et assainir la ruche", "Fabriquer du miel"],
    answer: 1,
    hint: "C'est leur mastic et leur désinfectant.",
    explain: "Résine récoltée sur les bourgeons, la propolis bouche les courants d'air et limite les microbes dans la ruche." },
  { id: "quiz-cire-corps-hausse", lessonId: "cire-construction",
    question: "Pourquoi la cire du corps coûte-t-elle plus cher que celle de la hausse ?",
    choices: ["Elle est colorée", "Les feuilles du corps sont plus grandes que les demi-feuilles de hausse", "Elle vient de plus loin"],
    answer: 1,
    hint: "Compare la taille des cadres.",
    explain: "Cadres de corps plus hauts : grandes feuilles. Hausse : demi-feuilles, donc moins de cire et prix plus bas." },
  { id: "quiz-cadres-centre", lessonId: "organisation-ruche",
    question: "Dans le corps, le nid à couvain se trouve surtout…",
    choices: ["Sur les cadres de rive", "Au centre, le miel plutôt sur les rives", "Dans le toit"],
    answer: 1,
    hint: "La colonie se développe du centre vers les bords.",
    explain: "Couvain au centre, réserves de miel et pollen autour et sur les cadres de rive." },
  { id: "quiz-ponte-max", lessonId: "ponte-couvain",
    question: "En pleine saison, une bonne reine peut pondre environ…",
    choices: ["100 œufs par jour", "1 500 œufs par jour", "10 000 œufs par jour"],
    answer: 1,
    hint: "Plus que son propre poids en œufs chaque jour.",
    explain: "Jusqu'à environ 1 500 œufs par jour quand la colonie est forte et les ressources abondantes." },
  { id: "quiz-duree-vie-ete", lessonId: "metiers-ouvrieres",
    question: "Combien de temps vit une ouvrière en pleine saison ?",
    choices: ["Environ 6 semaines", "Environ 1 an", "Environ 3 ans"],
    answer: 0,
    hint: "Elle s'use vite à butiner.",
    explain: "Environ 5 à 6 semaines en saison ; les abeilles d'hiver, elles, vivent plusieurs mois." },
  { id: "quiz-abeilles-hiver", lessonId: "hiver-grappe",
    question: "Les abeilles qui passent l'hiver vivent…",
    choices: ["Aussi peu que celles d'été", "Plusieurs mois, jusqu'au printemps", "Deux ans"],
    answer: 1,
    hint: "Elles sont nées en fin d'été, avec de bonnes réserves de graisse.",
    explain: "Les abeilles d'hiver vivent 4 à 6 mois : elles gardent la grappe et relancent le couvain au printemps." },
  { id: "quiz-grappe-temp", lessonId: "hiver-grappe",
    question: "Au cœur de la grappe d'hiver, la température reste autour de…",
    choices: ["0 °C", "15 °C", "35 °C près du couvain quand il redémarre"],
    answer: 2,
    hint: "Les abeilles frémissent des muscles pour chauffer.",
    explain: "La grappe se serre et frémit : environ 20-30 °C au centre, 35 °C quand le couvain repart." },
  { id: "quiz-candi", lessonId: "nourrir-saisons",
    question: "En plein hiver, si la ruche est légère, on donne plutôt…",
    choices: ["Du sirop liquide froid", "Du candi posé au-dessus des cadres", "Du miel de hausse"],
    answer: 1,
    hint: "Le liquide froid refroidit la grappe.",
    explain: "Le candi se pose sur les cadres, au contact de la grappe, sans ouvrir longtemps ni refroidir." },
  { id: "quiz-sirop-stimulation", lessonId: "nourrir-saisons",
    question: "Au printemps, le sirop léger de stimulation sert à…",
    choices: ["Remplacer le miel d'hiver", "Simuler une miellée pour relancer la ponte", "Nourrir les frelons"],
    answer: 1,
    hint: "Petites quantités régulières, le soir.",
    explain: "En petites quantités, le sirop léger fait croire à une miellée : la reine pond plus. Trop d'un coup bloque le nid à couvain." },
  { id: "quiz-pillage-soir", lessonId: "nourrir-saisons",
    question: "Pour éviter le pillage en nourrissant, on nourrit…",
    choices: ["Le matin en renversant un peu", "Le soir, proprement, sans renverser", "En plein midi devant la ruche"],
    answer: 1,
    hint: "Les pillardes rôdent le jour en disette.",
    explain: "Le soir, sans renverser de sirop, les voisines ne sont pas attirées : moins de pillage." },
  { id: "quiz-entree-hiver", lessonId: "frelon",
    question: "Réduire l'entrée en hiver aide contre…",
    choices: ["Le froid, les pillardes, les frelons et les souris", "La pluie seulement", "Le varroa"],
    answer: 0,
    hint: "Une petite porte se défend mieux.",
    explain: "Entrée réduite : moins de courant d'air, gardiennes efficaces, souris et frelons tenus dehors." },
  { id: "quiz-souris", lessonId: "hiver-grappe",
    question: "Une souris entrée dans la ruche en hiver…",
    choices: ["Aide à chauffer", "Mange miel et cire et dérange la grappe", "Ne fait rien"],
    answer: 1,
    hint: "Elle cherche chaleur et nourriture.",
    explain: "La souris grignote cadres et miel et stresse la grappe ; la réduction d'entrée la bloque." },
  { id: "quiz-cellule-royale-age", lessonId: "reine-remérage",
    question: "Une jeune reine naît environ combien de jours après la ponte de son œuf ?",
    choices: ["16 jours", "21 jours", "24 jours"],
    answer: 0,
    hint: "Plus vite qu'une ouvrière.",
    explain: "Reine : 16 jours. Ouvrière : 21. Faux-bourdon : 24." },
  { id: "quiz-vol-nuptial", lessonId: "reine-remérage",
    question: "La jeune reine se fait féconder…",
    choices: ["Dans la ruche", "En vol, par plusieurs faux-bourdons", "Par les ouvrières"],
    answer: 1,
    hint: "C'est le rôle des faux-bourdons.",
    explain: "Le vol nuptial a lieu dehors, par beau temps ; elle garde le sperme pour toute sa vie." },
  { id: "quiz-reine-vie", lessonId: "reine-remérage",
    question: "Une reine vit en général…",
    choices: ["6 semaines", "Environ 3 ans", "10 ans"],
    answer: 1,
    hint: "Bien plus longtemps qu'une ouvrière.",
    explain: "Environ 3 ans de bonne ponte, parfois plus ; on la remplace quand la ponte faiblit." },
  { id: "quiz-essaimage-signes", lessonId: "essaimage-division",
    question: "Quel signe annonce un essaimage proche ?",
    choices: ["Des cellules royales operculées et une ruche pleine à craquer", "Du pollen qui rentre", "Des ventileuses"],
    answer: 0,
    hint: "Visites tous les 7 à 10 jours au printemps pour les voir.",
    explain: "Cellules royales + congestion : l'essaim peut partir dès l'operculation, par beau temps." },
  { id: "quiz-division", lessonId: "essaimage-division",
    question: "Diviser une colonie sert surtout à…",
    choices: ["Récolter plus de miel tout de suite", "Éviter l'essaimage et augmenter le rucher", "Tuer le varroa"],
    answer: 1,
    hint: "On partage abeilles, couvain et réserves.",
    explain: "La division donne de la place, calme l'envie d'essaimer et crée une nouvelle colonie." },
  { id: "quiz-transhumance", lessonId: "transhumance",
    question: "Déplacer ses ruches vers une miellée, c'est…",
    choices: ["La transhumance", "Le pillage", "Le remérage"],
    answer: 0,
    hint: "Colza, acacia, châtaignier, bruyère…",
    explain: "On suit les floraisons en déplaçant les ruches, le soir, fermées et ventilées." },
  { id: "quiz-regle-3km", lessonId: "transhumance",
    question: "Pourquoi déplace-t-on une ruche de plus de 3 km, ou pas du tout ?",
    choices: ["Pour le carburant", "Plus près, les butineuses reviennent à l'ancien emplacement", "C'est interdit autrement"],
    answer: 1,
    hint: "Elles connaissent leur territoire.",
    explain: "En dessous d'environ 3 km, les butineuses retrouvent l'ancien endroit et s'y perdent." },
  { id: "quiz-miel-corps", lessonId: "recolter-operculé",
    question: "Le miel du corps, on le récolte ?",
    choices: ["Oui, toujours", "Non, il appartient aux abeilles", "Seulement en hiver"],
    answer: 1,
    hint: "On ne prend que le surplus des hausses.",
    explain: "Le corps contient les réserves de la colonie ; on récolte les hausses operculées." },
  { id: "quiz-opercules-trois-quarts", lessonId: "recolter-operculé",
    question: "Un cadre de hausse est prêt à récolter quand il est operculé…",
    choices: ["À moitié", "Aux trois quarts au moins", "Pas du tout"],
    answer: 1,
    hint: "L'opercule dit que le miel est mûr et sec.",
    explain: "Operculé aux trois quarts au moins : miel assez sec, moins de risque de fermentation." },
  { id: "quiz-danse", question: "Une butineuse danse en huit sur le cadre. Que raconte-t-elle ?",
    choices: ["Elle est malade", "Elle indique aux autres la direction et la distance des fleurs", "Elle cherche la reine"],
    answer: 1, hint: "C'est un langage : direction par rapport au soleil, distance par la durée de la danse.",
    explain: "La danse frétillante indique la direction des fleurs par rapport au soleil et leur distance par la durée du trajet central. Les autres butineuses suivent la danseuse, goûtent le nectar rapporté, puis partent chercher la même source.", lessonId: "metiers-ouvrieres" },
  { id: "quiz-orientation", question: "Des jeunes abeilles volent en cercles face à la ruche, sans partir loin. C'est…",
    choices: ["Un essaimage", "Un vol d'orientation : elles apprennent l'adresse de la ruche", "Une attaque de frelons"],
    answer: 1, hint: "Elles regardent la ruche, pas les fleurs : elles mémorisent les repères.",
    explain: "Les vols d'orientation ont lieu par beau temps : les jeunes abeilles sortent, font face à la ruche et mémorisent sa position et les repères autour. Ce n'est ni un essaimage ni un pillage : la planche reste calme.", lessonId: "lire-planche-envol" },
  { id: "quiz-temperature-couvain", question: "Le couvain est gardé à quelle température environ ?",
    choices: ["20 °C", "34 à 35 °C", "45 °C"],
    answer: 1, hint: "Presque la température du corps humain, bien au chaud.",
    explain: "Les ouvrières maintiennent le nid à couvain autour de 34 à 35 °C, en réchauffant avec leurs muscles ou en ventilant et en apportant de l'eau quand il fait trop chaud. C'est pour cela qu'ouvrir trop souvent ou trop longtemps refroidit le couvain.", lessonId: "ponte-couvain" },
  { id: "quiz-cirieres-ecailles", question: "D'où vient la cire des rayons ?",
    choices: ["Les abeilles la récoltent sur les fleurs", "Les cirières la fabriquent en petites écailles sous leur abdomen", "Elle vient du miel durci"],
    answer: 1, hint: "Ce sont les jeunes ouvrières d'environ 12 à 18 jours qui la produisent.",
    explain: "Les cirières, âgées d'environ 12 à 18 jours, sécrètent de petites écailles de cire sous leur abdomen, puis les malaxent pour bâtir les alvéoles. Fabriquer la cire coûte cher en miel : c'est pour cela qu'on rend les cadres bâtis aux abeilles après l'extraction.", lessonId: "cire-construction" },
  { id: "quiz-cristallisation", question: "Ton pot de miel devient dur et granuleux. Il est…",
    choices: ["Périmé, à jeter", "Cristallisé : c'est naturel, il suffit de le tiédir doucement au bain-marie", "Fermenté, dangereux"],
    answer: 1, hint: "Certains miels, comme le colza, cristallisent très vite : ce n'est pas un défaut.",
    explain: "La cristallisation est naturelle : les sucres du miel forment des cristaux, vite pour le colza, lentement pour l'acacia. Un bain-marie tiède, sans dépasser environ 40 °C, le rend liquide sans abîmer ses qualités. La fermentation, elle, fait des bulles et une odeur aigre : c'est un miel trop humide.", lessonId: "extraction-miel" },
  { id: "quiz-meteo-visite", question: "Quel temps choisir pour ouvrir une ruche ?",
    choices: ["Vent fort, les abeilles sont dehors", "Temps doux et calme, en journée, quand les butineuses volent", "Sous la pluie, elles sont toutes dedans"],
    answer: 1, hint: "Il faut les butineuses dehors et le couvain au chaud.",
    explain: "On visite par temps doux, sans vent fort ni pluie, quand les butineuses sont dehors : la ruche est plus calme et le couvain ne refroidit pas. Ouvrir sous la pluie ou par grand vent stresse la colonie et rend les abeilles défensives.", lessonId: "visite-douce" },
  { id: "quiz-flotteur", question: "À quoi sert le flotteur dans le nourrisseur ?",
    choices: ["À décorer", "À éviter que les abeilles se noient dans le sirop", "À mesurer le sirop"],
    answer: 1, hint: "Sans appui, une abeille tombée dans le sirop ne peut plus en sortir.",
    explain: "Le flotteur, ou les échelles du nourrisseur plastique, donne un appui aux abeilles pour boire sans se noyer. Un nourrisseur mal conçu peut tuer beaucoup d'abeilles : on vérifie toujours avant de verser le sirop.", lessonId: "nourrir-saisons" },
  { id: "quiz-reine-abdomen", question: "Comment reconnaître la reine sur un cadre ?",
    choices: ["Elle porte une couronne", "Abdomen long et pointu, ailes plus courtes que l'abdomen, entourée d'ouvrières", "C'est la plus grosse avec de gros yeux"],
    answer: 1, hint: "Les gros yeux, ce sont les faux-bourdons. La reine, elle, est longue.",
    explain: "La reine a un abdomen long et pointu qui dépasse ses ailes, un thorax bien développé et une démarche tranquille. Les ouvrières forment souvent une cour autour d'elle pour la nourrir et la nettoyer. Les gros yeux qui se touchent, ce sont les faux-bourdons, trapus.", lessonId: "reine-remérage" },
  { id: "quiz-hausse-cadres", question: "Une hausse Dadant contient en général combien de cadres ?",
    choices: ["9 cadres, plus courts que ceux du corps", "10 cadres identiques au corps", "5 cadres"],
    answer: 0, hint: "Le corps a 10 grands cadres ; la hausse, des cadres plus courts.",
    explain: "Le corps Dadant a 10 cadres, la hausse en a en général 9, plus courts : elle est moins lourde à soulever quand elle est pleine de miel, environ 15 à 20 kg. Les cires de hausse sont donc des demi-feuilles, moins chères que celles du corps.", lessonId: "poser-hausse" },
  { id: "quiz-essaim-inconnu", question: "Tu récupères un essaim sauvage inconnu. La bonne prudence, c'est…",
    choices: ["Le mettre tout de suite à côté des autres ruches", "L'isoler quelques semaines et surveiller sa santé avant de le rapprocher", "Le secouer dans une ruche forte"],
    answer: 1, hint: "On ne sait ni d'où il vient, ni s'il est malade.",
    explain: "Un essaim inconnu peut porter des maladies, comme la loque. On l'installe à l'écart, on le nourrit prudemment, on observe le couvain pendant quelques semaines, et on ne déplace ni cadres ni miel vers les autres colonies tant qu'il n'a pas fait ses preuves.", lessonId: "essaimage-division" },
  { id: "quiz-pain-abeille", question: "Le pollen stocké dans les cellules devient du pain d'abeille. Comment ?",
    choices: ["Les abeilles le cuisent", "Il fermente doucement avec du miel et des ferments, ce qui le conserve", "Il sèche au soleil"],
    answer: 1, hint: "C'est une conservation par fermentation, comme la choucroute.",
    explain: "Les magasinières tassent le pollen dans les cellules avec un peu de miel et de salive : une fermentation lactique le transforme en pain d'abeille, qui se conserve et nourrit les larves et les jeunes abeilles en protéines.", lessonId: "nectar-pollen-miel" },
  { id: "quiz-outils-hygiene", question: "Entre deux ruches, surtout si l'une semble malade, que faire du lève-cadre et des gants ?",
    choices: ["Rien, les abeilles nettoient tout", "Les nettoyer, voire désinfecter, pour ne pas transporter de maladies", "Les laisser dans la ruche"],
    answer: 1, hint: "Les maladies voyagent sur les outils, les gants et les cadres.",
    explain: "Les spores de la loque américaine voyagent sur les outils, les gants, les cadres et le miel. On nettoie le lève-cadre entre les colonies, on lave les gants, et on visite toujours la ruche suspecte en dernier, sans déplacer de cadres vers les autres.", lessonId: "hygiene-outils" },

  { id: "quiz-distance-butinage", season: "printemps", lessonId: "emplacement-rucher", question: "Jusqu'où une abeille va-t-elle butiner ?",
    choices: ["100 mètres maximum", "Surtout dans environ 1,5 km si les fleurs proches suffisent, jusqu'à 3 km au besoin", "10 km facilement"],
    answer: 1, hint: "Plus le vol est long, plus il coûte d'énergie : les abeilles préfèrent le proche.",
    explain: "Si les ressources proches suffisent, les abeilles butinent surtout dans environ 1,5 km. Elles peuvent aller jusqu'à 3 km, mais le vol long coûte de l'énergie et réduit l'apport net. C'est pour ça que l'emplacement du rucher se choisit en regardant les fleurs dans ce rayon." },
  { id: "quiz-temperature-grappe", season: "hiver", lessonId: "hiver-grappe", question: "En hiver, quelle chaleur la grappe garde-t-elle en son centre ?",
    choices: ["Environ 5 °C, comme dehors", "Environ 20 à 35 °C au centre, en brûlant du miel", "Plus de 60 °C"],
    answer: 1, hint: "Les abeilles frissonnent des muscles de vol pour produire la chaleur, en consommant leurs réserves.",
    explain: "La grappe se serre et les abeilles produisent de la chaleur en faisant vibrer leurs muscles de vol, sans voler. Le centre reste bien au chaud, autour de la reine, pendant que l'extérieur de la grappe est beaucoup plus frais. Ce chauffage consomme du miel : d'où les réserves d'hiver." },
  { id: "quiz-vie-ouvriere", season: "été", lessonId: "metiers-ouvrieres", question: "Combien de temps vit une ouvrière en pleine saison ?",
    choices: ["Environ 5 à 6 semaines", "Un an", "Trois jours"],
    answer: 0, hint: "Le travail d'été use vite ; les abeilles d'hiver, elles, vivent des mois.",
    explain: "En pleine saison, une ouvrière vit environ 5 à 6 semaines : elle passe par tous les métiers, puis s'use au butinage. Les abeilles nées en fin d'été vivent tout l'hiver, plusieurs mois, pour relancer la colonie au printemps." },
  { id: "quiz-ponte-max-pleine-saison", season: "printemps", lessonId: "ponte-couvain", question: "En pleine saison, une reine en forme peut pondre jusqu'à…",
    choices: ["100 œufs par jour", "Environ 1 500 œufs par jour", "10 000 œufs par jour"],
    answer: 1, hint: "Plus que son propre poids en œufs chaque jour, quand la colonie peut nourrir tout ce couvain.",
    explain: "Une reine forte pond jusqu'à environ 1 500 œufs par jour en pleine saison, si assez de nourrices peuvent s'en occuper et si le pollen rentre. Au démarrage d'une petite colonie, elle pond beaucoup moins : la ponte suit la taille de la colonie." },
  { id: "quiz-candi-sirop", season: "hiver", lessonId: "nourrir-saisons", question: "En plein hiver, ruche légère, on nourrit avec quoi ?",
    choices: ["Du sirop léger, en grande quantité", "Du candi posé au-dessus de la grappe", "Du miel d'une autre ruche inconnue"],
    answer: 1, hint: "En hiver, les abeilles ne peuvent pas traiter un sirop liquide froid ; le candi se mange lentement, au contact de la grappe.",
    explain: "En hiver, on pose du candi au-dessus de la grappe : les abeilles le lèchent lentement sans refroidir la colonie. Le sirop épais, lui, se donne à l'automne, assez tôt pour être stocké et operculé avant le froid. Le miel d'origine inconnue peut transporter des maladies." },
  { id: "quiz-grille-reine-role", season: "été", lessonId: "poser-hausse", question: "À quoi sert la grille à reine entre le corps et la hausse ?",
    choices: ["À empêcher les frelons d'entrer", "À empêcher la reine de monter pondre dans la hausse, tout en laissant passer les ouvrières", "À filtrer le miel"],
    answer: 1, hint: "Les ouvrières passent entre les barreaux ; la reine, plus grosse, reste en bas.",
    explain: "La grille à reine laisse passer les ouvrières mais pas la reine, plus grosse : elle ne peut pas monter pondre dans la hausse, donc pas de couvain dans le miel à récolter. Sans grille, il faut vérifier reine et couvain avant de poser le chasse-abeilles." },
  { id: "quiz-chasse-abeilles-delai", season: "été", lessonId: "chasse-abeilles-isolant", question: "Quand pose-t-on le chasse-abeilles avant la récolte ?",
    choices: ["Juste au moment de récolter", "La veille, environ 12 à 18 heures avant", "Une semaine avant"],
    answer: 1, hint: "Les abeilles descendent doucement de la hausse et ne peuvent pas remonter : il leur faut une nuit.",
    explain: "Le chasse-abeilles se pose la veille de la récolte, environ 12 à 18 heures avant : les abeilles descendent dans le corps et ne peuvent pas remonter dans la hausse. Le lendemain, la hausse est presque vide, récolte calme et douce." },
  { id: "quiz-declaration-napi", season: "automne", lessonId: "declaration-voisinage", question: "La déclaration des ruches, en France, c'est…",
    choices: ["Seulement pour les professionnels", "Chaque année, dès la première colonie, entre le 1er septembre et le 31 décembre", "Une seule fois dans sa vie"],
    answer: 1, hint: "Même avec une seule ruche au jardin, et le numéro obtenu se garde à vie.",
    explain: "Tout apiculteur déclare ses colonies chaque année, dès la première, entre le 1er septembre et le 31 décembre. On reçoit un numéro d'apiculteur, le NAPI, gardé à vie et affiché au rucher. Les distances avec les voisins dépendent des arrêtés locaux." },
  { id: "quiz-plaque-fond-ete", season: "été", lessonId: "plaque-fond-hiver", question: "La plaque de fond, en pleine canicule, on fait quoi ?",
    choices: ["On la laisse posée, ça isole", "On la retire pour laisser l'air circuler sous la ruche", "On la remplace par du sirop"],
    answer: 1, hint: "La plaque protège du froid en hiver ; en été chaud, la colonie a besoin d'aération.",
    explain: "La plaque de fond posée protège du froid et sert au comptage varroa sur lange. En pleine chaleur, on la retire : l'air circule sous le plancher grillagé, les ventileuses travaillent mieux et la colonie évite la surchauffe et la barbe." },
  { id: "quiz-race-hiver", season: "hiver", lessonId: "choisir-race", question: "Quelle race est en général la plus économe en hiver ?",
    choices: ["La Buckfast, toujours", "L'abeille noire locale, petite grappe et ponte prudente", "Aucune différence n'existe"],
    answer: 1, hint: "Pense à la taille de la grappe et à la prudence de la ponte à l'automne.",
    explain: "L'abeille noire locale hiverne en petite grappe, ponte prudente calée sur les ressources : elle consomme moins. La Buckfast, plus populeuse et soutenue, consomme davantage et demande des réserves surveillées. Les souches comptent beaucoup, ce sont des tendances." },
  { id: "quiz-faux-bourdon-dard", season: "printemps", lessonId: "faux-bourdons", question: "Un faux-bourdon peut-il piquer ?",
    choices: ["Oui, plus fort qu'une ouvrière", "Non : il n'a pas de dard, il ne butine pas, les ouvrières le nourrissent", "Seulement en hiver"],
    answer: 1, hint: "Ce sont les mâles : leur rôle est de féconder les jeunes reines en vol.",
    explain: "Les faux-bourdons sont les mâles : pas de dard, pas de butinage, nourris par les ouvrières, surtout présents de mars à juillet. Leur rôle : féconder les jeunes reines pendant le vol nuptial. En fin de saison, les ouvrières les chassent pour protéger les réserves." },
  { id: "quiz-deuxieme-hausse", season: "été", lessonId: "poser-hausse", question: "Quand pose-t-on la deuxième hausse ?",
    choices: ["Dès que la première est posée", "Quand la première arrive à 7 cadres pleins sur 9, en pleine miellée", "En automne, pour l'hiver"],
    answer: 1, hint: "Trop tôt, ça refroidit ; trop tard, la colonie à l'étroit peut essaimer.",
    explain: "On ajoute une hausse quand la précédente arrive à 7 cadres pleins sur 9 et que la miellée continue. Une ruche forte peut porter 3 à 4 hausses. Trop de place d'un coup refroidit la colonie ; pas assez de place pousse à l'essaimage." },

  { id: "quiz-calendrier-mars", season: "printemps", lessonId: "calendrier-saisons", question: "En plaine, au mois de mars, quel est le danger le plus fréquent pour une colonie ?",
    choices: ["La chaleur", "La faim de fin d'hiver : le couvain grandit et les réserves fondent", "Les frelons en masse"],
    answer: 1, hint: "La ponte repart avant les grandes miellées : la consommation grimpe.",
    explain: "En mars, la ponte repart, le couvain demande beaucoup de nourriture, mais les miellées ne sont pas encore là. C'est le mois de la faim : on soupèse, on surveille les réserves et on nourrit si la ruche est légère." },
  { id: "quiz-calendrier-juillet", season: "été", lessonId: "varroa", question: "Après la récolte d'été, en juillet, quel geste protège les abeilles d'hiver ?",
    choices: ["Poser une hausse de plus", "Compter puis traiter le varroa, sans hausses de récolte", "Ouvrir la ruche tous les jours"],
    answer: 1, hint: "Les abeilles qui passeront l'hiver naissent à la fin de l'été : elles doivent naître sans varroa.",
    explain: "Le traitement de fin d'été, juste après la récolte et sans hausses, protège les abeilles d'hiver qui naissent ensuite. Une colonie traitée trop tard peut s'effondrer en automne malgré de belles réserves." },
  { id: "quiz-absence-retour", season: "toute saison", lessonId: "lire-planche-envol", question: "Tu reviens après plusieurs jours sans voir ta ruche. Par quoi commencer ?",
    choices: ["Ouvrir tout de suite tous les cadres", "Observer la planche d'envol et soupeser, puis décider si une visite est utile", "Nourrir au sirop sans regarder"],
    answer: 1, hint: "L'extérieur raconte déjà beaucoup : pollen, gardiennes, agitation, poids.",
    explain: "On commence par observer l'entrée quelques minutes et soupeser la ruche : pollen qui rentre, vols réguliers, combats de pillage, poids qui baisse. Ensuite seulement, si la saison le permet, une visite enfumée ciblée." },
  { id: "quiz-souris-hiver", season: "hiver", lessonId: "hiver-grappe", question: "Pourquoi réduire l'entrée de la ruche à l'automne ?",
    choices: ["Pour empêcher les abeilles de sortir", "Contre les frelons, le pillage et les souris qui cherchent un abri chaud", "Pour garder le miel au chaud"],
    answer: 1, hint: "Une entrée étroite se défend mieux, et une souris ne doit pas pouvoir entrer.",
    explain: "Une entrée réduite aide les gardiennes contre les frelons et les pillardes, et empêche les souris de s'installer dans la ruche l'hiver, où elles mangent cire, pollen et abeilles mortes en dérangeant la grappe." },
  { id: "quiz-vent-visite", season: "printemps", lessonId: "visite-douce", question: "Le vent souffle fort et les abeilles sont nerveuses à l'entrée. La visite prévue, tu la fais ?",
    choices: ["Oui, plus vite que d'habitude", "Non : on reporte à un jour doux et calme, sauf urgence", "Oui, mais sans enfumoir"],
    answer: 1, hint: "Vent, froid et pluie rendent les abeilles défensives et refroidissent le couvain.",
    explain: "On visite par temps doux et calme, quand les butineuses volent. Par grand vent, les abeilles sont défensives, le couvain refroidit et on risque d'écraser la reine. Reporter de quelques jours est souvent le meilleur geste." },
  { id: "quiz-cadre-rive", season: "printemps", lessonId: "organisation-ruche", question: "Sur les cadres de rive, aux bords du corps, on trouve surtout quoi ?",
    choices: ["Le couvain le plus jeune", "Du miel et du pollen stockés, le couvain étant au centre", "Les cellules royales uniquement"],
    answer: 1, hint: "La chaleur du couvain se garde au centre ; les bords servent de garde-manger.",
    explain: "Le nid à couvain est au centre, là où la chaleur se garde. Autour, un anneau de pollen, puis le miel en couronne et sur les cadres de rive. C'est l'organisation normale d'une colonie Dadant." },
  { id: "quiz-reine-cour", season: "été", lessonId: "reine-remérage", question: "Autour de la reine, des ouvrières la touchent des antennes et la nourrissent. Ce groupe s'appelle…",
    choices: ["La garde royale qui la protège des frelons", "La cour de la reine : elles la nourrissent, la nettoient et diffusent ses phéromones", "Des abeilles qui veulent la remplacer"],
    answer: 1, hint: "Ces ouvrières transmettent le signal « la reine est là » à toute la colonie.",
    explain: "La cour de la reine la nourrit, la nettoie et recueille ses phéromones, puis les transmet aux autres abeilles. C'est ce signal chimique qui dit à la colonie que la reine est présente et en ponte." },
  { id: "quiz-miel-hausse-poids", season: "été", lessonId: "poser-hausse", question: "Une hausse Dadant pleine de miel pèse environ combien ?",
    choices: ["3 kg", "15 à 20 kg", "50 kg"],
    answer: 1, hint: "C'est pour ça qu'on se ménage le dos et qu'on récolte cadre par cadre si besoin.",
    explain: "Une hausse Dadant pleine pèse environ 15 à 20 kg. On plie les genoux, on garde le dos droit, et si c'est trop lourd on retire les cadres un par un dans une ruchette vide à côté." },
  // Encyclopédie, lot 1 : intermédiaire puis expert (encyclopedie.ts).
  ...QUESTIONS_INTERMEDIAIRE,
  ...QUESTIONS_INTERMEDIAIRE_LOT2,
  ...QUESTIONS_EXPERT,
  ...QUESTIONS_INTERMEDIAIRE_LOT3,
  ...QUESTIONS_CONFIRME_LOT2,
  ...QUESTIONS_CONFIRME_LOT3,
  ...QUESTIONS_CONFIRME_LOT4,
];


/** Phase de la première année : février ne valide pas les missions
 * d'automne ou d'hiver complet, le printemps suit, puis l'été. */
export function missionSeasonReached(s: GameState, season: string): boolean {
  if (colonyAgeDays(s) >= 365) return true;
  const doy = dayOfYear(s.gameDay);
  const phase = doy < 59 ? -1 : doy < 151 ? 0 : doy < 243 ? 1 : doy < 334 ? 2 : 3;
  const order: Record<string, number> = { printemps: 0, été: 1, automne: 2, hiver: 3 };
  if (season === "hiver" && phase === -1) return true; // grappe de février
  return (order[season] ?? 0) <= phase;
}
/** Récolte : dès la première année, au printemps comme en été, on peut
 * prendre le vrai surplus operculé des hausses. Jamais le miel du
 * corps. Si les réserves du corps tombent sous 2 kg, ce n'est plus un
 * surplus : on laisse le miel aux abeilles et on nourrit d'abord. */
export function harvestSurplusBlockedByReserves(s: GameState): boolean {
  return s.honeyCorpsKg + s.nectarKg < 2;
}

export function parcoursOf(s: GameState) {
  const done = new Set(s.missionsDone ?? []);
  const quizDone = new Set(s.quizDone ?? []);
  const dept = departmentView(s.departmentCode);
  const missions = MISSIONS.map((m) => ({
    id: m.id, season: m.season, title: m.title,
    // Missions adaptées au département : floraisons et timing de hausse
    // de chez le joueur, pas ceux de la Mayenne imposés à tout le monde.
    why: m.id === "fleurs-pollen"
      ? dept
        ? `Le pollen nourrit les larves ; dans ton département (${dept.name}, ${dept.climateLabel}), les floraisons se succèdent ${dept.succession}.`
        : "Le pollen nourrit les larves ; les floraisons se succèdent au fil des saisons. Choisis ton département en haut de l'Aperçu : le jeu adaptera les floraisons et le climat à chez toi."
      : m.id === "poser-hausse" && dept
        ? `On pose une hausse quand environ 8 cadres du corps sont occupés et qu'une miellée arrive : ${dept.hausseTiming}, et au plus tard en été. Si on traîne, la colonie manque de place et fait des cellules royales pour essaimer.`
        : m.why,
    how: m.how,
    lessonId: m.lessonId,
    lessonTitle: lessonById(m.lessonId)?.title ?? "",
    points: m.points, done: done.has(m.id),
  }));
  const next =
    missions.find((m) => !m.done && missionSeasonReached(s, m.season)) ?? null;
  // Encyclopédie par niveaux et déblocage progressif : on ne propose que
  // les questions du niveau ouvert par le mode (enfant = base,
  // intermédiaire = base + intermédiaire, expert = tout) ET déjà
  // débloquées au fil de l'année de la ruche, en commençant par le niveau
  // en cours. Les questions déjà réussies restent réussies quand on
  // change de mode, et les verrouillées arrivent avec la saison ou le
  // geste correspondant.
  const mode = gameModeOf(s);
  const availableQuiz = QUIZ.filter((q) => levelOpen(s, quizLevelOf(q)));
  const unlockedQuiz = availableQuiz.filter((q) => quizUnlocked(s, q));
  const remaining = unlockedQuiz.filter((q) => !quizDone.has(q.id));
  const quiz = remaining.find((q) => quizLevelOf(q) === mode) ?? remaining[0] ?? null;
  const lockedRemaining = availableQuiz.filter((q) => !quizDone.has(q.id) && !quizUnlocked(s, q));
  const nextLockedQuiz = lockedRemaining
    .map((q) => ({ q, day: unlockPlanOf("question", q.id)?.day ?? 999 }))
    .sort((a, b) => a.day - b.day)[0]?.q;
  const diplomaYearDone = colonyAgeDays(s) >= 365 || s.wintersCrossed >= 1;
  const diplomaMissionsNeeded = 8;
  const diploma = diplomaYearDone && done.size >= diplomaMissionsNeeded;
  return {
    missions,
    missionsDoneCount: done.size,
    missionsTotal: MISSIONS.length,
    nextMissionId: next?.id ?? null,
    quiz: quiz
      ? {
          id: quiz.id,
          question: quiz.question,
          choices: quiz.choices,
          points: 3,
          season: quiz.season ?? "toute saison",
          lessonId: quiz.lessonId ?? "",
          lessonTitle: lessonById(quiz.lessonId)?.title ?? "",
          number: availableQuiz.findIndex((q) => q.id === quiz.id) + 1,
          level: quizLevelOf(quiz),
          levelLabel: levelLabelOf(quizLevelOf(quiz)),
        }
      : null,
    quizDoneCount: availableQuiz.filter((q) => quizDone.has(q.id)).length,
    quizTotal: availableQuiz.length,
    quizUnlockedCount: unlockedQuiz.length,
    quizLockedCount: lockedRemaining.length,
    nextQuizUnlockHint: nextLockedQuiz
      ? unlockHintOf(s, "question", nextLockedQuiz.id, quizLevelOf(nextLockedQuiz))
      : null,
    diploma,
    diplomaYearDone,
    diplomaMissionsNeeded,
    diplomaMissionsDone: Math.min(done.size, diplomaMissionsNeeded),
    skills: missions.filter((m) => m.done).map((m) => m.title),
  };
}

/** Quêtes et découvertes : points et journal, une seule fois chacune. */
export function evaluateProgress(s: GameState, events: JournalEvent[]) {
  refreshEncyclopediaUnlocks(s, events);
  if (s.dead) return;
  for (const q of QUESTS) {
    if (!idSet(s, "questsDone").has(q.id) && q.check(s)) {
      s.questsDone.push(q.id);
      s.points += q.points;
      events.push({ gameDay: s.gameDay, kind: "quete", message: `Quête réussie : ${q.label} (+${q.points} points d'apiculteur).` });
    }
  }
  s.missionsDone ??= [];
  for (const m of MISSIONS) {
    const seasonReached = missionSeasonReached(s, m.season);
    if (seasonReached && !idSet(s, "missionsDone").has(m.id) && m.check(s)) {
      s.missionsDone.push(m.id);
      s.points += m.points;
      events.push({ gameDay: s.gameDay, kind: "parcours", message: `Mission du parcours réussie (${m.season}) : ${m.title} (+${m.points} points d'apiculteur).` });
    }
  }
  for (const d of DISCOVERIES) {
    if (!idSet(s, "discoveries").has(d.id) && d.check(s)) {
      s.discoveries.push(d.id);
      s.points += 3;
      events.push({ gameDay: s.gameDay, kind: "decouverte", message: `Découverte dans l'encyclopédie : ${d.label} (+3 points).` });
    }
  }
}

export function badgesOf(s: GameState): { label: string; desc: string; unlocked: boolean; progress: string }[] {
  const diagDone = (s.diagDone ?? []).length;
  const quizDone = (s.quizDone ?? []).length;
  const lessonsDone = (s.lessonsRead ?? []).length;
  const missionsDone = (s.missionsDone ?? []).length;
  const raw: { label: string; desc: string; unlocked: boolean; progress?: string }[] = [
    { label: "Œil de l'apiculteur", desc: "Réussir les 6 premiers diagnostics visuels", unlocked: ORIGINAL_DIAGNOSTIC_IDS.every((id) => idSet(s, "diagDone").has(id)), progress: `${ORIGINAL_DIAGNOSTIC_IDS.filter((id) => idSet(s, "diagDone").has(id)).length}/6 cas` },
    ...DIAGNOSTIC_LEVELS.map((level) => {
      const cases = DIAGNOSTICS.filter((d) => diagnosticLevelOf(d) === level.id);
      return {
        label: level.badge,
        desc: `Réussir les ${cases.length} cas ${level.label.toLowerCase()} de L'œil de l'apiculteur`,
        unlocked: cases.every((d) => idSet(s, "diagDone").has(d.id)),
        progress: `${cases.filter((d) => idSet(s, "diagDone").has(d.id)).length}/${cases.length} cas`,
      };
    }),
    { label: "Œil expert", desc: `Réussir les ${DIAGNOSTICS.length} diagnostics visuels`, unlocked: DIAGNOSTICS.every((d) => idSet(s, "diagDone").has(d.id)), progress: `${diagDone}/${DIAGNOSTICS.length} cas` },
    { label: "Premier pot", desc: "Récolter du miel operculé", unlocked: s.harvestedTotalKg > 0, progress: `${s.harvestedTotalKg.toFixed(1)} kg récolté(s)` },
    { label: "Belle colonie", desc: "Atteindre 20 000 abeilles", unlocked: s.peakWorkers >= 20000, progress: `plus grosse colonie : ${Math.round(s.peakWorkers)} abeilles` },
    { label: "Ruche de production", desc: "Atteindre 35 000 abeilles", unlocked: s.peakWorkers >= 35000, progress: `plus grosse colonie : ${Math.round(s.peakWorkers)} abeilles` },
    { label: "Chasseur de frelons", desc: "Capturer une fondatrice ou 10 ouvrières dans les pièges", unlocked: s.hornetCapturedQueens >= 1 || s.hornetCapturedWorkers >= 10, progress: `${Math.floor(s.hornetCapturedQueens)} fondatrice(s), ${Math.floor(s.hornetCapturedWorkers)} ouvrière(s) capturée(s)` },
    { label: "Jardinier du rucher", desc: "Planter 3 massifs mellifères", unlocked: s.flowerPatches >= 3, progress: `${Math.min(s.flowerPatches, 3)}/3 massifs` },
    { label: "Éleveur de reines", desc: "Réussir une division", unlocked: s.divisionsDone >= 1, progress: `${s.divisionsDone} division(s)` },
    { label: "Apiculteur confirmé", desc: "Gagner 150 points d'apiculteur", unlocked: s.points >= 150, progress: `${Math.min(s.points, 150)}/150 points` },
    { label: "Vétéran des hivers", desc: "Passer 2 hivers", unlocked: s.wintersCrossed >= 2, progress: `${Math.min(s.wintersCrossed, 2)}/2 hivers` },
    { label: "Premier billet", desc: "Gagner ses premiers euros (vente ou commande)", unlocked: s.totalEarnedCents > 0, progress: s.totalEarnedCents > 0 ? "premiers euros gagnés" : "aucune vente pour le moment" },
    { label: "Rucher qui grandit", desc: "Acheter une ruchette ou une deuxième ruche", unlocked: s.spareRuchettes + s.spareHives > 0 || s.essaims.some((e) => e.housing === "ruchette" || e.housing === "ruche") },
    { label: "Observateur patient", desc: "Réussir 10 cas de L'œil de l'apiculteur", unlocked: diagDone >= 10, progress: `${Math.min(diagDone, 10)}/10 cas` },
    { label: "Questionneur du rucher", desc: "Réussir 25 questions du parcours", unlocked: quizDone >= 25, progress: `${Math.min(quizDone, 25)}/25 questions` },
    { label: "Lecteur de l'encyclopédie", desc: "Lire 10 fiches de l'encyclopédie", unlocked: lessonsDone >= 10, progress: `${Math.min(lessonsDone, 10)}/10 fiches` },
    { label: "Première année", desc: "Terminer le diplôme : une année complète et 8 missions du parcours", unlocked: (colonyAgeDays(s) >= 365 || s.wintersCrossed >= 1) && missionsDone >= 8, progress: `${Math.min(missionsDone, 8)}/8 missions${colonyAgeDays(s) >= 365 || s.wintersCrossed >= 1 ? " · année terminée" : " · année en cours"}` },
    { label: "Gardien des saisons", desc: "Traverser les 4 saisons avec ta colonie", unlocked: (s.seasonsCrossed ?? 0) >= 4, progress: `${Math.min(s.seasonsCrossed ?? 0, 4)}/4 saisons` },
  ];
  return raw.map((b) => ({ ...b, progress: b.progress ?? (b.unlocked ? "Réussi" : "À découvrir") }));
}

/**
 * Le corps approche d'être plein : cadres du bas quasiment pleins,
 * colonie forte, couvain et réserves qui remplissent le nid.
 * C'est le moment de poser une hausse, sans traîner.
 */
export function corpsApprochePlein(s: GameState): boolean {
  const season = seasonOf(dayOfYear(s.gameDay));
  if (season !== "printemps" && season !== "été") return false;
  const brood = broodCounts(s).total;
  return (
    s.framesBuilt >= 7 &&
    s.workers >= 9000 &&
    (brood >= 10000 || s.honeyCorpsKg >= 6)
  );
}
export function corpsQuasimentPlein(s: GameState): boolean {
  const season = seasonOf(dayOfYear(s.gameDay));
  if (season !== "printemps" && season !== "été") return false;
  const brood = broodCounts(s).total;
  return (
    s.framesBuilt >= 8 &&
    s.workers >= 12000 &&
    (brood >= 14000 || s.honeyCorpsKg >= 8)
  );
}

/**
 * Cadres pleins dans la hausse du dessus, sur 9. Le miel remplit
 * d'abord la hausse du bas, puis celle du dessus. Règle de Mickael :
 * on ne conseille la hausse suivante que quand celle du dessus
 * arrive à 7 cadres pleins sur 9 — pas juste après l'avoir posée.
 */
export const HAUSSE_ALERTE_CADRES_PLEINS = 7;
export function hausseDessusCadresPleins(s: GameState): number {
  if (s.hausses <= 0) return 0;
  const pleinsTotal = s.honeyHausseKg / HONEY_PER_HAUSSE_FRAME_KG;
  return Math.max(0, Math.min(FRAMES_PER_HAUSSE, pleinsTotal - (s.hausses - 1) * FRAMES_PER_HAUSSE));
}
export function cadresPleinsLabel(n: number): string {
  return n.toFixed(1).replace(".", ",");
}

// ---------- Avancement du temps ----------

export function advanceDays(s: GameState, dtDays: number): JournalEvent[] {
  const events: JournalEvent[] = [];
  if (dtDays <= 0 || s.dead) return events;
  // Pas fin au quotidien (0,02 jour), plus large après une longue
  // absence : mêmes règles, rattrapage plus léger pour le serveur
  // (Cloudflare Workers gratuit limite le temps de calcul).
  const stepDays = dtDays <= 1 ? 0.02 : dtDays <= 14 ? 0.05 : 0.1;
  const steps = Math.min(20000, Math.max(1, Math.ceil(dtDays / stepDays)));
  const dt = dtDays / steps;
  for (let i = 0; i < steps; i++) {
    step(s, dt, events);
    if (s.dead) break;
  }
  evaluateProgress(s, events);
  return events;
}

function step(s: GameState, dt: number, events: JournalEvent[]) {
  s.gameDay += dt;
  const doy = dayOfYear(s.gameDay);
  const season = seasonOf(doy);
  const weather = weatherOf(s.gameDay, climateOf(s));
  const brood = broodCounts(s);
  const W = s.workers;

  if (season !== s.lastSeason) {
    // Le premier printemps, quelques semaines après le départ du
    // 1er février, ne compte pas comme un hiver entier traversé.
    if (s.lastSeason === "hiver" && season === "printemps" && colonyAgeDays(s) >= 180) s.wintersCrossed += 1;
    s.seasonsCrossed += 1;
    s.lastSeason = season;
    const msgs: Record<string, string> = {
      printemps: "Le printemps arrive : la ponte de la reine, déjà reprise en février, monte fort et les premières fleurs s'ouvrent.",
      été: "L'été est là : c'est la grande miellée, les butineuses tournent à plein régime.",
      automne: "L'automne arrive : la ponte ralentit, la colonie prépare l'hiver. Attention au frelon.",
      hiver: "L'hiver est là : les abeilles se serrent en grappe pour garder la chaleur.",
    };
    events.push({ gameDay: s.gameDay, kind: "saison", message: msgs[season] ?? `Nouvelle saison : ${season}.` });
  }

  const winter = season === "hiver";
  const stores = s.honeyCorpsKg + s.nectarKg;
  const starving = stores <= 0.02;

  // --- Métiers et butinage ---
  // Les butineuses rapportent nectar et pollen ; en fin d'hiver, les
  // jours doux, une petite partie sort déjà pour le premier pollen.
  const roles = workerRoles(s);
  const traveling = s.gameDay < s.travelUntilDay;
  const lateWinterFlight = winter && doy >= 45 && weather.tempC >= 10 && weather.kind !== "pluie";
  // Pluie franche : personne ne sort, celles dehors rentrent ou se mettent
  // à l'abri. L'intérieur continue : soins au couvain, maturation du nectar.
  const canFly = weather.tempC >= 9 && (!winter || lateWinterFlight) && !traveling && weather.kind !== "pluie";
  const foragers = canFly ? roles.foragers : 0;
  const foodForagers = Math.max(0, foragers - (canFly ? roles.waterForagers : 0));
  const congestion = s.hausses > 0 && s.honeyHausseKg >= hausseCapacityKg(s) * 0.98
    ? 0.35
    : s.hausses === 0 && s.honeyCorpsKg >= CORPS_HONEY_TARGET_KG * 0.98
      ? 0.35
      : 1;
  const stress = hornetStress(s);
  const forageFactor = 1 - 0.55 * stress; // les butineuses sortent moins sous les frelons
  const nectarIn = foodForagers * 0.00013 * nectarFlowOf(s, doy) * weather.factor * congestion * locationFlowFactor(s) * forageFactor * dt;
  s.nectarKg += nectarIn;
  const pollenIn = foodForagers * 0.00009 * pollenFlowOf(s, doy) * weather.factor * locationPollenFactor(s) * forageFactor * dt;
  s.pollenKg = Math.min(3, s.pollenKg + pollenIn);

  // --- Le sirop descend du nourrisseur dans les cadres ---
  // Les abeilles prennent le sirop et le stockent dans les alvéoles :
  // le niveau du nourrisseur baisse, les réserves restent dans la ruche.
  normalizeSyrup(s);
  if ((s.syrupKg ?? 0) > 0 && !winter) {
    const takeRate = Math.min(1.5, 0.02 + W * 0.00003) * dt; // kg/jour selon la population
    const taken = Math.min(s.syrupKg ?? 0, takeRate);
    s.syrupKg = Math.max(0, (s.syrupKg ?? 0) - taken);
    s.syrupStoredKg = (s.syrupStoredKg ?? 0) + taken;
  }

  // --- Maturation du nectar en miel (évaporation, ~55 % du poids) ---
  // Les magasinières manipulent le nectar ; les ventileuses aident à
  // évacuer l'humidité quand il fait chaud.
  const ripenWorkers = roles.buildersStores + roles.ventilators * 1.5;
  const ripenCap = (ripenWorkers * 0.00095 + (W < 100 ? 0.001 : 0)) * dt;
  const ripened = Math.min(s.nectarKg, ripenCap);
  if (ripened > 0) {
    s.nectarKg -= ripened;
    // Mûrit d'abord ce qui est dans les cadres (nectar butiné et sirop
    // stocké), pas ce qui est encore dans le nourrisseur.
    s.syrupStoredKg = Math.max(0, (s.syrupStoredKg ?? 0) - ripened);
    let honey = ripened * 0.55;
    // En miellée, les abeilles stockent surtout dans les hausses, au-dessus
    // du couvain ; le corps garde sa réserve de base.
    // Réserve de base du corps : ~6 kg en saison, et dès août les
    // abeilles remplissent d'abord le corps pour l'hiver (cible 15 kg)
    // avant de stocker dans les hausses.
    const corpsBaseKg = doy >= 213 ? CORPS_HONEY_TARGET_KG : 3.2;
    if (s.hausses > 0 && s.honeyCorpsKg >= corpsBaseKg) {
      const room = Math.max(0, hausseCapacityKg(s) - s.honeyHausseKg);
      const toHausse = Math.min(honey * 0.8, room);
      s.honeyHausseKg += toHausse;
      if (toHausse > 0.001) s.hausseHoneyType = mielleeOf(s).typeMiel;
      honey -= toHausse;
    }
    const corpsRoom = Math.max(0, CORPS_HONEY_TARGET_KG - s.honeyCorpsKg);
    const toCorps = Math.min(honey, corpsRoom);
    s.honeyCorpsKg += toCorps;
    honey -= toCorps;
    if (honey > 0 && s.hausses > 0) {
      const room = Math.max(0, hausseCapacityKg(s) - s.honeyHausseKg);
      const toHausse = Math.min(honey, room);
      s.honeyHausseKg += toHausse;
      honey -= toHausse;
    }
    if (honey > 0) s.nectarKg += honey / 0.55; // pas de place : ça reste en nectar
  }
  // Operculation du miel des hausses
  const uncapped = Math.max(0, s.honeyHausseKg - s.honeyHausseCappedKg);
  s.honeyHausseCappedKg += uncapped * Math.min(1, 0.09 * dt * (W > 5000 ? 1.5 : 1));

  // --- Construction des rayons (cire) ---
  const buildingSeason = season === "printemps" || season === "été";
  if (buildingSeason && roles.buildersStores > 20 && stores > 1.2) {
    // Ce sont les cirières, surtout vers 12-18 jours, qui bâtissent.
    // Une jeune colonie étire ses cadres progressivement : environ
    // 6 cadres au printemps, le corps se complète ensuite, puis la
    // hausse. La cire coûte du miel, mais pas de quoi affamer la ruche.
    const builderFactor = Math.max(0.2, Math.min(1.2, (roles.buildersStores / Math.max(1, W)) / 0.1));
    const corpsRate = Math.min(0.07, 0.008 + W / 90000) * builderFactor * dt;
    const hausseRate = Math.min(0.25, 0.03 + W / 30000) * builderFactor * dt;
    if (s.framesBuilt < FRAMES_PER_CORPS) {
      const built = Math.min(corpsRate, FRAMES_PER_CORPS - s.framesBuilt);
      s.framesBuilt += built;
      s.honeyCorpsKg = Math.max(0, s.honeyCorpsKg - built * 0.3);
    } else if (s.hausseFramesBuilt < s.hausses * FRAMES_PER_HAUSSE) {
      const built = Math.min(hausseRate, s.hausses * FRAMES_PER_HAUSSE - s.hausseFramesBuilt);
      s.hausseFramesBuilt += built;
      s.honeyCorpsKg = Math.max(0, s.honeyCorpsKg - built * 0.15);
    }
  }

  // --- Ponte de la reine (voir layingRatePerDay : plafond ~1 500/jour
  // en pleine saison, limitée par les nourrices au démarrage) ---
  const laid = layingRatePerDay(s) * dt;
  if (laid > 0.001) {
    // Jour de ponte exact (milieu de l'intervalle), jamais arrondi en
    // arrière : un œuf reste œuf 3 jours pleins, éclot en larve au bout
    // de 3 jours, larve ouverte ~6 jours, operculation vers le 9e jour,
    // prénymphe/nymphe ~12 jours sous l'opercule, imago à 21 jours.
    const laidDay = s.gameDay - dt / 2;
    const last = s.cohorts[s.cohorts.length - 1];
    if (last && laidDay - last.laidDay < 0.25) {
      last.laidDay = (last.laidDay * last.count + laidDay * laid) / (last.count + laid);
      last.count += laid;
    } else s.cohorts.push({ laidDay, count: laid });
  }

  // --- Naissances (21 jours après la ponte) ---
  const varroaPct = varroaPercent(s);
  let births = 0;
  {
    // Compactage en place : pas de nouveau tableau à chaque pas.
    let write = 0;
    for (let read = 0; read < s.cohorts.length; read++) {
      const c = s.cohorts[read];
      if (!c) continue;
      const age = s.gameDay - c.laidDay;
      if (age >= 21 - 0.001) { // imago à 21 jours (tolérance d'arrondi des pas)
        let survival = 0.93;
        if (varroaPct > 3) survival -= Math.min(0.4, (varroaPct - 3) * 0.04);
        if (starving) survival -= 0.35;
        if (winter && W < 2000) survival -= 0.3;
        births += c.count * Math.max(0.05, survival);
      } else if (c.count > 0.01) {
        s.cohorts[write++] = c;
      }
    }
    s.cohorts.length = write;
  }
  if (births > 0) {
    if (s.totalBirths === 0 && births >= 1) {
      events.push({ gameDay: s.gameDay, kind: "naissance", message: "Premiers imagos ! Les abeilles adultes découpent l’opercule et sortent de leurs alvéoles, 21 jours après la ponte." });
    }
    addWorkerBirths(s, births);
    s.workers += births;
    s.totalBirths += births;
  }

  // --- Consommation ---
  const adultFood = (W + s.drones * 1.6) * (winter ? 0.000003 : 0.000007) * raceAdultFoodFactor(s, winter) * (winter && ((s.materiel ?? {}).isolant ?? 0) > 0 ? 0.9 : 1) * (winter ? (equipmentOf(s).plaquePosee ? 0.94 : 1.04) : 1) * (winter && equipmentOf(s).fondType === "bois" ? 0.98 : 1) * (winter && ((s.materiel ?? {}).partitions ?? 0) > 0 ? 0.95 : 1) * (winter && equipmentOf(s).corpsVitre ? (equipmentOf(s).voletsOuverts ? 1.06 : 1.01) : 1) * dt; // isolant + partitions : grappe économe ; vitre moins isolante, volets ouverts l'hiver = froid qui entre
  const broodFood = brood.larvae * 0.000004 * (s.queenRace === "buckfast" ? 1.05 : 0.97) * dt;
  let need = adultFood + broodFood;
  const fromNectar = Math.min(s.nectarKg, need);
  // On consomme d'abord ce qui est dans les cadres (nectar butiné et
  // sirop stocké), le nourrisseur ne baisse que si les cadres sont vides.
  const inFrames = Math.max(0, s.nectarKg - (s.syrupKg ?? 0));
  s.nectarKg -= fromNectar;
  s.syrupStoredKg = Math.max(0, (s.syrupStoredKg ?? 0) - Math.min(s.syrupStoredKg ?? 0, fromNectar));
  s.syrupKg = Math.max(0, (s.syrupKg ?? 0) - Math.max(0, fromNectar - inFrames));
  need -= fromNectar;
  if (need > 0) s.honeyCorpsKg = Math.max(0, s.honeyCorpsKg - need);
  s.pollenKg = Math.max(0, s.pollenKg - brood.larvae * 0.000012 * dt);

  // --- Mortalité des ouvrières ---
  let deathRate = 1 / workerLifespan(doy);
  if (starving) deathRate += 0.035;
  if (varroaPct > 3) deathRate += Math.min(0.03, (varroaPct - 3) * 0.003);
  if (winter && W < 2500) deathRate += 0.01 * (1 - W / 2500); // grappe trop petite
  const deaths = s.workers * Math.min(0.9, deathRate * dt);
  removeWorkersFromCohorts(s, deaths, 1);
  s.workers -= deaths;

  // --- Frelon asiatique : captures des pièges, prédation, stress ---
  // Nouveau printemps : on repart à zéro pour les fondatrices capturées,
  // car c'est ce piégeage-là qui pèsera sur les nids de la saison.
  const springCycle = Math.floor((START_DOY + s.gameDay) / 365);
  if ((s.hornetSpringCycle ?? 0) !== springCycle && doy >= 55) {
    s.hornetSpringCycle = springCycle;
    s.hornetQueensThisSpring = 0;
    s.hornetTrapSpringDays = 0;
  }
  if (trapsActive(s) && doy >= 55 && doy < 150) {
    s.hornetTrapSpringDays = (s.hornetTrapSpringDays ?? 0) + dt;
  }
  // Étapes du signalement : jour 0 mairie/référent, ~jour 3 transmission
  // au destructeur professionnel, ~jour 14 destruction. Jamais soi-même.
  if (
    hornetNestReported(s) && !hornetNestTreated(s) &&
    s.hornetNestReportedDay != null && s.hornetNestTransferredDay == null &&
    s.gameDay >= s.hornetNestReportedDay + HORNET_NEST_TRANSFER_DELAY_DAYS
  ) {
    s.hornetNestTransferredDay = s.gameDay;
    events.push({ gameDay: s.gameDay, kind: "info", message: "Signalement du nid de frelons : la mairie / le référent a transmis ton signalement au destructeur professionnel. Intervention prévue vers le 14e jour après ton signalement ; ne t'approche pas du nid." });
  }
  if (
    hornetNestReported(s) &&
    !hornetNestTreated(s) &&
    s.hornetNestReportedDay != null &&
    s.gameDay >= s.hornetNestReportedDay + HORNET_NEST_TREATMENT_DELAY_DAYS
  ) {
    s.hornetNestTreatedDay = s.gameDay;
    const risk = hornetNestRisk(s);
    // Un autre nid peut réapparaître plus tard, ailleurs : le piégeage de
    // printemps et les fondatrices capturées réduisent le risque, sans
    // jamais le supprimer à coup sûr.
    const sameSeason = doy < 245 && hash01(Math.floor(s.gameDay) * 31 + (s.hornetNestId ?? 1) * 977) < risk.percent / 100 * 0.55;
    s.hornetNextNestCheckDay = sameSeason
      ? s.gameDay + 35 + hash01(Math.floor(s.gameDay) * 7 + 13) * 45
      : annualCycleStartDay(s.gameDay) + 365 + 95 + hash01(Math.floor(s.gameDay) * 11 + 29) * 35;
    events.push({
      gameDay: s.gameDay,
      kind: "info",
      message: `Nid de frelons asiatiques détruit par un professionnel, environ 14 jours après ton signalement. La pression de ce nid retombe. Un autre nid peut réapparaître plus tard, ailleurs sur la carte : risque actuellement ${risk.label} (${risk.percent} %), car ${Math.floor(s.hornetQueensThisSpring ?? 0)} fondatrice(s) ont été capturées ce printemps. Piège et porte restent utiles.`,
    });
  }
  // Apparition d'un nouveau nid après destruction (ou au printemps suivant).
  if (
    s.hornetNextNestCheckDay != null && s.gameDay >= s.hornetNextNestCheckDay &&
    doy >= 55 && doy < 315
  ) {
    const risk = hornetNestRisk(s);
    const roll = hash01(Math.floor(s.hornetNextNestCheckDay) * 41 + (s.hornetNestId ?? 1) * 613);
    if (roll < risk.percent / 100) {
      const candidates = HORNET_NEST_SPOTS.filter((spot) => spot.x !== (s.hornetNestX ?? -1) || spot.y !== (s.hornetNestY ?? -1));
      const sorted = [...candidates].sort((a, b) => {
        const da = s.apiaryPlaced && s.apiaryX != null && s.apiaryY != null ? Math.hypot(a.x - s.apiaryX, a.y - s.apiaryY) : 0;
        const db = s.apiaryPlaced && s.apiaryX != null && s.apiaryY != null ? Math.hypot(b.x - s.apiaryX, b.y - s.apiaryY) : 0;
        return da - db;
      });
      // Sans piégeage : nid plutôt proche. Bon piégeage : plutôt loin et petit.
      const idx = Math.min(sorted.length - 1, Math.floor((1 - risk.percent / 100) * sorted.length + hash01(Math.floor(s.gameDay) * 3 + 7) * 1.5));
      const spot = sorted[idx] ?? sorted[0] ?? HORNET_NEST_SPOTS[0];
      s.hornetNestId = (s.hornetNestId ?? 1) + 1;
      s.hornetNestX = spot.x; s.hornetNestY = spot.y; s.hornetNestPlace = spot.place;
      s.hornetNestPresent = true;
      s.hornetNestSizeFactor = Math.round((0.55 + risk.percent / 100 * 0.6) * 100) / 100;
      s.hornetNestSpawnDay = s.gameDay;
      s.hornetNestReportedDay = null; s.hornetNestTransferredDay = null; s.hornetNestTreatedDay = null;
      s.hornetNextNestCheckDay = null;
      const dist = s.apiaryPlaced && s.apiaryX != null && s.apiaryY != null
        ? `, à environ ${(Math.round(hornetNestDistanceKm(s.apiaryX, s.apiaryY, spot.x, spot.y) * 10) / 10).toString().replace(".", ",")} km de ton rucher`
        : "";
      events.push({ gameDay: s.gameDay, kind: "danger", message: `Nouveau nid de frelons asiatiques repéré sur la carte : ${spot.place}${dist}. Il faudra le signaler à nouveau à la mairie / au référent ; ne t'en approche pas. Ton piégeage de printemps (${Math.floor(s.hornetQueensThisSpring ?? 0)} fondatrice(s) capturées) a ${risk.percent <= 35 ? "nettement réduit" : risk.percent <= 60 ? "réduit" : "peu réduit"} le risque, sans le supprimer.` });
    } else {
      s.hornetNestPresent = false;
      s.hornetNextNestCheckDay = annualCycleStartDay(s.gameDay) + 365 + 95 + hash01(Math.floor(s.gameDay) * 11 + 29) * 35;
      events.push({ gameDay: s.gameDay, kind: "info", message: `Aucun nouveau nid de frelons repéré pour le moment : ton piégeage de printemps (${Math.floor(s.hornetQueensThisSpring ?? 0)} fondatrice(s) capturées, risque ${risk.label} à ${risk.percent} %) a payé. Reste vigilant, un nid peut encore apparaître une autre saison.` });
    }
  }

  // Frelon européen : il imite l'asiatique et entre carrément dans une
  // ruche faible à entrée large : pertes, miel pillé, destruction rapide.
  if (!winter && s.workers > 0 && s.workers < 800 && !s.entranceReduced && ((s.materiel ?? {}).museliere ?? 0) <= 0 && ((s.materiel ?? {}).reductionEntree ?? 0) <= 0) {
    const loss = Math.min(s.workers * 0.02, 6) * (((s.materiel ?? {}).partitions ?? 0) > 0 ? 0.4 : 1) * dt; // partitions : nid resserré, intrusion ralentie
    removeWorkersFromCohorts(s, loss, 2);
    s.workers = Math.max(0, s.workers - loss);
    s.honeyCorpsKg = Math.max(0, s.honeyCorpsKg - 0.03 * dt);
    warn(s, events, "frelon-europeen", 7, "danger", "Un frelon européen est entré dans ta ruche faible : il pille le miel et tue les abeilles, et peut détruire une petite colonie. Pose vite la porte anti-frelon ou une réduction d'entrée, resserre avec des partitions, nourris prudemment le soir sans renverser.");
  }
  const hornet = effectiveHornetPressure(s);
  if (trapsActive(s) && !winter) {
    if (doy >= 55 && doy < 150) {
      // Piégeage de printemps : les fondatrices qui cherchent un nid.
      const beforeQ = Math.floor(s.hornetCapturedQueens);
      s.hornetCapturedQueens += 0.15 * dt;
      s.hornetQueensThisSpring = (s.hornetQueensThisSpring ?? 0) + 0.15 * dt;
      if (Math.floor(s.hornetCapturedQueens) > beforeQ) {
        events.push({ gameDay: s.gameDay, kind: "info", message: `Piège à frelons : une fondatrice capturée ! Ça fait ${Math.floor(s.hornetQueensThisSpring ?? 0)} fondatrice(s) ce printemps : le risque de nouveau nid baisse (actuellement ${hornetNestRisk(s).label}, ${hornetNestRisk(s).percent} %), sans disparaître à coup sûr.` });
      }
    } else if (hornet > 0.03) {
      const beforeW = Math.floor(s.hornetCapturedWorkers / 10);
      s.hornetCapturedWorkers += hornet * 6 * dt;
      if (Math.floor(s.hornetCapturedWorkers / 10) > beforeW) {
        events.push({ gameDay: s.gameDay, kind: "info", message: `Piège à frelons : ${Math.floor(s.hornetCapturedWorkers)} ouvrières capturées au total. La pression devant la ruche baisse.` });
      }
    }
  }
  if (hornet > 0.12 && foragers > 0) {
    const trapFactor = trapsActive(s) ? 0.2 : 1;
    const entranceFactor = (s.entranceReduced || ((s.materiel ?? {}).museliere ?? 0) > 0 || ((s.materiel ?? {}).reductionEntree ?? 0) > 0) ? 0.5 : 1;
    const raceDefenseFactor = s.queenRace === "noire" ? 0.72 : 1.05;
    const guardFactor = 1 - Math.min(0.35, (roles.guards / Math.max(1, W)) * 14);
    const hornetsDevant = Math.max(1, Math.round(hornet * 8)); const killed = Math.min(foragers * 0.012 * hornet, hornetsDevant * 7.5) * trapFactor * entranceFactor * raceDefenseFactor * guardFactor * dt; // ~7-8 abeilles/jour/frelon en plein vol
    removeWorkersFromCohorts(s, killed, 2);
    s.workers = Math.max(0, s.workers - killed);
    if (!trapsActive(s) && W > 500) {
      warn(s, events, "frelon", 14, "danger", "Des frelons asiatiques rôdent devant la planche d'envol et attrapent tes butineuses. Pose un piège !");
    }
    // Rare mais réel : un frelon posé à l'entrée peut être attaqué par un
    // groupe de gardiennes et piqué entre les segments. Ce n'est pas la
    // boule thermique d'Apis cerana : chez Apis mellifera, le frelon s'en
    // sort le plus souvent. La noire, plus défensive, y arrive plus souvent.
    const killChancePerDay =
      (s.queenRace === "noire" ? 0.018 : 0.004) * hornet * (s.entranceReduced ? 1.25 : 1);
    // Un seul tirage par jour de jeu : la simulation avance par petits pas,
    // mais cette défense reste un événement quotidien rare, pas un tirage
    // répété à chaque pas de calcul.
    const defenseDay = Math.floor(s.gameDay);
    const defenseCheckToday = s.flags.hornetDefenseCheckDay !== defenseDay;
    if (defenseCheckToday) s.flags.hornetDefenseCheckDay = defenseDay;
    if (
      defenseCheckToday &&
      W > 3000 &&
      weather.kind !== "pluie" &&
      s.gameDay - (s.flags.hornetKilledByBeesDay ?? -10000) > 60 &&
      hash01(defenseDay * 17 + (s.queenRace === "noire" ? 4101 : 4102)) < killChancePerDay
    ) {
      s.flags.hornetKilledByBeesDay = s.gameDay;
      s.hornetKilledByBees = (s.hornetKilledByBees ?? 0) + 1;
      events.push({
        gameDay: s.gameDay,
        kind: "info",
        message: s.queenRace === "noire"
          ? "Défense à l'entrée : un frelon asiatique posé sur la planche d'envol a été attaqué par un groupe de gardiennes noires et piqué entre les segments. C'est rare — le plus souvent, le frelon s'en sort — mais les gardiennes ont gagné cette fois."
          : "Défense à l'entrée : un frelon asiatique posé sur la planche d'envol a été attaqué par les gardiennes et piqué entre les segments. C'est rare chez nos abeilles, le frelon s'en sort le plus souvent.",
      });
    }
  }
  if (stress > 0.45 && W > 500) {
    warn(s, events, "stress-frelons", 14, "danger", `Stress frelons élevé : les gardiennes bloquent l'entrée, les butineuses sortent beaucoup moins (apports réduits d'environ ${Math.round(55 * stress)} %). Le piège, la porte anti-frelon et le nourrissement aident la colonie à tenir.`);
  }

  // --- Faux-bourdons : mâles, œuf non fécondé, 24 jours,
  // cellules plus grandes. Dans une forte colonie sur 10 cadres, ils
  // montent jusqu'à environ 1 000 au plus fort de la saison (fin de
  // printemps et été) ; aucun en hiver, chassés à l'automne.
  // Ils ne butinent pas, n'ont pas de dard, sont nourris par les
  // ouvrières et consomment des réserves (comptés dans adultFood).
  if (doy >= 60 && doy < 243 && W > 3000 && !s.queenless) {
    const seasonFactor = doy < 90 ? 0.35 : doy < 120 ? 0.7 : doy < 212 ? 1 : 0.55;
    const frameFactor = Math.min(1, Math.max(0.35, s.framesBuilt / FRAMES_PER_CORPS));
    const target = Math.min(1000, W * 0.025) * seasonFactor * frameFactor;
    // Émergences de printemps : montée en quelques semaines, pas en mois.
    s.drones += (target - s.drones) * Math.min(1, 0.12 * dt);
  } else if (doy >= 250 && s.drones > 10 && !s.queenless) {
    // Chasse automatique par les ouvrières, pas un geste du joueur.
    events.push({ gameDay: s.gameDay, kind: "info", message: "Les ouvrières chassent les faux-bourdons à l'entrée : ils consomment du miel sans butiner et ne passeront pas l'hiver, les réserves sont pour la grappe." });
    s.drones = 0;
  } else if (s.queenless && s.drones > 10) {
    // Colonie orpheline : chasse retardée, les faux-bourdons restent
    // et continuent de consommer les réserves.
    s.drones = Math.max(0, s.drones * (1 - 0.004 * dt));
  } else if (winter && !s.queenless) {
    s.drones = 0;
  } else {
    s.drones = Math.max(0, s.drones * (1 - 0.02 * dt));
  }

  // --- Produits de la ruche : propolis récoltée au fil de la saison ---
  if (!winter && W > 2000) {
    s.propolisG += Math.min(3, W / 8000) * dt;
  }
  // Essaims en préparation : ils grandissent doucement dans leur ruchette
  for (const e of s.essaims) {
    if (!winter) e.workers = Math.min(20000, e.workers * (1 + 0.008 * dt));
  }
  // Hydromel prêt après une longue fermentation
  if (s.hydromelReadyDay != null && s.gameDay >= s.hydromelReadyDay) {
    s.hydromelReadyDay = null;
    s.hydromelReady = true;
    s.points += 15;
    events.push({ gameDay: s.gameDay, kind: "info", message: `L'hydromel est prêt après sa fermentation : ${s.hydromelLiters.toFixed(0)} litres en cave, à vendre ${euros(PRICES.hydromelLitre)} le litre dans le porte-monnaie (+15 points).` });
  }
  // Commandes de clients : elles arrivent quand il y a du stock
  s.orders = s.orders.filter((o) => {
    if (s.gameDay > o.deadlineDay) {
      events.push({ gameDay: s.gameDay, kind: "info", message: `La commande de ${o.client} a expiré, tant pis pour cette fois.` });
      return false;
    }
    return true;
  });
  if (
    s.orders.length < 2 &&
    s.gameDay - s.lastOrderDay > 7 &&
    (s.honeyStockKg >= 1 || s.candles >= 2)
  ) {
    const clients = ["Mme Dupont du village", "Le café de la place", "M. Leroy, voisin", "La boulangerie du bourg", "Mme Petit, institutrice"];
    const r = hash01(Math.floor(s.gameDay) + 777);
    const client = clients[Math.floor(r * clients.length)] ?? clients[0] ?? "Un client";
    const wantCandles = s.candles >= 2 && (s.honeyStockKg < 1 || r > 0.6);
    const qty = wantCandles
      ? Math.max(2, Math.min(s.candles, 2 + Math.floor(r * 5)))
      : Math.max(4, Math.min(Math.floor(s.honeyStockKg / 0.25), 4 + Math.floor(r * 9)));
    const rewardEuros = wantCandles
      ? (qty * PRICES.bougieVente) / 100
      : (qty * (s.honeyStockPriceKg || priceForHoneyType(s.honeyStockType)) * 100) / 4 / 100;
    s.orders.push({
      id: s.nextOrderId++,
      client,
      kind: wantCandles ? "bougies" : "miel",
      qty,
      rewardPoints: 10 + qty * 2,
      rewardEuros,
      deadlineDay: s.gameDay + 21,
    });
    s.lastOrderDay = s.gameDay;
    events.push({ gameDay: s.gameDay, kind: "info", message: `Nouvelle commande : ${client} voudrait ${qty} ${wantCandles ? "bougies" : "pots de miel de 250 g"}, payés ${euros(Math.round(rewardEuros * 100))} à la livraison. À livrer sous 3 semaines de jeu.` });
  }

  // --- Varroa ---
  if (s.varroaMites === 0 && W > 300 && season !== "hiver") {
    s.varroaMites = 8; // arrivée par dérive d'abeilles voisines
    events.push({ gameDay: s.gameDay, kind: "danger", message: "Premiers varroas détectés dans la ruche (arrivés avec des abeilles de passage). À surveiller, et à traiter après la récolte d'été." });
  }
  if (s.varroaMites > 0) {
    if (brood.capped > 50) {
      // reproduction dans le couvain operculé
      s.varroaMites *= 1 + 0.02 * Math.min(1, brood.capped / 3000) * dt;
    } else {
      s.varroaMites *= 1 - 0.006 * dt; // hors couvain, il décline doucement
    }
    // réinfestation de fin de saison
    if ((season === "été" || season === "automne") && W > 3000) {
      s.varroaMites += 0.8 * dt;
    }
    s.varroaMites = Math.min(s.varroaMites, W * 0.35);
    if (varroaPercent(s) > 3) {
      warn(s, events, "varroa", 21, "danger", `Alerte varroa : ${varroaPercent(s).toFixed(1)} % d'infestation. La colonie s'affaiblit, il faut traiter (sans les hausses).`);
    }
  }

  // --- Essaimage : corps quasiment plein sans place au-dessus, en pleine
  // saison, la colonie se sent à l'étroit et prépare des cellules royales.
  // Une hausse posée à temps, avec de la place, fait redescendre la pression.
  // Une hausse fraîchement posée, cadres encore à bâtir, donne déjà
  // de la place : la pression d'essaimage redescend.
  const hausseHasRoom =
    s.hausses > 0 && hausseDessusCadresPleins(s) < HAUSSE_ALERTE_CADRES_PLEINS;
  const congested =
    !hausseHasRoom &&
    (congestion < 1 ||
      brood.total > (s.queenRace === "noire" ? 20000 : 24000) ||
      s.honeyCorpsKg >= 14 ||
      corpsQuasimentPlein(s)) &&
    W > (s.queenRace === "noire" ? 9000 : 11000) &&
    (season === "printemps" || doy < 230) &&
    s.gameDay - (s.flags.lastDivisionDay ?? -100) > 21;
  if (s.swarmInTree && s.gameDay > s.swarmInTree.expiresDay) {
    const lost = s.swarmInTree.workers;
    s.swarmInTree = null;
    events.push({ gameDay: s.gameDay, kind: "danger", message: `Trop tard : l'essaim posé dans l'arbre s'est envolé définitivement après 2 jours de jeu — le compte à rebours tourne même page fermée, week-end compris, sans pause ni prolongation — avec la vieille reine et environ ${lost.toLocaleString("fr-FR")} abeilles. La colonie mère, affaiblie, repart avec sa jeune reine.` });
  }
  if (s.swarmPendingUntilDay != null && s.gameDay > s.swarmPendingUntilDay) {
    // Pas de décision à temps : l'essaim part avec la vieille reine et se
    // pose en grappe dans l'arbre, visible 2 jours de jeu.
    const gone = s.workers * 0.42;
    removeWorkersFromCohorts(s, gone, 0.35);
    s.workers -= gone;
    s.congestionDays = 0;
    s.swarmPendingUntilDay = null;
    s.queenless = true;
    if (s.queenCellStartedDay == null) s.queenCellStartedDay = s.gameDay - 8;
    swarmLeavesToTree(s, gone);
    events.push({ gameDay: s.gameDay, kind: "danger", message: `Essaimage ! La vieille reine est partie avec environ ${Math.round(gone).toLocaleString("fr-FR")} abeilles : l'essaim est posé en grappe dans l'arbre, sur la vue extérieure. Tu as 2 jours de jeu pour le cueillir, après il s'envolera définitivement : le compte à rebours tourne même page fermée, week-end compris, sans pause. Une jeune reine va naître des cellules royales dans la colonie mère.` });
  } else if (congested) {
    // Noire : essaimage modéré à marqué. Buckfast sélectionnée : peu
    // essaimeuse si on lui donne de la place.
    s.congestionDays += dt * raceSwarmPressureFactor(s);
    if (s.congestionDays > 4 && s.swarmPendingUntilDay == null) {
      s.swarmPendingUntilDay = s.gameDay + 5;
      events.push({ gameDay: s.gameDay, kind: "danger", message: "Cellules royales en vue : la colonie prépare un essaimage ! À toi de choisir : diviser pour créer un essaim, ou laisser partir l'essaim. Tu as 5 jours de jeu pour décider." });
    } else {
      warn(s, events, "congestion", 10, "danger", s.hausses > 0
        ? `La hausse du dessus est à ${cadresPleinsLabel(hausseDessusCadresPleins(s))} cadres pleins sur 9 : la colonie manque de place et risque de faire des cellules royales pour essaimer. Pose la hausse suivante sans traîner !`
        : "Les cadres du bas, dans le corps, sont quasiment pleins : la colonie manque de place, elle se sent à l'étroit et risque de faire des cellules royales pour essaimer. Pose une hausse sans traîner pour lui donner de la place !");
    }
  } else {
    // Hausse posée à temps : la pression d'essaimage redescend vite.
    s.congestionDays = Math.max(0, s.congestionDays - dt * (hausseHasRoom ? 3 : 1));
  }

  // --- Alertes réserves ---
  if (!winter && stores < 0.4 && W > 50) {
    warn(s, events, "faim", 7, "danger", "Les réserves sont presque vides : la colonie a faim. Un nourrissement au sirop s'impose (sans les hausses).");
  }
  if (winter && s.honeyCorpsKg < 2 && W > 500) {
    warn(s, events, "faim-hiver", 14, "danger", "Réserves d'hiver bien basses. Pose du candi sur le trou de nourrissement pour tenir jusqu'au printemps.");
  }

  // --- Remérage : la reine vit environ 3 ans ---
  if (
    s.queenMatingUntilDay != null &&
    s.gameDay >= s.queenMatingUntilDay - 1 &&
    s.gameDay < s.queenMatingUntilDay &&
    (weather.rain || weather.tempC < 15)
  ) {
    // Vol de fécondation : il faut du beau temps, sinon la jeune reine attend.
    s.queenMatingUntilDay += 2;
    warn(s, events, "fecondation-meteo", 6, "reine", "La jeune reine attend le beau temps pour son vol de fécondation : pluie ou froid, les faux-bourdons ne volent pas.");
  }
  if (s.queenMatingUntilDay != null && s.gameDay >= s.queenMatingUntilDay) {
    s.queenMatingUntilDay = null;
    events.push({ gameDay: s.gameDay, kind: "reine", message: "La jeune reine est fécondée et commence à pondre. La colonie repart de plus belle !" });
  }
  if (s.queenCellStartedDay != null && s.gameDay - s.queenCellStartedDay >= 16) {
    // Naissance de la jeune reine, 16 jours après le début de la cellule
    s.queenCellStartedDay = null;
    s.queenless = false;
    s.queenBirthDay = s.gameDay;
    s.queenCount = (s.queenCount ?? 1) + 1;
    if (s.nextQueenRace) {
      s.queenRace = s.nextQueenRace;
      s.nextQueenRace = null;
    }
    s.queenMatingUntilDay = s.gameDay + 7;
    events.push({ gameDay: s.gameDay, kind: "reine", message: "La jeune reine est née, 16 jours après le début de la cellule royale ! Elle prend le relais de l'ancienne. Petite pause de ponte le temps de son vol de fécondation." });
  } else if (
    s.queenCellStartedDay == null &&
    s.queenMatingUntilDay == null &&
    queenAgeDays(s) >= queenLifespanDays(s) &&
    (season === "printemps" || season === "été") &&
    W > 300 &&
    brood.total > 100
  ) {
    s.queenCellStartedDay = s.gameDay;
    events.push({ gameDay: s.gameDay, kind: "reine", message: "Ta reine vieillit (environ 3 ans) et sa ponte baisse : les abeilles élèvent une nouvelle reine en cellule royale. Naissance dans 16 jours de jeu." });
  } else if (queenAgeDays(s) > 365 * 2.5 && s.queenCellStartedDay == null) {
    warn(s, events, "reine-agee", 150, "reine", "Ta reine a plus de 2 ans et demi : sa ponte commence à baisser. La colonie préparera bientôt son remplacement, comme en vrai.");
  }

  // --- Niveaux & records ---
  s.peakWorkers = Math.max(s.peakWorkers, s.workers);
  const lvl = levelFor(s.workers);
  if (lvl > s.levelIndex) {
    s.levelIndex = lvl;
    const name = LEVELS[lvl]?.name ?? "";
    events.push({ gameDay: s.gameDay, kind: "niveau", message: `Nouveau niveau : ${name} ! La colonie compte environ ${Math.round(s.workers).toLocaleString("fr-FR")} abeilles.` });
  }

  if (s.flags.moveArrivalPending && s.gameDay >= s.travelUntilDay) {
    s.flags.moveArrivalPending = 0;
    const distKm = s.apiaryX != null && s.apiaryY != null
      ? hornetNestDistanceKm(s.apiaryX, s.apiaryY, s.hornetNestX ?? 170, s.hornetNestY ?? 105) : 0;
    events.push({ gameDay: s.gameDay, kind: "action", message: `Arrivée du rucher à son nouvel emplacement : les abeilles découvrent les lieux et reprennent le butinage. Distance au nid de frelons recalculée : environ ${distKm.toLocaleString("fr-FR")} km (${hornetNestRiskLabel(distKm)}) ; la pression et le stress suivent cette nouvelle distance.` });
  }
  // Courbe de poids : un point par semaine de jeu environ.
  if (s.gameDay - (s.flags.lastWeightLogDay ?? -100) >= 7) {
    s.flags.lastWeightLogDay = s.gameDay;
    const w = hiveWeight(s);
    s.weightLog = [...(s.weightLog ?? []), { gameDay: s.gameDay, totalKg: w.totalKg, reservesKg: w.reservesKg }].slice(-80);
  }

  // --- Mort de la colonie, avec explication post-mortem claire ---
  if (s.workers < 0.5 && !s.dead && gameModeOf(s) === "debutant") {
    // Mode débutant/enfants : erreurs très adoucies, la colonie ne meurt pas.
    s.workers = 1000;
    s.workerCohorts = undefined;
    ensureWorkerCohorts(s);
    s.honeyCorpsKg = Math.max(s.honeyCorpsKg, 3);
    s.varroaMites = Math.min(s.varroaMites, 20);
    events.push({ gameDay: s.gameDay, kind: "danger", message: "Mode débutant : ta colonie était en grand danger, mais un apiculteur voisin t'aide à la sauver avec des réserves. En mode intermédiaire ou confirmé, elle serait morte : surveille le poids de la ruche et le varroa." });
  } else if (s.workers < 0.5 && !s.dead) {
    s.workers = 0;
    s.workerCohorts = [];
    s.dead = true;
    const w = hiveWeight(s);
    const vp = varroaPercent(s);
    const causes: string[] = [];
    if (w.reservesKg < 2) causes.push(`la faim : réserves presque vides (${w.reservesKg.toString().replace(".", ",")} kg, ruche à environ ${w.totalKg.toString().replace(".", ",")} kg alors qu'une Dadant prête pour l'hiver fait environ 32 à 35 kg, dont 12 à 15 kg de réserves minimum)`);
    if (vp > 3 || s.varroaMites > 500) causes.push(`le varroa non maîtrisé (environ ${Math.round(vp * 10) / 10} pour 100 abeilles) : les abeilles d'hiver parasitées meurent ou désertent, souvent avec du miel encore présent`);
    const diag = causes.length > 0
      ? `Diagnostic probable : ${causes.join(" ; et ")}. Leçon pour la saison suivante : soupeser dès l'automne, nourrir tôt au sirop épais si la ruche est légère, compter le varroa et traiter après la récolte puis en hiver hors couvain, jamais avec les hausses.`
      : "Ni famine évidente ni varroa massif au dernier comptage : reine défaillante, maladie ou affaiblissement cumulé sont possibles. Leçon : fiches de visite et comptages réguliers aident à voir venir.";
    events.push({ gameDay: s.gameDay, kind: "mort", message: `La colonie s'est éteinte… Ça arrive même aux bons apiculteurs. ${diag} On peut repartir avec un nouvel essaim hiverné, le 1er mars, reine déjà en ponte.` });
  }
}

// ---------- Actions de l'apiculteur ----------

export interface ActionResult {
  ok: boolean;
  // Jaune vif seulement si le geste est vraiment conseillé maintenant ;
  // sinon possible mais optionnel (bouton clair), ou pas le moment (gris).
  advised: boolean;
  message: string;
  costEuros: number; // prix affiché sur le bouton (0 = gratuit)
  gainEuros: number; // ce que la vente rapporte, quand c'est une vente
}

export const ALL_ACTIONS: ActionType[] = [
  "nourrir", "hausse", "retirerHausse", "traiter", "pieges", "recolter",
  "diviser", "laisserEssaimer", "cueillirEssaim", "choisirRace", "signalerNidFrelons", "planterFleurs",
  "transhumer", "recolterPollen", "fabriquerBougies", "lancerHydromel",
  "livrerCommande", "reduireEntree", "vendreMiel", "vendreBougies",
  "vendrePollen", "vendrePropolis", "vendreHydromel", "emprunter",
  "rembourserPret", "acheterRuchette", "acheterRuche", "acheterEnfumoir",
  "acheterMateriel", "basculerPlaqueFond", "basculerGrilleReine", "basculerVolets", "compterVarroaSucre", "compterVarroaLange", "ouvrirVisite", "refermerVisite", "cocherReineVue", "lireLecon", "repondreQuiz", "repondreDiagnostic", "poserPointEau", "ombragerRuche", "testerHygiene", "lirePlancheEnvol", "missionHiver",
];

/** Prix d'un geste, en centimes. 0 quand c'est gratuit ou déjà acheté. */
export function costForActionRaw(s: GameState, type: ActionType): number {
  switch (type) {
    case "nourrir": return 0; // déjà payé au Magasin : le geste verse le sirop (ou pose le candi) du stock du rucher
    case "hausse": return s.hausses < (s.ownedHausses ?? 0) ? 0 : PRICES.hausse;
    case "traiter": return PRICES.traitement;
    case "pieges":
      // Piège déjà en place avec plus de 3 jours restants : aucun
      // renouvellement payant possible, rien à refaire. Première pose :
      // le modèle à 2 blocs, 45 €, appât inclus. Ensuite, appât seul.
      if (trapsActive(s) && s.trapsUntilDay - s.gameDay > 3) return 0;
      return trapOwned(s) ? PRICES.appatPiege : PRICES.pieges;
    case "reduireEntree": return s.entranceReduced || s.entranceDoorOwned ? 0 : PRICES.porteAntiFrelon;
    case "planterFleurs": return PRICES.fleurs;
    case "poserPointEau": return s.waterPoint ? 0 : 1500;
    case "ombragerRuche": return s.shadeNet ? 0 : 1200;
    case "transhumer": return PRICES.transhumance;
    case "recolterPollen": return PRICES.trappePollen;
    case "fabriquerBougies": return PRICES.bougies;
    case "lancerHydromel": return PRICES.hydromel;
    case "acheterRuchette": return PRICES.ruchette;
    case "acheterRuche": return PRICES.ruche;
    case "acheterEnfumoir": return s.smokerOwned ? 0 : PRICES.enfumoir;
    case "rembourserPret": return s.loanDebtCents ?? 0;
    default: return 0;
  }
}

const COST_LABELS: Partial<Record<ActionType, string>> = {
  nourrir: "Nourrissement",
  hausse: "Hausse Dadant + cadres",
  traiter: "Traitement anti-varroa",
  pieges: "Piège sélectif 2 blocs / appât",
  reduireEntree: "Porte anti-frelon",
  planterFleurs: "Plants mellifères",
  poserPointEau: "Point d'eau au rucher (bac + flotteurs)",
  ombragerRuche: "Voile d'ombrage sur la ruche",
  transhumer: "Transhumance (carburant)",
  recolterPollen: "Trappe à pollen",
  fabriquerBougies: "Mèches et pots pour bougies",
  lancerHydromel: "Levure et bouteilles d'hydromel",
  acheterRuchette: "Ruchette 6 cadres",
  acheterRuche: "Ruche Dadant complète",
  acheterEnfumoir: "Enfumoir",
  rembourserPret: "Remboursement du prêt coopérative",
};

/** Ce qu'une vente au marché rapporte, en centimes, et ce qui part du stock. */
export function saleFor(s: GameState, type: ActionType): { cents: number; label: string } {
  switch (type) {
    case "vendreMiel": {
      const pots = Math.floor(s.honeyStockKg / 0.25);
      const priceKg = Math.round(((s.honeyStockPriceKg || priceForHoneyType(s.honeyStockType)) * honeySeasonFactor(s)) * 10) / 10;
      return {
        cents: Math.round(pots * priceKg * 25),
        label: `Vente de ${pots} pot(s) de miel de 250 g (${priceKg.toFixed(2).replace(".", ",")} €/kg, ${honeySeasonLabel(s)})`,
      };
    }
    case "vendreBougies":
      return { cents: s.candles * PRICES.bougieVente, label: `Vente de ${s.candles} bougie(s)` };
    case "vendrePollen": {
      const lots = Math.floor(s.pollenStockG / 100);
      return { cents: lots * PRICES.pollen100g, label: `Vente de ${lots * 100} g de pollen` };
    }
    case "vendrePropolis": {
      const lots = Math.floor(s.propolisG / 50);
      return { cents: lots * PRICES.propolis50g, label: `Vente de ${lots * 50} g de propolis` };
    }
    case "vendreHydromel": {
      const liters = Math.floor(s.hydromelLiters);
      return { cents: liters * PRICES.hydromelLitre, label: `Vente de ${liters} litre(s) d'hydromel` };
    }
    default:
      return { cents: 0, label: "" };
  }
}

/** Ajoute prix et gains, et bloque proprement si le porte-monnaie ne suffit pas. */
/** Le geste est-il vraiment conseillé maintenant (bouton jaune vif) ?
 *  Sinon il reste possible mais optionnel (bouton clair) : déjà fait,
 *  déjà en place, ou simplement à l'appréciation du joueur. */
function isAdvised(s: GameState, type: ActionType): boolean {
  const doy = dayOfYear(s.gameDay);
  const season = seasonOf(doy);
  const stores = s.honeyCorpsKg + s.nectarKg;
  switch (type) {
    case "nourrir":
      return stores < 1.2;
    case "hausse":
      // Première hausse : quand le corps se remplit. Hausse suivante :
      // seulement quand celle du dessus est à 7 cadres pleins sur 9,
      // jamais juste après la pose.
      return s.hausses === 0
        ? corpsApprochePlein(s) || corpsQuasimentPlein(s)
        : hausseDessusCadresPleins(s) >= HAUSSE_ALERTE_CADRES_PLEINS;
    case "traiter":
      return varroaPercent(s) > 2;
    case "pieges":
      // Déjà en place : renouvellement optionnel, pas d'obligation.
      // Conseillé seulement sans pièges en saison de frelons/fondatrices,
      // ou quand ils arrivent en fin d'efficacité sous pression.
      if (trapsActive(s)) {
        return s.trapsUntilDay - s.gameDay < 3 && hornetPressureOf(s, doy) > 0.3;
      }
      return season === "printemps" || hornetPressureOf(s, doy) > 0.25;
    case "recolter":
      return !harvestSurplusBlockedByReserves(s) && s.honeyHausseCappedKg >= 3;
    case "diviser":
      return s.swarmPendingUntilDay != null;
    case "cueillirEssaim":
      return s.swarmInTree != null;
    case "signalerNidFrelons":
      return effectiveHornetPressure(s) > 0.3;
    case "reduireEntree":
      // Porte déjà posée : la retirer est optionnel, jamais conseillé en jaune.
      return !s.entranceReduced && hornetStress(s) > 0.3;
    case "livrerCommande":
      return s.orders.some((o) => o.deadlineDay - s.gameDay < 7);
    case "emprunter":
      return stores < 1.2 || varroaPercent(s) > 3;
    case "acheterRuchette":
    case "acheterRuche":
      return s.essaims.some((e) => (e.housing ?? "preparation") === "preparation");
    default:
      return false;
  }
}

function decorateAvailability(
  s: GameState,
  draft: Record<ActionType, { ok: boolean; message: string }>,
): Record<ActionType, ActionResult> {
  const out = {} as Record<ActionType, ActionResult>;
  for (const a of ALL_ACTIONS) {
    const d = draft[a] ?? { ok: false, message: "Pas disponible pour le moment." };
    const cost = costForAction(s, a);
    let { ok, message } = d;
    if (ok && cost > 0 && (s.moneyCents ?? 0) < cost) {
      ok = false;
      message =
        `Pas assez d'argent dans ton porte-monnaie : il faut ${euros(cost)}, ` +
        `tu as ${euros(s.moneyCents ?? 0)}. Vends un produit du stock au marché, ` +
        `livre une commande, ou demande le petit prêt de la coopérative dans le bloc Porte-monnaie.`;
    }
    out[a] = {
      ok,
      advised: ok && isAdvised(s, a),
      message,
      costEuros: cost / 100,
      gainEuros: saleFor(s, a).cents / 100,
    };
  }
  return out;
}


export function visitRhythm(s: GameState) {
  const season = seasonOf(dayOfYear(s.gameDay));
  const last = (s.visitLog ?? []).at(-1);
  const daysSince = last ? Math.max(0, s.gameDay - last.gameDay) : null;
  const interval = season === "printemps" ? 8 : season === "été" ? 17 : season === "automne" ? 21 : null;
  const realDays = daysSince == null ? null : daysSince / s.speed;
  let status = "jamais";
  let message = "Aucune ouverture notée pour le moment.";
  if (season === "hiver" && dayOfYear(s.gameDay) >= 45) { status = "fin-hiver"; message = "Fin d'hiver : la reine pond déjà. Soupèse, observe le pollen les jours doux ; une visite très courte seulement par temps doux et calme, sinon attends mars."; }
  else if (season === "hiver") { status = "hiver"; message = "Hiver : ne pas ouvrir, la grappe garde sa chaleur. Soupeser et surveiller les réserves sans ouvrir."; }
  else if (daysSince == null) { status = "premiere"; message = "Première visite à faire en douceur, enfumée, par beau temps."; }
  else if (interval != null && daysSince < Math.max(3, interval - 4)) { status = "trop-tot"; message = `Tu as déjà ouvert il y a ${daysSince.toFixed(1)} jour(s) de jeu : laisse la colonie tranquille. Ouvrir trop souvent stresse les abeilles, refroidit le couvain, ralentit la ponte et augmente le risque d'écraser la reine.`; }
  else if (interval != null && daysSince > interval + 4) { status = "conseillee"; message = season === "printemps" ? `Visite conseillée : ${daysSince.toFixed(0)} jours de jeu sans ouvrir en saison d'essaimage, cherche les cellules royales.` : `Visite conseillée : ${daysSince.toFixed(0)} jours de jeu sans ouvrir.`; }
  else { status = "ok"; message = `Rythme bon : dernière ouverture il y a ${daysSince?.toFixed(1)} jour(s) de jeu.`; }
  return {
    lastDateLabel: last?.dateLabel ?? null,
    daysSince: daysSince == null ? null : Math.round(daysSince * 10) / 10,
    realDaysSince: realDays == null ? null : Math.round(realDays * 10) / 10,
    advisedIntervalDays: interval,
    status, message,
    nextAdvisedInDays: interval == null || daysSince == null ? null : Math.max(0, Math.round((interval - daysSince) * 10) / 10),
  };
}

/** Dose de sirop réaliste selon la taille de la colonie : une petite
 * colonie se stimule en petites quantités régulières, jamais 3 kg d'un
 * coup pour quelques abeilles. */
export function syrupDoseKg(s: GameState): number {
  if (s.workers < 500) return 0.5;
  if (s.workers < 2500) return 1;
  return 3;
}

export function actionAvailability(s: GameState): Record<ActionType, ActionResult> {
  const doy = dayOfYear(s.gameDay);
  const season = seasonOf(doy);
  const out = {} as Record<ActionType, { ok: boolean; message: string }>;
  if (s.dead) {
    for (const a of ALL_ACTIONS) {
      out[a] = { ok: false, message: "La colonie s'est éteinte. Recommence une nouvelle colonie." };
    }
    return decorateAvailability(s, out);
  }
  // Nourrir : le nourrisseur se pose au-dessus du corps ; quand on pose
  // une hausse, on enlève le nourrisseur, la place est pour la miellée.
  if (s.hausses > 0) {
    out.nourrir = { ok: false, message: "Le nourrisseur a été enlevé quand la hausse a été posée, la place est pour la miellée. Si la colonie a faim, retire d'abord les hausses." };
  } else if (season !== "hiver" && (s.syrupKg ?? 0) >= 1.2) {
    out.nourrir = { ok: false, message: `Le nourrisseur contient encore ${(s.syrupKg ?? 0).toFixed(1).replace(".", ",")} kg de sirop donné par toi (ce n'est pas du nectar butiné : sans butineuses, aucun apport de l'extérieur). Laisse les abeilles le prendre et le stocker avant d'en remettre : trop de sirop d'un coup attire le pillage et peut fermenter.` };
  } else if (s.gameDay - s.lastFeedDay < 2) {
    out.nourrir = { ok: false, message: "Tu viens de nourrir : laisse les abeilles finir le sirop du nourrisseur avant d'en remettre." };
  } else if (season === "hiver" && candiStockKg(s) < 0.5) {
    out.nourrir = { ok: false, message: "⚠️ Attention, il faudra nourrir : tu n'as pas de candi en stock au rucher. Achète du candi au Magasin (1 kg, 2,5 kg ou 5 kg, catégorie Nourrissement et santé), puis reviens poser le pain au-dessus de la grappe. En hiver, pas de sirop liquide froid." };
  } else if (season !== "hiver" && syrupStockLiters(s) < 0.25) {
    out.nourrir = { ok: false, message: "⚠️ Attention, il faudra nourrir : tu n'as pas de sirop en stock au rucher. Achète du sirop au Magasin (1 L, 5 L ou 10 L, catégorie Nourrissement et santé), puis reviens le verser dans le nourrisseur, le soir, sans renverser." };
  } else {
    const dose = syrupDoseKg(s).toString().replace(".", ",");
    out.nourrir = { ok: true, message: season === "hiver"
      ? `Poser du candi du stock du rucher (${candiStockKg(s).toFixed(1).replace(".", ",")} kg en stock) sur le trou de nourrissement, au-dessus de la grappe.`
      : season === "printemps"
        ? `Sirop léger de stimulation versé du stock du rucher (${syrupStockLiters(s).toFixed(1).replace(".", ",")} L en stock) dans le nourrisseur, au-dessus du corps : ${dose} kg, dose adaptée à la taille de la colonie (petites quantités régulières pour une petite colonie). Il simule une miellée, la reine augmente sa ponte.`
        : `Sirop épais de réserves versé du stock du rucher (${syrupStockLiters(s).toFixed(1).replace(".", ",")} L en stock) dans le nourrisseur, au-dessus du corps : ${dose} kg, dose adaptée à la taille de la colonie, pour préparer l'hiver.` };
  }
  // Ajouter une hausse : colonie forte, en saison
  if (s.hausses >= MAX_HAUSSES) {
    out.hausse = { ok: false, message: "Quatre hausses, c'est déjà une belle tour ! Récolte avant d'en ajouter." };
  } else if (season === "hiver" || season === "automne") {
    out.hausse = { ok: false, message: "Pas de hausse en automne ni en hiver : les abeilles doivent garder la chaleur. Prépare-la en février, pose-la au printemps quand environ 8 cadres sont occupés, avant le colza si la colonie suit, et au plus tard en été." };
  } else if (s.workers < 7000) {
    out.hausse = { ok: false, message: `Trop tôt : il faut une colonie forte (environ 8 cadres occupés) avant de poser une hausse, sinon elle refroidit le couvain. Là, tu as ${Math.round(s.workers).toLocaleString("fr-FR")} ouvrières, plus la reine.` };
  } else if (s.gameDay < s.treatWaitUntilDay) {
    out.hausse = { ok: false, message: `Délai après traitement : attends encore ${Math.ceil(s.treatWaitUntilDay - s.gameDay)} jour(s) de jeu avant de remettre une hausse de récolte.` };
  } else if (s.framesBuilt < 6.5) {
    out.hausse = { ok: false, message: "Le corps n'est pas encore assez occupé : environ 6 cadres au printemps, puis la hausse quand on approche de 8 cadres occupés." };
  } else if (s.hausses >= 1 && hausseDessusCadresPleins(s) < HAUSSE_ALERTE_CADRES_PLEINS) {
    // Pas de hausse inutile trop tôt : la suivante seulement quand
    // celle du dessus arrive à 7 cadres pleins sur 9.
    out.hausse = { ok: false, message: `Pas encore : la hausse du dessus n'a que ${cadresPleinsLabel(hausseDessusCadresPleins(s))} cadres pleins sur 9. On pose la suivante seulement quand elle arrive à 7 cadres pleins sur 9, sinon trop de place d'un coup refroidit la colonie et les abeilles s'éparpillent. Laisse-la se remplir, l'alerte viendra à 7 cadres pleins.` };
  } else {
    const fillNote = s.hausses >= 1
      ? `La hausse du dessus est à ${cadresPleinsLabel(hausseDessusCadresPleins(s))} cadres pleins sur 9 : c'est le moment d'en poser une autre. `
      : "";
    out.hausse = {
      ok: true,
      message: fillNote + (s.hausses < (s.ownedHausses ?? 0)
        ? "Poser une hausse déjà achetée et rangée au rucher : c'est gratuit."
        : `Acheter et poser une hausse Dadant de 9 cadres : ${euros(PRICES.hausse)}. Ensuite, elle t'appartient.`),
    };
  }
  // Retirer une hausse : seulement si elle est (presque) vide
  if (s.hausses === 0) {
    out.retirerHausse = { ok: false, message: "Aucune hausse sur la ruche pour le moment." };
  } else {
    out.retirerHausse = { ok: true, message: "Retirer une hausse (avant traitement ou nourrissement). Les cadres de miel sont gardés au rucher et remis à la prochaine pose." };
  }
  // Traiter le varroa : sans hausses, pas trop souvent
  if (s.hausses > 0) {
    out.traiter = { ok: false, message: "On ne traite pas avec les hausses en place, pour ne pas contaminer le miel. Récolte, retire les hausses, puis traite." };
  } else if (s.varroaMites < 1) {
    out.traiter = { ok: false, message: "Aucun varroa détecté pour le moment : pas besoin de traiter." };
  } else if (s.gameDay - s.lastTreatDay < 45) {
    out.traiter = { ok: false, message: "Traitement récent : laisse le produit agir, on ne retraite pas tout de suite." };
  } else {
    out.traiter = { ok: true, message: "Traiter contre le varroa (idéalement après la récolte d'été, et en hiver hors couvain)." };
  }
  // Pièges à frelons
  out.pieges = trapsActive(s) && s.trapsUntilDay - s.gameDay > 3
    ? { ok: false, message: `Piège en place, encore ${Math.ceil(s.trapsUntilDay - s.gameDay)} jour(s) de jeu : rien à refaire, rien à payer. Le renouvellement redeviendra possible à 3 jours ou moins de la fin. Les captures sont dans l'encadré « Piégeage du frelon », dans Santé de la colonie.` }
    : trapsActive(s)
      ? { ok: true, message: `Le piège sélectif à 2 blocs arrive en fin d'efficacité (encore ${Math.max(0, Math.ceil(s.trapsUntilDay - s.gameDay))} jour(s)) : tu peux renouveler l'appât pour 3 semaines (${euros(costForAction(s, "pieges"))}).` }
      : trapOwned(s)
        ? { ok: true, message: `Reposer ton piège sélectif à 2 blocs à côté de la ruche avec de l'appât frais (${euros(costForAction(s, "pieges"))}, efficace 3 semaines) : un bloc de capture de chaque côté, appât au centre, grille sélective, jamais une bouteille.` }
        : { ok: true, message: `Acheter et poser le piège sélectif à frelons asiatiques, modèle à 2 blocs de capture (${euros(costForAction(s, "pieges"))}, durable, appât de 3 semaines inclus) : un bloc grillagé de chaque côté, appât au centre, grille sélective qui laisse ressortir les abeilles. Ensuite, seul l'appât se renouvelle. Jamais une bouteille.` };
  // Récolter : uniquement le surplus operculé des hausses, dès la
  // première année, au printemps comme en été. Jamais le miel du
  // corps. Réserves du corps sous 2 kg : ce n'est plus un surplus.
  if (s.gameDay < s.travelUntilDay) {
    out.recolter = { ok: false, message: "Colonie fermée et transportée : aucune récolte pendant le jour de trajet du déménagement." };
  } else if (season === "automne" || season === "hiver") {
    out.recolter = { ok: false, message: "Pas de récolte en automne ni en hiver : le miel restant est la réserve des abeilles pour passer la mauvaise saison." };
  } else if (s.hausses > 0 && s.honeyHausseCappedKg >= 1 && harvestSurplusBlockedByReserves(s)) {
    out.recolter = { ok: false, message: `Pas de récolte pour le moment : les réserves du corps sont trop basses (${(s.honeyCorpsKg + s.nectarKg).toFixed(1)} kg, famine sous 2 kg). Le miel de la hausse n'est pas un surplus, laisse-le aux abeilles et nourris d'abord. Le miel du corps, lui, n'est jamais récolté.` };
  } else if (s.hausses === 0) {
    out.recolter = { ok: false, message: "Aucune hausse sur la ruche : le miel du corps appartient aux abeilles, on n'y touche jamais. Pose une hausse quand la colonie sera forte." };
  } else if (s.honeyHausseCappedKg < 1) {
    out.recolter = { ok: false, message: `Pas encore assez de miel operculé dans les hausses (${s.honeyHausseCappedKg.toFixed(1)} kg). Laisse les abeilles remplir et operculer les rayons.` };
  } else {
    out.recolter = { ok: true, message: `Récolter les cadres operculés des hausses : environ ${s.honeyHausseCappedKg.toFixed(1)} kg de miel.` };
  }
  // Division / essaim : choix quand les cellules royales sont là, ou colonie forte
  const canDivide =
    s.swarmPendingUntilDay != null ||
    (s.workers >= 15000 && (season === "printemps" || season === "été"));
  out.diviser = canDivide
    ? { ok: true, message: "Diviser : la vieille reine part avec un essaim artificiel, la colonie élève une jeune reine (16 jours). Choisis sa race." }
    : { ok: false, message: "Division possible quand la colonie est forte au printemps ou en été (environ 15 000 abeilles), ou quand des cellules royales annoncent un essaimage." };
  out.laisserEssaimer =
    s.swarmPendingUntilDay != null
      ? { ok: true, message: "Laisser l'essaim partir avec la vieille reine : il se posera en grappe dans l'arbre et tu auras 2 jours de jeu pour le cueillir. La colonie mère repartira avec une jeune reine." }
      : { ok: false, message: "Aucun essaimage en préparation pour le moment." };
  out.cueillirEssaim = s.swarmInTree
    ? { ok: true, message: `Cueillir l'essaim posé dans l'arbre (environ ${s.swarmInTree.workers.toLocaleString("fr-FR")} abeilles, vieille reine ${QUEEN_RACES[s.swarmInTree.queenRace].label}) : plus que ${Math.max(0.1, Math.round((s.swarmInTree.expiresDay - s.gameDay) * 10) / 10)} jour(s) de jeu avant qu'il s'envole. Tenue, ruchette sous la branche, secouer doucement, laisser les abeilles rentrer en battant le rappel, vérifier que la reine est dedans, puis nourrir.` }
    : { ok: false, message: "Aucun essaim posé dans l'arbre pour le moment." };
  out.choisirRace =
    s.raceChoiceDone !== true
      ? { ok: true, message: "Choix de race de départ, une seule fois pour cette colonie déjà commencée, sans recommencer la partie : abeille noire ou Buckfast. Ensuite, la race ne changera qu'avec une nouvelle reine, à la division ou au remérage." }
      : s.queenCellStartedDay != null
        ? { ok: true, message: "Choisir la race de la jeune reine en préparation : noire ou Buckfast." }
        : { ok: false, message: "Race verrouillée pour cette reine : elle ne se change pas en un clic. Le prochain choix se fera avec une nouvelle reine, à la division ou au remérage." };
  const nestState = hornetNestSeasonState(dayOfYear(s.gameDay));
  const nestNow = currentHornetNest(s);
  const nestRiskNow = hornetNestRisk(s);
  out.signalerNidFrelons = !nestNow.present
    ? { ok: false, message: `Aucun nid actif repéré pour le moment. Risque d'un nouveau nid : ${nestRiskNow.label} (${nestRiskNow.percent} %), avec ${Math.floor(s.hornetQueensThisSpring ?? 0)} fondatrice(s) capturées ce printemps. Le piégeage de printemps réduit nettement le risque, sans le supprimer à coup sûr.` }
    : hornetNestTreated(s)
    ? { ok: false, message: `Étape 4/4 : nid détruit par un professionnel, pression retombée. Un autre nid peut réapparaître plus tard ailleurs : risque ${nestRiskNow.label} (${nestRiskNow.percent} %), ${Math.floor(s.hornetQueensThisSpring ?? 0)} fondatrice(s) capturées ce printemps. Piège et porte restent utiles.` }
    : hornetNestReported(s) && s.hornetNestReportedDay != null
      ? { ok: false, message: s.hornetNestTransferredDay != null
          ? `Étape 3/4 : la mairie / le référent a transmis au destructeur professionnel. Intervention dans environ ${Math.max(1, Math.ceil(s.hornetNestReportedDay + HORNET_NEST_TREATMENT_DELAY_DAYS - s.gameDay))} jour(s) de jeu (vers le 14e jour après ton signalement). Ne t'approche pas du nid.`
          : `Étape 2/4 : nid signalé à la mairie / au référent il y a environ ${Math.max(0, Math.floor(s.gameDay - s.hornetNestReportedDay))} jour(s). Transmission au destructeur vers le 3e jour, intervention vers le 14e jour. Ne t'approche pas du nid.` }
      : nestState.code === "vide"
        ? { ok: false, message: "En hiver, l'ancien nid de frelons est vide et inactif : rien à signaler ni à détruire. Les fondatrices hivernent ailleurs ; le piégeage reprendra au printemps." }
        : { ok: true, message: `Étape 1/4 : signaler le nid de frelons asiatiques (${nestNow.place}) à la mairie / au référent frelon. Ensuite : transmission au destructeur vers le jour 3, intervention vers le jour 14. Dans le jeu, le signalement est gratuit ; en vrai, la prise en charge dépend de la commune, ce n'est pas gratuit partout. Jamais détruire un nid soi-même.` };
  out.planterFleurs =
    season === "hiver"
      ? { ok: false, message: "On plante les fleurs mellifères au printemps ou à l'automne, pas en plein hiver." }
      : s.flowerPatches >= 5
        ? { ok: false, message: "Le rucher est déjà bien fleuri : 5 massifs mellifères, c'est beau !" }
        : s.gameDay - s.lastPlantDay < 7
          ? { ok: false, message: "Tu viens de planter : laisse les fleurs pousser avant le prochain massif." }
          : { ok: true, message: "Planter un massif de fleurs mellifères autour du rucher : les apports s'améliorent durablement." };
  out.transhumer =
    s.gameDay < s.travelUntilDay
      ? { ok: false, message: "La ruche est en route vers la miellée : laisse-la arriver." }
      : s.workers < 8000
        ? { ok: false, message: `Transhumance possible avec une colonie forte (environ 8 000 ouvrières). Là, tu n'as que ${Math.round(s.workers).toLocaleString("fr-FR")} ouvrières, plus la reine.` }
        : season === "hiver"
          ? { ok: false, message: "Pas de transhumance en hiver : la grappe ne se déplace pas." }
          : { ok: true, message: "Déplacer la ruche sur une miellée (colza, acacia, châtaignier) ou la ramener au rucher. Trajet : 1 jour de jeu sans butinage." };
  out.recolterPollen =
    season === "hiver" || season === "automne"
      ? { ok: false, message: "La trappe à pollen se pose au printemps et en été, quand le pollen rentre fort." }
      : s.workers < 3000
        ? { ok: false, message: "Trappe à pollen seulement sur une colonie forte, pour ne pas affamer le couvain." }
        : s.gameDay - s.lastPollenTrapDay < 14
          ? { ok: false, message: "Trappe à pollen récente : laisse les abeilles refaire leurs réserves de pollen." }
          : s.pollenKg < 0.3
            ? { ok: false, message: "Pas assez de pollen en réserve pour poser la trappe sans gêner le couvain." }
            : { ok: true, message: "Poser la trappe à pollen quelques jours : on récolte une partie des pelotes, le reste nourrit le couvain." };
  out.fabriquerBougies =
    s.waxKg >= 0.2
      ? { ok: true, message: "Fondre la cire d'opercules et couler 2 bougies (200 g de cire)." }
      : { ok: false, message: `Il faut 200 g de cire pour 2 bougies. Tu en as ${Math.round(s.waxKg * 1000)} g : la cire vient des opercules à la récolte.` };
  out.lancerHydromel =
    s.hydromelReadyDay != null
      ? { ok: false, message: "Un hydromel fermente déjà : patience, environ 2 mois de jeu." }
      : s.hydromelReady && s.hydromelLiters >= 1
        ? { ok: false, message: "Vends d'abord l'hydromel prêt dans le porte-monnaie, puis relance une fermentation." }
      : s.honeyStockKg >= 1
        ? { ok: true, message: "Lancer un hydromel : 1 kg de miel du stock, de l'eau, et une longue fermentation (environ 2 mois de jeu) pour 3 litres." }
        : { ok: false, message: "Il faut 1 kg de miel récolté en stock pour lancer un hydromel." };
  out.reduireEntree = {
    ok: true,
    message: s.entranceReduced
      ? "Retirer la porte anti-frelon : en pleine miellée, une grande entrée aide le trafic."
      : s.entranceDoorOwned
        ? "Reposer ta porte anti-frelon (déjà achetée, gratuit) : les abeilles passent, les frelons ont du mal à entrer."
        : `Acheter et poser une porte anti-frelon (${euros(PRICES.porteAntiFrelon)}, une seule fois) : les abeilles passent, les frelons ont du mal à entrer.`,
  };
  out.livrerCommande =
    s.orders.length > 0
      ? { ok: true, message: "Livrer une commande de client depuis le stock : payée en euros, plus des points." }
      : { ok: false, message: "Aucune commande en attente : elles arrivent quand il y a du stock." };
  // --- Vente directe au marché ---
  const pots = Math.floor(s.honeyStockKg / 0.25);
  const honeyPriceKg = s.honeyStockPriceKg || priceForHoneyType(s.honeyStockType);
  out.vendreMiel =
    pots >= 1
      ? { ok: true, message: `Vendre ${pots} pot(s) de 250 g de ${(s.honeyStockType || "miel").toLowerCase()} à ${honeyPriceKg} €/kg : +${euros(saleFor(s, "vendreMiel").cents)}.` }
      : { ok: false, message: "Pas encore un pot de 250 g de miel en stock à vendre : il faut d'abord récolter les hausses." };
  out.vendreBougies =
    s.candles >= 1
      ? { ok: true, message: `Vendre ${s.candles} bougie(s) à ${euros(PRICES.bougieVente)} pièce : +${euros(saleFor(s, "vendreBougies").cents)}.` }
      : { ok: false, message: "Aucune bougie en stock : coule-en avec la cire d'opercules." };
  out.vendrePollen =
    s.pollenStockG >= 100
      ? { ok: true, message: `Vendre ${Math.floor(s.pollenStockG / 100) * 100} g de pollen : +${euros(saleFor(s, "vendrePollen").cents)}.` }
      : { ok: false, message: `Le pollen se vend par 100 g (${euros(PRICES.pollen100g)}). Tu en as ${Math.round(s.pollenStockG)} g en stock.` };
  out.vendrePropolis =
    s.propolisG >= 50
      ? { ok: true, message: `Vendre ${Math.floor(s.propolisG / 50) * 50} g de propolis : +${euros(saleFor(s, "vendrePropolis").cents)}.` }
      : { ok: false, message: `La propolis se vend par 50 g (${euros(PRICES.propolis50g)}). Tu en as ${Math.round(s.propolisG)} g.` };
  out.vendreHydromel =
    s.hydromelReady && s.hydromelLiters >= 1
      ? { ok: true, message: `Vendre ${Math.floor(s.hydromelLiters)} litre(s) d'hydromel prêt à ${euros(PRICES.hydromelLitre)} le litre : +${euros(saleFor(s, "vendreHydromel").cents)}.` }
      : s.hydromelReadyDay != null
        ? { ok: false, message: "L'hydromel fermente encore : on le vend quand il est prêt." }
        : { ok: false, message: "Pas d'hydromel prêt à vendre : lance-en un avec 1 kg de miel du stock." };
  // --- Prêt de secours de la coopérative ---
  out.emprunter =
    (s.loanDebtCents ?? 0) > 0
      ? { ok: false, message: `Tu as déjà un prêt en cours : ${euros(s.loanDebtCents)} à rembourser avant d'en demander un autre.` }
      : (s.moneyCents ?? 0) >= 4000
        ? { ok: false, message: `Le prêt de la coopérative (${euros(LOAN_CENTS)}, à rembourser ${euros(LOAN_REPAY_CENTS)}) est réservé aux moments où le porte-monnaie est presque vide (moins de 40 €). Là, tu as ${euros(s.moneyCents ?? 0)}.` }
        : { ok: true, message: `Demander le petit prêt de la coopérative : +${euros(LOAN_CENTS)} tout de suite, à rembourser ${euros(LOAN_REPAY_CENTS)} quand le porte-monnaie le permettra.` };
  out.rembourserPret =
    (s.loanDebtCents ?? 0) <= 0
      ? { ok: false, message: "Aucun prêt à rembourser : tu ne dois rien à la coopérative." }
      : { ok: true, message: `Rembourser le prêt de la coopérative : ${euros(s.loanDebtCents)}.` };
  // --- Acheter pour grandir ---
  const essaimEnAttente = s.essaims.some((e) => (e.housing ?? "preparation") === "preparation");
  out.acheterRuchette =
    (s.spareRuchettes ?? 0) >= 3
      ? { ok: false, message: "Tu as déjà 3 ruchettes d'avance au rucher, c'est bien assez pour préparer les essaims." }
      : s.workers < 2000 && !essaimEnAttente && s.swarmPendingUntilDay == null
        ? { ok: false, message: `Une ruchette sert à installer un essaim de division : attends une colonie d'environ 2 000 ouvrières (là, ${Math.round(s.workers).toLocaleString("fr-FR")} ouvrières, plus la reine).` }
        : { ok: true, message: essaimEnAttente
            ? `Acheter une ruchette (${euros(PRICES.ruchette)}) et y installer ton essaim en préparation.`
            : `Acheter une ruchette (${euros(PRICES.ruchette)}) : elle attendra au rucher, prête pour le prochain essaim de division.` };
  out.acheterRuche =
    hivesInApiary(s) >= MAX_HIVES_PER_APIARY
      ? { ok: false, message: `Rucher plein : ${MAX_HIVES_PER_APIARY} ruches maximum par rucher (${PALLETS_PER_APIARY} palettes de ${HIVES_PER_PALLET} ruches), la zone mellifère ne nourrirait pas assez toutes les abeilles. Pour grandir, il faudra un deuxième rucher dans une autre zone, à 2-3 km (nouvelle carte, autre territoire).` }
      : (s.spareHives ?? 0) >= 2
      ? { ok: false, message: "Tu as déjà 2 ruches d'avance : la gestion complète de plusieurs ruches arrive ensuite." }
      : s.workers < 8000 && !essaimEnAttente
        ? { ok: false, message: `Une deuxième ruche complète se prépare quand la colonie est forte (environ 8 000 ouvrières). Là, tu n'as que ${Math.round(s.workers).toLocaleString("fr-FR")} ouvrières, plus la reine.` }
        : { ok: true, message: essaimEnAttente
            ? `Acheter une ruche Dadant complète (${euros(PRICES.ruche)}) et y installer ton essaim. La gestion complète de plusieurs ruches arrive ensuite : pour l'instant, l'essaim grandit sous tes yeux.`
            : `Acheter une ruche Dadant complète (${euros(PRICES.ruche)}) pour grandir. La gestion complète de plusieurs ruches arrive ensuite : elle attendra ton prochain essaim.` };
  // Enfumoir et visite des cadres : sans enfumage, le couvre-cadres reste fermé.
  const visitOpenNow = (s.visitUntilMs ?? 0) > Date.now();
  out.acheterMateriel = { ok: true, message: "Matériel du magasin : choisis un article, confirme, puis paie." };
  out.acheterEnfumoir = s.smokerOwned
    ? { ok: false, message: "Ton enfumoir est déjà acheté pour cette colonie : rien à repayer. Allume-le avant chaque visite." }
    : { ok: true, message: `Acheter un enfumoir (${euros(PRICES.enfumoir)}, une seule fois pour cette colonie) : sans lui, on n'ouvre pas la ruche.` };
  const lateWinterVisit = season === "hiver" && doy >= 45 && weatherOf(s.gameDay, climateOf(s)).tempC >= 12 && weatherOf(s.gameDay, climateOf(s)).kind !== "pluie";
  out.ouvrirVisite =
    season === "hiver" && !lateWinterVisit
      ? { ok: false, message: "En hiver, on n'ouvre pas la ruche, sauf urgence : la grappe doit garder sa chaleur. Soupèse la ruche, observe le pollen les jours doux et surveille les réserves sans ouvrir. Une visite très courte seulement en fin février, par temps doux et calme." }
      : !s.smokerOwned
        ? { ok: false, message: "Pas d'enfumoir, pas de visite : achète d'abord un enfumoir, on n'ouvre jamais une ruche sans enfumer." }
        : visitOpenNow
          ? { ok: false, message: "La visite est déjà en cours : les cadres sont visibles, referme la ruche quand tu as fini." }
          : { ok: true, message: `Enfumer puis ouvrir doucement : les cadres seront visibles pendant une visite de ${raceVisitMinutes(s)} minutes (${s.queenRace === "buckfast" ? "Buckfast calme sur les cadres" : "abeille noire plus nerveuse, visite plus courte"}). ${visitRhythm(s).message}` };
  out.refermerVisite = visitOpenNow
    ? { ok: true, message: "Refermer la ruche : les abeilles retrouvent leur calme. Il faudra refaire l'enfumage pour rouvrir." }
    : { ok: false, message: "La ruche est déjà refermée." };
  out.cocherReineVue = visitOpenNow
    ? { ok: true, message: "Cocher la case du carnet si tu aperçois la reine pendant la visite : elle marche seule sur les faces des cadres du nid à couvain." }
    : { ok: false, message: "La case « reine aperçue » se coche pendant la visite, cadres ouverts." };
  const lastCount = s.lastVarroaCountDay ?? -100;
  const countCooldown = s.gameDay - lastCount < 7;
  const countMsg = (m: string) => countCooldown
    ? `Dernier comptage il y a ${Math.max(0, Math.floor(s.gameDay - lastCount))} jour(s) de jeu : attendre environ une semaine entre deux comptages pour voir une évolution.`
    : m;
  out.compterVarroaSucre = { ok: !countCooldown && s.workers >= 300, message: s.workers < 300 ? "Colonie trop petite pour prélever un échantillon d'environ 300 abeilles : attends qu'elle grandisse." : countMsg("Comptage au sucre glace : environ 300 abeilles secouées doucement dans du sucre glace, les varroas tombent, les abeilles survivent et sont relâchées. Résultat en varroas pour 100 abeilles.") };
  const eqNow = equipmentOf(s);
  const plaqueOwnedNow = ((s.materiel ?? {}).plaqueFond ?? 0) > 0;
  out.basculerPlaqueFond = !plaqueOwnedNow
    ? { ok: false, message: "Tu n'as pas encore de plaque de fond : achète-la au Magasin (9 €), puis pose-la sous la ruche en hiver contre le froid, retire-la en été pour aérer." }
    : eqNow.plaquePosee
      ? { ok: true, message: `Retirer la plaque de fond de sous la ruche. ${plaqueAdvice(s)}` }
      : { ok: true, message: `Poser la plaque de fond sous la ruche. ${plaqueAdvice(s)}` };
  const grilleOwnedNow = ((s.materiel ?? {}).grilleReine ?? 0) > 0;
  out.basculerGrilleReine = !grilleOwnedNow
    ? { ok: false, message: "Tu n'as pas encore de grille à reine : achète-la au Magasin (9 €). Posée entre le corps et la hausse, elle empêche la reine de monter pondre : pas de reine ni de couvain dans la hausse." }
    : eqNow.grilleReinePosee
      ? { ok: true, message: "Retirer la grille à reine. Sans grille, la reine peut monter pondre dans la hausse : il faudra vérifier reine et couvain avant le chasse-abeilles et la récolte." }
      : { ok: true, message: "Poser la grille à reine entre le corps et la hausse : la reine reste dans le corps, pas de couvain dans la hausse, récolte propre." };
  out.basculerVolets = !eqNow.corpsVitre && !eqNow.hausseVitree
    ? { ok: false, message: "Pas encore de vitre sur la ruche : le corps vitré (95 €) et la hausse vitrée (65 €), volets isolants inclus, sont au Magasin. On observe alors les cadres de rive sans ouvrir ni enfumer, parfait pour les enfants et les écoles." }
    : eqNow.voletsOuverts
      ? { ok: true, message: `Refermer les volets isolants des vitres. ${vitreAdvice(s)}` }
      : { ok: true, message: `Ouvrir les volets et observer les cadres de rive par la vitre, sans ouvrir la ruche et sans enfumer. ${vitreAdvice(s)}` };
  out.compterVarroaLange = { ok: !countCooldown, message: countMsg(eqNow.plaquePosee
    ? `Chute naturelle sur lange graissé, plaque posée sous le ${fondLabel(eqNow.fondType).toLowerCase()} pendant 48 h : on compte les varroas tombés, sans ouvrir. Avec la plaque et le tiroir, le comptage est plus fiable.`
    : "Chute naturelle sur lange graissé sous la ruche pendant 48 h : on compte les varroas tombés, sans ouvrir. Sans plaque posée, des varroas se perdent : estimation moins précise. Pose la plaque de fond pour un comptage plus fiable.") };
  const lesson = currentLesson(s, Date.now());
  out.lireLecon = lesson
    ? { ok: true, message: `Lire la leçon « ${lesson.title} » du guide du débutant (+${lesson.points} points).` }
    : { ok: false, message: "Pas de nouvelle leçon pour le moment : l'encyclopédie garde celles déjà lues." };
  out.repondreQuiz = { ok: true, message: "Répondre à la petite question du parcours : bonne réponse +3 points, mauvaise réponse expliquée sans punition." };
  out.repondreDiagnostic = { ok: true, message: "Diagnostic visuel : observer, choisir, comprendre. Bonne réponse +3 points une seule fois par cas, mauvaise réponse expliquée sans punition." };
  const atelierMode = gameModeOf(s) !== "debutant";
  out.poserPointEau = !atelierMode
    ? { ok: false, message: "Le point d'eau fait partie de l'atelier intermédiaire et expert." }
    : { ok: true, message: s.waterPoint ? "Point d'eau déjà posé près du rucher." : "Poser un point d'eau peu profond avec flotteurs près du rucher, pour les journées chaudes." };
  out.ombragerRuche = !atelierMode
    ? { ok: false, message: "L'ombrage fait partie de l'atelier intermédiaire et expert." }
    : { ok: true, message: s.shadeNet ? "Voile d'ombrage déjà posé sur le toit." : "Poser un voile d'ombrage sur le toit, côté soleil de l'après-midi." };
  out.testerHygiene = gameModeOf(s) !== "confirme"
    ? { ok: false, message: "Le test d'hygiène est réservé au mode expert." }
    : { ok: true, message: "Test d'hygiène expert : carré de couvain operculé témoin, part nettoyée mesurée après 24 h." };
  out.lirePlancheEnvol = !atelierMode
    ? { ok: false, message: "Observer l'entrée sans ouvrir fait partie de l'atelier intermédiaire et expert." }
    : { ok: true, message: "Observer l'entrée sans ouvrir : sorties, pollen, barbe, frelons. Le résultat s'affiche dans l'Atelier, sur place." };
  out.missionHiver = isWinterProgramPeriod(s.gameDay) && !s.dead
    ? { ok: true, message: "Mission du programme d'hiver (novembre-février) : un petit geste sans ouvrir la ruche, points une seule fois par hiver." }
    : { ok: false, message: "Le programme d'hiver court de novembre à février : missions sans ouvrir la ruche, en attendant le printemps." };
  return decorateAvailability(s, out);
}

export interface ActionOptions {
  race?: QueenRace;
  destination?: LocationId;
  orderId?: number;
  lessonId?: string;
  quizId?: string;
  choice?: number;
  item?: string;
}

function costForAction(s: GameState, type: ActionType): number {
  const c = costForActionRaw(s, type);
  // Mode débutant/enfants : économie simplifiée, prix divisés par deux.
  return gameModeOf(s) === "debutant" ? Math.round(c / 2) : c;
}
export function doAction(s: GameState, type: ActionType, opts: ActionOptions = {}): ActionResult {
  const cost = costForAction(s, type);
  const costLabel = type === "pieges"
    ? (trapOwned(s) ? "Appât piège sélectif 2 blocs" : "Piège sélectif 2 blocs + appât")
    : (COST_LABELS[type] ?? "Dépense du rucher");
  const result = doActionInner(s, type, opts);
  if (result.ok && cost > 0) {
    // Le prix est débité une seule fois, ici, et noté dans l'historique.
    recordMoney(s, costLabel, -cost);
    return {
      ok: true,
      advised: false,
      message: `${result.message} (−${euros(cost)}, porte-monnaie : ${euros(s.moneyCents)}.)`,
      costEuros: cost / 100,
      gainEuros: saleFor(s, type).cents / 100,
    };
  }
  return {
    ...result,
    advised: false,
    costEuros: cost / 100,
    gainEuros: saleFor(s, type).cents / 100,
  };
}

function doActionInner(
  s: GameState,
  type: ActionType,
  opts: ActionOptions = {},
): { ok: boolean; message: string } {
  // Choix immédiat obligatoire : tant que la race de cette colonie n'est
  // pas choisie, seuls le choix lui-même et la lecture des fiches d'aide
  // sont possibles. Aucun report, aucune perte de partie.
  if (s.raceChoiceDone !== true && type !== "choisirRace" && type !== "lireLecon") {
    return {
      ok: false,
      message: "Choisis d'abord la race de cette ruche : abeille noire ou Buckfast. Le choix est immédiat et obligatoire avant de continuer ; les fiches d'aide restent ouvertes pour décider.",
    };
  }
  const avail = actionAvailability(s)[type];
  if (!avail.ok) return avail;
  const season = seasonOf(dayOfYear(s.gameDay));
  switch (type) {
    case "nourrir": {
      s.lastFeedDay = s.gameDay;
      if (season === "hiver") {
        const candiKg = consumeCandiStock(s, 1.5);
        s.honeyCorpsKg += candiKg;
        return { ok: true, message: `Candi posé sur le trou de nourrissement : ${candiKg.toFixed(1).replace(".", ",")} kg pris dans ton stock du rucher (reste ${candiStockKg(s).toFixed(1).replace(".", ",")} kg), la grappe va pouvoir tenir.` };
      }
      const nourType = equipmentOf(s).nourrisseurType;
      // Bois isolant : sirop tiède, pris un peu mieux en saison fraîche.
      // Plastique type Nicot : flotteurs anti-noyade, prise propre.
      normalizeSyrup(s);
      const syrupKgGiven = consumeSyrupStock(s, Math.min(
        syrupDoseKg(s) * (nourType === "bois" ? 1.05 : 1),
        Math.max(0, FEEDER_CAPACITY_KG - (s.syrupKg ?? 0)),
      ));
      s.nectarKg += syrupKgGiven;
      s.syrupKg = (s.syrupKg ?? 0) + syrupKgGiven;
      const nourNote = nourType === "bois"
        ? " Nourrisseur bois isolant : le sirop reste tiède, les abeilles le prennent un peu mieux."
        : " Nourrisseur plastique type Nicot : flotteurs anti-noyade, les abeilles boivent proprement.";
      const doseLabel = syrupKgGiven.toFixed(2).replace(/0$/, "").replace(".", ",");
      const stockNote = ` Versé depuis ton stock du rucher : il te reste ${syrupStockLiters(s).toFixed(1).replace(".", ",")} L de sirop en bidons.`;
      return { ok: true, message: (season === "printemps"
        ? `Nourrisseur posé au-dessus du corps, ${doseLabel} kg de sirop léger de stimulation, dose adaptée à la taille de la colonie : il simule une miellée, la reine va augmenter sa ponte. Le compteur l'affiche comme sirop du nourrisseur, pas comme du nectar butiné. On enlèvera le nourrisseur quand on posera la hausse.`
        : `Nourrisseur posé au-dessus du corps, ${doseLabel} kg de sirop épais de réserves, dose adaptée à la taille de la colonie, pour préparer l'hiver. Le compteur l'affiche comme sirop du nourrisseur, pas comme du nectar butiné. On enlèvera le nourrisseur quand on posera une hausse.`) + nourNote + stockNote };
    }
    case "hausse": {
      const wasCongested = s.congestionDays > 0.5;
      // On enlève le nourrisseur avant de poser la hausse, comme en vrai ;
      // le reste de sirop part avec lui.
      let feederNote = "";
      if ((s.syrupKg ?? 0) > 0.05) {
        s.nectarKg = Math.max(0, s.nectarKg - (s.syrupKg ?? 0));
        s.syrupKg = 0;
        feederNote = " Nourrisseur enlevé avant de poser la hausse, comme en vrai.";
      }
      s.hausses += 1;
      s.ownedHausses = Math.max(s.ownedHausses ?? 0, s.hausses);
      s.congestionDays = Math.max(0, s.congestionDays - 2);
      s.hausseFramesBuilt = Math.max(s.hausseFramesBuilt, Math.min(s.hausses * FRAMES_PER_HAUSSE, FRAMES_PER_HAUSSE));
      let extra = "";
      if (s.storedFramesKg > 0) {
        s.honeyHausseKg += s.storedFramesKg;
        s.honeyHausseCappedKg += s.storedFramesCappedKg;
        extra = ` Les cadres gardés au rucher (${s.storedFramesKg.toFixed(1)} kg de miel) sont remis en place.`;
        s.storedFramesKg = 0;
        s.storedFramesCappedKg = 0;
      }
      return { ok: true, message: wasCongested
        ? `Hausse n°${s.hausses} posée à temps : la colonie a de nouveau de la place, la pression d'essaimage redescend. Les abeilles vont bâtir les rayons et y stocker le miel de la miellée.${extra}${feederNote}`
        : `Hausse n°${s.hausses} posée ! Les abeilles vont bâtir les rayons et y stocker le miel de la miellée.${extra}` + feederNote };
    }
    case "retirerHausse": {
      const share = 1 / s.hausses;
      const stashed = s.honeyHausseKg * share;
      const stashedCapped = s.honeyHausseCappedKg * share;
      s.honeyHausseKg -= stashed;
      s.honeyHausseCappedKg -= stashedCapped;
      s.storedFramesKg += stashed;
      s.storedFramesCappedKg += stashedCapped;
      s.hausses -= 1;
      s.hausseFramesBuilt = Math.min(s.hausseFramesBuilt, s.hausses * FRAMES_PER_HAUSSE);
      return { ok: true, message: stashed > 0.3
        ? `Hausse retirée : ses cadres (${stashed.toFixed(1)} kg de miel) sont gardés au rucher, ils reviendront à la prochaine pose.`
        : "Hausse retirée et rangée au rucher." };
    }
    case "traiter": {
      s.lastTreatDay = s.gameDay;
      s.treatWaitUntilDay = s.gameDay + 14;
      const brood = broodCounts(s);
      const efficacy = brood.capped < 100 ? 0.98 : season === "été" || season === "automne" ? 0.92 : 0.85;
      s.varroaMites *= 1 - efficacy;
      return { ok: true, message: `Traitement anti-varroa appliqué : environ ${Math.round(efficacy * 100)} % des varroas éliminés${brood.capped < 100 ? " (hors couvain, c'est le plus efficace)" : " (une partie est cachée dans le couvain operculé)"}. Délai de 14 jours de jeu avant de remettre une hausse de récolte.` };
    }
    case "pieges": {
      if (trapsActive(s) && s.trapsUntilDay - s.gameDay > 3) {
        return { ok: false, message: `Ton piège est déjà en place, encore ${Math.ceil(s.trapsUntilDay - s.gameDay)} jour(s) de jeu : rien à refaire, rien à payer.` };
      }
      const firstTrap = !trapOwned(s);
      s.trapsUntilDay = s.gameDay + 21;
      s.flags.trapsEver = 1;
      s.materiel = { ...(s.materiel ?? {}), piegeFrelonNasse: Math.max(1, (s.materiel ?? {}).piegeFrelonNasse ?? 0) };
      return { ok: true, message: firstTrap
        ? "Piège sélectif à 2 blocs acheté et posé à côté de la ruche : un bloc de capture de chaque côté, appât au centre, efficace 3 semaines. Ensuite, seul l'appât se renouvelle."
        : "Piège sélectif à 2 blocs reposé avec de l'appât frais pour 3 semaines." };
    }
    case "recolter": {
      if (((s.materiel ?? {}).chasseAbeilles ?? 0) > 0) {
        s.congestionDays = Math.max(0, s.congestionDays - 1); // hausse vidée la veille, récolte calme
      } else {
        for (const c of s.cohorts) { const age = s.gameDay - c.laidDay; if (age >= 3 && age < 9) c.count *= 0.995; } // brossage : agitation, petit stress du couvain
        s.congestionDays += 0.5;
      }
      const kg = s.honeyHausseCappedKg;
      s.honeyHausseKg = Math.max(0, s.honeyHausseKg - kg);
      s.honeyHausseCappedKg = 0;
      const newType = s.hausseHoneyType || mielleeOf(s).typeMiel;
      const newPrice = priceForHoneyType(newType);
      // Prix moyen du stock si on mélange deux miellées.
      s.honeyStockPriceKg =
        s.honeyStockKg > 0
          ? (s.honeyStockKg * (s.honeyStockPriceKg || priceForHoneyType(s.honeyStockType)) + kg * newPrice) /
            (s.honeyStockKg + kg)
          : newPrice;
      s.honeyStockKg += kg;
      s.honeyStockType = s.honeyStockKg > kg && s.honeyStockType && s.honeyStockType !== newType
        ? "Miel toutes fleurs"
        : newType;
      s.waxKg += kg * 0.03; // cire d'opercules récupérée à l'extraction
      s.points += Math.round(kg * 2);
      s.harvestedTotalKg += kg;
      s.harvestCount += 1;
      s.biggestHarvestKg = Math.max(s.biggestHarvestKg, kg);
      const which = season === "printemps" ? "de printemps" : "d'été";
      return { ok: true, message: (equipmentOf(s).grilleReinePosee ? "Grille à reine en place : la reine est restée dans le corps, aucun couvain dans la hausse. " : "Sans grille à reine : tu as d'abord vérifié qu'il n'y avait ni reine ni couvain dans la hausse avant de récolter. ") + (((s.materiel ?? {}).chasseAbeilles ?? 0) > 0 ? "Chasse-abeilles posé la veille (12 à 18 h avant) : la hausse était presque vide d'abeilles, récolte en douceur. " : "Récolte au brossage, sans chasse-abeilles : plus de stress et d'agitation ; la prochaine fois, pose un chasse-abeilles la veille. ") + `Récolte ${which} : ${kg.toFixed(1)} kg de beau ${s.honeyStockType.toLowerCase()} operculé, extraits des hausses et mis en stock. Le miel du corps reste aux abeilles, comme il se doit.` };
    }
    case "diviser": {
      const gone = Math.round(s.workers * 0.4);
      removeWorkersFromCohorts(s, gone, 0.35);
      s.workers -= gone;
      for (const c of s.cohorts) c.count *= 0.6;
      s.honeyCorpsKg *= 0.7;
      s.pollenKg *= 0.7;
      let housing: Essaim["housing"] = "preparation";
      if ((s.spareRuchettes ?? 0) > 0) {
        s.spareRuchettes -= 1;
        housing = "ruchette";
      } else if ((s.spareHives ?? 0) > 0) {
        s.spareHives -= 1;
        housing = "ruche";
      }
      s.essaims.push({ workers: gone, queenRace: s.queenRace, createdDay: s.gameDay, housing });
      s.queenCellStartedDay = s.gameDay;
      s.queenless = true;
      s.flags.lastDivisionDay = s.gameDay;
      s.nextQueenRace = opts.race ?? s.queenRace;
      s.swarmPendingUntilDay = null;
      s.congestionDays = 0;
      s.divisionsDone += 1;
      s.points += 25;
      return { ok: true, message: `Division réussie : la vieille reine (${QUEEN_RACES[s.queenRace].label}) part avec un essaim d'environ ${gone.toLocaleString("fr-FR")} abeilles ${housing === "ruchette" ? "installé dans ta ruchette achetée" : housing === "ruche" ? "installé dans ta deuxième ruche" : "en préparation : achète une ruchette dans le porte-monnaie pour l'installer"}. Ici, une jeune reine ${QUEEN_RACES[s.nextQueenRace].label} naîtra dans 16 jours de jeu (+25 points).` };
    }
    case "laisserEssaimer": {
      const gone = Math.round(s.workers * 0.42);
      removeWorkersFromCohorts(s, gone, 0.35);
      s.workers -= gone;
      s.swarmPendingUntilDay = null;
      s.congestionDays = 0;
      s.queenless = true;
      if (s.queenCellStartedDay == null) s.queenCellStartedDay = s.gameDay - 8;
      swarmLeavesToTree(s, gone);
      return { ok: true, message: `L'essaim est parti avec la vieille reine et environ ${gone.toLocaleString("fr-FR")} abeilles : il est posé en grappe dans l'arbre, sur la vue extérieure. Tu as 2 jours de jeu pour le cueillir avec le bouton « Cueillir l'essaim », après il s'envolera définitivement : le compte à rebours tourne même page fermée, week-end compris, sans pause ni prolongation. Une jeune reine va naître des cellules royales dans la colonie mère, affaiblie comme en vrai.` };
    }
    case "cueillirEssaim": {
      const swarm = s.swarmInTree;
      if (!swarm) return { ok: false, message: "Aucun essaim posé dans l'arbre : trop tard, ou pas encore d'essaimage." };
      if (s.gameDay > swarm.expiresDay) {
        s.swarmInTree = null;
        return { ok: false, message: "Trop tard : l'essaim s'est envolé définitivement après 2 jours de jeu dans l'arbre." };
      }
      let housing: Essaim["housing"] = "preparation";
      if ((s.spareRuchettes ?? 0) > 0) { s.spareRuchettes -= 1; housing = "ruchette"; }
      else if ((s.spareHives ?? 0) > 0) { s.spareHives -= 1; housing = "ruche"; }
      s.essaims.push({ workers: swarm.workers, queenRace: swarm.queenRace, createdDay: s.gameDay, housing });
      s.swarmInTree = null;
      s.points += 20;
      return { ok: true, message: `Essaim cueilli en sécurité (+20 points) : tenue, ruchette sous la branche, secousse douce, les abeilles sont rentrées en battant le rappel et la vieille reine ${QUEEN_RACES[swarm.queenRace].label} est bien dedans (race héritée de la colonie mère). Environ ${swarm.workers.toLocaleString("fr-FR")} abeilles ${housing === "ruchette" ? "installées dans ta ruchette" : housing === "ruche" ? "installées dans ta ruche d'avance, au rucher" : "en préparation : achète une ruchette dans le porte-monnaie pour les installer"}. Nourris-les au sirop les premiers jours : un essaim cueilli n'a pas de réserves.` };
    }
    case "choisirRace": {
      const race = opts.race ?? "noire";
      if (s.raceChoiceDone !== true) {
        s.queenRace = race;
        s.raceChoiceDone = true;
        return {
          ok: true,
          message: `Race choisie pour cette colonie : ${QUEEN_RACES[race].label}. ${QUEEN_RACES[race].desc} Choix verrouillé pour cette reine, sans recommencer ta partie ; il ne changera qu'avec une nouvelle reine, à la division ou au remérage.`,
        };
      }
      s.nextQueenRace = race;
      return { ok: true, message: `La jeune reine en préparation sera une ${QUEEN_RACES[s.nextQueenRace].label} : ${QUEEN_RACES[s.nextQueenRace].desc}` };
    }
    case "signalerNidFrelons": {
      s.hornetNestReportedDay = s.gameDay;
      s.hornetNestTransferredDay = null;
      s.points += 5;
      return {
        ok: true,
        message: "Étape 2/4 : nid signalé à la mairie / au référent frelon (+5 points), jour 0 du signalement. La mairie transmettra au destructeur professionnel vers le jour 3, intervention vers le jour 14. Dans le jeu c'est gratuit ; en vrai, la prise en charge dépend de la commune. Ne t'approche pas du nid : piège et porte protègent la ruche.",
      };
    }
    case "poserPointEau": {
      if (gameModeOf(s) === "debutant") return { ok: false, message: "Le point d'eau fait partie de l'atelier intermédiaire et expert." };
      if (s.waterPoint) return { ok: true, message: "Le point d'eau est déjà posé près du rucher : bac peu profond avec flotteurs, les abeilles s'y posent sans se noyer." };
      s.waterPoint = true;
      s.points += 5;
      return { ok: true, message: "Point d'eau posé près du rucher : bac peu profond, flotteurs en liège, eau renouvelée. En canicule, les porteuses d'eau feront des trajets courts (+5 points)." };
    }
    case "ombragerRuche": {
      if (gameModeOf(s) === "debutant") return { ok: false, message: "L'ombrage fait partie de l'atelier intermédiaire et expert." };
      if (s.shadeNet) return { ok: true, message: "Le voile d'ombrage est déjà posé sur le toit, côté soleil de l'après-midi." };
      s.shadeNet = true;
      s.points += 5;
      return { ok: true, message: "Voile d'ombrage posé sur le toit : en pleine chaleur, la colonie ventile moins et garde ses butineuses pour le nectar (+5 points)." };
    }
    case "testerHygiene": {
      if (gameModeOf(s) !== "confirme") return { ok: false, message: "Le test d'hygiène est réservé au mode expert." };
      const last = (s.hygieneTests ?? [])[(s.hygieneTests ?? []).length - 1];
      if (last && s.gameDay - last.gameDay < 21) return { ok: false, message: `Test déjà fait le ${dateLabel(last.gameDay)} (${last.cleanedPercent} % nettoyé en 24 h). Laisse passer environ 3 semaines de jeu avant de recommencer, comme en vrai.` };
      if (s.workers < 500) return { ok: false, message: "Colonie trop petite pour un test d'hygiène fiable : il faut au moins quelques centaines d'ouvrières et du couvain operculé." };
      const base = s.queenRace === "buckfast" ? 62 : 55;
      const cleaned = Math.max(15, Math.min(98, Math.round(base + hash01(Math.floor(s.gameDay) + 4242) * 35 - varroaPercent(s) * 2)));
      s.hygieneTests = [...(s.hygieneTests ?? []), { gameDay: s.gameDay, cleanedPercent: cleaned }];
      s.points += 8;
      return { ok: true, message: `Test d'hygiène : carré de couvain operculé témoin percé, résultat du carré témoin (24 h de nettoyage, résumé tout de suite dans le jeu) : ${cleaned} % nettoyé. ${cleaned >= 80 ? "Colonie très hygiénique, bon repère de sélection." : cleaned >= 50 ? "Hygiène moyenne, à refaire plus tard dans la saison." : "Nettoyage lent : surveille les maladies, reine à ne pas multiplier en priorité."} (+8 points)` };
    }
    case "lirePlancheEnvol": {
      if (gameModeOf(s) === "debutant") return { ok: false, message: "Observer l'entrée sans ouvrir fait partie de l'atelier intermédiaire et expert." };
      s.exteriorReads = (s.exteriorReads ?? 0) + 1;
      if (s.exteriorReads === 1) s.points += 5;
      // Le détail de l'observation vit dans atelier.exterior.lines et
      // s'affiche dans le bloc Atelier : le message (et le journal) restent
      // courts, sans répéter les mêmes lignes par-dessus.
      return {
        ok: true,
        message: s.exteriorReads === 1
          ? "Observation de l'entrée faite sans ouvrir (+5 points)."
          : "Observation de l'entrée mise à jour, sans ouvrir.",
      };
    }
    case "missionHiver": {
      return doWinterMission(s, opts.item ?? "");
    }
    case "planterFleurs": {
      s.flowerPatches += 1;
      s.lastPlantDay = s.gameDay;
      s.points += 5;
      return { ok: true, message: `Massif mellifère n°${s.flowerPatches} planté autour du rucher : les butineuses auront plus de fleurs à portée d'ailes (+5 points).` };
    }
    case "transhumer": {
      const dest = opts.destination ?? "rucher";
      if (dest === s.location) return { ok: false, message: "La ruche est déjà à cet emplacement." };
      s.location = dest;
      s.travelUntilDay = s.gameDay + 1;
      s.flags.transhumanceDone = 1;
      const names: Record<LocationId, string> = {
        rucher: s.apiaryName ?? "Mon rucher", colza: "les colzas", acacia: "les acacias", chataignier: "les châtaigniers",
      };
      return { ok: true, message: `Transhumance : la ruche part vers ${names[dest]}. Trajet d'1 jour de jeu, sans butinage, puis les abeilles découvriront le nouvel emplacement.` };
    }
    case "recolterPollen": {
      s.lastPollenTrapDay = s.gameDay;
      const taken = Math.min(s.pollenKg * 0.3, 0.2);
      s.pollenKg -= taken;
      s.pollenStockG += taken * 1000;
      s.points += 5;
      return { ok: true, message: `Trappe à pollen : ${Math.round(taken * 1000)} g de pelotes récoltées, le reste nourrit le couvain (+5 points).` };
    }
    case "fabriquerBougies": {
      s.waxKg -= 0.2;
      s.candles += 2;
      s.points += 5;
      return { ok: true, message: `Deux bougies en cire d'abeille coulées. Stock : ${s.candles} bougie(s) (+5 points).` };
    }
    case "lancerHydromel": {
      s.honeyStockKg -= 1;
      s.hydromelLiters += 3;
      s.hydromelReady = false;
      s.hydromelReadyDay = s.gameDay + 60;
      return { ok: true, message: "Hydromel lancé : 1 kg de miel, de l'eau, et environ 2 mois de jeu de fermentation pour 3 litres." };
    }
    case "reduireEntree": {
      s.entranceReduced = !s.entranceReduced;
      // Points une seule fois : à la première pose de la porte.
      const premierePose = s.entranceReduced && !s.entranceDoorOwned;
      if (s.entranceReduced) s.entranceDoorOwned = true;
      if (premierePose) s.points += 3;
      return {
        ok: true,
        message: s.entranceReduced
          ? "Porte anti-frelon posée : les gardiennes défendent une entrée réduite, les frelons peinent à s'y poster." + (premierePose ? " (+3 points)" : "")
          : "Porte anti-frelon retirée : l'entrée est de nouveau grande ouverte pour le trafic.",
      };
    }
    case "livrerCommande": {
      const idx = s.orders.findIndex((o) => o.id === opts.orderId);
      const order = idx >= 0 ? s.orders[idx] : s.orders[0];
      if (!order) return { ok: false, message: "Cette commande n'existe plus." };
      if (order.kind === "miel" && s.honeyStockKg < order.qty * 0.25)
        return { ok: false, message: `Pas assez de miel en stock : il faut ${(order.qty * 0.25).toFixed(2)} kg pour ${order.qty} pots.` };
      if (order.kind === "bougies" && s.candles < order.qty)
        return { ok: false, message: `Pas assez de bougies en stock : il en faut ${order.qty}.` };
      if (order.kind === "miel") s.honeyStockKg -= order.qty * 0.25;
      else s.candles -= order.qty;
      s.orders = s.orders.filter((o) => o.id !== order.id);
      s.ordersDelivered += 1;
      s.points += order.rewardPoints;
      const rewardCents = Math.round(
        (order.rewardEuros ??
          (order.kind === "bougies"
            ? (order.qty * PRICES.bougieVente) / 100
            : (order.qty * (s.honeyStockPriceKg || priceForHoneyType(s.honeyStockType))) / 4)) * 100,
      );
      recordMoney(s, `Commande de ${order.client}`, rewardCents);
      return { ok: true, message: `Commande livrée à ${order.client} : ${order.qty} ${order.kind === "miel" ? "pots de miel" : "bougies"}, payés ${euros(rewardCents)} dans ton porte-monnaie (solde : ${euros(s.moneyCents)}), plus ${order.rewardPoints} points d'apiculteur.` };
    }
    case "vendreMiel":
    case "vendreBougies":
    case "vendrePollen":
    case "vendrePropolis":
    case "vendreHydromel": {
      const sale = saleFor(s, type);
      if (type === "vendreMiel") s.honeyStockKg -= Math.floor(s.honeyStockKg / 0.25) * 0.25;
      else if (type === "vendreBougies") s.candles = 0;
      else if (type === "vendrePollen") s.pollenStockG -= Math.floor(s.pollenStockG / 100) * 100;
      else if (type === "vendrePropolis") s.propolisG -= Math.floor(s.propolisG / 50) * 50;
      else {
        s.hydromelLiters -= Math.floor(s.hydromelLiters);
        if (s.hydromelLiters < 1) s.hydromelReady = false;
      }
      recordMoney(s, sale.label, sale.cents);
      return { ok: true, message: `${sale.label} au marché : +${euros(sale.cents)} dans ton porte-monnaie (solde : ${euros(s.moneyCents)}).` };
    }
    case "emprunter": {
      s.loanDebtCents = LOAN_REPAY_CENTS;
      recordMoney(s, "Prêt de la coopérative", LOAN_CENTS, false);
      return { ok: true, message: `La coopérative te prête ${euros(LOAN_CENTS)} : porte-monnaie à ${euros(s.moneyCents)}. À rembourser ${euros(LOAN_REPAY_CENTS)} quand tu pourras, depuis le bloc Porte-monnaie.` };
    }
    case "rembourserPret": {
      const debt = s.loanDebtCents;
      s.loanDebtCents = 0;
      return { ok: true, message: `Prêt remboursé à la coopérative : ${euros(debt)}. Tu ne dois plus rien.` };
    }
    case "acheterRuchette":
    case "acheterRuche": {
      const isRuchette = type === "acheterRuchette";
      // À chaque ruche ajoutée, choix immédiat de sa race, en libre choix.
      if (!isRuchette && !opts.race) {
        return { ok: false, message: "Choisis d'abord la race de cette nouvelle ruche : abeille noire ou Buckfast. Libre choix par ruche, sans quota, mais choix immédiat avant de l'ajouter." };
      }
      const waiting = s.essaims.find((e) => (e.housing ?? "preparation") === "preparation");
      if (waiting) {
        waiting.housing = isRuchette ? "ruchette" : "ruche";
        if (!isRuchette && opts.race) waiting.queenRace = opts.race;
        return { ok: true, message: `${isRuchette ? "Ruchette" : `Ruche Dadant ${opts.race === "buckfast" ? "Buckfast" : "abeille noire"}`} achetée : ton essaim en préparation y est installé et grandit sous tes yeux. La gestion complète de plusieurs ruches arrive ensuite.` };
      }
      if (isRuchette) s.spareRuchettes = (s.spareRuchettes ?? 0) + 1;
      else {
        s.spareHives = (s.spareHives ?? 0) + 1;
        s.spareHiveRaces = [...(s.spareHiveRaces ?? []), opts.race ?? "noire"];
      }
      return { ok: true, message: `${isRuchette ? "Ruchette" : `Ruche Dadant complète ${opts.race === "buckfast" ? "Buckfast" : "abeille noire"}`} achetée et rangée au rucher : elle attendra ton prochain essaim de division. La gestion complète de plusieurs ruches arrive ensuite.` };
    }
    case "acheterMateriel": {
      const item = MAGASIN.find((m) => m.id === opts.item);
      if (!item) return { ok: false, message: "Article inconnu au magasin." };
      const price = gameModeOf(s) === "debutant" ? Math.round(item.priceCents / 2) : item.priceCents;
      if ((s.moneyCents ?? 0) < price) return { ok: false, message: `Pas assez d'argent : il faut ${euros(price)}, tu as ${euros(s.moneyCents ?? 0)}. Vends au Marché ou demande le prêt coopératif.` };
      // Consommables vendus par lot : granulés = 10 doses de visite,
      // langes = lot de 5. Le stock compte les doses restantes.
      const qty = item.id === "granules" ? 10 : item.id === "lange" ? 5 : 1;
      s.materiel = { ...(s.materiel ?? {}), [item.id]: ((s.materiel ?? {})[item.id] ?? 0) + qty };
      recordMoney(s, item.label, -price);
      // Acheter un fond ou un nourrisseur l'installe sur la ruche ;
      // l'ancien reste en stock, rangé au rucher.
      let installNote = " Rangé au rucher, visible dans « Mon stock — mes achats ».";
      if (item.id === "fondPlastique" || item.id === "fondBois") {
        const t = item.id === "fondBois" ? "bois" as const : "plastique" as const;
        s.equipment = { ...(s.equipment ?? {}), fondType: t };
        installNote = ` Installé sous la ruche : ${fondLabel(t).toLowerCase()}. L'ancien fond reste rangé au rucher.`;
      } else if (item.id === "nourrisseurPlastique" || item.id === "nourrisseurBois") {
        const t = item.id === "nourrisseurBois" ? "bois" as const : "plastique" as const;
        s.equipment = { ...(s.equipment ?? {}), nourrisseurType: t };
        installNote = ` Installé sur la ruche : ${nourrisseurLabel(t).toLowerCase()}. L'ancien nourrisseur reste rangé au rucher.`;
      } else if (item.id === "corpsVitre") {
        s.equipment = { ...(s.equipment ?? {}), corpsVitre: true, voletsOuverts: false };
        installNote = " Installé sur la ruche, volets isolants fermés : ouvre-les dans « Dans la ruche » (Aperçu) pour observer les deux cadres de rive sans ouvrir ni enfumer, puis referme-les après l'observation.";
      } else if (item.id === "hausseVitree") {
        s.equipment = { ...(s.equipment ?? {}), hausseVitree: true };
        s.ownedHausses = (s.ownedHausses ?? s.hausses) + 1;
        installNote = s.hausses > 0
          ? " C'est la hausse vitrée de la ruche : ouvre les volets dans « Dans la ruche » (Aperçu) pour voir ses cadres de rive se remplir et s'operculer, sans ouvrir ni enfumer."
          : " Rangée au rucher comme une hausse de plus : pose-la avec le geste « Poser une hausse » quand la colonie sera forte, puis observe ses cadres de rive par la vitre.";
      } else if (item.id === "granules") {
        installNote = ` Stock : ${s.materiel.granules} dose(s) de granulés, 1 dose par visite enfumée.`;
      } else if (item.id === "plaqueFond") {
        installNote = " Pose-la ou retire-la avec le geste « Plaque de fond » dans Gestes, selon la saison.";
      }
      return { ok: true, message: `${item.label} acheté au magasin.${installNote} (−${euros(price)}, porte-monnaie : ${euros(s.moneyCents)}.)` };
    }
    case "basculerPlaqueFond": {
      if (((s.materiel ?? {}).plaqueFond ?? 0) <= 0) {
        return { ok: false, message: "Pas de plaque de fond en stock : achète-la d'abord au Magasin (9 €)." };
      }
      const pose = !equipmentOf(s).plaquePosee;
      s.equipment = { ...(s.equipment ?? {}), plaquePosee: pose };
      return { ok: true, message: pose
        ? `Plaque de fond posée sous la ruche. ${plaqueAdvice(s)}`
        : `Plaque de fond retirée et rangée au rucher. ${plaqueAdvice(s)}` };
    }
    case "basculerGrilleReine": {
      if (((s.materiel ?? {}).grilleReine ?? 0) <= 0) {
        return { ok: false, message: "Pas de grille à reine en stock : achète-la d'abord au Magasin (9 €)." };
      }
      const pose = !equipmentOf(s).grilleReinePosee;
      s.equipment = { ...(s.equipment ?? {}), grilleReinePosee: pose };
      return { ok: true, message: pose
        ? "Grille à reine posée entre le corps et la hausse : la reine ne peut plus monter pondre, donc pas de reine ni de couvain dans la hausse. Récolte propre, chasse-abeilles sans souci."
        : "Grille à reine retirée et rangée. Attention : sans grille, la reine peut monter pondre dans la hausse ; vérifie reine et couvain avant de poser le chasse-abeilles ou de récolter." };
    }
    case "basculerVolets": {
      const eq = equipmentOf(s);
      if (!eq.corpsVitre && !eq.hausseVitree) {
        return { ok: false, message: "Pas encore de vitre sur la ruche : achète le corps vitré (95 €) ou la hausse vitrée (65 €) au Magasin, volets isolants inclus." };
      }
      const ouverts = !eq.voletsOuverts;
      s.equipment = { ...(s.equipment ?? {}), voletsOuverts: ouverts };
      if (ouverts) s.flags.vitreObserve = (s.flags.vitreObserve ?? 0) + 1;
      return { ok: true, message: ouverts
        ? `Volets ouverts : tu observes les cadres de rive par la vitre, sans ouvrir la ruche et sans enfumer, les abeilles continuent leur vie. ${vitreAdvice(s)}`
        : `Volets isolants refermés : les abeilles retrouvent le noir et la chaleur de la ruche. ${vitreAdvice(s)}` };
    }
    case "acheterEnfumoir": {
      s.smokerOwned = true;
      return { ok: true, message: "Enfumoir acheté pour cette colonie : il te servira avant chaque visite. Fumée froide et blanche, jamais de flamme." };
    }
    case "compterVarroaSucre":
    case "compterVarroaLange": {
      const sucre = type === "compterVarroaSucre";
      const truePer100 = varroaPercent(s);
      const eqCount = equipmentOf(s);
      // Lange : plaque posée + tiroir = chute bien récupérée, mesure
      // resserrée ; sans plaque, des varroas se perdent, mesure floue.
      const langeSpread = eqCount.plaquePosee ? (eqCount.fondType === "plastique" ? 0.3 : 0.4) : 0.6;
      const noise = sucre
        ? 0.85 + hash01(Math.floor(s.gameDay) * 13 + 101) * 0.3
        : 1 - langeSpread / 2 + hash01(Math.floor(s.gameDay) * 17 + 202) * langeSpread;
      const per100 = Math.round(truePer100 * noise * 10) / 10;
      const season = seasonOf(dayOfYear(s.gameDay));
      const advice = varroaAdvice(per100, season, s.hausses);
      s.varroaCounts = [...(s.varroaCounts ?? []), {
        gameDay: s.gameDay, dateLabel: dateLabel(s.gameDay),
        method: sucre ? "sucre glace" as const : "chute naturelle (lange)" as const,
        per100, season, advice,
      }].slice(-40);
      s.lastVarroaCountDay = s.gameDay;
      s.points += 3;
      const equipNote = sucre ? "" : eqCount.plaquePosee
        ? ` Plaque posée sous le ${fondLabel(eqCount.fondType).toLowerCase()} : comptage plus fiable.`
        : " Sans plaque posée, des varroas se perdent : comptage moins précis.";
      return { ok: true, message: `Comptage varroa (${sucre ? "sucre glace, les abeilles de l'échantillon survivent" : "chute naturelle sur lange, sans ouvrir"}) : environ ${per100.toString().replace(".", ",")} varroa(s) pour 100 abeilles (+3 points).${equipNote} ${advice} La courbe est dans Santé de la colonie.` };
    }
    case "ouvrirVisite": {
      if (((s.materiel ?? {}).granules ?? 0) <= 0) {
        return { ok: false, message: "Pas de granulés pour l'enfumoir : sans combustible, pas d'enfumage, et on n'ouvre jamais sans enfumer. Achète un sachet de granulés au Magasin (8 €, 10 visites)." };
      }
      s.materiel = { ...(s.materiel ?? {}), granules: ((s.materiel ?? {}).granules ?? 0) - 1 };
      const rhythm = visitRhythm(s);
      const tooSoon = rhythm.status === "trop-tot";
      if (tooSoon) {
        // Visites trop fréquentes : stress, couvain refroidi, ponte ralentie.
        // Petit effet visible et expliqué, jamais de punition cachée.
        for (const c of s.cohorts) { const age = s.gameDay - c.laidDay; if (age >= 3 && age < 9) c.count *= 0.99; }
      }
      const minutes = raceVisitMinutes(s);
      s.visitUntilMs = Date.now() + minutes * 60 * 1000;
      s.queenSeenVisit = false;
      s.flags.framesObserved = 1;
      s.flags.visitsDone = (s.flags.visitsDone ?? 0) + 1;
      const broodNow = broodCounts(s);
      s.visitLog = [...(s.visitLog ?? []), {
        gameDay: s.gameDay, dateLabel: dateLabel(s.gameDay),
        framesBees: Math.round(Math.min(10, s.workers / 2750) * 10) / 10,
        brood: Math.round(broodNow.total),
        reservesKg: Math.round((s.honeyCorpsKg + s.nectarKg) * 10) / 10,
        eggsSeen: broodNow.eggs > 0 && !s.queenless,
        queenSeen: false, // à cocher par l'apiculteur pendant la visite, dans le carnet
        queenCells: s.queenCellStartedDay != null || s.swarmPendingUntilDay != null,
        mood: tooSoon ? "stressée, visite trop rapprochée de la précédente" : s.queenRace === "buckfast" ? "calme sur les cadres (Buckfast)" : "nerveuse, court sur les cadres (abeille noire)",
        gesture: "visite enfumée, cadres observés",
      }].slice(-30);
      return {
        ok: true,
        message: s.queenRace === "buckfast"
          ? `Couvre-cadres soulevé doucement après l'enfumage : les Buckfast restent calmes sur les cadres, gorgées de miel. Visite de ${minutes} minutes, puis on referme. Fiche de visite notée automatiquement dans Santé de la colonie.`
          : `Couvre-cadres soulevé doucement après l'enfumage : les abeilles noires sont plus nerveuses et courent sur les cadres, gestes lents. Visite de ${minutes} minutes, puis on referme. Fiche de visite notée automatiquement dans Santé de la colonie.`,
      };
    }
    case "cocherReineVue": {
      if ((s.visitUntilMs ?? 0) <= Date.now()) {
        return { ok: false, message: "La visite est terminée : la case « reine aperçue » se coche pendant la visite, cadres ouverts." };
      }
      s.queenSeenVisit = !(s.queenSeenVisit ?? false);
      const log = s.visitLog ?? [];
      if (log.length > 0) {
        const last = log[log.length - 1];
        if (last) last.queenSeen = s.queenSeenVisit;
        s.visitLog = log;
      }
      return {
        ok: true,
        message: s.queenSeenVisit
          ? "👑 Reine aperçue : case cochée dans la fiche de visite du carnet. Bien vu, elle marche sur les faces des cadres du nid à couvain."
          : "Case « reine aperçue » décochée dans la fiche de visite. Pas grave : des œufs frais suffisent à prouver qu'elle pond.",
      };
    }
    case "refermerVisite": {
      s.visitUntilMs = 0;
      return { ok: true, message: "Ruche refermée en douceur. Pour rouvrir, il faudra refaire l'enfumage, comme en vrai." };
    }
    case "repondreQuiz": {
      const quiz = QUIZ.find((q) => q.id === opts.quizId);
      if (!quiz) return { ok: false, message: "Question introuvable." };
      if (!quizUnlocked(s, quiz)) {
        return { ok: false, message: `🔒 Question encore verrouillée. ${unlockHintOf(s, "question", quiz.id, quizLevelOf(quiz))} Ta progression reste gardée.` };
      }
      s.quizDone ??= [];
      if (s.quizDone.includes(quiz.id)) {
        return { ok: true, message: `Question déjà réussie. ${quiz.explain}` };
      }
      if (opts.choice === quiz.answer) {
        s.quizDone.push(quiz.id);
        s.points += 3;
        return { ok: true, message: `Bonne réponse, +3 points d'apiculteur ! ${quiz.explain}` };
      }
      return { ok: false, message: `Mauvaise réponse — essaie encore. Indice : ${quiz.hint} Aucun point perdu.` };
    }
    case "repondreDiagnostic": {
      const diag = DIAGNOSTICS.find((d) => d.id === opts.quizId);
      if (!diag) return { ok: false, message: "Cas introuvable." };
      if (!diagnosticUnlocked(s, diag)) {
        return { ok: false, message: `🔒 Cas encore verrouillé. ${unlockHintOf(s, "cas", diag.id, diagnosticLevelOf(diag))} Tes cas déjà réussis restent réussis.` };
      }
      s.diagDone ??= [];
      const diagDone = s.diagDone;
      const already = diagDone.includes(diag.id);
      if (opts.choice === diag.answer) {
        if (already) return { ok: true, message: `Encore juste, bravo, l'œil est bon ! ${diag.explain} ${diag.gesture}` };
        diagDone.push(diag.id);
        s.points += 3;
        const level = diagnosticLevelOf(diag);
        const levelCases = DIAGNOSTICS.filter((d) => diagnosticLevelOf(d) === level);
        const levelDone = levelCases.every((d) => diagDone.includes(d.id));
        const levelInfo = DIAGNOSTIC_LEVELS.find((l) => l.id === level);
        const badge = DIAGNOSTICS.every((d) => diagDone.includes(d.id))
          ? ` Badge final « Œil expert » débloqué : ${DIAGNOSTICS.length} cas sur ${DIAGNOSTICS.length} !`
          : levelDone && levelInfo
            ? ` Badge « ${levelInfo.badge} » débloqué : niveau ${levelInfo.label.toLowerCase()} terminé !`
            : "";
        return { ok: true, message: `Bonne observation, +3 points d'apiculteur ! ${diag.explain} ${diag.gesture}${badge}` };
      }
      return { ok: false, message: `Mauvaise réponse — essaie encore. Indice : ${diag.hint} Aucun point perdu, regarde encore le dessin.` };
    }
    case "lireLecon": {
      const lesson = LESSONS.find((l) => l.id === opts.lessonId)
        ?? LESSONS.find((l) => l.id === currentLesson(s, Date.now())?.id);
      if (!lesson) return { ok: false, message: "Pas de leçon à lire pour le moment." };
      if (!lessonUnlocked(s, lesson)) {
        return { ok: false, message: `🔒 Fiche encore verrouillée : « ${lesson.title} ». ${unlockHintOf(s, "lecon", lesson.id, lessonLevelOf(lesson))} Tes fiches déjà lues restent ouvertes.` };
      }
      const id = lesson.id;
      if ((s.lessonsRead ?? []).includes(id)) {
        return { ok: true, message: `Leçon déjà dans ton encyclopédie : « ${lesson.title} ». Tu peux la relire dans l'encyclopédie.` };
      }
      s.lessonsRead = [...(s.lessonsRead ?? []), id];
      s.lastLessonReadMs = Date.now();
      if (s.tutorialEnabled !== false) s.points += lesson.points;
      const available = LESSONS.filter((l) => levelOpen(s, lessonLevelOf(l)));
      const readCount = available.filter((l) => s.lessonsRead?.includes(l.id)).length;
      return { ok: true, message: `Compris ! Leçon rangée dans ton encyclopédie, niveau ${levelLabelOf(lessonLevelOf(lesson))} (${readCount}/${available.length} leçons du niveau ouvert), +${lesson.points} points d'apiculteur. Tu pourras la relire dans l'encyclopédie.` };
    }
  }
}


// ---------- Diagnostics visuels : l'œil de l'apiculteur ----------
// Observer un dessin, choisir ce qu'on voit, comprendre, retenir le bon
// geste. Sans punition, rejouable, +3 points une seule fois par cas et par
// colonie. Faits apicoles documentés, français simple.

export type DiagnosticLevel = "debutant" | "intermediaire" | "confirme";

export interface Diagnostic {
  id: string;
  level?: DiagnosticLevel;
  title: string;
  question: string;
  choices: string[];
  answer: number;
  hint: string; // indice après une mauvaise réponse, sans révéler la solution
  explain: string; // ce qu'on voit, dit simplement
  gesture: string; // le bon geste
  lessonId: string;
  lessonTitle: string;
}

export const DIAGNOSTICS: Diagnostic[] = [
  {
    id: "couvain-sain",
    title: "Un cadre de couvain",
    question: "Tu soulèves un cadre du centre : une belle plaque régulière et compacte, des œufs, des larves blanches, des alvéoles operculées bien serrées, du pollen coloré autour et du miel en haut. Qu'est-ce que ça te dit ?",
    choices: [
      "La colonie va bien : couvain sain, et les œufs montrent que la reine pondait il y a moins de 3 jours",
      "La reine est morte : il faut en acheter une vite",
      "Il y a trop de miel : il faut récolter ce cadre",
    ],
    answer: 0,
    hint: "Regarde l'ensemble du cadre : plaque régulière, couvain ouvert, couvain operculé, pollen autour et miel en haut. Les œufs donnent aussi une date récente de ponte.",
    explain: "C’est un cadre de couvain sain : plaque compacte et régulière, couvain ouvert (œufs et larves), couvain operculé (prénymphes et nymphes), pollen en anneau autour pour nourrir les larves, miel en couronne en haut et dans les coins. La présence d’œufs est une très bonne nouvelle : un œuf reste œuf 3 jours, donc la reine pondait il y a moins de 3 jours, même si tu ne la vois pas.",
    gesture: "Bon geste : admirer, refermer en douceur, noter la date. On ne récolte jamais le miel du corps : il reste aux abeilles.",
    lessonId: "ponte-couvain",
    lessonTitle: "De l’œuf à l’abeille : larve, nymphe, imago",
  },
  {
    id: "cellule-royale",
    title: "Une longue cellule en cacahuète",
    question: "En bas d'un cadre, tu vois une longue cellule allongée, en forme de cacahuète, qui pend vers le bas. Qu'est-ce que c'est, et que faut-il en penser ?",
    choices: [
      "Une cellule de faux-bourdon : on l'écrase",
      "Une cellule royale : une future reine grandit dedans, essaimage ou remérage possible",
      "Un début de rayon de miel : on le laisse pour la récolte",
    ],
    answer: 1,
    hint: "La forme compte beaucoup : une longue cellule allongée qui pend vers le bas n'est ni une cellule de mâle ordinaire ni un rayon de miel.",
    explain: "C'est une cellule royale : allongée comme une cacahuète, souvent en bas ou au bord du cadre. Une reine y grandit en 16 jours. Selon la saison et l'état de la colonie, elle annonce un essaimage possible ou un remérage, quand les abeilles remplacent leur reine. Une seule cellule ne dit pas tout : il faut regarder la colonie entière, la ponte, la place et la saison.",
    gesture: "Bon geste : ne pas la détruire sans comprendre. Noter la date, regarder les autres cadres, et préparer une division si c'est la saison de l'essaimage et que la colonie est forte et à l'étroit.",
    lessonId: "essaimage-division",
    lessonTitle: "Essaimage et division",
  },
  {
    id: "couvain-mosaique",
    title: "Un couvain plein de trous",
    question: "La plaque de couvain operculé est criblée de trous : des alvéoles vides au milieu, des œufs, des larves et des operculés mélangés n'importe comment. Que faut-il conclure ?",
    choices: [
      "C'est sûr : la reine est vieille, il faut la changer tout de suite",
      "C'est normal en plein été, rien à regarder",
      "C'est un signe d'alerte, pas un diagnostic : plusieurs causes possibles, il faut regarder de près avant de conclure",
    ],
    answer: 2,
    hint: "Un même aspect peut avoir plusieurs causes. Avant de conclure, il faut regarder le contenu des cellules, le varroa, le pollen et l'état général.",
    explain: "On appelle ça un couvain en mosaïque. C'est un symptôme, pas un diagnostic : reine vieillissante qui pond mal, varroa dont les abeilles nettoient les cellules, manque de pollen, maladie, ou génétique de la reine peuvent donner le même aspect. Conclure trop vite, par exemple changer la reine, peut passer à côté du vrai problème.",
    gesture: "Bon geste : regarder le contenu des cellules et l'état des opercules, compter le varroa, vérifier les réserves de pollen, noter et surveiller. On décide ensuite, en connaissance de cause.",
    lessonId: "varroa",
    lessonTitle: "Le varroa, l'ennemi caché",
  },
  {
    id: "ailes-deformees",
    title: "Des abeilles aux ailes froissées",
    question: "Devant la ruche, plusieurs jeunes abeilles marchent avec des ailes déformées, froissées, incapables de voler. Qu'est-ce que ça annonce ?",
    choices: [
      "Elles sont juste fatiguées, ça va passer",
      "Alerte forte : infestation de varroa avancée, avec le virus des ailes déformées",
      "C'est le frelon asiatique qui les a mordues",
    ],
    answer: 1,
    hint: "Des ailes froissées chez de jeunes abeilles qui ne volent pas sont un signal d'alerte sanitaire, pas une simple fatigue.",
    explain: "Les ailes déformées et froissées sont le signe d'un virus transmis par le varroa quand l'infestation est déjà forte. Ces abeilles ne voleront pas et vivront peu de temps. Quand on voit ça, le varroa a déjà fait beaucoup de dégâts dans le couvain : il ne faut pas attendre.",
    gesture: "Bon geste : compter le varroa tout de suite, traiter selon la saison avec un produit autorisé, en respectant les délais et sans hausses de récolte en place. La prévention, c'est traiter à temps, après la récolte en fin d'été.",
    lessonId: "varroa",
    lessonTitle: "Le varroa, l'ennemi caché",
  },
  {
    id: "fondatrice-frelon",
    title: "Un gros insecte solitaire au printemps",
    question: "Au printemps, un gros insecte sombre butine seul : thorax noir velouté, abdomen surtout noir avec une large bande orangée, bout des pattes jaune, face orangée. Qui est-ce ?",
    choices: [
      "Un frelon européen : roux et jaune, pattes brunes, à laisser tranquille",
      "Une guêpe : rayée jaune et noir, bien plus petite",
      "Une fondatrice de frelon asiatique : elle cherche un endroit pour fonder un nid",
    ],
    answer: 2,
    hint: "Ce sont les couleurs qui parlent : thorax, bande sur l'abdomen, bout des pattes et face. La taille seule ne suffit pas.",
    explain: "C'est une fondatrice de frelon asiatique : thorax noir velouté, une seule large bande orangée sur l'abdomen sombre, bout des pattes jaune, face orangée. Le frelon européen est plus roux et jaune, avec les pattes brunes ; la guêpe est rayée jaune et noir et bien plus petite. Attention : la taille seule ne suffit pas pour reconnaître, ce sont les couleurs qui parlent.",
    gesture: "Bon geste : au printemps, c'est le moment du piégeage des fondatrices, avec un piège sélectif à 2 blocs posé près de la ruche, jamais une bouteille qui noie tout. Une fondatrice capturée, c'est un nid de moins en été.",
    lessonId: "frelon",
    lessonTitle: "Frelon asiatique : piéger et protéger",
  },
  {
    id: "opercules-suspects",
    title: "Des opercules affaissés et percés",
    question: "Sur un cadre, des opercules sont affaissés, foncés, percés de petits trous, et le couvain dessous n’a pas l’air normal. Il y a une odeur inhabituelle. Que faut-il faire ?",
    choices: [
      "Suspicion grave, type loque américaine : fermer, ne rien déplacer, photos, et contacter les services compétents",
      "Enlever le cadre et le mettre dans une autre ruche plus forte",
      "Nourrir au sirop, ça va se régler tout seul",
    ],
    answer: 0,
    hint: "Opercules affaissés et percés, couvain anormal et odeur inhabituelle : pense danger sanitaire, ne déplace rien et demande un avis compétent.",
    explain: "Des opercules affaissés, foncés et percés, un couvain anormal sous les opercules et une odeur inhabituelle font penser à une maladie grave du couvain, comme la loque américaine. On ne conclut pas seul : le diagnostic de certitude se fait en laboratoire. En attendant, la maladie peut se transmettre par les cadres, le miel et les outils.",
    gesture: "Bon geste : refermer la ruche, ne déplacer ni cadres ni miel, ne pas visiter les autres ruches avec les mêmes outils sans les désinfecter, prendre des photos, et contacter le groupement de défense sanitaire, un vétérinaire ou la DDPP selon la conduite locale.",
    lessonId: "organisation-ruche",
    lessonTitle: "Comment la ruche est organisée",
  },
  {
    id: "miel-opercule-nectar", level: "debutant",
    title: "Miel fermé ou nectar brillant ?",
    question: "Sur un cadre de hausse, une partie est fermée par une cire claire et mate ; à côté, des alvéoles ouvertes brillent et le liquide coule quand on secoue doucement. Que faut-il récolter ?",
    choices: [
      "Tout, le brillant est le plus mûr",
      "Surtout la partie operculée : le nectar ouvert n'est pas encore mûr et peut fermenter",
      "Rien, un cadre de hausse ne se récolte jamais",
    ],
    answer: 1,
    hint: "Les abeilles ferment le miel quand il est assez sec. Le liquide brillant en cellule ouverte est encore du nectar.",
    explain: "Le miel operculé est fermé par une fine cire claire : les abeilles l'ont ventilé et séché. Le nectar en cellules ouvertes brille et coule : il contient encore trop d'eau. On récolte des cadres operculés aux trois quarts au moins, sinon le miel peut fermenter.",
    gesture: "Bon geste : attendre l'operculation, secouer très doucement au-dessus de la ruche pour vérifier que ça ne coule pas, et ne récolter que les hausses.",
    lessonId: "recolter-operculé", lessonTitle: "Récolter seulement le miel operculé",
  },
  {
    id: "pollen-pain-abeille", level: "debutant",
    title: "Des cellules colorées autour du couvain",
    question: "Autour du couvain, des alvéoles sont remplies de masses mates orange, jaune et verdâtre, tassées comme une pâte. Qu'est-ce que c'est ?",
    choices: [
      "Du pain d'abeille : pollen stocké pour nourrir les larves",
      "Du miel de toutes les couleurs, prêt à récolter",
      "Une maladie du couvain",
    ],
    answer: 0,
    hint: "Regarde la place : autour du couvain, là où les nourrices en ont besoin.",
    explain: "C'est du pain d'abeille : du pollen rapporté en pelotes, tassé dans les alvéoles et fermenté légèrement. Il apporte les protéines aux larves et aux jeunes abeilles. Sa place normale est en anneau autour du couvain, sous la couronne de miel.",
    gesture: "Bon geste : laisser ce pollen à la colonie, surtout au printemps. Un pollen varié autour du couvain est un bon signe.",
    lessonId: "nectar-pollen-miel", lessonTitle: "Nectar, pollen et miel : qui sert à quoi",
  },
  {
    id: "propolis", level: "debutant",
    title: "Une matière brune et collante",
    question: "Les cadres collent au corps, les fissures sont bouchées par une matière brune, résineuse, qui sent bon quand on la chauffe dans la main. Qu'est-ce que c'est ?",
    choices: [
      "De la propolis : les abeilles colmatent et protègent leur ruche",
      "Du miel brûlé",
      "Des excréments de fausse teigne",
    ],
    answer: 0,
    hint: "Les abeilles récoltent des résines sur les bourgeons et s'en servent comme ciment sanitaire.",
    explain: "C'est de la propolis, faite de résines de bourgeons. Les abeilles bouchent les fissures, réduisent l'entrée, collent les cadres et tapissent l'intérieur : c'est un ciment et un bouclier sanitaire. Certaines races en mettent beaucoup, d'autres peu.",
    gesture: "Bon geste : décoller les cadres doucement au lève-cadre, sans forcer. On peut récolter un peu de propolis propre, sans affaiblir la protection de la ruche.",
    lessonId: "fleurs-races-produits", lessonTitle: "Fleurs, races et produits de la ruche",
  },
  {
    id: "essaim-pose", level: "debutant",
    title: "Une grappe sur une branche",
    question: "Une grosse grappe d'abeilles pend calmement à une branche basse, en pleine journée de printemps. Que faut-il faire ?",
    choices: [
      "L'arroser pour la faire partir",
      "Écarter les passants, tenue et ruchette dessous, secouer doucement puis laisser rentrer les abeilles",
      "La secouer à mains nues au milieu du chemin",
    ],
    answer: 1,
    hint: "Un essaim posé est souvent doux car gorgé de miel, mais la sécurité des personnes passe d'abord.",
    explain: "C'est un essaim posé : la vieille reine et une partie des abeilles cherchent un nouveau logement. Gorgées de miel, elles sont souvent calmes, mais ça reste un essaim d'abeilles : tenue, calme et sécurité d'abord.",
    gesture: "Bon geste : ruchette sous la grappe, un coup sec et doux sur la branche, puis attendre que les abeilles battent le rappel et rentrent. Essaim haut ou dangereux : appeler un apiculteur expérimenté.",
    lessonId: "essaimage-division", lessonTitle: "Essaimage et division",
  },
  {
    id: "famine-tete-cellules", level: "debutant",
    title: "La tête dans les cellules",
    question: "La ruche est très légère, presque plus de réserves, et des abeilles mortes ont la tête enfoncée dans les alvéoles vides. Que s'est-il passé ?",
    choices: [
      "Elles dorment dans les cellules",
      "Famine : les abeilles ont cherché la dernière goutte de miel",
      "C'est le signe d'une grande miellée",
    ],
    answer: 1,
    hint: "Ruche légère, cellules vides, abeilles tête dedans : pense réserves épuisées.",
    explain: "Des abeilles mortes la tête dans les cellules, dans une ruche légère sans réserves, c'est le tableau classique de la famine. Ça arrive en fin d'hiver, en disette, ou après une récolte trop généreuse suivie d'un mauvais temps.",
    gesture: "Bon geste : soupeser régulièrement, nourrir à temps — sirop épais en automne, candi en hiver — et toujours laisser le miel du corps aux abeilles.",
    lessonId: "nourrir-saisons", lessonTitle: "Nourrir selon les saisons",
  },
  {
    id: "marquage-reine-age", level: "debutant",
    title: "Une pastille blanche en 2029",
    question: "Nous sommes en 2029. Sur un cadre, la reine porte une pastille blanche sur le thorax. Quel âge a-t-elle environ ?",
    choices: [
      "Elle vient de naître en 2029",
      "Environ 3 ans : elle est née en 2026",
      "Environ 1 an : elle est née en 2028",
    ],
    answer: 1,
    hint: "Code international : 1/6 blanc, 2/7 jaune, 3/8 rouge, 4/9 vert, 5/0 bleu.",
    explain: "Blanc correspond aux années finissant par 1 ou 6. En 2029, une reine marquée en blanc est donc née en 2026 : elle a environ 3 ans. Une reine née en 2029 porterait du vert, et une née en 2028 du rouge. Moyen mnémotechnique : Blanc, Jaune, Rouge, Vert, Bleu.",
    gesture: "Bon geste : noter l'année de naissance au carnet, surveiller la ponte d'une reine de 3 ans et préparer le remérage avant qu'elle décline. La pastille se pose uniquement sur le thorax.",
    lessonId: "marquage-reine", lessonTitle: "Marquer la reine : la couleur dit son âge",
  },
  {
    id: "faux-bourdons-bas-cadres", level: "debutant",
    title: "Des abeilles trapues en bas des cadres, en juin",
    question: "En juin, en bas des cadres, tu vois des abeilles plus trapues que les ouvrières, avec de très gros yeux qui se touchent. Qui sont-elles ?",
    choices: [
      "Des reines en préparation, il faut les détruire",
      "Des faux-bourdons, les mâles : normal au printemps-été",
      "Des frelons asiatiques entrés dans la ruche",
    ],
    answer: 1,
    hint: "Gros yeux, corps trapu, pas de dard, souvent en bas des cadres en saison.",
    explain: "Ce sont les faux-bourdons : les mâles de la colonie, nés d'œufs non fécondés en 24 jours, dans des cellules plus grandes. Ils ne butinent pas, n'ont pas de dard, sont nourris par les ouvrières et servent à féconder les jeunes reines. Quelques centaines, jusqu’à environ 1 000 dans une forte colonie sur 10 cadres au plus fort de la saison, c’est une colonie forte. À l'automne, les ouvrières les chassent : aucun ne passe l'hiver.",
    gesture: "Bon geste : les laisser tranquilles en saison, ne pas les confondre avec des reines, et s'inquiéter seulement si le couvain de mâles bombé envahit les cellules d'ouvrières — signe possible de reine défaillante.",
    lessonId: "faux-bourdons", lessonTitle: "Les faux-bourdons",
  },
  {
    id: "colonie-orpheline", level: "intermediaire",
    title: "Plus d'œufs, cellules de sauveté",
    question: "À la visite : plus d'œufs, plus de très jeunes larves, quelques cellules royales au milieu des cadres, et la colonie bourdonne de façon plaintive. Que suspecter ?",
    choices: [
      "Une colonie orpheline qui tente un sauveté",
      "Une colonie trop forte qui prépare la récolte",
      "Rien, c'est normal toute l'année",
    ],
    answer: 0,
    hint: "Sans reine, la ponte s'arrête : les œufs disparaissent en 3 jours, puis les jeunes larves.",
    explain: "Plus d'œufs ni de très jeunes larves, des cellules de sauveté élevées au milieu des cadres à partir de larves d'ouvrières, un bruit plus plaintif : la colonie est probablement orpheline. Les cellules de sauveté sont souvent plus nombreuses et moins belles que celles d'essaimage.",
    gesture: "Bon geste : confirmer avec un cadre test portant œufs et très jeunes larves d'une colonie saine. Si des cellules y sont élevées, décider vite : laisser naître, introduire une reine, ou réunir, avant les ouvrières pondeuses.",
    lessonId: "reine-remérage", lessonTitle: "Reine, remérage et colonie orpheline",
  },
  {
    id: "ouvrieres-pondeuses", level: "intermediaire",
    title: "Plusieurs œufs par cellule",
    question: "Dans les alvéoles, tu vois plusieurs œufs collés aux parois, pas au fond, et un couvain de mâles bombé dans des cellules d'ouvrières. Que se passe-t-il ?",
    choices: [
      "La reine pond très fort, c'est excellent",
      "Des ouvrières pondeuses : colonie orpheline depuis trop longtemps",
      "Ce sont des œufs de frelon",
    ],
    answer: 1,
    hint: "Une reine pond un œuf au fond de la cellule. Plusieurs œufs sur les parois racontent une autre histoire.",
    explain: "Quand une colonie reste orpheline trop longtemps, des ouvrières se mettent à pondre. Leur abdomen plus court dépose plusieurs œufs sur les parois. Non fécondés, ces œufs ne donnent que des mâles, d'où le couvain bombé en cellules d'ouvrières. La colonie est alors très difficile à sauver.",
    gesture: "Bon geste : ne pas introduire une reine directement, elle serait tuée. Selon l'état, secouer les abeilles à distance et récupérer les cadres, ou réunir avec prudence. La prévention : détecter l'orphelinage tôt.",
    lessonId: "reine-remérage", lessonTitle: "Reine, remérage et colonie orpheline",
  },
  {
    id: "fausse-teigne", level: "intermediaire",
    title: "Galeries et soie dans les cadres",
    question: "Dans des cadres stockés ou une colonie faible : galeries dans la cire, fils de soie, débris foncés et petites larves blanches. Qui est passé ?",
    choices: [
      "La fausse teigne, papillon dont les larves mangent la cire",
      "Le varroa, qui tisse de la soie",
      "Les abeilles, qui décorent les cadres",
    ],
    answer: 0,
    hint: "Soie, galeries et débris dans la cire : cherche un papillon de nuit, pas un acarien.",
    explain: "La fausse teigne pond dans les ruches faibles et les cadres stockés au chaud. Ses larves creusent des galeries dans la cire, tissent de la soie et laissent des débris. Une colonie forte nettoie et limite les dégâts ; les cadres de réserve sont les plus exposés.",
    gesture: "Bon geste : garder des colonies fortes, stocker les cadres au frais et à l'air, congeler les cadres suspects pour tuer œufs et larves, et détruire les cadres très abîmés.",
    lessonId: "organisation-ruche", lessonTitle: "Comment la ruche est organisée",
  },
  {
    id: "pillage-entree", level: "intermediaire",
    title: "Bagarre à l'entrée en disette",
    question: "En fin d'été, des abeilles se battent à l'entrée, d'autres cherchent les fissures, et de petits morceaux de cire sont arrachés. Que faut-il faire ?",
    choices: [
      "Ouvrir la ruche et nourrir en plein jour",
      "Réduire l'entrée, fermer les fissures, enlever toute odeur de miel exposée",
      "Mettre un cadre de miel devant l'entrée pour calmer tout le monde",
    ],
    answer: 1,
    hint: "C'est du pillage : rendre l'entrée défendable et supprimer ce qui attire les pillardes.",
    explain: "C'est du pillage : en disette, les abeilles des ruches voisines tentent de voler le miel. Agitation, combats, abeilles qui cherchent les fissures et cire arrachée sont typiques. Une colonie faible peut être vidée en quelques heures.",
    gesture: "Bon geste : réduire l'entrée, boucher les fissures, ne jamais laisser miel ou sirop à l'air libre, nourrir le soir proprement, et éviter les visites longues en période de disette.",
    lessonId: "visite-douce", lessonTitle: "Visiter sa ruche en douceur",
  },
  {
    id: "cellules-royales-types", level: "intermediaire",
    title: "Essaimage, remérage ou sauveté ?",
    question: "Trois ruches, trois tableaux : cellules nombreuses en bas des cadres avec ponte présente ; une ou deux belles cellules au milieu, ponte en baisse ; cellules au milieu sans œufs. Comment les lire ?",
    choices: [
      "Tout se vaut, on détruit toutes les cellules",
      "Essaimage probable ; remérage probable ; sauveté d'une colonie orpheline probable — toujours confirmer par l'ensemble",
      "Ce sont trois maladies différentes",
    ],
    answer: 1,
    hint: "Nombre, place des cellules, présence d'œufs et état de la ponte racontent l'histoire.",
    explain: "Cellules nombreuses, souvent en bas ou au bord, colonie forte avec ponte : essaimage probable. Une ou deux belles cellules, reine vieillissante, ponte qui baisse : remérage. Cellules au milieu des cadres, plus d'œufs : sauveté après perte de la reine. Ce sont des indices, pas des certitudes : on confirme par la visite complète.",
    gesture: "Bon geste : noter nombre et place des cellules, chercher œufs et ponte, estimer la force et la place disponible, puis décider : diviser, laisser remérer, ou secourir une orpheline.",
    lessonId: "essaimage-division", lessonTitle: "Essaimage et division",
  },
  {
    id: "reine-defaillante-males", level: "intermediaire",
    title: "Que du couvain de mâles",
    question: "La plaque de couvain est clairsemée, presque uniquement des cellules bombées de mâles, et la ponte est irrégulière. Que suspecter ?",
    choices: [
      "Une reine défaillante, mal fécondée ou épuisée — à confirmer en cherchant œufs et reine",
      "Une excellente reine, les mâles font le miel",
      "Un excès de pollen",
    ],
    answer: 0,
    hint: "Une reine qui ne féconde plus ses œufs ne produit que des mâles.",
    explain: "Une reine mal fécondée, vieillissante ou à court de sperme pond des œufs non fécondés : uniquement des mâles, en cellules bombées. Le couvain devient clairsemé et la colonie décline. À distinguer des ouvrières pondeuses : ici, on peut encore trouver une reine et un œuf par cellule.",
    gesture: "Bon geste : chercher la reine et la qualité de ponte, puis remérer avec une jeune reine fécondée si la colonie vaut encore le coup, ou réunir à une colonie saine.",
    lessonId: "reine-remérage", lessonTitle: "Reine, remérage et colonie orpheline",
  },
  {
    id: "barbe-chaleur-essaimage", level: "intermediaire",
    title: "Barbe devant la ruche, le soir d'été",
    question: "Soir d'été chaud : une barbe d'abeilles calmes pend sur la façade, des ventileuses battent des ailes à l'entrée, des butineuses rentrent avec une goutte d'eau. Essaimage en cours ?",
    choices: [
      "Oui, c'est sûr : l'essaim part, il faut le cueillir tout de suite",
      "Non, pas forcément : chaleur et colonie serrée, c'est la climatisation ; vérifier place, hausses et cellules royales",
      "Ce sont des pillardes, il faut fermer la ruche",
    ],
    answer: 1,
    hint: "Heure, chaleur, ventileuses et eau rapportée racontent une histoire ; les cellules royales en racontent une autre.",
    explain: "Une barbe le soir d'été, avec des abeilles calmes, des ventileuses à l'entrée et de l'eau rapportée, c'est le plus souvent la colonie qui se refroidit : trop de monde et de chaleur dedans. Cela peut signaler un manque de place, donc un risque d'essaimage à évaluer, mais ce n'est pas un essaimage certain. L'essaimage se prépare avec des cellules royales, puis une grappe part vraiment avec la vieille reine.",
    gesture: "Bon geste : vérifier la place et les hausses, l'entrée pas bouchée, un point d'eau proche, puis chercher des cellules royales avant de conclure. Ne pas ouvrir en pleine chaleur pour rien.",
    lessonId: "barbe-ventilation", lessonTitle: "Barbe, ventileuses et eau : la ruche a chaud",
  },
  {
    id: "loque-americaine-test", level: "confirme",
    title: "Le test de l'allumette",
    question: "Sous un opercule affaissé et percé, une masse brune s'étire en long filament quand on la tire doucement avec une allumette ; une écaille foncée colle au fond de la cellule. Que faire ?",
    choices: [
      "C'est bon signe, le miel est bien épais",
      "Suspicion forte de loque américaine : fermer, ne rien déplacer, photos, contacter DDPP / vétérinaire / groupement sanitaire",
      "Enlever les cadres malades et les brûler sans prévenir personne",
    ],
    answer: 1,
    hint: "Masse brune filante et écaille collée : maladie grave du couvain, conduite réglementée.",
    explain: "La masse brune qui file en long filament au test de l'allumette, l'écaille collée au fond de la cellule et les opercules affaissés percés sont les signes classiques de la loque américaine. On ne conclut pas seul : confirmation en laboratoire, et conduite encadrée par les services compétents.",
    gesture: "Bon geste : refermer, ne déplacer ni cadres, ni miel, ni outils vers d'autres ruches, photos, et contacter DDPP, vétérinaire ou groupement de défense sanitaire. Ne pas décider seul de brûler ou de traiter.",
    lessonId: "organisation-ruche", lessonTitle: "Comment la ruche est organisée",
  },
  {
    id: "loque-europeenne", level: "confirme",
    title: "Larves jaunes tordues avant operculation",
    question: "Des larves jeunes, avant operculation, jaunissent, se tordent dans la cellule, avec une odeur aigre ; pas de long filament à l'allumette. Que suspecter ?",
    choices: [
      "Une loque européenne possible, à faire confirmer sans conclure seul",
      "Une loque américaine certaine, aucun doute possible",
      "Des larves en pleine forme",
    ],
    answer: 0,
    hint: "Le stade touché compte : ici, les larves meurent surtout avant l'operculation.",
    explain: "La loque européenne touche surtout les larves jeunes, avant operculation : larves jaunes ou brunes, tordues, odeur aigre, et pas le long filament typique de la loque américaine. Elle est souvent liée au stress et au manque de pollen, mais une colonie faible peut s'effondrer. Diagnostic à faire confirmer.",
    gesture: "Bon geste : ne pas déplacer de cadres, renforcer seulement sur avis compétent, vérifier pollen et force de la colonie, et demander un diagnostic au groupement sanitaire ou au vétérinaire.",
    lessonId: "organisation-ruche", lessonTitle: "Comment la ruche est organisée",
  },
  {
    id: "couvain-platre", level: "confirme",
    title: "Des momies dures dans les cellules",
    question: "Dans les cellules et devant l'entrée, de petites momies dures, blanches, grises ou noires, en forme de larve. Qu'est-ce que c'est ?",
    choices: [
      "Du couvain plâtré, une mycose du couvain",
      "Des graines rapportées par les butineuses",
      "Du pollen séché",
    ],
    answer: 0,
    hint: "Des larves devenues dures comme de la craie : pense champignon.",
    explain: "Le couvain plâtré est une mycose : les larves meurent et durcissent en momies blanches, puis grises ou noires quand le champignon fructifie. Les abeilles les sortent devant l'entrée. Froid, humidité et colonie faible favorisent la maladie.",
    gesture: "Bon geste : enlever les momies, améliorer ventilation et ensoleillement, renforcer la colonie, renouveler les vieux cadres et envisager un remérage si ça persiste. Demander avis si l'atteinte est forte.",
    lessonId: "organisation-ruche", lessonTitle: "Comment la ruche est organisée",
  },
  {
    id: "couvain-sacciforme", level: "confirme",
    title: "Une larve en petit sac",
    question: "Une larve morte ressemble à un petit sac rempli de liquide, tête sombre relevée vers l'ouverture de la cellule. Que suspecter ?",
    choices: [
      "Le couvain sacciforme, une maladie virale du couvain",
      "Une larve de reine en pleine forme",
      "Du nectar stocké dans une cellule de couvain",
    ],
    answer: 0,
    hint: "Larve en sac, tête sombre relevée : le nom de la maladie dit presque tout.",
    explain: "Le couvain sacciforme est une virose : la larve meurt sous l'opercule, gonflée comme un sac de liquide, tête sombre relevée. Les opercules peuvent être percés. Une colonie forte nettoie souvent et s'en sort ; le stress et le varroa aggravent les choses.",
    gesture: "Bon geste : surveiller, renforcer la colonie, contrôler le varroa, renouveler les cadres atteints et demander un avis sanitaire si beaucoup de cellules sont touchées.",
    lessonId: "varroa", lessonTitle: "Le varroa, l'ennemi caché",
  },
  {
    id: "effondrement-varroa", level: "confirme",
    title: "Ruche vide, miel plein",
    question: "Fin d'automne : presque plus d'abeilles, mais beaucoup de miel restant, des déjections blanches de varroa dans les cellules et quelques ailes froissées. Que s'est-il passé ?",
    choices: [
      "La colonie a essaimé en plein automne, c'est normal",
      "Effondrement lié au varroa et ses virus : les abeilles d'hiver, parasitées, sont mortes ou parties",
      "Les abeilles sont en vacances",
    ],
    answer: 1,
    hint: "Peu d'abeilles, miel abondant, traces blanches dans les cellules : cherche le parasite.",
    explain: "C'est le tableau d'un effondrement par varroa : les abeilles d'hiver, parasitées dès le couvain et affaiblies par les virus, meurent ou quittent la ruche. Il reste du miel, des déjections blanches de varroa sur les parois des cellules et parfois des ailes déformées. La famine, elle, laisse une ruche légère et vide.",
    gesture: "Bon geste : compter le varroa en saison, traiter après la récolte puis hors couvain, et ne pas réutiliser les cadres sans réfléchir : les protéger de la fausse teigne et du pillage.",
    lessonId: "varroa", lessonTitle: "Le varroa, l'ennemi caché",
  },
  {
    id: "nosemose-diarrhee", level: "confirme",
    title: "Traces sur la façade, abeilles rampantes",
    question: "Fin d'hiver : traces de diarrhée sur la façade et la planche d'envol, abeilles rampantes incapables de voler. Que faut-il conclure ?",
    choices: [
      "C'est sûrement la nosémose, aucun examen n'est utile",
      "Signe d'alerte possible de nosémose ou de confinement hivernal : diagnostic au laboratoire, pas à l'œil seul",
      "C'est de la propolis, tout va bien",
    ],
    answer: 1,
    hint: "La diarrhée seule ne prouve pas la nosémose : d'autres causes donnent le même tableau.",
    explain: "Traces de diarrhée et abeilles rampantes peuvent évoquer la nosémose, parasite de l'intestin, mais aussi un long confinement, une nourriture de mauvaise qualité ou d'autres troubles. On ne conclut pas à l'œil : l'examen au microscope ou au laboratoire tranche.",
    gesture: "Bon geste : noter, vérifier réserves et humidité, éviter de déplacer des cadres, renouveler les vieux cadres et demander un diagnostic au groupement sanitaire si la colonie décline.",
    lessonId: "hiver-grappe", lessonTitle: "L'hiver et la grappe",
  },
  {
    id: "vol-orientation", level: "debutant",
    title: "Des cercles devant la ruche",
    question: "Par beau temps d'après-midi, de jeunes abeilles volent en cercles face à la ruche, sans s'éloigner, puis se posent. Qu'est-ce que c'est ?",
    choices: ["Un essaimage qui commence", "Des vols d'orientation : les jeunes abeilles apprennent l'adresse de leur ruche", "Une attaque de frelons"],
    answer: 1,
    hint: "Elles restent face à la ruche et reviennent se poser : elles mémorisent les repères.",
    explain: "Ce sont les vols d'orientation des jeunes abeilles, souvent en début d'après-midi : elles sortent, tournent face à la ruche pour mémoriser son emplacement, puis rentrent. C'est un signe de vie normal, pas un essaimage.",
    gesture: "Bon geste : observer sans déranger, ne pas se tenir juste devant la planche d'envol.",
    lessonId: "lire-planche-envol", lessonTitle: "Lire la planche d'envol sans ouvrir",
  },
  {
    id: "pollen-porteuses", level: "debutant",
    title: "Des pelotes de couleur aux pattes",
    question: "Des butineuses rentrent avec de grosses pelotes jaunes et oranges accrochées aux pattes arrière. Qu'est-ce que ça t'apprend ?",
    choices: ["Elles rapportent du pollen : il y a du couvain à nourrir, la reine pond probablement", "Elles sont malades des pattes", "Elles rapportent du miel"],
    answer: 0,
    hint: "Le pollen nourrit les larves : s'il rentre, c'est qu'il y a des bouches à nourrir.",
    explain: "Les pelotes de pollen rentrent pour nourrir les larves et les jeunes abeilles. Du pollen qui rentre régulièrement par beau temps est un bon signe : couvain présent, reine qui pond probablement. Les couleurs changent selon les fleurs visitées.",
    gesture: "Bon geste : noter les couleurs et la régularité. Aucun pollen par beau temps alors que les voisines s'activent : visite de contrôle à prévoir.",
    lessonId: "lire-planche-envol", lessonTitle: "Lire la planche d'envol sans ouvrir",
  },
  {
    id: "plaque-ete", level: "debutant",
    title: "Plaque posée en pleine canicule",
    question: "Il fait 30 °C, la plaque de fond est restée posée sous la ruche, les ventileuses battent des ailes partout et une barbe se forme. Que faire ?",
    choices: ["Rien, la plaque protège du chaud", "Retirer la plaque pour aérer la ruche", "Fermer l'entrée pour garder la fraîcheur"],
    answer: 1,
    hint: "La plaque coupe le courant d'air du bas : utile contre le froid, gênante sous la chaleur.",
    explain: "La plaque de fond sert l'hiver contre le froid et pour compter les varroas. En été chaud, posée, elle réduit l'aération : la ruche chauffe, congestion et ventileuses augmentent, la barbe se forme. On la retire quand il fait chaud.",
    gesture: "Bon geste : retirer la plaque, vérifier l'eau proche et la place dans les hausses.",
    lessonId: "plaque-fond-hiver", lessonTitle: "Plaque de fond, fond bois ou plastique, nourrisseur",
  },
  {
    id: "entree-reduite-hiver", level: "debutant",
    title: "Une entrée toute petite en hiver",
    question: "En hiver, l'entrée de la ruche est réduite à quelques centimètres, avec une porte percée de petits trous. Pourquoi ?",
    choices: ["Pour que les abeilles aient moins de place", "Pour limiter le froid, le pillage, les frelons et les souris, tout en laissant passer les abeilles", "Pour empêcher la reine de sortir"],
    answer: 1,
    hint: "Une petite entrée se défend mieux et laisse moins entrer le froid.",
    explain: "Réduire l'entrée en hiver et en période de pillage aide les gardiennes : moins de courant d'air, moins de pillardes, frelons et musaraignes/souris qui ne passent pas. La porte anti-frelon protège aussi en fin d'été.",
    gesture: "Bon geste : entrée réduite dès l'automne, porte anti-frelon quand les frelons rôdent, rouvrir au printemps quand la colonie repart.",
    lessonId: "frelon", lessonTitle: "Frelons : protéger l'entrée",
  },
  {
    id: "musaraigne-entree", level: "intermediaire",
    title: "Des traces devant l'entrée en hiver",
    question: "En hiver, tu trouves des restes d'abeilles et des crottes devant une ruche dont l'entrée est restée grande ouverte. Qui est le coupable probable ?",
    choices: ["Le varroa", "Une musaraigne ou une souris entrée manger au chaud", "La reine"],
    answer: 1,
    hint: "Un petit mammifère cherche chaleur et nourriture dans la ruche en hiver.",
    explain: "Musaraignes et souris entrent l'hiver par une entrée trop large : elles mangent des abeilles et du miel, dérangent la grappe qui consomme alors beaucoup plus. Les débris et crottes devant l'entrée sont des indices.",
    gesture: "Bon geste : grille ou porte d'entrée à trous assez petits pour bloquer les musaraignes dès l'automne, entrée réduite.",
    lessonId: "hiver-grappe", lessonTitle: "L'hiver et la grappe",
  },
  {
    id: "maladie-mai", level: "intermediaire",
    title: "Abeilles tremblantes au printemps",
    question: "Au printemps, des abeilles tremblent, rampent devant la ruche, ailes écartées, incapables de voler, alors qu'il y a du pollen. À quoi penser ?",
    choices: ["C'est normal, elles se reposent", "Maladie de mai possible : couvain à nourrir, pollen ou eau qui manquent, abeilles constipées", "Un essaimage"],
    answer: 1,
    hint: "Tremblements et rampement au printemps, avec beaucoup de couvain : pense alimentation.",
    explain: "La maladie de mai touche les jeunes nourrices au printemps quand le couvain est abondant mais que pollen ou eau manquent : intestins encombrés, abeilles tremblantes et rampantes. D'autres causes existent, on ne conclut pas sans regarder l'ensemble.",
    gesture: "Bon geste : vérifier pollen, eau proche et réserves, nourrir si besoin, noter et surveiller l'évolution.",
    lessonId: "nourrir-saisons", lessonTitle: "Nourrir selon les saisons",
  },
  {
    id: "miel-fermente", level: "intermediaire",
    title: "Un pot qui bulle et gonfle",
    question: "Un pot de miel fait des bulles, sent la levure et le couvercle gonfle. Que s'est-il passé ?",
    choices: ["Le miel est devenu meilleur", "Miel trop humide qui fermente : extrait avant d'être mûr", "C'est la cristallisation normale"],
    answer: 1,
    hint: "Bulles et odeur de levure : les levures travaillent dans un miel trop humide.",
    explain: "Un miel extrait trop humide (cadres pas assez operculés, plus d'environ 18 à 20 % d'eau) fermente : bulles, odeur de levure, couvercle bombé. La cristallisation, elle, est normale et ne fait pas de bulles.",
    gesture: "Bon geste : n'extraire que des cadres operculés aux trois quarts, tester au réfractomètre, ne pas vendre un miel fermenté.",
    lessonId: "extraction-miel", lessonTitle: "Extraire le miel : opercules, humidité, maturateur",
  },
  {
    id: "reine-vieille-ponte", level: "intermediaire",
    title: "Une ponte qui s'espace",
    question: "Au printemps, la ponte devient clairsemée, plaque de couvain trouée, et les abeilles élèvent une cellule royale au milieu d'un cadre. Que se prépare-t-il ?",
    choices: ["Un essaimage certain demain", "Un remérage : les abeilles remplacent une reine vieillissante ou défaillante", "Rien, tout va bien"],
    answer: 1,
    hint: "Cellule royale au milieu du cadre et ponte qui baisse : la colonie remplace sa reine.",
    explain: "Quand la reine vieillit ou pond mal, les abeilles préparent souvent un remérage : cellule royale plutôt au milieu du cadre, ponte qui s'espace. Ce n'est pas forcément un essaimage, qui donne plutôt plusieurs cellules en bas des cadres en colonie forte et à l'étroit.",
    gesture: "Bon geste : noter la date, laisser faire si la saison permet la fécondation, vérifier la reprise de ponte quelques semaines plus tard.",
    lessonId: "reine-remérage", lessonTitle: "Reine et remérage",
  },
  {
    id: "intoxication-pesticides", level: "confirme",
    title: "Un tapis d'abeilles mortes en pleine floraison",
    question: "En pleine floraison, un tapis d'abeilles mortes et tremblantes devant la ruche, langue tirée, alors qu'hier tout allait bien. Que faut-il faire ?",
    choices: ["Balayer et ne rien dire", "Suspecter une intoxication : ne rien déplacer, photos, signaler vite aux services compétents", "Nourrir au sirop et attendre"],
    answer: 1,
    hint: "Mort brutale et massive en floraison : l'intoxication fait partie des suspicions sérieuses.",
    explain: "Une mortalité brutale et massive en période de floraison, avec abeilles tremblantes, fait suspecter une intoxication par des produits de traitement. On ne conclut pas seul, mais il faut agir vite car les preuves disparaissent.",
    gesture: "Bon geste : photos datées, ne pas déplacer les cadres, conserver des abeilles mortes au congélateur si on te le demande, contacter DDPP, groupement sanitaire ou vétérinaire.",
    lessonId: "securite-visite-piqure", lessonTitle: "Visiter en douceur",
  },
  {
    id: "varroa-chute-lange", level: "confirme",
    title: "Compter les varroas sur le lange",
    question: "Sur le lange graissé laissé 48 h sous la ruche, tu comptes beaucoup de petits acariens bruns ovales tombés. Comment interpréter ?",
    choices: ["Ce sont des crottes d'abeilles, aucun souci", "C'est la chute naturelle de varroas : à rapporter au seuil de saison, plaque posée pour un comptage fiable", "Il faut traiter tout de suite, quel que soit le nombre"],
    answer: 1,
    hint: "Ces petits ovales bruns sont des varroas tombés naturellement.",
    explain: "Le comptage par chute naturelle sur lange, plaque posée, donne une estimation du niveau de varroa sans ouvrir. Sans plaque, des varroas se perdent et le chiffre est moins précis. On compare au seuil de la saison avant de décider un traitement, jamais avec les hausses.",
    gesture: "Bon geste : compter régulièrement, noter la courbe, traiter au bon moment avec un produit autorisé si le seuil est dépassé.",
    lessonId: "compter-varroa", lessonTitle: "Compter le varroa",
  },
  {
    id: "loque-platre-distinction", level: "confirme",
    title: "Momies dures ou masse filante ?",
    question: "Dans les cellules, tu trouves des momies dures, sèches, blanches à grises, qui bougent quand on secoue le cadre. Loque américaine ou couvain plâtré ?",
    choices: ["Loque américaine : masse brune filante", "Couvain plâtré : momies dures et sèches de larves momifiées par un champignon", "Couvain sain"],
    answer: 1,
    hint: "Dur et sec comme du plâtre, ou mou et filant : la texture distingue les deux.",
    explain: "Le couvain plâtré donne des momies dures et sèches, blanches, grises ou noires, qui sonnent quand on secoue le cadre. La loque américaine, elle, donne une masse brune filante au test de l'allumette et une écaille collée au fond. Dans le doute, on ne conclut pas seul.",
    gesture: "Bon geste : photos, ne pas déplacer de cadres vers d'autres ruches, avis du groupement sanitaire ou d'un vétérinaire si le doute persiste.",
    lessonId: "varroa", lessonTitle: "Le varroa, l'ennemi caché",
  },
  {
    id: "reine-bourdonneuse", level: "confirme",
    title: "Que des mâles, partout",
    question: "La colonie ne produit plus que du couvain de mâles bombé, en cellules d'ouvrières, avec plusieurs œufs par cellule collés aux parois. Que se passe-t-il ?",
    choices: ["La colonie prépare l'essaimage", "Colonie orpheline depuis longtemps : des ouvrières pondeuses ont pris le relais, colonie en grand danger", "C'est la saison des faux-bourdons, tout est normal"],
    answer: 1,
    hint: "Plusieurs œufs par cellule, sur les parois : la reine ne pond pas comme ça.",
    explain: "Plusieurs œufs par cellule, collés aux parois, et uniquement du couvain de mâles : ce sont des ouvrières pondeuses, signe d'une colonie orpheline depuis longtemps. Elle ne peut plus élever de reine et décline vite.",
    gesture: "Bon geste : cadre test pour confirmer, puis décision rapide avec un apiculteur expérimenté : réunir à une colonie saine ou secouer, avant de perdre les abeilles restantes.",
    lessonId: "reine-remérage", lessonTitle: "Reine et remérage",
  },
  {
    id: "danse-huit", level: "debutant",
    title: "Une abeille qui danse en huit",
    question: "Sur un cadre, une butineuse tourne en décrivant un huit, en frétillant, suivie par ses sœurs qui la touchent des antennes. Que se passe-t-il ?",
    choices: ["Elle est malade et désorientée", "Elle indique aux autres où sont les fleurs : direction et distance", "Elle cherche la reine pour la nourrir"],
    answer: 1,
    hint: "Les autres la suivent de près et goûtent ce qu'elle rapporte : c'est un message.",
    explain: "C'est la danse frétillante : l'angle du trajet central par rapport à la verticale indique la direction des fleurs par rapport au soleil, et sa durée indique la distance. Les suiveuses goûtent aussi le nectar rapporté pour reconnaître la fleur.",
    gesture: "Bon geste : observer sans déranger, c'est le signe d'une miellée en cours. Noter la date : les apports vont monter.",
    lessonId: "metiers-ouvrieres", lessonTitle: "Les métiers des ouvrières",
  },
  {
    id: "cadre-rive-miel", level: "debutant",
    title: "Un cadre de bord tout en miel",
    question: "Le cadre du bord du corps est plein de miel operculé, sans couvain. C'est…",
    choices: ["Un problème : la reine ne pond plus", "Normal : les cadres de rive portent les réserves, le couvain est au centre", "Le moment de récolter ce cadre"],
    answer: 1,
    hint: "Le nid à couvain est au centre ; les bords servent de garde-manger.",
    explain: "Les cadres de rive, aux bords du corps, portent surtout le miel de réserve qui isole et nourrit la colonie. Le couvain se développe au centre, là où il fait chaud. Ce miel du corps appartient aux abeilles : on ne le récolte pas.",
    gesture: "Bon geste : refermer, noter les réserves. La récolte, c'est dans les hausses operculées.",
    lessonId: "organisation-ruche", lessonTitle: "L'organisation de la ruche",
  },
  {
    id: "ecailles-cire", level: "intermediaire",
    title: "Des petites écailles blanches sous les abeilles",
    question: "Sous un groupe de jeunes abeilles accrochées en chaîne, tu vois de petites écailles blanches translucides tomber. Qu'est-ce que c'est ?",
    choices: ["Des varroas morts", "Des écailles de cire produites par les cirières qui bâtissent", "Du pollen perdu"],
    answer: 1,
    hint: "Ces abeilles ont environ 12 à 18 jours et travaillent en chaîne, au chaud.",
    explain: "Les cirières sécrètent la cire en petites écailles sous leur abdomen, puis la malaxent pour bâtir les alvéoles. En chaîne, elles gardent la chaleur nécessaire. Quelques écailles tombées au fond sont le signe d'une construction en cours, pas d'une maladie.",
    gesture: "Bon geste : laisser bâtir, vérifier qu'elles ont de la place et des apports. Bâtir coûte beaucoup de miel.",
    lessonId: "cire-construction", lessonTitle: "La cire et la construction",
  },
  {
    id: "cour-reine", level: "intermediaire",
    title: "Une abeille entourée en cercle",
    question: "Au centre du cadre, une longue abeille avance lentement, entourée d'ouvrières tournées vers elle qui la touchent des antennes. Qui est-ce ?",
    choices: ["Un faux-bourdon", "La reine, entourée de sa cour qui la nourrit et la nettoie", "Une gardienne qui inspecte une intruse"],
    answer: 1,
    hint: "Abdomen long et pointu, démarche tranquille, et toutes les autres regardent vers elle.",
    explain: "C'est la reine : abdomen long qui dépasse les ailes, démarche calme, et une cour d'ouvrières qui la nourrit, la nettoie et diffuse sa phéromone dans la colonie. C'est souvent ainsi qu'on la repère sans la chercher partout.",
    gesture: "Bon geste : admirer sans la toucher, refermer doucement. Voir la reine n'est pas obligatoire à chaque visite : des œufs frais suffisent.",
    lessonId: "reine-remérage", lessonTitle: "Reine et remérage",
  },
  {
    id: "cellules-operculées-sans-oeufs", level: "confirme",
    title: "Cellules royales fermées, plus d'œufs",
    question: "En pleine saison, tu trouves plusieurs cellules royales operculées, plus aucun œuf, et la colonie semble moins populeuse. Que s'est-il probablement passé ?",
    choices: ["Rien de grave, la reine se repose", "L'essaim est déjà parti avec l'ancienne reine ; une jeune reine va naître", "La colonie est orpheline depuis longtemps"],
    answer: 1,
    hint: "Cellules fermées + ponte arrêtée + population en baisse : la suite logique d'un essaimage.",
    explain: "Quand les cellules royales sont operculées, l'ancienne reine part souvent avec l'essaim avant la naissance des jeunes reines. La ponte s'arrête, la population baisse d'un coup. Il reste à surveiller la naissance, la fécondation, puis la reprise de ponte, sans ouvrir trop souvent.",
    gesture: "Bon geste : noter la date, laisser la jeune reine naître et se féconder, contrôler la ponte environ trois semaines plus tard. Ne pas détruire les cellules restantes sans raison.",
    lessonId: "essaimage-division", lessonTitle: "Essaimage et division",
  },
  {
    id: "couvain-males-bordure", level: "confirme",
    title: "Du couvain de mâles en bordure, au printemps",
    question: "Au printemps, en bas et sur les bords des cadres, des cellules plus grandes, opercules bombés, au milieu d'un beau couvain d'ouvrières au centre. Faut-il s'inquiéter ?",
    choices: ["Oui : reine bourdonneuse, il faut agir vite", "Non : c'est le couvain de faux-bourdons normal de la saison, en bordure", "Oui : c'est la loque"],
    answer: 1,
    hint: "Regarde où il est et ce qu'il y a au centre : couvain d'ouvrières sain ou non ?",
    explain: "Au printemps et au début de l'été, une colonie forte élève des faux-bourdons dans de grandes cellules en bordure et en bas des cadres, pendant que le centre reste du beau couvain d'ouvrières. L'alerte, c'est quand il n'y a QUE du couvain de mâles, partout, avec plusieurs œufs par cellule.",
    gesture: "Bon geste : rien à faire, c'est la saison des faux-bourdons. Ils seront chassés en fin de saison par les ouvrières.",
    lessonId: "faux-bourdons", lessonTitle: "Les faux-bourdons",
  },

  {
    id: "rentree-sans-pelotes", level: "debutant",
    title: "Des abeilles qui rentrent sans pelotes",
    question: "À l'entrée, beaucoup d'abeilles rentrent l'abdomen bien gonflé, mais sans pelotes de pollen aux pattes. Que rapportent-elles ?",
    choices: ["Rien, elles se promènent", "Du nectar, de l'eau ou du miellat, transporté dans leur jabot", "Des œufs pour la reine"],
    answer: 1,
    hint: "Le pollen se voit aux pattes ; les liquides, eux, voyagent cachés dans le jabot.",
    explain: "Le pollen voyage en pelotes colorées accrochées aux pattes arrière. Le nectar, l'eau et le miellat voyagent dans le jabot, une poche dans l'abdomen : l'abeille rentre le ventre gonflé, sans rien de visible aux pattes. Une entrée active sans pelotes peut donc être une belle miellée de nectar, ou des porteuses d'eau un jour chaud.",
    gesture: "Bon geste : observer quelques minutes. Pelotes = pollen pour le couvain ; abdomens gonflés sans pelotes = nectar ou eau. Les deux ensemble, c'est une colonie en pleine forme.",
    lessonId: "lire-planche-envol", lessonTitle: "Lire la planche d'envol",
  },
  {
    id: "cire-blanche-neuve", level: "debutant",
    title: "De la cire toute blanche sur le dessus",
    question: "Sur le dessus des cadres, les abeilles ont bâti de la cire presque blanche, toute fraîche. Qu'est-ce que ça annonce ?",
    choices: ["Une maladie de la cire", "Une colonie en expansion : elle construit, il va lui falloir de la place", "Les abeilles préparent leur départ définitif"],
    answer: 1,
    hint: "La cire neuve est blanche ; elle jaunit puis brunit avec le temps et les passages.",
    explain: "La cire fraîchement produite par les cirières est presque blanche. Elle jaunit en vieillissant. De la cire blanche sur le dessus des cadres, c'est le signe d'une colonie dynamique en pleine construction, souvent en miellée : elle cherche de la place pour stocker.",
    gesture: "Bon geste : vérifier la place dans le corps et les hausses. Si tout se remplit, poser une hausse à temps évite l'étouffement et l'essaimage.",
    lessonId: "cire-construction", lessonTitle: "La cire et la construction des rayons",
  },
  {
    id: "bourdonnement-alarme", level: "intermediaire",
    title: "Le bourdonnement monte d'un coup",
    question: "Pendant la visite, un cadre cogne le corps de la ruche : le bourdonnement monte d'un coup, les abeilles se mettent à courir. Que se passe-t-il ?",
    choices: ["Les abeilles chantent de joie", "L'alarme est donnée : les gardiennes ont libéré leur signal, la colonie se met en défense", "La reine vient de pondre"],
    answer: 1,
    hint: "Un choc, une odeur de banane, un bruit qui monte : c'est le langage d'alerte de la colonie.",
    explain: "Un choc ou un geste brusque déclenche la phéromone d'alarme des gardiennes, cette odeur de banane qui appelle les sœurs à défendre. Le bourdonnement monte, les abeilles courent sur les cadres. C'est exactement ce signal que la fumée froide vient brouiller avant l'ouverture.",
    gesture: "Bon geste : poser le cadre en douceur, attendre que le bruit redescende, une petite bouffée de fumée froide si besoin, puis reprendre lentement. Si ça ne se calme pas, refermer et revenir un autre jour.",
    lessonId: "visite-douce", lessonTitle: "Visiter sa ruche en douceur",
  },
  {
    id: "miel-cristallise-pot", level: "intermediaire",
    title: "Un miel devenu dur dans le pot",
    question: "Quelques mois après la récolte, ton miel est devenu épais, granuleux, presque dur dans le pot. Est-il gâté ?",
    choices: ["Oui, il faut le jeter", "Non : c'est la cristallisation, naturelle ; un bain-marie doux le reliquéfie", "Oui, il a fermenté"],
    answer: 1,
    hint: "Le miel de colza cristallise vite, celui d'acacia très lentement : c'est une question de sucres, pas de qualité.",
    explain: "La cristallisation est naturelle : les sucres du miel forment des cristaux, plus ou moins vite selon les fleurs. Le miel de colza durcit en quelques semaines, celui d'acacia reste liquide très longtemps. Un miel cristallisé n'est ni gâté ni fermenté : la fermentation, elle, fait des bulles et une odeur de levure.",
    gesture: "Bon geste : bain-marie doux, sans dépasser environ 40 °C, pour reliquéfier sans abîmer le miel. Jamais de micro-ondes fort ni d'eau bouillante.",
    lessonId: "extraction-miel", lessonTitle: "Extraire et mettre en pots",
  },
  {
    id: "reine-vue-sans-ponte", level: "confirme",
    title: "Reine vue, mais plus de ponte en pleine saison",
    question: "En pleine saison, tu vois la reine, mais il n'y a ni œufs ni jeunes larves, et le couvain operculé vieillit. Que faut-il envisager ?",
    choices: ["Rien, la reine se repose toujours en été", "Reine défaillante, épuisée ou mal fécondée : la colonie va décliner sans intervention", "C'est le signe d'une récolte prochaine"],
    answer: 1,
    hint: "En pleine saison, une reine en forme pond tous les jours ; des œufs absents sont un signal sérieux.",
    explain: "Hors pause hivernale ou disette marquée, une reine présente qui ne pond plus en pleine saison est souvent défaillante : vieille, mal fécondée, ou épuisée. Sans ponte, la population va fondre en quelques semaines. Un cadre test avec œufs et jeunes larves aide à voir si les abeilles veulent élever une remplaçante.",
    gesture: "Bon geste : vérifier les réserves et la place, poser un cadre test, puis préparer un remérage ou une réunion selon la force de la colonie. Ne pas attendre que la population s'effondre.",
    lessonId: "reine-remérage", lessonTitle: "La reine et le remérage",
  },
  {
    id: "cadre-test-sans-cellules", level: "confirme",
    title: "Cadre test sans cellules royales",
    question: "Colonie sans ponte : tu donnes un cadre avec œufs et jeunes larves d'une colonie saine. Une semaine plus tard, aucune cellule royale dessus. Qu'est-ce que ça suggère ?",
    choices: ["La colonie se sent orpheline et va élever une reine", "Les abeilles se sentent avec une reine, même si elle ne pond pas : reine présente mais défaillante probable", "Le cadre test ne sert à rien"],
    answer: 1,
    hint: "Le cadre test pose une question aux abeilles : « vous sentez-vous sans reine ? » Leur réponse, ce sont les cellules… ou leur absence.",
    explain: "Si les abeilles élèvent des cellules royales sur le cadre test, elles se sentent orphelines. Si elles n'en élèvent pas, c'est qu'elles perçoivent une reine, même si elle ne pond pas : reine défaillante, vierge non fécondée, ou ponte bloquée. Le diagnostic change donc complètement le geste à faire.",
    gesture: "Bon geste : chercher la reine défaillante, la retirer si on la trouve, puis introduire une reine fécondée ou réunir la colonie. Introduire une reine sans retirer l'ancienne mène souvent à son rejet.",
    lessonId: "reine-remérage", lessonTitle: "La reine et le remérage",
  },

  { id: "entree-pillage", level: "debutant", title: "Des combats à l'entrée",
    question: "En fin d'été, des abeilles se battent sur la planche d'envol, d'autres cherchent à entrer par toutes les fissures du toit. Que se passe-t-il ?",
    choices: ["Un vol d'orientation des jeunes abeilles", "Du pillage : des abeilles d'autres colonies cherchent à voler le miel", "La reine fait son vol de fécondation"],
    answer: 1, hint: "Combats, agitation, fissures inspectées : c'est une attaque, pas une sortie normale.",
    explain: "C'est du pillage, fréquent en disette de fin d'été : des butineuses d'autres colonies, parfois des guêpes, cherchent le miel. Les gardiennes se battent à l'entrée et les pillardes testent toutes les fissures.",
    gesture: "Bon geste : réduire l'entrée, fermer les fissures, ne jamais exposer miel ou sirop dehors, nourrir le soir sans renverser. Si ça dégénère, couvrir la ruche d'un drap mouillé quelques heures peut calmer le jeu.",
    lessonId: "visite-douce", lessonTitle: "Visiter sa ruche en douceur" },
  { id: "barbe-chaleur", level: "debutant", title: "Une barbe d'abeilles devant la ruche",
    question: "Par une chaude soirée d'été, des centaines d'abeilles pendent en grappe devant l'entrée, calmes, sans se battre. Faut-il s'inquiéter ?",
    choices: ["Oui, l'essaim part dans l'heure", "Non, le plus souvent : c'est une barbe de chaleur, les abeilles libèrent l'intérieur pour ventiler", "Oui, la reine est morte"],
    answer: 1, hint: "Chaleur, calme, ventileuses à l'entrée : pense climatisation, pas essaimage.",
    explain: "La barbe de chaleur est normale les soirs chauds : une partie des abeilles sort pour laisser l'air circuler et aider les ventileuses à garder le couvain vers 35 °C. Ce n'est pas un essaimage, qui lui se prépare avec des cellules royales.",
    gesture: "Bon geste : vérifier la place et l'eau proche, retirer la plaque de fond s'il fait très chaud, donner de l'ombre l'après-midi si possible. Observer sans ouvrir en pleine chaleur.",
    lessonId: "barbe-ventilation", lessonTitle: "Barbe et ventilation" },
  { id: "couvain-froid", level: "intermediaire", title: "Du couvain mort au bord du cadre",
    question: "Après une nuit de gel au printemps, le bord d'un cadre montre du couvain mort, grisâtre, que les abeilles commencent à nettoyer. Que s'est-il passé ?",
    choices: ["La loque, à coup sûr", "Le couvain des bords a pris froid : la colonie trop petite n'a pas pu tout réchauffer", "C'est le varroa qui a mangé les larves"],
    answer: 1, hint: "Au printemps, la ponte peut dépasser la capacité de chauffage de la colonie.",
    explain: "Au printemps, une colonie qui pond fort peut étendre son couvain plus vite que sa population ne peut le réchauffer. Un retour de froid tue le couvain des bords, que les nettoyeuses évacuent. Ce n'est pas forcément une maladie.",
    gesture: "Bon geste : ne pas conclure trop vite, vérifier réserves et population, resserrer le nid avec des partitions si la colonie est petite, et surveiller la reprise les jours suivants.",
    lessonId: "ponte-couvain", lessonTitle: "De l'œuf à l'abeille : larve, nymphe, imago" },
  { id: "bulles-pot-miel", level: "intermediaire", title: "Des bulles dans le pot de miel",
    question: "Un pot de miel récolté l'été dernier fait des bulles, sent la levure et le couvercle a gonflé. Qu'est-il arrivé ?",
    choices: ["Le miel a cristallisé, c'est normal", "Le miel était trop humide à la récolte : il a fermenté", "Le pot a été mal fermé, rien de plus"],
    answer: 1, hint: "Bulles et odeur de levure ne sont pas la cristallisation.",
    explain: "Un miel trop humide, récolté pas assez operculé, fermente : les levures transforment les sucres, produisent du gaz et une odeur aigre. Le miel prêt contient moins d'environ 18 % d'eau ; la limite légale est 20 %.",
    gesture: "Bon geste : ne pas vendre un miel fermenté. La prochaine fois, récolter des cadres operculés aux trois quarts au moins, faire le test de la secousse, et mesurer au réfractomètre si possible.",
    lessonId: "extraction-miel", lessonTitle: "Extraire et mettre en pots" },
  { id: "ponte-ouvrieres", level: "confirme", title: "Plusieurs œufs par cellule",
    question: "Colonie sans reine depuis longtemps : tu trouves plusieurs œufs par cellule, collés aux parois, et un couvain de mâles épars dans des cellules d'ouvrières. Que se passe-t-il ?",
    choices: ["La reine pond très fort, tout va bien", "Des ouvrières pondeuses ont pris le relais : la colonie est en fin de course", "Ce sont des cellules royales en préparation"],
    answer: 1, hint: "Une reine pond un œuf au fond de la cellule ; plusieurs œufs aux parois racontent une autre histoire.",
    explain: "Sans reine ni jeune couvain, certaines ouvrières se mettent à pondre. Leurs œufs, non fécondés, ne donnent que des mâles. Plusieurs œufs par cellule, collés aux parois faute d'abdomen assez long, sont le signe classique des ouvrières pondeuses.",
    gesture: "Bon geste : une colonie à ouvrières pondeuses accepte très mal une nouvelle reine. Souvent on secoue les abeilles loin du rucher et on récupère le matériel, plutôt que de s'acharner. La prévention : ne jamais laisser une colonie orpheline sans solution.",
    lessonId: "reine-remérage", lessonTitle: "La reine et le remérage" },
  { id: "varroa-chute", level: "confirme", title: "Des points bruns sur le lange",
    question: "Sur le lange graissé glissé 3 jours sous la ruche, tu comptes 90 varroas tombés, soit 30 par jour, en fin d'été. Que conclure ?",
    choices: ["C'est faible, on attend l'hiver", "C'est une chute très élevée : infestation forte, traiter sans attendre, sans hausses", "Le lange attire les varroas, le chiffre ne veut rien dire"],
    answer: 1, hint: "En fin d'été, quelques varroas par jour suffisent à alerter ; 30 par jour, c'est énorme.",
    explain: "La chute naturelle sur lange donne une image de l'infestation. En fin d'été, au-delà de quelques varroas par jour, la colonie est en danger ; 30 par jour annonce un effondrement proche si on ne traite pas, car les abeilles d'hiver naissent parasitées.",
    gesture: "Bon geste : retirer les hausses de récolte, traiter avec un produit autorisé selon la notice, puis recontrôler la chute après traitement pour vérifier l'efficacité.",
    lessonId: "compter-varroa", lessonTitle: "Compter le varroa" },

];

export const DIAGNOSTIC_LEVELS: { id: DiagnosticLevel; label: string; badge: string }[] = [
  { id: "debutant", label: "Débutant", badge: "Œil débutant" },
  { id: "intermediaire", label: "Intermédiaire", badge: "Œil intermédiaire" },
  { id: "confirme", label: "Confirmé", badge: "Œil confirmé" },
];

const DIAGNOSTIC_LEVEL_BY_ID: Record<string, DiagnosticLevel> = {
  "couvain-sain": "debutant",
  "cellule-royale": "debutant",
  "fondatrice-frelon": "debutant",
  "couvain-mosaique": "intermediaire",
  "ailes-deformees": "intermediaire",
  "opercules-suspects": "confirme",
};

export function diagnosticLevelOf(d: Diagnostic): DiagnosticLevel {
  return d.level ?? DIAGNOSTIC_LEVEL_BY_ID[d.id] ?? "intermediaire";
}

export const ORIGINAL_DIAGNOSTIC_IDS = [
  "couvain-sain",
  "cellule-royale",
  "couvain-mosaique",
  "ailes-deformees",
  "fondatrice-frelon",
  "opercules-suspects",
];

let orderedDiagnosticsCache: Diagnostic[] | null = null;
export function diagnosticsOf(s: GameState) {
  const done = idSet(s, "diagDone");
  const levelOrder: Record<DiagnosticLevel, number> = { debutant: 0, intermediaire: 1, confirme: 2 };
  if (!orderedDiagnosticsCache) {
    orderedDiagnosticsCache = [...DIAGNOSTICS].sort(
      (a, b) => levelOrder[diagnosticLevelOf(a)] - levelOrder[diagnosticLevelOf(b)],
    );
  }
  const ordered = orderedDiagnosticsCache;
  const levels = DIAGNOSTIC_LEVELS.map((level) => {
    const cases = ordered.filter((d) => diagnosticLevelOf(d) === level.id);
    const doneCount = cases.filter((d) => done.has(d.id)).length;
    return {
      id: level.id,
      label: level.label,
      badgeLabel: level.badge,
      total: cases.length,
      doneCount,
      unlockedCount: cases.filter((d) => diagnosticUnlocked(s, d)).length,
      badge: doneCount >= cases.length,
    };
  });
  return {
    cases: ordered.map((d) => {
      const level = diagnosticLevelOf(d);
      const unlocked = diagnosticUnlocked(s, d);
      return {
        id: d.id,
        level,
        levelLabel: DIAGNOSTIC_LEVELS.find((l) => l.id === level)?.label ?? level,
        title: d.title,
        // Cas verrouillé : ni question ni réponses, seulement le titre et
        // l'indice de quand il se débloquera.
        question: unlocked ? d.question : "",
        choices: unlocked ? d.choices : [],
        done: done.has(d.id),
        unlocked,
        unlockHint: unlocked ? "" : unlockHintOf(s, "cas", d.id, level),
        // L'explication et les étiquettes du dessin n'apparaissent qu'après
        // la bonne réponse : avant, on observe et on réfléchit.
        explain: done.has(d.id) ? d.explain : "",
        gesture: done.has(d.id) ? d.gesture : "",
        lessonId: d.lessonId,
        lessonTitle: d.lessonTitle,
        points: 3,
      };
    }),
    levels,
    doneCount: ordered.filter((d) => done.has(d.id)).length,
    unlockedCount: ordered.filter((d) => diagnosticUnlocked(s, d)).length,
    total: DIAGNOSTICS.length,
    badge: ordered.every((d) => done.has(d.id)),
    originalBadge: ORIGINAL_DIAGNOSTIC_IDS.every((id) => done.has(id)),
  };
}

// ---------- Guide du débutant ----------
// Une seule carte « Le conseil de l'apiculteur » à la fois, au bon moment selon
// l'état réel de la colonie et la saison. Fermable avec « Compris »,
// relisible dans le carnet de l'almanach. Aucune notification extérieure.

export interface Lesson {
  id: string;
  level?: GameMode; // absent = base enfant
  chapter: string;
  title: string;
  triggerLabel: string; // quand elle apparaît, dit simplement dans le carnet
  what: string; // ce qui se passe
  why: string; // pourquoi
  when: string; // quand agir
  how: string; // comment faire, dans le jeu et en vrai
  mistake: string; // l'erreur de débutant à éviter
  points: number;
  trigger: (s: GameState) => boolean;
  priority: (s: GameState) => number;
  urgent?: (s: GameState) => boolean;
  alwaysUnlocked?: boolean; // ancien repère, sans effet : le déblocage progressif commande (voir ESSENTIAL_LESSON_IDS)
}

export const LESSONS: Lesson[] = [
  {
    id: "petite-colonie",
    chapter: "1 · L'abeille et la colonie",
    title: "Ton essaim hiverné démarre",
    triggerLabel: "Au tout début, le 1er mars, sur 6 cadres",
    what: "Tu pars avec un essaim hiverné acheté sur 6 cadres : une reine de l’année précédente déjà en ponte, environ 10 000 ouvrières, du couvain à tous les stades et des réserves. Ce n’est pas une division avec une poignée d’abeilles : la colonie a déjà passé l’hiver et peut grandir vite dès les premiers pollens.",
    why: "La reine a repris sa ponte en fin d'hiver : au 1er mars, le couvain grandit, les butineuses sortent chercher le pollen les jours doux et une première visite courte est possible. La ponte monte très fort au printemps : il faut surveiller nourriture et place (mars est le mois de la faim), préparer la hausse vers 8 cadres occupés, avant le colza de début avril si possible et au plus tard en été.",
    when: "Surveille les réserves dès maintenant. Dès la première année, un vrai surplus operculé dans la hausse peut se récolter au printemps comme en été, si le corps garde de quoi vivre ; le miel du corps reste toujours aux abeilles.",
    how: "Dans le jeu, si les réserves baissent, achète sirop ou candi au Magasin puis utilise « Nourrir » : le nourrisseur se pose au-dessus du corps. Au début du printemps, un sirop léger en petites quantités simule une miellée. En vrai, on nourrit le soir, sans en renverser dehors pour ne pas attirer les pillardes.",
    mistake: "Donner trop de sirop d'un coup au printemps : les abeilles le stockent dans le nid à couvain, la reine a moins de place pour pondre, c'est l'inverse du but recherché. La stimulation se fait en petites quantités régulières. Et on nourrit le soir, sans renverser de sirop au rucher, pour éviter le pillage.",
    points: 2,
    trigger: (s) => colonyAgeDays(s) < 45,
    priority: () => 90,
  },
  {
    id: "ponte-couvain",
    chapter: "1 · L'abeille et la colonie",
    title: "De l’œuf à l’abeille : larve, nymphe, imago",
    triggerLabel: "Quand la reine pond et que les premiers œufs sont là",
    what: "Avant l’abeille adulte, il y a plusieurs noms, selon le stade. L’œuf reste 3 jours au fond de l’alvéole. Il éclot en larve : blanche, en forme de C, en cellule ouverte, nourrie par les nourrices. Chez l’ouvrière, la larve grandit environ 6 jours ; vers le 9e jour après la ponte, les ouvrières ferment l’alvéole avec un opercule de cire. Juste après cette operculation, on parle de prénymphe : elle s’allonge, tisse son cocon et se prépare à changer de forme. Puis vient la nymphe, sous l’opercule : pattes, ailes, yeux et corps de l’abeille se forment pendant la métamorphose. Chez l’ouvrière, prénymphe et nymphe restent environ 12 jours sous l’opercule. Au bout de 21 jours en tout, l’imago — l’abeille adulte — découpe l’opercule de l’intérieur et sort. Ensemble, œufs, larves, prénymphes et nymphes s’appellent le couvain : couvain ouvert pour les œufs et les larves visibles, couvain operculé pour les prénymphes et les nymphes cachées sous la cire.",
    why: "Ton essaim hiverné arrive déjà avec du couvain à tous les stades : les premiers imagos sortent donc dès mars, sans attendre 3 semaines. Ensuite, ça s’accélère, car plus il y a d’abeilles adultes, plus la reine peut pondre fort, jusqu’à environ 1 500 œufs par jour en pleine saison. Le calendrier change selon l’individu : reine en 16 jours environ (3 jours d’œuf, environ 5,5 jours de larve, operculation vers le 8e jour, puis prénymphe et nymphe sous l’opercule) ; ouvrière en 21 jours (3 + environ 6 + environ 12 sous l’opercule) ; faux-bourdon en 24 jours (3 jours d’œuf, environ 6,5 à 7 jours de larve, operculation vers le 10e jour, puis environ 14 jours sous l’opercule). Ce sont des durées moyennes, à quelques heures ou un jour près selon la température du nid.",
    when: "Regarde sans ouvrir trop souvent. Pour observer, enfume d’abord, ouvre la visite dans « Dans la ruche », puis touche un cadre : œufs et larves sont le couvain ouvert ; les alvéoles fermées sont le couvain operculé, où se cachent prénymphes et nymphes.",
    how: "En vrai, on reconnaît les œufs debout comme de minuscules grains de riz, les larves blanches en C dans les cellules ouvertes, et les opercules bombés couleur biscuit. Sous ces opercules, on ne voit pas directement si c’est encore une prénymphe ou déjà une nymphe : dans le jeu, le compteur les regroupe donc clairement sous « couvain operculé (prénymphes + nymphes) ».",
    mistake: "Ouvrir la ruche tous les jours pour regarder. Chaque visite refroidit le couvain et stresse les abeilles. Une visite courte, par beau temps, suffit.",
    points: 2,
    trigger: (s) => broodCounts(s).eggs > 0 && s.totalBirths === 0,
    priority: () => 80,
  },
  {
    id: "enfumoir",
    chapter: "2 · Dans la ruche",
    title: "Pourquoi enfumer avant d'ouvrir ?",
    triggerLabel: "Avant ta première visite des cadres",
    what: "L'enfumoir envoie une fumée froide et blanche. Elle n'endort pas les abeilles : elle brouille et masque la phéromone d'alarme des gardiennes, cette odeur de banane qui appelle les autres à défendre la ruche. En plus, beaucoup d'abeilles se gorgent de miel, comme si elles préparaient un départ en cas d'incendie : le ventre plein, elles sont moins promptes à piquer.",
    why: "Sans enfumage, les gardiennes donnent l'alerte, la colonie se met en défense et la visite devient pénible pour tout le monde, avec des piqûres à la clé. Bien enfumée, la colonie reste calme, les abeilles redescendent entre les cadres et on peut travailler doucement.",
    when: "À chaque visite, par beau temps calme, quand les butineuses sont dehors. Jamais en hiver, sauf urgence : la grappe doit garder sa chaleur.",
    how: "Dans le jeu, achète un enfumoir (25 €, une fois par colonie) dans « Dans la ruche », puis suis les 4 étapes, toit soulevé avant le couvre-cadres. En vrai : enfumoir allumé avant d'ouvrir, combustible naturel sec non traité (carton, copeaux, herbe sèche, bouse séchée…), fumée testée tiède à la main, jamais chaude ni en flamme. 2 à 3 petites bouffées à l'entrée, on attend 1 à 2 minutes, on soulève le toit et on le pose à côté, puis on soulève doucement le couvre-cadres, une légère bouffée dessous si besoin. Petites bouffées sur le dessus des cadres seulement si les abeilles montent et sont nerveuses, jamais directement sur la reine ni sur le couvain ouvert. Sécurité : jamais dans l'herbe sèche, extinction complète après la visite.",
    mistake: "Ouvrir sans enfumer, ou enfumer comme pour assommer la colonie. Trop de fumée affole les abeilles, fait courir la reine sur les cadres et peut donner un goût au miel des hausses. Le bon geste, c'est peu de fumée, froide, au bon moment.",
    points: 2,
    trigger: (s) => !(s.smokerOwned ?? false) || (s.flags.framesObserved ?? 0) > 0,
    priority: () => 30,
  },
  {
    id: "visite-douce",
    chapter: "3 · Les saisons de l'apiculteur",
    title: "Visiter sa ruche en douceur",
    triggerLabel: "Quand la colonie commence à grandir",
    what: "Visiter, c'est ouvrir la ruche pour vérifier : la reine pond-elle, y a-t-il des réserves, de la place, des signes de maladie ?",
    why: "Une visite bien faite te dit tout, sans déranger longtemps. Une visite brutale écrase des abeilles, refroidit le couvain et rend la colonie nerveuse.",
    when: "Par beau temps calme, en journée quand les butineuses sont dehors. Jamais en hiver, sauf urgence : la grappe doit garder sa chaleur.",
    how: "En vrai comme dans le jeu : enfumoir allumé, 2-3 petites bouffées à l'entrée, on attend 1 à 2 minutes, on soulève doucement le couvre-cadres puis les cadres sans les cogner, on referme vite. Dans le jeu, les cadres ne se voient que pendant une visite ouverte après enfumage ; les compteurs et le journal, eux, restent consultables en permanence.",
    mistake: "Trop de fumée, ou visiter sous la pluie. Les abeilles deviennent agressives et le couvain prend froid.",
    points: 2,
    trigger: (s) => s.workers >= 100,
    priority: () => 40,
  },
  {
    id: "nectar-pollen-miel",
    chapter: "2 · Dans la ruche",
    title: "Nectar, pollen et miel : qui sert à quoi",
    triggerLabel: "Quand les butineuses rapportent nectar et pollen",
    what: "Le nectar, c’est le jus sucré des fleurs, pas encore du miel. Les abeilles le font sécher dans les alvéoles : il devient du miel. Le pollen, en pelotes colorées sur les pattes arrière, sert surtout à nourrir les larves, par l’intermédiaire des nourrices.",
    why: "Sans pollen, pas de larves bien nourries, donc pas de nouvelles abeilles. Sans miel, la colonie meurt de faim quand il n'y a plus de fleurs.",
    when: "Regarde les couleurs des pelotes : elles changent selon les fleurs du moment, saule et noisetier en mars, pissenlit en avril, colza ensuite.",
    how: "Dans le jeu, les compteurs Nectar, Pollen et Miel te montrent les trois séparément. Le miel du corps appartient aux abeilles ; seul le miel operculé des hausses est pour toi.",
    mistake: "Prendre le miel du corps. C'est le garde-manger des abeilles, on n'y touche jamais.",
    points: 2,
    trigger: (s) => s.nectarKg > 0.5 || s.pollenKg > 0.2,
    priority: () => 45,
  },
  {
    id: "organisation-ruche",
    chapter: "2 · Dans la ruche",
    title: "Comment la ruche est organisée",
    triggerLabel: "Quand le couvain est en place au centre du corps",
    what: "Dans un vrai Dadant, le corps compte 10 grands cadres et chaque hausse 9 cadres plus courts. Tout est rangé : le nid à couvain est au milieu du corps, sur les cadres du centre (5 et 6 d'abord). En grandissant, la colonie bâtit et occupe les cadres voisins, symétriquement vers l'extérieur. Les cadres de bord, les cadres de rive (1 et 10, puis 2 et 9), sont bâtis et occupés en dernier.",
    why: "Au centre, la chaleur du couvain est mieux gardée. Les réserves de miel du corps sont rangées surtout sur les cadres de rive, avec une couronne de miel en haut des cadres de couvain, et le pollen en anneau autour du couvain, à portée des nourrices.",
    when: "Quand tu visites ou que tu touches un cadre dans le jeu : regarde où sont les œufs (au centre), où est le miel (surtout aux rives). Si le couvain touche les cadres de rive, la colonie est à l'étroit : c'est un signe pour poser une hausse ou diviser.",
    how: "Dans le jeu, les cadres du corps sont numérotés de 1 à 10 et étiquetés « cadre de couvain » ou « cadre de rive » ; ceux d'une hausse sont numérotés de 1 à 9. Le dessus des cadres est toujours le même bois brun propolisé : ce qui change de couleur dessous, c'est la cire bâtie, la cire gaufrée, le miel ou le couvain. En vrai, on remet toujours les cadres dans le même ordre et le même sens après une visite, pour ne pas casser l'organisation des abeilles.",
    mistake: "Mélanger l'ordre des cadres, mettre un cadre de miel au milieu du couvain, ou écarter les cadres de couvain d'une petite colonie. Le nid se refroidit et la ponte ralentit.",
    points: 2,
    trigger: (s) => broodCounts(s).total > 0 && s.workers >= 20,
    priority: () => 46,
  },
  {
    id: "poser-hausse",
    chapter: "5 · La hausse",
    title: "Quand poser une hausse",
    triggerLabel: "Quand les cadres du bas, dans le corps, sont quasiment pleins",
    what: "La hausse, c'est l'étage de 9 cadres plus courts qu'on pose sur le corps de 10 grands cadres pour que les abeilles y stockent le miel de la miellée. C'est ce miel-là que tu récolteras. On la pose quand les cadres du bas, dans le corps, sont quasiment pleins.",
    why: "Posée au bon moment, elle donne de la place et le miel monte dans la hausse. Mais si on tarde, la colonie manque de place, elle se sent à l'étroit et elle va faire des cellules royales pour un futur essaimage : la moitié de tes abeilles peut partir. Posée trop tôt sur une colonie faible, au contraire, elle refroidit le nid.",
    when: "Au printemps ou en été, quand la colonie couvre bien les cadres du corps (dans le jeu, environ 2 500 ouvrières et les cadres bâtis ; en vrai, environ 8 cadres couverts d'abeilles sur 10) et qu'une miellée démarre. La deuxième hausse se pose quand la première arrive à 7 cadres pleins sur 9. Pas trop tôt : une hausse posée sur une colonie encore faible refroidit le nid et freine le développement.",
    how: "Dans le jeu, touche « Ajouter une hausse » (35 € la première fois, hausse Dadant de 9 cadres, ensuite elle t'appartient et la reposer est gratuit). En vrai, on pose la hausse avec ses 9 cadres, parfois une grille à reine dessous pour que la reine ne ponde pas dedans.",
    mistake: "Traîner quand le corps est quasiment plein (cellules royales et essaimage en préparation), poser trop tôt sur une colonie faible, et laisser les hausses en automne et en hiver, quand les abeilles doivent chauffer un volume plus petit, en grappe dans le corps.",
    points: 2,
    trigger: (s) => corpsApprochePlein(s) || s.hausses > 0,
    priority: (s) => (corpsQuasimentPlein(s) && s.hausses === 0 ? 92 : 65),
    urgent: (s) => corpsQuasimentPlein(s) && s.hausses === 0,
  },
  {
    id: "recolter-operculé",
    chapter: "7 · Récolte",
    title: "Récolter seulement le miel operculé",
    triggerLabel: "Quand du miel operculé attend dans les hausses",
    what: "Quand le miel est mûr, les abeilles ferment l'alvéole avec un couvercle de cire : l'opercule. C'est le signe que le miel est prêt.",
    why: "Le miel non operculé contient trop d'eau : trop humide, il peut fermenter dans le pot. On récolte des cadres operculés aux trois quarts au minimum. Attention au miel de colza : il cristallise très vite, on l'extrait sans traîner après la miellée.",
    when: "Dès la première année, au printemps comme en été, on récolte seulement le vrai surplus operculé des hausses, si les réserves du corps restent suffisantes. Jamais le miel du corps, et jamais en automne ni en hiver : ce qui reste est pour les abeilles.",
    how: "Dans le jeu, touche « Récolter le miel » : seul l'operculé des hausses part en stock, et tu récupères la cire des opercules pour faire des bougies. En vrai, on brosse les abeilles des cadres, on désopercule, on extrait, on laisse décanter, puis on met en pots.",
    mistake: "Récolter trop tôt, miel pas mûr, ou tout prendre en fin de saison et laisser la colonie mourir de faim l'hiver.",
    points: 2,
    trigger: (s) => s.honeyHausseCappedKg >= 1 || s.harvestedTotalKg > 0,
    priority: () => 70,
  },
  {
    id: "fiche-visite",
    chapter: "8 · Varroa",
    title: "La fiche de visite : noter pour ne pas perdre le fil",
    triggerLabel: "À chaque visite enfumée",
    what: "À chaque ouverture, l'apiculteur note : date, cadres d'abeilles, couvain, réserves, œufs vus, reine vue ou non, cellules royales, humeur de la colonie et geste fait. Dans le jeu, la fiche se remplit toute seule à chaque visite enfumée et s'affiche dans Santé de la colonie, avec la comparaison à la visite précédente.",
    why: "Sans notes, dès la troisième ruche on confond tout : quelle colonie avait des cellules, laquelle manquait de réserves, quand la reine a été vue pour la dernière fois. La fiche transforme des impressions en suivi.",
    when: "À chaque visite, avant de refermer. En saison d'essaimage, visites tous les 7 à 9 jours ; la fiche montre si le couvain monte, si les réserves fondent ou si les cellules royales apparaissent.",
    how: "Dans le jeu, ouvre après enfumage : la fiche note cadres d'abeilles estimés, couvain total, réserves du corps, œufs vus, reine vue ou non (on ne la voit pas à tous les coups, les œufs frais suffisent), cellules royales et humeur selon la race. Compare avec la visite précédente juste en dessous.",
    mistake: "Chercher la reine à tout prix en gardant la ruche ouverte longtemps : des œufs frais, debout au fond des cellules, prouvent qu'elle pondait il y a moins de 3 jours. Et ne rien noter en se disant qu'on s'en souviendra.",
    points: 2,
    trigger: (s) => (s.visitLog?.length ?? 0) > 0 || s.smokerOwned === true,
    priority: () => 45,
  },
  {
    id: "frequence-visites",
    chapter: "8 · Varroa",
    title: "À quelle fréquence visiter ?",
    triggerLabel: "Après ta première visite, pour prendre le bon rythme",
    what: "Au printemps, en saison d'essaimage, on visite tous les 7 à 10 jours pour chercher les cellules royales. En été, tous les 14 à 21 jours suffit le plus souvent. En automne, visites courtes pour les réserves et le traitement. En hiver, on n'ouvre pas : on soupèse.",
    why: "Ouvrir trop souvent stresse la colonie, refroidit le couvain, ralentit la ponte et augmente le risque d'écraser la reine entre deux cadres. Ne jamais ouvrir en saison, c'est laisser passer un essaimage ou un problème de reine.",
    when: "Par beau temps, en journée, quand les butineuses sont dehors. Éviter pluie, vent fort et froid.",
    how: "Dans le jeu, la page Santé affiche ta dernière ouverture et la prochaine visite conseillée selon la saison. Ta fiche de visite se remplit à chaque ouverture.",
    mistake: "Ouvrir tous les deux jours par curiosité, ou visiter longuement par mauvais temps.",
    points: 2,
    trigger: (s) => (s.visitLog?.length ?? 0) > 0,
    priority: () => 40,
  },
  {
    id: "compter-varroa",
    chapter: "8 · Varroa",
    title: "Compter le varroa : sucre glace et lange",
    triggerLabel: "Régulièrement en saison, avant de traiter",
    what: "Deux méthodes douces : le sucre glace — environ 300 abeilles secouées dans du sucre glace, les varroas tombent, les abeilles survivent — et la chute naturelle sur un lange graissé glissé sous la ruche 48 h, sans ouvrir. Le résultat se lit en varroas pour 100 abeilles, et la courbe dans l'année montre la montée.",
    why: "Traiter à l'aveugle ou trop tard sont les deux erreurs classiques. Compter dit si on est sous le seuil, proche, ou en danger, et si le traitement a marché.",
    when: "Repères du jeu : seuil environ 1 pour 100 abeilles au printemps et en hiver, 2 en été et en automne, danger au-delà de 3, surtout en fin d'été quand naissent les abeilles d'hiver. Comptages réguliers en saison, environ toutes les semaines ou deux.",
    how: "Dans le jeu, boutons « Comptage sucre glace » et « Chute naturelle (lange) » dans Santé de la colonie : résultat, conseil selon la saison et courbe. Traitement seulement produit autorisé selon la notice, après la récolte d'été et en hiver hors couvain, jamais avec les hausses en place.",
    mistake: "Compter une seule fois et se rassurer pour l'année, traiter avec les hausses, ou attendre les ailes déformées : à ce stade, la colonie est déjà très atteinte.",
    points: 2,
    trigger: (s) => s.varroaMites > 0 || (s.varroaCounts?.length ?? 0) > 0,
    priority: () => 58,
  },
  {
    id: "poids-hivernage",
    chapter: "8 · Varroa",
    title: "Soupeser la ruche : le poids avant l'hiver",
    triggerLabel: "Dès la fin d'été, avant l'hiver",
    what: "Une Dadant 10 cadres prête pour l'hiver pèse environ 32 à 35 kg au total : environ 18 kg de matériel vide, cadres inclus, les abeilles, et surtout 12 à 15 kg de réserves minimum, 15 à 20 kg en sécurité selon la région et la force de la colonie. Dans le jeu, le poids total estimé et les réserves seules sont affichés en haut, avec une jauge et une courbe dans Santé.",
    why: "Le joueur qui ne regarde pas le poids découvre au printemps une ruche morte de faim, abeilles la tête dans les alvéoles vides. Et une ruche lourde mais pleine de varroas meurt aussi : poids et comptage varroa vont ensemble.",
    when: "Fin d'été et automne : soupeser, compléter tôt au sirop épais si la ruche est légère. En hiver, on soupèse sans ouvrir ; candi sur le trou de nourrissement seulement si elle est légère.",
    how: "Dans le jeu, regarde la ligne poids en haut : total estimé, réserves, jauge verte, orange ou rouge en automne et en hiver, et la courbe de poids dans Santé. Nourris au sirop épais tôt en automne, compte le varroa et traite après la récolte puis en hiver hors couvain, jamais avec les hausses.",
    mistake: "Croire qu'une ruche de 22 kg au total est prête pour l'hiver : 22 kg, c'est à peine le matériel et les abeilles, presque sans réserves. Autre erreur : nourrir au sirop liquide en plein hiver, ou traiter le varroa avec les hausses.",
    points: 2,
    trigger: (s) => seasonOf(dayOfYear(s.gameDay)) === "automne" || hiveWeight(s).reservesKg < 8,
    priority: () => 66,
  },
  {
    id: "varroa",
    chapter: "8 · Varroa",
    title: "Le varroa, l'ennemi caché",
    triggerLabel: "Quand les premiers varroas sont détectés",
    what: "Le varroa est un petit acarien parasite. Il se reproduit caché dans le couvain operculé, affaiblit les abeilles et transmet des virus. Sans traitement, une colonie meurt en 1 à 3 ans.",
    why: "On ne le voit presque pas au début. Quand on voit des abeilles aux ailes déformées, c'est déjà grave. Il faut donc compter et traiter avant que ça déborde.",
    when: "Deux moments clés : après la récolte d'été, quand les hausses sont retirées, et en hiver hors couvain, quand le traitement marche le mieux. Jamais avec les hausses de récolte en place.",
    how: "Dans le jeu, surveille le pourcentage dans « Santé de la colonie » : plus de 3 varroas pour 100 abeilles en fin d'été, c'est le danger, traite (18 €, sans les hausses, puis 14 jours d'attente avant de remettre une hausse). En vrai, on compte : chute naturelle sur un lange graissé sous la ruche, ou comptage au sucre glace sur un échantillon d'abeilles. Le traitement de fin d'été, après la récolte, protège les abeilles d'hiver qui naissent à ce moment-là ; celui d'hiver, hors couvain, finit le travail. Produit autorisé, en suivant la notice.",
    mistake: "Traiter avec les hausses en place (le produit contaminerait ton miel), ou attendre de voir les dégâts pour agir.",
    points: 2,
    trigger: (s) => s.varroaMites > 0,
    priority: (s) => (varroaPercent(s) > 3 ? 100 : 60),
    urgent: (s) => varroaPercent(s) > 3,
  },
  {
    id: "frelon",
    chapter: "9 · Frelon asiatique",
    title: "Frelon asiatique : piéger et protéger",
    triggerLabel: "Au printemps pour les fondatrices, et quand la pression monte",
    what: "Au printemps, une fondatrice démarre un petit nid primaire sous abri. Le nid grossit l'été, souvent haut dans un arbre, puis en fin d'été et en automne les ouvrières frelons se postent en vol stationnaire devant la planche d'envol et saisissent les butineuses au retour. Le principal dégât n'est pas seulement les abeilles attrapées : c'est la paralysie du butinage, au moment de préparer les abeilles d'hiver. Sur la carte du jeu, le nid est dans un grand arbre en lisière du bois de châtaigniers : plus ton rucher est proche, surtout à moins d'environ 2 km, plus la pression monte. En hiver, l'ancien nid est vide et inactif. Le frelon asiatique saisit les butineuses en plein vol, en vol stationnaire : compte environ 7 à 8 abeilles par jour et par frelon. Attention aussi au frelon européen, plus gros, roux et jaune : utile dans la nature, mais il imite l'asiatique et entre carrément dans une ruche qui a très peu d'abeilles, surtout entrée large sans porte : il pille le miel et peut détruire la petite colonie. Porte anti-frelon, réduction d'entrée et partitions protègent les colonies faibles.",
    why: "Une fondatrice capturée au printemps, c'est un nid en moins. En saison, piège sélectif, porte anti-frelon et colonie forte réduisent le stress et laissent les butineuses travailler. L'abeille noire, plus défensive, met des gardiennes plus réactives à l'entrée et peut rarement tuer un frelon posé, attaqué en groupe et piqué entre les segments ; mais ce n'est pas une immunité. La boule thermique qui tue le frelon est celle d'Apis cerana, l'abeille asiatique : chez Apis mellifera, le frelon s'en sort le plus souvent.",
    when: "Piégeage des fondatrices au printemps, après les gelées, quand il fait plus de 12 °C. Prédation surtout fin d'été et automne : pièges renouvelés, porte anti-frelon dès que les frelons rôdent, surtout en disette. Un nid actif repéré se signale sans attendre ; un nid vide en hiver ne se détruit pas.",
    how: "Dans le jeu, regarde le nid et sa distance dans « Carte de mon rucher », touche « Piège sélectif 2 blocs » (45 € la première fois, modèle durable à un bloc de capture de chaque côté et appât au centre, puis appât seul à renouveler environ toutes les 3 semaines), pose la porte anti-frelon dans le bloc Rucher, puis « Signaler le nid » : jour 0 signalement à la mairie / au référent, vers le jour 3 transmission au destructeur professionnel, vers le jour 14 destruction et pression en baisse. Dans le jeu le signalement est gratuit ; en vrai la prise en charge dépend de la commune. Après destruction, un autre nid peut réapparaître plus tard ailleurs ; un bon piégeage de printemps, avec beaucoup de fondatrices capturées, réduit nettement la probabilité, la taille et la pression des nids suivants, sans les supprimer à coup sûr. En vrai, même règle : on signale à la mairie ou au référent frelon, un professionnel détruit le nid. Piège sélectif à 2 blocs de capture et appât central, muselière ou entrée réduite.",
    mistake: "Détruire un nid soi-même, s'en approcher, ou utiliser des pièges bouteilles qui noient abeilles et insectes utiles. Jamais de bouteille : piège sélectif à blocs de capture grillagés, au bon moment, avec des sorties pour les petits insectes. Et ne pas compter sur les abeilles pour régler le problème toutes seules.",
    points: 2,
    trigger: (s) =>
      effectiveHornetPressure(s) > 0.18 ||
      hornetStress(s) > 0.12 ||
      s.hornetCapturedQueens > 0 ||
      (seasonOf(dayOfYear(s.gameDay)) === "printemps" && s.workers > 300),
    priority: (s) => (hornetStress(s) > 0.45 ? 95 : 55),
    urgent: (s) => hornetStress(s) > 0.45,
  },
  {
    id: "essaimage-division",
    chapter: "6 · Essaimage",
    title: "Essaimage et division",
    triggerLabel: "Quand la colonie est forte et prépare des cellules royales",
    what: "Quand la ruche est pleine, surtout d'avril à juin, la colonie prépare un essaimage : la vieille reine part avec environ la moitié des abeilles, et une jeune reine naît dans la ruche. Les cellules royales, en forme de cacahuète, sont le signal ; une fois operculées, le départ peut arriver dans 1 à 4 jours.",
    why: "C'est la façon naturelle pour les abeilles de se multiplier. Pour l'apiculteur, un essaim perdu, c'est la moitié de la colonie et de la récolte qui s'envole.",
    when: "D'avril à juin, visite les colonies fortes tous les 7 à 9 jours pour voir les cellules royales à temps. Cellules operculées : décide vite, le départ est proche.",
    how: "Dans le jeu, choisis « Diviser » dans le bloc Rucher : la vieille reine part avec un essaim artificiel que tu installes en ruchette (70 €), et une jeune reine naît ici en 16 jours. Tu choisis même sa race, noire ou Buckfast. Ou laisse partir l'essaim : il se posera en grappe dans l'arbre, visible sur la vue extérieure, et tu auras 2 jours de jeu pour le cueillir — ruchette sous la branche, secousse douce, laisser rentrer, vérifier la reine, nourrir. Après 2 jours, il s'envole définitivement.",
    mistake: "Détruire les cellules royales sans réfléchir. La colonie peut se retrouver sans reine, ou essaimer quand même.",
    points: 2,
    trigger: (s) => s.swarmPendingUntilDay != null || (s.workers >= 12000 && seasonOf(dayOfYear(s.gameDay)) === "printemps"),
    priority: (s) => (s.swarmPendingUntilDay != null ? 100 : 62),
    urgent: (s) => s.swarmPendingUntilDay != null,
  },
  {
    id: "reine-remérage",
    chapter: "1 · L'abeille et la colonie",
    title: "La reine vieillit : le remérage",
    triggerLabel: "Quand la reine a plus de 2 ans et demi ou qu'une cellule royale est en cours",
    what: "Une reine vit environ 3 ans. En vieillissant, elle pond de moins en moins. Les abeilles le sentent et élèvent une nouvelle reine en cellule royale : naissance en 16 jours, puis vol de fécondation par beau temps, puis la ponte reprend.",
    why: "Sans reine qui pond bien, la colonie décline doucement. Le remérage naturel remplace la reine sans que tu aies à intervenir.",
    when: "Quand tu vois une cellule royale hors période d'essaimage, laisse faire. La ponte fait une pause de quelques jours, c'est normal.",
    how: "Dans le jeu, l'âge de ta reine est écrit près des cadres, et tu peux choisir la race de la jeune reine. En vrai, on surveille que la jeune reine pond bien 2 à 3 semaines après sa naissance.",
    mistake: "S'inquiéter de la pause de ponte et ouvrir la ruche sans arrêt. La jeune reine a besoin de calme et de beau temps pour son vol de fécondation.",
    points: 2,
    trigger: (s) => s.queenCellStartedDay != null || queenAgeDays(s) > 365 * 2.5 || s.queenCount > 1,
    priority: () => 58,
  },
  {
    id: "hiver-grappe",
    chapter: "10 · Hiver",
    title: "L'hiver en grappe et le candi",
    triggerLabel: "À l'automne et en hiver",
    what: "En hiver, les abeilles se serrent en grappe autour de la reine et font vibrer leurs muscles pour garder environ 20 à 35 °C au centre. Elles mangent les réserves du corps, lentement.",
    why: "Une colonie forte avec de bonnes réserves passe l'hiver. Une colonie faible ou sans réserves meurt de froid ou de faim, souvent en fin d'hiver.",
    when: "Prépare dès l'automne : réserves suffisantes, varroa traité, entrée réduite. En hiver, surveille le poids de la ruche sans l'ouvrir.",
    how: "Dans le jeu, de novembre à février, le bloc « L'hiver au rucher » dans l'Aperçu propose des missions courtes sans ouvrir : soupeser, dégager l'entrée, écouter la grappe, préparer cadres, cire, hausses et pots. Si les réserves d'hiver sont basses, pose du candi avec le bouton nourrir. En vrai, on soupèse la ruche par l'arrière, sans l'ouvrir : si elle est légère, candi sur le trou de nourrissement, au-dessus de la grappe. Pas de sirop liquide en hiver : les abeilles ne peuvent pas le traiter et ça refroidit la ruche.",
    mistake: "Ouvrir la ruche en hiver pour regarder. Chaque ouverture casse la grappe et fait perdre la chaleur.",
    points: 2,
    trigger: (s) => seasonOf(dayOfYear(s.gameDay)) === "automne" || seasonOf(dayOfYear(s.gameDay)) === "hiver",
    priority: (s) => (seasonOf(dayOfYear(s.gameDay)) === "hiver" && s.honeyCorpsKg < 2 ? 95 : 57),
    urgent: (s) => seasonOf(dayOfYear(s.gameDay)) === "hiver" && s.honeyCorpsKg < 2 && s.workers > 500,
  },
  {
    id: "transhumance",
    chapter: "11 · Fleurs, races et produits",
    title: "La transhumance, suivre les fleurs",
    triggerLabel: "Quand la colonie est forte et peut voyager",
    what: "Transhumer, c'est déplacer la ruche vers une grande floraison : colza en avril-mai, acacia mi-mai, châtaignier fin juin. Chaque miellée donne son miel, son goût et son prix.",
    why: "Une colonie forte posée sur une belle miellée remplit les hausses beaucoup plus vite qu'au rucher.",
    when: "Colonie forte, au bon moment de la floraison, déplacement le soir ou tôt le matin quand les butineuses sont rentrées.",
    how: "Dans le jeu, bloc Rucher : choisis la destination (25 € de carburant, 1 jour de jeu de trajet sans butinage). En vrai, on ferme l'entrée avec une grille d'aération, on sangle la ruche, on roule doucement.",
    mistake: "Déplacer une colonie faible, ou arriver après la floraison. La transhumance récompense les colonies fortes et ponctuelles.",
    points: 2,
    trigger: (s) => s.workers >= 6000,
    priority: () => 42,
  },
  {
    id: "vendre-sans-affamer",
    chapter: "11 · Fleurs, races et produits",
    title: "Vendre sans affamer la colonie",
    triggerLabel: "Quand tu as du miel ou des produits en stock",
    what: "Ton miel en pots, tes bougies, ton pollen, ta propolis et ton hydromel peuvent se vendre au marché ou en commandes de clients. Cet argent remplit ton porte-monnaie pour acheter sirop, hausses et traitements.",
    why: "Vendre, c'est bien. Mais la colonie d'abord : on ne vend que le surplus récolté dans les hausses, jamais les réserves du corps.",
    when: "Quand le stock est là et que la colonie a ses réserves. Garde toujours de quoi nourrir en cas de coup dur, ou le petit prêt de la coopérative en secours.",
    how: "Dans le jeu, ouvre le bloc Porte-monnaie : boutons de vente avec le prix écrit avant de cliquer, commandes payées en euros plus des points. Les points, eux, ne se dépensent pas : score du classement et des badges.",
    mistake: "Tout vendre et se retrouver sans argent le jour où il faut traiter le varroa ou nourrir en urgence.",
    points: 2,
    trigger: (s) => s.honeyStockKg >= 0.25 || s.orders.length > 0 || s.totalEarnedCents > 0 || s.candles > 0,
    priority: () => 48,
  },
  {
    id: "grandir-rucher",
    chapter: "11 · Fleurs, races et produits",
    title: "Faire grandir son rucher",
    triggerLabel: "Quand le porte-monnaie et la colonie le permettent",
    what: "Avec une ruchette (70 €) ou une deuxième ruche (190 €), l'essaim d'une division a une maison à lui. Deux colonies, c'est une assurance : si l'une faiblit, l'autre peut l'aider.",
    why: "Les apiculteurs le disent : on ne garde jamais une seule ruche longtemps. Diviser une colonie forte au printemps, c'est la façon la plus simple et la moins chère d'agrandir.",
    when: "Au printemps, colonie forte, budget suffisant sans mettre la première colonie en danger.",
    how: "Dans le jeu, achète dans le bloc Porte-monnaie, puis divise : l'essaim s'installe dedans et grandit sous tes yeux. La gestion complète de plusieurs ruches côte à côte arrivera ensuite.",
    mistake: "Acheter du matériel avant de savoir garder une colonie en vie un hiver entier. D'abord réussir une saison complète.",
    points: 2,
    trigger: (s) => s.moneyCents >= 7000 && s.workers >= 8000,
    priority: () => 38,
  },
  {
    id: "metiers-ouvrieres",
    chapter: "1 · L'abeille et la colonie",
    title: "Les métiers des ouvrières, selon l'âge",
    triggerLabel: "Dès le départ, pour comprendre qui fait quoi",
    what: "Une ouvrière change de métier en vieillissant, avec des repères simples : nettoyeuse vers 1 à 3 jours, nourrice vers 3 à 12 jours, cirière et magasinière vers 12 à 18 jours, ventileuse ou gardienne vers 18 à 21 jours, puis butineuse après environ 3 semaines. Ce ne sont pas des cases rigides : la colonie s'adapte à ses besoins.",
    why: "Chaque âge a son travail. Au 1er mars, ton essaim hiverné sort de la grappe : les nourrices soignent les larves, les cirières préparent les cadres et, les jours doux, les butineuses rapportent déjà du pollen. Au fil du printemps, les butineuses deviennent de plus en plus nombreuses. En pleine saison, une ouvrière vit environ 5 à 6 semaines ; celles nées en fin d'été vivent tout l'hiver.",
    when: "Observe l'entrée un jour de beau temps : gardiennes qui contrôlent les arrivées, ventileuses quand il fait chaud, butineuses qui rentrent avec ou sans pelotes de pollen. Dans le jeu, le panneau « Les métiers aujourd'hui » donne la répartition du moment.",
    how: "Si beaucoup de larves ont faim, des abeilles un peu plus âgées reviennent nourrir. S'il fait chaud, les ventileuses battent des ailes à l'entrée et des butineuses rapportent de l'eau. Si des frelons rôdent, les gardiennes sont renforcées et les sorties baissent.",
    mistake: "Croire qu'une colonie en grappe de février butine déjà comme en pleine miellée, ou qu'une abeille qui vole autour de toi veut t'attaquer. Une butineuse cherche des fleurs ; une gardienne défend l'entrée. Reste calme, sans gestes brusques.",
    points: 2,
    trigger: () => true,
    priority: () => 44,
  },
  {
    id: "barbe-ventilation",
    chapter: "1 · L'abeille et la colonie",
    title: "Barbe, ventileuses et eau : la ruche a chaud",
    triggerLabel: "En été chaud, ou quand la colonie est serrée",
    what: "Quand il fait chaud, des ventileuses se placent à l'entrée, tête vers l'intérieur, et battent des ailes pour faire circuler l'air. Des butineuses rapportent de l'eau, évaporée dans la ruche pour refroidir. Si la colonie est nombreuse et serrée, une partie des abeilles sort faire la barbe sur la façade et la planche d'envol.",
    why: "Le couvain doit rester autour de 34-35 °C, ni trop froid ni trop chaud. La barbe libère de la place et de la chaleur dedans, surtout le soir d'été. Elle peut aussi signaler un manque de place, donc un risque d'essaimage à évaluer.",
    when: "Fin de journée chaude, colonie forte, hausses pleines ou pas encore posées : c'est là qu'on voit le mieux ventileuses et barbe. Dans le jeu, elles sont dessinées sur la vue extérieure et comptées dans « Les métiers aujourd'hui ».",
    how: "Vérifie la place : hausse à poser ou à récolter si operculée, entrée pas bouchée, point d'eau pas trop loin. Regarde aussi s'il y a des cellules royales avant de conclure. En pleine chaleur, évite d'ouvrir pour rien.",
    mistake: "Confondre barbe de chaleur et essaimage certain. Une barbe le soir d'été, avec ventileuses et abeilles calmes, c'est souvent juste la climatisation. L'essaimage, lui, se prépare avec des cellules royales et une grappe qui part vraiment.",
    points: 2,
    trigger: (s) => s.workers >= 5000 && weatherOf(s.gameDay, climateOf(s)).tempC >= 27,
    priority: (s) => (s.workers >= 10000 && weatherOf(s.gameDay, climateOf(s)).tempC >= 29 ? 8 : 46),
  },
  {
    id: "faux-bourdons",
    chapter: "1 · L'abeille et la colonie",
    title: "Les faux-bourdons",
    triggerLabel: "Au printemps, quand les mâles apparaissent",
    what: "Les faux-bourdons sont les mâles de la colonie : plus trapus que les ouvrières, gros yeux qui se touchent, pas de dard. Ils naissent d'un œuf non fécondé, dans des cellules plus grandes, et mettent environ 24 jours de l'œuf à l'imago. On les voit souvent en bas des cadres. Leur seul rôle : féconder une jeune reine pendant son vol.",
    why: "Sans faux-bourdons, pas de reine fécondée. Quelques centaines, jusqu’à environ 1 000 au plus fort de la saison dans une forte colonie sur 10 cadres, c’est le signe d'une colonie forte qui peut essaimer. Mais ils mangent sans butiner, nourris par les ouvrières : à l'automne, elles les chassent, ils ne passeront pas l'hiver. Beaucoup de couvain de mâles bombé en cellules d'ouvrières, en revanche, peut signaler une reine défaillante ou des ouvrières pondeuses.",
    when: "Printemps et été pour les voir ; fin d'été, les ouvrières les mettent dehors, c'est normal.",
    how: "Dans le jeu, leur nombre est dans la page Colonie, et on les voit en bas des cadres dans la vue intérieure quand il y en a. En vrai, on les reconnaît à leur vol bruyant et lourd, l'après-midi.",
    mistake: "Confondre faux-bourdons et reines, ou s'inquiéter de les voir chassés à l'automne. C'est la vie de la colonie.",
    points: 2,
    trigger: (s) => s.drones > 10,
    priority: () => 36,
  },
  {
    id: "cire-construction",
    chapter: "2 · Dans la ruche",
    title: "La cire et la construction des rayons",
    triggerLabel: "Quand les abeilles bâtissent leurs cadres",
    what: "Les jeunes cirières fabriquent de fines écailles de cire sous leur abdomen et bâtissent les alvéoles hexagonales, du centre du nid vers les bords. Bâtir coûte cher : il faut beaucoup de miel mangé pour produire un peu de cire.",
    why: "Sans rayons bâtis, pas de place pour pondre ni stocker. Une colonie qui bâtit vite au printemps est une colonie en pleine forme, avec nectar et pollen qui rentrent.",
    when: "Au printemps et en été, quand il y a une miellée ou un nourrissement au sirop. En hiver, pas de construction.",
    how: "Dans le jeu, les cadres se bâtissent du centre vers les bords, comme en vrai. En vrai, on donne des cadres avec une feuille de cire gaufrée pour guider les abeilles, entre deux cadres déjà bâtis.",
    mistake: "Mettre une cire gaufrée au milieu du couvain d’une petite colonie. Elle coupe le nid en deux et refroidit les larves et les nymphes.",
    points: 2,
    trigger: (s) => s.framesBuilt >= 2.5,
    priority: () => 39,
  },
  {
    id: "calendrier-saisons",
    chapter: "3 · Les saisons de l'apiculteur",
    title: "Le calendrier de l'apiculteur en plaine",
    triggerLabel: "Dès le début, pour voir l'année entière",
    what: "En plaine, l'année de l'apiculteur suit les fleurs. Janvier-février : repos, on soupèse, on prépare le matériel. Mars : reprise de ponte, premiers pollens, piégeage des fondatrices frelons, nourrir si les réserves sont faibles. Avril-mai : grande expansion, colza, visites régulières, hausses quand le corps est quasiment plein, attention à l'essaimage. Mi-mai : acacia. Juin : tilleul, ronce, châtaignier en fin de mois. Juillet : tournesol, récolte d'été, puis traitement varroa après la récolte. Août-septembre : frelons au plus fort, réserves pour l'hiver, nourrir si besoin. Octobre-novembre : dernières fleurs, entrée réduite, on laisse tranquille. Décembre : grappe, candi seulement si la ruche est légère, traitement d'hiver hors couvain.",
    why: "Chaque geste a son moment : trop tôt ou trop tard, il sert moins, ou il dérange. Suivre le calendrier des fleurs, c'est travailler avec les abeilles plutôt que contre elles.",
    when: "Toute l'année : c'est la fiche à relire à chaque changement de saison.",
    how: "Dans le jeu, les saisons, les floraisons et les leçons suivent ce calendrier de plaine, comme en Mayenne. En vrai, adapte aux fleurs de ton coin et à la météo de l'année.",
    mistake: "Appliquer un calendrier de montagne ou du Sud à une plaine comme la Mayenne. Les dates bougent de plusieurs semaines.",
    points: 2,
    trigger: (s) => s.workers >= 100,
    priority: () => 34,
  },
  {
    id: "nourrir-saisons",
    chapter: "4 · Nourrir",
    title: "Nourrir : stimulation, réserves et candi",
    triggerLabel: "Quand les réserves baissent ou que la saison froide approche",
    what: "Le nourrisseur se pose au-dessus du corps. Trois nourrissements, trois moments. Au début du printemps, un sirop léger de stimulation simule une miellée : la reine croit que le nectar rentre et elle augmente sa ponte, la colonie démarre plus fort. Après la récolte, en fin d'été et en automne, un sirop épais de réserves remplit le garde-manger pour l'hiver. En hiver, pas de liquide : du candi, une pâte de sucre, au-dessus de la grappe, seulement si la ruche est légère.",
    why: "Une colonie affamée arrête de pondre, mange son couvain, puis meurt. Le sirop de printemps, lui, ne sert pas qu'à nourrir : il donne le signal de la miellée à la reine. Mais nourrir pour rien, ou au mauvais moment, attire les pillardes.",
    when: "Stimulation au début du printemps, avant la pose des hausses, quand les réserves sont faibles ou pour lancer la ponte. Réserves après la récolte d'été, hausses retirées. Candi en hiver, ruche légère au soupesage. Quand on pose une hausse, on enlève le nourrisseur.",
    how: "Dans le jeu : bouton « Nourrir », sirop 6 € en saison (léger au printemps, épais ensuite), candi 8 € en hiver ; tu vois le nourrisseur posé au-dessus du corps, et poser une hausse l'enlève tout seul. En vrai : nourrisseur le soir, sans renverser, entrée réduite pour éviter le pillage.",
    mistake: "Donner trop de sirop d'un coup au printemps : les abeilles le stockent dans le nid à couvain, la reine a moins de place pour pondre, c'est l'inverse du but recherché. La stimulation se fait en petites quantités régulières. On nourrit le soir, sans renverser de sirop au rucher, pour éviter le pillage, et on vérifie le flotteur du nourrisseur pour que les abeilles ne se noient pas. Pas de sirop liquide en plein hiver non plus.",
    points: 2,
    trigger: (s) =>
      s.honeyCorpsKg + s.nectarKg < 2 ||
      seasonOf(dayOfYear(s.gameDay)) === "automne" ||
      seasonOf(dayOfYear(s.gameDay)) === "hiver",
    priority: (s) => (s.honeyCorpsKg + s.nectarKg < 0.6 ? 88 : 52),
    urgent: (s) => s.honeyCorpsKg + s.nectarKg < 0.6 && s.workers > 100,
  },
  {
    id: "fleurs-races-produits",
    chapter: "11 · Fleurs, races et produits",
    title: "Fleurs de Mayenne, races et produits de la ruche",
    triggerLabel: "Quand les miellées et les produits arrivent",
    what: "En Mayenne, les grandes miellées se suivent : saule et noisetier en mars, pissenlit et fruitiers en avril, colza en avril-mai, acacia mi-mai, tilleul et ronce en juin, châtaignier fin juin, tournesol en juillet-août, lierre en septembre-octobre. Chaque miel a son goût et son prix. Côté races : l'abeille noire, locale, rustique et économe, bonne sur les miellées diffuses ou tardives mais plus nerveuse et plus essaimeuse ; la Buckfast, très douce et en général plus productive sur les grandes miellées, mais plus gourmande l'hiver. Et la ruche donne plus que du miel : cire d'opercules pour les bougies, pollen à la trappe, propolis, hydromel.",
    why: "Connaître les fleurs de ton coin, c'est prévoir les hausses, les récoltes et les moments creux. Choisir une race, c'est choisir un caractère de colonie adapté à ta façon de travailler.",
    when: "Toute la saison : regarde la floraison du moment et la couleur des pelotes de pollen à l'entrée.",
    how: "Dans le jeu, l'encyclopédie liste les floraisons, ta race actuelle et ses traits ; les produits se fabriquent et se vendent dans le bloc Produits et le porte-monnaie. En vrai, plante des fleurs mellifères autour du rucher : ça aide surtout aux moments creux.",
    mistake: "Prendre tout le pollen à la trappe ou toute la propolis. Le pollen nourrit les larves, la propolis est le désinfectant de la ruche : on ne prend que le surplus.",
    points: 2,
    trigger: (s) => s.workers >= 2000 || s.honeyStockKg > 0,
    priority: () => 33,
  },
  {
    id: "securite-tenue",
    chapter: "12 · Sécurité au rucher",
    title: "La tenue de l'apiculteur",
    triggerLabel: "À lire avant ta première vraie visite",
    what: "La tenue protège des piqûres : combinaison ou vareuse claire et étanche, voile bien éloigné du visage, gants, bottes, poignets et chevilles fermés. Les visiteurs sont protégés pareil, ou restent éloignés.",
    why: "Une abeille qui se sent coincée dans un pli ou près du visage pique pour défendre. Le voile éloigné du visage évite la piqûre la plus désagréable, et les fermetures bien fermées empêchent une abeille de rentrer dans la tenue.",
    when: "Avant chaque visite, on vérifie la tenue : trous, fermetures, élastiques. Pas de parfum ni de crème parfumée le jour de la visite : les odeurs fortes énervent les gardiennes.",
    how: "Enfile la tenue calmement, ferme tout, vérifie le voile et les gants par-dessus les manches. Lave la tenue régulièrement, sans adoucissant parfumé : une tenue qui sent la piqûre et l'alarme énerve les abeilles à la visite suivante. Dans le jeu, pas d'achat obligatoire : c'est une leçon pour le vrai rucher.",
    mistake: "Retirer le voile près de la ruche pour mieux voir, ou visiter en tenue sombre et parfumée : les gardiennes repèrent les couleurs foncées et les odeurs fortes, et la visite tourne mal.",
    points: 2,
    trigger: () => false,
    priority: () => 0,
    alwaysUnlocked: true,
  },
  {
    id: "securite-visite-piqure",
    chapter: "12 · Sécurité au rucher",
    title: "Visiter en douceur, et si ça pique",
    triggerLabel: "À lire avant ta première vraie visite",
    what: "Une visite calme se prépare : matériel prêt, enfumoir allumé avant d'ouvrir, météo calme et douce. Gestes lents, cadre tenu vertical au-dessus de la ruche, jamais de coup sur la ruche, on referme sans précipitation. La première visite ne se fait pas seul.",
    why: "Les gestes brusques, les chocs et les abeilles écrasées libèrent le signal d'alarme et énervent toute la colonie. Par temps orageux, venteux ou froid, les abeilles sont à cran : on reporte la visite.",
    when: "Visite par beau temps calme, quand les butineuses sont dehors. Si une piqûre arrive malgré tout : s'éloigner calmement de la ruche d'abord, puis s'occuper du dard.",
    how: "Après une piqûre, retire vite le dard en grattant avec l'ongle ou une carte, sans presser la poche de venin qui continue d'injecter. Lave à l'eau et au savon, mets du froid local, et surveille. Si la réaction locale s'étend beaucoup, demande un avis médical ou au pharmacien selon le contexte. Ne laisse jamais de miel ou de sirop traîner au rucher : ça attire le pillage et énerve tout le monde.",
    mistake: "Écraser des abeilles en refermant, cogner la ruche, visiter par temps orageux, ou presser le dard entre les doigts pour le retirer : on injecte encore plus de venin.",
    points: 2,
    trigger: () => false,
    priority: () => 0,
    alwaysUnlocked: true,
  },
  {
    id: "securite-allergie",
    chapter: "12 · Sécurité au rucher",
    title: "Allergie grave : les signes qui alertent",
    triggerLabel: "À connaître avant de visiter un vrai rucher",
    what: "La plupart des piqûres donnent une réaction locale : rougeur, gonflement, démangeaison. Mais chez les personnes allergiques, une piqûre peut provoquer une réaction grave dans tout le corps, qui peut être mortelle sans secours rapide.",
    why: "On ne sait pas toujours qu'on est allergique avant une piqûre. C'est pour ça qu'on ne visite jamais seul quand on a un risque connu, ou quand on n'a jamais été piqué : quelqu'un doit pouvoir appeler les secours.",
    when: "Appelle immédiatement le 15 ou le 112 si, après une piqûre : gêne pour respirer, gonflement de la gorge, de la langue ou des lèvres, urticaire sur tout le corps, malaise, vomissements ou confusion. N'attends pas de voir si ça passe.",
    how: "L'adrénaline auto-injectable ne s'utilise que si elle a été prescrite par un médecin, selon le plan médical de la personne. Garde trousse de secours et téléphone accessibles au rucher, et préviens tes visiteurs de te dire s'ils sont allergiques connus.",
    mistake: "Se dire « ça va passer » devant une gêne respiratoire ou un gonflement de la gorge, ou visiter seul en sachant qu'on est allergique : dans ces cas, chaque minute compte.",
    points: 2,
    trigger: () => false,
    priority: () => 0,
    alwaysUnlocked: true,
  },
  {
    id: "emplacement-rucher",
    chapter: "11 · Fleurs, races et produits",
    title: "Choisir l'emplacement de son rucher",
    triggerLabel: "Au départ, sur la carte du territoire — niveau intermédiaire et confirmé, lisible par les débutants",
    what: "Une abeille peut butiner jusqu'à 3 km, mais si les fleurs proches suffisent, elle reste surtout dans 1,5 km : plus le vol est long, plus il coûte d'énergie, et moins il reste de nectar net à rapporter. Le bon emplacement n'est donc pas celui d'une seule grosse floraison, c'est celui où les floraisons se succèdent : saules et fruitiers tôt, colza et pissenlit au printemps, acacia puis tilleul et châtaignier en été, bruyère et lierre en fin de saison. Sur la carte du jeu, chaque parcelle colorée nourrit la colonie selon la saison et la distance : le résumé printemps / été / automne te montre les compromis avant de valider. Il n'y a pas d'emplacement parfait partout.",
    why: "Le colza, par exemple, donne un gros apport de nectar et de pollen au printemps, mais il est court et monotone : après sa floraison, une colonie posée au milieu des grandes cultures peut tomber en disette, avec un pollen peu varié pour élever les larves. À l'inverse, une lisière de bois avec haies, prairie et point d'eau donne moins de coups d'éclat, mais une nourriture plus régulière et un pollen diversifié toute la saison.",
    when: "Au départ, avant d'installer la première ruche — et on y repense avant chaque transhumance. Dans le jeu, le premier placement est gratuit ; déménager ensuite coûte 25 € et 1 jour de trajet, comme en vrai on ne déplace pas un rucher à la légère.",
    how: "Dans le jeu : bloc « Carte de mon rucher », touche un emplacement, lis le résumé des saisons, la diversité du pollen, l'eau proche et le risque de disette, donne un nom à ton rucher (ex. Rucher 1), puis « Placer mon rucher ici ». En vrai, ajoute ce que la carte ne montre pas : soleil du matin sur l'entrée pour démarrer tôt, abri des vents dominants et de l'humidité des fonds de vallée, eau propre à moins de quelques centaines de mètres, accès en véhicule pour les hausses lourdes, sol sec et plat, et voisinage : distances réglementaires selon la commune, pas de planche d'envol dirigée vers un chemin, une cour d'école ou la terrasse du voisin, une haie devant l'entrée pour forcer les abeilles à monter.",
    mistake: "Surcharger un rucher : au-delà d'environ 20 ruches en rucher sédentaire — et 24 maximum dans le jeu, soit 6 palettes de 4 ruches — les colonies se font concurrence, chacune récolte moins, et la disette arrive plus vite, surtout en zone faible et en automne. Mieux vaut répartir les ruchers à 2-3 km les uns des autres, chacun sur sa zone mellifère. Autre erreur : ne compter que sur le colza, ou poser le rucher au plus près d'une seule miellée en oubliant le reste de l'année. Autres erreurs classiques : fond de vallée froid et humide, plein vent, pas d'eau proche (les abeilles iront à la piscine du voisin), accès impraticable l'hiver, et entrée face au passage des gens.",
    points: 2,
    trigger: (s) => !s.apiaryPlaced,
    priority: () => 85,
    alwaysUnlocked: true,
  },
  {
    id: "choisir-race",
    chapter: "11 · Fleurs, races et produits",
    title: "Abeille noire ou Buckfast : bien choisir",
    triggerLabel: "Au départ, avant de valider la race de ta colonie — consultable dès le début",
    what: "Le choix de race se fait dès le début, avec la vitesse, le nom et le tutoriel, puis il est verrouillé pour cette reine : on ne change pas de race en un clic, seulement avec une nouvelle reine à la division ou au remérage. L'abeille noire, Apis mellifera mellifera, est l'abeille locale sombre : rustique, adaptée au froid et à l'humidité, très économe en hiver avec une grappe plus petite, ponte prudente qui suit les ressources et ralentit en disette, butinage tôt par temps frais, production moyenne mais régulière sur les miellées diffuses, tardives et diversifiées du bocage. La Buckfast, lignée sélectionnée par le frère Adam, est très douce et calme sur les cadres quand elle est bien sélectionnée, peu essaimeuse si on lui donne de la place, avec des colonies populeuses et un développement printanier soutenu.",
    why: "Il faut bien choisir parce qu'aucune race ne gagne partout, et les écarts entre souches sont grands. Idée reçue à corriger : en général, ce n'est pas l'abeille noire qui ramène le plus de miel ; en bon environnement et sur les grandes miellées — colza, acacia, châtaignier — la Buckfast produit davantage. La noire peut faire mieux en milieu difficile ou sur des ressources diffuses, et comme elle dépense moins, ses réserves nettes peuvent être comparables dans un bocage diversifié. En échange, la noire est souvent plus défensive et nerveuse sur les cadres, avec un essaimage modéré à marqué selon les lignées. La Buckfast, elle, consomme plus de réserves en hiver et demande des ressources suivies ; ses qualités se renouvellent avec des reines sélectionnées, sinon les générations suivantes peuvent perdre en douceur et en homogénéité.",
    when: "Au départ de chaque colonie. Pour une colonie déjà commencée avant l'arrivée de ce choix, le jeu propose un choix unique sans recommencer la partie ; la colonie d'essai a son propre choix, séparé, pour tester l'autre race en vitesse 3. Ensuite, on ne reparle race qu'à la division ou au remérage, quand une jeune reine arrive.",
    how: "Dans le jeu, compare les deux cartes avant de valider : douceur et tenue au cadre, ponte et développement, miel selon le type de miellée, consommation d'hiver, essaimage, défense à l'entrée. Une noire défend mieux l'entrée face au frelon : gardiennes plus réactives, stress et paralysie du butinage un peu réduits, et rarement un frelon posé tué par un groupe de gardiennes qui le piquent entre les segments. Ce n'est pas la boule thermique d'Apis cerana : chez notre abeille, le frelon s'en sort le plus souvent, donc piège, porte et signalement du nid restent nécessaires. En vrai, choisis aussi selon ton coin, tes miellées, ton temps pour visiter et la souche de l'éleveur, pas seulement le nom de la race. Stratégie : regarde l'adéquation race × emplacement sur la carte — scores de saison, diversité, grande miellée ou ressources diffuses, distance au nid de frelons, douceur près d'un voisinage. À terme, chaque ruche aura sa propre race, en libre choix total : 10 noires + 14 Buckfast, 12 + 12, 24 d'une seule race, ou n'importe quel mélange jusqu'à 24 par rucher, différent d'un rucher à l'autre — par exemple un rucher entier Buckfast sur une zone à grandes miellées et un autre entier noir sur zone diffuse, difficile ou exposée aux frelons. Le jeu informe avec l'adéquation à l'emplacement, mais n'impose ni quota ni proportion. Diversifier peut répartir les risques : une mauvaise année pour une race n'est pas forcément mauvaise pour l'autre.",
    mistake: "Choisir une race comme une équipe de football, ou croire qu'une noire produit toujours plus, ne pique jamais, n'essaime pas et tue les frelons à coup sûr. Autre erreur : prendre une Buckfast très populeuse sans réserves ni place, puis s'étonner de devoir nourrir ; ou une noire essaimeuse sans visites de printemps tous les 7 à 9 jours en période de cellules royales. Attention aussi à l'hybridation : une Buckfast dont on ne renouvelle pas les reines sélectionnées, fécondées par des mâles du coin, peut donner en génération suivante (F2) des colonies plus défensives et moins homogènes. Même vigilance pour toute race : sans sélection, les qualités annoncées se diluent.",
    points: 2,
    trigger: (s) => s.raceChoiceDone !== true,
    priority: () => 92,
    alwaysUnlocked: true,
  },
  {
    id: "marquage-reine",
    chapter: "1 · L'abeille et la colonie",
    title: "Marquer la reine : la couleur dit son âge",
    triggerLabel: "Dès le départ, pour reconnaître ta reine sur les cadres — consultable dès le début",
    what: "Le marquage de la reine suit un code international : une petite pastille de couleur posée sur le thorax indique son année de naissance. 1/6 blanc, 2/7 jaune, 3/8 rouge, 4/9 vert, 5/0 bleu, puis le cycle recommence tous les 5 ans. Dans le jeu, ta première reine est née en 2026 : pastille blanche. Une reine née en 2027 sera jaune, en 2028 rouge, en 2029 verte et en 2030 bleue.",
    why: "Une reine marquée se repère vite pendant la visite, et sa couleur donne son âge sans ouvrir le carnet : en 2029, une pastille blanche signale une reine née en 2026, donc environ 3 ans, à surveiller pour le remérage. C'est aussi un contrôle : si la couleur change, les abeilles ont remplacé leur reine.",
    when: "On marque une jeune reine après son vol de fécondation et le début de ponte, quand on est sûr qu'elle est acceptée. Dans le jeu, les nouvelles reines de remérage ou de division prennent automatiquement la couleur de leur année de naissance.",
    how: "Moyen mnémotechnique : « Blanc Jaune Rouge Vert Bleu ». En vrai, on tient la reine doucement — cage à piston, tube ou main expérimentée — et on dépose une minuscule goutte de peinture spéciale apiculture au centre du thorax, puis on laisse sécher avant de la relâcher. Dans le jeu, regarde la pastille sur le thorax dans la vue des cadres et la légende sous « Dans la ruche ».",
    mistake: "Mettre de la peinture sur la tête, les yeux, les antennes, une aile ou l'abdomen ; marquer avant la fécondation au risque de gêner le vol ; ou utiliser une peinture au solvant. La pastille va uniquement sur le thorax, en très petite quantité.",
    points: 2,
    trigger: () => true,
    priority: () => 40,
    alwaysUnlocked: true,
  },
  {
    id: "magasin-depart",
    chapter: "1 · L'abeille et la colonie",
    title: "Le magasin et le budget de départ",
    triggerLabel: "Dès le début, avant la première visite",
    what: "Commencer l'apiculture coûte plus que la ruche : ruche Dadant complète (corps de 10 cadres, hausses de 9 cadres), tenue, enfumoir et granulés, lève-cadre, nourrisseur, puis hausses, traitement, pièges et porte anti-frelon. Dans le jeu, le budget de départ est de 1 000 € pour les nouvelles colonies.",
    why: "Sans tenue, enfumoir allumé aux granulés et lève-cadre, la première visite est impossible ou dangereuse. Les granulés se consomment à chaque visite : stock à surveiller.",
    when: "Avant la première visite : tenue, enfumoir + granulés, lève-cadre. Avant l'hiver : isolant sous toit, partitions, candi. La veille de la récolte : chasse-abeilles posé 12 à 18 h avant.",
    how: "Page Magasin du menu : prix, stock possédé, confirmation avant de payer. Vendre reste au Marché. Les parties déjà commencées ont reçu le kit de base offert (tenue, lève-cadre, granulés, carnet) pour ne pas être bloquées.",
    mistake: "Tout dépenser dans la ruche et ne plus avoir de quoi nourrir, traiter le varroa ou piéger les frelons.",
    points: 2,
    trigger: () => true,
    priority: () => 40,
    alwaysUnlocked: true,
  },
  {
    id: "chasse-abeilles-isolant",
    chapter: "5 · Récolte et miel",
    title: "Chasse-abeilles la veille, isolant l'hiver",
    triggerLabel: "Avant la récolte et avant l'hiver",
    what: "Le chasse-abeilles, posé entre corps et hausse la veille (12 à 18 h avant), laisse descendre les abeilles sans les laisser remonter : la hausse est presque vide à la récolte. Avec une grille à reine posée entre le corps et la hausse, la reine ne peut pas monter pondre : il n'y a ni reine ni couvain dans la hausse. Sans grille, il faut vérifier reine et couvain avant de poser le chasse-abeilles. L'isolant sous toit (isobulle) limite la condensation au-dessus de la grappe en hiver.",
    why: "Récolter sans brossage stresse moins la colonie et évite le pillage. L'hiver, l'humidité froide qui goutte sur la grappe tue plus que le froid sec.",
    when: "Chasse-abeilles : la veille de la récolte, par beau temps. Isolant et partitions : à l'automne, avant les grands froids, retirés au printemps.",
    how: "Achète-les au Magasin ; pose la grille à reine avec le geste « Grille à reine » dans Gestes quand tu mets une hausse. Le jeu compte le chasse-abeilles et la grille à la récolte, et l'isolant protège la grappe. Sans grille, vérifie toujours que la reine n'est pas dans la hausse avant le chasse-abeilles : sinon elle resterait coincée au-dessus.",
    mistake: "Brosser cadre par cadre en pleine disette : agitation, pillage, piqûres. Ou isoler sans aération : condensation.",
    points: 2,
    trigger: () => true,
    priority: () => 35,
    alwaysUnlocked: true,
  },

  {
    id: "declaration-voisinage", chapter: "Débuter en règle",
    title: "Déclarer son rucher et vivre avec les voisins",
    triggerLabel: "Dès la première colonie, avant même de l'installer",
    what: "En France, dès la première colonie, on déclare son rucher chaque année, gratuitement en ligne, entre le 1er septembre et le 31 décembre. On reçoit un numéro d'apiculteur (NAPI), valable à vie, à afficher de façon lisible au rucher. On tient aussi un registre d'élevage : entrées et sorties de colonies, traitements, récoltes.",
    why: "La déclaration sert à suivre les maladies et à prévenir les apiculteurs en cas de danger sanitaire près de chez eux. Elle est obligatoire, même pour une seule ruche au fond du jardin.",
    when: "Déclaration chaque automne. Distances aux voisins, routes et lieux publics : elles sont fixées par arrêté préfectoral ou municipal, donc différentes selon le département. Un mur, une palissade ou une haie continue de 2 m de haut peut dispenser de distance selon les textes.",
    how: "Dans le jeu, retiens l'ordre : emplacement réfléchi sur la Carte, déclaration, registre. En vrai, renseigne-toi à la mairie ou à la préfecture de ton département avant d'installer, et préviens tes voisins : un pot de miel offert évite bien des soucis.",
    mistake: "Croire qu'avec une seule ruche on n'a rien à déclarer, ou copier une distance lue sur internet alors qu'elle vaut pour un autre département.",
    points: 2, trigger: () => false, priority: () => 0, alwaysUnlocked: true,
  },
  {
    id: "lire-planche-envol", chapter: "Observer sans ouvrir",
    title: "Lire la planche d'envol sans ouvrir",
    triggerLabel: "À chaque passage devant la ruche, par beau temps",
    what: "La planche d'envol raconte la colonie sans déranger : va-et-vient régulier, pelotes de pollen sur les pattes, gardiennes à l'entrée, ventileuses qui battent des ailes quand il fait chaud, jeunes abeilles en vols d'orientation en cercles devant la ruche.",
    why: "Du pollen qui rentre régulièrement veut dire du couvain à nourrir, donc une reine qui pond probablement. À l'inverse, par beau temps, si les voisines s'activent et que ta ruche ne rentre aucun pollen, c'est un signal d'alarme : colonie peut-être orpheline.",
    when: "Observer quelques minutes avant toute visite, et les jours où on n'ouvre pas. Quelques cadavres devant l'entrée, c'est normal ; un tapis d'abeilles mortes, non : famine ou intoxication possibles.",
    how: "Dans le jeu, la vue extérieure et les métiers montrent ces signes : butineuses, gardiennes, ventileuses, barbe de chaleur. En vrai, combats à l'entrée = pillage ; abeilles qui rampent et tournent = maladie ou intoxication possibles, à surveiller de près.",
    mistake: "Ouvrir la ruche pour vérifier ce que la planche d'envol disait déjà. On observe souvent de l'extérieur, on n'ouvre que quand il faut voir les cadres.",
    points: 2, trigger: () => false, priority: () => 0, alwaysUnlocked: true,
  },
  {
    id: "eau-abreuvoir", chapter: "Observer sans ouvrir",
    title: "L'eau : l'abreuvoir des abeilles",
    triggerLabel: "Surtout en été chaud et au printemps quand le couvain grandit",
    what: "Les abeilles rapportent de l'eau pour diluer le miel destiné aux larves et pour rafraîchir la ruche les jours chauds : les ventileuses étalent des gouttelettes et battent des ailes, l'évaporation fait baisser la température.",
    why: "Sans eau proche, les porteuses d'eau font de longs vols et la colonie peine à nourrir le couvain et à tenir la température du nid, environ 35 °C.",
    when: "Un point d'eau proche et sûr toute la saison, surtout en sécheresse. Sur la Carte du jeu, la mare et la rivière comptent dans le résumé de l'emplacement.",
    how: "En vrai : un abreuvoir peu profond avec des cailloux, des bouchons ou une planche pour se poser sans se noyer, renouvelé régulièrement, et toujours au même endroit pour que les abeilles prennent l'habitude.",
    mistake: "Laisser les abeilles aller boire dans la piscine du voisin : elles y reviennent en nombre et finissent par énerver tout le monde.",
    points: 2, trigger: () => false, priority: () => 0, alwaysUnlocked: true,
  },
  {
    id: "extraction-miel", chapter: "Récolte et miel",
    title: "Extraire le miel : opercules, humidité, maturateur",
    triggerLabel: "Le jour de la récolte des hausses",
    what: "On n'extrait que du miel mûr : cadre operculé aux trois quarts au moins. Le miel prêt contient moins d'environ 18 % d'eau ; la limite légale est 20 % (23 % pour la bruyère callune). Le test simple : secouer le cadre, si le nectar ne coule pas, il est presque mûr. Le réfractomètre tranche.",
    why: "Un miel trop humide fermente dans le pot : bulles, odeur de levure, couvercle qui gonfle. Le maturateur ne sèche pas le miel, il laisse seulement remonter les bulles et les débris pour écumer.",
    when: "Récolte du surplus operculé des hausses, dès la première année, au printemps comme en été ; jamais le miel du corps. Chaîne complète : hausse, désoperculation au couteau ou à la herse, extracteur, filtre, maturateur quelques jours, écumage, mise en pots.",
    how: "Dans le jeu, le Magasin vend extracteur, couteau à désoperculer, bac, filtre, maturateur et pots ; le Marché vend le miel. En vrai, travailler proprement et vite après la récolte, à l'abri des pillardes.",
    mistake: "Extraire un cadre à moitié operculé parce que c'est le jour prévu : c'est l'humidité du miel qui décide, pas le calendrier.",
    points: 2, trigger: () => false, priority: () => 0, alwaysUnlocked: true,
  },
  {
    id: "plaque-fond-hiver", chapter: "Hiver et équipement",
    title: "Plaque de fond, fond bois ou plastique, nourrisseur",
    triggerLabel: "À l'automne, avant l'hiver, et au comptage varroa",
    what: "La plaque de fond amovible se glisse sous la ruche : en hiver elle coupe le courant d'air froid sous la grappe, et toute l'année elle sert de tiroir pour compter les varroas tombés sur un lange. En été chaud, on la retire pour aérer, sinon la ruche chauffe et les ventileuses s'épuisent.",
    why: "Plaque posée en hiver : moins de froid, consommation de réserves réduite, comptage varroa fiable. Plaque posée en plein été : aération réduite, chaleur et congestion montent. Plaque retirée en hiver : le froid passe sous la grappe et les réserves fondent plus vite.",
    when: "Poser à l'automne et pour les comptages ; retirer quand il fait chaud. Le fond plastique type Nicot est léger, aéré, très facile à nettoyer, avec un tiroir de comptage pratique, mais un peu moins isolant. Le fond bois grillagé isole mieux, il est plus lourd et se nettoie plus lentement. Le reste de la ruche peut rester en bois.",
    how: "Dans le jeu : achète plaque, fonds et nourrisseurs au Magasin, geste « Poser / retirer la plaque » dans Gestes. Nourrisseur plastique type Nicot : léger, facile à laver, flotteurs anti-noyade. Nourrisseur bois : plus isolant, sirop tiède pris un peu mieux en saison fraîche, nettoyage plus lent.",
    mistake: "Laisser la plaque tout l'été parce qu'on l'a mise pour l'hiver, ou compter les varroas sans plaque et croire le chiffre exact.",
    points: 2, trigger: () => false, priority: () => 0, alwaysUnlocked: true,
  },

  {
    id: "acheter-essaim", chapter: "Commencer",
    title: "Acheter son premier essaim sans se faire avoir",
    triggerLabel: "Avant d'acheter, au tout début",
    what: "Un essaim sur cadres se juge à ce qu'on voit : des cadres bien couverts d'abeilles, du couvain à tous les stades, des œufs frais qui prouvent une reine en ponte, des réserves, et une colonie calme. Dans le jeu, l'essaim hiverné du kit, sur 6 cadres avec reine déjà en ponte, coûte 170 €, la ruche avec cadres filés 150 €.",
    why: "Acheter une colonie faible ou malade, c'est commencer l'année avec un handicap : développement lent, varroa, voire loque. Un bon essaim de printemps, lui, construit vite et peut donner une première hausse la même saison.",
    when: "Dans le jeu, le 1er mars, avec un essaim hiverné déjà en ponte. Demander l'âge de la reine et sa couleur de pastille, l'origine de la colonie, les traitements varroa faits, et visiter les cadres avant de payer.",
    how: "Dans le jeu : le kit de départ du Magasin comprend essaim sur 6 cadres, ruche Dadant dont le corps compte 10 cadres, tenue, enfumoir, granulés et lève-cadre pour 407 € sur les 1 000 € de départ, soit 593 € de réserve. En vrai : préparer la ruche et l'emplacement avant l'arrivée, transporter le soir ou au frais, installer sans traîner.",
    mistake: "Acheter sans voir les cadres, ou installer l'essaim dans une ruche pas prête, sans nourrisseur ni tenue.",
    points: 2, trigger: () => false, priority: () => 0, alwaysUnlocked: true,
  },
  {
    id: "hygiene-outils", chapter: "Santé et hygiène",
    title: "Hygiène : les maladies voyagent sur les outils",
    triggerLabel: "À chaque visite, et surtout si une colonie semble malade",
    what: "Le lève-cadre, les gants, les cadres et le miel peuvent transporter les maladies d'une ruche à l'autre. Les spores de la loque américaine survivent des années dans le matériel.",
    why: "Un apiculteur qui visite une ruche malade puis une ruche saine avec les mêmes gants peut contaminer tout son rucher sans s'en rendre compte. L'hygiène, c'est la première protection, avant les traitements.",
    when: "Nettoyer le lève-cadre entre les colonies, laver les gants régulièrement, visiter la colonie suspecte en dernier, ne jamais déplacer de cadres ou de miel d'une colonie douteuse vers une saine.",
    how: "Dans le jeu : les cas de l'œil de l'apiculteur sur la loque t'apprennent la conduite à tenir — fermer, photographier, demander un avis, ne rien déplacer. En vrai : gratter la propolis, passer le lève-cadre à la flamme ou le désinfecter, laver la tenue.",
    mistake: "Donner un cadre de miel d'une colonie faible ou malade à une autre pour l'aider : on aide surtout la maladie à voyager.",
    points: 2, trigger: () => false, priority: () => 0, alwaysUnlocked: true,
  },
  {
    id: "fleurs-bocage-saisons", chapter: "Saisons et floraisons",
    title: "Les fleurs du bocage, saison par saison",
    triggerLabel: "Toute l'année, pour lire sa carte et prévoir",
    what: "En Mayenne bocagère : noisetier et saule en fin d'hiver pour le premier pollen, pissenlit et fruitiers au printemps, colza en grosse miellée courte, acacia puis tilleul et châtaignier en été, bruyère et lierre en fin de saison. Les haies donnent une succession régulière, les grandes cultures un pic puis un trou.",
    why: "Une colonie ne vit pas d'une seule miellée : il lui faut du pollen varié presque toute la saison pour élever le couvain, et du nectar pour les réserves. C'est pour cela qu'un emplacement de bocage, scores réguliers, bat souvent un champ de colza seul.",
    when: "Regarder la carte avant de placer le rucher : ressources dans 1,5 km, succession printemps, été, automne, eau proche. Planter des fleurs mellifères aide à boucher les trous de floraison, surtout en fin d'été.",
    how: "Dans le jeu : la page Carte montre les parcelles colorées, les scores de saison et l'adéquation de ta race à l'emplacement. Le geste planter des fleurs améliore les apports autour du rucher.",
    mistake: "Ne regarder que la grosse miellée de printemps et découvrir la disette d'août quand les réserves fondent.",
    points: 2, trigger: () => false, priority: () => 0, alwaysUnlocked: true,
  },

  {
    id: "lire-un-cadre",
    chapter: "2 · Dans la ruche",
    title: "Lire un cadre en une minute",
    triggerLabel: "À chaque visite, cadre en main",
    what: "Un cadre se lit comme une page : au centre, le couvain en plaque régulière ; autour, un anneau de pollen coloré ; en haut et dans les coins, le miel operculé. Les œufs debout comme des grains de riz disent que la reine pondait il y a moins de 3 jours.",
    why: "Lire vite et bien, c'est visiter court : moins de stress, moins de refroidissement du couvain, moins de risque d'écraser la reine. Tout ce qu'il faut savoir tient souvent sur deux cadres du centre.",
    when: "À chaque visite de printemps et d'été, par beau temps calme, enfumoir allumé, gestes lents.",
    how: "Dans le jeu, enfume puis touche un cadre pour le gros plan des alvéoles, et retourne-le pour voir l'autre face. En vrai : cadre tenu au-dessus de la ruche, jamais posé par terre, on regarde centre, anneau de pollen, couronne de miel, puis on remet le cadre exactement à sa place, dans le même sens.",
    mistake: "Sortir tous les cadres un par un à chaque visite. Deux ou trois cadres bien lus, plus l'observation de l'entrée et le poids, suffisent la plupart du temps.",
    points: 2,
    trigger: (s) => (s.flags.framesObserved ?? 0) > 0,
    priority: () => 34,
  },
  {
    id: "planter-pour-abeilles",
    chapter: "11 · Fleurs, races et produits",
    title: "Planter des fleurs pour ses abeilles",
    triggerLabel: "Quand on veut aider sa colonie toute l'année",
    what: "Les abeilles ont besoin de fleurs de la fin de l'hiver à l'automne : saule et noisetier d'abord, fruitiers et pissenlit au printemps, prairies et tilleul en été, lierre en fin de saison. Un jardin ou une haie bien pensés comblent les trous entre les grandes miellées.",
    why: "Ce sont les périodes sans fleurs, les disettes, qui affaiblissent les colonies : ponte qui ralentit, réserves qui fondent, pillage. Une succession de floraisons vaut mieux qu'une seule grosse miellée.",
    when: "Planter à l'automne ou au début du printemps, choisir des plantes mellifères locales, étalées sur les saisons, sans traitement insecticide.",
    how: "Dans le jeu, l'action planter des fleurs améliore les apports autour du rucher. En vrai : haies de noisetier, saule, aubépine, prunellier, fruitiers, prairie fleurie fauchée tard, lierre laissé fleurir. Et on ne traite jamais une plante en fleurs.",
    mistake: "Planter uniquement des fleurs d'été très spectaculaires. Le plus précieux pour les abeilles, ce sont souvent les floraisons de fin d'hiver et de fin de saison, quand il n'y a presque rien d'autre.",
    points: 2,
    trigger: (s) => s.workers >= 2000,
    priority: () => 36,
  },

  {
    id: "calendrier-mois-par-mois", chapter: "Saisons et floraisons",
    title: "Le calendrier de l'apiculteur, mois par mois",
    triggerLabel: "Toute l'année, pour préparer le mois qui vient",
    what: "Chaque mois a ses fleurs, son état de colonie et ses gestes : faim de mars, essaimage d'avril-mai, hausses et récoltes de juin-juillet, varroa et frelons d'août-septembre, réserves et déclaration à l'automne, grappe tranquille l'hiver. Le calendrier du jeu, dans Apprendre, montre les 12 mois avec le mois en cours en évidence.",
    why: "En apiculture, le bon geste au mauvais moment peut nuire : ouvrir en hiver refroidit la grappe, traiter avec les hausses contamine le miel, nourrir trop tard à l'automne ne sert plus. Le calendrier aide à arriver à temps, ni trop tôt ni trop tard.",
    when: "Lire le mois en cours et le mois suivant à chaque passage au rucher. Adapter aux floraisons réelles : une année froide décale tout de deux ou trois semaines, une année douce avance tout.",
    how: "Dans le jeu : page Apprendre, bloc « Calendrier apicole de l'année », mois en cours ouvert, gestes à cocher dans ta tête. En vrai : noter dans le carnet de rucher la date des floraisons chez toi, année après année, pour construire ton propre calendrier local.",
    mistake: "Appliquer un calendrier du Sud ou de montagne à une plaine comme la Mayenne, ou suivre les dates sans regarder les fleurs et la météo de l'année.",
    points: 2, trigger: () => false, priority: () => 0, alwaysUnlocked: true,
  },
  {
    id: "preparer-visite", chapter: "Observer sans ouvrir",
    title: "Préparer sa visite en cinq minutes",
    triggerLabel: "Avant chaque ouverture de ruche",
    what: "Une bonne visite se prépare : enfumoir allumé avec de la fumée froide et blanche, tenue fermée, lève-cadre, brosse, carnet, et une question claire en tête — ponte, place, cellules royales, réserves ? On n'ouvre pas « pour voir », on ouvre pour répondre à une question.",
    why: "Une visite préparée est courte : moins de stress, moins de refroidissement du couvain, moins de risque d'écraser la reine, et des notes utiles pour la fois suivante. C'est aussi plus sûr pour l'apiculteur et les voisins.",
    when: "Par temps doux et calme, en journée quand les butineuses volent. Au printemps tous les 7 à 10 jours pour l'essaimage, moins souvent ensuite, jamais en hiver sauf urgence.",
    how: "Dans le jeu : achète l'enfumoir et les granulés au Magasin, puis suis les 4 étapes, enfumage puis toit soulevé, avant de voir les cadres. En vrai : observer d'abord la planche d'envol, enfumer l'entrée, attendre 1 à 2 minutes, soulever le toit, ouvrir doucement le couvre-cadres, lire deux ou trois cadres du centre, noter, refermer.",
    mistake: "Ouvrir sans enfumoir allumé, sans question précise, et sortir tous les cadres un par un : la colonie paie chaque minute d'ouverture.",
    points: 2, trigger: () => false, priority: () => 0, alwaysUnlocked: true,
  },
  // Encyclopédie, lots 1 et 2 : intermédiaire puis expert.
  ...LECONS_INTERMEDIAIRE,
  ...LECONS_INTERMEDIAIRE_LOT2,
  ...LECONS_EXPERT,
  ...LECONS_INTERMEDIAIRE_LOT3,
  ...LECONS_CONFIRME_LOT2,
  ...LECONS_CONFIRME_LOT3,
  ...LECONS_CONFIRME_LOT4,
];

// Ordre logique d'apprentissage du Carnet : le magasin et le budget en 1,
// puis emplacement, race, sécurité, visite, nourrissement, couvain, hausse,
// récolte, varroa, frelons, hiver. Identifiants stables : la progression et
// les points déjà gagnés ne bougent pas, seule la numérotation affichée suit.
export const LESSON_ORDER: string[] = ["magasin-depart", "acheter-essaim", "emplacement-rucher", "choisir-race", "securite-tenue", "securite-visite-piqure", "securite-allergie", "declaration-voisinage", "petite-colonie", "enfumoir", "visite-douce", "hygiene-outils", "fiche-visite", "frequence-visites", "preparer-visite", "lire-planche-envol", "nourrir-saisons", "eau-abreuvoir", "nectar-pollen-miel", "ponte-couvain", "metiers-ouvrieres", "faux-bourdons", "reine-remérage", "marquage-reine", "organisation-ruche", "lire-un-cadre", "cire-construction", "poser-hausse", "essaimage-division", "recolter-operculé", "chasse-abeilles-isolant", "extraction-miel", "compter-varroa", "varroa", "frelon", "barbe-ventilation", "poids-hivernage", "hiver-grappe", "plaque-fond-hiver", "calendrier-saisons", "calendrier-mois-par-mois", "fleurs-races-produits", "fleurs-bocage-saisons", "planter-pour-abeilles", "transhumance", "vendre-sans-affamer", "grandir-rucher"];
let sortedLessonsCache: Lesson[] | null = null;
let lessonNumberCache: Map<string, number> | null = null;
export function sortedLessons(): Lesson[] {
  if (sortedLessonsCache) return sortedLessonsCache;
  const rank = new Map(LESSON_ORDER.map((id, i) => [id, i]));
  sortedLessonsCache = LESSONS.map((l, i) => ({ l, i }))
    .sort((a, b) =>
      LEVEL_RANK[lessonLevelOf(a.l)] - LEVEL_RANK[lessonLevelOf(b.l)] ||
      (rank.get(a.l.id) ?? 999) - (rank.get(b.l.id) ?? 999) ||
      a.i - b.i,
    )
    .map(({ l }) => l);
  lessonNumberCache = new Map(sortedLessonsCache.map((l, i) => [l.id, i + 1]));
  return sortedLessonsCache;
}
export function lessonNumber(id: string): number {
  sortedLessons();
  return lessonNumberCache?.get(id) ?? LESSONS.length;
}
let lessonByIdCache: Map<string, Lesson> | null = null;
function lessonById(id: string | null | undefined): Lesson | undefined {
  if (!id) return undefined;
  if (!lessonByIdCache) lessonByIdCache = new Map(LESSONS.map((l) => [l.id, l]));
  return lessonByIdCache.get(id);
}

export interface LessonView {
  id: string;
  level: GameMode;
  levelLabel: string;
  chapter: string;
  title: string;
  triggerLabel: string;
  what: string;
  why: string;
  when: string;
  how: string;
  mistake: string;
  points: number;
  read: boolean;
  unlocked: boolean;
  unlockHint: string; // quand elle se débloquera, si elle est verrouillée
  unlockDay: number; // jour de jeu prévu du déblocage (0 = 1er mars)
}

/** Les fiches qui parlaient de la Mayenne parlent du département du
 *  joueur : mêmes repères, mais floraisons et climat de chez lui.
 *  Sans département choisi, on parle de « ton coin », sans rien imposer. */
function adaptLessonText(s: GameState, l: Lesson, text: string): string {
  if (!text.includes("Mayenne")) return text;
  const dept = departmentView(s.departmentCode);
  const place = dept ? `ton département (${dept.name})` : "ton coin";
  let out = text
    .replaceAll("Fleurs de Mayenne", dept ? `Fleurs de ton département (${dept.name})` : "Fleurs de ton coin")
    .replaceAll("En Mayenne bocagère", dept ? `Dans ton département (${dept.name}), selon ton paysage` : "Dans ton coin, selon ton paysage")
    .replaceAll("En Mayenne,", dept ? `Dans ton département (${dept.name}),` : "Dans ton coin,")
    .replaceAll("comme en Mayenne", dept ? `comme dans ton département (${dept.name})` : "comme dans ton coin")
    .replaceAll("plaine comme la Mayenne", dept ? `plaine comme ${place}` : "plaine comme ton coin")
    .replaceAll("Mayenne", dept ? dept.name : "ton coin");
  if (dept && (l.id === "fleurs-races-produits" || l.id === "calendrier-saisons" || l.id === "calendrier-mois-par-mois" || l.id === "fleurs-bocage-saisons")) {
    out += ` Chez toi (${dept.name}, ${dept.climateLabel}), les floraisons sont ${dept.shiftText} : elles se succèdent ${dept.succession}. Le jeu a adapté son calendrier, sa météo et ses apports à ton département ; en vrai, l'altitude, la côte et l'année comptent aussi.`;
  }
  return out;
}

function lessonView(s: GameState, l: Lesson): LessonView {
  const read = idSet(s, "lessonsRead").has(l.id);
  const level = lessonLevelOf(l);
  // Déblocage progressif au fil de l'année de la ruche : saison, gestes
  // et événements ouvrent les fiches une à une. Une fiche verrouillée ne
  // montre que son titre et l'indice de quand elle arrivera ; son texte
  // n'est même pas envoyé. Déjà lue = toujours relisible.
  const unlocked = lessonUnlocked(s, l);
  return {
    id: l.id, level, levelLabel: levelLabelOf(level),
    chapter: `Fiche ${lessonNumber(l.id)} · ${l.chapter.replace(/^[0-9]+ · /, "")}`,
    title: adaptLessonText(s, l, l.title), triggerLabel: adaptLessonText(s, l, l.triggerLabel),
    what: unlocked ? adaptLessonText(s, l, l.what) : "", why: unlocked ? adaptLessonText(s, l, l.why) : "",
    when: unlocked ? adaptLessonText(s, l, l.when) : "", how: unlocked ? adaptLessonText(s, l, l.how) : "",
    mistake: unlocked ? adaptLessonText(s, l, l.mistake) : "",
    points: l.points, read, unlocked,
    unlockHint: unlocked ? "" : unlockHintOf(s, "lecon", l.id, level),
    unlockDay: unlockPlanOf("lecon", l.id)?.day ?? 0,
  };
}

/**
 * La leçon à montrer maintenant : la plus importante parmi celles que
 * l'état de la colonie déclenche et qui ne sont pas encore lues.
 * Après un « Compris », pause de 3 minutes avant la suivante, sauf urgence,
 * pour ne jamais harceler.
 */
export function currentLesson(s: GameState, nowMs: number): LessonView | null {
  if (s.dead) return null;
  // Au choix du joueur : sans tutoriel ou sans fiches, aucune carte ne
  // surgit. Les fiches débloquées restent consultables dans le carnet.
  if (s.tutorialEnabled === false || s.lessonCardsEnabled === false) return null;
  const read = idSet(s, "lessonsRead");
  const candidates = sortedLessons()
    .filter((l) => levelOpen(s, lessonLevelOf(l)) && !read.has(l.id) && lessonUnlocked(s, l) && l.trigger(s))
    .sort((a, b) => b.priority(s) - a.priority(s));
  const top = candidates[0];
  if (!top) return null;
  const sinceRead = nowMs - (s.lastLessonReadMs ?? 0);
  if (sinceRead < 3 * 60 * 1000 && !(top.urgent?.(s) ?? false)) return null;
  return lessonView(s, top);
}

export function allLessons(s: GameState): LessonView[] {
  return sortedLessons().map((l) => lessonView(s, l));
}


// ---------- Classement de test : joueurs fictifs ----------
// Pour tester le classement avant les vrais joueurs. Ces apiculteurs sont
// FICTIFS, étiquetés comme tels partout, jamais comptés dans le compteur
// en ligne/inscrits. Progression déterministe et légère : calculée à la
// lecture depuis le temps réel écoulé, aucun serveur, aucune ressource.
// Même format de ligne que les futurs vrais comptes (Cloudflare D1) :
// il suffira de remplacer cette source par la table des joueurs.
export interface LeaderboardRow {
  rank: number;
  name: string;
  apiaryName: string;
  points: number;
  title: string;
  honeyKg: number;
  peakWorkers: number; // plus grosse colonie, ouvrières, par ruche
  beesPerHiveNow: number; // moyenne par ruche en ce moment, selon la saison
  totalBeesNow: number; // total du rucher en ce moment
  totalBeesPeak: number; // total du rucher au pic de saison
  seasonsCrossed: number;
  wintersCrossed: number;
  hives: number;
  isYou: boolean;
  fictional: boolean;
  mode: GameMode;
}
export interface Leaderboard {
  leagues: { speed: number; label: string; rows: LeaderboardRow[] }[];
  yourLeagueSpeed: number;
  yourRank: number | null; // null pour la colonie d'essai, hors classement
  gapAhead: { name: string; points: number } | null;
  gapBehind: { name: string; points: number } | null;
}

const FICTIONAL_NAMES: [string, string][][] = [
  // Vitesse 1 — tranquille
  [["Camille R.", "Rucher des Brumes"], ["Hugo M.", "Les Haies Fleuries"], ["Léa P.", "Rucher du Petit Bois"],
   ["Noah D.", "La Prairie Haute"], ["Jade L.", "Rucher des Saules"], ["Louis B.", "Le Bocage Fleuri"],
   ["Mia F.", "Rucher de la Mare"], ["Ethan G.", "Les Trois Chênes"], ["Chloé V.", "Rucher du Verger"],
   ["Lucas T.", "La Lande Douce"], ["Emma S.", "Rucher des Pissenlits"], ["Jules N.", "Le Premier Essaim"]],
  // Vitesse 2 — moyenne
  [["Sofia A.", "Rucher des Acacias"], ["Gabriel C.", "La Colline Fleurie"], ["Alice H.", "Rucher du Ruisseau"],
   ["Raphaël J.", "Les Châtaigniers"], ["Rose K.", "Rucher de la Clairière"], ["Adam O.", "Le Pré Fleuri"],
   ["Anna Q.", "Rucher des Tilleuls"], ["Paul U.", "La Haie Vive"], ["Lina W.", "Rucher du Soleil Levant"],
   ["Maël X.", "Les Bruyères"], ["Nina Y.", "Rucher de la Vallée"], ["Théo Z.", "Le Petit Rucher"]],
  // Vitesse 3 — rapide
  [["Zoé A.", "Rucher Éclair"], ["Nathan B.", "La Miellée Express"], ["Inès C.", "Rucher des Tournesols"],
   ["Hugo D.", "Le Grand Bocage"], ["Louna E.", "Rucher de la Falaise"], ["Timeo F.", "Les Cinq Ruches"],
   ["Agathe G.", "Rucher du Moulin"], ["Sacha H.", "La Prairie Sauvage"], ["Iris I.", "Rucher des Lavandes"],
   ["Côme J.", "Le Bois Dormant"], ["Eva K.", "Rucher de la Source"], ["Ruben L.", "La Première Hausse"]],
];
// Du plus fort au plus débutant, par ligue (valeurs de départ, vitesse 1).
const FICTIONAL_BASE_POINTS = [430, 360, 300, 245, 195, 150, 112, 84, 58, 38, 24, 12];
const FICTIONAL_RATE = [3.6, 3.3, 3.1, 2.9, 2.7, 2.5, 2.3, 2.1, 1.9, 1.7, 1.5, 1.3]; // points par jour réel, vitesse 1
// Plus grosse colonie (ouvrières, par ruche) selon le niveau : repères
// Dadant 10 cadres — printemps en développement 20 000 à 35 000, pic
// 30 000 à 50 000, ~60 000 exceptionnellement. Plafond par niveau,
// jamais au-dessus de 52 000 pour un fictif.
const FICTIONAL_PEAK = [38000, 33000, 28500, 24000, 19500, 15500, 11500, 8500, 5500, 3000, 1200, 350];
const FICTIONAL_PEAK_CAP = [52000, 48000, 44000, 40000, 36000, 32000, 28000, 24000, 20000, 16000, 12000, 9000];
const LEADERBOARD_EPOCH_MS = Date.UTC(2026, 11, 20, 12, 0, 0);

/** Jours « effectifs » d'un fictif : parfois il stagne une semaine, comme en vrai. */
function fictionalEffectiveDays(elapsedDays: number, seed: number): number {
  let eff = 0;
  const fullWeeks = Math.min(520, Math.floor(elapsedDays / 7));
  for (let w = 0; w < fullWeeks; w++) {
    eff += 7 * (0.55 + hash01(seed * 131 + w * 17) * 0.6); // 0,55 à 1,15
  }
  eff += (elapsedDays - fullWeeks * 7) * (0.55 + hash01(seed * 131 + fullWeeks * 17) * 0.6);
  // Plafond saisonnier doux : l'hiver ralentit tout le monde.
  return eff * (0.92 + 0.08 * Math.sin(elapsedDays / 58 + seed));
}

export function leaderboardOf(s: GameState, nowMs: number, isTrial: boolean): Leaderboard {
  const elapsedDays = Math.max(0, (nowMs - LEADERBOARD_EPOCH_MS) / 86400000);
  const leagues = SPEED_LEAGUES.map((league, leagueIdx) => {
    const speedScale = league.speed / 7;
    const rows: LeaderboardRow[] = (FICTIONAL_NAMES[leagueIdx] ?? []).map(([name, apiaryName], i) => {
      const seed = leagueIdx * 100 + i + 1;
      const eff = fictionalEffectiveDays(elapsedDays, seed);
      const basePoints = (FICTIONAL_BASE_POINTS[i] ?? 10) * Math.sqrt(speedScale);
      const rate = (FICTIONAL_RATE[i] ?? 2) * Math.sqrt(speedScale);
      const cap = 650 * speedScale;
      // Croissance qui ralentit avec le temps : pas de sauts absurdes,
      // et le joueur réel peut dépasser en jouant bien.
      const points = Math.round(basePoints + cap * (1 - Math.exp((-rate * eff) / cap)));
      const gameDays = (11 - i) * 22 * speedScale + elapsedDays * league.speed;
      const peakBase = FICTIONAL_PEAK[i] ?? 350;
      const peakCap = FICTIONAL_PEAK_CAP[i] ?? 9000;
      // Croissance asymptotique vers le plafond du niveau : pas de
      // population impossible, même après des mois de jeu.
      const peakWorkers = Math.round(
        peakCap - (peakCap - peakBase) * Math.exp(-eff * 0.004 * speedScale),
      );
      // Un fictif ne dépasse jamais la capacité d'un rucher : 24 ruches.
      const hives = Math.min(MAX_HIVES_PER_APIARY, i < 3 ? 5 : i < 6 ? 3 : i < 9 ? 2 : 1);
      // Variation saisonnière : grappe d'hiver beaucoup plus petite
      // que le pic de fin de printemps (une ruche ~40 000, jusqu'à 60 000).
      const doy = dayOfYear(gameDays);
      const seasonFactor =
        doy >= 334 || doy < 59 ? 0.35 : doy < 105 ? 0.55 : doy < 151 ? 0.85 : doy < 243 ? 1 : 0.6;
      const beesPerHiveNow = Math.round(peakWorkers * 0.82 * seasonFactor);
      const totalBeesNow = beesPerHiveNow * hives;
      const totalBeesPeak = Math.round(peakWorkers * 0.85) * hives;
      // Miel récolté aligné sur la population : une minuscule colonie
      // ne récolte rien (pas de hausse avant ~6 000 ouvrières).
      const honeyKg =
        peakWorkers < 6000
          ? 0
          : Math.round(
              (((peakWorkers - 5000) / 1000) * 0.45 * Math.sqrt(hives) + eff * rate * 0.008) * 10,
            ) / 10;
      return {
        rank: 0,
        name,
        apiaryName,
        points,
        title: titleFor(points).title,
        honeyKg,
        peakWorkers,
        beesPerHiveNow,
        totalBeesNow,
        totalBeesPeak,
        seasonsCrossed: Math.floor(gameDays / 91),
        wintersCrossed: Math.floor((gameDays + 90) / 365),
        hives,
        isYou: false,
        fictional: true,
        mode: i < 4 ? "confirme" : i < 8 ? "intermediaire" : "debutant",
      };
    });
    if (!isTrial && league.speed === s.speed) {
      rows.push({
        rank: 0,
        name: s.beekeeperName ?? "Apiculteur",
        apiaryName: s.apiaryName ?? "Mon rucher",
        points: s.points,
        title: titleFor(s.points).title,
        honeyKg: Math.round((s.harvestedTotalKg ?? 0) * 10) / 10,
        peakWorkers: Math.round(s.peakWorkers ?? s.workers),
        beesPerHiveNow: Math.round(s.workers),
        totalBeesNow: Math.round(s.workers),
        totalBeesPeak: Math.round(s.peakWorkers ?? s.workers),
        seasonsCrossed: s.seasonsCrossed ?? 0,
        wintersCrossed: s.wintersCrossed ?? 0,
        hives: hivesInApiary(s),
        isYou: true,
        fictional: false,
        mode: gameModeOf(s),
      });
    }
    rows.sort((a, b) => b.points - a.points || b.honeyKg - a.honeyKg);
    rows.forEach((r, idx) => { r.rank = idx + 1; });
    return { speed: league.speed, label: league.label, rows };
  });
  const yourLeague = leagues.find((l) => l.speed === s.speed);
  const you = yourLeague?.rows.find((r) => r.isYou);
  const ahead = you && yourLeague ? yourLeague.rows[you.rank - 2] : undefined;
  const behind = you && yourLeague ? yourLeague.rows[you.rank] : undefined;
  return {
    leagues,
    yourLeagueSpeed: s.speed,
    yourRank: you?.rank ?? null,
    gapAhead: you && ahead ? { name: ahead.name, points: ahead.points - you.points + 1 } : null,
    gapBehind: you && behind ? { name: behind.name, points: you.points - behind.points } : null,
  };
}

// ---------- Vue pour le client ----------

// ---------- Programme d'hiver (novembre-février) ----------
// L'hiver de jeu est long (environ 4 mois, soit ~17 jours réels en
// vitesse 1) : on ne change NI la vitesse NI le temps qui passe
// (équité des ligues x1/x2/x3, colonies existantes intactes), on
// donne de vrais petits gestes d'apiculteur à faire sans ouvrir la
// ruche. Missions courtes, une à la fois, points modestes une seule
// fois par hiver et par colonie (drapeau daté par hiver), journal à
// chaque mission. Rien qui contredise la réalité : pas de visite en
// plein froid, pas de sirop liquide, candi seulement si la ruche est
// légère, varroa seulement selon les règles déjà en place.
export interface WinterMission {
  id: string;
  icon: string;
  label: string;
  desc: string;
  points: number;
  done: boolean;
  ready: boolean; // faisable tout de suite avec le bouton de la mission
  blockedReason: string | null; // sinon, quoi faire d'abord (Magasin, Santé…)
  cta: string; // texte du bouton
}
export interface WinterProgram {
  visible: boolean; // novembre-février
  daysToSpring: number; // jours de jeu avant le 1er mars
  springDateLabel: string;
  realDaysToSpring: number; // à la vitesse de cette colonie, inchangée
  event: { icon: string; title: string; text: string };
  clusterText: string;
  reservesKg: number;
  reservesLabel: string;
  totalKg: number;
  candiStockKg: number;
  entranceReduced: boolean;
  plaquePosee: boolean;
  missions: WinterMission[];
  doneCount: number;
  totalPoints: number;
  nextMissionId: string | null;
  preparation: { label: string; stock: string; advice: string; itemId: string; searchLabel: string }[];
  explanation: string;
}

export function isWinterProgramPeriod(gameDay: number): boolean {
  const doy = dayOfYear(gameDay);
  return doy >= 304 || doy < 59; // 1er novembre -> 28 février
}
function winterSeasonId(gameDay: number): number {
  // Un même hiver enjambe le Nouvel An : novembre-décembre et
  // janvier-février suivants partagent le même numéro.
  return dayOfYear(gameDay) >= 300 ? yearOf(gameDay) : yearOf(gameDay) - 1;
}
function winterMissionFlag(s: GameState, id: string): string {
  return `hiver${winterSeasonId(s.gameDay)}:${id}`;
}

export function winterProgramOf(s: GameState): WinterProgram {
  const doy = dayOfYear(s.gameDay);
  const visible = isWinterProgramPeriod(s.gameDay);
  const daysToSpring = Math.max(0, doy >= 304 ? 365 - doy + 59 : 59 - doy);
  const weather = weatherOf(s.gameDay, climateOf(s));
  const weight = hiveWeight(s);
  const eq = equipmentOf(s);
  const stock = s.materiel ?? {};
  const mode = gameModeOf(s);
  const enfant = mode === "debutant";
  const dept = departmentView(s.departmentCode);

  // Petit événement du jour, lu dans la météo du modèle : le dessin
  // (neige, rouge-gorge, vol de propreté) suit les mêmes chiffres.
  const event = s.dead
    ? { icon: "🕯️", title: "Colonie éteinte", text: "La ruche est silencieuse. On peut repartir au printemps avec un nouvel essaim hiverné, le 1er mars." }
    : weather.tempC <= 1 && weather.rain
      ? { icon: "❄️", title: "Neige sur le rucher", text: "La neige couvre les toits et peut boucher l'entrée : dégage-la doucement, sans taper la ruche. Dedans, la grappe tient chaud, aucun apport dehors." }
      : weather.tempC <= 0
        ? { icon: "🧊", title: "Gel", text: "Il gèle : la grappe se resserre autour de la reine et brûle ses réserves lentement. On soupèse, on écoute, on n'ouvre pas." }
        : weather.tempC >= 10 && !weather.rain && doy >= 31 && doy < 59
          ? { icon: "🌤️", title: "Redoux de fin d'hiver", text: "Jour doux : quelques abeilles sortent en vol de propreté, et les premières rapportent du pollen de noisetier ou de saule si ton département fleurit déjà. La reine a repris sa ponte." }
          : weather.tempC >= 10 && !weather.rain
            ? { icon: "🌤️", title: "Redoux", text: "Jour doux d'hiver : la grappe se desserre un peu, quelques abeilles sortent en vol de propreté puis rentrent. Pas encore de miellée : les réserves font vivre la colonie." }
            : weather.windKmh >= 32
              ? { icon: "💨", title: "Vent fort", text: "Le vent secoue les toits : vérifie qu'ils sont bien posés et que l'entrée n'est pas bouchée par des débris, sans ouvrir." }
              : weather.rain
                ? { icon: "🌧️", title: "Pluie froide", text: "Pluie d'hiver : personne ne sort, la grappe vit sur ses réserves. Le rouge-gorge visite le rucher, les abeilles restent au chaud." }
                : { icon: "🐦", title: "Calme d'hiver", text: "Journée calme et froide : la grappe ronronne doucement dans la ruche, le rouge-gorge sautille près de l'entrée. On observe sans déranger." };

  const clusterText = s.dead
    ? "Plus de grappe : la colonie s'est éteinte."
    : s.workers >= 12000
      ? `Belle grappe d'environ ${Math.round(s.workers).toLocaleString("fr-FR")} abeilles : serrées autour de la reine, elles gardent le centre au chaud en faisant vibrer leurs muscles.`
      : s.workers >= 6000
        ? `Grappe d'environ ${Math.round(s.workers).toLocaleString("fr-FR")} abeilles : elle tient chaud à la reine, mais surveille les réserves, une petite grappe consomme proportionnellement plus.`
        : `Petite grappe d'environ ${Math.round(s.workers).toLocaleString("fr-FR")} abeilles : fragile par grand froid, réserves et entrée réduite comptent double.`;

  const hasCadres = (stock.cadresHausse ?? 0) + (stock.cadresCorps ?? 0) > 0;
  const hasCire = (stock.cireHausse ?? 0) + (stock.cireCorps ?? 0) > 0;
  const hasHaussesPots = (s.ownedHausses ?? 0) > 0 || (stock.pots ?? 0) > 0;
  const ficheLue = readLesson(s, "hiver-grappe") || readLesson(s, "visite-douce");
  const varroaFait = (s.varroaCounts ?? []).some((c) => isWinterProgramPeriod(c.gameDay))
    || (s.lastTreatDay > startGameDayOf(s) && isWinterProgramPeriod(s.lastTreatDay));
  const springFlowers = dept?.floraisons?.[1]?.text ?? dept?.floraisons?.[0]?.text
    ?? "le saule et le noisetier, puis les fruitiers et le colza";

  const defs: Omit<WinterMission, "done">[] = [
    {
      id: "peser", icon: "⚖️", points: 2, ready: true, blockedReason: null, cta: "Soupeser la ruche",
      label: enfant ? "Soupèse la ruche" : "Peser / soupeser la ruche",
      desc: enfant
        ? "Soulève doucement l'arrière de la ruche, sans l'ouvrir. Lourde = plein de miel pour l'hiver."
        : `Sans ouvrir : le poids dit les réserves. En ce moment environ ${weight.totalKg.toLocaleString("fr-FR")} kg au total, dont ${weight.reservesKg.toLocaleString("fr-FR")} kg de réserves.`,
    },
    {
      id: "candi", icon: "🍬", points: 2, ready: true, blockedReason: null, cta: "Vérifier le candi",
      label: "Vérifier les réserves et le candi",
      desc: weight.reservesKg < 8
        ? `Réserves légères (${weight.reservesKg.toLocaleString("fr-FR")} kg) : c'est le moment de poser du candi au-dessus de la grappe, avec le geste « Nourrir » dans Gestes. Jamais de sirop liquide en plein froid.`
        : `Réserves correctes (${weight.reservesKg.toLocaleString("fr-FR")} kg) : pas de candi pour rien, on garde le stock (${candiStockKg(s).toLocaleString("fr-FR")} kg au rucher) pour la fin d'hiver si ça baisse.`,
    },
    {
      id: "entree", icon: "🚪", points: 2, ready: true, blockedReason: null, cta: "Dégager l'entrée",
      label: enfant ? "Dégage la porte des abeilles" : "Dégager l'entrée, sans ouvrir",
      desc: "Neige, feuilles et abeilles mortes peuvent boucher l'entrée : on dégage doucement avec un petit bâton, sans taper la ruche. L'air doit circuler, les souris rester dehors.",
    },
    {
      id: "ecouter", icon: "👂", points: 2, ready: true, blockedReason: null, cta: "Écouter la ruche",
      label: enfant ? "Écoute les abeilles" : "Écouter et observer, sans ouvrir",
      desc: enfant
        ? "Colle ton oreille contre la ruche : un petit ronronnement, c'est la grappe qui tient chaud."
        : "Oreille contre la paroi : un ronronnement régulier, c'est la grappe vivante. À l'entrée, quelques abeilles mortes sont normales en hiver ; un tapis de mortes, non.",
    },
    {
      id: "plaque-entree", icon: "🛡️", points: 2, ready: true, blockedReason: null, cta: "Vérifier plaque et entrée",
      label: "Vérifier plaque de fond et entrée réduite",
      desc: `Plaque de fond ${eq.plaquePosee ? "posée" : "retirée"} · entrée ${s.entranceReduced ? "réduite" : "grande ouverte"}. En hiver : plaque posée contre le froid, entrée réduite contre souris et pillage. Les gestes sont dans la page Gestes.`,
    },
    {
      id: "cadres-cire", icon: "🪵", points: 3,
      ready: hasCadres && hasCire,
      blockedReason: hasCadres && hasCire ? null
        : "Il te faut des cadres et de la cire gaufrée en stock : au Magasin, cadres de hausse (16 €) et cire de hausse (15 €), ou cadres/cire de corps. Prix affichés là-bas, achat confirmé comme d'habitude.",
      cta: "Préparer cadres et cire",
      label: "Préparer les cadres et la cire",
      desc: "Le travail d'hiver de l'apiculteur : filer les cadres, poser les feuilles de cire gaufrée, tout sera prêt quand la colonie voudra bâtir au printemps.",
    },
    {
      id: "enfumoir", icon: "🔥", points: 2, ready: true, blockedReason: null, cta: "Nettoyer le matériel",
      label: "Nettoyer enfumoir et matériel",
      desc: "Enfumoir décapé, lève-cadre nettoyé, tenue lavée : au printemps, on repart avec du matériel propre, sans propolis collée partout.",
    },
    {
      id: "hausses-pots", icon: "🍯", points: 3,
      ready: hasHaussesPots,
      blockedReason: hasHaussesPots ? null
        : "Pas encore de hausse ni de pots en stock : la hausse Dadant 9 cadres est au Magasin (35 € posée, ou hausse bois 30 € + cadres), les pots de 250 g aussi (10 € le lot).",
      cta: "Préparer hausses et pots",
      label: "Préparer hausses et pots",
      desc: "Hausses vérifiées, cadres prêts, pots et couvercles comptés : quand la miellée de printemps arrivera, il n'y aura plus qu'à poser.",
    },
    {
      id: "floraisons", icon: "🌼", points: 2, ready: true, blockedReason: null, cta: "Planifier les floraisons",
      label: dept ? `Planifier les floraisons (${dept.name})` : "Planifier les floraisons du printemps",
      desc: dept
        ? `Chez toi (${dept.name}, ${dept.climateLabel}), le printemps commencera par ${springFlowers}. Hausse à préparer ${dept.hausseTiming}.`
        : "Choisis ton département en haut de l'Aperçu : le jeu adaptera les floraisons, et tu sauras quand préparer la hausse chez toi.",
    },
    {
      id: "fiche-hiver", icon: "📖", points: 3,
      ready: ficheLue,
      blockedReason: ficheLue ? null
        : "Lis d'abord la fiche « L'hiver en grappe et le candi » dans Apprendre → Encyclopédie, puis reviens valider cette mission.",
      cta: "Valider la fiche d'hiver",
      label: "Relire la fiche d'hiver",
      desc: "Grappe, candi, pourquoi on n'ouvre pas : la fiche d'hiver de l'encyclopédie, relue au chaud pendant que les abeilles dorment presque.",
    },
    {
      id: "varroa-hiver", icon: "🕷️", points: 3,
      ready: varroaFait,
      blockedReason: varroaFait ? null
        : "Compte d'abord le varroa sur lange (page Santé ou Gestes, sans ouvrir), ou traite hors couvain selon les règles de Santé : jamais avec les hausses, produit autorisé seulement.",
      cta: "Valider le suivi varroa d'hiver",
      label: mode === "confirme" ? "Varroa hors couvain : comptage / traitement d'hiver" : "Suivre le varroa en hiver",
      desc: mode === "confirme"
        ? "En hiver, presque tout le varroa est sur les abeilles adultes, pas sous les opercules : c'est le moment du comptage sur lange et, si le seuil est dépassé, du traitement hors couvain autorisé."
        : "En hiver, les varroas sont sur les abeilles, pas cachés dans le couvain : on compte ceux qui tombent sur le lange, sans ouvrir la ruche.",
    },
  ];
  const missions: WinterMission[] = defs.map((d) => ({
    ...d,
    done: (s.flags[winterMissionFlag(s, d.id)] ?? 0) > 0,
  }));
  const next = missions.find((m) => !m.done) ?? null;
  return {
    visible,
    daysToSpring,
    springDateLabel: dateLabel(s.gameDay + daysToSpring),
    realDaysToSpring: Math.round((daysToSpring / Math.max(1, s.speed)) * 10) / 10,
    event,
    clusterText,
    reservesKg: weight.reservesKg,
    reservesLabel: weight.label,
    totalKg: weight.totalKg,
    candiStockKg: Math.round(candiStockKg(s) * 10) / 10,
    entranceReduced: s.entranceReduced,
    plaquePosee: eq.plaquePosee,
    missions,
    doneCount: missions.filter((m) => m.done).length,
    totalPoints: missions.reduce((a, m) => a + m.points, 0),
    nextMissionId: next?.id ?? null,
    preparation: [
      {
        label: "Cadres et cire", itemId: "cadresHausse", searchLabel: "cadres de hausse",
        stock: `${(stock.cadresHausse ?? 0) + (stock.cadresCorps ?? 0)} lot(s) de cadres · ${(stock.cireHausse ?? 0) + (stock.cireCorps ?? 0)} lot(s) de cire`,
        advice: hasCadres && hasCire ? "Prêts à préparer dans l'atelier d'hiver." : "À compléter au Magasin avant le printemps.",
      },
      {
        label: "Hausses", itemId: "hausseBois", searchLabel: "hausse bois",
        stock: `${s.ownedHausses ?? 0} hausse(s) à toi, ${s.hausses} sur la ruche`,
        advice: (s.ownedHausses ?? 0) > 0 ? "Vérifie les cadres de hausse pendant l'hiver." : "Une hausse d'avance évite de courir en pleine miellée.",
      },
      {
        label: "Pots de miel", itemId: "pots", searchLabel: "pots de miel",
        stock: `${stock.pots ?? 0} lot(s) de pots de 250 g`,
        advice: (stock.pots ?? 0) > 0 ? "Pots comptés, couvercles vérifiés : prêt pour la récolte." : "Les pots se commandent en hiver, pas le jour de la récolte.",
      },
      {
        label: "Candi de secours", itemId: "candi25kg", searchLabel: "candi",
        stock: `${candiStockKg(s).toLocaleString("fr-FR")} kg au rucher`,
        advice: candiStockKg(s) > 0 ? "À poser seulement si la ruche devient légère." : "Un pain de candi en réserve, au cas où la fin d'hiver serait rude.",
      },
    ],
    explanation: enfant
      ? "En hiver, les abeilles se serrent en boule pour garder la chaleur. Si on ouvre la ruche, le froid rentre et elles peuvent mourir. Alors on les laisse tranquilles, et on fait des petits travaux dehors et dans l'atelier en attendant le printemps."
      : "En hiver, la colonie vit en grappe : ouvrir casse cette grappe, fait chuter la température et coûte des réserves, parfois la colonie. Le vrai travail d'hiver se fait sans ouvrir : soupeser, dégager l'entrée, écouter, compter le varroa sur lange, préparer cadres, cire, hausses et pots. La vitesse du jeu ne change pas en hiver : c'est la même pour toutes les colonies de ta ligue.",
  };
}

/** Valide une mission d'hiver : points une seule fois par hiver. */
export function doWinterMission(s: GameState, missionId: string): { ok: boolean; message: string } {
  if (!isWinterProgramPeriod(s.gameDay)) {
    return { ok: false, message: "Le programme d'hiver court de novembre à février. Au printemps, place aux visites, aux hausses et aux miellées !" };
  }
  if (s.dead) return { ok: false, message: "La colonie s'est éteinte : plus de missions d'hiver pour cette ruche." };
  const program = winterProgramOf(s);
  const mission = program.missions.find((m) => m.id === missionId);
  if (!mission) return { ok: false, message: "Mission d'hiver inconnue." };
  if (mission.done) return { ok: false, message: `« ${mission.label} » est déjà fait pour cet hiver : les points ne se gagnent qu'une fois par hiver, comme en vrai on ne refait pas le même travail.` };
  if (!mission.ready) return { ok: false, message: mission.blockedReason ?? "Pas encore faisable : regarde le programme d'hiver dans l'Aperçu." };
  s.flags[winterMissionFlag(s, mission.id)] = 1;
  s.points += mission.points;
  const weight = hiveWeight(s);
  const details: Record<string, string> = {
    peser: `Ruche soupesée sans ouvrir : environ ${weight.totalKg.toLocaleString("fr-FR")} kg au total, ${weight.reservesKg.toLocaleString("fr-FR")} kg de réserves (${weight.label}). Noté dans le carnet de poids.`,
    candi: weight.reservesKg < 8
      ? `Réserves vérifiées : ${weight.reservesKg.toLocaleString("fr-FR")} kg, c'est léger. Pose du candi au-dessus de la grappe avec « Nourrir » dans Gestes, jamais de sirop liquide en plein froid.`
      : `Réserves vérifiées : ${weight.reservesKg.toLocaleString("fr-FR")} kg, la grappe a de quoi tenir. Candi gardé en réserve (${candiStockKg(s).toLocaleString("fr-FR")} kg au rucher), on ne nourrit pas pour rien.`,
    entree: "Entrée dégagée en douceur, sans taper la ruche : l'air circule, les abeilles mortes et la neige ne bouchent plus le passage, les souris restent dehors.",
    ecouter: "Oreille contre la paroi : ronronnement régulier, la grappe est vivante et tient chaud à la reine. Rien à ouvrir, tout va bien.",
    "plaque-entree": `Plaque de fond ${equipmentOf(s).plaquePosee ? "posée" : "retirée"}, entrée ${s.entranceReduced ? "réduite" : "grande ouverte"} : vérifié. En hiver, plaque posée et entrée réduite protègent la grappe du froid, des souris et du pillage.`,
    "cadres-cire": "Cadres filés et cire gaufrée posée dans l'atelier d'hiver : au printemps, la colonie n'aura plus qu'à bâtir.",
    enfumoir: "Enfumoir décapé, lève-cadre et tenue nettoyés : le matériel est prêt et propre pour la première visite de printemps.",
    "hausses-pots": "Hausses vérifiées et pots comptés : quand la miellée arrivera, tout sera prêt à poser et à remplir.",
    floraisons: program.missions.find((m) => m.id === "floraisons")?.desc ?? "Floraisons du printemps notées dans le carnet.",
    "fiche-hiver": "Fiche d'hiver relue : grappe, candi, et pourquoi on n'ouvre jamais en plein froid. Les abeilles, elles, continuent de tenir chaud.",
    "varroa-hiver": "Suivi varroa d'hiver validé : comptage sur lange ou traitement hors couvain selon les règles, sans ouvrir la grappe pour rien.",
  };
  if (mission.id === "peser") {
    s.weightLog = [...(s.weightLog ?? []), { gameDay: s.gameDay, totalKg: weight.totalKg, reservesKg: weight.reservesKg }].slice(-60);
  }
  const remaining = program.missions.filter((m) => !m.done && m.id !== mission.id).length;
  return {
    ok: true,
    message: `Mission d'hiver réussie : ${mission.label} (+${mission.points} points). ${details[mission.id] ?? ""}${remaining > 0 ? ` Plus que ${remaining} mission(s) d'hiver avant le printemps.` : " Programme d'hiver terminé : la colonie peut attendre le printemps, tout est prêt !"}`,
  };
}

// ---------- Atelier de l'apiculteur (intermédiaire / expert) ----------
// Prix du miel selon la saison : la demande monte avant les fêtes et en
// hiver (peu de stock), elle baisse juste après les récoltes. Jamais de
// payer-pour-gagner : c'est le marché du village, pas un achat réel.
export function honeySeasonFactor(s: GameState): number {
  const doy = dayOfYear(s.gameDay);
  if (doy >= 320 || doy < 45) return 1.15; // fêtes / hiver : +15 %
  if (doy >= 195 && doy < 255) return 0.9; // pleine récolte d'été : -10 %
  if (doy >= 255 && doy < 320) return 1.05; // automne, foire locale : +5 %
  return 1;
}
export function honeySeasonLabel(s: GameState): string {
  const f = honeySeasonFactor(s);
  if (f > 1.1) return "prix de saison +15 % : hiver, les pots se font rares";
  if (f > 1) return "prix de saison +5 % : foire d'automne du village";
  if (f < 1) return "prix de saison -10 % : tout le monde récolte en même temps";
  return "prix de saison normal";
}

export interface Atelier {
  visible: boolean; // intermédiaire et expert seulement, enfant inchangé
  expert: boolean;
  beeSamples: { ageDays: number; job: string; sharePercent: number }[];
  forecast7: { dateLabel: string; label: string; tempC: number; rain: boolean; windKmh: number }[];
  treatmentAdvice: string;
  heat: { tempC: number; waterPoint: boolean; shadeNet: boolean; advice: string };
  flowerGap: { floraison: string; patches: number; advice: string };
  hygiene: { tests: { dateLabel: string; cleanedPercent: number }[]; lastPercent: number | null; advice: string };
  exterior: { lines: string[]; reads: number };
  honeyPrice: { baseKg: number; seasonKg: number; label: string };
  shortGoals: { id: string; label: string; done: boolean }[];
}

function beeJobOf(ageDays: number): string {
  if (ageDays < 3) return "nettoyeuse : elle prépare les alvéoles";
  if (ageDays < 12) return "nourrice : elle nourrit les larves à la gelée";
  if (ageDays < 18) return "cirière, magasinière ou ventileuse : cire, nectar rangé, air renouvelé";
  if (ageDays < 21) return "ventileuse ou gardienne : entrée contrôlée, ruche aérée, avant les premiers vols";
  return "butineuse : nectar, pollen, eau et propolis";
}

export function atelierOf(s: GameState): Atelier {
  const mode = gameModeOf(s);
  const doy = dayOfYear(s.gameDay);
  const weather = weatherOf(s.gameDay, climateOf(s));
  const roles = workerRoles(s);
  // Échantillon d'âges réels depuis les cohortes d'ouvrières.
  const cohorts = (s.workerCohorts ?? []).filter((c) => c.count > 0.01);
  const total = cohorts.reduce((a, c) => a + c.count, 0) || 1;
  const byJob = new Map<string, { ageSum: number; count: number }>();
  for (const c of cohorts) {
    const age = Math.max(0, s.gameDay - c.birthDay);
    const job = beeJobOf(age);
    const cur = byJob.get(job) ?? { ageSum: 0, count: 0 };
    cur.ageSum += age * c.count; cur.count += c.count;
    byJob.set(job, cur);
  }
  const beeSamples = [...byJob.entries()]
    .map(([job, v]) => ({ ageDays: Math.round(v.ageSum / Math.max(1, v.count)), job, sharePercent: Math.round((v.count / total) * 100) }))
    .sort((a, b) => a.ageDays - b.ageDays);
  const forecast7 = Array.from({ length: 7 }, (_, i) => {
    const w = weatherOf(s.gameDay + i + 1, climateOf(s));
    return { dateLabel: dateLabel(s.gameDay + i + 1), label: w.label, tempC: w.tempC, rain: w.rain, windKmh: w.windKmh };
  });
  const hotDays = forecast7.filter((d) => d.tempC >= 29).length;
  const coldDays = forecast7.filter((d) => d.tempC < 12).length;
  const treatmentAdvice = hotDays >= 2
    ? `Météo des 7 prochains jours : ${hotDays} jour(s) à 29 °C ou plus. Évite l'acide formique par forte chaleur (évaporation trop brutale) ; les bandelettes ou le thymol passent mieux, toujours sans les hausses.`
    : coldDays >= 4
      ? "Météo des 7 prochains jours plutôt froide : thymol et acide formique perdent en efficacité sous 12-15 °C. Attends un redoux ou choisis les bandelettes, sans les hausses."
      : "Météo des 7 prochains jours favorable à la plupart des traitements : choisis selon la saison, la présence de couvain et les hausses (jamais de traitement avec les hausses).";
  const heatAdvice = weather.tempC >= 30
    ? `Canicule (${weather.tempC} °C) : les abeilles ventilent et font la barbe. Un point d'eau proche (avec flotteurs, jamais d'eau profonde) et un ombrage l'après-midi soulagent vraiment la colonie.`
    : weather.tempC >= 26
      ? `Chaud (${weather.tempC} °C) : surveille la barbe à l'entrée et l'eau rapportée. Prépare le point d'eau avant la vraie canicule.`
      : `Température du moment : ${weather.tempC} °C. Pas de stress de chaleur ; le point d'eau et l'ombrage serviront dès les journées à 30 °C.`;
  const zone = climateOf(s).id;
  const gapAdvice =
    (zone === "mediterraneen" || zone === "corse" || zone === "sud-interieur") && doy >= 190 && doy < 255
      ? "Creux sec de l'été dans le Sud : presque rien de frais à butiner. Eau proche avec flotteurs, ombrage l'après-midi, réserves surveillées et entrée réduite contre le pillage ; la saison repartira avec la bruyère d'automne et l'arbousier."
      : zone === "tropical"
        ? "Floraisons presque toute l'année au rythme des pluies : surveille surtout les réserves en saison humide et le varroa, qui ne fait pas de pause d'hiver."
        : zone === "montagne" && doy >= 240
          ? "La saison de montagne se referme vite : vérifie tôt les grosses réserves d'hivernage, la grappe va tenir des mois."
          : doy >= 195 && doy < 255
            ? "Trou de floraison d'été possible après le tilleul : ronce, trèfle blanc, phacélie et bourrache plantés au rucher bouchent ce trou."
            : doy >= 45 && doy < 105
              ? `Démarrage de printemps chez toi : ${floraisonOf(doy, climateOf(s)).nom.toLowerCase()}. Planter des fruitiers et des fleurs précoces aide les premières sorties.`
              : doy >= 255 && doy < 320
                ? "Fin de saison : les dernières fleurs donnent le dernier pollen avant l'hiver. Un massif tardif prolonge l'apport."
                : "Hors floraison : prépare les massifs pour le printemps, les abeilles ne butinent pas en hiver.";
  const tests = (s.hygieneTests ?? []).map((t) => ({ dateLabel: dateLabel(t.gameDay), cleanedPercent: t.cleanedPercent }));
  const lastPercent = tests.length ? (tests[tests.length - 1]?.cleanedPercent ?? null) : null;
  const hygieneAdvice = lastPercent == null
    ? "Test d'hygiène (expert) : on perce un petit carré de couvain operculé témoin et on mesure en 24 h la part nettoyée. Une colonie hygiénique nettoie vite, ce qui aide contre varroa et loques. C'est un repère de sélection, pas un traitement."
    : lastPercent >= 80
      ? `Dernier test : ${lastPercent} % nettoyé en 24 h. Colonie très hygiénique, bon signe pour la sélection.`
      : lastPercent >= 50
        ? `Dernier test : ${lastPercent} % nettoyé en 24 h. Hygiène moyenne : à surveiller, refaire le test plus tard dans la saison.`
        : `Dernier test : ${lastPercent} % nettoyé en 24 h. Nettoyage lent : colonie à surveiller de près côté maladies, pas une reine à multiplier en priorité.`;
  const exteriorLines: string[] = [];
  exteriorLines.push(roles.activeForagers > 20
    ? `Allées et venues franches (${Math.round(roles.activeForagers)} butineuses actives) : la colonie travaille, la reine pond probablement bien.`
    : roles.foragers > 0
      ? `Peu de sorties (${Math.round(roles.activeForagers)} butineuses actives) : météo, petite colonie ou trou de floraison, à croiser avec la saison.`
      : "Aucune butineuse dehors : colonie trop petite, hiver ou mauvais temps. Normal si la colonie démarre.");
  exteriorLines.push(s.pollenKg > 0.05 && roles.activeForagers > 10
    ? "Des pelotes de pollen rentrent : il y a du couvain ouvert à nourrir, bon signe de ponte."
    : "Peu ou pas de pollen qui rentre : couvain faible, saison creuse ou reine en pause, à vérifier sans ouvrir tout de suite.");
  exteriorLines.push(roles.beardBees > 50
    ? `Barbe à l'entrée (${Math.round(roles.beardBees)} abeilles) : chaleur ou manque de place, pense eau, ombre et hausse si la colonie est forte.`
    : "Pas de barbe à l'entrée : pas de surchauffe ni de congestion visible.");
  exteriorLines.push(hornetStress(s) > 0.3
    ? "Vol figé et stress devant l'entrée : pression de frelon asiatique, les butineuses hésitent. Pièges et porte réduite aident."
    : "Vol détendu devant l'entrée, pas de stress de frelon marqué pour le moment.");
  const baseKg = s.honeyStockPriceKg || priceForHoneyType(s.honeyStockType);
  return {
    visible: mode !== "debutant",
    expert: mode === "confirme",
    beeSamples,
    forecast7,
    treatmentAdvice,
    heat: { tempC: weather.tempC, waterPoint: !!s.waterPoint, shadeNet: !!s.shadeNet, advice: heatAdvice },
    flowerGap: { floraison: floraisonOf(doy, climateOf(s)).nom, patches: s.flowerPatches, advice: gapAdvice },
    hygiene: { tests, lastPercent, advice: hygieneAdvice },
    exterior: { lines: exteriorLines, reads: s.exteriorReads ?? 0 },
    honeyPrice: { baseKg, seasonKg: Math.round(baseKg * honeySeasonFactor(s) * 10) / 10, label: honeySeasonLabel(s) },
    shortGoals: [
      { id: "lire-planche", label: "Observer l'entrée sans ouvrir", done: (s.exteriorReads ?? 0) > 0 },
      { id: "compter-varroa", label: "Compter le varroa (sucre glace ou lange)", done: (s.varroaCounts ?? []).length > 0 },
      { id: "point-eau", label: "Poser un point d'eau au rucher", done: !!s.waterPoint },
      { id: "fleurs", label: "Planter un massif pour les trous de floraison", done: s.flowerPatches > 0 },
      { id: "vendre-saison", label: "Vendre du miel au bon moment de saison", done: s.ordersDelivered > 0 || s.totalEarnedCents > 0 },
      ...(mode === "confirme" ? [{ id: "hygiene", label: "Faire le test d'hygiène (expert)", done: (s.hygieneTests ?? []).length > 0 }] : []),
    ],
  };
}

export interface Snapshot {
  beekeeperName: string;
  apiaryName: string;
  department: DepartmentView | null; // null = pas encore choisi, on demande au joueur
  departments: { code: string; name: string }[];
  apiaryPlaced: boolean;
  apiaryHives: number;
  apiaryMaxHives: number;
  competitionPercent: number;
  apiaryX: number | null;
  apiaryY: number | null;
  mapParcels: { id: string; kind: ParcelKind; label: string; points: [number, number][]; labelX: number; labelY: number }[];
  mapAnalysis: ApiaryAnalysis | null; // résumé de l'emplacement actuel
  nextBroodChange: { label: string; inDays: number } | null;
  queenAgeDays: number;
  queenBirthYear: number;
  queenMarkName: string;
  queenMarkAdjective: string;
  queenMarkHex: string;
  queenMarkDigits: string;
  queenLayingPerDay: number; // ponte actuelle, en œufs par jour de jeu
  queenLayingExplanation: string; // pourquoi la ponte est à ce niveau, en mots simples
  queenCount: number;
  queenCellDaysLeft: number | null;
  queenMatingDaysLeft: number | null;
  gameDay: number;
  startGameDay: number;
  colonyDay: number;
  speed: number;
  speedLeague: string;
  dateLabel: string;
  year: number;
  season: string;
  weather: Weather;
  floraison: Floraison;
  hour: number; // heure dans la ruche (0..24)
  workers: number;
  workerRoles: WorkerRoles;
  eggs: number;
  larvae: number;
  firstLarvaeInDays: number | null; // si pas encore de larves : jours de jeu avant les premières (œuf = 3 jours)
  capped: number;
  nectarKg: number;
  syrupKg: number;
  syrupStoredKg: number;
  feederOn: boolean;
  feeder: {
    syrupKg: number; storedSyrupKg: number; totalSyrupKg: number; capacityKg: number; percent: number;
    lastFeedLabel: string | null; daysSinceFeed: number | null;
    empty: boolean; alert: string; needFeed: boolean; syrupStockLiters: number; candiStockKg: number;
  };
  pollenKg: number;
  honeyCorpsKg: number;
  honeyHausseKg: number;
  honeyHausseCappedKg: number;
  hausseCapacityKg: number;
  framesBuilt: number;
  hausses: number;
  hausseFramesBuilt: number;
  varroaPercent: number;
  hornetPressure: number;
  trapsActive: boolean;
  trapsDaysLeft: number;
  dead: boolean;
  levelIndex: number;
  levelName: string;
  nextLevelName: string | null;
  nextLevelThreshold: number | null;
  harvestedTotalKg: number;
  harvestCount: number;
  biggestHarvestKg: number; // pour le futur classement des apiculteurs
  seasonsCrossed: number;
  wintersCrossed: number;
  startedAtMs: number;
  peakWorkers: number;
  totalBirths: number;
  // variations par jour de jeu, pour faire vivre les compteurs seconde par seconde
  ratesPerGameDay: {
    workers: number;
    eggs: number;
    larvae: number;
    nectarKg: number;
    pollenKg: number;
    honeyKg: number;
  };
  actions: Record<ActionType, ActionResult>;
  conseil: string;
  // Progression et nouveautés prêtes pour la version publique
  points: number;
  quests: { id: string; label: string; points: number; done: boolean; progress: string }[];
  discoveries: { id: string; label: string; unlocked: boolean }[];
  badges: { label: string; desc: string; unlocked: boolean; progress: string }[];
  calendar: ReturnType<typeof calendarOf>;
  queenRace: QueenRace;
  raceChoicePending: boolean;
  queenRaceLabel: string;
  queenTraits: {
    douceur: number; productivite: number; tenue: number;
    defense: number; essaimage: number; economie: number; desc: string;
  };
  nextQueenRace: QueenRace | null;
  drones: number;
  droneBroodCapped: number;
  swarmPendingDaysLeft: number | null;
  swarmInTree: { workers: number; queenRaceLabel: string; daysLeft: number; realHoursLeft: number } | null;
  visitLog: VisitRecord[];
  visitRhythm: ReturnType<typeof visitRhythm>;
  varroaCounts: VarroaCount[];
  hiveWeight: ReturnType<typeof hiveWeight>;
  gameMode: GameMode;
  gameModeLabel: string;
  weightLog: { gameDay: number; totalKg: number; reservesKg: number }[];
  essaims: Essaim[];
  miellee: { nom: string; typeMiel: string; prixKg: number };
  honeyStockKg: number;
  honeyStockType: string;
  hausseHoneyType: string;
  waxKg: number;
  propolisG: number;
  pollenStockG: number;
  candles: number;
  hydromelLiters: number;
  hydromelReadyInDays: number | null;
  orders: (Order & { rewardEuros: number })[];
  flowerPatches: number;
  location: LocationId;
  traveling: boolean;
  hornetStress: number;
  hornetCapturedQueens: number;
  hornetCapturedWorkers: number;
  hornetNest: {
    x: number; y: number; label: string; place: string;
    stateCode: string; stateLabel: string; stateDetail: string;
    distanceKm: number | null; riskLabel: string | null;
    reported: boolean; treated: boolean; treatmentInDays: number | null;
    killedByBees: number; present: boolean; sizeLabel: string;
    reportStep: number; reportStepLabel: string; daysSinceReport: number | null;
    nextStepInDays: number | null; queensThisSpring: number;
    trapSpringDays: number; nestRiskPercent: number; nestRiskLabel: string;
  };
  entranceReduced: boolean;
  // Porte-monnaie et titres
  moneyEuros: number;
  totalEarnedEuros: number;
  totalSpentEuros: number;
  loanDebtEuros: number;
  moneyHistory: { gameDay: number; label: string; amountEuros: number; balanceEuros: number }[];
  beekeeperTitle: string;
  nextTitle: string | null;
  pointsToNextTitle: number | null;
  ownedHausses: number;
  materiel: Record<string, number>;
  magasinCatalog: typeof MAGASIN;
  equipment: {
    plaquePosee: boolean; plaqueOwned: boolean;
    fondType: "bois" | "plastique"; fondLabel: string;
    nourrisseurType: "bois" | "plastique"; nourrisseurLabel: string;
    conseilPlaque: string; grilleReinePosee: boolean; grilleReineOwned: boolean;
    corpsVitre: boolean; hausseVitree: boolean; voletsOuverts: boolean; conseilVitre: string;
  };
  hornetAsianCount: number;
  europeanHornetRisk: string;
  entranceDoorOwned: boolean;
  spareRuchettes: number;
  spareHives: number;
  honeyStockPriceKg: number;
  hydromelReady: boolean;
  currentLesson: LessonView | null;
  lessons: LessonView[];
  lessonsReadCount: number;
  lessonsTotal: number;
  encyclopedia: ReturnType<typeof encyclopediaOf>;
  tutorialEnabled: boolean;
  lessonCardsEnabled: boolean;
  smokerOwned: boolean;
  visitUntilMs: number;
  queenSeenVisit: boolean;
  visitOpen: boolean;
  parcours: ReturnType<typeof parcoursOf>;
  diagnostics: ReturnType<typeof diagnosticsOf>;
  leaderboard: Leaderboard;
  atelier: Atelier;
  hiver: WinterProgram;
}


/** Raison claire du niveau de ponte, affichée près du compteur d'œufs. */
export function queenLayingExplanation(s: GameState, laying: number): string {
  if (s.dead) return "La colonie s'est éteinte : plus de ponte.";
  if (s.queenless) return "Pas de reine en ponte pour le moment : les œufs disparaissent en 3 jours, puis les jeunes larves. Surveille la cellule royale ou le remérage.";
  if (s.queenMatingUntilDay != null && s.gameDay < s.queenMatingUntilDay)
    return "La jeune reine revient de son vol de fécondation : petite pause normale, la ponte reprend ensuite.";
  const brood = broodCounts(s);
  const nurses = Math.round(workerRoles(s).nurses);
  const stores = s.honeyCorpsKg + s.nectarKg;
  const doy = dayOfYear(s.gameDay);
  const season = seasonOf(doy);
  if (stores <= 0.02) return "Ponte arrêtée faute de réserves : nourris la colonie, la reine repartira quand il y aura de quoi élever le couvain.";
  if (season === "hiver") return doy >= 31
    ? "La reine a repris sa ponte en fin d'hiver : le couvain grandit dans la grappe, nourri par les réserves et le premier pollen. La ponte montera fort en mars."
    : "En plein hiver, la ponte est presque arrêtée : la grappe garde sa chaleur et vit sur les réserves. Elle reprendra en fin d'hiver.";
  if (s.workers < 100)
    return `Petite colonie de démarrage : seulement ${Math.max(1, nurses)} nourrice(s) pour réchauffer et nourrir le couvain, donc la reine pond doucement. Le couvain operculé (${Math.round(brood.capped)}) donnera les prochaines abeilles, et la ponte montera avec elles. Réserves et pollen sont là : ce n'est pas un blocage, c'est le rythme du démarrage.`;
  if (laying < 50) return "Ponte encore douce : elle suit le nombre de nourrices, le pollen qui rentre et la saison. Elle montera avec la population.";
  return "Ponte en cours : elle suit les nourrices, la saison, le pollen et la place dans les cadres.";
}

/** Couvain de faux-bourdons operculé estimé : en bas des cadres centraux
 *  du corps, jamais sur les cadres de rive. Saison de reproduction et
 *  force de la colonie commandent ; aucun en hiver. */
export function droneBroodCappedOf(s: GameState): number {
  const doy = dayOfYear(s.gameDay);
  if (s.dead || s.queenless || s.workers <= 3000 || doy < 60 || doy >= 243) return 0;
  const seasonFactor = doy < 90 ? 0.45 : doy < 120 ? 0.8 : doy < 212 ? 1 : 0.5;
  const frameFactor = Math.min(1, Math.max(0.35, s.framesBuilt / FRAMES_PER_CORPS));
  return Math.round(Math.min(1200, s.workers * 0.03) * seasonFactor * frameFactor);
}

export function snapshot(
  s: GameState, isTrial = false,
  opts?: { skipLeaderboard?: boolean },
): Snapshot {
  const doy = dayOfYear(s.gameDay);
  const season = seasonOf(doy);
  const weather = weatherOf(s.gameDay, climateOf(s));
  const brood = broodCounts(s);
  const W = s.workers;
  const winter = season === "hiver";
  const stores = s.honeyCorpsKg + s.nectarKg;

  // Dérivées approximatives pour l'affichage en direct, avec les mêmes
  // métiers que le modèle : pas de butineuse = aucun apport extérieur.
  const roles = workerRoles(s);
  const traveling = s.gameDay < s.travelUntilDay;
  const lateWinterFlight = winter && doy >= 45 && weather.tempC >= 10 && weather.kind !== "pluie";
  const foragers = weather.tempC >= 9 && (!winter || lateWinterFlight) && !traveling && weather.kind !== "pluie"
    ? Math.max(0, roles.foragers - roles.waterForagers)
    : 0;
  const hornetForageFactor = 1 - 0.55 * hornetStress(s);
  const nectarIn = foragers * 0.00013 * nectarFlowOf(s, doy) * weather.factor * locationFlowFactor(s) * hornetForageFactor;
  const pollenIn = foragers * 0.00009 * pollenFlowOf(s, doy) * weather.factor * locationPollenFactor(s) * hornetForageFactor;
  const ripen = Math.min(
    s.nectarKg * 2,
    (roles.buildersStores + roles.ventilators * 1.5) * 0.00095 + (W < 100 ? 0.001 : 0),
  );
  const laying = layingRatePerDay(s);
  const emergence = brood.capped / 12;
  const deaths = W / workerLifespan(doy) + (stores <= 0.02 && !s.dead ? W * 0.035 : 0);

  const lvl = levelFor(W);
  const next = LEVELS[lvl + 1];

  let conseil: string;
  if (!s.dead && s.raceChoiceDone !== true)
    conseil = "Choisis bien ta race dès le départ, juste sous le nom de ton rucher : abeille noire locale, économe et défensive, ou Buckfast douce et productive sur les grandes miellées. Ce choix unique ne recommence pas ta colonie, puis il sera verrouillé pour cette reine.";
  else if (!s.dead && s.swarmInTree)
    conseil = `Essaim posé dans l'arbre ! Plus que ${Math.max(0.1, Math.round((s.swarmInTree.expiresDay - s.gameDay) * 10) / 10)} jour(s) de jeu pour le cueillir, après il s'envole définitivement. Bouton « Cueillir l'essaim » sous la vue extérieure.`;
  else if (!s.dead && s.swarmPendingUntilDay != null)
    conseil = "Cellules royales en vue : la colonie prépare un essaimage. Divise pour créer un essaim, ou laisse partir l'essaim — à toi de choisir dans le bloc Rucher et miellées.";
  else if (!s.dead && s.queenCellStartedDay != null)
    conseil = "Cellule royale en cours : une jeune reine naîtra dans quelques jours pour prendre le relais. Laisse la colonie tranquille.";
  else if (!s.dead && s.queenMatingUntilDay != null && s.gameDay < s.queenMatingUntilDay)
    conseil = "La jeune reine fait son vol de fécondation : la ponte reprend dans quelques jours, c'est normal.";
  else if (s.dead) conseil = "La colonie s'est éteinte. Repars avec une nouvelle reine quand tu veux.";
  else if (stores < 0.4 && s.hausses === 0) conseil = "Les réserves sont presque vides : nourris au sirop avant que la colonie ne s'affaiblisse.";
  else if (varroaPercent(s) > 3 && s.hausses === 0) conseil = "Le varroa dépasse 3 % : c'est le moment de traiter.";
  else if (varroaPercent(s) > 3) conseil = "Le varroa grimpe : récolte les hausses, retire-les, puis traite.";
  else if (effectiveHornetPressure(s) > 0.35 && !trapsActive(s)) conseil = "Les frelons asiatiques sont devant la planche d'envol : les gardiennes sont renforcées, mais pose un piège, mets la porte anti-frelon, et signale le nid sur la carte si ce n'est pas fait.";
  else if (roles.beardLevel > 0.2) conseil = "Barbe devant la ruche : chaleur et colonie serrée, ventileuses à l'entrée et eau rapportée. Vérifie la place et les hausses ; une barbe de chaleur ne veut pas dire essaimage certain, regarde aussi les cellules royales.";
  else if (!winter && W < 100) conseil = "Petite colonie : les ouvrières restent dedans réchauffer et soigner le couvain, aucune butineuse pour l'instant. Le nectar et le pollen de l'extérieur ne monteront qu'avec les premières butineuses ; en attendant, le sirop du nourrisseur aide.";
  else if (s.hausses >= 1 && hausseDessusCadresPleins(s) >= HAUSSE_ALERTE_CADRES_PLEINS && (season === "printemps" || season === "été"))
    conseil = `La hausse du dessus est à ${cadresPleinsLabel(hausseDessusCadresPleins(s))} cadres pleins sur 9 : pose la suivante pour donner de la place avant que la colonie se sente à l'étroit.`;
  else if (s.honeyHausseCappedKg >= 3 && harvestSurplusBlockedByReserves(s) && (season === "printemps" || season === "été")) conseil = `Il y a ${s.honeyHausseCappedKg.toFixed(1)} kg de miel operculé dans la hausse, mais les réserves du corps sont trop basses : ce n'est pas un surplus, laisse ce miel aux abeilles et nourris d'abord. Le miel du corps n'est jamais récolté.`;
  else if (s.honeyHausseCappedKg >= 3 && (season === "printemps" || season === "été")) conseil = `Il y a ${s.honeyHausseCappedKg.toFixed(1)} kg de miel operculé dans les hausses : belle récolte en vue !`;
  else if (s.hausses === 0 && corpsQuasimentPlein(s))
    conseil = `Environ 8 cadres du corps sont occupés : pose une hausse sans traîner, ${departmentView(s.departmentCode)?.hausseTiming ?? "avant la grande miellée de printemps"}, et au plus tard en été. Sinon la colonie manque de place et risque les cellules royales.`;
  else if (s.hausses === 0 && corpsApprochePlein(s))
    conseil = `Le corps se remplit bien, autour de 7 cadres occupés : prépare ta hausse. On la pose vers 8 cadres occupés, ${departmentView(s.departmentCode)?.hausseTiming ?? "avant la grande miellée de printemps si la colonie suit"}, et au plus tard en été.`;
  else if (s.hausses === 0 && season === "été" && W >= 7000) conseil = "C'est l'été et la colonie n'a toujours pas de hausse : pose-en au moins une pour donner de la place et stocker le surplus.";
  else if (s.hausses === 0 && W >= 7000 && season === "printemps" && s.framesBuilt >= 6.5) conseil = `La colonie grandit : environ 6 cadres au printemps, hausse vers 8 cadres occupés, ${departmentView(s.departmentCode)?.hausseTiming ?? "avant la grande miellée de printemps si elle suit"}.`;
  else if (season === "printemps" && doy >= 59 && doy < 80 && s.hausses === 0 && s.framesBuilt < 7)
    conseil = "1er mars, la saison démarre : les abeilles sortent chercher le pollen les jours doux. Fais une première visite courte et enfumée par temps calme pour vérifier ponte, réserves et place — mars est le mois de la faim — puis prépare la hausse pour environ 8 cadres occupés, avant le colza de début avril.";
  else if ((s.moneyCents ?? 0) < 1500 && (s.loanDebtCents ?? 0) === 0 && s.honeyStockKg < 0.25 && s.candles === 0)
    conseil = "Ton porte-monnaie est presque vide. Si la colonie a besoin de sirop ou d'un traitement, le petit prêt de la coopérative t'attend dans le bloc Porte-monnaie.";
  else if (winter && doy >= 31) conseil = "Début février : la reine pond déjà dans la grappe, sur environ 6 cadres. Surveille les réserves et le premier pollen les jours doux, prépare la hausse pour mars-avril, et laisse la grappe tranquille.";
  else if (winter) conseil = "Les abeilles sont en grappe. Laisse-les tranquilles, surveille juste les réserves.";
  else if (W < 100) conseil = "Petite colonie, grand avenir : la reine pond ; œuf, larve, prénymphe, nymphe, puis les premiers imagos adultes sortent 21 jours après la ponte. Surveille les réserves.";
  else if (season === "automne") conseil = "Prépare l'hiver : vérifie les réserves du corps, traite le varroa, laisse le miel aux abeilles.";
  else conseil = "Tout va bien au rucher. Laisse les abeilles travailler et reviens voir la colonie grandir.";

  return {
    department: departmentView(s.departmentCode),
    departments: [...DEPARTMENTS.map((d) => ({ code: d.code, name: d.name })), { code: OTHER_PLACE_CODE, name: "Autre lieu (hors département)" }],
    beekeeperName: s.beekeeperName ?? "Apiculteur",
    apiaryName: s.apiaryName ?? "Mon rucher",
    apiaryPlaced: s.apiaryPlaced === true,
    apiaryHives: hivesInApiary(s),
    apiaryMaxHives: MAX_HIVES_PER_APIARY,
    competitionPercent: Math.round(apiaryCompetitionFactor(s) * 100),
    apiaryX: s.apiaryX ?? null,
    apiaryY: s.apiaryY ?? null,
    mapParcels: MAP_PARCELS.map((p) => ({
      id: p.id, kind: p.kind, label: p.label, points: p.points, labelX: p.labelX, labelY: p.labelY,
    })),
    mapAnalysis:
      s.apiaryPlaced && s.apiaryX != null && s.apiaryY != null
        ? analyzeApiarySpot(s.apiaryX, s.apiaryY, s.gameDay)
        : null,
    nextBroodChange: (() => {
      // Prochain premier changement de stade, seulement quand il apprend
      // quelque chose : avant les premières larves, les premières
      // operculations ou les premiers imagos. Ensuite, silence.
      const stages: { threshold: number; label: string; present: number }[] = [
        { threshold: 3, label: "Premières larves (éclosion des œufs, après 3 jours pleins)", present: brood.larvae },
        { threshold: 9, label: "Premières operculations (prénymphes sous l'opercule, vers le 9e jour)", present: brood.capped },
        { threshold: 21, label: "Premiers imagos adultes (21 jours après la ponte)", present: s.totalBirths },
      ];
      for (const st of stages) {
        if (st.present >= 0.5) continue;
        const ages = s.cohorts
          .filter((c) => c.count >= 0.5 && s.gameDay - c.laidDay < st.threshold)
          .map((c) => s.gameDay - c.laidDay);
        if (ages.length === 0) return null;
        return { label: st.label, inDays: Math.max(0, st.threshold - Math.max(...ages)) };
      }
      return null;
    })(),
    queenAgeDays: queenAgeDays(s),
    queenBirthYear: queenBirthYear(s),
    queenMarkName: queenMarkForYear(queenBirthYear(s)).name,
    queenMarkAdjective: queenMarkForYear(queenBirthYear(s)).adjective,
    queenMarkHex: queenMarkForYear(queenBirthYear(s)).hex,
    queenMarkDigits: queenMarkForYear(queenBirthYear(s)).digits,
    queenLayingPerDay: laying,
    queenLayingExplanation: queenLayingExplanation(s, laying),
    queenCount: s.queenCount ?? 1,
    queenCellDaysLeft:
      s.queenCellStartedDay != null ? Math.max(0, Math.ceil(16 - (s.gameDay - s.queenCellStartedDay))) : null,
    queenMatingDaysLeft:
      s.queenMatingUntilDay != null ? Math.max(0, Math.ceil(s.queenMatingUntilDay - s.gameDay)) : null,
    gameDay: s.gameDay,
    startGameDay: startGameDayOf(s),
    colonyDay: Math.floor(colonyAgeDays(s)) + 1,
    speed: s.speed,
    speedLeague: speedLeagueLabel(s.speed),
    dateLabel: dateLabel(s.gameDay),
    year: yearOf(s.gameDay),
    season,
    weather,
    floraison: floraisonOf(doy, climateOf(s)),
    hour: hourOfDay(s.gameDay),
    workers: W,
    workerRoles: roles,
    eggs: brood.eggs,
    larvae: brood.larvae,
    firstLarvaeInDays: (() => {
      if (brood.larvae >= 0.5 || brood.eggs < 0.5) return null;
      const oldestEggAge = Math.max(
        0,
        ...s.cohorts.filter((c) => s.gameDay - c.laidDay < 3).map((c) => s.gameDay - c.laidDay),
      );
      return Math.max(0, 3 - oldestEggAge);
    })(),
    capped: brood.capped,
    nectarKg: s.nectarKg,
    syrupKg: Math.round(Math.min(s.syrupKg ?? 0, FEEDER_CAPACITY_KG) * 100) / 100,
    syrupStoredKg: Math.round(((s.syrupStoredKg ?? 0) + Math.max(0, (s.syrupKg ?? 0) - FEEDER_CAPACITY_KG)) * 100) / 100,
    feederOn: (s.syrupKg ?? 0) > 0.05 && s.hausses === 0,
    feeder: (() => {
      const capacityKg = FEEDER_CAPACITY_KG;
      const syrup = Math.min(Math.max(0, s.syrupKg ?? 0), capacityKg);
      const storedSyrup = Math.max(0, (s.syrupStoredKg ?? 0) + Math.max(0, (s.syrupKg ?? 0) - capacityKg));
      const fed = s.lastFeedDay > startGameDayOf(s) - 1;
      const empty = fed && syrup < 0.05 && s.hausses === 0;
      const stores = s.honeyCorpsKg + s.nectarKg;
      const needFeed = s.hausses === 0 && (season === "hiver" ? stores < 4 : stores < 2.5 && syrup < 0.3);
      const alert = needFeed && season !== "hiver" && syrupStockLiters(s) < 0.25
        ? "⚠️ Attention, il faudra nourrir : réserves basses et nourrisseur presque vide, et pas de sirop en stock. Achète du sirop au Magasin (1 L, 5 L ou 10 L), puis mets-le dans le nourrisseur le soir, sans renverser."
        : needFeed && season === "hiver" && candiStockKg(s) < 0.5
          ? "⚠️ Attention, il faudra nourrir : ruche légère en hiver et pas de candi en stock. Achète du candi au Magasin (1 kg, 2,5 kg ou 5 kg), puis pose le pain au-dessus de la grappe."
          : needFeed
            ? season === "hiver"
              ? `⚠️ Attention, il faudra nourrir : ruche légère en hiver. Tu as ${candiStockKg(s).toFixed(1).replace(".", ",")} kg de candi en stock : pose un pain au-dessus de la grappe (geste Nourrir).`
              : `⚠️ Attention, il faudra nourrir : réserves basses et nourrisseur presque vide. Tu as ${syrupStockLiters(s).toFixed(1).replace(".", ",")} L de sirop en stock : verse-le dans le nourrisseur le soir (geste Nourrir), sans renverser.`
            : s.hausses > 0
        ? "Nourrisseur enlevé : la hausse est posée, la place est pour la miellée."
        : !fed
          ? "Nourrisseur pas encore posé : aucun sirop donné pour l'instant."
          : season === "hiver"
            ? `Candi posé le ${dateLabel(s.lastFeedDay)} : surveille le poids de la ruche, pas de sirop liquide en hiver.`
            : empty
              ? stores < 2
                ? `⚠️ Nourrisseur vide (posé le ${dateLabel(s.lastFeedDay)}) et réserves basses : renourris le soir, sans renverser, pour éviter le pillage.`
                : `Nourrisseur vide (posé le ${dateLabel(s.lastFeedDay)}) : les réserves suffisent pour l'instant, surveille le poids avant de renourrir.`
              : storedSyrup >= 0.05 && syrup >= 1.2
                ? `Nourrisseur plein et déjà ${storedSyrup.toFixed(2).replace(".", ",")} kg de sirop stockés dans les cadres : ne renourris pas avant que le niveau baisse bien.`
                : syrup < 0.3
                  ? "Nourrisseur presque vide : prépare la suite selon les réserves et la météo, nourris le soir."
                  : "Niveau correct : laisse les abeilles prendre le sirop et le stocker, sans ouvrir tous les jours.";
      return {
        syrupKg: Math.round(syrup * 100) / 100,
        storedSyrupKg: Math.round(storedSyrup * 100) / 100,
        totalSyrupKg: Math.round((syrup + storedSyrup) * 100) / 100,
        capacityKg,
        percent: Math.min(100, Math.round((syrup / capacityKg) * 100)),
        lastFeedLabel: fed ? dateLabel(s.lastFeedDay) : null,
        daysSinceFeed: fed ? Math.max(0, Math.floor(s.gameDay) - Math.floor(s.lastFeedDay)) : null, // jours de calendrier, cohérent avec les dates affichées
        empty,
        alert,
        needFeed,
        syrupStockLiters: Math.round(syrupStockLiters(s) * 100) / 100,
        candiStockKg: Math.round(candiStockKg(s) * 100) / 100,
      };
    })(),
    pollenKg: s.pollenKg,
    honeyCorpsKg: s.honeyCorpsKg,
    honeyHausseKg: s.honeyHausseKg,
    honeyHausseCappedKg: s.honeyHausseCappedKg,
    hausseCapacityKg: hausseCapacityKg(s),
    framesBuilt: s.framesBuilt,
    hausses: s.hausses,
    hausseFramesBuilt: s.hausseFramesBuilt,
    varroaPercent: varroaPercent(s),
    hornetPressure: effectiveHornetPressure(s),
    trapsActive: trapsActive(s),
    trapsDaysLeft: Math.max(0, Math.ceil(s.trapsUntilDay - s.gameDay)),
    dead: s.dead,
    levelIndex: lvl,
    levelName: LEVELS[lvl]?.name ?? "Petite colonie",
    nextLevelName: next?.name ?? null,
    nextLevelThreshold: next?.threshold ?? null,
    harvestedTotalKg: s.harvestedTotalKg,
    harvestCount: s.harvestCount,
    biggestHarvestKg: s.biggestHarvestKg ?? 0,
    seasonsCrossed: s.seasonsCrossed ?? 0,
    wintersCrossed: s.wintersCrossed ?? 0,
    startedAtMs: s.startedAtMs,
    peakWorkers: s.peakWorkers,
    totalBirths: s.totalBirths,
    ratesPerGameDay: {
      workers: s.dead ? 0 : emergence * 0.93 - deaths,
      eggs: laying - brood.eggs / 3,
      larvae: brood.eggs / 3 - brood.larvae / 6,
      nectarKg: nectarIn - ripen,
      pollenKg: pollenIn - brood.larvae * 0.000012,
      honeyKg: ripen * 0.55 - W * (winter ? 0.000003 : 0.000007) * raceAdultFoodFactor(s, winter),
    },
    actions: actionAvailability(s),
    conseil,
    points: s.points,
    quests: QUESTS.map((q) => ({
      id: q.id, label: q.label, points: q.points,
      done: idSet(s, "questsDone").has(q.id), progress: q.progress(s),
    })),
    discoveries: DISCOVERIES.map((d) => ({
      id: d.id, label: d.label, unlocked: idSet(s, "discoveries").has(d.id),
    })),
    badges: badgesOf(s),
    calendar: calendarOf(s),
    queenRace: s.queenRace,
    raceChoicePending: s.raceChoiceDone !== true,
    queenRaceLabel: QUEEN_RACES[s.queenRace].label,
    queenTraits: QUEEN_RACES[s.queenRace],
    nextQueenRace: s.nextQueenRace,
    drones: Math.round(s.drones),
    droneBroodCapped: droneBroodCappedOf(s),
    swarmPendingDaysLeft:
      s.swarmPendingUntilDay != null ? Math.max(0, Math.ceil(s.swarmPendingUntilDay - s.gameDay)) : null,
    swarmInTree: s.swarmInTree
      ? { workers: s.swarmInTree.workers, queenRaceLabel: QUEEN_RACES[s.swarmInTree.queenRace].label, daysLeft: Math.max(0, Math.round((s.swarmInTree.expiresDay - s.gameDay) * 10) / 10), realHoursLeft: Math.max(0, Math.round(((s.swarmInTree.expiresDay - s.gameDay) / s.speed) * 24 * 10) / 10) }
      : null,
    visitLog: [...(s.visitLog ?? [])].reverse(),
    visitRhythm: visitRhythm(s),
    varroaCounts: [...(s.varroaCounts ?? [])],
    hiveWeight: hiveWeight(s),
    gameMode: gameModeOf(s),
    gameModeLabel: GAME_MODES.find((m) => m.id === gameModeOf(s))?.label ?? "Intermédiaire",
    weightLog: [...(s.weightLog ?? [])],
    essaims: s.essaims,
    miellee: mielleeOf(s),
    honeyStockKg: s.honeyStockKg,
    honeyStockType: s.honeyStockType,
    hausseHoneyType: s.hausseHoneyType,
    waxKg: s.waxKg,
    propolisG: s.propolisG,
    pollenStockG: s.pollenStockG,
    candles: s.candles,
    hydromelLiters: s.hydromelLiters,
    hydromelReadyInDays:
      s.hydromelReadyDay != null ? Math.max(0, Math.ceil(s.hydromelReadyDay - s.gameDay)) : null,
    orders: s.orders.map((o) => ({
      ...o,
      rewardEuros:
        o.rewardEuros ??
        (o.kind === "bougies"
          ? (o.qty * PRICES.bougieVente) / 100
          : (o.qty * (s.honeyStockPriceKg || priceForHoneyType(s.honeyStockType))) / 4),
    })),
    flowerPatches: s.flowerPatches,
    location: s.location,
    traveling: s.gameDay < s.travelUntilDay,
    hornetStress: hornetStress(s),
    hornetCapturedQueens: Math.floor(s.hornetCapturedQueens),
    hornetCapturedWorkers: Math.floor(s.hornetCapturedWorkers),
    hornetNest: (() => {
      const state = hornetNestSeasonState(doy);
      const distanceKm =
        s.apiaryPlaced && s.apiaryX != null && s.apiaryY != null
          ? Math.round(hornetNestDistanceKm(s.apiaryX, s.apiaryY, currentHornetNest(s).x, currentHornetNest(s).y) * 10) / 10
          : null;
      const nest = currentHornetNest(s);
      const risk = hornetNestRisk(s);
      const reported = hornetNestReported(s);
      const treated = hornetNestTreated(s);
      const daysSinceReport = reported && s.hornetNestReportedDay != null ? Math.max(0, Math.floor(s.gameDay - s.hornetNestReportedDay)) : null;
      const reportStep = !nest.present ? 0 : treated ? 4 : s.hornetNestTransferredDay != null ? 3 : reported ? 2 : 1;
      return {
        x: nest.x,
        y: nest.y,
        label: HORNET_NEST.label,
        place: nest.place,
        stateCode: state.code,
        stateLabel: state.label,
        stateDetail: state.detail,
        distanceKm,
        riskLabel: distanceKm == null ? null : hornetNestRiskLabel(distanceKm),
        reported: hornetNestReported(s),
        treated: hornetNestTreated(s),
        treatmentInDays:
          hornetNestReported(s) && !hornetNestTreated(s) && s.hornetNestReportedDay != null
            ? Math.max(1, Math.ceil(s.hornetNestReportedDay + HORNET_NEST_TREATMENT_DELAY_DAYS - s.gameDay))
            : null,
        killedByBees: s.hornetKilledByBees ?? 0,
        present: nest.present,
        sizeLabel: nest.sizeFactor < 0.8 ? "petit nid" : nest.sizeFactor > 1.05 ? "gros nid" : "nid moyen",
        reportStep,
        reportStepLabel: !nest.present
          ? "Aucun nid actif repéré pour le moment"
          : treated
            ? "Étape 4/4 : nid détruit, pression retombée"
            : s.hornetNestTransferredDay != null
              ? "Étape 3/4 : transmis au destructeur professionnel, intervention en préparation"
              : reported
                ? "Étape 2/4 : signalé à la mairie / au référent, transmission en cours"
                : "Étape 1/4 : nid repéré, à signaler à la mairie / au référent",
        daysSinceReport,
        nextStepInDays: treated || !reported || s.hornetNestReportedDay == null
          ? null
          : Math.max(1, Math.ceil((s.hornetNestTransferredDay != null
              ? s.hornetNestReportedDay + HORNET_NEST_TREATMENT_DELAY_DAYS
              : s.hornetNestReportedDay + HORNET_NEST_TRANSFER_DELAY_DAYS) - s.gameDay)),
        queensThisSpring: Math.floor(s.hornetQueensThisSpring ?? 0),
        trapSpringDays: Math.floor(s.hornetTrapSpringDays ?? 0),
        nestRiskPercent: risk.percent,
        nestRiskLabel: risk.label,
      };
    })(),
    entranceReduced: s.entranceReduced,
    moneyEuros: (s.moneyCents ?? 0) / 100,
    totalEarnedEuros: (s.totalEarnedCents ?? 0) / 100,
    totalSpentEuros: (s.totalSpentCents ?? 0) / 100,
    loanDebtEuros: (s.loanDebtCents ?? 0) / 100,
    moneyHistory: (s.moneyHistory ?? []).map((e) => ({
      gameDay: e.gameDay,
      label: e.label,
      amountEuros: e.amountCents / 100,
      balanceEuros: e.balanceCents / 100,
    })),
    beekeeperTitle: titleFor(s.points).title,
    nextTitle: titleFor(s.points).nextTitle,
    pointsToNextTitle: titleFor(s.points).pointsToNext,
    ownedHausses: s.ownedHausses ?? s.hausses,
    materiel: s.materiel ?? {},
    magasinCatalog: MAGASIN,
    equipment: (() => {
      const eq = equipmentOf(s);
      return {
        plaquePosee: eq.plaquePosee,
        plaqueOwned: ((s.materiel ?? {}).plaqueFond ?? 0) > 0,
        fondType: eq.fondType, fondLabel: fondLabel(eq.fondType),
        nourrisseurType: eq.nourrisseurType, nourrisseurLabel: nourrisseurLabel(eq.nourrisseurType),
        conseilPlaque: plaqueAdvice(s),
        grilleReinePosee: eq.grilleReinePosee,
        grilleReineOwned: ((s.materiel ?? {}).grilleReine ?? 0) > 0,
        corpsVitre: eq.corpsVitre, hausseVitree: eq.hausseVitree,
        voletsOuverts: eq.voletsOuverts, conseilVitre: vitreAdvice(s),
      };
    })(),
    hornetAsianCount: Math.round(effectiveHornetPressure(s) * 8),
    europeanHornetRisk: s.workers < 800 && !s.entranceReduced && ((s.materiel ?? {}).museliere ?? 0) <= 0 && ((s.materiel ?? {}).reductionEntree ?? 0) <= 0 ? "élevé : petite colonie, entrée large, le frelon européen peut entrer et la détruire" : s.workers < 800 ? "faible : entrée protégée" : "faible : colonie assez forte, gardiennes en place",
    entranceDoorOwned: s.entranceDoorOwned ?? s.entranceReduced,
    spareRuchettes: s.spareRuchettes ?? 0,
    spareHives: s.spareHives ?? 0,
    honeyStockPriceKg: s.honeyStockPriceKg || priceForHoneyType(s.honeyStockType),
    hydromelReady: s.hydromelReady ?? false,
    currentLesson: currentLesson(s, Date.now()),
    lessons: allLessons(s),
    lessonsReadCount: LESSONS.filter(
      (l) => levelOpen(s, lessonLevelOf(l)) && idSet(s, "lessonsRead").has(l.id),
    ).length,
    lessonsTotal: LESSONS.filter(
      (l) => levelOpen(s, lessonLevelOf(l)),
    ).length,
    encyclopedia: encyclopediaOf(s),
    tutorialEnabled: s.tutorialEnabled !== false,
    lessonCardsEnabled: s.lessonCardsEnabled !== false,
    smokerOwned: s.smokerOwned ?? false,
    visitUntilMs: s.visitUntilMs ?? 0,
    visitOpen: (s.visitUntilMs ?? 0) > Date.now(),
    queenSeenVisit: s.queenSeenVisit ?? false,
    parcours: parcoursOf(s),
    diagnostics: diagnosticsOf(s),
    // Version en ligne : le classement réel (vrais comptes D1) remplace
    // celui-ci, inutile de calculer les joueurs fictifs.
    leaderboard: opts?.skipLeaderboard
      ? {
          leagues: SPEED_LEAGUES.map((l) => ({ speed: l.speed, label: l.label, rows: [] })),
          yourLeagueSpeed: s.speed, yourRank: null, gapAhead: null, gapBehind: null,
        }
      : leaderboardOf(s, Date.now(), isTrial),
    atelier: atelierOf(s),
    hiver: winterProgramOf(s),
  };
}
