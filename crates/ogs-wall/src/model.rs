//! The `.ogw.json` document, formats v0.1, v0.2 and v0.3 (contract MB §3 and P2.5, contract MB3 §2 and §4): serde types,
//! the reading order of §5 and the rules of its step 8.
//!
//! Every object rejects unknown fields and rejects arrays in place of objects (`only_object`, as in `ogs-core`).
//! The fields that have a default stay `Option`, so the document keeps what it brings; the accessor methods
//! resolve the defaults.

use serde::de::{DeserializeOwned, Error as _, IgnoredAny};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value};

use crate::catalog::{self, Profile, Table6Density, Table6Row, Table6Soil};
use crate::error::WallError;
use crate::num;
use crate::pressure::{rankine_ka, rankine_kp};
use crate::report::es;
use crate::retaining::NO_WEDGE_DEPTH;

/// Value of `format`.
pub const FORMAT: &str = "opengeoslide-wall";
/// The newest version this engine reads (contract MB3, D-MB3-6). The document version of an older document is kept as
/// it is.
pub const DOCUMENT_VERSION: &str = "0.3";
/// Every version this engine reads, from the oldest (D9 and D-MB3-12: the 0.3 reads every type of the 0.1 and 0.2).
pub const SUPPORTED_VERSIONS: [&str; 3] = ["0.1", "0.2", "0.3"];
/// The only unit system.
pub const UNITS: &str = "SI";

/// A parsed document, one variant per `wall.type` (§7 and P2.5).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Document {
    /// `wall.type` = `"soldier_pile_lagging"` (versions 0.1 and 0.2).
    SoldierPile(SoldierPileDocument),
    /// `wall.type` = `"cantilever_retaining"` (version 0.2, P2.5).
    CantileverRetaining(RetainingDocument),
    /// `wall.type` = `"earth_thrust"` (version 0.2, P2.5).
    EarthThrust(EarthThrustDocument),
    /// `wall.type` = `"cantilever_sheet_pile"` (version 0.2, P2.5).
    CantileverSheetPile(SheetPileDocument),
    /// `wall.type` = `"anchored_wall"` (version 0.3, contract MB3 §2).
    AnchoredWall(AnchoredDocument),
}

/// A soldier-pile-and-lagging wall anchored in two rows (format v0.1).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SoldierPileDocument {
    pub format: String,
    pub version: String,
    pub units: String,
    pub meta: Meta,
    pub wall: Wall,
    pub ground: Ground,
    pub anchors: Anchors,
    pub pile: Pile,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub optimization: Option<Optimization>,
}

/// Identification of the document (`meta`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Meta {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
}

/// Geometry of the wall (`wall`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Wall {
    #[serde(rename = "type")]
    pub kind: WallType,
    /// Excavation height `H`, m.
    pub height: f64,
    /// Shaft diameter `b`, m.
    pub shaft_diameter: f64,
    /// Length of the wall `L_muro`, m.
    pub length: f64,
}

/// Wall types of the format (`wall.type`): the soldier pile of v0.1 and the three types of v0.2 (P2.5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WallType {
    SoldierPileLagging,
    CantileverRetaining,
    EarthThrust,
    CantileverSheetPile,
    AnchoredWall,
}

impl WallType {
    /// The text of `wall.type` in the document, also used in the messages.
    pub fn name(self) -> &'static str {
        match self {
            WallType::SoldierPileLagging => "soldier_pile_lagging",
            WallType::CantileverRetaining => "cantilever_retaining",
            WallType::EarthThrust => "earth_thrust",
            WallType::CantileverSheetPile => "cantilever_sheet_pile",
            WallType::AnchoredWall => "anchored_wall",
        }
    }
}

/// Soil layers (`ground`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ground {
    /// Retained soil (layer 1).
    #[serde(deserialize_with = "object")]
    pub retained: Soil,
    /// Soil below the excavation floor (layer 2).
    #[serde(deserialize_with = "object")]
    pub below_subgrade: Soil,
    /// Uniform surcharge, kPa. Absent means 0.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub surcharge: Option<f64>,
    /// Groundwater. Only `"none"` in version 0.1.
    pub water: String,
}

impl Ground {
    /// Uniform surcharge `q_s`, kPa; 0 when the document omits it.
    pub fn surcharge(&self) -> f64 {
        self.surcharge.unwrap_or(0.0)
    }
}

/// One soil layer.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Soil {
    /// `γ`, kN/m³.
    pub unit_weight: f64,
    /// `φ′`, degrees.
    pub friction_angle: f64,
    /// Cohesion, kPa.
    pub cohesion: f64,
}

/// Anchor rows, inclination, tendon, bond and free length (`anchors`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Anchors {
    #[serde(deserialize_with = "object_list")]
    pub rows: Vec<AnchorRow>,
    /// `θ`, degrees below the horizontal.
    pub inclination: f64,
    /// `s`, m.
    pub spacing: f64,
    #[serde(deserialize_with = "object")]
    pub tendon: Tendon,
    #[serde(deserialize_with = "object")]
    pub bond: Bond,
    #[serde(
        default,
        deserialize_with = "object_opt",
        skip_serializing_if = "Option::is_none"
    )]
    pub unbonded: Option<Unbonded>,
    /// `c_mín`, m.
    pub min_cover: f64,
}

impl Anchors {
    /// Minimum free length, m: 4,5 for strand and 3,0 for bar, unless the document says otherwise.
    pub fn unbonded_min_length(&self) -> f64 {
        self.unbonded
            .as_ref()
            .and_then(|u| u.min_length)
            .unwrap_or(match self.tendon.kind {
                TendonKind::Strand => 4.5,
                TendonKind::Bar => 3.0,
            })
    }

    /// Normal margin to the critical plane; `"auto"` unless the document says otherwise.
    pub fn unbonded_margin(&self) -> Margin {
        self.unbonded
            .as_ref()
            .and_then(|u| u.margin.clone())
            .unwrap_or(Margin::Auto(AutoWord::Auto))
    }
}

/// One anchor row.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AnchorRow {
    /// Depth from the crest, m (positive downwards).
    pub depth: f64,
}

/// Tendon of the anchors.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tendon {
    #[serde(rename = "type")]
    pub kind: TendonKind,
    /// Ultimate tensile strength of the strand, kN. Required with `strand`, forbidden with `bar`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub strand_smts: Option<f64>,
}

/// Kinds of tendon.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TendonKind {
    Strand,
    Bar,
}

/// Bond of the anchors (`anchors.bond`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Bond {
    pub ultimate_transfer: Transfer,
    /// `FS_b`.
    pub factor_of_safety: f64,
    /// `L_b,mín`, m.
    pub min_length: f64,
    /// `L_b,máx`, m.
    pub max_length: f64,
    /// `Δ_b`, m.
    pub length_step: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub justification: Option<String>,
}

/// Ultimate bond transfer `q_u`: a number in kN/m, or a row of table 6.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Transfer {
    /// kN/m.
    Number(f64),
    /// Reference to table 6 of FHWA.
    Table(TableRef),
}

impl<'de> Deserialize<'de> for Transfer {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = Value::deserialize(deserializer)?;
        if value.is_object() {
            serde_json::from_value::<ObjOnly<TableRef>>(value)
                .map(|table| Transfer::Table(table.0))
                .map_err(D::Error::custom)
        } else {
            f64::deserialize(value)
                .map(Transfer::Number)
                .map_err(D::Error::custom)
        }
    }
}

/// Reference to table 6: `{ table, soil, density, spt_n? }`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TableRef {
    pub table: TableName,
    /// Name of the soil, as in table 6 (checked by the rules).
    pub soil: String,
    /// Name of the density, as in table 6 (checked by the rules).
    pub density: String,
    /// Measured SPT N. Optional; only checked against the row. A whole number written with or without the decimal
    /// point (`8` or `8.0`); the rules reject a fraction (MB-E16 point 6).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spt_n: Option<f64>,
}

/// Name of the table of the reference.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TableName {
    #[serde(rename = "fhwa_table_6")]
    FhwaTable6,
}

/// Free length of the anchors (`anchors.unbonded`): both keys have a default.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Unbonded {
    /// `L_f,mín`, m. Default 4,5 (strand) or 3,0 (bar).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min_length: Option<f64>,
    /// Normal margin: `"auto"` (default) or meters.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub margin: Option<Margin>,
}

/// Normal margin `χ` of the free length.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Margin {
    Auto(AutoWord),
    /// m.
    Meters(f64),
}

/// The word `"auto"`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum AutoWord {
    #[serde(rename = "auto")]
    Auto,
}

/// Pile and lagging data (`pile`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pile {
    /// `f_y`, MPa.
    pub steel_yield: f64,
    /// `r`, allowable fraction of `f_y`.
    pub allowable_ratio: f64,
    /// Catalog of profiles. Absent means the built-in W shapes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub catalog: Option<Catalog>,
    /// Radial clearance `holgura`, m.
    pub radial_clearance: f64,
    #[serde(deserialize_with = "object")]
    pub embedment: Embedment,
}

impl Pile {
    /// The profiles of the document: its own catalog, or the built-in W shapes.
    pub fn profiles(&self) -> Vec<Profile> {
        match &self.catalog {
            Some(Catalog::Custom(list)) => list.clone(),
            _ => crate::catalog::builtin_w_shapes(),
        }
    }
}

/// Catalog of profiles: the word `"builtin_w_shapes"` or a list of profiles.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Catalog {
    Builtin(BuiltinWord),
    Custom(Vec<Profile>),
}

impl<'de> Deserialize<'de> for Catalog {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        match Value::deserialize(deserializer)? {
            text @ Value::String(_) => BuiltinWord::deserialize(text)
                .map(Catalog::Builtin)
                .map_err(D::Error::custom),
            Value::Array(items) => items
                .into_iter()
                .map(|item| serde_json::from_value::<ObjOnly<Profile>>(item).map(|p| p.0))
                .collect::<Result<Vec<Profile>, _>>()
                .map(Catalog::Custom)
                .map_err(D::Error::custom),
            _ => Err(D::Error::custom(
                "expected \"builtin_w_shapes\" or a list of profiles",
            )),
        }
    }
}

/// The word `"builtin_w_shapes"`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum BuiltinWord {
    #[serde(rename = "builtin_w_shapes")]
    BuiltinWShapes,
}

/// Embedment of the piles (`pile.embedment`, Broms).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Embedment {
    pub method: EmbedMethod,
    /// Broms with the active pressure below the floor (D5). Default `true`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_pressure: Option<bool>,
    /// `FS_p`.
    pub factor_of_safety: f64,
    /// `Δ_D`, m.
    pub length_step: f64,
}

impl Embedment {
    /// Whether the Broms variant of the document includes the active pressure; `true` by default.
    pub fn active_pressure(&self) -> bool {
        self.active_pressure.unwrap_or(true)
    }
}

/// Embedment methods of the format.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum EmbedMethod {
    #[serde(rename = "broms")]
    Broms,
}

/// The optimization: a grid of spacings and inclinations and an objective (`optimization`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Optimization {
    #[serde(deserialize_with = "object")]
    pub spacing: Grid,
    #[serde(deserialize_with = "object")]
    pub inclination: Grid,
    #[serde(
        default,
        deserialize_with = "object_opt",
        skip_serializing_if = "Option::is_none"
    )]
    pub objective: Option<Objective>,
}

impl Optimization {
    /// Embedment of the objective; `minimum` by default.
    pub fn embedment_choice(&self) -> EmbedmentChoice {
        self.objective
            .as_ref()
            .and_then(|o| o.embedment)
            .unwrap_or_default()
    }

    /// Count of the anchors and piles of the objective; `ceil` by default.
    pub fn count_rule(&self) -> CountRule {
        self.objective
            .as_ref()
            .and_then(|o| o.count)
            .unwrap_or_default()
    }
}

/// A grid `{ from, to, step }` (§2.5).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Grid {
    pub from: f64,
    pub to: f64,
    pub step: f64,
}

/// The objective (`optimization.objective`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Objective {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub embedment: Option<EmbedmentChoice>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub count: Option<CountRule>,
}

