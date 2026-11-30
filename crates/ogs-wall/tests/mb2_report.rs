//! Reports of format 0.2 against the oracle `oraculo_mb2.json` (contract P2.6 and P2.7): the magnitudes that the oracle
//! computes agree at 1e-9, the published values agree within the tolerance that the fixture gives, and the lists of
//! assumptions, warnings and cases follow the contract. The CSV tests of the first part (MB-E13) are here too.

use serde_json::{Value, json};

const ORACLE: &str = include_str!("data/oraculo_mb2.json");
const CRAIG: &str = include_str!("data/craig_ejemplo_6_4.ogw.json");
const S2: &str = include_str!("data/sintetico_s2_muro.ogw.json");
const KRAMER: &str = include_str!("data/kramer_ejemplo_11_1.ogw.json");
const DAS: &str = include_str!("data/das_tablestaca.ogw.json");
const S3_WATER: &str = include_str!("data/sintetico_s3_tablestaca.ogw.json");
const S3_DRY: &str = include_str!("data/sintetico_s3_seco.ogw.json");
const BS8110: &str = include_str!("data/bs8110_ejemplo_3_16.ogw.json");
const ASDIP: &str = include_str!("data/asdip_ejemplo_2.ogw.json");
const S1: &str = include_str!("data/sintetico_s1.ogw.json");

fn oracle() -> Value {
    serde_json::from_str(ORACLE).expect("el fixture es JSON")
}

/// The report of a document text, as `design_json` writes it, read back as JSON.
fn report(text: &str) -> Value {
    let out = ogs_wall::design_json(text).expect("el documento se diseña");
    serde_json::from_str(&out).expect("el informe es JSON")
}

/// `text` changed as a JSON value and written back.
fn edit(text: &str, mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(text).expect("el ejemplo es JSON");
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

fn num(value: &Value) -> f64 {
    value
        .as_f64()
        .unwrap_or_else(|| panic!("se esperaba un número, llegó {value}"))
}

/// The actual value agrees with the oracle's at 1e-9 (relative; absolute below 1). `null` is `null`.
fn same(actual: &Value, expected: &Value, what: &str) {
    if expected.is_null() {
        assert!(actual.is_null(), "{what}: se esperaba null, llegó {actual}");
        return;
    }
    let (a, e) = (num(actual), num(expected));
    assert!(
        (a - e).abs() <= 1e-9 * e.abs().max(1.0),
        "{what}: {a} frente a {e}"
    );
}

/// The oracle's published value of `key` (its `comparacion` block) agrees with `actual` within its tolerance.
fn published(actual: f64, block: &Value, key: &str) {
    let entry = &block["comparacion"][key];
    let (published, tol) = (num(&entry["publicado"]), num(&entry["tolerancia_relativa"]));
    assert!(
        (actual - published).abs() <= tol * published.abs(),
        "{key}: {actual} frente al publicado {published} (tolerancia {tol})"
    );
}

/// The case of the report with this `id`.
fn case<'a>(stability: &'a Value, id: &str) -> &'a Value {
    stability["cases"]
        .as_array()
        .expect("cases es una lista")
        .iter()
        .find(|c| c["id"] == id)
        .unwrap_or_else(|| panic!("falta el caso {id}"))
}

/// Oracle keys of a case and the fields of the report they correspond to (P2.6).
const CASE_FIELDS: [(&str, &str); 10] = [
    ("PA_h", "active_h"),
    ("PA_v", "active_v"),
    ("PP_h", "passive_h"),
    ("PP_v", "passive_v"),
    ("N", "normal"),
    ("FS_deslizamiento", "fs_sliding"),
    ("FS_deslizamiento_sin_pasivo", "fs_sliding_without_passive"),
    ("M_resistente", "resisting_moment"),
    ("M_volcante", "overturning_moment"),
    ("FS_volcamiento", "fs_overturning"),
];

