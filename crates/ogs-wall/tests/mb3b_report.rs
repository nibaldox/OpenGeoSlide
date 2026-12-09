//! MB3-B, step 3: dispatch, `rows` block of the report and the columns of the CSV (contract MB3 §3 and MB3-E3).

use ogs_wall::{csv, design, design_json, parse};
use serde_json::{Value, json};

const BASE: &str = include_str!("data/mb3a_base.ogw.json");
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

fn codes(report: &Value) -> Vec<String> {
    report["warnings"]
        .as_array()
        .expect("warnings es un arreglo")
        .iter()
        .map(|w| w["code"].as_str().expect("code").to_string())
        .collect()
}

fn num(v: &Value) -> f64 {
    v.as_f64().expect("es un número")
}

fn csv_lines(text: &str) -> Vec<String> {
    let doc = parse(text).expect("se lee");
    let output = design(&doc).expect("se diseña");
    let out = csv::output_csv(&output);
    let mut lines: Vec<String> = out.split("\r\n").map(str::to_string).collect();
    assert_eq!(
        lines.pop().as_deref(),
        Some(""),
        "CRLF también tras la última fila"
    );
    lines
}

// --- The block `rows` -------------------------------------------------------------------------------------------------------

#[test]
fn the_report_has_the_rows_block_after_pressure_and_loads() {
    let r = report(BASE);
    assert_eq!(
        keys(&r),
        [
            "assumptions",
            "document_version",
            "engine",
            "loads",
            "pressure",
            "rows",
            "wall",
            "wall_type",
            "warnings"
        ]
    );
    let rows = r["rows"].as_array().expect("rows es un arreglo");
    assert_eq!(rows.len(), 3);
    let names = [
        "anchor_length",
        "bond_length",
        "bond_required",
        "bulb",
        "bulb_center_depth",
        "cover",
        "crossing_length",
        "depth",
        "design_load",
        "design_load_hinge",
        "feasible",
        "inclination",
        "margin",
        "reasons",
        "spacing",
        "strands",
        "unbonded_geometric",
        "unbonded_governs",
        "unbonded_length",
        "vertical_load",
        "x_tip",
    ];
    for row in rows {
        assert_eq!(keys(row), names);
        assert_eq!(
            keys(&row["bulb"]),
            ["plane_phi", "segments", "weak_length", "z_end", "z_start"]
        );
        for seg in row["bulb"]["segments"].as_array().unwrap() {
            assert_eq!(
                keys(seg),
                [
                    "bond_allowed",
                    "index",
                    "length",
                    "q_u",
                    "stratum",
                    "z0",
                    "z1"
                ]
            );
        }
    }
    // The first row has the cover, the others `null`.
    assert!(rows[0]["cover"].is_number());
    assert!(rows[1]["cover"].is_null() && rows[2]["cover"].is_null());
    // The rows follow the document: depth, and the θ and s of the row over the common ones.
    assert_eq!(rows[1]["depth"], 5.0);
    assert_eq!(rows[1]["inclination"], 20.0);
    assert_eq!(rows[1]["spacing"], 2.0);
    assert_eq!(rows[0]["inclination"], 15.0);
    // Loads: tributary × s / cos θ, from A's own block.
    let t = &r["loads"]["tributary"]["anchors"];
    let theta = 20.0_f64.to_radians();
    let want = num(&t[1]) * 2.0 / theta.cos();
    assert!((num(&rows[1]["design_load"]) - want).abs() <= 1e-12 * want);
    assert!(rows[0]["unbonded_governs"].is_string());
    assert_eq!(rows[0]["reasons"], json!([]));
    assert_eq!(rows[0]["feasible"], true);
}

#[test]
fn a_bar_has_no_strands() {
    let r = report(&edit(FHWA_V03, |d| {
        d["anchors"]["tendon"] = json!({"type": "bar"});
    }));
    for row in r["rows"].as_array().unwrap() {
        assert!(row["strands"].is_null());
    }
    let strand = report(FHWA_V03);
    for row in strand["rows"].as_array().unwrap() {
        assert!(row["strands"].as_u64().unwrap() >= 1);
    }
}

#[test]
fn the_rows_do_not_change_the_pressure_and_the_loads_of_a() {
    // B only adds: the earlier blocks are those of A.
    let r = report(FHWA_V03);
    assert!(r["pressure"]["apparent_resultant"].is_number());
    assert_eq!(r["loads"]["supports"], json!([2.5, 6.25, 10.0]));
}

// --- Warnings ----------------------------------------------------------------------------------------------------------------

#[test]
fn a_feasible_document_keeps_the_warnings_of_a() {
    let r = report(FHWA_V03);
    assert_eq!(
        codes(&r),
        [
            "embedment_not_checked",
            "stability_below_subgrade_not_checked",
            "structural_checks_not_covered"
        ]
    );
}

