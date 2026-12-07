//! AG-W1b-g (contract `briefs/10_CONTRATOS_AG.md`, F10.4, F10.6 y F10.8): the pressure grid reaches the analysis.
//!
//! **The method of the consumers is the equivalence of sources** (the one of `ag_w1a_consumers.rs`). A model **Y** has a
//! default line `L` (`piezometric_line`) and no grid; its twin **X** has no default line and every material takes its
//! pressure from a grid that is `L` itself, written as points (`total_head` `H = y_L(x)`, `pressure_head` `hp = y_L(x) − y`
//! or `pore_pressure` `p = γw·(y_L(x) − y)`: planes, so the interpolation is exact and the negative part over `L` is left to
//! the clip); a third model **Z** has no water. A consumer that reads the grid gives X the report of Y, to the last digit;
//! a consumer that ignored the grid would read no line in X and give Z's value, which is far from Y's (each test asserts
//! that gap, so the equivalence is sensitive). One test per consumer of `docs/ag/exploracion/X54.md` §1.1 and §1.2: the
//! base of the slice, the contact, SHANSEP, the loop of `σ′n`, the interface of the reinforcements, the pile and the
//! interslice faces of E13k.
//!
//! The rest of the contract is tested through the analysis: `outside: "error"` on a fixed surface and in a search,
//! `outside: "extrapolate"` with its note, a failure of the grid that is `InvalidModel`, the column `γsat`, the mirror
//! `x → −x` and the rule of the default line. The query itself (the three quantities, the clip, the counts) is tested
//! in the unit module `pore_w1b_g_tests`.

use ogs_core::model::Model;
use ogs_core::report::{AnalysisReport, MethodReport};
use ogs_core::{OgsError, analyze, interslice_shear_ratio};
use serde_json::{Value, json};

const GW: f64 = 9.81;

/// The line of the pressure: under the ground (≥ 10 at the left end, 20 at the right), with vertices on the model edges.
const L: [[f64; 2]; 2] = [[0.0, 6.0], [60.0, 16.0]];

fn line_y(x: f64) -> f64 {
    L[0][1] + (x - L[0][0]) * (L[1][1] - L[0][1]) / (L[1][0] - L[0][0])
}

/// A slope of 20 over a rock, a horizontal contact at `y = 5`, the circle from the soil into the rock; no water, no `γsat`.
fn base() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 19.0,
             "cohesion": 5.0, "friction_angle": 30.0},
            {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
             "cohesion": 40.0, "friction_angle": 38.0}
        ],
        "regions": [
            {"material": "soil", "polygon": [[0,10],[10,10],[30,20],[60,20],[60,5],[0,5]]},
            {"material": "rock", "polygon": [[0,0],[60,0],[60,5],[0,5]]}
        ],
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-12,
                     "surface": {"type": "circle", "xc": 30.0, "yc": 38.0, "r": 34.0}}
    })
}

/// The points of the grid `quantity` that is the line `L`: two columns on the edges of the model, rows from under to over it.
fn points_of_line(quantity: &str) -> Value {
    let mut pts = Vec::new();
    for x in [0.0, 60.0] {
        for y in [-10.0, 0.0, 5.0, 10.0, 20.0, 25.0] {
            let v = match quantity {
                "total_head" => line_y(x),
                "pressure_head" => line_y(x) - y,
                _ => GW * (line_y(x) - y),
            };
            pts.push(json!([x, y, v]));
        }
    }
    Value::Array(pts)
}

fn grid_of_line(quantity: &str, interpolation: &str) -> Value {
    json!({"id": "g", "quantity": quantity, "interpolation": interpolation, "outside": "error",
           "points": points_of_line(quantity)})
}

/// Y: `L` is the default line.
fn y_of(edit: &impl Fn(&mut Value)) -> Value {
    let mut d = base();
    edit(&mut d);
    d["water"] = json!({"unit_weight": GW, "piezometric_line": L});
    d
}

/// X: no default line; every material takes the grid `g` that is `L`.
fn x_of(edit: &impl Fn(&mut Value), quantity: &str, interpolation: &str) -> Value {
    let mut d = base();
    edit(&mut d);
    d["water"] = json!({"unit_weight": GW, "pore_grids": [grid_of_line(quantity, interpolation)]});
    for m in d["materials"].as_array_mut().unwrap() {
        m["pore_grid"] = json!("g");
    }
    d
}

/// Z: no water.
fn z_of(edit: &impl Fn(&mut Value)) -> Value {
    let mut d = base();
    edit(&mut d);
    d
}

fn model(doc: &Value) -> Model {
    serde_json::from_value(doc.clone())
        .unwrap_or_else(|e| panic!("the document does not parse: {e}\n{doc}"))
}

fn run(doc: &Value) -> Result<AnalysisReport, OgsError> {
    analyze(&model(doc))
}

fn report(doc: &Value) -> MethodReport {
    run(doc)
        .unwrap_or_else(|e| panic!("the analysis failed: {e}\n{doc}"))
        .results
        .remove(0)
}

/// Numbers within `rel` relative, everything else equal: the report as a value.
fn same(a: &Value, b: &Value, path: &str, rel: f64) {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            let (x, y) = (x.as_f64().unwrap(), y.as_f64().unwrap());
            assert!(
                (x - y).abs() <= rel * x.abs().max(y.abs()).max(1.0),
                "{path}: {x} against {y}"
            );
        }
        (Value::Array(x), Value::Array(y)) => {
            assert_eq!(x.len(), y.len(), "{path}: length");
            for (i, (p, q)) in x.iter().zip(y).enumerate() {
                same(p, q, &format!("{path}[{i}]"), rel);
            }
        }
        (Value::Object(x), Value::Object(y)) => {
            assert_eq!(x.len(), y.len(), "{path}: keys");
            for (k, v) in x {
                same(
                    v,
                    y.get(k).unwrap_or(&Value::Null),
                    &format!("{path}.{k}"),
                    rel,
                );
            }
        }
        _ => assert_eq!(a, b, "{path}"),
    }
}

