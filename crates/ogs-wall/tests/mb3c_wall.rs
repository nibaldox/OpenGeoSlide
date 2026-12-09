//! MB3-C, step 4: the `wall` block, dispatch and warnings of `anchored_wall` through `design_json` (contract MB3 §3, §C,
//! MB3-E3). The section as a function is tested in `mb3c_section.rs`.
//!
//! - `secant_pile` with `structure`: `S = m_design_profile / (r·f_y)` and the lightest profile of the catalog with
//!   `S_x ≥ S`; `profile_fit_not_checked` (the 0.3 does not know the shaft diameter) or, with no profile, `no_profile`;
//! - `sheet_pile` with `structure`: the `S` per metre, no catalog;
//! - `diaphragm` with `structure`: `{ m_design, shear_max }` and `structural_design_not_covered`;
//! - without `structure`: `section` is `null`;
//! - `structural_checks_not_covered` always comes out (MB3-E5); with a section (`secant_pile` and `sheet_pile`) it has the
//!   text of E5;
//! - `continuous_beam_uplift` when a reaction of the beam is negative.

use ogs_wall::design_json;
use serde_json::{Value, json};

const BASE: &str = include_str!("data/mb3a_base.ogw.json");

fn edit(mutate: impl FnOnce(&mut Value)) -> Value {
    let mut doc: Value = serde_json::from_str(BASE).expect("el ejemplo es JSON");
    mutate(&mut doc);
    doc
}

fn report(doc: &Value) -> Value {
    let text = serde_json::to_string(doc).expect("se serializa");
    let out = design_json(&text).unwrap_or_else(|e| panic!("el documento se diseña: {e}"));
    serde_json::from_str(&out).expect("el informe es JSON")
}

fn keys(value: &Value) -> Vec<&str> {
    let mut keys: Vec<&str> = value
        .as_object()
        .expect("es un objeto")
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort_unstable();
    keys
}

fn codes(report: &Value) -> Vec<String> {
    report["warnings"]
        .as_array()
        .expect("warnings es un arreglo")
        .iter()
        .map(|w| w["code"].as_str().expect("code").to_string())
        .collect()
}

fn num(v: &Value) -> f64 {
    v.as_f64().expect("es un número")
}

fn close(a: f64, b: f64, tol: f64) {
    assert!(
        (a - b).abs() <= tol * b.abs().max(1.0),
        "{a} ≠ {b} (tolerancia relativa {tol})"
    );
}

/// The built-in W shapes: `(id, S_x in³)` of the AISC Shapes Database v16.0, in increasing S.
const W_SHAPES: [(&str, f64); 5] = [
    ("W16x26", 38.4),
    ("W14x30", 42.0),
    ("W16x31", 47.2),
    ("W18x35", 57.6),
    ("W18x40", 68.4),
];
const CM3_PER_IN3: f64 = 2.54 * 2.54 * 2.54;

#[test]
fn the_wall_block_has_the_fields_of_the_contract() {
    let r = report(&edit(|_| {}));
    assert_eq!(
        keys(&r),
        [
            "assumptions",
            "document_version",
            "engine",
            "loads",
            "pressure",
            "rows",
            "wall",
            "wall_type",
            "warnings"
        ]
    );
    let w = &r["wall"];
    assert_eq!(
        keys(w),
        [
            "beam",
            "m_design",
            "m_design_profile",
            "moments",
            "section",
            "shear_max"
        ]
    );
    assert_eq!(
        keys(&w["beam"]),
        [
            "m_max",
            "m_support",
            "reactions",
            "shear_max",
            "sum_reactions",
            "uplift",
            "z_m_max"
        ]
    );
    assert_eq!(
        keys(&w["moments"]),
        [
            "m1_cantilever",
            "m_max_beam",
            "m_max_hinge",
            "pl2_10_envelope",
            "z_m_max_hinge"
        ]
    );
    // The design moment is the beam's, per metre; `shear_max` is the beam's.
    assert_eq!(w["m_design"], w["beam"]["m_max"]);
    assert_eq!(w["moments"]["m_max_beam"], w["beam"]["m_max"]);
    assert_eq!(w["shear_max"], w["beam"]["shear_max"]);
    assert_eq!(w["beam"]["reactions"].as_array().unwrap().len(), 4);
    assert_eq!(w["beam"]["m_support"].as_array().unwrap().len(), 4);
}

