# Filas de aceptación de AG-1 (presión de poros) y AG-2 (desembalse rápido), formato v0.10

Generado por `build_filas.py` y su hermano `build_filas_ag2.py` (no editar a mano). Contrato: `briefs/10_CONTRATOS_AG.md`, F10.1 y F10.11. Evidencia de partida: `docs/ag/prototipos/X56/`.

## Regenerar y comprobar

```bash
env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python docs/ag/contrato/build_filas.py          # escribe filas/, filas_ag2/, INDEX.json, base_ok.json, drawdown_unidades.json, README.md
env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python docs/ag/contrato/build_filas.py --check  # regenera en memoria; sale con 1 si algo difiere
env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python docs/ag/contrato/build_filas_ag2.py      # solo AG-2: filas_ag2/ y drawdown_unidades.json (con --check, solo esos)
```

Entorno: `TMPDIR`, `CSLOPE_SRC` (clon de cSlope en `0f07e7a`; por omisión `$TMPDIR/cslope-src`), `OGS_CANDIDATE` (CLI del candidato `30805243`; por omisión el de `X56_lib`) `OGS_V07` (solo D1), `ORACLE_SRC` (checkout de cSlope en `0f07e7a` con su WASM; por omisión `$TMPDIR/cslope-src`) y `NODE` (AG-2). Dos corridas seguidas dan los mismos bytes; las filas no llevan tiempos, fechas ni rutas. `--no-candidate` omite `base_ok.json`.

## Convenciones

