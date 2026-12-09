//! MB3-OP2 (contract MB3-E12, finding of T5): the assumption `bond_transfer` (and `bond_transfer_row_{i}`) with the source of
//! `q_u`, and the warning `bond_density_mismatch`, common and of a row, in the report of the 0.3 — "as in the 0.1".
//!
//! The texts are the ones of the contract, written here with their numbers (not read back from the engine). The warning is
//! also compared with the prototype `mb3_proto.py` in `mb3b_proto_fixture_rows.rs` (documents `rows-spt-01` to `-03`).

use ogs_wall::catalog::TABLE6_SOURCE;
use serde_json::{Value, json};

const BASE: &str = include_str!("data/mb3a_base.ogw.json");
const ROWS: &str = include_str!("data/mb3_proto_fixture_rows.json");
const NEUTRALITY: &str = include_str!("data/mb3d_neutrality_base.json");

const COMMON_PATH: &str = "anchors.bond.ultimate_transfer.spt_n";
const MISMATCH: &str = "bond_density_mismatch";

fn base(mutate: impl FnOnce(&mut Value)) -> Value {
    let mut doc: Value = serde_json::from_str(BASE).expect("el ejemplo es JSON");
    mutate(&mut doc);
    doc
}

fn report(doc: &Value) -> Value {
    let text = serde_json::to_string(doc).expect("un Value siempre se serializa");
    let out =
        ogs_wall::design_json(&text).unwrap_or_else(|e| panic!("el documento se diseña: {e}"));
    serde_json::from_str(&out).expect("el informe es JSON")
}

fn table(soil: &str, density: &str, spt_n: Option<u32>) -> Value {
    let mut t = json!({"table": "fhwa_table_6", "soil": soil, "density": density});
    if let Some(n) = spt_n {
        t["spt_n"] = json!(n);
    }
    t
}

/// `(id, value, kind, source)` of every assumption after `cohesion`.
fn bond_assumptions(report: &Value) -> Vec<(String, Value, String, String)> {
    report["assumptions"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|a| a["id"].as_str().unwrap().starts_with("bond_transfer"))
        .map(|a| {
            (
                a["id"].as_str().unwrap().to_string(),
                a["value"].clone(),
                a["kind"].as_str().unwrap().to_string(),
                a["source"].as_str().unwrap().to_string(),
            )
        })
        .collect()
}

fn mismatches(report: &Value) -> Vec<(String, String)> {
    report["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|w| w["code"] == MISMATCH)
        .map(|w| {
            (
                w["path"].as_str().unwrap().to_string(),
                w["message"].as_str().unwrap().to_string(),
            )
        })
        .collect()
}

fn text(n: u32, lo: u32, hi: u32, density: &str, soil: &str) -> String {
    format!(
        "el N del SPT ({n}) queda fuera del rango {lo}–{hi} de la densidad «{density}» de la tabla 6 (suelo «{soil}»)"
    )
}

fn row_path(i: usize) -> String {
    format!("anchors.rows[{i}].bond.ultimate_transfer.spt_n")
}

fn fixture_input(id: &str) -> Value {
    let fx: Value = serde_json::from_str(ROWS).expect("el fixture es JSON");
    fx["cases"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["id"] == id)
        .unwrap_or_else(|| panic!("el fixture no trae {id}"))["input"]
        .clone()
}

// --- E12-1: `bond_transfer`, the three forms of q_u, with and without `justification` -------------------------------------

#[test]
fn a_number_is_given_with_the_text_of_the_0_1_and_the_justification_when_there_is_one() {
    let r = report(&base(|_| {}));
    assert_eq!(
        bond_assumptions(&r),
        [(
            "bond_transfer".into(),
            json!(100.0),
            "given".into(),
            "dato del documento".into()
        )]
    );
    let r = report(&base(|d| {
        d["anchors"]["bond"]["justification"] = json!("prueba de carga del proyecto");
    }));
    assert_eq!(
        bond_assumptions(&r)[0].3,
        "dato del documento; justificación del documento: prueba de carga del proyecto"
    );
}

#[test]
fn table_6_is_a_reference_with_the_q_u_of_its_row_the_citation_and_the_justification() {
    let with_table = |justification: Option<&str>| {
        report(&base(|d| {
            d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "medium_dense", Some(20));
            if let Some(text) = justification {
                d["anchors"]["bond"]["justification"] = json!(text);
            }
        }))
    };
    let (id, value, kind, source) = bond_assumptions(&with_table(None)).remove(0);
    assert_eq!(id, "bond_transfer");
    assert_eq!(value, json!(145.0), "arena medianamente densa: 145 kN/m");
    assert_eq!(kind, "reference");
    assert_eq!(
        source,
        "FHWA-IF-99-015 (GEC 4), §5.3.6, tabla 6, suelo \"sand\", densidad \"medium_dense\""
    );
    assert!(source.starts_with(TABLE6_SOURCE));
    let (_, _, _, source) =
        bond_assumptions(&with_table(Some("ensayo de arrancamiento en el sitio"))).remove(0);
    assert_eq!(
        source,
        "FHWA-IF-99-015 (GEC 4), §5.3.6, tabla 6, suelo \"sand\", densidad \"medium_dense\"; justificación del documento: ensayo de arrancamiento en el sitio"
    );
}

