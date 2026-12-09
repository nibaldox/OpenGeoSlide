//! Types, reading and rules of the `.ogw.json` v0.1 document, plus the numerical helpers, the catalog and the Rankine
//! coefficients (contract MB §2.2, §2.5, §3 and §5; amendment MB-E2).

use ogs_wall::catalog::{self, Table6Density, Table6Soil};
use ogs_wall::error::WallError;
use ogs_wall::model::{
    AutoWord, CountRule, Document, EmbedmentChoice, Margin, SoldierPileDocument, Transfer,
};
use ogs_wall::{num, parse, pressure};
use serde_json::{Value, json};

const FHWA: &str = include_str!("data/fhwa_ejemplo_1.ogw.json");
const S1: &str = include_str!("data/sintetico_s1.ogw.json");
const SCHEMA: &str = "el documento no coincide con el esquema:";

/// The FHWA document, changed as a JSON value and written back as text.
fn edit(mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(FHWA).expect("el ejemplo FHWA es JSON");
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

/// The soldier-pile document of a parsed value: every document of this file is a soldier pile.
fn soldier(doc: Document) -> SoldierPileDocument {
    match doc {
        Document::SoldierPile(doc) => doc,
        other => panic!("se esperaba un muro berlinés, llegó {other:?}"),
    }
}

/// `parse` must fail with this `path` and this `message`.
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

/// `parse` must fail in the schema of this section (`path`), whatever the serde message says.
fn expect_schema(input: &str, path: &str) {
    match parse(input) {
        Err(WallError::InvalidDocument {
            path: found_path,
            message,
        }) => {
            assert_eq!(found_path, path, "ruta del error");
            assert!(message.starts_with(SCHEMA), "mensaje de esquema: {message}");
        }
        other => panic!("se esperaba un error de esquema en {path:?}, llegó {other:?}"),
    }
}

#[test]
fn fhwa_example_reads_with_its_values_and_defaults() {
    let doc = soldier(parse(FHWA).expect("el ejemplo FHWA es válido"));
    assert_eq!(doc.format, "opengeoslide-wall");
    assert_eq!(doc.version, "0.1");
    assert_eq!(doc.wall.height, 10.0);
    assert_eq!(doc.anchors.rows.len(), 2);
    assert_eq!(doc.anchors.rows[1].depth, 6.25);
    assert_eq!(doc.ground.surcharge(), 11.0);
    assert_eq!(doc.anchors.unbonded_min_length(), 4.5);
    assert!(doc.pile.embedment.active_pressure());
    let optimization = doc.optimization.expect("el ejemplo trae optimización");
    assert_eq!(optimization.embedment_choice(), EmbedmentChoice::Minimum);
    assert_eq!(optimization.count_rule(), CountRule::Ceil);
    assert_eq!(doc.pile.profiles().len(), 5);
}

#[test]
fn sintetico_s1_reads_with_its_own_values() {
    let doc = soldier(parse(S1).expect("el caso S1 es válido"));
    assert_eq!(doc.meta.id, "sintetico-s1");
    assert_eq!(doc.wall.height, 8.0);
    assert_eq!(doc.ground.surcharge(), 10.0);
    assert_eq!(doc.anchors.rows[0].depth, 1.8);
    assert_eq!(doc.anchors.rows[1].depth, 5.0);
    assert_eq!(doc.anchors.inclination, 15.0);
    assert_eq!(doc.anchors.spacing, 2.4);
    assert_eq!(doc.anchors.bond.ultimate_transfer, Transfer::Number(75.0));
}

#[test]
fn document_without_optimization_is_valid() {
    let input = edit(|d| {
        d.as_object_mut().expect("raíz").remove("optimization");
    });
    let doc = soldier(parse(&input).expect("sin optimización es válido"));
    assert!(doc.optimization.is_none());
}

#[test]
fn table6_reference_with_a_valid_row_reads() {
    let input = edit(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] =
            json!({"table": "fhwa_table_6", "soil": "sand", "density": "loose", "spt_n": 7});
    });
    assert!(parse(&input).is_ok());
}

#[test]
fn rule_three_anchor_rows() {
    let input = edit(|d| {
        d["anchors"]["rows"]
            .as_array_mut()
            .expect("filas")
            .push(json!({"depth": 7.0}))
    });
    expect_invalid(
        &input,
        "anchors.rows",
        "se requieren exactamente 2 filas de anclajes (hay 3)",
    );
}

#[test]
fn rule_retained_cohesion_must_be_zero() {
    let input = edit(|d| d["ground"]["retained"]["cohesion"] = json!(5.0));
    expect_invalid(
        &input,
        "ground.retained.cohesion",
        "solo se admite 0 en la versión 0.1 (arena sin cohesión)",
    );
}

