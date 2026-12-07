//! AG-W2, E20i y E20j: la presión seca con B̄, el diagnóstico de caras de la etapa gobernante, la coherencia del FS en
//! los estados no convergidos, el extremo de la envolvente cerca de 90°, la identidad con pesos iguales y el oráculo
//! (contrato `briefs/10_CONTRATOS_AG.md`, «E20i · Desembalse: presión seca, diagnóstico de caras y oráculo» y
//! «E20j · Segunda lente de desembalse: estados y extremos numéricos»).
//!
//! Cada prueba de este archivo **falla sin su corrección** (RED) y pasa con ella (GREEN); las que son guardas de un
//! comportamiento que ya estaba bien lo dicen en su comentario.
//!
//! | Enmienda | Contramodelo | Qué se prueba |
//! |---|---|---|
//! | E20i §1 | `cm_fa1_bbar_dry` | `dry` da `u = 0` en todas las etapas también con `method: "bbar"`, antes del contacto y de SHANSEP |
//! | E20i §2 | `cm_fa2_dww_weight_line_face` | el diagnóstico de caras lee la línea de peso de la etapa que generó las dovelas |
//! | E20i §2 | `cm_fa3_bbar_stage_u_face` | la `u` de la etapa llega a las caras: el aviso no se suprime en silencio |
//! | E20i §2 | `p03_dry_e13k_*`, `p03b_e13k_dd_missed` | `dry` en las caras; una cara por un material con `drawdown` desactiva el diagnóstico con una nota |
//! | E20i §3 | `e20g_oracle_xslope.py` | Spencer contra Spencer, y las cifras de la documentación recalculadas |
//! | E20j §1 | `p01a_bbar_maxiter1`, `tmp_mma_60` | `results[].fos` es el FS final: `null` si el estado no es `converged` |
//! | E20j §2 | `p02_phir_89_9999995_*` | `1 − sin φ_r` no se anula cerca de 90°; ningún no finito en un informe |
//! | E20j §3 | `tmp_in_bb`, `tmp_in_st` | con la regla de E20g inerte las dovelas son idénticas bit a bit a las del estático |
//!
//! Lo que **no** se hace aquí: la ruta estática de `dry` (depende de AG-W1a), ni una resistencia de cara `τff` que
//! ninguna referencia respalda (E20i §2). El diagnóstico de una cara que cruza un material con `drawdown` en la etapa 2
//! o 3 se desactiva con la nota `interslice_shear_not_evaluated` en vez de afirmar en silencio que pasó.

use ogs_core::methods::SolveStatus;
use ogs_core::model::{MethodKind, Model};
use ogs_core::report::{AnalysisReport, MethodReport};
use ogs_core::{OgsError, analyze, interslice_shear_ratio};
use serde_json::{Value, json};

// ------------------------------------------------------------------------------------------------- utilidades

fn model_of(doc: &Value) -> Model {
    serde_json::from_value(doc.clone()).expect("el documento se lee como modelo")
}

/// El informe del documento.
fn report_of(doc: &Value) -> AnalysisReport {
    analyze(&model_of(doc)).expect("el documento se analiza")
}

/// El resultado del método `method`.
fn result_of<'a>(report: &'a AnalysisReport, method: &str) -> &'a MethodReport {
    let kind = match method {
        "bishop" => MethodKind::Bishop,
        "spencer" => MethodKind::Spencer,
        "morgenstern_price" => MethodKind::MorgensternPrice,
        other => panic!("método desconocido {other}"),
    };
    report
        .results
        .iter()
        .find(|r| r.method == kind)
        .unwrap_or_else(|| panic!("el informe no trae {method}"))
}

/// Un modelo de `tests/data/ag2_e20i/` (los contramodelos de las revisiones, con sus entradas exactas).
fn fixture(name: &str) -> Value {
    let text = match name {
        "p01a_bbar_maxiter1" => include_str!("data/ag2_e20i/p01a_bbar_maxiter1.ogs.json"),
        "tmp_mma_60" => include_str!("data/ag2_e20i/tmp_mma_60.ogs.json"),
        "p02_phir_89_9999995_fallback" => {
            include_str!("data/ag2_e20i/p02_phir_89_9999995_fallback.ogs.json")
        }
        "p02_phir_89_9999995_cr100" => {
            include_str!("data/ag2_e20i/p02_phir_89_9999995_cr100.ogs.json")
        }
        "p02_phir_89_999_cr1e305" => {
            include_str!("data/ag2_e20i/p02_phir_89_999_cr1e305.ogs.json")
        }
        "tmp_in_bb" => include_str!("data/ag2_e20i/tmp_in_bb.ogs.json"),
        "tmp_in_st" => include_str!("data/ag2_e20i/tmp_in_st.ogs.json"),
        "p03b_e13k_dd_missed" => include_str!("data/ag2_e20i/p03b_e13k_dd_missed.ogs.json"),
        "p03_dry_e13k_low" => include_str!("data/ag2_e20i/p03_dry_e13k_low.ogs.json"),
        "p03_dry_e13k_high" => include_str!("data/ag2_e20i/p03_dry_e13k_high.ogs.json"),
        other => panic!("fixture desconocido {other}"),
    };
    serde_json::from_str(text).expect("el fixture es JSON")
}

/// Niega la `x` de un punto o de una lista de puntos.
fn neg(p: &Value) -> Value {
    match p {
        Value::Array(a) if a.len() == 2 && a[0].is_number() && a[1].is_number() => {
            json!([-a[0].as_f64().unwrap(), a[1].as_f64().unwrap()])
        }
        Value::Array(a) => Value::Array(a.iter().map(neg).collect()),
        other => other.clone(),
    }
}

/// Una línea espejada: `x → −x` y el orden de los vértices invertido (la `x` debe seguir creciendo).
fn neg_line(line: &Value) -> Value {
    let mut pts = neg(line);
    if let Some(a) = pts.as_array_mut() {
        a.reverse();
    }
    pts
}

/// El espejo `x → −x` del documento, con la dirección de deslizamiento invertida.
fn mirror(doc: &Value) -> Value {
    let mut out = doc.clone();
    for region in out["regions"].as_array_mut().unwrap() {
        region["polygon"] = neg(&region["polygon"]);
    }
    if let Some(line) = out["water"].get("piezometric_line").cloned() {
        out["water"]["piezometric_line"] = neg_line(&line);
    }
    if let Some(surface) = out["analysis"].get_mut("surface") {
        match surface["type"].as_str() {
            Some("circle") => surface["xc"] = json!(-surface["xc"].as_f64().unwrap()),
            Some("polyline") => {
                let mut pts = neg(&surface["points"]);
                pts.as_array_mut().unwrap().reverse();
                surface["points"] = pts;
            }
            _ => {}
        }
    }
    if let Some(rd) = out["analysis"].get_mut("rapid_drawdown") {
        if let Some(line) = rd.get("piezometric_line_before").cloned() {
            rd["piezometric_line_before"] = neg_line(&line);
        }
    }
    let direction = out["slope"]["direction"].as_str().unwrap_or("auto");
    out["slope"]["direction"] = json!(match direction {
        "left_to_right" => "right_to_left",
        "right_to_left" => "left_to_right",
        _ => "auto",
    });
    out
}

/// El aviso `code` está en las advertencias del resultado.
fn has_warning(result: &MethodReport, code: &str) -> bool {
    result.warnings.iter().any(|w| w == code)
}

/// El aviso `interslice_shear_exceeds_strength` (E13k).
const SHEAR: &str = "interslice_shear_exceeds_strength";
/// La nota con la que E20i §2 desactiva el diagnóstico de una cara sin definición respaldada.
const NOT_EVALUATED: &str = "interslice_shear_not_evaluated";

/// Las dovelas del informe como texto: `f64` se escribe con su representación más corta que vuelve a leerse al mismo
/// valor, así que dos textos iguales son dos listas de dovelas iguales bit a bit.
fn slices_text(result: &MethodReport) -> String {
    serde_json::to_string(&result.slices).unwrap()
}

/// E20c §1, E20i §4: un informe convergido no lleva un valor no finito (serde escribe un `NaN` o un `inf` como `null`),
/// y ni el FS ni las dovelas de un resultado `converged` quedan sin número.
fn assert_converged_report_is_finite(tag: &str, result: &MethodReport) {
    if result.status != SolveStatus::Converged {
        return;
    }
    let fos = result
        .fos
        .unwrap_or_else(|| panic!("{tag}: convergido sin FS"));
    assert!(fos.is_finite() && fos > 0.0, "{tag}: FS convergido {fos}");
    let value = serde_json::to_value(result).unwrap();
    for (i, s) in value["slices"].as_array().unwrap().iter().enumerate() {
        for (key, v) in s.as_object().unwrap() {
            if key == "drawdown" {
                for (k, w) in v.as_object().unwrap() {
                    // `kc` es `null` con el recurso de G-11/G-8 (E20b §3); lo demás es siempre un número.
                    assert!(
                        k == "kc" || k == "drained" || w.is_number(),
                        "{tag}: la dovela {i} lleva drawdown.{k} = {w}"
                    );
                }
            } else {
                assert!(v.is_number(), "{tag}: la dovela {i} lleva {key} = {v}");
            }
        }
    }
}

