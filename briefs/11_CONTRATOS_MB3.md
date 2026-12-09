# Contrato del bloque MB3: muro continuo anclado con agua y estratos (`.ogw.json` 0.3)

Bloque MB3 de OpenGeoSlide.

- **Rama de integración:** `mb3-integracion`, en el worktree `~/archivos/opengeoslide-wt/mb3-int`.
- **Base:** `ag-integracion` en `be9d5be3` (H-04 incluido), más la exploración E0 (`86bd2fcc`).
- **Plan:** `.hermes/plans/2026-12-08_030000-mb3-muro-continuo-anclado.md`.
- **Edición:** este archivo lo edita solo el coordinador. Los cambios posteriores son enmiendas numeradas `MB3-E<n>` al
  final, cada una con su evidencia.

El bloque agrega a `ogs wall` un tipo nuevo, `wall.type: "anchored_wall"`: un muro continuo con N filas de anclajes,
N estratos, napa y sobrecarga con un K elegido.

- **Sub-bloques:**
  - **A:** presiones y cargas (§2 a §6, que se congelan con este contrato).
  - **B:** filas de anclajes y bulbo por estrato.
  - **C:** muro continuo, viga y sección.
  - **D:** fondo y puente global.
  - **E:** clientes y documentación.
- **Estado de §B a §E:** son `[condicional]`. Su forma está fijada, y el detalle se cierra con una enmienda antes de su
  ola.
- **Lo que no cambia:** el motor de taludes (`ogs-core`) y el formato `.ogs.json`.
- **Neutralidad:** los informes de los documentos `.ogw.json` 0.1 y 0.2 deben quedar idénticos **byte a byte** (§0.3).

## 0. Reglas generales

### 0.1 Convenciones

Igual que en el contrato MB (§2):
- `z` es la profundidad desde el terreno retenido, positiva hacia abajo. `H` es la altura excavada.
- Unidades: kN, m, kPa y kN/m³; los ángulos del documento van en grados.
- Las fuerzas van por metro de muro, salvo que digan «por perfil» o «por anclaje».
- No se redondea nada internamente, salvo los incrementos discretos del contrato MB §2.5.

### 0.2 Especificación ejecutable

- La especificación ejecutable es **`verification/wall/prototypes/mb3_proto.py`**. Usa solo la biblioteca estándar,
  viene de E0-b y está ajustada por el coordinador en este contrato.
- Se toma con `envelope="fhwa_layered"` y sin `surcharge_default`. Las otras opciones del prototipo sirven solo para
  medir y **no** entran al motor.
- Si este texto y el código del prototipo difieren, **manda el código**. El escritor que lo note se detiene y lo
  informa; el coordinador corrige uno de los dos con una enmienda.
- El prototipo no valida igual que el motor: los errores y los avisos son los de §4. Los números deben coincidir con
  ≤ 1e-9 (§5, O-A2).

### 0.3 Neutralidad de la 0.1 y la 0.2

- `crates/ogs-wall/tests/mb3_frozen_v01_v02.rs` compara byte a byte el informe JSON y el CSV de los 38 `.ogw.json` 0.1
  y 0.2 del repositorio. La referencia es el fixture `tests/data/mb3_frozen_v01_v02.json`, generado por
  `verification/wall/freeze_v01_v02.py` con el binario de la base (`_coord-bin/ag-int-be9d5be3/ogs`).
- Esta prueba debe seguir en verde en todos los paquetes del bloque.
- **Nadie regenera el fixture**, salvo el coordinador con una enmienda.
- E0-b midió que reemplazar la envolvente de la 0.1 por la generalizada cambia `P_ap`, `T_H` y `DL` en 1 ULP. Por eso
  el tipo nuevo vive en **módulos propios** (D-MB3-10). Las funciones de la 0.1 (`pressure.rs`, `anchors.rs`, `pile.rs`,
  `design.rs`, `sweep.rs`) y la 0.2 (`part2.rs`, `earth.rs`, `seismic.rs`, `retaining.rs`, `sheet_pile.rs`) no
  cambian su cuerpo. Solo se puede ampliar su visibilidad (`pub(crate)`) para reutilizarlas.

## 1. Decisiones

| ID | Decisión | Estado |
|---|---|---|
| D-MB3-1 | K de la sobrecarga: `ground.surcharge.coefficient` es **obligatorio** si `pressure > 0`. Admite `"ka"` (K_A de Rankine de cada estrato, con escalón en cada contacto), `"k0"` (Jaky, 1 − sin φ′, de cada estrato) o un número `≥ 0`, que se aplica en toda la altura. No hay valor por omisión. | Cerrada (usuario, 8-dic: «usa tus recomendaciones») |
| D-MB3-2 | Envolvente: `P_ap = 1,3·Σ P_R,i`, con `P_R,i = ∫ K_A,i·σ′v dz` sobre el tramo del estrato `i` dentro de `[0, H]` y γ′ bajo la napa (GEC 4 §5.2.7, p. 60). Trapecio de la fig. 24 (p. 51) con N filas: `z_a = 2·z₁/3`, `z_b = H − 2·(H − z_N)/3` y `p_e = P_ap / (H − z₁/3 − (H − z_N)/3)`. La sobrecarga K·q y el agua neta se suman aparte (p. 52). Siempre sale el aviso `stability_below_subgrade_not_checked` (p. 60). | Cerrada (usuario) |
| D-MB3-3 | `wall.construction` es `"secant_pile"`, `"diaphragm"` o `"sheet_pile"`, y en los tres el muro es continuo. El berlinés sigue siendo el `soldier_pile_lagging` de la 0.1. | Cerrada (usuario) |
| D-MB3-4 | Fondo en MB3-D (§D): Das-Chang (Das 7.ª ed., ec. 10.16, p. 521) con q; Nc de Bjerrum-Eide como dato opcional; FS mínimo de 2,5 permanente y 1,5 temporal (GEC 4 p. 107); aviso Ns > 4 (GEC 4 ap. C). | Cerrada (usuario); detalle `[condicional]` |
| D-MB3-5 | Las cargas de diseño de los anclajes son las de **áreas tributarias**. El momento sale de la **viga continua** (§C) y la **rótula** se informa como contraste. | Cerrada (usuario) |
| D-MB3-6 | Formato `.ogw.json` 0.3. El número de la release lo decide el usuario al publicar. | Cerrada (usuario) |
| D-MB3-7 | `anchors.plane_phi` vale `"min"` por omisión (el menor φ′ de los estratos retenidos), `"toe"` (el estrato sobre el sello) o un número. `"min"` es conservador: un φ′ menor da un plano más tendido y un tramo libre más largo. GEC 4 no fija la regla para estratos. | Cerrada (coordinador) |
| D-MB3-8 | `cohesion = 0` en todos los estratos de la 0.3. El método aparente es para suelos sin cohesión; las arcillas no drenadas (Ns) entran en D. | Cerrada (coordinador) |
| D-MB3-9 | Agua hidrostática sin flujo: `u_net = γw·[(z − z_w)⁺ − (z − z_e)⁺]`, constante bajo `z_e` hasta el sello. Es el límite superior conservador: EM 1110-2-2504 da el empuje no balanceado en todo el empotramiento (p. 4-6), y GEC 4 §5.2.9 (pp. 62-63) da menos con flujo. Se declara en `assumptions`. | Cerrada (coordinador) |
| D-MB3-10 | El tipo nuevo vive en `crates/ogs-wall/src/anchored/`: `mod.rs`, `diagram.rs`, `pressure.rs` y `loads.rs` en A; `rows.rs` en B; `beam.rs` y `section.rs` en C. `model.rs`, `lib.rs`, `report.rs` y `csv.rs` solo **agregan** variantes y tipos. | Cerrada (coordinador) |
| D-MB3-11 | El caso académico **no entra al repositorio**, como en U1 del contrato MB. Su comparación es privada. | Cerrada |
| D-MB3-12 | La 0.3 es un superconjunto: lee todos los tipos de la 0.1 y la 0.2 con el mismo resultado, y `anchored_wall` pide `"version": "0.3"`. | Cerrada (coordinador) |
| D-MB3-13 | La 0.3 no tiene barrido (`optimization`): calcula un solo diseño por documento. | Cerrada (coordinador) |

## 2. Formato 0.3 (`anchored_wall`)

- Los campos comunes (`format`, `version: "0.3"`, `units`, `meta`) siguen las reglas de la 0.1.
- Todos los objetos rechazan campos desconocidos y arreglos en lugar de objetos.
- La columna **Sub** indica qué sub-bloque **usa** el campo. A lee y valida **todos** los campos de esta tabla (salvo
  §2.1), para que B y C no toquen `model.rs`.

| Campo | Unidad | Obligatorio / omisión | Regla | Sub |
|---|---|---|---|---|
| `wall.type` | `"anchored_wall"` | obligatorio | | A |
| `wall.construction` | `"secant_pile"｜"diaphragm"｜"sheet_pile"` | obligatorio | | A (C) |
| `wall.height` | m (`H`) | obligatorio | `> 0` | A |
| `wall.profile_spacing` | m (`a`, distancia entre pilotes armados) | obligatorio con `secant_pile`; prohibido con los otros dos | `> 0` | C |
| `wall.embedment` | `{ method: "none" }` | por omisión `{ method: "none" }` | en la 0.3 solo `"none"` (`[condicional]` D: `free_earth`, `rock_socket`) | A |
| `ground.strata` | arreglo de estratos | obligatorio | al menos 1; `top_depth` del primero = 0; estrictamente creciente; el último sigue hasta ∞ | A |
| `strata[].name` | texto | por omisión `"estrato <i+1>"` | no vacío | A |
| `strata[].top_depth` | m | obligatorio | `≥ 0` | A |
| `strata[].unit_weight` | kN/m³ | obligatorio | `> 0` | A |
| `strata[].unit_weight_sat` | kN/m³ | obligatorio si hay napa y el estrato tiene una parte de `[0, H]` bajo `table_depth`; si no, opcional y sin uso | `> γw` | A |
| `strata[].friction_angle` | ° | obligatorio | `0 < φ′ < 50` | A |
| `strata[].cohesion` | kPa | por omisión 0 | `= 0` (D-MB3-8) | A |
| `strata[].bond_ultimate_transfer` | kN/m | opcional | `≥ 0` | B |
| `strata[].bond_allowed` | booleano | por omisión `true` | | B |
| `ground.water` | `"none"` u objeto | obligatorio | | A |
| `water.table_depth` | m (`z_w`) | obligatorio en el objeto | `≥ 0`; con `z_w ≥ H` no hay agua sobre la altura excavada (aviso `water_table_below_subgrade`) | A |
| `water.excavation_depth` | m (`z_e`) | por omisión `H` (excavación agotada) | `z_w ≤ z_e ≤ H` (solo si `z_w < H`) | A |
| `water.unit_weight` | kN/m³ (`γw`) | por omisión 9,81 | `> 0` | A |
| `ground.surcharge` | `{ pressure, coefficient? }` | opcional (sin él, q = 0) | `pressure ≥ 0` (kPa); `coefficient` según D-MB3-1 | A |
| `anchors.rows` | arreglo de filas | obligatorio | al menos 1; `0 < z₁ < … < z_N < H` | A |
| `rows[].depth` | m | obligatorio | | A |
| `rows[].inclination`, `anchors.inclination` | ° (θ) | la de la fila, si no la común; error si faltan las dos | `0 ≤ θ ≤ 45` | B |
| `rows[].spacing`, `anchors.spacing` | m (s) | la de la fila, si no la común; error si faltan las dos | `> 0` | B |
| `rows[].bond`, `rows[].unbonded` | objetos parciales | opcionales; se fusionan campo a campo sobre `anchors.bond` y `anchors.unbonded` | mismas reglas que el común | B |
| `anchors.tendon` | como en la 0.1 | obligatorio | | B |
| `anchors.bond.ultimate_transfer` | como en la 0.1 (número o tabla 6) | obligatorio, salvo con `by_stratum: true` | | B |
| `anchors.bond.by_stratum` | booleano | por omisión `false` | con `true`, se prohíbe `ultimate_transfer` y cada estrato que cruza el bulbo necesita `bond_ultimate_transfer` | B |
| `anchors.bond.factor_of_safety`, `min_length`, `max_length`, `length_step`, `justification` | como en la 0.1 | como en la 0.1 | | B |
| `anchors.bond.start` | `"plane"｜"auto"` | por omisión `"plane"` | `"auto"` alarga el tramo libre hasta el primer estrato con `bond_allowed` | B |
| `anchors.unbonded` | como en la 0.1 | como en la 0.1 | | B |
| `anchors.min_cover` | m | obligatorio | `≥ 0`; solo fila 1, como MB-15 | B |
| `anchors.plane_phi` | `"min"｜"toe"` o ° | por omisión `"min"` (D-MB3-7) | número en `(0, 50)` | B |
| `structure` | objeto | opcional (sin él, no hay sección) | `[condicional]` C | C |
| `structure.steel_yield`, `structure.allowable_ratio` | MPa y — | obligatorios en `structure` | como `pile.*` de la 0.1 | C |
| `structure.catalog` | como `pile.catalog` de la 0.1 | por omisión `"builtin_w_shapes"`; solo con `secant_pile` | | C |

