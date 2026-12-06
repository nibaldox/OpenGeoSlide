//! M1-0 (contract `briefs/07_CONTRATOS_M1.md`): the format v0.8, its validation and the plumbing that does not need the
//! physics of `joints` (M1-E1) or `nonlinear` (M1-E2).
//!
//! - F8.1: the version gate of every field, in the order of `first_v08_field` (E18b), the list of versions and the
//!   earlier gates open to 0.8;
//! - F8.2 to F8.7: the required and forbidden fields (the message of F3.2, in both directions), the ranges, the forms
//!   of the lists and the combinations;
//! - F8.9 and F8.10: the round trip of the new types and the entries of the report, omitted when there is nothing;
//! - F8.6: the residual strength of Mohr-Coulomb, which M1-0 implements, with the two identities of G2 that depend on
//!   it;
//! - F8.1 (G1): a model without v0.8 fields gives the same output with `"version": "0.8"`.
//!
//! These tests never reach a stub, except `passes_validation`, which counts a panic of `M1-E1` or `M1-E2` as accepted
//! (the stub is behind the validation).

use ogs_core::model::{
    AnalysisSettings, DipDirection, JointModel, JointSpec, JointStrength, Material, MaterialModel,
    Model, ResidualSpec, StrengthState,
};
use ogs_core::report::{SliceStrength, StrengthReport};
use ogs_core::{OgsError, analyze, analyze_json};
use serde_json::{Value, json};
use std::panic::{AssertUnwindSafe, catch_unwind};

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
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [{"id": "soil", "name": "Soil", "model": "mohr_coulomb",
                       "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6}],
        "regions": [{"material": "soil", "polygon": [[20,20],[20,25],[30,25],[50,35],[70,35],[70,20]]}],
        "water": {"unit_weight": 9.81, "piezometric_line": [[20,23],[30,23.5],[50,29],[70,30]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": FIVE, "slices": 50, "seismic": {"kh": 0.05, "kv": 0.02},
                     "surface": {"type": "circle", "xc": 29.35, "yc": 54.35, "r": 29.35}}
    })
}

/// The three models of G2: a simple slope, ACADS 1(a) and one with water and seismic.
fn three_models() -> [(&'static str, Value); 3] {
    [("simple", simple()), ("acads", acads()), ("wet", wet())]
}

/// `doc` with its only material replaced by `material` (the region follows its id).
fn with_material(mut doc: Value, material: Value) -> Value {
    doc["regions"][0]["material"] = material["id"].clone();
    doc["materials"] = json!([material]);
    doc
}

/// Merges `extra` into material 0 of `doc`.
fn patch_material(mut doc: Value, extra: Value) -> Value {
    for (k, v) in extra.as_object().expect("an object") {
        doc["materials"][0][k] = v.clone();
    }
    doc
}

fn bb() -> Value {
    json!({"id": "estrat", "name": "Estratificación", "model": "barton_bandis", "unit_weight": 26.0,
           "phi_r": 28.0, "jrc": 8.0, "jcs": 50000.0})
}

fn sn() -> Value {
    json!({"id": "arcilla", "name": "Arcilla", "model": "shear_normal", "unit_weight": 20.0, "ru": 0.3,
           "strength_curve": [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]]})
}

fn modifier() -> Value {
    json!([
        [-90, 1.0],
        [10, 1.0],
        [25, 0.6],
        [45, 0.6],
        [60, 1.0],
        [90, 1.0]
    ])
}

fn mc_anisotropy() -> Value {
    json!({"id": "lutita", "name": "Lutita", "model": "mohr_coulomb", "unit_weight": 24, "cohesion": 40,
           "friction_angle": 32, "anisotropy": modifier()})
}

fn joint_bb() -> Value {
    json!({"dip": 35, "dip_direction": "right", "a": 10, "b": 20,
           "strength": {"model": "barton_bandis", "phi_r": 26, "jrc": 6, "jcs": 40000}})
}

fn joint_mc() -> Value {
    json!({"dip": 70, "dip_direction": "left", "a": 5, "b": 5,
           "strength": {"model": "mohr_coulomb", "cohesion": 0, "friction_angle": 30,
                        "residual": {"cohesion": 0, "friction_angle": 24}}})
}

/// The rock of F8.5: Hoek-Brown with two joint sets.
fn hb_joints() -> Value {
    json!({"id": "roca", "name": "Roca", "model": "hoek_brown", "unit_weight": 26, "ucs": 60000, "gsi": 55,
           "mi": 12, "disturbance": 0.7, "joints": [joint_bb(), joint_mc()]})
}

fn mc_joints() -> Value {
    json!({"id": "roca", "name": "Roca", "model": "mohr_coulomb", "unit_weight": 26, "cohesion": 50,
           "friction_angle": 40, "joints": [joint_mc()]})
}

/// The error text of a rejected document.
fn reject(doc: &Value) -> String {
    match analyze_json(&doc.to_string()) {
        Ok(_) => panic!("the document must be rejected, but it was analyzed: {doc}"),
        Err(e) => e,
    }
}

/// The document is rejected with exactly `InvalidModel: <message>`.
fn expect_message(doc: &Value, message: &str) {
    assert_eq!(reject(doc), format!("InvalidModel: {message}"), "{doc}");
}

/// The document is rejected by serde (`InvalidModel: el documento no coincide con el esquema: …`) mentioning `needle`.
fn expect_schema_error(doc: &Value, needle: &str) {
    let msg = reject(doc);
    assert!(
        msg.starts_with("InvalidModel: el documento no coincide con el esquema")
            && msg.contains(needle),
        "{msg}\n{doc}"
    );
}

/// True if the document gets past every validation: the analysis returns `Ok`, or another error than `InvalidModel`,
/// or it reaches a stub of M1-1 (`M1-E1`, `M1-E2`), which are behind the validation. Any other panic propagates.
fn passes_validation(doc: &Value) -> bool {
    let model: Model = match serde_json::from_value(doc.clone()) {
        Ok(m) => m,
        Err(_) => return false,
    };
    match catch_unwind(AssertUnwindSafe(|| analyze(&model))) {
        Ok(Ok(_)) => true,
        Ok(Err(OgsError::InvalidModel(_))) => false,
        Ok(Err(_)) => true,
        Err(payload) => {
            let text = payload
                .downcast_ref::<String>()
                .cloned()
                .or_else(|| payload.downcast_ref::<&str>().map(|s| (*s).to_string()))
                .unwrap_or_default();
            if text.contains("M1-E1") || text.contains("M1-E2") {
                true
            } else {
                std::panic::resume_unwind(payload)
            }
        }
    }
}

