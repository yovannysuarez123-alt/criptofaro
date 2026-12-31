"""Pruebas unitarias para el motor determinístico de Noticias, Política, Eventos y Análisis Técnico."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from guide_assistant import answer_question
from news_engine import (
    _extract_paragraphs_from_html,
    analyze_news_impact,
    build_technical_analysis,
    detect_mentioned_coins,
)


def test_detecta_monedas_principales_en_titulares():
    coins = detect_mentioned_coins("Bitcoin supera los 51.000 USD mientras Ethereum y Solana repuntan")
    ids = [c["id"] for c in coins]
    assert "bitcoin" in ids
    assert "ethereum" in ids
    assert "solana" in ids


def test_clasifica_noticia_politica_de_alto_impacto():
    res = analyze_news_impact(
        title="La Reserva Federal mantiene tasas de interés y la Casa Blanca analiza nueva regulación cripto",
        summary="Bitcoin y el mercado global reaccionan a la postura de la Fed.",
        source="Medio Macro",
    )
    assert res["categoria"] == "politica"
    assert res["is_political"] is True
    assert res["nivel_impacto"] == "ALTO"
    assert "Bitcoin" in res["como_afecta_moneda"]
    assert res["como_afecta_mercado"]
    assert res["sugerencia_educativa"]
    combined = " ".join(
        [res["como_afecta_moneda"], res["como_afecta_mercado"], res["sugerencia_educativa"]]
    ).lower()
    assert "compra" not in combined
    assert "vende" not in combined


def test_clasifica_noticia_negativa_de_seguridad():
    res = analyze_news_impact(
        title="Alerta: hackeo y robo millonario en protocolo ligado a Ethereum provoca pérdidas récord",
        summary="",
    )
    assert res["tono_impacto"] == "NEGATIVO"
    assert res["nivel_impacto"] == "ALTO"
    assert res["event_type"] == "Seguridad e Infraestructura"
    assert any(c["id"] == "ethereum" for c in res["monedas_afectadas"])
    combined = " ".join(
        [res["como_afecta_moneda"], res["como_afecta_mercado"], res["sugerencia_educativa"]]
    ).lower()
    assert "compra" not in combined
    assert "vende" not in combined


def test_clasifica_noticia_positiva_cripto():
    res = analyze_news_impact(
        title="Aprobación institucional de nuevo ETF de Solana impulsa adopción y crecimiento",
        summary="",
    )
    assert res["tono_impacto"] == "POSITIVO"
    assert res["nivel_impacto"] == "ALTO"
    assert any(c["id"] == "solana" for c in res["monedas_afectadas"])


def test_faro_explica_noticias_politicas_sin_asesoria():
    ans = answer_question("¿Cómo afectan las noticias políticas y económicas a las criptomonedas?")
    assert "políticas" in ans["titulo"].lower()
    assert len(ans["puntos_clave"]) >= 3
    combined = " ".join([ans["titulo"], ans["respuesta"], *ans["puntos_clave"]]).lower()
    assert "compra" not in combined
    assert "vende" not in combined


def test_sin_falso_positivo_politico_en_palabra_sector():
    res = analyze_news_impact(
        title="Bitcoin supera los 51.000 USD mientras el sector cripto liquida posiciones cortas",
        summary="Fuerte movimiento técnico en el sector de criptomonedas.",
        default_category="cripto",
    )
    assert res["is_political"] is False
    assert res["categoria"] in ("cripto", "evento")


def test_analisis_tecnico_calcula_niveles_y_sin_asesoria():
    article = analyze_news_impact(
        title="Bitcoin consolida tras anuncio de liquidez de la Reserva Federal",
        summary="El activo líder prueba niveles semanales clave.",
    )
    coin_details = {
        "id": "bitcoin",
        "name": "Bitcoin",
        "symbol": "BTC",
        "image": "https://example.com/btc.png",
        "price_usd": 92000.0,
        "market_cap_rank": 1,
        "market_cap_usd": 1_800_000_000_000.0,
        "total_volume_usd": 45_000_000_000.0,
        "price_change_percentage_24h": 2.1,
        "price_change_percentage_7d": 5.4,
        "price_change_percentage_30d": 12.8,
        "ath_usd": 108000.0,
        "ath_change_percentage": -14.8,
        "sparkline_7d": [86000.0, 88000.0, 89500.0, 91000.0, 94000.0, 92000.0],
        "low_7d_usd": 86000.0,
        "high_7d_usd": 94000.0,
        "source": "CoinGecko",
    }

    ta = build_technical_analysis(article, coin_details)
    assert ta["activo_referencia"]["id"] == "bitcoin"
    assert ta["soporte_7d"] == 86000.0
    assert ta["resistencia_7d"] == 94000.0
    assert ta["media_7d"] is not None and 88000.0 < ta["media_7d"] < 92000.0
    assert ta["rango_semanal_pct"] is not None and ta["rango_semanal_pct"] > 9.0
    assert ta["posicion_en_rango_pct"] == 75.0
    assert len(ta["secciones"]) == 4

    all_text = " ".join(s["titulo"] + " " + s["texto"] for s in ta["secciones"]).lower()
    assert "compra" not in all_text
    assert "vende" not in all_text
    assert "soporte" in all_text
    assert "resistencia" in all_text


def test_extraccion_parrafos_html_limpia_ruido():
    html = """
    <html><body>
      <p>Utilizamos cookies para mejorar tu experiencia en este sitio.</p>
      <p>Bitcoin registró un incremento sostenido en el volumen institucional durante la última sesión europea.</p>
      <p>Analistas señalan que la liquidez en derivados se concentra en los niveles clave de la semana actual.</p>
      <p>Suscríbete a nuestro boletín diario para recibir más noticias.</p>
    </body></html>
    """
    paragraphs = _extract_paragraphs_from_html(html)
    assert len(paragraphs) == 2
    assert any("volumen institucional" in p for p in paragraphs)
    assert all("cookies" not in p.lower() for p in paragraphs)
    assert all("boletín" not in p.lower() for p in paragraphs)


def test_evita_falsos_positivos_de_tickers_en_palabras_comunes():
    assert detect_mentioned_coins("El sol brilla mientras la op bancaria ajusta tasas") == []
    found = detect_mentioned_coins("Solana (SOL) y Optimism (OP) aumentan actividad en red")
    ids = [c["id"] for c in found]
    assert "solana" in ids
    assert "optimism" in ids


def test_clasificacion_indice_miedo_y_codicia_sin_asesoria():
    from market_client import classify_fear_and_greed

    cases = [
        (10, "EXTREME_FEAR", "Miedo Extremo"),
        (32, "FEAR", "Miedo"),
        (50, "NEUTRAL", "Neutral"),
        (64, "GREED", "Codicia"),
        (88, "EXTREME_GREED", "Codicia Extrema"),
    ]
    for val, expected_zone, expected_label in cases:
        res = classify_fear_and_greed(val)
        assert res["zone"] == expected_zone
        assert res["label"] == expected_label
        text = res["interpretacion"].lower()
        assert "compra" not in text
        assert "vende" not in text


def test_faro_explica_indice_miedo_y_codicia():
    ans = answer_question("¿Cómo leer el Índice de Miedo y Codicia?")
    assert "miedo y codicia" in ans["titulo"].lower()
    assert len(ans["puntos_clave"]) >= 3
    combined = " ".join([ans["titulo"], ans["respuesta"], *ans["puntos_clave"]]).lower()
    assert "compra" not in combined
    assert "vende" not in combined

