//! Cantilever retaining wall of Part 2 (contract MB P2.3, MV-1 to MV-6).
//!
//! The walls are measured from the origin `O` at the lower edge of the toe: `B = toe + stem.thickness + heel`
//! and `H = stem.height + base.thickness`. The passive depth `D_p` and the reduction `ρ` arrive resolved in
//! `Options` (P2.5); this module does not read the document.

use std::f64::consts::FRAC_PI_2;

use serde::Serialize;

use crate::earth::{coulomb_ka, coulomb_kp, rankine_ka, rankine_kp};

/// MB-E11: with a passive depth `D_p` at or below this value there is no passive wedge (MV-4b is null). Shared with the
/// document rules (MB-E16 point 2).
pub(crate) const NO_WEDGE_DEPTH: f64 = 1e-12;

/// Geometry of the wall, m, and the unit weight of concrete, kN/m³.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Geometry {
    pub stem_height: f64,
    pub stem_thickness: f64,
    pub base_thickness: f64,
    pub toe: f64,
    pub heel: f64,
    /// `(depth, width, offset)` of the key, m; `None` without key.
    pub key: Option<(f64, f64, f64)>,
    /// `γ_c`, kN/m³.
    pub unit_weight: f64,
}

impl Geometry {
    /// `B`, m: `toe + stem.thickness + heel` (MV-1, origin `O` at the lower edge of the toe).
    pub fn base_width(&self) -> f64 {
        self.toe + self.stem_thickness + self.heel
    }

    /// `H`, m: `stem.height + base.thickness`.
    pub fn height(&self) -> f64 {
        self.stem_height + self.base_thickness
    }
}

/// A soil layer: `γ` kN/m³, `φ′` degrees, `c′` kPa.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Soil {
    pub unit_weight: f64,
    pub friction_angle: f64,
    pub cohesion: f64,
}

/// Options of the calculation, already resolved from the document (P2.5).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Options {
    /// `δ_a`, degrees (from `wall_friction_ratio · φ′₁` or `wall_friction`).
    pub delta_active: f64,
    /// `δ_b`, degrees (from `base_friction_ratio · φ′₂` or `base_friction`).
    pub delta_base: f64,
    /// `c_a`, kPa (`interface.base_adhesion`).
    pub base_adhesion: f64,
    /// Uniform surcharge `q`, kPa (D14).
    pub surcharge: f64,
    /// Depth of the passive wedge `D_p`, m (already resolved from `to_key_bottom`, `to_base_bottom` or a number).
    pub passive_depth: f64,
    /// `ρ`, reduction of the passive thrust, `0 < ρ ≤ 1`.
    pub passive_reduction: f64,
}

/// Which case of the report a row belongs to (P2.6, `cases[].id`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum CaseId {
    #[serde(rename = "rankine")]
    Rankine,
    #[serde(rename = "coulomb_corresponding_states")]
    CoulombCorrespondingStates,
    #[serde(rename = "coulomb_wedge_without_adhesion")]
    CoulombWedgeWithoutAdhesion,
}

/// One stability case (`stability.cases[]`).
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Case {
    pub id: CaseId,
    pub active_h: f64,
    pub active_v: f64,
    pub surcharge_h: f64,
    pub surcharge_v: f64,
    pub passive_h: f64,
    pub passive_v: f64,
    pub normal: f64,
    /// MB-E16 point 1: `None` (`null` in the report) when `N ≤ 0`: without contact in compression under the base the
    /// friction of the base does not resist, and the warning `base_contact_lost` says so.
    pub fs_sliding: Option<f64>,
    pub fs_sliding_without_passive: f64,
    pub resisting_moment: f64,
    pub overturning_moment: f64,
    pub fs_overturning: f64,
    /// `θ` of the wedge, degrees; `null` except in MV-4b with a passive depth `D_p > 1e-12` (MB-E11).
    pub wedge_angle: Option<f64>,
}

