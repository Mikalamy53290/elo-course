// Ma ruche virtuelle — actions du jeu sur Cloudflare D1.
// Même moteur que la version de test (sim.ts), mais chaque compte a ses
// propres colonies dans la base D1 : une ligne par colonie, état complet
// en JSON, journal séparé. Aucun joueur fictif dans le classement :
// seuls les vrais comptes y figurent, une ligue par vitesse.

import {
  advanceDays,
  analyzeApiarySpot,
  broodCounts,
  doAction,
  evaluateProgress,
  gameModeOf,
  hivesInApiary,
  newGame,
  normalizeEquipment,
  placeApiary,
  priceForHoneyType,
  snapshot,
  speedLeagueLabel,
  SPEED_LEAGUES,
  titleFor,
  type ActionType,
  type GameMode,
  type GameState,
  type JournalEvent,
  type Leaderboard,
} from "./sim";
import { departmentByCode, departmentView, isValidDepartmentCode } from "./departements";

// --- Types minimaux D1 (pas de dépendance à installer) ---
export interface D1Prepared {
  bind(...values: unknown[]): D1Prepared;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface D1DatabaseLike {
  prepare(sql: string): D1Prepared;
  batch(statements: D1Prepared[]): Promise<unknown>;
}

export interface Account {
  id: number;
  email: string;
  displayName: string;
  departmentCode: string | null;
  isAdmin?: boolean;
}

export type ColonyId = 1 | 2 | 3 | 4 | 5;
// 1 = vitesse 1 (ligue x1), 4 = vitesse 2 (ligue x2), 5 = vitesse 3
// (ligue x3), 2 = essai vitesse 3 hors classement, 3 = enfant hors
// classement. Vitesse bloquée à la création, jamais modifiable.
export const colonySpeed = (c: ColonyId): number =>
  c === 4 ? 14 : c === 2 || c === 5 ? 30 : 7;
export const isTrialColony = (c: ColonyId): boolean => c === 2 || c === 3;
export const colonyLabel = (c: ColonyId): string =>
  c === 3 ? "Mode enfant — test séparé, hors classement"
  : c === 2 ? "Colonie d'essai — Vitesse 3 rapide, hors classement"
  : c === 5 ? "Ma colonie — Vitesse 3 rapide, ligue x3"
  : c === 4 ? "Ma colonie — Vitesse 2 moyenne, ligue x2"
  : "Ma colonie — Vitesse 1 tranquille, ligue x1";

const ACTION_TYPES = new Set<string>([
  "nourrir", "hausse", "retirerHausse", "traiter", "pieges", "recolter",
  "diviser", "laisserEssaimer", "cueillirEssaim", "choisirRace",
  "signalerNidFrelons", "planterFleurs", "transhumer", "recolterPollen",
  "fabriquerBougies", "lancerHydromel", "livrerCommande", "reduireEntree",
  "vendreMiel", "vendreBougies", "vendrePollen", "vendrePropolis",
  "vendreHydromel", "emprunter", "rembourserPret", "acheterRuchette",
  "acheterRuche", "acheterEnfumoir", "acheterMateriel", "basculerPlaqueFond",
  "basculerGrilleReine", "basculerVolets", "compterVarroaSucre",
  "compterVarroaLange", "ouvrirVisite", "refermerVisite", "cocherReineVue",
  "lireLecon", "repondreQuiz", "repondreDiagnostic", "poserPointEau",
  "ombragerRuche", "testerHygiene", "lirePlancheEnvol", "missionHiver",
]);

// --- Schéma : créé si absent (la table sessions s'ajoute toute seule,
// rien à recoller dans la console D1). ---
let schemaReady: Promise<void> | null = null;
export function ensureSchema(db: D1DatabaseLike): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      const statements = [
        `CREATE TABLE IF NOT EXISTS accounts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          display_name TEXT NOT NULL DEFAULT '',
          department_code TEXT,
          created_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS colonies (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          account_id INTEGER NOT NULL REFERENCES accounts(id),
          slot INTEGER NOT NULL,
          speed INTEGER NOT NULL DEFAULT 1,
          ranked INTEGER NOT NULL DEFAULT 0,
          state_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          UNIQUE(account_id, slot)
        )`,
        `CREATE TABLE IF NOT EXISTS journal (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          colony_id INTEGER NOT NULL REFERENCES colonies(id),
          game_day REAL NOT NULL,
          kind TEXT NOT NULL,
          message TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS presence (
          account_id INTEGER PRIMARY KEY REFERENCES accounts(id),
          last_seen_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          account_id INTEGER NOT NULL REFERENCES accounts(id),
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        )`,
        `CREATE INDEX IF NOT EXISTS idx_colonies_account ON colonies(account_id)`,
        `CREATE INDEX IF NOT EXISTS idx_journal_colony ON journal(colony_id, id)`,
        `CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account_id)`,
      ];
      await db.batch(statements.map((sql) => db.prepare(sql)));
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

// --- Chargement / sauvegarde d'une colonie ---

interface ColonyRow { id: number; state_json: string }
interface Loaded { state: GameState; rowId: number }

function applyDefaults(parsed: GameState): GameState {
  // Champs ajoutés après coup : valeurs par défaut si absents, pour que
  // les parties déjà sauvegardées continuent après une mise à jour.
  if (parsed.apiaryName == null) {
    const legacy = (parsed.beekeeperName ?? "").split(" — ");
    if (legacy.length >= 2) {
      parsed.beekeeperName = legacy[0] ?? "Apiculteur";
      parsed.apiaryName = legacy.slice(1).join(" — ");
    } else {
      parsed.beekeeperName ??= "Apiculteur";
      parsed.apiaryName = "Mon rucher";
    }
  }
  parsed.departmentCode ??= null;
  parsed.apiaryPlaced ??= false;
  parsed.apiaryX ??= null;
  parsed.apiaryY ??= null;
  parsed.queenBirthDay ??= 0;
  parsed.queenCount ??= 1;
  parsed.queenCellStartedDay ??= null;
  parsed.queenMatingUntilDay ??= null;
  parsed.biggestHarvestKg ??= 0;
  parsed.seasonsCrossed ??= 0;
  parsed.wintersCrossed ??= 0;
  parsed.storedFramesKg ??= 0;
  parsed.storedFramesCappedKg ??= 0;
  parsed.flags ??= {};
  parsed.cohorts ??= [];
  parsed.points ??= 0;
  parsed.questsDone ??= [];
  parsed.discoveries ??= [];
  parsed.queenRace ??= "noire";
  parsed.raceChoiceDone ??= false;
  parsed.nextQueenRace ??= null;
  parsed.drones ??= 0;
  parsed.swarmPendingUntilDay ??= null;
  parsed.queenless ??= false;
  parsed.essaims ??= [];
  parsed.swarmInTree ??= null;
  parsed.visitLog ??= [];
  parsed.varroaCounts ??= [];
  parsed.lastVarroaCountDay ??= -100;
  parsed.weightLog ??= [];
  parsed.gameMode ??= "intermediaire";
  parsed.divisionsDone ??= 0;
  parsed.honeyStockKg ??= 0;
  parsed.honeyStockType ??= "";
  parsed.hausseHoneyType ??= "";
  parsed.waxKg ??= 0;
  parsed.propolisG ??= 0;
  parsed.pollenStockG ??= 0;
  parsed.candles ??= 0;
  parsed.hydromelLiters ??= 0;
  parsed.hydromelReadyDay ??= null;
  parsed.orders ??= [];
  parsed.nextOrderId ??= 1;
  parsed.lastOrderDay ??= -100;
  parsed.ordersDelivered ??= 0;
  parsed.flowerPatches ??= 0;
  parsed.lastPlantDay ??= -100;
  parsed.location ??= "rucher";
  parsed.travelUntilDay ??= -1;
  parsed.lastPollenTrapDay ??= -100;
  parsed.treatWaitUntilDay ??= -1;
  parsed.hornetCapturedQueens ??= 0;
  parsed.hornetCapturedWorkers ??= 0;
  parsed.hornetNestReportedDay ??= null;
  parsed.hornetNestTreatedDay ??= null;
  parsed.hornetNestTransferredDay ??= null;
  parsed.hornetNestX ??= 170; parsed.hornetNestY ??= 105;
  parsed.hornetNestPlace ??= "grand arbre en lisière du bois de châtaigniers";
  parsed.hornetNestId ??= 1; parsed.hornetNestPresent ??= true;
  parsed.hornetNestSizeFactor ??= 1; parsed.hornetNestSpawnDay ??= 0;
  parsed.hornetNextNestCheckDay ??= null;
  parsed.hornetQueensThisSpring ??= parsed.hornetCapturedQueens ?? 0;
  parsed.hornetTrapSpringDays ??= 0; parsed.hornetSpringCycle ??= 0;
  parsed.hornetKilledByBees ??= 0;
  parsed.entranceReduced ??= false;
  if (parsed.moneyCents == null) {
    parsed.moneyCents = 58300;
    parsed.totalEarnedCents = 0;
    parsed.totalSpentCents = 0;
    parsed.moneyHistory = [{
      gameDay: parsed.gameDay,
      label: "Budget d'apiculteur de départ (1 000 € moins le kit)",
      amountCents: 58300,
      balanceCents: 58300,
    }];
  }
  parsed.totalEarnedCents ??= 0;
  parsed.totalSpentCents ??= 0;
  parsed.moneyHistory ??= [];
  parsed.loanDebtCents ??= 0;
  parsed.ownedHausses ??= parsed.hausses;
  parsed.materiel ??= { tenue: 1, leveCadre: 1, granules: 5, carnet: 1 };
  parsed.entranceDoorOwned ??= parsed.entranceReduced;
  parsed.spareRuchettes ??= 0;
  parsed.spareHives ??= 0;
  parsed.honeyStockPriceKg ??= priceForHoneyType(parsed.honeyStockType ?? "");
  parsed.hydromelReady ??= parsed.hydromelLiters > 0 && parsed.hydromelReadyDay == null;
  parsed.lessonsRead ??= [];
  parsed.encyclopediaTestUnlockAll ??= false;
  parsed.missionsDone ??= [];
  parsed.quizDone ??= [];
  parsed.diagDone ??= [];
  parsed.lastLessonReadMs ??= 0;
  if (parsed.syrupKg == null) {
    parsed.syrupKg =
      parsed.hausses === 0 && parsed.gameDay - (parsed.lastFeedDay ?? -100) < 21
        ? Math.min(parsed.nectarKg, 3)
        : 0;
  }
  parsed.tutorialEnabled ??= true;
  parsed.lessonCardsEnabled ??= true;
  parsed.smokerOwned ??= false;
  parsed.visitUntilMs ??= 0;
  normalizeEquipment(parsed);
  return parsed;
}

async function insertJournal(
  db: D1DatabaseLike, colonyRowId: number,
  events: { gameDay: number; kind: string; message: string }[],
): Promise<void> {
  const toInsert = events.slice(-60);
  if (toInsert.length === 0) return;
  const now = Date.now();
  await db.batch(toInsert.map((e) =>
    db.prepare(
      "INSERT INTO journal (colony_id, game_day, kind, message, created_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(colonyRowId, e.gameDay, e.kind, e.message, now),
  ));
}

const canTestUnlock = (account: Account, colony: ColonyId): boolean =>
  account.isAdmin === true && isTrialColony(colony);

async function loadGame(
  db: D1DatabaseLike, account: Account, colony: ColonyId,
): Promise<Loaded> {
  const row = await db.prepare(
    "SELECT id, state_json FROM colonies WHERE account_id = ? AND slot = ?",
  ).bind(account.id, colony).first<ColonyRow>();
  if (row) {
    const state = applyDefaults(JSON.parse(row.state_json) as GameState);
    // Le mode test de l'encyclopédie n'existe que pour l'admin, hors
    // classement : on le coupe partout ailleurs, même s'il était activé.
    if (!canTestUnlock(account, colony)) state.encyclopediaTestUnlockAll = false;
    return { state, rowId: row.id };
  }

  const fresh = newGame(Date.now());
  fresh.speed = colonySpeed(colony);
  if (account.displayName) fresh.beekeeperName = account.displayName;
  if (account.departmentCode) fresh.departmentCode = account.departmentCode;

  if (colony !== 1) {
    const mainRow = await db.prepare(
      "SELECT id, state_json FROM colonies WHERE account_id = ? AND slot = 1",
    ).bind(account.id).first<ColonyRow>();
    if (mainRow) {
      const mainState = JSON.parse(mainRow.state_json) as GameState;
      fresh.beekeeperName = mainState.beekeeperName;
      fresh.departmentCode = mainState.departmentCode ?? fresh.departmentCode ?? null;
      if (colony !== 3) {
        fresh.apiaryName = mainState.apiaryName ?? fresh.apiaryName;
        fresh.tutorialEnabled = mainState.tutorialEnabled ?? true;
        fresh.lessonCardsEnabled = mainState.lessonCardsEnabled ?? true;
        fresh.gameMode = mainState.gameMode ?? fresh.gameMode;
      }
    }
  }
  if (colony === 3) {
    fresh.gameMode = "debutant";
    fresh.queenRace = "buckfast";
    fresh.raceChoiceDone = true;
    fresh.apiaryName = "Rucher des enfants";
    fresh.tutorialEnabled = true;
    fresh.lessonCardsEnabled = true;
  }

  const inserted = await db.prepare(
    `INSERT INTO colonies (account_id, slot, speed, ranked, state_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
  ).bind(
    account.id, colony, colonySpeed(colony), isTrialColony(colony) ? 0 : 1,
    JSON.stringify(fresh), Date.now(),
  ).first<{ id: number }>();
  const rowId = inserted?.id ?? 0;

  const debut =
    colony === 3
      ? [{ gameDay: fresh.gameDay, kind: "debut", message: "Bienvenue dans le mode enfant ! On commence le 1er mars : les abeilles sortent déjà chercher le pollen. Ta ruche est séparée de la grande colonie : gros boutons, mots simples, tutoriel en 20 étapes, et les erreurs sont douces. Ta colonie principale ne change pas." }]
      : colony === 2
      ? [{ gameDay: fresh.gameDay, kind: "debut", message: "Colonie d'essai installée, bandeau orange : essaim hiverné du 1er mars, reine déjà en ponte, environ 10 000 ouvrières sur 6 cadres, vitesse 3 rapide (1 jour chez toi = 1 mois dans la ruche). ESSAI — hors classement : ses points, ses euros et son parcours sont séparés de ta vraie colonie." }]
      : colony === 4 || colony === 5
      ? [{ gameDay: fresh.gameDay, kind: "debut", message: colony === 5
          ? "Colonie vitesse 3 installée, sur le même compte, sans autre inscription : essaim hiverné du 1er mars, reine déjà en ponte, environ 10 000 ouvrières sur 6 cadres, vitesse 3 rapide (1 jour chez toi = 1 mois dans la ruche), bloquée pour toujours. Elle joue dans la ligue x3, séparée des ligues x1 et x2 : points, euros et parcours séparés. L'essai orange reste hors classement pour tester."
          : "Colonie vitesse 2 installée, sur le même compte, sans autre inscription : essaim hiverné du 1er mars, reine déjà en ponte, environ 10 000 ouvrières sur 6 cadres, vitesse 2 moyenne (1 jour chez toi = 2 semaines dans la ruche), bloquée pour toujours. Elle joue dans la ligue x2, séparée de ta colonie x1 : points, euros et parcours séparés." }]
      : [
          { gameDay: fresh.gameDay, kind: "debut", message: "Bienvenue au rucher ! Le 1er mars, ton essaim hiverné compte environ 10 000 ouvrières sur 6 cadres, avec des réserves et une reine déjà en ponte : les abeilles sortent déjà chercher le pollen les jours doux. Première visite courte par temps calme, réserves à surveiller (mars est le mois de la faim), objectif : hausse vers 8 cadres occupés, avant le colza de début avril si la colonie suit, au plus tard en été. Dès la première année, le surplus operculé de la hausse peut se récolter au printemps comme en été ; jamais le miel du corps." },
          { gameDay: fresh.gameDay, kind: "debut", message: "Le temps avance tout seul, même quand tu fermes la page : 1 jour chez toi = 1 semaine dans la ruche. La reine pond déjà ; œuf, larve, prénymphe, nymphe, puis l'imago adulte sort 21 jours après la ponte. Les premières naissances arrivent donc dès mars, et les butineuses rapportent déjà du pollen les jours doux." },
        ];
  await insertJournal(db, rowId, debut);
  return { state: fresh, rowId };
}

async function saveGame(
  db: D1DatabaseLike, rowId: number, s: GameState, events: JournalEvent[],
): Promise<void> {
  s.lastTickMs = Date.now();
  await db.prepare(
    "UPDATE colonies SET state_json = ?, updated_at = ? WHERE id = ?",
  ).bind(JSON.stringify(s), Date.now(), rowId).run();
  await insertJournal(db, rowId, events);
}

function catchUp(s: GameState): JournalEvent[] {
  const now = Date.now();
  const elapsedSec = Math.max(0, (now - s.lastTickMs) / 1000);
  const dtGameDays = (elapsedSec * s.speed) / 86400;
  if (dtGameDays < 0.0001) return [];
  return advanceDays(s, dtGameDays);
}

function cleanBroodWording(message: string): string {
  return message
    .replaceAll("Almanach de l'apiculteur", "Encyclopédie de l'apiculteur")
    .replaceAll("dans l'almanach", "dans l'encyclopédie")
    .replaceAll("de l'almanach", "de l'encyclopédie")
    .replaceAll("l'almanach", "l'encyclopédie")
    .replaceAll("Almanach", "Encyclopédie")
    .replaceAll("carnet du débutant", "encyclopédie")
    .replaceAll("Carnet du débutant", "Encyclopédie")
    .replace(/les bébés/gi, "le couvain")
    .replace(/des bébés/gi, "du couvain")
    .replace(/aux bébés/gi, "aux larves")
    .replace(/un bébé/gi, "une larve")
    .replace(/bébés/gi, "larves")
    .replace(/bébé/gi, "larve");
}

async function propagateDepartment(
  db: D1DatabaseLike, accountId: number, code: string,
): Promise<void> {
  const { results } = await db.prepare(
    "SELECT id, state_json FROM colonies WHERE account_id = ?",
  ).bind(accountId).all<ColonyRow>();
  const updates: D1Prepared[] = [];
  for (const row of results) {
    const state = JSON.parse(row.state_json) as GameState;
    if (state.departmentCode === code) continue;
    state.departmentCode = code;
    updates.push(db.prepare(
      "UPDATE colonies SET state_json = ?, updated_at = ? WHERE id = ?",
    ).bind(JSON.stringify(state), Date.now(), row.id));
  }
  updates.push(db.prepare(
    "UPDATE accounts SET department_code = ? WHERE id = ?",
  ).bind(code, accountId));
  await db.batch(updates);
}

// --- Classement réel : vrais comptes seulement, une ligue par vitesse ---

interface LeaderRow {
  account_id: number;
  slot: number;
  beekeeperName: string | null;
  apiaryName: string | null;
  points: number | null;
  harvestedTotalKg: number | null;
  peakWorkers: number | null;
  workers: number | null;
  seasonsCrossed: number | null;
  wintersCrossed: number | null;
  gameMode: string | null;
  spareHives: number | null;
  essaims: string | null;
}

async function realLeaderboard(
  db: D1DatabaseLike, accountId: number,
  current: GameState, colony: ColonyId,
): Promise<Leaderboard> {
  const { results } = await db.prepare(
    `SELECT account_id, slot,
       json_extract(state_json, '$.beekeeperName') AS beekeeperName,
       json_extract(state_json, '$.apiaryName') AS apiaryName,
       json_extract(state_json, '$.points') AS points,
       json_extract(state_json, '$.harvestedTotalKg') AS harvestedTotalKg,
       json_extract(state_json, '$.peakWorkers') AS peakWorkers,
       json_extract(state_json, '$.workers') AS workers,
       json_extract(state_json, '$.seasonsCrossed') AS seasonsCrossed,
       json_extract(state_json, '$.wintersCrossed') AS wintersCrossed,
       json_extract(state_json, '$.gameMode') AS gameMode,
       json_extract(state_json, '$.spareHives') AS spareHives,
       json_extract(state_json, '$.essaims') AS essaims
     FROM colonies WHERE slot IN (1, 4, 5)`,
  ).all<LeaderRow>();

  const slotSpeed = (slot: number) => (slot === 4 ? 14 : slot === 5 ? 30 : 7);
  const leagues = SPEED_LEAGUES.map((league) => {
    const rows = results
      .filter((r) => slotSpeed(r.slot) === league.speed)
      .map((r) => {
        let essaimHives = 0;
        try {
          const essaims = JSON.parse(r.essaims ?? "[]") as { housing?: string }[];
          essaimHives = essaims.filter((e) => e.housing === "ruche").length;
        } catch { /* essaims illisibles : 0 */ }
        const points = Math.round(r.points ?? 0);
        const isYou = r.account_id === accountId && !isTrialColony(colony)
          ? slotSpeed(r.slot) === current.speed
          : r.account_id === accountId && r.slot === 1;
        return {
          rank: 0,
          name: r.beekeeperName || "Apiculteur",
          apiaryName: r.apiaryName || "Mon rucher",
          points,
          title: titleFor(points).title,
          honeyKg: Math.round((r.harvestedTotalKg ?? 0) * 10) / 10,
          peakWorkers: Math.round(r.peakWorkers ?? r.workers ?? 0),
          beesPerHiveNow: Math.round(r.workers ?? 0),
          totalBeesNow: Math.round(r.workers ?? 0),
          totalBeesPeak: Math.round(r.peakWorkers ?? r.workers ?? 0),
          seasonsCrossed: r.seasonsCrossed ?? 0,
          wintersCrossed: r.wintersCrossed ?? 0,
          hives: 1 + (r.spareHives ?? 0) + essaimHives,
          isYou,
          fictional: false,
          mode: (r.gameMode === "debutant" || r.gameMode === "confirme"
            ? r.gameMode : "intermediaire") as GameMode,
        };
      })
      .sort((a, b) => b.points - a.points || b.honeyKg - a.honeyKg)
      .slice(0, 100);
    rows.forEach((r, i) => { r.rank = i + 1; });
    return { speed: league.speed, label: league.label, rows };
  });

  // Depuis l'essai / l'enfant (hors classement), le rang affiché reste
  // celui de la colonie principale x1.
  const yourSpeed = isTrialColony(colony) ? 7 : current.speed;
  const yourLeague = leagues.find((l) => l.speed === yourSpeed);
  const you = yourLeague?.rows.find((r) => r.isYou);
  const ahead = you && yourLeague ? yourLeague.rows[you.rank - 2] : undefined;
  const behind = you && yourLeague ? yourLeague.rows[you.rank] : undefined;
  return {
    leagues,
    yourLeagueSpeed: yourSpeed,
    yourRank: you?.rank ?? null,
    gapAhead: you && ahead ? { name: ahead.name, points: ahead.points - you.points + 1 } : null,
    gapBehind: you && behind ? { name: behind.name, points: you.points - behind.points } : null,
  };
}

// --- Réponse d'état (même forme que la version de test) ---

interface Absence {
  realMinutes: number; gameDays: number; births: number; eggsDelta: number;
  workersDelta: number; storesDeltaKg: number; pollenDeltaKg: number;
  hausseDeltaKg: number; moneyDeltaEuros: number; moneyEuros: number;
  pointsDelta: number; dangers: string[]; nextVisit: string;
  conseil: string; events: string[];
}

async function buildResponse(
  db: D1DatabaseLike, account: Account, colony: ColonyId, loaded: Loaded,
  message: string | null, actionOk: boolean | null,
  absence: Absence | null = null,
  precomputedSnap?: ReturnType<typeof snapshot>,
) {
  const s = loaded.state;
  const { results } = await db.prepare(
    `SELECT id, game_day AS gameDay, kind, message FROM journal
     WHERE colony_id = ? ORDER BY id DESC LIMIT 30`,
  ).bind(loaded.rowId).all<{ id: number; gameDay: number; kind: string; message: string }>();

  const snap = precomputedSnap ?? snapshot(s, isTrialColony(colony), { skipLeaderboard: true });
  const leaderboard = await realLeaderboard(db, account.id, s, colony);

  const prefsState = colony === 1 ? s : (await loadGame(db, account, 1)).state;
  const uiPrefs = prefsState.uiPrefs
    ? {
        colony: prefsState.uiPrefs.colony,
        page: prefsState.uiPrefs.page ?? null,
        anchorId: prefsState.uiPrefs.anchorId ?? null,
        scrollTop: prefsState.uiPrefs.scrollTop ?? null,
      }
    : null;

  return {
    uiPrefs,
    snapshot: {
      ...snap,
      leaderboard,
      colonyId: colony,
      canTestUnlock: canTestUnlock(account, colony),
      isTrial: isTrialColony(colony),
      colonyLabel: colonyLabel(colony),
    },
    journal: results
      .map((r) => ({
        id: r.id,
        gameDay: r.gameDay,
        kind: r.kind,
        message: cleanBroodWording(colony === 2
          ? r.message
              .replace(/points d'apiculteur/g, "points d'essai (hors classement)")
              .replace(/\+(\d+) points\)/g, "+$1 points d'essai)")
          : r.message)
          .replace(/, poto(?=[ !?.])/g, "")
          .replace(/\bpoto\b/g, "apiculteur"),
      }))
      .reverse(),
    message: message == null ? null : cleanBroodWording(message),
    actionOk,
    absence: absence == null
      ? null
      : { ...absence, events: absence.events.map(cleanBroodWording) },
  };
}

// --- Validation des arguments ---

function colonyOf(args: Record<string, unknown>): ColonyId {
  const c = args.colony;
  return c === 2 || c === 3 || c === 4 || c === 5 ? c : 1;
}
function strOf(v: unknown, max: number): string | undefined {
  return typeof v === "string" && v.length <= max ? v : undefined;
}
function numOf(v: unknown, min: number, max: number): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : undefined;
}

// --- Actions ---

export async function runAction(
  db: D1DatabaseLike, account: Account,
  action: string, args: Record<string, unknown>,
): Promise<unknown> {
  const colony = colonyOf(args);

  switch (action) {
    case "getState": {
      const loaded = await loadGame(db, account, colony);
      const s = loaded.state;
      const before = {
        lastTickMs: s.lastTickMs, gameDay: s.gameDay, workers: s.workers,
        eggs: broodCounts(s).eggs, stores: s.honeyCorpsKg + s.nectarKg,
        pollen: s.pollenKg, hausse: s.honeyHausseKg,
        moneyCents: s.moneyCents ?? 0, points: s.points ?? 0,
        totalBirths: s.totalBirths,
      };
      const events = catchUp(s);
      await saveGame(db, loaded.rowId, s, events);
      const realMinutes = (Date.now() - before.lastTickMs) / 60000;
      const snapAfter = snapshot(s, isTrialColony(colony), { skipLeaderboard: true });
      const dangers: string[] = [];
      if (s.dead) dangers.push("La colonie s'est éteinte pendant ton absence.");
      if (snapAfter.swarmInTree) dangers.push(`Essaim posé dans l'arbre : plus que ${snapAfter.swarmInTree.daysLeft} jour(s) de jeu pour le cueillir.`);
      else if (snapAfter.swarmPendingDaysLeft != null) dangers.push("Cellules royales en vue : essaimage en préparation, divise ou laisse partir en connaissance de cause.");
      if (s.queenless) dangers.push("Colonie sans reine : pas de ponte, il faut décider vite.");
      if (snapAfter.varroaPercent > 3) dangers.push(`Varroa élevé : environ ${snapAfter.varroaPercent.toFixed(1)} pour 100 abeilles. Traiter sans hausses de récolte.`);
      else if (snapAfter.varroaPercent > 2) dangers.push(`Varroa à surveiller : environ ${snapAfter.varroaPercent.toFixed(1)} pour 100 abeilles.`);
      if (snapAfter.hornetPressure > 0.35 && !snapAfter.trapsActive) dangers.push("Frelons asiatiques devant la planche d'envol et aucun piège actif : piège, porte anti-frelon, signalement du nid si besoin.");
      else if (snapAfter.hornetPressure > 0.35) dangers.push("Pression frelon forte devant l'entrée : les gardiennes défendent, les sorties baissent.");
      const storesNow = s.honeyCorpsKg + s.nectarKg;
      if (!s.dead && storesNow < 0.4 && s.hausses === 0) dangers.push("Réserves presque vides : nourrir avant que la colonie ne s'affaiblisse.");
      else if (!s.dead && (snapAfter.season === "automne" || snapAfter.season === "hiver") && storesNow < 8) dangers.push(`Réserves légères pour la saison froide : ${storesNow.toFixed(1)} kg, vise 12 à 15 kg minimum avant l'hiver.`);
      const vr = snapAfter.visitRhythm;
      const realWait = vr.nextAdvisedInDays == null ? null : vr.nextAdvisedInDays / Math.max(1, s.speed);
      const nextVisit = s.dead
        ? "Repars avec une nouvelle colonie quand tu veux."
        : vr.status === "hiver"
          ? "Pas d'ouverture en hiver : soupèse la ruche, écoute la grappe, candi seulement si elle est légère. Prochaine vraie visite au printemps, par temps doux."
          : vr.status === "conseillee"
            ? "Visite conseillée dès le prochain temps doux et calme : enfumoir, tenue, question claire en tête, puis deux ou trois cadres du centre."
            : vr.status === "premiere"
              ? "Première visite à préparer en douceur : enfumoir allumé, tenue fermée, temps doux, observation de la planche d'envol d'abord."
              : realWait != null && realWait > 0.05
                ? `Laisse la colonie tranquille encore environ ${realWait >= 1 ? `${Math.round(realWait * 10) / 10} jour(s) chez toi` : `${Math.max(1, Math.round(realWait * 24))} h chez toi`} (${vr.nextAdvisedInDays} jour(s) de jeu) avant la prochaine ouverture conseillée. En attendant : planche d'envol et soupesée.`
                : "Tu peux visiter par temps doux et calme si tu as une question précise : ponte, place, cellules royales ou réserves.";
      const absence: Absence | null = realMinutes >= 30
        ? {
            realMinutes: Math.round(realMinutes),
            gameDays: Math.round((s.gameDay - before.gameDay) * 10) / 10,
            births: Math.round(s.totalBirths - before.totalBirths),
            eggsDelta: Math.round(snapAfter.eggs - before.eggs),
            workersDelta: Math.round(s.workers - before.workers),
            storesDeltaKg: Math.round((storesNow - before.stores) * 10) / 10,
            pollenDeltaKg: Math.round((s.pollenKg - before.pollen) * 100) / 100,
            hausseDeltaKg: Math.round((s.honeyHausseKg - before.hausse) * 10) / 10,
            moneyDeltaEuros: ((s.moneyCents ?? 0) - before.moneyCents) / 100,
            moneyEuros: (s.moneyCents ?? 0) / 100,
            pointsDelta: Math.round((s.points ?? 0) - before.points),
            dangers, nextVisit, conseil: snapAfter.conseil,
            events: events.slice(-6).map((e) => e.message),
          }
        : null;
      return buildResponse(db, account, colony, loaded, null, null, absence, snapAfter);
    }

    case "doAction": {
      const type = strOf(args.type, 40);
      if (!type || !ACTION_TYPES.has(type)) {
        throw new Error("Geste inconnu : recharge la page du jeu, puis réessaie.");
      }
      const loaded = await loadGame(db, account, colony);
      const s = loaded.state;
      const events = catchUp(s);
      const result = doAction(s, type as ActionType, {
        race: args.race === "noire" || args.race === "buckfast" ? args.race : undefined,
        destination: args.destination === "rucher" || args.destination === "colza"
          || args.destination === "acacia" || args.destination === "chataignier"
          ? args.destination : undefined,
        orderId: numOf(args.orderId, 1, 1000000),
        lessonId: strOf(args.lessonId, 60),
        quizId: strOf(args.quizId, 60),
        choice: numOf(args.choice, 0, 5),
        item: strOf(args.item, 40),
      });
      if (result.ok) {
        events.push({ gameDay: s.gameDay, kind: "action", message: result.message });
        evaluateProgress(s, events);
      }
      await saveGame(db, loaded.rowId, s, events);
      return buildResponse(
        db, account, colony, loaded,
        result.ok
          ? `${colony === 2 ? "Colonie d'essai" : "Ma colonie"} : ${result.message}`
          : result.message,
        result.ok,
      );
    }

    case "setName": {
      const name = strOf(args.name, 60)?.trim();
      if (!name) throw new Error("Écris ton nom ou ton pseudo, puis enregistre.");
      const loaded = await loadGame(db, account, colony);
      const s = loaded.state;
      const events = catchUp(s);
      s.beekeeperName = name;
      const apiaryName = strOf(args.apiaryName, 60)?.trim();
      if (apiaryName) s.apiaryName = apiaryName;
      const deptCode = strOf(args.departmentCode, 10)?.trim();
      const deptOk = deptCode != null && isValidDepartmentCode(deptCode);
      if (deptOk) s.departmentCode = deptCode;
      await saveGame(db, loaded.rowId, s, events);
      await db.prepare("UPDATE accounts SET display_name = ? WHERE id = ?")
        .bind(name, account.id).run();
      if (deptOk && deptCode) await propagateDepartment(db, account.id, deptCode);
      const dept = departmentView(s.departmentCode);
      return buildResponse(db, account, colony, loaded,
        `Enregistré : ${s.beekeeperName}, rucher « ${s.apiaryName} »${dept ? `, département ${dept.name} (${dept.code}) : floraisons et climat adaptés, ${dept.climateLabel}` : ""}.`,
        true);
    }

    case "setDepartment": {
      const code = strOf(args.departmentCode, 10)?.trim() ?? "";
      const loaded = await loadGame(db, account, colony);
      const s = loaded.state;
      const events = catchUp(s);
      if (!isValidDepartmentCode(code)) {
        await saveGame(db, loaded.rowId, s, events);
        return buildResponse(db, account, colony, loaded,
          "Ce département n'est pas dans la liste : choisis-le dans le menu déroulant, avec son numéro et son nom.", false);
      }
      s.departmentCode = code;
      await saveGame(db, loaded.rowId, s, events);
      await propagateDepartment(db, account.id, code);
      const dept = departmentView(code);
      const name = departmentByCode(code)?.name ?? "ton lieu";
      return buildResponse(db, account, colony, loaded, dept
        ? `📍 Département enregistré : ${name} (${dept.code}), ${dept.climateLabel}. Les floraisons sont ${dept.shiftText} : elles se succèdent ${dept.succession}. Calendrier, météo et apports du jeu sont adaptés à chez toi, pour toutes tes colonies, sans recommencer ta partie.`
        : "Département enregistré.", true);
    }

    case "setGuideSettings": {
      const loaded = await loadGame(db, account, colony);
      const s = loaded.state;
      const events = catchUp(s);
      s.tutorialEnabled = args.tutorialEnabled === true;
      s.lessonCardsEnabled = args.lessonCardsEnabled === true;
      await saveGame(db, loaded.rowId, s, events);
      return buildResponse(db, account, colony, loaded,
        s.tutorialEnabled
          ? s.lessonCardsEnabled
            ? "Guide du débutant activé, avec les fiches pendant la partie."
            : "Tutoriel activé, sans fiches pendant la partie : l'encyclopédie reste consultable dans Apprendre."
          : "Tutoriel coupé : aucune carte ne surgira. Les fiches débloquées restent consultables dans l'encyclopédie, les autres arrivent au fil de l'année de la ruche.",
        true);
    }

    case "setEncyclopediaTestUnlock": {
      if (!canTestUnlock(account, colony)) {
        throw new Error("Le mode test est réservé à l'administrateur, sur une colonie hors classement.");
      }
      const loaded = await loadGame(db, account, colony);
      const s = loaded.state;
      const events = catchUp(s);
      s.encyclopediaTestUnlockAll = args.enabled === true;
      await saveGame(db, loaded.rowId, s, events);
      return buildResponse(db, account, colony, loaded,
        s.encyclopediaTestUnlockAll
          ? "🧪 Test : encyclopédie entièrement débloquée (188 leçons, 380 questions, cas visuels, tous niveaux) pour tout vérifier. Rien n'est enregistré : coupe le test et ce qui n'a pas été lu ou réussi se reverrouillera comme pour un joueur."
          : "🔒 Test coupé : retour au déblocage progressif au fil de l'année de la ruche. Tes leçons déjà lues, questions et cas déjà réussis restent ouverts.",
        true);
    }

    case "setGameMode": {
      const mode = args.mode;
      if (mode !== "debutant" && mode !== "intermediaire" && mode !== "confirme") {
        throw new Error("Mode inconnu : recharge la page, puis réessaie.");
      }
      const loaded = await loadGame(db, account, colony);
      const s = loaded.state;
      const events = catchUp(s);
      s.gameMode = mode;
      if (mode === "debutant") { s.tutorialEnabled = true; s.lessonCardsEnabled = true; }
      if (mode === "confirme") { s.tutorialEnabled = false; s.lessonCardsEnabled = false; }
      const label = mode === "debutant" ? "Débutant · enfants" : mode === "confirme" ? "Confirmé · expert" : "Intermédiaire";
      events.push({ gameDay: s.gameDay, kind: "action", message: `Mode choisi pour cette colonie : ${label}, sans recommencer la partie.` });
      await saveGame(db, loaded.rowId, s, events);
      return buildResponse(db, account, colony, loaded,
        `Mode ${label} activé pour cette colonie, partie et progression de l'encyclopédie conservées : le niveau ${mode === "debutant" ? "Enfant · base" : mode === "confirme" ? "Expert" : "Intermédiaire"} est ouvert, sans rien effacer.`,
        true);
    }

    case "previewApiarySpot": {
      const x = numOf(args.x, 0, 600);
      const y = numOf(args.y, 0, 450);
      if (x == null || y == null) throw new Error("Emplacement hors de la carte.");
      const loaded = await loadGame(db, account, colony);
      const s = loaded.state;
      return analyzeApiarySpot(x, y, s.gameDay, {
        x: s.hornetNestX ?? 170, y: s.hornetNestY ?? 105,
        present: s.hornetNestPresent !== false,
      });
    }

    case "placeApiarySpot": {
      const x = numOf(args.x, 0, 600);
      const y = numOf(args.y, 0, 450);
      const name = strOf(args.name, 60)?.trim();
      if (x == null || y == null || !name) {
        throw new Error("Choisis un emplacement sur la carte et un nom de rucher.");
      }
      const loaded = await loadGame(db, account, colony);
      const s = loaded.state;
      const events = catchUp(s);
      const result = placeApiary(s, x, y, name);
      if (result.ok) {
        events.push({ gameDay: s.gameDay, kind: "action", message: result.message });
        evaluateProgress(s, events);
      }
      await saveGame(db, loaded.rowId, s, events);
      return buildResponse(db, account, colony, loaded,
        result.ok
          ? `${colony === 2 ? "Colonie d'essai" : "Ma colonie"} : ${result.message}`
          : result.message,
        result.ok);
    }

    case "setUiPrefs": {
      const main = await loadGame(db, account, 1);
      const s = main.state;
      s.uiPrefs = {
        colony,
        page: strOf(args.page, 40),
        anchorId: typeof args.anchorId === "string" ? args.anchorId.slice(0, 120) : null,
        scrollTop: numOf(args.scrollTop, 0, 1000000),
      };
      // Écriture directe sans toucher lastTickMs : le temps de jeu
      // écoulé ne doit pas être perdu pour une préférence d'affichage.
      await db.prepare(
        "UPDATE colonies SET state_json = ?, updated_at = ? WHERE id = ?",
      ).bind(JSON.stringify(s), Date.now(), main.rowId).run();
      return { ok: true };
    }

    case "heartbeatPresence": {
      const now = Date.now();
      await db.prepare(
        `INSERT INTO presence (account_id, last_seen_at) VALUES (?, ?)
         ON CONFLICT(account_id) DO UPDATE SET last_seen_at = excluded.last_seen_at`,
      ).bind(account.id, now).run();
      const online = await db.prepare(
        "SELECT COUNT(*) AS n FROM presence WHERE last_seen_at > ?",
      ).bind(now - 120_000).first<{ n: number }>();
      const registered = await db.prepare(
        "SELECT COUNT(*) AS n FROM accounts",
      ).first<{ n: number }>();
      return {
        online: online?.n ?? 1,
        registered: registered?.n ?? 1,
        mode: "public",
        heartbeatSeconds: 60,
        expiresAfterSeconds: 120,
      };
    }

    case "resetGame": {
      const loaded = await loadGame(db, account, colony);
      const old = loaded.state;
      const fresh = newGame(Date.now());
      fresh.speed = colonySpeed(colony);
      fresh.queenRace = args.queenRace === "noire" || args.queenRace === "buckfast"
        ? args.queenRace : old.queenRace ?? "noire";
      fresh.raceChoiceDone = true;
      fresh.gameMode = colony === 3 ? "debutant"
        : args.gameMode === "debutant" || args.gameMode === "intermediaire" || args.gameMode === "confirme"
          ? args.gameMode : old.gameMode ?? "intermediaire";
      fresh.beekeeperName = strOf(args.beekeeperName, 60)?.trim() || old.beekeeperName;
      fresh.apiaryName = strOf(args.apiaryName, 60)?.trim() || old.apiaryName || "Mon rucher";
      const deptCode = strOf(args.departmentCode, 10)?.trim();
      fresh.departmentCode = deptCode != null && isValidDepartmentCode(deptCode)
        ? deptCode : old.departmentCode ?? null;
      fresh.tutorialEnabled = typeof args.tutorialEnabled === "boolean"
        ? args.tutorialEnabled : old.tutorialEnabled ?? true;
      fresh.lessonCardsEnabled = typeof args.lessonCardsEnabled === "boolean"
        ? args.lessonCardsEnabled : old.lessonCardsEnabled ?? true;
      if (colony === 1) fresh.uiPrefs = old.uiPrefs;
      fresh.lastTickMs = Date.now();
      await db.batch([
        db.prepare("DELETE FROM journal WHERE colony_id = ?").bind(loaded.rowId),
        db.prepare(
          "UPDATE colonies SET state_json = ?, speed = ?, ranked = ?, updated_at = ? WHERE id = ?",
        ).bind(JSON.stringify(fresh), colonySpeed(colony),
          isTrialColony(colony) ? 0 : 1, Date.now(), loaded.rowId),
      ]);
      await insertJournal(db, loaded.rowId, [{
        gameDay: fresh.gameDay,
        kind: "debut",
        message: colony === 2
          ? `Colonie d'essai recommencée, bandeau orange : essaim hiverné du 1er mars, reine ${fresh.queenRace === "buckfast" ? "Buckfast" : "abeille noire"} déjà en ponte, environ 10 000 ouvrières sur 6 cadres, 1 000 € de budget d'essai, vitesse 3 rapide. ESSAI — hors classement ; ta vraie colonie n'a pas été touchée.`
          : `Nouvelle colonie installée au rucher : essaim hiverné du 1er mars, reine ${fresh.queenRace === "buckfast" ? "Buckfast" : "abeille noire"} déjà en ponte, environ 10 000 ouvrières sur 6 cadres, et 1 000 € de budget d'apiculteur dans ton porte-monnaie. Hausse vers 8 cadres occupés, avant le colza si la colonie suit, au plus tard en été ; surplus operculé de la hausse récoltable dès la première année, au printemps comme en été, jamais le miel du corps. ${speedLeagueLabel(fresh.speed)} : c'est ta ligue pour le classement. Race choisie au départ et verrouillée pour cette reine. À toi de jouer !`,
      }]);
      return buildResponse(db, account, colony, { state: fresh, rowId: loaded.rowId },
        colony === 2
          ? `Colonie d'essai recommencée : essaim hiverné du 1er mars, reine ${fresh.queenRace === "buckfast" ? "Buckfast" : "abeille noire"} déjà en ponte, environ 10 000 ouvrières sur 6 cadres. Ta vraie colonie est intacte.`
          : `Nouvelle colonie installée : essaim hiverné du 1er mars, reine ${fresh.queenRace === "buckfast" ? "Buckfast" : "abeille noire"} déjà en ponte, environ 10 000 ouvrières sur 6 cadres.`,
        true);
    }

    default:
      throw new Error("Action inconnue : recharge la page du jeu, puis réessaie.");
  }
}

// --- Statistiques pour la page /admin ---

export async function adminStats(db: D1DatabaseLike) {
  const now = Date.now();
  const counts = await db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM accounts) AS registered,
       (SELECT COUNT(*) FROM presence WHERE last_seen_at > ?) AS online,
       (SELECT COUNT(*) FROM colonies) AS colonies,
       (SELECT COUNT(*) FROM journal) AS journalEntries`,
  ).bind(now - 120_000).first<{
    registered: number; online: number; colonies: number; journalEntries: number;
  }>();
  const { results: accounts } = await db.prepare(
    `SELECT a.id, a.email, a.display_name AS displayName,
            a.department_code AS departmentCode, a.created_at AS createdAt,
            (SELECT COUNT(*) FROM colonies c WHERE c.account_id = a.id) AS colonies,
            (SELECT MAX(last_seen_at) FROM presence p WHERE p.account_id = a.id) AS lastSeenAt
     FROM accounts a ORDER BY a.id DESC LIMIT 200`,
  ).all<{
    id: number; email: string; displayName: string;
    departmentCode: string | null; createdAt: number;
    colonies: number; lastSeenAt: number | null;
  }>();
  const { results: top } = await db.prepare(
    `SELECT slot,
       json_extract(state_json, '$.beekeeperName') AS name,
       json_extract(state_json, '$.apiaryName') AS apiaryName,
       json_extract(state_json, '$.points') AS points,
       json_extract(state_json, '$.workers') AS workers
     FROM colonies WHERE slot IN (1, 4, 5)
     ORDER BY slot ASC, points DESC LIMIT 60`,
  ).all<{
    slot: number; name: string | null; apiaryName: string | null;
    points: number | null; workers: number | null;
  }>();
  return { counts, accounts, top };
}

export { gameModeOf, hivesInApiary };
