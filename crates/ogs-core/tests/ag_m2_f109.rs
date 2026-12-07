//! AG-M2-F109 (contract `briefs/10_CONTRATOS_AG.md` F10.9): a named piezometric line as a variable of M2.
//!
//! - the target `{"water": "piezometric_shift", "piezometric": "<id>"}` moves that line (the pressure `u` and the column
//!   of `γsat` of the materials that use it), and without the field it moves the default line as v0.9 does;
//! - `hu`, `bbar`, the grids, an id that does not exist and `"dry"` are not targets: `InvalidModel` with the cause;
//! - a line that is only equal to the default one is not the default one when M2 moves lines (and the other way round);
//! - the draws are reproducible with a seed, with and without `--features parallel`.
//!
//! The model is the slope of `m2_run.rs::slope_with_water` with a rock under the soil that no surface of the test
//! touches, so that the line of the rock cannot change the FS and the line of the soil can. Where a value is checked
//! against a reference, the reference is the **deterministic** analysis of the same document with the line already moved
//! by the value of the sample: the same arithmetic, so the FS agrees to the last digits.

use ogs_core::model::Model;
use ogs_core::{analyze, analyze_json};
use serde_json::{Value, json};

/// The default line of the slope.
fn default_line() -> Value {
    json!([[0.0, 1.0], [20.0, 13.0]])
}

/// A second line, higher than the default one at the middle of the slope and lower at its ends.
fn named_line() -> Value {
    json!([[0.0, 2.5], [20.0, 12.5]])
}

/// Which material takes which line. `None` is the default line.
struct Lines {
    soil: Option<&'static str>,
    rock: Option<&'static str>,
    /// The line `colgada` (the default one by coordinates when `alias` is set).
    alias: bool,
}

/// A slope of one soil (γ 18, γsat 20) over a rock; the fixed circle of the soil does not reach the rock. The variable
/// `napa` is the shift of `target_line` (`None`: the default line) with a uniform distribution in `[min, max]`.
fn model(lines: &Lines, target_line: Option<&str>, min: f64, max: f64) -> Value {
    let mut soil = json!({"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 18.0,
                          "unit_weight_sat": 20.0, "cohesion": 12.0, "friction_angle": 28.0});
    let mut rock = json!({"id": "rock", "name": "Rock", "model": "mohr_coulomb", "unit_weight": 24.0,
                          "cohesion": 80.0, "friction_angle": 40.0});
    if let Some(id) = lines.soil {
        soil["piezometric"] = json!(id);
    }
    if let Some(id) = lines.rock {
        rock["piezometric"] = json!(id);
    }
    let colgada = if lines.alias {
        default_line()
    } else {
        named_line()
    };
    let mut target = json!({"water": "piezometric_shift"});
    if let Some(id) = target_line {
        target["piezometric"] = json!(id);
    }
    json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [soil, rock],
        "regions": [
            {"material": "soil", "polygon": [[0, 3], [0, 5], [5, 5], [15, 15], [20, 15], [20, 3]]},
            {"material": "rock", "polygon": [[0, 0], [0, 3], [20, 3], [20, 0]]}
        ],
        "water": {"piezometric_line": default_line(), "piezometrics": [{"id": "colgada", "line": colgada}]},
        "slope": {"direction": "auto"},
        "analysis": {
            "methods": ["bishop"], "slices": 40,
            "surface": {"type": "circle", "xc": 4.0531, "yc": 19.4212, "r": 14.4523},
            "probabilistic": {
                "variables": [{"id": "napa", "target": target, "dist": "uniform", "min": min, "max": max}],
                "reliability": {"method": "monte_carlo", "samples": 24, "seed": 11, "store_samples": true},
                "sensitivity": {"points": 7, "span_sd": 1.5}
            }
        }
    })
}

/// The soil takes `colgada`, the rock takes the default line.
const SOIL_NAMED: Lines = Lines {
    soil: Some("colgada"),
    rock: None,
    alias: false,
};
/// The soil takes the default line, the rock takes `colgada`.
const ROCK_NAMED: Lines = Lines {
    soil: None,
    rock: Some("colgada"),
    alias: false,
};

