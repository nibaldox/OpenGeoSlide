//! Stability of the bottom of the excavation (`basal`, contract MB3-E6 D-1 and D-2) of `anchored_wall`.
//!
//! It is `basal()` of `verification/wall/prototypes/mb3_basal_proto.py`, with the same arithmetic and the same order of
//! operations. Total stresses (E6 D-2): `σv` is the total weight of the retained column at the seal minus the
//! counterweight of the water on the excavated side. Three methods:
//!
//! - `das_chang` (Das, Principles of Foundation Engineering, 7th ed., eq. 10.16, after Chang 2000, with `q`);
//! - `terzaghi` (Terzaghi 1943, block of 0,7·B or D; Caltrans, Trenching and Shoring Manual, ch. 10);
//! - `bjerrum_eide` (Bjerrum and Eide 1956, «negative footing»; USS 1984, p. 116, and GEC 4 eq. 37, with `q`).

use crate::anchored::pressure::{Model, Stratum, effective_stress_at_seal};
use crate::error::WallError;
use crate::model::{AnchoredDocument, Basal};
use crate::report::{
    Assumption, AssumptionKind, AssumptionValue, BasalFirm, BasalReport, BasalTerms, Warning,
    WarningCode,
};

/// Slack of the comparisons with the minimum FS and with `Ns = 4` (the one of `anchors.rs` and of the prototype).
pub const TOL: f64 = 1e-9;
/// Width of the block of Terzaghi in multiples of `B` (Caltrans 10-3-2).
pub const BLOCK: f64 = 0.7;
/// `Nc` of the smooth continuous footing (Chang 2000; Das eq. 10.16).
const NC_STRIP: f64 = 5.14;
/// GEC 4, ap. C, p. C-1: an `Ns` above this is a soft to medium clay under the seal.
const NS_LIMIT: f64 = 4.0;
/// The range of `Nc` of the charts (strip to deep square); outside it there is a warning.
const NC_CHART: (f64, f64) = (5.14, 9.0);

/// Slack of the overlap of a stratum with the depth of the mechanism, m (the prototype's `1e-12`).
const OVERLAP: f64 = 1e-12;

/// `max(0, min(bottom, b) − max(top, a))`: the thickness of the stratum inside `[a, b]`.
fn overlap(s: &Stratum, a: f64, b: f64) -> f64 {
    f64::max(0.0, f64::min(s.bottom, b) - f64::max(s.top, a))
}

/// The depth of the mechanism under the seal and whether the stiff stratum governs it: `B′ = min(T, B/√2)` for
/// `das_chang` and `bjerrum_eide`, and the block `b = min(0,7·B, D)` for `terzaghi`. `t` is `T = firm_depth − H`.
pub fn mechanism(method: &str, width: f64, t: Option<f64>) -> (f64, bool) {
    if method == "terzaghi" {
        let block = BLOCK * width;
        (
            t.map_or(block, |t| f64::min(block, t)),
            t.is_some_and(|t| t < block),
        )
    } else {
        let root2 = 2.0_f64.sqrt();
        let b_prime = width / root2;
        (
            t.map_or(b_prime, |t| f64::min(t, b_prime)),
            t.is_some_and(|t| t < b_prime),
        )
    }
}

/// `c_u` averaged by thickness over `[H, H + depth]` (the `c_base` of the prototype). A stratum that the mechanism
/// crosses without `c_u` is an error.
#[inline(never)]
pub fn c_base(
    strata: &[Stratum],
    cu: &[Option<f64>],
    h: f64,
    depth: f64,
) -> Result<f64, WallError> {
    let mut acc = 0.0;
    for (i, s) in strata.iter().enumerate() {
        let ov = overlap(s, h, h + depth);
        if ov <= OVERLAP {
            continue;
        }
        let Some(c) = cu[i] else {
            return Err(WallError::InvalidDocument {
                path: format!("ground.strata[{i}].undrained_strength"),
                // The prototype writes the depth with the decimal point (`:.3f`) and the engine keeps its text.
                message: format!(
                    "falta: el mecanismo de fondo cruza este estrato (hasta z = {:.3} m)",
                    h + depth
                ),
            });
        };
        acc += c * ov;
    }
    Ok(acc / depth)
}

