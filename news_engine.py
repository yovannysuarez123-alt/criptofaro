"""Motor profesional en vivo de Noticias Cripto, Política/Macro, Eventos y Análisis Técnico.

Agrega 8 fuentes RSS reales en español (sin API keys), extrae el cuerpo completo
de las noticias cuando está disponible (vía RSS content:encoded o lectura en vivo)
y construye al final de cada artículo un Análisis Técnico estructurado con datos
reales de mercado (tendencia, media móvil 7d, soporte/resistencia 7d, liquidez y
perfil de riesgo), manteniendo un tono serio, claro y sin asesoría financiera.
"""

from __future__ import annotations

import asyncio
import email.utils
import hashlib
import html
import re
import time
import unicodedata
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any, Optional

import httpx

from risk_engine import EDUCATIONAL_DISCLAIMER, evaluate_risk

NEWS_CACHE_TTL_SECONDS = 300  # 5 minutos
ARTICLE_CACHE_TTL_SECONDS = 900  # 15 minutos
NS_CONTENT_ENCODED = "{http://purl.org/rss/1.0/modules/content/}encoded"
NS_MEDIA_CONTENT = "{http://search.yahoo.com/mrss/}content"

RSS_FEEDS: list[dict[str, str]] = [
    # --- Fuentes independientes especializadas en cripto, finanzas y macro ---
    {
        "name": "CriptoInforme",
        "url": "https://www.criptoinforme.com/feed/",
        "default_category": "cripto",
        "source_tier": "independiente",
    },
    {
        "name": "Crypto-Economy ES",
        "url": "https://crypto-economy.com/es/feed/",
        "default_category": "cripto",
        "source_tier": "independiente",
    },
    {
        "name": "CriptoPasion",
        "url": "https://criptopasion.com/feed/",
        "default_category": "cripto",
        "source_tier": "independiente",
    },
    {
        "name": "DiarioBitcoin",
        "url": "https://www.diariobitcoin.com/feed/",
        "default_category": "cripto",
        "source_tier": "independiente",
        "filter_relevance": "true",
    },
    {
        "name": "Bitfinanzas",
        "url": "https://bitfinanzas.com/feed/",
        "default_category": "cripto",
        "source_tier": "independiente",
        "filter_relevance": "true",
    },
    {
        "name": "CriptoTendencia",
        "url": "https://criptotendencia.com/feed/",
        "default_category": "cripto",
        "source_tier": "independiente",
        "filter_relevance": "true",
    },
    {
        "name": "Territorio Bitcoin",
        "url": "https://www.territoriobitcoin.com/feed/",
        "default_category": "cripto",
        "source_tier": "independiente",
    },
    {
        "name": "Decrypt ES",
        "url": "https://decrypt.co/es/feed",
        "default_category": "cripto",
        "source_tier": "independiente",
    },
    {
        "name": "Observatorio Blockchain",
        "url": "https://observatorioblockchain.com/feed/",
        "default_category": "cripto",
        "source_tier": "independiente",
        "filter_relevance": "true",
    },
    {
        "name": "DW Economía ES",
        "url": "https://rss.dw.com/xml/rss-sp-eco",
        "default_category": "politica",
        "source_tier": "independiente",
        "filter_relevance": "true",
    },
    # --- Medios especializados de referencia ---
    {
        "name": "Cointelegraph ES",
        "url": "https://es.cointelegraph.com/rss",
        "default_category": "cripto",
        "source_tier": "medio",
    },
    {
        "name": "BeInCrypto ES",
        "url": "https://es.beincrypto.com/feed/",
        "default_category": "cripto",
        "source_tier": "medio",
    },
    {
        "name": "CriptoNoticias",
        "url": "https://www.criptonoticias.com/feed/",
        "default_category": "cripto",
        "source_tier": "medio",
    },
    {
        "name": "Investing Cripto ES",
        "url": "https://es.investing.com/rss/news_301.rss",
        "default_category": "cripto",
        "source_tier": "medio",
    },
    {
        "name": "Investing Macro ES",
        "url": "https://es.investing.com/rss/news_14.rss",
        "default_category": "politica",
        "source_tier": "medio",
        "filter_relevance": "true",
    },
    # --- Agregadores temáticos en español ---
    {
        "name": "Google News · Política y Regulación",
        "url": (
            "https://news.google.com/rss/search?"
            "q=(Reserva+Federal+OR+Casa+Blanca+OR+SEC+OR+aranceles+OR+regulacion+OR+banco+central)"
            "+(criptomonedas+OR+bitcoin)&hl=es-419&gl=US&ceid=US:es-419"
        ),
        "default_category": "politica",
        "source_tier": "agregador",
    },
    {
        "name": "Google News · Macroeconomía",
        "url": (
            "https://news.google.com/rss/search?"
            "q=(Reserva+Federal+OR+inflacion+EEUU+OR+tasas+interes+OR+aranceles+OR+geopolitica)"
            "+(mercados+OR+bitcoin)&hl=es-419&gl=US&ceid=US:es-419"
        ),
        "default_category": "politica",
        "source_tier": "agregador",
    },
    {
        "name": "Google News · Eventos Cripto",
        "url": (
            "https://news.google.com/rss/search?"
            "q=(ETF+bitcoin+OR+tasa+Fed+OR+actualizacion+Ethereum+OR+ley+cripto+OR+cumbre+cripto+OR+halving)"
            "&hl=es-419&gl=US&ceid=US:es-419"
        ),
        "default_category": "evento",
        "source_tier": "agregador",
    },
    {
        "name": "Google News · Mercado Cripto",
        "url": (
            "https://news.google.com/rss/search?"
            "q=criptomonedas+OR+bitcoin+OR+ethereum+OR+solana+OR+xrp&hl=es-419&gl=US&ceid=US:es-419"
        ),
        "default_category": "cripto",
        "source_tier": "agregador",
    },
]

_SOURCE_TIER_LABELS: dict[str, str] = {
    "independiente": "Fuente independiente",
    "medio": "Medio especializado",
    "agregador": "Prensa y macro",
}

