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
        r.slices.iter().any(|s| s.h_force != 0.0 || s.weight_extra != 0.0),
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
