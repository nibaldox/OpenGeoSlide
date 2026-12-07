//! AG-W1b-int: what exists only with the three waves together (W1a lines and notes, W1b-b `B̄`, W1b-g grids).
//!
//! - F10.2.6 with a grid: the note `pond_vs_material_line` is read on the final slices (`pore::surface_notes`) and a material with
//!   `pore_grid` is **another source** than the default line, like an own line or `dry`; a grid is not a named line, so
//!   `piezometric_line_extended` never names it;
//! - F10.5 over a grid (the sum «initial `u` of any source + `Δu`», after the clip of `u < 0`): see the second part of the file.

use ogs_core::analyze;
use ogs_core::model::Model;
use ogs_core::report::MethodReport;
use serde_json::{Value, json};

const POND: &str = "pond_vs_material_line";
const EXTENDED: &str = "piezometric_line_extended";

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

// ------------------------------------------------------------------------------------------------ F10.2.6 and grids

/// The default line is a pond over the ground of the left toe (`y = 16` over a ground of 14, from `x = 0` to `x ≈ 11`); `mid`
/// takes its pressure from a grid (`mid_grid`) or from the default line (`false`), and a polyline goes along the contact at
/// `y = 12`, under the pond, where the contact takes the weaker of `soil` and `mid`.
fn pond_model(mid_grid: bool) -> Value {
    let mut mid = json!({"id": "mid", "name": "Mid", "model": "mohr_coulomb", "unit_weight": 20.0,
        "unit_weight_sat": 21.0, "cohesion": 0.5, "friction_angle": 10.0});
    if mid_grid {
        mid["pore_grid"] = json!("g");
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 19.0,
             "unit_weight_sat": 20.5, "cohesion": 5.0, "friction_angle": 30.0},
            mid,
            {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
             "unit_weight_sat": 25.5, "cohesion": 40.0, "friction_angle": 38.0}
        ],
        "regions": [
            {"material": "soil", "polygon": [[0, 14], [10, 14], [30, 22], [60, 22], [60, 12], [0, 12]]},
            {"material": "mid", "polygon": [[0, 12], [60, 12], [60, 5], [0, 5]]},
            {"material": "rock", "polygon": [[0, 0], [60, 0], [60, 5], [0, 5]]}
        ],
        "water": {
            "unit_weight": 9.81,
            "piezometric_line": [[0, 16], [18, 16], [24, 9], [60, 16]],
            // The grid covers the whole model (`outside: error` never reaches it); it gives 30 kPa everywhere.
            "pore_grids": [{"id": "g", "quantity": "pore_pressure", "interpolation": "tin",
                "points": [[-1, -1, 30], [61, -1, 30], [61, 25, 30], [-1, 25, 30], [30, 12, 30]]}]
        },
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["spencer"], "slices": 40, "tolerance": 1e-12,
                     "surface": {"type": "polyline", "points": [[2, 15], [8, 12], [40, 12], [50, 22]]}}
    })
}

/// A base under a pond whose material takes its pressure from a grid has the note, like an own line or `dry` (F10.2.6).
#[test]
fn the_pond_note_counts_a_grid_as_another_source() {
    let r = report(&pond_model(true));
    assert!(
        r.slices
            .iter()
            .any(|s| s.h_force != 0.0 || s.weight_extra != 0.0),
        "there is a pond over the slices"
    );
    assert!(
        r.slices.iter().any(|s| s.material == 1),
        "the contact chose the material with the grid for some base"
    );
    assert!(has(&r, POND), "{:?}", r.warnings);
}

/// The same model with `mid` on the default line has no note, so the note above is the grid's.
#[test]
fn the_same_pond_without_the_grid_has_no_note() {
    let r = report(&pond_model(false));
    assert!(r.slices.iter().any(|s| s.weight_extra != 0.0));
    assert!(!has(&r, POND), "{:?}", r.warnings);
}

/// A grid is not a named line: no `piezometric_line_extended` and no `extended_piezometrics`, whatever the span of the points.
#[test]
fn a_grid_is_never_an_extended_named_line() {
    let r = report(&pond_model(true));
    assert!(!has(&r, EXTENDED), "{:?}", r.warnings);
    let json = serde_json::to_value(&r).unwrap();
    assert!(json.get("extended_piezometrics").is_none());
}

// ------------------------------------------------------------------------------------------ B̄ over a grid (F10.5)

const GAMMA_W: f64 = 9.81;
const CLAY: usize = 0;
const FILL: usize = 1;
const BBAR: f64 = 0.6;
/// The fill is a block `x ∈ [0, 24]`, `y ∈ [10, 14]` (`γ = 20`) over a clay `y ∈ [0, 10]`: `Δσv = 80` under it.
const FILL_WEIGHT: f64 = 80.0;
const FILL_END: f64 = 24.0;

