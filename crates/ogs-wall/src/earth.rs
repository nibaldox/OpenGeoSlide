//! Earth pressure coefficients of Part 2 (contract MB P2.2: EM-1 to EM-6).
//!
//! `rankine_ka` and `rankine_kp` are re-exported from `pressure` (EM-1), so both parts share one implementation.

pub use crate::pressure::{rankine_ka, rankine_kp};

/// Coulomb active coefficient (EM-2) for a vertical wall and a horizontal backfill; `φ` and `δ` in degrees.
pub fn coulomb_ka(phi_deg: f64, delta_deg: f64) -> f64 {
    let (phi, delta) = (phi_deg.to_radians(), delta_deg.to_radians());
    let root = ((phi + delta).sin() * phi.sin() / delta.cos()).sqrt();
    phi.cos().powi(2) / (delta.cos() * (1.0 + root).powi(2))
}

/// Coulomb passive coefficient (EM-3), the same expression with `1 − √(…)`; `φ` and `δ` in degrees.
pub fn coulomb_kp(phi_deg: f64, delta_deg: f64) -> f64 {
    let (phi, delta) = (phi_deg.to_radians(), delta_deg.to_radians());
    let root = ((phi + delta).sin() * phi.sin() / delta.cos()).sqrt();
    phi.cos().powi(2) / (delta.cos() * (1.0 - root).powi(2))
}

/// Mononobe-Okabe active coefficient `K_AE` (EM-4); `None` when `φ < ψ` (no solution).
/// `φ` in degrees, `kh` and `kv` the seismic coefficients.
pub fn mononobe_okabe_kae(phi_deg: f64, delta_deg: f64, kh: f64, kv: f64) -> Option<f64> {
    let (phi, delta) = (phi_deg.to_radians(), delta_deg.to_radians());
    let psi = (kh / (1.0 - kv)).atan();
    if phi < psi {
        return None;
    }
    let root = ((phi + delta).sin() * (phi - psi).sin() / (delta + psi).cos()).sqrt();
    Some((phi - psi).cos().powi(2) / (psi.cos() * (delta + psi).cos() * (1.0 + root).powi(2)))
}

/// Seed and Whitman increment coefficient `ΔK_AE = 0,75·k_h` (EM-6).
pub fn seed_whitman_delta_kae(kh: f64) -> f64 {
    0.75 * kh
}
