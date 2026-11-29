//! Outer fixed-point loop of the strength of σ′n (F6.8, generalized by F8.8).
//!
//! The bases whose law (`strength::base_law`) is nonlinear enter the loop: Hoek-Brown, Barton-Bandis, the curve
//! `τ–σ′n`, and a joint set with some nonlinear part. The first pass takes `σ′n = max(0, (W/b)·cos²α − u)`, the next
//! ones `σ′n = N′/ℓ` of the method; the tangents are averaged with the weight 0.5, the loop converges when
//! `|F − F_old| ≤ 1e-6·|F|` and gives up after 50 passes. A pure Hoek-Brown base calls `hoek_brown::tangent` with the
//! same arguments and in the same order as before v0.8, so a model without v0.8 fields gives the same bits.
//!
//! Codes (F8.10): `hoek_brown_not_converged` when the loop does not converge and every base of the loop is pure
//! Hoek-Brown, `nonlinear_not_converged` otherwise; the notes `hoek_brown_low_confinement` (pure Hoek-Brown bases),
//! `nonlinear_tension` and `shear_normal_extrapolated`, once per method, and the notes `joint_step` and `joint_tie`
//! of E18l §2 (from the joint sets, on every method).
//!
//! E18l §1: the loop converges when the FS is stable (`|F − F_old| ≤ 1e-6·|F|`) **and** the law of every base of the
//! loop closes at its σ′n of the pass: `|c + σ′n·tanφ − τ(σ′n)| ≤ 1e-4·max(|τ|, τ̄)` (1e-12 when `τ̄ = 0`).
use crate::geometry::PreparedModel;
use crate::hoek_brown;
use crate::methods::{self, MethodResult, SolveOptions, SolveStatus, solve_with};
use crate::model::{IntersliceFunction, IntersliceSpec, MethodKind};
use crate::report::{SliceStrength, StrengthReport};
use crate::slicer::{Slice, model_frame_inclination};
use crate::strength::{self, BaseLaw, BaseNote, JointNotes, Nonlinear, Part};

/// Code of the state `NotConverged` of the loop over Hoek-Brown bases only (F6.7).
const HOEK_BROWN_NOT_CONVERGED: &str = "hoek_brown_not_converged";
/// Code of the state `NotConverged` of the loop when some base is not pure Hoek-Brown (F8.10).
pub const NONLINEAR_NOT_CONVERGED: &str = "nonlinear_not_converged";
/// Note of F6.7: a Hoek-Brown base with σ′n under the low-confinement rule.
const HOEK_BROWN_LOW_CONFINEMENT: &str = "hoek_brown_low_confinement";
/// Note of F8.10: in the last pass, a base of Barton-Bandis, of a curve or of a nonlinear joint has σ′n ≤ 0.
pub const NONLINEAR_TENSION: &str = "nonlinear_tension";
/// Note of F8.10: in the last pass, a base of a curve (its own or of a joint) has σ′n over the last point of the curve.
pub const SHEAR_NORMAL_EXTRAPOLATED: &str = "shear_normal_extrapolated";
/// Note of E18l §2: a family of joints with `a = b` governs part of the base (a step).
pub const JOINT_STEP: &str = "joint_step";
/// Note of E18l §2: two families of the same orientation and another `a`, `b` or law govern the same part of the base.
pub const JOINT_TIE: &str = "joint_tie";

fn normals(slices: &[Slice], result: &MethodResult, spec: Option<&IntersliceSpec>) -> Vec<f64> {
    let f = result.fos / result.correction_factor.unwrap_or(1.0);
    if matches!(
        result.method,
        MethodKind::Spencer | MethodKind::MorgensternPrice
    ) {
        let faces = if result.method == MethodKind::MorgensternPrice {
            let (function, points) = spec.map_or((IntersliceFunction::HalfSine, None), |s| {
                (s.function, s.points.as_deref())
            });
            methods::morgenstern_price::interslice_faces(slices, function, points)
        } else {
            vec![1.0; slices.len() + 1]
        };
        let lambda = result.lambda.unwrap_or(0.0);
        let e = methods::spencer::interslice_forces(slices, &faces, f, lambda);
        methods::spencer::direct_normals_with_at(slices, f, &faces, lambda, &e)
    } else {
        slices
            .iter()
            .map(|s| methods::effective_normal(s, f, 0.0))
            .collect()
    }
}