/// Embedment of the objective: the minimum `D_mín` or the adopted `D_adopt`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EmbedmentChoice {
    #[default]
    Minimum,
    Adopted,
}

/// Count of anchors and piles of the objective: `ceil(L/s)` or the linear `L/s`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CountRule {
    #[default]
    Ceil,
    Linear,
}

/// Message of the depths rule (§5).
const DEPTHS: &str = "las profundidades deben cumplir 0 < z₁ < z₂ < H";
/// Message of the Broms rule (§5).
const BROMS: &str = "con este factor de seguridad el pasivo reducido no supera al activo (3·K_P/FS ≤ K_A): no hay empotramiento finito";
/// Largest number of alternatives of the product of the two grids (§2.5 and MB-E5).
const MAX_ALTERNATIVES: usize = 10_000;

impl SoldierPileDocument {
    /// Rules of contract §5 (step 8), in the order of its table.
    pub fn validate(&self) -> Result<(), WallError> {
        let wall = &self.wall;
        let ground = &self.ground;
        let anchors = &self.anchors;
        let pile = &self.pile;
        let bond = &anchors.bond;

        // Identification: no row in §5; see the decisions of the report.
        non_blank("meta.id", &self.meta.id)?;
        non_blank("meta.title", &self.meta.title)?;

        // Número positivo.
        positive("wall.height", wall.height)?;
        positive("wall.shaft_diameter", wall.shaft_diameter)?;
        positive("wall.length", wall.length)?;
        positive("ground.retained.unit_weight", ground.retained.unit_weight)?;
        positive(
            "ground.below_subgrade.unit_weight",
            ground.below_subgrade.unit_weight,
        )?;
        positive("anchors.spacing", anchors.spacing)?;
        if let (TendonKind::Strand, Some(smts)) = (anchors.tendon.kind, anchors.tendon.strand_smts)
        {
            positive("anchors.tendon.strand_smts", smts)?;
        }
        if let Transfer::Number(kn_per_m) = &bond.ultimate_transfer {
            positive("anchors.bond.ultimate_transfer", *kn_per_m)?;
        }
        positive("anchors.bond.factor_of_safety", bond.factor_of_safety)?;
        positive("anchors.bond.min_length", bond.min_length)?;
        positive("anchors.bond.length_step", bond.length_step)?;
        positive("anchors.unbonded.min_length", anchors.unbonded_min_length())?;
        if let Margin::Meters(margin) = anchors.unbonded_margin() {
            positive("anchors.unbonded.margin", margin)?;
        }
        positive("pile.steel_yield", pile.steel_yield)?;
        positive(
            "pile.embedment.factor_of_safety",
            pile.embedment.factor_of_safety,
        )?;
        positive("pile.embedment.length_step", pile.embedment.length_step)?;
        if let Some(Catalog::Custom(profiles)) = &pile.catalog {
            for (i, profile) in profiles.iter().enumerate() {
                positive(
                    &format!("pile.catalog[{i}].section_modulus"),
                    profile.section_modulus,
                )?;
                positive(&format!("pile.catalog[{i}].depth"), profile.depth)?;
                positive(
                    &format!("pile.catalog[{i}].flange_width"),
                    profile.flange_width,
                )?;
            }
        }
        if let Some(optimization) = &self.optimization {
            positive("optimization.spacing.from", optimization.spacing.from)?;
        }

        // Número no negativo.
        if let Some(surcharge) = ground.surcharge {
            non_negative("ground.surcharge", surcharge)?;
        }
        if let Transfer::Table(TableRef {
            spt_n: Some(spt_n), ..
        }) = &bond.ultimate_transfer
        {
            whole_count("anchors.bond.ultimate_transfer.spt_n", *spt_n)?;
            non_negative("anchors.bond.ultimate_transfer.spt_n", *spt_n)?;
        }
        non_negative("anchors.min_cover", anchors.min_cover)?;
        non_negative("pile.radial_clearance", pile.radial_clearance)?;

        // Suelo: ángulo de fricción, cohesión y agua.
        friction_angle(
            "ground.retained.friction_angle",
            ground.retained.friction_angle,
        )?;
        friction_angle(
            "ground.below_subgrade.friction_angle",
            ground.below_subgrade.friction_angle,
        )?;
        no_cohesion("ground.retained.cohesion", ground.retained.cohesion)?;
        no_cohesion(
            "ground.below_subgrade.cohesion",
            ground.below_subgrade.cohesion,
        )?;
        if ground.water != "none" {
            return Err(invalid(
                "ground.water",
                "solo se admite \"none\" en la versión 0.1",
            ));
        }

        // Filas y profundidades.
        let rows = &anchors.rows;
        if rows.len() != 2 {
            return Err(invalid(
                "anchors.rows",
                format!(
                    "se requieren exactamente 2 filas de anclajes (hay {})",
                    rows.len()
                ),
            ));
        }
        let (z1, z2) = (rows[0].depth, rows[1].depth);
        if z1 <= 0.0 || z1 >= z2 {
            return Err(invalid("anchors.rows[0].depth", DEPTHS));
        }
        if z2 >= wall.height {
            return Err(invalid("anchors.rows[1].depth", DEPTHS));
        }

        // Inclinación, en el documento y en la grilla.
        angle_range("anchors.inclination", anchors.inclination)?;
        if let Some(optimization) = &self.optimization {
            angle_range(
                "optimization.inclination.from",
                optimization.inclination.from,
            )?;
            angle_range("optimization.inclination.to", optimization.inclination.to)?;
        }

        // Torón y barra.
        match (anchors.tendon.kind, anchors.tendon.strand_smts) {
            (TendonKind::Strand, None) => {
                return Err(invalid(
                    "anchors.tendon.strand_smts",
                    "es obligatorio con type \"strand\"",
                ));
            }
            (TendonKind::Bar, Some(_)) => {
                return Err(invalid(
                    "anchors.tendon.strand_smts",
                    "no corresponde con type \"bar\"",
                ));
            }
            _ => {}
        }

        // Tabla 6 de FHWA.
        if let Transfer::Table(table) = &bond.ultimate_transfer {
            if table6_row(&table.soil, &table.density).is_none() {
                return Err(invalid(
                    "anchors.bond.ultimate_transfer",
                    format!(
                        "combinación no válida de la tabla 6 de FHWA: soil \"{}\" con density \"{}\"",
                        table.soil, table.density
                    ),
                ));
            }
        }

        // Bulbo, carga de rotura, holgura y catálogo.
        if bond.max_length < bond.min_length {
            return Err(invalid(
                "anchors.bond.max_length",
                "debe ser mayor o igual que min_length",
            ));
        }
        if pile.allowable_ratio <= 0.0 || pile.allowable_ratio > 1.0 {
            return Err(invalid(
                "pile.allowable_ratio",
                "debe ser mayor que 0 y como máximo 1",
            ));
        }
        if wall.shaft_diameter - 2.0 * pile.radial_clearance <= 0.0 {
            return Err(invalid(
                "pile.radial_clearance",
                "la holgura deja sin espacio útil la perforación (b − 2·holgura ≤ 0)",
            ));
        }
        if let Some(Catalog::Custom(profiles)) = &pile.catalog {
            if profiles.is_empty() {
                return Err(invalid(
                    "pile.catalog",
                    "el catálogo debe tener al menos un perfil",
                ));
            }
            for (i, profile) in profiles.iter().enumerate() {
                if profiles[..i].iter().any(|earlier| earlier.id == profile.id) {
                    return Err(invalid(
                        "pile.catalog",
                        format!("id repetido: \"{}\"", profile.id),
                    ));
                }
            }
        }

        // Empotramiento de Broms: el pasivo reducido debe superar al activo.
        let phi2 = ground.below_subgrade.friction_angle;
        let fs = pile.embedment.factor_of_safety;
        if 3.0 * rankine_kp(phi2) / fs - rankine_ka(phi2) <= 0.0 {
            return Err(invalid("pile.embedment.factor_of_safety", BROMS));
        }

        // Grillas: cada eje con su límite (§2.5) y el producto de los dos (MB-E5).
        if let Some(optimization) = &self.optimization {
            let spacing = grid_rule("optimization.spacing", &optimization.spacing)?;
            let inclination = grid_rule("optimization.inclination", &optimization.inclination)?;
            if spacing.len() * inclination.len() > MAX_ALTERNATIVES {
                return Err(invalid(
                    "optimization",
                    "la grilla tiene más de 10000 alternativas",
                ));
            }
        }
        Ok(())
    }
}

fn non_blank(path: &str, text: &str) -> Result<(), WallError> {
    if text.trim().is_empty() {
        Err(invalid(path, "no puede estar vacío"))
    } else {
        Ok(())
    }
}

fn positive(path: &str, value: f64) -> Result<(), WallError> {
    if value > 0.0 {
        Ok(())
    } else {
        Err(invalid(path, "debe ser mayor que 0"))
    }
}

/// A whole number in the range of `i64`, written with or without the decimal point (MB-E16 point 6): `8` and `8.0`
/// are the same count; `8.5` is not.
fn whole_count(path: &str, value: f64) -> Result<(), WallError> {
    if value.is_finite() && value.fract() == 0.0 && value.abs() < 9.2e18 {
        Ok(())
    } else {
        Err(invalid(
            path,
            "debe ser un número entero, con parte decimal nula y dentro del rango de 64 bits",
        ))
    }
}

fn non_negative(path: &str, value: f64) -> Result<(), WallError> {
    if value >= 0.0 {
        Ok(())
    } else {
        Err(invalid(path, "debe ser mayor o igual que 0"))
    }
}

fn friction_angle(path: &str, degrees: f64) -> Result<(), WallError> {
    if degrees > 0.0 && degrees < 50.0 {
        Ok(())
    } else {
        Err(invalid(
            path,
            "debe estar entre 0 y 50 grados, sin incluirlos",
        ))
    }
}

fn no_cohesion(path: &str, cohesion: f64) -> Result<(), WallError> {
    if cohesion == 0.0 {
        Ok(())
    } else {
        Err(invalid(
            path,
            "solo se admite 0 en la versión 0.1 (arena sin cohesión)",
        ))
    }
}

fn angle_range(path: &str, degrees: f64) -> Result<(), WallError> {
    if (0.0..=45.0).contains(&degrees) {
        Ok(())
    } else {
        Err(invalid(path, "debe estar entre 0 y 45 grados"))
    }
}

/// The grid rules of §2.5 and §5, with the messages of `num::grid`; returns the values of the grid.
fn grid_rule(path: &str, grid: &Grid) -> Result<Vec<f64>, WallError> {
    num::grid(grid.from, grid.to, grid.step).map_err(|message| invalid(path, message))
}

/// Table 6 by the names of the document; `None` for any other combination.
fn table6_row(soil: &str, density: &str) -> Option<Table6Row> {
    catalog::table6(
        Table6Soil::from_name(soil)?,
        Table6Density::from_name(density)?,
    )
}

/// Root keys of a soldier pile (step 7). `deny_unknown_fields` reports an unknown root key with an empty path.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
#[allow(dead_code)]
struct RootKeys {
    format: IgnoredAny,
    version: IgnoredAny,
    units: IgnoredAny,
    meta: IgnoredAny,
    wall: IgnoredAny,
    ground: IgnoredAny,
    anchors: IgnoredAny,
    pile: IgnoredAny,
    #[serde(default)]
    optimization: Option<IgnoredAny>,
}

/// Root keys of `cantilever_retaining` (P2.5).
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
#[allow(dead_code)]
struct RootRetaining {
    format: IgnoredAny,
    version: IgnoredAny,
    units: IgnoredAny,
    meta: IgnoredAny,
    wall: IgnoredAny,
    ground: IgnoredAny,
    interface: IgnoredAny,
    stability: IgnoredAny,
    #[serde(default)]
    seismic: Option<IgnoredAny>,
}

/// Root keys of `earth_thrust` (P2.5).
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
#[allow(dead_code)]
struct RootEarth {
    format: IgnoredAny,
    version: IgnoredAny,
    units: IgnoredAny,
    meta: IgnoredAny,
    wall: IgnoredAny,
    ground: IgnoredAny,
    interface: IgnoredAny,
    seismic: IgnoredAny,
}

