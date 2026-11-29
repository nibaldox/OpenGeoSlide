//! M1-E1 (contract `briefs/07_CONTRATOS_M1.md`): the modifier `anisotropy` (F8.4) and the joint sets `joints` (F8.5),
//! in `crates/ogs-core/src/joints.rs`.
//!
//! The first part of this file is the RED that M1-0 wrote against the stubs `todo!("M1-E1")`: E1 filled `joints.rs`
//! and those tests are green **without a changed assertion** (an assertion that is wrong is corrected by the coordinator
//! with an amendment). The stub tests (`#[should_panic(expected = "M1-E1")]`) are gone with the stubs. The second part,
//! from «M1-E1: tests of the wave M1-1» on, is what `briefs/M1_1_E1_juntas.md` §6 and §7 ask of E1. Each test names its
//! section of the contract.
//!
//! Only Mohr-Coulomb joints and the Hoek-Brown or Mohr-Coulomb matrix are used, so nothing here waits for M1-E2.

use ogs_core::joints::{
    JointWindow, combine_tangent, combine_tau, delta, modifier, rock_fraction, select,
};
use ogs_core::model::{DipDirection, Model};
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

/// The three models of G2: a simple slope, ACADS 1(a) and one with water and seismic.
fn three_models() -> [(&'static str, Value); 3] {
    [("simple", simple()), ("acads", acads()), ("wet", wet())]
}

/// Merges `extra` into material 0 of `doc`.
fn patch_material(mut doc: Value, extra: Value) -> Value {
    for (k, v) in extra.as_object().expect("an object") {
        doc["materials"][0][k] = v.clone();
    }
    doc
}

/// `doc` with its only material replaced by `material` (the region follows its id).
fn with_material(mut doc: Value, material: Value) -> Value {
    doc["regions"][0]["material"] = material["id"].clone();
    doc["materials"] = json!([material]);
    doc
}

/// A Mohr-Coulomb joint set.
fn mc_joint(dip: f64, direction: &str, a: f64, b: f64, c: f64, phi: f64) -> Value {
    json!({"dip": dip, "dip_direction": direction, "a": a, "b": b,
           "strength": {"model": "mohr_coulomb", "cohesion": c, "friction_angle": phi}})
}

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

/// The mirror image `x → −x` of a document (regions, piezometric line, circle and direction). With `flip_joints`, the
/// `dip_direction` of every joint set is reflected with it (F8.0: a joint is in the frame of the model); the modifier is
/// never reflected (it is in the frame of the sliding).
fn mirror(doc: &Value, flip_joints: bool) -> Value {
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
    if flip_joints {
        for m in d["materials"].as_array_mut().unwrap() {
            if let Some(joints) = m["joints"].as_array_mut() {
                for j in joints {
                    let other = if j["dip_direction"] == "right" {
                        "left"
                    } else {
                        "right"
                    };
                    j["dip_direction"] = json!(other);
                }
            }
        }
    }
    d
}

// ------------------------------------------------------------------------------------------ F8.4 values of f(α)

/// F8.4: linear interpolation between the points and a constant value outside them (cSlope `strength.rs:757-783`).
#[test]
fn f8_4_modifier_interpolates_and_is_constant_outside() {
    let points = [
        [-90.0, 1.0],
        [10.0, 1.0],
        [25.0, 0.6],
        [45.0, 0.6],
        [60.0, 1.0],
        [90.0, 1.0],
    ];
    for (alpha, f) in [
        (-90.0, 1.0),
        (0.0, 1.0),
        (10.0, 1.0),
        (17.5, 0.8),
        (25.0, 0.6),
        (35.0, 0.6),
        (52.5, 0.8),
        (60.0, 1.0),
        (90.0, 1.0),
    ] {
        let got = modifier(&points, alpha);
        assert!((got - f).abs() <= 1e-12, "f({alpha}) = {got}, not {f}");
    }
    let short = [[-30.0, 0.5], [30.0, 1.5]];
    for (alpha, f) in [
        (-60.0, 0.5),
        (-30.0, 0.5),
        (0.0, 1.0),
        (15.0, 1.25),
        (30.0, 1.5),
        (80.0, 1.5),
    ] {
        let got = modifier(&short, alpha);
        assert!((got - f).abs() <= 1e-12, "f({alpha}) = {got}, not {f}");
    }
}

// ------------------------------------------------------------------------------------------------- F8.5 values

/// F8.5: β = −dip with `right`, +dip with `left`; δ = |θb − β|, and 180° − δ when δ > 90°.
#[test]
fn f8_5_delta_for_pairs_of_lines() {
    use DipDirection::{Left, Right};
    for (theta_b, dip, dir, expected) in [
        (0.0, 30.0, Right, 30.0),
        (0.0, 30.0, Left, 30.0),
        (20.0, 30.0, Left, 10.0),
        (20.0, 30.0, Right, 50.0),
        (-40.0, 60.0, Left, 80.0),
        (10.0, 80.0, Right, 90.0),
        (0.0, 0.0, Right, 0.0),
        (45.0, 45.0, Left, 0.0),
        (-45.0, 45.0, Right, 0.0),
        (30.0, 90.0, Right, 60.0),
        (30.0, 90.0, Left, 60.0),
        (-60.0, 50.0, Left, 70.0),
    ] {
        let got = delta(theta_b, dip, dir);
        assert!(
            (got - expected).abs() <= 1e-12,
            "δ(θb {theta_b}, dip {dip} {dir:?}) = {got}, not {expected}"
        );
        assert!((0.0..=90.0).contains(&got));
    }
}

/// F8.5: t = 0 if δ ≤ a (first, so a = b at δ = a is the joint), t = 1 if δ ≥ b, linear between them.
#[test]
fn f8_5_rock_fraction_at_the_edges_of_the_window() {
    for (d, a, b, t) in [
        (5.0, 10.0, 20.0, 0.0),
        (10.0, 10.0, 20.0, 0.0),
        (12.5, 10.0, 20.0, 0.25),
        (15.0, 10.0, 20.0, 0.5),
        (20.0, 10.0, 20.0, 1.0),
        (25.0, 10.0, 20.0, 1.0),
        // a = b: a step.
        (4.999, 5.0, 5.0, 0.0),
        (5.0, 5.0, 5.0, 0.0),
        (5.001, 5.0, 5.0, 1.0),
        // a = b = 90: the joint in every base (G2).
        (90.0, 90.0, 90.0, 0.0),
        (0.0, 0.0, 0.0, 0.0),
        (0.1, 0.0, 0.0, 1.0),
        (45.0, 0.0, 90.0, 0.5),
    ] {
        let got = rock_fraction(d, a, b);
        assert!(
            (got - t).abs() <= 1e-12,
            "t(δ {d}, a {a}, b {b}) = {got}, not {t}"
        );
    }
}

/// F8.5: the set with the lowest δ governs, the lowest index on a tie (*Closest*), with its t.
#[test]
fn f8_5_select_the_closest_set() {
    let w0 = JointWindow {
        dip: 35.0,
        dip_direction: DipDirection::Right,
        a: 10.0,
        b: 20.0,
    };
    let w1 = JointWindow {
        dip: 70.0,
        dip_direction: DipDirection::Left,
        a: 5.0,
        b: 5.0,
    };
    // θb = −30: δ0 = 5 (joint 0, t = 0), δ1 = 80.
    assert_eq!(select(&[w0, w1], -30.0), (0, 0.0));
    // θb = −20: δ0 = 15 (t = 0.5), δ1 = 90.
    let (k, t) = select(&[w0, w1], -20.0);
    assert_eq!(k, 0);
    assert!((t - 0.5).abs() <= 1e-12, "{t}");
    // θb = 60: δ0 = 85, δ1 = 10 ≥ b: joint 1 governs with t = 1 (the rock).
    assert_eq!(select(&[w0, w1], 60.0), (1, 1.0));
    // A tie: the lowest index.
    let twin = JointWindow {
        dip_direction: DipDirection::Left,
        ..w0
    };
    // θb = 0: δ = 35 for both.
    assert_eq!(select(&[w0, twin], 0.0).0, 0);
    assert_eq!(select(&[twin, w0], 0.0).0, 0);
    // One set.
    assert_eq!(select(&[w1], 70.0), (0, 0.0));
}

/// F8.5: the weights (1 − t) for the joint and t for the rock, in the tangent and in τ.
#[test]
fn f8_5_combination_of_two_tangents_and_two_taus() {
    let (c, t) = combine_tangent(0.25, (10.0, 0.5), (50.0, 1.0));
    assert!(
        (c - 20.0).abs() <= 1e-12 && (t - 0.625).abs() <= 1e-12,
        "({c}, {t})"
    );
    assert_eq!(combine_tangent(0.0, (10.0, 0.5), (50.0, 1.0)), (10.0, 0.5));
    let tau = combine_tau(0.5, 10.0, 30.0);
    assert!((tau - 20.0).abs() <= 1e-12, "{tau}");
    assert_eq!(combine_tau(0.0, 7.0, 30.0), 7.0);
}

// ------------------------------------------------------------------------------- G2 identities of the fixed laws

/// G2 (≤ 1e-12): a modifier `f ≡ 1` is the material without modifier, in Mohr-Coulomb, undrained and SHANSEP.
#[test]
fn g2_modifier_one_is_no_modifier() {
    let one = json!([[-90, 1.0], [90, 1.0]]);
    for (name, model) in three_models() {
        let with = patch_material(model.clone(), json!({ "anisotropy": one }));
        assert_same_fos(&with, &model, 1e-12, &format!("{name}: mohr_coulomb f = 1"));
    }
    let undrained = with_material(
        acads(),
        json!({"id": "u", "name": "U", "model": "undrained", "unit_weight": 20, "undrained_strength": 30,
               "strength_datum": 35, "strength_gradient": 2, "strength_limit": 50}),
    );
    let with = patch_material(undrained.clone(), json!({ "anisotropy": one }));
    assert_same_fos(&with, &undrained, 1e-12, "undrained f = 1");
    let shansep = with_material(
        acads(),
        json!({"id": "s", "name": "S", "model": "shansep", "unit_weight": 18, "shansep": {"ratio": 0.3, "ocr": 2}}),
    );
    let with = patch_material(shansep.clone(), json!({ "anisotropy": one }));
    assert_same_fos(&with, &shansep, 1e-12, "shansep f = 1");
}

/// G2 (≤ 1e-12): a constant modifier m is Mohr-Coulomb(c·m, φ·m) (φ in degrees, F8.4); Su·m in undrained and in
/// SHANSEP (a constant m is a ratio m·S).
#[test]
fn g2_constant_modifier_scales_c_and_the_angle() {
    let m = 0.8;
    let constant = json!([[-90, m], [90, m]]);
    for (name, model) in three_models() {
        let c = model["materials"][0]["cohesion"].as_f64().unwrap();
        let phi = model["materials"][0]["friction_angle"].as_f64().unwrap();
        let with = patch_material(model.clone(), json!({ "anisotropy": constant }));
        let scaled = patch_material(
            model.clone(),
            json!({"cohesion": c * m, "friction_angle": phi * m}),
        );
        assert_same_fos(
            &with,
            &scaled,
            1e-12,
            &format!("{name}: mohr_coulomb f = {m}"),
        );
    }
    let undrained = |su: f64, extra: Value| {
        let mut mat = json!({"id": "u", "name": "U", "model": "undrained", "unit_weight": 20, "undrained_strength": su});
        for (k, v) in extra.as_object().unwrap() {
            mat[k] = v.clone();
        }
        with_material(acads(), mat)
    };
    assert_same_fos(
        &undrained(30.0, json!({ "anisotropy": constant })),
        &undrained(30.0 * m, json!({})),
        1e-12,
        "undrained f = m",
    );
    let shansep = |ratio: f64, extra: Value| {
        let mut mat = json!({"id": "s", "name": "S", "model": "shansep", "unit_weight": 18,
                             "shansep": {"ratio": ratio, "ocr": 2}});
        for (k, v) in extra.as_object().unwrap() {
            mat[k] = v.clone();
        }
        with_material(acads(), mat)
    };
    assert_same_fos(
        &shansep(0.3, json!({ "anisotropy": constant })),
        &shansep(0.3 * m, json!({})),
        1e-12,
        "shansep f = m",
    );
}

/// G2 (≤ 1e-12): a joint set equal to the rock is the rock, whatever its window and its dip.
#[test]
fn g2_a_joint_equal_to_the_rock_is_the_rock() {
    for (name, model) in three_models() {
        let c = model["materials"][0]["cohesion"].as_f64().unwrap();
        let phi = model["materials"][0]["friction_angle"].as_f64().unwrap();
        let joints = json!([
            mc_joint(30.0, "right", 10.0, 25.0, c, phi),
            mc_joint(80.0, "left", 0.0, 90.0, c, phi)
        ]);
        let with = patch_material(model.clone(), json!({ "joints": joints }));
        assert_same_fos(&with, &model, 1e-12, &format!("{name}: joint = rock"));
    }
}

/// G2 (≤ 1e-12): a = b = 90 is the joint in every base (t = 0 for any δ ≤ 90).
#[test]
fn g2_a_equal_b_equal_90_is_the_joint_everywhere() {
    for (name, model) in three_models() {
        let c = model["materials"][0]["cohesion"].as_f64().unwrap();
        let phi = model["materials"][0]["friction_angle"].as_f64().unwrap();
        let rock = patch_material(
            model.clone(),
            json!({"cohesion": 4.0 * c + 20.0, "friction_angle": 40.0,
                   "joints": [mc_joint(25.0, "left", 90.0, 90.0, c, phi)]}),
        );
        assert_same_fos(&rock, &model, 1e-12, &format!("{name}: a = b = 90"));
    }
}

/// G2 (≤ 1e-9, the loop): a = b = 90 over a Hoek-Brown matrix is the Mohr-Coulomb joint in every base; the base goes
/// through the loop of F8.8 with t = 0.
#[test]
fn g2_a_equal_b_equal_90_over_hoek_brown_is_the_joint() {
    for (name, model) in three_models() {
        let c = model["materials"][0]["cohesion"].as_f64().unwrap();
        let phi = model["materials"][0]["friction_angle"].as_f64().unwrap();
        let mut rock = json!({"id": "roca", "name": "Roca", "model": "hoek_brown", "unit_weight": 0, "ucs": 60000,
                              "gsi": 55, "mi": 12, "disturbance": 0.7,
                              "joints": [mc_joint(40.0, "right", 90.0, 90.0, c, phi)]});
        rock["unit_weight"] = model["materials"][0]["unit_weight"].clone();
        assert_same_fos(
            &with_material(model.clone(), rock),
            &model,
            1e-9,
            &format!("{name}: HB, a = b = 90"),
        );
    }
}

/// F8.6 with F8.5 (≤ 1e-12): the residual state uses the residual pair of a Mohr-Coulomb joint, as if it were its peak.
#[test]
fn f8_6_the_residual_state_of_a_joint() {
    for (name, model) in three_models() {
        let mut residual = mc_joint(30.0, "right", 10.0, 25.0, 1.0, 25.0);
        residual["strength"]["residual"] = json!({"cohesion": 0.5, "friction_angle": 18.0});
        let mut state = patch_material(
            model.clone(),
            json!({"cohesion": 20.0, "friction_angle": 35.0, "residual": {"cohesion": 6.0, "friction_angle": 28.0},
                   "joints": [residual]}),
        );
        state["analysis"]["strength_state"] = json!("residual");
        let plain = patch_material(
            model.clone(),
            json!({"cohesion": 6.0, "friction_angle": 28.0,
                   "joints": [mc_joint(30.0, "right", 10.0, 25.0, 0.5, 18.0)]}),
        );
        assert_same_fos(&state, &plain, 1e-12, &format!("{name}: residual joint"));
    }
}

// ------------------------------------------------------------------------------------------------------ G3 mirror

/// A Mohr-Coulomb rock with two asymmetric joint sets.
///
/// The three models slide from right to left with base inclinations θb between about 0° and 54°: set 0 (β = +30°)
/// governs the bases with |θb − 30| < 25, set 1 (β = −10°) is the closest one under θb = 10° and leaves the rock there
/// (δ ≥ 10 > b), so a part of the base is the joint, a part the mix and a part the rock.
fn jointed(model: Value) -> Value {
    patch_material(
        model,
        json!({"cohesion": 15.0, "friction_angle": 38.0,
               "joints": [mc_joint(30.0, "left", 8.0, 25.0, 0.0, 22.0), mc_joint(10.0, "right", 5.0, 5.0, 2.0, 26.0)]}),
    )
}

/// G3 (≤ 1e-9): the mirror image of a model with joints, with `dip_direction` reflected, gives the same FS; the
/// negative control, without reflecting `dip_direction`, gives another FS.
#[test]
fn g3_mirror_with_the_dip_direction_reflected() {
    for (name, model) in three_models() {
        let doc = jointed(model);
        assert_same_fos(&doc, &mirror(&doc, true), 1e-9, &format!("{name}: mirror"));
        let (a, b) = (fos(&doc), fos(&mirror(&doc, false)));
        assert!(
            a.iter()
                .zip(&b)
                .any(|(x, y)| (x - y).abs() > 1e-6 * x.abs()),
            "{name}: the control without reflecting dip_direction must change the FS: {a:?} {b:?}"
        );
    }
}

/// G3 (≤ 1e-9): the modifier is not reflected; the mirror image keeps the same points and the same FS (X38 §3.4).
#[test]
fn g3_mirror_does_not_reflect_the_modifier() {
    let points = json!([
        [-90, 1.0],
        [10, 1.0],
        [25, 0.6],
        [45, 0.6],
        [60, 1.0],
        [90, 1.0]
    ]);
    for (name, model) in three_models() {
        let doc = patch_material(model, json!({ "anisotropy": points }));
        assert_same_fos(
            &doc,
            &mirror(&doc, false),
            1e-9,
            &format!("{name}: mirror of the modifier"),
        );
    }
}

/// G3 (≤ 1e-9) over a Hoek-Brown matrix, with the joint inside the loop.
#[test]
fn g3_mirror_over_hoek_brown() {
    let rock = json!({"id": "roca", "name": "Roca", "model": "hoek_brown", "unit_weight": 20, "ucs": 3000,
                      "gsi": 30, "mi": 8, "disturbance": 0.5,
                      "joints": [mc_joint(30.0, "left", 8.0, 25.0, 0.0, 22.0)]});
    let doc = with_material(acads(), rock);
    assert_same_fos(&doc, &mirror(&doc, true), 1e-9, "HB: mirror");
}

/// F8.10: a base governed by a joint reports `law: "joint"` with its set and t, and only that entry; a base with the
/// modifier reports its factor.
#[test]
fn f8_10_the_report_of_the_joints_and_the_modifier() {
    let doc = jointed(acads());
    let out: Value = serde_json::from_str(&analyze_json(&doc.to_string()).unwrap()).unwrap();
    for r in out["results"].as_array().unwrap() {
        let entries = r["strength"]["slices"].as_array().expect("entries");
        assert!(!entries.is_empty());
        assert!(
            r["strength"].get("passes").is_none(),
            "two linear laws need no loop: {r}"
        );
        let mut last = None;
        for e in entries {
            assert_eq!(e["law"], "joint");
            let t = e["rock_fraction"].as_f64().unwrap();
            assert!((0.0..1.0).contains(&t) && e.get("normal_stress").is_none());
            let index = e["index"].as_u64().unwrap();
            assert!(
                last.is_none_or(|l| index > l),
                "one entry per slice, in order"
            );
            last = Some(index);
        }
    }
    let doc = patch_material(acads(), json!({"anisotropy": [[-90, 0.9], [90, 1.1]]}));
    let out: Value = serde_json::from_str(&analyze_json(&doc.to_string()).unwrap()).unwrap();
    let r = &out["results"][0];
    let soil = r["slices"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| {
            ["weight", "cohesion", "tan_phi"]
                .iter()
                .any(|k| s[*k].as_f64().unwrap() != 0.0)
        })
        .count();
    let entries = r["strength"]["slices"].as_array().unwrap();
    assert_eq!(entries.len(), soil);
    assert!(
        entries
            .iter()
            .all(|e| e["law"] == "anisotropy" && e["factor"].as_f64().unwrap() > 0.9)
    );
}

// ===================================================================================================================
// M1-E1: tests of the wave M1-1 (`briefs/M1_1_E1_juntas.md` §6 and §7)
// ===================================================================================================================

/// The report of the analysis of `doc`, as JSON.
fn report(doc: &Value) -> Value {
    let out = analyze_json(&doc.to_string()).unwrap_or_else(|e| panic!("{e}\n{doc}"));
    serde_json::from_str(&out).expect("the report is JSON")
}

fn num(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("a number, not {v}"))
}

