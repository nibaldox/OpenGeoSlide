# Contrato del bloque M1: resistencia de roca y discontinuidades (formato v0.8)

Contrato normativo de `docs/m1/PLAN_M1.md`. Lo escribió el coordinador el 2026-11-28, después de la exploración X38 a
X42 (`docs/m1/exploracion/`). Las enmiendas van como **E18x**, al final de este archivo. Lo que no cambia aquí sigue
vigente desde `00_CONTRATOS.md` hasta `06_CONTRATOS_CM.md`. En particular, siguen F3.6 (Bishop no se ofrece en
polilíneas), F3.9 (versión mínima al guardar), F6.6 (el lazo exterior de resistencia), F6.8 (Hoek-Brown) y F7.4 (la
guarda de tracción de la búsqueda global).

**Partes abiertas.** X43 (SLOPE/W) y X44 (falla plana de Hoek y Bray) siguen corriendo. Lo que dependa de ellas está
marcado **«(abierto: X43)»** o **«(abierto: X44)»** y lo cierra una enmienda E18 antes de la ola M1-1. Nada de M1-0
depende de ellas.

## F8.0 Qué se decidió y por qué

- **Cinco capacidades, todas de resistencia de la base.**
  1. Dos materiales nuevos: `barton_bandis` y `shear_normal` (curva τ–σ′n del usuario).
  2. Una moduladora `anisotropy` que depende de la inclinación de la base.
  3. Familias de juntas `joints`, con ventana A/B, sobre una roca Mohr-Coulomb o Hoek-Brown.
  4. Un juego `residual` y el estado de resistencia del análisis, pico o residual.
  5. El lazo de σ′n de Hoek-Brown se generaliza a todas las leyes no lineales.

  Los métodos no cambian: reciben `(c, tanφ)` por dovela, como hoy.
- **Dos marcos de ángulo, cada uno con su razón** (esto cierra D3 del plan):
  - **Juntas, en el marco del modelo.** El buzamiento de una junta es un dato geológico de la sección y no depende de
    hacia dónde desliza el talud. Así lo hacen Slide2 *Anisotropic Linear* (el ángulo medido desde la horizontal) y
    SLOPE/W *Compound Strength* (buzamiento positivo y rumbo «a la derecha» o «a la izquierda»; X42 §2.1). En el
    espejo de un modelo, el rumbo de la junta se refleja con él.
  - **Moduladora, en el marco del deslizamiento.** α es positiva donde la base baja en el sentido del deslizamiento
    (el escarpe) y negativa al pie. Es la α del motor, «positiva = impulsora» (`slicer.rs:22`, `:701-704`, `:726`), y
    la misma convención de cSlope (`material_models.rs:359-360`) y de SLOPE/W *Anisotropic function*. En el espejo de
    un modelo, la moduladora **no** se refleja: X38 §3.4 midió 1,883898 con el espejo y 1,376301 si se refleja la
    función.

  La «corrección a D3» de X38 vale para la moduladora. Para las juntas sigue D3 del plan.
- **La transición de una junta es la de Slide2 *Anisotropic Linear*:**
  - si δ ≤ A, la resistencia de la junta;
  - si δ ≥ B, la de la roca;
  - entre A y B, una interpolación lineal de la resistencia;
  - si A = B, un escalón.

  Para dos leyes lineales, interpolar la resistencia es interpolar c y tan φ, que es la regla que cita X38 de Slide2
  («the cohesion and the tangent of the friction angle»). Se descarta el escalón fijo que proponía X41.
- **La moduladora multiplica c y el ángulo φ en grados, no tan φ.** Es la regla de cSlope (`strength.rs:523-535`) y de
  SLOPE/W (X38 §2: c = 20·1,192 y φ = 30·1,192). Así el oráculo sirve sin conversión (D-X41-4).
- **Las leyes nuevas de σ′n usan el lazo y el σ′n de Hoek-Brown**: la primera pasada `(W/b)·cos²α − u` y después
  `N′/ℓ`. SHANSEP y el contacto no cambian (D-X41-1).
- **Las caras entre dovelas, la profundidad automática de la grieta, el ranking ρ de la búsqueda global y los pilotes
  usan la ley de la matriz,** sin juntas ni moduladora (D-X41-3). Es una limitación documentada (F8.12).
- **Sin sentido explícito obligatorio.** X42 proponía exigirlo con juntas. No hace falta: la junta está en el marco del
  modelo y no depende del sentido.
- **Se posponen:**
  - Power Curve, la escala JRCn y JCSn, y el spline de la curva;
  - la regla «peor caso» entre varias juntas (abierto: X43);
  - SMALM;
  - juntas sobre `undrained`, `shansep`, `barton_bandis` o `shear_normal`;
  - moduladora sobre `hoek_brown`, `barton_bandis` o `shear_normal`;
  - la residual de `undrained`, `hoek_brown`, `shansep` y `shear_normal`.

  Cada uno va a `docs/limitaciones.md` con su motivo.

## F8.1 Versión y compatibilidad

- **Versiones.** El motor acepta `"version"` de `"0.1"` a `"0.8"`. El mensaje de una versión desconocida enumera las
  ocho. Toda puerta anterior que exige `"0.3"` … `"0.7"` acepta también `"0.8"`; X41 §5.3 lista los `contains` de
  `loads.rs`.
- **Campos que exigen `"0.8"**, en este orden, en la función nueva `first_v08_field` de `loads.rs`, con el estilo de
  `first_v06_field`:
  1. por material, en el orden de la lista: `materials[i].model = "barton_bandis"` o `"shear_normal"`;
  2. después, en cualquier material, los campos `phi_r`, `jrc`, `jcs`, `strength_curve`, `anisotropy`, `joints` y
     `residual`, en ese orden (`materials[i].<campo>`);
  3. `analysis.strength_state`.

  Con una versión menor, el error es `InvalidModel: <campo> requiere version "0.8"`. Un `null` cuenta como ausente.
- **Versión mínima al guardar** (F3.9): la web guarda `"0.8"` solo si existe alguno de esos campos. La regla vive en una
  sola tabla «campo → versión» por lenguaje, con la misma lista y el mismo orden en Rust, en TypeScript y en
  `test_schema.py`.
- **Identidad.** Un modelo sin campos v0.8 da la **misma salida, byte a byte**, que la v0.6.0, con la versión del motor
  normalizada. Vale también con su `"version"` cambiada a `"0.8"` (variante `@0.8`): la base corre con la versión
  original, porque rechaza «0.8». El gate cuenta 0 diferencias **sin agregar entradas** a `identity_exceptions.json`.
- **Esquema:** `schema/ogs-0.8.schema.json`, una copia completa del 0.7 con los cambios. Acepta de 0.1 a 0.8 y rechaza
  lo mismo que el motor, con la puerta de versión en `allOf`/`if`/`then`.

## F8.2 Material `barton_bandis`

```json
{ "id": "estrat", "name": "Estratificación", "model": "barton_bandis", "unit_weight": 26.0,
  "phi_r": 28.0, "jrc": 8.0, "jcs": 50000.0 }
```

- **Requeridos:**
  - `unit_weight`;
  - `phi_r`: el ángulo de fricción residual φr en grados (Slide2 usa φr desde la 5.013, X39 S5), finito, en `(0, 70)`;
  - `jrc`: finito, en `[0, 20]`;
  - `jcs`: en la unidad de esfuerzo del modelo, finito y `> 0`.
- **Opcionales:** `unit_weight_sat` y `ru`.
- **Prohibidos**, con el mensaje de F3.2, todos los demás campos de resistencia (`cohesion`, `friction_angle`,
  `undrained_*`, `strength_*`, `ucs`, `gsi`, `mi`, `disturbance`, `shansep`, `strength_curve`, `anisotropy`, `joints`
  y `residual`). `phi_r`, `jrc` y `jcs` quedan prohibidos en los demás modelos de material.
- **Ley** (Barton y Choubey 1977; Hoek, cap. 4, eqs. 1 y 2; X39 §1), con σ = σ′n:
  - σ ≤ 0: τ = 0, porque la resistencia a la tracción es nula (Slide2: «The peak and residual tensile strengths are zero
    for this model»);
  - θ = φr + JRC·log10(JCS/σ) si σ < JCS, y θ = φr si σ ≥ JCS, porque el término de rugosidad no es negativo (SLOPE/W:
    «cannot be negative»);
  - θ = min(θ, 70°), el tope de Slide2 5.013 y de Hoek; no es parámetro;
  - τ = σ·tan θ.
- **Tangente** en σ > 0:
  - con el tope activo o con σ ≥ JCS: (c, tanφ) = (0, tan θ);
  - si no, s = tan θ − sec²θ·JRC·π/(180·ln 10), la derivada que X39 §1 comprobó contra la numérica. Si s ≤ 0,
    (τ, 0). Si no, (τ − σ·s, s).
- **σ ≤ 0:** (0, 0).

## F8.3 Material `shear_normal`

```json
{ "id": "arcilla", "name": "Arcilla", "model": "shear_normal", "unit_weight": 20.0, "ru": 0.3,
  "strength_curve": [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]] }
```

- **Requeridos:**
  - `unit_weight`;
  - `strength_curve`: de 2 a 100 pares `[σ′n, τ]` en la unidad de esfuerzo del modelo, finitos, con σ′n ≥ 0
    **estrictamente creciente** y τ ≥ 0. No se exige convexidad ni monotonía de τ: así lo validan cSlope
    (`validation.rs:327-345`) y Slide2 9.021.
- **Opcionales:** `unit_weight_sat` y `ru`. **Prohibidos:** los demás campos de resistencia, también `anisotropy`,
  `joints` y `residual` (F8.7). `strength_curve` queda prohibido en los demás modelos de material.
- **Interpolación:** lineal por tramos. Fuera del rango se extiende el primer o el último tramo, como en cSlope
  (`shear_normal_at`). El valor de τ se recorta a ≥ 0.
- **Tangente** en σ = σ′n > 0, con la regla de cSlope (`strength.rs:586-650`):
  - el tramo k es el primero cuyo extremo derecho es ≥ σ (en un punto de quiebre vale el tramo de la izquierda), o el
    primero o el último fuera del rango;
  - τ = max(0, τ_k−1 + (σ − σ_k−1)·m), donde m es la pendiente del tramo;
  - si m ≤ 0: (τ, 0);
  - si c = τ − σ·m ≥ 0: (c, m);
  - si no, la secante por el origen: (0, τ/σ).
- **σ ≤ 0:** (max(0, τ(0)), 0), con τ(0) del primer tramo. Es más conservador que cSlope, que en tracción deja c > 0
  (X39 §6). La diferencia se documenta.
- **Nota** `shear_normal_extrapolated` (F8.10): alguna dovela termina con σ′n mayor que el último punto de su curva.

## F8.4 Moduladora `anisotropy`

```json
{ "id": "lutita", "model": "mohr_coulomb", "unit_weight": 24, "cohesion": 40, "friction_angle": 32,
  "anisotropy": [[-90, 1.0], [10, 1.0], [25, 0.6], [45, 0.6], [60, 1.0], [90, 1.0]] }
```

- **Dónde:** en `mohr_coulomb`, `undrained` y `shansep`. En los demás modelos está prohibida.
- **Forma:** de 2 a 50 pares `[α°, f]`, finitos, con α en `[−90, 90]` **estrictamente creciente** y f ≥ 0.
- **α** es la inclinación de la base en el marco del deslizamiento (F8.0), en grados: la `alpha` de la dovela,
  convertida a grados.
- **f(α):** interpolación lineal y valor constante fuera de los extremos, como en cSlope
  (`strength.rs:757-783`).
- **Efecto** (el valor de pico o el residual, según F8.6):
  - `mohr_coulomb`: c′ = c·f y φ′ = min(φ·f, 89,9°), con φ en grados **del dato**, no `atan(tan_phi)`;
  - `undrained`: Su(y)·f, después del tope `strength_limit` (el orden de cSlope, `strength.rs:496-520`);
  - `shansep`: Su·f, multiplicado en `shansep::apply` y en el contacto.
- **Sin `anisotropy`, ningún cálculo multiplica por 1:** el camino es el de hoy, bit a bit.

## F8.5 Juntas `joints`

```json
{ "id": "roca", "model": "hoek_brown", "unit_weight": 26, "ucs": 60000, "gsi": 55, "mi": 12, "disturbance": 0.7,
  "joints": [
    { "dip": 35, "dip_direction": "right", "a": 10, "b": 20,
      "strength": { "model": "barton_bandis", "phi_r": 26, "jrc": 6, "jcs": 40000 } },
    { "dip": 70, "dip_direction": "left", "a": 5, "b": 5,
      "strength": { "model": "mohr_coulomb", "cohesion": 0, "friction_angle": 30,
                    "residual": { "cohesion": 0, "friction_angle": 24 } } } ] }
