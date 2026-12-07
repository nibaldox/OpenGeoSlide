//! AG-0 (contract `briefs/10_CONTRATOS_AG.md`, F10.1 to F10.6, F10.8 and F10.9): the format v0.10, its version gate, the
//! rules of the new fields, the strict reading of the new objects, the neutrality of the new version and the stubs of
//! wave 1.
//!
//! - F10.1: every field of AG-1 needs `"version": "0.10"`, in the order of the contract; `null` counts as absent;
//!   versions are compared as the pair of integers (major, minor) and `"0.9" < "0.10" < "0.11"`;
//! - F10.2 to F10.5: one test per rule, with the text of the error;
//! - E19a.10 (inherited): every new object is read from a JSON object only (`[]` and a positional array are rejected);
//! - F10.1: a document without the fields, or with only neutral ones, gives the same output in every version;
//! - the stub `todo!("AG-W1b")` is reached only with a v0.10 field that needs it (`todo!("AG-W1c")` is gone since AG-W1b-g:
//!   the grids are analyzed) (these tests
//!   change when the wave that owns the stub lands; `todo!("AG-W1a")` is gone: lines, `dry` and `Hu` are analyzed).
//!
//! The rows of acceptance are in `ag_filas.rs`.

use ogs_core::model::{
    FORMAT_VERSIONS, HuSpec, Model, PiezometricSpec, PoreGridSpec, PoreInterpolation, PoreOutside,
    PoreQuantity, version_at_least, version_tuple,
};
use ogs_core::{analyze, analyze_json};
use serde_json::{Value, json};
use std::panic::{AssertUnwindSafe, catch_unwind};

/// A mutation of a document (a field of AG-1 written into it), boxed so that the cases of a table are one type.
type Mutation = Box<dyn Fn(&mut Value)>;

/// ACADS 1(a) with a default piezometric line and Bishop on a fixed circle: a valid v0.9 document, fast to analyze.
fn wet() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.9", "units": "SI",
        "materials": [{"id": "soil", "name": "Soil", "model": "mohr_coulomb",
                       "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6}],
        "regions": [{"material": "soil", "polygon": [[20,20],[20,25],[30,25],[50,35],[70,35],[70,20]]}],
        "water": {"unit_weight": 9.81, "piezometric_line": [[20,23],[30,23.5],[50,29],[70,30]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 20,
                     "surface": {"type": "circle", "xc": 29.35, "yc": 54.35, "r": 29.35}}
    })
}

/// `wet()` with a second material under the first, so that a line, a grid or a `dry` can go to the lower one.
fn two_units() -> Value {
    let mut doc = wet();
    doc["materials"].as_array_mut().unwrap().push(json!({
        "id": "rock", "name": "Rock", "model": "mohr_coulomb",
        "unit_weight": 24.0, "cohesion": 40.0, "friction_angle": 35.0
    }));
    doc["regions"] = json!([
        {"material": "soil", "polygon": [[20,24],[20,25],[30,25],[50,35],[70,35],[70,24]]},
        {"material": "rock", "polygon": [[20,10],[20,24],[70,24],[70,10]]}
    ]);
    doc
}

/// A line of `water.piezometrics` that differs from the default one.
fn own_line() -> Value {
    json!({"id": "colgada", "line": [[20, 22], [45, 26], [70, 28]]})
}

/// A grid of four points.
fn grid(id: &str) -> Value {
    json!({"id": id, "quantity": "total_head", "interpolation": "tin",
           "points": [[20, 15, 24], [70, 15, 28], [20, 25, 24], [70, 25, 28]]})
}

fn with_version(mut doc: Value, version: &str) -> Value {
    doc["version"] = json!(version);
    doc
}

/// The error text of a rejected document.
fn reject(doc: &Value) -> String {
    match analyze_json(&doc.to_string()) {
        Ok(_) => panic!("the document must be rejected, but it was analyzed: {doc}"),
        Err(e) => e,
    }
}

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

/// The panic message of an analysis that reaches a stub, or `None` when it returns.
fn stub_of(doc: &Value) -> Option<String> {
    let text = doc.to_string();
    let caught = catch_unwind(AssertUnwindSafe(|| analyze_json(&text)));
    match caught {
        Ok(_) => None,
        Err(payload) => Some(
            payload
                .downcast_ref::<String>()
                .cloned()
                .or_else(|| payload.downcast_ref::<&str>().map(|s| (*s).to_string()))
                .unwrap_or_default(),
        ),
    }
}

/// Every number as a float, so that `20` and `20.0` of a document compare equal.
fn floats(v: &Value) -> Value {
    match v {
        Value::Number(n) => json!(n.as_f64()),
        Value::Array(items) => Value::Array(items.iter().map(floats).collect()),
        Value::Object(map) => {
            Value::Object(map.iter().map(|(k, v)| (k.clone(), floats(v))).collect())
        }
        other => other.clone(),
    }
}

// ------------------------------------------------------------------------------------------- F10.1 versions as tuples

