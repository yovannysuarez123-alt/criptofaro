"""Motor determinístico del Semáforo de Riesgo para CriptoFaro.

Traduce métricas reales de mercado (CoinGecko) en una evaluación visual
de 0 a 8 puntos, un porcentaje de riesgo (10% a 100%) y explicaciones
en español cotidiano sin asesoría financiera.
"""

from __future__ import annotations

from typing import Any, Optional

MAX_RISK_POINTS = 8

EDUCATIONAL_DISCLAIMER = (
    "Herramienta 100% educativa e informativa. No constituye asesoría financiera "
    "ni recomendación de inversión. Toda criptomoneda conlleva riesgo de pérdida."
)

METRIC_TOOLTIPS: dict[str, str] = {
    "ranking": (
        "Posición de la moneda según su valor total en el mercado (capitalización). "
        "Mientras más cerca del #1, más grande y consolidado suele ser el proyecto."
    ),
    "capitalizacion": (
        "Capitalización: es el valor total de todas las monedas en circulación "
        "multiplicado por su precio actual; sirve para medir el tamaño de la moneda."
    ),
    "variacion_24h": (
        "Cuánto subió o bajó el precio en las últimas 24 horas. Refleja la "
        "volatilidad diaria, es decir, qué tan bruscos son sus cambios de precio."
    ),
    "variacion_30d": (
        "Cambio acumulado del precio durante los últimos 30 días. Ayuda a ver si "
        "la moneda viene tranquila o atravesando montañas rusas."
    ),
    "liquidez": (
        "Liquidez: relación entre el dinero movido en las últimas 24 horas y el "
        "tamaño total de la moneda. Si es baja, mover dinero puede alterar mucho el precio."
    ),
    "ath": (
        "ATH significa 'máximo histórico': el precio más alto que alcanzó esta moneda "
        "en toda su historia, y qué porcentaje ha caído desde ese punto."
    ),
    "grafico_7d": (
        "Muestra cómo se movió el precio real durante los últimos 7 días. Sirve para ver "
        "el ritmo reciente de la moneda, pero el pasado nunca asegura lo que pasará mañana."
    ),
}


def _safe_float(value: Any) -> Optional[float]:
    if value is None:
        return None
    try:
        num = float(value)
        if num != num:  # NaN check
            return None
        return num
    except (TypeError, ValueError):
        return None


def _safe_int(value: Any) -> Optional[int]:
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _format_pct(value: Optional[float]) -> str:
    if value is None:
        return "sin dato"
    sign = "+" if value > 0 else ""
    return f"{sign}{value:.1f}%"