/// `a` and `b` within `rel` relative (absolute under 1).
fn near(a: f64, b: f64, rel: f64) -> bool {
    (a - b).abs() <= rel * a.abs().max(b.abs()).max(1.0)
}

/// A slice that is not inert, as `methods::is_inert` reads it: it has soil.
fn is_soil(slice: &Value) -> bool {
    ["weight", "cohesion", "tan_phi"]
        .iter()
        .any(|k| num(&slice[*k]) != 0.0)
}

/// θb of a slice of the report, in degrees: `atan((y_right − y_left)/width)` (F8.5), in the frame of the model.
fn theta_b_deg(slice: &Value) -> f64 {
    let rise = num(&slice["y_base_right"]) - num(&slice["y_base_left"]);
    let run = num(&slice["x_right"]) - num(&slice["x_left"]);
    (rise / run).atan().to_degrees()
}

/// The windows and the Mohr-Coulomb pairs `(c, tan φ)` of the joint sets of material 0 of `doc`.
fn joint_sets(doc: &Value) -> (Vec<JointWindow>, Vec<(f64, f64)>) {
    let joints = doc["materials"][0]["joints"].as_array().expect("joints");
    let windows = joints
        .iter()
        .map(|j| JointWindow {
            dip: num(&j["dip"]),
            dip_direction: if j["dip_direction"] == "right" {
                DipDirection::Right
            } else {
                DipDirection::Left
            },
            a: num(&j["a"]),
            b: num(&j["b"]),
        })
        .collect();
    let pairs = joints
        .iter()
        .map(|j| {
            assert_eq!(j["strength"]["model"], "mohr_coulomb");
            (
                num(&j["strength"]["cohesion"]),
                num(&j["strength"]["friction_angle"]).to_radians().tan(),
            )
        })
        .collect();
    (windows, pairs)
}

/// The entries of `strength.slices` of one method, by slice index.
fn entries_by_index(result: &Value) -> std::collections::BTreeMap<u64, Value> {
    result["strength"]["slices"]
        .as_array()
        .map(|list| {
            list.iter()
                .map(|e| (e["index"].as_u64().expect("index"), e.clone()))
                .collect()
        })
        .unwrap_or_default()
}

/// The mirror image `x → −x` of a document, like [`mirror`], also for a fixed polyline and for the windows of a search.
/// With `flip_joints` the `dip_direction` of every joint set is reflected (F8.0); the modifier never is.
fn reflect(doc: &Value, flip_joints: bool) -> Value {
    let flip = |p: &Value| json!([-num(&p[0]), p[1]]);
    let reversed = |list: &Value| -> Value {
        Value::Array(list.as_array().unwrap().iter().rev().map(flip).collect())
    };
    let mut d = doc.clone();
    for r in d["regions"].as_array_mut().unwrap() {
        r["polygon"] = reversed(&r["polygon"]);
    }
    if d["water"]["piezometric_line"].is_array() {
        d["water"]["piezometric_line"] = reversed(&d["water"]["piezometric_line"]);
    }
    d["slope"]["direction"] = match d["slope"]["direction"].as_str() {
        Some("right_to_left") => json!("left_to_right"),
        Some("left_to_right") => json!("right_to_left"),
        other => panic!("reflect needs an explicit direction, got {other:?}"),
    };
    if d["analysis"]["surface"]["xc"].is_number() {
        d["analysis"]["surface"]["xc"] = json!(-num(&d["analysis"]["surface"]["xc"]));
    }
    if d["analysis"]["surface"]["points"].is_array() {
        d["analysis"]["surface"]["points"] = reversed(&d["analysis"]["surface"]["points"]);
    }
    for key in ["entry", "exit"] {
        if let Some(w) = d["analysis"]["search"][key].as_array() {
            d["analysis"]["search"][key] = json!([-num(&w[1]), -num(&w[0])]);
        }
    }
    if flip_joints {
        for m in d["materials"].as_array_mut().unwrap() {
            if let Some(joints) = m["joints"].as_array_mut() {
                for j in joints {
                    let other = if j["dip_direction"] == "right" {
                        "left"
                    } else {
                        "right"
                    };
                    j["dip_direction"] = json!(other);
                }
            }
        }
    }
    d
}

/// The modifier `[[α, f], …]` reflected: `f(α) → f(−α)`. It is **not** what the mirror image of a model does (F8.0).
fn reflected_points(points: &Value) -> Value {
    Value::Array(
        points
            .as_array()
            .unwrap()
            .iter()
            .rev()
            .map(|p| json!([-num(&p[0]), p[1]]))
            .collect(),
    )
}

/// Every method of `a` and of `b` gives a different FS, by more than `rel` relative: a negative control.
fn assert_other_fos(a: &Value, b: &Value, rel: f64, what: &str) {
    let (fa, fb) = (fos(a), fos(b));
    assert_eq!(fa.len(), fb.len(), "{what}");
    assert!(
        fa.iter()
            .zip(&fb)
            .all(|(x, y)| (x - y).abs() > rel * x.abs()),
        "{what}: the FS must change: {fa:?} {fb:?}"
    );
}

// ------------------------------------------------------------------------------------- F8.4 and F8.5: more values

/// F8.4: the value at a point of the list is its `f`, a stretch between two equal `f` is that `f` (both bit for bit, so
/// a constant modifier multiplies by exactly `m`), and between two points the value stays between their `f`.
#[test]
fn f8_4_modifier_is_exact_at_its_points_and_on_constant_stretches() {
    let points = [
        [-90.0, 0.3],
        [-12.5, 0.7],
        [0.1, 0.7],
        [33.3, 1.9],
        [61.0, 0.0],
        [90.0, 0.2],
    ];
    for [alpha, f] in points {
        assert_eq!(
            modifier(&points, alpha).to_bits(),
            f.to_bits(),
            "α = {alpha}"
        );
    }
    for k in 0..=1000 {
        let alpha = -12.5 + 12.6 * f64::from(k) / 1000.0;
        assert_eq!(
            modifier(&points, alpha).to_bits(),
            0.7_f64.to_bits(),
            "α = {alpha}"
        );
    }
    for w in points.windows(2) {
        let (lo, hi) = (w[0][1].min(w[1][1]), w[0][1].max(w[1][1]));
        let mut last = w[0][1];
        for k in 1..200 {
            let alpha = w[0][0] + (w[1][0] - w[0][0]) * f64::from(k) / 200.0;
            let f = modifier(&points, alpha);
            assert!(
                (lo..=hi).contains(&f),
                "f({alpha}) = {f} outside [{lo}, {hi}]"
            );
            // Monotone on each stretch, toward the next point.
            assert!(
                (f - last) * (w[1][1] - w[0][1]) >= 0.0,
                "f({alpha}) = {f} after {last}"
            );
            last = f;
        }
    }
    // Outside the ends, also beyond [−90, 90].
    assert_eq!(modifier(&points, -90.000001), 0.3);
    assert_eq!(modifier(&points, -1e6), 0.3);
    assert_eq!(modifier(&points, 90.000001), 0.2);
    assert_eq!(modifier(&points, 1e6), 0.2);
    // Continuous at a point of the list.
    for [alpha, f] in points {
        for side in [-1e-9, 1e-9] {
            assert!(
                (modifier(&points, alpha + side) - f).abs() <= 1e-9,
                "α = {alpha}"
            );
        }
    }
    // A list that does not reach ±90: constant from its ends.
    let inner = [[-20.0, 0.9], [15.0, 1.4]];
    assert_eq!(modifier(&inner, -89.0), 0.9);
    assert_eq!(modifier(&inner, 89.0), 1.4);
    // A constant modifier of several points.
    let m = 0.8;
    let constant = [[-90.0, m], [-7.0, m], [13.0, m], [90.0, m]];
    for k in 0..=3600 {
        let alpha = -90.0 + f64::from(k) / 20.0;
        assert_eq!(
            modifier(&constant, alpha).to_bits(),
            m.to_bits(),
            "α = {alpha}"
        );
    }
}

/// F8.5, δ in each quadrant of (the sign of θb, the side of the dip), with β = −dip for `right` and +dip for `left`:
/// the base and the joint on the same side subtract, on opposite sides they add, and over 90° the angle folds.
#[test]
fn f8_5_delta_in_every_quadrant() {
    use DipDirection::{Left, Right};
    for (theta_b, dip, dir, expected) in [
        // θb > 0 (the base rises toward +x) and the joint dips to the left (it rises toward +x too): |θb − dip|.
        (40.0, 25.0, Left, 15.0),
        (25.0, 40.0, Left, 15.0),
        (10.0, 85.0, Left, 75.0),
        // θb > 0 and the joint dips to the right: θb + dip, folded over 90°.
        (40.0, 25.0, Right, 65.0),
        (40.0, 50.0, Right, 90.0),
        (40.0, 75.0, Right, 65.0),
        (70.0, 80.0, Right, 30.0),
        // θb < 0 (the base dips to the right) and the joint dips to the right: ||θb| − dip|.
        (-48.5, 50.5, Right, 2.0),
        (-48.5, 3.75, Right, 44.75),
        (-10.0, 85.0, Right, 75.0),
        // θb < 0 and the joint dips to the left: |θb| + dip, folded over 90°.
        (-40.0, 25.0, Left, 65.0),
        (-40.0, 50.0, Left, 90.0),
        (-40.0, 75.0, Left, 65.0),
        (-70.0, 80.0, Left, 30.0),
    ] {
        let got = delta(theta_b, dip, dir);
        assert!(
            (got - expected).abs() <= 1e-12,
            "δ(θb {theta_b}, dip {dip} {dir:?}) = {got}, not {expected}"
        );
    }
}

