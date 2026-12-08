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
//!   `unit_weight_sat` is accepted and weighs γ (E20r; the oracle is in `ag_ha5_dry_gsat.rs`);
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
    for (label, drawdown, method) in [
        ("usace_2_stage", "usace_2_stage", "bishop"),
        ("spencer", "duncan_3_stage", "spencer"),
        ("bbar", "bbar", "bishop"),
    ] {
        let mut doc = if label == "bbar" {
            bbar_100()
        } else {
            usace(drawdown)
        };
        doc["analysis"]["max_iterations"] = json!(1);
        doc["analysis"]["methods"] = json!([method]);
        let r = only(&doc);
        assert_eq!(r["status"], json!("not_converged"), "{label}: {r}");
        let stages = r["rapid_drawdown"]["stages"].as_array().unwrap();
        assert_eq!(stages.len(), 1, "{label}: {r}");
        assert_eq!(stages[0]["status"], json!("not_converged"), "{label}");
        if label == "bbar" {
            // E20c §5: one solve that did not converge keeps its value and its state in `stages[0]`, but the block has
            // no valid result: `fos_final` and `governing_stage` are `null`, as when stage 1 fails.
            assert!(
                stages[0]["fos"].is_number(),
                "{label}: the state keeps the value: {r}"
            );
            assert_eq!(r["rapid_drawdown"]["fos_final"], Value::Null, "{label}");
            assert_eq!(
                r["rapid_drawdown"]["governing_stage"],
                Value::Null,
                "{label}"
            );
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
/// takes the line of after when stage 3 drains it); `dry` with `unit_weight_sat` is accepted and weighs γ (E20r: the weight
/// rule with the line of before, E20g §1, does not apply to it, so the report is the one without the field).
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

    // E20r: `dry` with `unit_weight_sat` is accepted (it used to be rejected by name); it weighs γ, so its report is the one
    // above but for the informative note (the exact oracle in every procedure is in `ag_ha5_dry_gsat.rs`)
    let mut sat = doc.clone();
    sat["materials"][1]["unit_weight_sat"] = json!(130.0);
    let with_sat = only(&sat);
    let mut stripped = with_sat.clone();
    stripped["warnings"]
        .as_array_mut()
        .unwrap()
        .retain(|w| w != "dry_unit_weight_sat_ignored");
    assert_eq!(stripped, r, "{with_sat}");
    assert!(
        with_sat["warnings"]
            .as_array()
            .unwrap()
            .iter()
            .any(|w| w == "dry_unit_weight_sat_ignored"),
        "{with_sat}"
    );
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

// ============================================================================================================ E20c
//
// The regressions of amendment E20c (safety and propagation of W2). Every model here is a countermodel of the
// independent review of `0c1a0311` that the coordinator ran: on that commit each test fails for the reason the review
// found (a panic, a `NaN`, a strength fed with the stresses of another material, a result without a state…).

/// The USACE embankment over a strong base, in SI, with an upper layer of `c′ = 0, φ′ = 0` and `drawdown` (the
/// countermodel CM-03 of the review): stage 1 converges thanks to the base, and the upper layer has `Kf = 1`.
fn zero_strength_layer() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "zero_drained", "name": "Zero drained MC", "model": "mohr_coulomb", "unit_weight": 19.0,
             "cohesion": 0.0, "friction_angle": 0.0, "drawdown": {"c_r": 30.0, "phi_r": 15.0}},
            {"id": "base", "name": "Strong base", "model": "mohr_coulomb", "unit_weight": 21.0,
             "cohesion": 40.0, "friction_angle": 35.0}
        ],
        "regions": [
            {"material": "zero_drained", "polygon": [[0, 12], [0, 13], [20, 13], [40, 25], [60, 25], [60, 12]]},
            {"material": "base", "polygon": [[0, 0], [0, 12], [60, 12], [60, 0]]}
        ],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 13], [60, 13]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 20, "tolerance": 1e-9, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 26.0, "yc": 38.0, "r": 32.0},
                     "rapid_drawdown": {"method": "duncan_3_stage", "piezometric_line_before": [[0, 23], [60, 23]]}}
    })
}

/// The USACE embankment with `drawdown` over a dry fill on its left (the countermodel CM-01 of the review): the dam is
/// the material 0, the dry fill the material 1, with `piezometric: "dry"`.
fn dam_over_dry_fill() -> Value {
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
    doc["analysis"]["methods"] = json!(["spencer"]);
    doc
}

/// Slide2 #100 with a SHANSEP clay (the countermodel CM-04a of the review): with `bbar`, the clay keeps the pressure
/// of before, so `σ′v` and `Su` must read it; without it, the clay is the drained one of the line of after.
fn bbar_shansep(with_bbar: bool) -> Value {
    let mut doc = bbar_100();
    let mut clay = json!({
        "id": "clay_sh", "name": "SHANSEP with bbar", "model": "shansep", "unit_weight": 124.8,
        "shansep": {"ratio": 0.25, "ocr": 1.5, "exponent": 0.8}
    });
    if with_bbar {
        clay["bbar"] = json!(0.0);
    }
    doc["materials"] = json!([clay]);
    doc["regions"] =
        json!([{"material": "clay_sh", "polygon": [[0, 0], [300, 100], [373, 100], [373, 0]]}]);
    doc["analysis"]["slices"] = json!(25);
    doc
}

