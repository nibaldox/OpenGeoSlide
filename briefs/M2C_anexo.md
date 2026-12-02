# M2-C · Anexo del contrato M2 (dos redactores en paralelo)

Bloque M2 de OpenGeoSlide: probabilidad y sensibilidad, formato `.ogs.json` v0.9. El contrato normativo es
`briefs/09_CONTRATOS_M2.md` (léelo entero). Tu tarea completa las secciones marcadas **[M2-C]** con evidencia medida;
**no escribes código del producto** (nada en `crates/`, `apps/`, `schema/`). El coordinador congela tu propuesta en la
enmienda E19a.

## Entorno común

- Tu worktree: `~/archivos/opengeoslide-wt/<m2-c1|m2-c2>` (rama homónima). Solo escribes en tu carpeta de dueño (abajo).
  Commits pequeños y frecuentes con prefijo `M2-C1:` o `M2-C2:`; **sin push**.
- CLI del motor (v0.7.0, la física del talud vigente): `~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs`
  (`ogs analyze <archivo>`; un caso de `verification/cases/*.json` trae el modelo en la clave `model`).
- Oráculo: el WASM versionado de cSlope `0f07e7a` en `$TMPDIR/cslope-src` (X47 §3.1 muestra cómo correrlo con Node:
  `$TMPDIR/m2-x/X47/wasm_run.mjs`). El wheel `cslope 0.1.0` de `$TMPDIR/oracle-venv` es 51 commits más viejo: no sirve de
  referencia para confiabilidad. Python: `$TMPDIR/oracle-venv/bin/python` (numpy, scipy, shapely).
- `TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch`. Antepón `env -u PYTHONPATH -u PYTHONHOME` a todo Python.
- Las rutas que escribas en archivos versionados van como `~/archivos/…`, `$TMPDIR/…` o relativas al repo (nunca el home
  absoluto). Comprueba antes de cada commit: `git diff --cached | grep '^+' | grep -c '/ho[m]e/'` debe dar 0.
- Comandos en primer plano, uno a la vez, con `timeout`. Nada en segundo plano.
- Material previo: `docs/m2/exploracion/X47.md` a `X50.md` y los prototipos en `$TMPDIR/m2-x/X47/` y `$TMPDIR/m2-x/X48/`
  (reúsalos; no rehagas lo que ya está medido).
- **Forma de entrada congelada para este trabajo:** la del ejemplo de F9.1 (`variables` con `id`, `target`, `dist`, `sd`
  o `min`/`max`, `source`; `correlations` por `id`; `reliability`; `sensitivity`). Si encuentras que no alcanza para una
  fila, no la cambies: anótalo en «Decisiones pedidas» con el caso concreto.
- **No es motivo para detenerte:** una duda de forma con precedente en el repo (cómo nombra otros campos el formato,
  cómo se escriben otros casos): sigue el precedente y anótalo. **Sí lo es:** que el oráculo no reproduzca una cifra
  publicada, o que dos fuentes se contradigan: no elijas, cita ambas y sigue con lo demás.
- Termina con un informe: qué entregaste (rutas), cifras clave, decisiones pedidas al coordinador, y las líneas que
  propones para el CHANGELOG (no lo edites).

## M2-C1 · Referencia y propuestas de tipos (Sonnet, `xhigh`)

Carpeta de dueño: `docs/m2/contrato/c1/`.

1. **Implementación de referencia** `docs/m2/contrato/c1/ref_prob.py` (Python + numpy, sin scipy en el núcleo, para que
   sea una especificación ejecutable): generador de contador (F9.3) con `SplitMix64` idéntico al de
   `crates/ogs-core/src/global.rs` (cita líneas), la mezcla `(seed, k, j, flujo)` que propongas, la conversión a `(0, 1)`
   de 53 bits; `Φ⁻¹` (elige AS241 de Wichura 1988 o Acklam + Newton; cita y mide el error máximo contra
   `scipy.special.ndtri` en 10⁶ puntos) y `Φ` por `erfc`; marginales truncadas por la CDF (F9.2) para normal, lognormal,
   uniforme y triangular; cópula gaussiana con Cholesky; LHS con Fisher-Yates e Iman-Conover (van der Waerden); Taylor;
   estadísticos (μ, σ n−1, percentiles tipo 7, histograma de 30 clases), PoF por conteo con Wilson, β normal y lognormal,
   regla de tres; sensibilidad (F9.6). Para evaluar F, escribe el modelo de cada muestra y llama al CLI en superficie
   fija (aplicar la muestra = reemplazar el campo en el `.ogs.json`; `piezometric_shift` = sumar a todas las y de la
   línea; `kh` = `analysis.seismic.kh`).
