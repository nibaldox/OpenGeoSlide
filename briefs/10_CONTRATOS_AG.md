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

## F10.7 Desembalse rápido — **cerrada por E20b**

Procedimiento del USACE EM 1110-2-1902 (2003), ap. G (A7). Tipos, reglas y filas: E20b.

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
registra y se imprime junto a la del motor, sin aseverarse. Excepción: `pz_regla_columna_gsat` usa `rel_tol` 3e-4.
La regla adoptada queda en +6,9e-5 y la alternativa («línea del material de la base») en +9,9e-4; con 1e-3 la fila no
distinguiría entre las dos.

Puertas que agrega E20b (desembalse):
- `prototype`: como `oracle`, con `expected` del prototipo y su `rel_tol`.
- `bound`: `pairs: [{ "model", "reference_model" }]` y `factor`. Cada par debe cumplir FS(model) ≤ factor·FS(reference_model).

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

**Enrutamiento desde el 5-dic-2026** (lo pidió el usuario):
- Escritores de código: MiniMax-M4 (`minimax`) y GLM-5.4 (`zai`), con **máximo un subagente activo por proveedor**.
- Tareas simples (git, copias, exploración, filas desde un generador ya hecho): DeepSeek flash (`deepseek`). No usar
  Haiku para preservar la suscripción de Claude; no asumir Anthropic como respaldo.
- Revisión: agy más Terra, de otras familias que los escritores, respetando también el máximo de un subagente por proveedor.
- AG-C y AG-0, despachados antes del cambio, terminaron en Sonnet.

El tope adicional es de dos procesos pesados; nunca dos subagentes simultáneos del mismo proveedor.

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
  - Se respeta el límite anterior: un subagente por proveedor y dos procesos pesados en total.
- **Cierre:** documentación (formato, limitaciones, verificación y README), CHANGELOG del coordinador, revisión
  adversarial (agy: A matemática y datos, B propagación; Terra: C ingeniero que firma), correcciones. Release propuesta
  0.10.0, después de la 0.9.0.

## Enmiendas

### E20a · Decisiones del usuario: D1 y regla de zona de B̄ — **cerrada**

El usuario aprobó continuar con las dos recomendaciones presentadas:

1. **D1, pilote con `ru` bajo agua embalsada:** corregir en esta ola el cálculo de σ′v del pilote de Ito-Matsui usando
   la regla compartida de presión de poros de F10.6. Registrar por nombre la excepción deliberada de identidad para
   los modelos afectados, y comprobar tanto el caso bajo embalse como la identidad de los no afectados. La fuerza
   previa medida fue 688,21 kN/m frente a 633,66 kN/m con la regla corregida; el cambio de FS es una estimación hasta
   que se ejecute el motor corregido.
2. **B̄, zona de aplicación:** no generar exceso cuando la u inicial en la base es ≤ 0, tanto para el peso de rellenos
   como para las cargas marcadas. Así se adopta la opción recomendada de F10.5; la alternativa cSlope para rellenos no
   es la regla de producto. La fila `bbar_regla_zona_u_inicial` debe discriminar ambas reglas.

Las decisiones no habilitan cambiar la física ajena a F10.5/F10.6 ni omitir las puertas de identidad y oráculo.

### E20b · Desembalse rápido (cierra F10.7 con X57)

**Evidencia.** `docs/ag/prototipos/X57/`: `X57.md`, los scripts, las 6 filas que no son `solo_slide2` y los archivos de
apoyo. El coordinador la reprodujo:
- La corrida completa da las mismas cifras: 10 671 valores, de los que solo difieren 14 tiempos y costos.
- `coord_probe_rd.py` ejecuta la fuente de cSlope `0f07e7a` (el WASM versionado de su checkout, el oráculo de M2) sobre
  el ejemplo del USACE, armado desde la geometría pública del EM.
  - Bishop: 1,44505, 1,43114 y 1,43348 con n = 12, 40 y 100.
  - Morgenstern-Price constante: 1,43425 y 1,43487 con n = 40 y 100.
  - Prototipo X57 con n = 100 (102 dovelas): 1,4335.
  - **Corrección posterior (coordinador):** esas cifras de cSlope usan su γw por omisión, 9,807 kN/m³ (62,43 pcf), y no
    el del modelo, 62,4 pcf. Con el mismo γw, cSlope da 1,43383 (Bishop) y 1,43522 (Morgenstern-Price), y el prototipo
    queda a −2,2e-4 de cSlope. La coincidencia a 1e-5 era una cancelación. Las cifras vigentes son las de §8.
  - La rueda `cslope 0.1.0` da 1,54477 en la misma definición: su envolvente de Kc = 1 no lleva cos φ′ y **no se usa
    como oráculo de desembalse**.
  - xslope 1.1.0 coincide (X57 §3: 1,4335 con n = 100).

1. **Formato** (v0.10, con la compuerta de F10.1):

   ```jsonc
   "analysis": { "rapid_drawdown": { "method": "duncan_3_stage" | "usace_2_stage" | "bbar",
                                      "piezometric_line_before": [[x, y], …] } },
   "materials": [{ …, "drawdown": { "c_r": 1200.0, "phi_r": 16.0 } }]
   ```

   - `method` es obligatorio. La web preselecciona `duncan_3_stage`, que el USACE recomienda (§G-1.b).
   - `water.piezometric_line` es la línea **después** del desembalse y es obligatoria con `rapid_drawdown`.
   - `piezometric_line_before` es la línea antes del desembalse, con las reglas de la línea por defecto. En todo x debe
     quedar por encima o al nivel de la de después; si no, `InvalidModel`. La igualdad se permite.
   - `drawdown` es la envolvente R (CU en tensiones totales). Solo va en `mohr_coulomb`, con `c_r ≥ 0` y
     `0 ≤ phi_r < 90`.
     - Un material sin `drawdown` drena libremente en todas las etapas.
     - Un material con `drawdown` usa la línea por defecto: con `piezometric`, `pore_grid`, `ru` o `hu` es error.
   - `method: "bbar"` usa `materials[].bbar` (F10.5) como el B̄ de la descarga. Los materiales sin `bbar` drenan.
   - **Decisiones del coordinador para AG2-0** (cierran los huecos de §1; se documentan y se pueden abrir en otra versión):
     - **Una sola fuente de u con desembalse:** con `rapid_drawdown`, *todo* material toma su u de la línea por
       defecto: la de antes en la etapa 1 y la de después en las etapas 2 y 3. Por eso es `InvalidModel` en
       cualquier material:
       - `piezometric: "<id>"`, `pore_grid`, `ru` o `hu`.
       - Se permite `piezometric: "dry"`, que vale igual antes y después.

       También es error un `water.piezometrics` o `water.pore_grids` no vacío. Motivo: una línea propia, una grilla o
       `ru` no tienen un par antes/después, y usarlos igual en las tres etapas falsearía el desembalse sin aviso.
     - **El método decide qué campo se lee:**
       - Sin `analysis.rapid_drawdown`, un material con `drawdown` es `InvalidModel`.
       - Con `method: "bbar"`, un material con `drawdown` es `InvalidModel`.
       - Con `duncan_3_stage` o `usace_2_stage`, un material con `bbar` es `InvalidModel`: sería inerte, porque
         `bbar_fill` y `excess_pore_pressure` están excluidos.
     - **«En todo x»:** la comparación de las dos líneas se evalúa con el mismo evaluador de líneas del motor (constante
       fuera de los extremos), en la unión de los vértices de ambas que caen en [xmin, xmax] del modelo y en esos dos
       extremos. Fuera del modelo no se exige nada.
     - **Por presencia:** `hu`, `ru`, `bbar_fill` y `excess_pore_pressure` se rechazan con desembalse aunque su valor
       sea neutro (0 o vacío).
     - **Métodos:** en `analysis.methods` solo `bishop`, `spencer` y `morgenstern_price`. Cualquier otro es
       `InvalidModel`. Bishop mantiene su regla de superficie actual.
     - **Herramientas:** `verification/harness/to_cslope.py` rechaza `rapid_drawdown` con un mensaje explícito, porque
       la rueda 0.1.0 no sirve de oráculo de desembalse (el oráculo es el WASM de `0f07e7a` o xslope).
       `identity_vs_baseline.py` separa los modelos con estos campos, como los demás campos v0.10.
   - **Incompatibles en v0.10** (`InvalidModel`; se documenta):
     - `analysis.seismic` con kh o kv ≠ 0;
     - `reinforcements`;
     - grieta de tracción;
     - `analysis.probabilistic`;
     - `bbar_fill` y `excess_pore_pressure`;
     - el método `janbu`.

     Se admiten Bishop (en círculos), Spencer y Morgenstern-Price.
2. **Etapa 1** (G-1, G-2):
   - Análisis completo con la línea de antes (u, agua embalsada y empuje) y c′, φ′ en todos los materiales. Da F₁ y, por
     dovela, σ′c = N′/Δℓ y τc = S/Δℓ, con S = (c′Δℓ + N′·tan φ′)/F₁ y N′ del propio método.
   - Si la etapa 1 no converge, la superficie no tiene FS: lleva el estado de la etapa 1.
   - **F₁ < 1:** aviso `rapid_drawdown_stage1_unstable` y se continúa.
     - Decisión del coordinador (pregunta 2 de X57): descartar la superficie subiría el mínimo de la búsqueda, que es el
       lado no conservador.
     - Con Kc acotado, el resultado es bajo: 0,54 en la prueba de X57.
