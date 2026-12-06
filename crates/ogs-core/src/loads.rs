//! Seismic coefficients and surface loads (schema v0.2, amendments E12a and E12b), and the version gate of the
//! document (the fields of v0.2 to v0.10, E13a, E14a, E15a, F6.1, F7.1, F8.1, F9.1 and F10.1) with the rules of the v0.8 materials
//! (F8.2 to F8.7), of the pore pressure of v0.10 (F10.2 to F10.5, in `pore::validate`) and of the rapid drawdown of v0.10
//! (E20b §1, in `drawdown::validate`).
//!
//! - [`validate_document`] checks the new fields that do not need the geometry: the version (and which fields each
//!   version admits), finiteness, ranges and repeated ids. [`validate_range`] checks the x positions against the model extent, once the model is prepared.
//! - [`LoadCase`] is the resolved form the slicer works with: `kh`, `kv`, the distributed loads and the line loads,
//!   with the angle in radians. `LoadCase::default()` is neutral (no seismic force, no loads) and leaves the slices
//!   exactly as before v0.2.
//! - [`LoadCase::unused`] tells whether a declared load does not act on any analysed soil slice (note
//!   `load_outside_mass`).

use crate::OgsError;
use crate::model::{
    CrackDepth, FORMAT_VERSION, FORMAT_VERSION_V02, FORMAT_VERSION_V03, FORMAT_VERSION_V04,
    FORMAT_VERSION_V05, FORMAT_VERSION_V06, FORMAT_VERSION_V07, FORMAT_VERSION_V08,
    FORMAT_VERSION_V09, FORMAT_VERSION_V10, FORMAT_VERSIONS, JointModel, JointStrength, Load,
    MAX_GLOBAL_SEED, Material, MaterialModel, MethodKind, Model, ResidualSpec, StrengthState,
    SurfaceSpec, version_at_least,
};
use crate::slicer::Slice;

/// Informative note (E12b): a declared load does not act on any soil slice of the reported surface.
pub const LOAD_OUTSIDE_MASS: &str = "load_outside_mass";

/// Offset of the breakpoints around a line load, relative to the model width (E12b): `x ± 1e-6 · width`.
const LINE_BREAK_FRACTION: f64 = 1e-6;

/// Tolerance of the position of a line load against the ends of a slice, relative to the model width (E12f).
pub(crate) const LINE_TOUCH_FRACTION: f64 = 1e-9;

/// A vertical distributed load on the ground between `x1` and `x2`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Udl {
    pub x1: f64,
    pub x2: f64,
    pub q: f64,
}

/// A line load at `(x, y_top(x))`. `angle` is in radians from the downward vertical, positive toward +x.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Line {
    pub x: f64,
    pub p: f64,
    pub angle: f64,
}

/// Seismic coefficients and loads of an analysis, resolved for the slicer.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct LoadCase {
    pub kh: f64,
    pub kv: f64,
    pub udls: Vec<Udl>,
    pub lines: Vec<Line>,
    /// Extra slice boundaries of the crossings of the reinforcements with the surface (E14d.2), supplied per surface
    /// by `reinforcement::crossing_nodes` through [`LoadCase::with_extra_breaks`]. Empty without reinforcements.
    pub extra_breaks: Vec<f64>,
}

impl LoadCase {
    /// Resolves `analysis.seismic` and `loads` of a model (already validated).
    pub fn from_model(model: &Model) -> Self {
        let seismic = model.analysis.seismic.unwrap_or_default();
        let mut case = LoadCase {
            kh: seismic.kh,
            kv: seismic.kv,
            ..LoadCase::default()
        };
        for load in &model.loads {
            match load {
                Load::Udl(u) => case.udls.push(Udl {
                    x1: u.x1,
                    x2: u.x2,
                    q: u.q,
                }),
                Load::Line(l) => case.lines.push(Line {
                    x: l.x,
                    p: l.p,
                    angle: l.angle.to_radians(),
                }),
            }
        }
        case
    }

    /// True when there is no seismic force, no load and no extra boundary: the slices are those of v0.1.
    pub fn is_neutral(&self) -> bool {
        self.kh == 0.0
            && self.kv == 0.0
            && self.udls.is_empty()
            && self.lines.is_empty()
            && self.extra_breaks.is_empty()
    }

    /// A copy with the slice boundaries `xs` added (the crossings of the reinforcements, E14d.2).
    pub fn with_extra_breaks(&self, xs: Vec<f64>) -> LoadCase {
        LoadCase {
            extra_breaks: xs,
            ..self.clone()
        }
    }

    /// Extra slice boundaries (E12b): `x1` and `x2` of every `udl`, and `x ± 1e-6·width` of every `line`.
    pub(crate) fn break_points(&self, model_width: f64) -> Vec<f64> {
        let d = LINE_BREAK_FRACTION * model_width;
        let mut xs = Vec::with_capacity(
            2 * self.udls.len() + 2 * self.lines.len() + self.extra_breaks.len(),
        );
        for u in &self.udls {
            xs.push(u.x1);
            xs.push(u.x2);
        }
        for l in &self.lines {
            xs.push(l.x - d);
            xs.push(l.x + d);
        }
        xs.extend_from_slice(&self.extra_breaks);
        xs
    }