/// Two layers in SI, the upper one over the lower along `y = 10`, with a fixed polyline that runs along the contact
/// from `x = 10` to `x = 45` (the countermodel CM-04b of the review for B̄; CM-10 for the envelope R). `upper` is
/// the material 0 (`id` "upper") and `lower` the material 1; `method` is the method of the drawdown.
fn contact_polyline(method: &str, upper: Value) -> Value {
    let mut upper = upper;
    upper["id"] = json!("upper");
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [upper, {"id": "lower", "name": "Lower free draining", "model": "mohr_coulomb",
                              "unit_weight": 20.0, "cohesion": 10.0, "friction_angle": 30.0}],
        "regions": [
            {"material": "upper", "polygon": [[0, 10], [40, 22], [60, 22], [60, 10]]},
            {"material": "lower", "polygon": [[0, 0], [0, 10], [60, 10], [60, 0]]}
        ],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 10], [60, 10]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["spencer"], "slices": 20, "tolerance": 1e-9, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "polyline", "points": [[10, 10], [45, 10], [55, 22]]},
                     "rapid_drawdown": {"method": method, "piezometric_line_before": [[0, 22], [60, 22]]}}
    })
}

/// An embankment with `drawdown` over a Hoek-Brown foundation (CM-06 and CM-15 of the review), in SI, with a fixed
/// circle that cuts the rock.
fn hoek_brown_foundation() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [
            {"id": "fill", "name": "Embankment", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 5.0,
             "friction_angle": 30.0, "drawdown": {"c_r": 25.0, "phi_r": 16.0}},
            {"id": "rock", "name": "Hoek-Brown foundation", "model": "hoek_brown", "unit_weight": 24.0,
             "ucs": 3000.0, "gsi": 35.0, "mi": 10.0, "disturbance": 0.5}
        ],
        "regions": [
            {"material": "fill", "polygon": [[0, 10], [45, 25], [70, 25], [70, 10]]},
            {"material": "rock", "polygon": [[0, 0], [0, 10], [70, 10], [70, 0]]}
        ],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 12], [70, 12]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["spencer"], "slices": 25, "tolerance": 1e-6, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 35.0, "yc": 40.0, "r": 36.0},
                     "rapid_drawdown": {"method": "duncan_3_stage", "piezometric_line_before": [[0, 23], [70, 23]]}}
    })
}

/// The same with a weak seam between the embankment and the rock, and a non-circular search (CM-14 of the review):
/// the polyline lowers the factor far below the seed circle.
fn weak_seam_search() -> Value {
    let mut doc = hoek_brown_foundation();
    doc["materials"] = json!([
        doc["materials"][0],
        {"id": "seam", "name": "Weak seam", "model": "mohr_coulomb", "unit_weight": 20.0, "cohesion": 3.0,
         "friction_angle": 8.0},
        doc["materials"][1]
    ]);
    doc["regions"] = json!([
        {"material": "fill", "polygon": [[0, 10], [45, 25], [70, 25], [70, 10]]},
        {"material": "seam", "polygon": [[0, 7], [0, 10], [70, 10], [70, 7]]},
        {"material": "rock", "polygon": [[0, 0], [0, 7], [70, 7], [70, 0]]}
    ]);
    doc["analysis"].as_object_mut().unwrap().remove("surface");
    doc["analysis"]["search"] = json!({
        "type": "circular_entry_exit", "entry": [40, 68], "exit": [2, 25],
        "n_entry": 3, "n_exit": 3, "n_radius": 3, "max_radius_factor": 4.0, "refine": false,
        "non_circular": {"seeds": 2, "max_vertices": 9, "global": {"generated": 50, "seed": 1}}
    });
    doc
}

/// The static analysis of the line of after of a document of these tests: no `rapid_drawdown`, no `drawdown`, no `bbar`.
fn static_after(doc: &Value) -> Value {
    let mut doc = doc.clone();
    doc["analysis"]
        .as_object_mut()
        .unwrap()
        .remove("rapid_drawdown");
    for m in doc["materials"].as_array_mut().unwrap() {
        m.as_object_mut().unwrap().remove("drawdown");
        m.as_object_mut().unwrap().remove("bbar");
    }
    doc
}

