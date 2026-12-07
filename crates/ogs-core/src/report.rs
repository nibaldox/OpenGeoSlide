//! Analysis report (serialized to JSON by `analyze_json`).

use serde::Serialize;

use crate::methods::SolveStatus;
use crate::model::{
    Application, Circle, IntersliceSpec, MethodKind, Point, ProbDist, ProbMode, ProbTarget,
    RapidDrawdownMethod, ReliabilityMethod,
};
use crate::search::SearchStats;
use crate::slicer::Slice;

/// Surface of a report (E13g). Untagged, with the circle first so that its output is the same as before v0.3:
/// `{"xc", "yc", "r"}` for a circle and `{"points": [[x, y], …]}` for a polyline (the **fitted** one, already
/// extended or trimmed to the ground).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum SurfaceOut {
    Circle(Circle),
    Polyline { points: Vec<Point> },
}

/// What happened to one crossing of a reinforcement with the final slip surface (E14i).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ForceStatus {
    /// The force acts on a soil slice.
    Applied,
    /// The crossing falls in the air or on a block discarded by truncation (E7a): no force.
    OutsideMass,
    /// A passive reinforcement that the sliding would compress (E14e): no force.
    CompressionIgnored,
    /// `T(s_c) = 0` (E14m-2): for example the free length of a tie-back with a bonded length and no plate. No force
    /// and no note.
    NoCapacity,
}

/// Force of a reinforcement at one crossing with the final slip surface (E14i), per metre of slope.
///
/// `available` is `T(s_c)` per metre, or the force of the pile per metre. `fx`, `fy` are the **applied** force per
/// metre, in model coordinates (y upward); for a passive reinforcement it is the available force, **before** dividing
/// by `F` (the report says "pasiva: se moviliza dividida por F"). An element that crosses twice has two entries
/// (`crossing` 0 and 1). Emitted only for converged methods, on the final surface, never per search candidate.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReinforcementForce {
    /// `id` of the reinforcement.
    pub id: String,
    /// Order of the crossing along the element, from the head (0, 1, …).
    pub crossing: usize,
    /// Crossing point with the slip surface.
    pub x: f64,
    pub y: f64,
    /// Distance from the head along the element, `s_c = t_c·L`.
    pub station: f64,
    pub available: f64,
    pub fx: f64,
    pub fy: f64,
    pub application: Application,
    pub status: ForceStatus,
    /// Force of the soil on the pile of a `pile` with `lateral_pressure`, per metre and **before** the caps
    /// (E15i-7). Omitted in the other reinforcements, so the report keeps its identity.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub soil_force: Option<f64>,
    /// What fixes `available` in a pile with `lateral_pressure` (E15i-4, E15i-7).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub governs: Option<Governs>,
    /// `L_m`, the arm of the resultant of the pressure above the crossing, in a pile with `lateral_pressure`
    /// (E15i-5, E15i-7).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub arm: Option<f64>,
}

/// What governs the force of a pile with `lateral_pressure` (E15i-4): the pressure of the soil, the shear capacity or
/// the bending capacity (`moment / L_m`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Governs {
    Soil,
    Shear,
    Bending,
}

/// The tension crack of a surface that was truncated (v0.5, E15b): where it is, how deep, and the force of its water.
///
/// `x` is `x_c` (G1: the first point from the crest side where `ground − base ≥ d`), `depth` the depth that was used
/// (the fixed one, or the automatic one at `x_c`, G6) and `water_force` is `Pw = ½·γw·hw²`, `hw = depth·water_fill`
/// (G3), per metre of slope, in force units; 0 for a dry crack. Omitted from the report when there is no crack.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct CrackReport {
    pub x: f64,
    pub depth: f64,
    pub water_force: f64,
    /// Height of the face that the crack cuts, `ground(x_c) − base(x_c)` with the ground on the side of the mass (E15m-15).
    /// Omitted when `|face_height − depth| ≤ tol` (a normal crack). Where the depth is that of `d(x_c)` over a
    /// discontinuity (a `udl` edge, a step of the ground) it is not the depth, and the report says so.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub face_height: Option<f64>,
}

