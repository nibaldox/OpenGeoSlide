//! Assumptions and warnings of the report (contract MB §4, §5 and §6.2; MB-M6).
//!
//! The documents are the public ones: the published example of FHWA and the synthetic case S1. Each variant changes
//! one field of the document as a JSON value. Nothing of the private case is here.

use ogs_wall::catalog::{BUILTIN_W_SHAPES_SOURCE, TABLE6_SOURCE};
use ogs_wall::report::{
    self, Assumption, AssumptionKind, AssumptionValue, Gap, Report, Warning, WarningCode,
};
use ogs_wall::{Document, SoldierPileDocument};
use serde_json::{Value, json};

const S1: &str = include_str!("data/sintetico_s1.ogw.json");
const FHWA: &str = include_str!("data/fhwa_ejemplo_1.ogw.json");

/// The thirteen `id` of §4, in their order.
const IDS: [&str; 13] = [
    "apparent_pressure",
    "tributary_loads",
    "surcharge",
    "critical_plane",
    "unbonded_margin",
    "bond_transfer",
    "bond_factor_of_safety",
    "tendon_capacity",
    "allowable_bending",
    "profile_catalog",
    "embedment",
    "embedment_factor_of_safety",
    "objective",
];

/// Keys whose value may be `null` in the report (§4): the optional fields.
const OPTIONAL_KEYS: &[&str] = &[
    "profile",
    "profile_section_modulus",
    "profile_diagonal",
    "strands",
    "optimization",
    "optimum",
    "runner_up_gap",
    "comparison",
    "drilled_anchors",
    "drilled_piles",
    "drilled_total",
    "drilled_total_adopted",
    "objective",
    "design_objective",
];

// --- helpers ---------------------------------------------------------------------------------------------------------

/// A document text changed as a JSON value and written back as text.
fn edit(text: &str, mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(text).expect("el documento es JSON");
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

/// The validated document of a text.
fn wall_doc(text: &str) -> SoldierPileDocument {
    match ogs_wall::parse(text).expect("el documento es válido") {
        Document::SoldierPile(doc) => doc,
        other => panic!("se esperaba un muro berlinés, llegó {other:?}"),
    }
}

/// The report of a document text, built as `design_json` builds it.
fn report_of(text: &str) -> Report {
    let doc = ogs_wall::parse(text).expect("el documento es válido");
    match ogs_wall::design(&doc).expect("el diseño es válido") {
        ogs_wall::Output::SoldierPile(report) => report,
        other => panic!("se esperaba el informe de un muro berlinés, llegó {other:?}"),
    }
}

/// The warnings of a document text, with the report that the design gives.
fn warnings_of(text: &str) -> Vec<Warning> {
    let doc = wall_doc(text);
    let rep = report_of(text);
    report::warnings(&doc, &rep)
}

/// The warnings with this code, in order.
fn with_code(warnings: &[Warning], code: WarningCode) -> Vec<&Warning> {
    warnings.iter().filter(|w| w.code == code).collect()
}

/// The assumption with this `id`.
fn find<'a>(assumptions: &'a [Assumption], id: &str) -> &'a Assumption {
    assumptions
        .iter()
        .find(|a| a.id == id)
        .unwrap_or_else(|| panic!("falta la hipótesis «{id}»"))
}

/// The number of an assumption whose value is a number.
fn number_of(a: &Assumption) -> f64 {
    match &a.value {
        AssumptionValue::Number(v) => *v,
        other => panic!("{}: se esperaba un número, hay {other:?}", a.id),
    }
}

/// Every `null` must sit under an optional key. A non-finite number would serialize as `null`.
fn assert_nulls_only_where_optional(v: &Value, key: &str, path: &str) {
    match v {
        Value::Null => assert!(OPTIONAL_KEYS.contains(&key), "null inesperado en {path}"),
        Value::Array(items) => {
            for (i, item) in items.iter().enumerate() {
                assert_nulls_only_where_optional(item, key, &format!("{path}[{i}]"));
            }
        }
        Value::Object(map) => {
            for (k, child) in map {
                assert_nulls_only_where_optional(child, k, &format!("{path}.{k}"));
            }
        }
        _ => {}
    }
}

// --- assumptions -----------------------------------------------------------------------------------------------------

