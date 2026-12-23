-- Ma ruche virtuelle — base Cloudflare D1
-- Comptes des joueurs (inscription), colonies (état complet en JSON),
-- journal des événements, présence pour le compteur « en ligne »,
-- sessions de connexion (jetons hachés, jamais en clair).
-- Le Worker crée ces tables tout seul si elles manquent : ce fichier
-- sert de référence, pas besoin de le recoller dans la console.

CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  department_code TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS colonies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  slot INTEGER NOT NULL,               -- 1 principale, 2 essai, 3 enfant, 4/5 classées x2/x3
  speed INTEGER NOT NULL DEFAULT 1,    -- vitesse bloquée à la création
  ranked INTEGER NOT NULL DEFAULT 0,   -- 1 = ligue classée de sa vitesse
  state_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(account_id, slot)
);

CREATE TABLE IF NOT EXISTS journal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  colony_id INTEGER NOT NULL REFERENCES colonies(id),
  game_day REAL NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS presence (
  account_id INTEGER PRIMARY KEY REFERENCES accounts(id),
  last_seen_at INTEGER NOT NULL        -- « en ligne » = vu il y a moins de 2 minutes
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_colonies_account ON colonies(account_id);
CREATE INDEX IF NOT EXISTS idx_journal_colony ON journal(colony_id, id);
CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account_id);