# Catálogo amplio de 30 criptomonedas detectables (tickers ambiguos en español se evalúan en mayúsculas)
COIN_PATTERNS: list[dict[str, Any]] = [
    {"id": "bitcoin", "name": "Bitcoin", "symbol": "BTC", "keywords": [r"\bbitcoin\b", r"\bbtc\b"]},
    {"id": "ethereum", "name": "Ethereum", "symbol": "ETH", "keywords": [r"\bethereum\b", r"\bether\b", r"\beth\b"]},
    {"id": "solana", "name": "Solana", "symbol": "SOL", "keywords": [r"\bsolana\b"], "case_tickers": [r"\bSOL\b", r"\$SOL\b"]},
    {"id": "ripple", "name": "XRP", "symbol": "XRP", "keywords": [r"\bxrp\b", r"\bripple\b"]},
    {"id": "binancecoin", "name": "BNB", "symbol": "BNB", "keywords": [r"\bbnb\b", r"\bbinance\b"]},
    {"id": "dogecoin", "name": "Dogecoin", "symbol": "DOGE", "keywords": [r"\bdogecoin\b", r"\bdoge\b"]},
    {"id": "cardano", "name": "Cardano", "symbol": "ADA", "keywords": [r"\bcardano\b"], "case_tickers": [r"\bADA\b", r"\$ADA\b"]},
    {"id": "tron", "name": "TRON", "symbol": "TRX", "keywords": [r"\btrx\b"], "case_tickers": [r"\bTRON\b", r"\bTRX\b"]},
    {"id": "chainlink", "name": "Chainlink", "symbol": "LINK", "keywords": [r"\bchainlink\b"], "case_tickers": [r"\bLINK\b", r"\$LINK\b"]},
    {"id": "avalanche-2", "name": "Avalanche", "symbol": "AVAX", "keywords": [r"\bavalanche\b", r"\bavax\b"]},
    {"id": "shiba-inu", "name": "Shiba Inu", "symbol": "SHIB", "keywords": [r"\bshiba\b", r"\bshib\b"]},
    {"id": "the-open-network", "name": "Toncoin", "symbol": "TON", "keywords": [r"\btoncoin\b"], "case_tickers": [r"\bTON\b", r"\$TON\b"]},
    {"id": "sui", "name": "Sui", "symbol": "SUI", "keywords": [r"\bsui network\b"], "case_tickers": [r"\bSUI\b", r"\$SUI\b"]},
    {"id": "polkadot", "name": "Polkadot", "symbol": "DOT", "keywords": [r"\bpolkadot\b"], "case_tickers": [r"\bDOT\b", r"\$DOT\b"]},
    {"id": "litecoin", "name": "Litecoin", "symbol": "LTC", "keywords": [r"\blitecoin\b", r"\bltc\b"]},
    {"id": "stellar", "name": "Stellar", "symbol": "XLM", "keywords": [r"\bstellar\b", r"\bxlm\b"]},
    {"id": "hedera-hashgraph", "name": "Hedera", "symbol": "HBAR", "keywords": [r"\bhedera\b", r"\bhbar\b"]},
    {"id": "uniswap", "name": "Uniswap", "symbol": "UNI", "keywords": [r"\buniswap\b"], "case_tickers": [r"\bUNI\b", r"\$UNI\b"]},
    {"id": "pepe", "name": "Pepe", "symbol": "PEPE", "keywords": [r"\bmemecoin"], "case_tickers": [r"\bPEPE\b", r"\$PEPE\b"]},
    {"id": "arbitrum", "name": "Arbitrum", "symbol": "ARB", "keywords": [r"\barbitrum\b"], "case_tickers": [r"\bARB\b", r"\$ARB\b"]},
    {"id": "optimism", "name": "Optimism", "symbol": "OP", "keywords": [r"\boptimism\b"], "case_tickers": [r"\bOP\b", r"\$OP\b"]},
    {"id": "aptos", "name": "Aptos", "symbol": "APT", "keywords": [r"\baptos\b"], "case_tickers": [r"\bAPT\b", r"\$APT\b"]},
    {"id": "near", "name": "NEAR Protocol", "symbol": "NEAR", "keywords": [r"\bnear protocol\b"], "case_tickers": [r"\bNEAR\b", r"\$NEAR\b"]},
    {"id": "aave", "name": "Aave", "symbol": "AAVE", "keywords": [r"\baave\b"]},
    {"id": "zcash", "name": "Zcash", "symbol": "ZEC", "keywords": [r"\bzcash\b", r"\bzec\b"]},
    {"id": "starknet", "name": "Starknet", "symbol": "STRK", "keywords": [r"\bstarknet\b", r"\bstrk\b"]},
    {"id": "bitcoin-cash", "name": "Bitcoin Cash", "symbol": "BCH", "keywords": [r"\bbitcoin cash\b", r"\bbch\b"]},
    {"id": "tether", "name": "Tether", "symbol": "USDT", "keywords": [r"\btether\b", r"\busdt\b"]},
    {"id": "usd-coin", "name": "USD Coin", "symbol": "USDC", "keywords": [r"\busdc\b"]},
    {"id": "matic-network", "name": "Polygon", "symbol": "POL", "keywords": [r"\bpolygon\b", r"\bmatic\b"]},
]

POLITICAL_MACRO_KEYWORDS: tuple[str, ...] = (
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
)

EVENT_KEYWORDS: tuple[str, ...] = (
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
)

POSITIVE_KEYWORDS: tuple[str, ...] = (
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
)

NEGATIVE_KEYWORDS: tuple[str, ...] = (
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
)

HIGH_IMPACT_KEYWORDS: tuple[str, ...] = (
    "reserva federal",
    "fed",
    "casa blanca",
    "pentagono",
    "sec",
    "etf",
    "tasa",
    "tasas",
    "inflacion",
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
)

_BOILERPLATE_MARKERS: tuple[str, ...] = (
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
)


def _has_keyword(norm_text: str, keyword: str) -> bool:
    """Usa límites de palabra para siglas/palabras cortas y evita falsos positivos (ej. 'sec' en 'sector')."""
    kw = keyword.strip()
    if len(kw) <= 4 and " " not in kw:
        return bool(re.search(rf"\b{re.escape(kw)}\b", norm_text))
    return kw in norm_text