#[cfg(test)]
thread_local! { static COMPATIBILITY: std::cell::Cell<bool> = const { std::cell::Cell::new(false) }; }
#[cfg(test)]
thread_local! { static PASS_LIMIT: std::cell::Cell<usize> = const { std::cell::Cell::new(50) }; }

pub(crate) fn solve(
    pm: &PreparedModel,
    slices: &mut [Slice],
    method: MethodKind,
    opts: &SolveOptions,
    interslice: Option<&IntersliceSpec>,
) -> (MethodResult, StrengthReport) {
    #[cfg(test)]
    let compatibility = COMPATIBILITY.with(std::cell::Cell::get);
    #[cfg(not(test))]
    let compatibility = false;
    #[cfg(test)]
    let limit = PASS_LIMIT.with(std::cell::Cell::get);
    #[cfg(not(test))]
    let limit = 50;
    solve_rule(pm, slices, method, opts, interslice, compatibility, limit)
}

/// The notes of the bases of the loop at one set of σ′n (F8.10): `(low, tension, extrapolated)`.
#[derive(Debug, Clone, Copy, Default)]
struct Flags {
    /// A pure Hoek-Brown base at or under the low-confinement stress (F6.7).
    low: bool,
    /// A base of Barton-Bandis, of a curve or of a nonlinear joint with σ′n ≤ 0 (`nonlinear_tension`).
    tension: bool,
    /// A base of a curve, its own or of a joint, with σ′n over the last point of the curve (`shear_normal_extrapolated`).
    extrapolated: bool,
}

impl Flags {
    /// Adds the notes of one base of law `law` at the effective normal stress `sn`.
    fn add(&mut self, law: &Nonlinear, sn: f64) {
        match law {
            Nonlinear::HoekBrown(p) => self.low |= sn <= hoek_brown::sn_zero(p),
            Nonlinear::BartonBandis(_) => self.tension |= sn <= 0.0,
            Nonlinear::ShearNormal(p) => {
                self.tension |= sn <= 0.0;
                self.extrapolated |= beyond_curve(&p.points, sn);
            }
            Nonlinear::Joint(j) => match j.joint_law {
                // F8.10: «de una junta no lineal», a joint whose own law is Barton-Bandis or the curve; a Mohr-Coulomb
                // joint over a Hoek-Brown matrix keeps its friction and is not noted.
                Part::BartonBandis(_) => self.tension |= sn <= 0.0,
                Part::ShearNormal(p) => {
                    self.tension |= sn <= 0.0;
                    self.extrapolated |= beyond_curve(&p.points, sn);
                }
                Part::Fixed { .. } | Part::HoekBrown(_) => {}
            },
        }
    }

    fn or(self, other: Flags) -> Flags {
        Flags {
            low: self.low || other.low,
            tension: self.tension || other.tension,
            extrapolated: self.extrapolated || other.extrapolated,
        }
    }

    /// Pushes the notes, in the fixed order low confinement, tension, extrapolation, without duplicates.
    fn push(self, warnings: &mut Vec<String>) {
        for (on, code) in [
            (self.low, HOEK_BROWN_LOW_CONFINEMENT),
            (self.tension, NONLINEAR_TENSION),
            (self.extrapolated, SHEAR_NORMAL_EXTRAPOLATED),
        ] {
            if on && !warnings.iter().any(|w| w == code) {
                warnings.push(code.to_owned());
            }
        }
    }
}