/// A case of the report agrees with the oracle's block of the same case, field by field.
fn compare_case(actual: &Value, expected: &Value, what: &str) {
    for (oracle_key, field) in CASE_FIELDS {
        same(
            &actual[field],
            &expected[oracle_key],
            &format!("{what}.{field}"),
        );
    }
    if let Some(surcharge) = expected.get("PQ_h") {
        same(
            &actual["surcharge_h"],
            surcharge,
            &format!("{what}.surcharge_h"),
        );
    }
}

fn assumption_ids(report: &Value) -> Vec<String> {
    report["assumptions"]
        .as_array()
        .expect("assumptions es una lista")
        .iter()
        .map(|a| a["id"].as_str().expect("id").to_string())
        .collect()
}

fn warning_codes(report: &Value) -> Vec<String> {
    report["warnings"]
        .as_array()
        .expect("warnings es una lista")
        .iter()
        .map(|w| w["code"].as_str().expect("code").to_string())
        .collect()
}

// --- Cantilever retaining wall: S2 (Rankine and Coulomb, sweep) ---------------------------------------------------------

#[test]
fn s2_weights_coefficients_and_cases_match_the_oracle() {
    let o = oracle();
    let block = &o["sintetico_s2_muro"];
    let r = report(S2);
    let st = &r["stability"];
    same(&st["total_weight"], &block["W"], "W");
    same(&st["resisting_moment_of_weights"], &block["M_W"], "M_W");
    same(&st["geometry"]["b"], &block["B"], "B");
    same(&st["geometry"]["h"], &block["H"], "H");
    same(
        &st["geometry"]["passive_depth"],
        &block["D_pasivo"],
        "D_pasivo",
    );

    // MV-1: stem, base, key and the soil over the heel (the oracle's names in `pesos`).
    for (part, name) in [
        ("stem", "vastago"),
        ("base", "losa"),
        ("key", "llave"),
        ("soil_over_heel", "suelo_sobre_talon"),
    ] {
        let oracle_part = block["pesos"]
            .as_array()
            .expect("pesos")
            .iter()
            .find(|p| p["parte"] == name)
            .expect("parte del oráculo");
        let row = st["weights"]
            .as_array()
            .expect("weights")
            .iter()
            .find(|w| w["part"] == part)
            .unwrap_or_else(|| panic!("falta la parte {part}"));
        same(&row["weight"], &oracle_part["W"], part);
        same(&row["arm"], &oracle_part["brazo"], part);
    }

    let c = &st["coefficients"];
    same(&c["ka_rankine"], &block["K_A_rankine"], "K_A_rankine");
    same(&c["kp_rankine"], &block["K_P_rankine"], "K_P_rankine");
    same(&c["ka_coulomb"], &block["K_A_coulomb"], "K_A_coulomb");
    same(&c["kp_coulomb"], &block["K_P_coulomb"], "K_P_coulomb");
    same(&c["kph_coulomb"], &block["K_Ph_coulomb"], "K_Ph_coulomb");
    same(&c["delta_active"], &block["delta_activo"], "delta_activo");
    same(&c["delta_base"], &block["delta_base"], "delta_base");
    same(
        &c["adhesion_corresponding_states"],
        &block["adhesion_estados_correspondientes"],
        "adhesion",
    );

    compare_case(case(st, "rankine"), &block["rankine"], "rankine");
    compare_case(
        case(st, "coulomb_corresponding_states"),
        &block["coulomb_estados_correspondientes"],
        "estados correspondientes",
    );
    let wedge = case(st, "coulomb_wedge_without_adhesion");
    compare_case(
        wedge,
        &block["coulomb_cuna_sin_adhesion"],
        "cuña sin adhesión",
    );
    same(
        &wedge["wedge_angle"],
        &block["cuna_pasiva"]["sin_adhesion"]["theta"],
        "theta de la cuña",
    );
    assert_eq!(st["default_case"], "coulomb_corresponding_states");
}

