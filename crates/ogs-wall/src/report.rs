//! Report types (contract §4 and P2.6). Data only: `design` fills them in.
//!
//! Every field is always present. The optional ones serialize as `null` when they do not apply, and the
//! two-row arrays are `[T; 2]`.

use serde::Serialize;

use crate::anchors;
use crate::catalog::{
    self, BUILTIN_W_SHAPES_SOURCE, TABLE6_SOURCE, Table6Density, Table6Row, Table6Soil,
};
use crate::model::{
    Catalog, CountRule, EmbedmentChoice, Margin, SoldierPileDocument, TableRef, TendonKind,
    Transfer,
};
use crate::retaining;
use crate::seismic::SeismicTable;
use crate::sheet_pile::Residuals;

/// What `design` returns: one report per `wall.type` (P2.6). Untagged: each variant serializes as its own report.
// The variants differ in size (the soldier pile report is the largest). The value is short-lived and the contract fixes
// `SoldierPile(Report)`, so the size difference is accepted.
#[allow(clippy::large_enum_variant)]
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Output {
    /// `soldier_pile_lagging` (versions 0.1 and 0.2): the report of the first part, unchanged.
    SoldierPile(Report),
    /// `cantilever_retaining` (P2.6).
    Retaining(RetainingReport),
    /// `earth_thrust` (P2.6).
    EarthThrust(EarthThrustReport),
    /// `cantilever_sheet_pile` (P2.6).
    SheetPile(SheetPileReport),
    /// `anchored_wall` (format 0.3, contract MB3 §3).
    Anchored(AnchoredReport),
}

/// Full report of one soldier-pile document (contract §4).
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

/// Report of `cantilever_retaining` (P2.6): the stability of the cases asked for and, with `seismic`, the sweep.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RetainingReport {
    pub engine: String,
    pub document_version: String,
    pub wall_type: String,
    pub assumptions: Vec<Assumption>,
    pub stability: StabilityReport,
    /// `null` without the `seismic` block of the document.
    pub seismic: Option<SeismicTable>,
    pub warnings: Vec<Warning>,
}

/// The stability block of a cantilever wall (P2.6).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct StabilityReport {
    pub geometry: GeometryReport,
    /// Weights and arms of the parts (MV-1): without `key` when the wall has none.
    pub weights: Vec<WeightRow>,
    /// `W`, kN/m.
    pub total_weight: f64,
    /// `M_W`, kN·m/m.
    pub resisting_moment_of_weights: f64,
    pub coefficients: Coefficients,
    /// The case of Coulomb that marks `coulomb_cohesion`, or `"rankine"` when only Rankine was asked for.
    pub default_case: String,
    /// Only the cases of the theories asked for, in the order of `retaining::cases`.
    pub cases: Vec<retaining::Case>,
}

/// Geometry of the wall (P2.6), m.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct GeometryReport {
    /// `B`: `toe + stem.thickness + heel`.
    pub b: f64,
    /// `H`: `stem.height + base.thickness`.
    pub h: f64,
    /// `D_p`, resolved from `passive.depth`.
    pub passive_depth: f64,
}

/// One part of the weight (MV-1).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct WeightRow {
    /// `"stem"`, `"base"`, `"key"` or `"soil_over_heel"`.
    pub part: String,
    /// kN/m.
    pub weight: f64,
    /// Arm from the origin `O`, m.
    pub arm: f64,
    /// `weight · arm`, kN·m/m.
    pub moment: f64,
}

/// The coefficients of the earth pressure and of the base (P2.6).
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Coefficients {
    pub ka_rankine: f64,
    pub kp_rankine: f64,
    pub ka_coulomb: f64,
    pub kp_coulomb: f64,
    /// `K_Ph = K_P,c·cos δ_b` (MV-4a).
    pub kph_coulomb: f64,
    /// `δ_a`, degrees.
    pub delta_active: f64,
    /// `δ_b`, degrees.
    pub delta_base: f64,
    /// `a = c′₂·tan δ_b / tan φ′₂` (MV-4a), kPa.
    pub adhesion_corresponding_states: f64,
}

/// Report of `earth_thrust` (P2.6): the seismic sweep of a backfill against a vertical wall.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct EarthThrustReport {
    pub engine: String,
    pub document_version: String,
    pub wall_type: String,
    pub assumptions: Vec<Assumption>,
    pub seismic: SeismicTable,
    pub warnings: Vec<Warning>,
}

/// Report of `cantilever_sheet_pile` (P2.6).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SheetPileReport {
    pub engine: String,
    pub document_version: String,
    pub wall_type: String,
    pub assumptions: Vec<Assumption>,
    pub sheet_pile: SheetPileBlock,
    pub warnings: Vec<Warning>,
}

