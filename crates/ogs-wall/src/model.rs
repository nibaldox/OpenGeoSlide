//! The `.ogw.json` document, format v0.1 (contract MB §3): serde types, the reading order of §5 and the rules of its
//! step 8.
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

/// Value of `format`.
pub const FORMAT: &str = "opengeoslide-wall";
/// The only version this engine reads.
pub const DOCUMENT_VERSION: &str = "0.1";
/// The only unit system.
pub const UNITS: &str = "SI";
/// The only wall type of version 0.1.
const WALL_TYPE: &str = "soldier_pile_lagging";

/// A parsed document, one variant per `wall.type` (§7).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Document {
    /// `wall.type` = `"soldier_pile_lagging"`.
    SoldierPile(SoldierPileDocument),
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

/// Wall types of the format.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WallType {
    SoldierPileLagging,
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
    /// Measured SPT N. Optional; only checked against the row.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spt_n: Option<i64>,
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
            non_negative("anchors.bond.ultimate_transfer.spt_n", *spt_n as f64)?;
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

/// Root keys of the schema (step 7). `deny_unknown_fields` reports an unknown root key with an empty path.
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
    if let Some(v) = obj
        .get("version")
        .filter(|v| v.as_str() != Some(DOCUMENT_VERSION))
    {
        return Err(invalid(
            "version",
            format!(
                "versión no admitida: \"{}\"; este motor lee la {DOCUMENT_VERSION}",
                shown(v)
            ),
        ));
    }
    if obj.get("units").is_some_and(|v| v.as_str() != Some(UNITS)) {
        return Err(invalid("units", "solo se admite \"SI\""));
    }
    let wall_type = obj
        .get("wall")
        .and_then(Value::as_object)
        .and_then(|wall| wall.get("type"));
    if let Some(v) = wall_type.filter(|v| v.as_str() != Some(WALL_TYPE)) {
        return Err(invalid(
            "wall.type",
            format!("tipo de muro no admitido: \"{}\"", shown(v)),
        ));
    }

    // Step 7: root keys, then each section on its own, so that the path is the section.
    RootKeys::deserialize(&root).map_err(|e| schema_error("", &e))?;
    let doc = SoldierPileDocument {
        format: FORMAT.to_string(),
        version: DOCUMENT_VERSION.to_string(),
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

    // Step 8.
    doc.validate()?;
    Ok(Document::SoldierPile(doc))
}

/// Deserializes one section of the root object, accepting only an object.
fn section<T: DeserializeOwned>(obj: &Map<String, Value>, key: &str) -> Result<T, WallError> {
    let value = obj.get(key).cloned().unwrap_or(Value::Null);
    serde_json::from_value::<ObjOnly<T>>(value)
        .map(|section| section.0)
        .map_err(|e| schema_error(key, &e))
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
