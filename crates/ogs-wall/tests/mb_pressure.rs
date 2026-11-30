//! Presiones y cargas de la Parte 1 (contrato MB §2.1, MB-1 a MB-9; §6.2: O1 publicado, O4 regresión S1, O5
//! propiedades).
//!
//! Las cifras publicadas de FHWA-IF-99-015 van como literales con su tolerancia. Las cifras de S1 se leen del
//! fixture `oraculo_mb.json` (bloque `sintetico_s1`) con `serde_json`, a 1e-9 relativo.

use ogs_wall::pressure::{Envelope, apparent_resultant, rankine_ka, rankine_kp, rankine_resultant};
use serde_json::Value;

const ORACULO: &str = include_str!("data/oraculo_mb.json");

/// `|a − b| ≤ rel·|b|`.
fn close(a: f64, b: f64, rel: f64) -> bool {
    (a - b).abs() <= rel * b.abs()
}

/// Compara con el fixture a 1e-9 relativo y deja el nombre de la cifra en el mensaje.
fn same(name: &str, got: f64, want: f64) {
    assert!(close(got, want, 1e-9), "{name}: {got} frente a {want}");
}

fn fixture() -> Value {
    serde_json::from_str(ORACULO).expect("oraculo_mb.json es JSON válido")
}

/// Número `key` del bloque `presiones` de S1.
fn s1_value(fixture: &Value, key: &str) -> f64 {
    fixture["sintetico_s1"]["presiones"][key]
        .as_f64()
        .unwrap_or_else(|| panic!("falta sintetico_s1.presiones.{key}"))
}

/// FHWA-IF-99-015, apéndice A, Ejemplo de Diseño 1: H 10; z 2,5 y 6,25; γ 18; φ′₁ 33; sobrecarga 11.
fn fhwa_envelope() -> Envelope {
    Envelope::new(10.0, 2.5, 6.25, 18.0, 33.0, 11.0)
}

/// Caso sintético S1: H 8; z 1,8 y 5,0; γ₁ 19; φ′₁ 32; sobrecarga 10.
fn s1_envelope() -> Envelope {
    Envelope::new(8.0, 1.8, 5.0, 19.0, 32.0, 10.0)
}

/// Los dos casos de las propiedades, con su envolvente, `γ₁` y `φ′₁`.
fn cases() -> [(Envelope, f64, f64); 2] {
    [(fhwa_envelope(), 18.0, 33.0), (s1_envelope(), 19.0, 32.0)]
}

/// Simpson compuesto de `f` en `[a, b]` con `n` tramos pares.
fn simpson(f: &impl Fn(f64) -> f64, a: f64, b: f64, n: usize) -> f64 {
    let h = (b - a) / n as f64;
    let mut sum = f(a) + f(b);
    for i in 1..n {
        let weight = if i % 2 == 1 { 4.0 } else { 2.0 };
        sum += weight * f(a + i as f64 * h);
    }
    sum * h / 3.0
}

#[test]
fn fhwa_example_1_published_values() {
    let e = fhwa_envelope();
    assert!(close(e.pe, 43.6, 0.005), "p_e = {}", e.pe);
    assert!(close(e.ps, 3.2, 0.03), "p_s = {}", e.ps);
    let (th1, th2, r) = e.tributary();
    assert!(close(th1, 168.0, 0.005), "T_H1 = {th1}");
    assert!(close(th2, 172.0, 0.005), "T_H2 = {th2}");
    assert!(close(r, 37.0, 0.02), "R = {r}");
    let (m1, m23) = e.moments();
    assert!(close(m1, 76.0, 0.01), "M1 = {m1}");
    assert!(close(m23, 66.0, 0.01), "M23 = {m23}");
}