/// The `sheet_pile` block of the report (P2.6), in the order of the contract. Lengths in m, pressures in kPa, forces
/// in kN/m and moments in kN·m/m.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SheetPileBlock {
    /// `K_A` (Rankine).
    pub ka: f64,
    /// `K_Pd = K_P / FS_p`.
    pub kp_design: f64,
    /// `γ′`, kN/m³.
    pub gamma_submerged: f64,
    pub l1: f64,
    pub l2: f64,
    pub sigma1: f64,
    pub sigma2: f64,
    pub l3: f64,
    /// `P`, kN/m.
    pub p: f64,
    /// `z̄`, m.
    pub zbar: f64,
    pub sigma5: f64,
    pub a1: f64,
    pub a2: f64,
    pub a3: f64,
    pub a4: f64,
    pub l4: f64,
    /// `D` before the increment of the design, m.
    pub embedment: f64,
    pub sigma3: f64,
    pub sigma4: f64,
    pub l5: f64,
    /// `z′`, m.
    pub z_prime: f64,
    /// `M_máx`, kN·m/m.
    pub max_moment: f64,
    /// Depth of `M_máx` from the crest, m.
    pub max_moment_depth: f64,
    /// `D·(1 + embedment_increase)`, m.
    pub embedment_adopted: f64,
    /// `retained_height + embedment_adopted`, m.
    pub total_length: f64,
    /// Six points `[z, p]` of the net pressure.
    pub diagram: [[f64; 2]; 6],
    pub residuals: Residuals,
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
    /// P2.6: `coulomb_passive_with_wall_friction`, Coulomb with `δ_b > φ′₂/3`.
    #[serde(rename = "coulomb_passive_with_wall_friction")]
    CoulombPassiveWithWallFriction,
    /// P2.6: `mononobe_okabe_no_solution`, some row of the sweep with `φ′ < ψ`.
    #[serde(rename = "mononobe_okabe_no_solution")]
    MononobeOkabeNoSolution,
    /// P2.6: `seismic_near_limit`, some `k_h > 0,8·k_h,lím` with a solution.
    #[serde(rename = "seismic_near_limit")]
    SeismicNearLimit,
    /// P2.6: `surcharge_not_in_seismic`, a wall with surcharge and `seismic` (D14).
    #[serde(rename = "surcharge_not_in_seismic")]
    SurchargeNotInSeismic,
    /// MB-E16 point 1: `base_contact_lost`, a case with `N ≤ 0` (`fs_sliding` is `null`); `path` `stability.cases.<i>`.
    #[serde(rename = "base_contact_lost")]
    BaseContactLost,
    /// MB-E16 point 5: `kramer_resultant_convention`, a row with `ΔP_AE < 0` (Kramer's convention puts the resultant
    /// under `H/3`); `path` `seismic.rows.<i>` of the first such row.
    #[serde(rename = "kramer_resultant_convention")]
    KramerResultantConvention,
    /// MB-E16 point 5: `seismic_resultant_outside_wall`, a row whose resultant is outside `(0, H]`; `path`
    /// `seismic.rows.<i>` of the first such row.
    #[serde(rename = "seismic_resultant_outside_wall")]
    SeismicResultantOutsideWall,
    /// MB3 §4: `embedment_not_checked`, always: the 0.3 does not check the embedment.
    #[serde(rename = "embedment_not_checked")]
    EmbedmentNotChecked,
    /// MB3 §4: `stability_below_subgrade_not_checked`, always (GEC 4, p. 60).
    #[serde(rename = "stability_below_subgrade_not_checked")]
    StabilityBelowSubgradeNotChecked,
    /// MB3 §4: `water_table_below_subgrade`, a water table at or below the height (`z_w ≥ H`).
    #[serde(rename = "water_table_below_subgrade")]
    WaterTableBelowSubgrade,
    /// MB3 §B: `bond_in_weak_stratum`, a bulb with a part inside a stratum that does not admit bond; `path`
    /// `anchors.rows[i]`.
    #[serde(rename = "bond_in_weak_stratum")]
    BondInWeakStratum,
    /// MB3-E3: `row_not_feasible`, one per row that is not feasible; `path` `anchors.rows[i]`.
    #[serde(rename = "row_not_feasible")]
    RowNotFeasible,
    /// MB3-E9 E-8 (O-P1): `anchor_inclination_below_practice`, a row with `θ < 10°` (the common practice is 10° to 45°; GEC 4
    /// recommends 15° to 30° for grouted anchors). One per row; `path` is the field `θ` comes from:
    /// `anchors.rows[i].inclination` if the row has its own, `anchors.inclination` if not. It does not change the
    /// feasibility.
    #[serde(rename = "anchor_inclination_below_practice")]
    AnchorInclinationBelowPractice,
    /// MB3 §C: `continuous_beam_uplift`, a support of the continuous beam with a negative reaction; `path` `wall.beam`.
    #[serde(rename = "continuous_beam_uplift")]
    ContinuousBeamUplift,
    /// MB3-E3: `profile_fit_not_checked`, the profile of a secant pile was chosen by `S` alone (the 0.3 does not know the
    /// shaft diameter).
    #[serde(rename = "profile_fit_not_checked")]
    ProfileFitNotChecked,
    /// MB3-E3: `no_profile`, no profile of the catalog reaches the required `S`; `section.profile` is `null`.
    #[serde(rename = "no_profile")]
    NoProfile,
    /// MB3-E3: `structural_design_not_covered`, a diaphragm wall: only `M` and `V` per metre are given.
    #[serde(rename = "structural_design_not_covered")]
    StructuralDesignNotCovered,
    /// MB3-E6 D-2: `basal_ns_above_4`, `Ns = σv/c_u > 4` (GEC 4, ap. C); `path` `basal`.
    #[serde(rename = "basal_ns_above_4")]
    BasalNsAbove4,
    /// MB3-E6 D-2: `basal_fs_below_minimum`, the FS of the bottom under the minimum of its condition; `path` `basal`.
    #[serde(rename = "basal_fs_below_minimum")]
    BasalFsBelowMinimum,
    /// MB3-E6 D-2: `basal_nc_outside_chart`, `Nc` outside `[5,14; 9,0]`; `path` `basal.nc`.
    #[serde(rename = "basal_nc_outside_chart")]
    BasalNcOutsideChart,
    /// MB3-E6 D-2: `basal_no_uplift_load`, `terzaghi` without net uplift load (`fs` is `null`); `path` `basal`.
    #[serde(rename = "basal_no_uplift_load")]
    BasalNoUpliftLoad,
}

