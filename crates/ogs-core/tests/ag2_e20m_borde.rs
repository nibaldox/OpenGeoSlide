//! AG-W2, E20m §5 (hueco 3): la crítica **poligonal** de una búsqueda no circular en el borde de activación de la regla de
//! peso de E20g (contrato `briefs/10_CONTRATOS_AG.md`, «E20m», punto 5; revisión Terra de `8379cba4`).
//!
//! El modelo es una cuña de relleno sobre una capa débil delgada (`weak`, φ = 6°) y una base fuerte: la búsqueda no circular
//! de B̄ y de Duncan sigue la capa y da una polilínea con FS ≈ 1,08 frente a ≈ 1,49 del mejor círculo. Una lente `γsat = 28`
//! (`lens`, tallada de la capa débil con su misma resistencia) tiene su arista superior sobre un segmento de esa polilínea,
//! desplazada `k` tolerancias (`tol = 1e-9·escala = 6e-8` m): como la base de las dovelas **es** el segmento, el solape de
//! la lente con el suelo de cada dovela vale exactamente `k·tol` y la regla pasa de inerte a activa al cruzar `tol`.
//!
//! | Qué se prueba | Prueba |
//! |---|---|
//! | la crítica es poligonal y no es el mejor círculo | `m05_the_critical_of_the_weak_layer_is_polygonal` |
//! | pasos de −10 a +10 tolerancias: inerte hasta 0,9·tol, activa desde 1,1·tol (B̄ y Duncan), sobre la crítica fija | `m05_the_rule_switches_at_the_tolerance_on_the_polyline_critical` |
//! | en cada paso la crítica de la búsqueda (que sigue a la lente) cruza el borde y, evaluada como superficie fija, da lo mismo bit a bit | `m05_the_critical_of_each_step_is_its_fixed_analysis` |
//! | una región solo fuera de la masa no la activa | `m05_a_region_outside_the_sliding_mass_does_not_activate_the_rule` |
//!
//! Sobre «bit a bit»: la superficie fija se arma desde el valor `f64` de la polilínea del informe (`Value`, sin pasar por el
//! texto), que es exacto. Desde E20s (H-04) releer **el texto** del informe con el lector JSON del motor (`serde_json` con
//! `float_roundtrip`) da los mismos bits; antes podía cambiar 1 ULP un vértice (p. ej. `14.977293070128331` se leía
//! `14.977293070128333`), y entonces las dovelas diferían en ~1e-14 relativos y el FS en ~1e-16, ajeno a esta regla.

use ogs_core::analyze;
use ogs_core::model::Model;
use ogs_core::report::{AnalysisReport, MethodReport, SurfaceOut};
use serde_json::{Value, json};

/// La tolerancia del modelo: `1e-9·escala`, con la escala 60 m (el ancho).
const TOL: f64 = 1e-9 * 60.0;

/// La región `γsat ≠ γ` tallada de la capa débil: `[xa, ya_arriba, xb, yb_arriba, espesor]`.
type Lens = [f64; 5];

fn model_doc(method: &str, search: bool, lens: Option<Lens>, lens_sat: f64) -> Value {
    let materials = json!([
        {"id": "fill", "name": "Fill", "model": "mohr_coulomb", "unit_weight": 19.0, "unit_weight_sat": 19.0,
         "cohesion": 10.0, "friction_angle": 30.0},
        {"id": "weak", "name": "Weak", "model": "mohr_coulomb", "unit_weight": 18.0, "unit_weight_sat": 18.0,
         "cohesion": 0.5, "friction_angle": 6.0},
        {"id": "base", "name": "Base", "model": "mohr_coulomb", "unit_weight": 21.0, "unit_weight_sat": 21.0,
         "cohesion": 60.0, "friction_angle": 40.0},
        {"id": "lens", "name": "Lens", "model": "mohr_coulomb", "unit_weight": 18.0, "unit_weight_sat": lens_sat,
         "cohesion": 0.5, "friction_angle": 6.0}
    ]);
    let mut regions = vec![
        json!({"material": "base", "polygon": [[0, 0], [0, 4], [60, 4], [60, 0]]}),
        json!({"material": "fill", "polygon": [[0, 6], [0, 8], [12, 8], [30, 20], [60, 20], [60, 6]]}),
    ];
    match lens {
        None => {
            regions.push(json!({"material": "weak", "polygon": [[0, 4], [0, 6], [60, 6], [60, 4]]}))
        }
        Some([xa, ya, xb, yb, th]) => {
            regions
                .push(json!({"material": "weak", "polygon": [[0, 4], [0, 6], [xa, 6], [xa, 4]]}));
            regions
                .push(json!({"material": "weak", "polygon": [[xb, 4], [xb, 6], [60, 6], [60, 4]]}));
            regions.push(json!({"material": "weak", "polygon": [[xa, 4], [xa, ya - th], [xb, yb - th], [xb, 4]]}));
            regions.push(json!({"material": "lens", "polygon": [[xa, ya - th], [xa, ya], [xb, yb], [xb, yb - th]]}));
            regions.push(
                json!({"material": "weak", "polygon": [[xa, ya], [xa, 6], [xb, 6], [xb, yb]]}),
            );
        }
    }
    let mut doc = json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": materials, "regions": regions,
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 3.5], [60, 3.5]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {
            "methods": ["spencer"], "slices": 16, "tolerance": 1e-10, "max_iterations": 500, "min_m_alpha": 0.2,
            "rapid_drawdown": {"method": method, "piezometric_line_before": [[0, 15.0], [30, 15.0], [45, 12.0], [60, 12.0]]}
        }
    });
    if search {
        doc["analysis"]["search"] = json!({
            "type": "circular_entry_exit", "n_entry": 5, "n_exit": 5, "n_radius": 5, "max_radius_factor": 6.0,
            "refine": true, "non_circular": {"seeds": 3, "max_vertices": 9}
        });
    }
    doc
}