#[test]
fn f10_1_versions_compare_as_pairs_of_integers() {
    assert_eq!(version_tuple("0.9"), Some((0, 9)));
    assert_eq!(version_tuple("0.10"), Some((0, 10)));
    assert_eq!(version_tuple("0.11"), Some((0, 11)));
    assert_eq!(version_tuple("1.0"), Some((1, 0)));
    for text in [
        "", "0", "0.", ".9", "0.09", "00.9", "0.9 ", " 0.9", "v0.9", "0.9.1", "0,9", "-0.9",
        "+0.9", "0.x",
    ] {
        assert_eq!(version_tuple(text), None, "{text:?}");
    }
    // 0.9 < 0.10 < 0.11, and the text order (0.10 before 0.9) is not the order of the versions.
    assert!(version_at_least("0.10", "0.9") && !version_at_least("0.9", "0.10"));
    assert!(version_at_least("0.11", "0.10") && !version_at_least("0.10", "0.11"));
    assert!(version_at_least("0.10", "0.10") && version_at_least("0.9", "0.9"));
    assert!("0.10" < "0.9", "the text order puts 0.10 before 0.9");
    assert!(
        !version_at_least("0.1", "0.10"),
        "0.1 is before 0.10 (it is not the float 0.10)"
    );
    assert!(!version_at_least("v0.10", "0.1") && !version_at_least("0.10", "x"));
    // The list of the versions is in the order of the numbers, and the text order of the list is another one.
    let tuples: Vec<(u32, u32)> = FORMAT_VERSIONS
        .iter()
        .map(|v| version_tuple(v).unwrap())
        .collect();
    assert!(tuples.windows(2).all(|w| w[0] < w[1]), "{tuples:?}");
    let mut by_text = FORMAT_VERSIONS.to_vec();
    by_text.sort_unstable();
    assert_ne!(by_text, FORMAT_VERSIONS.to_vec());
    assert_eq!(FORMAT_VERSIONS.last(), Some(&"0.10"));
}

#[test]
fn f10_1_the_earlier_gates_open_to_0_10() {
    // A field of every earlier version, in a document that says "0.10": none of the gates of 0.3 to 0.9 closes.
    let mut doc = wet();
    doc["analysis"]["methods"] = json!(["bishop", "morgenstern_price"]); // 0.3
    doc["analysis"]["tension_crack"] = json!({"depth": 1.0, "water_fill": 0.0}); // 0.5
    doc["analysis"]["strength_state"] = json!("peak"); // 0.8
    doc["materials"][0]["role"] = json!("rigid_wall"); // 0.9
    doc["analysis"]["probabilistic"] = json!({
        "variables": [{"id": "c", "target": {"material": "soil", "param": "cohesion"},
                       "dist": "normal", "sd": 1.0, "source": "ensayos"}],
        "reliability": {"method": "taylor"}
    });
    doc["analysis"]["surface"] = json!({"type": "circle", "xc": 29.35, "yc": 54.35, "r": 29.35});
    let old = analyze_json(&with_version(doc.clone(), "0.9").to_string()).expect("0.9");
    let new = analyze_json(&with_version(doc.clone(), "0.10").to_string()).expect("0.10");
    assert_eq!(
        old, new,
        "the same document gives the same output in 0.9 and 0.10"
    );
    // And each gate still names its own version with an older one.
    expect_message(
        &with_version(doc.clone(), "0.8"),
        "materials[0].role requiere version \"0.9\"",
    );
    expect_message(
        &with_version(doc, "0.2"),
        "analysis.methods = \"morgenstern_price\" requiere version \"0.3\"",
    );
}

#[test]
fn f10_1_unknown_versions_are_still_unknown() {
    for version in ["0.11", "0.010", "0.100", "1.0", "0.10 ", "v0.10"] {
        let msg = reject(&with_version(wet(), version));
        assert!(
            msg.starts_with("InvalidModel: version debe ser \"0.1\", ")
                && msg.contains("o \"0.10\", no"),
            "{version}: {msg}"
        );
    }
}

// ------------------------------------------------------------------------------------------------------ F10.1 the gate

/// Each field of AG-1, in the order of the list of F10.1, with a document that carries only it (the name is the one of
/// the message of the engine).
fn field_table() -> Vec<(&'static str, Value)> {
    let mut piezometrics = two_units();
    piezometrics["water"]["piezometrics"] = json!([own_line()]);
    let mut pore_grids = two_units();
    pore_grids["water"]["pore_grids"] = json!([grid("g1")]);
    let one = |field: &str, value: Value| {
        let mut doc = wet();
        doc["materials"][0][field] = value;
        doc
    };
    let mut excess = wet();
    excess["loads"] = json!([{"type": "udl", "id": "q", "x1": 52.0, "x2": 62.0, "q": 20.0, "excess_pore_pressure": true}]);
    let mut target = wet();
    target["analysis"]["probabilistic"] = json!({
        "variables": [{"id": "napa", "target": {"water": "piezometric_shift", "piezometric": "colgada"},
                       "dist": "uniform", "min": -1.0, "max": 1.0}],
        "reliability": {"method": "taylor"}
    });
    // The line is not declared: the gate comes before the rule of the ids, and nothing earlier in the list is present.
    vec![
        ("water.piezometrics", piezometrics),
        ("water.pore_grids", pore_grids),
        ("materials[0].piezometric", one("piezometric", json!("dry"))),
        ("materials[0].pore_grid", one("pore_grid", json!("g1"))),
        ("materials[0].hu", one("hu", json!(0.5))),
        ("materials[0].bbar", one("bbar", json!(0.5))),
        ("materials[0].bbar_fill", one("bbar_fill", json!(true))),
        ("loads[0].excess_pore_pressure", excess),
        (
            "analysis.probabilistic.variables[0].target.piezometric",
            target,
        ),
    ]
}

