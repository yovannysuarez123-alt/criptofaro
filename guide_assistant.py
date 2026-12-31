"""Asistente Guía 'Faro' 100% determinístico y educativo para principiantes.

Ofrece:
1. Test de perfil personal de 3 preguntas ('Mi Guía Personal') con reglas de oro
   y 3 monedas de ejemplo para practicar sin presión.
2. Respuestas guiadas contextuales basadas en la moneda abierta en el semáforo
   y preguntas generales de seguridad y conceptos básicos.
"""

from __future__ import annotations

import unicodedata
from typing import Any, Optional

from risk_engine import EDUCATIONAL_DISCLAIMER

ONBOARDING_QUESTIONS: list[dict[str, Any]] = [
    {
        "id": "experiencia",
        "pregunta": "¿Cuánta experiencia tienes con criptomonedas?",
        "opciones": [
            {"value": "cero", "label": "Cero (es mi primera vez)"},
            {"value": "basico", "label": "Sé lo básico"},
            {"value": "intermedio", "label": "Ya he comprado antes"},
        ],
    },
    {
        "id": "reaccion_caidas",
        "pregunta": "Si una moneda baja un 20% en una semana, ¿cómo te sentirías?",
        "opciones": [
            {"value": "asustaria", "label": "Me asustaría si baja 20%"},
            {"value": "aguanto", "label": "Lo aguanto si entiendo por qué"},
            {"value": "entiendo", "label": "Entiendo que puede bajar mucho"},
        ],
    },
    {
        "id": "objetivo",
        "pregunta": "¿Qué quieres hacer hoy en CriptoFaro?",
        "opciones": [
            {"value": "aprender", "label": "Aprender sin arriesgar"},
            {"value": "grandes", "label": "Entender monedas grandes"},
            {"value": "nuevos", "label": "Explorar proyectos nuevos con cuidado"},
        ],
    },
]

COIN_QUICK_QUESTIONS: list[str] = [
    "Explícame esta moneda como si tuviera 12 años",
    "¿Por qué tiene este color en el semáforo?",
    "¿Qué significa su movimiento de los últimos 30 días?",
    "¿Qué debo revisar antes de arriesgar dinero aquí?",
]

GENERAL_QUICK_QUESTIONS: list[str] = [
    "¿Cómo evito caer en estafas?",
    "¿Por qué los proyectos nuevos son tan riesgosos?",
    "¿Qué significa cada color del semáforo?",
    "Diccionario rápido sin palabras raras",
]

# Mapeo flexible que acepta tanto las etiquetas exactas como códigos cortos
_EXPERIENCIA_MAP: dict[str, str] = {
    "cero": "cero",
    "cero (es mi primera vez)": "cero",
    "primera vez": "cero",
    "basico": "basico",
    "se lo basico": "basico",
    "intermedio": "intermedio",
    "ya he comprado antes": "intermedio",
}

_REACCION_MAP: dict[str, str] = {
    "asustaria": "asustaria",
    "me asustaria si baja 20%": "asustaria",
    "aguanto": "aguanto",
    "lo aguanto si entiendo por que": "aguanto",
    "entiendo": "entiendo",
    "entiendo que puede bajar mucho": "entiendo",
}

_OBJETIVO_MAP: dict[str, str] = {
    "aprender": "aprender",
    "aprender sin arriesgar": "aprender",
    "grandes": "grandes",
    "entender monedas grandes": "grandes",
    "nuevos": "nuevos",
    "explorar proyectos nuevos con cuidado": "nuevos",
}