/// F8.5, the edges of δ: 0° (parallel lines), 90° (perpendicular ones), horizontal and vertical joints, where
/// `dip_direction` names the same line twice, and nearly vertical lines that dip to opposite sides, which are nearly
/// parallel (E18a §2).
#[test]
fn f8_5_delta_at_the_edges() {
    use DipDirection::{Left, Right};
    // Parallel: 0°, exactly.
    for theta_b in [-89.0, -45.0, -0.5, 0.0, 12.25, 60.0, 89.0_f64] {
        let (dip, dir) = if theta_b < 0.0 {
            (-theta_b, Right)
        } else {
            (theta_b, Left)
        };
        assert_eq!(delta(theta_b, dip, dir), 0.0, "θb = {theta_b}");
    }
    // Perpendicular: 90°.
    for (theta_b, dip, dir) in [
        (0.0, 90.0, Right),
        (0.0, 90.0, Left),
        (30.0, 60.0, Right),
        (-30.0, 60.0, Left),
        (45.0, 45.0, Right),
        (-45.0, 45.0, Left),
        (90.0, 0.0, Left),
        (-90.0, 0.0, Right),
    ] {
        let got = delta(theta_b, dip, dir);
        assert!(
            (got - 90.0).abs() <= 1e-12,
            "δ(θb {theta_b}, dip {dip} {dir:?}) = {got}"
        );
    }
    // A horizontal joint (dip 0) and a vertical one (dip 90) are one line whatever `dip_direction` says.
    for k in -90..=90 {
        let theta_b = f64::from(k);
        assert_eq!(delta(theta_b, 0.0, Right), delta(theta_b, 0.0, Left));
        assert_eq!(delta(theta_b, 0.0, Right), theta_b.abs());
        let (r, l) = (delta(theta_b, 90.0, Right), delta(theta_b, 90.0, Left));
        assert!((r - l).abs() <= 1e-12 && (r - (90.0 - theta_b.abs())).abs() <= 1e-12);
    }
    // Lines that dip to opposite sides and are nearly vertical are nearly parallel: the angle folds.
    for (theta_b, dip, dir, expected) in [
        (89.0, 89.0, Right, 2.0),
        (-89.0, 89.0, Left, 2.0),
        (89.9, 89.9, Right, 0.2),
        (-89.5, 90.0, Left, 0.5),
        (88.0, 90.0, Right, 2.0),
        // A vertical base is one line with θb = +90 and with θb = −90.
        (90.0, 30.0, Left, 60.0),
        (-90.0, 30.0, Left, 60.0),
        (90.0, 90.0, Right, 0.0),
        (-90.0, 90.0, Left, 0.0),
    ] {
        let got = delta(theta_b, dip, dir);
        assert!(
            (got - expected).abs() <= 1e-9,
            "δ(θb {theta_b}, dip {dip} {dir:?}) = {got}, not {expected}"
        );
    }
}

/// F8.5 and F8.0: δ stays in [0°, 90°], it is the same in the mirror image (`−θb` and the other `dip_direction`), bit
/// for bit, and it is symmetric on the two sides of the joint.
#[test]
fn f8_5_delta_range_mirror_and_symmetry() {
    use DipDirection::{Left, Right};
    for i in -360..=360 {
        let theta_b = f64::from(i) * 0.25;
        for j in 0..=180 {
            let dip = f64::from(j) * 0.5;
            let (r, l) = (delta(theta_b, dip, Right), delta(theta_b, dip, Left));
            assert!((0.0..=90.0).contains(&r) && (0.0..=90.0).contains(&l));
            assert_eq!(r.to_bits(), delta(-theta_b, dip, Left).to_bits());
            assert_eq!(l.to_bits(), delta(-theta_b, dip, Right).to_bits());
        }
    }
    // The two sides of a joint that dips 30° to the left (β = +30°).
    for k in 0..=120 {
        let x = f64::from(k) * 0.5;
        let (above, below) = (delta(30.0 + x, 30.0, Left), delta(30.0 - x, 30.0, Left));
        assert!(
            (above - below).abs() <= 1e-12 && (above - x).abs() <= 1e-12,
            "x = {x}"
        );
    }
}

/// F8.5: t does not decrease with δ, stays in [0, 1], is 0 up to a and 1 from b; with a = b it is a step whose edge is
/// the joint.
#[test]
fn f8_5_rock_fraction_is_monotone() {
    for (a, b) in [
        (0.0, 0.0),
        (0.0, 90.0),
        (10.0, 20.0),
        (5.0, 5.0),
        (1.5, 7.5),
        (90.0, 90.0),
        (37.0, 90.0),
    ] {
        let mut last = 0.0;
        for k in 0..=9000 {
            let d = f64::from(k) / 100.0;
            let t = rock_fraction(d, a, b);
            assert!(
                (0.0..=1.0).contains(&t) && t >= last,
                "t(δ {d}, a {a}, b {b}) = {t} after {last}"
            );
            assert_eq!(t == 0.0, d <= a, "t(δ {d}, a {a}, b {b}) = {t}");
            if d >= b && d > a {
                assert_eq!(t, 1.0, "t(δ {d}, a {a}, b {b})");
            }
            last = t;
        }
    }
}

/// F8.5, *Closest* with up to four sets: the lowest δ governs, the lowest index on a tie of any number of sets, and only
/// that set is looked at: a base outside the window of the closest set is the rock even inside the window of another
/// one (the rule «worst case» is not in v0.8, E18a §1).
#[test]
fn f8_5_select_among_four_sets() {
    use DipDirection::{Left, Right};
    let set = |dip: f64, dip_direction, a: f64, b: f64| JointWindow {
        dip,
        dip_direction,
        a,
        b,
    };
    let four = [
        set(60.0, Left, 5.0, 15.0),
        set(20.0, Left, 2.0, 2.0),
        set(10.0, Right, 0.0, 30.0),
        set(80.0, Right, 10.0, 10.0),
    ];
    for (theta_b, k, t) in [
        (58.0, 0, 0.0),
        (50.0, 0, 0.5),
        (41.0, 0, 1.0),
        (39.0, 1, 1.0),
        (21.5, 1, 0.0),
        (16.0, 1, 1.0),
        (-10.0, 2, 0.0),
        (-25.0, 2, 0.5),
        (-44.0, 2, 1.0),
        (-46.0, 3, 1.0),
        (-75.0, 3, 0.0),
        // Nearly vertical, rising toward +x: the closest line is the one that dips 80° to the right (δ = 12°).
        (88.0, 3, 1.0),
        (89.5, 3, 1.0),
    ] {
        let (got_k, got_t) = select(&four, theta_b);
        assert!(
            got_k == k && (got_t - t).abs() <= 1e-12,
            "θb = {theta_b}: ({got_k}, {got_t}), not ({k}, {t})"
        );
    }
    // Only the closest set: θb = 16° is 4° from set 1 (a step of 2°: the rock) and 26° from set 2, inside its window.
    assert_eq!(select(&four, 16.0), (1, 1.0));
    assert!(rock_fraction(delta(16.0, 10.0, Right), 0.0, 30.0) < 1.0);
    // A tie of four: the lowest index, in any order of the list.
    let twins = [
        set(35.0, Right, 0.0, 90.0),
        set(35.0, Left, 0.0, 90.0),
        set(35.0, Right, 40.0, 40.0),
        set(35.0, Left, 20.0, 50.0),
    ];
    assert_eq!(select(&twins, 0.0).0, 0);
    for first in 0..4 {
        let mut order = twins;
        order.swap(0, first);
        let (k, t) = select(&order, 0.0);
        assert_eq!(k, 0);
        assert_eq!(t, rock_fraction(35.0, order[0].a, order[0].b));
    }
    // The same set twice does not change the result.
    assert_eq!(select(&[four[0], four[0]], 50.0), select(&four[..1], 50.0));
}

/// F8.5: the weights (1 − t, t) of the combination. `t = 0` is the joint and two equal parts are that part, bit for bit
/// (G2), and the result stays between the two parts.
#[test]
fn f8_5_combination_is_exact_at_its_ends() {
    for &(joint, matrix) in &[
        (68.303, 148.537),
        (0.0, 1e6),
        (5.0, 5.0),
        (0.1, 0.3),
        (700.0, 3.0),
    ] {
        assert_eq!(
            combine_tau(0.0, joint, matrix).to_bits(),
            f64::to_bits(joint)
        );
        for k in 0..1000 {
            let t = f64::from(k) / 1000.0;
            let tau = combine_tau(t, joint, matrix);
            assert!(
                (joint.min(matrix)..=joint.max(matrix)).contains(&tau),
                "{tau}"
            );
            let weighted = (1.0 - t) * joint + t * matrix;
            assert!(
                (tau - weighted).abs() <= 1e-12 * weighted.abs().max(1.0),
                "{tau} vs {weighted}"
            );
            assert_eq!(combine_tau(t, joint, joint).to_bits(), f64::to_bits(joint));
            assert_eq!(
                combine_tangent(t, (joint, matrix), (joint, matrix)),
                (joint, matrix)
            );
        }
    }
    let (c, tan_phi) = combine_tangent(1.0 / 12.0, (5.0, 0.5), (48.0, 0.75));
    assert!(
        (c - (5.0 + 43.0 / 12.0)).abs() <= 1e-12 && (tan_phi - (0.5 + 0.25 / 12.0)).abs() <= 1e-12
    );
}

// ------------------------------------------------------------------------ E18a §4: slice 7 of *Compound Strength*

/// τ of the generalized Hoek-Brown envelope at the effective normal stress `sn > 0` (Hoek, Carranza-Torres and Corkum
/// 2002: eqs. 3 to 5 for mb, s and a, eq. 2 for the envelope and eqs. 8 to 10, the form of Balmer). Written here
/// apart from the engine, with σ3 as the parameter and a plain bisection.
fn hoek_brown_tau(ucs: f64, gsi: f64, mi: f64, d: f64, sn: f64) -> f64 {
    let mb = mi * ((gsi - 100.0) / (28.0 - 14.0 * d)).exp();
    let s = ((gsi - 100.0) / (9.0 - 3.0 * d)).exp();
    let a = 0.5 + ((-gsi / 15.0).exp() - (-20.0_f64 / 3.0).exp()) / 6.0;
    let point = |s3: f64| {
        let base = mb * s3 / ucs + s;
        // σ1 − σ3 and dσ1/dσ3.
        let (diff, k) = (ucs * base.powf(a), 1.0 + a * mb * base.powf(a - 1.0));
        (s3 + diff / (k + 1.0), diff * k.sqrt() / (k + 1.0))
    };
    // σn grows with σ3, from the tensile strength σt = −s·σci/mb.
    let (mut lo, mut hi) = (-s * ucs / mb * (1.0 - 1e-12), sn);
    for _ in 0..200 {
        let mid = 0.5 * (lo + hi);
        if point(mid).0 < sn {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    point(0.5 * (lo + hi)).1
}

/// The intact rock and the two joint sets of the example *Compound Strength* of SLOPE/W (E18a §4, X43 §2.2): Hoek-Brown
/// with σci 20 MPa, mi 10, GSI 35 and D 0.9; set 1 dips 50.5° to the right (A 1.5, B 7.5; c 5, φ 26) and set 2 dips
/// 3.75° to the right (A 2.5, B 8.75; c 0, φ 18.5). γ = 20.
fn compound_rock() -> Value {
    json!({"id": "roca", "name": "Intacto", "model": "hoek_brown", "unit_weight": 20.0,
           "ucs": 20000.0, "gsi": 35.0, "mi": 10.0, "disturbance": 0.9,
           "joints": [mc_joint(50.5, "right", 1.5, 7.5, 5.0, 26.0), mc_joint(3.75, "right", 2.5, 8.75, 0.0, 18.5)]})
}

/// E18a §4, the value of slice 7 of *Compound Strength*: the base dips 48.5° to the right (θb = −48.5°) with
/// σ′n = 129.79. Set 1 governs (δ = 2° against 44.75° of set 2) with t = (2 − 1.5)/(7.5 − 1.5) = 0.08333, and
/// τ = 74.987 ± 0.01 between the joint (68.303 ± 0.005) and the Hoek-Brown rock (148.537 ± 0.005).
///
/// The same value through `strength::base_law` and `strength::tau`, with the Hoek-Brown of the engine, is in the unit
/// tests of `joints.rs` (`slice_7_of_compound_strength_through_the_base_law`).
#[test]
fn e18a_slice_7_of_compound_strength() {
    let sigma = 129.79;
    let (windows, pairs) = joint_sets(&json!({"materials": [compound_rock()]}));
    assert!((delta(-48.5, windows[0].dip, windows[0].dip_direction) - 2.0).abs() <= 1e-12);
    assert!((delta(-48.5, windows[1].dip, windows[1].dip_direction) - 44.75).abs() <= 1e-12);
    let (k, t) = select(&windows, -48.5);
    assert_eq!(k, 0, "set 1 governs");
    assert!((t - 0.08333).abs() <= 5e-6, "t = {t}");
    let tau_joint = pairs[0].0 + sigma * pairs[0].1;
    assert!(
        (tau_joint - 68.303).abs() <= 0.005,
        "τ of the joint = {tau_joint}"
    );
    let tau_rock = hoek_brown_tau(20000.0, 35.0, 10.0, 0.9, sigma);
    assert!(
        (tau_rock - 148.537).abs() <= 0.005,
        "τ of the rock = {tau_rock}"
    );
    let tau = combine_tau(t, tau_joint, tau_rock);
    assert!((tau - 74.987).abs() <= 0.01, "τ = {tau}");
    // The count of the example (E18a §1): (148.537 − 68.303)/(7.5 − 1.5)·(2 − 1.5) + 68.303.
    let published = (148.537 - 68.303) / (7.5 - 1.5) * (2.0 - 1.5) + 68.303;
    assert!(
        (tau - published).abs() <= 0.005,
        "τ = {tau}, the count of the example = {published}"
    );
    println!(
        "slice 7 of Compound: t = {t}, τ_joint = {tau_joint}, τ_rock = {tau_rock}, τ = {tau} (74.987 ± 0.01)"
    );
    // The same base in the right-hand slope of the example (it dips 48.5° to the left) is 81° from set 1 and
    // 52.25° from set 2: the rock.
    assert_eq!(select(&windows, 48.5), (1, 1.0));
}

/// The left-hand slope of *Compound Strength* (X43 §2.2: 25 m at about 30°, γ = 20, no water), which slides to the
/// right, on a fixed polyline of the two sets: a scarp that dips 48.5° to the right from the crest (slice 7 of the
/// example) and a base that dips 3.75° to the right, along set 2, out through the face.
fn compound_slope() -> Value {
    let scarp = 18.0 / 48.5_f64.to_radians().tan();
    let knee = [-80.0 + scarp, 32.0];
    // The base meets the face y = 50 − (25/44)·(x + 65).
    let (flat, face) = (3.75_f64.to_radians().tan(), 25.0 / 44.0);
    let x = (32.0 + flat * knee[0] - 50.0 + face * 65.0) / (flat - face);
    let exit = [x, 32.0 - flat * (x - knee[0])];
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [compound_rock()],
        "regions": [{"material": "roca", "polygon": [[-100, 0], [-100, 50], [-65, 50], [-21, 25], [21, 25],
                                                      [65, 50], [100, 50], [100, 0]]}],
        "slope": {"direction": "left_to_right"},
        "analysis": {"methods": ["spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"], "slices": 40,
                     "surface": {"type": "polyline", "points": [[-80.0, 50.0], knee, exit]}}
    })
}

