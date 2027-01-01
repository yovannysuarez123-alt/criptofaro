/**
 * Motor profesional en vivo de Noticias Cripto, Política/Macro, Fuentes Independientes,
 * Eventos y Análisis Técnico para Cloudflare Workers.
 *
 * - 19 fuentes RSS reales en español (10 independientes + 5 medios + 4 agregadores), sin API keys.
 * - Divididas en Lote A (10 independientes) y Lote B (9 medios/macro) para Cron Triggers
 *   escalonados dentro del plan gratuito de Cloudflare Workers (< 10 ms CPU, 432 escrituras KV/día).
 * - Extracción de artículo completo (content:encoded o lectura en vivo cacheada en Cache API)
 *   + Análisis Técnico estructurado con datos reales del mercado.
 * - 100% informativo, sin asesoría financiera.
 */

import { getMultipleCoinsDetails } from "./market_client";
import { EDUCATIONAL_DISCLAIMER, evaluateRisk } from "./risk_engine";
import type {
  CoinDetails,
  Env,
  MentionedCoin,
  NewsArticleInternal,
  NewsArticlePublic,
  TechnicalAnalysisPayload,
  TechnicalAnalysisSection,
} from "./types";

export type NewsBatchId = "a" | "b";

interface FeedConfig {
  name: string;
  url: string;
  default_category: "cripto" | "politica" | "evento";
  source_tier: "independiente" | "medio" | "agregador";
  batch: NewsBatchId;
  filter_relevance?: boolean;
}

const NEWS_KV_KEYS: Record<NewsBatchId, string> = {
  a: "news:batch:a:v1",
  b: "news:batch:b:v1",
};

const BATCH_FRESH_MS = 10 * 60 * 1000; // 10 minutos
const KV_MIN_WRITE_INTERVAL_MS = 120 * 1000; // Protege la cuota gratuita de KV ante refresh manual
const MAX_ITEMS_PER_FEED = 12;
const MAX_FEED_BYTES = 450_000;
const MAX_ARTICLE_BYTES = 300_000;

export const RSS_FEEDS: FeedConfig[] = [
  // --- LOTE A: 10 Fuentes independientes especializadas en cripto, finanzas y macro ---
  {
    name: "CriptoInforme",
    url: "https://www.criptoinforme.com/feed/",
    default_category: "cripto",
    source_tier: "independiente",
    batch: "a",
  },
  {
    name: "Crypto-Economy ES",
    url: "https://crypto-economy.com/es/feed/",
    default_category: "cripto",
    source_tier: "independiente",
    batch: "a",
  },
  {
    name: "CriptoPasion",
    url: "https://criptopasion.com/feed/",
    default_category: "cripto",
    source_tier: "independiente",
    batch: "a",
  },
  {
    name: "DiarioBitcoin",
    url: "https://www.diariobitcoin.com/feed/",
    default_category: "cripto",
    source_tier: "independiente",
    batch: "a",
    filter_relevance: true,
  },
  {
    name: "Bitfinanzas",
    url: "https://bitfinanzas.com/feed/",
    default_category: "cripto",
    source_tier: "independiente",
    batch: "a",
    filter_relevance: true,
  },
  {
    name: "CriptoTendencia",
    url: "https://criptotendencia.com/feed/",
    default_category: "cripto",
    source_tier: "independiente",
    batch: "a",
    filter_relevance: true,
  },
  {
    name: "Territorio Bitcoin",
    url: "https://www.territoriobitcoin.com/feed/",
    default_category: "cripto",
    source_tier: "independiente",
    batch: "a",
  },
  {
    name: "Decrypt ES",
    url: "https://decrypt.co/es/feed",
    default_category: "cripto",
    source_tier: "independiente",
    batch: "a",
  },
  {
    name: "Observatorio Blockchain",
    url: "https://observatorioblockchain.com/feed/",
    default_category: "cripto",
    source_tier: "independiente",
    batch: "a",
    filter_relevance: true,
  },
  {
    name: "DW Economía ES",
    url: "https://rss.dw.com/xml/rss-sp-eco",
    default_category: "politica",
    source_tier: "independiente",
    batch: "a",
    filter_relevance: true,
  },

  // --- LOTE B: 5 Medios especializados + 4 Agregadores temáticos en español ---
  {
    name: "Cointelegraph ES",
    url: "https://es.cointelegraph.com/rss",
    default_category: "cripto",
    source_tier: "medio",
    batch: "b",
  },
  {
    name: "BeInCrypto ES",
    url: "https://es.beincrypto.com/feed/",
    default_category: "cripto",
    source_tier: "medio",
    batch: "b",
  },
  {
    name: "CriptoNoticias",
    url: "https://www.criptonoticias.com/feed/",
    default_category: "cripto",
    source_tier: "medio",
    batch: "b",
  },
  {
    name: "Investing Cripto ES",
    url: "https://es.investing.com/rss/news_301.rss",
    default_category: "cripto",
    source_tier: "medio",
    batch: "b",
  },
  {
    name: "Investing Macro ES",
    url: "https://es.investing.com/rss/news_14.rss",
    default_category: "politica",
    source_tier: "medio",
    batch: "b",
    filter_relevance: true,
  },
  {
    name: "Google News · Política y Regulación",
    url:
      "https://news.google.com/rss/search?" +
      "q=(Reserva+Federal+OR+Casa+Blanca+OR+SEC+OR+aranceles+OR+regulacion+OR+banco+central)" +
      "+(criptomonedas+OR+bitcoin)&hl=es-419&gl=US&ceid=US:es-419",
    default_category: "politica",
    source_tier: "agregador",
    batch: "b",
  },
  {
    name: "Google News · Macroeconomía",
    url:
      "https://news.google.com/rss/search?" +
      "q=(Reserva+Federal+OR+inflacion+EEUU+OR+tasas+interes+OR+aranceles+OR+geopolitica)" +
      "+(mercados+OR+bitcoin)&hl=es-419&gl=US&ceid=US:es-419",
    default_category: "politica",
    source_tier: "agregador",
    batch: "b",
  },
  {
    name: "Google News · Eventos Cripto",
    url:
      "https://news.google.com/rss/search?" +
      "q=(ETF+bitcoin+OR+tasa+Fed+OR+actualizacion+Ethereum+OR+ley+cripto+OR+cumbre+cripto+OR+halving)" +
      "&hl=es-419&gl=US&ceid=US:es-419",
    default_category: "evento",
    source_tier: "agregador",
    batch: "b",
  },
  {
    name: "Google News · Mercado Cripto",
    url:
      "https://news.google.com/rss/search?" +
      "q=criptomonedas+OR+bitcoin+OR+ethereum+OR+solana+OR+xrp&hl=es-419&gl=US&ceid=US:es-419",
    default_category: "cripto",
    source_tier: "agregador",
    batch: "b",
  },
];

const SOURCE_TIER_LABELS: Record<string, string> = {
  independiente: "Fuente independiente",
  medio: "Medio especializado",
  agregador: "Prensa y macro",
};

interface CoinPattern {
  id: string;
  name: string;
  symbol: string;
  keywords: RegExp[];
  caseTickers?: RegExp[];
}

