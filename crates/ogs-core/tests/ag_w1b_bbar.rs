//! AG-W1b-b (contract `briefs/10_CONTRATOS_AG.md`, F10.5, F10.6 and F10.8; E20a §2): the excess of pore pressure of `B̄`.
//!
//! The pressure that the slicer puts on the base of each slice is read from the report (`slices[].pore_pressure`,
//! `pore_excess`, the edges) and compared with the **definition** of the contract, written here with the geometry of the
//! slice and nothing of the engine:
//!
//! - `Δσv` of the slice: the weight of the pieces of the column of the `bbar_fill` materials over the width, plus the `q`
//!   of the marked `udl` that act on the slice (the vertical load);
//! - `Δu = B̄(material of the base)·Δσv`, added to the initial `u` of any source (a line with `Hu`, `ru`);
//! - the zone rule of E20a §2: nothing where the initial `u` is ≤ 0, for the fill and for the loads alike (in both
//!   directions: a slice under the line has the excess, a slice over it has none);
//! - the contact: each candidate carries its own complete `u`, initial plus excess;
//! - the consumers (SHANSEP, the loop of `σ′n`, the interface of a reinforcement, the pile) read the pressure with the
//!   excess, by equivalence of sources: the excess of a uniform fill is the pressure of a line that rises by `B̄·Δσv/γw`;
//! - `pore_excess` is serialized only when it is not zero, and `B̄ = 0` (or `excess_pore_pressure: false`) is the
//!   report of the document without the field, byte for byte.
//!
//! The faces of E13k and the unit functions are tested in `src/pore/bbar_tests.rs`, where the crate-private functions live.

use ogs_core::analyze;
use ogs_core::model::Model;
use ogs_core::report::{AnalysisReport, MethodReport, SliceStrength};
use ogs_core::slicer::Slice;
use serde_json::{Value, json};

const GAMMA_W: f64 = 9.81;
const CLAY: usize = 0;
const FILL: usize = 1;
/// `B̄` of the clay of the base.
const BBAR: f64 = 0.6;
/// The fill is a block `x ∈ [0, 24]`, `y ∈ [10, 14]` over a clay of `y ∈ [0, 10]` (`γ = 20`): `Δσv = 80` under it. Its
/// right side is a vertex of the model, so each slice is wholly under the fill or wholly beside it.
const FILL_WEIGHT: f64 = 20.0 * 4.0;
const FILL_END: f64 = 24.0;

/// A uniform fill over a clay (a step of 4 m that slides toward `+x`), the circle from the fill through the clay (its
/// lowest point is `y = 2`), the default line flat at `level`.
fn base(level: f64) -> Value {
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "clay", "name": "Clay", "model": "mohr_coulomb", "unit_weight": 17.0,
             "cohesion": 15.0, "friction_angle": 20.0, "bbar": BBAR},
            {"id": "fill", "name": "Fill", "model": "mohr_coulomb", "unit_weight": 20.0,
             "cohesion": 5.0, "friction_angle": 32.0, "bbar_fill": true}
        ],
        "regions": [
            {"material": "clay", "polygon": [[0,0],[40,0],[40,10],[0,10]]},
            {"material": "fill", "polygon": [[0,10],[24,10],[24,14],[0,14]]}
        ],
        "water": {"unit_weight": GAMMA_W, "piezometric_line": [[0, level], [40, level]]},
        "slope": {"direction": "left_to_right"},
        "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-12,
                     "surface": {"type": "circle", "xc": 20.0, "yc": 22.0, "r": 20.0}}
    })
}

/// A marked `udl` of `q` on `[x1, x2]` (the slicer breaks the slices at its ends).
fn udl(x1: f64, x2: f64, q: f64, marked: bool) -> Value {
    json!({"type": "udl", "x1": x1, "x2": x2, "q": q, "excess_pore_pressure": marked})
}

fn report(doc: &Value) -> AnalysisReport {
    let model: Model = serde_json::from_value(doc.clone())
        .unwrap_or_else(|e| panic!("the document does not parse: {e}\n{doc}"));
    analyze(&model).unwrap_or_else(|e| panic!("the analysis failed: {e}\n{doc}"))
}

fn result(doc: &Value) -> MethodReport {
    report(doc).results.remove(0)
}

/// The report of the methods as the bytes that the CLI would print (the engine version is not part of it).
fn bytes(doc: &Value) -> String {
    serde_json::to_string(&report(doc).results).unwrap()
}

