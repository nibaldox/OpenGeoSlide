//! MB-E36 (contract `briefs/08_CONTRATOS_MB.md`): the λ scan of Morgenstern-Price scales with `f̄` over the interior
//! faces of the **soil block**, not over all the interior faces (the aerial ones at the ends have f ≈ 0).
//!
//! Evidence: `docs/reviews/X36_MP.md`. On the bridge of the FHWA berlinés (a rigid strip of c′ = 5000 kPa and an anchor
//! that crosses a very thin mass), a fine circular search (n = 90) returned M-P FS = 0.5657 `converged` against Bishop
//! 1.5626: a spurious root (λ = −3.2, mass in 8 of 55 slices, |E| up to 181·ΣW, N′ < 0 in 7 of 8) that the scan reached
//! because `f̄ = 0.086` (instead of 0.665) widened `λ ∈ [−0.75; 2.26]` to `[−5.8; 17.4]`.
//!
//! - (a) the fixed surface of X-36 gives `not_converged` / `no_lambda_root`, and the search drops it with its usual
//!   filter (`converged` and FS > 0): no new rule and no new code;
//! - (b) the fine search of the FHWA gives M-P in `[1.55; 1.60]`, within 3 % of Bishop;
//! - (c) a surface with aerial faces at the ends whose published root is inside the new range does not change (D09: the
//!   FS and λ that the engine gave before the correction, to 1e-7), and Spencer (`f ≡ 1`) is the same bit for bit;
//! - (f) the same file runs with `--features parallel` and pins the same numbers.

use ogs_core::analyze_json;
use serde_json::Value;
use std::path::PathBuf;

fn fixture(name: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests/data/mb_e36")
        .join(name);
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

fn run(doc: &Value) -> Vec<Value> {
    let report: Value = serde_json::from_str(&analyze_json(&doc.to_string()).unwrap()).unwrap();
    report["results"].as_array().unwrap().clone()
}

fn warnings(result: &Value) -> Vec<&str> {
    result["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w.as_str().unwrap())
        .collect()
}

fn of<'a>(results: &'a [Value], method: &str) -> &'a Value {
    results.iter().find(|r| r["method"] == method).unwrap()
}

/// (a) The circle that the search of X-36 returned (xc, yc, r) = (11.70, 13.19, 13.19), as a fixed surface: the old
/// scan found a root at λ = −3.206 (FS 0.5657); with `f̄` over the soil block it has none, as in Spencer.
#[test]
fn a_the_fixed_surface_of_x36_has_no_lambda_root() {
    let results = run(&fixture("fhwa_circulo_fijo.ogs.json"));
    let mp = of(&results, "morgenstern_price");
    assert_eq!(mp["status"], "not_converged", "{mp}");
    assert!(mp["fos"].is_null(), "{mp}");
    assert!(
        warnings(mp).contains(&"no_lambda_root"),
        "{:?}",
        warnings(mp)
    );
    assert!(!warnings(mp).contains(&"negative_lambda"));
    // Spencer did not have one, nor does Bishop (m_α): the three agree on the surface.
    let spencer = of(&results, "spencer");
    assert_eq!(spencer["status"], "not_converged");
    assert!(warnings(spencer).contains(&"no_lambda_root"));
    assert_eq!(of(&results, "bishop")["status"], "invalid");
}

/// The other three named functions had no root on that surface before, and still do not.
#[test]
fn a_the_named_functions_still_have_no_root_on_the_surface() {
    for function in ["constant", "clipped_sine", "trapezoidal"] {
        let mut doc = fixture("fhwa_circulo_fijo.ogs.json");
        doc["analysis"]["methods"] = serde_json::json!(["morgenstern_price"]);
        doc["analysis"]["interslice"] = serde_json::json!({ "function": function });
        let results = run(&doc);
        let mp = &results[0];
        assert_eq!(mp["status"], "not_converged", "{function}: {mp}");
        assert!(warnings(mp).contains(&"no_lambda_root"), "{function}");
    }
}

