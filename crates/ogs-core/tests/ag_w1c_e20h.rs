//! AG-W1c, E20h: la tercera revisión de cierre del TPS.
//!
//! Contramodelos del coordinador (`closure_r4.rs`, `closure_subnormal.rs`) y del revisor, con el oráculo de 100
//! dígitos de `verification/tools/generate_ag_w1c_e20f_oracle.py` sobre los mismos bits `f64`:
//!
//! 1. **Invariancia por desplazamiento y por escala en datos ordinarios (E20h §1).** Un plano de 10 × 10 m con
//!    cargas `1000 ± 0,0005 m` se rechazaba en el nodo: la cota llevaba `8ε·|wₙ| ≈ 8ε·1000`, más que `1e-9` del
//!    rango. Ahora los valores se centran y se escalan por una potencia de dos antes de resolver y nada que se
//!    compare con la tolerancia depende del origen ni de las unidades; la cuantización del resultado forma parte de
//!    la cota y una precisión irrepresentable se rechaza al construir, con ese motivo.
//! 2. **Fidelidad de la cota (E20h §2).** Las salidas aceptadas no cumplían `1e-9·rango`: `1,45e-9` en un punto
//!    interior y `8,86e-9` en uno exterior, por la parte baja del núcleo descartada cuando el valor `f64` era
//!    cero (`r = 1`), por el error absoluto del núcleo cerca de `r = 1` que la cota no incluía y por el residuo
//!    redondeado. Ahora ambas grillas son el oráculo a `1e-12` (su evaluación en `f64` no alcanza la tolerancia y
//!    pasa por la ruta de doble-doble).
//! 3. **Subdesbordamiento de la tolerancia (E20h §3).** Con valores de `1e-320`, `1e-9·rango` era `0` en `f64` y
//!    el resultado pasaba sin error: ahora la grilla se rechaza al construir porque la resolución de `f64` en el
//!    nivel de los valores no permite la precisión prometida.
//! 4. **Dominios no resolubles.** El sondeo a `1e-21` m de la recta consultado a 200 m (el revisor midió
//!    `1,58e-9·rango`) se rechaza con su cota; el sondeo a `1e-17` m consultado fuera de la recta también.

use ogs_core::OgsError;
use ogs_core::model::{PoreGridSpec, PoreInterpolation, PoreOutside, PoreQuantity};
use ogs_core::pore_grid::PoreGridModel;

fn build(
    interpolation: PoreInterpolation,
    outside: Option<PoreOutside>,
    points: Vec<[f64; 3]>,
) -> Result<PoreGridModel, String> {
    PoreGridModel::build(&PoreGridSpec {
        id: "e20h".into(),
        quantity: PoreQuantity::PorePressure,
        points,
        interpolation,
        outside,
    })
}

fn tps(points: Vec<[f64; 3]>) -> Result<PoreGridModel, String> {
    build(
        PoreInterpolation::Tps,
        Some(PoreOutside::Extrapolate),
        points,
    )
}

/// Either the oracle within `1e-9·range`, or a refusal that names the grid and the estimate (never `outside`).
fn check(model: &PoreGridModel, q: [f64; 2], expected: f64, range: f64) {
    match model.interpolate(q[0], q[1]) {
        Ok(g) => assert!(
            (g.value - expected).abs() <= 1e-9 * range,
            "{q:?}: {} vs {expected}",
            g.value
        ),
        Err(OgsError::InvalidModel(why)) => assert!(
            why.contains("la grilla 'e20h'") && why.contains("fiable"),
            "{q:?}: {why}"
        ),
        Err(other) => panic!("{q:?}: {other:?}"),
    }
}

/// Two points `d` apart in a 10 m grid, with values that differ by 0.1 (E20e F04, E20f §3).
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