fn report_of(doc: &Value) -> AnalysisReport {
    let model: Model =
        serde_json::from_value(doc.clone()).expect("el documento se lee como modelo");
    analyze(&model).expect("el documento se analiza")
}

fn first(report: &AnalysisReport) -> &MethodReport {
    &report.results[0]
}

/// La superficie de un informe como superficie fija del documento `doc` (sin búsqueda).
fn fixed(doc: &Value, surface: &SurfaceOut) -> Value {
    let mut out = doc.clone();
    out["analysis"].as_object_mut().unwrap().remove("search");
    out["analysis"]["surface"] = match surface {
        SurfaceOut::Circle(c) => json!({"type": "circle", "xc": c.xc, "yc": c.yc, "r": c.r}),
        SurfaceOut::Polyline { points } => json!({"type": "polyline", "points": points}),
    };
    out
}

fn without_drawdown(doc: &Value) -> Value {
    let mut out = doc.clone();
    out["analysis"]
        .as_object_mut()
        .unwrap()
        .remove("rapid_drawdown");
    out
}

fn slices_text(result: &MethodReport) -> String {
    serde_json::to_string(&result.slices).unwrap()
}

fn has_cut(result: &MethodReport, x: f64) -> bool {
    result
        .slices
        .iter()
        .any(|s| (s.x_left - x).abs() < 1e-9 || (s.x_right - x).abs() < 1e-9)
}

fn points_of(result: &MethodReport) -> Vec<[f64; 2]> {
    match &result.surface {
        SurfaceOut::Polyline { points } => points.clone(),
        SurfaceOut::Circle(c) => panic!("se esperaba una polilínea, no el círculo {c:?}"),
    }
}

/// La crítica de la búsqueda no circular del modelo sin lente.
fn critical_polyline(method: &str) -> Vec<[f64; 2]> {
    points_of(first(&report_of(&model_doc(method, true, None, 18.0))))
}

/// La lente cuya arista superior es el segmento `i` de la polilínea desplazado `delta` metros, entre el 25 % y el 75 % del
/// segmento, con el espesor `thickness`.
fn lens_on(points: &[[f64; 2]], i: usize, delta: f64, thickness: f64) -> Lens {
    let ([x0, y0], [x1, y1]) = (points[i], points[i + 1]);
    let line = |x: f64| y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    let (xa, xb) = (x0 + 0.25 * (x1 - x0), x0 + 0.75 * (x1 - x0));
    [xa, line(xa) + delta, xb, line(xb) + delta, thickness]
}

/// El segmento más largo de la polilínea con sus dos extremos dentro de la capa débil (entre 4,01 y 5,9 m).
fn segment_in_the_weak_layer(points: &[[f64; 2]]) -> usize {
    (0..points.len() - 1)
        .filter(|&k| {
            let (a, b) = (points[k], points[k + 1]);
            b[0] - a[0] > 3.0 && [a[1], b[1]].iter().all(|y| *y > 4.01 && *y < 5.9)
        })
        .max_by(|&j, &k| {
            let width = |m: usize| points[m + 1][0] - points[m][0];
            width(j).total_cmp(&width(k))
        })
        .expect("la crítica tiene un segmento largo dentro de la capa débil")
}

