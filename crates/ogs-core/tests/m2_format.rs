//! M2-0 (contract `briefs/09_CONTRATOS_M2.md` with the amendment E19a): the format v0.9, its version gate, the strict
//! reading of the new objects and the neutrality of the new version.
//!
//! - F9.1: `analysis.probabilistic` needs `"version": "0.9"` (E-01); a `null` counts as absent; the list of versions and
//!   the earlier gates open to 0.9;
//! - E19a.10: every new object is read from a JSON object only (`[]` and a positional array are rejected), with no
//!   unknown field;
//! - F9.1 and F9.9: a document without the block gives the same output in every version, `"0.9"` included, and the
//!   report has no `probabilistic` key;
//! - the types round-trip without loss (`skip_serializing_if` leaves out what is absent).
//!
//! The text of E-02 to E-22 is in `m2_validation.rs`; the rows of acceptance, in `m2_rows.rs`.

use ogs_core::model::{
    AnalysisSettings, Model, ProbDist, ProbMode, ProbTarget, ProbVariable, ProbabilisticSpec,
    ReliabilityMethod, ReliabilitySpec, SensitivitySpec,
};
use ogs_core::{OgsError, analyze, analyze_json};
use serde_json::{Value, json};

/// The five names of the methods, as written in the JSON.
const FIVE: [&str; 5] = [
    "bishop",
    "spencer",
    "morgenstern_price",
    "janbu_simplified",
    "janbu_corrected",
];

/// Critical circle of V047a (ACADS 1(a)).
const ACADS_CIRCLE: (f64, f64, f64) = (29.54334963719809, 53.63784815923435, 28.641487934160704);

/// ACADS 1(a) (V047a) on its critical circle, version 0.8, the five methods.
fn acads() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [{"id": "soil", "name": "Soil", "model": "mohr_coulomb",
                       "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6}],
        "regions": [{"material": "soil", "polygon": [[20,20],[20,25],[30,25],[50,35],[70,35],[70,20]]}],
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": FIVE, "slices": 50,
                     "surface": {"type": "circle", "xc": ACADS_CIRCLE.0, "yc": ACADS_CIRCLE.1, "r": ACADS_CIRCLE.2}}
    })
}

/// ACADS 1(a) with a piezometric line and seismic coefficients, on a circle near its critical one.
fn wet() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.8", "units": "SI",
        "materials": [{"id": "soil", "name": "Soil", "model": "mohr_coulomb",
                       "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6}],
        "regions": [{"material": "soil", "polygon": [[20,20],[20,25],[30,25],[50,35],[70,35],[70,20]]}],
        "water": {"unit_weight": 9.81, "piezometric_line": [[20,23],[30,23.5],[50,29],[70,30]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": FIVE, "slices": 50, "seismic": {"kh": 0.05, "kv": 0.02},
                     "surface": {"type": "circle", "xc": 29.35, "yc": 54.35, "r": 29.35}}
    })
}

/// A valid probabilistic block (Taylor on the cohesion).
fn block() -> Value {
    json!({
        "variables": [{"id": "c", "target": {"material": "soil", "param": "cohesion"},
                       "dist": "normal", "sd": 1.0, "source": "ensayos CD"}],
        "reliability": {"method": "taylor"}
    })
}

/// An edit of a document.
type Mutation = fn(&mut Value);

/// `doc` with the version and the block.
fn with_block(mut doc: Value, version: &str, block: Value) -> Value {
    doc["version"] = json!(version);
    doc["analysis"]["probabilistic"] = block;
    doc
}

/// The error text of a rejected document.
fn reject(doc: &Value) -> String {
    match analyze_json(&doc.to_string()) {
        Ok(_) => panic!("the document must be rejected, but it was analyzed: {doc}"),
        Err(e) => e,
    }
}

/// The document is rejected with exactly `InvalidModel: <message>`.
fn expect_message(doc: &Value, message: &str) {
    assert_eq!(reject(doc), format!("InvalidModel: {message}"), "{doc}");
}