// --------------------------------------------------------------------------------------------- los contramodelos

/// `cm_fa1_bbar_dry`: una presa con `bbar` sobre un relleno `piezometric: "dry"` (sin `bbar` ni `drawdown`).
fn fa1(dry: bool) -> Value {
    let mut fill = json!({"id": "dry_fill", "name": "Dry fill", "model": "mohr_coulomb",
                          "unit_weight": 120.0, "cohesion": 300.0, "friction_angle": 34.0});
    if dry {
        fill["piezometric"] = json!("dry");
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "imperial",
        "materials": [
            {"id": "dam", "name": "Dam with bbar", "model": "mohr_coulomb",
             "unit_weight": 135.0, "unit_weight_sat": 140.0,
             "cohesion": 0.0, "friction_angle": 30.0, "bbar": 0.5},
            fill
        ],
        "regions": [
            {"material": "dam", "polygon": [[135, -20], [135, 45], [222, 74], [312, 110], [380, 110], [380, -20]]},
            {"material": "dry_fill", "polygon": [[0, -20], [0, 0], [135, 45], [135, -20]]}
        ],
        "water": {"unit_weight": 62.4, "piezometric_line": [[0, 24], [380, 24]]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop", "spencer", "morgenstern_price"], "slices": 20, "tolerance": 1e-12,
                     "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 169.5, "yc": 210.0, "r": 210.0},
                     "rapid_drawdown": {"method": "bbar",
                                        "piezometric_line_before": [[0, 103], [380, 103]]}}
    })
}

/// Un contacto inclinado entre una presa con `bbar` (encima) y un relleno `piezometric: "dry"` (debajo), con una
/// polilínea cuyo tramo central yace exactamente sobre el contacto `y = 20 + x/8` (los puntos son binarios exactos).
/// `φ_dry = 15°` hace que el relleno sea el más débil **solo** si recibe la presión de la línea de después: con `u = 0`
/// el material de la presa (con la `u` de B̄ de antes) es el más débil en todo el contacto.
fn contact(dry: bool) -> Value {
    let mut fill = json!({"id": "dry_fill", "name": "Dry fill", "model": "mohr_coulomb",
                          "unit_weight": 120.0, "cohesion": 0.0, "friction_angle": 15.0});
    if dry {
        fill["piezometric"] = json!("dry");
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "imperial",
        "materials": [
            {"id": "dam", "name": "Dam with bbar", "model": "mohr_coulomb",
             "unit_weight": 135.0, "cohesion": 0.0, "friction_angle": 35.0, "bbar": 0.5},
            fill
        ],
        "regions": [
            {"material": "dam", "polygon": [[0, 20], [0, 60], [150, 60], [250, 140], [400, 140], [400, 70]]},
            {"material": "dry_fill", "polygon": [[0, -20], [0, 20], [400, 70], [400, -20]]}
        ],
        "water": {"unit_weight": 62.4, "piezometric_line": [[0, 80], [400, 80]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["spencer"], "slices": 20, "tolerance": 1e-12, "max_iterations": 500,
                     "min_m_alpha": 0.2,
                     "surface": {"type": "polyline", "points": [[20, 60], [60, 27.5], [260, 52.5], [270, 140]]},
                     "rapid_drawdown": {"method": "bbar",
                                        "piezometric_line_before": [[0, 110], [400, 110]]}}
    })
}

/// `cm_fa2_dww_weight_line_face` con la `γsat` del estrato en `gsat` y la tapa (el material con `drawdown`) desde
/// `cap_x0`: con `24` las caras de las dovelas cruzan la tapa; con `38` la superficie sale antes y ninguna cara la
/// cruza. `ctrl` hace pesar todo el estrato como el control `cm_fa2_dww_ctrl_g24` (`γ = γsat`).
fn fa2(gsat: f64, method: &str, cap_x0: f64, ctrl: bool) -> Value {
    let mut clay = json!({"id": "clay", "name": "SHANSEP foundation", "model": "shansep",
                          "unit_weight": 14.0, "unit_weight_sat": gsat,
                          "shansep": {"ratio": 0.45, "ocr": 1.0, "exponent": 0.8}});
    if ctrl {
        clay["unit_weight"] = json!(gsat);
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "cap", "name": "MC cap with drawdown", "model": "mohr_coulomb",
             "unit_weight": 20.0, "unit_weight_sat": 20.0, "cohesion": 5.0, "friction_angle": 25.0,
             "drawdown": {"c_r": 12.0, "phi_r": 14.0}},
            clay
        ],
        "regions": [
            {"material": "cap", "polygon": [[cap_x0, 20], [cap_x0 + 2.0, 22], [50, 22], [50, 20]]},
            {"material": "clay", "polygon": [[0, 0], [0, 8], [12, 8], [24, 20], [50, 20], [50, 0]]}
        ],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 4.0], [50, 4.0]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["spencer", "morgenstern_price"], "slices": 30, "tolerance": 1e-10,
                     "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 14.0, "yc": 28.0, "r": 23.0},
                     "rapid_drawdown": {"method": method,
                                        "piezometric_line_before": [[0, 22.0], [50, 22.0]]}}
    })
}

/// `cm_a1_rd_weight_line_face`: SHANSEP con `γ = 14` y `γsat = 24` y `method: "bbar"` sin material con `bbar` ni con
/// `drawdown` (el diagnóstico de caras sigue activo), con la línea de antes en El. 22 (sobre todo el suelo) y la de
/// después en El. 4. Su control físico exacto es el estático con `γ = 24` y la línea en El. 4: todo el suelo pesa
/// `γsat` bajo la línea de antes, y la `u` es la de después.
fn fa2_bbar(drawdown: bool) -> Value {
    let mut clay = json!({"id": "clay", "name": "SHANSEP clay", "model": "shansep",
                          "unit_weight": 24.0,
                          "shansep": {"ratio": 0.18, "ocr": 1.0, "exponent": 0.8}});
    let mut analysis = json!({"methods": ["spencer"], "slices": 30, "tolerance": 1e-10,
                             "max_iterations": 500, "min_m_alpha": 0.2,
                             "surface": {"type": "circle", "xc": 14.0, "yc": 28.0, "r": 23.0}});
    if drawdown {
        clay["unit_weight"] = json!(14.0);
        clay["unit_weight_sat"] = json!(24.0);
        analysis["rapid_drawdown"] =
            json!({"method": "bbar", "piezometric_line_before": [[0, 22.0], [50, 22.0]]});
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [clay],
        "regions": [{"material": "clay", "polygon": [[0, 0], [0, 8], [12, 8], [26, 22], [50, 22], [50, 0]]}],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 4.0], [50, 4.0]]},
        "slope": {"direction": "right_to_left"},
        "analysis": analysis
    })
}

/// `cm_fa3_bbar_stage_u_face` (B̄ = 0, SHANSEP) y su control estático `cm_fa3_ctrl_static8` con la línea en El. 8.
fn fa3(drawdown: bool, gsat: Option<f64>) -> Value {
    let mut clay = json!({"id": "clay", "name": "SHANSEP bbar0", "model": "shansep",
                          "unit_weight": 18.0,
                          "shansep": {"ratio": 0.45, "ocr": 1.0, "exponent": 0.8}});
    if let Some(g) = gsat {
        clay["unit_weight_sat"] = json!(g);
    }
    let mut analysis = json!({"methods": ["spencer", "morgenstern_price"], "slices": 30, "tolerance": 1e-10,
                             "max_iterations": 500, "min_m_alpha": 0.2,
                             "surface": {"type": "circle", "xc": 14.0, "yc": 28.0, "r": 23.0}});
    let mut water = json!({"unit_weight": 9.81, "piezometric_line": [[0, 4.0], [50, 4.0]]});
    if drawdown {
        clay["bbar"] = json!(0.0);
        analysis["rapid_drawdown"] =
            json!({"method": "bbar", "piezometric_line_before": [[0, 8.0], [50, 8.0]]});
    } else {
        water["piezometric_line"] = json!([[0, 8.0], [50, 8.0]]);
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [clay],
        "regions": [{"material": "clay", "polygon": [[0, 0], [0, 8], [12, 8], [26, 22], [50, 22], [50, 0]]}],
        "water": water,
        "slope": {"direction": "right_to_left"},
        "analysis": analysis
    })
}

