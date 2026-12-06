//! Rapid drawdown of AG-2 (briefs/10_CONTRATOS_AG.md E20b §1 and §7; sub-phase AG-2, format v0.10).
//!
//! What lives here:
//! - [`validate`]: the rules of the document for `analysis.rapid_drawdown` and `materials[i].drawdown` (E20b §1, with the
//!   decisions of the coordinator for AG2-0), called by `loads::validate_document` after the gate of version;
//! - the codes of the notes of §7;
//! - the hooks of wave 2 (**AG-W2**): the pure functions of the envelope and the orchestration per surface.

use crate::OgsError;
use crate::geometry::line_y;
use crate::model::{MaterialModel, Model, PIEZOMETRIC_DRY, Point, RapidDrawdownMethod};
use crate::strength::model_name;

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
///    required, and the line of before stays above or at the line of after in every `x` (the union of the vertices of both
///    lines and the two ends of the model, with the evaluator of lines of the engine);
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

/// The decision «in every `x`» (E20b §1): the line of before stays above or at the line of after (the equality is allowed)
/// at the union of the vertices of both lines and at the two ends `x` of the model, both evaluated with `line_y`, the
/// evaluator of lines of the engine (constant outside the ends). The first offending `x` is named.
fn check_before_above(
    before: &[Point],
    after: &[Point],
    ends: Option<(f64, f64)>,
) -> Result<(), OgsError> {
    let mut xs: Vec<f64> = before.iter().chain(after).map(|p| p[0]).collect();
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
