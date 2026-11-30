//! Seismic sweep of Part 2 (contract MB P2.2 EM-5 and P2.6, `seismic` block).
//!
//! One row per `k_h` of the grid; the Mononobe-Okabe fields (`kae` to `overturning_moment`) are `null` in a row
//! without solution (`status` `no_solution`). `psi` and the Seed and Whitman field are always reported, as the
//! oracle does (`oraculo_t1.py`).

use serde::Serialize;

use crate::earth::{coulomb_ka, mononobe_okabe_kae, seed_whitman_delta_kae};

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
    /// Height of the resultant of `ΔP_AE` above the base, m; `null` when it is outside `(0, H]` (MB-E16 point 5).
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
    let static_thrust = 0.5 * coulomb_ka(phi_deg, delta_deg) * gamma * height * height;
    let rows = kh
        .iter()
        .map(|&kh| sweep_row(height, gamma, phi_deg, delta_deg, kh, kv, static_thrust))
        .collect();
    SeismicTable {
        height,
        delta: delta_deg,
        kv,
        static_thrust,
        kh_limit: phi_deg.to_radians().tan() * (1.0 - kv),
        rows,
        methods: vec![SeismicMethod::MononobeOkabe, SeismicMethod::SeedWhitman],
    }
}

/// One `k_h` of the sweep (EM-4 to EM-6). The Mononobe-Okabe columns are `None` when `φ < ψ`; `ψ` and the Seed and
/// Whitman increment are always reported.
fn sweep_row(
    height: f64,
    gamma: f64,
    phi_deg: f64,
    delta_deg: f64,
    kh: f64,
    kv: f64,
    static_thrust: f64,
) -> SeismicRow {
    let psi = (kh / (1.0 - kv)).atan().to_degrees();
    let delta_pae_seed_whitman = 0.5 * gamma * height * height * seed_whitman_delta_kae(kh);
    match mononobe_okabe_kae(phi_deg, delta_deg, kh, kv) {
        None => SeismicRow {
            kh,
            psi: Some(psi),
            kae: None,
            pae: None,
            delta_pae: None,
            delta_pae_horizontal: None,
            delta_pae_seed_whitman,
            resultant_height: None,
            overturning_moment: None,
            status: SeismicStatus::NoSolution,
        },
        Some(kae) => {
            let pae = 0.5 * kae * gamma * height * height * (1.0 - kv);
            let delta_pae = pae - static_thrust;
            let cos_delta = delta_deg.to_radians().cos();
            // Height of the resultant of ΔP_AE above the base: (P_A·H/3 + ΔP_AE·0,6H)/P_AE (EM-5).
            let resultant_height = (static_thrust * height / 3.0 + delta_pae * 0.6 * height) / pae;
            // MB-E16 point 5: a resultant outside (0, H] is not a height of the wall, so the row reports `null` for the
            // height and the moment (the row keeps its solution). A non-finite value stays, so the finite check sees it.
            let outside = resultant_height.is_finite()
                && !(resultant_height > 0.0 && resultant_height <= height);
            let (resultant_height, overturning_moment) = if outside {
                (None, None)
            } else {
                (
                    Some(resultant_height),
                    Some(pae * cos_delta * resultant_height),
                )
            };
            SeismicRow {
                kh,
                psi: Some(psi),
                kae: Some(kae),
                pae: Some(pae),
                delta_pae: Some(delta_pae),
                delta_pae_horizontal: Some(delta_pae * cos_delta),
                delta_pae_seed_whitman,
                resultant_height,
                overturning_moment,
                status: SeismicStatus::Ok,
            }
        }
    }
}
