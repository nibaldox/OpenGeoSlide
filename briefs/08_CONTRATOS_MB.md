# Contrato del bloque MB: diseño de muros (`crates/ogs-wall`, formato `.ogw.json`)

Bloque MB de OpenGeoSlide. Base: `main` en `d2ce989` (v0.7.0, formato `.ogs.json` v0.8). Rama de integración
`mb-integracion` (worktree `~/archivos/opengeoslide-wt/mb-int`). Este archivo lo edita solo el coordinador; los
cambios posteriores son enmiendas numeradas `MB-E<n>` al final, cada una con su evidencia.

El bloque tiene dos partes:
- **Parte 1:** muro berlinés (pilas y entablado) permanente con dos filas de anclajes en arena: presiones aparentes y
  cargas, anclajes, perfil y empotramiento de las pilas, y el barrido de alternativas con su comparación (§2 a §7).
- **Parte 2:** muro en voladizo (deslizamiento y volcamiento con Rankine y Coulomb), empuje sísmico de
  Mononobe-Okabe y de Seed y Whitman, y tablestaca en voladizo en arena (§P2, que se congela en el paquete T0.1).

El motor de equilibrio límite (`ogs-core`) y el formato `.ogs.json` **no cambian** en este bloque: su salida debe ser
idéntica byte a byte a la de la 0.7.0.

## 1. Decisiones

| ID | Decisión | Estado |
|---|---|---|
| D1 | El diseño vive en un crate nuevo, `crates/ogs-wall`, que no depende de `ogs-core` (salvo como `dev-dependency`, D12). | Cerrada (coordinador) |
| D2 | Documento propio: `"format": "opengeoslide-wall"`, extensión `.ogw.json`, versión 0.1 (Parte 1) y 0.2 (Parte 2), esquema `schema/ogw-0.1.schema.json` (y luego `ogw-0.2`). | Cerrada |
| D3 | Alcance de la v0.1: arena seca sin cohesión, terreno horizontal, muro vertical, exactamente dos filas de anclajes, sobrecarga uniforme opcional, unidades SI. Lo demás es un error con ruta, nunca una extrapolación. | Cerrada |
| D4 | Interfaces: CLI y WASM en la etapa 2; Python en el cierre. | Cerrada |
| D5/U2 | Broms por omisión **con** el empuje activo bajo el fondo (FHWA §5.5.3); el informe trae siempre también la variante sin activo. | **Provisional** (recomendación; el usuario no respondió aún) |
| D6 | Función objetivo: `N·(H + D_mín + ΣL)`, `N = ⌈L_muro/s⌉`; desempate por menor `s` y luego menor `θ`. Opciones `embedment: "adopted"` y `count: "linear"`. | Cerrada |
| D7 | Integración en la web. | `[condicional X45]` |
| D8 | Catálogo: cinco perfiles W de AISC Shapes Database v16.0, con cita, más un catálogo propio en el documento. | Cerrada |
| D12 | Contraste con `ogs-core` como `dev-dependency` de `ogs-wall` (Parte 2, X4). | Cerrada |
| P0.2 | `ogs-wall` **se publica** en crates.io junto con `ogs-core` y `ogs-cli` (es dependencia de `ogs-cli`; `release.yml` corre `cargo publish --workspace --dry-run --locked`). No lleva `publish = false`. La dependencia de `ogs-cli` se escribe `ogs-wall = { version = "0.7.0", path = "../ogs-wall" }`. El wheel lo incorpora en la etapa 5. | Cerrada |
| U1 | El caso académico de las tareas **no entra al repositorio**: el ejemplo público es el de FHWA, y las pruebas del repositorio usan FHWA y los casos sintéticos. La regresión contra el caso académico es privada (§6.3). Ningún archivo versionado nombra el curso ni trae sus cifras. | **Provisional** (recomendación) |
| U3 | El bloque MB va antes del plan RF. | Cerrada (el usuario pidió empezar con este plan) |
| U4 | Etapa 4: solo la exportación L1 a `.ogs.json`; las brechas del motor G1 a G5 se exploran aparte. | **Provisional** (recomendación) |
| U5 | La Parte 2 va en este bloque, después de M1. | Cerrada (usuario, 29-nov) |
| D10 | Pasivo de Coulomb con cohesión: estados correspondientes por omisión; el informe trae también la cuña sin adhesión. | Cerrada (usuario, 29-nov) |

Una decisión provisional que el usuario cambie entra como enmienda y se propaga a los paquetes que la citan.

## 2. Contrato matemático de la Parte 1

Convenciones: profundidad `z` desde el coronamiento, positiva hacia abajo; `H` es la altura de la excavación;
`z₁ < z₂ < H` son las profundidades de los anclajes; `H₁ = z₁`, `H₂ = z₂ − z₁`, `H₃ = H − z₂`. Estrato 1: el retenido
(`γ₁`, `φ′₁`); estrato 2: bajo el fondo (`γ₂`, `φ′₂`). Fuerzas por metro de muro salvo «por pila» o «por anclaje».
Ángulos del documento en grados. No se redondea nada internamente, salvo los incrementos discretos de §2.5.

La especificación ejecutable es `verification/wall/oraculo.py` (copia pública del oráculo del plan, paquete P0.5).
Donde este texto y el código del oráculo difieran, **manda el código** y el coordinador lo corrige aquí con una
enmienda; el escritor que lo note se detiene y lo informa.

### 2.1 Presiones y cargas

