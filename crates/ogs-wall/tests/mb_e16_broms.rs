//! Broms con la sobrecarga (contrato MB-E16, punto 4): la presión activa bajo el fondo es `K_A2·(q + γ₁·H + γ₂·z)`, así
//! que MB-19 usa `B = b·K_A2·(γ₁·H + q)` y MB-21 `act = b·K_A2·((γ₁·H + q)·D_adopt + γ₂·D_adopt²/2)`. La variante sin activo
//! (MB-20) no cambia. Las pruebas leen los documentos del repositorio y las cifras del oráculo público (fixture).

use ogs_wall::pressure::{rankine_ka, rankine_kp};
use serde_json::Value;

const S1: &str = include_str!("data/sintetico_s1.ogw.json");
const FHWA: &str = include_str!("data/fhwa_ejemplo_1.ogw.json");
const ORACULO: &str = include_str!("data/oraculo_mb.json");

/// The report of a document text, read back as JSON.
fn report(text: &str) -> Value {
    let out = ogs_wall::design_json(text).expect("el documento se diseña");
    serde_json::from_str(&out).expect("el informe es JSON")
}

fn num(v: &Value, key: &str) -> f64 {
    v[key]
        .as_f64()
        .unwrap_or_else(|| panic!("falta el número {key}"))
}

/// The document of `text` as a JSON value, changed by `mutate`.
fn edited(text: &str, mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(text).expect("el ejemplo es JSON");
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

/// The data of the Broms check from the document: `(H, b, γ₁, γ₂, φ₂, q, FS_p)`.
fn broms_data(text: &str) -> (f64, f64, f64, f64, f64, f64, f64) {
    let doc: Value = serde_json::from_str(text).expect("JSON");
    let wall = &doc["wall"];
    let ground = &doc["ground"];
    (
        num(wall, "height"),
        num(wall, "shaft_diameter"),
        num(&ground["retained"], "unit_weight"),
        num(&ground["below_subgrade"], "unit_weight"),
        num(&ground["below_subgrade"], "friction_angle"),
        ground
            .get("surcharge")
            .and_then(Value::as_f64)
            .unwrap_or(0.0),
        num(&doc["pile"]["embedment"], "factor_of_safety"),
    )
}

/// MB-19: `A·D² − B·D − R·s = 0` with `A = (b·γ₂/2)·(3·K_P2/FS_p − K_A2)` and `B = b·K_A2·(γ₁·H + q)`, relative to `R·s`.
fn mb19_residual(text: &str, rep: &Value) -> f64 {
    let (h, b, gamma1, gamma2, phi2, q, fs) = broms_data(text);
    let (ka2, kp2) = (rankine_ka(phi2), rankine_kp(phi2));
    let a = b * gamma2 / 2.0 * (3.0 * kp2 / fs - ka2);
    let big_b = b * ka2 * (gamma1 * h + q);
    let rs = num(&rep["design"], "pile_reaction");
    let d = num(&rep["design"], "embedment_min");
    (a * d * d - big_b * d - rs) / rs
}

#[test]
fn e16_4_mb19_residual_includes_the_surcharge_on_s1() {
    let rep = report(S1);
    let residual = mb19_residual(S1, &rep);
    assert!(
        residual.abs() <= 1e-9,
        "residuo relativo de MB-19 con q = 10 kPa: {residual}"
    );
}

#[test]
fn e16_4_mb19_residual_includes_the_surcharge_on_fhwa() {
    let rep = report(FHWA);
    let residual = mb19_residual(FHWA, &rep);
    assert!(
        residual.abs() <= 1e-9,
        "residuo relativo de MB-19 con q = 11 kPa: {residual}"
    );
}

#[test]
fn e16_4_mb21_factor_of_safety_includes_the_surcharge() {
    let rep = report(S1);
    let (h, b, gamma1, gamma2, phi2, q, fs) = broms_data(S1);
    let d = num(&rep["design"], "embedment_adopted");
    let rs = num(&rep["design"], "pile_reaction");
    let (ka2, kp2) = (rankine_ka(phi2), rankine_kp(phi2));
    let act = b * ka2 * ((gamma1 * h + q) * d + gamma2 * d * d / 2.0);
    let expected = 1.5 * kp2 * gamma2 * b * d * d / (rs + act);
    assert!(
        (num(&rep["design"], "embedment_fs") - expected).abs() <= 1e-9 * expected,
        "FS_D de MB-21 con la sobrecarga: {} frente a {expected} (FS_p = {fs})",
        num(&rep["design"], "embedment_fs")
    );
}

#[test]
fn e16_4_without_active_pressure_the_surcharge_does_not_enter_the_embedment() {
    // The surcharge changes R·s (the envelope), not the form of MB-20: D = √(FS_p·R·s / (1,5·K_P2·γ₂·b)) for each q.
    let plain = |q: f64| {
        edited(S1, |doc| {
            doc["pile"]["embedment"]["active_pressure"] = Value::Bool(false);
            doc["ground"]["surcharge"] = Value::from(q);
        })
    };
    let (_, b, _, gamma2, phi2, _, fs) = broms_data(S1);
    for q in [0.0, 10.0] {
        let rep = report(&plain(q));
        let rs = num(&rep["design"], "pile_reaction");
        let closed = (fs * rs / (1.5 * rankine_kp(phi2) * gamma2 * b)).sqrt();
        assert!(
            (num(&rep["design"], "embedment_min") - closed).abs() <= 1e-9 * closed,
            "MB-20 con q = {q}: D = {} frente a {closed}",
            num(&rep["design"], "embedment_min")
        );
    }
}

#[test]
fn e16_4_the_initial_design_of_s1_matches_the_fixture_with_the_surcharge() {
    let fixture: Value = serde_json::from_str(ORACULO).expect("el fixture es JSON");
    let rep = report(S1);
    let inicial = &fixture["sintetico_s1"]["inicial"];
    let d_min = num(&rep["design"], "embedment_min");
    let expected = num(inicial, "D_min");
    assert!(
        (d_min - expected).abs() <= 1e-9 * expected,
        "D_mín con activo: {d_min} frente al fixture {expected}"
    );
    let fs = num(&rep["design"], "embedment_fs");
    assert!((fs - num(inicial, "FS_D_adoptado")).abs() <= 1e-9 * fs);
}

#[test]
fn e16_4_the_sweep_optimum_of_s1_matches_the_fixture() {
    let fixture: Value = serde_json::from_str(ORACULO).expect("el fixture es JSON");
    let rep = report(S1);
    let optimo = &fixture["sintetico_s1"]["optimo"];
    let found = &rep["optimization"]["optimum"];
    assert_eq!(
        found["spacing"].as_f64(),
        optimo["s"].as_f64(),
        "s del óptimo"
    );
    assert_eq!(
        found["inclination"].as_f64(),
        optimo["theta"].as_f64(),
        "θ del óptimo"
    );
    let objective = num(found, "objective");
    let expected = num(optimo, "total");
    assert!(
        (objective - expected).abs() <= 1e-9 * expected,
        "objetivo del óptimo: {objective} frente al fixture {expected}"
    );
}
