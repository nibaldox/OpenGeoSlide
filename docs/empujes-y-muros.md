# Empujes y muros: `.ogw.json` v0.2

Los otros tipos de muro del formato 0.2 se describen aquí: el muro en voladizo (`cantilever_retaining`), el empuje
sísmico de un relleno (`earth_thrust`) y la tablestaca en voladizo en arena (`cantilever_sheet_pile`). El muro
berlinés anclado, que es el tipo de la versión 0.1 y también admite la 0.2, está en
[`docs/muro-anclado.md`](muro-anclado.md).

`ogs wall` (CLI) y `ogs_wall::design_json` (crate `ogs-wall`) leen el documento, lo validan y escriben el informe en
JSON; `--csv` escribe la tabla de cada tipo (§6).

- Esquema: [`schema/ogw-0.2.schema.json`](../schema/ogw-0.2.schema.json). Acepta la 0.1 y la 0.2 del muro berlinés, y
  la 0.2 de los tres tipos nuevos.
- Ejemplos públicos: [`examples/kramer-ejemplo-11-1.ogw.json`](../examples/kramer-ejemplo-11-1.ogw.json),
  [`examples/das-tablestaca.ogw.json`](../examples/das-tablestaca.ogw.json) y
  [`examples/craig-ejemplo-6-4.ogw.json`](../examples/craig-ejemplo-6-4.ogw.json), con sus cifras en el §7.
- Validador de los ejemplos de este documento y de
  [`muro-anclado.md`](muro-anclado.md): [`docs/tools/validar_ejemplos_muro.py`](tools/validar_ejemplos_muro.py).

## 1. Alcance

### 1.1 Qué calcula

- **`cantilever_retaining`**: muro en voladizo con vástago, losa, puntera, talón y, si hay, llave bajo la losa.
  Presión activa de Rankine o de Coulomb en el plano vertical del talón, con sobrecarga uniforme opcional; pasivo
  delante de la llave o de la losa; factor de seguridad al deslizamiento y al volcamiento. Con `seismic`, el empuje
  sísmico de Mononobe-Okabe y de Seed y Whitman sobre el plano del talón, para una grilla de `k_h`.
- **`earth_thrust`**: empuje sísmico de un relleno horizontal contra un muro vertical: empuje estático `P_A`,
  Mononobe-Okabe (`K_AE`, `P_AE`, `ΔP_AE`, altura de la resultante, momento volcante) y el incremento de Seed y
  Whitman, para una lista o una grilla de `k_h`, con el límite `k_h,lím`.
- **`cantilever_sheet_pile`**: tablestaca en voladizo en arena con Rankine: profundidad de empotramiento con el
  factor de seguridad del pasivo, longitud total, diagrama de presiones netas, momento máximo y su posición.

### 1.2 Qué admite

Solo los casos que el método cubre (decisiones D13, D14 y D16, y las reglas de §2.5); cualquier otro es un error con la
ruta del campo, nunca una extrapolación.

- **Muro en voladizo**: terreno horizontal (el documento no tiene pendiente del relleno); relleno sin cohesión
  (`cohesion: 0`); terreno bajo la losa con cohesión `≥ 0`; φ′ entre 0 y 50 grados sin incluirlos; sin nivel freático
  (`water: "none"`); sobrecarga uniforme `q` (D14); roce de las interfaces como razón o como ángulo (D15); pasivo
  solo en el deslizamiento (D16).
- **Empuje sísmico**: muro vertical, relleno horizontal sin cohesión, sin agua.
- **Tablestaca**: arena homogénea sin cohesión, Rankine, con el agua al mismo nivel a ambos lados entre el coronamiento
  y el fondo de la excavación, o sin agua (`water: "none"`) (D13).

### 1.3 Qué no revisa

Todos los informes de estos tipos traen el aviso `structural_checks_not_covered`, con este texto:
`no se revisan la capacidad de soporte ni la excentricidad, el diseño estructural ni la estabilidad global`. No
dimensiona el hormigón ni el acero, no comprueba la capacidad de soporte ni la excentricidad de la resultante, no
calcula la estabilidad global (talud y superficie de deslizamiento profunda) y no es un diseño estructural del vástago, la
losa, la llave ni la tablestaca.

### 1.4 Uso

```text
ogs wall ejemplo.ogw.json          # informe JSON en stdout
ogs wall ejemplo.ogw.json --csv    # tabla del tipo (§6), RFC 4180 (CRLF)
```

Con éxito sale con código 0. Un documento no válido sale con código 2 y escribe en stderr
`ogs: InvalidDocument: <ruta>: <mensaje>` (o `ogs: InvalidDocument: <mensaje>` si la ruta es la raíz; véase §5).

## 2. Formato

Unidades SI: m, kN, kN/m³, kPa, MPa; ángulos en grados. Todos los objetos rechazan campos desconocidos y los arreglos
en lugar de objetos. Campos comunes a los cinco tipos: `format` (`"opengeoslide-wall"`), `version`, `units` (`"SI"`) y
`meta` (`{ id, title, notes? }`, con `id` y `title` no vacíos).

| `wall.type` | `version` | Bloques del documento |
|---|---|---|
| `soldier_pile_lagging` | `"0.1"` o `"0.2"` | `wall`, `ground`, `anchors`, `pile` y, opcional, `optimization` ([muro-anclado.md](muro-anclado.md)) |
| `cantilever_retaining` | `"0.2"` | `wall`, `ground`, `interface`, `stability` y, opcional, `seismic` |
| `earth_thrust` | `"0.2"` | `wall`, `ground`, `interface`, `seismic` |
| `cantilever_sheet_pile` | `"0.2"` | `wall`, `ground`, `design` |

Un tipo nuevo con `"version": "0.1"` es un error con la ruta `version` (D9). Un documento `soldier_pile_lagging` con
`"version": "0.2"` da el mismo informe que con `"0.1"`, salvo `document_version`.

### 2.1 `cantilever_retaining`

| Campo | Unidad | Obligatorio / omisión | Regla |
|---|---|---|---|
| `wall.unit_weight` | kN/m³ (`γ_c`) | obligatorio | `> 0` |
| `wall.stem.height`, `wall.stem.thickness` | m (`h_v`, `t`) | obligatorios | `> 0` |
| `wall.base.thickness` | m (`e`) | obligatorio | `> 0` |
| `wall.base.toe`, `wall.base.heel` | m | obligatorios | `≥ 0` |
| `wall.key.depth`, `wall.key.width` | m (`d_k`, `w_k`) | `key` opcional | `> 0` |
| `wall.key.offset` | m | con `key` | `≥ 0`; `offset + width ≤ B` (motor) |
| `ground.backfill` | `{ unit_weight, friction_angle, cohesion }` | obligatorio | `γ₁ > 0`; `0 < φ′₁ < 50`; `cohesion = 0` |
| `ground.foundation` | ídem | obligatorio | `γ₂ > 0`; `0 < φ′₂ < 50`; `cohesion ≥ 0` |
| `ground.front_cover` | m | obligatorio | `≥ 0` |
| `ground.surcharge` | kPa (`q`) | 0 | `≥ 0` |
| `ground.water` | `"none"` | obligatorio | |
| `interface.wall_friction_ratio` **o** `interface.wall_friction` | `r_w` (—) o `δ_a` (°) | exactamente uno | razón en `[0, 1]`; ángulo en `[0, φ′₁]` (motor) |
| `interface.base_friction_ratio` **o** `interface.base_friction` | `r_b` (—) o `δ_b` (°) | exactamente uno | razón en `[0, 1]`; ángulo en `[0, φ′₂]` (motor) |
| `interface.base_adhesion` | kPa (`c_a`) | 0 | `≥ 0` |
| `stability.theories` | `["rankine"｜"coulomb", …]` | obligatorio | una o dos, distintas |
| `stability.passive.depth` | `"to_key_bottom"`, `"to_base_bottom"` o m (`D_p`) | `"to_key_bottom"` | número `≥ 0` |
| `stability.passive.reduction` | — (`ρ`) | 1 | `0 < ρ ≤ 1` |
| `stability.passive.coulomb_cohesion` | `"corresponding_states"`, `"wedge_without_adhesion"` | `"corresponding_states"` | caso que el informe marca como por omisión (D10) |
| `seismic` | objeto | opcional | ver §2.4 |

