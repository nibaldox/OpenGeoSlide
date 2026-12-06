//! Material strength: validation and resolution of the materials, and the strength of a slice base and of an
//! interslice face.
//!
//! - [`resolve_materials`] validates every material of a model (ids, unit weights, `ru` and the fields of its
//!   constitutive `model`, contract F3.2, F6.2/F6.3 and F8.2 to F8.7) and turns it into a [`ResolvedMaterial`], with
//!   the strength state of F8.6 already applied. It was `geometry.rs`.
//! - [`resolve`] gives `(c, tan φ)` of the matrix from its material and an elevation: the faces, the crack, ρ and the
//!   piles use it (F8.0).
//! - [`base_law`] gives the law of a slice base (F8.8): fixed `(c, tan φ)` or nonlinear, with the modifier and the
//!   joints. The slicer and the loop of `strength_loop` call it; [`tangent`] and [`tau`] evaluate a nonlinear one.
//! - [`face_tau`] gives the shear strength of one point of an interslice face (F6.6).
//!
//! In Mohr-Coulomb `resolve` returns exactly `(cohesion, tan(φ))`, the same bits as before v0.3. An `undrained`
//! material without gradient is the Mohr-Coulomb material `cohesion = Su`, `φ = 0`, bit for bit (E13b). The
//! `hoek_brown`, `shansep`, `barton_bandis` and `shear_normal` laws (F6.2, F6.3, F8.2, F8.3) resolve to `(0, 0)`: the
//! slicer leaves those slices with zero strength and the hooks of `lib.rs` write it before solving (F6.6, F8.8). Every
//! computation that belongs to a law of v0.8 is in `crate::joints` (modifier and joints, M1-E1) or in
//! `crate::nonlinear` (Barton-Bandis and the curve, M1-E2).

use crate::OgsError;
use crate::model::{JointModel, JointStrength, Material, MaterialModel, Model, StrengthState};

/// Linear variation of the undrained strength with the elevation (E13b).
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct SuProfile {
    /// Elevation `y` where the strength is `undrained_strength` (an elevation, not a depth).
    pub(crate) datum: f64,
    /// Increase of `Su` per unit of depth below the datum.
    pub(crate) gradient: f64,
    /// Cap of `Su` (a maximum for a gradient ≥ 0, a minimum for a gradient < 0).
    pub(crate) limit: Option<f64>,
}

/// Hoek-Brown parameters already derived from `ucs`, `gsi`, `mi` and `disturbance` (F6.2).
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct HoekBrownParams {
    /// σci, the uniaxial compressive strength of the intact rock.
    pub(crate) ucs: f64,
    /// `mb = mi·exp((GSI − 100)/(28 − 14·D))` (Hoek, Carranza-Torres and Corkum 2002, eq. 3).
    pub(crate) mb: f64,
    /// `s = exp((GSI − 100)/(9 − 3·D))` (eq. 4).
    pub(crate) s: f64,
    /// `a = 1/2 + (exp(−GSI/15) − exp(−20/3))/6` (eq. 5).
    pub(crate) a: f64,
    pub(crate) sn_zero: f64,
    pub(crate) tension: f64,
}

impl HoekBrownParams {
    pub(crate) fn new(ucs: f64, mb: f64, s: f64, a: f64) -> Self {
        let base = s.max(1e-12);
        let ba = base.powf(a);
        let k = 1.0 + a * mb * (ba / base);
        Self {
            ucs,
            mb,
            s,
            a,
            sn_zero: ucs * ba / (k + 1.0),
            tension: -s * ucs / mb,
        }
    }
}

/// Source of the OCR of a SHANSEP material (F6.3), already validated: exactly one of the three.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum OcrSource {
    /// A constant OCR `≥ 1`.
    Ocr(f64),
    /// A pre-consolidation pressure `≥ 0` (the OCR is derived from it, F6.9).
    Pop(f64),
    /// A table `[[y, OCR], …]` of OCR by elevation, interpolated linearly (F6.9).
    ByElevation(Vec<[f64; 2]>),
}

/// SHANSEP parameters and the source of OCR, already validated (F6.3).
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ShansepParams {
    /// The ratio S.
    pub(crate) ratio: f64,
    /// The exponent m (with its default of 0.8 resolved).
    pub(crate) exponent: f64,
    /// The source of OCR.
    pub(crate) ocr: OcrSource,
}

/// Barton-Bandis parameters (F8.2), as validated, with the strength state already applied: under
/// `analysis.strength_state = "residual"` `jrc` is 0 (F8.6).
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct BartonBandisParams {
    /// φr in degrees, in (0, 70).
    pub(crate) phi_r: f64,
    /// JRC in [0, 20] (0 in the residual state).
    pub(crate) jrc: f64,
    /// JCS > 0, in the stress unit of the model.
    pub(crate) jcs: f64,
}

/// A `τ–σ′n` curve (F8.3), as validated: 2 to 100 points `[σ′n, τ]`, σ′n ≥ 0 strictly increasing, τ ≥ 0.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ShearNormalParams {
    pub(crate) points: Vec<[f64; 2]>,
}

/// Constitutive law of a resolved material (F6.6, F8.9). `Linear` is the Mohr-Coulomb and undrained strength of
/// today; the others carry their already-derived parameters.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum StrengthLaw {
    Linear,
    HoekBrown(HoekBrownParams),
    Shansep(ShansepParams),
    /// `barton_bandis` (F8.2): its τ and tangent are `crate::nonlinear` (M1-E2).
    BartonBandis(BartonBandisParams),
    /// `shear_normal` (F8.3): its τ and tangent are `crate::nonlinear` (M1-E2).
    ShearNormal(ShearNormalParams),
}

/// The strength of a joint set (F8.5), with the strength state already applied (F8.6): a `mohr_coulomb` joint is
/// `Linear` with `c` and `tan φ` of its peak or residual pair, a `barton_bandis` joint has JRC 0 in the residual state.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum JointLaw {
    Linear { cohesion: f64, tan_phi: f64 },
    BartonBandis(BartonBandisParams),
    ShearNormal(ShearNormalParams),
}

impl JointLaw {
    /// The law as one part of the strength of a base (F8.5).
    fn part(&self) -> Part<'_> {
        match self {
            JointLaw::Linear { cohesion, tan_phi } => Part::Fixed {
                cohesion: *cohesion,
                tan_phi: *tan_phi,
            },
            JointLaw::BartonBandis(p) => Part::BartonBandis(p),
            JointLaw::ShearNormal(p) => Part::ShearNormal(p),
        }
    }
}

