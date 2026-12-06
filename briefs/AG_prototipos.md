# AG · Prototipos X56 (presión) y X57 (desembalse) contra el oráculo

Bloque AG (agua) de OpenGeoSlide. Plan y arbitraje: `docs/ag/PLAN_AG.md` (léelo entero: las decisiones A1-A12 ya
tomadas y lo que cada una deja **[cond. X56]** o **[cond. X57]**). Hallazgos previos: `docs/ag/exploracion/X52.md` a
`X55.md`. Esta ronda **prototipa la física en Python sobre las dovelas del motor** y entrega **filas de aceptación**
con su JSON de entrada y la cifra del oráculo. No se toca el código del motor.

## Contexto común

- Repo `~/archivos/opengeoslide`, rama `ag-integracion` (worktree `~/archivos/opengeoslide-wt/ag-int`), que parte del
  candidato `30805243` (formato v0.9). **No edites nada dentro de `~/archivos/opengeoslide` ni de
  `~/archivos/opengeoslide-wt/`.** Si necesitas compilar, worktree desechable en `$TMPDIR/ag-x/<tu ID>-wt` con
  `CARGO_TARGET_DIR=$TMPDIR/ag-x/<tu ID>-target`, y retíralo al final.
- CLI del candidato: `~/archivos/opengeoslide-wt/_coord-bin/cand-30805243/ogs` (`ogs analyze <archivo.ogs.json>`).
  Un caso de `verification/cases/<id>.json` es un envoltorio: pásale al CLI solo su objeto `model`.
- Cada método de la salida trae `slices[]` con `x_left`, `x_right`, `y_base_left`, `y_base_right`, `y_top_mid`,
  `width`, `alpha`, `base_length`, `weight`, `cohesion`, `tan_phi`, `pore_pressure`, `material`, `weight_extra` (sismo
  vertical + cargas + peso del agua embalsada), `h_force`, `h_moment_base` (empuje del agua embalsada y sismo
  horizontal), `driving_extra`, `y_centroid`. Convenciones del motor (signo de α, dirección de deslizamiento,
  aceptabilidad, agua embalsada): `docs/formato-ogs-json.md`, `docs/limitaciones.md` y
  `crates/ogs-core/src/methods/bishop.rs`.
- Oráculo: `$TMPDIR/oracle-venv/bin/python` (cslope 0.1.0, xslope 1.1.0, shapely, numpy, scipy); fuente de cSlope en
  `$TMPDIR/cslope-src` (`0f07e7a`; ojo: el paquete instalado 0.1.0 y esa fuente difieren, X52 §0). Convertidores del
  repo: `verification/harness/to_cslope.py` (`ogs_to_cslope`) y `verification/harness/to_xslope.py`. Scripts y CSV de
  X52 en `$TMPDIR/ag-coord/exploracion/x52-work/` (incluye `run_oracle.py`, `cs_rd96.py`, `xs_rd96.py` y el texto de
  los manuales de Slide2 y SLOPE/W en `pdf/`); scripts de X53 en `$TMPDIR/ag-x/X53/`.
- **Ejemplos de Slide2** en `~/Documentos/OpenGeoSlide/referencias/slide2-9.045/Example_Files/` (ZIP `.slim` con el
  modelo en texto `.sli`): copyright de Rocscience. **Las entradas de una fila de aceptación se transcriben del manual
  público de verificación de Slide2 (texto, tablas o figuras) o de la publicación original**; el `.sli` sirve solo para
  contrastar esa lectura. Si un dato existe solo en el `.sli`, marca la fila `solo_slide2: true`: sirve para medir,
  pero no se versiona. No copies texto de los `.sli` a tus entregables más allá de nombres de claves y cifras sueltas.
- `TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch`. Antepón `env -u PYTHONPATH -u PYTHONHOME` a todo comando
  de Python. Comandos en primer plano, uno a la vez, cada uno con `timeout`. Rutas en tus archivos como `~/archivos/…`,
  `$TMPDIR/…` o relativas al repo, nunca con el home absoluto. Español latinoamericano neutro; identificadores en inglés.