#[test]
fn rule_water_must_be_none() {
    let input = edit(|d| d["ground"]["water"] = json!("water_table"));
    expect_invalid(
        &input,
        "ground.water",
        "solo se admite \"none\" en la versión 0.1",
    );
}

#[test]
fn rule_friction_angle_below_subgrade_is_below_50() {
    let input = edit(|d| d["ground"]["below_subgrade"]["friction_angle"] = json!(55.0));
    expect_invalid(
        &input,
        "ground.below_subgrade.friction_angle",
        "debe estar entre 0 y 50 grados, sin incluirlos",
    );
}

#[test]
fn rule_inclination_is_at_most_45() {
    let input = edit(|d| d["anchors"]["inclination"] = json!(50.0));
    expect_invalid(
        &input,
        "anchors.inclination",
        "debe estar entre 0 y 45 grados",
    );
}

#[test]
fn rule_height_is_positive() {
    let input = edit(|d| d["wall"]["height"] = json!(0.0));
    expect_invalid(&input, "wall.height", "debe ser mayor que 0");
}

#[test]
fn rule_second_row_must_be_above_the_height() {
    let input = edit(|d| d["anchors"]["rows"][1]["depth"] = json!(10.0));
    expect_invalid(
        &input,
        "anchors.rows[1].depth",
        "las profundidades deben cumplir 0 < z₁ < z₂ < H",
    );
}

#[test]
fn rule_units_only_si() {
    let input = edit(|d| d["units"] = json!("US"));
    expect_invalid(&input, "units", "solo se admite \"SI\"");
}

#[test]
fn rule_version_is_0_1_or_0_2() {
    let input = edit(|d| d["version"] = json!("0.9"));
    expect_invalid(
        &input,
        "version",
        "versión no admitida: \"0.9\"; este motor lee la 0.1, la 0.2 y la 0.3",
    );
}

#[test]
fn rule_format_is_the_wall_format() {
    let input = edit(|d| d["format"] = json!("otro"));
    expect_invalid(&input, "format", "se esperaba \"opengeoslide-wall\"");
}

#[test]
fn rule_wall_type_is_soldier_pile() {
    let input = edit(|d| d["wall"]["type"] = json!("otro"));
    expect_invalid(&input, "wall.type", "tipo de muro no admitido: \"otro\"");
}

#[test]
fn schema_rejects_an_unknown_field_in_anchors() {
    let input = edit(|d| d["anchors"]["extra"] = json!(1));
    expect_schema(&input, "anchors");
}

#[test]
fn schema_rejects_an_unknown_root_field() {
    let input = edit(|d| d["extra"] = json!(1));
    expect_schema(&input, "");
}

#[test]
fn schema_rejects_a_missing_section() {
    let input = edit(|d| {
        d.as_object_mut().expect("raíz").remove("pile");
    });
    expect_schema(&input, "");
}

#[test]
fn schema_rejects_wall_as_a_positional_array() {
    let input = edit(|d| d["wall"] = json!(["soldier_pile_lagging", 10.0, 0.6, 100.0]));
    expect_schema(&input, "wall");
}

#[test]
fn schema_rejects_a_nested_array_in_place_of_an_object() {
    let input = edit(|d| d["anchors"]["bond"] = json!([100.0, 2.0, 4.5, 12.0, 0.5]));
    expect_schema(&input, "anchors");
}

#[test]
fn rule_table6_rejects_sand_with_stiff() {
    let input = edit(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] =
            json!({"table": "fhwa_table_6", "soil": "sand", "density": "stiff"});
    });
    expect_invalid(
        &input,
        "anchors.bond.ultimate_transfer",
        "combinación no válida de la tabla 6 de FHWA: soil \"sand\" con density \"stiff\"",
    );
}

#[test]
fn rule_broms_without_finite_embedment() {
    let input = edit(|d| d["pile"]["embedment"]["factor_of_safety"] = json!(100.0));
    expect_invalid(
        &input,
        "pile.embedment.factor_of_safety",
        "con este factor de seguridad el pasivo reducido no supera al activo (3·K_P/FS ≤ K_A): no hay empotramiento finito",
    );
}

#[test]
fn rule_grid_step_is_positive() {
    let input = edit(|d| d["optimization"]["spacing"]["step"] = json!(0.0));
    expect_invalid(&input, "optimization.spacing", "step debe ser mayor que 0");
}

#[test]
fn rule_grid_span_is_a_multiple_of_the_step() {
    let input = edit(|d| d["optimization"]["spacing"]["to"] = json!(3.5));
    expect_invalid(
        &input,
        "optimization.spacing",
        "to − from debe ser múltiplo de step",
    );
}