/// Cuánto se mueve la polilínea `b` respecto de `a` (la mayor diferencia de una coordenada; `inf` si no tienen los mismos
/// vértices).
fn drift(a: &[[f64; 2]], b: &[[f64; 2]]) -> f64 {
    if a.len() != b.len() {
        return f64::INFINITY;
    }
    a.iter()
        .zip(b)
        .flat_map(|(p, q)| [(p[0] - q[0]).abs(), (p[1] - q[1]).abs()])
        .fold(0.0, f64::max)
}

/// La polilínea autoconsistente del modelo: la crítica de la búsqueda con una lente cuya arista superior es su propio
/// segmento más largo de la capa débil (desplazamiento 0), iterada hasta que deja de moverse (< 1e-10 m). Con ella, una lente
/// desplazada `k` tolerancias queda a `k·tol` de la crítica de **su** búsqueda: la búsqueda se mueve ≈ 0,005·k·tol (medido
/// 2,7e-9 m a 10 tolerancias), no lo bastante para sacar el solape del orden de `k·tol`. Devuelve los vértices y el segmento.
fn self_consistent_polyline(method: &str) -> (Vec<[f64; 2]>, usize) {
    let mut points = critical_polyline(method);
    for _ in 0..12 {
        let i = segment_in_the_weak_layer(&points);
        let doc = model_doc(method, true, Some(lens_on(&points, i, 0.0, 0.005)), 28.0);
        let next = points_of(first(&report_of(&doc)));
        let moved = drift(&points, &next);
        points = next;
        if moved < 1e-10 {
            return (points.clone(), segment_in_the_weak_layer(&points));
        }
    }
    panic!("{method}: la crítica de la búsqueda con la lente sobre su segmento no converge");
}

const STEPS: [f64; 9] = [-10.0, -1.0, -0.5, 0.0, 0.5, 0.9, 1.1, 2.0, 10.0];

/// El hueco 3: la crítica no circular es genuinamente poligonal (no el mejor círculo).
#[test]
fn m05_the_critical_of_the_weak_layer_is_polygonal() {
    for method in ["bbar", "duncan_3_stage"] {
        let nc = report_of(&model_doc(method, true, None, 18.0));
        let polyline = first(&nc);
        let SurfaceOut::Polyline { points } = &polyline.surface else {
            panic!("{method}: la crítica no circular debe ser una polilínea");
        };
        assert!(points.len() >= 6, "{method}: {} vértices", points.len());
        let mut circular = model_doc(method, true, None, 18.0);
        circular["analysis"]["methods"] = json!(["bishop"]);
        circular["analysis"]["search"]
            .as_object_mut()
            .unwrap()
            .remove("non_circular");
        let best_circle = report_of(&circular);
        let (fp, fc) = (polyline.fos.unwrap(), first(&best_circle).fos.unwrap());
        assert!(
            matches!(first(&best_circle).surface, SurfaceOut::Circle(_)),
            "{method}: la búsqueda circular da un círculo"
        );
        assert!(
            fp < 1.2 && fc > 1.4 && fc - fp > 0.3,
            "{method}: polilínea {fp} frente al mejor círculo {fc}"
        );
    }
}

/// E20m §5: sobre la crítica poligonal fija, la lente con su arista superior a `k` tolerancias de la base de la dovela deja
/// la regla inerte hasta 0,9·tol y la activa desde 1,1·tol; en B̄ (sin material con `bbar`) inerte significa las dovelas del
/// estático y activa el corte de la línea de antes en x = 45; en Duncan, inerte significa el peso del control con
/// `γsat = γ` en la lente (la lente queda entre las dos líneas), y activa lo cambia.
#[test]
fn m05_the_rule_switches_at_the_tolerance_on_the_polyline_critical() {
    for method in ["bbar", "duncan_3_stage"] {
        let points = critical_polyline(method);
        let i = segment_in_the_weak_layer(&points);
        let surface = SurfaceOut::Polyline {
            points: points.clone(),
        };
        for k in STEPS {
            let lens = Some(lens_on(&points, i, k * TOL, 0.005));
            let doc = fixed(&model_doc(method, false, lens, 28.0), &surface);
            let control = fixed(&model_doc(method, false, lens, 18.0), &surface);
            let (r, c) = (report_of(&doc), report_of(&control));
            let (r, c) = (first(&r), first(&c));
            let active = k >= 1.1;
            let tag = format!("{method}, {k} tol");
            if method == "bbar" {
                let st = report_of(&without_drawdown(&doc));
                assert_eq!(
                    has_cut(r, 45.0),
                    active,
                    "{tag}: el corte de la línea de antes"
                );
                assert_eq!(
                    slices_text(r) == slices_text(first(&st)),
                    !active,
                    "{tag}: = estático"
                );
            }
            assert_eq!(
                slices_text(r) == slices_text(c),
                !active,
                "{tag}: = control con γsat = γ"
            );
            if !active {
                assert_eq!(
                    r.fos.map(f64::to_bits),
                    c.fos.map(f64::to_bits),
                    "{tag}: FS"
                );
            }
        }
    }
}