fn warnings_of(r: &Value) -> Vec<String> {
    r["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w.as_str().unwrap().to_string())
        .collect()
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

/// A circular search of 3 × 3 × 3 candidates, without `surface`.
fn with_circular_search(doc: &Value) -> Value {
    let mut doc = doc.clone();
    doc["analysis"].as_object_mut().unwrap().remove("surface");
    doc["analysis"]["search"] = json!({
        "type": "circular_entry_exit", "entry": null, "exit": null,
        "n_entry": 3, "n_exit": 3, "n_radius": 3, "max_radius_factor": 5.0, "min_width": null, "refine": false
    });
    doc
}

// ----------------------------------------------------------------------------------------------------------- E20c §1

/// G-12 with `Kf = 1` (E20c §1): a material with `c′ = 0` and `φ′ = 0` has `Kf = 1` (G-7) and the denominator of
/// G-12 is 0. The strength is finite: the fallback `τff = mín(τ₁, τ_Kf)` with its warning and its count, `kc: null`.
/// On `0c1a0311`, `0/0` gave `NaN`: `tau_ff: null` on every slice of the layer and stage 2 `invalid` (`m_alpha`).
#[test]
fn e20c_g12_with_kf_equal_to_one_is_finite_and_takes_the_fallback() {
    let r = only(&zero_strength_layer());
    assert_eq!(r["status"], json!("converged"), "{r}");
    let block = &r["rapid_drawdown"];
    assert_eq!(block["method"], json!("duncan_3_stage"));
    let stages = block["stages"].as_array().unwrap();
    // stage 3 is legitimately omitted: no slice drains (`s_d = 0` is not below `τff = 0`), so `F₂` governs (the
    // case of CM-09 of the review, which no row covered)
    assert_eq!(stages.len(), 2, "{r}");
    assert_eq!(stages[0]["status"], json!("converged"), "{r}");
    assert_eq!(block["fos_final"], r["fos"], "{r}");
    assert_eq!(
        block["governing_stage"],
        stages.last().unwrap()["stage"],
        "{r}"
    );
    assert_eq!(block["governing_stage"], json!(2), "{r}");
    assert_eq!(block["drained_slices"], json!(0), "{r}");
    assert!(f(&stages[1]["fos"]) < f(&stages[0]["fos"]), "{r}");
    let fos = f(&r["fos"]);
    assert!(fos.is_finite() && fos > 0.0, "{r}");
    let soil = soil_slices(&r);
    let zero: Vec<&&Value> = soil.iter().filter(|s| s["material"] == json!(0)).collect();
    assert!(!zero.is_empty(), "{r}");
    let nulls = zero
        .iter()
        .filter(|s| s["drawdown"]["kc"] == Value::Null)
        .count();
    // every slice of the layer takes the fallback: the count of the block, the warning, `kc: null`, a finite `τff`
    assert_eq!(block["kc_fallback"], json!(zero.len()), "{r}");
    assert_eq!(nulls, zero.len(), "{r}");
    assert_eq!(block["kc_clamped"], json!(0), "{r}");
    assert!(
        warnings_of(&r).contains(&"rapid_drawdown_kc_fallback".to_string()),
        "{r}"
    );
    for s in &zero {
        let tau = f(&s["drawdown"]["tau_ff"]);
        // τ_Kf = c′ + σ′c·tan φ′ = 0 and the fallback is the lower envelope: the layer has no undrained strength
        assert!(tau.is_finite() && tau >= 0.0, "{s}");
        assert_eq!(tau, 0.0, "{s}");
        assert_eq!(f(&s["cohesion"]), 0.0, "{s}");
        assert_eq!(f(&s["tan_phi"]), 0.0, "{s}");
        assert_eq!(f(&s["pore_pressure"]), 0.0, "{s}");
    }
    // the base keeps its drained strength in every stage
    for s in soil.iter().filter(|s| s["material"] == json!(1)) {
        assert!(s.get("drawdown").is_none(), "{s}");
        assert!(
            (f(&s["tan_phi"]) - 35.0_f64.to_radians().tan()).abs() < 1e-12,
            "{s}"
        );
    }
}

// ----------------------------------------------------------------------------------------------------------- E20c §2

/// `drawdown` does not go with `joints` or `anisotropy` in the same material (E20c §2): the document is rejected by
/// name. On `0c1a0311` the countermodel CM-02 converged with `tau_ff: null` on every slice (a `NaN`), and stage 2
/// of 1970 solved the drained tangent of the joint with `u = 0`.
#[test]
fn e20c_drawdown_with_joints_or_anisotropy_is_rejected_by_name() {
    let joints = json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [{"id": "rock_dd", "name": "Jointed MC with drawdown", "model": "mohr_coulomb", "unit_weight": 21.0,
                       "cohesion": 15.0, "friction_angle": 32.0, "drawdown": {"c_r": 25.0, "phi_r": 18.0},
                       "joints": [{"dip": 0.0, "dip_direction": "right", "a": 45.0, "b": 85.0,
                                   "strength": {"model": "barton_bandis", "phi_r": 25.0, "jrc": 8.0, "jcs": 5000.0}}]}],
        "regions": [{"material": "rock_dd", "polygon": [[0, 0], [0, 10], [20, 10], [40, 25], [60, 25], [60, 0]]}],
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 11], [60, 11]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 20, "tolerance": 1e-9, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 25.0, "yc": 35.0, "r": 28.0},
                     "rapid_drawdown": {"method": "duncan_3_stage", "piezometric_line_before": [[0, 23], [60, 23]]}}
    });
    for method in ["duncan_3_stage", "usace_2_stage"] {
        let mut doc = joints.clone();
        doc["analysis"]["rapid_drawdown"]["method"] = json!(method);
        let err = run(&doc).expect_err("joints with drawdown");
        assert!(err.starts_with("InvalidModel:"), "{err}");
        assert!(
            err.contains("materials[0].joints") && err.contains("drawdown"),
            "{err}"
        );
    }
    // a joint with a linear law is rejected too: the rule is by presence
    let mut linear = joints.clone();
    linear["materials"][0]["joints"][0]["strength"] =
        json!({"model": "mohr_coulomb", "cohesion": 5.0, "friction_angle": 20.0});
    let err = run(&linear).expect_err("a linear joint with drawdown");
    assert!(
        err.starts_with("InvalidModel:") && err.contains("materials[0].joints"),
        "{err}"
    );
    // the modifier of the strength by the inclination of the base
    let mut anisotropy = joints.clone();
    let m = anisotropy["materials"][0].as_object_mut().unwrap();
    m.remove("joints");
    m.insert("anisotropy".to_string(), json!([[0.0, 1.0], [90.0, 0.8]]));
    let err = run(&anisotropy).expect_err("anisotropy with drawdown");
    assert!(
        err.starts_with("InvalidModel:") && err.contains("materials[0].anisotropy"),
        "{err}"
    );
    // a material without `drawdown` keeps its joints, and another one its modifier: the restriction is by material
    let mut other = usace("duncan_3_stage");
    other["materials"].as_array_mut().unwrap().push(json!({
        "id": "jointed", "name": "Jointed drained", "model": "mohr_coulomb", "unit_weight": 20.0,
        "cohesion": 5.0, "friction_angle": 30.0,
        "joints": [{"dip": 0.0, "dip_direction": "right", "a": 45.0, "b": 85.0,
                    "strength": {"model": "mohr_coulomb", "cohesion": 5.0, "friction_angle": 20.0}}]
    }));
    other["materials"].as_array_mut().unwrap().push(json!({
        "id": "modified", "name": "Modified drained", "model": "mohr_coulomb", "unit_weight": 20.0,
        "cohesion": 5.0, "friction_angle": 30.0, "anisotropy": [[0.0, 1.0], [90.0, 0.8]]
    }));
    let model: ogs_core::model::Model = serde_json::from_value(other).unwrap();
    ogs_core::loads::validate_document(&model)
        .expect("a material without drawdown keeps joints and anisotropy");
}