#[test]
fn s2_sweep_matches_the_oracle_row_by_row() {
    let o = oracle();
    let block = &o["sintetico_s2_muro"]["sismo"];
    let r = report(S2);
    let s = &r["seismic"];
    same(&s["static_thrust"], &block["PA_coulomb"], "P_A");
    same(&s["kh_limit"], &block["kh_limite"], "kh_limite");
    let rows = s["rows"].as_array().expect("rows");
    let filas = block["filas"].as_array().expect("filas");
    assert_eq!(rows.len(), filas.len(), "una fila por k_h");
    for (row, expected) in rows.iter().zip(filas) {
        let what = format!("k_h = {}", expected["kh"]);
        same(&row["kh"], &expected["kh"], &what);
        same(&row["psi"], &expected["psi"], &what);
        same(&row["kae"], &expected["KAE"], &what);
        same(&row["pae"], &expected["PAE"], &what);
        same(&row["delta_pae"], &expected["dPAE"], &what);
        same(
            &row["delta_pae_horizontal"],
            &expected["dPAE_horizontal"],
            &what,
        );
        same(
            &row["delta_pae_seed_whitman"],
            &expected["dPAE_seed_whitman"],
            &what,
        );
    }
    assert_eq!(s["methods"], json!(["mononobe_okabe", "seed_whitman"]));
}

#[test]
fn s2_warnings_come_in_their_order() {
    let r = report(S2);
    assert_eq!(
        warning_codes(&r),
        [
            "structural_checks_not_covered",
            "coulomb_passive_with_wall_friction",
            "mononobe_okabe_no_solution",
            "seismic_near_limit",
            "kramer_resultant_convention",
        ]
    );
    let coulomb = &r["warnings"][1]["message"];
    assert!(
        coulomb.as_str().expect("texto").contains("20,00 °"),
        "{coulomb}"
    );
    assert!(
        r["warnings"][2]["message"]
            .as_str()
            .expect("texto")
            .contains("0,65")
    );
}

#[test]
fn s2_assumptions_come_in_order_with_the_seismic_one_last() {
    let r = report(S2);
    assert_eq!(
        assumption_ids(&r),
        [
            "earth_pressure",
            "wall_friction",
            "base_friction",
            "base_adhesion",
            "surcharge",
            "passive_depth",
            "passive_reduction",
            "coulomb_passive_cohesion",
            "seismic_coefficients",
        ]
    );
    for a in r["assumptions"].as_array().expect("lista") {
        assert!(!a["source"].as_str().expect("source").trim().is_empty());
    }
}

#[test]
fn a_wall_with_only_rankine_has_one_case_and_no_sweep_when_it_has_no_seismic() {
    let r = report(CRAIG);
    let st = &r["stability"];
    let cases = st["cases"].as_array().expect("cases");
    assert_eq!(cases.len(), 1);
    assert_eq!(cases[0]["id"], "rankine");
    assert_eq!(st["default_case"], "rankine");
    assert!(r["seismic"].is_null(), "sin seismic el bloque es null");
    assert_eq!(warning_codes(&r), ["structural_checks_not_covered"]);
    let weights: Vec<&str> = st["weights"]
        .as_array()
        .expect("weights")
        .iter()
        .map(|w| w["part"].as_str().expect("part"))
        .collect();
    assert_eq!(
        weights,
        ["stem", "base", "soil_over_heel"],
        "sin llave no hay peso de llave"
    );
}

#[test]
fn only_coulomb_gives_its_two_cases_and_the_coulomb_default() {
    let input = edit(S2, |d| d["stability"]["theories"] = json!(["coulomb"]));
    let r = report(&input);
    let ids: Vec<&str> = r["stability"]["cases"]
        .as_array()
        .expect("cases")
        .iter()
        .map(|c| c["id"].as_str().expect("id"))
        .collect();
    assert_eq!(
        ids,
        [
            "coulomb_corresponding_states",
            "coulomb_wedge_without_adhesion"
        ]
    );
    assert_eq!(
        r["stability"]["default_case"],
        "coulomb_corresponding_states"
    );
}