/// Material with precomputed `tan φ`.
///
/// `cohesion` and `tan_phi` are the strength of the base: for `mohr_coulomb`, `c` and `tan φ` (the residual pair under
/// `analysis.strength_state = "residual"`, F8.6); for `undrained`, `Su` (at the datum, or everywhere without
/// `profile`) and `0`. For `hoek_brown`, `shansep`, `barton_bandis` and `shear_normal` they are `(0, 0)` and `law`
/// carries the parameters (F6.6, F8.9).
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ResolvedMaterial {
    pub(crate) unit_weight: f64,
    pub(crate) unit_weight_sat: Option<f64>,
    pub(crate) cohesion: f64,
    pub(crate) tan_phi: f64,
    pub(crate) ru: Option<f64>,
    /// `Some` only for an undrained material with `strength_datum` and `strength_gradient`.
    pub(crate) profile: Option<SuProfile>,
    /// The constitutive law (F6.6): `Linear` for `mohr_coulomb` and `undrained`.
    pub(crate) law: StrengthLaw,
    /// φ of the data in degrees, the one the modifier multiplies (F8.4): `friction_angle` of a `mohr_coulomb` material,
    /// or its residual one under `"residual"` (F8.6); 0 in every other model (an undrained φ is 0).
    pub(crate) friction_angle: f64,
    /// The modifier `[[α°, f], …]` of F8.4 (`mohr_coulomb`, `undrained` and `shansep`); `None` without `anisotropy`.
    pub(crate) anisotropy: Option<Vec<[f64; 2]>>,
    /// The geometry of the joint sets of F8.5, in the order of the list; empty without `joints`.
    pub(crate) joint_windows: Vec<crate::joints::JointWindow>,
    /// The strength of each joint set, in the order of `joint_windows`.
    pub(crate) joint_laws: Vec<JointLaw>,
}

