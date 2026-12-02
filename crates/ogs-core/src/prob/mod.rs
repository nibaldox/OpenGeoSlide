//! Probability and sensitivity (v0.9, `briefs/09_CONTRATOS_M2.md` F9 with the amendment E19a).
//!
//! The executable specification is `docs/m2/contrato/c1/ref_prob.py` (E19a.1): each function of it has its pair here,
//! with the same name when the language allows it, and the texts of the errors are those of `PROPUESTA.md` §6.
//!
//! | `ref_prob.py`                                                          | Rust                                             | Owner |
//! |------------------------------------------------------------------------|--------------------------------------------------|-------|
//! | `SplitMix64`, `_mix`                                                   | `global::SplitMix64` (private), [`sample::next_from`] | M2-0E |
//! | `stream_state`, `counter_u64`, `to_unit`, `u_of`, `_below`             | [`sample::stream_state`], [`sample::counter_u64`], [`sample::to_unit`], [`sample::u_of`], [`sample::below`] | M2-0E |
//! | `fisher_yates`                                                         | [`sample::fisher_yates`]                         | E1 |
//! | `ndtri` (AS241)                                                        | [`sample::ndtri`]                                | E1 |
//! | `erfc_msun`, `ndtr`, `ndtr_s`                                          | [`sample::erfc`], [`sample::ndtr`]               | M2-0E (needed by E-14), E1 verifies |
//! | `Variable.prepare`, `_std_mass`, `_tri_cdf`                            | [`sample::Variable::prepare`], [`sample::std_mass`], [`sample::tri_cdf`] | M2-0E (needed by E-14), E1 verifies |
//! | `Variable.ppf`, `_trunc_std_normal`, `_tri_ppf`                        | [`sample::Variable::ppf`], [`sample::trunc_std_normal`], [`sample::tri_ppf`] | E1 |
//! | `Variable.effective_moments`, `_phi`, `_tri_moment`                    | [`sample::Variable::effective_moments`], [`sample::phi`], [`sample::tri_moment`] | E1 |
//! | `correlation_matrix`, `cholesky`                                       | [`sample::correlation_matrix`], [`sample::cholesky`] | M2-0E (needed by E-16) |
//! | `_lower_solve_rows`, `_lower_mul_rows`                                 | [`sample::lower_solve_rows`], [`sample::lower_mul_rows`] | E1 |
//! | `draw_mc`, `draw_lhs`, `Draw`                                          | [`sample::draw_mc`], [`sample::draw_lhs`], [`sample::Draw`] | E1 |
//! | `validate_probabilistic`, `model_value`, `target_key`                  | [`validate::validate`]                           | M2-0E |
//!
//! `fixed_surface` the surface of each method is the one of that report, with no extra search.

pub mod sample;
pub mod validate;

use crate::model::MaterialModel;

pub use validate::validate;

/// The parameter a random variable points at (F9.2, E19a.2). The first ten are material parameters.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProbParam {
    UnitWeight,
    Cohesion,
    FrictionAngle,
    Ru,
    UndrainedStrength,
    StrengthGradient,
    Ucs,
    Gsi,
    Mi,
    Disturbance,
    /// `water.piezometric_shift`: the whole piezometric line moves in `y`.
    PiezometricShift,
    /// `analysis.seismic.kh`.
    Kh,
}

/// The domain of a parameter (F9.2.1): its ends and whether each one is open, and its text for the messages.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Domain {
    pub lo: f64,
    pub hi: f64,
    pub lo_open: bool,
    pub hi_open: bool,
    pub text: &'static str,
}

impl ProbParam {
    /// The ten material parameters of v0.9 in the order of the text of E-07 (grouped by the model that has them).
    pub const MATERIAL: [ProbParam; 10] = [
        ProbParam::UnitWeight,
        ProbParam::Cohesion,
        ProbParam::FrictionAngle,
        ProbParam::Ru,
        ProbParam::UndrainedStrength,
        ProbParam::StrengthGradient,
        ProbParam::Ucs,
        ProbParam::Gsi,
        ProbParam::Mi,
        ProbParam::Disturbance,
    ];

