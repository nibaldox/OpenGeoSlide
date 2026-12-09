//! MB3-D1, step 3: the report of `basal` (contract MB3-E6 D-2): the four warnings at the end of the order, the
//! `assumptions` added to the ones of A, the neutrality of the documents without `basal` and the CSV without changes.
//!
//! The texts are the ones of `mb3_basal_proto.py`, written here with their numbers.

use ogs_wall::{csv, design, parse};
use serde_json::{Value, json};

const BASE: &str = include_str!("data/mb3a_base.ogw.json");

fn base_with(basal: Value, mutate: impl FnOnce(&mut Value)) -> Value {
    let mut doc: Value = serde_json::from_str(BASE).expect("el ejemplo es JSON");
    doc["ground"]["strata"][0]["undrained_strength"] = json!(40.0);
    doc["ground"]["strata"][1]["undrained_strength"] = json!(60.0);
    doc["basal"] = basal;
    mutate(&mut doc);
    doc
}

fn report(doc: &Value) -> Value {
    let text = serde_json::to_string(doc).expect("un Value siempre se serializa");
    let out =
        ogs_wall::design_json(&text).unwrap_or_else(|e| panic!("el documento se diseña: {e}"));
    serde_json::from_str(&out).expect("el informe es JSON")
}

fn codes(report: &Value) -> Vec<String> {
    report["warnings"]
        .as_array()
        .expect("warnings")
        .iter()
        .map(|w| w["code"].as_str().expect("code").to_string())
        .collect()
}

fn warning<'a>(report: &'a Value, code: &str) -> &'a Value {
    report["warnings"]
        .as_array()
        .expect("warnings")
        .iter()
        .find(|w| w["code"] == code)
        .unwrap_or_else(|| panic!("falta el aviso {code}"))
}

/// A clay with `c_u` and a given `Nc`, Bjerrum-Eide, on a document of the base (H = 10 m, two strata).
fn bjerrum(nc: f64, cu: f64, condition: &str) -> Value {
    base_with(
        json!({"method": "bjerrum_eide", "width": 12.0, "nc": nc, "condition": condition}),
        |d| {
            d["ground"]["strata"][0]["undrained_strength"] = json!(cu);
            d["ground"]["strata"][1]["undrained_strength"] = json!(cu);
            d["ground"]["strata"][1]["unit_weight"] = json!(18.0); // σv = 18·10 = 180 kPa
            d["ground"]["water"] = json!("none");
            d["ground"]["surcharge"] = json!({"pressure": 0.0});
        },
    )
}

// --- Warnings -----------------------------------------------------------------------------------------------------------

#[test]
fn ns_above_4_warns_with_the_text_of_the_prototype() {
    // GEC 4, ap. C, p. C-1: γ = 18,8 kN/m³, H = 10 m, S_u = 32 kPa → Ns = 5,88 (> 4).
    let d = base_with(
        json!({"method": "bjerrum_eide", "width": 12.0, "nc": 6.0, "condition": "temporary"}),
        |d| {
            d["ground"]["strata"] = json!([{
                "name": "arcilla", "top_depth": 0.0, "unit_weight": 18.8, "unit_weight_sat": 18.8,
                "friction_angle": 25.0, "cohesion": 0.0, "undrained_strength": 32.0
            }]);
            d["ground"]["water"] = json!("none");
            d["ground"]["surcharge"] = json!({"pressure": 0.0});
        },
    );
    let r = report(&d);
    let w = warning(&r, "basal_ns_above_4");
    assert_eq!(w["path"], "basal");
    assert_eq!(
        w["message"],
        "Ns = σv/c_u = 5,88 supera 4 (GEC 4, ap. C, p. C-1): con arcilla blanda a media bajo el sello no se desarrolla pasivo bajo el último anclaje y la presión sobre el muro queda desbalanceada; el FS de fondo no cubre ese efecto"
    );
}