// Catálogo amplio de 30 criptomonedas (tickers ambiguos en español se evalúan en mayúsculas)
const COIN_PATTERNS: CoinPattern[] = [
  { id: "bitcoin", name: "Bitcoin", symbol: "BTC", keywords: [/\bbitcoin\b/, /\bbtc\b/] },
  { id: "ethereum", name: "Ethereum", symbol: "ETH", keywords: [/\bethereum\b/, /\bether\b/, /\beth\b/] },
  { id: "solana", name: "Solana", symbol: "SOL", keywords: [/\bsolana\b/], caseTickers: [/\bSOL\b/, /\$SOL\b/] },
  { id: "ripple", name: "XRP", symbol: "XRP", keywords: [/\bxrp\b/, /\bripple\b/] },
  { id: "binancecoin", name: "BNB", symbol: "BNB", keywords: [/\bbnb\b/, /\bbinance\b/] },
  { id: "dogecoin", name: "Dogecoin", symbol: "DOGE", keywords: [/\bdogecoin\b/, /\bdoge\b/] },
  { id: "cardano", name: "Cardano", symbol: "ADA", keywords: [/\bcardano\b/], caseTickers: [/\bADA\b/, /\$ADA\b/] },
  { id: "tron", name: "TRON", symbol: "TRX", keywords: [/\btrx\b/], caseTickers: [/\bTRON\b/, /\bTRX\b/] },
  { id: "chainlink", name: "Chainlink", symbol: "LINK", keywords: [/\bchainlink\b/], caseTickers: [/\bLINK\b/, /\$LINK\b/] },
  { id: "avalanche-2", name: "Avalanche", symbol: "AVAX", keywords: [/\bavalanche\b/, /\bavax\b/] },
  { id: "shiba-inu", name: "Shiba Inu", symbol: "SHIB", keywords: [/\bshiba\b/, /\bshib\b/] },
  { id: "the-open-network", name: "Toncoin", symbol: "TON", keywords: [/\btoncoin\b/], caseTickers: [/\bTON\b/, /\$TON\b/] },
  { id: "sui", name: "Sui", symbol: "SUI", keywords: [/\bsui network\b/], caseTickers: [/\bSUI\b/, /\$SUI\b/] },
  { id: "polkadot", name: "Polkadot", symbol: "DOT", keywords: [/\bpolkadot\b/], caseTickers: [/\bDOT\b/, /\$DOT\b/] },
  { id: "litecoin", name: "Litecoin", symbol: "LTC", keywords: [/\blitecoin\b/, /\bltc\b/] },
  { id: "stellar", name: "Stellar", symbol: "XLM", keywords: [/\bstellar\b/, /\bxlm\b/] },
  { id: "hedera-hashgraph", name: "Hedera", symbol: "HBAR", keywords: [/\bhedera\b/, /\bhbar\b/] },
  { id: "uniswap", name: "Uniswap", symbol: "UNI", keywords: [/\buniswap\b/], caseTickers: [/\bUNI\b/, /\$UNI\b/] },
  { id: "pepe", name: "Pepe", symbol: "PEPE", keywords: [/\bmemecoin/], caseTickers: [/\bPEPE\b/, /\$PEPE\b/] },
  { id: "arbitrum", name: "Arbitrum", symbol: "ARB", keywords: [/\barbitrum\b/], caseTickers: [/\bARB\b/, /\$ARB\b/] },
  { id: "optimism", name: "Optimism", symbol: "OP", keywords: [/\boptimism\b/], caseTickers: [/\bOP\b/, /\$OP\b/] },
  { id: "aptos", name: "Aptos", symbol: "APT", keywords: [/\baptos\b/], caseTickers: [/\bAPT\b/, /\$APT\b/] },
  { id: "near", name: "NEAR Protocol", symbol: "NEAR", keywords: [/\bnear protocol\b/], caseTickers: [/\bNEAR\b/, /\$NEAR\b/] },
  { id: "aave", name: "Aave", symbol: "AAVE", keywords: [/\baave\b/] },
  { id: "zcash", name: "Zcash", symbol: "ZEC", keywords: [/\bzcash\b/, /\bzec\b/] },
  { id: "starknet", name: "Starknet", symbol: "STRK", keywords: [/\bstarknet\b/, /\bstrk\b/] },
  { id: "bitcoin-cash", name: "Bitcoin Cash", symbol: "BCH", keywords: [/\bbitcoin cash\b/, /\bbch\b/] },
  { id: "tether", name: "Tether", symbol: "USDT", keywords: [/\btether\b/, /\busdt\b/] },
  { id: "usd-coin", name: "USD Coin", symbol: "USDC", keywords: [/\busdc\b/] },
  { id: "matic-network", name: "Polygon", symbol: "POL", keywords: [/\bpolygon\b/, /\bmatic\b/] },
];

const POLITICAL_MACRO_KEYWORDS = [
  "reserva federal",
  "fed",
  "casa blanca",
  "gobierno",
  "senado",
  "congreso",
  "presidente",
  "trump",
  "pentagono",
  "sec",
  "cftc",
  "regulacion",
  "ley",
  "leyes",
  "impuesto",
  "impuestos",
  "arancel",
  "aranceles",
  "inflacion",
  "ipc",
  "tasa de interes",
  "tasas de interes",
  "tasas",
  "banco central",
  "bancos centrales",
  "sancion",
  "sanciones",
  "geopolitic",
  "eleccion",
  "elecciones",
  "onu",
  "fmi",
  "union europea",
  "mica",
  "reserva estrategica",
  "prohibicion",
  "prohibe",
  "guerra",
  "conflicto",
  "china",
  "eeuu",
];

const EVENT_KEYWORDS = [
  "etf",
  "reunion",
  "cumbre",
  "conferencia",
  "actualizacion",
  "upgrade",
  "fork",
  "halving",
  "desbloqueo",
  "unlock",
  "votacion",
  "aprobacion",
  "lanzamiento",
  "decision de tasas",
  "anuncio",
  "hack",
  "hackeo",
  "robo",
  "liquidacion",
  "liquidaciones",
  "amenaza",
  "auditoria",
  "demanda",
  "juicio",
  "acuerdo",
];

const POSITIVE_KEYWORDS = [
  "supera",
  "sube",
  "repunta",
  "rally",
  "alza",
  "record",
  "maximo",
  "aprueba",
  "aprobacion",
  "adopcion",
  "impulsa",
  "crece",
  "crecimiento",
  "institucional",
  "reserva estrategica",
  "reserva federal de cripto",
  "recorte de tasas",
  "baja de tasas",
  "alianza",
  "integra",
  "capacito",
  "respalda",
  "avanza",
  "positiv",
  "optimismo",
  "flujo positivo",
  "entrada de capital",
];

const NEGATIVE_KEYWORDS = [
  "cae",
  "caida",
  "desplome",
  "desploma",
  "perdida",
  "perdidas",
  "hack",
  "hackeo",
  "robo",
  "estafa",
  "fraude",
  "demanda",
  "sancion",
  "prohibe",
  "prohibicion",
  "multa",
  "riesgo",
  "amenaza",
  "liquidacion",
  "liquidaciones",
  "crisis",
  "arancel",
  "aranceles",
  "subida de tasas",
  "inflacion alta",
  "colapso",
  "quiebra",
  "investigacion",
  "alerta",
  "temor",
  "caen",
  "baja fuerte",
  "bloqueo",
  "advierte",
  "guerra",
];

const HIGH_IMPACT_KEYWORDS = [
  "reserva federal",
  "fed",
  "casa blanca",
  "pentagono",
  "sec",
  "etf",
  "tasa",
  "tasas",
  "inflacion",
  "ipc",
  "arancel",
  "prohibicion",
  "ley",
  "hack",
  "robo",
  "perdidas record",
  "liquidaciones",
  "quiebra",
  "banco central",
  "reserva estrategica",
  "guerra",
  "sanciones",
  "amenaza cuantica",
];

