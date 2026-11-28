# Brief M1-X: exploración del bloque M1 (resistencia de roca y discontinuidades)

## Contexto

- **Proyecto.** OpenGeoSlide v0.6.0, publicado el 2026-11-28. Formato v0.7: Mohr-Coulomb, `undrained`, Hoek-Brown,
  SHANSEP; búsqueda circular, refinamiento no circular y búsqueda global no circular; Bishop, Spencer,
  Morgenstern-Price y Janbu. Motor Rust en `crates/ogs-core`, web en `apps/web` y wheel en `crates/ogs-py`.
- **Repo:** `~/archivos/opengeoslide`, rama `main` en `45b7e2e`. Es **solo lectura** para ti.
- **Plan del bloque:** `/home/xodla/.hermes/profiles/open-geoslide/cache/scratch/m1-coord/PLAN_M1.md` (después irá a
  `docs/m1/PLAN_M1.md`). Léelo primero, en especial §0, las decisiones D1 a D4 y las preguntas de §5.
- **Exploración previa** que sirve de punto de partida. No la repitas: verifica lo que uses y actualízalo.
  - `docs/fase3/exploracion/X25.md` y `X28.md`: Hoek-Brown y su prototipo (el lazo de σ′n).
  - `docs/fase3/exploracion/X26.md` y `X30.md`: SHANSEP.
  - `docs/fase3/exploracion/X27.md` y `docs/cm/exploracion/X33.md`: el mapa del motor, el formato y la web en F3B y en
    CM (algunas líneas ya cambiaron).
  - `docs/fase3/exploracion/X19.md`: la práctica de los refuerzos y su terminología minera.
- **Contratos vigentes:** de `briefs/00_CONTRATOS.md` a `briefs/06_CONTRATOS_CM.md`. La regla de versión mínima F3.9
  está en `02_CONTRATOS_FASE3.md`; Hoek-Brown y SHANSEP, en `05_CONTRATOS_FASE3B.md`.
- **Límites publicados:** `docs/limitaciones.md`, en especial §«Alcance» y §«Lo que sigue fuera tras el bloque CM».

## Reglas comunes

- **Solo lectura del repo.** No escribas nada en `~/archivos/opengeoslide` ni en ningún worktree. No commitees, no
  cambies de rama y no edites skills; si aprendes una lección reusable, propónla en tu informe.
- **Un único archivo de hallazgos:**
  `/home/xodla/.hermes/profiles/open-geoslide/cache/scratch/m1-coord/exploracion/X<n>.md`. Escríbelo **temprano**,
  con el esqueleto de tus secciones, y refínalo después: si te quedas sin iteraciones, lo escrito sirve. Un operador lo
  commitea después en `docs/m1/exploracion/`.
- **Dentro del archivo de hallazgos,** escribe las rutas del repo como `~/archivos/…` o relativas al repo, y las de
  scratch como `$TMPDIR/…`. Nunca escribas la ruta absoluta de tu home: el archivo se publica.
- **Instrumentación:**
  - `export TMPDIR=/home/xodla/.hermes/profiles/open-geoslide/cache/scratch`;
  - todo va en `$TMPDIR/m1-x<n>/`. Si te hace falta un worktree detached, va ahí, con
    `CARGO_TARGET_DIR=$TMPDIR/m1-x<n>/target`, y lo borras al final con `git worktree remove --force`;
  - **no** compiles en el checkout principal;
  - Python siempre con `env -u PYTHONPATH -u PYTHONHOME`.
- **Cada afirmación lleva su marca:**
  - `[verificado]`, con el comando y su salida, `archivo:línea`, o la URL y la cita exacta;
  - `[inferido]`, cuando no lo comprobaste.

  **Nada de cifras inventadas.** Una fórmula o un valor que viste solo en una fuente secundaria, un resumen o un
  buscador queda `[inferido]`. Una afirmación sobre lo que hace un programa comercial (un valor por defecto, una
  convención de ángulos) lleva la URL de su documentación y la frase citada, o queda `[inferido]`.
