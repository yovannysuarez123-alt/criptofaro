-- Migración inicial Cloudflare D1 para historial reciente de CriptoFaro
CREATE TABLE IF NOT EXISTS coin_history (
  coin_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  image TEXT DEFAULT '',
  risk_color TEXT NOT NULL,
  risk_percentage INTEGER NOT NULL,
  price_usd REAL,
  queried_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_coin_history_queried_at
  ON coin_history(queried_at DESC);
