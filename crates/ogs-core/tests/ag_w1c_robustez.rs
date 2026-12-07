//! AG-W1c, E20d (contrato `briefs/10_CONTRATOS_AG.md`, «E20d · Robustez de grillas»): los contramodelos confirmados por
//! las sondas del coordinador contra el commit `9a0b7693` y sus regresiones.
//!
//! Los contramodelos E20d se probaron contra la implementación original; las pruebas adicionales cubren errores
//! explícitos y casos extremos descubiertos durante la corrección.
//!
//! | Enmienda | Contramodelo | Qué se prueba |
//! |---|---|---|
//! | E20d §1 | ceros de signo mixto | una grilla válida no se rechaza; un duplicado `-0.0`/`+0.0` se rechaza por su nombre |
//! | E20d §2 | envolvente curva de 147 puntos | el tope de flips no rechaza una envolvente válida |
//! | E20d §3 | triángulo esquirla | el nodo devuelve su valor finito, nunca `NaN` con `inside_hull` |
//! | E20d §4 | escala `1e78` y `1e155` | sin desborde silencioso ni cocirculares por `NaN` |
//! | E20d §5 | grilla que no se puede construir | `InvalidModel` descriptivo, nunca `panic!` |

use ogs_core::model::{PoreGridSpec, PoreInterpolation, PoreQuantity};
use ogs_core::pore_grid::PoreGridModel;
use ogs_core::{OgsError, prepare};
use serde_json::{Value, json};

/// The grid of the countermodels.
fn build(interpolation: PoreInterpolation, points: Vec<[f64; 3]>) -> Result<PoreGridModel, String> {
    PoreGridModel::build(&PoreGridSpec {
        id: "repro".to_string(),
        quantity: PoreQuantity::PorePressure,
        points,
        interpolation,
        outside: None,
    })
}

fn bits(v: f64) -> u64 {
    v.to_bits()
}

// ------------------------------------------------------------------------------------------------- E20d §1

/// Contramodelo 1 (W1C-01): una grilla válida que mezcla `-0.0` y `+0.0` en `x`. `sort_by(total_cmp)` ordena
/// `-0.0 < +0.0`, rompe la contigüidad por `x` que exige la cadena monótona de Andrew y deja la envolvente corrupta:
/// `tin` se rechaza con «el punto (0, 0) cae fuera de la triangulación» y `tps` marca su propio nodo fuera.
#[test]
fn e20d_1_a_valid_grid_with_mixed_signed_zeros_is_built_and_its_hull_is_right() {
    let pts = vec![
        [-0.0, 10.0, 1.0],
        [0.0, 0.0, 2.0],
        [0.0, 5.0, 3.0],
        [10.0, 5.0, 4.0],
    ];
    let tin = build(PoreInterpolation::Tin, pts.clone());
    assert!(
        tin.is_ok(),
        "TIN rechazó una grilla válida con ceros de signo mixto: {:?}",
        tin.as_ref().err()
    );
    let tin = tin.unwrap();
    for p in &pts {
        let g = tin.interpolate(p[0], p[1]).unwrap();
        assert!(g.inside_hull, "el nodo ({}, {}) está dentro", p[0], p[1]);
        assert_eq!(
            bits(g.value),
            bits(p[2]),
            "el nodo ({}, {}) da {} en vez de {}",
            p[0],
            p[1],
            g.value,
            p[2]
        );
    }
    // El interior real también: el centro del cuadrilátero.
    let mid = tin.interpolate(4.0, 5.0).unwrap();
    assert!(mid.inside_hull, "el interior (4, 5) está dentro: {mid:?}");
    assert!(
        mid.value.is_finite(),
        "el interior da un valor finito: {mid:?}"
    );

    let tps = build(PoreInterpolation::Tps, pts.clone()).expect("TPS acepta la grilla válida");
    let node = tps.interpolate(0.0, 0.0).unwrap();
    assert!(
        node.inside_hull,
        "TPS marcó su propio nodo (0, 0) fuera de la envolvente: {node:?}"
    );
    assert!(
        tps.interpolate(2.0, 2.5).unwrap().inside_hull,
        "TPS marcó un punto interior fuera de la envolvente"
    );
    assert!(!tps.interpolate(-1.0, 5.0).unwrap().inside_hull);
}

