//! The `.ogw.json` document, formats v0.1 and v0.2 (contract MB §3 and P2.5): serde types, the reading order of §5 and
//! the rules of its step 8.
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
/// The newest version this engine reads (contract P2.5). The document version of a 0.1 document is kept as it is.
pub const DOCUMENT_VERSION: &str = "0.2";
/// Every version this engine reads, from the oldest (D9).
pub const SUPPORTED_VERSIONS: [&str; 2] = ["0.1", "0.2"];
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
}

impl WallType {
    /// The text of `wall.type` in the document, also used in the messages.
    pub fn name(self) -> &'static str {
        match self {
            WallType::SoldierPileLagging => "soldier_pile_lagging",
            WallType::CantileverRetaining => "cantilever_retaining",
            WallType::EarthThrust => "earth_thrust",
            WallType::CantileverSheetPile => "cantilever_sheet_pile",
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

/// The wall type of the document. A `wall` without `type` is read as the soldier pile, whose schema reports the
/// missing field; a type that is not one of the four is an error of step 6.
fn wall_kind(obj: &Map<String, Value>) -> Result<WallType, WallError> {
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
                "versión no admitida: \"{}\"; este motor lee la 0.1 y la 0.2",
                shown(v)
            ),
        ));
    }
    if obj.get("units").is_some_and(|v| v.as_str() != Some(UNITS)) {
        return Err(invalid("units", "solo se admite \"SI\""));
    }
    let kind = wall_kind(obj)?;
    // D9: the types of version 0.2 do not exist in 0.1.
    if kind != WallType::SoldierPileLagging
        && obj.get("version").and_then(Value::as_str) == Some("0.1")
    {
        return Err(invalid(
            "version",
            format!("el tipo \"{}\" pide \"version\": \"0.2\"", kind.name()),
        ));
    }

    // Step 7: root keys (the set depends on the type), then each section on its own, so that the path is the
    // section.
    let root_check = match kind {
        WallType::SoldierPileLagging => RootKeys::deserialize(&root).map(drop),
        WallType::CantileverRetaining => RootRetaining::deserialize(&root).map(drop),
        WallType::EarthThrust => RootEarth::deserialize(&root).map(drop),
        WallType::CantileverSheetPile => RootSheet::deserialize(&root).map(drop),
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
