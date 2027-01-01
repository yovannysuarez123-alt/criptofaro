import { describe, expect, it } from "vitest";

import { answerQuestion, buildUserProfile } from "../guide_assistant";
import { app } from "../index";
import { classifyFearAndGreed, parseUsdNumber } from "../market_client";
import {
  RSS_FEEDS,
  analyzeNewsImpact,
  buildTechnicalAnalysis,
  detectMentionedCoins,
  extractParagraphsFromHtml,
  parseRssXmlItems,
} from "../news_engine";
import { compareCoinAnalyses, evaluateRisk } from "../risk_engine";
import type { CoinAnalysisPayload, CoinDetails } from "../types";

const FORBIDDEN_ADVICE = ["compra", "vende"];

function assertNoFinancialAdvice(text: string): void {
  const lower = text.toLowerCase();
  for (const word of FORBIDDEN_ADVICE) {
    expect(lower, `Se detectó texto prohibido '${word}' en: ${text}`).not.toContain(word);
  }
}

describe("risk_engine.ts — Semáforo de Riesgo determinístico", () => {
  it("clasifica VERDE con 0-1 puntos y mínimo visual 10%", () => {
    const res = evaluateRisk({
      market_cap_rank: 1,
      price_change_percentage_24h: 1.8,
      price_change_percentage_30d: 8.5,
      total_volume_usd: 25_000_000_000,
      market_cap_usd: 1_200_000_000_000,
      ath_change_percentage: -12.0,
      coin_name: "Bitcoin",
    });
    expect(res.color).toBe("VERDE");
    expect(res.score).toBe(0);
    expect(res.risk_percentage).toBe(10);
    assertNoFinancialAdvice(`${res.what_it_means} ${res.reasons.join(" ")}`);
  });

  it("clasifica AMARILLO con 2-3 puntos en rangos exactos", () => {
    const res = evaluateRisk({
      market_cap_rank: 55, // +1
      price_change_percentage_24h: 7.2, // +1
      price_change_percentage_30d: 18.0,
      total_volume_usd: 5_000_000,
      market_cap_usd: 1_000_000_000, // 0.005 < 0.01 -> +1
      ath_change_percentage: -40.0,
      coin_name: "Proyecto Medio",
    });
    expect(res.color).toBe("AMARILLO");
    expect(res.score).toBe(3);
    expect(res.risk_percentage).toBe(38);
    assertNoFinancialAdvice(`${res.what_it_means} ${res.reasons.join(" ")}`);
  });

  it("clasifica ROJO con 4+ puntos y tope máximo 8 pts (100%)", () => {
    const res = evaluateRisk({
      market_cap_rank: 420, // +3
      price_change_percentage_24h: -16.5, // +3
      price_change_percentage_30d: -52.0,
      total_volume_usd: 100_000,
      market_cap_usd: 50_000_000, // 0.002 < 0.01 -> +1
      ath_change_percentage: -88.5, // +1
      coin_name: "Token Volátil",
    });
    expect(res.color).toBe("ROJO");
    expect(res.score).toBe(8);
    expect(res.risk_percentage).toBe(100);
    assertNoFinancialAdvice(`${res.what_it_means} ${res.reasons.join(" ")}`);
  });

  it("maneja valores nulos y fronteras exactas sin errores", () => {
    const res = evaluateRisk({
      market_cap_rank: null, // +3
      price_change_percentage_24h: null,
      price_change_percentage_30d: -45.0, // +3
      total_volume_usd: null,
      market_cap_usd: 0,
      ath_change_percentage: -80.0, // +1
      coin_name: "Sin Ranking",
    });
    expect(res.color).toBe("ROJO");
    expect(res.score).toBe(7);
    expect(res.liquidity_ratio).toBeNull();
  });

  it("compara dos activos sin emitir asesoría financiera", () => {
    const riskA = evaluateRisk({
      market_cap_rank: 1,
      price_change_percentage_24h: 1.2,
      price_change_percentage_30d: 4.0,
      total_volume_usd: 20_000_000_000,
      market_cap_usd: 1_000_000_000_000,
      ath_change_percentage: -10,
      coin_name: "Bitcoin",
    });
    const riskB = evaluateRisk({
      market_cap_rank: 220,
      price_change_percentage_24h: 14.0,
      price_change_percentage_30d: 55.0,
      total_volume_usd: 1_000_000,
      market_cap_usd: 200_000_000,
      ath_change_percentage: -85,
      coin_name: "Alt Emergente",
    });
    const payloadA: CoinAnalysisPayload = {
      coin: { id: "bitcoin", name: "Bitcoin", symbol: "BTC", image: "", categories: [], last_updated: null },
      metrics: {
        price_usd: 90000,
        market_cap_rank: 1,
        market_cap_usd: 1e12,
        total_volume_usd: 2e10,
        price_change_percentage_24h: 1.2,
        price_change_percentage_7d: 2.5,
        price_change_percentage_30d: 4.0,
        ath_usd: 100000,
        ath_change_percentage: -10,
        liquidity_ratio: riskA.liquidity_ratio,
        sparkline_7d: [],
        high_7d_usd: null,
        low_7d_usd: null,
      },
      risk: riskA,
      tooltips: {},
      disclaimer: "",
      source: "CoinGecko",
      cached: true,
    };
    const payloadB: CoinAnalysisPayload = {
      ...payloadA,
      coin: { id: "alt-emergente", name: "Alt Emergente", symbol: "ALT", image: "", categories: [], last_updated: null },
      metrics: {
        ...payloadA.metrics,
        market_cap_rank: 220,
        price_change_percentage_30d: 55.0,
        ath_change_percentage: -85,
        liquidity_ratio: riskB.liquidity_ratio,
      },
      risk: riskB,
    };
    const cmp = compareCoinAnalyses(payloadA, payloadB);
    expect(cmp.headline).toContain("Bitcoin");
    expect(cmp.highlights.length).toBeGreaterThanOrEqual(3);
    assertNoFinancialAdvice(`${cmp.headline} ${cmp.highlights.join(" ")} ${cmp.takeaway}`);
  });
});