/// The factors of safety of every method of the analysis of `doc`, `None` when not finite.
fn fos(doc: &Value) -> Vec<(String, Option<f64>)> {
    let model: Model = serde_json::from_value(doc.clone()).expect("the model parses");
    analyze(&model)
        .unwrap_or_else(|e| panic!("{e}\n{doc}"))
        .results
        .iter()
        .map(|r| (format!("{:?}", r.method), r.fos))
        .collect()
}

/// The same FS in both documents, method by method, within `rel` relative (all converged).
fn assert_same_fos(a: &Value, b: &Value, rel: f64, what: &str) {
    let (fa, fb) = (fos(a), fos(b));
    assert_eq!(fa.len(), fb.len(), "{what}");
    for ((ma, xa), (mb, xb)) in fa.iter().zip(&fb) {
        assert_eq!(ma, mb);
        let (xa, xb) = (xa.expect(what), xb.expect(what));
        assert!(
            (xa - xb).abs() <= rel * xa.abs(),
            "{what} {ma}: {xa} vs {xb}"
        );
    }
}

/// Two JSON values are the same, with the numbers compared as `f64` (`26` and `26.0` are the same).
fn same_json(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => x.as_f64() == y.as_f64(),
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(p, q)| same_json(p, q))
        }
        (Value::Object(x), Value::Object(y)) => {
            x.len() == y.len()
                && x.iter()
                    .all(|(k, v)| y.get(k).is_some_and(|w| same_json(v, w)))
        }
        _ => a == b,
    }
}

// ------------------------------------------------------------------------------------------------- F8.1 versions

#[test]
fn f8_1_unknown_version_is_rejected_and_the_list_names_0_8() {
    // `"0.9"` is valid since F9.1 (M2) and `"0.10"` since F10.1 (AG-1): the unknown one is `"0.11"` and the list has ten
    // versions.
    let mut doc = acads();
    doc["version"] = json!("0.11");
    expect_message(
        &doc,
        "version debe ser \"0.1\", \"0.2\", \"0.3\", \"0.4\", \"0.5\", \"0.6\", \"0.7\", \"0.8\", \"0.9\" o \"0.10\", no \"0.11\"",
    );
}

/// Each field of F8.1 with every lower version gives `<campo> requiere version "0.8"`.
#[test]
fn f8_1_every_field_needs_version_0_8() {
    let cases: Vec<(Value, &str)> = vec![
        (
            with_material(acads(), bb()),
            "materials[0].model = \"barton_bandis\"",
        ),
        (
            with_material(acads(), sn()),
            "materials[0].model = \"shear_normal\"",
        ),
        (
            patch_material(acads(), json!({"phi_r": 28.0})),
            "materials[0].phi_r",
        ),
        (
            patch_material(acads(), json!({"jrc": 8.0})),
            "materials[0].jrc",
        ),
        (
            patch_material(acads(), json!({"jcs": 5e4})),
            "materials[0].jcs",
        ),
        (
            patch_material(acads(), json!({"strength_curve": [[0, 0], [1, 1]]})),
            "materials[0].strength_curve",
        ),
        (
            patch_material(acads(), json!({"anisotropy": modifier()})),
            "materials[0].anisotropy",
        ),
        (
            patch_material(acads(), json!({"joints": [joint_mc()]})),
            "materials[0].joints",
        ),
        (
            patch_material(
                acads(),
                json!({"residual": {"cohesion": 1, "friction_angle": 15}}),
            ),
            "materials[0].residual",
        ),
        (
            {
                let mut d = acads();
                d["analysis"]["strength_state"] = json!("peak");
                d
            },
            "analysis.strength_state",
        ),
    ];
    for (doc, field) in cases {
        for version in ["0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7"] {
            let mut d = doc.clone();
            d["version"] = json!(version);
            // Bishop and Spencer only, so that no v0.3 field goes first in 0.1 and 0.2.
            d["analysis"]["methods"] = json!(["bishop", "spencer"]);
            expect_message(&d, &format!("{field} requiere version \"0.8\""));
        }
    }
}

/// E18b: material by material, first the model and then the fields in the order of F8.1; `strength_state` last.
#[test]
fn f8_1_the_gate_names_the_first_field_in_the_order_of_e18b() {
    let at_07 = |mut d: Value| {
        d["version"] = json!("0.7");
        d
    };
    let second = |mut d: Value, m: Value| {
        d["materials"].as_array_mut().unwrap().push(m);
        d
    };
    // A field of material 0 goes before the model of material 1.
    let d = second(
        patch_material(acads(), json!({"anisotropy": modifier()})),
        bb(),
    );
    expect_message(
        &at_07(d),
        "materials[0].anisotropy requiere version \"0.8\"",
    );
    // The model of a material goes before its own fields.
    let d = with_material(
        acads(),
        json!({"id": "x", "name": "X", "model": "barton_bandis", "unit_weight": 20,
        "phi_r": 28, "jrc": 8, "jcs": 5e4, "anisotropy": modifier()}),
    );
    expect_message(
        &at_07(d),
        "materials[0].model = \"barton_bandis\" requiere version \"0.8\"",
    );
    // In one material, the order phi_r, jrc, jcs, strength_curve, anisotropy, joints, residual.
    let all = json!({"phi_r": 1, "jrc": 1, "jcs": 1, "strength_curve": [[0, 0], [1, 1]],
                     "anisotropy": modifier(), "joints": [joint_mc()],
                     "residual": {"cohesion": 1, "friction_angle": 1}});
    let order = [
        "phi_r",
        "jrc",
        "jcs",
        "strength_curve",
        "anisotropy",
        "joints",
        "residual",
    ];
    for (k, field) in order.iter().enumerate() {
        let mut m = acads()["materials"][0].clone();
        for later in &order[k..] {
            m[*later] = all[*later].clone();
        }
        let mut d = with_material(acads(), m);
        d["analysis"]["strength_state"] = json!("residual");
        expect_message(
            &at_07(d),
            &format!("materials[0].{field} requiere version \"0.8\""),
        );
    }
    // Material 1 with a field and `strength_state`: the field.
    let mut d = second(
        acads(),
        json!({"id": "b", "name": "B", "model": "mohr_coulomb", "unit_weight": 20,
        "cohesion": 5, "friction_angle": 25, "residual": {"cohesion": 1, "friction_angle": 20}}),
    );
    d["analysis"]["strength_state"] = json!("residual");
    expect_message(&at_07(d), "materials[1].residual requiere version \"0.8\"");
}

