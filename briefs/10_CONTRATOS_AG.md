# Contrato del bloque AG: agua (formato `.ogs.json` v0.10)

Normativo. Solo el coordinador lo edita. Los cambios van como enmiendas numeradas **E20a, E20b…** al final; una
enmienda manda sobre el texto anterior, y la regla derogada se marca «derogada por E20x» en su lugar.

Fuentes: plan y arbitraje `docs/ag/PLAN_AG.md` (A1-A12); exploración `docs/ag/exploracion/X52.md` a `X55.md`; prototipo
de presión `docs/ag/prototipos/X56/` (X56.md, `X56_lib.py`, `X56_run.py` y sus filas), reproducido por el coordinador:
la corrida completa da las mismas cifras (38 896 valores; solo difieren 8 tiempos) y las cifras de cSlope de V082a-c,
V104b-d y V066d salen iguales desde las definiciones propias del corpus de cSlope (≤ 1,7e-6; 0 en V104b-d). Base:
`ag-integracion` (= candidato `30805243`, formato v0.9 sin publicar, + la exploración). **Base de identidad:**
`~/archivos/opengeoslide-wt/_coord-bin/cand-30805243/ogs` (sha256 `ac6d6de1…9f2f91`).

Marcas: **[decisión del usuario → E20a]** la cierra el usuario y la congela E20a antes de la ola 1; **[cond. X57]** la
cierra el prototipo de desembalse en E20b. Todo lo demás es normativo desde ya.

## F10.0 Alcance

Entra en v0.10, sub-fase **AG-1 (presión)**:
- piezométricas por material, con «seco» (F10.2);
- coeficiente Hu por material, constante o automático (F10.3);
- grilla de presiones importada como puntos (F10.4);
- B̄ por material, desde el peso del relleno y desde cargas distribuidas (F10.5);
- una sola regla de presión de poros para todos los consumidores (F10.6).

Sub-fase **AG-2 (desembalse rápido)**: F10.7, **[cond. X57]**. Sus tipos entran en el mismo esquema 0.10 mientras no se
publique (precedente: el rol de MB-F en v0.9).

Fuera de v0.10 (`InvalidModel` si se pide, y se documenta en `limitaciones.md`): φᵇ y succión (pasan a B6, A12); flujo
por elementos finitos (`propuesta.md` §7: se interopera con la grilla); *waternet* y `earlierStage` de cSlope;
Vanapalli; Lowe-Karafiath; IDW y vecino más cercano en la grilla; exceso de presión por cargas lineales o por sismo;
grillas, Hu y B̄ como variables aleatorias.

## F10.1 Formato y versión

```jsonc
"water": {
  "unit_weight": 9.81,
  "piezometric_line": [[x, y], …],                  // v0.9: línea por defecto (u por defecto y agua libre)
  "piezometrics": [ { "id": "colgado_a", "line": [[x, y], …] } ],                         // v0.10
  "pore_grids":  [ { "id": "g1", "quantity": "total_head" | "pressure_head" | "pore_pressure",
                     "points": [[x, y, v], …], "interpolation": "tin" | "tps",
                     "outside": "error" | "extrapolate" } ]                                  // v0.10
},
"materials": [{ …,
  "piezometric": "colgado_a" | "dry",   // v0.10; ausente = línea por defecto
  "pore_grid": "g1",                   // v0.10
  "hu": 0.5 | "auto",                  // v0.10; ausente = 1
  "bbar": 1.0,                         // v0.10; ausente = 0
  "bbar_fill": true                    // v0.10; ausente = false
}],
"loads": [{ "type": "udl", …, "excess_pore_pressure": true }]   // v0.10; ausente = false
```

- **Compuerta.** Cada campo de arriba exige `"version": "0.10"`, también `analysis.probabilistic.variables[i].target
  .piezometric` (F10.9). Con una versión anterior, el error nombra el primer campo en el orden de esta lista, con el
  patrón existente: `<campo> requiere version "0.10"`. `null` cuenta como ausente en serde, esquema y motor.
- **Versiones como números.** `"0.10"` es posterior a `"0.9"`. Toda comparación de versiones (Rust, TS, Python,
  herramientas de `verification/` y `docs/tools/`) usa la tupla entera (mayor, menor). Comparar cadenas ordena «0.10»
  antes que «0.9», y `parseFloat("0.10")` da la versión 0.1. La ola 0 busca y corrige cada caso (`grep` de
  `parseFloat`, `float(`, `Number(` y de comparaciones de cadenas de versión) y lo prueba con 0.9 < 0.10 < 0.11.
