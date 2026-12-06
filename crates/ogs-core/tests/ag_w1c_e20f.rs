//! AG-W1c, E20f (contrato `briefs/10_CONTRATOS_AG.md`, «E20f · Segunda revisión de cierre W1c»): los contramodelos
//! que el coordinador reprodujo en `ag-w1c-closure-independent/tests/closure_r3.rs` (3/3 RED en `release`) y sus
//! regresiones.
//!
//! - §1, TIN: la verificación de rango convexo no puede rechazar una consulta ordinaria por un redondeo de un ulp;
//!   aristas interiores y exteriores, valores iguales o distintos, rangos de valores de 1e-300 a 1e308.
//! - §2 y §3, TPS: la extrapolación de una spline mal condicionada no puede dar un valor falso; el resultado es el
//!   del oráculo de 100 dígitos o un rechazo explícito y descriptivo, nunca `outside`, cero ni un valor aparente.
//!
//! Los valores esperados del TPS vienen de `verification/tools/generate_ag_w1c_e20f_oracle.py` (`Decimal.from_float`
//! con los mismos bits `f64`, 100 dígitos, dos precisiones coinciden), que imprime las constantes de este archivo.
use ogs_core::OgsError;
use ogs_core::model::{PoreGridSpec, PoreInterpolation, PoreOutside, PoreQuantity};
use ogs_core::pore_grid::PoreGridModel;

fn build(
    interpolation: PoreInterpolation,
    outside: Option<PoreOutside>,
    points: Vec<[f64; 3]>,
) -> Result<PoreGridModel, String> {
    PoreGridModel::build(&PoreGridSpec {
        id: "e20f".to_string(),
        quantity: PoreQuantity::PorePressure,
        points,
        interpolation,
        outside,
    })
}

fn tin(points: Vec<[f64; 3]>) -> PoreGridModel {
    build(PoreInterpolation::Tin, None, points).expect("la grilla es válida")
}

fn tps(points: Vec<[f64; 3]>) -> Result<PoreGridModel, String> {
    build(
        PoreInterpolation::Tps,
        Some(PoreOutside::Extrapolate),
        points,
    )
}

fn bits(v: f64) -> u64 {
    v.to_bits()
}

// ------------------------------------------------------------------------------------------------- E20f §1

/// Contramodelo del coordinador: la arista `y = 0` de `[0,0,1] [10,0,1] [0,10,49]` vale 1 en toda su extensión.
/// La guarda estricta `value < min` rechazaba `(1, 0)` … `(7, 0)` por `(1/49)·49 = 1 − ulp`.
#[test]
fn e20f_1_an_ordinary_edge_with_the_minimum_value_is_exact() {
    let model = tin(vec![[0.0, 0.0, 1.0], [10.0, 0.0, 1.0], [0.0, 10.0, 49.0]]);
    for x in [1.0, 2.0, 3.0, 5.0, 7.0, 9.0, 2.5, 1e-3] {
        let g = model
            .interpolate(x, 0.0)
            .unwrap_or_else(|e| panic!("({x}, 0): {e:?}"));
        assert!(g.inside_hull, "({x}, 0): {g:?}");
        assert_eq!(bits(g.value), bits(1.0), "({x}, 0): {g:?}");
    }
}

/// La grilla hidrostática 5 × 5 de 40 m: `(8.8, 30)` está sobre la isolínea `u = 98.1`.
#[test]
fn e20f_1_a_hydrostatic_grid_is_not_rejected_on_its_isolines() {
    let points: Vec<[f64; 3]> = (0..5)
        .flat_map(|i| {
            (0..5).map(move |j| {
                [
                    10.0 * i as f64,
                    10.0 * j as f64,
                    9.81 * (40.0 - 10.0 * j as f64),
                ]
            })
        })
        .collect();
    let model = tin(points);
    let g = model
        .interpolate(8.8, 30.0)
        .unwrap_or_else(|e| panic!("(8.8, 30): {e:?}"));
    assert!(g.inside_hull);
    assert!((g.value - 98.1).abs() <= 1e-9 * 98.1, "{g:?}");
    // Every isoline of the grid, interior and exterior, queried off the nodes.
    let mut checked = 0;
    for j in 0..5 {
        for i in 0..23 {
            let (x, y) = (0.4 + 1.7 * i as f64, 10.0 * j as f64);
            let expected = 9.81 * (40.0 - y);
            let g = model
                .interpolate(x, y)
                .unwrap_or_else(|e| panic!("({x}, {y}): {e:?}"));
            assert!(g.inside_hull, "({x}, {y}): {g:?}");
            assert!(
                (g.value - expected).abs() <= 4.0 * f64::EPSILON * expected.abs(),
                "({x}, {y}): {g:?} vs {expected}"
            );
            checked += 1;
        }
    }
    assert_eq!(checked, 115);
}

