//! E20m §5 y §6 (AG-W2): prueba de propiedad determinista de la decisión única de la regla de peso de E20g.
//!
//! **Historia.** E20m §5 supuso que la partición final refinaba la previa y que, por tanto, volver a decidir sobre las dovelas
//! del informe daba la misma respuesta. La revisión de MiniMax lo refutó (H-01): el rebanador descarta un nodo a menos de
//! `min_width` de un corte y la dovela que empezaba en él se fusiona con la anterior (familia E, abajo). Desde E20m §6 la
//! decisión se toma una vez por superficie y viaja en `rapid_drawdown.soil_weight_before_line`; esta prueba comprueba que el
//! campo del informe y el contexto que arma la API son los del análisis, y cuenta los casos en que decidir de nuevo sobre
//! `slices[]` daría otra cosa.
//!
//! Texto original de E20m §5:
//!
//!
//! El análisis decide si la regla está activa sobre la **partición previa** (`drawdown::soil_weight_rule_active` sobre las
//! dovelas de la etapa 1, o el rebanado de B̄ sin los cortes que solo pide la regla), y la API de caras
//! (`interslice_shear_ratio` → `drawdown::stage_prepared`) vuelve a decidir sobre las dovelas **finales** del informe, que
//! refinan la previa cuando la regla recorta. El argumento de que ambas decisiones coinciden es: dentro de una dovela sin
//! vértices el solape `techo − máx(piso, cuerda)` es lineal; los puntos medios de las dovelas nuevas quedan a ambos lados
//! del anterior; y en un círculo las subcuerdas bajan. Esta prueba lo comprueba con geometrías aleatorias de semilla fija:
//! una región `γsat ≠ γ` (cuña, lente fina, lente inclinada) cuya arista superior pasa sobre la cuerda de una dovela de la
//! superficie con desplazamientos del orden de la tolerancia, círculo y polilínea, B̄ con y sin material con `bbar`,
//! desembalse de Duncan, y el espejo de cada caso.

use crate::drawdown::{self, SurfaceRequest};
use crate::geometry::PreparedModel;
use crate::methods;
use crate::model::MethodKind;
use crate::model::Model;
use crate::surface::{Polyline, Surface};
use serde_json::{Value, json};

const BASE: &str = include_str!("../tests/data/ag2_e20m/m01_bbar_wedge.ogs.json");

/// xorshift64*: determinista, sin dependencias.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }

    fn unit(&mut self) -> f64 {
        (self.next() >> 11) as f64 / (1_u64 << 53) as f64
    }

    fn range(&mut self, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * self.unit()
    }

    fn pick<T: Copy>(&mut self, items: &[T]) -> T {
        items[(self.next() % items.len() as u64) as usize]
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Family {
    /// B̄ sin material con `bbar`: la partición previa es la del estático.
    BbarCircle,
    BbarPolyline,
    /// B̄ con `bbar` en el núcleo: la partición previa ya lleva los vértices de la línea de antes.
    BbarFilledCircle,
    BbarFilledPolyline,
    /// Duncan en tres etapas: la partición previa es la de la etapa 1.
    DuncanCircle,
    DuncanPolyline,
    /// Familia E de la revisión de MiniMax (H-03): B̄ sin material con `bbar` con un vértice de la línea de antes a menos de
    /// `min_width` **por delante** de un nodo de la partición previa (el nodo se descarta y la dovela que empezaba en él se
    /// fusiona con la anterior) y la lente en esa dovela: la partición final no refina la previa.
    NodeCircle,
    NodePolyline,
}

impl Family {
    fn method(self) -> &'static str {
        match self {
            Family::BbarCircle
            | Family::BbarPolyline
            | Family::BbarFilledCircle
            | Family::BbarFilledPolyline
            | Family::NodeCircle
            | Family::NodePolyline => "bbar",
            Family::DuncanCircle | Family::DuncanPolyline => "duncan_3_stage",
        }
    }

    fn polyline(self) -> bool {
        matches!(
            self,
            Family::BbarPolyline
                | Family::BbarFilledPolyline
                | Family::DuncanPolyline
                | Family::NodePolyline
        )
    }

    fn filled(self) -> bool {
        matches!(self, Family::BbarFilledCircle | Family::BbarFilledPolyline)
    }
}

