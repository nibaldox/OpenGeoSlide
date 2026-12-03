//! MB-E35 (contract `briefs/08_CONTRATOS_MB.md`): the optional field `materials[i].role` (the only value is
//! `"rigid_wall"`, only with `version: "0.9"`) and the informative warning `rigid_wall_crossed`.
//!
//! - point 1: the gate of version and the check of the value, with the text of the other fields of a material
//!   (`materials[i].<campo> requiere version "0.9"`), and `null` counts as absent;
//! - point 2: the role does not change the physics: the report of a model with `role` is, bit for bit, the report of the
//!   same model without it, except for the code `rigid_wall_crossed` in `warnings` of the methods that have at least one
//!   soil base slice in a material with the role. The warning carries `{n}` and `{m}` of its text exactly, in Bishop,
//!   Spencer and Morgenstern-Price, in a fixed surface and in the result of a search; a surface that does not cross the
//!   wall has none; the mirror image of the model gives the same counts; the search is deterministic (and the same
//!   test runs with `--features parallel`).
//!
//! The geometry is ACADS 1(a) (V047a) on its critical circle, split at `x = 45` into a wall on the left and a soil on the
//! right: the circle runs along the base from `x ≈ 30` to `x ≈ 51.3`, so its bases fall on both materials. The counts
//! `n` and `m` are measured here in a second way (the midpoint of every slice against the line `x = 45`), not only
//! pinned.

use ogs_core::rigid_wall::{self, RIGID_WALL_CROSSED, RIGID_WALL_ROLE};
use ogs_core::{analyze, analyze_json};
use serde_json::{Value, json};

const FIVE: [&str; 5] = [
    "bishop",
    "spencer",
    "morgenstern_price",
    "janbu_simplified",
    "janbu_corrected",
];
const THREE: [&str; 3] = ["bishop", "spencer", "morgenstern_price"];

/// Critical circle of V047a (ACADS 1(a)).
const CIRCLE: (f64, f64, f64) = (29.54334963719809, 53.63784815923435, 28.641487934160704);

/// The wall of the tests (`materials[1]`): the rigid concrete of the bridge of the design of walls.
fn wall() -> Value {
    json!({"id": "muro", "name": "Muro", "model": "mohr_coulomb", "unit_weight": 24.0,
           "cohesion": 5000.0, "friction_angle": 45.0})
}

fn soil() -> Value {
    json!({"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 20.0,
           "cohesion": 3.0, "friction_angle": 19.6})
}

/// ACADS 1(a) with `materials = [soil, wall]`: the wall on the left of `x = 45`, the soil on its right. Version 0.8,
/// no `role`, the circle of V047a.
fn plain(methods: &[&str]) -> Value {
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [soil(), wall()],
        "regions": [
            {"material": "muro", "polygon": [[20,20],[20,25],[30,25],[45,32.5],[45,20]]},
            {"material": "soil", "polygon": [[45,20],[45,32.5],[50,35],[70,35],[70,20]]}
        ],
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": methods, "slices": 50,
                     "surface": {"type": "circle", "xc": CIRCLE.0, "yc": CIRCLE.1, "r": CIRCLE.2}}
    })
}

/// The same model with the role on `materials[1]` and the version 0.9.
fn with_role(mut doc: Value) -> Value {
    doc["version"] = json!("0.9");
    doc["materials"][1]["role"] = json!("rigid_wall");
    doc
}

/// The same wall, a soil-only circle: the wall is the strip `x ≥ 60`, which the circle (it ends at `x ≈ 51.3`) never
/// touches.
fn wall_out_of_reach(methods: &[&str]) -> Value {
    let mut doc = plain(methods);
    doc["regions"] = json!([
        {"material": "muro", "polygon": [[60,20],[60,35],[70,35],[70,20]]},
        {"material": "soil", "polygon": [[20,20],[20,25],[30,25],[50,35],[60,35],[60,20]]}
    ]);
    doc
}

/// The search version: the wall has the strength of the soil (the role says nothing about the strength), so that the
/// search finds the circle of ACADS 1(a) and its final surface goes along both materials. Default ranges.
fn searched(methods: &[&str]) -> Value {
    let mut doc = plain(methods);
    doc["materials"][1] = json!({"id": "muro", "name": "Muro", "model": "mohr_coulomb", "unit_weight": 20.0,
                                 "cohesion": 3.0, "friction_angle": 19.6});
    doc["analysis"].as_object_mut().unwrap().remove("surface");
    doc["analysis"]["search"] = json!({
        "type": "circular_entry_exit", "entry": null, "exit": null,
        "n_entry": 12, "n_exit": 12, "n_radius": 12, "max_radius_factor": 5.0, "min_width": null, "refine": true
    });
    doc
}