/// Barrido del revisor: `[1, 1, c]` con `c` de 2 a 100 y `q = (x, 0)`, `x` de 1 a 9: 86/891 rechazadas por la
/// guarda estricta. Con la forma anclada el valor de la arista es `min` bit a bit, sea `c` mayor o menor.
#[test]
fn e20f_1_edges_where_two_vertices_tie_are_never_rejected_whatever_the_third_value() {
    let mut checked = 0;
    for c in [
        2.0,
        5.0,
        49.0,
        1e2,
        1e6,
        1e12,
        1e300,
        -1.0,
        -49.0,
        -1e300,
        1e-300,
        -1e-300,
        0.0,
        1.0 + 1e-15,
    ] {
        for (values, edge_value, tie_at_min) in [
            (vec![1.0, 1.0, c], 1.0, c >= 1.0),
            (vec![c, c, 1.0], c, 1.0 >= c),
        ] {
            let model = tin(vec![
                [0.0, 0.0, values[0]],
                [10.0, 0.0, values[1]],
                [0.0, 10.0, values[2]],
            ]);
            for k in 1..=9 {
                let x = k as f64;
                let g = model
                    .interpolate(x, 0.0)
                    .unwrap_or_else(|e| panic!("{values:?} ({x}, 0): {e:?}"));
                assert!(g.inside_hull);
                let error = (g.value - edge_value).abs();
                if tie_at_min {
                    // Anchored at the minimum: exact, bit for bit.
                    assert_eq!(
                        bits(g.value),
                        bits(edge_value),
                        "{values:?} ({x}, 0): {g:?}"
                    );
                } else {
                    // The edge carries the maximum: within the rounding budget, never above it.
                    assert!(
                        g.value <= edge_value && error <= 8.0 * f64::EPSILON * edge_value.abs(),
                        "{values:?} ({x}, 0): {g:?}"
                    );
                }
                checked += 1;
            }
        }
    }
    assert_eq!(checked, 14 * 2 * 9);
}

/// El interior y las demás aristas del mismo triángulo, y la arista con el máximo en una grilla regular.
#[test]
fn e20f_1_interior_and_other_edges_stay_in_the_convex_range() {
    let model = tin(vec![[0.0, 0.0, 1.0], [10.0, 0.0, 1.0], [0.0, 10.0, 49.0]]);
    // Interior points: the value is 1 + 48·λ_c, λ_c = y/10; the reference is the exact rational value.
    for (x, y) in [(2.5, 2.5), (0.1, 7.3), (6.6, 3.3), (0.3, 0.05), (9.5, 0.2)] {
        let g = model.interpolate(x, y).unwrap();
        let expected = 1.0 + 48.0 * (y / 10.0);
        assert!(
            g.inside_hull && (g.value - expected).abs() <= 8.0 * f64::EPSILON * 49.0,
            "{g:?} vs {expected}"
        );
        assert!((1.0..=49.0).contains(&g.value), "{g:?}");
    }
    // The other two edges carry values between 1 and 49.
    for t in [0.0, 0.1, 0.25, 0.5, 0.75, 0.9, 1.0] {
        for q in [[10.0 * (1.0 - t), 10.0 * t], [0.0, 10.0 * (1.0 - t)]] {
            let g = model.interpolate(q[0], q[1]).unwrap();
            assert!(
                g.inside_hull && g.value >= 1.0 && g.value <= 49.0,
                "{q:?}: {g:?}"
            );
        }
    }
    // A regular grid with the maximum on an isoline.
    let points: Vec<[f64; 3]> = (0..4)
        .flat_map(|i| (0..4).map(move |j| [i as f64, j as f64, 50.0 - 10.0 * j as f64]))
        .collect();
    let model = tin(points);
    for x in [0.2, 1.3, 2.7] {
        let g = model.interpolate(x, 0.0).unwrap();
        assert!(
            g.inside_hull && (g.value - 50.0).abs() <= 4.0 * f64::EPSILON * 50.0,
            "{g:?}"
        );
    }
}