- **Esquema** nuevo `schema/ogs-0.10.schema.json`, generado por script desde el 0.9, que acepta todas las versiones
  anteriores. Rechaza lo que JSON Schema puede expresar; las comparaciones entre valores y las reglas cruzadas quedan en
  el motor y se listan como diferencias conocidas esquema-motor (F10.2-F10.5 marcan cuáles).
- **Identidad:** un documento sin campos v0.10 (de cualquier versión, también declarado `"0.10"`) da la salida del
  candidato byte a byte, con la versión del motor normalizada. Los campos de salida nuevos solo se serializan cuando su
  función está activa.
- **Valores neutros, idénticos bit a bit a su ausencia:** `hu: 1`; `bbar: 0`; `bbar_fill` sin ningún material con
  B̄ > 0; `excess_pore_pressure: false`; un material con `piezometric` igual al id de una línea idéntica a la línea por
  defecto.

## F10.2 Fuente de la presión inicial por material

1. **Una fuente por material** (Slide2, ayuda *Water Parameters*: «only one method of pore pressure calculation can be
   used» por material):
   - `ru` (v0.1);
   - `pore_grid: <id>` (F10.4);
   - una línea: la de `piezometric: <id>`, o la línea por defecto si el campo falta; `piezometric: "dry"` = sin línea,
     u = 0.

   Sin línea por defecto ni propia, u = 0 (como hoy).
2. **Errores de validación** (`InvalidModel`, motor y esquema salvo donde se indica): `piezometric` con `ru`;
   `pore_grid` con `ru`; `pore_grid` con `piezometric`; id inexistente (solo motor); ids repetidos entre `piezometrics`
   o entre `pore_grids` (solo motor); un id igual a `"dry"`; cada `line` con las reglas de la línea por defecto (≥ 2
   puntos, x estrictamente creciente, finitos). La precedencia de v0.9 no cambia: un material con `ru` y sin campos
   v0.10 usa `ru` aunque exista la línea por defecto, con su aviso actual.
3. **u desde una línea:** `u = γw·Hu·max(0, y_línea(x_m) − y_m)` en el punto medio de la base (x_m, y_m), con la línea
   del material de la base. Una línea más corta que el modelo se prolonga en horizontal hasta los bordes, como hoy, con
   el aviso de prolongación que nombra la línea.
4. **Nodos del rebanado:** todo vértice de toda línea (por defecto y `piezometrics`) es borde de dovela, como hoy los de
   la línea por defecto (`slicer.rs` ~265). Así cada línea es recta dentro de cada dovela.
5. **Columna γsat (regla «tramo»):** cada tramo de la columna (región ∩ dovela) de un material con `unit_weight_sat`
   pesa γsat bajo **la línea de su propio material** (la por defecto si no tiene una propia), y γ sobre ella; `dry`, γ.
   Un material con `pore_grid` usa la línea por defecto si existe, y si no γ. Los materiales con `ru` conservan la regla
   de v0.9.
   - *Fuente:* cSlope `slices.rs` 539-565.
   - *Medida (X56 §1.3):* a N = 400, la regla «tramo» queda a +6,9e-5 de cSlope, que es el piso de la comparación. La
     alternativa «línea del material de la base» queda en +9,9e-4.
   - *Diferencia declarada:* según la base de conocimientos de Slide2, el peso saturado se distingue solo respecto del
     *Water Table*. Coinciden siempre que no haya líneas propias o que γsat = γ. La regla adoptada es la que el oráculo
     puede verificar y la que da un estrato colgado saturado más pesado; se documenta en `limitaciones.md`.
6. **Agua libre (A3):** solo `water.piezometric_line` crea agua embalsada (peso, empuje, momentos). Una línea de
   material nunca la crea (Slide2: «A Piezometric Line drawn above the External Boundary will NOT define ponded
   water»). Si una dovela con agua embalsada encima tiene un material de base cuya fuente no es la línea por defecto ni
   `ru` (línea propia, `dry` o grilla), se emite el aviso informativo `pond_vs_material_line` (en Slide2, un estanque
   revestido es legítimo). cSlope saca el agua libre de la línea del material de la superficie y difiere +2,0 % en el
   conflicto medido (`pz_agua_libre_A3`); se documenta.

## F10.3 Hu

