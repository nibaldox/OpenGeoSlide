//! AG-W2, E20m: el empate de redondeo en la activación de la regla de peso de E20g y su coherencia en las búsquedas
//! (contrato `briefs/10_CONTRATOS_AG.md`, «E20m · Cierre E20l»; revisión de cierre del commit `fa7b7eaa`).
//!
//! Cada prueba falla sin su corrección (RED) salvo las que dicen ser guardas.
//!
//! | Enmienda | Contramodelo | Qué se prueba |
//! |---|---|---|
//! | E20m §1 | `m01_bbar_wedge` | una cuña cuya arista superior ES la cuerda de la dovela (solape exacto 0) no activa la regla: partición y dovelas del estático, bit a bit, y en el espejo |
//! | E20m §1 | `m01_*` levantada | una cuña con solape real (1e-6 m, 1e-3 m) sigue activándola; con 1e-9 m (bajo la tolerancia) no |
//! | E20m §1 | lente secante | una lente cuya arista es la cuerda de la candidata no activa la regla en ninguna posición (antes dependía del redondeo) |
//! | E20m §4 | lente secante | la crítica de una búsqueda, evaluada como superficie fija, da las mismas dovelas y el mismo FS (circular y no circular, B̄ y DWW) |

use ogs_core::analyze;
use ogs_core::model::Model;
use ogs_core::report::{AnalysisReport, MethodReport, SurfaceOut};
use serde_json::{Value, json};

const WEDGE: &str = include_str!("data/ag2_e20m/m01_bbar_wedge.ogs.json");

fn wedge() -> Value {
    serde_json::from_str(WEDGE).expect("el fixture es JSON")
}

fn report_of(doc: &Value) -> AnalysisReport {
    let model: Model =
        serde_json::from_value(doc.clone()).expect("el documento se lee como modelo");
    analyze(&model).expect("el documento se analiza")
}

fn first(report: &AnalysisReport) -> &MethodReport {
    &report.results[0]
}

fn without_drawdown(doc: &Value) -> Value {
    let mut out = doc.clone();
    out["analysis"]
        .as_object_mut()
        .unwrap()
        .remove("rapid_drawdown");
    out
}

fn with_surface(doc: &Value, surface: &SurfaceOut) -> Value {
    let mut out = doc.clone();
    out["analysis"].as_object_mut().unwrap().remove("search");
    out["analysis"]["surface"] = match surface {
        SurfaceOut::Circle(c) => json!({"type": "circle", "xc": c.xc, "yc": c.yc, "r": c.r}),
        SurfaceOut::Polyline { points } => json!({"type": "polyline", "points": points}),
    };
    out
}

/// Las dovelas como texto (`f64` con su representación más corta que vuelve a leerse al mismo valor): dos textos iguales
/// son dos listas de dovelas iguales bit a bit.
fn slices_text(result: &MethodReport) -> String {
    serde_json::to_string(&result.slices).unwrap()
}

fn bounds(result: &MethodReport) -> Vec<(f64, f64)> {
    result
        .slices
        .iter()
        .map(|s| (s.x_left, s.x_right))
        .collect()
}

fn has_cut(result: &MethodReport, x: f64) -> bool {
    result
        .slices
        .iter()
        .any(|s| (s.x_left - x).abs() < 1e-9 || (s.x_right - x).abs() < 1e-9)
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
    pts.as_array_mut().unwrap().reverse();
    pts
}

/// El espejo `x → −x` del documento con un círculo fijo (la dirección de deslizamiento invertida).
fn mirror(doc: &Value) -> Value {
    let mut out = doc.clone();
    for region in out["regions"].as_array_mut().unwrap() {
        region["polygon"] = neg(&region["polygon"]);
    }
    let line = out["water"]["piezometric_line"].clone();
    out["water"]["piezometric_line"] = neg_line(&line);
    let before = out["analysis"]["rapid_drawdown"]["piezometric_line_before"].clone();
    out["analysis"]["rapid_drawdown"]["piezometric_line_before"] = neg_line(&before);
    let xc = out["analysis"]["surface"]["xc"].as_f64().unwrap();
    out["analysis"]["surface"]["xc"] = json!(-xc);
    let direction = out["slope"]["direction"].as_str().unwrap_or("auto");
    out["slope"]["direction"] = json!(match direction {
        "left_to_right" => "right_to_left",
        "right_to_left" => "left_to_right",
        _ => "auto",
    });
    out
}

