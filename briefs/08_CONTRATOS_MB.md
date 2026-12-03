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
| D1 | El diseño vive en un crate nuevo, `crates/ogs-wall`, que no depende de `ogs-core` (salvo como `dev-dependency`, D12 en §P2.1). | Cerrada (coordinador) |
| D2 | Documento propio: `"format": "opengeoslide-wall"`, extensión `.ogw.json`, versión 0.1 (Parte 1) y 0.2 (Parte 2), esquema `schema/ogw-0.1.schema.json` (y luego `ogw-0.2`). | Cerrada |
| D3 | Alcance de la v0.1: arena seca sin cohesión, terreno horizontal, muro vertical, exactamente dos filas de anclajes, sobrecarga uniforme opcional, unidades SI. Lo demás es un error con ruta, nunca una extrapolación. | Cerrada |
| D4 | Interfaces: CLI y WASM en la etapa 2; Python en el cierre. | Cerrada |
| D5/U2 | Broms por omisión **con** el empuje activo bajo el fondo (FHWA §5.5.3); el informe trae siempre también la variante sin activo. | **Provisional** (recomendación; el usuario no respondió aún) |
| D6 | Función objetivo: `N·(H + D_mín + ΣL)`, `N = ⌈L_muro/s⌉`; desempate por menor `s` y luego menor `θ`. Opciones `embedment: "adopted"` y `count: "linear"`. | Cerrada |
| D7 | Integración en la web: conmutador `?herramienta=muros` en `apps/web/src/main.tsx`, sin tocar `src/editor/**`. | Cerrada por MB-E1 (evidencia X45) |
| D8 | Catálogo: cinco perfiles W de AISC Shapes Database v16.0, con cita, más un catálogo propio en el documento. | Cerrada |
| D12 | Contraste con `ogs-core` como `dev-dependency` de `ogs-wall` (Parte 2, X4). | Cerrada |
| P0.2 | `ogs-wall` **se publica** en crates.io junto con `ogs-core` y `ogs-cli` (es dependencia de `ogs-cli`; `release.yml` corre `cargo publish --workspace --dry-run --locked`). No lleva `publish = false`. La dependencia de `ogs-cli` se escribe `ogs-wall = { version = "0.7.0", path = "../ogs-wall" }`. El wheel lo incorpora en la etapa 5. | Cerrada |
| U1 | El caso académico **no entra al repositorio**: el ejemplo público es el de FHWA, y las pruebas del repositorio usan FHWA y los casos sintéticos. La regresión contra el caso académico es privada (§6.3). Ningún archivo versionado nombra el curso ni trae sus cifras. | **Provisional** (recomendación) |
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
| MB-15 | Recubrimiento del centro del bulbo superior (MB-E4): con `θ > 0`, `L_f1 ← máx(L_f1; (c_mín − z₁)/sin θ − L_b1/2)` y `c = z₁ + (L_f1 + L_b1/2)·sin θ`. Con `θ = 0`: `c = z₁`, sin corrección. Inviable (`cover_below_min`) si `c < c_mín − 1e-9` | FHWA §5.3.7 |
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
| `meta.id`, `meta.title` vacíos (MB-E5) | `meta.id` o `meta.title` | `no puede estar vacío` |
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
plan **sin** el caso académico, sin el ejemplo docente de Broms y sin `--csv`). Debe ser byte a byte igual a la salida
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

## P2. Parte 2: muro en voladizo, empujes sísmicos y tablestaca en voladizo (paquete T0.1)

Congelada con la exploración X46 (`docs/mb/exploracion/X46.md`). Especificación ejecutable:
`verification/wall/oraculo_t1.py` (copia pública del oráculo de la Parte 2, paquete T0.3). Donde este texto y el código
difieran, manda el código y el coordinador lo corrige con una enmienda.

### P2.1 Decisiones

| ID | Decisión |
|---|---|
| D9 | Tres valores nuevos de `wall.type` en el formato 0.2: `cantilever_retaining`, `earth_thrust` y `cantilever_sheet_pile`. Un documento 0.2 de tipo `soldier_pile_lagging` da el mismo informe que el 0.1 (salvo `document_version`); un tipo nuevo con `"version": "0.1"` es un error con `path` `version`. |
| D10 | Pasivo de Coulomb con cohesión: el informe trae siempre los dos casos (MV-4a y MV-4b); `stability.passive.coulomb_cohesion` solo marca cuál es el caso por omisión (`default_case`). |
| D11 | `ΔP_AE` se informa como magnitud (`P_AE − P_A`) y como componente horizontal; Seed y Whitman se informa aparte. |
| D12 | `ogs-core` entra como `dev-dependency` de `ogs-wall` solo para la prueba de contraste X4. |
| D13 | Tablestaca: arena homogénea sin cohesión, Rankine, con el agua al mismo nivel a ambos lados entre el coronamiento y el fondo de la excavación, o sin agua. |
| D14 (nueva, de X46) | **Sobrecarga uniforme en el muro en voladizo** (`ground.surcharge`, kPa): agrega el empuje `K_A·q·H` a media altura del plano del talón y **no** cuenta el peso de la sobrecarga sobre el talón, como Craig (7.ª ed., ejemplo 6.4, tabla 6.3). Habilita el único ejemplo de libro verificado con FS de deslizamiento y de volcamiento (O12). En el barrido sísmico la sobrecarga no entra: aviso `surcharge_not_in_seismic`. |
| D15 (nueva) | Roce en las interfaces del muro en voladizo: `interface.wall_friction_ratio` (`δ_a = r_w·φ′₁`) **o** `interface.wall_friction` (grados), y `interface.base_friction_ratio` (`δ_b = r_b·φ′₂`) **o** `interface.base_friction` (grados); exactamente uno de cada par. El pasivo de Coulomb usa `δ_p = δ_b`, como el oráculo. |
| D16 (nueva) | Sin el momento del pasivo en el volcamiento: el campo `passive.in_overturning` del plan **no** existe en la v0.2 (no hay oráculo para el brazo del pasivo con llave). El pasivo entra solo en el deslizamiento. |

### P2.2 Empujes

| Ec. | Expresión | Fuente |
|---|---|---|
| EM-1 | Rankine: `K_A`, `K_P` de MB-1 (`pressure::rankine_ka`, `rankine_kp`) | Rankine |
| EM-2 | Coulomb activo: `K_A = cos²φ / {cos δ·[1 + √(sin(φ+δ)·sin φ / cos δ)]²}` | Coulomb, muro vertical y relleno horizontal |
| EM-3 | Coulomb pasivo: igual con `1 − √(…)` | Ídem |
| EM-4 | Mononobe-Okabe: `ψ = atan[k_h/(1 − k_v)]`; si `φ < ψ`, sin solución (`None`); si no, `K_AE = cos²(φ − ψ) / {cos ψ·cos(δ + ψ)·[1 + √(sin(φ+δ)·sin(φ−ψ)/cos(δ+ψ))]²}` y `P_AE = ½·K_AE·γ·H²·(1 − k_v)` | Kramer (1996) |
| EM-5 | `P_A = ½·K_A(Coulomb)·γ·H²` (sin `k_v`); `ΔP_AE = P_AE − P_A`; horizontal `ΔP_AE·cos δ`; altura de la resultante `h = (P_A·H/3 + ΔP_AE·0,6H)/P_AE`; momento volcante `P_AE·cos δ·h`; límite `k_h,lím = tan φ·(1 − k_v)` | Kramer (1996), ej. 11.1 |
| EM-6 | Seed y Whitman: `ΔP_AE ≈ ½·γ·H²·¾·k_h` (sin `k_v`) | Seed y Whitman (1970) |

Firmas (`src/earth.rs`, paquete E1): `pub use crate::pressure::{rankine_ka, rankine_kp};`,
`pub fn coulomb_ka(phi_deg, delta_deg) -> f64`, `pub fn coulomb_kp(phi_deg, delta_deg) -> f64`,
`pub fn mononobe_okabe_kae(phi_deg, delta_deg, kh, kv) -> Option<f64>`, `pub fn seed_whitman_delta_kae(kh) -> f64`
(`0,75·k_h`). Barrido (`src/seismic.rs`, E2): `pub fn sweep(height, gamma, phi_deg, delta_deg, kh: &[f64], kv) ->
SeismicTable` con `static_thrust`, `kh_limit` y una fila por `k_h` (§P2.6).

### P2.3 Muro en voladizo

Origen `O`: arista inferior de la puntera. `B = toe + stem.thickness + heel` (en ese orden, como el oráculo) y
`H = stem.height + base.thickness`.

| Ec. | Expresión |
|---|---|
| MV-1 | Pesos y brazos: vástago `γ_c·t·h_v` en `toe + t/2`; losa `γ_c·B·e` en `B/2`; llave `γ_c·w_k·d_k` en `offset + w_k/2`; suelo sobre el talón `γ₁·heel·h_v` en `toe + t + heel/2`. `W = Σ`, `M_W = Σ W·x` |
| MV-2 | Activo en el plano vertical del talón, altura `H`. Rankine: `P_Ah = ½K_A γ₁ H²`, `P_Av = 0`. Coulomb: `P_A = ½K_A,c(φ′₁, δ_a) γ₁ H²`, `P_Ah = P_A cos δ_a`, `P_Av = P_A sin δ_a`, `P_Av` en `x = B` |
| MV-2b | Sobrecarga (D14): Rankine `P_qh = K_A·q·H`, `P_qv = 0`; Coulomb `P_q = K_A,c·q·H`, `P_qh = P_q cos δ_a`, `P_qv = P_q sin δ_a` en `x = B`; brazo de `P_qh`: `H/2` |
| MV-3 | Profundidad del pasivo `D_p`: `"to_key_bottom"` → `front_cover + key.depth` (0 sin llave); `"to_base_bottom"` → `front_cover`; un número → ese número. Rankine: `P_Ph = ½K_P γ₂ D_p² + 2c′₂√K_P·D_p`, `P_Pv = 0` |
| MV-4a | Coulomb, estados correspondientes: `K_Ph = K_P,c(φ′₂, δ_b)·cos δ_b`; `P_Ph = ½K_Ph γ₂ D_p² + c′₂(K_Ph − 1)/tan φ′₂·D_p`; adhesión `a = c′₂·tan δ_b/tan φ′₂`; `P_Pv = P_Ph tan δ_b + a·D_p` (hacia arriba sobre el muro) |
| MV-4b | Coulomb, cuña plana: `P_Ph = mín_θ Ph(θ)` con `Ph(θ) = [(W_c + a·D_p + C sin θ)·tan(θ+φ′₂) + C cos θ]/[1 − tan δ_b·tan(θ+φ′₂)]`, `W_c = γ₂D_p²/(2 tan θ)`, `C = c′₂D_p/sin θ`, `a = 0`, en `θ ∈ (1e-6, π/2 − φ′₂ − δ_b − 1e-6)` (sección áurea de 200 pasos o cualquier minimizador que dé el mismo mínimo con 1e-9); `P_Pv = P_Ph tan δ_b + a·D_p`. Con `a` de MV-4a, la cuña reproduce MV-4a (prueba). `wedge_angle` en grados |
| MV-5 | `N = W + P_Av + P_qv − P_Pv`; `FS_desl = (N tan δ_b + c_a·B + ρ·P_Ph)/(P_Ah + P_qh)`; sin pasivo: `((W + P_Av + P_qv) tan δ_b + c_a·B)/(P_Ah + P_qh)`. `ρ = passive.reduction` (0 < ρ ≤ 1, por omisión 1) multiplica solo a `P_Ph`; `c_a = interface.base_adhesion` (kPa, por omisión 0) |
| MV-6 | `FS_volc = (M_W + (P_Av + P_qv)·B)/(P_Ah·H/3 + P_qh·H/2)` (sin pasivo, D16) |

Con `D_p = 0` el pasivo es nulo en los tres casos. Casos del informe, siempre en este orden: `rankine`,
`coulomb_corresponding_states` y `coulomb_wedge_without_adhesion`, filtrados por `stability.theories`.

### P2.4 Tablestaca en voladizo

Con agua: `L₁ = water.depth`, `L₂ = retained_height − L₁`, `γ′ = γ_sat − γ_w`. Sin agua (`"water": "none"`):
`L₁ = retained_height`, `L₂ = 0` y `γ′ = γ` (equivale al oráculo con `γ_sat = γ + γ_w`).

| Ec. | Expresión |
|---|---|
| TV-1 | `K_A`, `K_P` de Rankine; `K_Pd = K_P/FS_p`; `k = γ′·(K_Pd − K_A)` |
| TV-2 | `σ′₁ = K_A γ L₁`; `σ′₂ = K_A(γL₁ + γ′L₂)` |
| TV-3 | `L₃ = σ′₂/k` |
| TV-4 | `P` = área del diagrama hasta `L₃` (cuatro triángulos y rectángulos del oráculo, `sheet_pile`, lista `areas`); `z̄` = distancia de su resultante al punto de presión nula |
| TV-5 | `σ′₅ = (γL₁ + γ′L₂)K_Pd + γ′L₃(K_Pd − K_A)` |
| TV-6 | `L₄⁴ + A₁L₄³ − A₂L₄² − A₃L₄ − A₄ = 0`; `A₁ = σ′₅/k`, `A₂ = 8P/k`, `A₃ = 6P(2z̄k + σ′₅)/k²`, `A₄ = P(6z̄σ′₅ + 4P)/k²`; raíz positiva por bisección (200 pasos) en `[0, hi]`, con `hi` duplicado desde 1 hasta que el polinomio sea ≥ 0; `D = L₃ + L₄` |
| TV-7 | `σ′₃ = kL₄`; `σ′₄ = σ′₅ + kL₄`; `L₅ = (σ′₃L₄ − 2P)/(σ′₃ + σ′₄)` |
| TV-8 | `z′ = √(2P/k)`; `M_máx = P(z̄ + z′) − kz′³/6`, a `L₁ + L₂ + L₃ + z′` del coronamiento |
| TV-9 | Residuos de la presión neta por tramos (oráculo, `net`): fuerza, momento al pie, corte en la profundidad de `M_máx` y `M_máx` integrado. Se integran **exactamente** por tramos lineales; deben ser menores que `1e-9·P` (fuerzas) y `1e-9·P·(H + D)` (momentos), y el integrado igual a TV-8 con 1e-9 |

`D_adopt = D·(1 + embedment_increase)`; `total_length = retained_height + D_adopt`. Diagrama (seis puntos del
oráculo, `diagrama`): `(0, 0)`, `(L₁, σ′₁)`, `(L₁+L₂, σ′₂)`, `(L₁+L₂+L₃, 0)`, `(H + D − L₅, −σ′₃·(D − L₅ − L₃)/L₄)` y
`(H + D, σ′₄)`; presión positiva hacia la excavación. Sin agua, el punto `(L₁, σ′₁)` coincide con `(L₁+L₂, σ′₂)`
y se informa igual (seis puntos).

### P2.5 Formato 0.2

`"version": "0.2"`. Campos comunes (`format`, `units`, `meta`) como en la 0.1. Los objetos rechazan campos
desconocidos y arreglos posicionales.

**`cantilever_retaining`**

| Campo | Unidad | Obligatorio / omisión | Regla |
|---|---|---|---|
| `wall.unit_weight` | kN/m³ | obligatorio | `> 0` |
| `wall.stem.height`, `wall.stem.thickness` | m | obligatorios | `> 0` |
| `wall.base.thickness`, `toe`, `heel` | m | obligatorios | espesor `> 0`; `toe`, `heel` `≥ 0` |
| `wall.key.depth`, `width`, `offset` | m | `key` opcional | `depth`, `width` `> 0`; `offset ≥ 0` y `offset + width ≤ B` |
| `ground.backfill` | `{ unit_weight, friction_angle, cohesion }` | obligatorio | `γ > 0`; `0 < φ < 50`; `cohesion = 0` |
| `ground.foundation` | ídem | obligatorio | `γ > 0`; `0 < φ < 50`; `cohesion ≥ 0` |
| `ground.front_cover` | m | obligatorio | `≥ 0` |
| `ground.surcharge` | kPa | por omisión 0 | `≥ 0` |
| `ground.water` | `"none"` | obligatorio | |
| `interface.wall_friction_ratio` o `wall_friction` | — o ° | uno de los dos | razón en `[0, 1]`; ángulo en `[0, φ′₁]` |
| `interface.base_friction_ratio` o `base_friction` | — o ° | uno de los dos | razón en `[0, 1]`; ángulo en `[0, φ′₂]` |
| `interface.base_adhesion` | kPa | por omisión 0 | `≥ 0` |
| `stability.theories` | `["rankine"｜"coulomb", …]` | obligatorio | no vacío, sin repetidos |
| `stability.passive.depth` | `"to_key_bottom"｜"to_base_bottom"` o m | por omisión `"to_key_bottom"` | número `≥ 0` |
| `stability.passive.reduction` | — (`ρ`) | por omisión 1 | `0 < ρ ≤ 1` |
| `stability.passive.coulomb_cohesion` | `"corresponding_states"｜"wedge_without_adhesion"` | por omisión `"corresponding_states"` | |
| `seismic` | objeto | opcional | ver `earth_thrust` |

**`earth_thrust`**: `wall.height` (m, `> 0`); `ground.backfill` (como arriba); `ground.water: "none"`;
`interface.wall_friction` (°, `[0, φ′₁]`); `seismic` obligatorio.

**`seismic`** (en los dos tipos): `kh` como grilla `{ from, to, step }` (§2.5) o como arreglo no vacío de números
`≥ 0`; `kv` en `(−1, 1)` (por omisión 0); `methods` subconjunto no vacío de `["mononobe_okabe", "seed_whitman"]`. En
el muro en voladizo el barrido usa `H` del plano del talón, `γ₁` y `δ_a`.

**`cantilever_sheet_pile`**: `wall.retained_height` (m, `> 0`); `ground.soil` `{ unit_weight, unit_weight_sat,
friction_angle, cohesion }` (`γ > 0`; `γ_sat > γ_w` con agua; `0 < φ < 50`; `cohesion = 0`); `ground.water`
`"none"` o `{ depth (m, en [0, retained_height]), unit_weight (kN/m³, por omisión 9,81, > 0) }`; `design.theory`
`"rankine"`; `design.passive_factor_of_safety` (`≥ 1`, por omisión 1); `design.embedment_increase` (`≥ 0`, por
omisión 0). Sin agua, `unit_weight_sat` es opcional y no se usa.

Mensajes de error nuevos (además de los de §5, que se reutilizan con su texto): `version` →
`el tipo "<t>" pide "version": "0.2"`; un par de roce con los dos o ninguno →
`indique exactamente uno de wall_friction_ratio y wall_friction` (ídem `base_…`); la llave →
`la llave debe quedar bajo la losa (offset + width ≤ B)`; `kv` → `debe estar entre −1 y 1, sin incluirlos`; el agua
de la tablestaca → `debe estar entre 0 y retained_height`; `theories` vacío o repetido →
`indique una o dos teorías distintas`.

### P2.6 Informe 0.2

Comunes: `engine`, `document_version`, `wall_type`, `assumptions`, `warnings`. Según el tipo, uno o dos bloques:
- `stability` (`cantilever_retaining`): `geometry { b, h, passive_depth }`, `weights [{ part: "stem"｜"base"｜"key"｜"soil_over_heel", weight, arm, moment }]`
  (sin la llave si no hay), `total_weight`, `resisting_moment_of_weights`, `coefficients { ka_rankine, kp_rankine,
  ka_coulomb, kp_coulomb, kph_coulomb, delta_active, delta_base, adhesion_corresponding_states }`, `default_case` y
  `cases [{ id, active_h, active_v, surcharge_h, surcharge_v, passive_h, passive_v, normal, fs_sliding,
  fs_sliding_without_passive, resisting_moment, overturning_moment, fs_overturning, wedge_angle (null salvo MV-4b) }]`.
- `seismic` (`earth_thrust`, y `cantilever_retaining` con `seismic`): `height`, `delta`, `kv`, `static_thrust`
  (`P_A`), `kh_limit`, `rows [{ kh, psi, kae, pae, delta_pae, delta_pae_horizontal, delta_pae_seed_whitman,
  resultant_height, overturning_moment, status: "ok"｜"no_solution" }]` (con `no_solution`, los campos de
  Mononobe-Okabe van `null` y el de Seed y Whitman se informa igual); `methods` indica qué columnas son del documento.
- `sheet_pile` (`cantilever_sheet_pile`): `ka, kp_design, gamma_submerged, l1, l2, sigma1, sigma2, l3, p, zbar, sigma5,
  a1, a2, a3, a4, l4, embedment, sigma3, sigma4, l5, z_prime, max_moment, max_moment_depth, embedment_adopted,
  total_length, diagram [[z, p]; 6], residuals { force, moment_at_toe, shear_at_max_moment, max_moment_integrated }`.

