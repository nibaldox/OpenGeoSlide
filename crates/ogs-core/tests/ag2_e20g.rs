//! AG-W2, E20g: the soil weight stays as it was with the full pool during the rapid drawdown (contract
//! `briefs/10_CONTRATOS_AG.md`, E20g —read in the integration worktree—, with E20b §2 to §6 and F10.2.5).
//!
//! In every analysis with `analysis.rapid_drawdown` the soil of each piece of the column weighs `γsat` under the line of
//! **before** and `γ` over it, in stage 1, in the later stages and in the B̄ method (E20g §1). The pore pressures, the
//! thrust and the weight of the free water outside keep following their stage (E20g §2). Without a drawdown nothing
//! changes (F10.2.5 stays). Here:
//!
//! - the weight of every soil slice of the governing stage equals an independent geometric integration with the line of
//!   before —the column at the midpoint, and the exact area of the pieces by polygon clipping—, and differs from the same
//!   integration with the line of after where the column crosses both lines (so the check discriminates);
//! - the soil weights of the governing stage are those of stage 1 (the static analysis with the line of before on the same
//!   surface, slice by slice, bit for bit), while `u`, the ponded water and the thrust of the two analyses differ: the
//!   same soil weight is not the same total weight;
//! - soil above, between and under the two lines, drained and undrained materials, two materials with `γsat ≠ γ`, the
//!   B̄ method, a line of before with vertices between the cuts of the uniform division, a dry material, a fixed circle,
//!   a polyline, a search, Spencer and Morgenstern-Price, and the mirror image;
//! - without `unit_weight_sat` the figures of the rows of E20b §8 stay (the G-5 of the USACE with 12 slices), with
//!   `unit_weight_sat = unit_weight` the result is the same as without the field, and the partition of the static analysis
//!   in B̄ stays when the rule is inert (no `bbar` and no `γsat ≠ γ`), while a `γsat ≠ γ` makes the vertices of the line
//!   of before edges of a slice;
//! - the unit cases (the cut of each stage with the same soil weight, the weight centroid) are in `drawdown.rs` and
//!   `slicer.rs`.
//!
//! The figures of the oracle (xslope 1.1.0) are recorded in `docs/limitaciones.md` (the drawdown section) by
//! `docs/tools/e20g_oracle_xslope.py`, which builds the G-5 of the USACE from the geometry of the manual with
//! `γsat ≠ γ` and runs it with the solver tolerance of the fine row of E20b §8.

use ogs_core::analyze_json;
use serde_json::{Value, json};

// -------------------------------------------------------------------------------------------------------- the models

/// The USACE embankment of example G-5 (EM 1110-2-1902, appendix G), in feet, psf and pcf, with the drawdown El. 103 → 24
/// and a fixed circle (the model of the rows `AG2_usace_*` of E20b §8), with `n` slices and the method of the drawdown
/// chosen here. `unit_weight_sat` goes on the dam when `gsat` is `Some`.
fn usace(method: &str, n: usize, gsat: Option<f64>) -> Value {
    let mut dam = json!({"id": "dam", "name": "Dam", "model": "mohr_coulomb",
                         "unit_weight": 135.0, "cohesion": 0.0, "friction_angle": 30.0,
                         "drawdown": {"c_r": 1200.0, "phi_r": 16.0}});
    if let Some(g) = gsat {
        dam["unit_weight_sat"] = json!(g);
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "imperial",
        "materials": [dam],
        "regions": [{"material": "dam", "polygon": [[0, -20], [0, 0], [222, 74], [312, 110], [380, 110], [380, -20]]}],
        "water": {"unit_weight": 62.4, "piezometric_line": [[0, 24], [380, 24]]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": n, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 169.5, "yc": 210.0, "r": 210.0},
                     "rapid_drawdown": {"method": method, "piezometric_line_before": [[0, 103], [380, 103]]}}
    })
}

/// Two layers in SI: an upper layer with `drawdown` (low permeability, undrained in stage 2) over a free-draining base,
/// both with `γsat ≠ γ`. The line of before has two vertices inside the model (`x = 15` and `x = 45`, which are not
/// cuts of the uniform division) and the line of after is El. 6. The slope face goes from `(0, 10)` to `(40, 22)`, so a
/// column at `x < 33,3` reaches the pool of before (El. 20 to 24) and a column at `x > 33,3` has soil above it. The
/// circle (centre `(22, 34)`, radius 26) bottoms at El. 8 … the deepest slices cross El. 6.
fn two_layers(method: &str, gsat_upper: Option<f64>, gsat_lower: Option<f64>) -> Value {
    let mut upper = json!({"id": "upper", "name": "Upper low-K", "model": "mohr_coulomb", "unit_weight": 19.0,
                           "cohesion": 8.0, "friction_angle": 22.0, "drawdown": {"c_r": 30.0, "phi_r": 14.0}});
    let mut lower = json!({"id": "lower", "name": "Lower free draining", "model": "mohr_coulomb", "unit_weight": 20.0,
                           "cohesion": 10.0, "friction_angle": 30.0});
    if let Some(g) = gsat_upper {
        upper["unit_weight_sat"] = json!(g);
    }
    if let Some(g) = gsat_lower {
        lower["unit_weight_sat"] = json!(g);
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [upper, lower],
        "regions": [
            {"material": "upper", "polygon": [[0, 10], [40, 22], [60, 22], [60, 10]]},
            {"material": "lower", "polygon": [[0, 0], [0, 10], [60, 10], [60, 0]]}
        ],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 6], [60, 6]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-9, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 22.0, "yc": 34.0, "r": 26.0},
                     "rapid_drawdown": {"method": method,
                                        "piezometric_line_before": [[0, 20], [15, 20], [45, 24], [60, 24]]}}
    })
}