- **Herramientas:**
  - **Motor v0.6.0:** `$TMPDIR/m1-base/ogs analyze <modelo.json>`. Comprueba antes `--version`; debe decir 0.6.0.
  - **Oráculo:** `$TMPDIR/oracle-venv/bin/python` con `import cslope` (cslope 0.1.0). Sus tipos están en
    `$TMPDIR/oracle-venv/lib/python3.13/site-packages/cslope/__init__.pyi`; lista los modelos de material con
    `grep -n 'kind: Literal\[' …/__init__.pyi`. En Hoek-Brown, σci va en `ucs`.
  - **Código de cSlope:** el clon `$TMPDIR/cslope-src` (commit `0f07e7a`, MIT), con el motor Rust en
    `packages/engine-rs/crates/cslope-engine/src/`. Se lee y se cita; **no se copia**.
  - **Corpus de cSlope:** `$TMPDIR/cslope-src/packages/engine-rs/golden/verification.json` (casos y checks),
    `…/golden/project-corpus.json`, `packages/engine/src/verification/problems.ts` (referencias y notas) y
    `packages/website/src/content/generated/verification.json` (filas de confiabilidad).
  - **Conversor ogs → cSlope:** `verification/harness/to_cslope.py` (`ogs_to_cslope(model, check)`), importable desde
    una sonda. **Importador:** `verification/tools/import_cslope.py` (lee su `--help` para dirigir la salida a
    scratch). **Harness:** `verification/harness/run.py`.
  - **Web publicada (v0.6.0):** https://nibaldox.github.io/OpenGeoSlide/.
  - **Chrome:** `playwright-core` con el Chrome del sistema. Hay `node_modules` con `playwright-core` y `axe-core` en
    `$TMPDIR/ua1/Q/node_modules`; enlázalo con `ln -s` en tu carpeta de scratch.
- **Documentación comercial** (Rocscience, Seequent/GeoSlope): léela y cítala con frases cortas. No copies tablas ni
  párrafos enteros. **Código con licencia AGPL** (OGR): solo su documentación.
- **Presupuesto:** unas 60 iteraciones. Prioriza las tablas de hallazgos sobre la prosa.
- **Cierre:** tu respuesta final resume los hallazgos clave en 15 líneas o menos e incluye la ruta del archivo.

## X38: anisotropía y juntas ubicuas en los programas y en la práctica

**Pregunta:** qué modelos de anisotropía y de juntas ubicuas conviene ofrecer, con sus ecuaciones y sus convenciones
exactas.

1. **Slide2 (Rocscience),** desde su documentación en línea: «Anisotropic Strength», «Generalized Anisotropic»,
   «Anisotropic Linear Model» (ALM), «Snowden Modified Anisotropic Linear Model» (SMALM) y cualquier modelo que llame
   «ubiquitous joint». Para cada uno:
   - los parámetros y sus valores por defecto;
   - qué ángulo se compara (la inclinación de la base de la dovela), desde dónde se mide, su signo y su relación con
     el sentido del talud;
   - cómo se pasa de la resistencia de la junta a la de la roca: un salto, una interpolación lineal, la mezcla de
     SMALM;
   - si la roca o la junta pueden tener cualquier ley (Mohr-Coulomb, Hoek-Brown, Barton-Bandis) o solo Mohr-Coulomb.

   Cita la URL y la frase de cada punto.
2. **SLOPE/W (Seequent/GeoSlope):** «Anisotropic Strength», «Anisotropic Function» y lo que encuentres. Los mismos
   puntos.
