//! AG-W2, E20l: la activación de la regla de peso de E20g y los no finitos en una búsqueda de desembalse rápido
//! (contrato `briefs/10_CONTRATOS_AG.md`, «E20l · Cierre W2 (Terra): activación de la regla de peso y no finitos en
//! búsqueda»; revisión de cierre con Terra del commit `d7574304`).
//!
//! Cada prueba de este archivo **falla sin su corrección** (RED) y pasa con ella (GREEN); las que son guardas de un
//! comportamiento que ya estaba bien lo dicen en su comentario.
//!
//! | Enmienda | Contramodelo | Qué se prueba |
//! |---|---|---|
//! | E20l §1 | `t01_bbar_orig` / `t01_bbar_unused` | un material sin región no activa la regla: dovelas y FS idénticos bit a bit (B̄, espejo, API de caras) |
//! | E20l §1 | `deep` / `narrow` | una región con `γsat ≠ γ` que ninguna columna de la superficie cruza no cambia la partición |
//! | E20l §1 | `t01_*_mixed_active` | la regla activa conserva los cortes x = 22 y x = 40, 30 dovelas y el FS (guarda) |
//! | E20l §1 | `t01_bbar_search_*` | en una búsqueda cada candidata decide con sus propias columnas |
//! | E20l §2 | `t02_circular_search` | una resistencia no finita en una candidata aborta la búsqueda circular y nombra superficie, etapa, dovela y campo |
//! | E20l §2 | `t02_noncircular_search` | idem en la búsqueda no circular (semillas y refinamiento) |
//! | E20l §2 | `t02_no_survivors` | una búsqueda sin superficies válidas por esa causa dice la causa, no «ninguna convergida» |
//! | E20l §3 | `fa6_*` | los extremos de la envolvente cerca de φ_r = 90° en búsquedas: error explícito o informe finito |
//!
//! Los descartes ordinarios (`invalid`, `not_converged`, geometría) no cambian: lo prueban las demás suites de AG2.

use ogs_core::methods::SolveStatus;
use ogs_core::model::Model;
use ogs_core::report::{AnalysisReport, MethodReport};
use ogs_core::{OgsError, analyze, interslice_shear_ratio};
use serde_json::{Value, json};

// ------------------------------------------------------------------------------------------------- utilidades

fn fixture(name: &str) -> Value {
    let text = match name {
        "t01_bbar_orig" => include_str!("data/ag2_e20l/t01_bbar_orig.ogs.json"),
        "t01_bbar_unused" => include_str!("data/ag2_e20l/t01_bbar_unused.ogs.json"),
        "t01_bbar_mixed_active" => include_str!("data/ag2_e20l/t01_bbar_mixed_active.ogs.json"),
        "t01_dww_orig" => include_str!("data/ag2_e20l/t01_dww_orig.ogs.json"),
        "t01_dww_unused" => include_str!("data/ag2_e20l/t01_dww_unused.ogs.json"),
        "t01_dww_mixed_active" => include_str!("data/ag2_e20l/t01_dww_mixed_active.ogs.json"),
        "t01_usace_orig" => include_str!("data/ag2_e20l/t01_usace_orig.ogs.json"),
        "t01_usace_unused" => include_str!("data/ag2_e20l/t01_usace_unused.ogs.json"),
        "t01_usace_mixed_active" => {
            include_str!("data/ag2_e20l/t01_usace_mixed_active.ogs.json")
        }
        "t01_bbar_search_orig" => include_str!("data/ag2_e20l/t01_bbar_search_orig.ogs.json"),
        "t01_bbar_search_unused" => {
            include_str!("data/ag2_e20l/t01_bbar_search_unused.ogs.json")
        }
        "t02_circular_search" => include_str!("data/ag2_e20l/t02_circular_search.ogs.json"),
        "t02_noncircular_search" => {
            include_str!("data/ag2_e20l/t02_noncircular_search.ogs.json")
        }
        "t02_fixed_nonfinite" => include_str!("data/ag2_e20l/t02_fixed_nonfinite.ogs.json"),
        other => panic!("fixture desconocido {other}"),
    };
    serde_json::from_str(text).expect("el fixture es JSON")
}

