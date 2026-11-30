//! Seismic sweep of Part 2 (contract MB P2.2 and P2.6, `seismic` block). Sketch: the E2 package fills it in.
//!
//! One row per `k_h` of the grid; the Mononobe-Okabe fields are `null` in a row without solution (`status`
//! `no_solution`), and the Seed and Whitman field is always reported.

use serde::Serialize;

/// Columns the document asks for (`seismic.methods`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SeismicMethod {
    MononobeOkabe,
    SeedWhitman,
}

/// Status of a row: a Mononobe-Okabe solution exists (`ok`) or `φ < ψ` (`no_solution`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SeismicStatus {
    Ok,
    NoSolution,
}

/// One row of the sweep, one `k_h`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SeismicRow {
    pub kh: f64,
    /// `ψ = atan[k_h/(1 − k_v)]`, degrees.
    pub psi: Option<f64>,
    /// `K_AE`.
    pub kae: Option<f64>,
    /// `P_AE`, kN/m.
    pub pae: Option<f64>,
    /// `ΔP_AE = P_AE − P_A`, kN/m.
    pub delta_pae: Option<f64>,
    /// `ΔP_AE·cos δ`, kN/m.
    pub delta_pae_horizontal: Option<f64>,
    /// Seed and Whitman `ΔP_AE`, kN/m (reported even without a Mononobe-Okabe solution).
    pub delta_pae_seed_whitman: f64,
    /// Height of the resultant of `ΔP_AE` above the base, m.
    pub resultant_height: Option<f64>,
    /// `P_AE·cos δ·h`, kN·m/m.
    pub overturning_moment: Option<f64>,
    pub status: SeismicStatus,
}

/// The whole sweep (`seismic` block of the report).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SeismicTable {
    pub height: f64,
    /// `δ`, degrees.
    pub delta: f64,
    pub kv: f64,
    /// Static active thrust `P_A`, kN/m.
    pub static_thrust: f64,
    /// `k_h,lím = tan φ·(1 − k_v)`.
    pub kh_limit: f64,
    pub rows: Vec<SeismicRow>,
    /// Columns that come from the document.
    pub methods: Vec<SeismicMethod>,
}

/// Sweep over the `k_h` values. `height` in m, `gamma` in kN/m³, angles in degrees.
pub fn sweep(
    height: f64,
    gamma: f64,
    phi_deg: f64,
    delta_deg: f64,
    kh: &[f64],
    kv: f64,
) -> SeismicTable {
    let _ = (height, gamma, phi_deg, delta_deg, kh, kv);
    todo!("MB2-E2")
}
