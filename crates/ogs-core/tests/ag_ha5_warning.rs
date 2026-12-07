//! AG-HA5, E20r §3: the informative warning `dry_unit_weight_sat_ignored` (contract `briefs/10_CONTRATOS_AG.md`, E20r;
//! the precedent is `water_unit_weight_default`, a note of the **document**, E15m-6 and E15n-3).
//!
//! It is emitted once per result, in the static analysis and with a rapid drawdown, when some material with
//! `piezometric: "dry"` declares `unit_weight_sat` other than its `unit_weight`; it comes after the notes of the water
//! (`water_above_ground`, `water_unit_weight_default`) and before those of the loads and the reason of the status; it is
//! also on the early return of a polyline that cannot be fitted to the ground. With `unit_weight_sat == unit_weight`, or
//! without the field, it is not emitted. (The report without the note is the oracle of `ag_ha5_dry_gsat.rs`.)

use ogs_core::analyze_json;
use serde_json::{Value, json};

const CODE: &str = "dry_unit_weight_sat_ignored";

// ------------------------------------------------------------------------------------------------------- the models

/// The USACE embankment of E20g (feet, psf, pcf) over a **dry fill** on its left: the dam is on the line of before
/// (El. 103 → 24), the fill is entirely under it. The dam has `γsat ≠ γ`, so the weight rule of E20g §1 is active. With
/// `method = "bbar"` the dam carries `bbar` instead of `drawdown`. The fill takes `dry_gsat` when it is `Some`.
fn usace_dry_fill(method: &str, dry_gsat: Option<f64>) -> Value {
    let mut dam = json!({"id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0,
                         "unit_weight_sat": 140.0, "cohesion": 0.0, "friction_angle": 30.0});
    if method == "bbar" {
        dam["bbar"] = json!(0.8);
    } else {
        dam["drawdown"] = json!({"c_r": 1200.0, "phi_r": 16.0});
    }
    let mut dry = json!({"id": "dry", "name": "Dry fill", "model": "mohr_coulomb", "unit_weight": 120.0,
                         "cohesion": 300.0, "friction_angle": 34.0, "piezometric": "dry"});
    if let Some(g) = dry_gsat {
        dry["unit_weight_sat"] = json!(g);
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "imperial",
        "materials": [dam, dry],
        "regions": [
            {"material": "dam", "polygon": [[135, -20], [135, 45], [222, 74], [312, 110], [380, 110], [380, -20]]},
            {"material": "dry", "polygon": [[0, -20], [0, 0], [135, 45], [135, -20]]}
        ],
        "water": {"unit_weight": 62.4, "piezometric_line": [[0, 24], [380, 24]]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop", "spencer"], "slices": 30, "tolerance": 1e-12, "max_iterations": 500,
                     "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 169.5, "yc": 210.0, "r": 210.0},
                     "rapid_drawdown": {"method": method, "piezometric_line_before": [[0, 103], [380, 103]]}}
    })
}

/// Two layers in SI: an upper layer (`drawdown`, or `bbar` with that method; `γsat ≠ γ`) over a free-draining dry base.
/// The line of before is El. 20 to 24 with two vertices inside the model and the line of after is El. 6: the dry base
/// (El. 0 to 10) is under the line of before everywhere and crosses the line of after. The base takes `dry_gsat`.
fn two_layers_dry_base(method: &str, dry_gsat: Option<f64>) -> Value {
    let mut upper = json!({"id": "upper", "name": "Upper", "model": "mohr_coulomb", "unit_weight": 19.0,
                           "unit_weight_sat": 21.0, "cohesion": 8.0, "friction_angle": 22.0});
    if method == "bbar" {
        upper["bbar"] = json!(1.0);
    } else {
        upper["drawdown"] = json!({"c_r": 30.0, "phi_r": 14.0});
    }
    let mut base = json!({"id": "base", "name": "Dry base", "model": "mohr_coulomb", "unit_weight": 20.0,
                          "cohesion": 10.0, "friction_angle": 30.0, "piezometric": "dry"});
    if let Some(g) = dry_gsat {
        base["unit_weight_sat"] = json!(g);
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [upper, base],
        "regions": [
            {"material": "upper", "polygon": [[0, 10], [40, 22], [60, 22], [60, 10]]},
            {"material": "base", "polygon": [[0, 0], [0, 10], [60, 10], [60, 0]]}
        ],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 6], [60, 6]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop", "morgenstern_price"], "slices": 40, "tolerance": 1e-9,
                     "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 22.0, "yc": 34.0, "r": 26.0},
                     "rapid_drawdown": {"method": method,
                                        "piezometric_line_before": [[0, 20], [15, 20], [45, 24], [60, 24]]}}
    })
}

/// The same document as a static analysis: the line of after as the default line, no `rapid_drawdown`, `drawdown` or
/// `bbar`.
fn as_static(doc: &Value) -> Value {
    let mut doc = doc.clone();
    doc["analysis"]
        .as_object_mut()
        .unwrap()
        .remove("rapid_drawdown");
    for m in doc["materials"].as_array_mut().unwrap() {
        let m = m.as_object_mut().unwrap();
        m.remove("drawdown");
        m.remove("bbar");
    }
    doc
}

/// A circular search of 3 × 3 × 3 candidates, without `surface`.
fn with_search(doc: &Value) -> Value {
    let mut doc = doc.clone();
    doc["analysis"].as_object_mut().unwrap().remove("surface");
    doc["analysis"]["search"] = json!({
        "type": "circular_entry_exit", "entry": null, "exit": null,
        "n_entry": 3, "n_exit": 3, "n_radius": 3, "max_radius_factor": 5.0, "min_width": null, "refine": false
    });
    doc
}