describe("guide_assistant.ts — Asistente Faro determinístico", () => {
  it("genera perfiles personalizados y rechaza opciones inválidas", () => {
    const beginner = buildUserProfile("Cero (es mi primera vez)", "Me asustaría si baja 20%", "Aprender sin arriesgar");
    expect(beginner.nombre_perfil).toBe("Aprendiz Observador");
    expect(beginner.reglas_de_oro).toHaveLength(3);
    expect(beginner.monedas_ejemplo).toHaveLength(3);
    assertNoFinancialAdvice(`${beginner.descripcion} ${beginner.reglas_de_oro.join(" ")}`);

    const cautious = buildUserProfile("Cero (es mi primera vez)", "Lo aguanto si entiendo por qué", "Entender monedas grandes");
    expect(cautious.nombre_perfil).toBe("Explorador Cauteloso");
    assertNoFinancialAdvice(`${cautious.descripcion} ${cautious.reglas_de_oro.join(" ")}`);

    expect(() => buildUserProfile("invalida", "aguanto", "grandes")).toThrow();
  });

  it("responde consultas contextuales, Miedo y Codicia, política/macro y glosario sin asesoría", () => {
    const sampleContext = {
      coin: { id: "bitcoin", name: "Bitcoin", symbol: "BTC" },
      metrics: {
        price_usd: 88000,
        market_cap_rank: 1,
        price_change_percentage_24h: -2.4,
        price_change_percentage_30d: 11.2,
        ath_change_percentage: -15.0,
        liquidity_ratio: 0.025,
      },
      risk: { color: "VERDE", label: "Riesgo moderado dentro de cripto", score: 0, risk_percentage: 10 },
    };

    const topics = [
      "Resumen ejecutivo de este activo",
      "Desglose del índice de riesgo",
      "Lectura de tendencia a 30 días",
      "Factores clave antes de exponerse",
      "¿Cómo leer el Índice de Miedo y Codicia?",
      "Impacto político y macro en cripto",
      "Glosario de métricas financieras",
      "¿Cómo evito caer en estafas?",
    ];

    for (const topic of topics) {
      const ans = answerQuestion(topic, sampleContext);
      expect(ans.titulo.length).toBeGreaterThan(5);
      expect(ans.respuesta.length).toBeGreaterThan(20);
      expect(ans.puntos_clave.length).toBeGreaterThan(0);
      assertNoFinancialAdvice(`${ans.titulo} ${ans.respuesta} ${ans.puntos_clave.join(" ")} ${ans.recordatorio}`);
    }
  });
});

