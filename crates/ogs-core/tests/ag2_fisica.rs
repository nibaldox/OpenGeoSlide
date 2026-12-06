//! AG-W2, the physics of the rapid drawdown (contract `briefs/10_CONTRATOS_AG.md`, E20b §2 to §7), beyond the rows of
//! acceptance of `ag_filas.rs` and the unit cases of `ag2_unidades.rs`:
//!
//! - the stages run in order and the last one governs (three in the DWW, two in 1970, one solve in B̄);
//! - a stage 1 that does not converge leaves the surface without a factor of safety, with the state of stage 1, and in
//!   the search the candidate is discarded (every candidate: the search finds nothing);
//! - the search minimizes the **final** factor of safety, and the circle it finds gives the same result as a fixed surface;
//! - the mirror `x → −x` of the three methods gives the same analysis (DWW, 1970 and B̄), slice by slice;
//! - the clipping of `B̄` to `u ≥ 0` is a guard that counts and warns, never silent (the unit case is in `drawdown.rs`);
//! - a material with `piezometric: "dry"` stays dry in every stage, and the weight rule of F10.2.5 it would need with
//!   `unit_weight_sat` is rejected by name (it is AG-W1a);
//! - the fields of the envelope and the method are read as the contract says (the stage 2 of 1970 is the lower envelope,
//!   the DWW drains the slices whose drained strength is lower, the notes are in the report).
//!
//! The rows of acceptance (`docs/ag/contrato/filas_ag2/`) carry the exact figures of the prototype, of the manual and of
//! the oracles; here the models are built in the test and the checks are relations between results.

use ogs_core::analyze_json;
use serde_json::{Value, json};

/// The USACE embankment of example G-5 (EM 1110-2-1902, appendix G), in feet, psf and pcf, with the drawdown El. 103 → 24
/// and a fixed circle: the model of the rows `AG2_usace_*`, with the method of the drawdown chosen here.
fn usace(method: &str) -> Value {
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "imperial",
        "materials": [{"id": "dam", "name": "Dam", "model": "mohr_coulomb",
                       "unit_weight": 135.0, "cohesion": 0.0, "friction_angle": 30.0,
                       "drawdown": {"c_r": 1200.0, "phi_r": 16.0}}],
        "regions": [{"material": "dam", "polygon": [[0, -20], [0, 0], [222, 74], [312, 110], [380, 110], [380, -20]]}],
        "water": {"unit_weight": 62.4, "piezometric_line": [[0, 24], [380, 24]]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": 12, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 169.5, "yc": 210.0, "r": 210.0},
                     "rapid_drawdown": {"method": method, "piezometric_line_before": [[0, 103], [380, 103]]}}
    })
}

/// Slide2 #100 (Morgenstern 1963): the homogeneous slope with the pool at 100 ft drawn to 0, `B̄ = 1`, Bishop.
fn bbar_100() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "imperial",
        "materials": [{"id": "soil", "name": "Morgenstern soil", "model": "mohr_coulomb",
                       "unit_weight": 124.8, "cohesion": 312.0, "friction_angle": 30.0, "bbar": 1.0}],
        "regions": [{"material": "soil", "polygon": [[0, 0], [300, 100], [373, 100], [373, 0]]}],
        "water": {"unit_weight": 62.4, "piezometric_line": [[0, 0.0], [300, 0.0], [373, 0.0]]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": 25, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 87.28, "yc": 319.953, "r": 318.831},
                     "rapid_drawdown": {"method": "bbar", "piezometric_line_before": [[0, 100.0], [300, 100.0], [373, 100.0]]}}
    })
}

/// The only result of `doc` (one method).
fn only(doc: &Value) -> Value {
    let out = analyze_json(&doc.to_string()).unwrap_or_else(|e| panic!("{e}\n{doc}"));
    let value: Value = serde_json::from_str(&out).unwrap();
    let results = value["results"].as_array().unwrap();
    assert_eq!(results.len(), 1, "{out}");
    results[0].clone()
}

/// `Ok(result)` or the error text of the CLI.
fn run(doc: &Value) -> Result<Value, String> {
    match analyze_json(&doc.to_string()) {
        Ok(out) => {
            let value: Value = serde_json::from_str(&out).unwrap();
            let results = value["results"].as_array().unwrap();
            assert_eq!(results.len(), 1, "{out}");
            Ok(results[0].clone())
        }
        Err(e) => Err(e),
    }
}