/// The document is rejected by serde (`InvalidModel: el documento no coincide con el esquema: …`) mentioning `needle`.
fn expect_schema_error(doc: &Value, needle: &str) {
    let msg = reject(doc);
    assert!(
        msg.starts_with("InvalidModel: el documento no coincide con el esquema")
            && msg.contains(needle),
        "{msg}\n{doc}"
    );
}

// -------------------------------------------------------------------------------------------------- F9.1 versions

#[test]
fn f9_1_unknown_version_lists_the_ten() {
    let mut doc = acads();
    doc["version"] = json!("0.11");
    expect_message(
        &doc,
        "version debe ser \"0.1\", \"0.2\", \"0.3\", \"0.4\", \"0.5\", \"0.6\", \"0.7\", \"0.8\", \"0.9\" o \"0.10\", no \"0.11\"",
    );
}

/// ACADS 1(a) with Bishop only: no field of v0.3 or later, so that only the gate of v0.9 can ask for a version.
fn acads_bishop() -> Value {
    let mut doc = acads();
    doc["analysis"]["methods"] = json!(["bishop"]);
    doc
}

#[test]
fn f9_1_the_block_needs_version_0_9() {
    for version in ["0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8"] {
        let doc = with_block(acads_bishop(), version, block());
        expect_message(&doc, "analysis.probabilistic requiere version \"0.9\"");
    }
    // An invalid block under an old version still gets the gate first, not its own error.
    let doc = with_block(
        acads_bishop(),
        "0.8",
        json!({"variables": [], "reliability": {"method": "taylor"}}),
    );
    expect_message(&doc, "analysis.probabilistic requiere version \"0.9\"");
    // The gate comes after the earlier ones, in the order of the versions: a v0.3 field in a "0.1" document asks for
    // "0.3" first.
    let doc = with_block(acads(), "0.1", block());
    expect_message(
        &doc,
        "analysis.methods = \"morgenstern_price\" requiere version \"0.3\"",
    );
    // `null` counts as absent, in any version, and the document is analyzed as if it had no block.
    for version in ["0.1", "0.8", "0.9"] {
        let mut doc = acads_bishop();
        doc["version"] = json!(version);
        doc["analysis"]["probabilistic"] = Value::Null;
        assert!(analyze_json(&doc.to_string()).is_ok(), "{version}");
    }
}

#[test]
fn f9_1_the_earlier_gates_admit_0_9() {
    // One field of each earlier version, declared "0.9": none of them may ask for its own version.
    let cases: [(&str, Value); 6] = [
        (
            "loads (0.2)",
            json!({"loads": [{"type": "udl", "x1": 20.0, "x2": 30.0, "q": 10.0}]}),
        ),
        (
            "undrained (0.3)",
            json!({"materials": [{"id": "soil", "name": "Soil", "model": "undrained",
                                                   "unit_weight": 20.0, "undrained_strength": 50.0}]}),
        ),
        (
            "tension_crack (0.5)",
            json!({"analysis": {"methods": ["bishop"], "slices": 50,
                    "tension_crack": {"depth": 1.0, "water_fill": 0.0},
                    "surface": {"type": "circle", "xc": ACADS_CIRCLE.0, "yc": ACADS_CIRCLE.1, "r": ACADS_CIRCLE.2}}}),
        ),
        (
            "hoek_brown (0.6)",
            json!({"materials": [{"id": "soil", "name": "Roca", "model": "hoek_brown",
                    "unit_weight": 26.0, "ucs": 60.0, "gsi": 50.0, "mi": 10.0, "disturbance": 0.0}]}),
        ),
        (
            "global (0.7)",
            json!({"analysis": {"methods": ["bishop"], "slices": 30,
                    "search": {"n_entry": 3, "n_exit": 3, "n_radius": 3,
                               "non_circular": {"global": {"generated": 50, "seed": 1}}}}}),
        ),
        (
            "strength_state (0.8)",
            json!({"analysis": {"methods": ["bishop"], "slices": 50, "strength_state": "peak",
                    "surface": {"type": "circle", "xc": ACADS_CIRCLE.0, "yc": ACADS_CIRCLE.1, "r": ACADS_CIRCLE.2}}}),
        ),
    ];
    for (what, patch) in cases {
        let mut doc = acads();
        doc["version"] = json!("0.9");
        for (k, v) in patch.as_object().unwrap() {
            doc[k] = v.clone();
        }
        let model: Model = serde_json::from_value(doc.clone()).unwrap();
        // It may fail for another reason (a search that finds nothing), never for the version.
        if let Err(OgsError::InvalidModel(msg)) = analyze(&model) {
            assert!(!msg.contains("requiere version"), "{what}: {msg}");
        }
    }
}

