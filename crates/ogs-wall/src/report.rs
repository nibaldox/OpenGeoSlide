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
fn table_row(table: &TableRef) -> Option<Table6Row> {
    Table6Soil::from_name(&table.soil)
        .zip(Table6Density::from_name(&table.density))
        .and_then(|(soil, density)| catalog::table6(soil, density))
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
    let justification = bond
        .justification
        .as_deref()
        .map(|text| format!("; justificación del documento: {text}"))
        .unwrap_or_default();

    // `bond_transfer`: a number of the document, or the row of table 6 with its citation.
    let (transfer, transfer_kind, transfer_source) = match &bond.ultimate_transfer {
        Transfer::Number(kn_per_m) => (
            AssumptionValue::Number(*kn_per_m),
            AssumptionKind::Given,
            format!("dato del documento{justification}"),
        ),
        Transfer::Table(table) => {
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
    };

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
        assumption("bond_transfer", transfer, transfer_kind, transfer_source),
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
        if let (Some(spt_n), Some(row)) = (table.spt_n, table_row(table)) {
            // A whole number by validation (MB-E16 point 6).
            let spt_n = spt_n as i64;
            let (low, high) = (i64::from(row.spt.0), i64::from(row.spt.1));
            if spt_n < low || spt_n > high {
                out.push(Warning {
                    code: WarningCode::BondDensityMismatch,
                    message: format!(
                        "el N del SPT ({spt_n}) queda fuera del rango {low}–{high} de la densidad «{}» de la tabla 6 (suelo «{}»)",
                        table.density, table.soil
                    ),
                    path: "anchors.bond.ultimate_transfer.spt_n".to_string(),
                });
            }
        }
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
