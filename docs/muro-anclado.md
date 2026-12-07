# Muro berlinés anclado (`.ogw.json` v0.1)

Los otros tipos de muro del formato 0.2 (muro en voladizo, empuje sísmico y tablestaca) están en
[`empujes-y-muros.md`](empujes-y-muros.md).

Un muro berlinés permanente (pilas de perfil W con entablado) excavado con dos filas de anclajes inyectados en arena.
El documento `.ogw.json` describe el muro. `ogs wall` (CLI) y `ogs_wall::design_json` (crate `ogs-wall`) calculan las
presiones, las cargas, los anclajes, el perfil y el empotramiento de las pilas y, si el documento trae `optimization`,
el barrido de alternativas.

- Esquema: [`schema/ogw-0.1.schema.json`](../schema/ogw-0.1.schema.json).
- Ejemplo público: [`examples/fhwa-ejemplo-1.ogw.json`](../examples/fhwa-ejemplo-1.ogw.json) (FHWA-IF-99-015, apéndice A,
  ejemplo de diseño 1).
- Validador de los ejemplos de este documento: [`docs/tools/validar_ejemplos_muro.py`](tools/validar_ejemplos_muro.py).

## 1. Alcance

**Calcula**, para un muro vertical con terreno horizontal:

- presión aparente, diagrama de presiones y cargas tributarias de cada fila de anclajes;
- anclajes: carga de diseño, largo libre, longitud del bulbo, torones;
- pilas: reacción, momento, perfil de catálogo y empotramiento por Broms;
- con `optimization`, el barrido de separaciones e inclinaciones con su objetivo, el óptimo, el ranking y la
  sensibilidad al redondeo del bulbo.

**Admite** solo: sistema SI; arena sin cohesión (`cohesion = 0`); sin nivel freático (`water: "none"`); sobrecarga
uniforme opcional; exactamente dos filas de anclajes; `wall.type: "soldier_pile_lagging"`.

**No admite.** Cualquier otro caso es un error con la ruta del campo; el motor no extrapola.

**No revisa** (el informe lo dice siempre con el aviso `structural_checks_not_covered`): etapas constructivas, pandeo,
conexiones, capacidad axial de las pilas, deformaciones, estabilidad global, sismo, protección contra la corrosión de los
anclajes, ensayos de carga y de aceptación de los anclajes, ni vida útil. Tampoco dimensiona el entablado, la placa ni la
cabeza de los anclajes.

**Uso**

```text
ogs wall ejemplo.ogw.json          # informe JSON en stdout
ogs wall ejemplo.ogw.json --csv    # tabla de alternativas, RFC 4180 (CRLF); sin optimization, una fila
```

