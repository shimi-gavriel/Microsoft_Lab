-- D1 schema. Run once:  npx wrangler d1 execute wsa-lab --remote --file schema.sql
CREATE TABLE IF NOT EXISTS users (
  email     TEXT PRIMARY KEY,
  name      TEXT NOT NULL DEFAULT '',
  role      TEXT NOT NULL DEFAULT 'learner',   -- learner | admin
  disabled  INTEGER NOT NULL DEFAULT 0,
  created   TEXT,
  last_seen TEXT
);
CREATE TABLE IF NOT EXISTS progress (
  email   TEXT PRIMARY KEY,
  rev     INTEGER NOT NULL,
  epoch   TEXT NOT NULL,          -- changes when the admin resets progress
  updated TEXT,
  keys    TEXT,                   -- the site's saved state, gzip + base64
  summary TEXT                    -- the numbers the admin dashboard shows (JSON)
);
CREATE TABLE IF NOT EXISTS audit (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  t      TEXT NOT NULL,
  ev     TEXT NOT NULL,
  user   TEXT,
  target TEXT,
  ip     TEXT,
  detail TEXT
);
CREATE TABLE IF NOT EXISTS meta (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
