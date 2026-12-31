"""Pruebas unitarias para el motor determinístico de Noticias, Política y Eventos."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from guide_assistant import answer_question
from news_engine import analyze_news_impact, detect_mentioned_coins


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
    assert res["event_type"] == "Seguridad / Alerta"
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

