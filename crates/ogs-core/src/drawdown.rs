//! Rapid drawdown of AG-2 (briefs/10_CONTRATOS_AG.md E20b §1 and §7; sub-phase AG-2, format v0.10).
//!
//! What lives here:
//! - [`validate`]: the rules of the document for `analysis.rapid_drawdown` and `materials[i].drawdown` (E20b §1, with the
//!   decisions of the coordinator for AG2-0), called by `loads::validate_document` after the gate of version;
//! - the codes of the notes of §7;
//! - the physics of the rapid drawdown: the pure functions of the envelope (G-5 to G-12 and G-18/G-19) and the
//!   orchestration per surface ([`run_surface`]), with the search and the fixed surface.
//!
//! The soil weight (E20g): in every stage and in B̄ the soil of each piece of the column weighs `γsat` under the line of
//! **before** and `γ` over it (F10.2.5 with the line of before), because the soil keeps the saturation it had with the full
//! pool while the pore pressures fall; the stage models after the first one carry that line in `PreparedModel::weight_line`.
//! The pore pressures, the ponded water and the thrust are those of each stage (E20g §2): the same soil weight is not the
//! same total weight. Without `analysis.rapid_drawdown` nothing of this is read.

use crate::OgsError;
use crate::geometry::{PreparedModel, line_y};
use crate::loads::LoadCase;
use crate::methods::{self, MethodResult, SolveOptions, SolveStatus};
use crate::model::{
    DrawdownEnvelope, IntersliceFunction, IntersliceSpec, MaterialModel, MethodKind, Model,
    PIEZOMETRIC_DRY, Point, RapidDrawdown, RapidDrawdownMethod,
};
use crate::report::{RapidDrawdownReport, RapidDrawdownStage, SliceStrength};
use crate::shansep;
use crate::slicer::{Slice, SliceDrawdown};
use crate::strength::model_name;
use crate::surface::Surface;

/// Warning (E20b §2): stage 1 gave `F₁ < 1`; the surface goes on (dropping it would raise the minimum of the search).
pub const STAGE1_UNSTABLE: &str = "rapid_drawdown_stage1_unstable";
/// Warning (E20b §3): a `Kc` outside `[1, Kf]` was carried to the end, with its count.
pub const KC_CLAMPED: &str = "rapid_drawdown_kc_clamped";
/// Warning (E20b §3, E20c §1): `τff = mín(τ₁, τ_Kf)` because a denominator of G-11, of G-8 or of G-12 (`Kf = 1`) is ≤ 0 or
/// `Kf` is not finite.
pub const KC_FALLBACK: &str = "rapid_drawdown_kc_fallback";
/// Warning (E20b §6): a `u` of the B̄ drawdown was clipped to `u ≥ 0`, with its count.
pub const U_CLIPPED: &str = "rapid_drawdown_u_clipped";
/// Informative note (E20b §7): DWW or 1970 without any material with `drawdown`, or B̄ without any material with `bbar`: the
/// drawdown changes no strength, so the function would be absent.
pub const NO_UNDRAINED: &str = "rapid_drawdown_no_undrained";
/// Reason of the failure of a surface (E20j §2): a stress or a strength of a stage is not finite. It is a reason of an
/// error, not a warning: no report is produced with non-finite values.
pub const NON_FINITE_STRENGTH: &str = "rapid_drawdown_non_finite_strength";

fn invalid(msg: impl Into<String>) -> OgsError {
    OgsError::InvalidModel(msg.into())
}

// -------------------------------------------------------------------------------------------------------- validation

/// The rules of the rapid drawdown (E20b §1 and the decisions of the coordinator for AG2-0), after the gate of version. The
/// first error found, in this order:
/// 1. without `analysis.rapid_drawdown`, no material carries `drawdown`;
/// 2. with it: the line of before has the rules of the default line, `water.piezometric_line` (the line of after) is
///    required, and the line of before stays above or at the line of after in every `x` of the model (the union of the
///    vertices of both lines inside `[x_min, x_max]` and those two ends, with the evaluator of lines of the engine; outside
///    the model nothing is required);
/// 3. `drawdown` only on a `mohr_coulomb` material, with `c_r ≥ 0` and `0 ≤ phi_r < 90`, and without `joints` or
///    `anisotropy` in the same material (E20c §2: preventive, documented; the material that drains keeps them) and
///    without `piezometric: "dry"` (E20c §3: a dry material has no undrained strength);
/// 4. the method decides which field is read: `drawdown` does not go with `"bbar"`, `bbar` does not go with
///    `duncan_3_stage` or `usace_2_stage`;
/// 5. one source of `u`: no material with `piezometric` (other than `"dry"`), `pore_grid`, `ru` or `hu`, and no
///    `water.piezometrics` or `water.pore_grids` with entries; a `"dry"` material carries no `bbar` (E20c §3) but may
///    carry `unit_weight_sat` (E20r: it is ignored, the material weighs `unit_weight` in every stage, see [`drop_pore_model`]);
/// 6. the incompatibles: `analysis.seismic` with `kh` or `kv` ≠ 0, `reinforcements`, the tension crack,
///    `analysis.probabilistic`, `bbar_fill`, `excess_pore_pressure`, and any method other than `bishop`, `spencer` and
///    `morgenstern_price`.
///
/// `Ok` for a document without the two fields.
pub fn validate(model: &Model) -> Result<(), OgsError> {
    let Some(spec) = &model.analysis.rapid_drawdown else {
        if let Some(i) = model.materials.iter().position(|m| m.drawdown.is_some()) {
            return Err(invalid(format!(
                "materials[{i}].drawdown exige analysis.rapid_drawdown"
            )));
        }
        return Ok(());
    };
    validate_line(
        "analysis.rapid_drawdown.piezometric_line_before",
        &spec.piezometric_line_before,
    )?;
    let after = model
        .water
        .as_ref()
        .and_then(|w| w.piezometric_line.as_deref());
    // A malformed line of after is reported by `geometry::resolve_water`, as for every document, when the model is prepared.
    let Some(after) = after else {
        return Err(invalid(
            "con analysis.rapid_drawdown, water.piezometric_line es obligatoria (es la línea de después del desembalse)",
        ));
    };
    check_before_above(&spec.piezometric_line_before, after, model_x_range(model))?;
    for (i, m) in model.materials.iter().enumerate() {
        let Some(envelope) = &m.drawdown else {
            continue;
        };
        if m.model != MaterialModel::MohrCoulomb {
            return Err(invalid(format!(
                "materials[{i}].drawdown: solo un material mohr_coulomb admite drawdown, y el material '{}' es \"{}\"",
                m.id,
                model_name(m.model)
            )));
        }
        if !(envelope.c_r.is_finite() && envelope.c_r >= 0.0) {
            return Err(invalid(format!(
                "el c_r del material '{}' debe ser >= 0, no {}",
                m.id, envelope.c_r
            )));
        }
        if !(envelope.phi_r.is_finite() && envelope.phi_r >= 0.0 && envelope.phi_r < 90.0) {
            return Err(invalid(format!(
                "el phi_r del material '{}' debe estar en [0, 90), no {}",
                m.id, envelope.phi_r
            )));
        }
        // E20c §2: a joint or the modifier would decide the drained strength of stage 1 and then be left out of the
        // undrained strength of stage 2 (or, with a nonlinear joint, be solved again over `τff` by the loop of σ′n).
        // Until there is a formulation and an oracle for the coupling, the document is rejected; a material without
        // `drawdown` keeps them.
        if m.joints.is_some() {
            return Err(invalid(format!(
                "materials[{i}].joints no se admite en un material con drawdown (la resistencia de una etapa no se sustituye por una junta; E20c §2)"
            )));
        }
        if m.anisotropy.is_some() {
            return Err(invalid(format!(
                "materials[{i}].anisotropy no se admite en un material con drawdown (la resistencia no drenada de una etapa no lleva el modificador; E20c §2)"
            )));
        }
        // E20c §3: a dry material has no retained water, so it has no undrained strength to compute either: `dry`
        // is for the materials that drain.
        if m.piezometric.as_deref() == Some(PIEZOMETRIC_DRY) {
            return Err(invalid(format!(
                "materials[{i}] con piezometric \"{PIEZOMETRIC_DRY}\" no admite drawdown (un material seco no tiene presión de agua retenida ni resistencia no drenada; E20c §3)"
            )));
        }
    }
    match spec.method {
        RapidDrawdownMethod::Bbar => {
            if let Some(i) = model.materials.iter().position(|m| m.drawdown.is_some()) {
                return Err(invalid(format!(
                    "materials[{i}].drawdown no va con analysis.rapid_drawdown.method \"bbar\" (el método B̄ usa materials[].bbar)"
                )));
            }
        }
        RapidDrawdownMethod::Duncan3Stage | RapidDrawdownMethod::Usace2Stage => {
            if let Some(i) = model.materials.iter().position(|m| m.bbar.is_some()) {
                return Err(invalid(format!(
                    "materials[{i}].bbar no va con analysis.rapid_drawdown.method \"{}\" (la envolvente R va en materials[].drawdown)",
                    spec.method.as_str()
                )));
            }
        }
    }
    let one_source = "con analysis.rapid_drawdown todo material toma su u de la línea por defecto";
    for (i, m) in model.materials.iter().enumerate() {
        if let Some(id) = m.piezometric.as_deref()
            && id != PIEZOMETRIC_DRY
        {
            return Err(invalid(format!(
                "{one_source}: materials[{i}].piezometric \"{id}\" no se admite (solo \"{PIEZOMETRIC_DRY}\")"
            )));
        }
        // E20b §1 allows `piezometric: "dry"` on a material that drains, that «counts the same before and after»: the
        // material stays dry (u = 0) in every stage, which the orchestration applies. E20r (H-A5, a decision of the
        // user) admits it with `unit_weight_sat` too: a dry material weighs `γ` in every stage and with every method
        // (F10.2.5, as in the static analysis; the rule of E20g §1 does not apply to it, a dry material has no line of
        // its own), so the field is ignored and the report says so (`dry_unit_weight_sat_ignored`). `drop_pore_model` is
        // where the stages stop reading it.
        if m.piezometric.as_deref() == Some(PIEZOMETRIC_DRY) {
            // E20c §3: with `drawdown` it was rejected above; with `bbar` (read by `method: "bbar"`) there is no water to
            // withdraw from a dry material either.
            if m.bbar.is_some() {
                return Err(invalid(format!(
                    "{one_source}: materials[{i}] con piezometric \"{PIEZOMETRIC_DRY}\" no admite bbar (un material seco no tiene presión de agua retenida; E20c §3)"
                )));
            }
        }
        for (field, present) in [
            ("pore_grid", m.pore_grid.is_some()),
            ("ru", m.ru.is_some()),
            ("hu", m.hu.is_some()),
        ] {
            if present {
                return Err(invalid(format!(
                    "{one_source}: materials[{i}].{field} no se admite"
                )));
            }
        }
    }
    if let Some(water) = &model.water {
        let (lines, grids) = (
            water.piezometrics.as_deref().is_some_and(|l| !l.is_empty()),
            water.pore_grids.as_deref().is_some_and(|g| !g.is_empty()),
        );
        for (field, entries) in [("piezometrics", lines), ("pore_grids", grids)] {
            if entries {
                return Err(invalid(format!(
                    "{one_source}: water.{field} no se admite (debe estar vacío o ausente)"
                )));
            }
        }
    }
    if let Some(seismic) = &model.analysis.seismic
        && (seismic.kh != 0.0 || seismic.kv != 0.0)
    {
        return Err(invalid(
            "analysis.seismic con kh o kv distintos de 0 es incompatible con analysis.rapid_drawdown",
        ));
    }
    if !model.reinforcements.is_empty() {
        return Err(invalid(
            "reinforcements es incompatible con analysis.rapid_drawdown",
        ));
    }
    if model.analysis.tension_crack.is_some() {
        return Err(invalid(
            "analysis.tension_crack es incompatible con analysis.rapid_drawdown",
        ));
    }
    if model.analysis.probabilistic.is_some() {
        return Err(invalid(
            "analysis.probabilistic es incompatible con analysis.rapid_drawdown",
        ));
    }
    if let Some(i) = model.materials.iter().position(|m| m.bbar_fill.is_some()) {
        return Err(invalid(format!(
            "materials[{i}].bbar_fill es incompatible con analysis.rapid_drawdown"
        )));
    }
    for (i, load) in model.loads.iter().enumerate() {
        let marked = match load {
            crate::model::Load::Udl(u) => u.excess_pore_pressure.is_some(),
            crate::model::Load::Line(_) => false,
        };
        if marked {
            return Err(invalid(format!(
                "loads[{i}].excess_pore_pressure es incompatible con analysis.rapid_drawdown"
            )));
        }
    }
    for method in &model.analysis.methods {
        if !matches!(
            method,
            crate::model::MethodKind::Bishop
                | crate::model::MethodKind::Spencer
                | crate::model::MethodKind::MorgensternPrice
        ) {
            return Err(invalid(format!(
                "analysis.methods: \"{}\" no se admite con analysis.rapid_drawdown (solo bishop, spencer y morgenstern_price)",
                crate::method_name(*method)
            )));
        }
    }
    Ok(())
}