// ----------------------------------------------------------------------------------------------------------- E20c §3

/// `piezometric: "dry"` does not go with `drawdown` or with `bbar` in the same material (E20c §3): a dry soil has no
/// water to retain and no undrained strength to compute. On `0c1a0311` both documents were accepted.
#[test]
fn e20c_dry_with_drawdown_or_bbar_in_the_same_material_is_rejected_by_name() {
    let mut dry_dam = usace("duncan_3_stage");
    dry_dam["materials"][0]["piezometric"] = json!("dry");
    let err = run(&dry_dam).expect_err("dry with drawdown");
    assert!(err.starts_with("InvalidModel:"), "{err}");
    assert!(
        err.contains("materials[0]") && err.contains("\"dry\"") && err.contains("drawdown"),
        "{err}"
    );
    let mut dry_bbar = bbar_100();
    dry_bbar["materials"][0]["piezometric"] = json!("dry");
    let err = run(&dry_bbar).expect_err("dry with bbar");
    assert!(err.starts_with("InvalidModel:"), "{err}");
    assert!(
        err.contains("materials[0]") && err.contains("\"dry\"") && err.contains("bbar"),
        "{err}"
    );
}

/// A material with `piezometric: "dry"` works in every admitted method and search (E20c §3): no panic of the stubs
/// of wave 1, `u = 0` on its slices in the governing stage, the dam keeps its stages. On `0c1a0311` every variant
/// but Bishop panicked in `pore.rs` (`todo!("AG-W1a")`): the faces of E13k, the polyline of the non-circular search
/// and the ranking of the global search read the prepared model with the pore model of `dry`.
#[test]
fn e20c_a_dry_material_works_in_every_method_and_search() {
    let check = |label: &str, doc: &Value, cuts_the_fill: bool| {
        let r = only(doc);
        assert_eq!(r["status"], json!("converged"), "{label}: {r}");
        let block = &r["rapid_drawdown"];
        let stages = block["stages"].as_array().unwrap();
        assert_eq!(stages.len(), 3, "{label}: {r}");
        assert_eq!(block["fos_final"], r["fos"], "{label}: {r}");
        assert_eq!(block["governing_stage"], json!(3), "{label}: {r}");
        let soil = soil_slices(&r);
        let dry: Vec<&&Value> = soil.iter().filter(|s| s["material"] == json!(1)).collect();
        if cuts_the_fill {
            assert!(
                dry.len() >= 3,
                "{label}: the surface cuts the dry fill: {r}"
            );
        }
        for s in dry {
            assert_eq!(f(&s["pore_pressure"]), 0.0, "{label}: {s}");
            assert!(s.get("drawdown").is_none(), "{label}: {s}");
            assert_eq!(f(&s["cohesion"]), 300.0, "{label}: {s}");
        }
        let dam: Vec<&&Value> = soil.iter().filter(|s| s["material"] == json!(0)).collect();
        assert!(!dam.is_empty(), "{label}: {r}");
        for s in dam {
            assert!(s["drawdown"].is_object(), "{label}: {s}");
        }
        r
    };
    let doc = dam_over_dry_fill();
    check("spencer", &doc, true);
    let mut mp = doc.clone();
    mp["analysis"]["methods"] = json!(["morgenstern_price"]);
    check("morgenstern_price", &mp, true);
    let found = check(
        "spencer, circular search",
        &with_circular_search(&doc),
        false,
    );
    assert!(found["search"]["valid"].as_u64().unwrap() > 0, "{found}");
    let mut non_circular = with_circular_search(&doc);
    non_circular["analysis"]["search"]["non_circular"] =
        json!({"seeds": 2, "max_vertices": 9, "global": {"generated": 50, "seed": 1}});
    let found = check("spencer, non-circular search", &non_circular, false);
    assert!(
        found["search"]["non_circular"]["evaluated"]
            .as_u64()
            .unwrap()
            > 0,
        "{found}"
    );
    // the public `interslice_shear_ratio` reads the same report without reaching the stubs
    let model: ogs_core::model::Model = serde_json::from_value(doc).unwrap();
    let analysis = ogs_core::analyze(&model).unwrap();
    assert_eq!(
        analysis.results[0].status,
        ogs_core::methods::SolveStatus::Converged
    );
    let ratio = ogs_core::interslice_shear_ratio(&model, &analysis.results[0]).unwrap();
    // E20i §2: the faces cross the dam, whose undrained strength in stage 2 and 3 has no supported definition on a face,
    // so the diagnostic is not evaluated: the API has no ratio and the report says so (the dry fill never reaches a stub).
    let notice = analysis.results[0]
        .warnings
        .iter()
        .any(|w| w == "interslice_shear_not_evaluated");
    match ratio {
        Some(r) => assert!(r.is_finite() && !notice, "{r}"),
        None => assert!(notice, "{:?}", analysis.results[0].warnings),
    }
}