// --- Assumptions and warnings (contract §4 and §5; MB-M6) ------------------------------------------------------------

/// MB-24: a relative gap below this between the first two of the ranking is a near tie (0,5 %).
const NEAR_TIE_GAP: f64 = 0.005;
/// §5: an inclination below this is not usual with injection by gravity (FHWA §5.3.6).
const LOW_INCLINATION: f64 = 10.0;
/// §5 and MB-E16 point 7: the message of the structural limits of the soldier pile (the types of 0.2 have their own).
const STRUCTURAL: &str = "no se revisan etapas constructivas, pandeo, conexiones, capacidad axial de las pilas, \
deformaciones, estabilidad global ni sismo, protección contra la corrosión de los anclajes, ensayos de carga y de \
aceptación de los anclajes, ni vida útil";

/// A number with the decimal comma of the messages (`2,4`, `5`).
pub(crate) fn es(v: f64) -> String {
    v.to_string().replace('.', ",")
}

/// A number with `decimals` decimals and the decimal comma (`0,46`).
fn fixed_es(v: f64, decimals: usize) -> String {
    format!("{v:.decimals$}").replace('.', ",")
}

/// The row of table 6 that the reference of the document names; `None` for a combination outside the table (the
/// validation rejects it first).
pub(crate) fn table_row(table: &TableRef) -> Option<Table6Row> {
    Table6Soil::from_name(&table.soil)
        .zip(Table6Density::from_name(&table.density))
        .and_then(|(soil, density)| catalog::table6(soil, density))
}

/// The assumption `bond_transfer` (MB3-E12-1; the 0.1 and the 0.3 share it): where `q_u` comes from. `of_row` is `None` for
/// the common bond (`id` `bond_transfer`) and `Some(i)`, 0-based, for row `i` of the 0.3 (`id` `bond_transfer_row_{i+1}`,
/// and the source starts with `fila {i+1}: `).
///
/// - A number of the document is `given`: `dato del documento`.
/// - A row of table 6 is a `reference`: the `q_u` of the row (or the text `sin fila en la tabla 6`) and the citation of the
///   table, the soil and the density.
/// - `by_stratum` (only in the 0.3) is `given`: the text `por estrato` and `dato del documento por estrato
///   (ground.strata[].bond_ultimate_transfer)`.
///
/// With a `justification`, the source ends in `; justificación del documento: {text}`.
pub(crate) fn bond_transfer(
    of_row: Option<usize>,
    transfer: Option<&Transfer>,
    by_stratum: bool,
    justification: Option<&str>,
) -> Assumption {
    let justification = justification
        .map(|text| format!("; justificación del documento: {text}"))
        .unwrap_or_default();
    let (value, kind, source) = match transfer {
        Some(Transfer::Number(kn_per_m)) if !by_stratum => (
            AssumptionValue::Number(*kn_per_m),
            AssumptionKind::Given,
            format!("dato del documento{justification}"),
        ),
        Some(Transfer::Table(table)) if !by_stratum => {
            let value = match table_row(table) {
                Some(row) => AssumptionValue::Number(row.transfer),
                None => AssumptionValue::Text("sin fila en la tabla 6".to_string()),
            };
            (
                value,
                AssumptionKind::Reference,
                format!(
                    "{TABLE6_SOURCE}, suelo \"{}\", densidad \"{}\"{justification}",
                    table.soil, table.density
                ),
            )
        }
        _ => (
            AssumptionValue::Text("por estrato".to_string()),
            AssumptionKind::Given,
            format!(
                "dato del documento por estrato (ground.strata[].bond_ultimate_transfer){justification}"
            ),
        ),
    };
    match of_row {
        Some(i) => assumption(
            &format!("bond_transfer_row_{}", i + 1),
            value,
            kind,
            format!("fila {}: {source}", i + 1),
        ),
        None => assumption("bond_transfer", value, kind, source),
    }
}

