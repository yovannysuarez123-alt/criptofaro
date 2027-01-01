/**
 * Servidor Edge principal de CriptoFaro en Cloudflare Workers (Hono + Static Assets + KV + D1 + Cron).
 *
 * Mantiene 100% compatibilidad de rutas y contratos JSON con el frontend web/PWA de CriptoFaro.
 */

import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

import { getRecentHistory, recordCoinQuery } from "./database";
import {
  COIN_QUICK_QUESTIONS,
  GENERAL_QUICK_QUESTIONS,
  ONBOARDING_QUESTIONS,
  answerQuestion,
  buildUserProfile,
} from "./guide_assistant";
import {
  CoinNotFoundError,
  MarketClientError,
  RateLimitError,
  getMarketSnapshot,
  getMultipleCoinsDetails,
  refreshMarketSnapshot,
  searchCoins,
} from "./market_client";
import {
  getArticleDetail,
  getCryptoEventsNotifications,
  getFilteredNews,
  refreshNewsBatch,
} from "./news_engine";
import {
  EDUCATIONAL_DISCLAIMER,
  METRIC_TOOLTIPS,
  compareCoinAnalyses,
  evaluateRisk,
} from "./risk_engine";
import type { CoinAnalysisPayload, CoinDetails, Env } from "./types";

const TRENDING_WARNING =
  "Estar en tendencia significa que mucha gente está buscando o moviendo esta moneda " +
  "en este momento. Eso suele traer mayor movimiento brusco y más riesgo, NUNCA garantía de ganancia.";

export const app = new Hono<{ Bindings: Env }>();

function buildAnalysisPayload(coinDetails: CoinDetails, cached: boolean): CoinAnalysisPayload {
  const risk = evaluateRisk({
    market_cap_rank: coinDetails.market_cap_rank,
    price_change_percentage_24h: coinDetails.price_change_percentage_24h,
    price_change_percentage_30d: coinDetails.price_change_percentage_30d,
    total_volume_usd: coinDetails.total_volume_usd,
    market_cap_usd: coinDetails.market_cap_usd,
    ath_change_percentage: coinDetails.ath_change_percentage,
    coin_name: coinDetails.name || "Esta moneda",
  });

  return {
    coin: {
      id: coinDetails.id,
      name: coinDetails.name,
      symbol: coinDetails.symbol,
      image: coinDetails.image || "",
      categories: coinDetails.categories || [],
      last_updated: coinDetails.last_updated,
    },
    metrics: {
      price_usd: coinDetails.price_usd,
      market_cap_rank: coinDetails.market_cap_rank,
      market_cap_usd: coinDetails.market_cap_usd,
      total_volume_usd: coinDetails.total_volume_usd,
      price_change_percentage_24h: coinDetails.price_change_percentage_24h,
      price_change_percentage_7d: coinDetails.price_change_percentage_7d,
      price_change_percentage_30d: coinDetails.price_change_percentage_30d,
      ath_usd: coinDetails.ath_usd,
      ath_change_percentage: coinDetails.ath_change_percentage,
      liquidity_ratio: risk.liquidity_ratio,
      sparkline_7d: coinDetails.sparkline_7d || [],
      high_7d_usd: coinDetails.high_7d_usd,
      low_7d_usd: coinDetails.low_7d_usd,
    },
    risk,
    tooltips: METRIC_TOOLTIPS,
    disclaimer: EDUCATIONAL_DISCLAIMER,
    source: coinDetails.source || "CoinGecko",
    cached,
  };
}

function parseBoolParam(value: string | undefined): boolean {
  if (!value) return false;
  const v = value.trim().toLowerCase();
  return v === "true" || v === "1" || v === "yes" || v === "si";
}