#[test]
fn wedge_without_adhesion_changes_the_default_case() {
    let input = edit(S2, |d| {
        d["stability"]["passive"]["coulomb_cohesion"] = json!("wedge_without_adhesion");
    });
    let r = report(&input);
    assert_eq!(
        r["stability"]["default_case"],
        "coulomb_wedge_without_adhesion"
    );
    assert_eq!(r["stability"]["cases"].as_array().expect("cases").len(), 3);
}

#[test]
fn passive_depth_rules_resolve_as_p2_3() {
    // S2: front cover 0,5, key 0,4 deep. `to_key_bottom` = 0,9 (the oracle), `to_base_bottom` = 0,5, a number as is.
    let base = report(S2)["stability"]["geometry"]["passive_depth"].clone();
    same(
        &base,
        &oracle()["sintetico_s2_muro"]["D_pasivo"],
        "to_key_bottom",
    );
    let base_bottom = edit(S2, |d| {
        d["stability"]["passive"]["depth"] = json!("to_base_bottom")
    });
    assert_eq!(
        report(&base_bottom)["stability"]["geometry"]["passive_depth"],
        0.5
    );
    let meters = edit(S2, |d| d["stability"]["passive"]["depth"] = json!(1.2));
    assert_eq!(
        report(&meters)["stability"]["geometry"]["passive_depth"],
        1.2
    );
}

#[test]
fn s2_has_no_passive_wedge_without_depth_and_still_reports_the_three_cases() {
    let input = edit(S2, |d| d["stability"]["passive"]["depth"] = json!(0.0));
    let r = report(&input);
    for c in r["stability"]["cases"].as_array().expect("cases") {
        assert_eq!(c["passive_h"], 0.0, "{}", c["id"]);
    }
}

// --- Cantilever retaining wall: Craig, BS 8110 and ASDIP (published factors) ---------------------------------------------

#[test]
fn craig_matches_the_oracle_and_the_published_values() {
    let o = oracle();
    let block = &o["craig_ejemplo_6_4"];
    let r = report(CRAIG);
    let st = &r["stability"];
    let rankine = case(st, "rankine");
    compare_case(rankine, &block["rankine"], "rankine");
    same(&st["total_weight"], &block["W"], "W");
    same(&st["resisting_moment_of_weights"], &block["M_W"], "M_W");
    // O12: V, M_V, P_A, H, M_H, P_q, FS al volcamiento y FS al deslizamiento sin pasivo (las tolerancias del fixture).
    published(num(&st["total_weight"]), block, "V");
    published(num(&st["resisting_moment_of_weights"]), block, "M_V");
    published(num(&rankine["active_h"]), block, "P_A");
    published(
        num(&rankine["active_h"]) + num(&rankine["surcharge_h"]),
        block,
        "H_total",
    );
    published(num(&rankine["overturning_moment"]), block, "M_H");
    published(num(&rankine["surcharge_h"]), block, "P_q");
    published(num(&rankine["fs_overturning"]), block, "FS_volcamiento");
    published(
        num(&rankine["fs_sliding_without_passive"]),
        block,
        "FS_deslizamiento_sin_pasivo",
    );
}

#[test]
fn bs8110_and_asdip_match_the_oracle_and_the_published_factors() {
    let o = oracle();
    for (text, name) in [(BS8110, "bs8110_ejemplo_3_16"), (ASDIP, "asdip_ejemplo_2")] {
        let block = &o[name];
        let r = report(text);
        let st = &r["stability"];
        compare_case(case(st, "rankine"), &block["rankine"], name);
        same(&st["total_weight"], &block["W"], name);
        for key in block["comparacion"]
            .as_object()
            .expect("comparacion")
            .keys()
        {
            let field = match key.as_str() {
                "FS_volcamiento" => "fs_overturning",
                "FS_deslizamiento_sin_pasivo" => "fs_sliding_without_passive",
                other => panic!("clave de comparación no prevista: {other}"),
            };
            published(num(&case(st, "rankine")[field]), block, key);
        }
    }
}

// --- Earth thrust: Kramer, example 11.1 --------------------------------------------------------------------------------