    /// True when some declared load acts on no soil slice of `slices` (note `load_outside_mass`, E12b).
    ///
    /// A `udl` acts if it overlaps the x extent of a soil slice with positive length; a `line` acts if its `x` lies in
    /// the closed interval `[x_left, x_right]` of a soil slice, within `tol = 1e-9·model width` (E12f). Air slices
    /// carry no load, so they do not count.
    pub fn unused(&self, slices: &[Slice], model_width: f64) -> bool {
        let tol = LINE_TOUCH_FRACTION * model_width;
        let soil = |s: &&Slice| s.weight > 0.0;
        let udl_unused = |u: &Udl| {
            !slices
                .iter()
                .filter(soil)
                .any(|s| s.x_right.min(u.x2) - s.x_left.max(u.x1) > 0.0)
        };
        let line_unused = |l: &Line| {
            !slices
                .iter()
                .filter(soil)
                .any(|s| s.x_left - tol <= l.x && l.x <= s.x_right + tol)
        };
        self.udls.iter().any(udl_unused) || self.lines.iter().any(line_unused)
    }
}

fn invalid(msg: impl Into<String>) -> OgsError {
    OgsError::InvalidModel(msg.into())
}

/// Name of a load in the messages: its id, or its position when it has none.
fn label(id: &Option<String>, index: usize) -> String {
    match id {
        Some(id) => format!("'{id}'"),
        None => format!("#{index}"),
    }
}

/// The first field of the document that needs version `"0.3"` (E13a), named as in the JSON, or `None`.
///
/// The order is the one of the contract (F3.1): the undrained model and its fields (material by material), the
/// polyline surface, the new methods and `analysis.interslice`. Serde cannot depend on the version, so the gate is
/// here, like the one of v0.2.
fn first_v03_field(model: &Model) -> Option<String> {
    for (i, m) in model.materials.iter().enumerate() {
        if m.model == MaterialModel::Undrained {
            return Some(format!("materials[{i}].model = \"undrained\""));
        }
        for (name, present) in [
            ("undrained_strength", m.undrained_strength.is_some()),
            ("strength_datum", m.strength_datum.is_some()),
            ("strength_gradient", m.strength_gradient.is_some()),
            ("strength_limit", m.strength_limit.is_some()),
        ] {
            if present {
                return Some(format!("materials[{i}].{name}"));
            }
        }
    }
    let a = &model.analysis;
    if matches!(a.surface, Some(SurfaceSpec::Polyline { .. })) {
        return Some("analysis.surface.type = \"polyline\"".to_string());
    }
    for (name, kind) in [
        ("morgenstern_price", MethodKind::MorgensternPrice),
        ("janbu_simplified", MethodKind::JanbuSimplified),
        ("janbu_corrected", MethodKind::JanbuCorrected),
    ] {
        if a.methods.contains(&kind) {
            return Some(format!("analysis.methods = \"{name}\""));
        }
    }
    a.interslice
        .is_some()
        .then(|| "analysis.interslice".to_string())
}

/// The first field of the document that needs version `"0.4"` (E14a), named as in the JSON, or `None`: a non-empty
/// `reinforcements` (an empty list counts as absent, like `loads`).
fn first_v04_field(model: &Model) -> Option<&'static str> {
    (!model.reinforcements.is_empty()).then_some("reinforcements")
}

/// The first field of the document that needs version `"0.5"` (E15a, E15i-1), named as in the JSON, or `None`:
/// `analysis.tension_crack` (the ponded water has no field and applies in every version, D1), and in a `pile` the
/// fields `lateral_pressure` and `capacity`.
fn first_v05_field(model: &Model) -> Option<&'static str> {
    if model.analysis.tension_crack.is_some() {
        return Some("tension_crack");
    }
    model.reinforcements.iter().find_map(|r| match r {
        crate::model::Reinforcement::Pile(p) if p.lateral_pressure.is_some() => {
            Some("lateral_pressure")
        }
        crate::model::Reinforcement::Pile(p) if p.capacity.is_some() => Some("capacity"),
        _ => None,
    })
}

/// `analysis.tension_crack` (E15b): `depth` finite and `> 0` (or `"auto"`), `water_fill` finite and in `[0, 1]`. The
/// error carries the path `analysis.tension_crack.<campo>`; a missing field is reported by the deserializer with the
/// same path.
fn validate_tension_crack(model: &Model) -> Result<(), OgsError> {
    let Some(tc) = &model.analysis.tension_crack else {
        return Ok(());
    };
    if let CrackDepth::Fixed(d) = tc.depth
        && !(d.is_finite() && d > 0.0)
    {
        return Err(invalid(format!(
            "analysis.tension_crack.depth debe ser finito y mayor que 0 (o \"auto\"), no {d}"
        )));
    }
    let w = tc.water_fill;
    if !(w.is_finite() && (0.0..=1.0).contains(&w)) {
        return Err(invalid(format!(
            "analysis.tension_crack.water_fill debe ser finito y estar en [0, 1], no {w}"
        )));
    }
    Ok(())
}

