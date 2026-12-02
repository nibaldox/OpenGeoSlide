# M2 · Exploración (X47-X50): probabilidad y sensibilidad

Bloque M2 de OpenGeoSlide (hoja de ruta, fase «Minería»): análisis probabilístico (Monte Carlo y LHS, PoF y β, Taylor
como control, distribuciones y correlación c–φ) y análisis de sensibilidad. Esta ronda es **solo lectura**: cada
explorador entrega **un archivo de hallazgos** y nada más.

## Contexto común

- Repo: `~/archivos/opengeoslide` (rama `main` = `v0.7.0`, formato `.ogs.json` v0.8). Motor Rust en `crates/ogs-core`,
  CLI `crates/ogs-cli` (`ogs analyze <archivo>`), WASM `crates/ogs-wasm`, wheel `crates/ogs-py`, web `apps/web`
  (React/Vite, el motor corre en un Web Worker). Esquemas en `schema/ogs-0.*.schema.json`. Documentación del formato en
  `docs/formato-ogs-json.md`; límites en `docs/limitaciones.md`; propuesta y hoja de ruta en `docs/propuesta.md` §3 y §6.
- **No edites nada dentro de `~/archivos/opengeoslide` ni de `~/archivos/opengeoslide-wt/`.** Si necesitas compilar o
  instrumentar, crea un worktree desechable: `git -C ~/archivos/opengeoslide worktree add --detach
  $TMPDIR/m2-x/<tu ID>-wt main` con su propio `CARGO_TARGET_DIR=$TMPDIR/m2-x/<tu ID>-target`, y al terminar
  `git -C ~/archivos/opengeoslide worktree remove --force $TMPDIR/m2-x/<tu ID>-wt`.
- CLI ya compilado de la v0.7.0: `~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs` (si no existe, usa
  `~/archivos/opengeoslide-wt/mb-p3r/target/release/ogs`, que es la misma física del talud).
- Oráculo: `$TMPDIR/oracle-venv/bin/python` (cslope 0.1.0, xslope 1.1.0, shapely, numpy, scipy). Fuente de cSlope en
  `$TMPDIR/cslope-src` (commit `0f07e7a`); las filas publicadas de confiabilidad están en
  `$TMPDIR/cslope-src/packages/website/src/content/generated/verification.json`, clave `reliability`. Los tipos del
  oráculo están en `$TMPDIR/oracle-venv/lib/python3.13/site-packages/cslope/__init__.pyi` (`ReliabilityOptions`). El
  convertidor `.ogs.json` → cSlope es `verification/harness/to_cslope.py` (`ogs_to_cslope(model, check)`), importable.
- `TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch`. Antepón `env -u PYTHONPATH -u PYTHONHOME` a todo
  comando de Python (si no, numpy falla al importar sin avisar).
- Comandos en primer plano, uno a la vez, cada uno con `timeout`. Nada en segundo plano.
- Las rutas en tu archivo se escriben como `~/archivos/…`, `$TMPDIR/…` o relativas al repo, nunca con el home absoluto.

## Forma del entregable

- Un solo archivo: `$TMPDIR/m2-coord/exploracion/<ID>.md`. **Escribe primero el esqueleto con todos los títulos** y
  completa cada sección apenas tengas sus datos: si te cortan, lo escrito sirve.
- Cada afirmación lleva **[verificado]** (comando y salida, o URL y cita textual) o **[inferido]**.
- Termina con «Recomendaciones para el contrato» (reglas normativas propuestas, cada una con su fuente) y «Preguntas
  abiertas para el usuario» (como mucho tres, cada una con la opción recomendada primero).
- Idioma: español latinoamericano neutro. Identificadores y códigos en inglés.
- Si dos fuentes se contradicen, no elijas: cita las dos y márcalo.
- Presupuesto: unas 120 iteraciones. Al terminar, responde con un resumen de 10 líneas como máximo y la ruta del archivo.

## Temas

### X47 · Oráculo y casos publicados de confiabilidad

1. Lee `ReliabilityOptions` en el `.pyi` y la implementación en `$TMPDIR/cslope-src` (busca `reliab`, `monte`,
   `taylor`, `correl` en el código Rust y TS). Describe exactamente: qué variables pueden ser aleatorias, qué
   distribuciones, cómo trata la correlación, si cada muestra **busca** la superficie crítica o evalúa una superficie
   fija (opción `search`), cómo calcula `meanFOS`, `sdFOS`, `betaNormal`, `betaLognormal`, `pf`, `pfLognormal`, y qué
   generador aleatorio y semilla usa. Cita archivo y línea.
2. Las 19 entradas de `reliability` en `verification.json` (26 filas: V021a-b, V022a-b, V023, V060b, V062a-i, V101):
   para cada una, el problema base, las variables aleatorias, el método de la fila (`pf-mc`, `beta-mc`, `beta-taylor`,
   `pf-taylor`), el rango `programs` de referencia y la fuente. Comprueba si el modelo base ya está en
   `verification/cases/` (busca por id) y si se convierte con el formato v0.8 actual.
3. Corre el oráculo en al menos 6 filas representativas (incluye una Taylor y una Monte Carlo con correlación si
   existe): cifra del oráculo, dentro o fuera del rango `programs`, tiempo, y **sensibilidad a la semilla** (3 semillas
   en Monte Carlo).
4. Busca casos probabilísticos publicados fuera de cSlope: el manual de verificación de Slide2 (índice:
   `https://static.rocscience.cloud/assets/verification-and-theory/Slide2/Slide_SlopeStabilityVerification_Index_by_File.pdf`;
   descarga con `curl -L` y extrae con `pdftotext -layout`) y ejemplos de SLOPE/W. Lista cada uno con su geometría
   (¿en texto o solo en figura?), variables, PoF/β publicados y si se puede reconstruir.