- **Cifras recalculadas:** cada `expected.fos` de oráculo es la cifra de cSlope (0.1.0, `0f07e7a`) recalculada por el generador con N = 400 dovelas y el círculo fijo de la fila; `rel_tol` 1e-3, salvo `pz_regla_columna_gsat` (3e-4, F10.11: discrimina la regla alternativa «base», +9,9e-4). Las filas `published` llevan la cifra publicada y `rel_tol` 1e-2 (fijo) o 2e-2 (búsqueda). Las filas de diagnóstico no llevan `expected`.
- **Dovelas:** 400 en las filas de oráculo, en las publicadas de círculo fijo y en los diagnósticos con círculo fijo y oráculo; 50 en identidad, monotonía, equilibrio y búsquedas; las de Slide2 en `grid_S2_12` (30) y D1 (40); `pub_grid_S2_13`, con 400 (E20o).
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
| `pub_grid_S2_13` | published | pore_grid | 400 | 1,31400 (±1e-2) | — | 1,314 | Traducción X56: `outside: "secondary"` -> `"extrapolate"` (TPS global; las bases entre y = 7,2 y la freática en y = 8 quedan sobre la envolv |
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
| `pz_regla_columna_gsat` | oracle | piezometrics | 400 | 0,92536 (±3e-4) | 0,92536 | — | rel_tol 3e-4 (F10.11), no 1e-3: con N = 400 la regla adoptada «tramo» (cada tramo pesa γsat bajo la línea de su material; F10.2.5) queda en  |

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

## Filas de AG-2 (desembalse rápido, E20b): `filas_ag2/`

Generadas por `build_filas_ag2.py` (hermano de `build_filas.py`; `build_filas.py` escribe este README y su `--check` cubre `filas_ag2/` y `drawdown_unidades.json`). Contrato: `briefs/10_CONTRATOS_AG.md`, E20b §1-§8 y F10.11 (puertas `prototype` y `bound`). Evidencia de partida: `docs/ag/prototipos/X57/` (`X57_lib.py`, `X57_cases.py` y `X57_run.py` se importan por ruta, sin editarlos). Van aparte porque los tipos de AG-0 todavía no leen `rapid_drawdown`: AG2-0 las conecta al arnés.

Convenciones propias de AG-2:

- **Formato:** `analysis.rapid_drawdown = {method, piezometric_line_before}` y `materials[].drawdown = {c_r, phi_r}`; con `method: "bbar"`, `materials[].bbar`. `water.piezometric_line` es la línea de después. Del borrador de X57 se quitaron `stage3`, `kc_policy`, `interslice` y `theta` (el 1970 con el sueco modificado va a B5).
- **Unidades:** pies, pcf y psf (γw = 62,4), como el EM y X57 (`units: "imperial"`).
- **`analysis.tolerance`:** 1e-12 en las filas de prototipo, publicadas, identidad, cota y diagnóstico (el esperado es la raíz y no depende del conteo de iteraciones; la cifra con 1e-5, la de X57, queda en `prototype.fos_tol_1e5`); 1e-05 en las filas de oráculo (el ajuste de las corridas del WASM).
- **Prototipo:** `expected.fos` es el FS final del prototipo X57 recalculado aquí con las mismas dovelas del CLI del candidato; `expected.stages` trae F₁, F₂ y F₃ (F₃ solo si la etapa 3 se activa); `expected.warnings` los avisos de E20b §7.
- **`bound`:** `pairs` trae `{model, reference_model}` y `factor`; por compatibilidad con las demás puertas, `model` de la fila es el del primer par. `AG2_cota_usace` usa el desembalse **real** 103 → 24 con `factor` 1,01 (E20b §8) y una mutación de control con F₂ en lugar del FS final.
- **Oráculo:** cifras de cSlope `0f07e7a` ejecutado como WASM con node (`ORACLE_SRC`), con la definición armada desde la geometría del EM como `coord_probe_rd.py` (se comprueba que sea idéntica) y el `.wasm` verificado contra `BUILD-INFO.json`; `oracle.settings` registra el commit y el sha256 del `.wasm`. `expected.fos` es la corrida con el γw del modelo (62,4 pcf = 9,802229 kN/m³); la del γw por omisión de cSlope (9,807) queda como información. La rueda `cslope 0.1.0` no se usa (su envolvente de Kc = 1 no lleva cos φ′). El «oráculo fino» de E20b §8 (N = 400) va contra xslope 1.1.0.

| id | gate | capability | N | expected | oráculo | publicado | nota |
|---|---|---|---:|---|---|---|---|
| `AG2_bbar_100` | published | rapid_drawdown_bbar | 25 | 1,21200 (±1e-3) | — | 1,212 | Publicado ±0,1 %: el prototipo da 1.211144 (-7.06e-04 de lo publicado) |
| `AG2_bbar_100_igual_V069b` | identity | rapid_drawdown_bbar | 25 | fos_rel ≤ 1e-12 | — | — | B̄ = 1 con el nivel inicial en 100 ft da la misma presión de poros que la línea del estático V069b (sobre la cara del talud): FS i |
| `AG2_bbar_101` | published | rapid_drawdown_bbar | 25 | 1,41700 (±1e-3) | — | 1,417 | Publicado ±0,1 %: el prototipo da 1.417205 (+1.45e-04 de lo publicado) |
| `AG2_bbar_101_igual_V070` | identity | rapid_drawdown_bbar | 25 | fos_rel ≤ 1e-12 | — | — | B̄ = 1 con el nivel inicial en 100 ft da la misma presión de poros que la línea del estático V070 (sobre la cara del talud): FS ig |
| `AG2_cota_usace` | bound | rapid_drawdown | 25 | 59 pares ≤ 1.01× | — | — | Puerta `bound` (E20b §8): en cada par FS(model) ≤ 1,01·FS(reference_model), con el desembalse **real** 103 → 24 (DWW, n = 25) |
| `AG2_espejo_usace` | identity | rapid_drawdown | 12 | fos_rel ≤ 1e-09 | — | — | Espejo x → −x de AG2_usace_dww_bishop_n12: regiones, ambas líneas (se invierte el orden para que x crezca) y círculo |
| `AG2_etapa1_inestable` | prototype | rapid_drawdown | 40 | 0,54171 (±1e-6) · 0,9503/0,5425/0,5417 | — | — | F₁ = 0.9503 < 1: avisos `rapid_drawdown_stage1_unstable` y `rapid_drawdown_kc_clamped` (42 dovelas acotadas) |
| `AG2_id_sin_no_drenados` | identity | rapid_drawdown | 12 | fos_rel ≤ 0 | — | — | Sin materiales con `drawdown` el desembalse no cambia la resistencia: aviso informativo `rapid_drawdown_no_undrained`, etapas 1 a  |
| `AG2_usace_1970_bishop_n12` | prototype | rapid_drawdown | 12 | 1,24002 (±1e-6) · 2,2237/1,2400 | — | — | Método de 1970 (G-18 y G-19): dos etapas, s₂ = mín(c′ + σ′c·tan φ′, c_r + σ′c·tan φ_r) |
| `AG2_usace_1970_publicado_retenida` | diagnostic | rapid_drawdown | 12 | — | — | 1,350 | Retenida: el 1,35 del EM requiere el método sueco modificado con fuerzas laterales de inclinación constante, que va a B5 junto con |
| `AG2_usace_cota110` | diagnostic | rapid_drawdown | 12 | — | — | 1,440 | Diagnóstico (no se asevera): la cota 110 es la de la corona; el texto del manual de Slide2 la toma por nivel de agua, pero el .sli |
| `AG2_usace_dww_bishop_n12` | prototype | rapid_drawdown | 12 | 1,44275 (±1e-6) · 2,2237/1,5232/1,4428 | — | — | Puerta `prototype` (F10.11): el esperado es la cifra del prototipo X57 recalculada aquí con el mismo número de dovelas (14 del mot |
| `AG2_usace_dww_publicado` | published | rapid_drawdown | 12 | 1,44000 (±1e-2) · 1,5200/1,4400 | — | 1,440 | Etapas 2 y 3 del EM a 1 %; la etapa 1 (2,20, EM da 2 cifras) queda +1.1% y no se asevera |
| `AG2_usace_oraculo_bishop_n100` | oracle | rapid_drawdown | 100 | 1,43383 (±1e-3) | 1,43383 | — | Oráculo (F10.11, E20b §8): `expected.fos` es la corrida del WASM con el γw del modelo (62,4 pcf = 9.802229 kN/m³), 1.4338331, a -1 |
| `AG2_usace_oraculo_mp_n100` | oracle | rapid_drawdown | 100 | 1,43522 (±1e-3) | 1,43522 | — | Oráculo (F10.11, E20b §8): `expected.fos` es la corrida del WASM con el γw del modelo (62,4 pcf = 9.802229 kN/m³), 1.4352180, a -1 |
| `AG2_usace_oraculo_xslope_bishop_n400` | oracle | rapid_drawdown | 400 | 1,43335 (±2e-4) | xslope 1.1.0 | — | Oráculo fino (F10.11, E20b §8): `expected.fos` es xslope 1.1.0 con N = 400, 1.4333458, tolerancia 2e-4 |
| `AG2_usace_oraculo_xslope_spencer_n400` | oracle | rapid_drawdown | 400 | 1,43526 (±1e-3) | xslope 1.1.0 | — | Oráculo fino (F10.11, E20b §8): `expected.fos` es el Spencer de xslope 1.1.0 con N = 400, 1.4352585, tolerancia 1e-3 |

Filas por puerta: prototype 3, published 3, oracle 4, identity 4, bound 1, diagnostic 2; total 17.

### Oráculo: cSlope `0f07e7a` (WASM) con el γw del modelo frente a las cifras del coordinador

| fila | `expected.fos` (γw igualado) | cifra del coordinador | desviación | γw por omisión (9,807) | referencia | desviación | xslope 1.1.0 |
|---|---:|---:|---:|---:|---:|---:|---:|
| `AG2_usace_oraculo_bishop_n100` | 1.43383308 | 1.4338331 | -2.0e-08 | 1.43347595 | 1.43348 | -2.8e-06 | 1.43346417 (bishop, -2.6e-04) |
| `AG2_usace_oraculo_mp_n100` | 1.43521798 | 1.43522 | -1.4e-06 | 1.43486551 | 1.43487 | -3.1e-06 | 1.43563458 (spencer, +2.9e-04) |

sha256 del `.wasm`: `90c1a27b99db8afb1d8969dcbc6ce0bea35d9ba5028eb9d09950ddc0920c5905`.

### Convergencia con n (fila Bishop, círculo (169,5; 210,0; 209,9), γw igualado)

| n | WASM | dovelas | prototipo | dovelas | xslope Bishop | xslope − prototipo |
|---:|---:|---:|---:|---:|---:|---:|
| 100 | 1.433833 | 101 | 1.433514 | 102 | 1.433464 | -3.5e-05 |
| 200 | 1.433097 | 201 | 1.433419 | 202 | 1.433359 | -4.2e-05 |
| 400 | 1.433164 | 400 | 1.433399 | 402 | 1.433346 | -3.7e-05 |

El DWW del WASM salta ±2e-4 con n, mientras que el prototipo y xslope convergen suavemente con un desfase estable de unos −4e-5.

### Oráculo fino: xslope 1.1.0 con N = 400 (E20b §8)

| fila | método de xslope | `expected.fos` | rel_tol | prototipo |
|---|---|---:|---:|---|
| `AG2_usace_oraculo_xslope_bishop_n400` | bishop | 1.43334584 | 2e-04 | 1,43339924 (-3.7e-05) |
| `AG2_usace_oraculo_xslope_spencer_n400` | spencer | 1.43525848 | 1e-03 | — |

Tolerancia de convergencia de xslope: 1e-08 (`oracle.settings.tolerance` y `tolerance_como`).

### Cota `AG2_cota_usace`: desembalse real 103 → 24, `factor` 1,01

- Pares: 59, n = 25. Máximo medido +0.596% en el círculo (57; 123; 134.42); 1 de 59 sobre el estático; mínimo -36.2%.
- xslope 1.1.0 en ese círculo: DWW 1.78652 frente a estático 1.77846 (+0.453%).
- Mutación de control (F₂ en lugar del FS final): máximo +975.9%; 28 de 59 pares superarían 1,01.
- Información: con 24 → 24 el máximo era +0.348% (4 de 59); esos pares no desembalsan.

### Filas marcadas de AG-2

Ninguna: las cifras del WASM con el γw igualado coinciden con las del coordinador a ≤ 1e-5, las del γw por omisión con sus referencias a ≤ 1e-5, el espejo cierra a ≤ 1e-9, la cota de 1,01 se cumple y la mutación de control la rompe.

### Filas de X57 que no se versionan

| fila de X57 | estado | nota |
|---|---|---|
| `AG2-SLIDE2-097-PILARCITOS-DWW / -ACE1970` | solo_slide2 | no se versiona: la geometría solo está completa en el .sli de Slide2 (copyright de Rocscience). Medida local: 1,0428 frente a 1,043 (DWW) y 0,8234 frente a 0,823 (1970 con Bishop). |
| `AG2-SLIDE2-098-WALTER_BOULDIN-DWW / -ACE1970` | solo_slide2 | no se versiona (.sli). Medida local: 1,0381 frente a 1,039 (DWW) y 0,9312 frente a 0,931 (1970 con Bishop). |
| `AG2-SLIDE2-099-PUMPED_STORAGE-DWW / -ACE1970` | retenida y solo_slide2 | no se versiona y no se reproduce: DWW 1,436-1,461 frente a 1,534 de Slide2 y 1,55 de SLOPE/W (xslope: 1,4627 en el mismo círculo); pregunta 1 de X57, decisión del coordinador. 1970: 1,3658 (sueco θ 17,4°) frente a 1,345. |
| `AG2-SLIDE2-09{7,8,9}-*-LK-RETENIDA (3)` | solo_slide2, retenida | Lowe-Karafiath: fuera de v0.10 (A7). |
| `AG2-SLOPEW-{PILARCITOS,WALTER_BOULDIN,PUMPED_STORAGE}-DWW` | solo_slide2 | no se versionan: geometría del .sli de Slide2. |
| `AG2-USACE-G5-DWW-SPENCER-THETA` | contraste | no se versiona: sueco modificado con el θ de Spencer del EM; el prototipo no tiene Spencer propio. El Spencer real de xslope va en `AG2_usace_oraculo_xslope_spencer_n400` (y, con n = 100, en `AG2_usace_oraculo_mp_n100`, `oracle.settings.xslope`). |
| `AG2-USACE-G5-COTA110-DESCARTADA` | diagnóstico | versionada como `AG2_usace_cota110`. |

### Diferencias contra X57

Cifras de X57 recalculadas aquí con los mismos ajustes (`analysis.tolerance` 1e-5, como X57; X57 las guarda redondeadas a 4 o 6 decimales): 25; que difieren al redondear a los decimales de X57: 0.

| fila | cifra | aquí | X57 | decimales |
|---|---|---:|---:|---:|
| `AG2_usace_cota110` | F2 | 1.5087506059 | 1.5088000000 | 4 |
| `AG2_usace_dww_bishop_n12` | F3 | 1.4427540740 | 1.4428000000 | 4 |
| `AG2_usace_dww_bishop_n12` | FS final | 1.4427540740 | 1.4428000000 | 4 |
| `AG2_usace_cota110` | 1970 Bishop | 1.2102402643 | 1.2102000000 | 4 |
| `AG2_etapa1_inestable` | FS final sin acotado | 0.4561387597 | 0.4561000000 | 4 |
| `AG2_usace_1970_publicado_retenida` | sueco modificado θ 19,4° | 1.3471658580 | 1.3472000000 | 4 |
| `AG2_usace_dww_bishop_n12` | F1 | 2.2237313562 | 2.2237000000 | 4 |
| `AG2_usace_1970_bishop_n12` | F1 | 2.2237313562 | 2.2237000000 | 4 |
| `AG2_usace_1970_bishop_n12` | F2 | 1.2400247523 | 1.2400000000 | 4 |
| `AG2_usace_1970_bishop_n12` | FS final | 1.2400247523 | 1.2400000000 | 4 |

(Se listan las 10 mayores diferencias absolutas.)

### Comprobación con el CLI del candidato (`filas_ag2/base_ok.json`)

Cada fila, con `rapid_drawdown`, `drawdown` y `bbar` quitados y la versión 0.9, corre en el candidato `30805243` (ogs-core 0.7.0): es el estático con la línea de después. Errores: 0 de 17. No es una referencia. `identidad_parte_comun` demuestra que la parte común de cada par de identidad da los mismos bytes de informe cuando la entrada es la misma.

### `drawdown_unidades.json`

Cifras exactas de G-5 y G-6 (d = 1379,1 psf, ψ = 18,239°), G-7, G-8 (3,5689), G-9 (σ′c de 100 a 20 000 psf), G-10 (Kc = Kf), G-11 de ida y vuelta (K = 1 a 3), los extremos de G-12 y la envolvente de 1970 (σi = 4129 psf), recalculadas por el generador, para las pruebas de unidad del motor (1e-12; G-5 y G-6 contra la figura a 0,1 %).

