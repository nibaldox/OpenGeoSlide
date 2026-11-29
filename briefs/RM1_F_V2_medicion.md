# RM1-F · V2: la medición (rampa del conversor, retenido, cierre del oráculo y muestreo)

Escritor V2 de la tanda de correcciones de la revisión RM1. Tu norma es **E18l §4** de `briefs/07_CONTRATOS_M1.md`
(léela entera, y también F8.13 y E18g a E18k).

## Entorno

```sh
export TMPDIR=$HOME/.hermes/profiles/open-geoslide/cache/scratch
cd $HOME/archivos/opengeoslide-wt/m1-v1
export OGS_BIN=$TMPDIR/m1-coord/ogs-m1-1/ogs
```

Primero: `git status --porcelain` vacío y `git merge --ff-only m1-integracion`. Si no es fast-forward, PARA e informa.
Python siempre con `env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with cslope==0.1.0 --with shapely --with jsonschema --with pytest …`.

## Archivos

`verification/harness/to_cslope.py`, `verification/harness/run.py`, `verification/differential/m1_oracle.py`,
`verification/differential/test_m1.py`, `verification/differential/cases_m1/hold.json` y pruebas nuevas en
`verification/`. **No toques** la tupla `OGS_INFORMATIVE_WARNINGS` de `verification/differential/run.py` (es de E3), ni
el motor, ni la web, ni la documentación.

## Tareas (E18l §4)

1. **(a) La rampa.** Lee `JOINT_RAMP_DEG` y la construcción de la moduladora del conversor (`to_cslope.py` 1170 a 1430).
   Agrega la detección de bases dentro de una rampa:
   - en una superficie fija, antes de convertir: la conversión queda no equivalente, por el mecanismo que ya usa el
     conversor para lo no soportado;
   - en una búsqueda: después del cálculo, sobre las dovelas críticas de cSlope, y el check queda «referencia no
     concluyente».

   Prueba con el modelo de la lente A (`step_44.999`, abajo): en superficie fija debe quedar no equivalente. Mide la
   batería: se espera 0 bases en rampa en todos sus checks; si hay alguna, PARA e informa.
   - `step_44.999`: `{"format":"opengeoslide","version":"0.8","units":"SI","materials":[{"id":"r","name":"R","model":"mohr_coulomb","unit_weight":19,"cohesion":20,"friction_angle":40,"joints":[{"dip":45,"dip_direction":"right","a":44.999,"b":44.999,"strength":{"model":"mohr_coulomb","cohesion":10,"friction_angle":20}}]}],"regions":[{"material":"r","polygon":[[0,0],[0,15],[15,15],[35,5],[50,5],[50,0]]}],"slope":{"direction":"left_to_right"},"analysis":{"methods":["spencer","morgenstern_price","janbu_simplified","janbu_corrected"],"slices":40,"tolerance":1e-07,"max_iterations":1000,"surface":{"type":"polyline","points":[[12,15],[19,9],[25,4],[30,4],[38,5]]}}}`
2. **(b) El retenido.** El `xfail` estricto de M1-BB-02 cubre solo Spencer `not_converged` con `no_lambda_root`, por
   ejemplo con un clasificador que lanza una excepción propia y `xfail(strict=True, raises=…)`. Cualquier otro resultado
   falla. Prueba unitaria del clasificador con tres entradas: la causa exacta (se acepta), `converged` con FS 1000 (la
   inyección de la lente A, debe fallar) y `not_converged` con otra causa (debe fallar).
3. **(c) El cierre del oráculo.** En los checks de superficie fija de la batería con leyes no lineales, mide el cierre
   de cSlope por dovela (sus `criticalSlices`: cohesión, ángulo de fricción y esfuerzo normal) contra la ley del modelo.
   Informa el mayor por check. Agrega la clasificación «referencia no concluyente» cuando el cierre relativo pasa de
   1e-3, con su prueba. Se espera 0 en la batería; si hay alguno, PARA e informa antes de cambiar la clasificación.
4. **(d) El muestreo de Barton-Bandis.** Para cada modelo Barton-Bandis de la batería, mide el error relativo del
   muestreo del conversor en los σ′n de las dovelas del lazo de ogs (salida de `$OGS_BIN`) y agrega una prueba de que es
   ≤ 0,02 %. Informa el máximo por modelo y si alguna dovela queda bajo el primer nodo.
5. **Sin cambiar ninguna tolerancia**, y `m1_oracle.py --check` debe seguir diciendo «oracle.json se reproduce sin
   diferencias».

## Reglas

Commits pequeños, con `git add <rutas>` explícitas, mensaje que empiece por «M1 V2:». Sin push, sin tags, sin tocar
`main` ni `m1-integracion`, sin cambiar la configuración de git. Sin rutas del home en archivos versionados. Si un
comando regenera `REPORT.md`, `report.json` u otro archivo versionado con rutas absolutas, restáuralo con
`git checkout -- <ruta>`. No edites skills ni memoria de Hermes.

## Compuertas (cita la última línea)

1. `… python verification/differential/m1_oracle.py --check`: sin diferencias.
2. `… python verification/differential/run.py --ogs $OGS_BIN --out $TMPDIR/v2-diff --require-m1`: salida 0, M1 65/66.
3. `… python -m pytest -q -p no:cacheprovider verification`: 0 fallas, 1 xfail (hoy 1888 pasan sin el paquete de
   Python; informa la cifra nueva). Dale hasta 15 minutos.

## Informe final (máx. 20 líneas)

Commits; por tarea, lo que mediste (bases en rampa, cierre máximo del oráculo por check, error máximo del muestreo por
modelo y dovelas bajo el primer nodo); las pruebas nuevas; las compuertas.