// ---------------------------------------------------------------------------------------------------- E20i §1

/// Contramodelo FA1: con `method: "bbar"` el relleno `piezometric: "dry"` recibía la presión hidrostática de la
/// línea de después (`u = 210 … 1282 psf`) y la salida era idéntica bit a bit a la del control sin `dry`. Los tres
/// métodos de equilibrio.
#[test]
fn e20i_1_a_dry_material_has_no_pore_pressure_with_bbar() {
    let report = report_of(&fa1(true));
    for method in ["bishop", "spencer", "morgenstern_price"] {
        let result = result_of(&report, method);
        assert_eq!(result.status, SolveStatus::Converged);
        let dry: Vec<_> = result.slices.iter().filter(|s| s.material == 1).collect();
        assert!(!dry.is_empty(), "hay dovelas del relleno seco");
        for (k, s) in dry.iter().enumerate() {
            assert_eq!(
                s.pore_pressure, 0.0,
                "{method}: la dovela {k} del material seco tiene u = {} y debe ser 0",
                s.pore_pressure
            );
        }
    }
}

/// El relleno seco no es el control húmedo: con `dry` la salida cambia (antes eran idénticas bit a bit), y la regla no
/// toca la `u` del otro material (la presa lleva la de B̄ en los dos modelos).
#[test]
fn e20i_1_the_dry_material_is_not_the_wet_control_and_the_others_keep_their_u() {
    let (dry, wet) = (report_of(&fa1(true)), report_of(&fa1(false)));
    for method in ["bishop", "spencer"] {
        let (d, w) = (result_of(&dry, method), result_of(&wet, method));
        assert!(
            (d.fos.unwrap() - w.fos.unwrap()).abs() > 1e-6,
            "{method}: el FS con `dry` ({:?}) no puede ser el del control húmedo ({:?})",
            d.fos,
            w.fos
        );
        let u_wet: f64 = w
            .slices
            .iter()
            .filter(|s| s.material == 1)
            .map(|s| s.pore_pressure)
            .sum();
        assert!(u_wet > 0.0, "{method}: el control húmedo sí tiene presión");
        // La presa (`bbar`) conserva su `u` en ambos: la regla de `dry` no actúa sobre otros materiales.
        let dam = |r: &MethodReport| -> Vec<f64> {
            r.slices
                .iter()
                .filter(|s| s.material == 0)
                .map(|s| s.pore_pressure)
                .collect()
        };
        assert_eq!(
            dam(d),
            dam(w),
            "{method}: la `u` de la presa no cambia con `dry` en el relleno"
        );
    }
}

/// El espejo `x → −x` reproduce la regla.
#[test]
fn e20i_1_the_dry_rule_holds_in_the_mirror_image() {
    let report = report_of(&mirror(&fa1(true)));
    for method in ["bishop", "spencer", "morgenstern_price"] {
        let result = result_of(&report, method);
        assert_eq!(result.status, SolveStatus::Converged);
        let n = result.slices.iter().filter(|s| s.material == 1).count();
        assert!(n > 0, "{method}: hay dovelas del relleno seco en el espejo");
        for s in result.slices.iter().filter(|s| s.material == 1) {
            assert_eq!(s.pore_pressure, 0.0, "{method}: u = {}", s.pore_pressure);
        }
    }
}

/// La regla no depende de `γsat`: sin `unit_weight_sat`, con `γsat` distinto y con `γsat = γ`.
#[test]
fn e20i_1_the_dry_rule_does_not_depend_on_the_saturated_weight() {
    for gsat in [None, Some(140.0), Some(135.0), Some(120.0)] {
        let mut doc = fa1(true);
        match gsat {
            None => {
                doc["materials"][0]
                    .as_object_mut()
                    .unwrap()
                    .remove("unit_weight_sat");
            }
            Some(g) => doc["materials"][0]["unit_weight_sat"] = json!(g),
        }
        let report = report_of(&doc);
        for method in ["bishop", "spencer"] {
            let result = result_of(&report, method);
            let n = result.slices.iter().filter(|s| s.material == 1).count();
            assert!(n > 0);
            for s in result.slices.iter().filter(|s| s.material == 1) {
                assert_eq!(
                    s.pore_pressure, 0.0,
                    "{method} con γsat = {gsat:?}: u = {}",
                    s.pore_pressure
                );
            }
        }
    }
}

/// La regla vale con `bbar` ausente, con `bbar = 0` y con `bbar = 1` en el material que sí lo lleva. Sin `bbar` en
/// ningún material el desembalse con B̄ solo drena, y `dry` sigue en 0.
#[test]
fn e20i_1_the_dry_rule_holds_with_any_bbar_of_the_other_material() {
    for bbar in [None, Some(0.0), Some(0.5), Some(1.0)] {
        let mut doc = fa1(true);
        match bbar {
            None => {
                doc["materials"][0].as_object_mut().unwrap().remove("bbar");
            }
            Some(b) => doc["materials"][0]["bbar"] = json!(b),
        }
        let report = report_of(&doc);
        let result = result_of(&report, "bishop");
        assert_eq!(result.status, SolveStatus::Converged);
        for s in result.slices.iter().filter(|s| s.material == 1) {
            assert_eq!(
                s.pore_pressure, 0.0,
                "bbar = {bbar:?}: u = {}",
                s.pore_pressure
            );
        }
    }
}

/// La regla llega antes de SHANSEP: un relleno seco SHANSEP tiene `u = 0` y su resistencia sale de `σ′v = σv`, no del
/// control saturado. Se comprueba la resistencia (`Su`) contra la fórmula, no solo la `u`.
#[test]
fn e20i_1_the_dry_rule_reaches_shansep_before_the_strength() {
    let mut doc = fa1(true);
    doc["materials"][1]["model"] = json!("shansep");
    doc["materials"][1]["shansep"] = json!({"ratio": 0.3, "ocr": 1.0, "exponent": 0.8});
    doc["materials"][1]
        .as_object_mut()
        .unwrap()
        .remove("cohesion");
    doc["materials"][1]
        .as_object_mut()
        .unwrap()
        .remove("friction_angle");
    let mut wet = doc.clone();
    wet["materials"][1]
        .as_object_mut()
        .unwrap()
        .remove("piezometric");

    let (dry, wet) = (report_of(&doc), report_of(&wet));
    for method in ["bishop", "spencer", "morgenstern_price"] {
        let (d, w) = (result_of(&dry, method), result_of(&wet, method));
        assert_eq!(d.status, SolveStatus::Converged);
        for s in d.slices.iter().filter(|s| s.material == 1) {
            assert_eq!(s.pore_pressure, 0.0, "{method}: u = {}", s.pore_pressure);
            // Su = S·σ′v·OCR^m con OCR = 1 y σ′v = (W + Q + V)/b − u (sin sismo) con u = 0: la cohesión de la dovela
            // es `Su` con la tensión total.
            let sigma_v = (s.weight + s.weight_extra) / s.width;
            let su = 0.3 * sigma_v;
            assert!(
                (s.cohesion - su).abs() <= 1e-9 * su.max(1.0),
                "{method}: Su = {} y con σ′v = σv debía ser {su}",
                s.cohesion
            );
        }
        assert!(
            (d.fos.unwrap() - w.fos.unwrap()).abs() > 1e-6,
            "{method}: SHANSEP seco ({:?}) no puede dar el FS del saturado ({:?})",
            d.fos,
            w.fos
        );
    }
}

/// La regla llega antes de elegir el material del contacto: con `u = 0` el relleno seco (`φ = 15°`) es más fuerte que
/// la presa en el contacto y la presa gobierna más dovelas de la base; con la `u` de la línea de después el relleno quedaba más
/// débil y la elegía en varias dovelas. Antes de E20i el modelo con `dry` era idéntico al control sin `dry`.
#[test]
fn e20i_1_the_dry_rule_reaches_the_contact_before_the_choice() {
    let (dry, wet) = (report_of(&contact(true)), report_of(&contact(false)));
    let (d, w) = (result_of(&dry, "spencer"), result_of(&wet, "spencer"));
    assert_eq!(d.status, SolveStatus::Converged);
    assert_eq!(w.status, SolveStatus::Converged);
    let materials =
        |r: &MethodReport| -> Vec<usize> { r.slices.iter().map(|s| s.material).collect() };
    assert!(
        materials(w).contains(&1),
        "el control (sin `dry`) debe elegir el relleno en parte del contacto: {:?}",
        materials(w)
    );
    assert_ne!(
        materials(d),
        materials(w),
        "con `dry` la elección del contacto cambia respecto del control húmedo"
    );
    for s in d.slices.iter().filter(|s| s.material == 1) {
        assert_eq!(
            s.pore_pressure, 0.0,
            "una dovela del relleno seco tiene u = {}",
            s.pore_pressure
        );
    }
    let count = |r: &MethodReport| r.slices.iter().filter(|s| s.material == 1).count();
    assert!(
        count(d) < count(w),
        "con u = 0 el relleno es más fuerte y la presa gobierna más del contacto: {:?} frente a {:?}",
        materials(d),
        materials(w)
    );
}

