/** Persistencia en Cloudflare D1 para las últimas 8 monedas consultadas. */

import type { HistoryRecord, RiskColor } from "./types";

let schemaEnsured = false;

async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaEnsured) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS coin_history (
          coin_id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          symbol TEXT NOT NULL,
          image TEXT DEFAULT '',
          risk_color TEXT NOT NULL,
          risk_percentage INTEGER NOT NULL,
          price_usd REAL,
          queried_at TEXT NOT NULL
        )`,
      )
      .run();
    await db
      .prepare(
        `CREATE INDEX IF NOT EXISTS idx_coin_history_queried_at
         ON coin_history(queried_at DESC)`,
      )
      .run();
    schemaEnsured = true;
  } catch {
    // Si D1 no está disponible temporalmente, degradamos con elegancia
  }
}

export async function recordCoinQuery(
  db: D1Database | undefined,
  entry: {
    coin_id: string;
    name: string;
    symbol: string;
    image?: string;
    risk_color: RiskColor;
    risk_percentage: number;
    price_usd: number | null;
  },
): Promise<void> {
  if (!db) return;
  try {
    await ensureSchema(db);
    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO coin_history (
           coin_id, name, symbol, image, risk_color, risk_percentage, price_usd, queried_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(coin_id) DO UPDATE SET
           name = excluded.name,
           symbol = excluded.symbol,
           image = excluded.image,
           risk_color = excluded.risk_color,
           risk_percentage = excluded.risk_percentage,
           price_usd = excluded.price_usd,
           queried_at = excluded.queried_at`,
      )
      .bind(
        entry.coin_id,
        entry.name,
        entry.symbol.toUpperCase(),
        entry.image || "",
        entry.risk_color,
        Math.round(entry.risk_percentage),
        entry.price_usd,
        nowIso,
      )
      .run();

    // Conservar solo los 8 más recientes
    await db
      .prepare(
        `DELETE FROM coin_history
         WHERE coin_id NOT IN (
           SELECT coin_id FROM coin_history
           ORDER BY queried_at DESC
           LIMIT 8
         )`,
      )
      .run();
  } catch {
    // Nunca interrumpir el análisis si falla el registro de historial
  }
}

export async function getRecentHistory(
  db: D1Database | undefined,
  limit = 8,
): Promise<HistoryRecord[]> {
  if (!db) return [];
  try {
    await ensureSchema(db);
    const safeLimit = Math.max(1, Math.min(limit, 20));
    const { results } = await db
      .prepare(
        `SELECT coin_id, name, symbol, image, risk_color, risk_percentage, price_usd, queried_at
         FROM coin_history
         ORDER BY queried_at DESC
         LIMIT ?`,
      )
      .bind(safeLimit)
      .all<HistoryRecord>();
    return Array.isArray(results) ? results : [];
  } catch {
    return [];
  }
}