/// F8.1: a `null` counts as absent, also with a version below 0.8, and gives the output without the field.
#[test]
fn f8_1_null_counts_as_absent() {
    let mut plain = acads();
    plain["version"] = json!("0.7");
    let mut nulls = patch_material(
        plain.clone(),
        json!({"phi_r": null, "jrc": null, "jcs": null, "strength_curve": null, "anisotropy": null,
               "joints": null, "residual": null}),
    );
    nulls["analysis"]["strength_state"] = Value::Null;
    assert_eq!(
        analyze_json(&nulls.to_string()).unwrap(),
        analyze_json(&plain.to_string()).unwrap()
    );
}

/// F8.1: every earlier gate admits "0.8" (an undrained material, a polyline, Morgenstern-Price, a reinforcement, a
/// crack, Hoek-Brown and the global search).
#[test]
fn f8_1_the_earlier_gates_admit_0_8() {
    let undrained = with_material(
        acads(),
        json!({"id": "u", "name": "U", "model": "undrained", "unit_weight": 20, "undrained_strength": 30}),
    );
    assert!(analyze_json(&undrained.to_string()).is_ok());
    let mut crack = acads();
    crack["analysis"]["tension_crack"] = json!({"depth": 1.0, "water_fill": 0.5});
    assert!(analyze_json(&crack.to_string()).is_ok());
    let mut anchored = acads();
    anchored["reinforcements"] = json!([{"id": "A1", "type": "anchor", "x1": 40, "y1": 30, "x2": 50, "y2": 26,
        "application": "active", "tensile_capacity": 100, "direction": "axial"}]);
    assert!(analyze_json(&anchored.to_string()).is_ok());
    let mut polyline = acads();
    polyline["analysis"]["methods"] = json!(["spencer", "morgenstern_price"]);
    polyline["analysis"]["surface"] = json!({"type": "polyline",
        "points": [[30.0, 25.000001], [35.0, 25.520953], [40.0, 26.973391], [45.0, 29.525055], [51.29111842105263, 35.0]]});
    assert!(analyze_json(&polyline.to_string()).is_ok());
}

