//! RED of M1-E2 (contract `briefs/07_CONTRATOS_M1.md`): Barton-Bandis (F8.2) and the curve `τ–σ′n` (F8.3), in
//! `crates/ogs-core/src/nonlinear.rs`.
//!
//! M1-0 wrote these tests against the stubs `todo!("M1-E2")`: every test below fails at the stub until E2 fills
//! `nonlinear.rs`, except the stub tests at the end (`#[should_panic(expected = "M1-E2")]`), which pass now and which E2
//! deletes. E2 makes the rest green **without changing an assertion**; an assertion that is wrong is corrected by the
//! coordinator with an amendment. Each test names its section of the contract.
//!
//! Only materials of these two laws are used (no joint sets), so nothing here waits for M1-E1.

use ogs_core::model::Model;
use ogs_core::nonlinear::{
    barton_bandis_tangent, barton_bandis_tau, shear_normal_tangent, shear_normal_tau,
};
use ogs_core::{analyze, analyze_json};
use serde_json::{Value, json};

const FIVE: [&str; 5] = [
    "bishop",
    "spencer",
    "morgenstern_price",
    "janbu_simplified",
    "janbu_corrected",
];

/// Critical circle of V047a (ACADS 1(a)), the one of F3.8.
const ACADS_CIRCLE: (f64, f64, f64) = (29.54334963719809, 53.63784815923435, 28.641487934160704);

/// ACADS 1(a) (V047a) on its critical circle, version 0.8, the five methods.
fn acads() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [{"id": "soil", "name": "Soil", "model": "mohr_coulomb",
                       "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6}],
        "regions": [{"material": "soil", "polygon": [[20,20],[20,25],[30,25],[50,35],[70,35],[70,20]]}],
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": FIVE, "slices": 50,
                     "surface": {"type": "circle", "xc": ACADS_CIRCLE.0, "yc": ACADS_CIRCLE.1, "r": ACADS_CIRCLE.2}}
    })
}

/// A simple homogeneous slope (1V:2H, 10 m) on a circle near its critical one.
fn simple() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [{"id": "soil", "name": "Suelo", "model": "mohr_coulomb",
                       "unit_weight": 19.0, "cohesion": 10.0, "friction_angle": 30.0}],
        "regions": [{"material": "soil", "polygon": [[0,0],[0,10],[15,10],[35,20],[50,20],[50,0]]}],
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": FIVE, "slices": 40,
                     "surface": {"type": "circle", "xc": 17.18, "yc": 34.46, "r": 24.55}}
    })
}

/// ACADS 1(a) with a piezometric line and seismic coefficients, on a circle near its critical one.
fn wet() -> Value {
    let mut d = acads();
    d["water"] =
        json!({"unit_weight": 9.81, "piezometric_line": [[20,23],[30,23.5],[50,29],[70,30]]});
    d["analysis"]["seismic"] = json!({"kh": 0.05, "kv": 0.02});
    d["analysis"]["surface"] = json!({"type": "circle", "xc": 29.35, "yc": 54.35, "r": 29.35});
    d
}