/// The warning `bond_density_mismatch` for a row of table 6 with an SPT count (§5; MB3-E12-3 for the 0.3): `Some` when the
/// count is outside the range of the density of the row (its ends are inside), with the `path` of the `spt_n` it comes
/// from. It does not change the feasibility.
pub(crate) fn density_mismatch(table: &TableRef, path: &str) -> Option<Warning> {
    let (spt_n, row) = table.spt_n.zip(table_row(table))?;
    // A whole number by validation (MB-E16 point 6).
    let spt_n = spt_n as i64;
    let (low, high) = (i64::from(row.spt.0), i64::from(row.spt.1));
    if (low..=high).contains(&spt_n) {
        return None;
    }
    Some(Warning {
        code: WarningCode::BondDensityMismatch,
        message: format!(
            "el N del SPT ({spt_n}) queda fuera del rango {low}–{high} de la densidad «{}» de la tabla 6 (suelo «{}»)",
            table.density, table.soil
        ),
        path: path.to_string(),
    })
}

fn assumption(
    id: &str,
    value: AssumptionValue,
    kind: AssumptionKind,
    source: String,
) -> Assumption {
    Assumption {
        id: id.to_string(),
        value,
        kind,
        source,
    }
}

/// The assumptions of the report (§4): the thirteen `id`s in their order. The kind is `given` for a number of the
/// document, `method` for a method of the design and `reference` for a table or a catalog.
pub fn assumptions(doc: &SoldierPileDocument) -> Vec<Assumption> {
    let wall = &doc.wall;
    let ground = &doc.ground;
    let anchors_doc = &doc.anchors;
    let bond = &anchors_doc.bond;
    let pile = &doc.pile;
    // `bond_transfer`: a number of the document, or the row of table 6 with its citation.
    let transfer = bond_transfer(
        None,
        Some(&bond.ultimate_transfer),
        false,
        bond.justification.as_deref(),
    );

    // `unbonded_margin`: `auto` is a method (χ = máx(1,5 m; H/5)); meters are a number of the document.
    let (margin, margin_kind, margin_source) = match anchors_doc.unbonded_margin() {
        Margin::Auto(_) => (
            anchors::margin_auto(wall.height),
            AssumptionKind::Method,
            "FHWA-IF-99-015 §5.3.4 y fig. A-3: χ = máx(1,5 m; H/5)".to_string(),
        ),
        Margin::Meters(chi) => (
            chi,
            AssumptionKind::Given,
            "dato del documento; FHWA-IF-99-015 §5.3.4 y fig. A-3".to_string(),
        ),
    };

    // `profile_catalog`: the built-in shapes or the catalog of the document.
    let (catalog_value, catalog_source) = match &pile.catalog {
        Some(Catalog::Custom(_)) => ("catálogo del documento", "catálogo del documento"),
        _ => ("builtin_w_shapes", BUILTIN_W_SHAPES_SOURCE),
    };

    let embedment_value = if pile.embedment.active_pressure() {
        "broms_with_active"
    } else {
        "broms_without_active"
    };

    // `objective`: the options of MB-23 that the document uses (the defaults without `optimization`).
    let (embedment, count) = match &doc.optimization {
        Some(opt) => (opt.embedment_choice(), opt.count_rule()),
        None => (EmbedmentChoice::default(), CountRule::default()),
    };
    let embedment_name = match embedment {
        EmbedmentChoice::Minimum => "minimum",
        EmbedmentChoice::Adopted => "adopted",
    };
    let count_name = match count {
        CountRule::Ceil => "ceil",
        CountRule::Linear => "linear",
    };

    // `tendon_capacity`: 0,6·SMTS for a strand; a bar has no capacity to compute.
    let tendon = match anchors_doc.tendon.kind {
        TendonKind::Strand => AssumptionValue::Number(0.6),
        TendonKind::Bar => AssumptionValue::Text("no aplica: barra".to_string()),
    };

    vec![
        assumption(
            "apparent_pressure",
            AssumptionValue::Number(0.65),
            AssumptionKind::Method,
            "FHWA-IF-99-015 §5.2.4 y fig. 24b (P_ap = 0,65·K_A·γ·H²)".to_string(),
        ),
        assumption(
            "tributary_loads",
            AssumptionValue::Text("m₁ = (z₁ + z₂)/2 y m₂ = (z₂ + H)/2".to_string()),
            AssumptionKind::Method,
            "FHWA-IF-99-015 fig. 34 (áreas tributarias)".to_string(),
        ),
        assumption(
            "surcharge",
            AssumptionValue::Number(ground.surcharge()),
            AssumptionKind::Given,
            "FHWA-IF-99-015 apéndice A, fig. A-2 (sobrecarga uniforme del documento)".to_string(),
        ),
        assumption(
            "critical_plane",
            AssumptionValue::Number(anchors::critical_angle(ground.retained.friction_angle)),
            AssumptionKind::Method,
            "FHWA-IF-99-015 §5.3.2 (α = 45° + φ′₁/2, grados)".to_string(),
        ),
        assumption(
            "unbonded_margin",
            AssumptionValue::Number(margin),
            margin_kind,
            margin_source,
        ),
        transfer,
        assumption(
            "bond_factor_of_safety",
            AssumptionValue::Number(bond.factor_of_safety),
            AssumptionKind::Given,
            "dato del documento (FS_b, FHWA-IF-99-015 §5.3.6)".to_string(),
        ),
        assumption(
            "tendon_capacity",
            tendon,
            AssumptionKind::Method,
            "FHWA-IF-99-015 §5.3.8 (0,6·SMTS)".to_string(),
        ),
        assumption(
            "allowable_bending",
            AssumptionValue::Number(pile.allowable_ratio),
            AssumptionKind::Method,
            "FHWA-IF-99-015 §5.4.1 (tensión admisible r·f_y)".to_string(),
        ),
        assumption(
            "profile_catalog",
            AssumptionValue::Text(catalog_value.to_string()),
            AssumptionKind::Reference,
            catalog_source.to_string(),
        ),
        assumption(
            "embedment",
            AssumptionValue::Text(embedment_value.to_string()),
            AssumptionKind::Method,
            "FHWA-IF-99-015 §5.5.2.1 y §5.5.3 (Broms)".to_string(),
        ),
        assumption(
            "embedment_factor_of_safety",
            AssumptionValue::Number(pile.embedment.factor_of_safety),
            AssumptionKind::Given,
            "dato del documento (FS_p)".to_string(),
        ),
        assumption(
            "objective",
            AssumptionValue::Text(format!("{embedment_name}/{count_name}")),
            AssumptionKind::Method,
            "MB-23, docs/muro-anclado.md".to_string(),
        ),
    ]
}