Con éxito sale con código 0. Un documento no válido sale con código 2 y escribe en stderr
`ogs: InvalidDocument: <ruta>: <mensaje>` (véase [Errores](#5-errores)).

## 2. Formato

Unidades SI: m, kN, kN/m³, kPa, MPa; los ángulos en grados. La profundidad `z` se mide desde el coronamiento, positiva
hacia abajo. Los objetos rechazan campos desconocidos y los arreglos en lugar de objetos. `anchors.inclination` es el
ángulo θ bajo la horizontal.

| Campo | Tipo y unidad | Obligatorio / por omisión | Regla |
|---|---|---|---|
| `format` | `"opengeoslide-wall"` | obligatorio | |
| `version` | `"0.1"` | obligatorio | |
| `units` | `"SI"` | obligatorio | |
| `meta` | `{ id, title, notes? }`, textos | obligatorio | `id` y `title` no vacíos |
| `wall.type` | `"soldier_pile_lagging"` | obligatorio | define el resto del documento |
| `wall.height` | m (`H`) | obligatorio | `> 0` |
| `wall.shaft_diameter` | m (`b`) | obligatorio | `> 0` |
| `wall.length` | m (`L_muro`) | obligatorio | `> 0` |
| `ground.retained`, `ground.below_subgrade` | `{ unit_weight (kN/m³), friction_angle (°), cohesion (kPa) }` | obligatorios | `γ > 0`; `0 < φ′ < 50`; `cohesion = 0` |
| `ground.surcharge` | kPa (`q_s`) | 0 | `≥ 0` |
| `ground.water` | `"none"` | obligatorio | |
| `anchors.rows` | arreglo de `{ depth (m) }` | obligatorio | exactamente 2; `0 < z₁ < z₂ < H` (motor) |
| `anchors.inclination` | ° (`θ`) | obligatorio | `0 ≤ θ ≤ 45` |
| `anchors.spacing` | m (`s`) | obligatorio | `> 0` |
| `anchors.tendon` | `{ type: "strand", strand_smts (kN) }` o `{ type: "bar" }` | obligatorio | `strand_smts > 0`, obligatorio con `strand`, prohibido con `bar` |
| `anchors.bond.ultimate_transfer` | kN/m, o `{ table: "fhwa_table_6", soil, density, spt_n? }` | obligatorio | número `> 0`; combinación de la tabla 6 (motor); `spt_n` entero `≥ 0`, escrito con o sin punto decimal (`8` o `8.0`) |
| `anchors.bond.factor_of_safety` | — (`FS_b`) | obligatorio | `> 0` |
| `anchors.bond.min_length`, `max_length`, `length_step` | m | obligatorios | `min > 0`; `max ≥ min` (motor); `step > 0` |
| `anchors.bond.justification` | texto | opcional | se copia a `assumptions` |
| `anchors.unbonded` | objeto | opcional | ambos campos tienen omisión |
| `anchors.unbonded.min_length` | m (`L_f,mín`) | 4,5 con torón; 3,0 con barra | `> 0` |
| `anchors.unbonded.margin` | `"auto"` o m (`χ`) | `"auto"` | número `> 0` |
| `anchors.min_cover` | m (`c_mín`) | obligatorio | `≥ 0` |
| `pile.steel_yield` | MPa (`f_y`) | obligatorio | `> 0` |
| `pile.allowable_ratio` | — (`r`) | obligatorio | `0 < r ≤ 1` |
| `pile.catalog` | `"builtin_w_shapes"` o arreglo de `{ id, section_modulus (cm³), depth (mm), flange_width (mm) }` | `"builtin_w_shapes"` | arreglo no vacío; `id` sin repetir (motor); números `> 0` |
| `pile.radial_clearance` | m (holgura) | obligatorio | `≥ 0`; `b − 2·holgura > 0` (motor) |
| `pile.embedment.method` | `"broms"` | obligatorio | |
| `pile.embedment.active_pressure` | booleano | `true` | Broms con (`true`) o sin (`false`) el empuje activo bajo el fondo |
| `pile.embedment.factor_of_safety` | — (`FS_p`) | obligatorio | `> 0`; `3·K_P/FS_p − K_A > 0` (motor) |
| `pile.embedment.length_step` | m (`Δ_D`) | obligatorio | `> 0` |
| `optimization` | objeto | opcional | sin él no hay barrido |
| `optimization.spacing`, `optimization.inclination` | `{ from, to, step }` | obligatorios en `optimization` | grilla de [Redondeos y grillas](#35-redondeos-y-grillas); `s > 0`; `0 ≤ θ ≤ 45` |
| `optimization.objective` | `{ embedment: "minimum" o "adopted", count: "ceil" o "linear" }` | `"minimum"` y `"ceil"` | MB-23 |

**Reglas que solo valida el motor.** El esquema no las expresa; el motor las valida con el mismo `path` y el mismo
mensaje: el orden de las profundidades (`0 < z₁ < z₂ < H`); la combinación de `soil` y `density` en la tabla 6; que el
Broms sea posible (`3·K_P/FS_p − K_A > 0`); `max_length ≥ min_length`; `b − 2·holgura > 0`; los `id` del catálogo sin
repetir; y en la grilla, `from ≤ to`, `to − from` múltiplo de `step`, como máximo 6 decimales y como máximo 10 000
alternativas en el producto de los dos ejes.

El esquema [`schema/ogw-0.1.schema.json`](../schema/ogw-0.1.schema.json) describe cada campo y cada regla en su
`description`. La validación completa es la del motor.

## 3. Método

**Convenciones.** `H` es la altura de la excavación; `z₁ < z₂ < H` son las profundidades de los anclajes;
`H₁ = z₁`, `H₂ = z₂ − z₁`, `H₃ = H − z₂`. El estrato 1 es el retenido (`γ₁`, `φ′₁`) y el estrato 2 el que queda bajo
el fondo (`γ₂`, `φ′₂`). Las fuerzas son por metro de muro, salvo «por pila» o «por anclaje». Los ángulos del documento
van en grados. Los cálculos no se redondean, salvo los incrementos discretos de [Redondeos y grillas](#35-redondeos-y-grillas).

### 3.1 Presiones y cargas

| Ec. | Expresión | Fuente |
|---|---|---|
| MB-1 | `K_A = tan²(45° − φ′/2)`, `K_P = tan²(45° + φ′/2)` | Rankine |
| MB-2 | `P_ap = 0,65·K_A1·γ₁·H²`; `P_R = 0,5·K_A1·γ₁·H²` | FHWA-IF-99-015 §5.2.4 |
| MB-3 | `p_e = P_ap / (H − H₁/3 − H₃/3)` | FHWA fig. 24b |
| MB-4 | Diagrama del suelo: de 0 en `z = 0` sube linealmente a `p_e` en `z_a = 2H₁/3`; es constante hasta `z_b = H − 2H₃/3`; baja linealmente a 0 en `z = H` | FHWA fig. 24b |
| MB-5 | Sobrecarga uniforme: `p_s = K_A1·q_s`, constante en toda la altura; `p(z)` es el diagrama del suelo más `p_s` | FHWA ap. A, fig. A-2 |
| MB-6 | `T_H1 = ∫₀^{m₁} p dz`, `T_H2 = ∫_{m₁}^{m₂} p dz`, `R = ∫_{m₂}^{H} p dz`, con `m₁ = (z₁ + z₂)/2` y `m₂ = (z₂ + H)/2`. La integral es exacta por tramos (los quiebres `z_a` y `z_b` que caen dentro del intervalo) | FHWA fig. 34 |
| MB-7 | `M₁ = (13/54)·p_e·H₁² + p_s·H₁²/2` (es `∫₀^{z₁} p(z)·(z₁ − z) dz`) | FHWA fig. 34 y ap. A |
| MB-8 | `M₂₃ = (p_e + p_s)·L²/10`, con `L = máx(H₂, H₃)`; `M_máx = máx(M₁, M₂₃)`; `governs = "m1"` si `M₁ > M₂₃`, si no `"m23"` | FHWA fig. 34 |
| MB-9 | Por anclaje: `DL_i = T_Hi·s/cos θ`; `V_i = DL_i·sin θ` | FHWA §5.3.3 |

### 3.2 Anclajes

| Ec. | Expresión | Fuente |
|---|---|---|
| MB-10 | Plano crítico desde el pie de la excavación, a `α = 45° + φ′₁/2` de la horizontal | FHWA §5.3.2 |
| MB-11 | Largo del anclaje hasta el plano: `L_cr = (H − z)·cos α / sin(α + θ)` | Geometría (esta documentación) |
| MB-12 | Margen normal al plano: `χ = máx(1,5 m; H/5)` con `margin: "auto"`, o el número del documento | FHWA §5.3.4 y fig. A-3 |
| MB-13 | `L_f,geom = [(H − z)·cos α + χ] / sin(α + θ)`; `L_f = máx(L_f,mín; L_f,geom)` | FHWA §5.3.4 |
| MB-14 | `L_b,req = DL·FS_b / q_u`; `L_b = máx(L_b,mín; ceil_step(L_b,req; Δ_b))`. Inviable (`bond_exceeds_max`) si `máx(L_b1, L_b2) > L_b,máx + 1e-9` | FHWA §5.3.6 y tabla 6 |
| MB-15 | Recubrimiento del centro del bulbo superior. Con `θ > 0`: `L_f1 ← máx(L_f1; (c_mín − z₁)/sin θ − L_b1/2)` y después `c = z₁ + (L_f1 + L_b1/2)·sin θ`. Con `θ = 0`: `c = z₁`, sin corrección (extensión del dominio de la fórmula). Inviable (`cover_below_min`) si `c < c_mín − 1e-9` | FHWA §5.3.7 |
| MB-16 | Torones por anclaje: `n = ceil_count(DL / (0,6·SMTS))`. Con barra no se calcula (`null`) | FHWA §5.3.8 |

La corrección de MB-15 alarga el tramo libre de la fila 1 y no el bulbo; se aplica después de MB-13. El informe dice
qué fijó `L_f,i` en `unbonded_governs`: `"cover"` si MB-15 lo alargó (solo la fila 1); `"minimum"` si `L_f,mín > L_f,geom`;
si no, `"geometry"`.

**Transferencia de la tabla 6** (FHWA-IF-99-015, §5.3.6): transferencia última en kN/m para anclajes rectos de diámetro
pequeño inyectados por gravedad, en suelo, con el N del SPT corregido por sobrecarga.

| `soil` | `density` (rango de N) | kN/m |
|---|---|---:|
| `sand_and_gravel` | `loose` (4–10) / `medium_dense` (11–30) / `dense` (31–50) | 145 / 220 / 290 |
| `sand` | `loose` / `medium_dense` / `dense` | 100 / 145 / 190 |
| `sand_and_silt` | `loose` / `medium_dense` / `dense` | 70 / 100 / 130 |
| `silt_clay_low_plasticity` | `stiff` (10–20) / `hard` (21–40) | 30 / 60 |

Cualquier otra combinación es un error. Con `spt_n` fuera del rango de la fila, el motor avisa
(`bond_density_mismatch`).

### 3.3 Pilas

| Ec. | Expresión | Fuente |
|---|---|---|
| MB-17 | `M_pila = M_máx·s`; `S_req = 1000·M_pila/(r·f_y)` en cm³ (`M` en kN·m, `f_y` en MPa) | FHWA §5.4.1 |
| MB-18 | Perfil: el primero del catálogo ordenado por `S_x` creciente con `S_x ≥ S_req` y diagonal `√(d² + b_f²) ≤ (b − 2·holgura)·1000` mm. Si no hay ninguno, inviable (`no_profile`) | FHWA ap. A; catálogo AISC (véase abajo) |
| MB-19 | Broms con activo: `A = (b·γ₂/2)·(3·K_P2/FS_p − K_A2)`, `B = b·K_A2·(γ₁·H + q)`, `D_mín = [B + √(B² + 4·A·R·s)] / (2A)` | FHWA §5.5.2.1 y §5.5.3 |
| MB-20 | Broms sin activo: `D_mín = √[FS_p·R·s / (1,5·K_P2·γ₂·b)]` | FHWA §5.5.2.1 (Broms, 1965) |
| MB-21 | `D_adopt = ceil_step(D_mín; Δ_D)`; `FS_D = 1,5·K_P2·γ₂·b·D_adopt² / (R·s + act)`, con `act = b·K_A2·((γ₁·H + q)·D_adopt + γ₂·D_adopt²/2)` si la variante lleva activo y `act = 0` si no | Esta documentación |
| MB-22 | Inviable (`spacing_below_3b`) si `s < 3b − 1e-9` | FHWA §5.5.2.1 |

`b` es `wall.shaft_diameter` y `q` es `ground.surcharge`. Con activo, la sobrecarga entra en el activo bajo el fondo
como tensión vertical sobre el trasdós (`γ₁·H + q`). MB-20 no tiene activo y no cambia. `embedment_min`
es el `D_mín` de la variante del documento; `embedment_min_without_active` es siempre el de MB-20.

El catálogo integrado son cinco perfiles W de AISC Shapes Database v16.0 (W16x26, W14x30, W16x31, W18x35 y W18x40), con
`S_x`, `d` y `b_f` en pulgadas convertidas a cm³ y mm. Un catálogo propio del documento se recorre en el orden en que
llega; el motor ordena por `S_x` creciente con un orden estable.

### 3.4 Barrido y comparación

- **MB-23, objetivo** de cada alternativa viable: `N·(H + D + L_f1 + L_b1 + L_f2 + L_b2)`, con `D = D_mín`
  (`embedment: "minimum"`, por omisión) o `D = D_adopt` (`"adopted"`), y `N = ceil_count(L_muro/s)` (`count: "ceil"`,
  por omisión) o `N = L_muro/s` (`"linear"`). Hay `2N` anclajes. Una alternativa inviable tiene objetivo `null`.
- **Viabilidad.** Inviable si falla MB-14, MB-15, MB-18 o MB-22. Los códigos van en `reasons`, en este orden:
  `bond_exceeds_max`, `cover_below_min`, `no_profile`, `spacing_below_3b`.
- **Orden.** Las alternativas se recorren con `s` exterior y `θ` interior, ambos crecientes.
- **Óptimo.** La viable de menor objetivo. Desempate: menor `s` y luego menor `θ`.
- **MB-24, empate cercano.** `gap_ratio = (obj₂ − obj₁)/obj₁` entre la segunda y la primera del ranking. Si
  `gap_ratio < 0,005`, aviso `optimum_near_tie`, y `near_tie` lista todas las viables con `obj ≤ obj₁·1,005`.
- **MB-25, sensibilidad al redondeo del bulbo.** El barrido se repite con `L_b = máx(L_b,mín; L_b,req)`, sin `ceil_step`,
  y el informe dice si el óptimo cambia (`optimum_changes`).
- **Comparación.** `savings` = objetivo del diseño del documento menos el del óptimo; `savings_ratio` = `savings` dividido
  por el objetivo del diseño del documento. Es `null` si alguno de los dos es inviable.

### 3.5 Redondeos y grillas

- `ceil_step(v; Δ) = ⌈v/Δ − 1e-9⌉·Δ`. Así 12,0 con paso 0,5 queda en 12,0.
- `ceil_count(v) = ⌈v − 1e-12⌉`, para pilas y torones.
- **Grilla** `{from, to, step}`: sea `d` el menor entero de 0 a 6 tal que `from·10^d`, `to·10^d` y `step·10^d` distan de
  un entero en a lo más `1e-9·máx(1; |x·10^d|)`; si no existe, error. Con `F`, `T` y `P` esos enteros, `T − F` debe ser
  múltiplo de `P`, y los valores son `(F + k·P)/10^d` para `k = 0 … (T − F)/P`. Así cada valor es el `f64` más cercano
  al decimal de la grilla (`2,6` sale como `26/10`). Error si `from > to`, si `step ≤ 0` o si hay más de 10 000 alternativas.

### 3.6 Supuestos del informe

`assumptions` trae las trece entradas siguientes, en este orden. `kind` es `given` (dato del documento), `method`
(método de cálculo) o `reference` (tabla o catálogo).

| `id` | `kind` | Fuente o valor |
|---|---|---|
| `apparent_pressure` | método | FHWA §5.2.4 y fig. 24b (`0,65·K_A·γ·H²`) |
| `tributary_loads` | método | FHWA fig. 34 (`m₁`, `m₂`) |
| `surcharge` | dato | FHWA ap. A, fig. A-2 |
| `critical_plane` | método | `α` en grados, FHWA §5.3.2 |
| `unbonded_margin` | método (`"auto"`) o dato | FHWA §5.3.4 y fig. A-3 |
| `bond_transfer` | dato, o referencia | tabla 6 de FHWA con suelo, densidad y justificación del documento |
| `bond_factor_of_safety` | dato | `FS_b` |
| `tendon_capacity` | método | `0,6·SMTS`, FHWA §5.3.8 (no aplica con barra) |
| `allowable_bending` | método | `r·f_y`, FHWA §5.4.1 |
| `profile_catalog` | referencia | AISC Shapes Database v16.0, o «catálogo del documento» |
| `embedment` | método | `broms_with_active` o `broms_without_active`; FHWA §5.5.2.1 y §5.5.3 |
| `embedment_factor_of_safety` | dato | `FS_p` |
| `objective` | método | `minimum/ceil` o la combinación que use el documento (MB-23) |

## 4. Avisos

Los avisos van en `warnings`, en este orden cuando aparecen. Ninguno detiene el cálculo.

| `code` | Cuándo | `path` |
|---|---|---|
| `structural_checks_not_covered` | Siempre (véase [Alcance](#1-alcance)). Es el primero. | `""` |
| `optimum_near_tie` | La segunda alternativa queda a menos de 0,5 % del óptimo (MB-24). El mensaje da la brecha y los dos pares `s`, `θ`. | `optimization` |
| `inclination_below_10` | `anchors.inclination < 10`, o la grilla de `θ` empieza por debajo de 10°. Con inyección por gravedad no es habitual (FHWA §5.3.6). Un aviso por cada campo que lo provoca. | `anchors.inclination` o `optimization.inclination.from` |
| `bond_density_mismatch` | Hay `spt_n` y no cae en el rango de la fila de la tabla 6. | `anchors.bond.ultimate_transfer.spt_n` |
| `embedment_governed_by_step` | En el diseño del documento, `D_adopt − D_mín ≥ 0,5·Δ_D`: el paso de redondeo, no la geometría, fija la ficha. | `pile.embedment.length_step` |

Ejemplo de un aviso sobre el ejemplo de la sección 6: una inclinación de 8° en el documento dispara
`inclination_below_10`, y un N del SPT de 8 en la fila de arena y grava de densidad media (rango 11–30) dispara
`bond_density_mismatch`.

<!-- ogw-fragmento base=fhwa-ejemplo-1 ruta=anchors.inclination esperado=ok esquema=acepta avisos=inclination_below_10 -->
```json
8.0
```

<!-- ogw-fragmento base=fhwa-ejemplo-1 ruta=anchors.bond.ultimate_transfer esperado=ok esquema=acepta avisos=bond_density_mismatch -->
```json
{"table": "fhwa_table_6", "soil": "sand_and_gravel", "density": "medium_dense", "spt_n": 8}
```

El mismo N escrito con punto decimal (`8.0`) da el mismo informe. Una fracción no es un N del SPT y sale como error:

<!-- ogw-fragmento base=fhwa-ejemplo-1 ruta=anchors.bond.ultimate_transfer esperado=ok esquema=acepta avisos=bond_density_mismatch -->
```json
{"table": "fhwa_table_6", "soil": "sand_and_gravel", "density": "medium_dense", "spt_n": 8.0}
```

<!-- ogw-fragmento base=fhwa-ejemplo-1 ruta=anchors.bond.ultimate_transfer esperado=error:debe~ser~un~número~entero esquema=rechaza -->
```json
{"table": "fhwa_table_6", "soil": "sand_and_gravel", "density": "medium_dense", "spt_n": 8.5}
```

## 5. Errores

`WallError` tiene dos variantes. Su texto (`Display`) va en español y empieza por el código:

- `InvalidDocument: <ruta>: <mensaje>`; sin ruta, `InvalidDocument: <mensaje>`.
- `Json: el texto no es un JSON válido: <detalle>`.

El orden de validación es: JSON válido; la raíz es un objeto; `format`; `version`; `units`; `wall.type`; el esquema por
secciones (una sección de primer nivel por vez, para que la ruta sea la sección); y, por último, las reglas de la
tabla siguiente, en su orden. Una ruta vacía (`""`) es la raíz.

| Regla | `path` | Mensaje |
|---|---|---|
| Raíz no es objeto | `""` | `el documento debe ser un objeto JSON` |
| `meta.id` o `meta.title` vacíos | `meta.id` o `meta.title` | `no puede estar vacío` |
| `format` | `format` | `se esperaba "opengeoslide-wall"` |
| `version` | `version` | `versión no admitida: "<v>"; este motor lee la 0.1` |
| `units` | `units` | `solo se admite "SI"` |
| `wall.type` | `wall.type` | `tipo de muro no admitido: "<t>"` |
| Esquema (campo desconocido, tipo, falta un campo, arreglo en lugar de objeto) | sección de primer nivel, o `""` | `el documento no coincide con el esquema: <detalle>` |
| Número positivo | ruta del campo | `debe ser mayor que 0` |
| Número no negativo | ruta del campo | `debe ser mayor o igual que 0` |
| `friction_angle` | ruta del campo | `debe estar entre 0 y 50 grados, sin incluirlos` |
| `cohesion` | ruta del campo | `solo se admite 0 en la versión 0.1 (arena sin cohesión)` |
| `ground.water` | `ground.water` | `solo se admite "none" en la versión 0.1` |
| Número de filas | `anchors.rows` | `se requieren exactamente 2 filas de anclajes (hay <n>)` |
| Profundidades | `anchors.rows[0].depth` si `z₁ ≤ 0` o `z₁ ≥ z₂`; `anchors.rows[1].depth` si `z₂ ≥ H` | `las profundidades deben cumplir 0 < z₁ < z₂ < H` |
| `anchors.inclination` y la grilla de `θ` | ruta del campo | `debe estar entre 0 y 45 grados` |
| `strand_smts` ausente con torón | `anchors.tendon.strand_smts` | `es obligatorio con type "strand"` |
| `strand_smts` con barra | `anchors.tendon.strand_smts` | `no corresponde con type "bar"` |
| Combinación de la tabla 6 | `anchors.bond.ultimate_transfer` | `combinación no válida de la tabla 6 de FHWA: soil "<s>" con density "<d>"` |
| `spt_n` con fracción (`8.5`) | `anchors.bond.ultimate_transfer.spt_n` | `debe ser un número entero, con parte decimal nula y dentro del rango de 64 bits` |
| `max_length` menor que `min_length` | `anchors.bond.max_length` | `debe ser mayor o igual que min_length` |
| `allowable_ratio` | `pile.allowable_ratio` | `debe ser mayor que 0 y como máximo 1` |
| Holgura | `pile.radial_clearance` | `la holgura deja sin espacio útil la perforación (b − 2·holgura ≤ 0)` |
| Catálogo propio | `pile.catalog` | `el catálogo debe tener al menos un perfil` o `id repetido: "<id>"` |
| Broms imposible | `pile.embedment.factor_of_safety` | `con este factor de seguridad el pasivo reducido no supera al activo (3·K_P/FS ≤ K_A): no hay empotramiento finito` |
| Grilla | `optimization.spacing` o `optimization.inclination` | `from debe ser menor o igual que to`, `step debe ser mayor que 0`, `la grilla admite como máximo 6 decimales`, `to − from debe ser múltiplo de step` o `la grilla tiene más de 10000 alternativas` |
| Resultado no finito | ruta del campo del informe | `resultado no finito; revise los datos del documento` |

Los casos de [`verification/tools/test_schema_wall.py`](../verification/tools/test_schema_wall.py) ejercen una parte de
estas reglas, con el mismo `path` y el mismo mensaje en el motor. Las que el esquema no expresa están en la lista de
[Formato](#2-formato). Ejemplos sobre el documento de la sección 6:

<!-- ogw-fragmento base=fhwa-ejemplo-1 ruta=anchors.rows esperado=error:se~requieren~exactamente~2~filas~de~anclajes esquema=rechaza -->
```json
[{"depth": 2.5}, {"depth": 4.0}, {"depth": 6.25}]
```

<!-- ogw-fragmento base=fhwa-ejemplo-1 ruta=anchors.inclination esperado=error:debe~estar~entre~0~y~45~grados esquema=rechaza -->
```json
50.0
```

<!-- ogw-fragmento base=fhwa-ejemplo-1 ruta=anchors.bond.ultimate_transfer esperado=error:combinación~no~válida~de~la~tabla~6 esquema=acepta -->
```json
{"table": "fhwa_table_6", "soil": "sand", "density": "stiff"}
```

<!-- ogw-fragmento base=fhwa-ejemplo-1 ruta=pile.embedment.factor_of_safety esperado=error:no~hay~empotramiento~finito esquema=acepta -->
```json
100.0
```

## 6. Ejemplo: FHWA-IF-99-015, apéndice A, ejemplo de diseño 1

El ejemplo es el de FHWA-IF-99-015 (GEC 4), apéndice A, ejemplo de diseño 1: muro de 10 m con dos filas de anclajes a
2,5 m y 6,25 m, en arena con `γ = 18 kN/m³`, `φ′ = 33°` arriba y `φ′ = 39°` bajo el fondo, sobrecarga de 11 kPa y
`b = 0,6 m`. El diseño inicial es `s = 2,5 m` y `θ = 15°`, con `q_u = 100 kN/m`, `FS_b = 2` y torones de 260,7 kN.
El barrido busca `s` entre 2,0 y 3,6 m y `θ` entre 10° y 30°.

<!-- ogw-ejemplo nombre=fhwa-ejemplo-1 avisos=embedment_governed_by_step cifras=pressure.pe:43.57,pressure.ps:3.243,loads.th.0:168.49,loads.th.1:172.14,loads.reaction:36.71,loads.m1:75.69,loads.m23:65.83,design.design_load.0:436.09,design.design_load.1:445.53,design.bond_required.1:8.91,design.section_modulus_required:997.2,design.unbonded_geometric.0:5.737,design.unbonded_geometric.1:3.897,design.margin:2.0,design.strands.0:3,design.strands.1:3,optimization.optimum.spacing:2.8,optimization.optimum.inclination:15.0,optimization.optimum.objective:1513.31,optimization.feasible:25,optimization.runner_up_gap.relative:0.0186,design.objective:1598.24,optimization.comparison.savings:84.92 -->
```json
{
  "format": "opengeoslide-wall",
  "version": "0.1",
  "meta": {
    "id": "fhwa-ejemplo-1",
    "title": "FHWA-IF-99-015, apéndice A, ejemplo de diseño 1"
  },
  "units": "SI",
  "wall": {
    "type": "soldier_pile_lagging",
    "height": 10.0,
    "shaft_diameter": 0.6,
    "length": 100.0
  },
  "ground": {
    "retained": {
      "unit_weight": 18.0,
      "friction_angle": 33.0,
      "cohesion": 0.0
    },
    "below_subgrade": {
      "unit_weight": 18.0,
      "friction_angle": 39.0,
      "cohesion": 0.0
    },
    "surcharge": 11.0,
    "water": "none"
  },
  "anchors": {
    "rows": [
      {
        "depth": 2.5
      },
      {
        "depth": 6.25
      }
    ],
    "inclination": 15.0,
    "spacing": 2.5,
    "tendon": {
      "type": "strand",
      "strand_smts": 260.7
    },
    "bond": {
      "ultimate_transfer": 100.0,
      "factor_of_safety": 2.0,
      "min_length": 4.5,
      "max_length": 12.0,
      "length_step": 0.5
    },
    "unbonded": {
      "min_length": 4.5,
      "margin": "auto"
    },
    "min_cover": 4.5
  },
  "pile": {
    "steel_yield": 345.0,
    "allowable_ratio": 0.55,
    "catalog": "builtin_w_shapes",
    "radial_clearance": 0.05,
    "embedment": {
      "method": "broms",
      "active_pressure": true,
      "factor_of_safety": 1.5,
      "length_step": 0.5
    }
  },
  "optimization": {
    "spacing": {
      "from": 2.0,
      "to": 3.6,
      "step": 0.2
    },
    "inclination": {
      "from": 10.0,
      "to": 30.0,
      "step": 5.0
    },
    "objective": {
      "embedment": "minimum",
      "count": "ceil"
    }
  }
}
```

**Cifras publicadas frente a calculadas.** Las calculadas salen de `ogs wall` con el documento de este ejemplo,
redondeadas como se muestran. La diferencia relativa es `(calculado − publicado)/publicado`. La tolerancia es la de la
prueba O1 para cada cifra. El ejemplo redondea `T_H` y `M` antes de seguir, por eso `DL` y `S_req` admiten 0,5 % y 1 %.
La última fila no es una salida del informe: es la fórmula de MB-16 con los torones del ejemplo.

| Magnitud | Publicado | Calculado | Dif. relativa | Tolerancia | Dentro |
|---|---:|---:|---:|---:|:---:|
| `p_e` (kPa) | 43,6 | 43,57 | −0,07 % | 0,5 % | sí |
| `p_s` (kPa) | 3,2 | 3,243 | +1,34 % | 3,0 % | sí |
| `T_H1` (kN/m) | 168 | 168,49 | +0,29 % | 0,5 % | sí |
| `T_H2` (kN/m) | 172 | 172,14 | +0,08 % | 0,5 % | sí |
| `R` (kN/m) | 37 | 36,71 | −0,77 % | 2,0 % | sí |
| `M₁` (kN·m/m) | 76 | 75,69 | −0,41 % | 1,0 % | sí |
| `M₂₃` (kN·m/m) | 66 | 65,83 | −0,26 % | 1,0 % | sí |
| `DL₁` (kN) | 435 | 436,09 | +0,25 % | 0,5 % | sí |
| `DL₂` (kN) | 445 | 445,53 | +0,12 % | 0,5 % | sí |
| Longitud del bulbo requerida, la mayor (m) | 8,9 | 8,91 | +0,12 % | 1,0 % | sí |
| `S_req` con `f_y` = 345 MPa (cm³; publicado 0,001001 m³) | 1001 | 997,2 | −0,38 % | 1,0 % | sí |
| `S_req` con `f_y` = 248 MPa (cm³; publicado 0,001393 m³) | 1393 | 1387,2 | −0,41 % | 1,0 % | sí |
| Largo libre geométrico, fila 1 (m) | 5,7 | 5,737 | +0,65 % | 1,0 % | sí |
| Largo libre geométrico, fila 2 (m) | 3,9 | 3,897 | −0,08 % | 1,0 % | sí |
| Carga admisible de 3 torones de 260,7 kN (kN; 0,6·3·SMTS) | 469 | 469,3 | +0,06 % | 0,2 % | sí |

**El empotramiento no se compara.** El ejemplo fija 2,0 m con otro método (Wang-Reese). El motor usa Broms con el
`φ′₂ = 39°` del documento, así que el `D_mín` del motor (1,719 m, con la sobrecarga de 11 kPa en el activo) no tiene cifra
publicada con la que comparar. Por la misma razón, la ficha `D_adopt` de 2,0 m con paso de 0,5 m dispara el aviso
`embedment_governed_by_step`: la diferencia entre `D_adopt` y `D_mín` (0,28 m) es al menos la mitad del paso (0,25 m).

**Barrido del mismo ejemplo.** Con `optimization` del documento hay 45 alternativas, de las cuales 25 son viables. El
óptimo es `s = 2,8 m` y `θ = 15°`, con objetivo 1513,31; el diseño del documento (`s = 2,5 m`, `θ = 15°`) vale 1598,24.
El ahorro es 84,92, es decir 5,31 % del objetivo del diseño del documento. La segunda alternativa (`s = 2,8 m`,
`θ = 10°`) queda a 1,86 % del óptimo, por encima del 0,5 % del aviso de empate, así que no hay `optimum_near_tie`. Al
redondear el bulbo sin `ceil_step` (MB-25), el óptimo no cambia (`sensitivity.optimum_changes = false`).

**Diseño con 248 MPa.** La cifra publicada `S_req` de 0,001393 m³ corresponde a un acero de 248 MPa. Con ese `f_y` el
módulo requerido es 1387,2 cm³ y ningún perfil del catálogo integrado lo alcanza (el mayor, W18x40, da 1120,9 cm³): el
diseño resulta inviable por `no_profile`.

<!-- ogw-fragmento base=fhwa-ejemplo-1 ruta=pile.steel_yield esperado=ok esquema=acepta cifras=design.section_modulus_required:1387.2 -->
```json
248.0
```

## 7. Verificación

Las pruebas son del crate, de los oráculos de [`verification/wall/`](../verification/wall/README.md) y de este
documento. Se corren con los comandos al final.

- **O1, publicado.** FHWA-IF-99-015, apéndice A, ejemplo de diseño 1: presiones, cargas, largos libres, requisito de
  bulbo, módulo de sección y capacidad de los torones, con las tolerancias de la tabla de la sección 6. Lo comprueban
  las pruebas `crates/ogs-wall/tests/mb_*.rs` que citan FHWA, y las cifras calculadas de la tabla las comprueba
  `docs/tools/validar_ejemplos_muro.py` (marcadores `cifras=`).
- **O4, regresión entre implementaciones.** Caso sintético `sintetico_s1` (datos inventados, sin relación con obra
  alguna): 45 alternativas comparadas campo por campo con el oráculo público (`verification/wall/oraculo.py`, fixture
  `crates/ogs-wall/tests/data/oraculo_mb.json`), con tolerancia relativa de `1e-9`. Cifras del caso: `T_H1 = 116,70`;
  `T_H2 = 124,79`; `R = 25,95`; `M₁ = 34,58`; `M₂₃ = 42,00`; `D_mín = 1,4967` con activo y `1,1609` sin activo; perfil
  W16x26; objetivo del diseño 1551,01. El barrido tiene 36 alternativas viables de 45 (las nueve inviables lo son por
  `bond_exceeds_max`); el óptimo es `s = 3,4 m` y `θ = 15°` con 1264,45; la segunda, `s = 3,2 m` y `θ = 20°`, con
  1322,83 (brecha 4,62 %, sin aviso de empate).
- **O5, propiedades.** `T_H1 + T_H2 + R = P_ap + p_s·H` (`1e-12`); `P_ap = 1,3·P_R`; presión no negativa en 200 puntos y
  continua en `z_a` y `z_b`; el residuo de MB-19 en `D_mín` es nulo (`1e-9` relativo a `R·s`); `D_mín` crece con `s`;
  la carga de diseño es proporcional a `s`; la grilla no tiene duplicados e incluye los extremos; dos corridas dan la
  misma cadena. Las pruebas están en `crates/ogs-wall/tests/mb_*.rs`.
- **Regresión privada contra una segunda implementación, fuera del repositorio.** Sus datos no se versionan ni se
  nombran. La prueba es `crates/ogs-wall/tests/mb_private.rs`, marcada `#[ignore]`: solo corre con la variable
  `OGS_MB_PRIVADO` definida.

**Comandos.** Desde la raíz del repositorio, con el binario compilado (`cargo build --release -p ogs-cli`):

```text
cargo test -p ogs-wall --release
OGS_BIN=target/release/ogs env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with jsonschema --with pytest python -m pytest -q -p no:cacheprovider verification/tools/test_schema_wall.py
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with jsonschema python docs/tools/validar_ejemplos_muro.py --ogs target/release/ogs
```