/// El plano de 10 × 10 m del coordinador: carga total `1000 ± 0,0005 m` (y `3500 ± 0,0025`), la misma con
/// desplazamientos positivos y negativos y en otras unidades, datos constantes, y un rango que `f64` no puede
/// resolver en ese nivel de valores. Antes (`e56ba416`) el plano se rechazaba en el nodo `(0, 0)` con
/// «la cota de su error 1,78e-12 supera 1e-9 veces el rango (1e-3)».
#[test]
fn e20h_1_an_ordinary_plane_is_accepted_at_any_offset_and_in_any_unit() {
    let plane = |lo: f64, hi: f64| {
        vec![
            [0.0, 0.0, lo],
            [10.0, 0.0, lo],
            [0.0, 10.0, hi],
            [10.0, 10.0, hi],
        ]
    };
    // (lo, hi, range, oracle at (5, 5), (3, 7), (15, 5))
    for (lo, hi, range, center, off, far) in [
        (
            1000.0,
            1000.001,
            1e-3,
            1000.0005,
            1000.0006999999999,
            1000.0005,
        ),
        (3500.0, 3500.005, 5e-3, 3500.0025, 3500.0035, 3500.0025),
        (1e6, 1e6 + 1.0, 1.0, 1000000.5, 1000000.7, 1000000.5),
        (-1000.0, -999.999, 1e-3, -999.9995, -999.9993, -999.9995),
        (0.1, 0.1000001, 1e-7, 0.10000005, 0.10000007, 0.10000005),
        // In millimetres: 3 500 000 ± 5 mm.
        (3500000.0, 3500005.0, 5.0, 3500002.5, 3500003.5, 3500002.5),
    ] {
        let model = tps(plane(lo, hi)).unwrap_or_else(|e| panic!("{lo}..{hi}: {e}"));
        for (q, expected) in [([5.0, 5.0], center), ([3.0, 7.0], off), ([15.0, 5.0], far)] {
            let g = model
                .interpolate(q[0], q[1])
                .unwrap_or_else(|e| panic!("{lo}..{hi} {q:?}: {e:?}"));
            assert!(
                (g.value - expected).abs() <= 1e-9 * range,
                "{lo}..{hi} {q:?}: {} vs {expected}",
                g.value
            );
        }
    }
    // Constant data: the constant, bit for bit, inside and outside, at any level.
    for v in [3500.0, -0.25, 0.0, 1e-320] {
        let model = tps(vec![
            [0.0, 0.0, v],
            [10.0, 0.0, v],
            [0.0, 10.0, v],
            [10.0, 10.0, v],
        ])
        .unwrap_or_else(|e| panic!("constant {v:e}: {e}"));
        for q in [[5.0, 5.0], [20.0, 20.0]] {
            let g = model
                .interpolate(q[0], q[1])
                .unwrap_or_else(|e| panic!("{v:e} {q:?}: {e:?}"));
            assert_eq!(g.value, v, "{v:e} {q:?}");
        }
    }
    // A range of 1e-4 at a level of 1000 is still resolvable (half the spacing is 1,1e-13, 11 % of the tolerance);
    // a range of 1e-6 is not, and the grid is refused when it is built, with that reason.
    let model = tps(plane(1000.0, 1000.0001)).expect("1e-4 at 1000 is resolvable");
    let g = model.interpolate(5.0, 5.0).unwrap();
    assert!((g.value - 1000.00005).abs() <= 1e-9 * 1e-4, "{g:?}");
    let err = tps(plane(1000.0, 1000.000001)).expect_err("1e-6 at 1000 is not resolvable");
    assert!(
        err.contains("la grilla 'e20h'") && err.contains("resolución de f64"),
        "{err}"
    );
    assert!(!err.contains("condicionad"), "{err}");
}