#[test]
fn by_stratum_is_given_as_the_text_per_stratum_with_the_justification_when_there_is_one() {
    let by_stratum = |justification: Option<&str>| {
        report(&base(|d| {
            let bond = d["anchors"]["bond"].as_object_mut().unwrap();
            bond.remove("ultimate_transfer");
            bond.insert("by_stratum".into(), json!(true));
            if let Some(text) = justification {
                bond.insert("justification".into(), json!(text));
            }
            d["ground"]["strata"][0]["bond_ultimate_transfer"] = json!(60.0);
        }))
    };
    assert_eq!(
        bond_assumptions(&by_stratum(None)),
        [(
            "bond_transfer".into(),
            json!("por estrato"),
            "given".into(),
            "dato del documento por estrato (ground.strata[].bond_ultimate_transfer)".into()
        )]
    );
    assert_eq!(
        bond_assumptions(&by_stratum(Some("sondeos S-1 a S-4")))[0].3,
        "dato del documento por estrato (ground.strata[].bond_ultimate_transfer); justificación del documento: sondeos S-1 a S-4"
    );
}

#[test]
fn a_table_without_a_row_is_rejected_by_the_validation_with_the_path_of_the_field() {
    // `sin fila en la tabla 6` is the defensive text of the assumption (unit test in `report.rs`): a document never reaches it.
    let text = serde_json::to_string(&base(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "hard", None);
    }))
    .unwrap();
    match ogs_wall::parse(&text).and_then(|doc| match doc {
        ogs_wall::model::Document::AnchoredWall(doc) => doc.validate(),
        _ => panic!("se esperaba un anchored_wall"),
    }) {
        Err(ogs_wall::WallError::InvalidDocument { path, message }) => {
            assert_eq!(path, "anchors.bond.ultimate_transfer");
            assert!(message.contains("tabla 6"), "{message}");
        }
        other => panic!("se esperaba InvalidDocument, llegó {other:?}"),
    }
}

// --- E12-2: the rows with their own q_u, `by_stratum` or `justification` ------------------------------------------------------

#[test]
fn a_row_with_its_own_q_u_adds_bond_transfer_row_after_bond_transfer_in_the_order_of_the_rows() {
    let r = report(&base(|d| {
        d["anchors"]["rows"][0]["bond"] = json!({"ultimate_transfer": 150.0});
        d["anchors"]["rows"][2]["bond"] =
            json!({"ultimate_transfer": table("sand_and_gravel", "dense", None)});
    }));
    let found = bond_assumptions(&r);
    let ids: Vec<&str> = found.iter().map(|a| a.0.as_str()).collect();
    assert_eq!(
        ids,
        [
            "bond_transfer",
            "bond_transfer_row_1",
            "bond_transfer_row_3"
        ]
    );
    assert_eq!(
        found[1],
        (
            "bond_transfer_row_1".into(),
            json!(150.0),
            "given".into(),
            "fila 1: dato del documento".into()
        )
    );
    assert_eq!(
        found[2],
        (
            "bond_transfer_row_3".into(),
            json!(290.0),
            "reference".into(),
            "fila 3: FHWA-IF-99-015 (GEC 4), §5.3.6, tabla 6, suelo \"sand_and_gravel\", densidad \"dense\"".into()
        )
    );
    // The common one stays as it was, and a row that changes nothing about q_u adds nothing.
    assert_eq!(found[0].3, "dato del documento");
    let r = report(&base(|d| {
        d["anchors"]["rows"][1]["bond"] = json!({"factor_of_safety": 2.5, "max_length": 20.0});
    }));
    assert_eq!(bond_assumptions(&r).len(), 1);
}