// ------------------------------------------------------------------------------------- E19a.10 strict, map-only

#[test]
fn e19a_10_every_new_object_takes_only_a_map() {
    let mutations: [(&str, Mutation); 9] = [
        ("probabilistic: []", |d| {
            d["analysis"]["probabilistic"] = json!([])
        }),
        ("probabilistic: positional", |d| {
            d["analysis"]["probabilistic"] = json!([[], [], null, null]);
        }),
        ("variable: []", |d| {
            d["analysis"]["probabilistic"]["variables"][0] = json!([])
        }),
        ("variable: positional", |d| {
            d["analysis"]["probabilistic"]["variables"][0] = json!(["c", {"material": "soil", "param": "cohesion"}, "normal", 1.0, null, null, null]);
        }),
        ("target: []", |d| {
            d["analysis"]["probabilistic"]["variables"][0]["target"] = json!([])
        }),
        ("target: positional", |d| {
            d["analysis"]["probabilistic"]["variables"][0]["target"] =
                json!(["soil", "cohesion", null, null]);
        }),
        ("reliability: []", |d| {
            d["analysis"]["probabilistic"]["reliability"] = json!([])
        }),
        ("reliability: positional", |d| {
            d["analysis"]["probabilistic"]["reliability"] =
                json!(["monte_carlo", 100, 0, null, null]);
        }),
        ("sensitivity: []", |d| {
            d["analysis"]["probabilistic"]["sensitivity"] = json!([])
        }),
    ];
    for (what, mutate) in mutations {
        let mut doc = with_block(acads(), "0.9", block());
        mutate(&mut doc);
        let msg = reject(&doc);
        assert!(
            msg.starts_with("InvalidModel: el documento no coincide con el esquema"),
            "{what}: {msg}"
        );
        assert!(msg.contains("un objeto"), "{what}: {msg}");
    }
    // The correlations: a pair given as a positional array, and as an empty array.
    for pair in [json!([]), json!(["c", "phi", 0.5])] {
        let mut doc = with_block(acads(), "0.9", block());
        doc["analysis"]["probabilistic"]["correlations"] = json!([pair]);
        expect_schema_error(&doc, "un objeto de analysis.probabilistic.correlations");
    }
    // The tests above must not pass because the base is already invalid: the base itself is accepted by serde.
    let doc = with_block(acads(), "0.9", block());
    let _: Model = serde_json::from_value(doc).unwrap();
}

