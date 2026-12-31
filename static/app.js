/* ==========================================================================
   CriptoFaro Web Edition — Frontend Vanilla JS (Gráfico 7d, Filtros, Comparador, PWA, Faro)
   ========================================================================== */

(() => {
  "use strict";

  const PROFILE_STORAGE_KEY = "criptofaro_personal_profile_v1";

  const COIN_QUICK_QUESTIONS = [
    "Explícame esta moneda como si tuviera 12 años",
    "¿Por qué tiene este color en el semáforo?",
    "¿Qué significa su movimiento de los últimos 30 días?",
    "¿Qué debo revisar antes de arriesgar dinero aquí?",
  ];

  const GENERAL_QUICK_QUESTIONS = [
    "¿Cómo evito caer en estafas?",
    "¿Por qué los proyectos nuevos son tan riesgosos?",
    "¿Qué significa cada color del semáforo?",
    "Diccionario rápido sin palabras raras",
  ];

  const TOOLTIP_TITLES = {
    ranking: "Ranking de mercado",
    capitalizacion: "Capitalización",
    variacion_24h: "Variación en 24 horas",
    variacion_30d: "Variación en 30 días",
    liquidez: "Liquidez diaria",
    ath: "Máximo histórico (ATH)",
    grafico_7d: "Gráfico de los últimos 7 días",
  };

  const DEFAULT_TOOLTIPS = {
    ranking:
      "Posición de la moneda según su valor total en el mercado (capitalización). Mientras más cerca del #1, más grande y consolidado suele ser el proyecto.",
    variacion_24h:
      "Cuánto subió o bajó el precio en las últimas 24 horas. Refleja la volatilidad diaria, es decir, qué tan bruscos son sus cambios.",
    variacion_30d:
      "Cambio acumulado del precio durante los últimos 30 días. Ayuda a ver si viene estable o atravesando altibajos fuertes.",
    liquidez:
      "Relación entre el dinero movido en 24h y el tamaño total de la moneda. Si es baja, mover dinero puede alterar mucho el precio.",
    ath:
      "ATH significa 'máximo histórico': el precio más alto que alcanzó esta moneda en toda su historia y qué tanto ha caído desde ese pico.",
    grafico_7d:
      "Muestra cómo se movió el precio real durante los últimos 7 días. Sirve para ver el ritmo reciente, pero el pasado nunca asegura lo que pasará mañana.",
  };

  const state = {
    activeTab: "semaforo",
    currentCoinAnalysis: null,
    lastRequestedCoinId: null,
    trendingLoaded: false,
    trendingCoins: [],
    radarFilter: "ALL",
    radarSort: "trending",
    compareLoadedOnce: false,
    searchTimer: null,
    searchResults: [],
    searchHighlightIdx: -1,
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
    tabBtnSemaforo: document.getElementById("tab-btn-semaforo"),
    tabBtnTendencias: document.getElementById("tab-btn-tendencias"),
    tabBtnComparar: document.getElementById("tab-btn-comparar"),
    panelSemaforo: document.getElementById("panel-semaforo"),
    panelTendencias: document.getElementById("panel-tendencias"),
    panelComparar: document.getElementById("panel-comparar"),
    btnInstallPwa: document.getElementById("btn-install-pwa"),
    btnOpenGuide: document.getElementById("btn-open-guide"),
    guideBtnLabel: document.getElementById("guide-btn-label"),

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

    welcomeState: document.getElementById("welcome-state"),
    welcomeNoProfile: document.getElementById("welcome-no-profile"),
    welcomeWithProfile: document.getElementById("welcome-with-profile"),
    welcomeStartGuide: document.getElementById("welcome-start-guide"),
    welcomeTryBtc: document.getElementById("welcome-try-btc"),
    homeProfileName: document.getElementById("home-profile-name"),
    homeProfileDesc: document.getElementById("home-profile-desc"),
    homeProfileRules: document.getElementById("home-profile-rules"),
    homeProfileCoins: document.getElementById("home-profile-coins"),
    homeRetakeBtn: document.getElementById("home-retake-btn"),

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

    compareForm: document.getElementById("compare-form"),
    compareInputA: document.getElementById("compare-input-a"),
    compareInputB: document.getElementById("compare-input-b"),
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

    tooltipPopover: document.getElementById("tooltip-popover"),
    tooltipTitle: document.getElementById("tooltip-title"),
    tooltipBody: document.getElementById("tooltip-body"),
    tooltipCloseBtn: document.getElementById("tooltip-close-btn"),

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
  };

  // ==================== FORMATTERS UNIFORMES ====================
  const usdFormatter2 = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  function formatUSD(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      return "Sin dato";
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
      return "Sin dato";
    }
    const num = Number(value);
    if (num >= 1e12) return `$${(num / 1e12).toFixed(2)}B (bill.)`;
    if (num >= 1e9) return `$${(num / 1e9).toFixed(2)} mil M`;
    if (num >= 1e6) return `$${(num / 1e6).toFixed(1)} M`;
    if (num >= 1e3) return `$${(num / 1e3).toFixed(1)} mil`;
    return `$${num.toFixed(0)}`;
  }

  function formatPercent(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      return "Sin dato";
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
        "No pudimos conectarnos con el servidor de CriptoFaro. Verifica tu conexión e inténtalo de nuevo."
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
          ? "CoinGecko alcanzó su límite temporal de consultas. Espera unos segundos e inténtalo de nuevo."
          : response.status === 404
            ? "No encontramos esa moneda. Prueba buscar con otro nombre o sigla."
            : "Ocurrió un problema temporal al consultar los datos del mercado.");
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
  };

  async function resolveCoinInput(rawText) {
    const clean = (rawText || "").trim();
    if (!clean) return null;
    const lower = clean.toLowerCase();
    if (KNOWN_COIN_ALIASES[lower]) {
      return { id: KNOWN_COIN_ALIASES[lower], name: clean, symbol: lower.toUpperCase() };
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
    if (tabName === "comparar" && !state.compareLoadedOnce) {
      state.compareLoadedOnce = true;
      runCompare("bitcoin", "dogecoin");
    }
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

  // ==================== BUSCADOR INTELIGENTE (CON TECLADO) ====================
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
          No encontramos coincidencias para "${escapeHtml(query)}". Prueba con BTC, ETH, solana o doge.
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

    // Si el usuario eligió una fila con teclado, usarla directo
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
          "Moneda no encontrada",
          `No encontramos "${raw}" en CoinGecko. Prueba escribir su nombre completo o sigla (por ejemplo: BTC, ETH, SOL, DOGE).`
        );
        return;
      }

      els.searchInput.value = `${exact.name} (${exact.symbol})`;
      els.searchClearBtn.classList.remove("hidden");
      await analyzeCoin(exact.id);
    } catch (err) {
      showAnalysisError("Problema al buscar la moneda", err.message);
    }
  }

  // ==================== GRÁFICO SVG REAL DE 7 DÍAS ====================
  function buildMiniSparklineSvg(prices) {
    if (!Array.isArray(prices) || prices.length < 2) return "";
    const w = 220;
    const h = 44;
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const span = max - min || 1;
    const isUp = prices[prices.length - 1] >= prices[0];
    const stroke = isUp ? "#10b981" : "#f43f5e";

    const pts = prices.map((val, idx) => {
      const x = (idx / (prices.length - 1)) * w;
      const y = h - 4 - ((val - min) / span) * (h - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    return `
      <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
        <polyline fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(" ")}" />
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
    const fillTop = isPositive ? "rgba(16, 185, 129, 0.30)" : "rgba(244, 63, 94, 0.28)";

    els.sparkline7dBadge.textContent = formatPercent(pct7d);
    els.sparkline7dBadge.className = `sparkline-badge mono-num ${isPositive ? "is-positive" : "is-negative"}`;
    els.sparklineLow.textContent = `Mín: ${formatUSD(metrics.low_7d_usd ?? min)}`;
    els.sparklineHigh.textContent = `Máx: ${formatUSD(metrics.high_7d_usd ?? max)}`;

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
          <stop offset="0%" stop-color="${fillTop}" />
          <stop offset="100%" stop-color="rgba(9, 13, 22, 0)" />
        </linearGradient>
      </defs>
      <line x1="0" y1="${(h / 2).toFixed(1)}" x2="${w}" y2="${(h / 2).toFixed(1)}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="4 4" />
      <path d="${areaPath}" fill="url(#sparkAreaGrad)" />
      <path d="${linePath}" fill="none" stroke="${strokeColor}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
      <line id="spark-guide-line" x1="${lastPt.x.toFixed(1)}" y1="6" x2="${lastPt.x.toFixed(1)}" y2="${h - 4}" stroke="rgba(148,163,184,0.45)" stroke-dasharray="3 3" opacity="0" />
      <circle id="spark-dot" cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="4.5" fill="${strokeColor}" stroke="#090d16" stroke-width="2" />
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
      const dayLabel = daysAgo === 0 ? "Hoy" : daysAgo === 1 ? "Hace 1 día" : `Hace ${daysAgo} días`;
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
          ? "Moneda no encontrada"
          : err.status === 429
            ? "Límite temporal de CoinGecko"
            : "Error de conexión con el mercado";
      showAnalysisError(title, err.message);
    }
  }

  function renderAnalysisResult(data) {
    const { coin, metrics, risk } = data;
    const color = risk.color;

    els.analysisLoading.classList.add("hidden");
    els.analysisError.classList.add("hidden");
    els.welcomeState.classList.add("hidden");

    els.analysisResult.classList.remove("theme-VERDE", "theme-AMARILLO", "theme-ROJO");
    els.analysisResult.classList.add(`theme-${color}`);

    els.resCoinImg.src = coin.image || "";
    els.resCoinImg.alt = `Logo de ${coin.name}`;
    els.resCoinImg.style.display = coin.image ? "block" : "none";
    els.resCoinName.textContent = coin.name;
    els.resCoinSymbol.textContent = coin.symbol;
    els.resCoinMeta.textContent = data.cached
      ? "Datos reales de CoinGecko · En caché (actualizado hace menos de 5 min)"
      : "Datos reales en vivo de CoinGecko";
    els.resCoinPrice.textContent = formatUSD(metrics.price_usd);

    [els.lensRed, els.lensYellow, els.lensGreen].forEach((lens) => lens.classList.remove("is-lit"));
    if (color === "ROJO") els.lensRed.classList.add("is-lit");
    if (color === "AMARILLO") els.lensYellow.classList.add("is-lit");
    if (color === "VERDE") els.lensGreen.classList.add("is-lit");

    els.resRiskPill.className = `risk-pill risk-pill--${color}`;
    els.resRiskPill.textContent = `Semáforo ${color}`;
    els.resRiskPoints.textContent = `${risk.score} de ${risk.max_score} puntos de riesgo`;
    els.resRiskLabel.textContent = risk.label;

    els.resRiskPct.textContent = `${risk.risk_percentage}%`;
    els.resRiskProgressbar.setAttribute("aria-valuenow", String(risk.risk_percentage));
    els.resRiskFill.className = `risk-meter-fill risk-meter-fill--${color}`;
    els.resRiskFill.style.width = "0%";
    requestAnimationFrame(() => {
      els.resRiskFill.style.width = `${risk.risk_percentage}%`;
    });

    // Gráfico real de 7 días
    renderSparkline7d(metrics);

    els.resMetricRank.textContent = metrics.market_cap_rank ? `#${metrics.market_cap_rank}` : "Sin ranking";
    els.resMetricMcap.textContent = `Cap.: ${formatCompactUSD(metrics.market_cap_usd)}`;

    setSignedMetric(els.resMetric24h, metrics.price_change_percentage_24h);
    setSignedMetric(els.resMetric30d, metrics.price_change_percentage_30d);

    if (metrics.liquidity_ratio !== null && metrics.liquidity_ratio !== undefined) {
      els.resMetricLiquidity.textContent = `${(metrics.liquidity_ratio * 100).toFixed(2)}%`;
    } else {
      els.resMetricLiquidity.textContent = "Sin dato";
    }
    els.resMetricVolume.textContent = `Vol. 24h: ${formatCompactUSD(metrics.total_volume_usd)}`;

    setSignedMetric(els.resMetricAthChange, metrics.ath_change_percentage);
    els.resMetricAthPrice.textContent = `Pico histórico: ${formatUSD(metrics.ath_usd)}`;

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
  }

  function setSignedMetric(el, value) {
    el.classList.remove("is-positive", "is-negative");
    el.textContent = formatPercent(value);
    if (value !== null && value !== undefined && !Number.isNaN(Number(value))) {
      if (Number(value) > 0) el.classList.add("is-positive");
      if (Number(value) < 0) el.classList.add("is-negative");
    }
  }

  // ==================== RADAR DE TENDENCIAS + FILTROS ====================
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
        els.trendingWarningText.innerHTML = `<strong>Atención:</strong> ${escapeHtml(data.aviso_tendencias)}`;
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
          <p style="margin:0;color:var(--text-secondary);">
            No hay monedas en tendencia con ese filtro en este momento. Prueba cambiar a "Todas".
          </p>
        </div>
      `;
      return;
    }

    coins.forEach((coin) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "trending-card";
      const rankText = coin.market_cap_rank ? `Ranking #${coin.market_cap_rank}` : "Sin ranking (emergente)";
      const ch24 = formatPercent(coin.price_change_percentage_24h);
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
          <span>Alerta temprana: ${escapeHtml(coin.alert_label)}</span>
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

  // ==================== COMPARADOR EDUCATIVO DE 2 MONEDAS ====================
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
          "No encontramos una de las monedas escritas. Prueba con nombres o siglas conocidas (ej: BTC, ETH, SOL, DOGE, PEPE)."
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
          : "Sin dato";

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
            ? `<div class="compare-mini-spark">${buildMiniSparklineSvg(metrics.sparkline_7d)}</div>`
            : ""
        }

        <div class="compare-metrics-list">
          <div class="compare-metric-row">
            <span>Precio actual</span>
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
            <span>Caída desde ATH</span>
            <strong class="mono-num">${escapeHtml(formatPercent(metrics.ath_change_percentage))}</strong>
          </div>
        </div>

        <button type="button" class="btn btn-secondary btn-sm compare-open-btn">
          Abrir en Semáforo &rarr;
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

  // ==================== TOOLTIPS ACCESIBLES (DESKTOP + MÓVIL) ====================
  function showTooltip(triggerEl, pinned = false) {
    const key = triggerEl.getAttribute("data-tooltip-key");
    const text = state.tooltips[key] || DEFAULT_TOOLTIPS[key];
    if (!text) return;

    state.activeTooltipTrigger = triggerEl;
    state.tooltipPinned = Boolean(pinned);
    els.tooltipTitle.textContent = TOOLTIP_TITLES[key] || "¿Qué significa?";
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

  // ==================== MODAL "MI GUÍA PERSONAL" (LOCALSTORAGE) ====================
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
    const profile = state.profile;
    if (!profile) {
      els.guideBtnLabel.textContent = "Mi Guía Personal";
      els.welcomeNoProfile.classList.remove("hidden");
      els.welcomeWithProfile.classList.add("hidden");
      return;
    }

    els.guideBtnLabel.textContent = profile.nombre_perfil;
    els.welcomeNoProfile.classList.add("hidden");
    els.welcomeWithProfile.classList.remove("hidden");

    els.homeProfileName.textContent = profile.nombre_perfil;
    els.homeProfileDesc.textContent = profile.descripcion;
    renderProfileLists(profile, els.homeProfileRules, els.homeProfileCoins, false);
  }

  function renderProfileLists(profile, rulesEl, coinsEl, closeModalOnClick) {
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
        if (closeModalOnClick) closeGuideModal();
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
    renderProfileLists(profile, els.modalProfileRules, els.modalProfileCoins, true);

    els.guideQuizView.classList.add("hidden");
    els.guideResultView.classList.remove("hidden");
  }

  async function submitGuideQuiz() {
    const { experiencia, reaccion_caidas, objetivo } = state.quizAnswers;
    if (!experiencia || !reaccion_caidas || !objetivo) {
      els.guideQuizError.textContent = "Por favor responde las 3 preguntas tocando una opción en cada bloque.";
      els.guideQuizError.classList.remove("hidden");
      return;
    }

    els.guideQuizError.classList.add("hidden");
    els.guideSubmitBtn.disabled = true;
    els.guideSubmitBtn.textContent = "Calculando tu guía...";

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
      els.guideSubmitBtn.textContent = "Ver mi guía personal";
    }
  }

  // ==================== PANEL CONTEXTUAL DE "FARO" (CON TABS LIMPIOS) ====================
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
      els.faroContextPill.textContent = `Viendo: ${current.coin.name} (${current.coin.symbol}) · ${current.risk.color}`;
      els.faroQTabCoin.textContent = `Sobre ${current.coin.name}`;
      els.faroQTabCoin.classList.remove("hidden");
      setFaroQuickTab("coin");
    } else {
      els.faroContextPill.textContent = "Modo guía general";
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
    state.faroOpen = true;
    updateFaroContextUI();

    if (!state.faroInitialized) {
      state.faroInitialized = true;
      const greeting = state.currentCoinAnalysis
        ? `¡Hola! Soy Faro. Veo que estás analizando ${state.currentCoinAnalysis.coin.name}. Toca cualquier pregunta rápida abajo y te lo explico en lenguaje cotidiano.`
        : "¡Hola! Soy Faro, tu guía educativo en CriptoFaro. No necesitas saber qué escribir: toca cualquier pregunta rápida aquí abajo y avanzamos paso a paso.";
      appendFaroBubble({
        titulo: "Bienvenido a Faro",
        respuesta: greeting,
        puntos_clave: [
          "Explico cada término financiero en una frase sencilla.",
          "Nunca te diré qué hacer con tu dinero ni te pediré contraseñas.",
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
        titulo: "No pude responder en este instante",
        respuesta: err.message,
      });
    }
  }

  // ==================== PWA (INSTALACIÓN Y SERVICE WORKER) ====================
  function setupPWA() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Silencioso si el navegador bloquea SW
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
      } catch (_err) {
        // Ignorar
      }
      state.deferredInstallPrompt = null;
      els.btnInstallPwa.classList.add("hidden");
    });
  }

  // ==================== INICIALIZACIÓN Y EVENTOS ====================
  function bindEvents() {
    els.tabBtnSemaforo.addEventListener("click", () => switchTab("semaforo"));
    els.tabBtnTendencias.addEventListener("click", () => switchTab("tendencias"));
    els.tabBtnComparar.addEventListener("click", () => switchTab("comparar"));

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
      if (state.lastRequestedCoinId) {
        analyzeCoin(state.lastRequestedCoinId);
      }
    });

    els.btnAskFaroCoin.addEventListener("click", () => {
      openFaroDrawer("¿Por qué tiene este color en el semáforo?");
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

    // Bienvenida y perfil
    els.btnOpenGuide.addEventListener("click", () => openGuideModal(false));
    els.welcomeStartGuide.addEventListener("click", () => openGuideModal(true));
    els.welcomeTryBtc.addEventListener("click", () => analyzeCoin("bitcoin"));
    els.homeRetakeBtn.addEventListener("click", () => openGuideModal(false));

    // Modal "Mi Guía Personal"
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

    // Radar: filtros y ordenamiento
    els.btnRefreshTrending.addEventListener("click", () => loadTrending(true));
    els.trendingRetryBtn.addEventListener("click", () => loadTrending(true));
    document.querySelectorAll(".filter-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("is-active"));
        pill.classList.add("is-active");
        state.radarFilter = pill.getAttribute("data-filter") || "ALL";
        renderFilteredTrending();
      });
    });
    els.radarSortSelect.addEventListener("change", () => {
      state.radarSort = els.radarSortSelect.value;
      renderFilteredTrending();
    });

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

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        hideTooltip();
        closeSearchDropdown();
        if (!els.guideModalBackdrop.classList.contains("hidden")) {
          closeGuideModal();
        } else if (state.faroOpen) {
          closeFaroDrawer();
        }
      }
    });
  }

  function init() {
    bindEvents();
    bindTooltips();
    renderFaroQuickButtons();
    setupPWA();
    loadHistory();

    state.profile = loadSavedProfile();
    applyProfileToUI();

    if (!state.profile) {
      openGuideModal(true);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
