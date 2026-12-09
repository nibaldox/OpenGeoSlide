//! The section of the continuous wall of `anchored_wall` (contract MB3 §C and MB3-E3), only with `structure`.
//!
//! - **`secant_pile`:** `S = M·a / (r·f_y)` per reinforced pile (cm³), with `M·a` the moment of design per profile, and the
//!   lightest profile of the catalog with `S_x ≥ S`. It is the criterion of `S` of the 0.1 (`pile::section_modulus_required`
//!   and `pile::select_profile`); the 0.3 does not know the diameter of the shaft, so it does not check that the profile
//!   fits in it (warning `profile_fit_not_checked`). With no profile big enough, `profile` is `null` and the warning is
//!   `no_profile`;
//! - **`sheet_pile`:** `S` per metre of wall (cm³/m), no catalog in the 0.3;
//! - **`diaphragm`:** `{ m_design, shear_max }`, with no design (warning `structural_design_not_covered`).
//!
//! There is no Broms embedment in the continuous walls.

use crate::anchored::beam;
use crate::anchored::loads::Hinge;
use crate::anchored::pressure::{Components, Model};
use crate::catalog::{self, Profile};
use crate::model::{AnchoredDocument, Catalog, Construction, Structure};
use crate::pile;
use crate::report::{AnchoredWallBlock, Warning, WarningCode};
use serde::Serialize;

/// The section of a secant pile wall: per reinforced profile, with the spacing `a`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SecantSection {
    /// `M·a`, kN·m per profile.
    pub m_design_profile: f64,
    /// `S = 1000·M·a / (r·f_y)`, cm³ per profile.
    pub section_modulus_required: f64,
    /// The lightest profile with `S_x ≥ S`; `null` when none reaches it. A catalog of the document has no weight, so
    /// "lightest" reads as "the smallest `S_x` that reaches `S`" (the first of the document on a tie); in the built-in
    /// W shapes both orders agree (MB3-E4, lens C, H-C-06).
    pub profile: Option<Profile>,
}

/// The section of a sheet pile wall: per metre of wall.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SheetSection {
    /// `S = 1000·M / (r·f_y)`, cm³ per metre of wall.
    pub section_modulus_required: f64,
}

/// A diaphragm wall: the forces of design only.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct DiaphragmSection {
    /// kN·m/m.
    pub m_design: f64,
    /// kN/m.
    pub shear_max: f64,
}

/// `wall.section` of the report.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Section {
    Secant(SecantSection),
    Sheet(SheetSection),
    Diaphragm(DiaphragmSection),
}

/// The section and its warnings.
#[derive(Debug, Clone, PartialEq)]
pub struct Outcome {
    pub section: Section,
    pub warnings: Vec<Warning>,
}

/// The profiles of the catalog of `structure`, ordered by increasing `S_x` (the order `select_profile` needs).
fn profiles(structure: &Structure) -> Vec<Profile> {
    let mut list = match &structure.catalog {
        Some(Catalog::Custom(list)) => list.clone(),
        _ => catalog::builtin_w_shapes(),
    };
    list.sort_by(|a, b| a.section_modulus.total_cmp(&b.section_modulus));
    list
}

/// A number with one decimal and the decimal comma, for the texts of the warnings.
fn one_decimal(v: f64) -> String {
    format!("{v:.1}").replace('.', ",")
}