/// F8.5 and F8.8 inside the loop, end to end: on the polyline of the two sets of *Compound Strength*, every base of the
/// scarp is set 1 with t = 0.08333 and every base of the flat part is set 2 with t = 0; the strength that the method
/// used on each base is the combination of the joint and of the Hoek-Brown rock at the σ′n of the report.
#[test]
fn f8_5_compound_polyline_blends_the_rock_and_the_joints() {
    let doc = compound_slope();
    let (windows, pairs) = joint_sets(&doc);
    let out = report(&doc);
    for r in out["results"].as_array().unwrap() {
        assert_eq!(r["status"], "converged", "{}", r["method"]);
        assert!(
            r["strength"]["passes"].as_u64().unwrap() >= 2,
            "the bases are in the loop"
        );
        let entries = entries_by_index(r);
        let (mut scarp, mut flat, mut worst) = (0, 0, 0.0_f64);
        for (i, s) in r["slices"].as_array().unwrap().iter().enumerate() {
            if !is_soil(s) {
                continue;
            }
            let e = &entries[&(i as u64)];
            let (k, t) = select(&windows, theta_b_deg(s));
            assert_eq!(e["law"], "joint", "slice {i}: {e}");
            assert_eq!(e["joint"].as_u64(), Some(k as u64), "slice {i}");
            assert!(
                (num(&e["rock_fraction"]) - t).abs() <= 1e-9,
                "slice {i}: {e}, t = {t}"
            );
            let sigma = num(&e["normal_stress"]);
            let (c, tan_phi) = (num(&s["cohesion"]), num(&s["tan_phi"]));
            if k == 1 {
                // Set 2, t = 0: the joint, whatever the rock gives.
                assert_eq!(t, 0.0);
                assert!(
                    near(c, pairs[1].0, 1e-12) && near(tan_phi, pairs[1].1, 1e-12),
                    "slice {i}"
                );
                flat += 1;
            } else {
                assert!((t - 0.08333).abs() <= 5e-6, "slice {i}: t = {t}");
                scarp += 1;
                if sigma > 0.0 {
                    let rock = hoek_brown_tau(20000.0, 35.0, 10.0, 0.9, sigma);
                    let expected = combine_tau(t, pairs[0].0 + sigma * pairs[0].1, rock);
                    worst = worst.max(((c + sigma * tan_phi) / expected - 1.0).abs());
                }
            }
        }
        assert!(
            scarp >= 5 && flat >= 5,
            "{}: {scarp} bases of set 1 and {flat} of set 2",
            r["method"]
        );
        // The loop stops at 1e-6 in F and averages the tangents of two passes (F8.8): the τ of the last pass is within
        // that distance of the envelope.
        assert!(
            worst <= 1e-4,
            "{}: τ used and τ of the combination differ by {worst}",
            r["method"]
        );
        println!(
            "Compound polyline, {}: FS = {}, passes = {}, {scarp} bases of set 1 and {flat} of set 2, max |τ/τ_exp − 1| = {worst:.2e}",
            r["method"], r["fos"], r["strength"]["passes"]
        );
    }
    // G3 on the same model: the right-hand slope, with the sets dipping to the left.
    assert_same_fos(&doc, &reflect(&doc, true), 1e-9, "Compound: mirror");
    assert_other_fos(
        &doc,
        &reflect(&doc, false),
        1e-3,
        "Compound: mirror without reflecting dip_direction",
    );
}

// ------------------------------------------------------------------- F8.4, F8.5 and F8.10, base by base in the report

/// F8.5, F8.8 and F8.10, base by base: every base of a Mohr-Coulomb rock with joints takes the set and the t of its
/// own θb (the report gives the geometry of each slice), with the strength `((1 − t)·c_j + t·c_m, …)`; a base with
/// t = 1 has no entry and the strength of the rock. In the three models and in their mirror images (the two sliding
/// directions), with the three kinds of base in each one.
#[test]
fn f8_5_each_base_takes_the_set_and_t_of_its_own_inclination() {
    for (name, model) in three_models() {
        let original = jointed(model);
        for (side, doc) in [
            ("", original.clone()),
            (" (mirror)", reflect(&original, true)),
        ] {
            let (windows, pairs) = joint_sets(&doc);
            let rock = (
                num(&doc["materials"][0]["cohesion"]),
                num(&doc["materials"][0]["friction_angle"])
                    .to_radians()
                    .tan(),
            );
            let out = report(&doc);
            for r in out["results"].as_array().unwrap() {
                let entries = entries_by_index(r);
                let (mut joint, mut mix, mut matrix) = (0, 0, 0);
                for (i, s) in r["slices"].as_array().unwrap().iter().enumerate() {
                    let entry = entries.get(&(i as u64));
                    if !is_soil(s) {
                        assert!(
                            entry.is_none(),
                            "{name}{side}: an entry on the inert slice {i}"
                        );
                        continue;
                    }
                    let theta_b = theta_b_deg(s);
                    let (k, t) = select(&windows, theta_b);
                    // A base on the edge of a window, within the rounding of the JSON, is not read.
                    let d = delta(theta_b, windows[k].dip, windows[k].dip_direction);
                    if (d - windows[k].a).abs() <= 1e-9 || (d - windows[k].b).abs() <= 1e-9 {
                        continue;
                    }
                    let (c, tan_phi) = (num(&s["cohesion"]), num(&s["tan_phi"]));
                    if t < 1.0 {
                        let e =
                            entry.unwrap_or_else(|| panic!("{name}{side}: no entry on slice {i}"));
                        assert_eq!(e["law"], "joint");
                        assert_eq!(
                            e["joint"].as_u64(),
                            Some(k as u64),
                            "{name}{side}: slice {i}"
                        );
                        assert!(
                            (num(&e["rock_fraction"]) - t).abs() <= 1e-9,
                            "{name}{side}: slice {i}"
                        );
                        let expected = combine_tangent(t, pairs[k], rock);
                        assert!(
                            near(c, expected.0, 1e-9) && near(tan_phi, expected.1, 1e-9),
                            "{name}{side}: slice {i} has ({c}, {tan_phi}), not {expected:?}"
                        );
                        if t == 0.0 {
                            joint += 1;
                        } else {
                            mix += 1;
                        }
                    } else {
                        assert!(
                            entry.is_none(),
                            "{name}{side}: slice {i} is the rock: {entry:?}"
                        );
                        assert!(near(c, rock.0, 1e-12) && near(tan_phi, rock.1, 1e-12));
                        matrix += 1;
                    }
                }
                assert!(
                    joint > 0 && mix > 0 && matrix > 0,
                    "{name}{side}, {}: {joint} bases of joint, {mix} mixed and {matrix} of rock",
                    r["method"]
                );
            }
        }
    }
}

/// F8.5 and F8.10 over a Hoek-Brown matrix: a base that a joint governs has the entry `joint` (and only that one) with
/// its σ′n, a base with t = 1 has the entry `hoek_brown` of a pure Hoek-Brown base, and the loop ran.
#[test]
fn f8_10_the_report_of_joints_over_hoek_brown() {
    let rock = json!({"id": "roca", "name": "Roca", "model": "hoek_brown", "unit_weight": 20, "ucs": 3000,
                      "gsi": 30, "mi": 8, "disturbance": 0.5,
                      "joints": [mc_joint(30.0, "left", 8.0, 25.0, 0.0, 22.0), mc_joint(10.0, "right", 5.0, 5.0, 2.0, 26.0)]});
    let original = with_material(acads(), rock);
    for (side, doc) in [
        ("", original.clone()),
        (" (mirror)", reflect(&original, true)),
    ] {
        let (windows, pairs) = joint_sets(&doc);
        let out = report(&doc);
        for r in out["results"].as_array().unwrap() {
            assert!(r["strength"]["passes"].as_u64().unwrap() >= 2);
            let entries = entries_by_index(r);
            let (mut governed, mut matrix) = (0, 0);
            for (i, s) in r["slices"].as_array().unwrap().iter().enumerate() {
                if !is_soil(s) {
                    assert!(!entries.contains_key(&(i as u64)));
                    continue;
                }
                let e = &entries[&(i as u64)];
                let (k, t) = select(&windows, theta_b_deg(s));
                assert!(e["normal_stress"].is_number(), "slice {i}{side}: {e}");
                if t < 1.0 {
                    assert_eq!(e["law"], "joint", "slice {i}{side}");
                    assert_eq!(e["joint"].as_u64(), Some(k as u64));
                    assert!((num(&e["rock_fraction"]) - t).abs() <= 1e-9);
                    if t == 0.0 {
                        let (c, tan_phi) = (num(&s["cohesion"]), num(&s["tan_phi"]));
                        assert!(near(c, pairs[k].0, 1e-12) && near(tan_phi, pairs[k].1, 1e-12));
                    }
                    governed += 1;
                } else {
                    assert_eq!(e["law"], "hoek_brown", "slice {i}{side}");
                    assert!(e.get("joint").is_none() && e.get("rock_fraction").is_none());
                    matrix += 1;
                }
            }
            assert!(
                governed > 0 && matrix > 0,
                "{governed} governed, {matrix} of rock"
            );
        }
    }
}

/// An asymmetric modifier: a weak window around α = +35° (the scarp) and a strong one around α = −5° (the toe).
fn asymmetric_points() -> Value {
    json!([
        [-90, 1.0],
        [-12, 1.0],
        [-5, 1.3],
        [2, 1.0],
        [20, 1.0],
        [30, 0.55],
        [40, 0.55],
        [52, 1.0],
        [90, 1.0]
    ])
}

/// An undrained material for `model`, with a profile from the crest (`strength_datum`) and a cap.
fn undrained(model: &Value, su: f64, gradient: f64, limit: f64) -> Value {
    // The crest of the three models: y = 20 in `simple`, 35 in the two of ACADS.
    let crest = model["regions"][0]["polygon"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| num(&p[1]))
        .fold(f64::MIN, f64::max);
    json!({"id": "u", "name": "U", "model": "undrained", "unit_weight": model["materials"][0]["unit_weight"],
           "undrained_strength": su, "strength_datum": crest, "strength_gradient": gradient, "strength_limit": limit})
}

fn shansep(model: &Value, ratio: f64) -> Value {
    json!({"id": "s", "name": "S", "model": "shansep", "unit_weight": model["materials"][0]["unit_weight"],
           "shansep": {"ratio": ratio, "ocr": 2}})
}

/// F8.4 and F8.10, base by base: every base of a material with the modifier is multiplied by `f` of its own α, the
/// `alpha` of the slice (frame of the sliding), which is `+θb` when it slides to the left and `−θb` when it slides to
/// the right; c′ = c·f and φ′ = φ·f in degrees. In the three models and in their mirror images.
#[test]
fn f8_4_each_base_is_multiplied_by_f_of_its_own_alpha() {
    let points = asymmetric_points();
    let table: Vec<[f64; 2]> = serde_json::from_value(points.clone()).unwrap();
    for (name, model) in three_models() {
        let (c, phi) = (
            num(&model["materials"][0]["cohesion"]),
            num(&model["materials"][0]["friction_angle"]),
        );
        let original = patch_material(model, json!({ "anisotropy": points }));
        for (side, sign, doc) in [
            ("", 1.0, original.clone()),
            (" (mirror)", -1.0, reflect(&original, false)),
        ] {
            let out = report(&doc);
            for r in out["results"].as_array().unwrap() {
                let entries = entries_by_index(r);
                let (mut weak, mut strong, mut plain) = (0, 0, 0);
                for (i, s) in r["slices"].as_array().unwrap().iter().enumerate() {
                    if !is_soil(s) {
                        assert!(!entries.contains_key(&(i as u64)));
                        continue;
                    }
                    let alpha = num(&s["alpha"]).to_degrees();
                    assert!(
                        (alpha - sign * theta_b_deg(s)).abs() <= 1e-9,
                        "{name}{side}: slice {i} has α = {alpha} and θb = {}",
                        theta_b_deg(s)
                    );
                    let f = modifier(&table, alpha);
                    let e = &entries[&(i as u64)];
                    assert_eq!(e["law"], "anisotropy");
                    assert!(
                        near(num(&e["factor"]), f, 1e-9),
                        "{name}{side}: slice {i}: {e}, f = {f}"
                    );
                    assert!(
                        near(num(&s["cohesion"]), c * f, 1e-9)
                            && near(num(&s["tan_phi"]), (phi * f).to_radians().tan(), 1e-9),
                        "{name}{side}: slice {i}"
                    );
                    if f < 1.0 {
                        weak += 1;
                    } else if f > 1.0 {
                        strong += 1;
                    } else {
                        plain += 1;
                    }
                }
                assert!(
                    weak > 0 && strong > 0 && plain > 0,
                    "{name}{side}: {weak} weak, {strong} strong, {plain} plain"
                );
            }
        }
    }
}