/// Rangos de valores extremos: la arista vale exactamente su valor, también con magnitudes de 1e308 o 1e-300,
/// y una grilla cuyo rango desborda `f64` (de −1e308 a 1e308) se evalúa con la forma escalada sin salirse del rango.
#[test]
fn e20f_1_value_ranges_from_1e300_to_1e308_and_an_overflowing_span() {
    let model = tin(vec![
        [0.0, 0.0, 100.0],
        [10.0, 0.0, 100.0],
        [0.0, 10.0, 1e308],
    ]);
    let g = model.interpolate(3.0, 0.0).unwrap();
    assert!(g.inside_hull && bits(g.value) == bits(100.0), "{g:?}");
    let model = tin(vec![
        [0.0, 0.0, 1e-300],
        [10.0, 0.0, 1e-300],
        [0.0, 10.0, 1e300],
    ]);
    let g = model.interpolate(3.0, 0.0).unwrap();
    assert!(g.inside_hull && bits(g.value) == bits(1e-300), "{g:?}");
    let model = tin(vec![
        [0.0, 0.0, -1e308],
        [10.0, 0.0, -1e308],
        [0.0, 10.0, 1e308],
    ]);
    let g = model.interpolate(3.0, 0.0).unwrap();
    assert!(g.inside_hull && bits(g.value) == bits(-1e308), "{g:?}");
    // The span overflows: inside, the value is the scaled convex combination.
    let g = model.interpolate(2.5, 2.5).unwrap();
    let expected = -1e308 * 0.75 + 1e308 * 0.25;
    assert!(
        g.inside_hull && (g.value - expected).abs() <= 1e-14 * 1e308,
        "{g:?} vs {expected}"
    );
    let g = model.interpolate(0.25, 0.25).unwrap();
    let expected = -1e308 * 0.975 + 1e308 * 0.025;
    assert!(
        g.inside_hull && (g.value - expected).abs() <= 1e-14 * 1e308,
        "{g:?} vs {expected}"
    );
}

// ------------------------------------------------------------------------------------------- E20f §2 and §3

/// Contramodelo del coordinador: cinco sondeos casi colineales (`dy = 1e-15`), TPS con `extrapolate`, `(50, 10)`.
/// Rust daba `−0,9930265187815266` y `pressure` lo recortaba a 0; el oráculo de 100 dígitos da `34,534110269223486`.
#[test]
fn e20f_2_the_borehole_extrapolation_is_the_oracle_value_or_an_explicit_refusal() {
    let d = 1e-15;
    let points = vec![
        [0.0, 0.0, 10.0],
        [25.0, d, 20.0],
        [50.0, 0.0, 35.0],
        [75.0, -d, 45.0],
        [100.0, 0.0, 60.0],
    ];
    match tps(points) {
        Err(why) => {
            assert!(
                why.contains("la grilla 'e20f'") && why.contains("condicionad"),
                "{why}"
            );
            println!("refused at build: {why}");
        }
        Ok(model) => match model.interpolate(50.0, 10.0) {
            Err(OgsError::InvalidModel(why)) => {
                assert!(
                    why.contains("la grilla 'e20f'") && why.contains("fiable"),
                    "{why}"
                );
                println!("refused at the query: {why}");
            }
            Err(other) => panic!("unexpected {other:?}"),
            Ok(g) => {
                // Oracle (100 and 150 digits agree): 34.53411026922348…; (50, 50): 34.2287159…; (25, 0): 20.
                assert!(!g.inside_hull, "extrapolated: {g:?}");
                assert!((g.value - 34.53411026922348).abs() <= 1e-9 * 50.0, "{g:?}");
                let far = model.interpolate(50.0, 50.0).unwrap();
                assert!(
                    (far.value - 34.228715924314706).abs() <= 1e-9 * 50.0,
                    "{far:?}"
                );
                let (u, inside) = model.pressure(9.81, 50.0, 10.0).unwrap();
                assert!(
                    !inside && (u - 34.53411026922348).abs() <= 1e-9 * 50.0,
                    "{u}"
                );
            }
        },
    }
}

