//! MB3-A, step 1: types and reading of `.ogw.json` 0.3 (`anchored_wall`; contract MB3 §2 and §4, D-MB3-12).
//!
//! The base document reads; the 0.1 and 0.2 types still read inside a 0.3 document; and each rule of §4 has one invalid
//! document with its `path` and its message. The checks go through `parse` and the JSON form of the result, so the test
//! does not depend on the names of the Rust types.

use ogs_wall::WallError;
use ogs_wall::parse;
use serde_json::{Value, json};

const BASE: &str = include_str!("data/mb3a_base.ogw.json");
const FHWA: &str = include_str!("data/fhwa_ejemplo_1.ogw.json");
const CRAIG: &str = include_str!("data/craig_ejemplo_6_4.ogw.json");
const KRAMER: &str = include_str!("data/kramer_ejemplo_11_1.ogw.json");
const DAS: &str = include_str!("data/das_tablestaca.ogw.json");

const SCHEMA: &str = "el documento no coincide con el esquema:";

fn edit(base: &str, mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(base).expect("el ejemplo es JSON");
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

fn base(mutate: impl FnOnce(&mut Value)) -> String {
    edit(BASE, mutate)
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
                "el mensaje debe empezar por el esquema: {message}"
            );
        }
        other => panic!("se esperaba un error de esquema en {path:?}, llegó {other:?}"),
    }
}

fn wall_type_of(input: &str) -> String {
    let doc = parse(input).unwrap_or_else(|e| panic!("el documento debe leerse: {e}"));
    let value = serde_json::to_value(&doc).expect("el documento se serializa");
    value["wall"]["type"]
        .as_str()
        .expect("wall.type es un texto")
        .to_string()
}

// --- Reading --------------------------------------------------------------------------------------------------------

#[test]
fn the_base_document_reads_as_anchored_wall() {
    assert_eq!(wall_type_of(BASE), "anchored_wall");
}

#[test]
fn a_0_3_document_reads_the_types_of_0_1_and_0_2_as_before() {
    for (text, expected) in [
        (FHWA, "soldier_pile_lagging"),
        (CRAIG, "cantilever_retaining"),
        (KRAMER, "earth_thrust"),
        (DAS, "cantilever_sheet_pile"),
    ] {
        let as_0_3 = edit(text, |d| d["version"] = json!("0.3"));
        assert_eq!(wall_type_of(&as_0_3), expected);
    }
}

#[test]
fn the_defaults_of_the_optional_fields_read() {
    // Without embedment, water "none" and without surcharge, structure and plane_phi.
    let input = base(|d| {
        d["wall"].as_object_mut().unwrap().remove("embedment");
        d["ground"]["water"] = json!("none");
        d["ground"].as_object_mut().unwrap().remove("surcharge");
        d.as_object_mut().unwrap().remove("structure");
        d["anchors"].as_object_mut().unwrap().remove("plane_phi");
    });
    assert_eq!(wall_type_of(&input), "anchored_wall");
}

#[test]
fn the_other_constructions_read_without_profile_spacing() {
    for construction in ["diaphragm", "sheet_pile"] {
        let input = base(|d| {
            d["wall"]["construction"] = json!(construction);
            d["wall"].as_object_mut().unwrap().remove("profile_spacing");
            d.as_object_mut().unwrap().remove("structure");
        });
        assert_eq!(wall_type_of(&input), "anchored_wall");
    }
}

#[test]
fn a_water_table_below_the_subgrade_reads_without_checking_the_excavation_depth() {
    let input = base(|d| {
        d["ground"]["water"] = json!({"table_depth": 12.0, "excavation_depth": 50.0});
    });
    assert_eq!(wall_type_of(&input), "anchored_wall");
}

#[test]
fn a_negative_excavation_depth_is_rejected_even_with_the_table_below_the_subgrade() {
    // MB3-E2 (lens R, H-R-05): the schema rejects it, and so does the engine.
    let input = base(|d| {
        d["ground"]["water"] = json!({"table_depth": 12.0, "excavation_depth": -1.0});
    });
    expect_invalid(
        &input,
        "ground.water.excavation_depth",
        "debe ser mayor o igual que 0",
    );
}

