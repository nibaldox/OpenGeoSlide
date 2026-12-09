//! MB3-C, step 1: the continuous beam of `anchored_wall` (contract MB3 §C, MB3-E3), `anchored::beam`.
//!
//! The beam has rigid supports at every row and at the seal, a cantilever over the first row, and Hermite elements with
//! a consistent load (3-point Gauss), one node per support. The profile of the moment is exact: its extremes are taken
//! at the breaks of the diagram, at the supports and at the zeros of the shear of each span.
//!
//! Oracles of this file (all independent of the code under test):
//! - closed-form statics (a determinate beam);
//! - the equilibrium `ΣR = ∫p` and `ΣM = 0`, at 1e-9;
//! - the reactions by a double integration written here (the method of the forces: `w = 0` at every support with the
//!   deflection integrated twice), which is another formulation than the Hermite elements;
//! - the extremes of `M` and `|V|` against a fine grid of 20 000 points.

use ogs_wall::anchored::beam::{self, Beam};
use ogs_wall::anchored::diagram::Diagram;

fn diagram(pieces: &[[f64; 4]]) -> Diagram {
    Diagram::new(pieces.iter().copied())
}

/// A diagram with steps and slopes, like the total of a layered wall with water: 4 pieces.
fn layered() -> (Diagram, f64, Vec<f64>) {
    let p = diagram(&[
        [0.0, 0.0, 1.4, 38.0],
        [1.4, 38.0, 3.5, 52.5],
        [3.5, 61.0, 6.0, 83.0],
        [6.0, 83.0, 8.5, 97.0],
    ]);
    (p, 8.5, vec![1.8, 4.2, 6.3])
}

/// A second diagram, with one row and a surcharge-like rectangle.
fn single_row() -> (Diagram, f64, Vec<f64>) {
    let p = diagram(&[[0.0, 20.0, 2.0, 55.0], [2.0, 70.0, 7.0, 70.0]]);
    (p, 7.0, vec![2.5])
}

fn near(a: f64, b: f64, tol: f64) -> bool {
    (a - b).abs() <= tol * b.abs().max(1.0)
}

#[test]
fn a_tie_of_the_absolute_moment_takes_the_shallowest_depth() {
    // MB3-E4 (lens C, H-C-07): with p = 0 and reactions [5, −10, 0] on the supports [2, 4, 8], M(4) = −10 and
    // M(8) = +10, so |M| ties at z = 4 and z = 8; `z_at_max` is the shallowest, as Python's `max` in the prototype.
    let p = diagram(&[[0.0, 0.0, 8.0, 0.0]]);
    let prof = beam::moment_profile(&p, 8.0, &[2.0, 4.0], &[5.0, -10.0, 0.0]);
    assert!(
        (prof.at_supports[1] + 10.0).abs() < 1e-12,
        "{:?}",
        prof.at_supports
    );
    assert!(
        (prof.at_supports[2] - 10.0).abs() < 1e-12,
        "{:?}",
        prof.at_supports
    );
    assert!((prof.max_abs - 10.0).abs() < 1e-12);
    assert_eq!(
        prof.z_at_max, 4.0,
        "el empate se resuelve por el más somero"
    );
}

#[test]
fn a_determinate_beam_gives_the_statics() {
    // p = 10 on 6 m, supports at z = 2 and z = 6: ΣM about z = 6 gives R₁ = 10·6·3/4 = 45 and R₂ = 15.
    let p = diagram(&[[0.0, 10.0, 6.0, 10.0]]);
    let r = beam::continuous_beam(&p, 6.0, &[2.0]);
    assert!(near(r[0], 45.0, 1e-12) && near(r[1], 15.0, 1e-12), "{r:?}");
    let b = beam::analyze(&p, 6.0, &[2.0]);
    // The cantilever moment at the first support is p·2²/2 = 20 (positive: the load acts above the support).
    assert!(near(b.m_support[0], 20.0, 1e-12), "{:?}", b.m_support);
    assert!(b.m_support[1].abs() < 1e-12, "M(H) = 0: {:?}", b.m_support);
    // The largest |M| is that one: the span moment is −11,25 at z = 4,5 (V = 0 there).
    assert!(near(b.m_max, 20.0, 1e-12) && near(b.z_m_max, 2.0, 1e-12));
    // |V|: 20 above the first support, 25 below it, 15 above the seal and 0 below it.
    assert!(near(b.shear_max, 25.0, 1e-12), "{}", b.shear_max);
    assert!(near(b.sum_reactions, 60.0, 1e-12) && !b.uplift);
}

#[test]
fn the_extreme_of_a_span_is_found_where_the_shear_vanishes() {
    // p = 10 on [0, 6], supports at 2 and 6: V(z⁺) = −25 + 10·(z − 2) vanishes at z = 4,5 and M = −11,25 there.
    let p = diagram(&[[0.0, 10.0, 6.0, 10.0]]);
    let b = beam::analyze(&p, 6.0, &[2.0]);
    let r = [b.reactions[0], b.reactions[1]];
    let prof = beam::moment_profile(&p, 6.0, &[2.0], &r);
    assert!(near(prof.max_neg, -11.25, 1e-12), "{}", prof.max_neg);
    assert!(near(prof.max_pos, 20.0, 1e-12), "{}", prof.max_pos);
}