// ------------------------------------------------------------------------------------------------------- the helpers

fn report(doc: &Value) -> Value {
    let out = analyze_json(&doc.to_string()).unwrap_or_else(|e| panic!("{e}\n{doc}"));
    serde_json::from_str(&out).unwrap()
}

fn warnings_of(result: &Value) -> Vec<String> {
    result["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w.as_str().unwrap().to_string())
        .collect()
}

fn count(result: &Value) -> usize {
    warnings_of(result).iter().filter(|w| *w == CODE).count()
}

// -------------------------------------------------------------------------------------------------------- the tests

/// `γsat ≠ γ`: once per result, with the three procedures, a fixed surface and a search, and in the static analysis.
#[test]
fn e20r_warning_once_per_result() {
    let mut docs: Vec<(String, Value)> = Vec::new();
    for method in ["duncan_3_stage", "usace_2_stage", "bbar"] {
        for (name, doc) in [
            ("usace_dry_fill", usace_dry_fill(method, Some(130.0))),
            (
                "two_layers_dry_base",
                two_layers_dry_base(method, Some(25.0)),
            ),
        ] {
            docs.push((format!("{name} / {method} / fixed"), doc.clone()));
            docs.push((format!("{name} / {method} / search"), with_search(&doc)));
        }
    }
    docs.push((
        "usace_dry_fill / static".into(),
        as_static(&usace_dry_fill("bbar", Some(130.0))),
    ));
    docs.push((
        "two_layers_dry_base / static / search".into(),
        with_search(&as_static(&two_layers_dry_base("bbar", Some(25.0)))),
    ));
    for (label, doc) in docs {
        let r = report(&doc);
        for result in r["results"].as_array().unwrap() {
            assert_eq!(count(result), 1, "{label}: {:?}", warnings_of(result));
        }
    }
}

/// `γsat == γ` (nothing is ignored), no `γsat`, or a material that is not dry with `γsat ≠ γ`: no note.
#[test]
fn e20r_no_warning_when_nothing_is_ignored() {
    let mut docs = vec![
        usace_dry_fill("duncan_3_stage", Some(120.0)),
        usace_dry_fill("bbar", Some(120.0)),
        as_static(&usace_dry_fill("duncan_3_stage", Some(120.0))),
        usace_dry_fill("duncan_3_stage", None),
        two_layers_dry_base("bbar", None),
        as_static(&two_layers_dry_base("bbar", None)),
    ];
    // the dam has `γsat ≠ γ` and is not dry (it takes the default line): not a dry material with a `γsat`
    docs.push(as_static(&usace_dry_fill("duncan_3_stage", None)));
    for doc in docs {
        for result in report(&doc)["results"].as_array().unwrap() {
            assert_eq!(count(result), 0, "{:?}", warnings_of(result));
        }
    }
}

/// Several dry materials with `γsat ≠ γ` make one note, not one per material.
#[test]
fn e20r_warning_is_not_repeated_by_material() {
    let mut doc = usace_dry_fill("duncan_3_stage", Some(130.0));
    doc["materials"].as_array_mut().unwrap().push(json!({
        "id": "dry2", "name": "Dry 2", "model": "mohr_coulomb", "unit_weight": 18.0, "unit_weight_sat": 21.0,
        "cohesion": 5.0, "friction_angle": 30.0, "piezometric": "dry"}));
    for doc in [doc.clone(), as_static(&doc)] {
        for result in report(&doc)["results"].as_array().unwrap() {
            assert_eq!(count(result), 1, "{:?}", warnings_of(result));
        }
    }
}

/// The order: the notes of the water first (the imperial `γw` by default), then this one (the precedent of
/// `water_unit_weight_default`), in the static analysis and with a drawdown.
#[test]
fn e20r_warning_comes_after_the_water_notes() {
    let mut drawdown = usace_dry_fill("duncan_3_stage", Some(130.0));
    drawdown["water"]
        .as_object_mut()
        .unwrap()
        .remove("unit_weight");
    let stat = as_static(&drawdown);
    for doc in [drawdown, stat] {
        for result in report(&doc)["results"].as_array().unwrap() {
            let w = warnings_of(result);
            let (a, b) = (
                w.iter().position(|c| c == "water_unit_weight_default"),
                w.iter().position(|c| c == CODE),
            );
            assert!(a.is_some() && b.is_some() && a < b, "{w:?}");
        }
    }
}

/// E15n-3: a polyline that cannot be fitted to the ground (`invalid`, the early return) carries the note of the
/// document too, as it carries `water_unit_weight_default`; the reason stays first.
#[test]
fn e20r_warning_on_an_invalid_polyline() {
    for stat in [false, true] {
        let mut doc = usace_dry_fill("duncan_3_stage", Some(130.0));
        doc["analysis"]["methods"] = json!(["spencer"]);
        doc["analysis"]["surface"] =
            json!({"type": "polyline", "points": [[10, 50], [100, 20], [300, 5], [500, -10]]});
        let doc = if stat { as_static(&doc) } else { doc };
        let r = report(&doc);
        let result = &r["results"][0];
        assert_eq!(result["status"], json!("invalid"), "{result}");
        let w = warnings_of(result);
        assert_eq!(w[0], "polyline_no_ground_crossing", "{w:?}");
        assert_eq!(count(result), 1, "{w:?}");
    }
}

/// The reason of a failed sample of M2 is not the note (`status_reason` skips the notes that come before it).
#[test]
fn e20r_the_note_is_not_a_status_reason() {
    let w = vec![
        "water_unit_weight_default".to_string(),
        CODE.to_string(),
        "no_lambda_root".to_string(),
    ];
    assert_eq!(ogs_core::prob::run::status_reason(&w), "no_lambda_root");
}