/// Slide2 #100 (Morgenstern 1963) with `unit_weight_sat` on the soil: the pool at 100 ft goes to 0, `B̄ = 1` when
/// `bbar` is `Some`.
fn bbar_100(bbar: Option<f64>, gsat: Option<f64>) -> Value {
    let mut soil = json!({"id": "soil", "name": "Morgenstern soil", "model": "mohr_coulomb",
                          "unit_weight": 124.8, "cohesion": 312.0, "friction_angle": 30.0});
    if let Some(b) = bbar {
        soil["bbar"] = json!(b);
    }
    if let Some(g) = gsat {
        soil["unit_weight_sat"] = json!(g);
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "imperial",
        "materials": [soil],
        "regions": [{"material": "soil", "polygon": [[0, 0], [300, 100], [373, 100], [373, 0]]}],
        "water": {"unit_weight": 62.4, "piezometric_line": [[0, 0.0], [300, 0.0], [373, 0.0]]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": 25, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 87.28, "yc": 319.953, "r": 318.831},
                     "rapid_drawdown": {"method": "bbar", "piezometric_line_before": [[0, 100.0], [150, 100.0], [300, 100.0], [373, 100.0]]}}
    })
}

/// The USACE embankment with `drawdown` over a dry fill on its left (E20c §3): the dam is the material 0, the dry fill
/// the material 1 (`piezometric: "dry"`, no `unit_weight_sat`: with it the fill weighs γ all the same, E20r, and the oracle
/// is in `ag_ha5_dry_gsat.rs`). The dam takes `unit_weight_sat`.
fn dam_over_dry_fill(gsat: f64) -> Value {
    let mut doc = usace("duncan_3_stage", 40, None);
    doc["materials"] = json!([
        {"id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0, "unit_weight_sat": gsat,
         "cohesion": 0.0, "friction_angle": 30.0, "drawdown": {"c_r": 1200.0, "phi_r": 16.0}},
        {"id": "dry", "name": "Dry fill", "model": "mohr_coulomb", "unit_weight": 120.0, "cohesion": 300.0,
         "friction_angle": 34.0, "piezometric": "dry"}
    ]);
    doc["regions"] = json!([
        {"material": "dam", "polygon": [[135, -20], [135, 45], [222, 74], [312, 110], [380, 110], [380, -20]]},
        {"material": "dry", "polygon": [[0, -20], [0, 0], [135, 45], [135, -20]]}
    ]);
    doc["analysis"]["methods"] = json!(["spencer"]);
    doc
}

/// The static analysis of the line of **before**: no `rapid_drawdown`, no `drawdown`, no `bbar`, and the line of before
/// as `water.piezometric_line`. `unit_weight_sat` stays.
fn static_before(doc: &Value) -> Value {
    let mut doc = doc.clone();
    let before = doc["analysis"]["rapid_drawdown"]["piezometric_line_before"].clone();
    let analysis = doc["analysis"].as_object_mut().unwrap();
    analysis.remove("rapid_drawdown");
    doc["water"]["piezometric_line"] = before;
    for m in doc["materials"].as_array_mut().unwrap() {
        let m = m.as_object_mut().unwrap();
        m.remove("drawdown");
        m.remove("bbar");
    }
    doc
}

/// The static analysis of the line of **after** (as `ag2_fisica.rs`).
fn static_after(doc: &Value) -> Value {
    let mut doc = doc.clone();
    doc["analysis"]
        .as_object_mut()
        .unwrap()
        .remove("rapid_drawdown");
    for m in doc["materials"].as_array_mut().unwrap() {
        let m = m.as_object_mut().unwrap();
        m.remove("drawdown");
        m.remove("bbar");
    }
    doc
}