/// The warnings of the report (§5), in the order of its table: the structural limits (always), the near tie, the
/// inclinations below 10°, the SPT outside its row and the embedment governed by the step.
pub fn warnings(doc: &SoldierPileDocument, report: &Report) -> Vec<Warning> {
    let mut out = vec![Warning {
        code: WarningCode::StructuralChecksNotCovered,
        message: STRUCTURAL.to_string(),
        path: String::new(),
    }];

    // MB-24: the gap between the first two of the ranking.
    if let Some(opt) = &report.optimization {
        if let Some(gap) = opt.runner_up_gap.filter(|g| g.relative < NEAR_TIE_GAP) {
            let pairs = match (opt.ranking.first(), opt.ranking.get(1)) {
                (Some(first), Some(second)) => format!(
                    " (óptimo s = {} m y θ = {}°; segunda s = {} m y θ = {}°)",
                    es(first.spacing),
                    es(first.inclination),
                    es(second.spacing),
                    es(second.inclination)
                ),
                _ => String::new(),
            };
            out.push(Warning {
                code: WarningCode::OptimumNearTie,
                message: format!(
                    "la segunda alternativa queda a {} % del óptimo, menos de 0,5 %{pairs}: el empate es casi exacto",
                    fixed_es(gap.relative * 100.0, 2)
                ),
                path: "optimization".to_string(),
            });
        }
    }

    // §5: the inclination of the document, then the lowest of the grid, each one a field.
    let theta = doc.anchors.inclination;
    if theta < LOW_INCLINATION {
        out.push(Warning {
            code: WarningCode::InclinationBelow10,
            message: format!(
                "la inclinación del documento es {} °, menos de 10 °: la inyección por gravedad no es habitual (FHWA §5.3.6)",
                es(theta)
            ),
            path: "anchors.inclination".to_string(),
        });
    }
    if let Some(opt) = &doc.optimization {
        if opt.inclination.from < LOW_INCLINATION {
            out.push(Warning {
                code: WarningCode::InclinationBelow10,
                message: format!(
                    "la grilla de inclinación empieza en {} °, menos de 10 °: la inyección por gravedad no es habitual (FHWA §5.3.6)",
                    es(opt.inclination.from)
                ),
                path: "optimization.inclination.from".to_string(),
            });
        }
    }

    // §5: an SPT count outside the range of the row chosen in table 6.
    if let Transfer::Table(table) = &doc.anchors.bond.ultimate_transfer {
        out.extend(density_mismatch(
            table,
            "anchors.bond.ultimate_transfer.spt_n",
        ));
    }

    // §5: the embedment adopted sits more than half a step above the minimum of the document's alternative.
    let design = &report.design;
    let step = doc.pile.embedment.length_step;
    if design.embedment_adopted - design.embedment_min >= 0.5 * step {
        out.push(Warning {
            code: WarningCode::EmbedmentGovernedByStep,
            message: format!(
                "el empotramiento adoptado ({} m) supera al mínimo ({} m) en al menos la mitad del paso de {} m: el paso gobierna la ficha",
                fixed_es(design.embedment_adopted, 3),
                fixed_es(design.embedment_min, 3),
                es(step)
            ),
            path: "pile.embedment.length_step".to_string(),
        });
    }

    out
}