`δ_a = r_w·φ′₁` y `δ_b = r_b·φ′₂` cuando se dan como razón (D15). El pasivo de Coulomb usa `δ_p = δ_b`.

### 2.2 `earth_thrust`

| Campo | Unidad | Regla |
|---|---|---|
| `wall.height` | m (`H`) | `> 0` |
| `ground.backfill` | `{ unit_weight, friction_angle, cohesion }` | `γ > 0`; `0 < φ′ < 50`; `cohesion = 0` |
| `ground.water` | `"none"` | |
| `interface.wall_friction` | ° (`δ_a`) | en `[0, φ′]` (motor) |
| `seismic` | objeto | obligatorio; ver §2.4 |

### 2.3 `cantilever_sheet_pile`

| Campo | Unidad | Obligatorio / omisión | Regla |
|---|---|---|---|
| `wall.retained_height` | m (`H`) | obligatorio | `> 0` |
| `ground.soil.unit_weight` | kN/m³ (`γ`) | obligatorio | `> 0` |
| `ground.soil.unit_weight_sat` | kN/m³ (`γ_sat`) | obligatorio con agua; no se usa sin agua | `> γ_w` (motor) |
| `ground.soil.friction_angle` | ° (`φ′`) | obligatorio | `0 < φ′ < 50` |
| `ground.soil.cohesion` | kPa | obligatorio | `0` |
| `ground.water` | `"none"` o `{ depth, unit_weight? }` | obligatorio | `depth` entre 0 y `retained_height` (motor); `unit_weight` (γ_w) por omisión 9,81 y `> 0` |
| `design.theory` | `"rankine"` | obligatorio | única teoría de la 0.2 |
| `design.passive_factor_of_safety` | — (`FS_p`) | 1 | `≥ 1`; `K_P/FS_p > K_A` (motor, TV-6) |
| `design.embedment_increase` | — | 0 | `≥ 0` (fracción de `D`) |

### 2.4 Bloque `seismic`

Lo usan `earth_thrust` y, si se quiere, `cantilever_retaining`.

| Campo | Regla |
|---|---|
| `kh` | grilla `{ from, to, step }` o arreglo no vacío de números `≥ 0`. Grilla: `from ≥ 0`, `step > 0`; en el motor, `from ≤ to`, `to − from` múltiplo de `step`, como máximo 6 decimales y 10 000 valores (§2.5 de [`muro-anclado.md`](muro-anclado.md)) |
| `kv` | en `(−1, 1)`, sin incluirlos; por omisión 0. Positivo hacia arriba: reduce el peso efectivo del relleno (EM-4) |
| `methods` | uno o dos de `"mononobe_okabe"`, `"seed_whitman"`, distintos. El informe calcula las dos columnas siempre; `methods` dice cuáles pidió el documento |

En el muro en voladizo, el barrido usa `H` del plano del talón, `γ₁` y `δ_a`. La sobrecarga no entra en el barrido
(aviso `surcharge_not_in_seismic`).

### 2.5 Reglas que solo valida el motor

El esquema no las expresa; el motor las valida con el mismo `path` y el mismo mensaje (§5):

- la llave bajo la losa: `offset + width ≤ B`, con `B = toe + stem.thickness + heel`;
- un ángulo de roce no supera el φ′ del suelo al que se refiere: `δ_a ≤ φ′₁`, `δ_b ≤ φ′₂`, `δ_a ≤ φ′` en el empuje;
- el nivel del agua de la tablestaca está entre 0 y `retained_height`, y `γ_sat > γ_w`;
- la grilla de `k_h`: `from ≤ to`, `to − from` múltiplo de `step`, como máximo 6 decimales y 10 000 valores.
- el pasivo de Coulomb (EM-3 y MV-4b) tiene solución finita: `sin(φ′₂ + δ_b)·sin φ′₂ < cos δ_b` y `φ′₂ + δ_b < 90 °`.
  La regla se aplica cuando el documento pide Coulomb y hay cuña (`D_p > 0`); el error va en
  `interface.base_friction_ratio` o en `interface.base_friction`;
- la tablestaca tiene empotramiento finito, `K_P/FS_p > K_A` (TV-6), con error en `design.passive_factor_of_safety`.
  Ese mismo `path` lleva el error si la solución no cierra el equilibrio (residuos de TV-9) o si la geometría no es
  válida (`L₃ ≥ 0`, `L₅ ≤ L₄`, profundidades crecientes).

El esquema sí expresa: los enums, las cotas, `exactamente uno` de cada par de roce (`oneOf`), las teorías sin repetir
(`uniqueItems`), la presencia de `unit_weight_sat` con agua (`if`/`then`), `kv` en `(−1, 1)` y los campos obligatorios
y desconocidos de cada objeto.

## 3. Método

**Convenciones.** `H` es la altura del plano del talón (muro en voladizo), la del muro (empuje sísmico) o la altura
retenida (tablestaca). `γ₁`, `φ′₁` son el relleno; `γ₂`, `φ′₂` el terreno bajo la losa (muro en voladizo) o el
retenido (tablestaca). Las fuerzas son por metro de muro. Los ángulos del documento van en grados. Los cálculos no se
redondean; el informe trae los valores completos.

### 3.1 Empujes (EM)

| Ec. | Expresión | Fuente |
|---|---|---|
| EM-1 | Rankine: `K_A = tan²(45° − φ′/2)`, `K_P = tan²(45° + φ′/2)` | Rankine (1857) |
| EM-2 | Coulomb activo, muro vertical y relleno horizontal: `K_A = cos²φ / {cos δ·[1 + √(sin(φ+δ)·sin φ / cos δ)]²}` | Coulomb (1776) |
| EM-3 | Coulomb pasivo: igual con `1 − √(…)` | Ídem |
| EM-4 | Mononobe-Okabe: `ψ = atan[k_h/(1 − k_v)]`; si `φ < ψ`, sin solución (`null`); si no, `K_AE = cos²(φ − ψ) / {cos ψ·cos(δ + ψ)·[1 + √(sin(φ+δ)·sin(φ−ψ)/cos(δ+ψ))]²}` y `P_AE = ½·K_AE·γ·H²·(1 − k_v)` | Kramer (1996) |
| EM-5 | `P_A = ½·K_A,c·γ·H²` (sin `k_v`); `ΔP_AE = P_AE − P_A`; horizontal `ΔP_AE·cos δ`; altura `h = (P_A·H/3 + ΔP_AE·0,6·H)/P_AE`; momento volcante `P_AE·cos δ·h`; límite `k_h,lím = tan φ·(1 − k_v)` | Kramer (1996), ejemplo 11.1 |
| EM-6 | Seed y Whitman: `ΔP_AE ≈ ½·γ·H²·¾·k_h` (sin `k_v`) | Seed y Whitman (1970) |

`ΔP_AE` se informa como magnitud (`delta_pae`) y como componente horizontal (`delta_pae_horizontal`); el incremento de
Seed y Whitman va aparte (`delta_pae_seed_whitman`) (D11). Con `k_v > 0`, `ΔP_AE` puede ser negativo: en el caso de
`k_h = 0` del ejemplo sintético S2 vale −2,03 kN/m, porque `P_AE` tiene el peso reducido por `(1 − k_v)`.

