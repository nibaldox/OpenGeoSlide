//! Validation of `analysis.probabilistic` (F9.1, F9.2, F9.4, F9.6; E-01 to E-22 of `PROPUESTA.md` §6, E19a).
//!
//! It is the port of `ref_prob.validate_probabilistic`, with the same order and the same texts (`sondas/s10_errores.py`
//! and its `.out.txt` are the oracle of the texts), plus the parameter `strength_gradient` of E19a.2. It returns the
//! first error that it finds, as the rest of the engine does, and the variables ready to sample.
//!
//! Order (E19a.1: the reference rules): E-01, E-02, E-03; per variable, in order, E-04, E-04b, E-05, E-06, E-07,
//! E-08 or E-09, E-10, E-11, E-11b, E-11c, E-12, E-12b (E19c.6), E-13; then E-14 for each variable, E-15, E-16; then the reliability
//! (E-18, E-18b, E-19, E-17), the sensitivity (E-20) and E-22.
//!
//! What serde already refuses (an unknown field, a `dist` or a `method` outside the list, a wrong type, an array where
//! an object goes) comes out as `InvalidModel: el documento no coincide con el esquema: …` before this code runs.
//! E-21 (a result that is not finite) is checked when the report is assembled, in `run`.

use crate::OgsError;
use crate::model::{
    FORMAT_VERSION_V09, MaterialModel, Model, PIEZOMETRIC_DRY, ProbDist, ProbMode, ProbVariable,
    ProbabilisticSpec, ReliabilityMethod, ReliabilitySpec, StrengthState, version_at_least,
};
use crate::prob::ProbParam;
use crate::prob::sample::{MASS_MIN, Variable, cholesky, correlation_matrix, lognormal_params};

/// Largest `seed` that JavaScript reads exactly: `2⁵³ − 1` (E-19).
const MAX_SEED: u64 = 9_007_199_254_740_991;
/// Limits of `samples` (E-18b).
const MIN_SAMPLES: usize = 10;
const MAX_SAMPLES: usize = 100_000;
/// Limits of `sensitivity.points` and `sensitivity.span_sd` (E-20).
const MIN_POINTS: usize = 3;
const MAX_POINTS: usize = 101;
const MAX_SPAN_SD: f64 = 5.0;

fn invalid(msg: impl Into<String>) -> OgsError {
    OgsError::InvalidModel(msg.into())
}

/// A number as `format!("{x}")` writes it (30 → `30`, 0.1 → `0.1`), for the messages.
fn fmt(x: f64) -> String {
    format!("{x}")
}

/// The index of the material `id` in the model.
fn material_index(model: &Model, id: &str) -> Option<usize> {
    model.materials.iter().position(|m| m.id == id)
}

/// The value of the model of the field that a variable points at: its mean (F9.2). `None` when the field is absent and
/// the format has no default (`ref_prob.model_value`).
///
/// `ru` that the material does not declare is 0, and `kh` without `analysis.seismic` is 0 (the defaults of the format);
/// the displacement of the piezometric line is 0 by definition. Under `analysis.strength_state = "residual"`,
/// `cohesion` and `friction_angle` of a `mohr_coulomb` material with a `residual` pair are that pair (E19a.2), the
/// one the analysis uses (`strength.rs:789-795`).
fn model_value(model: &Model, material: Option<usize>, param: ProbParam) -> Option<f64> {
    let Some(i) = material else {
        return Some(match param {
            ProbParam::Kh => model.analysis.seismic.map_or(0.0, |s| s.kh),
            _ => 0.0,
        });
    };
    let m = &model.materials[i];
    let residual = model.analysis.strength_state() == StrengthState::Residual;
    match (param, m.residual) {
        (ProbParam::Cohesion, Some(r)) if residual && m.model == MaterialModel::MohrCoulomb => {
            return Some(r.cohesion);
        }
        (ProbParam::FrictionAngle, Some(r))
            if residual && m.model == MaterialModel::MohrCoulomb =>
        {
            return Some(r.friction_angle);
        }
        _ => {}
    }
    match param {
        ProbParam::UnitWeight => Some(m.unit_weight),
        ProbParam::Cohesion => m.cohesion,
        ProbParam::FrictionAngle => m.friction_angle,
        ProbParam::Ru => Some(m.ru.unwrap_or(0.0)),
        ProbParam::UndrainedStrength => m.undrained_strength,
        ProbParam::StrengthGradient => m.strength_gradient,
        ProbParam::Ucs => m.ucs,
        ProbParam::Gsi => m.gsi,
        ProbParam::Mi => m.mi,
        ProbParam::Disturbance => m.disturbance,
        ProbParam::PiezometricShift | ProbParam::Kh => Some(0.0),
    }
}

