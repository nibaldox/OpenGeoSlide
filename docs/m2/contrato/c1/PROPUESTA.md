# M2-C1 · Propuesta de tipos, dominios, generador y errores (insumo de la enmienda E19a)

> Redactor M2-C1. Solo lectura sobre el producto; todo lo escrito está en `docs/m2/contrato/c1/`.
> Base: `m2-integracion` (motor v0.7.0, formato v0.8). Marcas: **[verificado]** = leído en el código o medido con la
> implementación de referencia (`ref_prob.py`, sondas en `sondas/`); **[propuesta]** = decisión que el contrato debe
> congelar; **[pedido]** = decisión que le toca al coordinador (resumen en §9).
> Rutas del producto: relativas al repo. CLI de identidad: `~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs`.

## 0. Estado

| § | Contenido | Estado |
|---|---|---|
| 1 | Dominios de F9.2.1 contra la validación del motor | listo |
| 2 | Generador de contador, conversión a (0, 1), Φ⁻¹ y Φ | (se completa con las sondas) |
| 3 | Cópula, LHS e Iman-Conover: decisiones de diseño | (se completa con las sondas) |
| 4 | SE de β por el método delta (criterio de F9.9) | (se completa con las sondas) |
| 5 | Tipos Rust, TS y fragmento de JSON Schema 0.9 | listo (borrador a compilar) |
| 6 | Textos de error `InvalidModel` y códigos | listo |
| 7 | Enganche `prepare`/`run_prepared` y re-resolución de un material | listo |
| 8 | Cifras medidas | (se completa con las sondas) |
| 9 | Decisiones pedidas al coordinador | parcial |
| 10 | Líneas propuestas para el CHANGELOG | pendiente |

---

## 1. Dominios de F9.2.1 contra la validación actual del motor

Cada dominio de F9.2.1 es el rango que el motor ya acepta para el campo, o uno más estricto. El motor no valida una
muestra (parchea valores ya validados), así que el dominio de la variable **debe ser un subconjunto de lo que el motor
acepta**: si no, una muestra caería en un valor que `validate_document` habría rechazado.

| Parámetro | Dominio de F9.2.1 | Validación del motor (cita) | Veredicto |
|---|---|---|---|
| `unit_weight` | (0, ∞) | `crates/ogs-core/src/strength.rs:760` (`is_finite() && > 0.0`) | igual |
| `cohesion` (`mohr_coulomb`) | [0, ∞) | `strength.rs:552` (`is_finite() && >= 0.0`) | igual |
| `undrained_strength` | [0, ∞) | `strength.rs:578` (`is_finite() && >= 0.0`) | igual |
| `friction_angle` | [0, 89] | `strength.rs:559` (`(0.0..90.0).contains`) → [0, 90) | **más estricto**: sirve. El cierre en 89° evita `tan φ → ∞` (`strength.rs:797`, `phi.to_radians().tan()`; tan 89° = 57,29). |
| `ru` | [0, 1) | `strength.rs:778` (`(0.0..1.0).contains`) | igual (extremo superior abierto) |
| `ucs` | (0, ∞) | `strength.rs:629` (`is_finite() && > 0.0`) | igual |
| `gsi` | [5, 100] | `strength.rs:636` (`(0.0..=100.0).contains`) → **[0, 100]** | **discrepa**, ver nota 1 |
| `mi` | (0, ∞) | `strength.rs:643` (`is_finite() && > 0.0`) | igual |
| `disturbance` | [0, 1] | `strength.rs:650` (`(0.0..=1.0).contains`) | igual |
| `kh` | [0, 1) | `loads.rs:859` (`(0.0..1.0).contains`) | igual |
| `piezometric_shift` | sin dominio | `geometry.rs:73-95` (`resolve_water`): finita y x creciente; el desplazamiento solo mueve y | igual (sin dominio) |

Notas:

1. **`gsi`.** El motor acepta GSI en [0, 100] (`strength.rs:636`, y el esquema 0.8 dice lo mismo). Con el dominio [5, 100]
   un modelo válido con GSI = 3 y una variable `gsi` tendría la media **fuera** del dominio de truncamiento. **[propuesta]**
   usar [0, 100] (el del motor). Si el coordinador mantiene [5, 100], el texto de error de §6 (E-13) ya cubre «media fuera
   del dominio». **[pedido]**.
2. **Extremo abierto.** «El siguiente flotante representable» es `nextafter(0, +∞) = 5e-324` para (0, ∞) y
   `nextafter(1, −∞) = 1 − 2⁻⁵³` para `ru` y `kh`. `ref_prob.py` lo implementa con `math.nextafter` y la sonda
   `sondas/s05_truncamiento.py` lo ejercita. En Rust: `f64::from_bits(1)` y `f64::from_bits(1.0_f64.to_bits() - 1)`.
3. **`friction_angle` bajo `analysis.strength_state = "residual"`.** `resolve_materials` usa el par residual
   (`strength.rs:789-795`) en lugar del de pico. Para que «el análisis determinista es el análisis en la media» siga
   siendo cierto, `cohesion` y `friction_angle` de un material `mohr_coulomb` con `residual` apuntan al **par que el
   análisis usa**: bajo `residual`, `residual.cohesion` y `residual.friction_angle`. El dominio no cambia. La regla
   «residual ≤ pico» (`loads.rs:455-460`) es del documento, no de la muestra: una muestra no la revalida
   (ver §7). **[propuesta]** + **[pedido]** (el contrato no lo dice).