// --- Report of `anchored_wall` (format 0.3, contract MB3 §3) -------------------------------------------------------------

/// Report of `anchored_wall`. Each sub-block of MB3 adds its own block and the earlier ones do not change: A gives
/// `pressure` and `loads`, B gives `rows` and C gives `wall`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AnchoredReport {
    pub engine: String,
    pub document_version: String,
    pub wall_type: String,
    pub assumptions: Vec<Assumption>,
    pub pressure: AnchoredPressure,
    pub loads: AnchoredLoads,
    /// Sub-block B: one entry per row of anchors, in the order of the document.
    pub rows: Vec<RowReport>,
    pub wall: AnchoredWallBlock,
    /// Sub-block D (MB3-E6 D-2): present only when the document has `basal`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub basal: Option<BasalReport>,
    pub warnings: Vec<Warning>,
}

/// A diagram: pieces `[z0, p0, z1, p1]` in order of depth, with steps (MB3 §3). Depths in m, ordinates in kPa.
pub type DiagramPieces = Vec<[f64; 4]>;

/// Block `pressure` of `anchored_wall`: the same names and meaning as `analyze(...)["pressure"]` of the prototype, without
/// `envelope` and `apparent_to_rankine`. Forces in kN/m, ordinates in kPa.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AnchoredPressure {
    /// `K_A` of Rankine of each stratum.
    pub k_a_by_stratum: Vec<f64>,
    /// `K` of the surcharge of each stratum (`K_A`, `K₀` or the number).
    pub k_surcharge_by_stratum: Vec<f64>,
    /// `P_R,i`: `∫ K_A,i·σ′v dz` over the part of each stratum inside `[0, H]`.
    pub rankine_resultant_by_stratum: Vec<f64>,
    /// `Σ P_R,i`.
    pub rankine_resultant: f64,
    /// `P_ap = 1,3·Σ P_R,i`.
    pub apparent_resultant: f64,
    /// `p_e` of the trapezoid.
    pub pe: f64,
    /// The largest `K·q` among the strata above the seal.
    pub ps: f64,
    /// `[z_a, z_b]`.
    pub breaks: [f64; 2],
    /// `K_A,i·σ′v` by pieces, without the 1,3.
    pub rankine_diagram: DiagramPieces,
    pub components: PressureComponents,
    /// The sum of the three components.
    pub total_diagram: DiagramPieces,
    pub resultants: PressureResultants,
    /// The net ordinate of the water under the seal, `γw·(z_e − z_w)`, or 0.
    pub water_below_subgrade: f64,
}

/// The three components of the pressure, as diagrams (`water` is `[]` without water above the seal).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PressureComponents {
    pub earth: DiagramPieces,
    pub surcharge: DiagramPieces,
    pub water: DiagramPieces,
}

/// `∫ p dz` over `[0, H]` of each component and of the total, kN/m.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct PressureResultants {
    pub earth: f64,
    pub surcharge: f64,
    pub water: f64,
    pub total: f64,
}