def evaluate_risk(
    market_cap_rank: Optional[int],
    price_change_percentage_24h: Optional[float] = None,
    price_change_percentage_30d: Optional[float] = None,
    total_volume_usd: Optional[float] = None,
    market_cap_usd: Optional[float] = None,
    ath_change_percentage: Optional[float] = None,
    coin_name: str = "esta moneda",
) -> dict[str, Any]:
    """Calcula el semáforo de riesgo y el puntaje porcentual de forma 100% determinística.

    Reglas exactas (máximo 8 puntos):
    - Tamaño de mercado (market_cap_rank):
      * 1 a 30: +0 puntos
      * 31 a 150: +1 punto
      * > 150 o None: +3 puntos
    - Volatilidad (|24h| y |30d|):
      * >= 12% en 24h o >= 45% en 30d: +3 puntos
      * >= 6% en 24h o >= 25% en 30d: +1 punto
      * Menor a lo anterior: +0 puntos
    - Liquidez (total_volume_usd / market_cap_usd):
      * Si market_cap_usd > 0 y (total_volume_usd / market_cap_usd) < 0.01: +1 punto
    - Caída desde máximo histórico (ath_change_percentage):
      * Si ath_change_percentage <= -80: +1 punto y razón explicativa clara
    - Porcentaje visual:
      * min(100, max(10, round((puntos / 8) * 100)))
    - Clasificación:
      * 0 a 1 puntos -> VERDE ("Riesgo moderado dentro de cripto")
      * 2 a 3 puntos -> AMARILLO ("Precaución")
      * 4 o más puntos -> ROJO ("Riesgo muy alto")
    """
    rank = _safe_int(market_cap_rank)
    change_24h = _safe_float(price_change_percentage_24h)
    change_30d = _safe_float(price_change_percentage_30d)
    volume_usd = _safe_float(total_volume_usd)
    mcap_usd = _safe_float(market_cap_usd)
    ath_change = _safe_float(ath_change_percentage)

    puntos = 0
    reasons: list[str] = []

    # 1. Tamaño de mercado (market_cap_rank)
    if rank is not None and 1 <= rank <= 30:
        rank_points = 0
        rank_summary = (
            f"Tamaño consolidado: ocupa el puesto #{rank} del mercado "
            "(ranking mide qué tan grande es frente a todas las demás criptomonedas)."
        )
        reasons.append(rank_summary)
    elif rank is not None and 31 <= rank <= 150:
        rank_points = 1
        rank_summary = (
            f"Tamaño mediano: ocupa el puesto #{rank} del mercado. Es conocida, "
            "pero más sensible a sacudidas que las 30 monedas más grandes."
        )
        reasons.append(rank_summary)
    else:
        rank_points = 3
        if rank is None or rank <= 0:
            rank_summary = (
                "Sin puesto claro en el ranking principal: suele tratarse de un proyecto "
                "muy pequeño o muy reciente, donde el riesgo de caídas bruscas es mucho mayor."
            )
        else:
            rank_summary = (
                f"Tamaño pequeño o emergente: está en el puesto #{rank} del mercado "
                "(por debajo del top 150). Las monedas más pequeñas suelen moverse de forma impredecible."
            )
        reasons.append(rank_summary)
    puntos += rank_points

    # 2. Volatilidad (|24h| y |30d|)
    abs_24h = abs(change_24h) if change_24h is not None else 0.0
    abs_30d = abs(change_30d) if change_30d is not None else 0.0

    if abs_24h >= 12.0 or abs_30d >= 45.0:
        vol_points = 3
        vol_summary = (
            f"Volatilidad muy alta (cambios bruscos de precio): se movió {_format_pct(change_24h)} "
            f"en 24 horas y {_format_pct(change_30d)} en 30 días. Su precio puede subir o caer fuerte en poco tiempo."
        )
        reasons.append(vol_summary)
    elif abs_24h >= 6.0 or abs_30d >= 25.0:
        vol_points = 1
        vol_summary = (
            f"Volatilidad notable (saltos visibles en el precio): cambió {_format_pct(change_24h)} "
            f"en 24 horas y {_format_pct(change_30d)} en 30 días. Conviene observarla con calma."
        )
        reasons.append(vol_summary)
    else:
        vol_points = 0
        if change_24h is None and change_30d is None:
            vol_summary = (
                "Sin datos recientes de variación de precio para medir su volatilidad exacta."
            )
        else:
            vol_summary = (
                f"Volatilidad contenida para el mundo cripto: varió {_format_pct(change_24h)} "
                f"en 24 horas y {_format_pct(change_30d)} en 30 días."
            )
        reasons.append(vol_summary)
    puntos += vol_points

    # 3. Liquidez (total_volume_usd / market_cap_usd)
    liquidity_ratio: Optional[float] = None
    if mcap_usd is not None and mcap_usd > 0 and volume_usd is not None:
        liquidity_ratio = volume_usd / mcap_usd
        if liquidity_ratio < 0.01:
            liq_points = 1
            liq_summary = (
                f"Liquidez baja ({liquidity_ratio * 100:.2f}% de su tamaño movido en 24h): "
                "hay poco intercambio activo, lo que hace que el precio sea más fácil de alterar de golpe."
            )
            reasons.append(liq_summary)
        else:
            liq_points = 0
            liq_summary = (
                f"Liquidez saludable ({liquidity_ratio * 100:.2f}% de su tamaño movido en 24h): "
                "circula suficiente actividad diaria para que el precio no salte por un solo movimiento."
            )
            reasons.append(liq_summary)
    else:
        liq_points = 0
        liq_summary = (
            "No hay datos completos de capitalización y volumen para calcular su relación de liquidez."
        )
    puntos += liq_points

    # 4. Caída desde máximo histórico (ATH)
    if ath_change is not None and ath_change <= -80.0:
        ath_points = 1
        ath_summary = (
            f"Caída profunda desde su máximo histórico (ATH): hoy está {abs(ath_change):.1f}% "
            "por debajo del precio más alto que alcanzó alguna vez. Eso demuestra que ha perdido gran parte "
            "de su valor previo y que nada garantiza que vuelva a ese nivel."
        )
        reasons.append(ath_summary)
    else:
        ath_points = 0
        if ath_change is not None:
            ath_summary = (
                f"Distancia a su máximo histórico (ATH): está a {_format_pct(ath_change)} "
                "del precio más alto que ha tenido en su historia."
            )
        else:
            ath_summary = "Sin dato disponible de máximo histórico (ATH)."
    puntos += ath_points

    # Porcentaje visual de riesgo
    risk_percentage = min(100, max(10, round((puntos / MAX_RISK_POINTS) * 100)))

    # Clasificación del semáforo
    if puntos <= 1:
        color = "VERDE"
        label = "Riesgo moderado dentro de cripto"
        what_it_means = (
            f"{coin_name} muestra señales de mayor estabilidad relativa frente al resto del mercado cripto. "
            "Eso NO significa que sea segura ni libre de pérdidas: incluso las monedas en verde pueden "
            "bajar bastante en un mal mes. Es un buen punto de partida para aprender cómo se comporta el mercado."
        )
    elif puntos <= 3:
        color = "AMARILLO"
        label = "Precaución"
        what_it_means = (
            f"{coin_name} tiene señales mixtas: puede tener movimientos bruscos, un tamaño intermedio o "
            "una caída fuerte acumulada. Si estás empezando, tómate tiempo para entender bien cómo funciona "
            "antes de arriesgar dinero que no estés dispuesto a perder."
        )
    else:
        color = "ROJO"
        label = "Riesgo muy alto"
        what_it_means = (
            f"{coin_name} reúne varias señales de alerta a la vez (como tamaño muy pequeño, saltos extremos "
            "de precio, poca liquidez o desplome desde su pico histórico). Para alguien que está aprendiendo, "
            "es el tipo de activo donde más fácil resulta perder gran parte del dinero en poco tiempo."
        )

    return {
        "color": color,
        "label": label,
        "score": puntos,
        "max_score": MAX_RISK_POINTS,
        "risk_percentage": risk_percentage,
        "reasons": reasons,
        "what_it_means": what_it_means,
        "liquidity_ratio": round(liquidity_ratio, 6) if liquidity_ratio is not None else None,
        "breakdown": {
            "tamano_mercado": {"points": rank_points, "detail": rank_summary},
            "volatilidad": {"points": vol_points, "detail": vol_summary},
            "liquidez": {"points": liq_points, "detail": liq_summary},
            "caida_ath": {"points": ath_points, "detail": ath_summary},
        },
    }


