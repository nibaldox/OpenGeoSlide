//! Alternatives, sweep, optimum, comparison and sensitivity (contract MB §2.4, §2.5, §4, §6.2 and MB-E6/MB-E7).
//!
//! The S1 cases read the fixture `oraculo_mb.json` and the document `sintetico_s1.ogw.json`. The FHWA values are the
//! published ones of §6.2 (O1), written here as literals with their tolerance. Nothing of the private case is here.

use ogs_wall::catalog;
use ogs_wall::pile;
use ogs_wall::report::{Alternative, Reason, UnbondedGoverns};
use serde_json::{Value, json};

const S1: &str = include_str!("data/sintetico_s1.ogw.json");
const FHWA: &str = include_str!("data/fhwa_ejemplo_1.ogw.json");
const FIXTURE: &str = include_str!("data/oraculo_mb.json");

/// Tolerance of the S1 regression (§6.2, O4).
const TOL: f64 = 1e-9;

/// Report field → oracle key of an alternative (§4, correspondence table).
const ALT_FIELDS: &[(&str, &str)] = &[
    ("spacing", "s"),
    ("inclination", "theta"),
    ("piles", "n_pilas"),
    ("anchors", "n_anclajes"),
    ("design_load", "DL"),
    ("vertical_load", "V"),
    ("margin", "chi"),
    ("crossing_length", "L_cruce"),
    ("unbonded_geometric", "Lf_geom"),
    ("unbonded_length", "Lf"),
    ("bond_required", "Lb_req"),
    ("bond_length", "Lb"),
    ("anchor_length", "L_total"),
    ("cover", "recubrimiento"),
    ("strands", "torones"),
    ("pile_reaction", "R_pila"),
    ("embedment_min", "D_min"),
    ("embedment_adopted", "D_adoptado"),
    ("embedment_fs", "FS_D_adoptado"),
    ("pile_moment", "M_pila"),
    ("section_modulus_required", "S_req_cm3"),
    ("profile", "perfil"),
    ("profile_section_modulus", "Sx_cm3"),
    ("feasible", "factible"),
    ("drilled_anchors", "perforacion_anclajes"),
    ("drilled_piles", "perforacion_pilas"),
    ("drilled_total", "total"),
    ("drilled_total_adopted", "total_D_adoptado"),
];

/// Oracle reason → report code (§4).
const REASON_CODES: &[(&str, &str)] = &[
    ("bulbo_mayor_que_maximo", "bond_exceeds_max"),
    ("recubrimiento_insuficiente", "cover_below_min"),
    ("sin_perfil", "no_profile"),
    ("espaciamiento_menor_que_3b", "spacing_below_3b"),
];

// --- helpers ---------------------------------------------------------------------------------------------------------

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("el fixture es JSON")
}

/// Node at `path`: object keys, or indices for arrays; `null` when a key is missing.
fn at<'a>(v: &'a Value, path: &[&str]) -> &'a Value {
    path.iter()
        .fold(v, |node, key| match (node, key.parse::<usize>()) {
            (Value::Array(items), Ok(i)) => items.get(i).unwrap_or(&Value::Null),
            _ => &node[*key],
        })
}

/// Number at `path`; panics with the path when there is none.
fn num(v: &Value, path: &[&str]) -> f64 {
    at(v, path)
        .as_f64()
        .unwrap_or_else(|| panic!("se esperaba un número en {path:?}"))
}

/// `a` within relative `rel` of `b` (absolute when `b` is 0, with 1e-12).
fn close(a: f64, b: f64, rel: f64) -> bool {
    if b == 0.0 {
        a.abs() <= 1e-12
    } else {
        (a - b).abs() <= rel * b.abs()
    }
}

/// JSON equality with numbers within `rel`, element by element; `null` only against `null`.
fn same(actual: &Value, expected: &Value, rel: f64) -> bool {
    match (actual, expected) {
        (Value::Null, Value::Null) => true,
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(p, q)| same(p, q, rel))
        }
        (Value::Number(_), Value::Number(_)) => close(
            actual.as_f64().unwrap_or(f64::NAN),
            expected.as_f64().unwrap_or(f64::NAN),
            rel,
        ),
        _ => actual == expected,
    }
}