### 2.1 Fuera de la 0.3 de A a C

Estos campos son un error con su ruta, nunca se ignoran:
- `optimization`;
- `wall.embedment.method` distinto de `"none"`;
- `basal`, que entra con D;
- la cohesión distinta de 0;
- un `ground.water` con flujo.

## 3. Informe de `anchored_wall`

- **Campos comunes:** `engine`, `document_version`, `wall_type: "anchored_wall"`, `assumptions` y `warnings`, con los
  mismos tipos de `Assumption` y `Warning` que la 0.1 y la 0.2.
- **Diagramas:** un *diagrama* es un arreglo ordenado de tramos `[z0, p0, z1, p1]`. Se admiten escalones (dos tramos
  contiguos con ordenadas distintas en el mismo `z`) y no hay tramos de largo 0.
- **Bloques por sub-bloque:** cada sub-bloque agrega el suyo y los anteriores no cambian.

**`pressure` (A).** Mismos nombres y misma semántica que `analyze(...)["pressure"]` del prototipo, sin `envelope` ni
`apparent_to_rankine`:
- `k_a_by_stratum`, `k_surcharge_by_stratum`, `rankine_resultant_by_stratum`, `rankine_resultant`,
  `apparent_resultant`, `pe` y `ps` (el máximo de K·q entre los estratos con `top_depth < H`);
- `breaks` (`[z_a, z_b]`);
- `rankine_diagram` (K_A,i·σ′v por tramos, sin el 1,3);
- `components { earth, surcharge, water }` (diagramas; `water: []` con `"none"` o con `z_w ≥ H`; con agua a igual
  nivel es un tramo de ordenadas nulas, MB3-E2) y `total_diagram`;
- `resultants { earth, surcharge, water, total }`;
- `water_below_subgrade` (la ordenada neta bajo el sello: γw·(z_e − z_w), o 0).

**`loads` (A).**
- `supports`: `[z₁, …, z_N, H]`.
- `total_resultant`: ∫ p dz sobre `[0, H]`.
- `tributary { limits, anchors, seal }`: los límites son los puntos medios entre apoyos. Son las **cargas horizontales
  de diseño** (D-MB3-5).
- `hinge { anchors, seal }`: GEC 4 §5.3.3, fig. 34, igual que `hinge()` del prototipo.

**`rows` (B, `[condicional]`).** Uno por fila, con los nombres de `design_rows()` del prototipo:
- `depth`, `inclination`, `spacing`;
- `design_load` (tributaria·s/cos θ), `vertical_load` y `design_load_hinge`;
- `crossing_length`, `unbonded_geometric`, `unbonded_length`, `unbonded_governs` y `margin`;
- `bond_required`, `bond_length`, `anchor_length`, `cover` y `bulb_center_depth`;
- `x_tip` y `strands`;
- `bulb { z_start, z_end, segments [{ stratum, index, z0, z1, length, q_u, bond_allowed }], weak_length, plane_phi }`;
- `feasible` y `reasons`.

**`wall` (C, `[condicional]`).**
- `beam { reactions, uplift, m_max, z_m_max, m_support, sum_reactions }`;
- `moments { m1_cantilever, pl2_10_envelope, m_max_hinge, z_m_max_hinge, m_max_beam }`;
- `m_design`: `m_max` de la viga, por metro;
- `m_design_profile`: `m_design·a`, solo con `secant_pile`;
- `shear_max`;
- `section`: S requerido y el perfil elegido con `structure`, o `null`.

**CSV de `anchored_wall`.**
- En A, una fila por anclaje: `row,depth,tributary_load,hinge_load`, y una última fila `seal`.
- B y C agregan columnas al final, sin reordenar las de A.

## 4. Errores y avisos de A

**Errores** (`InvalidDocument { path, message }`, mismo orden de validación que el §5 del contrato MB). Los mensajes
de cada caso:

| Caso | Mensaje |
|---|---|
| `anchored_wall` con 0.1 o 0.2 | `el tipo "anchored_wall" pide "version": "0.3"` |
| Versión desconocida | `versión no admitida: "<v>"; este motor lee la 0.1, la 0.2 y la 0.3` (reemplaza al texto actual; se actualizan las pruebas que lo citan) |
| `ground.strata` vacío | `debe tener al menos un estrato` |
| El primer `top_depth` no es 0 | `el primer estrato empieza en 0` |
| Estratos fuera de orden | `deben ir en orden creciente`, con la ruta del estrato que rompe el orden |
| `cohesion ≠ 0` | `la 0.3 solo admite cohesion = 0` |
| Falta `unit_weight_sat` | `falta: la napa cruza este estrato dentro de la altura excavada` |
| `unit_weight_sat ≤ γw` | `debe ser mayor que el peso unitario del agua` |
| `water.excavation_depth` fuera de rango | `debe estar entre table_depth y height` |
| Falta `surcharge.coefficient` | `es obligatorio con pressure > 0: "ka", "k0" o un número ≥ 0` |
| `anchors.rows` vacío | `debe tener al menos una fila` |
| `depth ≥ H` | `debe ser menor que wall.height` |
| Filas fuera de orden | `deben ir en orden creciente` |
| Falta `inclination` o `spacing` | `falta: ni la fila ni anchors lo indican` |
| Falta `profile_spacing` con `secant_pile` | `es obligatorio con secant_pile` |
| `profile_spacing` con los otros | `solo se usa con secant_pile` |
| `embedment.method ≠ "none"` | `la 0.3 solo admite "none" (el empotramiento no se verifica)` |
| `optimization` presente | `la 0.3 no tiene barrido` |

**Avisos de A** (códigos estables):

| Código | Cuándo |
|---|---|
| `embedment_not_checked` | siempre |
| `stability_below_subgrade_not_checked` | siempre (GEC 4 p. 60: la envolvente no vale si la superficie crítica pasa bajo el sello; la estabilidad global llega con MB3-D) |
| `water_table_below_subgrade` | si `z_w ≥ H` |
| `structural_checks_not_covered` | siempre, hasta C |

**`assumptions` de A** (textos fijos que escribe el escritor):
1. La regla de la envolvente, con la cita de D-MB3-2.
2. El K usado para la sobrecarga.
3. El agua hidrostática sin flujo como límite superior (D-MB3-9).
4. `c′ = 0`.

## 5. Oráculos y tolerancias de A

- **O-A1 · Neutralidad.**
  - `mb3_frozen_v01_v02.rs` byte a byte (§0.3).
  - Además, FHWA ej. 1 escrito como 0.3 (un estrato con `"ka"`, sin agua) da `apparent_resultant`, `pe`, `ps` y
    `loads.tributary.{anchors, seal}` iguales a `pressure.{apparent_resultant, pe, ps}` y
    `loads.{th[0], th[1], reaction}` del informe 0.1, con una diferencia relativa ≤ 1e-12. Es prueba de Rust.
  - Si la envolvente generalizada con un estrato se reordena para coincidir bit a bit con la 0.1, mejor. No es
    obligatorio: E0-b midió 1,7e-16 a 6,1e-16.
  - El coordinador comprobó que la prueba byte a byte atrapa ese reordenamiento: escribir `apparent_resultant` de la
    0.1 como `1,3·(0,5·K_A·γ·H²)` produce 9 diferencias.
- **O-A2 · Prototipo.**
  - `verification/wall/prototypes/gen_mb3_fixture.py` genera `crates/ogs-wall/tests/data/mb3_proto_fixture.json` con
    semilla 20261208 y al menos 40 documentos:
    - 1 a 4 estratos;
    - agua `"none"`, agotada o parcial, más una con `z_w ≥ H`;
    - 1 a 4 filas;
    - q con `"ka"`, `"k0"` y un número.
  - El fixture guarda las entradas y los bloques `pressure` y `loads` del prototipo.
  - Una prueba de Rust compara cada campo numérico con ≤ 1e-9 respecto de la escala del campo (el máximo |valor| del
    arreglo o diagrama).
  - `test_mb3_fixture.py` regenera el fixture y lo compara byte a byte, como `test_oraculo_mb.py`.
- **O-A3 · Publicados** (cifras y páginas de E0-a, en `cache/evidence/mb3-e0a/casos/`; el escritor transcribe a
  `tests/data/` solo las cifras, con la cita y sin texto ni figuras):
  - Das 7.ª ed., ej. 9.5 (p. 463): las ordenadas de `rankine_diagram` en `L₁` y en el dragado, σ₁ = 16,27 y
    σ₂ = 35,97 kPa, con el agua al mismo nivel a ambos lados (`excavation_depth = table_depth`, `ΔU = 0`).
  - NYSDOT GDP-11, ap. F (pp. F-3 a F-5): las ordenadas activas que el caso de E0-a declara reproducibles.
  - GEC 4 ej. 2 (pp. A-23 a A-25): prueba unitaria de `anchored::loads::tributary` sobre el trapecio dado
    (`pe = 90,7 kPa`, la geometría del caso). Resultado: T₁ = 223, T₂ = 204 y T₃ = 238 kN/m.
  - USS 1984, cofferdam 3 (p. 120): prueba unitaria de `anchored::loads::hinge` sobre el diagrama de Peck del caso.
    Resultado: T = 32,43, 35,39 y 42,86 kip/ft, y 12,67 en el fondo, convertidos a SI como en E0-a.
  - Tolerancias: las de `tolerancia_del_libro` de cada caso. Un valor con errata en E0-a §2 entra con el recalculado y
    la errata anotada.
- **O-A4 · Invariantes**, con 1e-9:
  - `Σ tributary.anchors + tributary.seal = total_resultant = Σ hinge.anchors + hinge.seal`;
  - `resultants.total` igual a la suma de los componentes y a `∫ total_diagram`;
  - `apparent_resultant = 1,3·rankine_resultant` e `∫ earth = apparent_resultant`;
  - con la excavación agotada, bajar `z_w` aumenta `resultants.water` y `total_resultant`;
  - `"k0"` da un `resultants.surcharge` mayor o igual que `"ka"`.

## 6. Paquete de la ola A (un escritor)

**Archivos propios.**
- `crates/ogs-wall/src/anchored/{mod.rs, diagram.rs, pressure.rs, loads.rs}`, nuevos.
- Agregados (sin reescribir lo existente): `model.rs` (tipos 0.3 de §2, compuerta de versión D-MB3-12), `lib.rs`
  (despacho), `report.rs` (variante de `Output`) y `csv.rs` (CSV de A).
- Pruebas `crates/ogs-wall/tests/mb3a_*.rs` y sus datos `tests/data/mb3a_*.ogw.json`.
- `schema/ogw-0.3.schema.json`, escrito **a mano** como la 0.2. Su validación entra en
  `verification/tools/test_schema_wall.py` y en `docs/tools/validar_ejemplos_muro.py`.
- `verification/wall/prototypes/{gen_mb3_fixture.py, test_mb3_fixture.py}` y el fixture.
- Textos de versión:
  - `ogs-cli`: `USAGE` y su prueba de texto;
  - comentarios de `ogs-wall-wasm`;
  - docstring de `wall_design` en `ogs-py`;
  - las pruebas (Rust, Python y web) que citen «lee la 0.1 y la 0.2».
- `CHANGELOG.md`: una línea en `[Unreleased]`.

**No toca:**
- el cuerpo de `pressure.rs`, `anchors.rs`, `pile.rs`, `design.rs`, `sweep.rs`, `part2.rs` ni los módulos de la 0.2;
- el prototipo `mb3_proto.py`: si cree que tiene un error, se detiene e informa;
- `mb3_frozen_v01_v02.*`;
- la web, fuera de las pruebas de texto;
- `docs/muro-anclado.md`, que es de E.

**Puertas.** Las de AG_COMUN aplicadas a `ogs-wall`, con conteos:
- **Rust:**
  - fmt y clippy (`--workspace --exclude ogs-py --all-targets --locked -D warnings`);
  - `cargo test --release -p ogs-wall` completo, incluido `mb3_frozen_v01_v02`;
  - `ogs-cli`;
  - `cargo check` de `ogs-wall-wasm` para wasm32 y el tamaño del `.wasm` de muros antes y después (MB-E12 y MB-E15).
- **Python:**
  - `pytest -q verification/wall`;
  - `pytest verification` en un solo proceso, como la CI;
  - el esquema y los ejemplos de muro;
  - la wheel.
- **Web:** vitest completo con `build-wasm.sh` antes.

**Informe.** En el formato de AG_COMUN, con:
- las tablas O-A1 a O-A4 (campo, motor, referencia y error);
- el tamaño del WASM;
- la lista de pruebas de texto que se actualizaron.

---

## §B · Filas de anclajes y bulbo por estrato `[condicional]`

- **Fuente:** `rows.rs`, con la misma semántica que `design_rows()` del prototipo.
- **Contenido:**
  - tramo libre (plano `45° + φ′/2` con `plane_phi`, χ, mínimo y recubrimiento de la fila 1);
  - bulbo con `ultimate_transfer` o `by_stratum` (punto fijo entre el tramo libre y el bulbo);
  - `start: "auto"`;
  - torones.