#[test]
fn f10_1_every_field_needs_version_0_10() {
    for (field, doc) in field_table() {
        // The gate of the probabilistic block (0.9) goes first for its own field: with 0.9 only the 0.10 one speaks.
        let olds: &[&str] = if field.starts_with("analysis.probabilistic") {
            &["0.9"]
        } else if field.starts_with("loads") {
            &["0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9"]
        } else {
            &[
                "0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9",
            ]
        };
        for old in olds {
            // `water.piezometrics` and the others carry no field of an earlier version, so the first error is ours.
            expect_message(
                &with_version(doc.clone(), old),
                &format!("{field} requiere version \"0.10\""),
            );
        }
    }
}

#[test]
fn f10_1_the_gate_comes_before_the_rules_of_the_field() {
    // An invalid value under an old version still gets the gate first, not its own error.
    let mut doc = wet();
    doc["materials"][0]["hu"] = json!(7.0);
    doc["materials"][0]["bbar"] = json!(3.0);
    expect_message(
        &with_version(doc, "0.9"),
        "materials[0].hu requiere version \"0.10\"",
    );
}

#[test]
fn f10_1_the_gate_names_the_first_field_in_the_order_of_the_contract() {
    // Every later field of the table present: the engine names the first one of the list of F10.1.
    let all = field_table();
    let mut doc = wet();
    doc["materials"].as_array_mut().unwrap().push(json!({
        "id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0, "cohesion": 40.0, "friction_angle": 35.0
    }));
    // `bbar_fill` on the first material and `hu` on the second: material by material, so the first material wins.
    doc["materials"][0]["bbar_fill"] = json!(true);
    doc["materials"][1]["hu"] = json!(0.5);
    doc["loads"] = all[7].1["loads"].clone();
    expect_message(
        &with_version(doc.clone(), "0.9"),
        "materials[0].bbar_fill requiere version \"0.10\"",
    );
    // Inside a material: piezometric, pore_grid, hu, bbar, bbar_fill.
    let mut m = wet();
    m["materials"][0]["bbar_fill"] = json!(true);
    m["materials"][0]["bbar"] = json!(0.2);
    m["materials"][0]["hu"] = json!(0.5);
    expect_message(
        &with_version(m.clone(), "0.9"),
        "materials[0].hu requiere version \"0.10\"",
    );
    m["materials"][0]["pore_grid"] = json!("g1");
    expect_message(
        &with_version(m.clone(), "0.9"),
        "materials[0].pore_grid requiere version \"0.10\"",
    );
    m["materials"][0]["piezometric"] = json!("dry");
    expect_message(
        &with_version(m, "0.9"),
        "materials[0].piezometric requiere version \"0.10\"",
    );
    // The water goes before the materials, and the loads after them.
    let mut w = wet();
    w["materials"][0]["hu"] = json!(0.5);
    w["water"]["pore_grids"] = json!([grid("g1")]);
    expect_message(
        &with_version(w.clone(), "0.9"),
        "water.pore_grids requiere version \"0.10\"",
    );
    w["water"]["piezometrics"] = json!([own_line()]);
    expect_message(
        &with_version(w, "0.9"),
        "water.piezometrics requiere version \"0.10\"",
    );
    // A load with the field after a material with another: the material goes first.
    expect_message(
        &with_version(doc, "0.9"),
        "materials[0].bbar_fill requiere version \"0.10\"",
    );
}

#[test]
fn f10_1_a_null_counts_as_absent_in_every_version() {
    let mut doc = wet();
    doc["water"]["piezometrics"] = Value::Null;
    doc["water"]["pore_grids"] = Value::Null;
    for field in ["piezometric", "pore_grid", "hu", "bbar", "bbar_fill"] {
        doc["materials"][0][field] = Value::Null;
    }
    doc["loads"] =
        json!([{"type": "udl", "x1": 52.0, "x2": 62.0, "q": 20.0, "excess_pore_pressure": null}]);
    let reference = {
        let mut plain = doc.clone();
        plain["water"]
            .as_object_mut()
            .unwrap()
            .remove("piezometrics");
        plain["water"].as_object_mut().unwrap().remove("pore_grids");
        for field in ["piezometric", "pore_grid", "hu", "bbar", "bbar_fill"] {
            plain["materials"][0].as_object_mut().unwrap().remove(field);
        }
        plain["loads"][0]
            .as_object_mut()
            .unwrap()
            .remove("excess_pore_pressure");
        plain["version"] = json!("0.9");
        plain["loads"][0]["type"] = json!("udl");
        analyze_json(&plain.to_string()).expect("plain")
    };
    for version in ["0.2", "0.9", "0.10"] {
        let out = analyze_json(&with_version(doc.clone(), version).to_string()).expect(version);
        assert_eq!(out, reference, "{version}");
    }
    // The nested `target.piezometric`: null is absent too (and the shift needs the default line).
    let mut prob = wet();
    prob["analysis"]["probabilistic"] = json!({
        "variables": [{"id": "napa", "target": {"water": "piezometric_shift", "piezometric": null},
                       "dist": "uniform", "min": -1.0, "max": 1.0}],
        "reliability": {"method": "taylor"}
    });
    analyze_json(&with_version(prob, "0.9").to_string()).expect("null target.piezometric in 0.9");
}

