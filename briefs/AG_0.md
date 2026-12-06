# AG-0 · Formato v0.10, tipos, compuerta, stubs y prueba RED (bloque AG, sub-fase AG-1)

Contrato normativo: `briefs/10_CONTRATOS_AG.md`. Léelo entero; tu parte es F10.1-F10.6, F10.8-F10.10 en lo que toca a
tipos, validación y catálogos, más F10.11 en lo que toca al arnés. Antecedente del mismo trabajo en el bloque anterior:
`briefs/09_CONTRATOS_M2.md` (F9.1 y la ola M2-0) y su historia en git (`git log --oneline -- schema/ogs-0.9.schema.json`).
**No implementas física:** donde la ola 1 calcula, pones un stub que solo se alcanza con su campo presente.

## Entorno

- Worktree `~/archivos/opengeoslide-wt/ag-0`, rama `ag-0` (desde `ag-integracion` `HEAD`). Commits pequeños `AG-0: …`;
  sin push. Autor ya configurado (noreply).
- `CARGO_TARGET_DIR=$TMPDIR/ag-0-target`, con `TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch`. La web en
  `apps/web` (pnpm). Si `node_modules` es un enlace, usa `./node_modules/.bin/{vitest,tsc,vite}`.
- Base de identidad: `~/archivos/opengeoslide-wt/_coord-bin/cand-30805243/ogs` (lee hasta 0.9).
- Comandos en primer plano, uno a la vez, con `timeout`. **Nunca** agregues pruebas con un heredoc de terminal: escribe
  el bloque con la herramienta de archivos y agrégalo con un `cat bloque.rs >> …` corto, o con el parche.
- Antepón `env -u PYTHONPATH -u PYTHONHOME` a todo Python. 0 rutas home absolutas en el repo.
- El NTFS de `~/archivos` se llena de entradas (ENOSPC con espacio libre). No crees árboles de archivos temporales
  dentro del worktree; usa `$TMPDIR`.

## Partes (en este orden; commit al cerrar cada una)

1. **Esquema y tipos.**
   - `schema/ogs-0.10.schema.json`, generado por un script `schema/tools/gen_0_10.py` (o la ruta que ya use el
     repositorio para el 0.9) desde el 0.9: defs nuevas, campos de material, agua y `udl`, y compuerta `allOf` + `if
     version ∈ {anteriores}` + `then` que anula cada campo nuevo.
   - Prueba de que todos los `$defs` del 0.9 y el prefijo `allOf` anterior quedan intactos.
   - Tipos en Rust (`crates/ogs-core/src/model.rs`):
     - `Option<T>` + `skip_serializing_if` y accesores con el valor por omisión;
     - `deny_unknown_fields`;
     - visitante solo de mapa para cada objeto nuevo (un arreglo posicional y `[]` se rechazan, con prueba);
     - `hu` como enum sin etiqueta: número | `"auto"`.
   - Tipos en TS (`apps/web/src/io/types.ts`) y en el `.pyi`/docstring del wheel si existen.
2. **Compuerta y validación.**
   - Compuerta en `loads.rs::validate_document`, con el orden de campos de F10.1.
   - Reglas de F10.2-F10.5 en el motor: exclusiones, ids, «dry» reservado, Hu en [0, 1] y solo con línea, B̄ en [0, 1],
     `excess_pore_pressure` solo en `udl`, `undrained` sin `hu` ni `bbar`, reglas de puntos de la grilla, `extrapolate`
     solo con `tps`, tope de 2000 puntos en `tps`.
   - Una prueba por regla, con el texto del error.
   - Tabla de diferencias conocidas esquema-motor en `verification/tools/test_schema.py`. Agrega los textos de los stubs
     a `STUB_MARKS`.
   - **Auditoría de versiones (F10.1):** busca toda comparación de versiones como cadena o número en Rust, TS, Python,
     `verification/` y `docs/tools/` y llévala a tuplas enteras; prueba 0.9 < 0.10 < 0.11.
   - Las pruebas que usan `"0.10"` como versión futura desconocida pasan a `"0.11"` (busca en `crates/*/tests`,
     `verification/tools`, la web y el wheel).
   - Las herramientas que nombran la versión más nueva aprenden la 0.10: `to_cslope.py` acepta 0.10 sin campos nuevos;
     `docs/tools/validar_ejemplos.py` usa por omisión el esquema 0.10; los ayudantes de versión mínima incorporan la
     tabla campo → versión con todos los campos v0.10, incluido `target.piezometric` dentro del bloque v0.9.