/// A grid of `pore_pressure` of values `p(x, y)` over the box `[-1, 41] × [-1, 11]`, with nodes at `x = 12` and `x = 16` (a
/// plane is reproduced exactly by the TIN, and a function that is linear between those columns too). There is no default
/// line: the grid says where there is pressure.
fn grid_of(p: impl Fn(f64, f64) -> f64) -> Value {
    let pts: Vec<Value> = [-1.0, 12.0, 16.0, 41.0]
        .into_iter()
        .flat_map(|x| [-1.0, 5.0, 11.0].into_iter().map(move |y| (x, y)))
        .map(|(x, y)| json!([x, y, p(x, y)]))
        .collect();
    json!({"id": "g", "quantity": "pore_pressure", "interpolation": "tin", "points": pts})
}

/// A uniform fill over a clay (a step that slides toward `+x`) whose clay reads the grid `p`; the circle goes from the fill
/// through the clay (its lowest point is `y = 2`).
fn on_grid(p: impl Fn(f64, f64) -> f64) -> Value {
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "clay", "name": "Clay", "model": "mohr_coulomb", "unit_weight": 17.0,
             "cohesion": 15.0, "friction_angle": 20.0, "bbar": BBAR, "pore_grid": "g"},
            {"id": "fill", "name": "Fill", "model": "mohr_coulomb", "unit_weight": 20.0,
             "cohesion": 5.0, "friction_angle": 32.0, "bbar_fill": true}
        ],
        "regions": [
            {"material": "clay", "polygon": [[0,0],[40,0],[40,10],[0,10]]},
            {"material": "fill", "polygon": [[0,10],[24,10],[24,14],[0,14]]}
        ],
        "water": {"unit_weight": GAMMA_W, "pore_grids": [grid_of(p)]},
        "slope": {"direction": "left_to_right"},
        "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-12,
                     "surface": {"type": "circle", "xc": 20.0, "yc": 22.0, "r": 20.0}}
    })
}

fn mid(s: &ogs_core::slicer::Slice) -> (f64, f64) {
    (
        0.5 * (s.x_left + s.x_right),
        0.5 * (s.y_base_left + s.y_base_right),
    )
}

fn close(a: f64, b: f64, what: &str) {
    assert!(
        (a - b).abs() <= 1e-9 * a.abs().max(b.abs()).max(1.0),
        "{what}: {a} against {b}"
    );
}

/// A grid with `B̄` equals the grid shifted by `B̄·Δσv` (F10.5: «`u` of any source + `Δu`»). A marked `udl` over the whole model
/// gives the clay the same `Δσv = q` everywhere, so the twin has `B̄ = 0`, the same `udl` unmarked (the same load) and the grid
/// raised by `B̄·q`: every base, and the FS, are the same.
#[test]
fn a_grid_with_bbar_equals_the_grid_shifted_by_bbar_times_the_stress() {
    let q = 35.0;
    // `u0 > 0` at every base of the clay: the zone rule is then moot and the shift is exact.
    let p = |_x: f64, y: f64| 20.0 + 4.0 * (10.0 - y);
    let mut x = on_grid(p);
    x["materials"][FILL]["bbar_fill"] = json!(false);
    x["loads"] =
        json!([{"type": "udl", "x1": 0.0, "x2": 40.0, "q": q, "excess_pore_pressure": true}]);
    let mut y = on_grid(|px, py| p(px, py) + BBAR * q);
    y["materials"][CLAY]["bbar"] = json!(0.0);
    y["materials"][FILL]["bbar_fill"] = json!(false);
    y["loads"] = json!([{"type": "udl", "x1": 0.0, "x2": 40.0, "q": q}]);
    let (rx, ry) = (report(&x), report(&y));
    assert_eq!(rx.slices.len(), ry.slices.len());
    let mut with_excess = 0;
    for (a, b) in rx.slices.iter().zip(&ry.slices) {
        close(a.pore_pressure, b.pore_pressure, "pore_pressure");
        if a.pore_excess != 0.0 {
            close(a.pore_excess, BBAR * q, "pore_excess");
            with_excess += 1;
        }
        assert_eq!(b.pore_excess, 0.0);
    }
    assert!(with_excess > 10, "{with_excess} slices with excess");
    close(
        rx.fos.expect("x converges"),
        ry.fos.expect("y converges"),
        "FS",
    );
}

