# M2-WC · Web: correcciones de la lente U (E19d) y presentación de E19c (Sonnet, `high`)

Contrato: `briefs/09_CONTRATOS_M2.md`, enmiendas **E19c** y **E19d** (al final; mandan sobre F9.4, F9.7 y F9.8).
Evidencia: `docs/reviews/RM2_U.md` (lente U) y `docs/reviews/RM2_N.md` (lente N). Las sondas y modelos del revisor U están
en `$TMPDIR/rm2-U/` (`harness.mjs`, `sonda*.mjs`, `s4_case_*.ogs.json`; solo lectura, cópialos antes de adaptarlos: tienen
rutas del clon de revisión). Reglas comunes: `briefs/M2_ola1.md` (prefijo `M2-WC:`). Skills: `ogs-e2e-preview-integration`,
`react-a11y-toolbar-menus`, `web-dark-theme-tokens`, `m2-prob-reference-workflow` (para E19d.8).

Worktree `~/archivos/opengeoslide-wt/m2-wc` (rama `m2-wc`, base `m2-integracion` = M2 con E4 **unido con MB**), con
`node_modules` enlazado y el WASM de M2-E4 en `apps/web/src/wasm`. **Puerto propio 5273.** CLI de la base:
`$TMPDIR/m2-e4-target/release/ogs` (el motor no cambió con la unión). Para E19d.8 tocarás el motor: usa
`CARGO_TARGET_DIR=$TMPDIR/m2-wc-target` y reconstruye el WASM con el procedimiento del repo al final (anota su sha256).

R-U-01 ya está corregido en la base (`normalizeAnalysisReport`); no lo toques salvo para agregar el caso D del revisor a
tu e2e.

## Partes, en este orden (prueba en rojo antes de cada una; commit tras cada una)

1. **E19d.2 y .3 — CDF y rótulos.** Sin «0 %» con conteo 0 (rótulo, pie, tabla equivalente, PDF); rótulos de FS = 1 a la
   izquierda cuando no caben. Pruebas: unitarias del formateador y geométricas en el e2e (`getBBox`, `pdftotext -bbox`)
   con PoF 0 %, ~50 %, 99,3 % y 100 % (casos A, B, B2 del revisor).
2. **E19d.4 — tarjeta sin estadísticos.** Válidas, fallidas, causas, `failures_seen_by` y, en Taylor, `failed_evaluations`.
3. **E19d.5 — presentación de E19c.** Taylor con «FS en los valores del modelo» (hoy la tarjeta muestra «—» porque lee
   `fos.mean`); aviso `taylor_not_at_mean` con su lista; `correlation_achieved` (tarjeta plegable y PDF); E-12b en la
   validación local con paridad de texto (actualiza `apps/web/src/editor/state/data/prob_errors_s10.json` desde la sonda
   s10 del motor, no a mano). Revisa `ProbResults.tsx`, `probContent.ts`, `probPdf.ts`, el CSV y la ayuda: ningún «media»
   para el centro de Taylor ni «análisis en la media».
4. **E19d.6 — panel.** «Valor del modelo» (y «(moda)» en triangular), media y σ de la distribución (efectivas con
   truncamiento; la misma fórmula que el motor: si portarla es caro, pide los momentos al motor por el WASM o documenta
   la tolerancia frente al motor y pruébala contra `crates/ogs-core/tests/data/m2/moments_hp.json`), CV con esa media. PDF:
   «Valor del modelo» + «Media de la distribución».
5. **E19d.7 — PDF.** Nota de método al final de la sección probabilística y columna «Rango evaluado» en el tornado.
6. **E19d.8 — ids sin espacios de borde.** Motor (`validate.rs`), `ref_prob.py`, sonda s10 y su `.out.txt`, validación
   local web, `PROPUESTA.md` (tabla de errores, E-04) y `formato-ogs-json.md`. Puertas del motor de `M2_E4.md` para esta
   parte (fmt, clippy, `cargo test -p ogs-core --release` con y sin `parallel`, `m2_rows`, aceptación, identidad 0/232,
   `verification/prob/run.py` 98/98, sondas `reproduce.py`). Reconstruye el WASM.
7. **E19d.9 — lo demás:** R-U-05, R-U-06, R-U-08, R-U-09, R-U-10, R-U-12, como dice la enmienda.
8. **e2e:** amplía `docs/m2/e2e/m2_prob.mjs` (o un guion nuevo `docs/m2/e2e/m2_wc.mjs`, agregado a
   `docs/fase3/iw/e2e/run_regression.sh` con tope de 600 s) con: caso D (Hoek-Brown con Spencer sin converger: el informe
   se acepta), A (conteo 0), B y B2 (rótulos), F (sin válidas: causas visibles), un Taylor con `taylor_not_at_mean`, uno con
   `correlation_achieved`, el panel con uniforme y triangular asimétricas (cifras de media y CV), tablas desplegadas sin
   desborde en 1440 y 390, `sps` con modelo inválido (sin aviso de costo), ids «   » rechazados; claro y oscuro; axe sin
   violaciones serias ni críticas; sin errores de consola.

## Puertas

vitest 0 fallas (sin y con `OGS_BIN`); `tsc --noEmit`; `vite build`; `m2_prob.mjs` y el guion nuevo 0 FAIL;
`carga_diferida.mjs` (la ruta de muros no crece: base 500 266 B de MB-E32 más lo medido por ola; reporta la cifra);
identidad del PDF sin el bloque (script del repo); las puertas del motor de la parte 6; `git diff --name-only` solo con
tus archivos; sin rutas `/ho[m]e/` en lo versionado.

## Informe

Commits, salidas literales, sha256 del WASM, tabla (hallazgo, prueba, falla sin el arreglo sí/no), capturas revisadas
(cuáles y qué viste), decisiones, filas para el inventario de e2e y líneas para el CHANGELOG. Lo que no cierres, con su
causa. Sé económico con las iteraciones: el diagnóstico ya está hecho en `RM2_U.md`; no repitas la exploración.