fn soil(slices: &[Slice]) -> Vec<&Slice> {
    slices.iter().filter(|s| s.weight > 0.0).collect()
}

fn mid(s: &Slice) -> (f64, f64) {
    (
        0.5 * (s.x_left + s.x_right),
        0.5 * (s.y_base_left + s.y_base_right),
    )
}

/// The definition of F10.5 for one slice of this model: `(initial u from the line with Hu, Δσv)`. `Δσv` is the one of the
/// clay under the fill (a base in the fill itself, over `y = 10`, has no `B̄`: [`has_bbar`]).
fn definition(s: &Slice, level: f64, hu: f64, loads: &[(f64, f64, f64)]) -> (f64, f64) {
    let (xm, ym) = mid(s);
    let u0 = GAMMA_W * hu * (level - ym).max(0.0);
    let fill = if xm < FILL_END { FILL_WEIGHT } else { 0.0 };
    let load: f64 = loads
        .iter()
        .map(|&(x1, x2, q)| {
            let overlap = s.x_right.min(x2) - s.x_left.max(x1);
            if overlap > 0.0 {
                q * overlap / s.width
            } else {
                0.0
            }
        })
        .sum();
    (u0, fill + load)
}

/// The material of the base is the clay (the fill, over `y = 10`, has no `B̄`).
fn has_bbar(s: &Slice) -> bool {
    mid(s).1 < 10.0
}

fn close(a: f64, b: f64, what: &str) {
    assert!(
        (a - b).abs() <= 1e-9 * a.abs().max(b.abs()).max(1.0),
        "{what}: {a} against {b}"
    );
}

/// Checks every soil slice against `u = u0 + B̄·Δσv·[u0 > 0]`; returns `(slices with excess, slices without)`.
fn check_excess(doc: &Value, level: f64, hu: f64, loads: &[(f64, f64, f64)]) -> (usize, usize) {
    let r = result(doc);
    let (mut with, mut without) = (0, 0);
    for s in soil(&r.slices) {
        let (u0, dsv) = definition(s, level, hu, loads);
        let excess = if u0 > 0.0 && has_bbar(s) {
            BBAR * dsv
        } else {
            0.0
        };
        close(s.pore_excess, excess, "pore_excess");
        close(s.pore_pressure, u0 + excess, "pore_pressure");
        if excess > 0.0 {
            with += 1;
        } else {
            without += 1;
        }
    }
    (with, without)
}

// ------------------------------------------------------------------------------------------------------- Δσv

/// The weight of the fill over the width: `Δu = B̄·γ·h` under the fill and under the line, nothing beside the fill.
#[test]
fn the_weight_of_the_fill_makes_the_excess() {
    let (with, without) = check_excess(&base(6.0), 6.0, 1.0, &[]);
    assert!(with > 10, "{with} slices with excess");
    assert!(without > 5, "{without} slices without it");
}

/// A marked `udl`: `Δu = B̄·q·overlap/width`; the fill is not a source here (`bbar_fill: false`).
#[test]
fn a_marked_udl_makes_the_excess() {
    let mut doc = base(6.0);
    doc["materials"][FILL]["bbar_fill"] = json!(false);
    doc["loads"] = json!([udl(14.0, 26.0, 30.0, true)]);
    let (with, without) = check_excess_no_fill(&doc, 6.0, &[(14.0, 26.0, 30.0)]);
    assert!(with > 5, "{with} slices with excess");
    assert!(without > 5, "{without} slices without it");
}

/// Like [`check_excess`] with a fill that is not a source of excess.
fn check_excess_no_fill(doc: &Value, level: f64, loads: &[(f64, f64, f64)]) -> (usize, usize) {
    let r = result(doc);
    let (mut with, mut without) = (0, 0);
    for s in soil(&r.slices) {
        let (u0, dsv) = definition(s, level, 1.0, loads);
        let fill = if mid(s).0 < FILL_END {
            FILL_WEIGHT
        } else {
            0.0
        };
        let excess = if u0 > 0.0 && has_bbar(s) {
            BBAR * (dsv - fill)
        } else {
            0.0
        };
        close(s.pore_excess, excess, "pore_excess");
        close(s.pore_pressure, u0 + excess, "pore_pressure");
        if excess > 0.0 {
            with += 1;
        } else {
            without += 1;
        }
    }
    (with, without)
}

