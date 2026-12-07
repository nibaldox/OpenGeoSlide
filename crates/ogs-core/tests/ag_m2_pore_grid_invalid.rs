//! AG-F109-int (J-obs-2, contract E20q §4): `pore_grid_invalid` as the cause of a sample of M2.
//!
//! A pressure grid that cannot be evaluated at a point (the spline is not numerically reliable there) is an `InvalidModel`
//! of the deterministic analysis, and in M2 it is the cause of the **samples** whose surface reads the grid at such a
//! point: the sample is invalid, it is counted in `failures[]` with the reason `pore_grid_invalid`, and the analysis does
//! not abort (E20q §4). The shift of the default line makes it reachable with a fixed surface: the grid is read only under
//! the default line (F10.4), so a shift that raises the line over the surface makes the slices read the grid, and the grid
//! below is a line of boreholes within `1e-21` m of a straight line, which the spline refuses off that line (E20h).
//!
//! The reference of every sample is the **deterministic** analysis of the same document with the line already moved by the
//! value of the sample: it fails with the text of the grid exactly where the sample fails, and elsewhere it gives the FS
//! of the sample.
//!
//! `pore_grid_outside` as a cause of a sample of M2 is defensive (E20q §4) and is not tested here.

use ogs_core::model::Model;
use ogs_core::{OgsError, analyze, analyze_json};
use serde_json::{Value, json};

const SAMPLES: usize = 24;

/// A soil (γ 18) over a rock that no surface touches. The default line is flat at `y = 3`, under the fixed circle (whose
/// lowest point is at `y ≈ 4.97`): without the shift no slice is under it and the grid is never read. The grid `g` is a
/// line of boreholes along `y = 0` (`1e-21` m off a straight line) with `outside: "extrapolate"`, which the spline refuses
/// at every query off that line. The variable moves the default line in `[-1, 4]` m: the samples over `1.97` m put the line
/// over the lowest slices.
fn model() -> Value {
    let dy = 1e-21;
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 18.0, "unit_weight_sat": 20.0,
             "cohesion": 12.0, "friction_angle": 28.0, "pore_grid": "g"},
            {"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
             "cohesion": 80.0, "friction_angle": 40.0}
        ],
        "regions": [
            {"material": "soil", "polygon": [[0, 3], [0, 5], [5, 5], [15, 15], [20, 15], [20, 3]]},
            {"material": "rock", "polygon": [[0, 0], [0, 3], [20, 3], [20, 0]]}
        ],
        "water": {
            "piezometric_line": [[0.0, 3.0], [20.0, 3.0]],
            "pore_grids": [{
                "id": "g", "quantity": "pore_pressure", "interpolation": "tps", "outside": "extrapolate",
                "points": [[0.0, 0.0, 10.0], [5.0, dy, 20.0], [10.0, 0.0, 35.0], [15.0, -dy, 45.0], [20.0, 0.0, 60.0]]
            }]
        },
        "slope": {"direction": "auto"},
        "analysis": {
            "methods": ["bishop"], "slices": 40,
            "surface": {"type": "circle", "xc": 4.0531, "yc": 19.4212, "r": 14.4523},
            "probabilistic": {
                "variables": [{"id": "napa", "target": {"water": "piezometric_shift"}, "dist": "uniform",
                               "min": -1.0, "max": 4.0}],
                "reliability": {"method": "monte_carlo", "samples": SAMPLES, "seed": 11, "store_samples": true}
            }
        }
    })
}

/// The deterministic analysis of the document with the default line moved by `dy` and no probabilistic block.
fn deterministic_with_line_moved(doc: &Value, dy: f64) -> Result<f64, OgsError> {
    let mut doc = doc.clone();
    doc["analysis"]
        .as_object_mut()
        .unwrap()
        .remove("probabilistic");
    for p in doc["water"]["piezometric_line"].as_array_mut().unwrap() {
        let y = p[1].as_f64().unwrap();
        p[1] = json!(y + dy);
    }
    let model: Model = serde_json::from_value(doc).expect("model");
    analyze(&model).map(|r| r.results[0].fos.expect("fos"))
}

#[test]
fn a_grid_that_fails_in_some_samples_is_a_cause_of_the_sample_and_does_not_abort() {
    let doc = model();
    // The deterministic analysis does not read the grid (the line is under the surface): it is valid.
    let m: Model = serde_json::from_value(doc.clone()).expect("model");
    let report = analyze(&m).unwrap_or_else(|e| panic!("la determinista debe converger: {e}"));
    let prob = serde_json::to_value(report.probabilistic.as_ref().expect("probabilistic")).unwrap();
    let result = &prob["reliability"]["results"][0];

    // The causes in `failures[]`: only `pore_grid_invalid`, with its count; the rest of the samples is valid.
    let n_failed = result["n_failed"].as_u64().unwrap() as usize;
    assert!(
        0 < n_failed && n_failed < SAMPLES,
        "debe fallar solo una parte de las muestras: {n_failed} de {SAMPLES}"
    );
    assert_eq!(
        result["n_valid"].as_u64().unwrap() as usize,
        SAMPLES - n_failed
    );
    assert_eq!(
        result["failures"],
        json!([{"status": "invalid", "reason": "pore_grid_invalid", "count": n_failed}]),
    );
    assert_eq!(result["status"], "converged", "M2 does not abort");
    let warnings = result["warnings"].as_array().unwrap();
    assert!(
        warnings.contains(&json!("probabilistic_failed_samples")),
        "{warnings:?}"
    );

    // Sample by sample: it fails exactly where the deterministic analysis of the moved line refuses the grid.
    let s = &result["samples"];
    let values = s["values"].as_array().unwrap();
    let fos = s["fos"].as_array().unwrap();
    let failure = s["failure"].as_array().unwrap();
    assert_eq!(
        (values.len(), fos.len(), failure.len()),
        (SAMPLES, SAMPLES, SAMPLES)
    );
    let mut failed = 0;
    for i in 0..SAMPLES {
        let dy = values[i][0].as_f64().unwrap();
        match deterministic_with_line_moved(&doc, dy) {
            Err(OgsError::InvalidModel(why)) => {
                failed += 1;
                assert!(why.contains("la grilla 'g'"), "muestra {i}: {why}");
                assert!(fos[i].is_null(), "muestra {i}: {}", fos[i]);
                assert_eq!(
                    failure[i], "invalid: pore_grid_invalid",
                    "muestra {i} (dy = {dy})"
                );
            }
            Ok(reference) => {
                assert!(
                    failure[i].is_null(),
                    "muestra {i} (dy = {dy}): {}",
                    failure[i]
                );
                let f = fos[i].as_f64().expect("a valid sample has FS");
                assert!(
                    (f - reference).abs() <= 1e-12 * reference.abs().max(1.0),
                    "muestra {i}: {f} contra {reference}"
                );
            }
            Err(other) => panic!("muestra {i}: {other:?}"),
        }
    }
    assert_eq!(
        failed, n_failed,
        "the count of failures[] is the one of the reference"
    );
}

/// The same failure through the JSON entry point of the CLI and the wheel: the report has the cause and `analyze_json`
/// does not return an error.
#[test]
fn the_json_entry_point_reports_the_cause_and_does_not_fail() {
    let out = analyze_json(&model().to_string()).expect("M2 does not abort for a failed sample");
    let report: Value = serde_json::from_str(&out).unwrap();
    let failures = &report["probabilistic"]["reliability"]["results"][0]["failures"];
    assert_eq!(failures[0]["reason"], "pore_grid_invalid", "{failures}");
}
