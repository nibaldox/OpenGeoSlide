//! Barrido sísmico de la Parte 2 (contrato MB P2.2 EM-5, P2.6 y P2.7: O6, O10 y O11; MB-E7 para las columnas).
//!
//! Kramer (1996), ejemplo 11.1, con sus cifras publicadas y su tolerancia, y con las calculadas del fixture (1e-9).
//! S2 completo contra `sintetico_s2_muro.sismo` del fixture `oraculo_mb2.json`, a 1e-9 relativo.

use ogs_wall::seismic::{SeismicMethod, SeismicStatus, sweep};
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

/// Kramer (1996), ejemplo 11.1 con kh = 0,15: ΔP_AE 17 (2 %), altura de la resultante 1,98 m (1 %) y momento
/// 137 kN·m/m (1 %), y las mismas tres cifras calculadas del fixture (1e-9).
#[test]
fn kramer_example_11_1_row() {
    let table = sweep(5.0, 1.76 * 9.81, 34.0, 17.0, &[0.15], 0.075);
    assert!(
        close(table.static_thrust, 55.3, 0.005),
        "P_A = {}",
        table.static_thrust
    );
    assert_eq!(
        table.methods,
        vec![SeismicMethod::MononobeOkabe, SeismicMethod::SeedWhitman]
    );
    assert_eq!(table.rows.len(), 1);

    let row = &table.rows[0];
    assert_eq!(row.status, SeismicStatus::Ok);
    let delta_pae = row.delta_pae.expect("ΔP_AE");
    let height = row.resultant_height.expect("altura de la resultante");
    let moment = row.overturning_moment.expect("momento volcante");
    assert!(close(delta_pae, 17.0, 0.02), "ΔP_AE = {delta_pae}");
    assert!(close(height, 1.98, 0.01), "altura = {height}");
    assert!(close(moment, 137.0, 0.01), "momento = {moment}");

    let fx = fixture();
    let comparacion = &fx["kramer_ejemplo_11_1"]["comparacion"];
    assert!(close(
        table.static_thrust,
        number(&comparacion["PA"]["calculado"]),
        1e-9
    ));
    assert!(close(
        delta_pae,
        number(&comparacion["dPAE"]["calculado"]),
        1e-9
    ));
    assert!(close(
        height,
        number(&comparacion["altura_resultante"]["calculado"]),
        1e-9
    ));
    assert!(close(
        moment,
        number(&comparacion["M_volcante"]["calculado"]),
        1e-9
    ));
}

/// Con kh = 0 y kv = 0, ΔP_AE es nulo, la resultante queda a H/3 y el momento vale P_A·cos δ·H/3.
#[test]
fn zero_kh_leaves_the_static_resultant() {
    let (h, gamma, phi, delta) = (5.0, 18.0, 30.0, 15.0);
    let table = sweep(h, gamma, phi, delta, &[0.0], 0.0);
    let row = &table.rows[0];
    let pa = table.static_thrust;
    assert!(
        row.delta_pae.expect("ΔP_AE").abs() <= 1e-12 * pa,
        "ΔP_AE no es nulo"
    );
    assert!(close(row.resultant_height.expect("altura"), h / 3.0, 1e-12));
    let moment = row.overturning_moment.expect("momento");
    assert!(close(
        moment,
        pa * delta.to_radians().cos() * h / 3.0,
        1e-12
    ));
}

/// S2 completo contra el fixture: P_A, k_h,lím y cada fila (ψ, K_AE, P_AE, ΔP_AE, su componente horizontal y
/// Seed y Whitman); las filas sin solución llevan `no_solution` y los campos de Mononobe-Okabe en `None`.
#[test]
fn synthetic_s2_sweep_matches_the_fixture() {
    let fx = fixture();
    let sismo = &fx["sintetico_s2_muro"]["sismo"];
    let entradas = &sismo["entradas"];
    assert!(close(number(&entradas["delta"]), 2.0 * 34.0 / 3.0, 1e-12));
    let filas = sismo["filas"].as_array().expect("filas");
    let kh: Vec<f64> = filas.iter().map(|f| number(&f["kh"])).collect();

    let table = sweep(
        number(&entradas["H"]),
        number(&entradas["gamma"]),
        number(&entradas["phi"]),
        number(&entradas["delta"]),
        &kh,
        number(&entradas["kv"]),
    );
    assert!(close(
        table.static_thrust,
        number(&sismo["PA_coulomb"]),
        1e-9
    ));
    assert!(close(table.kh_limit, number(&sismo["kh_limite"]), 1e-9));
    assert!(close(table.kh_limit, 0.6407830910003054, 1e-9));
    assert_eq!(table.rows.len(), filas.len());

    for (row, fila) in table.rows.iter().zip(filas) {
        let kh = number(&fila["kh"]);
        assert_eq!(row.kh, kh);
        assert!(
            close(row.psi.expect("ψ"), number(&fila["psi"]), 1e-9),
            "ψ en kh = {kh}"
        );
        assert!(
            close(
                row.delta_pae_seed_whitman,
                number(&fila["dPAE_seed_whitman"]),
                1e-9
            ),
            "Seed y Whitman en kh = {kh}"
        );
        match fila["KAE"].as_f64() {
            Some(kae) => {
                assert_eq!(row.status, SeismicStatus::Ok, "kh = {kh}");
                assert!(
                    close(row.kae.expect("K_AE"), kae, 1e-9),
                    "K_AE en kh = {kh}"
                );
                assert!(
                    close(row.pae.expect("P_AE"), number(&fila["PAE"]), 1e-9),
                    "P_AE en kh = {kh}"
                );
                assert!(
                    close(row.delta_pae.expect("ΔP_AE"), number(&fila["dPAE"]), 1e-9),
                    "ΔP_AE en kh = {kh}"
                );
                assert!(
                    close(
                        row.delta_pae_horizontal.expect("horizontal"),
                        number(&fila["dPAE_horizontal"]),
                        1e-9
                    ),
                    "horizontal en kh = {kh}"
                );
                assert!(row.resultant_height.is_some() && row.overturning_moment.is_some());
            }
            None => {
                assert_eq!(row.status, SeismicStatus::NoSolution, "kh = {kh}");
                assert!(row.kae.is_none() && row.pae.is_none(), "kh = {kh}");
                assert!(
                    row.delta_pae.is_none() && row.delta_pae_horizontal.is_none(),
                    "kh = {kh}"
                );
                assert!(
                    row.resultant_height.is_none() && row.overturning_moment.is_none(),
                    "kh = {kh}"
                );
            }
        }
    }

    // Las filas de 0,65 y 0,70 están fuera de solución (φ = 34° < ψ).
    for kh_no_solution in [0.65, 0.70] {
        let row = table
            .rows
            .iter()
            .find(|r| r.kh == kh_no_solution)
            .expect("fila de k_h sin solución");
        assert_eq!(row.status, SeismicStatus::NoSolution);
    }
}

/// Las columnas se calculan siempre (MB-E7) y `methods` lista los dos métodos.
#[test]
fn sweep_always_reports_both_methods_columns() {
    let table = sweep(4.1, 19.0, 34.0, 22.0, &[0.1, 0.2], 0.0);
    assert_eq!(
        table.methods,
        vec![SeismicMethod::MononobeOkabe, SeismicMethod::SeedWhitman]
    );
    assert_eq!(table.height, 4.1);
    assert_eq!(table.delta, 22.0);
    assert_eq!(table.kv, 0.0);
    assert!(
        table
            .rows
            .iter()
            .all(|r| r.kae.is_some() && r.delta_pae_seed_whitman > 0.0)
    );
}
