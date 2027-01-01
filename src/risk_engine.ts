/**
 * Motor determinístico del Semáforo de Riesgo para CriptoFaro (Cloudflare Workers).
 *
 * Reglas matemáticas exactas (máximo 8 puntos), 100% libres de asesoría financiera.
 */

import type { CoinAnalysisPayload, RiskColor, RiskEvaluation } from "./types";

export const MAX_RISK_POINTS = 8;

export const EDUCATIONAL_DISCLAIMER =
  "Herramienta 100% educativa e informativa. No constituye asesoría financiera " +
  "ni recomendación de inversión. Toda criptomoneda conlleva riesgo de pérdida.";

export const METRIC_TOOLTIPS: Record<string, string> = {
  ranking:
    "Posición de la moneda según su valor total en el mercado (capitalización). " +
    "Mientras más cerca del #1, más grande y consolidado suele ser el proyecto.",
  capitalizacion:
    "Capitalización: es el valor total de todas las monedas en circulación " +
    "multiplicado por su precio actual; sirve para medir el tamaño de la moneda.",
  variacion_24h:
    "Cuánto subió o bajó el precio en las últimas 24 horas. Refleja la " +
    "volatilidad diaria, es decir, qué tan bruscos son sus cambios de precio.",
  variacion_30d:
    "Cambio acumulado del precio durante los últimos 30 días. Ayuda a ver si " +
    "la moneda viene estable o atravesando altibajos fuertes.",
  liquidez:
    "Liquidez: relación entre el dinero movido en las últimas 24 horas y el " +
    "tamaño total de la moneda. Si es baja, mover dinero puede alterar mucho el precio.",
  ath:
    "ATH significa 'máximo histórico': el precio más alto que alcanzó esta moneda " +
    "en toda su historia, y qué porcentaje ha caído desde ese punto.",
  grafico_7d:
    "Muestra cómo se movió el precio real durante los últimos 7 días. Sirve para ver " +
    "el ritmo reciente de la moneda, pero el pasado nunca asegura lo que pasará mañana.",
  miedo_codicia:
    "Mide el sentimiento emocional agregado del mercado cripto de 0 (Miedo Extremo) a 100 (Codicia Extrema) " +
    "combinando volatilidad, volumen, dominancia y actividad reciente.",
};