/// Weights and arms of the parts (MV-1): `(part, weight, arm)`, with `part` one of `stem`, `base`, `key`,
/// `soil_over_heel`. Without key, there is no `key` entry.
pub fn weights(g: &Geometry, backfill: &Soil) -> Vec<(&'static str, f64, f64)> {
    let b = g.base_width();
    let mut parts = vec![
        (
            "stem",
            g.unit_weight * g.stem_thickness * g.stem_height,
            g.toe + g.stem_thickness / 2.0,
        ),
        ("base", g.unit_weight * b * g.base_thickness, b / 2.0),
    ];
    if let Some((depth, width, offset)) = g.key {
        parts.push(("key", g.unit_weight * width * depth, offset + width / 2.0));
    }
    parts.push((
        "soil_over_heel",
        backfill.unit_weight * g.heel * g.stem_height,
        g.toe + g.stem_thickness + g.heel / 2.0,
    ));
    parts
}

/// Magnitudes shared by the three cases: `W`, `M_W`, `B`, `H`, `tan δ_b`, `c_a` and `ρ`.
struct Frame {
    w: f64,
    mw: f64,
    b: f64,
    h: f64,
    tan_delta_base: f64,
    base_adhesion: f64,
    passive_reduction: f64,
}

/// One case from its forces, each as `(horizontal, vertical)`: MV-5 and MV-6. `ρ` multiplies only `P_Ph` in the
/// sliding numerator (MV-5); the overturning has no passive term (D16).
fn assemble(
    frame: &Frame,
    id: CaseId,
    active: (f64, f64),
    surcharge: (f64, f64),
    passive: (f64, f64),
    wedge_angle: Option<f64>,
) -> Case {
    let (pah, pav) = active;
    let (pqh, pqv) = surcharge;
    let (pph, ppv) = passive;
    let normal = frame.w + pav + pqv - ppv;
    let driving = pah + pqh;
    // MB-E16 point 1: without contact (N ≤ 0) the factor is not defined, and the report says `null`.
    let fs_sliding = (normal > 0.0).then(|| {
        (normal * frame.tan_delta_base
            + frame.base_adhesion * frame.b
            + frame.passive_reduction * pph)
            / driving
    });
    let fs_sliding_without_passive =
        ((frame.w + pav + pqv) * frame.tan_delta_base + frame.base_adhesion * frame.b) / driving;
    let resisting_moment = frame.mw + (pav + pqv) * frame.b;
    let overturning_moment = pah * frame.h / 3.0 + pqh * frame.h / 2.0;
    Case {
        id,
        active_h: pah,
        active_v: pav,
        surcharge_h: pqh,
        surcharge_v: pqv,
        passive_h: pph,
        passive_v: ppv,
        normal,
        fs_sliding,
        fs_sliding_without_passive,
        resisting_moment,
        overturning_moment,
        fs_overturning: resisting_moment / overturning_moment,
        wedge_angle,
    }
}