#[test]
fn a_load_on_the_cantilever_alone_lifts_the_seal() {
    // The load p = 10 acts only above the first row: the seal is pulled down (R < 0) and the report says so.
    let p = diagram(&[[0.0, 10.0, 2.0, 10.0]]);
    let b = beam::analyze(&p, 6.0, &[2.0]);
    assert!(b.uplift, "{:?}", b.reactions);
    assert!(b.reactions[1] < -1e-9 && b.reactions[0] > 20.0);
    assert!(near(b.sum_reactions, 20.0, 1e-12));
    // A beam under a positive load that stays in compression does not lift.
    let (q, h, rows) = layered();
    assert!(!beam::analyze(&q, h, &rows).uplift);
}

fn first_moment_about_top(p: &Diagram, h: f64) -> f64 {
    // ∫ p·z dz = −moment_about(0, h, 0)
    -p.moment_about(0.0, h, 0.0)
}

fn check_equilibrium(p: &Diagram, h: f64, rows: &[f64]) -> Beam {
    let b = beam::analyze(p, h, rows);
    let total = p.integral(0.0, h);
    let mut supports = rows.to_vec();
    supports.push(h);
    assert_eq!(b.reactions.len(), supports.len());
    let scale = total.max(1.0);
    assert!(
        (b.sum_reactions - total).abs() <= 1e-9 * scale,
        "ΣR = {} contra ∫p = {total}",
        b.sum_reactions
    );
    let m0: f64 = b.reactions.iter().zip(&supports).map(|(r, z)| r * z).sum();
    let m_total = first_moment_about_top(p, h);
    assert!(
        (m0 - m_total).abs() <= 1e-9 * m_total.abs().max(1.0),
        "ΣR·z = {m0} contra ∫p·z = {m_total}"
    );
    // M(H) = 0 (the last support is the seal).
    let last = *b.m_support.last().unwrap();
    assert!(last.abs() <= 1e-9 * m_total.abs().max(1.0), "M(H) = {last}");
    b
}

#[test]
fn equilibrium_of_the_reactions_with_steps_and_slopes() {
    for (p, h, rows) in [layered(), single_row()] {
        check_equilibrium(&p, h, &rows);
    }
}

// --- The independent formulation: the method of the forces with the deflection integrated twice -----------------------

/// `∫₀^zj (zj − s)·M_p(s) ds`, with `M_p(s) = ∫₀^s p·(s − ζ) dζ`: exact by 3-point Gauss on each interval between breaks
/// (the integrand has degree at most 5).
fn load_term(p: &Diagram, zj: f64) -> f64 {
    let gauss = [
        (-(0.6_f64).sqrt(), 5.0 / 9.0),
        (0.0, 8.0 / 9.0),
        ((0.6_f64).sqrt(), 5.0 / 9.0),
    ];
    let mut cuts: Vec<f64> = vec![0.0, zj];
    cuts.extend(p.breaks().into_iter().filter(|z| *z > 0.0 && *z < zj));
    cuts.sort_by(f64::total_cmp);
    cuts.dedup();
    let mut total = 0.0;
    for w in cuts.windows(2) {
        let (a, b) = (w[0], w[1]);
        for (x, wg) in gauss {
            let s = 0.5 * (b - a) * x + 0.5 * (b + a);
            total += 0.5 * (b - a) * wg * (zj - s) * p.moment_about(0.0, s, s);
        }
    }
    total
}

/// Gaussian elimination with partial pivoting, for the dense systems of the test.
fn solve(mut a: Vec<Vec<f64>>, mut b: Vec<f64>) -> Vec<f64> {
    let n = b.len();
    for c in 0..n {
        let piv = (c..n)
            .max_by(|&i, &j| a[i][c].abs().total_cmp(&a[j][c].abs()))
            .unwrap();
        a.swap(c, piv);
        b.swap(c, piv);
        let pivot_row = a[c].clone();
        let pivot_rhs = b[c];
        for r in c + 1..n {
            let f = a[r][c] / pivot_row[c];
            for (x, pv) in a[r][c..].iter_mut().zip(&pivot_row[c..]) {
                *x -= f * pv;
            }
            b[r] -= f * pivot_rhs;
        }
    }
    let mut x = vec![0.0; n];
    for r in (0..n).rev() {
        let tail: f64 = (r + 1..n).map(|k| a[r][k] * x[k]).sum();
        x[r] = (b[r] - tail) / a[r][r];
    }
    x
}