#[test]
fn a_stratum_that_starts_at_the_height_reads() {
    let input = base(|d| {
        d["ground"]["strata"][1]["top_depth"] = json!(10.0);
        d["ground"]["water"] = json!({"table_depth": 5.0});
    });
    // The first stratum crosses the water table inside the height, so it needs its saturated weight (it has it).
    assert_eq!(wall_type_of(&input), "anchored_wall");
}

#[test]
fn the_coefficient_of_the_surcharge_is_free_when_there_is_no_surcharge() {
    let input = base(|d| d["ground"]["surcharge"] = json!({"pressure": 0.0}));
    assert_eq!(wall_type_of(&input), "anchored_wall");
    for coefficient in [json!("ka"), json!("k0"), json!(0.0), json!(0.8)] {
        let input = base(|d| d["ground"]["surcharge"]["coefficient"] = coefficient);
        assert_eq!(wall_type_of(&input), "anchored_wall");
    }
}

#[test]
fn a_row_merges_its_bond_and_unbonded_over_the_common_ones() {
    let input = base(|d| {
        d["anchors"]["rows"][1]["bond"] = json!({"ultimate_transfer": 150.0, "start": "auto"});
        d["anchors"]["rows"][2]["unbonded"] = json!({"min_length": 3.0});
    });
    assert_eq!(wall_type_of(&input), "anchored_wall");
}

#[test]
fn by_stratum_replaces_the_ultimate_transfer() {
    let input = base(|d| {
        let bond = d["anchors"]["bond"].as_object_mut().unwrap();
        bond.remove("ultimate_transfer");
        bond.insert("by_stratum".to_string(), json!(true));
    });
    assert_eq!(wall_type_of(&input), "anchored_wall");
}

// --- Version gate (D-MB3-12) ----------------------------------------------------------------------------------------

#[test]
fn anchored_wall_asks_for_version_0_3() {
    for version in ["0.1", "0.2"] {
        let input = base(|d| d["version"] = json!(version));
        expect_invalid(
            &input,
            "version",
            "el tipo \"anchored_wall\" pide \"version\": \"0.3\"",
        );
    }
}

#[test]
fn an_unknown_version_names_the_three_that_the_engine_reads() {
    let input = base(|d| d["version"] = json!("0.9"));
    expect_invalid(
        &input,
        "version",
        "versión no admitida: \"0.9\"; este motor lee la 0.1, la 0.2 y la 0.3",
    );
    let input = edit(FHWA, |d| d["version"] = json!("0.4"));
    expect_invalid(
        &input,
        "version",
        "versión no admitida: \"0.4\"; este motor lee la 0.1, la 0.2 y la 0.3",
    );
}

#[test]
fn the_types_of_0_2_still_ask_for_0_2_in_a_0_1_document() {
    let input = edit(CRAIG, |d| d["version"] = json!("0.1"));
    expect_invalid(
        &input,
        "version",
        "el tipo \"cantilever_retaining\" pide \"version\": \"0.2\"",
    );
}

// --- The rules of §4, in the order of its table ---------------------------------------------------------------------

#[test]
fn rule_strata_must_not_be_empty() {
    let input = base(|d| d["ground"]["strata"] = json!([]));
    expect_invalid(&input, "ground.strata", "debe tener al menos un estrato");
}

#[test]
fn rule_the_first_stratum_starts_at_0() {
    let input = base(|d| d["ground"]["strata"][0]["top_depth"] = json!(0.5));
    expect_invalid(
        &input,
        "ground.strata[0].top_depth",
        "el primer estrato empieza en 0",
    );
}

#[test]
fn rule_strata_go_in_increasing_order() {
    let input = base(|d| {
        d["ground"]["strata"].as_array_mut().unwrap().push(json!({
            "top_depth": 4.0, "unit_weight": 19.0, "unit_weight_sat": 21.0, "friction_angle": 34.0
        }));
    });
    expect_invalid(
        &input,
        "ground.strata[2].top_depth",
        "deben ir en orden creciente",
    );
    let input = base(|d| d["ground"]["strata"][1]["top_depth"] = json!(0.0));
    expect_invalid(
        &input,
        "ground.strata[1].top_depth",
        "deben ir en orden creciente",
    );
}