# Descripciones ejecutivas y claras para los activos de mayor capitalización
_PLAIN_COIN_STORIES: dict[str, str] = {
    "bitcoin": (
        "Red descentralizada pionera basada en prueba de trabajo (Proof of Work) y emisión máxima "
        "fija de 21 millones de unidades. Actúa como referencia principal de liquidez y reserva digital "
        "dentro del ecosistema cripto."
    ),
    "ethereum": (
        "Infraestructura líder de contratos inteligentes y aplicaciones descentralizadas (DeFi, stablecoins "
        "y tokenización). Su activo nativo, Ether (ETH), se utiliza para liquidar comisiones de red y "
        "asegurar el consenso."
    ),
    "solana": (
        "Blockchain de capa 1 diseñada para alto rendimiento de transacciones y comisiones reducidas, "
        "con fuerte actividad en finanzas descentralizadas y mercados en cadena. Suele mostrar mayor "
        "beta y amplitud de movimiento que Bitcoin."
    ),
    "binancecoin": (
        "Activo nativo del ecosistema BNB Chain, utilizado para comisiones de red y servicios dentro "
        "de su infraestructura de intercambio y contratos inteligentes."
    ),
    "ripple": (
        "XRP es el activo nativo del XRP Ledger, enfocado en liquidación rápida de pagos transfronterizos "
        "y transferencia de liquidez institucional con bajo costo operativo."
    ),
    "dogecoin": (
        "Criptomoneda surgida en 2013 a partir de cultura de internet (memecoin) con alta liquidez "
        "minorista. Su cotización suele responder con mayor sensibilidad a flujos especulativos y "
        "catalizadores mediáticos."
    ),
    "pepe": (
        "Token de tipo memecoin sobre Ethereum cuya dinámica de precio depende principalmente de la "
        "liquidez especulativa y el sentimiento de corto plazo, sin flujo de caja subyacente."
    ),
    "cardano": (
        "Red de contratos inteligentes de prueba de participación (Proof of Stake) orientada a desarrollo "
        "formal y gobernanza en cadena con actualizaciones escalonadas."
    ),
    "tether": (
        "Tether (USDT) es una moneda estable (stablecoin) diseñada para mantener paridad 1:1 con el "
        "dólar estadounidense; se emplea como liquidez base y unidad de cuenta en exchanges."
    ),
    "usd-coin": (
        "USD Coin (USDC) es una stablecoin regulada respaldada por reservas en dólares y bonos del "
        "Tesoro de corto plazo, orientada a mantener paridad estable con el dólar."
    ),
    "chainlink": (
        "Red descentralizada de oráculos que conecta contratos inteligentes con datos externos de "
        "mercado, precios e infraestructura financiera tradicional."
    ),
    "avalanche-2": (
        "Plataforma de contratos inteligentes de capa 1 con arquitectura de subredes pensada para "
        "finanzas descentralizadas e implementaciones institucionales."
    ),
    "tron": (
        "Red blockchain de alto volumen de transacciones ampliamente utilizada para liquidación y "
        "transferencia de monedas estables como USDT."
    ),
    "sui": (
        "Blockchain de capa 1 orientada a baja latencia y ejecución paralela de activos digitales "
        "y contratos inteligentes."
    ),
    "the-open-network": (
        "Red descentralizada (TON) integrada con el ecosistema de mensajería Telegram para pagos "
        "y aplicaciones ligeras."
    ),
}


def _normalize(text: str) -> str:
    cleaned = unicodedata.normalize("NFKD", (text or "").strip().lower())
    without_accents = "".join(ch for ch in cleaned if not unicodedata.combining(ch))
    return " ".join(without_accents.split())


def _format_price(price: Optional[float]) -> str:
    if price is None:
        return "precio no disponible"
    if price >= 1:
        return f"${price:,.2f} USD"
    if price >= 0.01:
        return f"${price:,.4f} USD"
    return f"${price:,.8f} USD"