## Método (obligatorio)

1. **Resolvedor de referencia en Python** (Bishop simplificado; Spencer o Morgenstern-Price constante solo si te
   alcanza): antes de cambiar nada, debe reproducir el FS del CLI **sobre las mismas dovelas** del modelo estático con
   error relativo ≤ 1e-9 en al menos 3 modelos (uno con agua embalsada). Sin eso, ninguna cifra tuya vale.
2. Para cada regla nueva, calcula las magnitudes de cada dovela en Python (u, pesos si cambian, términos del agua) y
   resuelve con ese resolvedor. Donde la regla cambie los pesos (γsat con una línea distinta), integra las columnas
   con `shapely` sobre los polígonos de las regiones del modelo; prueba antes que tu integración reproduce los
   `weight` del CLI en el caso estático.
3. Compara contra el oráculo **en el mismo círculo fijo y con el mismo número de dovelas**; luego, si aplica, contra el
   valor publicado. Reporta el número de dovelas y la tolerancia de cada corrida.
4. **Cada fila de aceptación** es un archivo `$TMPDIR/ag-coord/prototipos/<ID>_filas/<fila>.json` con: `id`,
   `capability`, `source` (publicación y página, o «oráculo»), `model` (el documento `.ogs.json` propuesto, con los
   campos v0.10 de `PLAN_AG.md` o los que propongas, `"version": "0.10"`), `surface`, `slices`, `prototype` (FS por
   método), `oracle` (programa, versión, ajustes y FS), `published` (si hay), `solo_slide2`, `notes`. Un script
   `$TMPDIR/ag-coord/prototipos/<ID>_run.py` regenera todas tus filas con un solo comando.
5. Si una regla tiene opciones (por ejemplo, la forma de B̄ o la interpolación de la grilla), mide **cada opción por
   separado y después la combinación que recomiendas, sobre todas las filas**: una opción que gana sola puede fallar
   combinada con otra.

## Entregable

Un archivo `$TMPDIR/ag-coord/prototipos/<ID>.md` (esqueleto primero, completado sección por sección; si te cortan, lo
escrito sirve), más las filas y el script. Cada afirmación lleva **[verificado]** (comando y salida, o fuente y cita) o
**[inferido]**. Termina con «Texto propuesto para el contrato» (reglas normativas con su fuente y las filas que las
gatean) y «Preguntas abiertas para el usuario» (máximo tres, opción recomendada primero). Presupuesto: unas 180
iteraciones. Al terminar, responde con un resumen de 12 líneas como máximo y las rutas.

## X56 · AG-1, presión de poros

1. **Piezométricas por material** (A3). Reproduce V066d con cSlope (`waterTables` + `waterTableId`; si sus refuerzos
   no se convierten, una variante sin ellos con la cifra del oráculo) y arma 2 modelos mineros sintéticos (pared de
   rajo con dos unidades, cada una con su línea, y una unidad seca), en círculo fijo y en búsqueda. Decide la regla de
   la columna γsat con varias líneas (qué línea fija γsat en cada tramo de la columna: la del material de ese tramo, o
   la de la base) leyendo cómo lo hace cSlope (`slices.rs`) y midiendo el efecto; y confirma A3 (agua libre solo desde
   la línea por defecto) contra `freeWater` de cSlope y la ayuda de Slide2.
2. **Hu** (A4). Constante (0; 0,5; 1) y `auto` = cos²α. Identifica en el corpus de cSlope qué checks de V051 y V082a-d
   usan `porePressureHead: "phreatic-correction"`, con su valor publicado y la causa por la que hoy están retenidos
   (`verification/pending/F3/INDEX.md`), y reprodúcelos con tu prototipo frente a cSlope. Agrega Slide2 #27 (Sharma
   1996, XSTABL; manual público, problema 27). Fija qué segmento define α en un vértice de la línea y fuera de su
   rango.
