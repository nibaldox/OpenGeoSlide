//! Cantilever sheet pile of Part 2 (contract MB P2.4, TV-1 to TV-9).
//!
//! Rankine, sand without cohesion, one water level on both sides between the crest and the excavation floor, or
//! without water (D13). `total_length` and `embedment_adopted` are not here: the report assembles them.

use serde::Serialize;

use crate::pressure::{rankine_ka, rankine_kp};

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
    let gamma = input.gamma;
    let gp = input.gamma_submerged;
    let l1 = input.l1;
    let l2 = input.l2;
    let retained = l1 + l2;

    // TV-1: K_A, K_Pd = K_P / FS_p and k = γ′(K_Pd − K_A).
    let ka = rankine_ka(input.phi_deg);
    let kp = rankine_kp(input.phi_deg) / input.fs_passive;
    let k = gp * (kp - ka);

    // TV-2 and TV-3: σ′₁, σ′₂ and L₃, the depth below the excavation floor of the point of null net pressure.
    let s1 = ka * gamma * l1;
    let s2 = ka * (gamma * l1 + gp * l2);
    let l3 = s2 / k;

    // TV-4: the four areas of the diagram down to L₃, with the arm of each one from the point of null pressure.
    let areas = [
        (0.5 * s1 * l1, l3 + l2 + l1 / 3.0),
        (s1 * l2, l3 + l2 / 2.0),
        (0.5 * (s2 - s1) * l2, l3 + l2 / 3.0),
        (0.5 * s2 * l3, 2.0 * l3 / 3.0),
    ];
    let p: f64 = areas.iter().map(|(a, _)| a).sum();
    let zbar = areas.iter().map(|(a, x)| a * x).sum::<f64>() / p;

    // TV-5: σ′₅ at the point of null pressure.
    let s5 = (gamma * l1 + gp * l2) * kp + gp * l3 * (kp - ka);

    // TV-6: the quartic in L₄, its coefficients and its positive root by bisection (200 steps, `hi` doubled from 1
    // until the polynomial is not negative).
    let a1 = s5 / k;
    let a2 = 8.0 * p / k;
    let a3 = 6.0 * p * (2.0 * zbar * k + s5) / (k * k);
    let a4 = p * (6.0 * zbar * s5 + 4.0 * p) / (k * k);
    let quartic = |x: f64| x.powi(4) + a1 * x.powi(3) - a2 * x.powi(2) - a3 * x - a4;
    let (mut lo, mut hi) = (0.0_f64, 1.0_f64);
    while quartic(hi) < 0.0 {
        hi *= 2.0;
    }
    for _ in 0..200 {
        let mid = (lo + hi) / 2.0;
        if quartic(mid) < 0.0 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let l4 = (lo + hi) / 2.0;
    let d = l3 + l4;

    // TV-7: σ′₃ and σ′₄ at the toe and L₅, the height of the triangle at the bottom of the net pressure.
    let s3 = k * l4;
    let s4 = s5 + k * l4;
    let l5 = (s3 * l4 - 2.0 * p) / (s3 + s4);

    // TV-8: z′ and M_máx, at `L₁ + L₂ + L₃ + z′` from the crest.
    let zp = (2.0 * p / k).sqrt();
    let max_moment = p * (zbar + zp) - k * zp.powi(3) / 6.0;
    let z_max = retained + l3 + zp;

    // TV-9: the net pressure (active minus design passive) by linear pieces. Its kinks are the water level, the
    // excavation floor, the point of null pressure and the start of the bottom piece; between two kinks it is linear.
    let total = retained + d;
    let bottom_break = total - l5;
    let net = |z: f64| -> f64 {
        if z <= l1 {
            ka * gamma * z
        } else if z <= retained {
            ka * (gamma * l1 + gp * (z - l1))
        } else {
            let y = z - retained;
            if y <= d - l5 {
                s2 - k * y
            } else {
                let top = s2 - k * (d - l5);
                top + (s4 - top) * (y - (d - l5)) / l5
            }
        }
    };
    let kinks = [l1, retained, retained + l3, bottom_break];
    let nodes_total = nodes(total, &kinks);
    let nodes_max = nodes(z_max, &kinks);
    let residuals = Residuals {
        force: trapezoid(&net, &nodes_total),
        moment_at_toe: arm_integral(&net, &nodes_total, total),
        shear_at_max_moment: trapezoid(&net, &nodes_max),
        max_moment_integrated: arm_integral(&net, &nodes_max, z_max) - max_moment,
    };

    SheetPileResult {
        ka,
        kp_design: kp,
        gamma_submerged: gp,
        l1,
        l2,
        sigma1: s1,
        sigma2: s2,
        l3,
        p,
        zbar,
        sigma5: s5,
        a1,
        a2,
        a3,
        a4,
        l4,
        embedment: d,
        sigma3: s3,
        sigma4: s4,
        l5,
        z_prime: zp,
        max_moment,
        max_moment_depth: z_max,
        diagram: [
            [0.0, 0.0],
            [l1, s1],
            [retained, s2],
            [retained + l3, 0.0],
            [bottom_break, -s3 * (d - l5 - l3) / l4],
            [total, s4],
        ],
        residuals,
    }
}

