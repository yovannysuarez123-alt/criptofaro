/**
 * Cliente edge de datos reales de mercado para Cloudflare Workers.
 *
 * - Caché multinivel: memoria de isolate -> Cache API (gratis e ilimitado) -> KV snapshot (Cron).
 * - Fuentes reales sin API keys: CoinGecko v3 + respaldo vivo CoinPaprika v1 + Alternative.me Fear & Greed.
 */

import type {
  CoinDetails,
  Env,
  FearAndGreedData,
  FearAndGreedHistoryPoint,
  GlobalMarketStats,
  MarketSnapshot,
  SearchCoinItem,
  TrendingCoinRaw,
} from "./types";

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";
const COINPAPRIKA_TICKERS_URL = "https://api.coinpaprika.com/v1/tickers";
const COINPAPRIKA_GLOBAL_URL = "https://api.coinpaprika.com/v1/global";
const FEAR_GREED_URL = "https://api.alternative.me/fng/?limit=8&format=json";

const MARKET_SNAPSHOT_KEY = "snapshot:market:v1";
const SNAPSHOT_MAX_AGE_MS = 10 * 60 * 1000; // 10 min

const DEFAULT_HEADERS: Record<string, string> = {
  Accept: "application/json",
  "User-Agent": "CriptoFaro/2.0 (Cloudflare Workers)",
};

const CG_TO_PAPRIKA_ID: Record<string, string> = {
  bitcoin: "btc-bitcoin",
  ethereum: "eth-ethereum",
  tether: "usdt-tether",
  binancecoin: "bnb-binance-coin",
  solana: "sol-solana",
  ripple: "xrp-xrp",
  "usd-coin": "usdc-usd-coin",
  cardano: "ada-cardano",
  dogecoin: "doge-dogecoin",
  tron: "trx-tron",
  chainlink: "link-chainlink",
  "avalanche-2": "avax-avalanche",
  "shiba-inu": "shib-shiba-inu",
  pepe: "pepe-pepe",
  polkadot: "dot-polkadot",
  litecoin: "ltc-litecoin",
  stellar: "xlm-stellar",
  sui: "sui-sui",
  uniswap: "uni-uniswap",
  "the-open-network": "ton-toncoin",
  toncoin: "ton-toncoin",
  "bitcoin-cash": "bch-bitcoin-cash",
  "hedera-hashgraph": "hbar-hedera-hashgraph",
  aave: "aave-new",
  near: "near-near-protocol",
  aptos: "apt-aptos",
  arbitrum: "arb-arbitrum",
  optimism: "op-optimism",
  zcash: "zec-zcash",
};

const REVERSE_PAPRIKA_ID: Record<string, string> = Object.fromEntries(
  Object.entries(CG_TO_PAPRIKA_ID).map(([cg, pap]) => [pap, cg]),
);

export class MarketClientError extends Error {
  statusCode: number;
  errorType: string;

  constructor(message: string, statusCode = 503, errorType = "network_error") {
    super(message);
    this.statusCode = statusCode;
    this.errorType = errorType;
  }
}

export class CoinNotFoundError extends MarketClientError {
  constructor(message: string) {
    super(message, 404, "not_found");
  }
}

export class RateLimitError extends MarketClientError {
  constructor(message: string) {
    super(message, 429, "rate_limit");
  }
}

// Caché ligera en memoria del isolate (L0) para 0 lecturas repetidas
let memorySnapshot: MarketSnapshot | null = null;
let memoryPaprika: { expiresAt: number; data: Record<string, unknown>[] } | null = null;

