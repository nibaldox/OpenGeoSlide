//! E19c.3 (`briefs/09_CONTRATOS_M2.md`, R-N-02 of `docs/reviews/RM2_N.md`): the effective mean and standard deviation of
//! every truncated marginal against an **independent** high-precision reference.
//!
//! `tests/data/m2/moments_hp.json` is written by `tests/data/m2/gen_moments_hp.py` with no code of the product in it:
//! exact rationals for `uniform` and `triangular`, adaptive Gauss-Kronrod quadrature centred on the window for `normal`
//! and `lognormal` (and, with `--mpmath`, the closed formulas at 400 digits, which agree with it to 2e-11). The cases cover
//! the four marginals in windows of relative width 1e-2 to 1e-7 (and wider ones), tails up to `|z| = 30`, one-sided
//! windows, supports of 1e-9 and supports that the domain of the parameter cuts. The criterion is the one of E19c.3: the
//! mean to a relative 1e-9 (relative to `max(|mean|, sd)`: a window centred on 0 has a mean of almost 0) and the standard
//! deviation to a relative 1e-6.
//!
//! The reference of `ref_prob.py` (bit by bit, ≤ 4 ulp) is in `m2_sample.rs`; this file proves that both are right.

use ogs_core::model::{ProbDist, ProbTarget};
use ogs_core::prob::ProbParam;
use ogs_core::prob::sample::{GL_W, GL_X, Variable, lognormal_params};
use serde_json::Value;

const MOMENTS: &str = include_str!("data/m2/moments_hp.json");

fn f64_of(hex: &str) -> f64 {
    assert_eq!(hex.len(), 16, "a vector of one f64");
    f64::from_bits(u64::from_str_radix(hex, 16).expect("hexadecimal"))
}

fn opt(case: &Value, key: &str) -> Option<f64> {
    case.get(key).and_then(Value::as_str).map(f64_of)
}

/// The variable of a case, prepared as `prob::validate` does (`Variable::new` and `prepare`).
fn variable_of(case: &Value) -> Variable {
    let param_name = case["param"].as_str().unwrap();
    let (param, target) = match param_name {
        "piezometric_shift" => (
            ProbParam::PiezometricShift,
            ProbTarget {
                material: None,
                param: None,
                water: Some("piezometric_shift".into()),
                seismic: None,
                piezometric: None,
            },
        ),
        "kh" => (
            ProbParam::Kh,
            ProbTarget {
                material: None,
                param: None,
                water: None,
                seismic: Some("kh".into()),
                piezometric: None,
            },
        ),
        name => (
            ProbParam::from_material_name(name).expect("a material parameter"),
            ProbTarget {
                material: Some("m".into()),
                param: Some(name.into()),
                water: None,
                seismic: None,
                piezometric: None,
            },
        ),
    };
    let dist = match case["dist"].as_str().unwrap() {
        "normal" => ProbDist::Normal,
        "lognormal" => ProbDist::Lognormal,
        "uniform" => ProbDist::Uniform,
        "triangular" => ProbDist::Triangular,
        other => panic!("distribution {other}"),
    };
    let value = f64_of(case["value"].as_str().unwrap());
    let mut v = Variable::new(
        "v".into(),
        0,
        target,
        param,
        dist,
        value,
        (opt(case, "sd"), opt(case, "min"), opt(case, "max")),
        None,
    );
    v.prepare();
    v
}

/// Mean (relative to `max(|mean|, sd)`) and sd (relative) errors of the engine against the reference of a case.
fn errors(case: &Value) -> (f64, f64, f64, f64) {
    let (want_m, want_s) = (
        f64_of(case["mean"].as_str().unwrap()),
        f64_of(case["sd_eff"].as_str().unwrap()),
    );
    let (got_m, got_s) = variable_of(case).effective_moments();
    let em = (got_m - want_m).abs() / want_m.abs().max(want_s);
    let es = (got_s - want_s).abs() / want_s;
    (em, es, got_s, want_s)
}

