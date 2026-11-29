//! Tests of M1-E2 (contract `briefs/07_CONTRATOS_M1.md`): Barton-Bandis (F8.2) and the curve `τ–σ′n` (F8.3), in
//! `crates/ogs-core/src/nonlinear.rs`.
//!
//! M1-0 wrote the first part (up to «F8.10 the report») as RED tests against the stubs `todo!("M1-E2")`, with stub
//! tests at the end that E2 deleted once `nonlinear.rs` was filled. Their assertions are unchanged: an assertion that is
//! wrong is corrected by the coordinator with an amendment. E2 added the second part («M1-1 E2: the tests of the
//! brief»). Each test names its section of the contract.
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

// =================================================================================== M1-1 E2: the tests of the brief
//
// The value tests of E18a §4 and X39 §1, the identities of G2, the mirror of G3 and the units of G6 (≤ 1e-9), V100
// against cSlope on its own critical surfaces (E9b: |Δ| ≤ 0,5 %), the passes of the loop (measured and printed, not
// asserted) and the determinism of G7.

// --------------------------------------------------------------------------------- E18a §4 Barton-Choubey values

/// E18a §4 (SLOPE/W, *Rock Joint and Rock Mass Shear Strength Models*; X43 §3.5): Barton-Choubey with JRC 8, JCS 4000
/// and φr 20. The table of its figure 2 to 1e-5 absolute, and τ(754,81) = 364,79 ± 0,005 of its text.
#[test]
fn e18a_barton_choubey_table() {
    for (sigma, tau) in [
        (30.0, 22.606219),
        (60.0, 41.377736),
        (90.0, 58.855187),
        (120.0, 75.518406),
        (150.0, 91.588242),
        (180.0, 107.19213),
    ] {
        let t = barton_bandis_tau(20.0, 8.0, 4000.0, sigma);
        assert!((t - tau).abs() <= 1e-5, "τ({sigma}) = {t}, not {tau}");
    }
    let t = barton_bandis_tau(20.0, 8.0, 4000.0, 754.81);
    assert!((t - 364.79).abs() <= 0.005, "τ(754.81) = {t}");
}

/// X43 §4 (the same SLOPE/W example, slice 15): the equivalent `c` and `φ` at σ′n = 754,81 are 56,461 kPa and 22,219°.
/// The closed tangent of F8.2 gives them to every printed digit (half a unit of the last one).
#[test]
fn barton_choubey_tangent_of_slice_15() {
    let (c, tan_phi) = barton_bandis_tangent(20.0, 8.0, 4000.0, 754.81);
    let phi = tan_phi.atan().to_degrees();
    assert!(
        (c - 56.461).abs() <= 5e-4 && (phi - 22.219).abs() <= 5e-4,
        "c {c}, φ {phi}"
    );
}

// ------------------------------------------------------------------------------ X39 §1 the derivative, numerically

/// X39 §1: the closed slope of F8.2 is the derivative of τ. Against the central difference (h = 1e-4·σ) in 50
/// logarithmic points, 1e-6 relative, for the parameter sets of X39 §5 and of E18a §4. The points stay a factor 1.1 away
/// from the two kinks of the law, the cap of 70° (at σ = JCS·10^(−(70 − φr)/JRC)) and σ = JCS.
#[test]
fn x39_barton_bandis_slope_against_the_central_difference() {
    for (phi_r, jrc, jcs) in [
        (30.0, 8.0, 50_000.0),
        (30.0, 8.0, 1000.0),
        (30.0, 16.0, 100.0),
        (25.0, 4.0, 100.0),
        (20.0, 8.0, 4000.0),
    ] {
        let cap = jcs * 10.0_f64.powf(-(70.0 - phi_r) / jrc);
        let (lo, hi) = (1.1 * cap, jcs / 1.1);
        for i in 0..50 {
            let sigma = lo * (hi / lo).powf(f64::from(i) / 49.0);
            let h = 1e-4 * sigma;
            let numeric = (barton_bandis_tau(phi_r, jrc, jcs, sigma + h)
                - barton_bandis_tau(phi_r, jrc, jcs, sigma - h))
                / (2.0 * h);
            let (c, s) = barton_bandis_tangent(phi_r, jrc, jcs, sigma);
            assert!(
                close(s, numeric, 1e-6),
                "({phi_r}, {jrc}, {jcs}) at σ {sigma}: s {s}, numeric {numeric}"
            );
            let tau = barton_bandis_tau(phi_r, jrc, jcs, sigma);
            assert!(
                close(c, tau - sigma * s, 1e-9),
                "({phi_r}, {jrc}, {jcs}) at σ {sigma}: c {c}"
            );
        }
    }
}