fn as_value(r: &MethodReport) -> Value {
    serde_json::to_value(r).unwrap()
}

/// X (the grid of `quantity` and `interpolation`) equals Y (the line), and Z (no water) is not Y by `gap` in the factor of
/// safety. Returns the three reports.
fn equivalent(
    edit: impl Fn(&mut Value),
    quantity: &str,
    interpolation: &str,
    gap: f64,
) -> (MethodReport, MethodReport, MethodReport) {
    let (rx, ry, rz) = (
        report(&x_of(&edit, quantity, interpolation)),
        report(&y_of(&edit)),
        report(&z_of(&edit)),
    );
    same(&as_value(&rx), &as_value(&ry), "report", 1e-9);
    let (fy, fz) = (ry.fos.unwrap(), rz.fos.unwrap());
    assert!(
        (fy - fz).abs() > gap * fy.abs(),
        "the gap between Y ({fy}) and Z ({fz}) must be visible"
    );
    (rx, ry, rz)
}

fn expect_no_valid_surface(r: Result<AnalysisReport, OgsError>) -> String {
    match r {
        Err(OgsError::NoValidSurface(msg)) => msg,
        other => panic!(
            "se esperaba NoValidSurface, no {:?}",
            other.map(|_| "un informe")
        ),
    }
}

// ------------------------------------------------------------------------------------- the base of the slice

/// F10.4: the base of the slice reads the three quantities, `tin` and `tps`, and gets the pressure of the line `L`:
/// `slices[].pore_pressure = γw·max(0, y_L(x_m) − y_m)`, written here from the geometry of the slice.
#[test]
fn the_base_of_the_slice_reads_the_three_quantities() {
    for quantity in ["total_head", "pressure_head", "pore_pressure"] {
        for interpolation in ["tin", "tps"] {
            let (rx, _, _) = equivalent(|_| {}, quantity, interpolation, 1e-3);
            let mut checked = 0;
            for s in rx.slices.iter().filter(|s| s.weight > 0.0) {
                let (x, y) = (
                    0.5 * (s.x_left + s.x_right),
                    0.5 * (s.y_base_left + s.y_base_right),
                );
                let expected = GW * (line_y(x) - y).max(0.0);
                assert!(
                    (s.pore_pressure - expected).abs() <= 1e-9 * expected.max(1.0),
                    "{quantity} {interpolation}: u {} against {expected}",
                    s.pore_pressure
                );
                assert!(s.pore_pressure >= 0.0, "no suction in v0.10");
                checked += 1;
            }
            assert!(checked > 20, "{checked} slices");
        }
    }
}

/// F10.4: over the default line `u = 0`, under it the grid (the rule of Slide2 with a Water Table); without a default line
/// the grid answers everywhere. The soil is on the grid `p = 25`, constant; the default line is at `y = 14`.
#[test]
fn the_default_line_decides_over_it_and_the_grid_under_it() {
    let doc = |line: bool| {
        let mut d = base();
        d["materials"][0]["pore_grid"] = json!("g");
        d["materials"][1]["pore_grid"] = json!("g");
        d["water"] = json!({"unit_weight": GW, "pore_grids": [{
            "id": "g", "quantity": "pore_pressure", "interpolation": "tin",
            "points": [[0, -10, 25], [60, -10, 25], [0, 30, 25], [60, 30, 25]]}]});
        if line {
            d["water"]["piezometric_line"] = json!([[0, 14.0], [60, 14.0]]);
        }
        d
    };
    let with_line = report(&doc(true));
    let (mut over, mut under) = (0, 0);
    for s in with_line.slices.iter().filter(|s| s.weight > 0.0) {
        let y = 0.5 * (s.y_base_left + s.y_base_right);
        if y >= 14.0 {
            assert_eq!(s.pore_pressure, 0.0, "over the line, y = {y}");
            over += 1;
        } else {
            assert!((s.pore_pressure - 25.0).abs() < 1e-9, "under it, y = {y}");
            under += 1;
        }
    }
    assert!(
        over > 0 && under > 0,
        "the circle must cross the line: {over} {under}"
    );
    let without = report(&doc(false));
    assert!(
        without
            .slices
            .iter()
            .filter(|s| s.weight > 0.0)
            .all(|s| (s.pore_pressure - 25.0).abs() < 1e-9),
        "without a line the grid answers everywhere"
    );
}

// ------------------------------------------------------------------------------------------------- consumers

/// U4: the contact. A polyline along the contact of two materials takes the weaker one with **its own** pressure, which for
/// a material on a grid is the grid's.
fn contact_doc(soil_p: f64, rock_p: f64) -> Value {
    let flat = |v: f64| json!([[0, -10, v], [60, -10, v], [0, 30, v], [60, 30, v]]);
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 20.0,
             "cohesion": 10.0, "friction_angle": 25.0, "pore_grid": "gs"},
            {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
             "cohesion": 0.0, "friction_angle": 24.0, "pore_grid": "gr"}
        ],
        "regions": [
            {"material": "soil", "polygon": [[0,5],[60,5],[60,15],[0,15]]},
            {"material": "rock", "polygon": [[0,0],[60,0],[60,5],[0,5]]}
        ],
        "water": {"unit_weight": GW, "pore_grids": [
            {"id": "gs", "quantity": "pore_pressure", "interpolation": "tin", "points": flat(soil_p)},
            {"id": "gr", "quantity": "pore_pressure", "interpolation": "tin", "points": flat(rock_p)}]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["spencer"], "slices": 30,
                     "surface": {"type": "polyline", "points": [[8, 15], [15, 5], [45, 5], [52, 15]]}}
    })
}

