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

// ------------------------------------------------------------------------------------------------------------ B-04
//
// The cover of three consumers that only a unit test in `slicer.rs` used to catch (the review of lens B mutated them and
// no integration test noticed): the water of the face of E13k (`point_water`, rule «v0.9» in `face_side`), the centroid of
// the weight (`piece_level`) and `Hu = "auto"` at a point (`hu_at`: faces, reinforcements, pile).
//
// The method is that of `ag_w1a_consumers.rs`: a model X with the default line `D` and an own line `L` that every material
// names has the same report as its twin Y with `L` as the default line, and not the one of Z, which has only `D` (what a
// consumer that kept the rule of v0.9 reads). For `Hu = "auto"` the twin is the same model with the number `cos²α` of a
// straight line, which is also what a base reads (the secant of a straight line is the line itself).

const D: [[f64; 2]; 2] = [[0.0, 3.0], [60.0, 9.0]];
const L: [[f64; 2]; 2] = [[0.0, 6.0], [60.0, 16.0]];

/// A slope of 20 over a rock, a horizontal contact at `y = 5`, the circle from the soil into the rock.
fn slope() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 19.0,
             "unit_weight_sat": 20.5, "cohesion": 5.0, "friction_angle": 30.0},
            {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
             "unit_weight_sat": 25.5, "cohesion": 40.0, "friction_angle": 38.0}
        ],
        "regions": [
            {"material": "soil", "polygon": [[0,10],[10,10],[30,20],[60,20],[60,5],[0,5]]},
            {"material": "rock", "polygon": [[0,0],[60,0],[60,5],[0,5]]}
        ],
        "water": {"unit_weight": 9.81, "piezometric_line": D},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-12,
                     "surface": {"type": "circle", "xc": 30.0, "yc": 38.0, "r": 34.0}}
    })
}

/// X (own line `L` on every material, default `D`), Y (`L` as the default line) and Z (only `D`).
fn trio(edit: impl Fn(&mut Value)) -> (Value, Value, Value) {
    trio_of(slope(), edit)
}

fn trio_of(mut x: Value, edit: impl Fn(&mut Value)) -> (Value, Value, Value) {
    edit(&mut x);
    let mut y = x.clone();
    let mut z = x.clone();
    x["water"]["piezometrics"] =
        json!([{"id": "L", "line": x["water"]["piezometric_line"].clone()}]);
    x["water"]["piezometric_line"] = json!(D);
    x["water"]["piezometrics"][0]["line"] = json!(L);
    for m in x["materials"].as_array_mut().unwrap() {
        m["piezometric"] = json!("L");
    }
    y["water"]["piezometric_line"] = json!(L);
    z["water"]["piezometric_line"] = json!(D);
    (x, y, z)
}

fn as_value(r: &MethodReport) -> Value {
    serde_json::to_value(r).unwrap()
}

/// Numbers within `1e-9` relative, everything else equal.
fn same(a: &Value, b: &Value, path: &str) {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            let (x, y) = (x.as_f64().unwrap(), y.as_f64().unwrap());
            assert!(
                (x - y).abs() <= 1e-9 * x.abs().max(y.abs()).max(1.0),
                "{path}: {x} against {y}"
            );
        }
        (Value::Array(x), Value::Array(y)) => {
            assert_eq!(x.len(), y.len(), "{path}: length");
            for (i, (p, q)) in x.iter().zip(y).enumerate() {
                same(p, q, &format!("{path}[{i}]"));
            }
        }
        (Value::Object(x), Value::Object(y)) => {
            assert_eq!(x.len(), y.len(), "{path}: keys");
            for (k, v) in x {
                same(v, y.get(k).unwrap_or(&Value::Null), &format!("{path}.{k}"));
            }
        }
        _ => assert_eq!(a, b, "{path}"),
    }
}

/// The `r_v` of E13k of the first result of `doc` (the ratio of the interslice shear to the strength of the faces).
fn shear_ratio(doc: &Value) -> f64 {
    let model: Model = serde_json::from_value(doc.clone()).unwrap();
    let r = report(doc);
    ogs_core::interslice_shear_ratio(&model, &r)
        .unwrap()
        .expect("a converged Spencer has the ratio")
}

fn close(a: f64, b: f64, what: &str) {
    assert!(
        (a - b).abs() <= 1e-9 * a.abs().max(b.abs()).max(1e-12),
        "{what}: {a} against {b}"
    );
}

