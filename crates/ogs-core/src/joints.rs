//! The modifier `anisotropy` (F8.4) and the joint sets `joints` (F8.5) of a material: the functions of the angle of a
//! slice base.
//!
//! M1-0 freezes these signatures (amendment E18a) and leaves every body as the stub `todo!("M1-E1")`; the writer E1 of
//! M1-1 fills them and makes `tests/m1_joints.rs` green without changing its assertions. A signature changes only by
//! an amendment of `briefs/07_CONTRATOS_M1.md`.
//!
//! Every angle of this module is in **degrees**. The two frames of F8.0:
//! - the modifier reads `alpha_deg`, the inclination of the base in the frame of the **sliding** (positive where the
//!   base goes down in the direction of the sliding: the `alpha` of the slice, `slicer.rs`, converted to degrees). It is
//!   not reflected in the mirror image of a model;
//! - a joint reads `theta_b_deg`, the inclination of the base in the frame of the **model**,
//!   `atan((y_right − y_left)/width)` in degrees, counter-clockwise from +x. In the mirror image of a model the
//!   `dip_direction` of a joint is reflected with it.
//!
//! The callers are `strength::base_law`, `strength::base_note`, `strength::tangent`, `strength::tau` and the SHANSEP
//! hook (`shansep::apply`, `slicer::resolve_contact`). A material without `anisotropy` or `joints` never reaches
//! this module, so a model without v0.8 fields never meets a stub (F8.9).

use crate::model::DipDirection;

/// The geometry of one joint set of a material (F8.5), as validated: `dip` in `[0, 90]`, `0 ≤ a ≤ b ≤ 90`, all in
/// degrees, in the frame of the model.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct JointWindow {
    /// Apparent dip in the section.
    pub dip: f64,
    /// `Right` dips down toward +x, `Left` toward −x.
    pub dip_direction: DipDirection,
    /// Up to `a` degrees between the base and the joint, the joint governs (`t = 0`).
    pub a: f64,
    /// From `b` degrees on, the rock governs (`t = 1`).
    pub b: f64,
}

/// `f(α)` of the modifier `anisotropy` (F8.4).
///
/// - `points`: the pairs `[α°, f]` of the material, as validated: 2 to 50, finite, α in `[−90, 90]` strictly
///   increasing, `f ≥ 0`.
/// - `alpha_deg`: the inclination of the base in the frame of the sliding, in degrees (see the module).
///
/// Linear interpolation between the points and a constant value outside the ends (`f` of the first point below the
/// first α, `f` of the last one above the last α), as in cSlope (`strength.rs:757-783`). The result is finite and
/// `≥ 0`. The callers multiply: `c·f` and `φ·f` (in degrees) in Mohr-Coulomb, `Su(y)·f` in `undrained` and `Su·f` in
/// SHANSEP (F8.4).
pub fn modifier(points: &[[f64; 2]], alpha_deg: f64) -> f64 {
    let _ = (points, alpha_deg);
    todo!("M1-E1")
}

/// δ, the acute angle between a slice base and a joint (F8.5), in degrees in `[0, 90]`.
///
/// - `theta_b_deg`: the inclination of the base in the frame of the model, `atan((y_right − y_left)/width)` in degrees,
///   in `(−90, 90)`;
/// - `dip` and `dip_direction`: the joint. Its line has the angle `β = −dip` with `Right` and `β = +dip` with `Left`
///   (counter-clockwise from +x).
///
/// `δ = |θb − β|`, and `δ = 180° − δ` when `δ > 90°`.
pub fn delta(theta_b_deg: f64, dip: f64, dip_direction: DipDirection) -> f64 {
    let _ = (theta_b_deg, dip, dip_direction);
    todo!("M1-E1")
}

/// `t`, the weight of the rock in the strength of a base (F8.5), in `[0, 1]`: `t = 0` if `δ ≤ a` (this rule goes first,
/// so with `a = b` the base at `δ = a` is the joint), `t = 1` if `δ ≥ b`, and `t = (δ − a)/(b − a)` between them.
/// `a = b` is a step. Angles in degrees, `0 ≤ a ≤ b ≤ 90`.
pub fn rock_fraction(delta: f64, a: f64, b: f64) -> f64 {
    let _ = (delta, a, b);
    todo!("M1-E1")
}

/// The joint set that governs a base and its `t` (F8.5): `(k, t)`, with `k` the index in `windows` of the set with the
/// lowest [`delta`] (on a tie, the lowest index: the rule *Closest* of Slide2) and `t` its [`rock_fraction`].
///
/// - `windows`: the 1 to 4 sets of the material, in the order of `materials[i].joints`;
/// - `theta_b_deg`: as in [`delta`].
///
/// With `t = 1` the base is the matrix, on the path of today (`strength::base_law`).
pub fn select(windows: &[JointWindow], theta_b_deg: f64) -> (usize, f64) {
    let _ = (windows, theta_b_deg);
    todo!("M1-E1")
}

/// The tangent `(c, tan φ)` of a base with the weight of the rock `t` in `[0, 1)` (F8.5): `joint` and `matrix` are the
/// tangents `(c, tan φ)` of the joint and of the matrix at the same σ′n (or their fixed values), and the result is
/// `((1 − t)·c_j + t·c_m, (1 − t)·tan φ_j + t·tan φ_m)`. With two linear laws it is the fixed strength of the base.
pub fn combine_tangent(t: f64, joint: (f64, f64), matrix: (f64, f64)) -> (f64, f64) {
    let _ = (t, joint, matrix);
    todo!("M1-E1")
}

/// The shear strength of a base with the weight of the rock `t` in `[0, 1)` (F8.5): `(1 − t)·τ_j + t·τ_m`, where `joint`
/// and `matrix` are τ of the joint and of the matrix at the same σ′n. The contact choice uses it (F8.8).
pub fn combine_tau(t: f64, joint: f64, matrix: f64) -> f64 {
    let _ = (t, joint, matrix);
    todo!("M1-E1")
}
