//! `spt_n` con punto decimal (contrato MB-E16, punto 6, motor): un entero se escribe `8` o `8.0`; una fracción se rechaza
//! con su `path`. Documentos de prueba: el ejemplo FHWA del crate con la tabla 6 cambiada, sin rutas del disco.

use serde_json::{Value, json};

const FHWA: &str = include_str!("data/fhwa_ejemplo_1.ogw.json");

/// The FHWA document with the bond row of table 6 (sand, loose) and the given SPT count.
fn with_spt(spt: Value) -> String {
    let mut doc: Value = serde_json::from_str(FHWA).expect("el ejemplo FHWA es JSON");
    doc["anchors"]["bond"]["ultimate_transfer"] =
        json!({"table": "fhwa_table_6", "soil": "sand", "density": "loose", "spt_n": spt});
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

/// The error of a document that must be rejected: `(path, message)`.
fn rejected(text: &str) -> (String, String) {
    match ogs_wall::parse(text) {
        Err(ogs_wall::WallError::InvalidDocument { path, message }) => (path, message),
        Err(other) => panic!("se esperaba InvalidDocument, llegó {other:?}"),
        Ok(_) => panic!("se esperaba un error y el documento se aceptó"),
    }
}

#[test]
fn e16_6_a_spt_with_a_zero_decimal_is_the_same_count_as_the_integer() {
    let as_integer = ogs_wall::design_json(&with_spt(json!(8))).expect("8 se acepta");
    let as_decimal = ogs_wall::design_json(&with_spt(json!(8.0))).expect("8.0 se acepta");
    assert_eq!(
        as_integer, as_decimal,
        "el informe no depende de la forma escrita"
    );
}

#[test]
fn e16_6_a_spt_with_a_fraction_is_rejected_with_the_path_of_the_field() {
    let (path, message) = rejected(&with_spt(json!(8.5)));
    assert_eq!(path, "anchors.bond.ultimate_transfer.spt_n");
    assert_eq!(
        message,
        "debe ser un número entero, con parte decimal nula y dentro del rango de 64 bits"
    );
}

#[test]
fn e16_6_a_negative_spt_with_decimal_point_is_rejected_with_its_path() {
    let (path, message) = rejected(&with_spt(json!(-1.0)));
    assert_eq!(path, "anchors.bond.ultimate_transfer.spt_n");
    assert_eq!(message, "debe ser mayor o igual que 0");
}

#[test]
fn e16_6_a_spt_beyond_the_range_of_i64_is_rejected_with_its_path() {
    let (path, _) = rejected(&with_spt(json!(1.0e19)));
    assert_eq!(path, "anchors.bond.ultimate_transfer.spt_n");
}

#[test]
fn e16_6_a_decimal_spt_outside_its_row_warns_with_the_path_and_the_whole_number() {
    // SPT 25,0 con arena suelta (rango 4 a 10): el aviso muestra 25, no 25.0.
    let rep: Value = serde_json::from_str(
        &ogs_wall::design_json(&with_spt(json!(25.0))).expect("25.0 se acepta"),
    )
    .expect("JSON");
    let found: Vec<(&str, &str)> = rep["warnings"]
        .as_array()
        .expect("warnings")
        .iter()
        .filter(|w| w["code"] == "bond_density_mismatch")
        .map(|w| (w["path"].as_str().unwrap(), w["message"].as_str().unwrap()))
        .collect();
    assert_eq!(found.len(), 1, "{found:?}");
    assert_eq!(found[0].0, "anchors.bond.ultimate_transfer.spt_n");
    assert!(found[0].1.contains("(25)"), "mensaje: {}", found[0].1);
}
