# M2-0 · Ola 0: congelar tipos, formato 0.9, validación y el esqueleto probabilístico

Contrato: `briefs/09_CONTRATOS_M2.md` completo, con la enmienda **E19a** (que hace normativas `docs/m2/contrato/c1/PROPUESTA.md`
§1-§7 y `ref_prob.py`). Filas: `docs/m2/contrato/c2/filas/`. Base: `m2-integracion`.

## Reglas comunes (M2-0E y M2-0W)

- Commits pequeños y frecuentes con prefijo `M2-0E:` o `M2-0W:`, rutas explícitas (nunca `git add .`/`-A`), sin push, merge
  ni rebase. Sin rutas `/ho[m]e/` en lo versionado (`git diff --cached | grep '^+' | grep -c '/ho[m]e/'` = 0).
- `TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch`. `env -u PYTHONPATH -u PYTHONHOME` antes de todo Python.
- Identidad base (motor de taludes de la v0.7.0; `ogs-core` no cambió desde entonces):
  `~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs`.
- **No es motivo para detenerte:** una duda de forma con precedente en el repo (cómo están hechas las compuertas v0.6-v0.8,
  cómo se nombran los campos): sigue el precedente y anótalo en «Decisiones». **Sí lo es:** una contradicción entre el
  contrato, `PROPUESTA.md` y `ref_prob.py` que no resuelva E19a.1, o una identidad que no da 0: para y repórtala con el caso.
- Informe final: commits, salidas literales de las puertas, decisiones, lo que queda para la ola 1, y las líneas que
  propones para el CHANGELOG (no lo edites).

## M2-0E · Motor (Sonnet, `xhigh`) · worktree `~/archivos/opengeoslide-wt/m2-0e`, `CARGO_TARGET_DIR=$TMPDIR/m2-0e-target`

Dueño de: `crates/ogs-core/src/{model,report,lib,loads,strength,geometry}.rs` (solo lo que pide esta tarea),
`crates/ogs-core/src/prob/` (nuevo), `crates/ogs-core/tests/m2_*.rs` (nuevos), `schema/ogs-0.9.schema.json` (nuevo),
`crates/ogs-cli` (solo el texto de uso si nombra versiones), `NOTICE`.

1. **Formato 0.9.** Tipos de entrada (§5.1, con `strength_gradient`) y de salida (§5.2) con `skip_serializing_if`;
   visitante solo-mapa para cada objeto nuevo (E19a.10); compuerta de versión (`first_v09_field`, lista de versiones y su
   mensaje); `schema/ogs-0.9.schema.json` a partir del 0.8 más el fragmento §5.4, que acepta todas las versiones. Corre
   `docs/m2/contrato/c1/schema_check.py` contra tu esquema.
2. **Validación completa** E-01 a E-22 con los textos y el orden de §6 (en `prob/validate.rs`), una prueba por texto (los
   38 casos de `sondas/s10_errores.py` y su `.out.txt` son el oráculo de los textos), más `[]` y arreglos posicionales.
3. **Refactor `prepare`/`run_prepared`** (§7.1) y `resolve_one` (§7.2) con `PreparedModel: Clone`. **Identidad:** 0
   diferencias con `verification/tools/identity_vs_baseline.py --normalize-version --include-reinforced --include-v05
   --with-v06 --include-v06` contra la base, y lo mismo con los documentos declarados `"0.9"` sin el bloque.
4. **Esqueleto** `crates/ogs-core/src/prob/`:
   - `sample.rs` (dueño en la ola 1: **E1**): firmas públicas del generador (`stream_state`, `counter_u64`, `to_unit`,
     `below`), `ndtri`, `erfc`/`ndtr`, marginales truncadas, cópula MC, LHS + Iman-Conover, con cuerpo
     `todo!("M2-E1")`, salvo `next_from`/`stream_state`/`counter_u64`/`to_unit`/`below`, que implementas ya con el vector
     de prueba de `PROPUESTA.md` §2.1 (son la base que comparten E1 y E2).
   - `run.rs` (dueño: **E2**): aplicar una muestra a un `Prepared` clonado (materiales con `resolve_one`, γsat de E19a.3,
     napa, `kh`), modos, estadísticos, PoF, β, Taylor, sensibilidad, ensamblar la salida; cuerpos `todo!("M2-E2")`.
   - `mod.rs`: `pub fn run(model, &Prepared, &AnalysisReport) -> Result<ProbabilisticReport, OgsError>` que valida y llama
     a `run.rs`; `analyze` la llama solo si existe el bloque.
   - Firmas tomadas de lo que consume `ref_prob.py` (cada función de la referencia tiene su par en Rust; lista el mapeo en
     `prob/mod.rs` como comentario de módulo).
5. **Prueba RED** `crates/ogs-core/tests/m2_rows.rs`: lee cada fila de `docs/m2/contrato/c2/filas/` (no `BASE_OK.json`,
   `INDEX.json`), corre `analyze` y aplica los criterios de E19a.7. La parte «identidad con la referencia» lee
   `docs/m2/contrato/ref/<fila>.json` si existe y, si falta, **falla** con el mensaje «falta la referencia de la fila
   <clave> (la genera V1)». Con el esqueleto, la prueba debe fallar en `not yet implemented: M2-E1` o `M2-E2` (no en serde):
   comprúebalo y pégalo en el informe.
6. **Puertas:** `cargo fmt --all --check`; `cargo clippy --workspace --exclude ogs-py --all-targets -- -D warnings`;
   `cargo test -p ogs-core --release --no-fail-fast` (todo verde salvo `m2_rows`, en RED como se espera) y con
   `--features parallel`; `cargo test -p ogs-core --release --test acceptance -- --nocapture` (`376 checks, 0 failures` o
   la cifra vigente de `verification/cases/INDEX.md`); la identidad del punto 3; `pytest` del wheel no aplica en esta ola.

## M2-0W · Web (Sonnet, `high`) · worktree `~/archivos/opengeoslide-wt/m2-0w`, puerto 5252

Dueño de: `apps/web/src/engine/types.ts` (tipos §5.3), `apps/web/src/engine/mockEngine.ts` (rechaza
`analysis.probabilistic` con el mensaje «el motor simulado no calcula análisis probabilísticos: use el motor WASM»), la
lista de versiones del camino de apertura y de la validación local de la web (acepta "0.9"; con el bloque y versión < 0.9,
el mismo error que el motor), y sus pruebas. **No** escribe paneles ni gráficos (ola 1). Puertas: vitest con 0 fallas,
`tsc --noEmit`, `vite build`; `git diff --name-only m2-integracion...HEAD` solo con tus archivos.
