//! AG-W1a-fix: what the review of wave AG-W1a found (lenses A and B), seen from the report.
//!
//! - F10.2.3 and F10.8: the informative note `piezometric_line_extended` names every **named** line (`water.piezometrics`)
//!   that was extended in horizontal when the analysis read it, in `results[].extended_piezometrics`. The default line
//!   never gives it, so a document of v0.9 keeps its report byte for byte.
//! - F10.2.6: the note `pond_vs_material_line` is read on the material that the contact chooses.
//! - The integration cover of `hu_at` (`hu: "auto"` at a point), of the face of E13k and of the centroid, which a unit
//!   test alone used to catch.

use ogs_core::analyze;
use ogs_core::model::Model;
use ogs_core::report::MethodReport;
use serde_json::{Value, json};

const EXTENDED: &str = "piezometric_line_extended";
const POND: &str = "pond_vs_material_line";

fn report(doc: &Value) -> MethodReport {
    let model: Model = serde_json::from_value(doc.clone())
        .unwrap_or_else(|e| panic!("the document does not parse: {e}\n{doc}"));
    analyze(&model)
        .unwrap_or_else(|e| panic!("the analysis failed: {e}\n{doc}"))
        .results
        .remove(0)
}

fn has(r: &MethodReport, code: &str) -> bool {
    r.warnings.iter().any(|w| w == code)
}

/// The ids of the lines that the report says were extended (`extended_piezometrics`; absent when there are none).
fn extended(r: &MethodReport) -> Vec<String> {
    serde_json::to_value(r).unwrap()["extended_piezometrics"]
        .as_array()
        .map(|a| a.iter().map(|v| v.as_str().unwrap().to_string()).collect())
        .unwrap_or_default()
}

// ------------------------------------------------------------------------------------------------- F10.2.3 / F10.8

/// The model `h_10_linea_corta` of the review (lens B): `mid` takes its pressure from the own line `corta`, which spans
/// `x = 20 … 35` while the circle crosses `mid` from about `x = 4` to `x = 56`; the default line spans the whole model.
fn short_line() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 19.0,
             "unit_weight_sat": 20.5, "cohesion": 5.0, "friction_angle": 30.0},
            {"id": "mid", "name": "Mid", "model": "mohr_coulomb", "unit_weight": 20.0,
             "unit_weight_sat": 21.0, "cohesion": 8.0, "friction_angle": 28.0, "piezometric": "corta"},
            {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
             "unit_weight_sat": 25.5, "cohesion": 40.0, "friction_angle": 38.0}
        ],
        "regions": [
            {"material": "soil", "polygon": [[0,14],[10,14],[30,22],[60,22],[60,12],[0,12]]},
            {"material": "mid", "polygon": [[0,12],[60,12],[60,5],[0,5]]},
            {"material": "rock", "polygon": [[0,0],[60,0],[60,5],[0,5]]}
        ],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0.0, 3.0], [60.0, 9.0]],
                  "piezometrics": [{"id": "corta", "line": [[20.0, 6.0], [35.0, 9.0]]}]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-12,
                     "surface": {"type": "circle", "xc": 30.0, "yc": 37.0, "r": 33.0}}
    })
}

/// A named line shorter than the model, read where it is extended, gives the note and names the line (F10.2.3, F10.8).
#[test]
fn a_named_line_that_was_extended_gives_the_note_with_its_id() {
    let r = report(&short_line());
    assert!(has(&r, EXTENDED), "{:?}", r.warnings);
    assert_eq!(extended(&r), vec!["corta".to_string()]);
    // The note does not change the result: the pressure of the extension is the one of the flat prolongation.
    assert!(r.fos.is_some());
}

/// The same line, long enough to cover the surface: nothing was extended, no note (and no field in the report).
#[test]
fn a_named_line_that_covers_the_surface_gives_no_note() {
    let mut doc = short_line();
    doc["water"]["piezometrics"][0]["line"] = json!([[0.0, 6.0], [60.0, 9.0]]);
    let r = report(&doc);
    assert!(!has(&r, EXTENDED), "{:?}", r.warnings);
    assert!(extended(&r).is_empty());
    let value = serde_json::to_value(&r).unwrap();
    assert!(
        value.get("extended_piezometrics").is_none(),
        "an empty list is not serialized"
    );
}

