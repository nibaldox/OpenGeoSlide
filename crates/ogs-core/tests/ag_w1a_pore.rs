//! AG-W1a (contract `briefs/10_CONTRATOS_AG.md`, F10.2, F10.3, F10.6 and F10.8): the initial pore pressure by material.
//!
//! The pressure that the slicer puts on the base of each slice is read from the report (`slices[].pore_pressure`,
//! `weight`, the edges) and compared with the **definition** of the contract, written here with the geometry of the
//! slice and nothing of the engine:
//! - F10.2.1: the four sources (`ru`, the default line, an own line, `dry`);
//! - F10.2.3: `u = γw·Hu·max(0, y_line(x_m) − y_m)`, a line shorter than the model extended in horizontal;
//! - F10.3: `Hu` a number, or `"auto"` = `cos²α` of the secant of the line between the edges of the slice, `α = 0`
//!   outside the range of the line;
//! - F10.2.4: every vertex of every line is an edge of a slice, on a circle and on a polyline;
//! - F10.2.5: the weight of the column, piece by piece, with the line of the material of each piece («tramo»);
//! - F10.2.6 (A3): only `water.piezometric_line` makes ponded water; the informative note `pond_vs_material_line`.
//!
//! The single function `pore::material_pressure` and the consumers of the pressure (contact, SHANSEP, the laws of
//! `σ′n`, the interslice faces, the reinforcements, the pile) have their tests in `ag_w1a_consumers.rs` and in the
//! module `pore` itself.

use ogs_core::analyze;
use ogs_core::model::Model;
use ogs_core::report::{AnalysisReport, MethodReport};
use ogs_core::slicer::Slice;
use serde_json::{Value, json};

const GAMMA_W: f64 = 9.81;
const SOIL: usize = 0;
const ROCK: usize = 1;

/// A slope of 20 over a rock, with the ground `(0,10) (10,10) (30,20) (60,20)` and a horizontal contact at `y = 5`; the
/// sliding goes toward `−x`. The circle goes from the soil into the rock (its lowest point is `y = 4`).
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
        "water": {"unit_weight": GAMMA_W, "piezometric_line": [[0, 7.0], [60, 13.0]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-12,
                     "surface": {"type": "circle", "xc": 30.0, "yc": 38.0, "r": 34.0}}
    })
}

fn with_lines(mut doc: Value, lines: Value) -> Value {
    doc["water"]["piezometrics"] = lines;
    doc
}

fn report(doc: &Value) -> AnalysisReport {
    let model: Model = serde_json::from_value(doc.clone())
        .unwrap_or_else(|e| panic!("the document does not parse: {e}\n{doc}"));
    analyze(&model).unwrap_or_else(|e| panic!("the analysis failed: {e}\n{doc}"))
}

fn method(doc: &Value) -> MethodReport {
    report(doc).results.remove(0)
}

fn slices(doc: &Value) -> Vec<Slice> {
    method(doc).slices
}

/// `y` of a line at `x`, linear between its points and flat outside them (the definition, not the engine).
fn line_at(line: &[[f64; 2]], x: f64) -> f64 {
    if x <= line[0][0] {
        return line[0][1];
    }
    for w in line.windows(2) {
        if x <= w[1][0] {
            return w[0][1] + (x - w[0][0]) * (w[1][1] - w[0][1]) / (w[1][0] - w[0][0]);
        }
    }
    line[line.len() - 1][1]
}

fn x_mid(s: &Slice) -> f64 {
    0.5 * (s.x_left + s.x_right)
}

fn y_mid(s: &Slice) -> f64 {
    0.5 * (s.y_base_left + s.y_base_right)
}

/// `Hu = cos²α` of the secant of `line` between the edges of the slice (1 where the line is flat or the slice is
/// outside its range).
fn hu_auto(line: &[[f64; 2]], s: &Slice) -> f64 {
    let slope = (line_at(line, s.x_right) - line_at(line, s.x_left)) / (s.x_right - s.x_left);
    let cos = (1.0 / (1.0 + slope * slope)).sqrt();
    cos * cos
}

/// `u = γw·Hu·max(0, y_line(x_m) − y_m)`.
fn line_pressure(line: &[[f64; 2]], hu: f64, s: &Slice) -> f64 {
    GAMMA_W * hu * (line_at(line, x_mid(s)) - y_mid(s)).max(0.0)
}

fn is_soil_slice(s: &Slice) -> bool {
    s.weight > 0.0
}

