//! M2-E2 (`briefs/M2_ola1.md`, `briefs/09_CONTRATOS_M2.md` F9.3 to F9.7 with E19a): the driver of the probabilistic analysis
//! through the public API: statistics, PoF, indices and codes of `prob::run`, then (as the parts of the driver land) the
//! analysis of a document.
//!
//! Where a value has a reference, the reference is `docs/m2/contrato/c1/ref_prob.py` (E19a.1), run by
//! `tests/data/m2_run/gen_vectors.py` into `tests/data/m2_run/vectors.json` (each float as the hexadecimal of its IEEE
//! pattern: the decimal text of `serde_json` can miss the last bit). Each comparison says which tolerance it uses:
//! **bit by bit** where the reference is exact arithmetic (sums, sorting, interpolation, `sqrt`), and **at most `ULPS`
//! units in the last place** where it goes through `log`, `exp` or `pow` of the system library (the reference runs on
//! Python's, the engine on Rust's).
//!
//! The tests that need the sampling of M2-E1 (`draw_mc`, `draw_lhs`, `Variable::ppf` and `effective_moments`, which the
//! report of `analyze` calls for the echo of the variables) were ignored until M2-E1 was integrated; they run now.

use ogs_core::methods::SolveStatus;
use ogs_core::model::{Circle, MethodKind, ProbDist, ProbTarget};
use ogs_core::prob::ProbParam;
use ogs_core::prob::run::{
    FailureCause, SampleColumn, Z95, beta_lognormal, beta_normal, histogram30, mean_sd,
    percentile7, pof_from_beta, reliability_stats, se_beta_lognormal, se_beta_normal, se_pof,
    seq_sum, wilson,
};
use ogs_core::prob::sample::Variable;
use ogs_core::report::{ReliabilityMethodOut, SurfaceOut};
use serde_json::Value;
use std::path::{Path, PathBuf};

/// Units in the last place allowed where the value goes through the transcendental functions of the system library.
const ULPS: u64 = 8;

fn data_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/data/m2_run")
}

fn vectors() -> Value {
    let path = data_dir().join("vectors.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    serde_json::from_str(&text).expect("vectors.json")
}

/// A float of the vectors: `"f64:<hex>"` (exact) or a plain JSON number.
fn num(v: &Value) -> f64 {
    match v {
        Value::String(s) if s.starts_with("f64:") => {
            f64::from_bits(u64::from_str_radix(&s[4..], 16).expect("hex bits"))
        }
        Value::Number(n) => n.as_f64().expect("number"),
        other => panic!("no es un número: {other}"),
    }
}

fn nums(v: &Value) -> Vec<f64> {
    v.as_array().expect("array").iter().map(num).collect()
}

/// `null` is `None`.
fn opt(v: &Value) -> Option<f64> {
    (!v.is_null()).then(|| num(v))
}

/// Distance in units in the last place (`u64::MAX` across different signs, unless both are zero).
fn ulps(a: f64, b: f64) -> u64 {
    if a == b {
        return 0;
    }
    if a.is_nan() || b.is_nan() || a.is_sign_negative() != b.is_sign_negative() {
        return u64::MAX;
    }
    a.to_bits().abs_diff(b.to_bits())
}

fn assert_bits(a: f64, b: f64, what: &str) {
    assert_eq!(
        a.to_bits(),
        b.to_bits(),
        "{what}: {a:e} contra {b:e} de la referencia (bit a bit)"
    );
}

fn assert_ulps(a: f64, b: f64, what: &str) {
    assert!(
        ulps(a, b) <= ULPS,
        "{what}: {a:e} contra {b:e} de la referencia ({} ulp, máximo {ULPS})",
        ulps(a, b)
    );
}

fn assert_opt_ulps(a: Option<f64>, b: Option<f64>, what: &str) {
    match (a, b) {
        (Some(a), Some(b)) => assert_ulps(a, b, what),
        (None, None) => {}
        other => panic!("{what}: {other:?}"),
    }
}

// ------------------------------------------------------------------------------------------- the statistics

#[test]
fn sums_means_percentiles_and_histograms_are_the_reference_bit_by_bit() {
    let v = vectors();
    let stats = v["stats"].as_object().expect("stats");
    assert!(stats.len() >= 7, "sin vectores un éxito vacío no cuenta");
    for (name, s) in stats {
        let x = nums(&s["values"]);
        assert_bits(seq_sum(&x), num(&s["seq_sum"]), &format!("{name}: seq_sum"));
        let (mu, sd) = mean_sd(&x);
        assert_bits(mu, num(&s["mean"]), &format!("{name}: μ"));
        assert_bits(sd, num(&s["sd"]), &format!("{name}: σ"));
        let mut sorted = x.clone();
        sorted.sort_by(f64::total_cmp);
        for pair in s["percentiles"].as_array().unwrap() {
            let (p, expected) = (num(&pair[0]), num(&pair[1]));
            assert_bits(percentile7(&sorted, p), expected, &format!("{name}: p{p}"));
        }
        let (lo, hi, counts) = histogram30(&x);
        let h = &s["histogram"];
        assert_bits(lo, num(&h["min"]), &format!("{name}: histograma min"));
        assert_bits(hi, num(&h["max"]), &format!("{name}: histograma max"));
        let expected: Vec<usize> = h["counts"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c.as_u64().unwrap() as usize)
            .collect();
        assert_eq!(counts, expected, "{name}: histograma");
        assert_eq!(
            counts.iter().sum::<usize>(),
            x.len(),
            "{name}: suma de clases"
        );
        // Delta method: numpy sums by pairs, the engine in index order and `pow` against `powi`: a few ulp of 1e-16.
        if !s["se_beta_normal"].is_null() {
            for (got, key) in [
                (se_beta_normal(&x), "se_beta_normal"),
                (se_beta_lognormal(&x), "se_beta_lognormal"),
            ] {
                let expected = num(&s[key]);
                assert!(
                    (got - expected).abs() <= 1e-12 * expected.abs(),
                    "{name}: {key} = {got:e} contra {expected:e}"
                );
            }
        }
    }
}

#[test]
fn hand_checked_statistics() {
    // Mean, sd (n − 1) and type 7 percentiles of the numbers 1 to 5 (R: quantile(1:5, c(.05, .5, .95)) = 1.2, 3, 4.8).
    let x = [1.0, 2.0, 3.0, 4.0, 5.0];
    let (mu, sd) = mean_sd(&x);
    assert_eq!(mu, 3.0);
    assert_eq!(sd, 2.5_f64.sqrt());
    for (p, expected) in [(0.05, 1.2), (0.5, 3.0), (0.95, 4.8), (0.0, 1.0), (1.0, 5.0)] {
        assert!((percentile7(&x, p) - expected).abs() < 1e-14, "p{p}");
    }
    assert_eq!(percentile7(&[1.0, 2.0, 3.0, 4.0], 0.5), 2.5);
    assert_eq!(percentile7(&[7.0], 0.95), 7.0);
    // A sum in index order is not a sum by pairs: 1e16 + 1 + 1 loses both units in order, and keeps them by pairs.
    assert_eq!(seq_sum(&[1e16, 1.0, 1.0]), 1e16);
    assert_eq!(seq_sum(&[]), 0.0);
    // 30 classes: the largest value goes to the last class, a constant sample to the first.
    let (lo, hi, counts) = histogram30(&[0.0, 0.5, 1.0]);
    assert_eq!((lo, hi), (0.0, 1.0));
    assert_eq!((counts[0], counts[15], counts[29]), (1, 1, 1));
    let (lo, hi, counts) = histogram30(&[2.0, 2.0, 2.0]);
    assert_eq!(
        (lo, hi, counts[0], counts.iter().sum::<usize>()),
        (2.0, 2.0, 3, 3)
    );
    // Two valid samples are enough for σ; one has none (the callers do not ask).
    assert_eq!(mean_sd(&[1.0, 3.0]), (2.0, 2.0_f64.sqrt()));
    assert_eq!(mean_sd(&[4.0]), (4.0, 0.0));
}

#[test]
fn wilson_is_the_reference_and_the_published_interval() {
    for row in vectors()["wilson"].as_array().unwrap() {
        let (k, n) = (
            row[0].as_u64().unwrap() as usize,
            row[1].as_u64().unwrap() as usize,
        );
        let (lo, hi) = wilson(k, n);
        assert_bits(lo, num(&row[2]), &format!("wilson({k}, {n}) inferior"));
        assert_bits(hi, num(&row[3]), &format!("wilson({k}, {n}) superior"));
    }
    // With no failures the lower limit is exactly 0; with all of them the upper one is exactly 1.
    assert_eq!(wilson(0, 1000).0, 0.0);
    assert_eq!(wilson(50, 50).1, 1.0);
    // PROPUESTA §8 (s07): 5 of 2000 = 0.0025, Wilson 95 % [0.00107, 0.00584]; z = Φ⁻¹(0.975), not 1.96.
    let (lo, hi) = wilson(5, 2000);
    assert!(
        (lo - 0.00107).abs() < 5e-6 && (hi - 0.00584).abs() < 5e-6,
        "{lo} {hi}"
    );
    assert_eq!(Z95, 1.959963984540054);
    // The interval contains the proportion and stays inside [0, 1].
    for (k, n) in [(1, 7), (3, 10), (9, 10), (0, 3), (3, 3)] {
        let (lo, hi) = wilson(k, n);
        let p = k as f64 / n as f64;
        assert!(
            0.0 <= lo && lo <= p && p <= hi && hi <= 1.0,
            "{k}/{n}: {lo} {p} {hi}"
        );
    }
}

#[test]
fn the_indices_and_their_probabilities_are_the_reference() {
    let v = vectors();
    for row in v["betas"].as_array().unwrap() {
        let (mu, sd) = (num(&row["mu"]), num(&row["sd"]));
        let what = format!("μ = {mu}, σ = {sd}");
        let (bn, bl) = (beta_normal(mu, sd), beta_lognormal(mu, sd));
        assert_opt_ulps(bn, opt(&row["normal"]), &format!("{what}: β normal"));
        assert_opt_ulps(bl, opt(&row["lognormal"]), &format!("{what}: β lognormal"));
        assert_opt_ulps(
            pof_from_beta(bn),
            opt(&row["pof_normal"]),
            &format!("{what}: Φ(−β_N)"),
        );
        assert_opt_ulps(
            pof_from_beta(bl),
            opt(&row["pof_lognormal"]),
            &format!("{what}: Φ(−β_LN)"),
        );
    }
    for row in v["pof_beta"].as_array().unwrap() {
        let b = num(&row[0]);
        assert_ulps(
            pof_from_beta(Some(b)).unwrap(),
            num(&row[1]),
            &format!("Φ(−{b})"),
        );
    }
    for row in v["se_pof"].as_array().unwrap() {
        let (p, n) = (num(&row[0]), row[1].as_u64().unwrap() as usize);
        assert_bits(se_pof(p, n), num(&row[2]), &format!("se_pof({p}, {n})"));
    }
    // The null cases: σ = 0 has no index, a mean ≤ 0 has no lognormal one.
    assert_eq!(beta_normal(1.3, 0.0), None);
    assert_eq!(beta_lognormal(1.3, 0.0), None);
    assert_eq!(beta_lognormal(0.0, 0.1), None);
    assert_eq!(beta_lognormal(-1.0, 0.1), None);
    assert!(
        beta_normal(0.5, 0.1).unwrap() < 0.0,
        "a mean below 1 has a negative index"
    );
    assert_eq!(pof_from_beta(None), None);
    // Prototipo lognormal de s07 (PROPUESTA §8): F = 1.333916, σF = 0.128404 → β_N 2.6005, β_LN 2.9520, Φ(−β_LN) 0.001579.
    // No es la fila Taylor de V101 (normales, círculo de E19a.8; β_LN 2.3268): son c, φ y γ lognormales.
    let bl = beta_lognormal(1.333916, 0.128404).unwrap();
    assert!((beta_normal(1.333916, 0.128404).unwrap() - 2.6005).abs() < 5e-5);
    assert!((bl - 2.9520).abs() < 5e-5, "{bl}");
    assert!((pof_from_beta(Some(bl)).unwrap() - 0.001579).abs() < 5e-7);
    // Φ(0) = 0.5, symmetric tails.
    assert_eq!(pof_from_beta(Some(0.0)), Some(0.5));
    assert_eq!(pof_from_beta(Some(f64::INFINITY)), Some(0.0));
    assert_eq!(pof_from_beta(Some(f64::NEG_INFINITY)), Some(1.0));
}

// ------------------------------------------------------------------------------------- reliability_stats

fn variable(i: usize) -> Variable {
    let target = ProbTarget {
        material: Some("m".to_string()),
        param: Some("cohesion".to_string()),
        water: None,
        seismic: None,
        piezometric: None,
    };
    Variable::new(
        format!("v{i}"),
        i,
        target,
        ProbParam::Cohesion,
        ProbDist::Normal,
        1.0,
        (Some(0.1), None, None),
        None,
    )
}

fn status_of(name: &str) -> SolveStatus {
    match name {
        "converged" => SolveStatus::Converged,
        "not_converged" => SolveStatus::NotConverged,
        "invalid" => SolveStatus::Invalid,
        other => panic!("estado {other}"),
    }
}

fn surface() -> SurfaceOut {
    SurfaceOut::Circle(Circle {
        xc: 4.0531,
        yc: 19.4212,
        r: 14.4523,
    })
}

/// `reliability_stats` of a vector: the F column (`None` = failed), its causes and its rows.
fn stats_of(c: &Value) -> ReliabilityMethodOut {
    let f: Vec<Option<f64>> = c["f"].as_array().unwrap().iter().map(opt).collect();
    let causes: Vec<Option<FailureCause>> = c["causes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| {
            (!w.is_null()).then(|| {
                (
                    status_of(w[0].as_str().unwrap()),
                    w[1].as_str().unwrap().to_string(),
                )
            })
        })
        .collect();
    let x: Vec<Vec<f64>> = c["x"].as_array().unwrap().iter().map(nums).collect();
    let variables: Vec<Variable> = (0..c["nvars"].as_u64().unwrap() as usize)
        .map(variable)
        .collect();
    reliability_stats(
        MethodKind::Bishop,
        surface(),
        &f,
        &causes,
        &x,
        &variables,
        c["store"].as_bool().unwrap(),
    )
}

