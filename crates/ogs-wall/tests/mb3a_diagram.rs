//! MB3-A, step 2: the piecewise linear diagram with steps (`anchored::diagram`, contract MB3 §3).
//!
//! The expected values are worked by hand from the definitions: the integral is the sum of the trapezoids, the moment
//! about `x0` is `∫ p·(x0 − z) dz`, and the sum of diagrams splits at the union of the breaks.

use ogs_wall::anchored::diagram::{Diagram, Side};

const EPS: f64 = 1e-12;

fn close(a: f64, b: f64) {
    assert!((a - b).abs() <= EPS * b.abs().max(1.0), "{a} ≠ {b}");
}

#[test]
fn it_sorts_the_pieces_and_drops_the_ones_without_length() {
    let d = Diagram::new([
        [2.0, 1.0, 3.0, 1.0],
        [0.0, 0.0, 2.0, 1.0],
        [5.0, 4.0, 5.0, 7.0],
    ]);
    assert_eq!(d.pieces(), &[[0.0, 0.0, 2.0, 1.0], [2.0, 1.0, 3.0, 1.0]]);
    assert!(!d.is_empty());
    assert!(Diagram::new([[1.0, 2.0, 1.0, 2.0]]).is_empty());
    assert!(Diagram::default().is_empty());
}

#[test]
fn the_integral_is_the_sum_of_the_trapezoids() {
    // Triangle 0 → 4 over 2 m: area 4; the first meter is a triangle of base 1 and height 2.
    let d = Diagram::new([[0.0, 0.0, 2.0, 4.0]]);
    close(d.integral(0.0, 2.0), 4.0);
    close(d.integral(0.0, 1.0), 1.0);
    close(d.integral(1.0, 2.0), 3.0);
    // Outside the diagram there is no pressure.
    close(d.integral(-5.0, 10.0), 4.0);
    close(d.integral(3.0, 4.0), 0.0);
}

#[test]
fn a_step_is_kept_and_the_integral_crosses_it() {
    // 1 kPa over the first meter, a step to 3 kPa over the second.
    let d = Diagram::new([[0.0, 1.0, 1.0, 1.0], [1.0, 3.0, 2.0, 3.0]]);
    close(d.integral(0.0, 2.0), 4.0);
    close(d.integral(0.5, 1.5), 2.0);
    close(d.at(1.0, Side::Above), 1.0);
    close(d.at(1.0, Side::Below), 3.0);
    close(d.at(0.5, Side::Above), 1.0);
    close(d.at(1.5, Side::Below), 3.0);
    close(d.at(9.0, Side::Below), 0.0);
}

#[test]
fn the_moment_is_the_integral_of_p_times_the_arm() {
    // p = 2 over [0, 3]: about z = 3 the arms go 3 → 0, so M = 2·4,5 = 9; about z = 0 the arms are −z, so M = −9.
    let d = Diagram::new([[0.0, 2.0, 3.0, 2.0]]);
    close(d.moment_about(0.0, 3.0, 3.0), 9.0);
    close(d.moment_about(0.0, 3.0, 0.0), -9.0);
    // Triangle 0 → 6 over [0, 3] about z = 3: ∫ 2z·(3 − z) dz = 2·(3·4,5 − 9) = 9.
    let t = Diagram::new([[0.0, 0.0, 3.0, 6.0]]);
    close(t.moment_about(0.0, 3.0, 3.0), 9.0);
    // The moment is additive over the interval.
    close(
        t.moment_about(0.0, 1.0, 3.0) + t.moment_about(1.0, 3.0, 3.0),
        t.moment_about(0.0, 3.0, 3.0),
    );
}

#[test]
fn the_interval_gives_the_ordinates_at_its_ends() {
    let d = Diagram::new([[0.0, 0.0, 2.0, 4.0], [2.0, 1.0, 4.0, 1.0]]);
    let (a, b) = d.interval(0.5, 1.5);
    close(a, 1.0);
    close(b, 3.0);
    // After the step the ordinates are the ones of the second piece.
    assert_eq!(d.interval(2.0, 4.0), (1.0, 1.0));
    // Where there is no piece the pressure is 0.
    assert_eq!(d.interval(5.0, 6.0), (0.0, 0.0));
}

#[test]
fn the_breaks_are_the_ends_of_the_pieces() {
    let d = Diagram::new([
        [0.0, 0.0, 2.0, 4.0],
        [2.0, 1.0, 4.0, 1.0],
        [5.0, 1.0, 6.0, 0.0],
    ]);
    assert_eq!(d.breaks(), vec![0.0, 2.0, 4.0, 5.0, 6.0]);
}

#[test]
fn the_clipped_pieces_stay_inside_the_interval() {
    let d = Diagram::new([[0.0, 0.0, 4.0, 8.0]]);
    let c = d.clipped(1.0, 3.0);
    assert_eq!(c.len(), 1);
    assert_eq!(c[0], [1.0, 2.0, 3.0, 6.0]);
    assert!(d.clipped(5.0, 6.0).is_empty());
}

#[test]
fn the_maximum_ordinate_looks_at_the_pieces_inside_the_interval() {
    let d = Diagram::new([[0.0, 0.0, 2.0, 4.0], [2.0, 1.0, 4.0, 1.0]]);
    close(d.max_ordinate(0.0, 4.0), 4.0);
    close(d.max_ordinate(2.0, 4.0), 1.0);
    close(d.max_ordinate(0.0, 1.0), 2.0);
    close(d.max_ordinate(7.0, 8.0), 0.0);
}

#[test]
fn the_sum_splits_at_the_union_of_the_breaks() {
    let a = Diagram::new([[0.0, 0.0, 2.0, 4.0], [2.0, 4.0, 4.0, 4.0]]);
    let b = Diagram::new([[0.0, 1.0, 3.0, 1.0]]);
    let total = Diagram::total(&[&a, &b]);
    // Breaks 0, 2, 3, 4: ordinates 0+1 → 4+1 | 4+1 → 4+1 | 4+0 → 4+0 (b ends at 3, after that only a).
    assert_eq!(
        total.pieces(),
        &[
            [0.0, 1.0, 2.0, 5.0],
            [2.0, 5.0, 3.0, 5.0],
            [3.0, 4.0, 4.0, 4.0]
        ]
    );
    close(
        total.integral(0.0, 4.0),
        a.integral(0.0, 4.0) + b.integral(0.0, 4.0),
    );
}

#[test]
fn the_sum_keeps_the_steps_of_its_parts() {
    // The earth diagram has a step at 1 m (another stratum); the water starts at 1 m.
    let earth = Diagram::new([[0.0, 2.0, 1.0, 2.0], [1.0, 5.0, 3.0, 5.0]]);
    let water = Diagram::new([[1.0, 0.0, 3.0, 4.0]]);
    let total = Diagram::total(&[&earth, &water]);
    assert_eq!(
        total.pieces(),
        &[[0.0, 2.0, 1.0, 2.0], [1.0, 5.0, 3.0, 9.0]]
    );
    close(total.at(1.0, Side::Above), 2.0);
    close(total.at(1.0, Side::Below), 5.0);
}

#[test]
fn the_sum_of_nothing_is_empty() {
    assert!(Diagram::total(&[]).is_empty());
    assert!(Diagram::total(&[&Diagram::default()]).is_empty());
}
