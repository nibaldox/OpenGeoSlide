//! Helpers de las pruebas de MB-E16 (documentos mínimos escritos en la prueba, sin rutas del disco).

#![allow(dead_code)]

use serde_json::{Value, json};

/// The report of a document, read back as JSON (the output of `design_json`).
pub fn report(doc: &Value) -> Value {
    let text = serde_json::to_string(doc).expect("un Value siempre se serializa");
    let out = ogs_wall::design_json(&text).expect("el documento se diseña");
    serde_json::from_str(&out).expect("el informe es JSON")
}

/// The error of a document that must be rejected: `(path, message)`.
pub fn rejected(doc: &Value) -> (String, String) {
    let text = serde_json::to_string(doc).expect("un Value siempre se serializa");
    match ogs_wall::parse(&text) {
        Err(ogs_wall::WallError::InvalidDocument { path, message }) => (path, message),
        Err(other) => panic!("se esperaba InvalidDocument, llegó {other:?}"),
        Ok(_) => panic!("se esperaba un error y el documento se aceptó"),
    }
}

/// A cantilever wall (Craig's geometry, MB-E16 point 1) with a backfill of `phi1` and a foundation of `phi2`, the
/// interfaces of `interface`, the stability of `stability` and no key.
pub fn retaining(phi1: f64, phi2: f64, interface: Value, stability: Value) -> Value {
    json!({
        "format": "opengeoslide-wall",
        "version": "0.2",
        "meta": {"id": "e16-prueba", "title": "Prueba de MB-E16"},
        "units": "SI",
        "wall": {
            "type": "cantilever_retaining",
            "unit_weight": 23.5,
            "stem": {"height": 5.0, "thickness": 0.3},
            "base": {"thickness": 0.4, "toe": 0.95, "heel": 1.75}
        },
        "ground": {
            "backfill": {"unit_weight": 17.0, "friction_angle": phi1, "cohesion": 0.0},
            "foundation": {"unit_weight": 17.0, "friction_angle": phi2, "cohesion": 0.0},
            "front_cover": 0.0,
            "surcharge": 10.0,
            "water": "none"
        },
        "interface": interface,
        "stability": stability
    })
}