/// The identity of the field that a variable points at, to find two variables on the same one (E-10): the material and
/// the parameter, the shift of the water or the `kh`.
#[derive(Debug, Clone, PartialEq, Eq)]
enum TargetKey {
    Material(String, ProbParam),
    Water,
    /// A named line of `water.piezometrics` (F10.9).
    WaterLine(String),
    Seismic,
}

/// The cause of a field of the water of v0.10 that is not a random variable (F10.9), by the name that the target gives
/// it as a `param` of a material; `None` for any other name.
fn not_random_water_data(name: &str) -> Option<&'static str> {
    match name {
        "hu" => {
            Some("Hu es un dato de la fuente de presión del material y no una variable aleatoria")
        }
        "bbar" => Some("B̄ es un dato del material y no una variable aleatoria"),
        "bbar_fill" => Some("bbar_fill es una opción del material y no una variable aleatoria"),
        "pore_grid" => Some("las grillas de presión de poros son datos y no variables aleatorias"),
        "piezometric" => Some(
            "la fuente de presión de un material es una elección y no una variable aleatoria (para desplazar una línea usa target.water)",
        ),
        _ => None,
    }
}

/// Validates `analysis.probabilistic` and returns the variables, prepared (effective limits and mass of the
/// truncation). `Err(InvalidModel)` with the first error found.
///
/// Needs only the document: the materials and the piezometric line are read from the model, and the geometry is not
/// involved. `analyze` calls it before any search, after the deterministic validation.
pub fn validate(model: &Model) -> Result<Vec<Variable>, OgsError> {
    let Some(spec) = &model.analysis.probabilistic else {
        return Err(invalid("el modelo no trae analysis.probabilistic"));
    };
    if !version_at_least(&model.version, FORMAT_VERSION_V09) {
        return Err(invalid(format!(
            "analysis.probabilistic requiere version \"{FORMAT_VERSION_V09}\""
        )));
    }
    if spec.variables.is_empty() {
        return Err(invalid("analysis.probabilistic.variables está vacío"));
    }
    if spec.reliability.is_none() && spec.sensitivity.is_none() {
        return Err(invalid(
            "analysis.probabilistic requiere reliability, sensitivity o ambos",
        ));
    }
    let mut vars: Vec<Variable> = Vec::with_capacity(spec.variables.len());
    let mut seen: Vec<(TargetKey, &str)> = Vec::new();
    for (i, v) in spec.variables.iter().enumerate() {
        let var = validate_variable(model, i, v, &vars, &mut seen)?;
        vars.push(var);
    }
    for v in &mut vars {
        v.prepare();
        // A mass that is NaN also fails.
        if v.mass.is_nan() || v.mass < MASS_MIN {
            return Err(invalid(format!(
                "la truncación de la variable '{}' deja una probabilidad nula (F(max) − F(min) < 1e-12)",
                v.id
            )));
        }
    }
    validate_correlations(spec, &vars)?;
    if let Some(rel) = &spec.reliability {
        validate_reliability(model, rel)?;
    }
    if let Some(sens) = &spec.sensitivity {
        if let Some(points) = sens.points
            && !((MIN_POINTS..=MAX_POINTS).contains(&points) && points % 2 == 1)
        {
            return Err(invalid(format!(
                "analysis.probabilistic.sensitivity.points debe ser impar y estar en [{MIN_POINTS}, {MAX_POINTS}], no {points}"
            )));
        }
        if let Some(span) = sens.span_sd
            && !(span.is_finite() && span > 0.0 && span <= MAX_SPAN_SD)
        {
            return Err(invalid(format!(
                "analysis.probabilistic.sensitivity.span_sd debe ser finito y estar en (0, {MAX_SPAN_SD}], no {}",
                fmt(span)
            )));
        }
    }
    validate_latin_hypercube(spec)?;
    Ok(vars)
}

/// E-22: Latin hypercube with correlations needs more samples than correlated variables (the last check, as in the
/// reference; whether the scores of the strata are positive definite is checked when sampling).
fn validate_latin_hypercube(spec: &ProbabilisticSpec) -> Result<(), OgsError> {
    let Some(rel) = &spec.reliability else {
        return Ok(());
    };
    if rel.method != ReliabilityMethod::LatinHypercube || spec.correlations.is_empty() {
        return Ok(());
    }
    let mut ids: Vec<&str> = Vec::new();
    for p in &spec.correlations {
        for id in [p.a.as_str(), p.b.as_str()] {
            if !ids.contains(&id) {
                ids.push(id);
            }
        }
    }
    let n = rel.samples();
    if n <= ids.len() + 1 {
        return Err(invalid(format!(
            "latin_hypercube con correlaciones necesita más muestras que variables correlacionadas ({} variables, samples = {n})",
            ids.len()
        )));
    }
    Ok(())
}

