//! MB3-C, step 3: the section of the continuous wall (contract MB3 §C, MB3-E3), `anchored::section`, as a function.
//!
//! - `secant_pile`: `S = M·a / (r·f_y)` per profile (cm³) and the lightest profile of the catalog with `S_x ≥ S`, by the
//!   criterion of `S` of the 0.1 (`pile::section_modulus_required` and `pile::select_profile`). The 0.3 does not know the
//!   shaft diameter, so it does not check that the profile fits: `profile_fit_not_checked`; with no profile big enough,
//!   `profile` is `null` and the warning is `no_profile`;
//! - `sheet_pile`: `S` per metre of wall (cm³/m), no catalog;
//! - `diaphragm`: `{ m_design, shear_max }`, with `structural_design_not_covered`.

use ogs_wall::anchored::section::{self, Section};
use ogs_wall::catalog::{Profile, builtin_w_shapes};
use ogs_wall::model::{Catalog, Construction, Structure};
use ogs_wall::report::WarningCode;
use serde_json::{Value, json};

fn structure(catalog: Option<Catalog>) -> Structure {
    Structure {
        steel_yield: 345.0,
        allowable_ratio: 0.55,
        catalog,
    }
}

fn s_of(m: f64, fy: f64, r: f64) -> f64 {
    1000.0 * m / (r * fy)
}

fn as_json(s: &Section) -> Value {
    serde_json::to_value(s).expect("la sección se serializa")
}

fn codes(o: &section::Outcome) -> Vec<WarningCode> {
    o.warnings.iter().map(|w| w.code).collect()
}

#[test]
fn a_secant_pile_requires_m_times_a_over_r_fy() {
    let o = section::design(
        Construction::SecantPile,
        Some(2.5),
        &structure(None),
        80.0,
        120.0,
    );
    let Section::Secant(s) = &o.section else {
        panic!(
            "se esperaba la sección de un pilote secante: {:?}",
            o.section
        )
    };
    assert_eq!(s.m_design_profile, 80.0 * 2.5);
    let want = s_of(80.0 * 2.5, 345.0, 0.55);
    assert!((s.section_modulus_required - want).abs() <= 1e-12 * want);
    let profile = s.profile.as_ref().expect("hay un perfil");
    assert!(profile.section_modulus >= want);
    // The lightest one: every lighter profile of the catalog has S_x below S.
    for p in builtin_w_shapes()
        .iter()
        .filter(|p| p.section_modulus < profile.section_modulus)
    {
        assert!(p.section_modulus < want, "{} cabía", p.id);
    }
    assert_eq!(codes(&o), [WarningCode::ProfileFitNotChecked]);
}

#[test]
fn the_lightest_profile_changes_with_the_demand() {
    let catalog = builtin_w_shapes();
    for p in &catalog {
        // A demand just under the S_x of each profile picks that profile.
        let m = p.section_modulus * 0.999 * 0.55 * 345.0 / 1000.0;
        let o = section::design(
            Construction::SecantPile,
            Some(1.0),
            &structure(None),
            m,
            1.0,
        );
        let Section::Secant(s) = &o.section else {
            unreachable!()
        };
        assert_eq!(
            s.profile.as_ref().map(|q| q.id.as_str()),
            Some(p.id.as_str())
        );
    }
    // And just over the largest there is none.
    let top = catalog.last().unwrap().section_modulus;
    let o = section::design(
        Construction::SecantPile,
        Some(1.0),
        &structure(None),
        top * 1.001 * 0.55 * 345.0 / 1000.0,
        1.0,
    );
    let Section::Secant(s) = &o.section else {
        unreachable!()
    };
    assert!(s.profile.is_none());
    assert_eq!(codes(&o), [WarningCode::NoProfile]);
}