/// The mirror `x → −x` of a document of these tests (as `ag2_fisica.rs`).
fn mirror(doc: &Value) -> Value {
    let flip = |pts: &Value| -> Value {
        let mut out: Vec<Value> = pts
            .as_array()
            .unwrap()
            .iter()
            .map(|p| json!([-p[0].as_f64().unwrap(), p[1].as_f64().unwrap()]))
            .collect();
        out.reverse();
        Value::Array(out)
    };
    let mut out = doc.clone();
    for region in out["regions"].as_array_mut().unwrap() {
        region["polygon"] = flip(&region["polygon"]);
    }
    out["water"]["piezometric_line"] = flip(&out["water"]["piezometric_line"]);
    let before = flip(&out["analysis"]["rapid_drawdown"]["piezometric_line_before"]);
    out["analysis"]["rapid_drawdown"]["piezometric_line_before"] = before;
    if out["analysis"]["surface"]["type"] == json!("polyline") {
        let pts = flip(&out["analysis"]["surface"]["points"]);
        out["analysis"]["surface"]["points"] = pts;
    } else if out["analysis"]["surface"]["type"] == json!("circle") {
        let xc = out["analysis"]["surface"]["xc"].as_f64().unwrap();
        out["analysis"]["surface"]["xc"] = json!(-xc);
    }
    out
}

/// A circular search of 3 × 3 × 3 candidates, without `surface` (as `ag2_fisica.rs`).
fn with_circular_search(doc: &Value) -> Value {
    let mut doc = doc.clone();
    doc["analysis"].as_object_mut().unwrap().remove("surface");
    doc["analysis"]["search"] = json!({
        "type": "circular_entry_exit", "entry": null, "exit": null,
        "n_entry": 3, "n_exit": 3, "n_radius": 3, "max_radius_factor": 5.0, "min_width": null, "refine": false
    });
    doc
}

// -------------------------------------------------------------------------------------------------------- the helpers

/// The only result of `doc` (one method).
fn only(doc: &Value) -> Value {
    let out = analyze_json(&doc.to_string()).unwrap_or_else(|e| panic!("{e}\n{doc}"));
    let value: Value = serde_json::from_str(&out).unwrap();
    let results = value["results"].as_array().unwrap();
    assert_eq!(results.len(), 1, "{out}");
    results[0].clone()
}

fn f(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("not a number: {v}"))
}

fn rel(a: f64, b: f64) -> f64 {
    (a - b).abs() / b.abs().max(1.0)
}

/// The slices of `r` with weight.
fn soil_slices(r: &Value) -> Vec<&Value> {
    r["slices"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| f(&s["weight"]) > 0.0)
        .collect()
}

fn pts(line: &Value) -> Vec<[f64; 2]> {
    line.as_array()
        .unwrap()
        .iter()
        .map(|p| [f(&p[0]), f(&p[1])])
        .collect()
}

/// Elevation of a line at `x`: linear between its points and constant outside its ends (contract §4.5, R1-04).
fn line_y(line: &Value, x: f64) -> f64 {
    let p = pts(line);
    if x <= p[0][0] {
        return p[0][1];
    }
    if x >= p[p.len() - 1][0] {
        return p[p.len() - 1][1];
    }
    for w in p.windows(2) {
        if w[0][0] <= x && x <= w[1][0] {
            return w[0][1] + (x - w[0][0]) * (w[1][1] - w[0][1]) / (w[1][0] - w[0][0]);
        }
    }
    unreachable!("x = {x} inside [{:?}, {:?}]", p[0], p[p.len() - 1]);
}

/// The column of the model at `x`: the intervals `(y_lo, y_hi, material)` where the vertical line cuts each region (the
/// crossings of the edges of the polygon, sorted and paired). Independent of `PreparedModel::column`.
fn column(doc: &Value, x: f64) -> Vec<(f64, f64, usize)> {
    let materials = doc["materials"].as_array().unwrap();
    let mut out = Vec::new();
    for region in doc["regions"].as_array().unwrap() {
        let id = region["material"].as_str().unwrap();
        let mat = materials
            .iter()
            .position(|m| m["id"] == id)
            .unwrap_or_else(|| panic!("material {id}"));
        let poly = pts(&region["polygon"]);
        let mut ys: Vec<f64> = Vec::new();
        for (a, b) in poly.iter().zip(poly.iter().cycle().skip(1)) {
            let (x0, x1) = if a[0] <= b[0] {
                (a[0], b[0])
            } else {
                (b[0], a[0])
            };
            if x0 <= x && x < x1 && x1 > x0 {
                ys.push(a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0]));
            }
        }
        ys.sort_by(f64::total_cmp);
        for h in ys.chunks_exact(2) {
            out.push((h[0], h[1], mat));
        }
    }
    out
}

/// The ground at `x`: the top of the column.
fn top(doc: &Value, x: f64) -> f64 {
    column(doc, x)
        .iter()
        .map(|c| c.1)
        .fold(f64::NEG_INFINITY, f64::max)
}

/// `Σ γ_k h_k` of the column at `x` between `yb` and `yt`, with `γsat` under `line` in the materials that declare it
/// and `γ` over it.
fn column_sum(doc: &Value, x: f64, yb: f64, yt: f64, line: &Value) -> f64 {
    let z = line_y(line, x);
    let materials = doc["materials"].as_array().unwrap();
    let mut sum = 0.0;
    for (lo, hi, m) in column(doc, x) {
        let (lo, hi) = (lo.max(yb), hi.min(yt));
        if hi <= lo {
            continue;
        }
        let mat = &materials[m];
        let g = f(&mat["unit_weight"]);
        sum += match mat["unit_weight_sat"].as_f64() {
            Some(gs) => {
                let below = (hi.min(z) - lo).max(0.0);
                gs * below + g * ((hi - lo) - below)
            }
            None => g * (hi - lo),
        };
    }
    sum
}