def build_user_profile(
    experiencia: str,
    reaccion_caidas: str,
    objetivo: str,
) -> dict[str, Any]:
    """Construye un perfil educativo personalizado a partir de las 3 respuestas del test."""
    exp_key = _EXPERIENCIA_MAP.get(_normalize(experiencia))
    reac_key = _REACCION_MAP.get(_normalize(reaccion_caidas))
    obj_key = _OBJETIVO_MAP.get(_normalize(objetivo))

    if not exp_key:
        raise ValueError(
            "Respuesta de experiencia no reconocida. Elige una de las tres opciones disponibles."
        )
    if not reac_key:
        raise ValueError(
            "Respuesta sobre reacción ante caídas no reconocida. Elige una de las tres opciones."
        )
    if not obj_key:
        raise ValueError(
            "Respuesta de objetivo no reconocida. Elige una de las tres opciones disponibles."
        )

    # Puntaje interno de cautela (mayor puntaje = más cauteloso)
    caution_score = 0
    if exp_key == "cero":
        caution_score += 2
    elif exp_key == "basico":
        caution_score += 1

    if reac_key == "asustaria":
        caution_score += 2
    elif reac_key == "aguanto":
        caution_score += 1

    if obj_key == "aprender":
        caution_score += 2
    elif obj_key == "grandes":
        caution_score += 1

    if obj_key == "aprender" or caution_score >= 5:
        perfil_id = "aprendiz_observador"
        nombre_perfil = "Aprendiz Observador"
        nivel_cautela = "Máxima tranquilidad"
        descripcion = (
            "Estás en el mejor momento posible: curiosear y aprender sin ninguna prisa. "
            "Tu prioridad ahora no es arriesgar dinero, sino entender por qué se mueven las monedas "
            "y cómo distinguir un proyecto grande de uno muy inestable."
        )
        reglas_de_oro = [
            "Observa primero durante semanas antes de arriesgar un solo dólar: aprender gratis vale mucho más.",
            "Empieza estudiando monedas grandes (puesto #1 al #30 del ranking) para ver cómo funciona el mercado real.",
            "Desconfía de inmediato de cualquiera que te prometa dinero rápido, ganancias fijas o prisa por decidir.",
        ]
        monedas_ejemplo = [
            {
                "id": "bitcoin",
                "name": "Bitcoin",
                "symbol": "BTC",
                "motivo": "La referencia #1 del mercado para entender lo básico.",
            },
            {
                "id": "ethereum",
                "name": "Ethereum",
                "symbol": "ETH",
                "motivo": "Ejemplo de red tecnológica grande y muy usada.",
            },
            {
                "id": "dogecoin",
                "name": "Dogecoin",
                "symbol": "DOGE",
                "motivo": "Útil para comparar cómo se mueve una moneda popular más volátil.",
            },
        ]
    elif obj_key == "nuevos" and reac_key == "entiendo" and exp_key != "cero":
        perfil_id = "navegante_consciente"
        nombre_perfil = "Navegante Consciente"
        nivel_cautela = "Criterio atento"
        descripcion = (
            "Ya sabes que en el mundo cripto las caídas fuertes existen y te interesa analizar "
            "proyectos emergentes con cabeza fría. El mayor peligro en este nivel es dejarse llevar "
            "por la emoción del momento o el ruido en redes sociales."
        )
        reglas_de_oro = [
            "Usa el Radar de Tendencias solo como punto de partida para investigar, nunca como señal automática de acción.",
            "Verifica siempre liquidez (cuánto se mueve al día) y qué tanto cayó desde su máximo histórico (ATH).",
            "Si decides explorar monedas en semáforo Rojo, recuerda que gran parte de los proyectos nuevos fracasan.",
        ]
        monedas_ejemplo = [
            {
                "id": "solana",
                "name": "Solana",
                "symbol": "SOL",
                "motivo": "Proyecto grande pero con movimientos rápidos para practicar lectura de volatilidad.",
            },
            {
                "id": "chainlink",
                "name": "Chainlink",
                "symbol": "LINK",
                "motivo": "Ejemplo de proyecto de infraestructura con uso concreto.",
            },
            {
                "id": "pepe",
                "name": "Pepe",
                "symbol": "PEPE",
                "motivo": "Caso práctico para ver por qué las memecoins suelen encender alertas.",
            },
        ]
    elif obj_key == "grandes" and exp_key in ("basico", "intermedio") and reac_key != "asustaria":
        perfil_id = "analista_prudente"
        nombre_perfil = "Analista Prudente"
        nivel_cautela = "Equilibrado y metódico"
        descripcion = (
            "Prefieres entender bien los fundamentos y concentrarte en las monedas consolidadas "
            "antes de saltar a modas pasajeras. Te ayuda ver números simples traducidos a riesgo real."
        )
        reglas_de_oro = [
            "Mira siempre el movimiento de 30 días junto al de 24 horas para no confundir un buen día con estabilidad.",
            "Revisa la distancia al máximo histórico (ATH): una caída enorme del pasado no garantiza una recuperación futura.",
            "Mantén tu dinero esencial (alquiler, comida, emergencias) completamente separado del mundo cripto.",
        ]
        monedas_ejemplo = [
            {
                "id": "bitcoin",
                "name": "Bitcoin",
                "symbol": "BTC",
                "motivo": "El termómetro principal de todo el ecosistema.",
            },
            {
                "id": "ethereum",
                "name": "Ethereum",
                "symbol": "ETH",
                "motivo": "La segunda moneda más grande por capitalización.",
            },
            {
                "id": "solana",
                "name": "Solana",
                "symbol": "SOL",
                "motivo": "Para comparar volatilidad frente a Bitcoin y Ethereum.",
            },
        ]
    else:
        perfil_id = "explorador_cauteloso"
        nombre_perfil = "Explorador Cauteloso"
        nivel_cautela = "Alto"
        descripcion = (
            "Tienes curiosidad por entender las criptomonedas, pero valoras cuidar tu tranquilidad "
            "y no meterte en terrenos que no entiendes. Tu mejor herramienta es ir paso a paso y "
            "apoyarte en señales claras antes de tomar cualquier decisión."
        )
        reglas_de_oro = [
            "Nunca pongas en cripto dinero que necesites para tus gastos diarios o que te quitaría el sueño perder.",
            "Si el semáforo marca Amarillo o Rojo, detente a leer cada razón antes de seguir adelante.",
            "Aprende primero qué significan volatilidad, liquidez y ranking: con esos tres datos evitarás la mayoría de errores de principiante.",
        ]
        monedas_ejemplo = [
            {
                "id": "bitcoin",
                "name": "Bitcoin",
                "symbol": "BTC",
                "motivo": "Ideal para ver cómo luce un proyecto de gran tamaño.",
            },
            {
                "id": "ethereum",
                "name": "Ethereum",
                "symbol": "ETH",
                "motivo": "Buena referencia para entender monedas con uso tecnológico.",
            },
            {
                "id": "cardano",
                "name": "Cardano",
                "symbol": "ADA",
                "motivo": "Útil para comparar un proyecto mediano/grande y su historial.",
            },
        ]

    # Ajuste contextual si seleccionó explorar proyectos nuevos siendo cauteloso
    if obj_key == "nuevos" and perfil_id != "navegante_consciente":
        reglas_de_oro[2] = (
            "Como te interesan proyectos nuevos pero prefieres cuidarte, usa el Radar de Tendencias "
            "solo para observar y compara siempre su semáforo contra una moneda grande como Bitcoin."
        )

    return {
        "perfil_id": perfil_id,
        "nombre_perfil": nombre_perfil,
        "nivel_cautela": nivel_cautela,
        "descripcion": descripcion,
        "reglas_de_oro": reglas_de_oro,
        "monedas_ejemplo": monedas_ejemplo,
        "respuestas": {
            "experiencia": exp_key,
            "reaccion_caidas": reac_key,
            "objetivo": obj_key,
        },
        "aviso_educativo": EDUCATIONAL_DISCLAIMER,
    }