// ------------------------------------------------------------------------------------------- strict reading (E19a.10)

#[test]
fn f10_1_new_objects_are_read_from_a_map_only() {
    // Each new object as an array (positional) or `[]`, in a document of version 0.10.
    for (path, bad) in [
        ("piezometrics", json!([["colgada", [[20, 22], [70, 28]]]])),
        ("piezometrics", json!([[]])),
        ("pore_grids", json!([[]])),
        (
            "pore_grids",
            json!([["g1", "total_head", [[0, 0, 1], [1, 0, 1], [0, 1, 1]], "tin"]]),
        ),
    ] {
        let mut doc = two_units();
        doc["water"][path] = bad;
        expect_schema_error(&with_version(doc, "0.10"), "un objeto de water.");
    }
    // The lists themselves must be lists.
    let mut doc = two_units();
    doc["water"]["piezometrics"] = json!({"id": "x", "line": [[0, 0], [1, 1]]});
    assert!(reject(&with_version(doc, "0.10")).contains("el documento no coincide con el esquema"));
}

#[test]
fn f10_1_new_objects_deny_unknown_fields() {
    let mut line = own_line();
    line["extra"] = json!(1);
    let mut doc = two_units();
    doc["water"]["piezometrics"] = json!([line]);
    expect_schema_error(&with_version(doc, "0.10"), "unknown field `extra`");
    let mut g = grid("g1");
    g["extra"] = json!(1);
    let mut doc = two_units();
    doc["water"]["pore_grids"] = json!([g]);
    expect_schema_error(&with_version(doc, "0.10"), "unknown field `extra`");
    // `excess_pore_pressure` exists on `udl` only: another load rejects it as an unknown field.
    let mut doc = wet();
    doc["loads"] = json!([{"type": "line", "x": 52.0, "p": 20.0, "excess_pore_pressure": true}]);
    expect_schema_error(
        &with_version(doc, "0.10"),
        "unknown field `excess_pore_pressure`",
    );
}

#[test]
fn f10_3_hu_is_a_number_or_auto_and_nothing_else() {
    for ok in [json!(0.5), json!(1), json!(0), json!("auto")] {
        let mut doc = wet();
        doc["materials"][0]["hu"] = ok.clone();
        let model: Model = serde_json::from_value(with_version(doc, "0.10")).expect("hu is read");
        let hu = model.materials[0].hu.expect("hu");
        assert_eq!(
            hu,
            match ok.as_str() {
                Some(_) => HuSpec::Auto,
                None => HuSpec::Value(ok.as_f64().unwrap()),
            }
        );
        // It round-trips: a number as a number, the word as the word.
        assert_eq!(
            serde_json::to_value(&model.materials[0]).unwrap()["hu"],
            ok.as_f64().map_or(ok.clone(), |n| json!(n))
        );
    }
    for bad in [
        json!("otro"),
        json!(true),
        json!([0.5]),
        json!({"v": 1}),
        json!("AUTO"),
    ] {
        let mut doc = wet();
        doc["materials"][0]["hu"] = bad;
        expect_schema_error(
            &with_version(doc, "0.10"),
            "hu: un número en [0, 1] o \"auto\"",
        );
    }
}