fn f(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("not a number: {v}"))
}

fn rel(a: f64, b: f64) -> f64 {
    (a - b).abs() / b.abs().max(1.0)
}

/// The mirror `x → −x` of a document of these tests: every polygon and line with its points reversed (so `x` grows), the
/// centre of the circle, and the line of before.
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
    let s = &mut out["analysis"]["surface"];
    s["xc"] = json!(-s["xc"].as_f64().unwrap());
    out
}

// ---------------------------------------------------------------------------------------------------------- the stages

/// Every stage runs, in order, with the state of its solver; the final factor of safety is the one of the last stage that
/// ran and it is the `fos` of the method; the DWW lowers the factor from stage to stage and drains slices, 1970 has two
/// stages and no drained slice, B̄ has one solve.
#[test]
fn e20b_the_stages_run_in_order_and_the_last_one_governs() {
    let dww = only(&usace("duncan_3_stage"));
    let block = &dww["rapid_drawdown"];
    assert_eq!(block["method"], json!("duncan_3_stage"));
    let stages = block["stages"].as_array().unwrap();
    assert_eq!(stages.len(), 3, "{dww}");
    for (k, stage) in stages.iter().enumerate() {
        assert_eq!(stage["stage"], json!(k + 1));
        assert_eq!(stage["status"], json!("converged"));
        assert!(stage["iterations"].as_u64().unwrap() > 0, "{stage}");
    }
    let (f1, f2, f3) = (
        f(&stages[0]["fos"]),
        f(&stages[1]["fos"]),
        f(&stages[2]["fos"]),
    );
    assert!(f1 > f2 && f2 > f3, "F₁ {f1}, F₂ {f2}, F₃ {f3}");
    assert_eq!(block["governing_stage"], json!(3));
    assert_eq!(block["fos_final"], json!(f3));
    assert_eq!(dww["fos"], json!(f3));
    assert_eq!(dww["status"], json!("converged"));
    // the slices are those of stage 3: a drained slice keeps c′, φ′ and u of after; an undrained one has φ = 0, u = 0
    let slices = dww["slices"].as_array().unwrap();
    let drained = slices
        .iter()
        .filter(|s| s["drawdown"]["drained"] == json!(true))
        .count();
    assert_eq!(block["drained_slices"], json!(drained));
    assert!(drained > 0 && drained < slices.len(), "{drained}");
    for s in slices.iter().filter(|s| f(&s["weight"]) > 0.0) {
        let d = &s["drawdown"];
        let y_base = 0.5 * (f(&s["y_base_left"]) + f(&s["y_base_right"]));
        if d["drained"] == json!(true) {
            // drained: c′, φ′ and the u of after (El. 24), 0 over it
            assert_eq!(f(&s["cohesion"]), 0.0);
            assert!((f(&s["tan_phi"]) - 30.0_f64.to_radians().tan()).abs() < 1e-12);
            assert!(
                rel(f(&s["pore_pressure"]), 62.4 * (24.0 - y_base).max(0.0)) < 1e-9,
                "{s}"
            );
        } else {
            assert_eq!(f(&s["tan_phi"]), 0.0);
            assert_eq!(f(&s["pore_pressure"]), 0.0);
            assert_eq!(f(&s["cohesion"]), f(&d["tau_ff"]));
        }
        // G-9 to G-12 by slice: τff lies between τ(Kc = 1) and τ(Kf) when Kc is between 1 and Kf
        let kc = f(&d["kc"]);
        assert!(kc >= 1.0, "{s}");
    }
    assert_eq!(block["kc_clamped"], json!(0));
    assert_eq!(block["kc_fallback"], json!(0));
    assert_eq!(block["u_clipped"], json!(0));
    assert!(
        !dww["warnings"]
            .as_array()
            .unwrap()
            .iter()
            .any(|w| w.as_str().unwrap().starts_with("rapid_drawdown_"))
    );

    // 1970: two stages, the second one governs, no slice is drained and Kc is not computed.
    let ace = only(&usace("usace_2_stage"));
    let block = &ace["rapid_drawdown"];
    assert_eq!(block["method"], json!("usace_2_stage"));
    let stages = block["stages"].as_array().unwrap();
    assert_eq!(stages.len(), 2, "{ace}");
    assert_eq!(stages[0]["fos"], json!(f1), "stage 1 is the same analysis");
    assert_eq!(block["governing_stage"], json!(2));
    assert_eq!(block["fos_final"], stages[1]["fos"]);
    assert_eq!(ace["fos"], stages[1]["fos"]);
    assert_eq!(block["drained_slices"], json!(0));
    assert!(f(&stages[1]["fos"]) < f1);
    for s in ace["slices"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| f(&s["weight"]) > 0.0)
    {
        assert_eq!(s["drawdown"]["kc"], Value::Null, "{s}");
        assert_eq!(s["drawdown"]["drained"], json!(false));
        // s₂ = mín(c′ + σ′c·tan φ′, c_r + σ′c·tan φ_r), with c′ = 0 here
        let sigma_c = f(&s["drawdown"]["sigma_c"]);
        let s2 = (sigma_c * 30.0_f64.to_radians().tan())
            .min(1200.0 + sigma_c * 16.0_f64.to_radians().tan());
        assert!(rel(f(&s["drawdown"]["tau_ff"]), s2) < 1e-12, "{s}: {s2}");
        assert_eq!(f(&s["cohesion"]), f(&s["drawdown"]["tau_ff"]));
        assert_eq!(f(&s["tan_phi"]), 0.0);
    }

    // B̄: one solve, reported as its single stage.
    let b = only(&bbar_100());
    let block = &b["rapid_drawdown"];
    assert_eq!(block["method"], json!("bbar"));
    let stages = block["stages"].as_array().unwrap();
    assert_eq!(stages.len(), 1, "{b}");
    assert_eq!(stages[0]["stage"], json!(1));
    assert_eq!(block["governing_stage"], json!(1));
    assert_eq!(block["fos_final"], b["fos"]);
    assert_eq!(block["u_clipped"], json!(0));
    assert_eq!(block["drained_slices"], json!(0));
    // B̄ = 1 with the pool at 100 ft leaves the water table on the face of the slope: u = γw·(y_terreno − y_base)
    for s in b["slices"].as_array().unwrap().iter() {
        if f(&s["weight"]) <= 0.0 {
            continue;
        }
        let y_base = 0.5 * (f(&s["y_base_left"]) + f(&s["y_base_right"]));
        let y_ground = f(&s["y_top_mid"]);
        let u = 62.4 * (y_ground - y_base);
        assert!(rel(f(&s["pore_pressure"]), u) < 1e-9, "{s}: {u}");
        assert!(s.get("drawdown").is_none(), "{s}");
    }
}