#[test]
fn kramer_matches_the_oracle_and_the_published_row_of_0_15() {
    let o = oracle();
    let block = &o["kramer_ejemplo_11_1"];
    let r = report(KRAMER);
    let s = &r["seismic"];
    let row = &s["rows"][0];
    assert_eq!(row["kh"], 0.15);
    same(
        &s["static_thrust"],
        &block["comparacion"]["PA"]["calculado"],
        "P_A",
    );
    same(
        &row["kae"],
        &block["comparacion"]["KAE"]["calculado"],
        "KAE",
    );
    same(
        &row["pae"],
        &block["comparacion"]["PAE"]["calculado"],
        "P_AE",
    );
    same(
        &row["delta_pae"],
        &block["comparacion"]["dPAE"]["calculado"],
        "dP_AE",
    );
    same(
        &row["resultant_height"],
        &block["comparacion"]["altura_resultante"]["calculado"],
        "altura",
    );
    same(
        &row["overturning_moment"],
        &block["comparacion"]["M_volcante"]["calculado"],
        "M_volcante",
    );
    published(num(&s["static_thrust"]), block, "PA");
    published(num(&row["pae"]), block, "PAE");
    published(num(&row["kae"]), block, "KAE");
    published(num(&row["delta_pae"]), block, "dPAE");
    published(num(&row["resultant_height"]), block, "altura_resultante");
    published(num(&row["overturning_moment"]), block, "M_volcante");
    // K_A of the static thrust: P_A = ½·K_A·γ·H².
    let (gamma, h) = (17.2656, 5.0);
    let ka = 2.0 * num(&s["static_thrust"]) / (gamma * h * h);
    published(ka, block, "KA");
    assert_eq!(r["wall_type"], "earth_thrust");
    assert!(r.get("stability").is_none());
}

#[test]
fn kramer_assumptions_and_warnings() {
    let r = report(KRAMER);
    assert_eq!(
        assumption_ids(&r),
        ["wall_friction", "seismic_coefficients"]
    );
    assert_eq!(warning_codes(&r), ["structural_checks_not_covered"]);
    assert_eq!(
        r["seismic"]["methods"],
        json!(["mononobe_okabe", "seed_whitman"])
    );
}

// --- Cantilever sheet pile: Das, S3 with and without water -------------------------------------------------------------

/// The oracle's block of a sheet pile (`fs_1` or `fs_pasivo_1_5`) against the `sheet_pile` block of a report.
fn compare_sheet(actual: &Value, expected: &Value, what: &str) {
    let pairs = [
        ("Ka", "ka"),
        ("Kp", "kp_design"),
        ("gamma_sumergido", "gamma_submerged"),
        ("sigma1", "sigma1"),
        ("sigma2", "sigma2"),
        ("L3", "l3"),
        ("P", "p"),
        ("zbar", "zbar"),
        ("sigma5", "sigma5"),
        ("A1", "a1"),
        ("A2", "a2"),
        ("A3", "a3"),
        ("A4", "a4"),
        ("L4", "l4"),
        ("D", "embedment"),
        ("sigma3", "sigma3"),
        ("sigma4", "sigma4"),
        ("L5", "l5"),
        ("z_prima", "z_prime"),
        ("z_Mmax_desde_coronamiento", "max_moment_depth"),
        ("Mmax", "max_moment"),
        ("largo_total", "total_length"),
    ];
    for (oracle_key, field) in pairs {
        same(
            &actual[field],
            &expected[oracle_key],
            &format!("{what}.{field}"),
        );
    }
    let diagram = expected["diagrama"].as_array().expect("diagrama");
    let ours = actual["diagram"].as_array().expect("diagram");
    assert_eq!(ours.len(), diagram.len(), "{what}: seis puntos");
    for (i, (p, q)) in ours.iter().zip(diagram).enumerate() {
        same(&p[0], &q[0], &format!("{what}.diagram[{i}].z"));
        same(&p[1], &q[1], &format!("{what}.diagram[{i}].p"));
    }
    // TV-9: the residuals are null within 1e-9 of the magnitudes (the oracle reports them as ~1e-13).
    let res = &actual["residuals"];
    let (p, depth, m_max) = (
        num(&actual["p"]),
        num(&actual["total_length"]),
        num(&actual["max_moment"]),
    );
    assert!(
        num(&res["force"]).abs() <= 1e-9 * p,
        "{what}: fuerza {}",
        res["force"]
    );
    assert!(
        num(&res["moment_at_toe"]).abs() <= 1e-9 * p * depth,
        "{what}: momento al pie {}",
        res["moment_at_toe"]
    );
    assert!(
        num(&res["shear_at_max_moment"]).abs() <= 1e-9 * p,
        "{what}: corte {}",
        res["shear_at_max_moment"]
    );
    assert!(
        num(&res["max_moment_integrated"]).abs() <= 1e-9 * m_max,
        "{what}: M integrado − M máx {}",
        res["max_moment_integrated"]
    );
}