#[test]
fn a_row_with_its_own_justification_applies_the_rules_to_the_merged_bond() {
    // Only the justification: the q_u is the common one (a table) and the text is the row's, with its prefix.
    let r = report(&base(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "dense", None);
        d["anchors"]["bond"]["justification"] = json!("texto común");
        d["anchors"]["rows"][1]["bond"] = json!({"justification": "ensayo de la fila 2"});
    }));
    let found = bond_assumptions(&r);
    assert_eq!(found.len(), 2);
    assert_eq!(
        found[0].3,
        "FHWA-IF-99-015 (GEC 4), §5.3.6, tabla 6, suelo \"sand\", densidad \"dense\"; justificación del documento: texto común"
    );
    assert_eq!(found[1].0, "bond_transfer_row_2");
    assert_eq!(found[1].1, json!(190.0));
    assert_eq!(found[1].2, "reference");
    assert_eq!(
        found[1].3,
        "fila 2: FHWA-IF-99-015 (GEC 4), §5.3.6, tabla 6, suelo \"sand\", densidad \"dense\"; justificación del documento: ensayo de la fila 2"
    );
}

#[test]
fn a_row_with_by_stratum_of_its_own_says_per_stratum_and_a_row_with_a_number_over_a_common_by_stratum_says_the_number()
 {
    let r = report(&base(|d| {
        let bond = d["anchors"]["bond"].as_object_mut().unwrap();
        bond.remove("ultimate_transfer");
        bond.insert("by_stratum".into(), json!(true));
        d["ground"]["strata"][0]["bond_ultimate_transfer"] = json!(60.0);
        d["anchors"]["rows"][0]["bond"] =
            json!({"by_stratum": true, "justification": "sondeo S-2"});
        d["anchors"]["rows"][2]["bond"] = json!({"by_stratum": false, "ultimate_transfer": 175.0});
    }));
    let found = bond_assumptions(&r);
    let ids: Vec<&str> = found.iter().map(|a| a.0.as_str()).collect();
    assert_eq!(
        ids,
        [
            "bond_transfer",
            "bond_transfer_row_1",
            "bond_transfer_row_3"
        ]
    );
    assert_eq!(found[0].1, json!("por estrato"));
    assert_eq!(found[1].1, json!("por estrato"));
    assert_eq!(found[1].2, "given");
    assert_eq!(
        found[1].3,
        "fila 1: dato del documento por estrato (ground.strata[].bond_ultimate_transfer); justificación del documento: sondeo S-2"
    );
    assert_eq!(
        found[2],
        (
            "bond_transfer_row_3".into(),
            json!(175.0),
            "given".into(),
            "fila 3: dato del documento".into()
        )
    );
}

#[test]
fn the_assumptions_of_the_rows_go_before_the_ones_of_basal() {
    let r = report(&base(|d| {
        d["ground"]["strata"][0]["undrained_strength"] = json!(40.0);
        d["ground"]["strata"][1]["undrained_strength"] = json!(60.0);
        d["basal"] = json!({"method": "das_chang", "width": 12.0, "condition": "temporary"});
        d["anchors"]["rows"][1]["bond"] = json!({"ultimate_transfer": 130.0});
    }));
    let ids: Vec<&str> = r["assumptions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a["id"].as_str().unwrap())
        .collect();
    assert_eq!(
        &ids[..6],
        [
            "apparent_envelope",
            "surcharge_coefficient",
            "water_pressure",
            "cohesion",
            "bond_transfer",
            "bond_transfer_row_2"
        ]
    );
    assert_eq!(ids[6], "basal_method");
}

// --- The invariant: the fifth assumption of every 0.3 report is `bond_transfer` ---------------------------------------------

#[test]
fn the_fifth_assumption_of_every_0_3_report_is_bond_transfer() {
    let rows: Value = serde_json::from_str(ROWS).unwrap();
    let neutrality: Value = serde_json::from_str(NEUTRALITY).unwrap();
    let mut documents: Vec<(String, Value)> = rows["cases"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| (c["id"].as_str().unwrap().to_string(), c["input"].clone()))
        .collect();
    documents.extend(
        neutrality
            .as_object()
            .unwrap()
            .iter()
            .map(|(id, c)| (id.clone(), c["input"].clone())),
    );
    documents.push(("mb3a_base".into(), base(|_| {})));
    assert!(documents.len() >= 150, "{} documentos", documents.len());
    for (id, doc) in &documents {
        let r = report(doc);
        let ids: Vec<&str> = r["assumptions"]
            .as_array()
            .unwrap()
            .iter()
            .map(|a| a["id"].as_str().unwrap())
            .collect();
        assert_eq!(ids[4], "bond_transfer", "{id}");
        assert_eq!(
            ids.iter().filter(|x| **x == "bond_transfer").count(),
            1,
            "{id}"
        );
        // The ones of the rows come right after, in the order of the rows, one per row with data of its own.
        let own: Vec<String> = doc["anchors"]["rows"]
            .as_array()
            .unwrap()
            .iter()
            .enumerate()
            .filter(|(_, row)| {
                row.get("bond").is_some_and(|b| {
                    b.get("ultimate_transfer").is_some()
                        || b.get("by_stratum").is_some()
                        || b.get("justification").is_some()
                })
            })
            .map(|(i, _)| format!("bond_transfer_row_{}", i + 1))
            .collect();
        assert_eq!(&ids[5..5 + own.len()], own, "{id}");
        assert!(
            ids[5 + own.len()..]
                .iter()
                .all(|x| !x.starts_with("bond_transfer")),
            "{id}"
        );
        assert_eq!(
            doc["version"], "0.3",
            "{id}: el invariante es de los informes 0.3"
        );
    }
}

// --- E12-3: `bond_density_mismatch` ----------------------------------------------------------------------------------------------

#[test]
fn a_common_table_with_n_outside_the_range_warns_once_with_the_common_path() {
    // Dense sand: N from 31 to 50. The three rows take the common table: one warning, not three.
    let r = report(&base(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "dense", Some(20));
    }));
    assert_eq!(
        mismatches(&r),
        [(COMMON_PATH.to_string(), text(20, 31, 50, "dense", "sand"))]
    );
}

