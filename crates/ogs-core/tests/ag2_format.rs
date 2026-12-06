//! AG2-0 (contract `briefs/10_CONTRATOS_AG.md`, E20b §1 and §7, F10.1): the rapid drawdown of format v0.10, its types, its
//! version gate, the rules of the document, the strict reading of the new objects, the output and the stub of wave 2.
//!
//! - E20b §1: `analysis.rapid_drawdown` (`method` and `piezometric_line_before`, both required) and `materials[i].drawdown`
//!   (`c_r`, `phi_r`), both needing `"version": "0.10"` (F10.1), with `null` counting as absent;
//! - the rules of §1 and the decisions of the coordinator («one source of `u`», «the method decides which field is read»,
//!   «in every `x`», the methods, the incompatibles): one test per rule, with the text of the error;
//! - E19a.10 (inherited): every new object is read from a JSON object only (`[]` and a positional array are rejected);
//! - E20b §7: the output types serialize with the fields of the contract, and a document without `rapid_drawdown` has
//!   none of them in its report;
//! - the stubs `todo!("AG-W2")` are reached only with `analysis.rapid_drawdown` (these tests change when W2 lands).
//!
//! The rows of acceptance are in `ag_filas.rs` (`ag2_filas_*`) and the unit cases in `ag2_unidades.rs`.

use ogs_core::analyze_json;
use ogs_core::methods::SolveStatus;
use ogs_core::model::{DrawdownEnvelope, Model, RapidDrawdown, RapidDrawdownMethod};
use ogs_core::report::{RapidDrawdownReport, RapidDrawdownStage};
use ogs_core::slicer::SliceDrawdown;
use serde_json::{Value, json};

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
            "fos_final": 1.4428, "governing_stage": 3, "drained_slices": 3, "kc_clamped": 0, "kc_fallback": 0
        })
    );
    // The order of the keys is the one of E20b §7.
    let text = serde_json::to_string(&report).unwrap();
    let keys = [
        "\"method\"",
        "\"stages\"",
        "\"fos_final\"",
        "\"governing_stage\"",
        "\"drained_slices\"",
        "\"kc_clamped\"",
        "\"kc_fallback\"",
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
