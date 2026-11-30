//! Piles (contract MB-17 to MB-22, §2.3): section modulus, profile selection and Broms embedment with and without
//! active pressure.
//!
//! Published values of FHWA-IF-99-015 (O1) are literals with the tolerance of §6.2. The S1 regression (O4) reads the
//! fixture `tests/data/oraculo_mb.json`; nothing is copied by hand. Pressures and moments come from the fixture; this
//! file does not call the pressure functions except the Rankine coefficients (amendment MB-E2).

use ogs_wall::catalog::{self, Profile};
use ogs_wall::num;
use ogs_wall::pile;
use ogs_wall::pressure::{rankine_ka, rankine_kp};
use serde_json::Value;

const FIXTURE: &str = include_str!("data/oraculo_mb.json");

/// Tolerance of the S1 regression (§6.2, O4).
const TOL: f64 = 1e-9;

/// Inputs of S1 (§3, caso sintético S1) that the pile checks use.
const H: f64 = 8.0;
/// Surcharge of S1, kPa (MB-E16 point 4: it enters the active pressure below the excavation).
const Q: f64 = 10.0;
const B: f64 = 0.6;
const GAMMA1: f64 = 19.0;
const GAMMA2: f64 = 20.0;
const PHI2: f64 = 36.0;
const FS_PASSIVE: f64 = 1.5;
const STEP_D: f64 = 0.5;
const FY: f64 = 345.0;
const RATIO: f64 = 0.55;
const CLEARANCE: f64 = 0.05;

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("el fixture es JSON")
}

/// Relative comparison against the reference `b`.
fn close(a: f64, b: f64, rel: f64) -> bool {
    (a - b).abs() <= rel * b.abs()
}

/// Node at `path` (object keys); `Value::Null` when a key is missing.
fn at<'a>(v: &'a Value, path: &[&str]) -> &'a Value {
    path.iter().fold(v, |node, key| &node[*key])
}

/// Number at `path`; panics with the path when it is missing.
fn num(v: &Value, path: &[&str]) -> f64 {
    at(v, path)
        .as_f64()
        .unwrap_or_else(|| panic!("se esperaba un número en {path:?}"))
}

/// Rows `alternativas` of the S1 block.
fn s1_rows(root: &Value) -> Vec<Value> {
    at(root, &["sintetico_s1", "alternativas"])
        .as_array()
        .expect("alternativas es un arreglo")
        .clone()
}

// --- MB-17: section modulus -----------------------------------------------------------------------------------------

#[test]
fn section_modulus_follows_mb17_formula() {
    // S = 1000·M / (r·f_y) in cm³, with M in kN·m and f_y in MPa.
    let s = pile::section_modulus_required(100.0, 345.0, 0.55);
    assert!(close(s, 1000.0 * 100.0 / (0.55 * 345.0), 1e-12), "S = {s}");
}

#[test]
fn section_modulus_fhwa_grade_50_matches_published() {
    // FHWA example 1: M = M_máx · 2,5 with M_máx = max(M₁, M₂₃) from the fixture (75,688… kN·m per metre).
    let root = fixture();
    let comparison = &root["fhwa_ejemplo_1"]["comparacion"];
    let m_max = num(comparison, &["M1", "calculado"]).max(num(comparison, &["M23", "calculado"]));
    let s_req = pile::section_modulus_required(m_max * 2.5, 345.0, 0.55);
    // 0,001001 m³ = 1001 cm³ (publicado, 1 %).
    assert!(
        close(s_req, 1001.0, 0.01),
        "S_req = {s_req} cm³, publicado 1001 cm³"
    );
}

#[test]
fn section_modulus_fhwa_grade_36_matches_published() {
    let root = fixture();
    let comparison = &root["fhwa_ejemplo_1"]["comparacion"];
    let m_max = num(comparison, &["M1", "calculado"]).max(num(comparison, &["M23", "calculado"]));
    let s_req = pile::section_modulus_required(m_max * 2.5, 248.0, 0.55);
    // 0,001393 m³ = 1393 cm³ (publicado, 1 %).
    assert!(
        close(s_req, 1393.0, 0.01),
        "S_req = {s_req} cm³, publicado 1393 cm³"
    );
}

