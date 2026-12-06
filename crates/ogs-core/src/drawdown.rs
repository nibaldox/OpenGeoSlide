//! Rapid drawdown of AG-2 (briefs/10_CONTRATOS_AG.md E20b §1 and §7; sub-phase AG-2, format v0.10).
//!
//! What lives here:
//! - [`validate`]: the rules of the document for `analysis.rapid_drawdown` and `materials[i].drawdown` (E20b §1, with the
//!   decisions of the coordinator for AG2-0), called by `loads::validate_document` after the gate of version;
//! - the codes of the notes of §7;
//! - the hooks of wave 2 (**AG-W2**): the pure functions of the envelope and the orchestration per surface.

use crate::OgsError;
use crate::geometry::{PreparedModel, line_y};
use crate::loads::LoadCase;
use crate::methods::{MethodResult, SolveOptions};
use crate::model::{
    DrawdownEnvelope, IntersliceSpec, MaterialModel, MethodKind, Model, PIEZOMETRIC_DRY, Point,
    RapidDrawdown, RapidDrawdownMethod,
};
use crate::report::RapidDrawdownReport;
use crate::slicer::Slice;
use crate::strength::model_name;
use crate::surface::Surface;

/// Warning (E20b §2): stage 1 gave `F₁ < 1`; the surface goes on (dropping it would raise the minimum of the search).
pub const STAGE1_UNSTABLE: &str = "rapid_drawdown_stage1_unstable";
/// Warning (E20b §3): a `Kc` outside `[1, Kf]` was carried to the end, with its count.
pub const KC_CLAMPED: &str = "rapid_drawdown_kc_clamped";
/// Warning (E20b §3): `τff = mín(τ₁, τ_Kf)` because a denominator of G-11 or of G-8 is ≤ 0 or `Kf` is not finite.
pub const KC_FALLBACK: &str = "rapid_drawdown_kc_fallback";
/// Warning (E20b §6): a `u` of the B̄ drawdown was clipped to `u ≥ 0`, with its count.
pub const U_CLIPPED: &str = "rapid_drawdown_u_clipped";
/// Informative note (E20b §7): DWW or 1970 without any material with `drawdown`, or B̄ without any material with `bbar`: the
/// drawdown changes no strength, so the function would be absent.
pub const NO_UNDRAINED: &str = "rapid_drawdown_no_undrained";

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
/// 3. `drawdown` only on a `mohr_coulomb` material, with `c_r ≥ 0` and `0 ≤ phi_r < 90`;
/// 4. the method decides which field is read: `drawdown` does not go with `"bbar"`, `bbar` does not go with
///    `duncan_3_stage` or `usace_2_stage`;
/// 5. one source of `u`: no material with `piezometric` (other than `"dry"`), `pore_grid`, `ru` or `hu`, and no
///    `water.piezometrics` or `water.pore_grids` with entries;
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

// ---------------------------------------------------------------------------------------------- the envelope (AG-W2)
//
// The pure functions of the strength of the DWW (EM 1110-2-1902, appendix G). Each one carries in its signature everything
// the physics reads (`X57_lib.py`: `kc1_envelope`, `tau_ff`, `composite_s2`), in psf or kPa and degrees, and returns what
// the report and the notes need. They compute nothing yet: **AG-W2** fills them in (`drawdown_unidades.json` turns green).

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

/// G-5 and G-6 from `c_r`, `φ_r` and `φ′` (degrees). **AG-W2**.
pub fn kc1_envelope(c_r: f64, phi_r_deg: f64, phi_deg: f64) -> Kc1Envelope {
    let _ = (c_r, phi_r_deg, phi_deg);
    todo!("AG-W2")
}

/// G-7 (with `c′ = 0`) or G-8 (with `c′ > 0` and `σ′fc > c′·cos φ′`): `Kf`; `None` when it is not finite, which turns on the
/// fallback of G-11/G-8. **AG-W2**.
pub fn kf(c: f64, phi_deg: f64, sigma_fc: f64) -> Option<f64> {
    let _ = (c, phi_deg, sigma_fc);
    todo!("AG-W2")
}

/// G-10: `τ(Kc = Kf) = c′ + σ′c·tan φ′`, with a negative `σ′c` taken as 0. **AG-W2**.
pub fn tau_kf(c: f64, phi_deg: f64, sigma_c: f64) -> f64 {
    let _ = (c, phi_deg, sigma_c);
    todo!("AG-W2")
}