// ------------------------------------------------------------------------------------------------- stage 1 without a root

/// When stage 1 does not converge the surface has no factor of safety: the method says so with the state of stage 1, the
/// block carries only that stage, `fos_final` and `governing_stage` are `null`, and the slices are those of stage 1 (the
/// line of before). In the search every candidate is discarded and the analysis fails with the usual message.
#[test]
fn e20b_a_stage_1_that_does_not_converge_leaves_the_surface_without_a_factor() {
    let mut doc = usace("duncan_3_stage");
    doc["analysis"]["max_iterations"] = json!(1);
    let r = only(&doc);
    assert_eq!(r["status"], json!("not_converged"), "{r}");
    assert_eq!(r["fos"], Value::Null);
    let block = &r["rapid_drawdown"];
    assert_eq!(block["fos_final"], Value::Null, "{r}");
    assert_eq!(block["governing_stage"], Value::Null);
    let stages = block["stages"].as_array().unwrap();
    assert_eq!(stages.len(), 1, "{r}");
    assert_eq!(stages[0]["stage"], json!(1));
    assert_eq!(stages[0]["status"], json!("not_converged"));
    assert_eq!(block["drained_slices"], json!(0));
    // the slices are those of stage 1: the line of before (El. 103), with c′ and φ′ everywhere and no `drawdown` block
    let slices = r["slices"].as_array().unwrap();
    assert!(!slices.is_empty());
    for s in slices.iter().filter(|s| f(&s["weight"]) > 0.0) {
        let y_base = 0.5 * (f(&s["y_base_left"]) + f(&s["y_base_right"]));
        assert!(
            rel(f(&s["pore_pressure"]), 62.4 * (103.0 - y_base).max(0.0)) < 1e-9,
            "{s}"
        );
        assert!((f(&s["tan_phi"]) - 30.0_f64.to_radians().tan()).abs() < 1e-12);
        assert!(s.get("drawdown").is_none(), "{s}");
    }
    assert!(
        r["warnings"]
            .as_array()
            .unwrap()
            .iter()
            .any(|w| w == "max_iterations"),
        "{r}"
    );

    // the same with 1970, with Spencer and with the single solve of B̄: the state of the stage that ran
    for (label, method) in [
        ("usace_2_stage", "bishop"),
        ("spencer", "spencer"),
        ("bbar", "bishop"),
    ] {
        let mut doc = if label == "bbar" {
            bbar_100()
        } else {
            usace("duncan_3_stage")
        };
        doc["analysis"]["max_iterations"] = json!(1);
        doc["analysis"]["methods"] = json!([method]);
        let r = only(&doc);
        assert_eq!(r["status"], json!("not_converged"), "{label}: {r}");
        let stages = r["rapid_drawdown"]["stages"].as_array().unwrap();
        assert_eq!(stages.len(), 1, "{label}: {r}");
        assert_eq!(stages[0]["status"], json!("not_converged"), "{label}");
        if label == "bbar" {
            // one solve: its value, with the state that says it did not converge (as E4f does for a method)
            assert_eq!(r["rapid_drawdown"]["fos_final"], r["fos"], "{label}");
            assert_eq!(r["rapid_drawdown"]["governing_stage"], json!(1));
        } else {
            assert_eq!(r["rapid_drawdown"]["fos_final"], Value::Null, "{label}");
            assert_eq!(
                r["rapid_drawdown"]["governing_stage"],
                Value::Null,
                "{label}"
            );
        }
    }

    // In the search every candidate runs its stages and none gives a factor: the search finds nothing, as today.
    let mut search = doc;
    search["analysis"]
        .as_object_mut()
        .unwrap()
        .remove("surface");
    search["analysis"]["search"] = json!({
        "type": "circular_entry_exit", "entry": null, "exit": null,
        "n_entry": 3, "n_exit": 3, "n_radius": 3, "max_radius_factor": 5.0, "min_width": null, "refine": false
    });
    let err = run(&search).expect_err("no candidate converges");
    assert!(
        err.starts_with(
            "NoValidSurface: la búsqueda con bishop no encontró ninguna superficie convergida"
        ),
        "{err}"
    );
    assert!(err.contains("0 válidas"), "{err}");
}