Correspondencia con el oráculo: `PA_h, PA_v, PP_h, PP_v, N, FS_deslizamiento, FS_deslizamiento_sin_pasivo,
M_resistente, M_volcante, FS_volcamiento` → `active_h, active_v, passive_h, passive_v, normal, fs_sliding,
fs_sliding_without_passive, resisting_moment, overturning_moment, fs_overturning`; `PQ_h, PQ_v` →
`surcharge_h, surcharge_v` (el oráculo solo las escribe con sobrecarga); `rankine`, `coulomb_estados_correspondientes`,
`coulomb_cuna_sin_adhesion` → los tres `id`; en el barrido `kh, psi, KAE, PAE, dPAE, dPAE_horizontal,
dPAE_seed_whitman` → `kh, psi, kae, pae, delta_pae, delta_pae_horizontal, delta_pae_seed_whitman`; en la tablestaca
`Ka, Kp, gamma_sumergido, sigma1 … sigma5, L3, P, zbar, A1 … A4, L4, D, L5, z_prima, z_Mmax_desde_coronamiento, Mmax,
largo_total, diagrama` → los campos de arriba (`largo_total` = `total_length` con incremento 0).

**Avisos nuevos:** `structural_checks_not_covered` (siempre; en estos tipos: sin capacidad de soporte ni
excentricidad, sin diseño estructural y sin estabilidad global), `coulomb_passive_with_wall_friction` (se usa EM-3 con
`δ_b > φ′₂/3`), `mononobe_okabe_no_solution` (alguna fila `no_solution`), `seismic_near_limit` (algún `k_h > 0,8·k_h,lím`
con solución) y `surcharge_not_in_seismic` (D14).

### P2.7 Oráculos

Fixture público `crates/ogs-wall/tests/data/oraculo_mb2.json`, generado por `verification/wall/oraculo_t1.py`. Sus
bloques `kramer_ejemplo_11_1`, `das_tablestaca_en_arena`, `sintetico_s2_muro` y `sintetico_s3_tablestaca` son byte a byte
los de la salida `--publico` del oráculo del plan (se comparan bloque por bloque). Bloques nuevos de T0.3:
`craig_ejemplo_6_4`, `bs8110_ejemplo_3_16`, `asdip_ejemplo_2`, `sintetico_s3_seco`.

- **O6, publicado: Kramer (1996), ejemplo 11.1**: `K_A` 0,256, `P_A` 55,3, `K_AE` 0,362, `P_AE` 72,3 (0,5 %);
  `ΔP_AE` 17 (2 %); altura 1,98 m y momento 137 kN·m/m (1 %).
- **O7, publicado: Das, *Principles of Foundation Engineering*, tablestaca en voladizo en suelo granular** (ejemplo 9.1
  de la 7.ª ed., 14.1 de la 8.ª y 18.1 de la 9.ª según X46; cifras de transcripciones docentes): las 16 de la tabla del
  plan con sus tolerancias; `L₄` frente a la raíz de la cuártica publicada (4,747 m) con 0,3 %.
- **O8, método independiente:** el motor LEM reproduce `P_A` y 13 `P_AE` con 0,0001 kN/m (X4, D12).
- **O12, publicado: Craig, *Soil Mechanics*, 7.ª ed., ejemplo 6.4 (a), pp. 189-190** (vástago 5,00 × 0,30; losa 0,40;
  puntera 0,95; talón 1,75; `γ_c` 23,5; relleno 17 kN/m³ y 36°; sobrecarga 10 kPa; `δ_b` = 27°; pasivo nulo):
  `V` 212,3 y `M_V` 397,3 (0,2 %); `P_A` 64,4, `H` 78,4 y `M_H` 153,8 (0,5 %); `P_q` 14,0 (1 %); **FS al volcamiento
  2,58 y al deslizamiento 1,38** (1 %). Calculado (X46): 2,5844 y 1,3797.
- **O13, publicado (fuente secundaria): «Design of reinforced concrete elements to BS 8110», ejemplo 3.16,
  pp. 125-126** (autor por confirmar; relleno 19 kN/m³ y 30°, vástago 5,0 × 0,4, losa 4,0 × 0,4, puntera 0,7, talón 2,9,
  `μ` = 0,4, es decir `base_friction` = atan 0,4 = 21,80140948635181°): FS al deslizamiento 1,56 y al volcamiento 4,94
  (1 %; el texto redondea a 4,9).
- **O14, publicado (manual de software): ASDIP, *Cantilever Stability Example* (2.0)** (en unidades de EE. UU.; el
  fixture lo convierte a SI con 1 ft = 0,3048 m y 1 pcf = 0,157087464 kN/m³): FS al volcamiento 4,4 y al deslizamiento
  1,58 (1 %).
- **O10, regresión: S2 y S3** con `1e-9`. S2: `W` = 181,44, `M_W` = 304,32; casos (`passive_h`, `passive_v`, `normal`,
  `fs_sliding`, `fs_overturning`): Rankine 48,63403162899181 / 0 / 181,44 / 2,5399217423076377 / 4,932054266424187;
  estados correspondientes 104,38522688565044 / 42,5321030384819 / 154,55548155626542 / 4,287364098829284 /
  6,798650926948035; cuña sin adhesión 95,60203663082183 / 34,79629566884628 / 162,29128892590103 /
  4,128092408342035 / 6,798650926948035; adhesión 5,043319505534474; con `k_v` = 0,05, `k_h,lím` =
  0,6407830910003054 y las filas 0,65 y 0,70 sin solución. S3 con `FS_p` = 1: `L₃` = 0,4892216739251287, `P` =
  43,13619388742616, `L₄` = 3,880384572459314, `D` = 4,369606246384443, `L₅` = 0,8574088941933183, `M_máx` =
  131,74635654560961 a 6,643228938966405 m; con `FS_p` = 1,5: `D` = 5,664341497806224, `M_máx` = 160,97540828829938
  a 7,389220153832602 m. `sintetico_s3_seco`: el mismo S3 sin agua.
- **O11, propiedades:** Coulomb con `δ = 0` es Rankine; Mononobe-Okabe con `k_h = 0` es Coulomb; `K_AE` crece con
  `k_h`; la cuña con la adhesión de MV-4a reproduce MV-4a; con `c′₂ = 0` MV-4a y MV-4b coinciden; los residuos de TV-9
  son nulos; reducir el pasivo aumenta la ficha.
- **Sin oráculo:** el pasivo de Coulomb con cohesión (MV-4a frente a MV-4b): X46 no encontró un ejemplo publicado.

**Regresión privada de la Parte 2:** `tests/mb2_private.rs`, con `#[ignore = "requiere OGS_MB2_PRIVADO"]` y el mismo
diseño que §6.3 (manifiesto `{ "oraculo", "bloque", "documentos": { "muro", "tablestaca" } }`; el archivo de prueba no
lleva cifras ni nombres del caso). El coordinador mantiene el manifiesto fuera del repositorio.

### P2.8 Paquetes y propiedad de la Parte 2

| Paquete | Dueño único de | Depende de |
|---|---|---|
| T0.3 | `verification/wall/oraculo_t1.py`, `verification/wall/test_oraculo_mb2.py`, `crates/ogs-wall/tests/data/oraculo_mb2.json`, `tests/data/*.ogw.json` de la Parte 2 | contrato |
| P2-0 | `src/lib.rs` (solo las cuatro líneas `pub mod`), los esbozos de `src/{earth, seismic, retaining, sheet_pile}.rs` con las firmas de esta sección y `todo!("MB2-<paquete>")` | M1 |
| E1 | `src/earth.rs`, `tests/mb2_earth.rs` | P2-0 |
| E2 | `src/seismic.rs`, `tests/mb2_seismic.rs` | E1 |
| V1+V2 | `src/retaining.rs`, `tests/mb2_retaining.rs` | E1 (para Coulomb; V1 no) |
| S1+S2 | `src/sheet_pile.rs`, `tests/mb2_sheet_pile.rs` | P2-0 |
| X1 | `src/model.rs` (tipos y validación 0.2), `src/error.rs`, `tests/mb2_types.rs` | M6 |
| X2 | `src/report.rs` y `src/lib.rs` (despacho por tipo), texto de uso de la CLI | X1 |
| X3 | `schema/ogw-0.2.schema.json`, `docs/empujes-y-muros.md`, sus ejemplos en `examples/` | X2 |
| X4 | `tests/mb2_private.rs`, `tests/mb2_lem_crosscheck.rs`, `crates/ogs-wall/Cargo.toml` (`[dev-dependencies] ogs-core`) | X2 |

Firmas de los esbozos de P2-0 (los dueños las implementan sin cambiarlas):

```rust
// src/retaining.rs (V1+V2)
pub struct Geometry { pub stem_height: f64, pub stem_thickness: f64, pub base_thickness: f64, pub toe: f64, pub heel: f64,
                      pub key: Option<(f64, f64, f64)> /* (depth, width, offset) */, pub unit_weight: f64 }
pub struct Soil { pub unit_weight: f64, pub friction_angle: f64, pub cohesion: f64 }
pub struct Options { pub delta_active: f64, pub delta_base: f64, pub base_adhesion: f64, pub surcharge: f64,
                     pub passive_depth: f64, pub passive_reduction: f64 }
pub fn weights(g: &Geometry, backfill: &Soil) -> Vec<(&'static str, f64, f64)>;   // (part, weight, arm), MV-1
pub fn cases(g: &Geometry, backfill: &Soil, foundation: &Soil, o: &Options) -> [Case; 3]; // MV-2 a MV-6
pub fn passive_wedge(phi_deg: f64, delta_deg: f64, gamma: f64, c: f64, depth: f64, adhesion: f64) -> (f64, f64, f64); // (P_Ph, P_Pv, θ°)
// src/sheet_pile.rs (S1+S2)
pub struct SheetPileInput { pub l1: f64, pub l2: f64, pub gamma: f64, pub gamma_submerged: f64, pub phi_deg: f64, pub fs_passive: f64 }
pub fn solve(input: &SheetPileInput) -> SheetPileResult;   // TV-1 a TV-9, con los campos de §P2.6
```

`Case` y `SheetPileResult` llevan los campos de §P2.6 con esos nombres (`retaining::Case { id, active_h, … }`);
`SeismicTable` y su fila, los del bloque `seismic`. P2-0 los define como `struct` con `Serialize`.

## Herramientas

- Puertas completas: `~/.hermes/profiles/open-geoslide/skills/software-development/slope-stability-lem-engine/scripts/opengeoslide-gates.sh`.
- Puertas de una rama web: `…/slope-stability-lem-engine/scripts/opengeoslide-web-gates.sh`.
- Regresión de Chrome: `…/slope-stability-lem-engine/scripts/opengeoslide-chrome-regression.sh`.
- Cadena del release: `…/slope-stability-lem-engine/scripts/opengeoslide-release-chain.sh`.
- Panel de escritores: `~/.hermes/profiles/open-geoslide/skills/software-development/delegated-codebase-orchestration/scripts/writers-panel.py`.
- Binario base de identidad (0.7.0): `~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs` (sha256 en `SHA256SUMS` junto a él).

## Enmiendas

### MB-E1 · Cierra D7: la web monta el diseño de muros con un conmutador en `main.tsx` (evidencia X45)

- `apps/web/src/main.tsx`: con `?herramienta=muros` monta `WallPage`, cargada con
  `React.lazy(() => import('./wall/WallPage'))`; sin el parámetro, `App` como hoy. `App` conserva su importación
  estática, así el arranque del editor no cambia. X45 midió además la carga diferida de `App` (la ruta de muros no
  descarga el editor), pero cambia el arranque por omisión y exige la regresión completa: queda como mejora aparte.
- Cero cambios en `src/editor/**`, `vite.config.ts`, `build/*` y `src/pwa/*`. X45 midió que una segunda entrada de
  Vite (`wall.html`) sirve el editor sin conexión, porque `build/sw-template.js` responde `index.html` a toda
  navegación; el conmutador funciona sin conexión.
- El enlace a la herramienta va en la cabecera de `src/App.tsx`, junto a «Ayuda» (líneas 512-527), y no en
  `onboarding/helpContent.ts`, que es del plan RF.
- Motor en la web: `'wall'` en `engine/protocol.ts` con su `case` (hoy un tipo sin `case` cae en «Petición
  desconocida» sin error), `engine/client.ts` con un cambio aditivo de `send` (el plan RF construye `study.ts` sobre
  él), `engine/engine.ts`, `wasmEngine.ts` y `mockEngine.ts`, que rechaza con «El diseño de muros necesita el motor
  WASM» y nunca inventa un informe.
- El PDF de muros (W5) importa `report/pdf.ts` sin modificarlo; un cambio ahí se coordina con el plan RF.
- Dueños en la etapa 3: la web, `src/wall/**`, `src/main.tsx` y la línea del enlace en `src/App.tsx`; el motor web,
  los cinco archivos de `src/engine/` y sus pruebas.

### MB-E2 · `rankine_ka` y `rankine_kp` completos desde M1

M1 implementa completas `pressure::rankine_ka` y `pressure::rankine_kp` (MB-1) en lugar de esbozarlas, para que la
Parte 2 (`earth.rs`, que las reexporta) corra en paralelo con M2. El resto de `pressure.rs` sigue siendo de M2.

### MB-E3 · Congela la Parte 2 (paquete T0.1, evidencia X46)

Reemplaza el marcador de §P2 por las secciones P2.1 a P2.8. Novedades frente al plan: sobrecarga uniforme en el muro
en voladizo (D14) para usar el ejemplo 6.4 de Craig, el único ejemplo de libro verificado con FS de deslizamiento y
de volcamiento; roce de las interfaces como razón o como ángulo (D15); sin el momento del pasivo en el volcamiento
(D16); y tres oráculos publicados nuevos de FS (O12 a O14).

### MB-E4 · `θ = 0` en MB-15 y la holgura del perfil (parada de P0.5)

- **MB-15 con `θ = 0` se queda como está en §2.2** (`c = z₁`, sin corrección; inviable si `z₁ < c_mín − 1e-9`). Es una
  extensión deliberada del dominio del oráculo: `oraculo.py` divide por `sin θ` y falla con `θ = 0`, pero su grilla
  empieza en 10° y nunca lo evalúa. La copia pública `verification/wall/oraculo.py` agrega esa misma rama para
  `θ = 0`, sin cambiar ningún número del fixture (que no tiene `θ = 0`).
- **Holgura:** sin cambio. El parámetro `clearance_mm` de `Wall.design` es la holgura total del diámetro,
  `2·radial_clearance·1000`; con la holgura radial de 0,05 m de FHWA y de S1 da los 100 mm del oráculo. La copia
  pública lo documenta en un comentario.
- Regla general: donde el contrato extiende el dominio del oráculo, lo dice en el texto; en lo demás, manda el código.

### MB-E5 · Pendientes del informe de M1

- `meta.id` y `meta.title` vacíos: `path` `meta.id` o `meta.title`, `message` `no puede estar vacío` (como lo
  implementó M1; se agrega a la tabla de §5).
- Límite de la grilla: el de 10 000 de §2.5 es el del **producto** `s × θ`: `path` `optimization`, `message`
  `la grilla tiene más de 10000 alternativas`. El límite por eje que implementó M1 se queda. Lo agrega P2-0 en
  `model.rs`.
- Rutas de la grilla: los rangos de `θ` se informan en `optimization.inclination.from` u `.to`, y `s ≤ 0` en
  `optimization.spacing.from` (como lo implementó M1).
- `examples/fhwa-ejemplo-1.ogw.json` lo crea C3 (etapa 2), no M1.
- Aviso para M5: el ejemplo de FHWA trae `below_subgrade` con 39° y 18 kN/m³; el bloque `fhwa_ejemplo_1` del oráculo
  no calcula Broms (usa `φ′₂ = φ′₁`), así que M5 no compara el empotramiento del ejemplo de FHWA con el oráculo.

### MB-E6 · Tipos del informe que M1 dejó distintos del contrato (revisión del coordinador)

- `Alternative.piles` y `anchors` son `f64` (con `count: "linear"` no son enteros); M1 los dejó en `u32`.
- `Reason::SpacingBelow3b` se serializa `"spacing_below_3b"`: con `rename_all = "snake_case"` salía
  `"spacing_below3b"`, distinto del código de §2.4. Se fija con `rename` explícito y una prueba de las cadenas.
- El tipo `UnboundedGoverns` se renombra `UnbondedGoverns` (los valores serializados no cambian).
- Lo corrige M5, dueño de esos cambios en `report.rs`.

### MB-E7 · Decisiones de la ola M2 a M4 y P2-0

- **Orden del catálogo:** `pile::select_profile` recorre el catálogo en el orden que recibe. Quien lo llama (M5)
  ordena antes el catálogo por `section_modulus` creciente, con un orden estable (a igual `S_x`, el orden del
  documento). Así MB-18 vale también con un catálogo propio desordenado.
- **`surcharge_h` y `surcharge_v`** de `retaining::Case` son números (0 sin sobrecarga), no `null`: todo campo del
  informe está presente. La correspondencia con `PQ_h`/`PQ_v` del oráculo vale solo con sobrecarga.
- **Columnas del barrido sísmico:** se calculan siempre las de Mononobe-Okabe y la de Seed y Whitman; `methods`
  solo dice cuáles pidió el documento (la web y el PDF muestran esas).

### MB-E8 · 1 ulp entre el δ estático y el sísmico de S2 (T0.3)

El oráculo calcula el `δ_a` del muro como `(2/3)·34 = 22.666666666666664` y el del barrido sísmico de S2 como
`2·34/3 = 22.666666666666668`. El documento S2 conserva la razón `2/3` del plan; la prueba de T0.3 fija esa
diferencia de 1 ulp como única excepción en la igualdad exacta de entradas. El motor usa un solo `δ_a` para los dos;
la diferencia queda muy por debajo de la tolerancia de 1e-9.

### MB-E9 · Barrido sísmico y residuos de la tablestaca (ola E y S)

- En una fila `no_solution`, `psi` y `delta_pae_seed_whitman` se informan igual (no dependen de que exista
  solución); solo `kae`, `pae`, `delta_pae`, `delta_pae_horizontal`, `resultant_height` y `overturning_moment` van
  `null`. Es lo que hace el oráculo.
- `residuals.max_moment_integrated` es la diferencia `M_integrado − M_máx` (kN·m/m), no el momento integrado; la
  puerta es `|diferencia| ≤ 1e-9·M_máx`.
- Cada brief fija su `CARGO_TARGET_DIR`: el entorno de los escritores puede heredar el de otro worktree.

### MB-E10 · Resultados de M5 y la regresión privada sin nombres

- `optimization.comparison.savings_ratio` = ahorro / objetivo del diseño del documento (no del óptimo).
- El objetivo del diseño del documento usa las reglas de `optimization.objective` si existen; sin `optimization`,
  las de omisión (`minimum`, `ceil`).
- La prueba privada no nombra las variantes del bloque: las lee del manifiesto (`variantes`, con su `regla` y sus
  `cambios`), que vive fuera del repositorio.

### MB-E11 · Muro en voladizo (ola V)

- `ρ` multiplica solo `P_Ph` en el numerador de MV-5; `N`, `P_Ph` y `P_Pv` se informan sin reducir.
- Con `D_p ≤ 1e-12` no hay cuña pasiva: el caso MV-4b da `wedge_angle: null` y `P_Ph = P_Pv = 0` sin búsqueda
  (antes devolvía el extremo del intervalo, sin significado).
- `Geometry::base_width()` (`B`) y `Geometry::height()` (`H`) son públicas; el bloque `geometry` del informe (X2)
  las usa. Quien llama resuelve `D_p` desde `passive.depth` y filtra los casos por `stability.theories`.

### MB-E12 · El diseño de muros va en un WASM propio (parada de C2 por tamaño)

Agregar `ogs-wall` al módulo del editor (`ogs-wasm`) lo hace crecer 26,9 % (807 857 → 1 025 464 bytes), sobre el
límite de 10 %. Medición del coordinador: un módulo aparte solo con `ogs-wall` pesa 361 046 bytes (124 886 en gzip -9).
Decisión: **crate nuevo `crates/ogs-wall-wasm`** (`publish = false`, miembro del workspace y fuera de
`default-members`, como `ogs-wasm`), con `wall_design_json`, `wall_alternatives_csv` y `version`. `ogs-wasm` no cambia:
su `.wasm` debe salir **idéntico byte a byte** al de la base. `apps/web/scripts/build-wasm.sh` compila los dos y
genera `apps/web/src/wasm/ogs_wall_wasm*` junto a `ogs_wasm*`. La web carga el módulo de muros solo cuando lo pide la
herramienta de muros (W1); el editor no lo descarga. `opt-level = "s"` se midió y no compensa (386 178 bytes, 101 802
en gzip): el perfil de la raíz no cambia.

### MB-E13 · Fuentes del informe y celdas CSV (revisión del coordinador de M6 y C1)