#[test]
fn n_inside_the_range_without_n_and_a_number_do_not_warn_and_the_limits_are_inside() {
    for n in [31, 40, 50] {
        let r = report(&base(|d| {
            d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "dense", Some(n));
        }));
        assert!(mismatches(&r).is_empty(), "N = {n}");
    }
    for n in [30, 51] {
        let r = report(&base(|d| {
            d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "dense", Some(n));
        }));
        assert_eq!(mismatches(&r).len(), 1, "N = {n}");
    }
    let r = report(&base(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "dense", None);
    }));
    assert!(mismatches(&r).is_empty(), "tabla sin spt_n");
    assert!(
        mismatches(&report(&base(|_| {}))).is_empty(),
        "q_u numérico"
    );
    // A decimal that is a whole number is the same count and the text shows `25`, not `25.0`.
    let r = report(&base(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] =
            json!({"table": "fhwa_table_6", "soil": "sand", "density": "loose", "spt_n": 25.0});
    }));
    assert_eq!(mismatches(&r)[0].1, text(25, 4, 10, "loose", "sand"));
}

#[test]
fn a_row_with_its_own_table_warns_with_the_path_of_the_row_and_the_common_one_stays_quiet_if_no_row_uses_it()
 {
    let r = report(&base(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "dense", Some(20)); // fuera, pero ninguna fila la usa
        d["anchors"]["rows"][0]["bond"] = json!({"ultimate_transfer": 120.0});
        d["anchors"]["rows"][1]["bond"] =
            json!({"ultimate_transfer": table("silt_clay_low_plasticity", "stiff", Some(25))});
        d["anchors"]["rows"][2]["bond"] =
            json!({"ultimate_transfer": table("sand_and_silt", "loose", Some(6))}); // dentro
    }));
    assert_eq!(
        mismatches(&r),
        [(
            row_path(1),
            text(25, 10, 20, "stiff", "silt_clay_low_plasticity")
        )]
    );
    // With one row on the common table, the common warning comes out (once) before the one of the row.
    let r = report(&base(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "dense", Some(20));
        d["anchors"]["rows"][0]["bond"] = json!({"ultimate_transfer": 120.0});
        d["anchors"]["rows"][1]["bond"] =
            json!({"ultimate_transfer": table("sand_and_silt", "loose", Some(30))});
    }));
    assert_eq!(
        mismatches(&r),
        [
            (COMMON_PATH.to_string(), text(20, 31, 50, "dense", "sand")),
            (row_path(1), text(30, 4, 10, "loose", "sand_and_silt")),
        ]
    );
}

#[test]
fn a_table_that_no_row_uses_or_a_by_stratum_common_bond_does_not_warn_for_the_common_path() {
    let r = report(&base(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "dense", Some(20));
        d["anchors"]["rows"][0]["bond"] = json!({"ultimate_transfer": 120.0});
        d["anchors"]["rows"][1]["bond"] = json!({"ultimate_transfer": 120.0});
        d["anchors"]["rows"][2]["bond"] = json!({"ultimate_transfer": 120.0});
    }));
    assert!(mismatches(&r).is_empty());
    let r = report(&base(|d| {
        let bond = d["anchors"]["bond"].as_object_mut().unwrap();
        bond.remove("ultimate_transfer");
        bond.insert("by_stratum".into(), json!(true));
        d["ground"]["strata"][0]["bond_ultimate_transfer"] = json!(60.0);
        d["anchors"]["rows"][1]["bond"] =
            json!({"by_stratum": false, "ultimate_transfer": table("sand", "loose", Some(50))});
    }));
    // Only the row that has a table of its own warns.
    assert_eq!(mismatches(&r).len(), 1);
    assert_eq!(mismatches(&r)[0].0, row_path(1));
}