fn model_of(doc: &Value) -> Model {
    serde_json::from_value(doc.clone()).expect("el documento se lee como modelo")
}

fn report_of(doc: &Value) -> AnalysisReport {
    analyze(&model_of(doc)).expect("el documento se analiza")
}

fn first(report: &AnalysisReport) -> &MethodReport {
    &report.results[0]
}

/// Las dovelas del informe como texto: `f64` se escribe con su representación más corta que vuelve a leerse al mismo
/// valor, así que dos textos iguales son dos listas de dovelas iguales bit a bit.
fn slices_text(result: &MethodReport) -> String {
    serde_json::to_string(&result.slices).unwrap()
}

/// Las abscisas de las caras de las dovelas.
fn bounds(result: &MethodReport) -> Vec<f64> {
    let mut xs: Vec<f64> = result.slices.iter().map(|s| s.x_left).collect();
    xs.extend(result.slices.iter().map(|s| s.x_right));
    xs
}

fn has_cut(result: &MethodReport, x: f64) -> bool {
    bounds(result).iter().any(|b| (b - x).abs() < 1e-9)
}

fn neg(p: &Value) -> Value {
    match p {
        Value::Array(a) if a.len() == 2 && a[0].is_number() && a[1].is_number() => {
            json!([-a[0].as_f64().unwrap(), a[1].as_f64().unwrap()])
        }
        Value::Array(a) => Value::Array(a.iter().map(neg).collect()),
        other => other.clone(),
    }
}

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
        surface["xc"] = json!(-surface["xc"].as_f64().unwrap());
    }
    // Los rangos de entrada y salida de una búsqueda se reflejan con la geometría.
    for key in ["entry", "exit"] {
        if let Some(range) = out["analysis"]["search"].get(key).cloned()
            && let Some([lo, hi]) = range.as_array().map(|r| [r[0].as_f64(), r[1].as_f64()])
            && let (Some(lo), Some(hi)) = (lo, hi)
        {
            out["analysis"]["search"][key] = json!([-hi, -lo]);
        }
    }
    if let Some(rd) = out["analysis"].get_mut("rapid_drawdown")
        && let Some(line) = rd.get("piezometric_line_before").cloned()
    {
        rd["piezometric_line_before"] = neg_line(&line);
    }
    let direction = out["slope"]["direction"].as_str().unwrap_or("auto");
    out["slope"]["direction"] = json!(match direction {
        "left_to_right" => "right_to_left",
        "right_to_left" => "left_to_right",
        _ => "auto",
    });
    out
}

fn with_circle(doc: &Value, xc: f64, yc: f64, r: f64) -> Value {
    let mut out = doc.clone();
    out["analysis"]["surface"] = json!({"type": "circle", "xc": xc, "yc": yc, "r": r});
    out
}

fn with_methods(doc: &Value, methods: &[&str]) -> Value {
    let mut out = doc.clone();
    out["analysis"]["methods"] = json!(methods);
    out
}

/// Agrega a `doc` un material `deep` (`γ = 18`, `γsat` = `gsat`) en una región bajo la base del modelo: ninguna columna
/// de una superficie que queda sobre `y = 0` la cruza.
fn with_deep_region(doc: &Value, gsat: f64) -> Value {
    let mut out = doc.clone();
    out["materials"].as_array_mut().unwrap().push(json!({
        "id": "deep", "name": "Deep", "model": "mohr_coulomb", "unit_weight": 18.0,
        "unit_weight_sat": gsat, "cohesion": 10.0, "friction_angle": 28.0
    }));
    out["regions"].as_array_mut().unwrap().push(json!({
        "material": "deep", "polygon": [[0, -10], [0, 0], [55, 0], [55, -10]]
    }));
    out
}

