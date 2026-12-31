"""Pruebas unitarias del motor determinístico del Semáforo de Riesgo."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

# Permite ejecutar `pytest` desde cualquier carpeta
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from risk_engine import evaluate_risk


def test_verde_cero_puntos_moneda_grande_y_estable():
    result = evaluate_risk(
        market_cap_rank=1,
        price_change_percentage_24h=1.8,
        price_change_percentage_30d=8.5,
        total_volume_usd=25_000_000_000,
        market_cap_usd=1_000_000_000_000,
        ath_change_percentage=-15.0,
        coin_name="Bitcoin",
    )
    assert result["score"] == 0
    assert result["color"] == "VERDE"
    assert result["label"] == "Riesgo moderado dentro de cripto"
    assert result["risk_percentage"] == 10  # Piso visual mínimo 10%
    assert "Bitcoin" in result["what_it_means"]


def test_verde_un_punto_rango_mediano():
    result = evaluate_risk(
        market_cap_rank=31,  # +1
        price_change_percentage_24h=5.9,
        price_change_percentage_30d=-24.9,
        total_volume_usd=50_000_000,
        market_cap_usd=2_000_000_000,  # ratio 0.025 -> +0
        ath_change_percentage=-79.9,  # +0
        coin_name="Moneda Mediana",
    )
    assert result["score"] == 1
    assert result["color"] == "VERDE"
    assert result["label"] == "Riesgo moderado dentro de cripto"
    assert result["risk_percentage"] == min(100, max(10, round((1 / 8) * 100)))


def test_amarillo_dos_puntos_precaucion():
    result = evaluate_risk(
        market_cap_rank=150,  # +1
        price_change_percentage_24h=-6.0,  # +1 (borde exacto >= 6%)
        price_change_percentage_30d=10.0,
        total_volume_usd=10_000_000,
        market_cap_usd=1_000_000_000,  # ratio exacto 0.01 -> +0
        ath_change_percentage=-50.0,
        coin_name="Proyecto Medio",
    )
    assert result["score"] == 2
    assert result["color"] == "AMARILLO"
    assert result["label"] == "Precaución"
    assert result["risk_percentage"] == 25


def test_amarillo_tres_puntos_con_baja_liquidez_y_ath():
    result = evaluate_risk(
        market_cap_rank=80,  # +1
        price_change_percentage_24h=2.0,
        price_change_percentage_30d=5.0,
        total_volume_usd=500_000,
        market_cap_usd=100_000_000,  # ratio 0.005 < 0.01 -> +1
        ath_change_percentage=-80.0,  # borde exacto <= -80 -> +1
        coin_name="Moneda Caída",
    )
    assert result["score"] == 3
    assert result["color"] == "AMARILLO"
    assert result["label"] == "Precaución"
    assert result["risk_percentage"] == 38
    assert any("máximo histórico" in reason.lower() or "ath" in reason.lower() for reason in result["reasons"])


def test_rojo_cuatro_puntos_umbral_exacto():
    result = evaluate_risk(
        market_cap_rank=151,  # +3 (> 150)
        price_change_percentage_24h=2.0,
        price_change_percentage_30d=-25.0,  # +1 (borde exacto >= 25%)
        total_volume_usd=5_000_000,
        market_cap_usd=50_000_000,  # ratio 0.10 -> +0
        ath_change_percentage=-40.0,
        coin_name="Proyecto Pequeño",
    )
    assert result["score"] == 4
    assert result["color"] == "ROJO"
    assert result["label"] == "Riesgo muy alto"
    assert result["risk_percentage"] == 50


def test_rojo_ocho_puntos_riesgo_maximo():
    result = evaluate_risk(
        market_cap_rank=None,  # +3
        price_change_percentage_24h=-12.0,  # +3 (borde exacto >= 12%)
        price_change_percentage_30d=65.0,
        total_volume_usd=10_000,
        market_cap_usd=5_000_000,  # ratio 0.002 < 0.01 -> +1
        ath_change_percentage=-94.5,  # +1
        coin_name="Token Experimental",
    )
    assert result["score"] == 8
    assert result["color"] == "ROJO"
    assert result["label"] == "Riesgo muy alto"
    assert result["risk_percentage"] == 100
    assert result["breakdown"]["caida_ath"]["points"] == 1
    assert result["breakdown"]["liquidez"]["points"] == 1


def test_casos_borde_none_y_ceros_sin_errores():
    # No debe lanzar ZeroDivisionError ni TypeError cuando faltan datos
    result = evaluate_risk(
        market_cap_rank=None,  # +3
        price_change_percentage_24h=None,
        price_change_percentage_30d=None,
        total_volume_usd=None,
        market_cap_usd=0.0,  # market_cap <= 0 -> no suma liquidez
        ath_change_percentage=None,
        coin_name="Moneda Sin Datos",
    )
    assert result["score"] == 3
    assert result["color"] == "AMARILLO"
    assert result["liquidity_ratio"] is None
    assert 10 <= result["risk_percentage"] <= 100


@pytest.mark.parametrize(
    "change_24h,change_30d,expected_vol_points",
    [
        (5.99, 24.99, 0),
        (-6.0, 0.0, 1),
        (0.0, -25.0, 1),
        (12.0, 0.0, 3),
        (0.0, -45.0, 3),
    ],
)
def test_bordes_de_volatilidad(change_24h, change_30d, expected_vol_points):
    result = evaluate_risk(
        market_cap_rank=10,  # +0
        price_change_percentage_24h=change_24h,
        price_change_percentage_30d=change_30d,
        total_volume_usd=100_000_000,
        market_cap_usd=1_000_000_000,
        ath_change_percentage=-10.0,
    )
    assert result["breakdown"]["volatilidad"]["points"] == expected_vol_points


def test_sin_asesoria_financiera_en_textos():
    result = evaluate_risk(
        market_cap_rank=1,
        price_change_percentage_24h=1.0,
        price_change_percentage_30d=4.0,
        total_volume_usd=20_000_000_000,
        market_cap_usd=800_000_000_000,
        ath_change_percentage=-10.0,
        coin_name="Bitcoin",
    )
    combined = " ".join([result["what_it_means"], *result["reasons"]]).lower()
    assert "compra" not in combined
    assert "vende" not in combined


def test_comparar_dos_monedas_educativo_y_deterministico():
    from risk_engine import compare_coin_analyses

    btc_risk = evaluate_risk(
        market_cap_rank=1,
        price_change_percentage_24h=1.5,
        price_change_percentage_30d=8.0,
        total_volume_usd=25_000_000_000,
        market_cap_usd=1_000_000_000_000,
        ath_change_percentage=-15.0,
        coin_name="Bitcoin",
    )
    meme_risk = evaluate_risk(
        market_cap_rank=210,
        price_change_percentage_24h=-16.0,
        price_change_percentage_30d=70.0,
        total_volume_usd=100_000,
        market_cap_usd=20_000_000,
        ath_change_percentage=-88.0,
        coin_name="MemeToken",
    )
    analysis_a = {
        "coin": {"id": "bitcoin", "name": "Bitcoin", "symbol": "BTC"},
        "metrics": {
            "market_cap_rank": 1,
            "price_change_percentage_30d": 8.0,
            "liquidity_ratio": btc_risk["liquidity_ratio"],
            "ath_change_percentage": -15.0,
        },
        "risk": btc_risk,
    }
    analysis_b = {
        "coin": {"id": "memetoken", "name": "MemeToken", "symbol": "MEME"},
        "metrics": {
            "market_cap_rank": 210,
            "price_change_percentage_30d": 70.0,
            "liquidity_ratio": meme_risk["liquidity_ratio"],
            "ath_change_percentage": -88.0,
        },
        "risk": meme_risk,
    }

    summary = compare_coin_analyses(analysis_a, analysis_b)
    assert "Bitcoin" in summary["headline"]
    assert "MemeToken" in summary["headline"]
    assert len(summary["highlights"]) == 4
    combined = " ".join([summary["headline"], *summary["highlights"], summary["takeaway"]]).lower()
    assert "compra" not in combined
    assert "vende" not in combined