Con `ΔP_AE < 0`, EM-5 aplica `ΔP_AE` a `0,6·H` con su signo, y la altura `h` queda bajo `H/3`: el informe da el aviso
`kramer_resultant_convention`. Si `h` no está en `(0, H]`, `resultant_height` y `overturning_moment` van `null`, sale el
aviso `seismic_resultant_outside_wall` y la fila conserva su `status` y sus demás magnitudes. El ejemplo de Kramer de
§7.1 tiene `ΔP_AE > 0` y no da ese aviso.

### 3.2 Muro en voladizo (MV)

Origen `O` en la arista inferior de la puntera. `B = toe + stem.thickness + heel` y `H = stem.height + base.thickness`.

| Ec. | Expresión | Fuente |
|---|---|---|
| MV-1 | Pesos y brazos: vástago `γ_c·t·h_v` en `toe + t/2`; losa `γ_c·B·e` en `B/2`; llave `γ_c·w_k·d_k` en `offset + w_k/2`; suelo sobre el talón `γ₁·heel·h_v` en `toe + t + heel/2`. `W = Σ`, `M_W = Σ W·x` | Equilibrio de momentos; ejemplo 6.4 de Craig |
| MV-2 | Activo en el plano vertical del talón, altura `H`. Rankine: `P_Ah = ½K_A·γ₁·H²`, `P_Av = 0`. Coulomb: `P_A = ½K_A,c(φ′₁, δ_a)·γ₁·H²`, `P_Ah = P_A cos δ_a`, `P_Av = P_A sin δ_a`, con `P_Av` en `x = B` | EM-1 y EM-2 |
| MV-2b | Sobrecarga (D14): Rankine `P_qh = K_A·q·H`, `P_qv = 0`; Coulomb `P_q = K_A,c·q·H`, `P_qh = P_q cos δ_a`, `P_qv = P_q sin δ_a` en `x = B`; brazo de `P_qh` `H/2`. El peso de la sobrecarga sobre el talón no entra | Craig (7.ª ed.), ejemplo 6.4, tabla 6.3 |
| MV-3 | Profundidad del pasivo `D_p`: `"to_key_bottom"` → `front_cover + key.depth` (0 sin llave); `"to_base_bottom"` → `front_cover`; un número → ese número. Rankine: `P_Ph = ½K_P·γ₂·D_p² + 2c′₂√K_P·D_p`, `P_Pv = 0` | EM-1 |
| MV-4a | Coulomb, estados correspondientes: `K_Ph = K_P,c(φ′₂, δ_b)·cos δ_b`; `P_Ph = ½K_Ph·γ₂·D_p² + c′₂(K_Ph − 1)/tan φ′₂·D_p`; adhesión `a = c′₂·tan δ_b / tan φ′₂`; `P_Pv = P_Ph·tan δ_b + a·D_p` (hacia arriba sobre el muro) | EM-3; estados correspondientes |
| MV-4b | Coulomb, cuña plana: `P_Ph = mín_θ Ph(θ)` con `Ph(θ) = [(W_c + a·D_p + C sin θ)·tan(θ+φ′₂) + C cos θ] / [1 − tan δ_b·tan(θ+φ′₂)]`, `W_c = γ₂·D_p²/(2 tan θ)`, `C = c′₂·D_p / sin θ`, `a = 0`, para `θ ∈ (10⁻⁶, π/2 − φ′₂ − δ_b − 10⁻⁶)`. Sección áurea de 200 pasos. `P_Pv = P_Ph·tan δ_b`. Con `a` de MV-4a la cuña reproduce MV-4a (propiedad, §8.2). `wedge_angle` en grados | Cuña plana con roce en la base |
| MV-5 | `N = W + P_Av + P_qv − P_Pv`; `FS_desl = (N·tan δ_b + c_a·B + ρ·P_Ph) / (P_Ah + P_qh)`; sin pasivo: `((W + P_Av + P_qv)·tan δ_b + c_a·B) / (P_Ah + P_qh)`. `ρ` multiplica solo a `P_Ph`; `N`, `P_Ph` y `P_Pv` se informan sin reducir (MB-E11) | Equilibrio horizontal con roce en la base |
| MV-6 | `FS_volc = (M_W + (P_Av + P_qv)·B) / (P_Ah·H/3 + P_qh·H/2)`. Sin el momento del pasivo (D16) | Equilibrio de momentos respecto de `O` |

Casos del informe, siempre en este orden: `rankine`, `coulomb_corresponding_states` y
`coulomb_wedge_without_adhesion`, filtrados por `stability.theories`. Con `D_p ≤ 10⁻¹²` no hay cuña: el caso MV-4b da
`wedge_angle: null` y `P_Ph = P_Pv = 0`. El informe trae los dos casos de Coulomb con cohesión porque no hay
criterio publicado para elegir uno (D10).

**Contacto bajo la base.** Si `N ≤ 0` en un caso, no hay contacto en compresión bajo la base: la fricción de la base
supone contacto, así que `fs_sliding` va `null` y sale el aviso `base_contact_lost` por ese caso. `fs_sliding_without_passive`
se calcula igual, porque su normal no resta `P_Pv`.

### 3.3 Tablestaca en voladizo (TV)

Con agua: `L₁ = water.depth`, `L₂ = retained_height − L₁`, `γ′ = γ_sat − γ_w`. Sin agua: `L₁ = retained_height`,
`L₂ = 0`, `γ′ = γ`.

| Ec. | Expresión | Fuente |
|---|---|---|
| TV-1 | `K_A`, `K_P` de Rankine; `K_Pd = K_P / FS_p`; `k = γ′·(K_Pd − K_A)` | Rankine |
| TV-2 | `σ′₁ = K_A·γ·L₁`; `σ′₂ = K_A·(γ·L₁ + γ′·L₂)` | Das, tablestaca en voladizo en arena |
| TV-3 | `L₃ = σ′₂ / k` | Ídem |
| TV-4 | `P` = área del diagrama de presión neta hasta `L₃` (cuatro triángulos y rectángulos); `z̄` = distancia de su resultante al punto de presión nula | Ídem |
| TV-5 | `σ′₅ = (γ·L₁ + γ′·L₂)·K_Pd + γ′·L₃·(K_Pd − K_A)` | Ídem |
| TV-6 | `L₄⁴ + A₁·L₄³ − A₂·L₄² − A₃·L₄ − A₄ = 0`; `A₁ = σ′₅/k`, `A₂ = 8P/k`, `A₃ = 6P(2z̄k + σ′₅)/k²`, `A₄ = P(6z̄·σ′₅ + 4P)/k²`. Raíz positiva por bisección (200 pasos); `D = L₃ + L₄` | Ídem (cuártica) |
| TV-7 | `σ′₃ = k·L₄`; `σ′₄ = σ′₅ + k·L₄`; `L₅ = (σ′₃·L₄ − 2P) / (σ′₃ + σ′₄)` | Ídem |
| TV-8 | `z′ = √(2P/k)`; `M_máx = P·(z̄ + z′) − k·z′³/6`, a `L₁ + L₂ + L₃ + z′` del coronamiento | Ídem |
| TV-9 | Residuos de la presión neta por tramos: fuerza, momento al pie, corte en la profundidad de `M_máx` y `M_máx` integrado. Deben ser menores que `10⁻⁹·P` (fuerzas) y `10⁻⁹·P·(H + D)` (momentos); el integrado coincide con TV-8 con `10⁻⁹` | Verificación interna |