/// The fill and the load together add: `Δσv = γ·h + q`.
#[test]
fn the_fill_and_the_udl_add() {
    let mut doc = base(6.0);
    doc["loads"] = json!([udl(14.0, 26.0, 30.0, true)]);
    let (with, _) = check_excess(&doc, 6.0, 1.0, &[(14.0, 26.0, 30.0)]);
    assert!(with > 10);
    // Under the fill and the load both, `Δσv = 80 + 30`.
    let r = result(&doc);
    let both: Vec<_> = soil(&r.slices)
        .into_iter()
        .filter(|s| mid(s).0 > 14.0 && mid(s).0 < FILL_END && has_bbar(s) && s.pore_excess > 0.0)
        .collect();
    assert!(both.len() > 5);
    for s in both {
        close(
            s.pore_excess,
            BBAR * (FILL_WEIGHT + 30.0),
            "the fill and the load",
        );
    }
}

/// The fill weighs `γsat` under the line, like the weight of the slice (`F10.5`: the same `γ`/`γsat`).
#[test]
fn the_fill_weighs_gsat_under_the_line() {
    let mut doc = base(12.0);
    doc["materials"][FILL]["unit_weight_sat"] = json!(23.0);
    // The line at 12 cuts the fill: 2 m under it (γsat 23), 2 m over it (γ 20).
    let r = result(&doc);
    let mut checked = 0;
    for s in soil(&r.slices) {
        let (xm, _) = mid(s);
        if !(xm < FILL_END && has_bbar(s)) {
            continue;
        }
        close(
            s.pore_excess,
            BBAR * (2.0 * 23.0 + 2.0 * 20.0),
            "pore_excess",
        );
        checked += 1;
    }
    assert!(checked > 10);
}

// ------------------------------------------------------------------------------------------------------- zone

/// E20a §2: no excess where the initial `u` is ≤ 0, in both directions and for both sources. With the line under the
/// bases nothing is made (a rule of cSlope would still weigh the fill); with the line over them both are made.
#[test]
fn the_zone_rule_applies_to_the_fill_and_to_the_loads() {
    // The line at `y = 0.5`: every base is over it (the lowest point of the circle is 2).
    let mut dry = base(0.5);
    dry["loads"] = json!([udl(14.0, 26.0, 30.0, true)]);
    for s in soil(&result(&dry).slices) {
        assert_eq!(s.pore_excess, 0.0, "no excess over the line");
        assert_eq!(s.pore_pressure, 0.0);
    }
    // The line over every base: the excess of the fill and of the load, on all the slices under them.
    let mut wet = base(10.0);
    wet["loads"] = json!([udl(14.0, 26.0, 30.0, true)]);
    let (with, _) = check_excess(&wet, 10.0, 1.0, &[(14.0, 26.0, 30.0)]);
    assert!(with > 15, "{with}");
    // The fill alone over the line (the regla de cSlope would make `B̄·γ·h` here).
    let fill_only = result(&base(0.5));
    assert!(soil(&fill_only.slices).iter().all(|s| s.pore_excess == 0.0));
}

/// The zone rule reads the pressure of the base: a line that cuts the circle gives excess to the part under it only.
#[test]
fn the_zone_rule_follows_the_line() {
    let (with, without) = check_excess(&base(5.0), 5.0, 1.0, &[]);
    assert!(with > 5 && without > 5, "{with} with, {without} without");
}

// ------------------------------------------------------------------------------------------------ the sources

/// A2: the excess is added to `ru·σv`, and a material with `ru` and `B̄` has both (the zone rule reads `ru·σv > 0`).
#[test]
fn the_excess_is_added_to_ru() {
    let mut doc = base(0.5);
    doc["materials"][CLAY]["ru"] = json!(0.3);
    let r = result(&doc);
    let mut with = 0;
    for s in soil(&r.slices) {
        let (xm, _) = mid(s);
        // `ru` is the clay's; the fill over `y = 10` has none (and the line at 0.5 is under every base).
        let ru_u = if has_bbar(s) {
            0.3 * s.weight / s.width
        } else {
            0.0
        };
        let fill = if xm < FILL_END && has_bbar(s) {
            FILL_WEIGHT
        } else {
            0.0
        };
        close(s.pore_excess, BBAR * fill, "pore_excess");
        close(s.pore_pressure, ru_u + BBAR * fill, "pore_pressure");
        if fill > 0.0 {
            with += 1;
        }
    }
    assert!(with > 10);
}

