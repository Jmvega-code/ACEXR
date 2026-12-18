# ADR — Obsidian Arc: sección "AceXR · Daily challenges"

- **Estado:** Aceptado
- **Fecha:** 2026-12-14
- **Autor:** Forja · CTO
- **Aprobación:** Juan, 14 dic 2026 («Hacedlo ya»; corte semanal lun–dom con resumen el lunes ~7:15 AM PT: «Sí, me vale»), transmitido por Pulso.
- **Ámbito:** solo la sección de Drills de la Page "Obsidian Arc — Seguimiento Diario". El programa de fuerza (plan de sesión, ejercicios, RPE del programa, export markdown de la sesión) no cambia.

## 1. Contexto

La sección "Drills" de la Page era un plan semanal de drills de Calibre (`WEEK_PLAN`) con un registro manual guardado en el navegador (`localStorage`, clave `obsidian-arc-drill-history-v1`) y un campo local "Fatiga/RPE del día".

Problemas:
- Los datos solo vivían en un navegador: ni Calibre, ni Pulso ni Nexo podían leerlos.
- Duplicaba el RPE que Juan ya reporta a Pulso en cada sesión (dos fuentes de verdad).
- Juan ya no sigue un plan de drills por día: ahora sus drills son los daily challenges de AceXR.

## 2. Decisión

1. Los "drills" pasan a ser los resultados de AceXR. La Page muestra lo jugado, no un plan.
2. Cada dato tiene **un único dueño y un único archivo** (JSONL) en el ordenador compartido (`/workspace/vega-shared/`). Nadie reenvía datos a mano.
3. La Page no puede leer archivos del box: se alimenta de **un slot de datos de rutina** (`acexr_daily`) que rellena un script de construcción (`build_acexr_page_data.py`) + `SetPageData`.
4. Se elimina de la Page: plan de drills, registro manual, `localStorage` de drills y el campo de fatiga/RPE solo-navegador.
5. Aviso de Pulso como **nota de coaching** (no bloqueo) junto a los challenges del día.

## 3. Flujo

```
AceXR (cuenta de Juan, /profile/scores)
   │  Calibre se conecta a diario (~11:30 PM PT). Sin integración directa con AceXR.
   ▼
/workspace/vega-shared/acexr/daily-results.jsonl ──┐
/workspace/vega-shared/training/daily-status.jsonl ─┼─► build_acexr_page_data.py ─► acexr_daily.json ─► SetPageData ─► Page (slot acexr_daily)
/workspace/vega-shared/acexr/stage-types.json ──────┘
   │
   └─► Nexo (rutina "Estadísticas semanales AceXR", lunes ~7:15 AM PT)
          ├─► /workspace/vega-shared/acexr/weekly-stats/<YYYY>-W<ww>.md
          ├─► Vega Brain: wiki/work/acexr-daily-challenges.md + entrada en log.md
          └─► Calibre lo recoge a las ~8:00 AM PT del lunes
```

## 4. Contrato de datos

| Archivo | Dueño | Escribe | Contenido |
|---|---|---|---|
| `/workspace/vega-shared/acexr/daily-results.jsonl` | **Calibre** | Cada noche ~11:30 PM PT | Una línea por **intento** |
| `/workspace/vega-shared/training/daily-status.jsonl` | **Pulso** | Tras cada check-in | Una línea por **día** (única fuente de RPE y dolor) |
| `/workspace/vega-shared/acexr/stage-types.json` | **Calibre** | Cuando cambie la clasificación | Stage → `speed` / `precision` |
| `/workspace/vega-shared/acexr/weekly-stats/<YYYY>-W<ww>.md` | **Nexo** | Lunes ~7:15 AM PT | Estadísticas semanales |
| `/workspace/vega-shared/obsidian-arc/acexr_daily.json` + la Page | **Forja** | Al ejecutar el builder | Slot derivado (no es fuente de verdad) |