#[test]
fn the_ns_threshold_is_strict_at_4() {
    // σv = 180 kPa (γ = 18, H = 10): with c_u = 45 Ns is exactly 4 (no warning); with 44,9 it passes 4.
    for (cu, warns) in [(45.0, false), (44.9, true), (60.0, false)] {
        let d = base_with(
            json!({"method": "bjerrum_eide", "width": 12.0, "nc": 6.0, "condition": "temporary"}),
            |d| {
                d["ground"]["strata"] = json!([{
                    "name": "arcilla", "top_depth": 0.0, "unit_weight": 18.0, "unit_weight_sat": 18.0,
                    "friction_angle": 25.0, "cohesion": 0.0, "undrained_strength": cu
                }]);
                d["ground"]["water"] = json!("none");
                d["ground"]["surcharge"] = json!({"pressure": 0.0});
            },
        );
        let r = report(&d);
        assert_eq!(
            codes(&r).contains(&"basal_ns_above_4".to_string()),
            warns,
            "c_u = {cu}"
        );
    }
}

#[test]
fn a_fs_under_the_minimum_warns_and_is_not_an_error() {
    // c_u = 30, Nc = 6, σv = 180: FS = 1 < 1,5 (temporary); a permanent minimum is 2,5.
    for (condition, min_text, cond_text) in [
        ("temporary", "1,5", "temporal"),
        ("permanent", "2,5", "permanente"),
    ] {
        let r = report(&bjerrum(6.0, 30.0, condition));
        let b = &r["basal"];
        assert_eq!(b["ok"], json!(false));
        let w = warning(&r, "basal_fs_below_minimum");
        assert_eq!(w["path"], "basal");
        assert_eq!(
            w["message"],
            format!(
                "FS de fondo = 1,00 es menor que el mínimo {min_text} de la condición {cond_text} (GEC 4, p. 107); con un FS menor las cargas sobre el último anclaje crecen y hay que evaluarlas con equilibrio límite o con Henkel"
            )
        );
    }
}

#[test]
fn a_fs_that_complies_has_no_warning_of_fs() {
    let r = report(&bjerrum(6.0, 120.0, "permanent")); // FS = 4
    assert_eq!(r["basal"]["ok"], json!(true));
    assert!(!codes(&r).contains(&"basal_fs_below_minimum".to_string()));
}

#[test]
fn nc_outside_the_chart_warns_at_basal_nc() {
    for (nc, warns) in [(5.14, false), (9.0, false), (5.0, true), (9.5, true)] {
        let r = report(&bjerrum(nc, 120.0, "temporary"));
        assert_eq!(
            codes(&r).contains(&"basal_nc_outside_chart".to_string()),
            warns,
            "Nc = {nc}"
        );
    }
    let r = report(&bjerrum(9.5, 120.0, "temporary"));
    let w = warning(&r, "basal_nc_outside_chart");
    assert_eq!(w["path"], "basal.nc");
    assert_eq!(
        w["message"],
        "Nc = 9,50 queda fuera del rango de las figuras de Bjerrum y Eide (5,14 a 9,00); revise la lectura del gráfico"
    );
}

#[test]
fn terzaghi_without_net_uplift_warns_that_it_has_no_fs() {
    let d = base_with(
        json!({"method": "terzaghi", "width": 3.0, "nc": 6.0, "condition": "permanent"}),
        |d| {
            d["ground"]["strata"][0]["undrained_strength"] = json!(400.0);
            d["ground"]["strata"][1]["undrained_strength"] = json!(400.0);
            d["ground"]["water"] = json!("none");
        },
    );
    let r = report(&d);
    assert!(r["basal"]["fs"].is_null());
    assert_eq!(r["basal"]["ok"], json!(true));
    let w = warning(&r, "basal_no_uplift_load");
    assert_eq!(w["path"], "basal");
    assert_eq!(
        w["message"],
        "la cohesión de la columna retenida iguala o supera su peso y la sobrecarga sobre el bloque: no hay empuje neto de levantamiento y el FS no se define"
    );
    assert!(!codes(&r).contains(&"basal_fs_below_minimum".to_string()));
}

#[test]
fn the_warnings_of_basal_go_at_the_end_in_the_order_of_the_prototype() {
    // A, rows, closing, uplift, section and then `basal`: Nc out of the chart, Ns > 4 and the FS under the minimum.
    let d = base_with(
        json!({"method": "bjerrum_eide", "width": 12.0, "nc": 9.5, "condition": "permanent"}),
        |d| {
            d["ground"]["strata"][0]["undrained_strength"] = json!(20.0);
            d["ground"]["strata"][1]["undrained_strength"] = json!(20.0);
        },
    );
    let r = report(&d);
    let all = codes(&r);
    let tail: Vec<&str> = all.iter().rev().take(3).rev().map(String::as_str).collect();
    assert_eq!(
        tail,
        [
            "basal_nc_outside_chart",
            "basal_ns_above_4",
            "basal_fs_below_minimum"
        ]
    );
    // The closing warning (and the ones of A) keep their place: `basal` adds, it does not reorder.
    let mut without = d.clone();
    without.as_object_mut().unwrap().remove("basal");
    let before = codes(&report(&without));
    assert_eq!(all[..before.len()], before[..]);
    assert_eq!(all[0], "embedment_not_checked");
    assert!(all.contains(&"stability_below_subgrade_not_checked".to_string()));
}