#[test]
fn fhwa_assumptions_have_the_thirteen_ids_in_order_and_a_source_each() {
    let assumptions = report::assumptions(&wall_doc(FHWA));
    let ids: Vec<&str> = assumptions.iter().map(|a| a.id.as_str()).collect();
    assert_eq!(ids, IDS, "los trece id de §4, en orden");
    for a in &assumptions {
        assert!(!a.source.trim().is_empty(), "{}: source vacío", a.id);
    }
    // The report carries the same list.
    assert_eq!(report_of(FHWA).assumptions, assumptions);
}

#[test]
fn s1_assumptions_have_the_same_thirteen_ids() {
    let assumptions = report::assumptions(&wall_doc(S1));
    let ids: Vec<&str> = assumptions.iter().map(|a| a.id.as_str()).collect();
    assert_eq!(ids, IDS);
    assert!(assumptions.iter().all(|a| !a.source.trim().is_empty()));
}

#[test]
fn assumption_values_are_the_ones_the_design_uses() {
    let fhwa = report::assumptions(&wall_doc(FHWA));
    // α = 45° + φ′₁/2 with φ′₁ = 33°.
    assert!((number_of(find(&fhwa, "critical_plane")) - 61.5).abs() < 1e-12);
    // χ = máx(1,5 m; H/5) with H = 10 m: automatic, so a method.
    let margin = find(&fhwa, "unbonded_margin");
    assert!((number_of(margin) - 2.0).abs() < 1e-12);
    assert_eq!(margin.kind, AssumptionKind::Method);
    assert_eq!(number_of(find(&fhwa, "surcharge")), 11.0);
    assert_eq!(find(&fhwa, "surcharge").kind, AssumptionKind::Given);
    assert_eq!(number_of(find(&fhwa, "tendon_capacity")), 0.6);
    assert_eq!(number_of(find(&fhwa, "bond_factor_of_safety")), 2.0);
    assert_eq!(
        find(&fhwa, "embedment").value,
        AssumptionValue::Text("broms_with_active".to_string())
    );
    assert_eq!(
        find(&fhwa, "objective").value,
        AssumptionValue::Text("minimum/ceil".to_string())
    );
    let catalog = find(&fhwa, "profile_catalog");
    assert_eq!(catalog.kind, AssumptionKind::Reference);
    assert_eq!(catalog.source, BUILTIN_W_SHAPES_SOURCE);
}

#[test]
fn bond_transfer_of_a_table_six_document_cites_the_table_soil_density_and_justification() {
    let text = edit(FHWA, |v| {
        v["anchors"]["bond"]["ultimate_transfer"] =
            json!({ "table": "fhwa_table_6", "soil": "sand", "density": "loose", "spt_n": 8 });
        v["anchors"]["bond"]["justification"] = json!("ensayo de arrancamiento en el sitio");
    });
    let assumptions = report::assumptions(&wall_doc(&text));
    let bond = find(&assumptions, "bond_transfer");
    assert_eq!(
        bond.value,
        AssumptionValue::Number(100.0),
        "arena suelta: 100 kN/m"
    );
    assert_eq!(bond.kind, AssumptionKind::Reference);
    assert!(
        bond.source.contains(TABLE6_SOURCE),
        "cita la tabla: {}",
        bond.source
    );
    assert!(
        bond.source.contains("\"sand\""),
        "cita el suelo: {}",
        bond.source
    );
    assert!(
        bond.source.contains("\"loose\""),
        "cita la densidad: {}",
        bond.source
    );
    assert!(
        bond.source.contains("ensayo de arrancamiento en el sitio"),
        "copia la justificación: {}",
        bond.source
    );
}

#[test]
fn numeric_bond_transfer_is_given_and_carries_the_justification() {
    let text = edit(FHWA, |v| {
        v["anchors"]["bond"]["justification"] = json!("prueba de carga del proyecto");
    });
    let assumptions = report::assumptions(&wall_doc(&text));
    let bond = find(&assumptions, "bond_transfer");
    assert_eq!(bond.value, AssumptionValue::Number(100.0));
    assert_eq!(bond.kind, AssumptionKind::Given);
    assert!(bond.source.contains("prueba de carga del proyecto"));
}