#[test]
fn f10_1_the_types_round_trip_and_leave_out_what_is_absent() {
    let mut doc = two_units();
    doc["version"] = json!("0.10");
    doc["water"]["piezometrics"] = json!([own_line()]);
    doc["water"]["pore_grids"] = json!([grid("g1"), {"id": "g2", "quantity": "pore_pressure", "interpolation": "tps",
                                                        "outside": "extrapolate", "points": [[0, 0, 1], [1, 0, 2], [0, 1, 3]]}]);
    doc["materials"][0].as_object_mut().unwrap().extend(
        json!({"piezometric": "colgada", "hu": "auto", "bbar": 0.4, "bbar_fill": true})
            .as_object()
            .unwrap()
            .clone(),
    );
    doc["materials"][1]["pore_grid"] = json!("g1");
    doc["loads"] =
        json!([{"type": "udl", "x1": 52.0, "x2": 62.0, "q": 20.0, "excess_pore_pressure": true}]);
    let model: Model = serde_json::from_value(doc.clone()).expect("a v0.10 model");
    let water = model.water.as_ref().expect("water");
    assert_eq!(
        water.piezometrics.as_deref(),
        Some(
            &[PiezometricSpec {
                id: "colgada".into(),
                line: vec![[20.0, 22.0], [45.0, 26.0], [70.0, 28.0]]
            }][..]
        )
    );
    let g2: &PoreGridSpec = &water.pore_grids.as_ref().unwrap()[1];
    assert_eq!(
        (g2.quantity, g2.interpolation, g2.outside(), g2.points.len()),
        (
            PoreQuantity::PorePressure,
            PoreInterpolation::Tps,
            PoreOutside::Extrapolate,
            3
        )
    );
    // `outside` absent is `error`, and it is not written back.
    let g1 = &water.pore_grids.as_ref().unwrap()[0];
    assert_eq!((g1.outside(), g1.outside), (PoreOutside::Error, None));
    assert_eq!(model.materials[0].bbar(), 0.4);
    assert!(model.materials[0].bbar_fill());
    assert_eq!(model.materials[1].hu(), HuSpec::Value(1.0));
    assert_eq!(model.materials[1].bbar(), 0.0);
    // The round trip keeps every field (a number for the numbers) and the serialization of the absent ones is empty.
    let back = serde_json::to_value(&model).unwrap();
    assert_eq!(
        floats(&back["water"]["piezometrics"]),
        floats(&doc["water"]["piezometrics"])
    );
    assert_eq!(
        floats(&back["water"]["pore_grids"][0]),
        floats(&doc["water"]["pore_grids"][0])
    );
    assert!(back["water"]["pore_grids"][0].get("outside").is_none());
    assert_eq!(back["materials"][0]["hu"], json!("auto"));
    assert_eq!(back["loads"][0]["excess_pore_pressure"], json!(true));
    let plain: Model = serde_json::from_value(with_version(wet(), "0.10")).unwrap();
    let text = serde_json::to_string(&plain).unwrap();
    for name in [
        "piezometrics",
        "pore_grids",
        "\"piezometric\"",
        "pore_grid",
        "\"hu\"",
        "bbar",
        "excess_pore_pressure",
    ] {
        assert!(!text.contains(name), "{name} in {text}");
    }
}

// ------------------------------------------------------------------------------------------------- F10.2 sources of u

/// `two_units()` in version 0.10 with the edit of `f` applied.
fn v10(f: impl FnOnce(&mut Value)) -> Value {
    let mut doc = with_version(two_units(), "0.10");
    f(&mut doc);
    doc
}

#[test]
fn f10_2_one_source_per_material() {
    let with_line = |m: &mut Value| m["water"]["piezometrics"] = json!([own_line()]);
    let with_grid = |m: &mut Value| m["water"]["pore_grids"] = json!([grid("g1")]);
    expect_message(
        &v10(|m| {
            with_line(m);
            m["materials"][1]["piezometric"] = json!("colgada");
            m["materials"][1]["ru"] = json!(0.2);
        }),
        "el material 'rock' tiene piezometric y ru: un material usa una sola fuente de presión",
    );
    expect_message(
        &v10(|m| {
            with_grid(m);
            m["materials"][1]["pore_grid"] = json!("g1");
            m["materials"][1]["ru"] = json!(0.2);
        }),
        "el material 'rock' tiene pore_grid y ru: un material usa una sola fuente de presión",
    );
    expect_message(
        &v10(|m| {
            with_line(m);
            with_grid(m);
            m["materials"][1]["pore_grid"] = json!("g1");
            m["materials"][1]["piezometric"] = json!("colgada");
        }),
        "el material 'rock' tiene pore_grid y piezometric: un material usa una sola fuente de presión",
    );
    // `dry` is a `piezometric` too: it is not combined with `ru`.
    expect_message(
        &v10(|m| {
            m["materials"][1]["piezometric"] = json!("dry");
            m["materials"][1]["ru"] = json!(0.2);
        }),
        "el material 'rock' tiene piezometric y ru: un material usa una sola fuente de presión",
    );
}

#[test]
fn f10_2_ids_exist_and_are_not_repeated_or_reserved() {
    expect_message(
        &v10(|m| m["materials"][1]["piezometric"] = json!("nube")),
        "el material 'rock' usa la piezométrica 'nube', que no existe en water.piezometrics",
    );
    expect_message(
        &v10(|m| m["materials"][1]["pore_grid"] = json!("nube")),
        "el material 'rock' usa la grilla 'nube', que no existe en water.pore_grids",
    );
    expect_message(
        &v10(|m| m["water"]["piezometrics"] = json!([own_line(), own_line()])),
        "el id de piezométrica 'colgada' está repetido",
    );
    expect_message(
        &v10(|m| m["water"]["pore_grids"] = json!([grid("g1"), grid("g1")])),
        "el id de grilla 'g1' está repetido",
    );
    expect_message(
        &v10(|m| m["water"]["piezometrics"] = json!([{"id": "dry", "line": [[20, 22], [70, 28]]}])),
        "el id de la piezométrica 0 no puede ser \"dry\": es la palabra reservada de «sin presión»",
    );
    expect_message(
        &v10(|m| m["water"]["piezometrics"] = json!([{"id": "", "line": [[20, 22], [70, 28]]}])),
        "el id de la piezométrica 0 está vacío",
    );
    expect_message(
        &v10(|m| {
            m["water"]["pore_grids"] = json!([{"id": "", "quantity": "pore_pressure", "interpolation": "tin",
                                                    "points": [[0, 0, 1], [1, 0, 1], [0, 1, 1]]}])
        }),
        "el id de la grilla 0 está vacío",
    );
    // `dry` is valid as the value of a material without being declared.
    let mut doc = v10(|m| m["materials"][1]["piezometric"] = json!("dry"));
    doc["water"]["piezometrics"] = Value::Null;
    let model: Model = serde_json::from_value(doc).unwrap();
    assert_eq!(model.materials[1].piezometric.as_deref(), Some("dry"));
}