#[test]
fn rule_cohesion_is_zero() {
    let input = base(|d| d["ground"]["strata"][1]["cohesion"] = json!(5.0));
    expect_invalid(
        &input,
        "ground.strata[1].cohesion",
        "la 0.3 solo admite cohesion = 0",
    );
}

#[test]
fn rule_friction_angle_is_between_0_and_50() {
    for phi in [0.0, 50.0, 55.0] {
        let input = base(|d| d["ground"]["strata"][0]["friction_angle"] = json!(phi));
        expect_invalid(
            &input,
            "ground.strata[0].friction_angle",
            "debe estar entre 0 y 50 grados, sin incluirlos",
        );
    }
}

#[test]
fn rule_unit_weight_is_positive() {
    let input = base(|d| d["ground"]["strata"][1]["unit_weight"] = json!(0.0));
    expect_invalid(
        &input,
        "ground.strata[1].unit_weight",
        "debe ser mayor que 0",
    );
}

#[test]
fn rule_the_saturated_weight_is_required_where_the_water_table_crosses() {
    // The water table is at 5 m: the second stratum (from 4 m) crosses it inside the height.
    let input = base(|d| {
        d["ground"]["strata"][1]
            .as_object_mut()
            .unwrap()
            .remove("unit_weight_sat");
    });
    expect_invalid(
        &input,
        "ground.strata[1].unit_weight_sat",
        "falta: la napa cruza este estrato dentro de la altura excavada",
    );
    // The first stratum ends at 4 m, above the water table: it does not need it.
    let input = base(|d| {
        d["ground"]["strata"][0]
            .as_object_mut()
            .unwrap()
            .remove("unit_weight_sat");
    });
    assert_eq!(wall_type_of(&input), "anchored_wall");
    // Without water, nobody needs it.
    let input = base(|d| {
        d["ground"]["water"] = json!("none");
        d["ground"]["strata"][1]
            .as_object_mut()
            .unwrap()
            .remove("unit_weight_sat");
    });
    assert_eq!(wall_type_of(&input), "anchored_wall");
}

#[test]
fn rule_the_saturated_weight_exceeds_the_unit_weight_of_water() {
    let input = base(|d| d["ground"]["strata"][1]["unit_weight_sat"] = json!(9.81));
    expect_invalid(
        &input,
        "ground.strata[1].unit_weight_sat",
        "debe ser mayor que el peso unitario del agua",
    );
    // With a heavier water the same value is too light.
    let input = base(|d| {
        d["ground"]["water"]["unit_weight"] = json!(21.0);
    });
    expect_invalid(
        &input,
        "ground.strata[0].unit_weight_sat",
        "debe ser mayor que el peso unitario del agua",
    );
}

#[test]
fn rule_the_water_table_depth_is_not_negative() {
    let input = base(|d| d["ground"]["water"]["table_depth"] = json!(-1.0));
    expect_invalid(
        &input,
        "ground.water.table_depth",
        "debe ser mayor o igual que 0",
    );
}

#[test]
fn rule_the_unit_weight_of_water_is_positive() {
    let input = base(|d| d["ground"]["water"]["unit_weight"] = json!(0.0));
    expect_invalid(&input, "ground.water.unit_weight", "debe ser mayor que 0");
}

#[test]
fn rule_the_excavation_depth_is_between_the_water_table_and_the_height() {
    for value in [4.0, 10.5] {
        let input = base(|d| d["ground"]["water"]["excavation_depth"] = json!(value));
        expect_invalid(
            &input,
            "ground.water.excavation_depth",
            "debe estar entre table_depth y height",
        );
    }
    // The ends are inside.
    for value in [5.0, 10.0] {
        let input = base(|d| d["ground"]["water"]["excavation_depth"] = json!(value));
        assert_eq!(wall_type_of(&input), "anchored_wall");
    }
}

#[test]
fn rule_the_surcharge_pressure_is_not_negative() {
    let input = base(|d| d["ground"]["surcharge"]["pressure"] = json!(-1.0));
    expect_invalid(
        &input,
        "ground.surcharge.pressure",
        "debe ser mayor o igual que 0",
    );
}