/// One part of the strength of a base (F8.5, F8.8): a fixed `(c, tan φ)` or one nonlinear law.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Part<'a> {
    Fixed { cohesion: f64, tan_phi: f64 },
    HoekBrown(&'a HoekBrownParams),
    BartonBandis(&'a BartonBandisParams),
    ShearNormal(&'a ShearNormalParams),
}

/// A base governed by a joint set (`t < 1`) where the joint, the matrix or both are nonlinear (F8.5, F8.8).
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct JointBase<'a> {
    /// Index of the governing joint set in `materials[i].joints`.
    pub(crate) joint: usize,
    /// `t`, the weight of the rock, in `[0, 1)`.
    pub(crate) rock_fraction: f64,
    /// The strength of the joint.
    pub(crate) joint_law: Part<'a>,
    /// The strength of the matrix (Mohr-Coulomb or Hoek-Brown, without modifier).
    pub(crate) matrix: Part<'a>,
}

/// A base law that depends on σ′n (F8.8): the slicer writes `(0, 0)` and the loop of `strength_loop` replaces it.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Nonlinear<'a> {
    HoekBrown(&'a HoekBrownParams),
    BartonBandis(&'a BartonBandisParams),
    ShearNormal(&'a ShearNormalParams),
    Joint(JointBase<'a>),
}

/// The law of a slice base (F8.8), once the contact choice is made: fixed `(c, tan φ)`, or nonlinear.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum BaseLaw<'a> {
    /// Mohr-Coulomb and undrained (with or without modifier), the joints between two linear laws, and SHANSEP, whose
    /// `(0, 0)` the hook `shansep::apply` replaces (F8.8).
    Fixed {
        cohesion: f64,
        tan_phi: f64,
    },
    Nonlinear(Nonlinear<'a>),
}

impl BaseLaw<'_> {
    /// What the slicer writes on the slice: the fixed `(c, tan φ)`, or `(0, 0)` for a nonlinear law (F8.8).
    pub(crate) fn fixed_or_zero(&self) -> (f64, f64) {
        match *self {
            BaseLaw::Fixed { cohesion, tan_phi } => (cohesion, tan_phi),
            BaseLaw::Nonlinear(_) => (0.0, 0.0),
        }
    }
}

/// What a base reports in `MethodReport.strength` besides its law (F8.10), when it is not in the loop.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum BaseNote {
    /// A joint set governs the base (`t < 1`).
    Joint { joint: usize, rock_fraction: f64 },
    /// The modifier of a `mohr_coulomb` or `undrained` material, `f(α)`.
    Anisotropy { factor: f64 },
}

/// The law of a slice base (F8.8, F8.9): material `m`, elevation `y` of the midpoint of the base, `alpha` (the
/// inclination of the base in the frame of the sliding, radians, positive driving: the `alpha` of the slice) and
/// `theta_b` (its inclination in the frame of the model, `atan((y_right − y_left)/width)`, radians; on a polyline, the
/// inclination of the declared segment that holds the base, E18q §1 and E18r).
///
/// - **Joints** (F8.5): the governing set and `t` come from `joints::select` on `theta_b` in degrees. With `t ≥ 1` the
///   base is the matrix, on the path of today. With `t < 1`: two linear laws give `Fixed` with
///   `joints::combine_tangent`; any nonlinear part gives `Nonlinear::Joint`.
/// - **Modifier** (F8.4), with `f = joints::modifier(points, alpha in degrees)`: `mohr_coulomb` and `undrained` give
///   `Fixed { c·f, tan(min(φ·f, 89.9°)) }`, with `c` the `resolve` value (for `undrained`, `Su(y)` after the cap) and
///   φ in degrees of the data (0 for `undrained`). SHANSEP multiplies in its own hook (`shansep::apply`).
/// - **Without joints or modifier**: `mohr_coulomb` and `undrained` are `Fixed` with the bits of [`resolve`];
///   `hoek_brown`, `barton_bandis` and `shear_normal` are `Nonlinear`; `shansep` is `Fixed { 0, 0 }`.
///
/// A pure function of its arguments (determinism, F8.8). A material without `joints` or `anisotropy` never reaches
/// `joints` or `nonlinear`.
pub(crate) fn base_law(m: &ResolvedMaterial, y: f64, alpha: f64, theta_b: f64) -> BaseLaw<'_> {
    if !m.joint_windows.is_empty() {
        let (k, t) = crate::joints::select(&m.joint_windows, theta_b.to_degrees());
        if t < 1.0 {
            let matrix = match &m.law {
                StrengthLaw::HoekBrown(p) => Part::HoekBrown(p),
                _ => {
                    let (cohesion, tan_phi) = resolve(m, y);
                    Part::Fixed { cohesion, tan_phi }
                }
            };
            let joint_law = m.joint_laws[k].part();
            return match (joint_law, matrix) {
                (
                    Part::Fixed {
                        cohesion: cj,
                        tan_phi: tj,
                    },
                    Part::Fixed {
                        cohesion: cm,
                        tan_phi: tm,
                    },
                ) => {
                    let (cohesion, tan_phi) = crate::joints::combine_tangent(t, (cj, tj), (cm, tm));
                    BaseLaw::Fixed { cohesion, tan_phi }
                }
                _ => BaseLaw::Nonlinear(Nonlinear::Joint(JointBase {
                    joint: k,
                    rock_fraction: t,
                    joint_law,
                    matrix,
                })),
            };
        }
    }
    match &m.law {
        StrengthLaw::Linear => match &m.anisotropy {
            None => {
                let (cohesion, tan_phi) = resolve(m, y);
                BaseLaw::Fixed { cohesion, tan_phi }
            }
            Some(points) => {
                let f = crate::joints::modifier(points, alpha.to_degrees());
                let (c, _) = resolve(m, y);
                BaseLaw::Fixed {
                    cohesion: c * f,
                    tan_phi: (m.friction_angle * f)
                        .min(MAX_MODIFIED_FRICTION_DEG)
                        .to_radians()
                        .tan(),
                }
            }
        },
        StrengthLaw::HoekBrown(p) => BaseLaw::Nonlinear(Nonlinear::HoekBrown(p)),
        StrengthLaw::Shansep(_) => BaseLaw::Fixed {
            cohesion: 0.0,
            tan_phi: 0.0,
        },
        StrengthLaw::BartonBandis(p) => BaseLaw::Nonlinear(Nonlinear::BartonBandis(p)),
        StrengthLaw::ShearNormal(p) => BaseLaw::Nonlinear(Nonlinear::ShearNormal(p)),
    }
}

/// Cap of the friction angle of a modified Mohr-Coulomb material, `φ′ = min(φ·f, 89.9°)` (F8.4).
const MAX_MODIFIED_FRICTION_DEG: f64 = 89.9;

/// What a soil base reports besides its law (F8.10): the governing joint set and `t` when a joint governs (`t < 1`),
/// or the factor `f(α)` of the modifier of a `mohr_coulomb` or `undrained` material. `None` otherwise, and always for a
/// material without `joints` or `anisotropy` (which never reaches `joints`). Arguments as in [`base_law`].
pub(crate) fn base_note(m: &ResolvedMaterial, alpha: f64, theta_b: f64) -> Option<BaseNote> {
    if !m.joint_windows.is_empty() {
        let (joint, rock_fraction) = crate::joints::select(&m.joint_windows, theta_b.to_degrees());
        return (rock_fraction < 1.0).then_some(BaseNote::Joint {
            joint,
            rock_fraction,
        });
    }
    match (&m.law, &m.anisotropy) {
        (StrengthLaw::Linear, Some(points)) => Some(BaseNote::Anisotropy {
            factor: crate::joints::modifier(points, alpha.to_degrees()),
        }),
        _ => None,
    }
}

/// The informative notes of E18l §2 that a base raises (`joint_step`, `joint_tie`), see [`joint_notes`].
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(crate) struct JointNotes {
    /// `joint_step`: the set that governs the base (`joints::select`) has `a = b`, and it governs (`t < 1`).
    pub(crate) step: bool,
    /// `joint_tie`: the governing set and another of the material have δ within 1e-9° and differ in `a`, `b` or law.
    pub(crate) tie: bool,
}

/// The notes of E18l §2 of a base at the angle `theta_b` (radians, as in [`base_law`]), from the joint sets of its
/// material. The governing set is `joints::select`; its rule does not change (the lowest index on a tie).
pub(crate) fn joint_notes(m: &ResolvedMaterial, theta_b: f64) -> JointNotes {
    if m.joint_windows.is_empty() {
        return JointNotes::default();
    }
    let theta_deg = theta_b.to_degrees();
    let (k, t) = crate::joints::select(&m.joint_windows, theta_deg);
    let governing = m.joint_windows[k];
    let step = t < 1.0 && governing.a == governing.b;
    let delta_k = crate::joints::delta(theta_deg, governing.dip, governing.dip_direction);
    let tie = m.joint_windows.iter().enumerate().any(|(j, other)| {
        j != k
            && (crate::joints::delta(theta_deg, other.dip, other.dip_direction) - delta_k).abs()
                <= 1e-9
            && (other.a != governing.a
                || other.b != governing.b
                || m.joint_laws[j] != m.joint_laws[k])
    });
    JointNotes { step, tie }
}

/// The tangent `(c, tan φ)` of a nonlinear base law at the effective normal stress `sigma` (F8.8):
///
/// - Hoek-Brown: `hoek_brown::tangent` with the rule of the product (`compatibility = false`). The loop calls
///   `hoek_brown::tangent` itself on a pure Hoek-Brown base, with the arguments of today;
/// - Barton-Bandis: `nonlinear::barton_bandis_tangent` (F8.2); the curve: `nonlinear::shear_normal_tangent` (F8.3);
/// - a joint: `joints::combine_tangent` of the tangent of the joint and of the matrix, with the weight `t` (F8.5).
pub(crate) fn tangent(law: &Nonlinear, sigma: f64) -> (f64, f64) {
    match law {
        Nonlinear::HoekBrown(p) => crate::hoek_brown::tangent(p, sigma, false),
        Nonlinear::BartonBandis(p) => {
            crate::nonlinear::barton_bandis_tangent(p.phi_r, p.jrc, p.jcs, sigma)
        }
        Nonlinear::ShearNormal(p) => crate::nonlinear::shear_normal_tangent(&p.points, sigma),
        Nonlinear::Joint(j) => crate::joints::combine_tangent(
            j.rock_fraction,
            part_tangent(&j.joint_law, sigma),
            part_tangent(&j.matrix, sigma),
        ),
    }
}

/// The shear strength `τ(σ)` of a nonlinear base law at the effective normal stress `sigma` (F8.8): the envelope of
/// Hoek-Brown (`hoek_brown::tau_at_normal`), of Barton-Bandis and of the curve (`nonlinear`), or the combination of a
/// joint (`joints::combine_tau`). The contact choice uses it (E16aa).
pub(crate) fn tau(law: &Nonlinear, sigma: f64) -> f64 {
    match law {
        Nonlinear::HoekBrown(p) => crate::hoek_brown::tau_at_normal(p, sigma),
        Nonlinear::BartonBandis(p) => {
            crate::nonlinear::barton_bandis_tau(p.phi_r, p.jrc, p.jcs, sigma)
        }
        Nonlinear::ShearNormal(p) => crate::nonlinear::shear_normal_tau(&p.points, sigma),
        Nonlinear::Joint(j) => crate::joints::combine_tau(
            j.rock_fraction,
            part_tau(&j.joint_law, sigma),
            part_tau(&j.matrix, sigma),
        ),
    }
}

fn part_tangent(part: &Part, sigma: f64) -> (f64, f64) {
    match part {
        Part::Fixed { cohesion, tan_phi } => (*cohesion, *tan_phi),
        Part::HoekBrown(p) => crate::hoek_brown::tangent(p, sigma, false),
        Part::BartonBandis(p) => {
            crate::nonlinear::barton_bandis_tangent(p.phi_r, p.jrc, p.jcs, sigma)
        }
        Part::ShearNormal(p) => crate::nonlinear::shear_normal_tangent(&p.points, sigma),
    }
}

fn part_tau(part: &Part, sigma: f64) -> f64 {
    match part {
        Part::Fixed { cohesion, tan_phi } => cohesion + sigma * tan_phi,
        Part::HoekBrown(p) => crate::hoek_brown::tau_at_normal(p, sigma),
        Part::BartonBandis(p) => crate::nonlinear::barton_bandis_tau(p.phi_r, p.jrc, p.jcs, sigma),
        Part::ShearNormal(p) => crate::nonlinear::shear_normal_tau(&p.points, sigma),
    }
}

/// Strength of a slice base (contract F3.2, frozen in wave 0): `(c, tan φ)` for the material and the elevation
/// `y_base_mid` of the midpoint of the base.
///
/// - Mohr-Coulomb, and undrained without gradient: `(cohesion, tan_phi)`, the stored values, untouched.
/// - Undrained with gradient: `Su(y) = max(0, Su₀ + (datum − y)·gradient)`, then the cap: with `limit`,
///   `min(Su, limit)` if `gradient ≥ 0` and `max(Su, limit)` if `gradient < 0`. The result is `(Su(y), 0)`.
/// - Hoek-Brown and SHANSEP: `(0, 0)`; the hooks of `lib.rs` write the real strength before solving (F6.6).
/// - Barton-Bandis and the `τ–σ′n` curve: `(0, 0)`, like Hoek-Brown (F8.9).
///
/// It is the law of the **matrix**, without the modifier nor the joints: the interslice faces, the automatic depth of the
/// crack, the ranking ρ of the global search and the piles use it (F8.0, D-X41-3). The base of a slice uses
/// [`base_law`].
pub(crate) fn resolve(
    material: &ResolvedMaterial,
    y_base_mid: f64,
) -> (f64 /* c */, f64 /* tan_phi */) {
    match &material.law {
        StrengthLaw::Linear => {
            let Some(p) = material.profile else {
                return (material.cohesion, material.tan_phi);
            };
            let mut su = (material.cohesion + (p.datum - y_base_mid) * p.gradient).max(0.0);
            if let Some(limit) = p.limit {
                su = if p.gradient >= 0.0 {
                    su.min(limit)
                } else {
                    su.max(limit)
                };
            }
            (su, 0.0)
        }
        StrengthLaw::HoekBrown(_)
        | StrengthLaw::Shansep(_)
        | StrengthLaw::BartonBandis(_)
        | StrengthLaw::ShearNormal(_) => (0.0, 0.0),
    }
}

/// Derived Hoek-Brown parameters (Hoek, Carranza-Torres and Corkum 2002, eqs. 3 to 5; F6.2), `(mb, s, a)`:
///
/// - `mb = mi·exp((GSI − 100)/(28 − 14·D))`;
/// - `s = exp((GSI − 100)/(9 − 3·D))`;
/// - `a = 1/2 + (exp(−GSI/15) − exp(−20/3))/6`.
///
/// Public for the parity with the calculator of the web (F6.13) and for the tests.
pub fn hoek_brown_mb_s_a(gsi: f64, mi: f64, disturbance: f64) -> (f64, f64, f64) {
    let mb = mi * ((gsi - 100.0) / (28.0 - 14.0 * disturbance)).exp();
    let s = ((gsi - 100.0) / (9.0 - 3.0 * disturbance)).exp();
    let a = 0.5 + (((-gsi / 15.0).exp() - (-20.0_f64 / 3.0).exp()) / 6.0);
    (mb, s, a)
}

/// Shear strength of one point of an interslice face (F6.6): the material envelope evaluated at the effective vertical
/// stress `sigma_eff` (K = 1). For `Linear` it is `c + sigma_eff·tan φ` (with `c = Su(y)` for an undrained profile), the
/// same as today. For `HoekBrown` it calls [`crate::hoek_brown::tau_at_normal`] and for `Shansep`
/// [`crate::shansep::su_at`]; for `BartonBandis` and `ShearNormal`, the envelope of `crate::nonlinear` (F8.9). It is the
/// law of the matrix: a face is not a sliding plane, so the joints and the modifier do not enter (F8.0).
pub(crate) fn face_tau(material: &ResolvedMaterial, sigma_eff: f64, y: f64) -> f64 {
    match &material.law {
        StrengthLaw::Linear => {
            let (c, tan_phi) = resolve(material, y);
            c + sigma_eff * tan_phi
        }
        StrengthLaw::HoekBrown(params) => crate::hoek_brown::tau_at_normal(params, sigma_eff),
        StrengthLaw::Shansep(params) => crate::shansep::su_at(params, sigma_eff, y),
        StrengthLaw::BartonBandis(p) => {
            crate::nonlinear::barton_bandis_tau(p.phi_r, p.jrc, p.jcs, sigma_eff)
        }
        StrengthLaw::ShearNormal(p) => crate::nonlinear::shear_normal_tau(&p.points, sigma_eff),
    }
}

fn invalid(msg: impl Into<String>) -> OgsError {
    OgsError::InvalidModel(msg.into())
}

fn finite(x: Option<f64>) -> bool {
    x.is_none_or(f64::is_finite)
}

/// Name of a model in the messages, as written in the JSON.
pub(crate) fn model_name(m: MaterialModel) -> &'static str {
    match m {
        MaterialModel::MohrCoulomb => "mohr_coulomb",
        MaterialModel::Undrained => "undrained",
        MaterialModel::HoekBrown => "hoek_brown",
        MaterialModel::Shansep => "shansep",
        MaterialModel::BartonBandis => "barton_bandis",
        MaterialModel::ShearNormal => "shear_normal",
    }
}