| Ec. | Expresión | Fuente |
|---|---|---|
| MB-1 | `K_A = tan²(45° − φ′/2)`, `K_P = tan²(45° + φ′/2)` | Rankine |
| MB-2 | `P_ap = 0,65·K_A1·γ₁·H²`; `P_R = 0,5·K_A1·γ₁·H²` | FHWA-IF-99-015 §5.2.4 |
| MB-3 | `p_e = P_ap / (H − H₁/3 − H₃/3)` | FHWA fig. 24b |
| MB-4 | Diagrama del suelo: de 0 en `z = 0` sube lineal a `p_e` en `z_a = 2H₁/3`; constante hasta `z_b = H − 2H₃/3`; baja lineal a 0 en `z = H`. En el código: `z < z_a` rama lineal; `z_a ≤ z ≤ z_b` constante; `z > z_b` rama final | FHWA fig. 24b |
| MB-5 | Sobrecarga uniforme `q_s`: `p_s = K_A1·q_s`, constante en toda la altura; `p(z)` = diagrama del suelo + `p_s` | FHWA ap. A, fig. A-2 |
| MB-6 | `T_H1 = ∫₀^{m₁} p dz`, `T_H2 = ∫_{m₁}^{m₂} p dz`, `R = ∫_{m₂}^{H} p dz`, con `m₁ = (z₁+z₂)/2` y `m₂ = (z₂+H)/2`. La integral es exacta por tramos (trapecios entre `a`, `b` y los quiebres `z_a`, `z_b` que caigan dentro) | FHWA fig. 34 |
| MB-7 | `M₁ = (13/54)·p_e·H₁² + p_s·H₁²/2` (es `∫₀^{z₁} p(z)·(z₁ − z) dz`) | FHWA fig. 34 y ap. A |
| MB-8 | `M₂₃ = (p_e + p_s)·L²/10`, `L = máx(H₂, H₃)`; `M_máx = máx(M₁, M₂₃)`; `governs = "m1"` si `M₁ > M₂₃`, si no `"m23"` | FHWA fig. 34 |
| MB-9 | `DL_i = T_Hi·s / cos θ` (por anclaje); `V_i = DL_i·sin θ` | FHWA §5.3.3 |

### 2.2 Anclajes

| Ec. | Expresión | Fuente |
|---|---|---|
| MB-10 | Plano crítico desde el pie de la excavación a `α = 45° + φ′₁/2` de la horizontal | FHWA §5.3.2 |
| MB-11 | Largo hasta el plano a lo largo del anclaje: `L_cr = (H − z)·cos α / sin(α + θ)` | Geometría |
| MB-12 | Margen normal al plano: `χ = máx(1,5 m; H/5)` con `margin: "auto"`, o el número del documento | FHWA §5.3.4 y fig. A-3 |
| MB-13 | `L_f,geom = [(H − z)·cos α + χ] / sin(α + θ)`; `L_f = máx(L_f,mín; L_f,geom)` | FHWA §5.3.4 |
| MB-14 | `L_b,req = DL·FS_b / q_u`; `L_b = máx(L_b,mín; ceil_step(L_b,req; Δ_b))`; la alternativa es inviable (`bond_exceeds_max`) si `máx(L_b1, L_b2) > L_b,máx + 1e-9` | FHWA §5.3.6 y tabla 6 |
| MB-15 | Recubrimiento del centro del bulbo superior: con `θ > 0`, `L_f1 ← máx(L_f1; (c_mín − z₁)/sin θ − L_b1/2)` y `c = z₁ + (L_f1 + L_b1/2)·sin θ`. Con `θ = 0`: `c = z₁`, sin corrección. Inviable (`cover_below_min`) si `c < c_mín − 1e-9` | FHWA §5.3.7 |
| MB-16 | Torones por anclaje: `n = ceil_count(DL / (0,6·SMTS))`; con `tendon.type = "bar"` no se calcula (`null`) | FHWA §5.3.8 |

- La corrección de MB-15 alarga el tramo libre y no el bulbo, y se aplica después de MB-13 (orden del oráculo:
  `oraculo.py`, `Wall.design`, líneas de `Lf` y `Lf[0]`).
- `unbonded_governs[i]` informa qué fijó `L_f,i`: `"cover"` si MB-15 lo alargó (solo la fila 1), si no `"minimum"`
  cuando `L_f,mín > L_f,geom`, si no `"geometry"`.

**Tabla 6 de FHWA-IF-99-015** (§5.3.6, transferencia última en kN/m, anclaje recto de diámetro pequeño inyectado por
gravedad, en suelo; N del SPT corregido por sobrecarga), verificada contra el texto de la guía:

| `soil` | `density` (rango N) | kN/m |
|---|---|---:|
| `sand_and_gravel` | `loose` (4–10) / `medium_dense` (11–30) / `dense` (31–50) | 145 / 220 / 290 |
| `sand` | `loose` / `medium_dense` / `dense` | 100 / 145 / 190 |
| `sand_and_silt` | `loose` / `medium_dense` / `dense` | 70 / 100 / 130 |
| `silt_clay_low_plasticity` | `stiff` (10–20) / `hard` (21–40) | 30 / 60 |

Cualquier otra combinación es un error (§5).

### 2.3 Pilas