// ----------------------------------------------------------------------------------------------------------- E20c §4

/// The pressure of the stage reaches the contact of two materials, σ′v of SHANSEP and `Su` before they are evaluated
/// (E20c §4, F10.6). With `bbar: 0` the clay keeps the pressure of before: `σ′v = (W + Q + V)/b − u_bbar` in every
/// entry of SHANSEP, and the result is not the one of the drained clay. On `0c1a0311` `Su` was computed with the
/// line of after and the result was bit for bit the one without `bbar` (FS 1,3012613844046064).
#[test]
fn e20c_the_bbar_pressure_reaches_shansep_before_its_strength() {
    let drained = only(&bbar_shansep(false));
    assert_eq!(drained["status"], json!("converged"), "{drained}");
    let r = only(&bbar_shansep(true));
    let slices = r["slices"].as_array().unwrap();
    let entries = r["strength"]["slices"]
        .as_array()
        .expect("the SHANSEP entries");
    assert!(!entries.is_empty(), "{r}");
    for e in entries {
        let i = e["index"].as_u64().unwrap() as usize;
        let s = &slices[i];
        let w = f(&s["weight"]) / (f(&s["x_right"]) - f(&s["x_left"]));
        let expected = w - f(&s["pore_pressure"]);
        assert!(
            rel(f(&e["vertical_stress"]), expected) < 1e-12,
            "{e}: {expected}"
        );
        let y_base = 0.5 * (f(&s["y_base_left"]) + f(&s["y_base_right"]));
        // `B̄ = 0`: the pressure of before on every slice of the clay
        assert!(
            rel(f(&s["pore_pressure"]), 62.4 * (100.0 - y_base).max(0.0)) < 1e-9,
            "{s}"
        );
        let su = if expected > 0.0 {
            0.25 * expected * 1.5_f64.powf(0.8)
        } else {
            0.0
        };
        assert!(rel(f(&s["cohesion"]), su) < 1e-12, "{s}: {su}");
        assert_eq!(f(&s["tan_phi"]), 0.0, "{s}");
    }
    // the B̄ = 0 clay is not the drained clay: the B̄ drawdown changed its strength
    assert_ne!(
        (drained["fos"].clone(), drained["status"].clone()),
        (r["fos"].clone(), r["status"].clone()),
        "the B̄ = 0 clay gave the drained result: {r}"
    );
    // the same rule in the search
    let found =
        run(&with_circular_search(&bbar_shansep(true))).expect("the search with bbar and SHANSEP");
    assert_eq!(found["status"], json!("converged"), "{found}");
    let slices = found["slices"].as_array().unwrap();
    for e in found["strength"]["slices"].as_array().unwrap() {
        let s = &slices[e["index"].as_u64().unwrap() as usize];
        let w = f(&s["weight"]) / (f(&s["x_right"]) - f(&s["x_left"]));
        assert!(
            rel(f(&e["vertical_stress"]), w - f(&s["pore_pressure"])) < 1e-12,
            "{e}"
        );
    }
}

