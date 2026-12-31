"""Cliente asíncrono de datos reales de mercado para CriptoFaro.

- Fuente principal: CoinGecko API pública v3 (solo lectura, sin API key), usando
  `/coins/markets` (ligero, con soporte batch y sparkline real de 7 días) para
  minimizar solicitudes y evitar límites 429 en servidores compartidos como Render.
- Caché en memoria con TTL de 5 minutos + respaldo en vivo con CoinPaprika API v1
  (100% gratuita y sin API key) únicamente si CoinGecko limita temporalmente la IP
  con 429, garantizando siempre datos reales (nunca datos falsos).
"""

from __future__ import annotations

import asyncio
import re
import time
from typing import Any, Optional

import httpx

from datetime import datetime, timezone

COINGECKO_BASE_URL = "https://api.coingecko.com/api/v3"
COINPAPRIKA_TICKERS_URL = "https://api.coinpaprika.com/v1/tickers"
COINPAPRIKA_GLOBAL_URL = "https://api.coinpaprika.com/v1/global"
FEAR_GREED_URL = "https://api.alternative.me/fng/"
DEFAULT_CACHE_TTL_SECONDS = 300  # 5 minutos

# Mapeo directo para monedas populares entre CoinGecko ID y CoinPaprika ID
_CG_TO_PAPRIKA_ID: dict[str, str] = {
    "bitcoin": "btc-bitcoin",
    "ethereum": "eth-ethereum",
    "tether": "usdt-tether",
    "binancecoin": "bnb-binance-coin",
    "solana": "sol-solana",
    "ripple": "xrp-xrp",
    "usd-coin": "usdc-usd-coin",
    "cardano": "ada-cardano",
    "dogecoin": "doge-dogecoin",
    "tron": "trx-tron",
    "chainlink": "link-chainlink",
    "avalanche-2": "avax-avalanche",
    "shiba-inu": "shib-shiba-inu",
    "pepe": "pepe-pepe",
    "polkadot": "dot-polkadot",
    "litecoin": "ltc-litecoin",
    "stellar": "xlm-stellar",
    "sui": "sui-sui",
    "uniswap": "uni-uniswap",
    "the-open-network": "ton-toncoin",
    "toncoin": "ton-toncoin",
    "bitcoin-cash": "bch-bitcoin-cash",
    "hedera-hashgraph": "hbar-hedera-hashgraph",
    "aave": "aave-new",
    "near": "near-near-protocol",
    "aptos": "apt-aptos",
    "arbitrum": "arb-arbitrum",
    "optimism": "op-optimism",
    "zcash": "zec-zcash",
}


def classify_fear_and_greed(value: int) -> dict[str, str]:
    """Clasifica determinísticamente el Índice de Miedo y Codicia (0–100) en español serio."""
    v = max(0, min(100, int(value)))
    if v <= 24:
        return {
            "label": "Miedo Extremo",
            "zone": "EXTREME_FEAR",
            "tone": "ROJO",
            "interpretacion": (
                "El sentimiento agregado refleja aversión pronunciada al riesgo y pesimismo generalizado. "
                "En estas fases suelen intensificarse las liquidaciones rápidas y la sensibilidad a titulares macro; "
                "conviene contrastar liquidez diaria y soportes semanales antes de sacar conclusiones."
            ),
        }
    if v <= 44:
        return {
            "label": "Miedo",
            "zone": "FEAR",
            "tone": "NARANJA",
            "interpretacion": (
                "Predomina la cautela en el mercado y una reducción en el apetito por activos de alta volatilidad. "
                "Suele acompañar periodos de incertidumbre regulatoria, tasas restrictivas o correcciones recientes."
            ),
        }
    if v <= 55:
        return {
            "label": "Neutral",
            "zone": "NEUTRAL",
            "tone": "AMARILLO",
            "interpretacion": (
                "El sentimiento del mercado se mantiene en zona de equilibrio, sin señales de pánico ni euforia. "
                "Los movimientos tienden a ser más selectivos y ligados a catalizadores propios de cada activo."
            ),
        }
    if v <= 74:
        return {
            "label": "Codicia",
            "zone": "GREED",
            "tone": "VERDE",
            "interpretacion": (
                "Aumenta el optimismo y el flujo hacia activos de riesgo. Aunque el impulso suele acompañar "
                "fases expansivas, también crece la exposición a tomas rápidas de liquidez ante cualquier sorpresa."
            ),
        }
    return {
        "label": "Codicia Extrema",
        "zone": "EXTREME_GREED",
        "tone": "VERDE_INTENSO",
        "interpretacion": (
            "El entusiasmo del mercado alcanza niveles extremos, habitualmente acompañado de alto apalancamiento "
            "y rotación acelerada hacia activos emergentes. Históricamente eleva el riesgo de correcciones abruptas."
        ),
    }


