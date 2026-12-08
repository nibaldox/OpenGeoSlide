//! The driver of the probabilistic analysis: applies a sample to a cloned [`Prepared`], evaluates the factor of safety
//! on the fixed surface (or searches again per sample), and builds the statistics, the PoF, the indices, Taylor, the
//! sensitivity and the report (F9.3 to F9.7, `PROPUESTA.md` §3, §4, §7 and §8, `ref_prob.py` sections 5, 7, 8 and 9).
//!
//! **Owner in wave 1: M2-E2.** Every body of the skeleton of wave 0 is implemented here; the sampling that [`run`] calls
//! (`draw_mc`, `draw_lhs`) and the effective moments that [`variable_out`] echoes are **M2-E1**'s. The signatures are the
//! ones that the reference consumes, with these changes in the `pub(crate)` ones (the names of the report are frozen and
//! untouched): `fixed_surfaces` also takes the model (the surface that the document declares is used as it is, not the
//! trimmed copy of the report), and `taylor` and `sensitivity` take the surface of the report next to the one that is
//! evaluated, as `(surface, surface_out)`, and `sensitivity` its `(points, span_sd)`.
//!
//! What E2 must keep (E19a, F9):
//! - the material of a sample is re-resolved with [`crate::strength::resolve_one`] on a copy of the material with the
//!   field replaced; several variables of one material are applied to the same copy before resolving, once (§7.2);
//! - `unit_weight` also moves `unit_weight_sat` by the same amount when the material declares it; a result `≤ 0` makes
//!   the sample failed with the cause `invalid_unit_weight_sat` (E19a.3);
//! - `piezometric_shift` moves the whole piezometric line in `y` (ponded water is automatic, as today); with
//!   `target.piezometric` (F10.9) it moves that named line instead, and only that one: the `u` and the column of `γsat` of
//!   the materials that name it follow, and the default line stays (and the other way round, even when the two are equal
//!   by coordinates: [`crate::pore::PoreModel::from_model`] keeps each material on the line it names). `kh`
//!   replaces the one of the load case; under `strength_state = "residual"`, `cohesion` and `friction_angle` are the
//!   residual pair (E19a.2);
//! - the cause of a failed sample is `status` and the reason `MethodResult.message` (E19a.9, decision 20), through
//!   [`crate::evaluate_surface_raw`], and a failed sample does not enter the denominator (F9.4);
//! - with `parallel` the samples are evaluated in parallel and gathered by index, and every sum and statistic is
//!   accumulated in index order: the output is the same with and without it, bit by bit (F9.3);
//! - every serialized number is finite; a quotient that is not is `InvalidModel` E-21 (F9.7).

use std::cmp::Ordering;
use std::collections::BTreeMap;

use crate::methods::{SolveOptions, SolveStatus};
use crate::model::{
    Material, MaterialModel, MethodKind, Model, ProbDist, ProbMode, ReliabilityMethod,
    StrengthState,
};
use crate::prob::ProbParam;
use crate::prob::sample::{self, Variable};
use crate::reinforcement::{PileProfiles, pressure_step};
use crate::report::{
    AnalysisReport, BetaOut, CorrelationAchieved, FailureCount, FailureSeenBy, FosStats,
    HistogramOut, PofBounds, PofOut, ProbVariableOut, ProbabilisticReport, ReliabilityMethodOut,
    ReliabilityOut, SamplesOut, SensitivityMethodOut, SensitivityOut, SensitivityVar, SurfaceOut,
    TaylorDirection, TaylorFailure, TaylorNotAtMean, TaylorOut, TaylorTerm,
};
use crate::strength::resolve_one;
use crate::surface::{Polyline, Surface};
use crate::{OgsError, Prepared, SampleFailure, analyze_method, evaluate_surface_raw};

/// `Φ⁻¹(0.975)`: the `z` of the Wilson interval at 95 % (not 1.96; `PROPUESTA.md` §3.9).
pub const Z95: f64 = 1.959963984540054;

/// The cause of a failed sample: the status of the engine and the reason, as `"<status>: <reason>"` in the samples and
/// as a [`crate::report::FailureCount`] in the totals.
pub type FailureCause = (crate::methods::SolveStatus, String);

/// The factor of safety of every sample of one method (`None` in the failed ones) and the cause of each failed one.
pub type SampleColumn = (Vec<Option<f64>>, Vec<Option<FailureCause>>);

/// The name of a status as the report writes it (`snake_case`), the key of the order of the causes.
pub(crate) fn status_name(status: SolveStatus) -> &'static str {
    match status {
        SolveStatus::Converged => "converged",
        SolveStatus::NotConverged => "not_converged",
        SolveStatus::Invalid => "invalid",
    }
}

/// `"<status>: <reason>"`, or just the status when the engine gave no reason (`ref_prob.CliEvaluator.fos`, which strips the
/// trailing `": "`): the text of a failed sample in `samples.failure` and in the sensitivity.
pub(crate) fn cause_text((status, reason): &FailureCause) -> String {
    if reason.is_empty() {
        status_name(*status).to_string()
    } else {
        format!("{}: {reason}", status_name(*status))
    }
}

/// Why an evaluation gave no valid factor of safety, as a status and a reason (E19a.9, decision 20: the reason is
/// `MethodResult.message`; the causes that have no result of the solver get a stable code of their own).
pub(crate) fn failure_cause(failure: SampleFailure) -> FailureCause {
    match failure {
        // The surface cannot be sliced: the CLI of the reference exits with `NoValidSurface` (`invalid: no_valid_surface`).
        SampleFailure::NoSlices => (SolveStatus::Invalid, "no_valid_surface".to_string()),
        // F10.4: a base outside the hull of a pressure grid with `outside: "error"`, or a grid that cannot be evaluated.
        SampleFailure::PoreGridOutside => (
            SolveStatus::Invalid,
            crate::pore::PORE_GRID_OUTSIDE.to_string(),
        ),
        SampleFailure::PoreGridInvalid => (SolveStatus::Invalid, "pore_grid_invalid".to_string()),
        SampleFailure::CrackNotReached => (
            SolveStatus::Invalid,
            crate::crack::TENSION_CRACK_NOT_REACHED.to_string(),
        ),
        SampleFailure::Shansep => (
            SolveStatus::Invalid,
            "shansep_strength_not_finite".to_string(),
        ),
        // The probabilistic analysis is incompatible with a rapid drawdown (E20b §1): no sample reaches this cause today.
        SampleFailure::DrawdownNonFinite => (
            SolveStatus::Invalid,
            crate::drawdown::NON_FINITE_STRENGTH.to_string(),
        ),
        SampleFailure::Solver { status, message } => (status, message.unwrap_or_default()),
        SampleFailure::NonFinite => (SolveStatus::Converged, "non_finite_fos".to_string()),
        SampleFailure::NonPositive => (SolveStatus::Converged, "non_positive_fos".to_string()),
    }
}