#[test]
fn the_kinds_and_values_follow_the_document_options() {
    // Meters for the margin: a number of the document, not a method.
    let margin = edit(FHWA, |v| v["anchors"]["unbonded"]["margin"] = json!(2.5));
    let a = report::assumptions(&wall_doc(&margin));
    let chi = find(&a, "unbonded_margin");
    assert_eq!(number_of(chi), 2.5);
    assert_eq!(chi.kind, AssumptionKind::Given);

    // A bar: no tendon capacity to compute.
    let bar = edit(FHWA, |v| v["anchors"]["tendon"] = json!({ "type": "bar" }));
    let a = report::assumptions(&wall_doc(&bar));
    assert_eq!(
        find(&a, "tendon_capacity").value,
        AssumptionValue::Text("no aplica: barra".to_string())
    );

    // A catalog of the document, the other objective and Broms without the active pressure.
    let own = edit(FHWA, |v| {
        v["pile"]["catalog"] = json!([{ "id": "PERFIL-A", "section_modulus": 100.0, "depth": 300.0, "flange_width": 150.0 }]);
        v["pile"]["embedment"]["active_pressure"] = json!(false);
        v["optimization"]["objective"] = json!({ "embedment": "adopted", "count": "linear" });
    });
    let a = report::assumptions(&wall_doc(&own));
    let catalog = find(&a, "profile_catalog");
    assert_eq!(
        catalog.value,
        AssumptionValue::Text("catálogo del documento".to_string())
    );
    assert_eq!(catalog.source, "catálogo del documento");
    assert_eq!(
        find(&a, "embedment").value,
        AssumptionValue::Text("broms_without_active".to_string())
    );
    assert_eq!(
        find(&a, "objective").value,
        AssumptionValue::Text("adopted/linear".to_string())
    );
}

// --- warnings --------------------------------------------------------------------------------------------------------

#[test]
fn structural_checks_not_covered_is_always_the_first_warning() {
    for text in [FHWA, S1] {
        let warnings = warnings_of(text);
        assert_eq!(warnings[0].code, WarningCode::StructuralChecksNotCovered);
        assert_eq!(warnings[0].path, "", "el aviso de alcance es del documento");
        assert_eq!(
            with_code(&warnings, WarningCode::StructuralChecksNotCovered).len(),
            1
        );
    }
    // Also without optimization.
    let no_sweep = edit(S1, |v| {
        v.as_object_mut().expect("objeto").remove("optimization");
    });
    let warnings = warnings_of(&no_sweep);
    assert_eq!(warnings.len(), 1, "sin barrido, solo el aviso de alcance");
    assert_eq!(warnings[0].code, WarningCode::StructuralChecksNotCovered);
}

#[test]
fn s1_has_no_near_tie() {
    let warnings = warnings_of(S1);
    assert!(with_code(&warnings, WarningCode::OptimumNearTie).is_empty());
}

#[test]
fn a_relative_gap_of_0_2_percent_gives_optimum_near_tie() {
    let mut rep = report_of(S1);
    let opt = rep.optimization.as_mut().expect("S1 tiene barrido");
    opt.runner_up_gap = Some(Gap {
        absolute: 0.0,
        relative: 0.002,
    });
    let doc = wall_doc(S1);
    let warnings = report::warnings(&doc, &rep);
    let ties = with_code(&warnings, WarningCode::OptimumNearTie);
    assert_eq!(ties.len(), 1, "un aviso de empate");
    assert_eq!(ties[0].path, "optimization");
    assert!(
        ties[0].message.contains("0,20 %"),
        "la cifra en español: {}",
        ties[0].message
    );
}

#[test]
fn a_gap_of_half_a_percent_or_more_gives_no_near_tie() {
    let mut rep = report_of(S1);
    let opt = rep.optimization.as_mut().expect("S1 tiene barrido");
    opt.runner_up_gap = Some(Gap {
        absolute: 0.0,
        relative: 0.005,
    });
    let warnings = report::warnings(&wall_doc(S1), &rep);
    assert!(
        with_code(&warnings, WarningCode::OptimumNearTie).is_empty(),
        "0,5 % no es menos de 0,5 %"
    );
}

