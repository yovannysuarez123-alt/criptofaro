/** Tipos compartidos y bindings de Cloudflare Workers para CriptoFaro. */

export interface Env {
  ASSETS: Fetcher;
  MARKET_CACHE: KVNamespace;
  DB: D1Database;
}

export type RiskColor = "VERDE" | "AMARILLO" | "ROJO";

export interface RiskBreakdownItem {
  points: number;
  detail: string;
}

export interface RiskEvaluation {
  color: RiskColor;
  label: string;
  score: number;
  max_score: number;
  risk_percentage: number;
  reasons: string[];
  what_it_means: string;
  liquidity_ratio: number | null;
  breakdown: {
    tamano_mercado: RiskBreakdownItem;
    volatilidad: RiskBreakdownItem;
    liquidez: RiskBreakdownItem;
    caida_ath: RiskBreakdownItem;
  };
}

export interface CoinDetails {
  id: string;
  name: string;
  symbol: string;
  image: string;
  categories: string[];
  market_cap_rank: number | null;
  price_usd: number | null;
  market_cap_usd: number | null;
  total_volume_usd: number | null;
  price_change_percentage_24h: number | null;
  price_change_percentage_7d: number | null;
  price_change_percentage_30d: number | null;
  ath_usd: number | null;
  ath_change_percentage: number | null;
  sparkline_7d: number[];
  high_7d_usd: number | null;
  low_7d_usd: number | null;
  last_updated: string | null;
  source: string;
}

export interface CoinAnalysisPayload {
  coin: {
    id: string;
    name: string;
    symbol: string;
    image: string;
    categories: string[];
    last_updated: string | null;
  };
  metrics: {
    price_usd: number | null;
    market_cap_rank: number | null;
    market_cap_usd: number | null;
    total_volume_usd: number | null;
    price_change_percentage_24h: number | null;
    price_change_percentage_7d: number | null;
    price_change_percentage_30d: number | null;
    ath_usd: number | null;
    ath_change_percentage: number | null;
    liquidity_ratio: number | null;
    sparkline_7d: number[];
    high_7d_usd: number | null;
    low_7d_usd: number | null;
  };
  risk: RiskEvaluation;
  tooltips: Record<string, string>;
  disclaimer: string;
  source: string;
  cached: boolean;
}

export interface SearchCoinItem {
  id: string;
  name: string;
  symbol: string;
  market_cap_rank: number | null;
  image: string;
}

export interface TrendingCoinRaw {
  id: string;
  name: string;
  symbol: string;
  market_cap_rank: number | null;
  image: string;
  price_usd: number | null;
  market_cap_usd: number | null;
  total_volume_usd: number | null;
  price_change_percentage_24h: number | null;
  score: number | null;
}

export interface FearAndGreedHistoryPoint {
  value: number;
  date_label: string;
  label: string;
}

export interface FearAndGreedData {
  value: number;
  label: string;
  zone: string;
  tone: string;
  interpretacion: string;
  yesterday_value: number | null;
  week_ago_value: number | null;
  delta_yesterday: number | null;
  delta_7d: number | null;
  history: FearAndGreedHistoryPoint[];
  updated_at: string;
  source: string;
}

export interface GlobalMarketStats {
  market_cap_usd: number | null;
  volume_24h_usd: number | null;
  market_cap_change_24h: number | null;
  btc_dominance: number | null;
  eth_dominance: number | null;
  active_cryptocurrencies: number | null;
  source: string;
}

export interface MarketSnapshot {
  updated_at: number;
  top50: CoinDetails[];
  fear_and_greed: FearAndGreedData;
  global_market: GlobalMarketStats;
  trending: TrendingCoinRaw[];
}

export interface MentionedCoin {
  id: string;
  name: string;
  symbol: string;
}

export interface NewsArticleInternal {
  id: string;
  title: string;
  summary: string;
  url: string;
  image: string;
  source: string;
  source_tier: "independiente" | "medio" | "agregador";
  source_tier_label: string;
  is_independent: boolean;
  published_at: string;
  published_ts: number;
  time_ago: string;
  rss_paragraphs: string[];
  has_full_rss: boolean;
  categoria: "cripto" | "politica" | "evento";
  categoria_label: string;
  event_type: string;
  tono_impacto: "POSITIVO" | "NEGATIVO" | "MIXTO";
  tono_label: string;
  nivel_impacto: "ALTO" | "MEDIO" | "BAJO";
  monedas_afectadas: MentionedCoin[];
  como_afecta_moneda: string;
  como_afecta_mercado: string;
  sugerencia_educativa: string;
  is_political: boolean;
  is_event: boolean;
}

export type NewsArticlePublic = Omit<NewsArticleInternal, "rss_paragraphs">;

export interface TechnicalAnalysisSection {
  titulo: string;
  texto: string;
}

export interface TechnicalAnalysisPayload {
  activo_referencia: {
    id: string;
    name: string;
    symbol: string;
    image: string;
    price_usd: number | null;
    market_cap_rank: number | null;
    risk_color: RiskColor;
    risk_label: string;
    risk_score: number;
    risk_percentage: number;
  };
  es_referencia_mercado: boolean;
  tendencia_corto: string;
  bias_corto: "positivo" | "negativo" | "neutral";
  tendencia_medio: string;
  media_7d: number | null;
  soporte_7d: number | null;
  resistencia_7d: number | null;
  rango_semanal_pct: number | null;
  posicion_en_rango_pct: number | null;
  liquidez_diaria_pct: number | null;
  variacion_24h: number | null;
  variacion_7d: number | null;
  variacion_30d: number | null;
  ath_usd: number | null;
  distancia_ath_pct: number | null;
  sparkline_7d: number[];
  secciones: TechnicalAnalysisSection[];
  source: string;
  disclaimer: string;
}

export interface HistoryRecord {
  coin_id: string;
  name: string;
  symbol: string;
  image: string;
  risk_color: RiskColor;
  risk_percentage: number;
  price_usd: number | null;
  queried_at: string;
}