// ------------------------------------------------------------- F8.2 and F8.3: the tangent passes through τ

/// The curve of V100 (τ = 1,4·σ′n^0,8 in 40 points), from the fixture of the V100 rows.
fn v100_curve() -> Vec<[f64; 2]> {
    serde_json::from_value(v100_fixture()["model"]["materials"][0]["strength_curve"].clone())
        .unwrap()
}

/// F8.2 and F8.3: in every branch the tangent is admissible (`c ≥ 0`, `tan φ ≥ 0`) and reproduces τ where it is taken,
/// `c + σ·tan φ = τ(σ)`: inside, at the breakpoints, below and beyond the range, in tension, at the cap and at JCS.
#[test]
fn the_tangent_passes_through_tau_in_every_branch() {
    let curves: Vec<Vec<[f64; 2]>> = vec![
        EXAMPLE.to_vec(),
        v100_curve(),
        vec![[0.0, 0.0], [10.0, 1.0], [20.0, 5.0]],
        vec![[0.0, 0.0], [10.0, 5.0], [20.0, 4.0]],
        vec![[10.0, 1.0], [20.0, 8.0]],
        vec![[0.0, 2.0], [10.0, 8.0], [20.0, 6.0], [30.0, 12.0]],
    ];
    let check = |what: &str, sigma: f64, (c, t): (f64, f64), tau: f64| {
        assert!(
            c >= 0.0 && t >= 0.0 && tau >= 0.0,
            "{what} at σ {sigma}: ({c}, {t}), τ {tau}"
        );
        assert!(
            (c + sigma * t - tau).abs() <= 1e-12 * tau.max(1.0),
            "{what} at σ {sigma}: c + σ·tan φ = {}, τ = {tau}",
            c + sigma * t
        );
    };
    for (k, points) in curves.iter().enumerate() {
        let mut sigmas = vec![-10.0, 0.0, 1e-9, 0.5, 3.0, 15.0, 25.0, 50.0, 2000.0];
        sigmas.extend(points.iter().map(|p| p[0]));
        for sigma in sigmas {
            let tangent = shear_normal_tangent(points, sigma);
            check(
                &format!("curve {k}"),
                sigma,
                tangent,
                shear_normal_tau(points, sigma),
            );
        }
    }
    for (phi_r, jrc, jcs) in [
        (30.0, 8.0, 50_000.0),
        (1.0, 8.0, 100.0),
        (20.0, 8.0, 4000.0),
    ] {
        for sigma in [
            -1.0, 0.0, 1e-6, 0.2, 0.5, 1.0, 90.0, 754.81, 4000.0, 5e4, 6e4,
        ] {
            let tangent = barton_bandis_tangent(phi_r, jrc, jcs, sigma);
            let what = format!("Barton-Bandis ({phi_r}, {jrc}, {jcs})");
            check(
                &what,
                sigma,
                tangent,
                barton_bandis_tau(phi_r, jrc, jcs, sigma),
            );
        }
    }
}

/// F8.3 by hand, on a curve that rises, falls and rises again, `[[0, 2], [10, 8], [20, 6], [30, 12]]`:
///
/// - σ = 5: m = 0,6, τ = 5, c = 2 ≥ 0, so (2, 0,6);
/// - σ = 10, a breakpoint: the stretch on the left, (2, 0,6) again, with τ = 8;
/// - σ = 15: m = −0,2 ≤ 0, so (τ, 0) = (7, 0);
/// - σ = 20, a breakpoint: the stretch on the left, which falls, so (6, 0);
/// - σ = 25: m = 0,6, τ = 9, c = 9 − 15 < 0, so the secant (0, 9/25);
/// - σ = 40, beyond the range: the last stretch, τ = 18, c = 18 − 24 < 0, so the secant (0, 18/40);
/// - σ = −3: (max(0, τ(0)), 0) = (2, 0).
#[test]
fn f8_3_curve_by_hand_rising_falling_and_rising() {
    let wavy = [[0.0, 2.0], [10.0, 8.0], [20.0, 6.0], [30.0, 12.0]];
    for (sigma, tau, c, t) in [
        (5.0, 5.0, 2.0, 0.6),
        (10.0, 8.0, 2.0, 0.6),
        (15.0, 7.0, 7.0, 0.0),
        (20.0, 6.0, 6.0, 0.0),
        (25.0, 9.0, 0.0, 9.0 / 25.0),
        (40.0, 18.0, 0.0, 18.0 / 40.0),
        (-3.0, 2.0, 2.0, 0.0),
    ] {
        let (cc, tt) = shear_normal_tangent(&wavy, sigma);
        let near = |a: f64, b: f64| (a - b).abs() <= 1e-12 * b.abs().max(1.0);
        assert!(
            near(cc, c) && near(tt, t),
            "σ {sigma}: ({cc}, {tt}), not ({c}, {t})"
        );
        assert!(near(shear_normal_tau(&wavy, sigma), tau), "τ({sigma})");
        // The falling stretches and the secants give exact zeros, not rounding residues.
        if c == 0.0 {
            assert_eq!(cc, 0.0, "σ {sigma}");
        }
        if t == 0.0 {
            assert_eq!(tt, 0.0, "σ {sigma}");
        }
    }
}