/// Every key of `expected` is in `got` with the same value: strings, integers and booleans exactly, floats within
/// `ULPS` units in the last place (those that the reference computes with exact arithmetic are asserted bit by bit in
/// `exact_fields_of_reliability_stats_are_bit_by_bit`).
fn same(got: &Value, expected: &Value, path: &str) {
    match expected {
        Value::Object(map) => {
            for (key, e) in map {
                let g = got
                    .get(key)
                    .unwrap_or_else(|| panic!("{path}.{key}: falta en la salida {got}"));
                same(g, e, &format!("{path}.{key}"));
            }
        }
        Value::Array(items) => {
            let g = got
                .as_array()
                .unwrap_or_else(|| panic!("{path}: no es un arreglo"));
            assert_eq!(g.len(), items.len(), "{path}: longitud");
            for (i, (g, e)) in g.iter().zip(items).enumerate() {
                same(g, e, &format!("{path}[{i}]"));
            }
        }
        Value::String(s) if s.starts_with("f64:") => {
            let g = got
                .as_f64()
                .unwrap_or_else(|| panic!("{path}: {got} no es un número"));
            assert_ulps(g, num(expected), path);
        }
        other => assert_eq!(got, other, "{path}"),
    }
}

#[test]
fn reliability_stats_is_the_reference_in_every_vector() {
    let v = vectors();
    let cases = v["reliability_stats"].as_array().expect("cases");
    assert!(cases.len() >= 13, "sin casos un éxito vacío no cuenta");
    for c in cases {
        let name = c["name"].as_str().unwrap();
        let got = serde_json::to_value(stats_of(c)).expect("serializes");
        same(&got, &c["expected"], name);
    }
}

#[test]
fn exact_fields_of_reliability_stats_are_bit_by_bit() {
    // μ, σ, minimum, maximum and the percentiles are sums, sorting and interpolation: no libm, so no tolerance.
    for c in vectors()["reliability_stats"].as_array().unwrap() {
        let name = c["name"].as_str().unwrap();
        let out = stats_of(c);
        let e = &c["expected"];
        if e["fos"].is_null() {
            assert!(out.fos.is_none(), "{name}");
            continue;
        }
        let fos = out
            .fos
            .as_ref()
            .unwrap_or_else(|| panic!("{name}: sin fos"));
        for (got, key) in [
            (fos.mean, "mean"),
            (Some(fos.sd), "sd"),
            (fos.min, "min"),
            (fos.max, "max"),
            (fos.p5, "p5"),
            (fos.p50, "p50"),
            (fos.p95, "p95"),
        ] {
            assert_bits(
                got.unwrap(),
                num(&e["fos"][key]),
                &format!("{name}: fos.{key}"),
            );
        }
        let pof = out.pof.as_ref().unwrap();
        assert_bits(
            pof.value,
            num(&e["pof"]["value"]),
            &format!("{name}: pof.value"),
        );
        assert_bits(
            pof.ci_low,
            num(&e["pof"]["ci_low"]),
            &format!("{name}: ci_low"),
        );
        assert_bits(
            pof.ci_high,
            num(&e["pof"]["ci_high"]),
            &format!("{name}: ci_high"),
        );
        assert_eq!(
            pof.count,
            e["pof"]["count"].as_u64().unwrap() as usize,
            "{name}"
        );
    }
}

fn case(name: &str) -> ReliabilityMethodOut {
    let v = vectors();
    let c = v["reliability_stats"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["name"] == name)
        .unwrap_or_else(|| panic!("el vector {name}"));
    stats_of(c)
}

// --------------------------------------------------------------------------------------------------- the codes

#[test]
fn pof_zero_count_gives_the_rule_of_three_and_the_note() {
    let out = case("zero_count");
    let pof = out.pof.as_ref().unwrap();
    assert_eq!(pof.count, 0);
    assert_eq!(pof.value, 0.0);
    assert_eq!(pof.ci_low, 0.0, "the lower limit is exactly 0");
    assert_eq!(pof.upper_bound, Some(3.0 / 300.0));
    assert!(pof.ci_high > 0.0);
    assert_eq!(out.warnings, ["pof_zero_count"]);
    assert_eq!(out.status, SolveStatus::Converged);
    // Every other case that has a failure has no upper bound.
    assert_eq!(case("normal").pof.unwrap().upper_bound, None);
}

#[test]
fn pof_few_failures_is_a_warning_between_one_and_nine_failures() {
    let out = case("few_failures");
    let count = out.pof.as_ref().unwrap().count;
    assert!((1..10).contains(&count), "{count}");
    assert_eq!(out.warnings, ["pof_few_failures"]);
    // Ten or more: no note about the PoF.
    for name in ["normal", "many_failures"] {
        let out = case(name);
        assert!(out.pof.as_ref().unwrap().count >= 10, "{name}");
        assert!(out.warnings.is_empty(), "{name}: {:?}", out.warnings);
    }
}

#[test]
fn probabilistic_failed_samples_is_more_than_one_percent_of_n() {
    // N = 200: 2 failed is exactly 1 % (no warning), 3 failed is more.
    let two = case("failed_exactly_1pct_no_warning");
    assert_eq!((two.n_valid, two.n_failed), (198, 2));
    assert!(
        !two.warnings
            .iter()
            .any(|w| w == "probabilistic_failed_samples")
    );
    let three = case("failed_over_1pct_by_one");
    assert_eq!((three.n_valid, three.n_failed), (197, 3));
    assert_eq!(
        three.warnings.first().map(String::as_str),
        Some("probabilistic_failed_samples")
    );
    // The failed samples are not in the denominator: the statistics are over the valid ones.
    let out = case("failed_over_1pct");
    assert_eq!((out.n_valid, out.n_failed), (293, 7));
    assert_eq!(out.pof.as_ref().unwrap().upper_bound, Some(3.0 / 293.0));
}

#[test]
fn failures_are_counted_by_cause_and_sorted_by_status_then_reason() {
    let out = case("failed_over_1pct");
    let got: Vec<(SolveStatus, &str, usize)> = out
        .failures
        .iter()
        .map(|f| (f.status, f.reason.as_str(), f.count))
        .collect();
    assert_eq!(
        got,
        [
            (SolveStatus::Converged, "non_positive_fos", 1),
            (SolveStatus::Invalid, "no_valid_surface", 2),
            (SolveStatus::NotConverged, "no_lambda_root", 4),
        ]
    );
    assert_eq!(out.n_failed, got.iter().map(|g| g.2).sum::<usize>());
    // A failure without reason sorts first within its status; its text in the samples is the bare status.
    let out = case("store_samples_and_sorted_causes");
    let got: Vec<(SolveStatus, &str)> = out
        .failures
        .iter()
        .map(|f| (f.status, f.reason.as_str()))
        .collect();
    assert_eq!(
        got,
        [
            (SolveStatus::Converged, "non_positive_fos"),
            (SolveStatus::Invalid, "no_valid_surface"),
            (SolveStatus::NotConverged, ""),
            (SolveStatus::NotConverged, "no_admissible_root"),
        ]
    );
    let samples = out.samples.as_ref().expect("store_samples");
    assert_eq!(samples.variables, ["v0", "v1", "v2"]);
    assert_eq!(samples.values.len(), 40);
    assert_eq!(samples.fos.iter().filter(|f| f.is_none()).count(), 5);
    assert_eq!(samples.failure[1].as_deref(), Some("not_converged"));
    assert_eq!(
        samples.failure[5].as_deref(),
        Some("invalid: no_valid_surface")
    );
    assert_eq!(
        samples.failure[9].as_deref(),
        Some("converged: non_positive_fos")
    );
    assert_eq!(
        samples.failure[20].as_deref(),
        Some("not_converged: no_admissible_root")
    );
    assert!(samples.failure[0].is_none());
    // The failed rows keep their values (the web shows them), and the valid ones their FS.
    assert!(samples.fos[0].is_some() && samples.fos[1].is_none());
    // Without `store_samples` there is no block.
    assert!(case("normal").samples.is_none());
}