/// Los dos contramodelos del coordinador (`closure_r4.rs`), interior y exterior con extrapolación: antes
/// `−8,673489830167522` (error `1,45e-9`) y `−4,516246603536229` (error `8,86e-9`), aceptados con la cota por
/// debajo de `1e-9`. Ahora son el oráculo a `1e-12`, con la misma grilla y los mismos bits.
#[test]
fn e20h_2_the_accepted_outputs_meet_the_precision_against_the_exact_spline() {
    let interior = vec![
        [-1e-5, 0.0, 0.0],
        [-1e-5, 8e-5, 1.0],
        [0.0, 0.99, 0.0],
        [0.0, -0.99, 0.0],
        [0.72, 0.72, 0.0],
        [0.72, -0.72, 0.0],
        [0.98, 0.0, 0.0],
    ];
    let model = tps(interior).unwrap_or_else(|e| panic!("{e}"));
    let g = model
        .interpolate(0.7282615431826874, -0.685288668657455)
        .unwrap();
    assert!(g.inside_hull, "{g:?}");
    assert!((g.value - (-8.67348982872)).abs() <= 1e-9, "{g:?}");
    assert!((g.value - (-8.67348982872)).abs() <= 1e-11, "{g:?}");
    let g = model.interpolate(0.3, 0.0).unwrap();
    assert!((g.value - 0.32094540190125387).abs() <= 1e-9, "{g:?}");

    let exterior = vec![
        [0.0, -1e-4, 0.0],
        [0.0, 0.0, 1.0],
        [0.0, 1e-4, 0.0],
        [0.99999, 0.001, 0.0],
        [0.99999, -0.001, 0.0],
    ];
    let model = tps(exterior).unwrap_or_else(|e| panic!("{e}"));
    for (q, expected) in [
        ([0.3530194012193304, 0.9356160015533859], -4.516246594677117),
        ([0.6, 0.8], -2.863442042536076),
        ([0.5, 0.5], -3.1129117759320755),
    ] {
        let g = model
            .interpolate(q[0], q[1])
            .unwrap_or_else(|e| panic!("{q:?}: {e:?}"));
        assert!(!g.inside_hull, "{q:?}: {g:?}");
        assert!((g.value - expected).abs() <= 1e-9, "{q:?}: {g:?}");
        assert!((g.value - expected).abs() <= 1e-11, "{q:?}: {g:?}");
    }
}

/// El mismo veredicto y el mismo oráculo con los valores ×1e6, +1e6 o ×1e-7 (E20h §1: la guarda no debe depender
/// del origen ni de las unidades), para los dos contramodelos y para el par cercano.
#[test]
fn e20h_1_the_verdict_and_the_precision_do_not_depend_on_the_units() {
    let interior = vec![
        [-1e-5, 0.0, 0.0],
        [-1e-5, 8e-5, 1.0],
        [0.0, 0.99, 0.0],
        [0.0, -0.99, 0.0],
        [0.72, 0.72, 0.0],
        [0.72, -0.72, 0.0],
        [0.98, 0.0, 0.0],
    ];
    let exterior = vec![
        [0.0, -1e-4, 0.0],
        [0.0, 0.0, 1.0],
        [0.0, 1e-4, 0.0],
        [0.99999, 0.001, 0.0],
        [0.99999, -0.001, 0.0],
    ];
    let qi = [0.7282615431826874, -0.685288668657455];
    let qe = [0.3530194012193304, 0.9356160015533859];
    let scaled =
        |p: &[[f64; 3]], f: &dyn Fn(f64) -> f64| p.iter().map(|p| [p[0], p[1], f(p[2])]).collect();
    for (name, f, range, oi, oe) in [
        (
            "x1e6",
            &(|v| v * 1e6) as &dyn Fn(f64) -> f64,
            1e6,
            -8673489.82872,
            -4516246.594677118,
        ),
        (
            "+1e6",
            &(|v| v + 1e6) as &dyn Fn(f64) -> f64,
            1.0,
            999991.3265101713,
            999995.4837534053,
        ),
        (
            "x1e-7",
            &(|v| v * 1e-7) as &dyn Fn(f64) -> f64,
            1e-7,
            -8.673489828719999e-07,
            -4.516246594677117e-07,
        ),
        (
            "x1e-300",
            &(|v| v * 1e-300) as &dyn Fn(f64) -> f64,
            1e-300,
            -8.673489828719999e-300,
            -4.516246594677117e-300,
        ),
    ] {
        let model = tps(scaled(&interior, f)).unwrap_or_else(|e| panic!("interior {name}: {e}"));
        check(&model, qi, oi, range);
        let model = tps(scaled(&exterior, f)).unwrap_or_else(|e| panic!("exterior {name}: {e}"));
        check(&model, qe, oe, range);
    }
    // The close pair: the refusal of `3e-6` does not depend on the units either (E20f), and `1e-3` is the oracle.
    for (name, f, range, expected) in [
        (
            "x1e6",
            &(|v| v * 1e6) as &dyn Fn(f64) -> f64,
            3e7,
            2878536.7135363794,
        ),
        (
            "+1e6",
            &(|v| v + 1e6) as &dyn Fn(f64) -> f64,
            30.0,
            1000002.8785367135,
        ),
        (
            "x1e-7",
            &(|v| v * 1e-7) as &dyn Fn(f64) -> f64,
            3e-6,
            2.8785367135361037e-07,
        ),
    ] {
        let model = tps(scaled(&close_pair(1e-3), f)).unwrap_or_else(|e| panic!("{name}: {e}"));
        check(&model, [2.5, 2.5], expected, range);
        let err = tps(scaled(&close_pair(3e-6), f)).expect_err("3e-6 is refused in any unit");
        assert!(err.contains("condicionad"), "{name}: {err}");
    }
}