/// Strength of one base slice in `MethodReport.strength` (F6.6, F8.10). Tagged by `law`; lists only the base slices
/// whose law has something to report, with the `index` of `MethodReport.slices`, in the order of the index and one
/// entry per slice: when a joint set governs a base, only its `joint` entry goes, also over a Hoek-Brown matrix.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "law", rename_all = "snake_case")]
pub enum SliceStrength {
    /// A `hoek_brown` base slice: the effective normal stress `σ′n` of the last pass of the loop.
    HoekBrown { index: usize, normal_stress: f64 },
    /// A `shansep` base slice: the effective vertical stress `σ′v` and the OCR used, and the factor `f(α)` of the
    /// modifier (F8.10), omitted without `anisotropy`.
    Shansep {
        index: usize,
        vertical_stress: f64,
        ocr: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        factor: Option<f64>,
    },
    /// A `barton_bandis` base slice (F8.10): σ′n of the last pass of the loop.
    BartonBandis { index: usize, normal_stress: f64 },
    /// A `shear_normal` base slice (F8.10): σ′n of the last pass of the loop.
    ShearNormal { index: usize, normal_stress: f64 },
    /// A base governed by a joint set, `t < 1` (F8.10): the index `joint` of the set in `materials[i].joints`, the
    /// weight of the rock `rock_fraction` and, only when the slice went through the loop, σ′n of its last pass.
    Joint {
        index: usize,
        joint: usize,
        rock_fraction: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        normal_stress: Option<f64>,
    },
    /// A `mohr_coulomb` or `undrained` base slice with the modifier (F8.10): its factor `f(α)`.
    Anisotropy { index: usize, factor: f64 },
}

impl SliceStrength {
    /// The `index` of the slice in `MethodReport.slices`.
    pub fn index(&self) -> usize {
        match *self {
            SliceStrength::HoekBrown { index, .. }
            | SliceStrength::Shansep { index, .. }
            | SliceStrength::BartonBandis { index, .. }
            | SliceStrength::ShearNormal { index, .. }
            | SliceStrength::Joint { index, .. }
            | SliceStrength::Anisotropy { index, .. } => index,
        }
    }
}

/// Strength report of one method (F6.6, F8.10): the passes of the loop of σ′n and the strength of the base slices of
/// [`SliceStrength`]. Omitted (`MethodReport.strength`) when the method has none of them.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct StrengthReport {
    /// Number of passes of the loop of σ′n of that method; omitted when the loop did not run (no nonlinear base).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub passes: Option<usize>,
    /// The base slices with something to report; empty when there are none.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub slices: Vec<SliceStrength>,
}

impl StrengthReport {
    /// True when there is nothing to report (the loop did not run and no slice has an entry).
    pub fn is_empty(&self) -> bool {
        self.passes.is_none() && self.slices.is_empty()
    }
}

/// One stage of the rapid drawdown (E20b §7): `stage` 1, 2 or 3, its factor of safety (`null` when it is not finite),
/// the status of its solver and its iterations.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct RapidDrawdownStage {
    pub stage: u32,
    pub fos: Option<f64>,
    pub status: SolveStatus,
    pub iterations: usize,
}