/// A piezometric line has the rules of the default line (as `geometry::resolve_water`): at least 2 points, finite, `x`
/// strictly increasing. `name` is the path named in the message.
fn validate_line(name: &str, line: &[Point]) -> Result<(), OgsError> {
    if line.len() < 2 {
        return Err(invalid(format!("{name} necesita al menos 2 puntos")));
    }
    if line.iter().any(|p| !(p[0].is_finite() && p[1].is_finite())) {
        return Err(invalid(format!("coordenadas no finitas en {name}")));
    }
    if line.windows(2).any(|w| w[1][0] <= w[0][0]) {
        return Err(invalid(format!(
            "{name} debe tener x estrictamente creciente"
        )));
    }
    Ok(())
}

/// The `x` range of the model: the bounding box of the vertices of the regions, the same as `PreparedModel::new` (which
/// rejects a model without regions or with non-finite coordinates). `None` when it cannot be told here.
fn model_x_range(model: &Model) -> Option<(f64, f64)> {
    let (mut x_min, mut x_max) = (f64::INFINITY, f64::NEG_INFINITY);
    let mut any = false;
    for region in &model.regions {
        for p in &region.polygon {
            if !(p[0].is_finite()) {
                return None;
            }
            x_min = x_min.min(p[0]);
            x_max = x_max.max(p[0]);
            any = true;
        }
    }
    any.then_some((x_min, x_max))
}

/// The decision «in every `x`» (E20b §1, as the coordinator closed it for AG2-0): the line of before stays above or at the
/// line of after (the equality is allowed) **inside the model only**, at the union of the vertices of both lines that fall in
/// `[x_min, x_max]` and at those two ends, both evaluated with `line_y`, the evaluator of lines of the engine (constant
/// outside the ends). Outside the model nothing is required: two lines that cross beyond `x_max` (or before `x_min`) are
/// accepted. Without a telling `x` range (`ends` is `None`: no regions or a non-finite abscissa, which `PreparedModel::new`
/// rejects) every vertex is checked. The first offending `x` is named.
fn check_before_above(
    before: &[Point],
    after: &[Point],
    ends: Option<(f64, f64)>,
) -> Result<(), OgsError> {
    let inside = |x: &f64| ends.is_none_or(|(x_min, x_max)| *x >= x_min && *x <= x_max);
    let mut xs: Vec<f64> = before
        .iter()
        .chain(after)
        .map(|p| p[0])
        .filter(inside)
        .collect();
    if let Some((x_min, x_max)) = ends {
        xs.extend([x_min, x_max]);
    }
    xs.sort_by(f64::total_cmp);
    xs.dedup();
    for x in xs {
        if let (Some(y_before), Some(y_after)) = (line_y(before, x), line_y(after, x))
            && y_before < y_after
        {
            return Err(invalid(format!(
                "analysis.rapid_drawdown.piezometric_line_before queda por debajo de water.piezometric_line en x = {x} \
                 ({y_before} < {y_after}): la línea de antes debe quedar por encima o al nivel de la de después en todo x"
            )));
        }
    }
    Ok(())
}

// ----------------------------------------------------------------------------------------------------------- the envelope
//
// The pure functions of the strength of the DWW (EM 1110-2-1902, appendix G), as `X57_lib.py` computes them
// (`kc1_envelope`, `tau_ff`, `composite_s2`). Each one carries in its signature everything the physics reads, in the
// units of the model (psf or kPa) and degrees, and returns what the report and the notes need; the figures of the
// manual and of the prototype are checked to 1e-12 in `tests/ag2_unidades.rs` (`drawdown_unidades.json`).

/// The envelope of `Kc = 1` of the DWW (G-5, G-6): `d = c_r·cos φ_r·cos φ′/(1 − sin φ_r)` and
/// `tan ψ = sin φ_r·cos φ′/(1 − sin φ_r)`. With `cos φ′`, as the USACE, SLOPE/W, xslope and the source of cSlope (the wheel
/// 0.1.0 leaves it out and is no oracle).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Kc1Envelope {
    /// The intercept `d`.
    pub d: f64,
    /// The slope `ψ`, in degrees.
    pub psi_deg: f64,
    /// `tan ψ`.
    pub tan_psi: f64,
}

impl Kc1Envelope {
    /// G-9: `τ(Kc = 1) = d + σ′c·tan ψ`, with a negative `σ′c` taken as 0 (E20b §3).
    pub fn tau(&self, sigma_c: f64) -> f64 {
        self.d + sigma_c.max(0.0) * self.tan_psi
    }
}

/// G-5 and G-6 from `c_r`, `φ_r` and `φ′` (degrees).
///
/// `d = c_r·cos φ_r·cos φ′/(1 − sin φ_r)` and `tan ψ = sin φ_r·cos φ′/(1 − sin φ_r)`, with `cos φ′` as the USACE,
/// SLOPE/W (ec. 77-78), xslope and the source of cSlope have it (`X57_lib.py::kc1_envelope`).
pub fn kc1_envelope(c_r: f64, phi_r_deg: f64, phi_deg: f64) -> Kc1Envelope {
    // E20j §2: `1 − sin φ_r` cancels to exactly 0 in `f64` for `φ_r ≥ 89,9999994°` (an angle the document admits), and
    // `cos φ_r` loses its relative accuracy the same way. With the complement `ω = 90° − φ_r` (an exact subtraction near
    // 90°) the three terms are accurate over the whole range: `sin φ_r = cos ω`, `cos φ_r = sin ω` and
    // `1 − sin φ_r = 2·sin²(ω/2)`.
    let omega = (90.0 - phi_r_deg).to_radians();
    let (sin_pr, cos_pr) = (omega.cos(), omega.sin());
    let one_minus_sin = 2.0 * (0.5 * omega).sin().powi(2);
    let cos_p = phi_deg.to_radians().cos();
    let d = c_r * cos_pr * cos_p / one_minus_sin;
    let tan_psi = sin_pr * cos_p / one_minus_sin;
    Kc1Envelope {
        d,
        psi_deg: tan_psi.atan().to_degrees(),
        tan_psi,
    }
}

/// G-7 (with `c′ = 0`) or G-8 (with `c′ > 0` and `σ′fc > c′·cos φ′`): `Kf`; `None` when it is not finite, which turns on the
/// fallback of G-11/G-8 (`X57_lib.py::tau_ff`).
pub fn kf(c: f64, phi_deg: f64, sigma_fc: f64) -> Option<f64> {
    let phi = phi_deg.to_radians();
    let (sin, cos) = (phi.sin(), phi.cos());
    let value = if c == 0.0 {
        // G-7: it does not read σ′fc.
        (1.0 + sin) / (1.0 - sin)
    } else {
        let cc = c * cos;
        if sigma_fc > cc {
            // G-8.
            (sigma_fc + cc) * (1.0 + sin) / ((sigma_fc - cc) * (1.0 - sin))
        } else {
            return None;
        }
    };
    value.is_finite().then_some(value)
}

/// G-10: `τ(Kc = Kf) = c′ + σ′c·tan φ′`, with a negative `σ′c` taken as 0.
pub fn tau_kf(c: f64, phi_deg: f64, sigma_c: f64) -> f64 {
    c + sigma_c.max(0.0) * phi_deg.to_radians().tan()
}

/// G-11: `Kc = σ′1c/σ′3c`, with `σ′1c = σ′fc + τfc·(1 + sin φ′)/cos φ′` and `σ′3c = σ′fc − τfc·(1 − sin φ′)/cos φ′`, where
/// `σ′fc` is the normal on the plane of failure (X53 §1.2); `None` when `σ′3c ≤ 0`, which turns on the fallback.
pub fn kc(sigma_fc: f64, tau_fc: f64, phi_deg: f64) -> Option<f64> {
    let phi = phi_deg.to_radians();
    let (sin, cos) = (phi.sin(), phi.cos());
    let sigma_1c = sigma_fc + tau_fc * (sin + 1.0) / cos;
    let sigma_3c = sigma_fc + tau_fc * (sin - 1.0) / cos;
    (sigma_3c > 0.0).then(|| sigma_1c / sigma_3c)
}

/// G-12: `τff = ((Kf − Kc)·τ(Kc = 1) + (Kc − 1)·τ(Kc = Kf))/(Kf − 1)`; with `Kc = 1` it gives `τ(Kc = 1)` and with `Kc = Kf`,
/// `τ(Kc = Kf)`. The denominator is `Kf − 1`: with `Kf = 1` (`c′ = 0` and `φ′ = 0`, G-7) the formula has no value and
/// `tau_ff` takes the fallback (E20c §1).
///
/// It is evaluated as the convex combination it is, `w₁·τ(Kc = 1) + w₂·τ(Kc = Kf)` with `w₁ = (Kf − Kc)/(Kf − 1)` and
/// `w₂ = (Kc − 1)/(Kf − 1)` (E20j §2): the same formula with the division first, so a `Kf` that is finite but enormous does
/// not overflow in the products (before: `τff = inf`), the two ends are exact and the result lies between the two
/// strengths. A weight of 0 drops its term, so an end that is not finite does not turn `0·inf` into `NaN`.
pub fn tau_ff_g12(kc: f64, kf: f64, tau_kc1: f64, tau_kf: f64) -> f64 {
    let span = kf - 1.0;
    let term = |w: f64, tau: f64| if w == 0.0 { 0.0 } else { w * tau };
    term((kf - kc) / span, tau_kc1) + term((kc - 1.0) / span, tau_kf)
}

/// `mín(a, b)` that does not swallow a `NaN`: `f64::min` answers the finite operand, which turned a `NaN` of the envelope
/// into a finite `τff` that was wrong (E20j §2).
fn min_strict(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else {
        a.min(b)
    }
}

/// The undrained strength of one slice of a material with `drawdown` (G-9 to G-12) and what the physics found on the way.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct UndrainedStrength {
    /// `τff` of stage 2 (`SliceDrawdown::tau_ff`).
    pub tau_ff: f64,
    /// `Kc` after the clamping to `[1, Kf]` (`SliceDrawdown::kc`); `None` with the fallback.
    pub kc: Option<f64>,
    /// `Kf`; `None` when it is not finite (the fallback).
    pub kf: Option<f64>,
    /// G-9 at this slice: `τ(Kc = 1)`.
    pub tau_kc1: f64,
    /// G-10 at this slice: `τ(Kc = Kf)`.
    pub tau_kf: f64,
    /// A `Kc` outside `[1, Kf]` was carried to the end: the warning `rapid_drawdown_kc_clamped` (E20b §3). Never silently.
    pub clamped: bool,
    /// `τff = mín(τ₁, τ_Kf)` because a denominator of G-11 or of G-8 is ≤ 0 or `Kf` is not finite: the warning
    /// `rapid_drawdown_kc_fallback` (E20b §3).
    pub fallback: bool,
}

/// The undrained strength of a slice from the stresses of stage 1 (`σ′c = N′/Δℓ`, `τc = S/Δℓ`), the strength `c′`, `φ′`
/// of its material and the envelope R: G-9 (`τ₁`), G-10 (`τ_Kf`), G-7 or G-8 (`Kf`), G-11 (`Kc`, carried to `[1, Kf]` with its
/// flag) and G-12 (`τff`), or the fallback with its flag. A negative `σ′c` is taken as 0 in G-9 and G-10.
///
/// `σ′fc = σ′c` and `τfc = τc`: the normal and the shear on the plane of failure (X53 §1.2). Never clamped in silence:
/// `clamped` is the note `rapid_drawdown_kc_clamped` and `fallback` the note `rapid_drawdown_kc_fallback`
/// (`X57_lib.py::tau_ff` with `kc_clamp = true`, `nonneg = true`).
///
/// The fallback is taken when a denominator is ≤ 0: of G-11 (`σ′3c ≤ 0`), of G-8 (`Kf` not finite) or of G-12 (`Kf = 1`,
/// which is the case of `c′ = 0` and `φ′ = 0`, where G-7 gives `Kf = 1` and the interpolation of G-12 has no span; before
/// E20c §1 it was `0/0 = NaN`, and a `converged` stage 2 carried it as `tau_ff: null`).
pub fn tau_ff(
    sigma_c: f64,
    tau_c: f64,
    c: f64,
    phi_deg: f64,
    envelope: &Kc1Envelope,
) -> UndrainedStrength {
    let tau_kc1 = envelope.tau(sigma_c); // G-9
    let tau_kf = tau_kf(c, phi_deg, sigma_c); // G-10
    let kf = kf(c, phi_deg, sigma_c); // G-7 or G-8
    match (kc(sigma_c, tau_c, phi_deg), kf) {
        (Some(kc), Some(kf)) if kf - 1.0 > 0.0 => {
            // G-11, carried to [1, Kf]: `min(max(Kc, 1), Kf)`, as cSlope and xslope do.
            let clamped = kc.max(1.0).min(kf);
            UndrainedStrength {
                tau_ff: tau_ff_g12(clamped, kf, tau_kc1, tau_kf), // G-12
                kc: Some(clamped),
                kf: Some(kf),
                tau_kc1,
                tau_kf,
                clamped: clamped != kc,
                fallback: false,
            }
        }
        // A denominator of G-11, of G-8 or of G-12 is ≤ 0: `τff = mín(τ₁, τ_Kf)`.
        _ => UndrainedStrength {
            tau_ff: min_strict(tau_kc1, tau_kf),
            kc: None,
            kf,
            tau_kc1,
            tau_kf,
            clamped: false,
            fallback: true,
        },
    }
}