#[test]
fn das_matches_the_oracle_and_the_published_values() {
    let o = oracle();
    let block = &o["das_tablestaca_en_arena"];
    let r = report(DAS);
    let b = &r["sheet_pile"];
    for (key, field) in [
        ("Ka", "ka"),
        ("Kp", "kp_design"),
        ("sigma1", "sigma1"),
        ("sigma2", "sigma2"),
        ("L3", "l3"),
        ("P", "p"),
        ("zbar", "zbar"),
        ("sigma5", "sigma5"),
        ("A1", "a1"),
        ("A2", "a2"),
        ("A3", "a3"),
        ("A4", "a4"),
        ("L4", "l4"),
        ("D", "embedment"),
        ("z_prima", "z_prime"),
        ("Mmax", "max_moment"),
    ] {
        same(&b[field], &block["comparacion"][key]["calculado"], key);
        published(num(&b[field]), block, key);
    }
    // The embedment with increment 0 is D (P2.4); the length is the retained height plus it.
    same(
        &b["embedment_adopted"],
        &b["embedment"],
        "embedment_adopted",
    );
    let total = num(&b["total_length"]);
    assert!((total - (5.0 + num(&b["embedment_adopted"]))).abs() < 1e-12);
    // L4 against the root of the quartic published by the book (0,3 %, the fixture's note).
    let root = num(&block["L4_raiz_de_la_cuartica_publicada"]);
    assert!((num(&b["l4"]) - root).abs() <= 0.003 * root);
    assert_eq!(r["wall_type"], "cantilever_sheet_pile");
    assert_eq!(
        assumption_ids(&r),
        [
            "earth_pressure",
            "water",
            "passive_factor_of_safety",
            "embedment_increase",
            "method"
        ]
    );
    assert_eq!(warning_codes(&r), ["structural_checks_not_covered"]);
}

#[test]
fn s3_with_water_matches_the_oracle_with_fs_1_and_fs_1_5() {
    let o = oracle();
    let block = &o["sintetico_s3_tablestaca"];
    let r = report(S3_WATER);
    compare_sheet(&r["sheet_pile"], &block["fs_1"], "S3 FS 1");
    let fs15 = edit(S3_WATER, |d| {
        d["design"]["passive_factor_of_safety"] = json!(1.5)
    });
    let r15 = report(&fs15);
    compare_sheet(&r15["sheet_pile"], &block["fs_pasivo_1_5"], "S3 FS 1,5");
    assert_eq!(r["sheet_pile"]["l1"], 1.5);
    assert_eq!(r["sheet_pile"]["l2"], 3.0);
    let water = r["assumptions"][1]["value"].as_str().expect("texto");
    assert!(water.starts_with("nivel 1,500 m"), "{water}");
}

#[test]
fn s3_dry_matches_the_oracle() {
    let o = oracle();
    let block = &o["sintetico_s3_seco"];
    let r = report(S3_DRY);
    compare_sheet(&r["sheet_pile"], &block["fs_1"], "S3 seco");
    assert_eq!(r["assumptions"][1]["value"], "sin agua");
    assert_eq!(r["sheet_pile"]["l2"], 0.0);
    assert_eq!(r["sheet_pile"]["gamma_submerged"], 17.0);
}