/// G1 at the level of the crate: a v0.6 Hoek-Brown model and a v0.7 global search, with `"version": "0.8"`, give the
/// same output byte for byte (the loop of F8.8 keeps the arithmetic of Hoek-Brown).
#[test]
fn f8_1_version_0_8_without_v08_fields_gives_the_same_output() {
    let root = env!("CARGO_MANIFEST_DIR");
    let hb: Value = serde_json::from_str(
        &std::fs::read_to_string(format!("{root}/tests/data/f3b/hb/X28-F-X25.json")).unwrap(),
    )
    .unwrap();
    // The v0.7 case of the corpus (F7.1), as the brief asks: a model of `verification/cases` with version 0.7.
    let v053: Value = serde_json::from_str(
        &std::fs::read_to_string(format!("{root}/../../verification/cases/V053.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(v053["model"]["version"], "0.7");
    for model in [hb["model"].clone(), v053["model"].clone()] {
        let mut as_08 = model.clone();
        as_08["version"] = json!("0.8");
        let (a, b) = (
            analyze_json(&model.to_string()).unwrap(),
            analyze_json(&as_08.to_string()).unwrap(),
        );
        assert!(a.contains("\"status\": \"converged\""), "{a}");
        assert_eq!(a, b);
    }
}

// ------------------------------------------------------------------------------------------------ F8.2 barton_bandis

#[test]
fn f8_2_barton_bandis_required_forbidden_and_ranges() {
    let doc = |extra: Value| patch_material(with_material(acads(), bb()), extra);
    assert!(passes_validation(&doc(json!({}))));
    assert!(passes_validation(&doc(
        json!({"unit_weight_sat": 27.0, "ru": 0.2})
    )));
    for field in ["phi_r", "jrc", "jcs"] {
        let mut d = doc(json!({}));
        d["materials"][0].as_object_mut().unwrap().remove(field);
        expect_message(
            &d,
            &format!(
                "el material 'estrat' con model \"barton_bandis\" requiere el campo '{field}'"
            ),
        );
    }
    for (field, value) in [
        ("cohesion", json!(1)),
        ("friction_angle", json!(30)),
        ("undrained_strength", json!(10)),
        ("strength_datum", json!(1)),
        ("strength_gradient", json!(1)),
        ("strength_limit", json!(1)),
        ("ucs", json!(1)),
        ("gsi", json!(50)),
        ("mi", json!(10)),
        ("disturbance", json!(0)),
        ("shansep", json!({"ratio": 0.25, "ocr": 1})),
        ("strength_curve", json!([[0, 0], [1, 1]])),
        ("anisotropy", modifier()),
        ("joints", json!([joint_mc()])),
        ("residual", json!({"cohesion": 0, "friction_angle": 20})),
    ] {
        expect_message(
            &doc(json!({ field: value })),
            &format!(
                "el material 'estrat' con model \"barton_bandis\" no admite el campo '{field}'"
            ),
        );
    }
    for phi_r in [0.0, 70.0, -1.0, 75.0] {
        expect_message(
            &doc(json!({"phi_r": phi_r})),
            "el phi_r del material 'estrat' debe ser finito y estar en (0, 70)",
        );
    }
    for jrc in [-0.1, 20.5] {
        expect_message(
            &doc(json!({"jrc": jrc})),
            "el JRC del material 'estrat' debe estar en [0, 20]",
        );
    }
    for jrc in [0.0, 20.0] {
        assert!(passes_validation(&doc(json!({"jrc": jrc}))));
    }
    for jcs in [0.0, -5.0] {
        expect_message(
            &doc(json!({"jcs": jcs})),
            "el JCS del material 'estrat' debe ser finito y > 0",
        );
    }
    assert!(passes_validation(&doc(json!({"phi_r": 0.01, "jcs": 1e-6}))));
}

/// F8.2, F8.3: the fields of the new laws are forbidden in the other models (F3.2, the other direction).
#[test]
fn f8_2_f8_3_their_fields_are_forbidden_in_the_other_models() {
    let others = [
        json!({"id": "m", "name": "M", "model": "mohr_coulomb", "unit_weight": 20, "cohesion": 3, "friction_angle": 20}),
        json!({"id": "m", "name": "M", "model": "undrained", "unit_weight": 20, "undrained_strength": 30}),
        json!({"id": "m", "name": "M", "model": "hoek_brown", "unit_weight": 26, "ucs": 6e4, "gsi": 55, "mi": 12,
               "disturbance": 0.7}),
        json!({"id": "m", "name": "M", "model": "shansep", "unit_weight": 18, "shansep": {"ratio": 0.25, "ocr": 1.5}}),
    ];
    for m in others {
        let name = m["model"].as_str().unwrap().to_string();
        for (field, value) in [
            ("phi_r", json!(28)),
            ("jrc", json!(8)),
            ("jcs", json!(5e4)),
            ("strength_curve", json!([[0, 0], [1, 1]])),
        ] {
            let mut mat = m.clone();
            mat[field] = value;
            expect_message(
                &with_material(acads(), mat),
                &format!("el material 'm' con model \"{name}\" no admite el campo '{field}'"),
            );
        }
    }
}

// ------------------------------------------------------------------------------------------------- F8.3 shear_normal

#[test]
fn f8_3_shear_normal_required_forbidden_and_forms() {
    let doc = |extra: Value| patch_material(with_material(acads(), sn()), extra);
    assert!(passes_validation(&doc(json!({}))));
    let mut missing = doc(json!({}));
    missing["materials"][0]
        .as_object_mut()
        .unwrap()
        .remove("strength_curve");
    expect_message(
        &missing,
        "el material 'arcilla' con model \"shear_normal\" requiere el campo 'strength_curve'",
    );
    for (field, value) in [
        ("cohesion", json!(1)),
        ("friction_angle", json!(30)),
        ("ucs", json!(1)),
        ("shansep", json!({"ratio": 0.25, "ocr": 1})),
        ("phi_r", json!(28)),
        ("jrc", json!(8)),
        ("jcs", json!(5e4)),
        ("anisotropy", modifier()),
        ("joints", json!([joint_mc()])),
        ("residual", json!({"cohesion": 0, "friction_angle": 20})),
    ] {
        expect_message(
            &doc(json!({ field: value })),
            &format!(
                "el material 'arcilla' con model \"shear_normal\" no admite el campo '{field}'"
            ),
        );
    }
    let of = "la strength_curve del material 'arcilla'";
    let long: Vec<[f64; 2]> = (0..101).map(|i| [i as f64, i as f64]).collect();
    for (curve, message) in [
        (
            json!([[0, 0]]),
            format!("{of} debe tener de 2 a 100 pares, no 1"),
        ),
        (
            json!(long),
            format!("{of} debe tener de 2 a 100 pares, no 101"),
        ),
        (json!([[-1, 0], [1, 1]]), format!("{of} debe tener σ′n ≥ 0")),
        (
            json!([[0, 0], [2, 1], [1, 2]]),
            format!("{of} debe tener σ′n estrictamente creciente"),
        ),
        (
            json!([[0, 0], [1, 1], [1, 2]]),
            format!("{of} debe tener σ′n estrictamente creciente"),
        ),
        (json!([[0, 0], [1, -0.1]]), format!("{of} debe tener τ ≥ 0")),
    ] {
        expect_message(&doc(json!({"strength_curve": curve})), &message);
    }
    // Neither convexity nor monotony of τ is required (cSlope, Slide2 9.021); 100 pairs is the maximum.
    let hundred: Vec<[f64; 2]> = (0..100).map(|i| [i as f64, i as f64]).collect();
    for curve in [
        json!([[0, 5], [10, 2], [20, 8]]),
        json!([[1, 1], [2, 1]]),
        json!(hundred),
    ] {
        assert!(passes_validation(&doc(json!({"strength_curve": curve}))));
    }
    // A pair is exactly two numbers (serde rejects a third one, as in every `[x, y]` of the format).
    assert!(
        analyze_json(&doc(json!({"strength_curve": [[0, 0, 0], [1, 1, 1]]})).to_string()).is_err()
    );
}

// --------------------------------------------------------------------------------------------- F8.4 the modifier

#[test]
fn f8_4_anisotropy_where_and_forms() {
    // Admitted in mohr_coulomb, undrained and shansep.
    for m in [
        mc_anisotropy(),
        json!({"id": "u", "name": "U", "model": "undrained", "unit_weight": 20, "undrained_strength": 30,
               "anisotropy": modifier()}),
        json!({"id": "s", "name": "S", "model": "shansep", "unit_weight": 18,
               "shansep": {"ratio": 0.25, "ocr": 1.5}, "anisotropy": modifier()}),
    ] {
        assert!(passes_validation(&with_material(acads(), m)));
    }
    let hb = json!({"id": "r", "name": "R", "model": "hoek_brown", "unit_weight": 26, "ucs": 6e4, "gsi": 55,
                    "mi": 12, "disturbance": 0.7, "anisotropy": modifier()});
    expect_message(
        &with_material(acads(), hb),
        "el material 'r' con model \"hoek_brown\" no admite el campo 'anisotropy'",
    );
    let doc = |points: Value| {
        patch_material(
            with_material(acads(), mc_anisotropy()),
            json!({"anisotropy": points}),
        )
    };
    let of = "la anisotropy del material 'lutita'";
    let long: Vec<[f64; 2]> = (0..51).map(|i| [-90.0 + i as f64 * 3.0, 1.0]).collect();
    for (points, message) in [
        (
            json!([[0, 1]]),
            format!("{of} debe tener de 2 a 50 pares, no 1"),
        ),
        (
            json!(long),
            format!("{of} debe tener de 2 a 50 pares, no 51"),
        ),
        (
            json!([[-91, 1], [0, 1]]),
            format!("{of} debe tener α en [-90, 90]"),
        ),
        (
            json!([[0, 1], [90.5, 1]]),
            format!("{of} debe tener α en [-90, 90]"),
        ),
        (
            json!([[10, 1], [10, 1]]),
            format!("{of} debe tener α estrictamente creciente"),
        ),
        (
            json!([[10, 1], [0, 1]]),
            format!("{of} debe tener α estrictamente creciente"),
        ),
        (
            json!([[0, 1], [10, -0.5]]),
            format!("{of} debe tener f ≥ 0"),
        ),
    ] {
        expect_message(&doc(points), &message);
    }
    let fifty: Vec<[f64; 2]> = (0..50).map(|i| [-90.0 + i as f64 * 3.0, 0.0]).collect();
    assert!(passes_validation(&doc(json!(fifty))));
    assert!(passes_validation(&doc(json!([[-90, 0], [90, 2]]))));
}

// ------------------------------------------------------------------------------------------------ F8.5 the joints

#[test]
fn f8_5_joints_where_count_geometry_and_strength() {
    assert!(passes_validation(&with_material(acads(), hb_joints())));
    assert!(passes_validation(&with_material(acads(), mc_joints())));
    for m in [
        json!({"id": "m", "name": "M", "model": "undrained", "unit_weight": 20, "undrained_strength": 30,
               "joints": [joint_mc()]}),
        json!({"id": "m", "name": "M", "model": "shansep", "unit_weight": 18,
               "shansep": {"ratio": 0.25, "ocr": 1.5}, "joints": [joint_mc()]}),
    ] {
        let name = m["model"].as_str().unwrap().to_string();
        expect_message(
            &with_material(acads(), m),
            &format!("el material 'm' con model \"{name}\" no admite el campo 'joints'"),
        );
    }
    let doc = |joints: Value| {
        patch_material(
            with_material(acads(), mc_joints()),
            json!({"joints": joints}),
        )
    };
    expect_message(
        &doc(json!([])),
        "el material 'roca' debe tener de 1 a 4 juntas, no 0",
    );
    expect_message(
        &doc(json!([
            joint_mc(),
            joint_mc(),
            joint_mc(),
            joint_mc(),
            joint_mc()
        ])),
        "el material 'roca' debe tener de 1 a 4 juntas, no 5",
    );
    assert!(passes_validation(&doc(json!([
        joint_mc(),
        joint_mc(),
        joint_mc(),
        joint_bb()
    ]))));
    let with = |k: &str, v: Value| {
        let mut j = joint_mc();
        j[k] = v;
        doc(json!([joint_bb(), j]))
    };
    for dip in [-1.0, 90.5] {
        expect_message(
            &with("dip", json!(dip)),
            "el dip de la junta 2 del material 'roca' debe ser finito y estar en [0, 90]",
        );
    }
    for dip in [0.0, 90.0] {
        assert!(passes_validation(&with("dip", json!(dip))));
    }
    for (a, b) in [(-1.0, 10.0), (20.0, 10.0), (10.0, 91.0)] {
        let mut j = joint_mc();
        j["a"] = json!(a);
        j["b"] = json!(b);
        expect_message(
            &doc(json!([j])),
            "a y b de la junta 1 del material 'roca' deben ser finitos, con 0 ≤ a ≤ b ≤ 90",
        );
    }
    for (a, b) in [(0.0, 0.0), (90.0, 90.0), (0.0, 90.0)] {
        let mut j = joint_mc();
        j["a"] = json!(a);
        j["b"] = json!(b);
        assert!(passes_validation(&doc(json!([j]))));
    }
    // dip_direction is required and is "right" or "left"; no other field is admitted in a joint.
    let mut j = joint_mc();
    j.as_object_mut().unwrap().remove("dip_direction");
    expect_schema_error(&doc(json!([j])), "dip_direction");
    expect_schema_error(&with("dip_direction", json!("up")), "up");
    expect_schema_error(&with("unit_weight", json!(20)), "unit_weight");
    // An object, never an array taken by position (E17e §5).
    expect_schema_error(
        &doc(json!([[35, "right", 10, 20, {"model": "mohr_coulomb"}]])),
        "objeto",
    );
}

#[test]
fn f8_5_the_strength_of_a_joint() {
    let doc = |strength: Value| {
        let mut j = joint_mc();
        j["strength"] = strength;
        patch_material(with_material(acads(), mc_joints()), json!({"joints": [j]}))
    };
    let label = "la junta 1 del material 'roca'";
    // Mohr-Coulomb.
    expect_message(
        &doc(json!({"model": "mohr_coulomb", "friction_angle": 30})),
        &format!("{label} con model \"mohr_coulomb\" requiere el campo 'cohesion'"),
    );
    expect_message(
        &doc(json!({"model": "mohr_coulomb", "cohesion": 0})),
        &format!("{label} con model \"mohr_coulomb\" requiere el campo 'friction_angle'"),
    );
    for field in ["phi_r", "jrc", "jcs"] {
        let mut s = json!({"model": "mohr_coulomb", "cohesion": 0, "friction_angle": 30});
        s[field] = json!(1);
        expect_message(
            &doc(s),
            &format!("{label} con model \"mohr_coulomb\" no admite el campo '{field}'"),
        );
    }
    expect_message(
        &doc(json!({"model": "mohr_coulomb", "cohesion": -1, "friction_angle": 30})),
        "la cohesión de la junta 1 del material 'roca' debe ser ≥ 0",
    );
    expect_message(
        &doc(json!({"model": "mohr_coulomb", "cohesion": 0, "friction_angle": 90})),
        "el ángulo de fricción de la junta 1 del material 'roca' debe estar en [0, 90)",
    );
    // Barton-Bandis, with the example message of F8.7.
    expect_message(
        &doc(json!({"model": "barton_bandis", "phi_r": 26, "jrc": 21, "jcs": 40000})),
        "el JRC de la junta 1 del material 'roca' debe estar en [0, 20]",
    );
    expect_message(
        &doc(json!({"model": "barton_bandis", "phi_r": 70, "jrc": 6, "jcs": 40000})),
        "el phi_r de la junta 1 del material 'roca' debe ser finito y estar en (0, 70)",
    );
    expect_message(
        &doc(json!({"model": "barton_bandis", "phi_r": 26, "jrc": 6, "jcs": 0})),
        "el JCS de la junta 1 del material 'roca' debe ser finito y > 0",
    );
    expect_message(
        &doc(json!({"model": "barton_bandis", "phi_r": 26, "jrc": 6})),
        &format!("{label} con model \"barton_bandis\" requiere el campo 'jcs'"),
    );
    for (field, value) in [
        ("cohesion", json!(0)),
        ("friction_angle", json!(30)),
        ("strength_curve", json!([[0, 0], [1, 1]])),
        ("residual", json!({"cohesion": 0, "friction_angle": 20})),
    ] {
        let mut s = json!({"model": "barton_bandis", "phi_r": 26, "jrc": 6, "jcs": 40000});
        s[field] = value;
        expect_message(
            &doc(s),
            &format!("{label} con model \"barton_bandis\" no admite el campo '{field}'"),
        );
    }
    // The curve.
    assert!(passes_validation(&doc(
        json!({"model": "shear_normal", "strength_curve": [[0, 0], [100, 60]]})
    )));
    expect_message(
        &doc(json!({"model": "shear_normal"})),
        &format!("{label} con model \"shear_normal\" requiere el campo 'strength_curve'"),
    );
    expect_message(
        &doc(json!({"model": "shear_normal", "strength_curve": [[0, 0], [0, 1]]})),
        "la strength_curve de la junta 1 del material 'roca' debe tener σ′n estrictamente creciente",
    );
    expect_message(
        &doc(json!({"model": "shear_normal", "strength_curve": [[0, 0], [1, 1]], "jrc": 3})),
        &format!("{label} con model \"shear_normal\" no admite el campo 'jrc'"),
    );
    // Another law is not a joint law; no weight or water fields.
    expect_schema_error(&doc(json!({"model": "hoek_brown", "ucs": 1})), "hoek_brown");
    expect_schema_error(
        &doc(json!({"model": "mohr_coulomb", "cohesion": 0, "friction_angle": 30, "ru": 0.1})),
        "ru",
    );
    expect_schema_error(&doc(json!(["mohr_coulomb", 0, 30])), "objeto");
}

// ------------------------------------------------------------------------------------- F8.6 the residual strength

#[test]
fn f8_6_residual_where_and_ranges() {
    let mc = |r: Value| patch_material(acads(), json!({"residual": r}));
    assert!(passes_validation(&mc(
        json!({"cohesion": 1, "friction_angle": 15})
    )));
    assert!(passes_validation(&mc(
        json!({"cohesion": 3, "friction_angle": 19.6})
    )));
    expect_message(
        &mc(json!({"cohesion": 4, "friction_angle": 15})),
        "la cohesión residual del material 'soil' debe ser finita, ≥ 0 y no mayor que la de pico",
    );
    expect_message(
        &mc(json!({"cohesion": -1, "friction_angle": 15})),
        "la cohesión residual del material 'soil' debe ser finita, ≥ 0 y no mayor que la de pico",
    );
    expect_message(
        &mc(json!({"cohesion": 1, "friction_angle": 20})),
        "el ángulo de fricción residual del material 'soil' debe estar en [0, 90) y no ser mayor que el de pico",
    );
    expect_message(
        &mc(json!({"cohesion": 1, "friction_angle": -1})),
        "el ángulo de fricción residual del material 'soil' debe estar en [0, 90) y no ser mayor que el de pico",
    );
    expect_schema_error(&mc(json!({"cohesion": 1})), "friction_angle");
    expect_schema_error(&mc(json!({"friction_angle": 1})), "cohesion");
    expect_schema_error(
        &mc(json!({"cohesion": 1, "friction_angle": 1, "jrc": 0})),
        "jrc",
    );
    expect_schema_error(&mc(json!([1, 15])), "objeto");
    // Forbidden outside mohr_coulomb.
    let r = json!({"cohesion": 0, "friction_angle": 10});
    for m in [
        json!({"id": "m", "name": "M", "model": "undrained", "unit_weight": 20, "undrained_strength": 30}),
        json!({"id": "m", "name": "M", "model": "hoek_brown", "unit_weight": 26, "ucs": 6e4, "gsi": 55, "mi": 12,
               "disturbance": 0.7}),
        json!({"id": "m", "name": "M", "model": "shansep", "unit_weight": 18, "shansep": {"ratio": 0.25, "ocr": 1.5}}),
    ] {
        let name = m["model"].as_str().unwrap().to_string();
        let mut mat = m.clone();
        mat["residual"] = r.clone();
        expect_message(
            &with_material(acads(), mat),
            &format!("el material 'm' con model \"{name}\" no admite el campo 'residual'"),
        );
    }
    // In a Mohr-Coulomb joint: the same ranges against its peak pair.
    let mut j = joint_mc();
    j["strength"]["residual"] = json!({"cohesion": 0, "friction_angle": 31});
    expect_message(
        &patch_material(with_material(acads(), mc_joints()), json!({"joints": [j]})),
        "el ángulo de fricción residual de la junta 1 del material 'roca' debe estar en [0, 90) y no ser mayor que el de pico",
    );
}

#[test]
fn f8_6_strength_state_and_the_required_residual() {
    let residual = |mut d: Value| {
        d["analysis"]["strength_state"] = json!("residual");
        d
    };
    expect_message(
        &residual(acads()),
        "materials[0].residual es obligatorio con analysis.strength_state \"residual\"",
    );
    let mut d = acads();
    d["analysis"]["strength_state"] = json!("peak");
    assert!(passes_validation(&d));
    d["analysis"]["strength_state"] = json!("pico");
    expect_schema_error(&d, "pico");
    // A Mohr-Coulomb joint needs its residual too, with the path of the joint.
    let mut j = joint_mc();
    j["strength"].as_object_mut().unwrap().remove("residual");
    let doc = patch_material(
        with_material(acads(), mc_joints()),
        json!({"joints": [joint_bb(), j], "residual": {"cohesion": 20, "friction_angle": 35}}),
    );
    expect_message(
        &residual(doc),
        "materials[0].joints[1].strength.residual es obligatorio con analysis.strength_state \"residual\"",
    );
    // Barton-Bandis, the undrained law and Hoek-Brown need nothing (JRC = 0 for Barton-Bandis, the others keep theirs).
    assert!(passes_validation(&residual(with_material(acads(), bb()))));
    assert!(passes_validation(&residual(with_material(
        acads(),
        json!({"id": "u", "name": "U", "model": "undrained", "unit_weight": 20, "undrained_strength": 30})
    ))));
}

/// F8.6 and G2: the residual of Mohr-Coulomb is applied when the materials are resolved, so the residual state equals
/// the Mohr-Coulomb material with the residual values, and a residual equal to the peak equals the peak (≤ 1e-9, here
/// bit for bit); a `residual` with `"peak"` is kept and not used.
#[test]
fn f8_6_g2_the_residual_identities() {
    for (name, model) in three_models() {
        let peak = model.clone();
        // Residual equal to the peak, in the residual state = the peak.
        let mut same = patch_material(
            model.clone(),
            json!({"residual": {"cohesion": model["materials"][0]["cohesion"],
                                "friction_angle": model["materials"][0]["friction_angle"]}}),
        );
        same["analysis"]["strength_state"] = json!("residual");
        assert_same_fos(&same, &peak, 1e-9, &format!("{name}: residual = peak"));
        // The residual state = Mohr-Coulomb with the residual values.
        let r = json!({"cohesion": 1.5, "friction_angle": 15.0});
        let mut state = patch_material(model.clone(), json!({ "residual": r }));
        state["analysis"]["strength_state"] = json!("residual");
        let plain = patch_material(
            model.clone(),
            json!({"cohesion": 1.5, "friction_angle": 15.0}),
        );
        assert_same_fos(&state, &plain, 1e-9, &format!("{name}: residual state"));
        assert_eq!(
            analyze_json(&state.to_string()).unwrap(),
            analyze_json(&plain.to_string()).unwrap(),
            "{name}"
        );
        // With "peak", or without `strength_state`, the residual is not used.
        let mut kept = patch_material(model.clone(), json!({ "residual": r }));
        assert_eq!(
            analyze_json(&kept.to_string()).unwrap(),
            analyze_json(&peak.to_string()).unwrap(),
            "{name}"
        );
        kept["analysis"]["strength_state"] = json!("peak");
        assert_eq!(
            analyze_json(&kept.to_string()).unwrap(),
            analyze_json(&peak.to_string()).unwrap(),
            "{name}"
        );
    }
}

// ------------------------------------------------------------------------------------------- F8.7 the combinations

#[test]
fn f8_7_joints_and_anisotropy_do_not_go_together() {
    let doc = patch_material(
        with_material(acads(), mc_joints()),
        json!({ "anisotropy": modifier() }),
    );
    expect_message(
        &doc,
        "el material 'roca' no admite joints y anisotropy a la vez",
    );
}

/// F8.7 and E18b: the automatic depth of the crack and Ito-Matsui are rejected with `barton_bandis` and
/// `shear_normal` as with `hoek_brown` and `shansep`, by the model of the material; the joints do not count.
#[test]
fn f8_7_crack_and_ito_matsui_with_the_new_laws() {
    let crack = "analysis.tension_crack.depth \"auto\" no se admite con materiales hoek_brown, shansep, barton_bandis o \
         shear_normal; use una profundidad fija";
    let ito = "lateral_pressure (Ito-Matsui) no se admite con materiales hoek_brown, shansep, barton_bandis o shear_normal";
    for m in [bb(), sn()] {
        let mut auto = with_material(acads(), m.clone());
        auto["analysis"]["tension_crack"] = json!({"depth": "auto", "water_fill": 0.0});
        expect_message(&auto, crack);
        let mut fixed = with_material(acads(), m.clone());
        fixed["analysis"]["tension_crack"] = json!({"depth": 1.0, "water_fill": 0.0});
        assert!(passes_validation(&fixed));
        let mut pile = with_material(acads(), m);
        pile["reinforcements"] = json!([{"id": "p1", "type": "pile", "x1": 40.0, "y1": 30.0, "x2": 40.0,
            "y2": 22.0, "application": "passive", "spacing": 2.0, "direction": "angle", "angle": 0.0,
            "lateral_pressure": {"model": "ito_matsui", "diameter": 0.8, "location": "centroid"}}]);
        expect_message(&pile, ito);
    }
    // A Mohr-Coulomb rock with joints takes the automatic depth with the law of the matrix (F8.0).
    let mut auto = with_material(acads(), mc_joints());
    auto["analysis"]["tension_crack"] = json!({"depth": "auto", "water_fill": 0.0});
    assert!(passes_validation(&auto));
}

// --------------------------------------------------------------------------------- F8.9 the round trip of the types

/// Every new type through `serde_json`, with its optional fields present and absent: the document comes back equal,
/// and an absent field is not written.
#[test]
fn f8_9_round_trip_of_the_new_types() {
    fn round<T: serde::Serialize + serde::de::DeserializeOwned + PartialEq + std::fmt::Debug>(
        v: &T,
    ) -> Value {
        let json = serde_json::to_value(v).unwrap();
        let back: T = serde_json::from_value(json.clone()).unwrap();
        assert_eq!(&back, v);
        json
    }
    let residual = ResidualSpec {
        cohesion: 0.0,
        friction_angle: 24.0,
    };
    assert_eq!(
        round(&residual),
        json!({"cohesion": 0.0, "friction_angle": 24.0})
    );
    let mc = JointStrength {
        model: JointModel::MohrCoulomb,
        cohesion: Some(0.0),
        friction_angle: Some(30.0),
        phi_r: None,
        jrc: None,
        jcs: None,
        strength_curve: None,
        residual: None,
    };
    assert_eq!(
        round(&mc),
        json!({"model": "mohr_coulomb", "cohesion": 0.0, "friction_angle": 30.0})
    );
    let full = JointStrength {
        model: JointModel::MohrCoulomb,
        cohesion: Some(1.0),
        friction_angle: Some(30.0),
        phi_r: Some(26.0),
        jrc: Some(6.0),
        jcs: Some(4e4),
        strength_curve: Some(vec![[0.0, 0.0], [1.0, 1.0]]),
        residual: Some(residual),
    };
    let json = round(&full);
    assert_eq!(json.as_object().unwrap().len(), 8);
    for (model, name) in [
        (JointModel::BartonBandis, "barton_bandis"),
        (JointModel::ShearNormal, "shear_normal"),
    ] {
        let s = JointStrength {
            model,
            ..full.clone()
        };
        assert_eq!(round(&s)["model"], name);
    }
    for (direction, name) in [(DipDirection::Right, "right"), (DipDirection::Left, "left")] {
        let joint = JointSpec {
            dip: 35.0,
            dip_direction: direction,
            a: 10.0,
            b: 20.0,
            strength: mc.clone(),
        };
        let json = round(&joint);
        assert_eq!(json["dip_direction"], name);
        assert_eq!(json.as_object().unwrap().len(), 5);
    }
    // A material: without the v0.8 fields none is written (the identity of the output).
    let plain: Material = serde_json::from_value(acads()["materials"][0].clone()).unwrap();
    let json = round(&plain);
    for field in [
        "phi_r",
        "jrc",
        "jcs",
        "strength_curve",
        "anisotropy",
        "joints",
        "residual",
    ] {
        assert!(json.get(field).is_none(), "{field}");
    }
    for m in [bb(), sn(), mc_anisotropy(), hb_joints(), mc_joints()] {
        let mat: Material = serde_json::from_value(m.clone()).unwrap();
        let json = round(&mat);
        for (k, v) in m.as_object().unwrap() {
            assert!(same_json(&json[k], v), "{k}: {} vs {v}", json[k]);
        }
    }
    assert_eq!(
        serde_json::from_value::<Material>(bb()).unwrap().model,
        MaterialModel::BartonBandis
    );
    // The analysis: `strength_state` only when present.
    let a = AnalysisSettings::default();
    assert!(round(&a).get("strength_state").is_none());
    assert_eq!(a.strength_state(), StrengthState::Peak);
    for (state, name) in [
        (StrengthState::Peak, "peak"),
        (StrengthState::Residual, "residual"),
    ] {
        let a = AnalysisSettings {
            strength_state: Some(state),
            ..AnalysisSettings::default()
        };
        assert_eq!(round(&a)["strength_state"], name);
        assert_eq!(a.strength_state(), state);
    }
    // The whole document of F8.5 comes back equal.
    let doc = with_material(acads(), hb_joints());
    let model: Model = serde_json::from_value(doc).unwrap();
    let back: Model = serde_json::from_value(serde_json::to_value(&model).unwrap()).unwrap();
    assert_eq!(back, model);
}

// --------------------------------------------------------------------------------------------- F8.10 the report

/// F8.10: the entries of `MethodReport.strength.slices`, tagged by `law`, with their optional fields omitted when
/// there is nothing; the report without any entry and without the loop is omitted (`is_empty`).
#[test]
fn f8_10_the_entries_of_the_report() {
    let to = |e: &SliceStrength| serde_json::to_value(e).unwrap();
    assert_eq!(
        to(&SliceStrength::BartonBandis {
            index: 3,
            normal_stress: 12.5
        }),
        json!({"law": "barton_bandis", "index": 3, "normal_stress": 12.5})
    );
    assert_eq!(
        to(&SliceStrength::ShearNormal {
            index: 4,
            normal_stress: 1.0
        }),
        json!({"law": "shear_normal", "index": 4, "normal_stress": 1.0})
    );
    assert_eq!(
        to(&SliceStrength::Joint {
            index: 5,
            joint: 1,
            rock_fraction: 0.25,
            normal_stress: None
        }),
        json!({"law": "joint", "index": 5, "joint": 1, "rock_fraction": 0.25})
    );
    assert_eq!(
        to(&SliceStrength::Joint {
            index: 5,
            joint: 0,
            rock_fraction: 0.0,
            normal_stress: Some(80.0)
        }),
        json!({"law": "joint", "index": 5, "joint": 0, "rock_fraction": 0.0, "normal_stress": 80.0})
    );
    assert_eq!(
        to(&SliceStrength::Anisotropy {
            index: 6,
            factor: 0.6
        }),
        json!({"law": "anisotropy", "index": 6, "factor": 0.6})
    );
    // SHANSEP: `factor` only with the modifier.
    assert_eq!(
        to(&SliceStrength::Shansep {
            index: 7,
            vertical_stress: 50.0,
            ocr: 1.5,
            factor: None
        }),
        json!({"law": "shansep", "index": 7, "vertical_stress": 50.0, "ocr": 1.5})
    );
    assert_eq!(
        to(&SliceStrength::Shansep {
            index: 7,
            vertical_stress: 50.0,
            ocr: 1.5,
            factor: Some(0.8)
        })["factor"],
        json!(0.8)
    );
    for e in [
        SliceStrength::HoekBrown {
            index: 1,
            normal_stress: 1.0,
        },
        SliceStrength::Anisotropy {
            index: 2,
            factor: 1.0,
        },
        SliceStrength::Joint {
            index: 3,
            joint: 0,
            rock_fraction: 0.5,
            normal_stress: None,
        },
    ] {
        assert_eq!(e.index(), to(&e)["index"].as_u64().unwrap() as usize);
    }
    let empty = StrengthReport::default();
    assert!(empty.is_empty());
    assert_eq!(serde_json::to_value(&empty).unwrap(), json!({}));
    // A model without v0.8 fields and without the loop has no `strength` at all.
    let out: Value = serde_json::from_str(&analyze_json(&acads().to_string()).unwrap()).unwrap();
    for r in out["results"].as_array().unwrap() {
        assert!(r.get("strength").is_none(), "{r}");
    }
}