3. **cSlope, en `archivo:línea`:**
   - `anisotropic-function`: qué ángulo lee (la α de la base, en grados o radianes, con signo o sin él, y si depende
     del sentido del talud), qué multiplica (c, tan φ, la resistencia), cómo interpola `modifierFunction` y qué hace
     fuera de su rango;
   - la tabla `anisotropy` de `undrained`, `s-f-datum` y `shansep`: la misma pregunta.

   Confírmalo con una corrida mínima del oráculo: una moduladora igual a 1 debe dar el FS de Mohr-Coulomb, y una
   moduladora constante distinta de 1 debe moverlo como predice la regla que leíste. Deja los JSON en `$TMPDIR/m1-x38/`.
4. **Fuentes primarias y práctica minera:**
   - Read y Stacey (2009), *Guidelines for Open Pit Slope Design*: cómo tratan la roca estratificada o con juntas en
     el análisis de equilibrio límite;
   - el artículo que define SMALM (Snowden) y sus ecuaciones;
   - el concepto de junta ubicua en FLAC y RS2, solo para explicarlo;
   - Hoek y Bray, u otra fuente abierta, sobre la falla plana a lo largo de la estratificación.

   Las ecuaciones van con su número y su fuente. Lo que leas solo en un resumen queda `[inferido]`.
5. **Recomendación para el formato v0.8:**
   - qué modelos ofrecer: por ejemplo, uno de junta o estratificación con una ventana de ángulos, que usa la
     resistencia de la junta (cualquier ley existente) dentro de la ventana y la de la roca fuera, y una función
     moduladora como la de cSlope;
   - la convención del ángulo en el marco del modelo y cómo se refleja con el sentido del talud;
   - la regla de transición;
   - criterios de aceptación medibles: identidades, oráculo y casos de literatura.

## X39: Barton-Bandis, curvas τ–σ′n y pico/residual

**Pregunta:** cómo se definen Barton-Bandis y las curvas de resistencia no lineales en los programas de equilibrio
límite, y qué significa «pico y residual» en ese contexto.

1. **Barton-Bandis:** τ = σ′n · tan(φr + JRC · log10(JCS / σ′n)).
   - Cómo la define Slide2: los parámetros, φb o φr, qué hace con σ′n ≤ 0 y con σ′n ≥ JCS, si limita el ángulo total
     (por ejemplo, a 70°) y cómo obtiene c y φ tangentes para cada dovela.
   - SLOPE/W, si la tiene.
   - Fuentes primarias: Barton (1973), Barton y Choubey (1977), Barton y Bandis (1990). φr = (φb − 20°) + 20°·r/R.
     Las correcciones de escala JRCn y JCSn (Bandis et al. 1981; Barton y Bandis 1982): qué programas las incluyen.
2. **Otras envolventes no lineales:** «Power Curve» y «Shear/Normal Function» de Slide2; «Shear/Normal Function» de
   SLOPE/W; `shear-normal` de cSlope en `archivo:línea` (puntos o spline, c y φ tangentes a σ′n, la extensión fuera de
   los extremos). Ecuaciones, interpolación y valores por defecto.
3. **El lazo de σ′n de ogs para Hoek-Brown,** en `archivo:línea` (`crates/ogs-core/src/strength_loop.rs`,
   `hoek_brown.rs`): de dónde sale σ′n, cómo se obtiene la tangente, el criterio de convergencia y los avisos. Di si
   Barton-Bandis y la curva del usuario lo pueden reusar tal cual, o qué le falta.
4. **Pico y residual en equilibrio límite:** cómo lo tratan Slide2, SLOPE/W, cSlope (si lo tiene) y la práctica (Read
   y Stacey; Hoek, *Practical Rock Engineering*):
   - materiales separados, una opción de resistencia residual, superficies precortadas, el uso en retroanálisis;
   - qué queda solo para elementos finitos (ablandamiento por deformación).

   Propón con honestidad qué debería ofrecer ogs en equilibrio límite: por ejemplo, un juego de parámetros residuales
   por material y una opción del análisis que elija pico o residual, o la residual solo en las bases que siguen una
   junta.