/// Igualdad bit a bit de dos informes de la misma superficie: FS, dovelas y FS final del bloque.
fn assert_same_report(tag: &str, a: &MethodReport, b: &MethodReport) {
    assert_eq!(
        a.fos.map(f64::to_bits),
        b.fos.map(f64::to_bits),
        "{tag}: FS {:?} frente a {:?}",
        a.fos,
        b.fos
    );
    assert_eq!(a.slices.len(), b.slices.len(), "{tag}: número de dovelas");
    // Sin volcar el texto: la primera dovela y el campo que difieren.
    let (ta, tb) = (
        serde_json::to_value(&a.slices).unwrap(),
        serde_json::to_value(&b.slices).unwrap(),
    );
    for (i, (x, y)) in ta
        .as_array()
        .unwrap()
        .iter()
        .zip(tb.as_array().unwrap())
        .enumerate()
    {
        for (key, vx) in x.as_object().unwrap() {
            assert_eq!(vx, &y[key], "{tag}: la dovela {i} difiere en {key}");
        }
    }
    assert!(
        slices_text(a) == slices_text(b),
        "{tag}: las dovelas difieren"
    );
    assert_eq!(
        a.rapid_drawdown
            .as_ref()
            .and_then(|r| r.fos_final)
            .map(f64::to_bits),
        b.rapid_drawdown
            .as_ref()
            .and_then(|r| r.fos_final)
            .map(f64::to_bits),
        "{tag}: FS final"
    );
}

fn nonfinite_message(doc: &Value) -> String {
    match analyze(&model_of(doc)) {
        Err(OgsError::NoValidSurface(msg)) => msg,
        Err(other) => panic!("se esperaba NoValidSurface, no {other}"),
        Ok(report) => panic!(
            "se esperaba el error de resistencia no finita, y el análisis dio FS {:?} ({:?})",
            first(&report).fos,
            first(&report).status
        ),
    }
}

const CODE: &str = "rapid_drawdown_non_finite_strength";

// ------------------------------------------------------------------------------------------------- E20l §1

/// E20l §1: un material sin región (`γsat = γ + 5`) no activa la regla de peso: B̄ conserva la partición estática, con
/// las dovelas y el FS del modelo sin ese material, bit a bit, y también en el espejo.
/// Con la regla de `d7574304` eran 30 dovelas (cortes extra en x = 22 y 40) y FS `3.3130332126026163` frente a 28 y
/// `3.3134413011070394`.
#[test]
fn t01_a_material_without_region_does_not_activate_the_weight_rule_in_bbar() {
    let orig = report_of(&fixture("t01_bbar_orig"));
    let unused = report_of(&fixture("t01_bbar_unused"));
    assert_eq!(
        first(&orig).slices.len(),
        28,
        "premisa: la partición estática"
    );
    assert!(!has_cut(first(&orig), 22.0) && !has_cut(first(&orig), 40.0));
    assert_same_report("B̄ con material sin región", first(&orig), first(&unused));

    let orig_m = report_of(&mirror(&fixture("t01_bbar_orig")));
    let unused_m = report_of(&mirror(&fixture("t01_bbar_unused")));
    assert_same_report("B̄ espejo", first(&orig_m), first(&unused_m));
    let (a, b) = (first(&orig).fos.unwrap(), first(&orig_m).fos.unwrap());
    assert!((a - b).abs() <= 1e-12 * a, "espejo: {a} frente a {b}");
}