/// F8.4, base by base, in `undrained` and in SHANSEP: `Su(y)·f(α)` after the cap, and `Su·f(α)` with the `factor` in
/// the entry `shansep`.
#[test]
fn f8_4_each_undrained_base_is_su_times_f() {
    let points = asymmetric_points();
    let table: Vec<[f64; 2]> = serde_json::from_value(points.clone()).unwrap();
    for (name, model) in three_models() {
        // Su = min(30 + 2·(crest − y), 40): the cap acts under 5 m.
        let material = undrained(&model, 30.0, 2.0, 40.0);
        let crest = num(&material["strength_datum"]);
        let doc = patch_material(
            with_material(model.clone(), material),
            json!({ "anisotropy": points }),
        );
        let r = &report(&doc)["results"][0];
        let (mut capped, mut free) = (0, 0);
        for s in r["slices"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|s| is_soil(s))
        {
            let y = 0.5 * (num(&s["y_base_left"]) + num(&s["y_base_right"]));
            let su = (30.0 + 2.0 * (crest - y)).clamp(0.0, 40.0);
            let f = modifier(&table, num(&s["alpha"]).to_degrees());
            assert!(
                near(num(&s["cohesion"]), su * f, 1e-9) && num(&s["tan_phi"]) == 0.0,
                "{name}: y = {y}"
            );
            if su == 40.0 {
                capped += 1;
            } else {
                free += 1;
            }
        }
        assert!(
            capped > 0 && free > 0,
            "{name}: {capped} capped, {free} free"
        );

        let plain = with_material(model.clone(), shansep(&model, 0.3));
        let with = patch_material(plain.clone(), json!({ "anisotropy": points }));
        let (a, b) = (report(&plain), report(&with));
        let entries = entries_by_index(&b["results"][0]);
        let slices = |out: &Value| out["results"][0]["slices"].as_array().unwrap().clone();
        let mut changed = 0;
        for (i, (p, w)) in slices(&a).iter().zip(&slices(&b)).enumerate() {
            if !is_soil(p) {
                continue;
            }
            let f = modifier(&table, num(&w["alpha"]).to_degrees());
            let e = &entries[&(i as u64)];
            assert_eq!(e["law"], "shansep");
            assert!(near(num(&e["factor"]), f, 1e-9), "{name}: slice {i}: {e}");
            assert!(
                near(num(&w["cohesion"]), num(&p["cohesion"]) * f, 1e-9),
                "{name}: slice {i}"
            );
            changed += usize::from(f != 1.0);
        }
        assert!(changed > 0, "{name}");
        // Without the modifier the entry has no factor.
        assert!(
            entries_by_index(&a["results"][0])
                .values()
                .all(|e| e.get("factor").is_none())
        );
    }
}

// ------------------------------------------------------------------------------- G2 identities of the fixed laws (2)

/// G2 (≤ 1e-12) in `undrained` and in SHANSEP, in the three models: `f ≡ 1` is the material without modifier, and a
/// constant m is `Su·m`. With a profile and a cap, `Su(y)·m` after the cap is the profile `(Su·m, gradient·m)` with the
/// cap `limit·m` (F8.4: the factor goes after the cap); in SHANSEP it is the ratio `m·S`.
#[test]
fn g2_the_modifier_in_undrained_and_shansep_in_the_three_models() {
    let one = json!([[-90, 1.0], [-10, 1.0], [25, 1.0], [90, 1.0]]);
    for (name, model) in three_models() {
        // 0.5 and 2 scale every product exactly; 0.8 and 1.25 do not.
        for m in [0.5, 0.8, 1.25, 2.0] {
            let constant = json!([[-90, m], [0, m], [90, m]]);
            let plain = with_material(model.clone(), undrained(&model, 30.0, 2.0, 40.0));
            let scaled = with_material(
                model.clone(),
                undrained(&model, 30.0 * m, 2.0 * m, 40.0 * m),
            );
            assert_same_fos(
                &patch_material(plain.clone(), json!({ "anisotropy": one })),
                &plain,
                1e-12,
                &format!("{name}: undrained f = 1"),
            );
            assert_same_fos(
                &patch_material(plain, json!({ "anisotropy": constant })),
                &scaled,
                1e-12,
                &format!("{name}: undrained f = {m}"),
            );
            let plain = with_material(model.clone(), shansep(&model, 0.3));
            let scaled = with_material(model.clone(), shansep(&model, 0.3 * m));
            assert_same_fos(
                &patch_material(plain.clone(), json!({ "anisotropy": one })),
                &plain,
                1e-12,
                &format!("{name}: shansep f = 1"),
            );
            assert_same_fos(
                &patch_material(plain, json!({ "anisotropy": constant })),
                &scaled,
                1e-12,
                &format!("{name}: shansep f = {m}"),
            );
        }
    }
}

/// G2 (≤ 1e-12) with m over 1 and a list of several points: a constant modifier m is Mohr-Coulomb(c·m, φ·m).
#[test]
fn g2_a_constant_modifier_over_one() {
    let m = 1.25;
    let constant = json!([[-90, m], [-30, m], [0, m], [45, m], [90, m]]);
    for (name, model) in three_models() {
        let c = num(&model["materials"][0]["cohesion"]);
        let phi = num(&model["materials"][0]["friction_angle"]);
        let with = patch_material(model.clone(), json!({ "anisotropy": constant }));
        let scaled = patch_material(model, json!({"cohesion": c * m, "friction_angle": phi * m}));
        assert_same_fos(
            &with,
            &scaled,
            1e-12,
            &format!("{name}: mohr_coulomb f = {m}"),
        );
    }
}

/// F8.5, t = 1 (the path of today): joint sets whose windows hold no base change nothing. The results are the ones of
/// the rock without `joints`, whole (FS, slices and `strength`), over a Mohr-Coulomb and over a Hoek-Brown matrix.
#[test]
fn g2_a_window_that_holds_no_base_is_the_rock() {
    // The bases of the three models have θb between about −5° and 55°: 20° or more from these two sets.
    let joints = json!([
        mc_joint(80.0, "right", 3.0, 3.0, 0.0, 5.0),
        mc_joint(75.0, "right", 0.0, 4.0, 1.0, 10.0)
    ]);
    for (name, model) in three_models() {
        let hoek_brown = json!({"id": "roca", "name": "Roca", "model": "hoek_brown",
                                "unit_weight": model["materials"][0]["unit_weight"],
                                "ucs": 3000, "gsi": 30, "mi": 8, "disturbance": 0.5});
        for (law, rock) in [
            ("mohr_coulomb", model.clone()),
            ("hoek_brown", with_material(model.clone(), hoek_brown)),
        ] {
            let with = patch_material(rock.clone(), json!({ "joints": joints }));
            let (windows, _) = joint_sets(&with);
            let (a, b) = (report(&rock), report(&with));
            for r in b["results"].as_array().unwrap() {
                for s in r["slices"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .filter(|s| is_soil(s))
                {
                    assert_eq!(
                        select(&windows, theta_b_deg(s)).1,
                        1.0,
                        "{name}: θb = {}",
                        theta_b_deg(s)
                    );
                }
            }
            assert_eq!(
                a["results"], b["results"],
                "{name}, {law}: the results are not the ones of the rock"
            );
        }
    }
}

/// F8.13 and the two frames of F8.0 (≤ 1e-12): a step joint (a = b) of Mohr-Coulomb over a Mohr-Coulomb rock, with
/// `c_j/c_r = φ_j/φ_r = f`, is the modifier that is `f` in the window `α_j ± a` and 1 outside it, with `α_j = s·β`
/// (s = +1 sliding to the left, −1 sliding to the right). The joints are in the frame of the model and are reflected
/// with it; the modifier, in the frame of the sliding, is the same list in the model and in its mirror image.
#[test]
fn g2_a_step_joint_is_a_step_modifier() {
    // Ramps of 1e-7 degrees: no base falls on them.
    let ramp = 1e-7;
    let (f0, f1) = (0.6, 0.75);
    // Set 0 dips 30° to the left (β = +30°, α_j = +30° in the three models, which slide to the left), a = b = 8°;
    // set 1 dips 3° to the right (β = −3°, α_j = −3°: the bases of the toe), a = b = 2°.
    let points = json!([
        [-90, 1.0],
        [-5.0 - ramp, 1.0],
        [-5.0, f1],
        [-1.0, f1],
        [-1.0 + ramp, 1.0],
        [22.0 - ramp, 1.0],
        [22.0, f0],
        [38.0, f0],
        [38.0 + ramp, 1.0],
        [90, 1.0]
    ]);
    let table: Vec<[f64; 2]> = serde_json::from_value(points.clone()).unwrap();
    for (name, model) in three_models() {
        let c = num(&model["materials"][0]["cohesion"]);
        let phi = num(&model["materials"][0]["friction_angle"]);
        let joints = patch_material(
            model.clone(),
            json!({"joints": [mc_joint(30.0, "left", 8.0, 8.0, c * f0, phi * f0),
                              mc_joint(3.0, "right", 2.0, 2.0, c * f1, phi * f1)]}),
        );
        let function = patch_material(model, json!({ "anisotropy": points }));
        // The window of the scarp is not empty: some base is weakened.
        let weakened = report(&function)["results"][0]["slices"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|s| is_soil(s) && modifier(&table, num(&s["alpha"]).to_degrees()) == f0)
            .count();
        assert!(weakened > 0, "{name}");
        assert_same_fos(
            &joints,
            &function,
            1e-12,
            &format!("{name}: step joint = step modifier"),
        );
        assert_same_fos(
            &reflect(&joints, true),
            &reflect(&function, false),
            1e-12,
            &format!("{name}: step joint = step modifier, in the mirror"),
        );
    }
}

// --------------------------------------------------------------------------------------------------- G3 mirror (2)

/// G3, the negative control in every method: the mirror image without reflecting `dip_direction` changes the FS of
/// each of the five methods (the inherited test asks it of one of them).
#[test]
fn g3_the_control_changes_every_method() {
    for (name, model) in three_models() {
        let doc = jointed(model);
        assert_same_fos(&doc, &reflect(&doc, true), 1e-9, &format!("{name}: mirror"));
        assert_other_fos(
            &doc,
            &reflect(&doc, false),
            1e-3,
            &format!("{name}: without reflecting dip_direction"),
        );
    }
}

/// G3, the negative control of the modifier (X38 §3.4): reflecting the function, `f(α) → f(−α)`, changes the FS, in the
/// model and in its mirror image; the mirror image with the same list does not (≤ 1e-9).
#[test]
fn g3_reflecting_the_modifier_changes_the_fos() {
    let points = asymmetric_points();
    for (name, model) in three_models() {
        let doc = patch_material(model.clone(), json!({ "anisotropy": points }));
        let wrong = patch_material(model, json!({"anisotropy": reflected_points(&points)}));
        assert_same_fos(
            &doc,
            &reflect(&doc, false),
            1e-9,
            &format!("{name}: mirror"),
        );
        assert_same_fos(
            &wrong,
            &reflect(&wrong, false),
            1e-9,
            &format!("{name}: mirror of the reflected list"),
        );
        assert_other_fos(&doc, &wrong, 1e-3, &format!("{name}: the reflected list"));
    }
}

/// G3 (≤ 1e-9): the modifier is not reflected in `undrained` nor in SHANSEP either, and it acts in both.
#[test]
fn g3_mirror_of_the_modifier_in_undrained_and_shansep() {
    let points = asymmetric_points();
    for (name, model) in three_models() {
        for (law, material) in [
            ("undrained", undrained(&model, 30.0, 2.0, 40.0)),
            ("shansep", shansep(&model, 0.3)),
        ] {
            let plain = with_material(model.clone(), material);
            let doc = patch_material(plain.clone(), json!({ "anisotropy": points }));
            assert_same_fos(
                &doc,
                &reflect(&doc, false),
                1e-9,
                &format!("{name}, {law}: mirror"),
            );
            assert_other_fos(
                &doc,
                &plain,
                1e-3,
                &format!("{name}, {law}: the modifier acts"),
            );
        }
    }
}

// ------------------------------------------------------------------- X40 §3.3: the sign of the modifier (I-5 and I-6)

/// The model of X40 §3.3: a slope of 15 m that slides to the left (face from (20, 10) to (50, 25)), of Mohr-Coulomb rock
/// (c 20, φ 30), with a band of bedding 1.5 m thick that dips tan = 0.3 (16.7°) toward the face and comes out on it
/// between x = 32.5 and x = 40. The band is Mohr-Coulomb (c 5, φ 20) plus `extra`. A base along the band rises toward
/// +x at 16.7° and the mass slides toward −x: it goes down in the direction of the sliding, α = +16.7°.
fn x40(extra: Value, analysis: Value) -> Value {
    let mut band = json!({"id": "band", "name": "Banda", "model": "mohr_coulomb", "unit_weight": 20.0,
                          "cohesion": 5.0, "friction_angle": 20.0});
    for (k, v) in extra.as_object().expect("an object") {
        band[k] = v.clone();
    }
    // The band reaches the crest between x = 170/3 and x = 185/3.
    let (up, low) = (170.0 / 3.0, 185.0 / 3.0);
    let mut doc = json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [{"id": "rock", "name": "Roca", "model": "mohr_coulomb", "unit_weight": 20.0,
                       "cohesion": 20.0, "friction_angle": 30.0}, band],
        "regions": [
            {"material": "rock", "polygon": [[0, 0], [0, 10], [20, 10], [32.5, 16.25], [low, 25], [70, 25], [70, 0]]},
            {"material": "band", "polygon": [[32.5, 16.25], [40, 20], [up, 25], [low, 25]]},
            {"material": "rock", "polygon": [[40, 20], [50, 25], [up, 25]]}
        ],
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": FIVE, "slices": 30}
    });
    for (k, v) in analysis.as_object().expect("an object") {
        doc["analysis"][k] = v.clone();
    }
    doc
}

/// The window of X40 §3.3: f = 0.6 at `at`, back to 1 at `at ± 6°`.
fn x40_window(at: f64) -> Value {
    json!({"anisotropy": [[-60.0, 1.0], [at - 6.0, 1.0], [at, 0.6], [at + 6.0, 1.0], [60.0, 1.0]]})
}

/// The critical circles of cSlope 0.1.0 (Bishop, 30 slices) in the model of X40 §3.3 and their FS: the one of I-5 (the
/// window at +16.7°: 1.06062) and the one of I-3 and I-6 (the band without window and with the window at −16.7°:
/// 1.46015). X40 §3.3 gives the FS; the circles are the `criticalSurface` of the same runs.
const X40_CIRCLE_I5: (f64, f64, f64) = (-185.52426318690783, 799.0428724457804, 812.4284001409328);
const X40_FOS_I5: f64 = 1.0606236615171045;
const X40_CIRCLE_I6: (f64, f64, f64) = (15.425449324875629, 106.39714516374045, 91.25164120873076);
const X40_FOS_I6: f64 = 1.4601519633484166;

fn x40_circle(circle: (f64, f64, f64)) -> Value {
    json!({"surface": {"type": "circle", "xc": circle.0, "yc": circle.1, "r": circle.2}})
}