#[test]
fn synthetic_s1_matches_the_second_implementation() {
    let f = fixture();
    let e = s1_envelope();
    let (za, zb) = e.breaks();
    let (th1, th2, r) = e.tributary();
    let (m1, m23) = e.moments();
    same("pe", e.pe, s1_value(&f, "pe"));
    same("ps", e.ps, s1_value(&f, "ps"));
    same("za", za, s1_value(&f, "za"));
    same("zb", zb, s1_value(&f, "zb"));
    same("TH1", th1, s1_value(&f, "TH1"));
    same("TH2", th2, s1_value(&f, "TH2"));
    same("R", r, s1_value(&f, "R"));
    same("M1", m1, s1_value(&f, "M1"));
    same("M23", m23, s1_value(&f, "M23"));
    same("Mmax", m1.max(m23), s1_value(&f, "Mmax"));
    same(
        "P_app",
        apparent_resultant(19.0, 32.0, 8.0),
        s1_value(&f, "P_app"),
    );
    same(
        "P_rankine",
        rankine_resultant(19.0, 32.0, 8.0),
        s1_value(&f, "P_rankine"),
    );
    same("Ka1", rankine_ka(32.0), s1_value(&f, "Ka1"));
    same("Ka2", rankine_ka(36.0), s1_value(&f, "Ka2"));
    same("Kp2", rankine_kp(36.0), s1_value(&f, "Kp2"));
}

#[test]
fn equilibrium_of_the_tributary_loads() {
    for (e, gamma, phi) in cases() {
        let (th1, th2, r) = e.tributary();
        let total = apparent_resultant(gamma, phi, e.h) + e.ps * e.h;
        assert!(
            (th1 + th2 + r - total).abs() <= 1e-12,
            "T_H1 + T_H2 + R = {} frente a P_ap + p_s·H = {total}",
            th1 + th2 + r
        );
    }
}

#[test]
fn apparent_resultant_is_thirteen_tenths_of_rankine() {
    for (e, gamma, phi) in cases() {
        let p_ap = apparent_resultant(gamma, phi, e.h);
        let p_r = rankine_resultant(gamma, phi, e.h);
        assert!(
            (p_ap - 1.3 * p_r).abs() <= 1e-12,
            "P_ap = {p_ap}, 1,3·P_R = {}",
            1.3 * p_r
        );
    }
}

#[test]
fn pressure_is_not_negative_on_200_points() {
    for (e, _, _) in cases() {
        for i in 0..200 {
            let z = e.h * i as f64 / 199.0;
            let p = e.pressure(z);
            assert!(p >= 0.0, "p({z}) = {p} con H = {}", e.h);
        }
    }
}

#[test]
fn pressure_is_continuous_at_the_breaks() {
    for (e, _, _) in cases() {
        let (za, zb) = e.breaks();
        for q in [za, zb] {
            let at = e.pressure(q);
            let below = e.pressure(q - 1e-12);
            let above = e.pressure(q + 1e-12);
            assert!(
                (below - at).abs() <= 1e-9,
                "p({q} − 1e-12) = {below} frente a p({q}) = {at}"
            );
            assert!(
                (above - at).abs() <= 1e-9,
                "p({q} + 1e-12) = {above} frente a p({q}) = {at}"
            );
        }
    }
}

#[test]
fn resultant_is_additive_over_the_interval() {
    for (e, _, _) in cases() {
        let whole = e.resultant(0.0, e.h);
        for fraction in [0.1, 0.4, 0.85] {
            let c = e.h * fraction;
            let parts = e.resultant(0.0, c) + e.resultant(c, e.h);
            assert!(
                (whole - parts).abs() <= 1e-12,
                "c = {c}: {whole} frente a {parts}"
            );
        }
    }
}

#[test]
fn m1_is_the_integral_of_the_pressure_about_the_first_anchor() {
    for (e, _, _) in cases() {
        let (za, _) = e.breaks();
        // p(z)·(z₁ − z) es cuadrática dentro de cada tramo lineal, así que Simpson por tramos es exacto.
        let integrand = |z: f64| e.pressure(z) * (e.z1 - z);
        let numeric = simpson(&integrand, 0.0, za, 1000) + simpson(&integrand, za, e.z1, 1000);
        let (m1, _) = e.moments();
        assert!(
            close(m1, numeric, 1e-9),
            "M1 = {m1} frente a la integral {numeric}"
        );
    }
}