/// El signo del cero no cambia el resultado: la misma grilla con `+0.0` da los mismos bits.
#[test]
fn e20d_1_the_sign_of_zero_does_not_change_the_result() {
    let negative = vec![
        [-0.0, 10.0, 1.0],
        [-0.0, 0.0, 2.0],
        [-0.0, 5.0, 3.0],
        [10.0, 5.0, 4.0],
    ];
    let positive: Vec<[f64; 3]> = negative
        .iter()
        .map(|p| [p[0] + 0.0, p[1] + 0.0, p[2]])
        .collect();
    for interpolation in [PoreInterpolation::Tin, PoreInterpolation::Tps] {
        let a = build(interpolation, negative.clone()).expect("la grilla con -0.0 es válida");
        let b = build(interpolation, positive.clone()).expect("la grilla con +0.0 es válida");
        for q in [[0.0, 0.0], [4.0, 5.0], [2.5, 2.5], [7.0, 5.0], [-1.0, 5.0]] {
            let (ga, gb) = (
                a.interpolate(q[0], q[1]).unwrap(),
                b.interpolate(q[0], q[1]).unwrap(),
            );
            assert_eq!(
                (bits(ga.value), ga.inside_hull),
                (bits(gb.value), gb.inside_hull),
                "{interpolation:?} en ({}, {}): {ga:?} vs {gb:?}",
                q[0],
                q[1]
            );
        }
    }
}

/// Contramodelo 1b: `(-0.0, 1)` y `(0, 1)` son el mismo punto; separados por `(0, 0)` en el orden de `total_cmp`,
/// el `windows(2)` no los ve y la grilla pasa la validación con un duplicado.
#[test]
fn e20d_1_a_duplicate_through_the_sign_of_zero_is_rejected_by_its_name() {
    let pts = vec![
        [-0.0, 1.0, 10.0],
        [0.0, 0.0, 20.0],
        [0.0, 1.0, 30.0],
        [1.0, 0.0, 40.0],
    ];
    let err = build(PoreInterpolation::Tin, pts.clone())
        .expect_err("los dos puntos con el mismo (x, y) se rechazan");
    assert!(
        err.contains("mismo (x, y)"),
        "el rechazo debe nombrar el duplicado, no la triangulación: {err}"
    );
    // Y la validación del documento dice lo mismo (coherencia `pore::validate` ↔ `build`).
    let doc = doc_with_grid("tin", &pts);
    let model: ogs_core::model::Model = serde_json::from_value(doc).unwrap();
    let why = ogs_core::loads::validate_document(&model)
        .expect_err("la validación también rechaza el duplicado");
    let text = format!("{why:?}");
    assert!(
        text.contains("mismo (x, y)"),
        "la validación debe nombrar el duplicado: {text}"
    );
}

// ------------------------------------------------------------------------------------------------- E20d §2

/// Contramodelo 2 (W1C-02): 147 puntos sobre `y = −x²`. El abanico desde `hull[0]` necesita 10 440 flips y el tope
/// lineal `64·(T+1)+1024 = 10 368` rechaza una envolvente perfectamente válida (y `PoreModel::from_model` hace
/// `panic!`).
#[test]
fn e20d_2_a_curved_hull_of_147_points_is_triangulated() {
    let pts: Vec<[f64; 3]> = (0..147)
        .map(|k| {
            let x = -((146 - k) as f64);
            [x, -x * x, 10.0]
        })
        .collect();
    let tin = build(PoreInterpolation::Tin, pts.clone());
    assert!(
        tin.is_ok(),
        "TIN rechazó una envolvente convexa válida de 147 puntos: {:?}",
        tin.as_ref().err()
    );
    let tin = tin.unwrap();
    for p in pts.iter().step_by(7) {
        let g = tin.interpolate(p[0], p[1]).unwrap();
        assert!(g.inside_hull, "el nodo ({}, {}) está dentro", p[0], p[1]);
        assert_eq!(bits(g.value), bits(p[2]), "el nodo ({}, {})", p[0], p[1]);
    }
}

// ------------------------------------------------------------------------------------------------- E20d §3

#[test]
fn e20d_3_an_interior_query_close_to_a_vertex_is_not_classified_as_outside() {
    let tin = build(
        PoreInterpolation::Tin,
        vec![[0.0, 0.0, 1.0], [1.0, 0.0, 1.0], [0.0, 1.0, 1.0]],
    )
    .unwrap();
    let g = tin.interpolate(1e-100, 0.25).unwrap();
    assert!(g.inside_hull && g.value.is_finite(), "{g:?}");
}