/// E-04 to E-13 for the variable `i`. `done` are the variables before it; `seen` the fields they point at.
fn validate_variable<'a>(
    model: &Model,
    i: usize,
    v: &'a ProbVariable,
    done: &[Variable],
    seen: &mut Vec<(TargetKey, &'a str)>,
) -> Result<Variable, OgsError> {
    let id = v.id.as_str();
    // E-04 (E19d.8): empty, or with spaces at the start or at the end (`trim` is the Unicode `White_Space` set that the
    // reference and the web copy). An id of spaces gave blank CSV headers and table rows.
    if id.is_empty() || id.trim() != id {
        return Err(invalid(format!(
            "el id de la variable {i} está vacío o tiene espacios al inicio o al final"
        )));
    }
    if done.iter().any(|o| o.id == id) {
        return Err(invalid(format!("id de variable duplicado: '{id}'")));
    }
    // E-05: exactly one form, `{material, param}`, `{water}` or `{seismic}`.
    let t = &v.target;
    let forms: Vec<&str> = [
        ("material", t.material.is_some()),
        ("water", t.water.is_some()),
        ("seismic", t.seismic.is_some()),
    ]
    .into_iter()
    .filter_map(|(name, present)| present.then_some(name))
    .collect();
    if forms.len() != 1 || (forms[0] == "material") != t.param.is_some() {
        return Err(invalid(format!(
            "la variable '{id}' debe tener exactamente un target: {{material, param}}, {{water}} o {{seismic}}"
        )));
    }
    if t.piezometric.is_some() && forms[0] != "water" {
        return Err(invalid(format!(
            "la variable '{id}': target.piezometric solo se admite con target.water"
        )));
    }
    let (param, material, key) = match forms[0] {
        "material" => {
            let mid = t.material.as_deref().unwrap_or_default();
            let Some(mi) = material_index(model, mid) else {
                return Err(invalid(format!(
                    "la variable '{id}' usa el material '{mid}', que no existe"
                )));
            };
            let mat = &model.materials[mi];
            let name = t.param.as_deref().unwrap_or_default();
            let Some(param) = ProbParam::from_material_name(name) else {
                // F10.9: the data of the water of v0.10 are not random variables, and the message says which one.
                if let Some(cause) = not_random_water_data(name) {
                    let allowed: Vec<&str> = ProbParam::MATERIAL.iter().map(|p| p.name()).collect();
                    return Err(invalid(format!(
                        "el parámetro '{name}' de la variable '{id}' no admite variables aleatorias en la versión 0.10: {cause} (admite: {})",
                        allowed.join(", ")
                    )));
                }
                let allowed: Vec<&str> = ProbParam::MATERIAL.iter().map(|p| p.name()).collect();
                // K1-02: the version is the one of the document (M2 exists since 0.9, and a 0.10 document says 0.10).
                return Err(invalid(format!(
                    "el parámetro '{name}' de la variable '{id}' no admite variables aleatorias en la versión {} (admite: {})",
                    model.version,
                    allowed.join(", ")
                )));
            };
            if !ProbParam::of_model(mat.model).contains(&param) {
                return Err(invalid(format!(
                    "la variable '{id}': el material '{}' con model \"{}\" no admite el parámetro '{name}'",
                    mat.id,
                    crate::strength::model_name(mat.model)
                )));
            }
            (param, Some(mi), TargetKey::Material(mid.to_string(), param))
        }
        "water" => {
            if t.water.as_deref() != Some("piezometric_shift") {
                // F10.9: `hu`, `bbar` and the grids are data and not random variables. O-4.2: `bbar_fill` is an option of the
                // material, with the cause that it has as a `param`.
                let name = t.water.as_deref().unwrap_or_default();
                let why = if matches!(name, "hu" | "bbar" | "pore_grid" | "pore_grids") {
                    format!(
                        " ('{name}' no es una variable aleatoria: hu, B̄ y las grillas son datos)"
                    )
                } else if name == "bbar_fill" {
                    not_random_water_data(name)
                        .map_or_else(String::new, |cause| format!(" ({cause})"))
                } else {
                    String::new()
                };
                return Err(invalid(format!(
                    "la variable '{id}': el target water solo admite \"piezometric_shift\"{why}"
                )));
            }
            // F10.9: with `target.piezometric` the line that moves is the named one.
            if let Some(pid) = t.piezometric.as_deref() {
                // `dry` is not a line: it is the absence of pressure, and there is nothing to shift.
                if pid == PIEZOMETRIC_DRY {
                    return Err(invalid(format!(
                        "la variable '{id}': piezometric \"{PIEZOMETRIC_DRY}\" no es una línea (es «sin presión»): no hay nada que desplazar"
                    )));
                }
                let exists = model
                    .water
                    .as_ref()
                    .and_then(|w| w.piezometrics.as_deref())
                    .is_some_and(|lines| lines.iter().any(|l| l.id == pid));
                if !exists {
                    return Err(invalid(format!(
                        "la variable '{id}': la piezométrica '{pid}' no existe en water.piezometrics"
                    )));
                }
                (
                    ProbParam::PiezometricShift,
                    None,
                    TargetKey::WaterLine(pid.to_string()),
                )
            } else {
                if model
                    .water
                    .as_ref()
                    .is_none_or(|w| w.piezometric_line.is_none())
                {
                    return Err(invalid(format!(
                        "la variable '{id}': water.piezometric_shift requiere water.piezometric_line"
                    )));
                }
                (ProbParam::PiezometricShift, None, TargetKey::Water)
            }
        }
        _ => {
            if t.seismic.as_deref() != Some("kh") {
                return Err(invalid(format!(
                    "la variable '{id}': el target seismic solo admite \"kh\""
                )));
            }
            (ProbParam::Kh, None, TargetKey::Seismic)
        }
    };
    if let Some((_, first)) = seen.iter().find(|(k, _)| *k == key) {
        return Err(invalid(format!(
            "las variables '{first}' y '{id}' apuntan al mismo campo"
        )));
    }
    seen.push((key, id));
    validate_distribution(model, i, v, material, param)
}