- `hu`: número en **[0, 1]** o `"auto"`. Esto enmienda A4, que decía «≥ 0»; Slide2 exige «A value between 0 and 1».
  Ausente = 1.
- Solo con una línea: `hu` con `ru`, con `pore_grid` o con `piezometric: "dry"` es error. También en un material
  `undrained`, donde Slide2 deshabilita los parámetros de agua. Lo mismo si el material no tiene línea (sin línea por
  defecto ni propia). Todas estas reglas son solo del motor.
- `"auto"`: Hu = cos²α, donde α es la inclinación del tramo de la línea del material sobre x_m. Por F10.2.4 es la
  secante entre los bordes de la dovela. Fuera del rango de la línea (prolongación horizontal), α = 0.
  - *Fuentes:* Slide2, *Water Parameters* («Auto Hu … based on the inclination of the Water Surface»); SLOPE/W ec. 58;
    cSlope `head_factor`.
- *Medida (X56 §2):* `auto` reproduce `porePressureHead: "phreatic-correction"` de cSlope:
  - V082a-c a ≤ 5,6e-5 con N = 400;
  - publicado Slide2 #27 = V082a-c: +0,12 %, +0,11 % y +0,005 %.

## F10.4 Grilla de presiones

- Puntos `[x, y, v]` dentro del documento; el motor no lee archivos. La importación desde CSV vive en la web, el wheel y
  el CLI (F10.10). Requisitos de los puntos: ≥ 3 no colineales, finitos y sin dos puntos con el mismo (x, y). Esta regla
  es solo del motor.
- `quantity` (obligatorio), como en Slide2 *Water Pressure Grid*:
  - `total_head` (longitud): u = γw·(H − y);
  - `pressure_head` (longitud): u = γw·hp;
  - `pore_pressure` (tensión): u = p.

  Se interpola la cantidad declarada en (x_m, y_m), luego se convierte y se recorta: u < 0 → 0 (sin succión en v0.10).
- **Con línea por defecto:** sobre ella u = 0; bajo ella, la grilla. Es la regla de Slide2 con *Water Table*.
- **`interpolation`** (obligatorio; la web preselecciona `tin`):
  - `tin`: triangulación de Delaunay de los puntos **ordenados por (x, y)**, interpolación lineal en el triángulo. El
    orden canónico hace que el resultado no dependa del orden de entrada, también con puntos cocirculares (grillas
    regulares). Predicados de orientación y círculo robustos.
  - `tps`: *thin plate spline* global, núcleo r²·ln r más polinomio de grado 1, suavizado 0. Es idéntico a
    `scipy.interpolate.RBFInterpolator(kernel="thin_plate_spline", degree=1, smoothing=0)`. Sistema denso resuelto una
    vez por modelo (LU con pivoteo parcial). Hasta 2000 puntos; con más, `InvalidModel` con un texto que sugiere `tin`.
- **`outside`** (por omisión `error`). Aplica cuando el punto consultado cae fuera de la envolvente convexa de los
  puntos:
  - `error`: la superficie es inválida, con motivo `pore_grid_outside`. En la búsqueda se descarta y se cuenta; si se
    descartan todas, el mensaje lo dice.
  - `extrapolate`: solo con `tps` (con `tin`, error de validación: «TIN no extrapola: usa `tps` o agrega puntos en el
    borde»). Se evalúa el spline y se emite el aviso informativo `pore_grid_extrapolated` con el conteo de consultas
    fuera.

  Slide2 extrapola sin avisar («Values outside the pore pressure grids will be extrapolated»); OpenGeoSlide lo exige
  declarado.
- Se descartan IDW, vecino más cercano y TIN con método secundario fuera de la envolvente. En los problemas #11-#12,
  esos métodos dan presiones irreales y no encuentran raíz (X56 §4).
- *Medida (X56 §4):*
  - #10 con TIN: +0,19 %;
  - #13 con TPS sobre la geometría pública: +0,84 %;
  - #11 con TPS: −1,6 %;
  - #12 con TPS: −5,3 %, sin causa identificada; se retiene;
  - identidad «grilla desde una línea» con TIN: 0 a 1,6e-16 con columnas en los vértices.

## F10.5 B̄ (exceso de presión por carga no drenada)