const DEFAULT: [[f64; 2]; 2] = [[0.0, 7.0], [60.0, 13.0]];
const L1: [[f64; 2]; 4] = [[0.0, 3.0], [20.0, 6.0], [40.0, 9.0], [60.0, 14.0]];

fn assert_close(a: f64, b: f64, what: &str) {
    let scale = a.abs().max(b.abs()).max(1.0);
    assert!((a - b).abs() <= 1e-9 * scale, "{what}: {a} against {b}");
}

// ------------------------------------------------------------------------------------------------------- F10.2.1

/// The four sources at once: soil on the default line, rock on an own line.
#[test]
fn the_default_line_and_an_own_line_give_u_from_the_line_of_the_material() {
    let mut doc = with_lines(base(), json!([{"id": "colgada", "line": L1}]));
    doc["materials"][ROCK]["piezometric"] = json!("colgada");
    let out = slices(&doc);
    let (mut soil, mut rock, mut differs) = (0, 0, 0);
    for s in out.iter().filter(|s| is_soil_slice(s)) {
        let (line, count): (&[[f64; 2]], &mut i32) = if s.material == ROCK {
            (&L1, &mut rock)
        } else {
            (&DEFAULT, &mut soil)
        };
        *count += 1;
        assert_close(s.pore_pressure, line_pressure(line, 1.0, s), "u of a slice");
        if s.material == ROCK
            && (line_pressure(&L1, 1.0, s) - line_pressure(&DEFAULT, 1.0, s)).abs() > 1e-6
        {
            differs += 1;
        }
    }
    assert!(soil > 3 && rock > 3, "both materials must be on the base");
    assert!(differs > 3, "the own line must matter: {differs} slices");
}

/// `piezometric: "dry"`: no pressure at all in that material, the other one keeps its line.
#[test]
fn dry_gives_no_pressure_and_leaves_the_other_materials_alone() {
    let mut doc = base();
    doc["materials"][ROCK]["piezometric"] = json!("dry");
    let out = slices(&doc);
    let (mut dry, mut wet) = (0, 0);
    for s in out.iter().filter(|s| is_soil_slice(s)) {
        if s.material == ROCK {
            assert_eq!(s.pore_pressure, 0.0, "a dry slice");
            dry += 1;
        } else {
            assert_close(s.pore_pressure, line_pressure(&DEFAULT, 1.0, s), "soil");
            wet += 1;
        }
    }
    assert!(dry > 3 && wet > 3, "{dry} dry and {wet} wet slices");
}

/// A material with `ru` keeps `u = ru·σv` whatever the other materials do (F10.2.2).
#[test]
fn ru_keeps_its_rule_next_to_a_material_with_an_own_line() {
    let mut doc = with_lines(base(), json!([{"id": "colgada", "line": L1}]));
    doc["materials"][ROCK]["piezometric"] = json!("colgada");
    doc["materials"][SOIL]["ru"] = json!(0.25);
    let out = slices(&doc);
    let mut ru_slices = 0;
    for s in out
        .iter()
        .filter(|s| is_soil_slice(s) && s.material == SOIL)
    {
        assert_close(s.pore_pressure, 0.25 * s.weight / s.width, "ru·σv");
        ru_slices += 1;
    }
    assert!(ru_slices > 3);
}

// ---------------------------------------------------------------------------------------------------------- F10.3

#[test]
fn a_constant_hu_scales_u_of_the_default_line_and_of_an_own_line() {
    let mut doc = with_lines(base(), json!([{"id": "colgada", "line": L1}]));
    doc["materials"][ROCK]["piezometric"] = json!("colgada");
    doc["materials"][ROCK]["hu"] = json!(0.4);
    doc["materials"][SOIL]["hu"] = json!(0.75);
    for s in slices(&doc).iter().filter(|s| is_soil_slice(s)) {
        let (line, hu): (&[[f64; 2]], f64) = if s.material == ROCK {
            (&L1, 0.4)
        } else {
            (&DEFAULT, 0.75)
        };
        assert_close(s.pore_pressure, line_pressure(line, hu, s), "u with Hu");
    }
}

