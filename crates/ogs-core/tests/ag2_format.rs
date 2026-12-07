//! AG2-0 (contract `briefs/10_CONTRATOS_AG.md`, E20b §1 and §7, F10.1): the rapid drawdown of format v0.10, its types, its
//! version gate, the rules of the document, the strict reading of the new objects, the output and the physics of wave 2.
//!
//! - E20b §1: `analysis.rapid_drawdown` (`method` and `piezometric_line_before`, both required) and `materials[i].drawdown`
//!   (`c_r`, `phi_r`), both needing `"version": "0.10"` (F10.1), with `null` counting as absent;
//! - the rules of §1 and the decisions of the coordinator («one source of `u`», «the method decides which field is read»,
//!   «in every `x`», the methods, the incompatibles): one test per rule, with the text of the error;
//! - E19a.10 (inherited): every new object is read from a JSON object only (`[]` and a positional array are rejected);
//! - E20b §7: the output types serialize with the fields of the contract, and a document without `rapid_drawdown` has
//!   none of them in its report;
//! - the physics of wave 2 (AG-W2): the pure functions of the envelope give the figures of example G-5, and the
//!   orchestration per surface runs from a fixed surface and from the search, only with `analysis.rapid_drawdown`;
//! - the decision «in every `x`» holds inside the model only (the coordinator's answer to AG2-0).
//!
//! The rows of acceptance are in `ag_filas.rs` (`ag2_filas_*`) and the unit cases in `ag2_unidades.rs`.

use ogs_core::analyze_json;
use ogs_core::drawdown;
use ogs_core::loads;
use ogs_core::methods::SolveStatus;
use ogs_core::model::{DrawdownEnvelope, Model, RapidDrawdown, RapidDrawdownMethod};
use ogs_core::report::{RapidDrawdownReport, RapidDrawdownStage};
use ogs_core::slicer::SliceDrawdown;
use serde_json::{Value, json};
use std::panic::{AssertUnwindSafe, catch_unwind};

/// The USACE embankment of example G-5 (EM 1110-2-1902, appendix G) with the pool **after** the drawdown (El. 24) and a
/// fixed circle: a valid v0.9 document without any field of AG-1 or AG-2, fast to analyze.
fn dam() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.9", "units": "imperial",
        "meta": {"id": "usace_g5", "title": "USACE G-5, línea de después"},
        "materials": [{"id": "dam", "name": "Dam", "model": "mohr_coulomb",
                       "unit_weight": 135.0, "cohesion": 0.0, "friction_angle": 30.0}],
        "regions": [{"material": "dam", "polygon": [[0, -20], [0, 0], [222, 74], [312, 110], [380, 110], [380, -20]]}],
        "water": {"unit_weight": 62.4, "piezometric_line": [[0, 24], [380, 24]]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": 12, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 169.5, "yc": 210.0, "r": 210.0}}
    })
}

/// The line **before** the drawdown (El. 103).
fn before() -> Value {
    json!([[0, 103], [380, 103]])
}

/// The envelope R of the example (`c_r = 1200 psf`, `phi_r = 16°`).
fn envelope() -> Value {
    json!({"c_r": 1200.0, "phi_r": 16.0})
}

fn with_version(mut doc: Value, version: &str) -> Value {
    doc["version"] = json!(version);
    doc
}