#[test]
fn a_constant_fos_has_no_index_and_says_so() {
    for (name, count) in [("constant_fos", 0), ("constant_fos_below_one", 20)] {
        let out = case(name);
        let fos = out.fos.as_ref().unwrap();
        assert_eq!(
            fos.sd, 0.0,
            "{name}: σ exactly 0 (the sum of equal numbers is not exact)"
        );
        assert_eq!(fos.min, fos.max);
        let beta = out.beta.as_ref().unwrap();
        assert_eq!((beta.normal, beta.lognormal), (None, None), "{name}");
        assert_eq!(
            (beta.pof_normal, beta.pof_lognormal),
            (None, None),
            "{name}"
        );
        assert!(
            out.warnings.contains(&"prob_constant_fos".to_string()),
            "{name}"
        );
        // The PoF by count is a count like any other.
        assert_eq!(out.pof.as_ref().unwrap().count, count, "{name}");
        // All the samples in one class.
        assert_eq!(
            out.histogram.as_ref().unwrap().counts[0],
            out.n_valid,
            "{name}"
        );
    }
}

#[test]
fn fewer_than_two_valid_samples_is_not_converged_with_no_statistics() {
    for (name, n_valid, failed) in [("one_valid", 1, 29), ("none_valid", 0, 12)] {
        let out = case(name);
        assert_eq!(out.status, SolveStatus::NotConverged, "{name}");
        assert_eq!(
            out.message.as_deref(),
            Some("prob_no_valid_samples"),
            "{name}"
        );
        assert_eq!((out.n_valid, out.n_failed), (n_valid, failed), "{name}");
        assert!(
            out.fos.is_none() && out.pof.is_none() && out.beta.is_none() && out.histogram.is_none()
        );
        assert!(!out.failures.is_empty(), "{name}: the causes are reported");
        assert!(
            out.warnings
                .contains(&"probabilistic_failed_samples".to_string()),
            "{name}"
        );
    }
    // Two valid ones are enough: they give a σ and a PoF (1 of 2 below 1).
    let out = case("two_valid_one_below");
    assert_eq!(out.status, SolveStatus::Converged);
    assert_eq!(out.message, None);
    assert_eq!(out.pof.as_ref().unwrap().count, 1);
    assert!(out.fos.as_ref().unwrap().sd > 0.0);
}

#[test]
fn a_failed_sample_is_not_below_one() {
    // F < 1 is strict: F = 1 exactly is not a failure; a failed sample (None) is not counted at all.
    let f = [Some(1.0), Some(0.999_999), Some(1.000_001), None, Some(1.5)];
    let causes: Vec<Option<FailureCause>> = vec![
        None,
        None,
        None,
        Some((SolveStatus::Invalid, "no_valid_surface".to_string())),
        None,
    ];
    let x = vec![vec![0.0]; 5];
    let out = reliability_stats(
        MethodKind::Spencer,
        surface(),
        &f,
        &causes,
        &x,
        &[variable(0)],
        false,
    );
    assert_eq!((out.n_valid, out.n_failed), (4, 1));
    let pof = out.pof.unwrap();
    assert_eq!((pof.count, pof.value), (1, 0.25));
    assert_eq!(out.method, MethodKind::Spencer);
    assert_eq!(out.surface, surface());
}

// ======================================================================================================================
// The analysis of a document (`analyze`): it needs the sampling of M2-E1 (`draw_mc`, `draw_lhs` and the effective moments
// that the report echoes for each variable); they were ignored until M2-E1 was integrated. Each one says which identity
// of F9.9 or which figure of the proposal it checks.
// ======================================================================================================================

use ogs_core::analyze;
use ogs_core::model::Model;
use serde_json::json;

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn read_json(rel: &str) -> Value {
    let path = root().join(rel);
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// The model of the row V101 of the proposal: a fixed circle, Bishop, c, γ, φ and ru normal (E19a.8).
fn v101_row() -> Value {
    read_json("docs/m2/contrato/c2/filas/V101__beta-taylor__bishop__arco41__hw.json")["model"]
        .clone()
}

/// The model of the probe `s07` (V101 with a circular search; c, φ, γ lognormal, ρ(c, φ) = −0.5).
fn s07() -> Value {
    read_json("docs/m2/contrato/c1/sondas/s07_v101.model.ogs.json")
}

/// The rajo of the probe `s11`: Hoek-Brown, a piezometric line over the ground of the toe, `kh`, Bishop and Spencer.
fn s11() -> Value {
    let mut doc = read_json("crates/ogs-core/tests/data/m2_run/run_vectors.json")
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["name"] == "s11_rajo_hoek_brown_napa_kh")
        .expect("scenario s11")["model"]
        .clone();
    // As the probe `s11` runs it: Monte Carlo with 300 samples, and the sensitivity at 5 points and ±1.5 sd.
    doc["analysis"]["probabilistic"]["reliability"] =
        json!({"method": "monte_carlo", "samples": 300, "seed": 0});
    doc["analysis"]["probabilistic"]["sensitivity"] = json!({"points": 5, "span_sd": 1.5});
    doc
}

fn reliability(mut doc: Value, spec: Value) -> Value {
    doc["analysis"]["probabilistic"]["reliability"] = spec;
    doc
}

/// `analyze` and the probabilistic block of the report as JSON, with the deterministic report.
fn run(doc: &Value) -> (ogs_core::report::AnalysisReport, Value) {
    let model: Model = serde_json::from_value(doc.clone()).expect("model");
    let report = analyze(&model).unwrap_or_else(|e| panic!("{e}"));
    let probabilistic =
        serde_json::to_value(report.probabilistic.as_ref().expect("probabilistic")).unwrap();
    (report, probabilistic)
}

fn result(p: &Value) -> &Value {
    &p["reliability"]["results"][0]
}

fn f64_of(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("no es un número: {v}"))
}

#[test]
fn taylor_of_the_lognormal_prototype_s07_is_the_reference_through_analyze() {
    // Prototipo lognormal de s07 (PROPUESTA §8): F(μ) 1.333916; σF 0.128404; β_N 2.6005; β_LN 2.9520; Φ(−β_LN) 0.001579; ΔF/2 = +0.142347,
    // +0.075367, −0.035679; 7 evaluations, and no PoF by count (Taylor has no sample).
    let doc = reliability(s07(), json!({"method": "taylor"}));
    let (report, p) = run(&doc);
    let r = result(&p);
    assert_eq!(r["status"], "converged");
    assert_eq!(
        (r["n_valid"].as_u64(), r["n_failed"].as_u64()),
        (Some(7), Some(0))
    );
    assert!(r.get("pof").is_none() && r.get("histogram").is_none() && r.get("samples").is_none());
    let close =
        |a: &Value, b: f64, tol: f64| assert!((f64_of(a) - b).abs() <= tol, "{a} contra {b}");
    // E19c.2: the center of Taylor is the FS at the values of the model, not a mean (`fos.mean` is Monte Carlo's and LHS's).
    assert!(r["fos"].get("mean").is_none());
    close(&r["fos"]["at_model_values"], 1.333916, 5e-7);
    close(&r["fos"]["sd"], 0.128404, 5e-7);
    close(&r["beta"]["normal"], 2.6005, 5e-5);
    close(&r["beta"]["lognormal"], 2.9520, 5e-5);
    close(&r["beta"]["pof_lognormal"], 0.001579, 5e-7);
    let terms = r["taylor"]["terms"].as_array().unwrap();
    close(&terms[0]["half_delta"], 0.142347, 5e-7);
    close(&terms[1]["half_delta"], 0.075367, 5e-7);
    close(&terms[2]["half_delta"], -0.035679, 5e-7);
    // F(μ) is the deterministic FS, and Taylor has no mode, samples or seed in the output.
    assert_eq!(
        f64_of(&r["fos"]["at_model_values"]),
        report.results[0].fos.unwrap()
    );
    let rel = &p["reliability"];
    assert!(rel.get("mode").is_none() && rel.get("samples").is_none() && rel.get("seed").is_none());
    assert_eq!(rel["method"], "taylor");
    // The sensitivity of the same block: the tornado of the proposal, c > φ > γ.
    let sens = &p["sensitivity"]["results"][0]["variables"];
    let order: Vec<&str> = sens
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v["variable"].as_str().unwrap())
        .collect();
    assert_eq!(order, ["c", "phi", "gamma"]);
    close(&sens[0]["swing"], 0.56935, 5e-6);
}

#[test]
fn monte_carlo_of_v101_is_the_reference_of_the_probe_s07() {
    // PROPUESTA §8 (s07, ref_prob.py): MC N = 2000, seed 0: F μ 1.337090 σ 0.131204, PoF 5/2000 = 0.0025 (Wilson [0.0011,
    // 0.0058]), β_N 2.5692, β_LN 2.9186, one warning `pof_few_failures`; LHS: μ 1.338541 σ 0.131583, PoF 1/2000.
    for (method, mu, sd, count, bn, bl) in [
        ("monte_carlo", 1.337090, 0.131204, 5, 2.5692, 2.9186),
        ("latin_hypercube", 1.338541, 0.131583, 1, 2.5728, 2.9242),
    ] {
        let doc = reliability(s07(), json!({"method": method, "samples": 2000, "seed": 0}));
        let (_, p) = run(&doc);
        let r = result(&p);
        assert_eq!(
            (r["n_valid"].as_u64(), r["n_failed"].as_u64()),
            (Some(2000), Some(0)),
            "{method}"
        );
        assert!(
            (f64_of(&r["fos"]["mean"]) - mu).abs() < 5e-7,
            "{method}: {}",
            r["fos"]["mean"]
        );
        assert!(
            (f64_of(&r["fos"]["sd"]) - sd).abs() < 5e-7,
            "{method}: {}",
            r["fos"]["sd"]
        );
        assert_eq!(r["pof"]["count"], count, "{method}");
        assert!((f64_of(&r["beta"]["normal"]) - bn).abs() < 5e-5, "{method}");
        assert!(
            (f64_of(&r["beta"]["lognormal"]) - bl).abs() < 5e-5,
            "{method}"
        );
        assert_eq!(r["warnings"], json!(["pof_few_failures"]), "{method}");
        assert_eq!(p["reliability"]["samples"], 2000);
        assert_eq!(p["reliability"]["seed"], 0);
        assert_eq!(p["reliability"]["mode"], "fixed_surface");
        let counts: u64 = r["histogram"]["counts"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c.as_u64().unwrap())
            .sum();
        assert_eq!(counts, 2000);
    }
}