/// F8.0 and F8.4, the sign of α (X40 §3.3, I-5 and I-6): the window of the modifier at α = +16.7° is on the bases that
/// go down in the direction of the sliding along the band, and lowers the FS; the same window at α = −16.7° holds no
/// base of the band and changes nothing. On the two critical circles of cSlope, with its FS (Bishop, the fixed-surface
/// criterion E9b is 0.5 %; here 0.1 %).
#[test]
fn x40_the_window_at_plus_16_7_lowers_the_fos() {
    let none = json!({});
    for (name, circle) in [("I-5", X40_CIRCLE_I5), ("I-6", X40_CIRCLE_I6)] {
        let surface = x40_circle(circle);
        let plus = x40(x40_window(16.7), surface.clone());
        let minus = x40(x40_window(-16.7), surface.clone());
        let plain = x40(none.clone(), surface);
        let (lowered, same, base) = (fos(&plus), fos(&minus), fos(&plain));
        for k in 0..FIVE.len() {
            // I-6: the window at −16.7° is the band without window, bit for bit (f = 1 on every base).
            assert_eq!(
                same[k].to_bits(),
                base[k].to_bits(),
                "{name}, {}: window at −16.7°",
                FIVE[k]
            );
            assert!(
                lowered[k] < 0.9 * same[k],
                "{name}, {}: the window at +16.7° gives {}, at −16.7° {}",
                FIVE[k],
                lowered[k],
                same[k]
            );
        }
        // The bases that the window weakens have α in (10.7°, 22.7°) and are in the band; none has α in (−22.7°, −10.7°).
        let out = report(&plus);
        let slices = out["results"][0]["slices"].as_array().unwrap();
        let in_band: Vec<f64> = slices
            .iter()
            .filter(|s| is_soil(s) && s["material"] == 1)
            .map(|s| num(&s["alpha"]).to_degrees())
            .collect();
        assert!(
            in_band.iter().filter(|a| (10.7..22.7).contains(*a)).count() >= 5,
            "{name}: {in_band:?}"
        );
        assert!(
            !in_band.iter().any(|a| (-22.7..-10.7).contains(a)),
            "{name}: {in_band:?}"
        );
        println!("X40 {name}: FS(+16.7°) = {lowered:?}, FS(−16.7°) = {same:?}");
    }
    // The figures of the oracle, Bishop on each critical circle.
    let i5 = fos(&x40(x40_window(16.7), x40_circle(X40_CIRCLE_I5)))[0];
    let i6 = fos(&x40(x40_window(-16.7), x40_circle(X40_CIRCLE_I6)))[0];
    assert!(
        (i5 / X40_FOS_I5 - 1.0).abs() <= 1e-3,
        "I-5: {i5} vs {X40_FOS_I5}"
    );
    assert!(
        (i6 / X40_FOS_I6 - 1.0).abs() <= 1e-3,
        "I-6: {i6} vs {X40_FOS_I6}"
    );
    println!(
        "X40 Bishop: I-5 = {i5} (cSlope {X40_FOS_I5}, {:+.4} %), I-6 = {i6} (cSlope {X40_FOS_I6}, {:+.4} %)",
        (i5 / X40_FOS_I5 - 1.0) * 100.0,
        (i6 / X40_FOS_I6 - 1.0) * 100.0
    );
}

/// G3 and X40 §3.3, I-7: the mirror image of I-5 with the same list gives the FS of I-5 (≤ 1e-9); with the list
/// reflected (the window at −16.7°) it gives the FS of the band without window.
#[test]
fn x40_the_mirror_keeps_the_window() {
    let surface = x40_circle(X40_CIRCLE_I5);
    let plus = x40(x40_window(16.7), surface.clone());
    assert_same_fos(
        &plus,
        &reflect(&plus, false),
        1e-9,
        "I-7: the mirror of I-5",
    );
    let wrong = reflect(&x40(x40_window(-16.7), surface.clone()), false);
    assert_same_fos(
        &wrong,
        &x40(json!({}), surface),
        1e-9,
        "the mirror with the reflected list",
    );
    assert_other_fos(
        &plus,
        &wrong,
        0.1,
        "I-5 against its mirror with the reflected list",
    );
}

/// The search of the determinism tests: a coarse grid, so the test is short.
fn coarse_search() -> Value {
    json!({"search": {"type": "circular_entry_exit", "n_entry": 12, "n_exit": 12, "n_radius": 12}})
}

/// X40 §3.3 with the circular search: the critical FS with the window at +16.7° is lower than with the window at −16.7°,
/// in every method (cSlope: 1.06062 against 1.46015 with Bishop).
#[test]
fn x40_the_sign_with_the_search() {
    let (plus, minus) = (
        fos(&x40(x40_window(16.7), coarse_search())),
        fos(&x40(x40_window(-16.7), coarse_search())),
    );
    for k in 0..FIVE.len() {
        assert!(
            plus[k] < 0.9 * minus[k],
            "{}: {} against {}",
            FIVE[k],
            plus[k],
            minus[k]
        );
    }
    println!("X40 search: FS(+16.7°) = {plus:?}, FS(−16.7°) = {minus:?}");
}

// ------------------------------------------------------------- E18a §4: the plane failure of RocPlane (Sau Mau Ping)