| Ec. | Expresión | Fuente |
|---|---|---|
| MB-17 | `M_pila = M_máx·s`; `S_req = 1000·M_pila / (r·f_y)` en cm³ (`M` en kN·m, `f_y` en MPa, `r` = `allowable_ratio`, 0,55 en FHWA) | FHWA §5.4.1 |
| MB-18 | Perfil: el primero del catálogo ordenado por `S_x` creciente con `S_x ≥ S_req` y diagonal `√(d² + b_f²) ≤ (b − 2·holgura)·1000` mm; sin perfil: inviable (`no_profile`) | FHWA ap. A |
| MB-19 | Broms con activo: `A = (b·γ₂/2)·(3·K_P2/FS_p − K_A2)`, `B = b·K_A2·γ₁·H`, `D_mín = [B + √(B² + 4·A·R·s)] / (2A)` | FHWA §5.5.2.1 y §5.5.3 |
| MB-20 | Broms sin activo: `D_mín = √[FS_p·R·s / (1,5·K_P2·γ₂·b)]` | FHWA §5.5.2.1 (Broms, 1965), sin el término activo de §5.5.3 |
| MB-21 | `D_adopt = ceil_step(D_mín; Δ_D)`; `FS_D = 1,5·K_P2·γ₂·b·D_adopt² / (R·s + act)`, con `act = b·K_A2·(γ₁·H·D_adopt + γ₂·D_adopt²/2)` si la variante lleva activo y `act = 0` si no | Oráculo |
| MB-22 | Requisito de Broms: inviable (`spacing_below_3b`) si `s < 3b − 1e-9` | FHWA §5.5.2.1 |

`b` es `wall.shaft_diameter`. La sobrecarga no entra en el activo bajo el fondo. `embedment_min` es el `D_mín` de la
variante del documento (`active_pressure`); `embedment_min_without_active` es siempre MB-20.

### 2.4 Barrido y comparación

- **MB-23, objetivo** de cada alternativa viable: `N·(H + D + L_f1 + L_b1 + L_f2 + L_b2)`, con `D = D_mín`
  (`embedment: "minimum"`, por omisión) o `D = D_adopt` (`"adopted"`), y `N = ceil_count(L_muro/s)`
  (`count: "ceil"`, por omisión) o `N = L_muro/s` (`"linear"`). Anclajes: `2N`. Una inviable tiene objetivo `null`.
- **Viabilidad:** inviable si falla MB-14, MB-15, MB-18 o MB-22. Los códigos van en `reasons`, en este orden:
  `bond_exceeds_max`, `cover_below_min`, `no_profile`, `spacing_below_3b`.
- **Orden de las alternativas:** `s` exterior y `θ` interior, ambos crecientes (como `sweep` del oráculo).
- **Óptimo:** la viable de menor objetivo; desempate por menor `s` y luego menor `θ`.
- **MB-24, empate cercano:** `gap_ratio = (obj₂ − obj₁)/obj₁` entre la segunda y la primera del ranking. Si
  `gap_ratio < 0,005`, aviso `optimum_near_tie` y `near_tie` lista todas las viables con
  `obj ≤ obj₁·1,005` (incluido el óptimo).
- **MB-25, sensibilidad al redondeo del bulbo:** el barrido se repite con `L_b = máx(L_b,mín; L_b,req)` (sin
  `ceil_step`) y el informe dice si el óptimo cambia.

### 2.5 Redondeos y grillas (normativo; copiado del oráculo)

- `ceil_step(v; Δ) = ⌈v/Δ − 1e-9⌉·Δ` (así 12,0 con paso 0,5 queda en 12,0).
- `ceil_count(v) = ⌈v − 1e-12⌉` (pilas y torones).
- **Grilla** `{from, to, step}`: sea `d` el menor entero de 0 a 6 tal que `from·10^d`, `to·10^d` y `step·10^d`
  distan de un entero en a lo más `1e-9·máx(1; |x·10^d|)`; si no existe, error. Con `F`, `T`, `P` esos enteros,
  `(T − F)` debe ser múltiplo de `P`, y los valores son `(F + k·P) as f64 / 10^d` para `k = 0 … (T − F)/P`. Así
  `s = 26/10` es exactamente el `2.6` de Python. Error si `from > to`, `step ≤ 0` o hay más de 10 000 alternativas.

## 3. Formato `.ogw.json` v0.1

Ejemplo público: `examples/fhwa-ejemplo-1.ogw.json` (copia de
`.hermes/plans/2026-11-29-muro-berlines/ejemplos/fhwa_ejemplo_1.ogw.json`). Todos los objetos rechazan campos
desconocidos y rechazan arreglos en lugar de objetos (el patrón `only_object` de `crates/ogs-core/src/model.rs:320-338`).