/// The three cases of MV-2 to MV-6, in the order `rankine`, `coulomb_corresponding_states`,
/// `coulomb_wedge_without_adhesion`. The uniform surcharge adds `K_A·q·H` at mid-height of the heel and no weight (D14).
///
/// `ρ` (`passive_reduction`) multiplies only `P_Ph` in the numerator of the sliding factor (MV-5). `N`, `P_Ph` and
/// `P_Pv` are reported unreduced, and the overturning factor does not use it (MB-E11).
pub fn cases(g: &Geometry, backfill: &Soil, foundation: &Soil, o: &Options) -> [Case; 3] {
    let parts = weights(g, backfill);
    let w: f64 = parts.iter().map(|p| p.1).sum();
    let mw: f64 = parts.iter().map(|p| p.1 * p.2).sum();
    let frame = Frame {
        w,
        mw,
        b: g.base_width(),
        h: g.height(),
        tan_delta_base: o.delta_base.to_radians().tan(),
        base_adhesion: o.base_adhesion,
        passive_reduction: o.passive_reduction,
    };
    let (h, q, dp) = (frame.h, o.surcharge, o.passive_depth);
    let (gamma1, gamma2, c2) = (
        backfill.unit_weight,
        foundation.unit_weight,
        foundation.cohesion,
    );
    let (phi1, phi2) = (backfill.friction_angle, foundation.friction_angle);

    // MV-2, MV-2b y MV-3 con Rankine: empuje horizontal y pasivo con cohesión.
    let ka_r = rankine_ka(phi1);
    let kp_r = rankine_kp(phi2);
    let rankine = assemble(
        &frame,
        CaseId::Rankine,
        (0.5 * ka_r * gamma1 * h * h, 0.0),
        (ka_r * q * h, 0.0),
        (
            0.5 * kp_r * gamma2 * dp * dp + 2.0 * c2 * kp_r.sqrt() * dp,
            0.0,
        ),
        None,
    );

    // MV-2 y MV-2b con Coulomb: el empuje y la sobrecarga se inclinan δ_a.
    let da = o.delta_active.to_radians();
    let db = o.delta_base.to_radians();
    let ka_c = coulomb_ka(phi1, o.delta_active);
    let pa_c = 0.5 * ka_c * gamma1 * h * h;
    let pq_c = ka_c * q * h;
    let active = (pa_c * da.cos(), pa_c * da.sin());
    let surcharge = (pq_c * da.cos(), pq_c * da.sin());

    // MV-4a: estados correspondientes, con a = c′₂·tan δ_b / tan φ′₂.
    let tan_phi2 = phi2.to_radians().tan();
    let kph = coulomb_kp(phi2, o.delta_base) * db.cos();
    let adhesion = c2 * frame.tan_delta_base / tan_phi2;
    let pph_cs = 0.5 * kph * gamma2 * dp * dp + c2 * (kph - 1.0) / tan_phi2 * dp;
    let ppv_cs = pph_cs * frame.tan_delta_base + adhesion * dp;
    let coulomb_cs = assemble(
        &frame,
        CaseId::CoulombCorrespondingStates,
        active,
        surcharge,
        (pph_cs, ppv_cs),
        None,
    );

    // MV-4b: cuña plana sin adhesión, con su θ. Con D_p ≤ 1e-12 no hay cuña (MB-E11): sin búsqueda, θ = null.
    let coulomb_wedge = if dp <= NO_WEDGE_DEPTH {
        assemble(
            &frame,
            CaseId::CoulombWedgeWithoutAdhesion,
            active,
            surcharge,
            (0.0, 0.0),
            None,
        )
    } else {
        let (pph_w, ppv_w, theta) = passive_wedge(phi2, o.delta_base, gamma2, c2, dp, 0.0);
        assemble(
            &frame,
            CaseId::CoulombWedgeWithoutAdhesion,
            active,
            surcharge,
            (pph_w, ppv_w),
            Some(theta),
        )
    };

    [rankine, coulomb_cs, coulomb_wedge]
}

/// Passive wedge of Coulomb (MV-4a and MV-4b): `(P_Ph, P_Pv, θ°)`. `phi_deg` and `delta_deg` are `φ′₂` and `δ_b`;
/// `gamma` and `c` are `γ₂` and `c′₂`; `adhesion` is the `a` of MV-4a (use 0 for MV-4b).
///
/// The minimum of MV-4b is the golden-section search of 200 steps on `(1e-6, π/2 − φ′₂ − δ_b − 1e-6)`, the search
/// of the oracle (`oraculo_t1.py`). `P_Pv = P_Ph·tan δ_b + a·D_p`.
pub fn passive_wedge(
    phi_deg: f64,
    delta_deg: f64,
    gamma: f64,
    c: f64,
    depth: f64,
    adhesion: f64,
) -> (f64, f64, f64) {
    let (f, d) = (phi_deg.to_radians(), delta_deg.to_radians());
    let ph = |theta: f64| {
        let t = (theta + f).tan();
        let w = gamma * depth * depth / (2.0 * theta.tan());
        let cl = c * depth / theta.sin();
        ((w + adhesion * depth + cl * theta.sin()) * t + cl * theta.cos()) / (1.0 - d.tan() * t)
    };
    let (mut lo, mut hi) = (1e-6, FRAC_PI_2 - f - d - 1e-6);
    let g = (5f64.sqrt() - 1.0) / 2.0;
    let mut a = hi - g * (hi - lo);
    let mut b = lo + g * (hi - lo);
    for _ in 0..200 {
        if ph(a) < ph(b) {
            hi = b;
            b = a;
            a = hi - g * (hi - lo);
        } else {
            lo = a;
            a = b;
            b = lo + g * (hi - lo);
        }
    }
    let theta = (lo + hi) / 2.0;
    let p = ph(theta);
    (p, p * d.tan() + adhesion * depth, theta.to_degrees())
}