/// E20a §2 over a grid: the zone rule reads the initial `u` **of the grid** at the base. The grid gives no pressure under the
/// left of the fill (`x < 12`) and rises to 40 kPa at `x = 16`: where `u0 = 0` the fill makes no excess, though it weighs on
/// the clay; where `u0 > 0` it makes `B̄·80`; beside the fill (`x > 24`) there is nothing to make it.
#[test]
fn the_zone_rule_reads_the_grid_and_not_the_fill() {
    let u0 = |x: f64| (10.0 * (x - 12.0)).clamp(0.0, 40.0);
    let doc = on_grid(|x, _| u0(x));
    let r = report(&doc);
    let (mut dry_under_fill, mut wet_under_fill, mut beside) = (0, 0, 0);
    for s in r.slices.iter().filter(|s| s.weight > 0.0) {
        let (xm, ym) = mid(s);
        if ym >= 10.0 {
            continue; // a base in the fill: no `B̄`
        }
        let under_fill = xm < FILL_END;
        let excess = if u0(xm) > 0.0 && under_fill {
            BBAR * FILL_WEIGHT
        } else {
            0.0
        };
        close(s.pore_excess, excess, "pore_excess");
        close(s.pore_pressure, u0(xm) + excess, "pore_pressure");
        match (under_fill, u0(xm) > 0.0) {
            (true, false) => dry_under_fill += 1,
            (true, true) => wet_under_fill += 1,
            _ => beside += 1,
        }
    }
    // The three kinds of base exist, so the assertions above discriminate this rule from the one that weighs the fill always
    // (cSlope) and from the one that ignores the grid.
    assert!(
        dry_under_fill > 3,
        "{dry_under_fill} bases without pressure under the fill"
    );
    assert!(
        wet_under_fill > 3,
        "{wet_under_fill} bases with pressure under the fill"
    );
    assert!(beside > 3, "{beside} bases beside the fill");
}

/// The point consumers over a grid: the reading of `σ′v` at the element (an `interface` pullout, the pile of Ito-Matsui) adds
/// the excess like the base does. The twin has `B̄ = 0` and the grid raised by `B̄·Δσv` (the fill weighs 80 over the whole length
/// of the element): the capacity and the force are the same, and different from the model without `B̄`.
fn raised_point_pair(edit: impl Fn(&mut Value)) -> (Value, Value, Value) {
    // A small `B̄`, so that the pressure stays well under the total stress at the element.
    let hydro = |_x: f64, y: f64| GAMMA_W * (10.0 - y);
    let mk = |bbar: f64, shift: f64, fill: bool| {
        let mut d = on_grid(|x, y| hydro(x, y) + shift);
        d["materials"][CLAY]["bbar"] = json!(bbar);
        d["materials"][FILL]["bbar_fill"] = json!(fill);
        edit(&mut d);
        d
    };
    (
        mk(0.2, 0.0, true),
        mk(0.0, 0.2 * FILL_WEIGHT, false),
        mk(0.0, 0.0, false),
    )
}

#[test]
fn the_interface_of_a_reinforcement_over_a_grid_reads_the_excess() {
    let (x, y, z) = raised_point_pair(|d| {
        d["reinforcements"] = json!([{"type": "geosynthetic", "id": "G1", "x1": 18, "y1": 9, "x2": 1, "y2": 9,
            "application": "passive", "tensile_capacity": 1.0e6, "direction": "axial",
            "pullout": {"model": "interface", "adhesion": 2, "friction_angle": 28, "coverage": 1}}]);
    });
    let cap = |d: &Value| -> f64 {
        report(d)
            .reinforcement_forces
            .iter()
            .map(|f| f.available)
            .sum()
    };
    let (cx, cy, cz) = (cap(&x), cap(&y), cap(&z));
    assert!(cx.is_finite() && cx > 0.0, "{cx}");
    close(cx, cy, "the capacity with the excess over a grid");
    assert!(
        (cx - cz).abs() > 1e-3 * cz.abs(),
        "the excess must move it: {cx} against {cz}"
    );
}

#[test]
fn the_pile_over_a_grid_reads_the_excess() {
    let (x, y, z) = raised_point_pair(|d| {
        d["reinforcements"] = json!([{"id": "P1", "type": "pile", "x1": 12.0, "y1": 9.0, "x2": 12.0, "y2": 1.0,
            "application": "passive", "direction": "angle", "angle": 0.0, "spacing": 1.6,
            "lateral_pressure": {"model": "ito_matsui", "diameter": 0.8, "location": "centroid"}}]);
    });
    let force = |d: &Value| -> f64 {
        report(d)
            .reinforcement_forces
            .iter()
            .find_map(|f| f.soil_force)
            .expect("the force of the soil on the pile")
    };
    let (fx, fy, fz) = (force(&x), force(&y), force(&z));
    close(fx, fy, "the force of the pile with the excess over a grid");
    assert!(
        (fx - fz).abs() > 1e-3 * fz.abs(),
        "the excess must move it: {fx} against {fz}"
    );
}