def _count_keyword_hits(norm_text: str, keywords: tuple[str, ...]) -> int:
    return sum(1 for kw in keywords if _has_keyword(norm_text, kw))


def _normalize(text: str) -> str:
    cleaned = unicodedata.normalize("NFKD", (text or "").lower())
    return "".join(ch for ch in cleaned if not unicodedata.combining(ch))


def _strip_html(raw: str) -> str:
    if not raw:
        return ""
    unescaped = html.unescape(raw)
    cleaned = re.sub(r"<(script|style|noscript)[^>]*>.*?</\1>", " ", unescaped, flags=re.S | re.I)
    no_tags = re.sub(r"<[^>]+>", " ", cleaned)
    return " ".join(no_tags.split()).strip()


def _extract_paragraphs_from_html(raw_html: str, max_paragraphs: int = 18) -> list[str]:
    """Extrae párrafos legibles y limpios desde HTML (content:encoded o página de artículo)."""
    if not raw_html:
        return []
    cleaned = re.sub(
        r"<(script|style|noscript|nav|footer|header|aside|form)[^>]*>.*?</\1>",
        " ",
        raw_html,
        flags=re.S | re.I,
    )
    cleaned = re.sub(
        r'<blockquote\b[^>]*twitter-tweet[^>]*>.*?</blockquote>',
        " ",
        cleaned,
        flags=re.S | re.I,
    )

    # Priorizar <article> si existe
    article_match = re.search(r"<article\b[^>]*>(.*?)</article>", cleaned, flags=re.S | re.I)
    scope = article_match.group(1) if article_match else cleaned

    raw_ps = re.findall(r"<p\b[^>]*>(.*?)</p>", scope, flags=re.S | re.I)
    paragraphs: list[str] = []
    seen: set[str] = set()
    for raw_p in raw_ps:
        text = _strip_html(raw_p)
        if len(text) < 48:
            continue
        norm_p = _normalize(text)
        if any(marker in norm_p for marker in _BOILERPLATE_MARKERS):
            continue
        key = norm_p[:60]
        if key in seen:
            continue
        seen.add(key)
        paragraphs.append(text)
        if len(paragraphs) >= max_paragraphs:
            break
    return paragraphs


def _extract_lead_image(item_el: ET.Element, raw_html: str) -> str:
    media = item_el.find(NS_MEDIA_CONTENT)
    if media is not None and media.attrib.get("url"):
        return media.attrib["url"]
    enc = item_el.find("enclosure")
    if enc is not None and enc.attrib.get("url") and "image" in (enc.attrib.get("type") or "image"):
        return enc.attrib["url"]
    if raw_html:
        m = re.search(r'<img[^>]+src=["\'](https?://[^"\']+)["\']', raw_html, re.I)
        if m:
            return m.group(1)
    return ""


def _parse_pubdate(raw_date: Optional[str]) -> datetime:
    if not raw_date:
        return datetime.now(timezone.utc)
    try:
        dt = email.utils.parsedate_to_datetime(raw_date)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return datetime.now(timezone.utc)


def _format_time_ago(dt: datetime, now: Optional[datetime] = None) -> str:
    ref = now or datetime.now(timezone.utc)
    diff_sec = max(0, int((ref - dt).total_seconds()))
    if diff_sec < 60:
        return "Hace instantes"
    minutes = diff_sec // 60
    if minutes < 60:
        return f"Hace {minutes} min"
    hours = minutes // 60
    if hours < 24:
        return f"Hace {hours} h"
    days = hours // 24
    if days == 1:
        return "Hace 1 día"
    if days < 30:
        return f"Hace {days} días"
    return dt.strftime("%d/%m/%Y")


def _fmt_usd(val: Optional[float]) -> str:
    if val is None:
        return "N/D"
    if val >= 1:
        return f"${val:,.2f}"
    if val >= 0.01:
        return f"${val:.4f}"
    if val >= 0.0001:
        return f"${val:.6f}"
    return f"${val:.8f}"


def _fmt_pct(val: Optional[float]) -> str:
    if val is None:
        return "N/D"
    sign = "+" if val > 0 else ""
    return f"{sign}{val:.1f}%"


def detect_mentioned_coins(text: str) -> list[dict[str, str]]:
    """Identifica las criptomonedas mencionadas evitando falsos positivos con palabras comunes."""
    raw = text or ""
    norm = _normalize(raw)
    found: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    for coin in COIN_PATTERNS:
        matched = any(re.search(pattern, norm) for pattern in coin.get("keywords", []))
        if not matched and coin.get("case_tickers"):
            matched = any(re.search(pattern, raw) for pattern in coin["case_tickers"])
        if matched and coin["id"] not in seen_ids:
            seen_ids.add(coin["id"])
            found.append(
                {
                    "id": coin["id"],
                    "name": coin["name"],
                    "symbol": coin["symbol"],
                }
            )
    return found[:4]