| Campo | Tipo y unidad | Obligatorio / por omisión | Regla |
|---|---|---|---|
| `format` | `"opengeoslide-wall"` | obligatorio | |
| `version` | `"0.1"` | obligatorio | la Parte 2 agrega `"0.2"` |
| `units` | `"SI"` | obligatorio | |
| `meta` | objeto `{ id, title, notes? }`, textos | obligatorio | `id` y `title` no vacíos |
| `wall.type` | `"soldier_pile_lagging"` | obligatorio | define el resto del documento |
| `wall.height` | m | obligatorio | `> 0` |
| `wall.shaft_diameter` | m (`b`) | obligatorio | `> 0` |
| `wall.length` | m (`L_muro`) | obligatorio | `> 0` |
| `ground.retained`, `ground.below_subgrade` | `{ unit_weight (kN/m³), friction_angle (°), cohesion (kPa) }` | obligatorios | `γ > 0`; `0 < φ′ < 50`; `cohesion = 0` |
| `ground.surcharge` | kPa | por omisión 0 | `≥ 0` |
| `ground.water` | `"none"` | obligatorio | |
| `anchors.rows` | arreglo de `{ depth (m) }` | obligatorio | exactamente 2; `0 < z₁ < z₂ < H` |
| `anchors.inclination` | ° (`θ`, bajo la horizontal) | obligatorio | `0 ≤ θ ≤ 45` |
| `anchors.spacing` | m (`s`) | obligatorio | `> 0` |
| `anchors.tendon` | `{ type: "strand", strand_smts (kN) }` o `{ type: "bar" }` | obligatorio | `strand_smts > 0`, obligatorio con `strand` y prohibido con `bar` |
| `anchors.bond.ultimate_transfer` | kN/m, o `{ table: "fhwa_table_6", soil, density, spt_n? }` | obligatorio | número `> 0`; combinación válida de la tabla 6; `spt_n` entero `≥ 0` |
| `anchors.bond.factor_of_safety` | — (`FS_b`) | obligatorio | `> 0` |
| `anchors.bond.min_length`, `max_length`, `length_step` | m | obligatorios | `min > 0`; `max ≥ min`; `step > 0` |
| `anchors.bond.justification` | texto | opcional | se copia a `assumptions` |
| `anchors.unbonded.min_length` | m | por omisión 4,5 (`strand`) o 3,0 (`bar`) | `> 0` |
| `anchors.unbonded.margin` | `"auto"` o m | por omisión `"auto"` | número `> 0` |
| `anchors.min_cover` | m (`c_mín`) | obligatorio | `≥ 0` |
| `pile.steel_yield` | MPa (`f_y`) | obligatorio | `> 0` |
| `pile.allowable_ratio` | — (`r`) | obligatorio | `0 < r ≤ 1` |
| `pile.catalog` | `"builtin_w_shapes"` o arreglo de `{ id, section_modulus (cm³), depth (mm), flange_width (mm) }` | por omisión `"builtin_w_shapes"` | arreglo no vacío, `id` únicos, números `> 0` |
| `pile.radial_clearance` | m | obligatorio | `≥ 0` y `b − 2·holgura > 0` |
| `pile.embedment.method` | `"broms"` | obligatorio | |
| `pile.embedment.active_pressure` | booleano | por omisión `true` (D5) | |
| `pile.embedment.factor_of_safety` | — (`FS_p`) | obligatorio | `> 0` y `3·K_P2/FS_p − K_A2 > 0` |
| `pile.embedment.length_step` | m (`Δ_D`) | obligatorio | `> 0` |
| `optimization` | objeto | opcional (sin él, no hay barrido) | |
| `optimization.spacing`, `optimization.inclination` | `{ from, to, step }` | obligatorios en `optimization` | §2.5; `s > 0`; `0 ≤ θ ≤ 45` |
| `optimization.objective` | `{ embedment: "minimum"｜"adopted", count: "ceil"｜"linear" }` | por omisión `minimum` y `ceil` | |

**Caso sintético S1** (datos inventados; es el documento de las pruebas del repositorio y el que reproduce el bloque
`sintetico_s1` del oráculo): igual al ejemplo de FHWA salvo `meta` (`"id": "sintetico-s1"`,
`"title": "Caso sintético S1: muro berlinés con dos filas de anclajes"`), `wall.height: 8.0`,
`ground.retained: { unit_weight: 19.0, friction_angle: 32.0, cohesion: 0.0 }`,
`ground.below_subgrade: { unit_weight: 20.0, friction_angle: 36.0, cohesion: 0.0 }`, `ground.surcharge: 10.0`,
`anchors.rows: [{ depth: 1.8 }, { depth: 5.0 }]`, `anchors.inclination: 15.0`, `anchors.spacing: 2.4` y
`anchors.bond.ultimate_transfer: 75.0`. El resto (torones de 260,7 kN, bulbo 4,5 a 12 m con paso 0,5 y FS 2,
tramo libre mínimo 4,5 m con margen `"auto"`, recubrimiento 4,5 m, `f_y` 345 MPa con 0,55, catálogo integrado
`builtin_w_shapes`, holgura 0,05 m, Broms con activo, FS 1,5 y paso 0,5, grilla de 2,0 a 3,6 m cada 0,2 y de 10° a 30° cada 5°, objetivo
por omisión) es idéntico al de FHWA.

## 4. Informe (`ogs_wall::design_json`)

JSON con `serde_json::to_string_pretty`. Todos los campos están siempre presentes (`null` cuando no aplican). Ningún
número del informe puede ser NaN ni infinito (§5, `non_finite_result`).