/// The fields of a material that its `model` allows, requires or forbids (F3.2, F6.2, F6.3), and their ranges.
fn validate_model_fields(m: &Material) -> Result<(), OgsError> {
    let name = model_name(m.model);
    let forbidden = |fields: &[(&str, bool)]| -> Result<(), OgsError> {
        match fields.iter().find(|(_, present)| *present) {
            Some((field, _)) => Err(invalid(format!(
                "el material '{}' con model \"{name}\" no admite el campo '{field}'",
                m.id
            ))),
            None => Ok(()),
        }
    };
    let required = |field: &str, present: bool| -> Result<(), OgsError> {
        if present {
            Ok(())
        } else {
            Err(invalid(format!(
                "el material '{}' con model \"{name}\" requiere el campo '{field}'",
                m.id
            )))
        }
    };
    match m.model {
        MaterialModel::MohrCoulomb => {
            forbidden(&[
                ("undrained_strength", m.undrained_strength.is_some()),
                ("strength_datum", m.strength_datum.is_some()),
                ("strength_gradient", m.strength_gradient.is_some()),
                ("strength_limit", m.strength_limit.is_some()),
                ("ucs", m.ucs.is_some()),
                ("gsi", m.gsi.is_some()),
                ("mi", m.mi.is_some()),
                ("disturbance", m.disturbance.is_some()),
                ("shansep", m.shansep.is_some()),
            ])?;
            required("cohesion", m.cohesion.is_some())?;
            required("friction_angle", m.friction_angle.is_some())?;
            let c = m.cohesion.unwrap_or_default();
            if !(c.is_finite() && c >= 0.0) {
                return Err(invalid(format!(
                    "la cohesión del material '{}' debe ser ≥ 0",
                    m.id
                )));
            }
            let phi = m.friction_angle.unwrap_or_default();
            if !(0.0..90.0).contains(&phi) {
                return Err(invalid(format!(
                    "el ángulo de fricción del material '{}' debe estar en [0, 90)",
                    m.id
                )));
            }
        }
        MaterialModel::Undrained => {
            forbidden(&[
                ("cohesion", m.cohesion.is_some()),
                ("friction_angle", m.friction_angle.is_some()),
                ("ucs", m.ucs.is_some()),
                ("gsi", m.gsi.is_some()),
                ("mi", m.mi.is_some()),
                ("disturbance", m.disturbance.is_some()),
                ("shansep", m.shansep.is_some()),
            ])?;
            required("undrained_strength", m.undrained_strength.is_some())?;
            let su = m.undrained_strength.unwrap_or_default();
            if !(su.is_finite() && su >= 0.0) {
                return Err(invalid(format!(
                    "undrained_strength del material '{}' debe ser finito y ≥ 0",
                    m.id
                )));
            }
            if !(finite(m.strength_datum)
                && finite(m.strength_gradient)
                && finite(m.strength_limit))
            {
                return Err(invalid(format!(
                    "strength_datum, strength_gradient y strength_limit del material '{}' deben ser finitos",
                    m.id
                )));
            }
            if m.strength_datum.is_some() != m.strength_gradient.is_some() {
                return Err(invalid(format!(
                    "el material '{}': strength_datum y strength_gradient van juntos o no van",
                    m.id
                )));
            }
            if m.strength_limit.is_some() && m.strength_gradient.is_none() {
                return Err(invalid(format!(
                    "el material '{}': strength_limit solo se admite con strength_gradient",
                    m.id
                )));
            }
            if let Some(limit) = m.strength_limit
                && limit < 0.0
            {
                return Err(invalid(format!(
                    "strength_limit del material '{}' debe ser ≥ 0",
                    m.id
                )));
            }
        }
        MaterialModel::HoekBrown => {
            forbidden(&[
                ("cohesion", m.cohesion.is_some()),
                ("friction_angle", m.friction_angle.is_some()),
                ("undrained_strength", m.undrained_strength.is_some()),
                ("strength_datum", m.strength_datum.is_some()),
                ("strength_gradient", m.strength_gradient.is_some()),
                ("strength_limit", m.strength_limit.is_some()),
                ("shansep", m.shansep.is_some()),
            ])?;
            required("ucs", m.ucs.is_some())?;
            required("gsi", m.gsi.is_some())?;
            required("mi", m.mi.is_some())?;
            required("disturbance", m.disturbance.is_some())?;
            let ucs = m.ucs.unwrap_or_default();
            if !(ucs.is_finite() && ucs > 0.0) {
                return Err(invalid(format!(
                    "el ucs del material '{}' debe ser finito y > 0",
                    m.id
                )));
            }
            let gsi = m.gsi.unwrap_or_default();
            if !(gsi.is_finite() && (0.0..=100.0).contains(&gsi)) {
                return Err(invalid(format!(
                    "el GSI del material '{}' debe estar en [0, 100]",
                    m.id
                )));
            }
            let mi = m.mi.unwrap_or_default();
            if !(mi.is_finite() && mi > 0.0) {
                return Err(invalid(format!(
                    "el mi del material '{}' debe ser finito y > 0",
                    m.id
                )));
            }
            let d = m.disturbance.unwrap_or_default();
            if !(d.is_finite() && (0.0..=1.0).contains(&d)) {
                return Err(invalid(format!(
                    "el disturbance del material '{}' debe estar en [0, 1]",
                    m.id
                )));
            }
        }
        MaterialModel::Shansep => {
            forbidden(&[
                ("cohesion", m.cohesion.is_some()),
                ("friction_angle", m.friction_angle.is_some()),
                ("undrained_strength", m.undrained_strength.is_some()),
                ("strength_datum", m.strength_datum.is_some()),
                ("strength_gradient", m.strength_gradient.is_some()),
                ("strength_limit", m.strength_limit.is_some()),
                ("ucs", m.ucs.is_some()),
                ("gsi", m.gsi.is_some()),
                ("mi", m.mi.is_some()),
                ("disturbance", m.disturbance.is_some()),
            ])?;
            required("shansep", m.shansep.is_some())?;
            let spec = m.shansep.as_ref().expect("shansep is present");
            if !(spec.ratio.is_finite() && spec.ratio > 0.0) {
                return Err(invalid(format!(
                    "el shansep.ratio del material '{}' debe ser finito y > 0",
                    m.id
                )));
            }
            if let Some(e) = spec.exponent
                && !(e.is_finite() && (0.0..=1.0).contains(&e))
            {
                return Err(invalid(format!(
                    "el shansep.exponent del material '{}' debe estar en [0, 1]",
                    m.id
                )));
            }
            let sources = [
                spec.ocr.is_some(),
                spec.pop.is_some(),
                spec.ocr_by_elevation.is_some(),
            ];
            if sources.iter().filter(|&&b| b).count() != 1 {
                return Err(invalid(format!(
                    "el material '{}' requiere exactamente uno de shansep.ocr, shansep.pop o shansep.ocr_by_elevation",
                    m.id
                )));
            }
            if let Some(ocr) = spec.ocr
                && !(ocr.is_finite() && ocr >= 1.0)
            {
                return Err(invalid(format!(
                    "el shansep.ocr del material '{}' debe ser finito y ≥ 1",
                    m.id
                )));
            }
            if let Some(pop) = spec.pop
                && !(pop.is_finite() && pop >= 0.0)
            {
                return Err(invalid(format!(
                    "el shansep.pop del material '{}' debe ser finito y ≥ 0",
                    m.id
                )));
            }
            if let Some(table) = &spec.ocr_by_elevation {
                if table.len() < 2 {
                    return Err(invalid(format!(
                        "el shansep.ocr_by_elevation del material '{}' necesita al menos 2 filas",
                        m.id
                    )));
                }
                if table
                    .iter()
                    .any(|&[y, ocr]| !(y.is_finite() && ocr.is_finite() && ocr >= 1.0))
                {
                    return Err(invalid(format!(
                        "el shansep.ocr_by_elevation del material '{}' tiene valores no finitos o OCR < 1",
                        m.id
                    )));
                }
                if table.windows(2).any(|w| w[1][0] <= w[0][0]) {
                    return Err(invalid(format!(
                        "el shansep.ocr_by_elevation del material '{}' debe tener y estrictamente creciente",
                        m.id
                    )));
                }
            }
        }
        // F8.2, F8.3: every rule of these models (and every v0.8 field of the others) is in
        // `loads::validate_v08_material`, which `resolve_materials` runs first.
        MaterialModel::BartonBandis | MaterialModel::ShearNormal => {}
    }
    Ok(())
}