- `bbar` ∈ [0, 1]: B̄ del material cuando su base recibe Δσv. `bbar_fill: true`: el peso de ese material genera exceso
  (relleno de la segunda etapa; Slide2, consejo 1 de *B-bar analysis modelling tips*). `excess_pore_pressure: true`
  solo en cargas `udl`; en otro tipo de carga es error. `bbar` en un material `undrained` es error (solo motor).
- **Δσv de la dovela:**
  - el peso de los tramos de materiales `bbar_fill` de la columna, con los mismos γ/γsat del peso de la dovela,
    dividido por el ancho;
  - más el q de las `udl` marcadas que actúan sobre la dovela, en su componente vertical.

  Sin sismo, sin agua embalsada y sin cargas lineales.
- **Δu = B̄(material de la base)·Δσv**, aditivo sobre la u inicial de F10.2: línea con Hu, grilla o `ru` (A2; V104d lo
  verifica con `ru` en el relleno). En un contacto, cada material candidato lleva su propia u completa, inicial más
  exceso (regla de contacto vigente).
- **Regla de zona [decisión del usuario → E20a]:**
  - opción recomendada: **sin exceso donde la u inicial es ≤ 0, tanto para el relleno como para las cargas**. Fuentes:
    Slide2, consejos 2 y 4 («If a material … has zero initial pore pressure, it is assumed to be unsaturated and any
    load will not create an excess pore pressure»; «only created in the saturated zone»), y SLOPE/W §6.4;
  - alternativa: cSlope, que aplica la regla solo a las cargas. Con la freática bajada, la diferencia es de +38 %
    (`bbar_regla_zona_u_inicial`).

  V104b-d no distinguen entre las dos.
- *Medida (X56 §3):* la forma F3 reproduce V104b, V104c y V104d con cSlope a ≤ 5,2e-5 con N = 400. Las cifras de cSlope
  se reprodujeron desde su propio corpus con desviación 0.
- B̄ = 0 no suma nada: el término se omite y el resultado es idéntico bit a bit.

## F10.6 Consumidores de la presión de poros

- Una sola función da u en un punto para un material, con F10.2 a F10.5. La usan **todos** los consumidores (lista de
  X54 §1.2):
  - la base de la dovela;
  - la elección de material en un contacto;
  - σ′v de SHANSEP;
  - σ′n de las leyes iteradas;
  - σ′v del pilote de Ito-Matsui y la extracción de anclajes y clavos;
  - el resto de usos que liste X54 §1.2.

  Ningún consumidor conserva una regla propia.
- **D1 [decisión del usuario → E20a].** Hoy, el pilote de Ito-Matsui en un material con `ru` bajo agua embalsada usa
  `σ′v = σ_total − ru·σ_suelo` (`reinforcement.rs` 1494-1513). Eso contradice `(1 − ru)·(σ_suelo + V)` del rebanado y la
  definición de Slide2 («The calculation of the vertical earth pressure includes the weight of ponded water»).
  - *Medida del coordinador* con los CLI del candidato y de v0.7.0, idénticos: FS 2,9667 y fuerza 688,21 kN/m. Con la
    regla del rebanado la fuerza es 633,66 kN/m (−7,9 %) y el FS ≈ −3,8 % (estimado).
  - Opción recomendada: corregir con la función única y declararlo como excepción de identidad por nombre.
  - Alternativa: declararlo en `limitaciones.md` y conservar la regla antigua en el pilote hasta otra versión.

## F10.7 Desembalse rápido **[cond. X57]**

Procedimiento del USACE EM 1110-2-1902 (2003), ap. G (A7). Los tipos, las reglas y las filas los congela E20b con las
cifras de X57. Hasta entonces ningún escritor toca el desembalse.

## F10.8 Salida, avisos y estados

- `slices[].pore_excess` (f64): Δu de B̄ ya incluido en `pore_pressure`. Se serializa solo si ≠ 0.
- Avisos informativos nuevos (entran a la vez en `acceptance.rs::INFORMATIVE_WARNINGS`, en
  `verification/differential/run.py::OGS_INFORMATIVE_WARNINGS` y en `apps/web/src/engine/warnings.ts`):
  - `pond_vs_material_line`
  - `pore_grid_extrapolated`
- Motivo de superficie inválida nuevo: `pore_grid_outside`, con el patrón de los motivos existentes. La ola 0 lo fija
  junto al tipo de estado actual.
- El aviso de prolongación de la línea nombra la línea (`piezometric_line` o el id).

## F10.9 M2