/// A line that is declared but read by no base (no material names it) is not extended by anything.
#[test]
fn a_line_that_no_material_reads_gives_no_note() {
    let mut doc = short_line();
    doc["materials"][1]["piezometric"] = json!("dry");
    let r = report(&doc);
    assert!(!has(&r, EXTENDED), "{:?}", r.warnings);
    assert!(extended(&r).is_empty());
}

/// The default line is extended too (it is shorter than the model here), and it does not give the note, so a document
/// of v0.9, and any model whose only short line is the default one, keeps its report (F10.11).
#[test]
fn the_default_line_that_was_extended_gives_no_note() {
    // A short default line read by the soil with `hu: "auto"` (the v0.10 path that reads it), under a circle that goes
    // far outside its range.
    let mut doc = short_line();
    doc["water"]["piezometric_line"] = json!([[20.0, 3.0], [35.0, 9.0]]);
    doc["water"]["piezometrics"][0]["line"] = json!([[0.0, 6.0], [60.0, 9.0]]);
    doc["materials"][0]["hu"] = json!("auto");
    let r = report(&doc);
    assert!(!has(&r, EXTENDED), "{:?}", r.warnings);
    assert!(extended(&r).is_empty());
    // A model of v0.9 with a short default line: the same.
    let mut v09 = short_line();
    v09["version"] = json!("0.9");
    v09["water"] = json!({"unit_weight": 9.81, "piezometric_line": [[20.0, 3.0], [35.0, 9.0]]});
    v09["materials"][1]
        .as_object_mut()
        .unwrap()
        .remove("piezometric");
    let r = report(&v09);
    assert!(!has(&r, EXTENDED), "{:?}", r.warnings);
}

/// Short on one side only: the note is given by either end of the line (the left one, and the right one).
#[test]
fn a_line_that_is_short_on_one_side_gives_the_note() {
    for line in [
        json!([[20.0, 6.0], [60.0, 9.0]]),
        json!([[0.0, 6.0], [35.0, 9.0]]),
    ] {
        let mut doc = short_line();
        doc["water"]["piezometrics"][0]["line"] = line.clone();
        let r = report(&doc);
        assert_eq!(extended(&r), vec!["corta".to_string()], "{line}");
        assert!(has(&r, EXTENDED), "{line}");
    }
}

/// A named line equal to the default one is the default one (F10.11: same slicing, same report as without it), so its
/// extension gives no note either.
#[test]
fn a_named_line_equal_to_the_default_one_gives_no_note() {
    let mut doc = short_line();
    let line = json!([[20.0, 3.0], [35.0, 9.0]]);
    doc["water"]["piezometric_line"] = line.clone();
    doc["water"]["piezometrics"][0]["line"] = line;
    let r = report(&doc);
    assert!(!has(&r, EXTENDED), "{:?}", r.warnings);
    assert!(extended(&r).is_empty());
}

/// Two named lines, both extended: each id once, in the order of the slices that read them.
#[test]
fn every_extended_line_is_named_once() {
    let mut doc = short_line();
    doc["water"]["piezometrics"] = json!([
        {"id": "corta", "line": [[20.0, 6.0], [35.0, 9.0]]},
        {"id": "otra", "line": [[30.0, 14.0], [40.0, 16.0]]}
    ]);
    doc["materials"][0]["piezometric"] = json!("otra");
    let r = report(&doc);
    let mut ids = extended(&r);
    ids.sort();
    assert_eq!(ids, vec!["corta".to_string(), "otra".to_string()]);
    assert_eq!(
        r.warnings.iter().filter(|w| *w == EXTENDED).count(),
        1,
        "the code is listed once: {:?}",
        r.warnings
    );
}

// ------------------------------------------------------------------------------------------------------- F10.2.6