fn analyzed(doc: &Value) -> (Value, Value) {
    let model: Model = serde_json::from_value(doc.clone()).expect("model");
    let report = analyze(&model).unwrap_or_else(|e| panic!("{e}\n{doc}"));
    let det = serde_json::to_value(&report).unwrap();
    let prob = serde_json::to_value(report.probabilistic.as_ref().expect("probabilistic")).unwrap();
    (det, prob)
}

/// `(values of the variable, FS)` of every sample of the Monte Carlo.
fn samples(prob: &Value) -> Vec<(f64, f64)> {
    let s = &prob["reliability"]["results"][0]["samples"];
    s["values"]
        .as_array()
        .unwrap()
        .iter()
        .zip(s["fos"].as_array().unwrap())
        .map(|(v, f)| (v[0].as_f64().unwrap(), f.as_f64().expect("a failed sample")))
        .collect()
}

/// The sweep `(value, FS)` of the sensitivity of `napa`.
fn sweep(prob: &Value) -> Vec<(f64, f64)> {
    let var = &prob["sensitivity"]["results"][0]["variables"][0];
    assert_eq!(var["variable"], "napa");
    var["values"]
        .as_array()
        .unwrap()
        .iter()
        .zip(var["fos"].as_array().unwrap())
        .map(|(v, f)| (v.as_f64().unwrap(), f.as_f64().expect("a failed point")))
        .collect()
}

/// The deterministic FS of the document with the line `line` (`None`: the default one) moved by `dy`.
fn fos_with_line_moved(doc: &Value, line: Option<&str>, dy: f64) -> f64 {
    let mut doc = doc.clone();
    doc["analysis"]
        .as_object_mut()
        .unwrap()
        .remove("probabilistic");
    let points = match line {
        None => &mut doc["water"]["piezometric_line"],
        Some(id) => {
            let lines = doc["water"]["piezometrics"].as_array_mut().unwrap();
            &mut lines.iter_mut().find(|l| l["id"] == id).unwrap()["line"]
        }
    };
    for p in points.as_array_mut().unwrap() {
        let y = p[1].as_f64().unwrap();
        p[1] = json!(y + dy);
    }
    let model: Model = serde_json::from_value(doc.clone()).expect("model");
    analyze(&model).unwrap().results[0].fos.expect("fos")
}

fn close(a: f64, b: f64, what: &str) {
    assert!(
        (a - b).abs() <= 1e-12 * a.abs().max(1.0),
        "{what}: {a} contra {b}"
    );
}

/// Every FS of the draws is the FS of the document with the line moved by the value of the draw.
fn assert_is_the_moved_line(doc: &Value, line: Option<&str>, what: &str) {
    let (_, prob) = analyzed(doc);
    let draws = samples(&prob);
    assert!(draws.len() >= 24, "{what}");
    for (i, (dy, fos)) in draws.into_iter().enumerate() {
        close(
            fos,
            fos_with_line_moved(doc, line, dy),
            &format!("{what}, muestra {i}"),
        );
    }
}

/// Every FS of the draws is the FS of the model without the shift, bit by bit: the variable moves a line that the
/// surface does not read.
fn assert_is_constant(doc: &Value, what: &str) {
    let (det, prob) = analyzed(doc);
    let fos = det["results"][0]["fos"].as_f64().unwrap();
    let draws = samples(&prob);
    assert!(draws.len() >= 24, "{what}");
    for (i, (dy, f)) in draws.iter().enumerate() {
        assert_eq!(
            f.to_bits(),
            fos.to_bits(),
            "{what}, muestra {i} (dy = {dy}): {f} contra {fos}"
        );
    }
    for (v, f) in sweep(&prob) {
        assert_eq!(f.to_bits(), fos.to_bits(), "{what}, barrido en {v}");
    }
}

// ----------------------------------------------------------------------------------------------------- the named line

#[test]
fn the_named_line_moves_u_and_the_column_of_gsat_of_the_materials_that_use_it() {
    // The soil weighs γsat under its own line and its base takes `u` from it: both follow the shift. The reference moves
    // the line in the document (`u` and the level of γsat read the same line there).
    let doc = model(&SOIL_NAMED, Some("colgada"), -1.5, 1.0);
    assert_is_the_moved_line(&doc, Some("colgada"), "línea con nombre del suelo");
    let (det, prob) = analyzed(&doc);
    let fos = det["results"][0]["fos"].as_f64().unwrap();
    let draws = samples(&prob);
    // The shift changes the FS, and not by little.
    let spread = draws.iter().map(|d| (d.1 - fos).abs()).fold(0.0, f64::max);
    assert!(spread > 0.02, "el desplazamiento no cambió el FS: {spread}");
}

