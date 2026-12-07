//! AG-HA5, E20r: with `analysis.rapid_drawdown` a material `piezometric: "dry"` may declare `unit_weight_sat`; it weighs
//! `unit_weight` (γ) in every stage and with every method of the drawdown, and the report carries the informative
//! warning `dry_unit_weight_sat_ignored` (contract `briefs/10_CONTRATOS_AG.md`, E20r; E20b §1, E20c §3, E20g §1 and
//! F10.2.5).
//!
//! (The warning has its own tests in `ag_ha5_warning.rs`.)
//!
//! The oracle is exact: the same document without `unit_weight_sat` in the dry material gives the same report, bit for
//! bit, except for the warning. It is checked with the three procedures (`duncan_3_stage`, `usace_2_stage`, `bbar`), a
//! fixed circle and a search, on two geometries, one of them with the dry material **under the line of before** (the
//! only place where the weight rule of E20g §1 could have read `γsat`), and in the static analysis.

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

/// The report without the code `dry_unit_weight_sat_ignored`; the number of times it was there in each result.
fn without_the_code(mut report: Value) -> (Value, Vec<usize>) {
    let mut counts = Vec::new();
    for result in report["results"].as_array_mut().unwrap() {
        let warnings = result["warnings"].as_array_mut().unwrap();
        let before = warnings.len();
        warnings.retain(|w| w != CODE);
        counts.push(before - warnings.len());
    }
    (report, counts)
}

/// Runs `doc` with and without `unit_weight_sat` in the dry material (`build(Some(g))`, `build(None)`): the reports are
/// equal bit for bit but for the warning, which comes once per result with `g ≠ γ`.
fn oracle(label: &str, build: &dyn Fn(Option<f64>) -> Value, dry_gsat: f64) -> usize {
    let with = report(&build(Some(dry_gsat)));
    let without = report(&build(None));
    let (with_stripped, counts) = without_the_code(with);
    let results = with_stripped["results"].as_array().unwrap().len();
    assert!(results >= 1, "{label}");
    // the warning itself (once per result) is the business of `ag_ha5_warning.rs`
    assert!(counts.iter().all(|&n| n <= 1), "{label}");
    for r in with_stripped["results"].as_array().unwrap() {
        assert_eq!(r["status"], json!("converged"), "{label}: {r}");
    }
    assert_eq!(
        with_stripped, without,
        "{label}: the report with unit_weight_sat is not the one without it"
    );
    println!("ORACLE | {label:<58} | identical");
    results
}

// -------------------------------------------------------------------------------------------------------- the tests

/// E20r §1 and §2: the document is accepted, with every procedure, a fixed surface and a search, on the two geometries,
/// and its report is the one of the same document without `unit_weight_sat`.
#[test]
fn e20r_oracle_every_procedure_fixed_and_search() {
    let mut total = 0;
    for method in ["duncan_3_stage", "usace_2_stage", "bbar"] {
        let usace: &dyn Fn(Option<f64>) -> Value = &|g| usace_dry_fill(method, g);
        let layers: &dyn Fn(Option<f64>) -> Value = &|g| two_layers_dry_base(method, g);
        total += oracle(&format!("usace_dry_fill / {method} / fixed"), usace, 130.0);
        total += oracle(
            &format!("two_layers_dry_base / {method} / fixed"),
            layers,
            25.0,
        );
        total += oracle(
            &format!("usace_dry_fill / {method} / search"),
            &|g| with_search(&usace_dry_fill(method, g)),
            130.0,
        );
        total += oracle(
            &format!("two_layers_dry_base / {method} / search"),
            &|g| with_search(&two_layers_dry_base(method, g)),
            25.0,
        );
    }
    assert_eq!(total, 12 * 2);
}

/// A `γsat` smaller than `γ` (a declared value that is not sensible but is valid) is also ignored.
#[test]
fn e20r_oracle_gsat_below_gamma() {
    oracle(
        "usace_dry_fill / duncan_3_stage / fixed / γsat < γ",
        &|g| usace_dry_fill("duncan_3_stage", g),
        100.0,
    );
}

/// E20r §2, last point: the static analysis weighs `γ` too, and the report is the one without `unit_weight_sat`.
#[test]
fn e20r_oracle_static() {
    oracle(
        "usace_dry_fill / static / fixed",
        &|g| as_static(&usace_dry_fill("duncan_3_stage", g)),
        130.0,
    );
    oracle(
        "two_layers_dry_base / static / fixed",
        &|g| as_static(&two_layers_dry_base("duncan_3_stage", g)),
        25.0,
    );
    oracle(
        "two_layers_dry_base / static / search",
        &|g| with_search(&as_static(&two_layers_dry_base("duncan_3_stage", g))),
        25.0,
    );
}

/// The weight of the dry material under the line of before is `γ` in the three procedures: the factor is not the one of
/// a model whose base weighs `γsat` there (the same material, not dry, with its own `γsat` and the line of the document
/// as its line), so the oracle above discriminates.
#[test]
fn e20r_gsat_would_change_the_factor() {
    let fos = |doc: &Value| report(doc)["results"][0]["fos"].as_f64().unwrap();
    for method in ["duncan_3_stage", "bbar"] {
        let dry_with_gsat = fos(&two_layers_dry_base(method, Some(30.0)));
        let dry_without = fos(&two_layers_dry_base(method, None));
        assert_eq!(dry_with_gsat.to_bits(), dry_without.to_bits(), "{method}");
        // a drained base that is not dry weighs γsat under the line of before: that is another number
        let mut wet = two_layers_dry_base(method, Some(30.0));
        wet["materials"][1]
            .as_object_mut()
            .unwrap()
            .remove("piezometric");
        assert!(
            (fos(&wet) - dry_without).abs() > 1e-6,
            "{method}: the control model weighs the same, the test would not discriminate"
        );
    }
}
