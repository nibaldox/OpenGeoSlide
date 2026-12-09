//! MB3-A, step 5: dispatch, report and CSV of `anchored_wall`, and the neutrality of O-A1 (contract MB3 §3, §4, §5).
//!
//! The report has the `pressure` and `loads` blocks of §3 and, since MB3-C, the `wall` block (the rest of B is not here yet);
//! the warnings and the assumptions are the ones of §4, with the section warnings of MB3-E3 where the document has a
//! `structure`; the CSV has one row per anchor and a last one for the seal. O-A1: FHWA example 1 written as a 0.3 document
//! (one stratum, `"ka"`, no water) gives the pressure and the tributary loads of the 0.1 report to 1e-12 (relative).
//! The byte-for-byte guard of the 0.1 and the 0.2 is `mb3_frozen_v01_v02`.

use ogs_wall::{csv, design, design_json, parse};
use serde_json::{Value, json};

const BASE: &str = include_str!("data/mb3a_base.ogw.json");
const FHWA_V01: &str = include_str!("data/fhwa_ejemplo_1.ogw.json");
const FHWA_V03: &str = include_str!("data/mb3a_fhwa_ejemplo_1.ogw.json");

fn edit(base: &str, mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(base).expect("el ejemplo es JSON");
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

fn report(text: &str) -> Value {
    let out = design_json(text).unwrap_or_else(|e| panic!("el documento se diseña: {e}"));
    serde_json::from_str(&out).expect("el informe es JSON")
}

fn keys(value: &Value) -> Vec<&str> {
    let mut keys: Vec<&str> = value
        .as_object()
        .expect("es un objeto")
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort_unstable();
    keys
}

fn numbers(value: &Value) -> Vec<f64> {
    value
        .as_array()
        .expect("es un arreglo")
        .iter()
        .map(|v| v.as_f64().expect("es un número"))
        .collect()
}

fn num(value: &Value) -> f64 {
    value.as_f64().expect("es un número")
}

fn codes(report: &Value) -> Vec<String> {
    report["warnings"]
        .as_array()
        .expect("warnings es un arreglo")
        .iter()
        .map(|w| w["code"].as_str().expect("code").to_string())
        .collect()
}

fn close(a: f64, b: f64, tol: f64) {
    assert!(
        (a - b).abs() <= tol * b.abs().max(1.0),
        "{a} ≠ {b} (tolerancia relativa {tol})"
    );
}

// --- The report -------------------------------------------------------------------------------------------------------

#[test]
fn the_report_has_the_blocks_of_section_3_and_no_more() {
    let r = report(BASE);
    assert_eq!(
        keys(&r),
        [
            "assumptions",
            "document_version",
            "engine",
            "loads",
            "pressure",
            // MB3-B adds the block `rows`; A's blocks do not change.
            "rows",
            // MB3-C adds the block `wall`.
            "wall",
            "wall_type",
            "warnings"
        ]
    );
    assert!(r["engine"].as_str().unwrap().starts_with("ogs-wall "));
    assert_eq!(r["document_version"], "0.3");
    assert_eq!(r["wall_type"], "anchored_wall");
    assert_eq!(
        keys(&r["pressure"]),
        [
            "apparent_resultant",
            "breaks",
            "components",
            "k_a_by_stratum",
            "k_surcharge_by_stratum",
            "pe",
            "ps",
            "rankine_diagram",
            "rankine_resultant",
            "rankine_resultant_by_stratum",
            "resultants",
            "total_diagram",
            "water_below_subgrade"
        ]
    );
    assert_eq!(
        keys(&r["pressure"]["components"]),
        ["earth", "surcharge", "water"]
    );
    assert_eq!(
        keys(&r["pressure"]["resultants"]),
        ["earth", "surcharge", "total", "water"]
    );
    assert_eq!(
        keys(&r["loads"]),
        ["hinge", "supports", "total_resultant", "tributary"]
    );
    assert_eq!(
        keys(&r["loads"]["tributary"]),
        ["anchors", "limits", "seal"]
    );
    assert_eq!(keys(&r["loads"]["hinge"]), ["anchors", "seal"]);
}

#[test]
fn the_report_of_the_base_document_is_consistent() {
    let r = report(BASE);
    let p = &r["pressure"];
    let l = &r["loads"];
    assert_eq!(numbers(&l["supports"]), vec![2.0, 5.0, 8.0, 10.0]);
    assert_eq!(p["k_a_by_stratum"].as_array().unwrap().len(), 2);
    assert_eq!(
        p["rankine_resultant_by_stratum"].as_array().unwrap().len(),
        2
    );
    assert_eq!(p["breaks"].as_array().unwrap().len(), 2);
    // Diagrams are lists of [z0, p0, z1, p1].
    for diagram in [
        &p["rankine_diagram"],
        &p["components"]["earth"],
        &p["components"]["surcharge"],
        &p["components"]["water"],
        &p["total_diagram"],
    ] {
        for piece in diagram.as_array().expect("un diagrama es un arreglo") {
            assert_eq!(piece.as_array().unwrap().len(), 4);
        }
    }
    // The water table at 5 m and the level in the excavation at 8 m: net 9,81·3 under 8 m.
    close(num(&p["water_below_subgrade"]), 9.81 * 3.0, 1e-12);
    let total = num(&l["total_resultant"]);
    let res = &p["resultants"];
    close(
        num(&res["total"]),
        num(&res["earth"]) + num(&res["surcharge"]) + num(&res["water"]),
        1e-12,
    );
    close(num(&res["total"]), total, 1e-12);
    close(num(&res["earth"]), num(&p["apparent_resultant"]), 1e-12);
    close(
        num(&p["apparent_resultant"]),
        1.3 * num(&p["rankine_resultant"]),
        1e-12,
    );
    let t = &l["tributary"];
    close(
        numbers(&t["anchors"]).iter().sum::<f64>() + num(&t["seal"]),
        total,
        1e-12,
    );
    let h = &l["hinge"];
    close(
        numbers(&h["anchors"]).iter().sum::<f64>() + num(&h["seal"]),
        total,
        1e-12,
    );
    // The limits are the midpoints between supports.
    assert_eq!(numbers(&t["limits"]), vec![3.5, 6.5, 9.0]);
}

#[test]
fn without_water_the_water_component_is_empty() {
    let r = report(&edit(BASE, |d| d["ground"]["water"] = json!("none")));
    assert_eq!(r["pressure"]["components"]["water"], json!([]));
    assert_eq!(num(&r["pressure"]["water_below_subgrade"]), 0.0);
    assert_eq!(num(&r["pressure"]["resultants"]["water"]), 0.0);
}

#[test]
fn without_surcharge_ps_is_zero() {
    let r = report(&edit(BASE, |d| {
        d["ground"].as_object_mut().unwrap().remove("surcharge");
    }));
    assert_eq!(num(&r["pressure"]["ps"]), 0.0);
    assert_eq!(num(&r["pressure"]["resultants"]["surcharge"]), 0.0);
}

#[test]
fn the_coefficient_changes_the_surcharge_and_nothing_else() {
    let ka = report(BASE);
    let number = report(&edit(BASE, |d| {
        d["ground"]["surcharge"]["coefficient"] = json!(0.5);
    }));
    assert_eq!(
        ka["pressure"]["apparent_resultant"],
        number["pressure"]["apparent_resultant"]
    );
    assert_eq!(
        number["pressure"]["k_surcharge_by_stratum"],
        json!([0.5, 0.5])
    );
    close(num(&number["pressure"]["ps"]), 5.0, 1e-12);
    close(
        num(&number["pressure"]["resultants"]["surcharge"]),
        50.0,
        1e-12,
    );
}

// --- Assumptions and warnings -----------------------------------------------------------------------------------------

#[test]
fn the_assumptions_are_the_four_of_section_4_and_the_bond_transfer_of_e12() {
    let r = report(BASE);
    let a = r["assumptions"].as_array().unwrap();
    let ids: Vec<&str> = a.iter().map(|x| x["id"].as_str().unwrap()).collect();
    assert_eq!(
        ids,
        [
            "apparent_envelope",
            "surcharge_coefficient",
            "water_pressure",
            "cohesion",
            // MB3-E12-1: the fifth one, after `cohesion`.
            "bond_transfer"
        ]
    );
    for item in a {
        assert_eq!(keys(item), ["id", "kind", "source", "value"]);
        assert!(!item["source"].as_str().unwrap().is_empty());
    }
    // The coefficient of the surcharge is the one of the document.
    assert_eq!(a[1]["value"], "ka");
    let k0 = report(&edit(BASE, |d| {
        d["ground"]["surcharge"]["coefficient"] = json!("k0");
    }));
    assert_eq!(k0["assumptions"][1]["value"], "k0");
    let number = report(&edit(BASE, |d| {
        d["ground"]["surcharge"]["coefficient"] = json!(0.35);
    }));
    assert_eq!(number["assumptions"][1]["value"], 0.35);
    // The cohesion is 0 and the water is hydrostatic without flow.
    assert_eq!(a[3]["value"], 0.0);
    // MB3-E12-1: a number of the document, as in the 0.1.
    assert_eq!(a[4]["value"], 100.0);
    assert_eq!(a[4]["kind"], "given");
    assert_eq!(a[4]["source"], "dato del documento");
    assert!(a[2]["source"].as_str().unwrap().contains("EM 1110-2-2504"));
    assert!(a[0]["source"].as_str().unwrap().contains("GEC 4"));
}

#[test]
fn the_warnings_of_the_base_document() {
    let r = report(BASE);
    // The base document has a `structure` on a secant pile: with a section the generic warning stays, with its own text
    // (MB3-E5, H-B-03), and the profile is chosen by `S` alone.
    assert_eq!(
        codes(&r),
        [
            "embedment_not_checked",
            "stability_below_subgrade_not_checked",
            "structural_checks_not_covered",
            "profile_fit_not_checked"
        ]
    );
    for w in r["warnings"].as_array().unwrap() {
        assert_eq!(keys(w), ["code", "message", "path"]);
        assert!(!w["message"].as_str().unwrap().is_empty());
    }
}

#[test]
fn a_water_table_at_or_below_the_height_warns() {
    for depth in [10.0, 12.5] {
        let r = report(&edit(BASE, |d| {
            d["ground"]["water"] = json!({"table_depth": depth});
        }));
        assert_eq!(
            codes(&r),
            [
                "embedment_not_checked",
                "stability_below_subgrade_not_checked",
                "water_table_below_subgrade",
                "structural_checks_not_covered",
                "profile_fit_not_checked"
            ]
        );
        assert_eq!(r["warnings"][2]["path"], "ground.water.table_depth");
        // No water acts on the excavated height.
        assert_eq!(r["pressure"]["components"]["water"], json!([]));
    }
}

// --- CSV --------------------------------------------------------------------------------------------------------------

#[test]
fn the_csv_has_one_row_per_anchor_and_a_last_one_for_the_seal() {
    let doc = parse(BASE).expect("se lee");
    let output = design(&doc).expect("se diseña");
    let text = csv::output_csv(&output);
    let lines: Vec<&str> = text.split("\r\n").collect();
    // The last element is empty: CRLF also after the last row.
    assert_eq!(lines.len(), 6);
    assert_eq!(lines[5], "");
    // MB3-B adds columns at the end (`mb3b_report.rs`): the first four are A's.
    assert!(lines[0].starts_with("row,depth,tributary_load,hinge_load,"));
    let r = report(BASE);
    let t = &r["loads"]["tributary"];
    let h = &r["loads"]["hinge"];
    for (i, depth) in [2.0, 5.0, 8.0].iter().enumerate() {
        let want = format!(
            "{},{},{},{},",
            i + 1,
            depth,
            num(&t["anchors"][i]),
            num(&h["anchors"][i])
        );
        assert!(lines[i + 1].starts_with(&want), "{}", lines[i + 1]);
    }
    // The seal leaves the columns of B empty.
    assert_eq!(
        lines[4],
        format!("seal,10,{},{},,,,,,,,", num(&t["seal"]), num(&h["seal"]))
    );
}

#[test]
fn the_csv_is_the_same_text_for_the_same_document() {
    let doc = parse(BASE).expect("se lee");
    let a = csv::output_csv(&design(&doc).unwrap());
    let b = csv::output_csv(&design(&doc).unwrap());
    assert_eq!(a, b);
}

// --- The design of an invalid document goes through the same rules ----------------------------------------------------

#[test]
fn design_of_a_0_3_document_that_does_not_read_is_an_error() {
    let text = edit(BASE, |d| d["anchors"]["rows"] = json!([]));
    assert!(design_json(&text).is_err());
}

// --- O-A1: neutrality with the 0.1 --------------------------------------------------------------------------------------

#[test]
fn fhwa_example_1_as_0_3_gives_the_pressure_and_the_loads_of_the_0_1() {
    let old = report(FHWA_V01);
    let new = report(FHWA_V03);
    let pairs = [
        (
            "apparent_resultant",
            num(&old["pressure"]["apparent_resultant"]),
            num(&new["pressure"]["apparent_resultant"]),
        ),
        (
            "pe",
            num(&old["pressure"]["pe"]),
            num(&new["pressure"]["pe"]),
        ),
        (
            "ps",
            num(&old["pressure"]["ps"]),
            num(&new["pressure"]["ps"]),
        ),
        (
            "rankine_resultant",
            num(&old["pressure"]["rankine_resultant"]),
            num(&new["pressure"]["rankine_resultant"]),
        ),
        (
            "T_H1 / tributary.anchors[0]",
            num(&old["loads"]["th"][0]),
            num(&new["loads"]["tributary"]["anchors"][0]),
        ),
        (
            "T_H2 / tributary.anchors[1]",
            num(&old["loads"]["th"][1]),
            num(&new["loads"]["tributary"]["anchors"][1]),
        ),
        (
            "reaction / tributary.seal",
            num(&old["loads"]["reaction"]),
            num(&new["loads"]["tributary"]["seal"]),
        ),
    ];
    for (name, reference, engine) in pairs {
        let relative = ((engine - reference) / reference).abs();
        eprintln!(
            "O-A1 {name}: 0.3 = {engine:e}, 0.1 = {reference:e}, error relativo = {relative:e}"
        );
        assert!(relative <= 1e-12, "{name}: {relative:e}");
    }
}