### 4.1 daily-results.jsonl (Calibre)
Campos: `date` (AAAA-MM-DD, PT), `challenge` (nombre del Stage de AceXR, o `"none"` en un día sin nada), `series`, `metric` (`"ace_score"`), `value` (Ace Score, mayor es mejor), `hit_factor` (mayor es mejor), `time_s` (menor es mejor), `points`, `shots`, `scored_at`, `attempt`, `attempts`, `pb` (bool: supera el mejor Ace Score histórico de ese stage), `daily_challenge_identified` (bool), `notes`, `source_url`, `recorded_by`.
Calibre **ya no escribe `rpe`**; si apareciera, el builder lo ignora.

### 4.2 daily-status.jsonl (Pulso)
Campos: `date`, `session` (`heavy_squat | light_bench_run | heavy_pull | run | heavy_bench | light_legs_run | rest | skipped`), `rpe` (1–10, decimales permitidos, o `null`), `pain` (0–10 o `null`). Sin datos de Health.

### 4.3 stage-types.json (Calibre)
Forma: `{"_note": "...", "stages": {"<Stage>": "speed" | "precision"}}`. Se lee la clave `stages`.
Regla de Calibre: **un stage que no aparece cuenta como `speed`** (AceXR puntúa por hit factor). Hoy solo *Dead Center* y *Designated Target I* son `precision`.
La clasificación es **criterio del coach (Calibre)**, no un dato que reporte AceXR.

### 4.4 Estadísticas semanales (Nexo)
- Semana **lunes–domingo**, corte **domingo 23:59 PT**.
- Rutina "Estadísticas semanales AceXR": lunes ~7:15 AM PT (primera ejecución 21 dic 2026), antes del briefing de las 7:35.
- Estadísticas: tendencia por challenge, mejores marcas de la semana y PB, días hechos vs. saltados, relación con RPE, mediana vs. mejor marca (consistencia).
- Salida: `weekly-stats/<YYYY>-W<ww>.md` en el box, y en Vega Brain `wiki/work/acexr-daily-challenges.md` (tabla semanal + sección por semana, enlazada desde marksmanship.md) y entrada en `log.md`. Los datos crudos se quedan en el JSONL, no en el vault.
- Calibre recoge las estadísticas el lunes ~8:00 AM PT en vez de rehacerlas.

### 4.5 Slot de la Page `acexr_daily` (Forja)
```json
{
  "updated_at": "ISO-8601",
  "latest_date": "AAAA-MM-DD o vacío",
  "days": [ { "date": "AAAA-MM-DD", "best": [ { "challenge": "", "series": "", "ace_score": 0, "hit_factor": 0, "time_s": 0, "points": 0, "shots": 0, "attempts": 0, "pb": false, "type": "speed|precision", "daily_challenge_identified": false } ], "status": { "session": "", "rpe": 0, "pain": 0 } } ],
  "status_days": [ { "date": "", "session": "", "rpe": 0, "pain": 0 } ],
  "stages": [ { "challenge": "", "type": "", "best_ace": 0, "median_ace_30d": 0, "last_ace": 0, "last_date": "", "days_played": 0, "trend_30d": [ { "date": "", "ace": 0 } ] } ],
  "stage_types_loaded": true,
  "weekly": { "file": "", "week": "", "summary": "" } ,
  "sources": { "results": "", "status": "", "stage_types": "" }
}
```
- Ventana: ~90 días de `days`, top ~15 stages (por días jugados en 30 días y recencia). Tamaño objetivo < 55 KB (límite del slot 64 KB).
- Mejor intento por stage y día = mayor Ace Score. Mediana de 30 días calculada sobre los mejores diarios.
- `status` se une por fecha con daily-status.jsonl; `null` si Pulso no tiene ese día.
- `weekly` lleva cadenas vacías (`file: ""`) mientras no exista ningún archivo de Nexo; `latest_date` es `""` si aún no hay resultados.
- Regenerar: `python3 /workspace/vega-shared/obsidian-arc/build_acexr_page_data.py --stdout` y pasar la salida a `SetPageData` (canvas 5823fd02-afba-411c-92f9-81ce73a01801, slot `acexr_daily`).

### 4.6 Regla del aviso (Pulso, orden final 14 dic 2026; redacción de Calibre)
Se evalúa para el **día mostrado** en la Page (hoy, o el último día con resultados), en este orden:
1. Si ese día `pain > 3` **o** `rpe >= 9` → solo precisión. Aplica también en días `rest` y `skipped`.
2. Si no, si es **miércoles o viernes** y la sesión hecha fue `heavy_pull` o `heavy_bench` → nada de velocidad. No aplica si el día es `rest` o `skipped`.
3. En el resto, sin restricción.