/// G-11: `Kc = σ′1c/σ′3c`, with `σ′1c = σ′fc + τfc·(1 + sin φ′)/cos φ′` and `σ′3c = σ′fc − τfc·(1 − sin φ′)/cos φ′`, where
/// `σ′fc` is the normal on the plane of failure (X53 §1.2); `None` when `σ′3c ≤ 0`, which turns on the fallback. **AG-W2**.
pub fn kc(sigma_fc: f64, tau_fc: f64, phi_deg: f64) -> Option<f64> {
    let _ = (sigma_fc, tau_fc, phi_deg);
    todo!("AG-W2")
}

/// G-12: `τff = ((Kf − Kc)·τ(Kc = 1) + (Kc − 1)·τ(Kc = Kf))/(Kf − 1)`; with `Kc = 1` it gives `τ(Kc = 1)` and with `Kc = Kf`,
/// `τ(Kc = Kf)`. **AG-W2**.
pub fn tau_ff_g12(kc: f64, kf: f64, tau_kc1: f64, tau_kf: f64) -> f64 {
    let _ = (kc, kf, tau_kc1, tau_kf);
    todo!("AG-W2")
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
/// flag) and G-12 (`τff`), or the fallback with its flag. A negative `σ′c` is taken as 0 in G-9 and G-10. **AG-W2**.
pub fn tau_ff(
    sigma_c: f64,
    tau_c: f64,
    c: f64,
    phi_deg: f64,
    envelope: &Kc1Envelope,
) -> UndrainedStrength {
    let _ = (sigma_c, tau_c, c, phi_deg, envelope);
    todo!("AG-W2")
}

/// The composite envelope of 1970 (G-18, G-19): `s₂ = mín(c′ + σ′c·tan φ′, c_r + σ′c·tan φ_r)`, the lower envelope, which
/// also covers the parallel case; a negative `σ′c` is taken as 0. **AG-W2**.
pub fn envelope_1970(sigma_c: f64, c: f64, phi_deg: f64, c_r: f64, phi_r_deg: f64) -> f64 {
    let _ = (sigma_c, c, phi_deg, c_r, phi_r_deg);
    todo!("AG-W2")
}

// -------------------------------------------------------------------------------------------------------- orchestration (AG-W2)

/// The envelope R by material (the order of `Model.materials`); `None`: the material drains freely in every stage.
pub(crate) fn envelopes(model: &Model) -> Vec<Option<DrawdownEnvelope>> {
    model.materials.iter().map(|m| m.drawdown).collect()
}

/// Everything the orchestration of one surface reads (`X57_lib.py`, `rapid_drawdown`): the prepared model (the line of
/// **after**, `γw`, the materials) and the document (the line of **before** and the method, in `spec`); the surface and
/// its number of slices, with the load case, to cut the slices of before and of after on the same geometry; the envelope R
/// by material; the method of equilibrium and its options, with the function of interslice, to solve each stage.
#[derive(Clone, Copy)]
#[allow(dead_code)] // read only by the orchestration, which is still a stub (AG-W2)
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

/// What the orchestration gives back for one surface (E20b §7): the channel of the notes, the counts and the results by
/// stage.
pub(crate) struct SurfaceOutcome {
    /// The result of the stage that governs the final factor of safety (its `fos` is `fos_final`), with the status, the
    /// iterations and `λ` of that stage.
    pub result: MethodResult,
    /// The slices of the governing stage, with `drawdown` on those of materials with `drawdown`.
    pub slices: Vec<Slice>,
    /// The block `rapid_drawdown` of the report: the stages, the final factor of safety and the counts.
    pub report: RapidDrawdownReport,
    /// The codes of the notes of the surface, in a fixed order: the warnings of §7 and the informative note.
    pub notes: Vec<String>,
}

/// The rapid drawdown of one surface (E20b §2 to §6): stage 1 with the line of before and `c′`, `φ′` everywhere, which gives
/// `F₁`, `σ′c` and `τc` by slice (and the warning `rapid_drawdown_stage1_unstable` when `F₁ < 1`); the undrained strength
/// of the slices of materials with `drawdown` ([`tau_ff`] or [`envelope_1970`]); stage 2 with `φ = 0`, `c = τff`, `u = 0`
/// there and the line of after elsewhere; stage 3 of the DWW, which moves to drained the slices whose `s_d < τff` and solves
/// `F₃` if any moved; or the single solve of B̄ (`u = u_antes − B̄·γw·Δh`, clipped to `u ≥ 0` with the warning
/// `rapid_drawdown_u_clipped`). Without any material with `drawdown` (DWW or 1970) or with `bbar` (B̄), the note
/// `rapid_drawdown_no_undrained`. **AG-W2**.
pub(crate) fn run_surface(req: &SurfaceRequest) -> Result<SurfaceOutcome, OgsError> {
    let _ = req;
    todo!("AG-W2")
}