#[test]
fn the_warnings_come_in_the_order_of_the_contract_with_the_ones_of_the_rows() {
    // `rows-spt-01` of the fixture: the common table (loose sand, N = 20) and the one of row 2 are outside the range and the
    // bulb of row 1 goes through the fill. Row 1 also takes its own table so that its group has two warnings.
    let mut doc = fixture_input("rows-spt-01");
    doc["anchors"]["rows"][0]["bond"] =
        json!({"ultimate_transfer": table("sand", "loose", Some(20))});
    let r = report(&doc);
    let order: Vec<(String, String)> = r["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| {
            (
                w["code"].as_str().unwrap().to_string(),
                w["path"].as_str().unwrap().to_string(),
            )
        })
        .collect();
    let at = |code: &str, path: &str| {
        order
            .iter()
            .position(|(c, p)| c == code && p == path)
            .unwrap_or_else(|| panic!("falta {code} en {path}: {order:?}"))
    };
    let common = at(MISMATCH, COMMON_PATH);
    let row0 = at(MISMATCH, &row_path(0));
    let weak0 = at("bond_in_weak_stratum", "anchors.rows[0]");
    let row1 = at(MISMATCH, &row_path(1));
    // The rows 1 and 2... row 3 (index 2) takes the common table.
    assert!(common < row0 && row0 < weak0 && weak0 < row1, "{order:?}");
    // The common one goes after the fixed warnings of A and before every warning of the rows; the closing one stays last.
    assert_eq!(order[0].0, "embedment_not_checked");
    assert_eq!(order[1].0, "stability_below_subgrade_not_checked");
    assert_eq!(common, 2, "{order:?}");
    assert_eq!(order.last().unwrap().0, "structural_checks_not_covered");
    assert_eq!(
        mismatches(&r).len(),
        3,
        "el común, la fila 1 y la fila 2: {order:?}"
    );
}

#[test]
fn the_common_warning_goes_after_water_table_below_subgrade() {
    let r = report(&base(|d| {
        d["ground"]["water"] = json!({"table_depth": 10.0}); // z_w ≥ H: el aviso del agua
        d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "loose", Some(20));
    }));
    let codes: Vec<&str> = r["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w["code"].as_str().unwrap())
        .collect();
    let water = codes
        .iter()
        .position(|c| *c == "water_table_below_subgrade")
        .expect("el aviso del agua");
    assert_eq!(codes[water + 1], MISMATCH, "{codes:?}");
}

#[test]
fn the_warning_changes_nothing_else_of_the_report_and_not_the_feasibility() {
    // The same document with and without `spt_n`: the report is the same except for the warning.
    for (max_length, feasible) in [(40.0, true), (4.6, false)] {
        let make = |spt_n: Option<u32>| {
            report(&base(|d| {
                d["anchors"]["bond"]["ultimate_transfer"] = table("sand", "loose", spt_n);
                d["anchors"]["bond"]["max_length"] = json!(max_length);
            }))
        };
        let (out, without) = (make(Some(20)), make(None));
        assert_eq!(mismatches(&out).len(), 1);
        let rows_feasible = out["rows"]
            .as_array()
            .unwrap()
            .iter()
            .all(|row| row["feasible"] == true);
        assert_eq!(rows_feasible, feasible);
        let mut stripped = out.clone();
        stripped["warnings"]
            .as_array_mut()
            .unwrap()
            .retain(|w| w["code"] != MISMATCH);
        assert_eq!(stripped, without, "máx. {max_length}");
    }
}

#[test]
fn the_documents_of_the_fixture_for_the_limits_do_not_warn() {
    let r = report(&fixture_input("rows-spt-03"));
    assert!(mismatches(&r).is_empty());
    let r = report(&fixture_input("rows-spt-02"));
    assert_eq!(
        mismatches(&r),
        [
            (row_path(0), text(30, 31, 50, "dense", "sand_and_gravel")),
            (
                row_path(2),
                text(21, 10, 20, "stiff", "silt_clay_low_plasticity")
            ),
        ]
    );
}
