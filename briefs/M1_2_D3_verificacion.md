# Brief M1-2 D3: `docs/verificacion.md` y `docs/desarrollo.md`

Responde en **español neutro, sin voseo**. Eres el escritor D3 de la ola M1-2 de OpenGeoSlide (bloque M1, formato v0.8,
que saldrá como versión 0.7.0). Escribes documentación. No tocas código.

## Dónde trabajas

- Worktree: `<repo>-wt/m1-d3`, rama `m1-d3`, creada desde `m1-integracion`. La ruta absoluta te la da el coordinador.
- **Tus archivos son dos: `docs/verificacion.md` y `docs/desarrollo.md`.** No edites ningún otro.
- El binario v0.8 ya está compilado: `OGS=$TMPDIR/m1-coord/ogs-m1-1/ogs`. No compiles nada.
- Python siempre con `env -u PYTHONPATH -u PYTHONHOME uv run …`.
- Reglas de git: commits pequeños, `git add <ruta>` explícita, sin push, sin tags, sin tocar `main` ni
  `m1-integracion`. No escribas rutas del home en los archivos.

## Fuentes (no inventes reglas ni cifras)

- **Cifras:** `briefs/M1_2_cifras.md`. Toda cifra que escribas sale de ahí o de un comando que tú corras y cites.
- **Contrato:** `briefs/07_CONTRATOS_M1.md`: F8.9 (arquitectura del motor), F8.13 (verificación y casos), F8.14
  (compuertas) y las enmiendas E18a a E18j, que mandan sobre el texto original.
- **Lo que existe en el árbol** (léelo antes de describirlo):
  - `verification/cases/INDEX.md` y los casos `V100.json`, `V100-nc.json`, `ROCPLANE-R0.json`, `ROCPLANE-R1.json`,
    sus controles y `COMPOUND-D.json`;
  - `verification/pending/INDEX.md` y `verification/pending/M1/`;
  - `verification/differential/cases_m1/` (los modelos, `oracle.json`, `hold.json` y su README), `m1_oracle.py`,
    `build_m1.py`, `test_m1.py` y la opción `--require-m1` de `run.py`;
  - `verification/harness/to_cslope.py` (cómo convierte las leyes de la v0.8);
  - `crates/ogs-core/src/joints.rs`, `nonlinear.rs`, `strength.rs` y `strength_loop.rs`, y los tests
    `tests/m1_format.rs`, `m1_joints.rs` y `m1_nonlinear.rs`;
  - `apps/web/src/report/identity.v08.mjs`, `docs/m1/e2e/` y `docs/fase3/iw/e2e/run_regression.sh`.
- **Precedente de estilo:** en `docs/verificacion.md`, la sección «Búsqueda global no circular (v0.7)».

## Tareas en `docs/verificacion.md`

1. **La tabla «Estado de verificación».**
   - La fila de valores publicados pasa a 182 casos y 376 checks, 376 de 376. Di cuántos son del bloque M1: cuéntalos
     en `verification/cases/INDEX.md`, no los estimes.
   - La fila de cSlope como segundo oráculo pasa a 358 de 376. Explica los que cSlope no reproduce solo si lo puedes
     leer en `verification/REPORT.md`; si no, deja la cifra sin explicación y dilo en el informe.
   - Agrega una fila para la batería M1: «cSlope 0.1.0, resistencia de roca y discontinuidades v0.8 (18 modelos, 66
     checks)», **65/66**, con 1 retenido (M1-BB-02 con Spencer en el círculo fijo, E18i), y un enlace a la sección
     nueva.
   - Agrega una fila para los valores publicados del bloque M1 (V100, RocPlane y *Compound*), con COMPOUND-I retenido
     en `verification/pending/M1/` (E18f).
   - Agrega una fila de identidad con la 0.6.0: **0 diferencias en 228 modelos**, con los 4 modelos de campos v0.8
     aparte.
   - La fila «Web y `ogs` (ida y vuelta …)» lleva un total que el test calcula. Córrelo y escribe el número que dé:
     `env -u PYTHONPATH -u PYTHONHOME OGS_BIN=$OGS uv run -q --python 3.13 --no-project --with jsonschema --with pytest
     python -m pytest -q verification/tools/test_web_roundtrip.py`. Si no logras correrlo, deja la fila como está y
     dilo en el informe.
   - La fila «Pruebas automáticas»: pon las cifras de `M1_2_cifras.md` y di que se midieron en `m1-integracion`, antes
     del commit de la versión 0.7.0. El coordinador las vuelve a medir en ese commit.