```text
Report {
  engine: "ogs-wall <VERSION>",  document_version: "0.1",  wall_type: "soldier_pile_lagging",
  assumptions: [Assumption],
  pressure: { ka_retained, ka_below, kp_below, rankine_resultant, apparent_resultant, apparent_to_rankine,
              pe, ps, breaks: [z_a, z_b], diagram: [[z, p]; 4]  (puntos (0, p_s), (z_a, p_e+p_s), (z_b, p_e+p_s), (H, p_s)),
              equations: ["MB-1", "MB-2", "MB-3", "MB-4", "MB-5"] },
  loads:    { th: [T_H1, T_H2], reaction: R, m1, m23, m_max, governs: "m1" | "m23", equations: ["MB-6", "MB-7", "MB-8"] },
  design:   Alternative   (con el s y el θ del documento),
  optimization: null | {
     grid: { spacing: [f64], inclination: [f64] },  objective: { embedment, count },
     alternatives: [Alternative],  feasible: u32,
     optimum: Alternative | null,
     ranking: [Rank; ≤ 3],  runner_up_gap: { absolute, relative } | null,  near_tie: [Rank],
     comparison: { savings, savings_ratio } | null      (diseño del documento menos el óptimo; null si alguno es inviable),
     sensitivity: { rule: "bond_unrounded", design_objective: f64 | null, feasible: u32, ranking: [Rank; ≤ 3],
                    optimum_changes: bool },
     equations: ["MB-23", "MB-24", "MB-25"] },
  warnings: [Warning]
}
Rank        { spacing, inclination, objective }
Assumption  { id, value (número o texto), kind: "given" | "assumption" | "method" | "reference", source }
Warning     { code, message, path }
Alternative {
  spacing, inclination, piles, anchors,                              (piles = N, anchors = 2N; números JSON)
  design_load: [2], vertical_load: [2], margin,                      (kN por anclaje; χ en m)
  crossing_length: [2], unbonded_geometric: [2], unbonded_length: [2], unbonded_governs: [2],
  bond_required: [2], bond_length: [2], anchor_length: [2], cover, strands: [2] | null,
  pile_reaction, embedment_min, embedment_min_without_active, embedment_adopted, embedment_fs,
  pile_moment, section_modulus_required, profile: texto | null, profile_section_modulus: cm³ | null,
  profile_diagonal: mm | null,
  feasible, reasons: [código],
  drilled_anchors, drilled_piles, drilled_total, drilled_total_adopted, objective     (null si es inviable),
  equations: ["MB-9", …, "MB-22"] }
```

Correspondencia con el oráculo (`oraculo_mb.json`, bloque `sintetico_s1`, claves de cada alternativa):

| Informe | Oráculo | Informe | Oráculo |
|---|---|---|---|
| `spacing`, `inclination` | `s`, `theta` | `pile_reaction` | `R_pila` |
| `piles`, `anchors` | `n_pilas`, `n_anclajes` | `embedment_min`, `embedment_adopted`, `embedment_fs` | `D_min`, `D_adoptado`, `FS_D_adoptado` |
| `design_load`, `vertical_load`, `margin` | `DL`, `V`, `chi` | `pile_moment`, `section_modulus_required` | `M_pila`, `S_req_cm3` |
| `crossing_length`, `unbonded_geometric`, `unbonded_length` | `L_cruce`, `Lf_geom`, `Lf` | `profile`, `profile_section_modulus` | `perfil`, `Sx_cm3` |
| `bond_required`, `bond_length`, `anchor_length` | `Lb_req`, `Lb`, `L_total` | `feasible`, `reasons` | `factible`, `razones` (mapa de códigos abajo) |
| `cover`, `strands` | `recubrimiento`, `torones` | `drilled_anchors`, `drilled_piles`, `drilled_total`, `drilled_total_adopted` | `perforacion_anclajes`, `perforacion_pilas`, `total`, `total_D_adoptado` |

Códigos: `bulbo_mayor_que_maximo` → `bond_exceeds_max`; `recubrimiento_insuficiente` → `cover_below_min`;
`sin_perfil` → `no_profile`; `espaciamiento_menor_que_3b` → `spacing_below_3b`. `embedment_min_without_active` se
compara con `D_min` del bloque `inicial_broms_clase` (diseño inicial). `objective` es `total` con el objetivo por
omisión.

**`assumptions`**, una entrada por cada uno de estos `id`, en este orden: `apparent_pressure` (método, FHWA §5.2.4 y
fig. 24b), `tributary_loads` (método, FHWA fig. 34), `surcharge` (dato, FHWA ap. A fig. A-2), `critical_plane`
(método, `α`, FHWA §5.3.2), `unbonded_margin` (método con `"auto"` o dato, `χ`, FHWA §5.3.4), `bond_transfer` (dato
o referencia a la tabla 6 con su cita y la justificación del documento), `bond_factor_of_safety` (dato),
`tendon_capacity` (método, 0,6·SMTS, FHWA §5.3.8), `allowable_bending` (método, `r·f_y`, FHWA §5.4.1),
`profile_catalog` (referencia, AISC Shapes Database v16.0, o «catálogo del documento»), `embedment` (método, Broms
con o sin activo, FHWA §5.5.2.1 y §5.5.3), `embedment_factor_of_safety` (dato) y `objective` (método, MB-23 con las
opciones usadas).

## 5. Errores y avisos

`WallError` (`crates/ogs-wall/src/error.rs`), con `Display` en español y el código como prefijo, como `OgsError`:
- `InvalidDocument { path, message }` → `"InvalidDocument: {path}: {message}"` (sin `path`: `"InvalidDocument: {message}"`).
- `Json(String)` → `"Json: el texto no es un JSON válido: {0}"`.

La CLI sale con código 2 y escribe el `Display` en stderr precedido de `ogs: `.

**Orden de validación:** (1) JSON válido; (2) la raíz es un objeto; (3) `format`; (4) `version`; (5) `units`;
(6) `wall.type`; (7) esquema por secciones, deserializando cada sección de primer nivel por separado desde un
`serde_json::Value` para que el `path` sea la sección (`""` para un campo desconocido en la raíz); (8) reglas de §3
en el orden de la tabla.