/// The composite envelope of 1970 (G-18, G-19): `s₂ = mín(c′ + σ′c·tan φ′, c_r + σ′c·tan φ_r)`, the lower envelope, which
/// also covers the parallel case; a negative `σ′c` is taken as 0 (E20b §3).
pub fn envelope_1970(sigma_c: f64, c: f64, phi_deg: f64, c_r: f64, phi_r_deg: f64) -> f64 {
    let sc = sigma_c.max(0.0);
    let drained = c + sc * phi_deg.to_radians().tan();
    let undrained = c_r + sc * phi_r_deg.to_radians().tan();
    min_strict(drained, undrained)
}

// -------------------------------------------------------------------------------------------------------- orchestration

/// Why a surface has no outcome (E20b §7).
#[derive(Debug)]
pub(crate) enum SurfaceError {
    /// The surface cannot be cut (the reason of the slicer, as in the path without a drawdown), the two slicings do
    /// not share the partition, or a base along a contact changes material between stage 1 and stage 2 with an
    /// envelope involved (E20c §4); the reason says which.
    NoValidSurface(String),
    /// SHANSEP gave a strength that is not finite (E16y): the analysis fails naming the material, as without a drawdown.
    Shansep(shansep::ShansepError),
    /// A stress or a strength of a stage is not finite (E20j §2: an overflow of the envelope R, a `NaN` of the stresses of
    /// stage 1): the stage cannot be solved, and the surface fails with [`NON_FINITE_STRENGTH`] and the slice and the field
    /// that failed, instead of producing a report with `null` in the strengths. In a search (E20l §2) it is no discard: the
    /// candidate is recorded (`CandidateErrors`) and the analysis aborts with this reason and the surface.
    NonFinite(String),
}

impl SurfaceError {
    /// The error of the analysis; `model` names the material of SHANSEP.
    pub(crate) fn into_ogs(self, model: &Model) -> OgsError {
        match self {
            SurfaceError::NoValidSurface(reason) => OgsError::NoValidSurface(reason),
            SurfaceError::Shansep(error) => crate::shansep_invalid(model, error),
            SurfaceError::NonFinite(reason) => OgsError::NoValidSurface(reason),
        }
    }
}

/// The envelope R by material (the order of `Model.materials`); `None`: the material drains freely in every stage.
pub(crate) fn envelopes(model: &Model) -> Vec<Option<DrawdownEnvelope>> {
    model.materials.iter().map(|m| m.drawdown).collect()
}

/// Everything the orchestration of one surface reads (`X57_lib.py`, `rapid_drawdown`): the prepared model (the line of
/// **after**, `γw`, the materials) and the document (the line of **before** and the method, in `spec`); the surface and
/// its number of slices, with the load case, to cut the slices of before and of after on the same geometry; the envelope R
/// by material; the method of equilibrium and its options, with the function of interslice, to solve each stage.
#[derive(Clone, Copy)]
pub(crate) struct SurfaceRequest<'a> {
    pub model: &'a Model,
    pub pm: &'a PreparedModel,
    pub spec: &'a RapidDrawdown,
    /// By material; see [`envelopes`].
    pub envelopes: &'a [Option<DrawdownEnvelope>],
    pub surface: &'a Surface,
    pub n: usize,
    pub load_case: &'a LoadCase,
    pub method: MethodKind,
    pub opts: &'a SolveOptions,
    pub interslice: Option<&'a IntersliceSpec>,
}

/// The prepared model of the stage `stage` of the drawdown of `model` (E20i §2): the same context that stage used to cut its
/// slices and to solve its forces — the line of the stage, the line of the weight of the soil (E20g §1) and the rule of
/// `u` (E20b §1 and §6, E20i §1) —, so that the diagnostic of the faces of E13k reads what the slices read. `pm` is the
/// prepared model of the document; `stage` is the number of the stage of the block `rapid_drawdown` (the single solve of
/// the B̄ method is the state of after, whatever its number); `soil_weight_before_line` is the decision of the analysis, once
/// per surface (`RapidDrawdownReport::soil_weight_before_line`, E20m §6): this function never decides it again, because the
/// slices of a report may not refine the partition on which the analysis decided.
pub(crate) fn stage_prepared(
    pm: &PreparedModel,
    model: &Model,
    spec: &RapidDrawdown,
    stage: u32,
    soil_weight_before_line: bool,
) -> PreparedModel {
    let before = spec.piezometric_line_before.as_slice();
    let first = stage <= 1 && spec.method != RapidDrawdownMethod::Bbar;
    let rule = StageRule::of(model, spec);
    let mut out = if first {
        stage_model(pm, Some(before), None)
    } else {
        stage_model(pm, None, weight_line_if(soil_weight_before_line, spec))
    };
    out.stage_u = Some(if first { rule.drained() } else { rule });
    out
}

/// What the orchestration gives back for one surface (E20b §7): the result of the stage that governs, its slices, the
/// block `rapid_drawdown` of the report, the notes of the surface and the strength entries of SHANSEP of that stage.
pub(crate) struct SurfaceOutcome {
    /// The result of the stage that governs the final factor of safety (its `fos` is `fos_final`), with the status, the
    /// iterations and `λ` of that stage. When stage 1 does not converge it is the result of stage 1, without a factor.
    pub result: MethodResult,
    /// The slices of the governing stage, with `drawdown` on those of materials with `drawdown`.
    pub slices: Vec<Slice>,
    /// The block `rapid_drawdown` of the report: the stages, the final factor of safety and the counts.
    pub report: RapidDrawdownReport,
    /// The codes of the notes of the surface, in a fixed order: the notes of the model (the water over the ground, the
    /// loads outside the mass, the rigid wall, the ends of a searched surface), then the notes of the slicing (E10a),
    /// the note of SHANSEP, the warnings of §7 and the informative note.
    pub notes: Vec<String>,
    /// The entries of `MethodReport.strength` of the governing stage: the loop of σ′n with its passes and the SHANSEP
    /// bases (F8.10), in the order of the index; empty without them.
    pub strength: crate::report::StrengthReport,
    /// The slicing of the governing stage truncated the mass (E10a, `truncated_mass`): the surface of the report is the
    /// analysed range, as in `analyze_method` (E13l-7).
    pub truncated: bool,
    /// The prepared model of the stage that governs (E20i §2): the line of the stage, the line of the weight and the rule
    /// of `u` that cut its slices, which the diagnostic of E13k must read on the faces of those slices.
    pub stage_pm: PreparedModel,
}

// -------------------------------------------------------------------------------------------- the pieces of the stages

/// The prepared model of a document with `analysis.rapid_drawdown`, as every stage reads it: without the pore model of
/// v0.10 (E20b §1, E20c §3: with a drawdown every material takes its `u` from the line of the stage, and `dry` is applied by
/// [`StageRule`]) and, E20r, without the `unit_weight_sat` of the dry materials: a material `piezometric: "dry"` weighs `γ`
/// in every stage and with every method (F10.2.5, as in the static analysis, where `PoreModel` gives it no level), whatever
/// `γsat` it declares. The weight of the stages reads `γsat` under the line of the weight (E20g §1), and a dry material
/// has no line of its own, so the field is not read: the model is the one of the document without it, bit for bit (the
/// weight rule [`soil_weight_rule_active`] included, which never sees a `γsat` there). The report says it with the note
/// `dry_unit_weight_sat_ignored` (see `lib.rs`).
pub(crate) fn drop_pore_model(pm: &mut PreparedModel) {
    if let Some(pore) = pm.pore.as_ref() {
        for (material, resolved) in pm.materials.iter_mut().enumerate() {
            if pore
                .of(material)
                .is_some_and(|mp| mp.source == crate::pore::PoreSource::Dry)
            {
                resolved.unit_weight_sat = None;
            }
        }
    }
    pm.pore = None;
}

/// The prepared model of one stage: the line of that stage (the one of **before** when `line` is `Some`, the one of
/// **after**, the `pm` of the request, when it is `None`), the rule of `u` of E20b §1 and the line of the weight of the
/// soil (E20g §1: `weight_line`, the line of **before** in the stages after the first one and in B̄; `None` in stage 1,
/// where the line of the stage is the line of before).
///
/// With `analysis.rapid_drawdown` *every* material takes its `u` from the default line: the one of before in stage 1 and
/// the one of after in stages 2 and 3. The v0.10 fields that would change it (`piezometric`, `pore_grid`, `ru`, `hu`)
/// are `InvalidModel` with a drawdown (the validator), and so are `bbar_fill` and `excess_pore_pressure`: the excess of
/// `B̄` of F10.5 does not exist here. So the prepared model of a stage carries **no** `pore` model (`None`), which is the
/// rule of v0.9 over the line of the stage — and the `u` of `dry` and the `B̄` of the drawdown (E20b §6) are
/// [`StageRule`], computed here, not by F10.5. This is also what keeps the wave out of the stubs of wave 1
/// (`AG-W1a`/`AG-W1b` in `pore.rs`). The line of the weight never reaches `u`, the ponded water or the thrust: those read
/// `piezometric`, the line of the stage.
fn stage_model(
    pm: &PreparedModel,
    line: Option<&[Point]>,
    weight_line: Option<&[Point]>,
) -> PreparedModel {
    let mut out = pm.clone();
    out.pore = None;
    out.stage_u = None;
    out.weight_line = weight_line.map(|l| l.to_vec());
    if let Some(line) = line {
        out.piezometric = Some(line.to_vec());
    }
    out
}

/// The line that weighs the soil in the stages after the first one and in the B̄ solve (E20g §1) when the weight rule is
/// `active` ([`soil_weight_rule_active`]), or `None` when it is inert. With an inert rule the stage weighs the soil with
/// its own line, as the static analysis does: a redundant split of a column at the line of before (the same unit weight
/// on both sides) can change the weight of a slice by one ULP while leaving the factor of safety alone, and E20g §3 asks
/// for the identity, so the stage values are the ones of the static model bit for bit (E20j §3).
fn weight_line_if(active: bool, spec: &RapidDrawdown) -> Option<&[Point]> {
    active.then_some(spec.piezometric_line_before.as_slice())
}

/// Rounding allowance of the ordinates of a piece of a column in [`soil_weight_rule_active`]: 256 ULP, relative to the
/// largest ordinate of the piece (the interpolation of an edge and the chord of a base differ by a few ULPs).
const ORDINATE_ROUNDING: f64 = 256.0 * f64::EPSILON;