// --------------------------------------------------------------------------------- G2 identities of the loop laws

/// G2 (≤ 1e-9) and F8.6: Barton-Bandis in the residual state is Barton-Bandis with JRC = 0 and, without tension, the
/// Mohr-Coulomb (0, φr), for three φr on the three models with the five methods.
#[test]
fn g2_residual_barton_bandis_is_jrc_zero() {
    for (name, model) in three_models() {
        for phi_r in [22.0, 28.0, 35.0] {
            let mut residual = with_material(model.clone(), barton_bandis(phi_r, 8.0, 50_000.0));
            residual["analysis"]["strength_state"] = json!("residual");
            let jrc_zero = with_material(model.clone(), barton_bandis(phi_r, 0.0, 50_000.0));
            let mc = with_material(model.clone(), mohr_coulomb(0.0, phi_r));
            let what = format!("{name}, φr {phi_r}");
            assert_same_fos(&residual, &jrc_zero, 1e-9, &format!("{what}: residual"));
            assert_same_fos(&jrc_zero, &mc, 1e-9, &format!("{what}: JRC = 0"));
        }
    }
}

// --------------------------------------------------------------------------------------------- V100 and cSlope

/// The fixture of the V100 rows: the v0.8 model, cSlope's critical circle (Bishop) and polyline (Janbu simplified) of
/// the corpus checks, and cSlope's FS on each of them as a fixed surface. Written by `data/m1_nonlinear/v100_oracle.py`
/// (its `command` field says how to regenerate it).
fn v100_fixture() -> Value {
    serde_json::from_str(include_str!("data/m1_nonlinear/v100_fixed.json")).unwrap()
}

/// V100 on its fixed `surface` (`"circle"` or `"polyline"`), with the methods of the oracle rows of that surface, and
/// those rows as `(method, FS of cSlope)`.
fn v100(surface: &str) -> (Value, Vec<(String, f64)>) {
    let fixture = v100_fixture();
    let rows: Vec<(String, f64)> = fixture["rows"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|r| r["surface"] == surface)
        .map(|r| {
            assert_eq!(r["converged"], true, "the oracle row has no solution: {r}");
            (
                r["method"].as_str().unwrap().to_owned(),
                r["fos"].as_f64().unwrap(),
            )
        })
        .collect();
    let mut doc = fixture["model"].clone();
    doc["analysis"]["surface"] = fixture[surface].clone();
    doc["analysis"]["methods"] = json!(rows.iter().map(|r| r.0.as_str()).collect::<Vec<_>>());
    (doc, rows)
}

fn report(doc: &Value) -> Value {
    serde_json::from_str(&analyze_json(&doc.to_string()).unwrap_or_else(|e| panic!("{e}\n{doc}")))
        .unwrap()
}

