//! Built-in W-shape catalog (AISC Shapes Database v16.0, contract D8) and FHWA table 6 (contract §2.2).

use serde::{Deserialize, Serialize};

/// Source cited for the built-in W shapes.
pub const BUILTIN_W_SHAPES_SOURCE: &str = "AISC Shapes Database v16.0";
/// Source cited for table 6.
pub const TABLE6_SOURCE: &str = "FHWA-IF-99-015 (GEC 4), §5.3.6, tabla 6";

const MM_PER_INCH: f64 = 25.4;
const CM3_PER_INCH3: f64 = 2.54 * 2.54 * 2.54;

/// A steel profile: section modulus in cm³, depth and flange width in mm.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Profile {
    pub id: String,
    pub section_modulus: f64,
    pub depth: f64,
    pub flange_width: f64,
}

impl Profile {
    /// Diagonal of the section, `√(d² + b_f²)`, in mm.
    pub fn diagonal(&self) -> f64 {
        self.depth.hypot(self.flange_width)
    }
}

/// Builds a profile from its imperial values: `S_x` in in³, `d` and `b_f` in in.
fn w_shape(id: &str, sx_in3: f64, depth_in: f64, flange_in: f64) -> Profile {
    Profile {
        id: id.to_string(),
        section_modulus: sx_in3 * CM3_PER_INCH3,
        depth: depth_in * MM_PER_INCH,
        flange_width: flange_in * MM_PER_INCH,
    }
}

/// The five W shapes of the built-in catalog, in increasing section modulus.
pub fn builtin_w_shapes() -> Vec<Profile> {
    vec![
        w_shape("W16x26", 38.4, 15.7, 5.50),
        w_shape("W14x30", 42.0, 13.8, 6.73),
        w_shape("W16x31", 47.2, 15.9, 5.53),
        w_shape("W18x35", 57.6, 17.7, 6.00),
        w_shape("W18x40", 68.4, 17.9, 6.02),
    ]
}

/// Soil of table 6, by the name used in the document.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Table6Soil {
    SandAndGravel,
    Sand,
    SandAndSilt,
    SiltClayLowPlasticity,
}

impl Table6Soil {
    /// Parses the name used in the document; `None` for any other name.
    pub fn from_name(name: &str) -> Option<Self> {
        match name {
            "sand_and_gravel" => Some(Self::SandAndGravel),
            "sand" => Some(Self::Sand),
            "sand_and_silt" => Some(Self::SandAndSilt),
            "silt_clay_low_plasticity" => Some(Self::SiltClayLowPlasticity),
            _ => None,
        }
    }
}

/// Density of table 6 (the SPT N range of the row), by the name used in the document.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Table6Density {
    Loose,
    MediumDense,
    Dense,
    Stiff,
    Hard,
}

impl Table6Density {
    /// Parses the name used in the document; `None` for any other name.
    pub fn from_name(name: &str) -> Option<Self> {
        match name {
            "loose" => Some(Self::Loose),
            "medium_dense" => Some(Self::MediumDense),
            "dense" => Some(Self::Dense),
            "stiff" => Some(Self::Stiff),
            "hard" => Some(Self::Hard),
            _ => None,
        }
    }
}

/// One cell of table 6: ultimate transfer in kN/m and the SPT N range of its density.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Table6Row {
    pub transfer: f64,
    pub spt: (u32, u32),
}

/// Ultimate transfer and SPT range for a soil and a density; `None` for any other combination.
pub fn table6(soil: Table6Soil, density: Table6Density) -> Option<Table6Row> {
    use Table6Density::{Dense, Hard, Loose, MediumDense, Stiff};
    use Table6Soil::{Sand, SandAndGravel, SandAndSilt, SiltClayLowPlasticity};

    let spt = match density {
        Loose => (4, 10),
        MediumDense => (11, 30),
        Dense => (31, 50),
        Stiff => (10, 20),
        Hard => (21, 40),
    };
    let transfer = match (soil, density) {
        (SandAndGravel, Loose) => 145.0,
        (SandAndGravel, MediumDense) => 220.0,
        (SandAndGravel, Dense) => 290.0,
        (Sand, Loose) => 100.0,
        (Sand, MediumDense) => 145.0,
        (Sand, Dense) => 190.0,
        (SandAndSilt, Loose) => 70.0,
        (SandAndSilt, MediumDense) => 100.0,
        (SandAndSilt, Dense) => 130.0,
        (SiltClayLowPlasticity, Stiff) => 30.0,
        (SiltClayLowPlasticity, Hard) => 60.0,
        _ => return None,
    };
    Some(Table6Row { transfer, spt })
}