/// La regla vale en los tres métodos del desembalse (DWW, 1970 y B̄), en los tres de equilibrio y en una búsqueda.
#[test]
fn e20i_1_the_dry_rule_holds_in_every_method_and_in_a_search() {
    for rd in ["duncan_3_stage", "usace_2_stage", "bbar"] {
        let mut doc = fa1(true);
        doc["analysis"]["rapid_drawdown"]["method"] = json!(rd);
        // Sin `bbar` ni `drawdown` en el material seco, y sin `drawdown` en la presa (E20c §2 y §3).
        doc["materials"][0].as_object_mut().unwrap().remove("bbar");
        let report = report_of(&doc);
        for method in ["bishop", "spencer", "morgenstern_price"] {
            let result = result_of(&report, method);
            assert_eq!(result.status, SolveStatus::Converged, "{rd} {method}");
            let n = result.slices.iter().filter(|s| s.material == 1).count();
            assert!(n > 0, "{rd} {method}: hay dovelas del relleno seco");
            for s in result.slices.iter().filter(|s| s.material == 1) {
                assert_eq!(
                    s.pore_pressure, 0.0,
                    "{rd} {method}: u = {}",
                    s.pore_pressure
                );
            }
        }
    }
    // Una búsqueda circular con `bbar` y material seco.
    let mut doc = fa1(true);
    doc["analysis"].as_object_mut().unwrap().remove("surface");
    doc["analysis"]["search"] = json!({"type": "circular_entry_exit", "entry": null, "exit": null,
                                       "n_entry": 3, "n_exit": 3, "n_radius": 3,
                                       "max_radius_factor": 5.0, "min_width": null, "refine": false});
    let report = report_of(&doc);
    for method in ["bishop", "spencer", "morgenstern_price"] {
        let result = result_of(&report, method);
        assert_eq!(result.status, SolveStatus::Converged);
        for s in result.slices.iter().filter(|s| s.material == 1) {
            assert_eq!(
                s.pore_pressure, 0.0,
                "búsqueda {method}: u = {}",
                s.pore_pressure
            );
        }
    }
}

/// Sin el campo `piezometric` la salida sigue su semántica ordinaria (el control húmedo no cambia): guarda.
#[test]
fn e20i_1_a_material_without_the_field_keeps_the_ordinary_semantics() {
    let report = report_of(&fa1(false));
    let result = result_of(&report, "bishop");
    let u: f64 = result
        .slices
        .iter()
        .filter(|s| s.material == 1)
        .map(|s| s.pore_pressure)
        .sum();
    assert!(
        u > 0.0,
        "sin `dry` el relleno recibe la presión de la línea de la etapa"
    );
}

// ---------------------------------------------------------------------------------------------------- E20i §2

/// Contramodelo FA2 (la tapa con `drawdown` fuera de las caras): dos modelos con el mismo peso y las mismas dovelas
/// daban un aviso falso solo en el de desembalse, porque el diagnóstico de caras no leía la línea de peso de la etapa.
/// Con ninguna cara por el material con `drawdown` el diagnóstico sigue activo y los avisos son los del control.
#[test]
fn e20i_2_the_face_diagnostic_of_a_drawdown_agrees_with_its_control() {
    for rd in ["duncan_3_stage", "usace_2_stage"] {
        let model = report_of(&fa2(24.0, rd, 38.0, false));
        let control = report_of(&fa2(24.0, rd, 38.0, true));
        for method in ["spencer", "morgenstern_price"] {
            let (m, c) = (result_of(&model, method), result_of(&control, method));
            assert_eq!(
                m.fos.map(f64::to_bits),
                c.fos.map(f64::to_bits),
                "{rd} {method}: el FS"
            );
            assert_eq!(
                slices_text(m),
                slices_text(c),
                "{rd} {method}: las dovelas son las del control"
            );
            assert_eq!(
                m.warnings, c.warnings,
                "{rd} {method}: los avisos del desembalse y de su control son los mismos"
            );
            assert!(
                !has_warning(m, SHEAR),
                "{rd} {method}: el aviso falso de E13k: {:?}",
                m.warnings
            );
            assert!(
                !has_warning(m, NOT_EVALUATED),
                "{rd} {method}: ninguna cara cruza la tapa, el diagnóstico sigue activo: {:?}",
                m.warnings
            );
        }
    }
}

/// El mismo contramodelo en el espejo.
#[test]
fn e20i_2_the_face_diagnostic_of_a_drawdown_agrees_with_its_control_in_the_mirror() {
    let model = report_of(&mirror(&fa2(24.0, "duncan_3_stage", 38.0, false)));
    let control = report_of(&mirror(&fa2(24.0, "duncan_3_stage", 38.0, true)));
    for method in ["spencer", "morgenstern_price"] {
        let (m, c) = (result_of(&model, method), result_of(&control, method));
        assert_eq!(m.warnings, c.warnings, "{method} (espejo)");
        assert!(
            !has_warning(m, SHEAR) && !has_warning(m, NOT_EVALUATED),
            "{method}: {:?}",
            m.warnings
        );
    }
}

/// La línea de peso llega al diagnóstico con B̄ (sin material con `drawdown`): con ella el cociente queda por debajo
/// de 3 y no hay aviso; sin ella el aviso es falso. El control estático equivalente tampoco lo emite.
#[test]
fn e20i_2_the_face_diagnostic_reads_the_weight_line_of_the_stage() {
    let report = report_of(&fa2_bbar(true));
    let result = result_of(&report, "spencer");
    assert_eq!(result.status, SolveStatus::Converged);
    assert!(
        !has_warning(result, SHEAR),
        "con la línea de peso de la etapa no hay aviso de E13k: {:?}",
        result.warnings
    );
    let control = report_of(&fa2_bbar(false));
    let ctrl = result_of(&control, "spencer");
    assert!(
        !has_warning(ctrl, SHEAR),
        "el control estático no emite el aviso: {:?}",
        ctrl.warnings
    );
    assert_eq!(
        slices_text(result),
        slices_text(ctrl),
        "las dovelas son idénticas"
    );
}

/// Contramodelo FA3: con B̄ = 0 la `u` de la etapa es la de antes, y el diagnóstico de caras la ignoraba y suprimía
/// en silencio un aviso real. La FS y las dovelas son las del control estático.
#[test]
fn e20i_2_the_face_diagnostic_reads_the_u_of_the_stage() {
    let drawdown = report_of(&fa3(true, None));
    let control = report_of(&fa3(false, None));
    for method in ["spencer", "morgenstern_price"] {
        let (d, c) = (result_of(&drawdown, method), result_of(&control, method));
        assert_eq!(
            d.fos.map(f64::to_bits),
            c.fos.map(f64::to_bits),
            "{method}: el FS del desembalse es el del control estático"
        );
        assert_eq!(
            slices_text(d),
            slices_text(c),
            "{method}: las dovelas son las del control"
        );
        assert!(
            has_warning(c, SHEAR),
            "{method}: el control estático emite el aviso (premisa del contramodelo): {:?}",
            c.warnings
        );
        assert!(
            has_warning(d, SHEAR),
            "{method}: el aviso real no puede suprimirse en silencio: {:?}",
            d.warnings
        );
    }
}

/// El espejo de FA3 y la variante con `γsat` retenido distinto de `γ`.
#[test]
fn e20i_2_the_u_of_the_stage_reaches_the_faces_in_the_mirror_and_with_gsat() {
    let mirrored = report_of(&mirror(&fa3(true, None)));
    let control = report_of(&mirror(&fa3(false, None)));
    for method in ["spencer", "morgenstern_price"] {
        let (d, c) = (result_of(&mirrored, method), result_of(&control, method));
        assert_eq!(
            has_warning(d, SHEAR),
            has_warning(c, SHEAR),
            "{method} (espejo): {:?} vs {:?}",
            d.warnings,
            c.warnings
        );
        assert!(
            has_warning(d, SHEAR),
            "{method} (espejo): el aviso real: {:?}",
            d.warnings
        );
    }
    // Con `γsat = 20 ≠ γ = 18` la regla del peso está activa y la `u` de la etapa también: el aviso del desembalse es
    // el de su equivalente estático, que pesa con `γsat` bajo la línea de antes (El. 8) y tiene la `u` de esa línea.
    let with_gsat = report_of(&fa3(true, Some(20.0)));
    let static_gsat = report_of(&fa3(false, Some(20.0)));
    let (d, c) = (
        result_of(&with_gsat, "spencer"),
        result_of(&static_gsat, "spencer"),
    );
    assert_eq!(
        has_warning(d, SHEAR),
        has_warning(c, SHEAR),
        "γsat ≠ γ: {:?} vs {:?}",
        d.warnings,
        c.warnings
    );
    assert!(
        has_warning(d, SHEAR),
        "con γsat ≠ γ el aviso sigue siendo el del control: {:?}",
        d.warnings
    );
}