#[test]
fn the_effective_moments_agree_with_the_independent_reference_in_every_window() {
    let root: Value = serde_json::from_str(MOMENTS).expect("moments_hp.json");
    let mean_rel = root["mean_rel"].as_f64().unwrap();
    let sd_rel = root["sd_rel"].as_f64().unwrap();
    assert!(
        (mean_rel, sd_rel) == (1e-9, 1e-6),
        "the tolerances of E19c.3"
    );
    let cases = root["cases"].as_array().unwrap();
    assert!(cases.len() > 1000, "{} cases", cases.len());
    let mut bad = Vec::new();
    let (mut worst_m, mut worst_s) = (0.0_f64, 0.0_f64);
    for case in cases {
        let (em, es, got_s, want_s) = errors(case);
        worst_m = worst_m.max(em);
        worst_s = worst_s.max(es);
        // a NaN is a failure too (`!(x <= tol)`)
        if !(em <= mean_rel && es <= sd_rel) {
            bad.push(format!(
                "{}: mean error {em:.2e}, sd error {es:.2e} (sd {got_s:e} against {want_s:e})",
                case["name"].as_str().unwrap()
            ));
        }
    }
    println!(
        "{} windows: worst mean error {worst_m:.2e} (limit {mean_rel:e}), worst sd error {worst_s:.2e} (limit {sd_rel:e})",
        cases.len()
    );
    assert!(
        bad.is_empty(),
        "{} of {} windows outside the tolerance, the first ones:\n{}",
        bad.len(),
        cases.len(),
        bad.iter().take(12).cloned().collect::<Vec<_>>().join("\n")
    );
}

/// Every marginal has a case in the narrow windows of the review (the lens' `[49.99999, 50.00001]`) and in the far tails.
#[test]
fn the_reference_covers_the_four_marginals_narrow_windows_and_the_tails() {
    let root: Value = serde_json::from_str(MOMENTS).unwrap();
    let cases = root["cases"].as_array().unwrap();
    for dist in ["normal", "lognormal", "uniform", "triangular"] {
        let n = cases.iter().filter(|c| c["dist"] == dist).count();
        assert!(n >= 5, "{dist}: only {n} cases");
    }
    for name in [
        "normal lens [49.99999, 50.00001]",
        "lognormal lens [49.99999, 50.00001]",
    ] {
        assert!(cases.iter().any(|c| c["name"] == name), "{name}");
    }
    let tail = |dist: &str| {
        cases
            .iter()
            .filter(|c| c["dist"] == dist && c["name"].as_str().unwrap().contains("c=30"))
            .count()
    };
    assert!(tail("normal") >= 10 && tail("lognormal") >= 10);
}

// ---------------------------------------------------------------------------- the lens' windows, by closed form

fn su(dist: ProbDist, sd: Option<f64>, min: f64, max: f64) -> Variable {
    let target = ProbTarget {
        material: Some("soil".into()),
        param: Some("undrained_strength".into()),
        water: None,
        seismic: None,
        piezometric: None,
    };
    let mut v = Variable::new(
        "su".into(),
        0,
        target,
        ProbParam::UndrainedStrength,
        dist,
        50.0,
        (sd, Some(min), Some(max)),
        None,
    );
    v.prepare();
    v
}

/// R-N-02: the four marginals in `[49.99999, 50.00001]`. Each one used to give a standard deviation that was wrong by
/// orders of magnitude (normal 6.3e-5, lognormal 0, triangular 4.47) while the samples have 5.8e-6.
#[test]
fn the_narrow_window_of_the_review_gives_the_standard_deviation_of_the_window() {
    let (lo, hi) = (49.99999, 50.00001);
    let width = hi - lo;
    // uniform: width/√12; the three others are almost uniform on a window of 1e-7 of the sd
    let uniform = su(ProbDist::Uniform, None, lo, hi).effective_moments();
    assert!(
        (uniform.0 - 50.0).abs() < 1e-12
            && (uniform.1 / (width / 12.0_f64.sqrt()) - 1.0).abs() < 1e-12
    );
    for (dist, sd) in [
        (ProbDist::Normal, Some(10.0)),
        (ProbDist::Lognormal, Some(20.0)),
    ] {
        let (m, s) = su(dist, sd, lo, hi).effective_moments();
        assert!((m - 50.0).abs() < 1e-9, "{dist:?}: mean {m}");
        // the density is flat to 1e-6 over the window: sd = width/√12 to 1e-5 relative
        assert!(
            (s / (width / 12.0_f64.sqrt()) - 1.0).abs() < 1e-5,
            "{dist:?}: sd {s:e}, width/√12 = {:e}",
            width / 12.0_f64.sqrt()
        );
    }
    // triangular (49.99999, 50, 50.00001): sd = width/√24 (the sd of the symmetric triangle of base `width`)
    let (m, s) = su(ProbDist::Triangular, None, lo, hi).effective_moments();
    assert!((m - 50.0).abs() < 1e-12, "mean {m}");
    assert!(
        (s / (width / 24.0_f64.sqrt()) - 1.0).abs() < 1e-6,
        "sd {s:e}, width/√24 = {:e}",
        width / 24.0_f64.sqrt()
    );
}