- Las `source` de `assumptions` citan la fuente técnica y, para las ecuaciones propias, `docs/muro-anclado.md`; nunca
  el contrato interno del bloque.
- En los CSV, una celda de **texto** que empiece por `=`, `+`, `-`, `@`, tabulador o retorno de carro lleva `'`
  delante, como `apps/web/src/io/csv.ts` (las celdas numéricas no cambian). Cada registro termina en CRLF, también el
  último (RFC 4180 lo permite).

### MB-E14 · El diseño de muros corre en el hilo principal de la web, sin worker (reemplaza «Motor en la web» de MB-E1)

El diseño es cerrado y rápido (medido en Node con `ogs_wall_wasm`: 0,4 ms por llamada con las 45 alternativas de S1).
La web lo llama desde el hilo principal en `apps/web/src/wall/wasm.ts`, que carga `src/wasm/ogs_wall_wasm.js` con
`import.meta.glob` (sin el archivo, la página lo dice: «El diseño de muros necesita el motor WASM»; no hay motor
simulado y nunca se inventa un informe). **`src/engine/**` no cambia** (se importan `EngineError`, `EngineFatalError`
e `isFatalWasmError`); así no hay cruce con el plan RF. El precache de la PWA incluye el `.wasm` de muros (todo
`dist/` se precachea): se descarga en segundo plano, no en la carga del editor.

### MB-E15 · Resultados de X12: tamaño del WASM de muros, mensaje de versión e `id` de los casos

- **Tamaño.** Con la Parte 2, `ogs_wall_wasm_bg.wasm` pasa de 365 297 a 507 593 bytes (128 745 → 170 539 en gzip -9,
  +32,5 %). Se acepta: es un módulo que solo descarga la herramienta de muros (MB-E12, MB-E14) y el del editor sigue
  idéntico byte a byte. Desde aquí, la puerta de tamaño del módulo de muros vuelve a ser 10 % sobre 507 593 bytes.
- **Versión.** El mensaje de §5 para una versión desconocida pasa a decir que el motor lee la 0.1 y la 0.2.
- **`id` de los casos del muro** (corrección del coordinador): son `rankine`, `coulomb_corresponding_states` y
  `coulomb_wedge_without_adhesion` (§P2.3), en inglés como el resto de los códigos del informe y como los valores de
  `stability.passive.coulomb_cohesion`. P2-0 los había serializado con las claves del oráculo
  (`coulomb_estados_correspondientes`, `coulomb_cuna_sin_adhesion`); la tabla de correspondencia de §P2.6 sigue
  diciendo qué clave del oráculo va con cada `id`.

### MB-E16 · Arbitraje de la revisión técnica independiente RMB (tres lentes con `gpt-6.1-terra`, commit `dc3dd89`)

El coordinador reprodujo con el CLI cada hallazgo ALTO o CRÍTICO del motor antes de aceptarlo. Las decisiones mandan
sobre el texto anterior del contrato.

**Motor (`crates/ogs-wall`)**

1. **Sin contacto en la base (RMB-A-02, RMB-B-03, RMB-C-09; CRÍTICA, tres lentes).** Con Coulomb y un pasivo profundo,
   `P_Pv` puede superar `W + P_Av + P_qv` y `N` sale negativa (Craig con pasivo a 3 m: `N = −224,15 kN/m` y
   `FS_desl = 12,72`). MV-5 pasa a exigir **`N > 0`**: si `N ≤ 0`, el caso informa `fs_sliding: null` (JSON) y celda
   vacía (CSV), **más** el aviso nuevo `base_contact_lost` con `path` `stability.cases.<i>` y un mensaje que da `N`
   y dice que la fricción de la base supone contacto en compresión. `normal`, `passive_h`, `passive_v`,
   `fs_sliding_without_passive` y `fs_overturning` se informan igual (el volcamiento no usa el pasivo, D16).
2. **Dominio del pasivo de Coulomb (RMB-A-03; MEDIA, se corrige).** Con `sin(φ′₂ + δ)·sin(φ′₂ + β) ≥
   cos(δ − θ)·cos(β − θ)` (en el caso habitual `sin(φ′₂ + δ)·sin φ′₂ ≥ cos δ`), MV-4 tiene un polo o un `K_P`
   negativo, y la cuña MV-4b queda con su intervalo de búsqueda vacío o invertido. Si la teoría `coulomb` está pedida y
   hay pasivo (`D_p > 1e-12`), el documento se rechaza con `InvalidDocument`, `path` el campo de roce que alimenta el
   pasivo, y un mensaje con `φ′₂` y `δ` («el pasivo de Coulomb no tiene solución finita…; reduzca δ»). El mismo error
   si el intervalo de la cuña queda vacío.
3. **Dominio y equilibrio de la tablestaca (RMB-A-04; ALTA).** TV-6 exige **`K_P/FS_p > K_A`** (con `K_P` y `K_A` de
   la teoría elegida): si no, `InvalidDocument` con `path` `design.passive_factor_of_safety` y un mensaje con los dos
   valores. Además, TV-9 deja de ser solo una prueba: después de resolver, el motor comprueba los residuos con las
   tolerancias del contrato (`1e-9·P` y `1e-9·P·(H + D)`; si en algún ejemplo publicado o sintético no alcanza, usa
   `1e-7` y lo dice en su informe de entrega) y la geometría (`L₃ ≥ 0`, `L₅ ≤ L₄`, nodos del diagrama en profundidad
   creciente); si algo falla, devuelve un error de cálculo (nunca un resultado). Evidencia: `φ = 8°`, `FS_p = 2`
   devolvía éxito con un residuo de fuerza de 1121 kN/m; `FS_p = 20` en Das, una ficha que cae.
4. **Sobrecarga en el activo bajo el fondo de la excavación (RMB-A-05; ALTA).** FHWA §5.5.3: «the active earth
   pressure that acts below the bottom of the excavation over the width of the soldier beam … is also considered to be
   a driving force». La presión activa bajo el fondo es `K_A2·(q + γ₁·H + γ₂·z)`; MB-19 y MB-21 omitían `q`, lo que no
   es conservador. Desde aquí: **MB-19** `B = b·K_A2·(γ₁·H + q)`; **MB-21** `act = b·K_A2·((γ₁·H + q)·D_adopt +
   γ₂·D_adopt²/2)`. La variante sin activo (MB-20) no cambia. El oráculo público (`verification/wall/oraculo.py`)
   cambia igual y su fixture `oraculo_mb.json` se regenera; cambian S1 y FHWA (las dos tienen `q > 0`; FHWA no compara
   el empotramiento, MB-E5); la regresión privada tiene `q = 0` y no cambia.
5. **Brazo del empuje sísmico con `k_v ≠ 0` (RMB-A-01, RMB-C-01; dos lentes; MEDIA, riesgo de diseño).** EM-5 sigue a
   Kramer (1996) al pie de la letra (`h = (P_A·H/3 + ΔP_AE·0,6H)/P_AE`, con `P_A` sin `k_v`), y así reproduce su
   ejemplo 11.1 (`h = 1,98 m`, `M = 137 kN·m/m`). La regla no cambia. Pero con `k_v > 0` y `k_h` chico, `ΔP_AE` sale
   negativo y la convención baja la resultante bajo `H/3` (con `k_h = 0`, `k_v = 0,6`: `h = −0,33 m` y momento
   negativo). Desde aquí: (a) si alguna fila con solución tiene `ΔP_AE < 0`, el aviso nuevo `kramer_resultant_convention`
   (`path` `seismic.rows.<i>` de la primera) explica que la convención ubica `−k_v·P_A` a `0,6H` y que la resultante
   queda bajo `H/3`; (b) si `h ∉ (0, H]`, esa fila informa `resultant_height` y `overturning_moment` en `null` y el
   aviso nuevo `seismic_resultant_outside_wall`. Las guías lo explican.
6. **`spt_n` con punto decimal (RMB-B-01; MEDIA).** El esquema declara `integer`, que en JSON Schema acepta `8.0`; el
   motor lo rechazaba y la web lo aceptaba. El motor acepta un número con parte fraccionaria nula dentro del rango de
   `i64` y rechaza `8.5` con su `path`. Las guías dejan de decir que `8.0` se rechaza.
7. **Alcance del muro berlinés (RMB-C-04; MEDIA).** El aviso `structural_checks_not_covered` del muro berlinés agrega
   «protección contra la corrosión de los anclajes, ensayos de carga y de aceptación de los anclajes, ni vida útil».

**Web (`apps/web/src/wall/**`)**

8. **Borrador numérico inválido (RMB-B-02; ALTA).** Mientras algún campo del formulario tenga un borrador que no es un
   número válido, «Calcular», «Guardar» y «Exportar CSV» quedan deshabilitados y la página dice qué campo corregir;
   también al cambiar de pestaña o de tipo.
9. **CSV de un resultado desactualizado (RMB-C-02; ALTA).** Con resultados desactualizados, «Exportar CSV» queda
   deshabilitado («Recalcula para exportar»).
10. **Una figura nunca tumba la página (RMB-B-04; ALTA).** `layoutLabels` no lanza: si un rótulo no cabe, lo pasa a la
    leyenda bajo la figura. Además, cada figura va dentro de un límite de errores que muestra «No se pudo dibujar la
    figura» y deja a la vista el formulario y los resultados.
11. **Rótulos de Broms (RMB-C-06; ALTA).** Con `active_pressure: false`, la fila dice «Empotramiento mínimo (Broms sin
    empuje activo, MB-20)» y no hay fila «con empuje activo»; con `true`, «con empuje activo (MB-19)» y «sin empuje
    activo (MB-20, referencia)».
12. **Signo de `k_v` (RMB-C-07; ALTA).** El campo y la tabla sísmica dicen «positivo hacia arriba (reduce el peso
    efectivo)», y la ayuda del campo advierte que en el editor de taludes `k_v` positivo es hacia abajo.
13. **Tabla de casos (RMB-C-05; MEDIA).** El encabezado dice «FS estáticos»; en cada columna de FS se marca el menor
    de los casos calculados («mín.») además del caso por omisión; una nota dice que el barrido sísmico informa empujes y
    no un FS sísmico. Con `fs_sliding: null` (punto 1) la celda dice «sin contacto (N ≤ 0)».
14. **Exportar el informe (RMB-C-03; MEDIA).** Un botón «Exportar informe (JSON)» descarga
    `{ "document": <documento calculado>, "report": <informe> }`, con el mismo bloqueo que el CSV (puntos 8 y 9).
15. **Grillas grandes (RMB-C-08; MEDIA).** La tabla de alternativas muestra las 200 primeras del ranking y un botón
    «Mostrar las N»; el CSV y el informe traen todas. El worker queda fuera (MB-E14 sigue).

**Fuera de esta ola:** calcular siempre las dos variantes de Broms; un worker para el diseño; validar el pasivo con
cohesión (MV-4a/MV-4b) contra una fuente numérica externa (no hay ejemplo publicado, X46); un paquete con unidades en
el CSV. Quedan en `docs/limitaciones.md`.

### MB-E17 · Fase 0 de la integración de la herramienta de muros en la UI principal (análisis UX del 30-nov)

El usuario aprobó la fase 0 del análisis UX de la herramienta de muros (hallazgos U-xx): correcciones que valen con cualquier modelo
de integración. No cambian el motor de muros, el de taludes, los formatos ni el WASM del editor (idéntico byte a byte).
**MB-E1 se amplía solo en lo que sigue**; el resto de `src/editor/**`, `src/engine/**`, `vite.config.ts`, `build/*` y
`src/pwa/*` sigue sin cambios.

1. **Carga diferida del editor (U-10).** `main.tsx` carga `App` con `lazy(() => import('./App'))`, igual que `WallPage`,
   con un respaldo de `Suspense` accesible («Cargando el editor…», `role="status"`). Así `?herramienta=muros` deja de
   descargar el chunk del editor. Se mide antes y después: bytes que pide cada ruta y chunks del `dist`.
2. **Sentido de `k_v` en el editor (U-03).** Solo dos textos descriptivos de `src/editor/**`: la pista del campo `kv`
   de `SeismicPanel.tsx` («Vertical, positivo hacia abajo; mayor que −1 y menor que 1») y `SEISMIC_HELP` de
   `panels/forms.ts`, que agrega «En el diseño de muros, k_v positivo es hacia arriba». Los nombres accesibles de los
   campos no cambian.
3. **La herramienta de muros entra en la regresión (U-11).** `docs/fase3/iw/e2e/run_regression.sh` corre
   `docs/mb/e2e/muros.mjs` (sin su parte sin conexión, que necesita el servidor de `docs/mb/e2e/run.sh`; se omite con
   `OGS_MUROS_SIN_CONEXION=0`) y el guion nuevo de carga diferida.
4. **Herramienta de muros (`src/wall/**`):** confirmación antes de reemplazar un documento con cambios (U-01, el mismo
   diálogo de confirmación del editor); borrador en `localStorage` con la clave `ogs.wall.draft.v1`, recuperación al abrir
   y la misma guardia de salida que el editor (U-02); regiones desplazables enfocables (U-09); métodos por su nombre y los
   códigos del contrato solo en `title` o en el informe (U-13); subtítulo de la cabecera por tipo (U-14); borde de los
   campos y controles con los tokens y las clases del editor (U-16, U-17); atajos Ctrl+Intro (Calcular), Ctrl+S
   (Guardar) y Ctrl+O (Abrir) (U-19). Deshacer y rehacer quedan para la fase 1.
5. **Tamaño del WASM de muros.** Desde MB-E16 mide 514 086 bytes; la puerta de tamaño pasa a 10 % sobre ese valor.
6. **Agregados de la fase 0 tras la regresión de base** (68 guiones, 18 fallas a 320 px): el enlace «Muros» de la
   cabecera del editor (`App.tsx`) sigue el patrón de «Ayuda» (ícono de 16 px y rótulo `ua-btn-label`, que se oculta
   bajo 1100 px), para que la cabecera no desborde a 320 px; y `main.tsx` carga también `BenchPage` con `lazy`, para que
   la ruta de muros no descargue el banco de pruebas (868 KB del chunk de entrada). Son los únicos cambios a
   `App.tsx`; el resto del editor sigue igual.

### MB-E18 · Modelo A, fase 1, ola 1: armazón genérico (P1-S) y estado del documento de muro (P1-W)

El usuario eligió el modelo A de integración: el muro es otro tipo de documento dentro del mismo armazón del editor.
La fase 1 lleva la herramienta de muros (`?herramienta=muros`) al armazón; la fase 2 la monta dentro de `App`. **MB-E1 se
amplía solo en lo que sigue**; `src/engine/**`, `.ogs.json`, `ogs-core` y el WASM del editor siguen idénticos (MB-E14).

1. **Invariante del talud.** Para el documento de talud siguen valiendo A01–A17 del contrato UA sin cambios: diez pasos,
   cuatro vistas, un «Comprobar», los mismos nombres accesibles, `id`, clases y `data-testid`. La regresión completa de
   Chrome sigue en verde.
2. **P1-S · armazón genérico.** `StepList`, `ViewTabs` y `ActionFoot` (`src/editor/app/shell/`) aceptan por props lo
   que hoy es fijo, con valores por omisión iguales a los actuales, de modo que `EditorApp` no cambia y su HTML es el
   mismo carácter por carácter:
   - `StepList<Id extends string = PanelTabId>`: `order`, `states`, `active`, `onSelect` tipados por `Id`; `labels?`
     (por omisión `STEP_LABELS`); `idPrefix?` (por omisión `'ea'`: pestañas `${idPrefix}-tab-${id}`, panel
     `${idPrefix}-tabpanel`); `ariaLabel?` (por omisión «Paneles del modelo»).
   - `ViewTabs<V extends string = ViewId>`: `views?: readonly ViewTabDef<V>[]`, con `ViewTabDef<V> = { id: V; tabId:
     string; panelId: string; label: string; number: number; icon: ComponentType<IconProps> }` (por omisión las cuatro
     vistas del talud con sus íconos).
   - `ActionFoot`: `reportLabel?` (por omisión «Informe PDF»), `reportBusyLabel?` («Generando…»), `staleLabel?` («Hay
     cambios sin calcular»), `ariaLabel?` («Cálculo e informe»); `CheckButton` sin cambios (su `label` ya es prop).
   - Ningún módulo de `src/editor/app/shell/` que importe un componente genérico arrastra código del editor que no sea
     tipo, ícono o `useRovingTabIndex` (para que muros pueda importarlos sin traer el editor).
3. **P1-W · estado del documento de muro** (`src/wall/state/`, nuevo, lógica pura probada en Node):
   - **Store**: documento, `revision` (sube en cada cambio), `savedRevision`, `fileName`, historial `{past, future}`
     con un máximo de 200 entradas (como `HISTORY_LIMIT` del editor). Acciones: `load(doc, fileName, {saved})` (reinicia
     el historial), `edit(next, key?)` (las ediciones seguidas con la misma `key`, la ruta del campo, se juntan en una
     entrada), `undo`, `redo`, `markSaved()`. Selectores `dirty`, `canUndo`, `canRedo`, y `isResultCurrent(resultRevision,
     state)`.
   - **Pasos por tipo**: `wallSteps(kind)` devuelve los pasos del tipo (`id`, `label`, prefijos de ruta JSON que les
     pertenecen, `optional`), entre 4 y 6 por tipo, con los rótulos de la maqueta A como punto de partida. Cada campo
     editable del formulario de un tipo pertenece a exactamente un paso. `wallStepStates(kind, doc, issues, draftKeys)`
     devuelve un `StepState` por paso (resumen de una línea, ≤ 40 caracteres, nunca vacío, coma decimal y unidades;
     estado `error`, `draft`, `warn`, `optional`, `empty` o `done` con las mismas reglas que el talud).
     `stepOfPath(kind, path)` dice a qué paso pertenece una ruta, para llevar al campo desde un error.
4. **FS con tres decimales** en todo FS del muro (deslizamiento, volcamiento, de la ficha), como el editor (UX9-05). Se
   aplica en la ola 2 junto con el HUD.

### MB-E19 · Modelo A, fase 1, ola 2: la herramienta de muros en el armazón (P1-U1 composición, P1-U2 vistas)

La página `?herramienta=muros` adopta el armazón del editor con los componentes genéricos de MB-E18. El contrato entre
las dos tareas es `apps/web/src/wall/views/types.ts` (lo escribe el coordinador; cambiarlo es una enmienda) y los nombres
exportados por `apps/web/src/wall/views/index.tsx` (esqueleto del coordinador que P1-U2 reemplaza).

1. **Estructura** (P1-U1). `WallPage` es el anfitrión de la fase 1: monta la misma rejilla que `App`
   (`div.app.ua-app[lang=es]`, «Saltar al contenido», `header.app-header.ua-header` con la marca, «OpenGeoSlide», el
   subtítulo «Diseño de muros · <tipo>», la ranura del chip, un enlace «Taludes» al editor con el patrón de «Ayuda», el
   tema y la ranura de menús) y dentro `WallApp`, que recibe `headerSlots` como `EditorApp` y pinta: chip y menús
   «Archivo» y «Exportar» por portal; `aside#ua-side` «Modelo» con `StepList` (`idPrefix='wa'`, pasos de `wallSteps`,
   panel del paso activo); `ActionFoot` con «Calcular» y el informe; `main#main-content.ua-main` con avisos, título de la
   vista, rótulo del documento, deshacer y rehacer, `ViewTabs` con `wallViews(kind)` y los paneles de las vistas (todos
   montados; los ocultos con `hidden`); y `footer.ua-status` con el archivo, el motor y los borradores. En la fase 2,
   `App` montará `WallApp` con el mismo contrato.
2. **Sin desplazamiento de página** desde 768 px, como el editor (`shell.css`): desaparece `html.ogs-wall-tool` y su regla;
   la barra lateral y las vistas se desplazan por dentro. Bajo 768 px se apila como el editor.
3. **Formulario por pasos.** Los campos de `WallForm`/`WallForm02` se reparten por los pasos de `wallSteps(kind)` (P1-W):
   cada paso muestra solo sus campos. Los nombres accesibles de los campos no cambian. El editor JSON del documento pasa a
   la vista «Informe» (`WallJsonEditor`).
4. **Archivo y Exportar.** Archivo: «Nuevo ▸» con los cuatro tipos (plantilla del tipo), «Abrir…» (Ctrl+O), «Guardar»
   (Ctrl+S), los ejemplos publicados. Exportar: «Informe (JSON)» y, en el berlinés, «Alternativas (CSV)». Bloqueadas con
   cambios sin calcular o campos inválidos, con la pista `export-hint` como el editor.
5. **Estado.** El store de P1-W lleva el documento, el historial (Ctrl+Z, Ctrl+Y y Ctrl+Mayús+Z), la revisión y el
   guardado; un resultado vale si su `revision` es la actual y no hay borradores. El borrador en `localStorage` (U-02) y
   la confirmación al reemplazar (U-01) siguen como en la fase 0.
