//! Independent check of the Mononobe-Okabe thrust with the equilibrium engine `ogs-core` (contract MB P2.7, O8, D12).
//!
//! For each `k_h`, the engine finds the largest wall reaction that the critical planar wedge needs: for every plane
//! angle `α` the force `P` that gives `FS = 1` is bisected, and the maximum over `α` is the thrust. The result must
//! agree with `P_AE` of the report of `ogs wall` (EM-4) at 0,1 %. The static case (`k_h = 0`, `δ = 0`) must agree
//! with Rankine's `P_A = ½·K_A·γ·H²`. `ogs-core` is a `dev-dependency` only (D12): the library does not use it.
//!
//! Model of the wedge (one `pile` per metre, active): the backfill is the region `[0, 40] × [0, H]` with the wall at
//! `x = 0`, the heel bottom at the origin and the excavation at `x < 0`. The wall reaction acts at `x = 0,02 m`, from
//! the top of the wall down to `y = −1 m`, with direction `angle` δ (from the horizontal, upward) and it resists the
//! sliding toward the excavation. The plane is the polyline from the origin to the crest. The base is a second
//! material, so it only closes the model. The seismic block is written when `k_h > 0` or `k_v ≠ 0`: EM-4 has the
//! factor `(1 − k_v)` even at `k_h = 0`.
//!
//! Sign: in `ogs-core` `kv > 0` pushes the weight down (`crates/ogs-core/src/model.rs`); EM-4 uses `W·(1 − k_v)`,
//! so the engine receives `kv: −k_v`.

use std::time::Instant;

use serde_json::{Value, json};

/// The synthetic cantilever wall of the public fixture (S2): its wedge, `k_v` and the report it is checked against.
const S2: &str = include_str!("data/sintetico_s2_muro.ogw.json");

/// Tolerance of the check (O8): 0,1 %, relative to EM-4 and to Rankine.
const TOL: f64 = 1e-3;
/// Plane angles of the coarse grid, degrees (4 to 80 in steps of 1); the golden section refines around its best.
const ALPHA_MIN: f64 = 4.0;
const ALPHA_COUNT: usize = 77;
/// Resolution of the bisection of the force, kN/m.
const P_TOL: f64 = 1e-6;
/// Base material of the model: 20 kN/m³, c = 5 kPa, φ = 28°.
const BASE: (f64, f64, f64) = (20.0, 5.0, 28.0);

/// The wedge read from a document: `H` of the heel plane (`stem.height + base.thickness`), `γ₁`, `φ′₁`, `δ_a` (the
/// wall friction ratio times `φ′₁`) and `k_v`. `Wedge::rankine` is the same wedge with `δ = 0` and `k_v = 0`.
#[derive(Debug, Clone, Copy)]
struct Wedge {
    h: f64,
    gamma: f64,
    phi: f64,
    delta: f64,
    kv: f64,
}

fn num(v: &Value) -> f64 {
    v.as_f64()
        .unwrap_or_else(|| panic!("se esperaba un número, llegó {v}"))
}

impl Wedge {
    fn from_document(text: &str) -> Wedge {
        let doc: Value = serde_json::from_str(text).expect("el documento es JSON");
        let backfill = &doc["ground"]["backfill"];
        let phi = num(&backfill["friction_angle"]);
        Wedge {
            h: num(&doc["wall"]["stem"]["height"]) + num(&doc["wall"]["base"]["thickness"]),
            gamma: num(&backfill["unit_weight"]),
            phi,
            delta: num(&doc["interface"]["wall_friction_ratio"]) * phi,
            kv: num(&doc["seismic"]["kv"]),
        }
    }

    fn rankine(self) -> Wedge {
        Wedge {
            delta: 0.0,
            kv: 0.0,
            ..self
        }
    }
}