/// The soil weight of a slice by the column at its midpoint (the rule of the slicer, `b·Σ γ_k h_k` between the midpoint
/// of the base and the ground), with `γsat` under `line` in the materials that declare it and `γ` over it.
fn column_weight(doc: &Value, s: &Value, line: &Value) -> f64 {
    let xm = 0.5 * (f(&s["x_left"]) + f(&s["x_right"]));
    let yb = 0.5 * (f(&s["y_base_left"]) + f(&s["y_base_right"]));
    f(&s["width"]) * column_sum(doc, xm, yb, f(&s["y_top_mid"]), line)
}

/// Whether `Σ γ_k h_k` with `line` has a kink inside the slice (a crossing of the line with the chord, the ground or a
/// layer boundary between its ends): the midpoint rule of the slicer is then off by the discretisation error, which the
/// area integration shows.
fn kinked(doc: &Value, s: &Value, line: &Value) -> bool {
    let (xl, xr) = (f(&s["x_left"]), f(&s["x_right"]));
    let (ybl, ybr) = (f(&s["y_base_left"]), f(&s["y_base_right"]));
    let d = 1e-6 * (xr - xl);
    let (yl, yr, ym) = (
        column_sum(doc, xl + d, ybl, top(doc, xl + d), line),
        column_sum(doc, xr - d, ybr, top(doc, xr - d), line),
        column_weight(doc, s, line) / f(&s["width"]),
    );
    ((yl + yr) * 0.5 - ym).abs() > 1e-7 * ym.abs().max(1.0)
}

// The exact area of the soil of a slice by polygon clipping (Sutherland–Hodgman against half-planes).

fn area(poly: &[[f64; 2]]) -> f64 {
    let mut a = 0.0;
    for (p, q) in poly.iter().zip(poly.iter().cycle().skip(1)) {
        a += p[0] * q[1] - q[0] * p[1];
    }
    0.5 * a.abs()
}

/// Clips `poly` by the half-plane `inside`; the boundary is the straight line through `a` and `b`.
fn clip_half(
    poly: &[[f64; 2]],
    a: [f64; 2],
    b: [f64; 2],
    inside: impl Fn(&[f64; 2]) -> bool,
) -> Vec<[f64; 2]> {
    let mut out = Vec::new();
    let cross = |p: [f64; 2]| (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    for (p, q) in poly.iter().zip(poly.iter().cycle().skip(1)) {
        let (ip, iq) = (inside(p), inside(q));
        if ip {
            out.push(*p);
        }
        if ip != iq {
            let (cp, cq) = (cross(*p), cross(*q));
            let t = cp / (cp - cq);
            out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
        }
    }
    out
}

/// A half-plane of a clip: a point `a` of its boundary line, a second point `b` of it, and the test of the side to keep.
type Plane<'a> = ([f64; 2], [f64; 2], Box<dyn Fn(&[f64; 2]) -> bool + 'a>);

/// The area of the region `poly` inside the sub-slice `[a, b]` —its two vertical sides, the chord and the ground, which
/// are straight there— and, with `split = Some((za, zb, below))`, under (`below`) or over the line `(a, za) → (b, zb)`;
/// `0` when nothing is left.
fn clipped_area(
    poly: &[[f64; 2]],
    a: f64,
    b: f64,
    yb: &dyn Fn(f64) -> f64,
    yt: &dyn Fn(f64) -> f64,
    split: Option<(f64, f64, bool)>,
) -> f64 {
    let mut p: Vec<[f64; 2]> = poly.to_vec();
    let line_y_at = |x: f64, za: f64, zb: f64| za + (zb - za) * (x - a) / (b - a);
    let mut planes: Vec<Plane<'_>> = vec![
        ([a, 0.0], [a, 1.0], Box::new(move |q: &[f64; 2]| q[0] >= a)),
        ([b, 0.0], [b, 1.0], Box::new(move |q: &[f64; 2]| q[0] <= b)),
        (
            [a, yb(a)],
            [b, yb(b)],
            Box::new(move |q: &[f64; 2]| q[1] >= yb(q[0])),
        ),
        (
            [a, yt(a)],
            [b, yt(b)],
            Box::new(move |q: &[f64; 2]| q[1] <= yt(q[0])),
        ),
    ];
    if let Some((za, zb, below)) = split {
        if below {
            planes.push((
                [a, za],
                [b, zb],
                Box::new(move |q: &[f64; 2]| q[1] <= line_y_at(q[0], za, zb)),
            ));
        } else {
            planes.push((
                [a, za],
                [b, zb],
                Box::new(move |q: &[f64; 2]| q[1] >= line_y_at(q[0], za, zb)),
            ));
        }
    }
    for (u, v, keep) in &planes {
        p = clip_half(&p, *u, *v, |q| keep(q));
        if p.len() < 3 {
            return 0.0;
        }
    }
    if p.len() < 3 { 0.0 } else { area(&p) }
}