export function parseUsdNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw === "string") {
    const cleaned = raw.replace(/,/g, "").replace(/[^0-9.\-]/g, "");
    if (!cleaned || cleaned === "-" || cleaned === ".") return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function slugify(text: string): string {
  return (text || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function downsampleSeries(values: number[], maxPoints = 56): number[] {
  const n = values.length;
  if (n <= maxPoints) return values;
  const step = (n - 1) / (maxPoints - 1);
  const indices = new Set<number>([0, n - 1]);
  let minIdx = 0;
  let maxIdx = 0;
  for (let i = 1; i < n; i++) {
    if (values[i] < values[minIdx]) minIdx = i;
    if (values[i] > values[maxIdx]) maxIdx = i;
  }
  indices.add(minIdx);
  indices.add(maxIdx);
  for (let k = 0; k < maxPoints; k++) {
    indices.add(Math.round(k * step));
  }
  return Array.from(indices)
    .sort((a, b) => a - b)
    .map((i) => values[i]);
}

export function classifyFearAndGreed(value: number): {
  label: string;
  zone: string;
  tone: string;
  interpretacion: string;
} {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  if (v <= 24) {
    return {
      label: "Miedo Extremo",
      zone: "EXTREME_FEAR",
      tone: "ROJO",
      interpretacion:
        "El sentimiento agregado refleja aversión pronunciada al riesgo y pesimismo generalizado. " +
        "En estas fases suelen intensificarse las liquidaciones rápidas y la sensibilidad a titulares macro; " +
        "conviene contrastar liquidez diaria y soportes semanales antes de sacar conclusiones.",
    };
  }
  if (v <= 44) {
    return {
      label: "Miedo",
      zone: "FEAR",
      tone: "NARANJA",
      interpretacion:
        "Predomina la cautela en el mercado y una reducción en el apetito por activos de alta volatilidad. " +
        "Suele acompañar periodos de incertidumbre regulatoria, tasas restrictivas o correcciones recientes.",
    };
  }
  if (v <= 55) {
    return {
      label: "Neutral",
      zone: "NEUTRAL",
      tone: "AMARILLO",
      interpretacion:
        "El sentimiento del mercado se mantiene en zona de equilibrio, sin señales de pánico ni euforia. " +
        "Los movimientos tienden a ser más selectivos y ligados a catalizadores propios de cada activo.",
    };
  }
  if (v <= 74) {
    return {
      label: "Codicia",
      zone: "GREED",
      tone: "VERDE",
      interpretacion:
        "Aumenta el optimismo y el flujo hacia activos de riesgo. Aunque el impulso suele acompañar " +
        "fases expansivas, también crece la exposición a tomas rápidas de liquidez ante cualquier sorpresa.",
    };
  }
  return {
    label: "Codicia Extrema",
    zone: "EXTREME_GREED",
    tone: "VERDE_INTENSO",
    interpretacion:
      "El entusiasmo del mercado alcanza niveles extremos, habitualmente acompañado de alto apalancamiento " +
      "y rotación acelerada hacia activos emergentes. Históricamente eleva el riesgo de correcciones abruptas.",
  };
}

// Helper de Cloudflare Cache API (gratis e ilimitado) para búsquedas y monedas fuera del Top 50
async function edgeCacheGet<T>(cacheKey: string): Promise<T | null> {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return null;
    const req = new Request(`https://cache.criptofaro.internal/${encodeURIComponent(cacheKey)}`);
    const res = await cache.match(req);
    if (!res) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function edgeCachePut(cacheKey: string, value: unknown, ttlSeconds = 300): Promise<void> {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return;
    const req = new Request(`https://cache.criptofaro.internal/${encodeURIComponent(cacheKey)}`);
    const res = new Response(JSON.stringify(value), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": `public, max-age=${ttlSeconds}`,
      },
    });
    await cache.put(req, res);
  } catch {
    // Silencioso fuera de Workers (ej. Vitest)
  }
}

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { headers: DEFAULT_HEADERS, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function normalizeCoinGeckoMarketItem(item: Record<string, unknown>): CoinDetails {
  const sparkObj = item.sparkline_in_7d as { price?: unknown[] } | undefined;
  const rawSpark = Array.isArray(sparkObj?.price) ? sparkObj.price : [];
  const sparkClean = rawSpark
    .map((p) => Number(p))
    .filter((p) => Number.isFinite(p));

  const spark7d = downsampleSeries(sparkClean, 56);
  const high7d = sparkClean.length ? Math.max(...sparkClean) : null;
  const low7d = sparkClean.length ? Math.min(...sparkClean) : null;

  let change7d = parseUsdNumber(item.price_change_percentage_7d_in_currency);
  if (change7d === null && sparkClean.length >= 2 && sparkClean[0] > 0) {
    change7d = ((sparkClean[sparkClean.length - 1] - sparkClean[0]) / sparkClean[0]) * 100;
  }

  return {
    id: String(item.id || ""),
    name: String(item.name || item.id || ""),
    symbol: String(item.symbol || "").toUpperCase(),
    image: String(item.image || ""),
    categories: [],
    market_cap_rank: parseUsdNumber(item.market_cap_rank),
    price_usd: parseUsdNumber(item.current_price),
    market_cap_usd: parseUsdNumber(item.market_cap),
    total_volume_usd: parseUsdNumber(item.total_volume),
    price_change_percentage_24h: parseUsdNumber(item.price_change_percentage_24h),
    price_change_percentage_7d: change7d,
    price_change_percentage_30d: parseUsdNumber(item.price_change_percentage_30d_in_currency),
    ath_usd: parseUsdNumber(item.ath),
    ath_change_percentage: parseUsdNumber(item.ath_change_percentage),
    sparkline_7d: spark7d,
    high_7d_usd: high7d,
    low_7d_usd: low7d,
    last_updated: typeof item.last_updated === "string" ? item.last_updated : null,
    source: "CoinGecko",
  };
}

function normalizePaprikaTicker(ticker: Record<string, unknown>, requestedId: string): CoinDetails {
  const quotes = (ticker.quotes as Record<string, Record<string, unknown>> | undefined) || {};
  const usd = quotes.USD || {};
  const paprikaId = String(ticker.id || "");
  const rankRaw = Number(ticker.rank || 0);

  return {
    id: requestedId,
    name: String(ticker.name || requestedId),
    symbol: String(ticker.symbol || "").toUpperCase(),
    image: paprikaId ? `https://static.coinpaprika.com/coin/${paprikaId}/logo.png` : "",
    categories: [],
    market_cap_rank: rankRaw > 0 ? rankRaw : null,
    price_usd: parseUsdNumber(usd.price),
    market_cap_usd: parseUsdNumber(usd.market_cap),
    total_volume_usd: parseUsdNumber(usd.volume_24h),
    price_change_percentage_24h: parseUsdNumber(usd.percent_change_24h),
    price_change_percentage_7d: parseUsdNumber(usd.percent_change_7d),
    price_change_percentage_30d: parseUsdNumber(usd.percent_change_30d),
    ath_usd: parseUsdNumber(usd.ath_price),
    ath_change_percentage: parseUsdNumber(usd.percent_from_price_ath),
    sparkline_7d: [],
    high_7d_usd: null,
    low_7d_usd: null,
    last_updated: typeof ticker.last_updated === "string" ? ticker.last_updated : null,
    source: "CoinPaprika (en vivo)",
  };
}

async function getPaprikaTickers(): Promise<Record<string, unknown>[]> {
  if (memoryPaprika && Date.now() < memoryPaprika.expiresAt) {
    return memoryPaprika.data;
  }
  const edgeCached = await edgeCacheGet<Record<string, unknown>[]>("paprika:tickers:v1");
  if (Array.isArray(edgeCached) && edgeCached.length) {
    memoryPaprika = { expiresAt: Date.now() + 300_000, data: edgeCached };
    return edgeCached;
  }
  try {
    const resp = await fetchWithTimeout(COINPAPRIKA_TICKERS_URL, 8500);
    if (!resp.ok) return memoryPaprika?.data || [];
    const data = (await resp.json()) as unknown;
    if (Array.isArray(data)) {
      const sliced = (data as Record<string, unknown>[]).slice(0, 400);
      memoryPaprika = { expiresAt: Date.now() + 300_000, data: sliced };
      await edgeCachePut("paprika:tickers:v1", sliced, 300);
      return sliced;
    }
  } catch {
    // Silencioso
  }
  return memoryPaprika?.data || [];
}

async function fetchTop50Live(): Promise<CoinDetails[]> {
  try {
    const url =
      `${COINGECKO_BASE}/coins/markets?vs_currency=usd&order=market_cap_desc` +
      "&per_page=50&page=1&sparkline=true&price_change_percentage=24h,7d,30d";
    const resp = await fetchWithTimeout(url, 8500);
    if (resp.ok) {
      const payload = (await resp.json()) as unknown;
      if (Array.isArray(payload) && payload.length) {
        return payload
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object" && "id" in x))
          .map(normalizeCoinGeckoMarketItem);
      }
    }
  } catch {
    // Respaldo abajo
  }

  const tickers = await getPaprikaTickers();
  const ranked = tickers
    .filter((t) => Number(t.rank || 0) > 0)
    .sort((a, b) => Number(a.rank || 99999) - Number(b.rank || 99999));

  return ranked.slice(0, 50).map((t) => {
    const tid = String(t.id || "").toLowerCase();
    const cgId = REVERSE_PAPRIKA_ID[tid] || slugify(String(t.name || "")) || tid;
    return normalizePaprikaTicker(t, cgId);
  });
}

async function fetchFearAndGreedLive(top50Fallback: CoinDetails[]): Promise<FearAndGreedData> {
  try {
    const resp = await fetchWithTimeout(FEAR_GREED_URL, 7500);
    if (resp.ok) {
      const json = (await resp.json()) as { data?: Array<Record<string, string>> };
      const rawList = Array.isArray(json?.data) ? json.data : [];
      if (rawList.length) {
        const curVal = Math.round(Number(rawList[0].value ?? 50));
        const yestVal = rawList.length > 1 ? Math.round(Number(rawList[1].value)) : null;
        const weekVal = rawList.length > 2 ? Math.round(Number(rawList[rawList.length - 1].value)) : null;

        const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const history: FearAndGreedHistoryPoint[] = rawList
          .slice(0, 7)
          .reverse()
          .map((row) => {
            const v = Math.round(Number(row.value ?? 50));
            const ts = Number(row.timestamp || 0);
            let dateLabel = "";
            if (ts > 0) {
              const d = new Date(ts * 1000);
              dateLabel = `${String(d.getUTCDate()).padStart(2, "0")} ${months[d.getUTCMonth()]}`;
            }
            return { value: v, date_label: dateLabel, label: classifyFearAndGreed(v).label };
          });

        const cls = classifyFearAndGreed(curVal);
        const ts0 = Number(rawList[0].timestamp || 0);
        return {
          value: curVal,
          label: cls.label,
          zone: cls.zone,
          tone: cls.tone,
          interpretacion: cls.interpretacion,
          yesterday_value: Number.isFinite(yestVal ?? NaN) ? yestVal : null,
          week_ago_value: Number.isFinite(weekVal ?? NaN) ? weekVal : null,
          delta_yesterday: yestVal !== null && Number.isFinite(yestVal) ? curVal - yestVal : null,
          delta_7d: weekVal !== null && Number.isFinite(weekVal) ? curVal - weekVal : null,
          history,
          updated_at: ts0 > 0 ? new Date(ts0 * 1000).toISOString() : new Date().toISOString(),
          source: "Alternative.me (Índice Cripto en vivo)",
        };
      }
    }
  } catch {
    // Respaldo determinístico real abajo
  }

  const changes = top50Fallback
    .map((c) => c.price_change_percentage_24h)
    .filter((v): v is number => v !== null);

  let computed = 50;
  if (changes.length) {
    const advancingRatio = changes.filter((ch) => ch > 0).length / changes.length;
    const avgCh = changes.reduce((a, b) => a + b, 0) / changes.length;
    computed = Math.round(Math.max(5, Math.min(95, 50 + (advancingRatio - 0.5) * 60 + avgCh * 3)));
  }
  const cls = classifyFearAndGreed(computed);
  return {
    value: computed,
    label: cls.label,
    zone: cls.zone,
    tone: cls.tone,
    interpretacion: cls.interpretacion,
    yesterday_value: null,
    week_ago_value: null,
    delta_yesterday: null,
    delta_7d: null,
    history: [],
    updated_at: new Date().toISOString(),
    source: "Amplitud de mercado Top 50 (en vivo)",
  };
}

async function fetchGlobalMarketLive(): Promise<GlobalMarketStats> {
  try {
    const resp = await fetchWithTimeout(`${COINGECKO_BASE}/global`, 7000);
    if (resp.ok) {
      const json = (await resp.json()) as { data?: Record<string, unknown> };
      const d = json?.data;
      if (d) {
        const totalMcap = (d.total_market_cap as Record<string, unknown>) || {};
        const totalVol = (d.total_volume as Record<string, unknown>) || {};
        const dom = (d.market_cap_percentage as Record<string, unknown>) || {};
        return {
          market_cap_usd: parseUsdNumber(totalMcap.usd),
          volume_24h_usd: parseUsdNumber(totalVol.usd),
          market_cap_change_24h: parseUsdNumber(d.market_cap_change_percentage_24h_usd),
          btc_dominance: parseUsdNumber(dom.btc),
          eth_dominance: parseUsdNumber(dom.eth),
          active_cryptocurrencies: parseUsdNumber(d.active_cryptocurrencies),
          source: "CoinGecko",
        };
      }
    }
  } catch {
    // Respaldo CoinPaprika
  }

  try {
    const resp = await fetchWithTimeout(COINPAPRIKA_GLOBAL_URL, 7000);
    if (resp.ok) {
      const g = (await resp.json()) as Record<string, unknown>;
      return {
        market_cap_usd: parseUsdNumber(g.market_cap_usd),
        volume_24h_usd: parseUsdNumber(g.volume_24h_usd),
        market_cap_change_24h: parseUsdNumber(g.market_cap_change_24h),
        btc_dominance: parseUsdNumber(g.bitcoin_dominance_percentage),
        eth_dominance: null,
        active_cryptocurrencies: parseUsdNumber(g.cryptocurrencies_number),
        source: "CoinPaprika (en vivo)",
      };
    }
  } catch {
    // Silencioso
  }

  return {
    market_cap_usd: null,
    volume_24h_usd: null,
    market_cap_change_24h: null,
    btc_dominance: null,
    eth_dominance: null,
    active_cryptocurrencies: null,
    source: "No disponible",
  };
}

async function fetchTrendingLive(): Promise<TrendingCoinRaw[]> {
  try {
    const resp = await fetchWithTimeout(`${COINGECKO_BASE}/search/trending`, 7500);
    if (resp.ok) {
      const payload = (await resp.json()) as { coins?: Array<{ item?: Record<string, unknown> }> };
      const rawCoins = Array.isArray(payload?.coins) ? payload.coins : [];
      const out: TrendingCoinRaw[] = [];
      for (const entry of rawCoins) {
        const item = entry?.item;
        if (!item || !item.id) continue;
        const data = (item.data as Record<string, unknown>) || {};
        const ch24Raw = data.price_change_percentage_24h;
        const ch24 =
          ch24Raw && typeof ch24Raw === "object"
            ? parseUsdNumber((ch24Raw as Record<string, unknown>).usd)
            : parseUsdNumber(ch24Raw);

        out.push({
          id: String(item.id),
          name: String(item.name || item.id),
          symbol: String(item.symbol || "").toUpperCase(),
          market_cap_rank: parseUsdNumber(item.market_cap_rank),
          image: String(item.large || item.small || item.thumb || ""),
          price_usd: parseUsdNumber(data.price),
          market_cap_usd: parseUsdNumber(data.market_cap),
          total_volume_usd: parseUsdNumber(data.total_volume),
          price_change_percentage_24h: ch24,
          score: parseUsdNumber(item.score),
        });
      }
      if (out.length) return out;
    }
  } catch {
    // Respaldo vivo CoinPaprika
  }

  const tickers = await getPaprikaTickers();
  const liquid: Array<{ move: number; t: Record<string, unknown>; usd: Record<string, unknown> }> = [];
  for (const t of tickers) {
    const rank = Number(t.rank || 99999);
    const usd = ((t.quotes as Record<string, Record<string, unknown>> | undefined)?.USD) || {};
    const vol = parseUsdNumber(usd.volume_24h) ?? 0;
    const ch24 = parseUsdNumber(usd.percent_change_24h);
    if (rank > 0 && rank <= 250 && vol >= 5_000_000 && ch24 !== null) {
      liquid.push({ move: Math.abs(ch24), t, usd });
    }
  }
  liquid.sort((a, b) => b.move - a.move);
  return liquid.slice(0, 15).map(({ t, usd }, idx) => {
    const tid = String(t.id || "").toLowerCase();
    const cgId = REVERSE_PAPRIKA_ID[tid] || slugify(String(t.name || "")) || tid;
    return {
      id: cgId,
      name: String(t.name || cgId),
      symbol: String(t.symbol || "").toUpperCase(),
      market_cap_rank: parseUsdNumber(t.rank),
      image: tid ? `https://static.coinpaprika.com/coin/${tid}/logo.png` : "",
      price_usd: parseUsdNumber(usd.price),
      market_cap_usd: parseUsdNumber(usd.market_cap),
      total_volume_usd: parseUsdNumber(usd.volume_24h),
      price_change_percentage_24h: parseUsdNumber(usd.percent_change_24h),
      score: idx,
    };
  });
}

/** Construye y guarda el snapshot unificado de mercado (1 escritura KV en Cron). */
export async function refreshMarketSnapshot(env: Env): Promise<MarketSnapshot> {
  const [top50, globalMarket, trending] = await Promise.all([
    fetchTop50Live(),
    fetchGlobalMarketLive(),
    fetchTrendingLive(),
  ]);
  const fearAndGreed = await fetchFearAndGreedLive(top50);

  const snapshot: MarketSnapshot = {
    updated_at: Date.now(),
    top50,
    fear_and_greed: fearAndGreed,
    global_market: globalMarket,
    trending,
  };

  memorySnapshot = snapshot;
  if (env.MARKET_CACHE && top50.length) {
    try {
      await env.MARKET_CACHE.put(MARKET_SNAPSHOT_KEY, JSON.stringify(snapshot), {
        expirationTtl: 3600,
      });
    } catch {
      // Silencioso si KV está temporalmente restringido
    }
  }
  return snapshot;
}

/** Lee el snapshot desde memoria/KV o lo genera en vivo la primera vez. */
export async function getMarketSnapshot(
  env: Env,
  forceRefresh = false,
): Promise<{ snapshot: MarketSnapshot; cached: boolean }> {
  if (!forceRefresh && memorySnapshot && Date.now() - memorySnapshot.updated_at < SNAPSHOT_MAX_AGE_MS) {
    return { snapshot: memorySnapshot, cached: true };
  }

  if (!forceRefresh && env.MARKET_CACHE) {
    try {
      const raw = await env.MARKET_CACHE.get<MarketSnapshot>(MARKET_SNAPSHOT_KEY, "json");
      if (raw && Array.isArray(raw.top50) && raw.top50.length) {
        memorySnapshot = raw;
        const freshEnough = Date.now() - (raw.updated_at || 0) < SNAPSHOT_MAX_AGE_MS * 2;
        if (freshEnough) {
          return { snapshot: raw, cached: true };
        }
      }
    } catch {
      // Seguir a fetch vivo
    }
  }

  try {
    const fresh = await refreshMarketSnapshot(env);
    if (fresh.top50.length) {
      return { snapshot: fresh, cached: false };
    }
  } catch {
    if (memorySnapshot) return { snapshot: memorySnapshot, cached: true };
  }

  if (memorySnapshot) {
    return { snapshot: memorySnapshot, cached: true };
  }
  throw new MarketClientError(
    "No pudimos conectarnos con los datos reales del mercado. Inténtalo de nuevo en unos instantes.",
  );
}

/** Búsqueda de monedas por nombre o símbolo (Cache API + CoinGecko /search + respaldo Top 50 / CoinPaprika). */
export async function searchCoins(
  env: Env,
  query: string,
  limit = 8,
): Promise<{ results: SearchCoinItem[]; cached: boolean }> {
  const clean = query.trim();
  if (!clean) return { results: [], cached: false };

  const key = `search:v1:${clean.toLowerCase()}`;
  const cached = await edgeCacheGet<SearchCoinItem[]>(key);
  if (cached) return { results: cached.slice(0, limit), cached: true };

  try {
    const resp = await fetchWithTimeout(
      `${COINGECKO_BASE}/search?query=${encodeURIComponent(clean)}`,
      6500,
    );
    if (resp.ok) {
      const json = (await resp.json()) as { coins?: Array<Record<string, unknown>> };
      const raw = Array.isArray(json?.coins) ? json.coins : [];
      const results: SearchCoinItem[] = raw.slice(0, 15).map((item) => ({
        id: String(item.id || ""),
        name: String(item.name || item.id || ""),
        symbol: String(item.symbol || "").toUpperCase(),
        market_cap_rank: parseUsdNumber(item.market_cap_rank),
        image: String(item.large || item.thumb || ""),
      }));
      await edgeCachePut(key, results, 300);
      return { results: results.slice(0, limit), cached: false };
    }
  } catch {
    // Respaldo abajo
  }

  // Respaldo rápido en Top 50 + CoinPaprika
  const q = clean.toLowerCase();
  const tickers = await getPaprikaTickers();
  const matches: Array<{ score: number; item: SearchCoinItem }> = [];
  for (const t of tickers) {
    const name = String(t.name || "");
    const sym = String(t.symbol || "");
    const tid = String(t.id || "").toLowerCase();
    let prio = 9;
    if (q === sym.toLowerCase() || q === name.toLowerCase()) prio = 0;
    else if (sym.toLowerCase().startsWith(q) || name.toLowerCase().startsWith(q)) prio = 1;
    else if (name.toLowerCase().includes(q) || sym.toLowerCase().includes(q)) prio = 2;
    else continue;

    const cgId = REVERSE_PAPRIKA_ID[tid] || slugify(name) || tid;
    const rank = Number(t.rank || 99999);
    matches.push({
      score: prio * 100000 + rank,
      item: {
        id: cgId,
        name,
        symbol: sym.toUpperCase(),
        market_cap_rank: rank > 0 && rank < 99999 ? rank : null,
        image: tid ? `https://static.coinpaprika.com/coin/${tid}/logo.png` : "",
      },
    });
  }
  matches.sort((a, b) => a.score - b.score);
  const out = matches.slice(0, limit).map((m) => m.item);
  if (out.length) {
    await edgeCachePut(key, out, 300);
  } else {
    // Último filtro sobre snapshot local si existe
    try {
      const { snapshot } = await getMarketSnapshot(env);
      const local = snapshot.top50
        .filter((c) => c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q) || c.id.includes(q))
        .slice(0, limit)
        .map((c) => ({
          id: c.id,
          name: c.name,
          symbol: c.symbol,
          market_cap_rank: c.market_cap_rank,
          image: c.image,
        }));
      return { results: local, cached: true };
    } catch {
      return { results: [], cached: false };
    }
  }
  return { results: out, cached: false };
}

async function fetchCoinFromPaprika(cleanId: string): Promise<CoinDetails | null> {
  const tickers = await getPaprikaTickers();
  const targetPaprikaId = CG_TO_PAPRIKA_ID[cleanId];
  for (const t of tickers) {
    const tid = String(t.id || "").toLowerCase();
    if (targetPaprikaId && tid === targetPaprikaId) {
      return normalizePaprikaTicker(t, cleanId);
    }
  }
  for (const t of tickers) {
    const tid = String(t.id || "").toLowerCase();
    const nameSlug = slugify(String(t.name || ""));
    const sym = String(t.symbol || "").toLowerCase();
    if (tid === cleanId || nameSlug === cleanId || tid.endsWith(`-${cleanId}`) || sym === cleanId) {
      return normalizePaprikaTicker(t, cleanId);
    }
  }
  return null;
}

/** Obtiene los datos reales de una o más monedas (Snapshot Top 50 -> Cache API -> CoinGecko -> CoinPaprika). */
export async function getMultipleCoinsDetails(
  env: Env,
  coinIds: string[],
): Promise<Array<{ details: CoinDetails; cached: boolean }>> {
  const cleanIds = coinIds.map((c) => c.trim().toLowerCase());
  for (const cid of cleanIds) {
    if (!cid || !/^[a-z0-9\-_.]+$/.test(cid)) {
      throw new CoinNotFoundError(
        `El identificador '${cid}' no es válido. Prueba buscar por nombre o sigla (ej. BTC, ETH).`,
      );
    }
  }

  const resultsMap = new Map<string, { details: CoinDetails; cached: boolean }>();
  const missing: string[] = [];

  // 1. Revisar snapshot Top 50 (0 requests externos!)
  try {
    const { snapshot } = await getMarketSnapshot(env);
    const byId = new Map(snapshot.top50.map((c) => [c.id.toLowerCase(), c]));
    for (const cid of cleanIds) {
      const hit = byId.get(cid);
      if (hit) {
        resultsMap.set(cid, { details: hit, cached: true });
      } else if (!missing.includes(cid)) {
        missing.push(cid);
      }
    }
  } catch {
    for (const cid of cleanIds) {
      if (!missing.includes(cid)) missing.push(cid);
    }
  }

  // 2. Revisar Edge Cache API para monedas fuera del Top 50
  const toFetch: string[] = [];
  for (const cid of missing) {
    const edgeHit = await edgeCacheGet<CoinDetails>(`coin:v1:${cid}`);
    if (edgeHit) {
      resultsMap.set(cid, { details: edgeHit, cached: true });
    } else {
      toFetch.push(cid);
    }
  }

  // 3. Llamada batch a CoinGecko /coins/markets
  if (toFetch.length) {
    try {
      const url =
        `${COINGECKO_BASE}/coins/markets?vs_currency=usd&ids=${encodeURIComponent(toFetch.join(","))}` +
        "&sparkline=true&price_change_percentage=24h,7d,30d";
      const resp = await fetchWithTimeout(url, 8000);
      if (resp.ok) {
        const list = (await resp.json()) as unknown;
        if (Array.isArray(list)) {
          for (const raw of list) {
            if (raw && typeof raw === "object" && "id" in raw) {
              const norm = normalizeCoinGeckoMarketItem(raw as Record<string, unknown>);
              const idKey = norm.id.toLowerCase();
              resultsMap.set(idKey, { details: norm, cached: false });
              await edgeCachePut(`coin:v1:${idKey}`, norm, 300);
            }
          }
        }
      } else if (resp.status === 429) {
        for (const cid of toFetch) {
          const fallback = await fetchCoinFromPaprika(cid);
          if (fallback) {
            resultsMap.set(cid, { details: fallback, cached: false });
            await edgeCachePut(`coin:v1:${cid}`, fallback, 300);
          }
        }
      }
    } catch {
      // Intentar respaldo abajo
    }
  }

  // 4. Si alguna aún falta, consultar /coins/{id} o respaldo CoinPaprika
  for (const cid of cleanIds) {
    if (resultsMap.has(cid)) continue;

    let resolved: CoinDetails | null = null;
    try {
      const resp = await fetchWithTimeout(
        `${COINGECKO_BASE}/coins/${encodeURIComponent(cid)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=true`,
        7500,
      );
      if (resp.ok) {
        const payload = (await resp.json()) as Record<string, unknown>;
        const md = (payload.market_data as Record<string, unknown>) || {};
        const img = (payload.image as Record<string, string>) || {};
        const rawSpark = ((md.sparkline_7d as { price?: unknown[] } | undefined)?.price) || [];
        const sparkClean = rawSpark.map((p) => Number(p)).filter((p) => Number.isFinite(p));
        const spark7d = downsampleSeries(sparkClean, 56);
        let ch7 = parseUsdNumber(md.price_change_percentage_7d);
        if (ch7 === null && sparkClean.length >= 2 && sparkClean[0] > 0) {
          ch7 = ((sparkClean[sparkClean.length - 1] - sparkClean[0]) / sparkClean[0]) * 100;
        }
        resolved = {
          id: String(payload.id || cid),
          name: String(payload.name || cid),
          symbol: String(payload.symbol || "").toUpperCase(),
          image: img.large || img.small || img.thumb || "",
          categories: Array.isArray(payload.categories)
            ? payload.categories.filter((c): c is string => typeof c === "string" && c.trim().length > 0).slice(0, 4)
            : [],
          market_cap_rank: parseUsdNumber(payload.market_cap_rank ?? md.market_cap_rank),
          price_usd: parseUsdNumber((md.current_price as Record<string, unknown> | undefined)?.usd),
          market_cap_usd: parseUsdNumber((md.market_cap as Record<string, unknown> | undefined)?.usd),
          total_volume_usd: parseUsdNumber((md.total_volume as Record<string, unknown> | undefined)?.usd),
          price_change_percentage_24h: parseUsdNumber(md.price_change_percentage_24h),
          price_change_percentage_7d: ch7,
          price_change_percentage_30d: parseUsdNumber(md.price_change_percentage_30d),
          ath_usd: parseUsdNumber((md.ath as Record<string, unknown> | undefined)?.usd),
          ath_change_percentage: parseUsdNumber(
            (md.ath_change_percentage as Record<string, unknown> | undefined)?.usd,
          ),
          sparkline_7d: spark7d,
          high_7d_usd: sparkClean.length ? Math.max(...sparkClean) : null,
          low_7d_usd: sparkClean.length ? Math.min(...sparkClean) : null,
          last_updated: typeof payload.last_updated === "string" ? payload.last_updated : null,
          source: "CoinGecko",
        };
      } else if (resp.status === 404) {
        throw new CoinNotFoundError(
          `No encontramos la moneda '${cid}'. Revisa cómo está escrita o usa el buscador con su abreviatura (BTC, ETH, SOL).`,
        );
      } else if (resp.status === 429) {
        resolved = await fetchCoinFromPaprika(cid);
        if (!resolved) {
          throw new RateLimitError(
            "CoinGecko alcanzó su límite gratuito temporal. Espera unos segundos e inténtalo nuevamente.",
          );
        }
      }
    } catch (err) {
      if (err instanceof MarketClientError) throw err;
      resolved = await fetchCoinFromPaprika(cid);
    }

    if (!resolved) {
      resolved = await fetchCoinFromPaprika(cid);
    }
    if (!resolved) {
      throw new CoinNotFoundError(
        `No encontramos la moneda '${cid}'. Revisa cómo está escrita o usa el buscador con su sigla (BTC, ETH, SOL).`,
      );
    }
    resultsMap.set(cid, { details: resolved, cached: false });
    await edgeCachePut(`coin:v1:${cid}`, resolved, 300);
  }

  return cleanIds.map((cid) => resultsMap.get(cid)!);
}