/// La misma familia con `dy` de 1e-8 a 1e-14 (el revisor midió −7e-6·S a −7e-2·S de error) y con `outside = error`:
/// dentro de la envolvente los valores son los del oráculo.
#[test]
fn e20f_2_the_near_collinear_family_is_accurate_or_refused_for_every_offset() {
    for dy in [1e-8, 1e-10, 1e-12, 1e-13, 1e-14, 1e-15] {
        let points = vec![
            [0.0, 0.0, 10.0],
            [25.0, dy, 20.0],
            [50.0, 0.0, 35.0],
            [75.0, -dy, 45.0],
            [100.0, 0.0, 60.0],
        ];
        match tps(points) {
            Err(why) => assert!(why.contains("condicionad"), "{why}"),
            Ok(model) => {
                // Inside the hull: the nodes, and (12.5, 0), where the oracle (100 and 150 digits agree, the same
                // for every dy of the family to 1e-15) is 14.679607420710216.
                for (q, expected) in [
                    ([25.0, 0.0], 20.0),
                    ([12.5, 0.0], 14.679607420710216),
                    ([50.0, 0.0], 35.0),
                ] {
                    let g = model
                        .interpolate(q[0], q[1])
                        .unwrap_or_else(|e| panic!("dy={dy:e} {q:?}: {e:?}"));
                    assert!(g.inside_hull, "dy={dy:e} {q:?}: {g:?}");
                    assert!(
                        (g.value - expected).abs() <= 1e-9 * 50.0,
                        "dy={dy:e} {q:?}: {g:?} vs {expected}"
                    );
                }
                // Outside: the exact TPS does not depend on dy (to 1e-12); a wrong value is refused.
                match model.interpolate(50.0, 10.0) {
                    Err(OgsError::InvalidModel(why)) => assert!(why.contains("fiable"), "{why}"),
                    Ok(g) => {
                        assert!(!g.inside_hull);
                        assert!(
                            (g.value - 34.53411026922348).abs() <= 1e-9 * 50.0,
                            "dy={dy:e}: {g:?}"
                        );
                    }
                    Err(other) => panic!("{other:?}"),
                }
            }
        }
    }
}

/// Las variantes del revisor (E20e-N2): dos puntos a 3e-6 con valores que difieren en 0,1, desplazados por +1e6 o
/// escalados por 1e-4…1e-7. El control de residuo las aceptaba con errores de 0,2 % a 3 % del rango (interior) y de
/// hasta 90 % (extrapolado). Han de ser el oráculo o un rechazo explícito.
#[test]
fn e20f_3_the_close_pair_variants_offset_and_scaled_are_the_oracle_or_refused() {
    let base = |d: f64| {
        vec![
            [0.0, 0.0, 10.0],
            [10.0, 0.0, 20.0],
            [0.0, 10.0, 30.0],
            [10.0, 10.0, 40.0],
            [5.0, 5.0, 25.0],
            [5.0 + d, 5.0, 25.1],
        ]
    };
    for (name, points, oracle_inside, oracle_far) in [
        (
            "+1e6",
            base(3e-6)
                .iter()
                .map(|p| [p[0], p[1], p[2] + 1e6])
                .collect(),
            996998.036027609,
            959578.1073565461,
        ),
        (
            "x1e-4",
            base(3e-6)
                .iter()
                .map(|p| [p[0], p[1], p[2] * 1e-4])
                .collect(),
            -0.30019639730940745,
            -4.042189265293791,
        ),
        (
            "x1e-7 d=1e-7",
            [
                [0.0, 0.0, 1e-6],
                [10.0, 0.0, 2e-6],
                [0.0, 10.0, 3e-6],
                [10.0, 10.0, 4e-6],
                [5.0, 5.0, 2.5e-6],
                [5.0 + 1e-7, 5.0, 2.51e-6],
            ]
            .to_vec(),
            -0.007380765522701388,
            -0.09955626059728723,
        ),
    ] {
        match tps(points) {
            Err(why) => assert!(
                why.contains("la grilla 'e20f'") && why.contains("condicionad"),
                "{name}: {why}"
            ),
            Ok(model) => {
                for (q, expected) in [([2.5, 2.5], oracle_inside), ([100.0, 100.0], oracle_far)] {
                    match model.interpolate(q[0], q[1]) {
                        Err(OgsError::InvalidModel(why)) => {
                            assert!(why.contains("fiable"), "{name}: {why}")
                        }
                        Ok(g) => assert!(
                            (g.value - expected).abs()
                                <= 1e-9 * 30.0 * expected.abs().max(1.0) / 30.0,
                            "{name} {q:?}: {} vs {expected}",
                            g.value
                        ),
                        Err(other) => panic!("{name}: {other:?}"),
                    }
                }
            }
        }
    }
}