#[test]
fn degenerate_distributions_give_the_deterministic_fos_to_1e_9() {
    // F9.9, «Degenerada»: every sd → 1e-12 (and `uniform` with min = max ± 1e-9): μ_F is the FS of the model to 1e-9.
    let mut normal = v101_row();
    for v in normal["analysis"]["probabilistic"]["variables"]
        .as_array_mut()
        .unwrap()
    {
        v["sd"] = json!(1e-12);
    }
    let mut uniform = normal.clone();
    {
        let vars = uniform["analysis"]["probabilistic"]["variables"]
            .as_array_mut()
            .unwrap();
        let value = 18.0;
        vars[0] = json!({"id": "c", "target": {"material": "soil", "param": "cohesion"}, "dist": "uniform",
                         "min": value - 1e-9, "max": value + 1e-9, "source": "degenerada"});
    }
    for (what, doc) in [("normal", &normal), ("uniform", &uniform)] {
        for rel in [
            json!({"method": "monte_carlo", "samples": 200, "seed": 4}),
            json!({"method": "latin_hypercube", "samples": 200, "seed": 4}),
            json!({"method": "taylor"}),
        ] {
            let method = rel["method"].as_str().unwrap().to_string();
            let (report, p) = run(&reliability(doc.clone(), rel));
            let r = result(&p);
            let fos = report.results[0].fos.unwrap();
            // Taylor has no mean: its center is the FS at the values of the model (E19c.2).
            let center = if method == "taylor" {
                "at_model_values"
            } else {
                "mean"
            };
            let mu = f64_of(&r["fos"][center]);
            assert!(
                (mu - fos).abs() <= 1e-9,
                "{what}/{method}: μ_F = {mu} contra {fos}"
            );
            assert!(
                f64_of(&r["fos"]["sd"]) <= 1e-9,
                "{what}/{method}: σ = {}",
                r["fos"]["sd"]
            );
            assert_eq!(r["n_failed"], 0, "{what}/{method}");
        }
    }
}

/// A slope of one material with a piezometric line, `kh` and a fixed circle (Bishop and Spencer), and the variables of
/// the rajo: c, φ, γ, the shift of the water and `kh`. `mirror` reflects the model in x.
fn slope_with_water(mirror: bool) -> Value {
    let flip = |x: f64| if mirror { -x } else { x };
    let poly: Vec<Value> = [
        [0.0, 0.0],
        [0.0, 5.0],
        [5.0, 5.0],
        [15.0, 15.0],
        [20.0, 15.0],
        [20.0, 0.0],
    ]
    .iter()
    .map(|p| json!([flip(p[0]), p[1]]))
    .collect();
    let mut line = vec![json!([flip(0.0), 1.0]), json!([flip(20.0), 13.0])];
    if mirror {
        line.reverse();
    }
    json!({
        "format": "opengeoslide", "version": "0.9", "units": "SI",
        "materials": [{"id": "s", "name": "Suelo", "model": "mohr_coulomb", "unit_weight": 18.0, "cohesion": 12.0,
                       "friction_angle": 28.0}],
        "regions": [{"material": "s", "polygon": poly}],
        "water": {"piezometric_line": line},
        "slope": {"direction": "auto"},
        "analysis": {
            "methods": ["bishop", "spencer"], "slices": 40, "seismic": {"kh": 0.05, "kv": 0.0},
            "surface": {"type": "circle", "xc": flip(4.0531), "yc": 19.4212, "r": 14.4523},
            "probabilistic": {
                "variables": [
                    {"id": "c", "target": {"material": "s", "param": "cohesion"}, "dist": "normal", "sd": 2.0, "source": "espejo"},
                    {"id": "phi", "target": {"material": "s", "param": "friction_angle"}, "dist": "lognormal", "sd": 2.5, "source": "espejo"},
                    {"id": "gamma", "target": {"material": "s", "param": "unit_weight"}, "dist": "normal", "sd": 0.9, "source": "espejo"},
                    {"id": "napa", "target": {"water": "piezometric_shift"}, "dist": "uniform", "min": -2.0, "max": 1.0},
                    {"id": "kh", "target": {"seismic": "kh"}, "dist": "triangular", "min": 0.0, "max": 0.15}
                ],
                "correlations": [{"a": "c", "b": "phi", "rho": -0.5}],
                "reliability": {"method": "monte_carlo", "samples": 300, "seed": 3, "store_samples": true},
                "sensitivity": {"points": 5, "span_sd": 1.5}
            }
        }
    })
}

#[test]
fn the_mirror_in_x_gives_the_same_probabilistic_output() {
    // F9.9, «Espejo»: the variables do not depend on the direction of the sliding. PROPUESTA §8 (s08): |F − F_mirror| ≤ 1.8e-15
    // and the same μ, σ and counts.
    let (_, original) = run(&slope_with_water(false));
    let (_, mirrored) = run(&slope_with_water(true));
    for (i, (a, b)) in original["reliability"]["results"]
        .as_array()
        .unwrap()
        .iter()
        .zip(mirrored["reliability"]["results"].as_array().unwrap())
        .enumerate()
    {
        for key in ["n_valid", "n_failed"] {
            assert_eq!(a[key], b[key], "método {i}: {key}");
        }
        assert_eq!(a["pof"]["count"], b["pof"]["count"], "método {i}");
        for (fa, fb) in a["samples"]["fos"]
            .as_array()
            .unwrap()
            .iter()
            .zip(b["samples"]["fos"].as_array().unwrap())
        {
            match (fa.as_f64(), fb.as_f64()) {
                (Some(x), Some(y)) => assert!(
                    (x - y).abs() <= 1e-12 * x.abs(),
                    "método {i}: {x} contra {y}"
                ),
                (None, None) => {}
                other => panic!("método {i}: {other:?}"),
            }
        }
        for path in ["mean", "sd"] {
            let (x, y) = (f64_of(&a["fos"][path]), f64_of(&b["fos"][path]));
            assert!((x - y).abs() <= 1e-12 * x.abs(), "método {i}: fos.{path}");
        }
    }
    // The sensitivity too (the deterministic sweep), variable by variable.
    let sens = |p: &Value, m: usize| p["sensitivity"]["results"][m]["variables"].clone();
    for m in 0..2 {
        let (a, b) = (sens(&original, m), sens(&mirrored, m));
        assert_eq!(a.as_array().unwrap().len(), b.as_array().unwrap().len());
        for (va, vb) in a.as_array().unwrap().iter().zip(b.as_array().unwrap()) {
            assert_eq!(va["variable"], vb["variable"]);
            for (x, y) in va["fos"]
                .as_array()
                .unwrap()
                .iter()
                .zip(vb["fos"].as_array().unwrap())
            {
                match (x.as_f64(), y.as_f64()) {
                    (Some(x), Some(y)) => assert!((x - y).abs() <= 1e-12 * x.abs()),
                    (None, None) => {}
                    other => panic!("{other:?}"),
                }
            }
        }
    }
}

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
fn the_output_is_deterministic_and_its_digest_is_printed_for_the_gate_with_and_without_parallel() {
    // F9.3: the same output in every run and with any number of threads. The values come from the system `libm`, so the
    // bits are not asserted against a constant: each configuration is run twice in this binary (equal text) and its digest
    // is printed; the gate runs the suite with and without `--features parallel` and diffs the lines `m2_run digest`.
    let search = reliability(
        s07(),
        json!({"method": "monte_carlo", "samples": 12, "seed": 5, "mode": "search_per_sample", "store_samples": true}),
    );
    let configs = [
        ("monte_carlo+sensibilidad", slope_with_water(false)),
        (
            "latin_hypercube",
            reliability(
                slope_with_water(false),
                json!({"method": "latin_hypercube", "samples": 300, "seed": 9}),
            ),
        ),
        (
            "taylor",
            reliability(slope_with_water(false), json!({"method": "taylor"})),
        ),
        ("search_per_sample", search),
        ("s11", s11()),
        ("rajo_lhs", rajo_lhs()),
    ];
    for (name, doc) in configs {
        let (_, first) = run(&doc);
        let (_, second) = run(&doc);
        let (a, b) = (first.to_string(), second.to_string());
        assert_eq!(a, b, "{name}: dos corridas");
        eprintln!("m2_run digest {name}: {:016x}", digest(&a));
        #[cfg(feature = "parallel")]
        for threads in [1, 3] {
            let pool = rayon::ThreadPoolBuilder::new()
                .num_threads(threads)
                .build()
                .expect("pool");
            let (_, again) = pool.install(|| run(&doc));
            assert_eq!(a, again.to_string(), "{name}: {threads} hilos");
        }
    }
}

