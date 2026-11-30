//! Report types (contract §4). Data only: `design` fills them in.
//!
//! Every field is always present. The optional ones serialize as `null` when they do not apply, and the
//! two-row arrays are `[T; 2]`.

use serde::Serialize;

use crate::model::{CountRule, EmbedmentChoice};

/// Full report of one document.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Report {
    pub engine: String,
    pub document_version: String,
    pub wall_type: String,
    pub assumptions: Vec<Assumption>,
    pub pressure: Pressure,
    pub loads: Loads,
    pub design: Alternative,
    pub optimization: Option<Optimization>,
    pub warnings: Vec<Warning>,
}

/// Pressures of the envelope (MB-1 to MB-5).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Pressure {
    pub ka_retained: f64,
    pub ka_below: f64,
    pub kp_below: f64,
    pub rankine_resultant: f64,
    pub apparent_resultant: f64,
    pub apparent_to_rankine: f64,
    pub pe: f64,
    pub ps: f64,
    /// `[z_a, z_b]`.
    pub breaks: [f64; 2],
    /// Points `[z, p]` of the diagram: `(0, p_s)`, `(z_a, p_e + p_s)`, `(z_b, p_e + p_s)`, `(H, p_s)`.
    pub diagram: [[f64; 2]; 4],
    pub equations: Vec<String>,
}

/// Tributary loads and moments (MB-6 to MB-8).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Loads {
    pub th: [f64; 2],
    pub reaction: f64,
    pub m1: f64,
    pub m23: f64,
    pub m_max: f64,
    pub governs: GovernsMoment,
    pub equations: Vec<String>,
}

/// Which moment governs the pile (MB-8).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum GovernsMoment {
    #[serde(rename = "m1")]
    M1,
    #[serde(rename = "m23")]
    M23,
}

/// One alternative: the design of a spacing and an inclination (MB-9 to MB-22).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Alternative {
    pub spacing: f64,
    pub inclination: f64,
    /// `N`: `⌈L_muro/s⌉` with `count: "ceil"`, or `L_muro/s` with `"linear"` (MB-E6: a real number).
    pub piles: f64,
    /// `2N` (MB-E6: a real number with `count: "linear"`).
    pub anchors: f64,
    /// kN per anchor.
    pub design_load: [f64; 2],
    /// kN per anchor.
    pub vertical_load: [f64; 2],
    /// `χ` in m.
    pub margin: f64,
    pub crossing_length: [f64; 2],
    pub unbonded_geometric: [f64; 2],
    pub unbonded_length: [f64; 2],
    pub unbonded_governs: [UnbondedGoverns; 2],
    pub bond_required: [f64; 2],
    pub bond_length: [f64; 2],
    pub anchor_length: [f64; 2],
    pub cover: f64,
    pub strands: Option<[u32; 2]>,
    /// kN per pile.
    pub pile_reaction: f64,
    pub embedment_min: f64,
    pub embedment_min_without_active: f64,
    pub embedment_adopted: f64,
    pub embedment_fs: f64,
    /// kN·m per pile.
    pub pile_moment: f64,
    /// cm³.
    pub section_modulus_required: f64,
    pub profile: Option<String>,
    /// cm³.
    pub profile_section_modulus: Option<f64>,
    /// mm.
    pub profile_diagonal: Option<f64>,
    pub feasible: bool,
    pub reasons: Vec<Reason>,
    pub drilled_anchors: Option<f64>,
    pub drilled_piles: Option<f64>,
    pub drilled_total: Option<f64>,
    pub drilled_total_adopted: Option<f64>,
    pub objective: Option<f64>,
    pub equations: Vec<String>,
}

/// What fixed the free length of an anchor (MB-13 and MB-15).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum UnbondedGoverns {
    Cover,
    Minimum,
    Geometry,
}

/// Reason of infeasibility (§2.4). `SpacingBelow3b` is `"spacing_below_3b"` (MB-E6): `snake_case` alone would give
/// `"spacing_below3b"`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Reason {
    BondExceedsMax,
    CoverBelowMin,
    NoProfile,
    #[serde(rename = "spacing_below_3b")]
    SpacingBelow3b,
}

/// Optimization over the grid (§2.4, MB-23 to MB-25). `null` in the report when there is no `optimization`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Optimization {
    pub grid: GridReport,
    pub objective: ObjectiveReport,
    pub alternatives: Vec<Alternative>,
    pub feasible: u32,
    pub optimum: Option<Alternative>,
    /// At most three entries.
    pub ranking: Vec<Rank>,
    pub runner_up_gap: Option<Gap>,
    pub near_tie: Vec<Rank>,
    pub comparison: Option<Comparison>,
    pub sensitivity: Sensitivity,
    pub equations: Vec<String>,
}

/// The values of each axis of the grid.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct GridReport {
    pub spacing: Vec<f64>,
    pub inclination: Vec<f64>,
}

/// The objective used (`embedment` and `count`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct ObjectiveReport {
    pub embedment: EmbedmentChoice,
    pub count: CountRule,
}

/// A ranked alternative.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Rank {
    pub spacing: f64,
    pub inclination: f64,
    pub objective: f64,
}

/// Gap between the first and the second of the ranking (MB-24).
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Gap {
    pub absolute: f64,
    pub relative: f64,
}

/// Document design minus the optimum. `null` when either is infeasible.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Comparison {
    pub savings: f64,
    pub savings_ratio: f64,
}

/// Sensitivity to the rounding of the bond length (MB-25).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Sensitivity {
    /// Always `"bond_unrounded"`.
    pub rule: String,
    pub design_objective: Option<f64>,
    pub feasible: u32,
    pub ranking: Vec<Rank>,
    pub optimum_changes: bool,
}

/// One assumption of the report (§4, `assumptions`).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Assumption {
    pub id: String,
    pub value: AssumptionValue,
    pub kind: AssumptionKind,
    pub source: String,
}

/// Value of an assumption: a number or a text.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum AssumptionValue {
    Number(f64),
    Text(String),
}

/// Where an assumption comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AssumptionKind {
    Given,
    Assumption,
    Method,
    Reference,
}

/// A warning (§5, avisos).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Warning {
    pub code: WarningCode,
    pub message: String,
    /// Empty when the warning is about the whole document.
    pub path: String,
}

/// Codes of the warnings of §5.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum WarningCode {
    #[serde(rename = "structural_checks_not_covered")]
    StructuralChecksNotCovered,
    #[serde(rename = "optimum_near_tie")]
    OptimumNearTie,
    #[serde(rename = "inclination_below_10")]
    InclinationBelow10,
    #[serde(rename = "bond_density_mismatch")]
    BondDensityMismatch,
    #[serde(rename = "embedment_governed_by_step")]
    EmbedmentGovernedByStep,
}
