"""Motor en vivo y determinístico de Noticias Cripto, Política/Macro y Eventos.

Consulta fuentes RSS públicas en español (sin API keys de pago), elimina
duplicados, mantiene caché en memoria de 5 minutos y genera para cada noticia:
- Categoría (cripto, politica, evento)
- Monedas afectadas (clicables hacia el Semáforo)
- Tono y nivel de impacto (ALTO / MEDIO / BAJO)
- Explicación de cómo afecta a la moneda
- Explicación de cómo afecta al mercado en general
- Sugerencia educativa para principiantes (100% determinística, sin asesoría financiera)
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

from risk_engine import EDUCATIONAL_DISCLAIMER

NEWS_CACHE_TTL_SECONDS = 300  # 5 minutos

RSS_FEEDS: list[dict[str, str]] = [
    {
        "name": "Cointelegraph ES",
        "url": "https://es.cointelegraph.com/rss",
        "default_category": "cripto",
    },
    {
        "name": "CriptoNoticias",
        "url": "https://www.criptonoticias.com/feed/",
        "default_category": "cripto",
    },
    {
        "name": "Google News · Política y Macro",
        "url": (
            "https://news.google.com/rss/search?"
            "q=(Reserva+Federal+OR+Casa+Blanca+OR+SEC+OR+aranceles+OR+inflacion+OR+regulacion+OR+banco+central)"
            "+(criptomonedas+OR+bitcoin)&hl=es-419&gl=US&ceid=US:es-419"
        ),
        "default_category": "politica",
    },
    {
        "name": "Google News · Eventos Cripto",
        "url": (
            "https://news.google.com/rss/search?"
            "q=(ETF+bitcoin+OR+tasa+Fed+OR+actualizacion+Ethereum+OR+ley+cripto+OR+cumbre+cripto+OR+halving)"
            "&hl=es-419&gl=US&ceid=US:es-419"
        ),
        "default_category": "evento",
    },
    {
        "name": "Google News · Cripto ES",
        "url": (
            "https://news.google.com/rss/search?"
            "q=criptomonedas+OR+bitcoin+OR+ethereum+OR+solana&hl=es-419&gl=US&ceid=US:es-419"
        ),
        "default_category": "cripto",
    },
]

# Monedas reconocibles para enlazar directo al Semáforo de Riesgo
COIN_PATTERNS: list[dict[str, Any]] = [
    {"id": "bitcoin", "name": "Bitcoin", "symbol": "BTC", "keywords": [r"\bbitcoin\b", r"\bbtc\b"]},
    {"id": "ethereum", "name": "Ethereum", "symbol": "ETH", "keywords": [r"\bethereum\b", r"\bether\b", r"\beth\b"]},
    {"id": "solana", "name": "Solana", "symbol": "SOL", "keywords": [r"\bsolana\b", r"\bsol\b"]},
    {"id": "ripple", "name": "XRP", "symbol": "XRP", "keywords": [r"\bxrp\b", r"\bripple\b"]},
    {"id": "dogecoin", "name": "Dogecoin", "symbol": "DOGE", "keywords": [r"\bdogecoin\b", r"\bdoge\b"]},
    {"id": "cardano", "name": "Cardano", "symbol": "ADA", "keywords": [r"\bcardano\b", r"\bada\b"]},
    {"id": "tether", "name": "Tether", "symbol": "USDT", "keywords": [r"\btether\b", r"\busdt\b"]},
    {"id": "usd-coin", "name": "USD Coin", "symbol": "USDC", "keywords": [r"\busdc\b", r"\bcircle\b"]},
    {"id": "binancecoin", "name": "BNB", "symbol": "BNB", "keywords": [r"\bbnb\b", r"\bbinance\b"]},
    {"id": "chainlink", "name": "Chainlink", "symbol": "LINK", "keywords": [r"\bchainlink\b"]},
    {"id": "pepe", "name": "Pepe", "symbol": "PEPE", "keywords": [r"\bpepe\b", r"\bmemecoin"]},
    {"id": "toncoin", "name": "Toncoin", "symbol": "TON", "keywords": [r"\btoncoin\b", r"\btelegram\b.*\bton\b"]},
    {"id": "sui", "name": "Sui", "symbol": "SUI", "keywords": [r"\bsui\b"]},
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
    "sec",
    "cftc",
    "regulacion",
    "ley ",
    "leyes",
    "impuesto",
    "impuestos",
    "arancel",
    "aranceles",
    "inflacion",
    "ipc",
    "tasa de interes",
    "tasas de interes",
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
)

HIGH_IMPACT_KEYWORDS: tuple[str, ...] = (
    "reserva federal",
    "fed",
    "casa blanca",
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
    no_tags = re.sub(r"<[^>]+>", " ", unescaped)
    return " ".join(no_tags.split()).strip()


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


def detect_mentioned_coins(text: str) -> list[dict[str, str]]:
    """Identifica las criptomonedas mencionadas en un titular o resumen."""
    norm = _normalize(text)
    found: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    for coin in COIN_PATTERNS:
        for pattern in coin["keywords"]:
            if re.search(pattern, norm):
                if coin["id"] not in seen_ids:
                    seen_ids.add(coin["id"])
                    found.append(
                        {
                            "id": coin["id"],
                            "name": coin["name"],
                            "symbol": coin["symbol"],
                        }
                    )
                break
    return found[:4]


def analyze_news_impact(
    title: str,
    summary: str = "",
    source: str = "Medio cripto",
    default_category: str = "cripto",
) -> dict[str, Any]:
    """Analiza de forma determinística el impacto educativo de una noticia cripto o política.

    Nunca emite asesoría financiera ni usa expresiones como 'compra' o 'vende'.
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
        categoria_label = "Evento Cripto"
    else:
        categoria = "cripto"
        categoria_label = "Mercado Cripto"

    pos_hits = _count_keyword_hits(norm, POSITIVE_KEYWORDS)
    neg_hits = _count_keyword_hits(norm, NEGATIVE_KEYWORDS)

    if pos_hits > neg_hits and pos_hits >= 1:
        tono_impacto = "POSITIVO"
        tono_label = "Presión positiva / optimismo"
    elif neg_hits > pos_hits and neg_hits >= 1:
        tono_impacto = "NEGATIVO"
        tono_label = "Presión negativa / cautela"
    else:
        tono_impacto = "MIXTO"
        tono_label = "Impacto mixto / volatilidad"

    high_hits = _count_keyword_hits(norm, HIGH_IMPACT_KEYWORDS)
    if high_hits >= 1 or (is_political and (pos_hits + neg_hits) >= 1):
        nivel_impacto = "ALTO"
    elif coins or (pos_hits + neg_hits) >= 1:
        nivel_impacto = "MEDIO"
    else:
        nivel_impacto = "BAJO"

    # Tipo de catalizador para la explicación y notificaciones
    if any(_has_keyword(norm, kw) for kw in ("hack", "hackeo", "robo", "estafa", "fraude", "perdidas record", "amenaza")):
        event_type = "Seguridad / Alerta"
    elif any(_has_keyword(norm, kw) for kw in ("reserva federal", "fed", "tasa", "tasas", "inflacion", "ipc", "banco central", "arancel")):
        event_type = "Macro / Tasas y Economía"
    elif any(_has_keyword(norm, kw) for kw in ("casa blanca", "gobierno", "senado", "congreso", "sec", "regulacion", "ley", "sancion", "prohibicion", "trump", "onu")):
        event_type = "Política y Regulación"
    elif any(_has_keyword(norm, kw) for kw in ("etf", "institucional", "liquidacion", "liquidaciones")):
        event_type = "Flujos y Mercado"
    elif any(_has_keyword(norm, kw) for kw in ("actualizacion", "upgrade", "fork", "halving", "red", "blockchain")):
        event_type = "Tecnología / Red"
    else:
        event_type = "Actualidad Cripto"

    # 1. Cómo afecta a la moneda específica
    if coins:
        main_coin = coins[0]
        coin_label = f"{main_coin['name']} ({main_coin['symbol']})"
        extra = (
            f" y también salpica a {', '.join(c['name'] for c in coins[1:3])}"
            if len(coins) > 1
            else ""
        )
        if tono_impacto == "POSITIVO":
            como_afecta_moneda = (
                f"Para {coin_label}{extra}, esta noticia suele despertar mayor interés y confianza "
                "a corto plazo, aunque el entusiasmo rápido también puede traer retrocesos bruscos si la euforia se enfría."
            )
        elif tono_impacto == "NEGATIVO":
            como_afecta_moneda = (
                f"Para {coin_label}{extra}, este tipo de noticia suele generar nerviosismo y salidas "
                "rápidas entre participantes del mercado, aumentando el riesgo de caídas repentinas."
            )
        else:
            como_afecta_moneda = (
                f"Para {coin_label}{extra}, el titular introduce incertidumbre y opiniones divididas, "
                "lo que normalmente produce idas y vueltas bruscas en el precio durante las siguientes horas."
            )
    else:
        if is_political:
            como_afecta_moneda = (
                "Aunque no apunta a una sola moneda específica, las decisiones políticas y económicas "
                "suelen impactar primero a Bitcoin (BTC) y Ethereum (ETH) por ser los termómetros del ecosistema."
            )
        else:
            como_afecta_moneda = (
                "Afecta principalmente a los proyectos vinculados al tema de la noticia; las monedas más "
                "pequeñas suelen reaccionar con saltos porcentuales mucho más exagerados que las grandes."
            )

    # 2. Cómo afecta al mercado en general
    if event_type == "Macro / Tasas y Economía":
        como_afecta_mercado = (
            "En el mercado general, las noticias sobre inflación, tasas de interés o aranceles mueven "
            "a casi todas las criptomonedas juntas: cuando el dinero se encarece o hay miedo económico, "
            "muchos participantes reducen exposición a activos volátiles; cuando baja la presión, suele volver el apetito por riesgo."
        )
    elif event_type == "Política y Regulación":
        como_afecta_mercado = (
            "En el mercado general, las reglas gubernamentales y posturas políticas definen qué tan fácil "
            "o difícil será usar criptomonedas legalmente. Reglas claras suelen dar calma a largo plazo, "
            "mientras que conflictos, sanciones o dudas regulatorias disparan la volatilidad global."
        )
    elif event_type == "Seguridad / Alerta":
        como_afecta_mercado = (
            "En el mercado general, los incidentes de seguridad o pérdidas fuertes enfrían la confianza "
            "temporalmente y recuerdan por qué nunca se debe dejar todo el capital expuesto en un solo lugar."
        )
    elif tono_impacto == "POSITIVO":
        como_afecta_mercado = (
            "En el mercado general, las noticias de avance o adopción suelen mejorar el ánimo colectivo "
            "y arrastrar al alza a otras monedas, aunque nunca eliminan la posibilidad de correcciones rápidas."
        )
    elif tono_impacto == "NEGATIVO":
        como_afecta_mercado = (
            "En el mercado general, el pesimismo suele contagiarse rápido: cuando baja la moneda principal "
            "(Bitcoin), la mayoría de monedas medianas y pequeñas tienden a caer en mayor proporción."
        )
    else:
        como_afecta_mercado = (
            "En el mercado general, este escenario mantiene a los participantes a la expectativa: "
            "suele haber cambios rápidos de dirección hasta que el mercado confirma los hechos."
        )

    # 3. Sugerencia educativa determinística (estrictamente sin asesoría financiera)
    if event_type == "Seguridad / Alerta":
        sugerencia_educativa = (
            "Sugerencia educativa: revisa tus hábitos de seguridad digital, desconfía de enlaces urgentes "
            "y recuerda verificar siempre el nivel de liquidez y riesgo en el Semáforo antes de tomar cualquier decisión."
        )
    elif is_political:
        sugerencia_educativa = (
            "Sugerencia educativa: los titulares políticos generan ruido muy fuerte en los primeros minutos. "
            "Observa la reacción con calma durante 24 a 48 horas y revisa el Semáforo de Riesgo en lugar de reaccionar por impulso."
        )
    elif tono_impacto == "POSITIVO":
        sugerencia_educativa = (
            "Sugerencia educativa: cuando una noticia genera mucho entusiasmo, evita dejarte llevar por la prisa "
            "(efecto FOMO). Contrasta el titular con los números reales de volatilidad a 30 días y distancia al máximo histórico (ATH)."
        )
    elif tono_impacto == "NEGATIVO":
        sugerencia_educativa = (
            "Sugerencia educativa: las malas noticias suelen provocar sustos colectivos. Usa el Semáforo "
            "y el Comparador para entender si el movimiento es una sacudida temporal o una señal estructural de riesgo alto."
        )
    else:
        sugerencia_educativa = (
            "Sugerencia educativa: lee más allá del titular, identifica qué moneda está involucrada "
            "y abre su ficha en el Semáforo de CriptoFaro para validar su riesgo con datos reales."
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


def _clean_google_news_title(title: str, fallback_source: str) -> tuple[str, str]:
    """Separa 'Titular - Nombre del Medio' típico de Google News RSS."""
    parts = title.rsplit(" - ", 1)
    if len(parts) == 2 and 2 <= len(parts[1].strip()) <= 45:
        return parts[0].strip(), parts[1].strip()
    return title.strip(), fallback_source


class NewsClient:
    """Agregador asíncrono de noticias reales cripto, políticas y eventos con caché de 5 min."""

    def __init__(
        self,
        cache_ttl_seconds: int = NEWS_CACHE_TTL_SECONDS,
        timeout_seconds: float = 10.0,
    ) -> None:
        self.cache_ttl_seconds = cache_ttl_seconds
        self.timeout_seconds = timeout_seconds
        self._cache: Optional[tuple[float, list[dict[str, Any]]]] = None
        self._stale_items: list[dict[str, Any]] = []
        self._headers = {
            "User-Agent": "Mozilla/5.0 (compatible; CriptoFaro/1.2; +https://criptofaro.onrender.com)",
            "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        }

    def clear_cache(self) -> None:
        self._cache = None
        self._stale_items = []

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
        for item in root.findall(".//item")[:14]:
            raw_title = _strip_html(item.findtext("title") or "")
            link = (item.findtext("link") or "").strip()
            if not raw_title or not link:
                continue

            raw_desc = _strip_html(item.findtext("description") or "")
            source_el = item.find("source")
            source_name = (
                _strip_html(source_el.text or "") if source_el is not None and source_el.text else ""
            )
            title, parsed_source = _clean_google_news_title(
                raw_title, source_name or feed_cfg["name"]
            )
            final_source = source_name or parsed_source

            # Evitar descripciones que solo repiten el titular exacto de Google News
            if raw_desc and _normalize(raw_desc).startswith(_normalize(title)[:40]):
                summary = ""
            else:
                summary = raw_desc[:260].rstrip(" .") + ("..." if len(raw_desc) > 260 else "")

            pub_dt = _parse_pubdate(item.findtext("pubDate"))
            analysis = analyze_news_impact(
                title=title,
                summary=summary,
                source=final_source,
                default_category=feed_cfg["default_category"],
            )

            norm_key = re.sub(r"[^a-z0-9]+", "", _normalize(title))[:72]
            item_id = hashlib.sha1(norm_key.encode("utf-8")).hexdigest()[:14]

            items_out.append(
                {
                    "id": item_id,
                    "title": title,
                    "summary": summary,
                    "url": link,
                    "source": final_source,
                    "published_at": pub_dt.isoformat(),
                    "published_ts": pub_dt.timestamp(),
                    "time_ago": _format_time_ago(pub_dt),
                    **analysis,
                }
            )
        return items_out

    async def get_all_news(self, force_refresh: bool = False) -> tuple[list[dict[str, Any]], bool]:
        """Devuelve todas las noticias reales deduplicadas, ordenadas de más reciente a más antigua."""
        now_mono = time.monotonic()
        if not force_refresh and self._cache and now_mono < self._cache[0]:
            cached_items = self._cache[1]
            # Actualizar time_ago dinámicamente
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
                    # Preferir la versión con resumen más completo o categoría política detectada
                    if (len(item.get("summary", "")) > len(existing.get("summary", ""))) or (
                        item["is_political"] and not existing["is_political"]
                    ):
                        deduped[item["id"]] = item

        ordered = sorted(
            deduped.values(),
            key=lambda x: x.get("published_ts", 0),
            reverse=True,
        )

        if ordered:
            # Limpiar campo interno de ordenamiento antes de exponer si se desea (conservamos limpio)
            self._cache = (now_mono + self.cache_ttl_seconds, ordered)
            self._stale_items = ordered
            return ordered, False

        if self._stale_items:
            return self._stale_items, True
        return [], False

    async def get_filtered_news(
        self,
        categoria: str = "todas",
        moneda: Optional[str] = None,
        limite: int = 20,
        force_refresh: bool = False,
    ) -> dict[str, Any]:
        """Filtra noticias por categoría o moneda y devuelve contadores reales."""
        all_items, cached = await self.get_all_news(force_refresh=force_refresh)

        counts = {
            "todas": len(all_items),
            "cripto": sum(1 for i in all_items if i["categoria"] == "cripto"),
            "politica": sum(1 for i in all_items if i["categoria"] == "politica"),
            "evento": sum(1 for i in all_items if i["categoria"] == "evento" or i["is_event"]),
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
            # Si hay noticias específicas de esa moneda las mostramos primero junto con macro político clave
            if coin_matches:
                filtered = coin_matches

        safe_limit = max(1, min(limite, 40))
        return {
            "items": filtered[:safe_limit],
            "count": min(len(filtered), safe_limit),
            "total_available": len(filtered),
            "counts": counts,
            "cached": cached,
            "disclaimer": EDUCATIONAL_DISCLAIMER,
        }

    async def get_crypto_events_notifications(
        self,
        limite: int = 12,
        force_refresh: bool = False,
    ) -> dict[str, Any]:
        """Construye el feed de alertas/notificaciones de eventos cripto y políticos de mayor relevancia."""
        all_items, cached = await self.get_all_news(force_refresh=force_refresh)

        # Priorizar eventos y noticias políticas o de alto impacto para notificaciones útiles sin ruido
        candidates = [
            i for i in all_items if i["is_event"] or i["is_political"] or i["nivel_impacto"] == "ALTO"
        ]
        if len(candidates) < 6:
            candidates = all_items[:12]

        # Ordenar combinando frescura y relevancia (recientes primero, destacando ALTO impacto)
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