/// R-N-01 / R-N-06: the effective moments of the cases of the lens that `taylor_not_at_mean` is built on.
#[test]
fn the_asymmetric_and_the_truncated_cases_of_the_review_have_their_exact_moments() {
    // uniform [0, 55]: mean 27.5, sd 55/√12
    let (m, s) = su(ProbDist::Uniform, None, 0.0, 55.0).effective_moments();
    assert!((m - 27.5).abs() < 1e-12 && (s - 55.0 / 12.0_f64.sqrt()).abs() < 1e-12);
    // triangular (0, 50, 55): mean (0 + 50 + 55)/3 = 35, var = (a²+b²+c²−ab−ac−bc)/18
    let (m, s) = su(ProbDist::Triangular, None, 0.0, 55.0).effective_moments();
    assert!((m - 35.0).abs() < 1e-12, "{m}");
    let var = (0.0 + 55.0 * 55.0 + 50.0 * 50.0 - 0.0 - 0.0 - 55.0 * 50.0) / 18.0;
    assert!((s - f64::sqrt(var)).abs() < 1e-12, "{s}");
    // normal 50 ± 10 on [49, 51] (z in ±0.1): sd = 10·√(1 − 2·0.1·φ(0.1)/(2Φ(0.1) − 1)) = 0.576965424154671697 (mpmath, 60
    // digits; the closed form in doubles keeps 3 digits here). The old code reported Φ(−β) of 0.578 for a truncation
    // that leaves a sd of 0.577: R-N-01 is about what Taylor does with it, this is about the number that is printed.
    let (m, s) = su(ProbDist::Normal, Some(10.0), 49.0, 51.0).effective_moments();
    assert!((m - 50.0).abs() < 1e-12, "{m}");
    assert!(
        (s / 0.576_965_424_154_671_7 - 1.0).abs() < 1e-12,
        "sd {s} against 0.5769654241546717"
    );
}

// ------------------------------------------------------------------------------------ the quadrature rule itself

/// The 24-point Gauss-Legendre rule is exact for the monomials up to degree 47: `∫₋₁¹ xᵏ dx = 2/(k + 1)` (even `k`) or 0.
#[test]
fn the_gauss_legendre_rule_integrates_every_monomial_up_to_degree_47_exactly() {
    let sum: f64 = GL_W.iter().sum();
    assert!((sum - 2.0).abs() < 4e-16, "sum of the weights {sum}");
    for k in 0..48_i32 {
        let got: f64 = GL_X.iter().zip(GL_W).map(|(&x, w)| w * x.powi(k)).sum();
        let want = if k % 2 == 0 {
            2.0 / f64::from(k + 1)
        } else {
            0.0
        };
        assert!((got - want).abs() < 1e-15, "x^{k}: {got} against {want}");
    }
    // ascending, symmetric
    assert!(GL_X.windows(2).all(|w| w[0] < w[1]));
    for i in 0..12 {
        assert_eq!(GL_X[i], -GL_X[23 - i]);
        assert_eq!(GL_W[i], GL_W[23 - i]);
    }
}

// ------------------------------------------------------------------------ E19c.6: the lognormal with an extreme CV

fn lognormal(value: f64, sd: f64) -> Variable {
    let target = ProbTarget {
        material: Some("m".into()),
        param: Some("cohesion".into()),
        water: None,
        seismic: None,
        piezometric: None,
    };
    let mut v = Variable::new(
        "v".into(),
        0,
        target,
        ProbParam::Cohesion,
        ProbDist::Lognormal,
        value,
        (Some(sd), None, None),
        None,
    );
    v.prepare();
    v
}

/// R-N-05: `q² = (sd/mean)²` overflows from `q = 1.3e154` and the logarithm had `s = ∞`, `μ = −∞` and samples of 0 for a positive
/// distribution. The parameters are those of `decimal` at 80 digits for CV from 1e-8 to 1e160 and three means.
#[test]
fn the_parameters_of_the_logarithm_do_not_overflow_for_a_cv_from_1e_8_to_1e160() {
    let root: Value = serde_json::from_str(MOMENTS).unwrap();
    let pairs = root["lognormal_params"].as_array().unwrap();
    assert!(pairs.len() >= 50, "{} pairs", pairs.len());
    let (mut worst_mu, mut worst_s) = (0.0_f64, 0.0_f64);
    for p in pairs {
        let (value, sd) = (
            f64_of(p["value"].as_str().unwrap()),
            f64_of(p["sd"].as_str().unwrap()),
        );
        let (want_mu, want_s) = (
            f64_of(p["mu"].as_str().unwrap()),
            f64_of(p["s"].as_str().unwrap()),
        );
        let (mu, s) = lognormal_params(value, sd)
            .unwrap_or_else(|| panic!("mean {value}, sd {sd:e}: no parameters"));
        // μ = ln(mean) − s²/2 is a difference: the error is relative to the larger term
        let em = (mu - want_mu).abs()
            / want_mu
                .abs()
                .max(value.ln().abs())
                .max(want_s * want_s / 2.0);
        let es = (s - want_s).abs() / want_s;
        worst_mu = worst_mu.max(em);
        worst_s = worst_s.max(es);
        assert!(
            em < 1e-14 && es < 1e-14,
            "mean {value}, sd {sd:e}: μ {mu} against {want_mu}, s {s} against {want_s}"
        );
        // the prepared variable has the same pair and a finite, positive median
        let v = lognormal(value, sd);
        assert_eq!((v.mu_ln, v.sig_ln), (mu, s));
        let median = v.ppf(0.5);
        assert!(
            median.is_finite() && median > 0.0,
            "mean {value}, sd {sd:e}: median {median}"
        );
        // no sample of the central 99.99 % of the distribution is 0 or infinite (the old code had all of them in 0)
        for u in [1e-4, 0.01, 0.5, 0.99, 0.9999] {
            let x = v.ppf(u);
            assert!(
                x.is_finite() && x > 0.0,
                "mean {value}, sd {sd:e}, u {u}: {x:e}"
            );
        }
    }
    println!(
        "{} pairs: worst error of μ {worst_mu:.2e}, of s {worst_s:.2e}",
        pairs.len()
    );
}