6. **Vistas** (P1-U2). Lienzo: `section.ua-canvas-card` con la figura a escala del tipo (voladizo `RetainingDrawing`,
   berlinés su sección y diagrama de presiones, tablestaca `SheetPileDiagram`, empuje sísmico `SeismicChart`), que cabe en
   la tarjeta sin desplazar a 1024 px o más, y el HUD (`div.rs[role=group][aria-label="Resumen del cálculo"]`,
   `data-testid="result-summary"`) con el dato clave del tipo: voladizo, FS mínimos al deslizamiento y al volcamiento con
   su caso; berlinés, factibilidad, cargas de diseño y pila; tablestaca, ficha y momento máximo; empuje sísmico, ΔP_AE y
   empuje estático. «Desactualizado» si no vale; nunca un veredicto verde; avisos del motor con su conteo y enlace a
   Resultados; con sismo en el voladizo, la línea «El sismo da el empuje ΔP_AE, no un FS». Resultados: las tablas de hoy
   sin las figuras, la tabla de casos con selección (el HUD y la figura siguen el caso elegido). Alternativas: el barrido
   del berlinés. Informe: título, contenido, exportaciones y el editor JSON.
7. **FS con tres decimales** en todo FS del muro (MB-E18 punto 4), en el HUD, las tablas, el chip y el CSV.
8. **Carga diferida intacta**: la ruta de muros no descarga el editor (`carga_diferida.mjs` en verde) y la ruta del talud
   no descarga el código de muros. `ActionFoot` admite `reportIcon?` (por omisión el ícono PDF, el HTML del editor no
   cambia: la prueba dorada `generic.test.ts` sigue igual).
9. **e2e.** `docs/mb/e2e/muros.mjs` se reescribe para el armazón en la ola 3 (P1-E) con W01–W12 de `PLAN_A.md`; las
   tareas de la ola 2 entregan sus propias sondas y capturas. La ola 2 se integra en una rama `mb-p1` y pasa a
   `mb-integracion` recién con la ola 3 en verde.

### MB-E20 · Modelo A, fase 2: un solo documento activo (talud o muro) dentro de `App`

La herramienta de muros deja de ser una página aparte: `App` monta el documento activo, que es un talud (`EditorApp`) o un
muro (`WallApp`), bajo la misma cabecera. MB-E1 se amplía a lo que sigue. `src/engine/**`, `.ogs.json`, `.ogw.json`,
`ogs-core` y los dos WASM siguen idénticos. Para el documento de talud valen A01–A17 sin cambios, salvo los ítems nuevos
del menú «Archivo» y la salida del enlace «Muros» de la cabecera.

1. **Un documento activo.** `App` guarda el tipo activo (`'slope' | 'wall'`) y monta uno solo de los dos; el otro se
   desmonta. La URL lo refleja con `history.replaceState`: `?herramienta=muros` con un muro activo y sin parámetro con
   un talud. Así, recargar vuelve al mismo tipo y su borrador ofrece recuperarse. Los enlaces viejos a
   `?herramienta=muros` siguen abriendo un muro. Desaparecen `WallPage`, el enlace «Muros» de la cabecera del editor y
   el enlace «Taludes» de la cabecera de muros. El subtítulo de la cabecera dice el tipo: «Estabilidad de taludes 2D ·
   equilibrio límite» o «Diseño de muros · <tipo>».
2. **Cambiar de tipo.** Desde el talud: «Archivo ▸ Nuevo ▸ Muro ▸» con los cuatro tipos, los ejemplos de muro en el
   selector de ejemplos (en su propio grupo) y «Abrir» con un `.ogw.json` (se detecta por `format` y, sin `format`, por
   `wall.type`). Desde el muro: «Archivo ▸ Nuevo ▸ Talud» (el modelo inicial del editor) y «Abrir» con un `.ogs.json`.
   Si el documento que se deja tiene cambios sin guardar, se pide la misma confirmación que al abrir otro archivo. Si
   se confirma, su borrador se borra, como al reemplazar un documento del mismo tipo.
3. **Contrato entre los dos lados.** `WallAppProps` gana `initial?: { text: string; fileName: string | null } | {
   newKind: WallKind }` y `onSwitchToSlope?: (open: { text: string; fileName: string } | null) => void`.
   `EditorAppProps` gana `initialOpen?: { text: string; fileName: string }` y `onSwitchToWall?: (init:
   WallAppProps['initial']) => void`. Cada lado confirma el descarte antes de llamar al cambio.
4. **Carga diferida.** Con un muro activo no se descarga el código del editor (el módulo con «Sismo (pseudoestático)»).
   Con un talud activo no se descarga el código ni el WASM de muros. El JS de la ruta de muros no crece más de un 10 %
   frente a la fase 1. `carga_diferida.mjs` lo mide.
5. **Ayuda y guía.** «Ayuda» gana una sección «Diseño de muros», con los cuatro tipos, cómo se cambia de documento y el
   sentido de `k_v` en cada uno. La guía de primera visita solo se ofrece con un talud activo.

### MB-E21 · Un solo verbo para el cálculo: «Calcular»

Decisión del usuario: el botón que calcula se llama **«Calcular»** en toda la aplicación, tanto en el talud como en el
muro. Reemplaza a «Comprobar» en los criterios del contrato UA: **A05** se lee «Fondo de "Calcular"» y **A11** «un solo
control visible con nombre "Calcular"».

1. **Qué cambia.** Todo texto visible o accesible que nombra la acción de calcular, su botón o el estado del cálculo que
   lanza:
   - el rótulo y el nombre accesible del botón del pie y de la cabecera plegada;
   - las frases «Pulse «Comprobar»…» → «Pulse «Calcular»…»;
   - «Comprobando…» → «Calculando…»;
   - la vista Casos: «Comprobar caso» → «Calcular caso», y su «Comprobando…» → «Calculando…»;
   - la Ayuda, con su tabla de atajos «Ctrl+Intro · Calcular (validar y calcular)»;
   - la guía de primera visita;
   - los avisos y las pistas de exportación;
   - los textos de estado de los paneles que se refieren a ese cálculo.

   El atajo (Ctrl+Intro), `aria-keyshortcuts`, las clases (`ua-check`), los `id` y los `data-testid` no cambian.
2. **Qué no cambia.**
   - Los usos de «comprobar» con el sentido de verificar una condición, como «el motor la comprueba» o «se comprueba
     con una tabla».
   - «Casos de verificación» y la columna de comparación con el valor publicado.
   - Los comentarios de código que citan decisiones históricas (pueden actualizarse si nombran el botón).
   - Los contratos y briefs ya cerrados: este punto es la enmienda.
3. **Pruebas.**
   - Las pruebas de vitest y los guiones e2e que buscan «Comprobar» pasan a buscar «Calcular». No se pierde ninguna
     comprobación ni se relaja su criterio.
   - La prueba dorada `generic.test.ts` / `generic.golden.json` se actualiza solo en el verbo: su diff contra el dorado
     anterior contiene únicamente «Comprobar» → «Calcular».
   - Un guion nuevo o una comprobación agregada verifica que en el talud y en el muro, en los dos temas y a 1440 y 390,
     no queda ningún texto visible ni nombre accesible con «Comprobar» o «Comprobando».

### MB-E22 · Menú «Archivo» y chip de estado coherentes entre talud y muro

Corrige MB-E20 punto 2 a partir de la revisión visual de la fase 2: el bloque «Nuevo» del talud mezclaba una acción
(«Nuevo» = modelo vacío) con un encabezado, los tipos de muro no tenían sangría y parecían del mismo nivel que «Talud
simple…» y «Abrir», y el muro usaba otros nombres («Nuevo: Talud», «Nuevo: <tipo>», «Abrir…»). Además, «Nuevo: Talud»
abría el ejemplo inicial del editor «sin cambios», que no es un documento nuevo.

1. **Bloque «Nuevo» idéntico en los dos menús**, con el mismo componente, orden y nombres:
   - El rótulo de sección «Nuevo» va con el estilo de los rótulos de sección del menú («Ejemplos destacados»). No es un
     botón.
   - «Talud vacío», con la nota «sin regiones, para dibujarlas». Es el antiguo ítem «Nuevo» del talud.
   - «Talud simple…», que abre el diálogo de talud simple.
   - «Muro», un disclosure con `aria-expanded`. Debajo van los cuatro tipos, con sus títulos y sin «Nuevo:». Llevan una
     sangría de al menos 16 px más que «Muro» y una guía vertical que los agrupa. El grupo conserva
     `role="group"` y `aria-label="Tipo de muro"`.
   - Desde el muro, «Talud vacío» y «Talud simple…» cambian al talud (tras confirmar el descarte). Llegan,
     respectivamente, al modelo vacío y al modelo vacío con el diálogo de talud simple abierto. Desde el talud, los tipos
     de muro funcionan como en MB-E20.
2. **Contrato.**
   - `SlopeOpen` pasa a ser `{ text: string; fileName: string } | { newSlope: 'empty' | 'simple' }`.
   - `onSwitchToSlope(open: SlopeOpen)` ya no recibe `null`.
   - `EditorApp` con `initialOpen.newSlope` arranca con el modelo vacío y, con `'simple'`, abre además el diálogo. Si se
     cancela, queda el modelo vacío.
   - `WallInitial` se define una sola vez, en `wall/start.ts`; `appKind.ts` lo reexporta.
3. **Mismos nombres para lo mismo.** «Abrir», sin puntos suspensivos (igual que «Importar DXF»: el selector de archivos del
   sistema no es un diálogo de la app), y «Guardar», en los dos menús.
4. **Carga diferida.** El bloque «Nuevo» vive en un módulo liviano compartido (`ui/NewDocumentItems.tsx`). Solo depende de
   `appKind` y `wall/types`, nunca del editor ni de `WallApp`, para que MB-E20 punto 4 siga valiendo.
5. **Chip de estado con el mismo vocabulario.**
   - Sin resultado y sin problemas, el muro dice «Listo para calcular», como el talud; hoy dice «Sin calcular».
   - Con un resultado de una versión anterior dice «Resultados desactualizados»; hoy dice «Cambios sin calcular».
   - «Calculando…», «Calculado · …» y «Error de cálculo» no cambian.
6. **Objetivos y A12.** El bloque cumple 24 px a 1440 y no desborda a 390 ni a 320. Ningún nombre lleva dingbats.

### MB-E23 · El muro valida los datos obligatorios antes de calcular

Se encontró al revisar la fase 2 en Chrome, con «Archivo ▸ Nuevo ▸ Muro ▸ Muro en voladizo» seguido de «Calcular»:

- Los pasos dicen «Faltan 8 datos», pero el chip dice «Listo para calcular».
- «Calcular» manda el documento incompleto al motor.
- Se ve el error crudo del esquema en inglés: «meta: el documento no coincide con el esquema: missing field `id`».

El talud, en cambio, valida en local antes de llamar al motor (`engineCheck.ts`: `validateLocal` y `localErrorsText`) y su
chip dice «Modelo con N problemas». El motor y `ogs-wall` no cambian.

1. **Faltantes.** Salen de la misma fuente que los resúmenes de los pasos (`wall/state/steps.ts`): los campos obligatorios
   y los condicionales (`missingExtra`) de todos los pasos del tipo, no solo del paso activo. Se agrega una función pura
   que devuelve la lista ordenada por paso, con `{ step, path, label }`. El rótulo es el del formulario. La cuenta de los
   pasos y la de esta lista tienen que coincidir, y una prueba lo verifica para los 4 tipos.
2. **Chip.** Sin resultado y con N > 0 faltantes, dice «Faltan N datos» (o «Falta 1 dato»), con tono de aviso. Su `title`
   lista los rótulos; si son más de 6, muestra los 6 primeros y «y N más». Con 0 faltantes y sin resultado dice «Listo para
   calcular» (MB-E22). Si hay un resultado y el documento cambió, «Resultados desactualizados» manda, aunque falten datos.
3. **«Calcular» con faltantes** (botón, Ctrl+Intro y la cabecera plegada):
   - No llama al motor y no borra el resultado anterior si existe.
   - Muestra en el área de mensajes del Lienzo (la misma que hoy muestra el error) «Faltan N datos para calcular:», la
     lista de rótulos agrupada por paso y un botón «Ir al primer dato que falta». Ese botón abre su paso, despliega la
     barra si está plegada (o la hoja inferior en móvil) y lleva el foco al campo (`wf-<ruta>`).
   - El mensaje se anuncia una vez en la región viva del armazón.
   - El botón sigue habilitado, como en el talud.
4. **Errores del esquema que llegan del motor** (JSON editado a mano o un caso que la lista no cubre): se traducen los
   patrones de serde.
   - «missing field `x`» → «falta el campo «x»».
   - «unknown field `x`, expected …» → «campo desconocido «x»».
   - «invalid type: X, expected Y» → «tipo no válido: se esperaba Y».
   - «invalid value: …» → «valor no válido: …».
   - Se conserva la ruta del documento («meta», «wall.key»…). El texto original queda en el `title` del mensaje.
   - Ningún texto visible del muro lleva «missing field», «unknown field», «invalid type» ni «expected».
5. **Documento nuevo.** El aviso «Documento nuevo de tipo «X».» suma «Complete los N datos que faltan o abra un ejemplo
   desde «Archivo».», con el N real.

### MB-E24 · Puente talud → muro: «Diseñar un muro desde este talud…»

Fase 3 del modelo A. Crea un documento de muro a partir del talud abierto y muestra antes qué se copia, qué se convierte y
qué impide el puente. Referencias: maqueta A (README, «Puente talud → muro»; captura `07-puente-talud-bloqueado`) y X5 §5.1.
No cambian el motor, `ogs-core`, `ogs-wall`, `.ogs.json`, `.ogw.json` ni los WASM.

1. **Entrada.** En el menú «Archivo» del talud, después del bloque «Nuevo» (MB-E22), va el ítem «Diseñar un muro desde
   este talud…». Abre un diálogo modal «Diseñar un muro desde este talud» con:
   - el tipo de muro: los cuatro tipos con sus títulos; por omisión, «Muro en voladizo»;
   - la tabla de mapeo, con las columnas «Dato», «En el talud», «En el muro» y «Estado»;
   - los botones «Crear el muro» y «Cancelar».
2. **Estados de cada fila** (cambian con el tipo elegido):
   - «Se copia».
   - «Se convierte», con la regla escrita en la fila.
   - «No se traslada», con el motivo.
   - «Bloquea», con el motivo y un botón «Ir al campo». El botón cierra el diálogo, lleva al paso del talud que
     corresponde y pone el foco en el campo.

   Con al menos una fila «Bloquea», «Crear el muro» queda deshabilitado, y un texto junto a él dice cuántas filas
   bloquean.
3. **Reglas de mapeo.** Viven en un módulo puro, `apps/web/src/bridge/slopeToWall.ts`, sin React ni WASM.
   - **Geometría:**
     - El terreno del talud (el borde superior de las regiones) tiene que ser dos mesetas horizontales unidas por la cara
       del talud, con una tolerancia de 0,01 m. Si no, «Bloquea: el muro exige terreno horizontal a cada lado», y el
       botón lleva al paso «Geometría».
     - La altura retenida es H = meseta alta − meseta baja. Se escribe en el campo de altura del tipo:
       - berlinés: `wall.height`;
       - tablestaca: `retained_height`;
       - voladizo: la altura total del vástago más la base. En este tipo se copia como altura retenida, y el reparto
         entre vástago y base queda por completar.
       - Empuje sísmico: el campo que su esquema use para H.
       Lee los nombres exactos en `crates/ogs-wall/schema/ogw-0.2.schema.json`.
   - **Suelo:**
     - El suelo retenido es el material de la región que contiene el punto (cara − 0,5 m, meseta baja + H/2). El suelo
       bajo el fondo de la excavación es el de la región que contiene (cara + 0,5 m, meseta baja − 0,5 m).
     - Si entre la meseta baja y la alta, del lado retenido, hay más de un material: «Bloquea: el muro admite un solo
       estrato retenido».
     - Un material que no sea Mohr-Coulomb (Su, Hoek-Brown, por puntos…) da «Bloquea: el muro usa Mohr-Coulomb», y el
       botón lleva a «Materiales».
     - Se copian γ, φ′ y, si existe en el esquema del tipo, γ_sat.
     - c′ > 0 en un material que el muro exige sin cohesión: «Bloquea: el muro exige c′ = 0», y el botón lleva a ese
       material.
   - **Agua:**
     - Si el talud tiene una línea piezométrica y el tipo admite agua (según su esquema), se convierte a la profundidad
       que pide el muro, medida desde la coronación en la cara.
     - Si la línea no es horizontal del lado retenido: «Bloquea: el muro exige un nivel freático horizontal».
     - Si el tipo no admite agua: «Bloquea: el <tipo> no admite agua; elija la tablestaca o quite el agua», y el botón
       lleva a «Agua».
   - **Sobrecarga:**
     - Una carga uniforme que cubre toda la meseta alta (de su extremo hasta la cara) se copia como sobrecarga.
     - Una carga uniforme parcial o una carga lineal da «No se traslada: el muro admite solo sobrecarga uniforme en todo
       el terreno retenido».
   - **Sismo:**
     - k_h se copia como una lista de un valor, en los tipos que tienen sismo.
     - **k_v se convierte: k_v (muro) = −k_v (talud).** La fila lo dice con flechas: «talud: ↓ positivo hacia abajo →
       muro: ↑ positivo hacia arriba».
     - En los tipos sin sismo: «No se traslada».
   - **Refuerzos, grietas, superficies y búsqueda:** «No se traslada», con una fila por clase presente.
4. **Resultado.**
   - El muro nuevo nace con:
     - el esqueleto del tipo (MB-E23);
     - `meta.id` «muro-nuevo»;
     - `meta.title` «Muro desde «<título del talud>»».
     - los datos mapeados.

     Lo demás queda por completar, y el chip dice «Faltan N datos».
   - El cambio de documento sigue MB-E20: el talud se cierra, y si tiene cambios sin guardar se pide la misma
     confirmación.
   - El aviso del muro dice: «Muro creado desde el talud «X»: se copiaron N datos y se convirtió k_v. Complete los M
     datos que faltan.» Solo nombra la conversión si la hubo.
   - La entrada `initial` de `WallApp` y su aviso se arman en `wall/start.ts`. No hay props nuevas en `WallApp`.
5. **Ayuda.** La sección «Diseño de muros» (MB-E20.5) suma un párrafo sobre el puente: qué copia, qué bloquea y el
   sentido de k_v.
6. **Pruebas.**
   - **En Node** (`slopeToWall.test.ts`), con el ejemplo ACADS 1(a), que tiene c′ = 3 y da «Bloquea» en c′, y con
     modelos sintéticos:
     - corte de 6 m en arena: H = 6 y todo se copia;
     - terreno con pendiente arriba;
     - dos estratos retenidos;
     - agua en voladizo y en tablestaca;
     - sobrecarga total y parcial;
     - k_v = 0,05 → −0,05;
     - material Hoek-Brown.
   - **e2e** (`docs/mb/e2e/puente.mjs`, en `run_regression.sh`), en los dos temas, a 1440 y a 390:
     - el diálogo con ACADS bloqueado;
     - «Ir al campo» deja el foco en c′;
     - con c′ = 0 se crea el muro, que tiene los valores mapeados en sus campos (por id `wf-<ruta>`), el título nuevo y
       el chip «Faltan N datos»;
     - k_v invertido;
     - axe sin violaciones con el diálogo abierto;
     - sin errores de consola.

### MB-E25 · Informe PDF del muro

Fase 3 del modelo A. El muro gana «Informe PDF», que es el equivalente del informe del talud. Referencia: X6 §1–§2. No
cambian el motor, `ogs-wall`, los formatos ni los WASM.

1. **Escritor compartido.**
   - La clase `Writer` de `report/pdf.ts` y sus utilidades (tablas, anchos de columna, pie, fuentes, paleta) pasan a
     `report/writer.ts`, sin cambiar la salida del talud.
   - Prueba dorada: con los PDF de las pruebas del talud, el texto extraído y el número de páginas tienen que ser
     idénticos antes y después.
   - `report/writer.ts` no puede importar nada del editor, de `render/**` ni de `geometry/viewport`.
2. **Dónde y cuándo.**
   - Va el botón «Informe PDF» en la vista Informe del muro y en el pie de acción, en el mismo lugar que en el talud.
   - Se habilita con un resultado al día, con la misma regla que «Informe (JSON)».
   - El módulo del PDF del muro (`wall/report/**`), jsPDF y las fuentes se cargan con `import()` al pulsar.
   - El JS que pide la ruta de muros al abrir no puede crecer más de 2 kB; lo mide `carga_diferida.mjs`.
   - El PDF usa el informe ya calculado y no vuelve a llamar al motor.
   - Nombre del archivo: `<meta.id>-informe.pdf`.