Con `K_P/FS_p ≤ K_A` la constante `k = γ′·(K_Pd − K_A)` de TV-1 no es positiva y no hay empotramiento finito: es un error con `path`
`design.passive_factor_of_safety` (§5). Lo mismo si la solución no cumple TV-9 o la geometría; el motor no entrega un
resultado sin equilibrio.

`D_adopt = D·(1 + embedment_increase)` y `total_length = retained_height + D_adopt`. El diagrama de seis puntos es
`(0, 0)`, `(L₁, σ′₁)`, `(L₁ + L₂, σ′₂)`, `(L₁ + L₂ + L₃, 0)`, `(H + D − L₅, −σ′₃·(D − L₅ − L₃)/L₄)` y `(H + D, σ′₄)`;
la presión es positiva hacia la excavación. Sin agua, `(L₁, σ′₁)` coincide con `(L₁ + L₂, σ′₂)` y se informa igual.

### 3.4 Decisiones que afectan al método

| ID | Decisión |
|---|---|
| D9 | Tres tipos nuevos en la 0.2; el tipo nuevo con `"version": "0.1"` es un error con ruta `version`. |
| D10 | Pasivo de Coulomb con cohesión: el informe trae los dos casos (MV-4a y MV-4b); `coulomb_cohesion` marca el de omisión. |
| D11 | `ΔP_AE` como magnitud y como componente horizontal; Seed y Whitman aparte. |
| D13 | Tablestaca: arena homogénea sin cohesión, Rankine, agua al mismo nivel a ambos lados o sin agua. |
| D14 | Sobrecarga uniforme en el muro en voladizo, sin peso sobre el talón, como Craig (ejemplo 6.4). No entra en el barrido sísmico. |
| D15 | Roce de las interfaces como razón (`r·φ′`) o como ángulo, exactamente uno de cada par. |
| D16 | Sin el momento del pasivo en el volcamiento: el pasivo entra solo en el deslizamiento. |

### 3.5 Supuestos del informe

`assumptions` trae una entrada por cada hecho o método usado, con `id`, `value`, `kind` (`given`, `assumption`,
`method` o `reference`) y `source`. Por ejemplo, el ejemplo de Craig trae `earth_pressure` (método, EM-1), `wall_friction`
(hipótesis `δ_a = r·φ′`), `surcharge` (dato, sin peso sobre el talón), `passive_depth` (MV-3) y
`coulomb_passive_cohesion` (MV-4a y MV-4b). Las fuentes técnicas se citan por su nombre; las ecuaciones propias
remiten a este documento.

## 4. Avisos

| `code` | Cuándo | `path` | Texto real (ejemplo) |
|---|---|---|---|
| `structural_checks_not_covered` | Siempre | `""` | `no se revisan la capacidad de soporte ni la excentricidad, el diseño estructural ni la estabilidad global` |
| `coulomb_passive_with_wall_friction` | Se usa EM-3 con `δ_b > φ′₂/3` | `stability.theories` | `el pasivo de Coulomb se usa con δ_b = 27,00 ° > φ′₂/3 = 12,00 °: con roce grande la curva de Coulomb sobrestima el pasivo` |
| `base_contact_lost` | Un caso con `N ≤ 0`: no hay contacto bajo la base y `fs_sliding` va `null` (MV-5). Un aviso por caso | `stability.cases.<i>` | `N = -1057,23 kN/m ≤ 0: no hay contacto en compresión bajo la base; la fricción de la base supone contacto y fs_sliding no se calcula (null)` |
| `surcharge_not_in_seismic` | Hay `seismic` y `surcharge > 0` (D14) | `ground.surcharge` | `la sobrecarga de 10 kPa no entra en el barrido sísmico: el barrido usa solo el relleno` |
| `mononobe_okabe_no_solution` | Alguna fila de `k_h` sin solución (`φ < ψ`) | `seismic.kh` | `Mononobe-Okabe no tiene solución en 1 de 1 filas; la primera es k_h = 0,650 (φ′ = 34,00 ° < ψ = 35,10 °)` |
| `seismic_near_limit` | Algún `k_h > 0,8·k_h,lím` con solución | `seismic.kh` | `k_h = 0,500 supera el 80 % de k_h,lím = 0,624: el empuje queda cerca del límite de Mononobe-Okabe` |
| `kramer_resultant_convention` | Alguna fila con solución y `ΔP_AE < 0` (EM-5): la resultante queda bajo `H/3`. Un aviso, con la primera fila | `seismic.rows.<i>` | `ΔP_AE < 0 en 1 fila(s) con solución (la primera, k_h = 0,000): con ΔP_AE negativo la convención de Kramer (EM-5) aplica ΔP_AE a 0,6·H, y la resultante queda bajo H/3` |
| `seismic_resultant_outside_wall` | Alguna fila con solución cuya resultante queda fuera de `(0, H]`: `resultant_height` y `overturning_moment` van `null`. Un aviso, con la primera fila | `seismic.rows.<i>` | `la resultante de ΔP_AE queda fuera de la altura del muro (0, 5,000 m] en 1 fila(s) con solución (la primera, k_h = 0,000): resultant_height y overturning_moment van null` |

Los avisos salen en `warnings` en el orden de esta tabla. Los casos de §7.4 comprueban con `avisos=` cada aviso de la
tabla, salvo `structural_checks_not_covered`, que sale en todos los informes.

## 5. Errores

Un error de esquema del motor (campo desconocido, tipo equivocado, arreglo en lugar de objeto) tiene como mensaje
`el documento no coincide con el esquema: <mensaje de serde>` y como `path` la sección donde ocurre (`""` para la raíz).
Las demás reglas tienen el mensaje de la tabla. «Esquema» dice si `schema/ogw-0.2.schema.json` ya rechaza el
documento: **rechaza** (las dos validaciones coinciden) o **acepta** (solo el motor lo rechaza, según §2.5).

