# Brief M1-0E: formato v0.8, plomería del motor, esquema y RED

Responde en **español neutro, sin voseo**. Escritor: **Opus**.

## Objetivo

Congelar en el motor todo lo que no es la matemática de las leyes nuevas: los tipos, el formato v0.8 con su
validación, la ley de la base y el lazo generalizado (con las ramas de las leyes nuevas llamando a stubs), la salida,
los códigos, el esquema 0.8, la herramienta de identidad con base v0.6.0 y los tests RED de cada capacidad. **Sin la
física de los dos módulos nuevos.** Un modelo sin campos v0.8 tiene que dar la misma salida, byte a byte, que la
v0.6.0.

## Contexto

- Repo: tu worktree `~/archivos/opengeoslide-wt/m1-0e`, rama `m1-0e`, creada desde `m1-integracion`.
- **Contrato normativo:** `briefs/07_CONTRATOS_M1.md`. Lee completas F8.0 a F8.10 y F8.14 antes de empezar, y F8.15
  para ver quién es dueño de qué. Lo marcado «(abierto: X43/X44)» no te afecta.
- **Mapa del motor con `archivo:línea`:** `docs/m1/exploracion/X41.md`, verificado sobre `45b7e2e`. Léelo; te ahorra
  la exploración. También sirven X39 §3 (el lazo de Hoek-Brown) y X38 §3 y X40 §3.4 (las convenciones de cSlope, solo
  como referencia).
- **En paralelo**, otro escritor (M1-0W) hace la parte web en su worktree. No toques `apps/web`.
- **Mensaje de versión desconocida**, igual en Rust, Python y la web:
  `version debe ser "0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7" o "0.8", no "<x>"`.

## Archivos

**Tuyos:**
- `crates/ogs-core/src/`:
  - `model.rs`, `loads.rs`, `strength.rs`, `strength_loop.rs`, `slicer.rs` (base, contacto y caras), `shansep.rs`,
    `global.rs` (`rho`), `crack.rs`, `reinforcement.rs` (la rama de los pilotes) y `report.rs`;
  - `lib.rs`, solo si hace falta (dilo en el informe);
  - los módulos nuevos `joints.rs` y `nonlinear.rs`, **solo con las firmas y los stubs**.
- `crates/ogs-core/tests/`:
  - el nuevo `m1_format.rs`;
  - los RED `m1_joints.rs` y `m1_nonlinear.rs`, que después heredan E1 y E2;
  - `acceptance.rs` (los códigos nuevos en `INFORMATIVE_WARNINGS`);
  - los tests existentes que usan `"0.8"` como versión desconocida, que pasan a `"0.9"`, y los que comparan el
    mensaje de la lista de versiones.
- `crates/ogs-cli/src/` (`USAGE` y su test; `bench.rs` si hace falta) y `crates/ogs-py/` (solo los tests que comparan
  el mensaje de versión y los tipos del docstring).
- `schema/ogs-0.8.schema.json`, nuevo, y `verification/tools/test_schema.py` (tablas v0.8; la versión futura pasa a
  `"0.9"`).
- `verification/tools/identity_vs_baseline.py` y su test: la base pasa a ser la v0.6.0 y se agrega la variante
  `@0.8`. Revisa si con esa base sobran los saltos por versión (D-X41-6, X41 §6) y elimínalos solo si la cobertura
  sube sin perder modelos.
- `docs/tools/validar_ejemplos.py`, solo el esquema por defecto si lo exige el gate.

**Protegidos:** `apps/web/**`, el resto de `verification/`, `briefs/**`, `docs/**` (salvo lo de arriba), `examples/`,
`CHANGELOG.md`, `Cargo.toml`/`Cargo.lock` (no agregues dependencias).

## Qué hacer

1. **`model.rs`:** los tipos de F8.9, con `skip_serializing_if` en todo campo nuevo y `deny_unknown_fields` en los
   objetos nuevos. `FORMAT_VERSION_V08`.
2. **`loads.rs`:**
   - la lista de versiones con 0.8 y todas las puertas anteriores abiertas a 0.8;
   - `first_v08_field` con el orden de F8.1;
   - las validaciones de F8.2 a F8.7, con los mensajes del contrato. Los requeridos, los prohibidos (mensaje de F3.2,
     en las dos direcciones), los rangos, las formas de las listas y las combinaciones.
3. **`strength.rs`:**
   - `StrengthLaw::{BartonBandis, ShearNormal}`;
   - `ResolvedMaterial` con el φ del dato, la moduladora, las juntas resueltas y la residual ya aplicada (F8.6). La
     residual la implementas tú completa, porque es un cambio de valores al resolver;
   - `base_law`, `BaseLaw`, `tangent` y `tau` de F8.9, y las ramas de `resolve` y `face_tau`;
   - todo cálculo propio de una ley nueva delega en `joints::…` o en `nonlinear::…`.
4. **Módulos nuevos, con firmas documentadas y stubs.** Documenta cada firma con su sección del contrato; quien la
   llene no la puede cambiar sin enmienda. Piensa bien los argumentos.
   - `joints.rs`, con `todo!("M1-E1")`:
     - la interpolación de la moduladora: `modifier(points, alpha_deg) -> f`;
     - `delta(theta_b, dip, dir) -> δ`;
     - la selección de la familia y t;
     - la combinación de dos tangentes y de dos τ.
   - `nonlinear.rs`, con `todo!("M1-E2")`: τ y la tangente de Barton-Bandis y de la curva.
