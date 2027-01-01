# CriptoFaro — Análisis de Riesgo, Mercado y Noticias Cripto (Cloudflare Workers + PWA)

**CriptoFaro** es una aplicación web profesional, instalable (PWA), 100% gratuita y determinística en español para analizar el mercado de criptomonedas con datos reales (CoinGecko v3, CoinPaprika v1, Índice de Miedo y Codicia de Alternative.me y 19 fuentes RSS en español —incluyendo 10 medios independientes—, sin API keys de pago).

Ahora corre de forma nativa en **Cloudflare Workers** (TypeScript + Hono + Static Assets + KV + D1 + Cron Triggers), con latencia edge de milisegundos, cero *cold starts* y costo **$0/mes** dentro del plan gratuito.

### Funcionalidades principales
1. **Índice de Miedo y Codicia + Pulso Global en vivo:** Medidor radial SVG (0–100) con evolución de 7 días, capitalización global, volumen 24h, barra de dominancia BTC/ETH y distribución en tiempo real del Semáforo Top 50.
2. **Mercado Top 50 + Semáforo de Riesgo (Verde, Amarillo, Rojo):** Listado en tiempo real de las 50 criptomonedas principales con filtros por riesgo, ordenamiento, gráficos de 7 días, barra de riesgo estructural (0% a 100%) y definiciones contextuales (`?`).
3. **Noticias Cripto, Política/Macro y 10 Fuentes Independientes + Análisis Técnico:** Portada editorial destacada y filtro dedicado de **Fuentes independientes**; al tocar cualquier publicación se abre el lector completo junto con un **Análisis Técnico en tiempo real** al final (media móvil 7d, soporte/resistencia semanal, amplitud, liquidez 24h, ATH y gráfico SVG).
4. **Centro de Alertas y Notificaciones:** Seguimiento de eventos cripto y noticias políticas/macroeconómicas de alto impacto con avisos en la app y notificaciones nativas opcionales del navegador.
5. **Radar de Tendencias, Comparador e Historial (D1):** Activos emergentes con evaluación temprana de riesgo, comparativa lado a lado y últimas 8 monedas consultadas persistidas en Cloudflare D1.
6. **Tema Claro y Tema Oscuro + Asistente Faro:** Interfaz fintech adaptable con selector instantáneo claro/oscuro y asistente analítico determinístico.

> **Aviso informativo:** CriptoFaro es una herramienta informativa de solo lectura. No constituye asesoría financiera ni recomendación de inversión, no promete rendimientos y nunca solicita contraseñas, llaves privadas ni custodia de fondos. Todo criptoactivo conlleva riesgo de pérdida.

---

## Arquitectura en Cloudflare Workers (Plan Gratuito · $0/mes)

- **Runtime:** Cloudflare Workers (`src/index.ts` con Hono + TypeScript).
- **Frontend & PWA:** Servido desde `public/` mediante **Workers Static Assets** (CDN global gratuito e ilimitado, con encabezados PWA en `public/_headers`).
- **Caché de mercado y noticias:** **Cloudflare KV** (`MARKET_CACHE`) alimentado por dos **Cron Triggers escalonados** cada 10 minutos (`*/10 * * * *` y `5-59/10 * * * *`) — total **~432 escrituras KV/día** (muy por debajo del límite gratuito de 1,000/día), más **Cloudflare Cache API** (ilimitado) para búsquedas y artículos bajo demanda.
- **Base de datos:** **Cloudflare D1** (`criptofaro-db`, migración en `migrations/0001_init.sql`) para el historial reciente de las últimas 8 monedas consultadas.

---

## Desarrollo local en Cloudflare Workers (Recomendado)

### Requisitos previos
- **Node.js 20 o superior** (recomendado Node 22).

### Comandos rápidos

```bash
npm install
npm run dev
```

Luego abre `http://127.0.0.1:8787` en tu navegador.

### Pruebas automáticas y verificación de tipos

```bash
npm run typecheck
npm test
```

### Despliegue en Cloudflare Workers (Plan Gratuito)

#### Opción A — Desde la terminal con Wrangler
```bash
npx wrangler login
npm run deploy
```
Wrangler aprovisiona automáticamente el namespace KV (`MARKET_CACHE`), la base de datos D1 (`criptofaro-db`), los Cron Triggers y los archivos estáticos de `public/`.

#### Opción B — Automático desde GitHub (Cloudflare Workers Builds)
1. En el panel de Cloudflare ve a **Compute (Workers) → Workers & Pages → Create → Import a repository**.
2. Selecciona este repositorio (`criptofaro`) y la rama `main`.
3. Configura:
   - **Build command:** `npm run typecheck`
   - **Deploy command:** `npx wrangler deploy`
4. Cada `git push` a `main` desplegará automáticamente una nueva versión en `https://criptofaro.<tu-subdominio>.workers.dev`.

---

## Respaldo compatible en Python / Render (Legado)

El proyecto conserva compatibilidad completa con FastAPI (`main.py` lee automáticamente desde `public/`):

```bash
pip install -r requirements.txt
uvicorn main:app --reload
pytest
```