#[test]
fn rule_the_surcharge_coefficient_is_required_with_pressure() {
    let input = base(|d| {
        d["ground"]["surcharge"]
            .as_object_mut()
            .unwrap()
            .remove("coefficient");
    });
    expect_invalid(
        &input,
        "ground.surcharge.coefficient",
        "es obligatorio con pressure > 0: \"ka\", \"k0\" o un número ≥ 0",
    );
}

#[test]
fn rule_the_surcharge_coefficient_is_ka_k0_or_a_non_negative_number() {
    let input = base(|d| d["ground"]["surcharge"]["coefficient"] = json!(-0.1));
    expect_invalid(
        &input,
        "ground.surcharge.coefficient",
        "debe ser mayor o igual que 0",
    );
    let input = base(|d| d["ground"]["surcharge"]["coefficient"] = json!("kp"));
    expect_schema(&input, "ground");
}

#[test]
fn rule_there_is_at_least_one_row() {
    let input = base(|d| d["anchors"]["rows"] = json!([]));
    expect_invalid(&input, "anchors.rows", "debe tener al menos una fila");
}

#[test]
fn rule_a_row_depth_is_positive_and_above_the_height() {
    let input = base(|d| d["anchors"]["rows"][0]["depth"] = json!(0.0));
    expect_invalid(&input, "anchors.rows[0].depth", "debe ser mayor que 0");
    let input = base(|d| d["anchors"]["rows"][2]["depth"] = json!(10.0));
    expect_invalid(
        &input,
        "anchors.rows[2].depth",
        "debe ser menor que wall.height",
    );
}

#[test]
fn rule_rows_go_in_increasing_order() {
    let input = base(|d| d["anchors"]["rows"][1]["depth"] = json!(2.0));
    expect_invalid(
        &input,
        "anchors.rows[1].depth",
        "deben ir en orden creciente",
    );
}

#[test]
fn rule_inclination_and_spacing_come_from_the_row_or_the_common_value() {
    let input = base(|d| {
        d["anchors"].as_object_mut().unwrap().remove("inclination");
    });
    expect_invalid(
        &input,
        "anchors.rows[0].inclination",
        "falta: ni la fila ni anchors lo indican",
    );
    let input = base(|d| {
        d["anchors"].as_object_mut().unwrap().remove("spacing");
    });
    expect_invalid(
        &input,
        "anchors.rows[0].spacing",
        "falta: ni la fila ni anchors lo indican",
    );
    // Every row with its own value does not need the common one.
    let input = base(|d| {
        d["anchors"].as_object_mut().unwrap().remove("inclination");
        d["anchors"].as_object_mut().unwrap().remove("spacing");
        for row in d["anchors"]["rows"].as_array_mut().unwrap() {
            row["inclination"] = json!(10.0);
            row["spacing"] = json!(2.0);
        }
    });
    assert_eq!(wall_type_of(&input), "anchored_wall");
}

#[test]
fn rule_inclination_is_between_0_and_45_and_spacing_is_positive() {
    let input = base(|d| d["anchors"]["inclination"] = json!(50.0));
    expect_invalid(
        &input,
        "anchors.inclination",
        "debe estar entre 0 y 45 grados",
    );
    let input = base(|d| d["anchors"]["rows"][1]["inclination"] = json!(-1.0));
    expect_invalid(
        &input,
        "anchors.rows[1].inclination",
        "debe estar entre 0 y 45 grados",
    );
    let input = base(|d| d["anchors"]["rows"][1]["spacing"] = json!(0.0));
    expect_invalid(&input, "anchors.rows[1].spacing", "debe ser mayor que 0");
}

#[test]
fn rule_profile_spacing_goes_with_secant_pile() {
    let input = base(|d| {
        d["wall"].as_object_mut().unwrap().remove("profile_spacing");
    });
    expect_invalid(
        &input,
        "wall.profile_spacing",
        "es obligatorio con secant_pile",
    );
    for construction in ["diaphragm", "sheet_pile"] {
        let input = base(|d| {
            d["wall"]["construction"] = json!(construction);
            d.as_object_mut().unwrap().remove("structure");
        });
        expect_invalid(
            &input,
            "wall.profile_spacing",
            "solo se usa con secant_pile",
        );
    }
    let input = base(|d| d["wall"]["profile_spacing"] = json!(0.0));
    expect_invalid(&input, "wall.profile_spacing", "debe ser mayor que 0");
}