/// Root keys of `cantilever_sheet_pile` (P2.5).
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
#[allow(dead_code)]
struct RootSheet {
    format: IgnoredAny,
    version: IgnoredAny,
    units: IgnoredAny,
    meta: IgnoredAny,
    wall: IgnoredAny,
    ground: IgnoredAny,
    design: IgnoredAny,
}

/// Root keys of `anchored_wall` (contract MB3 §2 and MB3-E6 D-1). `optimization` is a known key that the rules reject
/// (§2.1); `basal` is a known key of this type only (the other types keep it as an unknown root key).
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
#[allow(dead_code)]
struct RootAnchored {
    format: IgnoredAny,
    version: IgnoredAny,
    units: IgnoredAny,
    meta: IgnoredAny,
    wall: IgnoredAny,
    ground: IgnoredAny,
    anchors: IgnoredAny,
    #[serde(default)]
    structure: Option<IgnoredAny>,
    #[serde(default)]
    optimization: Option<IgnoredAny>,
    #[serde(default)]
    basal: Option<IgnoredAny>,
}

/// The error of a `wall` that is not an object (MB3-E17 E17-1): the one that version 0.1 gives, by the same path (the
/// reading of its `wall` section), so the text is the engine's own. Out of line and on a type that already exists, to
/// add almost nothing to the module.
#[cold]
#[inline(never)]
fn wall_not_object(obj: &Map<String, Value>) -> WallError {
    match section::<Wall>(obj, "wall") {
        Err(error) => error,
        Ok(_) => invalid("wall", "debe ser un objeto"),
    }
}

/// The wall type of the document. A `wall` that is present and is not an object is an error of the section (MB3-E17
/// E17-1: the same path and text in every version); an absent one and a `wall` without `type` are read as the soldier
/// pile, whose schema reports the missing field; a type that is not one of the five is an error of step 6.
fn wall_kind(obj: &Map<String, Value>) -> Result<WallType, WallError> {
    if obj.get("wall").is_some_and(|wall| !wall.is_object()) {
        return Err(wall_not_object(obj));
    }
    let Some(value) = obj
        .get("wall")
        .and_then(Value::as_object)
        .and_then(|wall| wall.get("type"))
    else {
        return Ok(WallType::SoldierPileLagging);
    };
    serde_json::from_value::<WallType>(value.clone()).map_err(|_| {
        invalid(
            "wall.type",
            format!("tipo de muro no admitido: \"{}\"", shown(value)),
        )
    })
}

/// Reads a document in the order of §5: JSON, root object, identifying fields, schema by section, then the rules.
pub(crate) fn read(input: &str) -> Result<Document, WallError> {
    let root: Value = serde_json::from_str(input).map_err(|e| WallError::Json(e.to_string()))?;
    let Some(obj) = root.as_object() else {
        return Err(invalid("", "el documento debe ser un objeto JSON"));
    };

    // Steps 3 to 6. A value that is absent is left to the schema, which reports it as a missing field.
    if obj
        .get("format")
        .is_some_and(|v| v.as_str() != Some(FORMAT))
    {
        return Err(invalid("format", format!("se esperaba \"{FORMAT}\"")));
    }
    if let Some(v) = obj.get("version").filter(|v| {
        !SUPPORTED_VERSIONS
            .iter()
            .any(|known| v.as_str() == Some(known))
    }) {
        return Err(invalid(
            "version",
            format!(
                "versión no admitida: \"{}\"; este motor lee la 0.1, la 0.2 y la 0.3",
                shown(v)
            ),
        ));
    }
    if obj.get("units").is_some_and(|v| v.as_str() != Some(UNITS)) {
        return Err(invalid("units", "solo se admite \"SI\""));
    }
    let kind = wall_kind(obj)?;
    // D9 and D-MB3-12: the types of version 0.2 do not exist in 0.1, and `anchored_wall` exists only in 0.3.
    let version_text = obj.get("version").and_then(Value::as_str);
    let needed = match kind {
        WallType::SoldierPileLagging => None,
        WallType::AnchoredWall if matches!(version_text, Some("0.1" | "0.2")) => Some("0.3"),
        WallType::AnchoredWall => None,
        _ if version_text == Some("0.1") => Some("0.2"),
        _ => None,
    };
    if let Some(needed) = needed {
        return Err(invalid(
            "version",
            format!("el tipo \"{}\" pide \"version\": \"{needed}\"", kind.name()),
        ));
    }

    // Step 7: root keys (the set depends on the type), then each section on its own, so that the path is the
    // section.
    let root_check = match kind {
        WallType::SoldierPileLagging => RootKeys::deserialize(&root).map(drop),
        WallType::CantileverRetaining => RootRetaining::deserialize(&root).map(drop),
        WallType::EarthThrust => RootEarth::deserialize(&root).map(drop),
        WallType::CantileverSheetPile => RootSheet::deserialize(&root).map(drop),
        WallType::AnchoredWall => RootAnchored::deserialize(&root).map(drop),
    };
    root_check.map_err(|e| schema_error("", &e))?;
    let version = obj
        .get("version")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();

    // Step 8.
    match kind {
        WallType::SoldierPileLagging => {
            let doc = SoldierPileDocument {
                format: FORMAT.to_string(),
                version,
                units: UNITS.to_string(),
                meta: section(obj, "meta")?,
                wall: section(obj, "wall")?,
                ground: section(obj, "ground")?,
                anchors: section(obj, "anchors")?,
                pile: section(obj, "pile")?,
                optimization: if obj.contains_key("optimization") {
                    Some(section(obj, "optimization")?)
                } else {
                    None
                },
            };
            doc.validate()?;
            Ok(Document::SoldierPile(doc))
        }
        WallType::CantileverRetaining => {
            let doc = RetainingDocument {
                format: FORMAT.to_string(),
                version,
                units: UNITS.to_string(),
                meta: section(obj, "meta")?,
                wall: section(obj, "wall")?,
                ground: section(obj, "ground")?,
                interface: section(obj, "interface")?,
                stability: section(obj, "stability")?,
                seismic: optional_section(obj, "seismic")?,
            };
            doc.validate()?;
            Ok(Document::CantileverRetaining(doc))
        }
        WallType::EarthThrust => {
            let doc = EarthThrustDocument {
                format: FORMAT.to_string(),
                version,
                units: UNITS.to_string(),
                meta: section(obj, "meta")?,
                wall: section(obj, "wall")?,
                ground: section(obj, "ground")?,
                interface: section(obj, "interface")?,
                seismic: section(obj, "seismic")?,
            };
            doc.validate()?;
            Ok(Document::EarthThrust(doc))
        }
        WallType::CantileverSheetPile => {
            let doc = SheetPileDocument {
                format: FORMAT.to_string(),
                version,
                units: UNITS.to_string(),
                meta: section(obj, "meta")?,
                wall: section(obj, "wall")?,
                ground: section(obj, "ground")?,
                design: section(obj, "design")?,
            };
            doc.validate()?;
            Ok(Document::CantileverSheetPile(doc))
        }
        WallType::AnchoredWall => {
            // MB3-E7: a bare number (or any value that is not an object) in `wall.embedment` has its own message.
            if obj
                .get("wall")
                .and_then(Value::as_object)
                .and_then(|wall| wall.get("embedment"))
                .is_some_and(|embedment| !embedment.is_object())
            {
                return Err(invalid("wall.embedment", "debe ser un objeto"));
            }
            let mut doc = AnchoredDocument {
                format: FORMAT.to_string(),
                version,
                units: UNITS.to_string(),
                meta: section(obj, "meta")?,
                wall: section(obj, "wall")?,
                ground: section(obj, "ground")?,
                anchors: section(obj, "anchors")?,
                structure: optional_section(obj, "structure")?,
                basal: None,
            };
            // MB3-E6 D-1: the rules of A come first (the prototype normalizes A before `basal`), then `basal`, then
            // the undrained strength of the strata.
            doc.validate_a()?;
            if let Some(raw) = obj.get("basal") {
                doc.basal = Some(Basal::from_value(raw)?);
            }
            doc.validate_basal_part()?;
            // §2.1: the sweep does not exist in 0.3; it is a known key, so it is a rule (the last of §4), not a schema error.
            if obj.contains_key("optimization") {
                return Err(invalid("optimization", "la 0.3 no tiene barrido"));
            }
            Ok(Document::AnchoredWall(doc))
        }
    }
}

/// An optional section: absent is `None`; present must be an object.
fn optional_section<T: DeserializeOwned>(
    obj: &Map<String, Value>,
    key: &str,
) -> Result<Option<T>, WallError> {
    if obj.contains_key(key) {
        section(obj, key).map(Some)
    } else {
        Ok(None)
    }
}

/// Deserializes one section of the root object, accepting only an object.
fn section<T: DeserializeOwned>(obj: &Map<String, Value>, key: &str) -> Result<T, WallError> {
    let value = obj.get(key).cloned().unwrap_or(Value::Null);
    serde_json::from_value::<ObjOnly<T>>(value)
        .map(|section| section.0)
        .map_err(|e| schema_error(key, &e))
}

/// A number with three decimals and the decimal comma (`0,660`), as the messages of the sheet pile (MB-E16 point 3).
fn decimal3(value: f64) -> String {
    format!("{value:.3}").replace('.', ",")
}

/// `invalid` with a fixed text, out of line: the rules of `basal` and `wall.embedment` have many of them, and an error
/// is the rare path.
#[cold]
#[inline(never)]
fn fail(path: &str, message: &str) -> WallError {
    invalid(path, message)
}

fn invalid(path: &str, message: impl Into<String>) -> WallError {
    WallError::InvalidDocument {
        path: path.to_string(),
        message: message.into(),
    }
}

fn schema_error(path: &str, error: &serde_json::Error) -> WallError {
    invalid(
        path,
        format!("el documento no coincide con el esquema: {error}"),
    )
}

/// The value as it goes into a message: a text without quotes, or its JSON form.
fn shown(value: &Value) -> String {
    value
        .as_str()
        .map_or_else(|| value.to_string(), str::to_string)
}

/// Deserializes `T` only from a JSON object: serde would also take an array as the fields in order.
/// Copied from `ogs-core` (`only_object`).
fn only_object<'de, D, T>(deserializer: D, expecting: &'static str) -> Result<T, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    struct OnlyMap<T>(&'static str, std::marker::PhantomData<T>);
    impl<'de, T: Deserialize<'de>> serde::de::Visitor<'de> for OnlyMap<T> {
        type Value = T;
        fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
            f.write_str(self.0)
        }
        fn visit_map<A: serde::de::MapAccess<'de>>(self, map: A) -> Result<T, A::Error> {
            T::deserialize(serde::de::value::MapAccessDeserializer::new(map))
        }
    }
    deserializer.deserialize_map(OnlyMap(expecting, std::marker::PhantomData))
}

/// `only_object` for a required field.
fn object<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    only_object(deserializer, "un objeto JSON")
}

/// `only_object` for an optional field that is absent (`default`) or an object.
fn object_opt<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    object(deserializer).map(Some)
}

/// `only_object` for each item of an array.
fn object_list<'de, D, T>(deserializer: D) -> Result<Vec<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    Vec::<ObjOnly<T>>::deserialize(deserializer)
        .map(|items| items.into_iter().map(|item| item.0).collect())
}

/// `T` read as an object only, for the nested positions of the untagged and manual impls.
struct ObjOnly<T>(T);

impl<'de, T: Deserialize<'de>> Deserialize<'de> for ObjOnly<T> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        object::<D, T>(deserializer).map(ObjOnly)
    }
}

// --- Format 0.2 (contract P2.5) ---------------------------------------------------------------------------------------

/// Unit weight of water when the document does not give it, kN/m³ (P2.5).
pub const GAMMA_W_DEFAULT: f64 = 9.81;