| Caso (`base` de §8) | `path` | Mensaje | Esquema |
|---|---|---|---|
| Roce de la pared con razón y con ángulo | `interface` | `indique exactamente uno de wall_friction_ratio y wall_friction` | rechaza |
| Roce de la base sin ninguna de las dos formas | `interface` | `indique exactamente uno de base_friction_ratio y base_friction` | rechaza |
| Razón de roce fuera de `[0, 1]` | `interface.wall_friction_ratio` | `debe estar entre 0 y 1` | rechaza |
| Cohesión del relleno distinta de 0 | `ground.backfill.cohesion` | `solo se admite 0 en el relleno (arena sin cohesión)` | rechaza |
| Recubrimiento negativo | `ground.front_cover` | `debe ser mayor o igual que 0` | rechaza |
| Teorías vacías o repetidas | `stability.theories` | `indique una o dos teorías distintas` | rechaza |
| Reducción del pasivo `0` o `1,5` | `stability.passive.reduction` | `debe ser mayor que 0 y como máximo 1` | rechaza |
| Caso de cohesión de Coulomb desconocido | `stability` | `el documento no coincide con el esquema: …` | rechaza |
| `kv = 1` | `seismic.kv` | `debe estar entre −1 y 1, sin incluirlos` | rechaza |
| `kh` de lista negativo | `seismic.kh[1]` | `debe ser mayor o igual que 0` | rechaza |
| Grilla de `kh` con `step = 0` | `seismic.kh` | `step debe ser mayor que 0` | rechaza |
| Métodos sísmicos vacíos | `seismic.methods` | `indique uno o dos métodos distintos` | rechaza |
| Tablestaca con agua sin `unit_weight_sat` | `ground.soil.unit_weight_sat` | `es obligatorio con agua` | rechaza |
| Factor de seguridad del pasivo `0,9` | `design.passive_factor_of_safety` | `debe ser mayor o igual que 1` | rechaza |
| Pasivo de Coulomb fuera de dominio (φ′₂ = δ_b = 45 °, con cuña) | `interface.base_friction` (o `interface.base_friction_ratio`) | `el pasivo de Coulomb no tiene solución finita con φ′₂ = … ° y δ = … °: el dominio exige sin(φ′₂ + δ)·sin φ′₂ < cos δ y φ′₂ + δ < 90 °; reduzca δ` | acepta |
| Tablestaca con `K_P/FS_p ≤ K_A` (Das con `FS_p = 11`) | `design.passive_factor_of_safety` | `K_P/FS_p = 0,296 no supera K_A = 0,307: TV-6 exige K_P/FS_p > K_A; con este factor de seguridad no hay empotramiento finito; reduzca FS_p` | acepta |
| Agua distinta de `"none"` en `earth_thrust` | `ground.water` | `solo se admite "none"` | rechaza |
| `wall` presente que no es un objeto (`5`, `"x"`, `[]`, `null` o `true`) | `wall` | `el documento no coincide con el esquema: invalid type: <tipo>, expected un objeto JSON` | rechaza |
| Campo desconocido en un objeto | sección (`stability`, `wall`, `design`, `ground`) | `el documento no coincide con el esquema: …` | rechaza |
| Sección de otro tipo (`anchors`) en un muro en voladizo | `""` | `el documento no coincide con el esquema: …` | rechaza |
| Tipo nuevo con `"version": "0.1"` | `version` | `el tipo "cantilever_retaining" pide "version": "0.2"` (ídem `earth_thrust`, `cantilever_sheet_pile`) | rechaza |
| `version` desconocida | `version` | `versión no admitida: "0.9"; este motor lee la 0.1 y la 0.2` | rechaza |
| Llave fuera de la losa | `wall.key` | `la llave debe quedar bajo la losa (offset + width ≤ B)` | acepta |
| Roce de la pared mayor que `φ′₁` | `interface.wall_friction` | `debe estar entre 0 y 36 grados` (con `φ′₁ = 36`) | acepta |
| Roce de la base mayor que `φ′₂` | `interface.base_friction` | `debe estar entre 0 y 30 grados` (con `φ′₂ = 30`) | acepta |
| Roce de la pared del empuje mayor que `φ′` | `interface.wall_friction` | `debe estar entre 0 y 34 grados` (con `φ′ = 34`) | acepta |
| Agua más profunda que `retained_height` | `ground.water.depth` | `debe estar entre 0 y retained_height` | acepta |
| `γ_sat` no mayor que `γ_w` | `ground.soil.unit_weight_sat` | `debe ser mayor que γ_w = 9,81 kN/m³` | acepta |
| Grilla de `kh` cuyo `to − from` no es múltiplo de `step` | `seismic.kh` | `to − from debe ser múltiplo de step` | acepta |
| Grilla de `kh` con `from > to` | `seismic.kh` | `from debe ser menor o igual que to` | acepta |

Las filas de «acepta» están verificadas por la prueba de §8.6: el esquema las acepta y el motor las rechaza con ese
`path` y ese mensaje.

## 6. Salida CSV

`ogs wall <archivo> --csv` escribe una tabla según el tipo. Cada registro termina en CRLF (también el último). Una
celda de texto que empiece por `=`, `+`, `-`, `@`, tabulador o retorno de carro lleva `'` delante; las
numéricas no cambian. Un valor ausente se escribe vacío.

**`cantilever_retaining`**: una fila por caso (`stability.cases`):

```text
id,active_h,active_v,surcharge_h,surcharge_v,passive_h,passive_v,normal,fs_sliding,fs_sliding_without_passive,resisting_moment,overturning_moment,fs_overturning,wedge_angle
rankine,64.34846728754438,0,14.019273918854987,0,0,0,212.2,1.3796659022997182,1.3796659022997182,397.16875,153.67928069848836,2.584400110378098,
```

**`earth_thrust`**: una fila por `k_h` (`seismic.rows`):

```text
kh,psi,kae,pae,delta_pae,delta_pae_horizontal,delta_pae_seed_whitman,resultant_height,overturning_moment,status
0.15,9.211026540816666,0.3623428669553488,72.33577473033064,16.9914306072165,16.248985900297026,24.279750000000003,1.9798621898235171,136.95705686853927,ok
```

Con `status: "no_solution"`, los campos de Mononobe-Okabe van vacíos y `psi` y `delta_pae_seed_whitman` se escriben
igual.

En `cantilever_retaining`, la celda `fs_sliding` va vacía en el caso sin contacto bajo la base (`base_contact_lost`). En
`earth_thrust`, `resultant_height` y `overturning_moment` van vacíos cuando la resultante queda fuera de `(0, H]`.

**`cantilever_sheet_pile`**: el diagrama, con su `depth` y su `net_pressure` (seis filas):

```text
depth,net_pressure
0,0
2,9.770821079814498
5,18.546124540176198
5.6609787407152234,0
9.33402889980135,-103.06056987402334
10.402678764696017,348.03844158673667
```

El muro berlinés tiene su tabla de alternativas en [`muro-anclado.md`](muro-anclado.md).

## 7. Ejemplos

Los tres documentos de esta sección son los de [`examples/`](../examples) (copias byte a byte de los de
`crates/ogs-wall/tests/data/`). Las cifras «publicado» vienen de la fuente indicada; las «calculado» son de
`ogs wall` (versión del motor de este documento). El validador comprueba que cada cifra calculada coincide con la
tabla al número de decimales mostrado (`cifras=`) y que la diferencia con la publicada está dentro de la tolerancia
(`publicados=`, tolerancia relativa).

### 7.1 Kramer (1996), ejemplo 11.1: empuje sísmico (`earth_thrust`)

Muro vertical de 5 m, relleno con γ = 17,2656 kN/m³ y φ′ = 34°, δ = 17°, `k_h = 0,15`, `k_v = 0,075`.

<!-- ogw-ejemplo nombre=kramer-11-1 cifras=seismic.static_thrust:55.3,seismic.rows.0.kae:0.362,seismic.rows.0.pae:72.3,seismic.rows.0.delta_pae:17.0,seismic.rows.0.resultant_height:1.98,seismic.rows.0.overturning_moment:137.0 publicados=seismic.static_thrust:55.3:0.005,seismic.rows.0.kae:0.362:0.005,seismic.rows.0.pae:72.3:0.005,seismic.rows.0.delta_pae:17:0.02,seismic.rows.0.resultant_height:1.98:0.01,seismic.rows.0.overturning_moment:137:0.01 -->
```json
{
  "format": "opengeoslide-wall",
  "version": "0.2",
  "meta": {
    "id": "kramer-11-1",
    "title": "Kramer (1996), ejemplo 11.1"
  },
  "units": "SI",
  "wall": {
    "type": "earth_thrust",
    "height": 5.0
  },
  "ground": {
    "backfill": {
      "unit_weight": 17.265600000000003,
      "friction_angle": 34.0,
      "cohesion": 0.0
    },
    "water": "none"
  },
  "interface": {
    "wall_friction": 17.0
  },
  "seismic": {
    "kh": [
      0.15
    ],
    "kv": 0.075,
    "methods": [
      "mononobe_okabe",
      "seed_whitman"
    ]
  }
}
```

| Magnitud | Publicado | Calculado | Diferencia | Tolerancia |
|---|---:|---:|---:|---:|
| `K_A` (`2·P_A/(γH²)`, derivado) | 0,256 | 0,2564 | 0,17 % | 0,5 % |
| `P_A` (`seismic.static_thrust`), kN/m | 55,3 | 55,3 | 0,08 % | 0,5 % |
| `K_AE` (`seismic.rows.0.kae`) | 0,362 | 0,362 | 0,09 % | 0,5 % |
| `P_AE` (`seismic.rows.0.pae`), kN/m | 72,3 | 72,3 | 0,05 % | 0,5 % |
| `ΔP_AE` (`seismic.rows.0.delta_pae`), kN/m | 17 | 17,0 | 0,05 % | 2 % |
| `h` (`seismic.rows.0.resultant_height`), m | 1,98 | 1,98 | 0,01 % | 1 % |
| `M_volc` (`seismic.rows.0.overturning_moment`), kN·m/m | 137 | 137,0 | 0,03 % | 1 % |