/// Levanta `dy` la arista superior de la cuña (y la inferior del núcleo que la cubre): el vértice sobre el arco deja de
/// estar sobre él y la cuña tiene un solape real con la cuerda de esa dovela.
fn lifted(doc: &Value, dy: f64) -> Value {
    let mut out = doc.clone();
    for region in out["regions"].as_array_mut().unwrap() {
        let is_wedge = region["material"] == "wedge";
        let first = region["polygon"][0].clone();
        let covers = first == json!([39.78460969082653, 7.397224615748094]);
        if is_wedge {
            for k in [2, 3] {
                let y = region["polygon"][k][1].as_f64().unwrap();
                region["polygon"][k][1] = json!(y + dy);
            }
        } else if covers {
            for k in [0, 1] {
                let y = region["polygon"][k][1].as_f64().unwrap();
                region["polygon"][k][1] = json!(y + dy);
            }
        }
    }
    out
}

// ------------------------------------------------------------------------------------------------- E20m §1

/// E20m §1 (M-01): la cuña `wedge` (γsat = 28) tiene su arista superior sobre la cuerda de la dovela 13 de la partición
/// previa (un vértice sobre el arco y un cruce arco–arista): el solape es 0 en aritmética exacta y 1 ULP positivo por
/// redondeo. Con `fa7b7eaa` B̄ activaba la regla y recortaba en x = 22 y 40 (19 dovelas, FS `3.320118269869941`); el
/// estático tiene 17 y `3.3211827125864724` (E20s: con la lectura exacta de `9.136693707285227` y `9.736693707285227`; antes
/// `serde_json` los leía 1 ULP lejos y daba `3.321182712586472`). B̄ sin material con `bbar` es el estático bit a bit.
#[test]
fn m01_a_wedge_whose_top_edge_is_the_chord_does_not_activate_the_rule() {
    let doc = wedge();
    let static_report = report_of(&without_drawdown(&doc));
    let bbar = report_of(&doc);
    let (s, b) = (first(&static_report), first(&bbar));
    assert_eq!(s.slices.len(), 17, "premisa: la partición estática");
    assert_eq!(
        s.fos.map(f64::to_bits),
        Some(3.3211827125864724_f64.to_bits())
    );
    assert_eq!(b.slices.len(), 17, "B̄ recortó en la línea de antes");
    assert!(!has_cut(b, 22.0) && !has_cut(b, 40.0));
    assert_eq!(bounds(b), bounds(s));
    assert_eq!(b.fos.map(f64::to_bits), s.fos.map(f64::to_bits));
    assert_eq!(slices_text(b), slices_text(s));
}

/// E20m §1: el espejo del mismo caso (el redondeo del espejo es otro) tampoco activa la regla.
#[test]
fn m01_the_mirror_does_not_activate_the_rule_either() {
    let doc = mirror(&wedge());
    let static_report = report_of(&without_drawdown(&doc));
    let bbar = report_of(&doc);
    let (s, b) = (first(&static_report), first(&bbar));
    assert_eq!(b.slices.len(), s.slices.len());
    assert_eq!(slices_text(b), slices_text(s));
    assert_eq!(b.fos.map(f64::to_bits), s.fos.map(f64::to_bits));
}