2. **Sondas** en `docs/m2/contrato/c1/sondas/` con su salida guardada: los 5 primeros `u` y `z` para `seed = 0`; la
   correlación lograda (MC y LHS, N = 1000 y 10 000); el truncamiento exacto (media empírica contra la teórica); una
   corrida completa de MC, LHS y Taylor sobre V101 (`verification/cases`; la fila de X48) con 2 000 muestras, y las
   identidades de F9.9 que se puedan probar sin el motor nuevo (degenerada, Taylor ≈ MC en lo lineal, determinismo por
   índice con N distinto).
3. **Propuestas** en `docs/m2/contrato/c1/PROPUESTA.md`:
   - los dominios de F9.2.1 contra la validación actual del motor (cita `archivo:línea` de cada rango);
   - la mezcla del generador y el algoritmo de Φ⁻¹, con la cita y el error medido;
   - la fórmula del SE de β por el método delta (con cita) para el criterio de F9.9;
   - los nombres exactos de campos de entrada y salida: tipos Rust (con `serde`, `deny_unknown_fields`,
     `skip_serializing_if`), TS (para `apps/web/src/engine/types.ts`) y el fragmento de JSON Schema 0.9, leyendo
     `crates/ogs-core/src/{model,report,lib}.rs` y `schema/ogs-0.8.schema.json`;
   - los textos de error `InvalidModel` (en español, con el patrón de los existentes) y los códigos de F9.7;
   - el punto de enganche del refactor `prepare`/`run_prepared` en `lib.rs` (líneas), y cómo re-resolver un material
     (`strength.rs`), con la lista de funciones a exponer como `pub(crate)`.

## M2-C2 · Filas de aceptación y oráculo (Sonnet, `high`)

Carpeta de dueño: `docs/m2/contrato/c2/`.

1. **Arnés del oráculo** reproducible `docs/m2/contrato/c2/oraculo/` (script Node que carga el WASM de `0f07e7a`, con el
   comando y el sha256 del `.wasm` en un README): reproduce las 26 filas de `reliability` de
   `$TMPDIR/cslope-src/packages/website/src/content/generated/verification.json` (X47 ya lo hizo: reúsalo).
2. **Lee cómo cSlope define cada variable** (media en la propia variable o valor del material, sd o cov, truncamiento por
   omisión, lognormal de la variable o del logaritmo) en `reliability.rs` (cita líneas) y escribe la regla de
   conversión a nuestra forma (F9.2: la media es el valor del modelo). Anota cada diferencia de semántica que cambie el
   resultado (truncamiento por rechazo y recorte de cSlope frente a nuestra CDF exacta; mínimo 0 por omisión) y **mide**
   su efecto en las filas afectadas (corre el oráculo con y sin el truncamiento activo).
3. **Una fila por archivo** en `docs/m2/contrato/c2/filas/<clave>.json`, con la clave de X47 (id, cantidad, método,
   superficie, fuente): el modelo `.ogs.json` en v0.9 con `analysis.probabilistic` en la forma congelada (y la
   superficie fija de la fila en `analysis.surface`), la cifra del oráculo, el rango `programs`, la fuente, el valor
   publicado si existe, `seed` y `samples` fijos (N = 10 000, `seed = 0`, salvo que la fila exija otro), y el criterio de
   F9.9 que le toca. Valida cada modelo base (sin el bloque nuevo) con el CLI v0.7.0: debe correr.
4. **Taylor con nuestro motor:** para cada fila Taylor, calcula β con 2n + 1 corridas del CLI sobre la superficie fija de
   la fila (script en `c2/taylor/`) y compáralo con el oráculo. Esto valida (o no) la tolerancia de 0,5 % de F9.9: si
   alguna fila no la cumple, no cambies la tolerancia; reporta la fila con la diferencia y su causa probable.
5. Casos externos (opcional, solo si sobra presupuesto): Slide2 #28-#36 y GeoStudio §2.22-2.23 que X47 marcó como
   reconstruibles, con la misma forma.
6. Informe `docs/m2/contrato/c2/FILAS.md`: tabla fila → modelo → variables → método → oráculo → programs → Taylor ogs
   (si aplica) → criterio → estado (lista, retenida con causa).