/// W2B-02, `dry`: elevar la piezométrica bajo el terreno no cambia el FS, las dovelas ni el aviso de un material `dry`
/// (su `u` es 0 y sin agua embalsada no hay empuje externo). Antes el aviso aparecía solo con la línea alta.
#[test]
fn e20i_2_the_face_diagnostic_of_a_dry_material_ignores_the_line() {
    let (low, high) = (
        report_of(&fixture("p03_dry_e13k_low")),
        report_of(&fixture("p03_dry_e13k_high")),
    );
    let (l, h) = (result_of(&low, "spencer"), result_of(&high, "spencer"));
    assert_eq!(
        l.fos.map(f64::to_bits),
        h.fos.map(f64::to_bits),
        "el FS no cambia"
    );
    assert_eq!(slices_text(l), slices_text(h), "las dovelas no cambian");
    assert_eq!(
        l.warnings, h.warnings,
        "el aviso de E13k tampoco: {:?} vs {:?}",
        l.warnings, h.warnings
    );
    assert!(
        !has_warning(l, NOT_EVALUATED) && !has_warning(h, NOT_EVALUATED),
        "{:?}",
        l.warnings
    );
}

/// E20i §2: una cara que cruza un material con `drawdown` en la etapa 2 o 3 no tiene resistencia respaldada (no se
/// supone `τff` en una cara), así que el diagnóstico se desactiva con una nota explícita en vez de afirmar en silencio
/// que pasó, ni de emitir un aviso que no se calculó.
#[test]
fn e20i_2_a_face_through_an_undrained_material_disables_the_diagnostic_with_a_notice() {
    for rd in ["duncan_3_stage", "usace_2_stage"] {
        let report = report_of(&fa2(24.0, rd, 24.0, false));
        for method in ["spencer", "morgenstern_price"] {
            let result = result_of(&report, method);
            assert_eq!(result.status, SolveStatus::Converged);
            assert!(
                has_warning(result, NOT_EVALUATED),
                "{rd} {method}: la nota: {:?}",
                result.warnings
            );
            assert!(
                !has_warning(result, SHEAR),
                "{rd} {method}: no se afirma que pasó ni se emite: {:?}",
                result.warnings
            );
        }
    }
    // W2B-02: el material con `drawdown` ocupa todo el modelo y toda cara lo cruza.
    let report = report_of(&fixture("p03b_e13k_dd_missed"));
    let result = result_of(&report, "spencer");
    assert!(has_warning(result, NOT_EVALUATED), "{:?}", result.warnings);
    assert!(!has_warning(result, SHEAR));
    // Un resultado con la nota no cambia el FS: la misma superficie sin el diagnóstico da el mismo número.
    assert!(result.fos.is_some());
}

/// La API pública `interslice_shear_ratio` coincide con el informe en todos los casos de este archivo: da el cociente
/// que justifica (o no) el aviso, y `None` exactamente cuando el informe dice que no lo evaluó.
#[test]
fn e20i_2_the_public_api_agrees_with_the_report() {
    let cases = [
        (fa3(true, None), "spencer"),
        (fa3(true, None), "morgenstern_price"),
        (mirror(&fa3(true, None)), "spencer"),
        (fa2_bbar(true), "spencer"),
        (fa2(24.0, "duncan_3_stage", 24.0, false), "spencer"),
        (fa2(24.0, "duncan_3_stage", 38.0, false), "spencer"),
        (
            fa2(24.0, "duncan_3_stage", 38.0, false),
            "morgenstern_price",
        ),
        (fa2(24.0, "usace_2_stage", 38.0, false), "spencer"),
        (fixture("p03_dry_e13k_high"), "spencer"),
        (fixture("p03_dry_e13k_low"), "spencer"),
        (fixture("p03b_e13k_dd_missed"), "spencer"),
    ];
    for (i, (doc, method)) in cases.iter().enumerate() {
        let model = model_of(doc);
        let report = analyze(&model).unwrap();
        let result = result_of(&report, method);
        let api = interslice_shear_ratio(&model, result).expect("la API responde");
        match api {
            Some(r) => {
                assert!(
                    !has_warning(result, NOT_EVALUATED),
                    "caso {i}: la API evalúa y el informe dice que no: {:?}",
                    result.warnings
                );
                assert_eq!(
                    has_warning(result, SHEAR),
                    r > 3.0,
                    "caso {i} {method}: la API da r_v = {r} y el informe {:?}",
                    result.warnings
                );
            }
            None => assert!(
                has_warning(result, NOT_EVALUATED),
                "caso {i} {method}: la API no evalúa y el informe debe decirlo: {:?}",
                result.warnings
            ),
        }
    }
}

/// La razón `r_v` de la API sobre el desembalse es la del control físico exacto (mismas dovelas, misma `u` y mismo peso):
/// FA2 con B̄ contra el estático con `γ = 24`, y FA3 contra el estático con la línea en El. 8. Antes de E20i la API
/// leía las caras con la línea de después y sin la línea de peso, y daba otra razón.
#[test]
fn e20i_2_the_public_api_ratio_is_the_one_of_the_static_control() {
    for (name, drawdown, control) in [
        ("FA2 con B̄", fa2_bbar(true), fa2_bbar(false)),
        ("FA3", fa3(true, None), fa3(false, None)),
        (
            "FA3 con γsat",
            fa3(true, Some(20.0)),
            fa3(false, Some(20.0)),
        ),
    ] {
        let (dm, cm) = (model_of(&drawdown), model_of(&control));
        let (dr, cr) = (analyze(&dm).unwrap(), analyze(&cm).unwrap());
        let (d, c) = (result_of(&dr, "spencer"), result_of(&cr, "spencer"));
        let rd = interslice_shear_ratio(&dm, d)
            .unwrap()
            .expect("el desembalse evalúa sus caras");
        let rc = interslice_shear_ratio(&cm, c)
            .unwrap()
            .expect("el control evalúa sus caras");
        assert!(
            (rd - rc).abs() <= 1e-12 * rc.abs().max(1.0),
            "{name}: r_v del desembalse = {rd} y el del control estático = {rc}"
        );
    }
}

/// Sin desembalse la API y el informe siguen igual que hoy (E13k intacto): guarda.
#[test]
fn e20i_2_a_static_model_keeps_the_e13k_diagnostic() {
    let doc = fa3(false, None);
    let model = model_of(&doc);
    let report = analyze(&model).unwrap();
    let result = result_of(&report, "spencer");
    let r = interslice_shear_ratio(&model, result)
        .expect("la API responde")
        .expect("el diagnóstico estático se evalúa");
    assert_eq!(has_warning(result, SHEAR), r > 3.0, "r_v = {r}");
    assert!(
        !has_warning(result, NOT_EVALUATED),
        "un modelo estático no desactiva nada: {:?}",
        result.warnings
    );
}

// ---------------------------------------------------------------------------------------------------- E20i §3

/// La raíz del repositorio.
fn repo(path: &str) -> String {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(path);
    std::fs::read_to_string(&root).unwrap_or_else(|e| panic!("{}: {e}", root.display()))
}

/// El oráculo compara Spencer con Spencer (no con M-P `half_sine`, el método por omisión de `morgenstern_price`).
#[test]
fn e20i_3_the_oracle_compares_spencer_with_spencer() {
    let script = repo("docs/tools/e20g_oracle_xslope.py");
    assert!(
        script.contains("(\"spencer\", \"spencer\")"),
        "el oráculo debe emparejar Spencer con Spencer"
    );
    assert!(
        !script.contains("(\"spencer\", \"morgenstern_price\")"),
        "el oráculo no puede emparejar Spencer con M-P por defecto (half_sine)"
    );
    assert!(
        script.contains("GW = 62.4"),
        "el γw del oráculo es el del modelo (62,4 pcf)"
    );
}

