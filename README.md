# Obsidian Arc · AceXR Daily Tracker

Sitio estático del seguimiento diario de AceXR de Juan Manuel Vega. Se abre en el navegador, incluido Safari en iPhone, sin build y sin backend.

**Publicación:** [https://jmvega-code.github.io/ACEXR/](https://jmvega-code.github.io/ACEXR/)

El aspecto y el comportamiento replican la sección AceXR de la Page *Obsidian Arc — Seguimiento Diario* (`StageMiniMap`, tarjetas de stage, escala oficial de Ace Score y aviso de días de precisión). La interfaz está en español. No usa emojis.

## 1. Arquitectura y visión general

El sitio es HTML, CSS y JavaScript vainilla. El navegador pide dos JSON y pinta la página. No hay servidor de aplicación, base de datos ni paso de compilación.

```
index.html          documento, rutas relativas
styles.css          tema oscuro Neo Deco (obsidiana / oro)
app.js              selector de día, tarjetas, planos SVG, histórico
data/               fuentes canónicas y el payload derivado
images/             26 capturas reales de stages (nombres originales)
scripts/            builder del payload
docs/               decisión de arquitectura
.nojekyll           GitHub Pages no pasa el sitio por Jekyll
.github/workflows/pages.yml   despliegue opcional por Actions
```

Todas las URLs del cliente son relativas (`./data/…`, `./images/…`, `./styles.css`, `./app.js`). Así el mismo árbol funciona en la raíz de un servidor local y bajo el subpath `/ACEXR/` de GitHub Pages.

### Flujo de datos

```
AceXR (portal, cuenta de Juan)
        │  Calibre, cada noche ~11:30 PM PT
        ▼
daily-results.jsonl ──┐
stage-types.json ─────┼─► scripts/build_acexr_page_data.py ─► data/acexr_daily.json
stage-metadata.json ──┤                                              │
stage-maps.json ──────┘                                              ▼
                                                              app.js (fetch relativo)
                                                                     │
                                                                     ▼
                                                              index.html
```

`data/acexr_daily.json` es el payload ya construido (14–17 dic 2026). La página lo lee tal cual y resuelve las fotos con `data/stage-metadata.json` (`local_file`, solo el nombre de archivo). No usa `image_ref`: en la Page ese campo apuntaba a assets de Canvas con un tope de 20, y varios stages quedaron vacíos o con la foto de otro stage. Aquí cada stage con captura en `images/` muestra la suya.

La decisión de producto, los dueños de cada archivo y la regla de precisión de Pulso están en [docs/ADR-acexr-daily-challenges.md](docs/ADR-acexr-daily-challenges.md).

## 2. Modelo de datos y esquemas

### `data/daily-results.jsonl`

Dueño: **Calibre**. Una línea JSON por intento.

| Campo | Significado |
|---|---|
| `date` | Día en PT, `AAAA-MM-DD` |
| `challenge` | Nombre del stage. `"none"` es un día sin stages |
| `series` | Serie, si AceXR la trae |
| `metric` | `"ace_score"` |
| `value` | Ace Score del intento (mayor es mejor) |
| `hit_factor` | Hit Factor (mayor es mejor) |
| `time_s` | Tiempo en segundos (menor es mejor) |
| `points`, `shots` | Puntos y disparos |
| `scored_at` | Marca de tiempo del portal |
| `attempt`, `attempts` | Índice del intento y total del día |
| `pb` | `true` si supera el mejor Ace Score histórico de ese stage |
| `daily_challenge_identified` | Marca del challenge del día; Calibre aún no la confirma |
| `notes`, `source_url`, `recorded_by` | Procedencia |

Si apareciera `rpe`, el builder lo ignora. El RPE vive solo en Pulso.

### Datos de Pulso

Este repositorio es público y no incluye `daily-status.jsonl` (sesión, RPE y dolor). El builder se ejecuta aquí siempre con `--no-status`: `status` queda a `null` y `status_days` vacío. Un test falla si esos datos vuelven a aparecer.

### `data/stage-types.json`

Dueño: **Calibre**. Forma: `{ "_note": "…", "stages": { "<Stage>": "speed" | "precision" } }`.

Un stage que no está en la lista cuenta como `speed`, porque AceXR puntúa por hit factor. La clasificación es criterio del coach, no un dato del portal. En este corte, `Dot In The Wind` y `Accuracy` (y, fuera de estos días, `Dead Center` y `Designated Target I`) son `precision`.

### `data/stage-metadata.json`

Dueño: **Calibre**. Extraído el 17 dic 2026 del modal de detalle de `portal.acexr.com/profile/scores`. `count: 26`. La clave es el nombre exacto del stage.

| Campo | Significado |
|---|---|
| `description` | Texto oficial de AceXR |
| `creator` | Creador del stage |
| `gold_threshold` | Hit Factor del umbral Gold |
| `mandatory_reloads` | Recargas obligatorias |
| `uprange_start` | Inicio uprange |
| `image_url` | URL original en S3 (no se usa en el cliente) |
| `local_file` | Ruta de la captura. El sitio usa solo el basename contra `./images/` |
| `sample_attempt` | Intento de muestra del portal: `accuracy_pct`, `precision_pct`, `speed`, misses, penalties, ace, HF, tiempo |
| `coach_note` | Nota táctica de Calibre |

La clave `"The Pendulum (Best 4 of 5) "` conserva el espacio final del CSV. El cliente y el builder hacen match exacto y, si falla, `.trim()`.

### `data/stage-maps.json`

Geometría cenital. Índice: `stages[<challenge>]`. `_meta.omitted` explica los dos stages sin plano.

| Campo | Significado |
|---|---|
| `approximate` | `true` = plano estimado. Ausente o falso = plano oficial |
| `source_label` | Leyenda corta de la fuente |
| `source_url`, `cross_check` | Procedencia. El builder no los copia al payload |
| `units` | `yd` |
| `box_size_yd` | Lado de la caja de tiro, en yardas |
| `boxes[]` | `{ label, x_yd, y_yd }`. `x_yd` es el offset lateral (0 = línea central). `y_yd` es la distancia hacia adelante desde la caja |
| `targets[]` | `{ id, x_yd, y_yd, shape, size_label?, stop?, no_shoot? }`. `shape`: `round`, `rect`, `metric`, `popper`. `SP` = stop plate |
| `barriers[]` | Segmentos `{ x1_yd, y1_yd, x2_yd, y2_yd }` |
| `dist_min_yd`, `dist_max_yd` | Rango que se imprime en el pie |
| `note` | Aclaración (variantes Best 4 of 5) |

Coordenadas: yardas. `x_yd` lateral, positivo a la derecha del tirador. `y_yd` hacia los blancos.

### `data/stage-tips.json`

Consejos de instructor, uno por stage. Se enseñan en el desplegable «Cómo mejorar» de la ficha (Resultados y Plano). Índice: `stages[<challenge>]`.

| Campo | Significado |
|---|---|
| `_meta.periodo` | Fechas de los intentos en que se basa `datos`. Un stage puede llevar el suyo en `periodo` |
| `datos` | Lo que dicen los intentos: dónde se pierden puntos o tiempo |
| `plan` | Orden de tiro recomendado |
| `tecnica` | Lista de 2 a 4 consejos propios de ese stage |
| `practica` | Un ejercicio con un objetivo medible |

Un stage con plano necesita su consejo, y los blancos que cite (`T1`, `P2`…) tienen que existir en `stage-maps.json`: lo comprueban las pruebas. La leyenda «Cómo leer el plano» no se escribe a mano: sale de `shape`, `size_label`, `stop` y `no_shoot`.

### `data/acexr_daily.json`

Payload derivado. No es fuente de verdad. Lo genera el builder y lo consume `app.js`.

```json
{
  "updated_at": "ISO-8601",
  "latest_date": "AAAA-MM-DD",
  "days": [
    {
      "date": "AAAA-MM-DD",
      "best": [ { "challenge": "", "ace_score": 0, "hit_factor": 0, "time_s": 0, "points": 0, "shots": 0, "attempts": 0, "pb": false, "type": "speed", "avg_ace_score": 0, "hist_best_ace": 0, "pct_of_pb": 0, "level_vs_pb": "", "attempt_scores": [], "gold_threshold": 0, "creator": "", "description": "", "coach_note": "", "sample_accuracy_pct": 0, "sample_precision_pct": 0, "sample_speed": 0 } ],
      "status": null
    }
  ],
  "status_days": [],
  "stages": [ { "challenge": "", "type": "", "best_ace": 0, "median_ace_30d": 0, "best_ace_30d": 0, "last_ace": 0, "last_date": "", "days_played": 0, "days_played_30d": 0, "trend_30d": [] } ],
  "stage_maps": { "<challenge>": { } },
  "stage_tips": { "<challenge>": { "periodo": "", "datos": "", "plan": "", "tecnica": [], "practica": "" } },
  "stage_types_loaded": true,
  "weekly": { "file": "", "week": "", "summary": "" }
}
```

Por stage y día, `best` es el intento de mayor Ace Score. El builder añade medias del día, histórico deduplicado, `pct_of_pb`, `level_vs_pb`, hasta 30 `attempt_scores` en orden, metadatos del portal y la nota de Calibre.

`stages` guarda como mucho 15 stages (más días jugados en 30 días, luego recencia). La ventana de `days` es de unos 90 días. Este corte tiene 4 días y 15 filas de histórico; las 26 tarjetas siguen estando dentro de `days`.

`level_vs_pb` es personal, no un rango de AceXR:

| Nivel | Criterio |
|---|---|
| Referencia inicial | Ningún intento anterior a ese día |
| Pico (≥98% PB) | `pb` o ≥ 98 % del mejor histórico |
| Alto (90–97% PB) | 90–97 % |
| Sólido (80–89% PB) | 80–89 % |
| Base (<80% PB) | Por debajo del 80 % |

### Deduplicación de `stage_maps`

`stage-maps.json` es la geometría completa. El builder:

1. Compacta cada mapa: quita `source_url` y `cross_check`.
2. Indexa por nombre exacto y por nombre con `.trim()`.
3. Recorre solo los stages presentes en los días visibles.
4. Escribe **una** copia en `acexr_daily.stage_maps`, no una por día ni por tarjeta.

La página resuelve `stage_maps[challenge]` y, si no está, la clave recortada. Las variantes *Best 4 of 5* comparten el plano oficial de su classifier SCSA, pero cada una tiene su propia entrada.

El histórico de PB mezcla `daily-results.jsonl` con los CSV del portal. La clave de deduplicación es `scored_at` al minuto + stage + Ace Score, contando multiplicidades. Entre CSV se toma el máximo por clave, no la suma. Esos CSV no están en este repositorio: sin ellos se usa `data/history-baseline.json` (ver sección 7).

## 3. Escala oficial de Ace Score y Hit Factor

AceXR normaliza el Hit Factor al umbral Gold de ese stage. Gold es 100:

```
Ace Score = (Hit Factor / Gold_HF) × 100
```

`Gold_HF` es `gold_threshold` en los metadatos. La diferencia de redondeo frente al Ace Score del portal está en el orden de las centésimas. Ejemplo del 17 dic, V Crown (Right): HF 16,269 / Gold 9,13 × 100 ≈ 178,2, y el Ace Score registrado es 178,11.

El color y la insignia usan los siete rangos oficiales (verificados en `acexr.com/support/onboarding/` y en la tabla del portal):

| Rango | Ace Score | Hex oficial (punto) | Texto sobre fondo oscuro |
|---|---|---|---|
| Steel | 1–39 | `#0B1B42` | `#7FA2F5` |
| Bronze | 40–69 | `#BE7F42` | `#D99655` |
| Silver | 70–99 | `#808080` | `#B8C0CC` |
| Gold | 100–124 | `#FFCC00` | `#FFCC00` |
| Platinum | 125–149 | `#9C51B6` | `#C97CE6` |
| Diamond | 150–174 | `#2BFAFA` | `#2BFAFA` |
| Ace | 175+ | `#FF0D44` | `#FF3361` |

Un Ace Score de 0 o vacío no lleva rango (ejercicios de Skill Academy sin puntuación).

La insignia es una píldora. El **punto** se rellena con el hex oficial. Steel (`#0B1B42`) y Silver (`#808080`) llevan además un aro de 1 px en marfil para que el punto se lea sobre obsidiana; el relleno no cambia. El número y el nombre del rango usan la columna de texto oscuro, que es la variante de contraste de la Page (`textDark` en `aceScoreTier`). El tema de este sitio es solo oscuro.

La píldora **Gold** de la tarjeta es otra cosa: sale cuando el Hit Factor del mejor intento del día es mayor o igual que `gold_threshold`. El texto de la brecha es `+N,NN HF` o `faltan N,NN HF`.

## 4. Mini mapas cenitales (24 stages)

`StageMiniMap` dibuja un SVG `viewBox="0 0 320 185"` a escala uniforme. El origen de distancia (`y = 0`) es el borde frontal de la caja, abajo en el dibujo. Hay esquinas Neo Deco, guías horizontales (una por distancia distinta, rotuladas a la izquierda), línea central, caja o cajas de tiro con una flecha hacia los blancos, y una etiqueta de yardas por blanco colocada sin solapar blancos ni otras etiquetas.

Blanco redondo o popper: círculo. Métrico: rectángulo alto. Plato 18×24: rectángulo apaisado. Stop plate (`stop: true`, id `SP`): trazo más grueso en el segundo color de serie. No-shoot: trazo secundario y una diagonal.

### 11 planos oficiales

Medidas publicadas, sin `~`. Borde continuo. Cabecera `VISTA CENITAL · A ESCALA`. Pie, en mayúsculas por CSS: `PLANO OFICIAL · DISTANCIAS REALES EN YARDAS (<fuente>) · <rango>`. Si hay stop plate, se añade `SP = stop plate`.

| Stage | Fuente |
|---|---|
| 5 to Go (SC-101) | SCSA, Apéndice B (ed. 2026-03), contrastado con elkriverguns.com |
| Showdown (SC-102) | Igual. Dos cajas centradas en ±1,5 yd |
| Smoke & Hope (SC-103) | Igual |
| Smoke & Hope (Best 4 of 5) | El mismo plano oficial que SC-103 |
| Accelerator (SC-105) | Igual |
| The Pendulum (SC-106) | Igual |
| The Pendulum (Best 4 of 5) | El mismo plano oficial que SC-106 |
| Speed Option (SC-107) | Igual |
| Speed Option (Best 4 of 5) | El mismo plano oficial que SC-107 |
| Roundabout (SC-108) | Igual |
| Tim Herron Bill Drill | Un blanco métrico (headbox A) a 7 yd, según la descripción de AceXR |

Las distancias SCSA salen de pies ÷ 3. Los id `1`–`4` van de izquierda a derecha; `SP` es el stop plate.

### 13 planos aproximados

`approximate: true`. Distancias estimadas a partir de diagramas y de las capturas reales: no son cotas de un reglamento. Convenciones:

- toda cota lleva prefijo `~` (`~7 yd`, `~6.5 yd`);
- borde del SVG, guías, línea de la caja, línea central y barreras van **punteados**;
- cabecera `VISTA CENITAL · APROXIMADA`;
- pie `PLANO APROXIMADO · DISTANCIAS ESTIMADAS (<fuente>) · <rango>`.

| Stage | Origen de la estimación |
|---|---|
| Surely you can't be serious (24-06) | Diagrama USPSA 24-06 + foto AceXR |
| HI-Way Robbery (19-02) | USPSA 19-02 + foto AceXR |
| Both Sides Now #2 (99-16) | USPSA 99-16 + foto AceXR |
| V Crown (Right) | Diagrama SHOOT SIG V Crown + foto AceXR |
| Mozambique | Drill estándar + foto AceXR (un métrico a ~7 yd) |
| Trust Your Gut | Foto AceXR |
| Chasing Alpha | Foto AceXR |
| Evil Turkey | Foto AceXR |
| Rat's Nest | Foto AceXR, 6 puertos |
| Star's Revenge | Foto AceXR, 4 Texas Stars + rack |
| Rocky Hills | Foto AceXR |
| Dot In The Wind | Foto AceXR |
| Behind the Door | Foto AceXR, puerta + bahías |

Los tres clasificadores USPSA son 19-02, 24-06 y 99-16. V Crown es SHOOT SIG. Mozambique es el drill estándar. Los ocho custom restantes son Trust Your Gut, Chasing Alpha, Evil Turkey, Rat's Nest, Star's Revenge, Rocky Hills, Dot In The Wind y Behind the Door.

### Sin mapa

`Target Identification` y `Accuracy` no tienen plano. Son campos libres de Skill Academy: en este corte salen a 0 puntos y no tienen una disposición fija de blancos. Siguen teniendo foto real. `_meta.omitted` en `stage-maps.json` lo deja escrito.

## 5. Catálogo visual y fotos reales

Tema oscuro, sobrio, mobile-first.

| Token | Valor | Uso |
|---|---|---|
| Fondo | `#090a0d` | Página |
| Superficie | `#12141a` | Tarjetas |
| Tinta | `#f4f0e6` | Texto principal |
| Secundario | `#c4bdb0` | Etiquetas |
| Oro | `#e2c56d` | Filetes, esquinas, serie de los planos |
| Acento de stop plate | `#8fd6d2` | Segundo color de serie, solo en el plano |

Tipografía del sistema: serif (`ui-serif`, Palatino, Georgia) en títulos y Ace Score; sans del sistema en el resto. En iPhone eso es New York / SF, sin una fuente de red. Números en `tabular-nums`. Esquinas en L de 12 px, filete doble bajo la cabecera, sin radios grandes y sin emojis.

La página cabe en Safari de iPhone: `viewport-fit=cover`, `safe-area-inset`, controles de al menos 44 px, `font-size` 16 px en el `select` para que iOS no haga zoom, scroll horizontal solo en las tablas, e imágenes con `loading="lazy"` a partir de la tercera tarjeta.

### Fotos

Hay 26 archivos en `images/`, uno por stage de `stage-metadata.json`. El cliente une `basename(local_file)` con `./images/<basename>`. Las mayúsculas importan (`.JPG` frente a `.jpg`): Pages corre en Linux.

Las capturas se redimensionaron a un lado máximo de 1280 px (suficiente para una tarjeta a 3×). JPEG a calidad 80, progresivo. PNG con `pngquant` (calidad 68–88), porque el basename tiene que seguir siendo `.png`. Dos JPEG que crecían al recomprimir se dejaron en el original. El árbol pasa de unos 14,7 MB a unos 5,1 MB. No se cambió ningún nombre.

| Stage | Archivo | Plano |
|---|---|---|
| Tim Herron Bill Drill | `019a7d0a-4a28-7288-9a0c-7b3559029e26-1774375202819.png` | Oficial |
| Trust Your Gut | `019a7d09-a93e-72ad-8eb4-fe7924844147-1772985602540.JPG` | Aproximado |
| Mozambique | `019a7d0a-530b-70d9-b181-327142405f9a-1775836803557.jpg` | Aproximado |
| Roundabout (SC-108) | `019a7d09-cb2a-77b7-859e-8fabde05f9c4-1773606602676.jpg` | Oficial |
| Chasing Alpha | `019a7d0a-6105-72ef-b02b-34a073bb4f65-1772121604084.jpg` | Aproximado |
| HI-Way Robbery (19-02) | `019a7d0a-5f81-7012-8103-289c6781e53c-1772420402542.jpg` | Aproximado |
| Smoke & Hope (Best 4 of 5) | `08631ab5-4904-4d32-a3af-d5ba67a37998-1782243183853.jpg` | Oficial |
| Evil Turkey | `019abbd9-c1b5-728b-aa0d-6da27cd79bdc-1775327402923.jpg` | Aproximado |
| Accelerator (SC-105) | `08631ab5-4904-4d32-a3af-d5ba67a37998-1790271786744.png` | Oficial |
| Smoke & Hope (SC-103) | `019a7d09-cd96-74ad-ad5e-262a9ef54573-1773795603330.jpg` | Oficial |
| Showdown (SC-102) | `019a7d09-ce48-7338-a7fe-7fe611f60339-1773149402541.jpg` | Oficial |
| 5 to Go (SC-101) | `019a7d09-ceda-7489-869d-0e86fdd331a3-1773234003023.jpg` | Oficial |
| Speed Option (SC-107) | `019a7d09-cd09-712a-8176-002052648db6-1773147602646.jpg` | Oficial |
| The Pendulum (SC-106) | `019a7d09-cc5e-761e-8e61-1099d5957f14-1772159404736.jpg` | Oficial |
| Rat's Nest | `019a7d0a-1e90-70cd-908c-10425bcba4de-1774054805395.JPG` | Aproximado |
| Surely you can't be serious (24-06) | `019a7d0a-266a-719a-bfe1-f7a197361747-1772721002509.jpg` | Aproximado |
| Both Sides Now #2 (99-16) | `019a7d09-c67f-7652-a407-26869b6b29f1-1773630003157.jpg` | Aproximado |
| The Pendulum (Best 4 of 5) | `08631ab5-4904-4d32-a3af-d5ba67a37998-1790271976004.png` | Oficial |
| Speed Option (Best 4 of 5) | `08631ab5-4904-4d32-a3af-d5ba67a37998-1790272199340.png` | Oficial |
| Target Identification | `019a7d0a-478d-72da-9f89-76b33938ec0f-1774328402801.png` | Sin mapa |
| Accuracy | `019a7d0a-5864-7588-9733-f57d149683c9-1775624403493.JPG` | Sin mapa |
| V Crown (Right) | `019a7d0a-4418-710c-bf5d-bc37cb6ad6ab-1772213406415.JPG` | Aproximado |
| Star's Revenge | `019d721e-cb25-7063-bd60-81eb51d11c9c-1796749706624.png` | Aproximado |
| Rocky Hills | `019d721e-cb25-7063-bd60-81eb51d11c9c-1796749091038.png` | Aproximado |
| Dot In The Wind | `019a7d09-8325-7349-a867-fdcecc225fa7-1773280802678.jpg` | Aproximado |
| Behind the Door | `019d721e-cb25-7063-bd60-81eb51d11c9c-1796749261379.png` | Aproximado |

## 6. Métricas de rendimiento y estado físico

El día por defecto es `latest_date` del payload: **2026-12-17**. El selector lista los días con resultados, del más reciente al más antiguo (17, 16, 15 y 14 dic 2026).

Sobre el día elegido, la fila de KPIs muestra: stages jugados, mejor Ace Score (con el color de su rango), cuántos stages están en o por encima del Gold HF, PBs del día, media de los Ace Score positivos e intentos totales. Bajo «Sobre Gold» va la brecha media de Hit Factor frente al umbral.

Cada tarjeta, de mejor Ace a peor, lleva:

| Bloque | Qué es |
|---|---|
| Foto | Captura real. Si no hubiera archivo, un medidor del Ace Score contra Par 100 y el PB, más las barras de `attempt_scores` |
| Plano | `StageMiniMap` si el stage está en `stage_maps` |
| Ace Score · mejor hoy | Mejor intento del día, color e insignia de rango |
| Nivel vs PB | Escala personal, con barra del `% de tu PB` y marca de la media histórica |
| Media hoy / media histórica / PB | Medias del día y del histórico deduplicado |
| Hit Factor, tiempo, intentos · puntos | Del mejor intento. El tiempo añade la media del día |
| Umbral Gold (HF) | `gold_threshold` y la brecha (`+` o `faltan`) |
| Accuracy, Precision, Speed | Del `sample_attempt` de metadatos. Solo salen si ese intento es el mejor del día |
| Reglas | `Recargas obligatorias: N` si N > 0, `Inicio uprange` si aplica, `Creador: …` |
| Ver descripción y estrategia | Despliega la descripción oficial de AceXR y la `coach_note` de Calibre |

Un stage de velocidad en un día restringido se anota `Velocidad · en día de precisión`. No se bloquea ni se marca en rojo.

### Días de precisión

El aviso sigue el plan semanal: miércoles (pull pesado) y viernes (banca pesada), solo precisión. El resto, sin restricción. La regla completa, con RPE, dolor y sesión hecha, solo se aplica en la Page privada (ADR §4.6).

Más abajo, «AceXR · Histórico y tendencias» lista los 15 stages del payload, la tendencia de 30 días y los últimos días con stages y mejor Ace.

## 7. Despliegue y actualización

### GitHub Pages

Elige **una** fuente. Las dos a la vez no se combinan; Pages usa la que esté seleccionada en el repositorio.

**Rama (la vía directa, sin Actions)**

1. En GitHub: **Settings → Pages**.
2. **Build and deployment → Source:** *Deploy from a branch*.
3. **Branch:** `main`. **Folder:** `/ (root)`.
4. Guardar.

En uno o dos minutos el sitio queda en [https://jmvega-code.github.io/ACEXR/](https://jmvega-code.github.io/ACEXR/). `.nojekyll` evita que Jekyll oculte archivos. No hace falta un dominio propio.

**Actions (opcional)**

Si prefieres el workflow, en Pages cambia **Source** a *GitHub Actions*. `.github/workflows/pages.yml` se dispara en cada push a `main` (y a mano). Publica `index.html`, `styles.css`, `app.js`, `.nojekyll`, `README.md`, `data/`, `images/`, `docs/` y `scripts/`. La URL es la misma.

### Prueba local

Para verla basta con abrir `index.html` con doble clic: con `file://` los datos se leen de `data/acexr_local.js`, que genera el builder con `--local-out`. Para probarla como en Pages, con servidor:

```bash
python3 -m http.server 8765
```

Abre [http://127.0.0.1:8765/](http://127.0.0.1:8765/).

Para imitar el subpath de Pages:

```bash
mkdir -p /tmp/pages
ln -s "$(pwd)" /tmp/pages/ACEXR
python3 -m http.server 8765 --directory /tmp/pages
```

Abre [http://127.0.0.1:8765/ACEXR/](http://127.0.0.1:8765/ACEXR/).

### Regenerar `acexr_daily.json`

Tras una noche nueva de Calibre, con `daily-results.jsonl` ya actualizado en `data/`:

```bash
python3 scripts/build_acexr_page_data.py \
  --results data/daily-results.jsonl \
  --no-status \
  --types data/stage-types.json \
  --metadata data/stage-metadata.json \
  --maps data/stage-maps.json \
  --weekly data/weekly-stats \
  --history \
  --out data/acexr_daily.json \
  --local-out data/acexr_local.js
```

Sin CSV, el histórico anterior al 14 dic sale de `data/history-baseline.json`: un resumen por stage (intentos, suma y mejor Ace Score) deducido del payload del 17 dic. Solo cubre los stages jugados del 14 al 17. Un stage sin CSV ni línea base sale como «Histórico incompleto» y no se le atribuyen PBs que Calibre no haya marcado. Si se pasan los `scores-*.csv` del portal en `--history`, los stages que estén en ellos usan el CSV.

El JSON no tiene límite de tamaño. Para el slot de la Page hay que añadir `--max-bytes 55000`, que recorta días antiguos.

Las filas sin Stage del portal son totales de match (Steel Challenge, Christmas 2026). Llevan `match_total: true`, tienen su tarjeta y no cuentan como stage ni en la media.

Tests: `python3 -m unittest discover tests`.

Las fotos no pasan por el builder: un stage nuevo necesita su entrada en `stage-metadata.json` y el archivo en `images/` con el mismo basename.

No hay secretos, ni `.env`, ni credenciales del portal en este repositorio.

## Arc

La app de entrenos tiene su propia web, <https://jmvega-code.github.io/arc/>, y su propio repo. `arc/index.html` solo redirige.