2. **Sección nueva `## Resistencia de roca y discontinuidades (v0.8)`**, después de «Búsqueda global no circular
   (v0.7)» y antes de «xslope 1.1.0 como columna informativa». Contenido:
   1. Un párrafo de entrada con enlaces a `formato-ogs-json.md#v08-resistencia-de-roca-y-discontinuidades` y a
      `limitaciones.md#resistencia-de-roca-y-discontinuidades-formato-v08-qué-hace-y-qué-no`.
   2. **Casos publicados**, con la tabla de `M1_2_cifras.md`, la fuente de cada uno, la dovela 7 de *Compound* y el
      criterio de un lado de COMPOUND-I (E18f), con su motivo.
   3. **Batería diferencial M1**: los 18 modelos por familia (léelos en `cases_m1/`: Barton-Bandis, curva, moduladora,
      juntas, no drenado y los demás), el criterio E9b sin cambios, y los tres puntos de E18g y E18i:
      - las juntas con escalón, comparadas con 200 dovelas, con la tabla;
      - M1-CUR-02 con la malla de 60 × 60 × 60;
      - el retenido M1-BB-02 con Spencer, con su causa y sus cifras.
   4. **Barton-Bandis frente a cSlope**: cSlope no tiene esa ley; el conversor la muestrea como una curva τ–σ′n, con
      un error ≤ 0,016 %.
   5. **Pruebas del motor**: qué cubren `m1_format.rs`, `m1_joints.rs` y `m1_nonlinear.rs` (identidad con
      Mohr-Coulomb, espejo, signo de la moduladora, dovela 7, RocPlane, V100, determinismo). Lee los nombres de los
      tests; no inventes ninguno.
   6. **Identidad**: 0 diferencias en 228 modelos contra la v0.6.0, también con la versión declarada como `"0.8"`.
   7. **Web**: la paridad de la validación local con el motor, las unidades (FS imperial = FS SI), la ida y vuelta y
      los recorridos `docs/m1/e2e/m1_*.mjs`; la regresión completa da 66 guiones, 1780 OK y 0 FAIL.
3. **«Reproducir».** Agrega los comandos de la batería M1: `m1_oracle.py --check` y `run.py … --require-m1`. Copia la
   forma exacta de los comandos que ya están en esa sección y comprueba cada opción con `--help`.

## Tareas en `docs/desarrollo.md`

1. **«Estructura del repositorio».**
   - En `crates/ogs-core/`, agrega una viñeta para `src/joints.rs` (moduladora, δ, selección y peso t de las juntas) y
     `src/nonlinear.rs` (Barton-Bandis y la curva τ–σ′n: τ y tangente), y di que `strength_loop.rs` es ahora el lazo de
     σ′n de todas las leyes no lineales. Describe lo que hace cada función pública leyendo el código.
   - Agrega la línea de `schema/ogs-0.8.schema.json` con lo que agrega; el 0.8 pasa a ser el vigente, y la línea del
     0.7 deja de decirlo.
   - `docs/tools/validar_ejemplos.py` valida contra el esquema 0.8.
   - `examples/`: agrega `rajo_estratificado.ogs.json`.
   - `briefs/`: agrega `07_CONTRATOS_M1.md` a la lista de contratos.
2. **«Compilar y probar».** El comentario de la aceptación pasa a 376 checks en 182 casos.
3. **«Probar un modelo y validar la documentación».** El comentario del validador pasa al esquema 0.8.
4. **«Identidad con una versión anterior».** Agrega cómo se mide contra la v0.6.0 para el bloque M1. Copia la forma del
   bloque anterior y comprueba las opciones con
   `env -u PYTHONPATH -u PYTHONHOME uv run -q --no-project python verification/tools/identity_vs_baseline.py --help`.
5. **«Compilar la web en local».** Agrega que las pruebas de la web con el motor real de la v0.8 se activan con
   `OGS_V08_ENGINE=1` y `OGS_BIN=<ruta al binario>`, y que los recorridos `docs/m1/e2e/` corren con la misma variable.

## Compuerta

- Cada comando que escribas en un bloque `sh` lo corriste, o comprobaste sus opciones con `--help`. No escribas una
  opción que no exista.
- Cada enlace interno apunta a un título que existe (`grep -n '^## \|^### '`). Los dos enlaces a secciones que
  escriben otros (D1 en `formato-ogs-json.md` y D2 en `limitaciones.md`) usan las anclas que da este brief.
- `git diff --stat m1-integracion..HEAD` muestra solo tus dos archivos, y lo que agregaste no tiene rutas del home.

## Regla de parada

Si una fuente contradice a otra, o un comando no da lo que dice `M1_2_cifras.md`, no elijas ni ajustes la cifra: deja
ese punto sin escribir y repórtalo con el comando y su salida.

## Informe final (corto)

1. Los títulos que agregaste, con su número de línea.
2. Los comandos que corriste y su resultado, en una línea cada uno.
3. Las contradicciones o los datos que faltaron.
4. Los commits (`git log --oneline m1-integracion..HEAD`).