/// The reactions by the method of the forces. Unknowns: `T₁…T_N`, `R`, `w₀` and `θ₀`; `w(z_j) = 0` at every support,
/// `ΣF = ∫p` and `ΣM = ∫p·z`.
fn independent_reactions(p: &Diagram, h: f64, rows: &[f64]) -> Vec<f64> {
    let mut sup = rows.to_vec();
    sup.push(h);
    let n = sup.len();
    let mut a = Vec::new();
    let mut rhs = Vec::new();
    for &zj in &sup {
        let mut row: Vec<f64> = sup
            .iter()
            .map(|zk| -((zj - zk).max(0.0).powi(3)) / 6.0)
            .collect();
        row.extend([1.0, zj]);
        a.push(row);
        rhs.push(-load_term(p, zj));
    }
    let mut force = vec![1.0; n];
    force.extend([0.0, 0.0]);
    a.push(force);
    rhs.push(p.integral(0.0, h));
    let mut moment = sup.clone();
    moment.extend([0.0, 0.0]);
    a.push(moment);
    rhs.push(first_moment_about_top(p, h));
    solve(a, rhs)[..n].to_vec()
}

#[test]
fn the_hermite_beam_matches_the_double_integration() {
    for (p, h, rows) in [layered(), single_row()] {
        let fem = beam::continuous_beam(&p, h, &rows);
        let indep = independent_reactions(&p, h, &rows);
        for (a, b) in fem.iter().zip(&indep) {
            assert!(
                (a - b).abs() <= 1e-9 * b.abs().max(1.0),
                "Hermite {fem:?} contra la doble integración {indep:?}"
            );
        }
    }
}

// --- The exact extremes against a fine grid ----------------------------------------------------------------------------

fn moment_at(p: &Diagram, reactions: &[f64], supports: &[f64], z: f64) -> f64 {
    let own = p.moment_about(0.0, z, z);
    let carried: f64 = supports
        .iter()
        .zip(reactions)
        .filter(|(zk, _)| **zk <= z + 1e-12)
        .map(|(zk, r)| r * (z - zk))
        .sum();
    own - carried
}

fn shear_at(p: &Diagram, reactions: &[f64], supports: &[f64], z: f64, after: bool) -> f64 {
    let eps = if after { 1e-12 } else { -1e-12 };
    let carried: f64 = supports
        .iter()
        .zip(reactions)
        .filter(|(zk, _)| **zk <= z + eps)
        .map(|(_, r)| r)
        .sum();
    p.integral(0.0, z) - carried
}

#[test]
fn the_exact_extremes_agree_with_a_grid_of_20000_points() {
    for (p, h, rows) in [layered(), single_row()] {
        let b = beam::analyze(&p, h, &rows);
        let mut supports = rows.clone();
        supports.push(h);
        let steps = 20_000;
        let (mut grid_m, mut grid_v) = (0.0_f64, 0.0_f64);
        // The grid plus the supports and the breaks of the diagram, where M has a kink and V a jump.
        let mut zs: Vec<f64> = (0..=steps).map(|i| h * i as f64 / steps as f64).collect();
        zs.extend(supports.iter().copied());
        zs.extend(p.breaks());
        for z in zs {
            grid_m = grid_m.max(moment_at(&p, &b.reactions, &supports, z).abs());
            grid_v = grid_v.max(shear_at(&p, &b.reactions, &supports, z, true).abs());
            grid_v = grid_v.max(shear_at(&p, &b.reactions, &supports, z, false).abs());
        }
        // The exact extreme is never below what the grid sees, and the grid is within 1e-6 of it.
        assert!(b.m_max >= grid_m * (1.0 - 1e-12), "{} < {grid_m}", b.m_max);
        assert!(
            b.m_max <= grid_m * (1.0 + 1e-6),
            "{} contra la grilla {grid_m}",
            b.m_max
        );
        assert!(
            b.shear_max >= grid_v * (1.0 - 1e-12),
            "{} < {grid_v}",
            b.shear_max
        );
        assert!(
            b.shear_max <= grid_v * (1.0 + 1e-3),
            "{} contra la grilla {grid_v}",
            b.shear_max
        );
        // And it is attained at z_m_max.
        let at = moment_at(&p, &b.reactions, &supports, b.z_m_max).abs();
        assert!(near(at, b.m_max, 1e-12), "{at} contra {}", b.m_max);
    }
}

#[test]
fn the_shear_takes_both_sides_of_every_support() {
    // One row at 4 with the load only below it, p = 30 on [4, 8] (∫p = 120): above the row the shear is 0, below it
    // −T, above the seal 120 − T and below it 0. The largest |V| is the larger of the two sides of each support.
    let p = diagram(&[[4.0, 30.0, 8.0, 30.0]]);
    let b = beam::analyze(&p, 8.0, &[4.0]);
    let (t, r): (f64, f64) = (b.reactions[0], b.reactions[1]);
    let expected = [0.0, t.abs(), (120.0 - t).abs(), (120.0 - t - r).abs()]
        .into_iter()
        .fold(0.0_f64, f64::max);
    assert!(
        near(b.shear_max, expected, 1e-12),
        "{} contra {expected}",
        b.shear_max
    );
    // The side below the first row is the one that governs here: a one-sided reading would give 0 or 120 − T only.
    assert!(b.shear_max >= t.abs() - 1e-12);
}