fn on_the_contact(r: &MethodReport) -> Vec<ogs_core::slicer::Slice> {
    r.slices
        .iter()
        .filter(|s| {
            s.weight > 0.0
                && (s.y_base_left - 5.0).abs() < 1e-9
                && (s.y_base_right - 5.0).abs() < 1e-9
        })
        .cloned()
        .collect()
}

#[test]
fn the_contact_chooses_the_material_with_the_pressure_of_its_own_grid() {
    // The rock has the lower pressure: the soil, with its own pressure, is the weaker one.
    let soil_wet = report(&contact_doc(70.0, 0.0));
    let along = on_the_contact(&soil_wet);
    assert!(along.len() > 10, "{} slices on the contact", along.len());
    for s in &along {
        assert_eq!(s.material, 0, "the soil is the weaker one");
        assert!(
            (s.pore_pressure - 70.0).abs() < 1e-9,
            "u of the soil: {}",
            s.pore_pressure
        );
    }
    // With the same pressure on both, the rock (no cohesion, φ lower) is the weaker one, with the pressure of its grid.
    let rock_wet = report(&contact_doc(70.0, 70.0));
    let along = on_the_contact(&rock_wet);
    assert!(along.iter().all(|s| s.material == 1), "the rock is weaker");
    assert!(along.iter().all(|s| (s.pore_pressure - 70.0).abs() < 1e-9));
}

/// F10.4 and the contact: a candidate whose grid does not cover the base is not read as `u = 0`: the surface is invalid
/// with `pore_grid_outside`. The rock grid covers only `x ≤ 10`, the contact runs over `x ∈ [15, 45]`.
#[test]
fn a_contact_candidate_outside_its_grid_is_not_a_zero() {
    let mut d = contact_doc(70.0, 70.0);
    d["water"]["pore_grids"][1]["points"] =
        json!([[0, -10, 70], [10, -10, 70], [0, 30, 70], [10, 30, 70]]);
    let msg = expect_no_valid_surface(run(&d));
    assert!(msg.contains("pore_grid_outside"), "{msg}");
}

