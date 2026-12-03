//! M2-0 (`briefs/09_CONTRATOS_M2.md`, E19a): the validation E-01 to E-22 of `analysis.probabilistic`, one test per text.
//!
//! The 43 cases of `docs/m2/contrato/c1/sondas/s10_errores.py` (and their `.out.txt`) are the oracle of the texts: each
//! one is a test here, with the same document and the same message. Then the additions of E19a (`strength_gradient`,
//! `ru` only in `mohr_coulomb`), the order of the checks and the values that `validate` returns.
//!
//! A text is checked through `analyze_json`, so the test also proves that the check is reached in the real path
//! (version gate, serde, deterministic validation, then E-02…). The cases that must be accepted call `prob::validate`.

use ogs_core::analyze_json;
use ogs_core::model::Model;
use ogs_core::prob::{ProbParam, validate};
use serde_json::{Value, json};

/// A slope with three materials (`m` Mohr-Coulomb, `u` undrained, `r` Hoek-Brown with GSI = 3), a piezometric line, `kh`
/// and a fixed circle: the model of `sondas/common.py::synthetic_model` with the geometry of V101, version 0.9.
fn base() -> Value {
    json!({
        "format": "opengeoslide", "version": "0.9", "units": "SI",
        "materials": [
            {"id": "m", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 18.0, "cohesion": 20.0,
             "friction_angle": 30.0, "ru": 0.1},
            {"id": "u", "name": "Arcilla", "model": "undrained", "unit_weight": 17.0, "undrained_strength": 25.0},
            {"id": "r", "name": "Roca", "model": "hoek_brown", "unit_weight": 26.0, "ucs": 60.0, "gsi": 3.0,
             "mi": 10.0, "disturbance": 0.0}
        ],
        "regions": [{"material": "m", "polygon": [[0, 0], [0, 5], [5, 5], [15, 15], [20, 15], [20, 0]]}],
        "water": {"piezometric_line": [[0, 3], [20, 3]]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": 40, "seismic": {"kh": 0.05, "kv": 0.0},
                     "surface": {"type": "circle", "xc": 4.0531, "yc": 19.4212, "r": 14.4523}}
    })
}

/// The default variable `x`: normal, sd 4, on the cohesion of `m`. A key of `over` with `null` is removed.
fn var(over: Value) -> Value {
    let mut v = json!({"id": "x", "target": {"material": "m", "param": "cohesion"}, "dist": "normal", "sd": 4.0});
    for (k, val) in over.as_object().unwrap() {
        if val.is_null() {
            v.as_object_mut().unwrap().remove(k);
        } else {
            v[k] = val.clone();
        }
    }
    v
}

/// A variable `id` on `param` of the material `m`, normal with sd 4.
fn on(id: &str, param: &str) -> Value {
    var(json!({"id": id, "target": {"material": "m", "param": param}}))
}

/// `base()` with the block: `variables` and the reliability of Monte Carlo with 1000 samples.
fn doc(variables: Vec<Value>) -> Value {
    let mut d = base();
    d["analysis"]["probabilistic"] = json!({
        "variables": variables, "reliability": {"method": "monte_carlo", "samples": 1000}
    });
    d
}

/// `doc` with an edit of the block (`/analysis/probabilistic/<key>` = `value`, `null` removes it).
fn set(mut d: Value, key: &str, value: Value) -> Value {
    let block = d["analysis"]["probabilistic"].as_object_mut().unwrap();
    if value.is_null() {
        block.remove(key);
    } else {
        block.insert(key.to_string(), value);
    }
    d
}