/// E20m §1: el mismo caso con el solape real que levanta la cuña (1e-6 m y 1e-3 m, muy por encima de la tolerancia del
/// motor `1e-9·escala = 5.5e-8` m) sigue activando la regla: cortes en x = 22 y 40, y el estático no lo tiene. Con 1e-9 m
/// (solape de 5e-10 m, bajo la tolerancia) no la activa. También en el espejo.
#[test]
fn m01_a_real_overlap_above_the_tolerance_still_activates_the_rule() {
    for dy in [1e-6, 1e-3] {
        for mirrored in [false, true] {
            let sign = if mirrored { -1.0 } else { 1.0 };
            let mut doc = lifted(&wedge(), dy);
            if mirrored {
                doc = mirror(&doc);
            }
            let static_report = report_of(&without_drawdown(&doc));
            let bbar = report_of(&doc);
            let (s, b) = (first(&static_report), first(&bbar));
            assert_eq!(s.slices.len(), 17, "dy = {dy}: premisa estática");
            assert!(
                b.slices.len() > s.slices.len()
                    && has_cut(b, sign * 22.0)
                    && has_cut(b, sign * 40.0),
                "dy = {dy}, espejo = {mirrored}: la regla debe estar activa ({} dovelas)",
                b.slices.len()
            );
        }
    }
    let doc = lifted(&wedge(), 1e-9);
    let (s, b) = (report_of(&without_drawdown(&doc)), report_of(&doc));
    assert_eq!(
        slices_text(first(&b)),
        slices_text(first(&s)),
        "1e-9 m: bajo la tolerancia"
    );
}

// ------------------------------------------------------------------------------------------------- E20m §1 y §4

/// El modelo de `m01_bbar_wedge` con una búsqueda de la superficie (circular, o no circular con Spencer), el método de
/// desembalse `method` y la lente `lens` bajo el núcleo: `(xa, ya, xb, yb, espesor)`, el polígono de la lente
/// `γsat = 28` (o 18 si `sat` es `false`: el control donde la regla es inerte por construcción).
fn lens_model(method: &str, non_circular: bool, lens: Option<[f64; 5]>, sat: bool) -> Value {
    let mut doc = wedge();
    doc["analysis"]["rapid_drawdown"]["method"] = json!(method);
    doc["analysis"]["methods"] = json!([if non_circular { "spencer" } else { "bishop" }]);
    doc["analysis"].as_object_mut().unwrap().remove("surface");
    let mut search = json!({
        "type": "circular_entry_exit", "entry": [40, 55], "exit": [0, 16],
        "n_entry": 4, "n_exit": 4, "n_radius": 4, "max_radius_factor": 4.0, "refine": false
    });
    if non_circular {
        search["non_circular"] = json!({"seeds": 2, "max_vertices": 9});
    }
    doc["analysis"]["search"] = search;
    let mut materials: Vec<Value> = doc["materials"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|m| m["id"] != "wedge")
        .cloned()
        .collect();
    materials.push(json!({
        "id": "lens", "name": "Lens", "model": "mohr_coulomb", "unit_weight": 18.0,
        "unit_weight_sat": if sat { 28.0 } else { 18.0 }, "cohesion": 10.0, "friction_angle": 28.0
    }));
    doc["materials"] = json!(materials);
    let mut regions: Vec<Value> = doc["regions"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|r| r["material"] == "toe" || r["material"] == "shell")
        .cloned()
        .collect();
    match lens {
        None => regions
            .push(json!({"material": "core", "polygon": [[32, 0], [32, 18], [55, 18], [55, 0]]})),
        Some([xa, ya, xb, yb, th]) => {
            regions.push(
                json!({"material": "core", "polygon": [[32, 0], [32, 18], [xa, 18], [xa, 0]]}),
            );
            regions.push(
                json!({"material": "core", "polygon": [[xb, 0], [xb, 18], [55, 18], [55, 0]]}),
            );
            regions.push(json!({"material": "core", "polygon": [[xa, 0], [xa, ya - th], [xb, yb - th], [xb, 0]]}));
            regions.push(json!({"material": "lens", "polygon": [[xa, ya - th], [xa, ya], [xb, yb], [xb, yb - th]]}));
            regions.push(
                json!({"material": "core", "polygon": [[xa, ya], [xa, 18], [xb, 18], [xb, yb]]}),
            );
        }
    }
    doc["regions"] = json!(regions);
    doc
}