/// In `method: "bbar"` the `u` of E20b §6 governs the choice of the material on a contact (E20c §4): along the run on
/// the contact, the upper material with `bbar: 0` keeps `u = γw·12` and is the weaker one, so it governs. On
/// `0c1a0311` both candidates were evaluated with the line of after and the lower material was chosen on every slice.
#[test]
fn e20c_the_bbar_pressure_governs_the_contact() {
    // the pool of before 4 m over the contact, drawn to the contact itself: `B̄ = 0` keeps `u = γw·4` in the upper
    // material, which with `c = 0` and `φ = 35°` is the weaker one along the whole run (the lower one, drained, has
    // `c = 10` and `φ = 30°` at `u = 0`)
    let mut doc = contact_polyline(
        "bbar",
        json!({"id": "upper", "name": "Upper retains u_before", "model": "mohr_coulomb", "unit_weight": 20.0,
               "cohesion": 0.0, "friction_angle": 35.0, "bbar": 0.0}),
    );
    doc["analysis"]["rapid_drawdown"]["piezometric_line_before"] = json!([[0, 14], [60, 14]]);
    let r = only(&doc);
    assert_eq!(r["status"], json!("converged"), "{r}");
    let on_contact: Vec<&Value> = soil_slices(&r)
        .into_iter()
        .filter(|s| f(&s["x_left"]) >= 10.0 - 1e-9 && f(&s["x_right"]) <= 45.0 + 1e-9)
        .collect();
    assert!(on_contact.len() >= 10, "{r}");
    for s in &on_contact {
        let y_base = 0.5 * (f(&s["y_base_left"]) + f(&s["y_base_right"]));
        assert!((y_base - 10.0).abs() < 1e-9, "{s}");
        assert_eq!(s["material"], json!(0), "{s}");
        assert!(rel(f(&s["pore_pressure"]), 9.81 * 4.0) < 1e-9, "{s}");
        assert!(
            (f(&s["tan_phi"]) - 35.0_f64.to_radians().tan()).abs() < 1e-12,
            "{s}"
        );
    }
    // without `bbar` the upper material drains with the line of after and the lower one is the weaker on the run
    let mut drained = doc.clone();
    drained["materials"][0]
        .as_object_mut()
        .unwrap()
        .remove("bbar");
    let d = only(&drained);
    assert_eq!(d["status"], json!("converged"), "{d}");
    let on_contact: Vec<&Value> = soil_slices(&d)
        .into_iter()
        .filter(|s| f(&s["x_left"]) >= 10.0 - 1e-9 && f(&s["x_right"]) <= 45.0 + 1e-9)
        .collect();
    assert!(on_contact.len() >= 10, "{d}");
    assert!(
        on_contact.iter().any(|s| s["material"] == json!(1)),
        "without bbar the lower material governs part of the run: {d}"
    );
}

/// Between the stages, the envelope R of a material is not fed with the stresses that another material produced
/// (E20c §4): on a base along a contact whose choice changes between the line of before and the line of after, the
/// surface has no result and says why. On `0c1a0311` the countermodel CM-10 converged (2,7272) with `σ′c` and `τc`
/// of the lower material in the envelope of the upper one.
#[test]
fn e20c_a_base_that_changes_material_between_the_stages_has_no_result() {
    let upper = json!({"id": "upper", "name": "Upper with drawdown", "model": "mohr_coulomb", "unit_weight": 20.0,
                       "cohesion": 20.0, "friction_angle": 20.0, "drawdown": {"c_r": 25.0, "phi_r": 16.0}});
    for method in ["duncan_3_stage", "usace_2_stage"] {
        let err = run(&contact_polyline(method, upper.clone()))
            .expect_err("the contact changes material between the stages");
        assert!(err.starts_with("NoValidSurface:"), "{err}");
        assert!(
            err.contains("etapa 1") && err.contains("'lower'") && err.contains("'upper'"),
            "{err}"
        );
    }
    // the same geometry with a circular search: a circle does not follow the contact, and the search gives a result
    let found = run(&with_circular_search(&contact_polyline(
        "duncan_3_stage",
        upper.clone(),
    )))
    .expect("the circular search does not follow the contact");
    assert_eq!(found["status"], json!("converged"), "{found}");
    // without any envelope there is nothing to feed: both stages are the static analysis of their line
    let mut plain = upper.clone();
    plain.as_object_mut().unwrap().remove("drawdown");
    let r = only(&contact_polyline("duncan_3_stage", plain));
    assert_eq!(r["status"], json!("converged"), "{r}");
    assert!(
        warnings_of(&r).contains(&"rapid_drawdown_no_undrained".to_string()),
        "{r}"
    );
    // a `drawdown` material over another one is not rejected while the base keeps its material: the dam of the
    // USACE over a base with its envelope
    let mut layered = usace("duncan_3_stage");
    layered["materials"]
        .as_array_mut()
        .unwrap()
        .push(json!({"id": "base", "name": "Base", "model": "mohr_coulomb", "unit_weight": 21.0,
                     "cohesion": 50.0, "friction_angle": 35.0, "drawdown": {"c_r": 100.0, "phi_r": 10.0}}));
    layered["regions"] = json!([
        {"material": "dam", "polygon": [[0, 0], [222, 74], [312, 110], [380, 110], [380, 0]]},
        {"material": "base", "polygon": [[0, -20], [0, 0], [380, 0], [380, -20]]}
    ]);
    layered["analysis"]["surface"] =
        json!({"type": "circle", "xc": 169.5, "yc": 210.0, "r": 216.0});
    let r = only(&layered);
    assert_eq!(r["status"], json!("converged"), "{r}");
    let mats: Vec<i64> = soil_slices(&r)
        .iter()
        .map(|s| s["material"].as_i64().unwrap())
        .collect();
    assert!(mats.contains(&0) && mats.contains(&1), "{mats:?}");
}