/// (b) and (f). The search of the FHWA with n = 90 (773 899 circles). Before: M-P 0.5657 (`converged`, λ = −3.206,
/// `negative_lambda`, `negative_effective_normal_major`). After: the spurious circle fails the filter of the search and
/// the critical circle is the one of Bishop (3.66, 10.00, 10.87). The numbers are pinned, so the run with
/// `--features parallel` has to give the same ones.
#[test]
fn b_the_fine_search_of_the_fhwa_gives_m_p_near_bishop() {
    let mut doc = fixture("fhwa_mp_n90.ogs.json");
    doc["analysis"]["methods"] = serde_json::json!(["bishop", "morgenstern_price"]);
    let results = run(&doc);
    let (bishop, mp) = (of(&results, "bishop"), of(&results, "morgenstern_price"));
    assert_eq!(mp["status"], "converged", "{mp}");
    assert_eq!(bishop["status"], "converged", "{bishop}");
    let (fb, fm) = (bishop["fos"].as_f64().unwrap(), mp["fos"].as_f64().unwrap());
    assert!((1.55..=1.60).contains(&fm), "M-P {fm}");
    assert!((fm / fb - 1.0).abs() < 0.03, "M-P {fm} against Bishop {fb}");
    // No branch of tension: the warnings of the spurious root are gone.
    for w in ["negative_lambda", "negative_effective_normal_major"] {
        assert!(!warnings(mp).contains(&w), "{w}: {:?}", warnings(mp));
    }
    // Pinned (measured after the correction; identical in the serial and the parallel build).
    assert!((fm - 1.5826).abs() < 1e-3, "M-P {fm}");
    assert!((fb - 1.5626).abs() < 1e-3, "Bishop {fb}");
    assert!(
        (mp["lambda"].as_f64().unwrap() - 0.5710).abs() < 1e-3,
        "{mp}"
    );
    let c = &mp["surface"];
    let circle = [c["xc"].as_f64(), c["yc"].as_f64(), c["r"].as_f64()];
    for (got, want) in circle.iter().zip([3.66, 10.00, 10.87]) {
        assert!((got.unwrap() - want).abs() < 0.01, "{c}");
    }
}

/// D09 (R2-03 slope, c = 2, φ = 45°, r_u = 0.65): the circle grazes the flat toe, so 15 of the 54 slices are aerial at the
/// end. The published root (cSlope, `mp_xi_domain.rs`) is inside the new range: nothing changes. The values are the ones
/// of the engine before MB-E36 (`d25c71d6`), to the last digits.
fn d09(method: &str, function: Option<&str>) -> Value {
    let mut analysis = serde_json::json!({
        "methods": [method], "slices": 50, "tolerance": 1e-5, "max_iterations": 500, "min_m_alpha": 0.2,
        "surface": {"type": "circle", "xc": 10.77159214833143, "yc": 39.640974335435686, "r": 24.641649084951563}
    });
    if let Some(f) = function {
        analysis["interslice"] = serde_json::json!({ "function": f });
    }
    let doc = serde_json::json!({
        "format": "opengeoslide", "version": "0.3",
        "meta": {"id": "D09", "title": "Talud R2-03, círculo que roza el pie"},
        "units": "SI",
        "materials": [{"id": "soil", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 2.0,
                       "friction_angle": 45.0, "ru": 0.65}],
        "regions": [{"material": "soil", "polygon": [[0.0, 0.0], [0.0, 15.0], [15.0, 15.0], [30.0, 25.0], [60.0, 25.0], [60.0, 0.0]]}],
        "water": {"unit_weight": 9.807},
        "slope": {"direction": "auto"},
        "analysis": analysis
    });
    run(&doc).remove(0)
}

#[test]
fn c_a_surface_with_aerial_ends_and_its_root_inside_the_range_does_not_change() {
    let spencer = d09("spencer", None);
    // The surface does have aerial slices at the end (weight 0 up to the first soil slice).
    let aerial = spencer["slices"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| s["weight"] == 0.0)
        .count();
    assert!(aerial >= 10, "{aerial} aerial slices");
    // (function, FS, λ) of the engine before the correction. `None` is the default, half sine.
    let pinned: [(Option<&str>, f64, f64); 5] = [
        (None, 0.42541212923290456, 0.7046197345301206),
        (Some("half_sine"), 0.42541212923290456, 0.7046197345301206),
        (Some("clipped_sine"), 0.4255283431751599, 0.7031345508472081),
        (Some("trapezoidal"), 0.4284031322831211, 0.6041672321862263),
        (Some("constant"), 0.4322010366859154, 0.5719308348467069),
    ];
    for (function, fos, lambda) in pinned {
        let r = d09("morgenstern_price", function);
        assert_eq!(r["status"], "converged", "{function:?}");
        let (f, l) = (r["fos"].as_f64().unwrap(), r["lambda"].as_f64().unwrap());
        // Not bit for bit: `f̄` changes with the aerial slices out of the mean, so the scan has other points and Brent
        // refines the same root from another bracket, to its stop `tol_r` (~1e-8 here), far below the 1e-6 of the contract.
        assert!(
            (f - fos).abs() <= 1e-7 * fos,
            "{function:?}: FS {f} against {fos}"
        );
        assert!(
            (l - lambda).abs() <= 1e-6,
            "{function:?}: λ {l} against {lambda}"
        );
    }
    // Spencer has f ≡ 1: the same value, bit for bit.
    assert_eq!(spencer["fos"].as_f64().unwrap(), 0.4322010366859154);
    assert_eq!(spencer["lambda"].as_f64().unwrap(), 0.5719308348467069);
}
