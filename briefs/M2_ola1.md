# M2 · Ola 1: física del módulo probabilístico, verificación y web

Contrato: `briefs/09_CONTRATOS_M2.md` con la enmienda **E19a** (que hace normativas `docs/m2/contrato/c1/PROPUESTA.md`
§1-§7 y `docs/m2/contrato/c1/ref_prob.py`). Base: `m2-integracion` con la ola 0 integrada (esqueleto en
`crates/ogs-core/src/prob/`, prueba RED `crates/ogs-core/tests/m2_rows.rs`).

## Reglas comunes

- Commits pequeños con tu prefijo (`M2-E1:`, `M2-E2:`, `M2-V1:`, `M2-WA:`, `M2-WB:`), rutas explícitas (nunca `git add .`
  ni `-A`), sin push, merge ni rebase. Sin rutas `/ho[m]e/` en lo versionado
  (`git diff --cached | grep '^+' | grep -c '/ho[m]e/'` = 0).
- `TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch`; `env -u PYTHONPATH -u PYTHONHOME` antes de todo Python;
  `CARGO_TARGET_DIR=$TMPDIR/<tu worktree>-target`. Comandos en primer plano con `timeout`.
- **Especificación ejecutable:** `ref_prob.py`. Cada función Rust tiene su par en la referencia (mapeo en el comentario de
  `prob/mod.rs`). Si Rust y la referencia difieren, la referencia manda (E19a.1), salvo lo que E19a cambie. Si encuentras
  un error en la referencia, **no la edites** (salvo V1, punto 1): repórtalo con el caso.
- Identidad base para los modelos sin el bloque: `~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs`.
- **No es motivo para detenerte:** una duda de forma con precedente en el repo; síguelo y anótalo en «Decisiones».
  **Sí lo es:** una contradicción entre el contrato y la referencia que E19a no resuelva, o una identidad que no da 0.
- Archivos de otro escritor: no los edites; dilo en el informe.
- Informe: commits, salidas literales de las puertas, tabla de pruebas nuevas, decisiones, lo que queda, y las líneas que
  propones para el CHANGELOG (no lo edites).

## M2-E1 · Muestreo (Sonnet, `xhigh`) · worktree `m2-e1`

Dueño de: `crates/ogs-core/src/prob/sample.rs`, `crates/ogs-core/tests/m2_sample.rs` (nuevo),
`crates/ogs-core/tests/m2_generator.rs`.

- Los 13 `todo!("M2-E1")`: `ndtri` (AS241, los 48 coeficientes de la referencia), `phi`, `trunc_std_normal`, `tri_ppf`,
  `tri_moment`, `ppf` y `effective_moments` de cada marginal truncada (con la reflexión de §3), `lower_solve_rows`,
  `lower_mul_rows`, `fisher_yates`, `draw_mc` y `draw_lhs` (con Iman-Conover y van der Waerden).
- Quita el `#[ignore]` de `the_ten_pairs_of_the_table_of_the_proposal_z`.
- **Vectores de prueba generados con `ref_prob.py`** (script versionado en `crates/ogs-core/tests/data/m2/gen_vectors.py`,
  salida JSON en la misma carpeta): `ndtri` en 2 000 puntos (malla, colas a 1e-300), cada marginal truncada (normal,
  lognormal, uniforme, triangular; con y sin `min`/`max`) en 200 `u`, `effective_moments`, Cholesky de 3 matrices,
  `fisher_yates` (n = 1, 2, 10, 1000), `draw_mc` y `draw_lhs` (3 variables, con y sin correlación, N = 50 y 1000).
  Tolerancia: bit a bit donde la referencia es exacta en f64 (generador, `fisher_yates`, permutaciones de LHS), y
  ≤ 4 ulp en lo trascendente; declara en la prueba cuál aplica a cada vector.
- Identidades de §3: la fila `k` de MC con N = 100 y N = 1000 es idéntica; correlación lograda (E19a.5); truncamiento
  exacto (media empírica a 3·SE de la teórica con N = 10 000).
- Puertas: `cargo fmt --all --check`, `cargo clippy --workspace --exclude ogs-py --all-targets -- -D warnings`,
  `cargo test -p ogs-core --release` (verde salvo `m2_rows`) y con `--features parallel`.

## M2-E2 · Driver (Sonnet, `xhigh`) · worktree `m2-e2`

Dueño de: `crates/ogs-core/src/prob/run.rs`, `crates/ogs-core/src/prob/mod.rs` (solo lo que el driver necesite),
`crates/ogs-core/tests/m2_run.rs` (nuevo), `crates/ogs-core/benches/` o el banco que exista (solo para F9.5).

- Todos los `todo!("M2-E2")`: `apply_sample` (materiales con `resolve_one`, γsat de E19a.3, napa desplazada entera,
  `kh`; muestra con material inválido → fallida con su causa), `evaluate_sample`, `fixed_surfaces` (la superficie de cada
  método del informe determinista; con superficie fija del documento, esa), `run_samples` (por índice; con `parallel`,
  rayon y reunión por índice), `reliability_stats` (μ, σ con suma secuencial y dos pasadas, percentiles tipo 7,
  histograma de 30, PoF por conteo con Wilson, regla de tres, β normal y lognormal, Φ(−β), códigos), `taylor` (2n + 1,
  pasos recortados al dominio, ρ), `sensitivity` (barrido y tornado), `variable_out`, `search_per_sample`, y `run`.
  Quita el `#![allow(dead_code)]` al conectar.