class MarketClientError(Exception):
    """Error base para fallos al consultar el proveedor de datos de mercado."""

    status_code: int = 503
    error_type: str = "network_error"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class CoinNotFoundError(MarketClientError):
    """Error 404 cuando la moneda no existe."""

    status_code = 404
    error_type = "not_found"


class RateLimitError(MarketClientError):
    """Error 429 cuando el proveedor público limita temporalmente las consultas."""

    status_code = 429
    error_type = "rate_limit"


def parse_usd_number(raw: Any) -> Optional[float]:
    """Convierte valores numéricos o cadenas tipo '$1,234,567.89' a float."""
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        num = float(raw)
        return None if num != num else num
    if isinstance(raw, str):
        cleaned = re.sub(r"[^0-9.\-]", "", raw.replace(",", ""))
        if not cleaned or cleaned in {"-", "."}:
            return None
        try:
            return float(cleaned)
        except ValueError:
            return None
    return None


def _downsample_series(values: list[float], max_points: int = 56) -> list[float]:
    """Reduce una serie de precios preservando inicio, fin, mínimo y máximo."""
    n = len(values)
    if n <= max_points:
        return values
    step = (n - 1) / (max_points - 1)
    indices = {0, n - 1}
    min_idx = min(range(n), key=lambda i: values[i])
    max_idx = max(range(n), key=lambda i: values[i])
    indices.add(min_idx)
    indices.add(max_idx)
    for k in range(max_points):
        indices.add(round(k * step))
    ordered = sorted(indices)
    return [values[i] for i in ordered]


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (text or "").strip().lower()).strip("-")