3. **Contenido.**
   - **Partes comunes:**
     - A4 vertical, con DejaVu, en un solo idioma (español).
     - Portada con el título del documento, el tipo de muro, la fecha y la versión de `ogs-wall`.
     - Al final, las secciones «Avisos» (con el mismo texto que muestra la app), «Hipótesis», «Referencias» (la fuente del
       ejemplo, si lo es) y «Versión y advertencia».
     - FS con tres decimales.
     - Ningún texto lleva notación con guion bajo. Los símbolos van con subíndice compuesto: base en tamaño normal y
       subíndice al 70 %, bajado 0,3 em. Para eso se escribe una función de texto con subíndices en `writer.ts`.
   - **Secciones por tipo** (X6 §2.2):
     - **Voladizo:** geometría y pesos; coeficientes; casos de equilibrio con FS al volcamiento y al deslizamiento, con y
       sin pasivo, marcando el mínimo de cada columna (MB-E16.13); fuerzas por caso; sismo, si hay.
     - **Berlinés:** datos del muro; presiones y cargas; anclajes por fila; pilas y empotramiento; alternativas (las
       10 mejores y la elegida, con una nota del total).
     - **Tablestaca:** presiones; empotramiento y largo; momento máximo; presión neta.
     - **Empuje sísmico:** la tabla del barrido por k_h y su gráfico.
   - **Figura vectorial a escala**, dibujada con la geometría pura que ya existe (`retaining.ts`, `sheetPile.ts`,
     `geometry.ts`, `berlinLayout.ts`, `seismic.ts`) en primitivas de jsPDF, con la paleta de papel. La escala va escrita
     en el pie de la figura y es una de la serie normalizada. Los rótulos no se pisan.
   - **Advertencia del muro**, con este texto exacto: «Este informe resume un cálculo de diseño preliminar de un muro de
     contención hecho con ogs-wall. No reemplaza el criterio de un profesional responsable ni las verificaciones que
     este programa no hace: estabilidad global, capacidad de soporte, asentamientos y diseño estructural de los
     elementos. Revise los datos de entrada y los resultados antes de usarlos.»
4. **Pruebas.**
   - **En Node**, para Craig 6.4, FHWA ej. 1, Das y Kramer 11.1, leyendo el texto con el mapa ToUnicode:
     - están las secciones del tipo y los FS (Craig: «1,380» y «2,584»);
     - no hay «_» en el texto;
     - la fuente es DejaVu embebida;
     - la advertencia es la exacta.
   - **e2e** (grupo «P» en `muros.mjs`), en los cuatro tipos:
     - la descarga existe, empieza por `%PDF` y pesa menos de 1,5 MB;
     - el botón está deshabilitado sin resultado y con resultado desactualizado;
     - `carga_diferida.mjs` mide que jsPDF no se pide al abrir la ruta.

### MB-E26 · Correcciones de la ola 1 de la fase 3 (puente e informe PDF)

Sale de la revisión del coordinador sobre `mb-p3` (capturas de `puente.mjs` y páginas de los PDF). Corrige MB-E24.4 y
MB-E25.3. No cambian el motor, `ogs-wall`, los formatos ni los WASM.

1. **Aviso del muro creado desde el talud** (corrige MB-E24.4). El texto pasa a ser:
   «Muro creado desde el talud «X»: se copiaron N datos y se invirtió el signo de k<sub>v</sub> (en el muro, positivo
   hacia arriba). Complete los M datos que faltan.»
   - El símbolo se pinta con subíndice real, con el mismo mecanismo que los rótulos (`<Sub>`/`fieldLabels`). En el
     DOM no puede quedar «k_v» ni «k v».
   - Si no hubo conversión de k<sub>v</sub>, esa parte no aparece (como hoy).
2. **Ningún texto visible del muro lleva guion bajo.** Avisos, aviso de faltantes, resúmenes de los pasos, HUD, chip,
   Resultados e Informe. Se exceptúa el contenido de `<code>`, que muestra rutas de campo.
   - `puente.mjs` y `muros.mjs` lo comprueban sobre el `innerText` de `main` y del armazón, sin los `<code>`, en cada
     tipo y tema que ya recorren.
3. **Mayúscula inicial sin romper símbolos.** Hoy hay tres `capitalize` (`wall/labels.tsx`, `wall/WallApp.tsx` y
   `wall/report/content.ts`) que convierten «k_h = 0,550…» en «K_h…», que es otro símbolo.
   - Se reemplazan por una sola función compartida que solo pone mayúscula si la primera palabra tiene dos o más
     letras latinas en minúscula, sin `_`, `′`, dígitos ni letras griegas.
   - «el muro…» → «El muro…»; «k_h = 0,550…», «φ′ …», «δ_b …» y «q = 10…» quedan como están.
   - Se usa en la app y en el PDF, con pruebas de esos cinco casos.
4. **Estado de los pasos tras crear el muro desde el talud.** En la captura `muro-creado-*-1440`, el paso «Interfaz y
   pasivo» aparece en rojo («!») cuando su resumen dice solo «Faltan 2 datos». Los demás pasos con faltantes muestran
   el estado de faltante.
   - La regla es la de MB-E23: el rojo es solo para un valor inválido; un paso al que solo le faltan datos usa el
     estado de faltante.
   - Averigua la causa y corrígela donde esté:
     - si el puente escribe un valor que el muro rechaza, se corrige el mapeo y se suma una prueba;
     - si el estado del paso confunde faltante con inválido, se corrige el cálculo del estado.
   - Comprueba también un voladizo creado con «Nuevo ▸ Muro ▸ Muro en voladizo».
   - El e2e lee el estado de cada paso del muro creado y exige que ninguno quede en rojo sin un valor inválido.
5. **Campo k<sub>v</sub>.** En la captura, «−0,05» se ve en letra monoespaciada y «0,15» de k<sub>h</sub> en la letra de
   la interfaz.
   - Todos los campos numéricos del formulario usan la misma familia tipográfica; el e2e compara el `font-family`
     calculado de k<sub>h</sub> y k<sub>v</sub>.
   - En los resúmenes de los pasos y en el PDF, un número negativo usa el signo menos tipográfico «−» (U+2212). Los
     campos editables conservan el guion para poder escribir.
6. **Rótulos de las figuras del PDF** (corrige MB-E25.3).
   - **Voladizo (Craig, p. 2):** la cota «H = 5,40 m» cae justo en la punta de la flecha de P<sub>qh</sub> y se lee
     como su rótulo.
   - **Berlinés (FHWA, p. 2):** el rótulo «p<sub>e</sub> = 43,6 kPa» cruza el borde del diagrama de presiones.
   - **Regla para las cuatro figuras:**
     - ningún rótulo se superpone a otro;
     - ningún rótulo queda a menos de 1,5 mm de una punta de flecha, de una cota o del contorno de un diagrama que no sea
       el suyo;
     - todo rótulo queda dentro del marco de la figura.
   - Las cotas van por fuera de las flechas de fuerza.
   - Pruebas en Node para Craig, FHWA, Das, Kramer y S2: con las cajas de los rótulos (ancho medido con la métrica de
     jsPDF) y los segmentos de flechas, cotas y contornos, no hay intersecciones.
   - Revisa las páginas en PNG y descríbelas en el informe.

### MB-E27 · Puente muro → talud: «Revisar la estabilidad global…»

Fase 3 del modelo A. Crea un talud a partir del muro abierto para revisar su estabilidad global con el motor de taludes,
sin cambiarlo. Decisión del usuario: el muro es una **región rígida** que fija la geometría y los anclajes y pilas son
**refuerzos** que aportan las fuerzas; si la superficie crítica cruza el muro, el resultado se bloquea. Exploraciones:
`evidencia/X5_estabilidad_global.md` (§3 a §6) y `evidencia/X7a_validacion_global.md` (casos, modelos y tolerancias),
con los modelos en `evidencia/x7a-modelos/`. No cambian `ogs-core`, `ogs-wall`, `.ogs.json`, `.ogw.json` ni los WASM.

1. **Entrada.**
   - En el menú «Archivo» del muro, después del bloque «Nuevo» (MB-E22), va «Revisar la estabilidad global…». Es
     simétrico a «Diseñar un muro desde este talud…».
   - Se habilita con un resultado al día del muro, con la misma regla que «Informe PDF». Sin resultado, queda
     deshabilitado y su `title` dice por qué.
   - En el empuje sísmico (`earth_thrust`) queda deshabilitado con el `title` «El empuje sísmico no define un muro: no
     hay estabilidad global que revisar».
   - El ítem abre un diálogo modal con el título «Revisar la estabilidad global». Tiene la misma tabla y los mismos
     estados que MB-E24.2 («Se copia», «Se convierte» con la regla, «No se traslada» con el motivo, «Bloquea» con el
     motivo e «Ir al campo»), los botones «Crear el talud» y «Cancelar», y un párrafo que explica la representación.
   - Reutiliza el componente de tabla del diálogo de P3-T: extráelo a `bridge/` si hace falta, sin cambiar lo que
     muestra el otro puente.
2. **Reglas de mapeo.** Viven en un módulo puro, `bridge/wallToSlope.ts`, sin React ni WASM. Toman el documento y el
   informe al día.
   - **Ejes:** la cara expuesta del muro está en x = 0, el terreno retenido a la izquierda (x < 0) y la excavación a la
     derecha, como en X5 §4 y X7a. La cota 0 es el fondo de la excavación.
   - **Extensión del modelo:**
     - del lado retenido, hasta x = −máx(3H; extremo horizontal del anclaje más largo + 5 m; talón + 3H);
     - del lado de la excavación, hasta x = máx(2H; 10 m);
     - hacia abajo, hasta la cota del pie − máx(H; 5 m).
   - **Muro como región rígida.** El material se llama «Muro (región rígida)», con c′ = 5000 kPa y φ′ = 45°.
     - **Voladizo:** el vástago y la losa (puntera, talón y llave, si el esquema la tiene) son polígonos con el γ del
       hormigón del documento, o 24 kN/m³ si el esquema no lo trae.
     - **Berlinés:** una franja de ancho igual al diámetro de la pila (`shaft_diameter`), desde la coronación hasta el
       pie (fondo − `design.embedment_adopted`).
     - **Tablestaca:** una franja de 0,3 m hasta el pie (fondo − el empotramiento del informe; busca la ruta).
     - En la franja, γ es el del suelo que desplaza en cada tramo: el retenido sobre el fondo y el de bajo el fondo
       debajo de él (X5 E1g18; con γ = 1 el FS cambia).
   - **Suelos.** Dos regiones Mohr-Coulomb: «Suelo retenido» sobre la cota 0 y «Suelo bajo el fondo» debajo, con γ, φ′,
     c′ y, si hay agua, γ_sat del documento.
   - **Anclajes del berlinés.** Uno por fila: un `anchor` con la cabeza en la cara del muro a la profundidad de la
     fila, la inclinación y el `spacing` del documento.
     - El largo libre es `design.unbonded_length[i]` y el bulbo `design.bond_length[i]`.
     - `tensile_capacity` = `end1_capacity` = `design.design_load[i]`.
     - El arrancamiento es `bond` con resistencia `bond.ultimate_transfer / bond.factor_of_safety`.
     - Es la misma receta que X7a §5.3. Verifica cada ruta en el informe real antes de usarla.
     - Las pilas del berlinés no van como refuerzo aparte: la franja ya las representa.
   - **Sobrecarga:** una `udl` desde el extremo izquierdo del modelo hasta la cara trasera del muro (el talón en el
     voladizo).
   - **Agua:** sigue la hipótesis del propio muro para su tipo (`docs/empujes-y-muros.md`). Detrás del muro va
     horizontal a la profundidad del documento; delante baja hasta el terreno en el pie, para que no quede agua libre
     delante (X7a §5.3). La fila escribe esa regla.
   - **Sismo:**
     - k<sub>h</sub> es el mayor valor de la lista del muro; la fila lo dice.
     - k<sub>v</sub> (talud) = −k<sub>v</sub> (muro), con las mismas flechas que MB-E24.
     - Sin sismo en el muro, el talud queda estático.
   - **Búsqueda:**
     - circular con entrada y salida (`circular_entry_exit`): la entrada en la coronación detrás del muro, desde el
       talón o la cara trasera + 0,5 m hasta el extremo izquierdo; la salida en el fondo delante del muro, desde la cara
       + 0,1 m hasta el extremo derecho;
     - métodos Bishop, Spencer y Morgenstern-Price, con el número de dovelas por omisión del editor.
     - Así se evitan los arcos someros que X7a encontró sin restricción (FS 1,06 en un arco de 0,33 m).
   - **Lo que no se traslada:** vuelco, deslizamiento de la base, capacidad de soporte, momentos, deflexión, pretensado,
     el perfil de la pila y la interfaz muro–suelo. Una fila por cada uno que aplique al tipo.
   - **Bloquea:**
     - unidades que no sean SI;
     - un dato que el talud no admite;
     - un informe sin la ruta que la regla necesita, con el nombre de la ruta.
3. **Resultado.**
   - El talud nace con:
     - `meta.id` «estabilidad-global» y `meta.title` «Estabilidad global de «<título del muro>»»;
     - una descripción que dice de qué muro sale y con qué representación.
   - El cambio de documento sigue MB-E20: el muro se cierra, con la misma confirmación si tiene cambios sin guardar.
   - El aviso del talud dice: «Talud creado desde el muro «X» para revisar su estabilidad global: el muro es una región
     rígida y los anclajes, refuerzos. Pulse «Calcular».»
   - La entrada `initial` del editor y el aviso se arman en un módulo de arranque del talud, sin props nuevas en
     `EditorApp` más allá de las que ya use el cambio de documento.
4. **Revisión del resultado.** El editor conserva en memoria, mientras el documento esté abierto, el origen del talud:
   los polígonos rígidos, el pie y los anclajes. No se guarda en el archivo, porque el formato no cambia.
   - Después de «Calcular», la vista de resultados muestra un bloque «Revisión del muro» con:
     - **«Bloquea»**, en rojo, si la superficie crítica de cualquier método entra más de 0,01 m en un polígono rígido.
       El texto es «La superficie crítica cruza el muro: este FS no es el de estabilidad global.» No hay margen mínimo
       bajo el pie: rozar la esquina es lo normal (X7a: 0,014 y 0,026 m).
     - Si no bloquea, «La superficie crítica pasa bajo el pie del muro (a d m)», con d medido en la vertical del pie.
     - Si el motor avisa `reinforcement_outside_mass`, la nota «Los anclajes no intervienen en la superficie crítica.».
     - Siempre, «Esta revisión no reemplaza el diseño estructural del muro ni la capacidad de soporte.» y la línea de
       validación del punto 5.
   - Si el usuario cambia las regiones, el origen se descarta y el bloque dice «El talud cambió: la revisión del muro
     ya no aplica.».
5. **Validación** (decisión del usuario: con ejemplos publicados; lo que no calce se declara «no validado»).
   - **Pruebas con el WASM** (`bridge/globalStability.engine.test.ts`, como las de `results02`).
     - **GEO5, manual de ingeniería, cap. 8 (talud con muro de gravedad):**
       - en la superficie publicada (17,61; 3,08; R 7,81), Bishop, Spencer y MP dentro de ±2 % de 1,82, 1,79 y 1,80;
       - con búsqueda restringida, Bishop dentro de ±3 % de 1,82.
       - El modelo es `evidencia/x7a-modelos/C8_fija.ogs.json` y `C8_restr.ogs.json`, copiados a un fixture del repo
         con la fuente y la página. La prueba verifica además que la región rígida del fixture usa los mismos c′ y φ′
         que el puente.
     - **FHWA-IF-99-015, ap. A, ej. 1, por el puente** (desde `fhwa_ejemplo_1` y su informe):
       - se fija el FS del motor (±0,5 %) como regresión, con un comentario que lo compara con el 2,5 publicado. La
         fuente no da método ni superficie: no validado (X7a, −11 a −14 %).
       - Se comprueba que la crítica no bloquea.
     - **Craig 6.4 por el puente:** se fija el FS (±0,5 %) como regresión y se comprueba que la crítica pasa bajo la
       losa.
   - **La línea de validación del bloque** dice: «Representación validada contra GEO5 (talud con muro de gravedad,
     ±2 %). Sin validar contra FHWA-IF-99-015, ej. 1: la fuente no da método ni superficie.»
   - **`docs/limitaciones.md`**, sección nueva «Estabilidad global desde el muro»: la representación, los casos, las
     cifras, lo que no se traslada y el pendiente de validar el voladizo de GEO5 (manual n.º 2, «utilización» 40,8 %
     sin definición).
6. **Ayuda.**
   - La sección «Diseño de muros» suma un párrafo sobre este puente.
   - El párrafo del puente talud → muro deja de decir «k_v» y pinta k<sub>v</sub> con subíndice real, como el resto de
     la Ayuda.
7. **Pruebas.**
   - **En Node,** `bridge/wallToSlope.test.ts`, para los tres tipos:
     - polígonos, materiales, anclajes, sobrecarga, agua, sismo (k<sub>v</sub> invertido, k<sub>h</sub> máximo) y
       límites de búsqueda;
     - bloqueos;
     - el empuje sísmico, deshabilitado.
   - **La revisión del punto 4,** con superficies sintéticas que cruzan, rozan y pasan bajo el pie.
   - **e2e** (`docs/mb/e2e/estabilidad_global.mjs`, en `run_regression.sh`), en los dos temas, a 1440 y a 390:
     - el ítem está deshabilitado sin resultado y en el empuje sísmico;
     - con FHWA y con Craig: diálogo, «Crear el talud», «Calcular», el bloque «Revisión del muro» sin bloqueo y FS dentro
       de ±1 % de las pruebas con el WASM;
     - axe sin violaciones;
     - sin errores de consola;
     - sin «_» visible fuera de `code`, `pre` y `textarea`.
   - **Carga:** el diálogo y el módulo de mapeo se cargan con `import()` al pulsar. La ruta de muros suma como mucho
     1,5 kB a la base de MB-E29.1.

### MB-E28 · Casos de verificación de muros

Fase 3 del modelo A. Decisión del usuario: los casos de muro van en la vista «Casos de verificación» existente, con un
filtro «Taludes | Muros», y se publican primero FHWA, Kramer, Das y Craig. Exploraciones: `evidencia/X6_informe_y_casos.md`
(§3) y `evidencia/X7b_casos_muro.md`, con los borradores en `evidencia/x7b-casos/` y la tabla de 52 magnitudes en
`evidencia/x7b-casos/tabla_muros.csv`. No cambian el motor, `ogs-wall`, los formatos ni los WASM.

1. **Datos.**
   - Un JSON por caso en `verification/wall/cases/`, con `id`, `title`, `document` (ruta al `.ogw.json` de
     `apps/web/src/wall/examples/`, sin duplicarlo), `source` (referencia completa, con edición y páginas) y `checks[]`.
     Cada check tiene `id`, `label` (con la notación de subíndices de la app), `unit`, `path` (ruta al valor en el
     informe JSON de `ogs wall`), `published`, `tolerance` (relativa, la del oráculo), `published_by` (página, tabla o
     ecuación) y, si aplica, `note`.
   - `excluded[]` lista las magnitudes que no se publican, con el motivo: conflicto de fuentes (Das L<sub>4</sub>, D y
     la raíz de la cuártica, X7b C13–C15) o «el informe no la expone».
   - Los genera un script, `verification/wall/tools/gen_cases.py`, desde los oráculos (`oraculo.py`, `oraculo_t1.py`),
     para que los números salgan de un solo sitio. Una prueba de Python compara la regeneración byte a byte, como
     `test_oraculo_mb2.py`.
   - **Esta ola** publica A (FHWA ej. 1, 13 checks), B (Kramer 11.1, 6), C (Das, 14 menos C13–C15) y D (Craig 6.4 (a),
     7), según X7b. Antes de escribir cada check, verifica su ruta y su valor con `ogs wall`.
   - BS 8110 y ASDIP quedan para otra ola. Se nombran en la documentación de los casos como pendientes; ASDIP irá
     rotulado «manual de software del fabricante».