/// `results[].rapid_drawdown` (E20b §7): the rapid drawdown of one method. Only with `analysis.rapid_drawdown`;
/// without it the field is not serialized and the report is byte for byte the one of today.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RapidDrawdownReport {
    pub method: RapidDrawdownMethod,
    /// Every stage that ran, in order.
    pub stages: Vec<RapidDrawdownStage>,
    /// The final factor of safety: `F₃` when stage 3 ran, else `F₂`; `null` when the stage that governs did not
    /// converge or its factor is not finite (E20c §5: the state of each stage stays in `stages`).
    pub fos_final: Option<f64>,
    /// The stage that governs the final factor of safety (`None` when the stage that governs did not converge, stage 1
    /// included; E20c §5).
    pub governing_stage: Option<u32>,
    /// Slices of materials with `drawdown` that stage 3 moved to drained.
    pub drained_slices: usize,
    /// Slices whose `Kc` was carried to `[1, Kf]` (the note `rapid_drawdown_kc_clamped`).
    pub kc_clamped: usize,
    /// Slices that took the fallback `τff = mín(τ₁, τ_Kf)` (the note `rapid_drawdown_kc_fallback`).
    pub kc_fallback: usize,
    /// Slices whose `u` of the `B̄` drawdown was clipped to `u ≥ 0` (the note `rapid_drawdown_u_clipped`, E20b §6).
    pub u_clipped: usize,
    /// E20m §6: `true` if the analysis decides to weigh with the line of **before** the soil of the stages after the
    /// first one (and of the `B̄` solve); `false` if the rule is inert and every stage weighs the soil with its own
    /// line, as the static analysis does. It is the decision taken before those stages are solved: if stage 1 of Duncan
    /// or 1970 does not converge, the field still reports that decision, though no later stage was solved (`stages` and
    /// `governing_stage` say so). The analysis decides it **once per surface**, on the columns of the partition that
    /// precedes the cuts that only the rule asks for (E20l §1, E20m §1), and the report carries it: the diagnostic of
    /// the faces of E13k (`interslice_shear_ratio`) builds the context of the stage from this value and never decides
    /// again on `slices`, whose partition may not refine that previous one (the slicer drops a node within `min_width`
    /// of a cut, E20m §6). In the Duncan and 1970 methods stage 1 always weighs with the line of before (it is the line
    /// of that stage); the field is the decision for the later stages.
    pub soil_weight_before_line: bool,
}

/// Result of one method.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MethodReport {
    pub method: MethodKind,
    /// Factor of safety; `None` (JSON `null`) when it is not finite. `status` and `warnings` say why. With a rapid
    /// drawdown it is the final factor of safety (`rapid_drawdown.fos_final`), so it is `None` unless the stage that
    /// governs converged (E20j §1); the intermediate value of a stage that did not stays in `rapid_drawdown.stages[]`.
    pub fos: Option<f64>,
    pub status: SolveStatus,
    pub iterations: usize,
    pub lambda: Option<f64>,
    /// Surface analyzed: the critical one when searching, otherwise the fixed one.
    pub surface: SurfaceOut,
    pub slices: Vec<Slice>,
    /// Present only when the surface was searched.
    pub search: Option<SearchStats>,
    pub warnings: Vec<String>,
    /// `f₀` of `janbu_corrected` (`fos = f₀·F₀`, E13e); only that method has it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub correction_factor: Option<f64>,
    /// Interslice function used by `morgenstern_price` (E13d); only that method has it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub interslice: Option<IntersliceSpec>,
    /// Forces of the reinforcements on the final surface (v0.4, E14i); omitted when there are none.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub reinforcement_forces: Vec<ReinforcementForce>,
    /// The tension crack that truncated the surface (v0.5, E15b); omitted when the model has none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tension_crack: Option<CrackReport>,
    /// Strength of the base slices of the nonlinear laws, the joints, the modifier and SHANSEP (F6.6, F8.10); omitted
    /// when the method has none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub strength: Option<StrengthReport>,
    /// The rapid drawdown of this method (E20b §7, v0.10); omitted without `analysis.rapid_drawdown`, so the report is
    /// byte for byte the one of today.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rapid_drawdown: Option<RapidDrawdownReport>,
    /// The `id` of every named line of `water.piezometrics` that was extended in horizontal when the analysis read it
    /// (F10.2.3, F10.8: the note `piezometric_line_extended` names the line); omitted when there are none, which is
    /// always so in a document without named lines and with the default line, so the report of v0.9 is the same byte for
    /// byte.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub extended_piezometrics: Vec<String>,
    /// The count behind the note `pore_grid_extrapolated` (F10.4, F10.8, review G-03): the bases of the surface whose pressure the
    /// spline of a `tps` grid with `outside: "extrapolate"` answered from outside its hull. Omitted when it is 0 (always so without
    /// extrapolation), so the report of today is the same byte for byte. Only bases count: a point consumer has no notes.
    #[serde(skip_serializing_if = "pore_count_is_zero")]
    pub pore_grid_extrapolated_count: usize,
}