function safeFloat(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function safeInt(value: unknown): number | null {
  const num = safeFloat(value);
  return num === null ? null : Math.trunc(num);
}

function formatPct(value: number | null): string {
  if (value === null) return "sin dato";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

export interface EvaluateRiskInput {
  market_cap_rank?: number | null;
  price_change_percentage_24h?: number | null;
  price_change_percentage_30d?: number | null;
  total_volume_usd?: number | null;
  market_cap_usd?: number | null;
  ath_change_percentage?: number | null;
  coin_name?: string;
}

export function evaluateRisk(input: EvaluateRiskInput): RiskEvaluation {
  const rank = safeInt(input.market_cap_rank);
  const change24h = safeFloat(input.price_change_percentage_24h);
  const change30d = safeFloat(input.price_change_percentage_30d);
  const volumeUsd = safeFloat(input.total_volume_usd);
  const mcapUsd = safeFloat(input.market_cap_usd);
  const athChange = safeFloat(input.ath_change_percentage);
  const coinName = input.coin_name || "esta moneda";

  let puntos = 0;
  const reasons: string[] = [];

  // 1. Tamaño de mercado (market_cap_rank)
  let rankPoints = 0;
  let rankSummary = "";
  if (rank !== null && rank >= 1 && rank <= 30) {
    rankPoints = 0;
    rankSummary =
      `Tamaño consolidado: ocupa el puesto #${rank} del mercado ` +
      "(ranking mide qué tan grande es frente a todas las demás criptomonedas).";
    reasons.push(rankSummary);
  } else if (rank !== null && rank >= 31 && rank <= 150) {
    rankPoints = 1;
    rankSummary =
      `Tamaño mediano: ocupa el puesto #${rank} del mercado. Es conocida, ` +
      "pero más sensible a sacudidas que las 30 monedas más grandes.";
    reasons.push(rankSummary);
  } else {
    rankPoints = 3;
    if (rank === null || rank <= 0) {
      rankSummary =
        "Sin puesto claro en el ranking principal: suele tratarse de un proyecto " +
        "muy pequeño o muy reciente, donde el riesgo de caídas bruscas es mucho mayor.";
    } else {
      rankSummary =
        `Tamaño pequeño o emergente: está en el puesto #${rank} del mercado ` +
        "(por debajo del top 150). Las monedas más pequeñas suelen moverse de forma impredecible.";
    }
    reasons.push(rankSummary);
  }
  puntos += rankPoints;

  // 2. Volatilidad (|24h| y |30d|)
  const abs24h = change24h !== null ? Math.abs(change24h) : 0;
  const abs30d = change30d !== null ? Math.abs(change30d) : 0;

  let volPoints = 0;
  let volSummary = "";
  if (abs24h >= 12.0 || abs30d >= 45.0) {
    volPoints = 3;
    volSummary =
      `Volatilidad muy alta (cambios bruscos de precio): se movió ${formatPct(change24h)} ` +
      `en 24 horas y ${formatPct(change30d)} en 30 días. Su precio puede subir o caer fuerte en poco tiempo.`;
    reasons.push(volSummary);
  } else if (abs24h >= 6.0 || abs30d >= 25.0) {
    volPoints = 1;
    volSummary =
      `Volatilidad notable (saltos visibles en el precio): cambió ${formatPct(change24h)} ` +
      `en 24 horas y ${formatPct(change30d)} en 30 días. Conviene observarla con calma.`;
    reasons.push(volSummary);
  } else {
    volPoints = 0;
    if (change24h === null && change30d === null) {
      volSummary = "Sin datos recientes de variación de precio para medir su volatilidad exacta.";
    } else {
      volSummary =
        `Volatilidad contenida para el mundo cripto: varió ${formatPct(change24h)} ` +
        `en 24 horas y ${formatPct(change30d)} en 30 días.`;
    }
    reasons.push(volSummary);
  }
  puntos += volPoints;

  // 3. Liquidez (total_volume_usd / market_cap_usd)
  let liquidityRatio: number | null = null;
  let liqPoints = 0;
  let liqSummary = "";
  if (mcapUsd !== null && mcapUsd > 0 && volumeUsd !== null) {
    liquidityRatio = volumeUsd / mcapUsd;
    if (liquidityRatio < 0.01) {
      liqPoints = 1;
      liqSummary =
        `Liquidez baja (${(liquidityRatio * 100).toFixed(2)}% de su tamaño movido en 24h): ` +
        "hay poco intercambio activo, lo que hace que el precio sea más fácil de alterar de golpe.";
      reasons.push(liqSummary);
    } else {
      liqPoints = 0;
      liqSummary =
        `Liquidez saludable (${(liquidityRatio * 100).toFixed(2)}% de su tamaño movido en 24h): ` +
        "circula suficiente actividad diaria para que el precio no salte por un solo movimiento.";
      reasons.push(liqSummary);
    }
  } else {
    liqPoints = 0;
    liqSummary = "No hay datos completos de capitalización y volumen para calcular su relación de liquidez.";
  }
  puntos += liqPoints;

  // 4. Caída desde máximo histórico (ATH)
  let athPoints = 0;
  let athSummary = "";
  if (athChange !== null && athChange <= -80.0) {
    athPoints = 1;
    athSummary =
      `Caída profunda desde su máximo histórico (ATH): hoy está ${Math.abs(athChange).toFixed(1)}% ` +
      "por debajo del precio más alto que alcanzó alguna vez. Eso demuestra que ha perdido gran parte " +
      "de su valor previo y que nada garantiza que vuelva a ese nivel.";
    reasons.push(athSummary);
  } else {
    athPoints = 0;
    if (athChange !== null) {
      athSummary =
        `Distancia a su máximo histórico (ATH): está a ${formatPct(athChange)} ` +
        "del precio más alto que ha tenido en su historia.";
    } else {
      athSummary = "Sin dato disponible de máximo histórico (ATH).";
    }
  }
  puntos += athPoints;

  // Porcentaje visual de riesgo: min(100, max(10, round((puntos / 8) * 100)))
  // Nota: Python round(12.5) = 12 (banker's rounding) vs Math.round(12.5) = 13; replicamos precisión estándar
  const rawPct = (puntos / MAX_RISK_POINTS) * 100;
  const roundedPct =
    Math.abs(rawPct - Math.floor(rawPct) - 0.5) < 1e-9
      ? Math.floor(rawPct) % 2 === 0
        ? Math.floor(rawPct)
        : Math.ceil(rawPct)
      : Math.round(rawPct);
  const riskPercentage = Math.min(100, Math.max(10, roundedPct));

  // Clasificación del semáforo
  let color: RiskColor;
  let label: string;
  let whatItMeans: string;

  if (puntos <= 1) {
    color = "VERDE";
    label = "Riesgo moderado dentro de cripto";
    whatItMeans =
      `${coinName} muestra señales de mayor estabilidad relativa frente al resto del mercado cripto. ` +
      "Eso NO significa que sea segura ni libre de pérdidas: incluso las monedas en verde pueden " +
      "bajar bastante en un mal mes. Es un buen punto de partida para aprender cómo se comporta el mercado.";
  } else if (puntos <= 3) {
    color = "AMARILLO";
    label = "Precaución";
    whatItMeans =
      `${coinName} tiene señales mixtas: puede tener movimientos bruscos, un tamaño intermedio o ` +
      "una caída fuerte acumulada. Si estás analizando este activo, tómate tiempo para entender bien cómo funciona " +
      "antes de exponerte a volatilidad elevada.";
  } else {
    color = "ROJO";
    label = "Riesgo muy alto";
    whatItMeans =
      `${coinName} reúne varias señales de alerta a la vez (como tamaño muy pequeño, saltos extremos ` +
      "de precio, poca liquidez o desplome desde su pico histórico). Es el tipo de activo donde más fácil " +
      "resulta sufrir pérdidas severas en poco tiempo.";
  }

  return {
    color,
    label,
    score: puntos,
    max_score: MAX_RISK_POINTS,
    risk_percentage: riskPercentage,
    reasons,
    what_it_means: whatItMeans,
    liquidity_ratio: liquidityRatio !== null ? Number(liquidityRatio.toFixed(6)) : null,
    breakdown: {
      tamano_mercado: { points: rankPoints, detail: rankSummary },
      volatilidad: { points: volPoints, detail: volSummary },
      liquidez: { points: liqPoints, detail: liqSummary },
      caida_ath: { points: athPoints, detail: athSummary },
    },
  };
}

export function compareCoinAnalyses(
  analysisA: CoinAnalysisPayload,
  analysisB: CoinAnalysisPayload,
): {
  headline: string;
  highlights: string[];
  takeaway: string;
  disclaimer: string;
} {
  const nameA = analysisA.coin.name;
  const nameB = analysisB.coin.name;
  const scoreA = analysisA.risk.score;
  const scoreB = analysisB.risk.score;

  let headline: string;
  if (scoreA < scoreB) {
    headline =
      `En este momento, ${nameA} muestra menos señales de riesgo (${analysisA.risk.color}, ` +
      `${scoreA}/8 pts) que ${nameB} (${analysisB.risk.color}, ${scoreB}/8 pts).`;
  } else if (scoreB < scoreA) {
    headline =
      `En este momento, ${nameB} muestra menos señales de riesgo (${analysisB.risk.color}, ` +
      `${scoreB}/8 pts) que ${nameA} (${analysisA.risk.color}, ${scoreA}/8 pts).`;
  } else {
    headline = `Ambas monedas marcan el mismo nivel actual de riesgo (${scoreA}/8 pts · ${analysisA.risk.color}).`;
  }

  const highlights: string[] = [];

  const rankA = analysisA.metrics.market_cap_rank;
  const rankB = analysisB.metrics.market_cap_rank;
  if (rankA && rankB) {
    const bigger = rankA < rankB ? nameA : nameB;
    highlights.push(
      `Tamaño en el mercado (ranking): ${nameA} está en #${rankA} y ${nameB} en #${rankB}. ` +
        `${bigger} es un proyecto más grande y consolidado hoy.`,
    );
  } else if (rankA || rankB) {
    const ranked = rankA ? nameA : nameB;
    const unranked = rankA ? nameB : nameA;
    highlights.push(
      `Tamaño en el mercado: ${ranked} tiene ranking consolidado, mientras que ${unranked} ` +
        "no figura en los puestos principales (mayor incertidumbre).",
    );
  }

  const ch30A = safeFloat(analysisA.metrics.price_change_percentage_30d);
  const ch30B = safeFloat(analysisB.metrics.price_change_percentage_30d);
  if (ch30A !== null && ch30B !== null) {
    const calmer = Math.abs(ch30A) <= Math.abs(ch30B) ? nameA : nameB;
    highlights.push(
      `Volatilidad del último mes (30d): ${nameA} se movió ${formatPct(ch30A)} y ${nameB} ` +
        `${formatPct(ch30B)}. ${calmer} tuvo sacudidas menos bruscas recientemente.`,
    );
  }

  const liqA = safeFloat(analysisA.metrics.liquidity_ratio);
  const liqB = safeFloat(analysisB.metrics.liquidity_ratio);
  if (liqA !== null && liqB !== null) {
    const moreLiquid = liqA >= liqB ? nameA : nameB;
    highlights.push(
      `Liquidez diaria (movimiento vs tamaño): ${nameA} mueve ${(liqA * 100).toFixed(2)}% diario y ` +
        `${nameB} ${(liqB * 100).toFixed(2)}%. ${moreLiquid} presenta mayor actividad relativa hoy.`,
    );
  }

  const athA = safeFloat(analysisA.metrics.ath_change_percentage);
  const athB = safeFloat(analysisB.metrics.ath_change_percentage);
  if (athA !== null && athB !== null) {
    highlights.push(
      `Distancia al máximo histórico (ATH): ${nameA} está a ${formatPct(athA)} de su pico ` +
        `y ${nameB} a ${formatPct(athB)}. Ninguna garantiza volver a su máximo pasado.`,
    );
  }

  return {
    headline,
    highlights,
    takeaway:
      "Comparar dos monedas lado a lado sirve para notar diferencias de tamaño y estabilidad. " +
      "Recuerda: tener menos puntos de riesgo no significa 'cero riesgo' ni es una invitación a actuar.",
    disclaimer: EDUCATIONAL_DISCLAIMER,
  };
}