/// E20g §3, E20l §1: the weight rule is active on a surface when some **soil column of that surface** has a piece of a
/// material with a `unit_weight_sat` other than its `unit_weight`: only then can the line of before change the weight of
/// a slice. A material that no region carries, or a region that no column of the surface crosses, never activates it:
/// the declaration of a material is not a column. With none (no field, the same weight over and under the water, or a
/// surface that stays off the region) the line of before changes the weight of no slice and the partition of the static
/// analysis stays where it was.
///
/// `slices` are those of the partition **before** the rule can add cuts (the decision is taken once per surface, here, and
/// travels in `RapidDrawdownReport::soil_weight_before_line`, E20m §6; nothing decides it again on the slices of a report): the stage 1 slices of the DWW and the 1970
/// method (their partition already has the vertices of both lines whatever the rule says) and the slicing of B̄ without
/// the cuts that only the rule asks for. Deciding with them breaks the circle (the columns depend on the partition, the
/// partition on the rule): when the rule is inert the partition **is** that one, so the decision is made on the columns
/// the final slices have; when it is active it only adds cuts. A column is read as the slicer reads it: at the midpoint of
/// the slice, between the middle of its base and the ground (the very interval that `column_stress` weighs). Every
/// candidate of a search decides with its own columns, so the activation never depends on the other candidates.
///
/// **Tolerance of the height (E20m §1).** A piece counts only if its height exceeds `max(pm.tol(), ORDINATE_ROUNDING ·
/// |ordinates|)`. A slice whose chord is an edge of the region (a vertex on the arc and a crossing of the arc with the
/// edge, or two crossings) has an overlap of exactly 0 with the material below the edge, and the ordinates of the column
/// and of the base are computed along different roads, so the difference is one or a few ULPs, positive or negative at
/// random: a strict `>` would turn the rounding of the interpolation into a re-cut of the whole surface. `pm.tol()` is
/// the geometric tolerance of the model (E12c: `1e-9·scale`) and the one that `face_side` gives to a sliver of soil
/// (V021: a layer thinner than the tolerance is float noise of a base on an interface, not soil); the relative term is
/// for models far from the origin, where the ULP of the ordinates exceeds that tolerance. A piece above it is soil and
/// activates the rule, as before.
pub(crate) fn soil_weight_rule_active(pm: &PreparedModel, slices: &[Slice]) -> bool {
    let uses_sat = |m: &crate::strength::ResolvedMaterial| {
        m.unit_weight_sat.is_some_and(|gs| gs != m.unit_weight)
    };
    // Cheap exit, and the identity with the static analysis: no material with a distinct `γsat` anywhere.
    if !pm.materials.iter().any(uses_sat) {
        return false;
    }
    let tol = pm.tol();
    let (mut column, mut scratch) = (Vec::with_capacity(8), Vec::with_capacity(8));
    slices.iter().any(|s| {
        if methods::is_inert(s) {
            return false;
        }
        let x_mid = 0.5 * (s.x_left + s.x_right);
        let y_base = 0.5 * (s.y_base_left + s.y_base_right);
        pm.column(x_mid, &mut column, &mut scratch);
        column.iter().any(|&(lo, hi, material)| {
            let (top, bottom) = (hi.min(s.y_top_mid), lo.max(y_base));
            // The ordinates of the piece carry the rounding of their interpolation: a height of that size is not soil.
            let ordinates = hi
                .abs()
                .max(lo.abs())
                .max(y_base.abs())
                .max(s.y_top_mid.abs());
            top - bottom > tol.max(ORDINATE_ROUNDING * ordinates)
                && uses_sat(&pm.materials[material])
        })
    })
}

/// The rule of `u` of a stage of the rapid drawdown (E20b §1 and §6; E20c §4; E20i §1), applied **before** every consumer
/// of the stresses: the choice of the material on a contact (`slicer::resolve_contact` reads `PreparedModel::stage_u`),
/// the slices of the stage ([`cut`], before SHANSEP evaluates `σ′v` and `Su`) and, through them, the search. `None` for a
/// material that follows the line of the stage.
///
/// The two rules are **independent**, not exclusive: `dry` is a property of the material and holds in every stage and with
/// every method of the drawdown, and `B̄` is a property of the method. A material that is `dry` takes `u = 0` whatever the
/// method says (E20i §1: before, the method `bbar` replaced the `dry` vector and a dry material took the hydrostatic
/// pressure of the line of after); the other materials keep the `u` of the method.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct StageRule {
    /// By material, whether it is `piezometric: "dry"` (`u = 0` in every stage and with every method).
    dry: Vec<bool>,
    /// By material, whether it carries `drawdown` **and** the stage is one that uses its undrained strength (stages 2 and
    /// 3, E20b §4 and §5). The strength of a vertical face through it has no supported definition (E20i §2).
    undrained: Vec<bool>,
    /// The `B̄` of the drawdown; `None` in the DWW and in the method of 1970.
    bbar: Option<BbarRule>,
}

/// The `B̄` of the drawdown (E20b §6): by material, its `B̄` (`None`: it drains with the line of after), and the line of
/// before.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct BbarRule {
    bbar: Vec<Option<f64>>,
    before: Vec<Point>,
}

impl StageRule {
    /// The rule of a stage that uses the undrained strength (stages 2 and 3, and the single solve of B̄, where no
    /// material has `drawdown`): `dry` in every method, and `B̄` in the method `bbar`.
    pub(crate) fn of(model: &Model, spec: &RapidDrawdown) -> StageRule {
        StageRule {
            dry: (0..model.materials.len()).map(|i| dry(model, i)).collect(),
            undrained: model
                .materials
                .iter()
                .map(|m| m.drawdown.is_some())
                .collect(),
            bbar: (spec.method == RapidDrawdownMethod::Bbar).then(|| BbarRule {
                bbar: model.materials.iter().map(|m| m.bbar).collect(),
                before: spec.piezometric_line_before.clone(),
            }),
        }
    }

    /// The rule of stage 1 (E20b §2): every material drains with `c′`, `φ′`, so no face has an undrained strength.
    pub(crate) fn drained(mut self) -> StageRule {
        self.undrained.iter_mut().for_each(|u| *u = false);
        self
    }

    /// Whether some material has an undrained strength in this stage (a face can cross it).
    pub(crate) fn any_undrained(&self) -> bool {
        self.undrained.iter().any(|&u| u)
    }

    /// Whether a vertical face that crosses `material` has no supported strength in this stage: the material carries
    /// `drawdown` and the stage uses its undrained strength, which is defined on the base of a slice (`σ′c`, `τc` of its
    /// own stage 1) and not on a face. No `τff` is assumed on a face (E20i §2).
    pub(crate) fn face_strength_undefined(&self, material: usize) -> bool {
        self.undrained.get(material).copied().unwrap_or(false)
    }

    /// The water of the stage at the point `(x, y)` of the column of a vertical face under the ground `y_ground` (E20i §2),
    /// for the **internal** pore pressure of the face: `Dry` for a dry material (`u = 0` at any height) and, in the B̄
    /// drawdown, the line `y_eq` whose hydrostatic pressure is the `u` of E20b §6 at any height of the column,
    /// `u(y) = máx(0, γw·(y_antes − y) − B̄·γw·Δh) = γw·máx(0, y_eq − y)` with `y_eq = y_antes − B̄·Δh`: the single
    /// function of `u` at a point that every consumer of the stresses shares (F10.6). `None` when the material follows
    /// the line of the stage. The ponded water over the ground is not derived from this rule: it follows the line of the
    /// stage, as in the slices.
    pub(crate) fn water(
        &self,
        pm: &PreparedModel,
        material: usize,
        x: f64,
        y_ground: f64,
    ) -> Option<StageWater> {
        if self.dry.get(material).copied().unwrap_or(false) {
            return Some(StageWater::Dry);
        }
        let rule = self.bbar.as_ref()?;
        let bbar = rule.bbar.get(material).copied().flatten()?;
        let y_before = line_y(&rule.before, x).unwrap_or(0.0);
        let y_after = pm.piezometric_y(x).unwrap_or(0.0);
        let removed = (y_before - y_ground).max(0.0) - (y_after - y_ground).max(0.0);
        Some(StageWater::Line(y_before - bbar * removed))
    }

    /// The `u` of the material `material` at the midpoint of a base (`x_mid`, `y_base`) under the ground `y_ground`, and
    /// whether it was clipped to `u ≥ 0` (B̄, the warning `rapid_drawdown_u_clipped`); `None` when the material follows
    /// the line of the stage.
    pub(crate) fn pressure(
        &self,
        pm: &PreparedModel,
        material: usize,
        x_mid: f64,
        y_base: f64,
        y_ground: f64,
    ) -> Option<(f64, bool)> {
        // E20i §1: `dry` prevails over every other rule (the validator rejects `dry` with `bbar` in the same material).
        if self.dry.get(material).copied().unwrap_or(false) {
            return Some((0.0, false));
        }
        self.bbar
            .as_ref()?
            .pressure(pm, material, x_mid, y_base, y_ground)
    }
}

/// The internal water of a material at a point of a face (see [`StageRule::water`]).
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum StageWater {
    /// `piezometric: "dry"`: no pore pressure at any height.
    Dry,
    /// The hydrostatic pressure of a line at this elevation, `u(y) = γw·máx(0, z − y)`.
    Line(f64),
}

impl BbarRule {
    fn pressure(
        &self,
        pm: &PreparedModel,
        material: usize,
        x_mid: f64,
        y_base: f64,
        y_ground: f64,
    ) -> Option<(f64, bool)> {
        let bbar = self.bbar.get(material).copied().flatten()?;
        let y_before = line_y(&self.before, x_mid).unwrap_or(0.0);
        let y_after = pm.piezometric_y(x_mid).unwrap_or(0.0);
        Some(bbar_pressure(
            bbar, pm.gamma_w, y_before, y_after, y_ground, y_base,
        ))
    }
}

/// The abscissae of the vertices of both lines, so that each of them is straight inside every slice (F10.2.4) and the
/// two slicings — the one of before and the one of after — share the same partition (`X57_lib.py::rapid_drawdown`
/// asserts it).
fn line_breaks(before: &[Point], after: Option<&[Point]>) -> Vec<f64> {
    let mut xs: Vec<f64> = before.iter().map(|p| p[0]).collect();
    if let Some(after) = after {
        xs.extend(after.iter().map(|p| p[0]));
    }
    xs
}

/// The slices of one stage, as the slicer and the water of that stage left them.
struct Cut {
    slices: Vec<Slice>,
    /// The notes of the slicing (E10a: `truncated_mass`).
    notes: Vec<String>,
    /// Whether the ponded water of the line of the stage gave some slice a weight or a thrust (E15l-5).
    ponded: bool,
    /// The SHANSEP entries of the strength report, and whether some base had `σ′v ≤ 0` (E16r).
    shansep: shansep::ShansepOutcome,
    /// Slices whose `u` of the stage was clipped to `u ≥ 0` (B̄, E20b §6).
    u_clipped: usize,
}

/// E20j §2: every soil slice of the stage carries finite stresses and strengths before the stage is solved. A `NaN` that the
/// solver would absorb (a `min`, a `max`) or an `inf` that would end in a `null` of the report is a numerical failure and
/// the surface says so with [`NON_FINITE_STRENGTH`] (`stage` names the stage).
fn require_finite(slices: &[Slice], stage: &str) -> Result<(), SurfaceError> {
    for (i, s) in slices.iter().enumerate() {
        if methods::is_inert(s) {
            continue;
        }
        for (field, value) in [
            ("weight", s.weight),
            ("weight_extra", s.weight_extra),
            ("cohesion", s.cohesion),
            ("tan_phi", s.tan_phi),
            ("pore_pressure", s.pore_pressure),
        ] {
            if !value.is_finite() {
                return Err(SurfaceError::NonFinite(format!(
                    "{NON_FINITE_STRENGTH}: la dovela {i} de {stage} tiene {field} = {value}; \
                     la resistencia no se puede calcular con estas entradas (¿una envolvente R con φ_r cerca de 90° y un c_r enorme?)"
                )));
            }
        }
    }
    Ok(())
}

/// The slices of one stage before SHANSEP: the slicing, the ponded water and the `u` of the stage.
struct Sliced {
    slices: Vec<Slice>,
    notes: Vec<String>,
    ponded: bool,
    u_clipped: usize,
}

/// The slicing of one stage on the surface of the request: the slicer, the ponded water of the line of that stage and the
/// `u` of the stage ([`StageRule`], which the contact has already read inside the slicer), the steps of the fixed-surface
/// path of `lib.rs` before SHANSEP (without the crack and the reinforcements, which are incompatible with a drawdown,
/// E20b §1). Nothing here can fail but the slicing itself, so the geometry of a stage can be read — the columns that decide
/// the weight rule ([`soil_weight_rule_active`]) — before the strengths are evaluated.
fn slice_stage(
    req: &SurfaceRequest,
    pm: &PreparedModel,
    case: &LoadCase,
) -> Result<Sliced, SurfaceError> {
    let sliced = crate::slicer::slice_surface_cracked(pm, req.surface, req.n, case, None)
        .map_err(|e| SurfaceError::NoValidSurface(crate::surface_reason(e, req.surface)))?;
    let mut slices = sliced.slices;
    // A rapid drawdown never has a grid (E20b §1: the pore model of v0.10 is not consulted), so the contact has no failure
    // to report; the reason is the one of any surface that cannot be cut.
    let ponded = crate::water::apply_ponded(pm, req.surface, &mut slices, case.kv, &case.udls)
        .map_err(|e| SurfaceError::NoValidSurface(crate::surface_reason(e, req.surface)))?;
    let mut u_clipped = 0_usize;
    if let Some(rule) = &pm.stage_u {
        for s in slices.iter_mut() {
            if methods::is_inert(s) {
                continue;
            }
            let x_mid = 0.5 * (s.x_left + s.x_right);
            let y_base = 0.5 * (s.y_base_left + s.y_base_right);
            if let Some((u, clipped)) = rule.pressure(pm, s.material, x_mid, y_base, s.y_top_mid) {
                u_clipped += usize::from(clipped);
                s.pore_pressure = u;
                s.pore_excess = 0.0;
            }
        }
    }
    Ok(Sliced {
        slices,
        notes: sliced.notes,
        ponded,
        u_clipped,
    })
}

