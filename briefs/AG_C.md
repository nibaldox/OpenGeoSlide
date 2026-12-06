# AG-C · Filas de aceptación de AG-1 y su generador reproducible

Bloque AG (agua) de OpenGeoSlide. Contrato normativo: `briefs/10_CONTRATOS_AG.md` (léelo entero; tu parte es F10.11).
Evidencia de partida: `docs/ag/prototipos/X56/` (`X56.md`, `X56_lib.py`, `X56_run.py`, `X56_filas/*.json` y
`coord_probe_oracle.py`). **No tocas código del producto** (`crates/`, `apps/`, `schema/`, `python/`).

## Entorno

- Worktree `~/archivos/opengeoslide-wt/ag-c`, rama `ag-c` (desde `ag-integracion` `HEAD`). Commits pequeños con mensaje
  `AG-C: …`; sin push. Autor ya configurado (noreply); no lo cambies.
- `TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch`. Oráculo: `$TMPDIR/oracle-venv/bin/python` (cslope 0.1.0,
  xslope 1.1.0, shapely, numpy, scipy); fuente de cSlope `$TMPDIR/cslope-src` (`0f07e7a`). CLI del candidato:
  `~/archivos/opengeoslide-wt/_coord-bin/cand-30805243/ogs` (formato hasta 0.9; no lee 0.10).
- Antepón `env -u PYTHONPATH -u PYTHONHOME` a todo Python. Comandos en primer plano, uno a la vez, con `timeout`.
- Rutas en los archivos del repo: relativas o por variable de entorno; **nunca** la ruta absoluta del home.
- Los ejemplos de Slide2 en `~/Documentos/OpenGeoSlide/referencias/` tienen copyright de Rocscience. No copies nada de ellos.
  Las filas `solo_slide2` (#10, #11, #13x) **no** entran al repo.

## Entregable

1. `docs/ag/contrato/build_filas.py`:
   - Importa `docs/ag/prototipos/X56/X56_lib.py` (no lo copies ni lo edites; si necesitas un cambio, haz un wrapper y
     explícalo).
   - Escribe `docs/ag/contrato/filas/<id>.json` con la forma exacta de F10.11, más `INDEX.json` (lista ordenada de ids
     con `gate` y `capability`).
   - Debe correr en menos de 5 min y ser **determinista**: dos corridas seguidas dan los mismos bytes. Las filas no
     llevan tiempos, fechas ni rutas.
   - Opción `--check`: regenera en memoria y sale con código 1 si algún archivo difiere.
2. Las filas:
   - **Contenido:** cada fila con `model` completo v0.10 (`"version": "0.10"`, `analysis.surface` o `analysis.search`
     embebido, `analysis.slices`, `analysis.methods`). Las formas de campo son las de F10.1: `piezometrics`,
     `pore_grids`, `piezometric`, `pore_grid`, `hu`, `bbar`, `bbar_fill` y `excess_pore_pressure`. Si un modelo de X56
     usa un nombre distinto, tradúcelo y anótalo en `notes`.
   - **Oráculo** (tabla de F10.11): N = 400 en ambos programas. `expected.fos` es la cifra de cSlope **recalculada por
     tu generador** con esos ajustes exactos, con `rel_tol` 1e-3. Para las filas del corpus de cSlope (V082a-c, V104b-d,
     V066d), el generador también corre la definición propia del corpus, como `coord_probe_oracle.py`, y registra las
     dos cifras y su desviación en `oracle.settings`. Si difieren en más de 1e-5, la fila se marca y se informa.
   - **Publicadas:**
     - V082a-c con `hu: "auto"` (1,532 · 1,511 · 1,396; Bishop, círculo fijo del caso; `rel_tol` 1e-2);
     - `grid_S2_13` (TPS con la geometría pública, 1,314; 1e-2);
     - V082d y V104b-d en búsqueda (`rel_tol` 2e-2), con la búsqueda que usa hoy cada caso del repo.
   - **Identidad:**
     - pares de modelos con `compare: "report_bytes"`: `hu: 1` frente a sin campo, `bbar: 0` frente a sin campo,
       `excess_pore_pressure: false` frente a sin campo, y un material con línea propia idéntica a la por defecto frente
       a sin campo;
     - `grid_identidad_desde_linea` con `compare: "fos_rel"` y `tol` 1e-12;
     - espejo x → −x de una fila Hu `auto`, una de B̄ y una de líneas por material (`fos_rel`, 1e-9). El espejo refleja
       toda la geometría: regiones, líneas (invierte el orden para que x crezca), puntos de grilla, cargas,
       superficie (`xc → −xc`) y la dirección de deslizamiento.
   - **Monotonía:** `series` de Hu 0 / 0,5 / 1 (V082c); B̄ 0 / 0,5 / 1 (V104b); y una línea propia a tres cotas (modelo
     minero 2u).
   - **Equilibrio:** V082c con Hu `auto` y V104c, con `methods: ["spencer", "morgenstern_price"]` y `residual_tol` 1e-6.
   - **Diagnóstico:**
     - `pz_agua_libre_A3`, `bbar_regla_zona_u_inicial`, `bbar_ru_y_bbar_mismo_material`;
     - `grid_S2_12` (retenido: −5,3 %);
     - `d1_pilote_ru_agua_embalsada` (con el círculo fijo (16, 15, 15) y 40 dovelas embebidos: la fila de X56 trae
       `analysis.search`, que en el CLI da otra superficie);
     - las búsquedas mineras.

     Llevan las cifras de X56 y del oráculo, pero no `expected`.
   - Cada fila lleva `prototype` (la cifra de X56 con los mismos ajustes, si existe) y `provenance` (función o sección
     de `X56_run.py`).
3. `docs/ag/contrato/README.md`: tabla `id | gate | capability | N | expected | cSlope (corpus) | publicado | nota`,
   generada por el mismo script.
4. **Comprobación con el CLI del candidato** (el motor todavía no lee 0.10):
   - Para cada fila, quita los campos v0.10, pon la versión 0.9, córrela y registra en `base_ok.json` el FS (o el
     error) del candidato.
   - Sirve para que la ola 1 vea qué cambia cada campo; no es una referencia.
   - Además, para las filas de identidad, demuestra con el candidato que la parte común de ambos modelos de cada par da
     los mismos bytes.

## Reglas

- Las cifras de X56 no se copian como `expected`: se recalculan. Si tu cifra y la de X56 difieren en más de 1e-9,
  investiga y dilo.
- Cada afirmación de tu informe lleva [verificado] (comando y salida) o [inferido].
- Al terminar: corre `build_filas.py` dos veces y `--check`, confirma 0 rutas home (`git diff ag-integracion | grep
  '^+' | grep -c '/ho[m]e/'`) y haz commit.
- Responde con un resumen de 12 líneas como máximo:
  - SHA;
  - número de filas por puerta;
  - filas marcadas;
  - diferencias contra X56;
  - tiempo del generador.

Presupuesto: unas 120 iteraciones.