/// The first field of the document that needs version `"0.6"` (F6.1), named as in the JSON, or `None`: per material,
/// in the order of the list, `model = "hoek_brown"` or `model = "shansep"`, then the fields `ucs`, `gsi`, `mi`,
/// `disturbance` and `shansep` (in that order, present in any material), and last `analysis.search.non_circular`.
fn first_v06_field(model: &Model) -> Option<String> {
    for (i, m) in model.materials.iter().enumerate() {
        if m.model == MaterialModel::HoekBrown {
            return Some(format!("materials[{i}].model = \"hoek_brown\""));
        }
        if m.model == MaterialModel::Shansep {
            return Some(format!("materials[{i}].model = \"shansep\""));
        }
        for (name, present) in [
            ("ucs", m.ucs.is_some()),
            ("gsi", m.gsi.is_some()),
            ("mi", m.mi.is_some()),
            ("disturbance", m.disturbance.is_some()),
            ("shansep", m.shansep.is_some()),
        ] {
            if present {
                return Some(format!("materials[{i}].{name}"));
            }
        }
    }
    if model
        .analysis
        .search
        .as_ref()
        .is_some_and(|s| s.non_circular.is_some())
    {
        return Some("analysis.search.non_circular".to_string());
    }
    None
}

fn first_v07_field(model: &Model) -> Option<&'static str> {
    model
        .analysis
        .search
        .as_ref()
        .and_then(|s| s.non_circular.as_ref())
        .and_then(|n| n.global.as_ref())
        .map(|_| "analysis.search.non_circular.global")
}

fn validate_v07(model: &Model) -> Result<(), OgsError> {
    if let Some(g) = model
        .analysis
        .search
        .as_ref()
        .and_then(|s| s.non_circular.as_ref())
        .and_then(|n| n.global.as_ref())
    {
        if !(50..=2000).contains(&g.generated()) {
            return Err(invalid(format!(
                "analysis.search.non_circular.global.generated debe estar en [50, 2000], no {}",
                g.generated()
            )));
        }
        if g.seed() > MAX_GLOBAL_SEED {
            return Err(invalid(format!(
                "analysis.search.non_circular.global.seed debe estar en [0, 9007199254740991], no {}",
                g.seed()
            )));
        }
    }
    Ok(())
}