5. **`slicer.rs`:**
   - la base (`:791`) y el contacto (`:959-1036`) usan `base_law`. La ley de la matriz sin moduladora ni juntas tiene
     que seguir por el camino de hoy, bit a bit;
   - las caras (`:1340-1380`) pasan las leyes nuevas por `face_tau`.
6. **`strength_loop.rs`:** generalízalo como F8.8. Las dovelas de Hoek-Brown sin juntas tienen que hacer exactamente
   las mismas operaciones, en el mismo orden, que hoy. Avisos y estados de F8.10.
7. **`shansep.rs`, `global.rs`, `crack.rs` y `reinforcement.rs`:** F8.4 (el factor de SHANSEP) y F8.9 (la ley de la
   matriz en ρ, la grieta y los pilotes).
8. **`report.rs`:** las variantes de F8.10, que se omiten cuando no hay nada.
9. **Códigos de F8.10** en la lista E6 (`00_CONTRATOS.md` no lo edites: proponlo en el informe) y en
   `INFORMATIVE_WARNINGS`.
10. **El esquema 0.8** y sus tablas en `test_schema.py`, con la tabla «campo → versión» de F8.1.
11. **CLI:** `USAGE` y su test.
12. **Tests:**
    - **`m1_format.rs`:**
      - cada campo de F8.1 con una versión menor da su error, en el orden del contrato;
      - cada regla de F8.2 a F8.7;
      - la ida y vuelta de `serde_json` de cada tipo nuevo, con los opcionales presentes y ausentes;
      - la residual de F8.6, incluidas las dos identidades de G2 que dependen de ella (residual igual al pico, y el
        estado residual igual al Mohr-Coulomb con los valores residuales);
      - un modelo v0.7 cualquiera de `verification/cases`, con `"version"` cambiado a `"0.8"`, da la misma salida.
    - **RED en `m1_joints.rs` y `m1_nonlinear.rs`:** los tests de las identidades y del espejo de G2 y G3, con sus
      tolerancias, más los de valor de F8.2 a F8.5 que salgan del contrato con números calculables a mano. Algunos
      ejemplos:
      - la tangente de Barton-Bandis en σ′n = 1 y 1000 kPa con φr 30, JRC 8 y JCS 50 000 (X39 §1: s = 2,0079 y
        0,83642);
      - δ para pares de rectas;
      - t en los bordes de la ventana;
      - la regla de la secante de la curva.

      Cada test nombra su sección del contrato y falla con el `todo!` que corresponde. E1 y E2 los ponen en verde sin
      cambiar su aserción; si una aserción está mal, la corrige el coordinador con una enmienda.
    - **Test de stub:** un modelo válido con cada capacidad llega a su `todo!` (`#[should_panic(expected = "M1-E1")]`,
      etc.).
13. **Identidad contra la v0.6.0** (gate de abajo): 0 diferencias.

## Gates

Desde tu worktree, con `export TMPDIR=/home/xodla/.hermes/profiles/open-geoslide/cache/scratch` y
`export CARGO_TARGET_DIR=$TMPDIR/m1-0e-target`:

```bash
cargo fmt --all --check
cargo clippy --workspace --exclude ogs-py --all-targets -- -D warnings
cargo test -p ogs-core --release --no-fail-fast            # falla solo en los RED de m1_joints.rs y m1_nonlinear.rs
cargo test -p ogs-core --release --no-fail-fast --features parallel
cargo test -p ogs-core --release --test acceptance -- --nocapture | tail -3   # «<n> checks, 0 failures»
cargo test --workspace --exclude ogs-py --release
cargo build --release -p ogs-cli
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with cslope==0.1.0 --with shapely \
  --with jsonschema --with pytest python -m pytest -q verification
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project python \
  verification/tools/identity_vs_baseline.py --normalize-version --include-reinforced --include-v05 --with-v06 \
  --include-v06 --base $TMPDIR/m1-base/ogs --new $CARGO_TARGET_DIR/release/ogs --out $TMPDIR/m1-0e-identity
```

- `$TMPDIR/m1-base/ogs` es el CLI de la v0.6.0 (`--version` → `ogs 0.6.0`). **No lo reemplaces.**
- La identidad tiene que dar **0 diferencias** sin agregar entradas a `identity_exceptions.json`, en el modo normal y
  en la variante `@0.8`. Si da otra cosa, detente y repórtalo con los nombres de los modelos.
- Lista los RED que fallan, con su nombre: tienen que ser exactamente los de `m1_joints.rs` y `m1_nonlinear.rs`.
- Un gate que no imprime nada es una falla: revisa el código de salida.

## Reglas

- Commits en tu rama, con rutas explícitas (`git add <rutas>`) y la identidad del repo. **Sin push, sin tags, sin
  tocar `main` ni `m1-integracion`.**
- Si un criterio del contrato no se puede cumplir, o el contrato es ambiguo, **detente y repórtalo** con la cita y la
  evidencia. No inventes una regla. Las decisiones pequeñas de implementación que no cambian la salida van en el
  informe.
- No edites `CHANGELOG.md`: propón tus líneas en el informe.
- **Prioridad si te quedas sin iteraciones:**
  1. tipos y validación, con sus tests;
  2. la ley de la base, el lazo y los stubs, con la identidad;
  3. la salida y los códigos;
  4. los RED;
  5. el esquema;
  6. la CLI y el wheel.

## Informe final

- los commits (hash y mensaje) y los archivos tocados;
- la salida resumida de cada gate, con las cifras: tests, checks, diferencias de identidad y la lista de RED;
- las firmas públicas nuevas, copiadas del código, para la enmienda E18a;
- las decisiones de implementación y cualquier ambigüedad del contrato, con la cita;
- las líneas propuestas para el CHANGELOG y para la lista E6.