const CRYPTO_RELEVANCE_TERMS = [
  "cripto",
  "crypto",
  "blockchain",
  "defi",
  "stablecoin",
  "token",
  "exchange",
  "wallet",
  "billetera",
  "etf",
  "mineria",
  "web3",
  "altcoin",
  "memecoin",
  "halving",
  "reserva federal",
  "fed",
  "tasas de interes",
  "inflacion",
  "ipc",
  "banco central",
  "bce",
  "wall street",
  "nasdaq",
  "s&p 500",
  "mercados financieros",
  "sec",
  "cftc",
  "mica",
  "aranceles",
  "recesion",
  "bonos del tesoro",
  "liquidez global",
];

const BOILERPLATE_MARKERS = [
  "cookie",
  "cookies",
  "suscrib",
  "newsletter",
  "derechos reservados",
  "todos los derechos",
  "politica de privacidad",
  "terminos de uso",
  "descargo de responsabilidad",
  "iniciar sesion",
  "registrate",
  "compartir en",
  "siguenos en",
  "leer mas en",
  "este articulo aparecio primero",
  "the post ",
  "pic.twitter.com",
  "twitter.com/",
  "t.co/",
];

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  iexcl: "¡",
  iquest: "¿",
  euro: "€",
  deg: "°",
  middot: "·",
  bull: "•",
  copy: "©",
  aacute: "á",
  eacute: "é",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  ntilde: "ñ",
  uuml: "ü",
  Aacute: "Á",
  Eacute: "É",
  Iacute: "Í",
  Oacute: "Ó",
  Uacute: "Ú",
  Ntilde: "Ñ",
  Uuml: "Ü",
};

const RSS_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Accept: "application/rss+xml, application/xml, text/xml, text/html, */*;q=0.8",
  "Accept-Language": "es-ES,es;q=0.9",
};

interface StoredNewsBatch {
  updated_at: number;
  items: NewsArticleInternal[];
}

// Caché L0 en memoria del isolate + control de frecuencia de escritura KV
const memoryBatches: Partial<Record<NewsBatchId, StoredNewsBatch>> = {};
const lastKvWriteAt: Partial<Record<NewsBatchId, number>> = {};

// Precompilación de regex para palabras cortas (evita recompilar por cada artículo)
const shortKwRegexCache = new Map<string, RegExp>();

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasKeyword(normText: string, keyword: string): boolean {
  const kw = keyword.trim();
  if (kw.length <= 4 && !kw.includes(" ")) {
    let rx = shortKwRegexCache.get(kw);
    if (!rx) {
      rx = new RegExp(`\\b${escapeRegex(kw)}\\b`);
      shortKwRegexCache.set(kw, rx);
    }
    return rx.test(normText);
  }
  return normText.includes(kw);
}

function countKeywordHits(normText: string, keywords: string[]): number {
  let count = 0;
  for (const kw of keywords) {
    if (hasKeyword(normText, kw)) count += 1;
  }
  return count;
}

export function normalizeText(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function decodeHtmlEntities(input: string): string {
  if (!input || !input.includes("&")) return input || "";
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    return NAMED_ENTITIES[entity] ?? full;
  });
}

function stripTagsBlock(html: string, tag: string): string {
  const openToken = `<${tag}`;
  const closeToken = `</${tag}>`;
  let lower = html.toLowerCase();
  let result = html;
  let safety = 0;

  while (safety < 64) {
    safety += 1;
    const start = lower.indexOf(openToken);
    if (start === -1) break;
    const nextCh = lower[start + openToken.length];
    if (nextCh && !/[\s>/]/.test(nextCh)) {
      // Evita falsas coincidencias (ej. <header-bar>)
      break;
    }
    const endTag = lower.indexOf(closeToken, start);
    if (endTag === -1) {
      result = result.slice(0, start);
      break;
    }
    const after = endTag + closeToken.length;
    result = result.slice(0, start) + " " + result.slice(after);
    lower = result.toLowerCase();
  }
  return result;
}

export function stripHtml(raw: string): string {
  if (!raw) return "";
  let text = decodeHtmlEntities(raw);
  text = stripTagsBlock(text, "script");
  text = stripTagsBlock(text, "style");
  text = stripTagsBlock(text, "noscript");
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractParagraphsFromHtml(rawHtml: string, maxParagraphs = 12): string[] {
  if (!rawHtml) return [];
  let cleaned = rawHtml.length > MAX_ARTICLE_BYTES ? rawHtml.slice(0, MAX_ARTICLE_BYTES) : rawHtml;

  for (const tag of ["script", "style", "noscript", "nav", "footer", "header", "aside", "form", "svg"]) {
    cleaned = stripTagsBlock(cleaned, tag);
  }
  cleaned = cleaned.replace(/<blockquote\b[^>]*twitter-tweet[^>]*>[\s\S]*?<\/blockquote>/gi, " ");

  // Priorizar <article> si existe
  const lower = cleaned.toLowerCase();
  const artStart = lower.indexOf("<article");
  let scope = cleaned;
  if (artStart !== -1) {
    const artOpenEnd = lower.indexOf(">", artStart);
    const artEnd = lower.indexOf("</article>", artOpenEnd + 1);
    if (artOpenEnd !== -1 && artEnd !== -1) {
      scope = cleaned.slice(artOpenEnd + 1, artEnd);
    }
  }

  const paragraphs: string[] = [];
  const seen = new Set<string>();
  const pRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;

  while ((match = pRegex.exec(scope)) !== null) {
    const text = stripHtml(match[1]);
    if (text.length < 48) continue;
    const normP = normalizeText(text);
    if (BOILERPLATE_MARKERS.some((m) => normP.includes(m))) continue;
    const key = normP.slice(0, 60);
    if (seen.has(key)) continue;
    seen.add(key);
    paragraphs.push(text);
    if (paragraphs.length >= maxParagraphs) break;
  }

  return paragraphs;
}

function unwrapCdata(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("<![CDATA[") && trimmed.endsWith("]]>")) {
    return trimmed.slice(9, -3);
  }
  return trimmed.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}

function extractXmlTag(block: string, tagName: string): string {
  const lower = block.toLowerCase();
  const target = tagName.toLowerCase();
  const closeToken = `</${target}>`;
  let searchFrom = 0;

  while (searchFrom < lower.length) {
    const openIdx = lower.indexOf(`<${target}`, searchFrom);
    if (openIdx === -1) return "";
    const afterName = lower[openIdx + target.length + 1];
    if (afterName && afterName !== ">" && afterName !== " " && afterName !== "\t" && afterName !== "\n" && afterName !== "/") {
      searchFrom = openIdx + target.length + 1;
      continue;
    }
    const openEnd = lower.indexOf(">", openIdx);
    if (openEnd === -1) return "";
    if (lower[openEnd - 1] === "/") return "";
    const closeIdx = lower.indexOf(closeToken, openEnd + 1);
    if (closeIdx === -1) return "";
    return unwrapCdata(block.slice(openEnd + 1, closeIdx));
  }
  return "";
}

function extractLeadImageFromItem(itemXml: string, rawHtml: string): string {
  const mediaMatch = itemXml.match(/<media:(?:content|thumbnail)\b[^>]*\burl=["']([^"']+)["']/i);
  if (mediaMatch?.[1]) return decodeHtmlEntities(mediaMatch[1]);

  const encMatch = itemXml.match(/<enclosure\b([^>]*)>/i);
  if (encMatch?.[1]) {
    const attrs = encMatch[1];
    const typeMatch = attrs.match(/\btype=["']([^"']+)["']/i);
    const urlMatch = attrs.match(/\burl=["']([^"']+)["']/i);
    if (urlMatch?.[1] && (!typeMatch || typeMatch[1].toLowerCase().includes("image"))) {
      return decodeHtmlEntities(urlMatch[1]);
    }
  }

  if (rawHtml) {
    const imgMatch = rawHtml.match(/<img\b[^>]*\bsrc=["'](https?:\/\/[^"']+)["']/i);
    if (imgMatch?.[1]) return decodeHtmlEntities(imgMatch[1]);
  }
  return "";
}