- **Avisos:** `bond_in_weak_stratum`.
- **Errores:** `bulb_without_allowed_stratum` y `bond_start_no_allowed_stratum`.
- **Oráculos:**
  - O-A2 extendido al bloque `rows`;
  - neutralidad de los anclajes de FHWA ej. 1 con 0.3 frente a 0.1 (≤ 1e-12, E0-b §4);
  - la comparación con el caso académico es privada y queda fuera del repositorio.
- **Archivos:** B no toca `anchored/pressure.rs` ni `loads.rs`.

## §C · Muro continuo: viga continua y sección `[condicional]`

- **Fuente:** `beam.rs`, con la semántica de `continuous_beam()` y `moment_profile()` del prototipo.
- **Viga:** apoyos rígidos en cada anclaje y en el sello, voladizo sobre el primero, y Hermite con un nodo por apoyo.
- **Sección (`section.rs`):**
  - `secant_pile`: S = M·a/(r·f_y) y perfil W del catálogo, reutilizando `pile::section_modulus_required` y
    `select_profile`;
  - `sheet_pile`: S por metro, sin catálogo en la 0.3;
  - `diaphragm`: solo M y V por metro, con el aviso `structural_design_not_covered`.
- **Sin Broms** en los muros continuos.
- **Avisos:** `continuous_beam_uplift`.
- **Oráculos:**
  - equilibrio ΣR = ∫p y ΣM = 0 (1e-9);
  - la doble integración de `test_mb3_proto.py`;
  - O-A2 extendido;
  - GEC 4 ap. C (M_A = 721 kN·m/m con presión neta, si el caso se puede expresar; si no, queda en la prueba unitaria
    del módulo).

## §D · Fondo y puente global `[condicional]`

- **Formato:** `basal` con `{ method: "das_chang", width, length, nc?, firm_depth?, condition: "permanent"｜"temporary" }`
  y `strata[].undrained_strength`.
- **Aviso:** Ns > 4.
- **Oráculos:** Das ej. 10.3, USS p. 116, Caltrans ej. 10-2 y Das tabla 10.4 (5 de 7 casos).
- **Puente** (`apps/web/src/bridge/wallToSlope.ts`): la 0.10 con estratos a cada lado, `water.piezometrics[]` con
  `material.piezometric` (napa atrás y nivel del lado excavado), los anclajes con su carga y su bulbo, el muro como
  `sheet_pile`, y el cortante requerido por bisección.
- **Embebido:** `free_earth` (Das 9.5, USS p1 y NYSDOT) solo si el contrato lo cierra con esos oráculos.

## §E · Clientes y documentación `[condicional]`

- **Web:**
  - editor con estratos, napa, filas y construcción;
  - diagrama apilado;
  - perfil con los bulbos por estrato;
  - CSV y textos de avisos y errores;
  - recorrido en Chrome con URL de vista previa.
- **Documentación:** `docs/muro-anclado.md` (secciones 0.3), `docs/limitaciones.md` y la wheel.
- **Casos publicados:** se agregan a «Casos de verificación» (filtro Muros).

## Herramientas

- **Binario de la base:** `~/archivos/opengeoslide-wt/_coord-bin/ag-int-be9d5be3/ogs`.
- **Evidencia de E0:** `~/.hermes/profiles/open-geoslide/cache/evidence/mb3-e0a/` (casos, `recalculo.py` y `out.md`) y
  `.../mb3-e0b/`.
- **Congelar la 0.1 y la 0.2:** `python3 verification/wall/freeze_v01_v02.py --ogs <binario>`.

## Enmiendas

### MB3-E1 · Tamaño del WASM de muros tras A (excepción medida)

- **Medición** (puerta del coordinador, `build-wasm.sh` y `wasm-bindgen`): `ogs_wall_wasm_bg.wasm` pasa de 552 595 a
  **706 720 bytes** (+27,9 %). Con gzip -9, de 186 931 a 226 486 (+21,2 %).
- **Origen:** +75 KB en los tipos serde de la 0.3 (`model.rs`, paso 1) y +78 KB en el despacho, el informe y el CSV
  (paso 5).
- **Decisión:** se acepta como excepción medida, con el mismo criterio de MB-E15, que aceptó +39 % con la Parte 2.
  - El módulo solo se descarga en la ruta de muros (MB-E12), así que el editor de taludes no cambia.
  - La base pasa a 706 720 bytes.
  - B y C miden por separado contra esa base, con una puerta del **10 %** cada uno, y la suma al integrar se informa.
  - Si alguno la supera, se detiene y se informa antes de aceptar.

### MB3-E2 · Arbitraje de la lente R sobre A (`0893e414`, GLM-5.4, APTO)

La lente R (`$TMPDIR/mb3a-review-R/out.md`) ejecutó:
- 594 documentos propios contra el prototipo: 55 056 números, con el peor en 3,3e-14;
- neutralidad 38/38 byte a byte, el superconjunto 38/38 y FHWA/S1 a ≤ 3,4e-16;
- §4: 71/71;
- 12/12 mutaciones atrapadas;
- paridad entre el CLI, la wheel y el WASM en 31 documentos.

Hubo 9 hallazgos bajos. Se integró A por `--ff-only` y el coordinador resolvió los hallazgos así:

| Hallazgo | Resolución |
|---|---|
| H-R-01 | La prueba del fixture exige ahora que **todos** los documentos se comparen y que sean ≥ 40, además del mínimo de números. |
| H-R-02 | El prototipo tolera `z_e ≤ H + 1e-12` y el motor es estricto. §0.2 ya dice que el prototipo no valida igual; no se cambia nada. |
| H-R-03 | `null` en un campo opcional: el motor lo lee como ausente, igual que en la 0.1 y la 0.2 (serde), y el esquema lo rechaza. La descripción del esquema 0.3 lo dice ahora. |
| H-R-04 | La descripción de `spt_n` en el esquema 0.3 se corrige: 8.0 se acepta. En los esquemas 0.1 y 0.2 queda el texto heredado (pendiente de E). |
| H-R-05 | El motor valida ahora `excavation_depth ≥ 0` siempre, también con `z_w ≥ H`, con el mensaje `debe ser mayor o igual que 0`. Tiene prueba propia. |
| H-R-06 | §3 se corrige: `components.water` es `[]` solo con `"none"` o con `z_w ≥ H`. Con agua a igual nivel (`z_w = z_e < H`) es un tramo de ordenadas nulas, como en el prototipo. |
| H-R-07 | La tabla de §4 no fija el orden. El orden real se mantiene: `water.table_depth` y `unit_weight`, luego los estratos uno por uno, luego `excavation_depth`, sobrecarga y filas. |
| H-R-08 | Hay una prueba unitaria de `ps` con un estrato bajo el sello de K·q mayor. |
| H-R-09 | `wall` como arreglo da un mensaje del berlinés. El mecanismo es heredado de la 0.2; queda para E (mensajes). |

También quedan para E los textos web «0.1 y 0.2» de `apps/web/src/wall/form.ts:313`, `form02.ts:194` y
`form.test.ts:224`.

### MB3-E3 · Cierra §B y §C para la ola B ∥ C

El prototipo queda ajustado por el coordinador:
- `moment_profile` y `loads.beam` traen `shear_max`: con p ≥ 0, es el máximo de |V(z_k⁻)| y |V(z_k⁺)| en cada apoyo.
  Se comprobó con una grilla de 20 000 puntos en 60 documentos.
- `pl2_10_envelope` usa el mayor K·q de los estratos sobre el sello, como `ps`.

**§B (cerrado).**
- `anchored/rows.rs` implementa `design_rows()` del prototipo, con el bloque `rows` de §3.
- Las funciones escalares de la 0.1 en `anchors.rs` (`critical_angle`, `margin_auto`, `crossing_length`, `unbonded`,
  `bond`, `cover_fix`, `strands`) se reutilizan con `pub(crate)` si dan lo mismo que el prototipo; si no, se escriben
  en `rows.rs`. Sus cuerpos no cambian.
- `ultimate_transfer` con tabla 6 reutiliza la lectura de la 0.1. Con `tendon.type: "bar"`, `strands` es `null`.
- **Inviabilidad:** no es un error del documento. La fila sale con `feasible: false` y un código en `reasons`:
  - `bond_exceeds_max`;
  - `cover_below_min`;
  - `bulb_without_allowed_stratum`;
  - `bond_start_no_allowed_stratum`;
  - `bond_capacity_insufficient`: con `by_stratum`, el último estrato no alcanza la carga, por ejemplo con adherencia 0.
- **Aviso** `row_not_feasible`, uno por fila inviable, con la ruta `anchors.rows[i]`.
- **Error del documento:** con `by_stratum`, un estrato que el bulbo cruza sin `bond_ultimate_transfer` da
  `ground.strata[j].bond_ultimate_transfer: falta: la fila <i+1> usa by_stratum`.
- **Aviso** `bond_in_weak_stratum`, con el texto del prototipo.
- **Oráculos:**
  - fixture propio `crates/ogs-wall/tests/data/mb3_proto_fixture_rows.json`, generado por `gen_mb3_fixture_rows.py`.
    Importa los documentos de `gen_mb3_fixture.py` **sin modificarlo** y agrega al menos 20 documentos con
    `by_stratum`, `start: "auto"`, `bond_allowed: false`, θ = 0 y tabla 6;
  - comparación con ≤ 1e-9 en la escala del campo, y prueba Python que regenera el fixture byte a byte;
  - neutralidad de FHWA ej. 1 y S1 como 0.3 contra el diseño 0.1 con el mismo θ y s (`unbonded_length`,
    `bond_required`, `bond_length`, `cover`, `strands`, `design_load`) a ≤ 1e-12;
  - mutaciones (por lo menos 6, informadas).
- **CSV:** B agrega al final las columnas
  `inclination,spacing,design_load,unbonded_length,bond_length,anchor_length,strands,feasible`. La fila `seal` las deja
  vacías.
- **Archivos de B:**
  - nuevos: `anchored/rows.rs`, `tests/mb3b_*.rs`, el fixture de filas y su generador y prueba;
  - con agregados: `anchored/mod.rs` (llamada y avisos), `report.rs` (campo `rows` y su tipo) y `csv.rs`;
  - `anchors.rs`, solo visibilidad.

**§C (cerrado).**
- `anchored/beam.rs` implementa `continuous_beam()` y `moment_profile()` del prototipo, con el mismo sistema lineal y
  la carga consistente con Gauss de 3 puntos. Se admite cualquier solucionador denso equivalente si el fixture da
  ≤ 1e-9.
- **Bloque `wall` de §3:**
  - `beam { reactions, uplift, m_max, z_m_max, m_support, sum_reactions, shear_max }`;
  - `moments { m1_cantilever, pl2_10_envelope, m_max_hinge, z_m_max_hinge, m_max_beam }`;
  - `m_design`: `beam.m_max`;
  - `m_design_profile`: `m_design·a` con `secant_pile`, `null` en los demás;
  - `shear_max`: el de la viga;
  - `section`.
- **`anchored/section.rs`**, solo con `structure`:
  - **`secant_pile`:** S requerido = `m_design_profile/(r·f_y)` y el perfil más liviano del catálogo con S ≥ S
    requerido, con `pile::section_modulus_required` y `select_profile` de la 0.1 en el criterio de S. La 0.3 no conoce
    el diámetro del pilote, así que no se comprueba que el perfil quepa: aviso `profile_fit_not_checked`. Sin perfil
    suficiente, `section.profile = null` y el aviso `no_profile`.
  - **`sheet_pile`:** S requerido por metro (cm³/m), sin catálogo.
  - **`diaphragm`:** `section = { m_design, shear_max }`, sin diseño, con el aviso `structural_design_not_covered`.
  - **Sin `structure`:** `section = null`.
- **Avisos:**
  - `continuous_beam_uplift`, con el texto del prototipo;
  - `structural_checks_not_covered` deja de salir cuando hay `structure` con `secant_pile` o `sheet_pile`.
- **Oráculos:**
  - fixture propio `mb3_proto_fixture_wall.json` (generador `gen_mb3_fixture_wall.py`, con el mismo patrón que B) a
    ≤ 1e-9;
  - equilibrio ΣR = ∫p y M(H) = 0 con 1e-9;
  - **publicados (prueba unitaria de `beam.rs` y de los momentos sobre el diagrama dado):**
    - GEC 4 ej. 2, momentos `pl²/10` y voladizo (`M₄ = 102` corregido, E0-a errata 10; M·s = 256 kN·m);
    - GEC 4 ap. C, `M_A = 721 kN·m/m`, con el voladizo bajo el último anclaje sobre la presión neta del caso;
  - mutaciones (por lo menos 6).
- **CSV:** C **no** lo toca; E agrega sus columnas.
- **Archivos de C:**
  - nuevos: `anchored/beam.rs`, `anchored/section.rs`, `tests/mb3c_*.rs`, el fixture de `wall` y su generador y prueba;
  - con agregados: `anchored/mod.rs` y `report.rs` (campo `wall` y su tipo);
  - `pile.rs`, solo visibilidad.