/// The excess is added to a line with `Hu`, and `Hu` does not scale it.
#[test]
fn the_excess_is_added_to_a_line_with_hu() {
    let mut doc = base(8.0);
    doc["materials"][CLAY]["hu"] = json!(0.5);
    let (with, _) = check_excess(&doc, 8.0, 0.5, &[]);
    assert!(with > 10);
}

/// An own line of the material of the base is its initial `u`, and the excess adds to it.
#[test]
fn the_excess_is_added_to_an_own_line() {
    let mut doc = base(0.5);
    doc["water"]["piezometrics"] = json!([{"id": "own", "line": [[0, 7.0], [40, 7.0]]}]);
    doc["materials"][CLAY]["piezometric"] = json!("own");
    let (with, without) = check_excess(&doc, 7.0, 1.0, &[]);
    assert!(with > 5 && without > 5);
}

// --------------------------------------------------------------------------------------------------- contact

/// A real slope over a weak contact (K1-01): a soil `y ∈ [5, 15]` that rises along a face from the toe at `(10, 5)` to the
/// crest at `x = 30`, over a rock `y ∈ [0, 5]`, sliding toward `-x`. The polyline goes along the contact (`y = 5`, from `x = 10`
/// to `45`) and climbs to the crest at `(52, 15)`, so the active side has a driving moment and the surface is **valid and
/// converges** (the old geometry, symmetric and flat, was `no_driving`: it checked the pressure and not an analysis). The line
/// is at `y = 8`, 3 m over the contact. The rock is a little stronger than the soil (the same cohesion and a bigger angle), so
/// with no excess the soil above is the weaker candidate of the contact.
fn contact_slope(bbar: f64, extra: impl FnOnce(&mut Value)) -> Value {
    let mut doc = json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 20.0,
             "cohesion": 8.0, "friction_angle": 24.0},
            {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
             "cohesion": 8.0, "friction_angle": 26.0, "bbar": bbar},
            {"id": "fill", "name": "Fill", "model": "mohr_coulomb", "unit_weight": 20.0,
             "cohesion": 5.0, "friction_angle": 32.0}
        ],
        "regions": [
            {"material": "soil", "polygon": [[10, 5], [60, 5], [60, 15], [30, 15]]},
            {"material": "rock", "polygon": [[0, 0], [60, 0], [60, 5], [0, 5]]}
        ],
        "water": {"unit_weight": GAMMA_W, "piezometric_line": [[0, 8.0], [60, 8.0]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["spencer"], "slices": 30,
                     "surface": {"type": "polyline", "points": [[10, 5], [45, 5], [52, 15]]}}
    });
    extra(&mut doc);
    doc
}

/// The slices whose base is on the contact (`y = 5`) with the span `[x1, x2]`.
fn on_contact(r: &MethodReport, x1: f64, x2: f64) -> Vec<Slice> {
    r.slices
        .iter()
        .filter(|s| {
            s.weight > 0.0
                && (s.y_base_left - 5.0).abs() < 1e-9
                && (s.y_base_right - 5.0).abs() < 1e-9
                && s.x_left >= x1 - 1e-9
                && s.x_right <= x2 + 1e-9
        })
        .cloned()
        .collect()
}

fn converged(r: &MethodReport) -> f64 {
    assert_eq!(
        r.status,
        ogs_core::methods::SolveStatus::Converged,
        "the surface must be valid and converge: {:?} {:?}",
        r.status,
        r.warnings
    );
    r.fos.expect("a finite factor of safety")
}