/// The `.ogs.json` of the wedge at plane angle `alpha` (degrees) with the wall reaction `force` (kN/m) at `k_h`.
fn model(w: &Wedge, kh: f64, alpha: f64, force: f64) -> String {
    let x_top = w.h / alpha.to_radians().tan();
    let mut analysis = json!({
        "methods": ["janbu_simplified"],
        "slices": 12,
        "tolerance": 1e-7,
        "surface": { "type": "polyline", "points": [[0.0, 0.0], [x_top, w.h]] },
    });
    if kh > 0.0 || w.kv != 0.0 {
        analysis["seismic"] = json!({ "kh": kh, "kv": -w.kv });
    }
    json!({
        "format": "opengeoslide",
        "version": "0.4",
        "units": "SI",
        "materials": [
            { "id": "relleno", "name": "Relleno", "model": "mohr_coulomb",
              "unit_weight": w.gamma, "cohesion": 0.0, "friction_angle": w.phi },
            { "id": "base", "name": "Base", "model": "mohr_coulomb",
              "unit_weight": BASE.0, "cohesion": BASE.1, "friction_angle": BASE.2 },
        ],
        "regions": [
            { "material": "relleno", "polygon": [[0.0, 0.0], [0.0, w.h], [40.0, w.h], [40.0, 0.0]] },
            { "material": "base",
              "polygon": [[-8.0, -6.0], [-8.0, 0.0], [0.0, 0.0], [40.0, 0.0], [40.0, -6.0]] },
        ],
        "reinforcements": [{
            "type": "pile", "id": "muro", "application": "active",
            "x1": 0.02, "y1": w.h, "x2": 0.02, "y2": -1.0,
            "force": force, "direction": "angle", "angle": w.delta, "spacing": 1.0,
        }],
        "slope": { "direction": "right_to_left" },
        "analysis": analysis,
    })
    .to_string()
}

/// The factor of safety of the wedge, `None` when the engine gives none (the wall has passed the equilibrium).
fn fos(w: &Wedge, kh: f64, alpha: f64, force: f64) -> Option<f64> {
    let out = ogs_core::analyze_json(&model(w, kh, alpha, force))
        .unwrap_or_else(|e| panic!("el motor rechaza el modelo: {e}"));
    let report: Value = serde_json::from_str(&out).expect("el informe es JSON");
    let results = report["results"].as_array().expect("results es una lista");
    assert_eq!(results.len(), 1, "un método por análisis");
    results[0]["fos"].as_f64()
}

/// The force is sufficient when there is no factor of safety (the equilibrium is passed), when it is not positive,
/// or when it is at least 1. Above the needed force the engine gives no factor of safety.
fn sufficient(w: &Wedge, kh: f64, alpha: f64, force: f64) -> bool {
    match fos(w, kh, alpha, force) {
        None => true,
        Some(f) => f >= 1.0 || f <= 0.0,
    }
}

/// The smallest wall reaction (kN/m) that gives `FS = 1` on the plane at `alpha`; zero when the wedge is stable
/// without it. The bound doubles from 0,5 and then the bisection runs to `P_TOL`.
fn required(w: &Wedge, kh: f64, alpha: f64) -> f64 {
    if sufficient(w, kh, alpha, 0.0) {
        return 0.0;
    }
    let (mut lo, mut hi) = (0.0, 0.5);
    while !sufficient(w, kh, alpha, hi) {
        lo = hi;
        hi *= 2.0;
        assert!(hi < 1e6, "la fuerza que da FS = 1 no se acota");
    }
    while hi - lo > P_TOL {
        let mid = (lo + hi) / 2.0;
        if sufficient(w, kh, alpha, mid) {
            hi = mid;
        } else {
            lo = mid;
        }
    }
    hi
}

/// The thrust of the engine at `k_h`: the maximum of `required` over the plane angle, with the coarse grid and a
/// golden section in one degree around its best. Returns (`P_AE`, plane angle in degrees).
fn lem_thrust(w: &Wedge, kh: f64) -> (f64, f64) {
    let (mut best_p, mut best_a) = (f64::NEG_INFINITY, ALPHA_MIN);
    for i in 0..ALPHA_COUNT {
        let alpha = ALPHA_MIN + i as f64;
        let p = required(w, kh, alpha);
        if p > best_p {
            best_p = p;
            best_a = alpha;
        }
    }
    let g = (5f64.sqrt() - 1.0) / 2.0;
    let (mut lo, mut hi) = (best_a - 1.0, best_a + 1.0);
    let mut c = hi - g * (hi - lo);
    let mut d = lo + g * (hi - lo);
    let mut fc = required(w, kh, c);
    let mut fd = required(w, kh, d);
    while hi - lo > 1e-6 {
        if fc > fd {
            hi = d;
            d = c;
            fd = fc;
            c = hi - g * (hi - lo);
            fc = required(w, kh, c);
        } else {
            lo = c;
            c = d;
            fc = fd;
            d = lo + g * (hi - lo);
            fd = required(w, kh, d);
        }
    }
    let x = (lo + hi) / 2.0;
    let px = required(w, kh, x);
    if px > best_p {
        (px, x)
    } else {
        (best_p, best_a)
    }
}