#[test]
fn e19a_10_an_unknown_field_is_an_error_in_every_object() {
    let mutations: [(&str, Mutation); 6] = [
        ("probabilistic", |d| {
            d["analysis"]["probabilistic"]["samples"] = json!(5)
        }),
        ("variable", |d| {
            d["analysis"]["probabilistic"]["variables"][0]["mean"] = json!(3.0)
        }),
        ("target", |d| {
            d["analysis"]["probabilistic"]["variables"][0]["target"]["field"] = json!("x")
        }),
        ("reliability", |d| {
            d["analysis"]["probabilistic"]["reliability"]["workers"] = json!(4)
        }),
        ("sensitivity", |d| {
            d["analysis"]["probabilistic"]["sensitivity"] = json!({"step": 1})
        }),
        ("correlation", |d| {
            d["analysis"]["probabilistic"]["correlations"] =
                json!([{"a": "c", "b": "c", "rho": 0.1, "x": 1}]);
        }),
    ];
    for (what, mutate) in mutations {
        let mut doc = with_block(acads(), "0.9", block());
        mutate(&mut doc);
        let msg = reject(&doc);
        assert!(
            msg.starts_with("InvalidModel: el documento no coincide con el esquema")
                && msg.contains("unknown field"),
            "{what}: {msg}"
        );
    }
}

#[test]
fn e19a_10_the_enumerations_and_required_fields_are_serde_errors() {
    let mutations: [(&str, Mutation, &str); 6] = [
        (
            "dist beta",
            |d| d["analysis"]["probabilistic"]["variables"][0]["dist"] = json!("beta"),
            "unknown variant",
        ),
        (
            "method sobol",
            |d| d["analysis"]["probabilistic"]["reliability"]["method"] = json!("sobol"),
            "unknown variant",
        ),
        (
            "mode",
            |d| d["analysis"]["probabilistic"]["reliability"]["mode"] = json!("per_sample"),
            "unknown variant",
        ),
        (
            "no variables",
            |d| {
                d["analysis"]["probabilistic"]
                    .as_object_mut()
                    .unwrap()
                    .remove("variables");
            },
            "missing field `variables`",
        ),
        (
            "no id",
            |d| {
                d["analysis"]["probabilistic"]["variables"][0]
                    .as_object_mut()
                    .unwrap()
                    .remove("id");
            },
            "missing field `id`",
        ),
        (
            "negative samples",
            |d| d["analysis"]["probabilistic"]["reliability"]["samples"] = json!(-5),
            "invalid value",
        ),
    ];
    for (what, mutate, needle) in mutations {
        let mut doc = with_block(acads(), "0.9", block());
        mutate(&mut doc);
        let msg = reject(&doc);
        assert!(
            msg.starts_with("InvalidModel: el documento no coincide con el esquema")
                && msg.contains(needle),
            "{what}: {msg}"
        );
    }
}

// ------------------------------------------------------------------------------------------------- round trip

