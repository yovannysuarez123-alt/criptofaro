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

# Explicaciones sencillas para monedas muy conocidas (sin perder el enfoque educativo general)
_PLAIN_COIN_STORIES: dict[str, str] = {
    "bitcoin": (
        "Imagina un libro de cuentas gigante que miles de computadoras revisan al mismo tiempo "
        "y nadie puede falsificar. Bitcoin fue la primera moneda digital de este tipo y muchos la "
        "comparan con un 'oro digital' porque solo existirán 21 millones de unidades."
    ),
    "ethereum": (
        "Si Bitcoin es como una calculadora para enviar valor digital, Ethereum es como un "
        "teléfono inteligente gigante donde la gente construye aplicaciones y acuerdos automáticos "
        "(llamados contratos inteligentes). Su moneda, Ether, sirve para pagar el uso de esa red."
    ),
    "solana": (
        "Solana funciona como una autopista digital pensada para que miles de aplicaciones y "
        "transferencias pasen muy rápido y con comisiones bajas. Compite con otras redes grandes, "
        "por eso su precio suele moverse con más energía."
    ),
    "dogecoin": (
        "Nació en 2013 como una broma inspirada en un meme de un perrito y terminó reuniendo "
        "una comunidad enorme en internet. Su precio suele depender más de la conversación en redes "
        "sociales que de una tecnología compleja."
    ),
    "pepe": (
        "Es una 'memecoin', es decir, una moneda nacida alrededor de un chiste viral de internet. "
        "No tiene un producto tradicional detrás: su precio sube o se desploma según el entusiasmo "
        "momentáneo en redes sociales."
    ),
    "cardano": (
        "Es una red digital creada para ejecutar aplicaciones y acuerdos automáticos, que se caracteriza "
        "por avanzar paso a paso basándose en estudios académicos antes de lanzar cambios."
    ),
    "ripple": (
        "XRP fue diseñada para mover dinero entre bancos y países en pocos segundos y con bajo costo, "
        "buscando ser una alternativa rápida a las transferencias internacionales lentas."
    ),
    "tether": (
        "Tether (USDT) es una 'moneda estable' (stablecoin): su objetivo es valer siempre cerca de "
        "1 dólar estadounidense para evitar las subidas y bajadas fuertes del resto del mercado cripto."
    ),
    "usd-coin": (
        "USD Coin (USDC) es una 'moneda estable' pensada para mantener su valor muy cerca de 1 dólar, "
        "usada habitualmente como refugio temporal o medio de pago dentro del ecosistema cripto."
    ),
    "chainlink": (
        "Chainlink actúa como un 'puente de mensajería' que lleva información del mundo real "
        "(como precios o resultados) hacia programas que corren dentro de redes cripto."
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

    # 1. Pregunta contextual: explicar como si tuviera 12 años
    if (
        "12 anos" in norm
        or "como si tuviera" in norm
        or "explicame esta moneda" in norm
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
            cat_hint = f" Está ligada al mundo de {', '.join(cats)}." if cats else ""
            story = (
                f"{name}{sym} es una moneda digital que funciona en internet sin depender de un banco "
                f"tradicional.{cat_hint} Su valor cambia cada minuto según cuánta gente la quiera usar "
                "o intercambiar en ese instante."
            )

        if rank is not None and rank <= 30:
            size_analogy = (
                f"En tamaño, ocupa el puesto #{rank}: imagina que es una de las tiendas más grandes "
                "y conocidas de toda una ciudad."
            )
        elif rank is not None and rank <= 150:
            size_analogy = (
                f"En tamaño, ocupa el puesto #{rank}: es como un negocio mediano conocido en su barrio, "
                "más pequeño que los gigantes del mercado."
            )
        else:
            rank_txt = f"#{rank}" if rank else "fuera de los primeros puestos"
            size_analogy = (
                f"En tamaño está en el puesto {rank_txt}: imagina un puesto callejero nuevo que recién "
                "empieza; puede llamar mucho la atención un día y quedar vacío al siguiente."
            )

        return {
            "titulo": f"{name}{sym} explicado en simple",
            "respuesta": f"{story} Hoy cuesta alrededor de {_format_price(coin['price_usd'])}.",
            "puntos_clave": [
                size_analogy,
                f"Su semáforo actual está en {coin['color'] or 'evaluación'} ({coin['label'] or 'ver detalle'}).",
                "Recuerda: que una moneda sea famosa o barata por unidad no significa que sea fácil ni segura.",
            ],
            "recordatorio": "Si algo no lo entiendes en dos frases, tómate tu tiempo antes de arriesgar dinero.",
            "sugerencias": [
                "¿Por qué tiene este color en el semáforo?",
                "¿Qué significa su movimiento de los últimos 30 días?",
                "¿Qué debo revisar antes de arriesgar dinero aquí?",
            ],
        }

    # 2. Pregunta contextual: ¿Por qué tiene este color en el semáforo?
    if (
        "este color" in norm
        or "por que tiene" in norm
        or "color en el semaforo" in norm
        or norm == "porque_color"
    ):
        if not coin:
            return _no_coin_loaded_response()

        name = coin["name"]
        color = coin["color"] or "sin clasificar"
        score = coin["score"]
        max_score = coin["max_score"]
        pct = coin["risk_percentage"]
        reasons = coin["reasons"] or ["Evaluamos su tamaño, volatilidad, liquidez y caída desde su máximo histórico."]

        intro = (
            f"{name} obtuvo semáforo {color} ({coin['label'] or ''}) con {score} de {max_score} puntos "
            f"de riesgo ({pct}% en el medidor). Ese color sale de cuatro señales concretas del mercado:"
        )
        return {
            "titulo": f"Por qué {name} está en {color}",
            "respuesta": intro,
            "puntos_clave": reasons[:4],
            "recordatorio": (
                "Incluso el color VERDE significa 'riesgo moderado dentro de cripto', nunca 'cero riesgo'."
            ),
            "sugerencias": [
                "¿Qué significa su movimiento de los últimos 30 días?",
                "¿Qué debo revisar antes de arriesgar dinero aquí?",
                "¿Qué significa cada color del semáforo?",
            ],
        }

    # 3. Pregunta contextual: ¿Qué significa su movimiento de los últimos 30 días?
    if (
        "30 dias" in norm
        or "ultimos 30" in norm
        or "movimiento" in norm
        or norm == "movimiento_30d"
    ):
        if not coin:
            return _no_coin_loaded_response()

        name = coin["name"]
        ch30 = coin["change_30d"]
        ch24 = coin["change_24h"]

        if ch30 is None:
            respuesta = (
                f"CoinGecko no entregó el dato exacto de los últimos 30 días para {name}. "
                "Cuando falta historial mensual, suele ser señal de que la moneda es muy nueva o "
                "tiene pocos registros públicos."
            )
            puntos = [
                f"En las últimas 24 horas se movió {ch24:+.1f}%." if ch24 is not None else "Tampoco hay dato claro de 24h.",
                "Sin historial de varios meses es mucho más difícil juzgar cómo se comporta en momentos difíciles.",
            ]
        else:
            direction = "subió" if ch30 > 0 else ("bajó" if ch30 < 0 else "se mantuvo casi igual")
            abs30 = abs(ch30)
            if abs30 >= 45:
                intensity = (
                    "Eso es un sacudón enorme: en solo un mes cambió casi la mitad (o más) de su valor. "
                    "Tanto las subidas violentas como las caídas fuertes indican altísima volatilidad."
                )
            elif abs30 >= 25:
                intensity = (
                    "Es un movimiento fuerte, muy común en criptomonedas medianas o en momentos de nerviosismo. "
                    "Significa que el precio puede cambiar de rumbo rápido."
                )
            else:
                intensity = (
                    "Para los estándares del mundo cripto, es un movimiento relativamente tranquilo, "
                    "aunque igual es mucho más movido que una cuenta bancaria tradicional."
                )

            example_100 = round(100 * (1 + ch30 / 100), 2)
            respuesta = (
                f"En los últimos 30 días, {name} {direction} un {abs30:.1f}% ({ch30:+.1f}%). {intensity}"
            )
            puntos = [
                f"Ejemplo sencillo: $100 USD hace un mes hoy equivaldrían aproximadamente a ${example_100:.2f} USD.",
                (
                    f"En las últimas 24 horas su cambio fue de {ch24:+.1f}%."
                    if ch24 is not None
                    else "Dato de las últimas 24 horas no disponible."
                ),
                "Un mes de subida no garantiza que siga subiendo, y un mes de caída no garantiza que rebote.",
            ]

        return {
            "titulo": f"Lectura de los últimos 30 días en {name}",
            "respuesta": respuesta,
            "puntos_clave": puntos,
            "recordatorio": "La volatilidad mide qué tan fuerte se agita el precio, hacia arriba o hacia abajo.",
            "sugerencias": [
                "¿Qué debo revisar antes de arriesgar dinero aquí?",
                "¿Por qué tiene este color en el semáforo?",
                "Diccionario rápido sin palabras raras",
            ],
        }

    # 4. Pregunta contextual: ¿Qué debo revisar antes de arriesgar dinero aquí?
    if (
        "revisar" in norm
        or "antes de arriesgar" in norm
        or "arriesgar dinero" in norm
        or norm == "antes_de_arriesgar"
    ):
        if not coin:
            return _no_coin_loaded_response()

        name = coin["name"]
        rank = coin["market_cap_rank"]
        ath_change = coin["ath_change"]
        liq = coin["liquidity_ratio"]

        checklist = [
            "Presupuesto intocable: asegúrate de que jamás sea dinero de comida, vivienda, deudas o emergencias.",
            (
                f"Tamaño real: {name} está en el puesto #{rank}. Cuanto más alto es el número de ranking, mayor la fragilidad."
                if rank
                else f"Tamaño real: {name} no tiene un puesto consolidado en el ranking principal; extrema la precaución."
            ),
            (
                f"Liquidez diaria: hoy mueve {liq * 100:.2f}% de su tamaño total en 24h. Por debajo del 1% cuesta más salir sin mover el precio."
                if liq is not None
                else "Liquidez: verifica que tenga actividad real en plataformas reconocidas y no solo promesas."
            ),
            (
                f"Historial desde su pico (ATH): está {abs(ath_change):.1f}% debajo de su máximo histórico; revisa por qué cayó."
                if ath_change is not None and ath_change <= -50
                else "Fuentes independientes: busca quién creó el proyecto y desconfía de grupos que presionan con urgencia."
            ),
        ]

        return {
            "titulo": f"Lista de verificación educativa para {name}",
            "respuesta": (
                f"Antes de arriesgar dinero en {name} (semáforo {coin['color'] or 'en evaluación'}), "
                "hazte estas 4 preguntas con total calma. Nadie debería apurarte."
            ),
            "puntos_clave": checklist,
            "recordatorio": EDUCATIONAL_DISCLAIMER,
            "sugerencias": [
                "¿Cómo evito caer en estafas?",
                "Explícame esta moneda como si tuviera 12 años",
                "¿Por qué los proyectos nuevos son tan riesgosos?",
            ],
        }

    # 5. Pregunta general: ¿Cómo evito caer en estafas?
    if "estafa" in norm or "scam" in norm or "fraude" in norm or "seguridad" in norm:
        return {
            "titulo": "Escudo anti-estafas para principiantes",
            "respuesta": (
                "La mayoría de estafas en cripto no usan hackeos complicados: aprovechan la prisa, "
                "la ilusión de dinero fácil o el engaño por mensajes privados."
            ),
            "puntos_clave": [
                "Regla #1: Si alguien te promete ganancias seguras, diarias o 'duplicar tu dinero', es estafa al 100%.",
                "Nunca compartas tu frase secreta (12 o 24 palabras) ni tus contraseñas: ningún soporte real te las pedirá jamás.",
                "Desconfía de desconocidos en WhatsApp, Telegram o redes sociales que ofrecen 'ayudarte a invertir' o enviarte enlaces raros.",
                "Verifica siempre el nombre oficial de la moneda y la dirección web exacta antes de hacer clic en cualquier sitio.",
            ],
            "recordatorio": "CriptoFaro nunca te pedirá contraseñas, llaves privadas ni transferencias de dinero.",
            "sugerencias": [
                "¿Por qué los proyectos nuevos son tan riesgosos?",
                "¿Qué significa cada color del semáforo?",
                "Diccionario rápido sin palabras raras",
            ],
        }

    # 6. Pregunta general: ¿Por qué los proyectos nuevos son tan riesgosos?
    if "proyectos nuevos" in norm or "emergentes" in norm or "tendencia" in norm or "riesgosos" in norm:
        return {
            "titulo": "Por qué los proyectos nuevos conllevan tanto riesgo",
            "respuesta": (
                "Cada día nacen cientos de criptomonedas nuevas. Aunque algunas suenan emocionantes "
                "y aparecen en tendencias, la gran mayoría pierde casi todo su valor con el tiempo."
            ),
            "puntos_clave": [
                "Poca historia: al tener pocos días o meses, nadie sabe cómo reaccionarán cuando pase la moda inicial.",
                "Poca liquidez: cuando entra mucha gente de golpe el precio sube rápido, pero si intentan salir a la vez se desploma en minutos.",
                "Estar en tendencia NO es señal de calidad: a veces una moneda es tendencia solo por un meme, un rumor o una caída brusca.",
                "Muchos proyectos se abandonan o son creados por equipos anónimos sin responsabilidad alguna.",
            ],
            "recordatorio": "Observar proyectos nuevos sirve para aprender, pero requiere el máximo nivel de cautela.",
            "sugerencias": [
                "¿Cómo evito caer en estafas?",
                "¿Qué significa cada color del semáforo?",
                "Diccionario rápido sin palabras raras",
            ],
        }

    # 7. Pregunta general: ¿Qué significa cada color del semáforo?
    if "cada color" in norm or "colores" in norm or "semaforo" in norm:
        return {
            "titulo": "Cómo leer el Semáforo de Riesgo de CriptoFaro",
            "respuesta": (
                "Nuestro semáforo evalúa 4 datos reales del mercado (tamaño, volatilidad, liquidez "
                "y caída desde su máximo histórico) en una escala de 0 a 8 puntos."
            ),
            "puntos_clave": [
                "VERDE (0 a 1 punto — Riesgo moderado dentro de cripto): moneda grande y con movimiento más controlado. Ojo: igual puede bajar bastante.",
                "AMARILLO (2 a 3 puntos — Precaución): combina señales de alerta como saltos visibles de precio, tamaño mediano o baja liquidez.",
                "ROJO (4 a 8 puntos — Riesgo muy alto): reúne varias alertas fuertes a la vez; sus subidas y caídas pueden ser extremas.",
                "La barra de porcentaje (10% a 100%) resume esos puntos para que veas de un vistazo qué tan exigente es el riesgo.",
            ],
            "recordatorio": "Ningún color del semáforo te dice qué hacer con tu dinero; solo traduce riesgos visibles.",
            "sugerencias": [
                "Diccionario rápido sin palabras raras",
                "¿Cómo evito caer en estafas?",
                "¿Por qué los proyectos nuevos son tan riesgosos?",
            ],
        }

    # 8. Pregunta general: Diccionario rápido sin palabras raras
    if (
        "diccionario" in norm
        or "palabras raras" in norm
        or "glosario" in norm
        or any(term in norm for term in ("volatilidad", "liquidez", "capitalizacion", "ranking", "ath"))
    ):
        return {
            "titulo": "Diccionario rápido en español cotidiano",
            "respuesta": (
                "Aquí tienes las 5 palabras que más se repiten en cripto, explicadas en una sola frase:"
            ),
            "puntos_clave": [
                "Volatilidad: qué tan rápido y brusco sube o baja el precio (como una montaña rusa).",
                "Capitalización: el valor total de todas las unidades de una moneda; te dice qué tan grande es el proyecto.",
                "Ranking: el puesto de la moneda según su capitalización (#1 es la más grande del mercado).",
                "Liquidez: qué tan fácil es intercambiar la moneda gracias al dinero que se mueve cada día.",
                "ATH (Máximo histórico): el precio más alto que alcanzó esa moneda en toda su historia.",
            ],
            "recordatorio": "También puedes tocar el ícono (?) junto a cada número en la pantalla para recordarlo al instante.",
            "sugerencias": [
                "¿Qué significa cada color del semáforo?",
                "¿Cómo evito caer en estafas?",
                "¿Por qué los proyectos nuevos son tan riesgosos?",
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
            "titulo": "Cómo afectan las noticias políticas y eventos al mercado cripto",
            "respuesta": (
                "Aunque las criptomonedas no pertenecen a ningún gobierno, su precio reacciona muy fuerte "
                "a decisiones políticas, leyes y noticias económicas porque las personas que las usan viven "
                "en la economía real."
            ),
            "puntos_clave": [
                "Tasas de interés e inflación (Fed / bancos centrales): cuando las tasas suben o hay miedo económico, muchos participantes reducen riesgo y las cripto suelen bajar juntas.",
                "Regulación y política (leyes, SEC, impuestos, aranceles): reglas claras suelen dar tranquilidad a largo plazo, mientras que conflictos o prohibiciones generan caídas bruscas.",
                "Eventos cripto (ETFs, actualizaciones de red, incidentes de seguridad): mueven fuerte a la moneda protagonista y pueden contagiar al resto del mercado.",
                "Regla práctica: nunca decidas con prisa en los primeros minutos de un titular; abre el Semáforo de Riesgo y mira los datos reales con calma.",
            ],
            "recordatorio": (
                "Activa la campana de notificaciones arriba para enterarte de eventos clave y noticias políticas en tiempo real."
            ),
            "sugerencias": [
                "¿Qué significa cada color del semáforo?",
                "¿Cómo evito caer en estafas?",
                "Diccionario rápido sin palabras raras",
            ],
        }

    # Fallback determinístico amigable para consultas libres
    extra_tip = (
        f" Ahora mismo tienes abierta la ficha de {coin['name']} (semáforo {coin['color']})."
        if coin
        else ""
    )
    return {
        "titulo": "Faro está aquí para guiarte paso a paso",
        "respuesta": (
            f"Recibí tu pregunta sobre \"{tema.strip()}\". Soy un asistente educativo con guías "
            f"estructuradas para explicarte datos reales sin tecnicismos.{extra_tip} "
            "Elige cualquiera de estos temas rápidos y te lo explico al instante:"
        ),
        "puntos_clave": [
            "Puedo traducirte el semáforo y los movimientos de cualquier moneda abierta en pantalla.",
            "Puedo explicarte cómo impactan las noticias políticas, la Reserva Federal y los eventos cripto.",
            "Puedo explicarte palabras como volatilidad, liquidez, capitalización, ranking o ATH.",
        ],
        "recordatorio": EDUCATIONAL_DISCLAIMER,
        "sugerencias": COIN_QUICK_QUESTIONS[:2] + GENERAL_QUICK_QUESTIONS[:2]
        if coin
        else GENERAL_QUICK_QUESTIONS,
    }