| Regla | `path` | `message` |
|---|---|---|
| Raíz no es objeto | `""` | `el documento debe ser un objeto JSON` |
| `format` | `format` | `se esperaba "opengeoslide-wall"` |
| `version` | `version` | `versión no admitida: "<v>"; este motor lee la 0.1` |
| `units` | `units` | `solo se admite "SI"` |
| `wall.type` | `wall.type` | `tipo de muro no admitido: "<t>"` |
| Esquema (campo desconocido, tipo, falta un campo, arreglo en vez de objeto) | sección de primer nivel o `""` | `el documento no coincide con el esquema: <mensaje de serde>` |
| Número positivo | ruta del campo | `debe ser mayor que 0` |
| Número no negativo | ruta del campo | `debe ser mayor o igual que 0` |
| `friction_angle` | ruta del campo | `debe estar entre 0 y 50 grados, sin incluirlos` |
| `cohesion` | ruta del campo | `solo se admite 0 en la versión 0.1 (arena sin cohesión)` |
| `ground.water` | `ground.water` | `solo se admite "none" en la versión 0.1` |
| `anchors.rows` | `anchors.rows` | `se requieren exactamente 2 filas de anclajes (hay <n>)` |
| Profundidades | `anchors.rows[0].depth` si `z₁ ≤ 0` o `z₁ ≥ z₂`; `anchors.rows[1].depth` si `z₂ ≥ H` | `las profundidades deben cumplir 0 < z₁ < z₂ < H` |
| `anchors.inclination` y la grilla de `θ` | ruta del campo | `debe estar entre 0 y 45 grados` |
| `strand_smts` ausente | `anchors.tendon.strand_smts` | `es obligatorio con type "strand"` |
| `strand_smts` con barra | `anchors.tendon.strand_smts` | `no corresponde con type "bar"` |
| Tabla 6 | `anchors.bond.ultimate_transfer` | `combinación no válida de la tabla 6 de FHWA: soil "<s>" con density "<d>"` |
| `max_length` | `anchors.bond.max_length` | `debe ser mayor o igual que min_length` |
| `allowable_ratio` | `pile.allowable_ratio` | `debe ser mayor que 0 y como máximo 1` |
| Holgura | `pile.radial_clearance` | `la holgura deja sin espacio útil la perforación (b − 2·holgura ≤ 0)` |
| Catálogo propio | `pile.catalog` | `el catálogo debe tener al menos un perfil` / `id repetido: "<id>"` |
| Broms imposible | `pile.embedment.factor_of_safety` | `con este factor de seguridad el pasivo reducido no supera al activo (3·K_P/FS ≤ K_A): no hay empotramiento finito` |
| Grilla | `optimization.<spacing｜inclination>` | `from debe ser menor o igual que to` / `step debe ser mayor que 0` / `la grilla admite como máximo 6 decimales` / `to − from debe ser múltiplo de step` / `la grilla tiene más de 10000 alternativas` |
| Resultado no finito | ruta del campo del informe | `resultado no finito; revise los datos del documento` |

**Avisos** (`warnings`, en este orden cuando aparecen):

| `code` | Cuándo | `path` |
|---|---|---|
| `structural_checks_not_covered` | Siempre: no se revisan etapas constructivas, pandeo, conexiones, capacidad axial de las pilas, deformaciones, estabilidad global ni sismo | `""` |
| `optimum_near_tie` | MB-24 | `optimization` |
| `inclination_below_10` | `anchors.inclination < 10` o algún `θ` de la grilla `< 10` (FHWA §5.3.6: la inyección por gravedad no es habitual) | el campo que lo provoca |
| `bond_density_mismatch` | Hay `spt_n` y no cae en el rango de la fila elegida de la tabla 6 | `anchors.bond.ultimate_transfer.spt_n` |
| `embedment_governed_by_step` | En el diseño del documento, `D_adopt − D_mín ≥ 0,5·Δ_D` (el plan decía «más de un paso», que el techo hace imposible) | `pile.embedment.length_step` |

## 6. Oráculos y tolerancias

### 6.1 Fixture público

`crates/ogs-wall/tests/data/oraculo_mb.json`, generado por `verification/wall/oraculo.py` (copia del oráculo del
plan **sin** el caso académico, sin la lámina del curso y sin `--csv`). Debe ser byte a byte igual a la salida
`--publico` del oráculo del plan (`verification/wall/test_oraculo_mb.py` lo regenera y compara). Control del
coordinador en cada integración (fuera de las pruebas versionadas): ningún archivo versionado nombra el curso ni el
caso académico, ni trae sus cifras.

### 6.2 Valores

**O1, publicado: FHWA-IF-99-015, apéndice A, Ejemplo de Diseño 1** (bloque `fhwa_ejemplo_1`, `comparacion`): `p_e`
43,6 (0,5 %); `p_s` 3,2 (3 %); `T_H1` 168 y `T_H2` 172 (0,5 %); `R` 37 (2 %); `M₁` 76 y `M₂₃` 66 (1 %); `DL₁` 435 y
`DL₂` 445 kN (0,5 %); bulbo requerido máximo 8,9 m (1 %); `S_req` 0,001001 y 0,001393 m³ con 345 y 248 MPa (1 %);
largos libres geométricos 5,7 y 3,9 m con `χ` = 2,0 (1 %); 3 torones admiten 469 kN (0,2 %). Su empotramiento sale de
Wang-Reese: no es oráculo de Broms.

**O4, regresión entre dos implementaciones: S1** (bloque `sintetico_s1`). Tolerancia `1e-9` relativa en cada número;
viabilidad, razones y perfil exactos. Cifras medidas por el coordinador sobre el fixture:
- presiones: `T_H1` = 116,69678761362096, `T_H2` = 124,7872886374503, `R` = 25,953743493253786, `M₁` =
  34,575801764507915, `M₂₃` = 42,00346933631954;
- diseño inicial (2,4 m; 15°): `L_f1` = 6,43199892392194 (gobierna el recubrimiento, que queda en 4,5), `D_mín` =
  1,4753663804251507 con activo y 1,1608627686331454 sin activo, perfil `W16x26`, objetivo 1550,1093427825776;
