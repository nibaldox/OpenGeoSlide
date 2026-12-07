//! AG-W1b-b (F10.5, F10.6, E20a §2): the crate-private functions of the excess of `B̄`, on a prepared model without a
//! slicer: the point function [`point_excess`], the force of a face piece, and the face of E13k that reads them. The
//! slices, the contact and the consumers that the report shows are in `tests/ag_w1b_bbar.rs`.

use super::*;
use crate::slicer::{Slice, ZERO_SLICE, interslice_face_strength};
use serde_json::{Value, json};

const GW: f64 = 10.0;
const BBAR: f64 = 0.6;

/// A clay `y ∈ [0, 10]` (`γ = 17`, `B̄ = 0.6`) under a fill `y ∈ [10, 14]` (`γ = 20`, a source of excess), over `x ∈ [0, 10]`;
/// the default line flat at 8. `edit` changes the document.
fn doc(edit: impl FnOnce(&mut Value)) -> Value {
    let mut doc = json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "clay", "name": "Clay", "model": "mohr_coulomb", "unit_weight": 17.0,
             "cohesion": 5.0, "friction_angle": 20.0, "bbar": BBAR},
            {"id": "fill", "name": "Fill", "model": "mohr_coulomb", "unit_weight": 20.0,
             "cohesion": 2.0, "friction_angle": 30.0, "bbar_fill": true}
        ],
        "regions": [
            {"material": "clay", "polygon": [[0,0],[10,0],[10,10],[0,10]]},
            {"material": "fill", "polygon": [[0,10],[10,10],[10,14],[0,14]]}
        ],
        "water": {"unit_weight": GW, "piezometric_line": [[0, 8.0], [10, 8.0]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {}
    });
    edit(&mut doc);
    doc
}

fn prepared(doc: &Value) -> PreparedModel {
    let model: Model = serde_json::from_value(doc.clone()).unwrap();
    validate(&model).unwrap();
    PreparedModel::new(&model).unwrap()
}

fn close(a: f64, b: f64) {
    assert!(
        (a - b).abs() <= 1e-9 * a.abs().max(b.abs()).max(1.0),
        "{a} against {b}"
    );
}

/// The column of `pm` at `x` and its ground.
fn column(pm: &PreparedModel, x: f64) -> (Vec<(f64, f64, usize)>, f64) {
    let (mut column, mut scratch) = (Vec::new(), Vec::new());
    pm.column(x, &mut column, &mut scratch);
    (column, pm.top_at(x).unwrap())
}

fn excess_at(pm: &PreparedModel, material: usize, x: f64, y: f64, u: f64) -> f64 {
    let (col, top) = column(pm, x);
    point_excess(pm, material, x, y, u, &col, top)
}

// ------------------------------------------------------------------------------------------------ point_excess

/// `Δu = B̄·Δσv` at a point: the fill above it (`γ·h`), and the marked `udl` that holds `x`, ends included.
#[test]
fn the_point_reads_the_fill_above_it_and_the_marked_loads() {
    let pm = prepared(&doc(|_| {}));
    // The fill weighs 80 over any point of the clay; the clay itself is not a source.
    close(excess_at(&pm, 0, 5.0, 3.0, 50.0), BBAR * 80.0);
    // A point inside the fill sees the part of the fill that is above it: 20·(14 − 12) = 40 (but its material has no B̄).
    assert_eq!(excess_at(&pm, 1, 5.0, 12.0, 50.0), 0.0);
    // A marked `udl` adds its `q` at the points of its span, the ends included, and only there.
    let pm = prepared(&doc(|d| {
        d["loads"] = json!([
            {"type": "udl", "x1": 2.0, "x2": 6.0, "q": 30.0, "excess_pore_pressure": true},
            {"type": "udl", "x1": 6.0, "x2": 9.0, "q": 500.0, "excess_pore_pressure": false}
        ]);
    }));
    close(excess_at(&pm, 0, 4.0, 3.0, 50.0), BBAR * (80.0 + 30.0));
    close(excess_at(&pm, 0, 2.0, 3.0, 50.0), BBAR * (80.0 + 30.0));
    close(excess_at(&pm, 0, 6.0, 3.0, 50.0), BBAR * (80.0 + 30.0));
    close(excess_at(&pm, 0, 7.0, 3.0, 50.0), BBAR * 80.0);
}

