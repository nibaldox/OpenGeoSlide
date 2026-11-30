//! Cantilever retaining wall of Part 2 (contract MB P2.3, MV-1 to MV-6). Sketch: V1 and V2 fill it in.
//!
//! The walls are measured from the origin `O` at the lower edge of the toe: `B = toe + stem.thickness + heel`
//! and `H = stem.height + base.thickness`.

use serde::Serialize;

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
    #[serde(rename = "coulomb_estados_correspondientes")]
    CoulombCorrespondingStates,
    #[serde(rename = "coulomb_cuna_sin_adhesion")]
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
    pub fs_sliding: f64,
    pub fs_sliding_without_passive: f64,
    pub resisting_moment: f64,
    pub overturning_moment: f64,
    pub fs_overturning: f64,
    /// `θ` of the wedge, degrees; `null` except in MV-4b.
    pub wedge_angle: Option<f64>,
}

/// Weights and arms of the parts (MV-1): `(part, weight, arm)`, with `part` one of `stem`, `base`, `key`,
/// `soil_over_heel`. Without key, there is no `key` entry.
pub fn weights(g: &Geometry, backfill: &Soil) -> Vec<(&'static str, f64, f64)> {
    let _ = (g, backfill);
    todo!("MB2-V1")
}

/// The three cases of MV-2 to MV-6, in the order `rankine`, `coulomb_estados_correspondientes`,
/// `coulomb_cuna_sin_adhesion`.
pub fn cases(g: &Geometry, backfill: &Soil, foundation: &Soil, o: &Options) -> [Case; 3] {
    let _ = (g, backfill, foundation, o);
    todo!("MB2-V2")
}

/// Passive wedge of Coulomb (MV-4a and MV-4b): `(P_Ph, P_Pv, θ°)`. `phi_deg` and `delta_deg` are `φ′₂` and `δ_b`;
/// `gamma` and `c` are `γ₂` and `c′₂`; `adhesion` is the `a` of MV-4a (use 0 for MV-4b).
pub fn passive_wedge(
    phi_deg: f64,
    delta_deg: f64,
    gamma: f64,
    c: f64,
    depth: f64,
    adhesion: f64,
) -> (f64, f64, f64) {
    let _ = (phi_deg, delta_deg, gamma, c, depth, adhesion);
    todo!("MB2-V2")
}