/// The base takes the weaker candidate, each with its own complete `u`. Under a fill that is a source of excess, the rock with
/// `B̄ = 1` has `u = initial + γ·h` and becomes the weaker one; the surface converges and the FS drops.
#[test]
fn the_contact_gives_each_candidate_its_own_pressure_with_the_excess() {
    let with_fill = |bbar: f64| {
        contact_slope(bbar, |d| {
            d["materials"][2]["bbar_fill"] = json!(true);
            // The fill is a block on the crest part of the ground: `x ∈ [30, 60]`, 4 m, `Δσv = 20·4 = 80`.
            d["regions"].as_array_mut().unwrap().push(
                json!({"material": "fill", "polygon": [[30, 15], [60, 15], [60, 19], [30, 19]]}),
            );
        })
    };
    // Without `B̄` the soil above is the weaker candidate on the whole contact.
    let plain = result(&with_fill(0.0));
    let fos_plain = converged(&plain);
    let along = on_contact(&plain, 10.0, 45.0);
    assert!(along.len() > 15, "{} slices on the contact", along.len());
    assert!(
        along
            .iter()
            .all(|s| s.material == 0 && s.pore_excess == 0.0)
    );
    // With `B̄ = 1` on the rock: under the fill (`x ≥ 30`) its `u` is the initial one (the line 3 m over the contact) plus
    // `γ·h = 80`, which makes it the weaker; before the fill there is no excess and the soil stays.
    let wet = result(&with_fill(1.0));
    let fos_wet = converged(&wet);
    let (before, under) = (on_contact(&wet, 10.0, 30.0), on_contact(&wet, 30.0, 45.0));
    assert!(
        before.len() > 8 && under.len() > 8,
        "{} / {}",
        before.len(),
        under.len()
    );
    for s in &before {
        assert_eq!(s.material, 0, "no fill over the base: the soil stays");
        assert_eq!(s.pore_excess, 0.0);
    }
    for s in &under {
        assert_eq!(s.material, 1, "the rock with its excess is the weaker one");
        close(s.pore_excess, 80.0, "pore_excess");
        close(s.pore_pressure, GAMMA_W * 3.0 + 80.0, "the complete u");
    }
    // The winning material is what moves the factor of safety: the rock with `u` is weaker than the soil it replaces.
    assert!(fos_wet < fos_plain, "{fos_wet} against {fos_plain}");
}

/// The `udl` of the load case reach the contact: a candidate under a marked `udl` has its excess, and the analysis converges.
#[test]
fn the_contact_sees_the_marked_udls() {
    let doc = |marked: bool| {
        contact_slope(1.0, |d| {
            d["loads"] = json!([udl(20.0, 40.0, 80.0, marked)]);
        })
    };
    let unmarked = result(&doc(false));
    let fos_unmarked = converged(&unmarked);
    let under = on_contact(&unmarked, 20.0, 40.0);
    assert!(under.len() > 8, "{} slices under the load", under.len());
    assert!(
        under
            .iter()
            .all(|s| s.material == 0 && s.pore_excess == 0.0)
    );
    let marked = result(&doc(true));
    let fos_marked = converged(&marked);
    let under_marked = on_contact(&marked, 20.0, 40.0);
    assert_eq!(under_marked.len(), under.len());
    for s in &under_marked {
        assert_eq!(s.material, 1, "the rock under the load takes its excess");
        close(s.pore_excess, 80.0, "pore_excess");
    }
    // Outside the load there is nothing to make excess: the soil stays.
    assert!(
        on_contact(&marked, 10.0, 20.0)
            .iter()
            .all(|s| s.material == 0)
    );
    // The weaker candidate lowers the factor of safety with the same load.
    assert!(
        fos_marked < fos_unmarked,
        "{fos_marked} against {fos_unmarked}"
    );
}

// ------------------------------------------------------------------------------------------------- consumers

/// The equivalent document of the excess of a uniform fill: no `B̄`, and the line of the clay raised by `B̄·Δσv/γw` (so
/// `u = γw·(L − y) + B̄·Δσv` under `L`, which is what the excess adds). The line stays under the ground and over the
/// bases that matter, so the zone rule and the ponded water do not intervene.
fn raised(doc: &Value, level: f64) -> Value {
    let bbar = doc["materials"][CLAY]["bbar"].as_f64().expect("a B̄");
    let top = level + bbar * FILL_WEIGHT / GAMMA_W;
    let mut y = doc.clone();
    y["materials"][CLAY]["bbar"] = json!(0.0);
    y["materials"][FILL]["bbar_fill"] = json!(false);
    y["water"]["piezometric_line"] = json!([[0, top], [40, top]]);
    y
}

/// The model of the point consumers: a small `B̄` (so that the raised line stays under the ground of the fill, which
/// the ponded water would otherwise change) and the line at the top of the clay.
fn point_base() -> Value {
    let mut d = base(10.0);
    d["materials"][CLAY]["bbar"] = json!(0.2);
    d
}

