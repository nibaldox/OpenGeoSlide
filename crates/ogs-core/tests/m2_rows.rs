//! M2-0 (`briefs/09_CONTRATOS_M2.md`, E19a.7, E19a.8): the rows of acceptance of the probabilistic analysis, in RED.
//!
//! Each file of `docs/m2/contrato/c2/filas/` (not `BASE_OK.json`, not `INDEX.json`) is one test: it converts nothing, it
//! reads the row (`model` in format v0.9, `criterio`, `cifra_oraculo`, `programs`), runs `analyze` and applies the
//! criteria of E19a.7, in this order (the first step is what is RED while the engine is a skeleton):
//!
//! 1. **`analyze` runs.** With the skeleton of wave 0 it stops at `not yet implemented: M2-E1` (Monte Carlo and LHS reach
//!    the sampling) or `M2-E2` (Taylor reaches the driver). It must never stop in serde: the model of each row is parsed
//!    and validated by the green tests below first.
//! 2. **Identity with the reference (binding, every row).** The engine reproduces `ref_prob.py` with the same seed and
//!    `N`: the same counts (valid, failed, `F < 1`) and `μ`, `σ`, `β` and `Φ(−β)` to 1e-12 relative (1e-15 absolute
//!    near 0). The figures are in `docs/m2/contrato/ref/<row>.json`, one per row, which V1 generates with
//!    `ref_prob.probabilistic(model)` and versions next to the rows; **its format is that function's output**, the shape
//!    of `PROPUESTA.md` §5.2: `reliability.results[0]` has `n_valid`, `n_failed`, `fos.{mean,sd}`, `pof.count` and
//!    `beta.{normal,lognormal,pof_normal,pof_lognormal}` (the others are not compared; in Taylor the center is
//!    `fos.at_model_values`, E19c.2). When the file is missing the test
//!    fails with «falta la referencia de la fila <clave> (la genera V1)».
//! 3. **Taylor (binding):** `β` lognormal (and `Φ(−β)` when the row is a `pf`) to `criterio.tol_rel` (0.5 %) of the oracle
//!    (`taylor_ogs.oraculo`, the value of `criterio.ref`); and, in the rows that have `programs`, the distance of the
//!    value to that range at most `tol_caso`. The band of the published value is informative.
//! 4. **Monte Carlo and LHS against the oracle:** the reference is the mean of the 20 seeds of the oracle
//!    (`criterio.ref`), `|ours − ref| ≤ max(tol_caso, 3·SE_dif)`, `SE_dif = √(SE_ours² + SE_ref²/20)`, with `SE(pof)` by the
//!    binomial and `SE(β)` by the delta method of `PROPUESTA.md` §4 from the samples of the engine (the test runs the
//!    model with `store_samples`). The band of `programs` is binding only where `criterio.banda_programs.vinculante` is
//!    `true`. **V062** (correlation and truncation together, E19a.4): the comparison with the oracle and with `programs`
//!    is informative (it prints); the binding reference is the scheme of F9.2, here the band `criterio.banda_ref_F92`
//!    (measured by C2 with N = 100 000), on top of the identity of step 2.
//!
//! No tolerance is adjusted by hand for a row (E19a.7): a row that fails is held with its cause (`HOLD.json`), not relaxed.

use ogs_core::model::{Model, ReliabilityMethod};
use ogs_core::{analyze, prepare, prob};
use serde_json::Value;
use std::path::{Path, PathBuf};

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn rows_dir() -> PathBuf {
    root().join("docs/m2/contrato/c2/filas")
}

fn ref_dir() -> PathBuf {
    root().join("docs/m2/contrato/ref")
}

