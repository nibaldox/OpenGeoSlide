//! AG-W1a (contract `briefs/10_CONTRATOS_AG.md`, F10.6): every consumer of the pore pressure reads it from the single rule.
//!
//! The method is the equivalence of sources. A model **X** has the default line `D` and an own line `L`, which every
//! material names; its twin **Y** has `L` as the default line and no own line; a third model **Z** has only `D` (what a
//! consumer that kept the rule of v0.9 would read, since v0.9 knows no other line). With the lines under the ground no
//! water is ponded, and `L` and `D` have their vertices on the same abscissae, so X and Y have the same slicing and the
//! same pressure everywhere, and a consumer that reads the single rule gives the same report on both. A consumer that kept
//! its own rule reads `D` in X and gives Z's value instead, which is far from Y's (the tests assert that gap, so each
//! equivalence is sensitive). One test per consumer of `docs/ag/exploracion/X54.md` §1.1 and §1.2:
//!
//! - the base of the slice and the weight (U2, U3), in `ag_w1a_pore.rs`;
//! - the choice of the material on a contact (U4): `the_contact_...`;
//! - the σ′v of SHANSEP (C8) and the σ′n of the iterated laws (C9): `shansep_...` and `the_loop_of_sigma_n_...`;
//! - the extraction of anchors and nails (U11): `the_interface_...`;
//! - the pile of Ito-Matsui (U12): `the_pile_...`;
//! - the face between slices (U7, C10), the centroid and the ranking of the search (U13): unit tests in `slicer.rs` and
//!   `global.rs`, where those functions live.

use ogs_core::analyze;
use ogs_core::model::Model;
use ogs_core::report::MethodReport;
use serde_json::{Value, json};

/// The lines: `L` above `D`, both under the ground (≥ 10 at the left end, 20 at the right), with the same abscissae.
const D: [[f64; 2]; 2] = [[0.0, 3.0], [60.0, 9.0]];
const L: [[f64; 2]; 2] = [[0.0, 6.0], [60.0, 16.0]];