/// La elevación del terreno del modelo base en `x` (cresta plana en 18 desde x = 26).
fn ground(x: f64) -> f64 {
    if x < 10.0 {
        4.0
    } else if x < 26.0 {
        10.0 + 0.5 * (x - 10.0)
    } else {
        18.0
    }
}

fn base_doc(family: Family, n: usize) -> Value {
    let mut doc: Value = serde_json::from_str(BASE).expect("el fixture es JSON");
    doc["analysis"]["slices"] = json!(n);
    doc["analysis"]["methods"] = json!([if family.polyline() {
        "spencer"
    } else {
        "bishop"
    }]);
    doc["analysis"]["rapid_drawdown"]["method"] = json!(family.method());
    let mut materials: Vec<Value> = doc["materials"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|m| m["id"] != "wedge")
        .cloned()
        .collect();
    for m in &mut materials {
        if m["id"] == "core" {
            m["unit_weight_sat"] = json!(18.0);
            if family.filled() {
                m["bbar"] = json!(0.5);
            }
        }
    }
    materials.push(json!({
        "id": "lens", "name": "Lens", "model": "mohr_coulomb", "unit_weight": 18.0,
        "unit_weight_sat": 28.0, "cohesion": 10.0, "friction_angle": 28.0
    }));
    doc["materials"] = json!(materials);
    let mut regions: Vec<Value> = doc["regions"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|r| r["material"] == "toe" || r["material"] == "shell")
        .cloned()
        .collect();
    regions.push(json!({"material": "core", "polygon": [[32, 0], [32, 18], [55, 18], [55, 0]]}));
    doc["regions"] = json!(regions);
    doc
}

/// Una superficie aleatoria del modelo base: un círculo, o una polilínea del pie de la cresta al pie del talud.
fn random_surface(rng: &mut Rng, polyline: bool) -> Value {
    if polyline {
        let x_end = rng.range(40.0, 53.0);
        let x_start = rng.range(11.0, 24.0);
        let k = 1 + (rng.next() % 3) as usize;
        let mut points = vec![json!([x_start, ground(x_start)])];
        for i in 1..=k {
            let t = i as f64 / (k + 1) as f64;
            let spacing = (x_end - x_start) / (k + 1) as f64;
            let x = x_start + (x_end - x_start) * t + rng.range(-0.3, 0.3) * spacing;
            let y = rng.range(3.0, 9.0) + 6.0 * (1.0 - 4.0 * (t - 0.5).powi(2)) * rng.unit();
            points.push(json!([x, y]));
        }
        points.push(json!([x_end, 18.0]));
        json!({"type": "polyline", "points": points})
    } else {
        json!({
            "type": "circle", "xc": rng.range(12.0, 36.0), "yc": rng.range(24.0, 56.0),
            "r": rng.range(18.0, 46.0)
        })
    }
}