Sin línea de Pulso para ese día (decisión de Forja): la regla 2 usa el plan semanal (miércoles = pull pesado, viernes = banca pesada) y el aviso dice «según el plan» porque no está confirmado. La regla 1 necesita datos, así que no aplica sin línea de Pulso.

Texto (Calibre): «Hoy solo precisión. Juega los stages que quieras, pero lentos y buscando todo A, sin mirar el tiempo» (si el día mostrado no es hoy: «Solo precisión el <día>.»), más el motivo. Se muestra como **nota de coaching**, sin bloquear ni marcar en rojo; un stage de velocidad jugado ese día se anota con suavidad («Velocidad · en día de precisión»). Siempre: «Mejor antes de entrenar o ~2 h después».
La regla vive solo en la Page; el builder no la calcula.

## 5. Alternativas descartadas
- **Integración directa con la API/web de AceXR:** no hay API pública; duplicaría el trabajo de Calibre y obligaría a gestionar credenciales/sesión en otro sitio. Calibre ya hace de "API" diaria.
- **localStorage en la Page:** datos atrapados en un navegador, invisibles para los bots, se pierden al cambiar de dispositivo.
- **RPE dentro de los resultados de AceXR:** dos fuentes de RPE. Pulso es la única fuente de RPE/dolor.
- **Plan de drills por día (WEEK_PLAN):** Juan ya no lo sigue; los daily challenges lo sustituyen.

## 6. Consecuencias
- (+) Una sola fuente de verdad por dato; la Page y Nexo leen lo mismo.
- (+) La Page deja de depender del navegador.
- (−) La Page solo se actualiza cuando se ejecuta el builder + `SetPageData` (hoy, manual o desde una rutina de Forja; pendiente automatizar tras la escritura nocturna de Calibre).
- (−) La clasificación speed/precision es subjetiva y puede cambiar.
- El export markdown diario de la Page sustituye el bloque de drills por un resumen corto de los mejores intentos de AceXR del día.

## 7. Pendiente
- **Identificación de daily challenges:** Calibre aún no ha confirmado cómo marca AceXR el challenge del día (`daily_challenge_identified`). La Page muestra lo jugado y no afirma "un challenge al día".
- **stage-types.json:** existe (14 dic), clasificación inicial de Calibre; revisar cuando aparezcan stages nuevos.
- **Automatizar el refresco del slot** (rutina tras ~11:30 PM PT que ejecute el builder y `SetPageData`), si Juan lo quiere.
- Primera escritura real de daily-results.jsonl: noche del 14 dic 2026.