/// The `c_u` of each stratum of the document, in order.
pub fn strengths(doc: &AnchoredDocument) -> Vec<Option<f64>> {
    doc.ground
        .strata
        .iter()
        .map(|s| s.undrained_strength)
        .collect()
}

/// The rule of E6 D-1: every stratum that the mechanism of the bottom crosses has `undrained_strength`.
pub(crate) fn check_strength(doc: &AnchoredDocument) -> Result<(), WallError> {
    let Some(basal) = &doc.basal else {
        return Ok(());
    };
    let model = Model::from_document(doc);
    let h = model.height;
    let t = basal.firm_depth.map(|f| f - h);
    let (depth, _) = mechanism(&basal.method, basal.width, t);
    c_base(&model.strata, &strengths(doc), h, depth).map(drop)
}

/// `σv`, kPa: the total vertical stress at the seal, net of the counterweight of the water of the excavated side
/// (MB3-E6 D-2). It starts from the effective stress of A (`γ′` under the table) and adds the water that is left
/// without counterweight, `γw·(z_e − z_w)`. Without an active table there is no water.
pub fn sigma_v(m: &Model) -> f64 {
    let effective = effective_stress_at_seal(m);
    match (m.water_table, m.excavation_level) {
        (Some(zw), Some(ze)) => effective + m.gamma_w * (ze - zw),
        _ => effective,
    }
}

/// `S = ∫ c_u dz` over `[0, H]`, kN/m: the cohesion of the retained column. A stratum without `c_u` adds 0.
pub fn shear_resultant(strata: &[Stratum], cu: &[Option<f64>], h: f64) -> f64 {
    let mut s = 0.0;
    for (i, stratum) in strata.iter().enumerate() {
        if let Some(c) = cu[i] {
            s += c * overlap(stratum, 0.0, h);
        }
    }
    s
}

/// The minimum FS of the condition (GEC 4, §5.8.2.2, p. 107).
pub fn fs_min(condition: &str) -> f64 {
    if condition == "permanent" { 2.5 } else { 1.5 }
}

/// `(FS, terms)` of the method for the net `σv` (`_fs()` of the prototype). `depth` is `B′` or the block `b`.
struct Inputs<'a> {
    basal: &'a Basal,
    c: f64,
    sigma_v: f64,
    q: f64,
    s_res: f64,
    depth: f64,
}

fn fs_and_terms(i: &Inputs) -> (Option<f64>, BasalTerms) {
    let (c, sv, q, s_res, depth) = (i.c, i.sigma_v, i.q, i.s_res, i.depth);
    let nc = i.basal.nc;
    let nc_value = nc.unwrap_or(f64::NAN);
    match i.basal.method.as_str() {
        "das_chang" => {
            let b2 = 2.0_f64.sqrt() * depth;
            let shape = match i.basal.length {
                None => 1.0,
                Some(length) => 1.0 + 0.2 * b2 / length,
            };
            let (bearing, shear, den) = (NC_STRIP * c * shape, s_res / depth, sv + q);
            let terms = BasalTerms {
                b_prime: Some(depth),
                b_double_prime: Some(b2),
                shape_factor: Some(shape),
                bearing: Some(bearing),
                shear: Some(shear),
                numerator: Some(bearing + shear),
                denominator: Some(den),
                ..BasalTerms::default()
            };
            (Some((bearing + shear) / den), terms)
        }
        "terzaghi" => {
            let (weight, surcharge) = (sv * depth, q * depth);
            let (driving, resisting) = (weight + surcharge - s_res, c * nc_value * depth);
            let terms = BasalTerms {
                block_width: Some(depth),
                weight: Some(weight),
                surcharge_load: Some(surcharge),
                shear_resistance: Some(s_res),
                driving: Some(driving),
                resisting: Some(resisting),
                nc,
                ..BasalTerms::default()
            };
            (
                if driving > 0.0 {
                    Some(resisting / driving)
                } else {
                    None
                },
                terms,
            )
        }
        _ => {
            let den = sv + q;
            let terms = BasalTerms {
                resisting: Some(c * nc_value),
                denominator: Some(den),
                nc,
                ..BasalTerms::default()
            };
            (Some(c * nc_value / den), terms)
        }
    }
}