`K_A` no es una salida del tipo `earth_thrust`: se deriva de `P_A` con EM-5 (`P_A = ½K_A·γ·H²`), y por eso no lleva
marcador. El `ΔP_AE` calculado, 16,99, se redondea a 17,0 en la tabla.

### 7.2 Das: tablestaca en voladizo en arena (`cantilever_sheet_pile`)

Retenido de 5 m con agua a 2 m de profundidad, `γ = 15,9`, `γ_sat = 19,33`, `φ′ = 32°`, Rankine, `FS_p = 1`.

<!-- ogw-ejemplo nombre=das-tablestaca cifras=sheet_pile.ka:0.307,sheet_pile.kp_design:3.25,sheet_pile.sigma1:9.77,sheet_pile.sigma2:18.55,sheet_pile.l3:0.66,sheet_pile.p:58.38,sheet_pile.zbar:2.23,sheet_pile.sigma5:214.99,sheet_pile.a1:7.66,sheet_pile.a2:16.64,sheet_pile.a3:151.33,sheet_pile.a4:230.63,sheet_pile.l4:4.74,sheet_pile.embedment:5.40,sheet_pile.z_prime:2.04,sheet_pile.max_moment:209.58 publicados=sheet_pile.ka:0.307:0.002,sheet_pile.kp_design:3.25:0.002,sheet_pile.sigma1:9.763:0.002,sheet_pile.sigma2:18.53:0.002,sheet_pile.l3:0.66:0.01,sheet_pile.p:58.32:0.005,sheet_pile.zbar:2.23:0.005,sheet_pile.sigma5:214.66:0.005,sheet_pile.a1:7.66:0.005,sheet_pile.a2:16.65:0.005,sheet_pile.a3:151.93:0.01,sheet_pile.a4:230.72:0.01,sheet_pile.l4:4.8:0.015,sheet_pile.embedment:5.46:0.015,sheet_pile.z_prime:2.04:0.005,sheet_pile.max_moment:209.39:0.005 -->
```json
{
  "format": "opengeoslide-wall",
  "version": "0.2",
  "meta": {
    "id": "das-tablestaca-en-arena",
    "title": "Das, tablestaca en voladizo en suelo granular"
  },
  "units": "SI",
  "wall": {
    "type": "cantilever_sheet_pile",
    "retained_height": 5.0
  },
  "ground": {
    "soil": {
      "unit_weight": 15.9,
      "unit_weight_sat": 19.33,
      "friction_angle": 32.0,
      "cohesion": 0.0
    },
    "water": {
      "depth": 2.0,
      "unit_weight": 9.81
    }
  },
  "design": {
    "theory": "rankine",
    "passive_factor_of_safety": 1.0,
    "embedment_increase": 0.0
  }
}
```

| Magnitud (`sheet_pile.*`) | Publicado | Calculado | Diferencia | Tolerancia |
|---|---:|---:|---:|---:|
| `Ka` (`ka`) | 0,307 | 0,3073 | 0,08 % | 0,2 % |
| `Kp` (`kp_design`) | 3,25 | 3,2546 | 0,14 % | 0,2 % |
| `σ′₁` (`sigma1`), kPa | 9,763 | 9,771 | 0,08 % | 0,2 % |
| `σ′₂` (`sigma2`), kPa | 18,53 | 18,546 | 0,09 % | 0,2 % |
| `L₃` (`l3`), m | 0,66 | 0,661 | 0,15 % | 1 % |
| `P` (`p`), kN/m | 58,32 | 58,376 | 0,10 % | 0,5 % |
| `z̄` (`zbar`), m | 2,23 | 2,230 | 0,01 % | 0,5 % |
| `σ′₅` (`sigma5`), kPa | 214,66 | 214,99 | 0,16 % | 0,5 % |
| `A₁` (`a1`) | 7,66 | 7,662 | 0,03 % | 0,5 % |
| `A₂` (`a2`) | 16,65 | 16,644 | 0,04 % | 0,5 % |
| `A₃` (`a3`) | 151,93 | 151,33 | 0,40 % | 1 % |
| `A₄` (`a4`) | 230,72 | 230,63 | 0,04 % | 1 % |
| `L₄` (`l4`), m | 4,8 | 4,742 | 1,21 % | 1,5 % |
| `D` (`embedment`), m | 5,46 | 5,403 | 1,05 % | 1,5 % |
| `z′` (`z_prime`), m | 2,04 | 2,040 | 0,01 % | 0,5 % |
| `M_máx` (`max_moment`), kN·m/m | 209,39 | 209,58 | 0,09 % | 0,5 % |

El libro redondea `L₄` a 4,8 m por tanteo; la raíz de la cuártica publicada (TV-6) es 4,747 m, y `L₄` calculado
(4,742 m) está a 0,11 % de ella (prueba `das_l4_against_the_published_quartic_root`). Las cifras publicadas se leyeron de
una transcripción del ejemplo; el número del ejemplo en la edición citada está por confirmar.

### 7.3 Craig, *Soil Mechanics*, 7.ª ed., ejemplo 6.4 (a): muro en voladizo con sobrecarga (`cantilever_retaining`)

Vástago de 5,00 × 0,30 m, losa de 0,40 m, puntera 0,95 m, talón 1,75 m, `γ_c = 23,5`; relleno 17 kN/m³ y 36°;
sobrecarga 10 kPa; `δ_b = 27°` (`r = 0,75` en la base y en la pared); pasivo nulo; Rankine.

<!-- ogw-ejemplo nombre=craig-6-4 cifras=stability.cases.0.normal:212.2,stability.cases.0.resisting_moment:397.17,stability.cases.0.active_h:64.35,stability.cases.0.active_h+stability.cases.0.surcharge_h:78.37,stability.cases.0.overturning_moment:153.68,stability.cases.0.surcharge_h:14.02,stability.cases.0.fs_overturning:2.5844,stability.cases.0.fs_sliding:1.3797 publicados=stability.cases.0.normal:212.3:0.002,stability.cases.0.resisting_moment:397.3:0.002,stability.cases.0.active_h:64.4:0.005,stability.cases.0.active_h+stability.cases.0.surcharge_h:78.4:0.005,stability.cases.0.overturning_moment:153.8:0.005,stability.cases.0.surcharge_h:14.0:0.01,stability.cases.0.fs_overturning:2.58:0.01,stability.cases.0.fs_sliding:1.38:0.01 -->
```json
{
  "format": "opengeoslide-wall",
  "version": "0.2",
  "meta": {
    "id": "craig-6-4",
    "title": "Craig, Soil Mechanics, ejemplo 6.4 (a)"
  },
  "units": "SI",
  "wall": {
    "type": "cantilever_retaining",
    "unit_weight": 23.5,
    "stem": {
      "height": 5.0,
      "thickness": 0.3
    },
    "base": {
      "thickness": 0.4,
      "toe": 0.95,
      "heel": 1.75
    }
  },
  "ground": {
    "backfill": {
      "unit_weight": 17.0,
      "friction_angle": 36.0,
      "cohesion": 0.0
    },
    "foundation": {
      "unit_weight": 17.0,
      "friction_angle": 36.0,
      "cohesion": 0.0
    },
    "front_cover": 0.0,
    "surcharge": 10.0,
    "water": "none"
  },
  "interface": {
    "wall_friction_ratio": 0.75,
    "base_friction_ratio": 0.75,
    "base_adhesion": 0.0
  },
  "stability": {
    "theories": [
      "rankine"
    ]
  }
}
```