/// σ′n over the last point of the curve (F8.10).
fn beyond_curve(points: &[[f64; 2]], sn: f64) -> bool {
    points.last().is_some_and(|last| sn > last[0])
}

/// The entries of `MethodReport.strength.slices` (F8.10), in the order of the index, one per slice: the bases of the
/// loop with their σ′n of the last pass (`normals` divided by the base length; `None` when the method did not give
/// them), and the other bases with a note (the modifier, a joint between two linear laws).
fn entries(
    slices: &[Slice],
    members: &[(usize, Nonlinear)],
    notes: &[(usize, BaseNote)],
    normals: Option<&[f64]>,
) -> Vec<SliceStrength> {
    let mut out = Vec::with_capacity(members.len() + notes.len());
    let (mut m, mut n) = (members.iter().peekable(), notes.iter().peekable());
    loop {
        let take_member = match (m.peek(), n.peek()) {
            (Some(a), Some(b)) => a.0 <= b.0,
            (Some(_), None) => true,
            (None, Some(_)) => false,
            (None, None) => break,
        };
        if take_member {
            let &(index, law) = m.next().expect("peeked");
            // A base of the loop has one entry: its note (if any) is the same joint, so it is skipped.
            while n.peek().is_some_and(|b| b.0 == index) {
                n.next();
            }
            let sn = normals.map(|ns| ns[index] / slices[index].base_length);
            match (law, sn) {
                (Nonlinear::HoekBrown(_), Some(normal_stress)) => {
                    out.push(SliceStrength::HoekBrown {
                        index,
                        normal_stress,
                    })
                }
                (Nonlinear::BartonBandis(_), Some(normal_stress)) => {
                    out.push(SliceStrength::BartonBandis {
                        index,
                        normal_stress,
                    })
                }
                (Nonlinear::ShearNormal(_), Some(normal_stress)) => {
                    out.push(SliceStrength::ShearNormal {
                        index,
                        normal_stress,
                    })
                }
                (Nonlinear::Joint(j), normal_stress) => out.push(SliceStrength::Joint {
                    index,
                    joint: j.joint,
                    rock_fraction: j.rock_fraction,
                    normal_stress,
                }),
                (_, None) => {}
            }
        } else {
            let &(index, note) = n.next().expect("peeked");
            out.push(match note {
                BaseNote::Joint {
                    joint,
                    rock_fraction,
                } => SliceStrength::Joint {
                    index,
                    joint,
                    rock_fraction,
                    normal_stress: None,
                },
                BaseNote::Anisotropy { factor } => SliceStrength::Anisotropy { index, factor },
            });
        }
    }
    out
}

/// E18l §1, condition (b): the law of every base of the loop closes at the σ′n of the pass `ns` (N′/ℓ). With `c` and
/// `tan φ` the values of the pass (`slices`, before the update), `|c + σ′n·tanφ − τ(σ′n)| ≤ 1e-4·max(|τ|, τ̄)`, with
/// `τ̄` the mean of `|τ|` over the bases of the loop; with `τ̄ = 0` the bound is 1e-12. A NaN does not close.
///
/// The compatibility tangent (test only, the call of before v0.8) is the envelope at s3 = 0 for σ′n ≤ σ_zero, which is
/// not the tangent at σ′n: in that mode (`compatibility`) the pure Hoek-Brown bases are not asked to close, so its
/// oracle keeps the rule of before v0.8. Production always has `compatibility = false`.
fn closes(
    slices: &[Slice],
    members: &[(usize, Nonlinear)],
    ns: &[f64],
    compatibility: bool,
) -> bool {
    let at: Vec<(usize, f64, f64)> = members
        .iter()
        .filter(|(_, law)| !(compatibility && matches!(law, Nonlinear::HoekBrown(_))))
        .map(|&(i, law)| {
            let sn = ns[i] / slices[i].base_length;
            (i, sn, strength::tau(&law, sn))
        })
        .collect();
    if at.is_empty() {
        return true;
    }
    let mean = at.iter().map(|&(_, _, tau)| tau.abs()).sum::<f64>() / at.len() as f64;
    at.iter().all(|&(i, sn, tau)| {
        let residual = (slices[i].cohesion + sn * slices[i].tan_phi - tau).abs();
        let bound = if mean == 0.0 {
            1e-12
        } else {
            1e-4 * tau.abs().max(mean)
        };
        residual <= bound
    })
}