/// SHANSEP: `σ′v = (W + Q + V)/b − u` with the `u` of the slice **including the excess**, and `Su` from it.
#[test]
fn shansep_reads_the_pressure_with_the_excess() {
    let mut doc = base(9.0);
    doc["materials"][CLAY] = json!({"id": "clay", "name": "Clay", "model": "shansep", "unit_weight": 17.0,
        "shansep": {"ratio": 0.28, "ocr": 1.6, "exponent": 0.8}, "bbar": BBAR});
    let r = result(&doc);
    let strength = r.strength.as_ref().expect("a strength report");
    let (mut checked, mut with_excess) = (0, 0);
    for entry in &strength.slices {
        let SliceStrength::Shansep {
            index,
            vertical_stress,
            ..
        } = entry
        else {
            continue;
        };
        let s = &r.slices[*index];
        let (u0, dsv) = definition(s, 9.0, 1.0, &[]);
        let u = u0 + if u0 > 0.0 { BBAR * dsv } else { 0.0 };
        close(
            *vertical_stress,
            s.weight / s.width - u,
            "σ′v of SHANSEP with the excess",
        );
        if s.pore_excess > 0.0 {
            with_excess += 1;
            assert!(
                (*vertical_stress - (s.weight / s.width - u0)).abs() > 1.0,
                "the excess must change σ′v"
            );
        }
        checked += 1;
    }
    assert!(checked > 10 && with_excess > 5, "{checked} / {with_excess}");
}

/// The loop of `σ′n` of the nonlinear laws reads the `u` of the slice with its excess: a Hoek-Brown base under the fill
/// has a lower `σ′n` than the same model without `B̄`, by about the excess (the same total stress).
#[test]
fn the_loop_of_sigma_n_reads_the_pressure_with_the_excess() {
    let hb = |bbar: f64| {
        let mut d = base(9.0);
        d["materials"][CLAY] = json!({"id": "clay", "name": "Rock", "model": "hoek_brown", "unit_weight": 24.0,
            "ucs": 3000.0, "gsi": 45.0, "mi": 10.0, "disturbance": 0.0, "bbar": bbar});
        d
    };
    let normals = |r: &MethodReport| -> Vec<(usize, f64)> {
        r.strength
            .as_ref()
            .expect("a strength report")
            .slices
            .iter()
            .filter_map(|e| match e {
                SliceStrength::HoekBrown {
                    index,
                    normal_stress,
                } => Some((*index, *normal_stress)),
                _ => None,
            })
            .collect()
    };
    let (with, without) = (result(&hb(BBAR)), result(&hb(0.0)));
    assert_eq!(
        normals(&with).len(),
        normals(&without).len(),
        "the same base slices"
    );
    let mut checked = 0;
    for ((i, a), (_, b)) in normals(&with).into_iter().zip(normals(&without)) {
        let excess = with.slices[i].pore_excess;
        if excess <= 0.0 {
            continue;
        }
        assert_eq!(without.slices[i].pore_excess, 0.0);
        // σ′n loses about the whole excess (a bit more or less, the loop converges with another F and with `cos α`).
        assert!(
            b - a > 0.5 * excess && b - a < 1.5 * excess,
            "slice {i}: σ′n {a} with the excess, {b} without; excess {excess}"
        );
        checked += 1;
    }
    assert!(checked > 5, "{checked} slices");
}

/// The interface of a geosynthetic: `σ′v − u` with the excess. The element lies in the clay under the fill, and the line
/// of the equivalent document is the initial `u` plus the excess: the capacities are the same.
#[test]
fn the_interface_of_a_reinforcement_reads_the_pressure_with_the_excess() {
    let edit = |d: &mut Value| {
        d["reinforcements"] = json!([{"type": "geosynthetic", "id": "G1", "x1": 18, "y1": 9, "x2": 1, "y2": 9,
            "application": "passive", "tensile_capacity": 1.0e6, "direction": "axial",
            "pullout": {"model": "interface", "adhesion": 2, "friction_angle": 28, "coverage": 1}}]);
    };
    let mut x = point_base();
    edit(&mut x);
    let mut y = raised(&point_base(), 10.0);
    edit(&mut y);
    // Bases in the zone of the line: the element at `y = 9` is under the line `y = 10` (the zone rule holds).
    let (rx, ry) = (result(&x), result(&y));
    let cap = |r: &MethodReport| {
        r.reinforcement_forces
            .iter()
            .map(|f| f.available)
            .sum::<f64>()
    };
    assert!(!rx.reinforcement_forces.is_empty());
    close(
        cap(&rx),
        cap(&ry),
        "the capacity of the interface with the excess",
    );
    // And the excess is what moves it (the same model without `B̄`).
    let mut z = point_base();
    z["materials"][CLAY]["bbar"] = json!(0.0);
    edit(&mut z);
    let cz = cap(&result(&z));
    assert!(
        (cap(&rx) - cz).abs() > 1e-3 * cz.abs(),
        "the excess must move the capacity: {} against {cz}",
        cap(&rx)
    );
}

