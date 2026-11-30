//! Cantilever sheet pile of Part 2 (contract MB P2.4, TV-1 to TV-9). Sketch: S1 and S2 fill it in.
//!
//! Rankine, sand without cohesion, one water level on both sides between the crest and the excavation floor, or
//! without water (D13). `total_length` and `embedment_adopted` are not here: the report assembles them.

use serde::Serialize;

/// Input of the solver. Lengths in m, unit weights in kN/m³, the angle in degrees.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SheetPileInput {
    /// `L₁`, m: depth of the water level below the crest (the dry part of the retained soil). Without water, the
    /// retained height.
    pub l1: f64,
    /// `L₂`, m: the submerged part of the retained height, from the water level to the excavation floor; 0
    /// without water.
    pub l2: f64,
    /// `γ`, kN/m³.
    pub gamma: f64,
    /// `γ′ = γ_sat − γ_w` with water, or `γ` without water.
    pub gamma_submerged: f64,
    /// `φ′`, degrees.
    pub phi_deg: f64,
    /// `FS_p`, factor of safety of the passive thrust (`≥ 1`).
    pub fs_passive: f64,
}

/// Residuals of the net pressure (TV-9): forces, moments and the integrated `M_máx`.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Residuals {
    /// Residual of the force, kN/m (TV-9, `≤ 1e-9·P`).
    pub force: f64,
    /// Residual of the moment at the toe, kN·m/m (TV-9, `≤ 1e-9·P·(H + D)`).
    pub moment_at_toe: f64,
    /// Residual of the shear at the depth of `M_máx`, kN/m (TV-9).
    pub shear_at_max_moment: f64,
    /// Integrated `M_máx` minus the closed-form one, kN·m/m (TV-9, `≤ 1e-9`).
    pub max_moment_integrated: f64,
}

/// Result of the solver: the fields of the `sheet_pile` block of §P2.6, minus `embedment_adopted` and
/// `total_length`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SheetPileResult {
    /// `K_A` (Rankine).
    pub ka: f64,
    /// `K_Pd = K_P / FS_p`.
    pub kp_design: f64,
    pub gamma_submerged: f64,
    pub l1: f64,
    pub l2: f64,
    /// `σ′₁`, kPa.
    pub sigma1: f64,
    /// `σ′₂`, kPa.
    pub sigma2: f64,
    /// `L₃`, m.
    pub l3: f64,
    /// `P`, kN/m.
    pub p: f64,
    /// `z̄`, m.
    pub zbar: f64,
    /// `σ′₅`, kPa.
    pub sigma5: f64,
    /// Coefficients of the quartic of TV-6.
    pub a1: f64,
    pub a2: f64,
    pub a3: f64,
    pub a4: f64,
    /// `L₄`, m.
    pub l4: f64,
    /// `D = L₃ + L₄`, m (before the increment of the design).
    pub embedment: f64,
    /// `σ′₃`, kPa.
    pub sigma3: f64,
    /// `σ′₄`, kPa.
    pub sigma4: f64,
    /// `L₅`, m.
    pub l5: f64,
    /// `z′`, m.
    pub z_prime: f64,
    /// `M_máx`, kN·m/m.
    pub max_moment: f64,
    /// Depth of `M_máx` from the crest, m.
    pub max_moment_depth: f64,
    /// Six points `[z, p]` of the net pressure, positive towards the excavation.
    pub diagram: [[f64; 2]; 6],
    pub residuals: Residuals,
}

/// Solves TV-1 to TV-9 for one input.
pub fn solve(input: &SheetPileInput) -> SheetPileResult {
    let _ = input;
    todo!("MB2-S1")
}
