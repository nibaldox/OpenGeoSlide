//! The continuous beam of `anchored_wall` (contract MB3 §C and MB3-E3; D-MB3-5): the moment of design.
//!
//! The wall is a beam of constant `EI` with rigid supports at every row and at the seal, and a cantilever over the first
//! row. The reactions come from Euler-Bernoulli elements of Hermite with a consistent load (3-point Gauss): in one
//! dimension the nodal values are exact for any load, so one node per support is enough. The profile of the moment `M(z)`
//! is then taken by statics from those reactions, and its extremes are found exactly: at the breaks of the diagram, at the
//! supports and at the zeros of the shear of each span (a quadratic).
//!
//! It is `continuous_beam()` and `moment_profile()` of `verification/wall/prototypes/mb3_proto.py`. The design loads of
//! the anchors stay the tributary ones (D-MB3-5); the reactions of this beam are reported as a contrast, and the moment of
//! design is its `m_max`. The hinge reactions go through the same profile for `m_max_hinge`.
//!
//! Signs: `M` is positive when the load above the section acts toward the excavation (a cantilever moment over the
//! first row is positive). Forces in kN per metre of wall, moments in kN·m/m.

use crate::anchored::diagram::Diagram;
use serde::Serialize;

/// Slack of the comparison of a depth with a support, m (the same as the prototype).
const SUPPORT: f64 = 1e-12;
/// A reaction below `−UPLIFT` kN/m is a support that lifts (the same as the prototype).
const UPLIFT: f64 = 1e-9;

/// Nodes of the 3-point Gauss rule on `[−1, 1]`: `(ξ, w)`.
fn gauss3() -> [(f64, f64); 3] {
    [
        (-(0.6_f64).sqrt(), 5.0 / 9.0),
        (0.0, 8.0 / 9.0),
        ((0.6_f64).sqrt(), 5.0 / 9.0),
    ]
}

/// Gaussian elimination with partial pivoting (dense and small systems, as the prototype's `_solve`).
fn solve(a: &mut [Vec<f64>], b: &mut [f64]) -> Vec<f64> {
    let n = b.len();
    for c in 0..n {
        let mut piv = c;
        for r in c + 1..n {
            if a[r][c].abs() > a[piv][c].abs() {
                piv = r;
            }
        }
        a.swap(c, piv);
        b.swap(c, piv);
        let pivot_row = a[c].clone();
        let pivot_rhs = b[c];
        for r in c + 1..n {
            let f = a[r][c] / pivot_row[c];
            if f != 0.0 {
                for (x, pv) in a[r][c..].iter_mut().zip(&pivot_row[c..]) {
                    *x -= f * pv;
                }
                b[r] -= f * pivot_rhs;
            }
        }
    }
    let mut x = vec![0.0; n];
    for r in (0..n).rev() {
        let tail: f64 = (r + 1..n).map(|k| a[r][k] * x[k]).sum();
        x[r] = (b[r] - tail) / a[r][r];
    }
    x
}

/// The reactions `[T₁, …, T_N, R]` (positive: the support pushes against the load) of the beam with rigid supports at
/// the rows `rows` (increasing, all inside `(0, h)`) and at the seal `h`, under the pressure `p`.
pub fn continuous_beam(p: &Diagram, h: f64, rows: &[f64]) -> Vec<f64> {
    // One node per support plus the free top: nodes `[0, z₁, …, z_N, H]`; the supports are every node but the first.
    let mut nodes = vec![0.0];
    nodes.extend_from_slice(rows);
    nodes.push(h);
    let nn = nodes.len();
    let mut k_glob = vec![vec![0.0; 2 * nn]; 2 * nn];
    let mut f_glob = vec![0.0; 2 * nn];
    for e in 0..nn - 1 {
        let (x0, x1) = (nodes[e], nodes[e + 1]);
        let l = x1 - x0;
        let ke = [
            [12.0, 6.0 * l, -12.0, 6.0 * l],
            [6.0 * l, 4.0 * l * l, -6.0 * l, 2.0 * l * l],
            [-12.0, -6.0 * l, 12.0, -6.0 * l],
            [6.0 * l, 2.0 * l * l, -6.0 * l, 4.0 * l * l],
        ];
        let mut fe = [0.0; 4];
        for [u, pu, v, pv] in p.clipped(x0, x1) {
            for (xg, wg) in gauss3() {
                let zz = 0.5 * (v - u) * xg + 0.5 * (v + u);
                let load = pu + (pv - pu) * (zz - u) / (v - u);
                let t = (zz - x0) / l;
                let shape = [
                    1.0 - 3.0 * t * t + 2.0 * t.powi(3),
                    l * (t - 2.0 * t * t + t.powi(3)),
                    3.0 * t * t - 2.0 * t.powi(3),
                    l * (-t * t + t.powi(3)),
                ];
                for i in 0..4 {
                    fe[i] += 0.5 * (v - u) * wg * load * shape[i];
                }
            }
        }
        let idx = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3];
        for i in 0..4 {
            f_glob[idx[i]] += fe[i];
            for j in 0..4 {
                k_glob[idx[i]][idx[j]] += ke[i][j] / l.powi(3);
            }
        }
    }
    // The deflection of every support node is 0 (the nodes `1..nn`); the free dofs are `w₀` and every rotation.
    let free: Vec<usize> = (0..2 * nn).filter(|d| !(d % 2 == 0 && *d >= 2)).collect();
    let mut a: Vec<Vec<f64>> = free
        .iter()
        .map(|&i| free.iter().map(|&j| k_glob[i][j]).collect())
        .collect();
    let mut b: Vec<f64> = free.iter().map(|&i| f_glob[i]).collect();
    let sol = solve(&mut a, &mut b);
    let mut u = vec![0.0; 2 * nn];
    for (d, v) in free.iter().zip(sol) {
        u[*d] = v;
    }
    (1..nn)
        .map(|i| {
            let ku: f64 = (0..2 * nn).map(|j| k_glob[2 * i][j] * u[j]).sum();
            -(ku - f_glob[2 * i])
        })
        .collect()
}