**Conflictos esperados entre B y C:** una o dos líneas en `anchored/mod.rs` (la llamada y los avisos) y en
`report.rs` (el campo del struct). El coordinador los resuelve al armar el candidato (`merge --no-ff` de B y después
de C). Ninguno de los dos toca `model.rs`, `pressure.rs`, `loads.rs`, `diagram.rs`, el prototipo ni las guardias.

### MB3-E4 · Arbitraje de la lente C sobre B+C (`349917d0`, MiniMax-M4 y relevo GLM-5.4, APTO)

La lente C (`$TMPDIR/mb3bc-review-C/out.md`) ejecutó:
- dos solucionadores propios de la viga, sin Hermite (integración directa y tres momentos), sobre 300 documentos,
  con el peor en 6,8e-12; frente al prototipo, 2,7e-12;
- sección con las unidades a mano, el catálogo en sus 6 intervalos y el borde `>=`;
- publicados: 14 `assert`, ninguno débil;
- 20 mutaciones: 18 atrapadas, 1 equivalente y 1 sin atrapar;
- paridad CLI = wheel = WASM en 12 documentos.

**Levantamiento:** es física del modelo de apoyos rígidos. Aparece en 36/80 documentos del fixture, en 220/300 de la
lente y en 0/5 de los ejemplos realistas. Viene del último tramo corto contra el sello o de un tramo corto junto a uno
largo. |R_mín|/Σp llega a 26, y `m_design` no supera nunca el mayor de los contrastes.

El coordinador resolvió los hallazgos así (`78c38ec8`):

| Hallazgo | Resolución |
|---|---|
| H-C-01 | `continuous_beam_uplift` informa la reacción más negativa, su % de Σp y Σp. Si \|R_mín\| > Σp, agrega «la reacción negativa supera la resultante, así que los apoyos rígidos no representan el muro; revise la separación entre las filas y el último tramo contra el sello». El prototipo da el mismo texto, con coma decimal y una cifra. |
| H-C-06 | Con un catálogo del documento, «el más liviano» es el de menor `S_x` que alcanza; el primero del documento si hay empate. |
| H-C-07 | Prueba del desempate de `z_m_max` por el más somero. |
| H-C-02, H-C-03 y H-C-08 | Informativos, sin cambio. |

### MB3-E5 · Arbitraje de la lente B sobre B+C (`349917d0`, GLM-5.4, NO APTO por un hallazgo medio)

La lente B (`$TMPDIR/mb3bc-review-B/out.md`) ejecutó:
- 320 documentos propios frente a `design_rows`, con el peor en 2,2e-14;
- el bulbo por bisección en 781 filas;
- neutralidad con 12 documentos 0.1, a ≤ 6,1e-16;
- los 5 `reason` y el error de `by_stratum`;
- el CSV en 494 documentos y la guardia 38/38;
- 14 mutaciones, 13 atrapadas;
- paridad CLI = wheel = WASM.

**H-B-01 (medio): el menor tramo libre que cumple el recubrimiento.**
- **Problema:** el bucle «Lf solo crece» de §B se quedaba arriba cuando, al bajar el bulbo de la fila 1 por el
  recubrimiento, este entraba en un estrato de menor adherencia. Lb crecía, el centro ya pasaba `min_cover`, y el
  tramo libre quedaba sobre el mínimo. En `bs-140` sobraban 6,25 m (cover 8,54 en vez de 8,00); en el barrido de
  la lente, 54 de 240 casos realistas tenían más de 0,25 m de sobra, con el peor en 8,56 m.
- **Regla nueva** (prototipo, función `cover_min` dentro de `design_rows`):
  - el tramo libre de la fila 1 con θ > 0 es el **menor** `Lf ≥ a` con `g(Lf) = Lf + Lb(Lf)/2 ≥ C`, donde
    `C = (min_cover − z)/sin θ` y `a` es el Lf que ya fijaron la geometría, el mínimo o el arranque `auto`;
  - g crece con Lf: bajar el bulbo δ no acorta Lb en más de δ. La única excepción son los saltos del redondeo de Lb,
    de a lo más un paso;
  - **candidato exacto:** si Lb no cambia entre `a` y `x = C − Lb(a)/2`, el resultado es `x`. Es siempre el caso con
    adherencia uniforme, y da el mismo número que la 0.1;
  - **si Lb cambia:** se acota el resultado entre un Lf que no cumple y uno que cumple. Si Lb bajó, la cota de arriba
    sale del bucle creciente anterior. Después se biseca hasta que el punto medio es igual a uno de los extremos, y
    el resultado es el extremo que cumple;
  - el arranque `auto` y el recubrimiento se repiten hasta que ninguno de los dos mueve Lf.
- **Verificación del coordinador** sobre los 329 documentos de la lente (`work/bulb/`), con un barrido de 1 mm desde
  `a`:
  - con la regla nueva, 57 filas en las que gobierna el cover dan **0 casos** con más de 2 mm sobre el mínimo, y
    `bs-140` queda en 57,3476 m con cover 8,000;
  - con el bucle anterior, 11 casos sobre el mínimo, con el peor en 8,75 m.
- **Fixtures:** los de A, filas y `wall` no cambian; sus pruebas de regeneración pasan. El de filas debe sumar casos
  `by_stratum` en los que gobierne el cover. La lente vio que tenía 0 de 33.
- Aceptado: un estrato sin `bond_ultimate_transfer` que solo cruza un bulbo de prueba de la bisección da el error de
  `by_stratum`, porque es un bulbo candidato.

Los hallazgos bajos se resuelven así:

| Hallazgo | Resolución |
|---|---|
| H-B-02 | `weak_length` es `0.0` y no `-0.0` (suma vacía de `f64` en Rust). |
| H-B-03 | **Cambia E3:** `structural_checks_not_covered` sale **siempre**, porque es la única mención de las etapas, el pandeo, las deformaciones y el sismo. Con sección (`structure` en `secant_pile` o `sheet_pile`) el texto es «se diseñan los anclajes, la viga continua y la sección por flexión, pero no se revisan el corte de la sección, las etapas constructivas, el pandeo, las deformaciones ni el sismo». Sin sección o en una pantalla, se mantiene el texto actual. En una pantalla con `structure` sigue también `structural_design_not_covered`. |
| H-B-04 | Una prueba unitaria distingue 0,6 de 0,8·SMTS en los torones. La tolerancia de corte 1e-15 (M12) queda como residuo de redondeo. |

El prototipo ya trae H-B-01; el motor lo lleva la pista de arreglo MB3-BF.

### MB3-E6 · Cierre de §D: estabilidad de fondo y puente al talud 0.10

Insumos: los prototipos de D0a (`mb3_basal_proto.py`, 65 pruebas) y D0b (`mb3_bridge_proto.py`, 54 pruebas), con sus
informes. Los dos prototipos pasan a ser la especificación ejecutable de §D. Esta enmienda reemplaza el texto de §D donde
lo contradiga.

#### D-1 · Formato 0.3: campos nuevos (todos opcionales)

| Campo | Unidad | Regla |
|---|---|---|
| `basal` | objeto | `{ method, width, length?, nc?, firm_depth?, condition }`; rechaza campos desconocidos |
| `basal.method` | — | `"das_chang"` (Das 7.ª ed., ec. 10.16, con q), `"terzaghi"` (bloque de 0,7·B o D, Nc de dato; Caltrans 10-3) o `"bjerrum_eide"` (`FS = c·Nc/(σv + q)`, GEC 4 ec. 37 con q; USS p. 116) |
| `basal.width` | m | B > 0 |
| `basal.length` | m | L ≥ B; solo con `das_chang`; ausente = franja infinita |
| `basal.nc` | — | 0 < Nc ≤ 12; obligatorio con `terzaghi` y `bjerrum_eide`, prohibido con `das_chang` |
| `basal.firm_depth` | m | **profundidad z** del techo del estrato firme, > `wall.height`; T = firm_depth − H |
| `basal.condition` | — | `"permanent"` (FS mínimo 2,5) o `"temporary"` (1,5), GEC 4 p. 107 |
| `ground.strata[].undrained_strength` | kPa | c_u > 0; obligatorio en los estratos que cruza el mecanismo de fondo cuando hay `basal` |
| `wall.embedment` | m | ≥ 0; largo del muro bajo el sello. Solo lo usa el puente; ausente = 0 |
| `wall.shear_capacity` | kN por metro de muro | > 0; capacidad de corte del muro en el talud global. Solo la usa el puente |

- `cohesion` sigue en 0 (D-MB3-8): las presiones de A usan φ′ y c′ = 0; `undrained_strength` solo entra en el fondo y,
  si se pide, en el puente no drenado.
- Los mensajes son los de §4 (`ruta: mensaje`), en el orden de la tabla del prototipo.

#### D-2 · Estabilidad de fondo (`basal`)

- **Agua: tensiones totales (decisión del coordinador).** σv en el sello es el peso total de la columna retenida (γ sobre
  la napa, γsat bajo ella) menos el contrapeso del agua del lado excavado, γw·máx(0, H − z_e). Con la excavación agotada
  (z_e = H, el valor por omisión) no hay contrapeso.
  - Es el análisis no drenado coherente con el agua de A. Con agua al mismo nivel a ambos lados (z_e = z_w), coincide
    con la convención de USS p. 116 (γ′ bajo la napa).
  - USS p. 116 (2,05) aplica γ′ con el cofferdam agotado: es el lado no conservador. El oráculo se codifica con
    `excavation_depth = table_depth` (reproduce 2,045). Con la excavación agotada, el mismo caso da **1,28**, y una prueba
    lo fija.
  - No hay `fs_total_stress` ni aviso `basal_water_convention_governs`: hay un solo FS.
- **c_u:** el del término de apoyo es el promedio ponderado por espesor en la profundidad del mecanismo (B′ = mín(T,
  B/√2), o el bloque b = mín(0,7·B, D) en `terzaghi`). La cohesión de la columna retenida es S = ∫ c_u dz en [0, H], con
  0 en los estratos sin c_u (extensión conservadora: los libros no tratan estratos sobre el sello).
- **Ns** = σv/c_u con el mismo σv neto, y `ns_with_surcharge` = (σv + q)/c_u (N₀ de USS p. 114).
- **Comparaciones** con `TOL` = 1e-9.
- **Avisos:** `basal_ns_above_4`, `basal_fs_below_minimum`, `basal_nc_outside_chart` (Nc fuera de [5,14; 9,0]) y
  `basal_no_uplift_load` (`terzaghi` sin empuje neto: `fs = null`). Un FS bajo el mínimo es aviso y `ok: false`, no
  error.
- **`stability_below_subgrade_not_checked` sigue siempre:** `basal` cubre el levantamiento del fondo, no las
  superficies profundas.
- **Bloque del informe:** `basal: { method, condition, fs, fs_min, ok, ns, ns_with_surcharge, sigma_v, surcharge,
  c_base, shear_resultant, mechanism_depth, firm: { t, governs }, terms }`, con `terms` según el método (ver el
  prototipo). Las `assumptions` de `basal` se **agregan** a las de A. Sin cambios en el CSV.
- **Orden de los avisos:** A, filas, cierre, levantamiento, sección y `basal`.
- **Oráculos:**
  - Das ej. 10.3: 2,86 (2,8607);
  - USS p. 116, con el agua del lado excavado al nivel de la napa: 2,05 (2,045); agotada: 1,28;
  - Caltrans ej. 10-2: 1,54 (1,5376);
  - Das tabla 10.4: 5 de 7 casos a ≤ 0,8 %; Fornebu y Drammen almacén quedan fuera por la errata 9 de E0-a;
  - GEC 4 ap. C: Ns 5,88; USS p. 114: N₀ 4,67 y 2,93;
  - O-A2 del bloque `basal`: ≥ 60 documentos generados con el prototipo, a ≤ 1e-9.

#### D-3 · Puente muro 0.3 → talud 0.10

- **Ejes y geometría:** los del puente 0.9. La cara del muro está en x = 0, el terreno retenido a la izquierda, el sello
  en y = 0 y la superficie en y = H.
  - Detrás, el modelo llega al mayor de 3(H+D), el alcance de los anclajes + 5 m y 10 m. Delante, al mayor de 2(H+D) y
    10 m. Hacia abajo, a D + máx(H, 5 m). `extent` lo cambia.
  - Una región por estrato a cada lado (delante, solo bajo el sello).
- **Agua:**
  - el nivel del lado excavado (z_e, o el sello si la excavación está agotada) es la **línea por defecto**
    (`water.piezometric_line`), así que el agua embalsada sobre el sello cuenta (A3), como en el agua neta de A;
  - si la napa de atrás está a otro nivel, va en `water.piezometrics[]` como `napa-detras` y la usan los materiales de
    atrás (`material.piezometric`);
  - con z_w ≥ H, una sola línea bajo el sello.
- **Anclajes:** activos, con la carga de diseño, el tramo libre y el bulbo de `rows`. El bulbo es `bond` con la
  transferencia **admisible** (`design_load / bond_required`, precedente 0.9; con `by_stratum` es la media que exige la
  carga). Una fila no factible bloquea el puente (MB-E31.8). Un bulbo con tramo débil queda anotado.