- El objetivo `{"water": "piezometric_shift"}` acepta `"piezometric": "<id>"`, que desplaza esa línea (u y columna
  γsat). Sin él, la línea por defecto, como en v0.9.
- `hu`, `bbar` y las grillas no son variables aleatorias en v0.10: un objetivo sobre ellos es `InvalidModel`.

## F10.10 Web, CLI y Python

- **Web:**
  - Panel de agua: líneas con nombre, que se dibujan y editan como la línea por defecto y se rotulan con su id en el
    lienzo.
  - Grillas: importación CSV `x,y,v` con cantidad, interpolación (`tin` preseleccionado) y política fuera de la
    envolvente; los puntos se dibujan como marcas.
  - Panel de materiales: fuente de presión (línea por defecto / línea `<id>` / seco / grilla `<id>` / `ru`), Hu
    (número o automático), B̄ y «su peso genera exceso».
  - Cargas `udl`: «genera exceso (B̄)».
  - Informe, PDF y CSV listan líneas, grillas, Hu y B̄ en la entrada, y `pore_excess` por dovela cuando existe.
  - Avisos traducidos que navegan a su control.
  - Versiones comparadas como tuplas (F10.1).
- **Python:** helper `pore_grid_from_csv(path, id, quantity, interpolation, outside="error")` que devuelve el objeto de
  la grilla.
- **CLI:** `ogs pore-grid <csv> --id … --quantity … --interpolation …`, que imprime el fragmento JSON.
- Docstring, README y ayuda nombran la versión 0.10.

## F10.11 Verificación (tres patas) y filas de aceptación

**Filas:** `docs/ag/contrato/filas/<id>.json`, generadas por `docs/ag/contrato/build_filas.py` desde `docs/ag/prototipos/
X56/`, más `INDEX.json`. Una fila es:

```jsonc
{ "id": "hu_V082c_N400", "capability": "hu",
  "gate": "oracle" | "published" | "identity" | "monotonic" | "equilibrium" | "diagnostic",
  "model": { … documento v0.10 completo: analysis.surface fijo (o search), analysis.slices, analysis.methods … },
  "expected": { "method": "bishop", "fos": 1.39583, "rel_tol": 1e-3 },
  "identity": { "reference_model": { … }, "compare": "report_bytes" | "fos_rel", "tol": 0 },
  "series": [ { … modelo … }, … ], "expect": "non_increasing",          // solo gate = monotonic
  "methods": ["spencer", "morgenstern_price"], "residual_tol": 1e-6,     // solo gate = equilibrium
  "oracle": { "program": "cslope", "version": "0.1.0", "source": "0f07e7a", "settings": { … }, "fos": …, "n_slices": … },
  "published": { "value": …, "source": "…", "method": "…" } | null,
  "prototype": { "fos": …, "n_slices": … }, "provenance": "…", "notes": "…" }
```

Las filas de oráculo usan **N = 400** dovelas en ambos programas: el piso de la comparación queda en ≈ 6e-5, y con
N = 50 el reparto distinto de dovelas da hasta 2e-3 sin ninguna regla nueva (X56 §0). La cifra del prototipo se
registra y se imprime junto a la del motor, sin aseverarse.

Criterios (el motor, no el prototipo; un número de dovelas por fila, elegido donde el piso de la comparación esté bajo
el criterio):