/// Below `q = 1e8` the pair is computed as before, bit by bit (`ln1p(q²)`): E19c.6 changes only what overflowed.
#[test]
fn below_q_1e8_the_parameters_are_the_old_ones_bit_by_bit() {
    for (value, sd) in [
        (50.0_f64, 20.0_f64),
        (20.0, 2.0),
        (10.0, 15.0),
        (0.3, 0.3),
        (50.0, 1e-8),
        (1e-3, 9e4),
    ] {
        let q = sd / value;
        let s2 = (q * q).ln_1p();
        let want = (value.ln() - 0.5 * s2, s2.sqrt());
        assert_eq!(lognormal_params(value, sd), Some(want), "{value} {sd}");
    }
}

/// `sd/mean` that overflows is the only way to have no parameter: the pair is refused (`validate` says E-12b).
#[test]
fn a_ratio_that_overflows_has_no_parameters() {
    assert_eq!(lognormal_params(1e-10, 1e308), None);
    assert_eq!(lognormal_params(1e-300, 1e10), None);
    assert!(lognormal_params(50.0, 1e308).is_some());
    assert!(lognormal_params(1e-300, 1e-300).is_some());
    let (mu, s) = lognormal_params(50.0, 1e308).unwrap();
    assert!(
        mu.is_finite() && s.is_finite() && s > 37.0 && s < 38.0,
        "{mu} {s}"
    );
}

// ------------------------------------------------------------------- E19e.1: the nominal sd of the triangular

const TRI_SD: &str = include_str!("data/m2/tri_sd_hp.json");

/// R-F-01: the nominal sd of a triangular, from `a = min − moda`, `b = max − moda` (`σ² = (a² + b² − a·b)/18`), against
/// exact rationals in windows of relative width 1e-2 to 1e-9. The old formula subtracted squares of the order of the
/// value and gave 0 on `[49.9999999, 50.0000001]` (and 0.93 % off at 1e-7).
#[test]
fn the_nominal_sd_of_the_triangular_is_stable_in_narrow_windows() {
    let root: Value = serde_json::from_str(TRI_SD).expect("tri_sd_hp.json");
    let rel = root["rel"].as_f64().unwrap();
    let mut worst = 0.0_f64;
    let mut bad = Vec::new();
    for case in root["cases"].as_array().unwrap() {
        let (lo, mo, hi) = (
            f64_of(case["min"].as_str().unwrap()),
            f64_of(case["moda"].as_str().unwrap()),
            f64_of(case["max"].as_str().unwrap()),
        );
        let want = f64_of(case["sd"].as_str().unwrap());
        let target = ProbTarget {
            material: Some("soil".into()),
            param: Some("undrained_strength".into()),
            water: None,
            seismic: None,
            piezometric: None,
        };
        let mut v = Variable::new(
            "su".into(),
            0,
            target,
            ProbParam::UndrainedStrength,
            ProbDist::Triangular,
            mo,
            (None, Some(lo), Some(hi)),
            None,
        );
        v.prepare();
        let err = (v.sd / want - 1.0).abs();
        worst = worst.max(err);
        if err.is_nan() || err > rel {
            bad.push(format!(
                "{}: nominal sd {:e} against {want:e}",
                case["name"].as_str().unwrap(),
                v.sd
            ));
        }
    }
    println!("worst relative error of the nominal sd: {worst:.2e}");
    assert!(
        bad.is_empty(),
        "{} windows outside 1e-9, the first ones:\n{}",
        bad.len(),
        bad.iter().take(8).cloned().collect::<Vec<_>>().join("\n")
    );
}
