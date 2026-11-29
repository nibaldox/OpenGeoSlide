# RM1-F · D5: la documentación de la tanda de correcciones

Escritor D5. Tu norma es **E18l §6** de `briefs/07_CONTRATOS_M1.md`, con las cifras de E18l §0 y §2 y de E18m §2 (lee
E18l y E18m enteras). Las cifras que no están ahí son las de este brief, medidas por el coordinador y por los escritores
E3 y V2; no estimes ninguna.

## Entorno

```sh
export TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch
export OGS=$TMPDIR/m1-coord/ogs-rm1f/ogs      # el CLI con la tanda integrada (4989d68)
cd $HOME/archivos/opengeoslide-wt/m1-d2
```

Primero: `git status --porcelain` vacío y `git merge --ff-only m1-integracion`. Si no es fast-forward, PARA e informa.

## Archivos

Solo `docs/limitaciones.md`, `docs/formato-ogs-json.md` y `docs/verificacion.md`. Ni el README, ni el CHANGELOG (es
del coordinador), ni código.

## Tareas

1. **`docs/limitaciones.md`, sección «Resistencia de roca y discontinuidades (formato v0.8)».**
   - **§3, escalón.** Reemplaza la recomendación «use una ventana con a < b, o 100 dovelas o más» por la de E18l §5
     (la de la ayuda). Agrega la tabla de E18l §2 con el rajo y la junta de la lente B, y las dos cifras con A < B.
     Conserva la tabla de la batería con 200 dovelas. Di que el motor emite la nota `joint_step` y que la web la
     muestra como aviso, también en Diagnósticos antes de calcular.
   - **Sección nueva, «Dos familias con la misma orientación».** La regla (gobierna la de menor índice, E18a), las cifras
     de E18l §2 (0,89990 frente a 0,14015 y 2,68272 frente a 0,62444), la nota `joint_tie` y el aviso local de la web.
     Recomienda poner primero la familia que corresponda o comparar los dos órdenes.
   - **Sección nueva, «Curvas τ–σ′n que bajan».** El hallazgo de E18l §0: con una curva que baja, el punto fijo del
     lazo puede no ser único. Las cifras de `weighted`: 1,22281 con 39 dovelas, 1,29844 con 41 y, con 40, 1,31161 tras
     la corrección (antes 1,30969, que se detenía en la pasada 6); cSlope 1,21321 y 1,21533 con 39 y 40. El aviso local
     de la web. Recomienda curvas que no bajen.
   - **Sección nueva, «Cierre del lazo de σ′n».** La regla de E18l §1 (las dos condiciones). Antes de la v0.7.0 el lazo
     se detenía solo por ΔFS: `scaled_positive` daba 1,00005 en 13 pasadas, con una dovela 9,5 % sobre su ley según la
     revisión; ahora da 0,9998617 en 30. Vale para todas las leyes, también Hoek-Brown, y la identidad con la 0.6.0 sigue en 0 diferencias
     en 228 modelos. En la batería M1 solo cambió M1-CUR-02 con Morgenstern-Price (de 6 a 10 pasadas, 9,6·10⁻⁸
     relativo).
   - **§11, verificación con límites.** Agrega la medición de E18m §2: rampa del conversor (0 dovelas en la rampa, las
     del borde), cierre del oráculo (máximo 9,95·10⁻⁴) y muestreo de Barton-Bandis (máximo 0,0147 %). Donde diga que el
     muestreo queda «≤ 0,016 %» como cota general, di que es la medida en los modelos de la batería.
   - Numera las secciones nuevas siguiendo la numeración actual, y actualiza el párrafo inicial: «enmiendas E18a a
     E18k» pasa a «E18a a E18m».
2. **`docs/formato-ogs-json.md`, sección v0.8.** Agrega las notas `joint_step` y `joint_tie` donde están las demás
   notas de la v0.8 (`nonlinear_tension`, `shear_normal_extrapolated`), con su regla exacta (E18l §2). Agrega a «Lazo
   de σ′n» la condición de cierre (E18l §1). Agrega un fragmento ejecutable de `joint_step`: el ejemplo de juntas que ya
   tengas con A = B, o uno nuevo, con `avisos=` que la incluya; confirma con `$OGS` sus FS antes de escribirlos.
3. **`docs/verificacion.md`.** En la sección del bloque M1, las mediciones de E18m §2 y las pruebas nuevas:
   `test_m1_medicion.py` (7 pruebas) y el clasificador del retenido (`raises=RetainedFailure`), y en el motor
   `e18l_s1_regression_scaled_positive`, `e18l_s1_regression_weighted`, las 2 de §3 y las 3 de §2. Si citas el total
   del motor, es `cargo test -p ogs-core`: 932 pruebas; no cites otros totales de compuertas (el coordinador los pone
   al cerrar). Comprueba que esos nombres de pruebas existen (`grep`) antes de citarlos.

## Compuertas

1. `env -u PYTHONPATH -u PYTHONHOME uv run -q --no-project --with jsonschema python docs/tools/validar_ejemplos.py --ogs $OGS`:
   «OK», con un fragmento más por cada uno que agregues (hoy 20 ejemplos y 158 fragmentos).
2. `python3 $TMPDIR/m1-coord/check_links.py . $HOME/archivos/opengeoslide`: «nuevos: 0».
3. `git diff m1-integracion | grep '^+' | grep -c '/ho[m]e/'`: 0.

## Reglas

Commits por archivo, con `git add <ruta>`, mensaje que empiece por «M1-2 D5:». Sin push, sin tags, sin tocar `main` ni
`m1-integracion`, sin cambiar la configuración de git. Español neutro, sin voseo; el estilo de los documentos que ya
existen. Si una cifra de este brief no coincide con lo que mides, **PARA** e informa ambas. No edites skills ni memoria
de Hermes.

## Informe final (máx. 12 líneas)

Commits; qué secciones agregaste o cambiaste en cada archivo; el fragmento nuevo con su FS; las tres compuertas.
