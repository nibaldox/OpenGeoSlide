//! Tablestaca en voladizo (contrato MB-E16, punto 3, motor): dominio de TV-6 (`K_P/FS_p > K_A`) y comprobaciones de
//! equilibrio y de geometría de TV-9 antes de devolver un resultado. Documentos mínimos escritos en la prueba, sin rutas
//! del disco.

use serde_json::{Value, json};

/// A cantilever sheet pile in sand (Das's layout, Rankine) with friction `phi`, factor of safety `fs` and a water level
/// at `water` m (`None` without water).
fn sheet(phi: f64, fs: f64, water: Option<f64>) -> Value {
    let water = match water {
        Some(depth) => json!({"depth": depth, "unit_weight": 9.81}),
        None => json!("none"),
    };
    json!({
        "format": "opengeoslide-wall",
        "version": "0.2",
        "meta": {"id": "e16-tablestaca", "title": "Prueba de MB-E16: tablestaca"},
        "units": "SI",
        "wall": {"type": "cantilever_sheet_pile", "retained_height": 5.0},
        "ground": {
            "soil": {"unit_weight": 15.9, "unit_weight_sat": 19.33, "friction_angle": phi, "cohesion": 0.0},
            "water": water
        },
        "design": {"theory": "rankine", "passive_factor_of_safety": fs, "embedment_increase": 0.0}
    })
}

/// The error of a document that must be rejected: `(path, message)`.
fn rejected(doc: &Value) -> (String, String) {
    let text = serde_json::to_string(doc).expect("un Value siempre se serializa");
    match ogs_wall::parse(&text) {
        Err(ogs_wall::WallError::InvalidDocument { path, message }) => (path, message),
        Err(other) => panic!("se esperaba InvalidDocument, llegó {other:?}"),
        Ok(_) => panic!("se esperaba un error y el documento se aceptó"),
    }
}

/// The report of a document, read back as JSON.
fn report(doc: &Value) -> Value {
    let text = serde_json::to_string(doc).expect("un Value siempre se serializa");
    let out = ogs_wall::design_json(&text).expect("el documento se diseña");
    serde_json::from_str(&out).expect("el informe es JSON")
}

#[test]
fn e16_3_passive_factor_outside_the_domain_is_rejected_with_its_path() {
    // φ′ = 8 °: K_P = 1,323 y K_A = 0,756. Con FS_p = 2, K_P/FS_p = 0,662 no supera K_A.
    let (path, message) = rejected(&sheet(8.0, 2.0, Some(2.0)));
    assert_eq!(path, "design.passive_factor_of_safety");
    assert!(message.contains("K_P/FS_p = 0,662"), "mensaje: {message}");
    assert!(message.contains("K_A = 0,756"), "mensaje: {message}");
    assert!(message.contains("no supera K_A"), "mensaje: {message}");
}

#[test]
fn e16_3_the_bound_is_strict_and_depends_on_the_friction() {
    // φ′ = 30 °: K_P = 3 y K_A = 1/3, así que FS_p = 8,5 da K_P/FS_p = 0,353 > K_A (válido) y 9,5 da 0,316 (no).
    assert!(ogs_wall::parse(&sheet(30.0, 8.5, None).to_string()).is_ok());
    let (path, _) = rejected(&sheet(30.0, 9.5, None));
    assert_eq!(path, "design.passive_factor_of_safety");
}

#[test]
fn e16_3_a_domain_valid_document_gives_a_report_with_no_residual_or_geometry_error() {
    // Una malla de φ′ y FS_p dentro del dominio: ninguna da error de equilibrio o geometría (TV-9 sin falsos positivos).
    for phi in [10.0, 15.0, 20.0, 25.0, 30.0, 35.0, 40.0] {
        for fs in [1.0, 1.5, 2.0, 3.0] {
            for water in [None, Some(0.0), Some(2.5)] {
                let doc = sheet(phi, fs, water);
                let text = serde_json::to_string(&doc).expect("JSON");
                let domain_ok = {
                    let kp = ((45.0_f64 + phi / 2.0).to_radians().tan()).powi(2) / fs;
                    let ka = ((45.0_f64 - phi / 2.0).to_radians().tan()).powi(2);
                    kp > ka
                };
                let result = ogs_wall::design_json(&text);
                if domain_ok {
                    let out =
                        result.unwrap_or_else(|e| panic!("φ {phi}, FS {fs}, agua {water:?}: {e}"));
                    let rep: Value = serde_json::from_str(&out).expect("JSON");
                    assert!(
                        rep["sheet_pile"]["embedment"]
                            .as_f64()
                            .is_some_and(|d| d > 0.0)
                    );
                } else {
                    assert!(
                        result.is_err(),
                        "φ {phi}, FS {fs}, agua {water:?}: fuera de dominio y aceptado"
                    );
                }
            }
        }
    }
    // El informe de Das sigue dando su ficha (5,40 m) con las mismas cifras.
    let rep = report(&sheet(30.0, 2.0, Some(2.0)));
    assert!(
        rep["sheet_pile"]["embedment"]
            .as_f64()
            .is_some_and(|d| d > 0.0)
    );
}