#[test]
fn rule_the_embedment_method_is_none() {
    for method in ["free_earth", "rock_socket", "otro"] {
        let input = base(|d| d["wall"]["embedment"]["method"] = json!(method));
        expect_invalid(
            &input,
            "wall.embedment.method",
            "la 0.3 admite \"none\" y \"given\" (el empotramiento no se verifica)",
        );
    }
}

#[test]
fn rule_the_sweep_does_not_exist() {
    let input = base(|d| {
        d["optimization"] = json!({
            "spacing": {"from": 2.0, "to": 3.0, "step": 0.5},
            "inclination": {"from": 10.0, "to": 20.0, "step": 5.0}
        });
    });
    expect_invalid(&input, "optimization", "la 0.3 no tiene barrido");
}

// --- The rest of the fields that A reads for B and C ----------------------------------------------------------------

#[test]
fn the_tendon_follows_the_rules_of_0_1() {
    let input = base(|d| d["anchors"]["tendon"] = json!({"type": "strand"}));
    expect_invalid(
        &input,
        "anchors.tendon.strand_smts",
        "es obligatorio con type \"strand\"",
    );
    let input = base(|d| d["anchors"]["tendon"] = json!({"type": "bar", "strand_smts": 260.7}));
    expect_invalid(
        &input,
        "anchors.tendon.strand_smts",
        "no corresponde con type \"bar\"",
    );
}

#[test]
fn the_bond_follows_the_rules_of_0_1() {
    let input = base(|d| d["anchors"]["bond"]["ultimate_transfer"] = json!(0.0));
    expect_invalid(
        &input,
        "anchors.bond.ultimate_transfer",
        "debe ser mayor que 0",
    );
    let input = base(|d| d["anchors"]["bond"]["max_length"] = json!(4.0));
    expect_invalid(
        &input,
        "anchors.bond.max_length",
        "debe ser mayor o igual que min_length",
    );
    let input = base(|d| {
        d["anchors"]["bond"]["ultimate_transfer"] =
            json!({"table": "fhwa_table_6", "soil": "gravel", "density": "loose"});
    });
    expect_invalid(
        &input,
        "anchors.bond.ultimate_transfer",
        "combinación no válida de la tabla 6 de FHWA: soil \"gravel\" con density \"loose\"",
    );
    let input = base(|d| d["anchors"]["min_cover"] = json!(-1.0));
    expect_invalid(&input, "anchors.min_cover", "debe ser mayor o igual que 0");
}

#[test]
fn the_ultimate_transfer_is_required_unless_by_stratum() {
    let input = base(|d| {
        d["anchors"]["bond"]
            .as_object_mut()
            .unwrap()
            .remove("ultimate_transfer");
    });
    expect_invalid(
        &input,
        "anchors.bond.ultimate_transfer",
        "es obligatorio salvo con by_stratum: true",
    );
    let input = base(|d| d["anchors"]["bond"]["by_stratum"] = json!(true));
    expect_invalid(
        &input,
        "anchors.bond.ultimate_transfer",
        "no corresponde con by_stratum: true",
    );
}

#[test]
fn a_row_bond_follows_the_same_rules_as_the_common_one() {
    let input = base(|d| d["anchors"]["rows"][1]["bond"] = json!({"factor_of_safety": 0.0}));
    expect_invalid(
        &input,
        "anchors.rows[1].bond.factor_of_safety",
        "debe ser mayor que 0",
    );
    let input = base(|d| d["anchors"]["rows"][2]["bond"] = json!({"max_length": 3.0}));
    expect_invalid(
        &input,
        "anchors.rows[2].bond.max_length",
        "debe ser mayor o igual que min_length",
    );
    let input = base(|d| d["anchors"]["rows"][0]["unbonded"] = json!({"margin": -1.0}));
    expect_invalid(
        &input,
        "anchors.rows[0].unbonded.margin",
        "debe ser mayor que 0",
    );
}

