/**
 * Asistente analítico y educativo "Faro" 100% determinístico (Cloudflare Workers).
 * Sin API keys de pago ni asesoría financiera.
 */

import { EDUCATIONAL_DISCLAIMER } from "./risk_engine";

export const ONBOARDING_QUESTIONS = [
  {
    id: "experiencia",
    pregunta: "¿Cuánta experiencia tienes con criptomonedas?",
    opciones: [
      { value: "cero", label: "Cero (es mi primera vez)" },
      { value: "basico", label: "Sé lo básico" },
      { value: "intermedio", label: "Ya he comprado antes" },
    ],
  },
  {
    id: "reaccion_caidas",
    pregunta: "Si una moneda baja un 20% en una semana, ¿cómo te sentirías?",
    opciones: [
      { value: "asustaria", label: "Me asustaría si baja 20%" },
      { value: "aguanto", label: "Lo aguanto si entiendo por qué" },
      { value: "entiendo", label: "Entiendo que puede bajar mucho" },
    ],
  },
  {
    id: "objetivo",
    pregunta: "¿Qué quieres hacer hoy en CriptoFaro?",
    opciones: [
      { value: "aprender", label: "Aprender sin arriesgar" },
      { value: "grandes", label: "Entender monedas grandes" },
      { value: "nuevos", label: "Explorar proyectos nuevos con cuidado" },
    ],
  },
];

export const COIN_QUICK_QUESTIONS: string[] = [
  "Resumen ejecutivo de este activo",
  "Desglose del índice de riesgo",
  "Lectura de tendencia a 30 días",
  "Factores clave antes de exponerse",
];

export const GENERAL_QUICK_QUESTIONS: string[] = [
  "¿Cómo leer el Índice de Miedo y Codicia?",
  "Impacto político y macro en cripto",
  "Metodología del semáforo de riesgo",
  "Glosario de métricas financieras",
];

const EXPERIENCIA_MAP: Record<string, string> = {
  cero: "cero",
  "cero (es mi primera vez)": "cero",
  "primera vez": "cero",
  basico: "basico",
  "se lo basico": "basico",
  intermedio: "intermedio",
  "ya he comprado antes": "intermedio",
};

const REACCION_MAP: Record<string, string> = {
  asustaria: "asustaria",
  "me asustaria si baja 20%": "asustaria",
  aguanto: "aguanto",
  "lo aguanto si entiendo por que": "aguanto",
  entiendo: "entiendo",
  "entiendo que puede bajar mucho": "entiendo",
};

const OBJETIVO_MAP: Record<string, string> = {
  aprender: "aprender",
  "aprender sin arriesgar": "aprender",
  grandes: "grandes",
  "entender monedas grandes": "grandes",
  nuevos: "nuevos",
  "explorar proyectos nuevos con cuidado": "nuevos",
};