#[test]
fn the_profile_of_exactly_the_required_modulus_is_admitted() {
    // S_x ≥ S: equality passes.
    let p = Profile {
        id: "justo".into(),
        section_modulus: 1000.0,
        depth: 300.0,
        flange_width: 150.0,
    };
    let m = 1000.0 * 0.55 * 345.0 / 1000.0;
    let o = section::design(
        Construction::SecantPile,
        Some(1.0),
        &structure(Some(Catalog::Custom(vec![p]))),
        m,
        1.0,
    );
    let Section::Secant(s) = &o.section else {
        unreachable!()
    };
    assert_eq!(s.profile.as_ref().map(|q| q.id.as_str()), Some("justo"));
}

#[test]
fn the_catalog_is_searched_by_increasing_modulus_and_the_diagonal_is_not_checked() {
    let big = |id: &str, s: f64, d: f64, b: f64| Profile {
        id: id.into(),
        section_modulus: s,
        depth: d,
        flange_width: b,
    };
    // The lightest by S is "ancho", with a diagonal of 3 m: it is chosen, because the fit is not checked.
    let catalog = Catalog::Custom(vec![
        big("grande", 5000.0, 500.0, 200.0),
        big("ancho", 800.0, 2000.0, 2200.0),
        big("chico", 10.0, 100.0, 50.0),
    ]);
    let o = section::design(
        Construction::SecantPile,
        Some(1.0),
        &structure(Some(catalog)),
        s_of_inverse(500.0),
        1.0,
    );
    let Section::Secant(s) = &o.section else {
        unreachable!()
    };
    assert_eq!(s.profile.as_ref().map(|q| q.id.as_str()), Some("ancho"));
}

/// The `M` whose `S` is `s` with `f_y = 345` and `r = 0,55`.
fn s_of_inverse(s: f64) -> f64 {
    s * 0.55 * 345.0 / 1000.0
}

#[test]
fn a_sheet_pile_requires_the_modulus_per_metre() {
    let o = section::design(Construction::SheetPile, None, &structure(None), 150.0, 90.0);
    let Section::Sheet(s) = &o.section else {
        panic!("{:?}", o.section)
    };
    let want = s_of(150.0, 345.0, 0.55);
    assert!((s.section_modulus_required - want).abs() <= 1e-12 * want);
    assert!(o.warnings.is_empty(), "{:?}", o.warnings);
    assert_eq!(
        as_json(&o.section),
        json!({"section_modulus_required": s.section_modulus_required})
    );
}

#[test]
fn a_diaphragm_keeps_the_moment_and_the_shear_and_warns() {
    let o = section::design(Construction::Diaphragm, None, &structure(None), 150.0, 90.0);
    assert_eq!(
        as_json(&o.section),
        json!({"m_design": 150.0, "shear_max": 90.0})
    );
    assert_eq!(codes(&o), [WarningCode::StructuralDesignNotCovered]);
    assert_eq!(o.warnings[0].path, "structure");
}

#[test]
fn the_secant_section_serializes_a_null_profile_explicitly() {
    let o = section::design(
        Construction::SecantPile,
        Some(1.0),
        &structure(None),
        1.0e6,
        1.0,
    );
    let j = as_json(&o.section);
    assert!(j.as_object().unwrap().contains_key("profile") && j["profile"].is_null());
    assert_eq!(j["m_design_profile"], 1.0e6);
}

#[test]
fn the_warning_texts_are_in_spanish_and_name_the_figures() {
    let o = section::design(
        Construction::SecantPile,
        Some(1.0),
        &structure(None),
        s_of_inverse(1.0e4),
        1.0,
    );
    let w = &o.warnings[0];
    assert_eq!(w.code, WarningCode::NoProfile);
    assert_eq!(w.path, "structure.catalog");
    assert!(w.message.contains("10000"), "{}", w.message);
    let ok = section::design(
        Construction::SecantPile,
        Some(1.0),
        &structure(None),
        10.0,
        1.0,
    );
    assert_eq!(ok.warnings[0].code, WarningCode::ProfileFitNotChecked);
    assert!(ok.warnings[0].message.contains("diámetro"));
}