/// The mirror image `x → −x` of a model, with the opposite direction.
fn mirrored(doc: &Value) -> Value {
    let mut out = doc.clone();
    for region in out["regions"].as_array_mut().unwrap() {
        let flipped: Vec<Value> = region["polygon"]
            .as_array()
            .unwrap()
            .iter()
            .rev()
            .map(|p| json!([-p[0].as_f64().unwrap(), p[1]]))
            .collect();
        region["polygon"] = json!(flipped);
    }
    out["slope"]["direction"] = json!("left_to_right");
    let surface = &mut out["analysis"]["surface"];
    surface["xc"] = json!(-surface["xc"].as_f64().unwrap());
    out
}

/// The error text of a rejected document.
fn reject(doc: &Value) -> String {
    match analyze_json(&doc.to_string()) {
        Ok(_) => panic!("the document must be rejected: {doc}"),
        Err(e) => e,
    }
}

fn run_json(doc: &Value) -> Value {
    serde_json::from_str(&analyze_json(&doc.to_string()).expect("analysis")).unwrap()
}

/// The report without the code `rigid_wall_crossed` in `warnings` (the only difference that the role may make).
fn without_the_warning(mut report: Value) -> Value {
    for result in report["results"].as_array_mut().unwrap() {
        let warnings = result["warnings"].as_array_mut().unwrap();
        warnings.retain(|w| w != RIGID_WALL_CROSSED);
    }
    report
}