/// MB-E16 point 3: a solution is a result only if the residuals of TV-9 are within their tolerances (`1e-9·P` for the
/// forces, `1e-9·P·(H + D)` for the moment at the toe, `1e-9·M_máx` for the integrated maximum moment) and the geometry is
/// in order (`L₃ ≥ 0`, `L₅ ≤ L₄`, nodes of the diagram at increasing depth). `Err` is the message of the report's error.
/// A `NaN` is not caught here: the report's finite check does it.
pub fn check(result: &SheetPileResult) -> Result<(), String> {
    let r = &result.residuals;
    let p = result.p.abs();
    let total = result.l1 + result.l2 + result.embedment;
    let tol_force = 1e-9 * p;
    let tol_moment = 1e-9 * p * total;
    let tol_max = 1e-9 * result.max_moment.abs();
    if r.force.abs() > tol_force {
        return Err(format!(
            "el equilibrio de la tablestaca no cierra: el residuo de la fuerza es {} kN/m, frente a 1e-9·P = {}; revise los datos del documento",
            r.force, tol_force
        ));
    }
    if r.shear_at_max_moment.abs() > tol_force {
        return Err(format!(
            "el equilibrio de la tablestaca no cierra: el residuo del corte en M_máx es {} kN/m, frente a 1e-9·P = {}; revise los datos del documento",
            r.shear_at_max_moment, tol_force
        ));
    }
    if r.moment_at_toe.abs() > tol_moment {
        return Err(format!(
            "el equilibrio de la tablestaca no cierra: el residuo del momento al pie es {} kN·m/m, frente a 1e-9·P·(H + D) = {}; revise los datos del documento",
            r.moment_at_toe, tol_moment
        ));
    }
    if r.max_moment_integrated.abs() > tol_max {
        return Err(format!(
            "el M_máx integrado difiere de la forma cerrada en {} kN·m/m, frente a 1e-9·M_máx = {}; revise los datos del documento",
            r.max_moment_integrated, tol_max
        ));
    }
    if result.l3 < 0.0 {
        return Err(format!(
            "la geometría de la tablestaca no es consistente: L₃ = {} m es negativo",
            result.l3
        ));
    }
    if result.l5 > result.l4 {
        return Err(format!(
            "la geometría de la tablestaca no es consistente: L₅ = {} m supera L₄ = {} m",
            result.l5, result.l4
        ));
    }
    for (i, pair) in result.diagram.windows(2).enumerate() {
        if pair[1][0] < pair[0][0] {
            return Err(format!(
                "la geometría de la tablestaca no es consistente: los nodos del diagrama no están en profundidad creciente (nodo {} a {} m tras {} m)",
                i + 2,
                pair[1][0],
                pair[0][0]
            ));
        }
    }
    Ok(())
}