#[test]
fn the_beam_of_the_report_is_in_equilibrium_with_the_load() {
    let r = report(&edit(|_| {}));
    let total = num(&r["loads"]["total_resultant"]);
    close(num(&r["wall"]["beam"]["sum_reactions"]), total, 1e-9);
    let reactions: Vec<f64> = r["wall"]["beam"]["reactions"]
        .as_array()
        .unwrap()
        .iter()
        .map(num)
        .collect();
    close(reactions.iter().sum::<f64>(), total, 1e-9);
    // M(H) = 0: the last support is the seal.
    let last = num(r["wall"]["beam"]["m_support"]
        .as_array()
        .unwrap()
        .last()
        .unwrap());
    assert!(last.abs() <= 1e-9 * total.max(1.0) * 10.0, "M(H) = {last}");
    // The moment at the first row is the cantilever one.
    close(
        num(&r["wall"]["beam"]["m_support"][0]),
        num(&r["wall"]["moments"]["m1_cantilever"]),
        1e-12,
    );
}

#[test]
fn a_secant_pile_gets_the_required_modulus_and_the_lightest_profile() {
    let r = report(&edit(|_| {}));
    let w = &r["wall"];
    let a = 2.5;
    let m = num(&w["m_design"]);
    close(num(&w["m_design_profile"]), m * a, 1e-15);
    let s_req = 1000.0 * m * a / (0.55 * 345.0);
    let section = &w["section"];
    assert_eq!(
        keys(section),
        ["m_design_profile", "profile", "section_modulus_required"]
    );
    close(num(&section["section_modulus_required"]), s_req, 1e-12);
    close(num(&section["m_design_profile"]), m * a, 1e-15);
    // The lightest profile with S_x ≥ S: by the table, independently.
    let expected = W_SHAPES
        .iter()
        .find(|(_, sx)| sx * CM3_PER_IN3 >= s_req)
        .map(|(id, _)| *id);
    match expected {
        Some(id) => {
            assert_eq!(section["profile"]["id"], id);
            assert!(num(&section["profile"]["section_modulus"]) >= s_req);
        }
        None => assert!(section["profile"].is_null()),
    }
    // The fit is not checked, and the generic warning stays with the text of a section (MB3-E5).
    let c = codes(&r);
    if expected.is_some() {
        assert!(c.contains(&"profile_fit_not_checked".to_string()), "{c:?}");
        assert!(!c.contains(&"no_profile".to_string()));
    }
    assert!(
        c.contains(&"structural_checks_not_covered".to_string()),
        "{c:?}"
    );
}

#[test]
fn each_profile_of_the_built_in_catalog_is_chosen_when_it_is_the_lightest_that_fits() {
    // Scale the surcharge's coefficient away: a strong, dry, single-row wall whose M scales with the spacing `a`.
    // The chosen profile follows `a` and the moment of the beam: the lightest S_x ≥ S for each of them.
    let mut seen: Vec<String> = Vec::new();
    for a in [0.4, 0.6, 0.8, 1.0, 1.3, 1.7, 2.2, 3.0] {
        let r = report(&edit(|d| d["wall"]["profile_spacing"] = json!(a)));
        let s = &r["wall"]["section"];
        let s_req = 1000.0 * num(&r["wall"]["m_design"]) * a / (0.55 * 345.0);
        close(num(&s["section_modulus_required"]), s_req, 1e-12);
        let expected = W_SHAPES.iter().find(|(_, sx)| sx * CM3_PER_IN3 >= s_req);
        match expected {
            Some((id, _)) => {
                assert_eq!(s["profile"]["id"], *id, "a = {a}, S = {s_req}");
                seen.push(id.to_string());
            }
            None => {
                assert!(s["profile"].is_null(), "a = {a}, S = {s_req}");
                assert!(codes(&r).contains(&"no_profile".to_string()));
            }
        }
    }
    seen.sort();
    seen.dedup();
    assert!(seen.len() >= 2, "el barrido no cambia de perfil: {seen:?}");
}

