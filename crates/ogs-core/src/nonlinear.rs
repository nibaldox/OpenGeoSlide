//! The two strength laws of σ′n of v0.8: Barton-Bandis (F8.2) and the user curve `τ–σ′n` (F8.3), as a material and as
//! the strength of a joint set.
//!
//! M1-0 freezes these signatures (amendment E18a) and leaves every body as the stub `todo!("M1-E2")`; the writer E2 of
//! M1-1 fills them and makes `tests/m1_nonlinear.rs` green without changing its assertions. A signature changes only
//! by an amendment of `briefs/07_CONTRATOS_M1.md`.
//!
//! `sigma` is always the effective normal stress σ′n on the base, in the stress unit of the model. A tangent is the
//! pair `(c, tan φ)` that the methods receive per slice (F8.8): the loop of `strength_loop` evaluates it at the σ′n of
//! each pass. A material without `barton_bandis` or `shear_normal` never reaches this module (F8.9).
//!
//! The arguments are the validated values, with the strength state already applied: under
//! `analysis.strength_state = "residual"` the callers pass `jrc = 0` (F8.6).

/// τ of Barton-Bandis at σ = `sigma` (F8.2; Barton and Choubey 1977, Hoek ch. 4 eqs. 1 and 2):
///
/// - `phi_r`: φr in degrees, in `(0, 70)`; `jrc` in `[0, 20]`; `jcs > 0`, in the stress unit of the model;
/// - σ ≤ 0: τ = 0 (no tensile strength);
/// - θ = φr + JRC·log10(JCS/σ) if σ < JCS, and θ = φr if σ ≥ JCS; then θ = min(θ, 70°);
/// - τ = σ·tan θ.
pub fn barton_bandis_tau(phi_r: f64, jrc: f64, jcs: f64, sigma: f64) -> f64 {
    let _ = (phi_r, jrc, jcs, sigma);
    todo!("M1-E2")
}

/// The tangent `(c, tan φ)` of Barton-Bandis at σ = `sigma` (F8.2), with θ and τ as in [`barton_bandis_tau`]:
///
/// - σ ≤ 0: `(0, 0)`;
/// - with the cap of 70° active, or with σ ≥ JCS: `(0, tan θ)`;
/// - otherwise `s = tan θ − sec²θ·JRC·π/(180·ln 10)`: if `s ≤ 0`, `(τ, 0)`; else `(τ − σ·s, s)`.
pub fn barton_bandis_tangent(phi_r: f64, jrc: f64, jcs: f64, sigma: f64) -> (f64, f64) {
    let _ = (phi_r, jrc, jcs, sigma);
    todo!("M1-E2")
}

/// τ of the curve `points` at σ = `sigma` (F8.3):
///
/// - `points`: 2 to 100 pairs `[σ′n, τ]`, finite, σ′n ≥ 0 strictly increasing, τ ≥ 0 (validated);
/// - piecewise linear; outside the range the first or the last stretch is extended (cSlope `shear_normal_at`);
/// - the value is clipped to `≥ 0`;
/// - σ ≤ 0: `max(0, τ(0))`, with τ(0) of the first stretch.
pub fn shear_normal_tau(points: &[[f64; 2]], sigma: f64) -> f64 {
    let _ = (points, sigma);
    todo!("M1-E2")
}

/// The tangent `(c, tan φ)` of the curve `points` at σ = `sigma` (F8.3, the rule of cSlope `strength.rs:586-650`):
///
/// - σ > 0: the stretch `k` is the first whose right end is `≥ σ` (at a breakpoint, the stretch on the left), or the
///   first or the last outside the range; `m` is its slope and `τ = max(0, τ_{k−1} + (σ − σ_{k−1})·m)`. If `m ≤ 0`,
///   `(τ, 0)`; if `c = τ − σ·m ≥ 0`, `(c, m)`; otherwise the secant through the origin, `(0, τ/σ)`;
/// - σ ≤ 0: `(max(0, τ(0)), 0)`, with τ(0) of the first stretch (more conservative than cSlope, X39 §6).
pub fn shear_normal_tangent(points: &[[f64; 2]], sigma: f64) -> (f64, f64) {
    let _ = (points, sigma);
    todo!("M1-E2")
}