/// `dam()` with the drawdown of the example: `duncan_3_stage`, the line of before, the envelope R, and version 0.10.
fn drawdown_doc() -> Value {
    let mut doc = with_version(dam(), "0.10");
    doc["analysis"]["rapid_drawdown"] =
        json!({"method": "duncan_3_stage", "piezometric_line_before": before()});
    doc["materials"][0]["drawdown"] = envelope();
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

/// Every number as a float, so that `24` and `24.0` of a document compare equal.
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

// -------------------------------------------------------------------------------------------------------------- the types

#[test]
fn e20b_the_types_round_trip_and_leave_out_what_is_absent() {
    let doc = drawdown_doc();
    let model: Model =
        serde_json::from_value(doc.clone()).expect("a v0.10 model with the drawdown");
    assert_eq!(
        model.analysis.rapid_drawdown,
        Some(RapidDrawdown {
            method: RapidDrawdownMethod::Duncan3Stage,
            piezometric_line_before: vec![[0.0, 103.0], [380.0, 103.0]],
        })
    );
    assert_eq!(
        model.materials[0].drawdown,
        Some(DrawdownEnvelope {
            c_r: 1200.0,
            phi_r: 16.0,
        })
    );
    // The three methods round-trip with their snake_case names.
    for (name, method) in [
        ("duncan_3_stage", RapidDrawdownMethod::Duncan3Stage),
        ("usace_2_stage", RapidDrawdownMethod::Usace2Stage),
        ("bbar", RapidDrawdownMethod::Bbar),
    ] {
        let mut d = drawdown_doc();
        d["analysis"]["rapid_drawdown"]["method"] = json!(name);
        let m: Model = serde_json::from_value(d.clone()).expect(name);
        assert_eq!(m.analysis.rapid_drawdown.unwrap().method, method, "{name}");
        assert_eq!(serde_json::to_value(method).unwrap(), json!(name), "{name}");
    }
    // Which method reads which field (E20b §1, the decision of the coordinator).
    assert!(RapidDrawdownMethod::Duncan3Stage.uses_drawdown_envelope());
    assert!(RapidDrawdownMethod::Usace2Stage.uses_drawdown_envelope());
    assert!(!RapidDrawdownMethod::Bbar.uses_drawdown_envelope());
    // The round trip keeps every field, and the absent ones are not written.
    let back = serde_json::to_value(&model).unwrap();
    assert_eq!(
        floats(&back["analysis"]["rapid_drawdown"]),
        floats(&doc["analysis"]["rapid_drawdown"])
    );
    assert_eq!(
        floats(&back["materials"][0]["drawdown"]),
        floats(&doc["materials"][0]["drawdown"])
    );
    assert_eq!(
        back["analysis"]["rapid_drawdown"]["method"],
        json!("duncan_3_stage")
    );
    let plain: Model = serde_json::from_value(with_version(dam(), "0.10")).unwrap();
    let text = serde_json::to_string(&plain).unwrap();
    for name in ["rapid_drawdown", "\"drawdown\"", "piezometric_line_before"] {
        assert!(!text.contains(name), "{name} in {text}");
    }
}

#[test]
fn e20b_new_objects_are_read_from_a_map_only() {
    // `analysis.rapid_drawdown` as `[]` or as a positional array, in a document of version 0.10.
    for bad in [
        json!([]),
        json!([["duncan_3_stage"], [[0, 103], [380, 103]]]),
        json!([{"method": "duncan_3_stage"}]),
    ] {
        let mut doc = drawdown_doc();
        doc["analysis"]["rapid_drawdown"] = bad;
        expect_schema_error(
            &doc,
            "un objeto analysis.rapid_drawdown con method y piezometric_line_before",
        );
    }
    // `materials[i].drawdown` as `[]` or as a positional pair.
    for bad in [json!([]), json!([1200.0, 16.0])] {
        let mut doc = drawdown_doc();
        doc["materials"][0]["drawdown"] = bad;
        expect_schema_error(&doc, "un objeto materials[i].drawdown con c_r y phi_r");
    }
}

#[test]
fn e20b_new_objects_deny_unknown_fields() {
    let mut doc = drawdown_doc();
    doc["analysis"]["rapid_drawdown"]["extra"] = json!(1);
    expect_schema_error(&doc, "unknown field `extra`");
    let mut doc = drawdown_doc();
    doc["materials"][0]["drawdown"]["extra"] = json!(1);
    expect_schema_error(&doc, "unknown field `extra`");
    // The field `drawdown` itself is only known to `materials`, nowhere else; and `rapid_drawdown` only to `analysis`.
    let mut doc = with_version(dam(), "0.10");
    doc["water"]["drawdown"] = envelope();
    expect_schema_error(&doc, "unknown field `drawdown`");
}

#[test]
fn e20b_both_fields_of_each_object_are_required() {
    let mut doc = drawdown_doc();
    doc["analysis"]["rapid_drawdown"]
        .as_object_mut()
        .unwrap()
        .remove("method");
    expect_schema_error(&doc, "analysis.rapid_drawdown.method es obligatorio");
    let mut doc = drawdown_doc();
    doc["analysis"]["rapid_drawdown"]
        .as_object_mut()
        .unwrap()
        .remove("piezometric_line_before");
    expect_schema_error(
        &doc,
        "analysis.rapid_drawdown.piezometric_line_before es obligatorio",
    );
    let mut doc = drawdown_doc();
    doc["materials"][0]["drawdown"]
        .as_object_mut()
        .unwrap()
        .remove("c_r");
    expect_schema_error(&doc, "drawdown.c_r es obligatorio");
    let mut doc = drawdown_doc();
    doc["materials"][0]["drawdown"]
        .as_object_mut()
        .unwrap()
        .remove("phi_r");
    expect_schema_error(&doc, "drawdown.phi_r es obligatorio");
    // An empty object names its first field.
    let mut doc = drawdown_doc();
    doc["analysis"]["rapid_drawdown"] = json!({});
    expect_schema_error(&doc, "analysis.rapid_drawdown.method es obligatorio");
    let mut doc = drawdown_doc();
    doc["materials"][0]["drawdown"] = json!({});
    expect_schema_error(&doc, "drawdown.c_r es obligatorio");
}

#[test]
fn e20b_the_output_types_serialize_with_the_fields_of_the_contract() {
    let stage = RapidDrawdownStage {
        stage: 1,
        fos: Some(2.2237),
        status: SolveStatus::Converged,
        iterations: 4,
    };
    assert_eq!(
        serde_json::to_value(stage).unwrap(),
        json!({"stage": 1, "fos": 2.2237, "status": "converged", "iterations": 4})
    );
    let failed = RapidDrawdownStage {
        stage: 2,
        fos: None,
        status: SolveStatus::NotConverged,
        iterations: 500,
    };
    assert_eq!(
        serde_json::to_value(failed).unwrap()["fos"],
        Value::Null,
        "a factor that is not finite is null"
    );
    let report = RapidDrawdownReport {
        method: RapidDrawdownMethod::Duncan3Stage,
        stages: vec![stage, failed],
        fos_final: Some(1.4428),
        governing_stage: Some(3),
        drained_slices: 3,
        kc_clamped: 0,
        kc_fallback: 0,
        u_clipped: 0,
        soil_weight_before_line: true,
    };
    let value = serde_json::to_value(&report).unwrap();
    assert_eq!(
        value,
        json!({
            "method": "duncan_3_stage",
            "stages": [
                {"stage": 1, "fos": 2.2237, "status": "converged", "iterations": 4},
                {"stage": 2, "fos": null, "status": "not_converged", "iterations": 500}
            ],
            "fos_final": 1.4428, "governing_stage": 3, "drained_slices": 3, "kc_clamped": 0, "kc_fallback": 0,
            "u_clipped": 0, "soil_weight_before_line": true
        })
    );
    // The order of the keys is the one of E20b §7, the count of §6 (`u_clipped`, AG-W2) goes next, and the decision of the weight rule of E20m §6
    // (`soil_weight_before_line`) goes last.
    let text = serde_json::to_string(&report).unwrap();
    let keys = [
        "\"method\"",
        "\"stages\"",
        "\"fos_final\"",
        "\"governing_stage\"",
        "\"drained_slices\"",
        "\"kc_clamped\"",
        "\"kc_fallback\"",
        "\"u_clipped\"",
        "\"soil_weight_before_line\"",
    ];
    let positions: Vec<usize> = keys.iter().map(|k| text.find(k).expect(k)).collect();
    assert!(positions.windows(2).all(|w| w[0] < w[1]), "{text}");
    let slice = SliceDrawdown {
        sigma_c: 100.0,
        tau_c: 50.0,
        kc: Some(1.5),
        tau_ff: 1425.8,
        drained: false,
    };
    assert_eq!(
        serde_json::to_value(slice).unwrap(),
        json!({"sigma_c": 100.0, "tau_c": 50.0, "kc": 1.5, "tau_ff": 1425.8, "drained": false})
    );
    let fallback = SliceDrawdown { kc: None, ..slice };
    assert_eq!(serde_json::to_value(fallback).unwrap()["kc"], Value::Null);
}

#[test]
fn e20b_the_report_of_a_document_without_drawdown_has_none_of_the_new_fields() {
    for version in ["0.9", "0.10"] {
        let out = analyze_json(&with_version(dam(), version).to_string()).expect("analyzes");
        for name in [
            "rapid_drawdown",
            "\"drawdown\"",
            "sigma_c",
            "tau_ff",
            "kc_clamped",
        ] {
            assert!(!out.contains(name), "{name} in the report of {version}");
        }
        // The report still carries what it always did.
        let value: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(value["results"][0]["method"], json!("bishop"));
        assert!(
            value["results"][0]["slices"][0]
                .get("pore_pressure")
                .is_some()
        );
    }
}

// ---------------------------------------------------------------------------------------------------------- F10.1 the gate

/// The two fields of AG-2, each one alone in a document (the name is the one of the message of the engine).
fn ag2_field_table() -> Vec<(&'static str, Value)> {
    let envelope_only = {
        let mut doc = with_version(dam(), "0.10");
        doc["materials"][0]["drawdown"] = envelope();
        doc
    };
    let drawdown_only = {
        let mut doc = with_version(dam(), "0.10");
        doc["analysis"]["rapid_drawdown"] =
            json!({"method": "bbar", "piezometric_line_before": before()});
        doc
    };
    vec![
        ("materials[0].drawdown", envelope_only),
        ("analysis.rapid_drawdown", drawdown_only),
    ]
}

#[test]
fn e20b_the_gate_names_the_two_fields_in_their_place() {
    for (field, doc) in ag2_field_table() {
        for old in ["0.1", "0.5", "0.9"] {
            expect_message(
                &with_version(doc.clone(), old),
                &format!("{field} requiere version \"0.10\""),
            );
        }
    }
    // The gate comes before the rules of the fields: an invalid value under an old version gets the gate.
    let mut doc = drawdown_doc();
    doc["analysis"]["methods"] = json!(["janbu_simplified"]);
    doc["materials"][0]["drawdown"] = json!({"c_r": -1.0, "phi_r": 16.0});
    expect_message(
        &with_version(doc, "0.9"),
        "materials[0].drawdown requiere version \"0.10\"",
    );
    // The order of the list of F10.1: inside the material `drawdown` is the last; the loads go before the analysis and the
    // probabilistic target after it.
    let mut m = with_version(dam(), "0.9");
    m["materials"][0]["drawdown"] = envelope();
    m["materials"][0]["bbar_fill"] = json!(true);
    expect_message(&m, "materials[0].bbar_fill requiere version \"0.10\"");
    m["materials"][0]["bbar_fill"] = Value::Null;
    m["water"]["pore_grids"] = json!([]);
    expect_message(&m, "water.pore_grids requiere version \"0.10\"");
    m["water"]["pore_grids"] = Value::Null;
    m["analysis"]["rapid_drawdown"] =
        json!({"method": "bbar", "piezometric_line_before": before()});
    m["loads"] = json!([{"type": "udl", "x1": 100.0, "x2": 120.0, "q": 10.0, "excess_pore_pressure": false}]);
    // the material goes before the loads, and the loads before the analysis
    expect_message(&m, "materials[0].drawdown requiere version \"0.10\"");
    m["materials"][0]["drawdown"] = Value::Null;
    expect_message(
        &m,
        "loads[0].excess_pore_pressure requiere version \"0.10\"",
    );
    m["loads"][0]["excess_pore_pressure"] = Value::Null;
    expect_message(&m, "analysis.rapid_drawdown requiere version \"0.10\"");
    // `analysis.rapid_drawdown` speaks before the probabilistic target (the 0.9 gate of the block opens with 0.9).
    m["analysis"]["probabilistic"] = json!({
        "variables": [{"id": "napa", "target": {"water": "piezometric_shift", "piezometric": "colgada"}, "dist": "uniform", "min": -1.0, "max": 1.0}],
        "reliability": {"method": "taylor"}
    });
    m["water"]["piezometrics"] = json!([{"id": "colgada", "line": [[0, 30], [380, 30]]}]);
    expect_message(&m, "water.piezometrics requiere version \"0.10\"");
    m["water"]["piezometrics"] = Value::Null;
    expect_message(&m, "analysis.rapid_drawdown requiere version \"0.10\"");
    m["analysis"]["rapid_drawdown"] = Value::Null;
    expect_message(
        &m,
        "analysis.probabilistic.variables[0].target.piezometric requiere version \"0.10\"",
    );
}

#[test]
fn e20b_a_null_counts_as_absent_for_the_gate_and_the_rules() {
    let mut doc = with_version(dam(), "0.9");
    doc["materials"][0]["drawdown"] = Value::Null;
    doc["analysis"]["rapid_drawdown"] = Value::Null;
    let plain: Model = serde_json::from_value(with_version(dam(), "0.9")).unwrap();
    let model: Model = serde_json::from_value(doc).expect("a null is absent");
    assert_eq!(
        serde_json::to_value(&model).unwrap(),
        serde_json::to_value(&plain).unwrap()
    );
    loads::validate_document(&model).expect("no field, no rule");
}

// ---------------------------------------------------------------------------------------------------- the rules (E20b §1)

/// `drawdown_doc()` after `f`, parsed as a `Model`.
fn model_of(f: impl FnOnce(&mut Value)) -> Model {
    let mut doc = drawdown_doc();
    f(&mut doc);
    serde_json::from_value(doc).expect("the document is read")
}

fn accepts(f: impl FnOnce(&mut Value)) {
    loads::validate_document(&model_of(f)).expect("the document validates");
}

/// The document with `f` applied is rejected by `loads::validate_document` with exactly `message`.
fn rule(f: impl FnOnce(&mut Value), message: &str) {
    let model = model_of(f);
    match loads::validate_document(&model) {
        Ok(()) => panic!(
            "the document must be rejected with {message:?}: {}",
            serde_json::to_string(&model).unwrap()
        ),
        Err(e) => assert_eq!(e.to_string(), format!("InvalidModel: {message}")),
    }
}

#[test]
fn e20b_rule_1_the_line_of_before_follows_the_rules_of_the_default_line() {
    let name = "analysis.rapid_drawdown.piezometric_line_before";
    rule(
        |d| d["analysis"]["rapid_drawdown"]["piezometric_line_before"] = json!([[0, 103]]),
        &format!("{name} necesita al menos 2 puntos"),
    );
    rule(
        |d| {
            d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
                json!([[380, 103], [0, 103]])
        },
        &format!("{name} debe tener x estrictamente creciente"),
    );
    rule(
        |d| {
            d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
                json!([[0, 103], [380, 103], [380, 100]])
        },
        &format!("{name} debe tener x estrictamente creciente"),
    );
    // The same rules as the default line, with its texts: the line of after says what it always said.
    let mut doc = with_version(dam(), "0.10");
    doc["water"]["piezometric_line"] = json!([[0, 24]]);
    let model: Model = serde_json::from_value(doc).unwrap();
    loads::validate_document(&model)
        .expect("the document validates (the geometry is checked by `prepare`)");
    let err = ogs_core::prepare(&model).expect_err("prepare rejects the line");
    assert_eq!(
        err.to_string(),
        "InvalidModel: la piezométrica necesita al menos 2 puntos"
    );
}

#[test]
fn e20b_rule_2_the_line_of_after_is_required() {
    let message = "con analysis.rapid_drawdown, water.piezometric_line es obligatoria (es la línea de después del desembalse)";
    rule(|d| d["water"]["piezometric_line"] = Value::Null, message);
    rule(|d| d["water"] = Value::Null, message);
    // With the line of after, the document validates (the physics is of W2).
    accepts(|_| {});
}

#[test]
fn e20b_rule_3_the_line_of_before_stays_above_the_line_of_after_in_every_x() {
    let prefix = "analysis.rapid_drawdown.piezometric_line_before queda por debajo de water.piezometric_line en x = ";
    let suffix = ": la línea de antes debe quedar por encima o al nivel de la de después en todo x";
    // below at a vertex of the line of before
    rule(
        |d| {
            d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
                json!([[0, 103], [380, 20]])
        },
        &format!("{prefix}380 (20 < 24){suffix}"),
    );
    // below only at a vertex of the line of after
    rule(
        |d| {
            d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
                json!([[0, 30], [380, 30]]);
            d["water"]["piezometric_line"] = json!([[0, 24], [200, 40], [380, 24]]);
        },
        &format!("{prefix}200 (30 < 40){suffix}"),
    );
    // crossing lines: the first offending x of the union is named (the vertex 200 of the line of before, inside the model)
    rule(
        |d| {
            d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
                json!([[0, 100], [200, 20], [380, 100]]);
            d["water"]["piezometric_line"] = json!([[0, 0], [380, 50]]);
        },
        &format!("{prefix}200 (20 < 26.31578947368421){suffix}"),
    );
    // the left end of the model counts and is named: it is the first offending x of the union, before the vertex 0 of
    // the line of after, and it is a vertex of neither line
    let mut ends = drawdown_doc();
    ends["regions"][0]["polygon"] = json!([
        [-20, -20],
        [-20, 0],
        [222, 74],
        [312, 110],
        [380, 110],
        [380, -20]
    ]);
    ends["analysis"]["rapid_drawdown"]["piezometric_line_before"] = json!([[10, 30], [370, 30]]);
    ends["water"]["piezometric_line"] = json!([[0, 40], [20, 0], [380, 0]]);
    let model: Model = serde_json::from_value(ends).unwrap();
    assert_eq!(
        loads::validate_document(&model).unwrap_err().to_string(),
        format!("InvalidModel: {prefix}-20 (30 < 40){suffix}")
    );
    // the same lines in a model that starts at x = 0: the end is now the vertex 0 of the line of after
    let mut no_end = drawdown_doc();
    no_end["analysis"]["rapid_drawdown"]["piezometric_line_before"] = json!([[10, 30], [370, 30]]);
    no_end["water"]["piezometric_line"] = json!([[0, 40], [20, 0], [380, 0]]);
    let model: Model = serde_json::from_value(no_end).unwrap();
    assert_eq!(
        loads::validate_document(&model).unwrap_err().to_string(),
        format!("InvalidModel: {prefix}0 (30 < 40){suffix}")
    );
    // the equality is allowed, line for line, and also a line of before equal to the line of after
    accepts(|d| {
        d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
            d["water"]["piezometric_line"].clone();
    });
    accepts(|d| {
        d["analysis"]["rapid_drawdown"]["piezometric_line_before"] = json!([[0, 24], [380, 24]]);
    });
    // above everywhere, with a line of before shorter than the model (constant outside its ends)
    accepts(|d| {
        d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
            json!([[100, 103], [300, 103]]);
    });
    // touching at one point (the equality) is not a violation
    accepts(|d| {
        d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
            json!([[0, 40], [200, 24], [380, 40]]);
    });
}

#[test]
fn e20b_rule_4_drawdown_only_in_mohr_coulomb_and_in_range() {
    rule(
        |d| {
            d["materials"][0]["model"] = json!("undrained");
            d["materials"][0]["undrained_strength"] = json!(1000.0);
            d["materials"][0]["cohesion"] = Value::Null;
            d["materials"][0]["friction_angle"] = Value::Null;
        },
        "materials[0].drawdown: solo un material mohr_coulomb admite drawdown, y el material 'dam' es \"undrained\"",
    );
    rule(
        |d| d["materials"][0]["drawdown"]["c_r"] = json!(-1.0),
        "el c_r del material 'dam' debe ser >= 0, no -1",
    );
    rule(
        |d| d["materials"][0]["drawdown"]["phi_r"] = json!(90.0),
        "el phi_r del material 'dam' debe estar en [0, 90), no 90",
    );
    rule(
        |d| d["materials"][0]["drawdown"]["phi_r"] = json!(-0.5),
        "el phi_r del material 'dam' debe estar en [0, 90), no -0.5",
    );
    // the bounds are closed at 0 and open at 90 for phi_r
    accepts(|d| {
        d["materials"][0]["drawdown"] = json!({"c_r": 0.0, "phi_r": 0.0});
    });
    accepts(|d| {
        d["materials"][0]["drawdown"] = json!({"c_r": 0.0, "phi_r": 89.999});
    });
    // E20c §2: `joints` and `anisotropy` do not go with `drawdown` in the same material, by presence (also a joint
    // with a linear law), and a material without `drawdown` keeps them
    rule(
        |d| {
            d["materials"][0]["joints"] = json!([{
                "dip": 0.0, "dip_direction": "right", "a": 45.0, "b": 85.0,
                "strength": {"model": "mohr_coulomb", "cohesion": 5.0, "friction_angle": 20.0}
            }]);
        },
        "materials[0].joints no se admite en un material con drawdown (la resistencia de una etapa no se sustituye por una junta; E20c §2)",
    );
    rule(
        |d| d["materials"][0]["anisotropy"] = json!([[0.0, 1.0], [90.0, 0.8]]),
        "materials[0].anisotropy no se admite en un material con drawdown (la resistencia no drenada de una etapa no lleva el modificador; E20c §2)",
    );
    // E20c §3: a dry material has no retained water and no undrained strength: no `drawdown` on it
    rule(
        |d| d["materials"][0]["piezometric"] = json!("dry"),
        "materials[0] con piezometric \"dry\" no admite drawdown (un material seco no tiene presión de agua retenida ni resistencia no drenada; E20c §3)",
    );
    // the second material is named by its index
    rule(
        |d| {
            d["materials"].as_array_mut().unwrap().push(json!({
                "id": "toe", "name": "Toe", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 5.0, "friction_angle": 30.0,
                "drawdown": {"c_r": 10.0, "phi_r": 95.0}
            }));
        },
        "el phi_r del material 'toe' debe estar en [0, 90), no 95",
    );
    rule(
        |d| {
            d["materials"].as_array_mut().unwrap().push(json!({
                "id": "toe", "name": "Toe", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 5.0, "friction_angle": 30.0,
                "drawdown": {"c_r": 10.0, "phi_r": 10.0}, "joints": [{
                    "dip": 0.0, "dip_direction": "right", "a": 45.0, "b": 85.0,
                    "strength": {"model": "mohr_coulomb", "cohesion": 5.0, "friction_angle": 20.0}
                }]
            }));
        },
        "materials[1].joints no se admite en un material con drawdown (la resistencia de una etapa no se sustituye por una junta; E20c §2)",
    );
    accepts(|d| {
        // a material without `drawdown` keeps its joints, and another one its modifier
        let extra = json!([
            {"id": "jointed", "name": "Jointed", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 5.0,
             "friction_angle": 30.0,
             "joints": [{"dip": 0.0, "dip_direction": "right", "a": 45.0, "b": 85.0,
                         "strength": {"model": "mohr_coulomb", "cohesion": 5.0, "friction_angle": 20.0}}]},
            {"id": "modified", "name": "Modified", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 5.0,
             "friction_angle": 30.0, "anisotropy": [[0.0, 1.0], [90.0, 0.8]]}
        ]);
        d["materials"]
            .as_array_mut()
            .unwrap()
            .extend(extra.as_array().unwrap().iter().cloned());
    });
}

#[test]
fn e20b_rule_5_the_method_decides_which_field_is_read() {
    // without `analysis.rapid_drawdown`, a material with `drawdown` is an error
    let mut plain = with_version(dam(), "0.10");
    plain["materials"][0]["drawdown"] = envelope();
    let model: Model = serde_json::from_value(plain).unwrap();
    assert_eq!(
        loads::validate_document(&model).unwrap_err().to_string(),
        "InvalidModel: materials[0].drawdown exige analysis.rapid_drawdown"
    );
    // with `bbar`, `drawdown` is an error
    rule(
        |d| d["analysis"]["rapid_drawdown"]["method"] = json!("bbar"),
        "materials[0].drawdown no va con analysis.rapid_drawdown.method \"bbar\" (el método B̄ usa materials[].bbar)",
    );
    // with `duncan_3_stage` or `usace_2_stage`, `bbar` in a material is an error
    for method in ["duncan_3_stage", "usace_2_stage"] {
        rule(
            |d| {
                d["analysis"]["rapid_drawdown"]["method"] = json!(method);
                d["materials"][0]["bbar"] = json!(0.5);
            },
            &format!(
                "materials[0].bbar no va con analysis.rapid_drawdown.method \"{method}\" (la envolvente R va en materials[].drawdown)"
            ),
        );
    }
    // `bbar` with its method, and no material with `bbar`: both validate
    accepts(|d| {
        d["analysis"]["rapid_drawdown"]["method"] = json!("bbar");
        d["materials"][0]["drawdown"] = Value::Null;
        d["materials"][0]["bbar"] = json!(1.0);
    });
    accepts(|d| {
        d["analysis"]["rapid_drawdown"]["method"] = json!("usace_2_stage");
    });
    // `bbar: null` is absent
    accepts(|d| d["materials"][0]["bbar"] = Value::Null);
    // E20c §3: a dry material has no retained water: no `bbar` on it either, named after the method that reads it
    rule(
        |d| {
            d["analysis"]["rapid_drawdown"]["method"] = json!("bbar");
            d["materials"][0]["drawdown"] = Value::Null;
            d["materials"][0]["bbar"] = json!(1.0);
            d["materials"][0]["piezometric"] = json!("dry");
        },
        "con analysis.rapid_drawdown todo material toma su u de la línea por defecto: materials[0] con piezometric \"dry\" no admite bbar (un material seco no tiene presión de agua retenida; E20c §3)",
    );
}

#[test]
fn e20b_rule_6_one_source_of_u_with_a_drawdown() {
    let prefix = "con analysis.rapid_drawdown todo material toma su u de la línea por defecto";
    let line = json!([{"id": "colgada", "line": [[0, 30], [380, 30]]}]);
    rule(
        |d| {
            d["water"]["piezometrics"] = line.clone();
            d["materials"][0]["piezometric"] = json!("colgada");
        },
        &format!("{prefix}: materials[0].piezometric \"colgada\" no se admite (solo \"dry\")"),
    );
    // the grid is declared, so `pore::validate` finds its id; the material is named before the water list
    rule(
        |d| {
            d["water"]["pore_grids"] = json!([{"id": "g1", "quantity": "pore_pressure", "interpolation": "tin",
                                               "points": [[0, 0, 10], [380, 0, 10], [0, 110, 10]]}]);
            d["materials"][0]["pore_grid"] = json!("g1");
        },
        &format!("{prefix}: materials[0].pore_grid no se admite"),
    );
    rule(
        |d| d["materials"][0]["ru"] = json!(0.3),
        &format!("{prefix}: materials[0].ru no se admite"),
    );
    rule(
        |d| d["materials"][0]["hu"] = json!(0.5),
        &format!("{prefix}: materials[0].hu no se admite"),
    );
    // a `hu` of 1 is absent in the engine but is still a declared field: it is an error too
    rule(
        |d| d["materials"][0]["hu"] = json!(1),
        &format!("{prefix}: materials[0].hu no se admite"),
    );
    // `piezometric: "dry"` is allowed on a material that drains (E20b §1, E20c §3): the second material, named by its
    // index when it carries `unit_weight_sat` (AG-W1a); on the material with `drawdown` it is rejected (rule 4)
    accepts(|d| {
        d["materials"].as_array_mut().unwrap().push(json!({
            "id": "dry_toe", "name": "Dry toe", "model": "mohr_coulomb", "unit_weight": 20.0,
            "cohesion": 5.0, "friction_angle": 30.0, "piezometric": "dry"
        }));
    });
    rule(
        |d| {
            d["materials"].as_array_mut().unwrap().push(json!({
                "id": "dry_toe", "name": "Dry toe", "model": "mohr_coulomb", "unit_weight": 20.0,
                "cohesion": 5.0, "friction_angle": 30.0, "piezometric": "dry", "unit_weight_sat": 22.0
            }));
        },
        &format!(
            "{prefix}: materials[1] con piezometric \"dry\" y unit_weight_sat aún no se admite (con un desembalse el peso usa la línea de antes del descenso, E20g §1, y esa regla no está definida para un material seco con unit_weight_sat); quite unit_weight_sat"
        ),
    );
    // the water lists, when they have entries (a material that uses them is named first)
    rule(
        |d| d["water"]["piezometrics"] = line.clone(),
        &format!("{prefix}: water.piezometrics no se admite (debe estar vacío o ausente)"),
    );
    rule(
        |d| {
            d["water"]["pore_grids"] = json!([{"id": "g1", "quantity": "pore_pressure", "interpolation": "tin",
                                               "points": [[0, 0, 10], [380, 0, 10], [0, 110, 10]]}]);
        },
        &format!("{prefix}: water.pore_grids no se admite (debe estar vacío o ausente)"),
    );
    accepts(|d| {
        d["water"]["piezometrics"] = json!([]);
        d["water"]["pore_grids"] = json!([]);
    });
}

#[test]
fn e20b_rule_7_the_incompatibles() {
    rule(
        |d| d["analysis"]["seismic"] = json!({"kh": 0.1, "kv": 0.0}),
        "analysis.seismic con kh o kv distintos de 0 es incompatible con analysis.rapid_drawdown",
    );
    rule(
        |d| d["analysis"]["seismic"] = json!({"kh": 0.0, "kv": -0.2}),
        "analysis.seismic con kh o kv distintos de 0 es incompatible con analysis.rapid_drawdown",
    );
    accepts(|d| d["analysis"]["seismic"] = json!({"kh": 0.0, "kv": 0.0}));
    rule(
        |d| {
            d["reinforcements"] = json!([{"type": "nail", "id": "N1", "x1": 300.0, "y1": 104.0, "x2": 280.0, "y2": 97.0,
                                          "application": "passive", "tensile_capacity": 300.0, "direction": "axial"}]);
        },
        "reinforcements es incompatible con analysis.rapid_drawdown",
    );
    accepts(|d| d["reinforcements"] = json!([]));
    rule(
        |d| d["analysis"]["tension_crack"] = json!({"depth": "auto", "water_fill": 0.0}),
        "analysis.tension_crack es incompatible con analysis.rapid_drawdown",
    );
    accepts(|d| d["analysis"]["tension_crack"] = Value::Null);
    rule(
        |d| {
            d["analysis"]["probabilistic"] = json!({
                "variables": [{"id": "c", "target": {"material": "dam", "param": "cohesion"}, "dist": "normal", "sd": 1.0}],
                "reliability": {"method": "taylor"}
            });
        },
        "analysis.probabilistic es incompatible con analysis.rapid_drawdown",
    );
    rule(
        |d| d["materials"][0]["bbar_fill"] = json!(true),
        "materials[0].bbar_fill es incompatible con analysis.rapid_drawdown",
    );
    rule(
        |d| d["materials"][0]["bbar_fill"] = json!(false),
        "materials[0].bbar_fill es incompatible con analysis.rapid_drawdown",
    );
    accepts(|d| d["materials"][0]["bbar_fill"] = Value::Null);
    rule(
        |d| d["loads"] = json!([{"type": "udl", "id": "q", "x1": 100.0, "x2": 120.0, "q": 10.0, "excess_pore_pressure": true}]),
        "loads[0].excess_pore_pressure es incompatible con analysis.rapid_drawdown",
    );
    // a load without the flag is fine
    accepts(|d| {
        d["loads"] = json!([{"type": "udl", "id": "q", "x1": 100.0, "x2": 120.0, "q": 10.0}])
    });
    for method in ["janbu_simplified", "janbu_corrected"] {
        rule(
            |d| d["analysis"]["methods"] = json!(["bishop", method]),
            &format!(
                "analysis.methods: \"{method}\" no se admite con analysis.rapid_drawdown (solo bishop, spencer y morgenstern_price)"
            ),
        );
    }
    accepts(|d| d["analysis"]["methods"] = json!(["bishop", "spencer", "morgenstern_price"]));
}

#[test]
fn e20b_the_rules_say_the_first_error_in_the_order_of_the_contract() {
    // the line of before before the line of after, and both before the materials
    rule(
        |d| {
            d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
                json!([[0, 20], [380, 20]]);
            d["water"]["piezometric_line"] = Value::Null;
            d["materials"][0]["drawdown"]["c_r"] = json!(-1.0);
        },
        "con analysis.rapid_drawdown, water.piezometric_line es obligatoria (es la línea de después del desembalse)",
    );
    rule(
        |d| {
            d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
                json!([[0, 103], [380, 20]]);
            d["materials"][0]["drawdown"]["c_r"] = json!(-1.0);
            d["analysis"]["methods"] = json!(["janbu_simplified"]);
        },
        "analysis.rapid_drawdown.piezometric_line_before queda por debajo de water.piezometric_line en x = 380 (20 < 24): la línea de antes debe quedar por encima o al nivel de la de después en todo x",
    );
    // the materials before the methods
    rule(
        |d| {
            d["materials"][0]["drawdown"]["c_r"] = json!(-1.0);
            d["analysis"]["methods"] = json!(["janbu_simplified"]);
        },
        "el c_r del material 'dam' debe ser >= 0, no -1",
    );
    // one source of u before the incompatibles
    rule(
        |d| {
            d["materials"][0]["ru"] = json!(0.3);
            d["analysis"]["probabilistic"] =
                json!({"variables": [], "reliability": {"method": "taylor"}});
        },
        "con analysis.rapid_drawdown todo material toma su u de la línea por defecto: materials[0].ru no se admite",
    );
}

#[test]
fn e20b_a_document_without_a_drawdown_validates_as_before() {
    // None of the rules of AG-2 applies without `analysis.rapid_drawdown`: the fields of AG-1, a Janbu method, a crack,
    // a seismic coefficient and a probabilistic block keep their rules of today.
    let mut doc = with_version(dam(), "0.10");
    doc["analysis"]["methods"] = json!(["bishop", "janbu_simplified", "janbu_corrected"]);
    doc["analysis"]["seismic"] = json!({"kh": 0.1, "kv": 0.0});
    doc["analysis"]["tension_crack"] = json!({"depth": "auto", "water_fill": 0.5});
    doc["materials"][0]["bbar"] = json!(0.4);
    let model: Model = serde_json::from_value(doc).unwrap();
    loads::validate_document(&model).expect("the document validates");
    // `bbar` alone is neutral (no fill and no marked load): the document analyzes as it did before AG-2.
    analyze_json(&serde_json::to_string(&model).unwrap()).expect("it analyzes");
}

// ---------------------------------------------------------------------------------------- «in every x» inside the model only

#[test]
fn e20b_rule_3_outside_the_model_nothing_is_required() {
    let prefix = "analysis.rapid_drawdown.piezometric_line_before queda por debajo de water.piezometric_line en x = ";
    let suffix = ": la línea de antes debe quedar por encima o al nivel de la de después en todo x";
    // The model of `dam()` goes from x = 0 to x = 380. The line of before drops to 0 at x = −50 and at x = 430, below the
    // line of after (24, constant beyond its ends): the two lines cross at both sides, outside the model. Inside it the
    // line of before stays at 103, so the document validates.
    let crossing = |d: &mut Value| {
        d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
            json!([[-50, 0], [0, 103], [380, 103], [430, 0]]);
    };
    accepts(|d| crossing(d));
    // The same with a line of after whose vertices are outside the model too: only the two ends `x` are compared.
    accepts(|d| {
        crossing(d);
        d["water"]["piezometric_line"] = json!([[-50, 24], [430, 24]]);
    });
    // A vertex of the line of before inside the model is still compared: the crossing counts when it is inside.
    rule(
        |d| {
            d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
                json!([[-50, 0], [0, 103], [200, 10], [380, 103], [430, 0]]);
        },
        &format!("{prefix}200 (10 < 24){suffix}"),
    );
    // The same two lines in a model that reaches x = −60: the left end of the model is now the first offending `x` (the
    // line of before is already at 0 there), which shows that only the extent of the model decides what is outside.
    let mut wider = drawdown_doc();
    crossing(&mut wider);
    wider["regions"][0]["polygon"] = json!([
        [-60, -20],
        [-60, 0],
        [222, 74],
        [312, 110],
        [380, 110],
        [380, -20]
    ]);
    let model: Model = serde_json::from_value(wider).unwrap();
    assert_eq!(
        loads::validate_document(&model).unwrap_err().to_string(),
        format!("InvalidModel: {prefix}-60 (0 < 24){suffix}")
    );
    // And with the line of before dropping inside the model only at its last vertex, the end `x = 380` is compared.
    rule(
        |d| {
            d["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
                json!([[-50, 103], [380, 20], [430, 0]]);
        },
        &format!("{prefix}380 (20 < 24){suffix}"),
    );
}

// -------------------------------------------------------------------------------------------------- the physics (AG-W2)

/// Runs `f` with the panic hook in silence and gives the message of its panic, or `None` when it does not panic.
fn panic_message_of<T>(f: impl FnOnce() -> T) -> Option<String> {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let out = catch_unwind(AssertUnwindSafe(f));
    std::panic::set_hook(previous);
    out.err().map(|payload| {
        payload
            .downcast_ref::<String>()
            .cloned()
            .or_else(|| payload.downcast_ref::<&str>().map(|s| (*s).to_string()))
            .unwrap_or_default()
    })
}

/// The pure functions of the envelope compute (wave 2): the figures of example G-5 (EM 1110-2-1902, appendix G; psf and
/// degrees), each one within 0,1 % of the manual; the cases to 1e-12 are in `ag2_unidades.rs`.
#[test]
fn e20b_the_pure_functions_of_the_envelope_compute_the_figures_of_g5() {
    // G-5, G-6: d = 1379,1 psf and ψ = 18,24° (fig. G-5), with cos φ′.
    let kc1 = drawdown::kc1_envelope(1200.0, 16.0, 30.0);
    assert!((kc1.d - 1379.1).abs() / 1379.1 < 1e-3, "{}", kc1.d);
    assert!(
        (kc1.psi_deg - 18.24).abs() / 18.24 < 1e-3,
        "{}",
        kc1.psi_deg
    );
    assert!((kc1.tan_psi - kc1.psi_deg.to_radians().tan()).abs() < 1e-12);
    // G-9 is the envelope itself: `τ(Kc = 1) = d + σ′c·tan ψ`, with a negative `σ′c` taken as 0 (`drawdown_unidades.json`,
    // G-9, first case: 1412.0597762624784).
    assert!(
        (kc1.tau(100.0) - 1412.0597762624784).abs() < 1e-9,
        "{}",
        kc1.tau(100.0)
    );
    assert_eq!(kc1.tau(-50.0), kc1.tau(0.0));
    // G-7: Kf = (1 + sin φ′)/(1 − sin φ′) = 3 with φ′ = 30°, whatever σ′fc.
    assert!((drawdown::kf(0.0, 30.0, 100.0).unwrap() - 3.0).abs() < 1e-12);
    assert_eq!(drawdown::kf(0.0, 30.0, -50.0), drawdown::kf(0.0, 30.0, 1e6));
    // G-8: Kf = 3,5689 with c′ = 10 psf and σ′fc = 100 psf (fig. G-6); not finite when σ′fc ≤ c′·cos φ′.
    assert!((drawdown::kf(10.0, 30.0, 100.0).unwrap() - 3.5689).abs() / 3.5689 < 1e-3);
    assert!(drawdown::kf(10.0, 30.0, 8.0).is_none());
    assert!(drawdown::kf(10.0, 30.0, 10.0 * 30.0_f64.to_radians().cos()).is_none());
    // G-10: τ(Kf) = c′ + σ′c·tan φ′ = 57,735 psf; G-11: Kc = 1 when τfc = 0.
    assert!((drawdown::tau_kf(0.0, 30.0, 100.0) - 57.735026918962575).abs() < 1e-9);
    assert!((drawdown::kc(1000.0, 0.0, 30.0).unwrap() - 1.0).abs() < 1e-12);
    // G-11 is `None` when σ′3c ≤ 0: a shear above the drained strength of the plane.
    assert!(drawdown::kc(10.0, 100.0, 30.0).is_none());
    // G-12 in its extremes.
    let (t1, tkf) = (1708.648865799054, 577.3502691896257);
    assert!((drawdown::tau_ff_g12(1.0, 3.0, t1, tkf) - t1).abs() < 1e-9);
    assert!((drawdown::tau_ff_g12(3.0, 3.0, t1, tkf) - tkf).abs() < 1e-6);
    assert!((drawdown::tau_ff_g12(2.0, 3.0, t1, tkf) - 0.5 * (t1 + tkf)).abs() < 1e-9);
    // G-9 to G-12 together: with τc = 0, Kc = 1 and τff = τ(Kc = 1), without flags.
    let s = drawdown::tau_ff(100.0, 0.0, 0.0, 30.0, &kc1);
    assert!((s.tau_ff - 1412.0597762624784).abs() < 1e-9);
    assert_eq!(
        (s.kc, s.kf, s.clamped, s.fallback),
        (Some(1.0), Some(3.0), false, false)
    );
    // The fallback: τff = mín(τ₁, τ_Kf) with its flag when Kf is not finite.
    let f = drawdown::tau_ff(8.0, 0.0, 10.0, 30.0, &kc1);
    assert!(f.fallback && f.kc.is_none() && f.kf.is_none(), "{f:?}");
    assert_eq!(f.tau_ff, f.tau_kc1.min(f.tau_kf));
    // 1970 (G-18, G-19): the lower envelope, and 0 for a negative σ′c with c′ = 0.
    assert!(
        (drawdown::envelope_1970(100.0, 0.0, 30.0, 1200.0, 16.0) - 57.735026918962575).abs() < 1e-9
    );
    assert!(
        (drawdown::envelope_1970(20000.0, 0.0, 30.0, 1200.0, 16.0) - 6934.9077151761585).abs()
            < 1e-9
    );
    assert_eq!(drawdown::envelope_1970(-50.0, 0.0, 30.0, 1200.0, 16.0), 0.0);
}

/// The only result of `doc` (one method), after checking the shape it must have with a drawdown.
fn block_of(doc: &Value) -> Value {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let out = catch_unwind(AssertUnwindSafe(|| {
        let out = analyze_json(&doc.to_string()).expect("a document with a drawdown analyzes");
        let value: Value = serde_json::from_str(&out).unwrap();
        let results = value["results"].as_array().unwrap();
        assert_eq!(results.len(), 1, "{out}");
        results[0].clone()
    }));
    std::panic::set_hook(previous);
    let out = out.unwrap_or_else(|payload| {
        panic!(
            "the physics of wave 2 is there, but it panicked: {}",
            payload
                .downcast_ref::<String>()
                .cloned()
                .or_else(|| payload.downcast_ref::<&str>().map(|s| (*s).to_string()))
                .unwrap_or_default()
        )
    });
    assert_eq!(out["status"], json!("converged"), "{out}");
    let block = &out["rapid_drawdown"];
    assert!(block.is_object(), "the report carries the block: {out}");
    assert_eq!(
        out["fos"], block["fos_final"],
        "the fos of the method is the final one: {out}"
    );
    out.clone()
}

/// The orchestration per surface runs with `analysis.rapid_drawdown` only: a fixed surface, in the three methods; the
/// search, in every candidate; the other two methods; and never without the field, whose report has no block.
#[test]
fn e20b_the_orchestration_runs_only_with_a_drawdown() {
    for method in ["bishop", "spencer", "morgenstern_price"] {
        let mut doc = drawdown_doc();
        doc["analysis"]["methods"] = json!([method]);
        let model: Model = serde_json::from_value(doc.clone()).unwrap();
        assert!(
            panic_message_of(|| {
                let _ = ogs_core::analyze(&model);
            })
            .is_none(),
            "fixed surface, {method}"
        );
        // DWW: three stages, the third one governs; the example of the manual gives F₃ ≈ 1,44 (fig. G-13).
        let out = block_of(&doc);
        let block = &out["rapid_drawdown"];
        assert_eq!(block["method"], json!("duncan_3_stage"), "{method}");
        assert_eq!(
            block["stages"].as_array().unwrap().len(),
            3,
            "{method}: {out}"
        );
        assert_eq!(block["governing_stage"], json!(3), "{method}: {out}");
        // the slices are those of the governing stage, with the block `drawdown` on every slice of the material; the
        // count of the block is the number of slices that stage 3 moved to drained (3 with Bishop, as the prototype)
        let slices = out["slices"].as_array().unwrap();
        assert_eq!(
            slices.len(),
            14,
            "{method}: the motor cuts 14 slices, as the prototype"
        );
        let drained = slices
            .iter()
            .filter(|s| s["drawdown"]["drained"] == json!(true))
            .count();
        assert!(drained > 0, "{method}: {out}");
        assert_eq!(block["drained_slices"], json!(drained), "{method}: {out}");
        if method == "bishop" {
            assert_eq!(drained, 3, "{method}: {out}");
        }
        for s in slices
            .iter()
            .filter(|s| s["weight"].as_f64().unwrap() > 0.0)
        {
            let d = &s["drawdown"];
            assert!(
                d.is_object() && d["sigma_c"].is_number() && d["tau_ff"].is_number(),
                "{method}: {s}"
            );
        }
        // F₃ of the example of the manual (fig. G-13): 1,44 (the rows of `ag_filas.rs` have the exact figures)
        let fos = out["fos"].as_f64().unwrap();
        assert!((fos - 1.4428).abs() / 1.4428 < 2e-3, "{method}: {fos}");
        // the search goes through the same hook, candidate by candidate, and minimizes the final factor of safety
        let mut search = doc.clone();
        search["analysis"]
            .as_object_mut()
            .unwrap()
            .remove("surface");
        search["analysis"]["search"] = json!({
            "type": "circular_entry_exit", "entry": null, "exit": null,
            "n_entry": 3, "n_exit": 3, "n_radius": 3, "max_radius_factor": 5.0, "min_width": null, "refine": false
        });
        let model: Model = serde_json::from_value(search.clone()).unwrap();
        loads::validate_document(&model).expect("a search with a drawdown validates");
        assert!(
            panic_message_of(|| {
                let _ = ogs_core::analyze(&model);
            })
            .is_none(),
            "search, {method}"
        );
        let out = block_of(&search);
        assert!(
            out["search"]["evaluated"].as_u64().unwrap() > 0,
            "{method}: {out}"
        );
        assert_eq!(
            out["rapid_drawdown"]["method"],
            json!("duncan_3_stage"),
            "{method}"
        );
    }
    // The other methods of the drawdown go through the same orchestration: 1970 has two stages, B̄ one solve.
    let mut doc = drawdown_doc();
    doc["analysis"]["rapid_drawdown"]["method"] = json!("usace_2_stage");
    let out = block_of(&doc);
    assert_eq!(out["rapid_drawdown"]["method"], json!("usace_2_stage"));
    assert_eq!(
        out["rapid_drawdown"]["stages"].as_array().unwrap().len(),
        2,
        "{out}"
    );
    assert_eq!(out["rapid_drawdown"]["governing_stage"], json!(2), "{out}");
    let mut doc = drawdown_doc();
    doc["analysis"]["rapid_drawdown"]["method"] = json!("bbar");
    doc["materials"][0]["drawdown"] = Value::Null;
    doc["materials"][0]["bbar"] = json!(1.0);
    let model: Model = serde_json::from_value(doc.clone()).unwrap();
    assert!(
        panic_message_of(|| {
            let _ = ogs_core::analyze(&model);
        })
        .is_none(),
        "bbar"
    );
    let out = block_of(&doc);
    assert_eq!(out["rapid_drawdown"]["method"], json!("bbar"));
    assert_eq!(
        out["rapid_drawdown"]["stages"].as_array().unwrap().len(),
        1,
        "{out}"
    );
    // Without `analysis.rapid_drawdown` the physics is never reached: the same document analyzes as it always did, in the
    // fixed surface and in the search (which evaluates its candidates), and its report has no block of the drawdown.
    for search in [false, true] {
        let mut doc = with_version(dam(), "0.10");
        doc["analysis"]["methods"] = json!(["bishop", "spencer", "morgenstern_price"]);
        if search {
            doc["analysis"].as_object_mut().unwrap().remove("surface");
            doc["analysis"]["search"] = json!({
                "type": "circular_entry_exit", "entry": null, "exit": null,
                "n_entry": 3, "n_exit": 3, "n_radius": 3, "max_radius_factor": 5.0, "min_width": null, "refine": false
            });
        }
        let model: Model = serde_json::from_value(doc).unwrap();
        let out = panic_message_of(|| {
            let report = ogs_core::analyze(&model).expect("it analyzes");
            let text = serde_json::to_string(&report).unwrap();
            assert!(!text.contains("rapid_drawdown"), "{text}");
            if search {
                for r in &report.results {
                    assert!(
                        r.search.is_some_and(|s| s.evaluated > 0),
                        "the search ran no candidate"
                    );
                }
            }
        });
        assert_eq!(out, None, "search = {search}");
    }
}