5. Entrega una tabla «check candidato | fuente | modelo base | variables | referencia | cifra del oráculo | convertible».

### X48 · Algoritmos y numérica

1. Métodos de muestreo: Monte Carlo y LHS (estratificación, mezcla), con correlación entre variables (Cholesky para
   normales; Iman-Conover para LHS o marginales no normales). Distribuciones que piden Slide2 y SLOPE/W (normal,
   lognormal, uniforme, triangular, beta, exponencial, gamma), con truncamiento (mínimo y máximo relativos): cómo los
   define cada programa (manual de teoría probabilística de Slide2 y documentación de SLOPE/W; cita URL y texto).
2. Modos de análisis: Slide2 «global minimum» frente a «overall slope» (búsqueda por muestra frente a superficie
   crítica determinista); qué hace SLOPE/W por defecto. Costos y sesgos de cada uno.
3. Definiciones exactas de PoF y de β (normal y lognormal), y el intervalo de confianza de la PoF estimada en función de
   N (binomial). Número de muestras recomendado para PoF de 1 %, 5 % y 10 %.
4. Taylor / FOSM (Duncan 2000, *J. Geotech. Geoenviron. Eng.* 126(4); US Army Corps ETL 1110-2-556): fórmula, paso de
   la derivada (±1σ), cómo se combinan correlaciones. Sirve como control independiente de Monte Carlo.
5. Determinismo: con la semilla fija, el resultado debe ser idéntico en nativo, WASM y con o sin la feature `parallel`.
   Propón un generador (por ejemplo, un PRNG con contador por índice de muestra, como `rand_chacha` o `rand_pcg`)
   que lo garantice, y comprueba qué crates de aleatoriedad ya están en `Cargo.lock`.
6. **Prototipo** en Python (en `$TMPDIR/m2-x/X48/`): sobre un caso de las filas de X47 que también exista en
   `verification/cases/` (si X47 no ha terminado, usa V021a o el primero que convierta), evalúa con el **CLI de ogs** en
   superficie fija N muestras de c, φ y γ (lognormales, con correlación −0,5 entre c y φ), calcula PoF y β, y
   compáralo con Taylor y con el oráculo (`ReliabilityOptions` con la misma superficie si es posible). Reporta las
   cifras y el tiempo por evaluación.

### X49 · Motor, formato, web y costo

1. Recorre `crates/ogs-core/src`: el punto de entrada de `analyze_json`, la búsqueda (`search.rs` y la no circular), el
   slicer y dónde se leen las propiedades de material. Propón dónde va un módulo nuevo (`prob.rs` o similar) que tome el
   modelo, aplique una muestra de variables y reutilice el análisis existente sin tocar su salida.
2. **Mide el costo** con el CLI de la v0.7.0 sobre 5 modelos representativos (por ejemplo `examples/*.ogs.json` y 2 casos
   de `verification/cases`, desenvolviendo el `model` del caso): tiempo por superficie fija y por búsqueda (circular y
   no circular), mejor de 3. Extrapola a 1000 y 5000 muestras en nativo y en WASM (el informe A7 de
   `verification/global/REPORT.md` trae la razón WASM/nativo).
3. Propón los tipos del formato v0.9: dónde se declaran las variables aleatorias (sobre campos de material, sobre el
   nivel de la piezométrica, sobre cargas y `kh`), sus distribuciones, la correlación, `samples`, `seed`, `method`
   (`monte_carlo`, `latin_hypercube`, `taylor`) y el modo (`fixed_surface` / `search_per_sample`); y los campos de la
   salida (estadísticos, PoF, β, histograma, muestras opcionales, sensibilidad). Sigue las reglas de versión de
   `docs/formato-ogs-json.md` (los campos nuevos exigen `"version": "0.9"`).
4. Web: lee `apps/web/src/engine/` (cliente del worker) y `~/.hermes/profiles/open-geoslide/skills/software-development/slope-stability-lem-engine/references/fs-improvement-studies.md`
   («cancelable batches over the web worker»). Propón cómo correr muestras en lotes cancelables con progreso, y qué
   paneles y gráficos hacen falta (variables, histograma, CDF, tornado), dónde viven y qué va al informe PDF y al CSV.
5. Python (`crates/ogs-py`) y CLI: qué cambia en cada uno.
6. Entrega: tipos propuestos (Rust, JSON y TS), la lista de archivos que tocaría cada ola y los riesgos (costo,
   determinismo, identidad byte a byte de los modelos sin campos v0.9).

### X50 · Práctica y criterios

1. Read & Stacey (2009), *Guidelines for Open Pit Slope Design*, tabla de criterios de aceptación (FoS mínimo y PoF
   máxima por escala —banco, interrampa, global— y consecuencia). Cifras exactas con la fuente primaria o una
   secundaria que la cite textualmente; marca lo que no puedas leer de primera mano.
2. Coeficientes de variación típicos en minería y en suelos para γ, c, φ, UCS (σci), GSI, mi, Su, y para el nivel
   freático (Phoon y Kulhawy 1999; Duncan 2000; Hoek 2007; Read y Stacey cap. 9 o 13; Lee, White e Ingles 1983). Tabla
   parámetro → distribución recomendada → COV típico → fuente.
3. Qué muestran Slide2 y SLOPE/W en un análisis probabilístico y de sensibilidad (salidas, gráficos, superficie crítica
   probabilística, gráfico de sensibilidad, tornado) y qué exige un informe minero en Chile y Perú (Sernageomin, guías
   de la industria), con fuentes.
4. Recomendaciones de UX para la web: qué ver primero, qué advertir (pocas muestras, PoF de 0 %, β con FS no
   lognormal, variables sin fuente).