/// The document with `edit` applied to the whole of it.
fn edit(mut d: Value, edit: impl FnOnce(&mut Value)) -> Value {
    edit(&mut d);
    d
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

/// The block of `doc` passes `prob::validate`: the variables, prepared.
fn accepted(doc: &Value) -> Vec<ogs_core::prob::sample::Variable> {
    let model: Model = serde_json::from_value(doc.clone()).expect("the document parses");
    validate(&model).unwrap_or_else(|e| panic!("{e}\n{doc}"))
}

/// The error of `prob::validate` of a document that passes the rest of the validation.
fn refused(doc: &Value) -> String {
    let model: Model = serde_json::from_value(doc.clone()).expect("the document parses");
    validate(&model).expect_err("must be refused").to_string()
}

/// One test per text: `rejects!(name, document, "message")`.
macro_rules! rejects {
    ($name:ident, $doc:expr, $msg:expr $(,)?) => {
        #[test]
        fn $name() {
            expect_message(&$doc, $msg);
        }
    };
}

// ------------------------------------------------------------------------------------------ E-01 to E-04

rejects!(
    e01_version_below_0_9,
    edit(doc(vec![var(json!({}))]), |d| d["version"] = json!("0.8")),
    "analysis.probabilistic requiere version \"0.9\"",
);
rejects!(
    e02_empty_variables,
    doc(vec![]),
    "analysis.probabilistic.variables está vacío",
);
rejects!(
    e03_neither_reliability_nor_sensitivity,
    set(doc(vec![var(json!({}))]), "reliability", Value::Null),
    "analysis.probabilistic requiere reliability, sensitivity o ambos",
);
/// E-04 (E19d.8): the id is neither empty nor has spaces at the start or at the end.
const E04: &str = "el id de la variable 0 está vacío o tiene espacios al inicio o al final";
rejects!(e04_empty_id, doc(vec![var(json!({"id": ""}))]), E04);
rejects!(e04c_blank_id, doc(vec![var(json!({"id": "   "}))]), E04);
rejects!(e04c_leading_space, doc(vec![var(json!({"id": " x"}))]), E04);
rejects!(
    e04c_trailing_space,
    doc(vec![var(json!({"id": "x "}))]),
    E04
);
rejects!(e04c_trailing_tab, doc(vec![var(json!({"id": "x\t"}))]), E04);
// The set of spaces is the one of `char::is_whitespace` (the Unicode `White_Space` property): U+0085 and U+00A0 are spaces,
// the byte-order mark U+FEFF is not.
rejects!(
    e04c_next_line,
    doc(vec![var(json!({"id": "\u{0085}x"}))]),
    E04
);
rejects!(
    e04c_no_break_space,
    doc(vec![var(json!({"id": "x\u{00A0}"}))]),
    E04
);
rejects!(
    e04c_the_id_in_the_second_variable_is_the_index_1,
    doc(vec![var(json!({})), on(" y", "friction_angle")]),
    "el id de la variable 1 está vacío o tiene espacios al inicio o al final"
);

#[test]
fn e04c_spaces_inside_the_id_and_other_characters_are_accepted() {
    for id in ["a b", "c'", "x\u{FEFF}", "\u{FEFF}x", "cohesión 1"] {
        let vars = accepted(&doc(vec![var(json!({ "id": id }))]));
        assert_eq!(vars[0].id, id);
    }
}
rejects!(
    e04b_repeated_id,
    doc(vec![var(json!({})), on("x", "friction_angle")]),
    "id de variable duplicado: 'x'",
);

// ------------------------------------------------------------------------------------------ E-05 to E-10

const E05: &str =
    "la variable 'x' debe tener exactamente un target: {material, param}, {water} o {seismic}";

rejects!(e05_empty_target, doc(vec![var(json!({"target": {}}))]), E05);
rejects!(
    e05b_material_without_param,
    doc(vec![var(json!({"target": {"material": "m"}}))]),
    E05,
);
rejects!(
    e05c_param_without_material,
    doc(vec![var(json!({"target": {"param": "cohesion"}}))]),
    E05,
);
rejects!(
    e05d_two_forms,
    doc(vec![var(
        json!({"target": {"material": "m", "param": "cohesion", "seismic": "kh"}})
    )]),
    E05,
);
rejects!(
    e06_the_material_does_not_exist,
    doc(vec![var(
        json!({"target": {"material": "zz", "param": "cohesion"}})
    )]),
    "la variable 'x' usa el material 'zz', que no existe",
);
rejects!(
    e07_a_parameter_out_of_scope,
    doc(vec![var(
        json!({"target": {"material": "m", "param": "phi_r"}})
    )]),
    "el parámetro 'phi_r' de la variable 'x' no admite variables aleatorias en la versión 0.9 (admite: unit_weight, cohesion, friction_angle, ru, undrained_strength, strength_gradient, ucs, gsi, mi, disturbance)",
);
rejects!(
    e08_a_parameter_the_model_does_not_have,
    doc(vec![var(
        json!({"target": {"material": "u", "param": "cohesion"}})
    )]),
    "la variable 'x': el material 'u' con model \"undrained\" no admite el parámetro 'cohesion'",
);
rejects!(
    e09_unknown_water_target,
    doc(vec![var(json!({"target": {"water": "level"}}))]),
    "la variable 'x': el target water solo admite \"piezometric_shift\"",
);
rejects!(
    e09s_unknown_seismic_target,
    doc(vec![var(json!({"target": {"seismic": "kv"}}))]),
    "la variable 'x': el target seismic solo admite \"kh\"",
);
rejects!(
    e09b_shift_without_a_piezometric_line,
    edit(
        doc(vec![var(json!({"target": {"water": "piezometric_shift"}}))]),
        |d| {
            d.as_object_mut().unwrap().remove("water");
        }
    ),
    "la variable 'x': water.piezometric_shift requiere water.piezometric_line",
);
rejects!(
    e10_two_variables_on_the_same_field,
    doc(vec![var(json!({"id": "a"})), var(json!({"id": "b"}))]),
    "las variables 'a' y 'b' apuntan al mismo campo",
);

// ----------------------------------------------------------------------------------------- E-11 to E-14

rejects!(
    e11_normal_without_sd,
    doc(vec![var(json!({"sd": null}))]),
    "la variable 'x' con dist \"normal\" requiere el campo 'sd'",
);
rejects!(
    e11u_uniform_without_max,
    doc(vec![var(
        json!({"dist": "uniform", "sd": null, "min": 10.0})
    )]),
    "la variable 'x' con dist \"uniform\" requiere el campo 'max'",
);
rejects!(
    e11s_triangular_with_sd,
    doc(vec![var(
        json!({"dist": "triangular", "min": 10.0, "max": 30.0})
    )]),
    "la variable 'x' con dist \"triangular\" no admite el campo 'sd'",
);
rejects!(
    e11b_sd_zero,
    doc(vec![var(json!({"sd": 0.0}))]),
    "la variable 'x': sd debe ser finita y > 0, no 0",
);
rejects!(
    e11b_sd_negative,
    doc(vec![var(json!({"sd": -2.5}))]),
    "la variable 'x': sd debe ser finita y > 0, no -2.5",
);
rejects!(
    e11c_min_above_max,
    doc(vec![var(json!({"min": 30.0, "max": 10.0}))]),
    "la variable 'x': min debe ser menor que max (30 y 10)",
);
rejects!(
    e11c_min_equal_to_max,
    doc(vec![var(json!({"min": 20.0, "max": 20.0}))]),
    "la variable 'x': min debe ser menor que max (20 y 20)",
);
rejects!(
    e12_lognormal_with_a_zero_mean,
    edit(
        doc(vec![var(
            json!({"dist": "lognormal", "target": {"material": "m", "param": "ru"}})
        )]),
        |d| d["materials"][0]["ru"] = json!(0.0),
    ),
    "la variable 'x' es lognormal: el valor del modelo (0) debe ser > 0",
);

// E-12b (E19c.6, R-N-05): a lognormal whose `sd/mean` overflows has no logarithm of finite parameters.
rejects!(
    e12b_lognormal_with_a_deviation_too_large_for_the_mean,
    edit(
        doc(vec![var(json!({
            "dist": "lognormal", "sd": 1e308, "target": {"material": "m", "param": "cohesion"}
        }))]),
        |d| d["materials"][0]["cohesion"] = json!(1e-10),
    ),
    &format!(
        "la variable 'x' es lognormal: la desviación (1{}) es demasiado grande para la media (0.0000000001)",
        "0".repeat(308)
    ),
);

/// The ratio is what counts, not the size of `sd`: `sd = 1e308` on a mean of 20 is a CV of 5e306, which has parameters (the
/// old code overflowed at 1.3e154 and sampled zeros); the pair of E-12b is the one that overflows `sd/mean`.
#[test]
fn e12b_accepts_a_cv_up_to_the_overflow_of_the_ratio() {
    for sd in [1e-8, 20.0, 1e12, 1e100, 1e155, 1e160, 1e300, 1e308] {
        let d = doc(vec![var(json!({"dist": "lognormal", "sd": sd}))]);
        let v = accepted(&d);
        assert!(
            v[0].mu_ln.is_finite() && v[0].sig_ln.is_finite() && v[0].sig_ln > 0.0,
            "sd {sd:e}"
        );
    }
    // the same CV but a mean that makes the ratio overflow is refused, and the message names the deviation and the mean
    let d = edit(
        doc(vec![var(json!({"dist": "lognormal", "sd": 1e300}))]),
        |d| d["materials"][0]["cohesion"] = json!(1e-20),
    );
    let msg = refused(&d);
    let msg = msg
        .strip_prefix("InvalidModel: ")
        .expect("the prefix of the engine");
    assert!(
        msg.starts_with("la variable 'x' es lognormal: la desviación (1")
            && msg.ends_with("es demasiado grande para la media (0.00000000000000000001)"),
        "{msg}"
    );
}
rejects!(
    e13_the_value_is_out_of_the_domain,
    edit(
        doc(vec![var(
            json!({"target": {"material": "m", "param": "friction_angle"}, "sd": 1.0})
        )]),
        |d| d["materials"][0]["friction_angle"] = json!(89.5),
    ),
    "la variable 'x': el valor del modelo (89.5) está fuera del dominio de friction_angle: [0, 89]",
);
rejects!(
    e13b_the_value_is_out_of_min_max,
    doc(vec![var(json!({"min": 25.0, "max": 40.0}))]),
    "la variable 'x': el valor del modelo (20) está fuera de [min, max] = [25, 40]",
);
rejects!(
    e13b_only_a_max,
    doc(vec![var(json!({"max": 15.0}))]),
    "la variable 'x': el valor del modelo (20) está fuera de [min, max] = [-∞, 15]",
);
rejects!(
    e14_the_truncation_leaves_no_probability,
    doc(vec![var(json!({"min": 20.0 - 1e-12, "max": 20.0 + 1e-12}))]),
    "la truncación de la variable 'x' deja una probabilidad nula (F(max) − F(min) < 1e-12)",
);

// ----------------------------------------------------------------------------------------- E-15 to E-16

fn two_variables() -> Vec<Value> {
    vec![var(json!({"id": "a"})), on("b", "friction_angle")]
}

fn with_pairs(variables: Vec<Value>, pairs: Value) -> Value {
    set(doc(variables), "correlations", pairs)
}

rejects!(
    e15_the_correlation_names_an_unknown_variable,
    with_pairs(two_variables(), json!([{"a": "a", "b": "zz", "rho": 0.5}])),
    "la correlación 0 nombra la variable 'zz', que no existe",
);
rejects!(
    e15b_a_variable_with_itself,
    with_pairs(two_variables(), json!([{"a": "a", "b": "a", "rho": 0.5}])),
    "la correlación 0 une la variable 'a' consigo misma",
);
rejects!(
    e15c_rho_is_one,
    with_pairs(two_variables(), json!([{"a": "a", "b": "b", "rho": 1.0}])),
    "la correlación 0 debe tener rho finito en (-1, 1), no 1",
);
rejects!(
    e15c_rho_is_minus_one,
    with_pairs(two_variables(), json!([{"a": "a", "b": "b", "rho": -1.0}])),
    "la correlación 0 debe tener rho finito en (-1, 1), no -1",
);
rejects!(
    e15d_a_pair_twice,
    with_pairs(
        two_variables(),
        json!([{"a": "a", "b": "b", "rho": 0.5}, {"a": "b", "b": "a", "rho": 0.5}]),
    ),
    "el par ('b', 'a') está repetido en analysis.probabilistic.correlations",
);
rejects!(
    e16_the_matrix_is_not_positive_definite,
    with_pairs(
        vec![
            var(json!({"id": "a"})),
            on("b", "friction_angle"),
            on("c", "unit_weight")
        ],
        json!([{"a": "a", "b": "b", "rho": 0.9}, {"a": "b", "b": "c", "rho": 0.9}, {"a": "a", "b": "c", "rho": -0.9}]),
    ),
    "la matriz de correlación no es definida positiva (pares: a~b = 0.9, b~c = 0.9, a~c = -0.9)",
);

// ----------------------------------------------------------------------------------------- E-17 to E-20

fn with_reliability(reliability: Value) -> Value {
    set(doc(vec![var(json!({}))]), "reliability", reliability)
}

rejects!(
    e17_search_per_sample_without_a_search,
    with_reliability(json!({"method": "monte_carlo", "mode": "search_per_sample"})),
    "analysis.probabilistic.reliability.mode \"search_per_sample\" requiere analysis.search",
);
rejects!(
    e17b_search_per_sample_with_taylor,
    with_reliability(json!({"method": "taylor", "mode": "search_per_sample"})),
    "analysis.probabilistic.reliability.mode \"search_per_sample\" no se admite con method \"taylor\"",
);
rejects!(
    e18_samples_with_taylor,
    with_reliability(json!({"method": "taylor", "samples": 1000})),
    "analysis.probabilistic.reliability.samples no se admite con method \"taylor\"",
);
rejects!(
    e18_seed_with_taylor,
    with_reliability(json!({"method": "taylor", "seed": 3})),
    "analysis.probabilistic.reliability.seed no se admite con method \"taylor\"",
);
rejects!(
    e18_store_samples_with_taylor_even_when_false,
    with_reliability(json!({"method": "taylor", "store_samples": false})),
    "analysis.probabilistic.reliability.store_samples no se admite con method \"taylor\"",
);
rejects!(
    e18b_too_few_samples,
    with_reliability(json!({"method": "monte_carlo", "samples": 5})),
    "analysis.probabilistic.reliability.samples debe estar en [10, 100000], no 5",
);
rejects!(
    e18b_too_many_samples,
    with_reliability(json!({"method": "latin_hypercube", "samples": 100001})),
    "analysis.probabilistic.reliability.samples debe estar en [10, 100000], no 100001",
);
rejects!(
    e19_seed_beyond_2_pow_53,
    with_reliability(json!({"method": "monte_carlo", "seed": 9007199254740992u64})),
    "analysis.probabilistic.reliability.seed debe estar en [0, 9007199254740991], no 9007199254740992",
);
rejects!(
    e20_even_points,
    set(
        doc(vec![var(json!({}))]),
        "sensitivity",
        json!({"points": 10})
    ),
    "analysis.probabilistic.sensitivity.points debe ser impar y estar en [3, 101], no 10",
);
rejects!(
    e20_points_out_of_range,
    set(
        doc(vec![var(json!({}))]),
        "sensitivity",
        json!({"points": 103})
    ),
    "analysis.probabilistic.sensitivity.points debe ser impar y estar en [3, 101], no 103",
);
rejects!(
    e20b_span_beyond_5,
    set(
        doc(vec![var(json!({}))]),
        "sensitivity",
        json!({"span_sd": 6.0})
    ),
    "analysis.probabilistic.sensitivity.span_sd debe ser finito y estar en (0, 5], no 6",
);
rejects!(
    e20b_span_zero,
    set(
        doc(vec![var(json!({}))]),
        "sensitivity",
        json!({"span_sd": 0.0})
    ),
    "analysis.probabilistic.sensitivity.span_sd debe ser finito y estar en (0, 5], no 0",
);

// ------------------------------------------------------------------------------------------------ E-22

/// Nine variables on nine different fields, chained by eight correlations of 0.1: the most that the minimum of E-18b
/// (10 samples) lets E-22 reach.
fn nine_chained_variables(samples: usize) -> Value {
    let targets = [
        json!({"material": "m", "param": "unit_weight"}),
        json!({"material": "m", "param": "cohesion"}),
        json!({"material": "m", "param": "friction_angle"}),
        json!({"material": "m", "param": "ru"}),
        json!({"material": "u", "param": "undrained_strength"}),
        json!({"material": "r", "param": "ucs"}),
        json!({"material": "r", "param": "mi"}),
        json!({"water": "piezometric_shift"}),
        json!({"seismic": "kh"}),
    ];
    let variables: Vec<Value> = targets
        .iter()
        .enumerate()
        .map(|(i, t)| var(json!({"id": format!("v{i}"), "target": t, "sd": 0.01})))
        .collect();
    let pairs: Vec<Value> = (0..8)
        .map(|i| json!({"a": format!("v{i}"), "b": format!("v{}", i + 1), "rho": 0.1}))
        .collect();
    set(
        with_pairs(variables, json!(pairs)),
        "reliability",
        json!({"method": "latin_hypercube", "samples": samples}),
    )
}

rejects!(
    e22_latin_hypercube_with_correlations_and_too_few_samples,
    nine_chained_variables(10),
    "latin_hypercube con correlaciones necesita más muestras que variables correlacionadas (9 variables, samples = 10)",
);

#[test]
fn e22_one_more_sample_is_enough_and_monte_carlo_is_not_concerned() {
    accepted(&nine_chained_variables(11));
    let mut mc = nine_chained_variables(10);
    mc["analysis"]["probabilistic"]["reliability"]["method"] = json!("monte_carlo");
    accepted(&mc);
    // The two correlated variables of the probe of s10: 10 > 2 + 1.
    let two = set(
        with_pairs(two_variables(), json!([{"a": "a", "b": "b", "rho": 0.5}])),
        "reliability",
        json!({"method": "latin_hypercube", "samples": 10}),
    );
    accepted(&two);
}

// -------------------------------------------------------------------------- what is accepted (the probes of s10)

#[test]
fn e13c_gsi_3_is_inside_the_domain_0_100() {
    // E19a.2: the domain of `gsi` is [0, 100] (`strength.rs:636`), not [5, 100]: a valid model with GSI = 3 works.
    let vars = accepted(&doc(vec![var(
        json!({"target": {"material": "r", "param": "gsi"}, "sd": 5.0}),
    )]));
    assert_eq!((vars[0].param, vars[0].value), (ProbParam::Gsi, 3.0));
    assert_eq!((vars[0].a, vars[0].b), (0.0, 100.0));
}

#[test]
fn r1_under_residual_cohesion_points_at_the_residual_pair() {
    // E19a.2: with `strength_state: "residual"`, `cohesion` and `friction_angle` are the pair the analysis uses.
    let residual = edit(
        doc(vec![
            var(json!({"min": 1.0, "max": 30.0})),
            on("phi", "friction_angle"),
        ]),
        |d| {
            d["analysis"]["strength_state"] = json!("residual");
            d["materials"][0]["residual"] = json!({"cohesion": 2.0, "friction_angle": 20.0});
        },
    );
    let vars = accepted(&residual);
    assert_eq!(vars[0].value, 2.0);
    assert_eq!(vars[1].value, 20.0);
    // The peak value (20) would have been refused by [min, max] = [25, 40]: the residual one (2) is what is compared.
    let too_high = edit(residual, |d| {
        d["analysis"]["probabilistic"]["variables"][0]["min"] = json!(5.0);
    });
    assert_eq!(
        refused(&too_high),
        "InvalidModel: la variable 'x': el valor del modelo (2) está fuera de [min, max] = [5, 30]"
    );
    // Without a `residual` pair, or with `peak`, the peak value is the mean.
    let peak = edit(doc(vec![var(json!({}))]), |d| {
        d["analysis"]["strength_state"] = json!("peak");
    });
    assert_eq!(accepted(&peak)[0].value, 20.0);
}

#[test]
fn the_value_of_the_model_is_the_mean_in_every_target() {
    let vars = accepted(&doc(vec![
        on("g", "unit_weight"),
        on("c", "cohesion"),
        on("phi", "friction_angle"),
        on("ru", "ru"),
        var(
            json!({"id": "napa", "target": {"water": "piezometric_shift"}, "dist": "uniform", "sd": null,
                   "min": -1.5, "max": 1.0}),
        ),
        var(
            json!({"id": "kh", "target": {"seismic": "kh"}, "dist": "triangular", "sd": null,
                   "min": 0.0, "max": 0.15}),
        ),
    ]));
    let values: Vec<(&str, f64)> = vars.iter().map(|v| (v.id.as_str(), v.value)).collect();
    assert_eq!(
        values,
        [
            ("g", 18.0),
            ("c", 20.0),
            ("phi", 30.0),
            ("ru", 0.1),
            ("napa", 0.0),
            ("kh", 0.05)
        ]
    );
    // `ru` that the material does not declare is 0 (the default of the format) and `kh` without `seismic` is 0.
    let bare = edit(
        doc(vec![
            on("ru", "ru"),
            var(
                json!({"id": "kh", "target": {"seismic": "kh"}, "dist": "triangular", "sd": null,
                       "min": 0.0, "max": 0.15}),
            ),
        ]),
        |d| {
            d["materials"][0].as_object_mut().unwrap().remove("ru");
            d["analysis"].as_object_mut().unwrap().remove("seismic");
        },
    );
    let vars = accepted(&bare);
    assert_eq!((vars[0].value, vars[1].value), (0.0, 0.0));
}

#[test]
fn the_effective_limits_are_the_intersection_with_the_domain() {
    // `unit_weight` (0, ∞) opens at the next float; `ru` [0, 1) closes below 1; `friction_angle` is [0, 89].
    let vars = accepted(&doc(vec![
        on("g", "unit_weight"),
        on("phi", "friction_angle"),
        var(json!({"id": "ru", "target": {"material": "m", "param": "ru"}, "sd": 0.02})),
        var(json!({"id": "c", "min": 10.0, "max": 25.0})),
    ]));
    assert_eq!((vars[0].a, vars[0].b), (f64::from_bits(1), f64::INFINITY));
    assert_eq!((vars[1].a, vars[1].b), (0.0, 89.0));
    assert_eq!(
        (vars[2].a, vars[2].b),
        (0.0, f64::from_bits(1.0_f64.to_bits() - 1))
    );
    assert_eq!((vars[3].a, vars[3].b), (10.0, 25.0));
    // A normal cohesion 20 ± 4 cut at [10, 25] leaves Φ(1.25) − Φ(−2.5) = 0.894350226 − 0.006209665 (tables).
    assert!(
        (vars[3].mass - 0.888_140_561).abs() < 1e-9,
        "{}",
        vars[3].mass
    );
    assert!(
        (vars[3].lost - 0.111_859_439).abs() < 1e-9,
        "{}",
        vars[3].lost
    );
    // `unit_weight` 18 ± 4 cut at 0 (z = −4.5) loses only Φ(−4.5) = 3.3977e-6.
    assert!(
        (vars[0].lost - 3.397_673e-6).abs() < 1e-11,
        "{}",
        vars[0].lost
    );
    assert!(
        (vars[0].mass - (1.0 - 3.397_673e-6)).abs() < 1e-11,
        "{}",
        vars[0].mass
    );
}

// -------------------------------------------------------------------------------------------- E19a.2 additions

/// `base()` whose clay `u` has a strength profile (datum 100, gradient 1.5, a negative one too).
fn with_profile(gradient: f64) -> Value {
    edit(base(), |d| {
        d["materials"][1]["strength_datum"] = json!(100.0);
        d["materials"][1]["strength_gradient"] = json!(gradient);
    })
}

fn gradient_variable(dist: &str) -> Value {
    var(
        json!({"id": "grad", "target": {"material": "u", "param": "strength_gradient"}, "dist": dist, "sd": 0.2}),
    )
}

fn with_block(mut d: Value, variables: Vec<Value>) -> Value {
    d["analysis"]["probabilistic"] = json!({
        "variables": variables, "reliability": {"method": "monte_carlo", "samples": 1000}
    });
    d
}

#[test]
fn e19a_2_strength_gradient_of_undrained_is_the_tenth_parameter() {
    let d = with_block(with_profile(1.5), vec![gradient_variable("normal")]);
    let vars = accepted(&d);
    assert_eq!(
        (vars[0].param, vars[0].value),
        (ProbParam::StrengthGradient, 1.5)
    );
    // No sign restriction: a negative gradient (strength that falls with the elevation) is the mean of a normal.
    let d = with_block(with_profile(-0.8), vec![gradient_variable("normal")]);
    assert_eq!(accepted(&d)[0].value, -0.8);
    assert_eq!(
        (accepted(&d)[0].a, accepted(&d)[0].b),
        (f64::NEG_INFINITY, f64::INFINITY)
    );
    // With `lognormal`, E-12 rules: the mean must be positive.
    let d = with_block(with_profile(-0.8), vec![gradient_variable("lognormal")]);
    assert_eq!(
        refused(&d),
        "InvalidModel: la variable 'grad' es lognormal: el valor del modelo (-0.8) debe ser > 0"
    );
    assert_eq!(
        accepted(&with_block(
            with_profile(1.5),
            vec![gradient_variable("lognormal")]
        ))[0]
            .value,
        1.5
    );
    // A material that has no profile has no value to be the mean of.
    let d = with_block(base(), vec![gradient_variable("normal")]);
    assert_eq!(
        refused(&d),
        "InvalidModel: la variable 'grad': el campo apuntado no tiene valor en el modelo"
    );
    // The other models do not have it.
    let d = doc(vec![on("grad", "strength_gradient")]);
    assert_eq!(
        refused(&d),
        "InvalidModel: la variable 'grad': el material 'm' con model \"mohr_coulomb\" no admite el parámetro 'strength_gradient'"
    );
}

#[test]
fn e19a_2_ru_is_only_for_mohr_coulomb_and_unit_weight_for_every_model() {
    let d = with_block(
        base(),
        vec![var(
            json!({"id": "ru", "target": {"material": "u", "param": "ru"}, "sd": 0.01}),
        )],
    );
    assert_eq!(
        refused(&d),
        "InvalidModel: la variable 'ru': el material 'u' con model \"undrained\" no admite el parámetro 'ru'"
    );
    let d = with_block(
        base(),
        vec![var(
            json!({"id": "ru", "target": {"material": "r", "param": "ru"}, "sd": 0.01}),
        )],
    );
    assert_eq!(
        refused(&d),
        "InvalidModel: la variable 'ru': el material 'r' con model \"hoek_brown\" no admite el parámetro 'ru'"
    );
    // `unit_weight` is admitted in the three models of the base, and the other six parameters in theirs.
    let d = with_block(
        base(),
        vec![
            var(
                json!({"id": "g1", "target": {"material": "m", "param": "unit_weight"}, "sd": 1.0}),
            ),
            var(
                json!({"id": "g2", "target": {"material": "u", "param": "unit_weight"}, "sd": 1.0}),
            ),
            var(
                json!({"id": "g3", "target": {"material": "r", "param": "unit_weight"}, "sd": 1.0}),
            ),
            var(
                json!({"id": "su", "target": {"material": "u", "param": "undrained_strength"}, "sd": 5.0}),
            ),
            var(json!({"id": "ucs", "target": {"material": "r", "param": "ucs"}, "sd": 5.0})),
            var(json!({"id": "mi", "target": {"material": "r", "param": "mi"}, "sd": 1.0})),
            var(json!({"id": "d", "target": {"material": "r", "param": "disturbance"}, "sd": 0.1})),
        ],
    );
    let vars = accepted(&d);
    assert_eq!(vars.len(), 7);
    // `disturbance` = 0 sits on the closed end of [0, 1]: the normal around it is cut in half.
    assert_eq!((vars[6].a, vars[6].b), (0.0, 1.0));
    assert!((vars[6].mass - 0.5).abs() < 1e-12, "{}", vars[6].mass);
}

#[test]
fn the_other_models_admit_only_unit_weight() {
    for (model, extra) in [
        ("shansep", json!({"shansep": {"ratio": 0.25, "ocr": 1.5}})),
        (
            "barton_bandis",
            json!({"phi_r": 28.0, "jrc": 8.0, "jcs": 40.0}),
        ),
        (
            "shear_normal",
            json!({"strength_curve": [[0.0, 0.0], [100.0, 80.0]]}),
        ),
    ] {
        let mut d = base();
        let mut mat = json!({"id": "s", "name": "S", "model": model, "unit_weight": 19.0});
        for (k, v) in extra.as_object().unwrap() {
            mat[k] = v.clone();
        }
        d["materials"].as_array_mut().unwrap().push(mat);
        let ok = with_block(
            d.clone(),
            vec![var(
                json!({"id": "g", "target": {"material": "s", "param": "unit_weight"}, "sd": 1.0}),
            )],
        );
        assert_eq!(accepted(&ok)[0].value, 19.0, "{model}");
        let bad = with_block(
            d,
            vec![var(
                json!({"id": "c", "target": {"material": "s", "param": "cohesion"}}),
            )],
        );
        assert_eq!(
            refused(&bad),
            format!(
                "InvalidModel: la variable 'c': el material 's' con model \"{model}\" no admite el parámetro 'cohesion'"
            ),
        );
    }
}

// ------------------------------------------------------------------------------------------------ the order

#[test]
fn the_checks_come_in_the_order_of_the_reference() {
    // E-02 before E-03: an empty list is reported even when there is no reliability.
    let d = set(doc(vec![]), "reliability", Value::Null);
    expect_message(&d, "analysis.probabilistic.variables está vacío");
    // E-04b before E-05 (the second variable repeats the id and has no target).
    let d = doc(vec![var(json!({})), var(json!({"target": {}}))]);
    expect_message(&d, "id de variable duplicado: 'x'");
    // E-10 before E-11 (two variables on one field, the second with no `sd`).
    let d = doc(vec![
        var(json!({"id": "a"})),
        var(json!({"id": "b", "sd": null})),
    ]);
    expect_message(&d, "las variables 'a' y 'b' apuntan al mismo campo");
    // The variables are checked one by one, in order: the first one with an error is the one reported.
    let d = doc(vec![var(json!({"id": "a", "sd": 0.0})), on("b", "phi_x")]);
    expect_message(&d, "la variable 'a': sd debe ser finita y > 0, no 0");
    // E-13 (domain) before E-14 (mass of the truncation) and both before E-15.
    let d = with_pairs(
        vec![
            var(json!({"id": "a", "min": 20.0 - 1e-12, "max": 20.0 + 1e-12})),
            on("b", "friction_angle"),
        ],
        json!([{"a": "a", "b": "zz", "rho": 0.5}]),
    );
    expect_message(
        &d,
        "la truncación de la variable 'a' deja una probabilidad nula (F(max) − F(min) < 1e-12)",
    );
    // E-15 before E-16 before E-18: a bad pair under a bad `samples`.
    let d = set(
        with_pairs(two_variables(), json!([{"a": "a", "b": "zz", "rho": 0.5}])),
        "reliability",
        json!({"method": "monte_carlo", "samples": 5}),
    );
    expect_message(
        &d,
        "la correlación 0 nombra la variable 'zz', que no existe",
    );
    // E-18 (sampling field with taylor) before E-18b before E-19 before E-17.
    let d = with_reliability(json!({"method": "taylor", "samples": 5, "seed": 1u64 << 60}));
    expect_message(
        &d,
        "analysis.probabilistic.reliability.samples no se admite con method \"taylor\"",
    );
    let d = with_reliability(
        json!({"method": "monte_carlo", "samples": 5, "seed": 1u64 << 60, "mode": "search_per_sample"}),
    );
    expect_message(
        &d,
        "analysis.probabilistic.reliability.samples debe estar en [10, 100000], no 5",
    );
    let d = with_reliability(
        json!({"method": "monte_carlo", "seed": 1u64 << 60, "mode": "search_per_sample"}),
    );
    expect_message(
        &d,
        "analysis.probabilistic.reliability.seed debe estar en [0, 9007199254740991], no 1152921504606846976",
    );
    // The reliability before the sensitivity.
    let d = set(
        with_reliability(json!({"method": "monte_carlo", "samples": 5})),
        "sensitivity",
        json!({"points": 10}),
    );
    expect_message(
        &d,
        "analysis.probabilistic.reliability.samples debe estar en [10, 100000], no 5",
    );
}

#[test]
fn a_valid_reliability_is_accepted_in_each_mode() {
    // With a search, `search_per_sample` is valid; with `taylor`, only `fixed_surface` is, and no sampling field.
    let with_search = |mut d: Value| {
        d["analysis"]["search"] =
            json!({"type": "circular_entry_exit", "n_entry": 3, "n_exit": 3, "n_radius": 3});
        d
    };
    accepted(&with_search(with_reliability(
        json!({"method": "monte_carlo", "mode": "search_per_sample"}),
    )));
    accepted(&with_search(with_reliability(
        json!({"method": "latin_hypercube", "samples": 10, "seed": 9007199254740991u64}),
    )));
    accepted(&with_reliability(
        json!({"method": "taylor", "mode": "fixed_surface"}),
    ));
    accepted(&with_reliability(json!({"method": "taylor"})));
    // A sensitivity alone, empty, is valid: `{}` activates the defaults.
    accepted(
        &set(doc(vec![var(json!({}))]), "reliability", Value::Null).pipe_sensitivity(json!({})),
    );
    accepted(
        &set(doc(vec![var(json!({}))]), "reliability", Value::Null)
            .pipe_sensitivity(json!({"points": 101, "span_sd": 5.0})),
    );
    accepted(
        &set(doc(vec![var(json!({}))]), "reliability", Value::Null)
            .pipe_sensitivity(json!({"points": 3, "span_sd": 0.1})),
    );
}

/// Test helper: the same document with a sensitivity.
trait PipeSensitivity {
    fn pipe_sensitivity(self, spec: Value) -> Value;
}

impl PipeSensitivity for Value {
    fn pipe_sensitivity(self, spec: Value) -> Value {
        set(self, "sensitivity", spec)
    }
}

#[test]
fn the_error_of_validation_comes_before_the_deterministic_analysis_runs() {
    // A bad block is refused at once, even when the search would take a while: it never reaches `run_prepared`.
    let mut d = doc(vec![var(json!({"sd": 0.0}))]);
    d["analysis"].as_object_mut().unwrap().remove("surface");
    d["analysis"]["search"] =
        json!({"type": "circular_entry_exit", "n_entry": 20, "n_exit": 20, "n_radius": 20});
    let start = std::time::Instant::now();
    expect_message(&d, "la variable 'x': sd debe ser finita y > 0, no 0");
    assert!(start.elapsed().as_secs_f64() < 2.0, "{:?}", start.elapsed());
}