/// The rules of one material of the document that do not look at the others (F3.2, F6.2, F6.3, F8.2 to F8.7): the unit
/// weights, the fields of its `model` and `ru`. The ids (empty, repeated) need the whole list and stay in
/// [`resolve_materials`]. `i` is the position of the material, for the messages of v0.8.
fn validate_material(i: usize, m: &Material, state: StrengthState) -> Result<(), OgsError> {
    if !(m.unit_weight.is_finite() && m.unit_weight > 0.0) {
        return Err(invalid(format!(
            "el material '{}' debe tener peso unitario > 0",
            m.id
        )));
    }
    if let Some(gs) = m.unit_weight_sat
        && !(gs.is_finite() && gs > 0.0)
    {
        return Err(invalid(format!(
            "el peso unitario saturado del material '{}' debe ser > 0",
            m.id
        )));
    }
    // F8.2 to F8.7: nothing to check in a material without v0.8 fields.
    crate::loads::validate_v08_material(i, m, state)?;
    validate_model_fields(m)?;
    if let Some(ru) = m.ru
        && !(0.0..1.0).contains(&ru)
    {
        return Err(invalid(format!(
            "ru del material '{}' debe estar en [0, 1)",
            m.id
        )));
    }
    Ok(())
}

/// Resolves one material that [`validate_material`] accepted (or that is a validated one with a field replaced, as a
/// sample of `prob` does): `tan φ`, the Hoek-Brown constants `(mb, s, a)`, the profile of Su and the laws, by the same
/// path as the deterministic analysis. It does not validate: it is total, because the optional fields that it reads with
/// `unwrap_or_default` are the ones that `validate_material` requires for each `model`.
pub(crate) fn resolve_one(m: &Material, state: StrengthState) -> ResolvedMaterial {
    let residual = state == StrengthState::Residual;
    let mut friction_angle = 0.0;
    let (cohesion, tan_phi, profile, law) = match m.model {
        // F8.6: under "residual" the residual pair replaces the peak one, here and only here.
        MaterialModel::MohrCoulomb => {
            let (c, phi) = match (residual, m.residual) {
                (true, Some(r)) => (r.cohesion, r.friction_angle),
                _ => (
                    m.cohesion.unwrap_or_default(),
                    m.friction_angle.unwrap_or_default(),
                ),
            };
            friction_angle = phi;
            (c, phi.to_radians().tan(), None, StrengthLaw::Linear)
        }
        MaterialModel::Undrained => (
            m.undrained_strength.unwrap_or_default(),
            // The same value as `0.0_f64.to_radians().tan()` of a Mohr-Coulomb material with φ = 0.
            0.0_f64.to_radians().tan(),
            match (m.strength_datum, m.strength_gradient) {
                (Some(datum), Some(gradient)) => Some(SuProfile {
                    datum,
                    gradient,
                    limit: m.strength_limit,
                }),
                _ => None,
            },
            StrengthLaw::Linear,
        ),
        MaterialModel::HoekBrown => {
            let ucs = m.ucs.unwrap_or_default();
            let gsi = m.gsi.unwrap_or_default();
            let mi = m.mi.unwrap_or_default();
            let disturbance = m.disturbance.unwrap_or_default();
            let (mb, s, a) = hoek_brown_mb_s_a(gsi, mi, disturbance);
            (
                0.0,
                0.0,
                None,
                StrengthLaw::HoekBrown(HoekBrownParams::new(ucs, mb, s, a)),
            )
        }
        MaterialModel::Shansep => {
            let spec = m.shansep.as_ref().expect("validated: shansep is present");
            let ocr = if let Some(ocr) = spec.ocr {
                OcrSource::Ocr(ocr)
            } else if let Some(pop) = spec.pop {
                OcrSource::Pop(pop)
            } else {
                OcrSource::ByElevation(spec.ocr_by_elevation.clone().unwrap_or_default())
            };
            (
                0.0,
                0.0,
                None,
                StrengthLaw::Shansep(ShansepParams {
                    ratio: spec.ratio,
                    exponent: spec.exponent(),
                    ocr,
                }),
            )
        }
        MaterialModel::BartonBandis => (
            0.0,
            0.0,
            None,
            StrengthLaw::BartonBandis(barton_bandis_params(
                m.phi_r.unwrap_or_default(),
                m.jrc.unwrap_or_default(),
                m.jcs.unwrap_or_default(),
                residual,
            )),
        ),
        MaterialModel::ShearNormal => (
            0.0,
            0.0,
            None,
            StrengthLaw::ShearNormal(ShearNormalParams {
                points: m.strength_curve.clone().unwrap_or_default(),
            }),
        ),
    };
    let joints = m.joints.as_deref().unwrap_or_default();
    ResolvedMaterial {
        unit_weight: m.unit_weight,
        unit_weight_sat: m.unit_weight_sat,
        cohesion,
        tan_phi,
        ru: m.ru,
        profile,
        law,
        friction_angle,
        anisotropy: m.anisotropy.clone(),
        joint_windows: joints
            .iter()
            .map(|j| crate::joints::JointWindow {
                dip: j.dip,
                dip_direction: j.dip_direction,
                a: j.a,
                b: j.b,
            })
            .collect(),
        joint_laws: joints
            .iter()
            .map(|j| joint_law(&j.strength, residual))
            .collect(),
    }
}