3. **Resistencia no drenada por dovela**, en los materiales con `drawdown`. Un σ′c < 0 se toma como 0 en G-9, G-10 y la
   envolvente de 1970.
   - **DWW** (G-5 a G-12):
     - d = c_r·cos φ_r·**cos φ′**/(1 − sin φ_r) y tan ψ = sin φ_r·**cos φ′**/(1 − sin φ_r). Así lo hacen el USACE,
       SLOPE/W (ec. 77-78), xslope y la fuente de cSlope; la rueda 0.1.0 no.
     - τ₁ = d + σ′c·tan ψ (G-9); τ_Kf = c′ + σ′c·tan φ′ (G-10).
     - Kf: G-7 si c′ = 0; si no, G-8 con σ′fc = σ′c, la normal en el plano de falla (X53 §1.2).
     - Kc por G-11; τff por G-12.
   - **Acotado:**
     - Un Kc fuera de [1, Kf] se lleva al extremo, con el aviso `rapid_drawdown_kc_clamped` y su conteo.
     - Si el denominador de G-11 o de G-8 es ≤ 0, o Kf no es finito, τff = mín(τ₁, τ_Kf), con el aviso
       `rapid_drawdown_kc_fallback` y su conteo.
     - Nunca se acota en silencio.
   - **1970** (G-18, G-19): s₂ = mín(c′ + σ′c·tan φ′, c_r + σ′c·tan φ_r). Es la envolvente inferior; equivale a G-18 y
     G-19 y cubre el caso paralelo.
4. **Etapa 2:**
   - Materiales con `drawdown`: φ = 0, c = τff (DWW) o s₂ (1970), y u = 0.
   - Los demás materiales: c′, φ′ y la u de la línea de después.
   - Agua embalsada y empuje de la línea de después.
   - Resultado: F₂.
5. **Etapa 3** (solo DWW, G-13 a G-15):
   - En cada dovela de un material con `drawdown`: σ = N/Δℓ de la etapa 2; σ′d = σ − u_después; s_d = c′ + máx(0,
     σ′d)·tan φ′.
   - Si s_d < τff, la dovela pasa a drenada, con c′, φ′ y u_después.
   - Si alguna pasa, se resuelve F₃ y el FS final es F₃. Si ninguna pasa, el FS final es F₂.