#[test]
fn embedment_increase_scales_the_adopted_length() {
    let input = edit(DAS, |d| d["design"]["embedment_increase"] = json!(0.1));
    let r = report(&input);
    let b = &r["sheet_pile"];
    let expected = num(&b["embedment"]) * 1.1;
    assert!((num(&b["embedment_adopted"]) - expected).abs() <= 1e-12 * expected);
    assert!((num(&b["total_length"]) - (5.0 + expected)).abs() <= 1e-12 * expected);
}

// --- Determinism, properties and the CSV of the first part (MB-E13) -----------------------------------------------------

#[test]
fn design_json_is_deterministic_for_each_type() {
    for text in [S2, KRAMER, DAS, CRAIG, S1] {
        let first = ogs_wall::design_json(text).expect("se diseña");
        let second = ogs_wall::design_json(text).expect("se diseña");
        assert_eq!(first, second);
    }
}

#[test]
fn the_first_part_csv_quotes_a_formula_profile_with_a_quote_in_front() {
    // A custom profile whose id is a spreadsheet formula (MB-E13): the cell starts with `'` and is RFC 4180 quoted.
    let input = edit(S1, |d| {
        d["pile"]["catalog"] = json!([{
            "id": "=HYPERLINK(\"http://x\",\"y\")",
            "section_modulus": 1.0e6,
            "depth": 100.0,
            "flange_width": 100.0
        }]);
    });
    let doc = ogs_wall::parse(&input).expect("el catálogo propio es válido");
    let output = ogs_wall::design(&doc).expect("el diseño corre");
    let table = ogs_wall::csv::output_csv(&output);
    assert!(
        table.contains("\"'=HYPERLINK(\"\"http://x\"\",\"\"y\"\")\""),
        "la celda no lleva la comilla: {table}"
    );
    assert!(!table.contains(",=HYPERLINK"), "una fórmula sin protección");
    assert!(
        !table.contains("\"=HYPERLINK"),
        "una fórmula sin protección"
    );
}

#[test]
fn csv_numbers_are_not_prefixed_even_when_negative() {
    let output =
        ogs_wall::design(&ogs_wall::parse(DAS).expect("Das es válido")).expect("se diseña");
    let table = ogs_wall::csv::output_csv(&output);
    let lines: Vec<&str> = table.split("\r\n").collect();
    assert_eq!(lines[0], "depth,net_pressure");
    assert!(
        lines[5].starts_with("9.33402889980135,-103.0605698740"),
        "{}",
        lines[5]
    );
    assert!(table.ends_with("\r\n"));
}

#[test]
fn wall_types_with_text_cells_keep_the_id_column_unguarded_when_plain() {
    let output = ogs_wall::design(&ogs_wall::parse(S2).expect("S2 es válido")).expect("se diseña");
    let table = ogs_wall::csv::output_csv(&output);
    let lines: Vec<&str> = table.split("\r\n").collect();
    assert_eq!(lines[0], ogs_wall::csv::RETAINING_HEADER.join(","));
    assert!(lines[1].starts_with("rankine,"), "{}", lines[1]);
    assert!(lines[1].ends_with(","), "sin ángulo de cuña: celda vacía");
    assert_eq!(lines.len(), 5, "cabecera, tres casos y el final");
}

#[test]
fn s2_case_ids_are_the_english_texts_and_the_default_is_corresponding_states() {
    // MB-E15: los `id` del informe son los textos en inglés; las claves del oráculo no cambian.
    let r = report(S2);
    let ids: Vec<&str> = r["stability"]["cases"]
        .as_array()
        .expect("cases es una lista")
        .iter()
        .map(|c| c["id"].as_str().expect("id"))
        .collect();
    assert_eq!(
        ids,
        [
            "rankine",
            "coulomb_corresponding_states",
            "coulomb_wedge_without_adhesion"
        ]
    );
    assert_eq!(
        r["stability"]["default_case"],
        "coulomb_corresponding_states"
    );
}