- barrido: 45 alternativas, 36 viables, 9 inviables, todas por `bond_exceeds_max` (entre ellas 3,6 m y 30°); el
  recubrimiento gobierna en **17** alternativas (el plan decía 21; medido: 17, todas con `θ` de 10° o 15°);
- óptimo 3,4 m y 15° con 1263,8224951148752; segunda 3,2 m y 20° con 1322,1577771682541 (`gap_ratio` 0,0461: sin
  `optimum_near_tie`).

**O5, propiedades:** `T_H1 + T_H2 + R = P_ap + p_s·H` (1e-12); `P_ap = 1,3·P_R`; presión no negativa en 200 puntos
y continua en `z_a` y `z_b`; el residuo de MB-19 en `D_mín` es nulo (1e-9 relativo a `R·s`); `D_mín` crece con `s`;
`DL` es proporcional a `s`; la grilla no tiene duplicados e incluye los extremos; dos corridas dan la misma cadena.

### 6.3 Regresión privada (fuera del repositorio)

`crates/ogs-wall/tests/mb_private.rs`, con `#[ignore = "requiere OGS_MB_PRIVADO"]`. La variable apunta a un manifiesto
JSON fuera del repositorio, `{ "oraculo": <ruta>, "bloque": <clave>, "documento": <ruta>, "broms": <clave> }` (rutas
relativas a la carpeta del manifiesto). **El archivo de prueba no contiene ninguna cifra, nombre ni dato del caso:**
todo lo lee del manifiesto y del oráculo. Compara las 45 alternativas (1e-9), la viabilidad, el óptimo, el
`ranking` de cada variante del bloque `variantes` (por omisión, sin activo, conteo lineal, tramo libre mínimo de 3 m y
bulbo sin redondear, este último contra `sensitivity`), el aviso `optimum_near_tie` cuando el oráculo da una brecha
menor que 0,5 %, y el Broms sin activo del bloque `broms` (2 %). El coordinador mantiene el manifiesto en
`.hermes/plans/2026-11-29-muro-berlines/privado_mb.json`.

## 7. Paquetes, propiedad y puertas de la etapa 1

| Paquete | Dueño único de | Depende de |
|---|---|---|
| P0.5 | `verification/wall/**`, `crates/ogs-wall/tests/data/oraculo_mb.json` | contrato |
| M1 | `Cargo.toml` raíz (`members`, `default-members`), `Cargo.lock`, `crates/ogs-wall/{Cargo.toml, src/lib.rs, src/error.rs, src/model.rs, src/num.rs, src/catalog.rs, src/report.rs}`, los esbozos de `src/{pressure, anchors, pile, design, sweep}.rs`, `tests/mb_types.rs`, `tests/data/*.ogw.json` | contrato |
| M2 | `src/pressure.rs`, `tests/mb_pressure.rs` | M1 |
| M3 | `src/anchors.rs`, `tests/mb_anchors.rs` | M1 |
| M4 | `src/pile.rs`, `tests/mb_pile.rs` | M1 |
| M5 | `src/design.rs`, `src/sweep.rs`, `tests/mb_sweep.rs`, `tests/mb_private.rs` | M2, M3, M4, P0.5 |
| M6 | `src/report.rs` (armado de `assumptions` y `warnings`), `tests/mb_report.rs` | M5 |

**Firmas congeladas de los esbozos** (M1 las escribe con `todo!("MB-M<n>")` en el cuerpo; el dueño las implementa
sin cambiarlas; un cambio de firma es una enmienda):