#[test]
fn f9_1_the_types_round_trip_without_loss() {
    let full = json!({
        "variables": [
            {"id": "c", "target": {"material": "soil", "param": "cohesion"}, "dist": "normal", "sd": 1.5,
             "min": 0.0, "max": 20.0, "source": "ensayos CD, informe X"},
            {"id": "napa", "target": {"water": "piezometric_shift"}, "dist": "uniform", "min": -1.5, "max": 1.0},
            {"id": "kh", "target": {"seismic": "kh"}, "dist": "triangular", "min": 0.0, "max": 0.15}
        ],
        "correlations": [{"a": "c", "b": "napa", "rho": -0.5}],
        "reliability": {"method": "monte_carlo", "samples": 5000, "seed": 7, "mode": "fixed_surface", "store_samples": true},
        "sensitivity": {"points": 11, "span_sd": 2.0}
    });
    let spec: ProbabilisticSpec = serde_json::from_value(full.clone()).unwrap();
    assert_eq!(serde_json::to_value(&spec).unwrap(), full);
    assert_eq!(spec.variables[1].dist, ProbDist::Uniform);
    assert_eq!(spec.variables[1].sd, None);
    let rel = spec.reliability.as_ref().unwrap();
    assert_eq!(rel.method, ReliabilityMethod::MonteCarlo);
    assert_eq!(
        (rel.samples(), rel.seed(), rel.mode(), rel.store_samples()),
        (5000, 7, ProbMode::FixedSurface, true)
    );

    // The defaults of the accessors, with everything absent: 1000 samples, seed 0, fixed surface, no samples kept.
    let min: ReliabilitySpec =
        serde_json::from_value(json!({"method": "latin_hypercube"})).unwrap();
    assert_eq!(
        (min.samples(), min.seed(), min.mode(), min.store_samples()),
        (1000, 0, ProbMode::FixedSurface, false)
    );
    assert_eq!(
        serde_json::to_value(&min).unwrap(),
        json!({"method": "latin_hypercube"})
    );
    // `{}` activates the sensitivity with 11 points and ±2 sd; it round-trips as `{}`.
    let sens: SensitivitySpec = serde_json::from_value(json!({})).unwrap();
    assert_eq!((sens.points(), sens.span_sd()), (11, 2.0));
    assert_eq!(serde_json::to_value(&sens).unwrap(), json!({}));
    assert_eq!(SensitivitySpec::default(), sens);
    // A null counts as absent (serde `Option`): the optional fields come back as `None` and are not written.
    let var: ProbVariable = serde_json::from_value(json!({
        "id": "c", "target": {"material": "soil", "param": "cohesion", "water": null}, "dist": "normal",
        "sd": 1.0, "min": null, "max": null, "source": null})).unwrap();
    assert_eq!(var.min, None);
    assert_eq!(
        var.target,
        ProbTarget {
            material: Some("soil".into()),
            param: Some("cohesion".into()),
            water: None,
            seismic: None,
            piezometric: None,
        }
    );
    assert_eq!(
        serde_json::to_value(&var).unwrap(),
        json!({"id": "c", "target": {"material": "soil", "param": "cohesion"}, "dist": "normal", "sd": 1.0})
    );

    // Inside a model: the whole document round-trips, with the block and without it.
    let doc = with_block(acads(), "0.9", full);
    let model: Model = serde_json::from_value(doc.clone()).unwrap();
    assert_eq!(
        serde_json::to_value(&model).unwrap()["analysis"]["probabilistic"],
        doc["analysis"]["probabilistic"]
    );
    let plain: Model = serde_json::from_value(acads()).unwrap();
    assert!(plain.analysis.probabilistic.is_none());
    assert!(
        serde_json::to_value(&plain).unwrap()["analysis"]
            .get("probabilistic")
            .is_none()
    );
    assert_eq!(AnalysisSettings::default().probabilistic, None);
}

// -------------------------------------------------------------------------------------------------- neutrality

/// The same output with `"version": "0.9"` and without the block, and no `probabilistic` key in the report (F9.1).
#[test]
fn f9_1_version_0_9_without_the_block_gives_the_same_output() {
    let root = env!("CARGO_MANIFEST_DIR");
    let example: Value = serde_json::from_str(
        &std::fs::read_to_string(format!("{root}/../../examples/acads1a.ogs.json")).unwrap(),
    )
    .unwrap();
    let v053: Value = serde_json::from_str(
        &std::fs::read_to_string(format!("{root}/../../verification/cases/V053.json")).unwrap(),
    )
    .unwrap();
    for (what, model) in [
        ("acads", acads()),
        ("wet", wet()),
        ("examples/acads1a", example),
        ("V053 (0.7, global)", v053["model"].clone()),
    ] {
        let mut as_09 = model.clone();
        as_09["version"] = json!("0.9");
        let (a, b) = (
            analyze_json(&model.to_string()).unwrap_or_else(|e| panic!("{what}: {e}")),
            analyze_json(&as_09.to_string()).unwrap_or_else(|e| panic!("{what}: {e}")),
        );
        assert!(a.contains("\"status\": \"converged\""), "{what}");
        assert_eq!(a, b, "{what}");
        assert!(!b.contains("probabilistic"), "{what}");
        // `null` is the same as absent: the output does not change either.
        let mut with_null = as_09.clone();
        with_null["analysis"]["probabilistic"] = Value::Null;
        assert_eq!(analyze_json(&with_null.to_string()).unwrap(), b, "{what}");
    }
}
