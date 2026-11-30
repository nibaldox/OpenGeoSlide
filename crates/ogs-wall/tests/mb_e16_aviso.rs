//! Aviso estructural del muro berlinés (contrato MB-E16, punto 7): `structural_checks_not_covered` agrega la corrosión de
//! los anclajes, los ensayos de carga y de aceptación y la vida útil. Los tipos de la versión 0.2 mantienen su texto.

use serde_json::Value;

const FHWA: &str = include_str!("data/fhwa_ejemplo_1.ogw.json");
const CRAIG: &str = include_str!("data/craig_ejemplo_6_4.ogw.json");

/// The first warning of a report of `design_json` for the document `text`.
fn first_warning(text: &str) -> (String, String) {
    let out = ogs_wall::design_json(text).expect("el documento se diseña");
    let rep: Value = serde_json::from_str(&out).expect("JSON");
    let first = &rep["warnings"][0];
    assert_eq!(
        first["code"], "structural_checks_not_covered",
        "el primero es el de siempre"
    );
    (
        first["message"].as_str().expect("message").to_string(),
        first["path"].as_str().expect("path").to_string(),
    )
}

#[test]
fn e16_7_the_soldier_pile_structural_warning_names_the_anchor_checks_and_the_life() {
    let (message, path) = first_warning(FHWA);
    assert_eq!(
        message,
        "no se revisan etapas constructivas, pandeo, conexiones, capacidad axial de las pilas, deformaciones, \
         estabilidad global ni sismo, protección contra la corrosión de los anclajes, ensayos de carga y de \
         aceptación de los anclajes, ni vida útil"
    );
    assert_eq!(path, "");
}

#[test]
fn e16_7_the_version_0_2_types_keep_their_own_structural_text() {
    // Muro en voladizo: el texto de P2.6 no cambia (no hay anclajes ni vida útil en su alcance).
    let (message, _) = first_warning(CRAIG);
    assert_eq!(
        message,
        "no se revisan la capacidad de soporte ni la excentricidad, el diseño estructural ni la estabilidad global"
    );
}