// ----------------------------------------------------------------------------------------------------------- E20c §5

/// In B̄, the vertices of the line of before inside the range of the surface are edges of a slice (E20c §5,
/// F10.2.4). On `0c1a0311` the countermodel CM-05 crossed `x = 120` and `x = 220` with a single slice each.
#[test]
fn e20c_bbar_cuts_the_vertices_of_the_line_of_before() {
    let mut doc = bbar_100();
    doc["materials"][0]["bbar"] = json!(0.5);
    doc["analysis"]["slices"] = json!(10);
    doc["analysis"]["rapid_drawdown"]["piezometric_line_before"] =
        json!([[0, 100.0], [120, 100.0], [220, 40.0], [373, 40.0]]);
    let r = only(&doc);
    assert_eq!(r["status"], json!("converged"), "{r}");
    let slices = r["slices"].as_array().unwrap();
    let (x0, x1) = (
        f(&slices[0]["x_left"]),
        f(&slices.last().unwrap()["x_right"]),
    );
    assert!(
        x0 < 120.0 && 120.0 < x1 && x0 < 220.0 && 220.0 < x1,
        "{x0} {x1}"
    );
    let edges: Vec<f64> = slices
        .iter()
        .flat_map(|s| [f(&s["x_left"]), f(&s["x_right"])])
        .collect();
    for x in [120.0, 220.0] {
        assert!(
            edges.iter().any(|e| (*e - x).abs() <= 1e-9 * 373.0),
            "{x}: {edges:?}"
        );
        assert!(
            !slices
                .iter()
                .any(|s| f(&s["x_left"]) < x && x < f(&s["x_right"])),
            "{x}: {edges:?}"
        );
    }
    // without any material with `bbar` the line of before changes nothing (E20b §7) and the identity with the static
    // analysis of the line of after holds, slices included: no vertex is added
    let mut none = doc.clone();
    none["materials"][0].as_object_mut().unwrap().remove("bbar");
    let n = only(&none);
    let s = only(&static_after(&none));
    assert_eq!(n["slices"], s["slices"], "the identity of the slices");
    assert_eq!(n["fos"], s["fos"]);
    // with `bbar`, the partition is the one of the static analysis plus the two vertices
    let static_slices = s["slices"].as_array().unwrap().len();
    assert_eq!(slices.len(), static_slices + 2, "{slices:?}");
}

