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
//! report of `analyze` calls for the echo of the variables) carry `#[ignore = "requiere M2-E1"]`; the coordinator turns
//! them on at the integration.

use ogs_core::methods::SolveStatus;
use ogs_core::model::{Circle, MethodKind, ProbDist, ProbTarget};
use ogs_core::prob::ProbParam;
use ogs_core::prob::run::{
    FailureCause, Z95, beta_lognormal, beta_normal, histogram30, mean_sd, percentile7,
    pof_from_beta, reliability_stats, se_beta_lognormal, se_beta_normal, se_pof, seq_sum, wilson,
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
    // PROPUESTA §8 (Taylor of V101): F = 1.333916, σF = 0.128404 → β_N 2.6005, β_LN 2.9520, Φ(−β_LN) 0.001579.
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
            (Some(fos.mean), "mean"),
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