// --- Assumptions ----------------------------------------------------------------------------------------------------------

#[test]
fn the_assumptions_of_basal_are_added_to_the_five_of_a_and_e12() {
    let without = {
        let mut d = bjerrum(6.0, 120.0, "temporary");
        d.as_object_mut().unwrap().remove("basal");
        report(&d)
    };
    let a = without["assumptions"].as_array().unwrap().clone();
    assert_eq!(a.len(), 5, "las cuatro de A y `bond_transfer` (MB3-E12-1)");
    for (method, cite) in [
        ("das_chang", "ec. 10.16"),
        ("terzaghi", "10-3-2"),
        ("bjerrum_eide", "p. 116"),
    ] {
        let mut d = bjerrum(6.0, 120.0, "temporary");
        d["basal"] = if method == "das_chang" {
            json!({"method": method, "width": 12.0, "condition": "temporary"})
        } else {
            json!({"method": method, "width": 12.0, "nc": 6.0, "condition": "temporary"})
        };
        let r = report(&d);
        let all = r["assumptions"].as_array().unwrap();
        assert_eq!(all.len(), 5 + 5, "{method}");
        assert_eq!(&all[..5], &a[..], "las de A, primero y sin cambios");
        let sources: Vec<&str> = all[5..]
            .iter()
            .map(|x| x["source"].as_str().unwrap())
            .collect();
        assert!(sources[0].contains(cite), "{method}: {}", sources[0]);
        assert!(sources.iter().any(|t| t.contains("tensiones totales")
            && t.contains("USS 1984, p. 116")
            && t.contains("mismo nivel")
            && t.contains("γw·máx(0, H − z_e)")));
        assert!(
            sources
                .iter()
                .any(|t| t.contains("GEC 4") && t.contains("p. 107"))
        );
        assert!(
            sources
                .iter()
                .any(|t| t.to_lowercase().contains("sifonamiento"))
        );
        let ids: Vec<&str> = all[5..].iter().map(|x| x["id"].as_str().unwrap()).collect();
        assert_eq!(
            ids,
            [
                "basal_method",
                "basal_sigma_v",
                "basal_c_u",
                "basal_surcharge",
                "basal_minimum_fs"
            ]
        );
    }
}

// --- Neutrality -------------------------------------------------------------------------------------------------------------

#[test]
fn a_document_without_basal_gives_the_same_report_as_before() {
    let r = report(&serde_json::from_str::<Value>(BASE).unwrap());
    assert!(r.get("basal").is_none());
    assert_eq!(r["assumptions"].as_array().unwrap().len(), 5);
    let keys: Vec<&str> = r.as_object().unwrap().keys().map(String::as_str).collect();
    assert!(!keys.contains(&"basal"));
}

#[test]
fn the_csv_does_not_change_with_basal() {
    let with = base_with(
        json!({"method": "das_chang", "width": 12.0, "condition": "temporary"}),
        |_| {},
    );
    let mut without = with.clone();
    without.as_object_mut().unwrap().remove("basal");
    let csv_of = |doc: &Value| {
        let doc = parse(&serde_json::to_string(doc).unwrap()).unwrap();
        csv::output_csv(&design(&doc).unwrap())
    };
    assert_eq!(csv_of(&with), csv_of(&without));
}

#[test]
fn basal_does_not_move_the_blocks_of_a_to_c() {
    let with = base_with(
        json!({"method": "das_chang", "width": 12.0, "condition": "temporary"}),
        |_| {},
    );
    let mut without = with.clone();
    without.as_object_mut().unwrap().remove("basal");
    let (a, b) = (report(&with), report(&without));
    for key in ["pressure", "loads", "rows", "wall"] {
        assert_eq!(a[key], b[key], "{key}");
    }
    assert_eq!(a["engine"], b["engine"]);
}