#[test]
fn f10_2_each_line_has_the_rules_of_the_default_line() {
    expect_message(
        &v10(|m| m["water"]["piezometrics"] = json!([{"id": "a", "line": [[20, 22]]}])),
        "la piezométrica 'a' necesita al menos 2 puntos",
    );
    expect_message(
        &v10(|m| {
            m["water"]["piezometrics"] =
                json!([{"id": "a", "line": [[20, 22], [20, 25], [70, 28]]}])
        }),
        "la piezométrica 'a' debe tener x estrictamente creciente",
    );
    expect_message(
        &v10(|m| m["water"]["piezometrics"] = json!([{"id": "a", "line": [[40, 22], [30, 25]]}])),
        "la piezométrica 'a' debe tener x estrictamente creciente",
    );
}

// ------------------------------------------------------------------------------------------------------------ F10.3 Hu

#[test]
fn f10_3_hu_is_in_zero_one_and_only_with_a_line() {
    for bad in [json!(-0.1), json!(1.5), json!(7)] {
        let text = bad.to_string();
        expect_message(
            &v10(|m| m["materials"][0]["hu"] = bad),
            &format!("el hu del material 'soil' debe estar en [0, 1] o ser \"auto\", no {text}"),
        );
    }
    expect_message(
        &v10(|m| {
            m["materials"][0]["ru"] = json!(0.2);
            m["materials"][0]["hu"] = json!(0.5);
        }),
        "el material 'soil' tiene hu y ru: hu solo se usa con una línea piezométrica",
    );
    expect_message(
        &v10(|m| {
            m["water"]["pore_grids"] = json!([grid("g1")]);
            m["materials"][0]["pore_grid"] = json!("g1");
            m["materials"][0]["hu"] = json!("auto");
        }),
        "el material 'soil' tiene hu y pore_grid: hu solo se usa con una línea piezométrica",
    );
    expect_message(
        &v10(|m| {
            m["materials"][0]["piezometric"] = json!("dry");
            m["materials"][0]["hu"] = json!(0.5);
        }),
        "el material 'soil' tiene hu y piezometric \"dry\": hu solo se usa con una línea piezométrica",
    );
    // Without a line at all: no default line and no line of its own.
    expect_message(
        &v10(|m| {
            m["water"]
                .as_object_mut()
                .unwrap()
                .remove("piezometric_line");
            m["materials"][0]["hu"] = json!(0.5);
        }),
        "el material 'soil' tiene hu pero no tiene línea piezométrica (ni propia ni water.piezometric_line)",
    );
    // An undrained material has no water parameters (Slide2).
    let undrained = |m: &mut Value, extra: (&str, Value)| {
        m["materials"][0] = json!({"id": "soil", "name": "Soil", "model": "undrained", "unit_weight": 20.0,
                                   "undrained_strength": 30.0});
        m["materials"][0][extra.0] = extra.1;
    };
    expect_message(
        &v10(|m| undrained(m, ("hu", json!(0.5)))),
        "el material 'soil' es undrained y no admite hu (sus parámetros de agua no se usan)",
    );
}

// ----------------------------------------------------------------------------------------------------------- F10.4 grid

#[test]
fn f10_4_the_points_of_a_grid() {
    let grid_with = |points: Value, interpolation: &str, outside: Option<&str>| {
        let mut g = json!({"id": "g1", "quantity": "total_head", "interpolation": interpolation, "points": points});
        if let Some(o) = outside {
            g["outside"] = json!(o);
        }
        v10(|m| m["water"]["pore_grids"] = json!([g]))
    };
    expect_message(
        &grid_with(json!([[0, 0, 1], [1, 0, 1]]), "tin", None),
        "la grilla 'g1' necesita al menos 3 puntos no colineales, no 2",
    );
    expect_message(
        &grid_with(
            json!([[0, 0, 1], [1, 0, 1], [0, 0, 5], [0, 1, 1]]),
            "tin",
            None,
        ),
        "la grilla 'g1' tiene dos puntos con el mismo (x, y): (0, 0)",
    );
    expect_message(
        &grid_with(
            json!([[0, 0, 1], [1, 1, 1], [2, 2, 3], [3, 3, 4]]),
            "tin",
            None,
        ),
        "la grilla 'g1' tiene todos sus puntos sobre una recta: necesita al menos 3 no colineales",
    );
    // `extrapolate` only with `tps`.
    expect_message(
        &grid_with(
            json!([[0, 0, 1], [1, 0, 1], [0, 1, 1]]),
            "tin",
            Some("extrapolate"),
        ),
        "la grilla 'g1': TIN no extrapola: usa tps o agrega puntos en el borde",
    );
    // At most 2000 points with `tps`; `tin` has no such limit.
    let many: Vec<Value> = (0..2001)
        .map(|k| json!([k as f64, (k * k % 97) as f64, 1.0]))
        .collect();
    expect_message(
        &grid_with(json!(many.clone()), "tps", None),
        "la grilla 'g1' tiene 2001 puntos y tps admite hasta 2000: usa tin o reduce los puntos",
    );
    let doc = grid_with(json!(many), "tin", None);
    let model: Model = serde_json::from_value(doc).unwrap();
    assert_eq!(
        model.water.unwrap().pore_grids.unwrap()[0].points.len(),
        2001
    );
}