/// Brief M1-1 E2, item 4, with E9b (fixed surface, |Δ| ≤ 0,5 %): V100 (Jiang, Baker and Yamagami 2003, the curve
/// τ = 1,4·σ′n^0,8 with ru = 0,3) on the critical circle of cSlope 0.1.0 for Bishop and on its critical polyline for
/// Janbu simplified, against cSlope's FS on that same surface. The two required rows (Bishop on the circle, Janbu
/// simplified on the polyline) must be in the fixture; the others (Spencer, Janbu on the circle, Janbu corrected on the
/// polyline) are gated the same way. Run with `--nocapture` to read the figures.
#[test]
fn v100_against_cslope_on_its_own_critical_surfaces() {
    for (surface, required) in [("circle", "bishop"), ("polyline", "janbu_simplified")] {
        let (doc, rows) = v100(surface);
        assert!(
            rows.iter().any(|r| r.0 == required),
            "{surface}: no {required} row"
        );
        let out = report(&doc);
        let results = out["results"].as_array().unwrap();
        assert_eq!(results.len(), rows.len());
        for (r, (method, oracle)) in results.iter().zip(&rows) {
            assert_eq!(r["method"], method.as_str());
            assert_eq!(r["status"], "converged", "{surface} {method}: {r}");
            let fos = r["fos"].as_f64().unwrap();
            let dev = fos / oracle - 1.0;
            println!(
                "V100 {surface} {method}: ogs {fos:.6}, cSlope {oracle:.6}, Δ {:+.4} %, {} passes, {}",
                dev * 100.0,
                r["strength"]["passes"],
                r["warnings"]
            );
            assert!(
                dev.abs() <= 0.005,
                "{surface} {method}: {fos} vs cSlope {oracle}"
            );
        }
    }
}

// ----------------------------------------------------------------------------------- G3 mirror and G6 units

/// The mirror image `x → −x` of a document with a polyline surface: [`mirror`] for the rest, and the points of the
/// polyline reflected and reversed, so that x stays strictly increasing.
fn mirror_polyline(doc: &Value) -> Value {
    let mut as_circle = doc.clone();
    as_circle["analysis"]["surface"] = json!({"type": "circle", "xc": 0.0, "yc": 0.0, "r": 1.0});
    let mut d = mirror(&as_circle);
    let points: Vec<Value> = doc["analysis"]["surface"]["points"]
        .as_array()
        .unwrap()
        .iter()
        .rev()
        .map(|p| json!([-p[0].as_f64().unwrap(), p[1]]))
        .collect();
    d["analysis"]["surface"] = json!({"type": "polyline", "points": points});
    d
}

/// G3 (≤ 1e-9): V100 and its mirror image give the same FS, on its circle (five methods) and on its polyline (the four
/// that apply to a polyline, F3.6).
#[test]
fn g3_mirror_of_v100() {
    let (mut circle, _) = v100("circle");
    circle["analysis"]["methods"] = json!(FIVE);
    assert_same_fos(&circle, &mirror(&circle), 1e-9, "V100 circle: mirror");
    let (mut polyline, _) = v100("polyline");
    polyline["analysis"]["methods"] = json!(FIVE[1..]);
    assert_same_fos(
        &polyline,
        &mirror_polyline(&polyline),
        1e-9,
        "V100 polyline: mirror",
    );
}

/// Feet per metre and pounds-force per kN, the factors of `apps/web/src/editor/state/units.ts` (and of `model.rs`).
const FT_PER_M: f64 = 1.0 / 0.3048;
const LBF_PER_KN: f64 = 1000.0 / 4.4482216152605;

/// `doc` converted to imperial units with the factors of `units.ts`: lengths, unit weights (also `water.unit_weight`
/// when it is given) and stresses (cohesion, JCS and both columns of the curve). Angles, JRC, `ru` and the seismic
/// coefficients have no unit.
fn to_imperial(doc: &Value) -> Value {
    let (len, unit_weight, stress) = (
        FT_PER_M,
        LBF_PER_KN / FT_PER_M.powi(3),
        LBF_PER_KN / FT_PER_M.powi(2),
    );
    let scale = |v: &mut Value, k: f64| *v = json!(v.as_f64().unwrap() * k);
    let scale_points = |points: &mut Value, k: f64| {
        for p in points.as_array_mut().unwrap() {
            scale(&mut p[0], k);
            scale(&mut p[1], k);
        }
    };
    let mut d = doc.clone();
    d["units"] = json!("imperial");
    for m in d["materials"].as_array_mut().unwrap() {
        scale(&mut m["unit_weight"], unit_weight);
        for key in ["cohesion", "jcs"] {
            if m.get(key).is_some() {
                scale(&mut m[key], stress);
            }
        }
        if m.get("strength_curve").is_some() {
            scale_points(&mut m["strength_curve"], stress);
        }
    }
    for r in d["regions"].as_array_mut().unwrap() {
        scale_points(&mut r["polygon"], len);
    }
    let surface = &mut d["analysis"]["surface"];
    if surface["type"] == "polyline" {
        scale_points(&mut surface["points"], len);
    } else {
        for k in ["xc", "yc", "r"] {
            scale(&mut surface[k], len);
        }
    }
    if d["water"].get("piezometric_line").is_some() {
        scale_points(&mut d["water"]["piezometric_line"], len);
    }
    if d["water"].get("unit_weight").is_some() {
        scale(&mut d["water"]["unit_weight"], unit_weight);
    }
    d
}