const PLAIN_COIN_STORIES: Record<string, string> = {
  bitcoin:
    "Red descentralizada pionera basada en prueba de trabajo (Proof of Work) y emisión máxima " +
    "fija de 21 millones de unidades. Actúa como referencia principal de liquidez y reserva digital " +
    "dentro del ecosistema cripto.",
  ethereum:
    "Infraestructura líder de contratos inteligentes y aplicaciones descentralizadas (DeFi, stablecoins " +
    "y tokenización). Su activo nativo, Ether (ETH), se utiliza para liquidar comisiones de red y " +
    "asegurar el consenso.",
  solana:
    "Blockchain de capa 1 diseñada para alto rendimiento de transacciones y comisiones reducidas, " +
    "con fuerte actividad en finanzas descentralizadas y mercados en cadena. Suele mostrar mayor " +
    "beta y amplitud de movimiento que Bitcoin.",
  binancecoin:
    "Activo nativo del ecosistema BNB Chain, utilizado para comisiones de red y servicios dentro " +
    "de su infraestructura de intercambio y contratos inteligentes.",
  ripple:
    "XRP es el activo nativo del XRP Ledger, enfocado en liquidación rápida de pagos transfronterizos " +
    "y transferencia de liquidez institucional con bajo costo operativo.",
  dogecoin:
    "Criptomoneda surgida en 2013 a partir de cultura de internet (memecoin) con alta liquidez " +
    "minorista. Su cotización suele responder con mayor sensibilidad a flujos especulativos y " +
    "catalizadores mediáticos.",
  pepe:
    "Token de tipo memecoin sobre Ethereum cuya dinámica de precio depende principalmente de la " +
    "liquidez especulativa y el sentimiento de corto plazo, sin flujo de caja subyacente.",
  cardano:
    "Red de contratos inteligentes de prueba de participación (Proof of Stake) orientada a desarrollo " +
    "formal y gobernanza en cadena con actualizaciones escalonadas.",
  tether:
    "Tether (USDT) es una moneda estable (stablecoin) diseñada para mantener paridad 1:1 con el " +
    "dólar estadounidense; se emplea como liquidez base y unidad de cuenta en exchanges.",
  "usd-coin":
    "USD Coin (USDC) es una stablecoin regulada respaldada por reservas en dólares y bonos del " +
    "Tesoro de corto plazo, orientada a mantener paridad estable con el dólar.",
  chainlink:
    "Red descentralizada de oráculos que conecta contratos inteligentes con datos externos de " +
    "mercado, precios e infraestructura financiera tradicional.",
  "avalanche-2":
    "Plataforma de contratos inteligentes de capa 1 con arquitectura de subredes pensada para " +
    "finanzas descentralizadas e implementaciones institucionales.",
  tron:
    "Red blockchain de alto volumen de transacciones ampliamente utilizada para liquidación y " +
    "transferencia de monedas estables como USDT.",
  sui:
    "Blockchain de capa 1 orientada a baja latencia y ejecución paralela de activos digitales " +
    "y contratos inteligentes.",
  "the-open-network":
    "Red descentralizada (TON) integrada con el ecosistema de mensajería Telegram para pagos " +
    "y aplicaciones ligeras.",
};