/// The exact soil weight of a slice: the area of the pieces of every material above and below `line` (the slice is split
/// at the vertices of the line that fall inside it), times `γ` and `γsat`. Independent of the slicer: it integrates the
/// area, not the column at the midpoint, so it differs from `weight` by the discretisation error of the midpoint rule
/// where the lines cross inside the slice.
fn area_weight(doc: &Value, s: &Value, line: &Value) -> f64 {
    let (xl, xr) = (f(&s["x_left"]), f(&s["x_right"]));
    let (ybl, ybr) = (f(&s["y_base_left"]), f(&s["y_base_right"]));
    let yb = |x: f64| ybl + (ybr - ybl) * (x - xl) / (xr - xl);
    // The ground is straight inside the slice (the vertices of the regions are edges): two interior points fix it.
    let d = 1e-6 * (xr - xl);
    let (t1, t2) = (top(doc, xl + d), top(doc, xr - d));
    let slope = (t2 - t1) / (xr - xl - 2.0 * d);
    let yt = |x: f64| t1 + slope * (x - xl - d);
    let mut xs = vec![xl];
    xs.extend(pts(line).iter().map(|p| p[0]).filter(|&x| x > xl && x < xr));
    xs.push(xr);
    let materials = doc["materials"].as_array().unwrap();
    let mut w = 0.0;
    for pair in xs.windows(2) {
        let (a, b) = (pair[0], pair[1]);
        if b <= a {
            continue;
        }
        let (za, zb) = (line_y(line, a), line_y(line, b));
        for region in doc["regions"].as_array().unwrap() {
            let id = region["material"].as_str().unwrap();
            let mat = materials.iter().position(|m| m["id"] == id).unwrap();
            let poly = pts(&region["polygon"]);
            let total = clipped_area(&poly, a, b, &yb, &yt, None);
            if total <= 0.0 {
                continue;
            }
            let g = f(&materials[mat]["unit_weight"]);
            w += match materials[mat]["unit_weight_sat"].as_f64() {
                Some(gs) => {
                    let under = clipped_area(&poly, a, b, &yb, &yt, Some((za, zb, true)));
                    let over = clipped_area(&poly, a, b, &yb, &yt, Some((za, zb, false)));
                    gs * under + g * over
                }
                None => g * total,
            };
        }
    }
    w
}

/// The line of before of a document of these tests: `piezometric_line_before`, or the `piezometric_line` of the static
/// analysis of the line of before ([`static_before`]).
fn line_of_before(doc: &Value) -> &Value {
    let rd = &doc["analysis"]["rapid_drawdown"]["piezometric_line_before"];
    if rd.is_array() {
        rd
    } else {
        &doc["water"]["piezometric_line"]
    }
}

/// Relative tolerance of the area integration on a slice with a kink inside (the discretisation error of the midpoint
/// rule of the slicer, which the area integration makes visible).
const KINK_TOL: f64 = 2e-2;

/// Checks the weight of every soil slice of `r` against the two independent integrations with the line of before (the
/// column at the midpoint to 1e-9; the exact area to `area_tol`, or to `KINK_TOL` where `Σ γ h` has a kink inside the
/// slice and the midpoint rule of the slicer carries its discretisation error), and that the line of after would give
/// another weight where the column crosses both lines. Returns the number of soil slices, the number of slices between the
/// two lines, and the largest relative deviation of the area integration outside the kinked slices.
fn check_weights(doc: &Value, r: &Value, area_tol: f64) -> (usize, usize, f64) {
    let before = line_of_before(doc);
    let after = &doc["water"]["piezometric_line"];
    let mut between = 0;
    let mut worst = 0.0_f64;
    let slices = soil_slices(r);
    assert!(slices.len() >= 3, "{r}");
    for s in &slices {
        let w = f(&s["weight"]);
        let by_before = column_weight(doc, s, before);
        let by_after = column_weight(doc, s, after);
        assert!(
            rel(w, by_before) < 1e-9,
            "slice {s}: weight {w}, by the line of before {by_before} (by the line of after {by_after})"
        );
        let exact = area_weight(doc, s, before);
        // Where `Σ γ h` has a kink inside the slice the midpoint rule of the slicer is off by its discretisation error,
        // which can reach a few per mille on a narrow steep slice; elsewhere the area and the midpoint agree to `area_tol`.
        let (tol, kink) = if kinked(doc, s, before) {
            (KINK_TOL, true)
        } else {
            (area_tol, false)
        };
        if !kink {
            worst = worst.max(rel(w, exact));
        }
        assert!(
            rel(w, exact) < tol,
            "slice {s}: weight {w}, exact area with the line of before {exact} (deviation {:.2e}, kink {kink}, tolerance {tol:.0e})",
            rel(w, exact)
        );
        if rel(by_before, by_after) > 1e-9 {
            between += 1;
        }
    }
    let n = slices.len();
    (n, between, worst)
}

// ----------------------------------------------------------------------------------------------------- the soil weight

