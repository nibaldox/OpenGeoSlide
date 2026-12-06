use ogs_core::model::{PoreGridSpec, PoreInterpolation, PoreQuantity};
use ogs_core::pore_grid::PoreGridModel;
fn grid(p: Vec<[f64; 3]>, method: PoreInterpolation) -> Result<PoreGridModel, String> {
    PoreGridModel::build(&PoreGridSpec {
        id: "coord_finding".into(),
        quantity: PoreQuantity::PorePressure,
        points: p,
        interpolation: method,
        outside: None,
    })
}
#[test]
fn constant_in_thin_triangle() {
    let p = vec![
        [10.000000000000002, 9.999999999999998, 100.0],
        [39.99999999999993, 39.99999999999995, 100.0],
        [80.00000000000001, 80.00000000000003, 100.0],
        [0.0, 100.0, 100.0],
    ];
    let g = grid(p, PoreInterpolation::Tin)
        .unwrap()
        .interpolate(43.333333333333314, 43.33333333333332)
        .unwrap();
    println!("F01: {g:?}");
    assert!(g.inside_hull && (g.value - 100.0).abs() < 1e-9);
}
#[test]
fn thin_triangle_linear_field_matches_fraction_weights() {
    // Fraction.from_float gives weights approximately 0.4509803922, 0.1274509804, 0.4215686275.
    let p = vec![
        [10.000000000000002, 9.999999999999998, 10.000000000000002],
        [39.99999999999993, 39.99999999999995, 39.99999999999993],
        [80.00000000000001, 80.00000000000003, 80.00000000000001],
        [0.0, 100.0, 0.0],
    ];
    let q = [43.333333333333314, 43.33333333333332];
    let g = grid(p, PoreInterpolation::Tin)
        .unwrap()
        .interpolate(q[0], q[1])
        .unwrap();
    assert!(g.inside_hull && (g.value - q[0]).abs() <= 1e-11, "{g:?}");
}

#[test]
fn constant_thin_triangle_sweep_never_returns_a_wrong_value() {
    let mut inside = 0;
    let mut rejected = 0;
    let u = f64::EPSILON;
    for k in -20..=20 {
        for j in -20..=20 {
            let p0 = [10.0 + 0.5 * u * 10.0, 10.0 - 0.5 * u * 10.0, 100.0];
            let p1 = [
                40.0 + (k as f64) * 0.5 * u * 40.0,
                40.0 + (j as f64) * 0.5 * u * 40.0,
                100.0,
            ];
            let p2 = [80.0 + 0.5 * u * 80.0, 80.0 + 1.5 * u * 80.0, 100.0];
            let q = [(p0[0] + p1[0] + p2[0]) / 3.0, (p0[1] + p1[1] + p2[1]) / 3.0];
            match grid(
                vec![p0, p1, p2, [0.0, 100.0, 100.0]],
                PoreInterpolation::Tin,
            ) {
                Ok(g) => match g.interpolate(q[0], q[1]) {
                    Ok(v) if v.inside_hull => {
                        inside += 1;
                        assert_eq!(v.value, 100.0, "{k} {j}: {v:?}");
                    }
                    Ok(_) => {}
                    Err(ogs_core::OgsError::InvalidModel(_)) => rejected += 1,
                    Err(e) => panic!("unexpected {e}"),
                },
                Err(_) => rejected += 1,
            }
        }
    }
    println!("1681 cases: {inside} inside, {rejected} rejected");
    assert!(inside > 1000);
}

#[test]
fn ordinary_tiny_boundary_coordinates_are_not_rejected() {
    let p = vec![[0., 0., 10.], [1., 0., 20.], [0., 1., 30.]];
    let g = grid(p, PoreInterpolation::Tin).unwrap();
    for q in [[1e-70, 0.0], [0.0, 1e-70]] {
        let v = g.interpolate(q[0], q[1]).unwrap();
        assert!(v.inside_hull && (v.value - 10.).abs() < 1e-9, "{v:?}");
    }
}

#[test]
fn incircle_mixed_scales_must_not_return_wrong_pressure() {
    let e = 2f64.powi(-550);
    let p = vec![
        [-0.5, e, 0.0],
        [0.0, -0.5, 100.0],
        [0.0, 0.5, 100.0],
        [0.5, e, 0.0],
    ];
    match grid(p, PoreInterpolation::Tin) {
        Err(x) => {
            assert!(x.contains("coord_finding") && x.contains("numérico"), "{x}");
            println!("F02 safe build reject: {x}");
        }
        Ok(t) => match t.interpolate(0.0, 0.0) {
            Err(x) => {
                assert!(
                    matches!(x, ogs_core::OgsError::InvalidModel(ref msg) if msg.contains("coord_finding") && msg.contains("numérico")),
                    "{x}"
                );
            }
            Ok(g) => {
                println!("F02: {g:?}");
                assert!(g.inside_hull && (g.value - 100.0).abs() < 1e-9);
            }
        },
    }
}
#[test]
fn outside_mixed_scales_never_marked_inside() {
    let e = 2f64.powi(-550);
    let p = vec![[e, 0.5, 10.0], [0.5, -0.5, 30.0], [0.5, 0.5, 40.0]];
    for method in [PoreInterpolation::Tin, PoreInterpolation::Tps] {
        match grid(p.clone(), method) {
            Err(x) => {
                assert!(x.contains("coord_finding") && x.contains("numérico"), "{x}");
            }
            Ok(g) => match g.interpolate(0.25, e) {
                Err(x) => {
                    assert!(
                        matches!(x, ogs_core::OgsError::InvalidModel(ref msg) if msg.contains("coord_finding") && msg.contains("numérico")),
                        "{x}"
                    );
                }
                Ok(v) => {
                    println!("F02 outside: {v:?}");
                    assert!(!v.inside_hull)
                }
            },
        }
    }
}