4. **`undrained_strength` con perfil.** Con `strength_datum` y `strength_gradient`, `undrained_strength` es el Su en la
   cota de referencia y el perfil lo suma (`strength.rs:443`: `Su = cohesion + (datum − y)·gradiente`). La variable
   **desplaza el perfil entero**, no solo el valor puntual. Es lo natural (la variable es el parámetro del campo) y
   queda documentado. **[propuesta]**
5. **`unit_weight` y `unit_weight_sat`.** Una muestra de `unit_weight` no toca `unit_weight_sat` (`strength.rs:766-773`):
   si un material trae ambos, el saturado queda fijo. Hay que documentarlo (un `unit_weight` muestreado puede quedar sobre
   el saturado). **[pedido]** (¿aviso o regla?).

### 1.1 Qué parámetros admite cada `model` (de `strength.rs:536-740`)

| `model` | Variables admitidas en v0.9 |
|---|---|
| `mohr_coulomb` | `unit_weight`, `cohesion`, `friction_angle`, `ru` |
| `undrained` | `unit_weight`, `undrained_strength`, `ru` * |
| `hoek_brown` | `unit_weight`, `ucs`, `gsi`, `mi`, `disturbance`, `ru` * |
| `shansep`, `barton_bandis`, `shear_normal` | solo `unit_weight` ** |

\* F9.0 dice «`ru` de `mohr_coulomb`». El motor admite `ru` en cualquier modelo (`validate_model_fields` no lo prohíbe en
ninguno, `strength.rs:536-740`). **[propuesta]** admitir `ru` solo en `mohr_coulomb` (literal de F9.0).
\*\* F9.0 dice «`unit_weight` de cualquier material» y, a la vez, deja fuera «variables sobre `shansep`, `barton_bandis`,
`shear_normal`». **[propuesta]** leerlo como «el parámetro `unit_weight` sí, cualquier otro de esos modelos no». **[pedido]**.

El resto de los campos (`strength_datum`, `strength_gradient`, `strength_limit`, `shansep.*`, `phi_r`, `jrc`, `jcs`,
`strength_curve`, `anisotropy`, `joints`, `residual.*`) no admite variable: error E-07.

---

## 2. Generador de contador, conversión a (0, 1), Φ⁻¹ y Φ

(se completa tras las sondas)

## 3. Cópula, LHS e Iman-Conover

(se completa tras las sondas)

## 4. SE de β por el método delta

(se completa tras las sondas)

---

## 5. Tipos propuestos

Forma de entrada: la de F9.1, sin cambios. Convenciones que sigue el repo (`crates/ogs-core/src/model.rs`):
`#[serde(deny_unknown_fields)]` en todo objeto; opcionales con `#[serde(default, skip_serializing_if = "Option::is_none")]`;
un `null` cuenta como ausente (como `cohesion` en `schema/ogs-0.8.schema.json`: `"type": ["number", "null"]`);
enumeraciones `snake_case`; salida solo `Serialize`.

### 5.1 Rust · entrada (`crates/ogs-core/src/model.rs`, junto a `SeismicSettings`, línea 834)