/// P2.5: the message of the key that is not under the slab.
const KEY_UNDER_SLAB: &str = "la llave debe quedar bajo la losa (offset + width ≤ B)";
/// P2.5: the message of the theories of the stability.
const THEORIES: &str = "indique una o dos teorías distintas";
/// P2.5: the message of the methods of the seismic block (the same form as the theories).
const METHODS: &str = "indique uno o dos métodos distintos";
/// P2.5: the message of a soil whose cohesion is not zero (sand without cohesion, D13 and P2.5).
const NO_COHESION: &str = "solo se admite 0 en el relleno (arena sin cohesión)";

/// `cantilever_retaining` (format 0.2): a cantilever retaining wall, checked against sliding and overturning (P2.3
/// and P2.5).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RetainingDocument {
    pub format: String,
    pub version: String,
    pub units: String,
    pub meta: Meta,
    pub wall: RetainingWall,
    pub ground: RetainingGround,
    pub interface: RetainingInterface,
    pub stability: Stability,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seismic: Option<Seismic>,
}

/// Geometry and concrete of a cantilever wall (`wall`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RetainingWall {
    #[serde(rename = "type")]
    pub kind: WallType,
    /// `γ_c` of the concrete, kN/m³.
    pub unit_weight: f64,
    #[serde(deserialize_with = "object")]
    pub stem: Stem,
    #[serde(deserialize_with = "object")]
    pub base: Base,
    #[serde(
        default,
        deserialize_with = "object_opt",
        skip_serializing_if = "Option::is_none"
    )]
    pub key: Option<Key>,
}

/// The stem: height and thickness, m.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Stem {
    pub height: f64,
    pub thickness: f64,
}

/// The base slab: thickness, toe and heel, m.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Base {
    pub thickness: f64,
    pub toe: f64,
    pub heel: f64,
}

/// The key under the slab: depth, width and offset from the toe, m.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Key {
    pub depth: f64,
    pub width: f64,
    pub offset: f64,
}

/// Soils and surcharge of a cantilever wall (`ground`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RetainingGround {
    /// Backfill behind the wall (layer 1).
    #[serde(deserialize_with = "object")]
    pub backfill: Soil,
    /// Foundation under the base (layer 2).
    #[serde(deserialize_with = "object")]
    pub foundation: Soil,
    /// Cover in front of the wall, m.
    pub front_cover: f64,
    /// Uniform surcharge, kPa. Absent means 0.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub surcharge: Option<f64>,
    /// Groundwater. Only `"none"` in version 0.2 for this type.
    pub water: String,
}

impl RetainingGround {
    /// Uniform surcharge `q`, kPa; 0 when the document omits it.
    pub fn surcharge(&self) -> f64 {
        self.surcharge.unwrap_or(0.0)
    }
}

/// Friction of the interfaces (`interface`): each pair is a ratio or an angle, exactly one of them (D15).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RetainingInterface {
    /// `δ_a = r_w·φ′₁`, ratio in `[0, 1]`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wall_friction_ratio: Option<f64>,
    /// `δ_a`, degrees in `[0, φ′₁]`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wall_friction: Option<f64>,
    /// `δ_b = r_b·φ′₂`, ratio in `[0, 1]`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_friction_ratio: Option<f64>,
    /// `δ_b`, degrees in `[0, φ′₂]`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_friction: Option<f64>,
    /// `c_a`, kPa. Absent means 0.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_adhesion: Option<f64>,
}

/// The stability block (`stability`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Stability {
    /// The theories asked for: one or two different ones.
    pub theories: Vec<Theory>,
    /// The passive resistance. Absent means its defaults.
    #[serde(
        default,
        deserialize_with = "object_opt",
        skip_serializing_if = "Option::is_none"
    )]
    pub passive: Option<Passive>,
}

/// Theories of earth pressure of the stability.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Theory {
    Rankine,
    Coulomb,
}

/// The passive resistance (`stability.passive`); every key has a default.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Passive {
    /// Depth of the passive wedge `D_p`. Default `"to_key_bottom"`.
    #[serde(default)]
    pub depth: PassiveDepth,
    /// `ρ`, reduction of the passive thrust. Default 1.
    #[serde(default = "default_reduction")]
    pub reduction: f64,
    /// Coulomb with cohesion: the case that the report marks as the default. Default `"corresponding_states"`.
    #[serde(default)]
    pub coulomb_cohesion: CoulombCohesion,
}

fn default_reduction() -> f64 {
    1.0
}

/// The depth of the passive wedge: a named rule or a number of meters.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(untagged)]
pub enum PassiveDepth {
    /// `"to_key_bottom"` or `"to_base_bottom"`.
    Rule(DepthRule),
    /// Meters.
    Meters(f64),
}

impl Default for PassiveDepth {
    fn default() -> Self {
        PassiveDepth::Rule(DepthRule::ToKeyBottom)
    }
}

impl<'de> Deserialize<'de> for PassiveDepth {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = Value::deserialize(deserializer)?;
        if value.is_string() {
            serde_json::from_value::<DepthRule>(value)
                .map(PassiveDepth::Rule)
                .map_err(D::Error::custom)
        } else {
            serde_json::from_value::<f64>(value)
                .map(PassiveDepth::Meters)
                .map_err(|_| {
                    D::Error::custom("expected \"to_key_bottom\", \"to_base_bottom\" or a number")
                })
        }
    }
}

/// Named depths of the passive wedge (P2.5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DepthRule {
    /// `front_cover + key.depth` (`front_cover` without key).
    ToKeyBottom,
    /// `front_cover`.
    ToBaseBottom,
}

/// Which Coulomb case marks the default of the report (D10).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CoulombCohesion {
    #[default]
    CorrespondingStates,
    WedgeWithoutAdhesion,
}

/// The seismic block of the 0.2 types (P2.5): `kh` as a grid or a list, `kv` and the methods of the document.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Seismic {
    pub kh: KhSpec,
    /// `k_v` in (−1, 1). Absent means 0.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kv: Option<f64>,
    /// The methods of the document: one or two different ones.
    pub methods: Vec<SeismicName>,
}

impl Seismic {
    /// `k_v`; 0 when the document omits it.
    pub fn kv_value(&self) -> f64 {
        self.kv.unwrap_or(0.0)
    }

    /// The values of `k_h`, in the order of the document (a grid is expanded by §2.5).
    pub fn kh_values(&self) -> Result<Vec<f64>, WallError> {
        match &self.kh {
            KhSpec::Grid(grid) => num::grid(grid.from, grid.to, grid.step)
                .map_err(|message| invalid("seismic.kh", message)),
            KhSpec::List(list) => Ok(list.clone()),
        }
    }
}

/// `k_h` of the sweep: a grid `{ from, to, step }` (§2.5) or a non-empty list of numbers.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum KhSpec {
    Grid(Grid),
    List(Vec<f64>),
}

impl<'de> Deserialize<'de> for KhSpec {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        match Value::deserialize(deserializer)? {
            Value::Array(items) => items
                .into_iter()
                .map(|item| serde_json::from_value::<f64>(item).map_err(D::Error::custom))
                .collect::<Result<Vec<f64>, _>>()
                .map(KhSpec::List),
            value @ Value::Object(_) => serde_json::from_value::<ObjOnly<Grid>>(value)
                .map(|grid| KhSpec::Grid(grid.0))
                .map_err(D::Error::custom),
            _ => Err(D::Error::custom(
                "expected a list of numbers or a grid { from, to, step }",
            )),
        }
    }
}

/// The methods of the seismic block (P2.5 and P2.6).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SeismicName {
    MononobeOkabe,
    SeedWhitman,
}

/// `earth_thrust` (format 0.2): the seismic thrust of a backfill against a vertical wall (P2.5).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct EarthThrustDocument {
    pub format: String,
    pub version: String,
    pub units: String,
    pub meta: Meta,
    pub wall: EarthWall,
    pub ground: EarthGround,
    pub interface: EarthInterface,
    pub seismic: Seismic,
}

/// The wall of `earth_thrust`: its height, m.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EarthWall {
    #[serde(rename = "type")]
    pub kind: WallType,
    pub height: f64,
}

/// The ground of `earth_thrust`: the backfill and the water (only `"none"`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EarthGround {
    #[serde(deserialize_with = "object")]
    pub backfill: Soil,
    pub water: String,
}

/// The interface of `earth_thrust`: the wall friction in degrees, in `[0, φ′₁]`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EarthInterface {
    pub wall_friction: f64,
}

/// `cantilever_sheet_pile` (format 0.2): a cantilever sheet pile in sand, Rankine (P2.4 and P2.5).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SheetPileDocument {
    pub format: String,
    pub version: String,
    pub units: String,
    pub meta: Meta,
    pub wall: SheetWall,
    pub ground: SheetGround,
    pub design: SheetDesign,
}

/// The wall of `cantilever_sheet_pile`: the retained height, m.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SheetWall {
    #[serde(rename = "type")]
    pub kind: WallType,
    pub retained_height: f64,
}

/// The ground of `cantilever_sheet_pile`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SheetGround {
    #[serde(deserialize_with = "object")]
    pub soil: SheetSoil,
    pub water: SheetWater,
}

/// The retained soil of the sheet pile.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SheetSoil {
    /// `γ`, kN/m³.
    pub unit_weight: f64,
    /// `γ_sat`, kN/m³: required with water, not used without it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit_weight_sat: Option<f64>,
    /// `φ′`, degrees.
    pub friction_angle: f64,
    /// Cohesion, kPa (0).
    pub cohesion: f64,
}

/// Groundwater of the sheet pile: `"none"` or the depth of the level and the unit weight of water.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum SheetWater {
    /// `"none"`.
    NoWater,
    /// An object with the depth of the level.
    Level(WaterLevel),
}

impl<'de> Deserialize<'de> for SheetWater {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        match Value::deserialize(deserializer)? {
            Value::String(text) if text == "none" => Ok(SheetWater::NoWater),
            value @ Value::Object(_) => serde_json::from_value::<ObjOnly<WaterLevel>>(value)
                .map(|level| SheetWater::Level(level.0))
                .map_err(D::Error::custom),
            _ => Err(D::Error::custom(
                "expected \"none\" or an object with depth and unit_weight",
            )),
        }
    }
}

/// The water level of the sheet pile: its depth below the crest, m, and `γ_w`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WaterLevel {
    pub depth: f64,
    /// `γ_w`, kN/m³. Absent means 9,81.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit_weight: Option<f64>,
}

impl WaterLevel {
    /// `γ_w`, kN/m³: the document's, or 9,81.
    pub fn unit_weight_value(&self) -> f64 {
        self.unit_weight.unwrap_or(GAMMA_W_DEFAULT)
    }
}

/// The design of the sheet pile (`design`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SheetDesign {
    pub theory: SheetTheory,
    /// `FS_p`, factor of safety of the passive thrust (`≥ 1`). Absent means 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub passive_factor_of_safety: Option<f64>,
    /// Increment of the embedment, fraction (`≥ 0`). Absent means 0.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub embedment_increase: Option<f64>,
}

/// The only theory of the sheet pile in version 0.2.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SheetTheory {
    Rankine,
}

// --- Rules of P2.5 ------------------------------------------------------------------------------------------------------

/// MB-E16 point 2: the domain of Coulomb's passive thrust (MV-4a and MV-4b) for a horizontal foundation and a vertical
/// wall (`β = θ = 0`). Outside it the coefficient has a pole and the wedge has no search interval: `sin(φ′₂ + δ_b)·sin φ′₂
/// < cos δ_b`, which is `φ′₂ + δ_b < 90°`, and the interval `(1e-6, π/2 − φ′₂ − δ_b − 1e-6)` is not empty. The error
/// names the friction that feeds the passive thrust (`base_friction_ratio` or `base_friction`).
fn coulomb_passive_domain(interface: &RetainingInterface, phi2: f64) -> Result<(), WallError> {
    let (delta, path) = match interface.base_friction_ratio {
        Some(ratio) => (ratio * phi2, "interface.base_friction_ratio"),
        None => (
            interface.base_friction.unwrap_or(0.0),
            "interface.base_friction",
        ),
    };
    let (f, d) = (phi2.to_radians(), delta.to_radians());
    // The equality is a pole: the tolerance only absorbs the rounding of `sin` and `cos` at the boundary.
    let pole = (f + d).sin() * f.sin() >= d.cos() - 1e-12;
    let empty_interval = std::f64::consts::FRAC_PI_2 - f - d - 1e-6 <= 1e-6;
    if pole || empty_interval {
        return Err(invalid(
            path,
            format!(
                "el pasivo de Coulomb no tiene solución finita con φ′₂ = {} ° y δ = {} °: el dominio exige sin(φ′₂ + δ)·sin φ′₂ < cos δ y φ′₂ + δ < 90 °; reduzca δ",
                es(phi2),
                es(delta)
            ),
        ));
    }
    Ok(())
}