/// E20l §1, guarda: DWW y 1970 ya cortaban en ambas líneas por la regla de partición entre etapas, y no cambia: con un
/// material sin región las dovelas son las del modelo sin él.
#[test]
fn t01_a_material_without_region_leaves_dww_and_1970_as_they_were() {
    for (a, b) in [
        ("t01_dww_orig", "t01_dww_unused"),
        ("t01_usace_orig", "t01_usace_unused"),
    ] {
        let (ra, rb) = (report_of(&fixture(a)), report_of(&fixture(b)));
        assert_eq!(first(&ra).slices.len(), 30, "{a}: el corte entre etapas");
        assert!(has_cut(first(&ra), 22.0) && has_cut(first(&ra), 40.0));
        assert_same_report(b, first(&ra), first(&rb));
    }
}

/// E20l §1: una región con `γsat ≠ γ` que ninguna columna de la superficie cruza (aquí bajo toda la masa) tampoco
/// cambia la partición ni los pesos: B̄ con `deep.γsat = 23` es B̄ con `deep.γsat = 18`, bit a bit.
#[test]
fn t01_a_region_that_no_column_crosses_does_not_activate_the_weight_rule() {
    for name in ["t01_bbar_orig", "t01_dww_orig", "t01_usace_orig"] {
        let active = report_of(&with_deep_region(&fixture(name), 23.0));
        let control = report_of(&with_deep_region(&fixture(name), 18.0));
        assert_same_report(&format!("{name} + deep"), first(&active), first(&control));
        // El espejo.
        let active = report_of(&mirror(&with_deep_region(&fixture(name), 23.0)));
        let control = report_of(&mirror(&with_deep_region(&fixture(name), 18.0)));
        assert_same_report(
            &format!("{name} + deep, espejo"),
            first(&active),
            first(&control),
        );
    }
    // La parte estática del control B̄ es la de 28 dovelas.
    let control = report_of(&with_deep_region(&fixture("t01_bbar_orig"), 18.0));
    assert_eq!(first(&control).slices.len(), 28);
}

/// E20l §1: la activación se decide con las columnas de la superficie analizada. En el modelo donde solo `core` (x ≥ 32)
/// tiene `γsat ≠ γ`, un círculo que no llega a x = 32 no lo cruza: su análisis es el del modelo con `core.γsat = γ`
/// (que es `t01_bbar_orig`), bit a bit, con los tres métodos; uno que lo cruza conserva la regla.
#[test]
fn t01_the_activation_is_decided_with_the_columns_of_each_surface() {
    for (mixed, plain) in [
        ("t01_bbar_mixed_active", "t01_bbar_orig"),
        ("t01_dww_mixed_active", "t01_dww_orig"),
        ("t01_usace_mixed_active", "t01_usace_orig"),
    ] {
        // x ∈ [10, 29]: toda la masa queda en `toe` y `shell`.
        let narrow_mixed = report_of(&with_circle(&fixture(mixed), 14.0, 26.0, 17.0));
        let narrow_plain = report_of(&with_circle(&fixture(plain), 14.0, 26.0, 17.0));
        assert!(
            first(&narrow_mixed).slices.last().unwrap().x_right < 32.0,
            "premisa: el círculo no llega al núcleo"
        );
        assert_same_report(
            &format!("{mixed}, círculo que no cruza core"),
            first(&narrow_mixed),
            first(&narrow_plain),
        );
        // El espejo.
        let narrow_mixed_m = report_of(&mirror(&with_circle(&fixture(mixed), 14.0, 26.0, 17.0)));
        let narrow_plain_m = report_of(&mirror(&with_circle(&fixture(plain), 14.0, 26.0, 17.0)));
        assert_same_report(
            &format!("{mixed}, espejo"),
            first(&narrow_mixed_m),
            first(&narrow_plain_m),
        );
        // El círculo de la revisión sí cruza `core`: regla activa, aunque `plain` (sin `γsat ≠ γ`) no la tenga.
        let wide_mixed = report_of(&fixture(mixed));
        assert!(
            first(&wide_mixed).slices.last().unwrap().x_right > 32.0,
            "premisa: el círculo cruza el núcleo"
        );
    }
}