// ------------------------------------------------------------------------------------------------------------- the search

/// The search runs every candidate through its stages and minimizes the final factor of safety: the circle it finds,
/// analyzed as a fixed surface, gives the same factor (1e-12), the `fos` of the method is `fos_final`, and the block has
/// the stages of that circle. The 1970 and B̄ searches go through the same path.
#[test]
fn e20b_the_search_minimizes_the_final_factor_of_safety() {
    let with_search = |mut doc: Value, n: usize| -> Value {
        doc["analysis"].as_object_mut().unwrap().remove("surface");
        doc["analysis"]["search"] = json!({
            "type": "circular_entry_exit", "entry": null, "exit": null,
            "n_entry": n, "n_exit": n, "n_radius": 3, "max_radius_factor": 5.0, "min_width": null, "refine": false
        });
        doc
    };
    for method in ["duncan_3_stage", "usace_2_stage"] {
        let found = only(&with_search(usace(method), 5));
        assert_eq!(found["status"], json!("converged"), "{method}: {found}");
        let stats = &found["search"];
        assert!(stats["evaluated"].as_u64().unwrap() > 0, "{method}");
        assert!(stats["valid"].as_u64().unwrap() > 0, "{method}");
        let block = &found["rapid_drawdown"];
        assert_eq!(block["method"], json!(method));
        assert_eq!(found["fos"], block["fos_final"]);
        let last = block["stages"].as_array().unwrap().last().unwrap();
        assert_eq!(found["fos"], last["fos"], "{method}: {found}");
        assert_eq!(block["governing_stage"], last["stage"]);
        // the found circle, as a fixed surface, is the same analysis (the report writes the circle without its `type`)
        let mut fixed = usace(method);
        fixed["analysis"]["surface"] = json!({
            "type": "circle", "xc": found["surface"]["xc"], "yc": found["surface"]["yc"], "r": found["surface"]["r"]
        });
        let again = only(&fixed);
        assert_eq!(again["status"], json!("converged"));
        assert!(
            rel(f(&again["fos"]), f(&found["fos"])) < 1e-12,
            "{method}: {found} vs {again}"
        );
        assert_eq!(
            again["rapid_drawdown"]["stages"], block["stages"],
            "{method}"
        );
        // the final factor is never above stage 2's: stage 3 only drains slices whose drained strength is lower
        let stages = block["stages"].as_array().unwrap();
        assert!(
            f(&block["fos_final"]) <= f(&stages[1]["fos"]) + 1e-12,
            "{method}: {found}"
        );
    }
    let found = only(&with_search(bbar_100(), 4));
    assert_eq!(found["status"], json!("converged"), "{found}");
    assert_eq!(found["fos"], found["rapid_drawdown"]["fos_final"]);
    assert_eq!(found["rapid_drawdown"]["method"], json!("bbar"));
}