fn pore_count_is_zero(n: &usize) -> bool {
    *n == 0
}

/// Full report: one entry per method, in the order of `analysis.methods`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AnalysisReport {
    /// `"ogs-core <version>"`.
    pub engine: String,
    pub results: Vec<MethodReport>,
    /// Only with `analysis.probabilistic` (v0.9, F9.7). Without the input block it is not serialized: a document
    /// without it gives the report of v0.7.0 byte for byte (F9.1).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub probabilistic: Option<ProbabilisticReport>,
}

// ---------------------------------------------------------------------------------------------------------------------
// Probability and sensitivity (v0.9, F9.7, E19a). Output only; every field of an optional part is skipped when absent.
// ---------------------------------------------------------------------------------------------------------------------

/// `AnalysisReport.probabilistic` (F9.7).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ProbabilisticReport {
    /// Echo of the variables, in the order of the input, with the nominal and the **effective** (truncated) moments.
    pub variables: Vec<ProbVariableOut>,
    /// Correlation matrix of the normal scores that was used (n × n, unit diagonal), in the order of `variables`.
    pub correlation: Vec<Vec<f64>>,
    /// Global codes: `variables_without_source`, `prob_truncated_variables`.
    pub warnings: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reliability: Option<ReliabilityOut>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sensitivity: Option<SensitivityOut>,
}

/// A variable of the report: the input echo plus its effective distribution (F9.7).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ProbVariableOut {
    pub id: String,
    pub target: ProbTarget,
    pub dist: ProbDist,
    /// Value of the model: the mean of `normal` and `lognormal`, the mode of `triangular`.
    pub value: f64,
    /// `sd` of the input; for `uniform` and `triangular`, the one of the distribution.
    pub sd: f64,
    /// Effective limits `[a, b]` (the intersection of `min`/`max` and the domain). Omitted when infinite.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lower: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub upper: Option<f64>,
    /// Mean and standard deviation of the truncated distribution (F9.7).
    pub effective_mean: f64,
    pub effective_sd: f64,
    /// `true` when `[a, b]` cuts a mass of at least 1e-6 off the untruncated distribution.
    pub truncated: bool,
}

/// `probabilistic.reliability` (F9.4, F9.7).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReliabilityOut {
    pub method: ReliabilityMethod,
    /// `mode`, `samples` and `seed` are not emitted with `taylor`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mode: Option<ProbMode>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub samples: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seed: Option<u64>,
    /// Monte Carlo and LHS with declared correlations (E19c.4): the Pearson and Spearman correlations that the physical samples
    /// really have, over every sample (valid or not: it is a property of the input). The `rho` of the input is the correlation of
    /// the normal scores of the copula, not of the values, and with truncation or a skewed marginal the two differ.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub correlation_achieved: Option<CorrelationAchieved>,
    /// One per method of `analysis.methods`, in that order.
    pub results: Vec<ReliabilityMethodOut>,
}

/// The correlation matrices of the physical samples (E19c.4), `n × n` in the order of `variables`, unit diagonal: Pearson of the
/// values and Spearman (Pearson of the ranks, with the average rank in a tie). A variable that is constant in the sample has 0
/// with the others (the correlation is not defined; the number stays finite).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct CorrelationAchieved {
    pub pearson: Vec<Vec<f64>>,
    pub spearman: Vec<Vec<f64>>,
}

