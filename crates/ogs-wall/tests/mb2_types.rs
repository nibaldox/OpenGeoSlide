//! Types and validation of the `.ogw.json` format 0.2 (contract P2.5, D9, MB-E13 for the messages it shares with 0.1):
//! the eight documents of version 0.2 read, the soldier pile in both versions gives the same report, the types of
//! version 0.2 need `"version": "0.2"`, and one invalid document for each rule of P2.5 with its `path` and its message.

use ogs_wall::error::WallError;
use ogs_wall::model::{Document, KhSpec, PassiveDepth, Theory};
use ogs_wall::parse;
use serde_json::{Value, json};

const FHWA: &str = include_str!("data/fhwa_ejemplo_1.ogw.json");
const KRAMER: &str = include_str!("data/kramer_ejemplo_11_1.ogw.json");
const DAS: &str = include_str!("data/das_tablestaca.ogw.json");
const CRAIG: &str = include_str!("data/craig_ejemplo_6_4.ogw.json");
const S2: &str = include_str!("data/sintetico_s2_muro.ogw.json");
const S3_WATER: &str = include_str!("data/sintetico_s3_tablestaca.ogw.json");
const S3_DRY: &str = include_str!("data/sintetico_s3_seco.ogw.json");
const BS8110: &str = include_str!("data/bs8110_ejemplo_3_16.ogw.json");
const ASDIP: &str = include_str!("data/asdip_ejemplo_2.ogw.json");

const SCHEMA: &str = "el documento no coincide con el esquema:";