// -------------------------------------------------------------------------------------------------------------- mirrors

/// The mirror `x → −x` of a document with a drawdown is the same analysis, in the three methods: the factor of safety and
/// every stage to 1e-12, and the slices mirrored one by one (geometry, weight and the block `drawdown`).
#[test]
fn e20b_the_mirror_of_a_drawdown_is_the_same_analysis() {
    for doc in [usace("duncan_3_stage"), usace("usace_2_stage"), bbar_100()] {
        let (a, b) = (only(&doc), only(&mirror(&doc)));
        assert_eq!(a["status"], json!("converged"), "{a}");
        assert!(
            rel(f(&a["fos"]), f(&b["fos"])) < 1e-12,
            "{}: {} vs {}",
            a["rapid_drawdown"]["method"],
            a["fos"],
            b["fos"]
        );
        let (sa, sb) = (
            a["rapid_drawdown"]["stages"].as_array().unwrap(),
            b["rapid_drawdown"]["stages"].as_array().unwrap(),
        );
        assert_eq!(sa.len(), sb.len());
        for (x, y) in sa.iter().zip(sb) {
            assert!(rel(f(&x["fos"]), f(&y["fos"])) < 1e-12, "{x} vs {y}");
        }
        assert_eq!(
            a["rapid_drawdown"]["drained_slices"],
            b["rapid_drawdown"]["drained_slices"]
        );
        assert_eq!(
            a["rapid_drawdown"]["u_clipped"],
            b["rapid_drawdown"]["u_clipped"]
        );
        assert_eq!(a["warnings"], b["warnings"]);
        let (pa, pb) = (
            a["slices"].as_array().unwrap(),
            b["slices"].as_array().unwrap(),
        );
        assert_eq!(pa.len(), pb.len());
        for (x, y) in pa.iter().zip(pb) {
            assert!(
                (f(&x["x_left"]) + f(&y["x_right"])).abs() < 1e-9,
                "{x} vs {y}"
            );
            assert!(
                (f(&x["x_right"]) + f(&y["x_left"])).abs() < 1e-9,
                "{x} vs {y}"
            );
            assert!(rel(f(&x["weight"]), f(&y["weight"])) < 1e-12, "{x} vs {y}");
            assert!(
                rel(f(&x["pore_pressure"]), f(&y["pore_pressure"])) < 1e-12,
                "{x} vs {y}"
            );
            // the block `drawdown` is the same (to the last bits it may differ by 1e-16, as the mirror does)
            let (dx, dy) = (&x["drawdown"], &y["drawdown"]);
            assert_eq!(dx.is_object(), dy.is_object(), "{x} vs {y}");
            if let (Some(dx), Some(dy)) = (dx.as_object(), dy.as_object()) {
                assert_eq!(dx["drained"], dy["drained"], "{x} vs {y}");
                assert_eq!(dx["kc"].is_null(), dy["kc"].is_null(), "{x} vs {y}");
                for key in ["sigma_c", "tau_c", "tau_ff"] {
                    assert!(rel(f(&dx[key]), f(&dy[key])) < 1e-12, "{x} vs {y}");
                }
                if !dx["kc"].is_null() {
                    assert!(rel(f(&dx["kc"]), f(&dy["kc"])) < 1e-12, "{x} vs {y}");
                }
            }
        }
        // the mirror of the mirror is the original
        assert_eq!(only(&mirror(&mirror(&doc)))["fos"], a["fos"]);
    }
}

// --------------------------------------------------------------------------------------------------------------- B̄ notes