/// The slices of one stage on the surface of the request: [`slice_stage`], then SHANSEP. The `u` of the stage is written
/// before SHANSEP, which reads it for `σ′v` and `Su` (E20c §4, F10.6); every strength is finite or the surface fails
/// ([`require_finite`]).
fn cut(
    req: &SurfaceRequest,
    pm: &PreparedModel,
    case: &LoadCase,
    stage: &str,
) -> Result<Cut, SurfaceError> {
    finish_stage(pm, case, stage, slice_stage(req, pm, case)?)
}

/// SHANSEP and the finite strengths of the slices of [`slice_stage`].
fn finish_stage(
    pm: &PreparedModel,
    case: &LoadCase,
    stage: &str,
    sliced: Sliced,
) -> Result<Cut, SurfaceError> {
    let Sliced {
        mut slices,
        notes,
        ponded,
        u_clipped,
    } = sliced;
    let shansep = crate::shansep::apply(pm, case.kv, &mut slices).map_err(SurfaceError::Shansep)?;
    require_finite(&slices, stage)?;
    Ok(Cut {
        slices,
        notes,
        ponded,
        shansep,
        u_clipped,
    })
}

/// E20b §1: `piezometric: "dry"` is allowed on a material that drains and «counts the same before and after»: the
/// material is dry (`u = 0`) in every stage. The v0.9 rule of the slicer (the only one a stage model carries, see
/// [`stage_model`]) would give it the line of the stage, so [`StageRule`] sets its `u` to 0: on the contact before the
/// choice of the material, and on the slice before SHANSEP.
fn dry(model: &Model, material: usize) -> bool {
    model.materials[material].piezometric.as_deref() == Some(PIEZOMETRIC_DRY)
}

/// Whether the two slicings share the partition (`X57_lib.py::rapid_drawdown`: the same `x_left` and `x_right` within
/// `1e-9·max(1, |x|)`). Without it the stages would not be comparable and the surface has no answer.
fn same_partition(before: &[Slice], after: &[Slice]) -> bool {
    before.len() == after.len()
        && before.iter().zip(after).all(|(a, b)| {
            let close = |x: f64, y: f64| (x - y).abs() <= 1e-9 * x.abs().max(1.0);
            close(a.x_left, b.x_left) && close(a.x_right, b.x_right)
        })
}

/// `N′` and `S` of every slice at the solution of `result` (E20b §2): `N′` of the method itself — Bishop's `N′` with
/// `ΔX = 0`, and the direct form of Spencer / Morgenstern-Price with its interslice forces — and
/// `S = (c′Δℓ + N′·tan φ′)/F`. `strength_loop::normals` computes the same `N′` for the loop of σ′n.
fn forces(
    slices: &[Slice],
    result: &MethodResult,
    interslice: Option<&IntersliceSpec>,
) -> Vec<(f64, f64)> {
    let f = result.fos / result.correction_factor.unwrap_or(1.0);
    let n: Vec<f64> = if matches!(
        result.method,
        MethodKind::Spencer | MethodKind::MorgensternPrice
    ) {
        let faces = if result.method == MethodKind::MorgensternPrice {
            let (function, points) = interslice.map_or((IntersliceFunction::HalfSine, None), |s| {
                (s.function, s.points.as_deref())
            });
            methods::morgenstern_price::interslice_faces(slices, function, points)
        } else {
            vec![1.0; slices.len() + 1]
        };
        let lambda = result.lambda.unwrap_or(0.0);
        let e = methods::spencer::interslice_forces(slices, &faces, f, lambda);
        methods::spencer::direct_normals_with_at(slices, f, &faces, lambda, &e)
    } else {
        slices
            .iter()
            .map(|s| methods::effective_normal(s, f, 0.0))
            .collect()
    };
    n.iter()
        .zip(slices)
        .map(|(&n, s)| (n, (s.cohesion * s.base_length + n * s.tan_phi) / f))
        .collect()
}

/// One entry of `results[].rapid_drawdown.stages` (E20b §7).
fn stage_entry(stage: u32, result: &MethodResult) -> RapidDrawdownStage {
    RapidDrawdownStage {
        stage,
        fos: result.fos.is_finite().then_some(result.fos),
        status: result.status,
        iterations: result.iterations,
    }
}

/// `fos_final` and `governing_stage` of the block from the result of the stage that governs (E20c §5): both only when
/// that stage converged with a finite factor; otherwise `None`, and the state of every stage stays in `stages`. Before
/// E20c §5 a stage 2 or 3 that failed left `governing_stage` set (and a `NotConverged` Bishop, whose value is the
/// midpoint of its bisection, was reported as `fos_final`).
fn final_of(result: &MethodResult, governing: u32) -> (Option<f64>, Option<u32>) {
    let ok = result.status == SolveStatus::Converged && result.fos.is_finite();
    (ok.then_some(result.fos), ok.then_some(governing))
}

/// The notes of the model on the slices of the governing stage, in the order of `analyze_method` without a drawdown:
/// the water over the ground (E15l-5), a load that acts on no slice (E12b), a base in a rigid wall (MB-E35) and the ends
/// of a searched surface (E11d′). The `WATER_UNIT_WEIGHT_DEFAULT` and the codes of the solver are added by
/// `drawdown_report`; the slicing notes, the note of SHANSEP (F6.7) and the codes of §7 are added by the stages.
fn model_notes(
    req: &SurfaceRequest,
    pm: &PreparedModel,
    slices: &[Slice],
    ponded: bool,
) -> Vec<String> {
    let mut notes = Vec::new();
    if ponded || crate::water_over_ground(pm, slices) {
        notes.push("water_above_ground".to_string());
    }
    if req.load_case.unused(slices, pm.x_max - pm.x_min) {
        notes.push(crate::LOAD_OUTSIDE_MASS.to_string());
    }
    if crate::rigid_wall::crossing(req.model, slices).is_some() {
        notes.push(crate::rigid_wall::RIGID_WALL_CROSSED.to_string());
    }
    if let Some(spec) = &req.model.analysis.search {
        notes.extend(
            crate::search::effective_block_warnings(pm, spec, slices)
                .into_iter()
                .map(str::to_string),
        );
    }
    notes
}

/// The strength report of the governing stage (E20c §6, F8.10): the passes of the loop of σ′n and its entries, plus the
/// SHANSEP bases, in the order of the index (as `analyze_method` does). The passes used to be dropped here.
fn strength_report(
    loop_report: &crate::report::StrengthReport,
    shansep: &[SliceStrength],
) -> crate::report::StrengthReport {
    let mut slices = loop_report.slices.clone();
    if !shansep.is_empty() {
        slices.extend(shansep.iter().cloned());
        slices.sort_by_key(SliceStrength::index);
    }
    crate::report::StrengthReport {
        passes: loop_report.passes,
        slices,
    }
}

/// Pushes `code` at the end of `notes` when it is not there yet.
fn push_once(notes: &mut Vec<String>, code: &str) {
    if !notes.iter().any(|n| n == code) {
        notes.push(code.to_string());
    }
}

/// The rapid drawdown of one surface (E20b §2 to §6): stage 1 with the line of before and `c′`, `φ′` everywhere, which gives
/// `F₁`, `σ′c` and `τc` by slice (and the warning `rapid_drawdown_stage1_unstable` when `F₁ < 1`); the undrained strength
/// of the slices of materials with `drawdown` ([`tau_ff`] or [`envelope_1970`]); stage 2 with `φ = 0`, `c = τff`, `u = 0`
/// there and the line of after elsewhere; stage 3 of the DWW, which moves to drained the slices whose `s_d < τff` and solves
/// `F₃` if any moved; or the single solve of B̄ (`u = u_antes − B̄·γw·Δh`, clipped to `u ≥ 0` with the warning
/// `rapid_drawdown_u_clipped`). Without any material with `drawdown` (DWW or 1970) or with `bbar` (B̄), the note
/// `rapid_drawdown_no_undrained`.
pub(crate) fn run_surface(req: &SurfaceRequest) -> Result<SurfaceOutcome, SurfaceError> {
    let opts = SolveOptions {
        circular: !req.surface.is_polyline(),
        ..*req.opts
    };
    match req.spec.method {
        RapidDrawdownMethod::Bbar => run_bbar(req, &opts),
        RapidDrawdownMethod::Duncan3Stage | RapidDrawdownMethod::Usace2Stage => {
            run_stages(req, &opts)
        }
    }
}

/// The single solve of the `B̄` drawdown (E20b §6): the slices of the state **after** (`u`, ponded water and thrust of the
/// line of after, but the soil weight of the line of **before**, E20g §1), with `u = u_antes − B̄·γw·Δh` in the materials
/// with `bbar`, where `Δh(x) = máx(0, y_antes − y_terreno) − máx(0, y_después − y_terreno)` is the column of ponded water
/// withdrawn over the ground, clipped to `u ≥ 0` with the warning `rapid_drawdown_u_clipped` and its count; the other
/// materials keep the `u` of the line of after. `B̄` here is the `B̄` of the drawdown, not the `B̄` of the loads of F10.5
/// (`bbar_fill` and `excess_pore_pressure` are incompatible with a drawdown, E20b §1). The `u` of B̄ is the rule of the
/// stage ([`StageRule`]): it reaches the contact before the choice of the material, and every slice before SHANSEP (E20c §4).
/// With some material with `bbar` the line of before is read at the midpoint of each slice for `u`, and with a soil column
/// of the surface that has a piece of a material with `unit_weight_sat ≠ unit_weight` it is read for the weight too (E20g
/// §3, E20l §1: [`soil_weight_rule_active`]), so its vertices inside the model are edges of a slice in both cases (F10.2.4,
/// E20c §5); without any, the line of before changes nothing and the partition is the one of the static analysis, so the
/// identity of E20b §7 holds slice by slice.
fn run_bbar(req: &SurfaceRequest, opts: &SolveOptions) -> Result<SurfaceOutcome, SurfaceError> {
    let before_line = req.spec.piezometric_line_before.as_slice();
    let mut after_pm = stage_model(req.pm, None, None);
    after_pm.stage_u = Some(StageRule::of(req.model, req.spec));
    let any_bbar = req.model.materials.iter().any(|m| m.bbar.is_some());
    let with_breaks = req
        .load_case
        .with_extra_breaks(line_breaks(before_line, after_pm.piezometric.as_deref()));
    // E20l §1: the partition without the cuts that only the weight rule asks for — the line of before is read for `u` only
    // with some material with `bbar` — and the columns of its slices decide whether the rule is active. When it is not, those
    // slices are the final ones (the weight of the line of the stage, the partition of the static analysis, E20g §3); when it
    // is, the surface is cut again with the vertices of both lines and the soil weighed with the line of before.
    let mut case = if any_bbar {
        &with_breaks
    } else {
        req.load_case
    };
    let mut sliced = slice_stage(req, &after_pm, case)?;
    if soil_weight_rule_active(&after_pm, &sliced.slices) {
        after_pm.weight_line = weight_line_if(true, req.spec).map(<[Point]>::to_vec);
        case = &with_breaks;
        sliced = slice_stage(req, &after_pm, case)?;
    }
    let Cut {
        mut slices,
        notes: slicing_notes,
        ponded,
        shansep,
        u_clipped,
    } = finish_stage(&after_pm, case, "el desembalse con B̄", sliced)?;
    let truncated = !slicing_notes.is_empty();
    let (result, loop_report) =
        crate::strength_loop::solve(&after_pm, &mut slices, req.method, opts, req.interslice);
    let strength = strength_report(&loop_report, &shansep.slices);
    let mut notes = model_notes(req, &after_pm, &slices, ponded);
    for code in slicing_notes {
        push_once(&mut notes, &code);
    }
    if shansep.nonpositive_stress {
        push_once(&mut notes, crate::shansep::SHANSEP_NONPOSITIVE_STRESS);
    }
    if u_clipped > 0 {
        push_once(&mut notes, U_CLIPPED);
    }
    if !any_bbar {
        push_once(&mut notes, NO_UNDRAINED);
    }
    let stages = vec![stage_entry(1, &result)];
    // E20c §5: a solve that did not converge keeps its value and its state in `stages[0]`, but it is no result: the
    // block has no final factor and no governing stage, as when stage 1 of the DWW fails.
    let (fos_final, governing_stage) = final_of(&result, 1);
    Ok(SurfaceOutcome {
        report: RapidDrawdownReport {
            method: RapidDrawdownMethod::Bbar,
            stages,
            fos_final,
            governing_stage,
            drained_slices: 0,
            kc_clamped: 0,
            kc_fallback: 0,
            u_clipped,
            soil_weight_before_line: after_pm.weight_line.is_some(),
        },
        result,
        slices,
        notes,
        strength,
        truncated,
        stage_pm: after_pm,
    })
}