2. **Vista.**
   - En «Casos de verificación» del talud va un grupo de radios «Taludes | Muros» encima del selector de caso. Por
     omisión es «Taludes», que muestra lo de hoy, sin cambios.
   - Con «Muros»:
     - el selector lista los casos de muro;
     - la sección muestra el tipo de muro, la fuente y un resumen de los datos;
     - «Calcular caso» corre el motor de muros sobre el documento del caso y llena la tabla «Verificación».
   - **Columnas de la tabla:** Magnitud (con subíndices reales), Publicado, Calculado, Diferencia (%), Tolerancia, Estado
     («Cumple» / «No cumple») y Fuente. Con el mismo criterio escrito que el talud: |calculado − publicado| / publicado ≤
     tolerancia.
   - Debajo, «Magnitudes no publicadas» con `excluded[]` y sus motivos.
   - Los controles de métodos, sección y «Medir» del talud no aparecen con «Muros».
   - El motor y los casos de muro se cargan con `import()` al elegir «Muros». Abrir el editor o los casos con
     «Taludes» no pide el WASM de muros; lo comprueba `carga_diferida.mjs`, que se extiende.
   - **Lo que no se importa:** el muro no importa `slope/CasesView.tsx`, y la vista no importa `wall/WallApp.tsx` ni
     `ui/ResultsTable.tsx` para lo nuevo (X6 §3.4). Si hace falta `formatNumber`, se extrae a un módulo pequeño.
3. **Pruebas.**
   - **En Node:**
     - cada caso valida contra un esquema;
     - cada ruta existe en el informe;
     - la evaluación da «Cumple» en todos los checks con el WASM de muros (como `results02`).
   - **Python:** la regeneración byte a byte.
   - **e2e** (`docs/mb/e2e/casos_muro.mjs`, en `run_regression.sh`), en los dos temas, a 1440 y a 390:
     - el filtro funciona;
     - los cuatro casos calculan con todos sus checks «Cumple» y el número de filas esperado;
     - «Taludes» sigue igual: un caso de talud calcula como hoy;
     - axe sin violaciones;
     - sin errores de consola;
     - sin «_» visible fuera de `code`, `pre` y `textarea`.

### MB-E29 · Tope de carga por ola y rótulos del Lienzo

1. **Tope de carga por ola.**
   - El tope de 2 kB de MB-E25.2 se cumplió: el informe PDF sumó 1 815 B. Las correcciones de P3-C sumaron 218 B.
   - Desde la ola 2 de la fase 3, `carga_diferida.mjs` mide la ruta de muros contra la base de la ola, que son los bytes
     al cerrar la anterior. Para esta ola son 497 811 B (`efd723db`).
   - P3-G, P3-K y P3-L suman como mucho 3 kB entre las tres. Cada brief fija la parte de cada una.
   - El tope global de MB-E20.4 (+10 % sobre la fase 1) sigue vigente.
2. **Rótulos del Lienzo** (igual que MB-E26.6, ahora en la app). En la vista Lienzo del muro (`wall/figures/**`) se
   aplica la misma regla que en el PDF, en los cuatro tipos y a 1440, 1280, 1024 y 390 px:
   - ningún rótulo se superpone a otro;
   - ningún rótulo queda a menos de 4 px de una punta de flecha, de una cota o del contorno de un diagrama que no sea el
     suyo;
   - el rótulo de una cota queda a 8 px o más de la línea de la cola de una flecha horizontal ajena.

   Hoy la cota «H» del voladizo choca con la flecha de P<sub>qh</sub> (Craig, S2). Las cotas van por fuera de las
   flechas de fuerza.

   El e2e de holguras (`labelClearanceFigures` y `forceArrowsInDrawing` en `muros.mjs`) mide la regla con
   `getBBox()`/`getBoundingClientRect()` en Craig, FHWA, Das, Kramer, S2 y `negative-3-1`.

### MB-E30 · Pulido de la fase 3

Sale de la revisión del coordinador de la ola 2: capturas de `estabilidad_global.mjs`, `casos_muro.mjs` y holguras del
Lienzo. No cambian el motor, `ogs-wall`, los formatos ni los WASM.