| Magnitud (`stability.cases.0.*`) | Publicado | Calculado | Diferencia | Tolerancia |
|---|---:|---:|---:|---:|
| `V` (`normal`), kN/m | 212,3 | 212,2 | 0,05 % | 0,2 % |
| `M_V` (`resisting_moment`), kN·m/m | 397,3 | 397,17 | 0,03 % | 0,2 % |
| `P_A` (`active_h`), kN/m | 64,4 | 64,35 | 0,08 % | 0,5 % |
| `H` (`active_h + surcharge_h`), kN/m | 78,4 | 78,37 | 0,04 % | 0,5 % |
| `M_H` (`overturning_moment`), kN·m/m | 153,8 | 153,68 | 0,08 % | 0,5 % |
| `P_q` (`surcharge_h`), kN/m | 14,0 | 14,02 | 0,14 % | 1 % |
| `FS` al volcamiento (`fs_overturning`) | 2,58 | 2,5844 | 0,17 % | 1 % |
| `FS` al deslizamiento (`fs_sliding`) | 1,38 | 1,3797 | 0,02 % | 1 % |

La fila `H` es la suma de `active_h` y `surcharge_h`, que el informe trae por separado. El ejemplo no tiene pasivo,
así que `fs_sliding` y `fs_sliding_without_passive` coinciden.

### 7.4 Avisos y errores, validados sobre los ejemplos

Cada fila es un fragmento (`ogw-fragmento`) que el validador corre sobre el ejemplo indicado. Con `esperado=ok`
comprueba el aviso; con `esperado=error:…` comprueba el mensaje de `ogs wall`; con `esquema=` comprueba lo que dice
el esquema.

Avisos:

<!-- ogw-fragmento base=craig-6-4 ruta=seismic esperado=ok avisos=surcharge_not_in_seismic esquema=acepta -->
```json
{
  "kh": [0.1],
  "methods": ["mononobe_okabe"]
}
```

<!-- ogw-fragmento base=craig-6-4 ruta=stability.theories esperado=ok avisos=coulomb_passive_with_wall_friction esquema=acepta -->
```json
["rankine", "coulomb"]
```

<!-- ogw-fragmento base=kramer-11-1 ruta=seismic.kh esperado=ok avisos=mononobe_okabe_no_solution esquema=acepta -->
```json
[0.65]
```

<!-- ogw-fragmento base=kramer-11-1 ruta=seismic.kh esperado=ok avisos=seismic_near_limit esquema=acepta -->
```json
[0.5]
```

<!-- ogw-fragmento base=craig-6-4 ruta=stability esperado=ok avisos=base_contact_lost esquema=acepta -->
```json
{"theories": ["coulomb"], "passive": {"depth": 5.0}}
```

Con un pasivo de Coulomb de 5 m sobre el ejemplo de Craig, la subpresión del pasivo supera el peso: `N` es negativo y
`fs_sliding` va `null`.

<!-- ogw-fragmento base=kramer-11-1 ruta=seismic esperado=ok avisos=kramer_resultant_convention esquema=acepta -->
```json
{"kh": [0.0], "kv": 0.3, "methods": ["mononobe_okabe", "seed_whitman"]}
```

<!-- ogw-fragmento base=kramer-11-1 ruta=seismic esperado=ok avisos=kramer_resultant_convention,seismic_resultant_outside_wall esquema=acepta -->
```json
{"kh": [0.0], "kv": 0.6, "methods": ["mononobe_okabe"]}
```

Errores:

<!-- ogw-fragmento base=craig-6-4 ruta=interface.wall_friction esperado=error:indique~exactamente~uno~de~wall_friction_ratio~y~wall_friction esquema=rechaza -->
```json
27.0
```

<!-- ogw-fragmento base=craig-6-4 ruta=version esperado=error:pide~"version":~"0.2" esquema=rechaza -->
```json
"0.1"
```

<!-- ogw-fragmento base=craig-6-4 ruta=ground.backfill.cohesion esperado=error:solo~se~admite~0 esquema=rechaza -->
```json
5.0
```

<!-- ogw-fragmento base=craig-6-4 ruta=wall.key esperado=error:la~llave~debe~quedar~bajo~la~losa esquema=acepta -->
```json
{
  "depth": 0.4,
  "width": 0.4,
  "offset": 2.8
}
```

<!-- ogw-fragmento base=craig-6-4 ruta=stability.theories esperado=error:indique~una~o~dos~teorías esquema=rechaza -->
```json
["rankine", "rankine"]
```

<!-- ogw-fragmento base=kramer-11-1 ruta=seismic.kv esperado=error:debe~estar~entre esquema=rechaza -->
```json
1.0
```

<!-- ogw-fragmento base=kramer-11-1 ruta=seismic.kh esperado=error:from~debe~ser~menor~o~igual~que~to esquema=acepta -->
```json
{
  "from": 0.8,
  "to": 0.5,
  "step": 0.05
}
```

<!-- ogw-fragmento base=craig-6-4 ruta=wall esperado=error:InvalidDocument:~wall:~el~documento~no~coincide~con~el~esquema:~invalid~type:~integer esquema=rechaza -->
```json
5
```

<!-- ogw-fragmento base=kramer-11-1 ruta=wall esperado=error:InvalidDocument:~wall:~el~documento~no~coincide~con~el~esquema:~invalid~type:~string esquema=rechaza -->
```json
"x"
```

<!-- ogw-fragmento base=das-tablestaca ruta=design.theory esperado=error:el~documento~no~coincide esquema=rechaza -->
```json
"coulomb"
```

<!-- ogw-fragmento base=das-tablestaca ruta=design.passive_factor_of_safety esperado=error:no~supera~K_A esquema=acepta -->
```json
11.0
```

### 7.5 Otros dos ejemplos de la literatura, solo como tabla

No se incluyen como documentos del repositorio; sus datos están en el fixture público del oráculo de la Parte 2
(`crates/ogs-wall/tests/data/`) y sus pruebas los comparan con `ogs wall`.

- **BS 8110, ejemplo 3.16 (fuente secundaria)**: relleno 19 kN/m³ y 30°; vástago 5,0 × 0,4; losa 4,0 × 0,4; puntera 0,7;
  talón 2,9; `μ = 0,4` en la base y la pared (`δ = atan 0,4 = 21,80°`). Publicado: deslizamiento 1,56 (1 %), volcamiento
  4,94 (1 %; el texto redondea a 4,9).
- **ASDIP, *Cantilever Stability Example* 2.0 (manual de software, en unidades de EE. UU.)**: convertido a SI con 1 ft =
  0,3048 m y 1 pcf = 0,157087464 kN/m³. Publicado: volcamiento 4,4 (1 %) y deslizamiento 1,58 (1 %).

| Caso | Magnitud | Publicado | Calculado | Diferencia | Tolerancia |
|---|---|---:|---:|---:|---:|
| BS 8110, 3.16 | FS al deslizamiento | 1,56 | 1,5677 | 0,49 % | 1 % |
| BS 8110, 3.16 | FS al volcamiento | 4,94 | 4,9486 | 0,18 % | 1 % |
| ASDIP, 2.0 | FS al volcamiento | 4,4 | 4,3930 | 0,16 % | 1 % |
| ASDIP, 2.0 | FS al deslizamiento | 1,58 | 1,5844 | 0,28 % | 1 % |

## 8. Verificación