/// G6 (≤ 1e-9): the same FS in SI and in imperial units with Barton-Bandis and with the curve, on the three models (the
/// wet one also without `water.unit_weight`, whose default follows the units) and on V100 on its two surfaces.
#[test]
fn g6_units_of_barton_bandis_and_the_curve() {
    let mut wet_default = wet();
    wet_default["water"]
        .as_object_mut()
        .unwrap()
        .remove("unit_weight");
    let mut models: Vec<(String, Value)> = three_models()
        .into_iter()
        .map(|(n, m)| (n.to_owned(), m))
        .collect();
    models.push(("wet, γw by default".to_owned(), wet_default));
    for (name, model) in models {
        for material in [barton_bandis(28.0, 8.0, 50_000.0), curve(json!(EXAMPLE))] {
            let si = with_material(model.clone(), material);
            assert_same_fos(&to_imperial(&si), &si, 1e-9, &format!("{name}: units"));
        }
    }
    let (circle, _) = v100("circle");
    assert_same_fos(&to_imperial(&circle), &circle, 1e-9, "V100 circle: units");
    let (polyline, _) = v100("polyline");
    assert_same_fos(
        &to_imperial(&polyline),
        &polyline,
        1e-9,
        "V100 polyline: units",
    );
}

// ------------------------------------------------------------------------------------- F8.10 the notes, with E2

/// F8.10 with the laws of E2 (the loop emits the notes, E18c §1): on every converged method, `nonlinear_tension` is
/// noted exactly when some reported base has σ′n ≤ 0, and `shear_normal_extrapolated` exactly when some base of a curve
/// is beyond its last point. The models go from dry to ru = 0,8, where Morgenstern-Price converges with bases in tension,
/// and the test fails if they do not exercise both notes.
#[test]
fn f8_10_the_notes_follow_the_reported_stresses() {
    let short = [[0.0, 0.0], [1.0, 1.4], [10.0, 8.8334]];
    let (mut tension_seen, mut beyond_seen) = (false, false);
    for (name, model) in [("simple", simple()), ("acads", acads())] {
        for ru in [None, Some(0.5), Some(0.8)] {
            for (material, last) in [
                (barton_bandis(30.0, 8.0, 50_000.0), None),
                (curve(json!(EXAMPLE)), Some(1000.0)),
                (curve(json!(short)), Some(10.0)),
            ] {
                let mut doc = with_material(model.clone(), material);
                if let Some(ru) = ru {
                    doc["materials"][0]["ru"] = json!(ru);
                }
                let out = report(&doc);
                for r in out["results"].as_array().unwrap() {
                    if r["status"] != "converged" {
                        continue;
                    }
                    let stresses: Vec<f64> = r["strength"]["slices"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|e| e["normal_stress"].as_f64().unwrap())
                        .collect();
                    let tension = stresses.iter().any(|&s| s <= 0.0);
                    let beyond = last.is_some_and(|l| stresses.iter().any(|&s| s > l));
                    let has =
                        |code: &str| r["warnings"].as_array().unwrap().iter().any(|w| w == code);
                    let what = format!("{name}, ru {ru:?}, last {last:?}, {}", r["method"]);
                    assert_eq!(has("nonlinear_tension"), tension, "{what}");
                    assert_eq!(has("shear_normal_extrapolated"), beyond, "{what}");
                    tension_seen |= tension;
                    beyond_seen |= beyond;
                }
            }
        }
    }
    assert!(
        tension_seen && beyond_seen,
        "the models do not exercise both notes"
    );
}

// ------------------------------------------------------------------------------------ the passes of the loop