/// E20l §1, guarda: con la regla activa se conservan los cortes en x = 22 y x = 40, las 30 dovelas y el FS de la
/// revisión (`work/mixed_active_*`), con los tres métodos, y el peso va con la línea de antes (el FS difiere del
/// análogo sin `γsat ≠ γ`).
#[test]
fn t01_guard_the_active_rule_keeps_its_cuts_and_its_factor_of_safety() {
    for (mixed, plain) in [
        ("t01_bbar_mixed_active", "t01_bbar_orig"),
        ("t01_dww_mixed_active", "t01_dww_orig"),
        ("t01_usace_mixed_active", "t01_usace_orig"),
    ] {
        let r = report_of(&fixture(mixed));
        let r = first(&r);
        assert_eq!(r.slices.len(), 30, "{mixed}");
        assert!(has_cut(r, 22.0) && has_cut(r, 40.0), "{mixed}: cortes");
        let fos = r.fos.unwrap();
        assert!((fos - 3.065295410620477).abs() <= 1e-12, "{mixed}: {fos}");
        let p = report_of(&fixture(plain));
        assert_ne!(fos.to_bits(), first(&p).fos.unwrap().to_bits());
    }
}

/// E20l §1, API: el diagnóstico de caras (`interslice_shear_ratio`) de B̄ con un material sin región es el del modelo
/// sin él, bit a bit (misma partición y mismos pesos que el estático).
#[test]
fn t01_the_face_diagnostic_does_not_see_a_material_without_region() {
    let ratio = |name: &str, method: &str| {
        let doc = with_methods(&fixture(name), &[method]);
        let model = model_of(&doc);
        let report = analyze(&model).expect("se analiza");
        interslice_shear_ratio(&model, first(&report))
            .expect("el diagnóstico se evalúa")
            .map(f64::to_bits)
    };
    for method in ["spencer", "morgenstern_price"] {
        let (a, b) = (
            ratio("t01_bbar_orig", method),
            ratio("t01_bbar_unused", method),
        );
        assert!(a.is_some(), "premisa: {method} da una razón");
        assert_eq!(a, b, "{method}");
    }
}

/// E20l §1, búsqueda: con un material sin región la búsqueda de B̄ da el mismo informe que sin él (superficie crítica,
/// FS y dovelas bit a bit), porque cada candidata decide con sus propias columnas. La grilla acotada (entrada en la
/// cresta, salida en el pie) hace que la crítica tenga 28 dovelas sin el material y 29 con la regla de `d7574304`.
#[test]
fn t01_a_search_with_an_unused_material_is_the_search_without_it() {
    let narrowed = |name: &str| {
        let mut doc = fixture(name);
        doc["analysis"]["search"] = json!({
            "type": "circular_entry_exit", "entry": [40, 55], "exit": [0, 12],
            "n_entry": 3, "n_exit": 3, "n_radius": 3, "max_radius_factor": 4.0, "refine": false
        });
        doc
    };
    let a = report_of(&narrowed("t01_bbar_search_orig"));
    let b = report_of(&narrowed("t01_bbar_search_unused"));
    assert_same_report("búsqueda B̄", first(&a), first(&b));
    assert_eq!(
        serde_json::to_string(&first(&a).surface).unwrap(),
        serde_json::to_string(&first(&b).surface).unwrap()
    );
    assert_eq!(
        first(&a).search.as_ref().map(|s| (s.evaluated, s.valid)),
        first(&b).search.as_ref().map(|s| (s.evaluated, s.valid))
    );
}