/// Two points `d` apart in a 10 m grid, with values that differ by 0.1 (the countermodel of E20e F04).
fn close_pair(d: f64) -> Vec<[f64; 3]> {
    vec![
        [0.0, 0.0, 10.0],
        [10.0, 0.0, 20.0],
        [0.0, 10.0, 30.0],
        [10.0, 10.0, 40.0],
        [5.0, 5.0, 25.0],
        [5.0 + d, 5.0, 25.1],
    ]
}

/// Un sistema razonablemente condicionado con dos puntos cercanos (1 mm en una grilla de 10 m) es el oráculo dentro;
/// el par a 1e-4 se rechaza en la construcción. Lejos de los datos la evaluación misma cancela términos de 1e11
/// hasta 112: su redondeo está acotado por 2,5e-8 del rango, por encima de la tolerancia, así que esa consulta se
/// rechaza con su cota (el oráculo daría 112,25714869090415, a 3e-9 del rango).
#[test]
fn e20f_3_a_moderately_close_pair_is_accurate_and_a_tighter_one_is_refused() {
    let model = tps(close_pair(1e-3)).expect("1 mm in a 10 m grid is a sound system");
    for (q, expected) in [([2.5, 2.5], 2.8785367135363793), ([5.0, 5.0], 25.0)] {
        let g = model
            .interpolate(q[0], q[1])
            .unwrap_or_else(|e| panic!("{q:?}: {e:?}"));
        assert!(
            (g.value - expected).abs() <= 1e-9 * 30.0,
            "{q:?}: {} vs {expected}",
            g.value
        );
    }
    match model.interpolate(100.0, 100.0) {
        Err(OgsError::InvalidModel(why)) => assert!(why.contains("fiable"), "{why}"),
        Ok(g) => assert!((g.value - 112.25714869090415).abs() <= 1e-9 * 30.0, "{g:?}"),
        Err(other) => panic!("{other:?}"),
    }
    let err = tps(close_pair(1e-4))
        .expect_err("two points 0.1 mm apart with different values are numerically singular");
    assert!(
        err.contains("la grilla 'e20f'") && err.contains("condicionad"),
        "{err}"
    );
}

/// Los datos no cambian el condicionamiento: el mismo sistema con valores ×1e6, +1e6 o ×1e-7 da el mismo veredicto
/// que sin transformar, y las variantes aceptadas reproducen el oráculo.
#[test]
fn e20f_3_the_verdict_does_not_depend_on_the_scale_or_offset_of_the_values() {
    let base = vec![
        [0.0, 0.0, 10.0],
        [10.0, 0.0, 20.0],
        [0.0, 10.0, 30.0],
        [10.0, 10.0, 40.0],
        [5.0, 5.0, 25.0],
        [5.0 + 3e-6, 5.0, 25.1],
    ];
    let verdict = |points: Vec<[f64; 3]>| tps(points).is_err();
    assert!(verdict(base.clone()));
    assert!(verdict(
        base.iter().map(|p| [p[0], p[1], p[2] * 1e6]).collect()
    ));
    assert!(verdict(
        base.iter().map(|p| [p[0], p[1], p[2] + 1e6]).collect()
    ));
    assert!(verdict(
        base.iter().map(|p| [p[0], p[1], p[2] * 1e-7]).collect()
    ));
    assert!(verdict(
        base.iter().map(|p| [p[0], p[1], p[2] * 1e300]).collect()
    ));
    // A sound system scaled by 1e-7 (the `.max(1.0)` floor of the old residual check hid a 3 % error): the oracle.
    let points: Vec<[f64; 3]> = close_pair(1e-3)
        .iter()
        .map(|p| [p[0], p[1], p[2] * 1e-7])
        .collect();
    let model = tps(points).expect("two points 1 mm apart in a 10 m grid are sound at any scale");
    let g = model.interpolate(2.5, 2.5).unwrap();
    assert!(
        (g.value - 2.8785367135361037e-07).abs() <= 1e-9 * 3e-7,
        "{g:?}"
    );
}