- Puedes trabajar en paralelo con E1: Taylor, la sensibilidad, los estadísticos y `apply_sample` no usan el muestreo.
  Para MC y LHS llama a `draw_mc`/`draw_lhs` por su firma; las pruebas que los necesiten van con
  `#[ignore = "requiere M2-E1"]` hasta la integración (el coordinador las activa).
- Pruebas (`m2_run.rs`): degenerada (sd → 1e-12: μ_F = FS determinista a 1e-9), espejo en x, determinismo con y sin
  `parallel`, Taylor de V101 contra la referencia (β lognormal 2,9520, σF 0,128404, ΔF/2 = 0,142347; 0,075367;
  −0,035679 de `PROPUESTA.md` §8), fallidas contadas por causa (el caso `s11` con la napa sobre el terreno), códigos
  `pof_zero_count`, `pof_few_failures`, `probabilistic_failed_samples`, `prob_constant_fos`, `prob_no_valid_samples`.
- **Costo (F9.5):** mide con un banco el costo por muestra en `fixed_surface` frente a una evaluación de superficie fija
  del mismo método (3 modelos de `verification/cases`); meta ≤ 1,5×. Pega la tabla.
- Puertas: las de E1, más la identidad: `verification/tools/identity_vs_baseline.py --base <v0.7.0> --new <tu ogs>
  --normalize-version --include-reinforced --include-v05 --with-v06 --include-v06 --include-v08` con 0 diferencias.

## M2-V1 · Verificación (Sonnet, `high`) · worktree `m2-v1`

Dueño de: `docs/m2/contrato/ref/` (nuevo), `docs/m2/contrato/c1/ref_prob.py` (solo el punto 1), `verification/prob/`
(nuevo), `verification/cases/INDEX.md` y `verification/pending/` (solo filas M2).

1. **`ref_prob.py`:** agrega `strength_gradient` de `undrained` a `MATERIAL_PARAMS` (E19a.2; dominio sin signo) y el
   desplazamiento de γsat con γ (E19a.3), cada uno con una sonda nueva y su `.out.txt`; vuelve a correr **todas** las
   sondas y confirma que sus salidas no cambian salvo lo esperado (diff en el informe). Lee antes la skill
   `m2-prob-reference-workflow`.
2. **Referencias de las 26 filas** en `docs/m2/contrato/ref/<clave>.json` con `ref_prob.py` (misma semilla y N de la fila):
   conteos, μ, σ, percentiles, histograma, PoF, IC, β, Φ(−β) por método, con la forma que lee `m2_rows.rs` (léelo).
   Script `docs/m2/contrato/ref/gen_refs.py` versionado.
3. **Casos de verificación v0.9** en `verification/prob/` (sigue la forma de `verification/cases/*.json` y el conteo de
   checks de su `INDEX.md`): las 26 filas con su criterio de E19a.7 (`programs` vinculante en las 10 filas de
   `FILAS.md`), más 3 modelos de minería (rajo Hoek-Brown con napa y `kh`, botadero Mohr-Coulomb con c–φ correlacionados,
   relave con Su y gradiente) en Taylor y MC contra el oráculo (`docs/m2/contrato/c2/oraculo/`), con su referencia de
   `ref_prob.py`. Arnés `verification/prob/run.py --ogs <binario>` que corre todo y escribe `REPORT.md`; con el CLI de
   v0.7.0 debe fallar limpio («el motor no admite version 0.9»).
4. Puertas: `pytest` de lo que agregues; todas las sondas de `c1/sondas/` reproducen su `.out.txt` salvo las diferencias
   declaradas; sin rutas absolutas.

## M2-WA · Web: panel y E/S (Sonnet, `high`) · worktree `m2-wa`, puerto 5252

Dueño de: `apps/web/src/engine/types.ts` (tipos de `PROPUESTA.md` §5.3), `apps/web/src/engine/mockEngine.ts` (rechaza
`analysis.probabilistic`: «el motor simulado no calcula análisis probabilísticos: use el motor WASM»), la lista de
versiones del camino de apertura y de la validación local (acepta "0.9"; con el bloque y versión < 0.9, el mismo error que
el motor), un panel nuevo «Probabilidad» en el paso Análisis (`apps/web/src/editor/…/Probability*.tsx`, nuevo): variables
(material y parámetro filtrados por el `model` del material, distribución, sd o rango, truncamiento, fuente),
correlaciones, confiabilidad (método, muestras, semilla, modo) y sensibilidad; validación local con los textos E-01 a E-22
(los mismos del motor; prueba que compara la lista); ayuda por campo; unidades SI e imperial (convierte sd, min y max con
el campo apuntado); y sus pruebas. Lee la skill `react-a11y-toolbar-menus` y `web-dark-theme-tokens`.
- Puertas: vitest 0 fallas, `tsc --noEmit`, `vite build`, axe sin violaciones en el panel (claro y oscuro, 1440 y 390),
  `git diff --name-only` solo con tus archivos.

## M2-WB · Web: resultados, informe y CSV (Sonnet, `high`) · worktree `m2-wb`, puerto 5253 (después de M2-WA)

Dueño de: tarjeta de resultados probabilísticos, histograma y CDF del FS con la línea FS = 1, gráfico de sensibilidad y
tornado, sección del informe PDF, CSV (muestras con `store_samples` y sensibilidad), aviso de costo y tope de 200 en
`search_per_sample`, «Cancelar», e2e `docs/m2/e2e/m2_prob.mjs`. Brief detallado al despacharla.