class CoinGeckoClient:
    """Cliente de solo lectura para CoinGecko v3 con caché TTL 5 min y respaldo en vivo."""

    def __init__(
        self,
        base_url: str = COINGECKO_BASE_URL,
        cache_ttl_seconds: int = DEFAULT_CACHE_TTL_SECONDS,
        timeout_seconds: float = 12.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.cache_ttl_seconds = cache_ttl_seconds
        self.timeout_seconds = timeout_seconds
        self._cache: dict[str, tuple[float, Any]] = {}
        self._stale_cache: dict[str, Any] = {}
        self._headers = {
            "Accept": "application/json",
            "User-Agent": "CriptoFaro/1.1 (Educational Web App)",
        }

    def _get_cached(self, key: str) -> tuple[bool, Any]:
        entry = self._cache.get(key)
        if not entry:
            return False, None
        expires_at, data = entry
        if time.monotonic() < expires_at:
            return True, data
        self._cache.pop(key, None)
        return False, None

    def _set_cached(self, key: str, data: Any) -> None:
        self._cache[key] = (time.monotonic() + self.cache_ttl_seconds, data)
        self._stale_cache[key] = data

    def clear_cache(self) -> None:
        self._cache.clear()
        self._stale_cache.clear()

    async def _request_json(
        self,
        path: str,
        params: Optional[dict[str, Any]] = None,
        not_found_message: str = "No encontramos la información solicitada.",
        retries_on_429: int = 1,
    ) -> Any:
        url = f"{self.base_url}{path}"
        last_response: Optional[httpx.Response] = None

        for attempt in range(retries_on_429 + 1):
            try:
                async with httpx.AsyncClient(
                    timeout=self.timeout_seconds,
                    headers=self._headers,
                ) as client:
                    response = await client.get(url, params=params)
            except httpx.TimeoutException as exc:
                raise MarketClientError(
                    "El servicio de precios tardó demasiado en responder. "
                    "Espera unos segundos e inténtalo nuevamente."
                ) from exc
            except httpx.RequestError as exc:
                raise MarketClientError(
                    "No pudimos conectarnos con los datos reales del mercado. "
                    "Revisa tu conexión a internet e inténtalo de nuevo."
                ) from exc

            last_response = response
            if response.status_code == 429 and attempt < retries_on_429:
                retry_after = response.headers.get("Retry-After")
                delay = 1.2
                if retry_after and retry_after.isdigit():
                    delay = min(2.5, max(0.8, float(retry_after)))
                await asyncio.sleep(delay)
                continue
            break

        assert last_response is not None
        response = last_response

        if response.status_code == 404:
            raise CoinNotFoundError(not_found_message)
        if response.status_code == 429:
            raise RateLimitError(
                "CoinGecko alcanzó su límite gratuito temporal de consultas. "
                "Espera unos segundos y vuelve a intentarlo; las monedas recientes "
                "se guardan 5 minutos en memoria para evitar esperas."
            )
        if response.status_code >= 500:
            raise MarketClientError(
                "CoinGecko presenta una interrupción temporal en sus servidores. "
                "Inténtalo nuevamente en un momento."
            )
        if response.status_code >= 400:
            raise MarketClientError(
                f"No fue posible leer los datos del mercado (código {response.status_code}). "
                "Intenta de nuevo en unos instantes."
            )

        try:
            return response.json()
        except ValueError as exc:
            raise MarketClientError(
                "Recibimos una respuesta inesperada del proveedor de datos. Intenta otra vez."
            ) from exc

    # ------------------------------------------------------------------
    # Respaldo en vivo (CoinPaprika API pública v1) ante 429 en CoinGecko
    # ------------------------------------------------------------------
    async def _get_paprika_tickers(self) -> list[dict[str, Any]]:
        hit, cached = self._get_cached("paprika:tickers")
        if hit and isinstance(cached, list):
            return cached

        async with httpx.AsyncClient(
            timeout=self.timeout_seconds,
            headers=self._headers,
        ) as client:
            response = await client.get(COINPAPRIKA_TICKERS_URL)
            if response.status_code != 200:
                return self._stale_cache.get("paprika:tickers") or []
            data = response.json()
            if isinstance(data, list):
                self._set_cached("paprika:tickers", data)
                return data
        return []

    def _normalize_paprika_ticker(self, ticker: dict[str, Any], requested_id: str) -> dict[str, Any]:
        usd = (ticker.get("quotes") or {}).get("USD") or {}
        paprika_id = str(ticker.get("id") or "")
        symbol = str(ticker.get("symbol") or "").upper()
        # CoinGecko image CDN no requiere auth; si no conocemos la URL, dejamos vacío y el UI la oculta limpiamente
        return {
            "id": requested_id,
            "name": ticker.get("name") or requested_id,
            "symbol": symbol,
            "image": f"https://static.coinpaprika.com/coin/{paprika_id}/logo.png" if paprika_id else "",
            "categories": [],
            "market_cap_rank": ticker.get("rank") if (ticker.get("rank") or 0) > 0 else None,
            "price_usd": parse_usd_number(usd.get("price")),
            "market_cap_usd": parse_usd_number(usd.get("market_cap")),
            "total_volume_usd": parse_usd_number(usd.get("volume_24h")),
            "price_change_percentage_24h": parse_usd_number(usd.get("percent_change_24h")),
            "price_change_percentage_7d": parse_usd_number(usd.get("percent_change_7d")),
            "price_change_percentage_30d": parse_usd_number(usd.get("percent_change_30d")),
            "ath_usd": parse_usd_number(usd.get("ath_price")),
            "ath_change_percentage": parse_usd_number(usd.get("percent_from_price_ath")),
            "sparkline_7d": [],
            "high_7d_usd": None,
            "low_7d_usd": None,
            "last_updated": ticker.get("last_updated"),
            "source": "CoinPaprika (en vivo)",
        }

    async def _fetch_coin_from_paprika(self, coin_id: str) -> Optional[dict[str, Any]]:
        clean_id = coin_id.strip().lower()
        try:
            tickers = await self._get_paprika_tickers()
        except Exception:
            return None

        if not tickers:
            return None

        target_paprika_id = _CG_TO_PAPRIKA_ID.get(clean_id)
        for t in tickers:
            if not isinstance(t, dict):
                continue
            tid = str(t.get("id") or "").lower()
            if target_paprika_id and tid == target_paprika_id:
                return self._normalize_paprika_ticker(t, clean_id)

        # Búsqueda por slug exacto del nombre o sufijo del id (ej. "solana" -> "sol-solana")
        for t in tickers:
            if not isinstance(t, dict):
                continue
            tid = str(t.get("id") or "").lower()
            name_slug = _slugify(str(t.get("name") or ""))
            sym_lower = str(t.get("symbol") or "").lower()
            if tid == clean_id or name_slug == clean_id or tid.endswith(f"-{clean_id}") or sym_lower == clean_id:
                return self._normalize_paprika_ticker(t, clean_id)

        return None

    async def _search_from_paprika(self, clean_query: str, limit: int) -> list[dict[str, Any]]:
        try:
            tickers = await self._get_paprika_tickers()
        except Exception:
            return []

        q = clean_query.lower()
        matches: list[tuple[int, dict[str, Any]]] = []
        reverse_cg = {v: k for k, v in _CG_TO_PAPRIKA_ID.items()}

        for t in tickers:
            if not isinstance(t, dict):
                continue
            name = str(t.get("name") or "")
            sym = str(t.get("symbol") or "")
            tid = str(t.get("id") or "").lower()
            if q == sym.lower() or q == name.lower():
                priority = 0
            elif sym.lower().startswith(q) or name.lower().startswith(q):
                priority = 1
            elif q in name.lower() or q in sym.lower():
                priority = 2
            else:
                continue

            cg_id = reverse_cg.get(tid, _slugify(name) or tid)
            rank = t.get("rank") or 99999
            matches.append(
                (
                    priority * 100000 + int(rank),
                    {
                        "id": cg_id,
                        "name": name,
                        "symbol": sym.upper(),
                        "market_cap_rank": t.get("rank") if (t.get("rank") or 0) > 0 else None,
                        "image": f"https://static.coinpaprika.com/coin/{tid}/logo.png" if tid else "",
                    },
                )
            )

        matches.sort(key=lambda pair: pair[0])
        return [item for _, item in matches[:limit]]

    # ------------------------------------------------------------------
    # Normalización de CoinGecko /coins/markets y /coins/{id}
    # ------------------------------------------------------------------
    def _normalize_market_item(self, item: dict[str, Any]) -> dict[str, Any]:
        raw_sparkline = ((item.get("sparkline_in_7d") or {}).get("price")) or []
        sparkline_clean = [
            float(p) for p in raw_sparkline if isinstance(p, (int, float)) and p == p
        ]
        sparkline_7d = _downsample_series(sparkline_clean, max_points=56)
        high_7d = max(sparkline_clean) if sparkline_clean else None
        low_7d = min(sparkline_clean) if sparkline_clean else None

        change_7d = item.get("price_change_percentage_7d_in_currency")
        if change_7d is None and len(sparkline_clean) >= 2 and sparkline_clean[0] > 0:
            change_7d = ((sparkline_clean[-1] - sparkline_clean[0]) / sparkline_clean[0]) * 100.0

        change_30d = item.get("price_change_percentage_30d_in_currency")

        return {
            "id": item["id"],
            "name": item.get("name") or item["id"],
            "symbol": str(item.get("symbol") or "").upper(),
            "image": item.get("image") or "",
            "categories": [],
            "market_cap_rank": item.get("market_cap_rank"),
            "price_usd": parse_usd_number(item.get("current_price")),
            "market_cap_usd": parse_usd_number(item.get("market_cap")),
            "total_volume_usd": parse_usd_number(item.get("total_volume")),
            "price_change_percentage_24h": parse_usd_number(item.get("price_change_percentage_24h")),
            "price_change_percentage_7d": parse_usd_number(change_7d),
            "price_change_percentage_30d": parse_usd_number(change_30d),
            "ath_usd": parse_usd_number(item.get("ath")),
            "ath_change_percentage": parse_usd_number(item.get("ath_change_percentage")),
            "sparkline_7d": sparkline_7d,
            "high_7d_usd": high_7d,
            "low_7d_usd": low_7d,
            "last_updated": item.get("last_updated"),
            "source": "CoinGecko",
        }

    # ------------------------------------------------------------------
    # Métodos públicos
    # ------------------------------------------------------------------
    async def search_coins(self, query: str, limit: int = 8) -> tuple[list[dict[str, Any]], bool]:
        """Busca monedas por nombre o abreviatura usando /search de CoinGecko."""
        clean_query = query.strip()
        if not clean_query:
            return [], False

        cache_key = f"search:{clean_query.lower()}"
        hit, cached_data = self._get_cached(cache_key)
        if hit:
            return cached_data[:limit], True

        try:
            payload = await self._request_json("/search", params={"query": clean_query})
        except RateLimitError:
            if cache_key in self._stale_cache:
                return self._stale_cache[cache_key][:limit], True
            fallback_results = await self._search_from_paprika(clean_query, limit)
            if fallback_results:
                self._set_cached(cache_key, fallback_results)
                return fallback_results, False
            raise

        raw_coins = payload.get("coins", []) if isinstance(payload, dict) else []

        results: list[dict[str, Any]] = []
        for item in raw_coins[:15]:
            if not isinstance(item, dict) or not item.get("id"):
                continue
            results.append(
                {
                    "id": item["id"],
                    "name": item.get("name") or item["id"],
                    "symbol": str(item.get("symbol") or "").upper(),
                    "market_cap_rank": item.get("market_cap_rank"),
                    "image": item.get("large") or item.get("thumb") or "",
                }
            )

        self._set_cached(cache_key, results)
        return results[:limit], False

    async def get_multiple_coins_details(
        self, coin_ids: list[str]
    ) -> list[tuple[dict[str, Any], bool]]:
        """Obtiene múltiples monedas en una sola llamada batch a /coins/markets."""
        clean_ids = [cid.strip().lower() for cid in coin_ids]
        for cid in clean_ids:
            if not cid or not re.fullmatch(r"[a-z0-9\-_.]+", cid):
                raise CoinNotFoundError(
                    f"El identificador '{cid}' no es válido. Prueba buscar por nombre o sigla (ej. BTC, ETH)."
                )

        results_map: dict[str, tuple[dict[str, Any], bool]] = {}
        missing_ids: list[str] = []

        for cid in clean_ids:
            hit, cached = self._get_cached(f"coin:{cid}")
            if hit:
                results_map[cid] = (cached, True)
            elif cid not in missing_ids:
                missing_ids.append(cid)

        if missing_ids:
            try:
                payload = await self._request_json(
                    "/coins/markets",
                    params={
                        "vs_currency": "usd",
                        "ids": ",".join(missing_ids),
                        "sparkline": "true",
                        "price_change_percentage": "24h,7d,30d",
                    },
                )
                if isinstance(payload, list):
                    for item in payload:
                        if isinstance(item, dict) and item.get("id"):
                            norm = self._normalize_market_item(item)
                            cid = norm["id"].lower()
                            self._set_cached(f"coin:{cid}", norm)
                            results_map[cid] = (norm, False)
            except RateLimitError:
                # Si CoinGecko limita la IP, intentamos caché reciente o CoinPaprika en vivo
                for cid in missing_ids:
                    if f"coin:{cid}" in self._stale_cache:
                        results_map[cid] = (self._stale_cache[f"coin:{cid}"], True)
                        continue
                    fallback = await self._fetch_coin_from_paprika(cid)
                    if fallback:
                        self._set_cached(f"coin:{cid}", fallback)
                        results_map[cid] = (fallback, False)
                if any(cid not in results_map for cid in missing_ids):
                    raise

            # Si alguna moneda no apareció en /coins/markets (por ej. moneda recién listada o inexistente)
            still_missing = [cid for cid in missing_ids if cid not in results_map]
            for cid in still_missing:
                details, is_cached = await self._fetch_single_coin_fallback(cid)
                results_map[cid] = (details, is_cached)

        return [results_map[cid] for cid in clean_ids]

    async def _fetch_single_coin_fallback(self, clean_id: str) -> tuple[dict[str, Any], bool]:
        """Consulta /coins/{id} si la moneda no estaba en /coins/markets, o lanza 404."""
        cache_key = f"coin:{clean_id}"
        try:
            payload = await self._request_json(
                f"/coins/{clean_id}",
                params={
                    "localization": "false",
                    "tickers": "false",
                    "market_data": "true",
                    "community_data": "false",
                    "developer_data": "false",
                    "sparkline": "true",
                },
                not_found_message=(
                    f"No encontramos la moneda '{clean_id}'. Revisa cómo está escrita o "
                    "usa el buscador con su abreviatura (por ejemplo: BTC, ETH o SOL)."
                ),
                retries_on_429=0,
            )
        except RateLimitError:
            if cache_key in self._stale_cache:
                return self._stale_cache[cache_key], True
            fallback = await self._fetch_coin_from_paprika(clean_id)
            if fallback:
                self._set_cached(cache_key, fallback)
                return fallback, False
            raise

        if not isinstance(payload, dict) or not payload.get("id"):
            raise CoinNotFoundError(f"No encontramos datos válidos para '{clean_id}'.")

        market_data = payload.get("market_data") or {}
        current_price = (market_data.get("current_price") or {}).get("usd")
        market_cap = (market_data.get("market_cap") or {}).get("usd")
        total_volume = (market_data.get("total_volume") or {}).get("usd")
        ath_usd = (market_data.get("ath") or {}).get("usd")
        ath_change_pct = (market_data.get("ath_change_percentage") or {}).get("usd")
        change_24h = market_data.get("price_change_percentage_24h")
        change_7d = market_data.get("price_change_percentage_7d")
        change_30d = market_data.get("price_change_percentage_30d")
        image_block = payload.get("image") or {}

        raw_sparkline = ((market_data.get("sparkline_7d") or {}).get("price")) or []
        sparkline_clean = [
            float(p) for p in raw_sparkline if isinstance(p, (int, float)) and p == p
        ]
        sparkline_7d = _downsample_series(sparkline_clean, max_points=56)
        high_7d = max(sparkline_clean) if sparkline_clean else None
        low_7d = min(sparkline_clean) if sparkline_clean else None

        if change_7d is None and len(sparkline_clean) >= 2 and sparkline_clean[0] > 0:
            change_7d = ((sparkline_clean[-1] - sparkline_clean[0]) / sparkline_clean[0]) * 100.0

        normalized = {
            "id": payload["id"],
            "name": payload.get("name") or payload["id"],
            "symbol": str(payload.get("symbol") or "").upper(),
            "image": image_block.get("large") or image_block.get("small") or image_block.get("thumb") or "",
            "categories": [
                c for c in (payload.get("categories") or []) if isinstance(c, str) and c.strip()
            ][:4],
            "market_cap_rank": payload.get("market_cap_rank") or market_data.get("market_cap_rank"),
            "price_usd": parse_usd_number(current_price),
            "market_cap_usd": parse_usd_number(market_cap),
            "total_volume_usd": parse_usd_number(total_volume),
            "price_change_percentage_24h": parse_usd_number(change_24h),
            "price_change_percentage_7d": parse_usd_number(change_7d),
            "price_change_percentage_30d": parse_usd_number(change_30d),
            "ath_usd": parse_usd_number(ath_usd),
            "ath_change_percentage": parse_usd_number(ath_change_pct),
            "sparkline_7d": sparkline_7d,
            "high_7d_usd": high_7d,
            "low_7d_usd": low_7d,
            "last_updated": payload.get("last_updated") or market_data.get("last_updated"),
            "source": "CoinGecko",
        }
        self._set_cached(cache_key, normalized)
        return normalized, False

    async def get_coin_details(self, coin_id: str) -> tuple[dict[str, Any], bool]:
        """Obtiene datos reales de una moneda usando /coins/markets (con caché de 5 min)."""
        items = await self.get_multiple_coins_details([coin_id])
        return items[0]

    async def get_top_market_coins(self, limit: int = 50) -> tuple[list[dict[str, Any]], bool]:
        """Obtiene el Top N de criptomonedas por capitalización en 1 sola llamada y precalienta la caché."""
        safe_limit = max(10, min(limit, 100))
        cache_key = f"market_top:{safe_limit}"
        hit, cached_data = self._get_cached(cache_key)
        if hit:
            return cached_data, True

        coins_out: list[dict[str, Any]] = []
        try:
            payload = await self._request_json(
                "/coins/markets",
                params={
                    "vs_currency": "usd",
                    "order": "market_cap_desc",
                    "per_page": safe_limit,
                    "page": 1,
                    "sparkline": "true",
                    "price_change_percentage": "24h,7d,30d",
                },
            )
            if isinstance(payload, list):
                for item in payload:
                    if isinstance(item, dict) and item.get("id"):
                        norm = self._normalize_market_item(item)
                        self._set_cached(f"coin:{norm['id'].lower()}", norm)
                        coins_out.append(norm)
        except (RateLimitError, MarketClientError):
            if cache_key in self._stale_cache:
                return self._stale_cache[cache_key], True
            # Respaldo en vivo con el Top N de CoinPaprika
            try:
                tickers = await self._get_paprika_tickers()
                reverse_cg = {v: k for k, v in _CG_TO_PAPRIKA_ID.items()}
                ranked = [t for t in tickers if isinstance(t, dict) and (t.get("rank") or 0) > 0]
                ranked.sort(key=lambda t: int(t.get("rank") or 99999))
                for t in ranked[:safe_limit]:
                    tid = str(t.get("id") or "").lower()
                    cg_id = reverse_cg.get(tid, _slugify(str(t.get("name") or "")) or tid)
                    norm = self._normalize_paprika_ticker(t, cg_id)
                    self._set_cached(f"coin:{cg_id}", norm)
                    coins_out.append(norm)
            except Exception:
                pass
            if not coins_out:
                raise

        if coins_out:
            self._set_cached(cache_key, coins_out)
        return coins_out, False

    async def get_trending_coins(self) -> tuple[list[dict[str, Any]], bool]:
        """Consulta /search/trending de CoinGecko con caché de 5 min y respaldo en vivo."""
        cache_key = "trending"
        hit, cached_data = self._get_cached(cache_key)
        if hit:
            return cached_data, True

        try:
            payload = await self._request_json("/search/trending")
        except (RateLimitError, MarketClientError):
            if cache_key in self._stale_cache:
                return self._stale_cache[cache_key], True
            # Respaldo en vivo: mayores movimientos de 24h con liquidez real en CoinPaprika
            try:
                tickers = await self._get_paprika_tickers()
                reverse_cg = {v: k for k, v in _CG_TO_PAPRIKA_ID.items()}
                liquid = []
                for t in tickers:
                    if not isinstance(t, dict):
                        continue
                    rank = t.get("rank") or 99999
                    usd = (t.get("quotes") or {}).get("USD") or {}
                    vol = parse_usd_number(usd.get("volume_24h")) or 0
                    ch24 = parse_usd_number(usd.get("percent_change_24h"))
                    if 0 < rank <= 250 and vol >= 5_000_000 and ch24 is not None:
                        liquid.append((abs(ch24), t, usd))
                liquid.sort(key=lambda pair: pair[0], reverse=True)
                fallback_trending = []
                for idx, (_, t, usd) in enumerate(liquid[:15]):
                    tid = str(t.get("id") or "").lower()
                    cg_id = reverse_cg.get(tid, _slugify(str(t.get("name") or "")) or tid)
                    fallback_trending.append(
                        {
                            "id": cg_id,
                            "name": t.get("name") or cg_id,
                            "symbol": str(t.get("symbol") or "").upper(),
                            "market_cap_rank": t.get("rank"),
                            "image": f"https://static.coinpaprika.com/coin/{tid}/logo.png" if tid else "",
                            "price_usd": parse_usd_number(usd.get("price")),
                            "market_cap_usd": parse_usd_number(usd.get("market_cap")),
                            "total_volume_usd": parse_usd_number(usd.get("volume_24h")),
                            "price_change_percentage_24h": parse_usd_number(usd.get("percent_change_24h")),
                            "score": idx,
                        }
                    )
                if fallback_trending:
                    self._set_cached(cache_key, fallback_trending)
                    return fallback_trending, False
            except Exception:
                pass
            raise

        raw_coins = payload.get("coins", []) if isinstance(payload, dict) else []

        trending: list[dict[str, Any]] = []
        for entry in raw_coins:
            item = entry.get("item") if isinstance(entry, dict) else None
            if not isinstance(item, dict) or not item.get("id"):
                continue

            data = item.get("data") or {}
            change_24h_block = data.get("price_change_percentage_24h")
            change_24h_usd: Optional[float] = None
            if isinstance(change_24h_block, dict):
                change_24h_usd = parse_usd_number(change_24h_block.get("usd"))
            else:
                change_24h_usd = parse_usd_number(change_24h_block)

            trending.append(
                {
                    "id": item["id"],
                    "name": item.get("name") or item["id"],
                    "symbol": str(item.get("symbol") or "").upper(),
                    "market_cap_rank": item.get("market_cap_rank"),
                    "image": item.get("large") or item.get("small") or item.get("thumb") or "",
                    "price_usd": parse_usd_number(data.get("price")),
                    "market_cap_usd": parse_usd_number(data.get("market_cap")),
                    "total_volume_usd": parse_usd_number(data.get("total_volume")),
                    "price_change_percentage_24h": change_24h_usd,
                    "score": item.get("score"),
                }
            )

        self._set_cached(cache_key, trending)
        return trending, False

    async def get_fear_and_greed(self) -> tuple[dict[str, Any], bool]:
        """Obtiene el Índice real de Miedo y Codicia (Alternative.me, caché 10 min)."""
        cache_key = "fear_greed"
        hit, cached_data = self._get_cached(cache_key)
        if hit and isinstance(cached_data, dict):
            return cached_data, True

        try:
            async with httpx.AsyncClient(timeout=8.5, headers=self._headers) as client:
                resp = await client.get(FEAR_GREED_URL, params={"limit": "8", "format": "json"})
                if resp.status_code == 200:
                    raw_list = (resp.json() or {}).get("data") or []
                    if isinstance(raw_list, list) and raw_list:
                        cur_val = int(round(float(raw_list[0].get("value", 50))))
                        yest_val = (
                            int(round(float(raw_list[1].get("value"))))
                            if len(raw_list) > 1 and raw_list[1].get("value") is not None
                            else None
                        )
                        week_val = (
                            int(round(float(raw_list[-1].get("value"))))
                            if len(raw_list) > 2 and raw_list[-1].get("value") is not None
                            else None
                        )

                        history: list[dict[str, Any]] = []
                        for row in reversed(raw_list[:7]):
                            try:
                                v = int(round(float(row["value"])))
                                ts = int(row.get("timestamp") or 0)
                                dt_lbl = (
                                    datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%d %b")
                                    if ts > 0
                                    else ""
                                )
                                history.append(
                                    {
                                        "value": v,
                                        "date_label": dt_lbl,
                                        "label": classify_fear_and_greed(v)["label"],
                                    }
                                )
                            except Exception:
                                continue

                        cls = classify_fear_and_greed(cur_val)
                        ts0 = int(raw_list[0].get("timestamp") or 0)
                        updated_iso = (
                            datetime.fromtimestamp(ts0, tz=timezone.utc).isoformat()
                            if ts0 > 0
                            else datetime.now(timezone.utc).isoformat()
                        )
                        result = {
                            "value": cur_val,
                            "label": cls["label"],
                            "zone": cls["zone"],
                            "tone": cls["tone"],
                            "interpretacion": cls["interpretacion"],
                            "yesterday_value": yest_val,
                            "week_ago_value": week_val,
                            "delta_yesterday": (cur_val - yest_val) if yest_val is not None else None,
                            "delta_7d": (cur_val - week_val) if week_val is not None else None,
                            "history": history,
                            "updated_at": updated_iso,
                            "source": "Alternative.me (Índice Cripto en vivo)",
                        }
                        # Caché de 10 minutos para Fear & Greed
                        self._cache[cache_key] = (time.monotonic() + 600, result)
                        self._stale_cache[cache_key] = result
                        return result, False
        except Exception:
            pass

        if cache_key in self._stale_cache:
            return self._stale_cache[cache_key], True

        # Respaldo determinístico real basado en amplitud del Top 50 si Alternative.me no responde
        try:
            top_coins, _ = await self.get_top_market_coins(limit=50)
            changes = [
                float(c["price_change_percentage_24h"])
                for c in top_coins
                if c.get("price_change_percentage_24h") is not None
            ]
            if changes:
                advancing_ratio = sum(1 for ch in changes if ch > 0) / len(changes)
                avg_ch = sum(changes) / len(changes)
                computed = int(round(max(5, min(95, 50 + (advancing_ratio - 0.5) * 60 + avg_ch * 3))))
                cls = classify_fear_and_greed(computed)
                result = {
                    "value": computed,
                    "label": cls["label"],
                    "zone": cls["zone"],
                    "tone": cls["tone"],
                    "interpretacion": cls["interpretacion"],
                    "yesterday_value": None,
                    "week_ago_value": None,
                    "delta_yesterday": None,
                    "delta_7d": None,
                    "history": [],
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                    "source": "Amplitud de mercado Top 50 (en vivo)",
                }
                self._set_cached(cache_key, result)
                return result, False
        except Exception:
            pass

        raise MarketClientError(
            "No fue posible consultar el Índice de Miedo y Codicia en este momento."
        )

    async def get_global_market_stats(self) -> tuple[dict[str, Any], bool]:
        """Obtiene métricas globales del ecosistema cripto (CoinGecko /global con respaldo CoinPaprika)."""
        cache_key = "global_stats"
        hit, cached_data = self._get_cached(cache_key)
        if hit and isinstance(cached_data, dict):
            return cached_data, True

        try:
            payload = await self._request_json("/global", retries_on_429=0)
            data = payload.get("data") if isinstance(payload, dict) else None
            if isinstance(data, dict):
                dom = data.get("market_cap_percentage") or {}
                result = {
                    "market_cap_usd": parse_usd_number((data.get("total_market_cap") or {}).get("usd")),
                    "volume_24h_usd": parse_usd_number((data.get("total_volume") or {}).get("usd")),
                    "market_cap_change_24h": parse_usd_number(data.get("market_cap_change_percentage_24h_usd")),
                    "btc_dominance": parse_usd_number(dom.get("btc")),
                    "eth_dominance": parse_usd_number(dom.get("eth")),
                    "active_cryptocurrencies": data.get("active_cryptocurrencies"),
                    "source": "CoinGecko",
                }
                self._set_cached(cache_key, result)
                return result, False
        except Exception:
            pass

        if cache_key in self._stale_cache:
            return self._stale_cache[cache_key], True

        # Respaldo real en vivo: CoinPaprika /v1/global
        try:
            async with httpx.AsyncClient(timeout=8.0, headers=self._headers) as client:
                resp = await client.get(COINPAPRIKA_GLOBAL_URL)
                if resp.status_code == 200:
                    g = resp.json() or {}
                    result = {
                        "market_cap_usd": parse_usd_number(g.get("market_cap_usd")),
                        "volume_24h_usd": parse_usd_number(g.get("volume_24h_usd")),
                        "market_cap_change_24h": parse_usd_number(g.get("market_cap_change_24h")),
                        "btc_dominance": parse_usd_number(g.get("bitcoin_dominance_percentage")),
                        "eth_dominance": None,
                        "active_cryptocurrencies": g.get("cryptocurrencies_number"),
                        "source": "CoinPaprika (en vivo)",
                    }
                    self._set_cached(cache_key, result)
                    return result, False
        except Exception:
            pass

        return {
            "market_cap_usd": None,
            "volume_24h_usd": None,
            "market_cap_change_24h": None,
            "btc_dominance": None,
            "eth_dominance": None,
            "active_cryptocurrencies": None,
            "source": "No disponible",
        }, False