```rust
/// Versión que admite `analysis.probabilistic` (F9.1).
pub const FORMAT_VERSION_V09: &str = "0.9";

/// `analysis.probabilistic` (v0.9, F9.1). Exige version "0.9". Al menos uno de `reliability` y `sensitivity`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProbabilisticSpec {
    pub variables: Vec<ProbVariable>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub correlations: Vec<ProbCorrelation>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reliability: Option<ReliabilitySpec>,
    /// `{}` activa la sensibilidad con los valores por omisión (11 puntos, ±2 sd).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sensitivity: Option<SensitivitySpec>,
}

/// Una variable aleatoria (F9.2). La media es el valor del campo apuntado; no hay campo `mean`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProbVariable {
    pub id: String,
    pub target: ProbTarget,
    pub dist: ProbDist,
    /// `normal` y `lognormal`: obligatoria, finita y > 0. `uniform` y `triangular`: no se admite.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sd: Option<f64>,
    /// `uniform` y `triangular`: obligatorios, con min < max. `normal` y `lognormal`: truncamiento opcional, absoluto.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
}

/// Exactamente una de las tres formas: `{material, param}`, `{water}` o `{seismic}`. Es un registro plano (no una
/// enumeración sin etiqueta) para dar mensajes en español propios; `prob::validate` impone «exactamente una forma».
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProbTarget {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub material: Option<String>,
    /// `unit_weight` | `cohesion` | `friction_angle` | `ru` | `undrained_strength` | `ucs` | `gsi` | `mi` | `disturbance`.
    /// Es texto (no enumeración) para decir «este parámetro existe, pero no admite variable en v0.9» (E-07).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub param: Option<String>,
    /// Solo `"piezometric_shift"`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub water: Option<String>,
    /// Solo `"kh"`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seismic: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProbDist { Normal, Lognormal, Uniform, Triangular }

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProbCorrelation {
    pub a: String,
    pub b: String,
    pub rho: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReliabilityMethod { MonteCarlo, LatinHypercube, Taylor }

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProbMode { #[default] FixedSurface, SearchPerSample }

/// `analysis.probabilistic.reliability` (F9.4). `samples`, `seed`, `mode` y `store_samples` son `Option` para poder
/// rechazar su presencia con `taylor` (E-18); sus valores por omisión son 1000, 0, `fixed_surface` y `false`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReliabilitySpec {
    pub method: ReliabilityMethod,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub samples: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seed: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mode: Option<ProbMode>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub store_samples: Option<bool>,
}
impl ReliabilitySpec {
    pub fn samples(&self) -> usize { self.samples.unwrap_or(1000) }
    pub fn seed(&self) -> u64 { self.seed.unwrap_or(0) }
    pub fn mode(&self) -> ProbMode { self.mode.unwrap_or_default() }
    pub fn store_samples(&self) -> bool { self.store_samples.unwrap_or(false) }
}

/// `analysis.probabilistic.sensitivity` (F9.6).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SensitivitySpec {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub points: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub span_sd: Option<f64>,
}
impl SensitivitySpec {
    pub fn points(&self) -> usize { self.points.unwrap_or(11) }
    pub fn span_sd(&self) -> f64 { self.span_sd.unwrap_or(2.0) }
}

// en `AnalysisSettings` (model.rs:1119), después de `strength_state`, y en su `Default` (`probabilistic: None`):
/// Probabilidad y sensibilidad (v0.9, F9.1). `None` es ausente; el bloque exige `version: "0.9"`.
#[serde(skip_serializing_if = "Option::is_none")]
pub probabilistic: Option<ProbabilisticSpec>,
```

Notas de diseño [propuesta]:
- `seed: u64` en JSON. JavaScript solo representa enteros exactos hasta 2⁵³ − 1: la web y el WASM no pueden ida y vuelta
  una semilla mayor. **[pedido]**: limitar `seed` a [0, 2⁵³ − 1] (E-19), así los tres lados leen el mismo número.
- `ProbTarget` como registro plano de `Option` (no `#[serde(untagged)]`) porque una enumeración sin etiqueta da
  «data did not match any variant» sin decir cuál campo falla.

### 5.2 Rust · salida (`crates/ogs-core/src/report.rs`, línea 195)