/// The plane failure of the *Verification Manual* of RocPlane, §1.1 (Hoek, the slope of Sau Mau Ping; E18a §4, X44 §3):
/// a slope of 60 m at 50°, γ = 27, a fixed polyline on the plane of 35° from the toe, a tension crack of 14.009 m with
/// water to 0.9 of its depth, the piezometric line of Hoek and kh = 0.08. The four methods of E18a §4. It is the model
/// `M1_crack09_s50` of X44 (`$TMPDIR/m1-x44/models/`), which has format version 0.5, with `material` in its place.
fn rocplane(version: &str, material: Value, kh: f64) -> Value {
    json!({
        "format": "opengeoslide", "version": version, "units": "SI",
        "materials": [material],
        "regions": [{"material": "roca", "polygon": [[-20, -20], [-20, 0], [0, 0], [50.3459778706368, 60.0],
                                                      [120, 60.0], [120, -20]]}],
        "water": {"unit_weight": 10.0,
                  "piezometric_line": [[-20, 0], [0, 0], [65.68173624841195, 58.599084684383996],
                                       [120, 58.599084684383996]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {
            "methods": ["spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
            "slices": 50, "tolerance": 1e-6, "max_iterations": 500, "min_m_alpha": 0.2,
            "seismic": {"kh": kh, "kv": 0.0},
            "surface": {"type": "polyline", "points": [[0.0, 0.0], [85.68888040452688, 60.0]]},
            "tension_crack": {"depth": 14.00915315616001, "water_fill": 0.9}
        }
    })
}

/// A Mohr-Coulomb material `roca` of the plane failure.
fn rocplane_mc(c: f64, phi: f64) -> Value {
    json!({"id": "roca", "name": "Roca", "model": "mohr_coulomb", "unit_weight": 27.0,
           "cohesion": c, "friction_angle": phi})
}

/// R1 of E18a §4: the rock (c 500, φ 45) with one joint set of Mohr-Coulomb (c 100, φ 35), a = 5 and b = 10.
fn rocplane_r1(dip: f64, direction: &str, kh: f64) -> Value {
    let mut rock = rocplane_mc(500.0, 45.0);
    rock["joints"] = json!([mc_joint(dip, direction, 5.0, 10.0, 100.0, 35.0)]);
    rocplane("0.8", rock, kh)
}

/// The published FS of the plane failure with the tension crack (RocPlane §1.1, Hoek).
const ROCPLANE_PUBLISHED: f64 = 1.0654738;

/// E18a §4, R1: with the joint in the window (it dips 35° to the left, along the plane) the four methods give the
/// published 1.0654738 (1e-6 relative), which is the model of X44 with the joint as its only material (≤ 1e-9), and
/// every base is the joint (t = 0).
#[test]
fn e18a_rocplane_r1_with_the_joint_in_the_window() {
    let r1 = rocplane_r1(35.0, "left", 0.08);
    let got = fos(&r1);
    assert_eq!(got.len(), 4);
    for f in &got {
        assert!(
            (f / ROCPLANE_PUBLISHED - 1.0).abs() <= 1e-6,
            "{f} against the published {ROCPLANE_PUBLISHED}"
        );
    }
    assert_same_fos(
        &r1,
        &rocplane("0.5", rocplane_mc(100.0, 35.0), 0.08),
        1e-9,
        "R1 = the joint alone (v0.6.0)",
    );
    let out = report(&r1);
    for r in out["results"].as_array().unwrap() {
        assert!(
            r["strength"].get("passes").is_none(),
            "two linear laws need no loop"
        );
        let entries = entries_by_index(r);
        let soil: Vec<usize> = (0..r["slices"].as_array().unwrap().len())
            .filter(|i| is_soil(&r["slices"][*i]))
            .collect();
        assert!(soil.len() >= 30 && entries.len() == soil.len());
        for i in soil {
            let (e, s) = (&entries[&(i as u64)], &r["slices"][i]);
            assert!(
                e["law"] == "joint" && e["joint"] == 0 && num(&e["rock_fraction"]) == 0.0,
                "slice {i}: {e}"
            );
            assert!(
                (theta_b_deg(s) - 35.0).abs() <= 1e-9,
                "slice {i}: θb = {}",
                theta_b_deg(s)
            );
            assert!(
                num(&s["cohesion"]) == 100.0
                    && near(num(&s["tan_phi"]), 35.0_f64.to_radians().tan(), 1e-15)
            );
        }
    }
    println!(
        "RocPlane R1 (joint in the window): FS = {got:?}, published {ROCPLANE_PUBLISHED}, max deviation {:.3e}",
        got.iter()
            .map(|f| (f / ROCPLANE_PUBLISHED - 1.0).abs())
            .fold(0.0, f64::max)
    );
}

/// E18a §4, the controls of R1 (≤ 1e-9 against the model of one material of the v0.6.0): with the joint outside the
/// window (it dips 50° to the left, 15° from the plane) the base is the rock, 3.2543622; without the seismic
/// coefficient the joint gives 1.2354561.
#[test]
fn e18a_rocplane_r1_controls() {
    let outside = rocplane_r1(50.0, "left", 0.08);
    let rock = rocplane("0.5", rocplane_mc(500.0, 45.0), 0.08);
    assert_same_fos(
        &outside,
        &rock,
        1e-9,
        "R1 with the joint outside the window = the rock",
    );
    // The whole result is the one of the rock without joints (the path of today), not only the FS.
    let mut rock_v08 = rock.clone();
    rock_v08["version"] = json!("0.8");
    assert_eq!(report(&outside)["results"], report(&rock_v08)["results"]);
    let static_r1 = rocplane_r1(35.0, "left", 0.0);
    assert_same_fos(
        &static_r1,
        &rocplane("0.5", rocplane_mc(100.0, 35.0), 0.0),
        1e-9,
        "R1 with kh = 0",
    );
    let (a, b) = (fos(&outside), fos(&static_r1));
    for (got, expected) in a
        .iter()
        .map(|f| (f, 3.2543622))
        .chain(b.iter().map(|f| (f, 1.2354561)))
    {
        assert!(
            (got / expected - 1.0).abs() <= 1e-7,
            "{got} against {expected} (X44 §3.2)"
        );
    }
    println!(
        "RocPlane R1 controls: joint outside the window = {a:?} (3.2543622), kh = 0 = {b:?} (1.2354561)"
    );
}

/// The plane failure and the two frames of F8.0: the joint is in the frame of the model. Naming the other side
/// (`dip_direction: "right"`, a line 70° from the plane) gives the rock; in the mirror image of the model, the reflected
/// joint gives the published FS again (≤ 1e-9).
#[test]
fn e18a_rocplane_r1_dip_direction_and_mirror() {
    let r1 = rocplane_r1(35.0, "left", 0.08);
    let other_side = rocplane_r1(35.0, "right", 0.08);
    assert_same_fos(
        &other_side,
        &rocplane("0.5", rocplane_mc(500.0, 45.0), 0.08),
        1e-9,
        "the other side",
    );
    assert_same_fos(&r1, &reflect(&r1, true), 1e-9, "the mirror of R1");
    assert_same_fos(
        &other_side,
        &reflect(&r1, false),
        1e-9,
        "the mirror of R1 without reflecting dip_direction",
    );
    assert_other_fos(&r1, &other_side, 1.0, "R1 against the other side");
}

/// F8.5 on the plane failure, where every base has the same δ, so the base is one Mohr-Coulomb law:
/// - at the edges of the window: δ = 5° (a) is the joint and δ = 10° (b) is the rock; a joint of 28° (δ = 7°) is
///   `(0.6·c_j + 0.4·c_r, 0.6·tan φ_j + 0.4·tan φ_r)`, the FS of that one material (≤ 1e-9);
/// - over a Hoek-Brown matrix the base with t = 0 goes through the loop and gives the published FS (≤ 1e-9).
#[test]
fn e18a_rocplane_r1_across_the_window() {
    let (joint, rock) = (rocplane_mc(100.0, 35.0), rocplane_mc(500.0, 45.0));
    // The plane is at 35° within the rounding of its two points; 30.01° and 24.99° are inside and outside by 0.01°.
    assert_same_fos(
        &rocplane_r1(30.01, "left", 0.08),
        &rocplane("0.5", joint.clone(), 0.08),
        1e-9,
        "δ just under a",
    );
    assert_same_fos(
        &rocplane_r1(24.99, "left", 0.08),
        &rocplane("0.5", rock, 0.08),
        1e-9,
        "δ just over b",
    );
    let mixed = rocplane_r1(28.0, "left", 0.08);
    let t = num(&report(&mixed)["results"][0]["strength"]["slices"][0]["rock_fraction"]);
    assert!((t - 0.4).abs() <= 1e-9, "t = {t}");
    let (tj, tr) = (35.0_f64.to_radians().tan(), 45.0_f64.to_radians().tan());
    let blend = rocplane_mc(
        (1.0 - t) * 100.0 + t * 500.0,
        ((1.0 - t) * tj + t * tr).atan().to_degrees(),
    );
    assert_same_fos(
        &mixed,
        &rocplane("0.5", blend, 0.08),
        1e-9,
        "δ = 7°: one Mohr-Coulomb material",
    );
    let (lo, mid, hi) = (ROCPLANE_PUBLISHED, fos(&mixed)[0], 3.2543622);
    assert!(
        lo < mid && mid < hi,
        "{mid} is between the joint and the rock"
    );
    // A Hoek-Brown matrix: the joint governs every base with t = 0, inside the loop.
    let mut hoek_brown = json!({"id": "roca", "name": "Roca", "model": "hoek_brown", "unit_weight": 27.0,
                                "ucs": 60000.0, "gsi": 55.0, "mi": 12.0, "disturbance": 0.7});
    hoek_brown["joints"] = json!([mc_joint(35.0, "left", 5.0, 10.0, 100.0, 35.0)]);
    let over_hoek_brown = rocplane("0.8", hoek_brown, 0.08);
    assert_same_fos(
        &over_hoek_brown,
        &rocplane("0.5", joint, 0.08),
        1e-9,
        "t = 0 over Hoek-Brown",
    );
    assert!(report(&over_hoek_brown)["results"][0]["strength"]["passes"].is_number());
    println!("RocPlane R1 with δ = 7° (t = {t}): FS = {:?}", fos(&mixed));
}

// --------------------------------------------------------------------------------------------------- G7 determinism

/// FNV-1a of 64 bits of a text: the digest of a report, to compare the output of two builds byte by byte.
fn digest(text: &str) -> u64 {
    text.bytes().fold(0xcbf2_9ce4_8422_2325, |hash, byte| {
        (hash ^ u64::from(byte)).wrapping_mul(0x0000_0100_0000_01b3)
    })
}

/// `doc` with the coarse circular search in the place of its fixed surface.
fn searched(mut doc: Value) -> Value {
    doc["analysis"].as_object_mut().unwrap().remove("surface");
    doc["analysis"]["search"] = coarse_search()["search"].clone();
    doc
}

/// The models of the determinism test: the kinds of base of this file (joints over Mohr-Coulomb and over Hoek-Brown,
/// the modifier in Mohr-Coulomb, `undrained` and SHANSEP) on a fixed circle, on a fixed polyline and in the circular
/// search, whose grid is the code that `parallel` changes (`search.rs`).
fn determinism_models() -> Vec<(&'static str, Value)> {
    let hoek_brown = json!({"id": "roca", "name": "Roca", "model": "hoek_brown", "unit_weight": 20, "ucs": 3000,
                            "gsi": 30, "mi": 8, "disturbance": 0.5,
                            "joints": [mc_joint(30.0, "left", 8.0, 25.0, 0.0, 22.0),
                                       mc_joint(10.0, "right", 5.0, 5.0, 2.0, 26.0)]});
    let modifier = json!({"anisotropy": asymmetric_points()});
    // The search with the loop of σ′n on every circle is the slow one: two methods.
    let mut hoek_brown_search = searched(with_material(acads(), hoek_brown.clone()));
    hoek_brown_search["analysis"]["methods"] = json!(["bishop", "spencer"]);
    vec![
        ("joints, simple, search", searched(jointed(simple()))),
        ("joints, wet, search", searched(jointed(wet()))),
        ("joints over Hoek-Brown, acads, search", hoek_brown_search),
        (
            "modifier, wet, search",
            searched(patch_material(wet(), modifier.clone())),
        ),
        ("X40 I-5, search", x40(x40_window(16.7), coarse_search())),
        ("joints, acads, circle", jointed(acads())),
        (
            "joints over Hoek-Brown, acads, circle",
            with_material(acads(), hoek_brown),
        ),
        (
            "modifier, simple, circle",
            patch_material(simple(), modifier.clone()),
        ),
        (
            "modifier, undrained, wet, circle",
            patch_material(
                with_material(wet(), undrained(&wet(), 30.0, 2.0, 40.0)),
                modifier.clone(),
            ),
        ),
        (
            "modifier, shansep, acads, circle",
            patch_material(with_material(acads(), shansep(&acads(), 0.3)), modifier),
        ),
        ("Compound, polyline", compound_slope()),
        ("RocPlane R1, polyline", rocplane_r1(35.0, "left", 0.08)),
    ]
}

/// The FS of every method of the models of [`determinism_models`], in their order, and the candidates of the search
/// (`evaluated`, `valid`) of the first method, `(0, 0)` on a fixed surface.
///
/// Recorded from the serial build (`cargo test -p ogs-core --release --test m1_joints g7`). The build with
/// `--features parallel` gives the same figures.
// GOLDEN_START
const GOLDEN: [(&[f64], (u64, u64)); 12] = [
    // joints, simple, search
    (
        &[
            0.8080524539359214,
            0.8080524541706406,
            0.8080524541706404,
            0.8080524529970431,
            0.8080568516899723,
        ],
        (2781, 1975),
    ),
    // joints, wet, search
    (
        &[
            0.7178700002776721,
            0.717868026613854,
            0.7178680266138395,
            0.7178680266872581,
            0.7178691770054294,
        ],
        (2903, 2482),
    ),
    // joints over Hoek-Brown, acads, search
    (&[0.8080524522754003, 0.808052452301612], (2903, 2049)),
    // modifier, wet, search
    (
        &[
            0.6837484929966712,
            0.7010345719084137,
            0.703852708655464,
            0.6514779214169932,
            0.6774471693604989,
        ],
        (3290, 3001),
    ),
    // X40 I-5, search
    (
        &[
            1.199343195649786,
            1.1993151720586377,
            1.1993783504743096,
            1.1993825366530693,
            1.2080715172386731,
        ],
        (6458, 4832),
    ),
    // joints, acads, circle
    (
        &[
            1.454777555733676,
            1.4951668312038036,
            1.493401342432765,
            1.3714050191925389,
            1.4339545482766236,
        ],
        (0, 0),
    ),
    // joints over Hoek-Brown, acads, circle
    (
        &[
            1.3629242311102607,
            1.414666871343967,
            1.4040568922029335,
            1.2834223450002056,
            1.3419590005996,
        ],
        (0, 0),
    ),
    // modifier, simple, circle
    (
        &[
            1.5694362403309272,
            1.6049321368304474,
            1.6079292067486808,
            1.4582818719913115,
            1.5365178134149813,
        ],
        (0, 0),
    ),
    // modifier, undrained, wet, circle
    (
        &[
            1.7474493694089088,
            1.7474487895562236,
            1.7474487896298148,
            1.667084464914612,
            1.77010868780388,
        ],
        (0, 0),
    ),
    // modifier, shansep, acads, circle
    (
        &[
            1.1049925239819876,
            1.1049962161172246,
            1.104996213391715,
            1.0554093309765868,
            1.121838424419541,
        ],
        (0, 0),
    ),
    // Compound, polyline
    (
        &[
            1.3753438025314344,
            1.377180211563816,
            1.2313047200258371,
            1.3189177977188349,
        ],
        (0, 0),
    ),
    // RocPlane R1, polyline
    (
        &[
            1.0654738169070963,
            1.0654738169070963,
            1.0654738169070963,
            1.0654738169070963,
        ],
        (0, 0),
    ),
];
// GOLDEN_END

/// G7 and F8.8 on the models of this file: two runs give the same report byte by byte, and the figures are the ones of
/// the serial build, so they are the same with and without `parallel` (the suite runs in both builds). The FS are
/// compared at 1e-9 relative and the counts of the search exactly, as in `cm_global.rs`; the digest that each model
/// prints is the one of its whole report, to compare the two builds byte by byte.
#[test]
fn g7_two_runs_are_identical_and_the_figures_are_those_of_the_serial_build() {
    let models = determinism_models();
    assert_eq!(models.len(), GOLDEN.len());
    let mut differences = Vec::new();
    for ((name, doc), (golden_fos, golden_search)) in models.iter().zip(GOLDEN) {
        let text = doc.to_string();
        let run = || analyze_json(&text).unwrap_or_else(|e| panic!("{name}: {e}"));
        let (a, b) = (run(), run());
        assert_eq!(a, b, "{name}: two runs are byte-identical");
        let out: Value = serde_json::from_str(&a).unwrap();
        let results = out["results"].as_array().unwrap();
        let got: Vec<f64> = results.iter().map(|r| num(&r["fos"])).collect();
        let search = &results[0]["search"];
        let counts = if search.is_object() {
            (
                search["evaluated"].as_u64().unwrap(),
                search["valid"].as_u64().unwrap(),
            )
        } else {
            (0, 0)
        };
        println!(
            "determinism: {:016x} {name}: (&{got:?}, {counts:?}),",
            digest(&a)
        );
        assert_eq!(
            doc["analysis"]["search"].is_object(),
            counts.0 > 0,
            "{name}"
        );
        // Every model is compared before the test fails, so one run shows all the differences.
        let same_fos = got.len() == golden_fos.len()
            && got
                .iter()
                .zip(golden_fos)
                .all(|(x, y)| (x - y).abs() <= 1e-9 * y.abs());
        if !same_fos || counts != golden_search {
            differences.push(format!(
                "{name}: {got:?} {counts:?}, and the serial build gave {golden_fos:?} {golden_search:?}"
            ));
        }
    }
    assert!(differences.is_empty(), "{}", differences.join("\n"));
}

// ------------------------------------------------------------ E18l §2: the notes joint_step and joint_tie

/// The warnings of every method of the report of `doc`, in the order of `analysis.methods`.
fn warnings_by_method(doc: &Value) -> Vec<Vec<String>> {
    report(doc)["results"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| {
            assert_eq!(r["status"], "converged", "{r}");
            r["warnings"]
                .as_array()
                .unwrap()
                .iter()
                .map(|w| w.as_str().unwrap().to_owned())
                .collect()
        })
        .collect()
}

/// The simple slope with the Mohr-Coulomb matrix and the joint sets `sets` (E18l §2). Its bases have θb from −4° to
/// 53°, so a set that dips 40° to the left (β = +40°) governs the bases with θb between about 32° and 48°.
fn with_joint_sets(sets: Vec<Value>) -> Value {
    patch_material(simple(), json!({"joints": sets}))
}

/// E18l §2, `joint_step`: a model with A = B emits it on every method, and the same model with A < B does not. The
/// joint governs some bases of both (rock fraction 0, read from `strength.slices`), so the note is the only difference.
#[test]
fn e18l_s2_joint_step_with_a_equal_b_and_not_with_a_below_b() {
    let joint_governs = |doc: &Value| {
        report(doc)["results"][0]["strength"]["slices"]
            .as_array()
            .unwrap()
            .iter()
            .any(|e| e["law"] == "joint" && e["rock_fraction"] == 0.0)
    };
    let step = with_joint_sets(vec![mc_joint(40.0, "left", 8.0, 8.0, 0.0, 20.0)]);
    let below = with_joint_sets(vec![mc_joint(40.0, "left", 8.0, 12.0, 0.0, 20.0)]);
    assert!(joint_governs(&step) && joint_governs(&below));
    for warnings in warnings_by_method(&step) {
        assert!(warnings.iter().any(|w| w == "joint_step"), "{warnings:?}");
    }
    for warnings in warnings_by_method(&below) {
        assert!(!warnings.iter().any(|w| w == "joint_step"), "{warnings:?}");
    }
}

/// E18l §2, `joint_tie`: two sets of the same orientation (δ equal on every base) and a different law emit it, and so
/// does a different window; two identical sets do not. The three keep A < B, so `joint_step` is not in play.
#[test]
fn e18l_s2_joint_tie_with_the_same_orientation_and_another_law_or_window() {
    let other_law = with_joint_sets(vec![
        mc_joint(40.0, "left", 8.0, 12.0, 0.0, 20.0),
        mc_joint(40.0, "left", 8.0, 12.0, 0.0, 25.0),
    ]);
    let other_window = with_joint_sets(vec![
        mc_joint(40.0, "left", 8.0, 12.0, 0.0, 20.0),
        mc_joint(40.0, "left", 0.0, 90.0, 0.0, 20.0),
    ]);
    let identical = with_joint_sets(vec![
        mc_joint(40.0, "left", 8.0, 12.0, 0.0, 20.0),
        mc_joint(40.0, "left", 8.0, 12.0, 0.0, 20.0),
    ]);
    for (what, doc, expect) in [
        ("another law", &other_law, true),
        ("another window", &other_window, true),
        ("identical", &identical, false),
    ] {
        for warnings in warnings_by_method(doc) {
            assert_eq!(
                warnings.iter().any(|w| w == "joint_tie"),
                expect,
                "{what}: {warnings:?}"
            );
            assert!(
                !warnings.iter().any(|w| w == "joint_step"),
                "{what}: {warnings:?}"
            );
        }
    }
}

/// E18l §2: both notes in one method come in the fixed order `joint_step`, then `joint_tie`. The sets are the step
/// (A = B = 8) and a second set of the same orientation and another law, both with A = B.
#[test]
fn e18l_s2_notes_come_in_a_fixed_order() {
    let both = with_joint_sets(vec![
        mc_joint(40.0, "left", 8.0, 8.0, 0.0, 20.0),
        mc_joint(40.0, "left", 8.0, 8.0, 0.0, 25.0),
    ]);
    for warnings in warnings_by_method(&both) {
        let at = |code: &str| warnings.iter().position(|w| w == code);
        let (step, tie) = (at("joint_step"), at("joint_tie"));
        assert!(step.is_some() && tie.is_some(), "{warnings:?}");
        assert!(step < tie, "{warnings:?}");
    }
}

// -------------------------------------------------- E18q §1: on a polyline, the joint reads the segment, not the chord

/// `boundary-threshold` (RM1C2-02): the rock with one joint set that dips 15° to the left, with a = b = `a_deg`, and the
/// polyline (12, 15)–(19, 9)–(25, 4)–(30, 4)–(38, 5). Its segment (30, 4)–(38, 5) has δ = 15° − atan(1/8), which is
/// 7.874983651098202° in the rounding of the engine, a little below a = 7.874983651098203°.
fn boundary_threshold(a_deg: f64) -> Value {
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [{
            "id": "r", "name": "R", "model": "mohr_coulomb", "unit_weight": 20,
            "cohesion": 2, "friction_angle": 20,
            "joints": [mc_joint(15.0, "left", a_deg, a_deg, 0.0, 0.0)]
        }],
        "regions": [{"material": "r", "polygon": [[0, 0], [0, 15], [15, 15], [35, 5], [50, 5], [50, 0]]}],
        "slope": {"direction": "left_to_right"},
        "analysis": {
            "methods": ["spencer"], "slices": 40, "tolerance": 1e-7, "max_iterations": 1000,
            "surface": {"type": "polyline", "points": [[12, 15], [19, 9], [25, 4], [30, 4], [38, 5]]}
        }
    })
}

/// The soil bases of `out` whose base lies in `[lo, hi]`, as `(index, c, t)`: `t` is the rock fraction of its joint
/// entry, and `None` when the rock governs (no entry).
fn bases_in(out: &Value, lo: f64, hi: f64) -> Vec<(usize, f64, Option<f64>)> {
    let r = &out["results"][0];
    let entries = entries_by_index(r);
    r["slices"]
        .as_array()
        .unwrap()
        .iter()
        .enumerate()
        .filter(|(_, s)| {
            is_soil(s) && num(&s["x_left"]) >= lo - 1e-9 && num(&s["x_right"]) <= hi + 1e-9
        })
        .map(|(i, s)| {
            let t = entries
                .get(&(i as u64))
                .filter(|e| e["law"] == "joint")
                .map(|e| num(&e["rock_fraction"]));
            (i, num(&s["cohesion"]), t)
        })
        .collect()
}

/// Every soil base in `[lo, hi]` is the joint (t = 0, c = 0), and there are `n` of them.
fn assert_all_joint(out: &Value, lo: f64, hi: f64, n: usize, what: &str) {
    let bases = bases_in(out, lo, hi);
    assert_eq!(bases.len(), n, "{what}: {bases:?}");
    for (i, c, t) in bases {
        assert_eq!(t, Some(0.0), "{what}: slice {i} is not the joint");
        assert_eq!(c, 0.0, "{what}: slice {i}");
    }
}

/// Every soil base in `[lo, hi]` is the rock (no joint entry, c = 2), and there are `n` of them.
fn assert_all_rock(out: &Value, lo: f64, hi: f64, n: usize, what: &str) {
    let bases = bases_in(out, lo, hi);
    assert_eq!(bases.len(), n, "{what}: {bases:?}");
    for (i, c, t) in bases {
        assert_eq!(t, None, "{what}: slice {i} is a joint");
        assert_eq!(c, 2.0, "{what}: slice {i}");
    }
}

/// E18q §1, `boundary-threshold`: all the 14 bases of the segment (30, 4)–(38, 5) are the joint, as they are on the
/// one segment (one inclination for all of them), and the FS is that of a + 1e-12° (0.9879677143273957). Before E18q,
/// 13 of those 14 bases were the joint and the 14th, which read its own chord, was the rock (FS 1.0265339575).
#[test]
fn e18q_s1_a_segment_of_a_polyline_governs_all_its_bases() {
    let doc = boundary_threshold(7.874983651098203);
    let out = report(&doc);
    assert_eq!(out["results"][0]["status"], "converged");
    let f = fos(&doc)[0];
    assert!(near(f, 0.9879677143273957, 1e-9), "FS {f}");
    assert_all_joint(&out, 30.0, 38.0, 14, "the segment (30, 4)–(38, 5)");
    assert_same_fos(
        &doc,
        &boundary_threshold(7.874983651098203 + 1e-12),
        1e-9,
        "boundary-threshold with a + 1e-12",
    );
}

/// E18q §1, the mirror image of `boundary-threshold` (slope `right_to_left`, the polyline and the regions reflected,
/// the `dip_direction` reflected): the same FS, and the same 14 bases of the joint on the reflected segment.
#[test]
fn e18q_s1_the_mirror_of_the_segment_gives_the_same() {
    let doc = boundary_threshold(7.874983651098203);
    let mirror = reflect(&doc, true);
    assert_same_fos(&doc, &mirror, 1e-9, "boundary-threshold: mirror");
    assert_all_joint(
        &report(&mirror),
        -38.0,
        -30.0,
        14,
        "the reflected segment (-38, 5)–(-30, 4)",
    );
}

/// Two 45° arms, (6, 10)–(10, 6) (θb = −45°) and (10, 6)–(14, 10) (θb = +45°), extended to the ground at both ends,
/// with one joint set that dips 53° in `direction` (`left` or `right`), a = b = 8°, φ = 20°. With `left`, the arm that
/// rises to the right has δ = 8° = a: it is the joint, and the other arm, with δ = 82°, is the rock. With `right`, the
/// falling arm has δ = 8° = a instead.
fn arm_45(direction: &str) -> Value {
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [{
            "id": "r", "name": "R", "model": "mohr_coulomb", "unit_weight": 20,
            "cohesion": 2, "friction_angle": 20,
            "joints": [mc_joint(53.0, direction, 8.0, 8.0, 0.0, 20.0)]
        }],
        "regions": [{"material": "r", "polygon": [[-20, -10], [-20, 20], [20, 20], [60, -10]]}],
        "slope": {"direction": "left_to_right"},
        "analysis": {
            "methods": ["janbu_simplified", "janbu_corrected"], "slices": 40,
            "tolerance": 1e-7, "max_iterations": 1000,
            "surface": {"type": "polyline", "points": [[6, 10], [10, 6], [14, 10]]}
        }
    })
}