1. **«Revisión del muro» a 390 px.** El texto del bloque se corta por la derecha («…pasa bajo el pie del muro (a 0…»,
   «…de soporte…») en lugar de partirse.
   - El bloque tiene que caber en el ancho visible y partir sus líneas a cualquier ancho, aunque la tabla de
     resultados de abajo tenga desplazamiento horizontal.
   - El e2e lo mide en los dos temas, a 390 y a 1024: el borde derecho del bloque queda dentro del viewport y el
     `scrollWidth` de cada línea es menor o igual a su `clientWidth`.
2. **Casos de verificación de muros.**
   - **Resumen de datos del caso:** usa los mismos términos y rótulos que el formulario del muro. En Craig, «Vástago» y
     no «Pantalla». Toma los rótulos de la misma fuente (`wall/fieldLabels.ts` o equivalente) en lugar de escribirlos
     de nuevo.
   - **Selector de casos:** muestra el título completo del caso a 1440 y a 390, sin cortarlo. Si el ancho no alcanza,
     el título se parte o se muestra completo debajo del selector.
3. **Letra mínima de las figuras a 390 px.** En el Lienzo del muro (las cuatro figuras) y en el gráfico sísmico, ningún
   texto queda por debajo de 10 px de alto renderizado a 390 px. Hoy el gráfico de Kramer queda en unos 6 px.
   - La letra no se escala con el `viewBox`: se fija en px o se compensa la escala.
   - Las holguras de MB-E29.2 siguen en verde.
   - El e2e mide la altura renderizada (`getBoundingClientRect`) de cada `<text>` a 390 en Craig, FHWA, Das y Kramer.
4. **Tope de carga del pulido** (MB-E29.1). Base: 499 307 B al cerrar la ola 2 (`4684edb0`), que sumó 1 496 B de sus 3 kB.
   El pulido suma como mucho 1 kB a la ruta de muros.

### MB-E31 · Arbitraje de la revisión adversarial RMA y correcciones

Revisión RMA en `6f3008cb`, con tres lentes de Claude Opus 5.5 (Gemini y Terra sin cuota; decisión del usuario).
Informes en `evidencia/rma/RMA_{A,B,C}.md`. Las tres lentes dieron «APTO CON CORRECCIONES», sin CRÍTICAS. El
coordinador reprodujo con `ogs analyze` las cifras de cada ALTA numérica:
- S2 con k<sub>h</sub> = 0,70: 0,774;
- Das con 9 mm dentro del muro: 4,123 frente a 2,162;
- FHWA con búsqueda no circular: Spencer 1,628;
- FHWA con la franja solo sobre el fondo: 1,563.

Las ALTAS de interfaz las verificó en las capturas y los registros de la lente B. Esta enmienda manda sobre MB-E24.3,
MB-E27.1, .2, .4 y .5.

**Decisiones por hallazgo.** Mismo número, misma causa.

1. **k<sub>h</sub> del puente muro → talud** (A-01, B-06, C-01; A-11). El máximo de la lista o del barrido no es un
   k<sub>h</sub> de diseño, y puede superar el k<sub>h,lím</sub> del propio muro.
   - El diálogo tiene un selector «k<sub>h</sub> para la revisión» con «Estático (k<sub>h</sub> = 0)» y cada valor de la
     lista que tenga solución en el informe del muro. Los valores con k<sub>h</sub> ≥ k<sub>h,lím</sub> o `no_solution`
     no se ofrecen, y una nota los nombra.
   - Por omisión se elige el mayor con solución, que es el conservador. La fila dice cuál es y por qué.
   - k<sub>v</sub> sigue invertido.
   - `WallOrigin` gana `seismic: { kh: number; kv: number } | null`.
2. **El bloqueo debe verse en todo lo que muestra el FS** (B-01, B-11). Con «Bloquea»:
   - el chip dice «Bloqueado: la superficie cruza el muro», sin FS;
   - el HUD dice «FS no válido para la estabilidad global» en lugar de la cifra;
   - el anuncio vivo (`aria-live`) nombra el bloqueo;
   - la vista Informe y el PDF del talud llevan, antes de los resultados, una sección «Revisión del muro» con el estado,
     el texto del bloque y, si bloquea, «FS no válido» junto a cada método.

   Sin bloqueo, la misma sección del PDF dice dónde pasa la superficie, qué k<sub>h</sub> se usó y la línea de
   validación.
3. **Vigencia y descarte del origen** (B-02, B-03, B-05).
   - **Desactualizado:** después de cualquier edición, el bloque sigue la vigencia del resultado. Si el resultado está
     desactualizado, el bloque dice «Resultados desactualizados: pulse «Calcular»» y no muestra ni la distancia ni la
     validación.
   - **Se descarta** («El talud cambió: la revisión del muro ya no aplica.») cuando cambian:
     - las regiones;
     - c′, φ′ o γ del material «Muro (región rígida)», o se reasigna una región;
     - se quitan anclajes o se cambian sus cabezas, puntas o capacidades;
     - k<sub>h</sub> o k<sub>v</sub>.
   - El origen se guarda en el borrador del editor (misma clave, sin cambiar el formato `.ogs.json`) y vuelve con
     «Recuperar el borrador».
   - Al abrir, crear o recuperar otro documento, el origen se descarta.
   - Al abrir desde un archivo un `.ogs.json` que no trae origen, no hay bloque.
4. **Medida de la penetración** (A-02, A-04, B-08). El bloqueo deja de medirse geométricamente con tolerancia.
   - **Regla:** bloquea si alguna dovela de cualquier método tiene la base en el material «Muro (región rígida)»
     (`slices[].material` del informe).
   - **Distancia bajo el pie:** se mide contra la unión de los polígonos rígidos (no rectángulo por rectángulo) y se
     informa con su signo.
   - Se elimina la tolerancia de 0,01 m de MB-E27.4.
5. **Búsqueda no circular** (A-03, C-06). El bloque suma la nota: «La búsqueda es circular. Con superficies no
   circulares el FS puede ser menor (GEO5, manual de ingeniería, cap. 8: 1,58 poligonal frente a 1,82 circular).».
   - Lleva el botón «Buscar también superficies no circulares». Activa en el mismo modelo la búsqueda no circular del
     editor (semillas desde la circular, la versión de formato que pida), recalcula y el bloque informa el mínimo de
     las dos, con el método y el tipo de superficie.
   - El bloqueo de 4 vale también para la búsqueda no circular.
   - **Validación:** prueba con el WASM sobre el modelo GEO5 cap. 8 con búsqueda no circular.
     - Si cae a ±5 % de 1,58, la línea de validación lo dice.
     - Si no, queda «no validado» con la cifra medida.
     - No se ajusta la representación para forzarla.
6. **Línea de validación honesta** (C-02, A-05, C-13). Texto nuevo, igual para todos los tipos:
   «El motor de taludes está verificado en los casos de verificación de taludes. La representación del muro como
   región rígida no tiene un caso publicado que la valide para este tipo de muro. GEO5, cap. 8 (muro de gravedad)
   reproduce el FS publicado a ±2 % sobre su superficie, que no cruza el muro.»
   - En FHWA agrega: «FHWA-IF-99-015, ej. 1: el motor da X frente a 2,5 publicado (Y %), sin validar: la fuente no da
     método ni superficie.», con X e Y calculados.
   - El comentario de `globalStability.engine.test.ts` y `docs/limitaciones.md` se ajustan a esto. Las cifras de FHWA
     se escriben ya corregidas.
7. **Pilas del berlinés bajo el fondo** (C-05, A-09). La franja continua bajo el fondo no es conservadora (FHWA 2,027
   frente a 1,563 sin ella). Nueva representación, decisión del coordinador por el lado seguro y pendiente de
   confirmar con el usuario:
   - la franja rígida va solo desde la coronación hasta el fondo;
   - bajo el fondo, cada pila es un refuerzo `pile` que cruza el empotramiento, con `spacing` igual al de las pilas y
     el tope `capacity.shear` del perfil elegido (0,6·f<sub>y</sub>·A<sub>w</sub>, del catálogo de perfiles).
   - Si el catálogo no da A<sub>w</sub>, la pila no se suma y la fila lo dice («las pilas bajo el fondo no se cuentan:
     conservador»).
   - El pie para «pasa bajo el pie» pasa a ser la punta de la pila.
   - Las filas y el bloque declaran la representación.
8. **Puente muro → talud: datos y habilitación** (A-06, B-07).
   - Con agua en la tablestaca, el talud sigue la hipótesis del muro: el mismo nivel a ambos lados (MB-E27.2 ya lo
     pedía).
   - «Revisar la estabilidad global…» se deshabilita si el informe del muro no es factible, con el `title` «El muro no
     es factible: corríjalo antes de revisar su estabilidad global».
   - Una fila «Bloquea» cuando un largo, una carga o un bulbo trasladado excede un límite del propio documento.
9. **Puente talud → muro** (B-04, A-07, A-08, C-03, C-04).
   - Una región con el material «Muro (región rígida)», o un talud que trae origen de muro, bloquea: «Este talud se
     creó desde un muro: abra el muro original en lugar de crear otro.».
   - En el voladizo, la fila de H dice «No se traslada: el voladizo no tiene un campo de altura total; escriba la
     altura del vástago y el espesor de la base (H = … m)», y el aviso lo repite.
   - El suelo bajo el fondo se muestrea hasta H bajo el fondo (cada 0,5 m). Si encuentra más de un material, bloquea:
     «el muro admite un solo estrato bajo el fondo».
   - El aviso del muro creado nombra lo que no se trasladó, por ejemplo: «No se trasladaron: sismo y carga parcial.».
   - El texto del bloqueo por agua deja de aconsejar quitarla: «el <tipo> no admite agua; si el agua es real, use la
     tablestaca, que sí la admite, y revise aparte lo que esta no traslada».
10. **Muro y casos.**
    - **Chip del voladizo** (C-09): «FS mín.» es el menor de todas las columnas que el PDF y Resultados marcan
      «(mín.)», y dice de cuál («FS mín. 1,629 · deslizamiento sin pasivo»).
    - **Título de la sección de casos** (C-08): pasa a «Magnitudes publicadas que no se comparan». Una nota dice que
      en Das la ficha D y L<sub>4</sub> no se comparan, así que «Cumple» no valida el diseño de la ficha.
    - **Fuentes** (A-10): las páginas que se conozcan, y si no, «página no indicada en la fuente consultada».
    - **Dirección de la figura** (C-10): el diálogo y el bloque dicen «En el talud, el terreno retenido queda a la
      izquierda (x < 0)».
11. **FS mínimo exigible** (C-07). El bloque agrega: «El FS mínimo exigible lo fija la norma o el criterio del proyecto;
    esta revisión no lo compara. No revisa la capacidad de soporte, las etapas constructivas ni la condición no
    drenada.»
12. **Sin cambio** (B-10, B-09 BAJA o en otra ola, C-11, C-12, A-12). Van a «Problemas conocidos» del plan.
    - B-10: la base por ola se mantiene. El tope global de +10 % sobre la fase 1 sigue y hoy está en +6,0 %.
    - Partir `muros.mjs`: queda para otra ola.
    - C-11 (unidades) y C-12 (un rótulo de la tablestaca) son BAJAS y entran solo si caen en un archivo que se toca.
13. **Pruebas.**
    - Cada hallazgo aceptado tiene una prueba que falla antes del arreglo.
    - Los e2e cubren, en la lente B, del flujo 1 al 7: bloqueo en el chip, en el HUD, en el Informe y en el PDF;
      material rígido editado; borrador recuperado; ida y vuelta; muro no factible; y k<sub>h</sub> elegido.
    - **Tope de carga de la ruta de muros para esta ola:** 1 kB. La base es 499 609 B (`6f3008cb`).

### MB-E32 · Arbitraje de la revisión de confirmación RMC y correcciones

Revisión RMC sobre `5787fdf9` (MB-E31 integrada), tres lentes en clones congelados: **1** cálculo, datos y contratos
(Terra `gpt-6.1-terra`, NO APTO), **2** estado en la web, informe y lectura del ingeniero (Terra, NO APTO) y **3** la lente 1
con otra familia (Antigravity, `gemini-4-neon-high`, APTO CON CORRECCIONES). Informes en `docs/reviews/RMC_1.md`,
`RMC_2.md` y `RMC_3.md`; tabla de arbitraje en `briefs/ARBITRAJE_RMC.md`. El coordinador reprodujo:
- R-1-01 (sonda de la lente): estrato de φ′ = 10° de 0,20 m bajo el fondo → 0 bloqueos y φ′ = 35° copiado en los tres tipos;
- R-1-05: muro con `kh: [0]`, `kv: 0,08` → «Sin sismo en el muro» / «Talud estático»;
- R-2-01/R-2-05 con el CLI: el talud con k<sub>h</sub> cambiado tiene 4 de 55 bases en `muro-rigido` en los tres métodos
  y FS 7,876 / 7,938 / 7,831 «converged», mientras la web ya no bloquea;
- R-3-01: `ogs wall m8_table6.ogw.json` da `feasible: true` y el puente lo bloquea por «sin dato»;
- R-3-02: tablestaca `m8_sheet_d1_5`: 6,404 con 2 bases en la tablestaca (dominio corto) frente a 4,425 sin cruce con
  el dominio ampliado;
- R-3-06: berlinés `m7_strong_ret_weak_sub` no circular: Spencer 0,9678 (nuevo) frente a 0,9443 (anterior); M-P 0,8865
  frente a 0,9330 (el mínimo informado baja).

Esta enmienda manda sobre MB-E31.2, .3, .5, .6, .7 (solo el texto), .9 y MB-E27.2.

**Invariante que se restituye.** Lo que la web dice de un resultado es cierto del modelo actual: ningún FS cuya
superficie tenga una base en el material del muro se muestra como válido, con o sin origen; y ningún dato del talud
que cambie el diseño del muro se pierde sin bloquear o sin nombrarlo.

1. **Protección del muro rígido sin origen** (R-2-01, R-2-05, R-2-06). La detección de bases en el material del muro
   deja de depender del origen. Se reconoce el material por su `id` exacto `muro-rigido` (el que crea el puente; la misma
   comparación exacta en `wallReview.ts` y `slopeToWall.ts`, R-3-13b). Si cualquier método tiene una base en él:
   - con origen vigente, como hoy (MB-E31.2);
   - con origen descartado o sin origen (archivo reabierto, borrador sin origen), el bloque «Revisión del muro» aparece
     igual con «La superficie cruza la región rígida del muro: el FS no es válido para la estabilidad global», y chip,
     HUD, anuncio vivo, vista Informe y PDF bloquean como en MB-E31.2. El texto de vigencia («El talud cambió…») se
     agrega, no reemplaza al bloqueo;
   - la tabla de Resultados marca «FS no válido (cruza el muro)» en cada método con base rígida, con el valor crudo solo
     como diagnóstico rotulado.
2. **Mínimo circular conservado** (R-1-03, R-2-02, R-3-09). «Buscar también superficies no circulares» conserva el
   resultado circular vigente completo (todos sus métodos, incluido Bishop, con superficies y avisos) y compara el nuevo
   informe con él. El texto nombra el método de cada mínimo.
3. **Frase de los avisos** (R-1-02, R-2-07, R-3-04; manda sobre MB-E31.5). Se clasifica por la **búsqueda ejecutada**, no
   por la forma final de la superficie: la frase va si cualquier método de la búsqueda no circular trae cualquiera de
   `negative_lambda`, `multiple_admissible_roots`, `negative_effective_normal`, `negative_effective_normal_major`,
   `interslice_shear_exceeds_strength` o `non_circular_global_tension_rejected`, sea nota o aviso. Además, todo mínimo
   no circular lleva siempre una línea fija: «Búsqueda no circular: el FS es sensible a la discretización; repita con
   otro número de dovelas antes de usarlo.»
4. **Comparaciones publicadas por identidad** (R-1-04, R-2-03, R-3-10; manda sobre MB-E31.6). La línea de FHWA (y la de
   cualquier ejemplo publicado) aparece solo si el documento de muro de origen es igual, campo a campo en sus entradas, al
   ejemplo canónico del catálogo (`examples` de la web); si no, la línea dice «Modelo modificado: no se compara con el
   ejemplo publicado». La de GEO5 cap. 8 no circular cita los dos métodos: Spencer 1,457 y M-P 1,342 frente a 1,58.
5. **Sismo solo vertical** (R-1-05, R-3-08). Un muro con k<sub>h</sub> = 0 y k<sub>v</sub> ≠ 0 se ofrece en el selector
   como «Solo vertical (k<sub>h</sub> = 0, k<sub>v</sub> = …)», además de «Estático»; nunca se rotula «Sin sismo». Sin
   filas sísmicas ni `kh_limit` en el informe, no se ofrece ningún k<sub>h</sub> > 0 (solo «Estático») y una nota lo
   dice (manda sobre MB-E27.2). Con un solo valor válido, la nota no habla de «el valor que eligió».
6. **Suelo del puente talud → muro por intersección exacta** (R-1-01, R-2-04, R-3-03, R-3-05, R-3-11, R-1-06; manda sobre
   MB-E31.9). Se intersectan los polígonos de las regiones, sin muestreo, con dos rectángulos: retenido
   `[x_cara, x_cara + 2H] × [y_fondo, y_corona]` y bajo el fondo `[x_cara − H, x_cara + 2H] × [y_fondo − H, y_fondo]`
   (H, la altura del muro). En cada zona se cuentan materiales distintos por `id` (dos regiones del mismo material son
   uno) con área de intersección > 1e-6·H². Más de uno en una zona que el tipo de muro representa con un solo estrato →
   «Bloquea», con los nombres y la zona. La tablestaca revisa también la zona bajo el fondo.
7. **Dominio de la tablestaca y del berlinés** (R-3-02). La extensión horizontal y las ventanas de búsqueda del talud
   generado incluyen el empotramiento: con `D = |y_punta − y_fondo|`, `xL = −max(3(H + D), …)` y
   `xR = max(2(H + D), 10, x_frente + 2)` (las otras cotas como hoy).
8. **Datos de anclaje** (R-3-01). `anchors.bond.ultimate_transfer` dado como tabla 6 de FHWA se toma del supuesto
   `bond_transfer` del informe del muro (`assumptions[].id = "bond_transfer"`, `value`).
9. **Bloqueos del módulo puro** (R-3-07). `wallToSlope` bloquea por cada causa de `design.feasible = false`, no solo por
   `bond_exceeds_max`, aunque el menú ya deshabilite el ítem.
10. **Firma del origen** (R-3-13a). Incluye `unit_weight_sat` y `ru` del material rígido.
11. **HUD del voladizo** (R-3-12). El HUD muestra el mismo mínimo que el chip (MB-E31.10), con su modo.
12. **Texto de las pilas del berlinés** (R-3-06, nota de la lente 2; manda sobre el texto de MB-E31.7). Se quita «el FS es
    conservador». Texto: «Las pilas bajo el fondo no se modelan (no se cuenta su resistencia): esto no valida el FS ni
    reemplaza revisar el empotramiento y los mecanismos bajo el fondo.» La representación física de las pilas bajo el
    fondo queda **pendiente de la decisión del usuario** (MB-E33).

Escritores: **P3-S1** (revisión, Sonnet `xhigh`): 1, 2, 3, 4, 10 y 12, dueño de `apps/web/src/bridge/wallReview.ts`,
`apps/web/src/editor/EditorApp.tsx`, `apps/web/src/editor/app/nonCircular.ts`, el panel de Resultados, el contenido del
informe y PDF del talud, sus pruebas y `docs/mb/e2e/estabilidad_global.mjs`. **P3-S2** (puentes, Sonnet `high`): 5, 6, 7,
8, 9 y 11, dueño de `apps/web/src/bridge/slopeToWall.ts`, `apps/web/src/bridge/wallToSlope.ts`, los dos diálogos del
puente, `apps/web/src/wall/views/runModel.ts`, sus pruebas y `docs/mb/e2e/{muro_talud_datos,puente}.mjs`. Cada
reproducción de esta enmienda pasa a prueba en rojo antes de la corrección.

### MB-E32 · Notas de integración (P3-S1 y P3-S2)

13. **Dominio del berlinés (manda sobre MB-E32.7 para el berlinés).** La ampliación `±(H + D)` queda solo en la
    tablestaca, donde la revisión mostró el defecto (D ≈ 1,5-1,8 H; `m8_sheet_d1_5` 6,404 cruzando → 4,424 bajo la punta;
    `das_std` 7,664 → 4,383). En el berlinés D es corto y, con el mismo número de entradas, ensanchar la ventana hace más
    gruesa la grilla: FHWA Bishop sube de 1,5633 a 1,5975 (P3-S2). Las críticas de los cinco berlineses de RMC-3 pasan
    0,17-0,43 m bajo el fondo, dentro del dominio anterior. `EMBEDMENT_DOMAIN_KINDS = ['cantilever_sheet_pile']`.
14. **«Solo vertical» en un barrido** (amplía MB-E32.5). Se ofrece también cuando el barrido del muro trae el caso
    k<sub>h</sub> = 0 con k<sub>v</sub> ≠ 0 y solución (S2: «Solo vertical (k<sub>h</sub> = 0, k<sub>v</sub> = −0,050)»).
15. **CSV con cruce** (fuera de lista, adoptado). El CSV de Resultados agrega la columna `fs_valido_global` solo cuando
    algún método cruza el muro; sin cruce, el CSV no cambia.
16. **Retenido con cara inclinada** (precisa MB-E32.6). El rectángulo retenido empieza en el pie de la cara; con cara
    vertical coincide con el texto de MB-E32.6.
17. **Pendientes de cierre (docs):** `docs/limitaciones.md` todavía dice «Sin sismo en el muro, el talud queda estático»
    (MB-E32.5 lo cambia); el bloque de muros de `limitaciones.md` y la ayuda deben tomar los textos de MB-E32.1, .3, .4 y
    .12. Las pilas del berlinés bajo el fondo quedan sin modelar hasta MB-E33 (decisión del usuario pendiente).
18. **Tope de bytes de la ola MB-E32.** La base de la ola es 500 266 B (ruta de muros de `5787fdf9`, medida por el
    coordinador con `carga_diferida.mjs`); la ola suma como mucho 1 kB. Con P3-S1 y P3-S2 integradas la ruta mide 500 643 B:
    suma 377 B. El guion sumaba las dos olas contra un solo tope (`MURO_JS_BASE_OLA` seguía en la base de MB-E31).
19. **W05 de `muros.mjs`.** El color de «Calcular» se lee en reposo (puntero fuera y transiciones terminadas): la lectura
    con el puntero encima o a mitad de la transición dio rgb(37, 105, 174) y rgb(43, 117, 192) frente a rgb(44, 119, 195).

### MB-E33 · Correcciones de la revisión de confirmación RMD (lentes W y C)

Evidencia: `docs/reviews/RMD_W.md` (Terra, NO APTO: 2 ALTA, 4 MEDIA, 1 BAJA) y `docs/reviews/RMD_C.md` (Antigravity, APTO
CON CORRECCIONES: 1 ALTA, 4 MEDIA, 3 BAJA), sobre `f9f20b43`; arbitraje en `briefs/ARBITRAJE_RMD.md`. Manda sobre MB-E32 y
sus notas. Las pilas del berlinés bajo el fondo pasan a **MB-E34** (decisión del usuario pendiente).

1. **Identificación del muro rígido** (R-W-01, R-W-06, R-C-06). Un solo criterio, en un solo módulo compartido por
   `wallReview.ts` y `slopeToWall.ts`: un material es **muro rígido** si (a) tiene exactamente las propiedades que escribe
   el puente (`c′ = RIGID_COHESION` y `φ′ = RIGID_FRICTION`, comparación exacta), o (b) tiene `id = "muro-rigido"` y
   `name = RIGID_NAME`. Un material con `id = "muro-rigido"` que no cumple (a) ni (b) no es muro: no bloquea, y el bloque
   de diagnóstico dice «El material «{nombre}» usa el identificador reservado `muro-rigido` pero no tiene las propiedades
   de la región rígida del puente; no se trata como muro». `formato-ogs-json.md` documenta el id y las propiedades
   reservadas. Garantía declarada (en `limitaciones.md`): la protección cubre los documentos del puente editados en la
   aplicación y los archivos editados a mano que conservan el id con el nombre, o las propiedades; quien cambia a la vez
   las propiedades y la identidad del material modela otro material, y la aplicación no puede saber que era el muro.
2. **Resistencia y leyes del talud → muro** (R-W-02). El puente copia el par de resistencia **que usa el análisis del
   talud** (con `strength_state: "residual"`, el residual) y la fila lo dice: «se copió la resistencia residual (la del
   análisis del talud); la de pico es φ′ = …, c′ = …: elija en el muro cuál corresponde al diseño». Anisotropía, juntas
   y cualquier otra ley o modificador del material que el muro no representa se **nombran** en una fila «no se copia» y en
   el aviso final; el aviso no dice «No falta ningún dato» cuando hay alguna. Recorre la lista completa de campos de
   material del formato vigente y documenta en la prueba cuáles se copian, cuáles se nombran y cuáles bloquean.
3. **Zonas del puente talud → muro** (R-C-01, R-C-04, R-C-07, R-W-07; precisa MB-E32.6 y la nota 16).
   - La zona bajo el fondo va de `x_pie − dir·H` hasta `x_corona + dir·2H` (el mismo extremo retenido que la zona
     retenida); con cara vertical coincide con MB-E32.6.
   - En la tablestaca la zona bajo el fondo tiene profundidad **2H** (la ficha suele estar entre 1,2 H y 2 H).
   - La tablestaca bloquea con `below-none` cuando no hay suelo bajo el fondo, como los otros tipos, y ese bloqueo no
     queda oculto por un bloqueo del retenido.
   - La fila «Otros materiales del talud» **nombra** los materiales («Arcilla blanda» y …), no solo los cuenta; en la
     tablestaca la nota dice «la tablestaca usa un solo suelo a ambos lados; los estratos bajo el fondo más allá de 2H no
     se revisan».
   - El área de intersección se calcula en coordenadas locales (restando la esquina del rectángulo), con una prueba de
     invariancia por traslación hasta 1e9.
4. **Vigencia de la comparación publicada** (R-W-03; amplía MB-E32.4). La línea «FHWA … publicado» solo se muestra si
   además la **firma del origen** del talud (MB-E32.10) coincide con la del talud que creó el puente; si el talud se
   editó después, «Modelo modificado: no se compara con el ejemplo publicado».
5. **Mínimo circular tras editar** (R-W-05; precisa MB-E32.2). Al cambiar el modelo, el informe circular guardado deja de
   valer. El texto nombra los métodos que realmente se compararon en la corrida vigente («Circular 1,597 (Spencer; Bishop
   no se calculó en esta corrida)»), y solo dice «el mínimo de las dos búsquedas» cuando ambas corrieron sobre el modelo
   vigente con los mismos métodos.
6. **Textos** (R-W-04, R-C-02, R-C-03, R-C-08; cierra la nota 17). Ningún texto del puente dice «conservador» ni «lado
   seguro» sobre las pilas del berlinés (`PILES_NOTE`, `representation`, `bodyRow.note`): todos toman el texto de
   MB-E32.12. La fila «Extensión del modelo» dice `3H`/`2H` cuando el tipo no amplía el dominio y `3(H + D)`/`2(H + D)`
   solo en la tablestaca. `docs/limitaciones.md` se pone al día con MB-E32.1, .3, .4, .5 (con «Solo vertical»), .12 y esta
   enmienda (garantía del punto 1, residual del punto 2, zonas del punto 3).
7. **HUD compacto del voladizo** (R-C-05; precisa MB-E32.11). El rótulo de caso y la figura por omisión (`caseFor`) son
   los del caso del mínimo global (`lowestFs`), no los del deslizamiento con pasivo.
8. **Fuera de esta ola, con su causa:** la batería de dominios del berlinés con resolución comparable (pendiente de
   MB-E34); un caso propio donde Bishop circular gobierne el mínimo total (pendiente de prueba, no hallazgo); un rol
   estructural explícito en el formato (requiere una versión nueva del formato; el punto 1 cubre el caso práctico).

9. **El material del muro no se edita en el editor de taludes** (R-E-01, revisión de confirmación RME; precisa el punto 1).
   Un material que cumple el criterio del punto 1 queda **protegido** en la aplicación: en el panel Materiales su nombre,
   id, modelo y parámetros (incluido γ) se muestran solo para leer, con el texto «Este material representa el muro (región
   rígida del puente). Para cambiar el muro, edítelo en el diseño de muros y vuelva a crear el talud.», y la acción del
   estado (`material/upsert`) rechaza cualquier cambio a un material protegido, venga de donde venga (panel, paleta de
   comandos, pegado). Lo demás no cambia: se puede asignar la región a otro material (el muro deja de estar en el modelo y
   el FS es el de ese modelo), deshacer y rehacer, guardar y abrir. Un suelo propio con el id reservado que no cumple el
   criterio no se protege (sigue con la nota del punto 1). Garantía corregida (manda sobre el punto 1 y `limitaciones.md`):
   en la aplicación no hay forma de quitar la protección de un muro sin quitar el muro del modelo; solo la edición a mano
   del archivo que cambia a la vez el nombre y las propiedades puede hacerlo, y la aplicación no puede saber que era el muro.
10. **La protección no se pierde por ninguna acción del editor** (revisión de confirmación RMF, lente P: R-P-01 a R-P-07;
    manda sobre los puntos 1 y 9 donde los toque).
    a. **Criterio (a) con unidades.** Las propiedades exactas se comparan en SI: c′ convertida a kPa desde las unidades del
       documento (el mismo factor que `state/units.ts`) igual a 5000 con tolerancia relativa 1e-9, y φ′ = 45 exacto. En
       imperial, el muro convertido (104 427,17 psf) se reconoce y un material con c′ = 5000 psf no (R-P-02, R-P-04).
       `isRigidMaterial` recibe las unidades del documento en todos sus usos (bloqueo, panel, reductor, validación local,
       puente talud → muro).
    b. **«Dividir región» sobre el muro** (R-P-01, R-P-03, R-P-06). Si el material de la región es protegido, las dos
       mitades conservan ese material (no se crea una copia con otro id o nombre) y el anuncio lo dice («Las dos partes
       conservan el material del muro.»). Si el usuario eligió otro material en el panel para la parte nueva, esa parte
       usa el elegido (es reasignar, como en el punto 9).
    c. **Invariante en el reductor.** Ninguna acción deja con el mismo id un material que era protegido y ya no lo es, ni
       agrega un material que sea copia de uno protegido (mismos campos salvo id y nombre) sin serlo: la acción se rechaza
       con el anuncio del punto 9. Cubre `units/convert` (redondeos de ida y vuelta) y cualquier acción futura.
    d. **Crear el criterio a mano.** `material/upsert` rechaza crear un material protegido o volver protegido uno que no
       lo era (c′ = 5000 kPa con φ′ = 45°, o el id y el nombre reservados juntos), con el texto «c′ = 5000 kPa con
       φ′ = 45° (o el id «muro-rigido» con el nombre «Muro (región rígida)») está reservado al muro que crea el puente;
       use otro valor.» Solo el puente crea el muro. Un archivo abierto con un material natural que cumple el criterio
       sigue tratándose como muro (límite documentado en `limitaciones.md`).
    e. **«Solo cambiar la etiqueta» de unidades** con un material protegido en el modelo se rechaza con «El modelo tiene
       el muro del puente: para cambiar el sistema de unidades use «Convertir los valores».» (`units/set` cambiaría la
       resistencia del muro sin convertirla). `originSignature` incluye las unidades (R-P-07).
    f. **Tarjeta protegida completa** (R-P-05): muestra, de solo lectura, todo lo que el motor usa del material (leyes con
       tablas, Hoek-Brown, SHANSEP, curva τ–σ′n, residual, anisotropía, juntas).
    g. **Reasignar la región del muro** sigue permitido; el anuncio dice «La región del muro quedó con «{nombre}»: el muro
       ya no está en el modelo y el FS es el de ese material.»
    h. **Garantía** (manda sobre el punto 9): en la aplicación, ninguna acción quita la protección de un material del muro
       ni crea una copia sin protección; el muro solo sale del modelo al reasignar su región a otro material, y entonces el
       FS es el de ese material. Fuera de la aplicación, editar a mano el archivo puede quitar la protección.
11. **Mensajes y rutas sin salida de la protección** (revisión de confirmación RMG, lente Q: R-Q-01 a R-Q-03; precisa
    los puntos 10.e, 10.g y 10.h).
    a. **Anuncio al reasignar** (R-Q-01, precisa 10.g). Las regiones donde «el muro sigue» son las que quedan con
       **cualquier** material protegido, no solo con el mismo id. Si quedan, el anuncio las nombra con su material
       («… el muro sigue en el modelo en la región 4 («Segundo muro»).»); si no queda ninguna, dice que el muro ya no está.
    b. **«Solo cambiar la etiqueta» de unidades** (R-Q-02 y R-Q-03, manda sobre 10.e). La decide el invariante de 10.c:
       se ofrece si el cambio no quita la protección de ningún material del muro y se deshabilita si la quitaría. El texto
       de la opción deshabilitada dice qué hacer, según el caso:
       - con un sistema conocido: «Cambiaría la resistencia del muro del puente sin convertirla: use «Convertir los
         valores».»;
       - con un sistema sin convención conocida (que el criterio del muro cuenta como SI): la etiqueta «SI» se ofrece
         (no cambia el muro) y la otra se deshabilita con «Cambie primero la etiqueta a «SI» (el muro ya cuenta en SI) y
         después use «Convertir los valores».»;
       - si el material del muro no está en ninguna región: «El material «{nombre}» del muro sigue en la lista aunque
         ninguna región lo usa: quítelo en Materiales para cambiar solo la etiqueta, o use «Convertir los valores».»
         Nunca dice «El modelo tiene el muro del puente» si ninguna región lo usa.
    c. **Garantía** (manda sobre 10.h): en la aplicación, ninguna acción quita la protección de un material del muro ni
       crea una copia sin protección. El muro solo sale del modelo por una acción que quita o reasigna su región
       (reasignar la región a otro material, eliminar la región, reemplazar las regiones al importar), y entonces el FS
       es el del modelo resultante. Abrir un archivo (`doc/load`) no pasa por el invariante: un archivo editado fuera de
       la aplicación puede no tener la protección.
    d. **«Solo cambiar la etiqueta» tampoco cambia la resistencia del muro** (arbitraje de P3-W; precisa 11.b). Además
       de lo que decide el invariante, la opción se deshabilita si el cambio de etiqueta altera la cohesión en kPa de
       **algún** material del muro (por propiedades o por id y nombre: el muro del puente incluido), es decir, si cambia
       de SI (o un sistema sin convención, que cuenta como SI) a imperial o al revés con un material del muro en la lista.
       Los textos son los de 11.b con su misma prioridad (sistema sin convención → «Cambie primero la etiqueta a «SI»…»;
       material del muro sin región → «El material «{nombre}» del muro sigue en la lista…»; si no, «Cambiaría la
       resistencia del muro del puente sin convertirla…»). Motivo: la protección bloquea igual toda superficie que cruza
       el muro, pero el modelo, la tabla de materiales y el PDF no deben quedar con un muro distinto del que creó el
       puente. Si el cambio volvería protegido un material (`created`), el texto es «Cambiar solo la etiqueta haría que
       «{nombre}» valga c′ = 5000 kPa con φ′ = 45°, que está reservado al muro del puente: use «Convertir los valores».»
    e. **Ajustes de la revisión final RMH** (lente R: R-R-01 a R-R-07; precisa 11.b y 11.d).
       1. **`created` con un sistema sin convención** (R-R-01): no se ofrece un botón que no existe. El texto es «Cambiar
          solo la etiqueta haría que «{nombre}» valga c′ = 5000 kPa con φ′ = 45°, que está reservado al muro del puente; con
          un sistema sin convención no se pueden convertir los valores: cambie ese material en Materiales.»
       2. **Documentación** (R-R-02): `formato-ogs-json.md` y `limitaciones.md` dicen lo que hace 11.d (la etiqueta sola se
          rechaza también para el muro del puente, y el caso `created` con sus dos textos).
       3. **Etiquetas sin convención** (R-R-03, rebajado a BAJA: el motor también lee como SI cualquier etiqueta que no empiece
          por «imp», y con ella el peso del agua por defecto, así que un archivo con valores imperiales rotulado «psf» o
          «US» ya se calcula mal): solo se documenta en `limitaciones.md` («use «imperial» en el archivo»); la salida en la
          aplicación es reasignar la región a otro material.
       4. **Varios materiales del muro sin región** (R-R-04): el texto los nombra todos («Los materiales «A» y «B» del muro
          siguen en la lista aunque ninguna región los usa: quítelos en Materiales…»).
       5. **El criterio por propiedades es solo de Mohr-Coulomb** (R-R-05): (a) exige `model` ausente o `mohr_coulomb` (el
          puente crea el muro con `mohr_coulomb`); un material de otra ley con `cohesion` y `friction_angle` sobrantes no es
          el muro. (b) no cambia.
       6. **`units` vacío o solo espacios** (R-R-06) se trata como ausente (SI) en la web, sin ««»» en el diálogo ni una
          opción en blanco.
       7. **El guion `muro_protegido_rutas.mjs`** (R-R-07) debe fallar ante una regresión: el borrador exige el bloqueo con
          origen; DXF «Reemplazar» usa una superficie que calcula y comprueba el FS sin bloqueo; tras cada deshacer y rehacer,
          la comprobación completa del bloqueo (no solo el chip); la vuelta a SI de los taludes revisa también PDF y CSV; sin
          `OGS_BIN` el guion falla en vez de saltarse el contraste con el motor.


### MB-E35 · Rol explícito del muro en el formato (`role: "rigid_wall"`, v0.9)

Evidencia: las revisiones RMF (lente P), RMG (lente Q) y RMH (lente R) recomiendan un rol explícito, porque reconocer el muro
por propiedades editables (MB-E33.1, .10.a) deja falsos positivos (R-R-03) y caminos por las unidades (MB-E33.11.d).
Decisión del usuario (3-dic). Ni el puente ni el formato 0.9 están publicados (v0.7.0 no los tiene): el rol entra en 0.9
sin una versión nueva. Manda sobre MB-E33.1 y su garantía, y sobre MB-E33.8 («rol estructural explícito»).

1. **Formato.** `materials[i].role`, opcional, solo con `version: "0.9"`; el único valor es `"rigid_wall"`; `null` cuenta
   como ausente (como los demás `Option`). Rechazos, con el mismo patrón y la misma forma de nombrar el campo que los demás
   campos de versión del material:
   - con una versión anterior: `materials[i].role requiere version "0.9"`;
   - otro valor: `materials[i].role debe ser "rigid_wall"`.
   Lo llevan el esquema `ogs-0.9.schema.json`, la tabla campo → versión (Rust, `verification/tools`, `VERSION_FIELD_TABLE`
   de la web), `formato-ogs-json.md` (campo, tabla de rechazos y un fragmento verificado por cada rechazo) y el orden de
   claves al guardar (después de `name`).
2. **Motor: el rol no cambia la física.** Con `role` el FS, las rebanadas, la búsqueda y los contadores son idénticos bit a
   bit a los del mismo modelo sin `role`; solo se agrega una advertencia. Cada método cuyo resultado tiene al menos una base
   de rebanada de suelo en un material con `role: "rigid_wall"` lleva la advertencia informativa **`rigid_wall_crossed`**,
   con `path` `materials[i]` del primer material con rol que cruza y el texto «La superficie pasa por el muro rígido
   «{name}» ({n} de {m} bases): el FS de este método no vale para la estabilidad global; revise el modelo en el diseño de
   muros.» ({n}: bases de suelo en materiales con rol; {m}: bases de suelo del método). Vale para superficies fijas y para el
   resultado de la búsqueda (no cambia qué superficie gana); el bloque probabilístico no la agrega por muestra (la web ya
   bloquea el resultado entero). El código entra en la lista de códigos de `00_CONTRATOS.md`/`warnings.ts` en la misma
   unión que lo trae a la web (regla de la lista de códigos).
3. **Web: un solo criterio, en dos modos** (`bridge/rigidMaterial.ts`, el predicado que ya comparten la revisión, el puente
   de entrada y la protección):
   - si **algún** material del documento tiene `role`, el muro es **solo** el material con `role: "rigid_wall"`: un suelo
     con c′ = 5000 kPa y φ′ = 45° o con el id reservado no es muro, no se protege, no bloquea y no recibe la nota de
     MB-E33.1;
   - si ningún material tiene `role` (archivos anteriores al rol), el criterio heredado (MB-E33.1, .10.a, .11.e.5) sin
     cambios.
   Consecuencias que se prueban: la protección de MB-E33.9 a .11 usa ese predicado (en un documento con rol, «Nuevo
   material» con 5000/45 se acepta, y «Solo cambiar la etiqueta» se decide solo por el material con rol, que 11.d sigue
   cubriendo); el rol no se puede quitar ni crear en el editor: el material con rol es de solo lectura y el reductor rechaza
   cualquier acción que lo quite, que cree un material con rol o que lo agregue a otro (panel, paleta, pegado), con el texto
   «El rol de muro rígido solo lo crea el diseño de muros.»; «Dividir región» conserva el material con rol en las dos partes.
4. **Puente.** `wallToSlope` escribe `role: "rigid_wall"` en cada material rígido que crea (el hormigón del voladizo y del
   muro de gravedad, la franja del berlinés y la de la tablestaca: todo material que hoy cumple (a) por construcción), y el
   documento toma la versión mínima (0.9). `slopeToWall` y la revisión reconocen el muro con el mismo predicado.
5. **Garantía** (manda sobre la de MB-E33.1 y .9 en `limitaciones.md`): el muro es el material con `role: "rigid_wall"`, que
   solo crea el diseño de muros; en la aplicación no hay forma de quitarlo ni de crear otro. Un archivo editado a mano que
   quita el rol de todos los materiales vuelve al criterio heredado (propiedades, o id con nombre); solo quien quita el rol
   y además cambia las propiedades y la identidad modela otro material.
6. **Pruebas mínimas.** Motor: versión, valor, `null`, identidad bit a bit sin la advertencia, la advertencia con {n} y {m}
   exactos en Bishop, Spencer y M-P, espejo, `parallel`. Web: abrir y guardar con rol (orden de claves y versión), mismos
   textos de rechazo que el motor, el predicado en sus dos modos, los casos de protección del punto 3, el puente con rol y
   versión 0.9, y en Chrome: un documento del puente con un suelo propio de 5000/45 calcula sin bloqueo, y un archivo
   heredado sin rol conserva el comportamiento actual.

7. **Ajustes del motor (E35-M, `ce131119`…`337c634f`), aceptados.**
   a. En el informe el aviso es solo el código `rigid_wall_crossed` en `warnings` del método (los avisos de `ogs-core` son
      códigos; el `{code, path, message}` es del motor de muros). El nombre, {n} y {m} los calcula cada interfaz desde
      `results[k].slices[]` con la misma regla que `ogs_core::rigid_wall::crossing` (API de Rust): una base es de suelo
      si no es inerte (inerte: `weight == 0 && cohesion == 0 && tan_phi == 0`); es del muro si su `material` es el índice
      de un material con `role`; {n} cuenta las bases de suelo en todos los materiales con rol, {m} las bases de suelo del
      método, y el nombre es el del primer material de la lista con rol que la superficie cruza. No hay campos nuevos en
      el informe (identidad bit a bit). El texto al usuario es el del punto 2.
   b. Un valor de `role` que no es texto se rechaza con el mismo «debe ser»; con versión anterior manda la puerta de
      versión, y con `role` y `analysis.probabilistic` en una versión anterior el error nombra primero `materials[i].role`.
   c. La razón de estado de una muestra probabilística fallida ignora `rigid_wall_crossed`, como las demás notas
      informativas.
   d. La identidad del corpus contra un motor anterior salta los modelos con `role` (el motor anterior no lo conoce).
   e. El código entra en la lista de `00_CONTRATOS.md` con esta unión; en `warnings.ts` lo agrega E35-W.

### MB-E34 · Pilas del berlinés bajo el fondo como pilotes `[condicional X-34]`

Evidencia: MB-E31.7, MB-E32.12, MB-E33 (pendiente), RMD; decisión del usuario (3-dic). Hoy las pilas bajo el fondo no se
modelan («no valida el FS»), y no modelarlas no siempre es conservador (una superficie que pasa entre pilas). Manda sobre
`PILES_NOTE` y la fila de `limitaciones.md`.

1. **Representación** `[condicional X-34: ley de la fuerza, posición del eje, punto de aplicación]`. Bajo el fondo, una
   `pile` por fila de pilas: eje vertical en la x del eje de las pilas, de la cota del fondo a la punta (−D), `spacing` = el
   espaciamiento de las pilas, `application: "passive"`, presión lateral de Ito y Matsui (1975) con `diameter` =
   `shaft_diameter`, y `capacity.shear` = V_n = 0,6·F_y·A_w con A_w = d·t_w (AISC 360-16 §G2.1, C_v1 = 1 solo si
   h/t_w ≤ 2,24·√(E/F_y); si no, la fórmula de C_v1 de §G2.1(b)) y `capacity.moment` = F_y·S_x (momento elástico).
   Fuera de 2 ≤ S/D ≤ 8 el motor ya advierte; el puente nombra la advertencia en la fila.
2. **Catálogo.** El espesor del alma t_w de cada perfil del catálogo, de AISC Shapes Database v16.0 `[condicional X-34:
   valores verificados en la fuente]`. Un perfil sin t_w (si el formato del muro admite perfiles propios sin él) conserva
   el texto actual y no agrega pilas.
3. **Textos.** La fila, el bloque «Revisión del muro» y el PDF dicen qué se modela («Pilas bajo el fondo: pilote pasivo por
   fila, presión de Ito y Matsui, corte V_n = … kN y momento F_y·S_x = … kN·m por pila, cada … m») y qué no (la interacción
   suelo-pila no lineal, el empotramiento, que revisa el diseño del muro). Ningún texto dice «conservador» ni «lado seguro».
4. **Verificación.** Oráculo: el modelo del puente con las pilas en cSlope (`Pile`, Ito y Matsui) sobre el círculo crítico
   fijo, ≤ 0,1 %. Neutralidad: sin t_w, idéntico al actual. Monotonía: F_y o t_w mayores no bajan el FS. Espejo. La
   comparación publicada de FHWA (1,563 / 1,575 / 1,583 sin pilas) pasa a nombrar el valor con pilas y el sin pilas, con
   su causa. La batería de dominios del berlinés (MB-E33.8) con resolución comparable.


5. **Resolución (3-dic, tras X-34): no se modelan.** X-34 (`docs/reviews/X34_PILAS.md`) midió cuatro muros. Contar las
   pilas como pilotes pasivos con la presión de Ito y Matsui sube el FS en todos ellos: +0,1 % con el eje en la cara y +3 a
   +6 % con el eje en el centro de la franja (con mallas finas; +9,8 % con la malla de 30³ del puente). El FS con pilas
   varía ±2 a 4 % según la malla, y V_n y M_y nunca gobiernan. El aumento depende de una hipótesis sin caso publicado
   que la respalde (la presión del suelo retenido sobre el fondo). La premisa de MB-E34 («no modelarlas no es
   conservador») no se confirmó, así que los puntos 1 a 4 quedan sin efecto. El coordinador lo decide de forma
   provisional porque es lo conservador y reversible. La pregunta al usuario quedó sin respuesta. Los cambios son estos:
   - `PILES_NOTE` reemplaza la frase del catálogo (A_w) por lo medido: «En los muros medidos, contar las pilas como
     pilotes pasivos (presión de Ito y Matsui) subió el FS entre un 0,1 % y un 6 %, según dónde se ubique su eje, y no hay
     un caso publicado que lo valide.».
   - `limitaciones.md` hace el mismo cambio en su fila y nombra la resolución.
   - El texto común de la fila, del bloque y del PDF (MB-E32.12) no cambia. Ningún texto dice «conservador» ni «lado
     seguro»: cuatro muros no lo prueban.

### MB-E36 · El barrido de λ de Morgenstern-Price sobre el bloque de suelo

Evidencia: X-34 (§7) y X-36 (`docs/reviews/X36_MP.md`). En el modelo del puente del berlinés FHWA, con búsqueda circular
fina (n ≥ 90), Morgenstern-Price devuelve FS = 0,5657 `converged` (Bishop 1,5626, Spencer ~1,57). Lo mismo pasa en
v0.7.0. Es una raíz espuria: masa en 8 de 55 dovelas, λ = −3,206, |E| hasta 181·ΣW, N′ < 0 en 7 de 8 dovelas. Causa:
el contrato del barrido (`02_CONTRATOS_FASE3.md`: «λ·f̄ ∈ [−0,5; 1,5] con paso 0,05/f̄») toma f̄ sobre la masa, pero
`mean_interior` (`spencer.rs`) promedia todas las caras interiores, también las aéreas (f ≈ 0). Así queda f̄ = 0,086 en
vez de 0,665, y el barrido llega a λ = −5,8. Corrección de causa; manda sobre la implementación, no sobre el contrato.

1. **f̄ se calcula sobre las caras interiores del bloque de suelo** (las mismas que definen ξ en `interslice_faces`),
   no sobre todas las caras. Spencer (f = 1) queda idéntico bit a bit. Si otra estadística de f escala el barrido
   (`max_interior`), se aplica la misma regla solo si el contrato la define sobre la masa y no cambia ningún caso de
   verificación; si no, queda como está y se explica.
2. **Sin reglas ni códigos nuevos.** La superficie fija de X-36 pasa a `not_converged` con `no_lambda_root`, y la
   búsqueda la descarta con el filtro de siempre (`converged` y FS > 0). No se agrega la guarda de tracción en la
   circular (la alternativa A de X-36): la decisión R5-05 sigue vigente.
3. **Pruebas:**
   - (a) La superficie fija de X-36 da `no_lambda_root`.
   - (b) La búsqueda FHWA con n = 90 da M-P entre 1,55 y 1,60, con |M-P/Bishop − 1| < 3 %.
   - (c) Una superficie con caras aéreas en los extremos cuya raíz publicada está dentro del rango nuevo no cambia.
   - (d) La identidad del corpus contra el motor anterior da 0 diferencias, salvo las que se expliquen una por una.
   - (e) El arnés de verificación, el diferencial y la aceptación quedan sin cambio; los 132 casos con Spencer o M-P
     cambian menos de 1e-6.
   - (f) Con `parallel` da lo mismo.
4. **Documentación:**
   - `limitaciones.md`, junto a «Búsqueda no circular» y al texto del barrido: el promedio es sobre el bloque de suelo,
     y una superficie con muy poca masa y fuerzas de anclaje o de franja que dominan puede quedar sin raíz.
   - CHANGELOG, en «Corregido», con el antes y el después del FHWA con n = 90.
   - La tabla «a resolución comparable» de MB-E33.8 no usa los M-P de motores anteriores con n ≥ 90.

### MB-E37 · Arbitraje de la revisión RMI (lentes S y T) sobre `4ba8db71`

Evidencia: `docs/reviews/RMI.md` (resumen del arbitraje) y los informes de las lentes, S (Antigravity, web y formato) y
T (Terra, cálculo). Las dos dieron «APTO CON CORRECCIONES». La lente T confirmó MB-E36 con modelos propios y cSlope: no
encontró raíces perdidas ni otras raíces espurias, y el rol no cambia la física. Manda sobre MB-E31.4, MB-E32.1,
MB-E33.10.c, MB-E34.5 y MB-E35.5 donde los toca.

1. **El cruce del muro se cuenta solo con bases de suelo (R-S-01, adoptado como MEDIA).** «Una base en el material del
   muro» (MB-E31.4, MB-E32.1) es una base **no inerte**, con la misma regla de MB-E35.7.a, en los dos modos (con rol y
   heredado). Una dovela aérea toma el `material` de la región que tiene debajo (`slicer.rs`), así que una superficie que
   pasa por el aire sobre el muro hoy bloquea el FS en las seis salidas aunque el motor no avise `rigid_wall_crossed`.
   `bridge/wallReview.ts` usa el predicado de inerte que exporta `engine/rigidWall.ts`; no hay una segunda copia. La
   medida al pie (`depth < 0`) no cambia. Es el lado conservador, pero contradice el aviso del motor.
2. **Quitar el último material con rol (R-S-02, adoptado como MEDIA).** Si quitar un material con rol (sin uso) deja el
   documento sin ningún rol y otro material pasa entonces a cumplir el criterio heredado (5000/45 en SI, o el id y el
   nombre reservados), el reductor lo sigue rechazando, porque ese suelo quedaría atrapado como muro (MB-E33.10.d). El
   texto deja de ser `RIGID_RESERVED_TEXT` y nombra la causa: «Sin «{muro}» el modelo ya no tendría un material con
   rol, y «{suelo}» (c′ = 5000 kPa con φ′ = 45°, o el id y el nombre reservados) se leería como el muro: cambie antes
   ese material.» Con varios suelos, «{a}» y «{b}» … se leerían. El resto de la invariante no cambia.
3. **«Ir al campo» del aviso `rigid_wall_crossed` (R-S-03, adoptado).** En Diagnósticos, la incidencia lleva el `path`
   del material con rol que nombra el aviso (`/materials/{i}/role`, que `issueNav` ya resuelve a la tarjeta), como pide
   MB-E35.2, en lugar de `/materials`.
4. **La garantía (R-S-04, adoptado como BAJA: el comportamiento es el contrato y solo el texto era impreciso).** El
   punto 5 de MB-E35 y `limitaciones.md` dicen: «Un archivo editado a mano decide el modo: si quita el rol de todos los
   materiales, vuelve al criterio heredado; si agrega el rol a otro material, solo los materiales con rol son el muro y
   los demás se calculan como suelo, aunque tengan las propiedades o el id y el nombre del muro heredado.»
5. **El nombre del muro al pasar de talud a muro (R-S-06, adoptado).** La fila de bloqueo de `slopeToWall` nombra el
   material del muro que usa la región (el primero de la lista que cumple el predicado y tiene región), y no la
   constante `RIGID_NAME`. Solo con `fromWall` y sin una región así usa la constante.
6. **El comentario de `protection.ts` (R-S-07, adoptado).** Dice que, en el modo con rol, `copy` no se alcanza desde la
   interfaz: ninguna acción clona el material con rol (`keepsWall` de «Dividir región»), y un suelo nuevo de 5000/45 es
   válido (MB-E35.3).
7. **Sin cambio:**
   - **R-S-08.** El Informe y el PDF marcan «FS no válido» en cada método cuando el bloque bloquea (MB-E31.2), y la
     tabla y el CSV lo marcan por método (MB-E32.1). Las dos cosas son el contrato: el bloqueo es de la estabilidad
     global.
   - **R-S-09.** `role` fuera de un material es un campo desconocido como cualquier otro.
8. **Las cifras de las pilas (R-S-05, R-T-01 y R-T-02, adoptados).** Manda sobre la frase de MB-E34.5. Con las tablas de
   X-34 (§ convergencia con la resolución), el eje en la cara subió el FS menos de un 0,3 % en los cuatro muros y con
   todas las mallas. El eje en el centro lo subió de un 3 a un 6,5 % con mallas finas (n ≥ 45), y con la malla de 30³ del
   puente llegó a 9,8 % en FHWA. Esa malla sobrestimó el FS con la pila al centro de un 2 a un 4,5 % en FHWA y d4, y
   menos de un 1,5 % en m8 y S1.
   - `PILES_NOTE`: «En cuatro muros en arena, contar las pilas como pilotes pasivos (presión de Ito y Matsui) subió el
     FS menos de un 0,3 % con su eje en la cara de la franja y de un 3 a un 6,5 % con el eje en el centro (hasta un
     9,8 % con la malla de búsqueda que crea el puente), y no hay un caso publicado que lo valide.»
   - `limitaciones.md` dice lo mismo, con el detalle de la malla en los dos muros donde la diferencia fue mayor.
     Ningún texto dice «conservador» ni «lado seguro».
9. **Pruebas mínimas**, en rojo antes del cambio:
   - Unitarias:
     - una superficie con dovelas aéreas sobre el muro y sin base de suelo en él no bloquea, en los dos modos;
     - una con una base de suelo en el muro sí bloquea;
     - el rechazo de 2 con su texto, en singular y en plural, y quitar el muro cuando no hay ese suelo sigue
       funcionando;
     - el `path` de 3 con dos materiales con rol;
     - el nombre de 5;
     - los textos de 8.
   - En Chrome, `docs/mb/e2e/muro_rol.mjs` agrega:
     - el caso de 1, con un modelo propio con el círculo por el aire sobre el muro, comprobando las seis salidas;
     - el recorrido de 2: crear un suelo 5000/45, reasignar la región del muro, «Quitar» y el texto;
     - «Ir al campo» de 3.

10. **Nota de identidad (coordinador, después del arbitraje).** Se volvió a medir la identidad del corpus de
    `mbf-e36` contra el motor de `a2bc7a9b`: 232 modelos, con `--include-v08` y `--jobs 8`. Hay **51 diferencias en
    10 modelos**. Corresponden a 11 pares modelo-variante: 9 de ellos con sus 5 variantes y 2 con 3.
    - Para cada par se corrieron los dos motores sobre los mismos documentos de entrada y se compararon los informes
      campo por campo.
    - **Todas están en Morgenstern-Price y ninguna cambia la superficie crítica.**
    - En siete búsquedas solo cambia el conteo `search.valid`:
      - V001: 5666 → 5667, en `own` y `search`;
      - V002: 7263 → 7262;
      - V023: 2605 → 2606;
      - D04: 8975 → 8974;
      - D11: 7169 → 7147;
      - D30: 6293 → 6288;
      - `rajo_estratificado`: 5463 → 5461.
    - En dos superficies fijas cambian el FS y λ:
      - D09: FS 0,42541212923 → 0,42541213277, relativo 1,8e-8;
      - D13: relativo 2,8e-9.
    - En V014 cambia solo λ, relativo 2,7e-12.

    La causa es la esperada de MB-E36: el barrido de λ con otro f̄ deja otros intervalos de Brent y cambia cuáles
    círculos marginales convergen. Se acepta.
11. **Entrega E37-W** (`c3b7051f`…`6f8ad01c`), aceptada.
    - El rojo: 30 pruebas unitarias y 19 comprobaciones de Chrome fallaban antes del cambio.
    - `lastRoleCause` (`protection.ts`) detecta el caso de 2 y `lastRoleText` (`rigidMaterial.ts`) arma el texto.
    - El texto de «Solo cambiar la etiqueta» no cambia: el rechazo ya explica qué hacer.
    - La garantía vigente es la del punto 4. El punto 5 de MB-E35 queda reemplazado.