```rust
// en AnalysisReport, después de `results` (la identidad: sin el bloque de entrada, no se serializa):
/// Solo con `analysis.probabilistic` (v0.9, F9.7).
#[serde(skip_serializing_if = "Option::is_none")]
pub probabilistic: Option<ProbabilisticReport>,

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ProbabilisticReport {
    /// Eco de las variables, en el orden de entrada, con media y sd nominales y **efectivas** (tras truncar).
    pub variables: Vec<ProbVariableOut>,
    /// Matriz de correlación de los puntajes normales usada (n × n, diagonal 1), en el orden de `variables`.
    pub correlation: Vec<Vec<f64>>,
    /// Códigos globales: `variables_without_source`, `prob_truncated_variables`.
    pub warnings: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reliability: Option<ReliabilityOut>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sensitivity: Option<SensitivityOut>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ProbVariableOut {
    pub id: String,
    pub target: ProbTarget,
    pub dist: ProbDist,
    /// Valor del modelo (la media de `normal`/`lognormal`, la moda de `triangular`).
    pub value: f64,
    /// sd de la entrada; en `uniform` y `triangular`, la de la distribución.
    pub sd: f64,
    /// Límites efectivos [a, b] (intersección de min/max y dominio). Se omiten si son infinitos.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lower: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub upper: Option<f64>,
    /// Media y desviación de la distribución truncada (F9.7).
    pub effective_mean: f64,
    pub effective_sd: f64,
    /// `true` si [a, b] recorta masa de la distribución sin truncar.
    pub truncated: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReliabilityOut {
    pub method: ReliabilityMethod,
    /// `mode`, `samples` y `seed` no se emiten con `taylor`.
    #[serde(skip_serializing_if = "Option::is_none")] pub mode: Option<ProbMode>,
    #[serde(skip_serializing_if = "Option::is_none")] pub samples: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")] pub seed: Option<u64>,
    /// Uno por método de `analysis.methods`, en ese orden.
    pub results: Vec<ReliabilityMethodOut>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReliabilityMethodOut {
    pub method: MethodKind,
    /// La superficie usada (la del informe determinista con `fixed_surface`; la crítica determinista con
    /// `search_per_sample`, que además busca de nuevo en cada muestra).
    pub surface: SurfaceOut,
    /// `Converged`, o `NotConverged` con `message = "prob_no_valid_samples"` (F9.4: menos de 2 válidas).
    pub status: SolveStatus,
    #[serde(skip_serializing_if = "Option::is_none")] pub message: Option<String>,
    pub n_valid: usize,
    pub n_failed: usize,
    /// Fallidas por causa (estado y razón del motor), ordenadas por (estado, razón).
    pub failures: Vec<FailureCount>,
    #[serde(skip_serializing_if = "Option::is_none")] pub fos: Option<FosStats>,
    /// Solo MC y LHS. Con `taylor`, no hay PoF por conteo.
    #[serde(skip_serializing_if = "Option::is_none")] pub pof: Option<PofOut>,
    #[serde(skip_serializing_if = "Option::is_none")] pub beta: Option<BetaOut>,
    #[serde(skip_serializing_if = "Option::is_none")] pub histogram: Option<HistogramOut>,
    #[serde(skip_serializing_if = "Option::is_none")] pub taylor: Option<TaylorOut>,
    #[serde(skip_serializing_if = "Option::is_none")] pub samples: Option<SamplesOut>,
    /// Notas y avisos del método (F9.7): `pof_zero_count`, `pof_few_failures`, `probabilistic_failed_samples`.
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FailureCount { pub status: SolveStatus, pub reason: String, pub count: usize }

/// μ, σ (n − 1), mínimo, máximo y percentiles 5, 50, 95 (tipo 7) de las válidas. Con `taylor`: solo `mean` = F(μ) y `sd`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FosStats {
    pub mean: f64, pub sd: f64,
    #[serde(skip_serializing_if = "Option::is_none")] pub min: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub max: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub p5: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub p50: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")] pub p95: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PofOut {
    /// #(F < 1) y `pof = count / n_valid`.
    pub count: usize,
    pub value: f64,
    /// Intervalo de Wilson al 95 %.
    pub ci_low: f64,
    pub ci_high: f64,
    /// Solo con `count = 0`: `3 / n_valid` (regla de tres) y la nota `pof_zero_count` en `warnings`.
    #[serde(skip_serializing_if = "Option::is_none")] pub upper_bound: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BetaOut {
    pub normal: f64,
    /// `None` (JSON `null`) si μ ≤ 0, con nota.
    pub lognormal: Option<f64>,
    /// Φ(−β) de cada uno, con su etiqueta (`beta_normal`, `beta_lognormal`).
    pub pof_normal: f64,
    pub pof_lognormal: Option<f64>,
}

/// 30 clases entre `min` y `max`; los bordes son `min + i·(max − min)/30`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct HistogramOut { pub min: f64, pub max: f64, pub counts: Vec<usize> }

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaylorOut {
    /// F(μ).
    pub fos_mean: f64,
    pub sd: f64,
    pub terms: Vec<TaylorTerm>,
}
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaylorTerm {
    pub variable: String,
    pub fos_plus: f64, pub fos_minus: f64,
    /// Paso real hacia arriba y hacia abajo (recortado al dominio).
    pub step_plus: f64, pub step_minus: f64,
    /// ΔFᵢ/2 con el paso real reescalado a σᵢ (F9.4).
    pub half_delta: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SamplesOut {
    /// Ids de las variables, columnas de `values`.
    pub variables: Vec<String>,
    /// N × n, en el orden de índice de muestra.
    pub values: Vec<Vec<f64>>,
    /// FS de cada muestra; `null` en las fallidas.
    pub fos: Vec<Option<f64>>,
    /// Causa de cada fallida (`"<estado>: <razón>"`); `null` en las válidas.
    pub failure: Vec<Option<String>>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SensitivityOut {
    pub points: usize,
    pub span_sd: f64,
    pub results: Vec<SensitivityMethodOut>,
}
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SensitivityMethodOut {
    pub method: MethodKind,
    pub surface: SurfaceOut,
    /// Ordenado por `swing` descendente (empates: orden de entrada; los `swing` nulos al final).
    pub variables: Vec<SensitivityVar>,
}
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SensitivityVar {
    pub variable: String,
    pub values: Vec<f64>,
    /// `null` donde el método no converge, con su causa en `failure` (mismo índice).
    pub fos: Vec<Option<f64>>,
    pub failure: Vec<Option<String>>,
    pub fos_at_low: Option<f64>,
    pub fos_at_high: Option<f64>,
    /// `|alto − bajo|`; `None` si alguno de los dos extremos no converge.
    pub swing: Option<f64>,
}
```

Un cociente no finito (β con σ = 0, por ejemplo) no se serializa: ver E-20 y §9.

### 5.3 TypeScript (`apps/web/src/engine/types.ts`)