#[test]
fn the_warnings_of_the_rows_come_before_the_closing_one() {
    let r = report(&edit(FHWA_V03, |d| {
        d["ground"]["strata"] = json!([
            {"name": "relleno", "top_depth": 0.0, "unit_weight": 18.0, "friction_angle": 33.0,
             "bond_allowed": false},
            {"name": "arena", "top_depth": 6.0, "unit_weight": 18.0, "friction_angle": 33.0}
        ]);
        d["anchors"]["bond"]["max_length"] = json!(5.0);
    }));
    let c = codes(&r);
    assert_eq!(c[0], "embedment_not_checked");
    assert_eq!(c[1], "stability_below_subgrade_not_checked");
    assert_eq!(
        c.last().map(String::as_str),
        Some("structural_checks_not_covered")
    );
    assert!(c.contains(&"bond_in_weak_stratum".to_string()));
    assert!(c.contains(&"row_not_feasible".to_string()));
    for w in r["warnings"].as_array().unwrap() {
        assert_eq!(keys(w), ["code", "message", "path"]);
        if w["code"] == "row_not_feasible" || w["code"] == "bond_in_weak_stratum" {
            assert!(w["path"].as_str().unwrap().starts_with("anchors.rows["));
        }
    }
    // The infeasible row is in the report with its reasons.
    let infeasible: Vec<&Value> = r["rows"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|row| row["feasible"] == false)
        .collect();
    assert!(!infeasible.is_empty());
    for row in infeasible {
        assert!(!row["reasons"].as_array().unwrap().is_empty());
    }
}

#[test]
fn by_stratum_without_the_transfer_of_a_stratum_is_an_error_with_its_path() {
    let text = edit(FHWA_V03, |d| {
        d["ground"]["strata"] = json!([
            {"name": "relleno", "top_depth": 0.0, "unit_weight": 18.0, "friction_angle": 33.0,
             "bond_ultimate_transfer": 5.0},
            {"name": "arena", "top_depth": 6.0, "unit_weight": 18.0, "friction_angle": 33.0}
        ]);
        d["anchors"]["bond"] = json!({"by_stratum": true, "factor_of_safety": 2.0, "min_length": 4.5,
            "max_length": 12.0, "length_step": 0.5});
    });
    let err = design_json(&text).expect_err("falta la adherencia del estrato");
    assert_eq!(
        err,
        "InvalidDocument: ground.strata[1].bond_ultimate_transfer: falta: la fila 1 usa by_stratum"
    );
}

// --- CSV ----------------------------------------------------------------------------------------------------------------------

#[test]
fn the_csv_adds_the_columns_of_b_at_the_end() {
    let lines = csv_lines(BASE);
    assert_eq!(
        lines[0],
        "row,depth,tributary_load,hinge_load,inclination,spacing,design_load,unbonded_length,bond_length,anchor_length,strands,feasible"
    );
    assert_eq!(lines.len(), 5);
    let r = report(BASE);
    for i in 0..3 {
        let cells: Vec<&str> = lines[i + 1].split(',').collect();
        assert_eq!(cells.len(), 12);
        let row = &r["rows"][i];
        assert_eq!(cells[0], (i + 1).to_string());
        assert_eq!(cells[4], num(&row["inclination"]).to_string());
        assert_eq!(cells[5], num(&row["spacing"]).to_string());
        assert_eq!(cells[6], num(&row["design_load"]).to_string());
        assert_eq!(cells[7], num(&row["unbonded_length"]).to_string());
        assert_eq!(cells[8], num(&row["bond_length"]).to_string());
        assert_eq!(cells[9], num(&row["anchor_length"]).to_string());
        assert_eq!(cells[10], row["strands"].as_u64().unwrap().to_string());
        assert_eq!(cells[11], row["feasible"].to_string());
    }
    // The seal leaves the columns of B empty.
    let seal: Vec<&str> = lines[4].split(',').collect();
    assert_eq!(seal.len(), 12);
    assert_eq!(seal[0], "seal");
    assert!(seal[1..4].iter().all(|c| !c.is_empty()));
    assert!(seal[4..].iter().all(|c| c.is_empty()), "{seal:?}");
}

#[test]
fn the_csv_leaves_the_strands_of_a_bar_empty_and_writes_false_for_an_infeasible_row() {
    let lines = csv_lines(&edit(FHWA_V03, |d| {
        d["anchors"]["tendon"] = json!({"type": "bar"});
        d["anchors"]["bond"]["max_length"] = json!(4.5);
    }));
    let cells: Vec<&str> = lines[1].split(',').collect();
    assert_eq!(cells[10], "");
    assert_eq!(cells[11], "false");
}