3. **Stubs y catálogos.**
   - Módulos `crates/ogs-core/src/pore.rs` y `crates/ogs-core/src/pore_grid.rs`.
   - Stubs con `todo!("AG-W1a")`, `todo!("AG-W1b")` y `todo!("AG-W1c")`, alcanzables solo con un campo v0.10 presente.
     Como guía:
     - `piezometrics`, `piezometric`, `hu` → W1a;
     - `bbar`, `bbar_fill`, `excess_pore_pressure` → W1b;
     - `pore_grids`, `pore_grid` → W1c.
   - **Firma de cada gancho derivada del prototipo:** lee `docs/ag/prototipos/X56/X56_lib.py` (`proto_slices`, columna
     γsat, Hu, B̄, grilla) y pon en cada firma todo lo que la física lee:
     - el modelo preparado;
     - la dovela con sus bordes;
     - el material de la base;
     - los tramos de la columna por material;
     - las cargas `udl`;
     - la u inicial;
     - un canal de retorno para avisos y conteos.
   - Una sola función de u por material (F10.6), con un stub para lo nuevo. **Sin campos v0.10, debe devolver
     exactamente lo de hoy por el camino de hoy**: si para eso hace falta no llamarla en la ruta v0.9, no la llames.
   - Campo de salida `slices[].pore_excess` (`skip_serializing_if` cero, después de `y_centroid`; arregla los
     literales de `Slice` en las pruebas).
   - Motivo de superficie inválida `pore_grid_outside`, con el patrón de los motivos existentes.
   - Códigos `pond_vs_material_line` y `pore_grid_extrapolated`, en todos estos lugares a la vez (la prueba
     `warnings.test.ts` exige que coincidan):
     - `crates/ogs-core/tests/acceptance.rs::INFORMATIVE_WARNINGS`;
     - `verification/differential/run.py::OGS_INFORMATIVE_WARNINGS`;
     - `apps/web/src/engine/warnings.ts`, con textos en español neutro;
     - la lista E6 de `briefs/00_CONTRATOS.md`. Es la única línea de ese archivo que puedes tocar; agrega también
       `pore_grid_outside` si la lista ya incluye los motivos de invalidez (`m_alpha`, `pole`).
4. **Prueba RED.**
   - `crates/ogs-core/tests/ag_filas.rs` recorre `docs/ag/contrato/filas/*.json` (directorio sustituible con
     `OGS_AG_FILAS`) y soporta las seis puertas de F10.11:
     - `oracle`/`published`: FS del método con `rel_tol`;
     - `identity`: `report_bytes` (serializa ambos informes) o `fos_rel`;
     - `monotonic`;
     - `equilibrium`: residuo global independiente de fuerzas y momentos, el mismo que usan las pruebas de
       equilibrio existentes;
     - `diagnostic`: solo imprime.
   - Cada fila corre dentro de `catch_unwind` y la prueba imprime una tabla `id | puerta | esperado | motor | estado`.
   - Primero parsea con `serde_json::from_value::<Model>` y valida; el RED debe caer en el stub
     (`not yet implemented: AG-W1x`), nunca en el parser.
   - Las filas reales las escribe otro redactor en paralelo (AG-C). Para tu demostración, arma 3-4 filas con la forma
     de F10.11 en `$TMPDIR/ag-0-filas/`, a partir de `docs/ag/prototipos/X56/X56_filas/`: `hu_V082c`, `bbar_V104c`,
     `pz_V066d` y una identidad `hu: 1`. Córrelas con `OGS_AG_FILAS` y muestra que la de identidad `hu: 1` pasa,
     porque es neutra, y que las demás caen en su stub por nombre.
   - Prueba verde: toda fila del directorio parsea y valida.
5. **Identidad y puertas.**
   - `verification/tools/identity_vs_baseline.py`:
     - `--include-v09`: la base nueva lee 0.9, así que se vuelven a incluir los modelos con campos v0.9;
     - separación siempre activa de los modelos con campos v0.10 (por versión declarada **y** por campo), contados
       aparte;
     - variante `--with-v10` (`own@0.10`, `search@0.10`, `fixed@0.10`);
     - cada cambio con su prueba en `test_identity_vs_baseline.py`.
   - Reconstruye el CLI (`cargo build --release -p ogs-cli`) y corre `identity_vs_baseline.py --base <candidato>
     --new $CARGO_TARGET_DIR/release/ogs --include-v09 --with-v10 --normalize-version`. Debe dar **0 diferencias**.
     Imprime cuántas salidas de la base fueron ok y cuántos modelos se saltaron por clase; ninguna clase que la base
     pueda leer puede quedar saltada.
   - Puertas, todas con `--no-fail-fast` mientras exista el RED:
     - `cargo fmt --all --check`;
     - `cargo clippy --workspace --exclude ogs-py --all-targets -- -D warnings`;
     - `cargo test -p ogs-core --release --no-fail-fast`, también con `--features parallel`;
     - `cargo test --workspace --no-fail-fast`;
     - `verification/tools` con pytest;
     - `docs/tools/validar_ejemplos.py --ogs <nuevo>`;
     - web: `vitest run`, con y sin `OGS_BIN` (con el CLI nuevo), más `tsc` y `vite build` (el build en un script en
       segundo plano);
     - suite del wheel si cambiaste el wheel (`maturin build --release` en un venv de `$TMPDIR` y `pytest
       crates/ogs-py/tests`).
   - Compara los fallos por nombre con la lista RED esperada.
6. **Documentación mínima:** en `docs/formato-ogs-json.md`, la sección «Compuerta de versión» con 0.10 y una tabla de
   rechazos de los campos nuevos, con fragmentos verificados (`<!-- ogs-fragmento … esperado=error:… -->`). El resto de
   la documentación es del cierre.

## Reglas

- No elijas física. Si el contrato no alcanza para fijar un tipo o una firma, detente en esa parte, sigue con las otras
  y pregunta en tu informe, con una opción recomendada y su porqué.
- Si una puerta queda roja por algo previo a tu cambio, compruébalo en la base (`ag-integracion`) y dilo con la
  evidencia; no lo arregles.
- **Informe final**, de 15 líneas como máximo:
  - SHA de cada parte;
  - lista RED (nombres);
  - identidad (ok/total y saltados por clase);
  - puertas;
  - preguntas.

Presupuesto: unas 200 iteraciones. Si el corte llega antes, deja commiteado lo hecho y lista lo que falta en orden.
