//! MB3-A, O-A3: the published ordinates (contract MB3 §5). The figures and their citations are in
//! `tests/data/mb3a_published.json` (only figures, no text or drawings of the sources).
//!
//! - **Das, 7th ed., example 9.5** (p. 463): the ordinates of `rankine_diagram` at the water table and at the dredge line,
//!   σ₁ = 16,27 and σ₂ = 35,97 kPa, with the water at the same level on both sides (`excavation_depth = table_depth`,
//!   so the net water is 0).
//! - **NYSDOT GDP-11, appendix F** (pp. F-3 to F-5): the active ordinates of the example in SI: the surcharge `K_A·q` and
//!   the soil at the dredge line.

use serde_json::Value;
use std::path::PathBuf;

const DAS: &str = include_str!("data/mb3a_das_ejemplo_9_5.ogw.json");
const NYSDOT: &str = include_str!("data/mb3a_nysdot_gdp11.ogw.json");

fn published() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/data/mb3a_published.json");
    serde_json::from_str(&std::fs::read_to_string(path).expect("existe")).expect("es JSON")
}

fn report(text: &str) -> Value {
    serde_json::from_str(&ogs_wall::design_json(text).expect("el documento se diseña"))
        .expect("el informe es JSON")
}

/// The published figure `field` of `case`: `(value, tol_abs)`.
fn figure(case: &str, field: &str) -> (f64, f64) {
    let p = published();
    let found = p["cases"][case]["figures"]
        .as_array()
        .expect("figures")
        .iter()
        .find(|f| f["field"] == field)
        .unwrap_or_else(|| panic!("no hay la cifra {field} en {case}"))
        .clone();
    (
        found["value"].as_f64().expect("value"),
        found["tol_abs"].as_f64().expect("tol_abs"),
    )
}

fn assert_within(name: &str, engine: f64, (published, tol): (f64, f64)) {
    let error = (engine - published).abs();
    eprintln!(
        "O-A3 {name}: motor {engine}, publicado {published}, error {error:e} (tolerancia del libro {tol})"
    );
    assert!(error <= tol, "{name}: {engine} contra {published} ± {tol}");
}

#[test]
fn das_example_9_5_rankine_ordinates() {
    let r = report(DAS);
    let diagram = r["pressure"]["rankine_diagram"]
        .as_array()
        .expect("diagrama");
    // Two pieces: surface → water table (L1 = 3,05 m) and water table → dredge line (L1 + L2 = 9,15 m).
    assert_eq!(diagram.len(), 2);
    assert_eq!(diagram[0][2], 3.05);
    assert_eq!(diagram[1][2], 9.15);
    assert_within(
        "Das 9.5 σ₁",
        diagram[0][3].as_f64().unwrap(),
        figure("das7-ej9.5", "sigma1"),
    );
    assert_within(
        "Das 9.5 σ₂",
        diagram[1][3].as_f64().unwrap(),
        figure("das7-ej9.5", "sigma2"),
    );
    // The water is at the same level on both sides: no net water.
    assert_eq!(r["pressure"]["resultants"]["water"].as_f64().unwrap(), 0.0);
    assert_eq!(r["pressure"]["water_below_subgrade"].as_f64().unwrap(), 0.0);
}

#[test]
fn nysdot_gdp11_active_ordinates() {
    // The book rounds K_A to 0,31 (Rankine with φ′ = 32° is 0,3073), so its own ordinates carry that rounding: the engine,
    // which does not round K_A, is compared (1) inside the rounding of K_A (0,005/0,31) and (2) to the book's 0,005 once
    // the book's K_A replaces its own (the ordinates are linear in K_A).
    let p = published();
    let case = &p["cases"]["nysdot-gdp11"];
    let ka_book = case["inputs"]["ka_of_the_book"]
        .as_f64()
        .expect("K_A del libro");
    let rel = case["tol_rel_rounding_of_ka"].as_f64().expect("tolerancia");
    let r = report(NYSDOT);
    let ka = r["pressure"]["k_a_by_stratum"][0]
        .as_f64()
        .expect("K_A del motor");
    assert!((ka - 0.3073).abs() < 1e-4, "K_A de Rankine con 32°: {ka}");
    let last = r["pressure"]["rankine_diagram"]
        .as_array()
        .expect("diagrama")
        .last()
        .expect("una pieza")
        .clone();
    assert_eq!(last[2], 6.7);
    for (name, engine, field) in [
        (
            "NYSDOT p₁ (K_A·q)",
            r["pressure"]["ps"].as_f64().unwrap(),
            "p1_surcharge",
        ),
        (
            "NYSDOT p₂ (suelo en el dragado)",
            last[3].as_f64().unwrap(),
            "p2_soil_at_dredge",
        ),
    ] {
        let (published, tol) = figure("nysdot-gdp11", field);
        let relative = (engine - published).abs() / published;
        eprintln!(
            "O-A3 {name}: motor {engine}, publicado {published}, error {:e} absoluto, {relative:e} relativo (redondeo de K_A: {rel})",
            (engine - published).abs()
        );
        assert!(
            relative <= rel,
            "{name}: error relativo {relative:e} > {rel}"
        );
        assert_within(
            &format!("{name} con el K_A del libro"),
            engine * ka_book / ka,
            (published, tol),
        );
    }
}
