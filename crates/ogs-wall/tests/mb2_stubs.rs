//! Outlines of Part 2 (contract MB P2-0, P2.2, P2.6, P2.8 and amendment MB-E5): the frozen signatures, the types
//! and their JSON names, the re-export of the Rankine coefficient, and the limit of the product of the grids.
//!
//! Nothing here calls a function that is still `todo!`: the calculations belong to E1, E2, V1, V2 and S1.

use std::collections::BTreeSet;

use ogs_wall::earth;
use ogs_wall::error::WallError;
use ogs_wall::parse;
use ogs_wall::pressure;
use ogs_wall::retaining::{self, Case, CaseId, Geometry, Options, Soil};
use ogs_wall::seismic::{self, SeismicMethod, SeismicRow, SeismicStatus, SeismicTable};
use ogs_wall::sheet_pile::{self, Residuals, SheetPileInput, SheetPileResult};
use serde_json::{Value, json};

const S1: &str = include_str!("data/sintetico_s1.ogw.json");

/// The names of the keys of a JSON object, in order.
fn keys(value: &Value) -> Vec<String> {
    let object = value.as_object().expect("un objeto JSON");
    let names: BTreeSet<String> = object.keys().cloned().collect();
    names.into_iter().collect()
}

/// The names of §P2.6 in alphabetical order, to compare with `keys`.
fn sorted(names: &[&str]) -> Vec<String> {
    let set: BTreeSet<String> = names.iter().map(|n| n.to_string()).collect();
    set.into_iter().collect()
}

fn hand_made_case(id: CaseId, wedge_angle: Option<f64>) -> Case {
    Case {
        id,
        active_h: 1.0,
        active_v: 0.0,
        surcharge_h: 0.0,
        surcharge_v: 0.0,
        passive_h: 2.0,
        passive_v: 0.0,
        normal: 3.0,
        fs_sliding: Some(2.5),
        fs_sliding_without_passive: 1.5,
        resisting_moment: 10.0,
        overturning_moment: 4.0,
        fs_overturning: 2.5,
        wedge_angle,
    }
}