/// The soil weight of every stage is the one of the line of before (E20g §1): in the governing stage of the G-5 with
/// `γsat = 140 ≠ γ = 135`, every slice weighs what the line of El. 103 gives (column and area), not what El. 24 gives
/// in the slices that cross both lines, and the soil weights are those of stage 1 —the static analysis with El. 103 on the
/// same circle—, bit for bit, while `u`, the ponded water and the thrust are those of the stage (E20g §2): the same soil
/// weight is not the same total weight.
#[test]
fn e20g_the_soil_weight_of_every_stage_is_the_one_of_the_line_of_before() {
    let doc = usace("duncan_3_stage", 12, Some(140.0));
    let r = only(&doc);
    assert_eq!(r["status"], json!("converged"), "{r}");
    let block = &r["rapid_drawdown"];
    assert_eq!(block["governing_stage"], json!(3), "{r}");
    let (n, between, worst) = check_weights(&doc, &r, 1e-3);
    assert!(between >= 3, "{between} slices between the lines of {n}");
    // stage 1: the static analysis with the line of before on the same circle (same partition: both lines are straight
    // from x = 0 to x = 380), and the G-5 keeps the figures of its row (F₁ 2,2237 with γ = 135 … here with γsat = 140)
    let before = static_before(&doc);
    let s1 = only(&before);
    assert_eq!(s1["status"], json!("converged"), "{s1}");
    let stages = block["stages"].as_array().unwrap();
    assert_eq!(stages[0]["fos"], s1["fos"], "{r}\n{s1}");
    let (governing, first): (Vec<&Value>, Vec<&Value>) = (soil_slices(&r), soil_slices(&s1));
    assert_eq!(governing.len(), first.len(), "{r}\n{s1}");
    let sum = |slices: &[&Value], key: &str| slices.iter().map(|s| f(&s[key])).sum::<f64>();
    for (a, b) in governing.iter().zip(&first) {
        assert_eq!(a["x_left"], b["x_left"], "{a}\n{b}");
        assert_eq!(a["weight"], b["weight"], "{a}\n{b}");
    }
    // The water is that of each stage (E20g §2): the pool of El. 103 lies over the upstream face in stage 1, and with
    // El. 24 the water reaches the mass only at its toe (the first slice starts where the ground is at El. 24), so the
    // ponded water, its weight and its thrust are gone from the slices of the governing stage. The same soil weight is
    // not the same total weight: stage 1 carries the pool.
    assert!(sum(&first, "weight_extra") > 0.0, "{r}\n{s1}");
    assert!(
        sum(&first, "weight_extra") > sum(&governing, "weight_extra"),
        "{r}\n{s1}"
    );
    let (thrust_first, thrust_governing) = (sum(&first, "h_force"), sum(&governing, "h_force"));
    assert!(
        thrust_first.abs() > thrust_governing.abs() && thrust_governing != thrust_first,
        "{r}\n{s1}: {thrust_first} {thrust_governing}"
    );
    let wet = |slices: &[&Value]| {
        slices
            .iter()
            .filter(|s| f(&s["weight_extra"]) > 0.0)
            .count()
    };
    assert!(wet(&first) > wet(&governing), "{r}\n{s1}");
    let mut changed_u = 0;
    for (a, b) in governing.iter().zip(&first) {
        let yb = 0.5 * (f(&a["y_base_left"]) + f(&a["y_base_right"]));
        assert!(
            rel(f(&b["pore_pressure"]), 62.4 * (103.0 - yb).max(0.0)) < 1e-9,
            "{b}"
        );
        if f(&b["pore_pressure"]) > 0.0 {
            assert_ne!(a["pore_pressure"], b["pore_pressure"], "{a}\n{b}");
            changed_u += 1;
        }
    }
    assert!(changed_u >= between, "{changed_u} {between}");
    let (_, _, worst_static) = check_weights(&before, &s1, 1e-3);
    assert!(
        worst < 1e-3 && worst_static < 1e-3,
        "{worst} {worst_static}"
    );
    // the weights of the static analysis of the line of after (the rule before E20g) are lighter in the slices between
    // the lines: the check discriminates
    let after = only(&static_after(&doc));
    for (a, b) in soil_slices(&r).iter().zip(soil_slices(&after)) {
        assert!(f(&a["weight"]) >= f(&b["weight"]), "{a}\n{b}");
    }
}