5. **Recomendación y criterios de aceptación:** las identidades (JRC = 0 → Mohr-Coulomb con c = 0 y φr; una curva
   recta → Mohr-Coulomb; residual igual al pico → la misma salida) y el diferencial (Barton-Bandis muestreado como
   `shear-normal` en cSlope contra Barton-Bandis en ogs).

## X40: casos y oráculo

**Pregunta:** qué casos publicados y qué corridas del oráculo pueden verificar cada capacidad de M1.

1. **El corpus de cSlope.** Busca en los cuatro archivos del corpus todo caso que use `anisotropic-function`,
   `shear-normal`, `anisotropy`, `spatial-mohr-coulomb`, Barton-Bandis o resistencia residual. Tabla: id, título,
   modelo, publicado, fuente y check.
   - **V100** (hoy excluido por `shear-normal`) en detalle: conviértelo con el importador hacia
     `$TMPDIR/m1-x40/pending/`, **no** hacia el repo, córrelo con cSlope y compara con el publicado.
2. **Casos de literatura y de los fabricantes con un FS publicado:**
   - el *Slide2 Verification Manual* de Rocscience (PDF público): lista los problemas con anisotropía, anisotropía
     generalizada, Barton-Bandis, curvas τ–σ′n, Power Curve o juntas. Para cada uno: el número del problema, la
     geometría, los materiales, el FS publicado (de Slide2 y de la referencia original), si la geometría está
     digitalizada de una figura, y si alcanza para rearmar el modelo;
   - los ejemplos de SLOPE/W;
   - artículos con ejemplos numéricos (por ejemplo, los de SMALM).
3. **El oráculo corre las leyes nuevas.** Arma dos o tres modelos sintéticos a mano, con las claves del stub (el
   conversor no las conoce):
   - un talud de rajo con estratificación que buza hacia fuera del talud;
   - una junta débil;
   - una curva τ–σ′n.

   Córrelos en cSlope con `anisotropic-function` y `shear-normal`, y muestra que da salidas razonables. Deja los JSON
   en `$TMPDIR/m1-x40/`.
4. **Filas de aceptación candidatas** por capacidad: los checks publicados (con la tolerancia de la política del
   corpus), los modelos diferenciales contra el oráculo y las identidades.
5. **Casos excluidos que M1 desbloquea:** confirma V100 y busca otros en `verification/cases/INDEX.md`, §«Casos no
   incluidos».

## X41: motor y formato

**Pregunta:** dónde se enganchan las leyes nuevas en el motor, qué campos necesita el formato v0.8 y cómo se reparte el
trabajo entre escritores con archivos disjuntos.

1. **El motor, en `archivo:línea`:**
   - el `enum MaterialModel` (`model.rs`) y cómo se evalúa la resistencia de cada dovela (`strength.rs`,
     `strength_loop.rs`, `hoek_brown.rs`, `shansep.rs`);
   - cómo calcula el slicer la inclinación α de la base, y en qué marco. ¿El motor refleja internamente los modelos que
     deslizan de derecha a izquierda? ¿Dónde, y qué campos refleja?
   - dónde leería α una ley que depende de ella, y cómo se busca el material de la base de cada dovela;
   - cómo consumen c y φ por dovela los métodos (Bishop, Spencer, M-P y Janbu), y qué avisos de resistencia existen.
2. **El gancho:** la extensión de la ley de resistencia, con lo que recibe (σ′n, α en el marco del modelo, el
   material y lo que haga falta) y lo que devuelve (c y φ tangentes, o τ y dτ/dσ′n), y dónde actualiza σ′n el lazo
   exterior. Cómo se mantienen el determinismo y la igualdad con y sin `parallel`.