/// E20a §2: no excess where the initial `u` is ≤ 0, for the fill and for the loads alike.
#[test]
fn the_point_has_no_excess_where_the_initial_pressure_is_not_positive() {
    let pm = prepared(&doc(|d| {
        d["loads"] = json!([{"type": "udl", "x1": 0.0, "x2": 10.0, "q": 30.0, "excess_pore_pressure": true}]);
    }));
    assert_eq!(excess_at(&pm, 0, 5.0, 3.0, 0.0), 0.0);
    assert_eq!(excess_at(&pm, 0, 5.0, 3.0, -1.0), 0.0);
    assert!(excess_at(&pm, 0, 5.0, 3.0, 1e-9) > 0.0);
    // The fill alone (no load) has the same rule: it is not the rule of cSlope, which weighs it over the line.
    let pm = prepared(&doc(|_| {}));
    assert_eq!(excess_at(&pm, 0, 5.0, 3.0, 0.0), 0.0);
}

/// The `B̄` is the one of the material of the point, not the one of the fill or of the column above it.
#[test]
fn the_point_uses_the_bbar_of_its_own_material() {
    let pm = prepared(&doc(|d| {
        d["materials"][0]["bbar"] = json!(0.25);
        d["materials"][1]["bbar"] = json!(0.9);
    }));
    close(excess_at(&pm, 0, 5.0, 3.0, 50.0), 0.25 * 80.0);
    close(excess_at(&pm, 1, 5.0, 12.0, 50.0), 0.9 * 40.0);
}

/// The fill weighs `γsat` under the line, as the weight of the slice does (the pieces of F10.2.5).
#[test]
fn the_point_weighs_the_fill_with_gsat_under_the_line() {
    let pm = prepared(&doc(|d| {
        d["materials"][1]["unit_weight_sat"] = json!(23.0);
        d["water"]["piezometric_line"] = json!([[0, 12.0], [10, 12.0]]);
    }));
    // The fill: 2 m under the line at 12 (γsat) and 2 m over it (γ).
    close(
        excess_at(&pm, 0, 5.0, 3.0, 50.0),
        BBAR * (2.0 * 23.0 + 2.0 * 20.0),
    );
}

/// Without active excess the point function is exactly `0`: no `B̄`, no source, or neutral values.
#[test]
fn the_point_is_zero_without_an_active_excess() {
    // `B̄ = 0` everywhere: the prepared model has no excess.
    let pm = prepared(&doc(|d| d["materials"][0]["bbar"] = json!(0.0)));
    assert_eq!(excess_at(&pm, 0, 5.0, 3.0, 50.0), 0.0);
    assert!(face_load(&pm, 5.0).is_none());
    // `B̄ > 0` and no source of load: inactive.
    let pm = prepared(&doc(|d| d["materials"][1]["bbar_fill"] = json!(false)));
    assert_eq!(excess_at(&pm, 0, 5.0, 3.0, 50.0), 0.0);
    assert!(face_load(&pm, 5.0).is_none());
    assert_eq!(bbar_of(&pm, 0), (0.0, false));
}

// ----------------------------------------------------------------------------------------- face_piece_force

