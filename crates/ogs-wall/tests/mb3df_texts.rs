//! MB3-DF (contract MB3-E8): the texts of the warnings that E6 and E7 left out of date (D-1) and the FS of
//! `basal_fs_below_minimum` at the edge of the minimum (D-2).
//!
//! The report is read as JSON; the messages are compared with the exact text of E8 (decimal comma and 2 decimals, as `dec`
//! of the texts of the engine).

use serde_json::{Value, json};

const BASE: &str = include_str!("data/mb3a_base.ogw.json");

fn base() -> Value {
    serde_json::from_str(BASE).expect("el ejemplo es JSON")
}

/// A document of the base with the strengths that `basal` needs, and a `basal` block.
fn with_basal(mut doc: Value) -> Value {
    doc["ground"]["strata"][0]["undrained_strength"] = json!(40.0);
    doc["ground"]["strata"][1]["undrained_strength"] = json!(60.0);
    doc["basal"] = json!({"method": "das_chang", "width": 12.0, "condition": "temporary"});
    doc
}

fn report(doc: &Value) -> Value {
    let text = serde_json::to_string(doc).expect("un Value siempre se serializa");
    let out =
        ogs_wall::design_json(&text).unwrap_or_else(|e| panic!("el documento se diseña: {e}"));
    serde_json::from_str(&out).expect("el informe es JSON")
}

fn warning<'a>(report: &'a Value, code: &str) -> &'a Value {
    report["warnings"]
        .as_array()
        .expect("warnings")
        .iter()
        .find(|w| w["code"] == code)
        .unwrap_or_else(|| panic!("falta el aviso {code}"))
}

const NONE_TEXT: &str =
    "el empotramiento del muro bajo el sello no se verifica (wall.embedment.method \"none\")";
const WITHOUT_BASAL_TEXT: &str = "la envolvente aparente no vale si la superficie crítica de falla pasa bajo el sello de la excavación (GEC 4, p. 60); la estabilidad global y la del fondo no se verifican";
const WITH_BASAL_TEXT: &str = "la envolvente aparente no vale si la superficie crítica de falla pasa bajo el sello de la excavación (GEC 4, p. 60); la estabilidad global no se verifica y el bloque basal cubre solo el levantamiento del fondo";

// --- D-1: embedment_not_checked ---------------------------------------------------------------------------------------

#[test]
fn embedment_none_says_that_the_embedment_is_not_checked() {
    let r = report(&base());
    let w = warning(&r, "embedment_not_checked");
    assert_eq!(w["message"], NONE_TEXT);
    assert_eq!(w["path"], "wall.embedment");
}

#[test]
fn embedment_absent_gives_the_same_text_as_none() {
    let mut d = base();
    d["wall"].as_object_mut().unwrap().remove("embedment");
    let r = report(&d);
    assert_eq!(warning(&r, "embedment_not_checked")["message"], NONE_TEXT);
}

#[test]
fn embedment_given_says_that_the_bridge_uses_the_depth_as_it_is() {
    for (depth, text) in [
        (4.5, "4,50"),
        (3.456, "3,46"),
        (0.0, "0,00"),
        (12.0, "12,00"),
    ] {
        let mut d = base();
        d["wall"]["embedment"] = json!({"method": "given", "depth": depth});
        let r = report(&d);
        let w = warning(&r, "embedment_not_checked");
        assert_eq!(
            w["message"],
            format!(
                "el empotramiento dado (wall.embedment.depth = {text} m) no se verifica; el puente al talud lo usa tal cual"
            ),
            "depth = {depth}"
        );
        assert_eq!(w["path"], "wall.embedment");
    }
}