#[test]
fn without_a_profile_big_enough_the_profile_is_null_and_no_profile_warns() {
    let r = report(&edit(|d| {
        d["ground"]["surcharge"] = json!({"pressure": 400.0, "coefficient": "k0"});
    }));
    assert!(r["wall"]["section"]["profile"].is_null());
    assert!(
        r["wall"]["section"]["section_modulus_required"]
            .as_f64()
            .unwrap()
            > 68.4 * CM3_PER_IN3
    );
    let c = codes(&r);
    assert!(c.contains(&"no_profile".to_string()), "{c:?}");
    assert!(!c.contains(&"profile_fit_not_checked".to_string()), "{c:?}");
    let w = r["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["code"] == "no_profile")
        .unwrap();
    assert_eq!(w["path"], "structure.catalog");
}

#[test]
fn a_custom_catalog_is_searched_by_increasing_modulus_whatever_its_order() {
    let r = report(&edit(|d| {
        d["structure"]["catalog"] = json!([
            {"id": "grande", "section_modulus": 5000.0, "depth": 500.0, "flange_width": 200.0},
            {"id": "chico", "section_modulus": 10.0, "depth": 100.0, "flange_width": 50.0},
            {"id": "medio", "section_modulus": 1500.0, "depth": 300.0, "flange_width": 150.0}
        ]);
    }));
    let s_req = num(&r["wall"]["section"]["section_modulus_required"]);
    let expected = if s_req <= 10.0 {
        "chico"
    } else if s_req <= 1500.0 {
        "medio"
    } else {
        "grande"
    };
    assert_eq!(
        r["wall"]["section"]["profile"]["id"], expected,
        "S = {s_req}"
    );
}

#[test]
fn a_sheet_pile_gets_the_modulus_per_metre_and_no_catalog() {
    let r = report(&edit(|d| {
        d["wall"]["construction"] = json!("sheet_pile");
        d["wall"].as_object_mut().unwrap().remove("profile_spacing");
        d["structure"].as_object_mut().unwrap().remove("catalog");
    }));
    let w = &r["wall"];
    assert!(w["m_design_profile"].is_null());
    assert_eq!(keys(&w["section"]), ["section_modulus_required"]);
    close(
        num(&w["section"]["section_modulus_required"]),
        1000.0 * num(&w["m_design"]) / (0.55 * 345.0),
        1e-12,
    );
    let c = codes(&r);
    assert!(
        c.contains(&"structural_checks_not_covered".to_string()),
        "{c:?}"
    );
    assert!(!c.contains(&"profile_fit_not_checked".to_string()), "{c:?}");
    assert!(
        !c.contains(&"structural_design_not_covered".to_string()),
        "{c:?}"
    );
}

#[test]
fn a_diaphragm_has_only_the_moment_and_the_shear_and_warns() {
    let r = report(&edit(|d| {
        d["wall"]["construction"] = json!("diaphragm");
        d["wall"].as_object_mut().unwrap().remove("profile_spacing");
        d["structure"].as_object_mut().unwrap().remove("catalog");
    }));
    let w = &r["wall"];
    assert!(w["m_design_profile"].is_null());
    assert_eq!(keys(&w["section"]), ["m_design", "shear_max"]);
    assert_eq!(w["section"]["m_design"], w["m_design"]);
    assert_eq!(w["section"]["shear_max"], w["shear_max"]);
    let c = codes(&r);
    assert!(
        c.contains(&"structural_design_not_covered".to_string()),
        "{c:?}"
    );
    // There is no section design: the generic warning stays, with the text without a section.
    assert!(
        c.contains(&"structural_checks_not_covered".to_string()),
        "{c:?}"
    );
}

#[test]
fn without_structure_the_section_is_null_and_the_generic_warning_stays() {
    for construction in ["secant_pile", "diaphragm", "sheet_pile"] {
        let r = report(&edit(|d| {
            d["wall"]["construction"] = json!(construction);
            if construction != "secant_pile" {
                d["wall"].as_object_mut().unwrap().remove("profile_spacing");
            }
            d.as_object_mut().unwrap().remove("structure");
        }));
        assert!(r["wall"]["section"].is_null(), "{construction}");
        let c = codes(&r);
        assert!(
            c.contains(&"structural_checks_not_covered".to_string()),
            "{construction}: {c:?}"
        );
        for gone in [
            "profile_fit_not_checked",
            "no_profile",
            "structural_design_not_covered",
        ] {
            assert!(!c.contains(&gone.to_string()), "{construction}: {c:?}");
        }
        // The moment of design does not depend on `structure`; per profile only for the secant pile.
        assert_eq!(
            r["wall"]["m_design_profile"].is_null(),
            construction != "secant_pile"
        );
    }
}

// --- continuous_beam_uplift --------------------------------------------------------------------------------------------

#[test]
fn a_cantilever_much_longer_than_the_span_lifts_the_seal_and_warns() {
    // One row at 5,5 m on a 6 m wall: the pressure above it rotates the beam about that row and the seal is pulled.
    let r = report(&edit(|d| {
        d["anchors"]["rows"] = json!([{"depth": 5.5}]);
        d["wall"]["height"] = json!(6.0);
        d["ground"]["water"] = json!("none");
    }));
    assert_eq!(r["wall"]["beam"]["uplift"], true);
    let reactions: Vec<f64> = r["wall"]["beam"]["reactions"]
        .as_array()
        .unwrap()
        .iter()
        .map(num)
        .collect();
    assert!(reactions[1] < -1e-9, "{reactions:?}");
    let w = r["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["code"] == "continuous_beam_uplift")
        .expect("el aviso de levantamiento");
    assert_eq!(w["path"], "wall.beam");
    // MB3-E4: the message gives the most negative reaction against the total resultant.
    let total = num(&r["wall"]["beam"]["sum_reactions"]);
    let r_min = reactions[1];
    let dec = |v: f64| format!("{v:.1}").replace('.', ",");
    let mut expected = format!(
        "la viga continua de apoyos rígidos levanta en sello: la reacción más negativa es {} kN/m, un {} % de la resultante total ({} kN/m); las cargas de diseño de los anclajes siguen siendo las tributarias y el momento de diseño es el de la viga",
        dec(r_min),
        dec(100.0 * r_min.abs() / total),
        dec(total)
    );
    if r_min.abs() > total {
        expected.push_str(": la reacción negativa supera la resultante, así que los apoyos rígidos no representan el muro; revise la separación entre las filas y el último tramo contra el sello");
    }
    assert_eq!(w["message"], expected);
    // The design loads of the anchors are still the tributary ones.
    assert!(num(&r["loads"]["tributary"]["anchors"][0]) > 0.0);
}

#[test]
fn the_uplift_message_names_every_support_that_lifts() {
    let r = report(&edit(|d| {
        d["anchors"]["rows"] = json!([{"depth": 5.0}, {"depth": 5.8}]);
        d["wall"]["height"] = json!(6.0);
        d["ground"]["water"] = json!("none");
    }));
    let reactions: Vec<f64> = r["wall"]["beam"]["reactions"]
        .as_array()
        .unwrap()
        .iter()
        .map(num)
        .collect();
    let names = ["fila 1", "fila 2", "sello"];
    let lifted: Vec<&str> = reactions
        .iter()
        .zip(names)
        .filter(|(v, _)| **v < -1e-9)
        .map(|(_, n)| n)
        .collect();
    assert!(!lifted.is_empty(), "{reactions:?}");
    let w = r["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["code"] == "continuous_beam_uplift")
        .expect("el aviso");
    let prefix = format!(
        "la viga continua de apoyos rígidos levanta en {}: la reacción más negativa es ",
        lifted.join(", ")
    );
    let message = w["message"].as_str().unwrap();
    assert!(message.starts_with(&prefix), "{message}");
}

#[test]
fn an_uplift_larger_than_the_resultant_says_the_rigid_supports_do_not_represent_the_wall() {
    // MB3-E4 (lens C, H-C-01): two rows 0,2 m apart far below a long cantilever give a self-equilibrating pair.
    let r = report(&edit(|d| {
        d["anchors"]["rows"] = json!([{"depth": 5.6}, {"depth": 5.8}]);
        d["wall"]["height"] = json!(6.0);
        d["ground"]["water"] = json!("none");
    }));
    let reactions: Vec<f64> = r["wall"]["beam"]["reactions"]
        .as_array()
        .unwrap()
        .iter()
        .map(num)
        .collect();
    let total = num(&r["wall"]["beam"]["sum_reactions"]);
    let r_min = reactions.iter().copied().fold(f64::INFINITY, f64::min);
    assert!(r_min.abs() > total, "{reactions:?} contra {total}");
    let w = r["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["code"] == "continuous_beam_uplift")
        .expect("el aviso");
    assert!(w["message"]
        .as_str()
        .unwrap()
        .ends_with("los apoyos rígidos no representan el muro; revise la separación entre las filas y el último tramo contra el sello"));
}

#[test]
fn a_small_uplift_does_not_say_the_supports_fail() {
    let r = report(&edit(|d| {
        d["anchors"]["rows"] = json!([{"depth": 3.2}]);
        d["wall"]["height"] = json!(6.0);
        d["ground"]["water"] = json!("none");
    }));
    let reactions: Vec<f64> = r["wall"]["beam"]["reactions"]
        .as_array()
        .unwrap()
        .iter()
        .map(num)
        .collect();
    let total = num(&r["wall"]["beam"]["sum_reactions"]);
    assert!(
        reactions[1] < -1e-9 && reactions[1].abs() < total,
        "{reactions:?}"
    );
    let w = r["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["code"] == "continuous_beam_uplift")
        .expect("el aviso");
    assert!(!w["message"].as_str().unwrap().contains("no representan"));
}

#[test]
fn a_beam_in_compression_has_no_uplift_warning() {
    let r = report(&edit(|_| {}));
    assert_eq!(r["wall"]["beam"]["uplift"], false);
    assert!(!codes(&r).contains(&"continuous_beam_uplift".to_string()));
}

#[test]
fn the_warnings_of_the_wall_come_after_those_of_the_pressure() {
    let r = report(&edit(|d| {
        d["anchors"]["rows"] = json!([{"depth": 5.5}]);
        d["wall"]["height"] = json!(6.0);
        d["ground"]["water"] = json!({"table_depth": 7.0});
    }));
    let c = codes(&r);
    assert_eq!(
        c[..3],
        [
            "embedment_not_checked",
            "stability_below_subgrade_not_checked",
            "water_table_below_subgrade"
        ]
    );
    let pos = |code: &str| c.iter().position(|x| x == code).unwrap_or(usize::MAX);
    assert!(pos("water_table_below_subgrade") < pos("continuous_beam_uplift"));
    assert!(pos("continuous_beam_uplift") < pos("profile_fit_not_checked").min(pos("no_profile")));
}

#[test]
fn pl2_10_uses_the_ordinate_of_the_envelope_plus_the_surcharge() {
    // p_env = p_e + p_s, where p_s is the largest K·q above the seal; the longest span is between rows or to the seal.
    for coefficient in [json!("ka"), json!("k0"), json!(0.5)] {
        let r = report(&edit(|d| {
            d["ground"]["surcharge"] = json!({"pressure": 60.0, "coefficient": coefficient});
        }));
        let pe = num(&r["pressure"]["pe"]);
        let ps = num(&r["pressure"]["ps"]);
        assert!(ps > 0.0);
        let supports: Vec<f64> = r["loads"]["supports"]
            .as_array()
            .unwrap()
            .iter()
            .map(num)
            .collect();
        let longest = supports
            .windows(2)
            .map(|w| w[1] - w[0])
            .fold(0.0_f64, f64::max);
        close(
            num(&r["wall"]["moments"]["pl2_10_envelope"]),
            (pe + ps) * longest * longest / 10.0,
            1e-14,
        );
    }
}