/// El clúster de cuatro puntos de la sonda 3b del revisor: a 1 cm en una grilla de 10 m es el oráculo dentro y fuera;
/// a 1 mm, el interior es el oráculo y la extrapolación lejana se rechaza con su cota; a 0,1 mm se rechaza en la
/// construcción. El veredicto no depende de cómo se presenten los datos, solo de la geometría y de la cota.
#[test]
fn e20f_3_a_cluster_of_four_points_is_the_oracle_or_refused() {
    let cluster = |r: f64| {
        vec![
            [0.0, 0.0, 10.0],
            [10.0, 0.0, 20.0],
            [0.0, 10.0, 30.0],
            [10.0, 10.0, 40.0],
            [5.0, 5.0, 25.0],
            [5.0 + r, 5.0, 25.05],
            [5.0, 5.0 + r, 24.95],
            [5.0 + r, 5.0 + r, 25.1],
        ]
    };
    let model = tps(cluster(1e-2)).expect("1 cm in a 10 m grid");
    for (q, expected) in [
        ([2.5, 2.5], 16.07368563939997),
        ([20.0, 20.0], 67.1684494467966),
    ] {
        let g = model
            .interpolate(q[0], q[1])
            .unwrap_or_else(|e| panic!("{q:?}: {e:?}"));
        assert!(
            (g.value - expected).abs() <= 1e-9 * 30.0,
            "{q:?}: {} vs {expected}",
            g.value
        );
    }
    let model = tps(cluster(1e-3)).expect("1 mm in a 10 m grid");
    let g = model.interpolate(2.5, 2.5).unwrap();
    assert!((g.value - 2.6213458452398712).abs() <= 1e-9 * 30.0, "{g:?}");
    match model.interpolate(20.0, 20.0) {
        Err(OgsError::InvalidModel(why)) => assert!(why.contains("fiable"), "{why}"),
        Ok(g) => assert!((g.value - 41.20332031771772).abs() <= 1e-9 * 30.0, "{g:?}"),
        Err(other) => panic!("{other:?}"),
    }
    let err = tps(cluster(1e-4)).expect_err("0.1 mm in a 10 m grid");
    assert!(
        err.contains("la grilla 'e20f'") && err.contains("condicionad"),
        "{err}"
    );
}

/// La spline exacta de datos casi colineales puede ser enorme fuera de la recta: cinco sondeos sobre una recta y uno
/// a 1 cm dan 1034 kPa a 10 m de la recta, y a 1e-6 m dan 1e7 kPa, para datos de 10 a 60. La cota certifica que es
/// la spline del contrato (oráculo a 100 dígitos), no su sentido físico; la documentación lo dice y recomienda `tin`.
#[test]
fn e20f_2_a_line_of_boreholes_with_one_off_it_is_the_exact_spline_with_its_bound() {
    let line = |h: f64| {
        vec![
            [0.0, 0.0, 10.0],
            [25.0, 0.0, 20.0],
            [50.0, 0.0, 35.0],
            [75.0, 0.0, 45.0],
            [100.0, 0.0, 60.0],
            [50.0, h, 36.0],
        ]
    };
    let model = tps(line(1e-2)).expect("a sound system");
    for (q, expected) in [
        ([50.0, 10.0], 1034.5376861785062),
        ([25.0, 5.0], 520.1752572860244),
    ] {
        let g = model
            .interpolate(q[0], q[1])
            .unwrap_or_else(|e| panic!("{q:?}: {e:?}"));
        assert!(
            !g.inside_hull && (g.value - expected).abs() <= 1e-9 * expected.abs(),
            "{q:?}: {} vs {expected}",
            g.value
        );
    }
    let model = tps(line(1e-6)).expect("a sound system");
    let g = model.interpolate(50.0, 10.0).unwrap();
    assert!((g.value - 10000034.534111045).abs() <= 1e-9 * 1e7, "{g:?}");
}

/// Un error numérico de la spline es un `InvalidModel` que nombra la grilla, distinguible de `outside`.
#[test]
fn e20f_3_a_numerical_refusal_names_the_grid_and_is_not_an_outside_query() {
    let points = vec![
        [0.0, 0.0, 10.0],
        [10.0, 0.0, 20.0],
        [0.0, 10.0, 30.0],
        [10.0, 10.0, 40.0],
        [5.0, 5.0, 25.0],
        [5.0 + 3e-6, 5.0, 25.1],
    ];
    let err = tps(points.clone()).expect_err("numerically singular");
    assert!(err.contains("la grilla 'e20f'"), "{err}");
    assert!(
        !err.contains("fuera de la envolvente") && !err.contains("extrapola"),
        "{err}"
    );
    // The same with `outside = error`: still refused at build, never mistaken for `pore_grid_outside`.
    let err = build(PoreInterpolation::Tps, None, points).expect_err("numerically singular");
    assert!(
        err.contains("la grilla 'e20f'") && err.contains("condicionad"),
        "{err}"
    );
}