/// S1 (or any document text) changed as a JSON value and written back as text.
fn edit(text: &str, mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(text).expect("el documento es JSON");
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

/// The report of a document text, as a JSON value.
fn report(text: &str) -> Value {
    let out = ogs_wall::design_json(text).expect("el documento debe ser válido");
    serde_json::from_str(&out).expect("el informe es JSON")
}

fn alternatives(rep: &Value) -> &Vec<Value> {
    at(rep, &["optimization", "alternatives"])
        .as_array()
        .expect("optimization.alternatives es un arreglo")
}

/// The alternative of the report with this spacing and inclination.
fn find_alt(alts: &[Value], s: f64, theta: f64) -> &Value {
    alts.iter()
        .find(|a| {
            close(num(a, &["spacing"]), s, 1e-12) && close(num(a, &["inclination"]), theta, 1e-12)
        })
        .unwrap_or_else(|| panic!("no hay alternativa en s = {s}, θ = {theta}"))
}

/// Checks one report alternative against an oracle alternative (§4): every field, the reasons in order and the
/// objective (`total`, with the default objective).
fn assert_alt_matches_oracle(rep: &Value, oracle: &Value) {
    let at_label = format!("s = {}, θ = {}", oracle["s"], oracle["theta"]);
    for (report_key, oracle_key) in ALT_FIELDS {
        assert!(
            same(&rep[*report_key], &oracle[*oracle_key], TOL),
            "{report_key} (oráculo {oracle_key}) en {at_label}: {} frente a {}",
            rep[*report_key],
            oracle[*oracle_key]
        );
    }
    let reasons: Vec<Value> = oracle["razones"]
        .as_array()
        .expect("razones es un arreglo")
        .iter()
        .map(|code| {
            let code = code.as_str().expect("un código es texto");
            let (_, mapped) = REASON_CODES
                .iter()
                .find(|(from, _)| *from == code)
                .unwrap_or_else(|| panic!("código de oráculo desconocido: {code}"));
            json!(mapped)
        })
        .collect();
    assert_eq!(
        rep["reasons"],
        Value::Array(reasons),
        "reasons en {at_label}"
    );
    assert!(
        same(&rep["objective"], &oracle["total"], TOL),
        "objective en {at_label}"
    );
}

/// Relative distance of `actual` to a published `value` (§6.2).
fn within(actual: f64, value: f64, rel: f64) -> bool {
    (actual - value).abs() <= rel * value.abs()
}

// --- MB-E6: serialized codes and value types of the report -----------------------------------------------------------

#[test]
fn reason_codes_are_fixed_in_the_report() {
    let codes = [
        (Reason::BondExceedsMax, "bond_exceeds_max"),
        (Reason::CoverBelowMin, "cover_below_min"),
        (Reason::NoProfile, "no_profile"),
        (Reason::SpacingBelow3b, "spacing_below_3b"),
    ];
    for (reason, code) in codes {
        let text = serde_json::to_string(&reason).expect("un Reason siempre se serializa");
        assert_eq!(text, format!("\"{code}\""), "código de {reason:?}");
    }
}

#[test]
fn unbonded_governs_codes_are_fixed_in_the_report() {
    let codes = [
        (UnbondedGoverns::Cover, "cover"),
        (UnbondedGoverns::Minimum, "minimum"),
        (UnbondedGoverns::Geometry, "geometry"),
    ];
    for (governs, code) in codes {
        let text =
            serde_json::to_string(&governs).expect("un UnbondedGoverns siempre se serializa");
        assert_eq!(text, format!("\"{code}\""), "código de {governs:?}");
    }
}

#[test]
fn piles_and_anchors_are_real_counts() {
    // With `count: "linear"` they are L_muro/s and 2·L_muro/s, not integers (MB-E6): the field must be f64.
    let counts: fn(&Alternative) -> (f64, f64) = |alt| (alt.piles, alt.anchors);
    let _ = counts;
}

// --- S1: the 45 alternatives, optimum and comparison (O4) ------------------------------------------------------------

#[test]
fn s1_alternatives_match_fixture_field_by_field() {
    let root = fixture();
    let oracle = at(&root, &["sintetico_s1", "alternativas"])
        .as_array()
        .expect("alternativas");
    let rep = report(S1);
    let alts = alternatives(&rep);
    assert_eq!(oracle.len(), 45, "el fixture trae 45 alternativas");
    assert_eq!(alts.len(), 45, "el informe trae 45 alternativas");
    for row in oracle {
        let ours = find_alt(alts, num(row, &["s"]), num(row, &["theta"]));
        assert_alt_matches_oracle(ours, row);
    }
}

#[test]
fn s1_grid_has_45_unique_pairs_and_36_feasible() {
    let rep = report(S1);
    let alts = alternatives(&rep);
    let pairs: std::collections::BTreeSet<(u64, u64)> = alts
        .iter()
        .map(|a| {
            (
                num(a, &["spacing"]).to_bits(),
                num(a, &["inclination"]).to_bits(),
            )
        })
        .collect();
    assert_eq!(pairs.len(), 45, "pares (s, θ) únicos");
    let feasible = alts.iter().filter(|a| a["feasible"] == json!(true)).count();
    assert_eq!(feasible, 36, "alternativas viables");
    assert_eq!(
        rep["optimization"]["feasible"],
        json!(36),
        "optimization.feasible"
    );
    assert_eq!(
        fixture()["sintetico_s1"]["factibles"],
        json!(36),
        "el fixture también dice 36"
    );
}

#[test]
fn s1_optimum_is_3_4_m_and_15_degrees_with_the_published_objective() {
    let rep = report(S1);
    let opt = &rep["optimization"]["optimum"];
    assert!(
        close(num(opt, &["spacing"]), 3.4, 1e-12),
        "s del óptimo: {}",
        opt["spacing"]
    );
    assert!(
        close(num(opt, &["inclination"]), 15.0, 1e-12),
        "θ del óptimo: {}",
        opt["inclination"]
    );
    // The published objective is the fixture's (MB-E16 point 4 changed it: the surcharge enters the active variant).
    let objective = num(opt, &["objective"]);
    let fixture_opt = &fixture()["sintetico_s1"]["optimo"];
    assert!(
        close(objective, num(fixture_opt, &["total"]), TOL),
        "objetivo del óptimo frente al fixture: {objective}"
    );
    // The ranking starts with the optimum and is in increasing objective.
    let ranking = rep["optimization"]["ranking"].as_array().expect("ranking");
    assert_eq!(ranking.len(), 3, "tres mejores");
    assert_eq!(ranking[0]["spacing"], opt["spacing"]);
    assert_eq!(ranking[0]["inclination"], opt["inclination"]);
    let objectives: Vec<f64> = ranking.iter().map(|r| num(r, &["objective"])).collect();
    assert!(
        objectives.windows(2).all(|w| w[0] <= w[1]),
        "ranking en orden: {objectives:?}"
    );
}

#[test]
fn s1_gap_is_the_fixture_gap_and_there_is_no_near_tie() {
    let rep = report(S1);
    let opt = &rep["optimization"];
    let gap = &opt["runner_up_gap"];
    // Gap between the first and the second of the fixture, computed from its 36 viable objectives.
    let mut totals: Vec<f64> = fixture()["sintetico_s1"]["alternativas"]
        .as_array()
        .expect("alternativas")
        .iter()
        .filter(|a| a["factible"] == json!(true))
        .map(|a| num(a, &["total"]))
        .collect();
    totals.sort_by(f64::total_cmp);
    let relative = (totals[1] - totals[0]) / totals[0];
    assert!(
        close(num(gap, &["relative"]), relative, TOL),
        "relative frente al fixture"
    );
    assert!(
        num(gap, &["relative"]) >= 0.005,
        "brecha por debajo del 0,5 %: {}",
        gap["relative"]
    );
    assert!(
        close(num(gap, &["absolute"]), totals[1] - totals[0], TOL),
        "absolute"
    );
    assert_eq!(opt["near_tie"], json!([]), "sin empate cercano (MB-24)");
}

#[test]
fn s1_design_matches_fixture_inicial() {
    let rep = report(S1);
    let oracle = &fixture()["sintetico_s1"]["inicial"];
    assert_alt_matches_oracle(&rep["design"], oracle);
    assert!(
        close(num(&rep, &["design", "spacing"]), 2.4, 1e-12),
        "el diseño es 2,4 m"
    );
    assert!(
        close(num(&rep, &["design", "inclination"]), 15.0, 1e-12),
        "el diseño es 15°"
    );
}

#[test]
fn s1_embedment_without_active_and_sensitivity_match_fixture() {
    let rep = report(S1);
    let root = fixture();
    let broms_clase = &root["sintetico_s1"]["inicial_broms_clase"];
    let sin_redondeo = &root["sintetico_s1"]["inicial_bulbo_sin_redondeo"];
    assert!(
        close(
            num(&rep, &["design", "embedment_min_without_active"]),
            num(broms_clase, &["D_min"]),
            TOL
        ),
        "embedment_min_without_active frente a inicial_broms_clase.D_min"
    );
    assert!(
        close(
            num(&rep, &["optimization", "sensitivity", "design_objective"]),
            num(sin_redondeo, &["total"]),
            TOL
        ),
        "sensitivity.design_objective frente a inicial_bulbo_sin_redondeo.total"
    );
    assert_eq!(
        rep["optimization"]["sensitivity"]["rule"],
        json!("bond_unrounded")
    );
}

#[test]
fn s1_comparison_is_design_minus_optimum_over_design() {
    let rep = report(S1);
    let root = fixture();
    let design = num(&root, &["sintetico_s1", "inicial", "total"]);
    let optimum = num(&root, &["sintetico_s1", "optimo", "total"]);
    let cmp = &rep["optimization"]["comparison"];
    assert!(
        close(num(cmp, &["savings"]), design - optimum, TOL),
        "savings"
    );
    assert!(
        close(
            num(cmp, &["savings_ratio"]),
            (design - optimum) / design,
            TOL
        ),
        "savings_ratio"
    );
}

#[test]
fn s1_sensitivity_rounding_is_not_a_saving_and_flags_optimum_changes() {
    let rep = report(S1);
    let sens = &rep["optimization"]["sensitivity"];
    let design_rounded = num(&rep, &["design", "objective"]);
    let design_unrounded = num(sens, &["design_objective"]);
    // Rounding the bond up only adds length: the unrounded objective is never higher.
    assert!(
        design_unrounded <= design_rounded + TOL,
        "{design_unrounded} > {design_rounded}"
    );
    let sens_ranking = sens["ranking"]
        .as_array()
        .expect("ranking de la sensibilidad");
    assert!(sens_ranking.len() <= 3, "como máximo tres");
    let optimum = &rep["optimization"]["optimum"];
    let same_place = sens_ranking.first().is_some_and(|first| {
        first["spacing"] == optimum["spacing"] && first["inclination"] == optimum["inclination"]
    });
    assert_eq!(
        sens["optimum_changes"],
        json!(!same_place),
        "optimum_changes frente al óptimo sin redondeo"
    );
}

#[test]
fn s1_grid_values_include_the_extremes_and_have_no_duplicates() {
    let rep = report(S1);
    let grid = &rep["optimization"]["grid"];
    let spacing: Vec<f64> = grid["spacing"]
        .as_array()
        .expect("grid.spacing")
        .iter()
        .map(|v| v.as_f64().unwrap())
        .collect();
    let inclination: Vec<f64> = grid["inclination"]
        .as_array()
        .expect("grid.inclination")
        .iter()
        .map(|v| v.as_f64().unwrap())
        .collect();
    assert_eq!(spacing.len(), 9, "2,0 a 3,6 cada 0,2");
    assert_eq!(spacing[0], 2.0);
    assert_eq!(spacing[8], 3.6);
    assert_eq!(
        inclination,
        vec![10.0, 15.0, 20.0, 25.0, 30.0],
        "10° a 30° cada 5°"
    );
    assert_eq!(
        rep["optimization"]["objective"],
        json!({"embedment": "minimum", "count": "ceil"})
    );
}

#[test]
fn s1_equations_lists_are_the_contract_ones() {
    let rep = report(S1);
    let expected_design: Vec<String> = (9..=22).map(|n| format!("MB-{n}")).collect();
    assert_eq!(
        rep["design"]["equations"],
        json!(expected_design),
        "catorce ecuaciones de la alternativa"
    );
    assert_eq!(
        rep["optimization"]["equations"],
        json!(["MB-23", "MB-24", "MB-25"])
    );
    assert_eq!(
        rep["pressure"]["equations"],
        json!(["MB-1", "MB-2", "MB-3", "MB-4", "MB-5"])
    );
    assert_eq!(rep["loads"]["equations"], json!(["MB-6", "MB-7", "MB-8"]));
}

#[test]
fn document_without_optimization_has_no_sweep_and_the_same_design() {
    let without = edit(S1, |doc| {
        doc.as_object_mut().expect("objeto").remove("optimization");
    });
    let rep = report(&without);
    assert_eq!(
        rep["optimization"],
        Value::Null,
        "sin optimization no hay barrido"
    );
    assert_alt_matches_oracle(&rep["design"], &fixture()["sintetico_s1"]["inicial"]);
}

#[test]
fn no_viable_alternative_leaves_optimum_gap_comparison_empty() {
    // Bond from 0,5 m to 1 m: every anchor needs more than 1 m, so every alternative is infeasible (MB-14).
    let text = edit(S1, |doc| {
        doc["anchors"]["bond"]["min_length"] = json!(0.5);
        doc["anchors"]["bond"]["max_length"] = json!(1.0);
    });
    let rep = report(&text);
    let opt = &rep["optimization"];
    assert_eq!(opt["feasible"], json!(0));
    assert_eq!(opt["optimum"], Value::Null);
    assert_eq!(opt["ranking"], json!([]));
    assert_eq!(opt["runner_up_gap"], Value::Null);
    assert_eq!(opt["near_tie"], json!([]));
    assert_eq!(opt["comparison"], Value::Null);
    assert_eq!(rep["design"]["objective"], Value::Null);
    assert_eq!(rep["design"]["reasons"], json!(["bond_exceeds_max"]));
}

// --- Near tie (MB-24) -----------------------------------------------------------------------------------------------

#[test]
fn near_tie_lists_the_viable_alternatives_within_half_percent_of_the_optimum() {
    // S1 with the single spacing 3,2 m and θ of 10°, 15° and 20°: 20° and 15° are 0,045 % apart (the fixture has
    // both), and 10° is 11 % above the optimum. MB-24 lists the two of the band, the optimum first, and not the third.
    let text = edit(S1, |doc| {
        doc["optimization"]["spacing"] = json!({"from": 3.2, "to": 3.2, "step": 0.2});
        doc["optimization"]["inclination"] = json!({"from": 10.0, "to": 20.0, "step": 5.0});
    });
    let rep = report(&text);
    let opt = &rep["optimization"];
    let gap = num(opt, &["runner_up_gap", "relative"]);
    assert!(gap < 0.005, "brecha {gap}: debe ser menor que 0,5 %");
    assert_eq!(
        opt["ranking"].as_array().map(Vec::len),
        Some(3),
        "tres en el ranking"
    );
    let near = opt["near_tie"].as_array().expect("near_tie");
    assert_eq!(
        near.len(),
        2,
        "dos alternativas dentro de 1,005 · obj₁: {near:?}"
    );
    assert!(
        close(num(&near[0], &["inclination"]), 20.0, 1e-12),
        "el óptimo (20°) va primero"
    );
    assert!(
        close(num(&near[1], &["inclination"]), 15.0, 1e-12),
        "la segunda (15°) sigue"
    );
    let fixture_rows = fixture()["sintetico_s1"]["alternativas"].clone();
    for (ours, (s, theta)) in near.iter().zip([(3.2, 20.0), (3.2, 15.0)]) {
        let row = fixture_rows
            .as_array()
            .expect("alternativas")
            .iter()
            .find(|r| close(num(r, &["s"]), s, 1e-12) && close(num(r, &["theta"]), theta, 1e-12))
            .expect("la alternativa está en el fixture");
        assert!(
            close(num(ours, &["objective"]), num(row, &["total"]), TOL),
            "objetivo de s = {s}, θ = {theta}"
        );
    }
    let obj1 = num(opt, &["optimum", "objective"]);
    let band = alternatives(&rep)
        .iter()
        .filter(|a| a["feasible"] == json!(true) && num(a, &["objective"]) <= obj1 * 1.005)
        .count();
    assert_eq!(
        near.len(),
        band,
        "todas las viables dentro de 1,005 · obj₁, y solo esas"
    );
}

// --- FHWA-IF-99-015 example 1 (O1, published values of §6.2) --------------------------------------------------------

#[test]
fn fhwa_pressures_and_loads_match_published_values() {
    let rep = report(FHWA);
    assert!(
        within(num(&rep, &["pressure", "pe"]), 43.6, 0.005),
        "p_e: {}",
        rep["pressure"]["pe"]
    );
    assert!(
        within(num(&rep, &["pressure", "ps"]), 3.2, 0.03),
        "p_s: {}",
        rep["pressure"]["ps"]
    );
    assert!(
        within(num(&rep, &["loads", "th", "0"]), 168.0, 0.005),
        "T_H1: {}",
        rep["loads"]["th"]
    );
    assert!(
        within(num(&rep, &["loads", "th", "1"]), 172.0, 0.005),
        "T_H2: {}",
        rep["loads"]["th"]
    );
    assert!(
        within(num(&rep, &["loads", "reaction"]), 37.0, 0.02),
        "R: {}",
        rep["loads"]["reaction"]
    );
    assert!(
        within(num(&rep, &["loads", "m1"]), 76.0, 0.01),
        "M1: {}",
        rep["loads"]["m1"]
    );
    assert!(
        within(num(&rep, &["loads", "m23"]), 66.0, 0.01),
        "M23: {}",
        rep["loads"]["m23"]
    );
    assert_eq!(rep["loads"]["governs"], json!("m1"), "gobierna M1");
}

#[test]
fn fhwa_anchors_pile_and_bulb_match_published_values() {
    let rep = report(FHWA);
    let design = &rep["design"];
    assert!(
        within(num(design, &["design_load", "0"]), 435.0, 0.005),
        "DL1: {}",
        design["design_load"]
    );
    assert!(
        within(num(design, &["design_load", "1"]), 445.0, 0.005),
        "DL2: {}",
        design["design_load"]
    );
    assert!(
        within(num(design, &["unbonded_geometric", "0"]), 5.7, 0.01),
        "L_f1 geométrico: {}",
        design["unbonded_geometric"]
    );
    assert!(
        within(num(design, &["unbonded_geometric", "1"]), 3.9, 0.01),
        "L_f2 geométrico: {}",
        design["unbonded_geometric"]
    );
    assert!(
        close(num(design, &["margin"]), 2.0, 1e-12),
        "margen automático 2,0: {}",
        design["margin"]
    );
    let bond_max = num(design, &["bond_required", "0"]).max(num(design, &["bond_required", "1"]));
    assert!(
        within(bond_max, 8.9, 0.01),
        "bulbo requerido máximo: {bond_max}"
    );
    // S_req of the published example: 0,001001 m³ at 345 MPa and 0,001393 m³ at 248 MPa, with 0,55.
    let s_345 = num(design, &["section_modulus_required"]) / 1e6;
    assert!(
        within(s_345, 0.001001, 0.01),
        "S_req con 345 MPa: {s_345} m³"
    );
    let s_248 = pile::section_modulus_required(num(design, &["pile_moment"]), 248.0, 0.55) / 1e6;
    assert!(
        within(s_248, 0.001393, 0.01),
        "S_req con 248 MPa: {s_248} m³"
    );
    // Three strands admit 0,6 · 3 · 260,7 = 469 kN (published 469, 0,2 %).
    assert_eq!(design["strands"], json!([3, 3]), "torones por anclaje");
    assert!(
        within(0.6 * 3.0 * 260.7, 469.0, 0.002),
        "tres torones admiten 469 kN"
    );
}

// --- Determinism, finite numbers and invariants (O5) ------------------------------------------------------------------

/// Keys whose value may be `null` by the contract (§4): they are the ones that do not apply.
const OPTIONAL_KEYS: &[&str] = &[
    "strands",
    "profile",
    "profile_section_modulus",
    "profile_diagonal",
    "drilled_anchors",
    "drilled_piles",
    "drilled_total",
    "drilled_total_adopted",
    "objective",
    "optimum",
    "runner_up_gap",
    "comparison",
    "optimization",
    "design_objective",
];

/// Every `null` of the report must sit under an optional key. A non-finite number would serialize as `null`.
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

#[test]
fn two_runs_give_the_same_string_and_no_unexpected_null() {
    let first = ogs_wall::design_json(S1).expect("S1 es válido");
    let second = ogs_wall::design_json(S1).expect("S1 es válido");
    assert_eq!(first, second, "dos corridas dan la misma cadena");
    let value: Value = serde_json::from_str(&first).expect("JSON");
    assert_nulls_only_where_optional(&value, "", "");
    assert!(
        !first.contains("NaN") && !first.contains("inf"),
        "ningún número no finito"
    );
}

#[test]
fn design_load_is_proportional_to_spacing_and_embedment_grows_with_it() {
    let rep = report(S1);
    let alts = alternatives(&rep);
    for theta in [10.0, 15.0, 20.0, 25.0, 30.0] {
        let mut same_theta: Vec<&Value> = alts
            .iter()
            .filter(|a| close(num(a, &["inclination"]), theta, 1e-12))
            .collect();
        same_theta.sort_by(|a, b| num(a, &["spacing"]).total_cmp(&num(b, &["spacing"])));
        assert_eq!(same_theta.len(), 9, "nueve espaciamientos por θ");
        let per_metre: Vec<[f64; 2]> = same_theta
            .iter()
            .map(|a| {
                let s = num(a, &["spacing"]);
                [
                    num(a, &["design_load", "0"]) / s,
                    num(a, &["design_load", "1"]) / s,
                ]
            })
            .collect();
        for pair in per_metre.windows(2) {
            assert!(
                close(pair[1][0], pair[0][0], 1e-12) && close(pair[1][1], pair[0][1], 1e-12),
                "DL/s constante en θ = {theta}"
            );
        }
        let embedment: Vec<f64> = same_theta
            .iter()
            .map(|a| num(a, &["embedment_min"]))
            .collect();
        assert!(
            embedment.windows(2).all(|w| w[1] > w[0]),
            "D_mín crece con s en θ = {theta}"
        );
    }
}

// --- Free length, reasons and MB-15 with θ = 0 (§2.2, §2.4, MB-E4) ---------------------------------------------------

#[test]
fn unbonded_governs_is_cover_then_minimum_then_geometry_as_the_fixture_gives() {
    let rep = report(S1);
    let fixture_rows = fixture()["sintetico_s1"]["alternativas"].clone();
    let rows = fixture_rows.as_array().expect("alternativas");
    let minimum: f64 = 4.5; // S1: unbonded.min_length
    let mut covers = 0;
    for row in rows {
        let ours = find_alt(alternatives(&rep), num(row, &["s"]), num(row, &["theta"]));
        let (lf, geom) = (&row["Lf"], &row["Lf_geom"]);
        let (lf0, geom0) = (num(lf, &["0"]), num(geom, &["0"]));
        let geom1 = num(geom, &["1"]);
        // The cover lengthened the first row only when its free length is above both the minimum and the geometry.
        let expected0 = if lf0 > minimum.max(geom0) * (1.0 + 1e-12) {
            covers += 1;
            "cover"
        } else if minimum > geom0 {
            "minimum"
        } else {
            "geometry"
        };
        let expected1 = if minimum > geom1 {
            "minimum"
        } else {
            "geometry"
        };
        assert_eq!(
            ours["unbonded_governs"],
            json!([expected0, expected1]),
            "s = {}, θ = {}",
            row["s"],
            row["theta"]
        );
    }
    // §6.2 (O4): the cover governs in 17 alternatives, all with θ of 10° or 15°.
    assert_eq!(covers, 17, "el recubrimiento gobierna en 17 alternativas");
}

#[test]
fn reasons_follow_the_contract_order_and_spacing_below_3b_is_checked_against_3b() {
    // A bore of 1,0 m makes 3b = 3,0 m: the alternatives below 3,0 m carry spacing_below_3b, in last place.
    let text = edit(S1, |doc| doc["wall"]["shaft_diameter"] = json!(1.0));
    let rep = report(&text);
    let order = [
        "bond_exceeds_max",
        "cover_below_min",
        "no_profile",
        "spacing_below_3b",
    ];
    for a in alternatives(&rep) {
        let s = num(a, &["spacing"]);
        let reasons: Vec<usize> = a["reasons"]
            .as_array()
            .expect("reasons")
            .iter()
            .map(|r| {
                order
                    .iter()
                    .position(|c| json!(c) == *r)
                    .expect("código conocido")
            })
            .collect();
        assert!(
            reasons.windows(2).all(|w| w[0] < w[1]),
            "orden de las razones en s = {s}: {reasons:?}"
        );
        assert_eq!(
            reasons.contains(&3),
            s < 3.0 - 1e-9,
            "spacing_below_3b en s = {s}"
        );
        assert_eq!(
            a["feasible"] == json!(true),
            reasons.is_empty(),
            "feasible = sin razones en s = {s}"
        );
    }
}

#[test]
fn a_catalog_without_a_heavy_enough_shape_gives_no_profile() {
    // Only W16x26 (S_x 629,26 cm³): an alternative that needs more has no profile and says so (MB-18).
    let only_first = catalog::builtin_w_shapes()[0].clone();
    let text = edit(S1, |doc| {
        doc["pile"]["catalog"] = json!([serde_json::to_value(only_first.clone()).expect("perfil")])
    });
    let rep = report(&text);
    for a in alternatives(&rep) {
        let needs_more = num(a, &["section_modulus_required"]) > only_first.section_modulus;
        assert_eq!(
            a["profile"] == Value::Null,
            needs_more,
            "perfil en s = {}",
            a["spacing"]
        );
        assert_eq!(
            a["reasons"]
                .as_array()
                .expect("reasons")
                .contains(&json!("no_profile")),
            needs_more
        );
        if needs_more {
            assert_eq!(a["profile_section_modulus"], Value::Null);
            assert_eq!(a["profile_diagonal"], Value::Null);
            assert_eq!(a["feasible"], json!(false));
        }
    }
}

#[test]
fn zero_inclination_keeps_the_upper_bulb_at_its_depth_and_fails_the_cover() {
    // MB-15 with θ = 0 (MB-E4): c = z₁ = 1,8 m, below the 4,5 m minimum, so the alternative is infeasible.
    let text = edit(S1, |doc| {
        doc["anchors"]["inclination"] = json!(0.0);
        doc.as_object_mut().expect("objeto").remove("optimization");
    });
    let rep = report(&text);
    assert!(close(num(&rep, &["design", "cover"]), 1.8, 1e-12), "c = z₁");
    assert_eq!(rep["design"]["feasible"], json!(false));
    assert!(
        rep["design"]["reasons"]
            .as_array()
            .expect("reasons")
            .contains(&json!("cover_below_min"))
    );
}

// --- Objective options (§2.4, MB-23) ---------------------------------------------------------------------------------

#[test]
fn s1_linear_count_uses_l_over_s_in_design_and_sweep() {
    let text = edit(S1, |doc| {
        doc["optimization"]["objective"] = json!({"count": "linear"})
    });
    let rep = report(&text);
    let length = 100.0;
    assert!(
        close(num(&rep, &["design", "piles"]), length / 2.4, 1e-12),
        "piles = 100/2,4: {}",
        rep["design"]["piles"]
    );
    assert!(
        close(num(&rep, &["design", "anchors"]), 2.0 * length / 2.4, 1e-12),
        "anchors = 2·100/2,4"
    );
    for a in alternatives(&rep) {
        let s = num(a, &["spacing"]);
        assert!(
            close(num(a, &["piles"]), length / s, 1e-12),
            "piles = L/s en s = {s}"
        );
        if a["feasible"] == json!(true) {
            // MB-23 with the linear count: N·(H + D_mín + ΣL), with the anchors of the report.
            let sum_l = num(a, &["anchor_length", "0"]) + num(a, &["anchor_length", "1"]);
            let expected = length / s * (8.0 + num(a, &["embedment_min"]) + sum_l);
            assert!(
                close(num(a, &["objective"]), expected, 1e-9),
                "objetivo lineal en s = {s}"
            );
        }
    }
    assert_eq!(
        rep["optimization"]["objective"],
        json!({"embedment": "minimum", "count": "linear"})
    );
}

#[test]
fn s1_adopted_embedment_makes_the_objective_the_adopted_total() {
    let text = edit(S1, |doc| {
        doc["optimization"]["objective"] = json!({"embedment": "adopted"})
    });
    let rep = report(&text);
    let mut viable = 0;
    for a in alternatives(&rep) {
        if a["feasible"] == json!(true) {
            viable += 1;
            assert!(
                close(
                    num(a, &["objective"]),
                    num(a, &["drilled_total_adopted"]),
                    1e-12
                ),
                "objetivo = total adoptado"
            );
        } else {
            assert_eq!(a["objective"], Value::Null, "inviable sin objetivo");
        }
    }
    assert_eq!(viable, 36);
    assert_eq!(
        rep["design"]["objective"], rep["design"]["drilled_total_adopted"],
        "diseño con el objetivo adoptado"
    );
    assert_eq!(
        rep["optimization"]["objective"],
        json!({"embedment": "adopted", "count": "ceil"})
    );
    // The optimum under this objective is the least adopted total of the fixture, with the same tie-break (MB-23).
    let mut adopted: Vec<(f64, f64, f64)> = fixture()["sintetico_s1"]["alternativas"]
        .as_array()
        .expect("alternativas")
        .iter()
        .filter(|r| r["factible"] == json!(true))
        .map(|r| {
            (
                num(r, &["total_D_adoptado"]),
                num(r, &["s"]),
                num(r, &["theta"]),
            )
        })
        .collect();
    adopted.sort_by(|a, b| {
        a.0.total_cmp(&b.0)
            .then(a.1.total_cmp(&b.1))
            .then(a.2.total_cmp(&b.2))
    });
    let optimum = &rep["optimization"]["optimum"];
    assert!(
        close(num(optimum, &["objective"]), adopted[0].0, TOL),
        "objetivo del óptimo adoptado"
    );
    assert!(
        close(num(optimum, &["spacing"]), adopted[0].1, 1e-12),
        "s del óptimo adoptado"
    );
    assert!(
        close(num(optimum, &["inclination"]), adopted[0].2, 1e-12),
        "θ del óptimo adoptado"
    );
}

// --- MB-E7: catalog order ---------------------------------------------------------------------------------------------

#[test]
fn unsorted_custom_catalog_picks_the_same_profiles_as_the_sorted_one() {
    // The built-in catalog reversed: `select_profile` takes the first that fits, so without sorting it would pick the
    // heaviest shape that fits the bore, and the report would differ from the sorted one.
    let reversed: Vec<Value> = catalog::builtin_w_shapes()
        .iter()
        .rev()
        .map(|p| serde_json::to_value(p).expect("un perfil se serializa"))
        .collect();
    let custom = edit(S1, |doc| doc["pile"]["catalog"] = Value::Array(reversed));
    let sorted = report(S1);
    let unsorted = report(&custom);
    let (a, b) = (alternatives(&sorted), alternatives(&unsorted));
    assert_eq!(a.len(), b.len());
    for (x, y) in a.iter().zip(b) {
        assert_eq!(
            x["profile"], y["profile"],
            "perfil con catálogo desordenado"
        );
        assert_eq!(x["profile_section_modulus"], y["profile_section_modulus"]);
    }
    assert_eq!(sorted["design"]["profile"], unsorted["design"]["profile"]);
}