/// E20l §1, búsqueda: la superficie crítica de una búsqueda con la regla activa en unas candidatas y en otras no se
/// analiza como superficie fija con el mismo resultado bit a bit (cada candidata decide con sus propias columnas, la
/// misma decisión en la búsqueda y en el informe final).
#[test]
fn t01_the_critical_surface_of_a_mixed_search_is_its_fixed_analysis() {
    for name in [
        "t01_bbar_mixed_active",
        "t01_dww_mixed_active",
        "t01_usace_mixed_active",
    ] {
        let mut doc = fixture(name);
        doc["analysis"].as_object_mut().unwrap().remove("surface");
        doc["analysis"]["search"] = json!({
            "type": "circular_entry_exit", "n_entry": 5, "n_exit": 5, "n_radius": 4,
            "max_radius_factor": 4.0, "refine": false
        });
        let searched = report_of(&doc);
        let critical = first(&searched);
        let ogs_core::report::SurfaceOut::Circle(c) = &critical.surface else {
            panic!("la búsqueda circular da un círculo");
        };
        let fixed = report_of(&with_circle(&fixture(name), c.xc, c.yc, c.r));
        assert_same_report(
            &format!("{name}: crítica de la búsqueda"),
            critical,
            first(&fixed),
        );
    }
}

// ------------------------------------------------------------------------------------------------- E20l §2

/// Las coordenadas de `xc = …, yc = …, r = …` del mensaje de una candidata (se escriben con su representación más
/// corta, que vuelve a leerse igual).
fn circle_of(msg: &str) -> (f64, f64, f64) {
    let number = |key: &str| -> f64 {
        let at = msg
            .find(key)
            .unwrap_or_else(|| panic!("{msg}: falta {key}"))
            + key.len();
        let tail = &msg[at..];
        let end = tail.find([',', ')', ';', ' ']).unwrap_or(tail.len());
        tail[..end]
            .parse()
            .unwrap_or_else(|_| panic!("{msg}: {key}"))
    };
    (number("xc = "), number("yc = "), number("r = "))
}

fn assert_names_surface_stage_slice_field(msg: &str) {
    assert!(msg.contains(CODE), "el código: {msg}");
    assert!(msg.contains("círculo"), "la superficie: {msg}");
    assert!(msg.contains("xc = ") && msg.contains("yc = ") && msg.contains("r = "));
    assert!(msg.contains("etapa"), "la etapa: {msg}");
    assert!(msg.contains("dovela"), "la dovela: {msg}");
    assert!(
        msg.contains("cohesion") || msg.contains("tan_phi") || msg.contains("weight"),
        "el campo: {msg}"
    );
}

/// E20l §2: en la búsqueda circular (Bishop) 149 de 350 candidatas dan `rapid_drawdown_non_finite_strength` y con
/// `d7574304` la búsqueda terminaba `converged` con FS `2.0856235777058054`: ahora aborta y nombra la candidata, la
/// etapa, la dovela y el campo; el candidato nombrado, como superficie fija, da el mismo error.
#[test]
fn t02_a_circular_search_aborts_on_a_non_finite_candidate() {
    let doc = fixture("t02_circular_search");
    let msg = nonfinite_message(&doc);
    assert_names_surface_stage_slice_field(&msg);
    let (xc, yc, r) = circle_of(&msg);
    let mut fixed = doc.clone();
    fixed["analysis"].as_object_mut().unwrap().remove("search");
    fixed["analysis"]["surface"] = json!({"type": "circle", "xc": xc, "yc": yc, "r": r});
    let fixed_msg = nonfinite_message(&fixed);
    assert!(
        msg.starts_with(fixed_msg.as_str()) || msg.contains(fixed_msg.as_str()),
        "la candidata nombrada falla como superficie fija: «{fixed_msg}» no está en «{msg}»"
    );
}

/// E20l §2: el espejo aborta igual, y nombra el mismo estado (etapa y campo).
#[test]
fn t02_the_mirror_aborts_too() {
    let msg = nonfinite_message(&mirror(&fixture("t02_circular_search")));
    assert_names_surface_stage_slice_field(&msg);
    let direct = nonfinite_message(&fixture("t02_circular_search"));
    let stage = |m: &str| m.split("etapa ").nth(1).map(|t| t.chars().next().unwrap());
    assert_eq!(stage(&msg), stage(&direct));
}