/// `"auto"`: `cos²α` of the secant of the line of the material over the slice, and it is not `cos α`.
#[test]
fn hu_auto_is_cos_squared_of_the_secant_inside_the_range_of_the_line() {
    let mut doc = with_lines(base(), json!([{"id": "colgada", "line": L1}]));
    doc["materials"][ROCK]["piezometric"] = json!("colgada");
    doc["materials"][ROCK]["hu"] = json!("auto");
    doc["materials"][SOIL]["hu"] = json!("auto");
    let mut checked = 0;
    for s in slices(&doc).iter().filter(|s| is_soil_slice(s)) {
        let line: &[[f64; 2]] = if s.material == ROCK { &L1 } else { &DEFAULT };
        let hu = hu_auto(line, s);
        assert_close(
            s.pore_pressure,
            line_pressure(line, hu, s),
            "u with Hu auto",
        );
        // The mutation that gives `cos α` is far from the contract wherever the line is inclined.
        let wrong = hu.sqrt();
        if (hu - wrong).abs() > 1e-3 && line_pressure(line, 1.0, s) > 1e-3 {
            assert!(
                (s.pore_pressure - line_pressure(line, wrong, s)).abs() > 1e-6,
                "cos α is not cos²α"
            );
            checked += 1;
        }
    }
    assert!(checked > 5, "{checked} slices with an inclined line");
}

/// A line that covers only part of the model: inside its range `Hu = cos²α`, outside it `α = 0` (`Hu = 1`) and the
/// line is extended in horizontal (F10.2.3, F10.3).
#[test]
fn hu_auto_is_one_outside_the_range_of_a_line_shorter_than_the_model() {
    let short = [[22.0, 6.0], [40.0, 11.0]];
    let mut doc = with_lines(base(), json!([{"id": "corta", "line": short}]));
    doc["materials"][ROCK]["piezometric"] = json!("corta");
    doc["materials"][ROCK]["hu"] = json!("auto");
    let (mut inside, mut outside) = (0, 0);
    for s in slices(&doc)
        .iter()
        .filter(|s| is_soil_slice(s) && s.material == ROCK)
    {
        let hu = hu_auto(&short, s);
        assert_close(s.pore_pressure, line_pressure(&short, hu, s), "u");
        if s.x_left >= 22.0 - 1e-9 && s.x_right <= 40.0 + 1e-9 {
            assert!(hu < 0.999, "inside the range the line is inclined");
            inside += 1;
        } else if s.x_right <= 22.0 + 1e-9 || s.x_left >= 40.0 - 1e-9 {
            assert_eq!(hu, 1.0, "outside the range α = 0");
            outside += 1;
        }
    }
    assert!(inside > 2, "{inside} slices inside the range");
    assert!(outside > 0, "{outside} slices outside the range");
}

/// `Hu = 0` leaves no pressure from the line; `Hu = 1` is the document without the field.
#[test]
fn hu_zero_gives_no_pressure_and_hu_one_is_the_default() {
    let mut zero = base();
    zero["materials"][SOIL]["hu"] = json!(0.0);
    for s in slices(&zero)
        .iter()
        .filter(|s| is_soil_slice(s) && s.material == SOIL)
    {
        assert_eq!(s.pore_pressure, 0.0);
    }
    let mut one = base();
    one["materials"][SOIL]["hu"] = json!(1.0);
    assert_eq!(slices(&one), slices(&base()));
}

// ------------------------------------------------------------------------------------------------------- F10.2.3

/// A line that stops before the model ends is extended in horizontal with the value of its end.
#[test]
fn a_line_shorter_than_the_model_is_extended_in_horizontal() {
    let short = [[20.0, 6.0], [35.0, 9.0]];
    let mut doc = with_lines(base(), json!([{"id": "corta", "line": short}]));
    doc["materials"][ROCK]["piezometric"] = json!("corta");
    let (mut left, mut right) = (0, 0);
    for s in slices(&doc)
        .iter()
        .filter(|s| is_soil_slice(s) && s.material == ROCK)
    {
        assert_close(
            s.pore_pressure,
            line_pressure(&short, 1.0, s),
            "u of a short line",
        );
        if x_mid(s) < 20.0 {
            left += 1;
        }
        if x_mid(s) > 35.0 {
            right += 1;
        }
    }
    assert!(
        left + right > 0,
        "the circle must leave the line: {left} {right}"
    );
}

// ------------------------------------------------------------------------------------------------------- F10.2.4

/// Every vertex of every line, the default one and the named ones, inside the sliding range is an edge of a slice.
fn assert_vertices_are_edges(out: &[Slice], lines: &[&[[f64; 2]]], span: (f64, f64)) {
    let mut seen = 0;
    for line in lines {
        for p in line.iter() {
            if p[0] <= span.0 + 1e-6 || p[0] >= span.1 - 1e-6 {
                continue;
            }
            let on_edge = out
                .iter()
                .any(|s| (s.x_left - p[0]).abs() <= 1e-9 || (s.x_right - p[0]).abs() <= 1e-9);
            assert!(on_edge, "the vertex x = {} is not an edge of a slice", p[0]);
            seen += 1;
        }
    }
    assert!(seen >= 4, "{seen} vertices checked");
}