#[test]
fn e20d_3_subnormal_interior_query_must_not_masquerade_as_outside() {
    let tin = build(
        PoreInterpolation::Tin,
        vec![[0.0, 0.0, 1.0], [1.0, 0.0, 1.0], [0.0, 1.0, 1.0]],
    )
    .unwrap();
    let err = tin.interpolate(1e-320, 0.25).unwrap_err();
    assert!(
        matches!(err, OgsError::InvalidModel(ref why) if why.contains("repro") && why.contains("numérico")),
        "{err:?}"
    );
    assert!(matches!(
        tin.pressure(9.81, 1e-320, 0.25),
        Err(OgsError::InvalidModel(_))
    ));
}

#[test]
fn e20d_3_large_finite_values_do_not_overflow_inside_tin() {
    let tin = build(
        PoreInterpolation::Tin,
        vec![[-1.9, -1.9, 1e308], [1.9, -1.9, 1e308], [-1.9, 1.9, 1e308]],
    )
    .unwrap();
    let g = tin.interpolate(-0.5, -0.5).unwrap();
    assert!(g.inside_hull && g.value.is_finite(), "{g:?}");
    assert!((g.value / 1e308 - 1.0).abs() < 1e-12, "{g:?}");
}

#[test]
fn e20d_3_pressure_conversion_overflow_is_an_error() {
    let grid = PoreGridModel::build(&PoreGridSpec {
        id: "overflow".into(),
        quantity: PoreQuantity::PressureHead,
        interpolation: PoreInterpolation::Tin,
        outside: None,
        points: vec![[0.0, 0.0, 1e308], [1.0, 0.0, 1e308], [0.0, 1.0, 1e308]],
    })
    .unwrap();
    let result = grid.pressure(9.81, 0.25, 0.25);
    assert!(
        matches!(result, Err(OgsError::InvalidModel(ref why)) if why.contains("overflow")),
        "{result:?}"
    );
}

#[test]
#[ignore = "performance probe: run explicitly in release"]
fn performance_tps_2000() {
    let points: Vec<[f64; 3]> = (0..2000)
        .map(|i| {
            let x = (i % 50) as f64 + ((i * 7 % 13) as f64) * 0.001;
            let y = (i / 50) as f64 + ((i * 11 % 17) as f64) * 0.001;
            [x, y, 20.0 + 0.1 * x + 0.2 * y + (x * 0.2).sin()]
        })
        .collect();
    let start = std::time::Instant::now();
    let grid = build(PoreInterpolation::Tps, points).unwrap();
    println!("TPS 2000 build: {:.3}s", start.elapsed().as_secs_f64());
    assert!(grid.interpolate(10.0, 10.0).unwrap().value.is_finite());
}

#[test]
#[ignore = "performance probe: run explicitly in release"]
fn performance_tin_2500() {
    let points: Vec<[f64; 3]> = (0..2500)
        .map(|i| {
            let x = (i % 50) as f64;
            let y = (i / 50) as f64;
            [x, y, 10.0 + 0.1 * x + 0.2 * y]
        })
        .collect();
    let start = std::time::Instant::now();
    let grid = build(PoreInterpolation::Tin, points).unwrap();
    let built = start.elapsed().as_secs_f64();
    let start = std::time::Instant::now();
    for i in 0..1000 {
        let x = 0.3 + (i % 48) as f64;
        let y = 0.7 + ((i * 13) % 48) as f64;
        assert!(grid.interpolate(x, y).unwrap().inside_hull);
    }
    println!(
        "TIN 2500 build: {built:.3}s; 1000 queries: {:.3}s",
        start.elapsed().as_secs_f64()
    );
}