#[test]
fn inclination_below_10_is_reported_once_per_field_that_causes_it() {
    // The document's inclination.
    let doc_theta = edit(S1, |v| v["anchors"]["inclination"] = json!(5.0));
    let warnings = warnings_of(&doc_theta);
    let found = with_code(&warnings, WarningCode::InclinationBelow10);
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].path, "anchors.inclination");

    // The lowest of the grid: from 5 with the document at 15.
    let grid_from = edit(S1, |v| {
        v["optimization"]["inclination"]["from"] = json!(5.0)
    });
    let warnings = warnings_of(&grid_from);
    let found = with_code(&warnings, WarningCode::InclinationBelow10);
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].path, "optimization.inclination.from");

    // Both fields: one warning for each.
    let both = edit(S1, |v| {
        v["anchors"]["inclination"] = json!(5.0);
        v["optimization"]["inclination"]["from"] = json!(5.0);
    });
    let warnings = warnings_of(&both);
    assert_eq!(
        with_code(&warnings, WarningCode::InclinationBelow10).len(),
        2
    );

    // Ten degrees is not below ten.
    let ten = edit(S1, |v| v["anchors"]["inclination"] = json!(10.0));
    assert!(with_code(&warnings_of(&ten), WarningCode::InclinationBelow10).is_empty());
}

#[test]
fn bond_density_mismatch_when_the_spt_is_outside_the_row() {
    let outside = edit(FHWA, |v| {
        v["anchors"]["bond"]["ultimate_transfer"] =
            json!({ "table": "fhwa_table_6", "soil": "sand", "density": "loose", "spt_n": 25 });
    });
    let warnings = warnings_of(&outside);
    let found = with_code(&warnings, WarningCode::BondDensityMismatch);
    assert_eq!(found.len(), 1, "arena suelta (N 4 a 10) con N 25");
    assert_eq!(found[0].path, "anchors.bond.ultimate_transfer.spt_n");

    let inside = edit(FHWA, |v| {
        v["anchors"]["bond"]["ultimate_transfer"] =
            json!({ "table": "fhwa_table_6", "soil": "sand", "density": "loose", "spt_n": 8 });
    });
    assert!(with_code(&warnings_of(&inside), WarningCode::BondDensityMismatch).is_empty());
}

#[test]
fn embedment_governed_by_step_when_the_adopted_embedment_is_half_a_step_above() {
    // S1 with a step of one metre: D_mín (1,4967 m with its surcharge) is adopted as 2,0 m, more than the half step above.
    let one_metre = edit(S1, |v| v["pile"]["embedment"]["length_step"] = json!(1.0));
    let rep = report_of(&one_metre);
    // D_mín of S1 with its surcharge (MB-E16 point 4), read from the fixture.
    let d_min = rep.design.embedment_min;
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("data/oraculo_mb.json")).expect("el fixture es JSON");
    let expected = fixture["sintetico_s1"]["inicial"]["D_min"]
        .as_f64()
        .expect("D_min del fixture");
    assert!(
        (d_min - expected).abs() <= 1e-9 * expected,
        "D_mín de S1: {d_min} frente al fixture {expected}"
    );
    assert_eq!(rep.design.embedment_adopted, 2.0);
    let warnings = warnings_of(&one_metre);
    let found = with_code(&warnings, WarningCode::EmbedmentGovernedByStep);
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].path, "pile.embedment.length_step");

    // With a step of half a metre the adopted embedment is 1,5 m: 0,025 m above, no warning.
    let half_metre = edit(S1, |v| v["pile"]["embedment"]["length_step"] = json!(0.5));
    assert!(
        with_code(
            &warnings_of(&half_metre),
            WarningCode::EmbedmentGovernedByStep
        )
        .is_empty()
    );
}

// --- the JSON --------------------------------------------------------------------------------------------------------

#[test]
fn two_runs_give_the_same_string_and_the_nulls_are_only_optional_ones() {
    for text in [FHWA, S1] {
        let first = ogs_wall::design_json(text).expect("el documento es válido");
        let second = ogs_wall::design_json(text).expect("el documento es válido");
        assert_eq!(first, second, "dos corridas dan la misma cadena");

        let value: Value = serde_json::from_str(&first).expect("el informe es JSON");
        assert_nulls_only_where_optional(&value, "", "");
        assert!(
            !first.contains("NaN") && !first.contains("Infinity"),
            "ningún número no finito"
        );
        assert_eq!(value["assumptions"].as_array().expect("arreglo").len(), 13);
        assert_eq!(
            value["warnings"][0]["code"],
            "structural_checks_not_covered"
        );
    }
}