#[test]
fn the_named_line_does_not_change_the_fos_of_the_materials_that_do_not_use_it() {
    // The rock takes `colgada` and the surface is all in the soil, which takes the default line.
    assert_is_constant(
        &model(&ROCK_NAMED, Some("colgada"), -1.5, 1.0),
        "colgada del lecho",
    );
}

#[test]
fn the_default_line_does_not_change_the_fos_of_the_materials_that_take_a_named_one() {
    // The soil takes `colgada`: the default line moves and the FS is the one of the model.
    assert_is_constant(
        &model(&SOIL_NAMED, None, -1.5, 1.0),
        "línea por defecto con el suelo en colgada",
    );
}

#[test]
fn the_default_line_is_the_one_that_moves_without_the_field() {
    // As v0.9: without `piezometric` the default line moves, and the materials that use it follow.
    let doc = model(
        &Lines {
            soil: None,
            rock: None,
            alias: false,
        },
        None,
        -1.5,
        1.0,
    );
    assert_is_the_moved_line(&doc, None, "línea por defecto");
    let doc = model(&ROCK_NAMED, None, -1.5, 1.0);
    assert_is_the_moved_line(&doc, None, "línea por defecto con el lecho en colgada");
}

#[test]
fn a_line_equal_to_the_default_one_is_not_dragged_by_it_and_does_not_drag_it() {
    // F10.1 treats a line that equals the default one as the default one, **unless M2 moves lines**: then each material
    // keeps the line that it names.
    let alias_soil = Lines {
        soil: Some("colgada"),
        rock: None,
        alias: true,
    };
    let alias_rock = Lines {
        soil: None,
        rock: Some("colgada"),
        alias: true,
    };
    // The soil names the copy: the default line moves and the soil stays; the copy moves and the soil follows.
    assert_is_constant(
        &model(&alias_soil, None, -1.5, 1.0),
        "copia con el suelo; se mueve la por defecto",
    );
    assert_is_the_moved_line(
        &model(&alias_soil, Some("colgada"), -1.5, 1.0),
        Some("colgada"),
        "copia con el suelo; se mueve la copia",
    );
    // The soil takes the default line: the copy moves and the soil stays; the default one moves and the soil follows.
    assert_is_constant(
        &model(&alias_rock, Some("colgada"), -1.5, 1.0),
        "copia con el lecho; se mueve la copia",
    );
    assert_is_the_moved_line(
        &model(&alias_rock, None, -1.5, 1.0),
        None,
        "copia con el lecho; se mueve la por defecto",
    );
}

#[test]
fn raising_the_line_lowers_the_mean_fos() {
    // Monotony of the sweep (the same shift, from low to high) and of the mean of two windows of the shift.
    for (what, doc) in [
        ("con nombre", model(&SOIL_NAMED, Some("colgada"), -0.5, 1.5)),
        ("por defecto", model(&ROCK_NAMED, None, -0.5, 1.5)),
    ] {
        let (_, prob) = analyzed(&doc);
        let sw = sweep(&prob);
        assert_eq!(sw.len(), 7, "{what}");
        for w in sw.windows(2) {
            assert!(w[0].0 < w[1].0, "{what}: los valores crecen");
            assert!(w[0].1 > w[1].1, "{what}: {:?} no baja", w);
        }
    }
    let mean = |lo: f64, hi: f64| {
        let (_, p) = analyzed(&model(&SOIL_NAMED, Some("colgada"), lo, hi));
        p["reliability"]["results"][0]["fos"]["mean"]
            .as_f64()
            .unwrap()
    };
    let (low, high) = (mean(-1.0, 0.0), mean(0.0, 1.0));
    assert!(low > high, "μ_F con la napa baja {low} y alta {high}");
}

// -------------------------------------------------------------------------------------------------- reproducibility