#[test]
fn rule_strand_requires_smts() {
    let input = edit(|d| {
        d["anchors"]["tendon"]
            .as_object_mut()
            .expect("tendón")
            .remove("strand_smts");
    });
    expect_invalid(
        &input,
        "anchors.tendon.strand_smts",
        "es obligatorio con type \"strand\"",
    );
}

#[test]
fn rule_bar_forbids_smts() {
    let input = edit(|d| d["anchors"]["tendon"] = json!({"type": "bar", "strand_smts": 260.7}));
    expect_invalid(
        &input,
        "anchors.tendon.strand_smts",
        "no corresponde con type \"bar\"",
    );
}

#[test]
fn rule_bond_max_is_at_least_min() {
    let input = edit(|d| d["anchors"]["bond"]["max_length"] = json!(4.0));
    expect_invalid(
        &input,
        "anchors.bond.max_length",
        "debe ser mayor o igual que min_length",
    );
}

#[test]
fn rule_root_must_be_an_object() {
    expect_invalid("[]", "", "el documento debe ser un objeto JSON");
}

#[test]
fn design_json_returns_the_display_of_the_error() {
    let input = edit(|d| d["wall"]["height"] = json!(0.0));
    let message = ogs_wall::design_json(&input).expect_err("H = 0 no es válido");
    assert_eq!(
        message,
        "InvalidDocument: wall.height: debe ser mayor que 0"
    );
}

#[test]
fn display_of_invalid_document_with_and_without_path() {
    let with_path = WallError::InvalidDocument {
        path: "wall.height".to_string(),
        message: "debe ser mayor que 0".to_string(),
    };
    assert_eq!(
        with_path.to_string(),
        "InvalidDocument: wall.height: debe ser mayor que 0"
    );
    let without_path = WallError::InvalidDocument {
        path: String::new(),
        message: "el documento debe ser un objeto JSON".to_string(),
    };
    assert_eq!(
        without_path.to_string(),
        "InvalidDocument: el documento debe ser un objeto JSON"
    );
}

#[test]
fn display_of_json_error() {
    let error = parse("{").expect_err("un texto cortado no es JSON");
    assert!(matches!(error, WallError::Json(_)));
    assert!(
        error
            .to_string()
            .starts_with("Json: el texto no es un JSON válido: ")
    );
}

#[test]
fn num_ceil_step_and_ceil_count() {
    assert_eq!(num::ceil_step(12.0, 0.5), 12.0);
    assert_eq!(num::ceil_step(12.015, 0.5), 12.5);
    assert_eq!(num::ceil_count(125.0 / 3.0), 42.0);
}

#[test]
fn num_grid_has_exact_values() {
    let spacings = num::grid(2.0, 3.6, 0.2).expect("grilla válida");
    let expected: Vec<f64> = (20..=36).step_by(2).map(|i| i as f64 / 10.0).collect();
    assert_eq!(spacings, expected);
    assert_eq!(spacings.len(), 9);
    assert_eq!(num::grid(10.0, 30.0, 5.0).expect("grilla válida").len(), 5);
}

#[test]
fn num_grid_errors_use_the_messages_of_section_5() {
    assert_eq!(
        num::grid(3.0, 2.0, 0.5).expect_err("from > to"),
        "from debe ser menor o igual que to"
    );
    assert_eq!(
        num::grid(2.0, 3.0, 0.0).expect_err("step 0"),
        "step debe ser mayor que 0"
    );
    assert_eq!(
        num::grid(0.0, 1.0, 1e-7).expect_err("siete decimales"),
        "la grilla admite como máximo 6 decimales"
    );
    assert_eq!(
        num::grid(0.0, 1.0, 0.3).expect_err("no múltiplo"),
        "to − from debe ser múltiplo de step"
    );
    assert_eq!(
        num::grid(0.0, 100.0, 0.001).expect_err("demasiadas"),
        "la grilla tiene más de 10000 alternativas"
    );
}

#[test]
fn catalog_has_five_w_shapes_in_increasing_modulus() {
    let shapes = catalog::builtin_w_shapes();
    let ids: Vec<&str> = shapes.iter().map(|p| p.id.as_str()).collect();
    assert_eq!(ids, ["W16x26", "W14x30", "W16x31", "W18x35", "W18x40"]);
    assert!(
        shapes
            .windows(2)
            .all(|w| w[0].section_modulus < w[1].section_modulus)
    );
    assert!((shapes[0].section_modulus - 629.2632576).abs() < 1e-12);
    assert!((shapes[0].depth - 15.7 * 25.4).abs() < 1e-12);
    assert_eq!(
        catalog::BUILTIN_W_SHAPES_SOURCE,
        "AISC Shapes Database v16.0"
    );
}