/// The notes of the `B̄` drawdown: `rapid_drawdown_u_clipped` only when some `u` was clipped (never with `B̄ ∈ [0, 1]`, the
/// guard is tested in `drawdown.rs`); with `B̄ = 0` the pressure is the one of before on every slice (the water body is
/// the one of after, so it is not the static of the line of before); and `rapid_drawdown_no_undrained` when no material
/// has `bbar`, in which case the result is the static one with the line of after.
#[test]
fn e20b_bbar_notes_the_clipping_and_the_absence_of_bbar() {
    let b = only(&bbar_100());
    let warnings = |r: &Value| -> Vec<String> {
        r["warnings"]
            .as_array()
            .unwrap()
            .iter()
            .map(|w| w.as_str().unwrap().to_string())
            .collect()
    };
    assert!(
        !warnings(&b).iter().any(|w| w == "rapid_drawdown_u_clipped"),
        "{b}"
    );
    assert!(
        !warnings(&b)
            .iter()
            .any(|w| w == "rapid_drawdown_no_undrained"),
        "{b}"
    );

    // B̄ = 0: the pressure of before everywhere (the method may not close: the water body is the one of after)
    let mut zero = bbar_100();
    zero["materials"][0]["bbar"] = json!(0.0);
    let z = only(&zero);
    for s in z["slices"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| f(&s["weight"]) > 0.0)
    {
        let y_base = 0.5 * (f(&s["y_base_left"]) + f(&s["y_base_right"]));
        assert!(
            rel(f(&s["pore_pressure"]), 62.4 * (100.0 - y_base).max(0.0)) < 1e-9,
            "{s}"
        );
    }
    assert_eq!(z["rapid_drawdown"]["u_clipped"], json!(0));
    assert!(
        !warnings(&z).iter().any(|w| w == "rapid_drawdown_u_clipped"),
        "{z}"
    );

    // without any `bbar` the drawdown changes nothing and says so: the static with the line of after
    let mut none = bbar_100();
    none["materials"][0].as_object_mut().unwrap().remove("bbar");
    let n = only(&none);
    assert!(
        warnings(&n).contains(&"rapid_drawdown_no_undrained".to_string()),
        "{n}"
    );
    let mut static_after = bbar_100();
    static_after["materials"][0]
        .as_object_mut()
        .unwrap()
        .remove("bbar");
    static_after["analysis"]
        .as_object_mut()
        .unwrap()
        .remove("rapid_drawdown");
    let s = only(&static_after);
    assert!(
        rel(f(&n["fos"]), f(&s["fos"])) < 1e-12,
        "{} vs {}",
        n["fos"],
        s["fos"]
    );
    assert_eq!(n["rapid_drawdown"]["u_clipped"], json!(0));
}

// --------------------------------------------------------------------------------------------------------------- dry