/// The centroid of the weight (E12b, the seismic force acts there) weighs each piece under the line of its own material:
/// with `kh > 0` X has the report of Y, and the one of Z (the line of v0.9 for every piece) is far from both.
#[test]
fn the_centroid_of_the_weight_reads_the_line_of_each_piece() {
    let (x, y, z) = trio(|d| {
        d["analysis"]["seismic"] = json!({"kh": 0.1, "kv": 0.0});
    });
    let (rx, ry, rz) = (report(&x), report(&y), report(&z));
    assert!(
        rx.slices.iter().any(|s| s.y_centroid != 0.0),
        "the centroid is there"
    );
    same(&as_value(&rx), &as_value(&ry), "report");
    let (fy, fz) = (ry.fos.unwrap(), rz.fos.unwrap());
    assert!((fy - fz).abs() > 1e-4 * fy, "Y {fy} against Z {fz}");
}

/// The water of the face between two slices (E13k) is read through the single rule: with an own line the ratio `r_v` of X is the
/// one of Y, and not the one of Z; with `dry` the face has no water, as in a model without any line.
#[test]
fn the_face_of_e13k_reads_the_line_of_its_material() {
    let spencer = |d: &mut Value| {
        d["analysis"]["methods"] = json!(["morgenstern_price"]);
        d["analysis"]["interslice"] = json!({"function": "constant"});
    };
    let (x, y, z) = trio(spencer);
    let (rx, ry) = (shear_ratio(&x), shear_ratio(&y));
    close(rx, ry, "r_v of X and Y");
    assert!(
        (rx - shear_ratio(&z)).abs() > 1e-3 * rx,
        "the ratio must read the line"
    );
    // `dry`: the face has no water whatever the default line says; the twin has no water at all.
    let mut dry = slope();
    spencer(&mut dry);
    let mut none = dry.clone();
    dry["materials"][0]["piezometric"] = json!("dry");
    dry["materials"][1]["piezometric"] = json!("dry");
    dry["water"]["piezometrics"] = json!([]);
    none["water"]
        .as_object_mut()
        .unwrap()
        .remove("piezometric_line");
    close(
        shear_ratio(&dry),
        shear_ratio(&none),
        "r_v of dry and no water",
    );
    let mut wet = slope();
    spencer(&mut wet);
    assert!(
        (shear_ratio(&wet) - shear_ratio(&none)).abs() > 1e-3 * shear_ratio(&none),
        "the default line must matter in the control"
    );
}

/// The straight line `L` and the number `cos²α` of its slope: the same model for every consumer that reads `Hu = "auto"`.
fn auto_and_number(edit: impl Fn(&mut Value)) -> (Value, Value) {
    let slope_of_l = (L[1][1] - L[0][1]) / (L[1][0] - L[0][0]);
    let cos2 = 1.0 / (1.0 + slope_of_l * slope_of_l);
    let make = |hu: Value| {
        let mut d = slope();
        edit(&mut d);
        d["water"]["piezometric_line"] = json!(L);
        for m in d["materials"].as_array_mut().unwrap() {
            m["hu"] = hu.clone();
        }
        d
    };
    (make(json!("auto")), make(json!(cos2)))
}

/// `Hu = "auto"` at a point is `cos²α` of the stretch of the line (F10.3): on a straight line the pile of Ito-Matsui, which reads
/// the pressure along its length, gives the same force as the number `cos²α`.
#[test]
fn hu_auto_at_a_point_is_cos_squared_for_the_pile() {
    let (auto, number) = auto_and_number(|d| {
        d["reinforcements"] = json!([{"id": "P1", "type": "pile", "x1": 40.0, "y1": 14.0, "x2": 40.0, "y2": -5.0,
            "application": "passive", "direction": "angle", "angle": 0.0, "spacing": 1.6,
            "lateral_pressure": {"model": "ito_matsui", "diameter": 0.8, "location": "centroid"}}]);
    });
    let (a, n) = (report(&auto), report(&number));
    assert!(
        a.reinforcement_forces
            .iter()
            .any(|f| f.soil_force.is_some())
    );
    same(&as_value(&a), &as_value(&n), "report");
}

/// The same for the interface of a geosynthetic.
#[test]
fn hu_auto_at_a_point_is_cos_squared_for_the_interface_of_a_reinforcement() {
    let (auto, number) = auto_and_number(|d| {
        d["reinforcements"] = json!([{"type": "geosynthetic", "id": "G1", "x1": 55, "y1": 8, "x2": 20, "y2": 8,
            "application": "passive", "tensile_capacity": 1.0e6, "direction": "axial",
            "pullout": {"model": "interface", "adhesion": 2, "friction_angle": 28, "coverage": 1}}]);
    });
    let (a, n) = (report(&auto), report(&number));
    assert!(!a.reinforcement_forces.is_empty());
    same(&as_value(&a), &as_value(&n), "report");
}