// --- MB-19 and MB-20: Broms ------------------------------------------------------------------------------------------

#[test]
fn rankine_coefficients_of_s1_match_fixture() {
    // Sanity of the coefficients the Broms formulas use (MB-1, amendment MB-E2).
    let root = fixture();
    let presiones = &root["sintetico_s1"]["presiones"];
    assert!(close(rankine_ka(PHI2), num(presiones, &["Ka2"]), TOL));
    assert!(close(rankine_kp(PHI2), num(presiones, &["Kp2"]), TOL));
}

#[test]
fn broms_with_active_pressure_matches_fixture_on_s1() {
    let root = fixture();
    let inicial = &root["sintetico_s1"]["inicial"];
    let r_pile = num(inicial, &["R_pila"]);
    let d = pile::broms(r_pile, B, GAMMA1, H, Q, GAMMA2, PHI2, FS_PASSIVE, true);
    let expected = num(inicial, &["D_min"]);
    assert!(close(d, expected, TOL), "D_min = {d}, fixture {expected}");
}

#[test]
fn broms_without_active_pressure_matches_fixture_on_s1() {
    let root = fixture();
    let inicial = &root["sintetico_s1"]["inicial_broms_clase"];
    let r_pile = num(inicial, &["R_pila"]);
    let d = pile::broms(r_pile, B, GAMMA1, H, Q, GAMMA2, PHI2, FS_PASSIVE, false);
    let expected = num(inicial, &["D_min"]);
    assert!(
        close(d, expected, TOL),
        "D_min sin activo = {d}, fixture {expected}"
    );
}

#[test]
fn broms_with_active_pressure_satisfies_mb19_residual() {
    // (3·K_P/FS)·γ₂·b·D²/2 − (R·s + b·K_A·((γ₁·H + q)·D + γ₂·D²/2)) = 0, relative to R·s (MB-E16 point 4).
    let root = fixture();
    let r_pile = num(&root["sintetico_s1"]["inicial"], &["R_pila"]);
    let d = pile::broms(r_pile, B, GAMMA1, H, Q, GAMMA2, PHI2, FS_PASSIVE, true);
    let ka = rankine_ka(PHI2);
    let kp = rankine_kp(PHI2);
    let residual = (3.0 * kp / FS_PASSIVE) * GAMMA2 * B * d * d / 2.0
        - (r_pile + B * ka * ((GAMMA1 * H + Q) * d + GAMMA2 * d * d / 2.0));
    assert!(residual.abs() <= TOL * r_pile, "residuo MB-19 = {residual}");
}

#[test]
fn broms_without_active_pressure_satisfies_mb20_residual() {
    // 1,5·K_P·γ₂·b·D²/FS − R·s = 0, relative to R·s.
    let root = fixture();
    let r_pile = num(&root["sintetico_s1"]["inicial_broms_clase"], &["R_pila"]);
    let d = pile::broms(r_pile, B, GAMMA1, H, Q, GAMMA2, PHI2, FS_PASSIVE, false);
    let kp = rankine_kp(PHI2);
    let residual = 1.5 * kp * GAMMA2 * B * d * d / FS_PASSIVE - r_pile;
    assert!(residual.abs() <= TOL * r_pile, "residuo MB-20 = {residual}");
}

#[test]
fn broms_fs_at_minimum_embedment_equals_factor_of_safety() {
    // By construction of MB-19 and MB-20, the factor of safety of the minimum embedment is FS_p.
    let root = fixture();
    let r_pile = num(&root["sintetico_s1"]["inicial"], &["R_pila"]);
    let d_active = pile::broms(r_pile, B, GAMMA1, H, Q, GAMMA2, PHI2, FS_PASSIVE, true);
    let fs_active = pile::broms_fs(d_active, r_pile, B, GAMMA1, H, Q, GAMMA2, PHI2, true);
    assert!(
        close(fs_active, FS_PASSIVE, TOL),
        "FS con activo = {fs_active}"
    );

    let d_plain = pile::broms(r_pile, B, GAMMA1, H, Q, GAMMA2, PHI2, FS_PASSIVE, false);
    let fs_plain = pile::broms_fs(d_plain, r_pile, B, GAMMA1, H, Q, GAMMA2, PHI2, false);
    assert!(
        close(fs_plain, FS_PASSIVE, TOL),
        "FS sin activo = {fs_plain}"
    );
}