/// La documentación no afirma que el peso retenido «baje» el FS cuando sus propias cifras lo suben.
#[test]
fn e20i_3_the_example_does_not_claim_that_the_heavier_soil_lowers_the_fos() {
    let doc = repo("docs/formato-ogs-json.md");
    assert!(
        !doc.contains("el suelo más pesado entre las dos líneas baja el FS"),
        "la afirmación de signo está invertida: 1,5310 > 1,5232 y 1,4551 > 1,4428"
    );
    assert!(
        doc.contains("el suelo más pesado entre las dos líneas sube el FS"),
        "la documentación debe decir que el FS sube, con la explicación de σ′c y τff"
    );
}

/// Las cifras de Spencer de la documentación son las del emparejamiento correcto, no las de M-P `half_sine`
/// (`1,44656`, el motor Morgenstern-Price por omisión; el Spencer del motor da `1,44671` con n = 400 y `γsat = 140`): la
/// documentación trae la cifra recalculada y solo nombra `1,44656` para decir que era el otro método.
#[test]
fn e20i_3_the_documented_spencer_figure_is_the_recomputed_one() {
    for path in ["docs/limitaciones.md", "docs/formato-ogs-json.md"] {
        let doc = repo(path);
        assert!(
            doc.contains("`1,44671` con Spencer") || doc.contains("y `1,44671` (Spencer)"),
            "{path}: falta el Spencer recalculado (1,44671)"
        );
        for stale in [
            "`1,44656` con Spencer",
            "y `1,44656`\n  (Spencer)",
            "−1,9e-5 y −6,0e-5",
        ] {
            assert!(
                !doc.contains(stale),
                "{path}: {stale:?} es el M-P half_sine comparado con el Spencer de xslope"
            );
        }
    }
}

// ---------------------------------------------------------------------------------------------------- E20j §1

/// E20j §1: `results[].fos` es el FS final y coincide con `rapid_drawdown.fos_final`; si el estado no es `converged`
/// ambos son `null`, igual que `governing_stage`. Los valores intermedios quedan en `stages[]`.
fn assert_fos_is_the_final_one(tag: &str, report: &AnalysisReport) {
    for result in &report.results {
        let rd = result
            .rapid_drawdown
            .as_ref()
            .expect("con desembalse el informe lo lleva");
        assert_eq!(
            result.fos.map(f64::to_bits),
            rd.fos_final.map(f64::to_bits),
            "{tag} {:?}: results[].fos = {:?} y fos_final = {:?}",
            result.method,
            result.fos,
            rd.fos_final
        );
        if result.status != SolveStatus::Converged {
            assert!(
                result.fos.is_none() && rd.fos_final.is_none() && rd.governing_stage.is_none(),
                "{tag} {:?}: un estado {:?} no tiene FS final",
                result.method,
                result.status
            );
        } else {
            assert!(
                result.fos.is_some() && rd.governing_stage.is_some(),
                "{tag}: convergido sin FS final"
            );
        }
    }
}

/// Un solve de B̄ no convergido (Bishop con `max_iterations = 1`, que conserva el punto medio de su bisección).
#[test]
fn e20j_1_a_bbar_that_does_not_converge_has_no_fos() {
    let mut doc = fixture("p01a_bbar_maxiter1");
    doc["analysis"]["methods"] = json!(["bishop", "spencer", "morgenstern_price"]);
    let report = report_of(&doc);
    let bishop = result_of(&report, "bishop");
    assert_eq!(bishop.status, SolveStatus::NotConverged);
    let stage = &bishop.rapid_drawdown.as_ref().unwrap().stages[0];
    assert!(
        stage.fos.is_some_and(f64::is_finite),
        "el valor intermedio queda etiquetado en stages[]: {stage:?}"
    );
    assert_fos_is_the_final_one("B̄ no convergido", &report);
}

/// Una etapa 2 inválida del DWW y de 1970 (`min_m_alpha` mayor que el de la etapa), con Bishop (que conserva su raíz)
/// y con los otros métodos.
#[test]
fn e20j_1_a_later_stage_that_is_invalid_has_no_fos() {
    for rd in ["duncan_3_stage", "usace_2_stage"] {
        let mut doc = fixture("tmp_mma_60");
        doc["analysis"]["methods"] = json!(["bishop", "spencer", "morgenstern_price"]);
        doc["analysis"]["rapid_drawdown"]["method"] = json!(rd);
        let report = report_of(&doc);
        let bishop = result_of(&report, "bishop");
        assert_eq!(bishop.status, SolveStatus::Invalid, "{rd}");
        let stages = &bishop.rapid_drawdown.as_ref().unwrap().stages;
        assert_eq!(
            stages.last().unwrap().status,
            SolveStatus::Invalid,
            "{rd}: la etapa 2 es la inválida"
        );
        assert!(
            stages.last().unwrap().fos.is_some_and(f64::is_finite),
            "{rd}: el intermedio sigue en stages[]"
        );
        assert_fos_is_the_final_one(rd, &report);
    }
}

/// El espejo y un B̄ inválido (`min_m_alpha` alto): los tres informes son coherentes.
#[test]
fn e20j_1_the_state_is_coherent_in_the_mirror_and_with_an_invalid_bbar() {
    let mut doc = fixture("tmp_mma_60");
    doc["analysis"]["methods"] = json!(["bishop", "spencer", "morgenstern_price"]);
    assert_fos_is_the_final_one("espejo", &report_of(&mirror(&doc)));
    let mut bbar = fixture("p01a_bbar_maxiter1");
    bbar["analysis"]["max_iterations"] = json!(500);
    bbar["analysis"]["min_m_alpha"] = json!(0.9);
    let report = report_of(&bbar);
    assert_eq!(result_of(&report, "bishop").status, SolveStatus::Invalid);
    assert_fos_is_the_final_one("B̄ inválido", &report);
}

/// Una búsqueda descarta las superficies sin FS final: el informe, si lo hay, tiene el FS final de la crítica.
#[test]
fn e20j_1_a_search_never_reports_a_non_final_fos() {
    let mut doc = fixture("tmp_mma_60");
    doc["analysis"].as_object_mut().unwrap().remove("surface");
    doc["analysis"]["min_m_alpha"] = json!(0.2);
    doc["analysis"]["search"] = json!({"type": "circular_entry_exit", "entry": null, "exit": null,
                                       "n_entry": 3, "n_exit": 3, "n_radius": 3,
                                       "max_radius_factor": 5.0, "min_width": null, "refine": false});
    let report = report_of(&doc);
    assert_eq!(result_of(&report, "bishop").status, SolveStatus::Converged);
    assert_fos_is_the_final_one("búsqueda", &report);
    // Con `max_iterations = 1` ninguna candidata converge: la búsqueda falla, no informa un valor intermedio.
    doc["analysis"]["max_iterations"] = json!(1);
    match analyze(&model_of(&doc)) {
        Err(OgsError::NoValidSurface(_)) => {}
        Ok(report) => assert_fos_is_the_final_one("búsqueda sin convergencia", &report),
        Err(e) => panic!("{e:?}"),
    }
}

/// Los casos que convergen conservan `results[].fos == fos_final` (guarda de los casos ordinarios).
#[test]
fn e20j_1_a_converged_drawdown_keeps_its_final_fos() {
    let mut doc = fixture("tmp_mma_60");
    doc["analysis"]["min_m_alpha"] = json!(0.2);
    doc["analysis"]["methods"] = json!(["bishop", "spencer", "morgenstern_price"]);
    let report = report_of(&doc);
    assert_fos_is_the_final_one("convergido", &report);
    assert!(
        report
            .results
            .iter()
            .all(|r| r.status == SolveStatus::Converged)
    );
}

// ---------------------------------------------------------------------------------------------------- E20j §2

/// Valores de referencia de `docs/tools/e20j_envelope_hp.py` (aritmética `Decimal` de 80 dígitos, redondeada a `f64`):
/// `(c_r, φ_r, φ′, d, tan ψ)` de G-5 y G-6. El motor debe coincidir a 1e-12 relativo, también donde `1 − sin φ_r` se
/// anula en `f64`.
const ENVELOPE_HP: [(f64, f64, f64, f64, f64); 5] = [
    (1200.0, 16.0, 30.0, 1379.1054329806368, 0.32954343281841714),
    (1200.0, 89.999, 30.0, 119087041.40751547, 5685987388.854092),
    (
        1200.0,
        89.9999995,
        30.0,
        238174083423.54593,
        2.274394967336622e+16,
    ),
    (
        100.0,
        89.9999995,
        30.0,
        19847840285.295494,
        2.274394967336622e+16,
    ),
    (0.0, 89.9999995, 30.0, 0.0, 2.274394967336622e+16),
];