/// The passes of the loop (brief M1-1 E2, item 4): measured and printed, not asserted beyond convergence within the
/// limit of 50 (F8.8). V100 on its two surfaces, and Barton-Bandis (30, 8, 50 000) on the simple slope and on ACADS
/// 1(a), dry and with ru = 0,5. Run with `--nocapture` to read them.
#[test]
fn passes_of_the_loop_are_measured() {
    let mut docs: Vec<(String, Value)> = Vec::new();
    for surface in ["circle", "polyline"] {
        let (mut doc, _) = v100(surface);
        doc["analysis"]["methods"] = json!(if surface == "circle" {
            &FIVE[..]
        } else {
            &FIVE[1..]
        });
        docs.push((format!("V100 {surface}"), doc));
    }
    for (name, model) in [("simple", simple()), ("acads", acads())] {
        for ru in [None, Some(0.5)] {
            let mut doc = with_material(model.clone(), barton_bandis(30.0, 8.0, 50_000.0));
            if let Some(ru) = ru {
                doc["materials"][0]["ru"] = json!(ru);
            }
            docs.push((format!("Barton-Bandis {name}, ru {ru:?}"), doc));
        }
    }
    for (name, doc) in docs {
        let out = report(&doc);
        let mut line = format!("{name}:");
        for r in out["results"].as_array().unwrap() {
            assert_eq!(r["status"], "converged", "{name}: {r}");
            let passes = r["strength"]["passes"].as_u64().unwrap();
            assert!((2..=50).contains(&passes), "{name}: {passes}");
            line.push_str(&format!(" {} {passes}", r["method"].as_str().unwrap()));
        }
        println!("{line}");
    }
}

// ---------------------------------------------------------------------------------------------- G7 determinism

/// G7: two runs give the same bytes, on the fixed surfaces of this file and on a circular search with Barton-Bandis (the
/// search is what `parallel` changes; the gates run this file with and without the feature, and the comparison of the
/// two builds is in the report of E2).
#[test]
fn g7_two_runs_are_byte_identical() {
    let mut search = with_material(simple(), barton_bandis(30.0, 8.0, 50_000.0));
    let analysis = search["analysis"].as_object_mut().unwrap();
    analysis.remove("surface");
    analysis.insert("methods".to_owned(), json!(["bishop", "spencer"]));
    analysis.insert(
        "search".to_owned(),
        json!({"type": "circular_entry_exit", "n_entry": 8, "n_exit": 8, "n_radius": 6}),
    );
    let docs = [
        search,
        v100("circle").0,
        v100("polyline").0,
        with_material(wet(), curve(json!(EXAMPLE))),
    ];
    for doc in docs {
        let text = doc.to_string();
        let first = analyze_json(&text).unwrap();
        assert_eq!(first, analyze_json(&text).unwrap(), "{text}");
        let out: Value = serde_json::from_str(&first).unwrap();
        assert!(
            out["results"]
                .as_array()
                .unwrap()
                .iter()
                .all(|r| r["status"] == "converged"),
            "{first}"
        );
    }
}

// ------------------------------------------------------------- E18i: Spencer and the E11b guard on M1-BB-02

/// cSlope 0.1.0 on the fixed circle of M1-BB-02, Spencer (Morgenstern-Price with a constant function), 50 slices
/// (`verification/differential/cases_m1/oracle.json`).
const BB02_CSLOPE: f64 = 1.66257;

/// M1-BB-02 (Barton-Bandis φr 30, JRC 16, JCS 100) on the critical circle of cSlope for Bishop, with `slices` slices.
fn bb02(slices: usize) -> Value {
    let mut doc: Value =
        serde_json::from_str(include_str!("data/m1_nonlinear/bb02_fixed.json")).unwrap();
    doc["analysis"]["slices"] = json!(slices);
    doc
}