- **Muro:** `sheet_pile` pasiva y vertical, de la coronación a −D, con `force` = `wall.shear_capacity`.
  - **Sin capacidad dada, el puente no inventa una:** el cortante de la viga es una demanda, no una capacidad. La
    respuesta es el cortante requerido (D-4), y el talud que se abre en el editor lleva ese valor, rotulado como
    requerido.
  - El muro sin espesor da −1,4 % de FS frente a la franja rígida de 0,6 m del 0.9 (FHWA ej. 1): queda del lado seguro y
    se acepta.
- **Resistencia:** drenada por omisión (φ′, c′ = 0, como A). La opción `strength: "undrained"` pasa los estratos con
  `undrained_strength` al modelo `undrained` del 0.10, a ambos lados; los demás siguen con φ′. c′ ≠ 0, SHANSEP u otros
  ajustes los hace el usuario en el editor, sobre el talud generado.
- **Búsqueda y métodos:** `circular_entry_exit`, con la entrada detrás del muro ([−back, −0,5]) y la salida delante
  ([0,1, front]). Malla 30³ con `refine`, 50 dovelas, y Bishop, Spencer y Morgenstern-Price. El FS global es el **menor**
  de los métodos que convergen. Un método que no converge se informa siempre; nunca se descarta en silencio. No se
  muestra el FS con F = 0, que no tiene sentido con el corte vertical.

#### D-4 · Cortante requerido

- FS(F) no decrece con F. Objetivo `fs_target`, editable, 1,3 por omisión.
- **Algoritmo:**
  - F = 0: si ya cumple, el resultado es 0 (`already_met`);
  - **fase 1:** cota de arriba por duplicación desde 100 kN/m hasta `f_max` = 1e5, y bisección a 1 kN/m **solo con
    Bishop**;
  - **fase 2:** en ese F se corren los tres métodos. Si el menor de los que convergen no llega al objetivo, la bisección
    sigue con el menor de los tres desde ese F hasta la cota;
  - el resultado es el extremo que cumple, de forma determinista;
  - sin cota (el FS se estanca bajo el objetivo, por ejemplo con D = 0), el estado es `unreachable`, con el FS máximo
    alcanzado y la traza.
- En la web corre bajo demanda, en un worker y con progreso. No es automático.

#### D-5 · Reparto

- **D1 (motor, `ogs-wall`):** los campos de D-1 en `model.rs` y en el esquema `ogw-0.3`; `anchored/basal.rs`; el bloque,
  los avisos y las `assumptions`; el fixture O-A2 de `basal` (generador `gen_mb3_fixture_basal.py`); los oráculos
  publicados en `mb3d_basal_published.rs`. La puerta del WASM de muros es de +3 % sobre 769 687.
- **D2 (web, `apps/web/src/bridge/`):** port de `mb3_bridge_proto` a TypeScript para la 0.3, con el talud 0.10 y el
  cortante requerido en un worker. Lleva las pruebas de paridad contra el prototipo (fixture generado) y el diálogo
  del puente. La 0.1 y la 0.2 siguen con el puente 0.9, sin cambios.

### MB3-E7 · Ajustes de E6 tras D0a2 y D0b2

- **`wall.embedment` ya existe en la 0.3** como el objeto `{ "method": "none" }` (§2, A). E6 D-1 lo había definido como
  un número, lo que choca con ese objeto. Se reemplaza por un método nuevo del mismo objeto:
  - `wall.embedment = { "method": "given", "depth": D }`, con D en m y ≥ 0: el largo del muro bajo el sello, dado por
    el usuario y **no verificado**. `embedment_not_checked` sigue saliendo;
  - `{ "method": "none" }` (el valor por omisión) vale D = 0 en el puente;
  - el número suelto en `wall.embedment` es un error: «debe ser un objeto».
  - El mensaje de A para `method ≠ "none"` pasa a «la 0.3 admite "none" y "given" (el empotramiento no se verifica)».
    `free_earth` y `rock_socket` siguen fuera.
- **Puente** (decisiones de D0b2 que se aceptan):
  - `strength: "undrained"` sin ningún estrato con `undrained_strength` es `BridgeError`. Si no, saldría drenado sin
    aviso;
  - `required_shear` siempre devuelve un resultado con `status` (`ok`, `already_met` o `unreachable`), con
    `not_converged`, `evaluations_by_phase` y `seconds_by_phase`. Solo los datos inválidos o un fallo del motor son
    error.
  - Costo medido de las dos fases, con búsqueda 30³: en FHWA ej. 1, donde gobierna Bishop, 9,7 s (antes 45,1). En un
    caso donde gobierna Spencer, 74,4 s (antes 78,2).
- **Fixture de paridad del puente** (`data/mb3_bridge_fixture.json`, 41 documentos más 12 errores y 9 casos de
  `required_shear` con curvas sintéticas):
  - guarda el informe de `ogs wall` como **entrada**. La prueba de regeneración no debe depender de la versión del motor:
    los taludes se regeneran desde el documento y el informe guardados, y aparte se comprueba que las `rows` guardadas
    sigan iguales a las del motor actual a 1e-9 (con el CLI);
  - cuando cambie el informe del motor, el fixture se regenera con el generador.
- **Fondo** (D0a2): tensiones totales aplicadas. USS p. 116 da 2,045 con agua a igual nivel y 1,281 con la excavación
  agotada (`basal_fs_below_minimum`); N₀ = 4,684 agotada. Las `assumptions` de `basal` se agregan a las de A.

### MB3-E8 · Arbitraje de las lentes F y P sobre D (`2c4149a1`, GLM-5.4 ×2, APTO) y ronda corta MB3-DF

Las dos lentes dieron **APTO**, sin hallazgos de severidad media o mayor:

- **F (fondo):**
  - oráculo propio en 432 documentos, con peor diferencia de 2,6e-15;
  - publicados verificados contra los PDF;
  - 96 comprobaciones de física;
  - 581 mutantes de esquema;
  - neutralidad en 88 informes, con JSON y CSV byte a byte;
  - 10 mutaciones, todas muertas;
  - el CLI, la wheel y el WASM dan lo mismo en 12 documentos.
- **P (puente):**
  - 220 documentos dan lo mismo en Python y TS (19 497 números, diferencia 0);
  - 5 taludes armados a mano;
  - el cortante requerido coincide con la fuerza bruta en 6 casos reales;
  - 190 salidas del puente 0.9 son idénticas;
  - el JS inicial no cambia;
  - 14 de 14 mutaciones atrapadas.

Se aceptan y se corrigen en **MB3-DF**:

- **D-1, textos de dos avisos de A que E6 y E7 dejaron desactualizados.** El primero lo señaló la lente P (H-P5); el
  segundo, el coordinador. Los códigos y el orden no cambian.
  - `embedment_not_checked`. El texto actual dice «la 0.3 solo admite … "none"», y la 0.3 admite `given` desde E7.
    - Con `none` (o ausente):
      `el empotramiento del muro bajo el sello no se verifica (wall.embedment.method "none")`.
    - Con `given`:
      `el empotramiento dado (wall.embedment.depth = {dec(D, 2)} m) no se verifica; el puente al talud lo usa tal cual`.
  - `stability_below_subgrade_not_checked`. El texto actual dice «la del fondo no se verifica», lo que es falso con
    `basal`.
    - Sin `basal`, el texto no cambia.
    - Con `basal`: `la envolvente aparente no vale si la superficie crítica de falla pasa bajo el sello de la
      excavación (GEC 4, p. 60); la estabilidad global no se verifica y el bloque basal cubre solo el levantamiento del
      fondo`.
  - Base de neutralidad (`mb3d_neutrality_base.json`) y fixture del puente:
    - la base cambia **solo** en esos mensajes, y una prueba lo comprueba;
    - el fixture se regenera con `--ogs` (E7).
- **D-2, el FS en el aviso `basal_fs_below_minimum` (H-F-04).** Hoy puede decir «1,50 es menor que el mínimo 1,5».
  - Va con `dec(fs, 2)`.
  - Si ese valor redondeado es ≥ `fs_min`, va `dec(⌊100·fs⌋/100, 2)`.
  - El prototipo y el motor deben coincidir.
  - El fixture de `basal` solo puede cambiar en los casos del borde; si cambia otra cosa, se informa.
- **D-3, fallback de la fase 1 de `required_shear` (H-P3).** Hoy un Bishop que no converge aborta todo, aunque Spencer y
  M-P converjan, lo que contradice E7: error solo por datos inválidos o por un fallo del motor.
  - Si la corrida de la fase 1 (`fast`) no tiene ningún método convergido en un F, ese F se repite con todos los
    `methods`, y ese FS rige la fase 1.
  - Esa corrida se cuenta y se traza en la fase 1, y la caché se comparte con la fase 2.
  - Si en ese F no converge ningún método de `methods`, sigue siendo `BridgeError`, como hoy.
  - Si `methods` es solo Bishop, nada cambia.
  - Se agrega al fixture un caso sintético `bishop_no_converge_en_la_fase_1`. Los 9 casos anteriores quedan idénticos.
- **D-4, higiene de pruebas.**
  - **H-F-05:** Caltrans Q = 26,0 se compara con ±0,06 (media cifra más margen) en vez de ±0,05, que cae justo en el
    borde.
  - **H-F-01:** los 2 casos excluidos de la tabla 10.4 de Das se rotulan «no reproducibles sin T (la tabla no lo
    da)», en vez de «errata 9».
    - Fornebu reproduce 1,05 con T = 1,77 m.
    - Drammen no lo reproduce con ningún T.
    - La exclusión se mantiene.

Se aceptan sin cambio o quedan pendientes:

- **H-F-02:** un tipo equivocado en `undrained_strength`, `shear_capacity` o `embedment.depth` da la ruta de la sección
  y el texto de serde. Es la convención de la 0.1 a la 0.3, así que se deja para una pasada general de «rutas exactas en
  errores de tipo». La web valida antes con el esquema.
- **H-F-03:** con magnitudes absurdas (B′ < ULP(H)), el error es «resultado no finito». Es informativo.
- **H-P7:** en TS, las reglas del agua y de `bond_basis` solo las atrapa la paridad, que es la guarda por diseño. Es
  informativo.
- **O-P1** (de la lente B): con θ ≈ 0,14°, la regla `cover` da anclajes de 1215 m marcados como factibles.
  - El contrato admite `0 ≤ θ ≤ 45`.
  - Se propone un aviso por una inclinación fuera de la práctica (GEC 4), que toca B y el fixture de filas.
  - **Queda pendiente**, para decidir con el usuario.
- **WASM:** en 3 de 12 documentos, los bloques de A a C difieren en 1 ULP del CLI (libm de wasm32). Está fuera de D.

### MB3-E9 · Cierre de §E: clientes, casos y documentación (sobre el mapa E0-E)

La exploración E0-E (solo lectura, sobre `54c7d07b`) encontró lo siguiente:

- hoy la web abre una 0.3 como «Tipo no admitido»;
- la ruta de muros pesa 500 793 B de JS inicial, con 17 844 B de holgura bajo la puerta de la fase 1;
- una UI 0.3 completa son unas 5 000 líneas (55 a 70 KB);
- la wheel ya admite la 0.3 con `basal`, pero no tiene pruebas;
- `docs/muro-anclado.md` y `docs/limitaciones.md` no cubren la 0.3.

Se decide:

- **E-1, tamaño: chunk diferido (opción B).**
  - Todo lo de la 0.3 en la web vive en `apps/web/src/wall/anchored/` y se pide solo cuando
    `wall.type === "anchored_wall"`. Eso incluye editor, validación local, pasos, resultados, figuras y CSV.
  - Topes:

    | Qué | Tope |
    |---|---|
    | Núcleo en el chunk principal de la ruta de muros | ≤ 500 793 + 2 048 B |
    | Chunk 0.3, todo lo de `wall/anchored/` | ≤ 110 KB crudos y ≤ 35 KB gzip |
    | Diálogo del puente 0.3 | ≤ 32 KB crudos, pedido solo al abrirlo |
    | Chunk de casos | crece ≤ 14 KB |
    | WASM de muros | sin cambios, salvo el aviso de O-P1 (E-8): ≤ +0,3 % |

  - Mide `docs/mb/e2e/carga_diferida.mjs`, con un marcador exclusivo del chunk 0.3. Una ruta con un muro berlinés no
    debe pedirlo.
- **E-2, alcance.**
  - **Fuera:**
    - PDF 0.3: el botón «Informe PDF» queda deshabilitado, con `title` «El informe PDF del muro continuo anclado aún no
      está disponible»;
    - figura de la viga M/V y dibujo de la sección: sus cifras van en tablas;
    - etapas constructivas;
    - `free_earth`.
  - **Dentro:** «Archivo ▸ Nuevo ▸ Muro ▸ Muro continuo anclado», con un esqueleto que pide los datos.
- **E-3, pasos del editor.** Son seis, en este orden: **Muro · Suelo · Agua y sobrecarga · Anclajes · Sección ·
  Fondo**.
  - Sección y Fondo son opcionales: «Agregar la sección» y «Agregar la revisión de fondo», que se pueden quitar.
  - c′ = 0 queda fijo, con una pista. `z_e` vale H por omisión.
  - `undrained_strength` aparece por estrato solo si hay `basal`.
  - Las columnas de adherencia por estrato aparecen solo con `bond.by_stratum`.
  - En las filas, cada campo opcional de la fila tiene «usar el común» o «propio».
