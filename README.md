# CriptoFaro — Análisis de Riesgo, Mercado y Noticias Cripto (Web & PWA)

**CriptoFaro** es una aplicación web profesional, instalable (PWA), 100% gratuita y determinística en español para analizar el mercado de criptomonedas con datos reales (CoinGecko v3 con respaldo en vivo de CoinPaprika v1 y 9 fuentes RSS especializadas, sin API keys de pago).

### Funcionalidades principales
1. **Mercado Top 50 + Semáforo de Riesgo (Verde, Amarillo, Rojo):** Listado en tiempo real de las 50 criptomonedas principales con filtros por riesgo, ordenamiento, gráficos de 7 días, barra de riesgo estructural (0% a 100%) y definiciones contextuales (`?`).
2. **Noticias Cripto y Política/Macro con Lectura Completa + Análisis Técnico:** Agregador en español que clasifica impacto y sesgo; al tocar cualquier publicación se abre el lector editorial completo junto con un **Análisis Técnico en tiempo real** al final (media móvil 7d, soporte/resistencia semanal, amplitud, liquidez 24h, ATH y gráfico SVG con niveles clave).
3. **Centro de Alertas y Notificaciones:** Seguimiento de eventos cripto y noticias políticas/macroeconómicas de alto impacto con avisos en la app y notificaciones nativas opcionales del navegador.
4. **Radar de Tendencias y Comparador de Activos:** Activos emergentes con evaluación temprana de riesgo y comparativa lado a lado.
5. **Tema Claro y Tema Oscuro + Asistente Faro:** Interfaz fintech adaptable con selector instantáneo claro/oscuro y asistente analítico determinístico.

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