/// E18q §1, the 45° segment with a = b = 8 and a joint at 53°: it keeps the classes of 0.7.0, where every base of each
/// arm had the same class (21 joint bases on the rising arm, 23 rock bases on the other), and the same FS, to 1e-12.
/// The FS of 0.7.0 are the reference (Janbu converges on this surface; Spencer and Morgenstern-Price do not).
#[test]
fn e18q_s1_a_45_degree_segment_with_a_equal_b_keeps_its_class() {
    let doc = arm_45("left");
    let out = report(&doc);
    let fa = fos(&doc);
    assert!(
        near(fa[0], 41.69234946836643, 1e-12) && near(fa[1], 44.88235464691752, 1e-12),
        "FS {fa:?}"
    );
    assert_all_joint(&out, 10.0, 22.3, 21, "the rising arm (δ = 8° = a)");
    assert_all_rock(&out, -4.0, 10.0, 23, "the falling arm (δ = 82°)");
}

/// E18q §1, the mirror of the 45° arm (`dip_direction` `right`, the same 40 slices). Now the falling arm has δ = 8° = a,
/// and its 23 bases are the joint, all of them, while the rising arm (δ = 82°) keeps its 21 bases in the rock.
/// The 0.7.0 engine gave 19 of the 23 falling bases the joint and 4 the rock (the rounding of each chord at δ = a), and
/// Janbu simplified 41.75772734519127; the 0.7.0 classes are the defect RM1C2-02, not a reference to keep.
#[test]
fn e18q_s1_the_mirror_arm_is_the_joint_on_every_falling_base() {
    let doc = arm_45("right");
    let out = report(&doc);
    let fa = fos(&doc);
    assert!(
        near(fa[0], 41.60574173146829, 1e-12) && near(fa[1], 44.78912029547905, 1e-12),
        "FS {fa:?}"
    );
    assert_all_joint(&out, -4.0, 10.0, 23, "the falling arm (δ = 8° = a)");
    assert_all_rock(&out, 10.0, 22.3, 21, "the rising arm (δ = 82°)");
}

/// The non-circular search of `f3b_noncircular`, with the rock (c 5, φ 25) and the joint sets `joints`, if any.
fn nc_model(joints: Option<Value>) -> Value {
    let mut rock = json!({"id": "r", "name": "R", "model": "mohr_coulomb", "unit_weight": 20.0,
                          "cohesion": 5.0, "friction_angle": 25.0});
    if let Some(j) = joints {
        rock["joints"] = j;
    }
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [rock],
        "regions": [{"material": "r", "polygon": [[0, 0], [50, 0], [50, 15], [30, 15], [20, 5], [0, 5]]}],
        "slope": {"direction": "right_to_left"},
        "analysis": {
            "methods": ["spencer"], "slices": 30, "tolerance": 1e-5, "max_iterations": 1000, "min_m_alpha": 0.2,
            "search": {"type": "circular_entry_exit", "n_entry": 10, "n_exit": 10, "n_radius": 10,
                       "non_circular": {"seeds": 3, "max_vertices": 17}}
        }
    })
}

/// E18q §1 on the non-circular search. The candidates of the search are polylines that go through the same slicer
/// (`evaluate_surface` → `slice_surface_cracked`), so each base reads the inclination of its own segment of the refined
/// polyline, and the bases of one segment share a class. The joint has the strength of the rock, so the FS and the
/// search cannot move, and a = b is δ of segment 8 of the refined polyline, computed from its vertices. In 0.7.0 that
/// segment had 1 joint base and 2 rock bases (segments 5 and 11 too); with E18q, all of them are one class.
#[test]
fn e18q_s1_non_circular_polyline_has_one_class_per_segment() {
    let plain = report(&nc_model(None));
    let r0 = &plain["results"][0];
    assert!(num(&r0["search"]["non_circular"]["evaluated"]) > 0.0);
    let pts: Vec<[f64; 2]> = r0["surface"]["points"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| [num(&p[0]), num(&p[1])])
        .collect();
    let k = 8;
    let theta = (pts[k + 1][1] - pts[k][1])
        .atan2(pts[k + 1][0] - pts[k][0])
        .to_degrees();
    let a = delta(theta, 30.0, DipDirection::Left);
    let joint = json!([{"dip": 30.0, "dip_direction": "left", "a": a, "b": a,
                        "strength": {"model": "mohr_coulomb", "cohesion": 5.0, "friction_angle": 25.0}}]);
    let out = report(&nc_model(Some(joint)));
    let r = &out["results"][0];
    assert_eq!(
        r["surface"]["points"], r0["surface"]["points"],
        "the search returns the same polyline"
    );
    assert!(near(num(&r["fos"]), num(&r0["fos"]), 1e-12));
    // The class of every soil base, by its segment: the joint (rock fraction) or the rock (no entry).
    let ents = entries_by_index(r);
    let mut classes: Vec<Vec<Option<f64>>> = vec![Vec::new(); pts.len() - 1];
    for (i, s) in r["slices"].as_array().unwrap().iter().enumerate() {
        if !is_soil(s) {
            continue;
        }
        let xm = 0.5 * (num(&s["x_left"]) + num(&s["x_right"]));
        let j = (0..pts.len() - 1)
            .find(|&j| pts[j][0] <= xm && xm <= pts[j + 1][0])
            .unwrap_or_else(|| panic!("the base at x = {xm} is not on the polyline"));
        let t = ents
            .get(&(i as u64))
            .filter(|e| e["law"] == "joint")
            .map(|e| num(&e["rock_fraction"]));
        classes[j].push(t);
    }
    for (j, c) in classes.iter().enumerate() {
        assert!(
            c.windows(2).all(|w| w[0] == w[1]),
            "segment {j} has mixed classes: {c:?}"
        );
    }
    assert!(
        classes[k].len() >= 2 && classes[k].iter().all(|t| *t == Some(0.0)),
        "segment {k}, with δ = a: {:?}",
        classes[k]
    );
}

// ------------------------------------------------ E18r: the prolonged and the trimmed segments inherit the declared one

/// RM1C3-01 (`fit-unsafe.json`): the `boundary-threshold` ground with the polyline of the model, whose last declared
/// segment (30, 4)–(31.766314941769135, 4.220789367721142) is prolonged to the flat ground at (38, 5). The joint dips 15°
/// to the left with a = b = `a_deg`. Its δ, from the declared vertices, is 7.874983651098188 (a little below a).
fn fit_unsafe(a_deg: f64) -> Value {
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [{
            "id": "r", "name": "R", "model": "mohr_coulomb", "unit_weight": 20,
            "cohesion": 2, "friction_angle": 20,
            "joints": [mc_joint(15.0, "left", a_deg, a_deg, 0.0, 0.0)]
        }],
        "regions": [{"material": "r", "polygon": [[0, 0], [0, 15], [15, 15], [35, 5], [50, 5], [50, 0]]}],
        "slope": {"direction": "left_to_right"},
        "analysis": {
            "methods": ["spencer"], "slices": 40, "tolerance": 1e-7, "max_iterations": 1000,
            "surface": {"type": "polyline", "points": [[12, 15], [19, 9], [25, 4], [30, 4], [31.766314941769135, 4.220789367721142]]}
        }
    })
}

/// E18r (a): `fit-unsafe` with a = 7.874983651098189 (its δ is a little below). Its 4 bases of the declared segment and
/// its 11 of the prolonged one are all the joint, and the FS is that of `fit-unsafe-plus` (a above δ, all the joint):
/// 0.9879707907144794, not the 1.0814952556159099 of the 0.7.0 engine, where the prolonged bases read the rock.
/// Without E18r the 15 bases are not all the joint, so this test fails there.
#[test]
fn e18r_a_prolonged_segment_keeps_the_joint_of_its_declared_one() {
    let doc = fit_unsafe(7.874983651098189);
    let declared = [[30.0_f64, 4.0_f64], [31.766314941769135, 4.220789367721142]];
    let delta_declared = delta(
        (declared[1][1] - declared[0][1])
            .atan2(declared[1][0] - declared[0][0])
            .to_degrees(),
        15.0,
        DipDirection::Left,
    );
    assert!(delta_declared <= 7.874983651098189, "{delta_declared}");
    let out = report(&doc);
    assert_all_joint(
        &out,
        30.0,
        38.0,
        15,
        "the declared segment and its prolongation",
    );
    assert!(
        near(fos(&doc)[0], 0.9879707907144794, 1e-12),
        "{:?}",
        fos(&doc)
    );
    // The mirror image (`right_to_left`, `dip_direction` right): the same 15 bases and the same FS.
    let mirror = reflect(&doc, true);
    assert_all_joint(&report(&mirror), -38.0, -30.0, 15, "the mirror image");
    assert_same_fos(&doc, &mirror, 1e-12, "fit-unsafe: mirror");
}

/// E18r (b): a trimmed polyline. The last vertex (40, 5.2) is over the flat ground y = 5, so the segment from (30, 4) is
/// cut at (38.333…, 5). With a = the δ of the declared segment, its 14 bases are the joint. The trimmed segment keeps its
/// declared inclination, and 0.7.0 and the E18q engine (the fitted chord, rounded) read the rock on all 14.
#[test]
fn e18r_b_a_trimmed_segment_keeps_the_joint_of_its_declared_one() {
    let declared_theta = (5.2_f64 - 4.0).atan2(40.0 - 30.0);
    let a = delta(declared_theta.to_degrees(), 15.0, DipDirection::Left);
    let doc = boundary_threshold_to(40.0, 5.2, a);
    let out = report(&doc);
    let end = out["results"][0]["surface"]["points"]
        .as_array()
        .unwrap()
        .last()
        .unwrap()
        .clone();
    assert!(near(num(&end[0]), 38.333333333333336, 1e-12), "{end}");
    assert!(near(num(&end[1]), 5.0, 1e-12), "{end}");
    assert_all_joint(
        &out,
        30.0,
        38.4,
        14,
        "the trimmed segment (30, 4)–(38.33, 5)",
    );
}

/// `boundary-threshold` with its last vertex at (`x`, `y`) and the joint at `a`.
fn boundary_threshold_to(x: f64, y: f64, a: f64) -> Value {
    let mut doc = boundary_threshold(a);
    doc["analysis"]["surface"]["points"][4] = json!([x, y]);
    doc
}

/// E18r (c): a prolonged polyline with two prolonged ends, on round coordinates: the segment (6, 14)–(17, 11), whose
/// ends are under the ground, with a joint dipping 27° to the right and a = its δ. Its own 11 units of length, and the
/// prolongations to the left (x ≈ −16) and to the right (x ≈ 40.9), are all the joint (43 bases). Without E18r the right
/// prolongation reads the rock, so the bases are not in one class (16 of the 43).
#[test]
fn e18r_c_round_polyline_prolonged_at_both_ends_has_one_class() {
    let theta = (11.0_f64 - 14.0).atan2(17.0 - 6.0);
    let a = delta(theta.to_degrees(), 27.0, DipDirection::Right);
    let doc = json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [{
            "id": "r", "name": "R", "model": "mohr_coulomb", "unit_weight": 20,
            "cohesion": 2, "friction_angle": 20,
            "joints": [mc_joint(27.0, "right", a, a, 0.0, 20.0)]
        }],
        "regions": [{"material": "r", "polygon": [[-20, -10], [-20, 20], [20, 20], [60, -10]]}],
        "slope": {"direction": "left_to_right"},
        "analysis": {
            "methods": ["janbu_simplified"], "slices": 40, "tolerance": 1e-7, "max_iterations": 1000,
            "surface": {"type": "polyline", "points": [[6, 14], [17, 11]]}
        }
    });
    let out = report(&doc);
    let points = out["results"][0]["surface"]["points"].as_array().unwrap();
    assert_eq!(
        points.len(),
        4,
        "the polyline is prolonged at both ends: {points:?}"
    );
    let bases = bases_in(&out, -100.0, 100.0);
    assert_eq!(bases.len(), 43, "{bases:?}");
    for (i, c, t) in bases {
        assert_eq!(t, Some(0.0), "slice {i} is not the joint (c = {c})");
    }
    // The same FS as a joint a little above δ: all the joint, so the same classes.
    assert_same_fos(
        &doc,
        &with_a(&doc, a + 1e-9),
        1e-12,
        "round polyline: a + 1e-9",
    );
}

/// `doc` with the joint of its only material at `a`.
fn with_a(doc: &Value, a: f64) -> Value {
    let mut d = doc.clone();
    d["materials"][0]["joints"][0]["a"] = json!(a);
    d["materials"][0]["joints"][0]["b"] = json!(a);
    d
}