/// The reliability of one method (F9.4, F9.7).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReliabilityMethodOut {
    pub method: MethodKind,
    /// The surface that was used: the one of the deterministic report with `fixed_surface`; the deterministic critical
    /// one with `search_per_sample`, which also searches again in every sample.
    pub surface: SurfaceOut,
    /// `Converged`, or `NotConverged` with `message = "prob_no_valid_samples"` (F9.4: fewer than 2 valid samples) or, in Taylor,
    /// `message = "taylor_evaluation_failed"` (E19c.5: some of the `2n + 1` evaluations did not give a valid FS).
    pub status: SolveStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    pub n_valid: usize,
    pub n_failed: usize,
    /// The failed samples by cause (status and reason of the engine), sorted by (status, reason).
    pub failures: Vec<FailureCount>,
    /// Only with failed samples and more than one method (E19b.2): what each other method gives in them.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub failures_seen_by: Vec<FailureSeenBy>,
    /// Only Taylor with a failed evaluation (E19c.5): which of the `2n + 1` evaluations failed, with its cause. `failures` has the
    /// same causes counted.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub failed_evaluations: Vec<TaylorFailure>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fos: Option<FosStats>,
    /// Only Monte Carlo and LHS. `taylor` has no PoF by count.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pof: Option<PofOut>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub beta: Option<BetaOut>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub histogram: Option<HistogramOut>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub taylor: Option<TaylorOut>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub samples: Option<SamplesOut>,
    /// Notes and warnings of the method (F9.7): `pof_zero_count`, `pof_few_failures`, `probabilistic_failed_samples`,
    /// `pof_failed_sensitive` (E19b.3), `prob_constant_fos`.
    pub warnings: Vec<String>,
}

/// A failure cause and how many samples had it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FailureCount {
    pub status: SolveStatus,
    pub reason: String,
    pub count: usize,
}

/// Mean, standard deviation (n − 1), minimum, maximum and percentiles 5, 50 and 95 (type 7) of the valid samples. With
/// `taylor`: only `at_model_values = F(values of the model)` and `sd` (E19c.2).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FosStats {
    /// Monte Carlo and LHS: the mean of the valid samples. Taylor has no mean: it gives `at_model_values`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mean: Option<f64>,
    /// Taylor only (E19c.2): the FS at the values of the model, the center of the method of Duncan (2000). It is the mean of the
    /// distributions only where they are symmetric and untruncated (`taylor_not_at_mean` says when they are not).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub at_model_values: Option<f64>,
    pub sd: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub p5: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub p50: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub p95: Option<f64>,
}

/// Probability of failure by count, with its Wilson interval at 95 % (F9.4).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PofOut {
    /// `#(F < 1)` and `value = count / n_valid`.
    pub count: usize,
    pub value: f64,
    pub ci_low: f64,
    pub ci_high: f64,
    /// Only with `count = 0`: `3 / n_valid` (rule of three), and the note `pof_zero_count` in `warnings`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub upper_bound: Option<f64>,
    /// Only with failed samples (E19b.1): the PoF counting them as safe (`low`) and as failures (`high`), over the
    /// requested samples. The primary PoF above does not change.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bounds: Option<PofBounds>,
}

/// Bounds of the PoF when some samples failed (E19b.1): `low = #(F < 1)/N` (the failed ones as safe) and
/// `high = (#(F < 1) + n_failed)/N` (the failed ones as failures), with `N` the requested samples.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct PofBounds {
    pub low: f64,
    pub high: f64,
}

/// What another method gives in the samples that failed in this one (E19b.2).
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct FailureSeenBy {
    /// The other method.
    pub method: MethodKind,
    /// Of the failed samples of this method, how many converged (valid FS) in the other one.
    pub n_converged: usize,
    /// Of those, how many gave `F < 1` in the other one.
    pub n_below_one: usize,
}