/// Block `loads` of `anchored_wall` (kN per metre of wall).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AnchoredLoads {
    /// `[z₁, …, z_N, H]`.
    pub supports: Vec<f64>,
    /// `∫ p dz` over `[0, H]`.
    pub total_resultant: f64,
    /// The horizontal design loads (D-MB3-5).
    pub tributary: TributaryLoads,
    /// The hinge method, as a contrast.
    pub hinge: HingeLoads,
}

/// Loads by tributary areas: the limits are the midpoints between supports.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TributaryLoads {
    pub limits: Vec<f64>,
    pub anchors: Vec<f64>,
    pub seal: f64,
}

/// Loads by the hinge method (GEC 4 §5.3.3, fig. 34).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct HingeLoads {
    pub anchors: Vec<f64>,
    pub seal: f64,
}

// --- Block `rows` of `anchored_wall` (MB3 §3 and MB3-E3, sub-block B) -----------------------------------------------------

/// What fixed the free length of an anchor of `anchored_wall`: the geometry, the minimum, the cover of the first row, or
/// the start of the bond at the first stratum that admits it (`start: "auto"`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RowGoverns {
    Geometry,
    Minimum,
    Cover,
    BondStratum,
}

/// Reason why a row is not feasible (MB3-E3). A row that is not feasible is not an error of the document.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RowReason {
    BondExceedsMax,
    CoverBelowMin,
    BulbWithoutAllowedStratum,
    BondStartNoAllowedStratum,
    BondCapacityInsufficient,
}

/// One piece of the bulb: the part of it inside one stratum.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BulbSegment {
    /// Name of the stratum.
    pub stratum: String,
    /// Position of the stratum in `ground.strata`, from 0.
    pub index: usize,
    /// Depth where the piece starts and ends, m (equal for a horizontal anchor).
    pub z0: f64,
    pub z1: f64,
    /// Length along the anchor, m.
    pub length: f64,
    /// `bond_ultimate_transfer` of the stratum, kN/m; `null` when the document does not give one.
    pub q_u: Option<f64>,
    pub bond_allowed: bool,
}

/// The bulb of an anchor: where it is, by stratum.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Bulb {
    /// Depth where the bulb starts and ends, m.
    pub z_start: f64,
    pub z_end: f64,
    pub segments: Vec<BulbSegment>,
    /// Length of the bulb inside strata that do not admit bond, m.
    pub weak_length: f64,
    /// `φ′` of the critical plane that the free length uses, degrees.
    pub plane_phi: f64,
}

/// One row of anchors: the names of `design_rows()` of the prototype (kN, m, degrees; loads per anchor).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RowReport {
    pub depth: f64,
    pub inclination: f64,
    pub spacing: f64,
    /// Tributary load times `s / cos θ`.
    pub design_load: f64,
    pub vertical_load: f64,
    /// The same with the load of the hinge method.
    pub design_load_hinge: f64,
    pub crossing_length: f64,
    pub unbonded_geometric: f64,
    pub unbonded_length: f64,
    pub unbonded_governs: RowGoverns,
    /// The normal margin `χ`, m.
    pub margin: f64,
    pub bond_required: f64,
    pub bond_length: f64,
    pub anchor_length: f64,
    /// Cover of the centre of the bulb: only row 1 (MB-15).
    pub cover: Option<f64>,
    pub bulb_center_depth: f64,
    pub x_tip: f64,
    /// `null` with a bar.
    pub strands: Option<u32>,
    pub bulb: Bulb,
    pub feasible: bool,
    pub reasons: Vec<RowReason>,
}

/// Block `wall` of `anchored_wall` (sub-block C, MB3 §C and MB3-E3): the continuous beam, the moments of contrast and
/// the section. Moments in kN·m/m and forces in kN/m, unless the field says per profile.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AnchoredWallBlock {
    pub beam: crate::anchored::beam::Beam,
    pub moments: crate::anchored::beam::Moments,
    /// `beam.m_max`: the moment of design per metre.
    pub m_design: f64,
    /// `m_design·a`, kN·m per profile; `null` unless the wall is a `secant_pile`.
    pub m_design_profile: Option<f64>,
    /// The largest shear of the beam, kN/m.
    pub shear_max: f64,
    /// The section: `null` without `structure`.
    pub section: Option<crate::anchored::section::Section>,
}

