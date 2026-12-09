//! MB3-BF, H-B-04 (MB3-E5): the strands are `⌈DL / (0,6·SMTS)⌉`, and a test tells 0,6 from 0,8·SMTS.
//!
//! The strand test of the rows over FHWA example 1 gives the same count with 0,8·SMTS (with that factor it passes): here
//! the loads are chosen so that the `ceil` of 0,6·SMTS and the one of 0,8·SMTS differ.

use ogs_wall::anchored::rows::{self, Designed};
use ogs_wall::anchored::{loads, pressure};
use ogs_wall::anchors::strands;
use ogs_wall::model::Document;
use ogs_wall::parse;
use serde_json::{Value, json};

const SMTS: f64 = 260.7;
const BASE: &str = include_str!("data/mb3a_base.ogw.json");

#[test]
fn the_strands_use_06_smts_and_not_08_smts() {
    // (load, strands with 0,6·SMTS, strands that 0,8·SMTS would give).
    for (dl, with_06, with_08) in [
        (160.0, 2, 1),
        (200.0, 2, 1),
        (400.0, 3, 2),
        (500.0, 4, 3),
        (800.0, 6, 4),
    ] {
        assert_eq!(strands(dl, SMTS), with_06, "dl = {dl}");
        assert_eq!((dl / (0.8 * SMTS)).ceil() as u32, with_08, "dl = {dl}");
        assert_ne!(with_06, with_08);
    }
}

#[test]
fn the_ceil_cuts_at_06_smts_and_only_the_rounding_residue_is_forgiven() {
    let working = 0.6 * SMTS;
    for n in 1..=6u32 {
        let exact = f64::from(n) * working;
        // A load of exactly `n` strands does not ask for another one (the residue of 1e-12 of the cut, M12).
        assert_eq!(strands(exact, SMTS), n);
        assert_eq!(strands(exact * (1.0 + 1e-15), SMTS), n);
        // A hair more than `n` does, so the divisor is 0,6·SMTS and not 0,61 or 0,59.
        assert_eq!(strands(exact * (1.0 + 1e-6), SMTS), n + 1);
        assert_eq!(strands(exact * (1.0 - 1e-6), SMTS), n);
    }
}

fn designed(mutate: impl FnOnce(&mut Value)) -> Designed {
    let mut doc: Value = serde_json::from_str(BASE).expect("el ejemplo es JSON");
    mutate(&mut doc);
    let Document::AnchoredWall(doc) = parse(&doc.to_string()).expect("el documento se lee") else {
        panic!("se esperaba un anchored_wall");
    };
    doc.validate().expect("el documento es válido");
    let model = pressure::Model::from_document(&doc);
    let c = pressure::components(&model);
    let tributary = loads::tributary(&c.total, model.height, &model.rows);
    let hinge = loads::hinge(&c.total, model.height, &model.rows);
    rows::design(&doc, &tributary.anchors, &hinge.anchors).expect("las filas se diseñan")
}

#[test]
fn the_rows_report_the_strands_of_06_smts_for_loads_where_08_gives_another_count() {
    let mut distinguished = 0;
    for spacing in [1.5, 2.5, 3.5, 5.0] {
        let r = designed(|d| {
            d["anchors"]["spacing"] = json!(spacing);
            d["anchors"]["rows"] = json!([{"depth": 2.0}, {"depth": 5.0}, {"depth": 8.0}]);
        });
        for row in &r.rows {
            let n = row.strands.expect("un torón");
            let by_06 = ((row.design_load / (0.6 * SMTS)) - 1e-12).ceil();
            let by_08 = ((row.design_load / (0.8 * SMTS)) - 1e-12).ceil();
            assert_eq!(
                f64::from(n),
                by_06,
                "s = {spacing}, DL = {}",
                row.design_load
            );
            if by_06 != by_08 {
                distinguished += 1;
            }
        }
    }
    assert!(
        distinguished >= 6,
        "solo {distinguished} filas distinguen 0,6 de 0,8"
    );
}