/// E18g §3 and E18i: the behaviour of M1-BB-02 is fixed, not a fault to mend. The circle leaves the ground 0,28 m past
/// the toe, so slice 0 is a sliver (W = 5·10⁻⁵·ΣW, α = −4,3°) with σ′n ≈ 0,2 kPa, under the stress of the 70° cap of
/// F8.2 (JCS·10^(−(70 − φr)/JRC) = 0,316 kPa), in the first pass and at the solution: its tangent is (0, tan 70°).
/// Spencer's root is at λ ≈ 0,4165, where that slice has Φ/F = 0,156 < `min_m_alpha` = 0,2. The admissibility guard of
/// E11b (Φᵢ/F ≥ min_m_alpha on every soil slice) leaves no defined point from λ = 0,40 on, so there is no sign change
/// and the result is `no_lambda_root`, with 50 slices and with 200. E18i keeps E11b unchanged for the new laws too: an
/// explicit failure, never a wrong figure. Bishop and Morgenstern-Price (half-sine, f ≈ 0 at the toe face) converge on
/// the same circle, and so does Spencer's search, whose critical circle has no capped sliver.
#[test]
fn e18i_spencer_on_bb02_fails_explicitly_and_the_others_agree_with_cslope() {
    for slices in [50, 200] {
        let out = report(&bb02(slices));
        let results = out["results"].as_array().unwrap();
        for r in results {
            let method = r["method"].as_str().unwrap();
            if method == "spencer" {
                assert_eq!(r["status"], "not_converged", "{slices}: {r}");
                assert!(r["fos"].is_null(), "{slices}: {r}");
                assert!(
                    r["warnings"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .any(|w| w == "no_lambda_root"),
                    "{slices}: {r}"
                );
            } else {
                assert_eq!(r["status"], "converged", "{slices} {method}: {r}");
                let fos = r["fos"].as_f64().unwrap();
                println!("BB-02 {slices} fixed {method}: {fos:.6}");
                assert!(
                    (fos / BB02_CSLOPE - 1.0).abs() <= 0.005,
                    "{slices} {method}: {fos}"
                );
            }
        }
        assert_eq!(results.len(), 3);

        let mut search = bb02(slices);
        let analysis = search["analysis"].as_object_mut().unwrap();
        analysis.remove("surface");
        analysis.insert("methods".to_owned(), json!(["spencer"]));
        analysis.insert(
            "search".to_owned(),
            json!({"type": "circular_entry_exit", "n_entry": 20, "n_exit": 20, "n_radius": 20,
                   "max_radius_factor": 5.0, "refine": true}),
        );
        let out = report(&search);
        let r = &out["results"][0];
        assert_eq!(r["status"], "converged", "{slices}: {r}");
        let fos = r["fos"].as_f64().unwrap();
        println!("BB-02 {slices} search spencer: {fos:.6}");
        assert!(
            (fos / BB02_CSLOPE - 1.0).abs() <= 0.005,
            "{slices} search: {fos}"
        );
    }
}

// ------------------------------------------------------------ E18l §1: the closure (b) of the law of the loop

/// One material with the curve `points` (the regression models of E18l §1, lente A): the fixed circle and 40 slices,
/// with Bishop.
fn e18l_curve_model(points: &Value) -> Value {
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [{"id": "r", "name": "R", "model": "shear_normal", "unit_weight": 19,
                       "strength_curve": points}],
        "regions": [{"material": "r", "polygon": [[0,0],[0,15],[15,15],[35,5],[50,5],[50,0]]}],
        "slope": {"direction": "left_to_right"},
        "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-07, "max_iterations": 1000,
                     "surface": {"type": "circle", "xc": 32, "yc": 31, "r": 26}}
    })
}

/// E18l §1, the regression of `doc` (one method, Bishop, a curve). Either the state is `not_converged` with
/// `nonlinear_not_converged`, or it is `converged` with the FS within 1e-4 relative of `expected` and the closure (b)
/// for every base of the loop, read from the output: `|c + σ′n·tanφ − τ(σ′n)| ≤ 1e-4·max(|τ|, τ̄)`, with `c`, `tanφ`
/// and `σ′n` of the last pass (`slices` and `strength.slices`), and `τ̄` the mean of `|τ|` over the bases of the loop
/// (1e-12 when it is 0). Returns the state.
fn e18l_closure(doc: &Value, points: &Value, expected: f64, name: &str) -> &'static str {
    let out = report(doc);
    let r = &out["results"][0];
    let warnings: Vec<&str> = r["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w.as_str().unwrap())
        .collect();
    match r["status"].as_str().unwrap() {
        "not_converged" => {
            assert!(r["fos"].is_null(), "{name}: {r}");
            assert!(warnings.contains(&"nonlinear_not_converged"), "{name}: {r}");
            "not_converged"
        }
        "converged" => {
            let fos = r["fos"].as_f64().unwrap();
            assert!(
                (fos / expected - 1.0).abs() <= 1e-4,
                "{name}: FS {fos} is not {expected} within 1e-4 relative"
            );
            let curve: Vec<[f64; 2]> = serde_json::from_value(points.clone()).unwrap();
            let slices = r["slices"].as_array().unwrap();
            let rows: Vec<(f64, f64, f64, f64)> = r["strength"]["slices"]
                .as_array()
                .unwrap()
                .iter()
                .map(|e| {
                    assert_eq!(e["law"], "shear_normal", "{name}: {e}");
                    let i = e["index"].as_u64().unwrap() as usize;
                    let sn = e["normal_stress"].as_f64().unwrap();
                    let (c, t) = (
                        slices[i]["cohesion"].as_f64().unwrap(),
                        slices[i]["tan_phi"].as_f64().unwrap(),
                    );
                    (sn, c, t, shear_normal_tau(&curve, sn))
                })
                .collect();
            assert_eq!(
                rows.len(),
                slices.len(),
                "{name}: every base is a base of the loop"
            );
            let mean = rows.iter().map(|row| row.3.abs()).sum::<f64>() / rows.len() as f64;
            let mut worst = 0.0_f64;
            for (k, &(sn, c, t, tau)) in rows.iter().enumerate() {
                let residual = (c + sn * t - tau).abs();
                let bound = if mean == 0.0 {
                    1e-12
                } else {
                    1e-4 * tau.abs().max(mean)
                };
                assert!(
                    residual <= bound,
                    "{name}, base {k}: |c + σ′n·tanφ − τ| = {residual:e} > {bound:e} \
                     (σ′n {sn}, c {c}, tanφ {t}, τ {tau})"
                );
                worst = worst.max(residual / bound);
            }
            println!(
                "{name}: converged, FS {fos}, closure ok (worst residual / bound {worst:.3e})"
            );
            "converged"
        }
        other => panic!("{name}: state {other}: {r}"),
    }
}