/// A friction ratio in `[0, 1]` (P2.5).
fn ratio_range(path: &str, ratio: f64) -> Result<(), WallError> {
    if (0.0..=1.0).contains(&ratio) {
        Ok(())
    } else {
        Err(invalid(path, "debe estar entre 0 y 1"))
    }
}

/// A friction angle in `[0, φ′]` of the soil next to the interface (P2.5).
fn angle_within(path: &str, degrees: f64, phi_deg: f64) -> Result<(), WallError> {
    if (0.0..=phi_deg).contains(&degrees) {
        Ok(())
    } else {
        Err(invalid(
            path,
            format!("debe estar entre 0 y {} grados", es(phi_deg)),
        ))
    }
}

/// One pair of an interface: exactly one of the ratio and the angle (P2.5, D15).
fn friction_pair(
    ratio_name: &str,
    angle_name: &str,
    ratio: Option<f64>,
    angle: Option<f64>,
    phi_deg: f64,
) -> Result<(), WallError> {
    match (ratio, angle) {
        (Some(r), None) => ratio_range(&format!("interface.{ratio_name}"), r),
        (None, Some(a)) => angle_within(&format!("interface.{angle_name}"), a, phi_deg),
        _ => Err(invalid(
            "interface",
            format!("indique exactamente uno de {ratio_name} y {angle_name}"),
        )),
    }
}

/// The backfill (`ground.backfill`, `ground.soil`): γ > 0, 0 < φ′ < 50 and cohesion 0 (P2.5).
fn backfill_rules(path: &str, soil: &Soil) -> Result<(), WallError> {
    positive(&format!("{path}.unit_weight"), soil.unit_weight)?;
    friction_angle(&format!("{path}.friction_angle"), soil.friction_angle)?;
    if soil.cohesion != 0.0 {
        return Err(invalid(&format!("{path}.cohesion"), NO_COHESION));
    }
    Ok(())
}

/// The foundation (`ground.foundation`): γ > 0, 0 < φ′ < 50 and cohesion ≥ 0 (P2.5).
fn foundation_rules(path: &str, soil: &Soil) -> Result<(), WallError> {
    positive(&format!("{path}.unit_weight"), soil.unit_weight)?;
    friction_angle(&format!("{path}.friction_angle"), soil.friction_angle)?;
    non_negative(&format!("{path}.cohesion"), soil.cohesion)
}

/// `ground.water` of the types that admit only `"none"` (P2.5).
fn water_none(path: &str, water: &str) -> Result<(), WallError> {
    if water == "none" {
        Ok(())
    } else {
        Err(invalid(path, "solo se admite \"none\""))
    }
}

/// The seismic block (P2.5): `k_h` (grid or list, ≥ 0), `k_v` in (−1, 1) and one or two methods.
fn seismic_rules(seismic: &Seismic) -> Result<(), WallError> {
    match &seismic.kh {
        KhSpec::Grid(grid) => {
            if grid.from < 0.0 {
                return Err(invalid("seismic.kh.from", "debe ser mayor o igual que 0"));
            }
            seismic.kh_values()?;
        }
        KhSpec::List(list) => {
            if list.is_empty() {
                return Err(invalid("seismic.kh", "no puede estar vacío"));
            }
            for (i, kh) in list.iter().enumerate() {
                if kh.is_nan() || *kh < 0.0 {
                    return Err(invalid(
                        &format!("seismic.kh[{i}]"),
                        "debe ser mayor o igual que 0",
                    ));
                }
            }
        }
    }
    if let Some(kv) = seismic.kv {
        if !(kv > -1.0 && kv < 1.0) {
            return Err(invalid(
                "seismic.kv",
                "debe estar entre −1 y 1, sin incluirlos",
            ));
        }
    }
    let methods = &seismic.methods;
    let repeated = methods
        .iter()
        .enumerate()
        .any(|(i, m)| methods[..i].contains(m));
    if methods.is_empty() || repeated {
        return Err(invalid("seismic.methods", METHODS));
    }
    Ok(())
}

impl RetainingDocument {
    /// `D_p` of MV-3, resolved from `stability.passive.depth` (`to_key_bottom` by default): the front cover plus the key
    /// depth, the front cover alone, or the number of meters.
    pub fn passive_depth(&self) -> f64 {
        let depth = self
            .stability
            .passive
            .as_ref()
            .map_or(PassiveDepth::default(), |passive| passive.depth);
        let key_depth = self.wall.key.as_ref().map_or(0.0, |key| key.depth);
        match depth {
            PassiveDepth::Rule(DepthRule::ToKeyBottom) => self.ground.front_cover + key_depth,
            PassiveDepth::Rule(DepthRule::ToBaseBottom) => self.ground.front_cover,
            PassiveDepth::Meters(meters) => meters,
        }
    }

    /// The rules of P2.5 for `cantilever_retaining`, in the order of its table.
    pub fn validate(&self) -> Result<(), WallError> {
        let wall = &self.wall;
        let ground = &self.ground;
        let interface = &self.interface;
        non_blank("meta.id", &self.meta.id)?;
        non_blank("meta.title", &self.meta.title)?;

        positive("wall.unit_weight", wall.unit_weight)?;
        positive("wall.stem.height", wall.stem.height)?;
        positive("wall.stem.thickness", wall.stem.thickness)?;
        positive("wall.base.thickness", wall.base.thickness)?;
        non_negative("wall.base.toe", wall.base.toe)?;
        non_negative("wall.base.heel", wall.base.heel)?;
        let base_width = wall.base.toe + wall.stem.thickness + wall.base.heel;
        if let Some(key) = &wall.key {
            positive("wall.key.depth", key.depth)?;
            positive("wall.key.width", key.width)?;
            non_negative("wall.key.offset", key.offset)?;
            if key.offset + key.width > base_width {
                return Err(invalid("wall.key", KEY_UNDER_SLAB));
            }
        }

        backfill_rules("ground.backfill", &ground.backfill)?;
        foundation_rules("ground.foundation", &ground.foundation)?;
        non_negative("ground.front_cover", ground.front_cover)?;
        if let Some(surcharge) = ground.surcharge {
            non_negative("ground.surcharge", surcharge)?;
        }
        water_none("ground.water", &ground.water)?;

        let phi1 = ground.backfill.friction_angle;
        let phi2 = ground.foundation.friction_angle;
        friction_pair(
            "wall_friction_ratio",
            "wall_friction",
            interface.wall_friction_ratio,
            interface.wall_friction,
            phi1,
        )?;
        friction_pair(
            "base_friction_ratio",
            "base_friction",
            interface.base_friction_ratio,
            interface.base_friction,
            phi2,
        )?;
        if let Some(adhesion) = interface.base_adhesion {
            non_negative("interface.base_adhesion", adhesion)?;
        }

        let theories = &self.stability.theories;
        let repeated = theories
            .iter()
            .enumerate()
            .any(|(i, t)| theories[..i].contains(t));
        if theories.is_empty() || theories.len() > 2 || repeated {
            return Err(invalid("stability.theories", THEORIES));
        }
        if let Some(passive) = &self.stability.passive {
            if let PassiveDepth::Meters(depth) = passive.depth {
                non_negative("stability.passive.depth", depth)?;
            }
            if !(passive.reduction > 0.0 && passive.reduction <= 1.0) {
                return Err(invalid(
                    "stability.passive.reduction",
                    "debe ser mayor que 0 y como máximo 1",
                ));
            }
        }
        // MB-E16 point 2: Coulomb's passive thrust is defined only inside its domain, when there is a passive wedge.
        if self.stability.theories.contains(&Theory::Coulomb)
            && self.passive_depth() > NO_WEDGE_DEPTH
        {
            coulomb_passive_domain(&self.interface, ground.foundation.friction_angle)?;
        }

        if let Some(seismic) = &self.seismic {
            seismic_rules(seismic)?;
        }
        Ok(())
    }
}

impl EarthThrustDocument {
    /// The rules of P2.5 for `earth_thrust`.
    pub fn validate(&self) -> Result<(), WallError> {
        non_blank("meta.id", &self.meta.id)?;
        non_blank("meta.title", &self.meta.title)?;
        positive("wall.height", self.wall.height)?;
        backfill_rules("ground.backfill", &self.ground.backfill)?;
        water_none("ground.water", &self.ground.water)?;
        angle_within(
            "interface.wall_friction",
            self.interface.wall_friction,
            self.ground.backfill.friction_angle,
        )?;
        seismic_rules(&self.seismic)
    }
}

impl SheetPileDocument {
    /// The rules of P2.5 for `cantilever_sheet_pile`.
    pub fn validate(&self) -> Result<(), WallError> {
        non_blank("meta.id", &self.meta.id)?;
        non_blank("meta.title", &self.meta.title)?;
        let height = self.wall.retained_height;
        positive("wall.retained_height", height)?;

        let soil = &self.ground.soil;
        positive("ground.soil.unit_weight", soil.unit_weight)?;
        if let SheetWater::Level(water) = &self.ground.water {
            positive("ground.water.unit_weight", water.unit_weight_value())?;
            let Some(sat) = soil.unit_weight_sat else {
                return Err(invalid(
                    "ground.soil.unit_weight_sat",
                    "es obligatorio con agua",
                ));
            };
            let gamma_w = water.unit_weight_value();
            if sat <= gamma_w {
                return Err(invalid(
                    "ground.soil.unit_weight_sat",
                    format!("debe ser mayor que γ_w = {} kN/m³", es(gamma_w)),
                ));
            }
            if !(water.depth >= 0.0 && water.depth <= height) {
                return Err(invalid(
                    "ground.water.depth",
                    "debe estar entre 0 y retained_height",
                ));
            }
        }
        friction_angle("ground.soil.friction_angle", soil.friction_angle)?;
        if soil.cohesion != 0.0 {
            return Err(invalid("ground.soil.cohesion", NO_COHESION));
        }

        if let Some(fs) = self.design.passive_factor_of_safety {
            if fs.is_nan() || fs < 1.0 {
                return Err(invalid(
                    "design.passive_factor_of_safety",
                    "debe ser mayor o igual que 1",
                ));
            }
        }
        // MB-E16 point 3: TV-6 needs K_P/FS_p > K_A, or the embedment is not finite (no solution, no result).
        let fs_design = self.design.passive_factor_of_safety.unwrap_or(1.0);
        let kp_design = rankine_kp(soil.friction_angle) / fs_design;
        let ka = rankine_ka(soil.friction_angle);
        if kp_design.is_nan() || kp_design <= ka {
            return Err(invalid(
                "design.passive_factor_of_safety",
                format!(
                    "K_P/FS_p = {} no supera K_A = {}: TV-6 exige K_P/FS_p > K_A; con este factor de seguridad no hay empotramiento finito; reduzca FS_p",
                    decimal3(kp_design),
                    decimal3(ka)
                ),
            ));
        }
        if let Some(increase) = self.design.embedment_increase {
            non_negative("design.embedment_increase", increase)?;
        }
        Ok(())
    }
}

// --- Format 0.3 (contract MB3 §2 and §4) ---------------------------------------------------------------------------------

/// `anchored_wall` (format 0.3): a continuous wall with N rows of anchors, N strata, a water table and a surcharge with
/// the coefficient of the document (contract MB3 §2). Sub-block A reads and validates every field of the table, so that
/// the later sub-blocks do not touch this file.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AnchoredDocument {
    pub format: String,
    pub version: String,
    pub units: String,
    pub meta: Meta,
    pub wall: AnchoredWallSpec,
    pub ground: AnchoredGround,
    pub anchors: AnchoredAnchors,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub structure: Option<Structure>,
    /// The stability of the bottom (MB3-E6 D-1). Absent means no `basal` block in the report.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub basal: Option<Basal>,
}