/// La lente secante a la candidata `c` entre `xm − 0.3` y `xm + 0.3`: su arista superior es la recta por los dos puntos del
/// arco (prolongada 0.5 m a cada lado), así que la dovela entre los dos cruces tiene por cuerda esa arista y un solape
/// exacto de 0 con la lente (que queda debajo). El arco fuera de los cruces queda sobre la recta, o sea en el núcleo.
fn secant_lens(c: &ogs_core::model::Circle, xm: f64) -> [f64; 5] {
    let arc = |x: f64| c.yc - (c.r * c.r - (x - c.xc).powi(2)).sqrt();
    let (x1, x2) = (xm - 0.3, xm + 0.3);
    let (y1, y2) = (arc(x1), arc(x2));
    let slope = (y2 - y1) / (x2 - x1);
    let (xa, xb) = (x1 - 0.5, x2 + 0.5);
    [xa, y1 + slope * (xa - x1), xb, y2 + slope * (xb - x2), 0.3]
}

/// La crítica circular del modelo sin lente.
fn critical_circle(method: &str) -> ogs_core::model::Circle {
    let report = report_of(&lens_model(method, false, None, false));
    match &first(&report).surface {
        SurfaceOut::Circle(c) => *c,
        SurfaceOut::Polyline { .. } => panic!("la búsqueda circular da un círculo"),
    }
}

/// E20m §1: con la lente secante a la candidata (solape exacto 0 en las posiciones donde la partición tiene la dovela entre los dos cruces, de las que `fa7b7eaa` activaba la regla
/// por redondeo en x = 35, 36 y 39) el círculo fijo da las dovelas y el FS del modelo con la lente `γsat = γ` (donde la regla
/// es inerte por construcción), bit a bit, en B̄ y en DWW, y en el espejo.
#[test]
fn m01_a_secant_lens_never_activates_the_rule() {
    for method in ["bbar", "duncan_3_stage"] {
        let c = critical_circle(method);
        let mut grazing = 0;
        for xm in [34.5, 35.0, 35.5, 36.0, 37.0, 38.0, 38.5, 39.0] {
            let lens = Some(secant_lens(&c, xm));
            // Premisa: la partición estática tiene la dovela entre los dos cruces, sin un corte uniforme dentro (con él las
            // dos mitades sí tocan la lente y la regla debe activarse): su cuerda es la arista de la lente.
            let plain = report_of(&without_drawdown(&with_surface(
                &lens_model(method, false, lens, true),
                &SurfaceOut::Circle(c),
            )));
            let between = first(&plain).slices.iter().any(|s| {
                (s.x_left - (xm - 0.3)).abs() < 1e-6 && (s.x_right - (xm + 0.3)).abs() < 1e-6
            });
            if !between {
                continue;
            }
            grazing += 1;
            let sat = with_surface(
                &lens_model(method, false, lens, true),
                &SurfaceOut::Circle(c),
            );
            let control = with_surface(
                &lens_model(method, false, lens, false),
                &SurfaceOut::Circle(c),
            );
            for mirrored in [false, true] {
                let (a, b) = if mirrored {
                    (mirror(&sat), mirror(&control))
                } else {
                    (sat.clone(), control.clone())
                };
                let (ra, rb) = (report_of(&a), report_of(&b));
                let tag = format!("{method}, xm = {xm}, espejo = {mirrored}");
                assert_eq!(
                    slices_text(first(&ra)),
                    slices_text(first(&rb)),
                    "{tag}: dovelas"
                );
                assert_eq!(
                    first(&ra).fos.map(f64::to_bits),
                    first(&rb).fos.map(f64::to_bits),
                    "{tag}: FS"
                );
            }
        }
        assert!(
            grazing >= 4,
            "{method}: {grazing} posiciones con la dovela entre los cruces"
        );
    }
}

