"""Pruebas unitarias para el asistente educativo 'Faro' (guide_assistant.py)."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from guide_assistant import (
    COIN_QUICK_QUESTIONS,
    GENERAL_QUICK_QUESTIONS,
    answer_question,
    build_user_profile,
)
from risk_engine import evaluate_risk


def _sample_coin_context() -> dict:
    risk = evaluate_risk(
        market_cap_rank=1,
        price_change_percentage_24h=2.4,
        price_change_percentage_30d=-11.5,
        total_volume_usd=30_000_000_000,
        market_cap_usd=1_000_000_000_000,
        ath_change_percentage=-18.0,
        coin_name="Bitcoin",
    )
    return {
        "coin": {"id": "bitcoin", "name": "Bitcoin", "symbol": "BTC", "categories": ["Layer 1"]},
        "metrics": {
            "price_usd": 65000.0,
            "market_cap_rank": 1,
            "market_cap_usd": 1_000_000_000_000,
            "total_volume_usd": 30_000_000_000,
            "price_change_percentage_24h": 2.4,
            "price_change_percentage_30d": -11.5,
            "ath_usd": 79000.0,
            "ath_change_percentage": -18.0,
            "liquidity_ratio": 0.03,
        },
        "risk": risk,
    }


def test_perfil_principiante_con_etiquetas_exactas():
    profile = build_user_profile(
        experiencia="Cero (es mi primera vez)",
        reaccion_caidas="Me asustaría si baja 20%",
        objetivo="Aprender sin arriesgar",
    )
    assert profile["nombre_perfil"] == "Aprendiz Observador"
    assert len(profile["reglas_de_oro"]) == 3
    assert len(profile["monedas_ejemplo"]) == 3
    assert all("id" in c and "name" in c and "symbol" in c for c in profile["monedas_ejemplo"])
    assert "educativa" in profile["aviso_educativo"].lower()


def test_perfil_explorador_cauteloso_con_claves_cortas():
    profile = build_user_profile(
        experiencia="basico",
        reaccion_caidas="asustaria",
        objetivo="grandes",
    )
    assert profile["nombre_perfil"] == "Explorador Cauteloso"
    assert len(profile["reglas_de_oro"]) == 3
    assert len(profile["monedas_ejemplo"]) == 3


def test_perfil_navegante_consciente():
    profile = build_user_profile(
        experiencia="Ya he comprado antes",
        reaccion_caidas="Entiendo que puede bajar mucho",
        objetivo="Explorar proyectos nuevos con cuidado",
    )
    assert profile["nombre_perfil"] == "Navegante Consciente"
    assert len(profile["reglas_de_oro"]) == 3
    assert len(profile["monedas_ejemplo"]) == 3


def test_perfil_opcion_invalida_lanza_error():
    with pytest.raises(ValueError):
        build_user_profile(
            experiencia="opcion inexistente",
            reaccion_caidas="Me asustaría si baja 20%",
            objetivo="Aprender sin arriesgar",
        )


@pytest.mark.parametrize("question", COIN_QUICK_QUESTIONS)
def test_respuestas_contextuales_con_moneda(question):
    ctx = _sample_coin_context()
    ans = answer_question(question, coin_context=ctx)
    assert ans["titulo"]
    assert ans["respuesta"]
    assert len(ans["puntos_clave"]) >= 2
    combined = " ".join([ans["titulo"], ans["respuesta"], *ans["puntos_clave"]]).lower()
    assert "bitcoin" in combined
    assert "compra" not in combined
    assert "vende" not in combined


@pytest.mark.parametrize("question", COIN_QUICK_QUESTIONS)
def test_respuestas_contextuales_sin_moneda_guian_al_usuario(question):
    ans = answer_question(question, coin_context=None)
    assert "elige una moneda" in ans["titulo"].lower()
    assert len(ans["puntos_clave"]) >= 1


@pytest.mark.parametrize("question", GENERAL_QUICK_QUESTIONS)
def test_respuestas_generales_siempre_disponibles(question):
    ans = answer_question(question, coin_context=None)
    assert ans["titulo"]
    assert ans["respuesta"]
    assert len(ans["puntos_clave"]) >= 3
    combined = " ".join([ans["titulo"], ans["respuesta"], *ans["puntos_clave"]]).lower()
    assert "compra" not in combined
    assert "vende" not in combined


def test_diccionario_explica_terminos_clave():
    ans = answer_question("Diccionario rápido sin palabras raras")
    text = " ".join(ans["puntos_clave"]).lower()
    for term in ("volatilidad", "capitalización", "ranking", "liquidez", "ath"):
        assert term in text


def test_consulta_libre_fallback_amigable():
    ans = answer_question("¿Qué pasa si olvido mi idea?", coin_context=_sample_coin_context())
    assert ans["titulo"]
    assert "bitcoin" in ans["respuesta"].lower()
    assert len(ans["sugerencias"]) >= 3