3. **B̄** (A6). Reproduce V104b, V104c y V104d con cSlope: lee en `$TMPDIR/cslope-src` cómo arma Δσ (`bBarLoad`,
   `udls[].excessPorePressure`) y si aplica «sin exceso donde la u inicial es ≤ 0» (regla de Slide2 y SLOPE/W);
   prototipa las formas candidatas de los campos y mide cada una. Entrega la forma que reproduce las tres a ≤ 0,1 % del
   oráculo en su círculo crítico y su efecto en la búsqueda.
4. **Grilla** (A5). Con Slide2 #10-#13 (manual público: FS de referencia y la fuente de los puntos de cada grilla),
   compara TIN lineal, spline de placa delgada (`scipy.interpolate.RBFInterpolator`, `thin_plate_spline`) e IDW, con
   las políticas fuera de la envolvente; mide la identidad «grilla generada desde una piezométrica» (puntos en sus
   vértices y en varias cotas) para cada método. Recomienda el método por omisión y la política fuera de la envolvente,
   y di de dónde salen los puntos de cada grilla (si solo están en el `.sli`, `solo_slide2: true`). Mide el costo por
   consulta si cambia la recomendación de X54 §5.3.
5. **D1** (A9). Arma un modelo con pilote de Ito-Matsui en un material con `ru` bajo agua embalsada; con el CLI del
   candidato, reporta la fuerza del pilote (`reinforcement_forces`) y el FS; calcula a mano la fuerza con la regla
   `(1 − ru)·V` y estima el cambio de FS. Di si el defecto existe también en `~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs`.

## X57 · AG-2, desembalse rápido

1. **Ejemplo del USACE** (EM 1110-2-1902, ap. G, figs. G-5 y G-6; X53 §1.1-1.2): con tu resolvedor y las dovelas del
   motor en el círculo publicado, reproduce etapa 1, etapa 2 (1,52) y etapa 3 (1,44) de DWW, y el método de 1970 (1,35),
   con Bishop (y Spencer si te alcanza). Corre las dos cotas iniciales en disputa (El. 103 del USACE y El. 110 de
   Slide2 #95-#96) y di cuál reproduce cada cifra publicada. Usa `weight_extra`, `h_force` y `h_moment_base` del CLI
   corrido con el nivel de cada etapa para el agua embalsada.
2. **Oráculos, etapa por etapa:** xslope (`advanced.rapid_drawdown`, que da 1,434 en #96) y cSlope (1,547). Diagnostica
   la diferencia de cSlope (+7 %) comparando etapa por etapa y dovela por dovela (σ′fc, τfc, Kc, Kf, τff, regla de la
   etapa 3), contra la fuente 0f07e7a si hace falta; di qué convención explica la diferencia y cuál sigue al USACE.
3. **Slide2 #97-#99** (Pilarcitos, Walter Bouldin, Pumped Storage; Duncan, Wright y Wong 1990): filas DWW y 1970 con
   las cifras del manual público; las filas de Lowe-Karafiath quedan registradas pero retenidas (A7). Agrega el ejemplo
   por etapas de SLOPE/W (1,03; 1,55; 1,05).
4. **Desembalse con B̄** (Slide2 #100 y #101, Morgenstern 1963): u final = u previa − B̄·γw·Δh en los materiales no
   drenados; compara con 1,20 y 1,41 publicados y con los casos estáticos ya versionados V069b y V070.
5. **Identidades (A8):** sin materiales no drenados y nivel final = inicial, idéntico al estático; con materiales no
   drenados, FS ≤ estático; Kc = 1 da τff(Kc=1) (G-9). Registra cuándo se activan el acotado de Kc y el fallback.
6. **Costo:** cuenta las soluciones por superficie en cada método y estima el costo en búsqueda con las mediciones de
   X54 §5.