/// E20l §2: la búsqueda no circular (Spencer; 139 de 350 semillas daban el error y el análisis devolvía FS
/// `1.6730211794538181`) aborta, y también con el refinamiento activo.
#[test]
fn t02_a_noncircular_search_aborts_on_a_non_finite_seed() {
    let doc = fixture("t02_noncircular_search");
    assert_names_surface_stage_slice_field(&nonfinite_message(&doc));
    let mut refined = doc.clone();
    refined["analysis"]["search"]["refine"] = json!(true);
    assert_names_surface_stage_slice_field(&nonfinite_message(&refined));
}

/// E20l §2, guarda: la superficie fija con resistencia no finita sigue fallando como antes (E20j §2), con la etapa y la
/// dovela en el mensaje (la rutina que usa la búsqueda es la misma).
#[test]
fn t02_a_fixed_non_finite_surface_keeps_its_error() {
    let msg = nonfinite_message(&fixture("t02_fixed_nonfinite"));
    assert!(msg.contains(CODE), "{msg}");
    assert!(msg.contains("etapa 2") && msg.contains("dovela 2"), "{msg}");
}

/// E20l §2: una búsqueda sin ninguna superficie válida (entrada en la cresta plana x ∈ [50, 58], salida en [22, 30]:
/// 27 candidatas evaluadas, 0 válidas) porque todas las que se pueden resolver tienen una resistencia no finita: el error
/// es el de la resistencia no finita, no «ninguna superficie convergida» (que es lo que daba `d7574304`, sin la causa).
#[test]
fn t02_a_search_without_survivors_says_why() {
    let mut doc = fixture("t02_circular_search");
    doc["analysis"]["search"]["entry"] = json!([50, 58]);
    doc["analysis"]["search"]["exit"] = json!([22, 30]);
    for axis in ["n_entry", "n_exit", "n_radius"] {
        doc["analysis"]["search"][axis] = json!(3);
    }
    let msg = nonfinite_message(&doc);
    assert!(msg.contains(CODE), "{msg}");
    assert!(
        !msg.contains("no encontró ninguna superficie convergida"),
        "{msg}"
    );
    // Con el mismo error en el espejo.
    assert!(nonfinite_message(&mirror(&doc)).contains(CODE));
}

/// E20l §2, guarda: los descartes ordinarios no cambian. Con `c_r` finito y razonable la búsqueda converge y da el mismo
/// resultado que el análisis fijo de su círculo crítico.
#[test]
fn t02_guard_ordinary_discards_do_not_abort() {
    let mut doc = fixture("t02_circular_search");
    doc["materials"][0]["drawdown"] = json!({"c_r": 100.0, "phi_r": 20.0});
    let report = report_of(&doc);
    let r = first(&report);
    assert_eq!(r.status, SolveStatus::Converged);
    let search = r.search.as_ref().expect("hay búsqueda");
    assert!(search.valid > 0 && search.valid <= search.evaluated);
    let ogs_core::report::SurfaceOut::Circle(c) = &r.surface else {
        panic!("un círculo");
    };
    let mut fixed = doc.clone();
    fixed["analysis"].as_object_mut().unwrap().remove("search");
    fixed["analysis"]["surface"] = json!({"type": "circle", "xc": c.xc, "yc": c.yc, "r": c.r});
    assert_same_report(
        "crítica contra superficie fija",
        r,
        first(&report_of(&fixed)),
    );
}

// ------------------------------------------------------------------------------------------------- E20l §3 (FA6)