```ts
// Model.version: añadir '0.9' a la unión (types.ts:416) y a validate.ts.
export type ProbDist = 'normal' | 'lognormal' | 'uniform' | 'triangular';
export type ProbMaterialParam =
  | 'unit_weight' | 'cohesion' | 'friction_angle' | 'ru' | 'undrained_strength'
  | 'ucs' | 'gsi' | 'mi' | 'disturbance';
export type ProbTarget =
  | { material: string; param: ProbMaterialParam }
  | { water: 'piezometric_shift' }
  | { seismic: 'kh' };
export interface ProbVariable {
  id: string;
  target: ProbTarget;
  dist: ProbDist;
  /** normal y lognormal: obligatoria (> 0). uniform y triangular: no va. */
  sd?: number | null;
  /** uniform y triangular: obligatorios. normal y lognormal: truncamiento absoluto opcional. */
  min?: number | null;
  max?: number | null;
  source?: string | null;
}
export interface ProbCorrelation { a: string; b: string; rho: number }
export type ReliabilityMethod = 'monte_carlo' | 'latin_hypercube' | 'taylor';
export type ProbMode = 'fixed_surface' | 'search_per_sample';
export interface ReliabilitySpec {
  method: ReliabilityMethod;
  /** [10, 100000]; por omisión 1000. No va con `taylor`. */
  samples?: number | null;
  /** [0, 2^53 − 1]; por omisión 0. No va con `taylor`. */
  seed?: number | null;
  mode?: ProbMode | null;
  store_samples?: boolean | null;
}
export interface SensitivitySpec { points?: number | null; span_sd?: number | null }
export interface ProbabilisticSpec {
  variables: ProbVariable[];
  correlations?: ProbCorrelation[];
  reliability?: ReliabilitySpec | null;
  sensitivity?: SensitivitySpec | null;
}
// AnalysisSettings (types.ts:394): probabilistic?: ProbabilisticSpec | null;  // Solo con version "0.9".

export interface ProbVariableOut {
  id: string; target: ProbTarget; dist: ProbDist;
  value: number; sd: number; lower?: number; upper?: number;
  effective_mean: number; effective_sd: number; truncated: boolean;
}
export interface FailureCount { status: SolveStatus; reason: string; count: number }
export interface FosStats { mean: number; sd: number; min?: number; max?: number; p5?: number; p50?: number; p95?: number }
export interface PofOut { count: number; value: number; ci_low: number; ci_high: number; upper_bound?: number }
export interface BetaOut { normal: number; lognormal: number | null; pof_normal: number; pof_lognormal: number | null }
export interface HistogramOut { min: number; max: number; counts: number[] }
export interface TaylorTerm {
  variable: string; fos_plus: number; fos_minus: number; step_plus: number; step_minus: number; half_delta: number;
}
export interface TaylorOut { fos_mean: number; sd: number; terms: TaylorTerm[] }
export interface SamplesOut { variables: string[]; values: number[][]; fos: (number | null)[]; failure: (string | null)[] }
export interface ReliabilityMethodOut {
  method: MethodKind; surface: ReportSurface; status: SolveStatus; message?: string;
  n_valid: number; n_failed: number; failures: FailureCount[];
  fos?: FosStats; pof?: PofOut; beta?: BetaOut; histogram?: HistogramOut; taylor?: TaylorOut; samples?: SamplesOut;
  warnings: string[];
}
export interface ReliabilityOut {
  method: ReliabilityMethod; mode?: ProbMode; samples?: number; seed?: number; results: ReliabilityMethodOut[];
}
export interface SensitivityVar {
  variable: string; values: number[]; fos: (number | null)[]; failure: (string | null)[];
  fos_at_low: number | null; fos_at_high: number | null; swing: number | null;
}
export interface SensitivityMethodOut { method: MethodKind; surface: ReportSurface; variables: SensitivityVar[] }
export interface SensitivityOut { points: number; span_sd: number; results: SensitivityMethodOut[] }
export interface ProbabilisticReport {
  variables: ProbVariableOut[]; correlation: number[][]; warnings: string[];
  reliability?: ReliabilityOut; sensitivity?: SensitivityOut;
}
// AnalysisReport (types.ts:682): probabilistic?: ProbabilisticReport;
```

### 5.4 Fragmento de JSON Schema 0.9 (`schema/ogs-0.9.schema.json`)

Se parte de `ogs-0.8.schema.json`: `$id` y `title` nuevos, `properties.version.enum` con `"0.9"`, y estas piezas.