#[test]
fn table6_gives_the_transfer_and_the_spt_range() {
    let row =
        catalog::table6(Table6Soil::SandAndSilt, Table6Density::Loose).expect("combinación válida");
    assert_eq!(row.transfer, 70.0);
    assert_eq!(row.spt, (4, 10));
    assert!(catalog::table6(Table6Soil::Sand, Table6Density::Stiff).is_none());
    assert_eq!(
        Table6Soil::from_name("sand_and_silt"),
        Some(Table6Soil::SandAndSilt)
    );
    assert_eq!(Table6Density::from_name("nope"), None);
}

/// MB-E2: `rankine_ka` and `rankine_kp` are complete from M1 (MB-1).
#[test]
fn rankine_coefficients_at_30_degrees() {
    assert!((pressure::rankine_ka(30.0) - 1.0 / 3.0).abs() < 1e-12);
    assert!((pressure::rankine_kp(30.0) - 3.0).abs() < 1e-12);
}

#[test]
fn rule_custom_catalog_reads_and_replaces_the_builtin_one() {
    let input = edit(|d| {
        d["pile"]["catalog"] =
            json!([{"id": "A", "section_modulus": 500.0, "depth": 300.0, "flange_width": 150.0}]);
    });
    let doc = soldier(parse(&input).expect("un catálogo propio válido"));
    let profiles = doc.pile.profiles();
    assert_eq!(profiles.len(), 1);
    assert_eq!(profiles[0].id, "A");
}

#[test]
fn rule_custom_catalog_needs_a_profile() {
    let input = edit(|d| d["pile"]["catalog"] = json!([]));
    expect_invalid(
        &input,
        "pile.catalog",
        "el catálogo debe tener al menos un perfil",
    );
}

#[test]
fn rule_custom_catalog_ids_are_unique() {
    let profile =
        json!({"id": "A", "section_modulus": 500.0, "depth": 300.0, "flange_width": 150.0});
    let input = edit(|d| d["pile"]["catalog"] = json!([profile.clone(), profile]));
    expect_invalid(&input, "pile.catalog", "id repetido: \"A\"");
}

#[test]
fn rule_custom_catalog_profile_values_are_positive() {
    let input = edit(|d| {
        d["pile"]["catalog"] =
            json!([{"id": "A", "section_modulus": 0.0, "depth": 300.0, "flange_width": 150.0}]);
    });
    expect_invalid(
        &input,
        "pile.catalog[0].section_modulus",
        "debe ser mayor que 0",
    );
}

#[test]
fn schema_rejects_an_unknown_catalog_word() {
    let input = edit(|d| d["pile"]["catalog"] = json!("otro"));
    expect_schema(&input, "pile");
}

#[test]
fn rule_table6_spt_n_is_not_negative() {
    let input = edit(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] =
            json!({"table": "fhwa_table_6", "soil": "sand", "density": "loose", "spt_n": -1});
    });
    expect_invalid(
        &input,
        "anchors.bond.ultimate_transfer.spt_n",
        "debe ser mayor o igual que 0",
    );
}

#[test]
fn rule_surcharge_is_not_negative() {
    let input = edit(|d| d["ground"]["surcharge"] = json!(-1.0));
    expect_invalid(&input, "ground.surcharge", "debe ser mayor o igual que 0");
}

#[test]
fn rule_margin_in_meters_is_positive() {
    let input = edit(|d| d["anchors"]["unbonded"]["margin"] = json!(0.0));
    expect_invalid(&input, "anchors.unbonded.margin", "debe ser mayor que 0");
    let ok = edit(|d| d["anchors"]["unbonded"]["margin"] = json!(1.5));
    let doc = soldier(parse(&ok).expect("un margen en metros válido"));
    assert_eq!(doc.anchors.unbonded_margin(), Margin::Meters(1.5));
}

#[test]
fn bar_tendon_defaults_to_3_m_of_free_length_and_auto_margin() {
    let input = edit(|d| {
        d["anchors"]["tendon"] = json!({"type": "bar"});
        d["anchors"]
            .as_object_mut()
            .expect("anclajes")
            .remove("unbonded");
    });
    let doc = soldier(parse(&input).expect("una barra sin tramo libre explícito es válida"));
    assert_eq!(doc.anchors.unbonded_min_length(), 3.0);
    assert_eq!(doc.anchors.unbonded_margin(), Margin::Auto(AutoWord::Auto));
}

#[test]
fn schema_rejects_a_missing_version() {
    let input = edit(|d| {
        d.as_object_mut().expect("raíz").remove("version");
    });
    match parse(&input) {
        Err(WallError::InvalidDocument { path, message }) => {
            assert_eq!(path, "");
            assert!(message.starts_with(SCHEMA), "mensaje: {message}");
            assert!(message.contains("version"), "mensaje: {message}");
        }
        other => panic!("se esperaba un error de esquema, llegó {other:?}"),
    }
}