/// E20m §4: la crítica de una búsqueda con la lente secante, evaluada como superficie fija, da la misma partición, las
/// mismas dovelas y el mismo FS (misma decisión de la regla): circular y no circular, B̄ y DWW, en 5 posiciones de la lente (x = 35 a 39, el núcleo desde x = 32).
/// La polilínea del informe se lee con la precisión del texto, así que las dovelas del caso no circular coinciden en la
/// partición y en el FS a 1e-12.
#[test]
fn m04_the_critical_of_a_search_is_its_fixed_analysis_with_a_lens_on_the_edge() {
    for method in ["bbar", "duncan_3_stage"] {
        let c = critical_circle(method);
        for xm in [35.0, 36.0, 37.0, 38.0, 39.0] {
            let lens = Some(secant_lens(&c, xm));
            for non_circular in [false, true] {
                let doc = lens_model(method, non_circular, lens, true);
                let searched = report_of(&doc);
                let critical = first(&searched);
                let fixed = report_of(&with_surface(&doc, &critical.surface));
                let again = first(&fixed);
                let tag = format!("{method}, xm = {xm}, no circular = {non_circular}");
                assert_eq!(bounds(critical), bounds(again), "{tag}: partición");
                let (fa, fb) = (critical.fos.unwrap(), again.fos.unwrap());
                if non_circular {
                    assert!(
                        (fa - fb).abs() <= 1e-12 * fa,
                        "{tag}: FS {fa} frente a {fb}"
                    );
                } else {
                    assert_eq!(slices_text(critical), slices_text(again), "{tag}: dovelas");
                    assert_eq!(fa.to_bits(), fb.to_bits(), "{tag}: FS");
                }
                // La misma decisión: con la regla activa el peso de B̄ y de las etapas es el de la línea de antes.
                let weights =
                    |r: &MethodReport| -> Vec<f64> { r.slices.iter().map(|s| s.weight).collect() };
                for (wa, wb) in weights(critical).iter().zip(weights(again)) {
                    assert!(
                        (wa - wb).abs() <= 1e-9 * wa.abs().max(1.0),
                        "{tag}: peso {wa} frente a {wb}"
                    );
                }
            }
        }
    }
}

// ------------------------------------------------------------------------------------------------- E20m §5 (D-02)

/// E20m §5 (D-02): el umbral depende de la extensión del modelo (`tol = 1e-9·escala`). El caso M-01 con la cuña levantada
/// 2e-6 m (solape ≈ 1e-6 m en la dovela) activa la regla con 55 m de ancho (`tol = 5.5e-8` m) y la deja inerte con 2000 m
/// (`tol = 2e-6` m) con la misma geometría local; con 1e-5 m (solape ≈ 5e-6 m) activa también con 2000 m. Modelos de la
/// revisión de Terra de `8379cba4`.
#[test]
fn m01_the_threshold_follows_the_extent_of_the_model() {
    let cases = [
        (
            include_str!("data/ag2_e20m/m01_lift_2e-06_width_55.ogs.json"),
            55.0,
            true,
        ),
        (
            include_str!("data/ag2_e20m/m01_lift_2e-06_width_2000.ogs.json"),
            2000.0,
            false,
        ),
        (
            include_str!("data/ag2_e20m/m01_lift_1e-05_width_2000.ogs.json"),
            2000.0,
            true,
        ),
    ];
    for (text, width, active) in cases {
        let doc: Value = serde_json::from_str(text).expect("el fixture es JSON");
        let bbar = report_of(&doc);
        let static_report = report_of(&without_drawdown(&doc));
        let (b, s) = (first(&bbar), first(&static_report));
        assert_eq!(s.slices.len(), 17, "ancho {width}: premisa estática");
        assert_eq!(
            slices_text(b) != slices_text(s),
            active,
            "ancho {width} m: la regla {} ({} dovelas)",
            if active {
                "debe estar activa"
            } else {
                "debe estar inerte"
            },
            b.slices.len()
        );
    }
}

// ------------------------------------------------------------------------------------------------- E20m §6 (H-01)

