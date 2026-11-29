# RM1-F · E3: el motor (cierre del lazo, notas de juntas y Barton-Bandis extremo)

Escritor E3 de la tanda de correcciones de la revisión RM1. Tu norma es **E18l** de `briefs/07_CONTRATOS_M1.md`
(léela entera, y también F8.2, F8.3, F8.5, F8.8 y F8.10): §1, §2 y §3 son tuyos.

## Entorno

```sh
export TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch
export CARGO_TARGET_DIR=$TMPDIR/m1-e2-target
cd $HOME/archivos/opengeoslide-wt/m1-e2
```

Primero: `git status --porcelain` vacío y `git merge --ff-only m1-integracion`. Si no es fast-forward, PARA e informa.
Python siempre con `env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project …`.

## Archivos

Solo estos: `crates/ogs-core/src/strength_loop.rs`, `strength.rs`, `joints.rs`, `nonlinear.rs`, `report.rs`, y el
archivo donde vive la lista de notas informativas del motor (si es otro, dilo en el informe); las pruebas de
`crates/ogs-core/tests/m1_*.rs` y `crates/ogs-core/tests/data/m1_nonlinear/`; y, de `verification/differential/run.py`,
**solo** la tupla `OGS_INFORMATIVE_WARNINGS` (agrega `joint_step` y `joint_tie` con su comentario «E18l §2»). Nada más.

## Tareas

1. **E18l §1, el cierre del lazo.** Implementa la condición (b) en `strength_loop.rs`, con las τ de cada ley (Hoek-Brown,
   Barton-Bandis, curva y junta mixta): usa las funciones que ya existen (`barton_bandis_tau`, `shear_normal_tau`, la
   τ de Hoek-Brown, `combine_tau`), no escribas otra fórmula. No cambies 1e-6, las 50 pasadas ni el promedio 0,5.
   - Mide la identidad (compuerta 4). Si cambia algún modelo, restringe el cierre a las dovelas que no son de
     Hoek-Brown puro, como dice §1, mide el mayor residuo de cierre en los modelos Hoek-Brown del corpus y repórtalo.
   - Pruebas de regresión en `tests/m1_nonlinear.rs`, con estos dos modelos en línea, en su círculo fijo y con
     40 dovelas. Cada prueba lee de la salida las dovelas del lazo (`strength.slices`, con `normal_stress`) y los
     `cohesion` y `tan_phi` de `slices`, y comprueba la condición (b) de §1. El FS debe quedar a 1e-4 relativo o menos
     de 0,9998622 y de 1,3116126; o el estado es `not_converged`. Informa cuál de los dos ocurre en cada modelo.
     - `scaled_positive`: `{"format":"opengeoslide","version":"0.8","units":"SI","materials":[{"id":"r","name":"R","model":"shear_normal","unit_weight":19,"strength_curve":[[0,3.749305739163741],[10,30.57554850133318],[20,26.881964928144278],[40,31.500536456515405],[60,10.135065959879563],[100,35.37243096082378],[200,39.86682166216528],[400,43.33433244768487]]}],"regions":[{"material":"r","polygon":[[0,0],[0,15],[15,15],[35,5],[50,5],[50,0]]}],"slope":{"direction":"left_to_right"},"analysis":{"methods":["bishop"],"slices":40,"tolerance":1e-07,"max_iterations":1000,"surface":{"type":"circle","xc":32,"yc":31,"r":26}}}`
     - `weighted`: `{"format":"opengeoslide","version":"0.8","units":"SI","materials":[{"id":"r","name":"R","model":"shear_normal","unit_weight":19,"strength_curve":[[0,4.357],[10,50.472],[20,46.047],[35,44.186],[50,0.754],[65,0.616],[80,57.102],[100,44.281],[150,55.186],[250,41.496]]}],"regions":[{"material":"r","polygon":[[0,0],[0,15],[15,15],[35,5],[50,5],[50,0]]}],"slope":{"direction":"left_to_right"},"analysis":{"methods":["bishop"],"slices":40,"tolerance":1e-07,"max_iterations":1000,"surface":{"type":"circle","xc":32,"yc":31,"r":26}}}`
   - Informa, para los 18 modelos de `verification/differential/cases_m1/` y los 5 métodos, cuántas pasadas daba
     antes (`$TMPDIR/m1-coord/ogs-m1-1/ogs`) y cuántas da ahora, y si cambió algún FS en más de 1e-9 relativo.
2. **E18l §2, las notas `joint_step` y `joint_tie`.** Con sus reglas exactas, en las salidas de cada método donde
   correspondan, en un orden determinista, y en la lista de notas informativas del motor. Pruebas en
   `tests/m1_joints.rs`:
   - un modelo con A = B que la emite y el mismo con A < B que no;
   - dos familias de igual orientación y distinta ley que emiten `joint_tie`, y dos idénticas que no.
3. **E18l §3, Barton-Bandis extremo.** Prueba: φr 30, JRC 0, JCS 1e308, γ 0,001 debe dar el mismo FS (a 1e-12) que un
   Mohr-Coulomb con c 0 y φ 30 en la misma superficie, y las pruebas de hoy de Barton-Bandis siguen exactas.

## Reglas

- Si una prueba muestra que el motor no hace lo que dice E18l, **no debilites la prueba ni cambies una tolerancia**:
  PARA e informa con el modelo y la salida exacta.
- Commits pequeños, con `git add <rutas>` explícitas, mensaje en español que empiece por «M1 E3:». Sin push, sin tags,
  sin tocar `main` ni `m1-integracion`, sin cambiar la configuración de git. No escribas rutas del home en archivos
  versionados. No edites skills ni memoria de Hermes.

## Compuertas (cita la última línea de cada una)

1. `cargo fmt --all --check`
2. `cargo clippy -p ogs-core --all-targets -- -D warnings`
3. `cargo test -p ogs-core --release --no-fail-fast` y lo mismo con `--features parallel` (hoy 925 pasan, 0 fallan y
   3 ignoradas, más las tuyas).
4. Identidad: `cargo build --release -p ogs-cli` y luego
   `env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project python verification/tools/identity_vs_baseline.py --normalize-version --include-reinforced --include-v05
   --with-v06 --include-v06 --base $TMPDIR/m1-base/ogs --new $CARGO_TARGET_DIR/release/ogs --out $TMPDIR/e3-identity`
   debe decir «0 diferencias en 228 modelos». Dale hasta 15 minutos, en primer plano.
5. `OGS_BIN=$CARGO_TARGET_DIR/release/ogs env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with cslope==0.1.0 --with shapely --with jsonschema --with pytest
   python -m pytest -q -p no:cacheprovider verification/differential/test_m1.py verification/differential/test_f3b.py`:
   0 fallas, 1 xfail.
6. `env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with jsonschema python docs/tools/validar_ejemplos.py --ogs $CARGO_TARGET_DIR/release/ogs`: si falla algún
   fragmento porque sus avisos cambiaron, **no edites la documentación**: lista los fragmentos (archivo, línea, avisos
   esperados y obtenidos) en el informe.
7. Si alguna compuerta regenera archivos versionados, restáuralos con `git checkout -- <ruta>`. Worktree limpio al final.

## Informe final (máx. 25 líneas)

Commits; la regla de cierre que quedó (para todas las dovelas o sin Hoek-Brown puro, con la medición); el resultado de
los dos modelos de regresión con sus FS; la tabla de pasadas antes y ahora de la batería (resumida) y los FS que
cambiaron; las pruebas nuevas; las compuertas; los fragmentos de la documentación afectados.
