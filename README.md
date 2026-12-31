# CriptoFaro — Análisis de Riesgo, Mercado y Noticias Cripto (Web & PWA)

**CriptoFaro** es una aplicación web profesional, instalable (PWA), 100% gratuita y determinística en español para analizar el mercado de criptomonedas con datos reales (CoinGecko v3, CoinPaprika v1, Índice de Miedo y Codicia de Alternative.me y 19 fuentes RSS en español —incluyendo 10 medios independientes—, sin API keys de pago).

### Funcionalidades principales
1. **Índice de Miedo y Codicia + Pulso Global en vivo:** Medidor radial SVG (0–100) con evolución de 7 días, capitalización global, volumen 24h, barra de dominancia BTC/ETH y distribución en tiempo real del Semáforo Top 50.
2. **Mercado Top 50 + Semáforo de Riesgo (Verde, Amarillo, Rojo):** Listado en tiempo real de las 50 criptomonedas principales con filtros por riesgo, ordenamiento, gráficos de 7 días, barra de riesgo estructural (0% a 100%) y definiciones contextuales (`?`).
3. **Noticias Cripto, Política/Macro y Fuentes Independientes + Análisis Técnico:** Portada editorial destacada y filtro dedicado de **Fuentes independientes**; al tocar cualquier publicación se abre el lector completo junto con un **Análisis Técnico en tiempo real** al final (media móvil 7d, soporte/resistencia semanal, amplitud, liquidez 24h, ATH y gráfico SVG).
4. **Centro de Alertas y Notificaciones:** Seguimiento de eventos cripto y noticias políticas/macroeconómicas de alto impacto con avisos en la app y notificaciones nativas opcionales del navegador.
5. **Radar de Tendencias y Comparador de Activos:** Activos emergentes con evaluación temprana de riesgo (con respaldo en vivo) y comparativa lado a lado.
6. **Tema Claro y Tema Oscuro + Asistente Faro:** Interfaz fintech adaptable con selector instantáneo claro/oscuro y asistente analítico determinístico.

> **Aviso informativo:** CriptoFaro es una herramienta informativa de solo lectura. No constituye asesoría financiera ni recomendación de inversión, no promete rendimientos y nunca solicita contraseñas, llaves privadas ni custodia de fondos. Todo criptoactivo conlleva riesgo de pérdida.

---

## Cómo correr CriptoFaro en tu computadora (Windows / Mac / Linux)

### Requisitos previos
- Tener instalado **Python 3.11 o superior**.

### Comandos rápidos

```bash
pip install -r requirements.txt
uvicorn main:app --reload
```

Luego abre `http://127.0.0.1:8000` en tu navegador.

### Pruebas automáticas

```bash
pytest
```

---

## Despliegue en Render (Plan gratuito)

El proyecto incluye `render.yaml` listo para Render:
- **Runtime:** Python 3
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
- **Health Check:** `/health`