fn warnings_of(result: &Value) -> Vec<String> {
    result["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w.as_str().unwrap().to_string())
        .collect()
}

fn model_of(doc: &Value) -> ogs_core::model::Model {
    serde_json::from_value(doc.clone()).expect("model")
}

// ----------------------------------------------------------------------------------------------- point 1: the format

#[test]
fn the_role_needs_version_0_9() {
    // A Bishop-only document has no field of 0.3 or later, so that only the gate of the role asks for a version.
    for version in ["0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8"] {
        let mut doc = with_role(plain(&["bishop"]));
        doc["version"] = json!(version);
        assert_eq!(
            reject(&doc),
            "InvalidModel: materials[1].role requiere version \"0.9\"",
            "{version}"
        );
    }
    // The material is named by its position in the list.
    let mut doc = plain(&["bishop"]);
    doc["version"] = json!("0.8");
    doc["materials"][0]["role"] = json!("rigid_wall");
    assert_eq!(
        reject(&doc),
        "InvalidModel: materials[0].role requiere version \"0.9\""
    );
}

#[test]
fn the_gate_of_the_role_comes_before_its_value_and_after_the_earlier_gates() {
    let mut doc = with_role(plain(&["bishop"]));
    doc["version"] = json!("0.8");
    doc["materials"][1]["role"] = json!("otro");
    assert_eq!(
        reject(&doc),
        "InvalidModel: materials[1].role requiere version \"0.9\""
    );
    // A field of 0.3 in a \"0.1\" document asks for \"0.3\" first, as it did before the role.
    let mut doc = with_role(plain(&FIVE));
    doc["version"] = json!("0.1");
    assert_eq!(
        reject(&doc),
        "InvalidModel: analysis.methods = \"morgenstern_price\" requiere version \"0.3\""
    );
    // Materials come before `analysis`: with the role and `analysis.probabilistic` under \"0.8\", the role is named.
    let mut doc = with_role(plain(&["bishop"]));
    doc["version"] = json!("0.8");
    doc["analysis"]["probabilistic"] = json!({
        "variables": [{"id": "c", "target": {"material": "soil", "param": "cohesion"},
                       "dist": "normal", "sd": 1.0, "source": "ensayos"}],
        "reliability": {"method": "taylor"}
    });
    assert_eq!(
        reject(&doc),
        "InvalidModel: materials[1].role requiere version \"0.9\""
    );
}

#[test]
fn the_only_value_is_rigid_wall() {
    for value in [
        json!("wall"),
        json!("Rigid_Wall"),
        json!("rigid_wall "),
        json!("RIGID_WALL"),
        json!(""),
        json!("soil"),
        json!(5),
        json!(true),
        json!([]),
        json!({"role": "rigid_wall"}),
    ] {
        let mut doc = with_role(plain(&["bishop"]));
        doc["materials"][1]["role"] = value.clone();
        assert_eq!(
            reject(&doc),
            "InvalidModel: materials[1].role debe ser \"rigid_wall\"",
            "{value}"
        );
    }
    let mut doc = with_role(plain(&["bishop"]));
    doc["materials"][0]["role"] = json!("suelo");
    assert_eq!(
        reject(&doc),
        "InvalidModel: materials[0].role debe ser \"rigid_wall\""
    );
}

#[test]
fn null_counts_as_absent_in_every_version() {
    for version in [
        "0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9",
    ] {
        let mut without = plain(&["bishop"]);
        without["version"] = json!(version);
        let mut with_null = without.clone();
        with_null["materials"][1]["role"] = Value::Null;
        // Same output, byte for byte.
        assert_eq!(
            analyze_json(&with_null.to_string()).unwrap(),
            analyze_json(&without.to_string()).unwrap(),
            "{version}"
        );
    }
}

#[test]
fn the_value_rigid_wall_is_accepted_in_0_9_and_round_trips() {
    let doc = with_role(plain(&THREE));
    analyze_json(&doc.to_string()).expect("accepted");
    let model = model_of(&doc);
    let written = serde_json::to_value(&model).unwrap();
    assert_eq!(written["materials"][1]["role"], json!(RIGID_WALL_ROLE));
    assert!(written["materials"][0].get("role").is_none());
    // A model without the role writes no key.
    let plain_model = serde_json::to_value(model_of(&plain(&THREE))).unwrap();
    assert!(plain_model["materials"][1].get("role").is_none());
}

#[test]
fn the_role_is_not_read_in_a_non_material_position() {
    let mut doc = with_role(plain(&["bishop"]));
    doc["regions"][0]["role"] = json!("rigid_wall");
    assert!(reject(&doc).contains("el documento no coincide con el esquema"));
}

// ------------------------------------------------------------------------------------ point 2: the engine, no physics

#[test]
fn the_role_does_not_change_the_report_except_for_the_warning() {
    for base in [plain(&FIVE), wall_out_of_reach(&FIVE)] {
        let with = run_json(&with_role(base.clone()));
        let mut same_version = base.clone();
        same_version["version"] = json!("0.9");
        let without = run_json(&same_version);
        assert_eq!(without_the_warning(with), without);
    }
}

#[test]
fn the_role_does_not_change_the_report_of_a_search_except_for_the_warning() {
    let doc = searched(&THREE);
    let with = run_json(&with_role(doc.clone()));
    let mut same_version = doc;
    same_version["version"] = json!("0.9");
    let without = run_json(&same_version);
    assert_eq!(without_the_warning(with.clone()), without);
    // The surface that won is the same one, bit for bit, and so are the counters of the search.
    for (a, b) in with["results"]
        .as_array()
        .unwrap()
        .iter()
        .zip(without["results"].as_array().unwrap())
    {
        assert_eq!(a["fos"], b["fos"]);
        assert_eq!(a["surface"], b["surface"]);
        assert_eq!(a["search"], b["search"]);
        assert_eq!(a["slices"], b["slices"]);
    }
}

// -------------------------------------------------------------------------------- point 2: the warning, {n} and {m}

/// `n` and `m` measured on the JSON of a method, with the line `x = 45` (not through `slices[].material`).
fn counts_by_geometry(result: &Value) -> (usize, usize) {
    let soil_bases: Vec<f64> = result["slices"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| s["weight"].as_f64().unwrap() > 0.0)
        .map(|s| 0.5 * (s["x_left"].as_f64().unwrap() + s["x_right"].as_f64().unwrap()))
        .collect();
    (
        soil_bases.iter().filter(|x| **x < 45.0).count(),
        soil_bases.len(),
    )
}

/// The text of the contract.
fn text(name: &str, n: usize, m: usize) -> String {
    format!(
        "La superficie pasa por el muro rígido «{name}» ({n} de {m} bases): el FS de este método no vale para la estabilidad global; revise el modelo en el diseño de muros."
    )
}

fn crossing_of(doc: &Value, method: usize) -> rigid_wall::RigidWallCrossing {
    let model = model_of(doc);
    let report = analyze(&model).expect("analysis");
    rigid_wall::crossing(&model, &report.results[method].slices).expect("a crossing")
}

#[test]
fn the_warning_has_n_and_m_exactly_in_bishop_spencer_and_morgenstern_price() {
    let doc = with_role(plain(&THREE));
    let json_report = run_json(&doc);
    for (k, method) in THREE.iter().enumerate() {
        let result = &json_report["results"][k];
        assert_eq!(result["method"], *method);
        let warnings = warnings_of(result);
        assert_eq!(
            warnings.iter().filter(|w| *w == RIGID_WALL_CROSSED).count(),
            1,
            "{method}: {warnings:?}"
        );
        // Counted from the report in a second way, and pinned.
        let (n, m) = counts_by_geometry(result);
        assert_eq!((n, m), (36, 52), "{method}");
        let crossing = crossing_of(&doc, k);
        assert_eq!(
            (crossing.material, crossing.crossed, crossing.total),
            (1, 36, 52),
            "{method}"
        );
        assert_eq!(crossing.path(), "materials[1]");
        assert_eq!(crossing.name, "Muro");
        assert_eq!(crossing.message(), text("Muro", 36, 52), "{method}");
    }
}

#[test]
fn the_warning_is_in_the_five_methods() {
    let report = run_json(&with_role(plain(&FIVE)));
    for result in report["results"].as_array().unwrap() {
        let warnings = warnings_of(result);
        assert!(
            warnings.iter().any(|w| w == RIGID_WALL_CROSSED),
            "{}: {warnings:?}",
            result["method"]
        );
    }
}

#[test]
fn a_surface_that_does_not_reach_the_wall_has_no_warning() {
    let report = run_json(&with_role(wall_out_of_reach(&FIVE)));
    for result in report["results"].as_array().unwrap() {
        assert!(
            !warnings_of(result).iter().any(|w| w == RIGID_WALL_CROSSED),
            "{}",
            result["method"]
        );
    }
    // A role on a material that no region uses crosses nothing either.
    let mut doc = with_role(plain(&THREE));
    doc["regions"] = json!([
        {"material": "soil", "polygon": [[20,20],[20,25],[30,25],[50,35],[70,35],[70,20]]}
    ]);
    let report = run_json(&doc);
    for result in report["results"].as_array().unwrap() {
        assert!(!warnings_of(result).iter().any(|w| w == RIGID_WALL_CROSSED));
    }
    // And a model without any role never gets it, even on the same geometry.
    let report = run_json(&plain(&THREE));
    for result in report["results"].as_array().unwrap() {
        assert!(!warnings_of(result).iter().any(|w| w == RIGID_WALL_CROSSED));
    }
}

#[test]
fn the_warning_names_the_first_material_of_the_list_with_the_role_that_the_surface_crosses() {
    // Two materials with the role: `materials[1]` is the strip `38 ≤ x ≤ 45` and `materials[2]` the strip `x ≤ 38`; the
    // surface crosses both, and the path is the first one of the list (not the first one in space). `n` adds both.
    let mut doc = with_role(plain(&THREE));
    doc["materials"].as_array_mut().unwrap().push(
        json!({"id": "muro2", "name": "Muro 2", "model": "mohr_coulomb", "unit_weight": 24.0,
                     "cohesion": 5000.0, "friction_angle": 45.0, "role": "rigid_wall"}),
    );
    doc["regions"] = json!([
        {"material": "muro", "polygon": [[38,20],[38,29.0],[45,32.5],[45,20]]},
        {"material": "muro2", "polygon": [[20,20],[20,25],[30,25],[38,29.0],[38,20]]},
        {"material": "soil", "polygon": [[45,20],[45,32.5],[50,35],[70,35],[70,20]]}
    ]);
    let json_report = run_json(&doc);
    for (k, result) in json_report["results"]
        .as_array()
        .unwrap()
        .iter()
        .enumerate()
    {
        // The second material adds a break of slicing at `x = 38`: one more slice, in the wall.
        let (n, m) = counts_by_geometry(result);
        assert_eq!((n, m), (37, 53));
        let crossing = crossing_of(&doc, k);
        assert_eq!(crossing.path(), "materials[1]");
        assert_eq!(crossing.message(), text("Muro", 37, 53));
    }
    // A role on a material that the surface does not cross is not the one named.
    let mut doc = with_role(plain(&THREE));
    doc["materials"].as_array_mut().unwrap().insert(
        0,
        json!({"id": "otro", "name": "Otro muro", "model": "mohr_coulomb", "unit_weight": 24.0,
                   "cohesion": 5000.0, "friction_angle": 45.0, "role": "rigid_wall"}),
    );
    // Regions refer to the ids, so the model is the same one with a role on an unused material at index 0.
    let crossing = crossing_of(&doc, 0);
    assert_eq!(crossing.path(), "materials[2]");
    assert_eq!(crossing.name, "Muro");
    assert_eq!((crossing.crossed, crossing.total), (36, 52));
}

#[test]
fn the_warning_goes_with_a_search_and_does_not_change_the_surface_that_wins() {
    let doc = with_role(searched(&THREE));
    let json_report = run_json(&doc);
    let model = model_of(&doc);
    let typed = analyze(&model).expect("analysis");
    for (k, result) in json_report["results"]
        .as_array()
        .unwrap()
        .iter()
        .enumerate()
    {
        assert!(result["search"].is_object(), "a searched result");
        let warnings = warnings_of(result);
        assert!(
            warnings.iter().any(|w| w == RIGID_WALL_CROSSED),
            "{}: {warnings:?}",
            result["method"]
        );
        // `n` and `m` from the final slices, counted by their material.
        let slices = result["slices"].as_array().unwrap();
        let m = slices
            .iter()
            .filter(|s| s["weight"].as_f64().unwrap() > 0.0)
            .count();
        let n = slices
            .iter()
            .filter(|s| s["weight"].as_f64().unwrap() > 0.0 && s["material"] == 1)
            .count();
        assert!(n > 0 && n < m, "partial crossing: {n} of {m}");
        let crossing = rigid_wall::crossing(&model, &typed.results[k].slices).expect("crossing");
        assert_eq!((crossing.crossed, crossing.total), (n, m));
        assert_eq!(crossing.message(), text("Muro", n, m));
    }
}

#[test]
fn the_mirror_image_has_the_same_counts_and_the_same_warning() {
    let doc = with_role(plain(&THREE));
    let right = run_json(&doc);
    let left = run_json(&mirrored(&doc));
    for k in 0..3 {
        let (a, b) = (&right["results"][k], &left["results"][k]);
        assert!(warnings_of(b).iter().any(|w| w == RIGID_WALL_CROSSED));
        let count = |r: &Value, wall_on_the_left: bool| {
            let bases: Vec<f64> = r["slices"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|s| s["weight"].as_f64().unwrap() > 0.0)
                .map(|s| 0.5 * (s["x_left"].as_f64().unwrap() + s["x_right"].as_f64().unwrap()))
                .collect();
            let n = bases
                .iter()
                .filter(|x| {
                    if wall_on_the_left {
                        **x < 45.0
                    } else {
                        **x > -45.0
                    }
                })
                .count();
            (n, bases.len())
        };
        assert_eq!(count(a, true), (36, 52));
        assert_eq!(count(b, false), (36, 52));
        let (fa, fb) = (a["fos"].as_f64().unwrap(), b["fos"].as_f64().unwrap());
        assert!((fa - fb).abs() <= 1e-9 * fa.abs(), "{fa} {fb}");
        let mirrored_doc = mirrored(&doc);
        let crossing = crossing_of(&mirrored_doc, k);
        assert_eq!((crossing.crossed, crossing.total), (36, 52));
        assert_eq!(crossing.message(), text("Muro", 36, 52));
    }
}

#[test]
fn the_search_with_the_role_is_deterministic() {
    // The same test runs with and without `--features parallel`: the pinned counts of the three methods are the same
    // in both, and three runs of the search give one report.
    let doc = with_role(searched(&THREE));
    let first = analyze_json(&doc.to_string()).unwrap();
    for _ in 0..2 {
        assert_eq!(analyze_json(&doc.to_string()).unwrap(), first);
    }
    let model = model_of(&doc);
    let report = analyze(&model).expect("analysis");
    let counts: Vec<(usize, usize)> = report
        .results
        .iter()
        .map(|r| {
            let c = rigid_wall::crossing(&model, &r.slices).expect("crossing");
            (c.crossed, c.total)
        })
        .collect();
    assert_eq!(counts, SEARCH_COUNTS.to_vec());
}

/// `(n, m)` of Bishop, Spencer and Morgenstern-Price in the search of `searched`, measured once and pinned: it does not
/// depend on the build (sequential or `parallel`).
const SEARCH_COUNTS: [(usize, usize); 3] = [(36, 52), (36, 52), (36, 52)];

#[test]
fn the_probabilistic_reason_of_a_failed_sample_skips_the_new_note() {
    // `status_reason` reads the first warning that is not one of the notes that precede the reason of the status: the
    // new note is one of them, and the reason of the method that did not converge stays the reason.
    use ogs_core::prob::run::status_reason;
    let warnings = vec![RIGID_WALL_CROSSED.to_string(), "max_iterations".to_string()];
    assert_eq!(status_reason(&warnings), "max_iterations");
    assert_eq!(status_reason(&[RIGID_WALL_CROSSED.to_string()]), "");
}