```

- **Dónde:** en `mohr_coulomb` y `hoek_brown`, que son la roca o la matriz. En los demás modelos están prohibidas.
- **Una lista de 1 a 4 familias.** Cada una tiene:
  - `dip`: el buzamiento aparente en la sección, en grados, finito, en `[0, 90]`;
  - `dip_direction`: `"right"` (baja hacia +x) o `"left"` (baja hacia −x). Es obligatorio, también con dip 0 o 90;
  - `a` y `b`: grados, finitos, con `0 ≤ a ≤ b ≤ 90`;
  - `strength`: un objeto con `model`. Puede ser:
    - `"mohr_coulomb"`, con `cohesion` y `friction_angle` y un `residual` opcional;
    - `"barton_bandis"`, con `phi_r`, `jrc` y `jcs`;
    - `"shear_normal"`, con `strength_curve`.

    Rangos y prohibiciones como en F3.2, F8.2, F8.3 y F8.6. Sin campos de peso ni de agua: la junta solo cambia la
    resistencia de la base.
- **Geometría.** La recta de la junta tiene, en el marco del modelo, el ángulo β = −dip si `right` y β = +dip si `left`
  (sentido antihorario desde +x). La base de la dovela tiene θb = atan((y_der − y_izq)/ancho). El ángulo agudo entre las
  dos rectas es δ = |θb − β|, y si δ > 90°, δ = 180° − δ.
- **Selección:** gobierna la familia de menor δ; en un empate, la de menor índice. Es la regla *Closest* de Slide2
  *Generalized Anisotropic* (X38 §1). La regla «peor caso» sigue abierta (abierto: X43).
- **Peso de la roca:** t = 0 si δ ≤ a; t = 1 si δ ≥ b; t = (δ − a)/(b − a) en el medio.
- **Resistencia de la base:**
  - t = 1: la de la matriz, con el camino de hoy;
  - t = 0: la de la junta;
  - si no, τ(σ) = (1 − t)·τ_junta(σ) + t·τ_matriz(σ), y la tangente es la combinación de las dos tangentes con los
    mismos pesos.

  Con dos leyes lineales, el resultado es una resistencia fija, (c, tanφ) = ((1−t)·c_j + t·c_m,
  (1−t)·tanφ_j + t·tanφ_m), sin lazo. Con alguna no lineal (Hoek-Brown en la matriz, o Barton-Bandis o curva en la
  junta), la dovela entra al lazo de F8.8.
- **Sin `joints`,** la resistencia de la base es la de hoy, bit a bit.

## F8.6 Pico y residual

- **`residual`**, `{ "cohesion": c_r, "friction_angle": φ_r }`, con los dos campos requeridos, finitos y en el rango de
  su par de pico, más `c_r ≤ c` y `φ_r ≤ φ`. Va en materiales `mohr_coulomb` y en `strength` de una junta
  `mohr_coulomb`. Prohibido en los demás.
- **`analysis.strength_state`**: `"peak"` o `"residual"`. Ausente es `"peak"`.
- **Con `"residual"`:**
  - todo material `mohr_coulomb` y toda junta `mohr_coulomb` **deben** tener `residual`. Si falta, el error es
    `InvalidModel: materials[i].residual es obligatorio con analysis.strength_state "residual"`, o
    `materials[i].joints[k].strength.residual …` para una junta;
  - se usan c_r y φ_r, también como base de la moduladora;
  - Barton-Bandis, en material o en junta, toma JRC = 0, es decir τ = σ′n·tan φr. Es la residual de RS2 (X39 S13) y de
    Hoek (eq. 2);
  - `undrained`, `hoek_brown`, `shansep` y `shear_normal` conservan su resistencia. Lo dice `docs/limitaciones.md` y lo
    repite la web junto al selector.
- **El cambio se aplica al resolver los materiales** (`resolve_materials`). El resto del motor no sabe del estado.
- **Un `residual` con `"peak"`** se acepta y se guarda sin usarlo, para los escenarios del bloque M3.

## F8.7 Interacciones y rechazos

- `joints` y `anisotropy` no van juntos en un mismo material: `el material '<id>' no admite joints y anisotropy a la
  vez`.
- `anisotropy` solo en `mohr_coulomb`, `undrained` y `shansep`; `joints` solo en `mohr_coulomb` y `hoek_brown`
  (mensaje de F3.2).
- La grieta con material de cresta no lineal (F5 y E16) se trata como hoy se trata Hoek-Brown. `barton_bandis` y
  `shear_normal` entran en el mismo predicado que `hoek_brown` en la web (`validateLocal.ts:1108`) y en el motor.
- Refuerzos, agua, sismo, cargas, búsqueda global y superficie fija: sin reglas nuevas.
- Errores de rango: `InvalidModel`, que nombra el material, la familia si corresponde y el campo, por ejemplo
  `el JRC de la junta 1 del material 'roca' debe estar en [0, 20]`.

## F8.8 Física común: la ley de la base y el lazo

- **La ley de la base** se determina por dovela, con el material de su base, y, una vez hecha la elección de contacto,
  con y, α, θb y el estado de resistencia. Es una de dos:
  - **Fija** `(c, tanφ)`: Mohr-Coulomb y no drenado (con o sin moduladora), y las juntas entre leyes lineales. El slicer
    escribe esos valores;
  - **No lineal**: Hoek-Brown, Barton-Bandis, curva, o una junta con alguna parte no lineal. El slicer escribe (0, 0) y
    el lazo los reemplaza.

  SHANSEP sigue con su propio gancho (`shansep::apply`), que multiplica por f(α) cuando hay moduladora.
- **Contacto** (E16aa, `resolve_contact`): la resistencia de cada candidato es τ de su ley de la base en
  `max(σ − u, 0)`, evaluada con la α y la θb de la dovela:
  - ley fija: c + max(σ − u, 0)·tanφ, la expresión de hoy;
  - no lineal: su τ(σ);
  - SHANSEP: `su_at(…)·f(α)`, y sin moduladora exactamente `su_at(…)`.
- **El lazo** (`strength_loop.rs`) se generaliza sin cambiar su aritmética para Hoek-Brown:
  - entran las dovelas no inertes cuya ley de la base es no lineal;
  - primera pasada con σ′n = max(0, (W/b)·cos²α − u);
  - pasadas con σ′n = N′/ℓ;
  - promedio 0,5 de c y tanφ;
  - convergencia con |F − F_anterior| ≤ 1e-6·|F|, y 50 pasadas como máximo.

  En las dovelas de Hoek-Brown sin juntas se llama a `hoek_brown::tangent` con los mismos argumentos y en el mismo
  orden que hoy.
- **Tangentes:**
  - Hoek-Brown: `hoek_brown::tangent`;
  - Barton-Bandis: F8.2;
  - curva: F8.3;
  - junta mixta: F8.5.
- **Determinismo:** la ley de la base es una función pura de los datos de la dovela. El resultado es el mismo con y
  sin `parallel`.
- **Janbu** clasifica `b₁` con los (c, tanφ) finales por dovela, igual que hoy con Hoek-Brown. Una junta con c = 0
  puede cambiar la clase del bloque (X41 §0); se documenta.

## F8.9 Arquitectura del motor, congelada en M1-0

Las firmas son orientativas. El escritor de M1-0 las fija, las lista en su informe, y la enmienda **E18a** las congela.

- **`model.rs`:**
  - `MaterialModel::{BartonBandis, ShearNormal}`;
  - en `Material`, como `Option` con `skip_serializing_if`: `phi_r`, `jrc`, `jcs`, `strength_curve: Vec<[f64; 2]>`,
    `anisotropy: Vec<[f64; 2]>`, `joints: Vec<JointSpec>` y `residual: ResidualSpec`;
  - `JointSpec { dip, dip_direction: DipDirection, a, b, strength: JointStrength }`;
  - `JointStrength { model: JointModel, cohesion, friction_angle, phi_r, jrc, jcs, strength_curve, residual }`;
  - `ResidualSpec { cohesion, friction_angle }`;
  - `AnalysisSettings.strength_state: Option<StrengthState>`;
  - `FORMAT_VERSION_V08`.

  Todos con `deny_unknown_fields`.
- **`loads.rs`:** las listas de versiones, `first_v08_field`, la puerta y las validaciones de F8.2 a F8.7.
- **`strength.rs`:**
  - `StrengthLaw::{BartonBandis(..), ShearNormal(..)}`;
  - `ResolvedMaterial` con el φ del dato en grados, la moduladora y las juntas resueltas, y con la residual ya
    aplicada;
  - `base_law(m, y, alpha, theta_b) -> BaseLaw { Fixed { c, tan_phi }, Nonlinear(..) }`;
  - `tangent(&Nonlinear, σ) -> (c, tanφ)` y `tau(&Nonlinear, σ) -> τ`;
  - `resolve(m, y)` sigue siendo la ley de la matriz sin moduladora, para las caras, la grieta, ρ y los pilotes. Para
    `barton_bandis` y `shear_normal` devuelve (0, 0), como para Hoek-Brown;
  - `face_tau` gana las ramas de Barton-Bandis y la curva.
- **Módulos nuevos**, con la firma y el stub de M1-0, que llena M1-1:
  - `joints.rs`: la interpolación de la moduladora, δ, la selección, t y la combinación. Stub
    `todo!("M1-E1")`;
  - `nonlinear.rs`: τ y la tangente de Barton-Bandis y de la curva. Stub `todo!("M1-E2")`.

  Un modelo sin campos v0.8 no llega nunca a un stub, así que la identidad se puede medir desde M1-0.
- **`slicer.rs`:** la base (`:791`) y el contacto (`:959-1036`) llaman a `base_law`. Las caras (`:1340-1380`) llaman a
  `face_tau` para las leyes nuevas. Solo lo edita M1-0.
- **`strength_loop.rs`:** generalizado como F8.8, con los avisos de F8.10. Solo lo edita M1-0.
- **`shansep.rs`:** el factor f(α) si hay moduladora. **`global.rs`** (`rho`), **`crack.rs`** y **`reinforcement.rs`**:
  las ramas de las leyes nuevas, con la ley de la matriz. Solo M1-0.
- **`report.rs`:** variantes nuevas de `SliceStrength` (F8.10). Solo M1-0.
- **`lib.rs`:** el orden de los ganchos no cambia. Si M1-0 necesita tocarlo, lo dice en su informe.
- **`crates/ogs-cli`:** `USAGE` («v0.1 a v0.8») y su test. **`crates/ogs-wasm`:** sin cambios esperados; si hacen
  falta, en M1-0.

## F8.10 Salida y códigos

- **`MethodReport.strength`:**
  - `passes`: las pasadas del lazo, se omite si el lazo no corrió (igual que hoy sin Hoek-Brown);
  - `slices`: agrega, en orden de índice:
    - `{ "index", "law": "barton_bandis" | "shear_normal", "normal_stress" }`, en las dovelas de esa ley en la última
      pasada;
    - `{ "index", "law": "joint", "joint": k, "rock_fraction": t, "normal_stress"? }`, en cada dovela cuya base
      gobierna una junta (t < 1). `normal_stress` solo si la dovela pasó por el lazo;
    - `{ "index", "law": "anisotropy", "factor": f }`, en cada dovela con moduladora (Mohr-Coulomb o no drenado);
    - la entrada `shansep` gana un `"factor"` opcional, que se omite sin moduladora;
    - una entrada por dovela: si una junta gobierna la base, va solo la entrada `joint`, aunque la matriz sea
      Hoek-Brown.
- **Códigos nuevos.** Van a la lista E6, a `apps/web/src/engine/warnings.ts` y a `INFORMATIVE_WARNINGS` de
  `acceptance.rs` en M1-0:

  | Código | Tipo | Cuándo |
  |---|---|---|
  | `nonlinear_not_converged` | estado `NotConverged` | el lazo no converge en 50 pasadas y alguna dovela del lazo no es de Hoek-Brown puro. Si todas lo son, sigue `hoek_brown_not_converged`, como hoy |
  | `nonlinear_tension` | nota | en la última pasada, alguna dovela de Barton-Bandis, de curva o de una junta no lineal tiene σ′n ≤ 0; una vez por método |
  | `shear_normal_extrapolated` | nota | en la última pasada, alguna dovela de curva, propia o de junta, tiene σ′n mayor que el último punto de su curva; una vez por método |

- **Textos de la web.** M1-0 los escribe y W-B puede pulirlos, sin cambiar el código:
  - `nonlinear_not_converged`: «El cálculo con resistencia no lineal no convergió: la resistencia de la base no se
    estabilizó con el factor de seguridad.»
  - `nonlinear_tension`: «En parte de la base el esfuerzo normal efectivo es de tracción; ahí la resistencia de
    Barton-Bandis o de la curva τ–σ′n se tomó sin fricción.»
  - `shear_normal_extrapolated`: «En parte de la base el esfuerzo normal supera el último punto de la curva τ–σ′n;
    ahí se extendió el último tramo.»

## F8.11 Web

- **M1-0W** (sin física):
  - congela `engine/types.ts` con F8.9 y F8.10;
  - reúne en una fuente cada lista duplicada de X42 §7: los modelos de material con un `switch` exhaustivo y `never`
    en el `default` (`validateLocal.ts:418-419`), el predicado «ley no lineal», el selector (`forms.ts:346-349` y
    `MaterialsPanel.tsx:236-244`) y la tabla de versiones (`ogsJson.ts:36`, `:769-784`, `:1267-1273`);
  - escribe la tabla «campo → versión» de F8.1 y los textos de F8.10;
  - deja el mock rechazando los campos v0.8;
  - la salida de un modelo sin campos v0.8 no cambia (`identity.v08.mjs` contra `v0.6.0`).
- **W-A, panel y E/S:**
  - selector con «Barton-Bandis» y «Curva τ–σ′n»;
  - campos de Barton-Bandis con su ayuda;
  - tabla de la curva y de la moduladora, con agregar y quitar, bloqueo de las filas pendientes como en las demás
    tablas, y un gráfico SVG con la tabla de respaldo;
  - sección «Juntas» con hasta 4 familias: buzamiento, «Buza hacia» (derecha o izquierda), A, B, la ley y sus campos,
    y una línea de resumen que se lee en voz alta (X42 §2.2);
  - residual en Mohr-Coulomb y en las juntas Mohr-Coulomb;
  - «Estado de resistencia: Pico / Residual» en el panel de análisis, con la nota de F8.6;
  - validación local con los mensajes del motor;
  - unidades: `jcs`, las dos columnas de `strength_curve` y las cohesiones de la residual y de las juntas;
  - ida y vuelta JSON; la versión mínima;
  - el ejemplo nuevo en el selector (F8.13).
- **W-B, lienzo y salidas:**
  - achurado por familia, recortado a las regiones del material, con la pendiente del buzamiento, un token del tema
    y una entrada en la leyenda;
  - en la superficie crítica, las bases gobernadas por una junta (t < 1) con un trazo que no dependa del color;
  - informe PDF: los parámetros nuevos, una tabla de juntas, la moduladora y el estado de resistencia;
  - CSV de dovelas: columnas nuevas **solo si** el informe trae entradas nuevas. Un modelo sin campos v0.8 da el mismo
    CSV;
  - los avisos; la Ayuda y el glosario.
- **E2E**, con un guion `OK`/`FAIL` por cada uno, registrados en `run_regression.sh`, y axe con 0 violaciones serias en
  el panel nuevo:
  - un guion de panel, a partir de `iw_b.mjs`;
  - un guion de lienzo, a partir de `w1f_canvas.mjs` e `iw_h_axe.mjs`.

## F8.12 Wheel, CLI y documentación

- **Wheel:** los tipos del docstring (`ogs-py/.../__init__.py:138-180`) y un ejemplo con junta. **CLI:** `USAGE` y
  `bench`. Los dos en M1-0 o en V1.
- **M1-2:**
  - `docs/formato-ogs-json.md`: la sección v0.8 y las dos convenciones de ángulo con una figura;
  - `docs/limitaciones.md`: la sección M1, con lo pospuesto de F8.0, la ley de la matriz en caras, grieta, ρ y
    pilotes, la tracción de la curva frente a cSlope, Janbu `b₁` y la residual parcial;
  - `docs/verificacion.md`: las compuertas y los casos;
  - `README.md` y `docs/desarrollo.md`.

  El CHANGELOG lo escribe el coordinador.

## F8.13 Verificación y casos

- **Conversor a cSlope** (`to_cslope.py`):
  - `anisotropy` pasa a `anisotropic-function` (Mohr-Coulomb) o a `anisotropy` (no drenado y SHANSEP), con la misma α;
  - `shear_normal` pasa a `shear-normal` con los mismos puntos;
  - `barton_bandis` pasa a `shear-normal` muestreado: el punto (0, 0) y 200 puntos con espaciado logarítmico entre
    10⁻⁶·JCS y 2·JCS. V1 puede afinar el muestreo, y lo declara;
  - una junta Mohr-Coulomb **con escalón** (a = b) sobre una roca Mohr-Coulomb, si `c_j/c_r = φ_j/φ_r`, pasa a
    `anisotropic-function` con rampas de 0,01°. El factor es f = c_j/c_r, con φ en grados. La ventana pasa al marco del
    deslizamiento con α_j = s·β (s = +1 de derecha a izquierda y −1 de izquierda a derecha, el `sign` de
    `slicer.rs:701`), y se recorta y se repite módulo 180° cuando α_j ± a sale de [−90°, 90°]. Las juntas que no
    cumplen la condición no tienen conversión, y el conversor lo dice.
- **Importador:** V100 entra con `shear_normal` y sus 4 checks, con la política del corpus (X40 §1.3).
- **Batería diferencial M1** (`verification/differential/cases_m1/`, `m1_oracle.py` y `oracle.json`):
  - al menos 24 checks repartidos entre la moduladora (Mohr-Coulomb, no drenado y SHANSEP), la curva (las de X40 I-8 e
    I-9 y V100), Barton-Bandis muestreado (los tres juegos de X39 §5) y la junta con escalón;
  - superficie fija y búsqueda, con los criterios E9b: fija |Δ| ≤ 0,5 %; búsqueda de un lado,
    FS_ogs ≤ 1,01·FS_cSlope.
- **Casos de referencia:**
  - **falla plana:** el ejemplo de X44 con la junta en la ventana, y la variante con el plano fuera de B que da la
    roca (abierto: X44);
  - **SLOPE/W:** los casos de X43 que se puedan rearmar, con la política del corpus (abierto: X43);
  - **ejemplo de minería:** un rajo con macizo Hoek-Brown y estratificación Barton-Bandis que buza hacia fuera del
    talud, en `examples/`, sin valor publicado.

## F8.14 Compuertas

| # | Compuerta | Criterio |
|---|---|---|
| G1 | Identidad | 0 diferencias frente a la v0.6.0 en todos los casos, ejemplos y modelos diferenciales, también en la variante `@0.8` (`identity_vs_baseline.py --normalize-version` con todas las banderas), sin entradas nuevas en `identity_exceptions.json` |
| G2 | Identidades por capacidad | En al menos 3 modelos cada una (talud simple, ACADS 1(a) y uno con agua y sismo), con todos los métodos que aplican. **Leyes fijas, ≤ 1e-12 relativo:** moduladora 1 = sin moduladora; moduladora constante m = Mohr-Coulomb(c·m, φ·m); junta igual a la roca = la roca; a = b = 90 = la junta en todas las bases. **Leyes del lazo, ≤ 1e-9:** JRC = 0 = Mohr-Coulomb(0, φr) sin tracción; curva recta = Mohr-Coulomb; residual igual al pico = pico; el estado residual = el Mohr-Coulomb con los valores residuales |
| G3 | Espejo | ≤ 1e-9 relativo: modelo y espejo con `dip_direction` invertida; moduladora sin reflejar; Barton-Bandis y la curva. El control negativo, un modelo asimétrico sin invertir `dip_direction`, da otro FS |
| G4 | Oráculo | La batería M1 (≥ 24 checks) con los criterios de F8.13 |
| G5 | Publicados | Los 4 checks de V100 con la política del corpus, más los casos de X43 y X44 que el contrato acepte en E18 |
| G6 | Unidades | El mismo FS (≤ 1e-9) en SI y en imperial para cada ley nueva |
| G7 | Determinismo | Dos corridas iguales byte a byte, y la misma salida con y sin `parallel`, en todos los modelos de M1 |
| G8 | Costo | Las pasadas del lazo y el tiempo nativo y WASM de V100 y del ejemplo de minería, informados. Los modelos de Hoek-Brown no cambian de tiempo más allá del ruido (3 corridas, mediana) |
| G9 | Web | Paridad con el motor real, ida y vuelta, `identity.v08.mjs` con 0 diferencias, los e2e nuevos, axe y la regresión completa en Chrome con FAIL = 0 |
| G10 | Gates del repo | `fmt`, `clippy -D warnings`, `cargo test` con y sin `parallel`, aceptación, tests de la CLI y del wheel, vitest, `typecheck`, build, pytest de `verification`, el harness y la batería diferencial: todo en verde y sin fallas nuevas |

## F8.15 Olas y reparto

Cada escritor trabaja en su worktree, con su `CARGO_TARGET_DIR`, sin push y sin editar el CHANGELOG (PLAN §3). Los
operadores git son Haiku.

| Ola | Tarea | Escritor | Archivos propios |
|---|---|---|---|
| M1-0 | M1-0E: formato, esquema, plomería del motor y RED | Opus | F8.9 completo, más `schema/`, `test_schema.py`, `identity_vs_baseline.py` (base v0.6.0, variante `@0.8`), `crates/ogs-cli`, tests `crates/ogs-core/tests/m1_format.rs` y RED `m1_*` |
| M1-0 | M1-0W: tipos y fuentes únicas de la web | Sonnet | `apps/web/src/engine/types.ts`, `warnings.ts`, `mockEngine.ts`, las fuentes únicas de F8.11, `ogsJson.ts` (versiones), `identity.v08.mjs` y los tests de listas que se rompen (X42 §1.5) |
| M1-1 | E1: juntas y moduladora | Fable | `crates/ogs-core/src/joints.rs` y `tests/m1_joints.rs` |
| M1-1 | E2: Barton-Bandis y curva | Opus | `crates/ogs-core/src/nonlinear.rs` y `tests/m1_nonlinear.rs` |
| M1-1 | V1: verificación | Sonnet | `verification/harness/to_cslope.py`, `verification/tools/import_cslope.py`, `verification/differential/cases_m1/**` y `m1_*.py`, `verification/cases/**` (V100 y los casos de E18), `examples/` (ejemplo de minería), wheel |
| M1-1 | W-A: panel y E/S | Fable | F8.11 W-A |
| M1-1 | W-B: lienzo y salidas | Sonnet | F8.11 W-B |
| M1-2 | Documentación y cifras | Opus y Fable | F8.12 M1-2 |

- **M1-1 empieza** cuando M1-0E y M1-0W están integrados en `m1-integracion`, el coordinador reejecutó G1 y G10
  (sin los RED) y E18a congeló las firmas.
- **La web prueba contra el motor real** cuando E1 y E2 están integrados y el coordinador regeneró el WASM. Hasta
  entonces, W-A y W-B trabajan con el mock y los tests de tipo.
- **Un cambio en un archivo ajeno** se pide al coordinador como enmienda. Nadie lo hace por su cuenta.

## Enmiendas

### E18a: cierre de X43 y X44 (coordinador, 2026-11-28)

Cierra las partes «(abierto: X43)» y «(abierto: X44)» de F8.0, F8.5, F8.13 y F8.14. Fuentes:
`docs/m1/exploracion/X43.md` y `X44.md`. El coordinador reejecutó los modelos de X44 con el CLI de la v0.6.0 y
obtuvo las mismas cifras.

1. **Selección y transición de las juntas: confirmadas.**
   - SLOPE/W *Compound Strength* elige la junta de menor ángulo («The smallest angle corresponds to the active joint»).
   - Interpola τ al mismo σ′n, en forma lineal con el ángulo entre A y B. Lo muestra la dovela 7 del ejemplo:
     (148,537 − 68,303)/(7,5 − 1,5)·(2 − 1,5) + 68,303 = 75.

   Es F8.5 tal cual. La regla «peor caso» queda fuera de v0.8 y va a `docs/limitaciones.md`.
2. **El ángulo.** SLOPE/W resta buzamientos con signo y no pliega el resultado; ogs usa el ángulo agudo entre rectas
   (F8.5, como Slide2 y OGR). Los dos coinciden salvo cuando la junta y la base buzan en sentidos opuestos y casi
   verticales, con una diferencia bruta mayor que 180° − B. En ese caso ogs ve rectas casi paralelas. Se documenta.
3. **La moduladora.** SLOPE/W tiene dos semánticas: *Anisotropic Function* multiplica c y φ, y *MC with anisotropic
   function* multiplica τ. La v0.8 ofrece solo la primera, que es la de cSlope. Además, SLOPE/W parece mostrar el
   ángulo de la base en el marco del modelo (X43 §3.4, inferido de dos ejemplos), mientras que ogs usa el del
   deslizamiento (F8.0). `docs/formato-ogs-json.md` y la ayuda de la web advierten que una función traída de SLOPE/W
   debe revisar el signo. No hay campo nuevo.
4. **Casos de referencia** (F8.13, G5). Los arma V1 en `verification/cases/` con su fuente y su tolerancia:
   - **RocPlane, *Verification Manual* §1.1** (Hoek, talud de Sau Mau Ping), superficie fija plana sobre el plano de
     35°. Datos y modelos en X44 §1.1 y §3. Se usan Spencer, Morgenstern-Price, Janbu simplificado y Janbu corregido,
     con tolerancia **1e-6 relativa** frente al publicado: la v0.6.0 ya da 1,0654738 con la junta como único material.
     - **R1, con grieta** (zw = 0,9·z, kh = 0,08): roca Mohr-Coulomb c = 500, φ = 45, y una junta con dip 35,
       `dip_direction` `"left"`, a = 5, b = 10 y Mohr-Coulomb c = 100, φ = 35. Debe dar **1,0654738** (publicado).
     - **R0, sin grieta**, con `ru` calculado a precisión completa para que U sea la de Hoek (15 691 kN/m; X44 §3.2). Debe
       dar **0,8184254** (publicado). La piezométrica triangular de Hoek no cabe bajo el terreno, así que no se usa.
     - **Controles**, sin publicado, ≤ 1e-9 frente al modelo de un solo material de la v0.6.0:
       - R1 con la junta fuera de la ventana (dip 50, `"left"`): 3,2543622, la roca;
       - R1 con kh = 0: 1,2354561.
   - **SLOPE/W *Compound Strength*** (X43 §2.2): geometría en texto, macizo Hoek-Brown (σci 20 MPa, mi 10, GSI 35,
     D 0,9), dos familias Mohr-Coulomb con sus A y B, sin agua, Morgenstern-Price. Dos modelos, uno por talud, con
     `slope.direction` explícita y la búsqueda no circular con `global`.
     - Publicado (texto, «after optimization»): **1,12** en el talud izquierdo y **1,84** en el derecho.
     - Criterio de un lado: FS_ogs ≤ publicado·(1 + 3,45 %). La tolerancia es 2 % por superficie buscada, 1 % por
       entrada leída de figura y 0,45 % por la media unidad de la última cifra.
     - Si FS_ogs < 0,9·publicado, el coordinador lo investiga antes de aceptar el caso.
   - **Pruebas de valor** para E1 y E2, en sus archivos de test:
     - Barton-Choubey (JRC 8, JCS 4000, φr 20): τ(30, 60, 90, 120, 150, 180) = 22,606219; 41,377736; 58,855187;
       75,518406; 91,588242; 107,19213, con 1e-5 absoluto, y τ(754,81) = 364,79 ± 0,005;
     - el Hoek-Brown del ejemplo *Compound* en σ′n = 129,79: τ = 148,537 ± 0,005;
     - la junta Mohr-Coulomb (c 5, φ 26) en el mismo σ′n: 68,303 ± 0,005;
     - la dovela 7: base con buzamiento 48,5° a la derecha, familia 1 a 50,5° a la derecha (A 1,5, B 7,5), familia 2
       a 3,75° a la derecha (A 2,5, B 8,75). Gobierna la familia 1, con t = 0,08333, y τ = 74,987 ± 0,01.
5. **No se usan como compuerta:**
   - los FS leídos solo de figura (1,117; 1,840; 1,932; 1,948; 2,028; 1,113; 1,118), porque X43 §2.1 mostró rótulos
     contradictorios en la misma fuente;
   - el caso *Rock Joint* (falta el Hoek-Brown);
   - *Anisotropic Strength* (la regla cos²/sen² no está en v0.8);
   - el *Verification Manual* §2.47 (geometría solo en figura).

### E18b: orden de la puerta 0.8 y mensajes de dos rechazos (coordinador, 2026-11-28)

Lo planteó M1-0W: el texto de F8.1 se podía leer de dos maneras.

1. **Orden de `first_v08_field`.** Es el orden de `first_v06_field` (`loads.rs:241-270`, y `v06Fields` en la web):
   - se recorren los materiales en el orden de la lista;
   - en cada material va primero su `model`, si es `"barton_bandis"` o `"shear_normal"`;
   - después, sus campos `phi_r`, `jrc`, `jcs`, `strength_curve`, `anisotropy`, `joints` y `residual`, en ese orden;
   - luego se pasa al material siguiente;
   - al final va `analysis.strength_state`.

   El error nombra el primer campo de ese recorrido. La tabla «campo → versión» de Rust, de TypeScript y de
   `test_schema.py` sigue el mismo orden.
2. **Mensajes de F8.7.** Los dos rechazos que hoy valen para Hoek-Brown y SHANSEP valen también para los dos modelos
   nuevos. El texto pasa a ser:
   - `analysis.tension_crack.depth "auto" no se admite con materiales hoek_brown, shansep, barton_bandis o
     shear_normal; use una profundidad fija`;
   - `lateral_pressure (Ito-Matsui) no se admite con materiales hoek_brown, shansep, barton_bandis o shear_normal`.

   Es el mismo texto en el motor y en la web. Los tests que comparan el texto anterior se actualizan. Las juntas no
   cuentan para estas dos reglas: miran el `model` del material, y la grieta y los pilotes usan la ley de la matriz
   (F8.9).

### E18c: cierre de M1-0 y firmas congeladas (coordinador, 2026-11-28)

M1-0E (`597e9c9` a `13f6709`) y M1-0W (`97a2b17` a `6f9be49`) están integrados en `m1-integracion`. El coordinador
reejecutó las compuertas de la web en `m1-0w` (`$TMPDIR/m1-coord/gates/web_m10w.log`) y corre las del árbol integrado.

1. **Firmas congeladas.** Las que listó M1-0E son las de F8.9 y no cambian sin una enmienda. Los ángulos van en grados.
   - `joints.rs` (E1):
     - `JointWindow { dip, dip_direction, a, b }`;
     - `modifier(points, alpha_deg) -> f64`;
     - `delta(theta_b_deg, dip, dip_direction) -> f64`;
     - `rock_fraction(delta, a, b) -> f64`;
     - `select(windows, theta_b_deg) -> (usize, f64)`, que devuelve el índice y δ;
     - `combine_tangent(t, joint, matrix) -> (c, tanφ)`;
     - `combine_tau(t, joint, matrix) -> f64`.
   - `nonlinear.rs` (E2):
     - `barton_bandis_tau(phi_r, jrc, jcs, sigma)` y `barton_bandis_tangent(…) -> (c, tanφ)`;
     - `shear_normal_tau(points, sigma)` y `shear_normal_tangent(points, sigma) -> (c, tanφ)`.
   - `model.rs`, `report.rs` (`SliceStrength` con sus seis variantes e `index()`), `strength.rs` (`BaseLaw`, `Nonlinear`,
     `Part`, `JointBase`, `base_law`, `base_note`, `tangent` y `tau`) y `slicer::model_frame_inclination` (θb = sign·α),
     tal como están en el árbol integrado.
   - Los avisos del lazo salen de `strength_loop.rs`, que llama a las funciones de E2. E2 no necesita otra interfaz para
     `nonlinear_tension` ni para `shear_normal_extrapolated`.
2. **`nonlinear_tension` con juntas.** Lo emite una dovela cuya base gobierna una junta Barton-Bandis o de curva. Una
   junta Mohr-Coulomb sobre una matriz Hoek-Brown no lo emite: ahí sigue `hoek_brown_low_confinement`, como hoy. Así
   quedan aclarados F8.8 y F8.10.
3. **Las dos listas de notas informativas.** `verification/differential/run.py::OGS_INFORMATIVE_WARNINGS` agrega
   `nonlinear_tension` y `shear_normal_extrapolated`, igual que `acceptance.rs`. El coordinador lo aplica en la
   integración. `test_f3b.py::test_informative_notes_are_one_list` vuelve a verde.
4. **`crack.rs` y `reinforcement.rs` quedan sin cambios.** Ya usan `resolve`, que es la ley de la matriz con la residual
   aplicada. Cumplen F8.9.
5. **Lo que queda para V1:**
   - el mensaje de versiones de `verification/harness/to_cslope.py:1284`, que pasa a nombrar hasta la 0.8;
   - el esquema por defecto de `docs/tools/validar_ejemplos.py`, que pasa al 0.8, porque V1 agrega un ejemplo v0.8.
     V1 puede editar ese archivo.
6. **`OGS_BIN` de los tests de `verification`.** Con `CARGO_TARGET_DIR` fuera del árbol, todo gate de pytest se corre
   con `OGS_BIN=$CARGO_TARGET_DIR/release/ogs`. La ruta por defecto, `target/release/ogs`, no existe en los worktrees.

### E18d: cierre de la fase A de M1-1 (coordinador, 2026-11-28)

E1 (`ff0acf8` a `8f36d94`), E2 (`52ba83f` y `a9eea25`), V1 en su fase A (`4a256ca` a `0af384c`) y W-B en su fase A
(`f830a05` a `e616d60`) quedan integrados en `m1-integracion`. El coordinador reprodujo las compuertas de E2, V1 y W-B
en sus ramas y corre las del árbol integrado.

1. **Corrección de E18c §1.** `joints::select(windows, theta_b_deg) -> (usize, f64)` devuelve el índice de la familia
   más cercana y su **peso de la roca t**, no δ. Es lo que dicen el docstring del stub, los dos llamadores de
   `strength.rs` y el RED `f8_5_select_the_closest_set`. La firma no cambia.
2. **Archivos ajenos que tocó V1** (`verification/tools/test_schema.py` y `test_web_roundtrip.py`, commit `3f8046c`):
   se aceptan. Son cambios mecánicos para que los recorridos de casos y ejemplos admitan la 0.8, como se hizo con la 0.7
   en CM-C2V.
3. **Títulos de los casos nuevos.** `apps/web/src/examples/exampleTitles.ts` tiene que nombrar exactamente los casos de
   `verification/cases`. El coordinador agrega en la integración los títulos de V100, V100-nc, ROCPLANE-R0,
   ROCPLANE-R1, ROCPLANE-R1-roca, ROCPLANE-R1-kh0, COMPOUND-I y COMPOUND-D. W-A no los agrega en su rama, porque ahí esos
   casos no existen.
4. **Criterio de *Compound* (COMPOUND-I y COMPOUND-D).** El harness compara a dos lados con la tolerancia del caso,
   3,45 %. En la fase B, V1 reporta el FS de ogs, el publicado y la desviación con signo:
   - con |Δ| ≤ 3,45 %, PASA;
   - con FS < publicado·(1 − 3,45 %), el coordinador lo arbitra con el criterio de un lado de E9b: es conservador y se
     investiga si FS < 0,9·publicado;
   - con FS > publicado·(1 + 3,45 %), es una FALLA.
   La tolerancia del caso no se cambia para que pase.
5. **Tope de radio en la batería M1 (hallazgo de E1 §4).** En los modelos de X40, la búsqueda circular de ogs con
   `max_radius_factor` 5 queda sobre el crítico de cSlope: +2,8 % en I-3 y +5,8 % en I-5. La v0.6.0 da lo mismo, así que
   es el tope de radio y no `joints.rs`. En los checks de búsqueda de la batería M1, V1 puede declarar en el modelo un
   `max_radius_factor` mayor, con la cifra medida. Los checks en el círculo fijo del oráculo no cambian.
6. **Fase B.** El CLI del árbol integrado queda en `$TMPDIR/m1-coord/ogs-m1-1/ogs`, compilado por el coordinador desde
   el HEAD de `m1-integracion` que se indica en el aviso. V1, W-A y W-B hacen su fase B con `git merge m1-integracion`
   en su rama y con ese binario.

### E18e: fase B de W-B (coordinador, 2026-11-28)

1. **`strength` hasta el lienzo.** En `apps/web/src/editor/EditorApp.tsx`, `canvasResult` agrega
   `strength: shown.strength`. Sin eso, el lienzo no recibe las bases gobernadas por una junta. Lo hace W-B, porque W-A no
   toca ese archivo. Es el único cambio que se le autoriza en él.
2. **Tiempo del test de cálculo de `src/cases.r15.test.ts`.** El test «calcula sin error en ogs-core» corre cada caso no
   circular con todos sus métodos, salvo Bishop. Pasa a tener un límite propio de 120 s, con un comentario que cita estas
   cifras del coordinador, medidas con el CLI de `894d022` y una carga de 11:
   - COMPOUND-D con 4 métodos: 42 s;
   - COMPOUND-I: 34 s;
   - V100-nc: 27 s.
   No es una regresión. El mismo COMPOUND-D sin juntas (Hoek-Brown con búsqueda global) tarda 15,4 s en la v0.6.0 y 15,6 s
   en `894d022`, con el mismo FS (2,48263). Las juntas suman un 60 %. Lo hace W-B.
3. **`OGS_BIN` de la web desde la integración de V1.** Los casos v0.8 de `verification/cases` no los lee la v0.6.0. Desde
   `894d022`, la suite de la web con motor se corre con el CLI del árbol, `$TMPDIR/m1-coord/ogs-m1-1/ogs` o uno nuevo.
   `OGS_BIN=$TMPDIR/m1-base/ogs` queda solo para los guiones de identidad.

### E18f: arbitraje de *Compound* (coordinador, 2026-11-28)

1. **Cifras medidas por el coordinador** con el CLI de `894d022`, en COMPOUND-I con Morgenstern-Price:

   | Búsqueda | FS | Bases gobernadas por una junta |
   |---|---|---|
   | Circular | 2,0415 | 25 de 51 |
   | No circular sin `global` | 1,5159 | 55 de 83 |
   | No circular con `global` | **1,0554** | 82 de 82 |

   La superficie de `global` sigue las juntas en toda su base: es el mecanismo escalonado que el ejemplo ilustra. El FS
   queda 5,8 % bajo el publicado (1,12, «after optimization»), dentro del criterio de un lado de E18a §4:
   1,0554 ≤ 1,12·1,0345 = 1,1586, y sobre 0,9·1,12 = 1,008. **Se acepta.** Es conservador, y la búsqueda global de ogs
   encuentra una superficie más crítica que la optimización local de SLOPE/W. COMPOUND-D da 1,8858 frente a 1,84 (+2,5 %).
2. **Dónde se comprueba.** La aceptación (`acceptance.rs`) y el harness comparan a dos lados y no saben de criterios de un
   lado. No se les agrega uno en M1, porque tocaría el formato de los casos, la web y el harness.
   - COMPOUND-I sale de `verification/cases` y pasa a `verification/pending/M1/`, con su motivo en `HOLD.json` e
     `INDEX.md`.
   - COMPOUND-D se queda en `verification/cases`: pasa a dos lados, que es más estricto.
   - `verification/differential/test_m1.py` agrega una prueba de un lado para los dos casos, con `OGS_BIN`:
     FS ≤ publicado·(1 + 3,45 %) y FS ≥ 0,9·publicado, imprimiendo la desviación con signo. La tolerancia no cambia.
   - El coordinador quita en la integración el título de COMPOUND-I de `apps/web/src/examples/exampleTitles.ts`.

### E18g: batería M1 en la fase B (coordinador, 2026-11-28)

Con el CLI de `894d022`, `test_m1.py` da 14 fallas frente al oráculo. El coordinador las clasificó en tres grupos.

1. **Juntas con escalón (A = B) en el círculo fijo: M1-JNT-01, 03 y 04.** La diferencia viene de la discretización. Una
   ley con escalón cambia de valor en un ángulo exacto de la base, así que, con 50 dovelas, cuáles bases quedan dentro
   de la ventana depende de cómo corta las dovelas cada motor. Las cifras de Bishop:

   | Caso | ogs, 50 dovelas | cSlope, 50 | ogs, 200 | cSlope, 200 |
   |---|---|---|---|---|
   | JNT-01 | 1,3860 | 1,3619 | 1,3733 | 1,3742 (−0,07 %) |
   | JNT-04 | 0,8021 | 0,7957 | 0,7985 | 0,7985 (0,00 %) |

   Desde 100 dovelas los dos motores convergen al mismo valor. Los checks JNT de la batería, en círculo fijo y en
   búsqueda, se corren y se registran en el oráculo con **200 dovelas en los dos motores** (`options.slices`). Las
   tolerancias de E9b no cambian. JNT-02 pasa ya con 50.
2. **Búsquedas de MOD y CUR sobre cSlope** (+1,3 % a +2,9 %, ogs no conservador): es el tope de radio de E18d §5.
   - Con `max_radius_factor` 10 quedan entre −0,29 % y +0,44 %.
   - M1-CUR-02 queda en +1,13 % y se debe a la resolución de la malla de búsqueda: en el círculo fijo del oráculo da
     −0,004 %. Se autoriza una malla de 60 × 60 × 60 en ese modelo, declarada con la cifra medida (+0,007 %).
3. **M1-BB-02 con Spencer en el círculo fijo: ogs no converge** (`no_lambda_root`), con cualquier número de dovelas.
   cSlope da 1,6626, y el Bishop de ogs coincide (1,6624 frente a 1,6624). Es una falla del motor. El coordinador se la
   asigna a E2 (Opus) para el diagnóstico y el arreglo. V1 no la toca ni la oculta: el check queda en rojo hasta el
   arreglo.
4. **Para la documentación de la versión.** Con juntas con escalón (A = B), el FS depende de las dovelas: con 50 dovelas
   puede variar del orden del 1 % al 2 %. La ayuda y `docs/limitaciones.md` recomiendan una ventana A < B o 100
   dovelas o más.
5. **G2 y la tracción.** Las identidades de una curva recta y de Barton-Bandis frente a Mohr-Coulomb valen solo cuando
   σ′n > 0 en todas las dovelas de ley no lineal. En tracción, F8.2 da τ = 0 y F8.3 da τ = max(0, τ(0)), y en cambio
   Mohr-Coulomb da c + σ′n·tan φ. Las pruebas de identidad usan modelos sin tracción y lo exigen.
6. **Retenidos de la batería.** `cases_m1/hold.json` lista los checks con una falla conocida y su causa, y `test_m1.py`
   los trata como xfail estricto. Desde E18g solo queda M1-BB-02 con Spencer en el círculo fijo, hasta el arreglo de E2.

### E18h: cierre de la fase A de W-A (coordinador, 2026-11-28)

1. **El ejemplo `rajo_estratificado` en el selector.** El catálogo de la web (`apps/web/src/cases.ts`) solo lee
   `verification/cases`. En la fase B, W-A agrega a `cases.ts` el ejemplo `examples/rajo_estratificado.ogs.json` como
   entrada de demostración, sin checks:
   - con clave `example:rajo_estratificado`;
   - con el rótulo de `exampleLabel(meta.id, meta.title)`, que **no** lleva título en `exampleTitles.ts`, porque esa
     tabla nombra exactamente los casos de `verification/cases`;
   - en la categoría «Con juntas o anisotropía».

   W-A ajusta los tests que cuentan el catálogo para que sea casos + ejemplos de demostración, sin literales. El ejemplo
   no entra a `verification/cases`, porque no tiene un valor publicado.
2. **Foco de Diagnósticos en los campos v0.8.** En la fase B, W-A agrega a `apps/web/src/editor/app/issueNav.ts` las
   rutas `phi_r`, `jrc`, `jcs`, `strength_curve`, `anisotropy`, `residual`, `joints` (con sus subrutas) y
   `/analysis/strength_state`, hacia los `data-path` del panel. Lleva un test por ruta.
3. **Archivos ajenos que tocó W-A en la fase A:**
   - `engine/materialModels.test.ts` fijaba el filtro que M1-0W dejó para W-A, y su propio texto lo anunciaba;
   - `editor/panels/hookHarness.ts`, una línea por `useId`.

   Se aceptan los dos.
4. **Los dos textos de ayuda que pidió W-A** (la numeración de las familias en `joints` y el aviso previo de la residual
   en `residual-strength`) los agrega el coordinador en `onboarding/helpContent.ts` durante la integración, con su test.

### E18i: Spencer con Barton-Bandis en M1-BB-02 (coordinador, 2026-11-28; resuelve E18g §3)

1. **Diagnóstico de E2**, con cifras y 50 dovelas:
   - El círculo fijo sale 0,28 m más allá del pie. La dovela 0 pesa 5·10⁻⁵·ΣW, tiene α = −4,3° y σ′n = 0,2 kPa, bajo el
     umbral del tope (0,316 kPa), así que su tangente es (0, tan 70°).
   - La raíz de λ (≈ 0,4165) existe, pero esa dovela da ahí Φ/F = 0,156, menor que `min_m_alpha` (0,2). E11b descarta
     todo λ ≥ 0,40, Spencer termina en `no_lambda_root` y el lazo devuelve ese fallo en la pasada 1, como ya hace con
     Hoek-Brown.
   - Una segunda pasada no lo arregla: el σ′n convergido de la dovela 0 sigue bajo el tope con cualquier número de
     dovelas.
   - Morgenstern-Price converge, porque el medio seno es casi 0 en el pie. cSlope converge porque no tiene un filtro que
     dependa de λ. La búsqueda de Spencer converge (1,66262), porque su crítico sale después del tope.
2. **Decisión: se mantiene E11b sin cambios**, también para las leyes nuevas. E11b se endureció en R3-02 justamente
   porque el filtro débil (E8b, Φ > 1e-9·F) admitía raíces espurias, con FS +233 % sobre cSlope. El contrato de la Fase
   3 ya documenta un caso análogo (D10), con «la guarda no se relaja».
   - La opción de relajar el filtro solo en las bases v0.8 se descarta: reintroduce el riesgo de E8b en esas bases y
     trata distinto a Barton-Bandis y a Hoek-Brown, que tienen el mismo problema a σ′n bajo.
   - El resultado es una falla explícita (`not_converged`, `no_lambda_root`), nunca una cifra errónea.
3. **Qué se hace:**
   - E2 agrega a `m1_nonlinear.rs` una prueba que fija la conducta, en el modelo `bb02_fixed` con 50 y 200 dovelas:
     - Spencer da `not_converged` con `no_lambda_root`;
     - Bishop y Morgenstern-Price convergen a ≤ 0,5 % de cSlope (1,66257);
     - la búsqueda de Spencer del mismo modelo converge a ≤ 0,5 % de 1,66257.
   - M1-BB-02 con Spencer en el círculo fijo queda en `cases_m1/hold.json` como xfail estricto, con el motivo «E11b,
     E18i».
   - En la ayuda y en `docs/limitaciones.md` va la limitación: con Barton-Bandis o Hoek-Brown, en una superficie que sale
     muy cerca del pie con σ′n casi nulo, Spencer puede no converger por la admisibilidad m_α. Bishop y
     Morgenstern-Price sí convergen, y la búsqueda evita esas superficies.

### E18j: cierre de la fase B de W-A y de la regresión de la web (coordinador, 2026-11-28)

Al integrar E2b, V1 y W-A en su fase B, la regresión completa de la web da 4 fallas, todas fuera de los archivos de
W-A. W-A las resuelve sobre `m1-integracion`, y en esta tanda se le autorizan los archivos que se nombran.

1. **Títulos de *Compound* (`apps/web/src/examples/exampleTitles.ts`).**
   - Sale el título de COMPOUND-I, que pasó a `pending/M1` (E18f).
   - La fuente de COMPOUND-D pasa a «GeoStudio, ejemplo «Compound Strength» (Seequent)», sin la palabra «SLOPE/W», que
     el filtro de palabras inglesas de `u4p_polish` atrapa con razón.
2. **El caso inicial de «Casos de verificación».** El catálogo se ordena por ruta, así que el primer caso pasó de HAM1 a
   COMPOUND-D, que no es circular y tiene `global`.
   - `w1e_polilinea` (paso 10b) y `w1f_canvas` (paso 39) elegían el caso por su posición en la lista. Ahora eligen
     explícitamente el que necesitan: un caso circular para el 10b y el mismo caso de antes para el 39, por su id.
   - El orden del catálogo no cambia.
   - Se aceptan las ediciones de esos dos recorridos.
3. **Las demostraciones fuera de «Casos de verificación».** En `apps/web/src/App.tsx`, esa vista filtra las claves
   `example:`, porque esa vista es para verificar y una demostración no tiene comprobaciones. La demostración sigue en el
   selector del editor. Lleva un test.
4. **Mensaje al abrir una demostración.** En `apps/web/src/editor/EditorApp.tsx`, el aviso «se descartan sus
   comprobaciones publicadas» no se muestra para una clave `example:`. Lleva un test.

### E18k: cifras finales de la batería M1 y hallazgos de la ola M1-2 (coordinador, 2026-11-28)

Los escritores de la documentación (M1-2) encontraron que E18g cita cifras anteriores a la regeneración del oráculo. El
coordinador las volvió a medir con el motor de `894d022`. Estas son las que valen; las de E18g §1 y §2 quedan como
historia de la medición.

1. **Juntas con escalón (corrige la tabla de E18g §1).** La tabla de E18g §1 con 200 dovelas (1,3733 frente a 1,3742, y
   0,7985 en ambos) se midió sobre el círculo fijo del primer oráculo, que era el crítico de cSlope con 50 dovelas. Al
   regenerar el oráculo con 200 dovelas, el círculo crítico de cSlope cambió (en M1-JNT-01, de centro (14,269; 69,087) y
   radio 59,364 a centro (13,953; 69,577) y radio 59,883), y con él el círculo fijo de la batería. Las cifras de la
   batería son las de `cases_m1/oracle.json`, en el círculo fijo, con 200 dovelas en los dos motores:

   | Modelo | Método | ogs | cSlope | Diferencia |
   |---|---|---|---|---|
   | M1-JNT-01 y M1-JNT-03 (su espejo) | Bishop | 1,37212 | 1,37158 | +0,04 % |
   | M1-JNT-01 y M1-JNT-03 (su espejo) | Spencer | 1,40798 | 1,40742 | +0,04 % |
   | M1-JNT-02 | Bishop | 2,05172 | 2,05170 | +0,00 % |
   | M1-JNT-02 | Spencer | 2,04815 | 2,04813 | +0,00 % |
   | M1-JNT-04 | Bishop | 0,79861 | 0,79721 | +0,18 % |
   | M1-JNT-04 | Spencer | 0,79838 | 0,79655 | +0,23 % |

   La conclusión de E18g §1 no cambia: con 200 dovelas los dos motores coinciden a ≤ 0,23 %.
2. **M1-CUR-02 (precisa E18g §2).** En este modelo, una curva con meseta, la búsqueda por malla de **los dos** motores
   es sensible a la malla, del orden de ±1 %. Las cuatro cifras de Bishop:

   | Malla de búsqueda | ogs | cSlope |
   |---|---|---|
   | 20 × 20 × 20 | 1,12244 | 1,10989 (primer oráculo) |
   | 60 × 60 × 60 | 1,10996 | 1,11726 (oráculo vigente) |

   - El mínimo que encuentra cada motor coincide a +0,007 % (1,10996 frente a 1,10989). Esa es la cifra de E18g §2.
   - En la batería, con la malla de 60 en los dos, ogs queda −0,65 % bajo cSlope: ogs encuentra un círculo más crítico.
   - En el círculo fijo vigente, de centro (22,015; 91,021) y radio 74,631, ogs da 1,11744 frente a 1,11726 (+0,02 %).
   - El check de búsqueda pasa con cualquiera de las dos referencias de cSlope.
   - `meta.notes` de `cases_m1/M1-CUR-02.ogs.json` cita todavía el primer oráculo. Se corrige el texto, sin tocar el
     modelo, con D3 en la tanda de cierre de M1-2.
3. **El criterio de un lado de *Compound* (E18f), con su forma completa:** FS ≤ publicado·(1 + 3,45 %) y
   FS ≥ 0,9·publicado. En COMPOUND-I, 1,0554 ≤ 1,1586 y 1,0554 ≥ 1,008. `briefs/M1_2_cifras.md` lo abreviaba como
   «FS ≤ publicado» y se corrige.
4. **Hallazgos de D1 sobre el formato**, que la documentación recoge:
   - el esquema 0.8 también rechaza `strength_state: "residual"` cuando falta un `residual` obligatorio; no es una regla
     «solo del motor»;
   - **solo el motor** valida σ′n y α estrictamente crecientes, `a ≤ b`, c_r ≤ c y φ_r ≤ φ;
   - el mensaje real de la puerta de versión de un material nombra el modelo:
     `materials[0].model = "barton_bandis" requiere version "0.8"`;
   - `nonlinear_not_converged` no se logró provocar con 14 configuraciones; se documenta como regla, sin ejemplo.
5. **La residual de Barton-Bandis, comprobada por el coordinador.** En el ejemplo `bb-talud` de la documentación (φr 30°,
   JRC 8, JCS 1000 kPa, sobre la geometría de ACADS 1(a)), `strength_state: "residual"` da 1,1547 con Bishop y con
   Spencer. Es el mismo valor que da el material con JRC = 0 y que da un Mohr-Coulomb con c = 0 y φ = 30°: los tres
   coinciden a 4 decimales. Es tan 30°/tan β del talud 2H:1V, y la búsqueda de un material sin cohesión degenera hacia
   la superficie del talud, por lo que sale el aviso `effective_width_below_min`. No es un defecto de la residual. La
   documentación lo muestra con un fragmento.
6. **Tanda de cierre de M1-2**, con los mismos dueños de archivo:
   - D1: el título «Una limitación con enlace» pasa a «Spencer junto al pie con σ′n casi nulo»; los enlaces a
     `limitaciones.md` apuntan a su sección; y se agrega el fragmento de la residual de Barton-Bandis.
   - D2: la tabla de juntas de este punto 1 y el criterio completo del punto 3.
   - D3: las secciones de `verificacion.md` que quedaron con las cifras de la v0.6.0, la línea de M1-CUR-02 con las
     cuatro cifras, y el texto de `meta.notes` de M1-CUR-02.

### E18l: arbitraje de la revisión RM1 y tanda de correcciones (coordinador, 2026-11-29)

La revisión RM1 la hicieron tres lentes de Terra (GPT-6.1), en clones congelados en `de1bbdd`: A, el motor; B, la web;
C, el ingeniero que firma. Las tres dieron «NO APTO». El coordinador reprodujo con el CLI cada hallazgo ALTA antes de
aceptarlo. Esta enmienda fija el arbitraje y la tanda de correcciones; manda sobre F8.8, F8.10 y E18a a E18k donde
difiere.

0. **Arbitraje.**

   | Hallazgo | Revisor | Decisión | Dónde |
   |---|---|---|---|
   | RM1-A-01, el lazo termina solo por ΔFS | ALTA | ALTA, reproducido | §1 |
   | RM1-B-06 y RM1-C-01, escalón A = B sin aviso | ALTA | ALTA, reproducido (dos lentes por separado) | §2 |
   | RM1-A-07 y RM1-C-02, empate de familias por orden | ALTA | MEDIA: es la regla contratada (E18a); se avisa | §2 |
   | RM1-A-02, rampa de 0,01° del conversor | ALTA | MEDIA: afecta la referencia, no el FS de ogs; se mide en la batería | §4 |
   | RM1-A-03, cota del muestreo de Barton-Bandis | MEDIA | MEDIA | §4 y §6 |
   | RM1-A-04, el `xfail` del retenido acepta cualquier falla | MEDIA | MEDIA | §4 |
   | RM1-A-05, cierre del oráculo sin comprobar | MEDIA | MEDIA | §4 |
   | RM1-A-06, Barton-Bandis con números extremos | BAJA | BAJA | §3 |
   | RM1-B-02, «Hoek-Brown: N pasadas» con otras leyes | MEDIA | MEDIA | §5 |
   | RM1-B-04, la tabla de verificación redondea a cero | MEDIA | MEDIA | §5 |
   | RM1-B-05, el PDF no repite encabezados | MEDIA | MEDIA | §5 |
   | RM1-B-07, el foco cae en el cuerpo al quitar | MEDIA | MEDIA | §5 |
   | RM1-B-03, el título se monta sobre el número de página | BAJA | BAJA | §5 |
   | RM1-C-05, el PDF es ambiguo con A = B en δ = A | MEDIA | MEDIA | §5 |
   | RM1-B-01 y RM1-C-04, el motor dice 0.6.0 | MEDIA | Se resuelve con la subida a 0.7.0 | §8 |
   | RM1-C-03, el PDF y el CSV no reproducen la geometría | MEDIA | Fuera de alcance: ya pasaba en la 0.6.0 | §7 |

   **Hallazgo del coordinador al reproducir RM1-A-01.** Con una curva que baja en algún tramo (`weighted.json` de la
   lente A: 10 puntos, con un tramo casi nulo entre σ′n = 50 y 65), el FS de Bishop en el círculo fijo cambia con las
   dovelas: 1,22281 con 39 dovelas, 1,30969 con 40 (se detiene en la pasada 6) y 1,29844 con 41, y cSlope da 1,21321 y
   1,21533 con 39 y 40. Seguir el lazo con 40 dovelas lleva a 1,31161 con un cierre de 1e-13: el punto fijo existe,
   pero no es el de cSlope. **Con una curva que baja, el punto fijo del lazo puede no ser único.** Se documenta y
   se avisa (§5 y §6); no se resuelve en la v0.8.

1. **El lazo de σ′n exige cierre de la ley (enmienda de F8.8; RM1-A-01).** La convergencia pide las dos condiciones:
   - (a) la de hoy: |F − F_anterior| ≤ 1e-6·|F|;
   - (b) **el cierre de la ley en cada dovela del lazo:**
     |c_i + σ′n,i·tanφ_i − τ_i(σ′n,i)| ≤ 1e-4·max(|τ_i(σ′n,i)|, τ̄).
     Aquí c_i y tanφ_i son los de la dovela en esa pasada, σ′n,i = N′/ℓ de esa pasada, τ_i la ley de la base (con las
     reglas de σ′n ≤ 0 de F8.2 y F8.3) y τ̄ la media de |τ_i(σ′n,i)| en las dovelas del lazo. Si τ̄ = 0, el cierre pide
     |…| ≤ 1e-12.

   Si (a) se cumple y (b) no, el lazo sigue con el mismo promedio 0,5. Si en la pasada 50 no se cumplen las dos, el
   resultado es `not_converged` con los códigos de hoy (`hoek_brown_not_converged` o `nonlinear_not_converged`). No
   cambian 1e-6, las 50 pasadas ni el promedio 0,5.

   **Identidad.** El cierre (b) vale para todas las dovelas del lazo, también las de Hoek-Brown puro, **solo si** la
   identidad sigue en 0 diferencias en los 228 modelos. Si cambia algún modelo v0.1 a v0.7, el cierre (b) vale solo para
   las dovelas que no son de Hoek-Brown puro, y el escritor informa el mayor residuo de cierre medido en los modelos
   Hoek-Brown del corpus de identidad, para documentarlo.

   **Regresión.** `scaled_positive.json` y `weighted.json` de la lente A, en el círculo fijo y con 40 dovelas, entran
   como pruebas. Cada uno debe dar `converged` cumpliendo (b), con el FS a 1e-4 o menos del punto fijo continuado
   (0,9998622 y 1,3116126), o `not_converged`. El escritor informa cuál de los dos.

2. **Dos notas nuevas de las juntas (F8.10; RM1-B-06, RM1-C-01, RM1-A-07 y RM1-C-02).** Son informativas: no cambian
   el estado ni el FS.
   - **`joint_step`:** alguna base del resultado la gobierna (según `joints::select`) una familia con a = b.
   - **`joint_tie`:** en alguna base, la familia que gobierna y otra del mismo material tienen δ a 1e-9° o menos, y las
     dos difieren en a, en b o en su ley. La regla de E18a no cambia: gobierna la de menor índice.

   Entran en la lista de notas informativas del motor y en `OGS_INFORMATIVE_WARNINGS` de
   `verification/differential/run.py`, para que los checks no cambien. En la web van como avisos, con estos textos:
   - `joint_step`: «Una familia de juntas con A = B (escalón) gobierna parte de la base. Con un escalón, el FS puede
     cambiar varios por ciento con el número de dovelas, y no se acerca de forma monótona. Use A < B, o compare el FS
     con varias particiones (por ejemplo, 50, 100, 200, 400 y 800 dovelas).»
   - `joint_tie`: «En parte de la base, dos familias de juntas forman el mismo ángulo con la base, y gobierna la primera
     de la lista aunque la otra tenga otra resistencia. El FS depende del orden de las familias: si una es más débil,
     revise cuál corresponde y compare el resultado con las familias en el otro orden.»

   Cifras de referencia, medidas por el coordinador en el círculo fijo y con Bishop:

   | Modelo | Dato | 50 | 75 | 100 | 150 | 200 | 300 | 400 a 1600 |
   |---|---|---|---|---|---|---|---|---|
   | Rajo con A = B = 8° (lente C) | FS | 1,39057 | 1,33329 | 1,34738 | 1,36160 | 1,34735 | 1,36158 | 1,35801 |
   | Junta A = B = 3° (lente B) | FS | 1,00370 | — | 0,99450 | — | 0,99447 | — | 0,99456 a 0,99563 |

   Con A < B, en la misma superficie, el FS converge: el rajo con A = 8° y B = 12° da 1,04145, 1,04199 y 1,04200 con 50,
   200 y 1600 dovelas; la junta de la lente B con A = 3° y B = 6° da 0,97629, 0,97676 y 0,97673. El empate: invertir dos
   familias de igual orientación cambia el FS de 0,89990 a 0,14015 (lente C) y de 2,68272 a 0,62444 (lente A).

3. **Barton-Bandis con números extremos (RM1-A-06).** En `nonlinear.rs`, con JRC = 0 el término de rugosidad es 0
   (τ = σ′n·tan φr, con su tangente) sin calcular el logaritmo. Si JCS/σ′n no es finito, el logaritmo se calcula como
   log10(JCS) − log10(σ′n). Con cocientes finitos, la aritmética no cambia: los bits de hoy se conservan.

4. **La medición (RM1-A-02 a RM1-A-05).** No cambia ninguna tolerancia, y `oracle.json` debe reproducirse sin
   diferencias.
   - **(a) La rampa del conversor.** El conversor detecta las bases de una superficie fija cuyo δ cae dentro de una
     rampa (donde la moduladora del conversor está entre 0 y 1 y ogs tiene un escalón), y entonces marca la conversión
     como no equivalente. En una búsqueda, revisa las dovelas críticas de cSlope después del cálculo y, si alguna cae en
     una rampa, marca el check como «referencia no concluyente». Se mide en la batería; se espera 0. Si hay alguna,
     PARA e informa.
   - **(b) El retenido.** El `xfail` estricto de M1-BB-02 solo cubre la causa exacta: Spencer, `not_converged`,
     `no_lambda_root`. Cualquier otro resultado falla. Una prueba unitaria del clasificador lo demuestra con la
     inyección de la lente A (`converged`, FS 1000), que debe fallar.
   - **(c) El cierre del oráculo.** En los checks de superficie fija de la batería con leyes no lineales se mide el
     cierre de cSlope por dovela contra la ley y se informa el mayor. Un check cuyo oráculo no cierra a 1e-3 relativo es
     «referencia no concluyente». Se espera 0 en la batería; si hay alguno, PARA e informa antes de cambiar la
     clasificación.
   - **(d) El muestreo de Barton-Bandis.** Para cada modelo Barton-Bandis de la batería, se mide el error relativo del
     muestreo del conversor en los σ′n de las dovelas del lazo de ogs; debe ser ≤ 0,02 %. Se informa si alguna dovela
     queda bajo el primer nodo del muestreo. La documentación deja de decir «≤ 0,016 %» como cota general: dice que es
     la medida en los modelos de la batería.

5. **La web (RM1-B-02 a B-05, B-07 y C-05; las notas de §2 y las curvas que bajan).**
   - B-02: la tabla de resultados dice «Lazo de σ′n: N pasadas» cuando alguna dovela tiene una ley del lazo nuevo
     (`isNewLoopLaw`), y «Hoek-Brown: N pasadas» en los demás casos, como hoy.
   - B-04: la tabla de verificación muestra el error y la tolerancia con precisión adaptativa: un valor no nulo nunca se
     muestra como 0. El publicado se muestra con todos sus decimales. RocPlane R0 debe mostrar 0,8184254, un error de
     1,36·10⁻⁶ % y una tolerancia de 0,0001 %.
   - B-05: en el PDF, las páginas de continuación de una tabla repiten los encabezados con sus unidades.
   - B-07: al quitar una fila de la curva o una familia, el foco va a la que ocupó su lugar; si no hay, a la anterior;
     si no queda ninguna, al botón de agregar.
   - B-03: el pie del PDF reserva el espacio del número de página y abrevia el título con «…».
   - C-05: en la nota de juntas del PDF, «Con δ ≤ A la base tiene la resistencia de la junta; con δ ≥ B, la de la roca;
     entre A y B se interpola linealmente la resistencia; con A = B hay un escalón.» pasa a «Con δ ≤ A la base tiene la
     resistencia de la junta; con δ ≥ B, la de la roca, y entre A y B se interpola linealmente. Con A = B hay un
     escalón: δ ≤ A es junta y δ > A es roca.»
   - Las notas `joint_step` y `joint_tie` (§2), con sus textos y la ruta al panel de materiales.
   - Diagnósticos agrega tres avisos locales, antes de calcular:
     - una familia con A = B: «Escalón (A = B): el FS puede cambiar varios por ciento con el número de dovelas. Use
       A < B, o compare varias particiones.»;
     - dos familias del mismo material con el mismo buzamiento y el mismo sentido: «Las familias N y M tienen la misma
       orientación: gobierna la de menor número, y la otra no se usa.»;
     - una curva τ–σ′n que baja entre dos puntos: «La curva baja entre σ′n = X y σ′n = Y. Con una curva que baja, el
       resultado del lazo puede no ser único, y el FS puede cambiar con el número de dovelas.»
   - La ayuda del escalón (`helpContent.ts`) deja de recomendar «100 dovelas o más»: «Con A = B, el FS puede cambiar
     varios por ciento con el número de dovelas, y no se acerca de forma monótona (en el ejemplo del rajo con
     A = B = 8°: 1,391 con 50 dovelas, 1,333 con 75 y 1,358 desde 400). Use A < B; si necesita un escalón, compare
     el FS con varias particiones, por ejemplo 50, 100, 200, 400 y 800 dovelas.»

6. **La documentación (después de §1 a §4).**
   - `docs/limitaciones.md`: el escalón con las cifras de §2 y la recomendación nueva; el empate; las curvas que bajan
     (§0); el cierre del lazo (§1); el muestreo y el cierre del oráculo, con las cifras de §4.
   - `docs/formato-ogs-json.md`: las notas `joint_step` y `joint_tie`, y los fragmentos cuyos avisos cambien.
   - `docs/verificacion.md`: las mediciones nuevas de §4.
   - El CHANGELOG es del coordinador.

7. **Fuera de alcance (backlog).**
   - RM1-C-03: un paquete de reproducción con el `.ogs.json` adjunto al PDF. Ya pasaba en la 0.6.0; el PDF lleva el
     SHA-256 del modelo.
   - La regla de peor caso entre familias (E18a §1), que sigue pospuesta.
   - La unicidad del punto fijo con curvas que bajan: se documenta y se avisa, pero no se resuelve.

8. **La versión (RM1-B-01 y RM1-C-04).** `VERSION` es `CARGO_PKG_VERSION`: el motor dirá 0.7.0 con la subida de
   versión, en el commit de la versión, y el PDF ya lleva el SHA-256 del modelo.

9. **Después de la tanda,** una pasada corta de confirmación con Terra, solo sobre los hallazgos corregidos.

### E18m: precisiones de la tanda de correcciones RM1-F (coordinador, 2026-11-29)

1. **La rampa del conversor (precisa E18l §4 (a)).** V2 midió la batería y paró, como pedía E18l: en M1-JNT-04, cuya
   ventana en el marco del deslizamiento está en α = 45° (buzamiento 20° más a = b = 25°), la búsqueda de cSlope deja una
   dovela crítica en α = 45,0000099°, a 9,9·10⁻⁶° dentro de la rampa (45; 45,01). En la superficie fija, la estimación
   previa con 200 dovelas iguales pone una base en 45,0016°, pero las dovelas reales de cSlope quedan en 44,99995°.
   Se decide:
   - **La detección usa las dovelas reales de cSlope, después del cálculo,** en la superficie fija y en la búsqueda. Se
     elimina la estimación previa: cada motor divide la superficie a su modo, y solo las dovelas de cSlope dicen qué
     resistencia usó la referencia.
   - **Una dovela está en la rampa si su α queda dentro del intervalo abierto a más de 1e-4° de sus dos bordes.** A
     menos de 1e-4° de un borde, la moduladora del conversor difiere de la meseta en menos del 1 % del salto, y la dovela
     cuenta como dovela en el borde: es el ruido numérico de una base que geométricamente está sobre el borde, donde
     la regla de ogs (δ ≤ a es junta) coincide con la meseta de la junta. Cada check informa también sus dovelas en el
     borde.
   - Un check con alguna dovela en la rampa es «referencia no concluyente». En la batería se espera 0; las dovelas en
     el borde se informan y no cambian la clasificación.
   - La prueba con `step_44.999` de la lente A sigue valiendo: en el marco del deslizamiento, su tramo horizontal tiene
     α = 0° y la rampa de la junta es (−0,009°; 0,001°), así que sus 8 dovelas quedan 1e-3° dentro de la rampa, y la
     referencia queda no concluyente. (V2 corrigió la primera redacción, que confundía α con δ = 45°.)
2. **Cifras de la medición (E18l §4, medidas por V2 en la batería).**
   - **Rampa:** 0 dovelas en la rampa en todos los checks. En el borde (a menos de 1e-4°): JNT-01 y JNT-03, una en
     cada uno de sus 4 checks (α = 18,0000107°; 18,000067° en la búsqueda de Spencer); JNT-04, una en cada check
     (α = 44,9999496°, y 45,0000099° en la búsqueda de Spencer); JNT-02, ninguna.
   - **Cierre del oráculo,** máximo relativo por modelo en superficie fija: CUR-01 2,2·10⁻¹⁶, CUR-02 9,95·10⁻⁴ (Bishop),
     CUR-03 1,45·10⁻⁴, BB-01 2,9·10⁻⁴, BB-02 9,3·10⁻⁴ y BB-03 2,7·10⁻⁴. Ninguno pasa de 1e-3.
   - **Muestreo de Barton-Bandis** en las σ′n del lazo de ogs: BB-01 0,0077 %, BB-02 0,0147 % y BB-03 0,0048 %, sin
     dovelas bajo el primer nodo.

### E18n: la identidad de la web y las correcciones del PDF (coordinador, 2026-11-29)

Las compuertas de `4989d68` dan todo en verde salvo dos cosas de la web. La primera es la prueba que compara la lista
de E6 con `warnings.ts`, que W3 arregla en su tanda 2. La segunda: los guiones de identidad `identity.v07.mjs` e
`identity.v08.mjs` dan 2 diferencias cada uno. Las dos son el PDF, sin comprimir y comprimido, del modelo
`no_circular_v06`: 354 101 bytes frente a 354 767. El motor no es la causa (la identidad del CLI da 0 diferencias en 228
modelos), sino las correcciones del PDF de RM1-B-05 (encabezados repetidos en las continuaciones) o RM1-B-03 (el pie con
el título abreviado), que valen para todos los PDF.

1. **Son excepciones declaradas de la identidad,** como RCM-B-06 (E17f §2): las dos correcciones mejoran también los
   PDF de los modelos sin campos v0.8, y no se restringen a la v0.8.
2. **Una excepción solo vale donde su causa existe:** una tabla que pasa de página (B-05) o un título que no cabe en el
   pie (B-03). El guion la informa como `EXCEPCIÓN E18n (RM1-B-05: …)` o `(RM1-B-03: …)`, con el modelo y la tabla o el
   título, y la cuenta aparte, como las de E17f §2.
3. **Comprobación:** con las reglas anteriores (sin repetir encabezados y sin abreviar el título), los guiones deben dar
   0 diferencias. Así se demuestra que no hay otra causa.

### E18o: hallazgos de la confirmación RM1C (coordinador, 2026-11-29)

La confirmación (Terra, sobre `6d2e815`) se cortó a los 22 minutos por el límite de uso del proveedor, con el informe
parcial en «NO CONFIRMADAS». Lo que alcanzó a medir:

- **Confirmado:** RM1-A-01 (`scaled_positive`: cierre relativo 0,0797 → 4,5·10⁻⁵, 0,9998617 en 30 pasadas; `weighted`:
  0,0302 → 1,05·10⁻⁵, 1,3116115 en 33), RM1-A-04 (la inyección con FS 1000 falla) y RM1-A-06 (JRC 0 y JCS 1e308 dan el
  FS de Mohr-Coulomb, 1,4423562). Sin efectos secundarios del cierre: 24 modelos razonables (Hoek-Brown, Barton-Bandis y
  curvas monótonas, con y sin `ru`) × 5 métodos, todos `converged` antes y después y sin pasadas extra; 250 modelos
  Hoek-Brown idénticos; los dos ejemplos del repositorio, con el mismo FS. Las notas `joint_step` y `joint_tie` salen
  donde corresponde y no con familias idénticas ni con buzamientos distintos.
- **Dos hallazgos nuevos,** reproducidos por el coordinador:

1. **RM1C-01, MEDIA: la tolerancia de borde de E18m §1 está del lado equivocado.** El escalón está en δ = a (δ ≤ a es
   junta y δ > a es roca), y la rampa del conversor queda entera del lado de la roca, en δ ∈ (a; a + 0,01°). En toda la
   rampa el contrato dice roca. Junto al borde δ = a la moduladora del conversor vale casi lo de la junta, que es la
   **mayor** discrepancia, no ruido: E18m §1 razonó mal. En `edge_44.99995` de la confirmación (a = b = 44,99995°, 8 bases
   horizontales con δ = a + 5·10⁻⁵°), ogs da 2,65163 (roca, correcto) y cSlope 2,03802 (casi junta). El check sale FALLA,
   y las dovelas cuentan «en el borde». Al revés, un error de ogs del mismo tipo (junta en δ apenas mayor que a) pasaría
   el check. **Reemplaza a E18m §1:**
   - Hay dos representaciones del escalón. **R+**, la de hoy: cada rampa del lado de la roca de su borde. **R−**: cada
     rampa del lado de la junta, en δ ∈ (a − 0,01°; a). Toda dovela queda exacta en al menos una de las dos: una con
     δ = a es junta en las dos, una en (a; a + 0,01°) es exacta en R− y una en (a − 0,01°; a) es exacta en R+.
   - **Procedimiento por check.** Se corre cSlope con R+. Si ninguna de sus dovelas tiene δ dentro (abierto) de una rampa
     de R+, la referencia es esa. Si no, se corre con R−, y si ninguna de las dovelas de esa corrida tiene δ dentro de una
     rampa de R−, la referencia es la de R−. Si las dos corridas tienen dovelas en rampa, el check es «referencia no
     concluyente». **No hay tolerancia angular.** Cada check informa la representación usada.
   - **La batería.** Se espera que solo cambie la búsqueda de Spencer de M1-JNT-04 (su dovela en α = 45,0000099°, dentro
     de la rampa de R+), a R−, sin cambiar su veredicto. `oracle.json` se regenera solo en los checks que cambien de
     representación, informando el FS de antes y el de ahora. Si cambia otro check o un veredicto, PARA e informa.
   - **Pruebas.** `edge_44.99995` usa R− y queda OK frente a ogs. `step_44.999` de la lente A también pasa a R− y queda
     OK (reemplaza la prueba de E18m §1, que lo esperaba no concluyente). Un modelo con dovelas en las rampas de las dos
     representaciones queda no concluyente.
2. **RM1C-02, MEDIA: la excepción E18n compara solo el texto del PDF.** `identity.e18n.mjs` acepta una diferencia si el
   texto de `pdftotext` difiere solo en encabezados repetidos o en un pie con «…». Un cambio del dibujo, que no es texto,
   pasa entonces como excepción si viene junto con un encabezado repetido: el sondeo `pdf_probe2.mjs` de la confirmación
   mueve una línea de la figura de 80 a 250 puntos y la excepción lo acepta. **Reemplaza a E18n §2:**
   - `pdf.ts` recibe una opción, solo para los guiones de identidad e inalcanzable desde la interfaz, que dibuja con las
     reglas anteriores: sin repetir encabezados y sin abreviar el pie. Por defecto, el comportamiento de hoy.
   - Una diferencia del PDF es excepción E18n **solo si** el PDF del árbol actual dibujado con esa opción es igual, byte a
     byte, al de la base (sin comprimir y comprimido, con el reloj y el azar fijos). El análisis del texto se conserva
     solo para nombrar la causa.
   - Prueba: el sondeo de la confirmación (un encabezado repetido más un cambio de la figura) da DIFERENTE.

3. **Lo que falta confirmar,** cuando vuelva la cuota (la pasada se repite sobre el commit con estas correcciones): las
   dos correcciones de arriba y, en Chrome, RM1-B-02 a B-05, B-07 y C-05.

### E18p: el borde δ = a en la representación R− (coordinador, 2026-11-29)

V2 encontró, al implementarla, un error en E18o §1: con R−, en δ = a la moduladora ya vale 1 (roca), y el contrato dice
junta (δ ≤ a). No es cierto que una dovela con δ = a sea exacta en las dos representaciones: solo lo es en R+. Y el
caso no es raro, porque una base horizontal con buzamiento igual a a cae justo en δ = a. Con la regla de E18o §1
(intervalo abierto), en R− esa dovela no se marca, y la referencia queda mal sin aviso. **Reemplaza la definición de
«dovela en rampa» de E18o §1:**

1. **Dovela no exacta.** Una dovela de cSlope es no exacta en una representación cuando el valor de la moduladora en su
   α no es el del contrato. El valor de la moduladora se calcula interpolando sus puntos, como lo hace cSlope. El del
   contrato es el factor de la junta si δ ≤ a, con δ calculado como lo calcula el motor, y 1 si no. Se comparan los dos
   valores sin tolerancia. Así quedan cubiertas las rampas abiertas y los extremos, en las dos representaciones.
2. **El procedimiento es el de E18o §1, con «no exacta» en vez de «en rampa».** Se usa R+ si ninguna dovela de su
   corrida es no exacta; si no, R− con la misma condición; y si las dos fallan, la referencia no es concluyente.
3. **Prueba nueva.** Un modelo con bases horizontales en δ = a y con otra dovela dentro de la rampa de R+ (por ejemplo,
   buzamiento 45°, a = b = 45° y un tramo de la polilínea a δ = a + 0,005°) queda no concluyente: R+ falla por la
   dovela en la rampa y R− por las horizontales. Con la regla de E18o §1, ese modelo se aceptaba en R−.

### E18q: hallazgos de la segunda pasada RM1C-2 (coordinador, 2026-11-29)

La segunda pasada (Terra, sobre el commit de la versión `4c6e068`, 26 minutos) dio «no confirmadas». Confirmó con
ejecuciones propias, en el CLI y en Chrome:
- RM1-B-01 y C-04: el CLI, la salida, la web y el PDF dicen 0.7.0;
- B-02, B-03, B-04, B-06/C-01, B-07, A-07/C-02 y C-05;
- A-03;
- `edge_44.99995` y `step_44.999` con R−;
- E18o §2 en su prueba;
- un barrido de 140 combinaciones de espejo, con un |ΔFS| relativo máximo de 6,84·10⁻⁶.

Quedan cinco hallazgos nuevos, todos reproducidos por el coordinador o leídos en el código:

1. **RM1C2-02, ALTA: las dovelas de un mismo tramo recto se clasifican distinto en el borde δ = a.** El motor calcula
   la inclinación de cada dovela con sus extremos interpolados, y el redondeo cambia el último dígito de una dovela a
   otra. Con A = B y un tramo cuyo δ es igual a a, unas dovelas quedan como junta y otras como roca. Ejemplo
   `boundary-threshold` de la pasada: el tramo (30, 4)–(38, 5) tiene δ = 7,874983651098202° < a = 7,874983651098203°,
   así que es junta entero; una de sus 14 dovelas sale roca. El FS da 1,02653, frente a 0,98797 con a + 10⁻¹²° y
   0,98797 en cSlope. **También pasa con números redondos** (E3, reproducido por el coordinador): un brazo a 45° con
   buzamiento 53° hacia la derecha y a = b = 8 (δ = 8° exacto), con 40 dovelas, deja 19 de las 23 dovelas del brazo
   como junta y 4 como roca. El FS de Janbu pasa de 41,75773 a 41,60574 al corregirlo. Una primera versión de esta
   enmienda la había bajado a MEDIA porque «las geometrías redondas son exactas»: era falso. La corrección:
   - **Motor:** en una superficie polilínea, la junta de una dovela se elige con la inclinación del **tramo original**
     de la polilínea donde está su base (`atan2` de los dos vértices del tramo), igual para todas sus dovelas. El
     `alpha` de la dovela y todo lo demás no cambian, de modo que la identidad con la 0.6.0 sigue siendo de 0
     diferencias. En un círculo, la inclinación sigue siendo la de cada dovela. Prueba: con `boundary-threshold`, las
     14 dovelas del tramo son junta y el FS es el de a + 10⁻¹²° (0,9879677).
   - **Medición:** un check con una junta A = B es «referencia no concluyente (borde numérico)» si alguna base de
     cSlope tiene |δ − a| ≤ 1·10⁻⁹°. Es la única tolerancia angular del contrato, y no esconde ninguna física: a esa
     distancia los dos programas pueden redondear hacia lados distintos. E18o §1 rechazó una tolerancia de 10⁻⁴°, que
     sí escondía una discrepancia real.
2. **RM1C2-05, MEDIA: la medición del cierre deja fuera las dovelas en tracción.** `m1_medicion.py` las cuenta, pero no
   compara su resistencia con la regla de tracción del contrato (F8.2 y F8.3). Una curva con τ(0) = 3 y ru = 0,65 da
   «OK» aunque cSlope aplica 1,906 en una dovela con σ′n = −1,215, donde el contrato da 3. **Corrección:** en las
   dovelas con σ′n ≤ 0 de una ley no lineal, se compara lo que cSlope aplica con la regla de tracción del contrato. Si
   difiere en más de 1·10⁻³ relativo, o si no se puede medir, la referencia no es concluyente.
3. **RM1C2-01, BAJA: la primera fila de cada continuación sale en negrita.** Al repetir el encabezado, `pdf.ts` no
   restablece la fuente de los datos. **Corrección:** restablecerla, con una prueba del estilo de esa fila. Con
   `previousRules` no se repite el encabezado, de modo que E18n §3 se mantiene.
4. **RM1C2-03, MEDIA: la excepción E17f §2 (RCM-B-06, de la 0.6.0) acepta cualquier diferencia** del PDF o del informe
   estructurado cuando el método de la figura cambia. La pasada pintó de blanco un trazo negro y la excepción lo aceptó.
   **Corrección, como E18o §2:** `previousRules` también dibuja la figura con la regla anterior a RCM-B-06 (el primer
   método convergido), en el PDF y en el informe estructurado. La excepción E17f vale solo si esa salida es igual byte
   a byte a la de la base. Prueba negativa: la inyección de la pasada da DIFERENTE.
5. **RM1C2-04, BAJA: sin `pdftotext`, `identityE18n.ts` se cae con `ENOENT`** en vez de dar la causa genérica que
   documenta. **Corrección:** capturar el error después de comparar los bytes, con una prueba con `pdftotext` ausente.

**Sin cambios de tolerancias ni de veredictos de la batería.** Si una corrección cambia un FS de la batería, de los
casos publicados o de la identidad, o un veredicto, el escritor PARA.

**E18q §2 bis (coordinador, 2026-11-29): la referencia se hace exacta en tracción.** Con la regla de §2, la batería
tiene una sola dovela en tracción con ley no lineal: M1-CUR-02 con Bishop, en la búsqueda y en el círculo fijo. Ahí
cSlope aplica 2,80591 con σ′n = −0,547769, y el contrato da 3. Esos dos checks quedarían no concluyentes. En vez de
retenerlos, el conversor representa la ley del contrato en tracción: agrega a la curva que recibe cSlope (`shear_normal`
y el muestreo de Barton-Bandis) un punto lejano con σ′n negativo y τ igual a la regla de tracción (τ(0) acotado a ≥ 0
en la curva, F8.3, y 0 en Barton-Bandis, F8.2). Con ese tramo plano, la regla de tangente de cSlope da en tracción lo
mismo que el contrato, y nada cambia para σ′n ≥ 0. `oracle.json` se regenera solo en los checks con dovelas en
tracción, y su veredicto no puede cambiar. La regla de §2 se mantiene como red para lo que no pueda representarse.

**E18q §2 ter (coordinador, 2026-11-29): el cierre del oráculo en tracción.** Con el ancla, la ley de cSlope en tracción
es la del contrato, pero su lazo no cierra: promedia c y tan φ en cada pasada y se detiene cuando F converge a 1e-4,
antes de que la tangente del tramo plano llegue a 0. En M1-CUR-02 con Bishop alcanza una sola pasada, con
tan φ = 0,177 y una resistencia de 2,8955 frente a 3 (0,84 %). El FS de cSlope pasa de 1,117258 sin ancla a 1,117319
con el ancla. **Por eso, en los checks con dovelas en tracción de una ley no lineal, cSlope corre con una tolerancia más
estricta,** la mayor entre 1e-6 y 1e-9 con la que esa dovela cierre a ≤ 1e-4 relativo, la cota del motor (E18l §1). La
tolerancia de los demás checks no cambia. Si con 1e-9 no cierra, el check se retiene con su causa.

**E18q §2 quater (coordinador, 2026-11-29): CUR-02 Bishop se retiene.** El lazo de tangentes de cSlope compara contra
una constante fija, `HB_TOLERANCE = 1e-4` (`solvers.rs`). `analysis.tolerance` solo gobierna su solver de λ, y la
tolerancia del lazo no se puede ajustar desde el conversor: con el ancla y tolerancias de 1e-5 a 1e-9, CUR-02 fijo da
lo mismo (φ = 10,046699° y resistencia 2,895498 frente a 3). **Se quita el ancla de §2 bis**, que no vuelve exacta la
referencia. M1-CUR-02 Bishop, en la búsqueda y en el círculo fijo, queda «referencia no concluyente» por la ley de
tracción (§2): una dovela con σ′n = −0,547769, donde cSlope aplica 2,80591 y el contrato da 3. Esos dos checks se
retienen con esa causa exacta, como M1-BB-02 (E18i), en `cases_m1/hold.json`, y quedan como xfail estricto. La
sensibilidad medida es chica: el FS de cSlope pasa de 1,117258 a 1,117319 cuando la resistencia de esa dovela sube de
2,806 a 2,896. Pero la referencia no es exacta, y se declara así. La batería M1 queda con 63 OK y 3 retenidos.

**E18q §4 bis (coordinador, 2026-11-29): qué prueba la identidad y qué no.** W3 mostró que la prueba negativa de §4 no
se puede cumplir por identidad. La inyección de la pasada cambia el PDF por defecto después de generarlo, y no toca
ningún camino de código. La comparación por bytes con `previousRules` prueba que todo lo que no es la regla nueva quedó
igual que en la base: un defecto en código común aparece en las dos salidas y da DIFERENTE. Lo que solo dibuja la
regla nueva (la figura del método que rige, el encabezado repetido, el pie abreviado) no tiene contra qué compararse en
la base, y se prueba con pruebas propias. RM1C2-01 es justo un defecto de esa clase. Por eso:

1. **§4 se aplica como lo hizo W3:** la excepción E17f vale solo si la salida con `previousRules` es igual byte a byte
   a la de la base. Las 15 de hoy lo cumplen.
2. **La prueba negativa se reemplaza por tres:**
   - (a) un defecto inyectado en código común (una primitiva de dibujo que usan las dos reglas) da DIFERENTE;
   - (b) cuando la regla nueva y la anterior eligen lo mismo, las dos salidas son iguales byte a byte: un modelo donde
     el método que rige es el primero que converge, y un informe sin tablas que pasen de página y con un título corto;
   - (c) la figura de un método es la misma, en sus operaciones de dibujo, la elija la regla nueva o la anterior.
3. **Los documentos de identidad** (`docs/verificacion.md` y los comentarios de los guiones) dicen esto con una frase:
   la identidad cubre lo que no cambió, y lo nuevo se cubre con sus pruebas.

**E18q §2 quinquies (coordinador, 2026-11-29).** El retenido de CUR-02 Bishop exige, además de la causa exacta de
tracción, que la comparación de FS pase con el criterio del check: búsqueda de un lado, FS_ogs ≤ 1,01·FS_cSlope (hoy
1,109958 frente a 1,117258, −0,65 %), y fija |Δ| ≤ 0,5 % (hoy 1,117437 frente a 1,117258, +0,016 %). Así, el FS de
ogs sigue vigilado aunque la referencia no sea exacta.

### E18r · La prolongación y el recorte de una polilínea heredan la inclinación del tramo declarado (RM1C3-01)

**Coordinador, 2026-11-29. Hallazgo de la tercera pasada RM1C-3 (Terra), reproducido por el coordinador con los dos
binarios. Severidad ALTA, como RM1C2-02, del que es un caso que E18q §1 no cubrió.**

E13c ajusta una polilínea fija al terreno: la **prolonga** a lo largo de su tramo extremo hasta el primer cruce con el
terreno, o la **recorta** en ese cruce, y el informe lleva la polilínea ajustada. La corrección de E18q §1 toma la
inclinación de cada tramo de la polilínea ajustada. La prolongación es un tramo nuevo, y su inclinación sale de sus
extremos, ya redondeados, así que puede diferir en el último dígito de la del tramo declarado que prolonga. Ejemplo de
la pasada, `fit-unsafe.json`: una junta A = B con a a 7,3·10⁻¹⁶° sobre el δ del último tramo declarado, que se
prolonga hasta el terreno. Las 4 dovelas del tramo declarado quedan como junta, y las 11 de su prolongación como roca.
El FS de Spencer da 1,08150, frente a 0,98797 con a + 10⁻¹⁰° (las 15 como junta); con la 0.7.0 anterior daba 1,12412.
El espejo da lo mismo.

**Regla.** Cada tramo de la polilínea ajustada lleva la inclinación del tramo declarado del que sale: la prolongación
de un extremo, la del tramo extremo que prolonga; un tramo recortado, la suya, aunque cambie su extremo; un tramo
declarado intacto, la suya. La inclinación de un tramo declarado se calcula una vez, con sus dos vértices declarados.
Vale para toda polilínea que pase por el ajuste de E13c, incluidas las de la búsqueda no circular si pasan por él.
Los círculos no cambian. En la medición no cambia nada: el borde numérico de E18q §1 ya vuelve no concluyente la
referencia de estos casos.

**E18r §2 (coordinador, 2026-11-29): la regla quedó así, y un límite del borde exacto.** Cada tramo de la polilínea
ajustada toma la inclinación del tramo declarado que contiene su punto medio; una abscisa más allá de los extremos
declarados cuenta como el tramo extremo. La búsqueda no circular pasa por el ajuste solo con su ganador, y recibe la
misma regla. Las prolongaciones de E13c son colineales con su tramo extremo (a ≤ 2,2·10⁻¹⁶ rad en unos 270 casos
muestreados por E3). **Límite:** el motor lee los números del `.ogs.json` con el lector rápido de `serde_json`, que
puede quedar a 1 ulp del valor correctamente redondeado (por ejemplo, 36.901954838789756). En el borde exacto δ = a,
la clase de una base puede depender de ese último dígito, y otro programa que lea el mismo archivo puede clasificarla
distinto. No se cambia en la 0.7.0: es el lector de todas las versiones anteriores, y cambiarlo exige volver a medir la
identidad con la 0.6.0. Queda declarado: la medición vuelve no concluyente |δ − a| ≤ 1·10⁻⁹° (E18q §1), y el aviso
`joint_step` recomienda A < B.

### E18s · Arbitraje de la revisión RM1C-3b (Terra, solo el motor)

**Coordinador, 2026-11-29. La revisión se hizo sobre `7ada10b` y dio «no confirmadas», con dos hallazgos nuevos que el
coordinador reprodujo. Las decisiones sobre RM1C3B-01 son del usuario.**

- **Confirmado con ejecuciones propias:**
  - RM1C3-01 (E18r), en la prolongación, el recorte, las dos puntas a la vez, el espejo y la polilínea ganadora de la
    búsqueda no circular;
  - RM1C2-02 (E18q §1), con una clase por tramo en el brazo a 45° con 15, 40, 80 y 120 dovelas;
  - los círculos dan lo mismo, bit a bit, en los tres binarios de la 0.7.0;
  - las polilíneas sin juntas dan lo mismo que en la 0.6.0;
  - t sigue la regla del contrato con A < B, con dos materiales y dos familias.
- **RM1C3B-01, MEDIA y preexistente** (el revisor la dio ALTA). El filtro final de nodos de las dovelas descarta un vértice
  que queda a menos de `min_width` (1·10⁻⁹ del ancho del modelo) de un extremo de la superficie. Ese filtro existe
  desde la 0.1, y las polilíneas, desde la 0.3. La primera dovela queda como una cuerda que salta ese vértice.
  - Solo se alcanza cuando el ajuste de E13c deja un tramo extremo más angosto que `min_width`. En la práctica, eso es
    un tramo casi vertical escrito con un Δx diminuto (el modelo de la pasada usa 1·10⁻⁷ m).
  - Sin juntas, la 0.6.0 da lo mismo: FS 1,006886762681208, con la misma cuerda. M1 no lo vuelve más alcanzable: la
    junta de esa dovela es la del tramo de su punto medio.
  - **Decisión del usuario:** se declara en la 0.7.0 y se corrige en la versión siguiente, con su medición de identidad
    frente a la 0.6.0. Recomendación: en caras casi verticales, usar Δx ≥ 1 mm.
- **RM1C3B-02, MEDIA, se declara.** El error de 1 ulp del lector (E18r §2) se amplifica como ulp/L en un tramo de
  longitud L. Con coordenadas de decenas de metros, supera la banda de 1·10⁻⁹° de la medición en tramos de menos de unos
  0,4 mm. En el modelo de la pasada (un tramo de 2·10⁻⁷ m), la clase de una base cambia a 5·10⁻⁷° del borde. La banda no
  cambia, y la batería no tiene tramos así. cSlope no encuentra superficie en ese modelo, así que no hubo una falsa
  aceptación.
- **El PDF y la identidad** (RM1C2-01, 03 y 04) siguen sin confirmación externa. La decisión de cómo revisarlos está
  pendiente del usuario, porque Antigravity no tiene cuota.

### E18t · Arbitraje de la revisión RM1C-3p (Terra, el PDF y la identidad)

**Coordinador, 2026-11-29. La revisión se hizo sobre `626ed9c` y dio «confirmadas con observaciones». El coordinador
reprodujo RM1C3P-01 leyendo la prueba.**

- **Confirmado con ejecuciones propias:**
  - RM1C2-04: sin `pdftotext`, los guiones terminan con la causa genérica después de comparar los bytes;
  - RM1C2-01: la primera fila de cada continuación sale en la fuente normal, en el modelo de la pasada anterior y en
    7 continuaciones de 4 tablas de un caso propio;
  - en los tres guiones, la excepción de la figura exige que la salida con `previousRules` sea igual byte a byte a la
    de la base, y un defecto común de dibujo da 18 diferencias y código 1;
  - la interfaz no genera informes con `previousRules`.
- **RM1C3P-01, MEDIA: la prueba (a) de §4 bis pasa por construcción.** La salida limpia se genera sin compresión, y las
  dos con el defecto, con la compresión por defecto. Las desigualdades de bytes se cumplen aunque no haya defecto. Se
  corrige la prueba:
  - las tres salidas se generan con la misma compresión, para las dos compresiones;
  - un control positivo: sin el defecto, la salida limpia, la salida por defecto y la de `previousRules` son iguales
    byte a byte (en un caso donde las dos reglas eligen lo mismo), y la salida con el espía sin cambios es igual a la
    limpia;
  - con el defecto, las dos difieren de la limpia.
- **RM1C3P-02, MEDIA: la prueba (c) de §4 bis solo cubre la figura de Bishop.** Un defecto exclusivo de la regla nueva en
  la figura de otro método no tiene contra qué compararse en la base: es el límite que declara §4 bis, y la prueba (c) lo
  cubría para un solo método. Se extiende a cada método del informe que tenga dovelas. Para cada método, en dos
  entradas, una donde solo lo elige la regla anterior y otra donde solo lo elige la nueva, las operaciones de dibujo de
  la figura deben ser iguales. Lleva el control de que otro método da otra figura. Si hay un modelo de prueba con
  superficie polilínea, se agrega también.
- Solo cambian pruebas: el código del informe y de los guiones no cambia.