/// The extremes of the moment and the largest shear of a beam with given reactions.
#[derive(Debug, Clone, PartialEq)]
pub struct Profile {
    /// `max |M|`.
    pub max_abs: f64,
    /// The depth where `|M|` is largest (the shallowest if it ties).
    pub z_at_max: f64,
    /// The largest `M` (the greatest of the candidates, which include `M(0) = 0`).
    pub max_pos: f64,
    /// The smallest `M`.
    pub max_neg: f64,
    /// `M` at each support `[z₁, …, z_N, H]`.
    pub at_supports: Vec<f64>,
    /// `max |V|`, at one side or the other of a support (MB3-E3): with `p ≥ 0`, `V` grows between supports.
    pub shear_max: f64,
}

/// The profile `M(z)` by statics from the reactions `[T₁, …, T_N, R]` at the supports `[z₁, …, z_N, H]`.
pub fn moment_profile(p: &Diagram, h: f64, rows: &[f64], reactions: &[f64]) -> Profile {
    let mut sup: Vec<(f64, f64)> = rows
        .iter()
        .copied()
        .zip(reactions.iter().copied())
        .collect();
    sup.push((h, reactions[rows.len()]));

    // V(z⁺) with the supports at or above `z`.
    let shear_after = |z: f64| -> f64 {
        p.integral(0.0, z)
            - sup
                .iter()
                .filter(|(zk, _)| *zk <= z + SUPPORT)
                .map(|(_, r)| r)
                .sum::<f64>()
    };
    let moment = |z: f64| -> f64 {
        p.moment_about(0.0, z, z)
            - sup
                .iter()
                .filter(|(zk, _)| *zk <= z + SUPPORT)
                .map(|(zk, r)| r * (z - zk))
                .sum::<f64>()
    };

    let mut cuts: Vec<f64> = p.breaks();
    cuts.push(0.0);
    cuts.push(h);
    cuts.extend(sup.iter().map(|(zk, _)| *zk));
    cuts.sort_by(f64::total_cmp);
    cuts.dedup();
    let mut cand = cuts.clone();
    for w in cuts.windows(2) {
        let (a, b) = (w[0], w[1]);
        let (pa, pb) = p.interval(a, b);
        let v0 = shear_after(a);
        let length = b - a;
        // V(a + t) = v0 + pa·t + (pb − pa)/(2L)·t²
        let qa = 0.5 * (pb - pa) / length;
        let qb = pa;
        let mut roots: Vec<f64> = Vec::new();
        if qa.abs() < 1e-14 {
            if qb.abs() > 1e-14 {
                roots.push(-v0 / qb);
            }
        } else {
            let disc = qb * qb - 4.0 * qa * v0;
            if disc >= 0.0 {
                let sq = disc.sqrt();
                roots.push((-qb + sq) / (2.0 * qa));
                roots.push((-qb - sq) / (2.0 * qa));
            }
        }
        cand.extend(
            roots
                .into_iter()
                .filter(|t| *t > 0.0 && *t < length)
                .map(|t| a + t),
        );
    }
    let vals: Vec<(f64, f64)> = cand.iter().map(|&z| (moment(z), z)).collect();
    // The first of a tie, as Python's `max`.
    let mut best = vals[0];
    for v in &vals[1..] {
        if v.0.abs() > best.0.abs() {
            best = *v;
        }
    }
    let max_pos = vals.iter().map(|v| v.0).fold(f64::NEG_INFINITY, f64::max);
    let max_neg = vals.iter().map(|v| v.0).fold(f64::INFINITY, f64::min);

    // Largest shear: V(z_k⁻) = ∫₀^z_k p − Σ_{z_j < z_k} R_j and V(z_k⁺) = V(z_k⁻) − R_k.
    let mut shear_max = 0.0_f64;
    for (zk, rk) in &sup {
        let above: f64 = sup
            .iter()
            .filter(|(zj, _)| *zj < zk - SUPPORT)
            .map(|(_, r)| r)
            .sum();
        let before = p.integral(0.0, *zk) - above;
        shear_max = shear_max.max(before.abs()).max((before - rk).abs());
    }
    Profile {
        max_abs: best.0.abs(),
        z_at_max: best.1,
        max_pos,
        max_neg,
        at_supports: sup.iter().map(|(zk, _)| moment(*zk)).collect(),
        shear_max,
    }
}