    /// The name of the parameter, as written in `target.param`.
    pub fn name(self) -> &'static str {
        match self {
            ProbParam::UnitWeight => "unit_weight",
            ProbParam::Cohesion => "cohesion",
            ProbParam::FrictionAngle => "friction_angle",
            ProbParam::Ru => "ru",
            ProbParam::UndrainedStrength => "undrained_strength",
            ProbParam::StrengthGradient => "strength_gradient",
            ProbParam::Ucs => "ucs",
            ProbParam::Gsi => "gsi",
            ProbParam::Mi => "mi",
            ProbParam::Disturbance => "disturbance",
            ProbParam::PiezometricShift => "piezometric_shift",
            ProbParam::Kh => "kh",
        }
    }

    /// The material parameter written `name`, or `None`.
    pub fn from_material_name(name: &str) -> Option<ProbParam> {
        Self::MATERIAL.into_iter().find(|p| p.name() == name)
    }

    /// F9.2.1 with E19a.2: the domain of the parameter. Each one is the range that the engine already accepts for the
    /// field (`strength.rs`, `loads.rs`) or a stricter one (`friction_angle` stops at 89°, where `tan φ` is 57.3), so a
    /// sample never lands where `validate_document` would have refused the document.
    pub fn domain(self) -> Domain {
        const INF: f64 = f64::INFINITY;
        let (lo, hi, lo_open, hi_open, text) = match self {
            // `strength.rs:760`.
            ProbParam::UnitWeight => (0.0, INF, true, false, "(0, ∞)"),
            // `strength.rs:552`.
            ProbParam::Cohesion => (0.0, INF, false, false, "[0, ∞)"),
            // `strength.rs:578`.
            ProbParam::UndrainedStrength => (0.0, INF, false, false, "[0, ∞)"),
            // `strength.rs:559` admits [0, 90).
            ProbParam::FrictionAngle => (0.0, 89.0, false, false, "[0, 89]"),
            // `strength.rs:778`.
            ProbParam::Ru => (0.0, 1.0, false, true, "[0, 1)"),
            // No sign restriction (E19a.2); with `lognormal`, E-12 asks for a positive mean.
            ProbParam::StrengthGradient => (-INF, INF, false, false, "(-∞, ∞)"),
            // `strength.rs:629`.
            ProbParam::Ucs => (0.0, INF, true, false, "(0, ∞)"),
            // `strength.rs:636` (E19a.2: [0, 100], not [5, 100]).
            ProbParam::Gsi => (0.0, 100.0, false, false, "[0, 100]"),
            // `strength.rs:643`.
            ProbParam::Mi => (0.0, INF, true, false, "(0, ∞)"),
            // `strength.rs:650`.
            ProbParam::Disturbance => (0.0, 1.0, false, false, "[0, 1]"),
            // `loads.rs:859`.
            ProbParam::Kh => (0.0, 1.0, false, true, "[0, 1)"),
            // `geometry.rs:69-92`: the shift only moves `y`.
            ProbParam::PiezometricShift => (-INF, INF, false, false, "(-∞, ∞)"),
        };
        Domain {
            lo,
            hi,
            lo_open,
            hi_open,
            text,
        }
    }

    /// The parameters that a material of this `model` has and that admit a variable (`PROPUESTA.md` §1.1, E19a.2).
    /// `ru` only in `mohr_coulomb`; `unit_weight` in every model.
    pub fn of_model(model: MaterialModel) -> &'static [ProbParam] {
        match model {
            MaterialModel::MohrCoulomb => &[
                ProbParam::UnitWeight,
                ProbParam::Cohesion,
                ProbParam::FrictionAngle,
                ProbParam::Ru,
            ],
            MaterialModel::Undrained => &[
                ProbParam::UnitWeight,
                ProbParam::UndrainedStrength,
                ProbParam::StrengthGradient,
            ],
            MaterialModel::HoekBrown => &[
                ProbParam::UnitWeight,
                ProbParam::Ucs,
                ProbParam::Gsi,
                ProbParam::Mi,
                ProbParam::Disturbance,
            ],
            MaterialModel::Shansep | MaterialModel::BartonBandis | MaterialModel::ShearNormal => {
                &[ProbParam::UnitWeight]
            }
        }
    }
}