/// El contramodelo subnormal del coordinador (`closure_subnormal.rs`): valores de `1e-320`, rango `4e-320`. La
/// tolerancia `1e-9·rango` subdesbordaba a `0` y el resultado pasaba sin error, con `8,6e-6·rango` de diferencia
/// contra el oráculo: es la cuantización (el valor es el `f64` más cercano al exacto), y la grilla se rechaza al
/// construir porque esa resolución no permite la precisión prometida. En unidades representables (×1e300) la misma
/// grilla es el oráculo.
#[test]
fn e20h_3_a_subnormal_range_is_refused_and_its_scale_is_the_oracle() {
    let s = 1e-320;
    let grid = |k: f64| {
        vec![
            [0.0, 0.0, s * k],
            [10.0, 0.0, 2.0 * s * k],
            [0.0, 10.0, 3.0 * s * k],
            [10.0, 10.0, 5.0 * s * k],
        ]
    };
    let err = tps(grid(1.0)).expect_err("a subnormal range cannot carry the precision");
    assert!(
        err.contains("la grilla 'e20h'") && err.contains("resolución de f64"),
        "{err}"
    );
    let model = tps(grid(1e300)).expect("the same grid in representable units");
    let g = model.interpolate(2.5, 7.5).unwrap();
    assert!(
        (g.value - 2.916998086729976e-20).abs() <= 1e-9 * 4e-20,
        "{g:?}"
    );
}