/// The `u` of the `B̄` drawdown at the midpoint of the base of a slice (E20b §6): `u = u_antes − B̄·γw·Δh`, with
/// `u_antes = γw·máx(0, y_antes − y_base)` (the rule of the line, F10.2.3) and
/// `Δh = máx(0, y_antes − y_terreno) − máx(0, y_después − y_terreno)`, the column of ponded water withdrawn over the
/// ground, both lines evaluated at the midpoint. The result is clipped to `u ≥ 0`, and the flag says whether it was (the
/// warning `rapid_drawdown_u_clipped`). With `B̄ ∈ [0, 1]` (the range of the validator) `B̄·Δh ≤ u_antes/γw` in every soil
/// slice, so the clipping is a guard; it is never silent.
pub(crate) fn bbar_pressure(
    bbar: f64,
    gamma_w: f64,
    y_before: f64,
    y_after: f64,
    y_ground: f64,
    y_base: f64,
) -> (f64, bool) {
    let u_before = gamma_w * (y_before - y_base).max(0.0);
    let removed = (y_before - y_ground).max(0.0) - (y_after - y_ground).max(0.0);
    let u = u_before - bbar * gamma_w * removed;
    if u < 0.0 { (0.0, true) } else { (u, false) }
}

/// The stages of the DWW (three) and of the composite envelope of 1970 (two) (E20b §2 to §5).
fn run_stages(req: &SurfaceRequest, opts: &SolveOptions) -> Result<SurfaceOutcome, SurfaceError> {
    let method = req.spec.method;
    let before_line = req.spec.piezometric_line_before.as_slice();
    // E20g §1: the soil keeps weighing as with the line of before in the stages after the first one (`weight_line`);
    // `u`, the ponded water and the thrust follow the line of each stage (`piezometric`).
    let mut before_pm = stage_model(req.pm, Some(before_line), None);
    let mut after_pm = stage_model(req.pm, None, None);
    // The `u` of `dry` (E20b §1) is the same in every stage: the contact and SHANSEP read it before anything else.
    let rule = StageRule::of(req.model, req.spec);
    before_pm.stage_u = Some(rule.clone().drained());
    after_pm.stage_u = Some(rule);
    // Both slicings get the vertices of both lines, so they share the partition (F10.2.4).
    let case = req
        .load_case
        .with_extra_breaks(line_breaks(before_line, after_pm.piezometric.as_deref()));
    let cut_before = cut(req, &before_pm, &case, "la etapa 1")?;
    // E20l §1: the weight rule is decided with the columns of this surface (the slices of stage 1 have the partition of every
    // stage, so the decision cannot move a cut); stage 2 weighs the soil with the line of before only when it is active.
    after_pm.weight_line = weight_line_if(
        soil_weight_rule_active(&before_pm, &cut_before.slices),
        req.spec,
    )
    .map(<[Point]>::to_vec);
    let cut_after = cut(req, &after_pm, &case, "la etapa 2")?;
    if !same_partition(&cut_before.slices, &cut_after.slices) {
        return Err(SurfaceError::NoValidSurface(
            "las dovelas de antes y de después del desembalse no comparten la partición"
                .to_string(),
        ));
    }
    // E20c §4: the contact of two materials takes the weaker one with the `u` of each stage, so a base along it can
    // change material between the line of before and the line of after. The `σ′c` and `τc` of stage 1 would then be
    // those of one material and the envelope R those of another, which no verified rule allows: the surface has no
    // result and says why. A base that keeps its material, or a model without any envelope, is not affected.
    if req.envelopes.iter().any(Option::is_some) {
        for (i, (a, b)) in cut_before.slices.iter().zip(&cut_after.slices).enumerate() {
            if methods::is_inert(a) || a.material == b.material {
                continue;
            }
            if req.envelopes[a.material].is_some() || req.envelopes[b.material].is_some() {
                return Err(SurfaceError::NoValidSurface(format!(
                    "la dovela {i} de la base queda sobre un contacto que la etapa 1 asigna al material '{}' y la etapa 2 al '{}': la envolvente R no se alimenta con tensiones de otro material (E20c §4); separe los materiales o mueva la superficie",
                    req.model.materials[a.material].id, req.model.materials[b.material].id
                )));
            }
        }
    }
    let cut_before_notes = cut_before.notes.clone();
    let cut_after_notes = cut_after.notes.clone();
    let mut notes: Vec<String> = Vec::new();
    for code in cut_before_notes.iter().chain(&cut_after_notes) {
        push_once(&mut notes, code);
    }

    // Etapa 1 (G-1, G-2): the whole analysis with the line of before and c′, φ′ everywhere.
    let Cut {
        slices: mut before,
        ponded: ponded_before,
        shansep: shansep_before,
        ..
    } = cut_before;
    let (r1, loop1) =
        crate::strength_loop::solve(&before_pm, &mut before, req.method, opts, req.interslice);
    let mut stages = vec![stage_entry(1, &r1)];
    if r1.status != SolveStatus::Converged {
        // E20b §2: the surface has no factor of safety; it carries the state of stage 1. No note of an unstable stage 1:
        // there is no factor of safety to compare with 1.
        let mut result = r1;
        result.fos = f64::NAN;
        let mut stage_notes = model_notes(req, &before_pm, &before, ponded_before);
        for code in notes {
            push_once(&mut stage_notes, &code);
        }
        if shansep_before.nonpositive_stress {
            push_once(&mut stage_notes, crate::shansep::SHANSEP_NONPOSITIVE_STRESS);
        }
        if !req.envelopes.iter().any(Option::is_some) {
            push_once(&mut stage_notes, NO_UNDRAINED);
        }
        return Ok(SurfaceOutcome {
            report: RapidDrawdownReport {
                method,
                stages,
                fos_final: None,
                governing_stage: None,
                drained_slices: 0,
                kc_clamped: 0,
                kc_fallback: 0,
                u_clipped: 0,
                soil_weight_before_line: after_pm.weight_line.is_some(),
            },
            result,
            slices: before,
            notes: stage_notes,
            strength: strength_report(&loop1, &shansep_before.slices),
            truncated: !cut_before_notes.is_empty(),
            stage_pm: before_pm,
        });
    }
    if r1.fos < 1.0 {
        // E20b §2: the surface is already unstable with the full pool; it goes on (dropping it would raise the minimum).
        push_once(&mut notes, STAGE1_UNSTABLE);
    }

    // σ′c = N′/Δℓ and τc = S/Δℓ by slice (G-1/G-21 and G-2/G-23).
    let stage1_forces = forces(&before, &r1, req.interslice);
    let sigma_c: Vec<f64> = stage1_forces
        .iter()
        .zip(&before)
        .map(|(&(n, _), s)| n / s.base_length)
        .collect();
    let tau_c: Vec<f64> = stage1_forces
        .iter()
        .zip(&before)
        .map(|(&(_, shear), s)| shear / s.base_length)
        .collect();

    let Cut {
        slices: after,
        ponded: ponded_after,
        shansep: shansep_after,
        ..
    } = cut_after;

    // E20j §2: `σ′c` and `τc` of stage 1 feed the envelope R of the slices with `drawdown`, and `máx(σ′c, 0)` would swallow a
    // `NaN`: they are finite or the surface fails.
    for (i, s) in before.iter().enumerate() {
        if req.envelopes[s.material].is_some()
            && !methods::is_inert(s)
            && !(sigma_c[i].is_finite() && tau_c[i].is_finite())
        {
            return Err(SurfaceError::NonFinite(format!(
                "{NON_FINITE_STRENGTH}: la dovela {i} de la etapa 1 tiene σ′c = {} y τc = {}",
                sigma_c[i], tau_c[i]
            )));
        }
    }

    // The undrained strength of the slices of materials with `drawdown` (E20b §3).
    let (mut kc_clamped, mut kc_fallback) = (0_usize, 0_usize);
    let mut undrained = vec![None; after.len()];
    let mut strengths = vec![None; after.len()];
    for (i, s) in after.iter().enumerate() {
        let Some(envelope) = req.envelopes[s.material] else {
            continue;
        };
        if methods::is_inert(s) {
            continue;
        }
        let phi_deg = s.tan_phi.atan().to_degrees();
        let tau = match method {
            RapidDrawdownMethod::Usace2Stage => envelope_1970(
                sigma_c[i],
                s.cohesion,
                phi_deg,
                envelope.c_r,
                envelope.phi_r,
            ),
            _ => {
                let kc1 = kc1_envelope(envelope.c_r, envelope.phi_r, phi_deg);
                let u = tau_ff(sigma_c[i], tau_c[i], s.cohesion, phi_deg, &kc1);
                kc_clamped += usize::from(u.clamped);
                kc_fallback += usize::from(u.fallback);
                strengths[i] = Some(u);
                u.tau_ff
            }
        };
        undrained[i] = Some(tau);
    }
    if kc_clamped > 0 {
        push_once(&mut notes, KC_CLAMPED);
    }
    if kc_fallback > 0 {
        push_once(&mut notes, KC_FALLBACK);
    }
    if !req.envelopes.iter().any(Option::is_some) {
        push_once(&mut notes, NO_UNDRAINED);
    }

    // Etapa 2 (E20b §4): φ = 0, c = τff and u = 0 in the materials with `drawdown`; the line of after elsewhere.
    let mut stage2 = after.clone();
    for (i, s) in stage2.iter_mut().enumerate() {
        if let Some(tau) = undrained[i] {
            s.cohesion = tau;
            s.tan_phi = 0.0;
            s.pore_pressure = 0.0;
        }
    }
    require_finite(&stage2, "la etapa 2")?;
    let (r2, loop2) =
        crate::strength_loop::solve(&after_pm, &mut stage2, req.method, opts, req.interslice);
    stages.push(stage_entry(2, &r2));

    // The stage that governs so far is stage 2; its slices and its strength entries are the ones reported.
    let mut drained_slices = 0_usize;
    let mut governing = 2_u32;
    let mut result = r2;
    let mut loop_report = loop2;
    let mut reported = stage2;
    let mut drained = vec![false; reported.len()];

    // Etapa 3 (E20b §5, only the DWW, G-13 to G-15): it runs when stage 2 converged.
    let stage3_runs =
        method == RapidDrawdownMethod::Duncan3Stage && result.status == SolveStatus::Converged;
    if stage3_runs {
        let stage2_forces = forces(&reported, &result, req.interslice);
        let mut stage3 = reported.clone();
        for (i, s) in stage3.iter_mut().enumerate() {
            let Some(tau) = undrained[i] else {
                continue;
            };
            // u = 0 in stage 2, so N′ = N (G-13); σ′d = σ − u_después (G-14); s_d = c′ + máx(0, σ′d)·tan φ′ (G-15).
            let sigma = stage2_forces[i].0 / s.base_length;
            let sigma_d = sigma - after[i].pore_pressure;
            let s_d = after[i].cohesion + sigma_d.max(0.0) * after[i].tan_phi;
            if s_d < tau {
                drained[i] = true;
                drained_slices += 1;
                s.cohesion = after[i].cohesion;
                s.tan_phi = after[i].tan_phi;
                s.pore_pressure = after[i].pore_pressure;
            }
        }
        if drained_slices > 0 {
            require_finite(&stage3, "la etapa 3")?;
            let (r3, loop3) = crate::strength_loop::solve(
                &after_pm,
                &mut stage3,
                req.method,
                opts,
                req.interslice,
            );
            stages.push(stage_entry(3, &r3));
            governing = 3;
            result = r3;
            loop_report = loop3;
            reported = stage3;
        }
    }

    // `slices[].drawdown` of the governing stage (E20b §7). `kc` is `None` with the fallback of G-11/G-8, and also in
    // the method of 1970, which does not compute it.
    for (i, s) in reported.iter_mut().enumerate() {
        let Some(tau) = undrained[i] else {
            continue;
        };
        s.drawdown = Some(SliceDrawdown {
            sigma_c: sigma_c[i],
            tau_c: tau_c[i],
            kc: strengths[i].and_then(|u| u.kc),
            tau_ff: tau,
            drained: drained[i],
        });
    }

    let strength = strength_report(&loop_report, &shansep_after.slices);
    let mut notes_out = model_notes(req, &after_pm, &reported, ponded_after);
    for code in notes {
        push_once(&mut notes_out, &code);
    }
    if shansep_after.nonpositive_stress {
        push_once(&mut notes_out, crate::shansep::SHANSEP_NONPOSITIVE_STRESS);
    }
    let (fos_final, governing_stage) = final_of(&result, governing);
    Ok(SurfaceOutcome {
        report: RapidDrawdownReport {
            method,
            stages,
            fos_final,
            governing_stage,
            drained_slices,
            kc_clamped,
            kc_fallback,
            u_clipped: 0,
            soil_weight_before_line: after_pm.weight_line.is_some(),
        },
        result,
        slices: reported,
        notes: notes_out,
        strength,
        truncated: !cut_after_notes.is_empty(),
        stage_pm: after_pm,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bbar_one_leaves_the_hydrostatic_of_the_ground() {
        let close = |got: f64, want: f64| {
            assert!(
                (got - want).abs() < 1e-9 * want.abs().max(1.0),
                "{got} vs {want}"
            )
        };
        // Slide2 #100 in feet: the pool goes from 100 to 0 over a face at 50; B̄ = 1 leaves the water table on the face.
        let (u, clipped) = bbar_pressure(1.0, 62.4, 100.0, 0.0, 50.0, 10.0);
        close(u, 62.4 * 40.0);
        assert!(!clipped);
        // B̄ = 0 keeps the pressure of before; nothing is withdrawn over a ground above the pool of before.
        let (u, clipped) = bbar_pressure(0.0, 62.4, 100.0, 0.0, 50.0, 10.0);
        close(u, 62.4 * 90.0);
        assert!(!clipped);
        let (u, _) = bbar_pressure(1.0, 62.4, 20.0, 0.0, 50.0, 10.0);
        close(u, 62.4 * 10.0);
        // Water left over the ground (El. 70 over a face at 50): only the column that actually went is withdrawn.
        let (u, _) = bbar_pressure(1.0, 62.4, 100.0, 70.0, 50.0, 10.0);
        close(u, 62.4 * 60.0);
        // The guard: a B̄ over 1 (outside the validator) would give a negative u, which is clipped and flagged.
        let (u, clipped) = bbar_pressure(200.0, 62.4, 100.0, 0.0, 99.0, 0.0);
        assert_eq!((u, clipped), (0.0, true));
        // With B̄ ≤ 1 the raw value never goes negative on a soil slice (base under the ground).
        for bbar in [0.0, 0.3, 1.0] {
            for (ground, base) in [(99.0, 0.0), (50.0, 49.9), (10.0, 9.9)] {
                let (u, clipped) = bbar_pressure(bbar, 62.4, 100.0, 0.0, ground, base);
                assert!(!clipped && u >= 0.0, "{bbar} {ground} {base}: {u}");
            }
        }
    }

    /// E20c §1: with `c′ = 0` and `φ′ = 0` the drained envelope has no friction, `Kf = 1` (G-7) and the denominator of
    /// G-12 is 0. The strength is the fallback `mín(τ₁, τ_Kf)`, never a `NaN`, with its flag and without `Kc`.
    #[test]
    fn tau_ff_with_kf_equal_to_one_takes_the_fallback() {
        let kc1 = kc1_envelope(30.0, 15.0, 0.0);
        assert_eq!(kf(0.0, 0.0, 100.0), Some(1.0));
        let s = tau_ff(100.0, 0.0, 0.0, 0.0, &kc1);
        assert!(s.tau_ff.is_finite(), "{s:?}");
        assert!(s.fallback && s.kc.is_none(), "{s:?}");
        assert_eq!(s.kf, Some(1.0));
        assert_eq!(s.tau_kf, 0.0);
        // the lower envelope: `τ_Kf = 0` is below `τ₁ = d`
        assert_eq!(s.tau_ff, 0.0);
        assert!(s.tau_kc1 > 0.0);
        // a tiny `φ′` keeps `Kf > 1` and G-12 interpolates: no fallback, `Kc = 1`
        let s = tau_ff(100.0, 0.0, 0.0, 1e-9, &kc1_envelope(30.0, 15.0, 1e-9));
        assert!(!s.fallback && s.tau_ff.is_finite(), "{s:?}");
        assert_eq!(s.kc, Some(1.0));
    }

    /// E20g §1 and §3: the two cuts of the stages share the partition and give the same soil weight, bit for bit, because
    /// the stages after the first one weigh the soil with the line of before (`weight_line`). The water is that of each
    /// stage (E20g §2): the ponded water of El. 103 over the upstream face and the `u` of El. 103 in stage 1; in the
    /// cut of after, `u` is the one of El. 24 and the pool no longer lies over the mass. Without the line of weight (the
    /// rule before E20g) the soil of the later stages weighed less in the slices between the two lines.
    #[test]
    fn e20g_the_cut_of_every_stage_weighs_the_soil_with_the_line_of_before() {
        let doc = serde_json::json!({
            "format": "opengeoslide", "version": "0.10", "units": "imperial",
            "materials": [{"id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0,
                           "unit_weight_sat": 140.0, "cohesion": 0.0, "friction_angle": 30.0,
                           "drawdown": {"c_r": 1200.0, "phi_r": 16.0}}],
            "regions": [{"material": "dam", "polygon": [[0, -20], [0, 0], [222, 74], [312, 110], [380, 110], [380, -20]]}],
            "water": {"unit_weight": 62.4, "piezometric_line": [[0, 24], [380, 24]]},
            "slope": {"direction": "auto"},
            "analysis": {"methods": ["bishop"], "slices": 40, "tolerance": 1e-12, "max_iterations": 500, "min_m_alpha": 0.2,
                         "surface": {"type": "circle", "xc": 169.5, "yc": 210.0, "r": 210.0},
                         "rapid_drawdown": {"method": "duncan_3_stage", "piezometric_line_before": [[0, 103], [380, 103]]}}
        });
        let model: Model = serde_json::from_value(doc).expect("model");
        let prepared = crate::prepare(&model).expect("prepared");
        let envelopes = envelopes(&model);
        let req = SurfaceRequest {
            model: &model,
            pm: &prepared.pm,
            spec: model.analysis.rapid_drawdown.as_ref().unwrap(),
            envelopes: &envelopes,
            surface: &Surface::Circle(crate::model::Circle {
                xc: 169.5,
                yc: 210.0,
                r: 210.0,
            }),
            n: 40,
            load_case: &prepared.load_case,
            method: MethodKind::Bishop,
            opts: &prepared.opts,
            interslice: None,
        };
        let before_line = req.spec.piezometric_line_before.as_slice();
        let before_pm = stage_model(req.pm, Some(before_line), None);
        assert!(before_pm.weight_line.is_none() && before_pm.piezometric_y(100.0) == Some(103.0));
        let after_pm = stage_model(req.pm, None, Some(before_line));
        assert_eq!(after_pm.weight_line.as_deref(), Some(before_line));
        assert_eq!(
            after_pm.piezometric_y(100.0),
            Some(24.0),
            "the line of the stage stays"
        );
        assert_eq!(
            after_pm.weight_piezometric_y(100.0),
            Some(103.0),
            "the weight reads the line of before"
        );
        let case = req
            .load_case
            .with_extra_breaks(line_breaks(before_line, after_pm.piezometric.as_deref()));
        let first = cut(&req, &before_pm, &case, "stage 1").expect("cut of stage 1");
        let later =
            cut(&req, &after_pm, &case, "stage 2").expect("cut of the stages after the first one");
        let x57 = cut(&req, &stage_model(req.pm, None, None), &case, "x57")
            .expect("cut without the line of weight");
        assert!(same_partition(&first.slices, &later.slices));
        assert!(
            first.ponded,
            "the pool of El. 103 lies over the upstream face in stage 1"
        );
        let mut between = 0_usize;
        for ((a, b), c) in first.slices.iter().zip(&later.slices).zip(&x57.slices) {
            assert_eq!(a.x_left, c.x_left);
            assert_eq!(a.x_right, c.x_right);
            assert_eq!(a.weight, b.weight, "{a:?}\n{b:?}");
            if methods::is_inert(a) {
                continue;
            }
            let y_base = 0.5 * (a.y_base_left + a.y_base_right);
            let u_before = req.pm.gamma_w * (103.0 - y_base).max(0.0);
            assert_eq!(a.pore_pressure, u_before, "{a:?}");
            if a.pore_pressure > 0.0 {
                assert_ne!(a.pore_pressure, b.pore_pressure, "{a:?}\n{b:?}");
            }
            // `γsat` under El. 103 against `γsat` under El. 24: the difference is `(γsat − γ)·b·h` over the stretch of
            // the column between the two lines
            let h_between = (103.0_f64.min(a.y_top_mid) - y_base).max(0.0)
                - (24.0_f64.min(a.y_top_mid) - y_base).max(0.0);
            assert!(
                ((b.weight - c.weight) - 5.0 * a.width * h_between).abs()
                    < 1e-9 * b.weight.max(1.0),
                "{a:?}\n{b:?}\n{c:?}"
            );
            if h_between > 0.0 {
                between += 1;
            }
        }
        assert!(between >= 10, "{between}");
        // the water of each stage: the ponded water and its thrust are in stage 1 only
        let sum = |slices: &[Slice], key: fn(&Slice) -> f64| slices.iter().map(key).sum::<f64>();
        assert!(sum(&first.slices, |s| s.weight_extra) > 0.0);
        assert!(sum(&later.slices, |s| s.weight_extra) < sum(&first.slices, |s| s.weight_extra));
        assert!(sum(&first.slices, |s| s.h_force).abs() > sum(&later.slices, |s| s.h_force).abs());
    }

    /// A prepared model with a layer `a` (`γ = 18`, `γsat = 22`) over the layer `b` (`γ = 19`, `γsat` = `b_gsat`) on a column
    /// from El. 0 to El. 10 with the interface at El. 6.
    fn two_layers(b_gsat: f64) -> PreparedModel {
        let model: Model = serde_json::from_value(serde_json::json!({
            "format": "opengeoslide", "version": "0.10",
            "materials": [
                {"id": "a", "name": "A", "model": "mohr_coulomb", "unit_weight": 18.0, "unit_weight_sat": 22.0,
                 "cohesion": 5.0, "friction_angle": 20.0},
                {"id": "b", "name": "B", "model": "mohr_coulomb", "unit_weight": 19.0, "unit_weight_sat": b_gsat,
                 "cohesion": 5.0, "friction_angle": 20.0}],
            "regions": [
                {"material": "a", "polygon": [[0, 6], [0, 10], [10, 10], [10, 6]]},
                {"material": "b", "polygon": [[0, 0], [0, 6], [10, 6], [10, 0]]}],
            "water": {"unit_weight": 9.81, "piezometric_line": [[0, 5], [10, 5]]},
            "slope": {"direction": "right_to_left"},
            "analysis": {}
        }))
        .expect("test model");
        PreparedModel::new(&model).expect("valid model")
    }

    /// A soil slice over `[4, 5]` with its base at `y_base` and the ground at `top`.
    fn soil_slice(y_base: f64, top: f64) -> Slice {
        Slice {
            x_left: 4.0,
            x_right: 5.0,
            y_base_left: y_base,
            y_base_right: y_base,
            y_top_mid: top,
            width: 1.0,
            base_length: 1.0,
            weight: 1.0,
            ..crate::slicer::ZERO_SLICE
        }
    }

    /// E20l §1: the weight rule is read from the soil columns that the slices have, between the middle of their base and the
    /// ground (the interval `column_stress` weighs): the layer `a` has `γsat ≠ γ`, so a column that holds it activates the
    /// rule, one that stays in the layer `b` (`γsat = γ`) does not, and neither does an air slice or a column with no
    /// material with `γsat ≠ γ` anywhere in the model.
    #[test]
    fn e20l_the_weight_rule_reads_the_columns_of_the_slices() {
        let pm = two_layers(19.0);
        // from El. 2 to the ground (El. 10): crosses `a`
        assert!(soil_weight_rule_active(&pm, &[soil_slice(2.0, 10.0)]));
        // from El. 2 to El. 6: only `b`, whose `γsat` is its `γ`
        assert!(!soil_weight_rule_active(&pm, &[soil_slice(2.0, 6.0)]));
        // El. 6 is the interface: a piece of zero height is not a piece
        assert!(!soil_weight_rule_active(
            &pm,
            &[soil_slice(2.0, 6.0 - 1e-12)]
        ));
        // the base inside `a`: still crosses it
        assert!(soil_weight_rule_active(&pm, &[soil_slice(7.0, 9.0)]));
        // one slice that crosses it is enough, in any position
        assert!(soil_weight_rule_active(
            &pm,
            &[
                soil_slice(2.0, 6.0),
                soil_slice(2.0, 10.0),
                soil_slice(2.0, 6.0)
            ]
        ));
        // an air slice carries no soil: base on the ground, no weight
        let air = Slice {
            weight: 0.0,
            ..soil_slice(10.0, 10.0)
        };
        assert!(!soil_weight_rule_active(&pm, &[air]));
        assert!(!soil_weight_rule_active(&pm, &[]));
        // `γsat ≠ γ` on both layers: every soil column activates it
        let both = two_layers(23.0);
        assert!(soil_weight_rule_active(&both, &[soil_slice(2.0, 6.0)]));
        // and with no material with a distinct `γsat` there is nothing to read
        let mut plain = two_layers(19.0);
        for m in &mut plain.materials {
            m.unit_weight_sat = None;
        }
        assert!(!soil_weight_rule_active(&plain, &[soil_slice(2.0, 10.0)]));
        plain.materials[0].unit_weight_sat = Some(18.0);
        assert!(!soil_weight_rule_active(&plain, &[soil_slice(2.0, 10.0)]));
    }

    /// E20l §3 (FA2): the face of a **drained** material in a stage after the first one with the line of weight. Two SHANSEP
    /// layers without `drawdown` (the stage uses no undrained strength, so the face is evaluated) over a column from El. 0 to
    /// El. 10, the interface at El. 6, the line of before at El. 7 (the soil weighs `γsat` under it: `a` from 6 to 7, `b`
    /// below) and the line of after at El. 5 (the `u` of the stage): the face from El. 2 to the ground carries
    /// `∫ r·máx(0, σ′v(y)) dy` with `σ′v(y) = ∫_y^10 γ(y′) dy′ − γw·máx(0, 5 − y)`, the weight of the soil from the line of
    /// before and the water from the line of the stage, by a hand integration with a fine step that shares no code with the
    /// face. The same face with the weight of the line of the stage (the rule inert) is another number.
    #[test]
    fn e20l_a_drained_face_reads_the_weight_line_and_the_u_of_its_stage() {
        let gw = 9.81;
        let model: Model = serde_json::from_value(serde_json::json!({
            "format": "opengeoslide", "version": "0.10", "units": "SI",
            "materials": [
                {"id": "a", "name": "A", "model": "shansep", "unit_weight": 18.0, "unit_weight_sat": 22.0,
                 "shansep": {"ratio": 0.25, "ocr": 1.0, "exponent": 0.8}},
                {"id": "b", "name": "B", "model": "shansep", "unit_weight": 19.0, "unit_weight_sat": 21.0,
                 "shansep": {"ratio": 0.30, "ocr": 1.0, "exponent": 0.8}}],
            "regions": [
                {"material": "a", "polygon": [[0, 6], [0, 10], [10, 10], [10, 6]]},
                {"material": "b", "polygon": [[0, 0], [0, 6], [10, 6], [10, 0]]}],
            "water": {"unit_weight": 9.81, "piezometric_line": [[0, 5.0], [10, 5.0]]},
            "slope": {"direction": "right_to_left"},
            "analysis": {"rapid_drawdown": {"method": "duncan_3_stage",
                                            "piezometric_line_before": [[0, 7.0], [10, 7.0]]}}
        }))
        .expect("test model");
        let spec = model.analysis.rapid_drawdown.clone().expect("a drawdown");
        let pm = PreparedModel::new(&model).expect("valid model");
        // The decision of the analysis (E20m §6): the weight rule is active when the columns hold `a` and `b`, both with `γsat ≠ γ`.
        let face = |before_line: bool| {
            let staged = stage_prepared(&pm, &model, &spec, 2, before_line);
            let toe = Slice {
                x_left: 4.0,
                x_right: 5.0,
                ..soil_slice(2.0, 10.0)
            };
            let crest = Slice {
                x_left: 3.0,
                x_right: 4.0,
                ..soil_slice(2.0, 10.0)
            };
            (
                staged.weight_line.is_some(),
                crate::slicer::interslice_face_strength(&staged, &toe, &crest),
            )
        };
        // The hand integration: `weigh` is the line of the weight, `water` the line of `u`.
        let hand = |weigh: f64, water: f64| {
            let n = 400_000_usize;
            let h = 8.0 / n as f64;
            let w = |y: f64| match (y >= 6.0, y < weigh) {
                (true, true) => 22.0,
                (true, false) => 18.0,
                (false, true) => 21.0,
                (false, false) => 19.0,
            };
            let ratio = |y: f64| if y >= 6.0 { 0.25 } else { 0.30 };
            // σv at the midpoints, accumulated from the ground
            let (mut sigma, mut su, mut u_force) = (0.0_f64, 0.0_f64, 0.0_f64);
            for i in (0..n).rev() {
                let y = 2.0 + (i as f64 + 0.5) * h;
                sigma += w(y) * 0.5 * h;
                let u = gw * (water - y).max(0.0);
                su += ratio(y) * (sigma - u).max(0.0) * h;
                u_force += u * h;
                sigma += w(y) * 0.5 * h;
            }
            (su, u_force)
        };
        let (active, with_line) = face(true);
        assert!(
            active,
            "the decision of the analysis reaches the context of the stage"
        );
        let (su, water) = hand(7.0, 5.0);
        assert!(
            (with_line.cohesion_force - su).abs() <= 2e-5 * su,
            "{} vs {su}",
            with_line.cohesion_force
        );
        assert!(
            (with_line.water_force - water).abs() <= 2e-5 * water,
            "{} vs {water}",
            with_line.water_force
        );
        // The inert rule weighs with the line of the stage (El. 5): another face, and the hand integration agrees too.
        let (inert, with_stage_line) = face(false);
        assert!(!inert);
        let (su5, _) = hand(5.0, 5.0);
        assert!(
            (with_stage_line.cohesion_force - su5).abs() <= 2e-5 * su5,
            "{} vs {su5}",
            with_stage_line.cohesion_force
        );
        assert!(
            su > 1.01 * su5,
            "the soil between El. 5 and El. 7 weighs more with the line of before: {su} vs {su5}"
        );
    }
    /// E20m §1 (M-01): the slice 13 of the previous partition of `m01_bbar_wedge` (static partition, 17 slices) runs from the
    /// vertex of the wedge on the arc to the crossing of the arc with the top edge of the wedge, so its chord **is** that
    /// edge: the overlap of the wedge with the soil of the slice is 0 in exact arithmetic. The engine reads it as one ULP of
    /// the ordinates, `8.9e-16` m, far below the tolerance of the model, and the rule must stay inert.
    #[test]
    fn e20m_the_wedge_on_the_chord_of_a_slice_is_a_rounding_overlap_and_the_rule_stays_inert() {
        let text = include_str!("../tests/data/ag2_e20m/m01_bbar_wedge.ogs.json");
        let model: Model = serde_json::from_str(text).expect("a model");
        let prepared = crate::prepare(&model).expect("prepared");
        let pm = &prepared.pm;
        let surface = Surface::Circle(crate::model::Circle {
            xc: 22.0,
            yc: 34.0,
            r: 32.0,
        });
        let sliced =
            crate::slicer::slice_surface_cracked(pm, &surface, 12, &prepared.load_case, None)
                .expect("the circle of the case");
        assert_eq!(sliced.slices.len(), 17, "the static partition");
        let slice = &sliced.slices[13];
        assert_eq!(
            (slice.x_left, slice.x_right),
            (39.78460969082653, 41.146617177240046),
            "the slice of the contract"
        );
        let wedge = pm
            .materials
            .iter()
            .position(|m| m.unit_weight_sat == Some(28.0))
            .expect("the wedge");
        let x_mid = 0.5 * (slice.x_left + slice.x_right);
        let y_base = 0.5 * (slice.y_base_left + slice.y_base_right);
        let (mut column, mut scratch) = (Vec::new(), Vec::new());
        pm.column(x_mid, &mut column, &mut scratch);
        let (lo, hi, _) = *column
            .iter()
            .find(|c| c.2 == wedge)
            .expect("the wedge is in the column");
        let height = hi.min(slice.y_top_mid) - lo.max(y_base);
        assert!(
            height > 0.0 && height <= 2.0 * f64::EPSILON * y_base,
            "one ULP of the ordinates (exact value 0), not {height:e}"
        );
        assert!(
            height < pm.tol() * 1e-6,
            "{height:e} against {:e}",
            pm.tol()
        );
        assert!(
            !soil_weight_rule_active(pm, &sliced.slices),
            "a wedge that does not touch the soil of any slice does not activate the rule"
        );
    }

    /// E20m §1: the height that activates the rule is above the tolerance of the model (`pm.tol()` = 1e-9·scale, E12c; the
    /// same tolerance that `face_side` gives to the sliver of V021) and above the rounding of the ordinates (256 ULP of
    /// the largest ordinate of the piece). The layer `a` of `two_layers` (`γsat ≠ γ`, scale 10, tolerance 1e-8) lies in
    /// `[6, 10]`: a slice with its base `h` under El. 10 and its ground there overlaps it by `h`.
    #[test]
    fn e20m_the_overlap_that_activates_the_rule_exceeds_the_tolerance() {
        let pm = two_layers(19.0);
        let tol = pm.tol();
        assert_eq!(tol, 1e-9 * pm.scale);
        for (h, active) in [
            (0.0, false),
            (1e-15, false),
            (0.5 * tol, false),
            (0.99 * tol, false),
            (2.0 * tol, true),
            (1e-6, true),
            (1e-3, true),
        ] {
            assert_eq!(
                soil_weight_rule_active(&pm, &[soil_slice(10.0 - h, 10.0)]),
                active,
                "overlap {h:e}"
            );
        }
        // Far from the origin the rounding of the ordinates is larger than the tolerance of the model: El. 1e9 has ULPs of
        // 1.2e-7 m, so an overlap of 1e-6 m is a few ULPs and is not soil (the tolerance of the ordinates, 5.7e-5 m).
        let mut far = two_layers(19.0);
        let shift = 1e9;
        for region in &mut far.regions {
            for p in &mut region.polygon {
                p[1] += shift;
            }
        }
        let slice = |h: f64| soil_slice(shift + 10.0 - h, shift + 10.0);
        assert!(!soil_weight_rule_active(&far, &[slice(1e-6)]));
        assert!(soil_weight_rule_active(&far, &[slice(1e-2)]));
    }
    /// E20m §6 (H-01): the context that the face API builds for the stage (`weight_line`) is the one that the analysis used, because
    /// the report carries the decision (`soil_weight_before_line`) and the API does not decide again. The counterexample of the
    /// review of MiniMax (`h01_node_dropped_bbar`): the line of before has a vertex within `min_width` ahead of a node of the
    /// previous partition, the slicer drops the node, the slice that began there merges with the previous one, and its chord
    /// rises: the overlap of the lens goes from 1.001·tol to 0.9994·tol. The final partition does not refine the previous one,
    /// so deciding again on the slices of the report gives another answer (the premise, kept as the documentation of the cause).
    #[test]
    fn e20m_h01_the_api_context_is_the_one_of_the_analysis() {
        let text = include_str!("../tests/data/ag2_e20m/h01_node_dropped_bbar.ogs.json");
        let model: Model = serde_json::from_str(text).expect("a model");
        let prepared = crate::prepare(&model).expect("prepared");
        let spec = model.analysis.rapid_drawdown.as_ref().expect("a drawdown");
        let surface = Surface::Circle(crate::model::Circle {
            xc: 42.0,
            yc: 36.0,
            r: 26.0,
        });
        let envelopes = envelopes(&model);
        let outcome = run_surface(&SurfaceRequest {
            model: &model,
            pm: &prepared.pm,
            spec,
            envelopes: &envelopes,
            surface: &surface,
            n: model.analysis.slices,
            load_case: &prepared.load_case,
            method: model.analysis.methods[0],
            opts: &prepared.opts,
            interslice: None,
        })
        .expect("the surface of the case");
        assert!(
            outcome.stage_pm.weight_line.is_some(),
            "the analysis weighed the soil with the line of before"
        );
        assert!(outcome.report.soil_weight_before_line, "and says so");
        let report = crate::analyze(&model).expect("the model");
        let result = &report.results[0];
        let block = result.rapid_drawdown.as_ref().expect("the block");
        assert_eq!(result.slices.len(), 21);
        assert!(
            block.soil_weight_before_line,
            "the report carries the decision"
        );
        let mut pm = PreparedModel::new(&model).expect("a model");
        pm.pore = None;
        // The cause: on the slices of the report the rule is inert.
        assert!(
            !soil_weight_rule_active(&pm, &result.slices),
            "the final partition does not refine the previous one inside `min_width`"
        );
        let context = crate::faces_context(&model, result).expect("the context");
        assert_eq!(
            context.weight_line, outcome.stage_pm.weight_line,
            "the context of the API is the one of the analysis"
        );
        // And the ratio of the faces that the API gives is the one of the faces of the stage of the analysis.
        let spencer = {
            let mut m = model.clone();
            m.analysis.methods = vec![MethodKind::Spencer];
            m
        };
        let report = crate::analyze(&spencer).expect("the model");
        let result = &report.results[0];
        let (Some(fos), Some(lambda)) = (result.fos, result.lambda) else {
            return;
        };
        let from_analysis = methods::shear_ratio_of(
            &outcome.stage_pm,
            MethodKind::Spencer,
            None,
            &result.slices,
            fos,
            lambda,
        );
        let from_api = crate::interslice_shear_ratio(&spencer, result).expect("the API evaluates");
        assert_eq!(from_analysis.map(f64::to_bits), from_api.map(f64::to_bits));
    }
}