/// Contramodelo 3 (W1C-03): un triángulo esquirla donde `exact::orient2d` da `+2u² > 0` pero `orient_f64` se anula
/// por cancelación. La consulta del nodo `(0, 0)` devolvía `NaN` con `inside_hull = true`.
#[test]
fn e20d_3_a_sliver_triangle_gives_the_value_of_its_node() {
    let u = f64::EPSILON;
    let pts = vec![
        [-(1.0 + u), -(1.0 + 3.0 * u), 10.0],
        [0.0, 0.0, 20.0],
        [1.0 + 2.0 * u, 1.0 + 4.0 * u, 30.0],
        [0.0, 10.0, 50.0],
    ];
    let tin = build(PoreInterpolation::Tin, pts.clone()).expect("la grilla es válida");
    let g = tin.interpolate(0.0, 0.0).unwrap();
    assert!(g.inside_hull, "el nodo (0, 0) está dentro: {g:?}");
    assert!(
        g.value.is_finite(),
        "ningún punto interior válido devuelve NaN: {g:?}"
    );
    assert_eq!(bits(g.value), bits(20.0), "el nodo da su valor: {g:?}");
    // Los otros nodos también.
    for p in &pts {
        let g = tin.interpolate(p[0], p[1]).unwrap();
        assert!(g.inside_hull && g.value.is_finite(), "el nodo {p:?}: {g:?}");
        assert_eq!(bits(g.value), bits(p[2]), "el nodo {p:?}");
    }
    // Y ningún punto interior del esquirla devuelve un valor no finito.
    for t in [0.25_f64, 0.5, 0.75] {
        let q = [
            t * pts[0][0] + (1.0 - t) * pts[2][0],
            t * pts[0][1] + (1.0 - t) * pts[2][1],
        ];
        let g = tin.interpolate(q[0], q[1]).unwrap();
        assert!(
            g.value.is_finite(),
            "el punto del esquirla ({}, {}) da {g:?}",
            q[0],
            q[1]
        );
    }
}

// ------------------------------------------------------------------------------------------------- E20d §4

/// Contramodelo 4 (W1C-04): coordenadas de `2e78`. `incircle` multiplica términos de grado 4 que desbordan a `inf`
/// desde `M ≈ 2,3e76`; `exact::sign` ignora el `NaN` y devuelve `0` (cocircular), así que falta el flip y la
/// triangulación deja de ser Delaunay: el punto medio da 45 en vez de 50.
#[test]
fn e20d_4_a_grid_at_the_scale_of_1e78_interpolates_fifty() {
    let pts = vec![
        [0.0, 0.0, 0.0],
        [2e78, 0.0, 0.0],
        [2e78, 1e78, 100.0],
        [0.0, 0.9e78, 100.0],
    ];
    let tin = build(PoreInterpolation::Tin, pts.clone()).expect("la grilla es válida");
    let g = tin.interpolate(1e78, 0.45e78).unwrap();
    assert!(g.inside_hull, "(1e78, 0.45e78) está dentro: {g:?}");
    assert!(
        (g.value - 50.0).abs() <= 1e-9,
        "la diagonal Delaunay da 50 en el punto medio: {g:?}"
    );
}

/// Contramodelo 5 (W1C-05): la spline en coordenadas de `1e155`. El núcleo `r²·ln r` desborda y `all_collinear` de
/// `pore::validate` desborda `reach²`, así que la grilla se rechazaba como «colineal».
#[test]
fn e20d_4_the_spline_at_the_scale_of_1e155_is_not_rejected_as_collinear() {
    let pts = vec![
        [0.0, 0.0, 1.0],
        [1e155, 0.0, 2.0],
        [0.0, 1e155, 3.0],
        [1e155, 1e155, 4.0],
    ];
    match build(PoreInterpolation::Tps, pts.clone()) {
        Ok(tps) => {
            for p in &pts {
                let g = tps.interpolate(p[0], p[1]).unwrap();
                assert!(g.value.is_finite(), "el nodo {p:?} da {g:?}");
                assert!(
                    (g.value - p[2]).abs() <= 1e-6 * p[2].abs().max(1.0),
                    "el nodo {p:?} da {} en vez de {}",
                    g.value,
                    p[2]
                );
            }
        }
        Err(why) => {
            // E20d §4: rechazo explícito y descriptivo, nunca un motivo falso ni un pánico.
            assert!(
                why.contains("la grilla 'repro'"),
                "el rechazo nombra la grilla: {why}"
            );
            assert!(
                !why.contains("sobre una recta") && !why.contains("colineales"),
                "el rechazo no puede acusar colinealidad: {why}"
            );
        }
    }
    // La validación del documento tampoco la acusa de colineal.
    let doc = doc_with_grid("tps", &pts);
    let model: ogs_core::model::Model = serde_json::from_value(doc).unwrap();
    if let Err(why) = ogs_core::loads::validate_document(&model) {
        let text = format!("{why:?}");
        assert!(
            !text.contains("sobre una recta") && !text.contains("colineales"),
            "la validación no puede acusar colinealidad: {text}"
        );
    }
}