/// The three models of G2: a simple slope, ACADS 1(a) and one with water and seismic. In the three, every soil base has
/// σ′n > 0 with Mohr-Coulomb (0, 30°) and (5, 25°), in the first pass of the loop and at the solution (measured by
/// M1-0 with the v0.6.0 engine), so the identities "without tension" of G2 apply to them.
fn three_models() -> [(&'static str, Value); 3] {
    [("simple", simple()), ("acads", acads()), ("wet", wet())]
}

/// `doc` with its only material replaced by `material` (the region follows its id; the unit weight is kept).
fn with_material(mut doc: Value, mut material: Value) -> Value {
    material["unit_weight"] = doc["materials"][0]["unit_weight"].clone();
    doc["regions"][0]["material"] = material["id"].clone();
    doc["materials"] = json!([material]);
    doc
}

fn mohr_coulomb(c: f64, phi: f64) -> Value {
    json!({"id": "mc", "name": "MC", "model": "mohr_coulomb", "unit_weight": 0, "cohesion": c, "friction_angle": phi})
}

fn barton_bandis(phi_r: f64, jrc: f64, jcs: f64) -> Value {
    json!({"id": "bb", "name": "BB", "model": "barton_bandis", "unit_weight": 0, "phi_r": phi_r, "jrc": jrc, "jcs": jcs})
}

fn curve(points: Value) -> Value {
    json!({"id": "sn", "name": "SN", "model": "shear_normal", "unit_weight": 0, "strength_curve": points})
}

/// The curve of the example of F8.3.
const EXAMPLE: [[f64; 2]; 5] = [
    [0.0, 0.0],
    [1.0, 1.4],
    [10.0, 8.8334],
    [100.0, 55.735],
    [1000.0, 351.66],
];

/// The factors of safety of every method, all converged.
fn fos(doc: &Value) -> Vec<f64> {
    let model: Model = serde_json::from_value(doc.clone()).expect("the model parses");
    analyze(&model)
        .unwrap_or_else(|e| panic!("{e}\n{doc}"))
        .results
        .iter()
        .map(|r| {
            r.fos.unwrap_or_else(|| {
                panic!("{:?} did not converge: {:?}\n{doc}", r.method, r.warnings)
            })
        })
        .collect()
}

/// The same FS method by method, within `rel` relative.
fn assert_same_fos(a: &Value, b: &Value, rel: f64, what: &str) {
    let (fa, fb) = (fos(a), fos(b));
    assert_eq!(fa.len(), fb.len(), "{what}");
    for (k, (x, y)) in fa.iter().zip(&fb).enumerate() {
        assert!(
            (x - y).abs() <= rel * x.abs(),
            "{what}, method {k}: {x} vs {y}"
        );
    }
}

fn close(a: f64, b: f64, rel: f64) -> bool {
    (a - b).abs() <= rel * b.abs().max(1e-300)
}

/// The mirror image `x → −x` of a document (regions, piezometric line, circle and direction).
fn mirror(doc: &Value) -> Value {
    let flip = |p: &Value| json!([-p[0].as_f64().unwrap(), p[1]]);
    let mut d = doc.clone();
    for r in d["regions"].as_array_mut().unwrap() {
        let pts: Vec<Value> = r["polygon"]
            .as_array()
            .unwrap()
            .iter()
            .rev()
            .map(flip)
            .collect();
        r["polygon"] = Value::Array(pts);
    }
    if let Some(line) = d["water"]["piezometric_line"].as_array() {
        let pts: Vec<Value> = line.iter().rev().map(flip).collect();
        d["water"]["piezometric_line"] = Value::Array(pts);
    }
    let dir = match d["slope"]["direction"].as_str() {
        Some("right_to_left") => "left_to_right",
        Some("left_to_right") => "right_to_left",
        other => panic!("mirror needs an explicit direction, got {other:?}"),
    };
    d["slope"]["direction"] = json!(dir);
    let xc = d["analysis"]["surface"]["xc"].as_f64().unwrap();
    d["analysis"]["surface"]["xc"] = json!(-xc);
    d
}

// --------------------------------------------------------------------------------------- F8.2 values Barton-Bandis

/// F8.2 and X39 §1: the tangent at σ′n = 1 and 1000 kPa with φr 30, JRC 8 and JCS 50 000: s = 2,0079 and 0,83642
/// (the derivative checked against the numerical one), `c = τ − σ·s`.
#[test]
fn f8_2_barton_bandis_tangent_of_x39() {
    let k = std::f64::consts::PI / (180.0 * std::f64::consts::LN_10);
    for (sigma, s_x39) in [(1.0, 2.0079), (1000.0, 0.83642)] {
        let theta = (30.0 + 8.0 * (50_000.0_f64 / sigma).log10()).to_radians();
        let tau = sigma * theta.tan();
        let s = theta.tan() - (1.0 + theta.tan().powi(2)) * 8.0 * k;
        assert!((s - s_x39).abs() <= 5e-5, "the reference itself: {s}");
        let (c, t) = barton_bandis_tangent(30.0, 8.0, 50_000.0, sigma);
        assert!(close(t, s, 1e-12), "σ {sigma}: tan φ {t}, not {s}");
        assert!(
            close(c, tau - sigma * s, 1e-9),
            "σ {sigma}: c {c}, not {}",
            tau - sigma * s
        );
        assert!(close(
            barton_bandis_tau(30.0, 8.0, 50_000.0, sigma),
            tau,
            1e-12
        ));
    }
    // The figures of X39 to its five digits.
    let (_, t1) = barton_bandis_tangent(30.0, 8.0, 50_000.0, 1.0);
    let (_, t1000) = barton_bandis_tangent(30.0, 8.0, 50_000.0, 1000.0);
    assert!(
        (t1 - 2.0079).abs() < 5e-5 && (t1000 - 0.83642).abs() < 5e-6,
        "{t1} {t1000}"
    );
}

/// F8.2: no tensile strength, the roughness term is not negative (σ ≥ JCS) and θ ≤ 70°.
#[test]
fn f8_2_barton_bandis_tension_jcs_and_cap() {
    // σ ≤ 0: τ = 0 and (0, 0).
    for sigma in [0.0, -5.0] {
        assert_eq!(barton_bandis_tau(30.0, 8.0, 50_000.0, sigma), 0.0);
        assert_eq!(
            barton_bandis_tangent(30.0, 8.0, 50_000.0, sigma),
            (0.0, 0.0)
        );
    }
    // σ ≥ JCS: θ = φr, (0, tan φr).
    let t30 = 30.0_f64.to_radians().tan();
    for sigma in [50_000.0, 60_000.0] {
        assert!(close(
            barton_bandis_tau(30.0, 8.0, 50_000.0, sigma),
            sigma * t30,
            1e-12
        ));
        let (c, t) = barton_bandis_tangent(30.0, 8.0, 50_000.0, sigma);
        assert_eq!(c, 0.0);
        assert!(close(t, t30, 1e-12));
    }
    // The cap: at σ′n = 0.2 kPa, θ = 30 + 8·log10(250 000) = 73.2° > 70°, so θ = 70° and (0, tan 70°).
    let t70 = 70.0_f64.to_radians().tan();
    assert!(close(
        barton_bandis_tau(30.0, 8.0, 50_000.0, 0.2),
        0.2 * t70,
        1e-12
    ));
    let (c, t) = barton_bandis_tangent(30.0, 8.0, 50_000.0, 0.2);
    assert_eq!(c, 0.0);
    assert!(close(t, t70, 1e-12));
    // s ≤ 0 (θ < 3.48° with JRC 8): (τ, 0). φr 1, JCS 100, σ′n 90: θ = 1 + 8·log10(100/90) = 1.366°.
    let theta = (1.0 + 8.0 * (100.0_f64 / 90.0).log10()).to_radians();
    let (c, t) = barton_bandis_tangent(1.0, 8.0, 100.0, 90.0);
    assert_eq!(t, 0.0);
    assert!(close(c, 90.0 * theta.tan(), 1e-12), "{c}");
    // JRC = 0: τ = σ·tan φr and the tangent (0, tan φr) at every σ > 0 (the residual of F8.6).
    for sigma in [1.0, 123.0, 4.9e4] {
        assert!(close(
            barton_bandis_tau(30.0, 0.0, 50_000.0, sigma),
            sigma * t30,
            1e-12
        ));
        let (c, t) = barton_bandis_tangent(30.0, 0.0, 50_000.0, sigma);
        assert!(
            c.abs() <= 1e-12 * sigma && close(t, t30, 1e-12),
            "σ {sigma}: ({c}, {t})"
        );
    }
}

// --------------------------------------------------------------------------------------------- F8.3 values curve

/// F8.3: the stretch whose right end is the first ≥ σ (the left one at a breakpoint), `(c, m)` with `c = τ − σ·m`.
#[test]
fn f8_3_curve_tangent_inside_and_at_a_breakpoint() {
    let m = (55.735 - 8.8334) / 90.0;
    let tau = 8.8334 + 40.0 * m;
    let (c, t) = shear_normal_tangent(&EXAMPLE, 50.0);
    assert!(
        close(t, m, 1e-12) && close(c, tau - 50.0 * m, 1e-9),
        "({c}, {t})"
    );
    assert!(close(shear_normal_tau(&EXAMPLE, 50.0), tau, 1e-12));
    // At σ = 10 the stretch on the left, [1, 10].
    let m = (8.8334 - 1.4) / 9.0;
    let (c, t) = shear_normal_tangent(&EXAMPLE, 10.0);
    assert!(
        close(t, m, 1e-12) && close(c, 8.8334 - 10.0 * m, 1e-9),
        "({c}, {t})"
    );
    assert!(close(shear_normal_tau(&EXAMPLE, 10.0), 8.8334, 1e-12));
    // At the first point, the first stretch.
    let (c, t) = shear_normal_tangent(&EXAMPLE, 1.0);
    assert!(close(t, 1.4, 1e-12) && c.abs() <= 1e-12, "({c}, {t})");
}

/// F8.3: outside the range the first or the last stretch is extended (cSlope `shear_normal_at`).
#[test]
fn f8_3_curve_extends_its_end_stretches() {
    let m = (351.66 - 55.735) / 900.0;
    let tau = 351.66 + 1000.0 * m;
    let (c, t) = shear_normal_tangent(&EXAMPLE, 2000.0);
    assert!(
        close(t, m, 1e-12) && close(c, tau - 2000.0 * m, 1e-9),
        "({c}, {t})"
    );
    assert!(close(shear_normal_tau(&EXAMPLE, 2000.0), tau, 1e-12));
    // Below the first point: [[10, 5], [20, 8]] at σ = 4: m = 0.3, τ = 3.2, c = 2.
    let low = [[10.0, 5.0], [20.0, 8.0]];
    let (c, t) = shear_normal_tangent(&low, 4.0);
    assert!(close(t, 0.3, 1e-12) && close(c, 2.0, 1e-12), "({c}, {t})");
    assert!(close(shear_normal_tau(&low, 4.0), 3.2, 1e-12));
}

/// F8.3: the rule of the secant: with `c = τ − σ·m < 0`, `(0, τ/σ)`; with `m ≤ 0`, `(τ, 0)`.
#[test]
fn f8_3_curve_secant_and_falling_stretch() {
    // Convex: [[0, 0], [10, 1], [20, 5]] at σ = 15: m = 0.4, τ = 3, c = −3 < 0, so the secant (0, 0.2).
    let convex = [[0.0, 0.0], [10.0, 1.0], [20.0, 5.0]];
    let (c, t) = shear_normal_tangent(&convex, 15.0);
    assert!(c == 0.0 && close(t, 0.2, 1e-12), "({c}, {t})");
    // Falling: [[0, 0], [10, 5], [20, 4]] at σ = 15: m = −0.1, τ = 4.5, so (4.5, 0).
    let falling = [[0.0, 0.0], [10.0, 5.0], [20.0, 4.0]];
    let (c, t) = shear_normal_tangent(&falling, 15.0);
    assert!(close(c, 4.5, 1e-12) && t == 0.0, "({c}, {t})");
    // τ is clipped to ≥ 0: [[10, 1], [20, 8]] at σ = 2: τ = max(0, 1 − 8·0.7) = 0, and the secant (0, 0).
    let steep = [[10.0, 1.0], [20.0, 8.0]];
    assert_eq!(shear_normal_tau(&steep, 2.0), 0.0);
    assert_eq!(shear_normal_tangent(&steep, 2.0), (0.0, 0.0));
}

/// F8.3: σ ≤ 0 gives `(max(0, τ(0)), 0)`, with τ(0) of the first stretch (more conservative than cSlope, X39 §6).
#[test]
fn f8_3_curve_in_tension() {
    for sigma in [0.0, -1.0] {
        assert_eq!(shear_normal_tangent(&EXAMPLE, sigma), (0.0, 0.0));
        let low = [[10.0, 5.0], [20.0, 8.0]];
        let (c, t) = shear_normal_tangent(&low, sigma);
        assert!(close(c, 2.0, 1e-12) && t == 0.0, "({c}, {t})");
        assert!(close(shear_normal_tau(&low, sigma), 2.0, 1e-12));
        let steep = [[10.0, 1.0], [20.0, 8.0]];
        assert_eq!(shear_normal_tangent(&steep, sigma), (0.0, 0.0));
    }
}

// -------------------------------------------------------------------------------- G2 identities of the loop laws

/// G2 (≤ 1e-9): Barton-Bandis with JRC = 0 is Mohr-Coulomb(0, φr) without tension.
#[test]
fn g2_jrc_zero_is_mohr_coulomb_without_cohesion() {
    for (name, model) in three_models() {
        let bb = with_material(model.clone(), barton_bandis(30.0, 0.0, 50_000.0));
        let mc = with_material(model, mohr_coulomb(0.0, 30.0));
        assert_same_fos(&bb, &mc, 1e-9, &format!("{name}: JRC = 0"));
    }
}

/// G2 (≤ 1e-9) and F8.6: the residual state of Barton-Bandis takes JRC = 0, so it is Mohr-Coulomb(0, φr) too.
#[test]
fn g2_the_residual_state_of_barton_bandis() {
    for (name, model) in three_models() {
        let mut bb = with_material(model.clone(), barton_bandis(30.0, 8.0, 50_000.0));
        bb["analysis"]["strength_state"] = json!("residual");
        let mc = with_material(model, mohr_coulomb(0.0, 30.0));
        assert_same_fos(&bb, &mc, 1e-9, &format!("{name}: residual Barton-Bandis"));
    }
}

/// G2 (≤ 1e-9): a straight curve is Mohr-Coulomb, with and without cohesion.
#[test]
fn g2_a_straight_curve_is_mohr_coulomb() {
    for (name, model) in three_models() {
        for (c, phi) in [(5.0, 25.0), (0.0, 30.0)] {
            let t = f64::to_radians(phi).tan();
            let line = curve(json!([[0.0, c], [1e4, c + 1e4 * t]]));
            let sn = with_material(model.clone(), line);
            let mc = with_material(model.clone(), mohr_coulomb(c, phi));
            assert_same_fos(
                &sn,
                &mc,
                1e-9,
                &format!("{name}: straight curve ({c}, {phi})"),
            );
        }
    }
}

// ------------------------------------------------------------------------------------------------------ G3 mirror

/// G3 (≤ 1e-9): the mirror image of a model with Barton-Bandis or with a curve gives the same FS.
#[test]
fn g3_mirror_of_barton_bandis_and_the_curve() {
    for (name, model) in three_models() {
        for material in [
            barton_bandis(28.0, 8.0, 50_000.0),
            curve(json!([
                [0, 0],
                [1, 1.4],
                [10, 8.8334],
                [100, 55.735],
                [1000, 351.66]
            ])),
        ] {
            let doc = with_material(model.clone(), material);
            assert_same_fos(&doc, &mirror(&doc), 1e-9, &format!("{name}: mirror"));
        }
    }
}

// ------------------------------------------------------------------------------------------- F8.10 the report

/// F8.10: every soil base of Barton-Bandis or of the curve reports `law` and `normal_stress` of the last pass, with the
/// passes of the loop; a curve whose last point is below the stresses notes `shear_normal_extrapolated`.
#[test]
fn f8_10_the_report_of_the_new_laws() {
    for (material, law) in [
        (barton_bandis(28.0, 8.0, 50_000.0), "barton_bandis"),
        (
            curve(json!([[0, 0], [1, 1.4], [10, 8.8334]])),
            "shear_normal",
        ),
    ] {
        let doc = with_material(acads(), material);
        let out: Value = serde_json::from_str(&analyze_json(&doc.to_string()).unwrap()).unwrap();
        for r in out["results"].as_array().unwrap() {
            assert_eq!(r["status"], "converged", "{r}");
            assert!(r["strength"]["passes"].as_u64().unwrap() >= 2, "{r}");
            let soil = r["slices"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|s| s["weight"].as_f64().unwrap() > 0.0)
                .count();
            let entries = r["strength"]["slices"].as_array().unwrap();
            assert_eq!(entries.len(), soil);
            assert!(
                entries
                    .iter()
                    .all(|e| e["law"] == law && e["normal_stress"].as_f64().unwrap().is_finite())
            );
            let warnings: Vec<&str> = r["warnings"]
                .as_array()
                .unwrap()
                .iter()
                .map(|w| w.as_str().unwrap())
                .collect();
            assert_eq!(
                warnings.contains(&"shear_normal_extrapolated"),
                law == "shear_normal",
                "{warnings:?}"
            );
        }
    }
}

// ------------------------------------------------------------------------- stubs: a valid model reaches M1-E2

fn run_model(doc: Value) {
    let model: Model = serde_json::from_value(doc).expect("valid model");
    let _ = analyze(&model);
}

#[test]
#[should_panic(expected = "M1-E2")]
fn stub_barton_bandis_material() {
    run_model(with_material(acads(), barton_bandis(28.0, 8.0, 50_000.0)));
}

#[test]
#[should_panic(expected = "M1-E2")]
fn stub_shear_normal_material() {
    run_model(with_material(acads(), curve(json!(EXAMPLE))));
}

#[test]
#[should_panic(expected = "M1-E2")]
fn stub_barton_bandis_in_the_residual_state() {
    let mut doc = with_material(acads(), barton_bandis(28.0, 8.0, 50_000.0));
    doc["analysis"]["strength_state"] = json!("residual");
    run_model(doc);
}