## 8. Registro
- 2026-12-14 — Orden final de reglas del aviso de Pulso (dolor/RPE primero, también en rest/skipped; pull/banca pesada solo miércoles/viernes; fallback «según el plan» sin línea de Pulso). Page actualizada.
- 2026-12-14 — ADR creado (Forja). Incorpora: forma real de stage-types.json (clave `stages`, no listado = speed), texto de Calibre para días restringidos, eliminación de `rpe` en resultados, rutina semanal de Nexo.
- 2026-12-16 — Juan pidió quitar los drills y ver solo los de hoy. La pestaña **Sesión** muestra solo los resultados de AceXR de hoy y el aviso de hoy (evaluado para hoy, sin volver a ayer); si hoy aún no está registrado, un texto corto remite a Histórico. La tabla por stage de 30 días, la tendencia, los últimos 10 días, el resumen semanal de Nexo y el pie de fuentes pasan a una sección nueva **«AceXR · Histórico y tendencias»** en la pestaña **Histórico**.
- 2026-12-16 — Juan pidió la parte de drills «algo más visual, tal vez con un esquema o imagen del drill» y «las stats al lado como nivel y puntuación media». La tabla de hoy de la sección **AceXR · Daily challenges** (pestaña Sesión) pasa a ser una tarjeta por stage: a la izquierda un esquema SVG orientativo (Bill Drill, Mozambique, Steel Challenge con 5 placas y stop plate, precisión con diana, genérico multi-silueta; no a escala, sin distancias inventadas) y a la derecha las stats. El aviso de Pulso y «Mejor antes de entrenar o ~2 h después» siguen arriba.
- 2026-12-16 — El builder añade a cada `days[i].best` stats reales: `avg_ace_score`, `avg_time_s`, `hist_best_ace`, `hist_avg_ace`, `hist_attempts`, `hist_prior_attempts`, `pct_of_pb` y `level_vs_pb`. El histórico combina daily-results.jsonl con los exports del portal `/workspace/acexr/scores-2026-12-14.csv` y `scores-2026-12-15.csv` (este último incluye el 14 dic), deduplicados por scored_at al minuto + stage + Ace Score contando multiplicidades; entre CSV se toma el máximo por clave. Ni el CSV ni el JSONL traen nivel oficial de AceXR (`rank` siempre null), así que «Nivel vs PB» es un nivel personal frente al PB de Juan: Referencia inicial (sin intentos anteriores a ese día), Pico (≥98 % PB o pb), Alto (90–97 %), Sólido (80–89 %), Base (<80 %). JSON del slot: ~15,7 KB (< 65.536). Copias previas en /workspace/acexr-visual/*.bak.
- 2026-12-17 — Juan no veía las tarjetas porque hoy (17 dic) aún no hay registro de AceXR y eligió «Añadir selector de día (Hoy / últimos días) en Sesión»: la sección AceXR · Daily challenges tiene un selector «Día a mostrar» (Hoy + días registrados, del más reciente al más antiguo) que cambia las tarjetas visuales; el aviso de precisión sigue evaluado siempre para hoy, y las tarjetas de un día pasado usan la regla de ese día para la marca «Velocidad · en día de precisión».
- 2026-12-17 — Juan dijo que los esquemas SVG «no se corresponden con los drills reales» y eligió usar miniaturas reales si las hay y, si no, gráfica real. Calibre confirmó que el portal tiene imágenes reales de stages (modal de detalle de /profile/scores) y guardó 4 en /workspace/vega-shared/acexr/stage-images/. Se subieron como assets de la Page y se creó /workspace/vega-shared/acexr/stage-images.json (stage → asset_ref, image_url, local_file). El builder añade image_ref y attempt_scores (intentos reales del día en orden, máx. 30) a cada days[i].best. En las tarjetas se eliminaron todos los esquemas SVG genéricos: a la izquierda va la imagen real del stage si existe; si no, un medidor del mejor Ace Score del día frente a Par 100 y al PB, más barras de los intentos reales del día. Pendiente: imágenes de los demás stages jugados (Calibre) para sustituir el medidor.
- 2026-12-17 — Integración de `/workspace/vega-shared/acexr/stage-metadata.json` (21 stages del 14–16 dic, descripciones oficiales, `gold_threshold` en Hit Factor, reglas del stage, métricas `Accuracy`/`Precision`/`Speed` del portal y `coach_note` tácticas de Calibre) en `build_acexr_page_data.py` (matching exacto + fallback `.strip()` para claves con espacio final como `"The Pendulum (Best 4 of 5) "`). Las 21 imágenes locales tenían 21 SHA-256 únicos; la Page ya tenía 6 assets (logo + 4 stages + 1 asset histórico previo), dejando 14 huecos hasta el límite de 20 assets por Page. Se subieron 14 imágenes nuevas sin recomprimir (18 stages con foto real declarados como literales estáticos `<Image src="asset:..." />` para compatibilidad iOS) y 3 stages quedaron con respaldo `RealDataVisual` (`Speed Option (Best 4 of 5)` por límite de 20 assets, y `Target Identification` y `Accuracy` con puntuación 0). En `DrillCard` se añadió insignia `Gold` (`hit_factor >= gold_threshold`), stat `Umbral Gold (HF)` con diferencia real en HF, fila compacta `Accuracy`/`Precision`/`Speed`, metadatos de reglas/creador y desplegable limpio «Ver descripción y estrategia».
- 2026-12-17 — Juan pidió «un mini mapa del stage con el target/targets y la distancia al punto de tiro». Regla: cero medidas inventadas; solo stages con cotas verificadas. Se creó `/workspace/vega-shared/acexr/stage-maps.json` (indexado por el nombre exacto de `challenge`, con `_meta.omitted` explicando cada stage sin mapa). Fuentes: dimensiones SCSA del Apéndice B de las reglas (ed. 2026-03), tomadas de los datos de steelchallengestages.com y contrastadas una a una con las tablas de elkriverguns.com (coinciden en distancia, offset lateral, tamaño y stop plate en los 7 stages). Unidades en yardas (`x_yd` lateral, 0 = línea central; `y_yd` = distancia oficial «desde la caja», pies ÷ 3). Cada mapa lleva `source_label`, `source_url`, `boxes`, `targets` (id 1..4 de izquierda a derecha, `SP` = stop plate, `shape`, `size_label`) y `dist_min_yd`/`dist_max_yd`. Con mapa: 5 to Go (SC-101), Showdown (SC-102, 2 cajas centradas en ±1,5 yd), Smoke & Hope (SC-103) y su Best 4 of 5, Accelerator (SC-105), The Pendulum (SC-106) y su Best 4 of 5, Speed Option (SC-107) y su Best 4 of 5, Roundabout (SC-108), y Tim Herron Bill Drill (1 blanco métrico a 7 yd según la descripción de AceXR). Sin mapa: los 3 clasificadores USPSA — HI-Way Robbery (19-02) (el diagrama oficial no acota todas las posiciones laterales de muros y blancos laterales), Both Sides Now #2 (99-16) (diagrama en perspectiva sin todas las cotas laterales ni la de la barricada) y Surely you can't be serious (24-06) (diagrama de clasificador candidato con cotas relativas y sin distancia absoluta de los blancos al tirador) — y los 7 custom sin cotas publicadas (Trust Your Gut, Mozambique, Chasing Alpha, Evil Turkey, Rat's Nest, Target Identification, Accuracy). El builder carga `stage-maps.json` (match exacto + fallback `.strip()`) y adjunta `stage_map` compacto (sin `source_url` ni `cross_check`) a cada `days[].best`; JSON del slot: 43.464 bytes (< 55.000 del builder y < 65.536 del slot). En la Page, el componente nuevo `StageMiniMap({ map, challenge })` dibuja un SVG cenital `0 0 320 185` a escala uniforme con tokens de `useGrokTheme()`, esquinas Neo Deco como `RealDataVisual`, líneas guía horizontales por cada distancia distinta (rotuladas en yardas a la izquierda), línea central, caja(s) de tiro abajo con flecha sutil, blancos en su posición real (círculo = plato redondo, rectángulo = 18×24″ o métrico; SP en `categorical[1]`), etiqueta de distancia en yardas por blanco colocada sin solapar blancos ni otras etiquetas, y pie «PLANO OFICIAL · DISTANCIAS REALES EN YARDAS (fuente) · rango». Va en la columna izquierda de `DrillCard`, debajo de `StageImage` o de `RealDataVisual`, solo si `best.stage_map` existe. Los 18 literales `<Image src="asset:..." />` no se tocaron. Copias previas en `/workspace/dev14-stage-maps/*.before.*`.
- 2026-12-17 — Rotación de assets para los 5 stages nuevos del 17 dic (V Crown (Right), Star's Revenge, Rocky Hills, Dot In The Wind, Behind the Door), cuyas fotos y metadatos guardó Calibre (`stage-metadata.json`, `count: 26`). La Page estaba en 20/20 assets, así que se sobrescribieron por nombre 5 assets existentes con `WriteCanvasAsset`, sin redimensionar ni recomprimir: `stage-the-pendulum-best-4-of-5.png` ← Star's Revenge (PNG 1298x703), `stage-smoke-and-hope-best-4-of-5.jpg` ← Dot In The Wind (JPEG 1026x613), `stage-surely-you-cant-be-serious-24-06.jpg` ← V Crown (Right) (JPEG 1912x1077), `stage-rats-nest.jpg` ← Rocky Hills (PNG 1298x703) y `stage-both-sides-now-2-99-16.jpg` ← Behind the Door (PNG 1298x703). Solo había un hueco PNG libre, así que dos PNG quedaron bajo nombres `.jpg`; `WriteCanvasAsset` detectó el contenido y devolvió `content_type: image/png` con las dimensiones correctas. Las variantes Best 4 of 5 reutilizan la foto de su SC base sin pérdida visual: Smoke & Hope (Best 4 of 5) → `stage-smoke-and-hope-sc-103.jpg`, The Pendulum (Best 4 of 5) → `stage-the-pendulum-sc-106.jpg`, y Speed Option (Best 4 of 5), que no tenía foto, → `stage-speed-option-sc-107.jpg`. Rat's Nest, Surely you can't be serious (24-06) y Both Sides Now #2 (99-16) (solo jugados el 14 dic) salieron de `stage-images.json` y de `STAGE_ASSET_BY_NAME`, así que muestran `RealDataVisual` en vez de una foto ajena. No se tocaron el logo, los 7 SC jugados el 17 dic ni Tim Herron Bill Drill. Mini mapas: ninguna de las 5 entradas nuevas trae distancias ni cotas (Star's Revenge, Rocky Hills y Behind the Door ni siquiera tienen descripción), así que `stage-maps.json` no cambia. `build_acexr_page_data.py` no necesitó cambios: `acexr_daily.json` quedó en 59.658 bytes (< 62.000 y < 65.536 del slot). En la Page se actualizaron `STAGE_ASSET_BY_NAME` y las proporciones `ratio` de los 5 literales `<Image src="asset:...">` estáticos (regla iOS). `EditCanvas` compiló y publicó sin errores, y `SetPageData` publicó el slot `acexr_daily` (18:16 PT). Por debajo de Gold el 17 dic: solo Behind the Door (HF 5,81 vs Gold 5,90); Speed Option (Best 4 of 5) (HF 4,77 vs 5,05) es del 14 dic. Copias previas en `/workspace/dev16-rotation/*.before.*` y `canvas_before.tsx`.

## 2026-12-17 — Colores oficiales de Ace Score, mini mapas aproximados y deduplicación de `stage_maps`

- **Colores oficiales de Ace Score (verificados)**:
  - Umbrales verificados en `https://acexr.com/support/onboarding/` y función `Lje` / tabla `Mje` del bundle público de `portal.acexr.com`:
    - Steel (`1–39`): `#0B1B42`
    - Bronze (`40–69`): `#BE7F42`
    - Silver (`70–99`): `#808080`
    - Gold (`100–124`): `#FFCC00`
    - Platinum (`125–149`): `#9C51B6`
    - Diamond (`150–174`): `#2BFAFA`
    - Ace (`175+`): `#FF0D44`
  - Aplicados en `DrillCard` al número de Ace Score y a una insignia de tier con punto en el hex oficial y variante de texto de alto contraste para modo oscuro y claro.
- **Mini mapas aproximados (`approximate: true`)**:
  - Se mantienen intactos los **11 planos oficiales** (SCSA `SC-101` a `SC-108` + variantes *Best 4 of 5* y `Tim Herron Bill Drill`).
  - Se añaden **13 planos aproximados** en `/workspace/vega-shared/acexr/stage-maps.json` (3 clasificadores USPSA `19-02`, `99-16`, `24-06`, `V Crown (Right)` con diagrama oficial SHOOT SIG V Crown y 9 stages custom a partir de las capturas reales en `/workspace/vega-shared/acexr/stage-images/`). Quedan fuera los 2 ejercicios libres de Skill Academy (`Target Identification`, `Accuracy`).
  - `StageMiniMap` diferencia visualmente `approximate: true` con borde y guías punteadas, prefijo `~` en todas las cotas en yardas, cabecera `VISTA CENITAL · APROXIMADA` y pie explícito `PLANO APROXIMADO · DISTANCIAS ESTIMADAS (...)`.
- **Optimización de `acexr_daily.json` (< 65.536 bytes)**:
  - `build_acexr_page_data.py` guarda ahora `stage_maps` una sola vez en el nivel superior del JSON (solo los stages presentes en los días visibles, sin duplicar por día) y escribe JSON compacto (`separators=(",", ":")`).
  - `DrillCard` resuelve `acx?.stage_maps?.[b.challenge] ?? b.stage_map ?? null`.