function parsePubDate(rawDate: string): Date {
  if (!rawDate) return new Date();
  const parsed = Date.parse(rawDate.trim());
  return Number.isFinite(parsed) ? new Date(parsed) : new Date();
}

export function formatTimeAgo(date: Date, now: Date = new Date()): string {
  const diffSec = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));
  if (diffSec < 60) return "Hace instantes";
  const minutes = Math.floor(diffSec / 60);
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Hace 1 día";
  if (days < 30) return `Hace ${days} días`;
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${date.getUTCFullYear()}`;
}

function fmtUsd(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "N/D";
  if (val >= 1) {
    return `$${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (val >= 0.01) return `$${val.toFixed(4)}`;
  if (val >= 0.0001) return `$${val.toFixed(6)}`;
  return `$${val.toFixed(8)}`;
}

function fmtPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "N/D";
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(1)}%`;
}

/** Hash determinístico rápido de 14 caracteres hexadecimales para deduplicar titulares. */
function deterministicId14(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const hex2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return (hex1 + hex2).slice(0, 14);
}

function cleanGoogleNewsTitle(title: string, fallbackSource: string): { title: string; source: string } {
  const idx = title.lastIndexOf(" - ");
  if (idx > 0) {
    const head = title.slice(0, idx).trim();
    const tail = title.slice(idx + 3).trim();
    if (tail.length >= 2 && tail.length <= 45) {
      return { title: head, source: tail };
    }
  }
  return { title: title.trim(), source: fallbackSource };
}

export function detectMentionedCoins(text: string): MentionedCoin[] {
  const raw = text || "";
  const norm = normalizeText(raw);
  const found: MentionedCoin[] = [];
  const seenIds = new Set<string>();

  for (const coin of COIN_PATTERNS) {
    let matched = coin.keywords.some((rx) => rx.test(norm));
    if (!matched && coin.caseTickers) {
      matched = coin.caseTickers.some((rx) => rx.test(raw));
    }
    if (matched && !seenIds.has(coin.id)) {
      seenIds.add(coin.id);
      found.push({ id: coin.id, name: coin.name, symbol: coin.symbol });
      if (found.length >= 4) break;
    }
  }
  return found;
}

export function analyzeNewsImpact(
  title: string,
  summary = "",
  _source = "Medio especializado",
  defaultCategory: "cripto" | "politica" | "evento" = "cripto",
): {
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
} {
  const combinedRaw = `${title}. ${summary}`.trim();
  const norm = normalizeText(combinedRaw);

  const coins = detectMentionedCoins(combinedRaw);
  const isPolitical = POLITICAL_MACRO_KEYWORDS.some((kw) => hasKeyword(norm, kw));
  const isEvent = defaultCategory === "evento" || EVENT_KEYWORDS.some((kw) => hasKeyword(norm, kw));

  let categoria: "cripto" | "politica" | "evento";
  let categoriaLabel: string;
  if (isPolitical) {
    categoria = "politica";
    categoriaLabel = "Política y Macro";
  } else if (isEvent) {
    categoria = "evento";
    categoriaLabel = "Evento de Mercado";
  } else {
    categoria = "cripto";
    categoriaLabel = "Mercado Cripto";
  }

  const posHits = countKeywordHits(norm, POSITIVE_KEYWORDS);
  const negHits = countKeywordHits(norm, NEGATIVE_KEYWORDS);

  let tonoImpacto: "POSITIVO" | "NEGATIVO" | "MIXTO";
  let tonoLabel: string;
  if (posHits > negHits && posHits >= 1) {
    tonoImpacto = "POSITIVO";
    tonoLabel = "Sesgo constructivo";
  } else if (negHits > posHits && negHits >= 1) {
    tonoImpacto = "NEGATIVO";
    tonoLabel = "Sesgo de cautela";
  } else {
    tonoImpacto = "MIXTO";
    tonoLabel = "Sesgo mixto / volatilidad";
  }

  const highHits = countKeywordHits(norm, HIGH_IMPACT_KEYWORDS);
  let nivelImpacto: "ALTO" | "MEDIO" | "BAJO";
  if (highHits >= 1 || (isPolitical && posHits + negHits >= 1)) {
    nivelImpacto = "ALTO";
  } else if (coins.length > 0 || posHits + negHits >= 1) {
    nivelImpacto = "MEDIO";
  } else {
    nivelImpacto = "BAJO";
  }

  let eventType: string;
  if (["hack", "hackeo", "robo", "estafa", "fraude", "perdidas record", "amenaza"].some((kw) => hasKeyword(norm, kw))) {
    eventType = "Seguridad e Infraestructura";
  } else if (["reserva federal", "fed", "tasa", "tasas", "inflacion", "ipc", "banco central", "arancel"].some((kw) => hasKeyword(norm, kw))) {
    eventType = "Política Monetaria y Macro";
  } else if (
    ["casa blanca", "gobierno", "senado", "congreso", "sec", "regulacion", "ley", "sancion", "prohibicion", "trump", "onu", "pentagono", "guerra"].some(
      (kw) => hasKeyword(norm, kw),
    )
  ) {
    eventType = "Regulación y Geopolítica";
  } else if (["etf", "institucional", "liquidacion", "liquidaciones"].some((kw) => hasKeyword(norm, kw))) {
    eventType = "Flujos y Derivados";
  } else if (["actualizacion", "upgrade", "fork", "halving", "red", "blockchain"].some((kw) => hasKeyword(norm, kw))) {
    eventType = "Tecnología de Red";
  } else {
    eventType = "Actualidad de Mercado";
  }

  // 1. Impacto directo en el activo
  let comoAfectaMoneda: string;
  if (coins.length > 0) {
    const mainCoin = coins[0];
    const coinLabel = `${mainCoin.name} (${mainCoin.symbol})`;
    const extra =
      coins.length > 1
        ? ` con repercusión secundaria en ${coins
            .slice(1, 3)
            .map((c) => c.name)
            .join(", ")}`
        : "";
    if (tonoImpacto === "POSITIVO") {
      comoAfectaMoneda =
        `En ${coinLabel}${extra}, el catalizador refuerza el interés y los flujos de corto plazo, ` +
        "aunque las expansiones aceleradas suelen experimentar tomas de liquidez si el volumen no acompaña.";
    } else if (tonoImpacto === "NEGATIVO") {
      comoAfectaMoneda =
        `En ${coinLabel}${extra}, este escenario introduce presión bajista y salidas tácticas, ` +
        "incrementando la probabilidad de barridos de liquidez y mayor rango intradía.";
    } else {
      comoAfectaMoneda =
        `En ${coinLabel}${extra}, la noticia mantiene posiciones divididas en el mercado, ` +
        "generando rangos más amplios y cambios rápidos de dirección hasta confirmarse nuevos datos.";
    }
  } else if (isPolitical) {
    comoAfectaMoneda =
      "Sin señalar un token puntual, los factores políticos y macroeconómicos impactan primero " +
      "en Bitcoin (BTC) y Ethereum (ETH), que concentran la mayor liquidez institucional del sector.";
  } else {
    comoAfectaMoneda =
      "Impacta a los activos ligados al segmento mencionado; los proyectos de menor capitalización " +
      "tienden a amplificar los movimientos porcentuales respecto a los activos principales.";
  }

  // 2. Impacto en el mercado general
  let comoAfectaMercado: string;
  if (eventType === "Política Monetaria y Macro") {
    comoAfectaMercado =
      "A nivel global, las decisiones sobre tasas de interés, inflación o aranceles alteran el costo " +
      "del capital y el apetito por activos de riesgo: un entorno monetario restrictivo suele presionar " +
      "al conjunto del mercado cripto, mientras que señales de distensión favorecen la liquidez.";
  } else if (eventType === "Regulación y Geopolítica") {
    comoAfectaMercado =
      "En el mercado general, la claridad regulatoria y la estabilidad geopolítica condicionan " +
      "la entrada de capital institucional. Conflictos, sanciones o incertidumbre normativa elevan " +
      "la volatilidad transversal en todo el ecosistema.";
  } else if (eventType === "Seguridad e Infraestructura") {
    comoAfectaMercado =
      "Los incidentes de seguridad o vulnerabilidades drenan confianza de forma inmediata y " +
      "suelen provocar rotaciones defensivas hacia activos de mayor capitalización y liquidez.";
  } else if (tonoImpacto === "POSITIVO") {
    comoAfectaMercado =
      "En el conjunto del mercado, noticias constructivas de adopción o flujos institucionales " +
      "mejoran el sentimiento agregado y suelen impulsar la rotación hacia altcoins líderes.";
  } else if (tonoImpacto === "NEGATIVO") {
    comoAfectaMercado =
      "En el mercado general, los episodios de aversión al riesgo suelen correlacionar al alza " +
      "a casi todos los activos: cuando Bitcoin retrocede con fuerza, las monedas medianas y emergentes " +
      "tienden a registrar caídas proporcionalmente mayores.";
  } else {
    comoAfectaMercado =
      "En el mercado general, este tipo de desarrollo mantiene la liquidez a la espera de confirmación, " +
      "con movimientos selectivos según la fortaleza relativa de cada activo.";
  }

  // 3. Enfoque de seguimiento (estrictamente informativo)
  let sugerenciaEducativa: string;
  if (eventType === "Seguridad e Infraestructura") {
    sugerenciaEducativa =
      "Enfoque de seguimiento: verifica el impacto real sobre la liquidez del activo afectado, " +
      "confirma comunicados oficiales del protocolo y revisa su índice de riesgo antes de sacar conclusiones.";
  } else if (isPolitical) {
    sugerenciaEducativa =
      "Enfoque de seguimiento: los anuncios políticos y macro generan picos de volatilidad inmediata " +
      "que a menudo se corrigen en 24–48 horas. Contrasta la reacción en el gráfico de 7 días y el volumen diario.";
  } else if (tonoImpacto === "POSITIVO") {
    sugerenciaEducativa =
      "Enfoque de seguimiento: evalúa si el impulso del titular está respaldado por volumen real " +
      "y observa qué tan cerca se encuentra el precio de su resistencia semanal y de su máximo histórico (ATH).";
  } else if (tonoImpacto === "NEGATIVO") {
    sugerenciaEducativa =
      "Enfoque de seguimiento: distingue entre un retroceso técnico de corto plazo y un deterioro " +
      "estructural revisando el soporte semanal, la liquidez diaria y la variación acumulada a 30 días.";
  } else {
    sugerenciaEducativa =
      "Enfoque de seguimiento: revisa la ficha técnica del activo involucrado para evaluar " +
      "su tendencia de 7 y 30 días junto con el nivel actual de volatilidad.";
  }

  return {
    categoria,
    categoria_label: categoriaLabel,
    event_type: eventType,
    tono_impacto: tonoImpacto,
    tono_label: tonoLabel,
    nivel_impacto: nivelImpacto,
    monedas_afectadas: coins,
    como_afecta_moneda: comoAfectaMoneda,
    como_afecta_mercado: comoAfectaMercado,
    sugerencia_educativa: sugerenciaEducativa,
    is_political: isPolitical,
    is_event: isEvent || nivelImpacto === "ALTO",
  };
}

export function buildTechnicalAnalysis(
  article: Pick<
    NewsArticleInternal,
    | "categoria_label"
    | "nivel_impacto"
    | "tono_label"
    | "como_afecta_moneda"
    | "sugerencia_educativa"
    | "monedas_afectadas"
  >,
  coinDetails: CoinDetails,
): TechnicalAnalysisPayload {
  const risk = evaluateRisk({
    market_cap_rank: coinDetails.market_cap_rank,
    price_change_percentage_24h: coinDetails.price_change_percentage_24h,
    price_change_percentage_30d: coinDetails.price_change_percentage_30d,
    total_volume_usd: coinDetails.total_volume_usd,
    market_cap_usd: coinDetails.market_cap_usd,
    ath_change_percentage: coinDetails.ath_change_percentage,
    coin_name: coinDetails.name || "Activo",
  });

  const name = coinDetails.name || "Bitcoin";
  const symbol = coinDetails.symbol || "BTC";
  const price = coinDetails.price_usd;
  const ch24 = coinDetails.price_change_percentage_24h;
  const ch7 = coinDetails.price_change_percentage_7d;
  const ch30 = coinDetails.price_change_percentage_30d;
  const spark = Array.isArray(coinDetails.sparkline_7d) ? coinDetails.sparkline_7d : [];
  let low7d = coinDetails.low_7d_usd;
  let high7d = coinDetails.high_7d_usd;
  const athUsd = coinDetails.ath_usd;
  const athPct = coinDetails.ath_change_percentage;
  const liqRatio = risk.liquidity_ratio;
  const rank = coinDetails.market_cap_rank;

  if (spark.length > 0 && (low7d === null || high7d === null)) {
    low7d = Math.min(...spark);
    high7d = Math.max(...spark);
  }

  const sma7d = spark.length >= 2 ? spark.reduce((acc, v) => acc + v, 0) / spark.length : null;
  let rangoSemanalPct: number | null = null;
  let posicionRangoPct: number | null = null;
  if (low7d !== null && high7d !== null && low7d > 0 && high7d > low7d) {
    rangoSemanalPct = ((high7d - low7d) / low7d) * 100;
    if (price !== null) {
      posicionRangoPct = Math.max(0, Math.min(100, ((price - low7d) / (high7d - low7d)) * 100));
    }
  }

  // Tendencia corto plazo
  let tendenciaCorto: string;
  let biasShort: "positivo" | "negativo" | "neutral";
  if (price !== null && sma7d !== null && sma7d > 0) {
    const diffSmaPct = ((price - sma7d) / sma7d) * 100;
    if (diffSmaPct >= 1.5 && (ch7 ?? 0) >= 0) {
      tendenciaCorto = "Estructura alcista sobre media móvil 7d";
      biasShort = "positivo";
    } else if (diffSmaPct <= -1.5 && (ch7 ?? 0) <= 0) {
      tendenciaCorto = "Presión bajista bajo media móvil 7d";
      biasShort = "negativo";
    } else {
      tendenciaCorto = "Consolidación en torno a la media 7d";
      biasShort = "neutral";
    }
  } else if (ch7 !== null) {
    if (ch7 >= 3.0) {
      tendenciaCorto = "Impulso alcista semanal";
      biasShort = "positivo";
    } else if (ch7 <= -3.0) {
      tendenciaCorto = "Debilidad semanal";
      biasShort = "negativo";
    } else {
      tendenciaCorto = "Rango lateral semanal";
      biasShort = "neutral";
    }
  } else {
    tendenciaCorto = "Sin serie semanal completa";
    biasShort = "neutral";
  }

  // Tendencia mediano plazo (30d)
  let tendenciaMedio: string;
  if (ch30 === null) {
    tendenciaMedio = "Sin historial mensual suficiente";
  } else if (ch30 >= 10) {
    tendenciaMedio = `Tendencia mensual alcista (${fmtPct(ch30)})`;
  } else if (ch30 <= -10) {
    tendenciaMedio = `Tendencia mensual correctiva (${fmtPct(ch30)})`;
  } else {
    tendenciaMedio = `Comportamiento mensual equilibrado (${fmtPct(ch30)})`;
  }

  const secciones: TechnicalAnalysisSection[] = [];

  // Bloque 1: Tendencia y momentum
  const smaClause =
    sma7d !== null && price !== null
      ? ` Frente a su media móvil simple de 7 días (${fmtUsd(sma7d)}), el precio actual (${fmtUsd(price)}) ` +
        `se sitúa ${price >= sma7d ? "por encima" : "por debajo"}, lo que indica ${tendenciaCorto.toLowerCase()}.`
      : "";
  secciones.push({
    titulo: "1. Tendencia y momentum",
    texto:
      `${name} (${symbol}) cotiza en ${fmtUsd(price)}, con una variación de ${fmtPct(ch24)} en 24 horas, ` +
      `${fmtPct(ch7)} en 7 días y ${fmtPct(ch30)} en 30 días.${smaClause} ` +
      `En perspectiva mensual presenta: ${tendenciaMedio.toLowerCase()}.`,
  });

  // Bloque 2: Niveles clave
  if (low7d !== null && high7d !== null && rangoSemanalPct !== null) {
    const posDesc =
      posicionRangoPct !== null
        ? `ubicándose en el ${posicionRangoPct.toFixed(0)}% del rango semanal (` +
          `${posicionRangoPct >= 75 ? "cerca de resistencia" : posicionRangoPct <= 25 ? "cerca de soporte" : "en zona media"})`
        : "";
    secciones.push({
      titulo: "2. Niveles clave (soporte y resistencia 7d)",
      texto:
        `El rango real de la última semana muestra un soporte inmediato en ${fmtUsd(low7d)} ` +
        `y una resistencia inmediata en ${fmtUsd(high7d)} (amplitud semanal del ${rangoSemanalPct.toFixed(1)}%), ` +
        `${posDesc}. Una ruptura con volumen por encima de ${fmtUsd(high7d)} suele confirmar continuidad ` +
        `de momentum, mientras que perder ${fmtUsd(low7d)} incrementa la presión correctiva.`,
    });
  } else {
    secciones.push({
      titulo: "2. Niveles clave y referencia histórica",
      texto:
        `Con máximo histórico (ATH) en ${fmtUsd(athUsd)}, el activo cotiza a ${fmtPct(athPct)} ` +
        "de su pico previo. Vigilar los extremos intradía y el cierre diario resulta clave tras noticias de alto impacto.",
    });
  }

  // Bloque 3: Liquidez y perfil de riesgo
  const liqTxt =
    liqRatio !== null
      ? `una rotación diaria de liquidez del ${(liqRatio * 100).toFixed(2)}% sobre su capitalización (` +
        `${liqRatio >= 0.03 ? "liquidez profunda" : liqRatio >= 0.01 ? "liquidez funcional" : "liquidez reducida, susceptible a deslizamientos"})`
      : "datos parciales de relación volumen/capitalización";
  secciones.push({
    titulo: "3. Liquidez y perfil de riesgo",
    texto:
      `Ocupa el puesto #${rank ?? "N/D"} del mercado y registra ${liqTxt}. ` +
      `El índice determinístico de CriptoFaro lo califica en ${risk.color} ` +
      `(${risk.score}/8 puntos · ${risk.risk_percentage}% de riesgo visual), ` +
      `con una distancia de ${fmtPct(athPct)} respecto a su ATH (${fmtUsd(athUsd)}).`,
  });

  // Bloque 4: Cruce noticia vs técnico
  secciones.push({
    titulo: "4. Cruce del catalizador noticioso con el cuadro técnico",
    texto: (
      `Esta publicación (${article.categoria_label} · impacto ${article.nivel_impacto}) ` +
      `aporta un ${(article.tono_label || "sesgo mixto").toLowerCase()}. ` +
      `${article.como_afecta_moneda || ""} ${article.sugerencia_educativa || ""}`
    ).trim(),
  });

  return {
    activo_referencia: {
      id: coinDetails.id,
      name,
      symbol,
      image: coinDetails.image || "",
      price_usd: price,
      market_cap_rank: rank,
      risk_color: risk.color,
      risk_label: risk.label,
      risk_score: risk.score,
      risk_percentage: risk.risk_percentage,
    },
    es_referencia_mercado: !article.monedas_afectadas || article.monedas_afectadas.length === 0,
    tendencia_corto: tendenciaCorto,
    bias_corto: biasShort,
    tendencia_medio: tendenciaMedio,
    media_7d: sma7d !== null ? Number(sma7d.toFixed(8)) : null,
    soporte_7d: low7d,
    resistencia_7d: high7d,
    rango_semanal_pct: rangoSemanalPct !== null ? Number(rangoSemanalPct.toFixed(2)) : null,
    posicion_en_rango_pct: posicionRangoPct !== null ? Number(posicionRangoPct.toFixed(1)) : null,
    liquidez_diaria_pct: liqRatio !== null ? Number((liqRatio * 100).toFixed(2)) : null,
    variacion_24h: ch24,
    variacion_7d: ch7,
    variacion_30d: ch30,
    ath_usd: athUsd,
    distancia_ath_pct: athPct,
    sparkline_7d: spark,
    secciones,
    source: coinDetails.source || "CoinGecko",
    disclaimer: EDUCATIONAL_DISCLAIMER,
  };
}