#[test]
fn failed_samples_are_counted_by_cause_in_the_rajo_with_the_water_over_the_ground() {
    // PROPUESTA §8.1 (s11): with the piezometric line over the ground Spencer does not converge in most samples of the fixed
    // surface (208 of 300 with seed 0) and the report counts them: n_failed, the cause, the warning and the statistics over
    // the 92 valid ones. Bishop converges in all of them. (The reference said `water_above_ground`, a note; the engine
    // reads `MethodResult.message`.)
    let (_, p) = run(&s11());
    let results = p["reliability"]["results"].as_array().unwrap();
    assert_eq!(results.len(), 2);
    let (bishop, spencer) = (&results[0], &results[1]);
    assert_eq!(
        (bishop["method"].as_str(), spencer["method"].as_str()),
        (Some("bishop"), Some("spencer"))
    );
    assert_eq!(
        (bishop["n_valid"].as_u64(), bishop["n_failed"].as_u64()),
        (Some(300), Some(0))
    );
    assert_eq!(
        (spencer["n_valid"].as_u64(), spencer["n_failed"].as_u64()),
        (Some(92), Some(208))
    );
    let failures = spencer["failures"].as_array().unwrap();
    assert_eq!(failures.len(), 1, "{failures:?}");
    assert_eq!(failures[0]["status"], "not_converged");
    assert!(!failures[0]["reason"].as_str().unwrap().is_empty());
    assert_eq!(failures[0]["count"], 208);
    assert_eq!(spencer["status"], "converged");
    let warnings = spencer["warnings"].as_array().unwrap();
    assert!(
        warnings.contains(&json!("probabilistic_failed_samples")),
        "{warnings:?}"
    );
    assert!(warnings.contains(&json!("pof_zero_count")), "{warnings:?}");
    // The bishop surface and the spencer one are not the same (each method has its own).
    assert_ne!(bishop["surface"], spencer["surface"]);
    // The samples keep the failed rows with their cause.
    let mut doc = s11();
    doc["analysis"]["probabilistic"]["reliability"]["store_samples"] = json!(true);
    let (_, p) = run(&doc);
    let samples = &p["reliability"]["results"][1]["samples"];
    let failed = samples["failure"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|f| !f.is_null())
        .count();
    assert_eq!(failed, 208);
    assert_eq!(
        samples["fos"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|f| f.is_null())
            .count(),
        208
    );
    assert!(
        samples["failure"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|f| !f.is_null())
            .all(|f| f.as_str().unwrap().starts_with("not_converged: "))
    );
    // Taylor on the same rajo: a method with an evaluation that does not converge is `taylor_evaluation_failed` (E19c.5; it was
    // `prob_no_valid_samples`, which says samples where there are 2n + 1 evaluations).
    let (_, t) = run(&reliability(s11(), json!({"method": "taylor"})));
    let spencer = &t["reliability"]["results"][1];
    assert_eq!(spencer["status"], "not_converged");
    assert_eq!(spencer["message"], "taylor_evaluation_failed");
    assert_eq!(
        (spencer["n_valid"].as_u64(), spencer["n_failed"].as_u64()),
        (Some(11), Some(4))
    );
    assert!(
        spencer.get("fos").is_none()
            && spencer.get("beta").is_none()
            && spencer.get("taylor").is_none()
    );
    // E19c.5: which evaluations failed, as many as `n_failed` and with the causes of `failures`; the variable is named unless the
    // evaluation was the one at the values of the model.
    let failed = spencer["failed_evaluations"]
        .as_array()
        .expect("failed_evaluations");
    assert_eq!(failed.len(), 4);
    let in_failures: usize = spencer["failures"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| count_of(&f["count"]))
        .sum();
    assert_eq!(in_failures, 4);
    for e in failed {
        let direction = e["direction"].as_str().unwrap();
        assert!(
            ["model_values", "plus", "minus"].contains(&direction),
            "{e}"
        );
        assert_eq!(
            e.get("variable").is_some(),
            direction != "model_values",
            "{e}"
        );
        assert!(
            e["cause"].as_str().unwrap().starts_with("not_converged: "),
            "{e}"
        );
    }
    assert!(
        t["reliability"]["results"][0]
            .get("failed_evaluations")
            .is_none()
    );
    assert_eq!(t["reliability"]["results"][0]["status"], "converged");
}

#[test]
fn the_codes_of_the_report_come_out_of_the_analysis() {
    // pof_zero_count: variables with a small sd leave every sample above 1.
    let mut calm = v101_row();
    for v in calm["analysis"]["probabilistic"]["variables"]
        .as_array_mut()
        .unwrap()
    {
        v["sd"] = json!(f64_of(&v["sd"]) / 10.0);
    }
    let (_, p) = run(&reliability(
        calm.clone(),
        json!({"method": "monte_carlo", "samples": 300, "seed": 1}),
    ));
    let r = result(&p);
    assert_eq!(r["pof"]["count"], 0);
    assert_eq!(r["pof"]["value"], 0.0);
    assert_eq!(r["pof"]["ci_low"], 0.0);
    assert_eq!(f64_of(&r["pof"]["upper_bound"]), 3.0 / 300.0);
    assert_eq!(r["warnings"], json!(["pof_zero_count"]));
    // variables_without_source: a material variable without `source` (and the code is global, not per method).
    assert_eq!(
        p["warnings"],
        json!([]),
        "all the variables of the row have a source"
    );
    let mut anonymous = calm.clone();
    anonymous["analysis"]["probabilistic"]["variables"][0]
        .as_object_mut()
        .unwrap()
        .remove("source");
    let (_, p) = run(&reliability(anonymous, json!({"method": "taylor"})));
    assert_eq!(p["warnings"], json!(["variables_without_source"]));
    // prob_truncated_variables: a normal cut at μ − σ loses 16 % of the mass.
    let mut cut = calm.clone();
    cut["analysis"]["probabilistic"]["variables"][0]["min"] = json!(18.0 - 0.36);
    let (_, p) = run(&reliability(cut, json!({"method": "taylor"})));
    assert!(
        p["warnings"]
            .as_array()
            .unwrap()
            .contains(&json!("prob_truncated_variables"))
    );
    assert_eq!(p["variables"][0]["truncated"], true);
    assert_eq!(p["variables"][1]["truncated"], false);
    // prob_constant_fos: the only variable is the cohesion of a material under the surface: F is the same in every sample.
    let mut inert = v101_row();
    inert["materials"] = json!([
        inert["materials"][0].clone(),
        {"id": "deep", "name": "Base", "model": "mohr_coulomb", "unit_weight": 22.0, "cohesion": 50.0, "friction_angle": 35.0}
    ]);
    inert["regions"] = json!([
        {"material": "soil", "polygon": [[0.0, 0.0], [0.0, 5.0], [5.0, 5.0], [15.0, 15.0], [20.0, 15.0], [20.0, 0.0]]}
    ]);
    // A region of the second material away from the model, so that it is valid and never touched by the circle.
    inert["regions"].as_array_mut().unwrap().push(json!({"material": "deep", "polygon": [[0.0, -9.0], [0.0, -8.0], [20.0, -8.0], [20.0, -9.0]]}));
    inert["analysis"]["probabilistic"]["variables"] = json!([
        {"id": "c_deep", "target": {"material": "deep", "param": "cohesion"}, "dist": "normal", "sd": 5.0, "source": "inerte"}
    ]);
    let (_, p) = run(&reliability(
        inert,
        json!({"method": "monte_carlo", "samples": 50, "seed": 0}),
    ));
    let r = result(&p);
    assert!(
        r["warnings"]
            .as_array()
            .unwrap()
            .contains(&json!("prob_constant_fos")),
        "{r}"
    );
    assert_eq!(r["fos"]["sd"], 0.0);
    assert!(r["beta"]["normal"].is_null() && r["beta"]["lognormal"].is_null());
}

#[test]
fn search_per_sample_repeats_the_search_and_reports_the_critical_surface_of_the_mean() {
    // F9.4: in `search_per_sample` each sample searches again; the surface of the report is the deterministic critical one.
    let doc = reliability(
        s07(),
        json!({"method": "monte_carlo", "samples": 12, "seed": 5, "mode": "search_per_sample", "store_samples": true}),
    );
    let (report, p) = run(&doc);
    let r = result(&p);
    assert_eq!(p["reliability"]["mode"], "search_per_sample");
    assert_eq!(
        serde_json::to_value(&report.results[0].surface).unwrap(),
        r["surface"]
    );
    assert_eq!(
        (r["n_valid"].as_u64(), r["n_failed"].as_u64()),
        (Some(12), Some(0))
    );
    // The same rows on the fixed circle: the search finds at least as critical a surface in every one.
    let fixed = reliability(
        s07(),
        json!({"method": "monte_carlo", "samples": 12, "seed": 5, "store_samples": true}),
    );
    let (_, q) = run(&fixed);
    let (a, b) = (&r["samples"]["fos"], &result(&q)["samples"]["fos"]);
    for (k, (s, f)) in a
        .as_array()
        .unwrap()
        .iter()
        .zip(b.as_array().unwrap())
        .enumerate()
    {
        assert!(f64_of(s) <= f64_of(f) + 1e-9, "muestra {k}: {s} contra {f}");
    }
}

// ----------------------------------------------------------------------------------------------- E19b: failed samples
//
// E19b.1-3 (`briefs/09_CONTRATOS_M2.md`, evidence `docs/m2/exploracion/X51.md`): with failed samples a Monte Carlo or LHS
// method also reports `pof.bounds = {low, high}`, `failures_seen_by` (what the other methods give in the failed samples
// of this one) and the warning `pof_failed_sensitive`. Without failures none of the three is serialized.

/// The rajo of the verification case `MIN-rajo-napa-kh-lhs`: Hoek-Brown with a piezometric line and `kh`, Bishop and
/// Spencer on the same circle, LHS with 2000 samples and seed 0 (Spencer: 232 failed with `no_lambda_root`).
fn rajo_lhs() -> Value {
    read_json("verification/prob/cases/MIN-rajo-napa-kh-lhs.json")["model"].clone()
}

fn count_of(v: &Value) -> usize {
    v.as_u64().unwrap_or_else(|| panic!("no es un entero: {v}")) as usize
}