/// The wall of `anchored_wall` (`wall`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AnchoredWallSpec {
    #[serde(rename = "type")]
    pub kind: WallType,
    pub construction: Construction,
    /// Excavation height `H`, m.
    pub height: f64,
    /// `a`, m: the distance between the reinforced piles. Required with `secant_pile`, forbidden with the others.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub profile_spacing: Option<f64>,
    /// Absent means `{ method: "none" }`.
    #[serde(
        default,
        deserialize_with = "object_opt",
        skip_serializing_if = "Option::is_none"
    )]
    pub embedment: Option<AnchoredEmbedment>,
    /// Shear capacity of the wall in the global slope, kN per metre of wall (MB3-E6 D-1). Accepted and validated; the
    /// engine does not use it (the bridge to the slope does).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shear_capacity: Option<f64>,
}

impl AnchoredWallSpec {
    /// `wall.embedment.method`: the document's, or `"none"`.
    pub fn embedment_method(&self) -> &str {
        self.embedment
            .as_ref()
            .map_or("none", |e| e.method.as_str())
    }

    /// `wall.embedment.depth`, m: the length of the wall under the seal that the user gives (`"given"`); 0 otherwise.
    pub fn embedment_depth(&self) -> f64 {
        self.embedment.as_ref().and_then(|e| e.depth).unwrap_or(0.0)
    }
}

/// Construction of the continuous wall (D-MB3-3). The three are continuous; the soldier pile and lagging wall is the
/// `soldier_pile_lagging` of the 0.1.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Construction {
    SecantPile,
    Diaphragm,
    SheetPile,
}

/// The embedment of the 0.3 (`wall.embedment`): `"none"` (the default) or, from MB3-E7, `"given"` with the length of the
/// wall under the seal. Neither is checked (`embedment_not_checked`). The method is a text so that the rule gives its
/// own message to any other value.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AnchoredEmbedment {
    pub method: String,
    /// `D`, m: the length of the wall under the seal. Required with `"given"` and forbidden with `"none"`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub depth: Option<f64>,
}

/// Ground of `anchored_wall` (`ground`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AnchoredGround {
    #[serde(deserialize_with = "object_list")]
    pub strata: Vec<AnchoredStratum>,
    pub water: AnchoredWater,
    /// Absent means `q = 0`.
    #[serde(
        default,
        deserialize_with = "object_opt",
        skip_serializing_if = "Option::is_none"
    )]
    pub surcharge: Option<AnchoredSurcharge>,
}

/// One stratum. The last one goes down to infinity.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AnchoredStratum {
    /// Absent means `"estrato <i+1>"`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Depth of the top of the stratum, m.
    pub top_depth: f64,
    /// `γ`, kN/m³.
    pub unit_weight: f64,
    /// `γ_sat`, kN/m³: required where the water table crosses the stratum inside the height; unused otherwise.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit_weight_sat: Option<f64>,
    /// `φ′`, degrees.
    pub friction_angle: f64,
    /// Cohesion, kPa. Absent means 0; the 0.3 admits only 0 (D-MB3-8).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cohesion: Option<f64>,
    /// Ultimate bond transfer of the stratum, kN/m (sub-block B).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bond_ultimate_transfer: Option<f64>,
    /// Whether the bulb may take its bond here. Absent means `true` (sub-block B).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bond_allowed: Option<bool>,
    /// Undrained strength `c_u`, kPa (MB3-E6 D-1). Required in the strata that the mechanism of the bottom crosses when
    /// the document has `basal`; `> 0` always.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub undrained_strength: Option<f64>,
}

impl AnchoredStratum {
    /// Whether the bulb may take its bond in this stratum; `true` by default.
    pub fn bond_allowed_value(&self) -> bool {
        self.bond_allowed.unwrap_or(true)
    }
}

/// Groundwater of `anchored_wall`: `"none"` or the levels (hydrostatic, without flow; D-MB3-9).
#[derive(Debug, Clone, PartialEq)]
pub enum AnchoredWater {
    /// `"none"`.
    NoWater,
    /// An object with the depth of the water table.
    Level(AnchoredWaterLevel),
}

impl Serialize for AnchoredWater {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            AnchoredWater::NoWater => serializer.serialize_str("none"),
            AnchoredWater::Level(level) => level.serialize(serializer),
        }
    }
}

impl<'de> Deserialize<'de> for AnchoredWater {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        match Value::deserialize(deserializer)? {
            Value::String(text) if text == "none" => Ok(AnchoredWater::NoWater),
            value @ Value::Object(_) => {
                serde_json::from_value::<ObjOnly<AnchoredWaterLevel>>(value)
                    .map(|level| AnchoredWater::Level(level.0))
                    .map_err(D::Error::custom)
            }
            _ => Err(D::Error::custom(
                "expected \"none\" or an object with table_depth",
            )),
        }
    }
}

/// The levels of the water (`ground.water`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AnchoredWaterLevel {
    /// `z_w`, m.
    pub table_depth: f64,
    /// `z_e`, m. Absent means `H` (the excavation is dewatered).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub excavation_depth: Option<f64>,
    /// `γ_w`, kN/m³. Absent means 9,81.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit_weight: Option<f64>,
}

impl AnchoredWaterLevel {
    /// `γ_w`, kN/m³: the document's, or 9,81.
    pub fn unit_weight_value(&self) -> f64 {
        self.unit_weight.unwrap_or(GAMMA_W_DEFAULT)
    }
}

/// The surcharge (`ground.surcharge`): a uniform pressure and the coefficient that turns it into a horizontal one
/// (D-MB3-1).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AnchoredSurcharge {
    /// `q`, kPa.
    pub pressure: f64,
    /// Required with `pressure > 0`; there is no default.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub coefficient: Option<SurchargeCoefficient>,
}

/// The coefficient of the surcharge: `"ka"` (Rankine of each stratum), `"k0"` (Jaky of each stratum) or a number.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(untagged)]
pub enum SurchargeCoefficient {
    Rule(SurchargeRule),
    /// A number `≥ 0` that applies over the whole height.
    Number(f64),
}

impl<'de> Deserialize<'de> for SurchargeCoefficient {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = Value::deserialize(deserializer)?;
        if value.is_string() {
            serde_json::from_value::<SurchargeRule>(value)
                .map(SurchargeCoefficient::Rule)
                .map_err(D::Error::custom)
        } else {
            serde_json::from_value::<f64>(value)
                .map(SurchargeCoefficient::Number)
                .map_err(|_| D::Error::custom("expected \"ka\", \"k0\" or a number"))
        }
    }
}

/// The named coefficients of the surcharge.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SurchargeRule {
    #[serde(rename = "ka")]
    Ka,
    #[serde(rename = "k0")]
    K0,
}

/// Anchor rows of `anchored_wall` (`anchors`). The sub-block A reads every field; B and C use them.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AnchoredAnchors {
    #[serde(deserialize_with = "object_list")]
    pub rows: Vec<AnchoredRow>,
    /// `θ`, degrees: the common value of the rows that do not give their own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub inclination: Option<f64>,
    /// `s`, m: the common value of the rows that do not give their own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spacing: Option<f64>,
    #[serde(deserialize_with = "object")]
    pub tendon: Tendon,
    #[serde(deserialize_with = "object")]
    pub bond: AnchoredBond,
    #[serde(
        default,
        deserialize_with = "object_opt",
        skip_serializing_if = "Option::is_none"
    )]
    pub unbonded: Option<Unbonded>,
    /// `c_mín`, m.
    pub min_cover: f64,
    /// `φ′` of the critical plane (D-MB3-7). Absent means `"min"`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plane_phi: Option<PlanePhi>,
}

/// One anchor row of `anchored_wall`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AnchoredRow {
    /// Depth of the head, m.
    pub depth: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub inclination: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spacing: Option<f64>,
    /// Partial bond: merged field by field over `anchors.bond`.
    #[serde(
        default,
        deserialize_with = "object_opt",
        skip_serializing_if = "Option::is_none"
    )]
    pub bond: Option<RowBond>,
    /// Partial free length: merged field by field over `anchors.unbonded`.
    #[serde(
        default,
        deserialize_with = "object_opt",
        skip_serializing_if = "Option::is_none"
    )]
    pub unbonded: Option<Unbonded>,
}

/// The common bond of `anchored_wall` (`anchors.bond`): the fields of the 0.1 plus `by_stratum` and `start`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AnchoredBond {
    /// Required unless `by_stratum` is `true`, and forbidden with it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ultimate_transfer: Option<Transfer>,
    /// Absent means `false`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by_stratum: Option<bool>,
    /// `FS_b`.
    pub factor_of_safety: f64,
    /// `L_b,mín`, m.
    pub min_length: f64,
    /// `L_b,máx`, m.
    pub max_length: f64,
    /// `Δ_b`, m.
    pub length_step: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub justification: Option<String>,
    /// Absent means `"plane"`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start: Option<BondStart>,
}

/// The partial bond of a row (`anchors.rows[].bond`): every field is optional.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RowBond {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ultimate_transfer: Option<Transfer>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by_stratum: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub factor_of_safety: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min_length: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_length: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub length_step: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub justification: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start: Option<BondStart>,
}

/// Where the bond starts: at the critical plane, or at the first stratum that admits bond (`"auto"`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BondStart {
    #[default]
    Plane,
    Auto,
}

/// The bond of one row: the row's fields over the common ones (`rows[].bond` over `anchors.bond`).
#[derive(Debug, Clone, PartialEq)]
pub struct ResolvedBond {
    pub ultimate_transfer: Option<Transfer>,
    pub by_stratum: bool,
    pub factor_of_safety: f64,
    pub min_length: f64,
    pub max_length: f64,
    pub length_step: f64,
    pub justification: Option<String>,
    pub start: BondStart,
}

/// The free length of one row: the row's fields over the common ones, with the defaults of the tendon.
#[derive(Debug, Clone, PartialEq)]
pub struct ResolvedUnbonded {
    pub min_length: f64,
    pub margin: Margin,
}

/// `anchors.plane_phi`: `"min"`, `"toe"` or an angle in degrees.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(untagged)]
pub enum PlanePhi {
    Rule(PlanePhiRule),
    Degrees(f64),
}

impl<'de> Deserialize<'de> for PlanePhi {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = Value::deserialize(deserializer)?;
        if value.is_string() {
            serde_json::from_value::<PlanePhiRule>(value)
                .map(PlanePhi::Rule)
                .map_err(D::Error::custom)
        } else {
            serde_json::from_value::<f64>(value)
                .map(PlanePhi::Degrees)
                .map_err(|_| D::Error::custom("expected \"min\", \"toe\" or an angle"))
        }
    }
}

/// The named choices of `anchors.plane_phi`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlanePhiRule {
    Min,
    Toe,
}

/// The section of the wall (`structure`, sub-block C): the fields of `pile` of the 0.1 that apply to a continuous wall.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Structure {
    /// `f_y`, MPa.
    pub steel_yield: f64,
    /// `r`, allowable fraction of `f_y`.
    pub allowable_ratio: f64,
    /// Catalog of profiles; only with `secant_pile`. Absent means the built-in W shapes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub catalog: Option<Catalog>,
}

/// The stability of the bottom (`basal`, MB3-E6 D-1): the method, the width of the excavation, the stiff stratum and the
/// condition that fixes the minimum FS. The method and the condition are texts so that the rules give their own message
/// to any other value (as `wall.embedment.method`).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Basal {
    /// `"das_chang"`, `"terzaghi"` or `"bjerrum_eide"`.
    pub method: String,
    /// `B`, m.
    pub width: f64,
    /// `L`, m (`≥ B`): only with `das_chang`. Absent means an infinite strip.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub length: Option<f64>,
    /// `Nc` of the chart, `0 < Nc ≤ 12`: required with `terzaghi` and `bjerrum_eide`, forbidden with `das_chang`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nc: Option<f64>,
    /// Depth `z` of the roof of the stiff stratum, m (`> H`): `T = firm_depth − H`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub firm_depth: Option<f64>,
    /// `"permanent"` (minimum FS 2,5) or `"temporary"` (1,5), GEC 4 p. 107.
    pub condition: String,
}