- **E-4, validación local.**
  - `validateLocal03` devuelve una **lista** de incidencias con ruta. Es espejo de `model.rs`, y el motor es la
    autoridad.
  - Es obligatoria una prueba de paridad que compare cada mensaje local con el del WASM.
  - Quitar o reordenar estratos o filas reindexa los borradores, con una prueba con borradores abiertos.
- **E-5, Lienzo y Resultados.**
  - **Lienzo:**
    - a la izquierda, el perfil: muro de 0 a H, bandas de estratos, napa en z_w y z_e, y filas con θ, tramo libre y
      bulbo coloreado por estrato (`bulb.segments`);
    - a la derecha, las presiones apiladas (tierra, sobrecarga y agua, con patrón además del color y escalones),
      como en `berlinLayout.ts`.
  - **Paleta de estratos:**
    - hasta 8 colores cíclicos más un rayado;
    - contraste ≥ 3:1 en claro y en oscuro;
    - rótulos medidos con `getBBox` (regla MB-E29.2), de 10 px o más a 390 px.
  - **Resultados:** tablas de presiones por estrato y resultantes, cargas (tributarias y el contraste de rótula),
    filas (con `reasons` en texto), viga, sección, `basal`, avisos con «Ir al campo» y `assumptions`.
  - **HUD:** «N filas · T máx = … kN/m · M diseño = … kN·m/m». Con `basal` agrega «FS fondo = 1,44 (mín. 1,5)». La
    0.3 no tiene un FS global y no se inventa.
  - **Chip:** tono `warn` si alguna fila no es factible, si `basal.ok` es falso o si hay levantamiento en la viga. Si
    no, el tono de «calculado». Nunca se usa `ok` junto a un FS.
  - **CSV:** botón «Cargas por anclaje (CSV)», archivo `<slug>-cargas.csv`, con el `wall_alternatives_csv` actual.
- **E-6, diálogo del puente (`bridge/WallToSlopeDialog03.tsx`).** Se abre desde «Archivo ▸ Revisar la estabilidad
  global» cuando el tipo es `anchored_wall` y todas las filas son factibles. Si no, queda deshabilitado con su
  `title`.
  - **Opciones:**
    - empotramiento: por omisión, el del documento;
    - cortante: «dado», el `wall.shear_capacity` del documento si existe, o «calcular el requerido» con FS objetivo
      (1,3 por omisión);
    - resistencia: drenada, o no drenada, que se habilita solo si algún estrato tiene `undrained_strength`.

    Lo demás va con los valores por omisión del puente.
  - **Motor y cancelación:**
    - el diálogo usa su **propio `EngineClient`** y lo libera con `dispose()` al cerrar;
    - el progreso sale con `role="status"`: «evaluación N · fase 1/2 · F = … kN/m · FS = …»;
    - «Cancelar» detiene el cálculo y deja el diálogo abierto;
    - cerrar con un cálculo en curso lo cancela;
    - el análisis del editor no se interrumpe.
  - **Resultado:**
    - `unreachable` muestra el FS máximo y no ofrece abrir el talud;
    - `ok` y `already_met` ofrecen «Abrir el talud», como `{text, fileName}` con
      `<slug>-estabilidad-global.ogs.json`, sin el bloque «Revisión del muro»;
    - las notas del puente se muestran antes de abrir.
  - **Medida obligatoria:** el tiempo y las evaluaciones del cortante requerido en el navegador, con FHWA y con un caso
    de 3 filas y napa. Si pasa de 60 s, se informa antes de fijar los textos.
- **E-7, casos de verificación (filtro Muros).**
  - Son seis, cada uno con un documento entero en `crates/ogs-wall/tests/data/mb3e_*.ogw.json` y su copia en
    `apps/web/src/wall/examples/`:
    - FHWA ej. 1 en 0.3;
    - Das 7.ª ed. ej. 9.5 (σ₁ y σ₂);
    - NYSDOT GDP-11 ap. F;
    - Das ej. 10.3 (FS de fondo 2,86);
    - USS p. 116 (2,05 con el agua a igual nivel);
    - Caltrans ej. 10-2 (1,54).
  - Las tolerancias son las de las pruebas del motor. Caltrans queda en ±0,06, según E8 D-4.
  - El oráculo vive en un solo lugar: `verification/wall/oraculo_mb3.py`, que lee `gen_cases.py`.
  - El grupo de ejemplos se llama «Muro continuo anclado».
  - El caso académico sigue fuera.
- **E-8, O-P1: aviso de inclinación.**
  - Con θ < 10° en una fila (la propia o la común), sale el aviso `anchor_inclination_below_practice` **por fila**:
    - **Ruta:** `anchors.rows[i].inclination` si la fila trae θ propio; si no, `anchors.inclination`.
    - **Texto:**
      `fila {i+1}: θ = {dec(θ, 1)}° está por debajo de la práctica habitual (10° a 45°; GEC 4 recomienda 15° a 30°
      para la inyección): con un anclaje casi horizontal el recubrimiento exige tramos libres muy largos`.
  - No cambia la factibilidad.
  - **Orden:** dentro del recorrido de las filas, después del `bond_in_weak_stratum` y del `row_not_feasible` de esa
    fila.
  - **Implementación:** el prototipo (`mb3_proto.py`, solo ese aviso, con la ruta según el origen de θ), el generador
    de filas (`gen_mb3_fixture_rows.py`, que lo deriva) y el motor.
  - **Fixture de filas:** cambia solo en los documentos con θ < 10°, que ganan ese aviso. El filtro de la prueba del
    fixture lo incluye.
- **E-9, wheel y documentación.**
  - **Wheel:**
    - pruebas de `anchored_wall` en `crates/ogs-py/tests/test_wall.py`: bloques, `basal`, avisos, un error con ruta y la
      igualdad con el CLI en 2 documentos;
    - un ejemplo público en `examples/`;
    - el docstring y el README de la wheel.
  - **`docs/muro-anclado.md`:** las secciones de la 0.3 van en el mismo archivo, como «Parte II · Muro continuo
    anclado (v0.3)»: alcance, formato campo por campo, método, avisos, errores, ejemplo trabajado, verificación con los
    oráculos y las erratas, y el puente al talud con el cortante requerido.
  - **Otros archivos:**
    - `docs/limitaciones.md`, con la subsección 0.3;
    - `docs/verificacion.md`;
    - `CHANGELOG.md`, con C, D, DF y E;
    - el `README.md`, que pasa a cinco tipos.

    Los fragmentos `json` los valida `docs/tools/validar_ejemplos_muro.py`.
  - La parte de la documentación que describe la web va después de las pistas de la UI.
- **E-10, orden.**
  1. MB3-DF (en curso) y E-0, la costura, en paralelo, porque tocan archivos disjuntos.
  2. Las pistas T1 (editor), T2 (resultados), T3 (diálogo) y T4 (casos y wheel).
  3. El aviso de O-P1.
  4. La documentación.
  5. El cierre del coordinador: medida del JS, `run.sh`, e2e nuevos `muro_anclado.mjs` y `puente03.mjs`, axe, vista
     previa y capturas.

  Los procesos pesados de los escritores (vitest completo, `npm run build`, `build-wasm.sh` y cargo) se serializan con
  `flock` sobre `$TMPDIR/mb3e-heavy.lock`.

### MB3-E11 · Ajustes de E9 tras la costura (`fac89d92`)

- **E-1, núcleo de la ruta de muros.**
  - La costura dejó el núcleo en **502 768 B** (+1 975 B). El pegamento entre chunks cuesta unos 100 B por cada nombre
    que el chunk 0.3 importa del núcleo, así que el tope de +2 048 B no deja reutilizar los campos accesibles ya
    probados.
  - El tope total pasa a **500 793 + 6 144 B = 506 937 B**, todavía lejos de la puerta del proyecto (fase 1 + 10 % =
    518 637 B). Se reparte por pista, sobre 502 768 B:

    | Pista | Cuota |
    |---|---|
    | T1 | 1 200 B |
    | T2 | 1 000 B |
    | T3 | 300 B |
    | T4 | 1 600 B |
- **E-1, diálogo.** El tope de 32 KB no contaba los tres módulos del puente 0.3, que el diálogo arrastra a su chunk
  (unas 1 100 líneas). El diálogo con los módulos del puente queda en **≤ 48 KB crudos y ≤ 16 KB gzip**.
- **E-7, ejemplos.** `examples.ts` importa los documentos con `?raw`, en el núcleo de muros y en el editor de taludes.
  - Los ejemplos de la 0.3 se cargan **diferidos**: `WallExample.load()` devuelve una promesa.
  - Los de la 0.1 y la 0.2 no cambian.
  - El editor de taludes no crece más de 600 B.
- **Reparto:**
  - T1: editor, `wall/anchored/editor/**`;
  - T2: resultados, `wall/anchored/results/**`;
  - T3: el diálogo, `bridge/WallToSlopeDialog03.tsx` y `wallToSlope03.dialog.ts`;
  - T4: casos, ejemplos y wheel, más el camino que abre un ejemplo en `WallApp`, `WallMenus`, `EditorApp` y
    `ExamplePicker`.

  Cada pista tiene su e2e: `anclado_editor.mjs`, `anclado_resultados.mjs`, `puente03.mjs` y `casos_muro.mjs`. El
  coordinador cierra con `muro_anclado.mjs`, que une el recorrido, actualiza el README del e2e y toma las capturas.

### MB3-E12 · Procedencia de q_u y `bond_density_mismatch` en la 0.3 (hallazgo de T5)

- **Hallazgo.** En la tabla de campos (§1), `anchors.bond.justification` y la tabla 6 están «como en la 0.1», y el
  esquema 0.3 dice que `justification` «se copia a `assumptions`» y que `spt_n` «genera el aviso
  `bond_density_mismatch`». Pero §4 enumeró solo cuatro supuestos y su tabla de avisos no trae `bond_density_mismatch`,
  así que el motor 0.3 no hace ninguna de las dos cosas. Tampoco cita la tabla 6 cuando q_u sale de ella. **Manda §1, la
  regla «como en la 0.1».**
- **E12-1, supuesto `bond_transfer`.**
  - Es el quinto supuesto, después de `cohesion`, y describe el bond común (`anchors.bond`). El texto y el `kind` son
    los de la 0.1 (`report.rs`, `assumptions`, `bond_transfer`):

    | q_u común | `value` | `kind` | `source` |
    |---|---|---|---|
    | Número | El número | `given` | `dato del documento{J}` |
    | Tabla 6 | El q_u de la fila, o el texto `sin fila en la tabla 6` | `reference` | `{TABLE6_SOURCE}, suelo "{soil}", densidad "{density}"{J}` |
    | Con `by_stratum: true` | El texto `por estrato` | `given` | `dato del documento por estrato (ground.strata[].bond_ultimate_transfer){J}` |

  - `{J}` es `; justificación del documento: {texto}` si hay `justification`, y nada si no hay.
- **E12-2, filas con q_u propio.**
  - Cada fila cuyo `rows[i].bond` trae `ultimate_transfer`, `by_stratum` o `justification` propios agrega el supuesto
    `bond_transfer_row_{i+1}`.
  - Va después de `bond_transfer` y de los supuestos de las filas anteriores, en el orden de las filas.
  - Aplica las reglas de E12-1 al bond **fusionado** de la fila, con `source` precedido de `fila {i+1}: `.
- **E12-3, aviso `bond_density_mismatch`.**
  - El texto es el de la 0.1:
    `el N del SPT ({N}) queda fuera del rango {lo}–{hi} de la densidad «{density}» de la tabla 6 (suelo «{soil}»)`.
  - Sale cuando el q_u efectivo es de la tabla 6, tiene `spt_n` y N queda fuera del rango de la fila.
  - **Común:** ruta `anchors.bond.ultimate_transfer.spt_n`. Va una vez, después de `water_table_below_subgrade` y
    antes de los avisos de las filas, si alguna fila usa la tabla común.
  - **Fila con tabla propia:** ruta `anchors.rows[i].bond.ultimate_transfer.spt_n`. Va primero en el grupo de esa
    fila, antes de `bond_in_weak_stratum`.
  - Como en la 0.1, no cambia la factibilidad.
- **Neutralidad.** El informe 0.3 cambia **solo** en `assumptions` (gana `bond_transfer` y los de las filas) y en los
  `warnings` nuevos.
  - El fixture de filas, la base de neutralidad (`mb3d_neutrality_base.json`), el fixture del puente y los fixtures de
    la web se regeneran.
  - Una prueba de una sola vez demuestra que no cambia nada más. Queda una invariante permanente: todo informe 0.3
    tiene `bond_transfer` como quinto supuesto.
  - La 0.1 y la 0.2 no cambian (`mb3_frozen_v01_v02`).
- **Implementación.**
  - El aviso va en `mb3_proto.py`, que es la especificación de los avisos de filas, y en `gen_mb3_fixture_rows.py`.
  - Los supuestos van solo en el motor. El prototipo no modela los supuestos.
  - El motor, `types03.ts` si hace falta, y `docs/muro-anclado.md` Parte II y `docs/limitaciones.md`, quitando la
    limitación que documentó T5.

