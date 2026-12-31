# CriptoFaro — Web Edition & PWA

**CriptoFaro** es una aplicación web educativa, instalable (PWA), 100% gratuita y en español cotidiano para personas sin experiencia en criptomonedas. Traduce datos reales del mercado (desde CoinGecko API pública v3, sin necesidad de API keys) en:

1. **Semáforo de Riesgo visual (Verde, Amarillo, Rojo)** con barra de riesgo (0% a 100%), gráfico interactivo real de los últimos 7 días y explicaciones simples con tooltips (`?`).
2. **Radar de Tendencias y Proyectos Emergentes** con filtros por nivel de alerta (`Verde` / `Amarillo` / `Rojo`), ordenamiento y aviso fijo de volatilidad.
3. **Comparador Educativo de 2 Monedas** lado a lado para contrastar tamaño, volatilidad, liquidez y caída desde el máximo histórico (ATH).
4. **Asistente Guía "Faro"** con test personal de 3 preguntas y respuestas guiadas contextuales.
5. **Instalable como app web (PWA)** en celular y escritorio.

> **Aviso importante:** CriptoFaro es una herramienta estrictamente educativa. No ofrece asesoría financiera, no promete ganancias y nunca solicita contraseñas, llaves privadas ni dinero real. Toda criptomoneda conlleva riesgo de pérdida.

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
