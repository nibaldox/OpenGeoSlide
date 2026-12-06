# AG · Exploración (X52-X55): agua (piezométricas por material, grillas, B̄, desembalse rápido, φᵇ)

Bloque B2 = AG del plan de paridad con Slide2 / SLOPE/W (`.hermes/plans/2026-12-02_163607-paridad-slope.md`). Objetivo:
cerrar las brechas de **presión de poros** (hoy ~3/8 frente a la ficha técnica de Slide2) y de **desembalse rápido**
(hoy 0/4), en el formato `.ogs.json` **v0.10**. Esta ronda es **solo lectura**: cada explorador entrega **un archivo de
hallazgos** y nada más.

## Contexto común

- Repo: `~/archivos/opengeoslide`. El bloque parte del **candidato a release `30805243`** (rama `m2-integracion`,
  worktree `~/archivos/opengeoslide-wt/m2-int`, formato **v0.9 sin publicar**: probabilidad M2, muros MB y el rol
  `rigid_wall`). `main` sigue en `v0.7.0` (formato v0.8). Motor Rust en `crates/ogs-core`, CLI `crates/ogs-cli`
  (`ogs analyze <archivo>`), WASM `crates/ogs-wasm`, wheel `crates/ogs-py`, web `apps/web` (React/Vite, motor en un Web
  Worker). Esquemas en `schema/ogs-0.*.schema.json`; formato en `docs/formato-ogs-json.md`; límites en
  `docs/limitaciones.md` (§«Agua embalsada con `ru`: sin oráculo» y §«Sin desembalse rápido, y el sismo no actúa sobre
  el agua»); hoja de ruta en `docs/propuesta.md` §6 y §7 (el flujo FE queda **fuera de alcance**: se interopera
  importando su resultado).
- **El agua hoy:** `water.unit_weight` y **una** `water.piezometric_line` global; `ru` por material (con precedencia
  sobre la piezométrica en ese material); `unit_weight_sat`; agua embalsada automática sobre el terreno
  (`crates/ogs-core/src/water.rs`, `ponded_terms`); agua en la grieta de tracción (`crack.rs`); y, en v0.9, el nivel de
  la piezométrica como variable aleatoria de M2 (`$defs/prob_target` del esquema 0.9, `crates/ogs-core/src/prob/`).
- **No edites nada dentro de `~/archivos/opengeoslide` ni de `~/archivos/opengeoslide-wt/`.** Si necesitas compilar o
  instrumentar, crea un worktree desechable **en el scratch** (el disco del repo es NTFS y se queda sin registros del
  `$MFT` con muchos worktrees): `git -C ~/archivos/opengeoslide worktree add --detach $TMPDIR/ag-x/<tu ID>-wt 30805243`
  con `CARGO_TARGET_DIR=$TMPDIR/ag-x/<tu ID>-target`, y al terminar
  `git -C ~/archivos/opengeoslide worktree remove --force $TMPDIR/ag-x/<tu ID>-wt`.
- CLI compilado del candidato: `~/archivos/opengeoslide-wt/_coord-bin/cand-30805243/ogs` (si aún no existe, espera unos
  minutos o usa `~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs`: la física del agua es la misma).
- Oráculo: `$TMPDIR/oracle-venv/bin/python` (cslope 0.1.0, xslope 1.1.0, shapely, numpy, scipy). Fuente de cSlope en
  `$TMPDIR/cslope-src` (commit `0f07e7a`); casos publicados en
  `$TMPDIR/cslope-src/packages/website/src/content/generated/verification.json`; tipos en
  `$TMPDIR/oracle-venv/lib/python3.13/site-packages/cslope/__init__.pyi`. xslope está en el mismo venv
  (`site-packages/xslope`). Convertidor `.ogs.json` → cSlope: `verification/harness/to_cslope.py` (`ogs_to_cslope`).