/// Above, between and under the two lines, with two materials with `γsat ≠ γ`, drained and undrained, a line of before
/// with vertices between the cuts of the uniform division (they are edges of a slice), and the three methods admitted.
#[test]
fn e20g_two_layers_above_between_and_under_the_lines() {
    for method in ["bishop", "spencer", "morgenstern_price"] {
        let mut doc = two_layers("duncan_3_stage", Some(21.0), Some(22.0));
        doc["analysis"]["methods"] = json!([method]);
        let r = only(&doc);
        assert_eq!(r["status"], json!("converged"), "{method}: {r}");
        let (n, between, worst) = check_weights(&doc, &r, 1e-4);
        assert!(
            between >= 5,
            "{method}: {between} of {n} slices between the lines"
        );
        // the vertices of the line of before are edges of a slice
        for x in [15.0, 45.0] {
            assert!(
                r["slices"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|s| (f(&s["x_left"]) - x).abs() < 1e-9
                        || (f(&s["x_right"]) - x).abs() < 1e-9),
                "{method}: x = {x} is not an edge: {r}"
            );
        }
        // both materials appear in the slices, with their own γsat
        let mats: Vec<u64> = soil_slices(&r)
            .iter()
            .map(|s| s["material"].as_u64().unwrap())
            .collect();
        assert!(mats.contains(&0) && mats.contains(&1), "{method}: {mats:?}");
        // the slices of the upper material are undrained in stage 2 and the lower ones drain: the block says so
        assert!(
            r["rapid_drawdown"]["drained_slices"].as_u64().unwrap() > 0,
            "{method}: {r}"
        );
        assert!(worst < 1e-4, "{method}: {worst:.2e}");
        // stage 1 (the static with the line of before, which has the vertices as edges too) gives the same soil weights
        let s1 = only(&static_before(&doc));
        let a: Vec<&Value> = soil_slices(&r);
        let b: Vec<&Value> = soil_slices(&s1);
        assert_eq!(a.len(), b.len(), "{method}: {r}\n{s1}");
        for (x, y) in a.iter().zip(&b) {
            assert_eq!(x["weight"], y["weight"], "{method}: {x}\n{y}");
        }
    }
}

/// The B̄ method weighs the soil with the line of before too (E20g §1): Slide2 #100 with `γsat = 130 ≠ γ = 124,8` and
/// `B̄ = 1` gives the weights of El. 100 while `u` is the one of B̄ (the hydrostatic of the face) and there is no ponded
/// water; the static analysis of the line of before on the same circle gives the same soil weights.
#[test]
fn e20g_the_bbar_method_weighs_the_soil_with_the_line_of_before() {
    let doc = bbar_100(Some(1.0), Some(130.0));
    let r = only(&doc);
    assert_eq!(r["status"], json!("converged"), "{r}");
    let (n, between, worst) = check_weights(&doc, &r, 1e-4);
    assert!(between >= n / 2, "{between} of {n}");
    assert!(worst < 1e-4, "{worst:.2e}");
    for s in soil_slices(&r) {
        // u = u_antes − γw·Δh with B̄ = 1: the hydrostatic below the face (the row of E20b §8), no ponded water
        assert_eq!(f(&s["weight_extra"]), 0.0, "{s}");
        let yb = 0.5 * (f(&s["y_base_left"]) + f(&s["y_base_right"]));
        let xm = 0.5 * (f(&s["x_left"]) + f(&s["x_right"]));
        // the face from (0, 0) to (300, 100), then the crest at 100
        let ground = (100.0 * xm / 300.0).min(100.0);
        let u = 62.4 * ((100.0 - yb) - (100.0 - ground)).max(0.0);
        assert!(rel(f(&s["pore_pressure"]), u) < 1e-3, "{s}: {u}");
    }
    let s1 = only(&static_before(&doc));
    for (a, b) in soil_slices(&r).iter().zip(soil_slices(&s1)) {
        assert_eq!(a["weight"], b["weight"], "{a}\n{b}");
    }
}

/// A dry material next to the dam keeps weighing `γ·h` (no `γsat`: that pair is AG-W1a) while the dam follows the line of
/// before; the mirror image of the G-5 with `γsat` gives the same factor and the same weights.
#[test]
fn e20g_a_dry_neighbour_and_the_mirror() {
    let doc = dam_over_dry_fill(140.0);
    let r = only(&doc);
    assert_eq!(r["status"], json!("converged"), "{r}");
    let (n, between, worst) = check_weights(&doc, &r, 1e-4);
    assert!(
        between >= 3 && worst < 1e-4,
        "{between} of {n}: {worst:.2e}"
    );
    for s in soil_slices(&r).iter().filter(|s| s["material"] == json!(1)) {
        let by_gamma = column_weight(&doc, s, &doc["water"]["piezometric_line"]);
        assert!(rel(f(&s["weight"]), by_gamma) < 1e-12, "{s}: {by_gamma}");
        assert_eq!(f(&s["pore_pressure"]), 0.0, "{s}");
    }
    let g5 = usace("duncan_3_stage", 40, Some(140.0));
    let (a, b) = (only(&g5), only(&mirror(&g5)));
    assert!(rel(f(&a["fos"]), f(&b["fos"])) < 1e-9, "{a}\n{b}");
    let wa: Vec<&Value> = soil_slices(&a);
    let wb: Vec<&Value> = soil_slices(&b);
    assert_eq!(wa.len(), wb.len());
    for (x, y) in wa.iter().zip(&wb) {
        assert!(rel(f(&x["weight"]), f(&y["weight"])) < 1e-12, "{x}\n{y}");
    }
}