/// Un informe convergido no lleva un valor no finito (serde escribe un `NaN` o un `inf` como `null`).
fn assert_converged_report_is_finite(tag: &str, result: &MethodReport) {
    if result.status != SolveStatus::Converged {
        return;
    }
    let fos = result
        .fos
        .unwrap_or_else(|| panic!("{tag}: convergido sin FS"));
    assert!(fos.is_finite() && fos > 0.0, "{tag}: FS {fos}");
    let value = serde_json::to_value(result).unwrap();
    for (i, s) in value["slices"].as_array().unwrap().iter().enumerate() {
        for (key, v) in s.as_object().unwrap() {
            if key == "drawdown" {
                for (k, w) in v.as_object().unwrap() {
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

/// E20l §3 (FA6, W2B-03): los extremos de la envolvente cerca de φ_r = 90° dentro de una búsqueda. Con cada
/// `(φ_r, c_r)` la búsqueda da un informe cuyas dovelas son todas finitas, o aborta con
/// `rapid_drawdown_non_finite_strength`; nunca un informe con `null`, ni una crítica con parte del dominio sin evaluar.
/// Cubre el recurso `c_r = 0` (donde `1 − sin φ_r` se anula en `f64`), círculo y no circular.
#[test]
fn fa6_the_extremes_of_the_envelope_in_a_search_are_finite_or_an_explicit_error() {
    let mut ok = 0;
    let mut aborted = 0;
    for (phi, c_r) in [
        (16.0, 0.0),
        (60.0, 100.0),
        (89.0, 100.0),
        (89.999, 100.0),
        (89.9999995, 0.0),
        (89.9999995, 1.0),
        (89.9999995, 100.0),
        (89.999999999, 0.0),
        (89.999, 1e305),
        (89.9999995, 1e305),
    ] {
        for noncircular in [false, true] {
            let name = if noncircular {
                "t02_noncircular_search"
            } else {
                "t02_circular_search"
            };
            let mut doc = fixture(name);
            doc["materials"][0]["drawdown"] = json!({"c_r": c_r, "phi_r": phi});
            let tag = format!("φ_r = {phi}, c_r = {c_r}, {name}");
            match analyze(&model_of(&doc)) {
                Ok(report) => {
                    ok += 1;
                    let r = first(&report);
                    assert_converged_report_is_finite(&tag, r);
                    assert_eq!(
                        r.fos.map(f64::to_bits),
                        r.rapid_drawdown
                            .as_ref()
                            .and_then(|b| b.fos_final)
                            .map(f64::to_bits),
                        "{tag}: FS y FS final"
                    );
                }
                Err(OgsError::NoValidSurface(msg)) => {
                    aborted += 1;
                    assert!(msg.contains(CODE), "{tag}: {msg}");
                }
                Err(other) => panic!("{tag}: {other}"),
            }
        }
    }
    assert!(
        ok >= 6,
        "hay combinaciones ordinarias que se resuelven: {ok}"
    );
    assert!(aborted >= 2, "c_r = 1e305 aborta: {aborted}");
}

/// E20l §3 (FA6): la superficie crítica de una búsqueda con φ_r = 89.9999995° y el recurso `c_r = 0` es, como superficie
/// fija, el mismo análisis bit a bit (la búsqueda y el informe final usan el mismo evaluador y el mismo mínimo).
#[test]
fn fa6_the_critical_surface_at_the_extreme_is_its_fixed_analysis() {
    for c_r in [0.0, 100.0] {
        let mut doc = fixture("t02_circular_search");
        doc["materials"][0]["drawdown"] = json!({"c_r": c_r, "phi_r": 89.9999995});
        let report = report_of(&doc);
        let r = first(&report);
        assert_eq!(r.status, SolveStatus::Converged, "c_r = {c_r}");
        let ogs_core::report::SurfaceOut::Circle(c) = &r.surface else {
            panic!("un círculo");
        };
        let mut fixed = doc.clone();
        fixed["analysis"].as_object_mut().unwrap().remove("search");
        fixed["analysis"]["surface"] = json!({"type": "circle", "xc": c.xc, "yc": c.yc, "r": c.r});
        assert_same_report(&format!("c_r = {c_r}"), r, first(&report_of(&fixed)));
    }
}