fn has_warning(method: &Value, code: &str) -> bool {
    method["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .any(|w| w == code)
}

/// The synthetic input of `reliability_stats`: `n_valid` valid samples (the first `below` of them under 1, the rest
/// over) followed by `n_failed` failed ones.
fn synthetic(n_valid: usize, below: usize, n_failed: usize) -> Value {
    let f: Vec<Option<f64>> = (0..n_valid)
        .map(|k| {
            Some(if k < below {
                0.9
            } else {
                1.2 + k as f64 * 1e-3
            })
        })
        .chain((0..n_failed).map(|_| None))
        .collect();
    let causes: Vec<Option<FailureCause>> = (0..n_valid)
        .map(|_| None)
        .chain(
            (0..n_failed).map(|_| Some((SolveStatus::NotConverged, "no_lambda_root".to_string()))),
        )
        .collect();
    let x: Vec<Vec<f64>> = (0..f.len()).map(|k| vec![k as f64]).collect();
    let variables = vec![variable(0)];
    let out = reliability_stats(
        MethodKind::Spencer,
        surface(),
        &f,
        &causes,
        &x,
        &variables,
        false,
    );
    serde_json::to_value(out).unwrap()
}

#[test]
fn pof_bounds_count_the_failed_samples_as_safe_and_as_failures() {
    // E19b.1: low = #(F < 1)/N and high = (#(F < 1) + n_failed)/N, with N the requested samples (valid + failed); the
    // primary PoF is still the count over the valid ones.
    let out = synthetic(180, 18, 20);
    let pof = &out["pof"];
    assert_eq!(count_of(&pof["count"]), 18);
    assert_eq!(f64_of(&pof["value"]), 18.0 / 180.0);
    assert_eq!(f64_of(&pof["bounds"]["low"]), 18.0 / 200.0);
    assert_eq!(f64_of(&pof["bounds"]["high"]), 38.0 / 200.0);
    // Without failed samples the field is not serialized.
    let clean = synthetic(200, 18, 0);
    assert!(clean["pof"].get("bounds").is_none(), "{}", clean["pof"]);
    assert!(
        !has_warning(&clean, "pof_failed_sensitive"),
        "{:?}",
        clean["warnings"]
    );
}

#[test]
fn pof_failed_sensitive_is_when_counting_the_failed_as_failures_could_double_the_pof() {
    // E19b.3: n_failed > 0 and bounds.high >= 2·pof (or pof = 0).
    // 18 of 180 valid, 20 failed: pof 0.1, high 0.19 < 0.2 -> bounds, but no warning.
    let below = synthetic(180, 18, 20);
    assert!(below["pof"].get("bounds").is_some());
    assert!(
        !has_warning(&below, "pof_failed_sensitive"),
        "{:?}",
        below["warnings"]
    );
    // 18 of 180 valid, 30 failed: pof 0.1, high 48/210 = 0.2286 >= 0.2.
    let over = synthetic(180, 18, 30);
    assert!(
        has_warning(&over, "pof_failed_sensitive"),
        "{:?}",
        over["warnings"]
    );
    // 10 of 100 valid, 100 failed: pof 0.1, high 110/200 = 0.55.
    let edge = synthetic(100, 10, 100);
    assert!(has_warning(&edge, "pof_failed_sensitive"));
    // pof = 0 with failures: the warning, whatever the number of failed ones; the bounds are 0 and n_failed/N.
    let zero = synthetic(298, 0, 2);
    assert_eq!(f64_of(&zero["pof"]["bounds"]["low"]), 0.0);
    assert_eq!(f64_of(&zero["pof"]["bounds"]["high"]), 2.0 / 300.0);
    assert!(
        has_warning(&zero, "pof_failed_sensitive"),
        "{:?}",
        zero["warnings"]
    );
    assert!(
        has_warning(&zero, "pof_zero_count"),
        "{:?}",
        zero["warnings"]
    );
}

#[test]
fn the_rajo_of_the_pit_has_bounds_failures_seen_by_and_the_warning_in_spencer_only() {
    // E19b (the evidence X51): the same 2000 LHS samples and the same circle. Bishop: 2000 valid, PoF 41/2000. Spencer:
    // 1768 valid and 232 failed (`no_lambda_root`), PoF 14/1768; counting the failed ones as failures it is 246/2000.
    let mut doc = rajo_lhs();
    doc["analysis"]["probabilistic"]["reliability"]["store_samples"] = json!(true);
    let (_, p) = run(&doc);
    let results = p["reliability"]["results"].as_array().unwrap();
    let (bishop, spencer) = (&results[0], &results[1]);
    assert_eq!(
        (bishop["method"].as_str(), spencer["method"].as_str()),
        (Some("bishop"), Some("spencer"))
    );
    // Bishop: nothing new.
    assert_eq!(count_of(&bishop["n_failed"]), 0);
    assert!(bishop["pof"].get("bounds").is_none());
    assert!(bishop.get("failures_seen_by").is_none());
    assert!(!has_warning(bishop, "pof_failed_sensitive"));
    assert_eq!(count_of(&bishop["pof"]["count"]), 41);
    // Spencer: the bounds, 14/2000 and 246/2000.
    assert_eq!(count_of(&spencer["n_valid"]), 1768);
    assert_eq!(count_of(&spencer["n_failed"]), 232);
    assert_eq!(spencer["failures"][0]["reason"], "no_lambda_root");
    assert_eq!(count_of(&spencer["pof"]["count"]), 14);
    assert_eq!(f64_of(&spencer["pof"]["bounds"]["low"]), 14.0 / 2000.0);
    assert_eq!(f64_of(&spencer["pof"]["bounds"]["high"]), 246.0 / 2000.0);
    assert_eq!(f64_of(&spencer["pof"]["value"]), 14.0 / 1768.0);
    assert!(has_warning(spencer, "pof_failed_sensitive"));
    // failures_seen_by against an independent count over the samples of the two methods.
    let fos = |m: &Value| -> Vec<Option<f64>> {
        m["samples"]["fos"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_f64())
            .collect()
    };
    let (fb, fs) = (fos(bishop), fos(spencer));
    assert_eq!((fb.len(), fs.len()), (2000, 2000));
    let mut converged = 0;
    let mut below_one = 0;
    for (b, s) in fb.iter().zip(&fs) {
        if s.is_none()
            && let Some(b) = b
        {
            converged += 1;
            if *b < 1.0 {
                below_one += 1;
            }
        }
    }
    assert!(converged > 0 && below_one > 0, "{converged} {below_one}");
    let seen = spencer["failures_seen_by"].as_array().unwrap();
    assert_eq!(seen.len(), 1, "{seen:?}");
    assert_eq!(seen[0]["method"], "bishop");
    assert_eq!(count_of(&seen[0]["n_converged"]), converged);
    assert_eq!(count_of(&seen[0]["n_below_one"]), below_one);
    // It is the whole set of keys: nothing else is in the object.
    assert_eq!(seen[0].as_object().unwrap().len(), 3);
    eprintln!(
        "E19b rajo: spencer n_failed 232, bounds 14/2000 = {:.4} and 246/2000 = {:.4}; failures_seen_by bishop: \
         {converged} converged, {below_one} below one; bishop pof {:.4}, spencer pof {:.4}",
        14.0 / 2000.0,
        246.0 / 2000.0,
        f64_of(&bishop["pof"]["value"]),
        f64_of(&spencer["pof"]["value"]),
    );
}

#[test]
fn a_pof_of_zero_with_failed_samples_has_the_bounds_the_warning_and_the_note() {
    // s11: Spencer does not converge in 208 of 300 samples and none of the 92 valid ones has F < 1: pof = 0,
    // bounds 0 and 208/300, the warning and the note of the zero count.
    let (_, p) = run(&s11());
    let results = p["reliability"]["results"].as_array().unwrap();
    let (bishop, spencer) = (&results[0], &results[1]);
    assert_eq!(count_of(&spencer["pof"]["count"]), 0);
    assert_eq!(f64_of(&spencer["pof"]["value"]), 0.0);
    assert_eq!(f64_of(&spencer["pof"]["bounds"]["low"]), 0.0);
    assert_eq!(f64_of(&spencer["pof"]["bounds"]["high"]), 208.0 / 300.0);
    assert!(has_warning(spencer, "pof_failed_sensitive"));
    assert!(has_warning(spencer, "pof_zero_count"));
    // The other method converges in every one of those samples.
    let seen = spencer["failures_seen_by"].as_array().unwrap();
    assert_eq!(seen.len(), 1);
    assert_eq!(seen[0]["method"], "bishop");
    assert_eq!(count_of(&seen[0]["n_converged"]), 208);
    assert!(count_of(&seen[0]["n_below_one"]) <= 208);
    // Bishop has no failed samples: none of the three.
    assert!(bishop["pof"].get("bounds").is_none());
    assert!(bishop.get("failures_seen_by").is_none());
    assert!(!has_warning(bishop, "pof_failed_sensitive"));
}

#[test]
fn without_failed_samples_the_new_fields_are_absent() {
    // E19b.1-2: no failures, nothing new in the output (byte for byte), with one method and with two.
    let doc = reliability(
        s07(),
        json!({"method": "monte_carlo", "samples": 200, "seed": 3}),
    );
    let (_, p) = run(&doc);
    let r = result(&p);
    assert_eq!(count_of(&r["n_failed"]), 0);
    assert!(r["pof"].get("bounds").is_none(), "{}", r["pof"]);
    assert!(r.get("failures_seen_by").is_none());
    assert!(!has_warning(r, "pof_failed_sensitive"));
    // Two methods, no failures in any: the same.
    let mut two = slope_with_water(false);
    two["analysis"]["methods"] = json!(["bishop", "spencer"]);
    let (_, q) = run(&reliability(
        two,
        json!({"method": "monte_carlo", "samples": 200, "seed": 3}),
    ));
    for m in q["reliability"]["results"].as_array().unwrap() {
        if count_of(&m["n_failed"]) == 0 {
            assert!(m["pof"].get("bounds").is_none());
            assert!(m.get("failures_seen_by").is_none());
        }
    }
    // Taylor: no bounds, no failures_seen_by (it has no PoF by count).
    let (_, t) = run(&reliability(s11(), json!({"method": "taylor"})));
    for m in t["reliability"]["results"].as_array().unwrap() {
        assert!(m.get("pof").is_none());
        assert!(m.get("failures_seen_by").is_none());
        assert!(!has_warning(m, "pof_failed_sensitive"));
    }
}

#[test]
fn a_single_method_with_failed_samples_has_bounds_but_no_failures_seen_by() {
    // E19b.2: with only one method there is nobody else to look at the failed samples.
    let mut doc = rajo_lhs();
    doc["analysis"]["methods"] = json!(["spencer"]);
    let (_, p) = run(&doc);
    let spencer = result(&p);
    assert_eq!(count_of(&spencer["n_failed"]), 232);
    assert_eq!(f64_of(&spencer["pof"]["bounds"]["high"]), 246.0 / 2000.0);
    assert!(spencer.get("failures_seen_by").is_none());
    assert!(has_warning(spencer, "pof_failed_sensitive"));
}

#[test]
fn failures_seen_by_is_the_reference_in_every_vector() {
    // E19b.2, `ref_prob.failures_seen_by`: integers, exact.
    let v = vectors();
    let cases = v["failures_seen_by"].as_array().expect("failures_seen_by");
    assert!(cases.len() >= 4, "sin vectores un éxito vacío no cuenta");
    let mut with_entries = 0;
    for c in cases {
        let name = c["name"].as_str().unwrap();
        let methods: Vec<MethodKind> = c["methods"]
            .as_array()
            .unwrap()
            .iter()
            .map(|m| match m.as_str().unwrap() {
                "bishop" => MethodKind::Bishop,
                "spencer" => MethodKind::Spencer,
                "janbu_simplified" => MethodKind::JanbuSimplified,
                other => panic!("método {other}"),
            })
            .collect();
        let columns: Vec<SampleColumn> = c["columns"]
            .as_array()
            .unwrap()
            .iter()
            .map(|col| {
                (
                    col.as_array().unwrap().iter().map(opt).collect(),
                    Vec::new(),
                )
            })
            .collect();
        for (i, expected) in c["expected"].as_array().unwrap().iter().enumerate() {
            let got = ogs_core::prob::run::failures_seen_by(i, &methods, &columns);
            let got = serde_json::to_value(&got).unwrap();
            assert_eq!(&got, expected, "{name}, método {i}");
            with_entries += expected.as_array().unwrap().len();
        }
    }
    assert!(with_entries >= 6, "{with_entries}");
}

#[test]
fn the_reason_of_a_state_is_the_first_warning_that_is_not_a_note_before_it() {
    // E19b.4, `ref_prob.status_reason`: `warnings[0]` was `truncated_mass` in the rajo (X51); the reason of the state is
    // the first warning that is not one of the notes that the engine writes before it.
    let v = vectors();
    let cases = v["status_reason"].as_array().expect("status_reason");
    assert!(cases.len() >= 9, "sin vectores un éxito vacío no cuenta");
    for c in cases {
        let warnings: Vec<String> = c[0]
            .as_array()
            .unwrap()
            .iter()
            .map(|w| w.as_str().unwrap().to_string())
            .collect();
        assert_eq!(
            ogs_core::prob::run::status_reason(&warnings),
            c[1].as_str().unwrap(),
            "{warnings:?}"
        );
    }
}

// ======================================================================================================================
// E19c.2 and E19c.5 (R-N-01, R-N-04, R-N-06): Taylor is the method of Duncan (2000), evaluated at the values of the model,
// and says so; the warning `taylor_not_at_mean`; and the state of a Taylor with a failed evaluation.
// ======================================================================================================================

/// The homogeneous undrained slope of the review (lens N): V001's geometry, `Su = 50`, a fixed circle and Bishop.
fn lens() -> Value {
    let mut doc = read_json("verification/cases/V001.json")["model"].clone();
    doc["version"] = json!("0.9");
    doc["materials"] = json!([{"id": "soil", "name": "soil", "model": "undrained", "unit_weight": 18.82, "undrained_strength": 50}]);
    let a = doc["analysis"].as_object_mut().unwrap();
    a.remove("search");
    a.insert(
        "surface".into(),
        json!({"type": "circle", "xc": 24.499, "yc": 50.278, "r": 35.906}),
    );
    a.insert("methods".into(), json!(["bishop"]));
    a.insert("tolerance".into(), json!(1e-9));
    doc
}

/// `lens()` with one variable on `Su` and Taylor.
fn lens_taylor(variable: Value) -> Value {
    let mut doc = lens();
    let mut v = json!({"id": "su", "target": {"material": "soil", "param": "undrained_strength"}, "source": "prueba sintetica"});
    for (k, val) in variable.as_object().unwrap() {
        v[k] = val.clone();
    }
    doc["analysis"]["probabilistic"] =
        json!({"variables": [v], "reliability": {"method": "taylor"}});
    doc
}

#[test]
fn taylor_labels_its_center_as_the_fos_at_the_model_values_and_monte_carlo_keeps_the_mean() {
    let (_, p) = run(&reliability(s07(), json!({"method": "taylor"})));
    let r = result(&p);
    let center = f64_of(&r["fos"]["at_model_values"]);
    assert!(r["fos"].get("mean").is_none(), "{}", r["fos"]);
    assert_eq!(f64_of(&r["taylor"]["fos_at_model_values"]), center);
    assert!(r["taylor"].get("fos_mean").is_none(), "{}", r["taylor"]);
    // Monte Carlo and LHS: `fos.mean`, no `at_model_values`.
    for method in ["monte_carlo", "latin_hypercube"] {
        let (_, p) = run(&reliability(
            s07(),
            json!({"method": method, "samples": 100}),
        ));
        let fos = &result(&p)["fos"];
        assert!(
            fos["mean"].is_number() && fos.get("at_model_values").is_none(),
            "{method}: {fos}"
        );
    }
}

/// R-N-01: Su = 50 ± 10 truncated to [49, 51]. The samples all fail (F ≤ 0.98) but Taylor keeps its nominal σ: the warning says so
/// and names the variable with its effective mean and σ, and the indices are the ones of Duncan (unchanged).
#[test]
fn taylor_warns_when_the_distribution_is_truncated_and_keeps_the_numbers_of_duncan() {
    let (_, p) = run(&lens_taylor(
        json!({"dist": "normal", "sd": 10, "min": 49, "max": 51}),
    ));
    let r = result(&p);
    assert_eq!(r["status"], "converged");
    assert!(has_warning(r, "taylor_not_at_mean"), "{}", r["warnings"]);
    let list = r["taylor"]["not_at_mean"]
        .as_array()
        .expect("the list of the variables");
    assert_eq!(list.len(), 1);
    assert_eq!(list[0]["variable"], "su");
    assert_eq!(f64_of(&list[0]["value"]), 50.0);
    assert_eq!(f64_of(&list[0]["sd"]), 10.0);
    assert!((f64_of(&list[0]["effective_mean"]) - 50.0).abs() < 1e-12);
    assert!((f64_of(&list[0]["effective_sd"]) / 0.576_965_424_154_671_7 - 1.0).abs() < 1e-9);
    // The numbers of Duncan (2000) with the nominal σ, as before: the review measured Φ(−β_N) = 0.5783014410 and Φ(−β_LN) = 0.6158822541.
    let b = &r["beta"];
    assert!(
        (f64_of(&b["pof_normal"]) - 0.578_301_441_042_084_3).abs() < 1e-9,
        "{b}"
    );
    assert!(
        (f64_of(&b["pof_lognormal"]) - 0.615_882_254_149_439_9).abs() < 1e-9,
        "{b}"
    );
}

/// R-N-06: a uniform and a triangular with the value of the model at 50 on [0, 55]: the mean of the distribution is 27.5 and 35.
#[test]
fn taylor_warns_for_an_asymmetric_distribution_and_names_it() {
    for (dist, mean) in [("uniform", 27.5), ("triangular", 35.0)] {
        let (_, p) = run(&lens_taylor(json!({"dist": dist, "min": 0, "max": 55})));
        let r = result(&p);
        assert!(
            has_warning(r, "taylor_not_at_mean"),
            "{dist}: {}",
            r["warnings"]
        );
        let list = r["taylor"]["not_at_mean"].as_array().unwrap();
        assert_eq!(list[0]["variable"], "su", "{dist}");
        assert!(
            (f64_of(&list[0]["effective_mean"]) - mean).abs() < 1e-9,
            "{dist}: {}",
            list[0]
        );
        // Duncan's center is F at the value of the model (50), which is not the mean of F (the review: 0.529 and 0.673).
        assert!(
            (f64_of(&r["fos"]["at_model_values"]) - 0.961_991_698_166_925_5).abs() < 1e-9,
            "{dist}"
        );
    }
}

/// No warning where Taylor is the method of the published rows: normal and lognormal without truncation, or with the cut that the
/// domain of the parameter makes at 5σ or farther.
#[test]
fn taylor_does_not_warn_for_the_symmetric_untruncated_distributions_and_the_published_rows() {
    for variable in [
        json!({"dist": "normal", "sd": 10}),
        json!({"dist": "lognormal", "sd": 20}),
        json!({"dist": "normal", "sd": 10, "min": 0}),
        json!({"dist": "uniform", "min": 40, "max": 60}),
        json!({"dist": "triangular", "min": 40, "max": 50}),
    ] {
        let dist = variable["dist"].as_str().unwrap().to_string();
        let expected = dist == "triangular"; // a triangular with the mode on a limit has the mean at a third of the range
        let (_, p) = run(&lens_taylor(variable));
        let r = result(&p);
        assert_eq!(
            has_warning(r, "taylor_not_at_mean"),
            expected,
            "{dist}: {}",
            r["warnings"]
        );
        assert_eq!(r["taylor"].get("not_at_mean").is_some(), expected, "{dist}");
    }
    // The rows of Taylor of E19a: V101, V022a, V022b and V023 have no warning; V060b has it (φ = 8.5 ± 8.5 cut at 0 loses 15.9 % of the
    // mass) with the β of before (the file of the reference was generated by E19a and its β does not change).
    let rows = [
        ("V101__beta-taylor__bishop__arco41__hw", false),
        (
            "V022a__beta-taylor__bishop__c37.369_42.429_27.429__pD",
            false,
        ),
        (
            "V022b__beta-taylor__bishop__c40.256_29.437_24.437__pD",
            false,
        ),
        (
            "V023__beta-taylor__spencer__c-2.00833_125.03841_167.5129__dun",
            false,
        ),
        (
            "V060b__beta-taylor__bishop__c340.248_283.967_125.967__pD",
            true,
        ),
    ];
    for (stem, warns) in rows {
        let row = read_json(&format!("docs/m2/contrato/c2/filas/{stem}.json"));
        let (_, p) = run(&row["model"]);
        let r = result(&p);
        assert_eq!(
            has_warning(r, "taylor_not_at_mean"),
            warns,
            "{stem}: {}",
            r["warnings"]
        );
        let reference = read_json(&format!("docs/m2/contrato/ref/{stem}.json"));
        let b = &reference["reliability"]["results"][0]["beta"];
        for key in ["normal", "lognormal"] {
            let (got, want) = (f64_of(&r["beta"][key]), f64_of(&b[key]));
            assert!(
                (got - want).abs() <= 1e-12 * want.abs(),
                "{stem}: beta.{key} = {got} against {want}: it does not change with E19c"
            );
        }
    }
}

/// R-N-04: Taylor with a failed evaluation (the minus side of γ takes γsat of 10 below 0 with sd = 15): the state says it was an
/// evaluation of Taylor, keeps the cause and the count, and names the variable and the side. 2 of the 3 evaluations are valid.
#[test]
fn taylor_with_a_failed_evaluation_says_which_one_and_does_not_report_samples() {
    let mut doc = lens();
    doc["materials"][0]["unit_weight_sat"] = json!(10.0);
    doc["analysis"]["probabilistic"] = json!({
        "variables": [{"id": "gamma", "target": {"material": "soil", "param": "unit_weight"}, "dist": "normal", "sd": 15}],
        "reliability": {"method": "taylor"}
    });
    let (_, p) = run(&doc);
    let r = result(&p);
    assert_eq!(r["status"], "not_converged");
    assert_eq!(r["message"], "taylor_evaluation_failed");
    assert_eq!(
        (r["n_valid"].as_u64(), r["n_failed"].as_u64()),
        (Some(2), Some(1))
    );
    assert_eq!(
        r["failures"],
        json!([{"status": "invalid", "reason": "invalid_unit_weight_sat", "count": 1}])
    );
    assert_eq!(
        r["failed_evaluations"],
        json!([{"variable": "gamma", "direction": "minus", "cause": "invalid: invalid_unit_weight_sat"}])
    );
    for absent in ["fos", "beta", "taylor", "pof", "histogram"] {
        assert!(r.get(absent).is_none(), "{absent}: {r}");
    }
}

// ======================================================================================================================
// E19c.4 (R-N-03): `correlation_achieved { pearson, spearman }` in Monte Carlo and LHS with declared correlations.
// ======================================================================================================================

/// The case of the review: c and φ of a Mohr-Coulomb soil truncated to [35, 60] and [18, 35], ρ = −0.9, LHS with 4000 samples.
fn lens_correlated(method: &str, rho: f64, truncated: bool) -> Value {
    let mut doc = lens();
    doc["materials"] = json!([{"id": "soil", "name": "soil", "model": "mohr_coulomb", "unit_weight": 18.82, "cohesion": 40, "friction_angle": 20}]);
    let mut c = json!({"id": "c", "target": {"material": "soil", "param": "cohesion"}, "dist": "normal", "sd": 10});
    let mut phi = json!({"id": "phi", "target": {"material": "soil", "param": "friction_angle"}, "dist": "normal", "sd": 5});
    if truncated {
        c["min"] = json!(35);
        c["max"] = json!(60);
        phi["min"] = json!(18);
        phi["max"] = json!(35);
    }
    doc["analysis"]["probabilistic"] = json!({
        "variables": [c, phi],
        "correlations": [{"a": "c", "b": "phi", "rho": rho}],
        "reliability": {"method": method, "samples": 4000, "seed": 11, "store_samples": true}
    });
    doc
}

#[test]
fn the_lens_case_gives_a_pearson_of_minus_0_84_for_a_rho_of_minus_0_9_with_truncation() {
    // The measure of the review (`cor_True_-0.9_latin_hypercube`): Pearson −0.84056 (and +0.89115 for +0.9). It is the correlation of
    // the values; `rho` is the one of the normal scores, which a truncation changes.
    let (_, p) = run(&lens_correlated("latin_hypercube", -0.9, true));
    let c = &p["reliability"]["correlation_achieved"];
    let pearson = f64_of(&c["pearson"][0][1]);
    assert!((pearson + 0.840_56).abs() < 5e-4, "pearson {pearson}");
    assert_eq!(c["pearson"][0][0], 1.0);
    assert_eq!(c["pearson"][0][1], c["pearson"][1][0]);
    assert!(f64_of(&c["spearman"][0][1]) < -0.8 && f64_of(&c["spearman"][0][1]) > -0.9);
    let (_, p) = run(&lens_correlated("latin_hypercube", 0.9, true));
    assert!(
        (f64_of(&p["reliability"]["correlation_achieved"]["pearson"][0][1]) - 0.891_15).abs()
            < 5e-4
    );
    // Without truncation the values keep the 0.9 (the review: −0.89997 and +0.90002): the two coefficients are the one asked for.
    let (_, p) = run(&lens_correlated("latin_hypercube", -0.9, false));
    let c = &p["reliability"]["correlation_achieved"];
    assert!(
        (f64_of(&c["pearson"][0][1]) + 0.9).abs() < 2e-3,
        "{}",
        c["pearson"][0][1]
    );
    assert!(
        (f64_of(&c["spearman"][0][1]) + 0.9).abs() < 0.02,
        "{}",
        c["spearman"][0][1]
    );
    // The rho of the input is not touched: the matrix of the copula is the one asked for.
    assert_eq!(p["correlation"][0][1], json!(-0.9));
}

#[test]
fn correlation_achieved_is_for_monte_carlo_and_lhs_with_declared_correlations_only() {
    for method in ["monte_carlo", "latin_hypercube"] {
        let (_, p) = run(&lens_correlated(method, -0.5, true));
        let c = &p["reliability"]["correlation_achieved"];
        assert_eq!(c["pearson"].as_array().unwrap().len(), 2, "{method}");
        assert_eq!(c["spearman"].as_array().unwrap().len(), 2, "{method}");
        // without correlations the field is not serialized
        let mut doc = lens_correlated(method, -0.5, true);
        doc["analysis"]["probabilistic"]
            .as_object_mut()
            .unwrap()
            .remove("correlations");
        let (_, p) = run(&doc);
        assert!(
            p["reliability"].get("correlation_achieved").is_none(),
            "{method}"
        );
    }
    // Taylor has no sample: no field either, even with a correlation.
    let mut doc = lens_correlated("taylor", -0.5, true);
    doc["analysis"]["probabilistic"]["reliability"] = json!({"method": "taylor"});
    let (_, p) = run(&doc);
    assert!(p["reliability"].get("correlation_achieved").is_none());
}

/// It is a property of the input: the matrices are over every physical sample, the failed ones included. The rajo has failed samples in
/// Spencer; the matrix is the one of all the `N` rows of `samples.values`, which the test computes by another route (ranks by counting).
#[test]
fn correlation_achieved_is_over_every_sample_the_failed_ones_included() {
    let mut doc = rajo_lhs();
    doc["analysis"]["probabilistic"]["reliability"]["store_samples"] = json!(true);
    let (_, p) = run(&doc);
    let spencer = &p["reliability"]["results"][1];
    assert!(
        count_of(&spencer["n_failed"]) > 0,
        "the rajo needs failed samples"
    );
    let values: Vec<Vec<f64>> = spencer["samples"]["values"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row.as_array().unwrap().iter().map(f64_of).collect())
        .collect();
    assert_eq!(values.len(), count_of(&p["reliability"]["samples"]));
    let n = values[0].len();
    let col = |j: usize| -> Vec<f64> { values.iter().map(|r| r[j]).collect() };
    let pearson = |a: &[f64], b: &[f64]| -> f64 {
        let m = a.len() as f64;
        let (ma, mb) = (a.iter().sum::<f64>() / m, b.iter().sum::<f64>() / m);
        let (mut sab, mut saa, mut sbb) = (0.0, 0.0, 0.0);
        for (x, y) in a.iter().zip(b) {
            sab += (x - ma) * (y - mb);
            saa += (x - ma) * (x - ma);
            sbb += (y - mb) * (y - mb);
        }
        sab / (saa * sbb).sqrt()
    };
    // rank of each value by counting: 1 + #(smaller) + (#(equal) − 1)/2
    let rank = |a: &[f64]| -> Vec<f64> {
        a.iter()
            .map(|x| {
                let smaller = a.iter().filter(|y| *y < x).count() as f64;
                let equal = a.iter().filter(|y| *y == x).count() as f64;
                1.0 + smaller + (equal - 1.0) / 2.0
            })
            .collect()
    };
    let c = &p["reliability"]["correlation_achieved"];
    for a in 0..n {
        for b in (a + 1)..n {
            let (ca, cb) = (col(a), col(b));
            let want_p = pearson(&ca, &cb);
            let want_s = pearson(&rank(&ca), &rank(&cb));
            let (got_p, got_s) = (f64_of(&c["pearson"][a][b]), f64_of(&c["spearman"][a][b]));
            assert!(
                (got_p - want_p).abs() < 1e-12,
                "pearson [{a}][{b}]: {got_p} against {want_p}"
            );
            assert!(
                (got_s - want_s).abs() < 1e-12,
                "spearman [{a}][{b}]: {got_s} against {want_s}"
            );
        }
    }
    // the declared pair (GSI, mi: ρ 0.4) is there and is positive
    assert!(
        c["pearson"]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|row| row.as_array().unwrap())
            .any(|v| f64_of(v) > 0.2 && f64_of(v) < 1.0)
    );
}