El fixture público de la Parte 2, `crates/ogs-wall/tests/data/oraculo_mb2.json`, lo genera
`verification/wall/oraculo_t1.py` (el oráculo público, con las extensiones D14 y D15). Sus bloques publicados y de
regresión son los de la salida pública del oráculo de referencia, comparados bloque a bloque. Los números de esta
sección están en las tablas de §7 y en las pruebas indicadas.

### 8.1 Publicados

| ID | Fuente | Qué se compara | Estado |
|---|---|---|---|
| O6 | Kramer (1996), ejemplo 11.1 | `K_A`, `P_A`, `K_AE`, `P_AE`, `ΔP_AE`, altura y momento (§7.1), tolerancias de la guía | Cumple. Tabla de §7.1 (validada) |
| O7 | Das, *Principles of Foundation Engineering*, tablestaca en voladizo en arena (ejemplo 9.1 de la 7.ª ed.) | Las 16 magnitudes de la tabla de §7.2 con sus tolerancias; `L₄` frente a la raíz de la cuártica (4,747 m) | Cumple. Cifras leídas de una transcripción del ejemplo; el número del ejemplo en el libro está por confirmar |
| O12 | Craig, *Soil Mechanics*, 7.ª ed., ejemplo 6.4 (a), pp. 189-190 | `V`, `M_V`, `P_A`, `H`, `M_H`, `P_q`, FS al volcamiento y al deslizamiento (§7.3) | Cumple. FS 2,58 y 1,38 en 1 % |
| O13 | «Design of reinforced concrete elements to BS 8110», ejemplo 3.16 (fuente secundaria; autor y título exacto por confirmar) | FS al deslizamiento 1,56 y al volcamiento 4,94 (§7.5) | Cumple |
| O14 | ASDIP, *Cantilever Stability Example* 2.0 (manual de software) | FS al volcamiento 4,4 y al deslizamiento 1,58 (§7.5) | Cumple |

### 8.2 Regresión entre implementaciones y propiedades

- **O10, regresión S2 y S3**: los casos sintéticos `sintetico_s2_muro`, `sintetico_s3_tablestaca` y
  `sintetico_s3_seco` se comparan con el oráculo Python con tolerancia `1e-9`: pesos y momentos de S2; los tres casos
  de S2 (Rankine, estados correspondientes y cuña sin adhesión) en cada magnitud; la adhesión y el `k_h,lím`; el barrido
  de `k_h` con sus filas sin solución; la tablestaca con `FS_p` 1 y 1,5, con su `L₃`, `P`, `L₄`, `D`, `L₅` y `M_máx`.
  Pruebas: `tests/mb2_retaining.rs`, `tests/mb2_seismic.rs` y `tests/mb2_sheet_pile.rs`.
- **O11, propiedades**: Coulomb con `δ = 0` y Mononobe-Okabe con `k_h = 0` dan los límites de Rankine y de Coulomb; `K_AE`
  crece con `k_h`; la cuña con la adhesión de MV-4a reproduce MV-4a; con `c′₂ = 0` MV-4a y MV-4b coinciden; el pasivo
  con `D_p = 0` es nulo; reducir `ρ` baja el FS al deslizamiento y no el de volcamiento; reducir `FS_p` alarga la
  tablestaca; los residuos de TV-9 son nulos. Pruebas: `tests/mb2_earth.rs`, `tests/mb2_retaining.rs`,
  `tests/mb2_sheet_pile.rs`.
- **Casos de contacto, dominio y avisos**: `tests/mb_e16.rs` (contacto bajo la base y CSV), `tests/mb_e16_pasivo.rs`
  (dominio de Coulomb), `tests/mb_e16_tablestaca.rs` (TV-6 y equilibrio), `tests/mb_e16_sismo.rs` (convención de Kramer y
  resultante fuera del muro) y `tests/mb_e16_aviso.rs` (aviso estructural del muro berlinés).
- **Coherencia de tipos**: `tests/mb2_types.rs` lee los ocho documentos 0.2 y el muro berlinés con `"version": "0.2"`
  (el informe es el de la 0.1 salvo `document_version`), y comprueba cada regla de §2 con su `path` y su mensaje.

### 8.3 Contraste con el motor LEM (O8)

El motor de equilibrio límite (`ogs-core`) calcula el empuje por otro camino. Con Janbu simplificado sobre cuñas planas desde el pie, para cada `k_h` busca el
ángulo de plano y, en cada plano, la fuerza sobre el muro que da `FS = 1` (bisección); el empuje es el máximo de esas
fuerzas. La prueba `crates/ogs-wall/tests/mb2_lem_crosscheck.rs` compara ese valor con `P_AE` de
EM-4 para el caso sintético S2 con `k_h` = 0; 0,2; 0,4 y 0,6, y con `P_A` de Rankine y de Coulomb sin `k_v`. La
tolerancia es 0,1 %. Es una prueba de la suite por omisión (`ogs-core` es solo una `dev-dependency`): corre en 0,5 s
en release.

Resultado medido con `cargo test -p ogs-wall --release --test mb2_lem_crosscheck -- --nocapture`:

| `k_h` | `P_AE` con el motor LEM (kN/m) | `P_AE` de EM-4 (kN/m) | Diferencia | Ángulo del plano |
|---:|---:|---:|---:|---:|
| 0,0 | 38,5739259720 | 38,5739255074 | +0,000001 % | 58,36° |
| 0,2 | 61,7233562469 | 61,7233560347 | +0,000000 % | 46,77° |
| 0,4 | 103,1339416504 | 103,1339411741 | +0,000000 % | 31,31° |
| 0,6 | 213,4495363235 | 213,4495365832 | −0,000000 % | 9,87° |

Además, Rankine (`δ = 0`, `k_h = 0`): 45,1481599808 kN/m frente a 45,1481591043 (+0,000002 %), con el plano a 62,00°;
Coulomb estático sin `k_v`: 40,6041326523 frente a 40,6041321130 (+0,000001 %). La diferencia mayor es de 4,8·10⁻⁷ kN/m,
muy por debajo de la tolerancia. El caso de S2 usa `φ′` = 34°, `δ_a = 2φ′/3` y `k_v` = 0,05.

### 8.4 Regresión privada

Hay además una regresión contra una segunda implementación, fuera del repositorio. Este documento y los archivos
versionados no contienen sus datos ni su nombre.

### 8.5 Sin oráculo publicado

- **El pasivo de Coulomb con cohesión (MV-4a frente a MV-4b): no hay un ejemplo publicado.** Ni la diferencia entre los
  dos casos ni cuál es más conservador se han contrastado con una fuente. El informe trae los dos (D10).
- **MV-4a frente a MV-4b publicado: no existe.** Las dos variantes solo se comparan entre sí (propiedades de §8.2).

### 8.6 Cómo se comprueba

```text
cargo build --release -p ogs-cli
OGS_BIN=target/release/ogs env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project \\
    --with jsonschema --with pytest python -m pytest -q -p no:cacheprovider verification/tools/test_schema_wall.py
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with jsonschema \\
    python docs/tools/validar_ejemplos_muro.py --ogs target/release/ogs
cargo test -p ogs-wall --release --test mb2_types --test mb2_retaining --test mb2_seismic --test mb2_sheet_pile
cargo test -p ogs-wall --release --test mb_e16 --test mb_e16_pasivo --test mb_e16_tablestaca --test mb_e16_sismo --test mb_e16_aviso
```

`test_schema_wall.py` prueba que el esquema 0.2 acepta los ocho documentos 0.2 y los de la 0.1, rechaza los inválidos
de `tests/mb2_types.rs` (y los del muro berlinés) y acepta los que solo valida el motor. El validador comprueba los
ejemplos y los fragmentos de este documento y de [`muro-anclado.md`](muro-anclado.md).
