# Muros anclados (`.ogw.json` v0.1 y v0.3)

Esta guía tiene dos partes, cada una con sus secciones numeradas:

- [**Parte I · Muro berlinés anclado (v0.1)**](#parte-i--muro-berlinés-anclado-v01): dos filas de anclajes en arena, con
  pilas de perfil W y barrido de alternativas (secciones 1 a 7).
- [**Parte II · Muro continuo anclado (v0.3)**](#parte-ii--muro-continuo-anclado-v03): pilotes secantes, muro pantalla o
  tablestaca, con N filas de anclajes, N estratos, napa, sobrecarga y revisión del fondo (secciones II.1 a II.10).

Los otros tipos de muro del formato 0.2 (muro en voladizo, empuje sísmico y tablestaca) están en
[`empujes-y-muros.md`](empujes-y-muros.md).

# Parte I · Muro berlinés anclado (v0.1)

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

# Parte II · Muro continuo anclado (v0.3)

Un muro continuo (pilotes secantes, muro pantalla o tablestaca) con una o más filas de anclajes, en un terreno de uno o
más estratos, con napa y sobrecarga. El documento `.ogw.json` con `"version": "0.3"` y `wall.type: "anchored_wall"`
describe el muro. `ogs wall` (CLI), `ogs_wall::design_json` (crate `ogs-wall`), `opengeoslide.wall_design` (Python) y la
herramienta web de muros calculan las presiones por componente, las cargas de los anclajes, el diseño de cada fila, la
viga continua, la sección y, si el documento lo pide, el fondo de la excavación.

- Esquema: [`schema/ogw-0.3.schema.json`](../schema/ogw-0.3.schema.json).
- Ejemplos públicos: [`examples/muro-continuo-anclado.ogw.json`](../examples/muro-continuo-anclado.ogw.json) (FHWA-IF-99-015,
  apéndice A, ejemplo de diseño 1, escrito como 0.3) y los seis casos publicados de
  [`crates/ogs-wall/tests/data/mb3e_*.ogw.json`](../crates/ogs-wall/tests/data/).
- Contrato: [`briefs/11_CONTRATOS_MB3.md`](../briefs/11_CONTRATOS_MB3.md) (decisiones D-MB3-1 a D-MB3-13 y enmiendas
  MB3-E1 a MB3-E9 y MB3-E11). Las referencias `GEC 4` son FHWA-IF-99-015, *Ground Anchors and Anchored Systems*.
- Validador de los ejemplos de esta parte: [`docs/tools/validar_ejemplos_muro.py`](tools/validar_ejemplos_muro.py), el
  mismo de la Parte I.

La numeración de esta parte es `II.n`; las ecuaciones se llaman `MB3-n` (las de la Parte I son `MB-n`).

## II.1 Alcance

**Calcula**, para un muro vertical con terreno horizontal y agua hidrostática sin flujo:

- las presiones sobre el muro por componente (tierra con la envolvente aparente, sobrecarga y agua neta) y su suma, con
  los estratos que cruza cada una (`pressure`);
- las cargas de cada fila y del sello por áreas tributarias (las **cargas de diseño**) y por el método de la rótula
  (un **contraste**) (`loads`);
- el diseño de cada fila (`rows`): carga de diseño, tramo libre, bulbo por estrato, recubrimiento, torones y si la fila
  se puede construir (`feasible`);
- la viga continua sobre apoyos rígidos, los momentos de contraste, el momento de diseño y el cortante máximo (`wall`);
- con `structure`, la sección: módulo resistente requerido y, con pilotes secantes, el perfil del catálogo;
- con `basal`, el factor de seguridad del fondo por levantamiento (Das y Chang, Terzaghi o Bjerrum y Eide).

**Admite**: sistema SI; `wall.construction` `"secant_pile"`, `"diaphragm"` o `"sheet_pile"`; al menos un estrato, sin
cohesión (`cohesion = 0`); sin napa o con una napa hidrostática sin flujo (`ground.water`); sobrecarga uniforme con un
coeficiente K elegido; al menos una fila de anclajes.

**No calcula.** Cada límite sale en el informe como un aviso (véase [II.5](#ii5-avisos)):

- **El empotramiento.** `wall.embedment` es `none` o `given` (un largo dado, que el puente al talud usa tal cual) y en
  los dos casos el motor no lo verifica (`embedment_not_checked`). No hay Broms ni equilibrio de empotramiento en los
  muros continuos.
- **La estabilidad global.** La envolvente aparente no vale si la superficie crítica de falla pasa bajo el sello (GEC 4,
  p. 60), así que el informe lo dice siempre (`stability_below_subgrade_not_checked`). La estabilidad global se revisa
  con el puente al talud de la web ([II.9](#ii9-el-puente-al-talud-y-el-cortante-requerido)); `basal` cubre solo el
  levantamiento del fondo.
- **Lo que el aviso `structural_checks_not_covered` enumera**: el corte de la sección, las etapas constructivas, el
  pandeo, las deformaciones y el sismo. Con un muro pantalla (`diaphragm`) tampoco se diseña la sección: el informe da el
  momento y el cortante por metro. Tampoco se dimensiona el entablado, la placa ni la cabeza de los anclajes, ni se
  revisan la corrosión, los ensayos de carga o la vida útil de los anclajes.
- **Fuera de la 0.3**: el barrido de alternativas (`optimization`), el empotramiento por equilibrio (`free_earth`,
  `rock_socket`), la cohesión distinta de 0, el agua con flujo, el informe PDF y la figura de la viga (M y V) en la web.
  Un campo que la 0.3 no admite es un error con su ruta, nunca se ignora.

**Uso**

```text
ogs wall ejemplo.ogw.json          # informe JSON en stdout
ogs wall ejemplo.ogw.json --csv    # una fila por anclaje y el sello, RFC 4180 (CRLF)
```

Con éxito sale con código 0. Un documento no válido sale con código 2 y escribe en stderr
`ogs: InvalidDocument: <ruta>: <mensaje>` (véase [II.6](#ii6-errores)). La 0.3 lee también todos los tipos de la 0.1 y la
0.2 con el mismo informe, byte a byte; el tipo `anchored_wall` exige `"version": "0.3"`.

## II.2 Formato

Unidades SI: m, kN, kN/m³, kPa, MPa; los ángulos en grados. La profundidad `z` se mide desde el coronamiento, positiva
hacia abajo, y `H` es `wall.height`. Los objetos rechazan campos desconocidos y los arreglos en lugar de objetos. Un
`null` no es «ausente»: el esquema lo rechaza y el motor lo rechaza en la mayoría de los campos (por ejemplo,
`ground.surcharge: null`). Los campos con letra son los de las ecuaciones de [II.3](#ii3-método).

### II.2.1 Documento y muro

| Campo | Tipo y unidad | Obligatorio / por omisión | Regla |
|---|---|---|---|
| `format` | `"opengeoslide-wall"` | obligatorio | |
| `version` | `"0.3"` | obligatorio | `anchored_wall` solo existe con la 0.3 |
| `units` | `"SI"` | obligatorio | |
| `meta` | `{ id, title, notes? }`, textos | obligatorio | `id` y `title` no vacíos |
| `wall.type` | `"anchored_wall"` | obligatorio | define el resto del documento |
| `wall.construction` | `"secant_pile"`, `"diaphragm"` o `"sheet_pile"` | obligatorio | los tres son muros continuos; el berlinés es el `soldier_pile_lagging` de la 0.1 |
| `wall.height` | m (`H`) | obligatorio | `> 0` |
| `wall.profile_spacing` | m (`a`, distancia entre pilotes armados) | obligatorio con `secant_pile`; prohibido con los otros dos | `> 0` |
| `wall.embedment` | `{ method, depth? }` | `{ "method": "none" }` | `method` `"none"` o `"given"`; el motor no lo verifica. Un número suelto es un error (`debe ser un objeto`) |
| `wall.embedment.depth` | m (`D`, largo del muro bajo el sello) | obligatorio con `"given"`; prohibido con `"none"` | `≥ 0`; solo lo usa el puente al talud |
| `wall.shear_capacity` | kN por metro de muro | opcional | `> 0`; el motor lo valida y no lo usa: es la capacidad de corte del muro en el talud global del puente |

### II.2.2 Terreno, agua y sobrecarga

| Campo | Tipo y unidad | Obligatorio / por omisión | Regla |
|---|---|---|---|
| `ground.strata` | arreglo de estratos, de arriba abajo | obligatorio | al menos 1; el último sigue hasta el infinito |
| `strata[].name` | texto | `"estrato <i+1>"` | no vacío |
| `strata[].top_depth` | m | obligatorio | `≥ 0`; el primero es 0 y los siguientes van en orden estrictamente creciente (motor) |
| `strata[].unit_weight` | kN/m³ (`γ`) | obligatorio | `> 0` |
| `strata[].unit_weight_sat` | kN/m³ (`γ_sat`) | obligatorio si la napa cruza el estrato dentro de `[0, H]`; si no, opcional y sin uso | `> γw` (motor); `> 0` sin napa |
| `strata[].friction_angle` | ° (`φ′`) | obligatorio | `0 < φ′ < 50` |
| `strata[].cohesion` | kPa | 0 | solo se admite 0 (el método aparente es para suelos sin cohesión) |
| `strata[].bond_ultimate_transfer` | kN/m (`q_u` del estrato) | opcional; obligatorio en los estratos que cruza un bulbo con `by_stratum` | `≥ 0` |
| `strata[].bond_allowed` | booleano | `true` | si el bulbo puede tomar adherencia en el estrato |
| `strata[].undrained_strength` | kPa (`c_u`) | obligatorio en los estratos que cruza el mecanismo de fondo cuando hay `basal`; si no, opcional | `> 0`; también la usa la resistencia no drenada del puente |
| `ground.water` | `"none"` u objeto | obligatorio | un objeto con flujo se rechaza como campo desconocido |
| `water.table_depth` | m (`z_w`) | obligatorio en el objeto | `≥ 0`; con `z_w ≥ H` no hay agua sobre la altura excavada (aviso `water_table_below_subgrade`) |
| `water.excavation_depth` | m (`z_e`, nivel del agua en la excavación) | `H` (excavación agotada) | `≥ 0`; si `z_w < H`, `z_w ≤ z_e ≤ H`; con `z_w ≥ H` no se usa |
| `water.unit_weight` | kN/m³ (`γw`) | 9,81 | `> 0` |
| `ground.surcharge` | `{ pressure, coefficient? }` | opcional (sin él, `q = 0`) | |
| `surcharge.pressure` | kPa (`q`) | obligatorio en el objeto | `≥ 0` |
| `surcharge.coefficient` | `"ka"`, `"k0"` o número | obligatorio con `pressure > 0`; no tiene valor por omisión | `"ka"`: `K_A` de Rankine de cada estrato; `"k0"`: Jaky, `1 − sen φ′`, de cada estrato; un número `≥ 0` se aplica en toda la altura |

### II.2.3 Anclajes

Cada fila usa su `inclination` y su `spacing`, y si no los trae, los comunes de `anchors`; si faltan las dos cosas, es un
error. `rows[].bond` y `rows[].unbonded` son objetos parciales: cada campo que traen reemplaza al de `anchors.bond` y
`anchors.unbonded`, y los demás se heredan.

| Campo | Tipo y unidad | Obligatorio / por omisión | Regla |
|---|---|---|---|
| `anchors.rows` | arreglo de filas | obligatorio | al menos 1; `0 < z₁ < … < z_N < H` (motor) |
| `rows[].depth` | m (`z_i`, cabeza del anclaje) | obligatorio | `> 0` y `< H` |
| `rows[].inclination`, `anchors.inclination` | ° (`θ`, bajo la horizontal) | la de la fila, si no la común | `0 ≤ θ ≤ 45`; con `θ < 10°`, aviso `anchor_inclination_below_practice` por fila |
| `rows[].spacing`, `anchors.spacing` | m (`s`) | la de la fila, si no la común | `> 0` |
| `anchors.tendon` | `{ type: "strand", strand_smts (kN) }` o `{ type: "bar" }` | obligatorio | `strand_smts > 0`, obligatorio con `strand`, prohibido con `bar` |
| `anchors.bond.ultimate_transfer` | kN/m, o `{ table: "fhwa_table_6", soil, density, spt_n? }` | obligatorio, salvo con `by_stratum: true`, que lo prohíbe | número `> 0`; combinación de la tabla 6 de [II.3.3](#ii33-filas-de-anclajes) (motor); `spt_n` entero `≥ 0`, con o sin punto decimal (`8` u `8.0`); con la tabla 6 y un `spt_n` fuera del rango de la fila, aviso `bond_density_mismatch` |
| `anchors.bond.by_stratum` | booleano | `false` | con `true`, el bulbo suma la adherencia de cada estrato que cruza |
| `anchors.bond.factor_of_safety` | — (`FS_b`) | obligatorio | `> 0` |
| `anchors.bond.min_length`, `max_length`, `length_step` | m (`L_b,mín`, `L_b,máx`, `Δ_b`) | obligatorios | `min > 0`; `max ≥ min` (motor, también con la mezcla de la fila); `step > 0` |
| `anchors.bond.start` | `"plane"` o `"auto"` | `"plane"` | `"auto"` alarga el tramo libre hasta el primer estrato con `bond_allowed` |
| `anchors.bond.justification` | texto | opcional | se copia a `assumptions` (`bond_transfer`, [II.3.7](#ii37-supuestos-del-informe)) |
| `anchors.unbonded` | objeto | opcional | ambos campos tienen omisión |
| `anchors.unbonded.min_length` | m (`L_f,mín`) | 4,5 con torón; 3,0 con barra | `> 0` |
| `anchors.unbonded.margin` | `"auto"` o m (`χ`) | `"auto"` | número `> 0` |
| `anchors.min_cover` | m (`c_mín`) | obligatorio | `≥ 0`; solo rige la fila 1 |
| `anchors.plane_phi` | `"min"`, `"toe"` o ° | `"min"` | número en `(0, 50)`; el `φ′` del plano crítico de [II.3.3](#ii33-filas-de-anclajes) |

### II.2.4 Sección y fondo

| Campo | Tipo y unidad | Obligatorio / por omisión | Regla |
|---|---|---|---|
| `structure` | objeto | opcional (sin él, no hay sección) | |
| `structure.steel_yield` | MPa (`f_y`) | obligatorio en `structure` | `> 0` |
| `structure.allowable_ratio` | — (`r`) | obligatorio en `structure` | `0 < r ≤ 1` |
| `structure.catalog` | `"builtin_w_shapes"` o arreglo de `{ id, section_modulus (cm³), depth (mm), flange_width (mm) }` | `"builtin_w_shapes"` | solo con `secant_pile`; arreglo no vacío, `id` sin repetir (motor), números `> 0` |
| `basal` | objeto | opcional (sin él, no hay bloque `basal`) | |
| `basal.method` | `"das_chang"`, `"terzaghi"` o `"bjerrum_eide"` | obligatorio en `basal` | |
| `basal.width` | m (`B`, ancho de la excavación) | obligatorio en `basal` | `> 0` |
| `basal.length` | m (`L`) | opcional; ausente es una franja infinita | solo con `das_chang`; `L ≥ B` (motor) |
| `basal.nc` | — (`N_c`) | obligatorio con `terzaghi` y `bjerrum_eide`; prohibido con `das_chang` | `0 < N_c ≤ 12` |
| `basal.firm_depth` | m (profundidad `z` del techo del estrato firme) | opcional | `> H` (motor); `T = firm_depth − H` |
| `basal.condition` | `"permanent"` o `"temporary"` | obligatorio en `basal` | fija el FS mínimo: 2,5 o 1,5 (GEC 4, p. 107) |

**Reglas que solo valida el motor.** El esquema no las expresa; el motor las valida con la misma ruta y el mismo
mensaje: el orden creciente de `top_depth` y de las profundidades de las filas; `z_w ≤ z_e ≤ H`; `γ_sat > γw`; la
combinación de `soil` y `density` en la tabla 6; `max_length ≥ min_length`; `L ≥ B` y `firm_depth > H` en `basal`; los
`id` del catálogo sin repetir; y, en el puente, que los estratos que cruza el mecanismo de fondo traigan `c_u`. El esquema
[`schema/ogw-0.3.schema.json`](../schema/ogw-0.3.schema.json) describe cada campo en su `description`.

## II.3 Método

**Convenciones.** `z₁ < … < z_N < H` son las profundidades de las `N` filas; el sello es el apoyo `N + 1`, en `z = H`.
El estrato `i` tiene `γ_i`, `γ_sat,i` y `φ′_i`. Las fuerzas son por metro de muro, salvo «por anclaje» y «por perfil».
Los ángulos van en grados. Los cálculos no se redondean, salvo `ceil_step` y `ceil_count` de la
[sección 3.5 de la Parte I](#35-redondeos-y-grillas). Un diagrama es una lista de tramos lineales `[z₀, p₀, z₁, p₁]`,
con escalones donde cambia el estrato.

### II.3.1 Presiones por componente

| Ec. | Expresión | Fuente |
|---|---|---|
| MB3-1 | `K_A,i = tan²(45° − φ′_i/2)` | Rankine |
| MB3-2 | Tensión vertical efectiva por peso propio: `σ′v(z) = ∫₀^z γ_i dz` sobre la napa y `∫ (γ_sat,i − γw) dz` (es decir, γ′) bajo ella (`z > z_w`) | GEC 4 §5.2.7, p. 60 |
| MB3-3 | `P_R,i = ∫ K_A,i·σ′v dz` sobre la parte del estrato `i` dentro de `[0, H]`; `P_ap = 1,3·Σ P_R,i` | GEC 4 §5.2.7, p. 60 |
| MB3-4 | Trapecio de la fig. 24 con `N` filas: `z_a = 2·z₁/3`, `z_b = H − 2·(H − z_N)/3`, `p_e = P_ap / (H − z₁/3 − (H − z_N)/3)`. La presión sube de 0 en `z = 0` a `p_e` en `z_a`, es constante hasta `z_b` y baja a 0 en `z = H` | GEC 4 fig. 24, p. 51 |
| MB3-5 | Sobrecarga: `p_s,i = K_i·q`, constante en cada estrato (escalón en cada contacto), con `K_i = K_A,i` (`"ka"`), `1 − sen φ′_i` (`"k0"`) o el número del documento en toda la altura. `p_s` del informe es el mayor `K_i·q` entre los estratos con `top_depth < H`. Se suma aparte de la envolvente | GEC 4, p. 52; D-MB3-1 |
| MB3-6 | Agua neta hidrostática sin flujo: `u(z) = γw·[(z − z_w)⁺ − (z − z_e)⁺]`. Sube de 0 en `z_w` a `γw·(z_e − z_w)` en `z_e` y es constante hasta el sello | EM 1110-2-2504, §4-5a, p. 4-6 |
| MB3-7 | `p(z)` es la suma de los tres diagramas (`total_diagram`); `resultants.total` es la suma de las tres resultantes | |

Con `z_w ≥ H` no hay agua (`components.water` es `[]` y sale el aviso `water_table_below_subgrade`). Con `z_w = z_e` el agua
está al mismo nivel a ambos lados: el diagrama tiene ordenadas nulas, y el agua solo cambia el peso unitario (γ′). El
agua con la excavación agotada (`z_e = H`, la omisión) es un **límite superior conservador**: GEC 4 §5.2.9 (pp. 62-63)
da menos con flujo. La resultante de Rankine `Σ P_R,i` va aparte, sin el factor 1,3, y su diagrama
(`rankine_diagram`, `K_A,i·σ′v` por tramos) es el que usan los casos de Das y de NYSDOT de [II.8](#ii8-verificación).

### II.3.2 Cargas de los anclajes

| Ec. | Expresión | Fuente |
|---|---|---|
| MB3-8 | Apoyos `[z₁, …, z_N, H]`; los límites de las áreas son los puntos medios entre apoyos consecutivos, `m_i = (z_i + z_{i+1})/2` con `z_{N+1} = H` | GEC 4 §5.3.3, fig. 34 |
| MB3-9 | Carga **tributaria**: `T_i = ∫_{m_{i−1}}^{m_i} p dz` con `m₀ = 0`; el sello toma `∫_{m_N}^{H} p dz`. Son las **cargas horizontales de diseño** | GEC 4 §5.3.3, fig. 34; D-MB3-5 |
| MB3-10 | Carga por **rótula** (contraste): `T₁` sale de `ΣM = 0` de `[0, z₂]` respecto de la fila 2 (respecto del sello con una fila); el resto de ese tramo va a la fila 2; cada tramo entre filas, y el último hasta el sello, se resuelve como simplemente apoyado | GEC 4 §5.3.3, fig. 34 |

Se cumple `Σ T_i + sello = ∫₀^H p dz = Σ rótula`. La carga de diseño de los anclajes es siempre la tributaria; el método de
la rótula no se usa para diseñar y alimenta `design_load_hinge` y el contraste de momento.

### II.3.3 Filas de anclajes

Sean `s_i` y `θ_i` la separación y la inclinación de la fila `i`.

| Ec. | Expresión | Fuente |
|---|---|---|
| MB3-11 | Por anclaje: `DL_i = T_i·s_i / cos θ_i` y `V_i = DL_i·sen θ_i`; igual con la rótula (`design_load_hinge`) | GEC 4 §5.3.3 |
| MB3-12 | Plano crítico desde el pie de la excavación, a `α = 45° + φ′_p/2`. `φ′_p` es `anchors.plane_phi`: `"min"` (el menor `φ′` de los estratos con `top_depth < H`; por omisión, conservador porque un `φ′` menor da un plano más tendido y un tramo libre más largo), `"toe"` (el del estrato sobre el sello) o un número. GEC 4 no fija una regla para estratos (D-MB3-7) | GEC 4 §5.3.2 |
| MB3-13 | Largo del anclaje hasta el plano: `L_cr = (H − z)·cos α / sen(α + θ)`; margen `χ = máx(1,5 m; H/5)` con `"auto"`, o el número; `L_f,geom = [(H − z)·cos α + χ] / sen(α + θ)` y `L_f = máx(L_f,mín; L_f,geom)` | GEC 4 §5.3.4 y fig. A-3 |
| MB3-14 | Bulbo con transferencia uniforme: `L_b,req = DL·FS_b / q_u`. Con `by_stratum`, se acumula la transferencia de cada estrato a lo largo del anclaje desde el inicio del bulbo (un punto fijo: el tramo libre mueve el inicio): el bulbo toma el largo entero de cada estrato mientras la carga `DL·FS_b` no se cubra, y la parte del último que necesita. `L_b = máx(L_b,mín; ceil_step(L_b,req; Δ_b))` | GEC 4 §5.3.6 y tabla 6 |
| MB3-15 | Recubrimiento del centro del bulbo de la fila 1. Con `θ > 0`: el menor `L_f` no menor que el de MB3-13 con `z₁ + (L_f + L_b/2)·sen θ ≥ c_mín`; luego `c = z₁ + (L_f + L_b/2)·sen θ`. Con `θ = 0`: `c = z₁`, sin corrección. Solo rige la fila 1; el informe da `cover` solo en ella y `bulb_center_depth` en todas | GEC 4 §5.3.7 |
| MB3-16 | Con `start: "auto"` y `θ > 0`: si el bulbo empieza en un estrato sin adherencia, el tramo libre llega hasta el primer estrato inferior con `bond_allowed` | Contrato §B (MB3-E3) |
| MB3-17 | Torones por anclaje: `n = ceil_count(DL / (0,6·SMTS))`. Con barra, `null` | GEC 4 §5.3.8 |

El tramo libre solo crece: el recubrimiento (MB3-15) y `start: "auto"` (MB3-16) lo alargan, y como el largo del bulbo
depende de dónde empieza, el motor repite hasta que ninguno de los dos lo mueve. `unbonded_governs` dice qué fijó `L_f`:
`"geometry"`, `"minimum"` (si `L_f,mín > L_f,geom`), `"cover"` (solo la fila 1) o `"bond_stratum"`. El bulbo se corta por
estratos en `bulb.segments` (estrato, tramo en `z`, largo y adherencia); `bulb.weak_length` suma el largo en estratos con
`bond_allowed: false`.

**Una fila inviable no es un error del documento.** Sale con `feasible: false` y sus `reasons`, en este orden:

| `reasons` | Cuándo |
|---|---|
| `bond_exceeds_max` | `L_b > L_b,máx + 1e-9` |
| `cover_below_min` | solo la fila 1: `c < c_mín − 1e-9`; con `θ = 0`, `z₁ < c_mín` |
| `bulb_without_allowed_stratum` | todo el bulbo cae en estratos sin adherencia |
| `bond_start_no_allowed_stratum` | `start: "auto"` y debajo del bulbo no hay un estrato con adherencia |
| `bond_capacity_insufficient` | con `by_stratum`, el último estrato no alcanza la carga (por ejemplo, con `q_u = 0`) |

**Transferencia de la tabla 6** (FHWA-IF-99-015, §5.3.6): la de la tabla de la [sección 3.2 de la Parte I](#32-anclajes);
cualquier otra combinación de `soil` y `density` es un error. Con `spt_n` fuera del rango de la fila (los extremos están
dentro), el motor avisa `bond_density_mismatch` como en la 0.1: una vez, con la ruta `anchors.bond.ultimate_transfer.spt_n`,
si alguna fila toma la tabla común, y por cada fila con una tabla propia, con la ruta
`anchors.rows[i].bond.ultimate_transfer.spt_n`. El aviso no cambia la factibilidad ([II.5](#ii5-avisos)); la tabla de la
que sale `q_u` se cita en el supuesto `bond_transfer` ([II.3.7](#ii37-supuestos-del-informe)).

### II.3.4 Viga continua y momentos

El muro es una viga de rigidez constante con apoyos rígidos en cada anclaje y en el sello, y un voladizo sobre el primero.
Las reacciones salen de elementos de Euler-Bernoulli (Hermite, un nodo por apoyo) con carga consistente de Gauss de tres
puntos; el perfil del momento sale por estática desde esas reacciones, y su máximo se busca de forma exacta (en los
quiebres del diagrama, en los apoyos y en los ceros del cortante de cada tramo).

| Ec. | Expresión |
|---|---|
| MB3-18 | `M_máx` de la viga: el mayor `|M|` (por metro), con `z_m_max` el más somero si empata, y `m_support` en cada apoyo. `m_design = M_máx` y `shear_max` es el mayor `|V|` a cada lado de un apoyo. `ΣR = ∫ p dz` y `M` en el sello es nulo (1e-9) |
| MB3-19 | Contrastes (`wall.moments`): `m1_cantilever = ∫₀^{z₁} p·(z₁ − z) dz`; `pl2_10_envelope = (p_e + p_s)·L²/10` con `L` el tramo más largo entre apoyos (sin el voladizo); `m_max_hinge`, el mayor `|M|` con las reacciones del método de la rótula; `m_max_beam = M_máx` |
| MB3-20 | `m_design_profile = m_design·a`, por perfil, solo con `secant_pile`; `null` con los otros |

**Levantamiento.** Si una reacción de la viga sale negativa (`< −1e-9 kN/m`), el apoyo rígido «tira» del muro: es física
del modelo de apoyos rígidos, que aparece cuando el último tramo es corto contra el sello o hay un tramo corto junto a uno
largo. El informe marca `beam.uplift: true` y avisa `continuous_beam_uplift` con la reacción más negativa. Las cargas de
diseño de los anclajes siguen siendo las tributarias y el momento de diseño es el de la viga.

### II.3.5 Sección

Solo con `structure`:

| Ec. | Expresión | Fuente |
|---|---|---|
| MB3-21 | `secant_pile`: `S_req = 1000·(m_design·a)/(r·f_y)` en cm³ (`M` en kN·m, `f_y` en MPa) y el perfil del catálogo con menor `S_x` tal que `S_x ≥ S_req` (el primero del documento si empatan). La 0.3 no conoce el diámetro del pilote: no comprueba que el perfil quepa (`profile_fit_not_checked`). Sin perfil suficiente, `section.profile` es `null` y avisa `no_profile` | GEC 4; catálogo AISC v16.0 |
| MB3-22 | `sheet_pile`: `S_req = 1000·m_design/(r·f_y)` en cm³ por metro, sin catálogo | |
| MB3-23 | `diaphragm`: `section = { m_design, shear_max }`, sin diseño, con el aviso `structural_design_not_covered` | |

El catálogo integrado es el de la Parte I (W16x26, W14x30, W16x31, W18x35 y W18x40, AISC Shapes Database v16.0).

### II.3.6 Fondo de la excavación (`basal`)

Es el levantamiento del fondo en **tensiones totales**: `σv` es el peso total de la columna retenida (γ sobre la napa,
γsat bajo ella) menos el contrapeso del agua del lado excavado, `γw·máx(0, H − z_e)`; con la excavación agotada no hay
contrapeso. Con agua a igual nivel a ambos lados (`z_e = z_w`) coincide con γ′ bajo la napa. `q` se suma en vertical, sin
K. `S = ∫₀^H c_u dz` es la cohesión de la columna retenida (un estrato sin `c_u` aporta 0, conservador). La profundidad
del mecanismo es `B′ = mín(T, B/√2)` en `das_chang` y `bjerrum_eide`, y el bloque `b = mín(0,7·B, T)` en `terzaghi`, con
`T = firm_depth − H`; `c` es el promedio de `c_u` ponderado por espesor entre el sello y esa profundidad.

| Ec. | Método | Expresión | Fuente |
|---|---|---|---|
| MB3-24 | `das_chang` | `FS = [5,14·c·(1 + 0,2·B″/L) + S/B′] / (σv + q)`, con `B″ = √2·B′`; sin `L`, el factor de forma es 1 | Das, *Principles of Foundation Engineering*, 7.ª ed., ec. 10.16, p. 521 (Chang, 2000), con `q` |
| MB3-25 | `terzaghi` | `FS = c·N_c·b / (σv·b + q·b − S)`; si el denominador es `≤ 0`, `fs` es `null` (`basal_no_uplift_load`) | Terzaghi (1943); Caltrans, *Trenching and Shoring Manual*, cap. 10, ecs. 10-3-2 a 10-3-5 (GEC 4, ecs. 34 y 36, con `q`) |
| MB3-26 | `bjerrum_eide` | `FS = c·N_c / (σv + q)` | Bjerrum y Eide (1956); USS 1984, p. 116 (GEC 4, ec. 37, con `q`) |
| MB3-27 | todos | `Ns = σv/c` y `ns_with_surcharge = (σv + q)/c` (el `N₀` de USS, p. 114); `ok` si `FS ≥ FS_mín − 1e-9`, con `FS_mín` 2,5 (`permanent`) o 1,5 (`temporary`) | GEC 4, p. 107 y ap. C |

Un FS bajo el mínimo es un aviso y `ok: false`, no un error. `basal` cubre el levantamiento: el sifonamiento en arena y
la estabilidad global no se verifican aquí (GEC 4, p. 105).

### II.3.7 Supuestos del informe

`assumptions` trae cinco entradas siempre, en este orden; después, una por cada fila con datos de `q_u` propios, y cinco más
con `basal`. `kind` es `given` (dato del
documento), `method` (método de cálculo), `assumption` (hipótesis) o `reference` (valor de una guía).

| `id` | `kind` | Fuente o valor |
|---|---|---|
| `apparent_envelope` | `method` | `P_ap = 1,3·ΣP_R,i` y el trapecio de MB3-4 (GEC 4 §5.2.7, p. 60, y fig. 24, p. 51; la sobrecarga y el agua se suman aparte, p. 52) |
| `surcharge_coefficient` | `given` | `"ka"`, `"k0"`, el número, o «no aplica: sin sobrecarga» |
| `water_pressure` | `assumption` | hidrostática sin flujo, límite superior conservador (EM 1110-2-2504, p. 4-6; GEC 4 §5.2.9, pp. 62-63) |
| `cohesion` | `assumption` | `c′ = 0` en todos los estratos |
| `bond_transfer` | `given` o `reference` | De dónde sale `q_u`, como en la 0.1. Número: el número, `given`, «dato del documento». Tabla 6: el `q_u` de la fila (o «sin fila en la tabla 6»), `reference`, «FHWA-IF-99-015 (GEC 4), §5.3.6, tabla 6, suelo "…", densidad "…"». Con `by_stratum`: el texto «por estrato», `given`, «dato del documento por estrato (ground.strata[].bond_ultimate_transfer)». Si hay `justification`, la fuente termina en «; justificación del documento: …» |
| `bond_transfer_row_{i}` | `given` o `reference` | Una por cada fila `i` (desde 1) cuyo `bond` trae `ultimate_transfer`, `by_stratum` o `justification` propios, después de `bond_transfer` y en el orden de las filas. Aplica las mismas reglas al `bond` de la fila ya mezclado con el común, y la fuente empieza por «fila {i}: » |
| `basal_method` | `method` | el método y su ecuación (solo con `basal`) |
| `basal_sigma_v` | `method` | tensiones totales y el contrapeso del agua del lado excavado |
| `basal_c_u` | `method` | promedio ponderado por espesor; un estrato sin `c_u` aporta 0 a `S` |
| `basal_surcharge` | `assumption` | `q` uniforme y extensa, sumada en vertical (GEC 4, p. 105) |
| `basal_minimum_fs` | `reference` | 2,5 o 1,5 (GEC 4, p. 107) |

## II.4 Informe y CSV

El informe JSON de `anchored_wall` trae, en este orden: `engine`, `document_version`, `wall_type: "anchored_wall"`,
`assumptions`, `pressure`, `loads`, `rows`, `wall`, `basal` (solo con `basal`) y `warnings`.

| Bloque | Qué trae |
|---|---|
| `pressure` | `k_a_by_stratum`, `k_surcharge_by_stratum`, `rankine_resultant_by_stratum`, `rankine_resultant`, `apparent_resultant`, `pe`, `ps`, `breaks` (`[z_a, z_b]`), `rankine_diagram`, `components` (`earth`, `surcharge`, `water`: diagramas de tramos `[z₀, p₀, z₁, p₁]`), `total_diagram`, `resultants` (`earth`, `surcharge`, `water`, `total`) y `water_below_subgrade` |
| `loads` | `supports` (`[z₁, …, z_N, H]`), `total_resultant`, `tributary` (`limits`, `anchors`, `seal`: las cargas de diseño) y `hinge` (`anchors`, `seal`: el contraste) |
| `rows` | una entrada por fila: `depth`, `inclination`, `spacing`, `design_load`, `vertical_load`, `design_load_hinge`, `crossing_length`, `unbonded_geometric`, `unbonded_length`, `unbonded_governs`, `margin`, `bond_required`, `bond_length`, `anchor_length`, `cover` (solo la fila 1), `bulb_center_depth`, `x_tip`, `strands`, `bulb` (`z_start`, `z_end`, `segments`, `weak_length`, `plane_phi`), `feasible` y `reasons` |
| `wall` | `beam` (`reactions`, `uplift`, `m_max`, `z_m_max`, `m_support`, `sum_reactions`, `shear_max`), `moments` (`m1_cantilever`, `pl2_10_envelope`, `m_max_hinge`, `z_m_max_hinge`, `m_max_beam`), `m_design`, `m_design_profile`, `shear_max` y `section` (`null` sin `structure`) |
| `basal` | `method`, `condition`, `fs` (`null` con `terzaghi` sin empuje neto), `fs_min`, `ok`, `ns`, `ns_with_surcharge`, `sigma_v`, `surcharge`, `c_base`, `shear_resultant`, `mechanism_depth`, `firm` (`t`, `governs`) y `terms` según el método |

Un resultado no finito es un error con la ruta del campo del informe (`resultado no finito; revise los datos del
documento`).

**CSV** (`ogs wall <documento> --csv`): una fila por anclaje y una última fila `seal`, con las columnas
`row,depth,tributary_load,hinge_load,inclination,spacing,design_load,unbonded_length,bond_length,anchor_length,strands,feasible`.
La fila `seal` deja vacías las seis últimas (y `inclination` y `spacing`). `tributary_load` y `hinge_load` son kN/m;
`design_load`, kN por anclaje; las longitudes, m. En la web, el botón «Cargas por anclaje (CSV)» descarga este archivo.

## II.5 Avisos

Los avisos van en `warnings`. Ninguno detiene el cálculo. El orden es el de la tabla: los dos primeros son fijos, luego el
de la napa; el `bond_density_mismatch` de la tabla común, si sale; después el recorrido de las filas (en cada una,
`bond_density_mismatch` de su tabla propia, `bond_in_weak_stratum`, `row_not_feasible` y
`anchor_inclination_below_practice`, en ese orden); `structural_checks_not_covered`; los de la viga y la sección, y los
de `basal`.

| `code` | Cuándo | `path` |
|---|---|---|
| `embedment_not_checked` | Siempre. Con `none`: «el empotramiento del muro bajo el sello no se verifica (wall.embedment.method "none")». Con `given`: «el empotramiento dado (wall.embedment.depth = 6,00 m) no se verifica; el puente al talud lo usa tal cual» | `wall.embedment` |
| `stability_below_subgrade_not_checked` | Siempre. Sin `basal`: «la envolvente aparente no vale si la superficie crítica de falla pasa bajo el sello de la excavación (GEC 4, p. 60); la estabilidad global y la del fondo no se verifican». Con `basal`: «… la estabilidad global no se verifica y el bloque basal cubre solo el levantamiento del fondo» | `""` |
| `water_table_below_subgrade` | `z_w ≥ H`: «la napa está en el sello o bajo él (z_w ≥ H): no actúa agua sobre la altura excavada y excavation_depth no se usa» | `ground.water.table_depth` |
| `bond_density_mismatch` | El `q_u` efectivo es de la tabla 6, trae `spt_n` y N queda fuera del rango de la fila (los extremos están dentro): «el N del SPT (<N>) queda fuera del rango <lo>–<hi> de la densidad «<density>» de la tabla 6 (suelo «<soil>»)». **Común:** una sola vez, después de `water_table_below_subgrade` y antes de los avisos de las filas, si alguna fila usa la tabla común. **De la fila:** con tabla propia, primero en el grupo de esa fila. No cambia la factibilidad | `anchors.bond.ultimate_transfer.spt_n` (común) o `anchors.rows[i].bond.ultimate_transfer.spt_n` |
| `bond_in_weak_stratum` | Una parte del bulbo, no todo, cae en estratos con `bond_allowed: false`: «el bulbo pasa por <estratos> (<largo débil> m de <largo del bulbo> m)», con punto decimal y dos decimales | `anchors.rows[i]` |
| `row_not_feasible` | Una por fila con `feasible: false`: «la fila <i+1> no es viable: <reasons>» | `anchors.rows[i]` |
| `anchor_inclination_below_practice` | Una por fila con `θ < 10°` (la propia o la común): «fila <i+1>: θ = 8,0° está por debajo de la práctica habitual (10° a 45°; GEC 4 recomienda 15° a 30° para la inyección): con un anclaje casi horizontal el recubrimiento exige tramos libres muy largos». No cambia la factibilidad | `anchors.rows[i].inclination` si la fila trae su θ; si no, `anchors.inclination` |
| `structural_checks_not_covered` | Siempre. Con `structure` en pilotes secantes o tablestaca: «se diseñan los anclajes, la viga continua y la sección por flexión, pero no se revisan el corte de la sección, las etapas constructivas, el pandeo, las deformaciones ni el sismo». Si no, «se diseñan los anclajes y la viga continua, pero no se revisa la sección del muro (sin structure, o en una pantalla), ni las etapas constructivas, el pandeo, las deformaciones o el sismo» | `""` |
| `continuous_beam_uplift` | Una reacción de la viga `< −1e-9 kN/m`: «la viga continua de apoyos rígidos levanta en <apoyos>: la reacción más negativa es <R> kN/m, un <p> % de la resultante total (<Σp> kN/m); las cargas de diseño de los anclajes siguen siendo las tributarias y el momento de diseño es el de la viga». Si `|R| > Σp`, agrega que los apoyos rígidos no representan el muro y que revise la separación entre filas y el último tramo contra el sello | `wall.beam` |
| `profile_fit_not_checked` | `secant_pile` con `structure` y un perfil elegido: «el perfil <id> (S_x = <S> cm³) se eligió solo por el módulo resistente: la 0.3 no conoce el diámetro del pilote y no comprueba que el perfil quepa en el fuste» | `structure.catalog` |
| `no_profile` | `secant_pile` con `structure` y ningún perfil con `S_x ≥ S_req`: «ningún perfil del catálogo alcanza el módulo resistente requerido de <S> cm³ por perfil (el mayor tiene <S máx> cm³): section.profile es null» | `structure.catalog` |
| `structural_design_not_covered` | `diaphragm` con `structure`: «el muro pantalla solo entrega el momento y el cortante de diseño por metro: el diseño estructural de la sección (armadura, espesor) no se cubre en esta versión» | `structure` |
| `basal_nc_outside_chart` | `basal.nc` fuera de `[5,14; 9,00]`: «Nc = <N_c> queda fuera del rango de las figuras de Bjerrum y Eide (5,14 a 9,00); revise la lectura del gráfico» | `basal.nc` |
| `basal_ns_above_4` | `Ns = σv/c > 4` (GEC 4, ap. C, p. C-1): «Ns = σv/c_u = <Ns> supera 4 (…): con arcilla blanda a media bajo el sello no se desarrolla pasivo bajo el último anclaje y la presión sobre el muro queda desbalanceada; el FS de fondo no cubre ese efecto» | `basal` |
| `basal_no_uplift_load` | `terzaghi` sin empuje neto de levantamiento (`fs` es `null`): «la cohesión de la columna retenida iguala o supera su peso y la sobrecarga sobre el bloque: no hay empuje neto de levantamiento y el FS no se define» | `basal` |
| `basal_fs_below_minimum` | `fs < fs_min`: «FS de fondo = <fs> es menor que el mínimo <fs_mín> de la condición <permanente o temporal> (GEC 4, p. 107); con un FS menor las cargas sobre el último anclaje crecen y hay que evaluarlas con equilibrio límite o con Henkel». El FS va con 2 decimales; si el redondeo llegara al mínimo, con el piso a 2 decimales (nunca «1,50 es menor que 1,5») | `basal` |

Los códigos de la 0.1 y la 0.2 (`optimum_near_tie`, `inclination_below_10`, `embedment_governed_by_step` y los de los otros
tres tipos) no salen en la 0.3; `structural_checks_not_covered` y `bond_density_mismatch` son los que comparte. Los otros
14 códigos de la tabla son los que la 0.3 agregó: la prueba `types03.test.ts` compara la unión
de avisos de la web con el `enum WarningCode` del motor y exige que coincidan.

## II.6 Errores

`WallError` es el de la Parte I: `InvalidDocument: <ruta>: <mensaje>` y `Json: el texto no es un JSON válido: <detalle>`. El
orden de validación de la 0.3 es: JSON válido; la raíz es un objeto; `format`; `version`; `units`; `wall.type`; el esquema de la raíz; que
`wall.embedment`, si está, sea un objeto; el esquema por secciones (una sección de primer nivel por vez, para que la ruta
sea la sección); y las reglas de la tabla siguiente, en su orden: documento (`meta.id` y `meta.title`), la altura
`wall.height`, napa (solo que los números sean positivos o no negativos), estratos (uno por uno, con su `unit_weight_sat`: que
falte y que no supere a `γw`), napa otra vez (el rango de `excavation_depth`), sobrecarga, filas, anclajes y bulbo, muro (la
separación de perfiles, el empotramiento y la capacidad de corte), `structure` y `basal` (sus campos, `undrained_strength` de
los estratos y los estratos que cruza el mecanismo); `optimization` va al final. Con dos errores a la vez, el primero de
esta lista es el que sale: un `excavation_depth` fuera de rango y una `cohesion` distinta de 0 dan el error del estrato.
La regla de `by_stratum` y los resultados no finitos se detectan al calcular.

| Regla | `path` | Mensaje |
|---|---|---|
| `anchored_wall` con 0.1 o 0.2 | `version` | `el tipo "anchored_wall" pide "version": "0.3"` |
| Versión desconocida | `version` | `versión no admitida: "<v>"; este motor lee la 0.1, la 0.2 y la 0.3` |
| `wall` presente que no es un objeto (`5`, `"x"`, `[]`, `null` o `true`; en las tres versiones) | `wall` | `el documento no coincide con el esquema: invalid type: <tipo>, expected un objeto JSON` |
| `wall.embedment` que no es un objeto | `wall.embedment` | `debe ser un objeto` |
| Esquema (campo desconocido, tipo, falta un campo, un `ground.water` con flujo) | sección de primer nivel, o `""` | `el documento no coincide con el esquema: <detalle>` |
| `meta.id` o `meta.title` vacíos | `meta.id` o `meta.title` | `no puede estar vacío` |
| Número positivo o no negativo | ruta del campo | `debe ser mayor que 0` o `debe ser mayor o igual que 0` |
| `ground.strata` vacío | `ground.strata` | `debe tener al menos un estrato` |
| El primer `top_depth` no es 0 | `ground.strata[0].top_depth` | `el primer estrato empieza en 0` |
| Estratos fuera de orden | `ground.strata[i].top_depth` | `deben ir en orden creciente` |
| `friction_angle` o `plane_phi` | ruta del campo | `debe estar entre 0 y 50 grados, sin incluirlos` |
| `cohesion ≠ 0` | `ground.strata[i].cohesion` | `la 0.3 solo admite cohesion = 0` |
| Falta `unit_weight_sat` | `ground.strata[i].unit_weight_sat` | `falta: la napa cruza este estrato dentro de la altura excavada` |
| `unit_weight_sat ≤ γw` | `ground.strata[i].unit_weight_sat` | `debe ser mayor que el peso unitario del agua` |
| `excavation_depth` fuera de rango | `ground.water.excavation_depth` | `debe estar entre table_depth y height` |
| Falta `surcharge.coefficient` | `ground.surcharge.coefficient` | `es obligatorio con pressure > 0: "ka", "k0" o un número ≥ 0` |
| `anchors.rows` vacío | `anchors.rows` | `debe tener al menos una fila` |
| `depth ≥ H` | `anchors.rows[i].depth` | `debe ser menor que wall.height` |
| Filas fuera de orden | `anchors.rows[i].depth` | `deben ir en orden creciente` |
| Inclinación (la común o la de una fila) | ruta del campo | `debe estar entre 0 y 45 grados` |
| Falta `inclination` o `spacing` | `anchors.rows[i].inclination` o `.spacing` | `falta: ni la fila ni anchors lo indican` |
| `strand_smts` ausente con torón o presente con barra | `anchors.tendon.strand_smts` | `es obligatorio con type "strand"` o `no corresponde con type "bar"` |
| Combinación de la tabla 6 | ruta de `ultimate_transfer` | `combinación no válida de la tabla 6 de FHWA: soil "<s>" con density "<d>"` |
| `spt_n` con fracción | ruta de `ultimate_transfer.spt_n` | `debe ser un número entero, con parte decimal nula y dentro del rango de 64 bits` |
| `max_length` menor que `min_length` | ruta de `max_length` | `debe ser mayor o igual que min_length` |
| `ultimate_transfer` con `by_stratum: true` | ruta de `ultimate_transfer` | `no corresponde con by_stratum: true` |
| Sin `ultimate_transfer` y sin `by_stratum` | ruta de `ultimate_transfer` | `es obligatorio salvo con by_stratum: true` |
| Un estrato que el bulbo cruza, sin `bond_ultimate_transfer`, con `by_stratum` | `ground.strata[j].bond_ultimate_transfer` | `falta: la fila <i+1> usa by_stratum` |
| Falta `profile_spacing` con `secant_pile` | `wall.profile_spacing` | `es obligatorio con secant_pile` |
| `profile_spacing` con los otros | `wall.profile_spacing` | `solo se usa con secant_pile` |
| `embedment.method` desconocido | `wall.embedment.method` | `la 0.3 admite "none" y "given" (el empotramiento no se verifica)` |
| `embedment.depth` ausente con `given` o presente con `none` | `wall.embedment.depth` | `es obligatorio con method "given"` o `solo se usa con method "given"` |
| `allowable_ratio` | `structure.allowable_ratio` | `debe ser mayor que 0 y como máximo 1` |
| `catalog` con `diaphragm` o `sheet_pile` | `structure.catalog` | `solo se usa con secant_pile` |
| Catálogo propio | `structure.catalog` | `el catálogo debe tener al menos un perfil` o `id repetido: "<id>"` |
| Campo de `basal` | `basal.<campo>` | `campo desconocido`, `es obligatorio` o `debe ser un número finito` |
| `basal.method` o `basal.condition` | ruta del campo | `debe ser "das_chang" o "terzaghi" o "bjerrum_eide"` o `debe ser "permanent" o "temporary"` |
| `basal.length` | `basal.length` | `solo se usa con "das_chang"` o `debe ser ≥ basal.width` |
| `basal.nc` | `basal.nc` | `solo se usa con "terzaghi" y "bjerrum_eide"`, `es obligatorio con "terzaghi" (dato del gráfico de Nc)` (o `"bjerrum_eide"`) o `debe ser mayor que 0 y como máximo 12` |
| `basal.firm_depth` | `basal.firm_depth` | `debe ser mayor que wall.height` |
| Falta `c_u` en un estrato que cruza el mecanismo | `ground.strata[i].undrained_strength` | `falta: el mecanismo de fondo cruza este estrato (hasta z = <z> m)` |
| `optimization` presente | `optimization` | `la 0.3 no tiene barrido` |
| Resultado no finito | ruta del campo del informe | `resultado no finito; revise los datos del documento` |

Los demás límites de la lista de [II.2](#ii2-formato) (`wall.shear_capacity`, `undrained_strength`, `unbonded`, `min_cover`)
usan los mensajes de número positivo y no negativo. La validación local de la web ([II.10](#ii10-la-web)) repite estas
reglas con los mismos textos; el motor es la autoridad.

Ejemplos sobre el documento de [II.7](#ii7-ejemplos):

<!-- ogw-fragmento base=fhwa-ejemplo-1-03 ruta=ground.surcharge esperado=error:es~obligatorio~con~pressure~>~0 esquema=rechaza -->
```json
{"pressure": 11.0}
```

<!-- ogw-fragmento base=fhwa-ejemplo-1-03 ruta=anchors.inclination esperado=error:debe~estar~entre~0~y~45~grados esquema=rechaza -->
```json
50.0
```

<!-- ogw-fragmento base=fhwa-ejemplo-1-03 ruta=anchors.bond.by_stratum esperado=error:no~corresponde~con~by_stratum esquema=rechaza -->
```json
true
```

<!-- ogw-fragmento base=fhwa-ejemplo-1-03 ruta=anchors.bond.ultimate_transfer esperado=error:combinación~no~válida~de~la~tabla~6 esquema=acepta -->
```json
{"table": "fhwa_table_6", "soil": "sand", "density": "stiff"}
```

<!-- ogw-fragmento base=fhwa-ejemplo-1-03 ruta=wall.embedment esperado=error:la~0.3~admite~"none"~y~"given" esquema=rechaza -->
```json
{"method": "free_earth"}
```

<!-- ogw-fragmento base=fhwa-ejemplo-1-03 ruta=wall esperado=error:InvalidDocument:~wall:~el~documento~no~coincide~con~el~esquema:~invalid~type:~integer esquema=rechaza -->
```json
5
```

<!-- ogw-fragmento base=fhwa-ejemplo-1-03 ruta=ground.strata.0.cohesion esperado=error:la~0.3~solo~admite~cohesion~=~0 esquema=rechaza -->
```json
5.0
```

<!-- ogw-fragmento base=pantalla-secante-03 ruta=ground.strata.1 esperado=error:falta:~la~fila~1~usa~by_stratum esquema=acepta -->
```json
{"name": "arena", "top_depth": 2.5, "unit_weight": 18.0, "unit_weight_sat": 20.0, "friction_angle": 33.0}
```

<!-- ogw-fragmento base=pantalla-secante-03 ruta=ground.strata.2.undrained_strength esperado=error:ground.strata[2].undrained_strength esquema=rechaza -->
```json
0
```

## II.7 Ejemplos

### II.7.1 FHWA-IF-99-015, apéndice A, ejemplo de diseño 1, como 0.3

Es el ejemplo de la [sección 6 de la Parte I](#6-ejemplo-fhwa-if-99-015-apéndice-a-ejemplo-de-diseño-1) escrito como muro
continuo: un solo estrato (`φ′ = 33°`, `γ = 18 kN/m³`), sin napa, sobrecarga de 11 kPa con `"ka"`, dos filas a 2,5 m y
6,25 m con `s = 2,5 m` y `θ = 15°`, `q_u = 100 kN/m`, `FS_b = 2`, torones de 260,7 kN y `c_mín = 4,5 m`. La construcción es
`sheet_pile` (no hay pilotes ni perfiles que dimensionar), sin `structure` ni `basal`. Es
[`examples/muro-continuo-anclado.ogw.json`](../examples/muro-continuo-anclado.ogw.json) y
[`crates/ogs-wall/tests/data/mb3e_fhwa_ejemplo_1.ogw.json`](../crates/ogs-wall/tests/data/mb3e_fhwa_ejemplo_1.ogw.json).

<!-- ogw-ejemplo nombre=fhwa-ejemplo-1-03 avisos=embedment_not_checked,stability_below_subgrade_not_checked,structural_checks_not_covered cifras=pressure.pe:43.57,pressure.ps:3.243,pressure.apparent_resultant:344.92,pressure.breaks.0:1.667,pressure.breaks.1:7.5,pressure.resultants.total:377.35,loads.tributary.anchors.0:168.49,loads.tributary.anchors.1:172.14,loads.tributary.seal:36.71,loads.hinge.anchors.0:188.68,loads.hinge.anchors.1:143.26,rows.0.design_load:436.09,rows.1.design_load:445.53,rows.0.unbonded_geometric:5.737,rows.1.unbonded_geometric:3.897,rows.1.unbonded_length:4.5,rows.0.bond_required:8.72,rows.1.bond_required:8.91,rows.0.bond_length:9.0,rows.0.cover:5.15,rows.0.strands:3,rows.1.strands:3,wall.moments.m1_cantilever:75.69,wall.moments.pl2_10_envelope:65.83,wall.m_design:75.69,wall.beam.shear_max:93.68 -->
```json
{
  "format": "opengeoslide-wall",
  "version": "0.3",
  "meta": {
    "id": "mb3e-fhwa-ejemplo-1",
    "title": "FHWA, ejemplo de diseño 1 (ap. A) como muro continuo anclado",
    "notes": "FHWA-IF-99-015 (GEC 4), ap. A, ejemplo de diseño 1, pp. A-5 a A-9: p_e y p_s, p. A-5; T_H y los momentos, p. A-6; R y las cargas de diseño, p. A-7; largos libres de la fig. A-3, p. A-8; L_b, p. A-9."
  },
  "units": "SI",
  "wall": {
    "type": "anchored_wall",
    "construction": "sheet_pile",
    "height": 10.0
  },
  "ground": {
    "strata": [
      {
        "name": "arena",
        "top_depth": 0.0,
        "unit_weight": 18.0,
        "friction_angle": 33.0,
        "cohesion": 0.0
      }
    ],
    "water": "none",
    "surcharge": {
      "pressure": 11.0,
      "coefficient": "ka"
    }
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
  }
}
```

**El informe real** (`ogs wall examples/muro-continuo-anclado.ogw.json`), resumido; las cifras de las tablas las comprueba el
validador con los marcadores `cifras=` del bloque.

| Bloque | Resultado |
|---|---|
| `pressure` | `K_A = 0,2948`; `ΣP_R = 265,32` kN/m; `P_ap = 1,3·265,32 = 344,92` kN/m; `z_a = 1,667` m y `z_b = 7,5` m; `p_e = 43,57` kPa; `p_s = K_A·q = 3,243` kPa. Resultantes: tierra 344,92; sobrecarga 32,43; agua 0; total 377,35 kN/m |
| `loads.tributary` | límites en 4,375 m y 8,125 m; `T₁ = 168,49`, `T₂ = 172,14` y sello 36,71 kN/m |
| `loads.hinge` (contraste) | `T₁ = 188,68`, `T₂ = 143,26` y sello 45,41 kN/m: la misma resultante, repartida distinto |
| `rows[0]` | `DL = 436,09` kN (rótula, 488,33); `L_cr = 3,680` m; `L_f,geom = 5,737` m, que fija el tramo libre (`geometry`); `χ = 2,0` m; `L_b,req = 8,72` m y `L_b = 9,0` m; `L = 14,74` m; recubrimiento 5,15 m; 3 torones |
| `rows[1]` | `DL = 445,53` kN (rótula, 370,77); `L_f,geom = 3,897` m, y el mínimo de 4,5 m fija el tramo libre (`minimum`); `L_b,req = 8,91` m y `L_b = 9,0` m; `L = 13,5` m; 3 torones. Sin `cover`: solo rige la fila 1 |
| `wall` | reacciones de la viga 174,40, 171,81 y 31,14 kN/m (suman 377,35); `M_máx = 75,69` kN·m/m en `z = 2,5` m, el voladizo sobre la fila 1; `pl²/10 = 65,83`; `m_design = 75,69`; `shear_max = 93,68` kN/m; `section` es `null` (no hay `structure`); sin levantamiento |
| `warnings` | `embedment_not_checked`, `stability_below_subgrade_not_checked` y `structural_checks_not_covered` |

**Frente a la Parte I.** Con el mismo `θ` y `s`, el muro berlinés de [`examples/fhwa-ejemplo-1.ogw.json`](../examples/fhwa-ejemplo-1.ogw.json)
da la misma presión `p_e`, las mismas cargas tributarias, el mismo tramo libre y el mismo bulbo, con una diferencia
relativa de a lo más `6,1e-16` en los 17 números que ambos informes traen (`p_e`, `p_s`, `P_ap`, `T_H` ×2, `R`, `DL` ×2, `L_f,geom`
×2, `L_f` ×2, `L_b,req` ×2, `L_b` ×2 y el recubrimiento; la medida es de esta documentación, con el CLI integrado). La
envolvente generalizada con un solo estrato se reordena distinto a la de la 0.1 en el último dígito, y por eso las dos
partes viven en módulos distintos (D-MB3-10). La 0.3 no calcula el empotramiento por Broms (`embedment_min`), ni el perfil
de la pila, ni el barrido: el ejemplo trabajado de la Parte I sigue siendo el de esas salidas.

### II.7.2 Pantalla de pilotes secantes con tres estratos, napa y fondo

Un documento inventado para ejercitar lo que el FHWA no tiene: 12 m de excavación en un relleno sin adherencia, una
arena con la napa a 4 m y una arcilla dura bajo el sello; tres filas (la segunda con su propia inclinación), adherencia
por estrato, una sobrecarga con `"k0"`, pilotes secantes cada 1,2 m con su sección, el empotramiento dado y el fondo por
Das y Chang. No es un caso publicado.

<!-- ogw-ejemplo nombre=pantalla-secante-03 avisos=embedment_not_checked,stability_below_subgrade_not_checked,structural_checks_not_covered,profile_fit_not_checked cifras=pressure.resultants.water:313.92,pressure.resultants.total:778.93,pressure.pe:42.18,pressure.ps:5.305,rows.0.design_load:352.77,rows.2.design_load:737.83,rows.2.bulb.weak_length:0.00,wall.m_design:170.43,wall.m_design_profile:204.52,wall.section.section_modulus_required:1077.8,basal.fs:2.63,basal.ns:1.91 -->
```json
{
  "format": "opengeoslide-wall",
  "version": "0.3",
  "meta": {
    "id": "pantalla-tres-filas",
    "title": "Pantalla de pilotes secantes con tres estratos, napa y tres filas (datos inventados)"
  },
  "units": "SI",
  "wall": {
    "type": "anchored_wall",
    "construction": "secant_pile",
    "height": 12.0,
    "profile_spacing": 1.2,
    "embedment": {
      "method": "given",
      "depth": 6.0
    }
  },
  "ground": {
    "strata": [
      {
        "name": "relleno",
        "top_depth": 0.0,
        "unit_weight": 17.0,
        "friction_angle": 28.0,
        "bond_allowed": false
      },
      {
        "name": "arena",
        "top_depth": 2.5,
        "unit_weight": 18.0,
        "unit_weight_sat": 20.0,
        "friction_angle": 33.0,
        "bond_ultimate_transfer": 150.0
      },
      {
        "name": "arcilla dura",
        "top_depth": 11.0,
        "unit_weight": 19.0,
        "unit_weight_sat": 20.0,
        "friction_angle": 28.0,
        "bond_ultimate_transfer": 200.0,
        "undrained_strength": 120.0
      }
    ],
    "water": {
      "table_depth": 4.0
    },
    "surcharge": {
      "pressure": 10.0,
      "coefficient": "k0"
    }
  },
  "anchors": {
    "rows": [
      {
        "depth": 2.5
      },
      {
        "depth": 5.0,
        "inclination": 20.0
      },
      {
        "depth": 7.5
      }
    ],
    "inclination": 15.0,
    "spacing": 2.4,
    "tendon": {
      "type": "strand",
      "strand_smts": 260.7
    },
    "bond": {
      "by_stratum": true,
      "factor_of_safety": 2.0,
      "min_length": 4.5,
      "max_length": 14.0,
      "length_step": 0.5,
      "start": "auto"
    },
    "min_cover": 4.5
  },
  "structure": {
    "steel_yield": 345.0,
    "allowable_ratio": 0.55
  },
  "basal": {
    "method": "das_chang",
    "width": 14.0,
    "condition": "temporary"
  }
}
```

Lo que el informe dice de este documento:

- **Presión.** La napa a 4 m con la excavación agotada (`z_e = H`) da un agua neta de `γw·(12 − 4) = 78,48` kPa bajo el sello y
  una resultante de 313,92 kN/m, que es el 40 % de la total (778,93 kN/m): `P_R = 313,65` kN/m, `P_ap = 407,74`, `p_e = 42,18`
  kPa. Con `"k0"`, `p_s = 5,305` kPa (el mayor `K₀·q` es el del relleno, `1 − sen 28°`).
- **Filas.** `DL` de 352,77, 361,82 y 737,83 kN, con 3, 3 y 5 torones. La fila 3 pesa más del doble porque su zona
  tributaria (de 6,25 m a 9,75 m) es la más larga y la más profunda, donde el agua pesa más. Los bulbos de las filas 1 y 2 caen enteros en la
  arena (`q_u = 150 kN/m`, 5,0 m); el de la 3 mide 10,0 m y cruza 8,62 m de arena y 1,38 m de la arcilla dura. La fila 1
  queda a 5,11 m de recubrimiento.
- **Viga y sección.** `m_design = 170,43` kN·m/m en la fila 3 (`z = 7,5` m); por perfil, `170,43·1,2 = 204,52` kN·m y un
  módulo requerido de 1077,8 cm³, que cumple el W18x40 (1120,9 cm³), con el aviso `profile_fit_not_checked`.
- **Fondo.** `Ns = 1,91`; con Das y Chang y `B′ = 9,90` m, `FS = 2,63`, sobre el mínimo de 1,5 del caso temporal: `ok`.

Variantes del documento (cada fragmento reemplaza un valor del ejemplo y se corre con `ogs wall`). Tres coeficientes de la
sobrecarga, y el agua al mismo nivel a ambos lados, en la que el agua neta es nula (`resultants.water`):

<!-- ogw-fragmento base=pantalla-secante-03 ruta=ground.surcharge esperado=ok esquema=acepta cifras=pressure.ps:3.61 -->
```json
{"pressure": 10.0, "coefficient": "ka"}
```

<!-- ogw-fragmento base=pantalla-secante-03 ruta=ground.surcharge esperado=ok esquema=acepta cifras=pressure.ps:5.0 -->
```json
{"pressure": 10.0, "coefficient": 0.5}
```

<!-- ogw-fragmento base=pantalla-secante-03 ruta=ground.water esperado=ok esquema=acepta cifras=pressure.resultants.water:0.0,pressure.water_below_subgrade:0.0 -->
```json
{"table_depth": 4.0, "excavation_depth": 4.0}
```

### II.7.3 Avisos sobre los dos ejemplos

Una inclinación de 8° en toda la FHWA dispara `anchor_inclination_below_practice` en las dos filas, con la ruta
`anchors.inclination`; una sola fila de la pantalla, con `anchors.rows[1].inclination`:

<!-- ogw-fragmento base=fhwa-ejemplo-1-03 ruta=anchors.inclination esperado=ok esquema=acepta avisos=anchor_inclination_below_practice -->
```json
8.0
```

<!-- ogw-fragmento base=pantalla-secante-03 ruta=anchors.rows.1.inclination esperado=ok esquema=acepta avisos=anchor_inclination_below_practice -->
```json
8.0
```

Un bulbo más largo que `L_b,máx` deja las filas inviables sin que el documento deje de ser válido:

<!-- ogw-fragmento base=fhwa-ejemplo-1-03 ruta=anchors.bond.max_length esperado=ok esquema=acepta avisos=row_not_feasible -->
```json
5.0
```

La napa bajo el sello no actúa sobre la excavación:

<!-- ogw-fragmento base=fhwa-ejemplo-1-03 ruta=ground.water esperado=ok esquema=acepta avisos=water_table_below_subgrade cifras=pressure.resultants.water:0.0 -->
```json
{"table_depth": 12.0}
```

Con una sola fila a 7 m de una excavación de 10 m, el tramo contra el sello es corto y la viga continua levanta en el sello
(la reacción es negativa), aunque las cargas de diseño siguen siendo las tributarias:

<!-- ogw-fragmento base=fhwa-ejemplo-1-03 ruta=anchors.rows esperado=ok esquema=acepta avisos=continuous_beam_uplift cifras=wall.beam.reactions.1:-187.69 -->
```json
[{"depth": 7.0}]
```

Si la arcilla dura no admite adherencia, 1,38 m del bulbo de la fila 3 quedan en un estrato débil:

<!-- ogw-fragmento base=pantalla-secante-03 ruta=ground.strata.2.bond_allowed esperado=ok esquema=acepta avisos=bond_in_weak_stratum cifras=rows.2.bulb.weak_length:1.38 -->
```json
false
```

Con un acero de 100 MPa ningún perfil del catálogo integrado alcanza el módulo requerido:

<!-- ogw-fragmento base=pantalla-secante-03 ruta=structure.steel_yield esperado=ok esquema=acepta avisos=no_profile -->
```json
100.0
```

Con un muro pantalla no hay `profile_spacing` ni perfil, y el informe solo da el momento y el cortante por metro:

<!-- ogw-fragmento base=pantalla-secante-03 ruta=wall esperado=ok esquema=acepta avisos=structural_design_not_covered cifras=wall.section.m_design:170.43,wall.section.shear_max:239.41 -->
```json
{"type": "anchored_wall", "construction": "diaphragm", "height": 12.0, "embedment": {"method": "given", "depth": 6.0}}
```

Del fondo: un `N_c` fuera de las figuras con un FS bajo el mínimo permanente, y una resistencia no drenada baja que
da `Ns > 4`:

<!-- ogw-fragmento base=pantalla-secante-03 ruta=basal esperado=ok esquema=acepta avisos=basal_nc_outside_chart,basal_fs_below_minimum -->
```json
{"method": "bjerrum_eide", "width": 14.0, "condition": "permanent", "nc": 4.0}
```

<!-- ogw-fragmento base=pantalla-secante-03 ruta=ground.strata.2.undrained_strength esperado=ok esquema=acepta avisos=basal_ns_above_4,basal_fs_below_minimum cifras=basal.ns:11.47,basal.fs:0.44 -->
```json
20.0
```

## II.8 Verificación

Las pruebas son del crate `ogs-wall`, de los oráculos de [`verification/wall/`](../verification/wall/README.md), de la web y de
este documento. Se corren con los comandos al final. Cada cifra de los libros va con su página y ninguna con texto de ellos.

- **Oráculo público de los seis casos.** [`verification/wall/oraculo_mb3.py`](../verification/wall/oraculo_mb3.py) guarda en un solo lugar
  cada cifra publicada con su tolerancia, la ruta de su valor en el informe de `ogs wall` y su fuente. Con
  `python3 oraculo_mb3.py --out <archivo>` escribe los seis bloques y recalcula con la fórmula cerrada del libro lo que se
  puede (Das 9.5, NYSDOT, Das 10.3 y Caltrans): **30 de 30 comprobaciones** dan bien. De USS p. 116 y de FHWA no se recalcula
  la cifra aquí (USS necesita la lectura de una carta; FHWA lo hace `verification/wall/oraculo.py`). De ahí salen los casos
  E a J de la vista «Casos de verificación», con **24 comprobaciones**.
- **Los seis documentos publicados** son `crates/ogs-wall/tests/data/mb3e_*.ogw.json` (FHWA ej. 1, Das ej. 9.5, NYSDOT GDP-11,
  Das ej. 10.3, USS p. 116 y Caltrans ej. 10-2). Las tolerancias de la tabla son las de las pruebas del motor
  (`mb3a_published.rs`, `mb3c_published.rs` y `mb3d_basal_published.rs`); la tolerancia es la que cubre el redondeo
  del libro, no un margen ajustado para pasar.

**Cifras publicadas frente al motor** (la corrida de esta documentación, con el CLI integrado; la diferencia es
`(motor − publicado) / publicado`):

| Caso | Magnitud | Publicado | Motor | Diferencia | Tolerancia | Página |
|---|---|---|---|---|---|---|
| FHWA ej. 1 | `p_e` (kPa) | 43,6 | 43,57 | −0,07 % | 0,50 % | ap. A, ej. de diseño 1 |
| FHWA ej. 1 | `p_s` (kPa) | 3,2 | 3,243 | +1,34 % | 3,00 % | ap. A, ej. de diseño 1 |
| FHWA ej. 1 | `T₁` tributaria (kN/m) | 168 | 168,49 | +0,29 % | 0,50 % | ap. A, ej. de diseño 1 |
| FHWA ej. 1 | `T₂` tributaria (kN/m) | 172 | 172,14 | +0,08 % | 0,50 % | ap. A, ej. de diseño 1 |
| FHWA ej. 1 | carga del sello (kN/m) | 37 | 36,71 | −0,77 % | 2,00 % | ap. A, ej. de diseño 1 |
| FHWA ej. 1 | `M₁`, voladizo (kN·m/m) | 76 | 75,69 | −0,41 % | 1,00 % | ap. A, ej. de diseño 1 |
| FHWA ej. 1 | `pl²/10` (kN·m/m) | 66 | 65,83 | −0,26 % | 1,00 % | ap. A, ej. de diseño 1 |
| FHWA ej. 1 | `DL₁` (kN) | 435 | 436,09 | +0,25 % | 0,50 % | ap. A, ej. de diseño 1 |
| FHWA ej. 1 | `DL₂` (kN) | 445 | 445,53 | +0,12 % | 0,50 % | ap. A, ej. de diseño 1 |
| FHWA ej. 1 | `L_b,req` de la fila 2 (m) | 8,9 | 8,91 | +0,12 % | 1,00 % | ap. A, ej. de diseño 1 |
| FHWA ej. 1 | `L_f,geom` de la fila 1 (m) | 5,7 | 5,737 | +0,65 % | 1,00 % | ap. A, ej. de diseño 1 |
| FHWA ej. 1 | `L_f,geom` de la fila 2 (m) | 3,9 | 3,897 | −0,08 % | 1,00 % | ap. A, ej. de diseño 1 |
| Das ej. 9.5 | `σ′` de Rankine, 1.er tramo (kPa) | 16,27 | 16,267 | −0,02 % | 0,03 % | p. 463 |
| Das ej. 9.5 | `σ′` de Rankine, 2.º tramo (kPa) | 35,97 | 35,970 | 0,00 % | 0,01 % | p. 463 |
| NYSDOT GDP-11 ap. F | `p_s = K_A·q` (kPa) | 5,19 | 5,147 | −0,84 % | 1,60 % | p. F-3 |
| NYSDOT GDP-11 ap. F | `σ′` de Rankine, 1.er tramo (kPa) | 39,46 | 39,114 | −0,88 % | 1,60 % | p. F-3 |
| Das ej. 10.3 | FS de fondo | 2,86 | 2,8607 | +0,02 % | 0,17 % | pp. 523-524 |
| USS p. 116 | FS de fondo | 2,05 | 2,0450 | −0,24 % | 0,29 % | p. 116 |
| Caltrans ej. 10-2 | FS de fondo | 1,54 | 1,5376 | −0,16 % | 0,32 % | pp. 10-20 y 10-21 |
| Caltrans ej. 10-2 | `W`, peso del bloque (kN/m) | 551,65 | 551,650 | 0,00 % | 0,13 % | pp. 10-20 y 10-21 |
| Caltrans ej. 10-2 | `q·b` (kN/m) | 45,971 | 45,971 | 0,00 % | 0,16 % | pp. 10-20 y 10-21 |
| Caltrans ej. 10-2 | `S`, corte en el bloque (kN/m) | 218,909 | 218,909 | 0,00 % | 0,33 % | pp. 10-20 y 10-21 |
| Caltrans ej. 10-2 | `Q`, empuje (kN/m) | 379,441 | 378,712 | −0,19 % | 0,23 % | pp. 10-20 y 10-21 |
| Caltrans ej. 10-2 | resistencia total (kN/m) | 583,756 | 582,297 | −0,25 % | 0,38 % | pp. 10-20 y 10-21 |

Lo que la tabla dice y no dice:

- **FHWA ej. 1** (apéndice A, ejemplo de diseño 1; los largos libres, de la figura A-3). Las cifras del libro están
  redondeadas a 2 o 3 cifras, así que `p_s` (3,2 contra 3,243) llega a +1,34 % con 3 % de tolerancia.
- **Das ej. 9.5**: `σ′₁` y `σ′₂` son las ordenadas de Rankine (sin el factor 1,3) del diagrama de `pressure.rankine_diagram`,
  que el motor guarda aparte justamente para este caso. 
- **NYSDOT GDP-11**: el libro redondea `K_A` a 0,31 y el motor usa 0,3073; la tolerancia es de 0,005/0,31 = 1,6 %. Con el `K_A`
  del libro el oráculo recalcula 5,1925 y 39,4630. La sobrecarga impresa como «16,75 kN/m» es en realidad kN/m² (errata 11).
  El caso emite además `water_table_below_subgrade`.
- **Das ej. 10.3, USS p. 116 y Caltrans ej. 10-2** son el FS de fondo. En USS p. 116 el libro (2,05) corresponde al agua del
  lado excavado al mismo nivel que la napa; con la excavación agotada el mismo caso da 1,281 (la prueba fija las dos; véase
  [`limitaciones.md`](limitaciones.md#muro-continuo-anclado-ogwjson-v03)). En Caltrans, el oráculo recalcula `40,0/26,0 = 1,5385` con
  las cifras del libro, y compara los términos `W`, `q·b`, `S`, `Q` y la resistencia total; `Q` se compara con ±0,06 kip/ft
  (0,876 kN/m: media cifra más margen; con ±0,05 el margen real era de 6e-8; ronda DF D-4). Dos casos de Das (tabla 10.4, Fornebu y
  Drammen) no se reproducen sin el espesor `T` del estrato firme y se declaran «no reproducibles sin T»; los otros
  cinco casos de esa tabla se reproducen a ≤ 0,8 %.
- **Contrastes de momento de GEC 4 ej. 2** (apéndice A, ejemplo de diseño 2, pp. A-23 a A-29; prueba unitaria de la viga, no un
  documento): con el trapecio dado, `M₁` = 88, `M₂` = 46, `M₄` = 102 kN·m/m y `M_s` = 256 kN·m, con tolerancia 0,5. El libro
  imprime `M₄` = 103 y `M_s` = 258 (errata 10 de la evidencia previa): `91·1,5²/2` = 102,4 y `102,4·2,5` = 256; entra lo recalculado.
- **Avisos que cada caso emite** (los comprueba el validador de los ejemplos): FHWA, los tres de [II.7.1](#ii71-fhwa-if-99-015-apéndice-a-ejemplo-de-diseño-1-como-03);
  Das ej. 9.5, `embedment_not_checked`, `stability_below_subgrade_not_checked`, `anchor_inclination_below_practice` y
  `structural_checks_not_covered`; USS p. 116, `row_not_feasible`; Caltrans ej. 10-2, `row_not_feasible` y `basal_ns_above_4`.

**Pruebas del crate** (`crates/ogs-wall/tests/`):

| Prueba | Qué fija |
|---|---|
| `mb3a_published.rs`, `mb3a_loads.rs`, `mb3a_pressure.rs` | presiones y cargas de FHWA ej. 1, Das 9.5 y NYSDOT; la ecuación, los quiebres y el reparto tributario |
| `mb3b_*.rs`, `mb3bf_*.rs` | filas: tramo libre, bulbo por estrato, recubrimiento y torones, con el fixture del prototipo |
| `mb3c_*.rs` | la viga continua, los momentos de contraste y la sección; GEC 4 ej. 2 (cargas de 223, 204 y 238 kN/m con `p_e` = 90,7 kPa; con la rótula, 224, 205 y 239 kN/m; tolerancia 0,5) y ap. C (`M_A` = 721 kN·m/m, p. C-2); el fixture de 80 documentos |
| `mb3d_basal*.rs` | los tres métodos de fondo: Das ej. 10.3, USS p. 116, Caltrans ej. 10-2, la tabla 10.4 de Das, `Ns` de GEC 4 y `N₀` de USS; el fixture de 88 documentos y 27 errores |
| `mb3d_neutrality.rs` | los 53 documentos 0.3 sin `basal` dan el mismo informe y CSV que antes de D, byte a byte, salvo lo que se cambió a propósito: el texto de los avisos que corrigió MB3-DF, el aviso de la inclinación de MB3-OP1 y el supuesto `bond_transfer` de MB3-E12 |
| `mb3df_texts.rs` | los textos de `embedment_not_checked`, `stability_below_subgrade_not_checked` y `basal_fs_below_minimum` |
| `mb3op1_inclination_warning.rs` | `anchor_inclination_below_practice`: el borde `10 − 1e-9` y `10`, la ruta por origen de `θ` |
| `mb3_frozen_v01_v02.rs` | la 0.3 lee los tipos de la 0.1 y la 0.2 con el mismo informe, byte a byte (38 documentos) |

**Pruebas de la web** (`apps/web`): `validateLocal03` contra el WASM (paridad de mensajes y rutas); las invariantes de la
geometría del Lienzo sobre informes reales; el modelo de las tablas de Resultados; el puente (paridad con el prototipo
`mb3_bridge_proto.py` y el cortante requerido con el motor real); `types03.test.ts` (los 14 avisos nuevos son los del motor); y
los guiones de Chrome de `docs/mb/e2e/` (`anclado_editor.mjs`, `anclado_resultados.mjs`, `puente03.mjs`, `costura03.mjs` y
`carga_diferida.mjs`).

**Regresión privada contra una segunda implementación, fuera del repositorio.** Sus datos no se versionan ni se nombran.

**Comandos.** Desde la raíz del repositorio, con el binario compilado (`cargo build --release -p ogs-cli`):

```text
cargo test -p ogs-wall --release
python3 verification/wall/oraculo_mb3.py --out /tmp/oraculo.json
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with jsonschema python docs/tools/validar_ejemplos_muro.py --ogs target/release/ogs
```


## II.9 El puente al talud y el cortante requerido

La 0.3 no calcula la estabilidad global. La herramienta web la revisa con el motor de taludes (formato `.ogs.json` 0.10): «Archivo ▸
Revisar la estabilidad global…» arma un talud nuevo a partir del muro calculado, sin cambiarlo. Es el puente de la
[Parte I](limitaciones.md#estabilidad-global-desde-el-muro) para un `anchored_wall`, con reglas propias (contrato MB3-E6 D-3 y D-4,
E7 y E8). Vive en `apps/web/src/bridge/` (`wallToSlope03.ts`, `requiredShear03.ts`, `anchoredWall.ts`); `ogs wall` no lo
llama.

**Cuándo se puede.** El ítem se habilita con un resultado al día y todas las filas factibles; si no, queda deshabilitado
con el `title` «El muro no es factible: corríjalo antes de revisar su estabilidad global». El puente de la 0.9 rechaza un
`anchored_wall` con un mensaje claro.

**Qué arma.**

- **Geometría.** La cara del muro está en `x = 0`, el terreno retenido a la izquierda, el sello en `y = 0` y la superficie
  en `y = H`. Detrás el modelo llega al mayor de `3·(H + D)`, el alcance de los anclajes más 5 m y 10 m; delante, al mayor de
  `2·(H + D)` y 10 m; hacia abajo, a `D + máx(H; 5 m)`. Hay una región por estrato a cada lado (delante, solo bajo el sello).
  `D` es el empotramiento: el `wall.embedment.depth` de un `given`, 0 con `none`, o el que escribe el usuario en el diálogo.
- **Muro.** Una `sheet_pile` vertical y pasiva, de la coronación a `−D`, con una fuerza horizontal **uniforme** por metro de
  muro (el «cortante»). No tiene espesor: no es la franja rígida del puente de la Parte I.
- **Anclajes.** Un refuerzo `anchor` activo por fila, con la carga de diseño del informe (`rows[i].design_load`), el largo
  `anchor_length` (tramo libre más bulbo) y arrancamiento `bond` con la transferencia **admisible** `DL / L_b,req` (es
  `q_u/FS_b`; con `by_stratum`, la media que la carga exige) sobre el bulbo. Un bulbo con tramo débil queda anotado en las
  notas del talud (`bond_in_weak_stratum`).
- **Sobrecarga.** Una carga `udl` de `q` desde el borde trasero del modelo hasta la cara del muro.
- **Agua.** El nivel del lado excavado (`z_e`, o el sello si está agotada) es la línea por defecto, así que el agua
  embalsada sobre el sello cuenta. Si la napa de atrás está a otro nivel, va en `water.piezometrics[]` como `napa-detras` y
  la usan los materiales de atrás.
- **Resistencia.** Drenada por omisión (`φ′`, `c′ = 0`, como en el informe). La opción no drenada pasa los estratos con
  `undrained_strength` al modelo `undrained`, a ambos lados; sin ningún estrato con `c_u`, es un error del puente.
- **Búsqueda y métodos.** Circular de entrada y salida: la entrada detrás del muro (desde el borde trasero del modelo hasta `x = −0,5` m) y la
  salida delante (de `x = 0,1` m al borde delantero), con malla 30³ y `refine`, 50 dovelas, y Bishop, Spencer y
  Morgenstern-Price. El FS global es el **menor** de los métodos que convergen; el que no converge se informa siempre y
  nunca se descarta en silencio.

**El cortante.** El muro del talud lleva una fuerza de corte dada. El puente no inventa una capacidad: el cortante de la
viga es una demanda, no una capacidad. Si el documento trae `wall.shear_capacity`, el diálogo ofrece usarla («Dado») y
el talud lleva ese valor; sin ella, «Dado» da el error «El documento no trae la capacidad de corte del muro: calcule el
cortante requerido.». Con «Calcular el requerido», el diálogo calcula el **cortante requerido**: el menor `F` uniforme, a
1 kN/m, con el que el talud llega al FS objetivo (1,3 por omisión, editable), y el talud que se abre lleva ese valor, aun
si el documento traía una capacidad.

**Algoritmo del cortante requerido.** `FS(F)` es el menor FS de los métodos que convergen y no decrece con `F`.

1. Con `F = 0`, si el talud ya cumple, el resultado es 0 (`already_met`).
2. **Fase 1, solo Bishop** (el método barato): cota de arriba por duplicación desde 100 kN/m hasta 1e5 y bisección a
   1 kN/m. Si Bishop no converge en un `F`, ese `F` se repite con los tres métodos y rige ese FS.
3. **Fase 2, los tres métodos** en el `F` de la fase 1: si el menor de los que convergen llega al objetivo, ese `F` es el
   resultado; si no, la bisección sigue con el menor de los tres desde ese `F`, hasta la cota.
4. Sin cota (el FS se estanca bajo el objetivo, por ejemplo con `D = 0`), el estado es `unreachable`, con el FS máximo
   alcanzado y la traza: no hay talud que abrir.

El resultado trae siempre un `status` (`ok`, `already_met` o `unreachable`), los métodos que no convergieron, las
evaluaciones por fase y los segundos por fase. Solo los datos inválidos o un fallo del motor son un error.

**Cifras.** Con FHWA ej. 1 como muro de un estrato (`φ′ = 33°` también bajo el sello, sin napa) y una búsqueda gruesa
(8 × 8 × 8), el cortante requerido para el FS 1,3 es **130,47 kN/m** (`requiredShear03.engine.test.ts`, con el motor real:
Bishop da 1,3008, Spencer 1,3118 y Morgenstern-Price 1,3063; diez corridas de Bishop y una de los tres) y coincide con el de
`mb3_bridge_proto.py` con el CLI a menos de 1 kN/m. En el navegador, con la malla 30³ del diálogo, el cálculo tardó de
11 a 16 s con FHWA y con un caso de tres filas y napa (la medida del guion `docs/mb/e2e/puente03.mjs`, que escribe
`puente03.json` y falla sobre `OGS_LIMITE_S`, 60 s por omisión; el texto de espera del diálogo dice «unas decenas de
segundos»).

**En la web** (véase [II.10](#ii10-la-web)): el diálogo «Revisar la estabilidad global» pide el empotramiento (por omisión, el
del documento), el cortante («Dado», con el `wall.shear_capacity` del documento, o «Calcular el requerido», con el «FS
objetivo») y la resistencia («Drenada (φ′, con c′ = 0)» o «No drenada (los estratos con resistencia no drenada)», que
exige que algún estrato tenga `undrained_strength`: «Ningún estrato tiene resistencia no drenada.»). Con «Calcular el requerido» el botón dice «Calcular el cortante requerido»; con «Dado», «Preparar el
talud» (sin correr el motor). El progreso sale con `role="status"`: «evaluación N · fase 1/2 · F = 130,47 kN/m · FS = 1,30». El
diálogo usa su propio cliente del motor y su propio proceso, así que «Cancelar» detiene el cálculo y deja el diálogo
abierto (con el texto «Cálculo cancelado.») sin interrumpir el análisis del editor. El resultado muestra el «Cortante requerido»
(o «Cortante dado»), «FS con ese cortante» (con `unreachable`, «FS máximo»), las «Evaluaciones» por fase, el «Tiempo», los
métodos que «No convergieron» y las notas del puente. «Abrir el talud» (con `unreachable` no se ofrece) abre el editor de taludes con
`<slug>-estabilidad-global.ogs.json`, sin el bloque «Revisión del muro»; con `unreachable` el diálogo dice «Ningún
cortante basta.».

**Lo que el puente no cubre**, además de lo de la [Parte I](limitaciones.md#estabilidad-global-desde-el-muro): la superficie
es circular; el muro no tiene espesor ni rigidez (la fuerza es constante a lo largo del muro y no sigue su momento); un
`c′ ≠ 0`, SHANSEP u otros ajustes del suelo los hace el usuario en el editor sobre el talud generado; el cortante requerido
no es una capacidad estructural; y el cálculo tarda decenas de segundos.

## II.10 La web

La herramienta de muros (`?herramienta=muros`) calcula el muro continuo anclado en el navegador, con el mismo motor
`ogs-wall` compilado a WebAssembly. Todo lo de la 0.3 vive en un módulo que la página pide solo cuando el documento es un
`anchored_wall`: abrir un muro berlinés no lo descarga. Mientras llega, el panel Modelo dice «Cargando el muro continuo
anclado…».

**Crear un muro.** «Archivo ▸ Nuevo ▸ Muro ▸ Muro continuo anclado» (también desde el editor de taludes). Nace con un
esqueleto mínimo, sin valores técnicos inventados: el identificador `muro-nuevo`, el título «Muro continuo anclado», el
empotramiento «none», un estrato con el techo en 0, `ground.water: "none"` y una fila vacía. El aviso del panel dice «Documento
nuevo de tipo «Muro continuo anclado». Complete los N datos que faltan o abra un ejemplo desde «Archivo».» Los ejemplos están en
«Archivo ▸ Ejemplo publicado», en el grupo **«Muro continuo anclado»**: «FHWA ej. 1», «Das ej. 9.5», «NYSDOT ap. F», «Das ej.
10.3», «USS p. 116» y «Caltrans 10-2» (los seis documentos de [II.8](#ii8-verificación), cargados al elegirlos).

**Los seis pasos.** El formulario es un asistente: **Muro · Suelo · Agua y sobrecarga · Anclajes · Sección · Fondo**. Cada
paso muestra un resumen y su estado («Faltan N datos» si le falta algo).

| Paso | Qué pide |
|---|---|
| Muro | «Identificador» y «Título»; «Construcción del muro» («Pilotes secantes», «Muro pantalla» o «Tablestaca»); «Altura de la excavación H»; con pilotes secantes, «Separación entre pilotes armados a». «Empotramiento y capacidad de corte»: «Sin dato: no se verifica» o «Largo dado: no se verifica» (con «Largo del muro bajo el sello D»), y «Capacidad de corte del muro» (el motor la valida y no la usa: la usa el puente) |
| Suelo | La lista de estratos, de arriba abajo («Agregar un estrato», «Subir» y «Bajar» sin cambiar las profundidades): nombre, techo, γ, γ_sat, φ′, y c′ **fija en 0** con su pista («Fija en 0: la 0.3 es para suelos sin cohesión (método de la envolvente aparente).»). La «Resistencia no drenada c_u» aparece solo si hay `basal`, y la «Transferencia última q_u del estrato» y «El bulbo puede tomar adherencia aquí» solo con «Adherencia por estrato» |
| Agua y sobrecarga | «Napa»: «Sin napa» o «Con napa» (z_w, z_e, que vale H por omisión, y γw); sobrecarga: «Sin sobrecarga» o «Con sobrecarga uniforme», con el «Coeficiente K de la sobrecarga» |
| Anclajes | «Valores comunes» (inclinación, separación, elemento, bulbo, tramo libre, recubrimiento, «φ′ del plano crítico») y la lista de filas. En cada fila, cada campo opcional es «Usar el común» o «Propio» |
| Sección (opcional) | «Agregar la sección» y «Quitar la sección»: `steel_yield`, `allowable_ratio` y, con pilotes secantes, el catálogo («Perfiles W integrados (AISC v16.0)» o «Catálogo propio») |
| Fondo (opcional) | «Agregar la revisión de fondo» y «Quitar la revisión de fondo»: método («Das y Chang», «Terzaghi» o «Bjerrum y Eide»), «Ancho de la excavación B», el largo o el «Factor de capacidad Nc» según el método, la profundidad del estrato firme y la condición («Permanente (FS mínimo 2,5)» o «Temporal (FS mínimo 1,5)») |

**Validación local.** El formulario valida mientras se escribe, con los mismos textos y rutas que el motor (`validateLocal03` es
un espejo de `model.rs` y una prueba de paridad la compara con el WASM); un dato que falta no es un error, se cuenta como
«Faltan N datos». Las incidencias salen arriba de cada paso («Revise este paso:») con su ruta y un enlace «Ir al campo». El
motor es la autoridad: su mensaje es el que manda.

**El Lienzo.** A la izquierda, el perfil del muro: el muro de 0 a `H`, las bandas de los estratos (hasta 8 colores cíclicos y
un rayado, con contraste de al menos 3:1 en claro y en oscuro), la napa (`w` y `e`) y las filas con su inclinación, el
tramo libre (línea continua) y el **bulbo coloreado por estrato** (`bulb.segments`, con trazo discontinuo donde el estrato no
admite adherencia), con el plano crítico, los rótulos «Lf … m · Lb … m» y la escala («Escala 1:N»); una fila no factible se
dibuja punteada en rojo y la leyenda dice «Fila no factible (×)». A la derecha, las **presiones apiladas**: tierra,
sobrecarga y agua, cada una con su color y un patrón, con los escalones de los contactos y la leyenda «Tierra (envolvente
aparente)», «Sobrecarga» y «Agua» con su resultante.

**Resultados (las tablas).** Presiones por estrato y resultantes; cargas por anclaje, con la tributaria (la de diseño) y la
rótula (contraste); las filas, con la razón en texto de las no factibles («el bulbo supera la longitud máxima», «el
recubrimiento queda bajo el mínimo», …); la viga y la sección; la estabilidad de fondo, con los términos del método; los
avisos del motor con «Ir al campo»; y las hipótesis con su fuente. Un levantamiento de la viga sale como una alerta.

**El HUD y el chip.** El resumen del cálculo dice cuántas filas hay, la carga tributaria mayor y el momento de diseño, y con `basal` el FS
de fondo: «2 filas · T máx = 172,1 kN/m · M diseño = 75,7 kN·m/m» para FHWA ej. 1, y «3 filas · T máx = 297,0 kN/m · M diseño =
170,4 kN·m/m · FS fondo = 2,63 (mín. 1,5)» para el documento de [II.7.2](#ii72-pantalla-de-pilotes-secantes-con-tres-estratos-napa-y-fondo). **No hay un FS global**: la 0.3 no
lo calcula y la web no lo inventa. El chip dice «Calculado» y pasa a `warn` si alguna fila no es factible, si `basal.ok` es
falso o si la viga levanta («Calculado · 1 fila no factible», «… y N más»); nunca dice `ok` ni trae un FS.

**CSV.** «Exportar ▸ Cargas por anclaje (CSV)» descarga `<slug>-cargas.csv`, con las columnas de [II.4](#ii4-informe-y-csv); el
`<slug>` es el `meta.id` sin acentos.

**Revisar la estabilidad global.** «Archivo ▸ Revisar la estabilidad global…» abre el diálogo de [II.9](#ii9-el-puente-al-talud-y-el-cortante-requerido).

**Informe PDF.** No existe para la 0.3 (MB3-E9 E-2): «Informe PDF» queda deshabilitado, con el `title` «El informe PDF del
muro continuo anclado aún no está disponible». La figura de la viga (M y V) y el dibujo de la sección tampoco están: sus
cifras van en las tablas.

**Casos de verificación.** Los seis documentos del grupo «Muro continuo anclado» son también casos de la vista «Casos de
verificación» con el filtro «Muros» (E a J: FHWA ej. 1, Das ej. 9.5, NYSDOT, Das ej. 10.3, USS p. 116 y Caltrans 10-2), con
las cifras, las tolerancias y las páginas de [II.8](#ii8-verificación).
