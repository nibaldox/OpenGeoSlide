//! HA5, lens Q (Q-2): `interslice_shear_ratio` reaches the prepared model through `faces_context`, the second site of
//! `drawdown::drop_pore_model` (E20r). A dry material with a nonlinear strength (Hoek-Brown) reads σv at the vertical
//! faces, so a `unit_weight_sat` that leaked into the stages would change the ratio. With E20r the document with the
//! field and the one without it give the same ratio, bit for bit. Without the call in `faces_context` the ratio moves
//! (1.0180 against 1.1205 with γsat = 21 + 4 under `bbar`, measured by the lens).

use ogs_core::{analyze, interslice_shear_ratio};
use serde_json::{Value, json};

/// Two dry layers under a `bbar` drawdown, the upper one Hoek-Brown. The line of after is high, so most of every face
/// lies under the line of the weight, where a leaked γsat would count. `upper_gsat` is the `unit_weight_sat` of the upper
/// layer, if any.
fn all_dry_hb(upper_gsat: Option<f64>) -> Value {
    let mut upper = json!({"id": "upper", "name": "Upper HB", "model": "hoek_brown", "unit_weight": 19.0,
                           "ucs": 1000.0, "gsi": 40.0, "mi": 10.0, "disturbance": 0.0, "piezometric": "dry"});
    if let Some(g) = upper_gsat {
        upper["unit_weight_sat"] = json!(g);
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            upper,
            {"id": "base", "name": "Dry base", "model": "mohr_coulomb", "unit_weight": 20.0,
             "cohesion": 10.0, "friction_angle": 30.0, "piezometric": "dry"}
        ],
        "regions": [
            {"material": "upper", "polygon": [[0, 10], [40, 22], [60, 22], [60, 10]]},
            {"material": "base", "polygon": [[0, 0], [0, 10], [60, 10], [60, 0]]}
        ],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 15], [60, 15]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["spencer", "morgenstern_price"], "slices": 40, "tolerance": 1e-9,
                     "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 22.0, "yc": 34.0, "r": 30.0},
                     "rapid_drawdown": {"method": "bbar",
                                        "piezometric_line_before": [[0, 20], [15, 20], [45, 24], [60, 24]]}}
    })
}

fn ratio(doc: &Value) -> f64 {
    let model = serde_json::from_value(doc.clone()).expect("a valid model");
    let report = analyze(&model).expect("the analysis runs");
    let model = serde_json::from_value(doc.clone()).expect("a valid model");
    interslice_shear_ratio(&model, &report.results[0])
        .expect("the ratio is computed")
        .expect("the Spencer result has a ratio")
}

#[test]
fn q2_the_interslice_ratio_ignores_the_unit_weight_sat_of_a_dry_hoek_brown_layer() {
    let without = ratio(&all_dry_hb(None));
    assert!(without.is_finite() && without > 0.0, "ratio {without}");
    for gsat in [27.0, 20.0] {
        let with = ratio(&all_dry_hb(Some(gsat)));
        assert_eq!(
            with.to_bits(),
            without.to_bits(),
            "γsat = {gsat}: ratio {with} with the field, {without} without it (E20r: the dry layer weighs γ)"
        );
    }
}