/// G-5 y G-6 cerca de `φ_r = 90°`: ni `inf` ni `NaN`, y los valores son los de alta precisión. Con `c_r = 0` el
/// intercepto es 0 para todo `φ_r < 90°`.
#[test]
fn e20j_2_the_envelope_near_ninety_degrees_matches_the_high_precision_value() {
    use ogs_core::drawdown::kc1_envelope;
    for (c_r, phi_r, phi, d, tan_psi) in ENVELOPE_HP {
        let e = kc1_envelope(c_r, phi_r, phi);
        assert!(
            e.d.is_finite() && e.tan_psi.is_finite(),
            "φ_r = {phi_r}: d = {}, tan ψ = {}",
            e.d,
            e.tan_psi
        );
        let close = |got: f64, want: f64| (got - want).abs() <= 1e-12 * want.abs();
        assert!(
            close(e.d, d),
            "c_r = {c_r}, φ_r = {phi_r}: d = {} y la referencia es {d}",
            e.d
        );
        assert!(
            close(e.tan_psi, tan_psi),
            "φ_r = {phi_r}: tan ψ = {} y la referencia es {tan_psi}",
            e.tan_psi
        );
    }
}

/// El caso de la revisión: `φ_r = 89,9999995°`, `c_r = 0`. La dovela con `σ′c ≤ 0` obtiene `τ₁ = 0` y por tanto
/// `τff = mín(τ₁, τ_Kf) = 0`, no el `500` que daba el `NaN` absorbido por `mín`; ninguna dovela lleva un `τff`
/// fuera de `[0, τ_Kf]`.
#[test]
fn e20j_2_the_fallback_with_zero_residual_cohesion_is_zero_where_the_stress_is_not_positive() {
    let report = report_of(&fixture("p02_phir_89_9999995_fallback"));
    let result = result_of(&report, "bishop");
    assert_eq!(result.status, SolveStatus::Converged);
    assert_converged_report_is_finite("φ_r = 89,9999995°", result);
    let mut checked = 0;
    for s in &result.slices {
        let Some(d) = &s.drawdown else { continue };
        // c′ = 500 y φ′ = 30°: τ_Kf = c′ + máx(0, σ′c)·tan φ′ y, con c_r = 0, τ₁ = máx(0, σ′c)·tan ψ.
        let tau_kf = 500.0 + d.sigma_c.max(0.0) * 30.0_f64.to_radians().tan();
        assert!(
            d.tau_ff >= 0.0 && d.tau_ff <= tau_kf * (1.0 + 1e-12),
            "τff = {} fuera de [0, {tau_kf}]",
            d.tau_ff
        );
        if d.sigma_c <= 0.0 {
            assert_eq!(
                d.tau_ff, 0.0,
                "σ′c = {} ≤ 0 con c_r = 0: τ₁ = 0 y τff = 0",
                d.sigma_c
            );
            checked += 1;
        }
    }
    assert!(
        checked > 0,
        "el modelo tiene una dovela con σ′c ≤ 0 (la 22 de la revisión)"
    );
}

/// Con `c_r > 0` el extremo ya no produce `invalid` con `cohesion` y `tau_ff` en `null`: el informe no lleva un no
/// finito, sea cual sea el estado, y si converge su FS es finito.
#[test]
fn e20j_2_the_extreme_envelope_with_positive_cr_has_no_null_strength() {
    for name in ["p02_phir_89_9999995_cr100", "p02_phir_89_999_cr1e305"] {
        let model = model_of(&fixture(name));
        match analyze(&model) {
            // Un fallo numérico se comunica como error explícito antes de producir un informe con no finitos...
            Err(OgsError::NoValidSurface(reason)) => {
                assert!(
                    reason.contains("rapid_drawdown_non_finite_strength"),
                    "{name}: {reason}"
                );
            }
            // ... o el informe es finito.
            Ok(report) => {
                let result = result_of(&report, "bishop");
                let value = serde_json::to_value(result).unwrap();
                for (i, s) in value["slices"].as_array().unwrap().iter().enumerate() {
                    for key in ["weight", "cohesion", "tan_phi", "pore_pressure"] {
                        assert!(
                            s[key].is_number(),
                            "{name}: la dovela {i} lleva {key} = {}",
                            s[key]
                        );
                    }
                    if let Some(d) = s.get("drawdown").filter(|d| d.is_object()) {
                        for key in ["sigma_c", "tau_c", "tau_ff"] {
                            assert!(
                                d[key].is_number(),
                                "{name}: la dovela {i} lleva drawdown.{key} = {}",
                                d[key]
                            );
                        }
                    }
                }
                assert_converged_report_is_finite(name, result);
            }
            Err(e) => panic!("{name}: {e:?}"),
        }
    }
}

/// Con `φ_r = 89,9999995°` y `c_r > 0` la resistencia de cada dovela es la de alta precisión (`e20j_envelope_hp.py`, 80
/// dígitos, con los `σ′c` y `τc` de la etapa 1 del propio informe): `τff` de la dovela 18 del modelo con `c_r = 100`
/// (G-12) y de la del modelo con `c_r = 0` (recurso `mín(τ₁, τ_Kf)`). La etapa 2 de `c_r = 100` queda `invalid` porque
/// el FS de esa resistencia (~1e17) no cabe en el intervalo del solver, pero el informe lleva números, no `null`.
#[test]
fn e20j_2_the_strength_near_ninety_degrees_is_the_high_precision_one() {
    for (name, slice, hp) in [
        ("p02_phir_89_9999995_cr100", 18, 2.2600438803445972e18),
        ("p02_phir_89_9999995_cr100", 22, 5.4408896932248986e17),
        ("p02_phir_89_9999995_fallback", 18, 554.4947524266532),
        ("p02_phir_89_9999995_fallback", 22, 0.0),
    ] {
        let report = report_of(&fixture(name));
        let result = result_of(&report, "bishop");
        let got = result.slices[slice]
            .drawdown
            .as_ref()
            .expect("dovela con drawdown")
            .tau_ff;
        assert!(
            (got - hp).abs() <= 1e-12 * hp.abs().max(1.0),
            "{name}, dovela {slice}: τff = {got} y la referencia de alta precisión es {hp}"
        );
    }
}

/// Un desborde real (`c_r = 1e305` con `φ_r = 89,999°`: `d` no cabe en `f64`) se detecta y se comunica con el motivo
/// `rapid_drawdown_non_finite_strength`; no sale un informe con no finitos ni un FS convergido.
#[test]
fn e20j_2_an_overflow_of_the_strength_is_reported_explicitly() {
    let model = model_of(&fixture("p02_phir_89_999_cr1e305"));
    match analyze(&model) {
        Err(OgsError::NoValidSurface(reason)) => assert!(
            reason.contains("rapid_drawdown_non_finite_strength"),
            "el motivo nombra el fallo numérico: {reason}"
        ),
        other => {
            panic!("un desborde de la resistencia debe fallar con un motivo explícito: {other:?}")
        }
    }
}

/// El barrido de FA6: ningún resultado convergido lleva valores no finitos, tampoco con magnitudes extremas, con los
/// tres métodos de desembalse y con Spencer.
#[test]
fn e20j_2_no_converged_stage_carries_non_finite_values() {
    for (c_r, phi_r, c, phi) in [
        (1200.0, 16.0, 0.0, 30.0),
        (10.0, 89.9999995, 0.0, 30.0),
        (0.0, 89.9999995, 0.0, 0.0),
        (10.0, 89.9999995, 0.0, 0.0),
        (1.0e305, 16.0, 0.0, 30.0),
        (1200.0, 16.0, 1.0e200, 30.0),
        (1200.0, 16.0, 0.0, 89.9999995),
    ] {
        for rd in ["duncan_3_stage", "usace_2_stage"] {
            let doc = json!({
                "format": "opengeoslide", "version": "0.10", "units": "imperial",
                "materials": [{"id": "dam", "name": "Dam", "model": "mohr_coulomb",
                               "unit_weight": 135.0, "cohesion": c, "friction_angle": phi,
                               "drawdown": {"c_r": c_r, "phi_r": phi_r}}],
                "regions": [{"material": "dam", "polygon": [[0, -20], [0, 0], [222, 74], [312, 110], [380, 110], [380, -20]]}],
                "water": {"unit_weight": 62.4, "piezometric_line": [[0, 24], [380, 24]]},
                "slope": {"direction": "auto"},
                "analysis": {"methods": ["bishop", "spencer"], "slices": 20, "tolerance": 1e-12, "max_iterations": 500,
                             "min_m_alpha": 0.2,
                             "surface": {"type": "circle", "xc": 169.5, "yc": 210.0, "r": 209.9},
                             "rapid_drawdown": {"method": rd,
                                                "piezometric_line_before": [[0, 103], [380, 103]]}}
            });
            let report = match analyze(&model_of(&doc)) {
                Ok(r) => r,
                Err(OgsError::InvalidModel(_)) | Err(OgsError::NoValidSurface(_)) => continue,
                Err(e) => panic!("c_r = {c_r}, φ_r = {phi_r}, c = {c}, φ = {phi}: {e:?}"),
            };
            for result in &report.results {
                assert_converged_report_is_finite(
                    &format!("c_r = {c_r}, φ_r = {phi_r}, c = {c}, φ = {phi}, {rd}"),
                    result,
                );
            }
            assert_fos_is_the_final_one("barrido", &report);
        }
    }
}

