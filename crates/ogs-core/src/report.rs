//! Analysis report (serialized to JSON by `analyze_json`).

use serde::Serialize;

use crate::methods::SolveStatus;
use crate::model::{Application, Circle, IntersliceSpec, MethodKind, Point};
use crate::search::SearchStats;
use crate::slicer::Slice;

/// Surface of a report (E13g). Untagged, with the circle first so that its output is the same as before v0.3:
/// `{"xc", "yc", "r"}` for a circle and `{"points": [[x, y], …]}` for a polyline (the **fitted** one, already
/// extended or trimmed to the ground).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum SurfaceOut {
    Circle(Circle),
    Polyline { points: Vec<Point> },
}

/// What happened to one crossing of a reinforcement with the final slip surface (E14i).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ForceStatus {
    /// The force acts on a soil slice.
    Applied,
    /// The crossing falls in the air or on a block discarded by truncation (E7a): no force.
    OutsideMass,
    /// A passive reinforcement that the sliding would compress (E14e): no force.
    CompressionIgnored,
    /// `T(s_c) = 0` (E14m-2): for example the free length of a tie-back with a bonded length and no plate. No force
    /// and no note.
    NoCapacity,
}

/// Force of a reinforcement at one crossing with the final slip surface (E14i), per metre of slope.
///
/// `available` is `T(s_c)` per metre, or the force of the pile per metre. `fx`, `fy` are the **applied** force per
/// metre, in model coordinates (y upward); for a passive reinforcement it is the available force, **before** dividing
/// by `F` (the report says "pasiva: se moviliza dividida por F"). An element that crosses twice has two entries
/// (`crossing` 0 and 1). Emitted only for converged methods, on the final surface, never per search candidate.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReinforcementForce {
    /// `id` of the reinforcement.
    pub id: String,
    /// Order of the crossing along the element, from the head (0, 1, …).
    pub crossing: usize,
    /// Crossing point with the slip surface.
    pub x: f64,
    pub y: f64,
    /// Distance from the head along the element, `s_c = t_c·L`.
    pub station: f64,
    pub available: f64,
    pub fx: f64,
    pub fy: f64,
    pub application: Application,
    pub status: ForceStatus,
    /// Force of the soil on the pile of a `pile` with `lateral_pressure`, per metre and **before** the caps
    /// (E15i-7). Omitted in the other reinforcements, so the report keeps its identity.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub soil_force: Option<f64>,
    /// What fixes `available` in a pile with `lateral_pressure` (E15i-4, E15i-7).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub governs: Option<Governs>,
    /// `L_m`, the arm of the resultant of the pressure above the crossing, in a pile with `lateral_pressure`
    /// (E15i-5, E15i-7).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub arm: Option<f64>,
}

/// What governs the force of a pile with `lateral_pressure` (E15i-4): the pressure of the soil, the shear capacity or
/// the bending capacity (`moment / L_m`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Governs {
    Soil,
    Shear,
    Bending,
}

/// The tension crack of a surface that was truncated (v0.5, E15b): where it is, how deep, and the force of its water.
///
/// `x` is `x_c` (G1: the first point from the crest side where `ground − base ≥ d`), `depth` the depth that was used
/// (the fixed one, or the automatic one at `x_c`, G6) and `water_force` is `Pw = ½·γw·hw²`, `hw = depth·water_fill`
/// (G3), per metre of slope, in force units; 0 for a dry crack. Omitted from the report when there is no crack.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct CrackReport {
    pub x: f64,
    pub depth: f64,
    pub water_force: f64,
    /// Height of the face that the crack cuts, `ground(x_c) − base(x_c)` with the ground on the side of the mass (E15m-15).
    /// Omitted when `|face_height − depth| ≤ tol` (a normal crack). Where the depth is that of `d(x_c)` over a
    /// discontinuity (a `udl` edge, a step of the ground) it is not the depth, and the report says so.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub face_height: Option<f64>,
}