3. **Formato v0.8:**
   - propuestas de campos para cada ley: junta o estratificación, función moduladora, Barton-Bandis (`jrc`, `jcs`,
     `phi_r`), curva τ–σ′n (puntos e interpolación), juego residual y anisotropía de Su. Da al menos dos alternativas
     con sus pros y sus contras: por ejemplo, un `model` nuevo por ley frente a un subobjeto `joint` que se compone con
     cualquier material;
   - la regla de versión mínima (F3.9) y la tabla campo → versión que comparten los tests;
   - las validaciones cruzadas necesarias;
   - el esquema `schema/ogs-0.8.schema.json` a partir del 0.7.
4. **Identidad:** qué garantiza la identidad byte a byte con la v0.6.0 para los modelos sin campos nuevos, y qué
   herramientas o tests cambian (`verification/tools/identity_vs_baseline.py`, la tabla de versiones).
5. **Olas:** una propuesta de M1-0 (tipos, esquema, ganchos y tests RED) y de M1-1 con escritores del motor con
   archivos disjuntos, y la lista de archivos que compartirían dos escritores y cómo evitarlo.

## X42: web, wheel, CLI y documentación

**Pregunta:** qué cambia fuera del motor para ofrecer las leyes nuevas, y cómo se reparte en una ola web.

1. **Web** (`apps/web/src`): todos los archivos que tocan los modelos de material, con `hoek_brown`, `shansep` y
   `undrained` como plantilla: el panel de materiales, `forms.ts`, el reducer, `validateLocal.ts`, `ogsJson.ts`, la
   importación y exportación CSV, la conversión de unidades (`convertDocUnits`), el lienzo (la leyenda de materiales),
   el informe PDF (la tabla de materiales), la Ayuda, el catálogo de avisos y los guiones de identidad del informe. Qué
   cambia en cada uno, en `archivo:línea`.
2. **La orientación de una junta en la interfaz:** cómo la muestran Slide2 y SLOPE/W según su documentación (un
   achurado, un control de ángulo) y una propuesta para el editor: el control del buzamiento y la ventana, el dibujo en
   el lienzo y su accesibilidad.
3. **Wheel** (`crates/ogs-py`: tipos y ejemplos), **CLI** (`ogs analyze`, `ogs bench`) y **documentación**
   (`docs/formato-ogs-json.md`, `docs/limitaciones.md`, `docs/verificacion.md`): qué hay que agregar.
4. **Guiones e2e:** cuáles cubren hoy los materiales (por ejemplo, los de Hoek-Brown y SHANSEP de F3B) y sirven de
   plantilla, y cómo se registran en `docs/fase3/iw/e2e/run_regression.sh`.
5. **Reparto:** una propuesta para una ola web de dos escritores con archivos disjuntos (panel e I/O frente a lienzo y
   salidas), con la lista de archivos compartidos.

## Segunda pasada (XP): casos publicados para juntas y Barton-Bandis

La primera pasada (X38 a X42) dejó sin referencia publicada la ventana de juntas y Barton-Bandis. Estas dos tareas
buscan referencias que el contrato pueda usar como compuertas. Valen las mismas reglas comunes de arriba.

### X43: los ejemplos y la verificación de SLOPE/W

**Pregunta:** qué ejemplos publicados de SLOPE/W verifican una ventana de juntas, una moduladora por ángulo y
Barton-Bandis, y si se pueden rearmar.

1. **Descarga** con `curl -L -o` a `$TMPDIR/m1-x43/` y extrae con `pdftotext -layout`. No uses solo `web_extract`, que
   trunca los PDF largos. Los PDF son:
   - `https://files.seequent.com/GeoStudio/SlopeW/Rock%20Joint%20and%20Rock%20Mass%20Shear%20Strength%20Models.pdf`
     (Barton y Choubey muestreado con *Shear/Normal*: JRC = 8, JCS = 4000 kPa, φr = 20°);
   - `https://files.seequent.com/GeoStudio/SlopeW/Material%20Model%20Compound%20Strength.pdf` (juntas por buzamiento y
     rumbo con rangos A y B);
   - `https://files.seequent.com/GeoStudio/SlopeW/Anisotropic%20strength.pdf` (FS 1,247);
   - el *SLOPE/W Verification Manual*, §2.47 «Compound Strength vs Anisotropic Function» (FS 1,113 y 1,118). Busca su
     URL en `files.seequent.com` o desde `https://xslope.org/en/latest/verification/geostudio/`.