/// The pile of Ito-Matsui: `σ′v = σ_total − u` with the excess. The pile heads in the clay under the fill (`y = 9`).
#[test]
fn the_pile_reads_the_pressure_with_the_excess() {
    let edit = |d: &mut Value| {
        d["reinforcements"] = json!([{"id": "P1", "type": "pile", "x1": 12.0, "y1": 9.0, "x2": 12.0, "y2": 1.0,
            "application": "passive", "direction": "angle", "angle": 0.0, "spacing": 1.6,
            "lateral_pressure": {"model": "ito_matsui", "diameter": 0.8, "location": "centroid"}}]);
    };
    let force = |d: &Value| {
        result(d)
            .reinforcement_forces
            .iter()
            .find_map(|f| f.soil_force)
            .expect("the force of the soil on the pile")
    };
    let mut x = point_base();
    edit(&mut x);
    let mut y = raised(&point_base(), 10.0);
    edit(&mut y);
    let mut z = point_base();
    z["materials"][CLAY]["bbar"] = json!(0.0);
    edit(&mut z);
    let (fx, fy, fz) = (force(&x), force(&y), force(&z));
    close(fx, fy, "the force of the pile with the excess");
    assert!(
        (fx - fz).abs() > 1e-3 * fz.abs(),
        "the excess must move the force: {fx} against {fz}"
    );
}

// ------------------------------------------------------------------------------------------- the report (F10.8)

/// `pore_excess` is serialized only when it is not zero.
#[test]
fn pore_excess_is_serialized_only_when_it_is_not_zero() {
    let r = result(&base(6.0));
    let json = serde_json::to_value(&r).unwrap();
    let slices = json["slices"].as_array().unwrap();
    let (mut present, mut absent) = (0, 0);
    for (v, s) in slices.iter().zip(&r.slices) {
        match v.get("pore_excess") {
            Some(e) => {
                assert!(s.pore_excess != 0.0, "serialized with a zero value");
                close(e.as_f64().unwrap(), s.pore_excess, "the value");
                present += 1;
            }
            None => {
                assert_eq!(s.pore_excess, 0.0, "a value that is not serialized");
                absent += 1;
            }
        }
    }
    assert!(
        present > 10 && absent > 5,
        "{present} present, {absent} absent"
    );
    // Without `B̄` no slice carries the key.
    let mut none = base(6.0);
    none["materials"][CLAY]["bbar"] = json!(0.0);
    let text = bytes(&none);
    assert!(!text.contains("pore_excess"), "no excess, no key");
}

// ---------------------------------------------------------------------------------------------------- identity

