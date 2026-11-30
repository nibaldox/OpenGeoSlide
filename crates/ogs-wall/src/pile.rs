//! Piles (contract MB-17 to MB-22). A sketch of the frozen signatures; the M4 package fills in the bodies.

use crate::catalog::Profile;

/// Required section modulus in cm³ (MB-17): `M` in kN·m, `f_y` in MPa.
pub fn section_modulus_required(m_pile_knm: f64, fy_mpa: f64, ratio: f64) -> f64 {
    let _ = (m_pile_knm, fy_mpa, ratio);
    todo!("MB-M4")
}

/// First profile by increasing `S_x` that meets MB-18; `None` when there is none.
// The explicit lifetime is part of the frozen signature (contract §7); clippy would elide it.
#[allow(clippy::needless_lifetimes)]
pub fn select_profile<'a>(
    s_req_cm3: f64,
    shaft_m: f64,
    clearance_m: f64,
    catalog: &'a [Profile],
) -> Option<&'a Profile> {
    let _ = (s_req_cm3, shaft_m, clearance_m);
    let _ = catalog;
    todo!("MB-M4")
}

/// Minimum embedment `D_mín` of the Broms method (MB-19 with active pressure, MB-20 without).
#[allow(clippy::too_many_arguments)]
pub fn broms(
    r_pile: f64,
    b: f64,
    gamma1: f64,
    h: f64,
    gamma2: f64,
    phi2_deg: f64,
    fs: f64,
    with_active: bool,
) -> f64 {
    let _ = (r_pile, b, gamma1, h, gamma2, phi2_deg, fs, with_active);
    todo!("MB-M4")
}

/// Factor of safety of the passive resistance for an embedment `d` (MB-21).
#[allow(clippy::too_many_arguments)]
pub fn broms_fs(
    d: f64,
    r_pile: f64,
    b: f64,
    gamma1: f64,
    h: f64,
    gamma2: f64,
    phi2_deg: f64,
    with_active: bool,
) -> f64 {
    let _ = (d, r_pile, b, gamma1, h, gamma2, phi2_deg, with_active);
    todo!("MB-M4")
}