function parseIntParam(value: string | undefined, fallback: number, min: number, max: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

// ---------------------------------------------------------------------------
// Manejador global de errores en español
// ---------------------------------------------------------------------------
app.onError((err, c) => {
  if (err instanceof CoinNotFoundError) {
    return c.json({ detail: err.message, error_type: err.errorType }, 404);
  }
  if (err instanceof RateLimitError) {
    return c.json({ detail: err.message, error_type: err.errorType }, 429);
  }
  if (err instanceof MarketClientError) {
    return c.json(
      { detail: err.message, error_type: err.errorType },
      err.statusCode as ContentfulStatusCode,
    );
  }
  return c.json(
    {
      detail: "Ocurrió un inconveniente temporal al procesar tu solicitud. Inténtalo nuevamente.",
      error_type: "internal_error",
    },
    500,
  );
});

// ---------------------------------------------------------------------------
// Salud del servicio
// ---------------------------------------------------------------------------
app.get("/health", (c) =>
  c.json({
    status: "ok",
    service: "CriptoFaro",
    runtime: "cloudflare-workers",
  }),
);

// ---------------------------------------------------------------------------
// Endpoints API (contratos 100% compatibles con public/static/app.js)
// ---------------------------------------------------------------------------
app.get("/api/buscar", async (c) => {
  const rawQ = c.req.query("q") || "";
  const cleanQ = rawQ.trim();
  if (!cleanQ || cleanQ.length > 80) {
    return c.json(
      {
        detail: "Escribe el nombre o la abreviatura de una moneda (por ejemplo: BTC, ETH o solana).",
      },
      400,
    );
  }

  const { results, cached } = await searchCoins(c.env, cleanQ, 8);
  return c.json({
    query: cleanQ,
    results,
    count: results.length,
    cached,
  });
});

app.get("/api/analizar/:coin_id", async (c) => {
  const coinId = c.req.param("coin_id");
  const [{ details, cached }] = await getMultipleCoinsDetails(c.env, [coinId]);
  const payload = buildAnalysisPayload(details, cached);

  await recordCoinQuery(c.env?.DB, {
    coin_id: details.id,
    name: details.name,
    symbol: details.symbol,
    image: details.image,
    risk_color: payload.risk.color,
    risk_percentage: payload.risk.risk_percentage,
    price_usd: details.price_usd,
  });

  return c.json(payload);
});

app.get("/api/comparar", async (c) => {
  const idA = (c.req.query("coin_a") || "").trim().toLowerCase();
  const idB = (c.req.query("coin_b") || "").trim().toLowerCase();

  if (!idA || !idB || idA.length > 80 || idB.length > 80) {
    return c.json({ detail: "Selecciona dos monedas válidas para comparar." }, 400);
  }
  if (idA === idB) {
    return c.json(
      { detail: "Elige dos monedas distintas para comparar sus riesgos lado a lado." },
      400,
    );
  }

  const [resA, resB] = await getMultipleCoinsDetails(c.env, [idA, idB]);
  const analysisA = buildAnalysisPayload(resA.details, resA.cached);
  const analysisB = buildAnalysisPayload(resB.details, resB.cached);

  await Promise.all([
    recordCoinQuery(c.env?.DB, {
      coin_id: resA.details.id,
      name: resA.details.name,
      symbol: resA.details.symbol,
      image: resA.details.image,
      risk_color: analysisA.risk.color,
      risk_percentage: analysisA.risk.risk_percentage,
      price_usd: resA.details.price_usd,
    }),
    recordCoinQuery(c.env?.DB, {
      coin_id: resB.details.id,
      name: resB.details.name,
      symbol: resB.details.symbol,
      image: resB.details.image,
      risk_color: analysisB.risk.color,
      risk_percentage: analysisB.risk.risk_percentage,
      price_usd: resB.details.price_usd,
    }),
  ]);

  const summary = compareCoinAnalyses(analysisA, analysisB);
  return c.json({
    coin_a: analysisA,
    coin_b: analysisB,
    comparison: summary,
    disclaimer: EDUCATIONAL_DISCLAIMER,
  });
});

app.get("/api/tendencias", async (c) => {
  const { snapshot, cached } = await getMarketSnapshot(c.env);
  const enriched = (snapshot.trending || []).map((item) => {
    const earlyRisk = evaluateRisk({
      market_cap_rank: item.market_cap_rank,
      price_change_percentage_24h: item.price_change_percentage_24h,
      price_change_percentage_30d: null,
      total_volume_usd: item.total_volume_usd,
      market_cap_usd: item.market_cap_usd,
      ath_change_percentage: null,
      coin_name: item.name || "Esta moneda",
    });

    return {
      id: item.id,
      name: item.name,
      symbol: item.symbol,
      image: item.image || "",
      market_cap_rank: item.market_cap_rank,
      price_usd: item.price_usd,
      price_change_percentage_24h: item.price_change_percentage_24h,
      alert_color: earlyRisk.color,
      alert_label: earlyRisk.label,
      risk_percentage: earlyRisk.risk_percentage,
      short_note: earlyRisk.reasons[0] || "",
    };
  });

  return c.json({
    coins: enriched,
    count: enriched.length,
    aviso_tendencias: TRENDING_WARNING,
    disclaimer: EDUCATIONAL_DISCLAIMER,
    cached,
  });
});

app.get("/api/historial", async (c) => {
  const items = await getRecentHistory(c.env?.DB, 8);
  return c.json({
    items,
    count: items.length,
  });
});

app.get("/api/mercado", async (c) => {
  const limite = parseIntParam(c.req.query("limite"), 50, 10, 100);
  const { snapshot, cached } = await getMarketSnapshot(c.env);

  const items = (snapshot.top50 || []).slice(0, limite).map((coin) => {
    const risk = evaluateRisk({
      market_cap_rank: coin.market_cap_rank,
      price_change_percentage_24h: coin.price_change_percentage_24h,
      price_change_percentage_30d: coin.price_change_percentage_30d,
      total_volume_usd: coin.total_volume_usd,
      market_cap_usd: coin.market_cap_usd,
      ath_change_percentage: coin.ath_change_percentage,
      coin_name: coin.name || "Activo",
    });

    return {
      id: coin.id,
      name: coin.name,
      symbol: coin.symbol,
      image: coin.image || "",
      market_cap_rank: coin.market_cap_rank,
      price_usd: coin.price_usd,
      market_cap_usd: coin.market_cap_usd,
      total_volume_usd: coin.total_volume_usd,
      price_change_percentage_24h: coin.price_change_percentage_24h,
      price_change_percentage_7d: coin.price_change_percentage_7d,
      price_change_percentage_30d: coin.price_change_percentage_30d,
      ath_change_percentage: coin.ath_change_percentage,
      sparkline_7d: coin.sparkline_7d || [],
      risk_color: risk.color,
      risk_label: risk.label,
      risk_score: risk.score,
      risk_percentage: risk.risk_percentage,
    };
  });

  return c.json({
    coins: items,
    count: items.length,
    cached,
    disclaimer: EDUCATIONAL_DISCLAIMER,
  });
});

app.get("/api/sentimiento", async (c) => {
  const { snapshot, cached } = await getMarketSnapshot(c.env);
  return c.json({
    fear_and_greed: snapshot.fear_and_greed,
    global_market: snapshot.global_market,
    cached,
    disclaimer: EDUCATIONAL_DISCLAIMER,
  });
});

app.get("/api/noticias", async (c) => {
  const categoria = c.req.query("categoria") || "todas";
  const moneda = c.req.query("moneda") || null;
  const limite = parseIntParam(c.req.query("limite"), 60, 1, 100);
  const refresh = parseBoolParam(c.req.query("refresh"));

  const data = await getFilteredNews(c.env, {
    categoria,
    moneda: moneda && moneda.length <= 60 ? moneda : moneda?.slice(0, 60) || null,
    limite,
    forceRefresh: refresh,
  });
  return c.json(data);
});

app.get("/api/noticias/:news_id", async (c) => {
  const newsId = c.req.param("news_id");
  const detail = await getArticleDetail(c.env, newsId);
  if (!detail) {
    return c.json(
      {
        detail: "No encontramos esa noticia en el feed reciente. Actualiza las noticias e inténtalo de nuevo.",
      },
      404,
    );
  }
  return c.json(detail);
});

app.get("/api/eventos", async (c) => {
  const limite = parseIntParam(c.req.query("limite"), 15, 1, 25);
  const refresh = parseBoolParam(c.req.query("refresh"));
  const data = await getCryptoEventsNotifications(c.env, limite, refresh);
  return c.json(data);
});

app.post("/api/asistente/perfil", async (c) => {
  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ detail: "Cuerpo JSON inválido." }, 422);
  }

  const experiencia = typeof body.experiencia === "string" ? body.experiencia : "";
  const reaccionCaidas = typeof body.reaccion_caidas === "string" ? body.reaccion_caidas : "";
  const objetivo = typeof body.objetivo === "string" ? body.objetivo : "";

  if (!experiencia.trim() || !reaccionCaidas.trim() || !objetivo.trim()) {
    return c.json(
      { detail: "Completa las 3 respuestas (experiencia, reaccion_caidas y objetivo) para generar tu perfil." },
      422,
    );
  }

  try {
    const profile = buildUserProfile(experiencia, reaccionCaidas, objetivo);
    return c.json(profile);
  } catch (err) {
    return c.json({ detail: err instanceof Error ? err.message : "Opciones inválidas." }, 422);
  }
});