def _extract_coin_fields(coin_context: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """Normaliza coin_data tanto si viene del payload de /api/analizar como si es plano."""
    if not coin_context or not isinstance(coin_context, dict):
        return None

    coin = coin_context.get("coin") if isinstance(coin_context.get("coin"), dict) else coin_context
    metrics = coin_context.get("metrics") if isinstance(coin_context.get("metrics"), dict) else coin_context
    risk = coin_context.get("risk") if isinstance(coin_context.get("risk"), dict) else coin_context

    coin_id = coin.get("id") or coin_context.get("coin_id") or ""
    name = coin.get("name") or coin_context.get("name")
    symbol = (coin.get("symbol") or coin_context.get("symbol") or "").upper()

    if not name and not coin_id:
        return None

    return {
        "id": str(coin_id).lower(),
        "name": str(name or coin_id).strip(),
        "symbol": symbol,
        "price_usd": metrics.get("price_usd"),
        "market_cap_rank": metrics.get("market_cap_rank"),
        "market_cap_usd": metrics.get("market_cap_usd"),
        "total_volume_usd": metrics.get("total_volume_usd"),
        "change_24h": metrics.get("price_change_percentage_24h"),
        "change_30d": metrics.get("price_change_percentage_30d"),
        "ath_usd": metrics.get("ath_usd"),
        "ath_change": metrics.get("ath_change_percentage"),
        "categories": coin.get("categories") or [],
        "color": risk.get("color"),
        "label": risk.get("label"),
        "score": risk.get("score"),
        "max_score": risk.get("max_score", 8),
        "risk_percentage": risk.get("risk_percentage"),
        "reasons": risk.get("reasons") or [],
        "liquidity_ratio": risk.get("liquidity_ratio"),
    }


def _no_coin_loaded_response() -> dict[str, Any]:
    return {
        "titulo": "Primero elige una moneda en el Semáforo",
        "respuesta": (
            "Todavía no tengo una moneda abierta en tu pantalla para analizarla contigo. "
            "Escribe cualquier nombre o sigla arriba (por ejemplo BTC, ETH o SOL) o toca "
            "una de las monedas rápidas, y en cuanto salga su semáforo pregúntame de nuevo."
        ),
        "puntos_clave": [
            "Puedes buscar por nombre completo (Bitcoin) o abreviatura (BTC).",
            "También puedes tocar cualquier moneda del Radar de Tendencias.",
        ],
        "recordatorio": EDUCATIONAL_DISCLAIMER,
        "sugerencias": GENERAL_QUICK_QUESTIONS[:3],
    }


def answer_question(
    tema: str,
    coin_context: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Genera una respuesta guiada, educativa y determinística de 'Faro'."""
    norm = _normalize(tema)
    coin = _extract_coin_fields(coin_context)

    # 1. Pregunta contextual: resumen ejecutivo del activo
    if (
        "12 anos" in norm
        or "como si tuviera" in norm
        or "explicame esta moneda" in norm
        or "resumen ejecutivo" in norm
        or "resumen de este activo" in norm
        or norm == "explicar_12"
    ):
        if not coin:
            return _no_coin_loaded_response()

        name = coin["name"]
        sym = f" ({coin['symbol']})" if coin["symbol"] else ""
        rank = coin["market_cap_rank"]
        story = _PLAIN_COIN_STORIES.get(coin["id"])

        if not story:
            cats = [c for c in coin["categories"] if isinstance(c, str) and c.strip()][:2]
            cat_hint = f" Pertenece al segmento de {', '.join(cats)}." if cats else ""
            story = (
                f"{name}{sym} es un activo digital descentralizado que cotiza 24/7 en mercados globales.{cat_hint} "
                "Su valoración fluctúa en tiempo real según liquidez, demanda institucional y sentimiento de mercado."
            )

        if rank is not None and rank <= 30:
            size_analogy = (
                f"Capitalización consolidada (puesto #{rank}): forma parte de los 30 activos más grandes "
                "y líquidos del ecosistema."
            )
        elif rank is not None and rank <= 150:
            size_analogy = (
                f"Capitalización intermedia (puesto #{rank}): activo reconocido pero con mayor sensibilidad "
                "a cambios de liquidez que los líderes del Top 30."
            )
        else:
            rank_txt = f"#{rank}" if rank else "fuera del ranking principal"
            size_analogy = (
                f"Capitalización reducida o emergente ({rank_txt}): activos de este rango suelen presentar "
                "alta volatilidad y menor profundidad de mercado."
            )

        return {
            "titulo": f"Resumen ejecutivo · {name}{sym}",
            "respuesta": f"{story} Cotización actual: {_format_price(coin['price_usd'])}.",
            "puntos_clave": [
                size_analogy,
                f"Índice de riesgo actual: {coin['color'] or 'en evaluación'} ({coin['label'] or 'ver desglose'}).",
                "El precio unitario por moneda no refleja el tamaño ni la solidez del proyecto; revisa siempre capitalización y liquidez.",
            ],
            "recordatorio": "Evalúa capitalización, liquidez y volatilidad antes de sacar conclusiones sobre cualquier activo.",
            "sugerencias": [
                "Desglose del índice de riesgo",
                "Lectura de tendencia a 30 días",
                "Factores clave antes de exponerse",
            ],
        }

    # 2. Pregunta contextual: desglose del semáforo de riesgo
    if (
        "este color" in norm
        or "por que tiene" in norm
        or "color en el semaforo" in norm
        or "desglose" in norm
        or "indice de riesgo" in norm
        or norm == "porque_color"
    ):
        if not coin:
            return _no_coin_loaded_response()

        name = coin["name"]
        color = coin["color"] or "sin clasificar"
        score = coin["score"]
        max_score = coin["max_score"]
        pct = coin["risk_percentage"]
        reasons = coin["reasons"] or ["Se evalúan capitalización, volatilidad, liquidez y distancia al ATH."]

        intro = (
            f"{name} registra clasificación {color} ({coin['label'] or ''}) con {score} de {max_score} puntos "
            f"({pct}% en el índice visual), calculada sobre cuatro factores objetivos:"
        )
        return {
            "titulo": f"Desglose del riesgo · {name} ({color})",
            "respuesta": intro,
            "puntos_clave": reasons[:4],
            "recordatorio": (
                "Una clasificación VERDE indica riesgo moderado relativo al mercado cripto, nunca ausencia de riesgo."
            ),
            "sugerencias": [
                "Lectura de tendencia a 30 días",
                "Factores clave antes de exponerse",
                "Metodología del semáforo de riesgo",
            ],
        }

    # 3. Pregunta contextual: tendencia 30 días
    if (
        "30 dias" in norm
        or "ultimos 30" in norm
        or "movimiento" in norm
        or "tendencia" in norm
        or norm == "movimiento_30d"
    ):
        if not coin:
            return _no_coin_loaded_response()

        name = coin["name"]
        ch30 = coin["change_30d"]
        ch24 = coin["change_24h"]

        if ch30 is None:
            respuesta = (
                f"No hay registro completo de variación a 30 días para {name}. "
                "La falta de histórico mensual es frecuente en activos recientes o con poca cobertura de mercado."
            )
            puntos = [
                f"Variación en 24 horas: {ch24:+.1f}%." if ch24 is not None else "Sin dato reciente de 24h.",
                "Sin serie histórica suficiente resulta más difícil medir su comportamiento bajo estrés de mercado.",
            ]
        else:
            direction = "avanzó" if ch30 > 0 else ("retrocedió" if ch30 < 0 else "se mantuvo estable")
            abs30 = abs(ch30)
            if abs30 >= 45:
                intensity = (
                    "Corresponde a una volatilidad extrema: variaciones cercanas o superiores al 45% mensual "
                    "implican riesgo elevado de reversiones bruscas en cualquier dirección."
                )
            elif abs30 >= 25:
                intensity = (
                    "Refleja una volatilidad elevada, habitual en fases de rotación de liquidez o activos medianos."
                )
            else:
                intensity = (
                    "Representa un rango mensual moderado para criptoactivos, aunque sigue siendo superior "
                    "al de instrumentos tradicionales de renta fija o acciones defensivas."
                )

            example_100 = round(100 * (1 + ch30 / 100), 2)
            respuesta = (
                f"En los últimos 30 días, {name} {direction} {abs30:.1f}% ({ch30:+.1f}%). {intensity}"
            )
            puntos = [
                f"Referencia práctica: $100.00 USD hace 30 días equivaldrían hoy a ~${example_100:.2f} USD.",
                (
                    f"Variación en las últimas 24 horas: {ch24:+.1f}%."
                    if ch24 is not None
                    else "Variación de 24 horas no disponible."
                ),
                "El rendimiento pasado en una ventana de 30 días no anticipa la dirección futura del precio.",
            ]

        return {
            "titulo": f"Lectura de tendencia 30d · {name}",
            "respuesta": respuesta,
            "puntos_clave": puntos,
            "recordatorio": "La volatilidad mide la amplitud de las variaciones, tanto al alza como a la baja.",
            "sugerencias": [
                "Factores clave antes de exponerse",
                "Desglose del índice de riesgo",
                "Glosario de métricas financieras",
            ],
        }

    # 4. Pregunta contextual: factores clave de debida diligencia
    if (
        "revisar" in norm
        or "antes de arriesgar" in norm
        or "arriesgar dinero" in norm
        or "factores clave" in norm
        or "exponerse" in norm
        or norm == "antes_de_arriesgar"
    ):
        if not coin:
            return _no_coin_loaded_response()

        name = coin["name"]
        rank = coin["market_cap_rank"]
        ath_change = coin["ath_change"]
        liq = coin["liquidity_ratio"]

        checklist = [
            "Gestión de capital: evalúa únicamente capital prescindible que no comprometa liquidez personal ni obligaciones esenciales.",
            (
                f"Escala de mercado: {name} ocupa el puesto #{rank}. A menor ranking, mayor fragilidad ante salidas de volumen."
                if rank
                else f"Escala de mercado: {name} no figura en el ranking principal; exige máxima cautela operativa."
            ),
            (
                f"Profundidad diaria: rota {liq * 100:.2f}% de su capitalización en 24h. Por debajo de 1% aumenta el riesgo de deslizamiento de precio."
                if liq is not None
                else "Liquidez: verifica volumen real en mercados consolidados antes de valorar la estabilidad del precio."
            ),
            (
                f"Drawdown histórico: cotiza {abs(ath_change):.1f}% por debajo de su máximo histórico (ATH); conviene investigar el motivo de la caída."
                if ath_change is not None and ath_change <= -50
                else "Verificación independiente: contrasta documentación oficial, equipo y auditorías en fuentes primarias."
            ),
        ]

        return {
            "titulo": f"Factores de evaluación · {name}",
            "respuesta": (
                f"Puntos clave de análisis objetivo para {name} (clasificación {coin['color'] or 'en revisión'}):"
            ),
            "puntos_clave": checklist,
            "recordatorio": EDUCATIONAL_DISCLAIMER,
            "sugerencias": [
                "Seguridad y verificación de activos",
                "Resumen ejecutivo de este activo",
                "Riesgos en activos emergentes",
            ],
        }

    # 5. Pregunta general: seguridad y prevención de fraudes
    if "estafa" in norm or "scam" in norm or "fraude" in norm or "seguridad" in norm or "verificacion" in norm:
        return {
            "titulo": "Seguridad operativa y prevención de fraudes",
            "respuesta": (
                "La mayoría de las pérdidas por fraude en criptoactivos provienen de ingeniería social, "
                "enlaces falsificados y promesas de rendimientos garantizados."
            ),
            "puntos_clave": [
                "Rendimientos fijos o garantizados: cualquier propuesta que prometa retornos asegurados en cripto carece de sustento real.",
                "Custodia de credenciales: jamás entregues frases semilla (12 o 24 palabras) ni claves privadas a terceros o supuestos soportes.",
                "Verificación de dominios y contratos: confirma siempre las URLs oficiales y evita operar mediante mensajes privados no solicitados.",
                "Diversificación operativa: revisa liquidez y antigüedad del activo en fuentes públicas independientes.",
            ],
            "recordatorio": "CriptoFaro es solo lectura: nunca solicita contraseñas, llaves privadas ni fondos.",
            "sugerencias": [
                "Riesgos en activos emergentes",
                "Metodología del semáforo de riesgo",
                "Glosario de métricas financieras",
            ],
        }

    # 6. Pregunta general: riesgos en proyectos nuevos / emergentes
    if "proyectos nuevos" in norm or "emergentes" in norm or "riesgosos" in norm:
        return {
            "titulo": "Perfil de riesgo en activos emergentes",
            "respuesta": (
                "Los proyectos de reciente lanzamiento concentran la mayor parte de la volatilidad extrema "
                "del sector y presentan una tasa elevada de pérdida de liquidez."
            ),
            "puntos_clave": [
                "Histórico limitado: sin varios ciclos de mercado es difícil evaluar su resiliencia en escenarios bajistas.",
                "Liquidez superficial: flujos relativamente pequeños pueden provocar variaciones abruptas de precio.",
                "Tendencia no equivale a solidez: la atención social suele responder a especulación de corto plazo, no a fundamentos.",
                "Riesgo de ejecución y gobernanza: muchos proyectos nuevos carecen de auditorías completas o equipos verificables.",
            ],
            "recordatorio": "Analiza el Radar como monitor de actividad y volatilidad, nunca como señal automática.",
            "sugerencias": [
                "Seguridad y verificación de activos",
                "Metodología del semáforo de riesgo",
                "Glosario de métricas financieras",
            ],
        }

    # 7. Pregunta general: metodología del semáforo
    if "cada color" in norm or "colores" in norm or "semaforo" in norm or "metodologia" in norm:
        return {
            "titulo": "Metodología del Semáforo de Riesgo",
            "respuesta": (
                "El índice evalúa 4 variables públicas de mercado (ranking de capitalización, volatilidad 24h/30d, "
                "ratio de liquidez y caída desde ATH) en una escala transparente de 0 a 8 puntos."
            ),
            "puntos_clave": [
                "VERDE (0–1 pt · Riesgo moderado en cripto): activos de gran capitalización con volatilidad contenida y liquidez sólida.",
                "AMARILLO (2–3 pts · Precaución): señales mixtas por tamaño intermedio, variaciones notables o retrocesos acumulados.",
                "ROJO (4–8 pts · Riesgo muy alto): concurrencia de factores de fragilidad como baja capitalización, saltos extremos o desplome >80% desde ATH.",
                "El porcentaje visual (10% a 100%) normaliza el puntaje para comparar activos de forma homogénea.",
            ],
            "recordatorio": "Es una métrica descriptiva de riesgo estructural, no una recomendación de inversión.",
            "sugerencias": [
                "Glosario de métricas financieras",
                "Impacto político y macro en cripto",
                "Seguridad y verificación de activos",
            ],
        }

    # 8. Pregunta general: glosario de métricas
    if (
        "diccionario" in norm
        or "palabras raras" in norm
        or "glosario" in norm
        or "metricas" in norm
        or any(term in norm for term in ("volatilidad", "liquidez", "capitalizacion", "ranking", "ath"))
    ):
        return {
            "titulo": "Glosario esencial de métricas de mercado",
            "respuesta": (
                "Definiciones concisas de las variables que estructuran el análisis de CriptoFaro:"
            ),
            "puntos_clave": [
                "Volatilidad: magnitud de las fluctuaciones de precio en un periodo (24h o 30d); a mayor porcentaje, mayor incertidumbre.",
                "Capitalización: valor agregado de la oferta circulante multiplicada por el precio actual; mide la escala del proyecto.",
                "Ranking: posición relativa del activo según su capitalización global (#1 corresponde al mayor activo del mercado).",
                "Liquidez: relación entre el volumen negociado en 24h y la capitalización; mide la facilidad de intercambio sin alterar el precio.",
                "ATH (All-Time High): máximo histórico registrado; la distancia porcentual refleja el retroceso acumulado desde ese pico.",
            ],
            "recordatorio": "Puedes consultar la definición contextual de cada métrica tocando el ícono (?) junto a cada indicador.",
            "sugerencias": [
                "Metodología del semáforo de riesgo",
                "Impacto político y macro en cripto",
                "Seguridad y verificación de activos",
            ],
        }

    # 8b. Índice de Miedo y Codicia (Sentimiento de mercado)
    if any(
        term in norm
        for term in (
            "miedo",
            "codicia",
            "fear",
            "greed",
            "sentimiento",
            "euforia",
            "panico",
        )
    ):
        return {
            "titulo": "Cómo interpretar el Índice de Miedo y Codicia (0–100)",
            "respuesta": (
                "El Índice de Miedo y Codicia resume el estado emocional agregado del mercado cripto "
                "en una escala de 0 (Miedo Extremo) a 100 (Codicia Extrema), combinando volatilidad, "
                "momentum/volumen, dominancia de Bitcoin y actividad de mercado."
            ),
            "puntos_clave": [
                "0 a 24 (Miedo Extremo) y 25 a 44 (Miedo): predominan la cautela y la aversión al riesgo, con mayor sensibilidad a noticias negativas y liquidaciones rápidas.",
                "45 a 55 (Neutral): equilibrio temporal sin presión emocional extrema; el precio suele responder más a catalizadores individuales.",
                "56 a 74 (Codicia) y 75 a 100 (Codicia Extrema): entusiasmo elevado y apalancamiento creciente; históricamente aumenta la fragilidad ante correcciones bruscas.",
                "Criterio objetivo: utilízalo como termómetro de contexto junto con la liquidez, el ranking y los niveles técnicos semanales, nunca como señal automática.",
            ],
            "recordatorio": (
                "El sentimiento de mercado puede permanecer en zonas extremas durante semanas; es un indicador descriptivo, no asesoría financiera."
            ),
            "sugerencias": [
                "Metodología del semáforo de riesgo",
                "Impacto político y macro en cripto",
                "Glosario de métricas financieras",
            ],
        }

    # 9. Noticias políticas, macroeconomía y eventos cripto
    if any(
        term in norm
        for term in (
            "noticia",
            "noticias",
            "politica",
            "politicas",
            "macro",
            "reserva federal",
            "fed",
            "arancel",
            "regulacion",
            "inflacion",
            "evento",
            "eventos",
            "notificacion",
        )
    ):
        return {
            "titulo": "Impacto de noticias políticas y macroeconómicas en cripto",
            "respuesta": (
                "Aunque los criptoactivos operan en redes descentralizadas, su liquidez y valoración "
                "responden directamente al entorno macroeconómico, la política monetaria y la regulación internacional."
            ),
            "puntos_clave": [
                "Tasas de interés e inflación (Fed / bancos centrales): condiciones financieras restrictivas encarecen el capital y suelen presionar a la baja a los activos de riesgo.",
                "Regulación y geopolítica (leyes, SEC, fiscalidad, aranceles): la claridad normativa favorece el flujo institucional, mientras que sanciones o conflictos elevan la volatilidad.",
                "Catalizadores del sector (ETFs, actualizaciones de protocolo, incidentes de seguridad): impactan primero al activo implicado y luego se propagan por correlación al resto del mercado.",
                "Criterio operativo: contrasta los titulares de impacto inmediato con la liquidez real, los niveles semanales y el índice de riesgo en la ficha técnica.",
            ],
            "recordatorio": (
                "Puedes activar las alertas en el panel de notificaciones para seguir eventos macro y regulatorios en tiempo real."
            ),
            "sugerencias": [
                "Metodología del semáforo de riesgo",
                "Seguridad y verificación de activos",
                "Glosario de métricas financieras",
            ],
        }

    # Fallback determinístico para consultas libres
    extra_tip = (
        f" Actualmente tienes abierta la ficha de {coin['name']} (índice {coin['color']})."
        if coin
        else ""
    )
    return {
        "titulo": "Faro · Asistente de análisis de mercado",
        "respuesta": (
            f"Consulta registrada: \"{tema.strip()}\". Faro opera con respuestas determinísticas "
            f"sobre métricas reales de mercado y marcos de evaluación de riesgo.{extra_tip} "
            "Selecciona uno de los siguientes temas para obtener un desglose directo:"
        ),
        "puntos_clave": [
            "Desglose del índice de riesgo, liquidez y tendencia a 30 días del activo abierto en pantalla.",
            "Análisis del impacto de política monetaria, regulación y eventos macro sobre el mercado cripto.",
            "Definición de indicadores clave: volatilidad, capitalización, ranking, liquidez y ATH.",
        ],
        "recordatorio": EDUCATIONAL_DISCLAIMER,
        "sugerencias": COIN_QUICK_QUESTIONS[:2] + GENERAL_QUICK_QUESTIONS[:2]
        if coin
        else GENERAL_QUICK_QUESTIONS,
    }
