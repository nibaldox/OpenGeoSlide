//! The two strength laws of σ′n of v0.8: Barton-Bandis (F8.2) and the user curve `τ–σ′n` (F8.3), as a material and as
//! the strength of a joint set.
//!
//! The signatures are frozen by amendment E18c of `briefs/07_CONTRATOS_M1.md`; they change only by an amendment.
//!
//! `sigma` is always the effective normal stress σ′n on the base, in the stress unit of the model. A tangent is the
//! pair `(c, tan φ)` that the methods receive per slice (F8.8): the loop of `strength_loop` evaluates it at the σ′n of
//! each pass, and emits the notes `nonlinear_tension` and `shear_normal_extrapolated` of F8.10 from the same σ′n (E18c
//! §1), so this module needs no other interface. A material without `barton_bandis` or `shear_normal` never reaches
//! this module (F8.9).
//!
//! The arguments are the validated values, with the strength state already applied: under
//! `analysis.strength_state = "residual"` the callers pass `jrc = 0` (F8.6).
//!
//! In every branch the tangent reproduces the strength where it is taken, `c + σ·tan φ = τ(σ)`, with `c ≥ 0` and
//! `tan φ ≥ 0`. A σ that is not a number gives a result that is not a number, so the method that receives it fails
//! instead of reporting a factor of safety with zero strength.

use std::f64::consts::{LN_10, PI};

/// The cap of the total friction angle of Barton-Bandis, in degrees (F8.2: Slide2 5.013 and Hoek ch. 4). It is not a
/// parameter.
const MAX_TOTAL_ANGLE_DEG: f64 = 70.0;

/// `π/(180·ln 10)`: with θ in degrees, `d/dσ [JRC·log10(JCS/σ)]` in radians is `−JRC·π/(180·ln 10)/σ` (X39 §1).
const ROUGHNESS_SLOPE: f64 = PI / (180.0 * LN_10);

/// The total angle θ of Barton-Bandis in degrees at σ > 0, and whether the roughness term varies with σ there (σ < JCS
/// and the cap not active), which is when the tangent is not simply `(0, tan θ)` (F8.2).
fn barton_bandis_angle(phi_r: f64, jrc: f64, jcs: f64, sigma: f64) -> (f64, bool) {
    // E18l §3: with JRC = 0 the roughness term is 0 and its logarithm is not computed (0·∞ would be NaN).
    if jrc == 0.0 || sigma >= jcs {
        // The roughness term is not negative (SLOPE/W: «cannot be negative»), so θ = φr from JCS on.
        return (phi_r.min(MAX_TOTAL_ANGLE_DEG), false);
    }
    // E18l §3: if JCS/σ′n overflows, the same logarithm is log10(JCS) − log10(σ′n). A finite quotient keeps its bits.
    let quotient = jcs / sigma;
    let log = if quotient.is_finite() {
        quotient.log10()
    } else {
        jcs.log10() - sigma.log10()
    };
    let theta = phi_r + jrc * log;
    if theta > MAX_TOTAL_ANGLE_DEG {
        (MAX_TOTAL_ANGLE_DEG, false)
    } else {
        (theta, true)
    }
}

/// τ of Barton-Bandis at σ = `sigma` (F8.2; Barton and Choubey 1977, Hoek ch. 4 eqs. 1 and 2):
///
/// - `phi_r`: φr in degrees, in `(0, 70)`; `jrc` in `[0, 20]`; `jcs > 0`, in the stress unit of the model;
/// - σ ≤ 0: τ = 0 (no tensile strength);
/// - θ = φr + JRC·log10(JCS/σ) if σ < JCS, and θ = φr if σ ≥ JCS; then θ = min(θ, 70°);
/// - τ = σ·tan θ.
pub fn barton_bandis_tau(phi_r: f64, jrc: f64, jcs: f64, sigma: f64) -> f64 {
    if sigma <= 0.0 {
        return 0.0;
    }
    let (theta, _) = barton_bandis_angle(phi_r, jrc, jcs, sigma);
    sigma * theta.to_radians().tan()
}

/// The tangent `(c, tan φ)` of Barton-Bandis at σ = `sigma` (F8.2), with θ and τ as in [`barton_bandis_tau`]:
///
/// - σ ≤ 0: `(0, 0)`;
/// - with the cap of 70° active, or with σ ≥ JCS: `(0, tan θ)`;
/// - otherwise `s = tan θ − sec²θ·JRC·π/(180·ln 10)`: if `s ≤ 0`, `(τ, 0)`; else `(τ − σ·s, s)`.
pub fn barton_bandis_tangent(phi_r: f64, jrc: f64, jcs: f64, sigma: f64) -> (f64, f64) {
    if sigma <= 0.0 {
        return (0.0, 0.0);
    }
    let (theta, rough) = barton_bandis_angle(phi_r, jrc, jcs, sigma);
    let t = theta.to_radians().tan();
    if !rough {
        return (0.0, t);
    }
    let tau = sigma * t;
    // dτ/dσ = tan θ + σ·sec²θ·dθ/dσ, with dθ/dσ = −JRC·π/(180·ln 10)/σ in radians (X39 §1).
    let s = t - (1.0 + t * t) * jrc * ROUGHNESS_SLOPE;
    if s <= 0.0 {
        (tau, 0.0)
    } else {
        (tau - sigma * s, s)
    }
}