/** Parsea los <item> de un RSS XML sin librerías pesadas y en tiempo lineal. */
export function parseRssXmlItems(xmlText: string, feedCfg: FeedConfig): NewsArticleInternal[] {
  if (!xmlText) return [];
  const safeXml = xmlText.length > MAX_FEED_BYTES ? xmlText.slice(0, MAX_FEED_BYTES) : xmlText;
  const lower = safeXml.toLowerCase();
  const out: NewsArticleInternal[] = [];
  let cursor = 0;

  while (out.length < MAX_ITEMS_PER_FEED) {
    const start = lower.indexOf("<item", cursor);
    if (start === -1) break;
    const nextCh = lower[start + 5];
    if (nextCh && nextCh !== ">" && nextCh !== " " && nextCh !== "\t" && nextCh !== "\n") {
      cursor = start + 5;
      continue;
    }
    const openEnd = lower.indexOf(">", start);
    if (openEnd === -1) break;
    const end = lower.indexOf("</item>", openEnd + 1);
    if (end === -1) break;
    cursor = end + 7;

    const itemBlock = safeXml.slice(openEnd + 1, end);
    const rawTitle = stripHtml(extractXmlTag(itemBlock, "title"));
    const link = decodeHtmlEntities(extractXmlTag(itemBlock, "link")).trim();
    if (!rawTitle || !link) continue;

    const rawDescHtml = extractXmlTag(itemBlock, "description");
    const rawEncodedHtml = extractXmlTag(itemBlock, "content:encoded");
    const rawDesc = stripHtml(rawDescHtml);

    const sourceTagText = stripHtml(extractXmlTag(itemBlock, "source"));
    const cleanedTitle = cleanGoogleNewsTitle(rawTitle, sourceTagText || feedCfg.name);
    const title = cleanedTitle.title;
    const finalSource = sourceTagText || cleanedTitle.source;

    let rssParagraphs = extractParagraphsFromHtml(rawEncodedHtml, 12);
    if (!rssParagraphs.length && rawDescHtml) {
      rssParagraphs = extractParagraphsFromHtml(rawDescHtml, 6);
    }

    let summary: string;
    if (rawDesc && normalizeText(rawDesc).startsWith(normalizeText(title).slice(0, 40))) {
      summary = rssParagraphs.length
        ? rssParagraphs[0].slice(0, 240) + (rssParagraphs[0].length > 240 ? "..." : "")
        : "";
    } else {
      summary = rawDesc.slice(0, 260).replace(/[ .]+$/, "") + (rawDesc.length > 260 ? "..." : "");
    }

    const leadImage = extractLeadImageFromItem(itemBlock, rawEncodedHtml || rawDescHtml);
    const pubDate = parsePubDate(extractXmlTag(itemBlock, "pubDate"));
    const analysis = analyzeNewsImpact(
      title,
      summary || (rssParagraphs.length ? rssParagraphs.slice(0, 2).join(" ").slice(0, 400) : ""),
      finalSource,
      feedCfg.default_category,
    );

    if (feedCfg.filter_relevance) {
      const blobRel = normalizeText(`${title} ${summary}`);
      const isRelevant =
        analysis.monedas_afectadas.length > 0 || CRYPTO_RELEVANCE_TERMS.some((t) => hasKeyword(blobRel, t));
      if (!isRelevant) continue;
    }

    const normKey = normalizeText(title)
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 72);
    const itemId = deterministicId14(normKey || title);

    out.push({
      id: itemId,
      title,
      summary,
      url: link,
      image: leadImage,
      source: finalSource,
      source_tier: feedCfg.source_tier,
      source_tier_label: SOURCE_TIER_LABELS[feedCfg.source_tier] || "Medio especializado",
      is_independent: feedCfg.source_tier === "independiente",
      published_at: pubDate.toISOString(),
      published_ts: pubDate.getTime() / 1000,
      time_ago: formatTimeAgo(pubDate),
      rss_paragraphs: rssParagraphs,
      has_full_rss: rssParagraphs.length >= 3,
      ...analysis,
    });
  }

  return out;
}