// ------------------------------------------------------------------------------------------------- E20d §5

/// Contramodelo 6 (E20d §5): una grilla que la validación acepta y que no se puede construir debe propagarse como
/// error de modelo descriptivo, nunca como `panic!`.
#[test]
fn e20d_5_a_grid_that_cannot_be_built_is_a_model_error_and_never_a_panic() {
    // Cuatro puntos válidos (finitos, sin duplicados, no colineales) cuyos valores desbordan al combinarse: la
    // validación del documento los acepta y el sistema de la spline no se puede resolver.
    let pts = vec![
        [0.0, 0.0, 1.0e308],
        [1.0, 0.0, -1.0e308],
        [0.0, 1.0, 1.0e308],
        [1.0, 1.0, -1.0e308],
    ];
    let doc = doc_with_grid("tps", &pts);
    let model: ogs_core::model::Model = serde_json::from_value(doc).unwrap();
    // La validación pasa: el fallo solo puede venir de la construcción de la grilla.
    ogs_core::loads::validate_document(&model)
        .expect("la validación acepta los puntos; el fallo es de la construcción");
    let outcome = std::panic::catch_unwind(|| prepare(&model));
    match outcome {
        Ok(Err(OgsError::InvalidModel(why))) => {
            assert!(
                why.contains("la grilla 'g'"),
                "el error nombra la grilla: {why}"
            );
        }
        Ok(Err(other)) => panic!("se esperaba InvalidModel, llegó {other:?}"),
        Ok(Ok(_)) => panic!("una grilla que no se puede construir no puede preparar el modelo"),
        Err(_) => panic!("PoreModel::from_model hizo panic! en vez de propagar el error"),
    }
}

#[test]
fn transformed_cases_match_independent_scipy() {
    let mut cases: Vec<Value> =
        serde_json::from_str(include_str!("data/ag_w1c_scipy.json")).unwrap();
    let utm: Vec<Value> = serde_json::from_str(include_str!("data/ag_w1c_utm_scipy.json")).unwrap();
    cases.extend(utm);
    for case in &cases {
        let name = case["name"].as_str().unwrap();
        let points: Vec<[f64; 3]> = serde_json::from_value(case["points"].clone()).unwrap();
        let queries: Vec<[f64; 2]> = serde_json::from_value(case["queries"].clone()).unwrap();
        let expected: Vec<f64> = serde_json::from_value(case["expected"].clone()).unwrap();
        let mode = match case["method"].as_str().unwrap() {
            "tin" => PoreInterpolation::Tin,
            "tps" => PoreInterpolation::Tps,
            other => panic!("unexpected method {other}"),
        };
        let grid = build(mode, points).unwrap();
        for (q, expected) in queries.iter().zip(expected) {
            let got = grid.interpolate(q[0], q[1]).unwrap();
            assert!(
                got.inside_hull && got.value.is_finite(),
                "{name}: {q:?}: {got:?}"
            );
            assert!(
                (got.value - expected).abs() <= 1e-9 * expected.abs().max(1.0),
                "{name}: {q:?}: {} vs {expected}",
                got.value
            );
        }
    }
}

// ------------------------------------------------------------------------------------------------- utilidades

/// Un documento v0.10 mínimo con una grilla de presión que usa el material.
fn doc_with_grid(interpolation: &str, points: &[[f64; 3]]) -> Value {
    let pts: Vec<Value> = points.iter().map(|p| json!([p[0], p[1], p[2]])).collect();
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [{"id": "soil", "name": "Soil", "model": "mohr_coulomb",
                       "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6,
                       "pore_grid": "g"}],
        "regions": [{"material": "soil", "polygon": [[20,20],[20,25],[30,25],[50,35],[70,35],[70,20]]}],
        "water": {"unit_weight": 9.81,
                  "piezometric_line": [[20,23],[30,23.5],[50,29],[70,30]],
                  "pore_grids": [{"id": "g", "quantity": "pore_pressure",
                                  "interpolation": interpolation, "points": pts}]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 50, "tolerance": 1e-12, "max_iterations": 2000,
                     "surface": {"type": "circle", "xc": 29.54334963719809, "yc": 53.63784815923435,
                                 "r": 28.641487934160704}}
    })
}