/// What `basal` adds to the report: its block, its warnings (at the end of the order) and its assumptions (after the
/// ones of A).
pub struct Outcome {
    pub block: BasalReport,
    pub warnings: Vec<Warning>,
    pub assumptions: Vec<Assumption>,
}

/// A number with `nd` decimals and the decimal comma, as the texts of the engine (MB3-E4).
#[inline(never)]
pub(super) fn dec(v: f64, nd: usize) -> String {
    format!("{v:.nd$}").replace('.', ",")
}

/// The FS of the warning `basal_fs_below_minimum` (MB3-E8 D-2): 2 decimals, unless the rounding reaches the minimum (an FS of
/// 1,5 − 2,5e-9 is under it by more than `TOL` and would read «1,50 es menor que el mínimo 1,5»); then the floor to 2
/// decimals, ⌊100·fs⌋/100. The same as `fs_text()` of the prototype.
///
/// Only called with `fs < fs_min` (the warning is for that), so the rounded value reaches the minimum exactly when its text
/// is the one of the minimum. Comparing the texts avoids `str::parse::<f64>`, which adds about 19 kB to the WASM of the
/// walls (limit of the gate: +0,3 %).
#[inline(never)]
fn fs_text(fs: f64, fs_min: f64) -> String {
    if format!("{fs:.2}") == format!("{fs_min:.2}") {
        dec((100.0 * fs).floor() / 100.0, 2)
    } else {
        dec(fs, 2)
    }
}

#[inline(never)]
fn warn(code: WarningCode, path: &str, message: String) -> Warning {
    Warning {
        code,
        path: path.to_string(),
        message,
    }
}

/// The warnings of the block, in the order of the prototype: `Nc` out of the chart, `Ns > 4`, and then either no uplift
/// load or an FS under the minimum.
fn warnings(basal: &Basal, block: &BasalReport) -> Vec<Warning> {
    let mut out = Vec::new();
    if let Some(nc) = basal
        .nc
        .filter(|nc| !(NC_CHART.0..=NC_CHART.1).contains(nc))
    {
        out.push(warn(
            WarningCode::BasalNcOutsideChart,
            "basal.nc",
            format!(
                "Nc = {} queda fuera del rango de las figuras de Bjerrum y Eide (5,14 a 9,00); revise la lectura del gráfico",
                dec(nc, 2)
            ),
        ));
    }
    if block.ns > NS_LIMIT + TOL {
        out.push(warn(
            WarningCode::BasalNsAbove4,
            "basal",
            format!(
                "Ns = σv/c_u = {} supera 4 (GEC 4, ap. C, p. C-1): con arcilla blanda a media bajo el sello no se desarrolla pasivo bajo el último anclaje y la presión sobre el muro queda desbalanceada; el FS de fondo no cubre ese efecto",
                dec(block.ns, 2)
            ),
        ));
    }
    match block.fs {
        None => out.push(warn(
            WarningCode::BasalNoUpliftLoad,
            "basal",
            "la cohesión de la columna retenida iguala o supera su peso y la sobrecarga sobre el bloque: no hay empuje neto de levantamiento y el FS no se define".to_string(),
        )),
        Some(fs) if !block.ok => {
            let condition = if basal.condition == "permanent" {
                "permanente"
            } else {
                "temporal"
            };
            out.push(warn(
                WarningCode::BasalFsBelowMinimum,
                "basal",
                format!(
                    "FS de fondo = {} es menor que el mínimo {} de la condición {condition} (GEC 4, p. 107); con un FS menor las cargas sobre el último anclaje crecen y hay que evaluarlas con equilibrio límite o con Henkel",
                    fs_text(fs, block.fs_min),
                    dec(block.fs_min, 1)
                ),
            ));
        }
        Some(_) => {}
    }
    out
}

