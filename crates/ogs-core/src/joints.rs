//! The modifier `anisotropy` (F8.4) and the joint sets `joints` (F8.5) of a material: the functions of the angle of a
//! slice base.
//!
//! M1-0 froze these signatures (amendment E18c of `briefs/07_CONTRATOS_M1.md`) and M1-E1 filled the bodies. A signature
//! changes only by an amendment of that contract.
//!
//! Every angle of this module is in **degrees**. The two frames of F8.0:
//! - the modifier reads `alpha_deg`, the inclination of the base in the frame of the **sliding** (positive where the
//!   base goes down in the direction of the sliding: the `alpha` of the slice, `slicer.rs`, converted to degrees). It is
//!   not reflected in the mirror image of a model;
//! - a joint reads `theta_b_deg`, the inclination of the base in the frame of the **model**,
//!   `atan((y_right − y_left)/width)` in degrees, counter-clockwise from +x; on a polyline it is the inclination of the
//!   declared segment that holds the base (E18q §1, E18r). In the mirror image of a model the
//!   `dip_direction` of a joint is reflected with it.
//!
//! The callers are `strength::base_law`, `strength::base_note`, `strength::tangent`, `strength::tau` and the SHANSEP
//! hook (`shansep::apply`, `slicer::resolve_contact`). A material without `anisotropy` or `joints` never reaches
//! this module, so a model without v0.8 fields gives the bits of before v0.8 (F8.9).
//!
//! Every function is pure and has no state, so the result is the same with and without `parallel` (F8.8).

use crate::model::DipDirection;

/// The geometry of one joint set of a material (F8.5), as validated: `dip` in `[0, 90]`, `0 ≤ a ≤ b ≤ 90`, all in
/// degrees, in the frame of the model.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct JointWindow {
    /// Apparent dip in the section.
    pub dip: f64,
    /// `Right` dips down toward +x, `Left` toward −x.
    pub dip_direction: DipDirection,
    /// Up to `a` degrees between the base and the joint, the joint governs (`t = 0`).
    pub a: f64,
    /// From `b` degrees on, the rock governs (`t = 1`).
    pub b: f64,
}

/// `f(α)` of the modifier `anisotropy` (F8.4).
///
/// - `points`: the pairs `[α°, f]` of the material, as validated: 2 to 50, finite, α in `[−90, 90]` strictly
///   increasing, `f ≥ 0`.
/// - `alpha_deg`: the inclination of the base in the frame of the sliding, in degrees (see the module), finite.
///
/// Linear interpolation between the points and a constant value outside the ends (`f` of the first point below the
/// first α, `f` of the last one above the last α), as in cSlope (`strength.rs:757-783`). The result is finite and
/// `≥ 0`. The callers multiply: `c·f` and `φ·f` (in degrees) in Mohr-Coulomb, `Su(y)·f` in `undrained` and `Su·f` in
/// SHANSEP (F8.4).
///
/// The value at a point of the list is its `f`, bit for bit, and a stretch between two points of the same `f` gives
/// that `f`, bit for bit: a constant modifier `m` multiplies by exactly `m` in every base (G2).
///
/// Outside the contract, an empty list gives the neutral factor 1.
pub fn modifier(points: &[[f64; 2]], alpha_deg: f64) -> f64 {
    let (Some(first), Some(last)) = (points.first(), points.last()) else {
        return 1.0;
    };
    // The first point at or beyond α: 0 below the list, `len` above it.
    let k = points.partition_point(|p| p[0] < alpha_deg);
    if k == 0 {
        return first[1];
    }
    if k == points.len() {
        return last[1];
    }
    let [x1, f1] = points[k];
    if x1 == alpha_deg {
        return f1;
    }
    let [x0, f0] = points[k - 1];
    f0 + (alpha_deg - x0) / (x1 - x0) * (f1 - f0)
}