/// Validates and resolves the materials of a model, in the order of `Model.materials` (slice material indices
/// match the model).
pub(crate) fn resolve_materials(model: &Model) -> Result<Vec<ResolvedMaterial>, OgsError> {
    let state = model.analysis.strength_state();
    let mut out = Vec::with_capacity(model.materials.len());
    for (i, m) in model.materials.iter().enumerate() {
        // E12j (R5-10): an empty id cannot be told apart from "no material" by the editor, and no region can name it.
        if m.id.is_empty() {
            return Err(invalid(format!(
                "el id del material {i} está vacío: debe tener al menos un carácter"
            )));
        }
        if model.materials[..i].iter().any(|other| other.id == m.id) {
            return Err(invalid(format!("id de material duplicado: '{}'", m.id)));
        }
        validate_material(i, m, state)?;
        out.push(resolve_one(m, state));
    }
    Ok(out)
}

/// Barton-Bandis with the strength state applied: JRC = 0 in the residual state, `τ = σ′n·tan φr` (F8.6; RS2 and Hoek,
/// eq. 2).
fn barton_bandis_params(phi_r: f64, jrc: f64, jcs: f64, residual: bool) -> BartonBandisParams {
    BartonBandisParams {
        phi_r,
        jrc: if residual { 0.0 } else { jrc },
        jcs,
    }
}