/// `max(0, x)` that keeps a NaN (`f64::max` would turn it into 0).
fn clip(x: f64) -> f64 {
    if x < 0.0 { 0.0 } else { x }
}

/// The value of the stretch of `points` that F8.3 assigns to σ, before the clip, and its slope `m`. The stretch `k` is
/// the first whose right end is `≥ σ` (at a breakpoint, the stretch on the left), or the first or the last outside the
/// range, and the value is `τ_{k−1} + (σ − σ_{k−1})·m`. It is the selection of cSlope `shear_normal_at`
/// (`types/strength.rs:586-650`: `k` grows from 1 while `points[k][0] < σ`). `None` with fewer than two points, which the
/// validation of F8.3 never lets through.
fn stretch(points: &[[f64; 2]], sigma: f64) -> Option<(f64, f64)> {
    let n = points.len();
    if n < 2 {
        return None;
    }
    let mut k = 1;
    while k < n - 1 && points[k][0] < sigma {
        k += 1;
    }
    let [x0, y0] = points[k - 1];
    let [x1, y1] = points[k];
    let m = (y1 - y0) / (x1 - x0);
    Some((y0 + (sigma - x0) * m, m))
}

/// `max(0, τ(0))` of the curve, with τ(0) of the first stretch (F8.3, σ ≤ 0). A curve of one point (never valid) is
/// its constant τ, and an empty one is 0.
fn tension_value(points: &[[f64; 2]]) -> f64 {
    match (stretch(points, 0.0), points.first()) {
        (Some((tau, _)), _) => clip(tau),
        (None, Some(p)) => clip(p[1]),
        (None, None) => 0.0,
    }
}

/// τ of the curve `points` at σ = `sigma` (F8.3):
///
/// - `points`: 2 to 100 pairs `[σ′n, τ]`, finite, σ′n ≥ 0 strictly increasing, τ ≥ 0 (validated);
/// - piecewise linear; outside the range the first or the last stretch is extended (cSlope `shear_normal_at`);
/// - the value is clipped to `≥ 0`;
/// - σ ≤ 0: `max(0, τ(0))`, with τ(0) of the first stretch.
pub fn shear_normal_tau(points: &[[f64; 2]], sigma: f64) -> f64 {
    if sigma <= 0.0 {
        return tension_value(points);
    }
    match stretch(points, sigma) {
        Some((value, _)) => clip(value),
        None => tension_value(points),
    }
}

/// The tangent `(c, tan φ)` of the curve `points` at σ = `sigma` (F8.3, the rule of cSlope `strength.rs:586-650`):
///
/// - σ > 0: the stretch `k` is the first whose right end is `≥ σ` (at a breakpoint, the stretch on the left), or the
///   first or the last outside the range; `m` is its slope and `τ = max(0, τ_{k−1} + (σ − σ_{k−1})·m)`. If `m ≤ 0`,
///   `(τ, 0)`; if `c = τ − σ·m ≥ 0`, `(c, m)`; otherwise the secant through the origin, `(0, τ/σ)`;
/// - σ ≤ 0: `(max(0, τ(0)), 0)`, with τ(0) of the first stretch (more conservative than cSlope, X39 §6).
pub fn shear_normal_tangent(points: &[[f64; 2]], sigma: f64) -> (f64, f64) {
    if sigma <= 0.0 {
        return (tension_value(points), 0.0);
    }
    let Some((value, m)) = stretch(points, sigma) else {
        return (tension_value(points), 0.0);
    };
    let tau = clip(value);
    if m <= 0.0 {
        return (tau, 0.0);
    }
    let c = tau - sigma * m;
    if c >= 0.0 { (c, m) } else { (0.0, tau / sigma) }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The angle helper keeps the three regimes of F8.2 apart: the cap, σ ≥ JCS and the rough branch.
    #[test]
    fn angle_regimes() {
        assert_eq!(barton_bandis_angle(30.0, 8.0, 50_000.0, 0.2), (70.0, false));
        assert_eq!(barton_bandis_angle(30.0, 8.0, 50_000.0, 5e4), (30.0, false));
        let (theta, rough) = barton_bandis_angle(30.0, 8.0, 50_000.0, 1000.0);
        assert!(rough && (theta - (30.0 + 8.0 * 50.0_f64.log10())).abs() < 1e-12);
    }

    /// A curve of fewer than two points (never valid) does not panic: one point is its constant τ.
    #[test]
    fn degenerate_curves_do_not_panic() {
        assert_eq!(shear_normal_tangent(&[], 5.0), (0.0, 0.0));
        assert_eq!(shear_normal_tangent(&[[1.0, 3.0]], 5.0), (3.0, 0.0));
        assert_eq!(shear_normal_tau(&[[1.0, 3.0]], -1.0), 3.0);
    }

    /// A σ that is not a number propagates: the method then fails loudly instead of taking zero strength.
    #[test]
    fn nan_propagates() {
        assert!(barton_bandis_tau(30.0, 8.0, 50_000.0, f64::NAN).is_nan());
        let (c, t) = barton_bandis_tangent(30.0, 8.0, 50_000.0, f64::NAN);
        assert!(c.is_nan() && t.is_nan());
        let points = [[0.0, 0.0], [10.0, 5.0]];
        assert!(shear_normal_tau(&points, f64::NAN).is_nan());
        let (c, t) = shear_normal_tangent(&points, f64::NAN);
        assert!(c.is_nan() || t.is_nan());
    }
}