/// The fields of a material that need version `"0.8"` (F8.1), in the order of the contract, with their presence
/// (`null` counts as absent).
fn material_v08_fields(m: &Material) -> [(&'static str, bool); 7] {
    [
        ("phi_r", m.phi_r.is_some()),
        ("jrc", m.jrc.is_some()),
        ("jcs", m.jcs.is_some()),
        ("strength_curve", m.strength_curve.is_some()),
        ("anisotropy", m.anisotropy.is_some()),
        ("joints", m.joints.is_some()),
        ("residual", m.residual.is_some()),
    ]
}

/// The first field of the document that needs version `"0.8"` (F8.1, E18b), named as in the JSON, or `None`, in the
/// order of `first_v06_field`:
/// 1. material by material, in the order of the list: first its `materials[i].model = "barton_bandis"` or
///    `"shear_normal"`, then its fields `phi_r`, `jrc`, `jcs`, `strength_curve`, `anisotropy`, `joints` and `residual`,
///    in that order (`materials[i].<campo>`, present in any model);
/// 2. `analysis.strength_state`.
///
/// A `null` counts as absent (serde `Option`).
fn first_v08_field(model: &Model) -> Option<String> {
    for (i, m) in model.materials.iter().enumerate() {
        match m.model {
            MaterialModel::BartonBandis => {
                return Some(format!("materials[{i}].model = \"barton_bandis\""));
            }
            MaterialModel::ShearNormal => {
                return Some(format!("materials[{i}].model = \"shear_normal\""));
            }
            _ => {}
        }
        if let Some((name, _)) = material_v08_fields(m)
            .into_iter()
            .find(|(_, present)| *present)
        {
            return Some(format!("materials[{i}].{name}"));
        }
    }
    model
        .analysis
        .strength_state
        .is_some()
        .then(|| "analysis.strength_state".to_string())
}

/// The first field of the document that needs version `"0.9"` (F9.1, MB-E35), named as in the JSON, or `None`, in the
/// order of `first_v08_field`:
/// 1. material by material, in the order of the list: `materials[i].role` (MB-E35);
/// 2. `analysis.probabilistic`, the first one of `analysis` because `deny_unknown_fields` keeps every other v0.9 field
///    of that block inside it.
///
/// A `null` counts as absent (serde `Option`).
fn first_v09_field(model: &Model) -> Option<String> {
    for (i, m) in model.materials.iter().enumerate() {
        if m.role.is_some() {
            return Some(format!("materials[{i}].role"));
        }
    }
    model
        .analysis
        .probabilistic
        .is_some()
        .then(|| "analysis.probabilistic".to_string())
}

/// The first field of the document that needs version `"0.10"` (F10.1), named as in the JSON, or `None`, in the order
/// of the list of F10.1, with the two fields of AG-2 (E20b §1) in their place:
/// 1. `water.piezometrics`, then `water.pore_grids`;
/// 2. material by material, in the order of the list: `piezometric`, `pore_grid`, `hu`, `bbar`, `bbar_fill`, `drawdown`;
/// 3. load by load: `excess_pore_pressure` (a `udl`; any other load rejects the field when it is read);
/// 4. `analysis.rapid_drawdown`;
/// 5. variable by variable of `analysis.probabilistic`: `target.piezometric` (F10.9), the last one.
///
/// A `null` counts as absent (serde `Option`).
fn first_v10_field(model: &Model) -> Option<String> {
    if let Some(water) = &model.water {
        if water.piezometrics.is_some() {
            return Some("water.piezometrics".to_string());
        }
        if water.pore_grids.is_some() {
            return Some("water.pore_grids".to_string());
        }
    }
    for (i, m) in model.materials.iter().enumerate() {
        let present = [
            ("piezometric", m.piezometric.is_some()),
            ("pore_grid", m.pore_grid.is_some()),
            ("hu", m.hu.is_some()),
            ("bbar", m.bbar.is_some()),
            ("bbar_fill", m.bbar_fill.is_some()),
            ("drawdown", m.drawdown.is_some()),
        ];
        if let Some((name, _)) = present.into_iter().find(|(_, present)| *present) {
            return Some(format!("materials[{i}].{name}"));
        }
    }
    for (i, load) in model.loads.iter().enumerate() {
        if let Load::Udl(u) = load
            && u.excess_pore_pressure.is_some()
        {
            return Some(format!("loads[{i}].excess_pore_pressure"));
        }
    }
    if model.analysis.rapid_drawdown.is_some() {
        return Some("analysis.rapid_drawdown".to_string());
    }
    if let Some(spec) = &model.analysis.probabilistic {
        for (i, v) in spec.variables.iter().enumerate() {
            if v.target.piezometric.is_some() {
                return Some(format!(
                    "analysis.probabilistic.variables[{i}].target.piezometric"
                ));
            }
        }
    }
    None
}

/// MB-E35: the only value of `materials[i].role` is `"rigid_wall"`. The check of the value comes after the gate of
/// version, so that a document of an older version is told about the version first.
fn validate_roles(model: &Model) -> Result<(), OgsError> {
    for (i, m) in model.materials.iter().enumerate() {
        if let Some(role) = &m.role
            && !role.is_rigid_wall()
        {
            return Err(invalid(format!(
                "materials[{i}].role debe ser \"{}\"",
                crate::model::MaterialRole::RIGID_WALL
            )));
        }
    }
    Ok(())
}

/// Where a strength rule applies, in the messages (F8.7): `del material 'roca'`, or `de la junta 1 del material 'roca'`
/// (the sets are counted from 1 in the text, and from 0 in the paths `materials[i].joints[k]`).
fn owner(id: &str, joint: Option<usize>) -> String {
    match joint {
        None => format!("del material '{id}'"),
        Some(k) => format!("de la junta {} del material '{id}'", k + 1),
    }
}

/// F8.2: `phi_r` finite in `(0, 70)`, `jrc` finite in `[0, 20]`, `jcs` finite and `> 0`, of a material or of a joint.
fn validate_barton_bandis(phi_r: f64, jrc: f64, jcs: f64, of: &str) -> Result<(), OgsError> {
    if !(phi_r.is_finite() && phi_r > 0.0 && phi_r < 70.0) {
        return Err(invalid(format!(
            "el phi_r {of} debe ser finito y estar en (0, 70)"
        )));
    }
    if !(jrc.is_finite() && (0.0..=20.0).contains(&jrc)) {
        return Err(invalid(format!("el JRC {of} debe estar en [0, 20]")));
    }
    if !(jcs.is_finite() && jcs > 0.0) {
        return Err(invalid(format!("el JCS {of} debe ser finito y > 0")));
    }
    Ok(())
}

/// F8.3: from 2 to 100 pairs `[σ′n, τ]`, finite, with σ′n ≥ 0 strictly increasing and τ ≥ 0 (no convexity and no
/// monotony of τ are required), of a material or of a joint.
fn validate_curve(points: &[[f64; 2]], of: &str) -> Result<(), OgsError> {
    if !(2..=100).contains(&points.len()) {
        return Err(invalid(format!(
            "la strength_curve {of} debe tener de 2 a 100 pares, no {}",
            points.len()
        )));
    }
    if points
        .iter()
        .any(|p| !(p[0].is_finite() && p[1].is_finite()))
    {
        return Err(invalid(format!(
            "la strength_curve {of} tiene valores no finitos"
        )));
    }
    if points.iter().any(|p| p[0] < 0.0) {
        return Err(invalid(format!(
            "la strength_curve {of} debe tener σ′n ≥ 0"
        )));
    }
    if points.windows(2).any(|w| w[1][0] <= w[0][0]) {
        return Err(invalid(format!(
            "la strength_curve {of} debe tener σ′n estrictamente creciente"
        )));
    }
    if points.iter().any(|p| p[1] < 0.0) {
        return Err(invalid(format!("la strength_curve {of} debe tener τ ≥ 0")));
    }
    Ok(())
}

/// F8.4: from 2 to 50 pairs `[α°, f]`, finite, with α in `[−90, 90]` strictly increasing and `f ≥ 0`.
fn validate_anisotropy(points: &[[f64; 2]], id: &str) -> Result<(), OgsError> {
    if !(2..=50).contains(&points.len()) {
        return Err(invalid(format!(
            "la anisotropy del material '{id}' debe tener de 2 a 50 pares, no {}",
            points.len()
        )));
    }
    if points
        .iter()
        .any(|p| !(p[0].is_finite() && p[1].is_finite()))
    {
        return Err(invalid(format!(
            "la anisotropy del material '{id}' tiene valores no finitos"
        )));
    }
    if points.iter().any(|p| !(-90.0..=90.0).contains(&p[0])) {
        return Err(invalid(format!(
            "la anisotropy del material '{id}' debe tener α en [-90, 90]"
        )));
    }
    if points.windows(2).any(|w| w[1][0] <= w[0][0]) {
        return Err(invalid(format!(
            "la anisotropy del material '{id}' debe tener α estrictamente creciente"
        )));
    }
    if points.iter().any(|p| p[1] < 0.0) {
        return Err(invalid(format!(
            "la anisotropy del material '{id}' debe tener f ≥ 0"
        )));
    }
    Ok(())
}

/// F8.6: both fields finite and in the range of their peak pair (`c_r ≥ 0`, `φ_r` in `[0, 90)`), with `c_r ≤ c` and
/// `φ_r ≤ φ`. A missing peak value is not compared here: the rule of F3.2 reports it.
fn validate_residual(
    r: &ResidualSpec,
    peak_c: Option<f64>,
    peak_phi: Option<f64>,
    of: &str,
) -> Result<(), OgsError> {
    if !(r.cohesion.is_finite() && r.cohesion >= 0.0 && peak_c.is_none_or(|c| r.cohesion <= c)) {
        return Err(invalid(format!(
            "la cohesión residual {of} debe ser finita, ≥ 0 y no mayor que la de pico"
        )));
    }
    if !((0.0..90.0).contains(&r.friction_angle) && peak_phi.is_none_or(|p| r.friction_angle <= p))
    {
        return Err(invalid(format!(
            "el ángulo de fricción residual {of} debe estar en [0, 90) y no ser mayor que el de pico"
        )));
    }
    Ok(())
}

/// One joint set `k` of material `i` (F8.5, F8.6): the geometry, the fields of its `strength.model` (required and
/// forbidden with the message of F3.2), their ranges, and its `residual` under `"residual"`.
fn validate_joint(
    i: usize,
    id: &str,
    k: usize,
    joint: &crate::model::JointSpec,
    state: StrengthState,
) -> Result<(), OgsError> {
    let of = owner(id, Some(k));
    if !(joint.dip.is_finite() && (0.0..=90.0).contains(&joint.dip)) {
        return Err(invalid(format!(
            "el dip {of} debe ser finito y estar en [0, 90]"
        )));
    }
    let (a, b) = (joint.a, joint.b);
    if !(a.is_finite() && b.is_finite() && 0.0 <= a && a <= b && b <= 90.0) {
        return Err(invalid(format!(
            "a y b {of} deben ser finitos, con 0 ≤ a ≤ b ≤ 90"
        )));
    }
    let s: &JointStrength = &joint.strength;
    let name = match s.model {
        JointModel::MohrCoulomb => "mohr_coulomb",
        JointModel::BartonBandis => "barton_bandis",
        JointModel::ShearNormal => "shear_normal",
    };
    let label = format!("la junta {} del material '{id}'", k + 1);
    let forbidden = |fields: &[(&str, bool)]| -> Result<(), OgsError> {
        match fields.iter().find(|(_, present)| *present) {
            Some((field, _)) => Err(invalid(format!(
                "{label} con model \"{name}\" no admite el campo '{field}'"
            ))),
            None => Ok(()),
        }
    };
    let required = |field: &str, present: bool| -> Result<(), OgsError> {
        if present {
            Ok(())
        } else {
            Err(invalid(format!(
                "{label} con model \"{name}\" requiere el campo '{field}'"
            )))
        }
    };
    let cohesion = ("cohesion", s.cohesion.is_some());
    let friction_angle = ("friction_angle", s.friction_angle.is_some());
    let phi_r = ("phi_r", s.phi_r.is_some());
    let jrc = ("jrc", s.jrc.is_some());
    let jcs = ("jcs", s.jcs.is_some());
    let curve = ("strength_curve", s.strength_curve.is_some());
    let residual = ("residual", s.residual.is_some());
    match s.model {
        JointModel::MohrCoulomb => {
            forbidden(&[phi_r, jrc, jcs, curve])?;
            required(cohesion.0, cohesion.1)?;
            required(friction_angle.0, friction_angle.1)?;
            let c = s.cohesion.unwrap_or_default();
            if !(c.is_finite() && c >= 0.0) {
                return Err(invalid(format!("la cohesión {of} debe ser ≥ 0")));
            }
            let phi = s.friction_angle.unwrap_or_default();
            if !(0.0..90.0).contains(&phi) {
                return Err(invalid(format!(
                    "el ángulo de fricción {of} debe estar en [0, 90)"
                )));
            }
            if let Some(r) = &s.residual {
                validate_residual(r, s.cohesion, s.friction_angle, &of)?;
            }
            if state == StrengthState::Residual && s.residual.is_none() {
                return Err(invalid(format!(
                    "materials[{i}].joints[{k}].strength.residual es obligatorio con analysis.strength_state \"residual\""
                )));
            }
        }
        JointModel::BartonBandis => {
            forbidden(&[cohesion, friction_angle, curve, residual])?;
            required(phi_r.0, phi_r.1)?;
            required(jrc.0, jrc.1)?;
            required(jcs.0, jcs.1)?;
            validate_barton_bandis(
                s.phi_r.unwrap_or_default(),
                s.jrc.unwrap_or_default(),
                s.jcs.unwrap_or_default(),
                &of,
            )?;
        }
        JointModel::ShearNormal => {
            forbidden(&[cohesion, friction_angle, phi_r, jrc, jcs, residual])?;
            required(curve.0, curve.1)?;
            validate_curve(s.strength_curve.as_deref().unwrap_or_default(), &of)?;
        }
    }
    Ok(())
}

/// F8.2 to F8.7 for material `i`: the v0.8 fields its `model` requires or forbids (the message of F3.2, in both
/// directions: the fields of strength of the other models in `barton_bandis` and `shear_normal`, and the v0.8 fields in
/// the models that do not admit them), their ranges, the forms of the lists, `joints` with `anisotropy`, and the
/// `residual` that `analysis.strength_state = "residual"` requires. Nothing to check in a material without v0.8 fields
/// and with another model. `resolve_materials` runs it too, so the rules also hold without `validate_document`.
pub(crate) fn validate_v08_material(
    i: usize,
    m: &Material,
    state: StrengthState,
) -> Result<(), OgsError> {
    let name = crate::strength::model_name(m.model);
    let forbidden = |fields: &[(&str, bool)]| -> Result<(), OgsError> {
        match fields.iter().find(|(_, present)| *present) {
            Some((field, _)) => Err(invalid(format!(
                "el material '{}' con model \"{name}\" no admite el campo '{field}'",
                m.id
            ))),
            None => Ok(()),
        }
    };
    let required = |field: &str, present: bool| -> Result<(), OgsError> {
        if present {
            Ok(())
        } else {
            Err(invalid(format!(
                "el material '{}' con model \"{name}\" requiere el campo '{field}'",
                m.id
            )))
        }
    };
    // The fields of strength of the models of before v0.8, in the order of F3.2 and F6.2/F6.3.
    let old = [
        ("cohesion", m.cohesion.is_some()),
        ("friction_angle", m.friction_angle.is_some()),
        ("undrained_strength", m.undrained_strength.is_some()),
        ("strength_datum", m.strength_datum.is_some()),
        ("strength_gradient", m.strength_gradient.is_some()),
        ("strength_limit", m.strength_limit.is_some()),
        ("ucs", m.ucs.is_some()),
        ("gsi", m.gsi.is_some()),
        ("mi", m.mi.is_some()),
        ("disturbance", m.disturbance.is_some()),
        ("shansep", m.shansep.is_some()),
    ];
    let [phi_r, jrc, jcs, curve, anisotropy, joints, residual] = material_v08_fields(m);
    match m.model {
        MaterialModel::BartonBandis => {
            forbidden(&old)?;
            forbidden(&[curve, anisotropy, joints, residual])?;
            required(phi_r.0, phi_r.1)?;
            required(jrc.0, jrc.1)?;
            required(jcs.0, jcs.1)?;
            validate_barton_bandis(
                m.phi_r.unwrap_or_default(),
                m.jrc.unwrap_or_default(),
                m.jcs.unwrap_or_default(),
                &owner(&m.id, None),
            )?;
        }
        MaterialModel::ShearNormal => {
            forbidden(&old)?;
            forbidden(&[phi_r, jrc, jcs, anisotropy, joints, residual])?;
            required(curve.0, curve.1)?;
            validate_curve(
                m.strength_curve.as_deref().unwrap_or_default(),
                &owner(&m.id, None),
            )?;
        }
        MaterialModel::MohrCoulomb => forbidden(&[phi_r, jrc, jcs, curve])?,
        MaterialModel::Undrained | MaterialModel::Shansep => {
            forbidden(&[phi_r, jrc, jcs, curve, joints, residual])?
        }
        MaterialModel::HoekBrown => forbidden(&[phi_r, jrc, jcs, curve, anisotropy, residual])?,
    }
    // F8.7.
    if m.joints.is_some() && m.anisotropy.is_some() {
        return Err(invalid(format!(
            "el material '{}' no admite joints y anisotropy a la vez",
            m.id
        )));
    }
    if let Some(points) = &m.anisotropy {
        validate_anisotropy(points, &m.id)?;
    }
    if let Some(r) = &m.residual {
        validate_residual(r, m.cohesion, m.friction_angle, &owner(&m.id, None))?;
    }
    if state == StrengthState::Residual
        && m.model == MaterialModel::MohrCoulomb
        && m.residual.is_none()
    {
        return Err(invalid(format!(
            "materials[{i}].residual es obligatorio con analysis.strength_state \"residual\""
        )));
    }
    if let Some(list) = &m.joints {
        if !(1..=4).contains(&list.len()) {
            return Err(invalid(format!(
                "el material '{}' debe tener de 1 a 4 juntas, no {}",
                m.id,
                list.len()
            )));
        }
        for (k, joint) in list.iter().enumerate() {
            validate_joint(i, &m.id, k, joint, state)?;
        }
    }
    Ok(())
}

/// F8.2 to F8.7 for every material, in the order of the list.
fn validate_v08(model: &Model) -> Result<(), OgsError> {
    let state = model.analysis.strength_state();
    for (i, m) in model.materials.iter().enumerate() {
        validate_v08_material(i, m, state)?;
    }
    Ok(())
}

/// True when some material of the model is `hoek_brown` or `shansep` (F6.5), or `barton_bandis` or `shear_normal`,
/// which enter the same predicate (F8.7).
fn has_new_material(model: &Model) -> bool {
    model.materials.iter().any(|m| {
        matches!(
            m.model,
            MaterialModel::HoekBrown
                | MaterialModel::Shansep
                | MaterialModel::BartonBandis
                | MaterialModel::ShearNormal
        )
    })
}

/// The interactions and rejections of F6.4 and F6.5: Bishop with `non_circular`, a crack with automatic depth and
/// Ito-Matsui with a `hoek_brown` or `shansep` material, and the ranges of `non_circular`.
fn validate_v06(model: &Model) -> Result<(), OgsError> {
    let nc = model
        .analysis
        .search
        .as_ref()
        .and_then(|s| s.non_circular.as_ref());
    if let Some(nc) = nc {
        if let Some(seeds) = nc.seeds
            && !(1..=10).contains(&seeds)
        {
            return Err(invalid(format!(
                "analysis.search.non_circular.seeds debe estar en [1, 10], no {seeds}"
            )));
        }
        if let Some(max_vertices) = nc.max_vertices
            && !matches!(max_vertices, 9 | 17 | 33)
        {
            return Err(invalid(format!(
                "analysis.search.non_circular.max_vertices debe ser 9, 17 o 33, no {max_vertices}"
            )));
        }
        if model.analysis.methods.contains(&MethodKind::Bishop) {
            return Err(invalid(
                "el método bishop no se admite con analysis.search.non_circular \
                 (la superficie crítica es una polilínea)",
            ));
        }
    }
    if has_new_material(model)
        && model
            .analysis
            .tension_crack
            .as_ref()
            .is_some_and(|tc| tc.depth == CrackDepth::Auto)
    {
        return Err(invalid(
            "analysis.tension_crack.depth \"auto\" no se admite con materiales hoek_brown, shansep, barton_bandis o \
             shear_normal; use una profundidad fija",
        ));
    }
    if has_new_material(model)
        && model.reinforcements.iter().any(|r| {
            matches!(
                r,
                crate::model::Reinforcement::Pile(p) if p.lateral_pressure.is_some()
            )
        })
    {
        return Err(invalid(
            "lateral_pressure (Ito-Matsui) no se admite con materiales hoek_brown, shansep, barton_bandis o \
             shear_normal",
        ));
    }
    Ok(())
}

/// `version`, finiteness, ranges and ids of the v0.2 fields (E12a), the version gate of the v0.3 fields (E13a), of
/// the v0.4 fields (E14a), of the v0.5 fields (E15a), of the v0.6 fields (F6.1), of the v0.7 fields (F7.1) and of the
/// v0.8 fields (F8.1), the rules of `reinforcements` (E14b), of `analysis.tension_crack` (E15b), the interactions of
/// F6.4 and F6.5 and the rules of the v0.8 materials (F8.2 to F8.7). It does not need the geometry.
///
/// Version `"0.1"` admits no `loads` and no `analysis.seismic`; an empty `loads` list counts as absent. Versions
/// `"0.1"` and `"0.2"` admit no v0.3 field: the error names the first one, `<campo> requiere version "0.3"`. A
/// version below `"0.4"` admits no `reinforcements`: `reinforcements requiere version "0.4"` (the v0.3 gate goes
/// first). A version below `"0.6"` admits no v0.6 field (F6.1).
pub fn validate_document(model: &Model) -> Result<(), OgsError> {
    let has_loads = !model.loads.is_empty();
    let has_seismic = model.analysis.seismic.is_some();
    if !FORMAT_VERSIONS.contains(&model.version.as_str()) {
        // `"0.1", "0.2", … o "0.10"`: the list of the message comes from `FORMAT_VERSIONS`.
        let quoted: Vec<String> = FORMAT_VERSIONS.iter().map(|v| format!("\"{v}\"")).collect();
        let (first, last) = quoted.split_at(quoted.len() - 1);
        return Err(invalid(format!(
            "version debe ser {} o {}, no \"{}\"",
            first.join(", "),
            last.join(""),
            model.version
        )));
    }
    if model.version == FORMAT_VERSION && (has_loads || has_seismic) {
        return Err(invalid(format!(
            "los campos 'loads' y 'analysis.seismic' requieren version \"{FORMAT_VERSION_V02}\""
        )));
    }
    // F10.1: every gate compares the version as the pair of integers (major, minor): `"0.10"` is after `"0.9"`.
    let at_least = |minimum: &str| version_at_least(&model.version, minimum);
    if !at_least(FORMAT_VERSION_V03)
        && let Some(field) = first_v03_field(model)
    {
        return Err(invalid(format!(
            "{field} requiere version \"{FORMAT_VERSION_V03}\""
        )));
    }
    if !at_least(FORMAT_VERSION_V04)
        && let Some(field) = first_v04_field(model)
    {
        return Err(invalid(format!(
            "{field} requiere version \"{FORMAT_VERSION_V04}\""
        )));
    }
    if !at_least(FORMAT_VERSION_V05)
        && let Some(field) = first_v05_field(model)
    {
        return Err(invalid(format!(
            "{field} requiere version \"{FORMAT_VERSION_V05}\""
        )));
    }
    if !at_least(FORMAT_VERSION_V06)
        && let Some(field) = first_v06_field(model)
    {
        return Err(invalid(format!(
            "{field} requiere version \"{FORMAT_VERSION_V06}\""
        )));
    }
    if !at_least(FORMAT_VERSION_V07)
        && let Some(field) = first_v07_field(model)
    {
        return Err(invalid(format!(
            "{field} requiere version \"{FORMAT_VERSION_V07}\""
        )));
    }
    if !at_least(FORMAT_VERSION_V08)
        && let Some(field) = first_v08_field(model)
    {
        return Err(invalid(format!(
            "{field} requiere version \"{FORMAT_VERSION_V08}\""
        )));
    }
    // F9.1 (E-01): `analysis.probabilistic` and every field inside it need version "0.9" or later.
    if !at_least(FORMAT_VERSION_V09)
        && let Some(field) = first_v09_field(model)
    {
        return Err(invalid(format!(
            "{field} requiere version \"{FORMAT_VERSION_V09}\""
        )));
    }
    // F10.1: the fields of AG-1 and of AG-2 (E20b §1) need version "0.10" or later.
    if !at_least(FORMAT_VERSION_V10)
        && let Some(field) = first_v10_field(model)
    {
        return Err(invalid(format!(
            "{field} requiere version \"{FORMAT_VERSION_V10}\""
        )));
    }
    validate_v06(model)?;
    validate_v07(model)?;
    validate_v08(model)?;
    validate_roles(model)?;
    crate::pore::validate(model)?;
    crate::drawdown::validate(model)?;
    if let Some(s) = &model.analysis.seismic {
        if !(s.kh.is_finite() && (0.0..1.0).contains(&s.kh)) {
            return Err(invalid("analysis.seismic.kh debe estar en [0, 1)"));
        }
        if !(s.kv.is_finite() && s.kv > -1.0 && s.kv < 1.0) {
            return Err(invalid("analysis.seismic.kv debe estar en (-1, 1)"));
        }
    }
    let mut seen: Vec<&str> = Vec::new();
    for (i, load) in model.loads.iter().enumerate() {
        let id = match load {
            Load::Udl(u) => &u.id,
            Load::Line(l) => &l.id,
        };
        if let Some(id) = id {
            if seen.contains(&id.as_str()) {
                return Err(invalid(format!("el id de carga '{id}' está repetido")));
            }
            seen.push(id);
        }
        let name = label(id, i);
        match load {
            Load::Udl(u) => {
                if !(u.x1.is_finite() && u.x2.is_finite()) {
                    return Err(invalid(format!(
                        "la carga {name} tiene coordenadas no finitas"
                    )));
                }
                if u.x1 >= u.x2 {
                    return Err(invalid(format!("la carga {name} tiene x1 >= x2")));
                }
                if !(u.q.is_finite() && u.q >= 0.0) {
                    return Err(invalid(format!(
                        "la carga {name} debe tener q finito y mayor o igual que 0"
                    )));
                }
            }
            Load::Line(l) => {
                if !l.x.is_finite() {
                    return Err(invalid(format!(
                        "la carga {name} tiene coordenadas no finitas"
                    )));
                }
                if !(l.p.is_finite() && l.p >= 0.0) {
                    return Err(invalid(format!(
                        "la carga {name} debe tener p finito y mayor o igual que 0"
                    )));
                }
                if !(l.angle.is_finite() && (-90.0..=90.0).contains(&l.angle)) {
                    return Err(invalid(format!(
                        "la carga {name} debe tener angle en [-90, 90] grados"
                    )));
                }
            }
        }
    }
    validate_tension_crack(model)?;
    crate::reinforcement::validate(&model.reinforcements)
}

/// The positions of the loads against the model extent `[x_min, x_max]`, with tolerance `tol` (E12a).
pub fn validate_range(model: &Model, x_min: f64, x_max: f64, tol: f64) -> Result<(), OgsError> {
    let inside = |x: f64| x >= x_min - tol && x <= x_max + tol;
    for (i, load) in model.loads.iter().enumerate() {
        let (id, xs): (&Option<String>, Vec<f64>) = match load {
            Load::Udl(u) => (&u.id, vec![u.x1, u.x2]),
            Load::Line(l) => (&l.id, vec![l.x]),
        };
        if !xs.iter().all(|&x| inside(x)) {
            return Err(invalid(format!(
                "la carga {} sale del rango x del modelo [{x_min}, {x_max}]",
                label(id, i)
            )));
        }
    }
    Ok(())
}