/// `∫ Δu dy` of a piece: the load and the fill above (`base`) over the part under `zone_hi`, plus the growth of its own fill.
#[test]
fn the_force_of_a_face_piece_is_the_integral_of_the_excess_over_its_zone() {
    // No growth: `B̄·base·length` over `[2, 6]`.
    close(
        face_piece_force(0.5, 10.0, None, 2.0, 6.0, 9.0),
        0.5 * 10.0 * 4.0,
    );
    // The zone ends inside the piece at 4: the part `[2, 4]` only.
    close(
        face_piece_force(0.5, 10.0, None, 2.0, 6.0, 4.0),
        0.5 * 10.0 * 2.0,
    );
    // The zone is under the piece: nothing.
    assert_eq!(face_piece_force(0.5, 10.0, None, 2.0, 6.0, 2.0), 0.0);
    assert_eq!(
        face_piece_force(0.5, 10.0, None, 2.0, 6.0, f64::NEG_INFINITY),
        0.0
    );
    // Its own fill grows `γ` per metre from the top: `Δσv(y) = base + γ·(6 − y)`, `∫` over `[2, 6]` = `base·4 + γ·8`.
    close(
        face_piece_force(1.0, 10.0, Some(20.0), 2.0, 6.0, 9.0),
        10.0 * 4.0 + 20.0 * 8.0,
    );
    // … and over `[2, 4]` only: `base·2 + γ·(½(16 − 4))`.
    close(
        face_piece_force(1.0, 10.0, Some(20.0), 2.0, 6.0, 4.0),
        10.0 * 2.0 + 20.0 * 6.0,
    );
    // Without `B̄` nothing.
    assert_eq!(face_piece_force(0.0, 10.0, Some(20.0), 2.0, 6.0, 9.0), 0.0);
}

// ----------------------------------------------------------------------------------------------- the face

fn face_slice(x_left: f64, x_right: f64) -> Slice {
    Slice {
        x_left,
        x_right,
        y_base_left: 4.0,
        y_base_right: 4.0,
        width: x_right - x_left,
        base_length: x_right - x_left,
        ..ZERO_SLICE
    }
}

/// The resultant of the water on the face of E13k (`FaceStrength::water_force`) with a line and the fill: the
/// hydrostatic `½γw·h²` plus `B̄·Δσv·h` over the clay under the line (the zone rule: nothing over it).
#[test]
fn the_face_water_force_has_the_excess_under_the_line() {
    let face = |pm: &PreparedModel| {
        interslice_face_strength(pm, &face_slice(3.0, 5.0), &face_slice(5.0, 7.0))
    };
    // The clay from 4 to 10, the line at 8: hydrostatic ½·10·4² = 80; the excess `B̄·80` over `[4, 8]`.
    let with = face(&prepared(&doc(|_| {})));
    close(with.water_force, 80.0 + BBAR * 80.0 * 4.0);
    // Without `B̄` it is the hydrostatic force alone, as before.
    let without = face(&prepared(&doc(|d| d["materials"][0]["bbar"] = json!(0.0))));
    close(without.water_force, 80.0);
    // A marked `udl` over the face adds `B̄·q` over the same part: the fill is no source here.
    let load = face(&prepared(&doc(|d| {
        d["materials"][1]["bbar_fill"] = json!(false);
        d["loads"] = json!([{"type": "udl", "x1": 0.0, "x2": 10.0, "q": 20.0, "excess_pore_pressure": true}]);
    })));
    close(load.water_force, 80.0 + BBAR * 20.0 * 4.0);
    // A `udl` that does not hold the face adds nothing.
    let apart = face(&prepared(&doc(|d| {
        d["materials"][1]["bbar_fill"] = json!(false);
        d["loads"] = json!([{"type": "udl", "x1": 8.0, "x2": 10.0, "q": 20.0, "excess_pore_pressure": true}]);
    })));
    close(apart.water_force, 80.0);
}

/// A face over the line has no excess (E20a §2): the line at 3 is under the face base at 4.
#[test]
fn the_face_has_no_excess_over_the_line() {
    let pm = prepared(&doc(|d| {
        d["water"]["piezometric_line"] = json!([[0, 3.0], [10, 3.0]])
    }));
    let face = interslice_face_strength(&pm, &face_slice(3.0, 5.0), &face_slice(5.0, 7.0));
    assert_eq!(face.water_force, 0.0);
}