#[test]
fn embedment_given_keeps_its_place_in_the_order_of_the_warnings() {
    let mut d = base();
    d["wall"]["embedment"] = json!({"method": "given", "depth": 4.5});
    let r = report(&d);
    let codes: Vec<&str> = r["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w["code"].as_str().unwrap())
        .collect();
    assert_eq!(codes[0], "embedment_not_checked");
    assert_eq!(codes[1], "stability_below_subgrade_not_checked");
}

// --- D-1: stability_below_subgrade_not_checked ------------------------------------------------------------------------

#[test]
fn without_basal_the_text_of_the_stability_warning_does_not_change() {
    let r = report(&base());
    let w = warning(&r, "stability_below_subgrade_not_checked");
    assert_eq!(w["message"], WITHOUT_BASAL_TEXT);
    assert_eq!(w["path"], "");
}

#[test]
fn with_basal_the_stability_warning_says_that_basal_covers_only_the_uplift() {
    let r = report(&with_basal(base()));
    let w = warning(&r, "stability_below_subgrade_not_checked");
    assert_eq!(w["message"], WITH_BASAL_TEXT);
    assert_eq!(w["path"], "");
}

#[test]
fn the_two_texts_are_independent() {
    // `given` with `basal`: each warning follows its own rule.
    let mut d = with_basal(base());
    d["wall"]["embedment"] = json!({"method": "given", "depth": 2.0});
    let r = report(&d);
    assert_eq!(
        warning(&r, "embedment_not_checked")["message"],
        "el empotramiento dado (wall.embedment.depth = 2,00 m) no se verifica; el puente al talud lo usa tal cual"
    );
    assert_eq!(
        warning(&r, "stability_below_subgrade_not_checked")["message"],
        WITH_BASAL_TEXT
    );
    // `none` without `basal`.
    let r = report(&base());
    assert_eq!(warning(&r, "embedment_not_checked")["message"], NONE_TEXT);
    assert_eq!(
        warning(&r, "stability_below_subgrade_not_checked")["message"],
        WITHOUT_BASAL_TEXT
    );
}

// --- D-2: the FS of `basal_fs_below_minimum` --------------------------------------------------------------------------

/// A clay of `cu` kPa and `γ = 18` kN/m³ under H = 10 m (σv = 180 kPa, no water, no surcharge): FS = cu·Nc/180.
fn clay(nc: f64, cu: f64, condition: &str) -> Value {
    let mut d = base();
    d["ground"]["strata"] = json!([{
        "name": "arcilla", "top_depth": 0.0, "unit_weight": 18.0, "unit_weight_sat": 18.0,
        "friction_angle": 25.0, "cohesion": 0.0, "undrained_strength": cu
    }]);
    d["ground"]["water"] = json!("none");
    d["ground"]["surcharge"] = json!({"pressure": 0.0});
    d["basal"] = json!({"method": "bjerrum_eide", "width": 12.0, "nc": nc, "condition": condition});
    d
}

fn fs_message(nc: f64, cu: f64, condition: &str) -> (f64, Option<String>) {
    let r = report(&clay(nc, cu, condition));
    let fs = r["basal"]["fs"].as_f64().expect("fs");
    let w = r["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["code"] == "basal_fs_below_minimum")
        .map(|w| w["message"].as_str().unwrap().to_string());
    (fs, w)
}

fn fs_text_of(message: &str) -> &str {
    let rest = message
        .strip_prefix("FS de fondo = ")
        .expect("empieza con el FS");
    rest.split(" es menor").next().unwrap()
}

#[test]
fn a_fs_at_the_edge_of_the_minimum_never_prints_as_the_minimum() {
    // FS = 1,5 − 2,5e-9: under the minimum by more than the tolerance (1e-9), so it warns; 2 decimals would say «1,50».
    let (fs, w) = fs_message(6.0 - 1e-8, 45.0, "temporary");
    assert!((fs - (1.5 - 2.5e-9)).abs() < 1e-12, "fs = {fs:e}");
    let w = w.expect("el FS está bajo el mínimo");
    assert_eq!(fs_text_of(&w), "1,49", "{w}");
    assert!(w.contains("es menor que el mínimo 1,5 de la condición temporal"));
    // The same at the permanent minimum (FS = 2,5 − 4,2e-9).
    let (fs, w) = fs_message(6.0 - 1e-8, 75.0, "permanent");
    assert!(fs < 2.5 - 1e-9 && fs > 2.5 - 1e-8, "fs = {fs:e}");
    let w = w.expect("el FS está bajo el mínimo");
    assert_eq!(fs_text_of(&w), "2,49", "{w}");
}

#[test]
fn a_fs_that_rounds_up_to_the_minimum_prints_with_the_floor() {
    // 1,4951 is under 1,5 and rounds to 1,50: the floor says 1,49.
    let (_, w) = fs_message(5.9804, 45.0, "temporary");
    assert_eq!(fs_text_of(&w.expect("avisa")), "1,49");
}

#[test]
fn a_fs_off_the_edge_keeps_the_normal_rounding() {
    // FS = 1,436 → «1,44» (the floor would say 1,43); 1,4949 → «1,49»; 1,0 → «1,00».
    for (nc, cu, expected) in [
        (5.744, 45.0, "1,44"),
        (5.9796, 45.0, "1,49"),
        (4.0, 45.0, "1,00"),
        (5.0, 35.0, "0,97"),
    ] {
        let (fs, w) = fs_message(nc, cu, "temporary");
        assert_eq!(fs_text_of(&w.expect("avisa")), expected, "fs = {fs}");
    }
    let (fs, w) = fs_message(5.9, 90.0, "permanent"); // FS = 2,95: no warning
    assert!(fs > 2.5 && w.is_none());
    let (fs, w) = fs_message(5.9, 75.0, "permanent"); // FS = 2,4583
    assert!((fs - 2.458_333).abs() < 1e-5);
    assert_eq!(fs_text_of(&w.expect("avisa")), "2,46");
}

#[test]
fn a_fs_within_the_tolerance_of_the_minimum_complies_without_warning() {
    let (fs, w) = fs_message(6.0 - 1e-9, 45.0, "temporary"); // 1,5 − 2,5e-10
    assert!(fs < 1.5 && w.is_none());
}