2. **Para cada ejemplo:**
   - la geometría (coordenadas, o «solo figura»);
   - los materiales con todos sus parámetros;
   - el agua;
   - el método, la superficie (buscada o fija) y la búsqueda;
   - cada FS publicado, con la frase citada.

   Para la ventana de juntas (*Compound Strength*), copia la regla exacta: cómo se mide el ángulo, qué se interpola
   entre A y B (c y tan φ, o c y φ), y cómo se elige entre varias juntas. Compárala con la regla de Slide2 *Anisotropic
   Linear* que está en `$TMPDIR/m1-coord/exploracion/X38.md`.
3. **Rearmado.** Para cada ejemplo con geometría en texto o en tabla, arma el modelo en cSlope
   (`$TMPDIR/oracle-venv/bin/python`). Corre la variante que cSlope sabe correr:
   - *Anisotropic Function* con `anisotropic-function`, cuidando la convención de signo de α en marco de deslizamiento
     (X38 §3.1);
   - Barton-Bandis muestreado como `shear-normal`.

   Compara con el FS publicado. Si la geometría está solo en una figura con ejes legibles, digitalízala, márcala
   «digitalizada» y súmale +1 % de tolerancia (política de `tolerance.ts` en X40 §1.3). Deja los JSON y los scripts en
   `$TMPDIR/m1-x43/`.
4. **Salida:** una tabla de filas de aceptación candidatas: el caso, la capacidad, el FS publicado, el FS de cSlope, la
   tolerancia y si es rearmable.

### X44: la falla plana de Hoek y Bray como referencia analítica

**Pregunta:** qué ejemplo resuelto y publicado de falla plana sobre una junta sirve de referencia exacta para una
superficie fija que sigue la junta.

1. **Fuente:** Hoek, *Practical Rock Engineering*, el capítulo de falla plana o el del ejemplo del talud de Hong Kong
   (PDF libre en `static.rocscience.cloud`, junto al de X39 S7), o Wyllie y Mah, *Rock Slope Engineering*, si encuentras
   el ejemplo en una fuente abierta. Descarga con `curl` y extrae con `pdftotext`. Copia:
   - los datos: H, ψf, ψp, γ, c, φ, la grieta, el agua y kh si lo hay;
   - las ecuaciones con su número;
   - cada FS publicado, con la frase citada.
2. **Recálculo** en Python de cada FS con las ecuaciones de la fuente. Debe coincidir con el publicado al redondeo.
3. **Modelo ogs v0.6.0** (`$TMPDIR/m1-base/ogs`):
   - el talud con un solo material que tenga la resistencia de la junta;
   - una superficie **fija** poligonal que sigue el plano de la junta desde la cresta, o desde la grieta si el ejemplo la
     tiene, hasta la cara. Lee `docs/formato-ogs-json.md` para la superficie poligonal, la grieta (formato v0.5) y el
     agua;
   - Spencer, Morgenstern-Price y Janbu corregido. Bishop no se ofrece en polilíneas.

   Con todas las bases sobre el plano, el FS de un método que cumple el equilibrio de fuerzas debería ser igual a la
   solución del bloque rígido. Mídelo, explica cualquier diferencia (la grieta, el agua, el Janbu corregido) y di qué
   métodos dan la solución exacta y con qué tolerancia. Deja los modelos en `$TMPDIR/m1-x44/`.
4. **Variantes para la compuerta de M1:** el mismo modelo, pero con la roca más resistente y la junta como ventana
   (formato v0.8, que todavía no existe). Escribe las variantes como especificación: los datos, la ventana, el FS
   esperado y por qué.