/// A slope of 20 over a rock, a horizontal contact at `y = 5`, the circle from the soil into the rock.
fn base() -> Value {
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

/// The three models of the method: X (own line `L` named by every material, default `D`), Y (`L` as the default line)
/// and Z (only `D`). `edit` is applied to the three.
fn trio(edit: impl Fn(&mut Value)) -> (Value, Value, Value) {
    let mut x = base();
    edit(&mut x);
    let mut y = x.clone();
    let mut z = x.clone();
    x["water"]["piezometrics"] = json!([{"id": "L", "line": L}]);
    for m in x["materials"].as_array_mut().unwrap() {
        m["piezometric"] = json!("L");
    }
    y["water"]["piezometric_line"] = json!(L);
    z["water"]["piezometric_line"] = json!(D);
    (x, y, z)
}

fn report(doc: &Value) -> MethodReport {
    let model: Model = serde_json::from_value(doc.clone())
        .unwrap_or_else(|e| panic!("the document does not parse: {e}\n{doc}"));
    analyze(&model)
        .unwrap_or_else(|e| panic!("the analysis failed: {e}\n{doc}"))
        .results
        .remove(0)
}

/// Numbers within `1e-9` relative, everything else equal: the report as a value.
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

fn as_value(r: &MethodReport) -> Value {
    serde_json::to_value(r).unwrap()
}

/// X equals Y, and Z is not Y (`gap` in the factor of safety, relative).
fn equivalent(edit: impl Fn(&mut Value), gap: f64) -> (MethodReport, MethodReport, MethodReport) {
    let (x, y, z) = trio(edit);
    let (rx, ry, rz) = (report(&x), report(&y), report(&z));
    same(&as_value(&rx), &as_value(&ry), "report");
    let (fy, fz) = (ry.fos.unwrap(), rz.fos.unwrap());
    assert!(
        (fy - fz).abs() > gap * fy.abs(),
        "the gap between Y ({fy}) and Z ({fz}) must be visible"
    );
    (rx, ry, rz)
}

// ---------------------------------------------------------------------------------------------- U2, U3, C1 to C7

#[test]
fn the_slice_and_its_weight_read_the_line_of_the_material() {
    for method in ["bishop", "janbu_simplified"] {
        equivalent(|d| d["analysis"]["methods"] = json!([method]), 1e-4);
    }
}

// ------------------------------------------------------------------------------------------------------------ U4

/// A polyline along the contact of two materials: the base takes the weaker one with **its own** `u`. The rock is weaker
/// than the soil on the default line (`u = γw·7`), and stronger on its own line, which is under the contact (`u = 0`): the
/// rule of v0.9 reads the default line for the rock and picks it; the single rule picks the soil.
#[test]
fn the_contact_chooses_the_material_with_its_own_pressure() {
    let doc = |own: bool| {
        let mut d = json!({
            "format": "opengeoslide", "version": "0.10", "units": "SI",
            "materials": [
                {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 20.0,
                 "cohesion": 10.0, "friction_angle": 25.0},
                {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
                 "cohesion": 0.0, "friction_angle": 24.0}
            ],
            "regions": [
                {"material": "soil", "polygon": [[0,5],[60,5],[60,15],[0,15]]},
                {"material": "rock", "polygon": [[0,0],[60,0],[60,5],[0,5]]}
            ],
            "water": {"unit_weight": 9.81, "piezometric_line": [[0, 12.0], [60, 12.0]]},
            "slope": {"direction": "right_to_left"},
            "analysis": {"methods": ["spencer"], "slices": 30,
                         "surface": {"type": "polyline",
                                     "points": [[8, 15], [15, 5], [45, 5], [52, 15]]}}
        });
        if own {
            d["water"]["piezometrics"] = json!([{"id": "baja", "line": [[0, 4.0], [60, 4.0]]}]);
            d["materials"][1]["piezometric"] = json!("baja");
        }
        d
    };
    let along: Vec<_> = report(&doc(true))
        .slices
        .into_iter()
        .filter(|s| {
            s.weight > 0.0
                && (s.y_base_left - 5.0).abs() < 1e-9
                && (s.y_base_right - 5.0).abs() < 1e-9
        })
        .collect();
    assert!(along.len() > 10, "{} slices on the contact", along.len());
    for s in &along {
        assert_eq!(
            s.material, 0,
            "the soil is the weaker one with the rock on its own line"
        );
        assert!(
            (s.pore_pressure - 9.81 * 7.0).abs() < 1e-9,
            "u of the soil: {}",
            s.pore_pressure
        );
    }
    // Without the own line the rock is the weaker one, with the pressure of the default line.
    let plain = report(&doc(false));
    let rock: Vec<_> = plain
        .slices
        .iter()
        .filter(|s| {
            s.weight > 0.0
                && (s.y_base_left - 5.0).abs() < 1e-9
                && (s.y_base_right - 5.0).abs() < 1e-9
        })
        .collect();
    assert!(
        rock.iter().all(|s| s.material == 1),
        "the rule of v0.9 picks the rock"
    );
    assert!(
        rock.iter()
            .all(|s| (s.pore_pressure - 9.81 * 7.0).abs() < 1e-9)
    );
}

// ------------------------------------------------------------------------------------------------------------ C8

/// SHANSEP: `σ′v = (W + Q + V)/b − u` with the `u` of the material, and `cohesion = Su = ratio·σ′v·OCR^exponent`.
#[test]
fn shansep_reads_the_pressure_of_the_line_of_its_material() {
    let edit = |d: &mut Value| {
        d["materials"][0] = json!({"id": "soil", "name": "Clay", "model": "shansep", "unit_weight": 19.0,
            "shansep": {"ratio": 0.28, "ocr": 1.6, "exponent": 0.8}});
    };
    let (rx, _, _) = equivalent(edit, 1e-4);
    let (ratio, ocr, exponent) = (0.28_f64, 1.6_f64, 0.8_f64);
    let strength = rx.strength.as_ref().expect("a strength report");
    let mut checked = 0;
    for entry in &strength.slices {
        let v = serde_json::to_value(entry).unwrap();
        let Some(sigma) = v["vertical_stress"].as_f64() else {
            continue;
        };
        let i = v["index"].as_u64().unwrap() as usize;
        let s = &rx.slices[i];
        let line_y = |x: f64| L[0][1] + (x - L[0][0]) * (L[1][1] - L[0][1]) / (L[1][0] - L[0][0]);
        let u = 9.81
            * (line_y(0.5 * (s.x_left + s.x_right)) - 0.5 * (s.y_base_left + s.y_base_right))
                .max(0.0);
        let expected = s.weight / s.width - u;
        assert!(
            (sigma - expected).abs() <= 1e-9 * expected.abs().max(1.0),
            "σ′v {sigma} against {expected}"
        );
        if sigma > 0.0 {
            assert!(
                (s.cohesion - ratio * sigma * ocr.powf(exponent)).abs()
                    <= 1e-9 * s.cohesion.max(1.0)
            );
        }
        checked += 1;
    }
    assert!(checked > 5, "{checked} SHANSEP slices");
}

// ------------------------------------------------------------------------------------------------------------ C9

/// The loop of `σ′n` of the nonlinear laws reads the `u` of the slice, so a Hoek-Brown rock on its own line is the same as
/// that rock on the default line `L`.
#[test]
fn the_loop_of_sigma_n_reads_the_pressure_of_the_line_of_its_material() {
    let edit = |d: &mut Value| {
        d["materials"][1] = json!({"id": "rock", "name": "Rock", "model": "hoek_brown", "unit_weight": 24.0,
            "ucs": 3000.0, "gsi": 45.0, "mi": 10.0, "disturbance": 0.0});
    };
    let (rx, _, _) = equivalent(edit, 1e-5);
    let strength = rx.strength.as_ref().expect("a strength report");
    assert!(
        strength.passes.is_some() && !strength.slices.is_empty(),
        "the loop ran"
    );
}

// ----------------------------------------------------------------------------------------------------------- U11

/// The `σ′v` of the interface of a geosynthetic is `σ − u` with the line of the material.
#[test]
fn the_interface_of_a_reinforcement_reads_the_line_of_its_material() {
    let edit = |d: &mut Value| {
        d["reinforcements"] = json!([{"type": "geosynthetic", "id": "G1", "x1": 55, "y1": 8, "x2": 20, "y2": 8,
            "application": "passive", "tensile_capacity": 1.0e6, "direction": "axial",
            "pullout": {"model": "interface", "adhesion": 2, "friction_angle": 28, "coverage": 1}}]);
    };
    let (rx, ry, rz) = equivalent(edit, 1e-5);
    assert!(!rx.reinforcement_forces.is_empty());
    let (a, b) = (
        rx.reinforcement_forces
            .iter()
            .map(|f| f.available)
            .sum::<f64>(),
        rz.reinforcement_forces
            .iter()
            .map(|f| f.available)
            .sum::<f64>(),
    );
    assert!(
        (a - b).abs() > 1e-6 * a.abs(),
        "the capacity must read the line: {a} {b}"
    );
    let _ = ry;
}

// ----------------------------------------------------------------------------------------------------------- U12

fn pile(d: &mut Value) {
    d["reinforcements"] = json!([{"id": "P1", "type": "pile", "x1": 40.0, "y1": 14.0, "x2": 40.0, "y2": -5.0,
        "application": "passive", "direction": "angle", "angle": 0.0, "spacing": 1.6,
        "lateral_pressure": {"model": "ito_matsui", "diameter": 0.8, "location": "centroid"}}]);
}

fn soil_force(doc: &Value) -> f64 {
    report(doc)
        .reinforcement_forces
        .iter()
        .find_map(|f| f.soil_force)
        .expect("the force of the soil on the pile")
}

/// The pile reads the line of the material of each point for `σ′v`, and the pieces of its column weigh `γsat` under it.
#[test]
fn the_pile_reads_the_line_of_its_material() {
    let (rx, ry, rz) = equivalent(pile, 1e-5);
    let force = |r: &MethodReport| {
        r.reinforcement_forces
            .iter()
            .find_map(|f| f.soil_force)
            .unwrap()
    };
    assert!(
        (force(&rx) - force(&rz)).abs() > 1e-6 * force(&rx),
        "the force must read the line"
    );
    assert!((force(&rx) - force(&ry)).abs() <= 1e-9 * force(&rx));
}

/// `u` is affine in `Hu`, and the force of the pile is affine in `u` while `σ′v > 0`: the force with `Hu = 0.5` is the
/// middle of the forces with `Hu = 0` and `Hu = 1`, and `dry` is `Hu = 0` whatever the default line says (the materials
/// have no `γsat` here: a `dry` piece weighs `γ`, and a piece with `Hu = 0` still weighs `γsat` under its line).
#[test]
fn the_pile_takes_hu_and_dry_from_the_single_rule() {
    let doc = |field: &str, value: Value| {
        let (mut x, _, _) = trio(|d| {
            pile(d);
            for m in d["materials"].as_array_mut().unwrap() {
                m.as_object_mut().unwrap().remove("unit_weight_sat");
            }
        });
        // Every material on `L` keeps `L` as its line; the field goes on the soil.
        x["materials"][0][field] = value;
        x
    };
    let f0 = soil_force(&doc("hu", json!(0.0)));
    let f1 = soil_force(&doc("hu", json!(1.0)));
    let fh = soil_force(&doc("hu", json!(0.5)));
    let fd = soil_force(&doc("piezometric", json!("dry")));
    assert!(
        (f0 - f1).abs() > 1e-3 * f1.abs(),
        "Hu must move the force: {f0} {f1}"
    );
    assert!(
        (fh - 0.5 * (f0 + f1)).abs() <= 1e-9 * f1.abs(),
        "{fh} against {}",
        0.5 * (f0 + f1)
    );
    assert!(
        (fd - f0).abs() <= 1e-9 * f1.abs(),
        "dry is Hu = 0: {fd} against {f0}"
    );
}
