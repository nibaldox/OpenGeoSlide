//! AG-W1a, D1 (contract `briefs/10_CONTRATOS_AG.md`, E20a §1): the pile of Ito-Matsui in a material with `ru` under ponded
//! water takes `σ′v = (1 − ru)·(σ_soil + V)`, the rule of the slice (`u = ru·σ` over a weight that includes the water),
//! and not `σ_total − ru·σ_soil`.
//!
//! The model is the row `d1_pilote_ru_agua_embalsada` (V013b with `ru = 0.3`, a pond at `y = 7` over the ground at `y = 5` in
//! the pile, a fixed circle and 40 slices), written here so that the test does not read the rows. The values of the rule of
//! before are those of the CLI of the base of the wave (`ag-integracion` `e6bec85b`, the same as the candidate and v0.7.0):
//!
//! | model                         | FS of the base (Bishop) | `soil_force` of the base |
//! |-------------------------------|-------------------------|--------------------------|
//! | `ru = 0.3`, pond              | 2.966663501398004       | 688.2078434169734        |
//! | `ru = 0.3`, no pond           | 1.9483787686038976      | 506.3992179175728        |
//! | no `ru`, pond (on the line)   | 2.1893705304702995      | 419.4608929607433        |
//!
//! Only the first changes (D1). The other two are bit for bit the values of the base: without ponded water `σ_total` is
//! `σ_soil`, and without `ru` the rule is the one of the line.

use ogs_core::analyze;
use ogs_core::model::Model;
use serde_json::{Value, json};

fn model(line: f64, ru: Option<f64>) -> Value {
    let mut soil = json!({"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 20.0,
                          "cohesion": 10.0, "friction_angle": 20.0});
    if let Some(ru) = ru {
        soil["ru"] = json!(ru);
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [soil],
        "regions": [{"material": "soil", "polygon": [[0.0, -10.0], [0.0, 0.0], [10.0, 0.0], [25.0, 10.0], [35.0, 10.0], [35.0, -10.0]]}],
        "reinforcements": [{"id": "P1", "type": "pile", "x1": 17.5, "y1": 5.0, "x2": 17.5, "y2": -10.0,
            "application": "passive", "direction": "angle", "angle": 0.0, "spacing": 1.6,
            "lateral_pressure": {"model": "ito_matsui", "diameter": 0.8, "location": "centroid"}}],
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 16.0, "yc": 15.0, "r": 15.0}},
        "water": {"unit_weight": 9.81, "piezometric_line": [[0.0, line], [35.0, line]]}
    })
}

/// `(fos, soil_force)` of the pile.
fn run(doc: &Value) -> (f64, f64) {
    let model: Model = serde_json::from_value(doc.clone()).expect("the model parses");
    let report = analyze(&model).expect("the analysis runs");
    let r = &report.results[0];
    let force = r
        .reinforcement_forces
        .iter()
        .find_map(|f| f.soil_force)
        .expect("the force of the soil on the pile");
    (r.fos.expect("a factor of safety"), force)
}

/// D1: the force falls from 688.21 to 633.66 kN/m (−7.9 %), the value of the rule of the slice by the hand integration of
/// the row (633.657, `fuerza_a_mano_regla_1mru_V_kN_m`); the engine integrates with the step of its profile, so the two
/// agree to a few parts in 10⁵.
#[test]
fn d1_the_pile_with_ru_under_ponded_water_uses_the_rule_of_the_slice() {
    let (fos, force) = run(&model(7.0, Some(0.3)));
    assert!(
        (force - 633.6570242622).abs() <= 1e-4 * 633.657,
        "soil_force {force} against 633.657 (the rule of before gave 688.2078)"
    );
    // The rule of before is gone, and the factor of safety is lower than the one of before.
    assert!(force < 688.0, "{force}");
    assert!(fos < 2.966663501398004, "{fos}");
    // The relation with the rule of before is the one of the stress: with `ru = 0.3` the part that comes from the ponded water
    // goes from `V` to `(1 − ru)·V`, so the force of the rule of the slice is that of the old rule minus `ru·V` per unit of
    // `a2`; the ratio between the two forces is the one of the row (−7.925 %).
    let change = force / 688.2078434169734 - 1.0;
    assert!((change + 0.0792540).abs() < 1e-3, "{change}");
}

/// The pile without ponded water, or without `ru`, is bit for bit the one of the base.
#[test]
fn d1_does_not_move_a_pile_without_ponded_water_or_without_ru() {
    let (fos, force) = run(&model(4.0, Some(0.3)));
    assert_eq!(fos.to_bits(), 1.9483787686038976_f64.to_bits(), "{fos}");
    assert_eq!(force.to_bits(), 506.3992179175728_f64.to_bits(), "{force}");
    let (fos, force) = run(&model(7.0, None));
    assert_eq!(fos.to_bits(), 2.1893705304702995_f64.to_bits(), "{fos}");
    assert_eq!(force.to_bits(), 419.4608929607433_f64.to_bits(), "{force}");
}