```jsonc
// 1) En $defs.analysis.properties:
"probabilistic": {
  "description": "Probabilidad y sensibilidad (solo version 0.9, F9.1). Un null cuenta como ausente.",
  "anyOf": [ { "$ref": "#/$defs/probabilistic" }, { "type": "null" } ]
}

// 2) En $defs:
"probabilistic": {
  "type": "object", "additionalProperties": false, "required": ["variables"],
  "anyOf": [
    { "required": ["reliability"],  "properties": { "reliability":  { "type": "object" } } },
    { "required": ["sensitivity"],  "properties": { "sensitivity":  { "type": "object" } } }
  ],
  "properties": {
    "variables": { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/prob_variable" } },
    "correlations": { "type": "array", "items": { "$ref": "#/$defs/prob_correlation" } },
    "reliability": { "anyOf": [ { "$ref": "#/$defs/prob_reliability" }, { "type": "null" } ] },
    "sensitivity": { "anyOf": [ { "$ref": "#/$defs/prob_sensitivity" }, { "type": "null" } ] }
  }
},
"prob_variable": {
  "type": "object", "additionalProperties": false, "required": ["id", "target", "dist"],
  "properties": {
    "id": { "type": "string", "minLength": 1 },
    "target": { "$ref": "#/$defs/prob_target" },
    "dist": { "enum": ["normal", "lognormal", "uniform", "triangular"] },
    "sd": { "type": ["number", "null"], "exclusiveMinimum": 0 },
    "min": { "type": ["number", "null"] },
    "max": { "type": ["number", "null"] },
    "source": { "type": ["string", "null"] }
  },
  "allOf": [
    { "if": { "properties": { "dist": { "enum": ["normal", "lognormal"] } } },
      "then": { "required": ["sd"], "properties": { "sd": { "type": "number" } } } },
    { "if": { "properties": { "dist": { "enum": ["uniform", "triangular"] } } },
      "then": { "required": ["min", "max"],
                "properties": { "sd": { "type": "null" }, "min": { "type": "number" }, "max": { "type": "number" } } } }
  ]
},
"prob_target": {
  "oneOf": [
    { "type": "object", "additionalProperties": false, "required": ["material", "param"],
      "properties": { "material": { "type": "string", "minLength": 1 },
        "param": { "enum": ["unit_weight", "cohesion", "friction_angle", "ru", "undrained_strength",
                            "ucs", "gsi", "mi", "disturbance"] } } },
    { "type": "object", "additionalProperties": false, "required": ["water"],
      "properties": { "water": { "const": "piezometric_shift" } } },
    { "type": "object", "additionalProperties": false, "required": ["seismic"],
      "properties": { "seismic": { "const": "kh" } } }
  ]
},
"prob_correlation": {
  "type": "object", "additionalProperties": false, "required": ["a", "b", "rho"],
  "properties": { "a": { "type": "string" }, "b": { "type": "string" },
                  "rho": { "type": "number", "exclusiveMinimum": -1, "exclusiveMaximum": 1 } }
},
"prob_reliability": {
  "type": "object", "additionalProperties": false, "required": ["method"],
  "properties": {
    "method": { "enum": ["monte_carlo", "latin_hypercube", "taylor"] },
    "samples": { "type": ["integer", "null"], "minimum": 10, "maximum": 100000, "default": 1000 },
    "seed": { "type": ["integer", "null"], "minimum": 0, "maximum": 9007199254740991, "default": 0 },
    "mode": { "enum": ["fixed_surface", "search_per_sample", null], "default": "fixed_surface" },
    "store_samples": { "type": ["boolean", "null"], "default": false }
  },
  "if": { "properties": { "method": { "const": "taylor" } } },
  "then": { "properties": { "samples": { "type": "null" }, "seed": { "type": "null" },
                            "mode": { "enum": ["fixed_surface", null] }, "store_samples": { "type": "null" } } }
},
"prob_sensitivity": {
  "type": "object", "additionalProperties": false,
  "properties": {
    "points": { "type": ["integer", "null"], "minimum": 3, "maximum": 101, "default": 11 },
    "span_sd": { "type": ["number", "null"], "exclusiveMinimum": 0, "maximum": 5, "default": 2.0 }
  }
}

// 3) En allOf de la raíz, la compuerta de versión (patrón de las existentes):
{ "description": "Versiones 0.1 a 0.8: ningún campo de M2 (F9.1; un null cuenta como ausente).",
  "if": { "properties": { "version": { "enum": ["0.1","0.2","0.3","0.4","0.5","0.6","0.7","0.8"] } } },
  "then": { "properties": { "analysis": { "properties": { "probabilistic": { "type": "null" } } } } } }
```

Lo que JSON Schema **no** puede expresar y valida solo el motor (a agregar en la lista de la descripción del esquema):
`points` impar, ids únicos, `target` existente y compatible con el `model` del material, un campo apuntado por una sola
variable, `min < max`, media dentro de `[min, max]` y del dominio, pares de correlación con ids existentes, sin duplicados
y matriz definida positiva, `mode: "search_per_sample"` con `analysis.search`, y la masa de la truncación (E-05 a E-18).
`"mode": null` con `taylor` queda como «ausente»; `mode: "search_per_sample"` con `taylor` lo rechaza el motor (E-17).

---

## 6. Textos de error `InvalidModel` y códigos

Patrón de los existentes (`lib.rs:176-252`, `strength.rs:515-742`, `geometry.rs`): español, comillas simples para ids,
comillas dobles para valores de enumeración, «debe estar en [a, b], no x», «requiere el campo 'x'», «no admite el campo
'x'». La compuerta: `analysis.probabilistic requiere version "0.9"` (`docs/formato-ogs-json.md:496`, «Compuerta de
versión»; el **primer** campo que la exige es el propio bloque, porque `deny_unknown_fields` deja todo lo demás dentro).
`ref_prob.py` (`validate_probabilistic`) implementa **exactamente** estos textos y `sondas/s11_errores.py` los dispara uno
a uno (salida en `sondas/s11_errores.out.txt`).