/// δ, the acute angle between a slice base and a joint (F8.5), in degrees in `[0, 90]`.
///
/// - `theta_b_deg`: the inclination of the base in the frame of the model, `atan((y_right − y_left)/width)` in degrees,
///   in `[−90, 90]`;
/// - `dip` and `dip_direction`: the joint. Its line has the angle `β = −dip` with `Right` and `β = +dip` with `Left`
///   (counter-clockwise from +x).
///
/// `δ = |θb − β|`, and `δ = 180° − δ` when `δ > 90°`: the two lines have no sense, so a base and a joint that dip to
/// opposite sides and are both nearly vertical are nearly parallel (E18a §2).
///
/// The mirror image of the base and of the joint (`−θb` and the other `dip_direction`) gives the same δ, bit for bit.
pub fn delta(theta_b_deg: f64, dip: f64, dip_direction: DipDirection) -> f64 {
    let beta = match dip_direction {
        DipDirection::Right => -dip,
        DipDirection::Left => dip,
    };
    let between = (theta_b_deg - beta).abs();
    if between > 90.0 {
        180.0 - between
    } else {
        between
    }
}

/// `t`, the weight of the rock in the strength of a base (F8.5), in `[0, 1]`: `t = 0` if `δ ≤ a` (this rule goes first,
/// so with `a = b` the base at `δ = a` is the joint), `t = 1` if `δ ≥ b`, and `t = (δ − a)/(b − a)` between them.
/// `a = b` is a step. Angles in degrees, `0 ≤ a ≤ b ≤ 90`.
pub fn rock_fraction(delta: f64, a: f64, b: f64) -> f64 {
    if delta <= a {
        0.0
    } else if delta >= b {
        1.0
    } else {
        (delta - a) / (b - a)
    }
}

/// The joint set that governs a base and its `t` (F8.5): `(k, t)`, with `k` the index in `windows` of the set with the
/// lowest [`delta`] (on a tie, the lowest index: the rule *Closest* of Slide2) and `t` its [`rock_fraction`].
///
/// - `windows`: the 1 to 4 sets of the material, in the order of `materials[i].joints`;
/// - `theta_b_deg`: as in [`delta`].
///
/// With `t = 1` the base is the matrix, on the path of today (`strength::base_law`). Only the closest set is looked
/// at: a base outside the window of the closest set is the rock, even inside the window of a set that is further away
/// (the rule «worst case» is not in v0.8, E18a §1).
///
/// Outside the contract, an empty list gives `(0, 1.0)`: the matrix.
pub fn select(windows: &[JointWindow], theta_b_deg: f64) -> (usize, f64) {
    let mut closest: Option<(usize, f64)> = None;
    for (k, w) in windows.iter().enumerate() {
        let d = delta(theta_b_deg, w.dip, w.dip_direction);
        // Strictly lower: a tie keeps the lowest index.
        if closest.is_none_or(|(_, least)| d < least) {
            closest = Some((k, d));
        }
    }
    match closest {
        Some((k, d)) => (k, rock_fraction(d, windows[k].a, windows[k].b)),
        None => (0, 1.0),
    }
}

/// The tangent `(c, tan φ)` of a base with the weight of the rock `t` in `[0, 1)` (F8.5): `joint` and `matrix` are the
/// tangents `(c, tan φ)` of the joint and of the matrix at the same σ′n (or their fixed values), and the result is
/// `((1 − t)·c_j + t·c_m, (1 − t)·tan φ_j + t·tan φ_m)`. With two linear laws it is the fixed strength of the base.
///
/// Each term is evaluated as in [`combine_tau`]: `t = 0` gives the joint and two equal parts give that part, bit for
/// bit.
pub fn combine_tangent(t: f64, joint: (f64, f64), matrix: (f64, f64)) -> (f64, f64) {
    (
        combine_tau(t, joint.0, matrix.0),
        combine_tau(t, joint.1, matrix.1),
    )
}

/// The shear strength of a base with the weight of the rock `t` in `[0, 1)` (F8.5): `(1 − t)·τ_j + t·τ_m`, where `joint`
/// and `matrix` are τ of the joint and of the matrix at the same σ′n. The contact choice uses it (F8.8).
///
/// It is evaluated as `τ_j + t·(τ_m − τ_j)`, the same value: `t = 0` gives `τ_j` and `τ_m = τ_j` gives `τ_j`, bit for
/// bit (G2: a joint equal to the rock is the rock).
pub fn combine_tau(t: f64, joint: f64, matrix: f64) -> f64 {
    joint + t * (matrix - joint)
}