async function fetchSingleFeed(feedCfg: FeedConfig): Promise<NewsArticleInternal[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const resp = await fetch(feedCfg.url, {
      headers: RSS_HEADERS,
      redirect: "follow",
      signal: controller.signal,
    });
    if (!resp.ok) return [];
    const text = await resp.text();
    if (!text) return [];
    return parseRssXmlItems(text, feedCfg);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function dedupeAndSort(items: NewsArticleInternal[]): NewsArticleInternal[] {
  const deduped = new Map<string, NewsArticleInternal>();
  for (const item of items) {
    const existing = deduped.get(item.id);
    if (!existing) {
      deduped.set(item.id, item);
      continue;
    }
    const newScore =
      (item.is_independent ? 20 : 0) +
      item.rss_paragraphs.length * 3 +
      (item.image ? 2 : 0) +
      (item.summary.length > existing.summary.length ? 1 : 0);
    const oldScore =
      (existing.is_independent ? 20 : 0) + existing.rss_paragraphs.length * 3 + (existing.image ? 2 : 0);
    if (newScore > oldScore) {
      deduped.set(item.id, item);
    }
  }
  return Array.from(deduped.values()).sort((a, b) => (b.published_ts || 0) - (a.published_ts || 0));
}

/** Refresca un lote de feeds (A o B) y guarda el resultado consolidado en KV (1 escritura KV). */
export async function refreshNewsBatch(
  env: Env,
  batch: NewsBatchId,
  forceKvWrite = false,
): Promise<NewsArticleInternal[]> {
  const feeds = RSS_FEEDS.filter((f) => f.batch === batch);
  const results = await Promise.all(feeds.map((cfg) => fetchSingleFeed(cfg)));
  const merged = dedupeAndSort(results.flat());

  if (merged.length > 0) {
    const payload: StoredNewsBatch = { updated_at: Date.now(), items: merged };
    memoryBatches[batch] = payload;

    const now = Date.now();
    const canWriteKv =
      forceKvWrite || !lastKvWriteAt[batch] || now - (lastKvWriteAt[batch] || 0) >= KV_MIN_WRITE_INTERVAL_MS;

    if (env.MARKET_CACHE && canWriteKv) {
      try {
        await env.MARKET_CACHE.put(NEWS_KV_KEYS[batch], JSON.stringify(payload), {
          expirationTtl: 3600,
        });
        lastKvWriteAt[batch] = now;
      } catch {
        // Silencioso si KV está temporalmente restringido
      }
    }
    return merged;
  }

  return memoryBatches[batch]?.items || [];
}

async function readNewsBatch(
  env: Env,
  batch: NewsBatchId,
  forceRefresh: boolean,
): Promise<{ items: NewsArticleInternal[]; cached: boolean }> {
  if (!forceRefresh) {
    const mem = memoryBatches[batch];
    if (mem && mem.items.length && Date.now() - mem.updated_at < BATCH_FRESH_MS) {
      return { items: mem.items, cached: true };
    }
    if (env.MARKET_CACHE) {
      try {
        const kvData = await env.MARKET_CACHE.get<StoredNewsBatch>(NEWS_KV_KEYS[batch], "json");
        if (kvData && Array.isArray(kvData.items) && kvData.items.length) {
          memoryBatches[batch] = kvData;
          if (Date.now() - (kvData.updated_at || 0) < BATCH_FRESH_MS * 3) {
            return { items: kvData.items, cached: true };
          }
        }
      } catch {
        // Fallback a fetch en vivo
      }
    }
  }

  const fresh = await refreshNewsBatch(env, batch, false);
  if (fresh.length) {
    return { items: fresh, cached: false };
  }
  return { items: memoryBatches[batch]?.items || [], cached: true };
}

export async function getAllNews(
  env: Env,
  forceRefresh = false,
): Promise<{ items: NewsArticleInternal[]; cached: boolean }> {
  const [batchA, batchB] = await Promise.all([
    readNewsBatch(env, "a", forceRefresh),
    readNewsBatch(env, "b", forceRefresh),
  ]);

  const now = new Date();
  const merged = dedupeAndSort([...batchA.items, ...batchB.items]).map((item) => ({
    ...item,
    time_ago: formatTimeAgo(new Date(item.published_at), now),
  }));

  return {
    items: merged,
    cached: batchA.cached && batchB.cached,
  };
}

function toPublicNewsItem(item: NewsArticleInternal): NewsArticlePublic {
  const { rss_paragraphs: _omit, ...rest } = item;
  return rest;
}

export async function getFilteredNews(
  env: Env,
  options: {
    categoria?: string;
    moneda?: string | null;
    limite?: number;
    forceRefresh?: boolean;
  } = {},
): Promise<{
  items: NewsArticlePublic[];
  count: number;
  total_available: number;
  counts: {
    todas: number;
    cripto: number;
    politica: number;
    evento: number;
    independientes: number;
    alto_impacto: number;
  };
  sources_count: number;
  cached: boolean;
  disclaimer: string;
}> {
  const { items: allItems, cached } = await getAllNews(env, Boolean(options.forceRefresh));

  const counts = {
    todas: allItems.length,
    cripto: allItems.filter((i) => i.categoria === "cripto").length,
    politica: allItems.filter((i) => i.categoria === "politica" || i.is_political).length,
    evento: allItems.filter((i) => i.categoria === "evento" || i.is_event).length,
    independientes: allItems.filter((i) => i.is_independent).length,
    alto_impacto: allItems.filter((i) => i.nivel_impacto === "ALTO").length,
  };

  const catNorm = normalizeText(options.categoria || "todas");
  let filtered = allItems;
  if (catNorm === "cripto") {
    filtered = filtered.filter((i) => i.categoria === "cripto");
  } else if (catNorm === "politica") {
    filtered = filtered.filter((i) => i.categoria === "politica" || i.is_political);
  } else if (catNorm === "evento" || catNorm === "eventos") {
    filtered = filtered.filter((i) => i.categoria === "evento" || i.is_event);
  } else if (catNorm === "independiente" || catNorm === "independientes") {
    filtered = filtered.filter((i) => i.is_independent);
  } else if (catNorm === "alto" || catNorm === "alto_impacto") {
    filtered = filtered.filter((i) => i.nivel_impacto === "ALTO");
  }

  if (options.moneda && options.moneda.trim()) {
    const coinQ = normalizeText(options.moneda.trim());
    const matches = filtered.filter(
      (i) =>
        i.monedas_afectadas.some(
          (c) =>
            normalizeText(c.id).includes(coinQ) ||
            normalizeText(c.name).includes(coinQ) ||
            normalizeText(c.symbol) === coinQ,
        ) || normalizeText(i.title).includes(coinQ),
    );
    if (matches.length > 0) {
      filtered = matches;
    }
  }

  const safeLimit = Math.max(1, Math.min(options.limite ?? 60, 100));
  const sourcesSet = new Set(allItems.map((i) => i.source).filter(Boolean));

  return {
    items: filtered.slice(0, safeLimit).map(toPublicNewsItem),
    count: Math.min(filtered.length, safeLimit),
    total_available: filtered.length,
    counts,
    sources_count: sourcesSet.size,
    cached,
    disclaimer: EDUCATIONAL_DISCLAIMER,
  };
}

/** Lee y cachea párrafos completos en Cloudflare Cache API (0 escrituras KV). */
async function fetchLiveArticleParagraphs(url: string): Promise<string[]> {
  if (!url || url.includes("news.google.com/rss/articles")) return [];

  const cacheReq = new Request(`https://cache.criptofaro.internal/article:v1:${encodeURIComponent(url)}`);
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (cache) {
      const hit = await cache.match(cacheReq);
      if (hit) {
        const cached = (await hit.json()) as string[];
        if (Array.isArray(cached) && cached.length) return cached;
      }
    }
  } catch {
    // Silencioso fuera de Workers
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch(url, {
      headers: RSS_HEADERS,
      redirect: "follow",
      signal: controller.signal,
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const paragraphs = extractParagraphsFromHtml(html, 16);
    if (paragraphs.length) {
      try {
        const cache = (caches as unknown as { default?: Cache }).default;
        if (cache) {
          await cache.put(
            cacheReq,
            new Response(JSON.stringify(paragraphs), {
              headers: {
                "Content-Type": "application/json",
                "Cache-Control": "public, max-age=900",
              },
            }),
          );
        }
      } catch {
        // Silencioso
      }
    }
    return paragraphs;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function getArticleDetail(
  env: Env,
  newsId: string,
): Promise<
  | (NewsArticlePublic & {
      body_paragraphs: string[];
      full_text_source: "rss_completo" | "articulo_completo" | "resumen";
      analisis_tecnico: TechnicalAnalysisPayload | null;
      disclaimer: string;
    })
  | null
> {
  const { items: allItems } = await getAllNews(env, false);
  const target = allItems.find((item) => item.id === newsId);
  if (!target) return null;

  let paragraphs = [...(target.rss_paragraphs || [])];
  let fullTextSource: "rss_completo" | "articulo_completo" | "resumen" =
    paragraphs.length >= 3 ? "rss_completo" : "resumen";

  if (paragraphs.length < 3) {
    const liveParagraphs = await fetchLiveArticleParagraphs(target.url);
    if (liveParagraphs.length >= 2) {
      paragraphs = liveParagraphs;
      fullTextSource = "articulo_completo";
    }
  }

  if (!paragraphs.length && target.summary) {
    paragraphs = [target.summary];
  }

  let analisisTecnico: TechnicalAnalysisPayload | null = null;
  const refCoinId = target.monedas_afectadas.length > 0 ? target.monedas_afectadas[0].id : "bitcoin";
  try {
    const [res] = await getMultipleCoinsDetails(env, [refCoinId]);
    if (res?.details) {
      analisisTecnico = buildTechnicalAnalysis(target, res.details);
    }
  } catch {
    analisisTecnico = null;
  }

  return {
    ...toPublicNewsItem(target),
    body_paragraphs: paragraphs,
    full_text_source: fullTextSource,
    analisis_tecnico: analisisTecnico,
    disclaimer: EDUCATIONAL_DISCLAIMER,
  };
}

export async function getCryptoEventsNotifications(
  env: Env,
  limite = 15,
  forceRefresh = false,
): Promise<{
  events: Array<{
    id: string;
    title: string;
    event_type: string;
    categoria: "cripto" | "politica" | "evento";
    categoria_label: string;
    nivel_impacto: "ALTO" | "MEDIO" | "BAJO";
    tono_impacto: "POSITIVO" | "NEGATIVO" | "MIXTO";
    tono_label: string;
    scope: string;
    monedas_afectadas: MentionedCoin[];
    como_afecta_mercado: string;
    sugerencia_educativa: string;
    source: string;
    url: string;
    published_at: string;
    time_ago: string;
    notification_body: string;
  }>;
  count: number;
  latest_id: string | null;
  cached: boolean;
  disclaimer: string;
}> {
  const { items: allItems, cached } = await getAllNews(env, forceRefresh);

  let candidates = allItems.filter((i) => i.is_event || i.is_political || i.nivel_impacto === "ALTO");
  if (candidates.length < 8) {
    candidates = allItems.slice(0, 15);
  }

  candidates = [...candidates].sort((a, b) => {
    const scoreA = (a.published_ts || 0) + (a.nivel_impacto === "ALTO" ? 7200 : 0);
    const scoreB = (b.published_ts || 0) + (b.nivel_impacto === "ALTO" ? 7200 : 0);
    return scoreB - scoreA;
  });

  const safeLimit = Math.max(1, Math.min(limite, 25));
  const notifications = candidates.slice(0, safeLimit).map((item) => {
    const coinNames = item.monedas_afectadas
      .slice(0, 3)
      .map((c) => c.symbol)
      .join(", ");
    const scope = coinNames || "Mercado cripto";
    return {
      id: item.id,
      title: item.title,
      event_type: item.event_type,
      categoria: item.categoria,
      categoria_label: item.categoria_label,
      nivel_impacto: item.nivel_impacto,
      tono_impacto: item.tono_impacto,
      tono_label: item.tono_label,
      scope,
      monedas_afectadas: item.monedas_afectadas,
      como_afecta_mercado: item.como_afecta_mercado,
      sugerencia_educativa: item.sugerencia_educativa,
      source: item.source,
      url: item.url,
      published_at: item.published_at,
      time_ago: item.time_ago,
      notification_body: `[${item.categoria_label} · ${scope}] ${item.sugerencia_educativa}`,
    };
  });

  return {
    events: notifications,
    count: notifications.length,
    latest_id: notifications[0]?.id ?? null,
    cached,
    disclaimer: EDUCATIONAL_DISCLAIMER,
  };
}