/// A material with `piezometric: "dry"` stays dry in every stage (`u = 0` on its slices, while the material with `drawdown`
/// takes the line of after when stage 3 drains it); `dry` with `unit_weight_sat` is rejected by name, as AG-W1a.
#[test]
fn e20b_a_dry_material_stays_dry_in_every_stage() {
    let mut doc = usace("duncan_3_stage");
    doc["materials"] = json!([
        {"id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0, "cohesion": 0.0,
         "friction_angle": 30.0, "drawdown": {"c_r": 1200.0, "phi_r": 16.0}},
        {"id": "dry", "name": "Dry fill", "model": "mohr_coulomb", "unit_weight": 120.0, "cohesion": 300.0,
         "friction_angle": 34.0, "piezometric": "dry"}
    ]);
    doc["regions"] = json!([
        {"material": "dam", "polygon": [[135, -20], [135, 45], [222, 74], [312, 110], [380, 110], [380, -20]]},
        {"material": "dry", "polygon": [[0, -20], [0, 0], [135, 45], [135, -20]]}
    ]);
    let r = only(&doc);
    assert_eq!(r["status"], json!("converged"), "{r}");
    let slices = r["slices"].as_array().unwrap();
    let dry = slices
        .iter()
        .filter(|s| f(&s["weight"]) > 0.0 && s["material"] == json!(1))
        .collect::<Vec<_>>();
    assert!(dry.len() >= 3, "the circle cuts the dry layer: {dry:?}");
    for s in &dry {
        assert_eq!(f(&s["pore_pressure"]), 0.0, "{s}");
        assert!(s.get("drawdown").is_none(), "{s}");
        assert!(f(&s["cohesion"]) > 0.0);
    }
    let wet_drained = slices
        .iter()
        .filter(|s| s["material"] == json!(0) && s["drawdown"]["drained"] == json!(true))
        .count();
    assert!(wet_drained > 0, "the dam drains some slices");
    for s in slices
        .iter()
        .filter(|s| s["material"] == json!(0) && s["drawdown"]["drained"] == json!(true))
    {
        let y_base = 0.5 * (f(&s["y_base_left"]) + f(&s["y_base_right"]));
        assert!(
            rel(f(&s["pore_pressure"]), 62.4 * (24.0 - y_base).max(0.0)) < 1e-9,
            "{s}"
        );
    }
    // the search of the same model goes through the same rule
    let mut search = doc.clone();
    search["analysis"]
        .as_object_mut()
        .unwrap()
        .remove("surface");
    search["analysis"]["search"] = json!({
        "type": "circular_entry_exit", "entry": null, "exit": null,
        "n_entry": 3, "n_exit": 3, "n_radius": 3, "max_radius_factor": 5.0, "min_width": null, "refine": false
    });
    let found = only(&search);
    assert_eq!(found["status"], json!("converged"), "{found}");

    // `dry` with `unit_weight_sat` needs the weight rule of F10.2.5 (AG-W1a): rejected, by name
    let mut sat = doc.clone();
    sat["materials"][1]["unit_weight_sat"] = json!(130.0);
    let err = run(&sat).expect_err("dry with unit_weight_sat");
    assert!(
        err.contains("materials[1]") && err.contains("unit_weight_sat") && err.contains("AG-W1a"),
        "{err}"
    );
    // and `dry` alone is accepted: the document above analyzed
}

// ----------------------------------------------------------------------------------------------------- the notes of the DWW

/// The notes of the DWW appear only when they apply: `rapid_drawdown_kc_clamped` when some `Kc` was carried to `[1, Kf]`
/// (a stage 1 under 1 also says `rapid_drawdown_stage1_unstable`), `rapid_drawdown_kc_fallback` with a cohesion that
/// makes `Kf` not finite, `rapid_drawdown_no_undrained` without any envelope.
#[test]
fn e20b_the_notes_of_the_dww_say_what_happened() {
    let plain = only(&usace("duncan_3_stage"));
    let warnings = |r: &Value| -> Vec<String> {
        r["warnings"]
            .as_array()
            .unwrap()
            .iter()
            .map(|w| w.as_str().unwrap().to_string())
            .collect()
    };
    assert!(
        !warnings(&plain)
            .iter()
            .any(|w| w.starts_with("rapid_drawdown_")),
        "{plain}"
    );

    // F₁ < 1: the surface goes on and says so (E20b §2), every Kc is carried to Kf (the row `AG2_etapa1_inestable`
    // of X57: F₁ 0,9503, 42 slices clamped, 1 drained, F₃ 0,5417), and the result stays positive
    let mut weak = usace("duncan_3_stage");
    weak["materials"][0]["friction_angle"] = json!(14.0);
    weak["analysis"]["slices"] = json!(40);
    let w = only(&weak);
    assert!(f(&w["rapid_drawdown"]["stages"][0]["fos"]) < 1.0, "{w}");
    assert!(
        warnings(&w).contains(&"rapid_drawdown_stage1_unstable".to_string()),
        "{w}"
    );
    assert!(
        warnings(&w).contains(&"rapid_drawdown_kc_clamped".to_string()),
        "{w}"
    );
    let clamped = w["rapid_drawdown"]["kc_clamped"].as_u64().unwrap();
    let with_kc = w["slices"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| f(&s["weight"]) > 0.0 && s["drawdown"]["kc"].is_number())
        .count();
    assert!(clamped > 0 && clamped <= with_kc as u64, "{w}");
    assert_eq!(w["rapid_drawdown"]["governing_stage"], json!(3));
    assert!(
        w["rapid_drawdown"]["drained_slices"].as_u64().unwrap() > 0,
        "{w}"
    );
    assert!(f(&w["fos"]) > 0.0 && f(&w["fos"]) < 1.0, "{w}");

    // the fallback: with c′ > 0 and σ′fc ≤ c′·cos φ′ on some slice, Kf is not finite there and τff = mín(τ₁, τ_Kf)
    let mut cohesive = usace("duncan_3_stage");
    cohesive["materials"][0]["cohesion"] = json!(2000.0);
    let c = only(&cohesive);
    let fallback = c["rapid_drawdown"]["kc_fallback"].as_u64().unwrap();
    let nulls = c["slices"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| s["weight"].as_f64().unwrap() > 0.0 && s["drawdown"]["kc"] == Value::Null)
        .count();
    assert!(fallback > 0, "some slice takes the fallback: {c}");
    assert_eq!(fallback as usize, nulls, "{c}");
    assert!(
        warnings(&c).contains(&"rapid_drawdown_kc_fallback".to_string()),
        "{c}"
    );
    for s in c["slices"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| s["drawdown"]["kc"] == Value::Null && s["weight"].as_f64().unwrap() > 0.0)
    {
        let sigma_c = f(&s["drawdown"]["sigma_c"]);
        assert!(
            sigma_c <= 2000.0 * 30.0_f64.to_radians().cos() + 1e-9,
            "{s}"
        );
    }

    // without any envelope the drawdown changes no strength: the informative note, and the factor is the static one
    let mut none = usace("duncan_3_stage");
    none["materials"][0]
        .as_object_mut()
        .unwrap()
        .remove("drawdown");
    let n = only(&none);
    assert!(
        warnings(&n).contains(&"rapid_drawdown_no_undrained".to_string()),
        "{n}"
    );
    let mut static_after = none.clone();
    static_after["analysis"]
        .as_object_mut()
        .unwrap()
        .remove("rapid_drawdown");
    let s = only(&static_after);
    assert!(
        rel(f(&n["fos"]), f(&s["fos"])) < 1e-12,
        "{} vs {}",
        n["fos"],
        s["fos"]
    );
    // stage 1 is the analysis with the line of before; stage 2, the one that governs, is the static with the line of after
    let stages = n["rapid_drawdown"]["stages"].as_array().unwrap();
    assert_eq!(stages.len(), 2, "{n}");
    assert!(f(&stages[0]["fos"]) > f(&s["fos"]), "{n}");
    assert!(rel(f(&stages[1]["fos"]), f(&s["fos"])) < 1e-12, "{n}");
    assert_eq!(n["rapid_drawdown"]["governing_stage"], json!(2));
}