/// E18l §1, regression: `scaled_positive.json` of the lente A. Its continued fixed point is 0,9998622 (the state
/// must be that FS with the closure (b), or `not_converged`).
#[test]
fn e18l_s1_regression_scaled_positive() {
    let points = json!([
        [0, 3.749305739163741],
        [10, 30.57554850133318],
        [20, 26.881964928144278],
        [40, 31.500536456515405],
        [60, 10.135065959879563],
        [100, 35.37243096082378],
        [200, 39.86682166216528],
        [400, 43.33433244768487]
    ]);
    e18l_closure(
        &e18l_curve_model(&points),
        &points,
        0.9998622,
        "scaled_positive",
    );
}

/// E18l §1, regression: `weighted.json` of the lente A, whose curve falls between σ′n = 50 and 65. Its continued
/// fixed point is 1,3116126 (the state must be that FS with the closure (b), or `not_converged`).
#[test]
fn e18l_s1_regression_weighted() {
    let points = json!([
        [0, 4.357],
        [10, 50.472],
        [20, 46.047],
        [35, 44.186],
        [50, 0.754],
        [65, 0.616],
        [80, 57.102],
        [100, 44.281],
        [150, 55.186],
        [250, 41.496]
    ]);
    e18l_closure(&e18l_curve_model(&points), &points, 1.3116126, "weighted");
}

// --------------------------------------------------------- E18l §3: Barton-Bandis with extreme numbers

/// E18l §3 (RM1-A-06): with JRC 0 and JCS 1e308 under a unit weight of 0,001 the stress is so small that JCS/σ′n
/// overflows, and the term of roughness must not be NaN. φr 30 gives the FS of Mohr-Coulomb with c 0 and φ 30 on the
/// same surface, to 1e-12, with the five methods, on the simple slope and on ACADS 1(a).
#[test]
fn e18l_s3_barton_bandis_with_extreme_numbers_is_mohr_coulomb() {
    for (name, model) in [("simple", simple()), ("acads", acads())] {
        let mut bb = with_material(model.clone(), barton_bandis(30.0, 0.0, 1e308));
        bb["materials"][0]["unit_weight"] = json!(0.001);
        let mut mc = with_material(model, mohr_coulomb(0.0, 30.0));
        mc["materials"][0]["unit_weight"] = json!(0.001);
        assert_same_fos(&bb, &mc, 1e-12, name);
    }
}

/// E18l §3: with JRC > 0 and JCS/σ′n that overflows, the logarithm is log10(JCS) − log10(σ′n). φr 30, JRC 0,1,
/// JCS 1e308 and σ′n 1e-10: θ = 30 + 0,1·318 = 61,8°, so τ = σ′n·tan 61,8°. (Without the fallback the quotient is ∞
/// and θ is capped at 70°.)
#[test]
fn e18l_s3_overflowing_quotient_uses_the_difference_of_logarithms() {
    let tau = barton_bandis_tau(30.0, 0.1, 1e308, 1e-10);
    let expected = 1e-10 * 61.8_f64.to_radians().tan();
    assert!(
        (tau / expected - 1.0).abs() <= 1e-9,
        "τ = {tau}, expected {expected}"
    );
}
