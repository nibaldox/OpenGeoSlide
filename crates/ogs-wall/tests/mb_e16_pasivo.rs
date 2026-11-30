//! Dominio del pasivo de Coulomb (contrato MB-E16, punto 2, motor). Documentos mínimos escritos en la prueba,
//! sin rutas del disco.

mod common;

use common::{rejected, report, retaining};
use serde_json::json;

// --- Punto 2: dominio del pasivo de Coulomb ----------------------------------------------------------------------------

// El roce de la base está en [0, φ′₂] (P2.5): δ_b > 90° − φ′₂ solo es posible con φ′₂ ≥ 45°.

#[test]
fn e16_2_passive_coulomb_at_the_pole_is_rejected_with_the_path_of_its_friction() {
    // φ′₂ = 46 °, δ_b = 46 °: φ′₂ + δ_b = 92 °, sin(φ′₂+δ)·sin φ′₂ ≥ cos δ (MV-4 sin solución finita).
    let doc = retaining(
        36.0,
        46.0,
        json!({"wall_friction_ratio": 0.75, "base_friction": 46.0, "base_adhesion": 0.0}),
        json!({"theories": ["coulomb"], "passive": {"depth": 0.5, "reduction": 1.0}}),
    );
    let (path, message) = rejected(&doc);
    assert_eq!(path, "interface.base_friction");
    assert!(
        message.starts_with("el pasivo de Coulomb no tiene solución finita"),
        "mensaje: {message}"
    );
    assert!(
        message.contains("46") && message.contains("φ′₂"),
        "mensaje con φ′₂ y δ: {message}"
    );
    assert!(message.ends_with("reduzca δ"), "mensaje: {message}");
}

#[test]
fn e16_2_the_path_is_the_ratio_when_the_ratio_gives_the_friction() {
    // δ_b = 1,0 · 45 ° = 45 ° → φ′₂ + δ_b = 90 °.
    let doc = retaining(
        36.0,
        45.0,
        json!({"wall_friction_ratio": 0.75, "base_friction_ratio": 1.0, "base_adhesion": 0.0}),
        json!({"theories": ["coulomb"], "passive": {"depth": 0.5, "reduction": 1.0}}),
    );
    assert_eq!(rejected(&doc).0, "interface.base_friction_ratio");
}

#[test]
fn e16_2_the_empty_wedge_interval_is_rejected_too() {
    // φ′₂ = δ_b = 45 °: la suma es 90 °, la cuña de MV-4b no tiene intervalo de búsqueda.
    let doc = retaining(
        36.0,
        45.0,
        json!({"wall_friction_ratio": 0.75, "base_friction": 45.0, "base_adhesion": 0.0}),
        json!({"theories": ["coulomb"], "passive": {"depth": 1.0, "reduction": 1.0}}),
    );
    assert_eq!(rejected(&doc).0, "interface.base_friction");
}

#[test]
fn e16_2_the_domain_is_only_checked_when_there_is_a_passive_wedge_and_coulomb() {
    let bad_angles =
        json!({"wall_friction_ratio": 0.75, "base_friction": 46.0, "base_adhesion": 0.0});
    // Sin pasivo (profundidad 0): no hay cuña que calcular.
    let no_passive = retaining(
        36.0,
        46.0,
        bad_angles.clone(),
        json!({"theories": ["coulomb"], "passive": {"depth": 0.0, "reduction": 1.0}}),
    );
    assert!(ogs_wall::parse(&serde_json::to_string(&no_passive).unwrap()).is_ok());
    // Solo Rankine: su pasivo no usa δ.
    let rankine_only = retaining(
        36.0,
        46.0,
        bad_angles,
        json!({"theories": ["rankine"], "passive": {"depth": 0.5}}),
    );
    assert!(ogs_wall::parse(&serde_json::to_string(&rankine_only).unwrap()).is_ok());
}

#[test]
fn e16_2_angles_inside_the_domain_are_accepted_and_reported() {
    // φ′₂ = 44 °, δ_b = 44 °: φ′₂ + δ_b = 88 °, dentro del dominio.
    let doc = retaining(
        36.0,
        44.0,
        json!({"wall_friction_ratio": 0.75, "base_friction": 44.0, "base_adhesion": 0.0}),
        json!({"theories": ["coulomb"], "passive": {"depth": 0.5, "reduction": 1.0}}),
    );
    let rep = report(&doc);
    assert!(rep["stability"]["cases"][1]["normal"].as_f64().is_some());
}