### MB3-E13 · Arbitraje de las lentes U y B sobre `376ee479`

- **Veredictos.**
  - **U:** NO APTO, por dos hallazgos medios.
  - **B:** APTO. Su hallazgo medio de `376ee479`, H-B4, ya quedó corregido en `da708da8`.
- **Cerrados en `da708da8`:**
  - **U-11 y H-B3/H-B5/H-B8, el tope del diálogo.** El worker del motor de taludes que arranca el cliente propio es
    motor, como el WASM, y no cuenta en el tope. Sin él, el diálogo pesa 36 505 B / 13 876 gzip. La puerta exige además
    que el diálogo arranque su worker.
  - **H-B4.** `test_mb3e_documentos.py` usa `importorskip`.
- **U-08 (medio), textos del motor en la web.**
  - Los mensajes del motor se muestran **literales** y **nunca pasan por `Sub`**: incidencias de validación, avisos,
    razones de filas y errores de cálculo.
  - Los identificadores que traen van en `<code>`: palabras con `_`, rutas con puntos o corchetes y valores entre
    comillas.
  - `Sub` queda solo para los rótulos propios: z_w, γ′, etc.
  - Las pruebas buscan los subíndices Unicode y exigen el texto del motor carácter por carácter. Ya no alcanza con
    «sin `_`».
- **Ronda MB3-EF:**

  | Hallazgo | Corrección |
  |---|---|
  | U-01 | `validateLocal03` trata un `null` explícito como lo hace el motor, con el mismo mensaje y la misma ruta |
  | U-02 | Orden de la raíz: format → versión desconocida → units → «anchored_wall pide 0.3» |
  | U-03 | `missingFields03` sigue al motor: `structure.catalog[i].id` en blanco no falta. El motor no cambia |
  | U-04 | El comentario de `module.ts` dice que `by_stratum` con el bulbo cruzando un estrato sin q_u se detecta al calcular |
  | U-05 | `stepOfPath03` lleva `wall.beam` al paso Anclajes, donde se corrige con la profundidad y la separación, y devuelve `null` para las demás rutas de informe que no son campos |
  | U-06 | `id={fieldId('anchors.rows[i]')}` (y lo mismo para los estratos) con `tabIndex={-1}` en cada elemento de la lista |
  | U-07 | «Ir al campo» de un campo oculto por su condición enfoca el control que gobierna la condición; el selector de `wall.embedment.method` lleva el id de su ruta |
  | U-09 | Lienzo acotado: la caja del perfil queda en un máximo razonable de la geometría (con un bulbo que sale, una marca «continúa»), las cotas tienen tope de cantidad y nunca hay `RangeError` ni Lienzo en blanco |
  | U-10 | La cohesión fija lleva el error en `aria-describedby` y `aria-invalid` |
  | H-B7 | «Calcular el cortante requerido» no pierde el foco: `aria-disabled` en vez de `disabled`, o foco al estado o a «Cancelar», y al terminar al resultado |
  | H-B1 | FHWA ej. 1 lleva sus páginas (A-5 a A-9) en el oráculo y en `meta.notes` de sus copias |
  | H-B2 | Caso J con `qb` y `S` (6 cifras); el conteo de checks se corrige donde se cite |
- **H-B6, JS inicial del editor de taludes.**
  - Midió +648 B frente al tope de +600 B. De eso, la fuente propia suma unos 209 B: `SlopeDocument` +114, `App` +65 e
    `index` +30. El resto es un reparto de chunks de rolldown sin cambio de fuente (`shortcuts` +500, y −61 B de
    pegamento por el chunk común `client`).
  - El tope pasa a **+700 B sobre 1 744 703 B**, y `carga_diferida.mjs` lo mide desde ahora.
- **U-12:** el CSV del WASM con CRLF y 1 ULP frente al CLI. Es conocido y no requiere acción.
- **Adenda tras EF: el chunk de la vista Casos (`WallCasesView`).**
  - El tope pasa de +14 000 a **+15 000 B sobre 27 478 B**.
  - EF le sumó +640 B (J5 `qb`, J6 `S` y las páginas A-5 a A-9 de FHWA), y quedó en 42 032 B, 554 B sobre el tope
    anterior.
  - Es un chunk diferido de la vista Casos y no pesa en la ruta de muros. No se recortan los textos de otros casos.

### MB3-E14 · Lentes de confirmación C1 y C2 sobre `cc0c3a2f`, y ronda final MB3-EG

- **Veredictos.** C1 (la ronda EF) y C2 (OP2 y T5) salieron **APTO**, sin hallazgos medios.
  - Las puertas del coordinador sobre `cc0c3a2f` dieron `MB3E_COORD_OK`.
  - Los hallazgos bajos se cierran en una ronda corta, **MB3-EG**, y el recorrido final `muro_anclado.mjs` va en
    paralelo.
- **Ronda EG:**

  | Hallazgo | Corrección |
  |---|---|
  | C1-1 y C2-H1 | La fuente de las hipótesis es texto del motor. En la 0.3, la tabla «Hipótesis con su fuente» usa `EngineText`, igual que los avisos. En el berlinés (`wall/Results.tsx`), la fuente va como texto plano, sin `Sub`, para no traer el formateador al núcleo. Los rótulos propios de la primera columna conservan `Sub`. Si el PDF también la mutila, se corrige de la misma forma **(Enmendado por E16-3:** en el berlinés y la 0.2 la fuente va con `SourceText`. Los identificadores van en `<code>`, los símbolos con `Sub` y el texto del usuario plano.**)** |
  | C1-2 | El formateador trata `«x»` como un valor entre comillas cuando `x` no tiene espacios, con la misma convención que las comillas rectas. Un `«…»` con espacios sigue siendo prosa |
  | C1-5 | «Ir al campo» de `basal` va al primer control del bloque de fondo, no a «Quitar». `structure.catalog` oculto va al primer control de la sección. `anchors.bond.ultimate_transfer` y `anchors.rows[i].bond.ultimate_transfer` con tabla 6 van al selector del modo, que lleva el id de la ruta padre. Las rutas raíz (`wall`, `ground`, `anchors`, `meta`) van al encabezado del paso, con `tabIndex=-1` |
  | C1-4 | La caja del perfil cuenta también las filas **no factibles** cuya longitud total (libre más bulbo) es ≤ 4·H. Solo las más largas salen con «continúa». Caltrans 10-2 y USS p. 116 se ven completos |
  | C1-8 | El rótulo «continúa» no se pisa con la flecha |
  | C1-9 | `landmark-unique` de axe se corrige si es un nombre repetido de región; si no es trivial, se informa |
  | C2-H2 | La II.6 de `docs/muro-anclado.md` dice el orden real de validación: napa (positividad), estratos, napa (rango de `z_e` y `γ_sat > γ_w`), sobrecarga… |
  | C2-H3 | El fixture de fondo tiene **88** documentos desde DF (`muro-anclado.md` y `verificacion.md`). La entrada de D en el CHANGELOG es histórica y no cambia |

- **C1-3, decisión.** Los avisos del motor se muestran literales, en minúscula, tal como los escribe el motor: manda
  E13. Los avisos propios de la 0.3 conservan su mayúscula.
- **C1-6 y C1-7:** informativos. No requieren acción.

### MB3-E15 · Estado de la herramienta de muros tras el recorrido final (observaciones de MB3-EW)

- **Origen.** El recorrido `muro_anclado.mjs` (MB3-EW) dejó tres observaciones (`OBS`). Las tres vienen de `WallApp` y
  `views/status.ts`, y por lo tanto aplican también al berlinés y a la 0.2: no son regresiones de la 0.3. Se corrigen
  para todos los tipos en la ronda **MB3-UX**, con el mismo vocabulario que el editor de taludes (`shellModel.ts`).
- **E15-1, aviso de documento nuevo.**
  - «Documento nuevo de tipo «X». Complete los N datos que faltan…» se mantiene al día mientras ese aviso es el
    visible: N baja a medida que se completan los datos.
  - Con 0 datos faltantes, el aviso dice «No falta ningún dato: pulse «Calcular».»
  - Cualquier otro aviso (guardado, abierto, CSV…) lo reemplaza como hoy.
- **E15-2, error de una versión anterior.**
  - Con un error de cálculo y el documento cambiado (`!current`), el chip dice **«Resultados desactualizados»** (tono
    `warn`), con el título «El error es de una versión anterior: pulse «Calcular»».
  - Los Resultados y el Lienzo marcan el error como de una versión anterior. Con el documento sin cambios, sigue
    «Error de cálculo».
- **E15-3, incidencias locales de la 0.3.**
  - Sin un resultado vigente y con incidencias de `validate` (el `validateLocal03` del módulo), el chip dice
    **«N incidencias»** (o «1 incidencia»), con tono `danger` y un título con las primeras rutas, en vez de «Listo para
    calcular».
  - Orden de precedencia: calculando > resultado vigente > error vigente > resultados desactualizados (resultado o
    error) > incidencias locales > datos faltantes > listo.
  - El berlinés y la 0.2 no tienen validación local y no cambian.
- **E15-4, fuente de las hipótesis de la 0.2.** `Results02.tsx` usa el mismo `SourceText` del berlinés (E14 C1-1):
  identificadores literales en `<code>` y símbolos de una letra con `Sub`.

### MB3-E16 · Lentes C3 y C4 sobre `1161cc28` y ronda MB3-EH

- **Veredictos.**
  - **C3 (EG): APTO.** Tiene los bajos C3-1 a C3-3 y los informativos C3-4 a C3-9. De 18 mutantes, 17 fueron
    atrapados.
  - **C4 (UX): NO APTO por C4-H1 (media), que se acepta.** El tono `danger` de E15 no existe en el vocabulario de los
    chips (`shellModel.ts` `Tone`: `neutral`, `accent`, `ok`, `warn` y `nok`), y no hay CSS
    `.gs-chip[data-tone='danger']`. Así, «N incidencias» y «Error de cálculo» se pintaban como `neutral`. El error
    estaba en el texto de E15.
  - **Puertas:** las del coordinador sobre `1161cc28` dieron `MB3E_WEB3_OK`.
- **Ronda EH, con un escritor.** Corrige lo siguiente:

  | Id | Hallazgo | Corrección |
  |---|---|---|
  | E16-1 | C4-H1 | `WallRunStatus.tone` usa el tipo `Tone` del talud, importado como tipo y sin duplicar la unión. «Error de cálculo» y «N incidencias» van con `nok`. Una prueba en node comprueba que cada tono que pueden emitir `wallRunStatus` y `mod.status` tiene su regla `.gs-chip[data-tone=…]` en `styles/components.css`, salvo `neutral`. En Chrome, el chip `nok` se distingue del `neutral` y su contraste es ≥ 4,5:1 en claro y en oscuro |
  | E16-2 | C4-H2 (previo) | Con la 0.3 y el módulo diferido sin cargar (`mod === null`), el chip dice «Cargando el muro anclado…», con tono `accent` y el título «Se está cargando el editor del muro continuo anclado». «Calcular» queda deshabilitado durante la carga. La precedencia es: calculando > cargando el módulo > lo demás de E15 |
  | E16-3 | C3-1 y C3-4 | En el berlinés y la 0.2, el texto del usuario que el motor agrega al final de la fuente (`; justificación del documento: {texto}`, `report.rs:532`) va literal, sin `Sub` ni `<code>`, en `<span class="wall-user-text">`. Lo que va antes sigue con `SourceText`. La barrida de `_` visibles de `muros.mjs` excluye ese `span` |
  | E16-4 | C3-2 | Un módulo sin JSX del núcleo comparte los tokens entre `SourceText` y `engineText`, consciente de Unicode (flag `u`). Deben ir en `<code>`: `builtin_w_shapes`, `broms_with_active`, `table_6`, `a1_b2`, `örnek_değer`, `según_el_ensayo_de_placa`, `ground.strata[].x_y` e `interface.a_b`. Siguen con `Sub` los símbolos `P_ap`, `K_A`, `FS_b`, `FS_min`, `γ_w`, `k_h`, `ΔP_AE`, `c_a` y `x_1`. Las fuentes y los textos del motor del corpus (los 199 de C3 y los 574 de C1) se ven igual que en `1161cc28`, salvo los que se buscaba corregir |
  | E16-5 | C3-3 | Un «continúa» sin sitio libre en el dibujo no se pinta en el SVG. Va a una lista accesible bajo la figura: «F1 continúa: L = … m». En escritorio no cambia nada |
  | E16-6 | C3-6 | El encabezado al que lleva «Ir al campo» muestra el contorno también con `:focus`, no solo con `:focus-visible` |
  | E16-7 | C3-9 | `bulbCap.test.ts` (o `layout03.test.ts`) fija el primer sitio libre de `clearLabelYs`: con dos líneas en y = 0 y en y = 22, el rótulo queda en 12 |

- **Bytes.** El núcleo de muros queda ≤ 506 937 B (MB3-E9 E-1 con E-11). Hoy pesa 505 971 B.
- **Sin acción en E:**
  - C3-5 es la regla de E14;
  - C3-7 (motor: `unknown field basal` cuando `wall` no es un objeto) y C3-8 (`cleanSource` del PDF) van al backlog
    posterior a MB3;
  - C4-H3 es coherente con MB-E22.5: deshacer sube la revisión;
  - C4-H4 a C4-H6 son de las sondas.

