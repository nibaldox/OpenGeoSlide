//! Correcciones de la revisión RMB (contrato MB-E16, punto 1, motor): sin contacto en la base. Documentos
//! mínimos escritos en la prueba, sin rutas del disco.

mod common;

use common::{report, retaining};
use ogs_wall::csv;
use serde_json::{Value, json};

/// Craig's example 6.4 with the Coulomb theory alone and a passive wedge of 3 m (MB-E16 point 1: `N < 0`).
fn craig_coulomb_passive_3m() -> Value {
    retaining(
        36.0,
        36.0,
        json!({"wall_friction_ratio": 0.75, "base_friction_ratio": 0.75, "base_adhesion": 0.0}),
        json!({"theories": ["coulomb"], "passive": {"depth": 3.0, "reduction": 1.0}}),
    )
}

// --- Punto 1: sin contacto en la base (N ≤ 0) -------------------------------------------------------------------------

#[test]
fn e16_1_coulomb_case_without_base_contact_has_null_fs_sliding_and_a_warning() {
    let rep = report(&craig_coulomb_passive_3m());
    let cases = rep["stability"]["cases"].as_array().expect("cases");
    assert_eq!(cases.len(), 2, "las dos variantes de Coulomb");
    for (i, case) in cases.iter().enumerate() {
        assert!(
            case["normal"].as_f64().expect("normal") < 0.0,
            "caso {i}: N debe salir negativa en este documento"
        );
        assert!(
            case["fs_sliding"].is_null(),
            "caso {i}: fs_sliding debe ser null con N ≤ 0, llegó {}",
            case["fs_sliding"]
        );
        assert!(
            case["fs_sliding_without_passive"].as_f64().is_some(),
            "caso {i}: el FS sin pasivo sigue calculado"
        );
        assert!(
            case["fs_overturning"].as_f64().is_some(),
            "caso {i}: el volcamiento sigue calculado"
        );
        assert!(
            case["passive_h"].as_f64().is_some(),
            "caso {i}: el pasivo se informa sin reducir"
        );
    }
    let found: Vec<(&str, &str)> = rep["warnings"]
        .as_array()
        .expect("warnings")
        .iter()
        .filter(|w| w["code"] == "base_contact_lost")
        .map(|w| (w["path"].as_str().unwrap(), w["message"].as_str().unwrap()))
        .collect();
    assert_eq!(found.len(), 2, "un aviso por caso sin contacto: {found:?}");
    assert_eq!(found[0].0, "stability.cases.0");
    assert_eq!(found[1].0, "stability.cases.1");
    assert!(
        found[0].1.contains("N = -224,"),
        "el mensaje da N: {}",
        found[0].1
    );
    assert!(
        found[0].1.contains("fricción de la base") && found[0].1.contains("contacto en compresión"),
        "el mensaje dice que la fricción supone contacto: {}",
        found[0].1
    );
}

#[test]
fn e16_1_rankine_case_keeps_its_numeric_fs_sliding_in_the_same_document() {
    let mut doc = craig_coulomb_passive_3m();
    doc["stability"]["theories"] = json!(["rankine", "coulomb"]);
    let rep = report(&doc);
    let cases = rep["stability"]["cases"].as_array().expect("cases");
    assert_eq!(cases[0]["id"], "rankine");
    assert!(
        cases[0]["fs_sliding"].as_f64().is_some_and(|v| v > 0.0),
        "Rankine tiene N > 0: fs_sliding numérico, llegó {}",
        cases[0]["fs_sliding"]
    );
    assert!(cases[1]["fs_sliding"].is_null());
    assert!(cases[2]["fs_sliding"].is_null());
}

#[test]
fn e16_1_a_case_with_contact_has_no_base_contact_warning() {
    // Rankine alone: N = W > 0 and no warning of the kind.
    let mut doc = craig_coulomb_passive_3m();
    doc["stability"] = json!({"theories": ["rankine"]});
    let rep = report(&doc);
    assert!(
        rep["stability"]["cases"][0]["fs_sliding"]
            .as_f64()
            .is_some()
    );
    let codes: Vec<&str> = rep["warnings"]
        .as_array()
        .expect("warnings")
        .iter()
        .map(|w| w["code"].as_str().unwrap())
        .collect();
    assert!(!codes.contains(&"base_contact_lost"), "avisos: {codes:?}");
}

#[test]
fn e16_1_csv_leaves_the_fs_sliding_cell_empty_without_base_contact() {
    let doc = craig_coulomb_passive_3m();
    let text = serde_json::to_string(&doc).expect("JSON");
    let output =
        ogs_wall::design(&ogs_wall::parse(&text).expect("el documento es válido")).expect("diseño");
    let table = csv::output_csv(&output);
    let rows: Vec<Vec<&str>> = table
        .split("\r\n")
        .filter(|line| !line.is_empty())
        .map(|line| line.split(',').collect())
        .collect();
    let column = rows[0]
        .iter()
        .position(|name| *name == "fs_sliding")
        .expect("columna fs_sliding");
    assert_eq!(rows.len(), 3, "cabecera y dos casos");
    for row in &rows[1..] {
        assert_eq!(row[column], "", "celda vacía de fs_sliding en {row:?}");
        assert!(
            !row[column + 1].is_empty(),
            "fs_sliding_without_passive sigue con su número"
        );
    }
}