| Puerta | Filas | Criterio |
|---|---|---|
| oráculo (círculo fijo) | `pz_V066d`, `pz_mina_2u_fijo`, `pz_mina_seca_fijo`, `pz_regla_columna_gsat`, `hu_V082a-c`, `hu_fuera_de_rango`, `hu_V051` (Bishop), `bbar_V104b-d` | ≤ 0,1 % de cSlope, con N = 400 donde el piso de N = 50 supere 5e-4 |
| publicado | V082a-c con `hu: "auto"` (Slide2 #27: 1,532 · 1,511 · 1,396); `grid_S2_13` (TPS, 1,314) | ≤ 1 % |
| publicado, búsqueda | V082d (1,376); V104b-d (1,77 · 1,47 · 1,33) | ≤ 2 % |
| identidad | `hu: 1`; `bbar: 0`; `excess_pore_pressure: false`; línea propia igual a la por defecto | bytes del informe iguales a los del modelo sin el campo |
| identidad | `grid_identidad_desde_linea` (TIN con columnas en los vértices) | \|ΔFS\|/FS ≤ 1e-12 |
| identidad | espejo x → −x (Hu `auto`, B̄ y líneas por material) | \|ΔFS\|/FS ≤ 1e-9 |
| monotonía | Hu 0 → 0,5 → 1; B̄ 0 → 0,5 → 1; línea propia que sube | FS no creciente |
| equilibrio | Spencer y M-P en V082c (Hu `auto`) y V104c | residuo global independiente < 1e-6 |
| diagnóstico | `pz_agua_libre_A3`, `bbar_regla_zona_u_inicial`, `bbar_ru_y_bbar_mismo_material`, `grid_S2_12`, `d1_pilote_ru_agua_embalsada`, búsquedas mineras | se corren y se imprimen; no se aseveran hasta E20a |

Las filas `solo_slide2` (#10, #11, #13 con la geometría del `.sli`) no se versionan. Se miden en local con la
instalación del usuario, y `limitaciones.md` cita sus cifras como «medido localmente». Ningún dato de los `.sli` entra
al repositorio.

**Tres patas:**
1. **Casos publicados:**
   - V082a-c pasan a v0.10 con `hu: "auto"`: V082a/b hoy corren con la altura vertical y la nota `PHREATIC_NOTE`;
     V082c/d están retenidos.
   - Se promueven V104b-d y V066d.
   - V051: su cifra publicada es Spencer no circular con `phreatic-correction`; se prueba al integrar y se retiene con
     su causa si no entra.
   - Grilla: #13 entra como caso; #12 queda retenido con la causa «−5,3 % con TPS, sin causa identificada».
2. **Oráculo:** el arnés convierte los campos v0.10 a cSlope:
   - `waterTables` y `waterTableId` para las líneas;
   - `porePressureHead: "phreatic-correction"` cuando todos los materiales con línea usan `hu: "auto"`;
   - `bBar`, `bBarLoad` y `excessPorePressure` para B̄.

   cSlope no tiene Hu constante ni grillas: esas filas van solo contra el prototipo y lo publicado.
3. **Batería diferencial:** se agregan modelos mineros con estas condiciones, en búsqueda y en círculo fijo, contra
   cSlope:
   - pared de rajo con dos unidades y nivel colgado;
   - pared con una unidad seca y lago de rajo;
   - botadero con B̄ sobre una fundación saturada;
   - Hu `auto` con una freática empinada.

## F10.12 Olas

- **AG-C** (Sonnet `high`, liviano, sin código del producto): las filas de F10.11 y su generador reproducible.
  - Para las filas tomadas del corpus de cSlope, el generador cruza la cifra contra la definición propia del corpus.
  - Agrega las filas de identidad que X56 no armó: `bbar: 0`, `excess_pore_pressure: false`, línea igual a la por
    defecto, espejo y monotonía.
- **AG-0** (Sonnet `xhigh`, pesado):
  - esquema 0.10 por script;
  - tipos en Rust y TS;
  - compuerta;
  - validación;
  - auditoría de comparación de versiones;
  - stubs `todo!("AG-W1a")` (u por material: líneas, Hu y γsat), `todo!("AG-W1b")` (B̄) y `todo!("AG-W1c")` (grilla),
    que solo se alcanzan con su campo presente;
  - prueba RED genérica sobre `docs/ag/contrato/filas/`: una tabla por fila, con `catch_unwind`;
  - identidad probada con `identity_vs_baseline.py` contra el binario del candidato, con la separación por versión y
    por campo v0.10.
- **Ola 1:**
  - W1a (presión por material: líneas, Hu, γsat, función única de u y sus consumidores, D1 según E20a);
  - en paralelo, W1c (módulo puro `pore_grid.rs`: Delaunay, TIN y TPS, con pruebas contra scipy a 1e-9);
  - en paralelo, WA (web contra un motor simulado).
  - Luego W1b (B̄ y conexión de la grilla al rebanado), después de W1a porque comparten la zona de `slicer.rs`.
  - V1: casos, arnés y batería; fase A sin motor, fase B con el CLI integrado.
  - WB: resultados, informe, PDF, CSV y lienzo.
  - Como máximo tres escritores a la vez en la cuenta Anthropic y dos procesos pesados.
- **Cierre:** documentación (formato, limitaciones, verificación y README), CHANGELOG del coordinador, revisión
  adversarial (agy: A matemática y datos, B propagación; Terra: C ingeniero que firma), correcciones. Release propuesta
  0.10.0, después de la 0.9.0.

## Enmiendas