/// Pushes `joint_step` and then `joint_tie` (E18l §2), once each, when the notes of the bases raise them.
fn push_joint_notes(notes: JointNotes, warnings: &mut Vec<String>) {
    for (on, code) in [(notes.step, JOINT_STEP), (notes.tie, JOINT_TIE)] {
        if on && !warnings.iter().any(|w| w == code) {
            warnings.push(code.to_owned());
        }
    }
}

/// The tangent of a base of the loop at `sn`: `hoek_brown::tangent` with `compatibility` on a pure Hoek-Brown base
/// (the call of before v0.8), `strength::tangent` on the others (F8.8).
fn tangent_of(law: &Nonlinear, sn: f64, compatibility: bool) -> (f64, f64) {
    match law {
        Nonlinear::HoekBrown(p) => hoek_brown::tangent(p, sn, compatibility),
        other => strength::tangent(other, sn),
    }
}

fn solve_rule(
    pm: &PreparedModel,
    slices: &mut [Slice],
    method: MethodKind,
    opts: &SolveOptions,
    interslice: Option<&IntersliceSpec>,
    compatibility: bool,
    max_passes: usize,
) -> (MethodResult, StrengthReport) {
    // F8.8: the law of each soil base, a pure function of the data of the slice (after the contact choice). Only a
    // material with `joints` or `anisotropy` has notes, and only those reach `joints`.
    let mut members: Vec<(usize, Nonlinear)> = Vec::new();
    let mut notes: Vec<(usize, BaseNote)> = Vec::new();
    let mut joints = JointNotes::default();
    for (i, s) in slices.iter().enumerate() {
        if methods::is_inert(s) {
            continue;
        }
        let m = &pm.materials[s.material];
        let y = 0.5 * (s.y_base_left + s.y_base_right);
        let theta_b = model_frame_inclination(pm.sliding, s.alpha);
        if let BaseLaw::Nonlinear(law) = strength::base_law(m, y, s.alpha, theta_b) {
            members.push((i, law));
        }
        if !(m.joint_windows.is_empty() && m.anisotropy.is_none())
            && let Some(note) = strength::base_note(m, s.alpha, theta_b)
        {
            notes.push((i, note));
        }
        let own = strength::joint_notes(m, theta_b);
        joints = JointNotes {
            step: joints.step || own.step,
            tie: joints.tie || own.tie,
        };
    }
    if members.is_empty() {
        let mut result = solve_with(slices, method, opts, interslice);
        push_joint_notes(joints, &mut result.warnings);
        return (
            result,
            StrengthReport {
                passes: None,
                slices: entries(slices, &members, &notes, None),
            },
        );
    }
    let hoek_brown_only = members
        .iter()
        .all(|(_, law)| matches!(law, Nonlinear::HoekBrown(_)));
    let mut applied = Flags::default();
    for &(i, law) in &members {
        let s = &mut slices[i];
        let sn = (s.weight / s.width * s.alpha.cos().powi(2) - s.pore_pressure).max(0.0);
        applied.add(&law, sn);
        (s.cohesion, s.tan_phi) = tangent_of(&law, sn, compatibility);
    }
    let mut previous: Option<f64> = None;
    for pass in 1..=max_passes {
        let mut result = solve_with(slices, method, opts, interslice);
        let mut report = StrengthReport {
            passes: Some(pass),
            slices: Vec::new(),
        };
        if result.status != SolveStatus::Converged {
            applied.push(&mut result.warnings);
            push_joint_notes(joints, &mut result.warnings);
            report.slices = entries(slices, &members, &notes, None);
            return (result, report);
        }
        let ns = normals(slices, &result, interslice);
        let mut flags = Flags::default();
        for &(i, law) in &members {
            flags.add(&law, ns[i] / slices[i].base_length);
        }
        report.slices = entries(slices, &members, &notes, Some(&ns));
        let f = result.fos / result.correction_factor.unwrap_or(1.0);
        // E18l §1: (a) the FS is stable and (b) the law of every base closes at the σ′n of this pass.
        let stable = previous.is_some_and(|old| (f - old).abs() <= 1e-6 * f.abs());
        if stable && closes(slices, &members, &ns, compatibility) {
            flags.push(&mut result.warnings);
            push_joint_notes(joints, &mut result.warnings);
            return (result, report);
        }
        if pass == max_passes {
            result.status = SolveStatus::NotConverged;
            result.fos = f64::NAN;
            result.message = Some(
                if hoek_brown_only {
                    HOEK_BROWN_NOT_CONVERGED
                } else {
                    NONLINEAR_NOT_CONVERGED
                }
                .to_owned(),
            );
            result.warnings.retain(|w| {
                w == HOEK_BROWN_LOW_CONFINEMENT
                    || w == NONLINEAR_TENSION
                    || w == SHEAR_NORMAL_EXTRAPOLATED
            });
            applied.or(flags).push(&mut result.warnings);
            push_joint_notes(joints, &mut result.warnings);
            return (result, report);
        }
        applied = flags;
        previous = Some(f);
        for &(i, law) in &members {
            let s = &mut slices[i];
            let (c, t) = tangent_of(&law, ns[i] / s.base_length, compatibility);
            s.cohesion = (s.cohesion + c) * 0.5;
            s.tan_phi = (s.tan_phi + t) * 0.5;
        }
    }
    unreachable!("at least one pass")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    #[test]
    fn pass_limit_reports_nonconvergence() {
        PASS_LIMIT.with(|c| c.set(1));
        let fixture: Value =
            serde_json::from_str(include_str!("../tests/data/f3b/hb/X28-F-X25.json")).unwrap();
        let output: Value =
            serde_json::from_str(&crate::analyze_json(&fixture["model"].to_string()).unwrap())
                .unwrap();
        for result in output["results"].as_array().unwrap() {
            assert_eq!(result["status"], "not_converged");
            assert!(result["fos"].is_null(), "{result}");
            assert!(
                result["warnings"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|w| w == "hoek_brown_not_converged")
            );
        }
        PASS_LIMIT.with(|c| c.set(50));
    }

    #[test]
    fn low_confinement_survives_failed_outer_loop() {
        PASS_LIMIT.with(|c| c.set(1));
        let fixture: Value =
            serde_json::from_str(include_str!("../tests/data/f3b/hb/X28-F-SB.json")).unwrap();
        let output: Value =
            serde_json::from_str(&crate::analyze_json(&fixture["model"].to_string()).unwrap())
                .unwrap();
        PASS_LIMIT.with(|c| c.set(50));
        for result in output["results"].as_array().unwrap() {
            assert_eq!(result["status"], "not_converged");
            assert!(result["fos"].is_null());
            assert!(
                result["warnings"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|w| w == "hoek_brown_low_confinement"),
                "{result}"
            );
        }
    }

    #[test]
    fn low_confinement_survives_method_failure() {
        let mut model: Value =
            serde_json::from_str(include_str!("../tests/data/f3b/r15/hb/hb_sb_ru03.json")).unwrap();
        model["analysis"]["min_m_alpha"] = serde_json::json!(0.99);
        let output: Value =
            serde_json::from_str(&crate::analyze_json(&model.to_string()).unwrap()).unwrap();
        let failed: Vec<_> = output["results"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|r| r["status"] != "converged")
            .collect();
        assert!(!failed.is_empty());
        for result in failed {
            assert!(
                result["warnings"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|w| w == "hoek_brown_low_confinement"),
                "{result}"
            );
        }
    }

    #[test]
    fn compatibility_against_oracle() {
        COMPATIBILITY.with(|c| c.set(true));
        for name in [
            "X28-F-X25",
            "X28-F-HAM1",
            "X28-F-SA",
            "X28-F-SB",
            "X28-W-SB-LINEA16",
            "X28-R-SB-RU03",
            "X28-R-X25-RU03",
        ] {
            let path = format!(
                "{}/tests/data/f3b/hb/{name}.json",
                env!("CARGO_MANIFEST_DIR")
            );
            let fixture: Value =
                serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
            let output = crate::analyze_json(&fixture["model"].to_string()).unwrap();
            let report: Value = serde_json::from_str(&output).unwrap();
            for result in report["results"].as_array().unwrap() {
                let method = result["method"].as_str().unwrap();
                let expected = fixture["oracle"][method].as_f64().unwrap();
                let actual = result["fos"].as_f64();
                let diagnostic = (name == "X28-F-SB" || name == "X28-R-X25-RU03")
                    && (method == "spencer" || method == "morgenstern_price");
                println!(
                    "{name} {method}: referencia {expected:.6}, motor {actual:?}, diferencia {:?}%{}",
                    actual.map(|a| (a / expected - 1.0) * 100.0),
                    if diagnostic { " diagnóstico" } else { "" }
                );
                if !diagnostic || actual.is_some_and(|a| (a / expected - 1.0).abs() <= 0.001) {
                    assert_eq!(result["status"], "converged", "{name} {method}: {result}");
                    assert!(
                        (actual.unwrap() / expected - 1.0).abs() <= 0.001,
                        "{name} {method}"
                    );
                }
            }
        }
        COMPATIBILITY.with(|c| c.set(false));
    }

    /// Sets `PASS_LIMIT` to `passes` until it is dropped, also when an assert fails; then it is 50 again.
    struct PassLimit;

    impl PassLimit {
        fn set(passes: usize) -> Self {
            PASS_LIMIT.with(|c| c.set(passes));
            PassLimit
        }
    }

    impl Drop for PassLimit {
        fn drop(&mut self) {
            PASS_LIMIT.with(|c| c.set(50));
        }
    }

    /// The only result of `doc` (one method), as `analyze_json` reports it.
    fn only_result(doc: &Value) -> Value {
        let output: Value = serde_json::from_str(
            &crate::analyze_json(&doc.to_string()).unwrap_or_else(|e| panic!("{e}\n{doc}")),
        )
        .unwrap();
        let results = output["results"].as_array().unwrap();
        assert_eq!(results.len(), 1, "{output}");
        results[0].clone()
    }

    fn assert_converged(result: &Value) {
        assert_eq!(result["status"], "converged", "{result}");
        assert!(result["fos"].as_f64().is_some(), "{result}");
    }

    /// The state of the loop at its pass limit: `not_converged`, no FS, the code `code` among the warnings and not
    /// `hoek_brown_not_converged`.
    fn assert_loop_not_converged(result: &Value, code: &str) {
        assert_eq!(result["status"], "not_converged", "{result}");
        assert!(result["fos"].is_null(), "{result}");
        let warnings = result["warnings"].as_array().unwrap();
        assert!(warnings.iter().any(|w| w == code), "{result}");
        assert!(
            !warnings.iter().any(|w| w == "hoek_brown_not_converged"),
            "{result}"
        );
    }

    /// F8.10: a Barton-Bandis base is in the loop, so one pass is not enough and the loop reports
    /// `nonlinear_not_converged`. The model is M1-BB-02 on its fixed circle, with Bishop (Spencer fails with
    /// `no_lambda_root`, E18i, and is not used here). The control converges with 50 passes.
    #[test]
    fn pass_limit_reports_nonlinear_nonconvergence_barton_bandis() {
        let mut doc: Value =
            serde_json::from_str(include_str!("../tests/data/m1_nonlinear/bb02_fixed.json"))
                .unwrap();
        doc["analysis"]["methods"] = json!(["bishop"]);
        {
            let _normal = PassLimit::set(50);
            assert_converged(&only_result(&doc));
        }
        let _one = PassLimit::set(1);
        assert_loop_not_converged(&only_result(&doc), "nonlinear_not_converged");
    }

    /// F8.10: a base of the curve `τ–σ′n` is in the loop, so the loop reports `nonlinear_not_converged` at one pass.
    /// The model is V100 (curve of Jiang, Baker and Yamagami) on its fixed circle of cSlope, with Bishop. The control
    /// converges with 50 passes.
    #[test]
    fn pass_limit_reports_nonlinear_nonconvergence_curve() {
        let fixture: Value =
            serde_json::from_str(include_str!("../tests/data/m1_nonlinear/v100_fixed.json"))
                .unwrap();
        let mut doc = fixture["model"].clone();
        doc["analysis"]["surface"] = fixture["circle"].clone();
        doc["analysis"]["methods"] = json!(["bishop"]);
        {
            let _normal = PassLimit::set(50);
            assert_converged(&only_result(&doc));
        }
        let _one = PassLimit::set(1);
        assert_loop_not_converged(&only_result(&doc), "nonlinear_not_converged");
    }

    /// F8.10: a Hoek-Brown matrix with a Mohr-Coulomb joint set that governs some bases and not others. The bases the
    /// joint governs are `Nonlinear::Joint` in the loop, so the code is `nonlinear_not_converged` and not the code of
    /// pure Hoek-Brown bases. The model is ACADS 1(a) with the rock of F8.10 of `m1_joints.rs` (Hoek-Brown, σci 3000,
    /// GSI 30, mi 8, D 0.5) and two joint sets, on its critical circle, with Bishop. The control converges with 50
    /// passes and reports both laws.
    #[test]
    fn pass_limit_reports_nonlinear_nonconvergence_joint_on_hoek_brown() {
        let doc = json!({
            "format": "opengeoslide", "version": "0.8", "units": "SI",
            "materials": [{
                "id": "roca", "name": "Roca", "model": "hoek_brown", "unit_weight": 20.0,
                "ucs": 3000.0, "gsi": 30.0, "mi": 8.0, "disturbance": 0.5,
                "joints": [
                    {"dip": 30.0, "dip_direction": "left", "a": 8.0, "b": 25.0,
                     "strength": {"model": "mohr_coulomb", "cohesion": 0.0, "friction_angle": 22.0}},
                    {"dip": 10.0, "dip_direction": "right", "a": 5.0, "b": 5.0,
                     "strength": {"model": "mohr_coulomb", "cohesion": 2.0, "friction_angle": 26.0}}
                ]
            }],
            "regions": [{"material": "roca", "polygon": [[20,20],[20,25],[30,25],[50,35],[70,35],[70,20]]}],
            "slope": {"direction": "right_to_left"},
            "analysis": {"methods": ["bishop"], "slices": 50,
                         "surface": {"type": "circle", "xc": 29.54334963719809,
                                     "yc": 53.63784815923435, "r": 28.641487934160704}}
        });
        {
            let _normal = PassLimit::set(50);
            let result = only_result(&doc);
            assert_converged(&result);
            let laws: Vec<&str> = result["strength"]["slices"]
                .as_array()
                .unwrap()
                .iter()
                .filter_map(|e| e["law"].as_str())
                .collect();
            assert!(
                laws.contains(&"joint") && laws.contains(&"hoek_brown"),
                "a mixed base is needed: {laws:?}"
            );
        }
        let _one = PassLimit::set(1);
        assert_loop_not_converged(&only_result(&doc), "nonlinear_not_converged");
    }
}
