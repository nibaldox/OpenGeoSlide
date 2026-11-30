//! Empuje sísmico con k_v ≠ 0 (contrato MB-E16, punto 5, motor): la convención de Kramer para la resultante de ΔP_AE y los
//! dos avisos nuevos. Documentos mínimos escritos en la prueba (sin rutas del disco); el ejemplo 11.1 de Kramer sigue igual.

use serde_json::{Value, json};

/// The report of a document, read back as JSON.
fn report(doc: &Value) -> Value {
    let text = serde_json::to_string(doc).expect("un Value siempre se serializa");
    let out = ogs_wall::design_json(&text).expect("el documento se diseña");
    serde_json::from_str(&out).expect("el informe es JSON")
}

/// An earth thrust of height `h` m, backfill of 17 kN/m³ and 34°, wall friction 17°, with the given `kh` and `kv`.
fn earth(h: f64, kh: Value, kv: f64) -> Value {
    json!({
        "format": "opengeoslide-wall",
        "version": "0.2",
        "meta": {"id": "e16-sismo", "title": "Prueba de MB-E16: empuje sísmico"},
        "units": "SI",
        "wall": {"type": "earth_thrust", "height": h},
        "ground": {
            "backfill": {"unit_weight": 17.2656, "friction_angle": 34.0, "cohesion": 0.0},
            "water": "none"
        },
        "interface": {"wall_friction": 17.0},
        "seismic": {"kh": kh, "kv": kv, "methods": ["mononobe_okabe", "seed_whitman"]}
    })
}

/// The warnings of a report with the given code: `(path, message)` in their order.
fn warnings_with(rep: &Value, code: &str) -> Vec<(String, String)> {
    rep["warnings"]
        .as_array()
        .expect("warnings")
        .iter()
        .filter(|w| w["code"] == code)
        .map(|w| {
            (
                w["path"].as_str().expect("path").to_string(),
                w["message"].as_str().expect("message").to_string(),
            )
        })
        .collect()
}

#[test]
fn e16_5_a_negative_delta_warns_of_kramer_convention_at_the_first_such_row() {
    // k_h = 0 y k_v = 0,6: ΔP_AE = −0,6·P_A < 0 en la primera fila.
    let rep = report(&earth(5.0, json!([0.0, 0.1]), 0.6));
    let found = warnings_with(&rep, "kramer_resultant_convention");
    assert_eq!(found.len(), 1, "un aviso, con la primera fila: {found:?}");
    assert_eq!(found[0].0, "seismic.rows.0");
    assert!(found[0].1.contains("0,6·H"), "mensaje: {}", found[0].1);
    assert!(found[0].1.contains("H/3"), "mensaje: {}", found[0].1);
}

#[test]
fn e16_5_a_resultant_outside_the_wall_is_null_and_warns() {
    // Con k_v = 0,6 y k_h = 0: h = −0,333 m, fuera de (0, H]: resultant_height y overturning_moment van null.
    let rep = report(&earth(5.0, json!([0.0, 0.1]), 0.6));
    let row = &rep["seismic"]["rows"][0];
    assert_eq!(row["status"], "ok", "la fila tiene solución");
    assert!(
        row["resultant_height"].is_null(),
        "h fuera del muro: {}",
        row["resultant_height"]
    );
    assert!(row["overturning_moment"].is_null());
    assert!(row["pae"].as_f64().is_some(), "P_AE se informa");
    assert!(
        row["delta_pae"].as_f64().is_some_and(|d| d < 0.0),
        "ΔP_AE negativo"
    );
    let found = warnings_with(&rep, "seismic_resultant_outside_wall");
    assert_eq!(found.len(), 1, "{found:?}");
    assert_eq!(found[0].0, "seismic.rows.0");
    // La fila 1 (h = 1,05 m) sigue con su resultante.
    let inside = &rep["seismic"]["rows"][1];
    assert!(
        inside["resultant_height"]
            .as_f64()
            .is_some_and(|h| h > 0.0 && h <= 5.0)
    );
    assert!(inside["overturning_moment"].as_f64().is_some());
}

#[test]
fn e16_5_a_negative_delta_with_the_resultant_inside_warns_only_of_the_convention() {
    // k_v = 0,075 y k_h = 0: ΔP_AE = −4,15 kN/m, h = 1,559 m dentro de (0, 5 m]: solo el aviso de la convención.
    let rep = report(&earth(5.0, json!([0.0]), 0.075));
    assert_eq!(warnings_with(&rep, "kramer_resultant_convention").len(), 1);
    assert!(warnings_with(&rep, "seismic_resultant_outside_wall").is_empty());
    let h = rep["seismic"]["rows"][0]["resultant_height"]
        .as_f64()
        .expect("h dentro del muro");
    assert!(h < 5.0 / 3.0, "la resultante queda bajo H/3: {h}");
}

#[test]
fn e16_5_positive_delta_has_neither_notice_and_keeps_the_kramer_value() {
    // Kramer (1996), ejemplo 11.1 (k_v = 0): ΔP_AE > 0 y h = 1,98 m; ningún aviso nuevo.
    let rep = report(&earth(5.0, json!([0.15]), 0.0));
    assert!(warnings_with(&rep, "kramer_resultant_convention").is_empty());
    assert!(warnings_with(&rep, "seismic_resultant_outside_wall").is_empty());
    let row = &rep["seismic"]["rows"][0];
    assert!(row["delta_pae"].as_f64().is_some_and(|d| d > 0.0));
    assert!(
        row["resultant_height"]
            .as_f64()
            .is_some_and(|h| h > 0.0 && h <= 5.0)
    );
}

#[test]
fn e16_5_the_csv_leaves_the_outside_cells_empty() {
    let doc = earth(5.0, json!([0.0, 0.1]), 0.6);
    let text = serde_json::to_string(&doc).expect("JSON");
    let output = ogs_wall::design(&ogs_wall::parse(&text).expect("válido")).expect("diseño");
    let table = ogs_wall::csv::output_csv(&output);
    let rows: Vec<Vec<&str>> = table
        .split("\r\n")
        .filter(|line| !line.is_empty())
        .map(|line| line.split(',').collect())
        .collect();
    let column = rows[0]
        .iter()
        .position(|name| *name == "resultant_height")
        .expect("columna");
    assert_eq!(rows[1][column], "", "h fuera del muro: celda vacía");
    assert_eq!(rows[1][column + 1], "", "el momento vuelco también");
    assert!(!rows[2][column].is_empty(), "la fila 1 sigue con su h");
}