/// El bloque `rapid_drawdown` del informe como JSON.
fn drawdown_block(result: &MethodReport) -> Value {
    serde_json::to_value(
        result
            .rapid_drawdown
            .as_ref()
            .expect("el bloque rapid_drawdown"),
    )
    .unwrap()
}

/// E20m §6 (H-01): el contraejemplo de la revisión de MiniMax. B̄ sin material con `bbar`, círculo `(42, 36, 26)`, n = 16, la
/// línea de antes con un vértice en `59.999999958265896`, a menos de `min_width = 1e-9·(q − p)` por delante del nodo `60`
/// de la partición estática: el rebanador descarta el nodo, la dovela que empezaba en él (con la lente `γsat = 28`, solape
/// 1,001·tol) se fusiona con la anterior y su cuerda queda más alta (solape 0,9994·tol). El análisis pesó el suelo con la
/// línea de antes (recortó la masa en x = 35, vértice de esa línea), y el informe lo dice en
/// `rapid_drawdown.soil_weight_before_line`; con las dovelas del informe la regla daría «inerte». También en el espejo.
#[test]
fn h01_the_report_carries_the_decision_of_the_analysis_after_a_dropped_node() {
    let doc: Value =
        serde_json::from_str(include_str!("data/ag2_e20m/h01_node_dropped_bbar.ogs.json")).unwrap();
    for (mirrored, x_vertex) in [(false, 35.0), (true, -35.0)] {
        let doc = if mirrored { mirror(&doc) } else { doc.clone() };
        let report = report_of(&doc);
        let result = first(&report);
        assert_eq!(
            result.slices.len(),
            21,
            "espejo = {mirrored}: las dovelas del informe"
        );
        assert!(
            has_cut(result, x_vertex),
            "espejo = {mirrored}: el análisis recortó en el vértice de la línea de antes"
        );
        assert_eq!(
            drawdown_block(result)["soil_weight_before_line"],
            json!(true),
            "espejo = {mirrored}: el informe lleva la decisión del análisis"
        );
    }
}

/// E20m §6: el campo del informe es la decisión del análisis también donde la regla queda inerte, en B̄ y en los métodos por
/// etapas, con el espejo. En B̄ el caso M-01 es inerte (la cuña en la cuerda), con 1e-9 m también, y con 1e-6 m activo. Los
/// métodos de Duncan y de 1970 ya cortan en ambas líneas (x = 22 y 40): ese corte parte la dovela 13 y la cuña sí tiene un
/// solape real con las dos mitades, así que la regla está activa (FS `3.320118269869941`, distinto del `3.320160555735287` de
/// la misma cuña con `γsat = γ`); con `γsat = γ` en la cuña el campo es `false` en los tres métodos.
#[test]
fn h01_the_field_is_true_if_and_only_if_the_rule_weighed_with_the_line_of_before() {
    for method in ["bbar", "duncan_3_stage", "usace_2_stage"] {
        for (dy, sat) in [
            (None, 28.0),
            (Some(1e-6), 28.0),
            (Some(1e-9), 28.0),
            (None, 18.0),
            (Some(1e-6), 18.0),
        ] {
            let expected = sat != 18.0 && (method != "bbar" || dy == Some(1e-6));
            for mirrored in [false, true] {
                let mut doc = match dy {
                    Some(dy) => lifted(&wedge(), dy),
                    None => wedge(),
                };
                doc["analysis"]["rapid_drawdown"]["method"] = json!(method);
                for m in doc["materials"].as_array_mut().unwrap() {
                    if m["id"] == "wedge" {
                        m["unit_weight_sat"] = json!(sat);
                    }
                }
                if mirrored {
                    doc = mirror(&doc);
                }
                let report = report_of(&doc);
                assert_eq!(
                    drawdown_block(first(&report))["soil_weight_before_line"],
                    json!(expected),
                    "{method}, elevación {dy:?}, γsat {sat}, espejo = {mirrored}"
                );
            }
        }
    }
}