// --------------------------------------------------------------------------------------------------- fixed polyline

/// A fixed polyline runs its stages like a circle (Spencer; Bishop is for circles only), and one that cannot be fitted to
/// the ground gives the method `invalid` with its reason, no slices and the block `rapid_drawdown` without stages: with a
/// drawdown every `results[]` carries the block.
#[test]
fn e20b_a_fixed_polyline_runs_its_stages_or_says_why() {
    let mut doc = usace("duncan_3_stage");
    doc["analysis"]["methods"] = json!(["spencer"]);
    doc["analysis"]["surface"] =
        json!({"type": "polyline", "points": [[60, 20], [150, 0], [250, 10], [360, 100]]});
    let r = only(&doc);
    assert_eq!(r["status"], json!("converged"), "{r}");
    let block = &r["rapid_drawdown"];
    assert_eq!(block["stages"].as_array().unwrap().len(), 3, "{r}");
    assert_eq!(block["governing_stage"], json!(3));
    assert_eq!(r["fos"], block["fos_final"]);
    assert!(r["slices"].as_array().unwrap().len() > 12, "{r}");

    let mut far = usace("duncan_3_stage");
    far["analysis"]["methods"] = json!(["spencer"]);
    far["analysis"]["surface"] =
        json!({"type": "polyline", "points": [[10, 50], [100, 20], [300, 5], [500, -10]]});
    let r = only(&far);
    assert_eq!(r["status"], json!("invalid"), "{r}");
    assert_eq!(r["fos"], Value::Null);
    assert_eq!(r["slices"].as_array().unwrap().len(), 0, "{r}");
    assert!(
        r["warnings"]
            .as_array()
            .unwrap()
            .iter()
            .any(|w| w == "polyline_no_ground_crossing"),
        "{r}"
    );
    let block = &r["rapid_drawdown"];
    assert_eq!(block["method"], json!("duncan_3_stage"));
    assert_eq!(block["stages"].as_array().unwrap().len(), 0, "{r}");
    assert_eq!(block["fos_final"], Value::Null);
    assert_eq!(block["governing_stage"], Value::Null);
}