// ----------------------------------------------------------------------------------------------------------- F10.5 B̄

#[test]
fn f10_5_bbar_is_in_zero_one_and_not_in_an_undrained_material() {
    for bad in [json!(-0.2), json!(1.2)] {
        let text = bad.to_string();
        expect_message(
            &v10(|m| m["materials"][0]["bbar"] = bad),
            &format!("el bbar del material 'soil' debe estar en [0, 1], no {text}"),
        );
    }
    expect_message(
        &v10(|m| {
            m["materials"][0] = json!({"id": "soil", "name": "Soil", "model": "undrained", "unit_weight": 20.0,
                                       "undrained_strength": 30.0, "bbar": 0.5});
        }),
        "el material 'soil' es undrained y no admite bbar (sus parámetros de agua no se usan)",
    );
}

// ------------------------------------------------------------------------------------------------------------- F10.9 M2

#[test]
fn f10_9_the_shift_of_a_named_line() {
    let target = |extra: Value| {
        let mut doc = v10(|m| m["water"]["piezometrics"] = json!([own_line()]));
        let mut t = json!({"water": "piezometric_shift"});
        t.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        doc["analysis"]["probabilistic"] = json!({
            "variables": [{"id": "napa", "target": t, "dist": "uniform", "min": -1.0, "max": 1.0}],
            "reliability": {"method": "taylor"}
        });
        doc
    };
    expect_message(
        &target(json!({"piezometric": "nube"})),
        "la variable 'napa': la piezométrica 'nube' no existe en water.piezometrics",
    );
    // `piezometric` is for the water target only.
    let mut doc = v10(|m| m["water"]["piezometrics"] = json!([own_line()]));
    doc["analysis"]["probabilistic"] = json!({
        "variables": [{"id": "c", "target": {"material": "soil", "param": "cohesion", "piezometric": "colgada"},
                       "dist": "normal", "sd": 1.0, "source": "x"}],
        "reliability": {"method": "taylor"}
    });
    expect_message(
        &doc,
        "la variable 'c': target.piezometric solo se admite con target.water",
    );
    // Two variables on the same line are the same field; one on the default line and one on a named one are not.
    let mut doc = target(json!({"piezometric": "colgada"}));
    doc["analysis"]["probabilistic"]["variables"]
        .as_array_mut()
        .unwrap()
        .push(json!({
        "id": "napa2", "target": {"water": "piezometric_shift", "piezometric": "colgada"},
        "dist": "uniform", "min": -1.0, "max": 1.0}));
    expect_message(
        &doc,
        "las variables 'napa' y 'napa2' apuntan al mismo campo",
    );
    // `hu`, `bbar` and the grids are not random variables.
    for param in ["hu", "bbar"] {
        let mut doc = v10(|_| {});
        doc["analysis"]["probabilistic"] = json!({
            "variables": [{"id": "v", "target": {"material": "soil", "param": param}, "dist": "normal", "sd": 0.1, "source": "x"}],
            "reliability": {"method": "taylor"}
        });
        let msg = reject(&doc);
        assert!(
            msg.contains(&format!(
                "el parámetro '{param}' de la variable 'v' no admite variables aleatorias"
            )),
            "{msg}"
        );
    }
}

// ---------------------------------------------------------------------------------------------------- F10.1 neutrality

/// Bytes of the report of a document.
fn output(doc: &Value) -> String {
    analyze_json(&doc.to_string()).unwrap_or_else(|e| panic!("{e}\n{doc}"))
}