/// A material with `ru`: `u = ru·σv`, the excess adds over the whole clay (the zone rule reads `ru·σv > 0`).
#[test]
fn the_face_adds_the_excess_to_ru() {
    let pm = prepared(&doc(|d| d["materials"][0]["ru"] = json!(0.3)));
    let face = interslice_face_strength(&pm, &face_slice(3.0, 5.0), &face_slice(5.0, 7.0));
    // `∫ ru·σv dy` over the clay `[4, 10]`: σv = 80 + 17·(10 − y) → 80·6 + ½·17·36 = 786; the excess `B̄·80·6`.
    close(face.water_force, 0.3 * 786.0 + BBAR * 80.0 * 6.0);
}

/// The sampled laws of the face (here SHANSEP) take `σ′v − u` with the excess at each point.
#[test]
fn the_face_of_a_sampled_law_reads_the_excess() {
    let params = json!({"ratio": 0.28, "ocr": 1.6, "exponent": 0.8});
    let pm = prepared(&doc(|d| {
        d["materials"][0] = json!({"id": "clay", "name": "Clay", "model": "shansep", "unit_weight": 17.0,
            "shansep": params, "bbar": BBAR});
    }));
    let face = interslice_face_strength(&pm, &face_slice(3.0, 5.0), &face_slice(5.0, 7.0));
    let crate::strength::StrengthLaw::Shansep(p) = &pm.materials[0].law else {
        panic!("a SHANSEP material")
    };
    // `Σ su(σv − u)·step` over the 40 midpoints of the clay `[4, 10]`; `u = γw·(8 − y)⁺ + B̄·80` under the line.
    let step = 6.0 / 40.0;
    let expected: f64 = (0..40)
        .map(|i| {
            let y = 4.0 + (i as f64 + 0.5) * step;
            let sigma = 80.0 + 17.0 * (10.0 - y);
            let u = if y < 8.0 {
                GW * (8.0 - y) + BBAR * 80.0
            } else {
                0.0
            };
            crate::shansep::su_at(p, sigma - u, y) * step
        })
        .sum();
    // Plus the cohesion of the fill over the clay: 2 kPa over 4 m.
    close(face.cohesion_force, expected + 2.0 * 4.0);
}

// ------------------------------------------------------------------------------- the face over a grid (W1b-int)

/// The face of [`doc`] with the clay on a grid of total head `h` (`u = γw·(h − y)⁺`: what a line at `h` gives) and no default
/// line, so that the grid alone says where the initial pressure is positive.
fn grid_doc(h: f64, edit: impl FnOnce(&mut Value)) -> Value {
    doc(|d| {
        d["water"] = json!({"unit_weight": GW, "pore_grids": [{"id": "g", "quantity": "total_head",
            "interpolation": "tin", "points": [[-1, -1, h], [11, -1, h], [11, 15, h], [-1, 15, h]]}]});
        d["materials"][0]["pore_grid"] = json!("g");
        edit(d);
    })
}

/// F10.4 and F10.5 on a face: with `B̄` the force of the water over a grid is the one over the line that the grid reproduces
/// (hydrostatic plus `B̄·Δσv` over the clay under the level), where the zone rule is the grid's `u > 0`. The level is at a
/// panel boundary of the Simpson rule of the hydrostatic part (`y = 7` in `[4, 10]`), so both are exact.
#[test]
fn the_face_water_force_over_a_grid_has_the_excess_where_the_grid_has_pressure() {
    let face = |pm: &PreparedModel| {
        interslice_face_strength(pm, &face_slice(3.0, 5.0), &face_slice(5.0, 7.0))
    };
    let on_grid = face(&prepared(&grid_doc(7.0, |_| {})));
    let on_line = face(&prepared(&doc(|d| {
        d["water"]["piezometric_line"] = json!([[0, 7.0], [10, 7.0]])
    })));
    // Hydrostatic ½·10·3² = 45; the excess `B̄·80` over `[4, 7]`.
    close(on_line.water_force, 45.0 + BBAR * 80.0 * 3.0);
    close(on_grid.water_force, on_line.water_force);
    // Without `B̄` it is the hydrostatic force alone: the excess is what the grid branch adds.
    let plain = face(&prepared(&grid_doc(7.0, |d| {
        d["materials"][0]["bbar"] = json!(0.0)
    })));
    close(plain.water_force, 45.0);
    // A marked `udl` over the face: `B̄·q` over the same part (the fill is no source here).
    let load = face(&prepared(&grid_doc(7.0, |d| {
        d["materials"][1]["bbar_fill"] = json!(false);
        d["loads"] = json!([{"type": "udl", "x1": 0.0, "x2": 10.0, "q": 20.0, "excess_pore_pressure": true}]);
    })));
    close(load.water_force, 45.0 + BBAR * 20.0 * 3.0);
}

