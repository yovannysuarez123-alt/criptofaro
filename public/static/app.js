/* ==========================================================================
   CriptoFaro — Frontend Vanilla JS
   Mercado Top 50, Semáforo de Riesgo, Lector de Noticias + Análisis Técnico,
   Alertas Cripto/Política, Comparador, Tema Claro/Oscuro y Asistente Faro
   ========================================================================== */

(() => {
  "use strict";

  const THEME_STORAGE_KEY = "criptofaro_theme_v1";
  const PROFILE_STORAGE_KEY = "criptofaro_personal_profile_v1";
  const NOTIF_PREFS_KEY = "criptofaro_notif_prefs_v1";
  const NOTIF_READ_KEY = "criptofaro_notif_read_v1";
  const NOTIF_PUSHED_KEY = "criptofaro_notif_pushed_v1";

  const COIN_QUICK_QUESTIONS = [
    "Resumen ejecutivo de este activo",
    "Desglose del índice de riesgo",
    "Lectura de tendencia a 30 días",
    "Factores clave antes de exponerse",
  ];

  const GENERAL_QUICK_QUESTIONS = [
    "¿Cómo leer el Índice de Miedo y Codicia?",
    "Impacto político y macro en cripto",
    "Metodología del semáforo de riesgo",
    "Glosario de métricas financieras",
  ];

  const TOOLTIP_TITLES = {
    ranking: "Ranking de capitalización",
    capitalizacion: "Capitalización de mercado",
    variacion_24h: "Variación 24 horas",
    variacion_30d: "Variación 30 días",
    liquidez: "Liquidez diaria (Vol/Cap)",
    ath: "Máximo histórico (ATH)",
    grafico_7d: "Serie de precio a 7 días",
    miedo_codicia: "Índice de Miedo y Codicia (0–100)",
  };

  const DEFAULT_TOOLTIPS = {
    ranking:
      "Posición relativa según la capitalización total del activo. Los activos del Top 30 concentran mayor liquidez y profundidad institucional.",
    variacion_24h:
      "Variación porcentual del precio en las últimas 24 horas. Refleja la volatilidad intradía reciente.",
    variacion_30d:
      "Variación acumulada en los últimos 30 días. Permite evaluar la dirección y amplitud de la tendencia mensual.",
    liquidez:
      "Cociente entre el volumen negociado en 24h y la capitalización total. Por debajo de 1% aumenta el riesgo de deslizamiento en el precio.",
    ath:
      "All-Time High: cotización máxima histórica registrada y retroceso porcentual acumulado (drawdown) desde ese nivel.",
    grafico_7d:
      "Evolución real de precios en los últimos 7 días con rango mínimo (soporte semanal) y máximo (resistencia semanal).",
    miedo_codicia:
      "Mide el sentimiento emocional agregado del mercado cripto de 0 (Miedo Extremo) a 100 (Codicia Extrema) usando volatilidad, volumen, dominancia y actividad reciente. Es un indicador de contexto, nunca asesoría financiera.",
  };

  const state = {
    theme: "dark",
    activeTab: "semaforo",
    currentCoinAnalysis: null,
    lastRequestedCoinId: null,
    sentimentLoaded: false,

    // Top 50 mercado
    marketLoaded: false,
    marketCoins: [],
    marketRiskFilter: "ALL",
    marketSearchQuery: "",
    marketSort: "rank_asc",

    // Radar tendencias
    trendingLoaded: false,
    trendingCoins: [],
    radarFilter: "ALL",
    radarSort: "trending",

    // Noticias & Lector completo
    newsLoaded: false,
    newsItems: [],
    newsCounts: { todas: 0, cripto: 0, politica: 0, evento: 0, independientes: 0, alto_impacto: 0 },
    newsSourcesCount: 0,
    newsCategory: "todas",
    newsSearchQuery: "",
    currentArticle: null,
    articleModalOpen: false,

    // Notificaciones y eventos
    eventsList: [],
    notifOpen: false,
    notifPrefs: {
      browserEnabled: false,
      politica: true,
      eventos: true,
      highOnly: false,
    },
    readNotifIds: [],
    pushedNotifIds: [],
    toastTimer: null,

    // Comparador
    compareLoadedOnce: false,

    // Buscador
    searchTimer: null,
    searchResults: [],
    searchHighlightIdx: -1,

    // Perfil & Faro
    profile: null,
    quizAnswers: {
      experiencia: null,
      reaccion_caidas: null,
      objetivo: null,
    },
    tooltips: { ...DEFAULT_TOOLTIPS },
    faroOpen: false,
    faroInitialized: false,
    faroQuickTab: "general",
    activeTooltipTrigger: null,
    tooltipPinned: false,
    deferredInstallPrompt: null,
  };

  const els = {
    metaThemeColor: document.getElementById("meta-theme-color"),
    btnThemeToggle: document.getElementById("btn-theme-toggle"),
    iconSun: document.getElementById("icon-sun"),
    iconMoon: document.getElementById("icon-moon"),

    tabBtnSemaforo: document.getElementById("tab-btn-semaforo"),
    tabBtnTendencias: document.getElementById("tab-btn-tendencias"),
    tabBtnNoticias: document.getElementById("tab-btn-noticias"),
    tabBtnComparar: document.getElementById("tab-btn-comparar"),
    panelSemaforo: document.getElementById("panel-semaforo"),
    panelTendencias: document.getElementById("panel-tendencias"),
    panelNoticias: document.getElementById("panel-noticias"),
    panelComparar: document.getElementById("panel-comparar"),

    btnNotifications: document.getElementById("btn-notifications"),
    notifBadge: document.getElementById("notif-badge"),
    btnInstallPwa: document.getElementById("btn-install-pwa"),
    btnOpenGuide: document.getElementById("btn-open-guide"),
    guideBtnLabel: document.getElementById("guide-btn-label"),

    // Pulso de Mercado: Miedo y Codicia + Global
    btnAskFaroFg: document.getElementById("btn-ask-faro-fg"),
    fgGaugeSvg: document.getElementById("fg-gauge-svg"),
    fgScore: document.getElementById("fg-score"),
    fgLabel: document.getElementById("fg-label"),
    fgYesterday: document.getElementById("fg-yesterday"),
    fgWeek: document.getElementById("fg-week"),
    fgHistoryBars: document.getElementById("fg-history-bars"),
    fgInterpretation: document.getElementById("fg-interpretation"),
    fgSource: document.getElementById("fg-source"),
    globalSourceTag: document.getElementById("global-source-tag"),
    globalMcap: document.getElementById("global-mcap"),
    globalMcapCh: document.getElementById("global-mcap-ch"),
    globalVol: document.getElementById("global-vol"),
    globalDomText: document.getElementById("global-dom-text"),
    globalDomBtc: document.getElementById("global-dom-btc"),
    globalDomEth: document.getElementById("global-dom-eth"),
    globalDomAlt: document.getElementById("global-dom-alt"),
    pulseRiskText: document.getElementById("pulse-risk-text"),
    pulseRiskGreen: document.getElementById("pulse-risk-green"),
    pulseRiskYellow: document.getElementById("pulse-risk-yellow"),
    pulseRiskRed: document.getElementById("pulse-risk-red"),

    searchForm: document.getElementById("search-form"),
    searchInput: document.getElementById("coin-search-input"),
    searchClearBtn: document.getElementById("search-clear-btn"),
    searchDropdown: document.getElementById("search-dropdown"),
    quickChipsWrap: document.getElementById("quick-coin-chips"),
    historySection: document.getElementById("history-section"),
    historyChips: document.getElementById("history-chips"),

    analysisError: document.getElementById("analysis-error"),
    analysisErrorTitle: document.getElementById("analysis-error-title"),
    analysisErrorMsg: document.getElementById("analysis-error-msg"),
    analysisRetryBtn: document.getElementById("analysis-retry-btn"),
    analysisLoading: document.getElementById("analysis-loading"),
    analysisResult: document.getElementById("analysis-result"),
    btnCloseAnalysis: document.getElementById("btn-close-analysis"),

    resCoinImg: document.getElementById("res-coin-img"),
    resCoinName: document.getElementById("res-coin-name"),
    resCoinSymbol: document.getElementById("res-coin-symbol"),
    resCoinMeta: document.getElementById("res-coin-meta"),
    resCoinPrice: document.getElementById("res-coin-price"),
    lensRed: document.getElementById("lens-ROJO"),
    lensYellow: document.getElementById("lens-AMARILLO"),
    lensGreen: document.getElementById("lens-VERDE"),
    resRiskPill: document.getElementById("res-risk-pill"),
    resRiskPoints: document.getElementById("res-risk-points"),
    resRiskLabel: document.getElementById("res-risk-label"),
    resRiskPct: document.getElementById("res-risk-pct"),
    resRiskProgressbar: document.getElementById("res-risk-progressbar"),
    resRiskFill: document.getElementById("res-risk-fill"),

    sparklineSection: document.getElementById("sparkline-section"),
    sparkline7dBadge: document.getElementById("sparkline-7d-badge"),
    sparklineLow: document.getElementById("sparkline-low"),
    sparklineHigh: document.getElementById("sparkline-high"),
    sparklineCanvasWrap: document.getElementById("sparkline-canvas-wrap"),
    sparklineSvg: document.getElementById("sparkline-svg"),
    sparklineHoverPill: document.getElementById("sparkline-hover-pill"),

    resMetricRank: document.getElementById("res-metric-rank"),
    resMetricMcap: document.getElementById("res-metric-mcap"),
    resMetric24h: document.getElementById("res-metric-24h"),
    resMetric30d: document.getElementById("res-metric-30d"),
    resMetricLiquidity: document.getElementById("res-metric-liquidity"),
    resMetricVolume: document.getElementById("res-metric-volume"),
    resMetricAthChange: document.getElementById("res-metric-ath-change"),
    resMetricAthPrice: document.getElementById("res-metric-ath-price"),
    resReasonsList: document.getElementById("res-reasons-list"),
    resMeaningBox: document.getElementById("res-meaning-box"),
    resWhatItMeans: document.getElementById("res-what-it-means"),
    btnAskFaroCoin: document.getElementById("btn-ask-faro-coin"),
    btnCompareCurrent: document.getElementById("btn-compare-current"),
    btnNewsCurrent: document.getElementById("btn-news-current"),

    // Mercado Top 50
    btnRefreshMarket: document.getElementById("btn-refresh-market"),
    mktCountALL: document.getElementById("mkt-count-ALL"),
    mktCountVERDE: document.getElementById("mkt-count-VERDE"),
    mktCountAMARILLO: document.getElementById("mkt-count-AMARILLO"),
    mktCountROJO: document.getElementById("mkt-count-ROJO"),
    marketFilterInput: document.getElementById("market-filter-input"),
    marketSortSelect: document.getElementById("market-sort-select"),
    marketError: document.getElementById("market-error"),
    marketErrorMsg: document.getElementById("market-error-msg"),
    marketRetryBtn: document.getElementById("market-retry-btn"),
    marketLoading: document.getElementById("market-loading"),
    marketTableCard: document.getElementById("market-table-card"),
    marketTableBody: document.getElementById("market-table-body"),

    // Radar
    btnRefreshTrending: document.getElementById("btn-refresh-trending"),
    trendingWarningText: document.getElementById("trending-warning-text"),
    radarSortSelect: document.getElementById("radar-sort-select"),
    countALL: document.getElementById("count-ALL"),
    countVERDE: document.getElementById("count-VERDE"),
    countAMARILLO: document.getElementById("count-AMARILLO"),
    countROJO: document.getElementById("count-ROJO"),
    trendingError: document.getElementById("trending-error"),
    trendingErrorMsg: document.getElementById("trending-error-msg"),
    trendingRetryBtn: document.getElementById("trending-retry-btn"),
    trendingLoading: document.getElementById("trending-loading"),
    trendingGrid: document.getElementById("trending-grid"),

    // Noticias
    newsSourcesBadge: document.getElementById("news-sources-badge"),
    btnRefreshNews: document.getElementById("btn-refresh-news"),
    btnNewsOpenAlerts: document.getElementById("btn-news-open-alerts"),
    eventsHighlightWrap: document.getElementById("events-highlight-wrap"),
    eventsHighlightGrid: document.getElementById("events-highlight-grid"),
    newsCountTodas: document.getElementById("news-count-todas"),
    newsCountIndependientes: document.getElementById("news-count-independientes"),
    newsCountCripto: document.getElementById("news-count-cripto"),
    newsCountPolitica: document.getElementById("news-count-politica"),
    newsCountEvento: document.getElementById("news-count-evento"),
    newsCountAlto: document.getElementById("news-count-alto"),
    newsSearchInput: document.getElementById("news-search-input"),
    newsSearchClear: document.getElementById("news-search-clear"),
    newsError: document.getElementById("news-error"),
    newsErrorMsg: document.getElementById("news-error-msg"),
    newsRetryBtn: document.getElementById("news-retry-btn"),
    newsLoading: document.getElementById("news-loading"),
    newsHeroSlot: document.getElementById("news-hero-slot"),
    newsGrid: document.getElementById("news-grid"),

    // Lector completo de artículo + Análisis Técnico
    articleModalBackdrop: document.getElementById("article-modal-backdrop"),
    articleModalClose: document.getElementById("article-modal-close"),
    articleModalScroll: document.getElementById("article-modal-scroll"),
    articleModalBadges: document.getElementById("article-modal-badges"),
    articleModalSource: document.getElementById("article-modal-source"),
    articleModalLoading: document.getElementById("article-modal-loading"),
    articleModalBodyWrap: document.getElementById("article-modal-body-wrap"),
    articleModalTitle: document.getElementById("article-modal-title"),
    articleModalCoins: document.getElementById("article-modal-coins"),
    articleModalImage: document.getElementById("article-modal-image"),
    articleModalParagraphs: document.getElementById("article-modal-paragraphs"),
    articleModalSourceNote: document.getElementById("article-modal-source-note"),
    articleImpactCoin: document.getElementById("article-impact-coin"),
    articleImpactMarket: document.getElementById("article-impact-market"),
    articleTaSection: document.getElementById("article-ta-section"),
    taKicker: document.getElementById("ta-kicker"),
    taTitle: document.getElementById("ta-title"),
    taPrice: document.getElementById("ta-price"),
    taRiskPill: document.getElementById("ta-risk-pill"),
    taTrendShort: document.getElementById("ta-trend-short"),
    taSupport: document.getElementById("ta-support"),
    taResistance: document.getElementById("ta-resistance"),
    taSma: document.getElementById("ta-sma"),
    taRange: document.getElementById("ta-range"),
    taLiqAth: document.getElementById("ta-liq-ath"),
    taChartWrap: document.getElementById("ta-chart-wrap"),
    taChartSvg: document.getElementById("ta-chart-svg"),
    taSections: document.getElementById("ta-sections"),
    articleBtnOpenSemaforo: document.getElementById("article-btn-open-semaforo"),
    articleBtnAskFaro: document.getElementById("article-btn-ask-faro"),
    articleOriginalLink: document.getElementById("article-original-link"),

    // Comparador
    compareForm: document.getElementById("compare-form"),
    compareInputA: document.getElementById("compare-input-a"),
    compareInputB: document.getElementById("compare-input-b"),
    topCoinsDatalist: document.getElementById("top-coins-datalist"),
    compareSwapBtn: document.getElementById("compare-swap-btn"),
    compareSubmitBtn: document.getElementById("compare-submit-btn"),
    compareError: document.getElementById("compare-error"),
    compareErrorMsg: document.getElementById("compare-error-msg"),
    compareLoading: document.getElementById("compare-loading"),
    compareResults: document.getElementById("compare-results"),
    compareCardsGrid: document.getElementById("compare-cards-grid"),
    compareHeadline: document.getElementById("compare-headline"),
    compareHighlights: document.getElementById("compare-highlights"),
    compareTakeaway: document.getElementById("compare-takeaway"),

    // Tooltips
    tooltipPopover: document.getElementById("tooltip-popover"),
    tooltipTitle: document.getElementById("tooltip-title"),
    tooltipBody: document.getElementById("tooltip-body"),
    tooltipCloseBtn: document.getElementById("tooltip-close-btn"),

    // Modal Perfil
    guideModalBackdrop: document.getElementById("guide-modal-backdrop"),
    guideModalClose: document.getElementById("guide-modal-close"),
    guideQuizView: document.getElementById("guide-quiz-view"),
    guideResultView: document.getElementById("guide-result-view"),
    guideQuizError: document.getElementById("guide-quiz-error"),
    guideSkipBtn: document.getElementById("guide-skip-btn"),
    guideSubmitBtn: document.getElementById("guide-submit-btn"),
    guideRetakeBtn: document.getElementById("guide-retake-btn"),
    guideDoneBtn: document.getElementById("guide-done-btn"),
    modalProfileCaution: document.getElementById("modal-profile-caution"),
    modalProfileName: document.getElementById("modal-profile-name"),
    modalProfileDesc: document.getElementById("modal-profile-desc"),
    modalProfileRules: document.getElementById("modal-profile-rules"),
    modalProfileCoins: document.getElementById("modal-profile-coins"),

    // Faro
    faroFab: document.getElementById("faro-fab"),
    faroBackdrop: document.getElementById("faro-backdrop"),
    faroDrawer: document.getElementById("faro-drawer"),
    faroCloseBtn: document.getElementById("faro-close-btn"),
    faroContextPill: document.getElementById("faro-context-pill"),
    faroMessages: document.getElementById("faro-messages"),
    faroQTabCoin: document.getElementById("faro-qtab-coin"),
    faroQTabGeneral: document.getElementById("faro-qtab-general"),
    faroCoinQButtons: document.getElementById("faro-coin-q-buttons"),
    faroGeneralQButtons: document.getElementById("faro-general-q-buttons"),
    faroInputForm: document.getElementById("faro-input-form"),
    faroTextInput: document.getElementById("faro-text-input"),

    // Notificaciones
    notifBackdrop: document.getElementById("notif-backdrop"),
    notifDrawer: document.getElementById("notif-drawer"),
    notifCloseBtn: document.getElementById("notif-close-btn"),
    btnNotifMarkRead: document.getElementById("btn-notif-mark-read"),
    notifPermStatus: document.getElementById("notif-perm-status"),
    btnNotifEnable: document.getElementById("btn-notif-enable"),
    btnNotifTest: document.getElementById("btn-notif-test"),
    prefNotifPolitica: document.getElementById("pref-notif-politica"),
    prefNotifEventos: document.getElementById("pref-notif-eventos"),
    prefNotifHighOnly: document.getElementById("pref-notif-high-only"),
    notifList: document.getElementById("notif-list"),

    // Toast
    liveToast: document.getElementById("live-toast"),
    liveToastContent: document.getElementById("live-toast-content"),
    liveToastKicker: document.getElementById("live-toast-kicker"),
    liveToastTitle: document.getElementById("live-toast-title"),
    liveToastBody: document.getElementById("live-toast-body"),
    liveToastClose: document.getElementById("live-toast-close"),
  };

  // ==================== TEMA CLARO / OSCURO ====================
  function applyTheme(theme, persist = true) {
    const normalized = theme === "light" ? "light" : "dark";
    state.theme = normalized;
    document.documentElement.setAttribute("data-theme", normalized);

    if (els.metaThemeColor) {
      els.metaThemeColor.setAttribute("content", normalized === "light" ? "#f4f6f9" : "#0b0f17");
    }

    // Mostrar icono del tema al que se puede cambiar (sol en oscuro -> cambiar a claro; luna en claro -> cambiar a oscuro)
    if (els.iconSun && els.iconMoon) {
      els.iconSun.classList.toggle("hidden", normalized === "light");
      els.iconMoon.classList.toggle("hidden", normalized === "dark");
    }

    if (els.btnThemeToggle) {
      const label = normalized === "light" ? "Cambiar a modo oscuro" : "Cambiar a modo claro";
      els.btnThemeToggle.setAttribute("title", label);
      els.btnThemeToggle.setAttribute("aria-label", label);
    }

    if (persist) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, normalized);
      } catch (_err) {
        // Ignorar
      }
    }
  }

  function initTheme() {
    let saved = document.documentElement.getAttribute("data-theme") || "dark";
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "light" || stored === "dark") {
        saved = stored;
      }
    } catch (_err) {
      // Ignorar
    }
    applyTheme(saved, false);
  }

  // ==================== FORMATTERS ====================
  const usdFormatter2 = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  function formatUSD(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      return "N/D";
    }
    const num = Number(value);
    if (num >= 1) return `$${usdFormatter2.format(num)}`;
    if (num >= 0.01) return `$${num.toFixed(4)}`;
    if (num >= 0.0001) return `$${num.toFixed(6)}`;
    if (num > 0) return `$${num.toFixed(8)}`;
    return "$0.00";
  }

  function formatCompactUSD(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      return "N/D";
    }
    const num = Number(value);
    if (num >= 1e12) return `$${(num / 1e12).toFixed(2)} T`;
    if (num >= 1e9) return `$${(num / 1e9).toFixed(2)} B`;
    if (num >= 1e6) return `$${(num / 1e6).toFixed(1)} M`;
    if (num >= 1e3) return `$${(num / 1e3).toFixed(1)} K`;
    return `$${num.toFixed(0)}`;
  }

  function formatPercent(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      return "N/D";
    }
    const num = Number(value);
    const sign = num > 0 ? "+" : "";
    return `${sign}${num.toFixed(2)}%`;
  }

  function formatPercentShort(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      return "—";
    }
    const num = Number(value);
    const sign = num > 0 ? "+" : "";
    return `${sign}${num.toFixed(1)}%`;
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = String(str ?? "");
    return div.innerHTML;
  }

  async function fetchJson(url, options = {}) {
    let response;
    try {
      response = await fetch(url, options);
    } catch (_err) {
      const error = new Error(
        "No fue posible conectar con el servidor de CriptoFaro. Verifica tu conexión e inténtalo nuevamente."
      );
      error.status = 0;
      throw error;
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch (_err) {
      payload = null;
    }

    if (!response.ok) {
      const detail =
        (payload && payload.detail) ||
        (response.status === 429
          ? "Se alcanzó temporalmente el límite de consultas del proveedor de mercado. Intenta de nuevo en unos segundos."
          : response.status === 404
            ? "No se encontró el activo o recurso solicitado."
            : "Ocurrió un error temporal al consultar los datos de mercado.");
      const err = new Error(detail);
      err.status = response.status;
      throw err;
    }
    return payload;
  }

  const KNOWN_COIN_ALIASES = {
    btc: "bitcoin",
    bitcoin: "bitcoin",
    eth: "ethereum",
    ethereum: "ethereum",
    sol: "solana",
    solana: "solana",
    doge: "dogecoin",
    dogecoin: "dogecoin",
    pepe: "pepe",
    ada: "cardano",
    cardano: "cardano",
    xrp: "ripple",
    ripple: "ripple",
    link: "chainlink",
    chainlink: "chainlink",
    usdt: "tether",
    tether: "tether",
    usdc: "usd-coin",
    bnb: "binancecoin",
    avax: "avalanche-2",
    trx: "tron",
    tron: "tron",
    sui: "sui",
    ton: "the-open-network",
    dot: "polkadot",
    ltc: "litecoin",
    shib: "shiba-inu",
    hbar: "hedera-hashgraph",
    uni: "uniswap",
    xlm: "stellar",
    aave: "aave",
    near: "near",
    apt: "aptos",
    arb: "arbitrum",
    op: "optimism",
  };

  async function resolveCoinInput(rawText) {
    const clean = (rawText || "").trim();
    if (!clean) return null;
    const lower = clean.toLowerCase();

    if (KNOWN_COIN_ALIASES[lower]) {
      return { id: KNOWN_COIN_ALIASES[lower], name: clean, symbol: lower.toUpperCase() };
    }

    // Buscar primero en el Top 50 ya cargado en memoria
    const localHit = state.marketCoins.find(
      (c) =>
        c.id.toLowerCase() === lower ||
        c.symbol.toLowerCase() === lower ||
        c.name.toLowerCase() === lower
    );
    if (localHit) {
      return { id: localHit.id, name: localHit.name, symbol: localHit.symbol };
    }

    const data = await fetchJson(`/api/buscar?q=${encodeURIComponent(clean)}`);
    const results = data.results || [];
    if (!results.length) return null;
    return (
      results.find((c) => c.id.toLowerCase() === lower || c.symbol.toLowerCase() === lower) ||
      results[0]
    );
  }

  // ==================== NAVEGACIÓN ENTRE PESTAÑAS ====================
  function switchTab(tabName) {
    state.activeTab = tabName;
    const tabs = [
      { key: "semaforo", btn: els.tabBtnSemaforo, panel: els.panelSemaforo },
      { key: "noticias", btn: els.tabBtnNoticias, panel: els.panelNoticias },
      { key: "tendencias", btn: els.tabBtnTendencias, panel: els.panelTendencias },
      { key: "comparar", btn: els.tabBtnComparar, panel: els.panelComparar },
    ];
    tabs.forEach(({ key, btn, panel }) => {
      const active = key === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
      panel.classList.toggle("is-active", active);
    });

    hideTooltip();

    if (tabName === "tendencias" && !state.trendingLoaded) {
      loadTrending();
    }
    if (tabName === "noticias" && !state.newsLoaded) {
      loadNews(false);
    }
    if (tabName === "comparar" && !state.compareLoadedOnce) {
      state.compareLoadedOnce = true;
      runCompare("bitcoin", "ethereum");
    }
  }

  // ==================== ÍNDICE DE MIEDO Y CODICIA + PULSO GLOBAL ====================
  function fearGreedColorFor(value) {
    const v = Number(value ?? 50);
    if (v <= 24) return "#f43f5e";
    if (v <= 44) return "#f97316";
    if (v <= 55) return "#eab308";
    if (v <= 74) return "#22c55e";
    return "#10b981";
  }

  function polarToCartesian(cx, cy, r, angleDeg) {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy - r * Math.sin(rad),
    };
  }

  function describeArc(cx, cy, r, startVal, endVal) {
    const startAngle = 180 - (startVal / 100) * 180;
    const endAngle = 180 - (endVal / 100) * 180;
    const start = polarToCartesian(cx, cy, r, startAngle);
    const end = polarToCartesian(cx, cy, r, endAngle);
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 0 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  }

  function renderFearAndGreedGauge(value) {
    if (!els.fgGaugeSvg) return;
    const clamped = Math.max(0, Math.min(100, Number(value ?? 50)));
    const cx = 120;
    const cy = 114;
    const r = 88;
    const segments = [
      { from: 0, to: 23.5, color: "#f43f5e" },
      { from: 25, to: 43.5, color: "#f97316" },
      { from: 45, to: 54.5, color: "#eab308" },
      { from: 56, to: 73.5, color: "#22c55e" },
      { from: 75, to: 100, color: "#10b981" },
    ];

    const angleDeg = 180 - (clamped / 100) * 180;
    const marker = polarToCartesian(cx, cy, r, angleDeg);
    const tickInner = polarToCartesian(cx, cy, r - 17, angleDeg);
    const tickOuter = polarToCartesian(cx, cy, r - 8, angleDeg);
    const activeColor = fearGreedColorFor(clamped);

    const segPaths = segments
      .map(
        (s) =>
          `<path d="${describeArc(cx, cy, r, s.from, s.to)}" fill="none" stroke="${s.color}" stroke-width="14" stroke-linecap="round" opacity="0.92" />`
      )
      .join("");

    els.fgGaugeSvg.innerHTML = `
      <path d="${describeArc(cx, cy, r, 0, 100)}" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="16" stroke-linecap="round" />
      ${segPaths}
      <line x1="${tickInner.x.toFixed(2)}" y1="${tickInner.y.toFixed(2)}" x2="${tickOuter.x.toFixed(2)}" y2="${tickOuter.y.toFixed(2)}" stroke="${activeColor}" stroke-width="2.6" stroke-linecap="round" opacity="0.9" />
      <circle cx="${marker.x.toFixed(2)}" cy="${marker.y.toFixed(2)}" r="13.5" fill="${activeColor}" opacity="0.22" />
      <circle cx="${marker.x.toFixed(2)}" cy="${marker.y.toFixed(2)}" r="8" fill="${activeColor}" stroke="var(--bg-card)" stroke-width="3" />
      <text x="16" y="132" fill="var(--text-muted)" font-size="10" font-family="var(--font-mono)">0</text>
      <text x="113" y="14" fill="var(--text-muted)" font-size="10" font-family="var(--font-mono)">50</text>
      <text x="208" y="132" fill="var(--text-muted)" font-size="10" font-family="var(--font-mono)">100</text>
    `;
  }

  function formatSignedDelta(delta) {
    if (delta === null || delta === undefined || Number.isNaN(Number(delta))) return "";
    const n = Number(delta);
    const sign = n > 0 ? "+" : "";
    return ` (${sign}${n})`;
  }

  async function loadMarketSentiment() {
    renderFearAndGreedGauge(50);
    try {
      const data = await fetchJson("/api/sentimiento");
      state.sentimentLoaded = true;
      const fg = data.fear_and_greed;
      const gm = data.global_market;

      if (fg) {
        renderFearAndGreedGauge(fg.value);
        els.fgScore.textContent = String(fg.value);
        els.fgLabel.textContent = fg.label || "Neutral";
        els.fgLabel.className = `fg-zone-pill fg-zone--${fg.zone || "NEUTRAL"}`;

        els.fgYesterday.textContent =
          fg.yesterday_value != null
            ? `${fg.yesterday_value}${formatSignedDelta(fg.delta_yesterday)}`
            : "N/D";
        els.fgWeek.textContent =
          fg.week_ago_value != null
            ? `${fg.week_ago_value}${formatSignedDelta(fg.delta_7d)}`
            : "N/D";

        els.fgInterpretation.textContent = fg.interpretacion || "";
        els.fgSource.textContent = `Fuente: ${fg.source || "Alternative.me"}`;

        if (els.fgHistoryBars && Array.isArray(fg.history) && fg.history.length) {
          els.fgHistoryBars.innerHTML = fg.history
            .slice(-7)
            .map((pt) => {
              const pct = Math.max(12, Math.min(100, Number(pt.value || 0)));
              const col = fearGreedColorFor(pt.value);
              return `
                <div class="fg-hbar-col" title="${escapeHtml(pt.date_label)}: ${escapeHtml(pt.value)} (${escapeHtml(pt.label)})">
                  <span class="fg-hbar-val">${escapeHtml(pt.value)}</span>
                  <div class="fg-hbar-track">
                    <div class="fg-hbar-fill" style="height:${pct}%;background:${col};"></div>
                  </div>
                  <span class="fg-hbar-day">${escapeHtml((pt.date_label || "").slice(0, 6))}</span>
                </div>
              `;
            })
            .join("");
        }
      }

      if (gm) {
        els.globalMcap.textContent = formatCompactUSD(gm.market_cap_usd);
        els.globalVol.textContent = formatCompactUSD(gm.volume_24h_usd);
        els.globalSourceTag.textContent = gm.source || "En vivo";

        const ch = gm.market_cap_change_24h;
        els.globalMcapCh.textContent = formatPercentShort(ch);
        els.globalMcapCh.classList.remove("is-positive", "is-negative");
        if (ch > 0) els.globalMcapCh.classList.add("is-positive");
        if (ch < 0) els.globalMcapCh.classList.add("is-negative");

        const btcDom = gm.btc_dominance != null ? Number(gm.btc_dominance) : null;
        const ethDom = gm.eth_dominance != null ? Number(gm.eth_dominance) : null;
        if (btcDom !== null) {
          const ethVal = ethDom !== null ? ethDom : Math.max(0, Math.min(20, 100 - btcDom - 25));
          const altVal = Math.max(0, 100 - btcDom - ethVal);
          els.globalDomBtc.style.width = `${btcDom.toFixed(1)}%`;
          els.globalDomEth.style.width = `${ethVal.toFixed(1)}%`;
          els.globalDomAlt.style.width = `${altVal.toFixed(1)}%`;
          els.globalDomText.textContent =
            ethDom !== null
              ? `BTC ${btcDom.toFixed(1)}% · ETH ${ethDom.toFixed(1)}%`
              : `BTC ${btcDom.toFixed(1)}% · Resto ${(100 - btcDom).toFixed(1)}%`;
        }
      }
    } catch (_err) {
      els.fgInterpretation.textContent =
        "No fue posible cargar el índice en este instante. Usa Actualizar para reintentar.";
    }
  }

  // ==================== MERCADO TOP 50 ====================
  async function loadMarketTop50(force = false) {
    if (state.marketLoaded && !force) return;

    els.marketError.classList.add("hidden");
    els.marketLoading.classList.remove("hidden");
    if (force) els.marketTableBody.innerHTML = "";

    try {
      const data = await fetchJson("/api/mercado?limite=50");
      state.marketLoaded = true;
      state.marketCoins = Array.isArray(data.coins) ? data.coins : [];
      els.marketLoading.classList.add("hidden");

      // Enriquecer alias locales y datalist del comparador
      if (els.topCoinsDatalist) {
        els.topCoinsDatalist.innerHTML = "";
        state.marketCoins.forEach((c) => {
          const sym = (c.symbol || "").toLowerCase();
          if (sym && !KNOWN_COIN_ALIASES[sym]) KNOWN_COIN_ALIASES[sym] = c.id;
          const opt = document.createElement("option");
          opt.value = c.id;
          opt.label = `${c.name} (${c.symbol})`;
          els.topCoinsDatalist.appendChild(opt);
        });
      }

      updateMarketCounts();
      renderMarketTable();
    } catch (err) {
      els.marketLoading.classList.add("hidden");
      els.marketErrorMsg.textContent = err.message;
      els.marketError.classList.remove("hidden");
    }
  }

  function updateMarketCounts() {
    const coins = state.marketCoins || [];
    const total = coins.length;
    const green = coins.filter((c) => c.risk_color === "VERDE").length;
    const yellow = coins.filter((c) => c.risk_color === "AMARILLO").length;
    const red = coins.filter((c) => c.risk_color === "ROJO").length;

    els.mktCountALL.textContent = String(total);
    els.mktCountVERDE.textContent = String(green);
    els.mktCountAMARILLO.textContent = String(yellow);
    els.mktCountROJO.textContent = String(red);

    // Sincronizar barra de distribución de riesgo en el Pulso Global
    if (total > 0 && els.pulseRiskText) {
      els.pulseRiskText.textContent = `${green}V · ${yellow}A · ${red}R`;
      els.pulseRiskGreen.style.width = `${((green / total) * 100).toFixed(1)}%`;
      els.pulseRiskYellow.style.width = `${((yellow / total) * 100).toFixed(1)}%`;
      els.pulseRiskRed.style.width = `${((red / total) * 100).toFixed(1)}%`;
    }
  }

  function renderMarketTable() {
    let list = [...state.marketCoins];

    if (state.marketRiskFilter !== "ALL") {
      list = list.filter((c) => c.risk_color === state.marketRiskFilter);
    }

    const q = (state.marketSearchQuery || "").trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          (c.name || "").toLowerCase().includes(q) ||
          (c.symbol || "").toLowerCase().includes(q) ||
          (c.id || "").toLowerCase().includes(q)
      );
    }

    if (state.marketSort === "rank_asc") {
      list.sort((a, b) => (a.market_cap_rank || 9999) - (b.market_cap_rank || 9999));
    } else if (state.marketSort === "change_24h_desc") {
      list.sort((a, b) => Number(b.price_change_percentage_24h ?? -999) - Number(a.price_change_percentage_24h ?? -999));
    } else if (state.marketSort === "change_24h_asc") {
      list.sort((a, b) => Number(a.price_change_percentage_24h ?? 999) - Number(b.price_change_percentage_24h ?? 999));
    } else if (state.marketSort === "risk_asc") {
      list.sort((a, b) => (a.risk_percentage ?? 50) - (b.risk_percentage ?? 50));
    } else if (state.marketSort === "risk_desc") {
      list.sort((a, b) => (b.risk_percentage ?? 50) - (a.risk_percentage ?? 50));
    }

    els.marketTableBody.innerHTML = "";

    if (!list.length) {
      els.marketTableBody.innerHTML = `
        <div class="market-empty-row">
          No hay activos en el Top 50 que coincidan con el filtro actual.
        </div>
      `;
      return;
    }

    const activeCoinId = state.currentCoinAnalysis?.coin?.id || null;
    const frag = document.createDocumentFragment();
    list.forEach((coin) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = `market-table-row${activeCoinId === coin.id ? " is-selected-row" : ""}`;
      row.setAttribute("data-row-coin-id", coin.id);

      const ch24 = coin.price_change_percentage_24h;
      const ch7 = coin.price_change_percentage_7d;
      const ch24Class = ch24 > 0 ? "is-positive" : ch24 < 0 ? "is-negative" : "";
      const ch7Class = ch7 > 0 ? "is-positive" : ch7 < 0 ? "is-negative" : "";
      const rankClass = coin.market_cap_rank && coin.market_cap_rank <= 3 ? "mkt-rank mkt-rank--top" : "mkt-rank";

      row.innerHTML = `
        <span class="${rankClass}">${coin.market_cap_rank ? escapeHtml(coin.market_cap_rank) : "—"}</span>
        <span class="mkt-asset">
          ${coin.image ? `<img class="mkt-avatar" src="${escapeHtml(coin.image)}" alt="" loading="lazy" />` : `<span class="mkt-avatar" aria-hidden="true"></span>`}
          <span class="mkt-asset-text">
            <span class="mkt-name">${escapeHtml(coin.name)}</span>
            <span class="mkt-sym">${escapeHtml(coin.symbol)}</span>
          </span>
        </span>
        <span class="mono-num align-right">${escapeHtml(formatUSD(coin.price_usd))}</span>
        <span class="mono-num align-right ${ch24Class}">${escapeHtml(formatPercentShort(ch24))}</span>
        <span class="mono-num align-right hide-mobile ${ch7Class}">${escapeHtml(formatPercentShort(ch7))}</span>
        <span class="mono-num align-right hide-tablet" style="color:var(--text-muted);">${escapeHtml(formatCompactUSD(coin.market_cap_usd))}</span>
        <span class="align-center">
          <span class="risk-pill risk-pill--${escapeHtml(coin.risk_color)}">${escapeHtml(coin.risk_color)}</span>
        </span>
        <span class="mkt-spark hide-tablet">${buildMiniSparklineSvg(coin.sparkline_7d, 96, 30)}</span>
      `;

      row.addEventListener("click", () => {
        els.searchInput.value = `${coin.name} (${coin.symbol})`;
        els.searchClearBtn.classList.remove("hidden");
        window.scrollTo({ top: 0, behavior: "smooth" });
        analyzeCoin(coin.id);
      });

      frag.appendChild(row);
    });

    els.marketTableBody.appendChild(frag);
  }

  // ==================== HISTORIAL RECIENTE (SQLITE) ====================
  async function loadHistory() {
    try {
      const data = await fetchJson("/api/historial");
      const items = Array.isArray(data.items) ? data.items : [];
      if (!items.length) {
        els.historySection.classList.add("hidden");
        return;
      }

      els.historyChips.innerHTML = "";
      items.forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chip";
        btn.innerHTML = `
          <span class="dot dot--${escapeHtml(item.risk_color)}" aria-hidden="true"></span>
          ${escapeHtml(item.name)}
          <span>${escapeHtml(item.symbol)}</span>
        `;
        btn.addEventListener("click", () => {
          analyzeCoin(item.coin_id);
        });
        els.historyChips.appendChild(btn);
      });
      els.historySection.classList.remove("hidden");
    } catch (_err) {
      // Silencioso
    }
  }

  // ==================== BUSCADOR INTELIGENTE ====================
  function closeSearchDropdown() {
    els.searchDropdown.classList.add("hidden");
    state.searchHighlightIdx = -1;
  }

  function updateDropdownHighlight() {
    const items = els.searchDropdown.querySelectorAll(".search-item");
    items.forEach((el, idx) => {
      el.classList.toggle("is-highlighted", idx === state.searchHighlightIdx);
    });
  }

  function renderSearchDropdown(results, query) {
    els.searchDropdown.innerHTML = "";
    state.searchHighlightIdx = -1;
    if (!results.length) {
      els.searchDropdown.innerHTML = `
        <div class="search-dropdown-empty">
          Sin coincidencias para "${escapeHtml(query)}". Intenta con el nombre o ticker (BTC, ETH, SOL, XRP).
        </div>
      `;
      els.searchDropdown.classList.remove("hidden");
      return;
    }

    results.forEach((coin) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-item";
      btn.setAttribute("role", "option");
      const rankLabel = coin.market_cap_rank ? `#${coin.market_cap_rank}` : "Sin ranking";
      btn.innerHTML = `
        <span class="search-item-main">
          ${coin.image ? `<img src="${escapeHtml(coin.image)}" alt="" />` : ""}
          <span class="search-item-name">${escapeHtml(coin.name)}</span>
          <span class="search-item-symbol">${escapeHtml(coin.symbol)}</span>
        </span>
        <span class="search-item-rank">${escapeHtml(rankLabel)}</span>
      `;
      btn.addEventListener("click", () => {
        els.searchInput.value = `${coin.name} (${coin.symbol})`;
        els.searchClearBtn.classList.remove("hidden");
        closeSearchDropdown();
        analyzeCoin(coin.id);
      });
      els.searchDropdown.appendChild(btn);
    });
    els.searchDropdown.classList.remove("hidden");
  }

  async function runAutocomplete(query) {
    const clean = query.trim();
    if (clean.length < 2) {
      closeSearchDropdown();
      return;
    }
    try {
      const data = await fetchJson(`/api/buscar?q=${encodeURIComponent(clean)}`);
      state.searchResults = data.results || [];
      renderSearchDropdown(state.searchResults, clean);
    } catch (_err) {
      closeSearchDropdown();
    }
  }

  async function handleSearchSubmit(event) {
    event.preventDefault();
    const raw = els.searchInput.value.trim();
    if (!raw) return;

    if (
      !els.searchDropdown.classList.contains("hidden") &&
      state.searchHighlightIdx >= 0 &&
      state.searchResults[state.searchHighlightIdx]
    ) {
      const picked = state.searchResults[state.searchHighlightIdx];
      els.searchInput.value = `${picked.name} (${picked.symbol})`;
      els.searchClearBtn.classList.remove("hidden");
      closeSearchDropdown();
      await analyzeCoin(picked.id);
      return;
    }

    closeSearchDropdown();
    showAnalysisLoading();

    try {
      const exact = await resolveCoinInput(raw);
      if (!exact) {
        showAnalysisError(
          "Activo no encontrado",
          `No se encontraron resultados para "${raw}". Verifica el nombre o símbolo (ej. BTC, ETH, SOL, XRP, LINK).`
        );
        return;
      }

      els.searchInput.value = `${exact.name} (${exact.symbol})`;
      els.searchClearBtn.classList.remove("hidden");
      await analyzeCoin(exact.id);
    } catch (err) {
      showAnalysisError("Error al buscar activo", err.message);
    }
  }

  // ==================== GRÁFICOS SVG (7D SPARKLINE + ANÁLISIS TÉCNICO) ====================
  function buildMiniSparklineSvg(prices, w = 220, h = 44) {
    if (!Array.isArray(prices) || prices.length < 2) return "";
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const span = max - min || 1;
    const isUp = prices[prices.length - 1] >= prices[0];
    const stroke = isUp ? "#10b981" : "#f43f5e";
    const fill = isUp ? "rgba(16,185,129,0.12)" : "rgba(244,63,94,0.12)";

    const pts = prices.map((val, idx) => {
      const x = (idx / (prices.length - 1)) * w;
      const y = h - 4 - ((val - min) / span) * (h - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const areaPts = `${pts.join(" ")} ${w},${h} 0,${h}`;

    return `
      <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
        <polygon fill="${fill}" points="${areaPts}" />
        <polyline fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(" ")}" />
      </svg>
    `;
  }

  function renderSparkline7d(metrics) {
    const prices = Array.isArray(metrics.sparkline_7d) ? metrics.sparkline_7d : [];
    if (prices.length < 2) {
      els.sparklineSection.classList.add("hidden");
      return;
    }

    const w = 640;
    const h = 148;
    const padTop = 14;
    const padBottom = 14;
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const span = max - min || 1;

    const first = prices[0];
    const last = prices[prices.length - 1];
    const pct7d =
      metrics.price_change_percentage_7d !== null && metrics.price_change_percentage_7d !== undefined
        ? Number(metrics.price_change_percentage_7d)
        : first > 0
          ? ((last - first) / first) * 100
          : 0;

    const isPositive = pct7d >= 0;
    const strokeColor = isPositive ? "#10b981" : "#f43f5e";

    els.sparkline7dBadge.textContent = formatPercent(pct7d);
    els.sparkline7dBadge.className = `sparkline-badge mono-num ${isPositive ? "is-positive" : "is-negative"}`;
    els.sparklineLow.textContent = `Soporte 7d: ${formatUSD(metrics.low_7d_usd ?? min)}`;
    els.sparklineHigh.textContent = `Resistencia 7d: ${formatUSD(metrics.high_7d_usd ?? max)}`;

    const coords = prices.map((val, idx) => {
      const x = (idx / (prices.length - 1)) * w;
      const y = padTop + (1 - (val - min) / span) * (h - padTop - padBottom);
      return { x, y, val };
    });

    const linePath = coords
      .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ");
    const areaPath = `${linePath} L${w},${h} L0,${h} Z`;
    const lastPt = coords[coords.length - 1];

    els.sparklineSvg.innerHTML = `
      <defs>
        <linearGradient id="sparkAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.24" />
          <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" y1="${(h / 2).toFixed(1)}" x2="${w}" y2="${(h / 2).toFixed(1)}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="4 4" />
      <path d="${areaPath}" fill="url(#sparkAreaGrad)" />
      <path d="${linePath}" fill="none" stroke="${strokeColor}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
      <line id="spark-guide-line" x1="${lastPt.x.toFixed(1)}" y1="6" x2="${lastPt.x.toFixed(1)}" y2="${h - 4}" stroke="rgba(148,163,184,0.5)" stroke-dasharray="3 3" opacity="0" />
      <circle id="spark-dot" cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="4.5" fill="${strokeColor}" stroke="var(--dot-stroke)" stroke-width="2" />
    `;

    const guideLine = els.sparklineSvg.querySelector("#spark-guide-line");
    const dot = els.sparklineSvg.querySelector("#spark-dot");

    const showAtClientX = (clientX) => {
      const rect = els.sparklineCanvasWrap.getBoundingClientRect();
      if (!rect.width) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const idx = Math.round(ratio * (coords.length - 1));
      const pt = coords[idx];
      if (!pt) return;

      dot.setAttribute("cx", pt.x.toFixed(1));
      dot.setAttribute("cy", pt.y.toFixed(1));
      guideLine.setAttribute("x1", pt.x.toFixed(1));
      guideLine.setAttribute("x2", pt.x.toFixed(1));
      guideLine.setAttribute("opacity", "1");

      const daysAgo = Math.round((1 - idx / (coords.length - 1)) * 7);
      const dayLabel = daysAgo === 0 ? "Actual" : daysAgo === 1 ? "Hace 1 día" : `Hace ${daysAgo} días`;
      els.sparklineHoverPill.textContent = `${dayLabel}: ${formatUSD(pt.val)}`;
      els.sparklineHoverPill.classList.remove("hidden");
    };

    const resetHover = () => {
      dot.setAttribute("cx", lastPt.x.toFixed(1));
      dot.setAttribute("cy", lastPt.y.toFixed(1));
      guideLine.setAttribute("opacity", "0");
      els.sparklineHoverPill.classList.add("hidden");
    };

    els.sparklineCanvasWrap.onmousemove = (e) => showAtClientX(e.clientX);
    els.sparklineCanvasWrap.onmouseleave = resetHover;
    els.sparklineCanvasWrap.ontouchstart = (e) => {
      if (e.touches && e.touches[0]) showAtClientX(e.touches[0].clientX);
    };
    els.sparklineCanvasWrap.ontouchmove = (e) => {
      if (e.touches && e.touches[0]) showAtClientX(e.touches[0].clientX);
    };
    els.sparklineCanvasWrap.ontouchend = resetHover;

    els.sparklineHoverPill.classList.add("hidden");
    els.sparklineSection.classList.remove("hidden");
  }

  function renderTechnicalChart(ta) {
    const prices = Array.isArray(ta.sparkline_7d) ? ta.sparkline_7d : [];
    if (prices.length < 2) {
      els.taChartWrap.classList.add("hidden");
      return;
    }

    const w = 640;
    const h = 156;
    const padTop = 18;
    const padBottom = 18;

    const minVal = Math.min(...prices, ta.soporte_7d ?? Infinity);
    const maxVal = Math.max(...prices, ta.resistencia_7d ?? -Infinity);
    const span = maxVal - minVal || 1;
    const yOf = (val) => padTop + (1 - (val - minVal) / span) * (h - padTop - padBottom);

    const coords = prices.map((val, idx) => ({
      x: (idx / (prices.length - 1)) * w,
      y: yOf(val),
    }));

    const isUp = prices[prices.length - 1] >= prices[0];
    const stroke = isUp ? "#10b981" : "#f43f5e";
    const linePath = coords
      .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ");
    const areaPath = `${linePath} L${w},${h} L0,${h} Z`;
    const lastPt = coords[coords.length - 1];

    const yRes = ta.resistencia_7d != null ? yOf(ta.resistencia_7d) : padTop;
    const ySup = ta.soporte_7d != null ? yOf(ta.soporte_7d) : h - padBottom;
    const ySma = ta.media_7d != null ? yOf(ta.media_7d) : null;

    els.taChartSvg.innerHTML = `
      <defs>
        <linearGradient id="taAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${stroke}" stop-opacity="0.20" />
          <stop offset="100%" stop-color="${stroke}" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path d="${areaPath}" fill="url(#taAreaGrad)" />
      <line x1="0" y1="${yRes.toFixed(1)}" x2="${w}" y2="${yRes.toFixed(1)}" stroke="#f43f5e" stroke-width="1.3" stroke-dasharray="5 4" opacity="0.85" />
      <line x1="0" y1="${ySup.toFixed(1)}" x2="${w}" y2="${ySup.toFixed(1)}" stroke="#10b981" stroke-width="1.3" stroke-dasharray="5 4" opacity="0.85" />
      ${
        ySma !== null
          ? `<line x1="0" y1="${ySma.toFixed(1)}" x2="${w}" y2="${ySma.toFixed(1)}" stroke="#0ea5e9" stroke-width="1.4" stroke-dasharray="4 4" opacity="0.9" />`
          : ""
      }
      <path d="${linePath}" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="4.2" fill="${stroke}" stroke="var(--dot-stroke)" stroke-width="2" />
    `;

    els.taChartWrap.classList.remove("hidden");
  }

  // ==================== ANÁLISIS DEL SEMÁFORO ====================
  function showAnalysisLoading() {
    els.analysisError.classList.add("hidden");
    els.analysisResult.classList.add("hidden");
    els.analysisLoading.classList.remove("hidden");
  }

  function showAnalysisError(title, message) {
    els.analysisLoading.classList.add("hidden");
    els.analysisErrorTitle.textContent = title;
    els.analysisErrorMsg.textContent = message;
    els.analysisError.classList.remove("hidden");
  }

  async function analyzeCoin(coinId) {
    if (!coinId) return;
    state.lastRequestedCoinId = coinId;
    switchTab("semaforo");
    closeSearchDropdown();
    showAnalysisLoading();

    try {
      const payload = await fetchJson(`/api/analizar/${encodeURIComponent(coinId)}`);
      state.currentCoinAnalysis = payload;
      if (payload.tooltips) {
        state.tooltips = { ...DEFAULT_TOOLTIPS, ...payload.tooltips };
      }
      renderAnalysisResult(payload);
      updateFaroContextUI();
      loadHistory();
    } catch (err) {
      const title =
        err.status === 404
          ? "Activo no encontrado"
          : err.status === 429
            ? "Límite temporal de consultas"
            : "Error de conexión con el mercado";
      showAnalysisError(title, err.message);
    }
  }

  function renderAnalysisResult(data) {
    const { coin, metrics, risk } = data;
    const color = risk.color;

    els.analysisLoading.classList.add("hidden");
    els.analysisError.classList.add("hidden");

    els.analysisResult.classList.remove("theme-VERDE", "theme-AMARILLO", "theme-ROJO");
    els.analysisResult.classList.add(`theme-${color}`);

    els.resCoinImg.src = coin.image || "";
    els.resCoinImg.alt = `Logo de ${coin.name}`;
    els.resCoinImg.style.display = coin.image ? "block" : "none";
    els.resCoinName.textContent = coin.name;
    els.resCoinSymbol.textContent = coin.symbol;
    const srcLabel = data.source || "CoinGecko";
    els.resCoinMeta.textContent = data.cached
      ? `Fuente: ${srcLabel} · Caché reciente (< 5 min)`
      : `Fuente: ${srcLabel} · Cotización en vivo`;
    els.resCoinPrice.textContent = formatUSD(metrics.price_usd);

    [els.lensRed, els.lensYellow, els.lensGreen].forEach((lens) => lens.classList.remove("is-lit"));
    if (color === "ROJO") els.lensRed.classList.add("is-lit");
    if (color === "AMARILLO") els.lensYellow.classList.add("is-lit");
    if (color === "VERDE") els.lensGreen.classList.add("is-lit");

    els.resRiskPill.className = `risk-pill risk-pill--${color}`;
    els.resRiskPill.textContent = `Riesgo ${color}`;
    els.resRiskPoints.textContent = `${risk.score} de ${risk.max_score} puntos`;
    els.resRiskLabel.textContent = risk.label;

    els.resRiskPct.textContent = `${risk.risk_percentage}%`;
    els.resRiskProgressbar.setAttribute("aria-valuenow", String(risk.risk_percentage));
    els.resRiskFill.className = `risk-meter-fill risk-meter-fill--${color}`;
    els.resRiskFill.style.width = "0%";
    requestAnimationFrame(() => {
      els.resRiskFill.style.width = `${risk.risk_percentage}%`;
    });

    renderSparkline7d(metrics);

    els.resMetricRank.textContent = metrics.market_cap_rank ? `#${metrics.market_cap_rank}` : "Sin ranking";
    els.resMetricMcap.textContent = `Cap.: ${formatCompactUSD(metrics.market_cap_usd)}`;

    setSignedMetric(els.resMetric24h, metrics.price_change_percentage_24h);
    setSignedMetric(els.resMetric30d, metrics.price_change_percentage_30d);

    if (metrics.liquidity_ratio !== null && metrics.liquidity_ratio !== undefined) {
      els.resMetricLiquidity.textContent = `${(metrics.liquidity_ratio * 100).toFixed(2)}%`;
    } else {
      els.resMetricLiquidity.textContent = "N/D";
    }
    els.resMetricVolume.textContent = `Vol. 24h: ${formatCompactUSD(metrics.total_volume_usd)}`;

    setSignedMetric(els.resMetricAthChange, metrics.ath_change_percentage);
    els.resMetricAthPrice.textContent = `ATH registrado: ${formatUSD(metrics.ath_usd)}`;

    els.resReasonsList.innerHTML = "";
    const breakdownOrder = ["tamano_mercado", "volatilidad", "liquidez", "caida_ath"];
    breakdownOrder.forEach((key) => {
      const entry = risk.breakdown && risk.breakdown[key];
      if (!entry) return;
      const li = document.createElement("li");
      const pts = Number(entry.points || 0);
      const ptsLabel = pts === 0 ? "+0 pts" : pts === 1 ? "+1 pt" : `+${pts} pts`;
      const ptsClass = pts >= 3 ? "reason-pts--3" : pts === 1 ? "reason-pts--1" : "reason-pts--0";
      li.innerHTML = `
        <span>${escapeHtml(entry.detail)}</span>
        <span class="reason-pts ${ptsClass}">${ptsLabel}</span>
      `;
      els.resReasonsList.appendChild(li);
    });

    els.resMeaningBox.className = `meaning-box theme-${color}`;
    els.resWhatItMeans.textContent = risk.what_it_means;

    els.analysisResult.classList.remove("hidden");

    // Marcar fila activa en la tabla Top 50
    document.querySelectorAll(".market-table-row[data-row-coin-id]").forEach((row) => {
      row.classList.toggle("is-selected-row", row.getAttribute("data-row-coin-id") === coin.id);
    });
  }

  function setSignedMetric(el, value) {
    el.classList.remove("is-positive", "is-negative");
    el.textContent = formatPercent(value);
    if (value !== null && value !== undefined && !Number.isNaN(Number(value))) {
      if (Number(value) > 0) el.classList.add("is-positive");
      if (Number(value) < 0) el.classList.add("is-negative");
    }
  }

  // ==================== NOTICIAS + FUENTES INDEPENDIENTES + LECTOR COMPLETO ====================
  async function loadNews(force = false) {
    els.newsError.classList.add("hidden");
    els.newsLoading.classList.remove("hidden");
    if (force) {
      els.newsGrid.innerHTML = "";
      if (els.newsHeroSlot) els.newsHeroSlot.classList.add("hidden");
    }

    try {
      const url = `/api/noticias?categoria=todas&limite=100${force ? "&refresh=true" : ""}`;
      const data = await fetchJson(url);
      state.newsLoaded = true;
      state.newsItems = data.items || [];
      state.newsCounts = data.counts || state.newsCounts;
      state.newsSourcesCount = Number(data.sources_count || 0);
      els.newsLoading.classList.add("hidden");

      updateNewsFilterCounts();
      renderEventsHighlight();
      renderFilteredNews();
    } catch (err) {
      els.newsLoading.classList.add("hidden");
      els.newsErrorMsg.textContent = err.message;
      els.newsError.classList.remove("hidden");
    }
  }

  function updateNewsFilterCounts() {
    const items = state.newsItems || [];
    const indCount = items.filter((i) => i.is_independent).length;
    els.newsCountTodas.textContent = String(items.length);
    if (els.newsCountIndependientes) els.newsCountIndependientes.textContent = String(indCount);
    els.newsCountCripto.textContent = String(items.filter((i) => i.categoria === "cripto").length);
    els.newsCountPolitica.textContent = String(
      items.filter((i) => i.categoria === "politica" || i.is_political).length
    );
    els.newsCountEvento.textContent = String(
      items.filter((i) => i.categoria === "evento" || i.is_event).length
    );
    els.newsCountAlto.textContent = String(items.filter((i) => i.nivel_impacto === "ALTO").length);

    if (els.newsSourcesBadge) {
      const activeSources = new Set(items.map((i) => i.source).filter(Boolean)).size;
      const indSources = new Set(items.filter((i) => i.is_independent).map((i) => i.source)).size;
      const displaySources = Math.max(activeSources, state.newsSourcesCount);
      if (displaySources > 0) {
        els.newsSourcesBadge.textContent = `${displaySources} fuentes activas · ${indSources} independientes`;
        els.newsSourcesBadge.classList.remove("hidden");
      }
    }
  }

  function renderEventsHighlight() {
    const highlights = (state.eventsList.length ? state.eventsList : state.newsItems)
      .filter((i) => i.nivel_impacto === "ALTO" || i.categoria === "politica" || i.categoria === "evento")
      .slice(0, 3);

    if (!highlights.length) {
      els.eventsHighlightWrap.classList.add("hidden");
      return;
    }

    els.eventsHighlightGrid.innerHTML = "";
    highlights.forEach((ev) => {
      const card = document.createElement("article");
      card.className = "event-highlight-card";
      card.setAttribute("tabindex", "0");
      card.innerHTML = `
        <div class="event-highlight-top">
          <span class="news-pill news-pill--${escapeHtml(ev.categoria || "evento")}">${escapeHtml(ev.event_type || ev.categoria_label || "Evento")}</span>
          <span class="news-pill news-pill--impact-${escapeHtml(ev.nivel_impacto || "MEDIO")}">Impacto ${escapeHtml(ev.nivel_impacto || "MEDIO")}</span>
        </div>
        <h4>${escapeHtml(ev.title)}</h4>
        <p>${escapeHtml(ev.sugerencia_educativa || ev.como_afecta_mercado || "")}</p>
        <div class="notif-item-actions">
          <span style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(ev.source)} · ${escapeHtml(ev.time_ago || "")}</span>
          <span class="news-read-cta">Leer análisis &rarr;</span>
        </div>
      `;

      card.addEventListener("click", () => openArticleReader(ev.id, ev));
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openArticleReader(ev.id, ev);
        }
      });

      els.eventsHighlightGrid.appendChild(card);
    });
    els.eventsHighlightWrap.classList.remove("hidden");
  }

  function renderFeaturedNewsHero(item) {
    if (!els.newsHeroSlot) return;
    if (!item) {
      els.newsHeroSlot.innerHTML = "";
      els.newsHeroSlot.classList.add("hidden");
      return;
    }

    const coinsHtml =
      item.monedas_afectadas && item.monedas_afectadas.length
        ? item.monedas_afectadas
            .slice(0, 4)
            .map(
              (c) =>
                `<button type="button" class="news-coin-chip" data-coin-id="${escapeHtml(c.id)}">${escapeHtml(c.symbol)}</button>`
            )
            .join("")
        : `<span class="news-pill news-pill--MIXTO">Mercado global</span>`;

    const indBadge = item.is_independent
      ? `<span class="news-pill news-pill--independiente">Fuente independiente</span>`
      : "";

    els.newsHeroSlot.innerHTML = `
      <article class="news-hero-card" tabindex="0">
        <div class="news-hero-media">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" onerror="this.closest('.news-hero-media').style.display='none'" />
          <span class="news-hero-media-tag">${item.has_full_rss ? "Artículo completo + Técnico" : "Destacada"}</span>
        </div>
        <div class="news-hero-body">
          <div class="news-meta-row">
            <span><strong>${escapeHtml(item.source)}</strong> · ${escapeHtml(item.time_ago || "")}</span>
            <span class="news-pill news-pill--impact-${escapeHtml(item.nivel_impacto)}">Impacto ${escapeHtml(item.nivel_impacto)}</span>
          </div>
          <div class="news-badges-row">
            ${indBadge}
            <span class="news-pill news-pill--${escapeHtml(item.categoria)}">${escapeHtml(item.categoria_label)}</span>
            <span class="news-pill news-pill--${escapeHtml(item.tono_impacto)}">${escapeHtml(item.tono_label)}</span>
          </div>
          <h3 class="news-hero-title">${escapeHtml(item.title)}</h3>
          ${item.summary ? `<p class="news-hero-summary">${escapeHtml(item.summary)}</p>` : ""}
          <div class="news-coins-row">${coinsHtml}</div>
          <div class="news-card-footer">
            <span class="news-read-cta">Leer artículo completo y análisis técnico &rarr;</span>
            <button type="button" class="btn btn-secondary btn-sm news-ask-faro-btn">Faro</button>
          </div>
        </div>
      </article>
    `;

    const heroCard = els.newsHeroSlot.querySelector(".news-hero-card");
    heroCard.addEventListener("click", (event) => {
      if (event.target.closest(".news-coin-chip") || event.target.closest(".news-ask-faro-btn")) return;
      openArticleReader(item.id, item);
    });
    heroCard.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && !event.target.closest("button")) {
        event.preventDefault();
        openArticleReader(item.id, item);
      }
    });
    heroCard.querySelectorAll(".news-coin-chip[data-coin-id]").forEach((chip) => {
      chip.addEventListener("click", (e) => {
        e.stopPropagation();
        window.scrollTo({ top: 0, behavior: "smooth" });
        analyzeCoin(chip.getAttribute("data-coin-id"));
      });
    });
    heroCard.querySelector(".news-ask-faro-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openFaroDrawer(item.is_political ? "Impacto político y macro en cripto" : "Cómo afectan las noticias y eventos al mercado cripto");
    });

    els.newsHeroSlot.classList.remove("hidden");
  }

  function renderFilteredNews() {
    let list = [...state.newsItems];
    const cat = state.newsCategory;
    if (cat === "independientes") {
      list = list.filter((i) => i.is_independent);
    } else if (cat === "cripto") {
      list = list.filter((i) => i.categoria === "cripto");
    } else if (cat === "politica") {
      list = list.filter((i) => i.categoria === "politica" || i.is_political);
    } else if (cat === "evento") {
      list = list.filter((i) => i.categoria === "evento" || i.is_event);
    } else if (cat === "alto_impacto") {
      list = list.filter((i) => i.nivel_impacto === "ALTO");
    }

    const q = (state.newsSearchQuery || "").trim().toLowerCase();
    if (q) {
      list = list.filter((i) => {
        const coinsText = (i.monedas_afectadas || [])
          .map((c) => `${c.id} ${c.name} ${c.symbol}`)
          .join(" ")
          .toLowerCase();
        const blob = `${i.title} ${i.summary || ""} ${i.source || ""} ${i.event_type || ""} ${coinsText}`.toLowerCase();
        return blob.includes(q);
      });
    }

    els.newsGrid.innerHTML = "";
    if (!list.length) {
      renderFeaturedNewsHero(null);
      els.newsGrid.innerHTML = `
        <div class="card" style="grid-column: 1 / -1; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
          <p style="margin:0;color:var(--text-muted);">
            No hay publicaciones que coincidan con este filtro.
          </p>
          <button type="button" class="btn btn-secondary btn-sm" id="news-reset-filters-btn">Ver todas las noticias</button>
        </div>
      `;
      const resetBtn = document.getElementById("news-reset-filters-btn");
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          state.newsCategory = "todas";
          state.newsSearchQuery = "";
          els.newsSearchInput.value = "";
          els.newsSearchClear.classList.add("hidden");
          document.querySelectorAll(".news-filter-pill").forEach((p) => {
            p.classList.toggle("is-active", p.getAttribute("data-news-cat") === "todas");
          });
          renderFilteredNews();
        });
      }
      return;
    }

    // Destacar portada editorial si hay noticia ilustrada y no hay filtro de búsqueda textual
    let heroItem = null;
    if (!q && list.length >= 3) {
      heroItem =
        list.find((i) => i.image && i.has_full_rss && i.nivel_impacto === "ALTO") ||
        list.find((i) => i.image && i.has_full_rss) ||
        list.find((i) => i.image);
    }
    renderFeaturedNewsHero(heroItem);

    const gridItems = heroItem ? list.filter((i) => i.id !== heroItem.id) : list;
    const frag = document.createDocumentFragment();
    gridItems.forEach((item) => {
      const card = document.createElement("article");
      card.className = `news-card news-card--${item.categoria || "cripto"}`;
      card.setAttribute("tabindex", "0");

      const coinsHtml =
        item.monedas_afectadas && item.monedas_afectadas.length
          ? item.monedas_afectadas
              .slice(0, 4)
              .map(
                (c) =>
                  `<button type="button" class="news-coin-chip" data-coin-id="${escapeHtml(c.id)}">${escapeHtml(c.symbol)}</button>`
              )
              .join("")
          : `<span class="news-pill news-pill--MIXTO">Mercado global</span>`;

      const indBadge = item.is_independent
        ? `<span class="news-pill news-pill--independiente">Independiente</span>`
        : "";

      const mediaHtml = item.image
        ? `<div class="news-card-media"><img src="${escapeHtml(item.image)}" alt="" loading="lazy" onerror="this.parentElement.remove()" /></div>`
        : "";

      card.innerHTML = `
        ${mediaHtml}
        <div class="news-card-body">
          <div class="news-meta-row">
            <span><strong>${escapeHtml(item.source)}</strong> · ${escapeHtml(item.time_ago || "")}</span>
            <span class="news-pill news-pill--impact-${escapeHtml(item.nivel_impacto)}">Impacto ${escapeHtml(item.nivel_impacto)}</span>
          </div>

          <div class="news-badges-row">
            ${indBadge}
            <span class="news-pill news-pill--${escapeHtml(item.categoria)}">${escapeHtml(item.categoria_label)}</span>
            <span class="news-pill news-pill--${escapeHtml(item.tono_impacto)}">${escapeHtml(item.tono_label)}</span>
          </div>

          <h3 class="news-title">${escapeHtml(item.title)}</h3>

          ${item.summary ? `<p class="news-summary">${escapeHtml(item.summary)}</p>` : ""}

          <div class="news-coins-row" aria-label="Activos relacionados">
            ${coinsHtml}
          </div>

          <div class="news-takeaway-line"><p>${escapeHtml(item.como_afecta_moneda)}</p></div>

          <div class="news-card-footer">
            <span class="news-read-cta">Leer artículo y análisis técnico &rarr;</span>
            <button type="button" class="btn btn-secondary btn-sm news-ask-faro-btn">Faro</button>
          </div>
        </div>
      `;

      card.addEventListener("click", (event) => {
        if (event.target.closest(".news-coin-chip") || event.target.closest(".news-ask-faro-btn")) {
          return;
        }
        openArticleReader(item.id, item);
      });

      card.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          if (event.target.closest("button")) return;
          event.preventDefault();
          openArticleReader(item.id, item);
        }
      });

      card.querySelectorAll(".news-coin-chip[data-coin-id]").forEach((chip) => {
        chip.addEventListener("click", (e) => {
          e.stopPropagation();
          window.scrollTo({ top: 0, behavior: "smooth" });
          analyzeCoin(chip.getAttribute("data-coin-id"));
        });
      });

      card.querySelector(".news-ask-faro-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        const prompt = item.is_political
          ? "Impacto político y macro en cripto"
          : "Cómo afectan las noticias y eventos al mercado cripto";
        openFaroDrawer(prompt);
      });

      frag.appendChild(card);
    });

    els.newsGrid.appendChild(frag);
  }

  async function openArticleReader(newsId, previewItem = null) {
    if (!newsId) return;
    if (state.notifOpen) closeNotifDrawer();
    if (state.faroOpen) closeFaroDrawer();

    state.articleModalOpen = true;
    state.currentArticle = previewItem || null;
    document.body.style.overflow = "hidden";

    els.articleModalBackdrop.classList.remove("hidden");
    els.articleModalBodyWrap.classList.add("hidden");
    els.articleModalLoading.classList.remove("hidden");
    els.articleModalScroll.scrollTop = 0;

    if (previewItem) {
      els.articleModalBadges.innerHTML = `
        <span class="news-pill news-pill--${escapeHtml(previewItem.categoria || "cripto")}">${escapeHtml(previewItem.categoria_label || "Mercado Cripto")}</span>
        <span class="news-pill news-pill--impact-${escapeHtml(previewItem.nivel_impacto || "MEDIO")}">Impacto ${escapeHtml(previewItem.nivel_impacto || "MEDIO")}</span>
      `;
      els.articleModalSource.textContent = `${previewItem.source || ""} · ${previewItem.time_ago || ""}`;
    } else {
      els.articleModalBadges.innerHTML = "";
      els.articleModalSource.textContent = "Cargando...";
    }

    try {
      const detail = await fetchJson(`/api/noticias/${encodeURIComponent(newsId)}`);
      state.currentArticle = detail;
      renderArticleReader(detail);
    } catch (err) {
      els.articleModalLoading.classList.add("hidden");
      if (previewItem) {
        renderArticleReader({
          ...previewItem,
          body_paragraphs: previewItem.summary ? [previewItem.summary] : [],
          full_text_source: "resumen",
          analisis_tecnico: null,
        });
      } else {
        els.articleModalBodyWrap.classList.remove("hidden");
        els.articleModalTitle.textContent = "No se pudo cargar la publicación";
        els.articleModalParagraphs.innerHTML = `<p>${escapeHtml(err.message)}</p>`;
        els.articleTaSection.classList.add("hidden");
      }
    }
  }

  function renderArticleReader(detail) {
    els.articleModalLoading.classList.add("hidden");

    const indBadge = detail.is_independent
      ? `<span class="news-pill news-pill--independiente">Fuente independiente</span>`
      : "";

    els.articleModalBadges.innerHTML = `
      ${indBadge}
      <span class="news-pill news-pill--${escapeHtml(detail.categoria || "cripto")}">${escapeHtml(detail.categoria_label || "Mercado Cripto")}</span>
      <span class="news-pill news-pill--${escapeHtml(detail.tono_impacto || "MIXTO")}">${escapeHtml(detail.tono_label || "Sesgo mixto")}</span>
      <span class="news-pill news-pill--impact-${escapeHtml(detail.nivel_impacto || "MEDIO")}">Impacto ${escapeHtml(detail.nivel_impacto || "MEDIO")}</span>
    `;
    els.articleModalSource.textContent = `${detail.source || "Fuente"} · ${detail.time_ago || ""}`;

    els.articleModalTitle.textContent = detail.title || "Publicación";

    // Monedas clicables
    const coins = Array.isArray(detail.monedas_afectadas) ? detail.monedas_afectadas : [];
    els.articleModalCoins.innerHTML = coins.length
      ? coins
          .map(
            (c) =>
              `<button type="button" class="news-coin-chip" data-coin-id="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${escapeHtml(c.symbol)}) &rarr;</button>`
          )
          .join("")
      : `<span class="news-pill news-pill--MIXTO">Referencia de mercado: Bitcoin (BTC)</span>`;

    els.articleModalCoins.querySelectorAll(".news-coin-chip[data-coin-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cid = btn.getAttribute("data-coin-id");
        closeArticleReader();
        window.scrollTo({ top: 0, behavior: "smooth" });
        analyzeCoin(cid);
      });
    });

    // Imagen
    if (detail.image) {
      els.articleModalImage.src = detail.image;
      els.articleModalImage.alt = detail.title || "";
      els.articleModalImage.classList.remove("hidden");
      els.articleModalImage.onerror = () => els.articleModalImage.classList.add("hidden");
    } else {
      els.articleModalImage.classList.add("hidden");
    }

    // Párrafos completos del artículo
    const paragraphs = Array.isArray(detail.body_paragraphs) ? detail.body_paragraphs : [];
    els.articleModalParagraphs.innerHTML = "";
    if (paragraphs.length) {
      paragraphs.forEach((txt) => {
        const p = document.createElement("p");
        p.textContent = txt;
        els.articleModalParagraphs.appendChild(p);
      });
    } else if (detail.summary) {
      const p = document.createElement("p");
      p.textContent = detail.summary;
      els.articleModalParagraphs.appendChild(p);
    }

    if (detail.full_text_source === "resumen") {
      els.articleModalSourceNote.innerHTML = `Este medio solo expone un extracto vía RSS público. Puedes leer la nota íntegra en <a href="${escapeHtml(detail.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(detail.source)} &#8599;</a> y revisar el análisis técnico en tiempo real a continuación.`;
      els.articleModalSourceNote.classList.remove("hidden");
    } else {
      els.articleModalSourceNote.classList.add("hidden");
    }

    // Impactos
    els.articleImpactCoin.textContent = detail.como_afecta_moneda || "—";
    els.articleImpactMarket.textContent = detail.como_afecta_mercado || "—";

    // Análisis Técnico en tiempo real al final del artículo
    const ta = detail.analisis_tecnico;
    if (ta && ta.activo_referencia) {
      const asset = ta.activo_referencia;
      els.taKicker.textContent = ta.es_referencia_mercado
        ? "Análisis técnico · Referencia global del mercado (BTC)"
        : `Análisis técnico en tiempo real · ${asset.name} (${asset.symbol})`;
      els.taTitle.textContent = `${asset.name} (${asset.symbol}) — Cuadro técnico actual`;
      els.taPrice.textContent = formatUSD(asset.price_usd);

      els.taRiskPill.className = `risk-pill risk-pill--${asset.risk_color}`;
      els.taRiskPill.textContent = `${asset.risk_color} · ${asset.risk_percentage}%`;

      els.taTrendShort.textContent = ta.tendencia_corto || "—";
      els.taTrendShort.className =
        ta.bias_corto === "positivo"
          ? "is-positive"
          : ta.bias_corto === "negativo"
            ? "is-negative"
            : "";

      els.taSupport.textContent = ta.soporte_7d != null ? formatUSD(ta.soporte_7d) : "N/D";
      els.taResistance.textContent = ta.resistencia_7d != null ? formatUSD(ta.resistencia_7d) : "N/D";
      els.taSma.textContent = ta.media_7d != null ? formatUSD(ta.media_7d) : "N/D";
      els.taRange.textContent =
        ta.rango_semanal_pct != null
          ? `${ta.rango_semanal_pct.toFixed(1)}%${ta.posicion_en_rango_pct != null ? ` (pos. ${ta.posicion_en_rango_pct.toFixed(0)}%)` : ""}`
          : "N/D";

      const liqPart = ta.liquidez_diaria_pct != null ? `${ta.liquidez_diaria_pct.toFixed(2)}%` : "N/D";
      const athPart = ta.distancia_ath_pct != null ? formatPercentShort(ta.distancia_ath_pct) : "N/D";
      els.taLiqAth.textContent = `${liqPart} · ${athPart}`;

      renderTechnicalChart(ta);

      els.taSections.innerHTML = "";
      (ta.secciones || []).forEach((sec) => {
        const div = document.createElement("div");
        div.className = "ta-section-item";
        div.innerHTML = `
          <h4>${escapeHtml(sec.titulo)}</h4>
          <p>${escapeHtml(sec.texto)}</p>
        `;
        els.taSections.appendChild(div);
      });

      els.articleBtnOpenSemaforo.textContent = `Abrir ${asset.symbol} en Semáforo`;
      els.articleBtnOpenSemaforo.setAttribute("data-coin-id", asset.id);
      els.articleBtnOpenSemaforo.classList.remove("hidden");
      els.articleTaSection.classList.remove("hidden");
    } else {
      els.articleTaSection.classList.add("hidden");
      if (coins.length) {
        els.articleBtnOpenSemaforo.textContent = `Abrir ${coins[0].symbol} en Semáforo`;
        els.articleBtnOpenSemaforo.setAttribute("data-coin-id", coins[0].id);
        els.articleBtnOpenSemaforo.classList.remove("hidden");
      } else {
        els.articleBtnOpenSemaforo.textContent = "Abrir BTC en Semáforo";
        els.articleBtnOpenSemaforo.setAttribute("data-coin-id", "bitcoin");
        els.articleBtnOpenSemaforo.classList.remove("hidden");
      }
    }

    els.articleOriginalLink.href = detail.url || "#";
    els.articleModalBodyWrap.classList.remove("hidden");
    els.articleModalScroll.scrollTop = 0;
  }

  function closeArticleReader() {
    state.articleModalOpen = false;
    els.articleModalBackdrop.classList.add("hidden");
    document.body.style.overflow = "";
  }

  // ==================== RADAR DE TENDENCIAS ====================
  async function loadTrending(force = false) {
    if (state.trendingLoaded && !force) return;

    els.trendingError.classList.add("hidden");
    els.trendingLoading.classList.remove("hidden");
    if (force) els.trendingGrid.innerHTML = "";

    try {
      const data = await fetchJson("/api/tendencias");
      state.trendingLoaded = true;
      state.trendingCoins = data.coins || [];
      els.trendingLoading.classList.add("hidden");

      if (data.aviso_tendencias) {
        els.trendingWarningText.innerHTML = `<strong>Nota de volatilidad:</strong> ${escapeHtml(data.aviso_tendencias)}`;
      }
      updateRadarFilterCounts();
      renderFilteredTrending();
    } catch (err) {
      els.trendingLoading.classList.add("hidden");
      els.trendingErrorMsg.textContent = err.message;
      els.trendingError.classList.remove("hidden");
    }
  }

  function updateRadarFilterCounts() {
    const coins = state.trendingCoins;
    els.countALL.textContent = String(coins.length);
    els.countVERDE.textContent = String(coins.filter((c) => c.alert_color === "VERDE").length);
    els.countAMARILLO.textContent = String(coins.filter((c) => c.alert_color === "AMARILLO").length);
    els.countROJO.textContent = String(coins.filter((c) => c.alert_color === "ROJO").length);
  }

  function renderFilteredTrending() {
    let list = [...state.trendingCoins];
    if (state.radarFilter !== "ALL") {
      list = list.filter((c) => c.alert_color === state.radarFilter);
    }

    if (state.radarSort === "risk_asc") {
      list.sort((a, b) => (a.risk_percentage ?? 50) - (b.risk_percentage ?? 50));
    } else if (state.radarSort === "risk_desc") {
      list.sort((a, b) => (b.risk_percentage ?? 50) - (a.risk_percentage ?? 50));
    } else if (state.radarSort === "move_desc") {
      list.sort(
        (a, b) =>
          Math.abs(Number(b.price_change_percentage_24h || 0)) -
          Math.abs(Number(a.price_change_percentage_24h || 0))
      );
    }

    renderTrendingCards(list);
  }

  function renderTrendingCards(coins) {
    els.trendingGrid.innerHTML = "";
    if (!coins.length) {
      els.trendingGrid.innerHTML = `
        <div class="card" style="grid-column: 1 / -1;">
          <p style="margin:0;color:var(--text-muted);">
            No hay activos en tendencia con este nivel de riesgo en este momento.
          </p>
        </div>
      `;
      return;
    }

    coins.forEach((coin) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "trending-card";
      const rankText = coin.market_cap_rank ? `Ranking #${coin.market_cap_rank}` : "Sin ranking";
      const ch24 = formatPercentShort(coin.price_change_percentage_24h);
      const chClass =
        coin.price_change_percentage_24h > 0
          ? "is-positive"
          : coin.price_change_percentage_24h < 0
            ? "is-negative"
            : "";

      card.innerHTML = `
        <div class="trending-card-top">
          <div class="trending-coin-id">
            ${coin.image ? `<img src="${escapeHtml(coin.image)}" alt="" />` : ""}
            <div style="min-width:0">
              <div class="trending-coin-name">${escapeHtml(coin.name)}</div>
              <div class="trending-coin-sym">${escapeHtml(coin.symbol)} · ${escapeHtml(rankText)}</div>
            </div>
          </div>
          <span class="risk-pill risk-pill--${escapeHtml(coin.alert_color)}">${escapeHtml(coin.alert_color)}</span>
        </div>
        <div class="trending-metrics-row">
          <span class="mono-num">${escapeHtml(formatUSD(coin.price_usd))}</span>
          <span class="mono-num ${chClass}">24h: ${escapeHtml(ch24)}</span>
        </div>
        <p class="trending-note">${escapeHtml(coin.short_note || coin.alert_label)}</p>
        <div class="trending-cta">
          <span>${escapeHtml(coin.alert_label)}</span>
          <span>Analizar &rarr;</span>
        </div>
      `;

      card.addEventListener("click", () => {
        els.searchInput.value = `${coin.name} (${coin.symbol})`;
        els.searchClearBtn.classList.remove("hidden");
        window.scrollTo({ top: 0, behavior: "smooth" });
        analyzeCoin(coin.id);
      });

      els.trendingGrid.appendChild(card);
    });
  }

  // ==================== COMPARADOR ====================
  async function runCompare(rawA, rawB) {
    els.compareError.classList.add("hidden");
    els.compareResults.classList.add("hidden");
    els.compareLoading.classList.remove("hidden");

    try {
      const [resolvedA, resolvedB] = await Promise.all([
        resolveCoinInput(rawA),
        resolveCoinInput(rawB),
      ]);

      if (!resolvedA || !resolvedB) {
        throw new Error(
          "No se identificó uno de los activos indicados. Intenta con nombres o tickers conocidos (BTC, ETH, SOL, XRP, ADA)."
        );
      }

      els.compareInputA.value = resolvedA.id;
      els.compareInputB.value = resolvedB.id;

      const data = await fetchJson(
        `/api/comparar?coin_a=${encodeURIComponent(resolvedA.id)}&coin_b=${encodeURIComponent(resolvedB.id)}`
      );
      renderCompareResult(data);
      loadHistory();
    } catch (err) {
      els.compareLoading.classList.add("hidden");
      els.compareErrorMsg.textContent = err.message;
      els.compareError.classList.remove("hidden");
    }
  }

  function renderCompareResult(data) {
    els.compareLoading.classList.add("hidden");
    els.compareError.classList.add("hidden");
    els.compareCardsGrid.innerHTML = "";

    [data.coin_a, data.coin_b].forEach((entry) => {
      const { coin, metrics, risk } = entry;
      const color = risk.color;
      const card = document.createElement("div");
      card.className = `compare-coin-card theme-${color}`;

      const ch24Class =
        metrics.price_change_percentage_24h > 0
          ? "is-positive"
          : metrics.price_change_percentage_24h < 0
            ? "is-negative"
            : "";
      const ch30Class =
        metrics.price_change_percentage_30d > 0
          ? "is-positive"
          : metrics.price_change_percentage_30d < 0
            ? "is-negative"
            : "";
      const liqText =
        metrics.liquidity_ratio !== null && metrics.liquidity_ratio !== undefined
          ? `${(metrics.liquidity_ratio * 100).toFixed(2)}%`
          : "N/D";

      card.innerHTML = `
        <div class="compare-coin-head">
          <div class="compare-coin-title">
            ${coin.image ? `<img src="${escapeHtml(coin.image)}" alt="" />` : ""}
            <div>
              <h3>${escapeHtml(coin.name)}</h3>
              <span>${escapeHtml(coin.symbol)} · ${metrics.market_cap_rank ? `#${metrics.market_cap_rank}` : "Sin ranking"}</span>
            </div>
          </div>
          <span class="risk-pill risk-pill--${escapeHtml(color)}">${escapeHtml(color)}</span>
        </div>

        <div>
          <div class="risk-meter-head">
            <span>${escapeHtml(risk.label)}</span>
            <strong class="mono-num">${risk.risk_percentage}% (${risk.score}/8)</strong>
          </div>
          <div class="risk-meter-track">
            <div class="risk-meter-fill risk-meter-fill--${escapeHtml(color)}" style="width:${risk.risk_percentage}%"></div>
          </div>
        </div>

        ${
          metrics.sparkline_7d && metrics.sparkline_7d.length >= 2
            ? `<div class="compare-mini-spark">${buildMiniSparklineSvg(metrics.sparkline_7d, 260, 44)}</div>`
            : ""
        }

        <div class="compare-metrics-list">
          <div class="compare-metric-row">
            <span>Precio USD</span>
            <strong class="mono-num">${escapeHtml(formatUSD(metrics.price_usd))}</strong>
          </div>
          <div class="compare-metric-row">
            <span>Variación 24h</span>
            <strong class="mono-num ${ch24Class}">${escapeHtml(formatPercent(metrics.price_change_percentage_24h))}</strong>
          </div>
          <div class="compare-metric-row">
            <span>Variación 30d</span>
            <strong class="mono-num ${ch30Class}">${escapeHtml(formatPercent(metrics.price_change_percentage_30d))}</strong>
          </div>
          <div class="compare-metric-row">
            <span>Liquidez diaria</span>
            <strong class="mono-num">${escapeHtml(liqText)}</strong>
          </div>
          <div class="compare-metric-row">
            <span>Distancia al ATH</span>
            <strong class="mono-num">${escapeHtml(formatPercent(metrics.ath_change_percentage))}</strong>
          </div>
        </div>

        <button type="button" class="btn btn-secondary btn-sm compare-open-btn">
          Abrir ficha completa &rarr;
        </button>
      `;

      card.querySelector(".compare-open-btn").addEventListener("click", () => {
        els.searchInput.value = `${coin.name} (${coin.symbol})`;
        els.searchClearBtn.classList.remove("hidden");
        window.scrollTo({ top: 0, behavior: "smooth" });
        analyzeCoin(coin.id);
      });

      els.compareCardsGrid.appendChild(card);
    });

    const summary = data.comparison || {};
    els.compareHeadline.textContent = summary.headline || "";
    els.compareHighlights.innerHTML = "";
    (summary.highlights || []).forEach((item) => {
      const li = document.createElement("li");
      li.textContent = item;
      els.compareHighlights.appendChild(li);
    });
    els.compareTakeaway.textContent = summary.takeaway || "";

    els.compareResults.classList.remove("hidden");
  }

  // ==================== TOOLTIPS ====================
  function showTooltip(triggerEl, pinned = false) {
    const key = triggerEl.getAttribute("data-tooltip-key");
    const text = state.tooltips[key] || DEFAULT_TOOLTIPS[key];
    if (!text) return;

    state.activeTooltipTrigger = triggerEl;
    state.tooltipPinned = Boolean(pinned);
    els.tooltipTitle.textContent = TOOLTIP_TITLES[key] || "Definición";
    els.tooltipBody.textContent = text;
    els.tooltipPopover.classList.remove("hidden");

    const rect = triggerEl.getBoundingClientRect();
    const popRect = els.tooltipPopover.getBoundingClientRect();
    const margin = 12;

    let left = rect.left + rect.width / 2 - popRect.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - popRect.width - margin));

    let top = rect.bottom + 8;
    if (top + popRect.height > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - popRect.height - 8);
    }

    els.tooltipPopover.style.left = `${left}px`;
    els.tooltipPopover.style.top = `${top}px`;
  }

  function hideTooltip() {
    els.tooltipPopover.classList.add("hidden");
    state.activeTooltipTrigger = null;
    state.tooltipPinned = false;
  }

  function bindTooltips() {
    document.querySelectorAll(".tooltip-trigger").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        if (
          state.tooltipPinned &&
          state.activeTooltipTrigger === btn &&
          !els.tooltipPopover.classList.contains("hidden")
        ) {
          hideTooltip();
        } else {
          showTooltip(btn, true);
        }
      });
      btn.addEventListener("mouseenter", () => {
        if (!state.tooltipPinned && window.matchMedia("(hover: hover)").matches) {
          showTooltip(btn, false);
        }
      });
      btn.addEventListener("mouseleave", () => {
        if (!state.tooltipPinned && state.activeTooltipTrigger === btn) {
          hideTooltip();
        }
      });
    });

    els.tooltipCloseBtn.addEventListener("click", hideTooltip);
    document.addEventListener("click", (event) => {
      if (
        !els.tooltipPopover.classList.contains("hidden") &&
        !els.tooltipPopover.contains(event.target) &&
        !event.target.closest(".tooltip-trigger")
      ) {
        hideTooltip();
      }
    });
    window.addEventListener("scroll", hideTooltip, { passive: true });
    window.addEventListener("resize", hideTooltip);
  }

  // ==================== MODAL PERFIL DE RIESGO ====================
  function loadSavedProfile() {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.nombre_perfil && Array.isArray(parsed.reglas_de_oro)) {
        return parsed;
      }
    } catch (_err) {
      return null;
    }
    return null;
  }

  function saveProfile(profile) {
    state.profile = profile;
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch (_err) {
      // Ignorar
    }
    applyProfileToUI();
  }

  function applyProfileToUI() {
    if (!state.profile) {
      els.guideBtnLabel.textContent = "Perfil de riesgo";
      return;
    }
    els.guideBtnLabel.textContent = state.profile.nombre_perfil;
  }

  function renderProfileLists(profile, rulesEl, coinsEl) {
    rulesEl.innerHTML = "";
    (profile.reglas_de_oro || []).forEach((rule) => {
      const li = document.createElement("li");
      li.textContent = rule;
      rulesEl.appendChild(li);
    });

    coinsEl.innerHTML = "";
    (profile.monedas_ejemplo || []).forEach((coin) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "example-coin-btn";
      btn.innerHTML = `
        <div>
          <strong>${escapeHtml(coin.name)} (${escapeHtml(coin.symbol)})</strong>
          <span>${escapeHtml(coin.motivo)}</span>
        </div>
        <span class="example-coin-arrow">Analizar &rarr;</span>
      `;
      btn.addEventListener("click", () => {
        closeGuideModal();
        els.searchInput.value = `${coin.name} (${coin.symbol})`;
        els.searchClearBtn.classList.remove("hidden");
        analyzeCoin(coin.id);
      });
      coinsEl.appendChild(btn);
    });
  }

  function openGuideModal(forceQuiz = false) {
    els.guideQuizError.classList.add("hidden");
    if (state.profile && !forceQuiz) {
      showGuideResultInModal(state.profile);
    } else {
      resetQuizSelections();
      els.guideResultView.classList.add("hidden");
      els.guideQuizView.classList.remove("hidden");
    }
    els.guideModalBackdrop.classList.remove("hidden");
  }

  function closeGuideModal() {
    els.guideModalBackdrop.classList.add("hidden");
  }

  function resetQuizSelections() {
    state.quizAnswers = { experiencia: null, reaccion_caidas: null, objetivo: null };
    document.querySelectorAll(".quiz-option-btn").forEach((btn) => btn.classList.remove("is-selected"));
  }

  function showGuideResultInModal(profile) {
    els.modalProfileCaution.textContent = `Nivel de cautela: ${profile.nivel_cautela || "Alto"}`;
    els.modalProfileName.textContent = profile.nombre_perfil;
    els.modalProfileDesc.textContent = profile.descripcion;
    renderProfileLists(profile, els.modalProfileRules, els.modalProfileCoins);

    els.guideQuizView.classList.add("hidden");
    els.guideResultView.classList.remove("hidden");
  }

  async function submitGuideQuiz() {
    const { experiencia, reaccion_caidas, objetivo } = state.quizAnswers;
    if (!experiencia || !reaccion_caidas || !objetivo) {
      els.guideQuizError.textContent = "Selecciona una opción en cada una de las 3 preguntas para continuar.";
      els.guideQuizError.classList.remove("hidden");
      return;
    }

    els.guideQuizError.classList.add("hidden");
    els.guideSubmitBtn.disabled = true;
    els.guideSubmitBtn.textContent = "Generando perfil...";

    try {
      const profile = await fetchJson("/api/asistente/perfil", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ experiencia, reaccion_caidas, objetivo }),
      });
      saveProfile(profile);
      showGuideResultInModal(profile);
    } catch (err) {
      els.guideQuizError.textContent = err.message;
      els.guideQuizError.classList.remove("hidden");
    } finally {
      els.guideSubmitBtn.disabled = false;
      els.guideSubmitBtn.textContent = "Generar perfil";
    }
  }

  // ==================== ASISTENTE FARO ====================
  function setFaroQuickTab(tab) {
    const hasCoin = Boolean(state.currentCoinAnalysis && state.currentCoinAnalysis.coin);
    const active = tab === "coin" && hasCoin ? "coin" : "general";
    state.faroQuickTab = active;

    els.faroQTabCoin.classList.toggle("is-active", active === "coin");
    els.faroQTabGeneral.classList.toggle("is-active", active === "general");
    els.faroCoinQButtons.classList.toggle("hidden", active !== "coin");
    els.faroGeneralQButtons.classList.toggle("hidden", active !== "general");
  }

  function renderFaroQuickButtons() {
    els.faroGeneralQButtons.innerHTML = "";
    GENERAL_QUICK_QUESTIONS.forEach((question) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "faro-q-btn";
      btn.textContent = question;
      btn.addEventListener("click", () => askFaro(question));
      els.faroGeneralQButtons.appendChild(btn);
    });

    els.faroCoinQButtons.innerHTML = "";
    COIN_QUICK_QUESTIONS.forEach((question) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "faro-q-btn faro-q-btn--coin";
      btn.textContent = question;
      btn.addEventListener("click", () => askFaro(question));
      els.faroCoinQButtons.appendChild(btn);
    });
  }

  function updateFaroContextUI() {
    const current = state.currentCoinAnalysis;
    if (current && current.coin) {
      els.faroContextPill.textContent = `Activo: ${current.coin.name} (${current.coin.symbol}) · ${current.risk.color}`;
      els.faroQTabCoin.textContent = `Sobre ${current.coin.symbol}`;
      els.faroQTabCoin.classList.remove("hidden");
      setFaroQuickTab("coin");
    } else {
      els.faroContextPill.textContent = "Contexto general";
      els.faroQTabCoin.classList.add("hidden");
      setFaroQuickTab("general");
    }
  }

  function appendUserBubble(text) {
    const div = document.createElement("div");
    div.className = "chat-bubble chat-bubble--user";
    div.textContent = text;
    els.faroMessages.appendChild(div);
    els.faroMessages.scrollTop = els.faroMessages.scrollHeight;
  }

  function appendFaroBubble(payload) {
    const div = document.createElement("div");
    div.className = "chat-bubble chat-bubble--faro";

    const pointsHtml =
      Array.isArray(payload.puntos_clave) && payload.puntos_clave.length
        ? `<ul>${payload.puntos_clave.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>`
        : "";

    const reminderHtml = payload.recordatorio
      ? `<div class="chat-bubble-reminder">${escapeHtml(payload.recordatorio)}</div>`
      : "";

    div.innerHTML = `
      ${payload.titulo ? `<h3 class="chat-bubble-title">${escapeHtml(payload.titulo)}</h3>` : ""}
      <p>${escapeHtml(payload.respuesta || "")}</p>
      ${pointsHtml}
      ${reminderHtml}
    `;

    els.faroMessages.appendChild(div);
    els.faroMessages.scrollTop = els.faroMessages.scrollHeight;
  }

  function openFaroDrawer(autoPrompt = null) {
    if (state.notifOpen) closeNotifDrawer();
    state.faroOpen = true;
    updateFaroContextUI();

    if (!state.faroInitialized) {
      state.faroInitialized = true;
      const greeting = state.currentCoinAnalysis
        ? `Contexto cargado: ${state.currentCoinAnalysis.coin.name} (${state.currentCoinAnalysis.coin.symbol}). Selecciona una consulta rápida o escribe tu pregunta sobre métricas, volatilidad o noticias.`
        : "Asistente determinístico de CriptoFaro. Consulta definiciones financieras, metodología del semáforo de riesgo o impacto de noticias macroeconómicas.";
      appendFaroBubble({
        titulo: "Faro · Asistente de Mercado",
        respuesta: greeting,
        puntos_clave: [
          "Respuestas estructuradas basadas en datos públicos de mercado.",
          "Solo lectura e informativo: sin asesoría financiera ni solicitud de credenciales.",
        ],
      });
    }

    els.faroBackdrop.classList.remove("hidden");
    els.faroDrawer.classList.remove("hidden");
    els.faroFab.classList.add("is-hidden-open");
    els.faroFab.setAttribute("aria-expanded", "true");

    if (autoPrompt) {
      askFaro(autoPrompt);
    }
  }

  function closeFaroDrawer() {
    state.faroOpen = false;
    els.faroBackdrop.classList.add("hidden");
    els.faroDrawer.classList.add("hidden");
    els.faroFab.classList.remove("is-hidden-open");
    els.faroFab.setAttribute("aria-expanded", "false");
  }

  async function askFaro(tema) {
    const cleanTema = (tema || "").trim();
    if (!cleanTema) return;

    appendUserBubble(cleanTema);

    const body = {
      tema: cleanTema,
      coin_id: state.currentCoinAnalysis ? state.currentCoinAnalysis.coin.id : null,
      coin_data: state.currentCoinAnalysis || null,
    };

    try {
      const response = await fetchJson("/api/asistente/consulta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      appendFaroBubble(response);
    } catch (err) {
      appendFaroBubble({
        titulo: "Consulta temporalmente no disponible",
        respuesta: err.message,
      });
    }
  }

  // ==================== CENTRO DE NOTIFICACIONES Y EVENTOS ====================
  function loadNotificationStorage() {
    try {
      const prefsRaw = localStorage.getItem(NOTIF_PREFS_KEY);
      if (prefsRaw) {
        state.notifPrefs = { ...state.notifPrefs, ...JSON.parse(prefsRaw) };
      }
      const readRaw = localStorage.getItem(NOTIF_READ_KEY);
      if (readRaw) {
        const parsed = JSON.parse(readRaw);
        if (Array.isArray(parsed)) state.readNotifIds = parsed;
      }
      const pushedRaw = localStorage.getItem(NOTIF_PUSHED_KEY);
      if (pushedRaw) {
        const parsed = JSON.parse(pushedRaw);
        if (Array.isArray(parsed)) state.pushedNotifIds = parsed;
      }
    } catch (_err) {
      // Ignorar
    }

    els.prefNotifPolitica.checked = Boolean(state.notifPrefs.politica);
    els.prefNotifEventos.checked = Boolean(state.notifPrefs.eventos);
    els.prefNotifHighOnly.checked = Boolean(state.notifPrefs.highOnly);
    updateNotifPermissionUI();
  }

  function saveNotificationStorage() {
    try {
      localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(state.notifPrefs));
      localStorage.setItem(NOTIF_READ_KEY, JSON.stringify(state.readNotifIds.slice(-80)));
      localStorage.setItem(NOTIF_PUSHED_KEY, JSON.stringify(state.pushedNotifIds.slice(-80)));
    } catch (_err) {
      // Ignorar
    }
  }

  function updateNotifPermissionUI() {
    const supported = typeof window !== "undefined" && "Notification" in window;
    if (!supported) {
      els.notifPermStatus.textContent = "Alertas dentro de la app activas";
      els.btnNotifEnable.classList.add("hidden");
      return;
    }

    const perm = Notification.permission;
    if (perm === "granted" && state.notifPrefs.browserEnabled) {
      els.notifPermStatus.textContent = "Alertas del dispositivo: activas";
      els.btnNotifEnable.textContent = "Pausar";
      els.btnNotifEnable.className = "btn btn-secondary btn-sm";
    } else if (perm === "denied") {
      els.notifPermStatus.textContent = "Alertas bloqueadas por el navegador";
      els.btnNotifEnable.textContent = "Bloqueadas";
      els.btnNotifEnable.disabled = true;
      els.btnNotifEnable.className = "btn btn-secondary btn-sm";
    } else {
      els.notifPermStatus.textContent = "Alertas del dispositivo: desactivadas";
      els.btnNotifEnable.textContent = "Activar alertas";
      els.btnNotifEnable.disabled = false;
      els.btnNotifEnable.className = "btn btn-primary btn-sm";
    }
  }

  function getMatchingEvents(events) {
    return (events || []).filter((ev) => {
      if (state.notifPrefs.highOnly && ev.nivel_impacto !== "ALTO") return false;
      const isPol = ev.categoria === "politica";
      if (isPol && !state.notifPrefs.politica) return false;
      if (!isPol && !state.notifPrefs.eventos) return false;
      return true;
    });
  }

  function showInAppToast(kicker, title, body, onClickAction = null) {
    els.liveToastKicker.textContent = kicker;
    els.liveToastTitle.textContent = title;
    els.liveToastBody.textContent = body;
    els.liveToast.classList.remove("hidden");

    els.liveToastContent.onclick = () => {
      hideInAppToast();
      if (onClickAction) {
        onClickAction();
      } else {
        switchTab("noticias");
      }
    };

    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(hideInAppToast, 6500);
  }

  function hideInAppToast() {
    els.liveToast.classList.add("hidden");
  }

  async function dispatchDeviceNotification(title, body) {
    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      Notification.permission !== "granted" ||
      !state.notifPrefs.browserEnabled
    ) {
      return false;
    }

    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && reg.showNotification) {
          await reg.showNotification(title, {
            body,
            icon: "/static/icon-192.png",
            badge: "/static/icon-192.png",
            data: { url: "/#noticias" },
          });
          return true;
        }
      }
      new Notification(title, { body, icon: "/static/icon-192.png" });
      return true;
    } catch (_err) {
      return false;
    }
  }

  async function loadEventsForNotifications(isBackgroundPoll = false) {
    try {
      const data = await fetchJson(`/api/eventos?limite=15${isBackgroundPoll ? "&refresh=true" : ""}`);
      const events = data.events || [];
      state.eventsList = events;

      const matching = getMatchingEvents(events);
      const unread = matching.filter((ev) => !state.readNotifIds.includes(ev.id));

      updateNotifBadge(unread.length);
      renderNotificationList(matching);
      if (state.newsLoaded) {
        renderEventsHighlight();
      }

      if (isBackgroundPoll && matching.length) {
        const fresh = matching.find((ev) => !state.pushedNotifIds.includes(ev.id));
        if (fresh) {
          state.pushedNotifIds.push(fresh.id);
          saveNotificationStorage();
          showInAppToast(
            `${fresh.categoria_label} · Impacto ${fresh.nivel_impacto}`,
            fresh.title,
            fresh.sugerencia_educativa,
            () => openArticleReader(fresh.id, fresh)
          );
          await dispatchDeviceNotification(`CriptoFaro: ${fresh.title}`, fresh.notification_body);
        }
      } else if (!state.pushedNotifIds.length && events.length) {
        state.pushedNotifIds = events.map((e) => e.id);
        saveNotificationStorage();
      }
    } catch (_err) {
      // Silencioso en segundo plano
    }
  }

  function updateNotifBadge(unreadCount) {
    if (unreadCount > 0) {
      els.notifBadge.textContent = unreadCount > 9 ? "9+" : String(unreadCount);
      els.notifBadge.classList.remove("hidden");
    } else {
      els.notifBadge.classList.add("hidden");
    }
  }

  function renderNotificationList(events) {
    els.notifList.innerHTML = "";
    if (!events.length) {
      els.notifList.innerHTML = `
        <div class="notif-item">
          <p class="notif-item-body">
            Sin alertas activas para los filtros seleccionados.
          </p>
        </div>
      `;
      return;
    }

    events.forEach((ev) => {
      const isUnread = !state.readNotifIds.includes(ev.id);
      const item = document.createElement("div");
      item.className = `notif-item${isUnread ? " is-unread" : ""}`;
      item.innerHTML = `
        <div class="notif-item-head">
          <div class="news-badges-row">
            <span class="news-pill news-pill--${escapeHtml(ev.categoria)}">${escapeHtml(ev.categoria_label)}</span>
            <span class="news-pill news-pill--impact-${escapeHtml(ev.nivel_impacto)}">${escapeHtml(ev.nivel_impacto)}</span>
          </div>
          <span style="font-size:0.73rem;color:var(--text-muted);">${escapeHtml(ev.time_ago || "")}</span>
        </div>
        <h3 class="notif-item-title">${escapeHtml(ev.title)}</h3>
        <p class="notif-item-body">${escapeHtml(ev.sugerencia_educativa)}</p>
        <div class="notif-item-actions">
          ${
            ev.monedas_afectadas && ev.monedas_afectadas.length
              ? `<button type="button" class="news-coin-chip" data-coin-id="${escapeHtml(ev.monedas_afectadas[0].id)}">Semáforo ${escapeHtml(ev.monedas_afectadas[0].symbol)} &rarr;</button>`
              : `<span style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(ev.source)}</span>`
          }
          <button type="button" class="btn btn-secondary btn-sm notif-open-article-btn">Leer análisis</button>
        </div>
      `;

      const coinBtn = item.querySelector("[data-coin-id]");
      if (coinBtn) {
        coinBtn.addEventListener("click", () => {
          markSingleNotifRead(ev.id);
          closeNotifDrawer();
          analyzeCoin(coinBtn.getAttribute("data-coin-id"));
        });
      }

      item.querySelector(".notif-open-article-btn").addEventListener("click", () => {
        markSingleNotifRead(ev.id);
        closeNotifDrawer();
        openArticleReader(ev.id, ev);
      });

      els.notifList.appendChild(item);
    });
  }

  function markSingleNotifRead(id) {
    if (!state.readNotifIds.includes(id)) {
      state.readNotifIds.push(id);
      saveNotificationStorage();
      const matching = getMatchingEvents(state.eventsList);
      updateNotifBadge(matching.filter((ev) => !state.readNotifIds.includes(ev.id)).length);
      renderNotificationList(matching);
    }
  }

  function markAllNotifsRead() {
    state.eventsList.forEach((ev) => {
      if (!state.readNotifIds.includes(ev.id)) {
        state.readNotifIds.push(ev.id);
      }
    });
    saveNotificationStorage();
    updateNotifBadge(0);
    renderNotificationList(getMatchingEvents(state.eventsList));
  }

  function openNotifDrawer() {
    if (state.faroOpen) closeFaroDrawer();
    state.notifOpen = true;
    els.notifBackdrop.classList.remove("hidden");
    els.notifDrawer.classList.remove("hidden");
    els.btnNotifications.setAttribute("aria-expanded", "true");
    updateNotifPermissionUI();
    if (!state.eventsList.length) {
      loadEventsForNotifications(false);
    }
  }

  function closeNotifDrawer() {
    state.notifOpen = false;
    els.notifBackdrop.classList.add("hidden");
    els.notifDrawer.classList.add("hidden");
    els.btnNotifications.setAttribute("aria-expanded", "false");
  }

  async function toggleDeviceNotifications() {
    if (!("Notification" in window)) {
      showInAppToast(
        "Alertas en la app",
        "Notificaciones en vivo activas",
        "Este navegador no admite push nativo, pero recibirás avisos dentro de CriptoFaro."
      );
      return;
    }

    if (Notification.permission === "granted" && state.notifPrefs.browserEnabled) {
      state.notifPrefs.browserEnabled = false;
      saveNotificationStorage();
      updateNotifPermissionUI();
      showInAppToast("Alertas pausadas", "Notificaciones del dispositivo pausadas", "Puedes reactivarlas en cualquier momento.");
      return;
    }

    const permission =
      Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permission === "granted") {
      state.notifPrefs.browserEnabled = true;
      saveNotificationStorage();
      updateNotifPermissionUI();
      await dispatchDeviceNotification(
        "CriptoFaro · Alertas activas",
        "Recibirás avisos sobre eventos cripto y noticias políticas de alto impacto."
      );
      showInAppToast(
        "Alertas activas",
        "Notificaciones del dispositivo habilitadas",
        "Ajusta tus categorías de seguimiento desde este panel."
      );
    } else {
      updateNotifPermissionUI();
      showInAppToast(
        "Permiso no concedido",
        "Seguimiento activo en la campana",
        "Puedes habilitar notificaciones desde la configuración del navegador."
      );
    }
  }

  async function triggerTestNotification() {
    const sample = state.eventsList[0];
    const title = sample ? sample.title : "Evento cripto y macro en seguimiento";
    const body = sample
      ? sample.sugerencia_educativa
      : "Vista previa de alerta de alto impacto en CriptoFaro.";

    showInAppToast(
      sample ? `${sample.categoria_label} · Impacto ${sample.nivel_impacto}` : "Alerta de prueba",
      title,
      body,
      sample ? () => openArticleReader(sample.id, sample) : null
    );
    await dispatchDeviceNotification(`CriptoFaro: ${title}`, body);
  }

  // ==================== PWA ====================
  function setupPWA() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
      navigator.serviceWorker.addEventListener("message", (event) => {
        if (event.data && event.data.type === "OPEN_NOTICIAS") {
          switchTab("noticias");
        }
      });
    }

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      state.deferredInstallPrompt = event;
      els.btnInstallPwa.classList.remove("hidden");
    });

    window.addEventListener("appinstalled", () => {
      state.deferredInstallPrompt = null;
      els.btnInstallPwa.classList.add("hidden");
    });

    els.btnInstallPwa.addEventListener("click", async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      try {
        await state.deferredInstallPrompt.userChoice;
      } catch (_err) {}
      state.deferredInstallPrompt = null;
      els.btnInstallPwa.classList.add("hidden");
    });
  }

  // ==================== EVENTOS E INICIALIZACIÓN ====================
  function bindEvents() {
    // Tema Claro / Oscuro
    els.btnThemeToggle.addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark", true);
    });

    // Pestañas
    els.tabBtnSemaforo.addEventListener("click", () => switchTab("semaforo"));
    els.tabBtnNoticias.addEventListener("click", () => switchTab("noticias"));
    els.tabBtnTendencias.addEventListener("click", () => switchTab("tendencias"));
    els.tabBtnComparar.addEventListener("click", () => switchTab("comparar"));

    // Buscador
    els.searchForm.addEventListener("submit", handleSearchSubmit);
    els.searchInput.addEventListener("input", () => {
      const val = els.searchInput.value;
      els.searchClearBtn.classList.toggle("hidden", !val.length);
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(() => runAutocomplete(val), 260);
    });

    els.searchInput.addEventListener("keydown", (event) => {
      if (els.searchDropdown.classList.contains("hidden") || !state.searchResults.length) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        state.searchHighlightIdx = (state.searchHighlightIdx + 1) % state.searchResults.length;
        updateDropdownHighlight();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        state.searchHighlightIdx =
          (state.searchHighlightIdx - 1 + state.searchResults.length) % state.searchResults.length;
        updateDropdownHighlight();
      }
    });

    els.searchClearBtn.addEventListener("click", () => {
      els.searchInput.value = "";
      els.searchClearBtn.classList.add("hidden");
      closeSearchDropdown();
      els.searchInput.focus();
    });

    document.addEventListener("click", (event) => {
      if (!event.target.closest(".search-shell")) {
        closeSearchDropdown();
      }
    });

    els.quickChipsWrap.querySelectorAll("[data-coin-id]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const coinId = chip.getAttribute("data-coin-id");
        els.searchInput.value = chip.textContent.trim();
        els.searchClearBtn.classList.remove("hidden");
        analyzeCoin(coinId);
      });
    });

    els.analysisRetryBtn.addEventListener("click", () => {
      if (state.lastRequestedCoinId) analyzeCoin(state.lastRequestedCoinId);
    });

    els.btnCloseAnalysis.addEventListener("click", () => {
      els.analysisResult.classList.add("hidden");
      document.querySelectorAll(".market-table-row.is-selected-row").forEach((r) => {
        r.classList.remove("is-selected-row");
      });
    });

    els.btnAskFaroCoin.addEventListener("click", () => {
      openFaroDrawer("Desglose del índice de riesgo");
    });

    els.btnCompareCurrent.addEventListener("click", () => {
      const currentId = state.currentCoinAnalysis?.coin?.id || "bitcoin";
      const secondId = currentId === "bitcoin" ? "ethereum" : "bitcoin";
      els.compareInputA.value = currentId;
      els.compareInputB.value = secondId;
      state.compareLoadedOnce = true;
      switchTab("comparar");
      runCompare(currentId, secondId);
    });

    els.btnNewsCurrent.addEventListener("click", () => {
      const coinName = state.currentCoinAnalysis?.coin?.name || "";
      state.newsCategory = "todas";
      state.newsSearchQuery = coinName;
      els.newsSearchInput.value = coinName;
      els.newsSearchClear.classList.toggle("hidden", !coinName);
      document.querySelectorAll(".news-filter-pill").forEach((p) => {
        p.classList.toggle("is-active", p.getAttribute("data-news-cat") === "todas");
      });
      switchTab("noticias");
      if (state.newsLoaded) renderFilteredNews();
    });

    // Mercado Top 50 y Pulso de Sentimiento
    if (els.btnAskFaroFg) {
      els.btnAskFaroFg.addEventListener("click", () => {
        openFaroDrawer("¿Cómo leer el Índice de Miedo y Codicia?");
      });
    }
    els.btnRefreshMarket.addEventListener("click", () => {
      loadMarketTop50(true);
      loadMarketSentiment();
    });
    els.marketRetryBtn.addEventListener("click", () => loadMarketTop50(true));
    document.querySelectorAll("#market-risk-filters .market-filter-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll("#market-risk-filters .market-filter-pill").forEach((p) => p.classList.remove("is-active"));
        pill.classList.add("is-active");
        state.marketRiskFilter = pill.getAttribute("data-market-risk") || "ALL";
        renderMarketTable();
      });
    });
    els.marketFilterInput.addEventListener("input", () => {
      state.marketSearchQuery = els.marketFilterInput.value;
      renderMarketTable();
    });
    els.marketSortSelect.addEventListener("change", () => {
      state.marketSort = els.marketSortSelect.value;
      renderMarketTable();
    });

    // Lector completo de artículo
    els.articleModalClose.addEventListener("click", closeArticleReader);
    els.articleModalBackdrop.addEventListener("click", (event) => {
      if (event.target === els.articleModalBackdrop) closeArticleReader();
    });
    els.articleBtnOpenSemaforo.addEventListener("click", () => {
      const cid = els.articleBtnOpenSemaforo.getAttribute("data-coin-id") || "bitcoin";
      closeArticleReader();
      window.scrollTo({ top: 0, behavior: "smooth" });
      analyzeCoin(cid);
    });
    els.articleBtnAskFaro.addEventListener("click", () => {
      const isPol = Boolean(state.currentArticle && state.currentArticle.is_political);
      closeArticleReader();
      openFaroDrawer(isPol ? "Impacto político y macro en cripto" : "Metodología del semáforo de riesgo");
    });

    // Perfil de riesgo (acceso bajo demanda desde header)
    els.btnOpenGuide.addEventListener("click", () => openGuideModal(false));
    els.guideModalClose.addEventListener("click", closeGuideModal);
    els.guideSkipBtn.addEventListener("click", closeGuideModal);
    els.guideDoneBtn.addEventListener("click", closeGuideModal);
    els.guideRetakeBtn.addEventListener("click", () => openGuideModal(true));
    els.guideSubmitBtn.addEventListener("click", submitGuideQuiz);
    els.guideModalBackdrop.addEventListener("click", (event) => {
      if (event.target === els.guideModalBackdrop) closeGuideModal();
    });

    document.querySelectorAll(".quiz-options").forEach((group) => {
      const key = group.getAttribute("data-question");
      group.querySelectorAll(".quiz-option-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          group.querySelectorAll(".quiz-option-btn").forEach((b) => b.classList.remove("is-selected"));
          btn.classList.add("is-selected");
          state.quizAnswers[key] = btn.getAttribute("data-value");
          els.guideQuizError.classList.add("hidden");
        });
      });
    });

    // Radar (acotado exclusivamente a #radar-controls)
    els.btnRefreshTrending.addEventListener("click", () => loadTrending(true));
    els.trendingRetryBtn.addEventListener("click", () => loadTrending(true));
    document.querySelectorAll("#radar-controls .filter-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll("#radar-controls .filter-pill").forEach((p) => p.classList.remove("is-active"));
        pill.classList.add("is-active");
        state.radarFilter = pill.getAttribute("data-filter") || "ALL";
        renderFilteredTrending();
      });
    });
    els.radarSortSelect.addEventListener("change", () => {
      state.radarSort = els.radarSortSelect.value;
      renderFilteredTrending();
    });

    // Noticias
    els.btnRefreshNews.addEventListener("click", () => loadNews(true));
    els.newsRetryBtn.addEventListener("click", () => loadNews(true));
    els.btnNewsOpenAlerts.addEventListener("click", openNotifDrawer);
    document.querySelectorAll(".news-filter-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll(".news-filter-pill").forEach((p) => p.classList.remove("is-active"));
        pill.classList.add("is-active");
        state.newsCategory = pill.getAttribute("data-news-cat") || "todas";
        renderFilteredNews();
      });
    });
    els.newsSearchInput.addEventListener("input", () => {
      state.newsSearchQuery = els.newsSearchInput.value;
      els.newsSearchClear.classList.toggle("hidden", !state.newsSearchQuery.length);
      renderFilteredNews();
    });
    els.newsSearchClear.addEventListener("click", () => {
      state.newsSearchQuery = "";
      els.newsSearchInput.value = "";
      els.newsSearchClear.classList.add("hidden");
      renderFilteredNews();
    });

    // Notificaciones
    els.btnNotifications.addEventListener("click", () => {
      if (state.notifOpen) closeNotifDrawer();
      else openNotifDrawer();
    });
    els.notifCloseBtn.addEventListener("click", closeNotifDrawer);
    els.notifBackdrop.addEventListener("click", closeNotifDrawer);
    els.btnNotifMarkRead.addEventListener("click", markAllNotifsRead);
    els.btnNotifEnable.addEventListener("click", toggleDeviceNotifications);
    els.btnNotifTest.addEventListener("click", triggerTestNotification);
    els.liveToastClose.addEventListener("click", hideInAppToast);

    const onPrefChange = () => {
      state.notifPrefs.politica = els.prefNotifPolitica.checked;
      state.notifPrefs.eventos = els.prefNotifEventos.checked;
      state.notifPrefs.highOnly = els.prefNotifHighOnly.checked;
      saveNotificationStorage();
      const matching = getMatchingEvents(state.eventsList);
      updateNotifBadge(matching.filter((ev) => !state.readNotifIds.includes(ev.id)).length);
      renderNotificationList(matching);
    };
    els.prefNotifPolitica.addEventListener("change", onPrefChange);
    els.prefNotifEventos.addEventListener("change", onPrefChange);
    els.prefNotifHighOnly.addEventListener("change", onPrefChange);

    // Comparador
    els.compareForm.addEventListener("submit", (event) => {
      event.preventDefault();
      runCompare(els.compareInputA.value, els.compareInputB.value);
    });
    els.compareSwapBtn.addEventListener("click", () => {
      const tmp = els.compareInputA.value;
      els.compareInputA.value = els.compareInputB.value;
      els.compareInputB.value = tmp;
    });
    document.querySelectorAll(".compare-preset").forEach((btn) => {
      btn.addEventListener("click", () => {
        const a = btn.getAttribute("data-a");
        const b = btn.getAttribute("data-b");
        els.compareInputA.value = a;
        els.compareInputB.value = b;
        runCompare(a, b);
      });
    });

    // Faro flotante
    els.faroFab.addEventListener("click", () => openFaroDrawer());
    els.faroCloseBtn.addEventListener("click", closeFaroDrawer);
    els.faroBackdrop.addEventListener("click", closeFaroDrawer);
    els.faroQTabCoin.addEventListener("click", () => setFaroQuickTab("coin"));
    els.faroQTabGeneral.addEventListener("click", () => setFaroQuickTab("general"));
    els.faroInputForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const val = els.faroTextInput.value.trim();
      if (!val) return;
      els.faroTextInput.value = "";
      askFaro(val);
    });

    // Escape global
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        hideTooltip();
        closeSearchDropdown();
        if (state.articleModalOpen) {
          closeArticleReader();
        } else if (!els.guideModalBackdrop.classList.contains("hidden")) {
          closeGuideModal();
        } else if (state.notifOpen) {
          closeNotifDrawer();
        } else if (state.faroOpen) {
          closeFaroDrawer();
        }
      }
    });
  }

  function init() {
    initTheme();
    bindEvents();
    bindTooltips();
    renderFaroQuickButtons();
    loadNotificationStorage();
    setupPWA();
    loadHistory();
    loadMarketSentiment();
    loadMarketTop50(false);
    loadEventsForNotifications(false);

    // Sondeo de eventos nuevos cada 5 minutos
    setInterval(() => loadEventsForNotifications(true), 5 * 60 * 1000);

    state.profile = loadSavedProfile();
    applyProfileToUI();

    if (window.location.hash === "#noticias") {
      switchTab("noticias");
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