// ======================================================================================================================
// E19e (R-F-01, R-F-02): the nominal σ of the triangular is stable, and Taylor warns when the PoF with β normal and with
// β lognormal differ in more than 10 %.
// ======================================================================================================================

/// R-F-01: Su triangular on [49.9999999, 50.0000001] with the mode at 50. The nominal σ cancelled to 0: Taylor gave
/// `fos.sd = 0`, `prob_constant_fos` and no β for a variable that is not constant. Its σ is 4.0824829e-8, the FS is linear in
/// Su (`FS = 0.01923983396333851·Su`) and so σ_F = 0.01923983396333851·σ.
#[test]
fn taylor_of_a_triangular_in_a_narrow_window_has_the_standard_deviation_of_the_distribution() {
    let (_, p) = run(&lens_taylor(
        json!({"dist": "triangular", "min": 49.9999999, "max": 50.0000001}),
    ));
    let r = result(&p);
    assert_eq!(r["status"], "converged");
    assert!(!has_warning(r, "prob_constant_fos"), "{}", r["warnings"]);
    let sd = f64_of(&r["fos"]["sd"]);
    let want = 0.019_239_833_963_338_51 * 4.082_482_952_346_923e-8;
    assert!(
        (sd / want - 1.0).abs() < 1e-3,
        "fos.sd {sd:e} against {want:e}"
    );
    assert!(r["beta"]["normal"].is_number(), "{}", r["beta"]);
}