def analyze_news_impact(
    title: str,
    summary: str = "",
    source: str = "Medio especializado",
    default_category: str = "cripto",
) -> dict[str, Any]:
    """Analiza de forma determinística el impacto de una noticia en el activo y el mercado.

    Tono serio, claro y ejecutivo; estrictamente informativo y sin asesoría financiera.
    """
    combined_raw = f"{title}. {summary}".strip()
    norm = _normalize(combined_raw)

    coins = detect_mentioned_coins(combined_raw)
    is_political = any(_has_keyword(norm, kw) for kw in POLITICAL_MACRO_KEYWORDS)
    is_event = default_category == "evento" or any(_has_keyword(norm, kw) for kw in EVENT_KEYWORDS)

    if is_political:
        categoria = "politica"
        categoria_label = "Política y Macro"
    elif is_event:
        categoria = "evento"
        categoria_label = "Evento de Mercado"
    else:
        categoria = "cripto"
        categoria_label = "Mercado Cripto"

    pos_hits = _count_keyword_hits(norm, POSITIVE_KEYWORDS)
    neg_hits = _count_keyword_hits(norm, NEGATIVE_KEYWORDS)

    if pos_hits > neg_hits and pos_hits >= 1:
        tono_impacto = "POSITIVO"
        tono_label = "Sesgo constructivo"
    elif neg_hits > pos_hits and neg_hits >= 1:
        tono_impacto = "NEGATIVO"
        tono_label = "Sesgo de cautela"
    else:
        tono_impacto = "MIXTO"
        tono_label = "Sesgo mixto / volatilidad"

    high_hits = _count_keyword_hits(norm, HIGH_IMPACT_KEYWORDS)
    if high_hits >= 1 or (is_political and (pos_hits + neg_hits) >= 1):
        nivel_impacto = "ALTO"
    elif coins or (pos_hits + neg_hits) >= 1:
        nivel_impacto = "MEDIO"
    else:
        nivel_impacto = "BAJO"

    if any(_has_keyword(norm, kw) for kw in ("hack", "hackeo", "robo", "estafa", "fraude", "perdidas record", "amenaza")):
        event_type = "Seguridad e Infraestructura"
    elif any(_has_keyword(norm, kw) for kw in ("reserva federal", "fed", "tasa", "tasas", "inflacion", "ipc", "banco central", "arancel")):
        event_type = "Política Monetaria y Macro"
    elif any(_has_keyword(norm, kw) for kw in ("casa blanca", "gobierno", "senado", "congreso", "sec", "regulacion", "ley", "sancion", "prohibicion", "trump", "onu", "pentagono", "guerra")):
        event_type = "Regulación y Geopolítica"
    elif any(_has_keyword(norm, kw) for kw in ("etf", "institucional", "liquidacion", "liquidaciones")):
        event_type = "Flujos y Derivados"
    elif any(_has_keyword(norm, kw) for kw in ("actualizacion", "upgrade", "fork", "halving", "red", "blockchain")):
        event_type = "Tecnología de Red"
    else:
        event_type = "Actualidad de Mercado"

    # 1. Impacto directo en el activo
    if coins:
        main_coin = coins[0]
        coin_label = f"{main_coin['name']} ({main_coin['symbol']})"
        extra = (
            f" con repercusión secundaria en {', '.join(c['name'] for c in coins[1:3])}"
            if len(coins) > 1
            else ""
        )
        if tono_impacto == "POSITIVO":
            como_afecta_moneda = (
                f"En {coin_label}{extra}, el catalizador refuerza el interés y los flujos de corto plazo, "
                "aunque las expansiones aceleradas suelen experimentar tomas de liquidez si el volumen no acompaña."
            )
        elif tono_impacto == "NEGATIVO":
            como_afecta_moneda = (
                f"En {coin_label}{extra}, este escenario introduce presión bajista y salidas tácticas, "
                "incrementando la probabilidad de barridos de liquidez y mayor rango intradía."
            )
        else:
            como_afecta_moneda = (
                f"En {coin_label}{extra}, la noticia mantiene posiciones divididas en el mercado, "
                "generando rangos más amplios y cambios rápidos de dirección hasta confirmarse nuevos datos."
            )
    else:
        if is_political:
            como_afecta_moneda = (
                "Sin señalar un token puntual, los factores políticos y macroeconómicos impactan primero "
                "en Bitcoin (BTC) y Ethereum (ETH), que concentran la mayor liquidez institucional del sector."
            )
        else:
            como_afecta_moneda = (
                "Impacta a los activos ligados al segmento mencionado; los proyectos de menor capitalización "
                "tienden a amplificar los movimientos porcentuales respecto a los activos principales."
            )

    # 2. Impacto en el mercado general
    if event_type == "Política Monetaria y Macro":
        como_afecta_mercado = (
            "A nivel global, las decisiones sobre tasas de interés, inflación o aranceles alteran el costo "
            "del capital y el apetito por activos de riesgo: un entorno monetario restrictivo suele presionar "
            "al conjunto del mercado cripto, mientras que señales de distensión favorecen la liquidez."
        )
    elif event_type == "Regulación y Geopolítica":
        como_afecta_mercado = (
            "En el mercado general, la claridad regulatoria y la estabilidad geopolítica condicionan "
            "la entrada de capital institucional. Conflictos, sanciones o incertidumbre normativa elevan "
            "la volatilidad transversal en todo el ecosistema."
        )
    elif event_type == "Seguridad e Infraestructura":
        como_afecta_mercado = (
            "Los incidentes de seguridad o vulnerabilidades drenan confianza de forma inmediata y "
            "suelen provocar rotaciones defensivas hacia activos de mayor capitalización y liquidez."
        )
    elif tono_impacto == "POSITIVO":
        como_afecta_mercado = (
            "En el conjunto del mercado, noticias constructivas de adopción o flujos institucionales "
            "mejoran el sentimiento agregado y suelen impulsar la rotación hacia altcoins líderes."
        )
    elif tono_impacto == "NEGATIVO":
        como_afecta_mercado = (
            "En el mercado general, los episodios de aversión al riesgo suelen correlacionar al alza "
            "a casi todos los activos: cuando Bitcoin retrocede con fuerza, las monedas medianas y emergentes "
            "tienden a registrar caídas proporcionalmente mayores."
        )
    else:
        como_afecta_mercado = (
            "En el mercado general, este tipo de desarrollo mantiene la liquidez a la espera de confirmación, "
            "con movimientos selectivos según la fortaleza relativa de cada activo."
        )

    # 3. Enfoque de seguimiento (determinístico y estrictamente informativo)
    if event_type == "Seguridad e Infraestructura":
        sugerencia_educativa = (
            "Enfoque de seguimiento: verifica el impacto real sobre la liquidez del activo afectado, "
            "confirma comunicados oficiales del protocolo y revisa su índice de riesgo antes de sacar conclusiones."
        )
    elif is_political:
        sugerencia_educativa = (
            "Enfoque de seguimiento: los anuncios políticos y macro generan picos de volatilidad inmediata "
            "que a menudo se corrigen en 24–48 horas. Contrasta la reacción en el gráfico de 7 días y el volumen diario."
        )
    elif tono_impacto == "POSITIVO":
        sugerencia_educativa = (
            "Enfoque de seguimiento: evalúa si el impulso del titular está respaldado por volumen real "
            "y observa qué tan cerca se encuentra el precio de su resistencia semanal y de su máximo histórico (ATH)."
        )
    elif tono_impacto == "NEGATIVO":
        sugerencia_educativa = (
            "Enfoque de seguimiento: distingue entre un retroceso técnico de corto plazo y un deterioro "
            "estructural revisando el soporte semanal, la liquidez diaria y la variación acumulada a 30 días."
        )
    else:
        sugerencia_educativa = (
            "Enfoque de seguimiento: revisa la ficha técnica del activo involucrado para evaluar "
            "su tendencia de 7 y 30 días junto con el nivel actual de volatilidad."
        )

    return {
        "categoria": categoria,
        "categoria_label": categoria_label,
        "event_type": event_type,
        "tono_impacto": tono_impacto,
        "tono_label": tono_label,
        "nivel_impacto": nivel_impacto,
        "monedas_afectadas": coins,
        "como_afecta_moneda": como_afecta_moneda,
        "como_afecta_mercado": como_afecta_mercado,
        "sugerencia_educativa": sugerencia_educativa,
        "is_political": is_political,
        "is_event": is_event or nivel_impacto == "ALTO",
    }