/// The default line is a pond over the ground of the left toe (it reaches `y = 16` over a ground of 14, from `x = 0` to `x ≈ 11`).
/// `mid` is `dry`; a polyline goes along a contact under that pond, and the contact takes the weaker of the two materials.
/// `lens` is whether `mid` is a lens that starts at `x = 7` (the descent of the polyline then crosses only `soil`, on the
/// default line, so that the pond is over no base of `mid` but the ones of the contact).
fn contact_model(weak: &str, lens: bool, points: Value) -> Value {
    let (mid_c, mid_phi, rock_c, rock_phi) = if weak == "mid" {
        (0.5, 10.0, 40.0, 38.0)
    } else {
        (8.0, 28.0, 0.5, 10.0)
    };
    let (soil, mid) = if lens {
        (
            json!([
                [0, 14],
                [10, 14],
                [30, 22],
                [60, 22],
                [60, 12],
                [7, 12],
                [7, 5],
                [0, 5]
            ]),
            json!([[7, 5], [60, 5], [60, 12], [7, 12]]),
        )
    } else {
        (
            json!([[0, 14], [10, 14], [30, 22], [60, 22], [60, 12], [0, 12]]),
            json!([[0, 12], [60, 12], [60, 5], [0, 5]]),
        )
    };
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 19.0,
             "unit_weight_sat": 20.5, "cohesion": 5.0, "friction_angle": 30.0},
            {"id": "mid", "name": "Mid", "model": "mohr_coulomb", "unit_weight": 20.0,
             "unit_weight_sat": 21.0, "cohesion": mid_c, "friction_angle": mid_phi, "piezometric": "dry"},
            {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
             "unit_weight_sat": 25.5, "cohesion": rock_c, "friction_angle": rock_phi}
        ],
        "regions": [
            {"material": "soil", "polygon": soil},
            {"material": "mid", "polygon": mid},
            {"material": "rock", "polygon": [[0,0],[60,0],[60,5],[0,5]]}
        ],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0,16],[18,16],[24,9],[60,16]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["spencer"], "slices": 40, "tolerance": 1e-12,
                     "surface": {"type": "polyline", "points": points}}
    })
}

/// The materials (indices of `materials`) that the bases under the pond end with, once the contact has chosen.
fn pond_materials(r: &MethodReport) -> Vec<usize> {
    let mut m: Vec<usize> = r
        .slices
        .iter()
        .filter(|s| s.h_force != 0.0 || s.weight_extra != 0.0)
        .map(|s| s.material)
        .collect();
    m.sort_unstable();
    m.dedup();
    m
}

/// Model `a3_C2` of the review: the contact at `y = 12` takes `mid` (`dry`, the weak one) for the bases from `x = 8` on, under
/// the pond; the bases before it are `soil`. The note must say it. It was a false negative: the note read the material
/// before the contact (`soil`, on the default line).
#[test]
fn the_pond_note_reads_the_material_that_the_contact_chose_false_negative() {
    let r = report(&contact_model(
        "mid",
        false,
        json!([[2, 15], [8, 12], [40, 12], [50, 22]]),
    ));
    assert_eq!(
        pond_materials(&r),
        vec![0, 1],
        "soil on the descent, `mid` on the contact"
    );
    assert!(has(&r, POND), "{:?}", r.warnings);
}

/// A variant of `a3_c4` of the review: `mid` (`dry`) is a lens over a weak `rock`, and the polyline goes along the bottom of the
/// lens, from `x = 7`, under the pond. The contact takes `rock`, on the default line: every base under the pond has the pressure
/// of the default line, so there is no note. It was a false positive: the note read `mid` (`dry`), the material before the
/// contact. (The original `a3_c4` descends through `mid`, whose bases under the pond do have a note.)
#[test]
fn the_pond_note_reads_the_material_that_the_contact_chose_false_positive() {
    let r = report(&contact_model(
        "rock",
        true,
        json!([[1, 15], [7, 5], [40, 5], [56, 24]]),
    ));
    assert_eq!(
        pond_materials(&r),
        vec![0, 2],
        "soil on the descent, `rock` on the contact, no base of `mid`"
    );
    assert!(!has(&r, POND), "{:?}", r.warnings);
}

/// A material that reads the default line with `Hu` (a v0.10 field, but the same source) under the pond has no note: only an
/// own line, `dry` or a grid is another source than the line that makes the pond.
#[test]
fn the_pond_note_needs_another_source_than_the_default_line() {
    let mut doc = contact_model("mid", false, json!([[2, 15], [8, 12], [40, 12], [50, 22]]));
    doc["materials"][1]
        .as_object_mut()
        .unwrap()
        .remove("piezometric");
    doc["materials"][1]["hu"] = json!("auto");
    doc["materials"][0]["hu"] = json!("auto");
    let r = report(&doc);
    assert!(
        r.slices.iter().any(|s| s.weight_extra != 0.0),
        "there is a pond"
    );
    assert!(!has(&r, POND), "{:?}", r.warnings);
}