/// El mínimo del recurso `mín(τ₁, τ_Kf)` no traga un `NaN`: `f64::min` responde el operando finito y daba una resistencia
/// finita y equivocada (la `τff = 500` de la dovela 22 de la revisión). Con un `τ₁` que no es un número el resultado tampoco
/// lo es, en el recurso de G-11/G-8 y en la envolvente de 1970, y la etapa lo detecta.
#[test]
fn e20j_2_a_nan_of_the_envelope_is_not_swallowed_by_the_minimum() {
    use ogs_core::drawdown::{Kc1Envelope, envelope_1970, tau_ff};
    let nan_envelope = Kc1Envelope {
        d: f64::NAN,
        psi_deg: f64::NAN,
        tan_psi: f64::NAN,
    };
    // c′ = 500, φ′ = 30°, σ′c = 10 ≤ c′·cos φ′: G-8 no tiene valor y se toma el recurso.
    let u = tau_ff(10.0, 2.0, 500.0, 30.0, &nan_envelope);
    assert!(u.fallback, "el caso toma el recurso: {u:?}");
    assert!(
        u.tau_ff.is_nan(),
        "τff = {}: el NaN de τ₁ no puede ocultarse tras τ_Kf = {}",
        u.tau_ff,
        u.tau_kf
    );
    let s2 = envelope_1970(10.0, 500.0, 30.0, f64::NAN, 16.0);
    assert!(s2.is_nan(), "s₂ de 1970 = {s2}");
    // Con operandos finitos nada cambia.
    let ok = envelope_1970(10.0, 500.0, 30.0, 100.0, 16.0);
    assert_eq!(ok, ok.min(f64::INFINITY));
    assert!(ok.is_finite());
}

/// G-12 es una combinación convexa de `τ(Kc=1)` y `τ(Kc=Kf)`: no desborda con un `Kf` finito enorme, da exactamente
/// los extremos en `Kc = 1` y `Kc = Kf`, y en el caso ordinario coincide con la forma del manual.
#[test]
fn e20j_2_tau_ff_is_a_convex_combination_and_does_not_overflow() {
    use ogs_core::drawdown::tau_ff_g12;
    for kf in [1.0e150_f64, 1.0e300, f64::MAX / 2.0] {
        let tau = tau_ff_g12(1.0, kf, 100.0, 50.0);
        assert!(tau.is_finite(), "Kf = {kf}: τff = {tau}");
        assert_eq!(
            tau, 100.0,
            "con Kc = 1 el resultado es τ(Kc = 1), con Kf = {kf}"
        );
        assert_eq!(
            tau_ff_g12(kf, kf, 100.0, 50.0),
            50.0,
            "con Kc = Kf el resultado es τ(Kc = Kf)"
        );
        let mid = tau_ff_g12(0.5 * kf, kf, 100.0, 50.0);
        assert!(
            mid.is_finite() && (50.0..=100.0).contains(&mid),
            "Kf = {kf}: τff = {mid}"
        );
    }
    // El caso ordinario, contra la forma literal de G-12.
    let (kc, kf, t1, tk) = (2.3_f64, 3.69_f64, 812.5_f64, 604.25_f64);
    let literal = ((kf - kc) * t1 + (kc - 1.0) * tk) / (kf - 1.0);
    let got = tau_ff_g12(kc, kf, t1, tk);
    assert!(
        (got - literal).abs() <= 1e-12 * literal,
        "{got} vs {literal}"
    );
}

// ---------------------------------------------------------------------------------------------------- E20j §3

/// E20j §3 / E20g §3: sin `bbar` y con `γsat = γ` la regla de E20g es inerte: ni la partición ni **ningún valor de
/// dovela** cambian respecto del estático equivalente (antes el peso de una dovela difería hasta 1,1e-13).
#[test]
fn e20j_3_an_inert_weight_rule_is_bit_identical_to_the_static_model() {
    for method in ["bishop", "spencer", "morgenstern_price"] {
        let mut bb = fixture("tmp_in_bb");
        let mut st = fixture("tmp_in_st");
        bb["analysis"]["methods"] = json!([method]);
        st["analysis"]["methods"] = json!([method]);
        let (bb, st) = (report_of(&bb), report_of(&st));
        let (b, s) = (result_of(&bb, method), result_of(&st, method));
        assert_eq!(
            b.fos.map(f64::to_bits),
            s.fos.map(f64::to_bits),
            "{method}: el FS"
        );
        assert_eq!(b.slices.len(), s.slices.len(), "{method}: la partición");
        assert_eq!(
            slices_text(b),
            slices_text(s),
            "{method}: las dovelas son idénticas bit a bit"
        );
        for (x, y) in b.slices.iter().zip(&s.slices) {
            assert_eq!(
                x.weight.to_bits(),
                y.weight.to_bits(),
                "{method}: el peso de una dovela"
            );
        }
    }
}

/// El caso mixto con la regla inerte: unos materiales con `γsat = γ` y otros sin `γsat`. Y el DWW y el de 1970 sin
/// materiales con `drawdown`, cuyo estado de después pesa igual que el estático con la línea de después.
#[test]
fn e20j_3_a_mixed_inert_model_and_the_staged_methods_keep_the_static_weights() {
    let mut bb = fixture("tmp_in_bb");
    bb["materials"][1]
        .as_object_mut()
        .unwrap()
        .remove("unit_weight_sat");
    let mut st = fixture("tmp_in_st");
    st["materials"][1]
        .as_object_mut()
        .unwrap()
        .remove("unit_weight_sat");
    let (b, s) = (report_of(&bb), report_of(&st));
    let (b, s) = (result_of(&b, "bishop"), result_of(&s, "bishop"));
    assert_eq!(
        slices_text(b),
        slices_text(s),
        "mixto: con γsat = γ y sin γsat"
    );

    // DWW y 1970 con la misma regla inerte: el peso de cada dovela de la etapa final es el del estático (la partición
    // lleva los vértices de las dos líneas, que ya exigía el `u` de la etapa 1, F10.2.4: se compara por peso y base).
    for rd in ["duncan_3_stage", "usace_2_stage"] {
        let mut doc = fixture("tmp_in_bb");
        doc["analysis"]["rapid_drawdown"]["method"] = json!(rd);
        let report = report_of(&doc);
        let st = report_of(&fixture("tmp_in_st"));
        let (d, s) = (result_of(&report, "bishop"), result_of(&st, "bishop"));
        for slice in &d.slices {
            let xm = 0.5 * (slice.x_left + slice.x_right);
            // El peso de la dovela es el de la columna: el mismo valor que el estático donde la partición coincide.
            if let Some(o) = s.slices.iter().find(|o| {
                o.x_left.to_bits() == slice.x_left.to_bits()
                    && o.x_right.to_bits() == slice.x_right.to_bits()
            }) {
                assert_eq!(
                    slice.weight.to_bits(),
                    o.weight.to_bits(),
                    "{rd}: el peso en x = {xm}"
                );
            }
        }
    }
}

/// La regla activa sigue activa: con un solo material con `γsat ≠ γ` el peso de las dovelas bajo la línea de antes
/// cambia respecto del estático (guarda contra relajar la regla).
#[test]
fn e20j_3_an_active_weight_rule_still_changes_the_weights() {
    let mut bb = fixture("tmp_in_bb");
    bb["materials"][1]["unit_weight_sat"] = json!(21.0);
    let mut st = fixture("tmp_in_st");
    st["materials"][1]["unit_weight_sat"] = json!(21.0);
    let (b, s) = (report_of(&bb), report_of(&st));
    let (b, s) = (result_of(&b, "bishop"), result_of(&s, "bishop"));
    let wb: f64 = b.slices.iter().map(|x| x.weight).sum();
    let ws: f64 = s.slices.iter().map(|x| x.weight).sum();
    assert!(
        wb > ws * (1.0 + 1e-6),
        "el suelo bajo la línea de antes pesa más: {wb} vs {ws}"
    );
}