#[test]
fn frozen_signatures_compile_as_written_in_the_contract() {
    // Each annotation is the signature of P2.2, P2.8 or the amendment; a change breaks the build here.
    type Weights = fn(&Geometry, &Soil) -> Vec<(&'static str, f64, f64)>;
    type Wedge = fn(f64, f64, f64, f64, f64, f64) -> (f64, f64, f64);
    let _: fn(f64) -> f64 = earth::rankine_ka;
    let _: fn(f64) -> f64 = earth::rankine_kp;
    let _: fn(f64, f64) -> f64 = earth::coulomb_ka;
    let _: fn(f64, f64) -> f64 = earth::coulomb_kp;
    let _: fn(f64, f64, f64, f64) -> Option<f64> = earth::mononobe_okabe_kae;
    let _: fn(f64) -> f64 = earth::seed_whitman_delta_kae;
    let _: fn(f64, f64, f64, f64, &[f64], f64) -> SeismicTable = seismic::sweep;
    let _: Weights = retaining::weights;
    let _: fn(&Geometry, &Soil, &Soil, &Options) -> [Case; 3] = retaining::cases;
    let _: Wedge = retaining::passive_wedge;
    let _: fn(&SheetPileInput) -> SheetPileResult = sheet_pile::solve;
}

#[test]
fn rankine_in_earth_is_the_one_of_pressure() {
    for phi in [20.0, 30.0, 35.5, 45.0] {
        let ka = (earth::rankine_ka(phi) - pressure::rankine_ka(phi)).abs();
        let kp = (earth::rankine_kp(phi) - pressure::rankine_kp(phi)).abs();
        assert!(ka <= 1e-15, "K_A a {phi}°: diferencia {ka}");
        assert!(kp <= 1e-15, "K_P a {phi}°: diferencia {kp}");
    }
}

#[test]
fn case_serializes_with_the_names_of_p2_6() {
    let case = hand_made_case(CaseId::Rankine, None);
    let value = serde_json::to_value(case).expect("un Case se serializa");
    assert_eq!(
        keys(&value),
        sorted(&[
            "id",
            "active_h",
            "active_v",
            "surcharge_h",
            "surcharge_v",
            "passive_h",
            "passive_v",
            "normal",
            "fs_sliding",
            "fs_sliding_without_passive",
            "resisting_moment",
            "overturning_moment",
            "fs_overturning",
            "wedge_angle",
        ])
    );
    assert_eq!(value["fs_sliding"], json!(2.5));
    assert_eq!(value["wedge_angle"], Value::Null);
    assert_eq!(value["id"], json!("rankine"));
}

#[test]
fn case_ids_serialize_to_the_three_texts_of_the_report() {
    let texts: Vec<Value> = [
        CaseId::Rankine,
        CaseId::CoulombCorrespondingStates,
        CaseId::CoulombWedgeWithoutAdhesion,
    ]
    .into_iter()
    .map(|id| serde_json::to_value(id).expect("un CaseId se serializa"))
    .collect();
    assert_eq!(
        texts,
        vec![
            json!("rankine"),
            json!("coulomb_corresponding_states"),
            json!("coulomb_wedge_without_adhesion"),
        ]
    );
}

#[test]
fn wedge_angle_is_a_number_in_the_wedge_case() {
    let case = hand_made_case(CaseId::CoulombWedgeWithoutAdhesion, Some(31.5));
    let value = serde_json::to_value(case).expect("un Case se serializa");
    assert_eq!(value["wedge_angle"], json!(31.5));
}

#[test]
fn seismic_table_and_rows_serialize_with_the_names_of_p2_6() {
    let row = SeismicRow {
        kh: 0.2,
        psi: None,
        kae: None,
        pae: None,
        delta_pae: None,
        delta_pae_horizontal: None,
        delta_pae_seed_whitman: 3.0,
        resultant_height: None,
        overturning_moment: None,
        status: SeismicStatus::NoSolution,
    };
    let table = SeismicTable {
        height: 6.0,
        delta: 20.0,
        kv: 0.0,
        static_thrust: 50.0,
        kh_limit: 0.36,
        rows: vec![row],
        methods: vec![SeismicMethod::MononobeOkabe, SeismicMethod::SeedWhitman],
    };
    let value = serde_json::to_value(&table).expect("un SeismicTable se serializa");
    assert_eq!(
        keys(&value),
        sorted(&[
            "height",
            "delta",
            "kv",
            "static_thrust",
            "kh_limit",
            "rows",
            "methods",
        ])
    );
    let row_value = &value["rows"][0];
    assert_eq!(
        keys(row_value),
        sorted(&[
            "kh",
            "psi",
            "kae",
            "pae",
            "delta_pae",
            "delta_pae_horizontal",
            "delta_pae_seed_whitman",
            "resultant_height",
            "overturning_moment",
            "status",
        ])
    );
    // Without solution the Mononobe-Okabe fields are null and the Seed and Whitman field is still there.
    assert_eq!(row_value["psi"], Value::Null);
    assert_eq!(row_value["delta_pae_seed_whitman"], json!(3.0));
    assert_eq!(row_value["status"], json!("no_solution"));
    assert_eq!(value["methods"], json!(["mononobe_okabe", "seed_whitman"]));
}

#[test]
fn seismic_status_has_the_two_texts_of_the_contract() {
    assert_eq!(
        serde_json::to_value(SeismicStatus::Ok).unwrap(),
        json!("ok")
    );
    assert_eq!(
        serde_json::to_value(SeismicStatus::NoSolution).unwrap(),
        json!("no_solution")
    );
}

#[test]
fn sheet_pile_result_serializes_with_the_names_of_p2_6() {
    let result = SheetPileResult {
        ka: 0.333,
        kp_design: 3.0,
        gamma_submerged: 9.0,
        l1: 2.0,
        l2: 1.0,
        sigma1: 6.0,
        sigma2: 9.0,
        l3: 0.5,
        p: 40.0,
        zbar: 1.2,
        sigma5: 20.0,
        a1: 1.0,
        a2: 2.0,
        a3: 3.0,
        a4: 4.0,
        l4: 2.5,
        embedment: 3.0,
        sigma3: 5.0,
        sigma4: 6.0,
        l5: 0.8,
        z_prime: 1.1,
        max_moment: 90.0,
        max_moment_depth: 4.2,
        diagram: [[0.0, 0.0]; 6],
        residuals: Residuals {
            force: 0.0,
            moment_at_toe: 0.0,
            shear_at_max_moment: 0.0,
            max_moment_integrated: 0.0,
        },
    };
    let value = serde_json::to_value(&result).expect("un SheetPileResult se serializa");
    assert_eq!(
        keys(&value),
        sorted(&[
            "ka",
            "kp_design",
            "gamma_submerged",
            "l1",
            "l2",
            "sigma1",
            "sigma2",
            "l3",
            "p",
            "zbar",
            "sigma5",
            "a1",
            "a2",
            "a3",
            "a4",
            "l4",
            "embedment",
            "sigma3",
            "sigma4",
            "l5",
            "z_prime",
            "max_moment",
            "max_moment_depth",
            "diagram",
            "residuals",
        ])
    );
    assert_eq!(value["diagram"].as_array().map(Vec::len), Some(6));
    assert_eq!(value["diagram"][5], json!([0.0, 0.0]));
    assert_eq!(
        keys(&value["residuals"]),
        sorted(&[
            "force",
            "moment_at_toe",
            "shear_at_max_moment",
            "max_moment_integrated"
        ])
    );
}

/// The S1 document with its optimization grids replaced by the given `(from, to, step)` triples.
fn s1_with_grids(spacing: (f64, f64, f64), inclination: (f64, f64, f64)) -> String {
    let mut doc: Value = serde_json::from_str(S1).expect("el S1 es JSON");
    doc["optimization"]["spacing"] =
        json!({ "from": spacing.0, "to": spacing.1, "step": spacing.2 });
    doc["optimization"]["inclination"] =
        json!({ "from": inclination.0, "to": inclination.1, "step": inclination.2 });
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

fn optimization_error(input: &str) -> (String, String) {
    match parse(input) {
        Err(WallError::InvalidDocument { path, message }) => (path, message),
        other => panic!("se esperaba InvalidDocument, llegó {other:?}"),
    }
}

#[test]
fn grid_product_of_101_by_101_is_rejected_with_path_optimization() {
    // 101 values per axis: each grid passes its own limit, the product (10 201) does not.
    let input = s1_with_grids((1.0, 2.0, 0.01), (10.0, 20.0, 0.1));
    let (path, message) = optimization_error(&input);
    assert_eq!(path, "optimization");
    assert_eq!(message, "la grilla tiene más de 10000 alternativas");
}

#[test]
fn grid_product_of_100_by_100_is_accepted() {
    // 10 000 alternatives is the limit itself.
    let input = s1_with_grids((1.0, 1.99, 0.01), (10.0, 19.9, 0.1));
    assert!(parse(&input).is_ok(), "10 000 alternativas se aceptan");
}

#[test]
fn sintetico_s1_is_not_rejected_by_the_product_rule() {
    assert!(parse(S1).is_ok(), "el S1 de la Parte 1 sigue válido");
}