/// The beam of a wall: the reactions and the extremes of its profile (`wall.beam` of the report).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Beam {
    /// `[T₁, …, T_N, R]`, kN/m.
    pub reactions: Vec<f64>,
    /// Whether some support lifts (a reaction below `−1e-9`).
    pub uplift: bool,
    /// `max |M|`, kN·m/m: the moment of design.
    pub m_max: f64,
    /// Depth of `m_max`, m.
    pub z_m_max: f64,
    /// `M` at each support `[z₁, …, z_N, H]`.
    pub m_support: Vec<f64>,
    /// `ΣR`, kN/m.
    pub sum_reactions: f64,
    /// `max |V|`, kN/m.
    pub shear_max: f64,
}

/// Solves the beam and its profile.
pub fn analyze(p: &Diagram, h: f64, rows: &[f64]) -> Beam {
    let reactions = continuous_beam(p, h, rows);
    let profile = moment_profile(p, h, rows, &reactions);
    Beam {
        uplift: reactions.iter().any(|r| *r < -UPLIFT),
        sum_reactions: reactions.iter().sum(),
        m_max: profile.max_abs,
        z_m_max: profile.z_at_max,
        m_support: profile.at_supports,
        shear_max: profile.shear_max,
        reactions,
    }
}

// --- Moments of contrast (MB3-E3) -------------------------------------------------------------------------------------

/// `∫ p·(x₀ − z) dz` over `[from, to]`, kN·m/m: the moment of the pressure there about the depth `about`. Positive when
/// the pressure acts above `about`. The cantilever over the first row is `cantilever_moment(p, 0, z₁, z₁)`; the one
/// under the last row, `cantilever_moment(p, z_N, z_b, z_N)` (negative: the load acts below).
pub fn cantilever_moment(p: &Diagram, from: f64, to: f64, about: f64) -> f64 {
    p.moment_about(from, to, about)
}

/// `M₁`: the cantilever moment of the pressure above the first row about it (the moment of the wall at that support).
pub fn m1_cantilever(p: &Diagram, z1: f64) -> f64 {
    cantilever_moment(p, 0.0, z1, z1)
}

/// The spans between supports `[z₁, …, z_N, H]`: the first row to the second, …, the last row to the seal. The cantilever
/// above the first row is not a span.
pub fn spans(rows: &[f64], h: f64) -> Vec<f64> {
    rows.iter()
        .zip(rows[1..].iter().chain([&h]))
        .map(|(a, b)| b - a)
        .collect()
}

/// `p·l²/10` with the longest span (FHWA fig. 24 and the tributary areas of GEC 4 §5.3.3): the moment between rows of
/// the tributary method. `p_env` is the ordinate of the envelope plus the largest `K·q` above the seal.
pub fn pl2_10(p_env: f64, spans: &[f64]) -> f64 {
    let longest = spans.iter().copied().fold(0.0_f64, f64::max);
    p_env * longest * longest / 10.0
}

/// The moments of the wall (`wall.moments` of the report), kN·m/m.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Moments {
    /// The cantilever over the first row.
    pub m1_cantilever: f64,
    /// `p_env·l²/10` with the longest span.
    pub pl2_10_envelope: f64,
    /// The largest `|M|` of the hinge method.
    pub m_max_hinge: f64,
    /// Its depth, m.
    pub z_m_max_hinge: f64,
    /// The largest `|M|` of the continuous beam: the moment of design.
    pub m_max_beam: f64,
}

/// The moments of contrast of a wall. `p_env` is `p_e + p_s`: the ordinate of the trapezoid plus the largest `K·q` of the
/// strata above the seal (MB3-E3). The hinge reactions come from `loads::hinge`.
pub fn moments(
    p: &Diagram,
    h: f64,
    rows: &[f64],
    p_env: f64,
    hinge: &crate::anchored::loads::Hinge,
    beam: &Beam,
) -> Moments {
    let mut reactions = hinge.anchors.clone();
    reactions.push(hinge.seal);
    let hinge_profile = moment_profile(p, h, rows, &reactions);
    Moments {
        m1_cantilever: m1_cantilever(p, rows[0]),
        pl2_10_envelope: pl2_10(p_env, &spans(rows, h)),
        m_max_hinge: hinge_profile.max_abs,
        z_m_max_hinge: hinge_profile.z_at_max,
        m_max_beam: beam.m_max,
    }
}