/// `B̄ = 0`, `excess_pore_pressure: false` and a `bbar_fill` with no `B̄ > 0` are the report of the document without the
/// field, byte for byte (F10.1, F10.5).
#[test]
fn the_neutral_values_give_the_report_of_the_document_without_them() {
    // The reference: no `B̄`, no fill, no marked `udl`.
    let reference = |load: bool| {
        let mut d = base(6.0);
        d["materials"][CLAY].as_object_mut().unwrap().remove("bbar");
        d["materials"][FILL]
            .as_object_mut()
            .unwrap()
            .remove("bbar_fill");
        if load {
            d["loads"] = json!([{"type": "udl", "x1": 14.0, "x2": 26.0, "q": 30.0}]);
        }
        d
    };
    // `bbar: 0` with the fill and the marked `udl`.
    let mut zero = base(6.0);
    zero["materials"][CLAY]["bbar"] = json!(0.0);
    zero["loads"] = json!([udl(14.0, 26.0, 30.0, true)]);
    assert_eq!(bytes(&zero), bytes(&reference(true)), "bbar: 0");
    // `excess_pore_pressure: false` with `B̄ > 0` and no fill.
    let mut off = base(6.0);
    off["materials"][FILL]["bbar_fill"] = json!(false);
    off["loads"] = json!([udl(14.0, 26.0, 30.0, false)]);
    assert_eq!(
        bytes(&off),
        bytes(&reference(true)),
        "excess_pore_pressure: false"
    );
    // A fill that makes excess and no material with `B̄ > 0`.
    let mut nobbar = base(6.0);
    nobbar["materials"][CLAY]["bbar"] = json!(0.0);
    assert_eq!(
        bytes(&nobbar),
        bytes(&reference(false)),
        "bbar_fill without B̄"
    );
    // The mirror of the model with excess gives the same FS (|ΔFS|/FS ≤ 1e-9).
    let fos = |d: &Value| result(d).fos.expect("converges");
    let mut mirror = base(6.0);
    mirror["loads"] = json!([udl(14.0, 26.0, 30.0, true)]);
    let plain = fos(&mirror);
    let flipped = {
        let mut m = mirror.clone();
        m["regions"] = json!([
            {"material": "clay", "polygon": [[-40,0],[0,0],[0,10],[-40,10]]},
            {"material": "fill", "polygon": [[-24,10],[0,10],[0,14],[-24,14]]}
        ]);
        m["water"]["piezometric_line"] = json!([[-40, 6.0], [0, 6.0]]);
        m["loads"] = json!([udl(-26.0, -14.0, 30.0, true)]);
        m["slope"]["direction"] = json!("right_to_left");
        m["analysis"]["surface"] = json!({"type": "circle", "xc": -20.0, "yc": 22.0, "r": 20.0});
        m
    };
    let (a, b) = (plain, fos(&flipped));
    assert!((a - b).abs() / a <= 1e-9, "the mirror: {a} against {b}");
}

/// The excess lowers the FS (the monotonicity of `B̄`: 0 → 0.5 → 1 is non-increasing).
#[test]
fn the_factor_of_safety_does_not_increase_with_bbar() {
    let fos = |b: f64| {
        let mut d = base(6.0);
        d["materials"][CLAY]["bbar"] = json!(b);
        result(&d).fos.expect("converges")
    };
    let (f0, f5, f1) = (fos(0.0), fos(0.5), fos(1.0));
    assert!(f0 > f5 && f5 > f1, "{f0} {f5} {f1}");
}

// -------------------------------------------------------------------------------------- the rows of diagnosis

/// The model and the figures of a row of `docs/ag/contrato/filas` (read, never edited: they belong to the coordinator).
fn row(id: &str) -> Value {
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../docs/ag/contrato/filas")
        .join(format!("{id}.json"));
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    serde_json::from_str(&text).expect("the row parses")
}

/// `bbar_regla_zona_u_inicial` tells the rule of the product (E20a §2: no excess over the line, for the fill too) from the
/// one of cSlope (only for the loads): with the line under the bases the fill makes no excess here (FS 2.7092 of the
/// prototype of the rule «all») and the rule of cSlope would weigh it (FS 1.9634): +38 %.
#[test]
fn the_row_of_the_zone_rule_tells_the_product_from_cslope() {
    let r = row("bbar_regla_zona_u_inicial");
    let fos = result(&r["model"]).fos.expect("converges");
    let prototype = r["prototype"]["fos"].as_f64().unwrap();
    let cslope = r["oracle"]["fos"].as_f64().unwrap();
    assert!(
        (fos - prototype).abs() <= 1e-6 * prototype,
        "the rule of the product: {fos} against {prototype}"
    );
    assert!(
        (fos - cslope) / cslope > 0.35,
        "the rule of cSlope gives {cslope}, the product {fos}: the row must tell them apart"
    );
}

/// `bbar_ru_y_bbar_mismo_material`: the excess adds to `ru` (A2) and the zone rule reads `ru·σv`, so the material with
/// both takes the excess (FS 1.3983 of the prototype «line+ru», −2.9 % against cSlope, which reads the line alone).
#[test]
fn the_row_with_ru_and_bbar_in_the_same_material_adds_them() {
    let r = row("bbar_ru_y_bbar_mismo_material");
    let fos = result(&r["model"]).fos.expect("converges");
    let prototype = r["prototype"]["fos"].as_f64().unwrap();
    let cslope = r["oracle"]["fos"].as_f64().unwrap();
    assert!(
        (fos - prototype).abs() <= 1e-6 * prototype,
        "{fos} against {prototype}"
    );
    assert!((fos - cslope) / cslope < -0.02, "{fos} against {cslope}");
}