/// The five assumptions of `basal` (the fixed texts of `assumptions()` of the prototype), to be added to the four of A.
fn assumptions(basal: &Basal, fs_min: f64) -> Vec<Assumption> {
    let rule = match basal.method.as_str() {
        "das_chang" => {
            "Fondo: Das, Principles of Foundation Engineering, 7.ª ed., ec. 10.16, p. 521 (Chang 2000), con la sobrecarga q: FS = [5,14·c·(1 + 0,2·B″/L) + S/B′]/(σv + q), con B′ = mín(T, B/√2) y B″ = √2·B′."
        }
        "terzaghi" => {
            "Fondo: Terzaghi (1943) con un bloque de 0,7·B (D si el estrato firme está más cerca), con q y Nc de dato: Caltrans, Trenching and Shoring Manual, cap. 10, ecs. 10-3-2 a 10-3-5 (GEC 4, ecs. 34 y 36, con q agregada): FS = c·Nc·b/(σv·b + q·b − S)."
        }
        _ => {
            "Fondo: «zapata negativa» de Bjerrum y Eide con Nc de dato: USS 1984, p. 116 (GEC 4, ec. 37, con q agregada): FS = c·Nc/(σv + q)."
        }
    };
    vec![
        assume("basal_method", &basal.method, AssumptionKind::Method, rule),
        assume(
            "basal_sigma_v",
            "tensiones totales",
            AssumptionKind::Method,
            "σv: tensiones totales. Peso total de la columna retenida (γ sobre la napa y γsat bajo ella) menos el contrapeso del agua del lado excavado, γw·máx(0, H − z_e); con la excavación agotada (z_e = H) no hay contrapeso. Con agua al mismo nivel a ambos lados (z_e = z_w) equivale a γ′ bajo la napa, el caso de USS 1984, p. 116.",
        ),
        assume(
            "basal_c_u",
            "promedio ponderado por espesor",
            AssumptionKind::Method,
            "c_u: promedio ponderado por espesor entre el sello y la profundidad del mecanismo (B′ o el bloque); S = ∫ c_u dz sobre [0, H] y un estrato sin c_u aporta 0 (conservador).",
        ),
        assume(
            "basal_surcharge",
            "sobrecarga uniforme y extensa, sumada en vertical",
            AssumptionKind::Assumption,
            "q es una sobrecarga uniforme y extensa, sumada en vertical (sin K). El sifonamiento en arena y la estabilidad global no se verifican aquí (GEC 4, p. 105).",
        ),
        Assumption {
            id: "basal_minimum_fs".to_string(),
            value: AssumptionValue::Number(fs_min),
            kind: AssumptionKind::Reference,
            source:
                "FS mínimo de 2,5 en condición permanente y de 1,5 en temporal (GEC 4, p. 107)."
                    .to_string(),
        },
    ]
}

/// An assumption whose value is a text.
#[inline(never)]
fn assume(id: &str, value: &str, kind: AssumptionKind, source: &str) -> Assumption {
    Assumption {
        id: id.to_string(),
        value: AssumptionValue::Text(value.to_string()),
        kind,
        source: source.to_string(),
    }
}

/// The `basal` block of the report with its warnings and assumptions: `None` when the document has no `basal`.
pub fn compute(doc: &AnchoredDocument, model: &Model) -> Result<Option<Outcome>, WallError> {
    let Some(basal) = &doc.basal else {
        return Ok(None);
    };
    let h = model.height;
    let t = basal.firm_depth.map(|f| f - h);
    let (depth, governs) = mechanism(&basal.method, basal.width, t);
    let cu = strengths(doc);
    let c = c_base(&model.strata, &cu, h, depth)?;
    let sv = sigma_v(model);
    let q = model.surcharge;
    let s_res = shear_resultant(&model.strata, &cu, h);
    let (fs, terms) = fs_and_terms(&Inputs {
        basal,
        c,
        sigma_v: sv,
        q,
        s_res,
        depth,
    });
    let min = fs_min(&basal.condition);
    let block = BasalReport {
        method: basal.method.clone(),
        condition: basal.condition.clone(),
        fs,
        fs_min: min,
        ok: fs.is_none_or(|f| f >= min - TOL),
        ns: sv / c,
        ns_with_surcharge: (sv + q) / c,
        sigma_v: sv,
        surcharge: q,
        c_base: c,
        shear_resultant: s_res,
        mechanism_depth: depth,
        firm: BasalFirm { t, governs },
        terms,
    };
    Ok(Some(Outcome {
        warnings: warnings(basal, &block),
        assumptions: assumptions(basal, min),
        block,
    }))
}