/// The same for the water of the faces of E13k.
#[test]
fn hu_auto_at_a_point_is_cos_squared_for_the_faces() {
    let (auto, number) = auto_and_number(|d| {
        d["analysis"]["methods"] = json!(["morgenstern_price"]);
        d["analysis"]["interslice"] = json!({"function": "constant"});
    });
    close(
        shear_ratio(&auto),
        shear_ratio(&number),
        "r_v of auto and cos²α",
    );
}

// ------------------------------------------------------------------------------- F10.2.3 in a search (PUL-2, F-obs-3)

/// The search of the review (lens F, `f7` to `f10`): `soil` reads the own line `id`, which starts at `x = start` while the model
/// spans `x ∈ [0, 70]`. The circles enter the ground at `x ∈ [1, 11]` and leave it at `x ∈ [37, 56]`: a part of the candidates
/// reads the horizontal extension of the line, and the critical surface may or may not.
fn searched_line(id: &str, start: f64) -> Value {
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 19.0,
             "unit_weight_sat": 20.5, "cohesion": 6.0, "friction_angle": 29.0, "piezometric": id},
            {"id": "mid", "name": "Mid", "model": "mohr_coulomb", "unit_weight": 20.0,
             "unit_weight_sat": 21.0, "cohesion": 9.0, "friction_angle": 27.0},
            {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
             "unit_weight_sat": 25.5, "cohesion": 45.0, "friction_angle": 39.0}
        ],
        "regions": [
            {"material": "soil", "polygon": [[0,22],[12,22],[36,10],[70,10],[70,6],[0,6]]},
            {"material": "mid", "polygon": [[0,6],[70,6],[70,2],[0,2]]},
            {"material": "rock", "polygon": [[0,0],[70,0],[70,2],[0,2]]}
        ],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0.0, 2.0], [70.0, 9.0]],
                  "piezometrics": [{"id": id, "line": [[start, 8.0], [70.0, 9.5]]}]},
        "slope": {"direction": "left_to_right"},
        "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-12,
                     "search": {"type": "circular_entry_exit", "entry": [1.0, 11.0], "exit": [37.0, 56.0],
                                "n_entry": 6, "n_exit": 6, "n_radius": 6, "max_radius_factor": 3.0, "refine": true}}
    })
}

/// The number of slices with weight of the surface of the report whose base has its midpoint left of `x`.
fn soil_slices_left_of(r: &MethodReport, x: f64) -> usize {
    r.slices
        .iter()
        .filter(|s| s.weight > 0.0 && 0.5 * (s.x_left + s.x_right) < x)
        .count()
}

/// F-obs-3: in a search the note counts only the **critical** surface (the one that the report shows), not the candidates. With
/// the line starting at `x = 10` most candidates (the entries `x < 10`: 5 of the 6) read its extension, and the critical surface,
/// which enters at `x ≈ 10.88`, does not: no note. With it starting at `x = 11.5` the critical surface reads the extension
/// (two slices): the note names the line. The control, a fixed circle of the same family that enters at `x ≈ 2.96`, does give
/// the note with the line of the first case, so the candidates do read it. If the note moved to the evaluator of the candidates
/// the first case would have it.
#[test]
fn in_a_search_the_note_of_the_extension_counts_only_the_critical_surface() {
    // The critical surface does not read the extension of `Lp` (it starts at 10 and the surface enters at 10.88).
    let partial = report(&searched_line("Lp", 10.0));
    assert_eq!(
        soil_slices_left_of(&partial, 10.0),
        0,
        "the critical surface leaves the extension"
    );
    assert!(!has(&partial, EXTENDED), "{:?}", partial.warnings);
    assert!(extended(&partial).is_empty());
    // The candidates of the same family do read it: a circle of the family that enters at x ≈ 2.96, fixed.
    let mut fixed = searched_line("Lp", 10.0);
    fixed["analysis"].as_object_mut().unwrap().remove("search");
    fixed["analysis"]["surface"] = json!({"type": "circle", "xc": 35.0, "yc": 44.0, "r": 40.0});
    let control = report(&fixed);
    assert!(soil_slices_left_of(&control, 10.0) > 0);
    assert!(has(&control, EXTENDED), "{:?}", control.warnings);
    assert_eq!(extended(&control), ["Lp"]);
    // The critical surface reads the extension of `Lq` (it starts at 11.5, inside the first slice of the surface).
    let edge = report(&searched_line("Lq", 11.5));
    assert!(
        soil_slices_left_of(&edge, 11.5) > 0,
        "the critical surface reads the extension"
    );
    assert!(has(&edge, EXTENDED), "{:?}", edge.warnings);
    assert_eq!(extended(&edge), ["Lq"]);
    // A line that covers the whole model: no note either.
    let covers = report(&searched_line("Lf", 0.0));
    assert!(!has(&covers, EXTENDED), "{:?}", covers.warnings);
    assert!(extended(&covers).is_empty());
}