/// The fields of `basal`.
const BASAL_FIELDS: [&str; 6] = ["method", "width", "length", "nc", "firm_depth", "condition"];
/// `Nc` is at most this (`basal.nc`).
pub const BASAL_NC_MAX: f64 = 12.0;

impl Basal {
    /// Reads the block as the prototype does (`normalize_basal`): an object, no unknown fields, the required fields and
    /// their types. The ranges and the combinations of fields are the rules of `check`, which has the height.
    pub(crate) fn from_value(raw: &Value) -> Result<Basal, WallError> {
        let Some(map) = raw.as_object() else {
            return Err(fail("basal", "debe ser un objeto"));
        };
        if let Some(key) = map.keys().find(|k| !BASAL_FIELDS.contains(&k.as_str())) {
            return Err(fail(&format!("basal.{key}"), "campo desconocido"));
        }
        let mut basal = Basal {
            method: String::new(),
            width: 0.0,
            length: None,
            nc: None,
            firm_depth: None,
            condition: String::new(),
        };
        // The fields in the order of the prototype: the required ones must be there and the numbers must be numbers.
        for (key, required) in BASAL_FIELDS
            .iter()
            .zip([true, true, false, false, false, true])
        {
            let Some(v) = map.get(*key).filter(|v| !v.is_null()) else {
                if required {
                    return Err(fail(&format!("basal.{key}"), "es obligatorio"));
                }
                continue;
            };
            if matches!(*key, "method" | "condition") {
                // A value that is not a text cannot be any of the allowed ones: the rule gives its message.
                let text = v.as_str().unwrap_or_default().to_string();
                if *key == "method" {
                    basal.method = text;
                } else {
                    basal.condition = text;
                }
                continue;
            }
            let Some(x) = v.as_f64().filter(|x| v.is_number() && x.is_finite()) else {
                return Err(fail(&format!("basal.{key}"), "debe ser un número finito"));
            };
            match *key {
                "width" => basal.width = x,
                "length" => basal.length = Some(x),
                "nc" => basal.nc = Some(x),
                _ => basal.firm_depth = Some(x),
            }
        }
        Ok(basal)
    }

    /// The rules of the prototype, in its order: method, width, length, nc, firm depth and condition. `h` is `H`.
    pub(crate) fn check(&self, h: f64) -> Result<(), WallError> {
        let method = self.method.as_str();
        if !matches!(method, "das_chang" | "terzaghi" | "bjerrum_eide") {
            return Err(fail(
                "basal.method",
                "debe ser \"das_chang\" o \"terzaghi\" o \"bjerrum_eide\"",
            ));
        }
        if self.width <= 0.0 {
            return Err(fail("basal.width", "debe ser mayor que 0"));
        }
        if let Some(length) = self.length {
            if method != "das_chang" {
                return Err(fail("basal.length", "solo se usa con \"das_chang\""));
            }
            if length <= 0.0 {
                return Err(fail("basal.length", "debe ser mayor que 0"));
            }
            if length < self.width {
                return Err(fail("basal.length", "debe ser ≥ basal.width"));
            }
        }
        match (method, self.nc) {
            ("das_chang", Some(_)) => {
                return Err(fail(
                    "basal.nc",
                    "solo se usa con \"terzaghi\" y \"bjerrum_eide\"",
                ));
            }
            ("das_chang", None) => {}
            ("terzaghi", None) => {
                return Err(fail(
                    "basal.nc",
                    "es obligatorio con \"terzaghi\" (dato del gráfico de Nc)",
                ));
            }
            (_, None) => {
                return Err(fail(
                    "basal.nc",
                    "es obligatorio con \"bjerrum_eide\" (dato del gráfico de Nc)",
                ));
            }
            (_, Some(nc)) if !(nc > 0.0 && nc <= BASAL_NC_MAX) => {
                return Err(fail("basal.nc", "debe ser mayor que 0 y como máximo 12"));
            }
            _ => {}
        }
        if let Some(firm) = self.firm_depth {
            if firm < 0.0 {
                return Err(fail("basal.firm_depth", "debe ser mayor o igual que 0"));
            }
            if firm <= h {
                return Err(fail("basal.firm_depth", "debe ser mayor que wall.height"));
            }
        }
        if !matches!(self.condition.as_str(), "permanent" | "temporary") {
            return Err(fail(
                "basal.condition",
                "debe ser \"permanent\" o \"temporary\"",
            ));
        }
        Ok(())
    }
}

impl AnchoredDocument {
    /// The name of stratum `i`: the document's, or `"estrato <i+1>"`.
    pub fn stratum_name(&self, i: usize) -> String {
        self.ground
            .strata
            .get(i)
            .and_then(|s| s.name.clone())
            .unwrap_or_else(|| format!("estrato {}", i + 1))
    }

    /// `θ` of row `i`, degrees: the row's, or the common one.
    pub fn row_inclination(&self, i: usize) -> Option<f64> {
        self.anchors.rows[i]
            .inclination
            .or(self.anchors.inclination)
    }

    /// The field `θ` of row `i` comes from (MB3-E9 E-8): `anchors.rows[i].inclination` if the row has its own,
    /// `anchors.inclination` if it takes the common one.
    pub fn row_inclination_path(&self, i: usize) -> String {
        if self.anchors.rows[i].inclination.is_some() {
            format!("anchors.rows[{i}].inclination")
        } else {
            "anchors.inclination".to_string()
        }
    }

    /// `s` of row `i`, m: the row's, or the common one.
    pub fn row_spacing(&self, i: usize) -> Option<f64> {
        self.anchors.rows[i].spacing.or(self.anchors.spacing)
    }

    /// The fields of the bond of row `i` that say where `q_u` comes from, merged as in [`Self::row_bond`] but borrowed
    /// (MB3-E12): `ultimate_transfer`, `by_stratum` and `justification`.
    pub fn row_q_u(&self, i: usize) -> (Option<&Transfer>, bool, Option<&str>) {
        let common = &self.anchors.bond;
        let own = self.anchors.rows[i].bond.as_ref();
        (
            own.and_then(|b| b.ultimate_transfer.as_ref())
                .or(common.ultimate_transfer.as_ref()),
            own.and_then(|b| b.by_stratum)
                .or(common.by_stratum)
                .unwrap_or(false),
            own.and_then(|b| b.justification.as_deref())
                .or(common.justification.as_deref()),
        )
    }

    /// The bond of row `i`: its own fields over `anchors.bond`, field by field.
    pub fn row_bond(&self, i: usize) -> ResolvedBond {
        let common = &self.anchors.bond;
        let own = self.anchors.rows[i].bond.as_ref();
        let (ultimate_transfer, by_stratum, justification) = self.row_q_u(i);
        ResolvedBond {
            ultimate_transfer: ultimate_transfer.cloned(),
            by_stratum,
            factor_of_safety: own
                .and_then(|b| b.factor_of_safety)
                .unwrap_or(common.factor_of_safety),
            min_length: own.and_then(|b| b.min_length).unwrap_or(common.min_length),
            max_length: own.and_then(|b| b.max_length).unwrap_or(common.max_length),
            length_step: own
                .and_then(|b| b.length_step)
                .unwrap_or(common.length_step),
            justification: justification.map(str::to_string),
            start: own
                .and_then(|b| b.start)
                .or(common.start)
                .unwrap_or_default(),
        }
    }

    /// The free length of row `i`: its own fields over `anchors.unbonded`, with the defaults of the tendon (4,5 m for
    /// strand, 3,0 m for bar; margin `"auto"`).
    pub fn row_unbonded(&self, i: usize) -> ResolvedUnbonded {
        let own = self.anchors.rows[i].unbonded.as_ref();
        let common = self.anchors.unbonded.as_ref();
        ResolvedUnbonded {
            min_length: own
                .and_then(|u| u.min_length)
                .or_else(|| common.and_then(|u| u.min_length))
                .unwrap_or(match self.anchors.tendon.kind {
                    TendonKind::Strand => 4.5,
                    TendonKind::Bar => 3.0,
                }),
            margin: own
                .and_then(|u| u.margin.clone())
                .or_else(|| common.and_then(|u| u.margin.clone()))
                .unwrap_or(Margin::Auto(AutoWord::Auto)),
        }
    }

    /// The rules of contract MB3 §2 and §4, in the order of its table, and then the ones of MB3-E6: `basal` and the
    /// undrained strength of the strata.
    pub fn validate(&self) -> Result<(), WallError> {
        self.validate_a()?;
        self.validate_basal_part()
    }

    /// The rules of A, B and C (the fields of the 0.3 before MB3-E6), and the fields of the wall of MB3-E7.
    pub(crate) fn validate_a(&self) -> Result<(), WallError> {
        let wall = &self.wall;
        let ground = &self.ground;
        let h = wall.height;

        non_blank("meta.id", &self.meta.id)?;
        non_blank("meta.title", &self.meta.title)?;
        positive("wall.height", h)?;

        // Water first: the saturated weight of the strata is compared with `γ_w`.
        if let AnchoredWater::Level(level) = &ground.water {
            non_negative("ground.water.table_depth", level.table_depth)?;
            positive("ground.water.unit_weight", level.unit_weight_value())?;
            // MB3-E2 (lens R, H-R-05): the depth is a length even when the table is below the seal and it is unused.
            if let Some(ze) = level.excavation_depth {
                non_negative("ground.water.excavation_depth", ze)?;
            }
        }
        self.validate_strata()?;
        if let AnchoredWater::Level(level) = &ground.water {
            if level.table_depth < h {
                if let Some(ze) = level.excavation_depth {
                    if !(ze >= level.table_depth && ze <= h) {
                        return Err(invalid(
                            "ground.water.excavation_depth",
                            "debe estar entre table_depth y height",
                        ));
                    }
                }
            }
        }

        if let Some(surcharge) = &ground.surcharge {
            non_negative("ground.surcharge.pressure", surcharge.pressure)?;
            match surcharge.coefficient {
                None if surcharge.pressure > 0.0 => {
                    return Err(invalid(
                        "ground.surcharge.coefficient",
                        "es obligatorio con pressure > 0: \"ka\", \"k0\" o un número ≥ 0",
                    ));
                }
                Some(SurchargeCoefficient::Number(k)) => {
                    non_negative("ground.surcharge.coefficient", k)?;
                }
                _ => {}
            }
        }

        self.validate_rows()?;
        self.validate_tendon_and_bond()?;

        // Wall: the spacing of the profiles goes with the secant piles; the embedment is not checked (§2.1).
        match (wall.construction, wall.profile_spacing) {
            (Construction::SecantPile, None) => {
                return Err(invalid(
                    "wall.profile_spacing",
                    "es obligatorio con secant_pile",
                ));
            }
            (Construction::SecantPile, Some(a)) => positive("wall.profile_spacing", a)?,
            (_, Some(_)) => {
                return Err(invalid(
                    "wall.profile_spacing",
                    "solo se usa con secant_pile",
                ));
            }
            (_, None) => {}
        }
        self.validate_embedment()?;
        if let Some(capacity) = wall.shear_capacity {
            positive("wall.shear_capacity", capacity)?;
        }

        if let Some(structure) = &self.structure {
            self.validate_structure(structure)?;
        }
        Ok(())
    }

    /// `wall.embedment` (MB3-E7): `"none"`, or `"given"` with `depth ≥ 0`. Neither is checked.
    fn validate_embedment(&self) -> Result<(), WallError> {
        let Some(embedment) = &self.wall.embedment else {
            return Ok(());
        };
        match embedment.method.as_str() {
            "none" if embedment.depth.is_some() => Err(fail(
                "wall.embedment.depth",
                "solo se usa con method \"given\"",
            )),
            "none" => Ok(()),
            "given" => match embedment.depth {
                None => Err(fail(
                    "wall.embedment.depth",
                    "es obligatorio con method \"given\"",
                )),
                Some(depth) if depth < 0.0 => {
                    Err(fail("wall.embedment.depth", "debe ser mayor o igual que 0"))
                }
                Some(_) => Ok(()),
            },
            _ => Err(fail(
                "wall.embedment.method",
                "la 0.3 admite \"none\" y \"given\" (el empotramiento no se verifica)",
            )),
        }
    }