- **Ejemplos de Slide2 9.045** (extraídos del instalador del usuario): `~/Documentos/OpenGeoSlide/referencias/slide2-9.045/Example_Files/`
  — `Slope_Stability_Verification/*.slim` (258), `Groundwater_Verification/*.slim` (36), `Tutorials/`. Cada `.slim` es un
  ZIP con el modelo en texto (`*.sli`, secciones `clave: valor`; `water:` da el modo de agua), una miniatura sin
  resultados y, en los de agua, el modelo de flujo (`*.slw`). **Son material con copyright de Rocscience:** úsalos solo
  para identificar qué problema usa qué opción de agua y para leer sus entradas exactas. No copies archivos ni texto de
  los `.sli` a tu entregable más allá de nombres de claves y cifras puntuales; los casos que se versionen citarán la
  **fuente original publicada**, y las cifras de referencia saldrán del **manual público de verificación** (índice:
  `https://static.rocscience.cloud/assets/verification-and-theory/Slide2/Slide_SlopeStabilityVerification_Index_by_File.pdf`;
  descarga con `curl -L` y extrae con `pdftotext -layout`) o de la publicación original.
- `TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch`. Antepón `env -u PYTHONPATH -u PYTHONHOME` a todo
  comando de Python (si no, numpy falla al importar sin avisar).
- Comandos en primer plano, uno a la vez, cada uno con `timeout`. Nada en segundo plano.
- Las rutas en tu archivo se escriben como `~/archivos/…`, `$TMPDIR/…` o relativas al repo, nunca con el home absoluto.

## Forma del entregable

- Un solo archivo: `$TMPDIR/ag-coord/exploracion/<ID>.md`. **Escribe primero el esqueleto con todos los títulos** y
  completa cada sección apenas tengas sus datos: si te cortan, lo escrito sirve.
- Cada afirmación lleva **[verificado]** (comando y salida, o URL y cita textual) o **[inferido]**. Una fórmula conocida
  solo por una fuente secundaria o por OCR queda **[inferido]** y no puede volverse texto normativo.
- Termina con «Recomendaciones para el contrato» (reglas normativas propuestas, cada una con su fuente) y «Preguntas
  abiertas para el usuario» (como mucho tres, cada una con la opción recomendada primero y una línea de por qué).
- Idioma: español latinoamericano neutro. Identificadores y códigos en inglés.
- Si dos fuentes se contradicen, no elijas: cita las dos y márcalo.
- Presupuesto: unas 120 iteraciones. Al terminar, responde con un resumen de 10 líneas como máximo y la ruta del archivo.

## Temas

### X52 · Oráculos y casos publicados de agua

1. En `$TMPDIR/cslope-src` (Rust y TS) y en el `.pyi`: qué opciones de agua y presión de poros existen. Busca
   piezométricas por material, grillas de presión, B̄ (`bbar`, `bBar`, `excess`), desembalse rápido (`drawdown`,
   `rapid`), resistencia no saturada (`phib`, `phi_b`, `suction`), Hu y superficies freáticas. Para cada una: nombres de
   campos, convenciones (presión, carga o carga total; interpolación; qué pasa fuera de los datos), rarezas. Cita archivo
   y línea.
2. Lo mismo en xslope 1.1.0 (`site-packages/xslope`): desembalse rápido, piezométricas por material, φᵇ, grillas.
3. Casos publicados por capacidad:
   - el corpus de cSlope (`verification.json`): busca B̄ (incluidos V104b-d), desembalse, grillas y piezométricas por
     material; y los motivos de exclusión o retención por agua en el candidato (`verification/pending/INDEX.md`,
     `verification/pending/*/HOLD.json`, `verification/pending/*/INDEX.md`);
   - los ejemplos de xslope;
   - **los problemas de verificación de Slide2**: recorre los 294 `.sli` con un script (lee el ZIP con `zipfile`, no lo
     extraigas en el repo) y arma una tabla problema → modo de agua (`water:`) y claves de desembalse, B̄, grilla, Hu,
     piezométrica por material y succión. Cruza cada problema con su ficha en el manual público (geometría, fuente
     original, FS de referencia);
   - ejemplos de SLOPE/W (desembalse por etapas, B̄) y de Duncan, Wright y Brandon (2014), *Soil Strength and Slope
     Stability*, 2.ª ed. (Walter Bouldin, Pumped Storage Project Dam de Duncan, Wright y Wong 1990, otros).