#[test]
fn plane_phi_is_min_toe_or_an_angle() {
    for value in [json!("min"), json!("toe"), json!(28.0)] {
        let input = base(|d| d["anchors"]["plane_phi"] = value);
        assert_eq!(wall_type_of(&input), "anchored_wall");
    }
    let input = base(|d| d["anchors"]["plane_phi"] = json!(55.0));
    expect_invalid(
        &input,
        "anchors.plane_phi",
        "debe estar entre 0 y 50 grados, sin incluirlos",
    );
    let input = base(|d| d["anchors"]["plane_phi"] = json!("max"));
    expect_schema(&input, "anchors");
}

#[test]
fn the_structure_follows_the_rules_of_the_pile_of_0_1() {
    let input = base(|d| d["structure"]["steel_yield"] = json!(0.0));
    expect_invalid(&input, "structure.steel_yield", "debe ser mayor que 0");
    let input = base(|d| d["structure"]["allowable_ratio"] = json!(1.2));
    expect_invalid(
        &input,
        "structure.allowable_ratio",
        "debe ser mayor que 0 y como máximo 1",
    );
    let input = base(|d| {
        d["wall"]["construction"] = json!("sheet_pile");
        d["wall"].as_object_mut().unwrap().remove("profile_spacing");
    });
    expect_invalid(&input, "structure.catalog", "solo se usa con secant_pile");
}

// --- The schema of the sections -------------------------------------------------------------------------------------

#[test]
fn unknown_fields_and_arrays_in_place_of_objects_are_schema_errors() {
    for (path, mutate) in [
        (
            "wall",
            Box::new(|d: &mut Value| d["wall"]["extra"] = json!(1)) as Box<dyn FnOnce(&mut Value)>,
        ),
        ("ground", Box::new(|d| d["ground"]["extra"] = json!(1))),
        ("anchors", Box::new(|d| d["anchors"]["extra"] = json!(1))),
        (
            "structure",
            Box::new(|d| d["structure"]["extra"] = json!(1)),
        ),
        ("meta", Box::new(|d| d["meta"]["extra"] = json!(1))),
        ("", Box::new(|d| d["extra"] = json!(1))),
        ("ground", Box::new(|d| d["ground"] = json!([]))),
        (
            "ground",
            Box::new(|d| d["ground"]["strata"][0]["extra"] = json!(1)),
        ),
        (
            "anchors",
            Box::new(|d| d["anchors"]["rows"][0] = json!([2.0])),
        ),
    ] {
        expect_schema(&base(mutate), path);
    }
}

#[test]
fn a_water_with_flow_or_an_unknown_root_key_is_not_ignored() {
    let input = base(|d| d["ground"]["water"]["flow"] = json!({"gradient": 0.1}));
    expect_schema(&input, "ground");
    // MB3-D1: `basal` is a field of the 0.3 now (tests/mb3d_types.rs); any other root key is still an error.
    let input = base(|d| {
        d["fondo"] =
            json!({"method": "das_chang", "width": 10.0, "length": 20.0, "condition": "permanent"});
    });
    expect_schema(&input, "");
}

#[test]
fn a_missing_required_field_is_a_schema_error() {
    for (path, mutate) in [
        (
            "wall",
            Box::new(|d: &mut Value| {
                d["wall"].as_object_mut().unwrap().remove("height");
            }) as Box<dyn FnOnce(&mut Value)>,
        ),
        (
            "wall",
            Box::new(|d| {
                d["wall"].as_object_mut().unwrap().remove("construction");
            }),
        ),
        (
            "ground",
            Box::new(|d| {
                d["ground"].as_object_mut().unwrap().remove("water");
            }),
        ),
        (
            "ground",
            Box::new(|d| {
                d["ground"]["strata"][0]
                    .as_object_mut()
                    .unwrap()
                    .remove("friction_angle");
            }),
        ),
        (
            "anchors",
            Box::new(|d| {
                d["anchors"].as_object_mut().unwrap().remove("tendon");
            }),
        ),
        (
            "anchors",
            Box::new(|d| {
                d["anchors"]["bond"]
                    .as_object_mut()
                    .unwrap()
                    .remove("factor_of_safety");
            }),
        ),
        (
            "anchors",
            Box::new(|d| {
                d["anchors"].as_object_mut().unwrap().remove("min_cover");
            }),
        ),
    ] {
        expect_schema(&base(mutate), path);
    }
}
