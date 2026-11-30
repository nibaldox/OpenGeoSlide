//! Private regression of the second part of the MB block (contract P2.7, same design as §6.3). Ignored unless
//! `OGS_MB2_PRIVADO` names the manifest.
//!
//! This file holds no figure, name or datum of the case. The manifest, outside the repository, gives the oracle, its
//! block, the two documents (`muro` and `tablestaca`) and the key of the block for each section of the report
//! (`muro`, `sismo` and `tablestaca`). Every expected value is read from the oracle, with the keys of the
//! correspondence of P2.6 (the ones `tests/mb2_report.rs` uses with the public fixture).
//!
//! Run it with `OGS_MB2_PRIVADO=<manifest> cargo test -p ogs-wall --release --test mb2_private -- --ignored`.

use std::path::{Path, PathBuf};

use serde_json::Value;

/// Relative tolerance of every magnitude (P2.7), and the absolute floor that covers the zeros.
const REL: f64 = 1e-9;
const FLOOR: f64 = 1e-12;

/// Oracle part → part of the report (P2.3, MV-1).
const WEIGHT_PARTS: [(&str, &str); 4] = [
    ("vastago", "stem"),
    ("losa", "base"),
    ("llave", "key"),
    ("suelo_sobre_talon", "soil_over_heel"),
];

/// Oracle key → field of `stability.coefficients` (P2.6).
const COEFFICIENTS: [(&str, &str); 8] = [
    ("K_A_rankine", "ka_rankine"),
    ("K_P_rankine", "kp_rankine"),
    ("K_A_coulomb", "ka_coulomb"),
    ("K_P_coulomb", "kp_coulomb"),
    ("K_Ph_coulomb", "kph_coulomb"),
    ("delta_activo", "delta_active"),
    ("delta_base", "delta_base"),
    (
        "adhesion_estados_correspondientes",
        "adhesion_corresponding_states",
    ),
];

/// Oracle case → `id` of the case in the report (P2.3 and MB-E15).
const CASES: [(&str, &str); 3] = [
    ("rankine", "rankine"),
    (
        "coulomb_estados_correspondientes",
        "coulomb_corresponding_states",
    ),
    (
        "coulomb_cuna_sin_adhesion",
        "coulomb_wedge_without_adhesion",
    ),
];

/// Oracle key → field of a case of the report (P2.6).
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

/// Oracle key → field of the `sheet_pile` block of the report (P2.6, `tablestaca`; `largo_total` with no increase).
const SHEET_FIELDS: [(&str, &str); 22] = [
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

// --- helpers ---------------------------------------------------------------------------------------------------------

fn read_json(path: &Path) -> Value {
    let text = std::fs::read_to_string(path)
        .unwrap_or_else(|e| panic!("no se lee {}: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("no es JSON {}: {e}", path.display()))
}

/// A text field of the manifest or the oracle.
fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key]
        .as_str()
        .unwrap_or_else(|| panic!("se esperaba texto en «{key}»"))
}

fn number(v: &Value, what: &str) -> f64 {
    v.as_f64()
        .unwrap_or_else(|| panic!("{what}: se esperaba un número, llegó {v}"))
}

/// The actual value agrees with the expected one within 1e-9 relative (1e-12 absolute for the zeros). `null` only
/// against `null`.
fn same(actual: &Value, expected: &Value, what: &str) {
    if expected.is_null() || actual.is_null() {
        assert!(
            expected.is_null() && actual.is_null(),
            "{what}: {actual} frente a {expected}"
        );
        return;
    }
    let (a, e) = (number(actual, what), number(expected, what));
    let tol = (REL * e.abs()).max(FLOOR);
    assert!((a - e).abs() <= tol, "{what}: {a} frente a {e}");
}

/// The report of a document, as `design_json` writes it, read back as JSON.
fn report(text: &str) -> Value {
    let out =
        ogs_wall::design_json(text).unwrap_or_else(|e| panic!("el documento debe diseñarse: {e}"));
    serde_json::from_str(&out).expect("el informe es JSON")
}

/// The case of the report with this `id`.
fn case<'a>(stability: &'a Value, id: &str) -> &'a Value {
    stability["cases"]
        .as_array()
        .expect("cases es una lista")
        .iter()
        .find(|c| c["id"].as_str() == Some(id))
        .unwrap_or_else(|| panic!("falta el caso {id} en el informe"))
}