4. Corre el oráculo en al menos 4 filas representativas (una por capacidad que soporte), con el tiempo de cada una.
5. Entrega la tabla «check candidato | capacidad | fuente original | modelo base | referencia | cifra del oráculo |
   convertible a v0.9 o qué falta», y el número de checks que desbloquea cada capacidad.

### X53 · Métodos desde la fuente primaria

1. **Desembalse rápido.** USACE EM 1110-2-1902 (2003), apéndice G (2 etapas); Duncan, Wright y Wong (1990), *Slope
   stability during rapid drawdown*, Proc. H. Bolton Seed Memorial Symposium, vol. 2 (3 etapas); Lowe y Karafiath
   (1960). Para cada método: ecuaciones con su número, procedimiento por dovela, qué envolvente usa cada etapa
   (efectiva, total o «R»), qué presiones de poros, el papel de Kc = σ′1/σ′3 de consolidación, la interpolación entre
   las envolventes Kc = 1 y Kc = Kf, y la regla «la menor entre drenada y no drenada». Cómo los implementan Slide2 y
   SLOPE/W (sus manuales de teoría; cita URL y texto) y en qué difieren.
2. **B̄ (exceso de presión por carga).** Skempton (1954); cómo lo aplican Slide2 (B̄ por material, qué Δσ cuenta: peso
   del relleno sobre la base, cargas) y SLOPE/W; u inicial + Δu; si cSlope lo implementa y cómo.
3. **φᵇ (resistencia no saturada).** Fredlund, Morgenstern y Widger (1978): τ = c′ + (σn − ua) tan φ′ + (ua − uw) tan
   φᵇ; cómo tratan Slide2 y SLOPE/W la presión negativa sobre la freática (tope de succión, «max negative pore
   pressure»), y los valores por omisión.
4. **Grillas de presión y piezométricas por material.** Métodos de interpolación de Slide2 («Choose grid interpolation
   method») y de SLOPE/W; tratamiento fuera de la envolvente convexa de los datos; entradas en presión, carga de presión
   o carga total; formatos CSV que exportan SEEP/W, Slide2 y xslope. Piezométrica por material en Slide2 y SLOPE/W; el
   factor Hu; la diferencia entre **superficie freática** y **línea piezométrica** en Slide2 (corrección por inclinación
   de la freática, u = γw·hw·cos²θ).
5. Para cada capacidad: qué es normativo (ecuación de la fuente primaria) y qué inferido; las convenciones a congelar; y
   las pruebas de identidad o neutralidad que la gatearían (una grilla generada desde una sola piezométrica reproduce el
   FS de esa línea dentro del error de interpolación; desembalse con nivel final = inicial reproduce el caso estático;
   B̄ = 0 da el modelo sin B̄ bit a bit; φᵇ = 0 o sin succión da el FS actual).
6. Si alcanza el presupuesto: un prototipo mínimo en Python (`$TMPDIR/ag-x/X53/`) del método de 2 etapas o de 3 etapas
   sobre un caso con FS publicado, o al menos el cálculo a mano de una dovela paso a paso.

### X54 · Motor, formato v0.10, web y costo

1. Recorre `crates/ogs-core/src` del candidato: `water.rs`, `slicer.rs` (dónde se calcula u por dovela: piezométrica,
   `ru`, `unit_weight_sat`), la resistencia en esfuerzos efectivos (`strength*.rs`, `hoek_brown.rs`, `shansep.rs`,
   `joints.rs`), `methods/*` (dónde entra u en N′), `crack.rs` (agua en la grieta) y `prob/` (cómo M2 desplaza la
   piezométrica). Lista **cada** lugar donde se calcula o se consume la presión de poros (archivo:línea) y las reglas de
   precedencia vigentes (`ru` sobre piezométrica, agua embalsada, contacto entre materiales).
