//! MB3-C, step 2: the moments of contrast of `anchored_wall` (contract MB3 §C, MB3-E3): `m1_cantilever`,
//! `pl2_10_envelope` and the maximum of the hinge method, next to the moment of the continuous beam.

use ogs_wall::anchored::beam;
use ogs_wall::anchored::diagram::Diagram;
use ogs_wall::anchored::loads;

fn diagram(pieces: &[[f64; 4]]) -> Diagram {
    Diagram::new(pieces.iter().copied())
}

fn layered() -> (Diagram, f64, Vec<f64>) {
    let p = diagram(&[
        [0.0, 0.0, 1.4, 38.0],
        [1.4, 38.0, 3.5, 52.5],
        [3.5, 61.0, 6.0, 83.0],
        [6.0, 83.0, 8.5, 97.0],
    ]);
    (p, 8.5, vec![1.8, 4.2, 6.3])
}

fn near(a: f64, b: f64, tol: f64) -> bool {
    (a - b).abs() <= tol * b.abs().max(1.0)
}

#[test]
fn m1_is_the_moment_of_the_load_above_the_first_row_about_it() {
    // p = 10 on [0, 6], first row at 2: 10·2²/2 = 20.
    let p = diagram(&[[0.0, 10.0, 6.0, 10.0]]);
    assert!(near(beam::m1_cantilever(&p, 2.0), 20.0, 1e-12));
    // A triangle 0 → 30 over [0, 3] with the row at 3: area 45 at 1 m from the row: 45.
    let t = diagram(&[[0.0, 0.0, 3.0, 30.0]]);
    assert!(near(beam::m1_cantilever(&t, 3.0), 45.0, 1e-12));
}

#[test]
fn m1_is_the_moment_at_the_first_support_of_any_set_of_reactions() {
    // Statics above the first row do not depend on the reactions: the beam and the hinge give the same M at row 1.
    let (p, h, rows) = layered();
    let b = beam::analyze(&p, h, &rows);
    let hinge = loads::hinge(&p, h, &rows);
    let mut hr = hinge.anchors.clone();
    hr.push(hinge.seal);
    let hp = beam::moment_profile(&p, h, &rows, &hr);
    let m1 = beam::m1_cantilever(&p, rows[0]);
    assert!(near(b.m_support[0], m1, 1e-12));
    assert!(near(hp.at_supports[0], m1, 1e-12));
}

#[test]
fn pl2_10_uses_the_longest_span_between_supports_and_not_the_cantilever() {
    // Rows at 2 and 5 on H = 6: the spans are 3 and 1 (the cantilever of 2 m is not a span).
    assert!(near(
        beam::pl2_10(80.0, &[3.0, 1.0]),
        80.0 * 9.0 / 10.0,
        1e-12
    ));
    assert!(near(beam::spans(&[2.0, 5.0], 6.0)[0], 3.0, 1e-12));
    assert_eq!(beam::spans(&[2.0, 5.0], 6.0), vec![3.0, 1.0]);
    // One row: the only span is the one down to the seal.
    assert_eq!(beam::spans(&[2.5], 7.0), vec![4.5]);
}

#[test]
fn the_hinge_moment_vanishes_at_the_seal_and_at_every_row_but_the_first() {
    let (p, h, rows) = layered();
    let hinge = loads::hinge(&p, h, &rows);
    let mut hr = hinge.anchors.clone();
    hr.push(hinge.seal);
    let hp = beam::moment_profile(&p, h, &rows, &hr);
    let scale = hp.max_abs;
    for m in &hp.at_supports[1..] {
        assert!(m.abs() <= 1e-9 * scale, "M = {m} en una rótula");
    }
}

#[test]
fn moments_block_groups_the_five_values() {
    let (p, h, rows) = layered();
    let b = beam::analyze(&p, h, &rows);
    let hinge = loads::hinge(&p, h, &rows);
    let m = beam::moments(&p, h, &rows, 97.0 + 5.0, &hinge, &b);
    assert!(near(
        m.m1_cantilever,
        beam::m1_cantilever(&p, rows[0]),
        1e-15
    ));
    assert!(near(
        m.pl2_10_envelope,
        beam::pl2_10(102.0, &beam::spans(&rows, h)),
        1e-15
    ));
    assert_eq!(m.m_max_beam, b.m_max);
    let mut hr = hinge.anchors.clone();
    hr.push(hinge.seal);
    let hp = beam::moment_profile(&p, h, &rows, &hr);
    assert_eq!((m.m_max_hinge, m.z_m_max_hinge), (hp.max_abs, hp.z_at_max));
}

#[test]
fn the_beam_and_the_hinge_method_carry_the_same_total() {
    // Both share the vertical equilibrium ΣR = ∫p.
    let (p, h, rows) = layered();
    let b = beam::analyze(&p, h, &rows);
    let hinge = loads::hinge(&p, h, &rows);
    let total = p.integral(0.0, h);
    let sum: f64 = hinge.anchors.iter().sum::<f64>() + hinge.seal;
    assert!(near(sum, total, 1e-9) && near(b.sum_reactions, total, 1e-9));
}