// --- the wall: stability and seismic ---------------------------------------------------------------------------------

fn compare_stability(st: &Value, block: &Value) {
    let geometry = &st["geometry"];
    same(&st["total_weight"], &block["W"], "W");
    same(&st["resisting_moment_of_weights"], &block["M_W"], "M_W");
    same(&geometry["b"], &block["B"], "B");
    same(&geometry["h"], &block["H"], "H");
    same(&geometry["passive_depth"], &block["D_pasivo"], "D_pasivo");

    // MV-1: each part of the wall with its weight and its arm.
    let parts = block["pesos"].as_array().expect("pesos es una lista");
    let rows = st["weights"].as_array().expect("weights es una lista");
    assert_eq!(rows.len(), parts.len(), "número de partes del muro");
    for item in parts {
        let part = text(item, "parte");
        let (_, ours) = WEIGHT_PARTS
            .iter()
            .find(|(theirs, _)| *theirs == part)
            .unwrap_or_else(|| panic!("parte del oráculo sin correspondencia: {part}"));
        let row = rows
            .iter()
            .find(|r| r["part"].as_str() == Some(ours))
            .unwrap_or_else(|| panic!("falta la parte {ours} en el informe"));
        same(&row["weight"], &item["W"], &format!("peso de {part}"));
        same(&row["arm"], &item["brazo"], &format!("brazo de {part}"));
    }

    let c = &st["coefficients"];
    for (oracle_key, field) in COEFFICIENTS {
        same(&c[field], &block[oracle_key], field);
    }

    // The three cases of P2.6, with their passive wedge (MV-4b) and the surcharge when the oracle writes it.
    for (oracle_id, report_id) in CASES {
        let expected = &block[oracle_id];
        let actual = case(st, report_id);
        for (oracle_key, field) in CASE_FIELDS {
            same(
                &actual[field],
                &expected[oracle_key],
                &format!("{report_id}.{field}"),
            );
        }
        if let Some(q) = expected.get("PQ_h") {
            same(
                &actual["surcharge_h"],
                q,
                &format!("{report_id}.surcharge_h"),
            );
        }
        if let Some(q) = expected.get("PQ_v") {
            same(
                &actual["surcharge_v"],
                q,
                &format!("{report_id}.surcharge_v"),
            );
        }
    }
    same(
        &case(st, "coulomb_wedge_without_adhesion")["wedge_angle"],
        &block["cuna_pasiva"]["sin_adhesion"]["theta"],
        "theta de la cuña sin adhesión",
    );
}

/// The seismic sweep (`sismo` section): inputs of the block, static thrust, limit and each row (P2.6, EM-4 to EM-6).
fn compare_seismic(s: &Value, block: &Value) {
    let inputs = &block["entradas"];
    same(&s["height"], &inputs["H"], "H del sismo");
    same(&s["delta"], &inputs["delta"], "δ del sismo");
    same(&s["kv"], &inputs["kv"], "k_v");
    same(&s["static_thrust"], &block["PA_coulomb"], "P_A");
    same(&s["kh_limit"], &block["kh_limite"], "k_h,límite");

    let rows = s["rows"].as_array().expect("rows es una lista");
    let filas = block["filas"].as_array().expect("filas es una lista");
    assert_eq!(rows.len(), filas.len(), "una fila por k_h");
    for (i, (row, f)) in rows.iter().zip(filas).enumerate() {
        let what = format!("fila {i}");
        same(&row["kh"], &f["kh"], &what);
        same(&row["psi"], &f["psi"], &what);
        same(&row["kae"], &f["KAE"], &what);
        same(&row["pae"], &f["PAE"], &what);
        same(&row["delta_pae"], &f["dPAE"], &what);
        same(&row["delta_pae_horizontal"], &f["dPAE_horizontal"], &what);
        same(
            &row["delta_pae_seed_whitman"],
            &f["dPAE_seed_whitman"],
            &what,
        );
    }
}

