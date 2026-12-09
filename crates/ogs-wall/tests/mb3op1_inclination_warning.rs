//! MB3-OP1 (contract MB3-E9 E-8, finding O-P1): the warning `anchor_inclination_below_practice`, one per row with θ < 10°.
//!
//! It does not change the feasibility. The path is the field θ comes from: `anchors.rows[i].inclination` when the row has its
//! own θ, `anchors.inclination` when it takes the common one. In the walk of the rows it comes after the
//! `bond_in_weak_stratum` and the `row_not_feasible` of that row. The text is the contract's, with `dec(θ, 1)`.

use ogs_wall::anchored::rows::{self, Designed};
use ogs_wall::anchored::{loads, pressure};
use ogs_wall::model::Document;
use ogs_wall::parse;
use ogs_wall::report::{Warning, WarningCode};
use serde_json::{Value, json};

const FHWA_V03: &str = include_str!("data/mb3a_fhwa_ejemplo_1.ogw.json");
const CODE: &str = "anchor_inclination_below_practice";

/// The FHWA example with `rows` (the rows as written), the common θ (`None`: without it) and the cover.
fn wall(rows: Value, common: Option<f64>, min_cover: f64) -> String {
    let mut doc: Value = serde_json::from_str(FHWA_V03).expect("el ejemplo es JSON");
    doc["anchors"]["rows"] = rows;
    match common {
        Some(theta) => doc["anchors"]["inclination"] = json!(theta),
        None => {
            doc["anchors"]
                .as_object_mut()
                .unwrap()
                .remove("inclination");
        }
    }
    doc["anchors"]["min_cover"] = json!(min_cover);
    // No maximum bond length in the way: the only reason a row can have here is the cover.
    doc["anchors"]["bond"]["max_length"] = json!(200.0);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

fn designed(text: &str) -> Designed {
    let doc = match parse(text).expect("el documento se lee") {
        Document::AnchoredWall(doc) => {
            doc.validate().expect("el documento es válido");
            doc
        }
        _ => panic!("se esperaba un anchored_wall"),
    };
    let model = pressure::Model::from_document(&doc);
    let c = pressure::components(&model);
    let tributary = loads::tributary(&c.total, model.height, &model.rows);
    let hinge = loads::hinge(&c.total, model.height, &model.rows);
    rows::design(&doc, &tributary.anchors, &hinge.anchors).expect("las filas se diseñan")
}

fn low(warnings: &[Warning]) -> Vec<&Warning> {
    warnings
        .iter()
        .filter(|w| w.code == WarningCode::AnchorInclinationBelowPractice)
        .collect()
}

/// The text of the contract for row `row` (1-based) with `θ` written as in the engine (comma, one decimal).
fn text(row: usize, theta: &str) -> String {
    format!(
        "fila {row}: θ = {theta}° está por debajo de la práctica habitual (10° a 45°; GEC 4 recomienda 15° a 30° \
         para la inyección): con un anclaje casi horizontal el recubrimiento exige tramos libres muy largos"
    )
}

#[test]
fn the_code_of_the_warning_is_the_contracts() {
    let v = serde_json::to_value(WarningCode::AnchorInclinationBelowPractice).unwrap();
    assert_eq!(v, json!(CODE));
}

#[test]
fn a_row_with_its_own_theta_below_10_warns_with_the_path_of_the_row() {
    let r = designed(&wall(
        json!([{"depth": 2.5, "inclination": 9.9}, {"depth": 6.25, "inclination": 20.0}]),
        None,
        0.0,
    ));
    let w = low(&r.warnings);
    assert_eq!(w.len(), 1);
    assert_eq!(w[0].path, "anchors.rows[0].inclination");
    assert_eq!(w[0].message, text(1, "9,9"));
}

#[test]
fn rows_with_the_common_theta_below_10_warn_one_per_row_with_the_common_path() {
    let r = designed(&wall(
        json!([{"depth": 2.5}, {"depth": 6.25}]),
        Some(9.9),
        0.0,
    ));
    let w = low(&r.warnings);
    assert_eq!(w.len(), 2);
    for (i, w) in w.iter().enumerate() {
        assert_eq!(w.path, "anchors.inclination");
        assert_eq!(w.message, text(i + 1, "9,9"));
    }
}

#[test]
fn each_row_takes_the_path_of_the_origin_of_its_own_theta() {
    // The common θ is 5° and the second row brings 30°: only the first warns, with the common path; the other way round,
    // only the second, with its own.
    let r = designed(&wall(
        json!([{"depth": 2.5}, {"depth": 6.25, "inclination": 30.0}]),
        Some(5.0),
        0.0,
    ));
    let w = low(&r.warnings);
    assert_eq!(w.len(), 1);
    assert_eq!(
        (w[0].path.as_str(), w[0].message.as_str()),
        ("anchors.inclination", text(1, "5,0").as_str())
    );
    let r = designed(&wall(
        json!([{"depth": 2.5}, {"depth": 6.25, "inclination": 5.0}]),
        Some(30.0),
        0.0,
    ));
    let w = low(&r.warnings);
    assert_eq!(w.len(), 1);
    assert_eq!(
        (w[0].path.as_str(), w[0].message.as_str()),
        ("anchors.rows[1].inclination", text(2, "5,0").as_str())
    );
}

#[test]
fn the_edge_is_10_degrees_with_the_text_rounded_but_not_the_threshold() {
    for theta in [10.0, 10.0 + 1e-9, 45.0] {
        let r = designed(&wall(
            json!([{"depth": 2.5, "inclination": theta}]),
            None,
            0.0,
        ));
        assert!(low(&r.warnings).is_empty(), "θ = {theta}");
    }
    let just_below = 10.0 - 1e-9;
    let r = designed(&wall(
        json!([{"depth": 2.5, "inclination": just_below}]),
        None,
        0.0,
    ));
    let w = low(&r.warnings);
    assert_eq!(w.len(), 1, "θ = 10 − 1e-9 está por debajo");
    assert_eq!(
        w[0].message,
        text(1, "10,0"),
        "el texto redondea; el umbral no"
    );
}

#[test]
fn a_horizontal_row_warns_and_the_feasibility_does_not_change() {
    // θ = 0 with `min_cover` 0: the row is feasible and warns; with a cover it cannot reach, `cover_below_min` is its
    // reason as ever, and the warning comes after the `row_not_feasible` of the row.
    let r = designed(&wall(
        json!([{"depth": 2.5, "inclination": 0.0}]),
        None,
        0.0,
    ));
    assert!(r.rows[0].feasible && r.rows[0].reasons.is_empty());
    let w = low(&r.warnings);
    assert_eq!(w.len(), 1);
    assert_eq!(w[0].message, text(1, "0,0"));

    let r = designed(&wall(
        json!([{"depth": 2.5, "inclination": 0.0}]),
        None,
        4.5,
    ));
    assert!(!r.rows[0].feasible);
    let codes: Vec<WarningCode> = r.warnings.iter().map(|w| w.code).collect();
    assert_eq!(
        codes,
        [
            WarningCode::RowNotFeasible,
            WarningCode::AnchorInclinationBelowPractice
        ]
    );
}

#[test]
fn two_low_rows_warn_in_the_order_of_the_rows_and_stay_feasible() {
    // Two rows with θ = 9,9° and a cover of 0: both are feasible (the warning is not a reason) and nothing else warns.
    let r = designed(&wall(
        json!([{"depth": 2.5, "inclination": 9.9}, {"depth": 6.25, "inclination": 9.9}]),
        None,
        0.0,
    ));
    assert!(r.rows.iter().all(|row| row.feasible));
    let codes: Vec<WarningCode> = r.warnings.iter().map(|w| w.code).collect();
    assert_eq!(
        codes,
        [
            WarningCode::AnchorInclinationBelowPractice,
            WarningCode::AnchorInclinationBelowPractice
        ]
    );
    assert_eq!(r.warnings[1].path, "anchors.rows[1].inclination");
    assert_eq!(r.warnings[1].message, text(2, "9,9"));
}

#[test]
fn the_whole_report_carries_the_warning_in_its_json() {
    let input = wall(
        json!([{"depth": 2.5, "inclination": 9.9}, {"depth": 6.25}]),
        Some(30.0),
        0.0,
    );
    let report: Value =
        serde_json::from_str(&ogs_wall::design_json(&input).expect("el informe")).unwrap();
    let found: Vec<&Value> = report["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|w| w["code"] == CODE)
        .collect();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0]["path"], "anchors.rows[0].inclination");
    assert_eq!(found[0]["message"], text(1, "9,9"));
}