def compare_coin_analyses(
    analysis_a: dict[str, Any],
    analysis_b: dict[str, Any],
) -> dict[str, Any]:
    """Compara dos monedas ya evaluadas en español cotidiano y sin asesoría financiera."""
    coin_a = analysis_a["coin"]
    coin_b = analysis_b["coin"]
    metrics_a = analysis_a["metrics"]
    metrics_b = analysis_b["metrics"]
    risk_a = analysis_a["risk"]
    risk_b = analysis_b["risk"]

    name_a = coin_a["name"]
    name_b = coin_b["name"]
    score_a = int(risk_a["score"])
    score_b = int(risk_b["score"])

    if score_a < score_b:
        headline = (
            f"En este momento, {name_a} muestra menos señales de riesgo ({risk_a['color']}, "
            f"{score_a}/8 pts) que {name_b} ({risk_b['color']}, {score_b}/8 pts)."
        )
    elif score_b < score_a:
        headline = (
            f"En este momento, {name_b} muestra menos señales de riesgo ({risk_b['color']}, "
            f"{score_b}/8 pts) que {name_a} ({risk_a['color']}, {score_a}/8 pts)."
        )
    else:
        headline = (
            f"Ambas monedas marcan el mismo nivel actual de riesgo ({score_a}/8 pts · {risk_a['color']})."
        )

    highlights: list[str] = []

    # 1. Tamaño / Ranking
    rank_a = metrics_a.get("market_cap_rank")
    rank_b = metrics_b.get("market_cap_rank")
    if rank_a and rank_b:
        bigger = name_a if rank_a < rank_b else name_b
        highlights.append(
            f"Tamaño en el mercado (ranking): {name_a} está en #{rank_a} y {name_b} en #{rank_b}. "
            f"{bigger} es un proyecto más grande y consolidado hoy."
        )
    elif rank_a or rank_b:
        ranked = name_a if rank_a else name_b
        unranked = name_b if rank_a else name_a
        highlights.append(
            f"Tamaño en el mercado: {ranked} tiene ranking consolidado, mientras que {unranked} "
            "no figura en los puestos principales (mayor incertidumbre)."
        )

    # 2. Volatilidad 30d
    ch30_a = _safe_float(metrics_a.get("price_change_percentage_30d"))
    ch30_b = _safe_float(metrics_b.get("price_change_percentage_30d"))
    if ch30_a is not None and ch30_b is not None:
        calmer = name_a if abs(ch30_a) <= abs(ch30_b) else name_b
        highlights.append(
            f"Volatilidad del último mes (30d): {name_a} se movió {_format_pct(ch30_a)} y {name_b} "
            f"{_format_pct(ch30_b)}. {calmer} tuvo sacudidas menos bruscas recientemente."
        )

    # 3. Liquidez diaria
    liq_a = _safe_float(metrics_a.get("liquidity_ratio"))
    liq_b = _safe_float(metrics_b.get("liquidity_ratio"))
    if liq_a is not None and liq_b is not None:
        more_liquid = name_a if liq_a >= liq_b else name_b
        highlights.append(
            f"Liquidez diaria (movimiento vs tamaño): {name_a} mueve {liq_a * 100:.2f}% diario y "
            f"{name_b} {liq_b * 100:.2f}%. {more_liquid} presenta mayor actividad relativa hoy."
        )

    # 4. Caída desde máximo histórico (ATH)
    ath_a = _safe_float(metrics_a.get("ath_change_percentage"))
    ath_b = _safe_float(metrics_b.get("ath_change_percentage"))
    if ath_a is not None and ath_b is not None:
        highlights.append(
            f"Distancia al máximo histórico (ATH): {name_a} está a {_format_pct(ath_a)} de su pico "
            f"y {name_b} a {_format_pct(ath_b)}. Ninguna garantiza volver a su máximo pasado."
        )

    return {
        "headline": headline,
        "highlights": highlights,
        "takeaway": (
            "Comparar dos monedas lado a lado sirve para notar diferencias de tamaño y estabilidad. "
            "Recuerda: tener menos puntos de riesgo no significa 'cero riesgo' ni es una invitación a actuar."
        ),
        "disclaimer": EDUCATIONAL_DISCLAIMER,
    }