def build_technical_analysis(
    article: dict[str, Any],
    coin_details: dict[str, Any],
) -> dict[str, Any]:
    """Construye un análisis técnico estructurado y serio usando datos reales del mercado."""
    risk = evaluate_risk(
        market_cap_rank=coin_details.get("market_cap_rank"),
        price_change_percentage_24h=coin_details.get("price_change_percentage_24h"),
        price_change_percentage_30d=coin_details.get("price_change_percentage_30d"),
        total_volume_usd=coin_details.get("total_volume_usd"),
        market_cap_usd=coin_details.get("market_cap_usd"),
        ath_change_percentage=coin_details.get("ath_change_percentage"),
        coin_name=coin_details.get("name") or "Activo",
    )

    name = coin_details.get("name") or "Bitcoin"
    symbol = coin_details.get("symbol") or "BTC"
    price = coin_details.get("price_usd")
    ch24 = coin_details.get("price_change_percentage_24h")
    ch7 = coin_details.get("price_change_percentage_7d")
    ch30 = coin_details.get("price_change_percentage_30d")
    spark = coin_details.get("sparkline_7d") or []
    low_7d = coin_details.get("low_7d_usd")
    high_7d = coin_details.get("high_7d_usd")
    ath_usd = coin_details.get("ath_usd")
    ath_pct = coin_details.get("ath_change_percentage")
    liq_ratio = risk.get("liquidity_ratio")
    rank = coin_details.get("market_cap_rank")

    if spark and (low_7d is None or high_7d is None):
        low_7d = min(spark)
        high_7d = max(spark)

    sma_7d: Optional[float] = (sum(spark) / len(spark)) if len(spark) >= 2 else None
    rango_semanal_pct: Optional[float] = None
    posicion_rango_pct: Optional[float] = None
    if low_7d and high_7d and low_7d > 0 and high_7d > low_7d:
        rango_semanal_pct = ((high_7d - low_7d) / low_7d) * 100.0
        if price is not None:
            posicion_rango_pct = max(0.0, min(100.0, ((price - low_7d) / (high_7d - low_7d)) * 100.0))

    # Estructura de tendencia de corto plazo (SMA 7d + cambio 7d)
    if price is not None and sma_7d is not None:
        diff_sma_pct = ((price - sma_7d) / sma_7d) * 100.0
        if diff_sma_pct >= 1.5 and (ch7 or 0) >= 0:
            tendencia_corto = "Estructura alcista sobre media móvil 7d"
            bias_short = "positivo"
        elif diff_sma_pct <= -1.5 and (ch7 or 0) <= 0:
            tendencia_corto = "Presión bajista bajo media móvil 7d"
            bias_short = "negativo"
        else:
            tendencia_corto = "Consolidación en torno a la media 7d"
            bias_short = "neutral"
    elif ch7 is not None:
        if ch7 >= 3.0:
            tendencia_corto = "Impulso alcista semanal"
            bias_short = "positivo"
        elif ch7 <= -3.0:
            tendencia_corto = "Debilidad semanal"
            bias_short = "negativo"
        else:
            tendencia_corto = "Rango lateral semanal"
            bias_short = "neutral"
    else:
        tendencia_corto = "Sin serie semanal completa"
        bias_short = "neutral"

    # Tendencia de mediano plazo (30d)
    if ch30 is None:
        tendencia_medio = "Sin historial mensual suficiente"
    elif ch30 >= 10:
        tendencia_medio = f"Tendencia mensual alcista ({_fmt_pct(ch30)})"
    elif ch30 <= -10:
        tendencia_medio = f"Tendencia mensual correctiva ({_fmt_pct(ch30)})"
    else:
        tendencia_medio = f"Comportamiento mensual equilibrado ({_fmt_pct(ch30)})"

    # Explicación técnica por bloques claros y profesionales
    secciones: list[dict[str, str]] = []

    # Bloque 1: Estructura y Momentum
    sma_clause = (
        f" Frente a su media móvil simple de 7 días ({_fmt_usd(sma_7d)}), el precio actual "
        f"({_fmt_usd(price)}) se sitúa {'por encima' if price and price >= sma_7d else 'por debajo'}, "
        f"lo que indica {tendencia_corto.lower()}."
        if sma_7d is not None and price is not None
        else ""
    )
    secciones.append(
        {
            "titulo": "1. Tendencia y momentum",
            "texto": (
                f"{name} ({symbol}) cotiza en {_fmt_usd(price)}, con una variación de {_fmt_pct(ch24)} en 24 horas, "
                f"{_fmt_pct(ch7)} en 7 días y {_fmt_pct(ch30)} en 30 días.{sma_clause} "
                f"En perspectiva mensual presenta: {tendencia_medio.lower()}."
            ),
        }
    )

    # Bloque 2: Niveles Clave (Soporte y Resistencia 7d)
    if low_7d is not None and high_7d is not None and rango_semanal_pct is not None:
        pos_desc = (
            f"ubicándose en el {posicion_rango_pct:.0f}% del rango semanal "
            f"({'cerca de resistencia' if posicion_rango_pct >= 75 else 'cerca de soporte' if posicion_rango_pct <= 25 else 'en zona media'})"
            if posicion_rango_pct is not None
            else ""
        )
        secciones.append(
            {
                "titulo": "2. Niveles clave (soporte y resistencia 7d)",
                "texto": (
                    f"El rango real de la última semana muestra un soporte inmediato en {_fmt_usd(low_7d)} "
                    f"y una resistencia inmediata en {_fmt_usd(high_7d)} (amplitud semanal del {rango_semanal_pct:.1f}%), "
                    f"{pos_desc}. Una ruptura con volumen por encima de {_fmt_usd(high_7d)} suele confirmar continuidad "
                    f"de momentum, mientras que perder {_fmt_usd(low_7d)} incrementa la presión correctiva."
                ),
            }
        )
    else:
        secciones.append(
            {
                "titulo": "2. Niveles clave y referencia histórica",
                "texto": (
                    f"Con máximo histórico (ATH) en {_fmt_usd(ath_usd)}, el activo cotiza a {_fmt_pct(ath_pct)} "
                    "de su pico previo. Vigilar los extremos intradía y el cierre diario resulta clave tras noticias de alto impacto."
                ),
            }
        )

    # Bloque 3: Liquidez, Volatilidad y Riesgo Estructural
    liq_txt = (
        f"una rotación diaria de liquidez del {liq_ratio * 100:.2f}% sobre su capitalización "
        f"({'liquidez profunda' if liq_ratio >= 0.03 else 'liquidez funcional' if liq_ratio >= 0.01 else 'liquidez reducida, susceptible a deslizamientos'})"
        if liq_ratio is not None
        else "datos parciales de relación volumen/capitalización"
    )
    secciones.append(
        {
            "titulo": "3. Liquidez y perfil de riesgo",
            "texto": (
                f"Ocupa el puesto #{rank if rank else 'N/D'} del mercado y registra {liq_txt}. "
                f"El índice determinístico de CriptoFaro lo califica en {risk['color']} "
                f"({risk['score']}/8 puntos · {risk['risk_percentage']}% de riesgo visual), "
                f"con una distancia de {_fmt_pct(ath_pct)} respecto a su ATH ({_fmt_usd(ath_usd)})."
            ),
        }
    )

    # Bloque 4: Cruce Noticia vs Técnico
    secciones.append(
        {
            "titulo": "4. Cruce del catalizador noticioso con el cuadro técnico",
            "texto": (
                f"Esta publicación ({article.get('categoria_label')} · impacto {article.get('nivel_impacto')}) "
                f"aporta un {article.get('tono_label', 'sesgo mixto').lower()}. "
                f"{article.get('como_afecta_moneda', '')} {article.get('sugerencia_educativa', '')}"
            ).strip(),
        }
    )

    return {
        "activo_referencia": {
            "id": coin_details["id"],
            "name": name,
            "symbol": symbol,
            "image": coin_details.get("image", ""),
            "price_usd": price,
            "market_cap_rank": rank,
            "risk_color": risk["color"],
            "risk_label": risk["label"],
            "risk_score": risk["score"],
            "risk_percentage": risk["risk_percentage"],
        },
        "es_referencia_mercado": not bool(article.get("monedas_afectadas")),
        "tendencia_corto": tendencia_corto,
        "bias_corto": bias_short,
        "tendencia_medio": tendencia_medio,
        "media_7d": round(sma_7d, 8) if sma_7d is not None else None,
        "soporte_7d": low_7d,
        "resistencia_7d": high_7d,
        "rango_semanal_pct": round(rango_semanal_pct, 2) if rango_semanal_pct is not None else None,
        "posicion_en_rango_pct": round(posicion_rango_pct, 1) if posicion_rango_pct is not None else None,
        "liquidez_diaria_pct": round(liq_ratio * 100, 2) if liq_ratio is not None else None,
        "variacion_24h": ch24,
        "variacion_7d": ch7,
        "variacion_30d": ch30,
        "ath_usd": ath_usd,
        "distancia_ath_pct": ath_pct,
        "sparkline_7d": spark,
        "secciones": secciones,
        "source": coin_details.get("source", "CoinGecko"),
        "disclaimer": EDUCATIONAL_DISCLAIMER,
    }


