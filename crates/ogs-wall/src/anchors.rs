//! Anchors (contract MB §2.2, MB-10 to MB-16; amendment MB-E4 for `θ = 0`).
//!
//! Critical plane, free and bond lengths, cover of the upper bulb and number of strands. Lengths in m, forces in
//! kN, angles in degrees; the rounding is that of `num` (§2.5).

use crate::num::{ceil_count, ceil_step};

/// Tolerance of the length comparisons (MB-14 and MB-15).
const TOL: f64 = 1e-9;

/// Result of the free length of an anchor (MB-13).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Unbonded {
    pub geometric: f64,
    pub adopted: f64,
}

/// Result of the bond length of an anchor (MB-14).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Bond {
    pub required: f64,
    pub adopted: f64,
    pub exceeds_max: bool,
}

/// Failure of the cover correction (MB-15).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum CoverError {
    Unreachable { cover: f64 },
}

/// Critical plane angle `α = 45° + φ′/2` from the horizontal, in degrees (MB-10).
pub fn critical_angle(phi_deg: f64) -> f64 {
    45.0 + phi_deg / 2.0
}

/// Automatic normal margin `max(1,5; H/5)` (MB-12, `margin: "auto"`).
pub fn margin_auto(h: f64) -> f64 {
    1.5_f64.max(h / 5.0)
}

/// Length from the anchor head to the critical plane, along the anchor (MB-11): `(H − z)·cos α / sin(α + θ)`.
pub fn crossing_length(h: f64, z: f64, phi_deg: f64, theta_deg: f64) -> f64 {
    let alpha = critical_angle(phi_deg).to_radians();
    let theta = theta_deg.to_radians();
    (h - z) * alpha.cos() / (alpha + theta).sin()
}

/// Free length, geometric and adopted (MB-13): `[(H − z)·cos α + χ] / sin(α + θ)`, and at least `min_len`.
pub fn unbonded(
    h: f64,
    z: f64,
    phi_deg: f64,
    theta_deg: f64,
    margin: f64,
    min_len: f64,
) -> Unbonded {
    let alpha = critical_angle(phi_deg).to_radians();
    let theta = theta_deg.to_radians();
    let geometric = ((h - z) * alpha.cos() + margin) / (alpha + theta).sin();
    Unbonded {
        geometric,
        adopted: geometric.max(min_len),
    }
}

/// Bond length (MB-14): `L_b,req = DL·FS / q_u`, rounded up to `step` when given (`None` leaves it unrounded, MB-25),
/// and at least `min_len`. The anchor exceeds the maximum when `adopted > max_len + 1e-9`.
pub fn bond(dl: f64, fs: f64, q_ult: f64, min_len: f64, max_len: f64, step: Option<f64>) -> Bond {
    let required = dl * fs / q_ult;
    let rounded = step.map_or(required, |d| ceil_step(required, d));
    let adopted = rounded.max(min_len);
    Bond {
        required,
        adopted,
        exceeds_max: adopted > max_len + TOL,
    }
}

/// Cover of the centre of the upper bulb (MB-15). Returns `(L_f1, c)`.
///
/// With `θ > 0`, `L_f1` becomes `max(L_f1; (c_mín − z₁)/sin θ − L_b1/2)` and `c = z₁ + (L_f1 + L_b1/2)·sin θ`; the
/// bulb does not move. With `θ = 0` (MB-E4), `c = z₁` and `L_f1` is kept; it is unreachable when `z₁ < c_mín − 1e-9`.
pub fn cover_fix(
    z1: f64,
    lf1: f64,
    lb1: f64,
    theta_deg: f64,
    min_cover: f64,
) -> Result<(f64, f64), CoverError> {
    if theta_deg <= 0.0 {
        return if z1 >= min_cover - TOL {
            Ok((lf1, z1))
        } else {
            Err(CoverError::Unreachable { cover: z1 })
        };
    }
    let sin = theta_deg.to_radians().sin();
    let lf1 = lf1.max((min_cover - z1) / sin - lb1 / 2.0);
    let cover = z1 + (lf1 + lb1 / 2.0) * sin;
    if cover < min_cover - TOL {
        Err(CoverError::Unreachable { cover })
    } else {
        Ok((lf1, cover))
    }
}

/// Number of strands per anchor (MB-16): `⌈DL / (0,6·SMTS)⌉`.
pub fn strands(dl: f64, smts: f64) -> u32 {
    ceil_count(dl / (0.6 * smts)) as u32
}