```rust
// src/num.rs (M1 lo implementa completo)
pub fn ceil_step(v: f64, step: f64) -> f64;            // ⌈v/step − 1e-9⌉·step
pub fn ceil_count(v: f64) -> f64;                      // ⌈v − 1e-12⌉
pub fn grid(from: f64, to: f64, step: f64) -> Result<Vec<f64>, String>; // §2.5; Err con el mensaje de §5

// src/pressure.rs (M2)
pub fn rankine_ka(phi_deg: f64) -> f64;
pub fn rankine_kp(phi_deg: f64) -> f64;
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Envelope { pub h: f64, pub z1: f64, pub z2: f64, pub pe: f64, pub ps: f64 }
impl Envelope {
    pub fn new(h: f64, z1: f64, z2: f64, gamma: f64, phi_deg: f64, surcharge: f64) -> Self;
    pub fn breaks(&self) -> (f64, f64);                // (z_a, z_b)
    pub fn pressure(&self, z: f64) -> f64;             // MB-4 + MB-5
    pub fn resultant(&self, a: f64, b: f64) -> f64;    // ∫ p dz exacta
    pub fn tributary(&self) -> (f64, f64, f64);        // (T_H1, T_H2, R), MB-6
    pub fn moments(&self) -> (f64, f64);               // (M₁, M₂₃), MB-7 y MB-8
}
pub fn apparent_resultant(gamma: f64, phi_deg: f64, h: f64) -> f64;  // P_ap
pub fn rankine_resultant(gamma: f64, phi_deg: f64, h: f64) -> f64;   // P_R

// src/anchors.rs (M3)
pub fn critical_angle(phi_deg: f64) -> f64;            // α en grados
pub fn margin_auto(h: f64) -> f64;                     // máx(1,5; H/5)
pub fn crossing_length(h: f64, z: f64, phi_deg: f64, theta_deg: f64) -> f64;
#[derive(Debug, Clone, Copy, PartialEq)] pub struct Unbonded { pub geometric: f64, pub adopted: f64 }
pub fn unbonded(h: f64, z: f64, phi_deg: f64, theta_deg: f64, margin: f64, min_len: f64) -> Unbonded;
#[derive(Debug, Clone, Copy, PartialEq)] pub struct Bond { pub required: f64, pub adopted: f64, pub exceeds_max: bool }
pub fn bond(dl: f64, fs: f64, q_ult: f64, min_len: f64, max_len: f64, step: Option<f64>) -> Bond; // None: sin redondeo (MB-25)
#[derive(Debug, Clone, Copy, PartialEq)] pub enum CoverError { Unreachable { cover: f64 } }
pub fn cover_fix(z1: f64, lf1: f64, lb1: f64, theta_deg: f64, min_cover: f64) -> Result<(f64, f64), CoverError>; // (L_f1, c)
pub fn strands(dl: f64, smts: f64) -> u32;

// src/pile.rs (M4)
pub fn section_modulus_required(m_pile_knm: f64, fy_mpa: f64, ratio: f64) -> f64;   // cm³
pub fn select_profile<'a>(s_req_cm3: f64, shaft_m: f64, clearance_m: f64, catalog: &'a [Profile]) -> Option<&'a Profile>;
pub fn broms(r_pile: f64, b: f64, gamma1: f64, h: f64, gamma2: f64, phi2_deg: f64, fs: f64, with_active: bool) -> f64;
pub fn broms_fs(d: f64, r_pile: f64, b: f64, gamma1: f64, h: f64, gamma2: f64, phi2_deg: f64, with_active: bool) -> f64;

// src/catalog.rs (M1 lo implementa completo)
pub struct Profile { pub id: String, pub section_modulus: f64, pub depth: f64, pub flange_width: f64 } // cm³, mm, mm
impl Profile { pub fn diagonal(&self) -> f64; }        // mm
pub fn builtin_w_shapes() -> Vec<Profile>;             // §2.3 y D8, ordenado por section_modulus
pub const BUILTIN_W_SHAPES_SOURCE: &str = "AISC Shapes Database v16.0";
// enums serde snake_case de la tabla 6: Table6Soil, Table6Density; y
pub fn table6(soil: Table6Soil, density: Table6Density) -> Option<Table6Row>; // Table6Row { transfer: f64, spt: (u32, u32) }
pub const TABLE6_SOURCE: &str = "FHWA-IF-99-015 (GEC 4), §5.3.6, tabla 6";

// src/design.rs (M5)
pub fn run(doc: &crate::model::SoldierPileDocument) -> Result<crate::report::Report, crate::error::WallError>;

// src/lib.rs (M1)
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub fn parse(input: &str) -> Result<Document, WallError>;      // JSON, esquema y reglas de §5
pub fn design(doc: &Document) -> Result<Report, WallError>;    // valida y despacha según el tipo
pub fn design_json(input: &str) -> Result<String, String>;     // parse + design + to_string_pretty; Err = Display
```

`Document` es un `enum` con una variante por `wall.type` (en la v0.1, `SoldierPile(SoldierPileDocument)`), elegida
leyendo `wall.type` del `serde_json::Value` antes de deserializar; la Parte 2 agrega variantes sin tocar las
existentes. Catálogo propio: AISC v16.0 en pulgadas (`S_x`, `d`, `b_f`): W16x26 (38,4; 15,7; 5,50), W14x30 (42,0;
13,8; 6,73), W16x31 (47,2; 15,9; 5,53), W18x35 (57,6; 17,7; 6,00), W18x40 (68,4; 17,9; 6,02); cm³ = in³·2,54³ y
mm = in·25,4. El `id` va en ASCII (`W14x30`).

**Puertas de cada paquete de la etapa 1** (literal; `env -u PYTHONPATH -u PYTHONHOME` delante de todo `python3`):
- `cargo fmt --all --check`
- `cargo clippy --workspace --exclude ogs-py --all-targets -- -D warnings`
- `cargo test -p ogs-wall --release --no-fail-fast`
- `git diff --name-only mb-integracion...HEAD` solo muestra archivos del paquete;
  `git diff mb-integracion...HEAD | grep '^+' | grep -c '/ho[m]e/'` da 0.
- `ogs-core` no cambia: `git diff --stat mb-integracion...HEAD -- crates/ogs-core crates/ogs-cli crates/ogs-wasm crates/ogs-py schema apps` vacío.

La identidad del motor LEM (`verification/tools/identity_vs_baseline.py`) y las puertas completas las corre el
coordinador en cada integración.

## P2. Parte 2

`[pendiente: paquete T0.1, después de X46]`. Mientras tanto rige el plan, §12.

## Herramientas

- Puertas completas: `~/.hermes/profiles/open-geoslide/skills/software-development/slope-stability-lem-engine/scripts/opengeoslide-gates.sh`.
- Puertas de una rama web: `…/slope-stability-lem-engine/scripts/opengeoslide-web-gates.sh`.
- Regresión de Chrome: `…/slope-stability-lem-engine/scripts/opengeoslide-chrome-regression.sh`.
- Cadena del release: `…/slope-stability-lem-engine/scripts/opengeoslide-release-chain.sh`.
- Panel de escritores: `~/.hermes/profiles/open-geoslide/skills/software-development/delegated-codebase-orchestration/scripts/writers-panel.py`.
- Binario base de identidad (0.7.0): `~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs` (sha256 en `SHA256SUMS` junto a él).

## Enmiendas

(ninguna todavía)