/// R-F-02: lognormal Su with CV 0.5 and 0.99 (the lens): Φ(−β_N) and Φ(−β_LN) differ by 15 % and 24 %, and Taylor says so.
/// The normal and V022a/b and V023 do not trigger it.
#[test]
fn taylor_warns_when_the_pof_depends_on_the_assumed_distribution_of_the_fos() {
    for (sd, pn, pl) in [
        (25.0, 0.531_491_650_582_470_9, 0.624_841_160_280_952),
        (49.5, 0.515_917_202_427_339_4, 0.677_294_246_674_693_1),
    ] {
        let (_, p) = run(&lens_taylor(json!({"dist": "lognormal", "sd": sd})));
        let r = result(&p);
        assert!(
            has_warning(r, "taylor_distribution_sensitive"),
            "sd {sd}: {} {}",
            r["warnings"],
            r["beta"]
        );
        let b = &r["beta"];
        assert!((f64_of(&b["pof_normal"]) - pn).abs() < 2e-4, "{b}");
        assert!((f64_of(&b["pof_lognormal"]) - pl).abs() < 2e-4, "{b}");
        assert!(
            !has_warning(r, "taylor_not_at_mean"),
            "an untruncated lognormal is at its mean"
        );
    }
    // Normal with a CV of 0.2: both PoF are 0.4 (the same). No warning.
    let (_, p) = run(&lens_taylor(json!({"dist": "normal", "sd": 10})));
    assert!(!has_warning(result(&p), "taylor_distribution_sensitive"));
    // Monte Carlo and LHS: the PoF by count is the main one, the warning does not apply.
    for method in ["monte_carlo", "latin_hypercube"] {
        let mut doc = lens_taylor(json!({"dist": "lognormal", "sd": 25}));
        doc["analysis"]["probabilistic"]["reliability"] = json!({"method": method, "samples": 200});
        let (_, p) = run(&doc);
        assert!(!has_warning(result(&p), "taylor_distribution_sensitive"));
    }
    // The rows of Taylor of E19a: the warning changes no figure. V101 (Su lognormal, PoF 1.9 % against 1.0 %) and V060b
    // (φ = 8.5 ± 8.5 cut at 0, 1.85 % against 0.04 %) trigger it; V022a, V022b and V023 do not.
    for (stem, warns) in [
        ("V101__beta-taylor__bishop__arco41__hw", true),
        (
            "V022a__beta-taylor__bishop__c37.369_42.429_27.429__pD",
            false,
        ),
        (
            "V022b__beta-taylor__bishop__c40.256_29.437_24.437__pD",
            false,
        ),
        (
            "V023__beta-taylor__spencer__c-2.00833_125.03841_167.5129__dun",
            false,
        ),
        (
            "V060b__beta-taylor__bishop__c340.248_283.967_125.967__pD",
            true,
        ),
    ] {
        let row = read_json(&format!("docs/m2/contrato/c2/filas/{stem}.json"));
        let (_, p) = run(&row["model"]);
        assert_eq!(
            has_warning(result(&p), "taylor_distribution_sensitive"),
            warns,
            "{stem}: {}",
            result(&p)["beta"]
        );
    }
}