#[test]
fn broms_fs_of_adopted_embedment_matches_fixture_with_and_without_active() {
    let root = fixture();
    let inicial = &root["sintetico_s1"]["inicial"];
    let sin_activo = &root["sintetico_s1"]["inicial_broms_clase"];
    let d_adopted = num(inicial, &["D_adoptado"]);

    let fs_active = pile::broms_fs(
        d_adopted,
        num(inicial, &["R_pila"]),
        B,
        GAMMA1,
        H,
        Q,
        GAMMA2,
        PHI2,
        true,
    );
    let expected_active = num(inicial, &["FS_D_adoptado"]);
    assert!(
        close(fs_active, expected_active, TOL),
        "FS adoptado = {fs_active}"
    );

    let fs_plain = pile::broms_fs(
        num(sin_activo, &["D_adoptado"]),
        num(sin_activo, &["R_pila"]),
        B,
        GAMMA1,
        H,
        Q,
        GAMMA2,
        PHI2,
        false,
    );
    let expected_plain = num(sin_activo, &["FS_D_adoptado"]);
    assert!(
        close(fs_plain, expected_plain, TOL),
        "FS adoptado sin activo = {fs_plain}"
    );
}

#[test]
fn broms_minimum_embedment_grows_with_spacing_on_s1() {
    // The nine spacings of S1 (2,0 to 3,6 m every 0,2 m) give R·s and D_mín strictly increasing with s.
    let root = fixture();
    let r = num(&root["sintetico_s1"]["presiones"], &["R"]);
    let spacings = num::grid(2.0, 3.6, 0.2).expect("la grilla de S1 es válida");
    assert_eq!(spacings.len(), 9);

    let mut previous_rs = f64::NEG_INFINITY;
    let mut previous_d = f64::NEG_INFINITY;
    for s in spacings {
        let rs = r * s;
        let d = pile::broms(rs, B, GAMMA1, H, Q, GAMMA2, PHI2, FS_PASSIVE, true);
        assert!(rs > previous_rs, "R·s no crece en s = {s}");
        assert!(
            d > previous_d,
            "D_mín no crece en s = {s}: {d} <= {previous_d}"
        );
        previous_rs = rs;
        previous_d = d;
    }
}

// --- MB-18: profile selection ----------------------------------------------------------------------------------------

#[test]
fn profile_of_s1_initial_design_is_w16x26() {
    let root = fixture();
    let inicial = &root["sintetico_s1"]["inicial"];
    let catalog = catalog::builtin_w_shapes();
    let found = pile::select_profile(num(inicial, &["S_req_cm3"]), B, CLEARANCE, &catalog)
        .expect("el diseño inicial de S1 tiene perfil");
    assert_eq!(found.id, "W16x26");
    assert!(close(found.section_modulus, num(inicial, &["Sx_cm3"]), TOL));
}

#[test]
fn profile_accepts_section_modulus_equal_to_requirement() {
    // S_x ≥ S_req: a profile whose S_x equals the requirement is admitted.
    let catalog = catalog::builtin_w_shapes();
    let found = pile::select_profile(catalog[0].section_modulus, B, CLEARANCE, &catalog)
        .expect("el perfil de S_x igual al requerido se admite");
    assert_eq!(found.id, "W16x26");
}

