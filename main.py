"""Servidor FastAPI principal de CriptoFaro (Web Edition + PWA)."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from database import get_recent_history, init_db, record_coin_query
from guide_assistant import (
    COIN_QUICK_QUESTIONS,
    GENERAL_QUICK_QUESTIONS,
    ONBOARDING_QUESTIONS,
    answer_question,
    build_user_profile,
)
from market_client import (
    CoinGeckoClient,
    CoinNotFoundError,
    MarketClientError,
    RateLimitError,
)
from news_engine import NewsClient
from risk_engine import (
    EDUCATIONAL_DISCLAIMER,
    METRIC_TOOLTIPS,
    compare_coin_analyses,
    evaluate_risk,
)

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
STATIC_DIR = PUBLIC_DIR / "static"

TRENDING_WARNING = (
    "Estar en tendencia significa que mucha gente está buscando o moviendo esta moneda "
    "en este momento. Eso suele traer mayor movimiento brusco y más riesgo, NUNCA garantía de ganancia."
)

market_client = CoinGeckoClient()
news_client = NewsClient()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="CriptoFaro",
    description="Aplicación web educativa gratuita de Semáforo de Riesgo, Radar de Tendencias y Comparador Cripto.",
    version="2.0.0",
    lifespan=lifespan,
)

if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


# ---------------------------------------------------------------------------
# Modelos de solicitud
# ---------------------------------------------------------------------------
class PerfilRequest(BaseModel):
    experiencia: str = Field(..., min_length=1, description="Nivel de experiencia del usuario")
    reaccion_caidas: str = Field(..., min_length=1, description="Reacción ante una caída del 20%")
    objetivo: str = Field(..., min_length=1, description="Objetivo principal hoy")


class ConsultaRequest(BaseModel):
    tema: str = Field(..., min_length=1, max_length=400, description="Pregunta o tema para Faro")
    coin_id: Optional[str] = Field(default=None, description="ID de CoinGecko de la moneda abierta")
    coin_data: Optional[dict[str, Any]] = Field(
        default=None,
        description="Contexto estructurado de la moneda actualmente abierta en pantalla",
    )


# ---------------------------------------------------------------------------
# Manejadores globales de errores amigables en español
# ---------------------------------------------------------------------------
@app.exception_handler(CoinNotFoundError)
async def handle_coin_not_found(_request: Request, exc: CoinNotFoundError) -> JSONResponse:
    return JSONResponse(
        status_code=404,
        content={"detail": exc.message, "error_type": exc.error_type},
    )


@app.exception_handler(RateLimitError)
async def handle_rate_limit(_request: Request, exc: RateLimitError) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={"detail": exc.message, "error_type": exc.error_type},
    )


@app.exception_handler(MarketClientError)
async def handle_market_error(_request: Request, exc: MarketClientError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.message, "error_type": exc.error_type},
    )


# ---------------------------------------------------------------------------
# Helper interno para construir el payload de análisis
# ---------------------------------------------------------------------------
def _build_analysis_payload(coin_details: dict[str, Any], cached: bool) -> dict[str, Any]:
    risk = evaluate_risk(
        market_cap_rank=coin_details.get("market_cap_rank"),
        price_change_percentage_24h=coin_details.get("price_change_percentage_24h"),
        price_change_percentage_30d=coin_details.get("price_change_percentage_30d"),
        total_volume_usd=coin_details.get("total_volume_usd"),
        market_cap_usd=coin_details.get("market_cap_usd"),
        ath_change_percentage=coin_details.get("ath_change_percentage"),
        coin_name=coin_details.get("name") or "Esta moneda",
    )
    return {
        "coin": {
            "id": coin_details["id"],
            "name": coin_details["name"],
            "symbol": coin_details["symbol"],
            "image": coin_details.get("image", ""),
            "categories": coin_details.get("categories", []),
            "last_updated": coin_details.get("last_updated"),
        },
        "metrics": {
            "price_usd": coin_details.get("price_usd"),
            "market_cap_rank": coin_details.get("market_cap_rank"),
            "market_cap_usd": coin_details.get("market_cap_usd"),
            "total_volume_usd": coin_details.get("total_volume_usd"),
            "price_change_percentage_24h": coin_details.get("price_change_percentage_24h"),
            "price_change_percentage_7d": coin_details.get("price_change_percentage_7d"),
            "price_change_percentage_30d": coin_details.get("price_change_percentage_30d"),
            "ath_usd": coin_details.get("ath_usd"),
            "ath_change_percentage": coin_details.get("ath_change_percentage"),
            "liquidity_ratio": risk.get("liquidity_ratio"),
            "sparkline_7d": coin_details.get("sparkline_7d", []),
            "high_7d_usd": coin_details.get("high_7d_usd"),
            "low_7d_usd": coin_details.get("low_7d_usd"),
        },
        "risk": risk,
        "tooltips": METRIC_TOOLTIPS,
        "disclaimer": EDUCATIONAL_DISCLAIMER,
        "source": coin_details.get("source", "CoinGecko"),
        "cached": cached,
    }


# ---------------------------------------------------------------------------
# Frontend, Health Check y PWA (manifest + service worker)
# ---------------------------------------------------------------------------
@app.get("/", include_in_schema=False)
async def serve_index() -> FileResponse:
    index_path = PUBLIC_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=500, detail="No se encontró public/index.html.")
    return FileResponse(str(index_path))


@app.get("/health", include_in_schema=False)
async def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "CriptoFaro"}


@app.get("/manifest.webmanifest", include_in_schema=False)
async def serve_manifest() -> FileResponse:
    manifest_path = PUBLIC_DIR / "manifest.webmanifest"
    if not manifest_path.exists():
        raise HTTPException(status_code=404, detail="Manifest no encontrado.")
    return FileResponse(str(manifest_path), media_type="application/manifest+json")


@app.get("/sw.js", include_in_schema=False)
async def serve_service_worker() -> FileResponse:
    sw_path = PUBLIC_DIR / "sw.js"
    if not sw_path.exists():
        raise HTTPException(status_code=404, detail="Service worker no encontrado.")
    return FileResponse(
        str(sw_path),
        media_type="application/javascript",
        headers={"Service-Worker-Allowed": "/", "Cache-Control": "no-cache"},
    )


# ---------------------------------------------------------------------------
# Endpoints API
# ---------------------------------------------------------------------------
@app.get("/api/buscar")
async def buscar_monedas(
    q: str = Query(..., min_length=1, max_length=80, description="Nombre o abreviatura (ej. BTC, ethereum)"),
) -> dict[str, Any]:
    clean_q = q.strip()
    if not clean_q:
        raise HTTPException(
            status_code=400,
            detail="Escribe el nombre o la abreviatura de una moneda (por ejemplo: BTC, ETH o solana).",
        )

    results, cached = await market_client.search_coins(clean_q, limit=8)
    return {
        "query": clean_q,
        "results": results,
        "count": len(results),
        "cached": cached,
    }


@app.get("/api/analizar/{coin_id}")
async def analizar_moneda(coin_id: str) -> dict[str, Any]:
    details, cached = await market_client.get_coin_details(coin_id)
    payload = _build_analysis_payload(details, cached)

    record_coin_query(
        coin_id=details["id"],
        name=details["name"],
        symbol=details["symbol"],
        image=details.get("image", ""),
        risk_color=payload["risk"]["color"],
        risk_percentage=payload["risk"]["risk_percentage"],
        price_usd=details.get("price_usd"),
    )
    return payload


@app.get("/api/comparar")
async def comparar_monedas(
    coin_a: str = Query(..., min_length=1, max_length=80, description="Primera moneda (coin_id)"),
    coin_b: str = Query(..., min_length=1, max_length=80, description="Segunda moneda (coin_id)"),
) -> dict[str, Any]:
    id_a = coin_a.strip().lower()
    id_b = coin_b.strip().lower()
    if not id_a or not id_b:
        raise HTTPException(status_code=400, detail="Selecciona dos monedas válidas para comparar.")
    if id_a == id_b:
        raise HTTPException(
            status_code=400,
            detail="Elige dos monedas distintas para comparar sus riesgos lado a lado.",
        )

    (details_a, cached_a), (details_b, cached_b) = await market_client.get_multiple_coins_details(
        [id_a, id_b]
    )

    analysis_a = _build_analysis_payload(details_a, cached_a)
    analysis_b = _build_analysis_payload(details_b, cached_b)

    for details, payload in ((details_a, analysis_a), (details_b, analysis_b)):
        record_coin_query(
            coin_id=details["id"],
            name=details["name"],
            symbol=details["symbol"],
            image=details.get("image", ""),
            risk_color=payload["risk"]["color"],
            risk_percentage=payload["risk"]["risk_percentage"],
            price_usd=details.get("price_usd"),
        )

    summary = compare_coin_analyses(analysis_a, analysis_b)
    return {
        "coin_a": analysis_a,
        "coin_b": analysis_b,
        "comparison": summary,
        "disclaimer": EDUCATIONAL_DISCLAIMER,
    }


@app.get("/api/tendencias")
async def obtener_tendencias() -> dict[str, Any]:
    trending_raw, cached = await market_client.get_trending_coins()
    enriched: list[dict[str, Any]] = []

    for item in trending_raw:
        early_risk = evaluate_risk(
            market_cap_rank=item.get("market_cap_rank"),
            price_change_percentage_24h=item.get("price_change_percentage_24h"),
            price_change_percentage_30d=None,
            total_volume_usd=item.get("total_volume_usd"),
            market_cap_usd=item.get("market_cap_usd"),
            ath_change_percentage=None,
            coin_name=item.get("name") or "Esta moneda",
        )
        enriched.append(
            {
                "id": item["id"],
                "name": item["name"],
                "symbol": item["symbol"],
                "image": item.get("image", ""),
                "market_cap_rank": item.get("market_cap_rank"),
                "price_usd": item.get("price_usd"),
                "price_change_percentage_24h": item.get("price_change_percentage_24h"),
                "alert_color": early_risk["color"],
                "alert_label": early_risk["label"],
                "risk_percentage": early_risk["risk_percentage"],
                "short_note": early_risk["reasons"][0] if early_risk["reasons"] else "",
            }
        )

    return {
        "coins": enriched,
        "count": len(enriched),
        "aviso_tendencias": TRENDING_WARNING,
        "disclaimer": EDUCATIONAL_DISCLAIMER,
        "cached": cached,
    }


@app.get("/api/historial")
async def obtener_historial() -> dict[str, Any]:
    items = get_recent_history(limit=8)
    return {
        "items": items,
        "count": len(items),
    }


@app.post("/api/asistente/perfil")
async def crear_perfil_asistente(body: PerfilRequest) -> dict[str, Any]:
    try:
        profile = build_user_profile(
            experiencia=body.experiencia,
            reaccion_caidas=body.reaccion_caidas,
            objetivo=body.objetivo,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return profile


@app.post("/api/asistente/consulta")
async def consultar_asistente(body: ConsultaRequest) -> dict[str, Any]:
    coin_context = body.coin_data

    # Si solo enviaron coin_id sin coin_data, intentamos enriquecerlo con datos reales (en caché si ya existe)
    if coin_context is None and body.coin_id:
        try:
            details, cached = await market_client.get_coin_details(body.coin_id)
            coin_context = _build_analysis_payload(details, cached)
        except MarketClientError:
            coin_context = None

    response = answer_question(tema=body.tema, coin_context=coin_context)
    return {
        **response,
        "coin_quick_questions": COIN_QUICK_QUESTIONS,
        "general_quick_questions": GENERAL_QUICK_QUESTIONS,
        "onboarding_questions": ONBOARDING_QUESTIONS,
    }


@app.get("/api/mercado")
async def obtener_mercado_top(
    limite: int = Query(default=50, ge=10, le=100, description="Cantidad de criptomonedas principales"),
) -> dict[str, Any]:
    coins_raw, cached = await market_client.get_top_market_coins(limit=limite)
    items: list[dict[str, Any]] = []
    for c in coins_raw:
        risk = evaluate_risk(
            market_cap_rank=c.get("market_cap_rank"),
            price_change_percentage_24h=c.get("price_change_percentage_24h"),
            price_change_percentage_30d=c.get("price_change_percentage_30d"),
            total_volume_usd=c.get("total_volume_usd"),
            market_cap_usd=c.get("market_cap_usd"),
            ath_change_percentage=c.get("ath_change_percentage"),
            coin_name=c.get("name") or "Activo",
        )
        items.append(
            {
                "id": c["id"],
                "name": c["name"],
                "symbol": c["symbol"],
                "image": c.get("image", ""),
                "market_cap_rank": c.get("market_cap_rank"),
                "price_usd": c.get("price_usd"),
                "market_cap_usd": c.get("market_cap_usd"),
                "total_volume_usd": c.get("total_volume_usd"),
                "price_change_percentage_24h": c.get("price_change_percentage_24h"),
                "price_change_percentage_7d": c.get("price_change_percentage_7d"),
                "price_change_percentage_30d": c.get("price_change_percentage_30d"),
                "ath_change_percentage": c.get("ath_change_percentage"),
                "sparkline_7d": c.get("sparkline_7d", []),
                "risk_color": risk["color"],
                "risk_label": risk["label"],
                "risk_score": risk["score"],
                "risk_percentage": risk["risk_percentage"],
            }
        )

    return {
        "coins": items,
        "count": len(items),
        "cached": cached,
        "disclaimer": EDUCATIONAL_DISCLAIMER,
    }


@app.get("/api/sentimiento")
async def obtener_sentimiento_mercado() -> dict[str, Any]:
    (fg_data, fg_cached), (global_data, global_cached) = await asyncio.gather(
        market_client.get_fear_and_greed(),
        market_client.get_global_market_stats(),
    )
    return {
        "fear_and_greed": fg_data,
        "global_market": global_data,
        "cached": fg_cached and global_cached,
        "disclaimer": EDUCATIONAL_DISCLAIMER,
    }


@app.get("/api/noticias")
async def obtener_noticias(
    categoria: str = Query(
        default="todas",
        description="todas | cripto | politica | evento | independientes | alto_impacto",
    ),
    moneda: Optional[str] = Query(default=None, max_length=60, description="Filtrar por moneda o tema"),
    limite: int = Query(default=60, ge=1, le=100),
    refresh: bool = Query(default=False),
) -> dict[str, Any]:
    return await news_client.get_filtered_news(
        categoria=categoria,
        moneda=moneda,
        limite=limite,
        force_refresh=refresh,
    )


@app.get("/api/noticias/{news_id}")
async def obtener_detalle_noticia(news_id: str) -> dict[str, Any]:
    detail = await news_client.get_article_detail(news_id=news_id, market_client=market_client)
    if not detail:
        raise HTTPException(
            status_code=404,
            detail="No encontramos esa noticia en el feed reciente. Actualiza las noticias e inténtalo de nuevo.",
        )
    return detail


@app.get("/api/eventos")
async def obtener_eventos_notificaciones(
    limite: int = Query(default=15, ge=1, le=25),
    refresh: bool = Query(default=False),
) -> dict[str, Any]:
    return await news_client.get_crypto_events_notifications(
        limite=limite,
        force_refresh=refresh,
    )