/// FNV-1a of the JSON text.
fn digest(text: &str) -> u64 {
    let mut hash = 0xcbf2_9ce4_8422_2325_u64;
    for b in text.bytes() {
        hash ^= u64::from(b);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    hash
}

#[test]
fn the_draws_are_reproducible_with_a_seed_with_and_without_parallel() {
    // As `m2_run`: each configuration twice in this binary (and under 1 and 3 threads with `--features parallel`), and
    // the digest printed so that the gate compares the lines `ag_m2_f109 digest` of the two builds.
    let configs = [
        ("colgada", model(&SOIL_NAMED, Some("colgada"), -1.5, 1.0)),
        ("por_defecto", model(&SOIL_NAMED, None, -1.5, 1.0)),
    ];
    for (name, doc) in configs {
        let (_, first) = analyzed(&doc);
        let (_, second) = analyzed(&doc);
        let (a, b) = (first.to_string(), second.to_string());
        assert_eq!(a, b, "{name}: dos corridas");
        eprintln!("ag_m2_f109 digest {name}: {:016x}", digest(&a));
        #[cfg(feature = "parallel")]
        for threads in [1, 3] {
            let pool = rayon::ThreadPoolBuilder::new()
                .num_threads(threads)
                .build()
                .expect("pool");
            let (_, again) = pool.install(|| analyzed(&doc));
            assert_eq!(a, again.to_string(), "{name}: {threads} hilos");
        }
    }
    // Another seed is another draw.
    let mut other = model(&SOIL_NAMED, Some("colgada"), -1.5, 1.0);
    other["analysis"]["probabilistic"]["reliability"]["seed"] = json!(12);
    let (_, p) = analyzed(&other);
    let (_, q) = analyzed(&model(&SOIL_NAMED, Some("colgada"), -1.5, 1.0));
    assert_ne!(samples(&p), samples(&q));
}

// ------------------------------------------------------------------------------------------------------- v0.9 identity

#[test]
fn without_the_field_the_output_is_the_one_of_v0_9_bit_for_bit() {
    // A document with no field of v0.10 (the shift of the default line) is the same in "0.9" and in "0.10", and it does
    // not matter that a named line is declared and nobody uses it and nobody moves it.
    let mut v09 = model(
        &Lines {
            soil: None,
            rock: None,
            alias: false,
        },
        None,
        -1.5,
        1.0,
    );
    v09["water"].as_object_mut().unwrap().remove("piezometrics");
    v09["version"] = json!("0.9");
    let mut v10 = v09.clone();
    v10["version"] = json!("0.10");
    let a = analyze_json(&v09.to_string()).unwrap();
    let b = analyze_json(&v10.to_string()).unwrap();
    assert_eq!(
        a.replace("\"0.9\"", "\"V\""),
        b.replace("\"0.10\"", "\"V\"")
    );
    // The shift that the 0.9 engine applies, reproduced on the document: the default line plus the draw.
    assert_is_the_moved_line(&v10, None, "identidad con v0.9");
}

// ------------------------------------------------------------------------------------------------------- invalid targets

fn expect_message(doc: &Value, message: &str) {
    match analyze_json(&doc.to_string()) {
        Ok(_) => panic!("el documento debía rechazarse: {doc}"),
        Err(e) => assert_eq!(e, format!("InvalidModel: {message}"), "{doc}"),
    }
}

fn with_target(target: Value) -> Value {
    let mut doc = model(&SOIL_NAMED, Some("colgada"), -1.0, 1.0);
    doc["analysis"]["probabilistic"]["variables"][0] =
        json!({"id": "v", "target": target, "dist": "uniform", "min": -1.0, "max": 1.0});
    doc
}

#[test]
fn hu_bbar_and_the_grids_are_not_random_variables() {
    for (param, cause) in [
        (
            "hu",
            "Hu es un dato de la fuente de presión del material y no una variable aleatoria",
        ),
        (
            "bbar",
            "B̄ es un dato del material y no una variable aleatoria",
        ),
        (
            "bbar_fill",
            "bbar_fill es una opción del material y no una variable aleatoria",
        ),
        (
            "pore_grid",
            "las grillas de presión de poros son datos y no variables aleatorias",
        ),
        (
            "piezometric",
            "la fuente de presión de un material es una elección y no una variable aleatoria (para desplazar una línea usa target.water)",
        ),
    ] {
        let doc = with_target(json!({"material": "soil", "param": param}));
        match analyze_json(&doc.to_string()) {
            Ok(_) => panic!("{param} no puede ser una variable"),
            Err(e) => {
                let prefix = format!(
                    "InvalidModel: el parámetro '{param}' de la variable 'v' no admite variables aleatorias en la versión 0.10: {cause}"
                );
                assert!(e.starts_with(&prefix), "{param}: {e}");
            }
        }
    }
    for water in ["hu", "bbar", "pore_grid", "pore_grids"] {
        expect_message(
            &with_target(json!({"water": water})),
            &format!(
                "la variable 'v': el target water solo admite \"piezometric_shift\" ('{water}' no es una variable aleatoria: hu, B̄ y las grillas son datos)"
            ),
        );
    }
}

/// O-4.2 (review L): `target.water: "bbar_fill"` is rejected with its cause, the one of `param: "bbar_fill"`, and not bare.
#[test]
fn bbar_fill_as_a_water_target_is_rejected_with_its_cause() {
    expect_message(
        &with_target(json!({"water": "bbar_fill"})),
        "la variable 'v': el target water solo admite \"piezometric_shift\" (bbar_fill es una opción del material y no una variable aleatoria)",
    );
}

/// K1-02: the message of a parameter that is not a random variable names the version of the document, not always 0.9.
#[test]
fn a_parameter_out_of_scope_names_the_version_of_the_document() {
    let allowed = "unit_weight, cohesion, friction_angle, ru, undrained_strength, strength_gradient, ucs, gsi, mi, disturbance";
    let message = |version: &str| {
        format!(
            "el parámetro 'phi_r' de la variable 'v' no admite variables aleatorias en la versión {version} (admite: {allowed})"
        )
    };
    let target = json!({"material": "soil", "param": "phi_r"});
    // A document of 0.10 says 0.10.
    expect_message(&with_target(target.clone()), &message("0.10"));
    // A document of 0.9 (no field of 0.10) keeps saying 0.9, as the frozen table of M2 does.
    let mut v09 = with_target(target);
    v09["water"].as_object_mut().unwrap().remove("piezometrics");
    v09["materials"][0]
        .as_object_mut()
        .unwrap()
        .remove("piezometric");
    v09["version"] = json!("0.9");
    expect_message(&v09, &message("0.9"));
}

#[test]
fn a_grid_as_a_key_of_the_target_names_the_field() {
    for key in ["pore_grid", "hu", "bbar"] {
        let doc = with_target(json!({key: "g"}));
        match analyze_json(&doc.to_string()) {
            Ok(_) => panic!("{key} no puede ser un target"),
            Err(e) => assert!(
                e.starts_with("InvalidModel: ") && e.contains(&format!("`{key}`")),
                "{key}: {e}"
            ),
        }
    }
}

#[test]
fn a_line_that_does_not_exist_or_dry_cannot_be_shifted() {
    expect_message(
        &with_target(json!({"water": "piezometric_shift", "piezometric": "nube"})),
        "la variable 'v': la piezométrica 'nube' no existe en water.piezometrics",
    );
    expect_message(
        &with_target(json!({"water": "piezometric_shift", "piezometric": "dry"})),
        "la variable 'v': piezometric \"dry\" no es una línea (es «sin presión»): no hay nada que desplazar",
    );
    // A model without `water.piezometrics` names no line.
    let mut doc = with_target(json!({"water": "piezometric_shift", "piezometric": "colgada"}));
    doc["water"].as_object_mut().unwrap().remove("piezometrics");
    doc["materials"][0]
        .as_object_mut()
        .unwrap()
        .remove("piezometric");
    expect_message(
        &doc,
        "la variable 'v': la piezométrica 'colgada' no existe en water.piezometrics",
    );
    // The shift of the default line still needs a default line.
    let mut doc = with_target(json!({"water": "piezometric_shift"}));
    doc["water"]
        .as_object_mut()
        .unwrap()
        .remove("piezometric_line");
    expect_message(
        &doc,
        "la variable 'v': water.piezometric_shift requiere water.piezometric_line",
    );
}