function normalize(text: string): string {
  return (text || "")
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price)) {
    return "precio no disponible";
  }
  if (price >= 1) {
    return `$${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
  }
  if (price >= 0.01) return `$${price.toFixed(4)} USD`;
  return `$${price.toFixed(8)} USD`;
}

export interface UserProfileResult {
  perfil_id: string;
  nombre_perfil: string;
  nivel_cautela: string;
  descripcion: string;
  reglas_de_oro: string[];
  monedas_ejemplo: Array<{ id: string; name: string; symbol: string; motivo: string }>;
  aviso_educativo: string;
}

export function buildUserProfile(
  experiencia: string,
  reaccionCaidas: string,
  objetivo: string,
): UserProfileResult {
  const expKey = EXPERIENCIA_MAP[normalize(experiencia)];
  const reacKey = REACCION_MAP[normalize(reaccionCaidas)];
  const objKey = OBJETIVO_MAP[normalize(objetivo)];

  if (!expKey) {
    throw new Error("Respuesta de experiencia no reconocida. Elige una de las tres opciones disponibles.");
  }
  if (!reacKey) {
    throw new Error("Respuesta sobre reacción ante caídas no reconocida. Elige una de las tres opciones disponibles.");
  }
  if (!objKey) {
    throw new Error("Respuesta de objetivo no reconocida. Elige una de las tres opciones disponibles.");
  }

  let cautionScore = 0;
  if (expKey === "cero") cautionScore += 2;
  else if (expKey === "basico") cautionScore += 1;

  if (reacKey === "asustaria") cautionScore += 2;
  else if (reacKey === "aguanto") cautionScore += 1;

  if (objKey === "aprender") cautionScore += 2;
  else if (objKey === "grandes") cautionScore += 1;

  if (objKey === "aprender" || cautionScore >= 5) {
    return {
      perfil_id: "aprendiz_observador",
      nombre_perfil: "Aprendiz Observador",
      nivel_cautela: "Máxima tranquilidad",
      descripcion:
        "Estás en el mejor momento posible: observar y aprender sin presión. " +
        "Tu prioridad ahora es entender cómo reaccionan los activos ante volatilidad y distinguir " +
        "proyectos consolidados de activos muy inestables.",
      reglas_de_oro: [
        "Observa primero durante semanas antes de arriesgar capital: aprender con datos reales no cuesta nada.",
        "Empieza estudiando monedas grandes (puesto #1 al #30 del ranking) para ver cómo opera el mercado principal.",
        "Desconfía de inmediato de cualquier promesa de rendimientos fijos o urgencia artificial.",
      ],
      monedas_ejemplo: [
        { id: "bitcoin", name: "Bitcoin", symbol: "BTC", motivo: "La referencia #1 del mercado para entender lo básico." },
        { id: "ethereum", name: "Ethereum", symbol: "ETH", motivo: "Ejemplo de infraestructura tecnológica líder." },
        { id: "dogecoin", name: "Dogecoin", symbol: "DOGE", motivo: "Útil para contrastar mayor volatilidad minorista." },
      ],
      aviso_educativo: EDUCATIONAL_DISCLAIMER,
    };
  }

  if (objKey === "nuevos" && reacKey === "entiendo" && expKey !== "cero") {
    return {
      perfil_id: "navegante_consciente",
      nombre_perfil: "Navegante Consciente",
      nivel_cautela: "Criterio atento",
      descripcion:
        "Conoces que en cripto las caídas fuertes son frecuentes y buscas analizar proyectos emergentes " +
        "con disciplina. El principal riesgo en este perfil es el exceso de confianza ante ruido social.",
      reglas_de_oro: [
        "Usa el Radar de Tendencias como filtro de vigilancia y volatilidad, nunca como señal automática.",
        "Verifica siempre liquidez diaria y distancia al máximo histórico (ATH) antes de valorar cualquier proyecto.",
        "Recuerda que gran parte de los activos en semáforo Rojo pueden perder liquidez de forma permanente.",
      ],
      monedas_ejemplo: [
        { id: "solana", name: "Solana", symbol: "SOL", motivo: "Activo grande con mayor beta para estudiar volatilidad." },
        { id: "chainlink", name: "Chainlink", symbol: "LINK", motivo: "Proyecto de infraestructura con uso consolidado." },
        { id: "pepe", name: "Pepe", symbol: "PEPE", motivo: "Caso práctico para ver por qué las memecoins disparan alertas." },
      ],
      aviso_educativo: EDUCATIONAL_DISCLAIMER,
    };
  }

  if (objKey === "grandes" && (expKey === "basico" || expKey === "intermedio") && reacKey !== "asustaria") {
    return {
      perfil_id: "analista_prudente",
      nombre_perfil: "Analista Prudente",
      nivel_cautela: "Equilibrado y metódico",
      descripcion:
        "Prefieres priorizar escala, liquidez y fundamentos en activos consolidados antes que modas pasajeras. " +
        "Te beneficia contrastar riesgo estructural y niveles semanales de forma objetiva.",
      reglas_de_oro: [
        "Evalúa la variación de 30 días junto con la de 24 horas para no confundir un rebote diario con estabilidad.",
        "Revisa siempre la distancia al ATH: un retroceso profundo no implica garantía de recuperación.",
        "Mantén siempre tu liquidez esencial y fondo de emergencia totalmente separados del mercado cripto.",
      ],
      monedas_ejemplo: [
        { id: "bitcoin", name: "Bitcoin", symbol: "BTC", motivo: "El termómetro principal de todo el ecosistema." },
        { id: "ethereum", name: "Ethereum", symbol: "ETH", motivo: "La segunda red más grande por capitalización." },
        { id: "solana", name: "Solana", symbol: "SOL", motivo: "Referencia para comparar volatilidad frente a BTC y ETH." },
      ],
      aviso_educativo: EDUCATIONAL_DISCLAIMER,
    };
  }

  return {
    perfil_id: "explorador_cauteloso",
    nombre_perfil: "Explorador Cauteloso",
    nivel_cautela: "Alto",
    descripcion:
      "Te interesa comprender el mercado cripto protegiendo tu tranquilidad y evitando decisiones impulsivas. " +
      "Tu ventaja está en apoyarte en métricas transparentes de riesgo antes de dar cualquier paso.",
    reglas_de_oro: [
      "Jamás expongas dinero necesario para gastos esenciales ni fondos cuya pérdida te quite tranquilidad.",
      "Cuando el semáforo marque Amarillo o Rojo, revisa cada factor del desglose antes de sacar conclusiones.",
      "Domina primero volatilidad, liquidez y ranking: con esas tres métricas evitarás la mayoría de errores comunes.",
    ],
    monedas_ejemplo: [
      { id: "bitcoin", name: "Bitcoin", symbol: "BTC", motivo: "Referencia de escala y liquidez institucional." },
      { id: "ethereum", name: "Ethereum", symbol: "ETH", motivo: "Red líder de contratos inteligentes." },
      { id: "cardano", name: "Cardano", symbol: "ADA", motivo: "Útil para observar diferencias frente a líderes del Top 3." },
    ],
    aviso_educativo: EDUCATIONAL_DISCLAIMER,
  };
}

interface ExtractedCoin {
  id: string;
  name: string;
  symbol: string;
  categories: string[];
  price_usd: number | null;
  market_cap_rank: number | null;
  change_24h: number | null;
  change_30d: number | null;
  ath_change: number | null;
  liquidity_ratio: number | null;
  color: string | null;
  label: string | null;
  score: number | null;
  max_score: number;
  risk_percentage: number | null;
  reasons: string[];
}

function extractCoinFields(ctx: Record<string, unknown> | null | undefined): ExtractedCoin | null {
  if (!ctx || typeof ctx !== "object") return null;
  const coin = (ctx.coin as Record<string, unknown>) || ctx;
  const metrics = (ctx.metrics as Record<string, unknown>) || {};
  const risk = (ctx.risk as Record<string, unknown>) || {};

  const name = typeof coin.name === "string" ? coin.name.trim() : "";
  const id = typeof coin.id === "string" ? coin.id.trim().toLowerCase() : "";
  if (!name && !id) return null;

  const numOrNull = (v: unknown): number | null => {
    if (v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };

  return {
    id,
    name: name || id,
    symbol: typeof coin.symbol === "string" ? coin.symbol.toUpperCase() : "",
    categories: Array.isArray(coin.categories)
      ? coin.categories.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
      : [],
    price_usd: numOrNull(metrics.price_usd),
    market_cap_rank: numOrNull(metrics.market_cap_rank),
    change_24h: numOrNull(metrics.price_change_percentage_24h),
    change_30d: numOrNull(metrics.price_change_percentage_30d),
    ath_change: numOrNull(metrics.ath_change_percentage),
    liquidity_ratio: numOrNull(metrics.liquidity_ratio ?? risk.liquidity_ratio),
    color: typeof risk.color === "string" ? risk.color : null,
    label: typeof risk.label === "string" ? risk.label : null,
    score: numOrNull(risk.score),
    max_score: numOrNull(risk.max_score) ?? 8,
    risk_percentage: numOrNull(risk.risk_percentage),
    reasons: Array.isArray(risk.reasons)
      ? risk.reasons.filter((r): r is string => typeof r === "string")
      : [],
  };
}

function noCoinLoadedResponse() {
  return {
    titulo: "Primero elige una moneda para analizar",
    respuesta:
      "Todavía no hay una ficha abierta en el Semáforo de Riesgo. Selecciona cualquier activo del Top 50, " +
      "del buscador o del Radar de Tendencias y vuelve a consultarme.",
    puntos_clave: [
      "Puedes buscar por nombre completo (Bitcoin) o ticker (BTC, ETH, SOL, XRP).",
      "También puedes tocar cualquier fila del listado Top 50 o una noticia para abrir su análisis.",
    ],
    recordatorio: EDUCATIONAL_DISCLAIMER,
    sugerencias: GENERAL_QUICK_QUESTIONS.slice(0, 3),
  };
}

export interface FaroAnswer {
  titulo: string;
  respuesta: string;
  puntos_clave: string[];
  recordatorio: string;
  sugerencias: string[];
}

export function answerQuestion(
  tema: string,
  coinContext?: Record<string, unknown> | null,
): FaroAnswer {
  const norm = normalize(tema);
  const coin = extractCoinFields(coinContext);

  // 1. Resumen ejecutivo del activo
  if (
    norm.includes("12 anos") ||
    norm.includes("como si tuviera") ||
    norm.includes("explicame esta moneda") ||
    norm.includes("resumen ejecutivo") ||
    norm.includes("resumen de este activo") ||
    norm === "explicar_12"
  ) {
    if (!coin) return noCoinLoadedResponse();

    const sym = coin.symbol ? ` (${coin.symbol})` : "";
    let story = PLAIN_COIN_STORIES[coin.id];
    if (!story) {
      const cats = coin.categories.slice(0, 2);
      const catHint = cats.length ? ` Pertenece al segmento de ${cats.join(", ")}.` : "";
      story =
        `${coin.name}${sym} es un activo digital descentralizado que cotiza 24/7 en mercados globales.${catHint} ` +
        "Su valoración fluctúa en tiempo real según liquidez, demanda institucional y sentimiento de mercado.";
    }

    let sizeAnalogy: string;
    if (coin.market_cap_rank !== null && coin.market_cap_rank <= 30) {
      sizeAnalogy =
        `Capitalización consolidada (puesto #${coin.market_cap_rank}): forma parte de los 30 activos más grandes ` +
        "y líquidos del ecosistema.";
    } else if (coin.market_cap_rank !== null && coin.market_cap_rank <= 150) {
      sizeAnalogy =
        `Capitalización intermedia (puesto #${coin.market_cap_rank}): activo reconocido pero con mayor sensibilidad ` +
        "a cambios de liquidez que los líderes del Top 30.";
    } else {
      const rankTxt = coin.market_cap_rank ? `#${coin.market_cap_rank}` : "fuera del ranking principal";
      sizeAnalogy =
        `Capitalización reducida o emergente (${rankTxt}): activos de este rango suelen presentar ` +
        "alta volatilidad y menor profundidad de mercado.";
    }

    return {
      titulo: `Resumen ejecutivo · ${coin.name}${sym}`,
      respuesta: `${story} Cotización actual: ${formatPrice(coin.price_usd)}.`,
      puntos_clave: [
        sizeAnalogy,
        `Índice de riesgo actual: ${coin.color || "en evaluación"} (${coin.label || "ver desglose"}).`,
        "El precio unitario por moneda no refleja el tamaño ni la solidez del proyecto; revisa siempre capitalización y liquidez.",
      ],
      recordatorio: "Evalúa capitalización, liquidez y volatilidad antes de sacar conclusiones sobre cualquier activo.",
      sugerencias: [
        "Desglose del índice de riesgo",
        "Lectura de tendencia a 30 días",
        "Factores clave antes de exponerse",
      ],
    };
  }

  // 2. Desglose del semáforo de riesgo
  if (
    norm.includes("este color") ||
    norm.includes("por que tiene") ||
    norm.includes("color en el semaforo") ||
    norm.includes("desglose") ||
    norm.includes("indice de riesgo") ||
    norm === "porque_color"
  ) {
    if (!coin) return noCoinLoadedResponse();

    const color = coin.color || "sin clasificar";
    const reasons = coin.reasons.length
      ? coin.reasons.slice(0, 4)
      : ["Se evalúan capitalización, volatilidad, liquidez y distancia al ATH."];

    return {
      titulo: `Desglose del riesgo · ${coin.name} (${color})`,
      respuesta:
        `${coin.name} registra clasificación ${color} (${coin.label || ""}) con ${coin.score ?? 0} de ${coin.max_score} puntos ` +
        `(${coin.risk_percentage ?? 0}% en el índice visual), calculada sobre cuatro factores objetivos:`,
      puntos_clave: reasons,
      recordatorio:
        "Una clasificación VERDE indica riesgo moderado relativo al mercado cripto, nunca ausencia de riesgo.",
      sugerencias: [
        "Lectura de tendencia a 30 días",
        "Factores clave antes de exponerse",
        "Metodología del semáforo de riesgo",
      ],
    };
  }

  // 3. Tendencia 30 días
  if (
    norm.includes("30 dias") ||
    norm.includes("ultimos 30") ||
    norm.includes("movimiento") ||
    norm.includes("tendencia") ||
    norm === "movimiento_30d"
  ) {
    if (!coin) return noCoinLoadedResponse();

    const ch30 = coin.change_30d;
    const ch24 = coin.change_24h;
    const fmtSigned = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;

    let respuesta: string;
    let puntos: string[];

    if (ch30 === null) {
      respuesta =
        `No hay registro completo de variación a 30 días para ${coin.name}. ` +
        "La falta de histórico mensual es frecuente en activos recientes o con poca cobertura de mercado.";
      puntos = [
        ch24 !== null ? `Variación en 24 horas: ${fmtSigned(ch24)}.` : "Sin dato reciente de 24h.",
        "Sin serie histórica suficiente resulta más difícil medir su comportamiento bajo estrés de mercado.",
      ];
    } else {
      const direction = ch30 > 0 ? "avanzó" : ch30 < 0 ? "retrocedió" : "se mantuvo estable";
      const abs30 = Math.abs(ch30);
      const intensity =
        abs30 >= 45
          ? "Corresponde a una volatilidad extrema: variaciones cercanas o superiores al 45% mensual implican riesgo elevado de reversiones bruscas en cualquier dirección."
          : abs30 >= 25
            ? "Refleja una volatilidad elevada, habitual en fases de rotación de liquidez o activos medianos."
            : "Representa un rango mensual moderado para criptoactivos, aunque sigue siendo superior al de instrumentos tradicionales.";

      const example100 = (100 * (1 + ch30 / 100)).toFixed(2);
      respuesta = `En los últimos 30 días, ${coin.name} ${direction} ${abs30.toFixed(1)}% (${fmtSigned(ch30)}). ${intensity}`;
      puntos = [
        `Referencia práctica: $100.00 USD hace 30 días equivaldrían hoy a ~$${example100} USD.`,
        ch24 !== null ? `Variación en las últimas 24 horas: ${fmtSigned(ch24)}.` : "Variación de 24 horas no disponible.",
        "El rendimiento pasado en una ventana de 30 días no anticipa la dirección futura del precio.",
      ];
    }

    return {
      titulo: `Lectura de tendencia 30d · ${coin.name}`,
      respuesta,
      puntos_clave: puntos,
      recordatorio: "La volatilidad mide la amplitud de las variaciones, tanto al alza como a la baja.",
      sugerencias: [
        "Factores clave antes de exponerse",
        "Desglose del índice de riesgo",
        "Glosario de métricas financieras",
      ],
    };
  }

  // 4. Factores clave antes de exponerse
  if (
    norm.includes("revisar") ||
    norm.includes("antes de arriesgar") ||
    norm.includes("arriesgar dinero") ||
    norm.includes("factores clave") ||
    norm.includes("exponerse") ||
    norm === "antes_de_arriesgar"
  ) {
    if (!coin) return noCoinLoadedResponse();

    const checklist = [
      "Gestión de capital: evalúa únicamente capital prescindible que no comprometa liquidez personal ni obligaciones esenciales.",
      coin.market_cap_rank
        ? `Escala de mercado: ${coin.name} ocupa el puesto #${coin.market_cap_rank}. A menor ranking, mayor fragilidad ante salidas de volumen.`
        : `Escala de mercado: ${coin.name} no figura en el ranking principal; exige máxima cautela operativa.`,
      coin.liquidity_ratio !== null
        ? `Profundidad diaria: rota ${(coin.liquidity_ratio * 100).toFixed(2)}% de su capitalización en 24h. Por debajo de 1% aumenta el riesgo de deslizamiento de precio.`
        : "Liquidez: verifica volumen real en mercados consolidados antes de valorar la estabilidad del precio.",
      coin.ath_change !== null && coin.ath_change <= -50
        ? `Drawdown histórico: cotiza ${Math.abs(coin.ath_change).toFixed(1)}% por debajo de su máximo histórico (ATH); conviene investigar el motivo de la caída.`
        : "Verificación independiente: contrasta documentación oficial, equipo y auditorías en fuentes primarias.",
    ];

    return {
      titulo: `Factores de evaluación · ${coin.name}`,
      respuesta: `Puntos clave de análisis objetivo para ${coin.name} (clasificación ${coin.color || "en revisión"}):`,
      puntos_clave: checklist,
      recordatorio: EDUCATIONAL_DISCLAIMER,
      sugerencias: [
        "Seguridad y verificación de activos",
        "Resumen ejecutivo de este activo",
        "Riesgos en activos emergentes",
      ],
    };
  }

  // 5. Seguridad y prevención de fraudes
  if (
    norm.includes("estafa") ||
    norm.includes("scam") ||
    norm.includes("fraude") ||
    norm.includes("seguridad") ||
    norm.includes("verificacion")
  ) {
    return {
      titulo: "Seguridad operativa y prevención de fraudes",
      respuesta:
        "La mayoría de las pérdidas por fraude en criptoactivos provienen de ingeniería social, " +
        "enlaces falsificados y promesas de rendimientos garantizados.",
      puntos_clave: [
        "Rendimientos fijos o garantizados: cualquier propuesta que prometa retornos asegurados en cripto carece de sustento real.",
        "Custodia de credenciales: jamás entregues frases semilla (12 o 24 palabras) ni claves privadas a terceros o supuestos soportes.",
        "Verificación de dominios y contratos: confirma siempre las URLs oficiales y evita operar mediante mensajes privados no solicitados.",
        "Diversificación operativa: revisa liquidez y antigüedad del activo en fuentes públicas independientes.",
      ],
      recordatorio: "CriptoFaro es solo lectura: nunca solicita contraseñas, llaves privadas ni fondos.",
      sugerencias: [
        "Riesgos en activos emergentes",
        "Metodología del semáforo de riesgo",
        "Glosario de métricas financieras",
      ],
    };
  }

  // 6. Activos emergentes
  if (norm.includes("proyectos nuevos") || norm.includes("emergentes") || norm.includes("riesgosos")) {
    return {
      titulo: "Perfil de riesgo en activos emergentes",
      respuesta:
        "Los proyectos de reciente lanzamiento concentran la mayor parte de la volatilidad extrema " +
        "del sector y presentan una tasa elevada de pérdida de liquidez.",
      puntos_clave: [
        "Histórico limitado: sin varios ciclos de mercado es difícil evaluar su resiliencia en escenarios bajistas.",
        "Liquidez superficial: flujos relativamente pequeños pueden provocar variaciones abruptas de precio.",
        "Tendencia no equivale a solidez: la atención social suele responder a especulación de corto plazo, no a fundamentos.",
        "Riesgo de ejecución y gobernanza: muchos proyectos nuevos carecen de auditorías completas o equipos verificables.",
      ],
      recordatorio: "Analiza el Radar como monitor de actividad y volatilidad, nunca como señal automática.",
      sugerencias: [
        "Seguridad y verificación de activos",
        "Metodología del semáforo de riesgo",
        "Glosario de métricas financieras",
      ],
    };
  }

  // 7. Metodología del semáforo
  if (norm.includes("cada color") || norm.includes("colores") || norm.includes("semaforo") || norm.includes("metodologia")) {
    return {
      titulo: "Metodología del Semáforo de Riesgo",
      respuesta:
        "El índice evalúa 4 variables públicas de mercado (ranking de capitalización, volatilidad 24h/30d, " +
        "ratio de liquidez y caída desde ATH) en una escala transparente de 0 a 8 puntos.",
      puntos_clave: [
        "VERDE (0–1 pt · Riesgo moderado en cripto): activos de gran capitalización con volatilidad contenida y liquidez sólida.",
        "AMARILLO (2–3 pts · Precaución): señales mixtas por tamaño intermedio, variaciones notables o retrocesos acumulados.",
        "ROJO (4–8 pts · Riesgo muy alto): concurrencia de factores de fragilidad como baja capitalización, saltos extremos o desplome >80% desde ATH.",
        "El porcentaje visual (10% a 100%) normaliza el puntaje para comparar activos de forma homogénea.",
      ],
      recordatorio: "Es una métrica descriptiva de riesgo estructural, no una recomendación de inversión.",
      sugerencias: [
        "¿Cómo leer el Índice de Miedo y Codicia?",
        "Impacto político y macro en cripto",
        "Glosario de métricas financieras",
      ],
    };
  }

  // 8. Glosario de métricas
  if (
    norm.includes("diccionario") ||
    norm.includes("palabras raras") ||
    norm.includes("glosario") ||
    norm.includes("metricas") ||
    ["volatilidad", "liquidez", "capitalizacion", "ranking", "ath"].some((t) => norm.includes(t))
  ) {
    return {
      titulo: "Glosario esencial de métricas de mercado",
      respuesta: "Definiciones concisas de las variables que estructuran el análisis de CriptoFaro:",
      puntos_clave: [
        "Volatilidad: magnitud de las fluctuaciones de precio en un periodo (24h o 30d); a mayor porcentaje, mayor incertidumbre.",
        "Capitalización: valor agregado de la oferta circulante multiplicada por el precio actual; mide la escala del proyecto.",
        "Ranking: posición relativa del activo según su capitalización global (#1 corresponde al mayor activo del mercado).",
        "Liquidez: relación entre el volumen negociado en 24h y la capitalización; mide la facilidad de intercambio sin alterar el precio.",
        "ATH (All-Time High): máximo histórico registrado; la distancia porcentual refleja el retroceso acumulado desde ese pico.",
      ],
      recordatorio: "Puedes consultar la definición contextual de cada métrica tocando el ícono (?) junto a cada indicador.",
      sugerencias: [
        "Metodología del semáforo de riesgo",
        "¿Cómo leer el Índice de Miedo y Codicia?",
        "Impacto político y macro en cripto",
      ],
    };
  }

  // 8b. Índice de Miedo y Codicia
  if (["miedo", "codicia", "fear", "greed", "sentimiento", "euforia", "panico"].some((t) => norm.includes(t))) {
    return {
      titulo: "Cómo interpretar el Índice de Miedo y Codicia (0–100)",
      respuesta:
        "El Índice de Miedo y Codicia resume el estado emocional agregado del mercado cripto " +
        "en una escala de 0 (Miedo Extremo) a 100 (Codicia Extrema), combinando volatilidad, " +
        "momentum/volumen, dominancia de Bitcoin y actividad de mercado.",
      puntos_clave: [
        "0 a 24 (Miedo Extremo) y 25 a 44 (Miedo): predominan la cautela y la aversión al riesgo, con mayor sensibilidad a noticias negativas y liquidaciones rápidas.",
        "45 a 55 (Neutral): equilibrio temporal sin presión emocional extrema; el precio suele responder más a catalizadores individuales.",
        "56 a 74 (Codicia) y 75 a 100 (Codicia Extrema): entusiasmo elevado y apalancamiento creciente; históricamente aumenta la fragilidad ante correcciones bruscas.",
        "Criterio objetivo: utilízalo como termómetro de contexto junto con la liquidez, el ranking y los niveles técnicos semanales, nunca como señal automática.",
      ],
      recordatorio:
        "El sentimiento de mercado puede permanecer en zonas extremas durante semanas; es un indicador descriptivo, no asesoría financiera.",
      sugerencias: [
        "Metodología del semáforo de riesgo",
        "Impacto político y macro en cripto",
        "Glosario de métricas financieras",
      ],
    };
  }

  // 9. Noticias políticas, macro y eventos
  if (
    [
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
    ].some((t) => norm.includes(t))
  ) {
    return {
      titulo: "Impacto de noticias políticas y macroeconómicas en cripto",
      respuesta:
        "Aunque los criptoactivos operan en redes descentralizadas, su liquidez y valoración " +
        "responden directamente al entorno macroeconómico, la política monetaria y la regulación internacional.",
      puntos_clave: [
        "Tasas de interés e inflación (Fed / bancos centrales): condiciones financieras restrictivas encarecen el capital y suelen presionar a la baja a los activos de riesgo.",
        "Regulación y geopolítica (leyes, SEC, fiscalidad, aranceles): la claridad normativa favorece el flujo institucional, mientras que sanciones o conflictos elevan la volatilidad.",
        "Catalizadores del sector (ETFs, actualizaciones de protocolo, incidentes de seguridad): impactan primero al activo implicado y luego se propagan por correlación al resto del mercado.",
        "Criterio operativo: contrasta los titulares de impacto inmediato con la liquidez real, los niveles semanales y el índice de riesgo en la ficha técnica.",
      ],
      recordatorio:
        "Puedes activar las alertas en el panel de notificaciones para seguir eventos macro y regulatorios en tiempo real.",
      sugerencias: [
        "¿Cómo leer el Índice de Miedo y Codicia?",
        "Metodología del semáforo de riesgo",
        "Glosario de métricas financieras",
      ],
    };
  }

  // Fallback determinístico
  const extraTip = coin ? ` Actualmente tienes abierta la ficha de ${coin.name} (índice ${coin.color}).` : "";
  return {
    titulo: "Faro · Asistente de análisis de mercado",
    respuesta:
      `Consulta registrada: "${tema.trim()}". Faro opera con respuestas determinísticas ` +
      `sobre métricas reales de mercado y marcos de evaluación de riesgo.${extraTip} ` +
      "Selecciona uno de los siguientes temas para obtener un desglose directo:",
    puntos_clave: [
      "Desglose del índice de riesgo, liquidez y tendencia a 30 días del activo abierto en pantalla.",
      "Lectura del Índice de Miedo y Codicia y análisis del impacto político/macro en el sector.",
      "Definición de indicadores clave: volatilidad, capitalización, ranking, liquidez y ATH.",
    ],
    recordatorio: EDUCATIONAL_DISCLAIMER,
    sugerencias: coin
      ? [...COIN_QUICK_QUESTIONS.slice(0, 2), ...GENERAL_QUICK_QUESTIONS.slice(0, 2)]
      : GENERAL_QUICK_QUESTIONS,
  };
}