2. Propón los campos v0.10 de cada capacidad: varias piezométricas con id y su asignación por material (y Hu, si
   procede); la grilla (puntos con presión o carga, método de interpolación, regla fuera de los datos, importación CSV);
   B̄ por material; `analysis.rapid_drawdown` (método, niveles antes y después, datos de consolidación); φᵇ y tope de
   succión. Y los campos de salida (origen de u en cada dovela, FS de cada etapa). Sigue las reglas de versión de
   `docs/formato-ogs-json.md`: los campos nuevos exigen `"version": "0.10"`, las versiones anteriores los rechazan y sin
   ellos la salida es **idéntica byte a byte** a la del candidato. Indica cómo convive cada campo con las variables
   aleatorias de M2 sobre el nivel freático.
3. **Mide el costo** con el CLI del candidato en 3 a 5 modelos con agua (por ejemplo `examples/*.ogs.json` y casos de
   `verification/cases` con piezométrica, desenvolviendo el `model`): superficie fija y búsqueda circular, mejor de 3.
   Estima el costo del desembalse de 2 y 3 etapas dentro de la búsqueda y el de interpolar una grilla por dovela (TIN con
   localización de punto frente a spline); un micro-benchmark si puedes.
4. Web: `apps/web/src/editor/panels/WaterPanel.tsx`, el dibujo de la piezométrica en el lienzo, las importaciones de
   `src/io` (CSV, DXF), el informe PDF (`src/report`) y los textos de avisos. Propón la interfaz de cada capacidad
   (piezométrica por material, importación de grilla con vista previa, datos de desembalse, B̄ y φᵇ por material) y qué
   necesita cada salida (lienzo, resultados, PDF, CSV), incluidos los scripts de identidad del informe.
5. Python (`crates/ogs-py`) y CLI: qué cambia en cada uno.
6. Entrega: tipos propuestos (Rust, esquema JSON y TS), un reparto en olas por propiedad de archivos (por ejemplo:
   piezométricas por material y grilla / B̄ y φᵇ / desembalse / web / verificación) y los riesgos (identidad, costo,
   determinismo, interacción con la búsqueda no circular y con M2).

### X55 · Práctica minera y prioridad

1. Cómo usa la minería latinoamericana cada capacidad, con fuentes: paredes de rajo (despresurización, grillas desde
   modelos FE o MODFLOW/FEFLOW, piezómetros, agua distinta por unidad geotécnica), botaderos y pilas de lixiviación (B̄,
   exceso de presión por carga rápida sobre fundaciones blandas o mineral saturado), depósitos de relaves y presas de
   agua (desembalse de la laguna, condiciones drenada y no drenada). Fuentes: Read y Stacey (2009) cap. 6; Beale y Read
   (2013), *Guidelines for Evaluating Water in Pit Slope Stability*; GISTM (2020); la guía de Sernageomin y el DS 248
   para relaves; boletines ICOLD; Duncan, Wright y Brandon (2014).
2. Orden de prioridad de las cinco capacidades para minería, con el porqué, y cuáles deben ir en la primera release del
   bloque (v0.10) y cuáles pueden esperar.
3. Qué muestran Slide2 y SLOPE/W del agua (contornos de presión, u a lo largo de la superficie, u por dovela, resultados
   por etapa de desembalse) y qué necesita un informe minero.
4. Rangos típicos de parámetros, con fuente: B̄ en rellenos compactados y en mineral, φᵇ (fracción de φ′), tasas de
   desembalse, Kc.
5. Recomendaciones de UX: qué advertir (grilla extrapolada fuera de los datos, piezométricas que se cruzan, desembalse
   sin datos de consolidación, succión grande con φᵇ), y los valores por omisión prudentes.
