//! RED of M1-E1 (contract `briefs/07_CONTRATOS_M1.md`): the modifier `anisotropy` (F8.4) and the joint sets
//! `joints` (F8.5), in `crates/ogs-core/src/joints.rs`.
//!
//! M1-0 wrote these tests against the stubs `todo!("M1-E1")`: every test below fails at the stub until E1 fills
//! `joints.rs`, except the stub tests at the end (`#[should_panic(expected = "M1-E1")]`), which pass now and which E1
//! deletes. E1 makes the rest green **without changing an assertion**; an assertion that is wrong is corrected by the
//! coordinator with an amendment. Each test names its section of the contract.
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

// ------------------------------------------------------------------------- stubs: a valid model reaches M1-E1

fn run_model(doc: Value) {
    let model: Model = serde_json::from_value(doc).expect("valid model");
    let _ = analyze(&model);
}

#[test]
#[should_panic(expected = "M1-E1")]
fn stub_mohr_coulomb_with_anisotropy() {
    run_model(patch_material(
        acads(),
        json!({"anisotropy": [[-90, 1.0], [90, 0.5]]}),
    ));
}

#[test]
#[should_panic(expected = "M1-E1")]
fn stub_undrained_with_anisotropy() {
    run_model(with_material(
        acads(),
        json!({"id": "u", "name": "U", "model": "undrained", "unit_weight": 20, "undrained_strength": 30,
               "anisotropy": [[-90, 1.0], [90, 0.5]]}),
    ));
}

#[test]
#[should_panic(expected = "M1-E1")]
fn stub_shansep_with_anisotropy() {
    run_model(with_material(
        acads(),
        json!({"id": "s", "name": "S", "model": "shansep", "unit_weight": 18, "shansep": {"ratio": 0.3, "ocr": 2},
               "anisotropy": [[-90, 1.0], [90, 0.5]]}),
    ));
}

#[test]
#[should_panic(expected = "M1-E1")]
fn stub_mohr_coulomb_with_joints() {
    run_model(jointed(acads()));
}

#[test]
#[should_panic(expected = "M1-E1")]
fn stub_hoek_brown_with_joints() {
    run_model(with_material(
        acads(),
        json!({"id": "roca", "name": "Roca", "model": "hoek_brown", "unit_weight": 26, "ucs": 60000, "gsi": 55,
               "mi": 12, "disturbance": 0.7,
               "joints": [mc_joint(35.0, "left", 10.0, 20.0, 0.0, 28.0), mc_joint(70.0, "right", 5.0, 5.0, 0.0, 30.0)]}),
    ));
}