| Id | Condición | Texto (`InvalidModel: …`) |
|---|---|---|
| E-01 | versión < 0.9 con el bloque | `analysis.probabilistic requiere version "0.9"` |
| E-02 | `variables` vacío | `analysis.probabilistic.variables está vacío` |
| E-03 | sin `reliability` ni `sensitivity` | `analysis.probabilistic requiere reliability, sensitivity o ambos` |
| E-04 | id vacío | `el id de la variable {i} está vacío: debe tener al menos un carácter` |
| E-04b | id repetido | `id de variable duplicado: '{id}'` |
| E-05 | `target` sin forma única | `la variable '{id}' debe tener exactamente un target: {material, param}, {water} o {seismic}` |
| E-06 | material inexistente | `la variable '{id}' usa el material '{m}', que no existe` |
| E-07 | parámetro fuera de alcance o desconocido | `el parámetro '{p}' de la variable '{id}' no admite variables aleatorias en la versión 0.9 (admite: unit_weight, cohesion, friction_angle, ru, undrained_strength, ucs, gsi, mi, disturbance)` |
| E-08 | parámetro que el `model` no tiene | `la variable '{id}': el material '{m}' con model "{model}" no admite el parámetro '{p}'` |
| E-09 | `water`/`seismic` desconocido | `la variable '{id}': el target water solo admite "piezometric_shift"` · `…el target seismic solo admite "kh"` |
| E-09b | desplazamiento sin línea | `la variable '{id}': water.piezometric_shift requiere water.piezometric_line` |
| E-10 | mismo campo en dos variables | `las variables '{a}' y '{b}' apuntan al mismo campo` |
| E-11 | falta o sobra un campo de la distribución | `la variable '{id}' con dist "{d}" requiere el campo '{f}'` · `…no admite el campo '{f}'` |
| E-11b | `sd` inválida | `la variable '{id}': sd debe ser finita y > 0, no {sd}` |
| E-11c | `min`/`max` | `la variable '{id}': min y max deben ser finitos` · `…min debe ser menor que max ({min} y {max})` |
| E-12 | lognormal con media ≤ 0 | `la variable '{id}' es lognormal: el valor del modelo ({v}) debe ser > 0` |
| E-13 | media fuera del dominio o de [min, max] | `la variable '{id}': el valor del modelo ({v}) está fuera del dominio de {p}: {dominio}` · `…fuera de [min, max] = [{a}, {b}]` |
| E-14 | masa de la truncación | `la truncación de la variable '{id}' deja una probabilidad nula (F(max) − F(min) < 1e-12)` |
| E-15 | correlación | `la correlación {i} nombra la variable '{id}', que no existe` · `la correlación {i} une la variable '{id}' consigo misma` · `la correlación {i} debe tener rho finito en (-1, 1), no {rho}` · `el par ('{a}', '{b}') está repetido en analysis.probabilistic.correlations` |
| E-16 | matriz no definida positiva | `la matriz de correlación no es definida positiva (pares: {a}~{b} = {rho}, …)` |
| E-17 | modo | `analysis.probabilistic.reliability.mode "search_per_sample" requiere analysis.search` · `…no se admite con method "taylor"` |
| E-18 | campo de muestreo con `taylor` | `analysis.probabilistic.reliability.{samples\|seed\|store_samples} no se admite con method "taylor"` |
| E-18b | `samples` | `analysis.probabilistic.reliability.samples debe estar en [10, 100000], no {n}` |
| E-19 | `seed` | `analysis.probabilistic.reliability.seed debe estar en [0, 9007199254740991], no {s}` |
| E-20 | sensibilidad | `analysis.probabilistic.sensitivity.points debe ser impar y estar en [3, 101], no {n}` · `…span_sd debe ser finito y estar en (0, 5], no {x}` |
| E-21 | resultado no finito | `el resultado probabilístico no es finito ({qué})` |
| E-22 | LHS + IC no factible | `latin_hypercube con correlaciones necesita más muestras que variables correlacionadas ({n} variables, samples = {N})` |

Regla de orden **[propuesta]**: E-01 → E-02 → E-03 → por variable, en orden (E-04, E-04b, E-05, E-06, E-07/E-08/E-09, E-11,
E-12, E-13) → E-10 → E-14 → E-15 → E-16 → `reliability` (E-18, E-18b, E-19, E-17) → `sensitivity` (E-20) → E-22. El
motor devuelve el primero que encuentra, como hoy.

Errores de forma (campo desconocido, tipo inválido, `dist` o `method` fuera de la lista) los da serde y salen como
`InvalidModel: el documento no coincide con el esquema: …` (`lib.rs:1056-1064`, `json_error`), igual que hoy.

**Códigos** (inglés, F9.7): informativos `variables_without_source`, `pof_zero_count`, `prob_truncated_variables`; avisos
`probabilistic_failed_samples` (más del 1 % de N), `pof_few_failures` (0 < conteo < 10); estado
`NotConverged("prob_no_valid_samples")`. Los códigos globales van en `ProbabilisticReport.warnings`; los de un método, en
`ReliabilityMethodOut.warnings` (precedente: `MethodReport.warnings` mezcla notas y avisos).
`probabilistic_failed_samples`, `pof_*` son por método; `variables_without_source` y `prob_truncated_variables` son globales.
Ver en §9 la propuesta de un código para σ_F = 0.

---

## 7. Enganche `prepare`/`run_prepared` y re-resolución de un material

### 7.1 `lib.rs`

`analyze` (`crates/ogs-core/src/lib.rs:102-136`) se parte sin cambiar la salida:

| Pieza | Líneas actuales | Contenido |
|---|---|---|
| `prepare(model) -> Result<Prepared, OgsError>` | 103-126 | `validate_document` (103), `NoSurface` (105-107), `PreparedModel::new` (108), `validate_range` (110), polilínea (112-114), `LoadCase::from_model` (115), `validate_search_ranges` (116-118), `SolveOptions` (119-126) |
| `run_prepared(model, &Prepared) -> Result<AnalysisReport, OgsError>` | 127-135 | el `map` de `analyze_method` por método y el `AnalysisReport` |
| `analyze` | 102 | `prepare` + `run_prepared` + (si `analysis.probabilistic` existe) `prob::run(model, &prepared, &report)` que rellena `report.probabilistic` |