/// C8: SHANSEP reads `σ′v = (W + Q + V)/b − u` with the pressure of the grid, and `Su = ratio·σ′v·OCR^exponent`.
#[test]
fn shansep_reads_the_pressure_of_the_grid() {
    let edit = |d: &mut Value| {
        d["materials"][0] = json!({"id": "soil", "name": "Clay", "model": "shansep", "unit_weight": 19.0,
            "shansep": {"ratio": 0.28, "ocr": 1.6, "exponent": 0.8}});
    };
    let (rx, _, _) = equivalent(edit, "total_head", "tin", 1e-4);
    let (ratio, ocr, exponent) = (0.28_f64, 1.6_f64, 0.8_f64);
    let strength = rx.strength.as_ref().expect("a strength report");
    let mut checked = 0;
    for entry in &strength.slices {
        let v = serde_json::to_value(entry).unwrap();
        let Some(sigma) = v["vertical_stress"].as_f64() else {
            continue;
        };
        let s = &rx.slices[v["index"].as_u64().unwrap() as usize];
        let u = GW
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

/// C9: the loop of `σ′n` of the nonlinear laws reads the `u` of the slice: a Hoek-Brown rock on the grid is that rock on `L`.
#[test]
fn the_loop_of_sigma_n_reads_the_pressure_of_the_grid() {
    let edit = |d: &mut Value| {
        d["materials"][1] = json!({"id": "rock", "name": "Rock", "model": "hoek_brown", "unit_weight": 24.0,
            "ucs": 3000.0, "gsi": 45.0, "mi": 10.0, "disturbance": 0.0});
    };
    let (rx, _, _) = equivalent(edit, "pore_pressure", "tin", 1e-5);
    let strength = rx.strength.as_ref().expect("a strength report");
    assert!(
        strength.passes.is_some() && !strength.slices.is_empty(),
        "the loop ran"
    );
}

/// U11: the `σ′v` of the interface of a geosynthetic is `σ − u` with the pressure of the grid at each point of the element.
#[test]
fn the_interface_of_a_reinforcement_reads_the_grid() {
    let edit = |d: &mut Value| {
        d["reinforcements"] = json!([{"type": "geosynthetic", "id": "G1", "x1": 55, "y1": 8, "x2": 20, "y2": 8,
            "application": "passive", "tensile_capacity": 1.0e6, "direction": "axial",
            "pullout": {"model": "interface", "adhesion": 2, "friction_angle": 28, "coverage": 1}}]);
    };
    for quantity in ["total_head", "pore_pressure"] {
        let (rx, _, rz) = equivalent(edit, quantity, "tin", 1e-5);
        assert!(!rx.reinforcement_forces.is_empty());
        let available = |r: &MethodReport| {
            r.reinforcement_forces
                .iter()
                .map(|f| f.available)
                .sum::<f64>()
        };
        let (a, b) = (available(&rx), available(&rz));
        assert!(
            (a - b).abs() > 1e-6 * a.abs(),
            "the capacity must read the grid: {a} {b}"
        );
    }
}

fn pile(d: &mut Value) {
    d["reinforcements"] = json!([{"id": "P1", "type": "pile", "x1": 40.0, "y1": 14.0, "x2": 40.0, "y2": -5.0,
        "application": "passive", "direction": "angle", "angle": 0.0, "spacing": 1.6,
        "lateral_pressure": {"model": "ito_matsui", "diameter": 0.8, "location": "centroid"}}]);
}

/// U12: the pile of Ito-Matsui takes `σ′v = σ_total − u` with the pressure of the grid along its length.
#[test]
fn the_pile_reads_the_grid() {
    let (rx, _, rz) = equivalent(pile, "pore_pressure", "tin", 1e-5);
    let force = |r: &MethodReport| {
        r.reinforcement_forces
            .iter()
            .find_map(|f| f.soil_force)
            .unwrap()
    };
    assert!(
        (force(&rx) - force(&rz)).abs() > 1e-6 * force(&rx),
        "the force must read the grid"
    );
}

/// U7, C10: the interslice faces of E13k. The water force of a face is the integral of the pressure of the grid along it
/// (a quadrature, not the closed form of a line, so the ratio agrees to `1e-3`, not to the last digit). Spencer.
#[test]
fn the_interslice_faces_read_the_grid() {
    let edit = |d: &mut Value| d["analysis"]["methods"] = json!(["spencer"]);
    let ratio = |doc: &Value| {
        let m = model(doc);
        let r = analyze(&m).unwrap();
        interslice_shear_ratio(&m, &r.results[0])
            .unwrap()
            .expect("the diagnostic of E13k is evaluated")
    };
    let (rx, rz) = (
        ratio(&x_of(&edit, "pore_pressure", "tin")),
        ratio(&z_of(&edit)),
    );
    let ry = ratio(&y_of(&edit));
    assert!(
        (rx - ry).abs() <= 1e-3 * ry.abs(),
        "the faces of the grid ({rx}) against those of the line ({ry})"
    );
    assert!(
        (rz - ry).abs() > 1e-2 * ry.abs(),
        "the gap with no water must be visible: {rz} {ry}"
    );
}

// ------------------------------------------------------------------------------------------------- outside

/// A grid for `L` that covers only `x ∈ [x0, x1]` (the surface of the base crosses `x ∈ [~11, 60]`).
fn narrow(x0: f64, x1: f64, outside: &str, interpolation: &str) -> Value {
    let mut d = x_of(&|_| {}, "pore_pressure", interpolation);
    let pts: Vec<Value> = [x0, x1]
        .iter()
        .flat_map(|&x| {
            [-10.0, 0.0, 5.0, 10.0, 20.0, 25.0].map(|y| json!([x, y, GW * (line_y(x) - y)]))
        })
        .collect();
    d["water"]["pore_grids"][0]["points"] = Value::Array(pts);
    d["water"]["pore_grids"][0]["outside"] = json!(outside);
    d
}

/// F10.4, `outside: "error"` on a fixed surface: the surface is invalid with the reason `pore_grid_outside`, not a zero.
#[test]
fn outside_error_on_a_fixed_surface_is_an_invalid_surface() {
    let msg = expect_no_valid_surface(run(&narrow(20.0, 50.0, "error", "tin")));
    assert!(msg.contains("pore_grid_outside"), "{msg}");
    // The same surface inside the hull is valid.
    assert!(run(&narrow(0.0, 60.0, "error", "tin")).is_ok());
    // Also with `tps` (the hull is the same).
    let msg = expect_no_valid_surface(run(&narrow(20.0, 50.0, "error", "tps")));
    assert!(msg.contains("pore_grid_outside"), "{msg}");
}

/// F10.4, E10a′ (review H, H-01): when **every** base of a fixed surface is outside the hull of a grid with `outside: "error"` the
/// reason is still `pore_grid_outside`. The slices outside are marked without weight, and a surface whose slices have no weight
/// was reported as `AboveGround`, a wrong reason (it gave the right one only from about 1 m of bases covered by the grid on).
/// The bases of the surface run over `x ∈ [~11, 60]`, so a grid whose right edge is at `x ≤ 11` covers none of them.
#[test]
fn outside_error_with_every_base_outside_is_pore_grid_outside_and_not_above_ground() {
    for (x0, x1) in [(0.0, 1.0), (0.0, 10.0), (0.0, 11.0), (-5.0, 5.0)] {
        for interpolation in ["tin", "tps"] {
            let msg = expect_no_valid_surface(run(&narrow(x0, x1, "error", interpolation)));
            assert!(
                msg.contains("pore_grid_outside"),
                "[{x0}, {x1}] {interpolation}: {msg}"
            );
        }
    }
    // The grid that covers part of the bases keeps its reason, and `extrapolate` does not fail.
    let msg = expect_no_valid_surface(run(&narrow(0.0, 15.0, "error", "tin")));
    assert!(msg.contains("pore_grid_outside"), "{msg}");
    assert!(run(&narrow(0.0, 1.0, "extrapolate", "tps")).is_ok());
}

/// F10.4, `outside: "extrapolate"` (`tps`): the spline is evaluated, the surface is valid, and the report carries the
/// informative note `pore_grid_extrapolated`; without bases outside there is no note.
#[test]
fn extrapolate_is_declared_with_a_note() {
    let r = run(&narrow(20.0, 50.0, "extrapolate", "tps")).unwrap();
    let w = &r.results[0].warnings;
    assert!(w.contains(&"pore_grid_extrapolated".to_string()), "{w:?}");
    // The plane is reproduced by the spline also outside: the report is that of the line (`Y`).
    let y = report(&y_of(&|_| {}));
    let rx = &r.results[0];
    assert!((rx.fos.unwrap() - y.fos.unwrap()).abs() <= 1e-9 * y.fos.unwrap());
    let inside = run(&narrow(0.0, 60.0, "extrapolate", "tps")).unwrap();
    assert!(
        !inside.results[0]
            .warnings
            .contains(&"pore_grid_extrapolated".to_string()),
        "{:?}",
        inside.results[0].warnings
    );
    // `tin` does not extrapolate: a validation error that says what to do.
    let mut d = narrow(20.0, 50.0, "extrapolate", "tin");
    d["water"]["pore_grids"][0]["interpolation"] = json!("tin");
    match run(&d) {
        Err(OgsError::InvalidModel(msg)) => assert!(msg.contains("TIN no extrapola"), "{msg}"),
        other => panic!("{:?}", other.map(|_| "un informe")),
    }
}

/// Review G, G-03 (F10.4: «el aviso `pore_grid_extrapolated` con el conteo de consultas fuera»): the report carries the count of
/// the bases that the spline answered from outside the hull, in `results[].pore_grid_extrapolated_count`; the key is omitted
/// when it is 0, so a report without extrapolation is the one of today byte for byte.
#[test]
fn the_report_counts_the_extrapolated_bases() {
    let json = |d: &Value| serde_json::to_value(report(d)).unwrap();
    let extrapolated = json(&narrow(20.0, 50.0, "extrapolate", "tps"));
    let count = extrapolated["pore_grid_extrapolated_count"]
        .as_u64()
        .expect("the count is serialized with the note") as usize;
    // The bases outside the hull are the ones of the slices whose midpoint is out of `x ∈ [20, 50]` (and under no line: there is none).
    let outside = extrapolated["slices"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| s["weight"].as_f64().unwrap() > 0.0)
        .filter(|s| {
            let xm = 0.5 * (s["x_left"].as_f64().unwrap() + s["x_right"].as_f64().unwrap());
            !(20.0..=50.0).contains(&xm)
        })
        .count();
    assert!(
        count > 0 && count == outside,
        "{count} against {outside} bases outside the hull"
    );
    assert!(
        extrapolated["warnings"]
            .to_string()
            .contains("pore_grid_extrapolated")
    );
    // Inside the hull there is no note and no key.
    let inside = json(&narrow(0.0, 60.0, "extrapolate", "tps"));
    assert!(
        inside.get("pore_grid_extrapolated_count").is_none(),
        "{inside}"
    );
}

fn with_search(mut d: Value) -> Value {
    d["analysis"]["search"] =
        json!({"type": "circular_entry_exit", "n_entry": 6, "n_exit": 6, "n_radius": 4});
    d
}

/// F10.4, `outside: "error"` in a search: a candidate outside the hull is discarded and the search goes on with the others;
/// the critical surface is one whose bases are all inside.
#[test]
fn outside_error_in_a_search_discards_the_candidate_and_goes_on() {
    let r = run(&with_search(narrow(0.0, 45.0, "error", "tin"))).unwrap();
    let res = &r.results[0];
    assert_eq!(res.status, ogs_core::methods::SolveStatus::Converged);
    let stats = res.search.as_ref().expect("search statistics");
    assert!(
        stats.valid > 0 && stats.valid < stats.evaluated,
        "{stats:?}"
    );
    // Every soil base of the critical surface is inside `x ≤ 45`.
    assert!(
        res.slices
            .iter()
            .filter(|s| s.weight > 0.0)
            .all(|s| 0.5 * (s.x_left + s.x_right) <= 45.0 + 1e-9),
        "the critical surface leaves the grid"
    );
}

/// F10.4: when every candidate is discarded the message says so, with the code and how many.
#[test]
fn when_the_search_discards_every_candidate_the_message_says_so() {
    let msg = expect_no_valid_surface(run(&with_search(narrow(0.0, 4.0, "error", "tin"))));
    assert!(msg.contains("pore_grid_outside"), "{msg}");
    assert!(msg.contains("quedan fuera de la envolvente"), "{msg}");
    // The count: "; K quedan fuera…" with K the candidates discarded for this reason, at most the evaluated ones.
    let k: usize = msg
        .split("; ")
        .find_map(|part| {
            part.trim_end_matches(')')
                .strip_suffix(", pore_grid_outside")?
                .split_whitespace()
                .next()?
                .parse()
                .ok()
        })
        .unwrap_or_else(|| panic!("{msg}"));
    let evaluated: usize = msg
        .split('(')
        .nth(1)
        .and_then(|s| s.split_whitespace().next()?.parse().ok())
        .unwrap_or_else(|| panic!("{msg}"));
    assert!(k > 0 && k <= evaluated, "{k} of {evaluated}: {msg}");
}

/// The `K` of «; K quedan fuera de la envolvente…» and the evaluated candidates of the message of a search without a valid surface.
fn outside_count(msg: &str) -> (usize, usize) {
    let k = msg
        .split("; ")
        .find_map(|part| {
            part.trim_end_matches(')')
                .strip_suffix(", pore_grid_outside")?
                .split_whitespace()
                .next()?
                .parse()
                .ok()
        })
        .unwrap_or_else(|| panic!("the message has no count of the grid: {msg}"));
    let evaluated = msg
        .split('(')
        .nth(1)
        .and_then(|s| s.split_whitespace().next()?.parse().ok())
        .unwrap_or_else(|| panic!("{msg}"));
    (k, evaluated)
}

/// Review G, G-01: a candidate whose bases of the block are **all** outside the hull is counted too (it used to be discarded
/// as «above the ground», without a count). One candidate (the circle of the base, entry `x = 30.00006`, exit `x = 0`) over a
/// grid whose right edge is at `x = 10`: the message says «1 quedan fuera».
#[test]
fn a_search_counts_the_candidate_whose_bases_are_all_outside() {
    let one_candidate = |d: &mut Value| {
        d["analysis"]["search"] = json!({"type": "circular_entry_exit", "entry": [30.00006, 30.00006],
            "exit": [0.0, 0.0], "n_entry": 1, "n_exit": 1, "n_radius": 1, "refine": false});
    };
    // With the full hull the candidate converges: it is a valid surface that only the grid discards.
    let mut full = narrow(-5.0, 65.0, "error", "tin");
    one_candidate(&mut full);
    let ok = run(&full).expect("the candidate is valid with the full hull");
    assert!(ok.results[0].fos.is_some());
    let mut d = narrow(0.0, 10.0, "error", "tin");
    one_candidate(&mut d);
    let msg = expect_no_valid_surface(run(&d));
    assert_eq!(outside_count(&msg), (1, 1), "{msg}");
}

/// The count of a whole search is not smaller than the candidates that the grid alone discards: every candidate that is valid
/// with the full hull and discarded with a narrow one (the grid ends at `x = 10`, the bases are over `x ∈ [~11, 60]`) is in `K`.
#[test]
fn the_count_of_a_search_has_every_candidate_that_only_the_grid_discards() {
    let mut full = with_search(narrow(-5.0, 65.0, "error", "tin"));
    full["analysis"]["search"]["refine"] = json!(false);
    let valid_full =
        serde_json::to_value(&run(&full).unwrap().results[0]).unwrap()["search"]["valid"]
            .as_u64()
            .expect("the search reports its valid candidates") as usize;
    assert!(
        valid_full > 10,
        "{valid_full} valid candidates with the full hull"
    );
    let mut narrow_d = with_search(narrow(0.0, 10.0, "error", "tin"));
    narrow_d["analysis"]["search"]["refine"] = json!(false);
    let msg = expect_no_valid_surface(run(&narrow_d));
    let (k, evaluated) = outside_count(&msg);
    assert!(
        k >= valid_full,
        "K = {k} of {evaluated} but {valid_full} are valid with the full hull: {msg}"
    );
}

/// Review H (H-02): the probe of the mutation that clips the head before converting. The whole model is under the datum
/// (`y ∈ [−25, −5]`) and the grid is the constant total head `H = −5`, which is the default line at `y = −5`: the base has
/// `u = γw·(−5 − y)`. Clipping `H` at 0 first made the pressure `γw·(0 − y)` (FS 1.1802 against 2.5231 of the probe).
#[test]
fn a_negative_total_head_is_converted_before_the_clip() {
    let model = || {
        let mut d = json!({
            "format": "opengeoslide", "version": "0.10", "units": "SI",
            "materials": [
                {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 19.0,
                 "cohesion": 5.0, "friction_angle": 30.0},
                {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
                 "cohesion": 40.0, "friction_angle": 38.0}
            ],
            "regions": [
                {"material": "soil", "polygon": [[0,-15],[10,-15],[30,-5],[60,-5],[60,-20],[0,-20]]},
                {"material": "rock", "polygon": [[0,-25],[60,-25],[60,-20],[0,-20]]}
            ],
            "slope": {"direction": "right_to_left"},
            "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-12,
                         "surface": {"type": "circle", "xc": 30.0, "yc": 13.0, "r": 34.0}}
        });
        d["water"] = json!({"unit_weight": GW, "pore_grids": [{"id": "g", "quantity": "total_head",
            "interpolation": "tin", "outside": "error",
            "points": [[0, -26, -5], [60, -26, -5], [0, -4, -5], [60, -4, -5]]}]});
        for m in d["materials"].as_array_mut().unwrap() {
            m["pore_grid"] = json!("g");
        }
        d
    };
    // (The twin with a default line at `y = −5` is not comparable: it makes ponded water over the left of the ground.)
    let r = report(&model());
    let mut with_pressure = 0;
    for s in r.slices.iter().filter(|s| s.weight > 0.0) {
        let y_mid = 0.5 * (s.y_base_left + s.y_base_right);
        let expected = GW * (-5.0 - y_mid).max(0.0);
        assert!(
            (s.pore_pressure - expected).abs() <= 1e-9 * expected.max(1.0),
            "u = {} against γw·(H − y) = {expected}",
            s.pore_pressure
        );
        if expected > 0.0 {
            with_pressure += 1;
        }
    }
    assert!(with_pressure > 10, "{with_pressure} bases with pressure");
    // The factor of safety of the probe (2.5231; clipping the head first gave 1.1802).
    let fos = r.fos.expect("the grid converges");
    assert!((fos - 2.5231).abs() < 5e-4, "{fos}");
}

// ------------------------------------------------------------------ point consumers outside the hull (review G, G-02)

/// The model of the review: a grid `pore_pressure` of the line `y = 6 + x/6` that covers `x ∈ [0, hull]` (every soil base of the
/// circle is at `x ≤ 32.5`), an `interface` anchor from `(36, 12)` to `(15, 12)`: it crosses the arc at `x ≈ 21.7` and its head,
/// at `x = 36`, is outside the hull when `hull = 33`.
fn anchored(hull: f64, outside: &str, interpolation: &str) -> Value {
    let mut d = base();
    for m in d["materials"].as_array_mut().unwrap() {
        m["pore_grid"] = json!("g");
    }
    let pts: Vec<Value> = [0.0, hull]
        .iter()
        .flat_map(|&x| {
            [-10.0, 0.0, 5.0, 10.0, 20.0, 25.0].map(|y| json!([x, y, GW * (6.0 + x / 6.0 - y)]))
        })
        .collect();
    d["water"] = json!({"unit_weight": GW, "pore_grids": [{"id": "g", "quantity": "pore_pressure",
        "interpolation": interpolation, "outside": outside, "points": pts}]});
    d["analysis"]["surface"] = json!({"type": "circle", "xc": 10.0, "yc": 38.0, "r": 28.5});
    d["reinforcements"] = json!([{"type": "anchor", "id": "a1", "x1": 36.0, "y1": 12.0, "x2": 15.0, "y2": 12.0,
        "application": "passive", "tensile_capacity": 1.0e6, "direction": "axial",
        "pullout": {"model": "interface", "adhesion": 2, "friction_angle": 28, "coverage": 1}}]);
    d
}

/// F10.4 for a consumer of a point: with `outside: "error"` a query outside the hull, of a reinforcement that the surface uses,
/// makes the surface invalid with the reason `pore_grid_outside`, as a base does (it was `invalid` with `m_alpha`, and the
/// forces `null`: the `NaN` of the point, which is never a zero, did not get to the reason).
#[test]
fn an_anchor_over_a_grid_that_does_not_cover_it_is_pore_grid_outside() {
    let msg = expect_no_valid_surface(run(&anchored(33.0, "error", "tin")));
    assert!(msg.contains("pore_grid_outside"), "{msg}");
    // With the hull that covers the anchor the surface converges with the force of the anchor.
    let ok = report(&anchored(60.0, "error", "tin"));
    assert!(ok.fos.is_some() && !ok.reinforcement_forces.is_empty());
    // `extrapolate` (`tps`) evaluates the spline at the head: no failure.
    assert!(run(&anchored(33.0, "extrapolate", "tps")).is_ok());
}

/// The search counts the candidate whose anchor is outside the hull, as one whose base is: one that is valid with the full hull
/// and is not with the short one (the message of a search without a valid surface names the count). Without the reason the
/// candidate was lost without a trace (6 valid of 19 with the short hull, against 13).
#[test]
fn a_search_counts_the_candidate_whose_anchor_is_outside_the_grid() {
    let searched = |hull: f64| {
        let mut d = anchored(hull, "error", "tin");
        d["analysis"].as_object_mut().unwrap().remove("surface");
        d["analysis"]["search"] = json!({"type": "circular_entry_exit", "entry": [23.333333333333332, 23.333333333333332],
            "exit": [10.0, 10.0], "n_entry": 1, "n_exit": 1, "n_radius": 1, "refine": false});
        d
    };
    let valid_full =
        serde_json::to_value(&run(&searched(60.0)).unwrap().results[0]).unwrap()["search"]["valid"]
            .as_u64()
            .expect("the search reports its valid candidates") as usize;
    assert!(valid_full >= 1, "a candidate is valid with the full hull");
    let msg = expect_no_valid_surface(run(&searched(33.0)));
    let (k, evaluated) = outside_count(&msg);
    assert!(
        k >= valid_full && k <= evaluated,
        "K = {k} of {evaluated}, {valid_full} valid with the full hull: {msg}"
    );
}

/// The pile of Ito-Matsui over a grid that does not cover it is rejected, and the message names the grid and the reason, not
/// `S/D` (the profile has no pressure at the nodes under the hull, which is not the overflow of the equations 13 and 14).
#[test]
fn a_pile_over_a_grid_that_does_not_cover_it_names_the_grid() {
    let piled = |hull: f64| {
        let mut d = anchored(hull, "error", "tin");
        pile(&mut d);
        d["analysis"]["surface"] = json!({"type": "circle", "xc": 15.0, "yc": 38.0, "r": 28.5});
        d
    };
    match run(&piled(30.0)) {
        Err(OgsError::InvalidModel(msg)) => {
            assert!(msg.contains("pore_grid_outside"), "{msg}");
            assert!(msg.contains("lateral_pressure"), "{msg}");
            assert!(
                !msg.contains("S/D"),
                "the cause is the grid, not S/D: {msg}"
            );
        }
        other => panic!("{:?}", other.map(|_| "un informe")),
    }
    // The same pile over the grid that covers it is analyzed.
    assert!(run(&piled(60.0)).is_ok());
}

// --------------------------------------------------------------------------------- a failure of the grid

/// The model of the base scaled by `s` (every coordinate and the radius), with a grid that stays at the size of the
/// original: its spline extrapolates `s` times farther than it was ever read, where it is no longer reliable.
fn scaled(s: f64, search: bool) -> Value {
    let mut d = x_of(&|_| {}, "pore_pressure", "tps");
    d["water"]["pore_grids"][0]["outside"] = json!("extrapolate");
    let scale = |v: &mut Value| {
        let a = v.as_array_mut().unwrap();
        for c in a.iter_mut() {
            *c = json!(c.as_f64().unwrap() * s);
        }
    };
    for r in d["regions"].as_array_mut().unwrap() {
        for p in r["polygon"].as_array_mut().unwrap() {
            scale(p);
        }
    }
    let surf = &mut d["analysis"]["surface"];
    for k in ["xc", "yc", "r"] {
        *surf.get_mut(k).unwrap() = json!(surf[k].as_f64().unwrap() * s);
    }
    d["water"]["unit_weight"] = json!(GW);
    if search {
        d = with_search(d);
    }
    d
}

/// E20h: a grid that cannot be evaluated at a base is an `InvalidModel` that names the grid, on a fixed surface and in a
/// search: not an invalid surface (`NoValidSurface`), not an `outside`, not a pressure of zero.
#[test]
fn a_failure_of_the_grid_is_invalid_model_and_is_propagated() {
    for search in [false, true] {
        match run(&scaled(1e11, search)) {
            Err(OgsError::InvalidModel(msg)) => {
                assert!(msg.contains("la grilla 'g'"), "{msg}");
                assert!(!msg.contains("pore_grid_outside"), "{msg}");
            }
            other => panic!(
                "search = {search}: se esperaba InvalidModel, no {:?}",
                other.map(|r| r.results[0].fos)
            ),
        }
    }
}

// ------------------------------------------------------------------------------------------------ γsat

fn weights(r: &MethodReport) -> Vec<f64> {
    r.slices.iter().map(|s| s.weight).collect()
}

/// F10.2.5: the column `γsat` of a material with a grid uses the default line if there is one, and γ if not.
#[test]
fn the_column_gsat_of_a_grid_material_follows_the_default_line_and_else_gamma() {
    let sat = |d: &mut Value| {
        d["materials"][0]["unit_weight_sat"] = json!(21.0);
        d["materials"][1]["unit_weight_sat"] = json!(26.0);
    };
    // With the default line `L`: the grid decides the pressure and `L` the weight of the column.
    let mut with_grid = x_of(&sat, "pore_pressure", "tin");
    with_grid["water"]["piezometric_line"] = json!(L);
    let line_only = y_of(&sat);
    let (a, b) = (weights(&report(&with_grid)), weights(&report(&line_only)));
    assert_eq!(a.len(), b.len());
    for (i, (p, q)) in a.iter().zip(&b).enumerate() {
        assert!(
            (p - q).abs() <= 1e-9 * q.abs().max(1.0),
            "slice {i}: {p} against {q}"
        );
    }
    // The saturated weight is visible: with γsat the column is heavier than with γ only.
    let dry_weights = weights(&report(&z_of(&|_| {})));
    assert!(
        a.iter().zip(&dry_weights).any(|(w, d)| *w > *d * 1.001),
        "γsat must weigh under the line"
    );
    // Without a default line: γ.
    let no_line = x_of(&sat, "pore_pressure", "tin");
    let plain = x_of(&|_| {}, "pore_pressure", "tin");
    let (a, b) = (weights(&report(&no_line)), weights(&report(&plain)));
    for (i, (p, q)) in a.iter().zip(&b).enumerate() {
        assert!(
            (p - q).abs() <= 1e-12 * q.abs().max(1.0),
            "slice {i}: {p} against {q}"
        );
    }
}

// ------------------------------------------------------------------------------------------------ mirror

/// F10.4: the mirror `x → −x` of a grid and of the model gives the same factor of safety (`tin` and `tps`, with a field
/// that is not a plane and a grid that does not follow the order of its points).
#[test]
fn the_mirror_of_the_model_with_a_grid_gives_the_same_factor_of_safety() {
    let field =
        |x: f64, y: f64| 120.0 - 4.0 * y + 0.7 * x + 9.0 * (0.3 * x).sin() * (0.2 * y).cos();
    let mut pts = Vec::new();
    for (i, x) in [0.0, 7.5, 15.0, 22.5, 30.0, 37.5, 45.0, 52.5, 60.0]
        .into_iter()
        .enumerate()
    {
        for (j, y) in [-5.0, 2.0, 6.5, 11.0, 16.0, 22.0].into_iter().enumerate() {
            // A jitter that makes the points irregular, so that nothing is cocircular by luck.
            let (dx, dy) = (
                0.37 * ((i * 7 + j * 3) % 5) as f64 / 5.0,
                0.21 * ((i * 3 + j * 5) % 4) as f64 / 4.0,
            );
            let (x, y) = (if i % 8 == 0 { x } else { x + dx }, y + dy);
            pts.push([x, y, field(x, y)]);
        }
    }
    let doc = |mirror: bool, interpolation: &str| {
        let s = if mirror { -1.0 } else { 1.0 };
        let mut d = base();
        for m in d["materials"].as_array_mut().unwrap() {
            m["pore_grid"] = json!("g");
        }
        let mut points: Vec<Value> = pts.iter().map(|p| json!([s * p[0], p[1], p[2]])).collect();
        if mirror {
            points.reverse();
        }
        d["water"] = json!({"unit_weight": GW, "pore_grids": [{
            "id": "g", "quantity": "pore_pressure", "interpolation": interpolation, "points": points}]});
        if mirror {
            for r in d["regions"].as_array_mut().unwrap() {
                for p in r["polygon"].as_array_mut().unwrap() {
                    p[0] = json!(-p[0].as_f64().unwrap());
                }
            }
            d["slope"]["direction"] = json!("left_to_right");
            d["analysis"]["surface"]["xc"] = json!(-30.0);
        }
        d
    };
    for interpolation in ["tin", "tps"] {
        let (a, b) = (
            report(&doc(false, interpolation)),
            report(&doc(true, interpolation)),
        );
        let (fa, fb) = (a.fos.unwrap(), b.fos.unwrap());
        assert!(
            (fa - fb).abs() <= 1e-9 * fa,
            "{interpolation}: {fa} against {fb}"
        );
        // And the grid matters: the factor is not the one of a dry model.
        let dry = report(&z_of(&|_| {})).fos.unwrap();
        assert!((fa - dry).abs() > 1e-3 * dry, "{interpolation}: {fa} {dry}");
    }
}