    /// MB3-E6 D-1, in the order of the prototype (`normalize_basal`): the fields of `basal`, the undrained strength of
    /// every stratum (`> 0`), and the strata that the mechanism of the bottom crosses (they need `c_u`).
    pub(crate) fn validate_basal_part(&self) -> Result<(), WallError> {
        if let Some(basal) = &self.basal {
            basal.check(self.wall.height)?;
        }
        for (i, s) in self.ground.strata.iter().enumerate() {
            if s.undrained_strength.is_some_and(|cu| cu <= 0.0) {
                return Err(fail(
                    &format!("ground.strata[{i}].undrained_strength"),
                    "debe ser mayor que 0",
                ));
            }
        }
        if self.basal.is_some() {
            crate::anchored::basal::check_strength(self)?;
        }
        Ok(())
    }

    /// The strata: order, then the rules of each one.
    fn validate_strata(&self) -> Result<(), WallError> {
        let ground = &self.ground;
        let h = self.wall.height;
        let strata = &ground.strata;
        if strata.is_empty() {
            return Err(invalid("ground.strata", "debe tener al menos un estrato"));
        }
        if strata[0].top_depth != 0.0 {
            return Err(invalid(
                "ground.strata[0].top_depth",
                "el primer estrato empieza en 0",
            ));
        }
        for i in 1..strata.len() {
            if strata[i].top_depth <= strata[i - 1].top_depth {
                return Err(invalid(
                    &format!("ground.strata[{i}].top_depth"),
                    "deben ir en orden creciente",
                ));
            }
        }
        let water = match &ground.water {
            AnchoredWater::Level(level) => Some(level),
            AnchoredWater::NoWater => None,
        };
        for (i, s) in strata.iter().enumerate() {
            let path = format!("ground.strata[{i}]");
            if let Some(name) = &s.name {
                non_blank(&format!("{path}.name"), name)?;
            }
            positive(&format!("{path}.unit_weight"), s.unit_weight)?;
            friction_angle(&format!("{path}.friction_angle"), s.friction_angle)?;
            if s.cohesion.unwrap_or(0.0) != 0.0 {
                return Err(invalid(
                    &format!("{path}.cohesion"),
                    "la 0.3 solo admite cohesion = 0",
                ));
            }
            if let Some(q) = s.bond_ultimate_transfer {
                non_negative(&format!("{path}.bond_ultimate_transfer"), q)?;
            }
            // The water table crosses the stratum inside `[0, H]`: it needs `γ_sat`.
            let bottom = strata.get(i + 1).map_or(f64::INFINITY, |n| n.top_depth);
            let crossed = water.is_some_and(|w| {
                w.table_depth < h && bottom.min(h) > s.top_depth.max(w.table_depth)
            });
            match (s.unit_weight_sat, water) {
                (None, _) if crossed => {
                    return Err(invalid(
                        &format!("{path}.unit_weight_sat"),
                        "falta: la napa cruza este estrato dentro de la altura excavada",
                    ));
                }
                (Some(sat), Some(w)) if sat <= w.unit_weight_value() => {
                    return Err(invalid(
                        &format!("{path}.unit_weight_sat"),
                        "debe ser mayor que el peso unitario del agua",
                    ));
                }
                (Some(sat), None) => positive(&format!("{path}.unit_weight_sat"), sat)?,
                _ => {}
            }
        }
        Ok(())
    }

    /// The rows: depths, then the inclination and the spacing of each one (the row's or the common).
    fn validate_rows(&self) -> Result<(), WallError> {
        let anchors = &self.anchors;
        let h = self.wall.height;
        if anchors.rows.is_empty() {
            return Err(invalid("anchors.rows", "debe tener al menos una fila"));
        }
        for (i, row) in anchors.rows.iter().enumerate() {
            let path = format!("anchors.rows[{i}].depth");
            positive(&path, row.depth)?;
            if row.depth >= h {
                return Err(invalid(&path, "debe ser menor que wall.height"));
            }
            if i > 0 && row.depth <= anchors.rows[i - 1].depth {
                return Err(invalid(&path, "deben ir en orden creciente"));
            }
        }
        if let Some(theta) = anchors.inclination {
            angle_range("anchors.inclination", theta)?;
        }
        if let Some(s) = anchors.spacing {
            positive("anchors.spacing", s)?;
        }
        for (i, row) in anchors.rows.iter().enumerate() {
            match row.inclination {
                Some(theta) => angle_range(&format!("anchors.rows[{i}].inclination"), theta)?,
                None if anchors.inclination.is_none() => {
                    return Err(invalid(
                        &format!("anchors.rows[{i}].inclination"),
                        MISSING_ROW_VALUE,
                    ));
                }
                None => {}
            }
            match row.spacing {
                Some(s) => positive(&format!("anchors.rows[{i}].spacing"), s)?,
                None if anchors.spacing.is_none() => {
                    return Err(invalid(
                        &format!("anchors.rows[{i}].spacing"),
                        MISSING_ROW_VALUE,
                    ));
                }
                None => {}
            }
        }
        Ok(())
    }

    /// The tendon, the bond (common, and each row's own fields), the free length, the cover and the plane angle.
    fn validate_tendon_and_bond(&self) -> Result<(), WallError> {
        let anchors = &self.anchors;
        match (anchors.tendon.kind, anchors.tendon.strand_smts) {
            (TendonKind::Strand, None) => {
                return Err(invalid(
                    "anchors.tendon.strand_smts",
                    "es obligatorio con type \"strand\"",
                ));
            }
            (TendonKind::Strand, Some(smts)) => positive("anchors.tendon.strand_smts", smts)?,
            (TendonKind::Bar, Some(_)) => {
                return Err(invalid(
                    "anchors.tendon.strand_smts",
                    "no corresponde con type \"bar\"",
                ));
            }
            (TendonKind::Bar, None) => {}
        }

        let bond = &anchors.bond;
        if let Some(transfer) = &bond.ultimate_transfer {
            transfer_rules("anchors.bond.ultimate_transfer", transfer)?;
        }
        positive("anchors.bond.factor_of_safety", bond.factor_of_safety)?;
        positive("anchors.bond.min_length", bond.min_length)?;
        positive("anchors.bond.length_step", bond.length_step)?;
        if bond.max_length < bond.min_length {
            return Err(invalid(
                "anchors.bond.max_length",
                "debe ser mayor o igual que min_length",
            ));
        }
        bond_consistency(
            bond.by_stratum.unwrap_or(false),
            bond.ultimate_transfer.is_some(),
            "anchors.bond.ultimate_transfer",
            "anchors.bond.ultimate_transfer",
        )?;
        if let Some(unbonded) = &anchors.unbonded {
            unbonded_rules("anchors.unbonded", unbonded)?;
        }

        for (i, row) in anchors.rows.iter().enumerate() {
            if let Some(own) = &row.bond {
                let path = format!("anchors.rows[{i}].bond");
                if let Some(transfer) = &own.ultimate_transfer {
                    transfer_rules(&format!("{path}.ultimate_transfer"), transfer)?;
                }
                if let Some(fs) = own.factor_of_safety {
                    positive(&format!("{path}.factor_of_safety"), fs)?;
                }
                if let Some(min) = own.min_length {
                    positive(&format!("{path}.min_length"), min)?;
                }
                if let Some(step) = own.length_step {
                    positive(&format!("{path}.length_step"), step)?;
                }
                let merged = self.row_bond(i);
                if merged.max_length < merged.min_length {
                    return Err(invalid(
                        &format!("{path}.max_length"),
                        "debe ser mayor o igual que min_length",
                    ));
                }
                let conflict_path = if own.ultimate_transfer.is_some() {
                    format!("{path}.ultimate_transfer")
                } else {
                    format!("{path}.by_stratum")
                };
                bond_consistency(
                    merged.by_stratum,
                    merged.ultimate_transfer.is_some(),
                    &conflict_path,
                    &format!("{path}.ultimate_transfer"),
                )?;
            }
            if let Some(own) = &row.unbonded {
                unbonded_rules(&format!("anchors.rows[{i}].unbonded"), own)?;
            }
        }

        non_negative("anchors.min_cover", anchors.min_cover)?;
        if let Some(PlanePhi::Degrees(phi)) = anchors.plane_phi {
            friction_angle("anchors.plane_phi", phi)?;
        }
        Ok(())
    }

    /// `structure`: the rules of `pile` of the 0.1 that apply, and the catalog only with `secant_pile`.
    fn validate_structure(&self, structure: &Structure) -> Result<(), WallError> {
        positive("structure.steel_yield", structure.steel_yield)?;
        if structure.allowable_ratio <= 0.0 || structure.allowable_ratio > 1.0 {
            return Err(invalid(
                "structure.allowable_ratio",
                "debe ser mayor que 0 y como máximo 1",
            ));
        }
        if let Some(catalog) = &structure.catalog {
            if self.wall.construction != Construction::SecantPile {
                return Err(invalid("structure.catalog", "solo se usa con secant_pile"));
            }
            if let Catalog::Custom(profiles) = catalog {
                if profiles.is_empty() {
                    return Err(invalid(
                        "structure.catalog",
                        "el catálogo debe tener al menos un perfil",
                    ));
                }
                for (i, profile) in profiles.iter().enumerate() {
                    positive(
                        &format!("structure.catalog[{i}].section_modulus"),
                        profile.section_modulus,
                    )?;
                    positive(&format!("structure.catalog[{i}].depth"), profile.depth)?;
                    positive(
                        &format!("structure.catalog[{i}].flange_width"),
                        profile.flange_width,
                    )?;
                    if profiles[..i].iter().any(|earlier| earlier.id == profile.id) {
                        return Err(invalid(
                            "structure.catalog",
                            format!("id repetido: \"{}\"", profile.id),
                        ));
                    }
                }
            }
        }
        Ok(())
    }
}

/// Message of a row that has neither its own inclination or spacing nor a common one.
const MISSING_ROW_VALUE: &str = "falta: ni la fila ni anchors lo indican";

/// A bond transfer: a number `> 0`, or a valid row of table 6 with a whole `spt_n ≥ 0`.
fn transfer_rules(path: &str, transfer: &Transfer) -> Result<(), WallError> {
    match transfer {
        Transfer::Number(kn_per_m) => positive(path, *kn_per_m),
        Transfer::Table(table) => {
            if table6_row(&table.soil, &table.density).is_none() {
                return Err(invalid(
                    path,
                    format!(
                        "combinación no válida de la tabla 6 de FHWA: soil \"{}\" con density \"{}\"",
                        table.soil, table.density
                    ),
                ));
            }
            if let Some(spt_n) = table.spt_n {
                whole_count(&format!("{path}.spt_n"), spt_n)?;
                non_negative(&format!("{path}.spt_n"), spt_n)?;
            }
            Ok(())
        }
    }
}

/// `by_stratum: true` forbids `ultimate_transfer`; without it the transfer is required.
fn bond_consistency(
    by_stratum: bool,
    has_transfer: bool,
    conflict_path: &str,
    missing_path: &str,
) -> Result<(), WallError> {
    if by_stratum && has_transfer {
        Err(invalid(
            conflict_path,
            "no corresponde con by_stratum: true",
        ))
    } else if !by_stratum && !has_transfer {
        Err(invalid(
            missing_path,
            "es obligatorio salvo con by_stratum: true",
        ))
    } else {
        Ok(())
    }
}

/// The fields of a free length that the document gives: `min_length > 0` and a `margin` in meters `> 0`.
fn unbonded_rules(path: &str, unbonded: &Unbonded) -> Result<(), WallError> {
    if let Some(min) = unbonded.min_length {
        positive(&format!("{path}.min_length"), min)?;
    }
    if let Some(Margin::Meters(margin)) = unbonded.margin {
        positive(&format!("{path}.margin"), margin)?;
    }
    Ok(())
}
