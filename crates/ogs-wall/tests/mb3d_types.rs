//! MB3-D1, step 1: the fields that format 0.3 adds for the bottom stability and the bridge (contract MB3-E6 D-1 and
//! MB3-E7): `basal`, `ground.strata[].undrained_strength`, `wall.embedment = { method: "given", depth }` and
//! `wall.shear_capacity`.
//!
//! The checks go through `parse` and the JSON form of the result. The messages are the ones of the prototype
//! (`verification/wall/prototypes/mb3_basal_proto.py`, `normalize_basal`), in its order; the documents without these
//! fields keep reading as before (MB3 §0.3).

use ogs_wall::WallError;
use ogs_wall::parse;
use serde_json::{Value, json};

const BASE: &str = include_str!("data/mb3a_base.ogw.json");

const SCHEMA: &str = "el documento no coincide con el esquema:";

fn edit(mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(BASE).expect("el ejemplo es JSON");
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

/// The base document (H = 10 m, two strata) with `c_u` on both strata and the given `basal` block.
fn with_basal(basal: Value) -> String {
    edit(|d| {
        d["ground"]["strata"][0]["undrained_strength"] = json!(40.0);
        d["ground"]["strata"][1]["undrained_strength"] = json!(60.0);
        d["basal"] = basal;
    })
}

fn das() -> Value {
    json!({"method": "das_chang", "width": 8.0, "length": 20.0, "firm_depth": 14.0, "condition": "temporary"})
}

fn terzaghi() -> Value {
    json!({"method": "terzaghi", "width": 8.0, "nc": 6.0, "condition": "permanent"})
}

fn bjerrum() -> Value {
    json!({"method": "bjerrum_eide", "width": 8.0, "nc": 6.5, "condition": "temporary"})
}

fn expect_invalid(input: &str, path: &str, message: &str) {
    match parse(input) {
        Err(WallError::InvalidDocument {
            path: found_path,
            message: found_message,
        }) => {
            assert_eq!(found_path, path, "ruta del error");
            assert_eq!(found_message, message, "mensaje del error");
        }
        other => panic!("se esperaba InvalidDocument en {path:?}, llegó {other:?}"),
    }
}

fn expect_schema(input: &str, path: &str) {
    match parse(input) {
        Err(WallError::InvalidDocument {
            path: found_path,
            message,
        }) => {
            assert_eq!(found_path, path, "ruta del error de esquema");
            assert!(
                message.starts_with(SCHEMA),
                "se esperaba el esquema: {message}"
            );
        }
        other => panic!("se esperaba un error de esquema en {path:?}, llegó {other:?}"),
    }
}

fn read(input: &str) -> Value {
    let doc = parse(input).unwrap_or_else(|e| panic!("el documento debe leerse: {e}"));
    serde_json::to_value(&doc).expect("el documento se serializa")
}

// --- basal: reading ----------------------------------------------------------------------------------------------------

#[test]
fn the_three_methods_read_and_keep_their_fields() {
    for basal in [das(), terzaghi(), bjerrum()] {
        let v = read(&with_basal(basal.clone()));
        assert_eq!(v["basal"], basal);
    }
}

#[test]
fn a_document_without_basal_does_not_carry_the_field() {
    let v = read(BASE);
    assert!(v.get("basal").is_none());
    assert!(v["ground"]["strata"][0].get("undrained_strength").is_none());
    assert!(v["wall"].get("shear_capacity").is_none());
}

#[test]
fn basal_is_not_a_field_of_the_other_types() {
    // The 0.1 and the 0.2 types keep rejecting a root key they do not know.
    let text = include_str!("data/fhwa_ejemplo_1.ogw.json");
    let mut doc: Value = serde_json::from_str(text).unwrap();
    doc["basal"] = das();
    expect_schema(&serde_json::to_string(&doc).unwrap(), "");
}

// --- basal: the rules, in the order of the prototype --------------------------------------------------------------------

#[test]
fn rule_basal_must_be_an_object() {
    expect_invalid(&with_basal(json!([das()])), "basal", "debe ser un objeto");
    expect_invalid(&with_basal(json!(3)), "basal", "debe ser un objeto");
}

#[test]
fn rule_unknown_field_of_basal_is_rejected_with_its_path() {
    let mut basal = das();
    basal["profundidad"] = json!(3.0);
    expect_invalid(&with_basal(basal), "basal.profundidad", "campo desconocido");
}

#[test]
fn rule_method_is_required_and_one_of_three() {
    let mut basal = das();
    basal.as_object_mut().unwrap().remove("method");
    expect_invalid(&with_basal(basal), "basal.method", "es obligatorio");
    let mut basal = das();
    basal["method"] = json!("chang_2000");
    expect_invalid(
        &with_basal(basal),
        "basal.method",
        "debe ser \"das_chang\" o \"terzaghi\" o \"bjerrum_eide\"",
    );
}

#[test]
fn rule_width_is_required_and_positive() {
    let mut basal = das();
    basal.as_object_mut().unwrap().remove("width");
    expect_invalid(&with_basal(basal), "basal.width", "es obligatorio");
    for bad in [0.0, -1.0] {
        let mut basal = das();
        basal["width"] = json!(bad);
        expect_invalid(&with_basal(basal), "basal.width", "debe ser mayor que 0");
    }
    for bad in [json!("3"), json!(true)] {
        let mut basal = das();
        basal["width"] = bad;
        expect_invalid(
            &with_basal(basal),
            "basal.width",
            "debe ser un número finito",
        );
    }
}

#[test]
fn rule_length_is_only_for_das_chang_and_not_less_than_the_width() {
    let mut basal = das();
    basal["length"] = json!(7.9);
    expect_invalid(&with_basal(basal), "basal.length", "debe ser ≥ basal.width");
    let mut basal = das();
    basal["length"] = json!(8.0); // B/L = 1 is valid
    parse(&with_basal(basal)).expect("un bloque cuadrado es válido");
    let mut basal = das();
    basal["length"] = json!(0.0);
    expect_invalid(&with_basal(basal), "basal.length", "debe ser mayor que 0");
    for method in ["terzaghi", "bjerrum_eide"] {
        let mut basal =
            json!({"method": method, "width": 8.0, "nc": 6.0, "condition": "temporary"});
        basal["length"] = json!(20.0);
        expect_invalid(
            &with_basal(basal),
            "basal.length",
            "solo se usa con \"das_chang\"",
        );
    }
}

#[test]
fn rule_nc_is_forbidden_with_das_chang_and_required_with_the_others() {
    let mut basal = das();
    basal["nc"] = json!(6.0);
    expect_invalid(
        &with_basal(basal),
        "basal.nc",
        "solo se usa con \"terzaghi\" y \"bjerrum_eide\"",
    );
    for method in ["terzaghi", "bjerrum_eide"] {
        let basal = json!({"method": method, "width": 8.0, "condition": "temporary"});
        expect_invalid(
            &with_basal(basal),
            "basal.nc",
            &format!("es obligatorio con \"{method}\" (dato del gráfico de Nc)"),
        );
    }
}

#[test]
fn rule_nc_is_positive_and_at_most_12() {
    for bad in [0.0, -6.0, 12.5] {
        let mut basal = terzaghi();
        basal["nc"] = json!(bad);
        expect_invalid(
            &with_basal(basal),
            "basal.nc",
            "debe ser mayor que 0 y como máximo 12",
        );
    }
    let mut basal = terzaghi();
    basal["nc"] = json!(12.0);
    parse(&with_basal(basal)).expect("Nc = 12 es válido");
    let mut basal = terzaghi();
    basal["nc"] = json!("6");
    expect_invalid(&with_basal(basal), "basal.nc", "debe ser un número finito");
}

#[test]
fn rule_firm_depth_is_a_depth_below_the_seal() {
    // H = 10 m: the roof of the firm stratum is at a depth z greater than H.
    for bad in [10.0, 6.0] {
        let mut basal = das();
        basal["firm_depth"] = json!(bad);
        expect_invalid(
            &with_basal(basal),
            "basal.firm_depth",
            "debe ser mayor que wall.height",
        );
    }
    let mut basal = das();
    basal["firm_depth"] = json!(-1.0);
    expect_invalid(
        &with_basal(basal),
        "basal.firm_depth",
        "debe ser mayor o igual que 0",
    );
}

#[test]
fn rule_condition_is_required_and_one_of_two() {
    let mut basal = das();
    basal.as_object_mut().unwrap().remove("condition");
    expect_invalid(&with_basal(basal), "basal.condition", "es obligatorio");
    let mut basal = das();
    basal["condition"] = json!("provisional");
    expect_invalid(
        &with_basal(basal),
        "basal.condition",
        "debe ser \"permanent\" o \"temporary\"",
    );
}

#[test]
fn the_rules_of_basal_come_in_the_order_of_the_prototype() {
    // width is checked before length, nc and condition; firm_depth before condition.
    let basal = json!({"method": "das_chang", "width": -1.0, "length": 0.0, "nc": 3.0, "firm_depth": 1.0, "condition": "x"});
    expect_invalid(&with_basal(basal), "basal.width", "debe ser mayor que 0");
    let basal = json!({"method": "das_chang", "width": 8.0, "length": 0.0, "nc": 3.0, "firm_depth": 1.0, "condition": "x"});
    expect_invalid(&with_basal(basal), "basal.length", "debe ser mayor que 0");
    let basal = json!({"method": "das_chang", "width": 8.0, "nc": 3.0, "firm_depth": 1.0, "condition": "x"});
    expect_invalid(
        &with_basal(basal),
        "basal.nc",
        "solo se usa con \"terzaghi\" y \"bjerrum_eide\"",
    );
    let basal = json!({"method": "das_chang", "width": 8.0, "firm_depth": 1.0, "condition": "x"});
    expect_invalid(
        &with_basal(basal),
        "basal.firm_depth",
        "debe ser mayor que wall.height",
    );
}

#[test]
fn the_rules_of_the_ground_come_before_the_ones_of_basal() {
    // A rule of A (the order of the strata) is reported before a rule of `basal` (as the prototype normalizes A first).
    let input = edit(|d| {
        d["ground"]["strata"][1]["top_depth"] = json!(0.0);
        d["basal"] = json!({"method": "das_chang", "width": -1.0, "condition": "temporary"});
    });
    expect_invalid(
        &input,
        "ground.strata[1].top_depth",
        "deben ir en orden creciente",
    );
}

// --- undrained_strength --------------------------------------------------------------------------------------------------

#[test]
fn undrained_strength_is_positive_with_and_without_basal() {
    for bad in [0.0, -5.0] {
        let input = edit(|d| d["ground"]["strata"][0]["undrained_strength"] = json!(bad));
        expect_invalid(
            &input,
            "ground.strata[0].undrained_strength",
            "debe ser mayor que 0",
        );
    }
    let ok = edit(|d| d["ground"]["strata"][0]["undrained_strength"] = json!(35.0));
    let v = read(&ok);
    assert_eq!(v["ground"]["strata"][0]["undrained_strength"], json!(35.0));
    // Not a number: the schema error of the section, as every other typed field of the ground.
    let bad = edit(|d| d["ground"]["strata"][0]["undrained_strength"] = json!("30"));
    expect_schema(&bad, "ground");
}

#[test]
fn undrained_strength_is_required_in_the_strata_that_the_mechanism_crosses() {
    // H = 10 m, B = 8 m, no firm stratum: B' = 8/√2 = 5,657 m, so the mechanism reaches z = 15,657 m and crosses stratum 2.
    let input = edit(|d| {
        d["ground"]["strata"][0]["undrained_strength"] = json!(40.0);
        d["basal"] = json!({"method": "das_chang", "width": 8.0, "condition": "temporary"});
    });
    expect_invalid(
        &input,
        "ground.strata[1].undrained_strength",
        "falta: el mecanismo de fondo cruza este estrato (hasta z = 15.657 m)",
    );
    // The stratum that the mechanism does not reach does not need c_u: with the firm stratum at z = 10,5 m it stays above.
    let input = edit(|d| {
        d["ground"]["strata"][1]["top_depth"] = json!(11.0);
        d["ground"]["strata"][0]["undrained_strength"] = json!(40.0);
        d["basal"] = json!({"method": "das_chang", "width": 8.0, "firm_depth": 10.5, "condition": "temporary"});
    });
    parse(&input).expect("el estrato 2 no se cruza");
    // Without `basal` no c_u is needed.
    parse(BASE).expect("sin basal no hace falta c_u");
}

#[test]
fn undrained_strength_in_a_stratum_under_the_seal_that_is_not_crossed_is_not_needed_for_terzaghi() {
    // Terzaghi: block b = min(0,7·B, D) = 5,6 m: it reaches z = 15,6 m.
    let input = edit(|d| {
        d["ground"]["strata"][0]["undrained_strength"] = json!(40.0);
        d["ground"]["strata"][1]["top_depth"] = json!(15.7);
        d["basal"] = terzaghi();
    });
    parse(&input).expect("el mecanismo termina antes del estrato 2");
    let input = edit(|d| {
        d["ground"]["strata"][0]["undrained_strength"] = json!(40.0);
        d["ground"]["strata"][1]["top_depth"] = json!(15.5);
        d["basal"] = terzaghi();
    });
    expect_invalid(
        &input,
        "ground.strata[1].undrained_strength",
        "falta: el mecanismo de fondo cruza este estrato (hasta z = 15.600 m)",
    );
}

// --- wall.embedment (E7) and wall.shear_capacity --------------------------------------------------------------------------

#[test]
fn embedment_given_reads_with_its_depth() {
    let input = edit(|d| d["wall"]["embedment"] = json!({"method": "given", "depth": 4.5}));
    let v = read(&input);
    assert_eq!(
        v["wall"]["embedment"],
        json!({"method": "given", "depth": 4.5})
    );
    let input = edit(|d| d["wall"]["embedment"] = json!({"method": "given", "depth": 0.0}));
    parse(&input).expect("D = 0 es válido");
    let v = read(BASE);
    assert_eq!(v["wall"]["embedment"], json!({"method": "none"}));
}

#[test]
fn embedment_given_rules() {
    let input = edit(|d| d["wall"]["embedment"] = json!({"method": "given"}));
    expect_invalid(
        &input,
        "wall.embedment.depth",
        "es obligatorio con method \"given\"",
    );
    let input = edit(|d| d["wall"]["embedment"] = json!({"method": "given", "depth": -0.5}));
    expect_invalid(
        &input,
        "wall.embedment.depth",
        "debe ser mayor o igual que 0",
    );
    let input = edit(|d| d["wall"]["embedment"] = json!({"method": "none", "depth": 3.0}));
    expect_invalid(
        &input,
        "wall.embedment.depth",
        "solo se usa con method \"given\"",
    );
}

#[test]
fn embedment_other_methods_get_the_message_of_e7() {
    for method in ["free_earth", "rock_socket", "otro"] {
        let input = edit(|d| d["wall"]["embedment"]["method"] = json!(method));
        expect_invalid(
            &input,
            "wall.embedment.method",
            "la 0.3 admite \"none\" y \"given\" (el empotramiento no se verifica)",
        );
    }
}

#[test]
fn embedment_as_a_bare_number_is_an_error() {
    let input = edit(|d| d["wall"]["embedment"] = json!(4.5));
    expect_invalid(&input, "wall.embedment", "debe ser un objeto");
    let input = edit(|d| d["wall"]["embedment"] = json!([{"method": "none"}]));
    expect_invalid(&input, "wall.embedment", "debe ser un objeto");
}

#[test]
fn shear_capacity_is_positive() {
    let input = edit(|d| d["wall"]["shear_capacity"] = json!(350.0));
    assert_eq!(read(&input)["wall"]["shear_capacity"], json!(350.0));
    for bad in [0.0, -10.0] {
        let input = edit(|d| d["wall"]["shear_capacity"] = json!(bad));
        expect_invalid(&input, "wall.shear_capacity", "debe ser mayor que 0");
    }
    let input = edit(|d| d["wall"]["shear_capacity"] = json!("350"));
    expect_schema(&input, "wall");
}

#[test]
fn the_new_wall_fields_follow_the_rule_of_the_profile_spacing() {
    // profile_spacing is checked first (as before); then the embedment; then the shear capacity.
    let input = edit(|d| {
        d["wall"].as_object_mut().unwrap().remove("profile_spacing");
        d["wall"]["embedment"] = json!({"method": "given"});
        d["wall"]["shear_capacity"] = json!(-1.0);
    });
    expect_invalid(
        &input,
        "wall.profile_spacing",
        "es obligatorio con secant_pile",
    );
    let input = edit(|d| {
        d["wall"]["embedment"] = json!({"method": "given"});
        d["wall"]["shear_capacity"] = json!(-1.0);
    });
    expect_invalid(
        &input,
        "wall.embedment.depth",
        "es obligatorio con method \"given\"",
    );
}

#[test]
fn the_report_still_warns_that_the_embedment_is_not_checked() {
    let input = edit(|d| d["wall"]["embedment"] = json!({"method": "given", "depth": 4.5}));
    let out = ogs_wall::design_json(&input).expect("el documento se diseña");
    let report: Value = serde_json::from_str(&out).unwrap();
    let codes: Vec<&str> = report["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w["code"].as_str().unwrap())
        .collect();
    assert_eq!(codes[0], "embedment_not_checked");
}