def _clean_google_news_title(title: str, fallback_source: str) -> tuple[str, str]:
    parts = title.rsplit(" - ", 1)
    if len(parts) == 2 and 2 <= len(parts[1].strip()) <= 45:
        return parts[0].strip(), parts[1].strip()
    return title.strip(), fallback_source


class NewsClient:
    """Agregador asíncrono de noticias reales en español, lectura completa y eventos."""

    def __init__(
        self,
        cache_ttl_seconds: int = NEWS_CACHE_TTL_SECONDS,
        timeout_seconds: float = 9.0,
    ) -> None:
        self.cache_ttl_seconds = cache_ttl_seconds
        self.timeout_seconds = timeout_seconds
        self._cache: Optional[tuple[float, list[dict[str, Any]]]] = None
        self._stale_items: list[dict[str, Any]] = []
        self._article_body_cache: dict[str, tuple[float, list[str]]] = {}
        self._headers = {
            "User-Agent": (
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
            ),
            "Accept": "application/rss+xml, application/xml, text/html, */*;q=0.8",
            "Accept-Language": "es-ES,es;q=0.9",
        }

    def clear_cache(self) -> None:
        self._cache = None
        self._stale_items = []
        self._article_body_cache.clear()

    async def _fetch_single_feed(
        self,
        client: httpx.AsyncClient,
        feed_cfg: dict[str, str],
    ) -> list[dict[str, Any]]:
        try:
            response = await client.get(feed_cfg["url"])
            if response.status_code != 200 or not response.content:
                return []
            root = ET.fromstring(response.content)
        except Exception:
            return []

        items_out: list[dict[str, Any]] = []
        for item in root.findall(".//item")[:16]:
            raw_title = _strip_html(item.findtext("title") or "")
            link = (item.findtext("link") or "").strip()
            if not raw_title or not link:
                continue

            raw_desc_html = item.findtext("description") or ""
            raw_encoded_html = item.findtext(NS_CONTENT_ENCODED) or ""
            raw_desc = _strip_html(raw_desc_html)

            source_el = item.find("source")
            source_name = (
                _strip_html(source_el.text or "") if source_el is not None and source_el.text else ""
            )
            title, parsed_source = _clean_google_news_title(
                raw_title, source_name or feed_cfg["name"]
            )
            final_source = source_name or parsed_source

            # Extraer párrafos completos si el RSS incluye content:encoded
            rss_paragraphs = _extract_paragraphs_from_html(raw_encoded_html, max_paragraphs=16)
            if not rss_paragraphs and raw_desc_html:
                rss_paragraphs = _extract_paragraphs_from_html(raw_desc_html, max_paragraphs=8)

            if raw_desc and _normalize(raw_desc).startswith(_normalize(title)[:40]):
                summary = rss_paragraphs[0][:240] + ("..." if len(rss_paragraphs[0]) > 240 else "") if rss_paragraphs else ""
            else:
                summary = raw_desc[:260].rstrip(" .") + ("..." if len(raw_desc) > 260 else "")

            lead_image = _extract_lead_image(item, raw_encoded_html or raw_desc_html)
            pub_dt = _parse_pubdate(item.findtext("pubDate"))
            analysis = analyze_news_impact(
                title=title,
                summary=summary or (" ".join(rss_paragraphs[:2])[:400] if rss_paragraphs else ""),
                source=final_source,
                default_category=feed_cfg["default_category"],
            )

            # Filtrar ruido generalista en feeds mixtos (requiere relevancia cripto o macro-financiera global)
            if feed_cfg.get("filter_relevance") == "true":
                blob_rel = _normalize(f"{title} {summary}")
                crypto_terms = (
                    "cripto", "crypto", "blockchain", "defi", "stablecoin", "token", "exchange",
                    "wallet", "billetera", "etf", "mineria", "web3", "altcoin", "memecoin", "halving",
                    "reserva federal", "fed", "tasas de interes", "inflacion", "ipc", "banco central",
                    "bce", "wall street", "nasdaq", "s&p 500", "mercados financieros", "sec", "cftc",
                    "mica", "aranceles", "recesion", "bonos del tesoro", "liquidez global",
                )
                is_relevant = bool(analysis["monedas_afectadas"]) or any(
                    _has_keyword(blob_rel, t) for t in crypto_terms
                )
                if not is_relevant:
                    continue

            source_tier = feed_cfg.get("source_tier", "medio")
            norm_key = re.sub(r"[^a-z0-9]+", "", _normalize(title))[:72]
            item_id = hashlib.sha1(norm_key.encode("utf-8")).hexdigest()[:14]

            items_out.append(
                {
                    "id": item_id,
                    "title": title,
                    "summary": summary,
                    "url": link,
                    "image": lead_image,
                    "source": final_source,
                    "source_tier": source_tier,
                    "source_tier_label": _SOURCE_TIER_LABELS.get(source_tier, "Medio especializado"),
                    "is_independent": source_tier == "independiente",
                    "published_at": pub_dt.isoformat(),
                    "published_ts": pub_dt.timestamp(),
                    "time_ago": _format_time_ago(pub_dt),
                    "rss_paragraphs": rss_paragraphs,
                    "has_full_rss": len(rss_paragraphs) >= 3,
                    **analysis,
                }
            )
        return items_out

    async def get_all_news(self, force_refresh: bool = False) -> tuple[list[dict[str, Any]], bool]:
        """Devuelve todas las noticias reales deduplicadas, ordenadas de más reciente a más antigua."""
        now_mono = time.monotonic()
        if not force_refresh and self._cache and now_mono < self._cache[0]:
            cached_items = self._cache[1]
            now_utc = datetime.now(timezone.utc)
            refreshed = []
            for item in cached_items:
                copy = dict(item)
                try:
                    dt = datetime.fromisoformat(copy["published_at"])
                    copy["time_ago"] = _format_time_ago(dt, now_utc)
                except Exception:
                    pass
                refreshed.append(copy)
            return refreshed, True

        async with httpx.AsyncClient(
            timeout=self.timeout_seconds,
            headers=self._headers,
            follow_redirects=True,
        ) as client:
            batches = await asyncio.gather(
                *(self._fetch_single_feed(client, cfg) for cfg in RSS_FEEDS)
            )

        deduped: dict[str, dict[str, Any]] = {}
        for batch in batches:
            for item in batch:
                existing = deduped.get(item["id"])
                if existing is None:
                    deduped[item["id"]] = item
                else:
                    # Preferir versión independiente/directa con más párrafos sobre wrapper de Google News
                    new_score = (
                        (20 if item.get("is_independent") else 0)
                        + len(item.get("rss_paragraphs", [])) * 3
                        + (2 if item.get("image") else 0)
                        + (1 if len(item.get("summary", "")) > len(existing.get("summary", "")) else 0)
                    )
                    old_score = (
                        (20 if existing.get("is_independent") else 0)
                        + len(existing.get("rss_paragraphs", [])) * 3
                        + (2 if existing.get("image") else 0)
                    )
                    if new_score > old_score:
                        deduped[item["id"]] = item

        ordered = sorted(
            deduped.values(),
            key=lambda x: x.get("published_ts", 0),
            reverse=True,
        )

        if ordered:
            self._cache = (now_mono + self.cache_ttl_seconds, ordered)
            self._stale_items = ordered
            return ordered, False

        if self._stale_items:
            return self._stale_items, True
        return [], False

    def _public_news_item(self, item: dict[str, Any]) -> dict[str, Any]:
        """Omite rss_paragraphs pesados en el listado para mantener la respuesta ágil."""
        return {k: v for k, v in item.items() if k != "rss_paragraphs"}

    async def get_filtered_news(
        self,
        categoria: str = "todas",
        moneda: Optional[str] = None,
        limite: int = 60,
        force_refresh: bool = False,
    ) -> dict[str, Any]:
        all_items, cached = await self.get_all_news(force_refresh=force_refresh)

        counts = {
            "todas": len(all_items),
            "cripto": sum(1 for i in all_items if i["categoria"] == "cripto"),
            "politica": sum(1 for i in all_items if i["categoria"] == "politica" or i["is_political"]),
            "evento": sum(1 for i in all_items if i["categoria"] == "evento" or i["is_event"]),
            "independientes": sum(1 for i in all_items if i.get("is_independent")),
            "alto_impacto": sum(1 for i in all_items if i["nivel_impacto"] == "ALTO"),
        }

        cat_norm = _normalize(categoria or "todas")
        filtered = list(all_items)
        if cat_norm == "cripto":
            filtered = [i for i in filtered if i["categoria"] == "cripto"]
        elif cat_norm == "politica":
            filtered = [i for i in filtered if i["categoria"] == "politica" or i["is_political"]]
        elif cat_norm in ("evento", "eventos"):
            filtered = [i for i in filtered if i["categoria"] == "evento" or i["is_event"]]
        elif cat_norm in ("independiente", "independientes"):
            filtered = [i for i in filtered if i.get("is_independent")]
        elif cat_norm in ("alto", "alto_impacto"):
            filtered = [i for i in filtered if i["nivel_impacto"] == "ALTO"]

        if moneda and moneda.strip():
            coin_q = _normalize(moneda.strip())
            coin_matches = [
                i
                for i in filtered
                if any(
                    coin_q in _normalize(c["id"])
                    or coin_q in _normalize(c["name"])
                    or coin_q == _normalize(c["symbol"])
                    for c in i.get("monedas_afectadas", [])
                )
                or coin_q in _normalize(i["title"])
            ]
            if coin_matches:
                filtered = coin_matches

        safe_limit = max(1, min(limite, 100))
        sources_list = sorted({i.get("source", "") for i in all_items if i.get("source")})
        return {
            "items": [self._public_news_item(i) for i in filtered[:safe_limit]],
            "count": min(len(filtered), safe_limit),
            "total_available": len(filtered),
            "counts": counts,
            "sources_count": len(sources_list),
            "cached": cached,
            "disclaimer": EDUCATIONAL_DISCLAIMER,
        }

    async def _fetch_live_article_paragraphs(self, url: str) -> list[str]:
        """Intenta extraer el texto completo de la noticia desde la URL original (caché 15 min)."""
        if not url or "news.google.com/rss/articles" in url:
            return []

        now_mono = time.monotonic()
        cached = self._article_body_cache.get(url)
        if cached and now_mono < cached[0]:
            return cached[1]

        try:
            async with httpx.AsyncClient(
                timeout=7.5,
                headers=self._headers,
                follow_redirects=True,
            ) as client:
                resp = await client.get(url)
                if resp.status_code != 200 or not resp.text:
                    return []
                paragraphs = _extract_paragraphs_from_html(resp.text, max_paragraphs=16)
                if paragraphs:
                    self._article_body_cache[url] = (now_mono + ARTICLE_CACHE_TTL_SECONDS, paragraphs)
                return paragraphs
        except Exception:
            return []

    async def get_article_detail(
        self,
        news_id: str,
        market_client: Any = None,
    ) -> Optional[dict[str, Any]]:
        """Devuelve la noticia completa en párrafos + Análisis Técnico en vivo al final."""
        all_items, _ = await self.get_all_news(force_refresh=False)
        target = next((item for item in all_items if item["id"] == news_id), None)
        if not target:
            return None

        paragraphs = list(target.get("rss_paragraphs") or [])
        full_text_source = "rss_completo" if len(paragraphs) >= 3 else "resumen"

        if len(paragraphs) < 3:
            live_paragraphs = await self._fetch_live_article_paragraphs(target.get("url", ""))
            if len(live_paragraphs) >= 2:
                paragraphs = live_paragraphs
                full_text_source = "articulo_completo"

        if not paragraphs and target.get("summary"):
            paragraphs = [target["summary"]]

        # Construir análisis técnico real al final del artículo
        analisis_tecnico: Optional[dict[str, Any]] = None
        if market_client is not None:
            ref_coin_id = (
                target["monedas_afectadas"][0]["id"]
                if target.get("monedas_afectadas")
                else "bitcoin"
            )
            try:
                details, _ = await market_client.get_coin_details(ref_coin_id)
                analisis_tecnico = build_technical_analysis(target, details)
            except Exception:
                analisis_tecnico = None

        return {
            **self._public_news_item(target),
            "body_paragraphs": paragraphs,
            "full_text_source": full_text_source,
            "analisis_tecnico": analisis_tecnico,
            "disclaimer": EDUCATIONAL_DISCLAIMER,
        }

    async def get_crypto_events_notifications(
        self,
        limite: int = 15,
        force_refresh: bool = False,
    ) -> dict[str, Any]:
        all_items, cached = await self.get_all_news(force_refresh=force_refresh)

        candidates = [
            i for i in all_items if i["is_event"] or i["is_political"] or i["nivel_impacto"] == "ALTO"
        ]
        if len(candidates) < 8:
            candidates = all_items[:15]

        candidates = sorted(
            candidates,
            key=lambda x: (
                x.get("published_ts", 0) + (7200 if x["nivel_impacto"] == "ALTO" else 0)
            ),
            reverse=True,
        )

        notifications: list[dict[str, Any]] = []
        for item in candidates[:limite]:
            coin_names = ", ".join(c["symbol"] for c in item.get("monedas_afectadas", [])[:3])
            scope = coin_names if coin_names else "Mercado cripto"
            notifications.append(
                {
                    "id": item["id"],
                    "title": item["title"],
                    "event_type": item["event_type"],
                    "categoria": item["categoria"],
                    "categoria_label": item["categoria_label"],
                    "nivel_impacto": item["nivel_impacto"],
                    "tono_impacto": item["tono_impacto"],
                    "tono_label": item["tono_label"],
                    "scope": scope,
                    "monedas_afectadas": item["monedas_afectadas"],
                    "como_afecta_mercado": item["como_afecta_mercado"],
                    "sugerencia_educativa": item["sugerencia_educativa"],
                    "source": item["source"],
                    "url": item["url"],
                    "published_at": item["published_at"],
                    "time_ago": item["time_ago"],
                    "notification_body": (
                        f"[{item['categoria_label']} · {scope}] {item['sugerencia_educativa']}"
                    ),
                }
            )

        return {
            "events": notifications,
            "count": len(notifications),
            "latest_id": notifications[0]["id"] if notifications else None,
            "cached": cached,
            "disclaimer": EDUCATIONAL_DISCLAIMER,
        }
