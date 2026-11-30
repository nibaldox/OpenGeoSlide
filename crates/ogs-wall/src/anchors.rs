//! Anchors (contract MB-10 to MB-16). A sketch of the frozen signatures; the M3 package fills in the bodies.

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

/// Critical plane angle `α = 45° + φ′/2`, in degrees (MB-10).
pub fn critical_angle(phi_deg: f64) -> f64 {
    let _ = phi_deg;
    todo!("MB-M3")
}

/// Automatic normal margin `max(1,5; H/5)` (MB-12).
pub fn margin_auto(h: f64) -> f64 {
    let _ = h;
    todo!("MB-M3")
}

/// Length from the anchor head to the critical plane (MB-11).
pub fn crossing_length(h: f64, z: f64, phi_deg: f64, theta_deg: f64) -> f64 {
    let _ = (h, z, phi_deg, theta_deg);
    todo!("MB-M3")
}

/// Free length, geometric and adopted (MB-13).
pub fn unbonded(
    h: f64,
    z: f64,
    phi_deg: f64,
    theta_deg: f64,
    margin: f64,
    min_len: f64,
) -> Unbonded {
    let _ = (h, z, phi_deg, theta_deg, margin, min_len);
    todo!("MB-M3")
}

/// Bond length (MB-14). `step: None` leaves the length unrounded (MB-25).
pub fn bond(dl: f64, fs: f64, q_ult: f64, min_len: f64, max_len: f64, step: Option<f64>) -> Bond {
    let _ = (dl, fs, q_ult, min_len, max_len, step);
    todo!("MB-M3")
}

/// Cover correction of the upper bulb (MB-15). Returns `(L_f1, c)`.
pub fn cover_fix(
    z1: f64,
    lf1: f64,
    lb1: f64,
    theta_deg: f64,
    min_cover: f64,
) -> Result<(f64, f64), CoverError> {
    let _ = (z1, lf1, lb1, theta_deg, min_cover);
    todo!("MB-M3")
}

/// Number of strands per anchor (MB-16).
pub fn strands(dl: f64, smts: f64) -> u32 {
    let _ = (dl, smts);
    todo!("MB-M3")
}