fn read_json(path: &Path) -> Value {
    let text = std::fs::read_to_string(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// The row `stem` (the file name without `.json`).
fn row(stem: &str) -> Value {
    read_json(&rows_dir().join(format!("{stem}.json")))
}

/// The model of a row, as the engine reads it (a failure here is serde's, never the stub's).
fn model_of(row: &Value) -> Model {
    serde_json::from_value(row["model"].clone())
        .unwrap_or_else(|e| panic!("el modelo de la fila no coincide con el esquema: {e}"))
}

/// The stems of the files of `filas/` that are rows.
fn row_stems() -> Vec<String> {
    let mut stems: Vec<String> = std::fs::read_dir(rows_dir())
        .expect("docs/m2/contrato/c2/filas")
        .map(|e| e.expect("entry").file_name().to_string_lossy().into_owned())
        .filter(|n| n.ends_with(".json") && n != "BASE_OK.json" && n != "INDEX.json")
        .map(|n| n.trim_end_matches(".json").to_string())
        .collect();
    stems.sort();
    stems
}

fn f(v: &Value, what: &str) -> f64 {
    v.as_f64()
        .unwrap_or_else(|| panic!("{what}: no es un número: {v}"))
}

// ------------------------------------------------------------------------------------------------ statistics

/// `(μ, σ, γ, κ)` of the valid samples: mean, sd (n − 1), skewness and kurtosis (not excess), as `ref_prob._moments`.
fn moments(x: &[f64]) -> (f64, f64, f64, f64) {
    let n = x.len() as f64;
    let mu = x.iter().sum::<f64>() / n;
    let sd = (x.iter().map(|v| (v - mu) * (v - mu)).sum::<f64>() / (n - 1.0)).sqrt();
    let g = x.iter().map(|v| ((v - mu) / sd).powi(3)).sum::<f64>() / n;
    let k = x.iter().map(|v| ((v - mu) / sd).powi(4)).sum::<f64>() / n;
    (mu, sd, g, k)
}

/// `SE(β_N)` by the delta method (`PROPUESTA.md` §4).
fn se_beta_normal(x: &[f64]) -> f64 {
    let (mu, sd, g, k) = moments(x);
    let b = (mu - 1.0) / sd;
    ((1.0 + b * b * (k - 1.0) / 4.0 - b * g).max(0.0) / x.len() as f64).sqrt()
}

/// `SE(β_LN)` by the delta method (`PROPUESTA.md` §4).
fn se_beta_lognormal(x: &[f64]) -> f64 {
    let (mu, sd, g, k) = moments(x);
    let v = sd / mu;
    let s2 = (v * v).ln_1p();
    let dbs = -0.5 * mu.ln() * s2.powf(-1.5) - 0.25 * s2.powf(-0.5);
    let ds_dmu = -2.0 * v * v / (mu * (1.0 + v * v));
    let ds_dsd = 2.0 * v / (mu * (1.0 + v * v));
    let gm = 1.0 / (mu * s2.sqrt()) + dbs * ds_dmu;
    let gs = dbs * ds_dsd;
    let var =
        gm * gm * sd * sd + gs * gs * sd * sd * (k - 1.0) / 4.0 + 2.0 * gm * gs * g * sd * sd / 2.0;
    (var.max(0.0) / x.len() as f64).sqrt()
}

/// Distance from `x` to the interval `[lo, hi]`.
fn distance_to(x: f64, lo: f64, hi: f64) -> f64 {
    if x < lo {
        lo - x
    } else if x > hi {
        x - hi
    } else {
        0.0
    }
}

// ---------------------------------------------------------------------------- identity with the reference

/// `|a − b| ≤ 1e-12·max(|a|, |b|)`, or `≤ 1e-15` near zero (E19a.7).
fn close(a: f64, b: f64) -> bool {
    let d = (a - b).abs();
    d <= 1e-12 * a.abs().max(b.abs()) || d <= 1e-15
}

/// Compares the figures of E19a.7 between the report of the engine and the one of the reference: `(path, kind)` with
/// `kind` `count` (an exact integer) or `real`. A `null` of the reference (no index, with a constant FS) must be `null`.
fn check_identity(ours: &Value, reference: &Value, stem: &str) {
    // E19b: the cause of the failed samples, the bounds of the PoF and `failures_seen_by` are compared too; the lists
    // (`failures`, `failures_seen_by`, `warnings`) exactly.
    const EXACT_JSON: [&str; 4] = [
        "failures",
        "failures_seen_by",
        "warnings",
        "failed_evaluations",
    ];
    // E19c.2: Taylor has `fos.at_model_values` and no `fos.mean`; Monte Carlo and LHS the other way round (a `null` on both sides
    // is the field that the method does not have).
    const FIELDS: [(&str, bool); 12] = [
        ("n_valid", true),
        ("n_failed", true),
        ("pof.count", true),
        ("pof.bounds.low", false),
        ("pof.bounds.high", false),
        ("fos.mean", false),
        ("fos.at_model_values", false),
        ("fos.sd", false),
        ("beta.normal", false),
        ("beta.lognormal", false),
        ("beta.pof_normal", false),
        ("beta.pof_lognormal", false),
    ];
    let pick = |v: &Value, path: &str| -> Value {
        path.split('.').fold(v.clone(), |acc, key| {
            acc.get(key).cloned().unwrap_or(Value::Null)
        })
    };
    // E19c.4: `correlation_achieved` (Pearson and Spearman of the physical samples) is in the reference of every row with declared
    // correlations and in none of the others; the matrices agree to 1e-12 (the reference gives the same bits).
    let (achieved_ours, achieved_ref) = (
        &ours["reliability"]["correlation_achieved"],
        &reference["reliability"]["correlation_achieved"],
    );
    assert_eq!(
        achieved_ours.is_null(),
        achieved_ref.is_null(),
        "{stem}: correlation_achieved"
    );
    for kind in ["pearson", "spearman"] {
        let (a, b) = (&achieved_ours[kind], &achieved_ref[kind]);
        assert_eq!(
            a.as_array().map(Vec::len),
            b.as_array().map(Vec::len),
            "{stem}: correlation_achieved.{kind}"
        );
        for (ra, rb) in a
            .as_array()
            .into_iter()
            .flatten()
            .zip(b.as_array().into_iter().flatten())
        {
            for (x, y) in ra.as_array().unwrap().iter().zip(rb.as_array().unwrap()) {
                let (x, y) = (f(x, kind), f(y, kind));
                assert!(
                    close(x, y),
                    "{stem}: correlation_achieved.{kind} = {x:e} contra {y:e}"
                );
            }
        }
    }
    let (ours, reference) = (
        &ours["reliability"]["results"][0],
        &reference["reliability"]["results"][0],
    );
    // E19c.2: the variables that `taylor_not_at_mean` names, with their effective moments.
    let (list_ours, list_ref) = (
        &ours["taylor"]["not_at_mean"],
        &reference["taylor"]["not_at_mean"],
    );
    assert_eq!(
        list_ours.is_null(),
        list_ref.is_null(),
        "{stem}: taylor.not_at_mean"
    );
    for (a, b) in list_ours
        .as_array()
        .into_iter()
        .flatten()
        .zip(list_ref.as_array().into_iter().flatten())
    {
        assert_eq!(a["variable"], b["variable"], "{stem}: taylor.not_at_mean");
        for key in ["value", "sd", "effective_mean", "effective_sd"] {
            let (x, y) = (f(&a[key], key), f(&b[key], key));
            assert!(
                close(x, y),
                "{stem}: taylor.not_at_mean.{key} = {x:e} contra {y:e}"
            );
        }
    }
    assert!(
        !reference.is_null(),
        "{stem}: la referencia no trae reliability.results[0]"
    );
    for (path, exact) in FIELDS {
        let (a, b) = (pick(ours, path), pick(reference, path));
        match (&a, &b) {
            (Value::Null, Value::Null) => {}
            (Value::Number(x), Value::Number(y)) if exact => assert_eq!(x, y, "{stem}: {path}"),
            (Value::Number(x), Value::Number(y)) => {
                let (x, y) = (x.as_f64().unwrap(), y.as_f64().unwrap());
                assert!(
                    close(x, y),
                    "{stem}: {path} = {x:e} contra {y:e} de la referencia"
                );
            }
            _ => panic!("{stem}: {path} = {a} contra {b} de la referencia"),
        }
    }
    for path in EXACT_JSON {
        assert_eq!(
            pick(ours, path),
            pick(reference, path),
            "{stem}: {path} contra la referencia"
        );
    }
}

// --------------------------------------------------------------------------------------------------- the rows

/// Runs one row: the stub stops it in step 1; once the engine exists, steps 2 to 4 are the criteria of E19a.7.
fn check_row(stem: &str) {
    let row = row(stem);
    let mut model = model_of(&row);
    let method = model
        .analysis
        .probabilistic
        .as_ref()
        .unwrap()
        .reliability
        .as_ref()
        .unwrap()
        .method;
    let sampled = method != ReliabilityMethod::Taylor;
    if sampled {
        // The samples give the SE of `β` (delta method); keeping them changes nothing else of the report.
        model
            .analysis
            .probabilistic
            .as_mut()
            .unwrap()
            .reliability
            .as_mut()
            .unwrap()
            .store_samples = Some(true);
    }

    // 1. the engine runs
    let report = analyze(&model).unwrap_or_else(|e| panic!("{stem}: {e}"));
    let probabilistic = serde_json::to_value(
        report
            .probabilistic
            .as_ref()
            .expect("el informe trae probabilistic"),
    )
    .expect("serializes");
    let result = &probabilistic["reliability"]["results"][0];
    assert_eq!(result["status"], "converged", "{stem}: {result}");

    // 2. identity with the reference (binding in every row)
    let ref_path = ref_dir().join(format!("{stem}.json"));
    assert!(
        ref_path.is_file(),
        "falta la referencia de la fila {stem} (la genera V1)"
    );
    check_identity(&probabilistic, &read_json(&ref_path), stem);

    let c = &row["criterio"];
    let quantity = row["clave"]["cantidad"].as_str().expect("cantidad");
    let tol_caso = f(&row["tol_caso"], "tol_caso");
    let programs = (!row["programs"].is_null()).then(|| {
        (
            f(&row["programs"]["min"], "programs.min"),
            f(&row["programs"]["max"], "programs.max"),
        )
    });
    let value_of = |r: &Value| -> f64 {
        if quantity.starts_with("pf") {
            if sampled {
                f(&r["pof"]["value"], "pof.value")
            } else {
                f(&r["beta"]["pof_lognormal"], "pof_lognormal")
            }
        } else {
            f(&r["beta"]["lognormal"], "beta.lognormal")
        }
    };
    let ours = value_of(result);

    if !sampled {
        // 3. Taylor against the oracle, and the band of `programs` where the row has one
        let oracle = &row["taylor_ogs"]["oraculo"];
        let tol_rel = f(&c["tol_rel"], "tol_rel");
        let reference = f(&c["ref"], "criterio.ref");
        assert!(
            (ours - reference).abs() <= tol_rel * reference.abs(),
            "{stem}: {quantity} = {ours} contra {reference} del oráculo (±{tol_rel} relativo)"
        );
        let beta = f(&result["beta"]["lognormal"], "beta.lognormal");
        let beta_oracle = f(&oracle["beta_lognormal"], "oraculo.beta_lognormal");
        assert!(
            (beta - beta_oracle).abs() <= tol_rel * beta_oracle.abs(),
            "{stem}: β = {beta} contra {beta_oracle}"
        );
        if let (Some((lo, hi)), true) = (programs, c.get("banda_programs").is_some()) {
            let d = distance_to(ours, lo, hi);
            assert!(
                d <= tol_caso,
                "{stem}: a {d} del rango programs [{lo}, {hi}] (tol_caso {tol_caso})"
            );
        }
        if let Some(b) = c.get("banda_publicado") {
            eprintln!(
                "{stem}: informativa, valor publicado {} (±{}): {ours}",
                b["publicado"], b["tol_caso"]
            );
        }
        return;
    }

    // 4. Monte Carlo and LHS: SE of ours from its own samples
    let fos: Vec<f64> = probabilistic["reliability"]["results"][0]["samples"]["fos"]
        .as_array()
        .expect("samples.fos (store_samples)")
        .iter()
        .filter_map(Value::as_f64)
        .collect();
    let n = fos.len() as f64;
    let se_ours = if quantity.starts_with("pf") {
        (ours * (1.0 - ours) / n).sqrt()
    } else {
        se_beta_lognormal(&fos)
    };
    let se_ref = f(&row["cifra_oraculo"]["se_ref"], "se_ref");
    let se_dif = (se_ours * se_ours + se_ref * se_ref / 20.0).sqrt();
    let tolerance = tol_caso.max(3.0 * se_dif);
    let f92 = c.get("ref_principal").and_then(Value::as_str) == Some("ref_F92");
    let reference = f(&c["ref"], "criterio.ref");
    let vs_oracle = (ours - reference).abs();
    let programs_distance = programs.map(|(lo, hi)| distance_to(ours, lo, hi));
    let programs_binding = c["banda_programs"]["vinculante"] == Value::Bool(true);
    if f92 {
        // V062 (E19a.4): the oracle and `programs` are informative; the reference of the scheme of F9.2 binds.
        eprintln!(
            "{stem}: informativa: {ours} contra el oráculo {reference} (±{tolerance:.4}) = {vs_oracle:.4}; programs a {programs_distance:?}"
        );
        let band = c["banda_ref_F92"].as_array().expect("banda_ref_F92");
        let (lo, hi) = (f(&band[0], "banda_ref_F92"), f(&band[1], "banda_ref_F92"));
        assert!(
            lo <= ours && ours <= hi,
            "{stem}: {ours} fuera de banda_ref_F92 [{lo}, {hi}]"
        );
    } else {
        assert!(
            vs_oracle <= tolerance,
            "{stem}: {quantity} = {ours} contra {reference} (media de 20 semillas del oráculo): {vs_oracle} > {tolerance} (SE_dif {se_dif})"
        );
        if let (true, Some(d)) = (programs_binding, programs_distance) {
            let allowed = tol_caso.max(3.0 * se_ours);
            assert!(
                d <= allowed,
                "{stem}: a {d} del rango programs {programs:?} (permitido {allowed})"
            );
        }
    }
    // The delta method of the normal index is not asked, but it is computed to keep both helpers honest.
    let _ = se_beta_normal(&fos);
}

macro_rules! rows {
    ($($name:ident => $stem:literal,)+) => {
        $(
            #[test]
            fn $name() {
                check_row($stem);
            }
        )+
        /// The rows that the macro lists, in the order of the directory.
        const LISTED: &[&str] = &[$($stem),+];
    };
}

rows! {
    row_v021a_beta_mc_bishop_c_22_151_20_872_30_012_s2 => "V021a__beta-mc__bishop__c-22.151_20.872_30.012__s2",
    row_v021a_pf_mc_bishop_c_22_151_20_872_30_012_s2 => "V021a__pf-mc__bishop__c-22.151_20.872_30.012__s2",
    row_v021a_pf_mc_mp_c_22_188_20_908_30_049_sw => "V021a__pf-mc__mp__c-22.188_20.908_30.049__sw",
    row_v021b_beta_mc_bishop_c_19_814_20_872_33_062_s2 => "V021b__beta-mc__bishop__c-19.814_20.872_33.062__s2",
    row_v021b_pf_mc_bishop_c_19_814_20_872_33_062_s2 => "V021b__pf-mc__bishop__c-19.814_20.872_33.062__s2",
    row_v022a_beta_mc_bishop_c37_369_42_429_27_429_s2_pd => "V022a__beta-mc__bishop__c37.369_42.429_27.429__s2+pD",
    row_v022a_beta_taylor_bishop_c37_369_42_429_27_429_pd => "V022a__beta-taylor__bishop__c37.369_42.429_27.429__pD",
    row_v022a_pf_mc_bishop_c37_369_42_429_27_429_s2_pd => "V022a__pf-mc__bishop__c37.369_42.429_27.429__s2+pD",
    row_v022a_pf_mc_mp_c37_396_41_99_26_99_sw => "V022a__pf-mc__mp__c37.396_41.99_26.99__sw",
    row_v022b_beta_mc_bishop_c40_256_29_437_24_437_s2_pd => "V022b__beta-mc__bishop__c40.256_29.437_24.437__s2+pD",
    row_v022b_beta_taylor_bishop_c40_256_29_437_24_437_pd => "V022b__beta-taylor__bishop__c40.256_29.437_24.437__pD",
    row_v022b_pf_mc_bishop_c40_256_29_437_24_437_s2_pd => "V022b__pf-mc__bishop__c40.256_29.437_24.437__s2+pD",
    row_v022b_pf_mc_mp_c40_313_28_685_23_685_sw => "V022b__pf-mc__mp__c40.313_28.685_23.685__sw",
    row_v023_beta_taylor_spencer_c_2_00833_125_03841_167_5129_dun => "V023__beta-taylor__spencer__c-2.00833_125.03841_167.5129__dun",
    row_v023_pf_taylor_spencer_c_2_00833_125_03841_167_5129_dun => "V023__pf-taylor__spencer__c-2.00833_125.03841_167.5129__dun",
    row_v060b_beta_taylor_bishop_c340_248_283_967_125_967_pd => "V060b__beta-taylor__bishop__c340.248_283.967_125.967__pD",
    row_v062a_beta_mc_bishop_c320_175_313_336_167_989_s2 => "V062a__beta-mc__bishop__c320.175_313.336_167.989__s2",
    row_v062b_beta_mc_bishop_c295_235_277_589_121_291_s2 => "V062b__beta-mc__bishop__c295.235_277.589_121.291__s2",
    row_v062c_beta_mc_bishop_c303_683_310_206_154_278_s2 => "V062c__beta-mc__bishop__c303.683_310.206_154.278__s2",
    row_v062d_beta_mc_bishop_c322_152_310_206_164_846_s2 => "V062d__beta-mc__bishop__c322.152_310.206_164.846__s2",
    row_v062e_beta_mc_bishop_c327_693_324_018_176_855_s2 => "V062e__beta-mc__bishop__c327.693_324.018_176.855__s2",
    row_v062f_beta_mc_bishop_c304_239_307_858_152_547_s2 => "V062f__beta-mc__bishop__c304.239_307.858_152.547__s2",
    row_v062g_beta_mc_bishop_c313_114_304_784_144_416_s2 => "V062g__beta-mc__bishop__c313.114_304.784_144.416__s2",
    row_v062h_beta_mc_bishop_c314_856_305_604_139_848_s2 => "V062h__beta-mc__bishop__c314.856_305.604_139.848__s2",
    row_v062i_beta_mc_bishop_c316_198_305_604_135_067_s2 => "V062i__beta-mc__bishop__c316.198_305.604_135.067__s2",
    row_v101_beta_taylor_bishop_arco41_hw => "V101__beta-taylor__bishop__arco41__hw",
}

// ---------------------------------------------------------------------------------- green: the rows are valid

/// The list above is the directory, and the directory is the index: a new row without a test is a failure.
#[test]
fn every_row_of_the_directory_has_its_test() {
    let index: Vec<String> = read_json(&rows_dir().join("INDEX.json"))
        .as_array()
        .expect("INDEX.json")
        .iter()
        .map(|v| {
            v.as_str()
                .expect("name")
                .trim_end_matches(".json")
                .to_string()
        })
        .collect();
    let mut index_sorted = index.clone();
    index_sorted.sort();
    assert_eq!(row_stems(), index_sorted, "filas/ y filas/INDEX.json");
    let mut listed: Vec<String> = LISTED.iter().map(|s| (*s).to_string()).collect();
    listed.sort();
    assert_eq!(
        listed,
        row_stems(),
        "la lista de pruebas de m2_rows.rs y filas/ (agregue la fila con su prueba)"
    );
    assert!(
        !listed.is_empty(),
        "sin filas no hay aceptación: un éxito vacío no cuenta"
    );
}

/// Every row is a valid v0.9 document: serde reads it, the gate admits it and `prob::validate` accepts its block (V023 with
/// `strength_gradient`, E19a.2), so the RED of the tests above is the stub's and never the parser's.
#[test]
fn every_row_is_a_valid_document_and_its_block_validates() {
    for stem in row_stems() {
        let row = row(&stem);
        let model = model_of(&row);
        assert_eq!(model.version, "0.9", "{stem}");
        let prepared = prepare(&model);
        assert!(prepared.is_ok(), "{stem}: {:?}", prepared.err());
        let variables = prob::validate(&model).unwrap_or_else(|e| panic!("{stem}: {e}"));
        let declared = model
            .analysis
            .probabilistic
            .as_ref()
            .unwrap()
            .variables
            .len();
        assert_eq!(variables.len(), declared, "{stem}");
    }
}

/// E19a.8 and F9.1: each row without its block is the deterministic model that `BASE_OK.json` recorded with the v0.7.0
/// (FS in the mean to 1e-12 relative), also declared `"0.9"`: the neutrality of the new version on the real rows.
#[test]
fn every_row_without_its_block_gives_the_fos_that_base_ok_recorded_with_v0_7_0() {
    let base_ok = read_json(&rows_dir().join("BASE_OK.json"));
    let mut checked = 0;
    for stem in row_stems() {
        let mut model = model_of(&row(&stem));
        model.analysis.probabilistic = None;
        let report = analyze(&model).unwrap_or_else(|e| panic!("{stem}: {e}"));
        assert!(report.probabilistic.is_none(), "{stem}");
        let recorded = f(&base_ok[format!("{stem}.json")]["fos_ogs"], &stem);
        let fos = report.results[0].fos.expect("converged");
        assert!(
            (fos - recorded).abs() <= 1e-12 * recorded.abs(),
            "{stem}: {fos} contra {recorded} de la v0.7.0"
        );
        checked += 1;
    }
    assert_eq!(checked, row_stems().len());
}