/// E-11 to E-13 of the variable `i`, and the variable itself (not prepared yet).
fn validate_distribution(
    model: &Model,
    i: usize,
    v: &ProbVariable,
    material: Option<usize>,
    param: ProbParam,
) -> Result<Variable, OgsError> {
    let id = v.id.as_str();
    let dist_name = match v.dist {
        ProbDist::Normal => "normal",
        ProbDist::Lognormal => "lognormal",
        ProbDist::Uniform => "uniform",
        ProbDist::Triangular => "triangular",
    };
    match v.dist {
        ProbDist::Normal | ProbDist::Lognormal => {
            let Some(sd) = v.sd else {
                return Err(invalid(format!(
                    "la variable '{id}' con dist \"{dist_name}\" requiere el campo 'sd'"
                )));
            };
            if !(sd.is_finite() && sd > 0.0) {
                return Err(invalid(format!(
                    "la variable '{id}': sd debe ser finita y > 0, no {}",
                    fmt(sd)
                )));
            }
        }
        ProbDist::Uniform | ProbDist::Triangular => {
            if v.sd.is_some() {
                return Err(invalid(format!(
                    "la variable '{id}' con dist \"{dist_name}\" no admite el campo 'sd'"
                )));
            }
            for (field, value) in [("min", v.min), ("max", v.max)] {
                if value.is_none() {
                    return Err(invalid(format!(
                        "la variable '{id}' con dist \"{dist_name}\" requiere el campo '{field}'"
                    )));
                }
            }
        }
    }
    if [v.min, v.max].into_iter().flatten().any(|x| !x.is_finite()) {
        return Err(invalid(format!(
            "la variable '{id}': min y max deben ser finitos"
        )));
    }
    if let (Some(mn), Some(mx)) = (v.min, v.max)
        && mn >= mx
    {
        return Err(invalid(format!(
            "la variable '{id}': min debe ser menor que max ({} y {})",
            fmt(mn),
            fmt(mx)
        )));
    }
    let Some(value) = model_value(model, material, param) else {
        return Err(invalid(format!(
            "la variable '{id}': el campo apuntado no tiene valor en el modelo"
        )));
    };
    if v.dist == ProbDist::Lognormal && (value.is_nan() || value <= 0.0) {
        return Err(invalid(format!(
            "la variable '{id}' es lognormal: el valor del modelo ({}) debe ser > 0",
            fmt(value)
        )));
    }
    // E-12b (E19c.6): `sd/mean` that overflows leaves no parameter of the logarithm that is a number.
    if v.dist == ProbDist::Lognormal
        && let Some(sd) = v.sd
        && lognormal_params(value, sd).is_none()
    {
        return Err(invalid(format!(
            "la variable '{id}' es lognormal: la desviación ({}) es demasiado grande para la media ({})",
            fmt(sd),
            fmt(value)
        )));
    }
    let d = param.domain();
    if value < d.lo || (d.lo_open && value == d.lo) || value > d.hi || (d.hi_open && value == d.hi)
    {
        return Err(invalid(format!(
            "la variable '{id}': el valor del modelo ({}) está fuera del dominio de {}: {}",
            fmt(value),
            param.name(),
            d.text
        )));
    }
    if v.min.is_some_and(|mn| value < mn) || v.max.is_some_and(|mx| value > mx) {
        return Err(invalid(format!(
            "la variable '{id}': el valor del modelo ({}) está fuera de [min, max] = [{}, {}]",
            fmt(value),
            v.min.map_or("-∞".to_string(), fmt),
            v.max.map_or("∞".to_string(), fmt)
        )));
    }
    Ok(Variable::new(
        v.id.clone(),
        i,
        v.target.clone(),
        param,
        v.dist,
        value,
        (v.sd, v.min, v.max),
        v.source.clone(),
    ))
}