#[test]
fn every_vertex_of_every_line_is_a_node_of_the_slicing_of_a_circle() {
    let line_b = [
        [0.0, 2.0],
        [17.3, 4.0],
        [26.1, 7.0],
        [44.7, 10.0],
        [60.0, 12.0],
    ];
    let doc = with_lines(
        base(),
        json!([{"id": "a", "line": L1}, {"id": "b", "line": line_b}]),
    );
    let mut doc = doc;
    doc["materials"][ROCK]["piezometric"] = json!("a");
    doc["materials"][SOIL]["piezometric"] = json!("b");
    let out = slices(&doc);
    let span = (out[0].x_left, out[out.len() - 1].x_right);
    assert_vertices_are_edges(&out, &[&L1, &line_b, &DEFAULT], span);
}

#[test]
fn every_vertex_of_every_line_is_a_node_of_the_slicing_of_a_polyline() {
    let line_b = [
        [0.0, 2.0],
        [17.3, 4.0],
        [26.1, 7.0],
        [44.7, 10.0],
        [60.0, 12.0],
    ];
    let mut doc = with_lines(
        base(),
        json!([{"id": "a", "line": L1}, {"id": "b", "line": line_b}]),
    );
    doc["materials"][ROCK]["piezometric"] = json!("a");
    doc["materials"][SOIL]["piezometric"] = json!("b");
    doc["analysis"]["methods"] = json!(["spencer"]);
    doc["analysis"]["surface"] = json!({"type": "polyline",
        "points": [[12.0, 10.5], [22.0, 5.5], [34.0, 4.5], [48.0, 12.0], [55.0, 20.0]]});
    let out = slices(&doc);
    let span = (out[0].x_left, out[out.len() - 1].x_right);
    assert_vertices_are_edges(&out, &[&L1, &line_b, &DEFAULT], span);
}

// ------------------------------------------------------------------------------------------------------- F10.2.5

/// The line of a material over a slice (`None`: `dry`).
type LineOf<'a> = dyn Fn(usize, &Slice) -> Option<Vec<[f64; 2]>> + 'a;

/// The weight of a slice by the rule «tramo»: each piece of the column weighs `γsat` under the line of **its own**
/// material and `γ` over it. `line_of` gives that line (`None`: `dry`, the whole piece weighs `γ`).
fn column_weight(doc: &Value, s: &Slice, line_of: &LineOf<'_>) -> f64 {
    let x = x_mid(s);
    let ground = s.y_top_mid;
    // The contact of the two units is horizontal at y = 5.
    let pieces: [(usize, f64, f64); 2] = [(SOIL, 5.0, ground), (ROCK, 0.0, 5.0)];
    let mut sum = 0.0;
    for (mat, lo, hi) in pieces {
        let (lo, hi) = (lo.max(y_mid(s)), hi.min(ground));
        if hi <= lo {
            continue;
        }
        let m = &doc["materials"][mat];
        let gamma = m["unit_weight"].as_f64().unwrap();
        let gamma_sat = m["unit_weight_sat"].as_f64().unwrap();
        sum += match line_of(mat, s) {
            Some(line) => {
                let z = line_at(&line, x);
                let below = (hi.min(z) - lo).max(0.0);
                gamma_sat * below + gamma * ((hi - lo) - below)
            }
            None => gamma * (hi - lo),
        };
    }
    sum * s.width
}

/// A hanging stratum under an own line: the soil keeps the default line and the rock has its own. Each piece weighs by
/// the line of its material, which is not the line of the material of the base (X56 §1.3).
#[test]
fn the_weight_of_the_column_follows_the_line_of_each_piece() {
    let high = [[0.0, 9.0], [60.0, 18.0]];
    let mut doc = with_lines(base(), json!([{"id": "alta", "line": high}]));
    // The soil takes the own line, the rock the default one: the two rules differ in every slice of the rock.
    doc["materials"][SOIL]["piezometric"] = json!("alta");
    let out = slices(&doc);
    let by_piece = |mat: usize, _: &Slice| -> Option<Vec<[f64; 2]>> {
        Some(if mat == SOIL {
            high.to_vec()
        } else {
            DEFAULT.to_vec()
        })
    };
    let (mut checked, mut apart) = (0, 0);
    for s in out.iter().filter(|s| is_soil_slice(s)) {
        let expected = column_weight(&doc, s, &by_piece);
        assert_close(s.weight, expected, "the weight of the slice");
        // The rule that takes the line of the base for every piece.
        let by_base = |_: usize, s: &Slice| -> Option<Vec<[f64; 2]>> {
            Some(if s.material == SOIL {
                high.to_vec()
            } else {
                DEFAULT.to_vec()
            })
        };
        if (column_weight(&doc, s, &by_base) - expected).abs() > 1e-3 {
            apart += 1;
        }
        checked += 1;
    }
    assert!(checked > 10);
    assert!(apart > 3, "the two rules must differ: {apart} slices");
}