/// Reliability indices and their `Φ(−β)` (F9.4).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BetaOut {
    /// `None` (JSON `null`) when σ = 0 (every valid sample has the same FS; note `prob_constant_fos`).
    pub normal: Option<f64>,
    /// `None` when μ ≤ 0 or σ = 0, with the note.
    pub lognormal: Option<f64>,
    /// `Φ(−β)` of each one, labelled as the index.
    pub pof_normal: Option<f64>,
    pub pof_lognormal: Option<f64>,
}

/// 30 classes between `min` and `max`; the edges are `min + i·(max − min)/30`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct HistogramOut {
    pub min: f64,
    pub max: f64,
    pub counts: Vec<usize>,
}

/// The first-order second-moment result: the method of Duncan (2000), evaluated at the values of the model (F9.4, E19c.2).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaylorOut {
    /// `F(values of the model)`: the same number as `fos.at_model_values`.
    pub fos_at_model_values: f64,
    pub sd: f64,
    pub terms: Vec<TaylorTerm>,
    /// Only with the warning `taylor_not_at_mean` (E19c.2): the variables whose distribution has another mean or another
    /// deviation than the ones Taylor uses, with both.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub not_at_mean: Vec<TaylorNotAtMean>,
}

/// A variable of `taylor_not_at_mean` (E19c.2): `|effective_mean − value| > 0.05·effective_sd` or `effective_sd < 0.9·sd`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaylorNotAtMean {
    pub variable: String,
    /// The value of the model, where Taylor evaluates, and the nominal deviation it uses.
    pub value: f64,
    pub sd: f64,
    /// The mean and the deviation of the distribution that is sampled (truncated or asymmetric).
    pub effective_mean: f64,
    pub effective_sd: f64,
}

/// Which of the `2n + 1` evaluations of Taylor a failure belongs to (E19c.5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum TaylorDirection {
    /// The evaluation at the values of the model: it has no variable.
    ModelValues,
    /// `value + step`.
    Plus,
    /// `value − step`.
    Minus,
}

/// An evaluation of Taylor that did not give a valid FS (E19c.5).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaylorFailure {
    /// The variable that was moved; absent in the evaluation at the values of the model.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub variable: Option<String>,
    pub direction: TaylorDirection,
    /// `"<status>: <reason>"` of the engine, as in `samples.failure`.
    pub cause: String,
}

/// One variable of the Taylor series.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaylorTerm {
    pub variable: String,
    pub fos_plus: f64,
    pub fos_minus: f64,
    /// Actual step up and down (cut to the domain).
    pub step_plus: f64,
    pub step_minus: f64,
    /// `ΔFᵢ/2` with the actual step rescaled to `σᵢ` (F9.4).
    pub half_delta: f64,
}

/// The values of every sample (`store_samples`, F9.4).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SamplesOut {
    /// Ids of the variables, the columns of `values`.
    pub variables: Vec<String>,
    /// N × n, in sample-index order.
    pub values: Vec<Vec<f64>>,
    /// FS of each sample; `null` in the failed ones.
    pub fos: Vec<Option<f64>>,
    /// Cause of each failed sample (`"<status>: <reason>"`); `null` in the valid ones.
    pub failure: Vec<Option<String>>,
}

/// `probabilistic.sensitivity` (F9.6).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SensitivityOut {
    pub points: usize,
    pub span_sd: f64,
    pub results: Vec<SensitivityMethodOut>,
}

/// The sensitivity of one method.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SensitivityMethodOut {
    pub method: MethodKind,
    pub surface: SurfaceOut,
    /// Sorted by `swing`, descending (ties: input order; the null `swing` last).
    pub variables: Vec<SensitivityVar>,
}

/// The sweep of one variable.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SensitivityVar {
    pub variable: String,
    pub values: Vec<f64>,
    /// `null` where the method does not converge, with its cause in `failure` (same index).
    pub fos: Vec<Option<f64>>,
    pub failure: Vec<Option<String>>,
    pub fos_at_low: Option<f64>,
    pub fos_at_high: Option<f64>,
    /// `|high − low|`; `None` when either end does not converge.
    pub swing: Option<f64>,
}