`struct Prepared { pm: PreparedModel, load_case: LoadCase, opts: SolveOptions }`. La superficie de `fixed_surface` sale de
`report.results[i].surface` (el informe determinista ya la trae, con búsqueda o sin ella): **cero búsquedas extra**.
`validate_document` (`lib.rs:176`) recibe la compuerta: `loads.rs:707-860` gana `first_v09_field` (`"analysis.probabilistic"`)
y la lista de versiones de `loads.rs:712-721` y del mensaje (`version debe ser "0.1", …, "0.8" o "0.9", no …`) se amplía.
`validate_probabilistic` (E-02 a E-22) corre en `prob.rs`, después de `PreparedModel::new` (necesita materiales y la
piezométrica) y antes de muestrear.

Evaluar una muestra:

| Qué | Dónde | Cambio |
|---|---|---|
| Un FS en superficie fija | `evaluate_surface_result` (`lib.rs:867`) | `pub(crate)`. La última línea (`(res.status == Converged && finite && > 0).then_some(res)`) pierde la causa: separar `evaluate_surface_raw(…) -> Result<MethodResult, SampleFailure>` (causas: `NoSlices`, estado y `message` del motor, `NonPositive`) y dejar `evaluate_surface_result` como la envoltura que existe hoy (identidad) |
| Búsqueda por muestra | `analyze_method` (`lib.rs:407`) | `pub(crate)`: recibe `&PreparedModel` ya parcheado y el `&Model` sin tocar (el `Model` solo se lee para `reinforcements`, `analysis` y `units`; los materiales salen de `pm`) |
| Perfiles de pilotes | `reinforcement::PileProfiles::try_with_step` (`lib.rs:419`) | ya es `pub`; `prob::run` la calcula una vez por análisis |
| Parche de muestra | `PreparedModel` (`geometry.rs:46`), `LoadCase` | `PreparedModel` y `ResolvedMaterial` ya son `Debug`; falta `#[derive(Clone)]` en `PreparedModel` (`ResolvedMaterial`, `LoadCase` ya son `Clone`). Parche por muestra: `materials[i]`, `piezometric` y `load_case.kh` |

El costo de clonar `PreparedModel` por muestra (aristas, vértices, regiones) es µs; X49 §3.2 mide 46-738 µs por evaluación
fija. Si la meta de 1,5× (F9.5) no se cumple en `rajo`, se cambia por un parche en sitio con restauración (un hilo) o por
una superposición (`SamplePatch`) que `evaluate_surface_raw` consulta. **[propuesta]** empezar con el clon y medir en el
banco del bloque.

### 7.2 Re-resolver un material (`strength.rs`)

`resolve_materials` (`strength.rs:746-893`) mezcla tres cosas dentro del mismo bucle: ids (752-759), validación (760-784) y
resolución (785-890). Para una muestra solo hace falta la última, y **sin** validar de nuevo (la muestra está dentro del
dominio por construcción, y `validate_v08_material` rechazaría legítimamente una cohesión de pico menor que la residual,
`loads.rs:455-460`, que es una regla del documento). Propuesta, sin cambiar el comportamiento:

```rust
// strength.rs
fn validate_material(i: usize, m: &Material, state: StrengthState) -> Result<(), OgsError>   // líneas 760-784
pub(crate) fn resolve_one(m: &Material, state: StrengthState) -> ResolvedMaterial            // líneas 785-890, sin Result
pub(crate) fn resolve_materials(model: &Model) -> Result<Vec<ResolvedMaterial>, OgsError> {   // 746
    // por material: ids (752-759); validate_material; out.push(resolve_one(m, state))
}
```
`resolve_one` ya es total: usa `unwrap_or_default()` sobre campos que `validate_material` garantiza. Por muestra y variable de
material: `let mut m = model.materials[i].clone(); *campo = valor; pm.materials[i] = resolve_one(&m, state)`, lo que recalcula
`tan φ = tan(φ·π/180)` (`strength.rs:797`) y, en Hoek-Brown, `(mb, s, a) = hoek_brown_mb_s_a(gsi, mi, D)`
(`strength.rs:467`, `pub`; `HoekBrownParams::new`, `strength.rs:50`) por **la misma ruta** del análisis determinista
(F9.2). Dos variables del mismo material (c y φ) se aplican sobre la misma copia antes de resolver, una sola vez.

Lista de funciones y tipos a exponer como `pub(crate)` (todos hoy privados o de otro módulo):
`strength::resolve_one`, `lib.rs::evaluate_surface_raw`, `lib.rs::evaluate_surface_result`, `lib.rs::analyze_method`,
`lib.rs::method_name`, `lib.rs::invalid`; `PreparedModel: Clone`. Y, nuevas, en `prob.rs`: `run`, `validate`.

(El resto de §2, §3, §4, §8, §9 y §10 se completa a continuación.)