/// The strength of a joint set (already validated) with the strength state applied (F8.5, F8.6).
fn joint_law(s: &JointStrength, residual: bool) -> JointLaw {
    match s.model {
        JointModel::MohrCoulomb => {
            let (c, phi) = match (residual, s.residual) {
                (true, Some(r)) => (r.cohesion, r.friction_angle),
                _ => (
                    s.cohesion.unwrap_or_default(),
                    s.friction_angle.unwrap_or_default(),
                ),
            };
            JointLaw::Linear {
                cohesion: c,
                tan_phi: phi.to_radians().tan(),
            }
        }
        JointModel::BartonBandis => JointLaw::BartonBandis(barton_bandis_params(
            s.phi_r.unwrap_or_default(),
            s.jrc.unwrap_or_default(),
            s.jcs.unwrap_or_default(),
            residual,
        )),
        JointModel::ShearNormal => JointLaw::ShearNormal(ShearNormalParams {
            points: s.strength_curve.clone().unwrap_or_default(),
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn material(cohesion: f64, tan_phi: f64, profile: Option<SuProfile>) -> ResolvedMaterial {
        ResolvedMaterial {
            unit_weight: 20.0,
            unit_weight_sat: None,
            cohesion,
            tan_phi,
            ru: None,
            profile,
            law: StrengthLaw::Linear,
            friction_angle: 0.0,
            anisotropy: None,
            joint_windows: Vec::new(),
            joint_laws: Vec::new(),
        }
    }

    #[test]
    fn mohr_coulomb_returns_the_stored_values() {
        let m = material(3.0, 19.6_f64.to_radians().tan(), None);
        for y in [-1e9, 0.0, 12.5, 1e9] {
            let (c, t) = resolve(&m, y);
            assert_eq!(c.to_bits(), 3.0_f64.to_bits());
            assert_eq!(t.to_bits(), 19.6_f64.to_radians().tan().to_bits());
        }
    }

    #[test]
    fn constant_undrained_is_cohesion_with_zero_friction() {
        let m = material(25.0, 0.0_f64.to_radians().tan(), None);
        assert_eq!(resolve(&m, 31.0), (25.0, 0.0));
        assert_eq!(resolve(&m, -1e6), (25.0, 0.0));
    }

    #[test]
    fn linear_profile_is_su_at_the_datum_and_grows_downward() {
        let p = SuProfile {
            datum: 35.0,
            gradient: 1.0,
            limit: None,
        };
        let m = material(10.0, 0.0, Some(p));
        assert_eq!(resolve(&m, 35.0), (10.0, 0.0));
        assert_eq!(resolve(&m, 25.0), (20.0, 0.0));
        assert_eq!(resolve(&m, 40.0), (5.0, 0.0));
        // Above the datum it never goes below 0.
        assert_eq!(resolve(&m, 60.0), (0.0, 0.0));
    }

    #[test]
    fn limit_is_a_maximum_for_a_positive_gradient_and_a_minimum_for_a_negative_one() {
        let up = material(
            10.0,
            0.0,
            Some(SuProfile {
                datum: 35.0,
                gradient: 2.0,
                limit: Some(30.0),
            }),
        );
        assert_eq!(resolve(&up, 30.0).0, 20.0);
        assert_eq!(resolve(&up, 20.0).0, 30.0);
        assert_eq!(resolve(&up, 0.0).0, 30.0);
        let down = material(
            50.0,
            0.0,
            Some(SuProfile {
                datum: 35.0,
                gradient: -2.0,
                limit: Some(20.0),
            }),
        );
        assert_eq!(resolve(&down, 30.0).0, 40.0);
        assert_eq!(resolve(&down, 20.0).0, 20.0);
        assert_eq!(resolve(&down, 0.0).0, 20.0);
        // A limit of 0 with a positive gradient makes Su = 0 everywhere.
        let zero = material(
            10.0,
            0.0,
            Some(SuProfile {
                datum: 35.0,
                gradient: 1.0,
                limit: Some(0.0),
            }),
        );
        assert_eq!(resolve(&zero, 10.0), (0.0, 0.0));
    }

    #[test]
    fn the_new_laws_resolve_to_zero_strength() {
        let hb = ResolvedMaterial {
            law: StrengthLaw::HoekBrown(HoekBrownParams::new(30_000.0, 0.5, 1e-4, 0.5)),
            ..material(0.0, 0.0, None)
        };
        assert_eq!(resolve(&hb, 10.0), (0.0, 0.0));
        let sh = ResolvedMaterial {
            law: StrengthLaw::Shansep(ShansepParams {
                ratio: 0.25,
                exponent: 0.8,
                ocr: OcrSource::Ocr(1.5),
            }),
            ..material(0.0, 0.0, None)
        };
        assert_eq!(resolve(&sh, 10.0), (0.0, 0.0));
    }

    #[test]
    fn hoek_brown_mb_s_a_matches_the_published_values() {
        // X25 §1.2: GSI 20, mi 10, D 1.
        let (mb, s, a) = hoek_brown_mb_s_a(20.0, 10.0, 1.0);
        assert!((mb - 0.0329851).abs() < 1e-7, "{mb}");
        assert!((s - 1.6196e-6).abs() < 1e-10, "{s}");
        assert!((a - 0.543721).abs() < 1e-6, "{a}");
        // X25 §1.3 (Hammah example 1): GSI 5, mi 2, D 0.
        let (mb, s, a) = hoek_brown_mb_s_a(5.0, 2.0, 0.0);
        assert!((mb - 0.067225).abs() < 1e-6, "{mb}");
        assert!((s - 2.6048e-5).abs() < 1e-9, "{s}");
        assert!((a - 0.61921).abs() < 1e-5, "{a}");
    }

    /// M2-0E (E19a, `PROPUESTA.md` §7.2): `resolve_one` is what `resolve_materials` pushes for each material, for every
    /// material of every verification case and example (all models of strength, both strength states), and it is total
    /// on a validated material whose parameter was replaced (what a sample of `prob` does).
    #[test]
    fn resolve_one_is_the_body_of_resolve_materials() {
        use crate::model::StrengthState;
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        let mut files: Vec<std::path::PathBuf> = Vec::new();
        for dir in ["verification/cases", "verification/pending/F3B", "examples"] {
            for entry in std::fs::read_dir(root.join(dir)).expect("directory") {
                let path = entry.expect("entry").path();
                if path.extension().is_some_and(|e| e == "json") {
                    files.push(path);
                }
            }
        }
        let (mut checked, mut materials) = (0, 0);
        for path in files {
            let text = std::fs::read_to_string(&path).expect("file");
            let doc: serde_json::Value = serde_json::from_str(&text).expect("json");
            let model_json = doc.get("model").cloned().unwrap_or(doc);
            let Ok(mut model) = serde_json::from_value::<Model>(model_json) else {
                continue;
            };
            for state in [StrengthState::Peak, StrengthState::Residual] {
                model.analysis.strength_state = Some(state);
                // Under `residual` a document may be invalid (it needs the residual pair): only the ones that resolve.
                let Ok(all) = resolve_materials(&model) else {
                    continue;
                };
                let one_by_one: Vec<ResolvedMaterial> = model
                    .materials
                    .iter()
                    .map(|m| resolve_one(m, state))
                    .collect();
                assert_eq!(all, one_by_one, "{}", path.display());
                checked += 1;
                materials += all.len();
            }
        }
        assert!(
            checked > 150 && materials > 150,
            "{checked} models, {materials} materials"
        );
    }

    #[test]
    fn resolve_one_recomputes_tan_phi_and_the_hoek_brown_constants_from_the_replaced_field() {
        use crate::model::StrengthState;
        let mut mc = Material {
            id: "m".into(),
            name: "m".into(),
            model: MaterialModel::MohrCoulomb,
            unit_weight: 20.0,
            unit_weight_sat: None,
            cohesion: Some(5.0),
            friction_angle: Some(30.0),
            ru: None,
            undrained_strength: None,
            strength_datum: None,
            strength_gradient: None,
            strength_limit: None,
            ucs: None,
            gsi: None,
            mi: None,
            disturbance: None,
            shansep: None,
            phi_r: None,
            jrc: None,
            jcs: None,
            strength_curve: None,
            anisotropy: None,
            joints: None,
            residual: None,
            role: None,
            piezometric: None,
            pore_grid: None,
            hu: None,
            bbar: None,
            bbar_fill: None,
            drawdown: None,
        };
        let a = resolve_one(&mc, StrengthState::Peak);
        assert_eq!((a.cohesion, a.tan_phi), (5.0, 30.0_f64.to_radians().tan()));
        mc.friction_angle = Some(35.0);
        mc.cohesion = Some(7.5);
        let b = resolve_one(&mc, StrengthState::Peak);
        assert_eq!((b.cohesion, b.tan_phi), (7.5, 35.0_f64.to_radians().tan()));
        assert_eq!(b.friction_angle, 35.0);
        // Hoek-Brown: (mb, s, a) come from the same function as the deterministic analysis.
        let mut hb = Material {
            model: MaterialModel::HoekBrown,
            cohesion: None,
            friction_angle: None,
            ucs: Some(60.0),
            gsi: Some(45.0),
            mi: Some(10.0),
            disturbance: Some(0.2),
            ..mc
        };
        let law = |m: &Material| match resolve_one(m, StrengthState::Peak).law {
            StrengthLaw::HoekBrown(p) => p,
            other => panic!("{other:?}"),
        };
        let (mb, s, a) = hoek_brown_mb_s_a(45.0, 10.0, 0.2);
        assert_eq!(law(&hb), HoekBrownParams::new(60.0, mb, s, a));
        hb.gsi = Some(55.0);
        let (mb, s, a) = hoek_brown_mb_s_a(55.0, 10.0, 0.2);
        assert_eq!(law(&hb), HoekBrownParams::new(60.0, mb, s, a));
    }
}