// --- the sheet pile --------------------------------------------------------------------------------------------------

/// The `sheet_pile` block of the report against the oracle's `tablestaca` block (P2.4 and P2.6), with its diagram and
/// the residuals of TV-9 checked against zero in the scale of the report.
fn compare_sheet(sp: &Value, block: &Value) {
    for (oracle_key, field) in SHEET_FIELDS {
        same(&sp[field], &block[oracle_key], field);
    }
    let inputs = &block["entradas"];
    same(&sp["l1"], &inputs["L1"], "L1");
    same(&sp["l2"], &inputs["L2"], "L2");

    let diagram = block["diagrama"].as_array().expect("diagrama es una lista");
    let ours = sp["diagram"].as_array().expect("diagram es una lista");
    assert_eq!(ours.len(), diagram.len(), "número de puntos del diagrama");
    for (i, (p, q)) in ours.iter().zip(diagram).enumerate() {
        same(&p[0], &q[0], &format!("diagrama[{i}].z"));
        same(&p[1], &q[1], &format!("diagrama[{i}].p"));
    }

    // TV-9: the residuals are null within 1e-9 of the magnitudes of the report.
    let res = &sp["residuals"];
    let (p, depth, m_max) = (
        number(&sp["p"], "P"),
        number(&sp["total_length"], "largo"),
        number(&sp["max_moment"], "M máx"),
    );
    assert!(
        number(&res["force"], "fuerza").abs() <= 1e-9 * p,
        "residuo de la fuerza"
    );
    assert!(
        number(&res["moment_at_toe"], "momento").abs() <= 1e-9 * p * depth,
        "residuo del momento al pie"
    );
    assert!(
        number(&res["shear_at_max_moment"], "corte").abs() <= 1e-9 * p,
        "residuo del corte"
    );
    assert!(
        number(&res["max_moment_integrated"], "M integrado").abs() <= 1e-9 * m_max,
        "M integrado frente a M máx"
    );
}

// --- the regression --------------------------------------------------------------------------------------------------

#[test]
#[ignore = "requiere OGS_MB2_PRIVADO"]
fn regresion_privada_de_la_parte_2() {
    let manifest_path = PathBuf::from(
        std::env::var("OGS_MB2_PRIVADO").expect("OGS_MB2_PRIVADO debe apuntar al manifiesto"),
    );
    let manifest = read_json(&manifest_path);
    // The paths of the manifest are relative to its folder.
    let folder = manifest_path.parent().unwrap_or(Path::new("."));
    let oracle = read_json(&folder.join(text(&manifest, "oraculo")));
    let block = &oracle[text(&manifest, "bloque")];
    let sections = &manifest["secciones"];
    let read_doc = |key: &str| {
        let path = folder.join(text(&manifest["documentos"], key));
        std::fs::read_to_string(&path)
            .unwrap_or_else(|e| panic!("no se lee el documento {key}: {e}"))
    };

    // 1. The cantilever wall: the stability and the seismic sweep come from the same report.
    let muro = report(&read_doc("muro"));
    assert_eq!(muro["wall_type"], "cantilever_retaining", "tipo del muro");
    compare_stability(&muro["stability"], &block[text(sections, "muro")]);
    compare_seismic(&muro["seismic"], &block[text(sections, "sismo")]);

    // 2. The cantilever sheet pile.
    let tablestaca = report(&read_doc("tablestaca"));
    assert_eq!(
        tablestaca["wall_type"], "cantilever_sheet_pile",
        "tipo de la tablestaca"
    );
    compare_sheet(
        &tablestaca["sheet_pile"],
        &block[text(sections, "tablestaca")],
    );
}