app.post("/api/asistente/consulta", async (c) => {
  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ detail: "Cuerpo JSON inválido." }, 422);
  }

  const tema = typeof body.tema === "string" ? body.tema.trim() : "";
  if (!tema || tema.length > 400) {
    return c.json({ detail: "Escribe una consulta válida de entre 1 y 400 caracteres." }, 422);
  }

  let coinContext =
    body.coin_data && typeof body.coin_data === "object"
      ? (body.coin_data as Record<string, unknown>)
      : null;

  const coinId = typeof body.coin_id === "string" ? body.coin_id.trim() : "";
  if (!coinContext && coinId) {
    try {
      const [{ details, cached }] = await getMultipleCoinsDetails(c.env, [coinId]);
      coinContext = buildAnalysisPayload(details, cached) as unknown as Record<string, unknown>;
    } catch {
      coinContext = null;
    }
  }

  const response = answerQuestion(tema, coinContext);
  return c.json({
    ...response,
    coin_quick_questions: COIN_QUICK_QUESTIONS,
    general_quick_questions: GENERAL_QUICK_QUESTIONS,
    onboarding_questions: ONBOARDING_QUESTIONS,
  });
});

// ---------------------------------------------------------------------------
// Fallback a Static Assets de Cloudflare (public/)
// ---------------------------------------------------------------------------
app.all("*", async (c) => {
  if (c.env?.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.json({ detail: "Recurso no encontrado." }, 404);
});

// ---------------------------------------------------------------------------
// Cloudflare Workers Handler (HTTP + Cron Triggers escalonados)
// ---------------------------------------------------------------------------
export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (controller.cron === "5-59/10 * * * *") {
      // Lote B: 9 feeds especializados y agregadores macro/política (1 escritura KV)
      ctx.waitUntil(refreshNewsBatch(env, "b", true));
    } else {
      // Lote principal ("*/10 * * * *"): Mercado Top 50 + Sentimiento + Tendencias + Lote A independientes (2 escrituras KV)
      ctx.waitUntil(Promise.all([refreshMarketSnapshot(env), refreshNewsBatch(env, "a", true)]));
    }
  },
} satisfies ExportedHandler<Env>;