### MB3-E17 · Pendientes posteriores a MB3 (ola MB3-P)

MB3 se publicó en `main` en un solo commit (`ecb861c2`). Esta ola cierra el backlog que quedó: C3-7 y C3-8 de la lente C3,
C5-1 y C5-2 de la lente C5, la holgura del núcleo de muros y la pregunta sobre `bond_transfer` en el puente 0.3. Base:
`mb3p-integracion`, desde `ecb861c2`. Dos escritores con archivos disjuntos: **MB3-P-MOTOR** (E17-1) y **MB3-P-WEB**
(E17-2 a E17-6).

- **E17-1 · `wall` que no es un objeto (C3-7, motor).**
  - Hoy, en la 0.2 y la 0.3, un `wall` que no es un objeto (`5`, `"x"`, `[]` o `null`) se lee como un berlinés. El
    esquema de la raíz del berlinés responde entonces con la ruta vacía y un campo que despista: `unknown field
    interface` en la 0.2, o `missing field pile` y `unknown field basal` en la 0.3. La 0.1 ya responde bien.
  - **Regla:** en las tres versiones, `wall_kind` (`crates/ogs-wall/src/model.rs`) rechaza un `wall` presente que no es
    un objeto con la ruta `wall` y el mismo texto que da hoy la 0.1: `wall: el documento no coincide con el esquema:
    invalid type: <tipo>, expected un objeto JSON`. Un `wall` ausente sigue como hoy: el esquema informa el campo que
    falta.
  - **Neutralidad:** todo documento válido de la 0.1 a la 0.3 da el mismo informe y el mismo CSV byte a byte. Solo
    cambia el texto de este error, y en la 0.1 tampoco cambia.
  - **Clientes:** si la web traduce o recorta ese error (`wall/schemaErrors.ts`), la ruta `wall` debe llegar al
    mensaje y a «Ir al campo», con el mismo texto que el motor en la 0.2 y la 0.3. Lo que la web sume al núcleo de
    muros cabe en 256 B.
  - **Documentación:** una fila en la tabla de rechazos de `docs/muro-anclado.md` (Parte II) con su fragmento
    verificado (`ruta=wall`), y otra en `docs/empujes-y-muros.md` si esa guía tiene tabla de rechazos.
- **E17-2 · Fuente de las hipótesis en el PDF (C3-8, PDF).** `cleanSource` (`wall/report/content.ts`) quita las rutas
  de campo, y cuando la ruta es el sujeto de la frase deja un separador colgando: «ground.surcharge.coefficient: K_A de
  Rankine…» queda en «: K_A de Rankine…». Tras quitar las rutas, ninguna fuente limpia empieza ni termina con `:`, `;`
  o `,`, ni tiene dos separadores seguidos ni un separador después de `(`. En el corpus de fuentes de C3 (199 textos
  distintos), solo cambian las fuentes que tenían un separador colgando, y el informe dice cuántas son.
- **E17-3 · Rutas sin «_» en la fuente de la web (C3-8, web; clase de C3-2).**
  - En `SourceText`, una ruta con puntos o con corchetes cuyo primer segmento es una clave raíz del formato va en
    `<code>` aunque no tenga «_». Ejemplos: `ground.surcharge`, `stability.passive.depth` y `anchors.rows[1]`.
  - Las claves raíz son las de `PATH_TOKEN` en `report/content.ts`, más las de la 0.3 que falten (`structure` y
    `basal`). La lista vive en un solo sitio.
  - Una ruta cuyo primer segmento no es una clave raíz sigue como hoy. Así, los nombres de archivo (`muro-anclado.md`)
    no van en `<code>`.
  - El texto unido sigue siendo exactamente el de entrada. En el corpus de C3 y en los 574 textos del motor de C1,
    solo cambian los textos con una ruta así, y el informe lista los tokens nuevos en `<code>`.
  - `EngineText` (0.3) aplica la misma regla, si hoy no la aplica.
- **E17-4 · Marcas combinantes (C5-1).** Las clases de `identTokens.ts` (`IDENT`, `SNAKE_WORD` y la alternativa que se
  traga la palabra) admiten `\p{M}` después del primer carácter. Un identificador en NFD (`fácil_değer` con la tilde
  descompuesta) se segmenta igual que en NFC: entero en `<code>`. El texto no se normaliza: se muestra literal.
- **E17-5 · Fallo de carga del módulo 0.3 (C5-2).** Si `import('./anchored/module')` falla, el chip deja de decir
  «Cargando el muro anclado…». Pasa a decir «No se pudo cargar el muro anclado», con tono `nok` y el título «Recargue
  la página para volver a intentarlo». «Calcular» sigue deshabilitado y el aviso actual se conserva. La precedencia es:
  calculando > fallo de carga > cargando el módulo > lo demás de E15.
- **E17-6 · `bond_transfer` y el puente 0.3 (cerrado por medición; sin cambio de código).**
  - El puente 0.3 (`bridge/wallToSlope03.ts`, `anchorsOf`) toma la resistencia al arranque como `design_load /
    bond_required` del informe.
  - En las filas sin `by_stratum`, eso es `q_u / FS`, el criterio del puente 0.9. Se midió en los 301 documentos 0.3
    válidos del repositorio: 540 filas, 22 de ellas con la tabla 6. La mayor diferencia relativa es 2,1e-16.
  - Con `by_stratum` (81 filas) la resistencia es `DL / L_b,req`, como manda D-3.
  - El puente no necesita leer el supuesto `bond_transfer`. Una prueba permanente lo fija: en los documentos con la
    tabla 6 del fixture del puente y de los ejemplos, `strength` es igual a `q_u / FS` con una tolerancia de 1e-12,
    tomando `q_u` de `bond_transfer` o de `bond_transfer_row_{i}`.
  - Evidencia: `cache/scratch/mb3p-coord/probe_bond_transfer.py`.
- **E17-7 · Bytes (ola nueva, MB-E29.1).**
  - La base del núcleo de muros pasa a ser **506 904 B**, lo medido al cierre de MB3 en `1ea8046b`. MB3 sumó 6 111 B.
  - Esta ola suma como mucho **1 024 B**: 768 B para el escritor web y 256 B para el del motor.
  - La puerta del proyecto (fase 1 + 10 % = 518 637 B) no cambia.
  - `carga_diferida.mjs` lleva la base y el tope nuevos desde el commit de esta enmienda.

### MB3-E18 · El puente 0.3 con la tabla 6 y dos ajustes de E17 (hallazgos de MB3-P-WEB)

- **Hallazgo.** El puente 0.3 rechaza todo documento cuyo `ultimate_transfer` sea la tabla 6. La función de lectura
  de `bridge/wallToSlope03.ts` exige un número y responde «`anchors.rows[0].bond.ultimate_transfer`: debe ser un
  número finito».
  - Desde E12 (MB3-OP2), el prototipo `mb3_proto.py` resuelve `{table, soil, density, spt_n?}` con `_table6`, pero
    ese cambio no se llevó al puente en TypeScript.
  - En la web, «Revisar la estabilidad global…» falla con un muro 0.3 que usa la tabla 6.
  - La medición de E17-6 comparó números del informe y nunca ejecutó el puente. Por eso E17-6 queda reabierto y se
    reemplaza por E18-1.
- **E18-1 · El puente 0.3 resuelve la tabla 6.**
  - **Regla:** al leer el modelo, `wallToSlope03.ts` resuelve la tabla 6 igual que `_table6` del prototipo, con las
    mismas rutas y textos de error:
    - `….table`: debe ser `fhwa_table_6`;
    - la combinación de `soil` y `density` no válida;
    - `spt_n` debe ser un número entero.
  - **Ruta:** la de la fila si la fila trae su propio `ultimate_transfer`; si no, `anchors.bond.ultimate_transfer`.
  - **Datos:** la tabla de valores no se copia. Se reutiliza la que ya tiene la web (`wall/form.ts`, `TABLE6` y
    `table6Row`).
  - **Lo que no cambia:** la resistencia al arranque sigue siendo `design_load / bond_required` del informe, como
    hasta ahora.
  - **Pruebas:**
    - la prueba permanente de E17-6 (`wallToSlope03.bondTransfer.test.ts`) sobre los 10 documentos con tabla 6 de
      `crates/ogs-wall/tests/data/mb3_proto_fixture_rows.json` (22 filas), con los informes del CLI: `strength` es
      `q_u / FS` con una tolerancia de 1e-12, tomando `q_u` de `bond_transfer` o de `bond_transfer_row_{i}`;
    - la paridad con `mb3_bridge_proto.py`: `gen_mb3_bridge_fixture.py` agrega documentos con tabla 6, común y de
      la fila, y los errores de `_table6`; los 41 documentos y los 14 errores actuales del fixture quedan byte a
      byte;
    - un caso del diálogo (`wallToSlope03.dialog.run`) con tabla 6 que llega a calcular.
  - **Bytes:** el diálogo 0.3 cabe en 48 000 B crudos y 16 000 B en gzip, y el núcleo cabe en la cuota de E17-7.
- **E18-2 · `[]` en el PDF.** `PATH_TOKEN` de `cleanSource` acepta índices vacíos (`\[\d*\]`), y «`[].x_y`» deja de
  aparecer en la fuente del PDF. El informe lista las fuentes que cambian; se esperan 4 del corpus de C3.
- **E18-3 · El panel «Modelo» tras un fallo de carga.** Cuando falla la carga del módulo 0.3, el panel deja de decir
  «Cargando el muro continuo anclado…». Pasa a decir «No se pudo cargar el muro anclado», el mismo texto del chip de
  E17-5, sin componentes nuevos y dentro de la cuota de bytes.

### MB3-E19 · Arbitraje de las lentes R1 y R2 sobre `38f235c5` y ronda corta MB3-PF

- **Veredictos:** R1 (MiniMax-M4, con el relevo de DeepSeek V4.1 Flash por el corte de cuota) da **APTO**. R2
  (DeepSeek V4.1 Flash) da **APTO**. Ninguna encontró un hallazgo de severidad media o mayor. Las puertas del
  coordinador dieron `MB3P_GATES_OK`.
- **R1-01, enmienda del texto de E17-1.** «Solo cambia el texto de este error, y en la 0.1 tampoco cambia» vale para
  un documento cuyo único error es el `wall` que no es objeto.
  - Con `wall` que no es objeto y otro error de la raíz a la vez, la 0.1 ahora informa primero el de `wall`. Es el
    paso 6 del §5 (`wall_kind`), donde E17-1 pone el rechazo.
  - Antes la 0.1 informaba el error de la raíz, del paso 7. Se acepta.
- **R1-02, sin acción.** `pyStr` no puede reproducir `f"{x}"` de Python con un `soil` o un `density` numéricos. En
  JavaScript, `JSON.parse` no distingue `5` de `5.0` ni `1e16` de `10000000000000000`. Además, el motor rechaza esos
  documentos antes de que el puente los lea. Queda como límite declarado de la paridad.
- **Ronda MB3-PF, con un escritor.** Corrige lo siguiente:

  | Id | Hallazgo | Corrección |
  |---|---|---|
  | E19-1 | R2-H5 (baja) | Cada intento nuevo de `import('./anchored/module')` empieza con `loadFailed` en falso. Tras un fallo, al volver a un documento 0.3 mientras el módulo carga, el chip y el panel dicen «Cargando…», no «No se pudo cargar». El bloque 0 de `muro_anclado.mjs` agrega el reintento: falla primero y después carga lento |
  | E19-2 | R1-03 (baja) | La prueba de `bond_transfer` del puente fija de dónde sale la resistencia. Toma un documento con la tabla 6 cuyo `q_u` resuelto **difiere** del `bond_transfer` (o `bond_transfer_row_{i}`) del informe que se le pasa: por ejemplo, el informe de otra densidad. `strength` sigue al informe (`design_load / bond_required`), no al documento. La mutación M5b de R1 (`strength = q_u / FS` del documento) queda atrapada |
  | E19-3 | R1-04 (baja, previo) | Con un documento cuyo tipo de muro la web no reconoce (un `wall` que no es objeto o un `wall.type` desconocido), «Calcular» muestra el error del motor en el panel de error, con su ruta y su texto, como cualquier otro error del motor. Hoy dice «Error de cálculo» sin mensaje. «Ir al campo» no hace falta si no hay un campo al que ir |
  | E19-4 | R2-H1 (informativo, previo) | `cleanSource` no deja espacios después de `(`: «( omitido)» pasa a ser «(omitido)». El informe lista las fuentes del corpus de C3 que cambian |

- **Bytes:** la ronda cabe en lo que queda de la cuota de E17-7, 442 B sobre 507 486 B.
- **Sin acción, informativos:**
  - R2-H2: E18-2 cambió 31 fuentes, no 4.
  - R2-H3: los falsos positivos por diseño de E17-3, con 0 apariciones en los corpus.
  - R2-H4: `EngineText` es más amplio que la regla y `muros.mjs` duplica la lista de claves, que es un e2e.