/// The plumbing of M1-0 around this module (`strength::base_law`, `base_note`, `tangent` and `tau`), on resolved
/// materials: what F8.4 and F8.5 say of a base, checked where the functions above are called.
#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Model;
    use crate::strength::{self, BaseLaw, BaseNote, Nonlinear, Part, ResolvedMaterial};
    use serde_json::{Value, json};

    /// The resolved material of a document with one material (validated as in an analysis).
    fn resolved(material: Value) -> ResolvedMaterial {
        let doc = json!({
            "format": "opengeoslide", "version": "0.8", "units": "SI",
            "materials": [material],
            "regions": [{"material": material["id"], "polygon": [[0, 0], [0, 10], [10, 10], [10, 0]]}],
            "slope": {"direction": "left_to_right"},
            "analysis": {"methods": ["spencer"], "surface": {"type": "circle", "xc": 5.0, "yc": 20.0, "r": 15.0}}
        });
        let model: Model = serde_json::from_value(doc).expect("the model parses");
        strength::resolve_materials(&model)
            .expect("valid materials")
            .remove(0)
    }

    fn mc_joint(dip: f64, direction: &str, a: f64, b: f64, c: f64, phi: f64) -> Value {
        json!({"dip": dip, "dip_direction": direction, "a": a, "b": b,
               "strength": {"model": "mohr_coulomb", "cohesion": c, "friction_angle": phi}})
    }

    /// The intact rock and the two joint sets of the example *Compound Strength* of SLOPE/W (E18a §4, X43 §2.2).
    fn compound() -> ResolvedMaterial {
        resolved(json!({
            "id": "roca", "name": "Intacto", "model": "hoek_brown", "unit_weight": 20.0,
            "ucs": 20000.0, "gsi": 35.0, "mi": 10.0, "disturbance": 0.9,
            "joints": [mc_joint(50.5, "right", 1.5, 7.5, 5.0, 26.0), mc_joint(3.75, "right", 2.5, 8.75, 0.0, 18.5)]
        }))
    }

    /// E18a §4, slice 7 of *Compound Strength*: the base dips 48.5° to the right (θb = −48.5°, and it slides to the
    /// right, so α = +48.5°) with σ′n = 129.79. Set 1 governs with t = (2 − 1.5)/(7.5 − 1.5), and
    /// τ = 68.303 + t·(148.537 − 68.303) = 74.987 ± 0.01, through `base_law` and `tau`.
    #[test]
    fn slice_7_of_compound_strength_through_the_base_law() {
        let m = compound();
        let sigma = 129.79;
        let law = strength::base_law(&m, 0.0, 48.5_f64.to_radians(), (-48.5_f64).to_radians());
        let BaseLaw::Nonlinear(law) = law else {
            panic!("a Hoek-Brown matrix under a joint is nonlinear: {law:?}");
        };
        let Nonlinear::Joint(base) = law else {
            panic!("a joint governs: {law:?}");
        };
        assert_eq!(base.joint, 0, "set 1 governs");
        assert!(
            (base.rock_fraction - 0.08333).abs() <= 5e-6,
            "t = {}",
            base.rock_fraction
        );
        // The two ends of the published interpolation.
        let Part::Fixed { cohesion, tan_phi } = base.joint_law else {
            panic!("{:?}", base.joint_law);
        };
        let tau_joint = cohesion + sigma * tan_phi;
        assert!((tau_joint - 68.303).abs() <= 0.005, "{tau_joint}");
        let Part::HoekBrown(p) = base.matrix else {
            panic!("{:?}", base.matrix);
        };
        let tau_rock = crate::hoek_brown::tau_at_normal(p, sigma);
        assert!((tau_rock - 148.537).abs() <= 0.005, "{tau_rock}");
        // The base.
        let tau = strength::tau(&law, sigma);
        assert!((tau - 74.987).abs() <= 0.01, "τ = {tau}");
        // Its tangent touches the same point: the equivalent c and φ of the column of SLOPE/W (8.5903 and 27.094°,
        // read from a figure by X43 §4, so they are compared to the rounding of the figure).
        let (c, t) = strength::tangent(&law, sigma);
        assert!(((c + sigma * t) - tau).abs() <= 1e-9 * tau, "({c}, {t})");
        assert!((c - 8.5903).abs() <= 0.005, "c = {c}");
        assert!(
            (t.atan().to_degrees() - 27.094).abs() <= 0.005,
            "φ = {}",
            t.atan().to_degrees()
        );
        println!(
            "slice 7: t = {}, τ_joint = {tau_joint}, τ_rock = {tau_rock}, τ = {tau}, c = {c}, φ = {}",
            base.rock_fraction,
            t.atan().to_degrees()
        );
        assert_eq!(
            strength::base_note(&m, 48.5_f64.to_radians(), (-48.5_f64).to_radians()),
            Some(BaseNote::Joint {
                joint: 0,
                rock_fraction: base.rock_fraction
            })
        );
        // The same base seen in the mirror image (dips to the left, slides to the left) is outside every window.
        let mirrored = strength::base_law(&m, 0.0, 48.5_f64.to_radians(), 48.5_f64.to_radians());
        assert!(matches!(
            mirrored,
            BaseLaw::Nonlinear(Nonlinear::HoekBrown(_))
        ));
    }

    /// F8.5, t = 1: the base is the matrix on the path of today, the same `BaseLaw` as without `joints`, and it has
    /// no note. θb = 20° is 50° away from a set that dips 30° to the right and 40° from one at 60° to the left.
    #[test]
    fn t_one_is_the_matrix_on_the_path_of_today() {
        let joints = json!([
            mc_joint(30.0, "right", 10.0, 25.0, 0.0, 20.0),
            mc_joint(60.0, "left", 5.0, 40.0, 1.0, 15.0)
        ]);
        let (alpha, theta_b) = (20.0_f64.to_radians(), 20.0_f64.to_radians());
        // Mohr-Coulomb.
        let plain = json!({"id": "r", "name": "R", "model": "mohr_coulomb", "unit_weight": 24.0,
                           "cohesion": 40.0, "friction_angle": 32.0});
        let mut with = plain.clone();
        with["joints"] = joints.clone();
        let (plain, with) = (resolved(plain), resolved(with));
        assert_eq!(select(&with.joint_windows, 20.0), (1, 1.0));
        let (a, b) = (
            strength::base_law(&plain, 3.0, alpha, theta_b),
            strength::base_law(&with, 3.0, alpha, theta_b),
        );
        assert_eq!(a, b);
        let BaseLaw::Fixed { cohesion, tan_phi } = b else {
            panic!("{b:?}");
        };
        assert_eq!(
            (cohesion.to_bits(), tan_phi.to_bits()),
            (40.0_f64.to_bits(), 32.0_f64.to_radians().tan().to_bits())
        );
        assert_eq!(strength::base_note(&with, alpha, theta_b), None);
        // Hoek-Brown: a pure Hoek-Brown base, the one the loop solves with `hoek_brown::tangent` as before v0.8.
        let plain = json!({"id": "r", "name": "R", "model": "hoek_brown", "unit_weight": 26.0, "ucs": 60000.0,
                           "gsi": 55.0, "mi": 12.0, "disturbance": 0.7});
        let mut with = plain.clone();
        with["joints"] = joints;
        let (plain, with) = (resolved(plain), resolved(with));
        let b = strength::base_law(&with, 3.0, alpha, theta_b);
        assert_eq!(strength::base_law(&plain, 3.0, alpha, theta_b), b);
        assert!(matches!(b, BaseLaw::Nonlinear(Nonlinear::HoekBrown(_))));
        assert_eq!(strength::base_note(&with, alpha, theta_b), None);
    }

    /// F8.5, t = 0: the base is the joint, bit for bit. Over a Mohr-Coulomb matrix it is the fixed pair of the joint;
    /// over a Hoek-Brown matrix the base is in the loop, and its tangent and its τ are those of the joint at every
    /// σ′n, also where the Hoek-Brown envelope is in tension.
    #[test]
    fn t_zero_is_the_joint() {
        let joints = json!([mc_joint(30.0, "left", 10.0, 25.0, 3.0, 21.0)]);
        let pair = (3.0_f64, 21.0_f64.to_radians().tan());
        // θb = 35°: δ = 5° ≤ a.
        let (alpha, theta_b) = (35.0_f64.to_radians(), 35.0_f64.to_radians());
        let rock = resolved(
            json!({"id": "r", "name": "R", "model": "mohr_coulomb", "unit_weight": 24.0,
                                   "cohesion": 40.0, "friction_angle": 32.0, "joints": joints}),
        );
        let law = strength::base_law(&rock, 3.0, alpha, theta_b);
        let BaseLaw::Fixed { cohesion, tan_phi } = law else {
            panic!("two linear laws are a fixed strength: {law:?}");
        };
        assert_eq!(
            (cohesion.to_bits(), tan_phi.to_bits()),
            (pair.0.to_bits(), pair.1.to_bits())
        );
        assert_eq!(
            strength::base_note(&rock, alpha, theta_b),
            Some(BaseNote::Joint {
                joint: 0,
                rock_fraction: 0.0
            })
        );
        let rock = resolved(
            json!({"id": "r", "name": "R", "model": "hoek_brown", "unit_weight": 26.0,
                                   "ucs": 60000.0, "gsi": 55.0, "mi": 12.0, "disturbance": 0.7, "joints": joints}),
        );
        let BaseLaw::Nonlinear(law) = strength::base_law(&rock, 3.0, alpha, theta_b) else {
            panic!("a Hoek-Brown matrix under a joint is in the loop");
        };
        for sigma in [-1.0e4, -50.0, 0.0, 1.0, 129.79, 1.0e4, 1.0e6] {
            let (c, t) = strength::tangent(&law, sigma);
            assert_eq!(
                (c.to_bits(), t.to_bits()),
                (pair.0.to_bits(), pair.1.to_bits()),
                "σ′n = {sigma}"
            );
            assert_eq!(
                strength::tau(&law, sigma).to_bits(),
                (pair.0 + sigma * pair.1).to_bits(),
                "σ′n = {sigma}"
            );
        }
    }

    /// F8.5 between a and b: two linear laws give the fixed pair `((1 − t)·c_j + t·c_m, (1 − t)·tan φ_j + t·tan φ_m)`
    /// (c and tan φ, not φ), and a joint equal to the rock gives the rock, bit for bit, at any t.
    #[test]
    fn between_a_and_b_two_linear_laws_are_a_fixed_pair() {
        let rock = |joint: Value| {
            resolved(
                json!({"id": "r", "name": "R", "model": "mohr_coulomb", "unit_weight": 24.0,
                            "cohesion": 40.0, "friction_angle": 32.0, "joints": [joint]}),
            )
        };
        // θb = 44°: δ = 14°, t = (14 − 10)/(26 − 10) = 0.25.
        let (alpha, theta_b) = (44.0_f64.to_radians(), 44.0_f64.to_radians());
        let m = rock(mc_joint(30.0, "left", 10.0, 26.0, 4.0, 20.0));
        let law = strength::base_law(&m, 0.0, alpha, theta_b);
        let BaseLaw::Fixed { cohesion, tan_phi } = law else {
            panic!("{law:?}");
        };
        let (tj, tm) = (20.0_f64.to_radians().tan(), 32.0_f64.to_radians().tan());
        assert!(
            (cohesion - (0.75 * 4.0 + 0.25 * 40.0)).abs() <= 1e-12,
            "{cohesion}"
        );
        assert!(
            (tan_phi - (0.75 * tj + 0.25 * tm)).abs() <= 1e-14,
            "{tan_phi}"
        );
        // Not the angle: tan(0.75·20° + 0.25·32°) is another number.
        assert!((tan_phi - 23.0_f64.to_radians().tan()).abs() > 1e-3);
        let Some(BaseNote::Joint {
            joint: 0,
            rock_fraction,
        }) = strength::base_note(&m, alpha, theta_b)
        else {
            panic!("a joint governs");
        };
        assert!((rock_fraction - 0.25).abs() <= 1e-12, "{rock_fraction}");
        // A joint equal to the rock.
        let m = rock(mc_joint(30.0, "left", 10.0, 26.0, 40.0, 32.0));
        for theta in [31.0_f64, 41.3, 44.0, 51.7, 55.9] {
            let law = strength::base_law(&m, 0.0, theta.to_radians(), theta.to_radians());
            let BaseLaw::Fixed { cohesion, tan_phi } = law else {
                panic!("{law:?}");
            };
            assert_eq!(
                (cohesion.to_bits(), tan_phi.to_bits()),
                (40.0_f64.to_bits(), tm.to_bits()),
                "θb = {theta}"
            );
        }
    }

    /// F8.4: the modifier multiplies c and the angle φ **in degrees** (not tan φ), with the α of the sliding frame, and
    /// caps the angle at 89.9°. The value is the one of the example *Anisotropic function* of SLOPE/W (X43 §4, slice
    /// 30: c = 20·1.1921 = 23.842 and φ = 30·1.1921 = 35.763°).
    #[test]
    fn the_modifier_multiplies_c_and_the_angle_in_degrees() {
        let soil = |c: f64, phi: f64, points: Value| {
            resolved(
                json!({"id": "s", "name": "S", "model": "mohr_coulomb", "unit_weight": 18.0,
                            "cohesion": c, "friction_angle": phi, "anisotropy": points}),
            )
        };
        let fixed = |m: &ResolvedMaterial, alpha_deg: f64, theta_b_deg: f64| {
            let law = strength::base_law(m, 0.0, alpha_deg.to_radians(), theta_b_deg.to_radians());
            let BaseLaw::Fixed { cohesion, tan_phi } = law else {
                panic!("{law:?}");
            };
            (cohesion, tan_phi)
        };
        let m = soil(
            20.0,
            30.0,
            json!([[-90, 1.0], [0, 1.0], [45, 1.1921], [90, 1.1921]]),
        );
        let (c, t) = fixed(&m, 60.0, 60.0);
        assert!((c - 23.842).abs() <= 1e-12, "{c}");
        assert!((t.atan().to_degrees() - 35.763).abs() <= 1e-12, "{t}");
        assert!((t - 1.1921 * 30.0_f64.to_radians().tan()).abs() > 1e-2);
        // The frame of the sliding: the modifier reads α and not θb. A base that rises 60° toward −x and slides to
        // the right has α = +60° and θb = −60°.
        assert_eq!(fixed(&m, 60.0, -60.0), (c, t));
        assert_eq!(fixed(&m, -60.0, 60.0), (20.0, 30.0_f64.to_radians().tan()));
        assert_eq!(
            strength::base_note(&m, 60.0_f64.to_radians(), (-60.0_f64).to_radians()),
            Some(BaseNote::Anisotropy { factor: 1.1921 })
        );
        // Between two points, α = 22.5°: f = 1.09605.
        let (c, t) = fixed(&m, 22.5, 22.5);
        assert!((c - 20.0 * 1.09605).abs() <= 1e-12, "{c}");
        assert!(
            (t - (30.0_f64 * 1.09605).to_radians().tan()).abs() <= 1e-14,
            "{t}"
        );
        // The cap of the angle: 60°·1.6 = 96° is 89.9°.
        let m = soil(10.0, 60.0, json!([[-90, 1.6], [90, 1.6]]));
        let (c, t) = fixed(&m, 10.0, 10.0);
        assert_eq!(
            (c.to_bits(), t.to_bits()),
            (16.0_f64.to_bits(), 89.9_f64.to_radians().tan().to_bits())
        );
        // f = 0: no strength.
        let m = soil(10.0, 30.0, json!([[-90, 0.0], [90, 0.0]]));
        assert_eq!(fixed(&m, 10.0, 10.0), (0.0, 0.0));
    }

    /// F8.4, `undrained`: `Su(y)·f`, after the cap `strength_limit` (the order of cSlope, `strength.rs:496-520`).
    #[test]
    fn the_modifier_multiplies_su_after_the_cap() {
        let m = resolved(
            json!({"id": "u", "name": "U", "model": "undrained", "unit_weight": 18.0,
                                "undrained_strength": 30.0, "strength_datum": 35.0, "strength_gradient": 2.0,
                                "strength_limit": 50.0, "anisotropy": [[-90, 0.5], [0, 0.5], [40, 1.5], [90, 1.5]]}),
        );
        // (y, α°, Su(y) with its cap, f).
        for (y, alpha, su, f) in [
            (35.0, -10.0, 30.0, 0.5),
            (30.0, 20.0, 40.0, 1.0),
            // 30 + 15·2 = 60 is capped at 50, and then multiplied: 75, over the cap.
            (20.0, 40.0, 50.0, 1.5),
            (20.0, 10.0, 50.0, 0.75),
            (60.0, 80.0, 0.0, 1.5),
        ] {
            let alpha: f64 = alpha;
            let law = strength::base_law(&m, y, alpha.to_radians(), -alpha.to_radians());
            let BaseLaw::Fixed { cohesion, tan_phi } = law else {
                panic!("{law:?}");
            };
            assert!(
                (cohesion - su * f).abs() <= 1e-12 && tan_phi == 0.0,
                "y = {y}, α = {alpha}: ({cohesion}, {tan_phi}), not {}",
                su * f
            );
        }
    }
}