/// A search minimises the final factor with the soil weight of the line of before in every candidate, and the circle it
/// finds gives, as a fixed surface, the same result; a polyline with Spencer weighs the same.
#[test]
fn e20g_search_and_polyline() {
    let doc = with_circular_search(&usace("duncan_3_stage", 25, Some(140.0)));
    let found = only(&doc);
    let circle = &found["surface"];
    let mut fixed = usace("duncan_3_stage", 25, Some(140.0));
    fixed["analysis"]["surface"] = json!({
        "type": "circle", "xc": circle["xc"], "yc": circle["yc"], "r": circle["r"]
    });
    let r = only(&fixed);
    assert_eq!(r["status"], json!("converged"), "{r}");
    assert!(rel(f(&r["fos"]), f(&found["fos"])) < 1e-9, "{r}\n{found}");
    let (_, between, worst) = check_weights(&fixed, &r, 1e-3);
    assert!(between >= 2 && worst < 1e-3, "{between}: {worst:.2e}");

    let mut poly = two_layers("duncan_3_stage", Some(21.0), Some(22.0));
    poly["analysis"]["methods"] = json!(["spencer"]);
    poly["analysis"]["surface"] =
        json!({"type": "polyline", "points": [[4, 10], [14, 6], [30, 7], [42, 10], [50, 22]]});
    let r = only(&poly);
    assert_eq!(r["status"], json!("converged"), "{r}");
    let (_, between, worst) = check_weights(&poly, &r, 1e-4);
    assert!(between >= 3 && worst < 1e-4, "{between}: {worst:.2e}");
}

// ---------------------------------------------------------------------------------------------------- identity and inert

/// Without `unit_weight_sat` nothing changes: the G-5 with 12 slices keeps the figures of its row (F₁ 2,2237, F₂ 1,5232,
/// F₃ 1,4428), and with `unit_weight_sat = unit_weight` the result is the one without the field (to 1e-12).
#[test]
fn e20g_without_unit_weight_sat_or_with_equal_weights_nothing_changes() {
    let plain = usace("duncan_3_stage", 12, None);
    let r = only(&plain);
    let stages = r["rapid_drawdown"]["stages"].as_array().unwrap();
    assert!((f(&stages[0]["fos"]) - 2.2237).abs() < 5e-5, "{r}");
    assert!((f(&stages[1]["fos"]) - 1.5232).abs() < 5e-5, "{r}");
    assert!((f(&stages[2]["fos"]) - 1.4428).abs() < 5e-5, "{r}");
    // the same document as the row of E20b §8 (`tolerance` 1e-5): exact figures of the prototype
    let mut row = plain.clone();
    row["analysis"]["tolerance"] = json!(1e-5);
    let r = only(&row);
    assert!(
        (f(&r["rapid_drawdown"]["stages"][0]["fos"]) - 2.2237).abs() < 1e-4,
        "{r}"
    );
    let equal = usace("duncan_3_stage", 12, Some(135.0));
    let (a, b) = (only(&plain), only(&equal));
    assert!(rel(f(&a["fos"]), f(&b["fos"])) < 1e-12, "{a}\n{b}");
    for (x, y) in soil_slices(&a).iter().zip(soil_slices(&b)) {
        assert!(rel(f(&x["weight"]), f(&y["weight"])) < 1e-12, "{x}\n{y}");
    }
    // the analysis without a drawdown keeps F10.2.5 (`γsat` under its own line): the two integrations of this file
    // reproduce the static analysis with El. 103 and `γsat = 140`, which is also stage 1 of the G-5 above
    let fine = static_before(&usace("duncan_3_stage", 100, Some(140.0)));
    let s = only(&fine);
    let (_, _, worst) = check_weights(&fine, &s, 1e-4);
    assert!(worst < 1e-4, "{worst:.2e}");
}

/// The partition of the static analysis in B̄ stays when the rule is inert: without `bbar` and without `γsat ≠ γ`, the
/// vertices of the line of before do not cut (the identity of E20b §8 holds slice by slice); with `γsat ≠ γ` they do,
/// because the weight reads the line of before in every slice.
#[test]
fn e20g_the_partition_does_not_change_when_the_rule_is_inert() {
    let inert = bbar_100(None, None);
    let static_ = only(&static_after(&inert));
    let r = only(&inert);
    assert_eq!(
        r["slices"].as_array().unwrap().len(),
        static_["slices"].as_array().unwrap().len(),
        "{r}"
    );
    assert_eq!(r["fos"], static_["fos"], "{r}\n{static_}");
    let equal = bbar_100(None, Some(124.8));
    let r = only(&equal);
    assert_eq!(
        r["slices"].as_array().unwrap().len(),
        static_["slices"].as_array().unwrap().len(),
        "{r}"
    );
    let active = bbar_100(None, Some(130.0));
    let r = only(&active);
    let n = r["slices"].as_array().unwrap().len();
    assert!(n > static_["slices"].as_array().unwrap().len(), "{r}");
    // the line of before at El. 100 weighs more than the line of after at El. 0: the factor changes
    assert!(f(&r["fos"]) < f(&static_["fos"]), "{r}\n{static_}");
    let (_, between, _) = check_weights(&active, &r, 1e-4);
    assert!(between >= 3, "{between}");
}