/// A surface whose governing stage did not converge has no final factor and no governing stage (E20c §5): the block
/// keeps the state of every stage that ran. On `0c1a0311` the countermodel CM-07 reported `governing_stage: 2` with
/// `fos_final: null`, and the single solve of B̄ reported its value as `fos_final`.
#[test]
fn e20c_a_surface_whose_last_stage_fails_has_no_final_factor() {
    // stage 2 of 1970 with `c_r = phi_r = 0`: no strength anywhere, `invalid` (`m_alpha`)
    let mut cm07 = usace("usace_2_stage");
    cm07["materials"][0]["drawdown"] = json!({"c_r": 0.0, "phi_r": 0.0});
    let r = only(&cm07);
    assert_eq!(r["status"], json!("invalid"), "{r}");
    assert_eq!(r["fos"], Value::Null, "{r}");
    let block = &r["rapid_drawdown"];
    let stages = block["stages"].as_array().unwrap();
    assert_eq!(stages.len(), 2, "{r}");
    assert_eq!(stages[0]["status"], json!("converged"), "{r}");
    assert!(f(&stages[0]["fos"]) > 1.0, "{r}");
    assert_eq!(stages[1]["status"], json!("invalid"), "{r}");
    assert_eq!(block["fos_final"], Value::Null, "{r}");
    assert_eq!(block["governing_stage"], Value::Null, "{r}");
    assert_eq!(block["drained_slices"], json!(0), "{r}");
    // the slices are those of stage 2: `c = s₂ = 0`, `φ = 0`, `u = 0`
    for s in soil_slices(&r) {
        assert_eq!(f(&s["cohesion"]), 0.0, "{s}");
        assert_eq!(f(&s["tan_phi"]), 0.0, "{s}");
        assert_eq!(f(&s["pore_pressure"]), 0.0, "{s}");
    }
    // the single solve of B̄ that does not converge: the value stays in `stages[0]`, not in `fos_final`
    let mut b = bbar_100();
    b["analysis"]["max_iterations"] = json!(1);
    let r = only(&b);
    assert_eq!(r["status"], json!("not_converged"), "{r}");
    assert_eq!(r["rapid_drawdown"]["fos_final"], Value::Null, "{r}");
    assert_eq!(r["rapid_drawdown"]["governing_stage"], Value::Null, "{r}");
    let stages = r["rapid_drawdown"]["stages"].as_array().unwrap();
    assert_eq!(stages.len(), 1, "{r}");
    assert_eq!(stages[0]["status"], json!("not_converged"), "{r}");
    assert!(
        stages[0]["fos"].is_number(),
        "the state keeps the value: {r}"
    );
    assert_eq!(r["rapid_drawdown"]["u_clipped"], json!(0), "{r}");
    // a converged surface is unchanged: the governing stage and the final factor are there
    let ok = only(&usace("duncan_3_stage"));
    assert_eq!(ok["rapid_drawdown"]["governing_stage"], json!(3));
    assert_eq!(ok["rapid_drawdown"]["fos_final"], ok["fos"]);
}

/// The identity without envelopes (E20b §8, F10.1): with the line of before equal to the line of after and no
/// material with `drawdown` or `bbar`, the slices and the strength entries are the ones of the static analysis,
/// byte for byte, in the three methods.
#[test]
fn e20c_the_identity_without_envelopes_is_bit_for_bit() {
    for method in ["duncan_3_stage", "usace_2_stage", "bbar"] {
        // no material with `drawdown`: the envelope of `usace()` goes
        let mut doc = usace("duncan_3_stage");
        doc["materials"][0]
            .as_object_mut()
            .unwrap()
            .remove("drawdown");
        doc["analysis"]["methods"] = json!(["spencer"]);
        doc["analysis"]["rapid_drawdown"]["method"] = json!(method);
        doc["analysis"]["rapid_drawdown"]["piezometric_line_before"] = json!([[0, 24], [380, 24]]);
        let a = only(&doc);
        let s = only(&static_after(&doc));
        assert_eq!(a["status"], json!("converged"), "{method}: {a}");
        assert_eq!(a["fos"], s["fos"], "{method}");
        assert_eq!(a["slices"], s["slices"], "{method}");
        assert_eq!(a["strength"], s["strength"], "{method}");
        assert_eq!(a["lambda"], s["lambda"], "{method}");
        assert!(
            warnings_of(&a).contains(&"rapid_drawdown_no_undrained".to_string()),
            "{method}"
        );
    }
}

// ----------------------------------------------------------------------------------------------------------- E20c §6

/// The report of a drawdown keeps the passes of the loop of σ′n (E20c §6, F8.10) and the notes of the non-circular
/// search (F6.7, E16x). On `0c1a0311` `strength.passes` was omitted and `non_circular_large_change` was lost.
#[test]
fn e20c_the_report_keeps_the_passes_and_the_notes_of_the_search() {
    // a fixed circle that cuts the Hoek-Brown foundation: the loop of σ′n runs in every stage
    let r = only(&hoek_brown_foundation());
    assert_eq!(r["status"], json!("converged"), "{r}");
    let strength = r["strength"].as_object().expect("the strength report");
    let passes = strength["passes"]
        .as_u64()
        .expect("the passes of the governing stage");
    assert!(passes >= 1, "{r}");
    let laws: Vec<&str> = strength["slices"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|e| e["law"].as_str())
        .collect();
    assert!(laws.contains(&"hoek_brown"), "{r}");
    // the static analysis of the line of after reports its passes the same way
    let s = only(&static_after(&hoek_brown_foundation()));
    assert!(s["strength"]["passes"].as_u64().is_some(), "{s}");

    // the weak seam: the non-circular search lowers the factor more than 15 % below its seed circle, and the note
    // `non_circular_large_change` reaches the report with the drawdown as it does without it
    let r = only(&weak_seam_search());
    assert_eq!(r["status"], json!("converged"), "{r}");
    let nc = &r["search"]["non_circular"];
    let (seed, final_) = (f(&nc["seed_fos"]), f(&r["fos"]));
    assert!((seed - final_) / seed > 0.15, "{seed} {final_}");
    assert!(
        warnings_of(&r).contains(&"non_circular_large_change".to_string()),
        "{r}"
    );
    let s = only(&static_after(&weak_seam_search()));
    assert!(
        warnings_of(&s).contains(&"non_circular_large_change".to_string()),
        "{s}"
    );
}