describe("market_client.ts — Índice de Miedo y Codicia y utilidades", () => {
  it("clasifica correctamente las 5 zonas del Índice de Miedo y Codicia sin asesoría", () => {
    const cases: Array<[number, string, string]> = [
      [12, "Miedo Extremo", "EXTREME_FEAR"],
      [35, "Miedo", "FEAR"],
      [50, "Neutral", "NEUTRAL"],
      [66, "Codicia", "GREED"],
      [88, "Codicia Extrema", "EXTREME_GREED"],
    ];
    for (const [val, expectedLabel, expectedZone] of cases) {
      const res = classifyFearAndGreed(val);
      expect(res.label).toBe(expectedLabel);
      expect(res.zone).toBe(expectedZone);
      assertNoFinancialAdvice(res.interpretacion);
    }
  });

  it("parsea números USD con formato y maneja nulos", () => {
    expect(parseUsdNumber("$92,450.25")).toBe(92450.25);
    expect(parseUsdNumber("-4.2")).toBe(-4.2);
    expect(parseUsdNumber(null)).toBeNull();
    expect(parseUsdNumber("N/A")).toBeNull();
  });
});

describe("news_engine.ts — 19 fuentes RSS, detección limpia y análisis técnico", () => {
  it("divide las 19 fuentes reales en Lote A (10 independientes) y Lote B (9 medios/macro)", () => {
    expect(RSS_FEEDS).toHaveLength(19);
    const batchA = RSS_FEEDS.filter((f) => f.batch === "a");
    const batchB = RSS_FEEDS.filter((f) => f.batch === "b");
    expect(batchA).toHaveLength(10);
    expect(batchA.every((f) => f.source_tier === "independiente")).toBe(true);
    expect(batchB).toHaveLength(9);
  });

  it("detecta monedas reales evitando falsos positivos del español ('sol', 'op', 'link', 'uni')", () => {
    const spanishNoise =
      "Bajo el sol de verano, la op de prensa en el link de la uni analizó un ton de datos near la plaza.";
    expect(detectMentionedCoins(spanishNoise)).toHaveLength(0);

    const realCrypto = "Bitcoin y Ethereum lideran el volumen mientras $SOL y XRP reaccionan a la SEC.";
    const detected = detectMentionedCoins(realCrypto).map((c) => c.id);
    expect(detected).toContain("bitcoin");
    expect(detected).toContain("ethereum");
    expect(detected).toContain("solana");
    expect(detected).toContain("ripple");
  });

  it("analiza impacto político, de seguridad y de adopción sin asesoría financiera", () => {
    const macro = analyzeNewsImpact(
      "La Reserva Federal mantiene tasas de interés y advierte sobre inflación alta",
      "Los mercados cripto y Bitcoin reaccionan con volatilidad tras el anuncio.",
    );
    expect(macro.categoria).toBe("politica");
    expect(macro.nivel_impacto).toBe("ALTO");
    expect(macro.is_political).toBe(true);
    assertNoFinancialAdvice(
      `${macro.como_afecta_moneda} ${macro.como_afecta_mercado} ${macro.sugerencia_educativa}`,
    );

    const hack = analyzeNewsImpact(
      "Protocolo DeFi sufre hackeo millonario y alerta a usuarios de Ethereum",
      "El robo provocó liquidaciones rápidas.",
    );
    expect(hack.event_type).toBe("Seguridad e Infraestructura");
    expect(hack.tono_impacto).toBe("NEGATIVO");
    assertNoFinancialAdvice(
      `${hack.como_afecta_moneda} ${hack.como_afecta_mercado} ${hack.sugerencia_educativa}`,
    );
  });

  it("extrae párrafos limpios de HTML y parsea RSS XML con CDATA y entidades en español", () => {
    const sampleHtml = `
      <html><head><style>.x{color:red}</style></head>
      <body>
        <nav><p>Menú de navegación muy largo que no debería aparecer jamás en el cuerpo.</p></nav>
        <article>
          <p>Bitcoin registr&oacute; una jornada de fuerte volumen institucional en los principales mercados globales durante la sesi&oacute;n europea.</p>
          <p>Aceptamos cookies para mejorar tu experiencia, suscr&iacute;bete a nuestro newsletter diario.</p>
          <p>Los analistas se&ntilde;alan que la liquidez en derivados alcanz&oacute; m&aacute;ximos trimestrales frente a la reuni&oacute;n de la Reserva Federal.</p>
        </article>
      </body></html>
    `;
    const paragraphs = extractParagraphsFromHtml(sampleHtml);
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]).toContain("registró");
    expect(paragraphs[1]).toContain("señalan");

    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/">
        <channel>
          <item>
            <title><![CDATA[Bitcoin supera resistencia clave tras reporte de inflaci&oacute;n en EEUU]]></title>
            <link>https://ejemplo.test/noticia-btc</link>
            <pubDate>Thu, 31 Dec 2026 15:00:00 GMT</pubDate>
            <media:content url="https://ejemplo.test/btc.jpg" />
            <description><![CDATA[Resumen breve del movimiento de Bitcoin en la semana.]]></description>
            <content:encoded><![CDATA[<p>Bitcoin consolid&oacute; soporte semanal mientras el volumen al contado creci&oacute; con fuerza en los principales intercambios regulados.</p>]]></content:encoded>
          </item>
        </channel>
      </rss>`;
    const parsed = parseRssXmlItems(sampleXml, RSS_FEEDS[0]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].title).toContain("inflación");
    expect(parsed[0].image).toBe("https://ejemplo.test/btc.jpg");
    expect(parsed[0].is_independent).toBe(true);
    expect(parsed[0].monedas_afectadas[0].id).toBe("bitcoin");
  });

  it("construye Análisis Técnico real completo con 4 secciones y sin asesoría", () => {
    const coin: CoinDetails = {
      id: "bitcoin",
      name: "Bitcoin",
      symbol: "BTC",
      image: "https://example.com/btc.png",
      categories: [],
      market_cap_rank: 1,
      price_usd: 92000,
      market_cap_usd: 1_800_000_000_000,
      total_volume_usd: 42_000_000_000,
      price_change_percentage_24h: 2.1,
      price_change_percentage_7d: 4.8,
      price_change_percentage_30d: 12.5,
      ath_usd: 108000,
      ath_change_percentage: -14.8,
      sparkline_7d: [87000, 88200, 89500, 90100, 91400, 92000],
      high_7d_usd: 92500,
      low_7d_usd: 87000,
      last_updated: "2026-12-31T16:00:00Z",
      source: "CoinGecko",
    };
    const impact = analyzeNewsImpact("Bitcoin acelera adopción institucional con flujos en ETF", "");
    const ta = buildTechnicalAnalysis(impact, coin);
    expect(ta.activo_referencia.id).toBe("bitcoin");
    expect(ta.soporte_7d).toBe(87000);
    expect(ta.resistencia_7d).toBe(92500);
    expect(ta.media_7d).not.toBeNull();
    expect(ta.secciones).toHaveLength(4);
    for (const sec of ta.secciones) {
      assertNoFinancialAdvice(`${sec.titulo} ${sec.texto}`);
    }
  });
});

describe("index.ts — Rutas HTTP de Hono", () => {
  it("responde 200 en /health con runtime cloudflare-workers", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const data = (await res.json()) as Record<string, string>;
    expect(data.status).toBe("ok");
    expect(data.service).toBe("CriptoFaro");
    expect(data.runtime).toBe("cloudflare-workers");
  });

  it("valida parámetros de /api/buscar y /api/comparar", async () => {
    const badSearch = await app.request("/api/buscar");
    expect(badSearch.status).toBe(400);

    const sameCompare = await app.request("/api/comparar?coin_a=bitcoin&coin_b=bitcoin");
    expect(sameCompare.status).toBe(400);
  });

  it("responde 200 en /api/historial sin DB y maneja /api/asistente/*", async () => {
    const hist = await app.request("/api/historial");
    expect(hist.status).toBe(200);
    expect(await hist.json()).toEqual({ items: [], count: 0 });

    const perfilRes = await app.request("/api/asistente/perfil", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experiencia: "cero",
        reaccion_caidas: "asustaria",
        objetivo: "aprender",
      }),
    });
    expect(perfilRes.status).toBe(200);
    const perfil = (await perfilRes.json()) as Record<string, unknown>;
    expect(perfil.nombre_perfil).toBeTruthy();

    const badPerfil = await app.request("/api/asistente/perfil", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ experiencia: "" }),
    });
    expect(badPerfil.status).toBe(422);

    const consultaRes = await app.request("/api/asistente/consulta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tema: "¿Cómo leer el Índice de Miedo y Codicia?" }),
    });
    expect(consultaRes.status).toBe(200);
    const consulta = (await consultaRes.json()) as Record<string, unknown>;
    expect(consulta.titulo).toBeTruthy();
    expect(Array.isArray(consulta.general_quick_questions)).toBe(true);
  });
});
