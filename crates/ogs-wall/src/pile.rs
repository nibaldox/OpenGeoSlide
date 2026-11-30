//! Piles (contract MB-17 to MB-22, §2.3): section modulus, profile selection and Broms embedment with and without
//! active pressure. The requirement of spacing `s ≥ 3b` (MB-22) is checked by the design, not here.

use crate::catalog::Profile;
use crate::pressure::{rankine_ka, rankine_kp};

/// Required section modulus in cm³ (MB-17): `M` in kN·m, `f_y` in MPa, `ratio` the allowable ratio `r`.
///
/// `S = 1000·M / (r·f_y)`: kN·m is 10⁶ N·mm and cm³ is 10³ mm³.
pub fn section_modulus_required(m_pile_knm: f64, fy_mpa: f64, ratio: f64) -> f64 {
    1000.0 * m_pile_knm / (ratio * fy_mpa)
}

/// First profile by increasing `S_x` that meets MB-18; `None` when there is none.
///
/// The catalog is searched in the order it is given: the design hands it over ordered by `S_x` (the built-in
/// catalog is). A profile meets the requirement when `S_x ≥ S_req` and its diagonal `√(d² + b_f²)` is at most the
/// clear bore `(b − 2·holgura)·1000` mm. The bore is `shaft_m` minus twice the radial clearance `clearance_m`.
// The explicit lifetime is part of the frozen signature (contract §7); clippy would elide it.
#[allow(clippy::needless_lifetimes)]
pub fn select_profile<'a>(
    s_req_cm3: f64,
    shaft_m: f64,
    clearance_m: f64,
    catalog: &'a [Profile],
) -> Option<&'a Profile> {
    let limit_mm = shaft_m * 1000.0 - 2.0 * clearance_m * 1000.0;
    catalog
        .iter()
        .find(|profile| profile.section_modulus >= s_req_cm3 && profile.diagonal() <= limit_mm)
}

/// Minimum embedment `D_mín` of the Broms method (MB-19 with active pressure, MB-20 without).
///
/// With active pressure (MB-19) `A = (b·γ₂/2)·(3·K_P2/FS_p − K_A2)`, `B = b·K_A2·(γ₁·H + q)` and
/// `D_mín = [B + √(B² + 4·A·R·s)] / (2A)`, where `q` is the surcharge of the ground above the floor (MB-E16 point 4:
/// the active pressure below the excavation is `K_A2·(q + γ₁·H + γ₂·z)`). Without it (MB-20)
/// `D_mín = √[FS_p·R·s / (1,5·K_P2·γ₂·b)]`, which has no surcharge. `r_pile` is `R·s`, `b` the shaft diameter, `h` the
/// excavation `H`, `surcharge` the `q` in kPa, `fs` the factor of safety `FS_p`, `phi2_deg` the friction angle of the
/// ground below the excavation (`K_P2`, `K_A2` by MB-1).
#[allow(clippy::too_many_arguments)]
pub fn broms(
    r_pile: f64,
    b: f64,
    gamma1: f64,
    h: f64,
    surcharge: f64,
    gamma2: f64,
    phi2_deg: f64,
    fs: f64,
    with_active: bool,
) -> f64 {
    let ka2 = rankine_ka(phi2_deg);
    let kp2 = rankine_kp(phi2_deg);
    if with_active {
        let a = b * gamma2 / 2.0 * (3.0 * kp2 / fs - ka2);
        let bb = b * ka2 * (gamma1 * h + surcharge);
        (bb + (bb * bb + 4.0 * a * r_pile).sqrt()) / (2.0 * a)
    } else {
        (fs * r_pile / (1.5 * kp2 * gamma2 * b)).sqrt()
    }
}

/// Factor of safety of the passive resistance for an embedment `d` (MB-21).
///
/// `FS = 1,5·K_P2·γ₂·b·d² / (R·s + act)`, with `act = b·K_A2·((γ₁·H + q)·d + γ₂·d²/2)` when the variant carries the
/// active pressure below the excavation (MB-E16 point 4) and `act = 0` when it does not. `d` is the adopted embedment.
#[allow(clippy::too_many_arguments)]
pub fn broms_fs(
    d: f64,
    r_pile: f64,
    b: f64,
    gamma1: f64,
    h: f64,
    surcharge: f64,
    gamma2: f64,
    phi2_deg: f64,
    with_active: bool,
) -> f64 {
    let ka2 = rankine_ka(phi2_deg);
    let kp2 = rankine_kp(phi2_deg);
    let act = if with_active {
        b * ka2 * ((gamma1 * h + surcharge) * d + gamma2 * d * d / 2.0)
    } else {
        0.0
    };
    1.5 * kp2 * gamma2 * b * d * d / (r_pile + act)
}