/// E-15 and E-16.
fn validate_correlations(spec: &ProbabilisticSpec, vars: &[Variable]) -> Result<(), OgsError> {
    let pairs = &spec.correlations;
    let mut seen: Vec<(&str, &str)> = Vec::new();
    for (i, p) in pairs.iter().enumerate() {
        for id in [p.a.as_str(), p.b.as_str()] {
            if !vars.iter().any(|v| v.id == id) {
                return Err(invalid(format!(
                    "la correlación {i} nombra la variable '{id}', que no existe"
                )));
            }
        }
        if p.a == p.b {
            return Err(invalid(format!(
                "la correlación {i} une la variable '{}' consigo misma",
                p.a
            )));
        }
        if !(p.rho.is_finite() && p.rho > -1.0 && p.rho < 1.0) {
            return Err(invalid(format!(
                "la correlación {i} debe tener rho finito en (-1, 1), no {}",
                fmt(p.rho)
            )));
        }
        if seen
            .iter()
            .any(|&(a, b)| (a == p.a && b == p.b) || (a == p.b && b == p.a))
        {
            return Err(invalid(format!(
                "el par ('{}', '{}') está repetido en analysis.probabilistic.correlations",
                p.a, p.b
            )));
        }
        seen.push((&p.a, &p.b));
    }
    if !pairs.is_empty() && cholesky(&correlation_matrix(vars, pairs)).is_none() {
        let list: Vec<String> = pairs
            .iter()
            .map(|p| format!("{}~{} = {}", p.a, p.b, fmt(p.rho)))
            .collect();
        return Err(invalid(format!(
            "la matriz de correlación no es definida positiva (pares: {})",
            list.join(", ")
        )));
    }
    Ok(())
}

/// E-18, E-18b, E-19 and E-17, in that order.
fn validate_reliability(model: &Model, rel: &ReliabilitySpec) -> Result<(), OgsError> {
    let taylor = rel.method == ReliabilityMethod::Taylor;
    if taylor {
        for (field, present) in [
            ("samples", rel.samples.is_some()),
            ("seed", rel.seed.is_some()),
            ("store_samples", rel.store_samples.is_some()),
        ] {
            if present {
                return Err(invalid(format!(
                    "analysis.probabilistic.reliability.{field} no se admite con method \"taylor\""
                )));
            }
        }
    }
    if let Some(n) = rel.samples
        && !(MIN_SAMPLES..=MAX_SAMPLES).contains(&n)
    {
        return Err(invalid(format!(
            "analysis.probabilistic.reliability.samples debe estar en [{MIN_SAMPLES}, {MAX_SAMPLES}], no {n}"
        )));
    }
    if let Some(seed) = rel.seed
        && seed > MAX_SEED
    {
        return Err(invalid(format!(
            "analysis.probabilistic.reliability.seed debe estar en [0, {MAX_SEED}], no {seed}"
        )));
    }
    if rel.mode == Some(ProbMode::SearchPerSample) {
        if taylor {
            return Err(invalid(
                "analysis.probabilistic.reliability.mode \"search_per_sample\" no se admite con method \"taylor\"",
            ));
        }
        if model.analysis.search.is_none() {
            return Err(invalid(
                "analysis.probabilistic.reliability.mode \"search_per_sample\" requiere analysis.search",
            ));
        }
    }
    Ok(())
}