/// Strength of one base slice in `MethodReport.strength` (F6.6, F8.10). Tagged by `law`; lists only the base slices
/// whose law has something to report, with the `index` of `MethodReport.slices`, in the order of the index and one
/// entry per slice: when a joint set governs a base, only its `joint` entry goes, also over a Hoek-Brown matrix.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "law", rename_all = "snake_case")]
pub enum SliceStrength {
    /// A `hoek_brown` base slice: the effective normal stress `σ′n` of the last pass of the loop.
    HoekBrown { index: usize, normal_stress: f64 },
    /// A `shansep` base slice: the effective vertical stress `σ′v` and the OCR used, and the factor `f(α)` of the
    /// modifier (F8.10), omitted without `anisotropy`.
    Shansep {
        index: usize,
        vertical_stress: f64,
        ocr: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        factor: Option<f64>,
    },
    /// A `barton_bandis` base slice (F8.10): σ′n of the last pass of the loop.
    BartonBandis { index: usize, normal_stress: f64 },
    /// A `shear_normal` base slice (F8.10): σ′n of the last pass of the loop.
    ShearNormal { index: usize, normal_stress: f64 },
    /// A base governed by a joint set, `t < 1` (F8.10): the index `joint` of the set in `materials[i].joints`, the
    /// weight of the rock `rock_fraction` and, only when the slice went through the loop, σ′n of its last pass.
    Joint {
        index: usize,
        joint: usize,
        rock_fraction: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        normal_stress: Option<f64>,
    },
    /// A `mohr_coulomb` or `undrained` base slice with the modifier (F8.10): its factor `f(α)`.
    Anisotropy { index: usize, factor: f64 },
}

impl SliceStrength {
    /// The `index` of the slice in `MethodReport.slices`.
    pub fn index(&self) -> usize {
        match *self {
            SliceStrength::HoekBrown { index, .. }
            | SliceStrength::Shansep { index, .. }
            | SliceStrength::BartonBandis { index, .. }
            | SliceStrength::ShearNormal { index, .. }
            | SliceStrength::Joint { index, .. }
            | SliceStrength::Anisotropy { index, .. } => index,
        }
    }
}

/// Strength report of one method (F6.6, F8.10): the passes of the loop of σ′n and the strength of the base slices of
/// [`SliceStrength`]. Omitted (`MethodReport.strength`) when the method has none of them.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct StrengthReport {
    /// Number of passes of the loop of σ′n of that method; omitted when the loop did not run (no nonlinear base).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub passes: Option<usize>,
    /// The base slices with something to report; empty when there are none.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub slices: Vec<SliceStrength>,
}

impl StrengthReport {
    /// True when there is nothing to report (the loop did not run and no slice has an entry).
    pub fn is_empty(&self) -> bool {
        self.passes.is_none() && self.slices.is_empty()
    }
}

/// Result of one method.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MethodReport {
    pub method: MethodKind,
    /// Factor of safety; `None` (JSON `null`) when it is not finite. `status` and `warnings` say why.
    pub fos: Option<f64>,
    pub status: SolveStatus,
    pub iterations: usize,
    pub lambda: Option<f64>,
    /// Surface analyzed: the critical one when searching, otherwise the fixed one.
    pub surface: SurfaceOut,
    pub slices: Vec<Slice>,
    /// Present only when the surface was searched.
    pub search: Option<SearchStats>,
    pub warnings: Vec<String>,
    /// `f₀` of `janbu_corrected` (`fos = f₀·F₀`, E13e); only that method has it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub correction_factor: Option<f64>,
    /// Interslice function used by `morgenstern_price` (E13d); only that method has it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub interslice: Option<IntersliceSpec>,
    /// Forces of the reinforcements on the final surface (v0.4, E14i); omitted when there are none.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub reinforcement_forces: Vec<ReinforcementForce>,
    /// The tension crack that truncated the surface (v0.5, E15b); omitted when the model has none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tension_crack: Option<CrackReport>,
    /// Strength of the base slices of the nonlinear laws, the joints, the modifier and SHANSEP (F6.6, F8.10); omitted
    /// when the method has none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub strength: Option<StrengthReport>,
}

/// Full report: one entry per method, in the order of `analysis.methods`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AnalysisReport {
    /// `"ogs-core <version>"`.
    pub engine: String,
    pub results: Vec<MethodReport>,
}