/// Block `basal` of `anchored_wall` (sub-block D, MB3-E6 D-2): the stability of the bottom of the excavation in total
/// stresses. Forces in kN/m, stresses in kPa, lengths in m. Present only when the document has `basal`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BasalReport {
    /// `"das_chang"`, `"terzaghi"` or `"bjerrum_eide"`.
    pub method: String,
    /// `"permanent"` or `"temporary"`.
    pub condition: String,
    /// The factor of safety; `null` when `terzaghi` has no net uplift load (`basal_no_uplift_load`).
    pub fs: Option<f64>,
    /// The minimum FS of the condition (2,5 or 1,5, GEC 4 p. 107).
    pub fs_min: f64,
    /// `fs ≥ fs_min` (with the tolerance of 1e-9); `true` without `fs`.
    pub ok: bool,
    /// `Ns = σv/c_u`.
    pub ns: f64,
    /// `(σv + q)/c_u`: the `N₀` of USS p. 114.
    pub ns_with_surcharge: f64,
    /// The total vertical stress at the seal, net of the counterweight of the water of the excavated side.
    pub sigma_v: f64,
    /// `q`.
    pub surcharge: f64,
    /// `c_u` averaged by thickness over the mechanism.
    pub c_base: f64,
    /// `S = ∫ c_u dz` over `[0, H]`.
    pub shear_resultant: f64,
    /// `B′` (`das_chang`, `bjerrum_eide`) or the block `b` (`terzaghi`).
    pub mechanism_depth: f64,
    pub firm: BasalFirm,
    pub terms: BasalTerms,
}

/// The stiff stratum of `basal`: `T = firm_depth − H` and whether it limits the mechanism.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BasalFirm {
    pub t: Option<f64>,
    pub governs: bool,
}

/// The terms of the FS of each method (the names and the order of `_fs()` of the prototype); each method fills its own
/// and the others stay out of the JSON: `das_chang` has `b_prime`, `b_double_prime`, `shape_factor`, `bearing`, `shear`,
/// `numerator` and `denominator`; `terzaghi`, `block_width`, `weight`, `surcharge_load`, `shear_resistance`, `driving`,
/// `resisting` and `nc`; `bjerrum_eide`, `resisting`, `denominator` and `nc`.
#[derive(Debug, Clone, PartialEq, Default, Serialize)]
pub struct BasalTerms {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub b_prime: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub b_double_prime: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shape_factor: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bearing: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shear: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub numerator: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub block_width: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weight: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub surcharge_load: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shear_resistance: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub driving: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resisting: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub denominator: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nc: Option<f64>,
}

impl BasalTerms {
    /// Whether the terms that carry an overflow of the products are finite (`numerator`, `driving`, `resisting` and
    /// `denominator`: the other ones are the factors of these).
    pub fn all_finite(&self) -> bool {
        [
            self.numerator,
            self.driving,
            self.resisting,
            self.denominator,
        ]
        .iter()
        .flatten()
        .all(|v| v.is_finite())
    }
}

#[cfg(test)]
mod bond_transfer_tests {
    //! MB3-E12: the shared pieces of `bond_transfer` and `bond_density_mismatch` that a valid document never reaches.

    use super::*;
    use crate::model::TableName;

    fn table(soil: &str, density: &str, spt_n: Option<f64>) -> TableRef {
        TableRef {
            table: TableName::FhwaTable6,
            soil: soil.to_string(),
            density: density.to_string(),
            spt_n,
        }
    }

    #[test]
    fn a_table_without_a_row_has_the_text_and_cites_the_table() {
        // `sand` with `hard` is not in table 6 (the validation rejects it before the report).
        let found = bond_transfer(
            Some(1),
            Some(&Transfer::Table(table("sand", "hard", None))),
            false,
            Some("de prueba"),
        );
        assert_eq!(found.id, "bond_transfer_row_2");
        assert_eq!(
            found.value,
            AssumptionValue::Text("sin fila en la tabla 6".to_string())
        );
        assert_eq!(found.kind, AssumptionKind::Reference);
        assert_eq!(
            found.source,
            "fila 2: FHWA-IF-99-015 (GEC 4), §5.3.6, tabla 6, suelo \"sand\", densidad \"hard\"; justificación del documento: de prueba"
        );
        // And no row means no range: no warning either.
        assert!(density_mismatch(&table("sand", "hard", Some(99.0)), "p").is_none());
    }

    #[test]
    fn the_ends_of_the_range_are_inside_and_the_path_is_the_one_given() {
        // Loose sand: 4 to 10.
        for n in [4.0, 7.0, 10.0] {
            assert!(density_mismatch(&table("sand", "loose", Some(n)), "p").is_none());
        }
        for n in [3.0, 11.0] {
            let w = density_mismatch(&table("sand", "loose", Some(n)), "anchors.x.spt_n")
                .expect("fuera del rango");
            assert_eq!(w.code, WarningCode::BondDensityMismatch);
            assert_eq!(w.path, "anchors.x.spt_n");
        }
        assert!(density_mismatch(&table("sand", "loose", None), "p").is_none());
    }
}