/// The failed samples counted by cause, sorted by `(status, reason)` (`ref_prob._failures`).
#[derive(Default)]
pub(crate) struct Causes(BTreeMap<(&'static str, String), (SolveStatus, usize)>);

impl Causes {
    pub(crate) fn add(&mut self, cause: &FailureCause) {
        let entry = self
            .0
            .entry((status_name(cause.0), cause.1.clone()))
            .or_insert((cause.0, 0));
        entry.1 += 1;
    }

    pub(crate) fn total(&self) -> usize {
        self.0.values().map(|(_, n)| *n).sum()
    }

    pub(crate) fn into_counts(self) -> Vec<FailureCount> {
        self.0
            .into_iter()
            .map(|((_, reason), (status, count))| FailureCount {
                status,
                reason,
                count,
            })
            .collect()
    }
}

/// The probabilistic analysis (`ref_prob.probabilistic`). `variables` come from [`crate::prob::validate`]; `report` is
/// the deterministic report of the same `prepared` model, whose surfaces are the ones of `fixed_surface` (zero extra
/// searches). **M2-E2** (the sampling it calls is **M2-E1**).
pub fn run(
    model: &Model,
    prepared: &Prepared,
    report: &AnalysisReport,
    variables: &[Variable],
) -> Result<ProbabilisticReport, OgsError> {
    let spec = model
        .analysis
        .probabilistic
        .as_ref()
        .ok_or_else(|| crate::invalid("el modelo no trae analysis.probabilistic"))?;
    let r = sample::correlation_matrix(variables, &spec.correlations);
    // One sample for every method (F9.4): Monte Carlo and LHS draw it once; Taylor and the sensitivity have none.
    let draw = match spec.reliability.as_ref().map(|rel| (rel.method, rel)) {
        Some((ReliabilityMethod::MonteCarlo, rel)) => Some(sample::draw_mc(
            variables,
            &r,
            rel.samples(),
            rel.seed(),
            0,
        )?),
        Some((ReliabilityMethod::LatinHypercube, rel)) => {
            Some(sample::draw_lhs(variables, &r, rel.samples(), rel.seed())?)
        }
        _ => None,
    };
    // E19c.4: with declared correlations, what the physical samples really have (every sample, valid or not: it is a property
    // of the input). `rho` is the correlation of the normal scores, not of the values.
    let correlation_achieved = draw
        .as_ref()
        .filter(|_| !spec.correlations.is_empty())
        .map(|d| {
            let (pearson, spearman) = sample::achieved_correlation(&d.x);
            CorrelationAchieved { pearson, spearman }
        });
    // Global notes (F9.7): a variable of a material with no `source`, and a truncation that cuts a mass of 1e-6 or more.
    let mut warnings = Vec::new();
    if variables
        .iter()
        .any(|v| v.source.is_none() && v.target.material.is_some())
    {
        warnings.push(VARIABLES_WITHOUT_SOURCE.to_string());
    }
    if variables.iter().any(|v| v.lost >= sample::TRUNCATED_MASS) {
        warnings.push(PROB_TRUNCATED_VARIABLES.to_string());
    }
    let mut out = ProbabilisticReport {
        variables: variables.iter().map(variable_out).collect(),
        correlation: r.clone(),
        warnings,
        reliability: None,
        sensitivity: None,
    };
    // `fixed_surface`: the surface of each method is the one of the deterministic report (zero extra searches).
    let fixed = fixed_surfaces(model, report);
    if let Some(rel) = &spec.reliability {
        let method = rel.method;
        let sampled = method != ReliabilityMethod::Taylor;
        let search_per_sample = rel.mode() == ProbMode::SearchPerSample;
        let mut results = Vec::with_capacity(fixed.len());
        // The factor of safety of every sample for every method, in index order: the ones that `failures_seen_by`
        // (E19b.2) reads. Each method is evaluated once, as before.
        let mut columns: Vec<SampleColumn> = Vec::new();
        for ((m, surface), method_report) in fixed.iter().zip(&report.results) {
            let surface_out = &method_report.surface;
            results.push(match &draw {
                Some(draw) => {
                    // `search_per_sample`: the surface of each sample is the one of its own search (no surface here).
                    let (f, causes) = run_samples(
                        model,
                        prepared,
                        variables,
                        &draw.x,
                        *m,
                        (!search_per_sample).then_some(surface),
                    );
                    let stats = reliability_stats(
                        *m,
                        surface_out.clone(),
                        &f,
                        &causes,
                        &draw.x,
                        variables,
                        rel.store_samples(),
                    );
                    columns.push((f, causes));
                    stats
                }
                None => taylor(model, prepared, variables, &r, *m, (surface, surface_out))?,
            });
        }
        // E19b.2: what the other methods give in the failed samples of each one.
        if draw.is_some() {
            for (i, result) in results.iter_mut().enumerate() {
                let methods: Vec<MethodKind> = fixed.iter().map(|(m, _)| *m).collect();
                result.failures_seen_by = failures_seen_by(i, &methods, &columns);
            }
        }
        out.reliability = Some(ReliabilityOut {
            method,
            mode: sampled.then(|| rel.mode()),
            samples: sampled.then(|| rel.samples()),
            seed: sampled.then(|| rel.seed()),
            correlation_achieved,
            results,
        });
    }
    // The sensitivity is always on the fixed surface (F9.6).
    if let Some(sens) = &spec.sensitivity {
        let (points, span_sd) = (sens.points(), sens.span_sd());
        let mut results = Vec::with_capacity(fixed.len());
        for ((m, surface), method_report) in fixed.iter().zip(&report.results) {
            results.push(sensitivity(
                model,
                prepared,
                variables,
                *m,
                (surface, &method_report.surface),
                (points, span_sd),
            )?);
        }
        out.sensitivity = Some(SensitivityOut {
            points,
            span_sd,
            results,
        });
    }
    check_finite(&out)?;
    Ok(out)
}

/// E-21: every number of the report is finite (the rule of finitude of the engine: a `null` in the output rejects the
/// whole report in the web). The indices that are `None` by design (σ = 0, μ ≤ 0) are not numbers and pass.
fn check_finite(out: &ProbabilisticReport) -> Result<(), OgsError> {
    fn finite(x: f64, what: impl FnOnce() -> String) -> Result<(), OgsError> {
        if x.is_finite() {
            Ok(())
        } else {
            Err(crate::invalid(format!(
                "el resultado probabilístico no es finito ({})",
                what()
            )))
        }
    }
    fn finite_opt(x: Option<f64>, what: impl FnOnce() -> String) -> Result<(), OgsError> {
        x.map_or(Ok(()), |x| finite(x, what))
    }
    for v in &out.variables {
        for (name, x) in [
            ("value", v.value),
            ("sd", v.sd),
            ("effective_mean", v.effective_mean),
            ("effective_sd", v.effective_sd),
        ] {
            finite(x, || format!("la variable '{}': {name}", v.id))?;
        }
    }
    for (i, row) in out.correlation.iter().enumerate() {
        for &x in row {
            finite(x, || format!("la matriz de correlación, fila {i}"))?;
        }
    }
    if let Some(rel) = &out.reliability {
        if let Some(c) = &rel.correlation_achieved {
            for (name, matrix) in [("pearson", &c.pearson), ("spearman", &c.spearman)] {
                for (i, row) in matrix.iter().enumerate() {
                    for &x in row {
                        finite(x, || format!("correlation_achieved.{name}, fila {i}"))?;
                    }
                }
            }
        }
        for m in &rel.results {
            let method = crate::method_name(m.method);
            let at = |what: &str| format!("{method}: {what}");
            if let Some(f) = &m.fos {
                finite_opt(f.mean, || at("fos.mean"))?;
                finite_opt(f.at_model_values, || at("fos.at_model_values"))?;
                finite(f.sd, || at("fos.sd"))?;
                for (name, x) in [
                    ("fos.min", f.min),
                    ("fos.max", f.max),
                    ("fos.p5", f.p5),
                    ("fos.p50", f.p50),
                    ("fos.p95", f.p95),
                ] {
                    finite_opt(x, || at(name))?;
                }
            }
            if let Some(p) = &m.pof {
                finite(p.value, || at("pof.value"))?;
                finite(p.ci_low, || at("pof.ci_low"))?;
                finite(p.ci_high, || at("pof.ci_high"))?;
                finite_opt(p.upper_bound, || at("pof.upper_bound"))?;
                if let Some(b) = &p.bounds {
                    finite(b.low, || at("pof.bounds.low"))?;
                    finite(b.high, || at("pof.bounds.high"))?;
                }
            }
            if let Some(b) = &m.beta {
                for (name, x) in [
                    ("beta.normal", b.normal),
                    ("beta.lognormal", b.lognormal),
                    ("beta.pof_normal", b.pof_normal),
                    ("beta.pof_lognormal", b.pof_lognormal),
                ] {
                    finite_opt(x, || at(name))?;
                }
            }
            if let Some(h) = &m.histogram {
                finite(h.min, || at("histogram.min"))?;
                finite(h.max, || at("histogram.max"))?;
            }
            if let Some(t) = &m.taylor {
                finite(t.fos_at_model_values, || at("taylor.fos_at_model_values"))?;
                finite(t.sd, || at("taylor.sd"))?;
                for v in &t.not_at_mean {
                    for (name, x) in [
                        ("value", v.value),
                        ("sd", v.sd),
                        ("effective_mean", v.effective_mean),
                        ("effective_sd", v.effective_sd),
                    ] {
                        finite(x, || {
                            at(&format!("taylor.not_at_mean.{}.{name}", v.variable))
                        })?;
                    }
                }
                for term in &t.terms {
                    for (name, x) in [
                        ("fos_plus", term.fos_plus),
                        ("fos_minus", term.fos_minus),
                        ("step_plus", term.step_plus),
                        ("step_minus", term.step_minus),
                        ("half_delta", term.half_delta),
                    ] {
                        finite(x, || at(&format!("taylor.{}.{name}", term.variable)))?;
                    }
                }
            }
            if let Some(s) = &m.samples {
                for row in &s.values {
                    for &x in row {
                        finite(x, || at("samples.values"))?;
                    }
                }
                for &x in s.fos.iter().flatten() {
                    finite(x, || at("samples.fos"))?;
                }
            }
        }
    }
    if let Some(sens) = &out.sensitivity {
        for m in &sens.results {
            let method = crate::method_name(m.method);
            for v in &m.variables {
                let at = |what: &str| format!("{method}: sensitivity.{}.{what}", v.variable);
                for &x in &v.values {
                    finite(x, || at("values"))?;
                }
                for &x in v.fos.iter().flatten() {
                    finite(x, || at("fos"))?;
                }
                for (name, x) in [
                    ("fos_at_low", v.fos_at_low),
                    ("fos_at_high", v.fos_at_high),
                    ("swing", v.swing),
                ] {
                    finite_opt(x, || at(name))?;
                }
            }
        }
    }
    Ok(())
}

/// Informative note: a material variable has no `source` (F9.2).
pub const VARIABLES_WITHOUT_SOURCE: &str = "variables_without_source";
/// Informative note: some variable loses a mass of 1e-6 or more by its truncation (F9.7).
pub const PROB_TRUNCATED_VARIABLES: &str = "prob_truncated_variables";

/// `Σ x` in index order (`ref_prob.seq_sum`: a strict accumulation, not a pairwise sum). **M2-E2.**
pub fn seq_sum(x: &[f64]) -> f64 {
    let mut sum = 0.0;
    for &v in x {
        sum += v;
    }
    sum
}

/// `μ` and `σ` (n − 1) of two passes, both sequential (`ref_prob.mean_sd`). **M2-E2.**
pub fn mean_sd(x: &[f64]) -> (f64, f64) {
    let n = x.len();
    if n == 0 {
        return (0.0, 0.0);
    }
    let mu = seq_sum(x) / n as f64;
    if n == 1 {
        // The reference divides by zero here; the callers need at least two valid samples (F9.4).
        return (mu, 0.0);
    }
    let mut squares = 0.0;
    for &v in x {
        let d = v - mu;
        squares += d * d;
    }
    (mu, (squares / (n - 1) as f64).sqrt())
}

/// Percentile of type 7 of Hyndman and Fan (1996), of a sorted vector: `h = (n − 1)·p`, linear interpolation
/// (`ref_prob.percentile7`). **M2-E2.**
pub fn percentile7(sorted: &[f64], p: f64) -> f64 {
    let n = sorted.len();
    let h = (n - 1) as f64 * p;
    let lo = h.floor() as usize;
    let hi = (lo + 1).min(n - 1);
    sorted[lo] + (h - lo as f64) * (sorted[hi] - sorted[lo])
}

/// 30 classes between the minimum and the maximum: class `min(29, ⌊30(x − min)/(max − min)⌋)`, all in class 0 when
/// `max = min`. Returns `(min, max, counts)` (`ref_prob.histogram30`). **M2-E2.**
pub fn histogram30(f: &[f64]) -> (f64, f64, Vec<usize>) {
    let lo = f.iter().copied().fold(f64::INFINITY, f64::min);
    let hi = f.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    let mut counts = vec![0_usize; 30];
    if hi > lo {
        for &v in f {
            let class = (30.0 * (v - lo) / (hi - lo)).floor() as usize;
            counts[class.min(29)] += 1;
        }
    } else {
        counts[0] = f.len();
    }
    (lo, hi, counts)
}

/// Wilson interval at 95 % of `k` failures in `n` (`ref_prob.wilson`, with [`Z95`]); the lower limit is exactly 0 when
/// `k = 0`. **M2-E2.**
pub fn wilson(k: usize, n: usize) -> (f64, f64) {
    let (kf, nf) = (k as f64, n as f64);
    let p = kf / nf;
    let den = 1.0 + Z95 * Z95 / nf;
    let centre = (p + Z95 * Z95 / (2.0 * nf)) / den;
    let half = Z95 * (p * (1.0 - p) / nf + Z95 * Z95 / (4.0 * nf * nf)).sqrt() / den;
    // With no failures the lower limit is exactly 0, and with all of them the upper one is exactly 1.
    let lo = if k == 0 {
        0.0
    } else {
        (centre - half).max(0.0)
    };
    let hi = if k == n {
        1.0
    } else {
        (centre + half).min(1.0)
    };
    (lo, hi)
}

/// `β = (μ − 1)/σ`; `None` when `σ = 0` (`ref_prob.beta_normal`). **M2-E2.**
pub fn beta_normal(mu: f64, sd: f64) -> Option<f64> {
    (sd > 0.0).then(|| (mu - 1.0) / sd)
}

/// `β = ln(μ/√(1 + V²))/√ln(1 + V²)`, `V = σ/μ`; `None` when `μ ≤ 0` or `σ = 0` (`ref_prob.beta_lognormal`).
/// **M2-E2.**
pub fn beta_lognormal(mu: f64, sd: f64) -> Option<f64> {
    if !(mu > 0.0 && sd > 0.0) {
        return None;
    }
    let q = sd / mu;
    let v2 = q * q;
    let s2 = v2.ln_1p();
    Some((mu.ln() - 0.5 * v2.ln_1p()) / s2.sqrt())
}

/// `Φ(−β)`, `None` for `None` (`ref_prob.pof_from_beta`). **M2-E2.**
pub fn pof_from_beta(beta: Option<f64>) -> Option<f64> {
    beta.map(|b| sample::ndtr(-b))
}

/// `√(p(1 − p)/n)`, the standard error of a probability by count (`ref_prob.se_pof`). **M2-E2.**
pub fn se_pof(p: f64, n: usize) -> f64 {
    (p * (1.0 - p) / n as f64).sqrt()
}

/// Standard error of `β_N` by the delta method (`PROPUESTA.md` §4, `ref_prob.se_beta_normal`). **M2-E2.**
pub fn se_beta_normal(f: &[f64]) -> f64 {
    let (mu, sd, g, k) = moments(f);
    let b = (mu - 1.0) / sd;
    ((1.0 + b * b * (k - 1.0) / 4.0 - b * g).max(0.0) / f.len() as f64).sqrt()
}

/// `(μ, σ, skewness γ, kurtosis κ)` of the sample (kurtosis not excess), for the delta method (`ref_prob._moments`).
fn moments(f: &[f64]) -> (f64, f64, f64, f64) {
    let (mu, sd) = mean_sd(f);
    let n = f.len() as f64;
    let (mut cubes, mut fourths) = (0.0, 0.0);
    for &v in f {
        let d = (v - mu) / sd;
        cubes += d.powi(3);
        fourths += d.powi(4);
    }
    (mu, sd, cubes / n, fourths / n)
}

/// Standard error of `β_LN` by the delta method (`PROPUESTA.md` §4, `ref_prob.se_beta_lognormal`). **M2-E2.**
pub fn se_beta_lognormal(f: &[f64]) -> f64 {
    let (mu, sd, g, k) = moments(f);
    let v = sd / mu;
    let s2 = (v * v).ln_1p();
    // ∂β/∂s² with μ fixed, and the gradient of β with respect to (μ, σ).
    let dbs = -0.5 * mu.ln() * s2.powf(-1.5) - 0.25 * s2.powf(-0.5);
    let ds_dmu = -2.0 * v * v / (mu * (1.0 + v * v));
    let ds_dsd = 2.0 * v / (mu * (1.0 + v * v));
    let gm = 1.0 / (mu * s2.sqrt()) + dbs * ds_dmu;
    let gs = dbs * ds_dsd;
    let var =
        gm * gm * sd * sd + gs * gs * sd * sd * (k - 1.0) / 4.0 + 2.0 * gm * gs * g * sd * sd / 2.0;
    (var.max(0.0) / f.len() as f64).sqrt()
}

/// A copy of `prepared` with the values of the sample applied (F9.2, `ref_prob.apply_sample`): the materials, with
/// [`crate::strength::resolve_one`] and the `unit_weight_sat` of E19a.3, the piezometric line and the `kh` of the load
/// case. `values[j]` is the value of `variables[j]`. **M2-E2.**
pub(crate) fn apply_sample(
    model: &Model,
    prepared: &Prepared,
    variables: &[Variable],
    values: &[f64],
) -> Result<Prepared, SampleFailure> {
    debug_assert_eq!(variables.len(), values.len());
    let mut out = prepared.clone();
    let state = model.analysis.strength_state();
    let residual = state == StrengthState::Residual;
    // The materials that a variable changes: one copy of each, so that several variables of one material are applied to
    // the same copy and the material is resolved once (`PROPUESTA.md` §7.2).
    let mut patched: Vec<(usize, Material)> = Vec::new();
    for (v, &x) in variables.iter().zip(values) {
        match v.param {
            // The whole piezometric line moves in `y`; the water over the ground is the ponded water of the engine.
            ProbParam::PiezometricShift => {
                // F10.9: with `target.piezometric` the named line moves, and not the default one (AG-W1a).
                if let Some(line_id) = v.target.piezometric.as_deref() {
                    crate::pore::shift_named_line(&mut out.pm, line_id, x);
                } else if let Some(line) = out.pm.piezometric.as_mut() {
                    for point in line.iter_mut() {
                        point[1] += x;
                    }
                }
            }
            // `kh` replaces the one of the load case (`kv` stays).
            ProbParam::Kh => out.load_case.kh = x,
            param => {
                let Some(i) = v
                    .target
                    .material
                    .as_deref()
                    .and_then(|id| model.materials.iter().position(|m| m.id == id))
                else {
                    continue;
                };
                let slot = match patched.iter().position(|(k, _)| *k == i) {
                    Some(slot) => slot,
                    None => {
                        patched.push((i, model.materials[i].clone()));
                        patched.len() - 1
                    }
                };
                let m = &mut patched[slot].1;
                // Under `strength_state = "residual"` the pair that the analysis uses is the residual one (E19a.2).
                let use_residual = residual && m.model == MaterialModel::MohrCoulomb;
                match param {
                    ProbParam::UnitWeight => {
                        m.unit_weight = x;
                        // E19a.3: γsat moves by the same amount as γ (the convention of cSlope).
                        if let Some(sat) = m.unit_weight_sat {
                            let shifted = sat + (x - v.value);
                            if !(shifted.is_finite() && shifted > 0.0) {
                                return Err(SampleFailure::Solver {
                                    status: SolveStatus::Invalid,
                                    message: Some(INVALID_UNIT_WEIGHT_SAT.to_string()),
                                });
                            }
                            m.unit_weight_sat = Some(shifted);
                        }
                    }
                    ProbParam::Cohesion => match m.residual.as_mut() {
                        Some(r) if use_residual => r.cohesion = x,
                        _ => m.cohesion = Some(x),
                    },
                    ProbParam::FrictionAngle => match m.residual.as_mut() {
                        Some(r) if use_residual => r.friction_angle = x,
                        _ => m.friction_angle = Some(x),
                    },
                    ProbParam::Ru => m.ru = Some(x),
                    ProbParam::UndrainedStrength => m.undrained_strength = Some(x),
                    ProbParam::StrengthGradient => m.strength_gradient = Some(x),
                    ProbParam::Ucs => m.ucs = Some(x),
                    ProbParam::Gsi => m.gsi = Some(x),
                    ProbParam::Mi => m.mi = Some(x),
                    ProbParam::Disturbance => m.disturbance = Some(x),
                    // Handled above.
                    ProbParam::PiezometricShift | ProbParam::Kh => {}
                }
            }
        }
    }
    // The re-resolution goes through the same function as the deterministic analysis (tan φ, mb, s, a, the profile of
    // Su), without validating: the sample is inside the domain by construction.
    for (i, m) in &patched {
        out.pm.materials[*i] = resolve_one(m, state);
    }
    Ok(out)
}

/// The reason of a sample that has `γsat ≤ 0` after the shift of E19a.3.
pub const INVALID_UNIT_WEIGHT_SAT: &str = "invalid_unit_weight_sat";

/// The factor of safety of `method` on a fixed `surface` for the sample already applied in `prepared`, or the cause of
/// the failure (`ref_prob.CliEvaluator.fos`, over [`crate::evaluate_surface_raw`]). **M2-E2.**
pub(crate) fn evaluate_sample(
    model: &Model,
    prepared: &Prepared,
    method: MethodKind,
    surface: &Surface,
) -> Result<f64, SampleFailure> {
    // A polyline is fitted to the ground as in the deterministic path (`analyze_method`); a circle is as it is. The
    // geometry does not depend on the sample, so the result is the one of the deterministic analysis.
    let fitted;
    let surface = if surface.is_polyline() {
        fitted = surface
            .fit_to_ground(&prepared.pm)
            .map_err(|reason| SampleFailure::Solver {
                status: SolveStatus::Invalid,
                message: Some(reason.to_string()),
            })?;
        &fitted
    } else {
        surface
    };
    // The pressure profiles of the piles (Ito-Matsui) read the soil of the sample; free without such piles.
    let profiles = PileProfiles::try_with_step(
        &model.reinforcements,
        &prepared.pm,
        pressure_step(model.units.as_deref()),
    )
    .map_err(|_| SampleFailure::Solver {
        status: SolveStatus::Invalid,
        message: Some("invalid_pile_pressure".to_string()),
    })?;
    // As `analyze_method` solves the final surface: the options follow the kind of surface that is analysed.
    let opts = SolveOptions {
        circular: !surface.is_polyline(),
        ..prepared.opts
    };
    let errors = crate::CandidateErrors::default();
    evaluate_surface_raw(
        model,
        &prepared.pm,
        &prepared.load_case,
        &profiles,
        method,
        (&opts, &errors),
        surface,
    )
    .map(|result| result.fos)
}

/// The surface of each method of the deterministic report, in the order of `analysis.methods` (`ref_prob.fixed_surfaces`):
/// the one of the document when it declares `analysis.surface` and no search, and the critical one of the search of the
/// method otherwise. A polyline is returned as declared: [`evaluate_sample`] fits it to the ground, as the deterministic
/// analysis does.
pub(crate) fn fixed_surfaces(model: &Model, report: &AnalysisReport) -> Vec<(MethodKind, Surface)> {
    report
        .results
        .iter()
        .map(|result| {
            let surface = match (&model.analysis.search, &model.analysis.surface) {
                // The surface that the document declares: exactly that one (not the trimmed copy of the report).
                (None, Some(spec)) => Surface::from_spec(spec),
                // The critical one of the deterministic search of the method.
                _ => match &result.surface {
                    SurfaceOut::Circle(c) => Surface::Circle(*c),
                    SurfaceOut::Polyline { points } => {
                        Surface::Polyline(Polyline::declared(points.clone()))
                    }
                },
            };
            (result.method, surface)
        })
        .collect()
}

/// The factor of safety of each row of the sample, in index order, and the cause of each failed one
/// (`ref_prob.run_samples`); `surface = None` repeats the whole search of the document in every sample
/// (`search_per_sample`). **M2-E2.**
#[allow(clippy::type_complexity)]
pub(crate) fn run_samples(
    model: &Model,
    prepared: &Prepared,
    variables: &[Variable],
    x: &[Vec<f64>],
    method: MethodKind,
    surface: Option<&Surface>,
) -> (Vec<Option<f64>>, Vec<Option<FailureCause>>) {
    // Each row depends only on itself (the generator is a counter, the clone of `prepared` is its own), so the order of
    // evaluation and the number of threads change nothing; the results are gathered by index.
    let rows = map_range(x.len(), |k| {
        let row = &x[k];
        match surface {
            Some(surface) => apply_sample(model, prepared, variables, row)
                .and_then(|sample| evaluate_sample(model, &sample, method, surface))
                .map_err(failure_cause),
            None => apply_sample(model, prepared, variables, row)
                .map_err(failure_cause)
                .and_then(|sample| search_sample(model, &sample, method)),
        }
    });
    let mut f = Vec::with_capacity(rows.len());
    let mut causes = Vec::with_capacity(rows.len());
    for row in rows {
        match row {
            Ok(fos) => {
                f.push(Some(fos));
                causes.push(None);
            }
            Err(cause) => {
                f.push(None);
                causes.push(Some(cause));
            }
        }
    }
    (f, causes)
}

/// `0..n` mapped to a vector in index order: in parallel with the feature `parallel` and in order without it; the
/// output is the same in both builds.
#[cfg(feature = "parallel")]
fn map_range<R, F>(n: usize, f: F) -> Vec<R>
where
    R: Send,
    F: Fn(usize) -> R + Sync + Send,
{
    use rayon::prelude::*;
    (0..n).into_par_iter().map(f).collect()
}

#[cfg(not(feature = "parallel"))]
fn map_range<R, F>(n: usize, f: F) -> Vec<R>
where
    F: Fn(usize) -> R + Sync,
{
    (0..n).map(f).collect()
}

/// `search_per_sample`: the whole search of the document, repeated on the sample already applied in `prepared`, and the
/// factor of safety of the critical surface it finds (`ref_prob.CliEvaluator.fos` with `surface = None`).
fn search_sample(
    model: &Model,
    prepared: &Prepared,
    method: MethodKind,
) -> Result<f64, FailureCause> {
    let report = match analyze_method(
        model,
        &prepared.pm,
        &prepared.load_case,
        method,
        &prepared.opts,
    ) {
        Ok(report) => report,
        // No admissible surface in this sample: the reference says `invalid: no_valid_surface`.
        Err(OgsError::NoValidSurface(_) | OgsError::NoSurface) => {
            return Err((SolveStatus::Invalid, "no_valid_surface".to_string()));
        }
        Err(_) => return Err((SolveStatus::Invalid, "invalid_model".to_string())),
    };
    if report.status != SolveStatus::Converged {
        return Err((report.status, status_reason(&report.warnings)));
    }
    match report.fos {
        Some(fos) if !fos.is_finite() => {
            Err((SolveStatus::Converged, "non_finite_fos".to_string()))
        }
        Some(fos) if fos > 0.0 => Ok(fos),
        Some(_) => Err((SolveStatus::Converged, "non_positive_fos".to_string())),
        None => Err((SolveStatus::Converged, "non_finite_fos".to_string())),
    }
}

/// The notes that the report writes in `warnings` before the reason of the state (`lib.rs`, `analyze_method`: the water
/// note, the default `γw`, a dry material with `γsat` (E20r), a load outside the mass, the notes of the reinforcements, the rigid wall crossed (MB-E35), the notes of the slicing and the
/// advisories of the effective block of a search).
const NOTES_BEFORE_THE_REASON: [&str; 13] = [
    "water_above_ground",
    crate::model::WATER_UNIT_WEIGHT_DEFAULT,
    crate::pore::DRY_UNIT_WEIGHT_SAT_IGNORED,
    crate::loads::LOAD_OUTSIDE_MASS,
    crate::reinforcement::REINFORCEMENT_OUTSIDE_MASS,
    crate::reinforcement::REINFORCEMENT_COMPRESSION_IGNORED,
    crate::reinforcement::STRUCTURAL_CHECKS_NOT_COVERED,
    crate::reinforcement::REINFORCEMENT_ACTIVE_COMPRESSION,
    crate::rigid_wall::RIGID_WALL_CROSSED,
    crate::slicer::TRUNCATED_MASS,
    crate::slicer::TRUNCATED_DRIVING_MASS,
    "effective_width_below_min",
    "effective_ends_outside_range",
];

/// The reason of a method that did not converge, read from the `warnings` of its report (`MethodResult.message` goes
/// there, after the notes that precede it and before the notes of the state): the first warning that is not one of those
/// notes, or empty. `warnings[0]` was `truncated_mass` when the mass was cut (E19b.4, X51). `ref_prob.status_reason`.
pub fn status_reason(warnings: &[String]) -> String {
    warnings
        .iter()
        .find(|w| !NOTES_BEFORE_THE_REASON.contains(&w.as_str()))
        .cloned()
        .unwrap_or_default()
}

/// Statistics, PoF and `β` of the valid samples, in index order, and the notes and warnings of the method
/// (`ref_prob.reliability_stats`): `probabilistic_failed_samples`, `prob_no_valid_samples`, `pof_zero_count`,
/// `pof_few_failures`, `prob_constant_fos`. **M2-E2.**
pub fn reliability_stats(
    method: MethodKind,
    surface: SurfaceOut,
    f: &[Option<f64>],
    causes: &[Option<FailureCause>],
    x: &[Vec<f64>],
    variables: &[Variable],
    store_samples: bool,
) -> ReliabilityMethodOut {
    let n = f.len();
    let valid: Vec<f64> = f.iter().filter_map(|v| *v).collect();
    let (n_valid, n_failed) = (valid.len(), n - valid.len());
    let mut by_cause = Causes::default();
    for cause in causes.iter().flatten() {
        by_cause.add(cause);
    }
    let mut out = ReliabilityMethodOut {
        method,
        surface,
        status: SolveStatus::Converged,
        message: None,
        n_valid,
        n_failed,
        failures: by_cause.into_counts(),
        failures_seen_by: Vec::new(),
        failed_evaluations: Vec::new(),
        fos: None,
        pof: None,
        beta: None,
        histogram: None,
        taylor: None,
        samples: None,
        warnings: Vec::new(),
    };
    if n_failed as f64 > 0.01 * n as f64 {
        out.warnings.push(PROBABILISTIC_FAILED_SAMPLES.to_string());
    }
    if n_valid < 2 {
        out.status = SolveStatus::NotConverged;
        out.message = Some(PROB_NO_VALID_SAMPLES.to_string());
    } else {
        let (mu, mut sd) = mean_sd(&valid);
        let mut sorted = valid.clone();
        sorted.sort_by(f64::total_cmp);
        let (lowest, highest) = (sorted[0], sorted[n_valid - 1]);
        // Every valid FS is the same: σ is exactly 0 and the indices are null, with a note (decision 12).
        if lowest == highest {
            sd = 0.0;
            out.warnings.push(PROB_CONSTANT_FOS.to_string());
        }
        out.fos = Some(FosStats {
            mean: Some(mu),
            at_model_values: None,
            sd,
            min: Some(lowest),
            max: Some(highest),
            p5: Some(percentile7(&sorted, 0.05)),
            p50: Some(percentile7(&sorted, 0.50)),
            p95: Some(percentile7(&sorted, 0.95)),
        });
        // The PoF is the count of `F < 1` (strict) among the valid samples, with its Wilson interval.
        let count = valid.iter().filter(|&&v| v < 1.0).count();
        let (ci_low, ci_high) = wilson(count, n_valid);
        let mut pof = PofOut {
            count,
            value: count as f64 / n_valid as f64,
            ci_low,
            ci_high,
            upper_bound: None,
            bounds: None,
        };
        if count == 0 {
            // Rule of three; the web shows «PoF < 3/N», never «0 %».
            pof.upper_bound = Some(3.0 / n_valid as f64);
            out.warnings.push(POF_ZERO_COUNT.to_string());
        } else if count < 10 {
            out.warnings.push(POF_FEW_FAILURES.to_string());
        }
        // E19b.1 and E19b.3: with failed samples, the PoF between counting them as safe and as failures, over the
        // requested samples; the warning when counting them as failures could at least double the PoF.
        if n_failed > 0 {
            let low = count as f64 / n as f64;
            let high = (count + n_failed) as f64 / n as f64;
            pof.bounds = Some(PofBounds { low, high });
            if count == 0 || high >= 2.0 * pof.value {
                out.warnings.push(POF_FAILED_SENSITIVE.to_string());
            }
        }
        out.pof = Some(pof);
        let (bn, bl) = (beta_normal(mu, sd), beta_lognormal(mu, sd));
        out.beta = Some(BetaOut {
            normal: bn,
            lognormal: bl,
            pof_normal: pof_from_beta(bn),
            pof_lognormal: pof_from_beta(bl),
        });
        let (min, max, counts) = histogram30(&valid);
        out.histogram = Some(HistogramOut { min, max, counts });
    }
    if store_samples {
        out.samples = Some(SamplesOut {
            variables: variables.iter().map(|v| v.id.clone()).collect(),
            values: x.to_vec(),
            fos: f.to_vec(),
            failure: causes
                .iter()
                .map(|cause| cause.as_ref().map(cause_text))
                .collect(),
        });
    }
    out
}

/// `failures_seen_by` of the method `this` (E19b.2): for each other method, of the samples in which `this` failed, how
/// many converged in the other one and in how many of them the other one gave `F < 1`. `columns[k]` is the `(F, causes)`
/// of `methods[k]`, in index order. Empty without failed samples or with a single method.
pub fn failures_seen_by(
    this: usize,
    methods: &[MethodKind],
    columns: &[SampleColumn],
) -> Vec<FailureSeenBy> {
    let failed: Vec<usize> = columns[this]
        .0
        .iter()
        .enumerate()
        .filter_map(|(k, f)| f.is_none().then_some(k))
        .collect();
    if failed.is_empty() {
        return Vec::new();
    }
    let mut out = Vec::new();
    for (other, (f, _)) in columns.iter().enumerate() {
        if other == this {
            continue;
        }
        let seen: Vec<f64> = failed.iter().filter_map(|&k| f[k]).collect();
        out.push(FailureSeenBy {
            method: methods[other],
            n_converged: seen.len(),
            n_below_one: seen.iter().filter(|&&v| v < 1.0).count(),
        });
    }
    out
}

/// More than 1 % of the samples of a method failed (F9.4).
pub const PROBABILISTIC_FAILED_SAMPLES: &str = "probabilistic_failed_samples";
/// No valid sample has `F < 1`: `pof = 0` with the upper bound `3/n` (informative note, F9.4).
pub const POF_ZERO_COUNT: &str = "pof_zero_count";
/// Fewer than 10 failures: the PoF by count is poorly determined (warning, F9.4).
pub const POF_FEW_FAILURES: &str = "pof_few_failures";
/// Failed samples and `bounds.high ≥ 2·pof` (or `pof = 0`): counting them as failures could at least double the PoF
/// (warning, E19b.3).
pub const POF_FAILED_SENSITIVE: &str = "pof_failed_sensitive";

/// Taylor is the method of Duncan (2000), evaluated at the values of the model and with the nominal deviations: when the
/// distribution that is sampled has another mean or another deviation (a truncation, an asymmetric marginal), `β` and `Φ(−β)`
/// can differ a lot from the ones of Monte Carlo and LHS (warning, E19c.2).
pub const TAYLOR_NOT_AT_MEAN: &str = "taylor_not_at_mean";
/// Taylor: `max(Φ(−β_N), Φ(−β_LN)) ≥ 1e-3` and the two PoF differ by more than 10 % of the larger: the assumed shape of the
/// distribution of the FS dominates the result and Taylor does not determine it (warning, E19e.2).
pub const TAYLOR_DISTRIBUTION_SENSITIVE: &str = "taylor_distribution_sensitive";
/// `taylor_distribution_sensitive`: the larger of the two PoF must be at least this…
pub const TAYLOR_SENSITIVE_MIN_POF: f64 = 1e-3;
/// … and the relative difference (to the larger) above this.
pub const TAYLOR_SENSITIVE_REL_DIFF: f64 = 0.10;
/// Some of the `2n + 1` evaluations of Taylor did not give a valid FS (status `NotConverged`, E19c.5).
pub const TAYLOR_EVALUATION_FAILED: &str = "taylor_evaluation_failed";
/// `taylor_not_at_mean`: the effective mean is farther from the value of the model than this fraction of the effective deviation…
pub const TAYLOR_MEAN_SHIFT: f64 = 0.05;
/// … or the effective deviation is below this fraction of the nominal one.
pub const TAYLOR_SD_RATIO: f64 = 0.9;

/// The variables whose distribution has another mean or another deviation than the ones Taylor uses (E19c.2): the effective
/// mean differs from the value of the model by more than `0.05·σ_eff`, or `σ_eff < 0.9·σ_nominal` (`ref_prob.taylor`).
fn taylor_not_at_mean(variables: &[Variable]) -> Vec<TaylorNotAtMean> {
    variables
        .iter()
        .filter_map(|v| {
            let (effective_mean, effective_sd) = v.effective_moments();
            let off = (effective_mean - v.value).abs() > TAYLOR_MEAN_SHIFT * effective_sd
                || effective_sd < TAYLOR_SD_RATIO * v.sd;
            off.then(|| TaylorNotAtMean {
                variable: v.id.clone(),
                value: v.value,
                sd: v.sd,
                effective_mean,
                effective_sd,
            })
        })
        .collect()
}

/// First-order second-moment of Duncan (2000): `2n + 1` evaluations on the fixed surface, at the values of the model, with the
/// steps cut to the domain (`ref_prob.taylor`). **M2-E2**; E19c.2 and E19c.5 changed what it reports.
pub(crate) fn taylor(
    model: &Model,
    prepared: &Prepared,
    variables: &[Variable],
    r: &[Vec<f64>],
    method: MethodKind,
    (surface, surface_out): (&Surface, &SurfaceOut),
) -> Result<ReliabilityMethodOut, OgsError> {
    let n = variables.len();
    let mean: Vec<f64> = variables.iter().map(|v| v.value).collect();
    let eval = |values: &[f64]| -> Result<f64, FailureCause> {
        apply_sample(model, prepared, variables, values)
            .and_then(|p| evaluate_sample(model, &p, method, surface))
            .map_err(failure_cause)
    };
    let mut evals = 1_usize;
    let f0 = eval(&mean);
    let mut failed = Causes::default();
    let mut failed_evaluations: Vec<TaylorFailure> = Vec::new();
    if let Err(cause) = &f0 {
        failed.add(cause);
        failed_evaluations.push(TaylorFailure {
            variable: None,
            direction: TaylorDirection::ModelValues,
            cause: cause_text(cause),
        });
    }
    let mut half = vec![0.0_f64; n];
    let mut steps = Vec::with_capacity(n);
    for (i, v) in variables.iter().enumerate() {
        // The steps cut to the domain: with `h = σ` it is the formula of Duncan (2000).
        let hp = v.sd.min(v.b - v.value);
        let hm = v.sd.min(v.value - v.a);
        let mut sides: Vec<Result<f64, FailureCause>> = Vec::with_capacity(2);
        for (direction, sign, h) in [
            (TaylorDirection::Plus, 1.0, hp),
            (TaylorDirection::Minus, -1.0, hm),
        ] {
            let mut x = mean.clone();
            x[i] = v.value + sign * h;
            // A step of 0 (the value of the model on the edge of the domain): that side is F(values), not an evaluation of its
            // own, so a failure of it was counted with the one at the values of the model.
            let side = if h == 0.0 {
                f0.clone()
            } else {
                evals += 1;
                let side = eval(&x);
                if let Err(cause) = &side {
                    failed.add(cause);
                    failed_evaluations.push(TaylorFailure {
                        variable: Some(v.id.clone()),
                        direction,
                        cause: cause_text(cause),
                    });
                }
                side
            };
            sides.push(side);
        }
        if let (Ok(fp), Ok(fm)) = (&sides[0], &sides[1])
            && hp + hm > 0.0
        {
            half[i] = v.sd * (fp - fm) / (hp + hm);
        }
        steps.push((hp, hm, sides));
    }
    let n_failed = failed.total();
    let n_valid = evals - n_failed;
    if n_failed > 0 {
        // E19c.5: it is an evaluation of Taylor that failed (there are no samples), the report says which and keeps the cause.
        return Ok(ReliabilityMethodOut {
            method,
            surface: surface_out.clone(),
            status: SolveStatus::NotConverged,
            message: Some(TAYLOR_EVALUATION_FAILED.to_string()),
            n_valid,
            n_failed,
            failures: failed.into_counts(),
            failures_seen_by: Vec::new(),
            failed_evaluations,
            fos: None,
            pof: None,
            beta: None,
            histogram: None,
            taylor: None,
            samples: None,
            warnings: Vec::new(),
        });
    }
    // No failed evaluation: every `Result` is `Ok`.
    let f0 = f0.unwrap_or(f64::NAN);
    let mut terms = Vec::with_capacity(n);
    for (i, (v, (hp, hm, sides))) in variables.iter().zip(steps).enumerate() {
        let (fp, fm) = match (&sides[0], &sides[1]) {
            (Ok(fp), Ok(fm)) => (*fp, *fm),
            _ => (f64::NAN, f64::NAN),
        };
        terms.push(TaylorTerm {
            variable: v.id.clone(),
            fos_plus: fp,
            fos_minus: fm,
            step_plus: hp,
            step_minus: hm,
            half_delta: half[i],
        });
    }
    let mut var_f = 0.0_f64;
    for i in 0..n {
        for j in 0..n {
            var_f += r[i][j] * half[i] * half[j];
        }
    }
    let sd_f = var_f.max(0.0).sqrt();
    let mut warnings = Vec::new();
    // E19c.2: the distribution that is sampled is not the one Taylor evaluates at.
    let not_at_mean = taylor_not_at_mean(variables);
    if !not_at_mean.is_empty() {
        warnings.push(TAYLOR_NOT_AT_MEAN.to_string());
    }
    if sd_f == 0.0 {
        warnings.push(PROB_CONSTANT_FOS.to_string());
    }
    let (bn, bl) = (beta_normal(f0, sd_f), beta_lognormal(f0, sd_f));
    // E19e.2: the PoF with β normal and with β lognormal (only the figures of the method itself).
    if let (Some(pn), Some(pl)) = (pof_from_beta(bn), pof_from_beta(bl)) {
        let big = pn.max(pl);
        if big >= TAYLOR_SENSITIVE_MIN_POF && (pn - pl).abs() / big > TAYLOR_SENSITIVE_REL_DIFF {
            warnings.push(TAYLOR_DISTRIBUTION_SENSITIVE.to_string());
        }
    }
    Ok(ReliabilityMethodOut {
        method,
        surface: surface_out.clone(),
        status: SolveStatus::Converged,
        message: None,
        n_valid,
        n_failed: 0,
        failures: Vec::new(),
        failures_seen_by: Vec::new(),
        failed_evaluations: Vec::new(),
        fos: Some(FosStats {
            mean: None,
            at_model_values: Some(f0),
            sd: sd_f,
            min: None,
            max: None,
            p5: None,
            p50: None,
            p95: None,
        }),
        pof: None,
        beta: Some(BetaOut {
            normal: bn,
            lognormal: bl,
            pof_normal: pof_from_beta(bn),
            pof_lognormal: pof_from_beta(bl),
        }),
        histogram: None,
        taylor: Some(TaylorOut {
            fos_at_model_values: f0,
            sd: sd_f,
            terms,
            not_at_mean,
        }),
        samples: None,
        warnings,
    })
}

/// The status of a method that has fewer than 2 valid samples (F9.4).
pub const PROB_NO_VALID_SAMPLES: &str = "prob_no_valid_samples";
/// Informative note: every valid sample has the same FS, so `σ = 0` and the indices are null (decision 12).
pub const PROB_CONSTANT_FOS: &str = "prob_constant_fos";

/// The deterministic sweep of each variable, one at a time, and the tornado summary (`ref_prob.sensitivity`).
/// **M2-E2.**
pub(crate) fn sensitivity(
    model: &Model,
    prepared: &Prepared,
    variables: &[Variable],
    method: MethodKind,
    (surface, surface_out): (&Surface, &SurfaceOut),
    (points, span_sd): (usize, f64),
) -> Result<SensitivityMethodOut, OgsError> {
    let mean: Vec<f64> = variables.iter().map(|v| v.value).collect();
    let mut sweeps = Vec::with_capacity(variables.len());
    for (i, v) in variables.iter().enumerate() {
        // The sweep goes from `max(a, μ − span·σ)` to `min(b, μ + span·σ)`; `uniform` and `triangular` span their whole
        // range (`min` to `max`, cut to the domain).
        let (lo, hi) = match v.dist {
            ProbDist::Uniform | ProbDist::Triangular => (
                v.a.max(v.min_in.unwrap_or(v.a)),
                v.b.min(v.max_in.unwrap_or(v.b)),
            ),
            ProbDist::Normal | ProbDist::Lognormal => (
                v.a.max(v.value - span_sd * v.sd),
                v.b.min(v.value + span_sd * v.sd),
            ),
        };
        let mut values: Vec<f64> = (0..points)
            .map(|t| lo + (hi - lo) * t as f64 / (points - 1) as f64)
            .collect();
        if let Some(last) = values.last_mut() {
            *last = hi;
        }
        let mut fos = Vec::with_capacity(points);
        let mut failure = Vec::with_capacity(points);
        for &x in &values {
            // The others stay at the mean.
            let mut sample = mean.clone();
            sample[i] = x;
            match apply_sample(model, prepared, variables, &sample)
                .and_then(|p| evaluate_sample(model, &p, method, surface))
                .map_err(failure_cause)
            {
                Ok(f) => {
                    fos.push(Some(f));
                    failure.push(None);
                }
                Err(cause) => {
                    fos.push(None);
                    failure.push(Some(cause_text(&cause)));
                }
            }
        }
        let (fos_at_low, fos_at_high) = (
            fos.first().copied().flatten(),
            fos.last().copied().flatten(),
        );
        sweeps.push(SensitivityVar {
            variable: v.id.clone(),
            values,
            fos,
            failure,
            fos_at_low,
            fos_at_high,
            swing: fos_at_low
                .zip(fos_at_high)
                .map(|(low, high)| (high - low).abs()),
        });
    }
    // Tornado: by `swing`, descending; the ties keep the order of the input (the sort is stable) and the null `swing`
    // (an end that does not converge) goes last.
    tornado_order(&mut sweeps);
    Ok(SensitivityMethodOut {
        method,
        surface: surface_out.clone(),
        variables: sweeps,
    })
}

/// The order of the tornado (`ref_prob.sensitivity`): by `swing`, descending; the ties keep the order of the input (the
/// sort is stable) and the null `swing` goes last, also in the order of the input.
pub(crate) fn tornado_order(sweeps: &mut [SensitivityVar]) {
    sweeps.sort_by(|a, b| {
        let key = |s: &SensitivityVar| (s.swing.is_none(), -s.swing.unwrap_or(0.0));
        key(a).partial_cmp(&key(b)).unwrap_or(Ordering::Equal)
    });
}

/// The echo of a variable with its nominal and effective moments (`ref_prob.variable_out`). **M2-E2.**
pub fn variable_out(v: &Variable) -> ProbVariableOut {
    let (effective_mean, effective_sd) = v.effective_moments();
    ProbVariableOut {
        id: v.id.clone(),
        target: v.target.clone(),
        dist: v.dist,
        value: v.value,
        sd: v.sd,
        lower: v.a.is_finite().then_some(v.a),
        upper: v.b.is_finite().then_some(v.b),
        effective_mean,
        effective_sd,
        truncated: v.lost >= sample::TRUNCATED_MASS,
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// Tests of the crate-private parts (apply_sample, evaluate_sample, fixed_surfaces, taylor, …). The ones that go through
// the public API are in `tests/m2_run.rs`.
// ---------------------------------------------------------------------------------------------------------------------
#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Model;
    use crate::{prepare, prob, run_prepared};
    use serde_json::{Value, json};

    fn read(path: &str) -> String {
        let full = format!("{}/../../{path}", env!("CARGO_MANIFEST_DIR"));
        std::fs::read_to_string(&full).unwrap_or_else(|e| panic!("{full}: {e}"))
    }

    /// The model of V101 of the probe `s07` (c, φ, γ lognormal with ρ(c, φ) = −0.5; Bishop with a circular search).
    fn v101() -> Model {
        serde_json::from_str(&read("docs/m2/contrato/c1/sondas/s07_v101.model.ogs.json"))
            .expect("s07 model")
    }

    fn model_of(value: Value) -> Model {
        serde_json::from_value(value).expect("model")
    }

    /// A slope with a Mohr-Coulomb material that has `unit_weight_sat`, a Hoek-Brown one, a piezometric line and `kh`.
    fn slope(extra_material: Value) -> Value {
        json!({
            "format": "opengeoslide", "version": "0.9", "units": "SI",
            "materials": [
                {"id": "m", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 18.0, "unit_weight_sat": 15.0,
                 "cohesion": 20.0, "friction_angle": 30.0, "ru": 0.1},
                extra_material
            ],
            "regions": [
                {"material": "m", "polygon": [[0, 0], [0, 5], [5, 5], [15, 15], [20, 15], [20, 8], [10, 8], [10, 0]]},
                {"material": "h", "polygon": [[10, 0], [10, 8], [20, 8], [20, 0]]}
            ],
            "water": {"piezometric_line": [[0, 3], [20, 3]]},
            "slope": {"direction": "auto"},
            "analysis": {"methods": ["bishop"], "slices": 40, "seismic": {"kh": 0.05, "kv": 0.02},
                         "surface": {"type": "circle", "xc": 4.0531, "yc": 19.4212, "r": 14.4523}}
        })
    }

    fn hoek() -> Value {
        json!({"id": "h", "name": "Roca", "model": "hoek_brown", "unit_weight": 26.0, "ucs": 60.0, "gsi": 40.0,
               "mi": 10.0, "disturbance": 0.0})
    }

    fn block(variables: Value) -> Value {
        json!({"variables": variables, "reliability": {"method": "monte_carlo", "samples": 100}})
    }

    fn with_block(mut doc: Value, variables: Value) -> Model {
        doc["analysis"]["probabilistic"] = block(variables);
        model_of(doc)
    }

    fn var(id: &str, material: &str, param: &str, sd: f64) -> Value {
        json!({"id": id, "target": {"material": material, "param": param}, "dist": "normal", "sd": sd})
    }

    // ---------------------------------------------------------------------------------------------- apply_sample

    #[test]
    fn a_sample_at_the_mean_is_the_deterministic_model_bit_by_bit() {
        let model = with_block(
            slope(hoek()),
            json!([
                var("c", "m", "cohesion", 3.0),
                var("f", "m", "friction_angle", 2.0),
                var("g", "m", "unit_weight", 1.0),
                var("ru", "m", "ru", 0.02),
                var("gsi", "h", "gsi", 5.0),
                {"id": "napa", "target": {"water": "piezometric_shift"}, "dist": "uniform", "min": -1.0, "max": 1.0},
                {"id": "kh", "target": {"seismic": "kh"}, "dist": "triangular", "min": 0.0, "max": 0.15}
            ]),
        );
        let prepared = prepare(&model).expect("prepare");
        let vars = prob::validate(&model).expect("validate");
        let mean: Vec<f64> = vars.iter().map(|v| v.value).collect();
        let at_mean = apply_sample(&model, &prepared, &vars, &mean).expect("sample");
        assert_eq!(at_mean.pm.materials, prepared.pm.materials);
        assert_eq!(at_mean.pm.piezometric, prepared.pm.piezometric);
        assert_eq!(at_mean.load_case, prepared.load_case);
        // The input is not touched (the sample is applied to a clone).
        let moved: Vec<f64> = vars.iter().map(|v| v.value + 0.5 * v.sd).collect();
        let _ = apply_sample(&model, &prepared, &vars, &moved).expect("sample");
        assert_eq!(prepared.pm.materials[0].cohesion, 20.0);
    }

    #[test]
    fn every_field_reaches_the_resolved_material_by_the_route_of_the_deterministic_analysis() {
        let model = with_block(
            slope(hoek()),
            json!([
                var("c", "m", "cohesion", 3.0),
                var("f", "m", "friction_angle", 2.0),
                var("ru", "m", "ru", 0.02),
                var("gsi", "h", "gsi", 5.0),
                var("mi", "h", "mi", 1.0),
                {"id": "napa", "target": {"water": "piezometric_shift"}, "dist": "uniform", "min": -1.0, "max": 1.0},
                {"id": "kh", "target": {"seismic": "kh"}, "dist": "triangular", "min": 0.0, "max": 0.15}
            ]),
        );
        let prepared = prepare(&model).expect("prepare");
        let vars = prob::validate(&model).expect("validate");
        let values = [24.0, 33.0, 0.15, 55.0, 12.0, -0.75, 0.1];
        let sample = apply_sample(&model, &prepared, &vars, &values).expect("sample");
        // The same materials, edited in the document and resolved by the engine, are the sample's (the oracle).
        let mut doc = slope(hoek());
        doc["materials"][0]["cohesion"] = json!(24.0);
        doc["materials"][0]["friction_angle"] = json!(33.0);
        doc["materials"][0]["ru"] = json!(0.15);
        doc["materials"][1]["gsi"] = json!(55.0);
        doc["materials"][1]["mi"] = json!(12.0);
        doc["water"]["piezometric_line"] = json!([[0, 2.25], [20, 2.25]]);
        doc["analysis"]["seismic"] = json!({"kh": 0.1, "kv": 0.02});
        let edited = prepare(&model_of(doc)).expect("prepare edited");
        assert_eq!(sample.pm.materials, edited.pm.materials);
        assert_eq!(sample.pm.piezometric, edited.pm.piezometric);
        assert_eq!(sample.load_case, edited.load_case);
        // The mean is not the sample.
        assert_ne!(sample.pm.materials[1], prepared.pm.materials[1]);
    }

    #[test]
    fn unit_weight_moves_unit_weight_sat_by_the_same_amount_and_fails_when_it_gets_to_zero() {
        // E19a.3. γ = 18, γsat = 15.
        let model = with_block(slope(hoek()), json!([var("g", "m", "unit_weight", 2.0)]));
        let prepared = prepare(&model).expect("prepare");
        let vars = prob::validate(&model).expect("validate");
        let up = apply_sample(&model, &prepared, &vars, &[20.0]).expect("sample");
        assert_eq!(up.pm.materials[0].unit_weight, 20.0);
        assert_eq!(up.pm.materials[0].unit_weight_sat, Some(17.0));
        let down = apply_sample(&model, &prepared, &vars, &[17.5]).expect("sample");
        assert_eq!(down.pm.materials[0].unit_weight_sat, Some(14.5));
        // γ = 2 → γsat = 15 + (2 − 18) = −1 ≤ 0: the sample is failed, with its own cause.
        let failure = apply_sample(&model, &prepared, &vars, &[2.0]).expect_err("γsat ≤ 0");
        assert_eq!(
            failure_cause(failure),
            (SolveStatus::Invalid, "invalid_unit_weight_sat".to_string())
        );
        // γsat = 0 exactly is also failed (the rule is ≤ 0).
        let zero = apply_sample(&model, &prepared, &vars, &[3.0]).expect_err("γsat = 0");
        assert_eq!(failure_cause(zero).1, INVALID_UNIT_WEIGHT_SAT);
        // A material without γsat is not touched.
        let model = with_block(slope(hoek()), json!([var("g", "h", "unit_weight", 1.0)]));
        let prepared = prepare(&model).expect("prepare");
        let vars = prob::validate(&model).expect("validate");
        let s = apply_sample(&model, &prepared, &vars, &[27.0]).expect("sample");
        assert_eq!(s.pm.materials[1].unit_weight, 27.0);
        assert_eq!(s.pm.materials[1].unit_weight_sat, None);
    }

    #[test]
    fn with_a_residual_state_cohesion_and_friction_angle_are_the_residual_pair() {
        let mut doc = slope(hoek());
        doc["analysis"]["strength_state"] = json!("residual");
        doc["materials"][0]["residual"] = json!({"cohesion": 5.0, "friction_angle": 20.0});
        let model = with_block(
            doc,
            json!([
                var("c", "m", "cohesion", 1.0),
                var("f", "m", "friction_angle", 2.0)
            ]),
        );
        let prepared = prepare(&model).expect("prepare");
        let vars = prob::validate(&model).expect("validate");
        // The value of the model is the residual pair (E19a.2).
        assert_eq!((vars[0].value, vars[1].value), (5.0, 20.0));
        let s = apply_sample(&model, &prepared, &vars, &[6.5, 22.0]).expect("sample");
        assert_eq!(s.pm.materials[0].cohesion, 6.5);
        assert_eq!(s.pm.materials[0].friction_angle, 22.0);
        assert_eq!(s.pm.materials[0].tan_phi, 22.0_f64.to_radians().tan());
    }

    // -------------------------------------------------------------------------------- the factor of safety of V101

    /// The deterministic report of V101 and the fixed surface of its method (the critical circle of the search).
    fn v101_fixed(model: &Model) -> (Prepared, Vec<(MethodKind, Surface)>, AnalysisReport) {
        let prepared = prepare(model).expect("prepare");
        let report = run_prepared(model, &prepared).expect("deterministic");
        (prepared, fixed_surfaces(model, &report), report)
    }

    #[test]
    fn the_fixed_surface_of_a_search_is_the_critical_circle_of_the_report() {
        let model = v101();
        let (_, fixed, report) = v101_fixed(&model);
        assert_eq!(fixed.len(), 1);
        assert_eq!(fixed[0].0, MethodKind::Bishop);
        let Surface::Circle(c) = fixed[0].1 else {
            panic!("a circle")
        };
        // The circle of PROPUESTA §8: (4.0531, 19.4212, 14.4523).
        assert!((c.xc - 4.0531).abs() < 1e-4, "{c:?}");
        assert!((c.yc - 19.4212).abs() < 1e-4, "{c:?}");
        assert!((c.r - 14.4523).abs() < 1e-4, "{c:?}");
        assert_eq!(report.results[0].surface, SurfaceOut::Circle(c));
    }

    #[test]
    fn the_fixed_surface_of_the_document_is_the_declared_one() {
        let model = model_of(slope(hoek()));
        let prepared = prepare(&model).expect("prepare");
        let report = run_prepared(&model, &prepared).expect("report");
        let fixed = fixed_surfaces(&model, &report);
        assert_eq!(
            fixed[0].1,
            Surface::from_spec(model.analysis.surface.as_ref().unwrap())
        );
    }

    #[test]
    fn a_sample_at_the_mean_evaluates_to_the_deterministic_fos_bit_by_bit() {
        let model = v101();
        let (prepared, fixed, report) = v101_fixed(&model);
        let vars = prob::validate(&model).expect("validate");
        let mean: Vec<f64> = vars.iter().map(|v| v.value).collect();
        let sample = apply_sample(&model, &prepared, &vars, &mean).expect("sample");
        let fos = evaluate_sample(&model, &sample, MethodKind::Bishop, &fixed[0].1).expect("fos");
        assert_eq!(Some(fos), report.results[0].fos);
    }

    // --------------------------------------------------------------------------------------------------- Taylor

    #[test]
    fn taylor_of_v101_is_the_reference_to_six_digits() {
        // PROPUESTA §8 (sonda s07, X48 §4.1): F(μ) 1.333916; ΔF/2 = +0.142347, +0.075367, −0.035679; σF 0.128404;
        // β_N 2.6005; β_LN 2.9520; Φ(−β_LN) 0.001579; 7 evaluations.
        let model = v101();
        let (prepared, fixed, report) = v101_fixed(&model);
        let vars = prob::validate(&model).expect("validate");
        let r = sample::correlation_matrix(
            &vars,
            &model.analysis.probabilistic.as_ref().unwrap().correlations,
        );
        let out = taylor(
            &model,
            &prepared,
            &vars,
            &r,
            MethodKind::Bishop,
            (&fixed[0].1, &report.results[0].surface),
        )
        .expect("taylor");
        assert_eq!(out.status, SolveStatus::Converged, "{out:?}");
        assert_eq!((out.n_valid, out.n_failed), (7, 0));
        assert!(out.pof.is_none() && out.histogram.is_none() && out.samples.is_none());
        let t = out.taylor.as_ref().expect("taylor block");
        let close = |a: f64, b: f64, tol: f64| assert!((a - b).abs() <= tol, "{a} contra {b}");
        close(t.fos_at_model_values, 1.333916, 5e-7);
        close(t.terms[0].half_delta, 0.142347, 5e-7);
        close(t.terms[1].half_delta, 0.075367, 5e-7);
        close(t.terms[2].half_delta, -0.035679, 5e-7);
        close(t.sd, 0.128404, 5e-7);
        // Steps of σ, not cut (the domain does not touch them).
        assert_eq!(
            (t.terms[0].step_plus, t.terms[0].step_minus),
            (3.6, 3.6),
            "{:?}",
            t.terms[0]
        );
        let beta = out.beta.as_ref().expect("beta");
        close(beta.normal.unwrap(), 2.6005, 5e-5);
        close(beta.lognormal.unwrap(), 2.9520, 5e-5);
        close(beta.pof_lognormal.unwrap(), 0.001579, 5e-7);
        // E19c.2: the center is the FS at the values of the model, not a mean, and Taylor has no `fos.mean`.
        let fos = out.fos.as_ref().unwrap();
        assert_eq!(
            (fos.mean, fos.at_model_values),
            (None, Some(t.fos_at_model_values))
        );
        // No `taylor_not_at_mean` (untruncated lognormals); since E19e.2 it does say that the PoF with β normal (0.465 %) and with β
        // lognormal (0.158 %) differ by more than 10 %.
        assert_eq!(out.warnings, ["taylor_distribution_sensitive"]);
        assert!(t.not_at_mean.is_empty());
        // F(values of the model) of Taylor is the deterministic FS, bit by bit.
        assert_eq!(Some(t.fos_at_model_values), report.results[0].fos);
    }

    // ------------------------------------------------------------------- the cross-check with the CLI of the v0.7.0

    fn run_vectors() -> Vec<Value> {
        serde_json::from_str(&read("crates/ogs-core/tests/data/m2_run/run_vectors.json"))
            .expect("run_vectors.json")
    }

    /// `"f64:<hex>"` of the vectors.
    fn bits(v: &Value) -> Option<f64> {
        let s = v.as_str()?;
        Some(f64::from_bits(
            u64::from_str_radix(s.strip_prefix("f64:").expect("hex"), 16).expect("hex"),
        ))
    }

    /// The model of a scenario, its prepared form, its variables, the rows, the report of the deterministic analysis and
    /// the fixed surface of each method.
    #[allow(clippy::type_complexity)]
    fn scenario(
        sc: &Value,
    ) -> (
        Model,
        Prepared,
        Vec<Variable>,
        Vec<Vec<f64>>,
        AnalysisReport,
        Vec<(MethodKind, Surface)>,
    ) {
        let name = sc["name"].as_str().unwrap();
        let model: Model =
            serde_json::from_value(sc["model"].clone()).unwrap_or_else(|e| panic!("{name}: {e}"));
        let prepared = prepare(&model).unwrap_or_else(|e| panic!("{name}: {e}"));
        let vars = prob::validate(&model).unwrap_or_else(|e| panic!("{name}: {e}"));
        let x: Vec<Vec<f64>> = sc["x"]
            .as_array()
            .unwrap()
            .iter()
            .map(|row| {
                row.as_array()
                    .unwrap()
                    .iter()
                    .map(|v| bits(v).unwrap())
                    .collect()
            })
            .collect();
        let report = run_prepared(&model, &prepared).unwrap_or_else(|e| panic!("{name}: {e}"));
        let fixed = fixed_surfaces(&model, &report);
        (model, prepared, vars, x, report, fixed)
    }

    /// Every scenario, every method and every row: the engine gives the factor of safety that the CLI of the v0.7.0 gave
    /// (`ref_prob.apply_sample` + `CliEvaluator.fos`) and fails the rows that it failed, with the same status.
    #[test]
    fn run_samples_is_the_cli_of_the_v0_7_0_in_every_row_of_every_scenario() {
        let scenarios = run_vectors();
        assert!(
            scenarios.len() >= 11,
            "sin escenarios un éxito vacío no cuenta"
        );
        let (mut compared, mut failed, mut worst) = (0_usize, 0_usize, 0.0_f64);
        let mut reasons: BTreeMap<String, usize> = BTreeMap::new();
        for sc in &scenarios {
            let name = sc["name"].as_str().unwrap();
            let search = sc["search_per_sample"].as_bool().unwrap();
            let (model, prepared, vars, x, _, fixed) = scenario(sc);
            let results = sc["results"].as_array().unwrap();
            assert_eq!(fixed.len(), results.len(), "{name}");
            for ((method, surface), expected) in fixed.iter().zip(results) {
                let what = format!("{name}/{}", crate::method_name(*method));
                assert_eq!(expected["method"], crate::method_name(*method), "{what}");
                let (f, causes) = run_samples(
                    &model,
                    &prepared,
                    &vars,
                    &x,
                    *method,
                    (!search).then_some(surface),
                );
                assert_eq!((f.len(), causes.len()), (x.len(), x.len()), "{what}");
                for k in 0..x.len() {
                    let want = bits(&expected["f"][k]);
                    let cause = expected["causes"][k].as_str();
                    match (f[k], want) {
                        (Some(got), Some(want)) => {
                            let rel = (got - want).abs() / want.abs();
                            worst = worst.max(rel);
                            assert!(
                                rel <= 1e-12,
                                "{what} fila {k}: {got:e} contra {want:e} de la v0.7.0"
                            );
                            assert!(causes[k].is_none(), "{what} fila {k}");
                        }
                        (None, None) => {
                            let (status, reason) = causes[k].clone().expect("a cause");
                            let want_status = cause.expect("cause").split(": ").next().unwrap();
                            assert_eq!(
                                status_name(status),
                                want_status,
                                "{what} fila {k}: {reason}"
                            );
                            *reasons.entry(cause_text(&(status, reason))).or_default() += 1;
                            failed += 1;
                        }
                        other => {
                            panic!("{what} fila {k}: {other:?} (causa de la v0.7.0: {cause:?})")
                        }
                    }
                    compared += 1;
                }
            }
        }
        eprintln!(
            "cruce con la v0.7.0: {compared} filas, {failed} fallidas, máxima diferencia relativa de F {worst:e}"
        );
        eprintln!("causas de las fallidas (estado: razón del motor): {reasons:?}");
        assert!(compared >= 1000, "{compared}");
        // The failed rows exist (s11: Spencer with the water above the ground) and the causes are never empty of status.
        assert!(failed >= 30, "{failed}");
    }

    /// The fixed surface of the engine is the surface of the report of the deterministic analysis of the reference, and the
    /// critical circle of each method is not the one of its neighbour (each method has its own).
    #[test]
    fn the_fixed_surface_of_each_method_is_the_one_of_the_deterministic_report() {
        for sc in &run_vectors() {
            let name = sc["name"].as_str().unwrap();
            let (_, _, _, _, report, fixed) = scenario(sc);
            for ((_, surface), (result, expected)) in fixed
                .iter()
                .zip(report.results.iter().zip(sc["results"].as_array().unwrap()))
            {
                if let (Surface::Circle(c), Some(xc)) =
                    (surface, expected["surface"]["xc"].as_f64())
                {
                    let close = |a: f64, b: f64| (a - b).abs() <= 1e-9 * b.abs().max(1.0);
                    assert!(
                        close(c.xc, xc)
                            && close(c.yc, expected["surface"]["yc"].as_f64().unwrap())
                            && close(c.r, expected["surface"]["r"].as_f64().unwrap()),
                        "{name}: {c:?} contra {}",
                        expected["surface"]
                    );
                }
                assert!(result.fos.is_some() || name.starts_with("s11"), "{name}");
            }
        }
    }

    /// The same rows give the same output in any order of evaluation and with any number of threads: `run_samples` is the
    /// sequential loop of `apply_sample` and `evaluate_sample`, bit by bit (F9.3).
    #[test]
    fn run_samples_is_the_sequential_loop_bit_by_bit_and_independent_of_the_order() {
        for sc in &run_vectors() {
            let name = sc["name"].as_str().unwrap();
            if sc["search_per_sample"].as_bool().unwrap() {
                continue;
            }
            let (model, prepared, vars, x, _, fixed) = scenario(sc);
            for (method, surface) in &fixed {
                let (f, causes) = run_samples(&model, &prepared, &vars, &x, *method, Some(surface));
                let sequential: Vec<Result<f64, FailureCause>> = x
                    .iter()
                    .map(|row| {
                        apply_sample(&model, &prepared, &vars, row)
                            .and_then(|p| evaluate_sample(&model, &p, *method, surface))
                            .map_err(failure_cause)
                    })
                    .collect();
                // The reverse order of evaluation gives the same value for each index.
                let reversed: Vec<(usize, Result<f64, FailureCause>)> = (0..x.len())
                    .rev()
                    .map(|k| {
                        let r = apply_sample(&model, &prepared, &vars, &x[k])
                            .and_then(|p| evaluate_sample(&model, &p, *method, surface))
                            .map_err(failure_cause);
                        (k, r)
                    })
                    .collect();
                for (k, r) in reversed {
                    assert_eq!(r, sequential[k], "{name} fila {k}: orden inverso");
                }
                for (k, seq) in sequential.iter().enumerate() {
                    match seq {
                        Ok(v) => {
                            assert_eq!(
                                f[k].map(f64::to_bits),
                                Some(v.to_bits()),
                                "{name} fila {k}"
                            );
                            assert!(causes[k].is_none());
                        }
                        Err(c) => {
                            assert_eq!(f[k], None, "{name} fila {k}");
                            assert_eq!(causes[k].as_ref(), Some(c), "{name} fila {k}");
                        }
                    }
                }
            }
        }
    }

    /// With the feature `parallel`, 1, 2 and 7 threads give the output of the sequential loop, bit by bit.
    #[cfg(feature = "parallel")]
    #[test]
    fn run_samples_gives_the_same_output_with_any_number_of_threads() {
        for sc in run_vectors().iter().take(6) {
            let name = sc["name"].as_str().unwrap();
            let search = sc["search_per_sample"].as_bool().unwrap();
            let (model, prepared, vars, x, _, fixed) = scenario(sc);
            let (method, surface) = &fixed[0];
            let surface = (!search).then_some(surface);
            let reference = run_samples(&model, &prepared, &vars, &x, *method, surface);
            for threads in [1, 2, 7] {
                let pool = rayon::ThreadPoolBuilder::new()
                    .num_threads(threads)
                    .build()
                    .expect("pool");
                let again =
                    pool.install(|| run_samples(&model, &prepared, &vars, &x, *method, surface));
                assert_eq!(again, reference, "{name} con {threads} hilos");
            }
        }
    }

    /// The digest (FNV-1a over the bits of every F and the text of every cause) of all the scenarios: it is printed so that
    /// the gate can compare the build with `parallel` against the one without it (the values come from the system `libm`:
    /// no bit is asserted here, only against the CLI in the test above).
    #[test]
    fn digest_of_the_samples_for_the_gate() {
        let mut hash = 0xcbf2_9ce4_8422_2325_u64;
        let mut feed = |bytes: &[u8]| {
            for b in bytes {
                hash ^= u64::from(*b);
                hash = hash.wrapping_mul(0x0100_0000_01b3);
            }
        };
        for sc in &run_vectors() {
            let search = sc["search_per_sample"].as_bool().unwrap();
            let (model, prepared, vars, x, _, fixed) = scenario(sc);
            for (method, surface) in &fixed {
                let (f, causes) = run_samples(
                    &model,
                    &prepared,
                    &vars,
                    &x,
                    *method,
                    (!search).then_some(surface),
                );
                for (f, cause) in f.iter().zip(&causes) {
                    feed(&f.map_or(u64::MAX, f64::to_bits).to_le_bytes());
                    feed(cause.as_ref().map_or(String::new(), cause_text).as_bytes());
                }
            }
        }
        eprintln!("m2_run digest de las muestras: {hash:016x}");
    }

    /// E-21: a number that is not finite in the report is `InvalidModel`, with the name of the quantity.
    #[test]
    fn a_number_that_is_not_finite_is_invalid_model_e21() {
        let model = v101();
        let (prepared, fixed, report) = v101_fixed(&model);
        let vars = prob::validate(&model).expect("validate");
        let r = sample::correlation_matrix(&vars, &[]);
        let taylor_out = taylor(
            &model,
            &prepared,
            &vars,
            &r,
            MethodKind::Bishop,
            (&fixed[0].1, &report.results[0].surface),
        )
        .expect("taylor");
        let make = |edit: &dyn Fn(&mut ReliabilityMethodOut)| {
            let mut m = taylor_out.clone();
            edit(&mut m);
            ProbabilisticReport {
                variables: Vec::new(),
                correlation: Vec::new(),
                warnings: Vec::new(),
                reliability: Some(ReliabilityOut {
                    method: ReliabilityMethod::Taylor,
                    mode: None,
                    samples: None,
                    seed: None,
                    correlation_achieved: None,
                    results: vec![m],
                }),
                sensitivity: None,
            }
        };
        assert!(check_finite(&make(&|_| {})).is_ok());
        let err = check_finite(&make(&|m| m.fos.as_mut().unwrap().sd = f64::INFINITY)).unwrap_err();
        assert_eq!(
            err.to_string(),
            "InvalidModel: el resultado probabilístico no es finito (bishop: fos.sd)"
        );
        let err = check_finite(&make(&|m| {
            m.taylor.as_mut().unwrap().terms[1].half_delta = f64::NAN
        }))
        .unwrap_err();
        assert!(err.to_string().contains("taylor.phi.half_delta"), "{err}");
        // An index that is `None` by design is not a number.
        assert!(check_finite(&make(&|m| m.beta.as_mut().unwrap().lognormal = None)).is_ok());
    }
    // ----------------------------------------------------------------------------------------------- sensitivity

    /// The sensitivity of every scenario is the one of the reference (`ref_prob.sensitivity` on the CLI of the v0.7.0),
    /// variable by variable: the values of the sweep bit by bit (E20s), the FS to 1e-12 and the status of the null ones; and the
    /// order is the tornado.
    #[test]
    fn sensitivity_is_the_reference_in_every_scenario() {
        let (mut sweeps, mut nulls, mut points_seen) = (0_usize, 0_usize, 0_usize);
        for sc in &run_vectors() {
            if sc["sensitivity"].is_null() {
                continue;
            }
            let name = sc["name"].as_str().unwrap();
            let (points, span) = (
                sc["sensitivity_points"].as_u64().unwrap() as usize,
                sc["sensitivity_span_sd"].as_f64().unwrap(),
            );
            let (model, prepared, vars, _, report, fixed) = scenario(sc);
            for (((method, surface), method_report), expected) in fixed
                .iter()
                .zip(&report.results)
                .zip(sc["sensitivity"].as_array().unwrap())
            {
                let what = format!("{name}/{}", crate::method_name(*method));
                let out = sensitivity(
                    &model,
                    &prepared,
                    &vars,
                    *method,
                    (surface, &method_report.surface),
                    (points, span),
                )
                .unwrap_or_else(|e| panic!("{what}: {e}"));
                assert_eq!(out.method, *method);
                assert_eq!(out.surface, method_report.surface);
                let reference = expected["variables"].as_array().unwrap();
                assert_eq!(out.variables.len(), vars.len(), "{what}");
                assert_eq!(reference.len(), vars.len(), "{what}");
                for (pos, got) in out.variables.iter().enumerate() {
                    let want = reference
                        .iter()
                        .find(|r| r["variable"] == got.variable.as_str())
                        .unwrap_or_else(|| panic!("{what}: falta {}", got.variable));
                    let v = format!("{what}/{}", got.variable);
                    assert_eq!(got.values.len(), points, "{v}");
                    for (k, x) in got.values.iter().enumerate() {
                        // The ends of the sweep come from the model as the engine reads it. Since E20s `serde_json` reads
                        // every number as the nearest `f64` (`float_roundtrip`), the same double as Python's, so the
                        // values of the sweep agree bit by bit. (Before, a decimal of 17 digits such as 0.21000000000000002
                        // of `kh` could be read one ulp away and the equispaced values inherited it: the tolerance was 1e-15.)
                        let want_x = bits(&want["values"][k]).unwrap();
                        assert!(
                            x.to_bits() == want_x.to_bits(),
                            "{v}: valor {k} del barrido {x:e} contra {want_x:e}"
                        );
                        points_seen += 1;
                        match (got.fos[k], bits(&want["fos"][k])) {
                            (Some(f), Some(g)) => {
                                assert!(
                                    (f - g).abs() <= 1e-12 * g.abs(),
                                    "{v}[{k}]: {f:e} contra {g:e}"
                                );
                                assert!(got.failure[k].is_none(), "{v}[{k}]");
                            }
                            (None, None) => {
                                nulls += 1;
                                let status = got.failure[k]
                                    .as_deref()
                                    .expect("cause")
                                    .split(": ")
                                    .next()
                                    .unwrap();
                                let wanted = want["failure"][k].as_str().expect("cause");
                                assert_eq!(status, wanted.split(": ").next().unwrap(), "{v}[{k}]");
                            }
                            other => panic!("{v}[{k}]: {other:?}"),
                        }
                    }
                    // The summary is the end points of the sweep.
                    assert_eq!(got.fos_at_low, got.fos[0], "{v}");
                    assert_eq!(got.fos_at_high, got.fos[points - 1], "{v}");
                    let swing = got
                        .fos_at_low
                        .zip(got.fos_at_high)
                        .map(|(l, h)| (h - l).abs());
                    assert_eq!(got.swing, swing, "{v}");
                    assert_eq!(got.swing.is_none(), bits(&want["swing"]).is_none(), "{v}");
                    sweeps += 1;
                    // The order of the reference holds where the swings are not tied to 1e-9.
                    if let (Some(a), Some(b)) =
                        (got.swing, out.variables.get(pos + 1).and_then(|n| n.swing))
                    {
                        assert!(a >= b, "{what}: el tornado no baja en {}", got.variable);
                    }
                }
                let order: Vec<&str> = out.variables.iter().map(|v| v.variable.as_str()).collect();
                let wanted: Vec<&str> = reference
                    .iter()
                    .map(|r| r["variable"].as_str().unwrap())
                    .collect();
                let swings: Vec<Option<f64>> =
                    reference.iter().map(|r| bits(&r["swing"])).collect();
                let distinct = swings.windows(2).all(|w| match (w[0], w[1]) {
                    (Some(a), Some(b)) => (a - b).abs() > 1e-9,
                    _ => true,
                });
                if distinct {
                    assert_eq!(order, wanted, "{what}: orden del tornado");
                }
            }
        }
        eprintln!("sensibilidad: {sweeps} barridos, {points_seen} puntos, {nulls} sin FS");
        assert!(sweeps >= 60 && nulls >= 5, "{sweeps} {nulls}");
    }

    #[test]
    fn the_tornado_of_v101_is_the_one_of_the_proposal() {
        // PROPUESTA §8 (s07), 11 points and ±2 sd: c 0.569 > φ 0.303 > γ 0.144.
        let model = v101();
        let (prepared, fixed, report) = v101_fixed(&model);
        let vars = prob::validate(&model).expect("validate");
        let out = sensitivity(
            &model,
            &prepared,
            &vars,
            MethodKind::Bishop,
            (&fixed[0].1, &report.results[0].surface),
            (11, 2.0),
        )
        .expect("sensitivity");
        let names: Vec<&str> = out.variables.iter().map(|v| v.variable.as_str()).collect();
        assert_eq!(names, ["c", "phi", "gamma"]);
        let close =
            |a: Option<f64>, b: f64| assert!((a.unwrap() - b).abs() <= 5e-6, "{a:?} contra {b}");
        let (c, phi, gamma) = (&out.variables[0], &out.variables[1], &out.variables[2]);
        close(c.fos_at_low, 1.04994);
        close(c.fos_at_high, 1.61929);
        close(c.swing, 0.56935);
        close(phi.fos_at_low, 1.19183);
        close(phi.fos_at_high, 1.49493);
        close(phi.swing, 0.30310);
        close(gamma.fos_at_low, 1.41305);
        close(gamma.fos_at_high, 1.26925);
        close(gamma.swing, 0.14380);
        // The sweep: 11 equispaced values, from 10.8 to 25.2 for c (18 ± 2·3.6), and γ has the opposite sign.
        assert_eq!(c.values.len(), 11);
        assert_eq!((c.values[0], c.values[10]), (10.8, 25.2));
        assert!((c.values[5] - 18.0).abs() < 1e-12);
        assert!(
            gamma.fos_at_low > gamma.fos_at_high,
            "a heavier soil is less safe"
        );
        assert!(c.fos.iter().all(Option::is_some) && c.failure.iter().all(Option::is_none));
        // The mean of the sweep is the deterministic FS: the middle point has every variable at its mean.
        assert!((c.fos[5].unwrap() - report.results[0].fos.unwrap()).abs() < 1e-12);
    }

    #[test]
    fn the_sweep_is_cut_to_the_domain_and_the_range_of_uniform_and_triangular() {
        // ru = 0.1, sd 0.1: μ − 2σ = −0.1 is outside [0, 1): the sweep starts at 0. `napa` uniform and `kh` triangular
        // sweep from `min` to `max`, whatever `span_sd` says.
        let model = with_block(
            slope(hoek()),
            json!([
                var("ru", "m", "ru", 0.1),
                {"id": "napa", "target": {"water": "piezometric_shift"}, "dist": "uniform", "min": -1.0, "max": 1.0},
                {"id": "kh", "target": {"seismic": "kh"}, "dist": "triangular", "min": 0.0, "max": 0.15}
            ]),
        );
        let prepared = prepare(&model).expect("prepare");
        let report = run_prepared(&model, &prepared).expect("report");
        let fixed = fixed_surfaces(&model, &report);
        let vars = prob::validate(&model).expect("validate");
        let out = sensitivity(
            &model,
            &prepared,
            &vars,
            MethodKind::Bishop,
            (&fixed[0].1, &report.results[0].surface),
            (7, 1.0),
        )
        .expect("sensitivity");
        let by = |id: &str| out.variables.iter().find(|v| v.variable == id).unwrap();
        let ru = by("ru");
        assert_eq!((ru.values[0], ru.values[6]), (0.0, 0.2), "{:?}", ru.values);
        let napa = by("napa");
        let expected: Vec<f64> = (0..7).map(|t| -1.0 + 2.0 * f64::from(t) / 6.0).collect();
        assert_eq!(napa.values, expected);
        assert_eq!(
            (napa.values[0], napa.values[3], napa.values[6]),
            (-1.0, 0.0, 1.0)
        );
        let kh = by("kh");
        assert_eq!((kh.values[0], kh.values[6]), (0.0, 0.15));
        // Higher kh is less safe, and a higher ru is less safe.
        assert!(kh.fos_at_low > kh.fos_at_high);
        assert!(ru.fos_at_low > ru.fos_at_high);
    }

    #[test]
    fn a_higher_water_table_is_less_safe() {
        // The material has no `ru` (it takes precedence over the piezometric line): the line at y = 3 moves from 0 to 7.2,
        // across the base of the circle (y ≈ 5) and under the ground of the slope (above y = 5 at the toe the water is ponded
        // and the FS rises again, which is why the sweep stops here).
        let mut doc = slope(hoek());
        doc["materials"][0].as_object_mut().unwrap().remove("ru");
        let model = with_block(
            doc,
            json!([{"id": "napa", "target": {"water": "piezometric_shift"}, "dist": "uniform", "min": -3.0, "max": 4.2}]),
        );
        let prepared = prepare(&model).expect("prepare");
        let report = run_prepared(&model, &prepared).expect("report");
        let fixed = fixed_surfaces(&model, &report);
        let vars = prob::validate(&model).expect("validate");
        let out = sensitivity(
            &model,
            &prepared,
            &vars,
            MethodKind::Bishop,
            (&fixed[0].1, &report.results[0].surface),
            (11, 2.0),
        )
        .expect("sensitivity");
        let napa = &out.variables[0];
        assert_eq!((napa.values[0], napa.values[10]), (-3.0, 4.2));
        assert!(
            napa.fos_at_low.unwrap() > napa.fos_at_high.unwrap(),
            "{:?}",
            napa.fos
        );
        // Monotone: every point is not above the previous one.
        let fos: Vec<f64> = napa.fos.iter().map(|f| f.unwrap()).collect();
        assert!(fos.windows(2).all(|w| w[1] <= w[0] + 1e-12), "{fos:?}");
    }

    #[test]
    fn the_tornado_sorts_by_swing_with_ties_in_input_order_and_the_null_ones_last() {
        let sweep = |id: &str, swing: Option<f64>| SensitivityVar {
            variable: id.to_string(),
            values: Vec::new(),
            fos: Vec::new(),
            failure: Vec::new(),
            fos_at_low: None,
            fos_at_high: None,
            swing,
        };
        let mut v = vec![
            sweep("a", Some(0.1)),
            sweep("n1", None),
            sweep("b", Some(0.3)),
            sweep("c", Some(0.1)),
            sweep("n2", None),
            sweep("d", Some(0.0)),
            sweep("e", Some(0.3)),
        ];
        tornado_order(&mut v);
        let ids: Vec<&str> = v.iter().map(|s| s.variable.as_str()).collect();
        assert_eq!(ids, ["b", "e", "a", "c", "d", "n1", "n2"]);
    }

    // ------------------------------------------------------------------------------------------ search_per_sample

    /// X48 §2.2: the search repeated in each sample finds a surface that is at least as critical as the fixed circle, so its
    /// FS is never above the one of the fixed surface on the same rows (and the first row, at the mean, is the critical
    /// circle itself: the same FS).
    #[test]
    fn search_per_sample_is_never_above_the_fixed_surface_on_the_same_rows() {
        let scenarios = run_vectors();
        let sc = scenarios
            .iter()
            .find(|s| s["name"] == "v101_busqueda_por_muestra")
            .expect("scenario");
        let (model, prepared, vars, x, _, fixed) = scenario(sc);
        let (method, surface) = &fixed[0];
        let (searched, causes) = run_samples(&model, &prepared, &vars, &x, *method, None);
        let (on_circle, _) = run_samples(&model, &prepared, &vars, &x, *method, Some(surface));
        assert!(causes.iter().all(Option::is_none));
        let mut lower = 0;
        for (k, (s, c)) in searched.iter().zip(&on_circle).enumerate() {
            let (s, c) = (s.expect("valid"), c.expect("valid"));
            assert!(
                s <= c + 1e-9,
                "fila {k}: búsqueda {s} sobre {c} del círculo fijo"
            );
            lower += usize::from(s < c - 1e-9);
        }
        // At the mean the search is the deterministic one (the circle of the report): the same factor.
        assert_eq!(searched[0], on_circle[0]);
        // The rows far from the mean find a more critical surface than the circle of the mean.
        assert!(lower >= 1, "{lower}");
    }

    #[test]
    fn search_per_sample_counts_the_sample_without_an_admissible_surface_and_the_one_that_cannot_be_applied()
     {
        // A `min_width` that no candidate reaches: every search comes back empty, `invalid: no_valid_surface`.
        let mut model = v101();
        model.analysis.search.as_mut().unwrap().min_width = Some(1.0e9);
        let prepared = prepare(&model).expect("prepare");
        let vars = prob::validate(&model).expect("validate");
        let mean: Vec<f64> = vars.iter().map(|v| v.value).collect();
        let (f, causes) = run_samples(
            &model,
            &prepared,
            &vars,
            &[mean.clone(), mean],
            MethodKind::Bishop,
            None,
        );
        assert_eq!(f, [None, None]);
        let cause = (SolveStatus::Invalid, "no_valid_surface".to_string());
        assert_eq!(causes, [Some(cause.clone()), Some(cause)]);
        // A sample that cannot be applied (γsat ≤ 0, E19a.3) fails before the search, in any mode.
        let model = with_block(slope(hoek()), json!([var("g", "m", "unit_weight", 2.0)]));
        let prepared = prepare(&model).expect("prepare");
        let vars = prob::validate(&model).expect("validate");
        let fixed_surface = Surface::from_spec(model.analysis.surface.as_ref().unwrap());
        for surface in [None, Some(&fixed_surface)] {
            let (f, causes) = run_samples(
                &model,
                &prepared,
                &vars,
                &[vec![2.0], vec![18.0]],
                MethodKind::Bishop,
                surface,
            );
            assert_eq!(f[0], None);
            assert_eq!(
                causes[0],
                Some((SolveStatus::Invalid, INVALID_UNIT_WEIGHT_SAT.to_string()))
            );
            assert!(f[1].is_some() && causes[1].is_none(), "{f:?}");
        }
    }

    // ------------------------------------------------------------------------------------------ cost (F9.5)

    /// The cost per sample against one evaluation of the fixed surface of the same method (F9.5: at most 1.5×; X49 §3.2
    /// measured 46 to 738 µs per fixed evaluation). It is a bench, not a gate: `cargo test -p ogs-core --release --lib
    /// f9_5 -- --ignored --nocapture` prints the table. Run it without the feature `parallel` (a sample per thread would
    /// not be a cost per sample).
    ///
    /// For each model of `verification/cases` the variables are the strength of every material (and `ru`, the Hoek-Brown
    /// constants) with sd = 10 % of the value, the rows are fixed and inside the domain, the method is the first one of
    /// the case and the surface is its fixed circle or polyline.
    #[test]
    #[ignore = "banco F9.5: cargo test --release --lib f9_5 -- --ignored --nocapture"]
    fn f9_5_cost_per_sample_against_a_fixed_surface_evaluation() {
        use std::time::Instant;

        /// Best of `rounds` of the mean time of `n` calls, in microseconds.
        fn best_us(rounds: usize, n: usize, mut call: impl FnMut(usize)) -> f64 {
            let mut best = f64::INFINITY;
            for _ in 0..rounds {
                let t = Instant::now();
                for k in 0..n {
                    call(k);
                }
                best = best.min(t.elapsed().as_secs_f64() * 1e6 / n as f64);
            }
            best
        }

        println!(
            "\n{:<8} {:<17} {:>4} {:>5} {:>7} {:>12} {:>12} {:>10} {:>12} {:>8}",
            "caso",
            "método",
            "vars",
            "regs",
            "vértices",
            "F fija (µs)",
            "muestra (µs)",
            "apply (µs)",
            "run_samples",
            "razón"
        );
        let mut worst = 0.0_f64;
        for id in ["V044", "V062a", "HAM1", "V050a"] {
            let case: Value = serde_json::from_str(&read(&format!("verification/cases/{id}.json")))
                .expect("case");
            let mut doc = case["model"].clone();
            doc["version"] = json!("0.9");
            let mut variables = Vec::new();
            for m in doc["materials"].as_array().unwrap() {
                let mid = m["id"].as_str().unwrap();
                let params: &[&str] = match m["model"].as_str().unwrap() {
                    "mohr_coulomb" => &["cohesion", "friction_angle", "unit_weight", "ru"],
                    "undrained" => &["undrained_strength", "unit_weight"],
                    "hoek_brown" => &["ucs", "gsi", "mi", "disturbance", "unit_weight"],
                    _ => &["unit_weight"],
                };
                for &p in params {
                    let value = if p == "ru" {
                        m["ru"].as_f64().unwrap_or(0.0)
                    } else {
                        m[p].as_f64().unwrap_or(0.0)
                    };
                    // `ru` and `disturbance` at the edge of their domain, a friction angle at 0 or a null cohesion: no variable.
                    if (p == "ru" && value == 0.0) || (p == "disturbance" && value == 0.0) {
                        continue;
                    }
                    variables.push(json!({
                        "id": format!("{mid}.{p}"), "target": {"material": mid, "param": p},
                        "dist": "normal", "sd": if value == 0.0 { 1.0 } else { 0.1 * value.abs() }, "source": "banco"
                    }));
                }
            }
            doc["analysis"]["probabilistic"] =
                json!({"variables": variables, "reliability": {"method": "taylor"}});
            let model = model_of(doc);
            let prepared = prepare(&model).expect("prepare");
            let vars = prob::validate(&model).unwrap_or_else(|e| panic!("{id}: {e}"));
            let report = run_prepared(&model, &prepared).expect("deterministic");
            let fixed = fixed_surfaces(&model, &report);
            let (method, surface) = &fixed[0];
            // Rows: the mean plus ±1 sd of each variable in turn, cycled (all inside the domain).
            let rows: Vec<Vec<f64>> = (0..200)
                .map(|k| {
                    let mut row: Vec<f64> = vars.iter().map(|v| v.value).collect();
                    let j = k % vars.len();
                    let sign = if (k / vars.len()) % 2 == 0 { 1.0 } else { -1.0 };
                    row[j] = (vars[j].value + sign * 0.5 * vars[j].sd).clamp(vars[j].a, vars[j].b);
                    row
                })
                .collect();
            // 1. One evaluation of the fixed surface (no clone, no patch): the same function that a sample ends in.
            let eval = best_us(5, 200, |_| {
                std::hint::black_box(
                    evaluate_sample(&model, &prepared, *method, surface).expect("fos"),
                );
            });
            // 2. The apply alone (clone + re-resolution).
            let apply = best_us(5, 200, |k| {
                std::hint::black_box(
                    apply_sample(&model, &prepared, &vars, &rows[k]).expect("sample"),
                );
            });
            // 3. One sample, in order: apply + evaluate.
            let sample = best_us(5, 200, |k| {
                let p = apply_sample(&model, &prepared, &vars, &rows[k]).expect("sample");
                std::hint::black_box(evaluate_sample(&model, &p, *method, surface).ok());
            });
            // 4. `run_samples` (in parallel with the feature: then it is not a per-sample figure).
            let t = Instant::now();
            let (f, _) = run_samples(&model, &prepared, &vars, &rows, *method, Some(surface));
            let by_run = t.elapsed().as_secs_f64() * 1e6 / rows.len() as f64;
            assert!(
                f.iter().all(Option::is_some),
                "{id}: a row of the bench failed"
            );
            let ratio = sample / eval;
            worst = worst.max(ratio);
            println!(
                "{:<8} {:<17} {:>4} {:>5} {:>7} {:>12.1} {:>12.1} {:>10.1} {:>12.1} {:>7.2}×",
                id,
                crate::method_name(*method),
                vars.len(),
                model.regions.len(),
                model.regions.iter().map(|r| r.polygon.len()).sum::<usize>(),
                eval,
                sample,
                apply,
                by_run,
                ratio
            );
        }
        println!("peor razón: {worst:.2}× (meta de F9.5: ≤ 1.5×)");
        assert!(
            worst <= 1.5,
            "el costo por muestra supera 1.5× la evaluación de superficie fija: {worst:.2}×"
        );
    }
}