/// A copy of a document text, changed as a JSON value and written back as text.
fn edit(base: &str, mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(base).expect("el ejemplo es JSON");
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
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

/// `parse` must fail with a schema error at this `path`.
fn expect_schema(input: &str, path: &str) {
    match parse(input) {
        Err(WallError::InvalidDocument {
            path: found_path,
            message,
        }) => {
            assert_eq!(found_path, path, "ruta del error de esquema");
            assert!(
                message.starts_with(SCHEMA),
                "el mensaje debe empezar por el esquema: {message}"
            );
        }
        other => panic!("se esperaba un error de esquema en {path:?}, llegó {other:?}"),
    }
}

// --- The documents of version 0.2 ---------------------------------------------------------------------------------------

#[test]
fn the_eight_documents_of_version_0_2_read() {
    for (name, text, expected) in [
        ("asdip", ASDIP, "cantilever_retaining"),
        ("bs8110", BS8110, "cantilever_retaining"),
        ("craig", CRAIG, "cantilever_retaining"),
        ("s2", S2, "cantilever_retaining"),
        ("kramer", KRAMER, "earth_thrust"),
        ("das", DAS, "cantilever_sheet_pile"),
        ("s3_water", S3_WATER, "cantilever_sheet_pile"),
        ("s3_dry", S3_DRY, "cantilever_sheet_pile"),
    ] {
        let doc = parse(text).unwrap_or_else(|e| panic!("{name} debe leerse: {e}"));
        let kind = match &doc {
            Document::SoldierPile(_) => "soldier_pile_lagging",
            Document::CantileverRetaining(_) => "cantilever_retaining",
            Document::EarthThrust(_) => "earth_thrust",
            Document::CantileverSheetPile(_) => "cantilever_sheet_pile",
            Document::AnchoredWall(_) => "anchored_wall",
        };
        assert_eq!(kind, expected, "{name}");
    }
}

#[test]
fn craig_without_passive_block_reads_the_defaults() {
    let Document::CantileverRetaining(doc) = parse(CRAIG).expect("Craig es válido") else {
        panic!("Craig es un muro en voladizo");
    };
    assert!(doc.stability.passive.is_none(), "sin bloque passive");
    assert_eq!(doc.stability.theories, vec![Theory::Rankine]);
    assert!(doc.wall.key.is_none());
    assert_eq!(doc.ground.surcharge(), 10.0);
}

#[test]
fn s2_passive_defaults_and_the_kh_grid_expand_by_section_2_5() {
    let Document::CantileverRetaining(doc) = parse(S2).expect("S2 es válido") else {
        panic!("S2 es un muro en voladizo");
    };
    let passive = doc.stability.passive.expect("S2 trae passive");
    assert_eq!(
        passive.depth,
        PassiveDepth::Rule(ogs_wall::model::DepthRule::ToKeyBottom)
    );
    assert_eq!(passive.reduction, 1.0);
    let seismic = doc.seismic.expect("S2 trae seismic");
    assert!(matches!(seismic.kh, KhSpec::Grid(_)));
    let kh = seismic.kh_values().expect("la grilla de S2 es válida");
    assert_eq!(kh.len(), 15, "de 0 a 0,7 cada 0,05: 15 valores");
    assert_eq!(kh[0], 0.0);
    assert_eq!(kh[14], 0.7);
}

#[test]
fn kramer_seismic_list_is_read_in_order() {
    let Document::EarthThrust(doc) = parse(KRAMER).expect("Kramer es válido") else {
        panic!("Kramer es un empuje sísmico");
    };
    assert_eq!(doc.seismic.kh_values().expect("lista"), vec![0.15]);
    assert_eq!(doc.seismic.kv_value(), 0.075);
}

#[test]
fn fhwa_with_version_0_2_gives_the_report_of_0_1_except_document_version() {
    let as_0_1 = ogs_wall::design_json(FHWA).expect("FHWA 0.1 se diseña");
    let as_0_2 = ogs_wall::design_json(&edit(FHWA, |d| d["version"] = json!("0.2")))
        .expect("FHWA 0.2 se diseña");
    let mut a: Value = serde_json::from_str(&as_0_1).expect("JSON");
    let mut b: Value = serde_json::from_str(&as_0_2).expect("JSON");
    assert_eq!(a["document_version"], "0.1");
    assert_eq!(b["document_version"], "0.2");
    a["document_version"] = Value::Null;
    b["document_version"] = Value::Null;
    assert_eq!(a, b, "el resto del informe es idéntico");
}

#[test]
fn a_new_type_with_version_0_1_is_rejected_with_path_version() {
    expect_invalid(
        &edit(CRAIG, |d| d["version"] = json!("0.1")),
        "version",
        "el tipo \"cantilever_retaining\" pide \"version\": \"0.2\"",
    );
    expect_invalid(
        &edit(KRAMER, |d| d["version"] = json!("0.1")),
        "version",
        "el tipo \"earth_thrust\" pide \"version\": \"0.2\"",
    );
    expect_invalid(
        &edit(DAS, |d| d["version"] = json!("0.1")),
        "version",
        "el tipo \"cantilever_sheet_pile\" pide \"version\": \"0.2\"",
    );
}

#[test]
fn version_0_9_names_both_readable_versions() {
    expect_invalid(
        &edit(CRAIG, |d| d["version"] = json!("0.9")),
        "version",
        "versión no admitida: \"0.9\"; este motor lee la 0.1, la 0.2 y la 0.3",
    );
}

// --- One invalid document for each rule of P2.5 ---------------------------------------------------------------------

#[test]
fn wall_friction_with_both_forms_is_rejected() {
    expect_invalid(
        &edit(CRAIG, |d| d["interface"]["wall_friction"] = json!(27.0)),
        "interface",
        "indique exactamente uno de wall_friction_ratio y wall_friction",
    );
}

#[test]
fn wall_friction_with_neither_form_is_rejected() {
    expect_invalid(
        &edit(CRAIG, |d| {
            d["interface"]
                .as_object_mut()
                .expect("interface")
                .remove("wall_friction_ratio");
        }),
        "interface",
        "indique exactamente uno de wall_friction_ratio y wall_friction",
    );
}

#[test]
fn base_friction_with_both_forms_is_rejected() {
    expect_invalid(
        &edit(S2, |d| d["interface"]["base_friction"] = json!(20.0)),
        "interface",
        "indique exactamente uno de base_friction_ratio y base_friction",
    );
}

#[test]
fn base_friction_with_neither_form_is_rejected() {
    expect_invalid(
        &edit(S2, |d| {
            d["interface"]
                .as_object_mut()
                .expect("interface")
                .remove("base_friction_ratio");
        }),
        "interface",
        "indique exactamente uno de base_friction_ratio y base_friction",
    );
}

#[test]
fn friction_ratio_outside_0_1_is_rejected() {
    expect_invalid(
        &edit(S2, |d| d["interface"]["wall_friction_ratio"] = json!(1.5)),
        "interface.wall_friction_ratio",
        "debe estar entre 0 y 1",
    );
    expect_invalid(
        &edit(CRAIG, |d| {
            d["interface"]["base_friction_ratio"] = json!(-0.1)
        }),
        "interface.base_friction_ratio",
        "debe estar entre 0 y 1",
    );
}

#[test]
fn friction_angle_above_the_soil_angle_is_rejected() {
    // Craig: φ′₁ = 36; an angle of 40° of the wall is above it.
    let input = edit(CRAIG, |d| {
        d["interface"] =
            json!({ "wall_friction": 40.0, "base_friction_ratio": 0.75, "base_adhesion": 0.0 });
    });
    expect_invalid(
        &input,
        "interface.wall_friction",
        "debe estar entre 0 y 36 grados",
    );
    // The base: S2's foundation has φ′₂ = 30.
    let input = edit(S2, |d| {
        d["interface"] =
            json!({ "wall_friction_ratio": 0.6, "base_friction": 31.0, "base_adhesion": 0.0 });
    });
    expect_invalid(
        &input,
        "interface.base_friction",
        "debe estar entre 0 y 30 grados",
    );
}

#[test]
fn key_outside_the_slab_is_rejected() {
    // S2: B = 0,8 + 0,4 + 1,6 = 2,8; offset 2,5 + width 0,4 = 2,9 > B.
    expect_invalid(
        &edit(S2, |d| d["wall"]["key"]["offset"] = json!(2.5)),
        "wall.key",
        "la llave debe quedar bajo la losa (offset + width ≤ B)",
    );
}

#[test]
fn backfill_cohesion_other_than_zero_is_rejected() {
    expect_invalid(
        &edit(CRAIG, |d| d["ground"]["backfill"]["cohesion"] = json!(5.0)),
        "ground.backfill.cohesion",
        "solo se admite 0 en el relleno (arena sin cohesión)",
    );
}

#[test]
fn negative_front_cover_is_rejected() {
    expect_invalid(
        &edit(S2, |d| d["ground"]["front_cover"] = json!(-0.1)),
        "ground.front_cover",
        "debe ser mayor o igual que 0",
    );
}

#[test]
fn empty_and_repeated_theories_are_rejected() {
    expect_invalid(
        &edit(S2, |d| d["stability"]["theories"] = json!([])),
        "stability.theories",
        "indique una o dos teorías distintas",
    );
    expect_invalid(
        &edit(S2, |d| {
            d["stability"]["theories"] = json!(["rankine", "rankine"])
        }),
        "stability.theories",
        "indique una o dos teorías distintas",
    );
}

#[test]
fn passive_reduction_0_and_1_5_are_rejected() {
    for value in [0.0, 1.5] {
        expect_invalid(
            &edit(S2, |d| {
                d["stability"]["passive"]["reduction"] = json!(value)
            }),
            "stability.passive.reduction",
            "debe ser mayor que 0 y como máximo 1",
        );
    }
}

#[test]
fn unknown_coulomb_cohesion_is_a_schema_error_of_stability() {
    expect_schema(
        &edit(S2, |d| {
            d["stability"]["passive"]["coulomb_cohesion"] = json!("otra")
        }),
        "stability",
    );
}

#[test]
fn kv_of_one_is_rejected() {
    expect_invalid(
        &edit(S2, |d| d["seismic"]["kv"] = json!(1.0)),
        "seismic.kv",
        "debe estar entre −1 y 1, sin incluirlos",
    );
}

#[test]
fn negative_kh_in_a_list_is_rejected() {
    expect_invalid(
        &edit(KRAMER, |d| d["seismic"]["kh"] = json!([0.1, -0.2])),
        "seismic.kh[1]",
        "debe ser mayor o igual que 0",
    );
}

#[test]
fn negative_kh_grid_is_rejected() {
    expect_invalid(
        &edit(S2, |d| {
            d["seismic"]["kh"] = json!({ "from": -0.1, "to": 0.5, "step": 0.1 })
        }),
        "seismic.kh.from",
        "debe ser mayor o igual que 0",
    );
}

#[test]
fn kh_grid_with_zero_step_is_rejected_with_the_grid_message() {
    expect_invalid(
        &edit(S2, |d| {
            d["seismic"]["kh"] = json!({ "from": 0.0, "to": 0.5, "step": 0.0 })
        }),
        "seismic.kh",
        "step debe ser mayor que 0",
    );
}

#[test]
fn empty_methods_are_rejected() {
    expect_invalid(
        &edit(KRAMER, |d| d["seismic"]["methods"] = json!([])),
        "seismic.methods",
        "indique uno o dos métodos distintos",
    );
}

#[test]
fn sheet_pile_water_deeper_than_the_retained_height_is_rejected() {
    expect_invalid(
        &edit(S3_WATER, |d| d["ground"]["water"]["depth"] = json!(6.0)),
        "ground.water.depth",
        "debe estar entre 0 y retained_height",
    );
}

#[test]
fn saturated_unit_weight_not_above_water_is_rejected() {
    expect_invalid(
        &edit(S3_WATER, |d| {
            d["ground"]["soil"]["unit_weight_sat"] = json!(9.0)
        }),
        "ground.soil.unit_weight_sat",
        "debe ser mayor que γ_w = 9,81 kN/m³",
    );
}

#[test]
fn saturated_unit_weight_is_required_with_water() {
    expect_invalid(
        &edit(S3_WATER, |d| {
            d["ground"]["soil"]
                .as_object_mut()
                .expect("soil")
                .remove("unit_weight_sat");
        }),
        "ground.soil.unit_weight_sat",
        "es obligatorio con agua",
    );
}

#[test]
fn passive_factor_of_safety_below_one_is_rejected() {
    expect_invalid(
        &edit(DAS, |d| {
            d["design"]["passive_factor_of_safety"] = json!(0.9)
        }),
        "design.passive_factor_of_safety",
        "debe ser mayor o igual que 1",
    );
}

#[test]
fn negative_embedment_increase_is_rejected() {
    expect_invalid(
        &edit(DAS, |d| d["design"]["embedment_increase"] = json!(-0.1)),
        "design.embedment_increase",
        "debe ser mayor o igual que 0",
    );
}

#[test]
fn earth_thrust_wall_friction_above_the_soil_angle_is_rejected() {
    // Kramer: φ′ = 34.
    expect_invalid(
        &edit(KRAMER, |d| d["interface"]["wall_friction"] = json!(35.0)),
        "interface.wall_friction",
        "debe estar entre 0 y 34 grados",
    );
}

#[test]
fn earth_thrust_water_other_than_none_is_rejected() {
    expect_invalid(
        &edit(KRAMER, |d| d["ground"]["water"] = json!("wet")),
        "ground.water",
        "solo se admite \"none\"",
    );
    // An object where the type takes only the word: a schema error of the section.
    expect_schema(
        &edit(KRAMER, |d| d["ground"]["water"] = json!({ "depth": 1.0 })),
        "ground",
    );
}

#[test]
fn unknown_field_is_rejected_in_each_new_type() {
    expect_schema(
        &edit(S2, |d| d["stability"]["extra"] = json!(1)),
        "stability",
    );
    expect_schema(&edit(KRAMER, |d| d["wall"]["extra"] = json!(1)), "wall");
    expect_schema(&edit(DAS, |d| d["design"]["extra"] = json!(1)), "design");
    expect_schema(&edit(CRAIG, |d| d["ground"]["extra"] = json!(1)), "ground");
}

#[test]
fn a_section_of_the_wrong_type_is_rejected() {
    // `anchors` belongs to the soldier pile: a retaining wall does not take it.
    expect_invalid(
        &edit(CRAIG, |d| d["anchors"] = json!({})),
        "",
        "el documento no coincide con el esquema: unknown field `anchors`, expected one of `format`, `version`, `units`, `meta`, `wall`, `ground`, `interface`, `stability`, `seismic`",
    );
}

#[test]
fn sheet_pile_retained_height_must_be_positive() {
    expect_invalid(
        &edit(DAS, |d| d["wall"]["retained_height"] = json!(0.0)),
        "wall.retained_height",
        "debe ser mayor que 0",
    );
}

#[test]
fn sheet_pile_cohesion_other_than_zero_is_rejected() {
    expect_invalid(
        &edit(DAS, |d| d["ground"]["soil"]["cohesion"] = json!(2.0)),
        "ground.soil.cohesion",
        "solo se admite 0 en el relleno (arena sin cohesión)",
    );
}

#[test]
fn sheet_pile_theory_other_than_rankine_is_a_schema_error() {
    expect_schema(
        &edit(DAS, |d| d["design"]["theory"] = json!("coulomb")),
        "design",
    );
}

#[test]
fn bs8110_and_asdip_read_with_the_same_rules() {
    for text in [BS8110, ASDIP] {
        let Document::CantileverRetaining(doc) = parse(text).expect("válido") else {
            panic!("un muro en voladizo");
        };
        assert!(doc.wall.key.is_none());
        assert_eq!(doc.stability.theories, vec![Theory::Rankine]);
    }
}

#[test]
fn a_value_of_the_wrong_type_is_a_schema_error_of_its_section() {
    expect_schema(
        &edit(S2, |d| d["wall"]["unit_weight"] = json!("24")),
        "wall",
    );
}