6. **B̄** (`method: "bbar"`; Slide2 #100-#101, Morgenstern 1963):
   - Δh(x) = máx(0, y_antes − y_terreno) − máx(0, y_después − y_terreno): la columna de agua embalsada retirada sobre el
     terreno.
   - En los materiales con `bbar`: u = u_antes − B̄·γw·Δh. Se recorta a u ≥ 0, con el aviso `rapid_drawdown_u_clipped`
     y su conteo.
   - Los demás materiales usan la u de la línea de después.
   - Una sola resolución.
7. **Salida:**
   - `results[].rapid_drawdown = { "method", "stages": [{ "stage", "fos", "status", "iterations" }], "fos_final",
     "governing_stage", "drained_slices", "kc_clamped", "kc_fallback" }`.
   - El `fos` del método es el FS final. `slices[]` son las de la etapa que gobierna.
   - En las dovelas de materiales con `drawdown`: `slices[].drawdown = { "sigma_c", "tau_c", "kc", "tau_ff", "drained"
     }`.
   - La búsqueda minimiza el FS final; cada candidato corre todas sus etapas.
   - Avisos nuevos en la lista E6 y en los catálogos de F10.8:
     - `rapid_drawdown_stage1_unstable`
     - `rapid_drawdown_kc_clamped`
     - `rapid_drawdown_kc_fallback`
     - `rapid_drawdown_u_clipped`
   - Informativo: `rapid_drawdown_no_undrained`, para DWW o 1970 sin ningún material con `drawdown`, o B̄ sin ningún
     material con `bbar`. El desembalse no cambia la resistencia, así que la función estaría ausente.
8. **Filas** (las arma el redactor de filas en `docs/ag/contrato/filas_ag2/`, con su propio `INDEX.json` y la forma de
   F10.11. Van aparte porque los tipos de AG-0 todavía no leen `rapid_drawdown`; AG2-0 las conecta al arnés):

   | Puerta | Fila | Criterio |
   |---|---|---|
   | prototipo | USACE, DWW con Bishop, El. 103 → 24, n = 12 (14 dovelas del motor): F₁ 2,2237, F₂ 1,5232, F₃ 1,4428 | 1e-6 del prototipo X57 (mismas dovelas) |
   | publicado | USACE: F₂ 1,52 y F₃ 1,44 (EM); Slide2 #96: 1,443 | 1 % |
   | oráculo | USACE (geometría del EM, R = 209,9 ft): Bishop y Morgenstern-Price constante, n = 100 | 0,1 % de cSlope `0f07e7a` (WASM) con `waterUnitWeight` igualado al del modelo (62,4 pcf = 9,802229 kN/m³): 1,43383 y 1,43522. Con el γw por omisión de cSlope (9,807) da 1,43348 y 1,43487, que no son el mismo problema. El DWW del WASM salta ±2e-4 con n (n = 100/200/400: 1,43383/1,43310/1,43316), así que no admite un criterio menor que 0,1 % |
   | oráculo fino | USACE, igual que la fila anterior, con N = 400 (F10.11) y xslope 1.1.0 armado desde la geometría del EM (no desde el `.sli`): Bishop y Spencer (= Morgenstern-Price con función constante) | Bishop: 2e-4. xslope − prototipo: −3,5e-5, −4,2e-5 y −3,7e-5 con n = 100, 200 y 400, estable (xslope queda por debajo). Spencer: 0,1 %, porque no hay prototipo propio |
   | prototipo | USACE 1970 con Bishop, n = 12: 1,2400 | 1e-6 |
   | publicado + identidad | B̄: #100 (1,212) y #101 (1,417) | 0,1 % de lo publicado, y FS igual al estático V069b / V070 en el mismo círculo (`fos_rel` 1e-12) |
   | identidad | sin materiales con `drawdown` y con la línea de antes igual a la de después | FS y dovelas idénticos bit a bit al estático |
   | cota | FS final del desembalse **real** (103 → 24) ≤ FS estático con la línea de después × (1 + 0,01), en los 59 círculos de la malla del USACE de X57, con n = 25 | constante calibrada. Máximo medido +0,596 %, en 1 de 59 círculos, el (57,0; 123,0; 134,42). En el mismo círculo xslope da +0,453 %: el exceso es del método (la etapa 3 compara con las N′ de la etapa 2), no del prototipo. Con 24 → 24 (X57 §6 I2) el máximo es +0,348 %, pero esos pares no desembalsan y no se usan. Walter Bouldin (local): +0,08 %. **Mutación de control:** con F₂ en lugar del FS final (un motor sin etapa 3) la cota debe fallar en al menos un par. Reemplaza el 1 + 0,005 que propuso X57 |
   | unidad | G-5/G-6 contra la Fig. G-5 (d = 1379,1 psf, ψ = 18,24°); G-9 con Kc = 1; G-10 con Kc = Kf | 1e-12 (G-5/G-6 contra la figura: 0,1 %) |
   | espejo | USACE espejado | 1e-9 |
   | retenida | USACE 1970 publicado (1,35) | requiere el método sueco modificado con θ constante, que va a B5 con USACE 1 y 2 (pregunta 3 de X57; decisión del coordinador) |
   | retenida | Pumped Storage (#99 DWW 1,534; SLOPE/W 1,55) | no se reproduce: 1,436-1,461; xslope da 1,4627 en el mismo círculo. Pregunta 1 de X57; decisión del coordinador |
   | local (`solo_slide2`) | Pilarcitos (1,0428 frente a 1,043), Walter Bouldin (1,0381 frente a 1,039), 1970 de #97/#98 con Bishop | se miden con la instalación del usuario; no se versionan |

9. **Costo:** 3 soluciones por superficie en DWW (2,81 en promedio), 2 en 1970 y 1 en B̄. Factor medido sobre el
   estático: Bishop 1,7-2,1× y Spencer o Morgenstern-Price 2,6-2,8×. Se presupuesta 3×; `ogs bench` lo mide en la ola.
10. **Fuera de v0.10:** Lowe-Karafiath (A7); el método sueco modificado y la opción `constant_theta` (a B5); el
    desembalse con M2.
11. **Olas de AG-2:**
    - AG2-0 agrega estos tipos al esquema 0.10, con la compuerta, la validación, el stub `todo!("AG-W2")` y las filas en
      RED. Empieza después de integrar AG-0, porque los dos tocan el generador del esquema.
    - W2 implementa el desembalse en un módulo nuevo, `drawdown.rs`, más la orquestación en `lib.rs` y el informe.
    - WC implementa la web del desembalse.

### E20c · Seguridad y propagación de W2 — revisión del commit `0c1a0311`

La revisión independiente y los contramodelos ejecutados impiden integrar W2 tal como está. Antes de integrar:

1. Una salida con `status: converged` no puede llevar tensiones, resistencias ni factores no finitos: G-12 debe tratar
   el caso degenerado `Kf = 1` sin dividir por cero, con fallback explícito y su aviso cuando corresponda.
2. Hasta disponer de una formulación y un oráculo para el acoplamiento, se rechaza `drawdown` junto con `joints` o
   `anisotropy` en el mismo material. No sustituir silenciosamente la resistencia de una etapa por una junta drenada.
   Esta restricción es preventiva y documentada; no afecta materiales sin esos campos.
3. `piezometric: "dry"` se permite en materiales que drenan y debe funcionar sin pánicos en todos los métodos y
   búsquedas admitidos. Se aclara que no se combina con `drawdown` en el mismo material (E20b §1); tampoco con `bbar`
   de desembalse, ya que el material seco no tiene presión de agua retenida. Rechazar esas combinaciones por nombre.
4. La presión de la etapa debe llegar antes de evaluar contactos, SHANSEP y cualquier consumidor de tensiones. En
   `method: "bbar"`, la u de E20b §6 debe regir tanto la elección de material como σ′v y Su; entre etapas no se puede
   alimentar la envolvente de un material con tensiones de otro sin una regla física verificada. Si un caso no puede
   implementarse correctamente, rechazarlo explícitamente y documentar la limitación; no inventar una solución física.
5. En B̄, incluir en la partición los vértices de la línea anterior y posterior pertinentes al modelo, preservando la
   identidad sin materiales con B̄ cuando el contrato la exige. Una superficie fija no convergida no tendrá
   `rapid_drawdown.fos_final` ni `governing_stage` como resultado válido; conservar el estado de cada etapa.
6. Propagar los avisos existentes y el informe completo de pasadas/resistencia de la etapa ejecutada, también para
   búsqueda no circular y leyes iteradas. Mantener `u_clipped` como conteo explícito en el bloque de salida de §7.
7. Cada contramodelo aceptado debe tener una regresión que falle sin la corrección; arreglar el test que etiqueta
   `usace_2_stage` pero ejecuta `duncan_3_stage`. Reproducir filas, unidades, identidad y puertas sin reducir
   tolerancias. Las sospechas de pesos saturados y avisos de caras requieren contraste separado y no se dan por
   verificadas solo por la revisión estática.

### E20d · Robustez de grillas — revisión del commit `9a0b7693`

La revisión y sondas independientes en `ag-w1c` demostraron cinco fallos; W1c no se integra hasta corregirlos:

1. `-0.0` y `+0.0` son la misma coordenada geométrica para orden, detección de duplicados, envolvente y
   triangulación; ordenar canónicamente sin perder puntos extremos ni depender del signo de cero.
2. Una envolvente válida de 147 puntos sobre `y = −x²` no debe ser rechazada por un límite arbitrario de flips. La
   triangulación sigue siendo Delaunay, determinista y terminante; pruebas con bordes colineales y cocirculares.
3. La consulta de un nodo devuelve su valor finito, y ningún punto interior válido devuelve `NaN` por cancelación en
   las coordenadas baricéntricas. Usar evaluación consistente con predicados robustos o devolver error explícito si el
   cálculo no es fiable; no sustituir una presión no finita por cero.
4. Las operaciones geométricas y TPS no deben desbordar o subdesbordar en silencio ni marcar como cocircular una
   configuración por `NaN`. Se prefiere normalización numérica con conservación del problema; para entradas fuera de
   un dominio seguro demostrable se permite rechazo explícito con `InvalidModel` que nombre la grilla. No se afirma
   que escalas como `1e155` sean representativas de un modelo geotécnico. No relajar precisión sin evidencia.
5. Un fallo de construcción de grilla debe propagarse como error de modelo descriptivo, **nunca `panic!`**. Mantener
   inalterada la ruta sin grillas y asegurar que datos inválidos no lleguen como resultados aparentemente válidos.
6. Los contramodelos confirmados se prueban RED→GREEN; agregar casos casi degenerados con predicado exacto no trivial,
   ceros de signo mixto, transformación de escala/traslación y prueba contra SciPy reproducible. Medir el coste de
   grillas representativas y TPS hasta 2000 sin prometer tiempos antes de ejecutarlos. Si no puede satisfacerse un
   caso correctamente, informar la limitación y rechazarlo explícitamente, nunca inventar interpolaciones.

### E20e · Cierre numérico W1c — revisión del commit `1968a061`

El coordinador reprodujo tres fallas de la revisión de cierre (`ag-w1c-closure-independent/tests/closure.rs`,
3/3 RED en release). El módulo sigue bloqueado; las entradas y los resultados se conservan en scratch y en la
revisión completa `ag-w1c-final-lens-a/out.md`.

1. **Invariante de campo constante y pesos:** en un TIN con cuatro nodos y valores todos `100`, el punto interior de
   la prueba da `130,9895833333334`. Un filtro que garantiza el **signo** de un determinante no garantiza su
   exactitud relativa para pesos baricéntricos. Toda consulta interior debe preservar valores constantes y, para una
   interpolación lineal correctamente calculada, la partición de la unidad y el rango convexo de los nodos. Si no se
   puede evaluar con fiabilidad, devolver `InvalidModel`; nunca un valor finito erróneo o aplicar recorte para ocultarlo.
2. **Predicados y escala mixta:** en la malla con coordenadas normales y componentes `e = 2^-550`, los residuos
   de `two_sum` pueden subdesbordar dentro de productos de expansión incluso cuando las diferencias redondeadas
   parecen seguras. La triangulación devolvió `5,4266571032350524e-164` en vez de `100` y clasificó un punto
   estrictamente exterior como interior. El coordinador comprobó el signo del predicado con `fractions.Fraction`.
   Detectar y rechazar la operación no fiable, o implementar predicado verdaderamente exacto sin desbordamiento ni
   subdesbordamiento; una prueba de coherencia Delaunay que usa el mismo predicado no es un oráculo independiente.
3. **TPS mal condicionado:** la revisión plantea un ejemplo con nodos cercanos para el cual el residuo de nodos
   pasa pero el error hacia adelante supera dicho residuo; también detecta que no se comprueban las filas `Pᵀw = 0`.
   Tratarlo como hipótesis hasta contrastar **la salida real Rust** contra un oráculo de alta precisión construido
   desde los mismos bits `f64` (`Decimal.from_float`, no `Decimal(repr(...))`), y comparar las tres restricciones.
   No afirmar estabilidad general a partir de un residuo. Reparar o rechazar explícitamente lo que se demuestre no fiable.
4. Los contramodelos F01/F02 deben ser RED→GREEN sobre el commit previo y el nuevo. Mantener errores numéricos
   distinguibles de `outside`; cubrir escalas/traslaciones y cada método afectado. Los casos de sobre-rechazo y costo
   F03/F05 se distinguen de resultados silenciosamente incorrectos; medir antes de prometer mejoras. Los demás hallazgos
   del revisor son hipótesis hasta su reproducción independiente. No tocar la física de desembalse ni integrar/push.

### E20f · Segunda revisión de cierre W1c — commit `7e8f9b2d`

La revisión de cierre y las pruebas del coordinador en scratch `ag-w1c-closure-independent/tests/closure_r3.rs`
reproducen tres fallos. No se integra W1c hasta corregirlos y repetir puertas y revisión:

1. **Sobre-rechazo ordinario de TIN:** para `[[0,0,1],[10,0,1],[0,10,49]]`, la consulta `(1,0)` se rechaza aunque
   su interpolación es 1. Una grilla hidrostática regular de 40 × 40 m también rechaza `(8.8,30)`. La verificación de
   rango convexo no puede fallar por un único redondeo ordinario; debe conservar las garantías E20e y resolver bordes
   reales con precisión controlada, sin aceptar ni recortar desvíos arbitrarios. Cubrir otros rangos y aristas con
   valores iguales o distintos, y demostrar RED→GREEN.
2. **TPS mal condicionado con extrapolación:** puntos `[[0,0,10],[25,1e-15,20],[50,0,35],[75,-1e-15,45],
   [100,0,60]]`, `TPS` con `outside=extrapolate`, consulta `(50,10)`: Rust devuelve −0,9930265187815266 y
   `pressure` lo recorta a 0; oráculo independiente con los mismos bits `f64` y `Decimal.from_float` converge a
   34,534110269223486 a 100 y 150 dígitos. Es una consulta **fuera** de la envolvente con extrapolación habilitada, no
   un resultado del slicer integrado. El residual pequeño no basta: implementar una guarda o cómputo que evite valores
   erróneos o rechazar explícitamente; no fijar un valor de tolerancia sin justificarlo con barridos y casos válidos.
3. La revisión propone otros casos TPS interiores, cambios de escala y de desplazamiento de valores: son hipótesis hasta
   contrastar salida Rust con oráculo independiente de los mismos bits. Cubrir escala pequeña, offset y ambas políticas
   de fuera. No sustituir presión errónea por cero, extrapolación aparente ni dato fuera de la envolvente; conservar
   pruebas E20d/E20e, SciPy, WASM, identidad y límites documentados. Revisión F03–F06 no demostrada no se cierra por
   declaración. El costo de localizar puntos se mide aparte, no justifica perder exactitud.

### E20h · Tercera revisión de cierre W1c — commit `e56ba416`

El coordinador reprodujo 3/3 fallos en release (`ag-w1c-closure-independent/tests/closure_r4.rs`) y contrastó
salidas interiores y extrapoladas contra el sistema TPS a 100 y 150 dígitos desde los mismos bits `f64`. W1c no se
integra hasta resolverlos y verificar de nuevo; una cota estimada no se denomina certificación rigurosa.

1. **Invariancia por desplazamiento en datos ordinarios:** TPS debe aceptar un plano bien condicionado de 10×10 m
   con cargas totales `[1000,1000,1000.001,1000.001]`, y evaluar el centro cerca de `1000.0005`; la versión revisada
   rechaza el sistema en el nodo por la cota dependiente del offset. Cubrir también `3500±mm`, offsets positivos y
   negativos, datos constantes, unidades y rangos casi nulos. La guarda no debe depender artificialmente del origen
   elegido para el valor. No eliminar las guardas frente a matrices efectivamente mal condicionadas.
2. **Fidelidad de la cota:** las salidas aceptadas no satisfacen la precisión declarada de `1e-9·rango`:
   `closure_r4` reproduce error **1,4475e-9** en un punto interior (rango 1) y **8,8591e-9** en un punto exterior
   con extrapolación habilitada. El resultado debe cumplir el criterio o rechazarlo explícitamente. Si solo puede
   implementarse un estimador, identificarlo como tal y no presentar su resultado como una garantía demostrada;
   cualquier cambio de tolerancia requiere una enmienda sustentada, no una relajación implícita.
3. **Auditar los sumandos:** el revisor señala pérdida de la parte baja cuando `hi == 0` para pares distintos,
   evaluación del núcleo cerca de `r=1`, piso de redondeo en el segundo residual y desbordamiento en el estimador de
   condición. Comprobar cada causa y convertirla en regresión propia antes de modificarla; un fallo al estimar condición
   debe rechazarse, no convertirse en condición cero. El factor que multiplica una estimación que puede ser inferior a la
   norma real no es una demostración general. En una grilla TPS de valores del orden de `1e-320`, el coordinador
   reprodujo `1e-9·rango = 0` en `f64` y un error real **8,6285e-6·rango** aceptado (oráculo Decimal 100/150 dígitos;
   `closure_subnormal.rs`). Es un dominio no físico, pero no se puede afirmar ahí la precisión prometida: rechazar lo
   no representable o formular una cota que tenga en cuenta la cuantización.
4. Conservar las garantías y pruebas E20d–f, SciPy/Decimal con bits exactos, W1b fallible y casos geotécnicos normales;
   medir cualquier cambio de coste. El fallo de estimador en una matriz TPS concreta y otros efectos del informe siguen
   hipótesis hasta reproducirlos. No modificar la física de desembalse ni hacer push.

### E20i · Desembalse: presión seca, diagnóstico de caras y oráculo

La revisión independiente de `09087171554e6a6f005c83760b836322b54d78e0` (`W2-FA1..FA6`) no aprobó la rama.
El coordinador reprodujo FA1–FA3 con su CLI congelado y también confirmó que el supuesto Spencer de la herramienta
es en realidad M-P con función por defecto. No integrar hasta corregir y repetir contramodelos y puertas.

1. **`dry` prevalece también con B̄:** en un material `piezometric: "dry"` admitido (sin `bbar` ni `drawdown` en
   ese material), `u=0` en todas las etapas, independientemente del método global. La regla debe actuar antes de
   seleccionar contacto y evaluar SHANSEP, sin alterar otros materiales. `cm_fa1_bbar_dry.ogs.json`: 5 dovelas secas
   hoy reciben `u=210..1282 psf`, exactamente como al eliminar `dry`, con salida convergida; se exige cero. Cubrir MC,
   SHANSEP, interfaces, ambos sentidos, DWW/1970/B̄ y búsquedas. La ruta estática `dry` depende de W1a: no se pide
   implementarla aquí, solo comprobar que no se altera y señalar el stub si corresponde. La salida sin el campo sigue
   su semántica ordinaria. Elige la implementación por invariante; la solución sugerida por el revisor es hipótesis,
   no requisito.
2. **Diagnósticos de caras congruentes con la etapa gobernante:** los modelos evaluados y el contexto de
   `interslice_shear_ratio` deben corresponder a la misma etapa que generó las dovelas y fuerzas, incluyendo línea de
   peso y semántica de presión y resistencia pertinentes; la API pública debe coincidir con el informe. No cambiar el
   FS solo para corregir el aviso E13k. El coordinador reprodujo: en FA2 dos modelos con peso y dovelas idénticos dan
   falso aviso solo en el de desembalse; en FA3 B̄=0 y estático equivalente dan la misma FS y dovelas, pero el de
   desembalse omite el aviso `interslice_shear_exceeds_strength`. Convertir ambos en regresiones, con espejo y B̄.
   **No extrapolar sin fundamento una fuerza hidráulica externa desde la regla de presión interna ni suponer `τff`
   en una cara:** deducir el diagnóstico de la formulación vigente de E13k, contrastar con una referencia o, si no hay
   definición respaldada para una etapa, desactivar expresamente el diagnóstico de esa combinación con aviso claro en
   vez de afirmar silenciosamente que pasó. Diferenciar el caso con `γsat` retenido del cambio de `u`.
3. **Oráculo y documentación:** `e20g_oracle_xslope.py` compara XSLOPE Spencer con OGS M-P por defecto `half_sine`.
   Igualar efectivamente los métodos (Spencer vs Spencer, o M-P `constant`) y recalcular todas las cifras desde ambos
   modelos con γw y n iguales; no copiar la cifra anterior. El coordinador verificó en n=400/γsat=140 el motor
   Spencer `1.4467098186066598` y M-P `half_sine` `1.4465599579337054`. Corregir texto del ejemplo que dice que el
   peso retenido «baja» FS cuando sus propias cifras suben; no convertir el signo en regla general.
4. Reproducir también las hipótesis numéricas FA6 (finitud cerca de `phi_r=90°` y overflow), y corregir lo demostrado
   sin permitir una etapa convergida con no finitos; preservar la semántica de los casos normales. Repetir las
   regresiones E20c/E20g, controles con/sin γsat, filas AG2, unidades, identidad 0/232, esquema, docs y oráculo; probar
   que cada regresión falla al revertir su corrección. Documentar límites y lo que quede sin resolver, sin push.

### E20g · Peso total retenido durante desembalse rápido

**Decisión explícita del usuario:** conservar el peso de cada dovela según la línea inicial durante las etapas e
implementarlo y verificarlo. Se sustituye exclusivamente para análisis con `analysis.rapid_drawdown` la regla de X57
que recalculaba `γsat` con la línea de después; F10.2.5 continúa sin cambios en análisis sin desembalse.

1. En cada tramo material de la columna, el peso **del suelo** se calcula una vez según la línea de antes:
   `unit_weight_sat` bajo esa línea y `unit_weight` sobre ella, con la semántica existente de `dry` y el fallback
   existente cuando no hay `unit_weight_sat`. La misma distribución y peso del suelo se usan en las etapas posteriores
   y en el método B̄ de desembalse. No reinterpretar este peso como flotante ni como una presión de poros.
2. Las presiones de poros, empujes y peso de **agua libre externa** siguen correspondiendo a su etapa: antes en la
   primera y después en las posteriores, o a las reglas B̄ ya contratadas. Retener peso de suelo no retiene el empuje
   del embalse ni congela el campo de presión. La regla cubre materiales drenados y no drenados permitidos por E20b/c.
3. Garantizar la misma partición espacial en las etapas y cortar en los vértices necesarios de ambas líneas cuando
   intervengan en los cálculos; mapear explícitamente las dovelas y sus materiales, sin relajar el rechazo E20c por
   cambio de material. No modificar la partición histórica cuando la nueva regla sea inerte (p. ej. ninguna columna usa
   `unit_weight_sat` distinto de `unit_weight`), salvo que una regla previa ya exigiera cortes.
4. Pruebas RED→GREEN con `unit_weight_sat ≠ unit_weight`: porciones sobre, entre y bajo las líneas; materiales
   drenados/no drenados, más B̄; mismos pesos de suelo antes/después sin congelar `u` ni cargas de agua. Comparar
   pesos contra integración geométrica independiente y mostrar FS por etapa, con `γw` igualado. Incluir la geometría
   escalonada de una línea y al menos una superficie fija y una búsqueda. Cubrir identidad sin campo o con pesos
   iguales, el ejemplo G-5 publicado y modelos de varias capas. Ejecutar el oráculo independiente pertinente antes
   de afirmar equivalencia física y documentar toda diferencia.
5. **Fuente y alcance:** XSLOPE, «Rapid Drawdown Analysis», sección *Unit weights*, pesa las dovelas con la línea de
   etapa 1 en las tres etapas: https://xslope.org/en/latest/lem/rapid/ . USACE EM 1110-2-1902, apéndice G §G-4,
   usa peso constante en G-5 bajo la hipótesis de pesos iguales sobre y bajo el agua; ese ejemplo no verifica por sí
   solo pesos distintos: http://www.civil.uwaterloo.ca/maknight/courses/cive554650/lectures/EarthDams/US-Army/US%20Corps-slope%20stabilty.pdf .
   La elección no pretende representar evolución transitoria real de saturación; documentar el supuesto.

### E20j · Segunda lente de desembalse: estados y extremos numéricos

Revisión `W2B` del mismo commit `09087171`; coordinador reprodujo los casos en el binario congelado. W2B-02
repite el problema E13k ya recogido en E20i; no tomar como cerrado el `dry`+B̄ de W2-04, que FA1 demostró abierto.
1. **Coherencia del informe:** en `rapid_drawdown`, `results[].fos` es el FS final y debe coincidir con
   `rapid_drawdown.fos_final`; si el estado no es `converged`, ambos son `null`, igual que `governing_stage`.
   Se pueden conservar los valores intermedios expresamente etiquetados en `stages[]`. El coordinador reprodujo
   `not_converged` con `results.fos=250.10125681700788` y `invalid` con `1.5231975092767727` pese a `fos_final=null`.
   Probar fallos en B̄ y etapas posteriores, las tres variantes y búsqueda; no modificar la semántica de la ruta
   estática fuera de este alcance sin decisión y prueba de identidad.
2. **Extremo de envolvente:** `phi_r=89.9999995°`, `c_r=0` produce `1-sin(phi_r)=0` en `f64` y el fallback
   absorbe `NaN` mediante `min`, aunque el ángulo es admitido. Con `σ′c=-46.850274...`, la dovela 22 obtiene
   `τff=500` cuando la formulación con `c_r=0` y `σ′c≤0` exige `τ₁=0`. El análisis devuelve convergido
   FS `6.468468661956154`; un modelo vecino con `phi_r=89.999°` da `5.287052732868142`, pero **no es un oráculo
   del mismo modelo**. Verificar con cálculo de alta precisión para las mismas entradas, o rechazar explícitamente si
   no se puede resolver con fiabilidad. Sin `c_r=0`, otro caso devuelve `invalid` con `cohesion` y `tau_ff` en `null`;
   detectar y comunicar el fallo numérico antes de producir informe con no finitos, incluso si la etapa es inválida.
   Cubrir la vecindad de 90°, casos sin fallback y con fallback, espejo y casos ordinarios. No afirmar un error exacto
   de FS basado solo en el ángulo vecino.
3. **Identidad con pesos iguales:** sin `bbar`, con `γsat=γ` y líneas distintas, el coordinador observó misma FS y
   partición que el estático pero hasta `1.1368683772161603e-13` de diferencia en peso de una dovela. E20g exige
   identidad cuando la regla es inerte: preservar también los valores de dovela bit a bit donde no exista otra razón
   contractual para cambios, y probar caso mixto con/sin `unit_weight_sat`. No relajar los cortes necesarios al haber
   diferencias de peso o `bbar`.
4. Pruebas originales: `ag-w2-e20g-final-review-A/p01a_bbar_maxiter1.ogs.json`, `tmp_mma_60.ogs.json`,
   `p02_phir_89_9999995_fallback.ogs.json`, `p02_phir_89_9999995_cr100.ogs.json`, `tmp_in_bb.ogs.json`,
   `tmp_in_st.ogs.json`; pruebas propias RED→GREEN y replay sobre el binario final. E20i sigue vigente.

### E20k · Cuarta revisión de cierre W1c: extrapolación TPS

La revisión independiente del commit `5b50dae0ecc369a6b6b77a4d43f8df32252c4feb` encontró resultados TPS erróneos
aceptados exclusivamente en las extrapolaciones ejecutadas; en el barrido reportado no encontró fallos interiores,
lo que no demuestra su ausencia. El coordinador reprodujo en release dos familias de casos con entradas exactas y oráculo
Decimal; los mecanismos propuestos se confirmarán con regresiones y pruebas de mutación antes de considerarlos cerrados.
No integrar W1c hasta corregirlas y volver a revisar; las propuestas concretas de código se tratan como hipótesis.

1. **Centrado de valores:** `rhs=(p[2]-value_shift)/value_scale` redondea antes de calcular residuos y la perturbación
   se amplifica en geometría casi colineal. Para los puntos `[[0,0,0],[0.1,dy,0.1+0.5*dy],
   [0.2,-dy,0.2-0.5*dy],[50,0,50],[100,0,100]]` (operaciones de entrada `f64`), TPS con extrapolación devuelve:
   - `dy=1e-14, q=(50,-80)`: `interpolate=-6.570817932442317`, presión recortada `0`, oráculo
     `10.031971113494364…` (16,6 % del rango de error e inversión de signo).
   - `dy=1e-15, q=(50,-110)`: `interpolate=pressure=53.748262765028414`, oráculo `-4.956039718945244…`
     (presión exacta recortada a `0`, error 58,7 % del rango). Ambos puntos son exteriores y la extrapolación está
     habilitada. También probar distancias de separaciones geotécnicas y rechazar correctamente cuando no pueda
     alcanzarse la tolerancia; no ocultar fallos mediante recorte de presión.
2. **Coordenadas del bloque polinomial:** `hats` al ensamblar el sistema ignora `xy_lo`, a diferencia del cálculo de
   consulta; con `dy=7e-7` en `PURE_C_far_dy_7e-7`, consulta `(-200000,200000)`, Rust devuelve
   `512.1244166597021` frente a Decimal `512.124390940452008…` (`5.84369e-8·rango`). El ejemplo usa extrapolación
   remota y valores centrados exactos por Sterbenz; no afirmar que ese alcance sea geotécnicamente habitual. Verificar
   también variaciones próximas e interiores. El resultado debe cumplir `1e-9·rango` o rechazarse explícitamente,
   sujeto a cuantización bien declarada, sin usar un estimador heurístico como demostración universal.
3. **`floor_norm`:** confirmado por inspección que lee el array `a` tras LU in situ; ya no corresponde a la matriz
   original. Corregir la procedencia de las magnitudes con prueba discriminante que falle sin corrección, conservando
   el costo razonable. Un cambio real de decisión por esta causa no está demostrado; no inventarlo. El `value_rest`
   redondeado en ruta parcial DD es hipótesis, reproducir antes de afirmar un fallo. El desbordamiento del centro de
   valores con entradas enormes provoca rechazo seguro con mensaje incorrecto; corregir o documentar sin sobreprometer.
4. Ejecutables y referencia del revisor están en scratch `ag-w1c-e20h-math-audit`: `attack_boom_all`, `attack_round4`
   y `oracle_independent.py`; reconstruirlos contra el commit final antes del replay. Oráculos a 100 y 150 dígitos con
   mismos bits `f64`, además de contramodelos previos y SciPy. Exigir RED→GREEN, barridos con distintos offsets,
   escalas, permutaciones, interior/exterior y presiones recortadas; mantener API fallible y errores distintos de
   outside, pruebas E20d–h, WASM y 0/232. F06 y conexión W1b permanecen fuera de alcance; ninguna ruta `/home/` nueva.

### E20l · Cierre W2 (Terra): activación de la regla de peso y no finitos en búsqueda

La revisión de cierre con Terra del commit `d7574304fbad02da874ad06afd315fab798e2002`
(`$TMPDIR/ag-w2-e20ij-terra-review/out.md`, modelos en `work/`) dio NO APTO; el coordinador reprodujo T-01 y T-02
con el CLI congelado (sha256 `e569e491…`). Las demás comprobaciones de E20i/E20j quedaron cerradas o con cobertura
parcial; mantenerlas. No integrar W2 hasta corregir, repetir puertas y volver a revisar.

1. **T-01, activación de E20g (preexistente desde E20g):** `soil_weight_follows_the_line_of_before`
   (`drawdown.rs:662-666`) se activa si cualquier material **declarado** tiene `unit_weight_sat ≠ unit_weight`, aunque
   no tenga región. `work/inert_original.ogs.json` frente a `work/inert_unused.ogs.json` (B̄, material sin región con
   γsat=γ+5): 28 → 30 dovelas, FS `3.3134413011070394` → `3.3130332126026163`; igual en espejo. E20g §3 exige la
   partición histórica cuando **ninguna columna** usa γsat distinto. La activación debe decidirse por los materiales
   que realmente aparecen en las columnas de suelo de la superficie analizada: como mínimo, un material sin región
   nunca activa la regla; una región con γsat≠γ que ninguna columna de la superficie cruza tampoco cambia su partición.
   Conservar los cortes donde la regla actúa (`work/mixed_active_*`: cortes x=22/40, 30 dovelas, FS
   `3.065295410620477`). DWW y 1970 ya cortan en ambas líneas por la regla de partición entre etapas; no cambiarlo.
2. **T-02, no finitos en búsqueda:** las candidatas con `NonFinite` se descartan sin registrar la causa
   (`lib.rs:632-635` y su equivalente no circular), a diferencia de SHANSEP, que registra el error y aborta. Con
   `work/p02_phir_89_999_cr1e305_circ.ogs.json`, 149 de 350 candidatas dan individualmente
   `rapid_drawdown_non_finite_strength`, pero la búsqueda termina `converged` con FS `2.0856235777058054` sin aviso;
   en no circular, 139 de 350 semillas. **Decisión del coordinador**, alineada con el precedente SHANSEP del motor y
   con E20j §2: una resistencia no finita en cualquier candidata aborta el análisis con
   `rapid_drawdown_non_finite_strength`, nombrando superficie, etapa, dovela y campo; nunca se presenta una crítica
   cuando parte del dominio no pudo evaluarse por ese motivo. Los descartes ordinarios (`invalid`, `not_converged`)
   no cambian. Cubrir circular, semillas y refinamiento no circular, búsqueda sin supervivientes y espejo.
3. Ampliar la cobertura que la revisión dejó parcial: caras drenadas con línea de peso (FA2) y extremos de envolvente
   en búsquedas (FA6, W2B-03). Repetir todas las puertas de E20i/E20j, identidad 0/232 y el replay de `work/`.

### E20m · Cierre E20l: empates de redondeo en la activación y alcance de la identidad

Revisión de `fa7b7eaaa025c837ab00474315461755c645651b`: Terra (`$TMPDIR/ag-w2-e20l-terra-review/out.md`) dio
INCONCLUSO sin defecto de cálculo (T-02 cerrado, incluida la ruta global M4); MiniMax completó parte de la cobertura
(`$TMPDIR/ag-w2-e20l-minimax-review/out.md`, cortado por 429) y el coordinador reprodujo su pista.

1. **M-01, empate de redondeo:** `soil_weight_rule_active` (`drawdown.rs:686-695`) activa la regla con
   `hi.min(y_top_mid) > lo.max(y_base)`, que acepta un tramo de altura cero en aritmética exacta y positiva sólo por
   redondeo. Modelo `$TMPDIR/ag-w2-e20l-minimax-review/work/coord_w2_case.ogs.json` (B̄, n=12, cuña `wedge` γ=18,
   γsat=28 con un vértice exactamente sobre el arco en x=39.78460969082653 y la arista superior cruzada por el arco en
   x=41.14661717724002): la dovela 13 de la partición previa va de un punto al otro de esa arista, así que su cuerda
   **es** la arista superior de la cuña; el oráculo da solape 0.0, el motor activa la regla y re-corta. Estático 17
   dovelas FS `3.321182712586472`; B̄ 19 dovelas FS `3.320118269869941` (igual con el CLI base). Requisito: un tramo
   activa la regla sólo si su altura supera una tolerancia que absorba el redondeo de las ordenadas (relativa a su
   magnitud; seguir el precedente de tolerancias geométricas del motor y documentarla). Un tramo real por encima de
   la tolerancia sigue activándola. Regresiones: este modelo → partición y dovelas del estático bit a bit; la misma
   cuña levantada lo suficiente para un solape real (p. ej. 1e-6 m) → activa; espejo.
2. **D-01 (Terra), documentación:** `docs/formato-ogs-json.md:4876-4878` y `docs/limitaciones.md:704-705` prometen
   identidad con el estático con la regla inerte sin exceptuar los cortes que ya exigen las etapas (DWW y 1970 cortan
   en ambas líneas: 30 dovelas, FS `3.3130332126026163`, frente a 28 y `3.3134413011070394` del estático). Matizar.
3. **Cuña bajo la cuerda (MiniMax, hueco 1):** una franja entre el arco y la cuerda de la base no toca ningún punto
   medio y no activa la regla; es igual de invisible para el peso estático (`column_stress` recorta en la cuerda) y su
   efecto decrece con n (−3,31e-4 en FS al refinar, ≈9 % del error de discretización a n=24). Limitación aceptada:
   documentarla con esa causa, sin presentarla como específica de E20l.
4. **Coherencia en búsquedas (hueco 3, sin revisar aún):** agregar pruebas de integración en las que una región con
   γsat≠γ quede en el borde de activación de las candidatas (circular y no circular, B̄ y DWW): la crítica reportada,
   evaluada como superficie fija, debe dar las mismas dovelas, la misma decisión de regla y el mismo FS.
5. **Cierre de cobertura (revisión Terra de `8379cba4`, INCONCLUSO sin defecto; `$TMPDIR/ag-w2-e20m-terra-review/out.md`):**
   - **Invariante de refinamiento (hueco 2).** El análisis decide sobre la partición previa (`drawdown.rs:1167,1260`)
     y la API de caras vuelve a decidir sobre `report.slices` (`lib.rs:1472` → `drawdown.rs:592`). El coordinador
     sostiene, como hipótesis a demostrar, que ambas decisiones coinciden. Su argumento: la partición final refina la
     previa; dentro de una dovela sin vértices el solape `techo − max(piso, cuerda)` es lineal; los puntos medios
     nuevos quedan a ambos lados del anterior; y en un círculo las sub-cuerdas bajan. Por tanto, previa activa ⇒
     final activa, con la misma tolerancia, y previa inerte ⇒ no hay re-corte.
     Requisito: prueba de propiedad (geometrías aleatorias deterministas, círculo y polilínea, B̄, espejo) que afirme
     que la decisión sobre la partición final de cada informe es igual a la decisión del análisis. Agregar una prueba
     de integración en la que la razón de cara de la API y la nota E13k del informe salgan de la misma decisión.
     Si aparece un contraejemplo, la decisión pasa a tener una única fuente: se calcula una vez por superficie y la
     API la reutiliza.
   - **Crítica poligonal en el borde (hueco 3).** El barrido de Terra obtuvo siempre críticas circulares. Construir
     un modelo cuya crítica no circular sea genuinamente poligonal (p. ej. capa débil) y desplazar una región
     γsat≠γ por el borde de activación en pasos de la tolerancia. En cada paso, la crítica evaluada como superficie
     fija da las mismas dovelas, la misma decisión y el mismo FS. Agregar una región sólo fuera de la masa deslizante
     (no activa).
   - **D-02, documentación.** `docs/limitaciones.md:715` presenta el solape de 1e-6 m como universal. El umbral es
     `max(1e-9·escala, 256·ε·|ordenadas|)` y depende de la extensión del modelo: con 2000 m de ancho vale 2e-6 m y
     un solape de 1e-6 m queda inerte. Aclararlo con órdenes de magnitud y aclarar que el ejemplo es el caso M-01.
6. **Cierre de la revisión MiniMax de `1ca6db3c`** (NO APTO; `$TMPDIR/ag-w2-e20m5-minimax-review/out.md`, modelos en
   `work/`):
   - **H-01, el invariante de refinamiento no se cumple.** `slicer.rs:752-759` acepta cada nodo sólo si queda a
     `min_width = 1e-9·(q−p)` o más del anterior. Cuando un vértice de la línea de antes cae menos de `min_width`
     por delante de un nodo existente, el corte reemplaza a ese nodo (medido: 60,000000000 → 59,999999958). Así la
     partición final **no refina** la previa. Si el nodo descartado era el borde izquierdo de una dovela, esa dovela
     se fusiona con la anterior, y en un círculo su cuerda queda más alta.
     Con solapes entre 1 y ≈1,013 tolerancias el análisis decide «activa» y la API «inerte». Hubo 237 casos en
     100 396. El coordinador reprodujo `h2_confirmacion_sobre_el_informe`: análisis `true`, API sobre
     `report.slices` `false`, FS 5.528184058944466, 21 dovelas.
     Impacto medido: ninguno sobre FS, dovelas ni `r_v` en los 238 casos. La igualdad de decisiones que exige §5 sí
     está rota.
   - **Remedio de §5, una única fuente:**
     - La decisión se toma **una vez por superficie**, en el análisis, y viaja en el informe como
       `rapid_drawdown.soil_weight_before_line: bool`. Vale `true` si la regla E20g §3 pesó el suelo con la línea de
       antes; `false` si quedó inerte.
     - `stage_prepared` y `interslice_shear_ratio` usan ese valor y **no** vuelven a decidir sobre `report.slices`.
     - El rebanador **no cambia**: descartar el nodo a menos de `min_width` es la guarda de dovelas degeneradas de
       siempre, y tocarlo arriesgaría la identidad.
     - Documentar el campo en `docs/formato-ogs-json.md`, junto con la nota de que la partición final puede no
       refinar la previa dentro de `min_width`.
   - **H-02:** ninguna prueba fija la decisión de la API; la mutación `stage_prepared(…, &[])` sobrevive. Requisito:
     pruebas en las que el campo del informe sea igual a la decisión del análisis, y en las que el contexto que arma
     la API (`weight_line`) sea igual al del análisis. Deben incluir el contraejemplo de MiniMax como regresión,
     también en espejo. Una API que vuelva a decidir sobre las dovelas, o sobre otra partición, debe fallar.
   - **H-03:** agregar a la prueba de propiedad la familia E de MiniMax: vértice de la línea de antes a menos de
     `min_width` por delante de un nodo, con la lente en la dovela que empieza en ese nodo.
   - **H-04 (`float_roundtrip`):** queda fuera de W2. Se registra como ola transversal (identidad, oráculos Python,
     re-lectura de informes).

### E20n · Pistas paralelas y enrutamiento desde el 7-dic-2026

Pedido del usuario: paralelizar para evitar cuellos de botella y privilegiar tareas pequeñas delegadas a Sonnet,
usando el máximo de subagentes posible. Reemplaza el enrutamiento y los topes de F10.12.

1. **Enrutamiento.**
   - Código: Sonnet.
   - Tareas simples: Haiku.
   - Revisiones: Terra y, si se corta por cuota, MiniMax-M4 termina desde el informe parcial.
2. **Paralelismo.**
   - Hasta `delegation.max_concurrent_children` subagentes a la vez (hoy 6), varios de ellos Sonnet.
   - Cada pista es pequeña y tiene una superficie de archivos propia, su worktree y su rama `ag-<pista>` desde
     `ag-integracion`.
   - En los archivos compartidos, una pista solo agrega: no reformatea, no reordena y no renombra.
3. **Procesos pesados.**
   - Hasta 4 compilaciones de Cargo a la vez, con `CARGO_BUILD_JOBS=2` cada una.
   - Las pistas web no compilan Rust: reutilizan el WASM y el CLI de la integración.
   - Vitest corre con `--maxWorkers=4`.
4. **Verificación proporcional.**
   - Física del motor (W1a, W1b-g, W1b-b): puertas completas del coordinador y revisión externa por ola.
   - Web, herramientas, verificación e higiene:
     - verificación acotada del coordinador por rama: diff, puertas de la superficie y una comprobación funcional;
     - puertas completas una vez por lote integrado;
     - una revisión externa conjunta en el cierre del bloque (F10.12).
5. **Pistas.**

   | pista | contenido | depende de | superficie propia |
   |---|---|---|---|
   | W1a | F10.2–F10.6, F10.8 y D1 | — | `ogs-core` (presión de poros, rebanado y refuerzos), docs de formato y limitaciones |
   | T1 | `ogs pore-grid` y `pore_grid_from_csv` (F10.10) | — | `ogs-cli`, `ogs-py` |
   | V1a | arnés v0.10 → cSlope y batería minera, fase A (F10.11) | — | `verification/harness`, `verification/differential` |
   | WEB-agua | panel de agua: líneas con nombre y grillas CSV (F10.10) | — | panel de agua, lienzo del agua, acciones `water.*` |
   | WEB-mat | fuente de u, Hu, B̄, relleno y envolvente R del material; `udl` con exceso (F10.10, E20b §1) | — | panel de materiales, panel de cargas, acciones de material y de carga |
   | WEB-rd | desembalse: entrada en el análisis y tarjeta de resultados (E20b, WC) | — | panel de análisis, tarjeta de resultados del desembalse |
   | después | WEB-informe (informe, PDF y CSV del agua, `pore_excess`); WEB-avisos (traducción, navegación y versiones como tuplas); HIG (higiene); M2 F10.9 (tras W1a); W1b-g y W1b-b en paralelo entre sí (tras W1a); V1b, la fase B con el motor (tras W1a y W1b) | | |
6. **Revisores y modelos rápidos (usuario, 7-dic).**
   - GLM-5.4 (`zai`): hasta 2 revisores a la vez.
   - MiniMax-M4: 1 a la vez.
   - Terra: solo si hay cuota.
   - Una ola de física se revisa con lentes en paralelo: GLM A (matemática y contrato), GLM B (consumidores y
     entradas hostiles) y MiniMax C (identidad, costo y documentación).
   - La revisión corre en paralelo con las puertas del coordinador, sobre el mismo commit congelado.
   - Los modelos rápidos (DeepSeek V4.1 Flash, GLM-5.3 Flash; MiniMax-M3.1 Flash si hace falta) toman las tareas
     simples y cerradas (higiene, git, regeneración mecánica) sin ocupar cupos de Sonnet.
7. **Cuotas agotadas (7-dic, 08:10).**
   - Z.ai (GLM) y MiniMax respondieron 429 a mitad de las revisiones.
   - Las lentes cortadas continúan desde su informe parcial con DeepSeek V4.1 Flash, o con GLM-5.4 / MiniMax-M4 por
     `opencode-go` (verificados con una prueba de humo, que responde el mismo modelo).
   - En cada despacho se confirma en `state.db` el modelo que respondió.

### E20o · Fila publicada de grilla (Slide2 #13): número de dovelas y punto de consulta

Contexto: con W1b-g (`c8a298e5`), la fila `pub_grid_S2_13` (Slide2 #13, Cubzac-les-Ponts, Bishop, publicado 1,314,
`rel_tol` 1 %) es la única FALLA.

| Fuente | N | FS | Diferencia con 1,314 |
|---|---:|---:|---:|
| motor | 25 | 1,3295432 | +1,18 % |
| motor | 30 | 1,3256228 | +0,88 % |
| motor | 50 | 1,3254160 | +0,87 % |
| motor | 400 | 1,3248949 | +0,83 % |
| prototipo X56, presión en el punto medio de la cuerda | 25 | 1,3295432011746582 | igual al motor a 6e-14 |
| prototipo de la fila, con `u_arc` (presión en el arco bajo x_m) | 25 | 1,3250326 | +0,84 % |

Las cifras del motor las midió el coordinador con el CLI del escritor.

1. **Punto de consulta.** La presión de poros de la base se evalúa en el punto medio de la cuerda de la dovela, para
   toda fuente: línea, `ru`, grilla y B̄.
   - Así lo ha hecho el motor desde v0.1.
   - Coincide con la base recta de las dovelas de Slide2.
   - Las identidades lo exigen: la fila `grid_identidad_desde_linea` da ΔFS = 0 entre una grilla y la línea de la
     que sale.
   - La convención del arco (`u_arc`) es la del oráculo cSlope. Solo se usa para comparar con el prototipo y no se
     adopta.
2. **Número de dovelas de la fila.** `pub_grid_S2_13` se regenera con **N = 400** dovelas, como las demás filas
   publicadas de círculo fijo (V082a-c, con N ≈ 412).
   - Se aplica el criterio de F10.11: un número de dovelas por fila, elegido donde el piso de la comparación quede
     bajo el criterio.
   - Con 25 dovelas, el paso de la cuerda al arco ya mueve el FS 0,34 % (de 1,3295 a 1,3250). Con un criterio de 1 %,
     ese piso no es despreciable.
   - El `rel_tol` sigue en 1 %. La cifra del prototipo se registra con la convención del motor y con N = 400.
3. **Documentación.** `limitaciones.md` cita las tres cifras, como pasa con las demás filas retenidas o finas:
   - con las 25 dovelas de Slide2: +1,18 %;
   - con 400 dovelas: +0,83 %;
   - la referencia independiente de Pilot et al.: 1,24.
4. **Diagnóstico.** `grid_S2_12` sigue en diagnóstico (−5,3 %, retenida).
   - Con los datos de la fila, el motor la marca `invalid` por `m_alpha`: con `min_m_alpha` 0,2, las dovelas del pie
     a α ≈ −45° y φ = 37° no pasan.
   - Fuera de la fila, con `min_m_alpha` ≤ 0,1, da 1,01819 con N = 400, frente a 1,01816 del prototipo (3e-5).

### E20p · Aviso de prolongación: solo líneas con nombre (cierre de W1a)

Cierra H-A2, B-01 y C-01 de la revisión de W1a (`a85a5aa8`) con W1a-fix (`a0deeacb`). La lente F (GLM-5.4) dio APTO.

1. **Código y campo.** El aviso informativo es `piezometric_line_extended`, con un campo opcional
   `results[].extended_piezometrics` que lleva los ids, sin repetir y en el orden de las dovelas. El campo se omite
   cuando está vacío.
   - Se emite solo si la superficie que se informa lee la prolongación horizontal de una **línea con nombre**
     (`water.piezometrics`). En una búsqueda, cuenta la superficie crítica, no las candidatas.
   - Va en las tres listas de F10.8 y en E6.
2. **Línea por defecto.** `piezometric_line` **no** emite el aviso, aunque se prolongue: así los informes de v0.9
   quedan idénticos. Una línea propia igual a la por defecto tampoco lo emite.
   - Esto reemplaza lo que dicen F10.2.3 (líneas 87-88) y F10.8 (línea 220, «`piezometric_line` o el id»). Ahí, el
     aviso de la línea por defecto queda fuera.
3. **Momento de evaluación.** `pond_vs_material_line` y `piezometric_line_extended` se evalúan sobre las dovelas
   finales, con el material que eligió el contacto (`pore::surface_notes`).
   - El `a3_c4` original de la lente B sí merece el aviso: las 4 dovelas de la bajada en `mid` (`dry`) quedan bajo el
     estanque. Lo verificó a mano la lente F.
4. **Pendientes de baja severidad:**
   - una prueba de integración del aviso dentro de una búsqueda (F-obs-3);
   - la navegación de la web lleva a `/water`, porque no hay panel por línea (F-obs-4);
   - H-A5 (aceptar `dry` + `unit_weight_sat` con desembalse) sigue abierta como decisión aparte.

### E20q · Grillas fuera de la envolvente: motivo y conteo en todos los caminos (revisión de W1b-g)

Esta sección cierra los hallazgos G-01 a G-05 de la lente G y H-01 de la lente H sobre W1b-g (`c8a298e5`). Las
correcciones las hace W1b-int (tareas 6 a 9).

1. **Bases fuera (H-01, G-01).**
   - Con `outside: "error"`, si todas las bases del bloque analizado caen fuera de la envolvente, el motivo es
     `pore_grid_outside`, no `AboveGround`. Vale tanto para una superficie fija como para una candidata.
   - En la búsqueda, esa candidata se cuenta en el mensaje de descartes por la grilla.
   - `AboveGround` queda reservado para la geometría.
2. **Consumidores de punto (G-02).**
   - Cuando un refuerzo que la superficie usa (anclaje o clavo `interface`, pilote) consulta un punto fuera de la
     envolvente con `outside: "error"`, la superficie es inválida con motivo `pore_grid_outside` y se cuenta en la
     búsqueda.
   - El NaN interno (E20d/E20h, «NaN nunca 0») se conserva como mecanismo, pero no puede llegar como `m_alpha` ni
     como el texto S/D de E15l-11.
3. **Conteo de extrapolación (G-03).** El aviso `pore_grid_extrapolated` va acompañado del campo opcional
   `results[].pore_grid_extrapolated_count`, que cuenta las bases consultadas fuera y se omite cuando es 0.
4. **M2 (G-04).**
   - `pore_grid_invalid` es una causa de muestra inválida de M2, y está documentada.
   - Las muestras extrapoladas no llevan aviso por muestra: el aviso va en el resultado determinista.
   - `pore_grid_outside` como causa de muestra es **defensiva**: hoy no se alcanza (K-05 de la revisión del
     candidato). Con geometría fija, «fuera» vale para todas las muestras y aborta en el determinista; con búsqueda por
     muestra, la candidata fuera se descarta antes de ser crítica. Se conserva por si una variable futura mueve la
     grilla o la geometría.
5. **Cara E13k (G-05).**
   - La cuadratura de Simpson es exacta solo si u > 0 en toda la cara o si está presente la línea por defecto.
   - Si la grilla cruza u = 0 sin línea por defecto, el recorte u < 0 → 0 introduce un quiebre. El error medido es
     ≤ 5,4e-4 en P_w y 1e-5 en r_v, sin efecto en el FS. Se documenta y no se corrige.
   - Precisión (J-obs-3): esa cifra es una **medida** en los casos de la lente G, no una cota. Una capa de presión
     más delgada que la altura de la cara dividida por 64 puede perderse entera (P_w exacta 6 kN/m, medida 0), y con
     B̄ un cruce a 0,1 m del pie da un error de 2,3e-3. Solo afecta al diagnóstico E13k, nunca al FS.
6. **Fe de erratas de E20o.** La fila del prototipo con `u_arc` es con **N = 25**, no 30 (1,3250326; la lente G lo
   recalculó). De la cuerda al arco con 25 dovelas, el FS se mueve 0,34 %.

### E20r · Decisión del usuario: `dry` con `unit_weight_sat` en un desembalse (H-A5)

El usuario aprobó, el 7 de diciembre de 2026, admitir el caso en vez de rechazarlo.

1. **Se admite.** Con `analysis.rapid_drawdown`, un material `piezometric: "dry"` puede declarar `unit_weight_sat`.
   Desaparece el rechazo «… con piezometric "dry" y unit_weight_sat aún no se admite …» del motor
   (`drawdown.rs`) y su espejo en la web (`rapidDrawdown.ts`). Los demás rechazos de `dry` se mantienen, entre ellos
   `drawdown` (E20c §3) y `bbar`.
2. **Peso.** Un material seco pesa `unit_weight` (γ) en todos sus tramos, en todas las etapas y con todos los métodos de
   desembalse, incluido B̄. Es la semántica de `dry` de F10.2.5 en el análisis estático. La regla de E20g §1, que pesa
   con la línea de antes, no le aplica, porque un material seco no tiene línea propia. Su `u` sigue siendo 0 en todas
   las etapas (E20b §1).
   - **Oráculo exacto:** el mismo documento sin `unit_weight_sat` en ese material da el mismo informe bit a bit, salvo
     el aviso del punto 3. Vale para superficie fija y búsqueda, con los tres procedimientos (`duncan_3_stage`,
     `usace_2_stage` y `bbar`) y en el análisis estático.
3. **Aviso informativo `dry_unit_weight_sat_ignored`.** Se emite cuando algún material con `piezometric: "dry"`
   declara `unit_weight_sat` distinto de `unit_weight`, en cualquier análisis (estático o con desembalse), una vez por
   resultado, siguiendo el precedente de los avisos de material del bloque.
   - Texto de la web: «Un material marcado seco (piezometric "dry") declara unit_weight_sat: se ignora y el material
     pesa unit_weight».
   - Entra a la vez en `acceptance.rs::INFORMATIVE_WARNINGS`, en
     `verification/differential/run.py::OGS_INFORMATIVE_WARNINGS`, en `apps/web/src/engine/warnings.ts` y en la lista E6
     de `briefs/00_CONTRATOS.md`.
   - Con `unit_weight_sat == unit_weight` no hay aviso: no se ignora nada.
4. **Identidad.** Ningún documento que hoy se analiza cambia su FS. Solo cambia el estático con `dry` y γsat ≠ γ, que
   gana el aviso. Identidad 0/232 y replay W2 266/0. Si alguna fila o prueba fija la lista exacta de avisos de un
   modelo así, se actualiza nombrando este contrato.

### E20s · Lectura exacta de los números del documento (H-04)

El usuario lo aprobó el 7 de diciembre de 2026 como una ola aparte, después del merge del bloque AG a `main`.

1. **Lectura correctamente redondeada.** `serde_json` se compila con la feature `float_roundtrip` en todos los crates que
   leen JSON: `ogs-core`, `ogs-cli`, `ogs-wall`, `ogs-wasm`, `ogs-wall-wasm` y `ogs-py`, directamente o a través de
   `ogs-core`. Cargo unifica las features, pero se declara en cada crate que dependa de `serde_json`.

   Así, todo número de un documento `.ogs.json` u `.ogw.json` (y de los JSON que leen el CLI y las APIs) se lee como el
   f64 más cercano, igual que con `str::parse::<f64>`, `float()` de Python y `JSON.parse` de JavaScript. Hoy la lectura
   tiene hasta 1 ULP de error en algunos números: H-04 midió 5456 de 183 630 en 336 de 1443 archivos.
   - La escritura no cambia: `serde_json` ya escribe la representación más corta que vuelve al mismo f64.
2. **Oráculo exacto: una prueba de propiedad en `ogs-core`** con dos partes, y 0 diferencias en las dos:
   - **(a)** Recorre todos los JSON del repositorio: `crates/*/tests/data`, `verification`, `docs`, `examples` y los
     fixtures de `apps/web`. Para cada token numérico compara `serde_json::from_str::<f64>` con `str::parse::<f64>`, por
     bits.
   - **(b)** Al menos 100 000 f64 aleatorios, con semilla fija, cubriendo subnormales, exponentes extremos y enteros
     grandes. Cada uno se escribe de cuatro formas: con 17 cifras (`{:.16e}`), con la representación más corta
     (`{}`), con 20 cifras o más y con exponente en mayúscula. Al leerlos, los dos lectores deben dar los mismos bits.

   Con la feature desactivada, la parte (a) debe fallar: es la prueba RED.
3. **Identidad: excepción declarada y medida.**
   - Corpus de 232 modelos contra la base (`main` antes de la ola) y replay W2 de 266 modelos. Cada modelo cuyo
     informe cambie debe contener al menos un token que la base leía mal. El informe lista ese token y la diferencia
     por campo.
   - Un cambio relativo del FS mayor que 1e-9 se explica caso por caso. El caso esperable es un empate en la búsqueda
     que cambia de lado; se reporta, pero no bloquea.
   - Un modelo que cambie sin ningún token mal leído es un defecto.
4. **Valores fijados.** Una prueba o un archivo de referencia que fije un número exacto de salida se actualiza solo si
   su entrada contiene un token afectado, y el commit nombra E20s. Una referencia que cambie sin token afectado es un
   defecto.
5. **Paridad.** La web, que lee con `JSON.parse`, y los oráculos de Python, que leen con `float()`, ya leían
   exactamente. Las pruebas de paridad deben seguir en verde, y si alguna tenía una tolerancia que existía solo por
   este ULP, se ajusta.
6. **Costo.** Se mide el tiempo de lectura y de análisis del documento más grande del repositorio, por ejemplo uno con
   `pore_grid` o con muchas regiones, con la mediana de 7 corridas. Si el análisis completo sube más de 3 %, es un
   hallazgo.
7. **Documentación.** El párrafo de `docs/limitaciones.md` (~848) que describe el ULP se reescribe para decir que la
   lectura ya es exacta desde esta versión. `CHANGELOG.md` recibe una entrada con la medida de H-04 y la lista de
   archivos cuyo resultado cambió.