/// E20m §5: en cada paso la búsqueda con la lente da una crítica que, evaluada como superficie fija, tiene las mismas dovelas
/// (bit a bit, incluido el peso: la misma decisión de la regla) y el mismo FS. La crítica es una polilínea que sigue a la
/// lente (se mueve menos de 1e-8 m, una quinta parte de la tolerancia, en los pasos de ±10 tolerancias), así que **la
/// búsqueda misma** cruza el borde: su crítica es inerte hasta 0,9·tol y activa desde 1,1·tol, con el mismo criterio que sobre
/// la polilínea fija (corte en x = 45 en B̄, peso distinto del control con `γsat = γ` en Duncan).
#[test]
fn m05_the_critical_of_each_step_is_its_fixed_analysis() {
    for method in ["bbar", "duncan_3_stage"] {
        let (points, i) = self_consistent_polyline(method);
        for k in STEPS {
            let lens = Some(lens_on(&points, i, k * TOL, 0.005));
            let doc = model_doc(method, true, lens, 28.0);
            let searched = report_of(&doc);
            let critical = first(&searched);
            let tag = format!("{method}, {k} tol");
            let moved = drift(&points, &points_of(critical));
            assert!(moved < 1e-8, "{tag}: la crítica se mueve {moved:e} m");
            let again = report_of(&fixed(&doc, &critical.surface));
            let again = first(&again);
            assert_eq!(slices_text(critical), slices_text(again), "{tag}: dovelas");
            assert_eq!(
                critical.fos.map(f64::to_bits),
                again.fos.map(f64::to_bits),
                "{tag}: FS"
            );
            // La decisión de la regla en la crítica de la búsqueda.
            let control = report_of(&fixed(
                &model_doc(method, false, lens, 18.0),
                &critical.surface,
            ));
            let active = slices_text(critical) != slices_text(first(&control));
            if method == "bbar" {
                assert_eq!(
                    has_cut(critical, 45.0),
                    k >= 1.1,
                    "{tag}: el corte de la línea de antes"
                );
            }
            assert_eq!(
                active,
                k >= 1.1,
                "{tag}: regla activa en la crítica de la búsqueda"
            );
        }
    }
}

/// E20m §5: una región `γsat = 28` solo fuera de la masa deslizante (x ∈ [56, 59], más allá de la entrada de la crítica en
/// x ≈ 52) no activa la regla aunque sea gruesa: la crítica fija da las dovelas del control con `γsat = γ`, y la de la
/// búsqueda con esa región es la superficie fija del mismo análisis.
#[test]
fn m05_a_region_outside_the_sliding_mass_does_not_activate_the_rule() {
    for method in ["bbar", "duncan_3_stage"] {
        let points = critical_polyline(method);
        let outside: Lens = [56.0, 5.5, 59.0, 5.5, 1.0];
        let lens = Some(outside);
        let surface = SurfaceOut::Polyline {
            points: points.clone(),
        };
        let doc = fixed(&model_doc(method, false, lens, 28.0), &surface);
        let control = fixed(&model_doc(method, false, lens, 18.0), &surface);
        let (r, c) = (report_of(&doc), report_of(&control));
        assert!(
            first(&r).slices.iter().all(|s| s.x_right < 56.0),
            "{method}: la masa queda a la izquierda de la región"
        );
        assert_eq!(
            slices_text(first(&r)),
            slices_text(first(&c)),
            "{method}: = control"
        );
        if method == "bbar" {
            let st = report_of(&without_drawdown(&doc));
            assert_eq!(
                slices_text(first(&r)),
                slices_text(first(&st)),
                "{method}: = estático"
            );
            assert!(!has_cut(first(&r), 45.0));
        }
        // La búsqueda con la región: la crítica es la superficie fija del mismo análisis.
        let searched_doc = model_doc(method, true, lens, 28.0);
        let searched = report_of(&searched_doc);
        let critical = first(&searched);
        assert!(
            critical.slices.iter().all(|s| s.x_right < 56.0),
            "{method}: la crítica no toca la región"
        );
        let again = report_of(&fixed(&searched_doc, &critical.surface));
        assert_eq!(
            slices_text(critical),
            slices_text(first(&again)),
            "{method}: dovelas"
        );
        let control_critical = report_of(&fixed(
            &model_doc(method, true, lens, 18.0),
            &critical.surface,
        ));
        assert_eq!(
            slices_text(critical),
            slices_text(first(&control_critical)),
            "{method}: = control"
        );
    }
}