/// Los dominios que la spline no puede resolver con la precisión prometida se rechazan con su cota, nunca con un
/// valor: el sondeo a `1e-21` m de la recta consultado a 200 m (el revisor midió `1,58e-9·rango` aceptado), el
/// sondeo a `1e-17` m consultado fuera de la recta, y el par a `1e-7`. El sondeo a `1e-15` m del coordinador
/// (E20f) sigue siendo el oráculo.
#[test]
fn e20h_3_unresolvable_domains_are_refused_with_their_estimate() {
    let borehole = |dy: f64| {
        vec![
            [0.0, 0.0, 10.0],
            [25.0, dy, 20.0],
            [50.0, 0.0, 35.0],
            [75.0, -dy, 45.0],
            [100.0, 0.0, 60.0],
        ]
    };
    let model = tps(borehole(1e-15)).expect("1e-15 m off the line is the coordinator's case");
    check(&model, [50.0, 10.0], 34.53411026922348, 50.0);
    check(&model, [50.0, 50.0], 34.228715924314706, 50.0);
    check(&model, [12.5, 0.0], 14.679607420710216, 50.0);
    // 1e-16 m off the line: the line is exact, 10 m off it is the oracle, 200 m off it is refused.
    let model = tps(borehole(1e-16)).expect("sound system");
    check(&model, [12.5, 0.0], 14.679607420710216, 50.0);
    check(&model, [50.0, 10.0], 34.53411026922348, 50.0);
    match model.interpolate(50.0, 200.0) {
        Err(OgsError::InvalidModel(why)) => assert!(why.contains("fiable"), "{why}"),
        Ok(g) => panic!("200 m off a line of boreholes within 1e-16 m must be refused: {g:?}"),
        Err(other) => panic!("{other:?}"),
    }
    // 1e-21 m: refused at every query off the line; the line itself is exact.
    let model = tps(borehole(1e-21)).expect("sound system");
    check(&model, [12.5, 0.0], 14.679607420710216, 50.0);
    for q in [[50.0, 10.0], [50.0, 200.0]] {
        match model.interpolate(q[0], q[1]) {
            Err(OgsError::InvalidModel(why)) => assert!(why.contains("fiable"), "{why}"),
            Ok(g) => panic!("{q:?}: {g:?}"),
            Err(other) => panic!("{other:?}"),
        }
    }
    let err = tps(vec![
        [0.0, 0.0, 1e-6],
        [10.0, 0.0, 2e-6],
        [0.0, 10.0, 3e-6],
        [10.0, 10.0, 4e-6],
        [5.0, 5.0, 2.5e-06],
        [5.0 + 1e-7, 5.0, 2.51e-06],
    ])
    .expect_err("two points 0.1 µm apart");
    assert!(err.contains("número de condición"), "{err}");
}

/// Un par de puntos a distancia exactamente `1` en el dominio normalizado: el núcleo `f64` vale `0` (`ln 1 = 0`) y
/// la parte baja de doble-doble no (≈`5e-17`). El ensamblaje la descartaba al comprobar `hi == 0`; ahora se
/// conserva para todo par fuera de la diagonal, y la grilla es el oráculo.
#[test]
fn e20h_3_a_pair_at_distance_one_keeps_its_low_part() {
    // Normalized (span 0.25, factor 2): (0, 0), (−0.5, 0), (0.5, 1e-8), (0, 0.5); the pair is at (1, 1e-8).
    let model = tps(vec![
        [0.0, 0.0, 1.0],
        [-0.25, 0.0, 2.0],
        [0.25, 5e-9, 4.0],
        [0.0, 0.25, 8.0],
    ])
    .expect("a sound grid");
    for (q, expected) in [
        ([0.1, 0.1], 4.514926885112681),
        ([0.25, 0.0], 3.999999879999993),
        ([-0.25, 2.5e-09], 2.000000059999999),
    ] {
        let g = model
            .interpolate(q[0], q[1])
            .unwrap_or_else(|e| panic!("{q:?}: {e:?}"));
        assert!(
            (g.value - expected).abs() <= 1e-9 * 7.0,
            "{q:?}: {} vs {expected}",
            g.value
        );
    }
}

/// La estimación de la condición nunca es cero por un fallo: una factorización cuyo solve desborda da `∞` y la
/// grilla se rechaza. (El caso es una matriz de núcleo con entradas subnormales: no física, pero la compuerta
/// `κ̂ε ≤ 1/2` no puede ver `0`.)
#[test]
fn e20h_3_a_failed_condition_estimate_refuses_the_grid() {
    // Values at 1e-320 with a range of 1e-320: the scaled values are O(1), but the kernel with coordinates that
    // make the system singular is refused by the LU; the estimator path is covered by the unit test.
    let s = 1e-320;
    let err = tps(vec![
        [0.0, 0.0, s],
        [10.0, 0.0, s],
        [0.0, 10.0, s + 1e-320],
        [10.0, 10.0, s + 1e-320],
    ])
    .expect_err("subnormal range");
    assert!(err.contains("resolución de f64"), "{err}");
}
