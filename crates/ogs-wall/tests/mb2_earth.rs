//! Coeficientes de empuje de la Parte 2 (contrato MB P2.2, EM-1 a EM-4 y EM-6; §P2.7: O6, O10 y O11).
//!
//! Kramer (1996) va con sus cifras publicadas y su tolerancia. S2 se lee del fixture `oraculo_mb2.json` con
//! `serde_json`, a 1e-9 relativo salvo que se diga otra cosa.

use ogs_wall::earth::{
    coulomb_ka, coulomb_kp, mononobe_okabe_kae, rankine_ka, rankine_kp, seed_whitman_delta_kae,
};
use serde_json::Value;

const ORACULO: &str = include_str!("data/oraculo_mb2.json");

/// `|a − b| ≤ rel·|b|`.
fn close(a: f64, b: f64, rel: f64) -> bool {
    (a - b).abs() <= rel * b.abs()
}

fn fixture() -> Value {
    serde_json::from_str(ORACULO).expect("el fixture es JSON válido")
}

fn number(value: &Value) -> f64 {
    value.as_f64().expect("un número en el fixture")
}

/// Kramer (1996), ejemplo 11.1: H = 5 m, ρ = 1,76 Mg/m³, φ = 34°, δ = 17°, kh = 0,15 y kv = 0,075 (O6).
#[test]
fn kramer_example_11_1_coefficients_and_thrusts() {
    let gamma = 1.76 * 9.81;
    let ka = coulomb_ka(34.0, 17.0);
    let kae = mononobe_okabe_kae(34.0, 17.0, 0.15, 0.075).expect("hay solución");
    assert!(close(ka, 0.256, 0.005), "KA = {ka}");
    assert!(close(kae, 0.362, 0.005), "KAE = {kae}");
    let pa = 0.5 * ka * gamma * 25.0;
    let pae = 0.5 * kae * gamma * 25.0 * (1.0 - 0.075);
    assert!(close(pa, 55.3, 0.005), "PA = {pa}");
    assert!(close(pae, 72.3, 0.005), "PAE = {pae}");

    // Las mismas cifras calculadas, en el fixture (1e-9).
    let fx = fixture();
    let comparacion = &fx["kramer_ejemplo_11_1"]["comparacion"];
    assert!(close(ka, number(&comparacion["KA"]["calculado"]), 1e-9));
    assert!(close(kae, number(&comparacion["KAE"]["calculado"]), 1e-9));
    assert!(close(pa, number(&comparacion["PA"]["calculado"]), 1e-9));
    assert!(close(pae, number(&comparacion["PAE"]["calculado"]), 1e-9));
}

/// Identidades: Coulomb con δ = 0 es Rankine (activo y pasivo), y Mononobe-Okabe con kh = 0 es Coulomb (O11).
#[test]
fn coulomb_and_mononobe_okabe_reduce_to_their_limits() {
    for phi in [20.0, 28.0, 32.0, 34.0, 40.0] {
        assert!(
            close(coulomb_ka(phi, 0.0), rankine_ka(phi), 1e-12),
            "Ka φ = {phi}"
        );
        assert!(
            close(coulomb_kp(phi, 0.0), rankine_kp(phi), 1e-12),
            "Kp φ = {phi}"
        );
    }
    for (phi, delta) in [(32.0, 20.0), (34.0, 22.0), (30.0, 15.0)] {
        let k0 = mononobe_okabe_kae(phi, delta, 0.0, 0.0).expect("kh = 0 tiene solución");
        assert!(
            close(k0, coulomb_ka(phi, delta), 1e-12),
            "φ = {phi}, δ = {delta}"
        );
    }
}

/// Sin solución: con φ = 32° y δ = 20°, tan φ = 0,6249; kh = 0,60 tiene solución y kh = 0,65 no.
#[test]
fn mononobe_okabe_has_no_solution_past_the_limit() {
    assert!(mononobe_okabe_kae(32.0, 20.0, 0.60, 0.0).is_some());
    assert!(mononobe_okabe_kae(32.0, 20.0, 0.65, 0.0).is_none());
}

/// Coeficientes de S2 (φ = 34°, δ = 2φ/3, kv = 0,05) contra el fixture: K_A de Coulomb, K_P de Rankine y de
/// Coulomb con δ_b = 20° sobre la fundación de 30°, y K_AE de las quince filas (`null` sin solución).
#[test]
fn synthetic_s2_coefficients_match_the_fixture() {
    let fx = fixture();
    let muro = &fx["sintetico_s2_muro"];
    let delta = 2.0 * 34.0 / 3.0;
    assert!(close(
        coulomb_ka(34.0, delta),
        number(&muro["K_A_coulomb"]),
        1e-9
    ));
    assert!(close(rankine_ka(34.0), number(&muro["K_A_rankine"]), 1e-9));
    assert!(close(rankine_kp(30.0), number(&muro["K_P_rankine"]), 1e-9));
    assert!(close(
        coulomb_kp(30.0, 20.0),
        number(&muro["K_P_coulomb"]),
        1e-9
    ));

    let filas = muro["sismo"]["filas"].as_array().expect("filas");
    assert_eq!(filas.len(), 15);
    for fila in filas {
        let kh = number(&fila["kh"]);
        let calc = mononobe_okabe_kae(34.0, delta, kh, 0.05);
        match fila["KAE"].as_f64() {
            Some(expected) => {
                let k = calc.unwrap_or_else(|| panic!("kh = {kh}: debería haber solución"));
                assert!(
                    close(k, expected, 1e-9),
                    "kh = {kh}: {k} frente a {expected}"
                );
            }
            None => assert!(calc.is_none(), "kh = {kh}: no debería haber solución"),
        }
    }
}

/// Seed y Whitman: ΔK_AE = 0,75·kh (EM-6).
#[test]
fn seed_whitman_increment_is_three_quarters_of_kh() {
    assert!(close(seed_whitman_delta_kae(0.2), 0.15, 1e-12));
    assert!(close(seed_whitman_delta_kae(0.0), 0.0, 1e-12));
}

/// K_AE crece con kh en todo el intervalo con solución (O11), en pasos de 0,001 hasta 0,63 (kh,lím de S2 = 0,6408).
#[test]
fn mononobe_okabe_increases_with_kh() {
    let delta = 2.0 * 34.0 / 3.0;
    let mut previous = mononobe_okabe_kae(34.0, delta, 0.0, 0.05).expect("kh = 0");
    for i in 1..=630 {
        let kh = f64::from(i) * 0.001;
        let k = mononobe_okabe_kae(34.0, delta, kh, 0.05).expect("hay solución hasta 0,63");
        assert!(k > previous, "K_AE no crece en kh = {kh}: {previous} → {k}");
        previous = k;
    }
}
