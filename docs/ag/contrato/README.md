# Filas de aceptación de AG-1 (presión de poros, formato v0.10)

Generado por `build_filas.py` (no editar a mano). Contrato: `briefs/10_CONTRATOS_AG.md`, F10.1 y F10.11. Evidencia de partida: `docs/ag/prototipos/X56/`.

## Regenerar y comprobar

```bash
env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python docs/ag/contrato/build_filas.py          # escribe filas/, INDEX.json, base_ok.json, README.md
env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python docs/ag/contrato/build_filas.py --check  # regenera en memoria; sale con 1 si algo difiere
```

Entorno: `TMPDIR`, `CSLOPE_SRC` (clon de cSlope en `0f07e7a`; por omisión `$TMPDIR/cslope-src`), `OGS_CANDIDATE` (CLI del candidato `30805243`; por omisión el de `X56_lib`) y `OGS_V07` (solo D1). Dos corridas seguidas dan los mismos bytes; las filas no llevan tiempos, fechas ni rutas. `--no-candidate` omite `base_ok.json`.

## Convenciones

- **Cifras recalculadas:** cada `expected.fos` de oráculo es la cifra de cSlope (0.1.0, `0f07e7a`) recalculada por el generador con N = 400 dovelas y el círculo fijo de la fila; `rel_tol` 1e-3. Las filas `published` llevan la cifra publicada y `rel_tol` 1e-2 (fijo) o 2e-2 (búsqueda). Las filas de diagnóstico no llevan `expected`.
- **Dovelas:** 400 en las filas de oráculo, en las publicadas de círculo fijo y en los diagnósticos con círculo fijo y oráculo; 50 en identidad, monotonía, equilibrio y búsquedas; las de Slide2 en `pub_grid_S2_13` (25), `grid_S2_12` (30) y D1 (40).
- **`analysis.tolerance`:** 1e-12 en los círculos fijos (Bishop), 1e-09 en Spencer y Morgenstern-Price; las búsquedas conservan 1e-5.
- **Wrapper de `X56_lib`:** se importa por ruta (sin copiarlo ni editarlo) y se reasignan sus globales `REPO` (casos y harness de este worktree), `WORK` y `PROBLEMS_TS`; también se importa `X56_run` solo por sus constructores de modelos (`v066d_model`, `mina_rows`).
- **Traducciones X56 → F10.1:** `pore_grids[].outside: "secondary"` pasa a `"extrapolate"` (TPS global); la línea con id «dry» de V066d se quita (palabra reservada, F10.2); las piezométricas «dry» se declaran solo como `piezometric: "dry"`.
- **Marcas:** una fila se marca si la cifra de cSlope por la conversión (`to_cslope_v10`) y por la definición propia del corpus (`problems.ts`, como `coord_probe_oracle.py`) difieren en más de 1e-5; el detalle va en `oracle.settings.corpus`. Las filas `solo_slide2` (#10, #11, #13 con la geometría del `.sli`) no entran al repositorio.

## Filas

| id | gate | capability | N | expected | cSlope (corpus) | publicado | nota |
|---|---|---|---:|---|---|---|---|
| `bbar_V104b` | oracle | bbar | 400 | 1,76331 (±1e-3) | 1,76331 / 1,76331 (+0.0e+00) | 1,770 | B̄ por el peso del relleno (`bbar_fill`) |
| `bbar_V104c` | oracle | bbar | 400 | 1,46167 (±1e-3) | 1,46167 / 1,46167 (+0.0e+00) | 1,470 | Más una carga de 10 kPa en la cresta con `excess_pore_pressure` |
| `bbar_V104d` | oracle | bbar | 400 | 1,33227 (±1e-3) | 1,33227 / 1,33227 (+0.0e+00) | 1,330 | Más `ru` = 0,4 en el relleno (A2: aditivo) |
| `bbar_regla_zona_u_inicial` | diagnostic | bbar | 400 | — | 1,96339 | — | Decisión del usuario → E20a (regla de zona de B̄) |
| `bbar_ru_y_bbar_mismo_material` | diagnostic | bbar | 400 | — | 1,43968 | — | Diagnóstico: cSlope usa como u inicial de la regla solo la línea (con `ru` y línea seca no hay exceso de carga); Slide2 admite exceso con Ru |
| `d1_pilote_ru_agua_embalsada` | diagnostic | consumers | 40 | — | 2,96666 | — | Decisión del usuario → E20a (D1) |
| `eq_bbar_V104c` | equilibrium | bbar | 50 | res. < 1e-06 | — | — | No se asevera el FS: la puerta pide un residuo global independiente < 1e-6 con cada método |
| `eq_hu_V082c` | equilibrium | hu | 50 | res. < 1e-06 | — | — | No se asevera el FS: la puerta pide un residuo global independiente < 1e-6 con cada método |
| `grid_S2_12` | diagnostic | pore_grid | 30 | — | — | 1,069 | Retenido (F10.11, tercera pata): −5,3 % con TPS, sin causa identificada |
| `grid_identidad_desde_linea` | identity | pore_grid | 50 | fos_rel ≤ 1e-12 | — | — | Carga total H = y_línea(x) en 15 cotas (0-35) con columnas en los vértices de la línea (más una fila sobre la línea): TIN es exacto (0 a 1,6 |
| `hu_V051` | oracle | hu | 400 | 1,11041 (±1e-3) | 1,11041 | 0,707 | La cifra publicada de V051 (0,707) es Spencer no circular optimizado: no es comparable con esta fila Bishop circular; se prueba al integrar  |
| `hu_V082a` | oracle | hu | 400 | 1,53373 (±1e-3) | 1,53373 / 1,53373 (+0.0e+00) | 1,532 | V082a hoy corre con la altura vertical y la nota PHREATIC_NOTE; con Hu `auto` pasa a v0.10 |
| `hu_V082b` | oracle | hu | 400 | 1,51254 (±1e-3) | 1,51254 / 1,51254 (+0.0e+00) | 1,511 | V082b hoy corre con la altura vertical y la nota PHREATIC_NOTE; con Hu `auto` pasa a v0.10 |
| `hu_V082c` | oracle | hu | 400 | 1,39583 (±1e-3) | 1,39583 / 1,39583 (-1.4e-08) | 1,396 | V082c está retenido hoy por el material `undrained` con su = 0 (capa de resistencia cero); el motor lo acepta |
| `hu_fuera_de_rango` | oracle | hu | 400 | 1,44356 (±1e-3) | 1,44356 | — | Fuera del rango de la línea: prolongación horizontal y aviso de prolongación (F10.2.3); los vértices de la línea son bordes de dovela (F10.2 |
| `id_bbar0` | identity | bbar | 50 | report_bytes ≤ 0 | — | — | `bbar: 0` debe dar los mismos bytes de informe que el modelo sin el campo |
| `id_espejo_bbar` | identity | bbar | 50 | fos_rel ≤ 1e-09 | — | — | El espejo refleja la carga (x1, x2), el relleno y la dirección (right_to_left -> left_to_right) |
| `id_espejo_hu_auto` | identity | hu | 50 | fos_rel ≤ 1e-09 | — | — | El espejo refleja regiones, línea, círculo y dirección (auto); Hu `auto` usa cos²α, que no cambia con el signo de la pendiente |
| `id_espejo_lineas` | identity | piezometrics | 50 | fos_rel ≤ 1e-09 | — | — | El espejo invierte el orden de cada línea (por defecto y por material) para que x crezca |
| `id_excess_false` | identity | bbar | 50 | report_bytes ≤ 0 | — | — | `excess_pore_pressure: false` debe dar los mismos bytes de informe que el modelo sin el campo; los materiales conservan `bbar` y `bbar_fill` |
| `id_hu1` | identity | hu | 50 | report_bytes ≤ 0 | — | — | `hu: 1` debe dar los mismos bytes de informe que el modelo sin el campo |
| `id_linea_igual_defecto` | identity | piezometrics | 50 | report_bytes ≤ 0 | — | — | Una línea propia idéntica a la por defecto debe dar los mismos bytes de informe que el modelo sin el campo (cada vértice sigue siendo borde  |
| `mono_bbar_V104b` | monotonic | bbar | 50 | serie non_increasing | — | — | Más B̄, más exceso de presión por el peso del relleno: el FS no crece |
| `mono_hu_V082c` | monotonic | hu | 50 | serie non_increasing | — | — | Más Hu, más presión: el FS no crece |
| `mono_linea_mina_2u` | monotonic | piezometrics | 50 | serie non_increasing | — | — | La línea propia de la unidad B sube 0, 8 y 16 m: más presión y más γsat; el FS no crece (círculo fijo) |
| `pub_bbar_V104b_busqueda` | published | bbar | 50 | 1,77000 (±2e-2) | 1,76366 | 1,770 | Búsqueda circular del caso V104a (50 dovelas) |
| `pub_bbar_V104c_busqueda` | published | bbar | 50 | 1,47000 (±2e-2) | 1,46189 | 1,470 | Búsqueda circular del caso V104a (50 dovelas) |
| `pub_bbar_V104d_busqueda` | published | bbar | 50 | 1,33000 (±2e-2) | 1,33233 | 1,330 | Búsqueda circular del caso V104a (50 dovelas) |
| `pub_grid_S2_13` | published | pore_grid | 25 | 1,31400 (±1e-2) | — | 1,314 | Traducción X56: `outside: "secondary"` -> `"extrapolate"` (TPS global; las bases entre y = 7,2 y la freática en y = 8 quedan sobre la envolv |
| `pub_hu_V082a` | published | hu | 400 | 1,53200 (±1e-2) | 1,53373 / 1,53373 (+0.0e+00) | 1,532 | Misma geometría y círculo que hu_V082a; el esperado es la cifra publicada de Slide2 (Bishop) |
| `pub_hu_V082b` | published | hu | 400 | 1,51100 (±1e-2) | 1,51254 / 1,51254 (+0.0e+00) | 1,511 | Misma geometría y círculo que hu_V082b; el esperado es la cifra publicada de Slide2 (Bishop) |
| `pub_hu_V082c` | published | hu | 400 | 1,39600 (±1e-2) | 1,39583 / 1,39583 (-1.4e-08) | 1,396 | Misma geometría y círculo que hu_V082c; el esperado es la cifra publicada de Slide2 (Bishop) |
| `pub_hu_V082d_busqueda` | published | hu | 50 | 1,37600 (±2e-2) | 1,36935 | 1,376 | Búsqueda circular con límites de entrada y salida, 50 dovelas (como los casos del repo) |
| `pz_V066d` | oracle | piezometrics | 400 | 1,01006 (±1e-3) | 1,01006 / 1,01006 (-1.6e-06) | 1,010 | Reproduce V066d (publicado 1,01, Program D) con una línea `dry` en relleno y bloques |
| `pz_agua_libre_A3` | diagnostic | piezometrics | 400 | — | 0,94931 | — | Diagnóstico (no se asevera hasta E20a): A3 = Slide2 (solo la línea por defecto crea agua libre); cSlope toma la línea del material de la sup |
| `pz_mina_2u_busqueda` | diagnostic | piezometrics | 50 | — | 0,80116 | — | Búsqueda minera: se corre y se imprime; no se asevera (F10.11) |
| `pz_mina_2u_fijo` | oracle | piezometrics | 400 | 0,92536 (±1e-3) | 0,92536 | — | Modelo sintético de X56 (SI) |
| `pz_mina_seca_busqueda` | diagnostic | piezometrics | 50 | — | 1,17627 | — | Búsqueda minera: se corre y se imprime; no se asevera (F10.11) |
| `pz_mina_seca_fijo` | oracle | piezometrics | 400 | 1,18961 (±1e-3) | 1,18961 | — | Modelo sintético de X56 (SI) |
| `pz_regla_columna_gsat` | oracle | piezometrics | 400 | 0,92536 (±1e-3) | 0,92536 | — | Con N = 400 la regla «tramo» queda en el piso (F10.2.5); la alternativa «línea de la base» (cifra en `prototype.fos_regla_base`) queda ≈ 15  |

`cSlope (corpus)`: cifra de la conversión / cifra de la definición propia del corpus (desviación relativa); solo en V066d, V082a-c y V104b-d.

## Cuenta por puerta

| puerta | filas |
|---|---:|
| oracle | 12 |
| published | 8 |
| identity | 8 |
| monotonic | 3 |
| equilibrium | 2 |
| diagnostic | 7 |
| **total** | **40** |

## Filas marcadas

Ninguna: las siete cifras del corpus de cSlope (V066d, V082a-c, V104b-d) coinciden con la conversión a ≤ 1e-5.

## Diferencias contra X56

Cifras que X56 registra para la misma fila, recalculadas aquí con los mismos ajustes (los círculos y las dovelas son los de X56; V066d se compara con N = 50).

Cifras comparadas: 64; con desviación relativa > 1e-9: 0.

| fila | cifra | aquí | X56 | desv. relativa |
|---|---|---:|---:|---:|
| `bbar_regla_zona_u_inicial` | prototipo V104c none | 1.6533126771 | 1.6533126771 | +2.9e-11 |
| `bbar_regla_zona_u_inicial` | prototipo V104d none | 1.4426373292 | 1.4426373292 | -2.6e-11 |
| `bbar_regla_zona_u_inicial` | prototipo V104d load_only | 1.4426373292 | 1.4426373292 | -2.6e-11 |
| `bbar_regla_zona_u_inicial` | prototipo V104d all | 1.4426373292 | 1.4426373292 | -2.6e-11 |
| `bbar_regla_zona_u_inicial` | prototipo V104c all | 2.3220341537 | 2.3220341537 | -2.1e-11 |
| `bbar_ru_y_bbar_mismo_material` | prototipo line/load_only | 1.4396802915 | 1.4396802915 | +1.9e-11 |
| `bbar_ru_y_bbar_mismo_material` | prototipo line/all | 2.0776011866 | 2.0776011866 | +1.6e-11 |
| `d1_pilote_ru_agua_embalsada` | FS estimado con la regla | 2.8536983966 | 2.8536983965 | +9.2e-12 |
| `bbar_regla_zona_u_inicial` | prototipo V104b none | 1.9633960645 | 1.9633960645 | +7.2e-12 |
| `bbar_regla_zona_u_inicial` | prototipo V104b load_only | 1.9633960645 | 1.9633960645 | +7.2e-12 |
| `bbar_regla_zona_u_inicial` | prototipo V104b all | 2.7092162613 | 2.7092162613 | +3.9e-12 |
| `bbar_ru_y_bbar_mismo_material` | prototipo line+ru/load_only | 1.3983450076 | 1.3983450076 | -3.0e-12 |

(Se listan las 12 mayores desviaciones.)

## Comprobación con el CLI del candidato (`base_ok.json`)

Cada fila, con los campos v0.10 quitados y la versión 0.9, corre en el candidato `30805243` (ogs-core 0.7.0). Errores: 0 de 40. Sirve para ver qué cambia cada campo; no es una referencia. `identidad_parte_comun` demuestra que la parte común de cada par de identidad da los mismos bytes de informe.