#[test]
fn profile_diagonal_limit_is_inclusive_on_the_clear_bore() {
    // Limit (b − 2·holgura)·1000 = 500 mm. A diagonal of 500 mm fits; 501 mm does not.
    let fits = vec![Profile {
        id: "limite".to_string(),
        section_modulus: 100.0,
        depth: 500.0,
        flange_width: 0.0,
    }];
    assert!(pile::select_profile(50.0, B, CLEARANCE, &fits).is_some());

    let too_big = vec![Profile {
        id: "fuera".to_string(),
        section_modulus: 100.0,
        depth: 501.0,
        flange_width: 0.0,
    }];
    assert!(pile::select_profile(50.0, B, CLEARANCE, &too_big).is_none());
}

#[test]
fn no_profile_when_section_modulus_requirement_is_too_high() {
    let catalog = catalog::builtin_w_shapes();
    assert!(pile::select_profile(2000.0, B, CLEARANCE, &catalog).is_none());
}

#[test]
fn no_profile_when_the_bore_cannot_hold_any_shape() {
    // Bore 0,40 m: limit 300 mm; the smallest diagonal of the built-in catalog is about 390 mm.
    let catalog = catalog::builtin_w_shapes();
    assert!(pile::select_profile(500.0, 0.40, CLEARANCE, &catalog).is_none());
}

#[test]
fn own_catalog_is_searched_in_the_order_received() {
    // Both profiles admit S_req = 500 cm³ and the bore; the first one received wins.
    let builtin = catalog::builtin_w_shapes();
    let mut reversed = builtin.clone();
    reversed.reverse();

    let first_reversed = pile::select_profile(500.0, B, CLEARANCE, &reversed).expect("hay perfil");
    assert_eq!(first_reversed.id, "W18x40");

    let first_builtin = pile::select_profile(500.0, B, CLEARANCE, &builtin).expect("hay perfil");
    assert_eq!(first_builtin.id, "W16x26");
}

// --- S1 complete: the 45 alternatives of the fixture ----------------------------------------------------------------

#[test]
fn s1_pile_columns_of_all_45_alternatives_match_fixture() {
    let root = fixture();
    let presiones = &root["sintetico_s1"]["presiones"];
    let r = num(presiones, &["R"]);
    let m_max = num(presiones, &["Mmax"]);
    let rows = s1_rows(&root);
    assert_eq!(rows.len(), 45);

    let catalog = catalog::builtin_w_shapes();
    for (i, row) in rows.iter().enumerate() {
        let s = num(row, &["s"]);
        let m_pile = m_max * s;
        let r_pile = r * s;
        assert!(
            close(r_pile, num(row, &["R_pila"]), TOL),
            "fila {i}: R_pila"
        );

        let s_req = pile::section_modulus_required(m_pile, FY, RATIO);
        assert!(
            close(s_req, num(row, &["S_req_cm3"]), TOL),
            "fila {i}: S_req_cm3 = {s_req}"
        );

        let d_min = pile::broms(r_pile, B, GAMMA1, H, Q, GAMMA2, PHI2, FS_PASSIVE, true);
        assert!(
            close(d_min, num(row, &["D_min"]), TOL),
            "fila {i}: D_min = {d_min}"
        );

        let d_adopted = num::ceil_step(d_min, STEP_D);
        assert!(
            close(d_adopted, num(row, &["D_adoptado"]), TOL),
            "fila {i}: D_adoptado"
        );
        let fs = pile::broms_fs(d_adopted, r_pile, B, GAMMA1, H, Q, GAMMA2, PHI2, true);
        assert!(
            close(fs, num(row, &["FS_D_adoptado"]), TOL),
            "fila {i}: FS_D_adoptado = {fs}"
        );

        let found = pile::select_profile(s_req, B, CLEARANCE, &catalog);
        match at(row, &["perfil"]) {
            Value::Null => assert!(found.is_none(), "fila {i}: el fixture no trae perfil"),
            Value::String(id) => {
                let profile =
                    found.unwrap_or_else(|| panic!("fila {i}: sin perfil, el fixture trae {id}"));
                assert_eq!(&profile.id, id, "fila {i}: perfil");
                assert!(
                    close(profile.section_modulus, num(row, &["Sx_cm3"]), TOL),
                    "fila {i}: Sx_cm3"
                );
            }
            other => panic!("fila {i}: perfil inesperado {other:?}"),
        }
    }
}