/// The zone rule over a grid is the grid's: a grid that gives no pressure at the face (`u = 0` everywhere, here the level under the
/// base of the face) gives no excess, however much `Δσv` there is.
#[test]
fn the_face_over_a_grid_without_pressure_has_no_excess() {
    let pm = prepared(&grid_doc(3.0, |_| {}));
    let face = interslice_face_strength(&pm, &face_slice(3.0, 5.0), &face_slice(5.0, 7.0));
    assert_eq!(face.water_force, 0.0);
}

/// The stretch with pressure is not always one below a level: a grid with a layer of pressure between two levels gives the
/// excess over that layer only (`Δσv` constant over the clay: the fill above it, `B̄·80·thickness`: 96 for 2 m).
#[test]
fn the_face_excess_follows_a_layer_of_pressure_of_the_grid() {
    let h = |y: f64| if (5.0..=7.0).contains(&y) { 20.0 } else { 0.0 };
    // `pore_pressure` of 20 kPa between y = 5 and y = 7, 0 elsewhere (two nodes at each end of the layer).
    let points: Vec<Value> = [-1.0, 4.9999, 5.0, 7.0, 7.0001, 15.0]
        .into_iter()
        .flat_map(|y| [json!([-1, y, h(y)]), json!([11, y, h(y)])])
        .collect();
    let force = |bbar: f64| {
        let pm = prepared(&doc(|d| {
            d["water"] = json!({"unit_weight": GW, "pore_grids": [{"id": "g", "quantity": "pore_pressure",
                "interpolation": "tin", "points": points}]});
            d["materials"][0]["pore_grid"] = json!("g");
            d["materials"][0]["bbar"] = json!(bbar);
        }));
        interslice_face_strength(&pm, &face_slice(3.0, 5.0), &face_slice(5.0, 7.0)).water_force
    };
    // The hydrostatic part (Simpson over a layer with sharp ramps) is the same with and without `B̄`: the difference is the
    // excess alone, over the layer `[5, 7]` (the ramps of 1e-4 m at its ends add about 1e-4 of the thickness).
    let got = force(BBAR) - force(0.0);
    let expected = BBAR * 80.0 * 2.0;
    assert!((got - expected).abs() < 0.05, "{got} against {expected}");
}

/// The sampled laws of the face over a grid read `σ′v − (u + Δu)` at each point, as over the line that the grid reproduces.
#[test]
fn the_face_of_a_sampled_law_over_a_grid_reads_the_excess() {
    let shansep = |d: &mut Value| {
        d["materials"][0] = json!({"id": "clay", "name": "Clay", "model": "shansep", "unit_weight": 17.0,
            "shansep": {"ratio": 0.28, "ocr": 1.6, "exponent": 0.8}, "bbar": BBAR});
    };
    let face = |pm: &PreparedModel| {
        interslice_face_strength(pm, &face_slice(3.0, 5.0), &face_slice(5.0, 7.0)).cohesion_force
    };
    let on_grid = face(&prepared(&grid_doc(8.0, |d| {
        shansep(d);
        d["materials"][0]["pore_grid"] = json!("g");
    })));
    let on_line = face(&prepared(&doc(shansep)));
    close(on_grid, on_line);
    // And it is the excess that moves it.
    let no_excess = face(&prepared(&grid_doc(8.0, |d| {
        shansep(d);
        d["materials"][0]["pore_grid"] = json!("g");
        d["materials"][0]["bbar"] = json!(0.0);
    })));
    assert!(
        (on_grid - no_excess).abs() > 0.1,
        "{on_grid} against {no_excess}"
    );
}