/// `P_AE` of EM-4 in the report of `ogs wall` for `k_h` (the row of the sweep with this value).
fn em4_pae(report: &Value, kh: f64) -> f64 {
    let rows = report["seismic"]["rows"]
        .as_array()
        .expect("filas sísmicas");
    let row = rows
        .iter()
        .find(|r| (num(&r["kh"]) - kh).abs() < 1e-12)
        .unwrap_or_else(|| panic!("el barrido no tiene la fila k_h = {kh}"));
    num(&row["pae"])
}

#[test]
fn rankine_static_thrust_matches_the_engine() {
    let w = Wedge::from_document(S2).rankine();
    let ka = (std::f64::consts::FRAC_PI_4 - w.phi.to_radians() / 2.0)
        .tan()
        .powi(2);
    let expected = 0.5 * ka * w.gamma * w.h * w.h;
    let start = Instant::now();
    let (p, alpha) = lem_thrust(&w, 0.0);
    let elapsed = start.elapsed();
    let diff = (p - expected) / expected;
    eprintln!(
        "rankine: P_LEM {p:.10} kN/m; P_A {expected:.10}; diferencia {:.6} %; ángulo {alpha:.4}°; {elapsed:?}",
        diff * 100.0
    );
    assert!(diff.abs() <= TOL, "Rankine: {p} frente a {expected}");
}

#[test]
fn coulomb_static_thrust_matches_the_report_without_kv() {
    // With k_v = 0 and k_h = 0 the Mononobe-Okabe thrust is Coulomb's static one (EM-4 with ψ = 0 and k_v = 0).
    let base = Wedge::from_document(S2);
    let w = Wedge { kv: 0.0, ..base };
    let report: Value =
        serde_json::from_str(&ogs_wall::design_json(S2).expect("el documento se diseña"))
            .expect("el informe es JSON");
    let expected = num(&report["seismic"]["static_thrust"]);
    let (p, alpha) = lem_thrust(&w, 0.0);
    let diff = (p - expected) / expected;
    eprintln!(
        "coulomb estático sin k_v: P_LEM {p:.10} kN/m; P_A {expected:.10}; diferencia {:.6} %; ángulo {alpha:.4}°",
        diff * 100.0
    );
    assert!(
        diff.abs() <= TOL,
        "Coulomb estático: {p} frente a {expected}"
    );
}

#[test]
fn mononobe_okabe_thrust_matches_the_engine_at_four_k_h() {
    let w = Wedge::from_document(S2);
    let report: Value =
        serde_json::from_str(&ogs_wall::design_json(S2).expect("el documento se diseña"))
            .expect("el informe es JSON");
    let start = Instant::now();
    let mut lines = Vec::new();
    for kh in [0.0, 0.2, 0.4, 0.6] {
        let expected = em4_pae(&report, kh);
        let (p, alpha) = lem_thrust(&w, kh);
        let diff = (p - expected) / expected;
        lines.push(format!(
            "k_h {kh:.1}: P_LEM {p:.10} kN/m; P_AE EM-4 {expected:.10}; diferencia {:+.6} %; ángulo {alpha:.4}°",
            diff * 100.0
        ));
        assert!(
            diff.abs() <= TOL,
            "k_h = {kh}: el motor da {p} y EM-4 {expected}"
        );
    }
    let elapsed = start.elapsed();
    for line in &lines {
        eprintln!("{line}");
    }
    eprintln!("contraste MO (cuatro k_h): {elapsed:?}");
}