/// The points `0`, the kinks of the net pressure that lie strictly inside `(0, end)`, and `end`, in order and
/// without repetitions. Between two consecutive points the net pressure is linear.
fn nodes(end: f64, kinks: &[f64]) -> Vec<f64> {
    let mut xs: Vec<f64> = std::iter::once(0.0)
        .chain(kinks.iter().copied().filter(|x| *x > 0.0 && *x < end))
        .chain(std::iter::once(end))
        .collect();
    xs.sort_by(f64::total_cmp);
    xs.dedup();
    xs
}

/// `∫ f dz` of a piecewise linear `f` over the points `xs`: the trapezoid of each linear piece, which is exact.
fn trapezoid<F: Fn(f64) -> f64>(f: &F, xs: &[f64]) -> f64 {
    xs.windows(2)
        .map(|w| (w[1] - w[0]) * (f(w[0]) + f(w[1])) / 2.0)
        .sum()
}

/// `∫ f(z)·(c − z) dz` of a piecewise linear `f` over the points `xs`. On each linear piece the integrand is a
/// product of two linear functions, whose integral is the closed form `(h/6)(2f_a g_a + f_a g_b + f_b g_a + 2f_b g_b)`.
fn arm_integral<F: Fn(f64) -> f64>(f: &F, xs: &[f64], c: f64) -> f64 {
    xs.windows(2)
        .map(|w| {
            let (u, v) = (w[0], w[1]);
            let (fu, fv) = (f(u), f(v));
            let (gu, gv) = (c - u, c - v);
            (v - u) / 6.0 * (2.0 * fu * gu + fu * gv + fv * gu + 2.0 * fv * gv)
        })
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A solvable input: a water level at 2 m under a crest of 5 m, `φ′` = 30° and `FS_p` = 2 (MB-E16 point 3).
    fn input() -> SheetPileInput {
        SheetPileInput {
            l1: 2.0,
            l2: 3.0,
            gamma: 15.9,
            gamma_submerged: 9.52,
            phi_deg: 30.0,
            fs_passive: 2.0,
        }
    }

    #[test]
    fn check_accepts_a_solution_of_the_domain() {
        let result = solve(&input());
        assert_eq!(check(&result), Ok(()));
    }

    #[test]
    fn check_rejects_a_force_residual_above_1e_minus_9_p() {
        let mut result = solve(&input());
        result.residuals.force = 1e-6;
        let message = check(&result).expect_err("la fuerza residual supera 1e-9·P");
        assert!(message.contains("fuerza"), "mensaje: {message}");
    }

    #[test]
    fn check_rejects_a_moment_residual_above_1e_minus_9_p_times_h_plus_d() {
        let mut result = solve(&input());
        result.residuals.moment_at_toe = 1e-3;
        let message = check(&result).expect_err("el momento residual supera 1e-9·P·(H+D)");
        assert!(message.contains("momento"), "mensaje: {message}");
    }

    #[test]
    fn check_rejects_a_max_moment_not_integrated_to_1e_minus_9() {
        let mut result = solve(&input());
        result.residuals.max_moment_integrated = 1e-3;
        let message = check(&result).expect_err("M_máx integrado lejos de su forma cerrada");
        assert!(message.contains("M_máx"), "mensaje: {message}");
    }

    #[test]
    fn check_rejects_l5_above_l4() {
        let mut result = solve(&input());
        result.l5 = result.l4 + 1.0;
        let message = check(&result).expect_err("L₅ no puede superar L₄");
        assert!(message.contains("L₅"), "mensaje: {message}");
    }

    #[test]
    fn check_rejects_nodes_of_the_diagram_out_of_depth_order() {
        let mut result = solve(&input());
        result.diagram[2][0] = result.diagram[1][0] - 1.0;
        let message = check(&result).expect_err("los nodos deben estar en profundidad creciente");
        assert!(message.contains("diagrama"), "mensaje: {message}");
    }
}