/// `dry` weighs `γ`, and a material with `ru` keeps the default line for its `γsat` (F10.2.5).
#[test]
fn a_dry_material_weighs_gamma_and_ru_keeps_the_default_line() {
    let mut doc = with_lines(base(), json!([{"id": "alta", "line": L1}]));
    doc["materials"][ROCK]["piezometric"] = json!("dry");
    doc["materials"][SOIL]["ru"] = json!(0.2);
    let rule = |mat: usize, _: &Slice| -> Option<Vec<[f64; 2]>> {
        (mat == SOIL).then(|| DEFAULT.to_vec())
    };
    let mut rock_pieces = 0;
    for s in slices(&doc).iter().filter(|s| is_soil_slice(s)) {
        assert_close(s.weight, column_weight(&doc, s, &rule), "the weight");
        if y_mid(s) < 5.0 {
            rock_pieces += 1;
        }
    }
    assert!(rock_pieces > 3);
}

// ------------------------------------------------------------------------------------------------------- F10.2.6

/// Ponded water over the toe: the default line above the ground for `x < 18`.
fn pond() -> Value {
    let mut doc = base();
    doc["water"]["piezometric_line"] = json!([[0, 14.0], [18, 14.0], [24, 9.0], [60, 13.0]]);
    doc
}

fn has_pond(slices: &[Slice]) -> bool {
    slices.iter().any(|s| s.weight_extra > 0.0)
}

/// An own line above the ground makes no water over it (A3): only `water.piezometric_line` does.
#[test]
fn a_line_of_a_material_never_makes_ponded_water() {
    // The default line stays under the ground everywhere; the line of the soil goes over the toe.
    let over = [[0.0, 14.0], [10.0, 14.0], [30.0, 22.0], [60.0, 24.0]];
    let mut doc = with_lines(base(), json!([{"id": "sobre", "line": over}]));
    doc["materials"][SOIL]["piezometric"] = json!("sobre");
    let r = method(&doc);
    assert!(
        !has_pond(&r.slices),
        "no weight of water from a material line"
    );
    assert!(
        r.slices.iter().all(|s| s.h_force == 0.0),
        "no thrust of water from a material line"
    );
    assert!(!r.warnings.contains(&"water_above_ground".to_string()));
    // Its pressure is still `γw·(y_line − y_m)`, not clipped to the ground (E3).
    for s in r
        .slices
        .iter()
        .filter(|s| is_soil_slice(s) && s.material == SOIL)
    {
        assert_close(s.pore_pressure, line_pressure(&over, 1.0, s), "u");
    }
}

/// The default line above the ground makes the water, and a base whose material has an own line says it (F10.2.6).
#[test]
fn ponded_water_over_a_base_with_an_own_line_gives_the_informative_note() {
    let toe = [[0.0, 8.0], [20.0, 9.0], [60.0, 12.0]];
    let mut doc = with_lines(pond(), json!([{"id": "propia", "line": toe}]));
    doc["materials"][SOIL]["piezometric"] = json!("propia");
    let r = method(&doc);
    assert!(has_pond(&r.slices), "the default line makes the pond");
    assert!(
        r.warnings.contains(&"pond_vs_material_line".to_string()),
        "{:?}",
        r.warnings
    );
    // The same with `dry`.
    let mut dry = pond();
    dry["materials"][SOIL]["piezometric"] = json!("dry");
    assert!(
        method(&dry)
            .warnings
            .contains(&"pond_vs_material_line".to_string())
    );
    // Over a base on the default line, or with `ru`, there is no note.
    assert!(
        !method(&pond())
            .warnings
            .contains(&"pond_vs_material_line".to_string())
    );
    let mut ru = pond();
    ru["materials"][SOIL]["ru"] = json!(0.2);
    assert!(
        !method(&ru)
            .warnings
            .contains(&"pond_vs_material_line".to_string())
    );
    // No pond, no note.
    let mut dry_no_pond = base();
    dry_no_pond["materials"][SOIL]["piezometric"] = json!("dry");
    assert!(
        !method(&dry_no_pond)
            .warnings
            .contains(&"pond_vs_material_line".to_string())
    );
}
