//! MB3-BF: the low findings of the lens B over B+C (MB3-E5), read on the JSON text of the report: H-B-02 (`weak_length`
//! is `0.0`, not `-0.0`) and H-B-03 (`structural_checks_not_covered` always comes out).

use ogs_wall::design_json;
use serde_json::{Value, json};

const BASE: &str = include_str!("data/mb3a_base.ogw.json");
const BS140: &str = include_str!("data/mb3bf_bs140.ogw.json");

#[test]
fn weak_length_is_zero_and_not_minus_zero_when_there_is_no_weak_stratum() {
    // An empty `f64` sum is `-0.0` in Rust: `assert_eq!(-0.0, 0.0)` passes, so the text of the report is what is read.
    for (name, text) in [("base", BASE), ("bs-140", BS140)] {
        let json = design_json(text).expect("el documento se diseña");
        let lines: Vec<&str> = json
            .lines()
            .filter(|l| l.contains("\"weak_length\""))
            .collect();
        assert!(!lines.is_empty(), "{name}: sin weak_length");
        for line in lines {
            assert_eq!(line.trim(), "\"weak_length\": 0.0,", "{name}");
        }
    }
}

// --- H-B-03 -------------------------------------------------------------------------------------------------------------

/// MB3-E5: the text with a section (`structure` on a `secant_pile` or a `sheet_pile`).
const WITH_SECTION: &str = "se diseñan los anclajes, la viga continua y la sección por flexión, pero no se revisan el corte de la sección, las etapas constructivas, el pandeo, las deformaciones ni el sismo";
/// The text without a section or on a diaphragm.
const WITHOUT_SECTION: &str = "se diseñan los anclajes y la viga continua, pero no se revisa la sección del muro (sin structure, o en una pantalla), ni las etapas constructivas, el pandeo, las deformaciones o el sismo";

fn warnings_of(mutate: impl FnOnce(&mut Value)) -> Vec<(String, String)> {
    let mut doc: Value = serde_json::from_str(BASE).expect("el ejemplo es JSON");
    mutate(&mut doc);
    let text = design_json(&doc.to_string()).expect("el documento se diseña");
    let report: Value = serde_json::from_str(&text).expect("el informe es JSON");
    report["warnings"]
        .as_array()
        .expect("warnings")
        .iter()
        .map(|w| {
            (
                w["code"].as_str().unwrap().to_string(),
                w["message"].as_str().unwrap().to_string(),
            )
        })
        .collect()
}

fn generic(warnings: &[(String, String)]) -> Vec<&str> {
    warnings
        .iter()
        .filter(|(code, _)| code == "structural_checks_not_covered")
        .map(|(_, message)| message.as_str())
        .collect()
}

#[test]
fn with_a_section_the_generic_warning_comes_out_with_the_text_of_e5() {
    for construction in ["secant_pile", "sheet_pile"] {
        let w = warnings_of(|d| {
            d["wall"]["construction"] = json!(construction);
            if construction != "secant_pile" {
                d["wall"].as_object_mut().unwrap().remove("profile_spacing");
                d["structure"].as_object_mut().unwrap().remove("catalog");
            }
        });
        assert_eq!(generic(&w), [WITH_SECTION], "{construction}");
    }
}

#[test]
fn without_a_section_or_on_a_diaphragm_the_generic_warning_keeps_the_current_text() {
    let none = warnings_of(|d| {
        d.as_object_mut().unwrap().remove("structure");
    });
    assert_eq!(generic(&none), [WITHOUT_SECTION]);
    let sheet = warnings_of(|d| {
        d["wall"]["construction"] = json!("sheet_pile");
        d["wall"].as_object_mut().unwrap().remove("profile_spacing");
        d.as_object_mut().unwrap().remove("structure");
    });
    assert_eq!(generic(&sheet), [WITHOUT_SECTION]);
    // A diaphragm with `structure` has no section: the current text, and `structural_design_not_covered` besides.
    let diaphragm = warnings_of(|d| {
        d["wall"]["construction"] = json!("diaphragm");
        d["wall"].as_object_mut().unwrap().remove("profile_spacing");
        d["structure"].as_object_mut().unwrap().remove("catalog");
    });
    assert_eq!(generic(&diaphragm), [WITHOUT_SECTION]);
    assert!(
        diaphragm
            .iter()
            .any(|(code, _)| code == "structural_design_not_covered")
    );
}