/// The section of a wall of `construction` from the moment `m_design` (kN·m/m) and the shear `shear_max` (kN/m) of the
/// beam. `profile_spacing` is `a` (only the secant pile has it; the validation guarantees it).
pub fn design(
    construction: Construction,
    profile_spacing: Option<f64>,
    structure: &Structure,
    m_design: f64,
    shear_max: f64,
) -> Outcome {
    let (fy, r) = (structure.steel_yield, structure.allowable_ratio);
    match construction {
        Construction::SecantPile => {
            let a = profile_spacing.expect("secant_pile pide wall.profile_spacing (lo valida el documento)");
            let m_profile = m_design * a;
            let required = pile::section_modulus_required(m_profile, fy, r);
            let catalog = profiles(structure);
            // The diameter of the shaft is unknown: an unbounded bore keeps the criterion to `S_x ≥ S`.
            let profile = pile::select_profile(required, f64::INFINITY, 0.0, &catalog).cloned();
            let warning = match &profile {
                Some(p) => Warning {
                    code: WarningCode::ProfileFitNotChecked,
                    message: format!(
                        "el perfil {} (S_x = {} cm³) se eligió solo por el módulo resistente: la 0.3 no conoce el diámetro del pilote y no comprueba que el perfil quepa en el fuste",
                        p.id,
                        one_decimal(p.section_modulus)
                    ),
                    path: "structure.catalog".to_string(),
                },
                None => Warning {
                    code: WarningCode::NoProfile,
                    message: format!(
                        "ningún perfil del catálogo alcanza el módulo resistente requerido de {} cm³ por perfil (el mayor tiene {} cm³): section.profile es null",
                        one_decimal(required),
                        one_decimal(catalog.last().map_or(0.0, |p| p.section_modulus))
                    ),
                    path: "structure.catalog".to_string(),
                },
            };
            Outcome {
                section: Section::Secant(SecantSection {
                    m_design_profile: m_profile,
                    section_modulus_required: required,
                    profile,
                }),
                warnings: vec![warning],
            }
        }
        Construction::SheetPile => Outcome {
            section: Section::Sheet(SheetSection {
                section_modulus_required: pile::section_modulus_required(m_design, fy, r),
            }),
            warnings: Vec::new(),
        },
        Construction::Diaphragm => Outcome {
            section: Section::Diaphragm(DiaphragmSection {
                m_design,
                shear_max,
            }),
            warnings: vec![Warning {
                code: WarningCode::StructuralDesignNotCovered,
                message: "el muro pantalla solo entrega el momento y el cortante de diseño por metro: el diseño estructural de la sección (armadura, espesor) no se cubre en esta versión".to_string(),
                path: "structure".to_string(),
            }],
        },
    }
}

/// The block `wall` of the report and its warnings (`continuous_beam_uplift` and those of the section).
///
/// The beam takes the total pressure; the moment of design is its `m_max`. The design loads of the anchors stay the
/// tributary ones, even when the beam lifts a support (D-MB3-5).
pub fn wall(
    doc: &AnchoredDocument,
    model: &Model,
    c: &Components,
    hinge: &Hinge,
) -> (AnchoredWallBlock, Vec<Warning>) {
    let h = model.height;
    let rows = &model.rows;
    let beam = beam::analyze(&c.total, h, rows);
    // `ps` is the largest K·q of the strata above the seal, as in the prototype.
    let moments = beam::moments(&c.total, h, rows, c.pe + c.ps, hinge, &beam);
    let m_design = beam.m_max;
    let shear_max = beam.shear_max;
    let construction = doc.wall.construction;
    let mut warnings = Vec::new();
    if beam.uplift {
        let lifted: Vec<String> = beam
            .reactions
            .iter()
            .enumerate()
            .filter(|(_, r)| **r < -1e-9)
            .map(|(i, _)| {
                if i < rows.len() {
                    format!("fila {}", i + 1)
                } else {
                    "sello".to_string()
                }
            })
            .collect();
        // MB3-E4 (lens C, H-C-01): the magnitude, against the total resultant. With rigid supports close together the
        // beam gives self-equilibrating pairs (|R_min| up to 26 times the resultant in the lens), which the bare list
        // of supports did not tell apart from a small uplift.
        let r_min = beam.reactions.iter().copied().fold(f64::INFINITY, f64::min);
        let total = beam.sum_reactions;
        let mut message = format!(
            "la viga continua de apoyos rígidos levanta en {}: la reacción más negativa es {} kN/m, un {} % de la resultante total ({} kN/m); las cargas de diseño de los anclajes siguen siendo las tributarias y el momento de diseño es el de la viga",
            lifted.join(", "),
            one_decimal(r_min),
            one_decimal(100.0 * r_min.abs() / total),
            one_decimal(total)
        );
        if r_min.abs() > total {
            message.push_str(": la reacción negativa supera la resultante, así que los apoyos rígidos no representan el muro; revise la separación entre las filas y el último tramo contra el sello");
        }
        warnings.push(Warning {
            code: WarningCode::ContinuousBeamUplift,
            message,
            path: "wall.beam".to_string(),
        });
    }
    let section = doc.structure.as_ref().map(|structure| {
        let outcome = design(
            construction,
            doc.wall.profile_spacing,
            structure,
            m_design,
            shear_max,
        );
        warnings.extend(outcome.warnings);
        outcome.section
    });
    let m_design_profile = match construction {
        Construction::SecantPile => doc.wall.profile_spacing.map(|a| m_design * a),
        _ => None,
    };
    let block = AnchoredWallBlock {
        beam,
        moments,
        m_design,
        m_design_profile,
        shear_max,
        section,
    };
    (block, warnings)
}