fn surface_of(doc: &Value, pm: &PreparedModel) -> Option<Surface> {
    let spec = &doc["analysis"]["surface"];
    let declared = if spec["type"] == "circle" {
        Surface::Circle(crate::model::Circle {
            xc: spec["xc"].as_f64()?,
            yc: spec["yc"].as_f64()?,
            r: spec["r"].as_f64()?,
        })
    } else {
        let points: Vec<[f64; 2]> = spec["points"]
            .as_array()?
            .iter()
            .map(|p| [p[0].as_f64().unwrap(), p[1].as_f64().unwrap()])
            .collect();
        Surface::Polyline(Polyline::declared(points))
    };
    if declared.is_polyline() {
        declared.fit_to_ground(pm).ok()
    } else {
        Some(declared)
    }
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

/// El espejo `x → −x` de un documento con superficie fija.
fn mirror(doc: &Value) -> Value {
    let mut out = doc.clone();
    for region in out["regions"].as_array_mut().unwrap() {
        region["polygon"] = neg(&region["polygon"]);
    }
    let line = out["water"]["piezometric_line"].clone();
    out["water"]["piezometric_line"] = neg_line(&line);
    let before = out["analysis"]["rapid_drawdown"]["piezometric_line_before"].clone();
    out["analysis"]["rapid_drawdown"]["piezometric_line_before"] = neg_line(&before);
    let surface = out["analysis"]["surface"].clone();
    out["analysis"]["surface"] = if surface["type"] == "circle" {
        let mut s = surface;
        s["xc"] = json!(-s["xc"].as_f64().unwrap());
        s
    } else {
        json!({"type": "polyline", "points": neg_line(&surface["points"])})
    };
    out["slope"]["direction"] = json!("left_to_right");
    out
}

/// Cuánto se desplaza la arista superior de la lente respecto de la cuerda de la dovela, en unidades de la tolerancia del
/// modelo (o en metros si `Absolute`).
#[derive(Clone, Copy)]
enum Offset {
    Tol(f64),
    Absolute(f64),
}

const OFFSETS: &[Offset] = &[
    Offset::Absolute(0.0),
    Offset::Absolute(1e-15),
    Offset::Absolute(-1e-15),
    Offset::Tol(0.1),
    Offset::Tol(-0.1),
    Offset::Tol(0.5),
    Offset::Tol(0.9),
    Offset::Tol(0.999),
    Offset::Tol(1.001),
    Offset::Tol(1.1),
    Offset::Tol(2.0),
    Offset::Tol(-2.0),
    Offset::Tol(10.0),
    Offset::Absolute(1e-6),
    Offset::Absolute(1e-3),
    Offset::Absolute(-1e-3),
    Offset::Absolute(0.05),
];

/// Lo que una prueba cuenta de cada caso evaluado.
#[derive(Default, Debug)]
struct Tally {
    tried: usize,
    valid: usize,
    active: usize,
    inert: usize,
    near_tolerance: usize,
    /// Casos de la familia E en los que el rebanador descartó un nodo.
    node_dropped: usize,
    /// Casos en los que volver a decidir sobre las dovelas del informe daría otra decisión (la partición final no refina la previa).
    redecided_differs: usize,
    /// Casos inertes cuya mayor altura de lente en las dovelas finales está entre 1e-2·tol y tol, y casos activos entre tol
    /// y 10·tol: el umbral está dentro de la muestra, no solo sus lados.
    inert_below_tol: usize,
    active_above_tol: usize,
    compared_api: usize,
    ratios: usize,
    counterexamples: Vec<String>,
}

/// Construye el documento de un caso: la superficie aleatoria, una lente `γsat = 28` cuya arista superior pasa por la
/// cuerda de una dovela de la partición estática de esa superficie (más el desplazamiento y la inclinación), con el espesor
/// y la extensión aleatorios. `None` si el caso no es un modelo válido.
fn random_case(rng: &mut Rng, family: Family, tally: &mut Tally) -> Option<Value> {
    if matches!(family, Family::NodeCircle | Family::NodePolyline) {
        return random_case_node(rng, family, tally);
    }
    let n = rng.pick(&[8_usize, 12, 17, 24]);
    let mut doc = base_doc(family, n);
    doc["analysis"]["surface"] = random_surface(rng, family.polyline());
    let model: Model = serde_json::from_value(doc.clone()).ok()?;
    let prepared = crate::prepare(&model).ok()?;
    let surface = surface_of(&doc, &prepared.pm)?;
    let sliced =
        crate::slicer::slice_surface_cracked(&prepared.pm, &surface, n, &prepared.load_case, None)
            .ok()?;
    let candidates: Vec<_> = sliced
        .slices
        .iter()
        .filter(|s| s.x_left >= 33.0 && s.x_right <= 54.0 && s.width > 0.05)
        .collect();
    if candidates.is_empty() {
        return None;
    }
    let s = candidates[(rng.next() % candidates.len() as u64) as usize];
    let (xl, xr) = (s.x_left, s.x_right);
    let (yl, yr) = (s.y_base_left, s.y_base_right);
    let line = |x: f64| yl + (yr - yl) * (x - xl) / (xr - xl);
    let tol = prepared.pm.tol();
    let shift = |rng: &mut Rng| match rng.pick(OFFSETS) {
        Offset::Tol(t) => t * tol,
        Offset::Absolute(a) => a,
    };
    let (dl, dr) = match rng.next() % 4 {
        0 | 1 => {
            let d = shift(rng);
            (d, d)
        }
        2 => (shift(rng), shift(rng)),
        _ => {
            let d = shift(rng);
            (d, 0.5 * d)
        }
    };
    // La extensión de la lente: exactamente la dovela, o más allá de sus extremos (con ello los vértices de la lente son
    // cortes de la partición, dentro o fuera de la dovela).
    let ext = |rng: &mut Rng| rng.pick(&[0.0, 0.0, 0.05, 0.3, 1.0]);
    let (xa, xb) = ((xl - ext(rng)).max(32.001), (xr + ext(rng)).min(54.999));
    let thickness = |rng: &mut Rng| rng.pick(&[1e-6, 1e-5, 1e-3, 0.05, 0.3, 1.0]);
    let (tl, tr) = (thickness(rng), thickness(rng));
    let top = |x: f64, d: f64| line(x) + d;
    // `d` es el desplazamiento de la arista en el extremo de la dovela; fuera de ella la arista sigue la recta.
    let (ya_t, yb_t) = (
        top(xa, dl + (dr - dl) * (xa - xl) / (xr - xl)),
        top(xb, dl + (dr - dl) * (xb - xl) / (xr - xl)),
    );
    let (ya_b, yb_b) = (ya_t - tl, yb_t - tr);
    if [ya_t, yb_t].iter().any(|y| *y > 17.99) || [ya_b, yb_b].iter().any(|y| *y < 0.01) {
        return None;
    }
    if xb - xa < 0.05 {
        return None;
    }
    let mut regions: Vec<Value> = doc["regions"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|r| r["material"] != "core")
        .cloned()
        .collect();
    regions.push(json!({"material": "core", "polygon": [[32, 0], [32, 18], [xa, 18], [xa, 0]]}));
    regions.push(json!({"material": "core", "polygon": [[xb, 0], [xb, 18], [55, 18], [55, 0]]}));
    regions
        .push(json!({"material": "core", "polygon": [[xa, 0], [xa, ya_b], [xb, yb_b], [xb, 0]]}));
    regions.push(
        json!({"material": "lens", "polygon": [[xa, ya_b], [xa, ya_t], [xb, yb_t], [xb, yb_b]]}),
    );
    regions
        .push(json!({"material": "core", "polygon": [[xa, ya_t], [xa, 18], [xb, 18], [xb, yb_t]]}));
    doc["regions"] = json!(regions);
    if dl.abs().max(dr.abs()) < 4.0 * tol && dl.abs().max(dr.abs()) > 1e-3 * tol {
        tally.near_tolerance += 1;
    }
    Some(doc)
}

fn model_tol(model: &Model) -> f64 {
    PreparedModel::new(model).expect("modelo válido").tol()
}

/// La mayor altura, en las dovelas `slices`, de un tramo de la lente `γsat ≠ γ` sobre la mitad de la base (la medida del
/// predicado sin la tolerancia).
fn lens_height(model: &Model, slices: &[crate::slicer::Slice]) -> f64 {
    let pm = PreparedModel::new(model).expect("modelo válido");
    let lens = pm
        .materials
        .iter()
        .position(|m| m.unit_weight_sat == Some(28.0))
        .expect("la lente");
    let (mut column, mut scratch) = (Vec::new(), Vec::new());
    let mut best = f64::NEG_INFINITY;
    for s in slices.iter().filter(|s| !methods::is_inert(s)) {
        let x_mid = 0.5 * (s.x_left + s.x_right);
        let y_base = 0.5 * (s.y_base_left + s.y_base_right);
        pm.column(x_mid, &mut column, &mut scratch);
        for &(lo, hi, material) in &column {
            if material == lens {
                best = best.max(hi.min(s.y_top_mid) - lo.max(y_base));
            }
        }
    }
    best
}

/// La línea de antes del modelo base con un vértice más, `v`, sobre ella (la geometría de la línea no cambia): la línea de
/// antes es `[[0,16],[22,16],[40,13],[55,13]]`.
fn before_line_with(v: f64) -> Value {
    if v < 40.0 {
        let y = 16.0 + (13.0 - 16.0) * (v - 22.0) / 18.0;
        json!([[0, 16.0], [22, 16.0], [v, y], [40, 13.0], [55, 13.0]])
    } else {
        json!([[0, 16.0], [22, 16.0], [40, 13.0], [v, 13.0], [55, 13.0]])
    }
}

/// El caso de la familia E: un nodo `xn` de la partición estática de la superficie (el borde izquierdo de una dovela del
/// núcleo), un vértice `v` de la línea de antes a `0.5` o `0.9` veces `min_width` por delante de él (con él el rebanador
/// descarta el nodo), y la lente justo en la dovela que empezaba en `xn`, con su arista superior a `k·tol` de la cuerda.
fn random_case_node(rng: &mut Rng, family: Family, tally: &mut Tally) -> Option<Value> {
    let n = rng.pick(&[8_usize, 12, 16, 17, 24]);
    let mut doc = base_doc(family, n);
    doc["analysis"]["surface"] = random_surface(rng, family.polyline());
    let model: Model = serde_json::from_value(doc.clone()).ok()?;
    let prepared = crate::prepare(&model).ok()?;
    let surface = surface_of(&doc, &prepared.pm)?;
    let prior =
        crate::slicer::slice_surface_cracked(&prepared.pm, &surface, n, &prepared.load_case, None)
            .ok()?;
    let span = prior
        .slices
        .iter()
        .map(|s| s.x_right)
        .fold(f64::NEG_INFINITY, f64::max)
        - prior
            .slices
            .iter()
            .map(|s| s.x_left)
            .fold(f64::INFINITY, f64::min);
    let min_width = 1e-9 * span;
    let nodes: Vec<&crate::slicer::Slice> = prior
        .slices
        .iter()
        .skip(1)
        .filter(|s| s.x_left >= 34.0 && s.x_right <= 54.0 && s.x_right - s.x_left >= 0.3)
        .collect();
    if nodes.is_empty() {
        return None;
    }
    let target = nodes[(rng.next() % nodes.len() as u64) as usize];
    let xn = target.x_left;
    let v = xn - rng.pick(&[0.5, 0.9]) * min_width;
    // El vértice descarta el nodo: ninguna dovela de la partición con el corte empieza en `xn`.
    let case = prepared.load_case.with_extra_breaks(vec![v]);
    let with = crate::slicer::slice_surface_cracked(&prepared.pm, &surface, n, &case, None).ok()?;
    if with.slices.iter().any(|s| (s.x_left - xn).abs() < 1e-15) {
        return None;
    }
    tally.node_dropped += 1;
    let tol = prepared.pm.tol();
    let k = rng.pick(&[
        0.5, 0.9, 0.999, 1.001, 1.005, 1.01, 1.02, 1.05, 1.1, 1.5, 3.0,
    ]);
    let (xl, xr) = (target.x_left, target.x_right);
    let (yl, yr) = (target.y_base_left, target.y_base_right);
    let thickness = rng.pick(&[0.05, 0.3]);
    let (ya_t, yb_t) = (yl + k * tol, yr + k * tol);
    let (ya_b, yb_b) = (ya_t - thickness, yb_t - thickness);
    if [ya_t, yb_t].iter().any(|y| *y > 17.99) || [ya_b, yb_b].iter().any(|y| *y < 0.01) {
        return None;
    }
    let mut regions: Vec<Value> = doc["regions"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|r| r["material"] != "core")
        .cloned()
        .collect();
    let (xa, xb) = (xl, xr);
    regions.push(json!({"material": "core", "polygon": [[32, 0], [32, 18], [xa, 18], [xa, 0]]}));
    regions.push(json!({"material": "core", "polygon": [[xb, 0], [xb, 18], [55, 18], [55, 0]]}));
    regions
        .push(json!({"material": "core", "polygon": [[xa, 0], [xa, ya_b], [xb, yb_b], [xb, 0]]}));
    regions.push(
        json!({"material": "lens", "polygon": [[xa, ya_b], [xa, ya_t], [xb, yb_t], [xb, yb_b]]}),
    );
    regions
        .push(json!({"material": "core", "polygon": [[xa, ya_t], [xa, 18], [xb, 18], [xb, yb_t]]}));
    doc["regions"] = json!(regions);
    doc["analysis"]["rapid_drawdown"]["piezometric_line_before"] = before_line_with(v);
    tally.near_tolerance += 1;
    Some(doc)
}

/// El análisis de un caso y lo que la API reconstruye de él: `(decisión del análisis, campo del informe, contexto de la API
/// igual al del análisis, decisión que daría la regla sobre las dovelas del informe, modelo, resultado)`; `None` si el análisis
/// no da un resultado o si la comparación no aplica (en Duncan la etapa que gobierna es la 1 y la API no decide la regla).
struct Case {
    analysis: bool,
    field: bool,
    api_context_matches: bool,
    redecided: bool,
    model: Model,
    outcome: drawdown::SurfaceOutcome,
    report: crate::report::MethodReport,
}

fn decisions(doc: &Value) -> Option<Case> {
    let model: Model = serde_json::from_value(doc.clone()).ok()?;
    let prepared = crate::prepare(&model).ok()?;
    let surface = surface_of(doc, &prepared.pm)?;
    let spec = model.analysis.rapid_drawdown.as_ref()?;
    let envelopes = drawdown::envelopes(&model);
    let outcome = drawdown::run_surface(&SurfaceRequest {
        model: &model,
        pm: &prepared.pm,
        spec,
        envelopes: &envelopes,
        surface: &surface,
        n: model.analysis.slices,
        load_case: &prepared.load_case,
        method: model.analysis.methods[0],
        opts: &prepared.opts,
        interslice: model.analysis.interslice.as_ref(),
    })
    .ok()?;
    let analysis = outcome.stage_pm.weight_line.is_some();
    // La ruta del informe: `analyze` y el contexto que arma la API de caras sobre ese informe.
    let report = crate::analyze(&model).ok()?.results.into_iter().next()?;
    let block = report.rapid_drawdown.as_ref()?;
    if spec.method != crate::model::RapidDrawdownMethod::Bbar
        && block.governing_stage.unwrap_or(1) <= 1
    {
        return None;
    }
    let context = crate::faces_context(&model, &report).ok()?;
    let mut pm = PreparedModel::new(&model).ok()?;
    pm.pore = None;
    Some(Case {
        analysis,
        field: block.soil_weight_before_line,
        api_context_matches: context.weight_line == outcome.stage_pm.weight_line
            && context.stage_u.is_some(),
        redecided: drawdown::soil_weight_rule_active(&pm, &report.slices),
        model,
        outcome,
        report,
    })
}

fn run_family(family: Family, seed: u64, target: usize, mirrored: bool) -> Tally {
    let mut rng = Rng(seed);
    let mut tally = Tally::default();
    while tally.valid < target && tally.tried < target * 40 {
        tally.tried += 1;
        let Some(mut doc) = random_case(&mut rng, family, &mut tally) else {
            continue;
        };
        if mirrored {
            doc = mirror(&doc);
        }
        let Some(case) = decisions(&doc) else {
            continue;
        };
        let (analysis, model, outcome) = (case.analysis, case.model.clone(), &case.outcome);
        tally.valid += 1;
        tally.compared_api += 1;
        if analysis {
            tally.active += 1;
        } else {
            tally.inert += 1;
        }
        let tol = model_tol(&model);
        let height = lens_height(&model, &outcome.slices);
        if !analysis && height > 1e-2 * tol && height <= tol {
            tally.inert_below_tol += 1;
        }
        if analysis && height > tol && height <= 10.0 * tol {
            tally.active_above_tol += 1;
        }
        // H-01: la partición final puede no refinar la previa, así que la regla sobre las dovelas del informe puede dar otra
        // respuesta; se cuenta, y la API no la usa.
        if case.redecided != analysis {
            tally.redecided_differs += 1;
        }
        if case.field != analysis || !case.api_context_matches {
            tally.counterexamples.push(format!(
                "{family:?} espejo = {mirrored}, caso {}: análisis {analysis}, campo del informe {}, contexto de la API igual {}",
                tally.tried, case.field, case.api_context_matches
            ));
            continue;
        }
        // La razón de cara de la API es la que usó el informe, con la misma decisión (E20i §2).
        if tally.ratios < 40 && model.analysis.methods[0] == MethodKind::Spencer {
            let result = &case.report;
            let (Some(fos), Some(lambda)) = (result.fos, result.lambda) else {
                continue;
            };
            let from_report = methods::shear_ratio_of(
                &outcome.stage_pm,
                result.method,
                model.analysis.interslice.as_ref(),
                &outcome.slices,
                fos,
                lambda,
            );
            let from_api = crate::interslice_shear_ratio(&model, result).expect("la API evalúa");
            tally.ratios += 1;
            // La nota de E13k del informe sale de esa misma decisión: el aviso si la razón pasa de 3, la nota de «no
            // evaluado» si una cara cruza un material sin definición.
            let warned = result
                .warnings
                .iter()
                .any(|w| w == "interslice_shear_exceeds_strength");
            let not_evaluated = result
                .warnings
                .iter()
                .any(|w| w == "interslice_shear_not_evaluated");
            let expected = (
                from_api.is_some_and(|r| r > methods::INTERSLICE_SHEAR_LIMIT),
                from_api.is_none(),
            );
            if (warned, not_evaluated) != expected {
                tally.counterexamples.push(format!(
                    "{family:?} espejo = {mirrored}, caso {}: nota E13k {:?}, razón de la API {from_api:?}",
                    tally.tried,
                    (warned, not_evaluated)
                ));
            }
            if from_report.map(f64::to_bits) != from_api.map(f64::to_bits) {
                tally.counterexamples.push(format!(
                    "{family:?} espejo = {mirrored}, caso {}: razón de cara del informe {from_report:?}, de la API {from_api:?}",
                    tally.tried
                ));
            }
        }
    }
    tally
}

fn check(family: Family, seed: u64, mirrored: bool) {
    let target = 300;
    let tally = run_family(family, seed, target, mirrored);
    println!("{family:?} espejo = {mirrored}: {tally:?}");
    assert!(
        tally.counterexamples.is_empty(),
        "contraejemplos de la decisión: {:?}",
        tally.counterexamples
    );
    assert!(
        tally.valid >= target,
        "{family:?}: solo {} casos válidos de {} intentos",
        tally.valid,
        tally.tried
    );
    assert!(
        tally.active >= target / 10 && tally.inert >= target / 10,
        "{family:?}: la muestra debe tener casos activos e inertes: {tally:?}"
    );
    assert!(
        tally.inert_below_tol >= 10 && tally.active_above_tol >= 10,
        "{family:?}: la muestra debe tener alturas a ambos lados del umbral: {tally:?}"
    );
    // La hipótesis rota (H-01) se exige en el círculo y en el sentido directo: en una polilínea la cuerda de la dovela
    // fusionada sigue sobre el mismo segmento, y en el espejo la fusión cae en la otra dovela.
    if !mirrored && family == Family::NodeCircle {
        assert!(
            tally.redecided_differs >= 1,
            "{family:?}: la familia E debe contener casos donde decidir sobre las dovelas del informe difiere: {tally:?}"
        );
    }
    assert!(
        tally.near_tolerance >= target / 10,
        "{family:?}: casos con desplazamientos del orden de la tolerancia: {tally:?}"
    );
}

/// E20m §5: la decisión del análisis (sobre la partición previa) es la de la API (sobre las dovelas del informe), en
/// ≥ 300 casos por familia y espejo.
#[test]
fn e20m_the_decision_of_the_analysis_is_the_one_of_the_api_bbar() {
    check(Family::BbarCircle, 0x5EED_0001, false);
    check(Family::BbarCircle, 0x5EED_0002, true);
    check(Family::BbarPolyline, 0x5EED_0003, false);
    check(Family::BbarPolyline, 0x5EED_0004, true);
}

#[test]
fn e20m_the_decision_of_the_analysis_is_the_one_of_the_api_bbar_with_bbar_material() {
    check(Family::BbarFilledCircle, 0x5EED_0011, false);
    check(Family::BbarFilledCircle, 0x5EED_0012, true);
    check(Family::BbarFilledPolyline, 0x5EED_0013, false);
    check(Family::BbarFilledPolyline, 0x5EED_0014, true);
}

/// H-03 (revisión de MiniMax): la familia E, con el vértice de la línea de antes a menos de `min_width` por delante de un
/// nodo. La partición final no refina la previa (la dovela que empezaba en el nodo se fusiona con la anterior): la decisión de
/// la API sobre las dovelas del informe puede diferir de la del análisis.
#[test]
fn e20m_the_decision_of_the_analysis_is_the_one_of_the_api_node_dropped() {
    check(Family::NodeCircle, 0x5EED_0031, false);
    check(Family::NodeCircle, 0x5EED_0032, true);
    check(Family::NodePolyline, 0x5EED_0033, false);
    check(Family::NodePolyline, 0x5EED_0034, true);
}

#[test]
fn e20m_the_decision_of_the_analysis_is_the_one_of_the_api_duncan() {
    check(Family::DuncanCircle, 0x5EED_0021, false);
    check(Family::DuncanCircle, 0x5EED_0022, true);
    check(Family::DuncanPolyline, 0x5EED_0023, false);
    check(Family::DuncanPolyline, 0x5EED_0024, true);
}