#[test]
fn f10_1_neutral_values_are_bit_for_bit_the_absence() {
    let reference = output(&two_units());
    let neutral: Vec<(&str, Mutation)> = vec![
        ("hu: 1", Box::new(|m| m["materials"][0]["hu"] = json!(1))),
        (
            "hu: 1.0 on every material",
            Box::new(|m| {
                m["materials"][0]["hu"] = json!(1.0);
                m["materials"][1]["hu"] = json!(1.0);
            }),
        ),
        (
            "bbar: 0",
            Box::new(|m| m["materials"][0]["bbar"] = json!(0)),
        ),
        (
            "bbar_fill without bbar",
            Box::new(|m| m["materials"][1]["bbar_fill"] = json!(true)),
        ),
        (
            "bbar_fill and a marked udl without bbar",
            Box::new(|m| {
                m["materials"][1]["bbar_fill"] = json!(true);
                m["loads"] = json!([{"type": "udl", "x1": 52.0, "x2": 62.0, "q": 0.0, "excess_pore_pressure": true}]);
            }),
        ),
        (
            "excess_pore_pressure: false",
            Box::new(|m| {
                m["loads"] = json!([{"type": "udl", "x1": 52.0, "x2": 62.0, "q": 0.0, "excess_pore_pressure": false}]);
            }),
        ),
        (
            "a line equal to the default one",
            Box::new(|m| {
                m["water"]["piezometrics"] =
                    json!([{"id": "igual", "line": [[20, 23], [30, 23.5], [50, 29], [70, 30]]}]);
                m["materials"][1]["piezometric"] = json!("igual");
            }),
        ),
        (
            "a grid that nobody uses",
            Box::new(|m| m["water"]["pore_grids"] = json!([grid("g1")])),
        ),
    ];
    for (name, edit) in neutral {
        let mut doc = two_units();
        edit(&mut doc);
        // The loads of the `excess` cases need the load fields of v0.2.
        assert_eq!(
            output(&with_version(doc.clone(), "0.10")),
            {
                let mut base = two_units();
                if let Some(l) = doc.get("loads") {
                    let mut loads = l.clone();
                    if let Some(arr) = loads.as_array_mut() {
                        for item in arr {
                            item.as_object_mut().unwrap().remove("excess_pore_pressure");
                        }
                    }
                    base["loads"] = loads;
                }
                output(&with_version(base, "0.10"))
            },
            "{name}"
        );
    }
    // The same document of the reference in 0.9 and in 0.10.
    assert_eq!(output(&with_version(two_units(), "0.10")), reference);
}

#[test]
fn f10_1_the_report_has_no_pore_excess_without_bbar() {
    let out = output(&with_version(two_units(), "0.10"));
    assert!(!out.contains("pore_excess"));
    // A slice with an excess writes it right after `y_centroid`, and a slice without it leaves it out.
    let report =
        analyze(&serde_json::from_value::<Model>(with_version(two_units(), "0.10")).unwrap())
            .unwrap();
    let mut slice = report.results[0].slices[3];
    assert_eq!(slice.pore_excess, 0.0);
    let plain = serde_json::to_string(&slice).unwrap();
    assert!(!plain.contains("pore_excess"));
    slice.pore_excess = 1.5;
    let with = serde_json::to_string(&slice).unwrap();
    let (yc, pe) = (
        with.find("\"y_centroid\"").unwrap(),
        with.find("\"pore_excess\"").unwrap(),
    );
    assert!(yc < pe && with.contains("\"pore_excess\":1.5"), "{with}");
}

// ------------------------------------------------------------------------------------------------------ the stubs of wave 1

#[test]
fn the_stubs_are_reached_only_with_their_field() {
    // Without fields, or with neutral ones, the analysis returns.
    assert_eq!(stub_of(&with_version(two_units(), "0.10")), None);
    // The wave 1a (lines by material, `dry`, `Hu` and the lines of the water) landed: no stub, the analysis returns.
    let named = |m: &mut Value| {
        m["water"]["piezometrics"] = json!([own_line()]);
        m["materials"][1]["piezometric"] = json!("colgada");
    };
    let landed: Vec<(&str, Mutation)> = vec![
        ("a named line", Box::new(named)),
        (
            "dry",
            Box::new(|m| m["materials"][0]["piezometric"] = json!("dry")),
        ),
        ("hu 0.5", Box::new(|m| m["materials"][0]["hu"] = json!(0.5))),
        (
            "hu auto",
            Box::new(|m| m["materials"][0]["hu"] = json!("auto")),
        ),
    ];
    for (name, edit) in landed {
        let mut doc = with_version(two_units(), "0.10");
        edit(&mut doc);
        assert_eq!(stub_of(&doc), None, "{name} is analyzed since AG-W1a");
        assert!(
            analyze_json(&doc.to_string()).is_ok(),
            "{name} must be analyzed, not rejected"
        );
    }
    let cases: Vec<(&str, &str, Mutation)> = vec![
        (
            "bbar with fill",
            "AG-W1b",
            Box::new(|m| {
                m["materials"][0]["bbar"] = json!(0.5);
                m["materials"][1]["bbar_fill"] = json!(true);
            }),
        ),
        (
            "bbar with a marked udl",
            "AG-W1b",
            Box::new(|m| {
                m["materials"][0]["bbar"] = json!(0.5);
                m["loads"] = json!([{"type": "udl", "x1": 52.0, "x2": 62.0, "q": 20.0, "excess_pore_pressure": true}]);
            }),
        ),
    ];
    for (name, wave, edit) in cases {
        let mut doc = with_version(two_units(), "0.10");
        edit(&mut doc);
        let stub = stub_of(&doc).unwrap_or_else(|| panic!("{name} must reach a stub"));
        assert!(
            stub.contains(&format!("not yet implemented: {wave}")),
            "{name}: expected {wave}, got {stub:?}"
        );
    }
    // AG-W1b-g: the query of a pressure grid landed (F10.4): no stub. The analysis returns, with a report or with an error
    // (the base of the surface may be outside this grid), but it does not panic.
    let mut doc = with_version(two_units(), "0.10");
    doc["water"]["pore_grids"] = json!([grid("g1")]);
    doc["materials"][0]["pore_grid"] = json!("g1");
    assert_eq!(stub_of(&doc), None, "a grid is analyzed since AG-W1b-g");
}
