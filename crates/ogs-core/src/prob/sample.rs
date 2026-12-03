//! Sampling: the counter generator, `Φ`, `Φ⁻¹`, the truncated marginals, the Gaussian copula and Latin hypercube with
//! Iman-Conover (F9.2 to F9.4, `PROPUESTA.md` §2 and §3, `ref_prob.py` sections 1 to 4).
//!
//! **Owner in wave 1: M2-E1**, who implemented the rest of the sampling (`todo!` of wave 0) with the vectors of
//! `tests/data/m2/` (`gen_vectors.py` runs `ref_prob.py`) and the tests of `tests/m2_sample.rs`. Wave 0 (M2-0E) had
//! implemented what the validation needs and what E1 and E2 share, which E1 verified against the reference:
//! - the generator: [`next_from`], [`stream_state`], [`counter_u64`], [`to_unit`], [`below`], [`u_of`] (test vector of
//!   `PROPUESTA.md` §2.1 in `tests/m2_generator.rs`);
//! - [`erfc`] and [`ndtr`] (fdlibm, §2.3), [`std_mass`], [`tri_cdf`] and [`Variable::prepare`], which E-14 needs to know
//!   the mass that a truncation leaves, and [`correlation_matrix`] and [`cholesky`], which E-16 needs;
//!
//! and E1 wrote [`ndtri`] (AS 241), [`phi`], [`trunc_std_normal`], [`tri_ppf`], [`tri_moment`], [`Variable::ppf`],
//! [`Variable::effective_moments`], [`lower_solve_rows`], [`lower_mul_rows`], [`fisher_yates`], [`draw_mc`] and [`draw_lhs`].
//! Every function keeps the order of the operations of its pair in `ref_prob.py` (sequential sums, no fused multiply-add),
//! so the results agree with the reference bit by bit except where a transcendental function (`exp`, `ln`, `pow`) enters:
//! there the tests allow 4 ulp and measure at most 1.
//!
//! The generator uses no random crate and keeps no state: `u(seed, k, j, stream)` is a pure function, so no sample
//! depends on `N`, on the order of evaluation or on the number of threads (F9.3).

use crate::OgsError;
use crate::model::{ProbCorrelation, ProbDist, ProbTarget};
use crate::prob::ProbParam;

// ---------------------------------------------------------------------------------------------------------------------
// 1. Counter generator (F9.3, PROPUESTA §2.1)
// ---------------------------------------------------------------------------------------------------------------------

/// `γ`, `μ₁` and `μ₂` of `SplitMix64` (`global.rs`, `ref_prob.GAMMA`, `MUL1`, `MUL2`).
pub const GAMMA: u64 = 0x9e37_79b9_7f4a_7c15;
const MUL1: u64 = 0xbf58_476d_1ce4_e5b9;
const MUL2: u64 = 0x94d0_49bb_1331_11eb;

/// Stream of the `ε` of Monte Carlo.
pub const STREAM_NORMAL: u8 = 0;
/// Stream of the position inside the stratum (LHS).
pub const STREAM_JITTER: u8 = 1;
/// Stream of the Fisher-Yates shuffle (LHS).
pub const STREAM_SHUFFLE: u8 = 2;
/// `j < 2⁵⁶`: the variable index shares a word with the stream number.
pub const MAX_J: u64 = (1 << 56) - 1;

/// `SplitMix64(state).next()` of `global.rs:14-19`: `state + γ`, then the finalizer.
pub fn next_from(state: u64) -> u64 {
    let mut z = state.wrapping_add(GAMMA);
    z = (z ^ (z >> 30)).wrapping_mul(MUL1);
    z = (z ^ (z >> 27)).wrapping_mul(MUL2);
    z ^ (z >> 31)
}

/// Initial state of the generator of `(seed, j, stream)`: two steps of `SplitMix64` that spread `(seed, stream, j)` over
/// 64 bits. `j` is the index of the variable (`j ≤ 2⁵⁶ − 1`).
pub fn stream_state(seed: u64, j: u64, stream: u8) -> u64 {
    debug_assert!(j <= MAX_J, "j fuera de rango");
    let key = next_from(seed); // separates neighbouring seeds
    next_from(key ^ (u64::from(stream) << 56 | j))
}

/// The `k`-th output (`k = 0, 1, …`) of `SplitMix64(s0)`, with direct access: the state of `SplitMix64` is a Weyl
/// sequence `s0 + k·γ`, so output `k` does not need the previous ones. `s0` is [`stream_state`].
pub fn counter_u64(s0: u64, k: u64) -> u64 {
    next_from(s0.wrapping_add(k.wrapping_mul(GAMMA)))
}

/// `u64 → (0, 1)`: the numerator `(x >> 11) | 1` is odd and `< 2⁵³`, so it is exact in `f64`; the result is never 0 or 1
/// and `u ↔ 1 − u` is symmetric. (`((x >> 11) as f64 + 0.5) / 2⁵³` would give 1.0 for `x = 2⁶⁴ − 1`.)
pub fn to_unit(x: u64) -> f64 {
    ((x >> 11) | 1) as f64 / 9_007_199_254_740_992.0
}

/// An integer in `[0, n)` with no modulo bias: the high half of the 128-bit product (Lemire 2019, *ACM TOMS* 29(1)).
pub fn below(x: u64, n: u64) -> u64 {
    ((u128::from(x) * u128::from(n)) >> 64) as u64
}

/// `u(seed, k, j, stream) = to_unit(counter_u64(stream_state(seed, j, stream), k))` (`ref_prob.u_of`).
pub fn u_of(seed: u64, k: u64, j: u64, stream: u8) -> f64 {
    to_unit(counter_u64(stream_state(seed, j, stream), k))
}

// ---------------------------------------------------------------------------------------------------------------------
// 2. Φ⁻¹ (AS241) and Φ (erfc of fdlibm)
// ---------------------------------------------------------------------------------------------------------------------

// The 48 coefficients of AS 241 `PPND16` (Wichura 1988, *Applied Statistics* 37(3), 477-484), copied as decimal text from
// `ref_prob.py` (`_A` to `_F`): `A`/`B` for the centre `|p − 0.5| ≤ 0.425`, `C`/`D` for the tails with `r ≤ 5` and `E`/`F`
// for `r > 5`. Each decimal has more digits than an `f64` keeps, which is how the publication prints them.
#[allow(clippy::excessive_precision)]
mod as241 {
    pub(super) const AS241_A: [f64; 8] = [
        3.3871328727963666080,
        1.3314166789178437745e2,
        1.9715909503065514427e3,
        1.3731693765509461125e4,
        4.5921953931549871457e4,
        6.7265770927008700853e4,
        3.3430575583588128105e4,
        2.5090809287301226727e3,
    ];
    pub(super) const AS241_B: [f64; 8] = [
        1.0,
        4.2313330701600911252e1,
        6.8718700749205790830e2,
        5.3941960214247511077e3,
        2.1213794301586595867e4,
        3.9307895800092710610e4,
        2.8729085735721942674e4,
        5.2264952788528545610e3,
    ];
    pub(super) const AS241_C: [f64; 8] = [
        1.42343711074968357734,
        4.63033784615654529590,
        5.76949722146069140550,
        3.64784832476320460504,
        1.27045825245236838258,
        2.41780725177450611770e-1,
        2.27238449892691845833e-2,
        7.74545014278341407640e-4,
    ];
    pub(super) const AS241_D: [f64; 8] = [
        1.0,
        2.05319162663775882187,
        1.67638483018380384940,
        6.89767334985100004550e-1,
        1.48103976427480074590e-1,
        1.51986665636164571966e-2,
        5.47593808499534494600e-4,
        1.05075007164441684324e-9,
    ];
    pub(super) const AS241_E: [f64; 8] = [
        6.65790464350110377720,
        5.46378491116411436990,
        1.78482653991729133580,
        2.96560571828504891230e-1,
        2.65321895265761230930e-2,
        1.24266094738807843860e-3,
        2.71155556874348757815e-5,
        2.01033439929228813265e-7,
    ];
    pub(super) const AS241_F: [f64; 8] = [
        1.0,
        5.99832206555887937690e-1,
        1.36929880922735805310e-1,
        1.48753612908506148525e-2,
        7.86869131145613259100e-4,
        1.84631831751005468180e-5,
        1.42151175831644588870e-7,
        2.04426310338993978564e-15,
    ];
}
use as241::{AS241_A, AS241_B, AS241_C, AS241_D, AS241_E, AS241_F};

/// Horner evaluation of a polynomial of eight coefficients in increasing degree, in the order of `ref_prob._horner`
/// (`acc·r + c` with no fused multiply-add).
fn horner8(coef: &[f64; 8], r: f64) -> f64 {
    let mut acc = coef[7];
    for &c in coef[..7].iter().rev() {
        acc = acc * r + c;
    }
    acc
}

/// `Φ⁻¹(p)` for `p ∈ (0, 1)` (AS 241 `PPND16`, Wichura 1988, *Applied Statistics* 37(3), 477-484; `PROPUESTA.md` §2.2):
/// three rational approximations (centre `|p − 0.5| ≤ 0.425`; tails with `r = √(−ln min(p, 1−p))` up to 5 and from 5),
/// relative error 1.0e-15 measured against `scipy.special.ndtri` over 10⁶ points down to `p = 1e-300`. `p ≤ 0` and
/// `p ≥ 1` give `−∞` and `+∞`; `NaN` stays `NaN` (`ref_prob.ndtri`).
pub fn ndtri(p: f64) -> f64 {
    if p <= 0.0 {
        return f64::NEG_INFINITY;
    }
    if p >= 1.0 {
        return f64::INFINITY;
    }
    let q = p - 0.5;
    if q.abs() <= 0.425 {
        let r = 0.180625 - q * q;
        return q * horner8(&AS241_A, r) / horner8(&AS241_B, r);
    }
    let tail = if q < 0.0 { p } else { 1.0 - p };
    let s = (-tail.ln()).sqrt();
    let v = if s <= 5.0 {
        let s1 = s - 1.6;
        horner8(&AS241_C, s1) / horner8(&AS241_D, s1)
    } else {
        let s2 = s - 5.0;
        horner8(&AS241_E, s2) / horner8(&AS241_F, s2)
    };
    if q < 0.0 { -v } else { v }
}

// `erfc` of FreeBSD `msun/s_erf.c` (fdlibm): Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved. Developed
// at SunPro, a Sun Microsystems, Inc. business. Permission to use, copy, modify, and distribute this software is freely
// granted, provided that this notice is preserved. (`NOTICE` repeats it.) Source: https://www.netlib.org/fdlibm/s_erf.c
// and its port to Rust in the `libm` crate (`src/math/erf.rs`). The coefficients are the 64 bits of the publication,
// with the decimal value in a comment (`ref_prob.py` has both and `s02_ndtri.py` checks that they agree).
const ERX: f64 = f64::from_bits(0x3FEB0AC160000000); // 8.45062911510467529297e-01
const PP0: f64 = f64::from_bits(0x3FC06EBA8214DB68); // 1.28379167095512558561e-01
const PP1: f64 = f64::from_bits(0xBFD4CD7D691CB913); // -3.25042107247001499370e-01
const PP2: f64 = f64::from_bits(0xBF9D2A51DBD7194F); // -2.84817495755985104766e-02
const PP3: f64 = f64::from_bits(0xBF77A291236668E4); // -5.77027029648944159157e-03
const PP4: f64 = f64::from_bits(0xBEF8EAD6120016AC); // -2.37630166566501626084e-05
const QQ1: f64 = f64::from_bits(0x3FD97779CDDADC09); // 3.97917223959155352819e-01
const QQ2: f64 = f64::from_bits(0x3FB0A54C5536CEBA); // 6.50222499887672944485e-02
const QQ3: f64 = f64::from_bits(0x3F74D022C4D36B0F); // 5.08130628187576562776e-03
const QQ4: f64 = f64::from_bits(0x3F215DC9221C1A10); // 1.32494738004321644526e-04
const QQ5: f64 = f64::from_bits(0xBED09C4342A26120); // -3.96022827877536812320e-06
const PA0: f64 = f64::from_bits(0xBF6359B8BEF77538); // -2.36211856075265944077e-03
const PA1: f64 = f64::from_bits(0x3FDA8D00AD92B34D); // 4.14856118683748331666e-01
const PA2: f64 = f64::from_bits(0xBFD7D240FBB8C3F1); // -3.72207876035701323847e-01
const PA3: f64 = f64::from_bits(0x3FD45FCA805120E4); // 3.18346619901161753674e-01
const PA4: f64 = f64::from_bits(0xBFBC63983D3E28EC); // -1.10894694282396677476e-01
const PA5: f64 = f64::from_bits(0x3FA22A36599795EB); // 3.54783043256182359371e-02
const PA6: f64 = f64::from_bits(0xBF61BF380A96073F); // -2.16637559486879084300e-03
const QA1: f64 = f64::from_bits(0x3FBB3E6618EEE323); // 1.06420880400844228286e-01
const QA2: f64 = f64::from_bits(0x3FE14AF092EB6F33); // 5.40397917702171048937e-01
const QA3: f64 = f64::from_bits(0x3FB2635CD99FE9A7); // 7.18286544141962662868e-02
const QA4: f64 = f64::from_bits(0x3FC02660E763351F); // 1.26171219808761642112e-01
const QA5: f64 = f64::from_bits(0x3F8BEDC26B51DD1C); // 1.36370839120290507362e-02
const QA6: f64 = f64::from_bits(0x3F888B545735151D); // 1.19844998467991074170e-02
const RA0: f64 = f64::from_bits(0xBF843412600D6435); // -9.86494403484714822705e-03
const RA1: f64 = f64::from_bits(0xBFE63416E4BA7360); // -6.93858572707181764372e-01
const RA2: f64 = f64::from_bits(0xC0251E0441B0E726); // -1.05586262253232909814e+01
const RA3: f64 = f64::from_bits(0xC04F300AE4CBA38D); // -6.23753324503260060396e+01
const RA4: f64 = f64::from_bits(0xC0644CB184282266); // -1.62396669462573470355e+02
const RA5: f64 = f64::from_bits(0xC067135CEBCCABB2); // -1.84605092906711035994e+02
const RA6: f64 = f64::from_bits(0xC054526557E4D2F2); // -8.12874355063065934246e+01
const RA7: f64 = f64::from_bits(0xC023A0EFC69AC25C); // -9.81432934416914548592e+00
const SA1: f64 = f64::from_bits(0x4033A6B9BD707687); // 1.96512716674392571292e+01
const SA2: f64 = f64::from_bits(0x4061350C526AE721); // 1.37657754143519042600e+02
const SA3: f64 = f64::from_bits(0x407B290DD58A1A71); // 4.34565877475229228821e+02
const SA4: f64 = f64::from_bits(0x40842B1921EC2868); // 6.45387271733267880336e+02
const SA5: f64 = f64::from_bits(0x407AD02157700314); // 4.29008140027567833386e+02
const SA6: f64 = f64::from_bits(0x405B28A3EE48AE2C); // 1.08635005541779435134e+02
const SA7: f64 = f64::from_bits(0x401A47EF8E484A93); // 6.57024977031928170135e+00
const SA8: f64 = f64::from_bits(0xBFAEEFF2EE749A62); // -6.04244152148580987438e-02
const RB0: f64 = f64::from_bits(0xBF84341239E86F4A); // -9.86494292470009928597e-03
const RB1: f64 = f64::from_bits(0xBFE993BA70C285DE); // -7.99283237680523006574e-01
const RB2: f64 = f64::from_bits(0xC031C209555F995A); // -1.77579549177547519889e+01
const RB3: f64 = f64::from_bits(0xC064145D43C5ED98); // -1.60636384855821916062e+02
const RB4: f64 = f64::from_bits(0xC083EC881375F228); // -6.37566443368389627722e+02
const RB5: f64 = f64::from_bits(0xC09004616A2E5992); // -1.02509513161107724954e+03
const RB6: f64 = f64::from_bits(0xC07E384E9BDC383F); // -4.83519191608651397019e+02
const SB1: f64 = f64::from_bits(0x403E568B261D5190); // 3.03380607434824582924e+01
const SB2: f64 = f64::from_bits(0x40745CAE221B9F0A); // 3.25792512996573918826e+02
const SB3: f64 = f64::from_bits(0x409802EB189D5118); // 1.53672958608443695994e+03
const SB4: f64 = f64::from_bits(0x40A8FFB7688C246A); // 3.19985821950859553908e+03
const SB5: f64 = f64::from_bits(0x40A3F219CEDF3BE6); // 2.55305040643316442583e+03
const SB6: f64 = f64::from_bits(0x407DA874E79FE763); // 4.74528541206955367215e+02
const SB7: f64 = f64::from_bits(0xC03670E242712D62); // -2.24409524465858183362e+01

/// High 32 bits of the representation of `x`.
fn hi_word(x: f64) -> u32 {
    (x.to_bits() >> 32) as u32
}

/// `erfc(x)` for `|x|` in `[0.84375, 1.25)`.
fn erfc1(x: f64) -> f64 {
    let s = x.abs() - 1.0;
    let p = PA0 + s * (PA1 + s * (PA2 + s * (PA3 + s * (PA4 + s * (PA5 + s * PA6)))));
    let q = 1.0 + s * (QA1 + s * (QA2 + s * (QA3 + s * (QA4 + s * (QA5 + s * QA6)))));
    1.0 - ERX - p / q
}

/// `erfc(|x|)` (the part that has no sign) for `|x|` in `[0.84375, 28)`; `ix` is the high word of `x` without the sign.
fn erfc2(ix: u32, x: f64) -> f64 {
    if ix < 0x3FF4_0000 {
        // |x| < 1.25
        return erfc1(x);
    }
    let x = x.abs();
    let s = 1.0 / (x * x);
    let (r, big_s) = if ix < 0x4006_DB6D {
        // |x| < 1/0.35
        (
            RA0 + s * (RA1 + s * (RA2 + s * (RA3 + s * (RA4 + s * (RA5 + s * (RA6 + s * RA7)))))),
            1.0 + s
                * (SA1
                    + s * (SA2
                        + s * (SA3 + s * (SA4 + s * (SA5 + s * (SA6 + s * (SA7 + s * SA8))))))),
        )
    } else {
        (
            RB0 + s * (RB1 + s * (RB2 + s * (RB3 + s * (RB4 + s * (RB5 + s * RB6))))),
            1.0 + s * (SB1 + s * (SB2 + s * (SB3 + s * (SB4 + s * (SB5 + s * (SB6 + s * SB7)))))),
        )
    };
    // `x` with the low word cleared
    let z = f64::from_bits(x.to_bits() & 0xFFFF_FFFF_0000_0000);
    (-z * z - 0.5625).exp() * ((z - x) * (z + x) + r / big_s).exp() / x
}

/// `erfc(x)` of fdlibm (error below 1 ulp; `PROPUESTA.md` §2.3 measures 2 ulp against the system `libm`). Rust `std` has
/// no `erfc`. `ref_prob.erfc_msun`.
pub fn erfc(x: f64) -> f64 {
    if x.is_nan() {
        return x;
    }
    let hx = hi_word(x);
    let sign = hx >> 31;
    let ix = hx & 0x7FFF_FFFF;
    if ix >= 0x7FF0_0000 {
        // ±∞
        return 2.0 * f64::from(sign) + 1.0 / x;
    }
    if ix < 0x3FEB_0000 {
        // |x| < 0.84375
        if ix < 0x3C70_0000 {
            // |x| < 2^-56
            return 1.0 - x;
        }
        let z = x * x;
        let r = PP0 + z * (PP1 + z * (PP2 + z * (PP3 + z * PP4)));
        let s = 1.0 + z * (QQ1 + z * (QQ2 + z * (QQ3 + z * (QQ4 + z * QQ5))));
        let y = r / s;
        if sign != 0 || ix < 0x3FD0_0000 {
            // x < 1/4
            return 1.0 - (x + x * y);
        }
        return 0.5 - (x - 0.5 + x * y);
    }
    if ix < 0x403C_0000 {
        // |x| < 28
        return if sign != 0 {
            2.0 - erfc2(ix, x)
        } else {
            erfc2(ix, x)
        };
    }
    let tiny = f64::MIN_POSITIVE;
    if sign != 0 { 2.0 - tiny } else { tiny * tiny }
}

/// `Φ(x) = ½·erfc(−x/√2)`, with `Φ(±∞) = 1, 0` (`ref_prob.ndtr_s`).
pub fn ndtr(x: f64) -> f64 {
    if x == f64::INFINITY {
        1.0
    } else if x == f64::NEG_INFINITY {
        0.0
    } else {
        0.5 * erfc(-x / std::f64::consts::SQRT_2)
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// 3. Variables and truncated marginals (F9.2)
// ---------------------------------------------------------------------------------------------------------------------

/// Smallest `u` and largest `u` of [`to_unit`]: `2⁻⁵³` and `1 − 2⁻⁵³`.
pub const U_MIN: f64 = 1.0 / 9_007_199_254_740_992.0;
pub const U_MAX: f64 = 9_007_199_254_740_991.0 / 9_007_199_254_740_992.0;
/// F9.2: when `F(b) − F(a)` is below this, the truncation leaves a null probability (E-14).
pub const MASS_MIN: f64 = 1e-12;
/// F9.7: `truncated` is `true` when the mass that the limits cut off is at least this.
pub const TRUNCATED_MASS: f64 = 1e-6;

/// The next float after `x` toward `+∞` (`f64::from_bits(1)` for 0): the closed end of an open domain `(0, …)`. It does
/// not depend on `f64::next_up` (PROPUESTA §2.3).
fn next_up(x: f64) -> f64 {
    if x == 0.0 {
        f64::from_bits(1)
    } else if x > 0.0 {
        f64::from_bits(x.to_bits() + 1)
    } else {
        f64::from_bits(x.to_bits() - 1)
    }
}

/// The next float after `x` toward `−∞` (`1 − 2⁻⁵³` for 1): the closed end of an open domain `(…, 1)`.
fn next_down(x: f64) -> f64 {
    -next_up(-x)
}

/// `(Φ(zb) − Φ(za), 1 − that)`, computed in the tail that keeps the precision (by symmetry when `za ≥ 0`): the mass
/// that a window `[za, zb]` leaves and the mass it cuts off (`ref_prob._std_mass`).
pub fn std_mass(za: f64, zb: f64) -> (f64, f64) {
    if za >= 0.0 {
        let mass = ndtr(-za) - ndtr(-zb);
        return (mass, 1.0 - mass);
    }
    let mass = ndtr(zb) - ndtr(za);
    let lost = if zb > 0.0 {
        ndtr(za) + ndtr(-zb)
    } else {
        1.0 - mass
    };
    (mass, lost)
}

/// CDF of the triangular distribution `(lo, mo, hi)` (`ref_prob._tri_cdf`).
pub fn tri_cdf(x: f64, lo: f64, mo: f64, hi: f64) -> f64 {
    if x <= lo {
        0.0
    } else if x >= hi {
        1.0
    } else if x <= mo {
        (x - lo) * (x - lo) / ((hi - lo) * (mo - lo))
    } else {
        1.0 - (hi - x) * (hi - x) / ((hi - lo) * (hi - mo))
    }
}

/// `q = sd/mean` from which `ln(1 + q²)` is computed as `2·ln q + ln1p(1/q²)`: the two agree to the last bit long before
/// `q²` overflows, so this keeps every result for `q ≤ 1e8` byte by byte what it was (E19c.6).
const LOGNORMAL_Q_BIG: f64 = 1e8;

/// `(μ, s)` of the logarithm of a lognormal with the given mean and standard deviation (F9.2): `s² = ln(1 + q²)` with
/// `q = sd/mean`, `μ = ln(mean) − s²/2`. The square of `q` overflows from `q = 1.3e154` and used to give `s = ∞` and samples of 0
/// for a positive distribution (R-N-05): for a large `q`, `ln(1 + q²)` is `2·ln q + ln1p(1/q²)`. `None` when a parameter is
/// not finite (only `q = sd/mean` overflowing: the distribution cannot be represented), which `validate` turns into E-12b
/// (`ref_prob._lognormal_params`).
pub fn lognormal_params(mean: f64, sd: f64) -> Option<(f64, f64)> {
    let q = sd / mean;
    if !q.is_finite() {
        return None;
    }
    let s2 = if q > LOGNORMAL_Q_BIG {
        2.0 * q.ln() + (1.0 / (q * q)).ln_1p()
    } else {
        (q * q).ln_1p()
    };
    let s = s2.sqrt();
    let mu = mean.ln() - 0.5 * s2;
    (s2.is_finite() && s.is_finite() && mu.is_finite()).then_some((mu, s))
}

/// A validated random variable: the distribution with the value of the model and the effective limits `[a, b]`
/// (`ref_prob.Variable`). `prob::validate` builds it and calls [`Variable::prepare`].
#[derive(Debug, Clone, PartialEq)]
pub struct Variable {
    pub id: String,
    /// Position in `analysis.probabilistic.variables`.
    pub index: usize,
    pub target: ProbTarget,
    pub param: ProbParam,
    pub dist: ProbDist,
    /// The value of the model: the mean of `normal` and `lognormal`, the mode of `triangular` (F9.2).
    pub value: f64,
    pub sd_in: Option<f64>,
    pub min_in: Option<f64>,
    pub max_in: Option<f64>,
    pub source: Option<String>,
    /// Effective limits: `[min, max]` intersected with the domain of the parameter (F9.2.1). An open end of the domain
    /// is the next float inside it.
    pub a: f64,
    pub b: f64,
    /// `normal` and `lognormal`: `sd_in`. `uniform` and `triangular`: the standard deviation of the untruncated
    /// distribution.
    pub sd: f64,
    /// `lognormal`: mean and standard deviation of the logarithm.
    pub mu_ln: f64,
    pub sig_ln: f64,
    /// `normal` and `lognormal`: the limits in the standard normal space.
    pub za: f64,
    pub zb: f64,
    /// `F(b) − F(a)` and `1 − mass`: the probability that the limits leave and the one they cut off.
    pub mass: f64,
    pub lost: f64,
}

impl Variable {
    /// A variable that is not prepared yet: the limits are the whole line and the mass is 1.
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        id: String,
        index: usize,
        target: ProbTarget,
        param: ProbParam,
        dist: ProbDist,
        value: f64,
        (sd_in, min_in, max_in): (Option<f64>, Option<f64>, Option<f64>),
        source: Option<String>,
    ) -> Self {
        Variable {
            id,
            index,
            target,
            param,
            dist,
            value,
            sd_in,
            min_in,
            max_in,
            source,
            a: f64::NEG_INFINITY,
            b: f64::INFINITY,
            sd: 0.0,
            mu_ln: 0.0,
            sig_ln: 0.0,
            za: f64::NEG_INFINITY,
            zb: f64::INFINITY,
            mass: 1.0,
            lost: 0.0,
        }
    }

    /// Computes the effective limits, the derived constants and the mass of the truncation (`ref_prob.Variable.prepare`).
    /// The caller has checked the fields of the distribution (E-11 to E-13), so the `unwrap_or` are never used.
    pub fn prepare(&mut self) {
        let d = self.param.domain();
        let dom_a = if d.lo_open && d.lo > f64::NEG_INFINITY {
            next_up(d.lo)
        } else {
            d.lo
        };
        let dom_b = if d.hi_open && d.hi < f64::INFINITY {
            next_down(d.hi)
        } else {
            d.hi
        };
        let a = self.min_in.map_or(dom_a, |m| m.max(dom_a));
        let b = self.max_in.map_or(dom_b, |m| m.min(dom_b));
        self.a = a;
        self.b = b;
        let m = self.value;
        match self.dist {
            ProbDist::Normal => {
                let sd = self.sd_in.unwrap_or(0.0);
                self.sd = sd;
                self.za = if a > f64::NEG_INFINITY {
                    (a - m) / sd
                } else {
                    f64::NEG_INFINITY
                };
                self.zb = if b < f64::INFINITY {
                    (b - m) / sd
                } else {
                    f64::INFINITY
                };
                (self.mass, self.lost) = std_mass(self.za, self.zb);
            }
            ProbDist::Lognormal => {
                let sd = self.sd_in.unwrap_or(0.0);
                self.sd = sd;
                // E-12b rejects the pair when it is not finite, so the fallback is never used in a validated variable.
                (self.mu_ln, self.sig_ln) = lognormal_params(m, sd).unwrap_or((f64::NAN, f64::NAN));
                self.za = if a > 0.0 {
                    (a.ln() - self.mu_ln) / self.sig_ln
                } else {
                    f64::NEG_INFINITY
                };
                self.zb = if b < f64::INFINITY {
                    (b.ln() - self.mu_ln) / self.sig_ln
                } else {
                    f64::INFINITY
                };
                (self.mass, self.lost) = std_mass(self.za, self.zb);
            }
            ProbDist::Uniform => {
                let (lo, hi) = (self.min_in.unwrap_or(0.0), self.max_in.unwrap_or(0.0));
                self.sd = (hi - lo) / 12.0_f64.sqrt();
                self.mass = (b.min(hi) - a.max(lo)) / (hi - lo);
                self.lost = 1.0 - self.mass;
            }
            ProbDist::Triangular => {
                let (lo, hi, mo) = (self.min_in.unwrap_or(0.0), self.max_in.unwrap_or(0.0), m);
                // E19e.1: centred on the mode (`a² + b² − a·b ≥ (a² + b²)/2`, no cancellation), not the squares of the values
                let (ca, cb) = (lo - mo, hi - mo);
                self.sd = ((ca * ca + cb * cb - ca * cb) / 18.0).sqrt();
                self.mass = tri_cdf(b, lo, mo, hi) - tri_cdf(a, lo, mo, hi);
                self.lost = 1.0 - self.mass;
            }
        }
    }

    /// `x = F⁻¹(F(a) + u·(F(b) − F(a)))` for `u ∈ (0, 1)`: the exact truncation by the CDF, with no rejection and no
    /// point mass at the limits (F9.2, `ref_prob.Variable.ppf`).
    ///
    /// `u` is clipped to `[2⁻⁵³, 1 − 2⁻⁵³]` first (the image of [`to_unit`]; `Φ(z)` of a copula can reach 0 or 1 in
    /// `f64`), and `x` is clipped to `[a, b]` at the end, which only absorbs the last-bit rounding of the formulas: no
    /// mass of the distribution is moved onto the limits (F9.2, `PROPUESTA.md` §3.2).
    pub fn ppf(&self, u: f64) -> f64 {
        let u = u.clamp(U_MIN, U_MAX);
        let (a, b) = (self.a, self.b);
        let x = match self.dist {
            ProbDist::Normal | ProbDist::Lognormal => {
                let z = trunc_std_normal(u, self.za, self.zb);
                if self.dist == ProbDist::Normal {
                    self.value + self.sd * z
                } else {
                    (self.mu_ln + self.sig_ln * z).exp()
                }
            }
            ProbDist::Uniform => {
                let (lo, hi) = (self.min_in.unwrap_or(0.0), self.max_in.unwrap_or(0.0));
                let (a0, b0) = (a.max(lo), b.min(hi));
                a0 + u * (b0 - a0)
            }
            ProbDist::Triangular => {
                let (lo, hi, mo) = (
                    self.min_in.unwrap_or(0.0),
                    self.max_in.unwrap_or(0.0),
                    self.value,
                );
                let (fa, fb) = (tri_cdf(a, lo, mo, hi), tri_cdf(b, lo, mo, hi));
                let p = (fa + u * (fb - fa)).clamp(0.0, 1.0);
                tri_ppf(p, lo, mo, hi)
            }
        };
        x.max(a).min(b)
    }

    /// Mean and standard deviation of the truncated distribution (F9.7, E19c.3, `ref_prob.Variable.effective_moments`), with
    /// formulas that stay stable in a narrow window (R-N-02: `E[x²] − E[x]²` loses every digit there, and the old code gave
    /// a triangular on `[49.99999, 50.00001]` a standard deviation of 4.47 instead of 4.1e-6):
    /// - `normal` and `lognormal` that lose a mass below 1e-12: the nominal ones (it avoids the noise of 1e-14 of the closed
    ///   formula);
    /// - a finite, narrow window (`h ≤ 2` and `(|c| + 2s)·h ≤ 20`, with `c` and `h` the centre and the half-width in the
    ///   standard normal space and `s = 0` for the normal): Gauss-Legendre of 24 points of the density `exp(−c·t − t²/2)`
    ///   centred on the window, the mean as `(a + b)/2 + σ·E[t]` and the variance as a sum of squares of deviations
    ///   (lognormal: `X = √(ab)·e^{s·t}`, with `expm1(s·t)`);
    /// - a wide normal: the closed formula `m₁ = (φ(α) − φ(β))/Z`, `var = 1 + (αφ(α) − βφ(β))/Z − m₁²`, which does not cancel
    ///   there;
    /// - a wide lognormal: with `s < 0.03` the series of the variance of `e^{sZ̃}` to order 6 over the central moments of the
    ///   truncated normal (the closed formula cancels as `1/s²`); with `s ≥ 0.03` the raw moments
    ///   `E[Xᵏ] = e^{kμ + k²s²/2}·(Φ(β − ks) − Φ(α − ks))/Z`;
    /// - `uniform`: `(a + b)/2` and `(b − a)/√12`; `triangular`: the polynomial integrals in coordinates centred on the window.
    pub fn effective_moments(&self) -> (f64, f64) {
        match self.dist {
            ProbDist::Normal | ProbDist::Lognormal if self.lost < MASS_MIN => (self.value, self.sd),
            ProbDist::Normal => {
                let (a, b, sd) = (self.a, self.b, self.sd);
                let (za, zb) = (self.za, self.zb);
                if za.is_finite() && zb.is_finite() {
                    let h = (b - a) / (2.0 * sd);
                    let c = 0.5 * (za + zb);
                    if h <= GL_H_NARROW && c.abs() * h <= GL_L_NARROW {
                        let (et, vt, _, _) = gl_tilted(c, h, 0.0);
                        return (0.5 * (a + b) + sd * et, sd * vt.sqrt());
                    }
                }
                let (m1, var) = normal_std_moments(za, zb);
                (self.value + sd * m1, sd * var.max(0.0).sqrt())
            }
            ProbDist::Lognormal => {
                let (a, b, s, mu) = (self.a, self.b, self.sig_ln, self.mu_ln);
                let (za, zb) = (self.za, self.zb);
                if za.is_finite() && zb.is_finite() && s > 0.0 {
                    let h = ((b - a) / a).ln_1p() / (2.0 * s);
                    let c = 0.5 * (za + zb);
                    if h <= GL_H_NARROW && (c.abs() + 2.0 * s) * h <= GL_L_NARROW {
                        let (_, _, e1, vv) = gl_tilted(c, h, s);
                        // e^{μ + s·c}: the geometric centre of the window
                        let xc = a.sqrt() * b.sqrt();
                        return (xc * (1.0 + e1), xc * vv.sqrt());
                    }
                }
                if s < LOGNORMAL_SERIES_S {
                    let (m1, mom) = normal_central_moments(za, zb);
                    let (s2, s3) = (s * s, s * s * s);
                    let (s4, s5, s6) = (s3 * s, s3 * s * s, s3 * s3);
                    let g = 1.0
                        + s2 * mom[2] / 2.0
                        + s3 * mom[3] / 6.0
                        + s4 * mom[4] / 24.0
                        + s5 * mom[5] / 120.0
                        + s6 * mom[6] / 720.0;
                    let c2 = mom[2];
                    let c3 = mom[3];
                    let c4 = 7.0 * mom[4] / 12.0 - mom[2] * mom[2] / 4.0;
                    let c5 = mom[5] / 4.0 - mom[2] * mom[3] / 6.0;
                    let c6 =
                        31.0 * mom[6] / 360.0 - mom[2] * mom[4] / 24.0 - mom[3] * mom[3] / 36.0;
                    let var_y = s2 * (c2 + s * (c3 + s * (c4 + s * (c5 + s * c6))));
                    // e^{μ + s·m₁}
                    let scale = (mu + s * m1).exp();
                    return (scale * g, scale * var_y.max(0.0).sqrt());
                }
                let z = self.mass;
                let moment = |k: f64| {
                    let num = std_mass(za - k * s, zb - k * s).0;
                    (k * mu + 0.5 * k * k * s * s).exp() * num / z
                };
                let (m1, m2) = (moment(1.0), moment(2.0));
                (m1, (m2 - m1 * m1).max(0.0).sqrt())
            }
            ProbDist::Uniform => {
                let (lo, hi) = (self.min_in.unwrap_or(0.0), self.max_in.unwrap_or(0.0));
                let (a0, b0) = (self.a.max(lo), self.b.min(hi));
                (0.5 * (a0 + b0), (b0 - a0) / 12.0_f64.sqrt())
            }
            ProbDist::Triangular => {
                let (lo, hi, mo) = (
                    self.min_in.unwrap_or(0.0),
                    self.max_in.unwrap_or(0.0),
                    self.value,
                );
                tri_central(self.a.max(lo), self.b.min(hi), lo, mo, hi)
            }
        }
    }
}

// Gauss-Legendre of 24 points (roots of P₂₄ and weights 2/((1 − x²)·P₂₄′(x)²), computed with mpmath at 50 digits) from −1 to 1
// in increasing order: the same 48 values as `ref_prob._GL_X` and `_GL_W` (`tests/m2_moments.rs` checks the sum of the
// weights and the exactness of the rule for every monomial up to degree 47).
pub const GL_X: [f64; 24] = [
    -0.9951872199970213,
    -0.9747285559713095,
    -0.9382745520027328,
    -0.8864155270044011,
    -0.820001985973903,
    -0.7401241915785544,
    -0.6480936519369755,
    -0.5454214713888396,
    -0.4337935076260451,
    -0.3150426796961634,
    -0.1911188674736163,
    -0.06405689286260563,
    0.06405689286260563,
    0.1911188674736163,
    0.3150426796961634,
    0.4337935076260451,
    0.5454214713888396,
    0.6480936519369755,
    0.7401241915785544,
    0.820001985973903,
    0.8864155270044011,
    0.9382745520027328,
    0.9747285559713095,
    0.9951872199970213,
];
pub const GL_W: [f64; 24] = [
    0.0123412297999872,
    0.028531388628933663,
    0.04427743881741981,
    0.05929858491543678,
    0.0733464814110803,
    0.08619016153195327,
    0.09761865210411388,
    0.10744427011596563,
    0.1155056680537256,
    0.12167047292780339,
    0.1258374563468283,
    0.12793819534675216,
    0.12793819534675216,
    0.1258374563468283,
    0.12167047292780339,
    0.1155056680537256,
    0.10744427011596563,
    0.09761865210411388,
    0.08619016153195327,
    0.0733464814110803,
    0.05929858491543678,
    0.04427743881741981,
    0.028531388628933663,
    0.0123412297999872,
];
/// Largest half-width (in σ) of the window that is integrated with Gauss-Legendre.
pub const GL_H_NARROW: f64 = 2.0;
/// Cap of `(|c| + 2s)·h`: with 24 points the measured error is below 1e-15 up to 20 and about 1e-12 at 30.
pub const GL_L_NARROW: f64 = 20.0;
/// `s` of the logarithm below which a wide lognormal uses the series (the closed formula cancels as `1/s²`).
pub const LOGNORMAL_SERIES_S: f64 = 0.03;

/// The density `w(t) ∝ exp(−c·t − t²/2)` on `[−h, h]` with the Gauss-Legendre rule of 24 points: `(E[t], Var[t], E1, V)` with
/// `E1 = E[expm1(s·t)]` and `V = Var[expm1(s·t)]` (zeros with `s = 0`). Sequential sums; the variances are sums of squares of
/// deviations from the mean, not `E[x²] − E[x]²`, and `expm1` keeps `s·t` from being lost against 1 (`ref_prob._gl_tilted`).
pub fn gl_tilted(c: f64, h: f64, s: f64) -> (f64, f64, f64, f64) {
    let ts: Vec<f64> = GL_X.iter().map(|&x| h * x).collect();
    let fs: Vec<f64> = GL_W
        .iter()
        .zip(&ts)
        .map(|(&w, &t)| w * (-c * t - 0.5 * t * t).exp())
        .collect();
    let (mut m0, mut m1) = (0.0, 0.0);
    for (&f, &t) in fs.iter().zip(&ts) {
        m0 += f;
        m1 += f * t;
    }
    let et = m1 / m0;
    let mut acc = 0.0;
    for (&f, &t) in fs.iter().zip(&ts) {
        let d = t - et;
        acc += f * d * d;
    }
    let vt = acc / m0;
    let (mut e1, mut vv) = (0.0, 0.0);
    if s > 0.0 {
        let gs: Vec<f64> = ts.iter().map(|&t| (s * t).exp_m1()).collect();
        let mut acc = 0.0;
        for (&f, &g) in fs.iter().zip(&gs) {
            acc += f * g;
        }
        e1 = acc / m0;
        let mut acc = 0.0;
        for (&f, &g) in fs.iter().zip(&gs) {
            let d = g - e1;
            acc += f * d * d;
        }
        vv = acc / m0;
    }
    (et, vt, e1, vv)
}

/// `x^k` by successive multiplications (not the `pow` of the library: both implementations give the same bits).
fn ipow(x: f64, k: usize) -> f64 {
    let mut r = 1.0;
    for _ in 0..k {
        r *= x;
    }
    r
}

/// Mean and variance of the standard normal truncated to `[za, zb]` by the closed formula (a wide window,
/// `ref_prob._normal_std_moments`).
fn normal_std_moments(za: f64, zb: f64) -> (f64, f64) {
    let mass = std_mass(za, zb).0;
    let (pa, pb) = (phi(za), phi(zb));
    let m1 = (pa - pb) / mass;
    let apa = if za.is_finite() { za * pa } else { 0.0 };
    let bpb = if zb.is_finite() { zb * pb } else { 0.0 };
    (m1, 1.0 + (apa - bpb) / mass - m1 * m1)
}

#[allow(clippy::needless_range_loop)] // the order of the operations is the specification
/// `m₁` and the central moments `M₂…M₆` (`mom[n]`, with `mom[0] = 1` and `mom[1] = 0`) of the standard normal truncated to
/// `[za, zb]` (a wide window), from the raw moments by `μₙ = (n − 1)·μₙ₋₂ + (α^{n−1}φ(α) − β^{n−1}φ(β))/Z` and the binomial
/// expansion `Mₙ = Σ C(n, k)(−m₁)ᵏ μₙ₋ₖ` (`ref_prob._normal_central_moments`). The cancellation grows as `α^{2n}·ε`, but term
/// `n` weighs `sⁿ` in the series of the lognormal.
fn normal_central_moments(za: f64, zb: f64) -> (f64, [f64; 7]) {
    let mass = std_mass(za, zb).0;
    let (pa, pb) = (phi(za), phi(zb));
    let bnd = |n: usize| {
        let ta = if za.is_finite() {
            ipow(za, n - 1) * pa
        } else {
            0.0
        };
        let tb = if zb.is_finite() {
            ipow(zb, n - 1) * pb
        } else {
            0.0
        };
        ta - tb
    };
    let mut mu = [0.0_f64; 7];
    mu[0] = 1.0;
    mu[1] = bnd(1) / mass;
    for n in 2..7 {
        mu[n] = (n as f64 - 1.0) * mu[n - 2] + bnd(n) / mass;
    }
    let m1 = mu[1];
    let mut mom = [0.0_f64; 7];
    mom[0] = 1.0;
    for n in 2..7 {
        let mut acc = 0.0;
        let mut comb = 1.0_f64; // C(n, k), exact in f64 for n ≤ 6
        for k in 0..=n {
            acc += comb * ipow(-m1, k) * mu[n - k];
            comb = comb * (n - k) as f64 / (k + 1) as f64;
        }
        mom[n] = acc;
    }
    (m1, mom)
}

/// Mean and standard deviation of the triangular `(lo, mo, hi)` truncated to `[a0, b0]`, in coordinates centred on the
/// window (`ξ = x − (a0 + b0)/2`): on each side of the mode the density is `A + B·ξ` and the moments of order 0 to 2 are
/// integrals of powers of `ξ` over `[p, q]` written with the mid-point and the width (`w·mid`, `w·(mid² + w²/12)`, …), without
/// subtracting numbers of the order of `x` from each other (`ref_prob._tri_central`).
fn tri_central(a0: f64, b0: f64, lo: f64, mo: f64, hi: f64) -> (f64, f64) {
    let xr = 0.5 * (a0 + b0);
    let mut pieces: Vec<(f64, f64, f64, f64)> = Vec::with_capacity(2);
    if mo > lo {
        // rising: f = 2(x − lo)/((hi − lo)(mo − lo))
        let (p, q) = (a0.max(lo), b0.min(mo));
        if q > p {
            let k = 2.0 / ((hi - lo) * (mo - lo));
            pieces.push((p - xr, q - xr, k * (xr - lo), k));
        }
    }
    if hi > mo {
        // falling: f = 2(hi − x)/((hi − lo)(hi − mo))
        let (p, q) = (a0.max(mo), b0.min(hi));
        if q > p {
            let k = 2.0 / ((hi - lo) * (hi - mo));
            pieces.push((p - xr, q - xr, k * (hi - xr), -k));
        }
    }
    let (mut m0, mut m1, mut m2) = (0.0, 0.0, 0.0);
    for (p, q, a_, b_) in pieces {
        let w = q - p;
        let mid = 0.5 * (p + q);
        let i0 = w;
        let i1 = w * mid;
        let i2 = w * (mid * mid + w * w / 12.0);
        let i3 = w * mid * (mid * mid + 0.25 * w * w);
        m0 += a_ * i0 + b_ * i1;
        m1 += a_ * i1 + b_ * i2;
        m2 += a_ * i2 + b_ * i3;
    }
    let mean_c = m1 / m0;
    let var = m2 / m0 - mean_c * mean_c;
    (xr + mean_c, var.max(0.0).sqrt())
}

/// Standard normal density, 0 at `±∞` (`ref_prob._phi`; also 0 for `NaN`, as the reference).
pub fn phi(z: f64) -> f64 {
    if z.is_finite() {
        (-0.5 * z * z).exp() / (2.0 * std::f64::consts::PI).sqrt()
    } else {
        0.0
    }
}

/// `z = Φ⁻¹(Φ(za) + u·(Φ(zb) − Φ(za)))` (`ref_prob._trunc_std_normal`). When the window is in the upper half
/// (`za ≥ 0`) it is reflected, `z = −Φ⁻¹(Φ(−zb) + (1 − u)·(Φ(−za) − Φ(−zb)))`, so that the small mass of the window is
/// not added to a number near 1 (cancellation). `p` is clipped to `[5e-324, 1 − 2⁻⁵³]` before `Φ⁻¹`: `pa + u·(pb − pa)`
/// can round to exactly 1.0, and `Φ⁻¹(1)` is `∞`.
pub fn trunc_std_normal(u: f64, za: f64, zb: f64) -> f64 {
    let p_min = f64::from_bits(1);
    let one_minus = f64::from_bits(1.0_f64.to_bits() - 1);
    if za >= 0.0 {
        let (pa, pb) = (ndtr(-zb), ndtr(-za));
        let p = pa + (1.0 - u) * (pb - pa);
        return -ndtri(p.clamp(p_min, one_minus));
    }
    let (pa, pb) = (ndtr(za), ndtr(zb));
    let p = pa + u * (pb - pa);
    ndtri(p.clamp(p_min, one_minus))
}

/// Inverse CDF of the triangular distribution `(lo, mo, hi)` for `p ∈ [0, 1]` (`ref_prob._tri_ppf`): the rising branch up
/// to `p = (mo − lo)/(hi − lo)` and the falling one after it.
pub fn tri_ppf(p: f64, lo: f64, mo: f64, hi: f64) -> f64 {
    let pc = (mo - lo) / (hi - lo);
    if p <= pc {
        lo + (p * (hi - lo) * (mo - lo)).max(0.0).sqrt()
    } else {
        hi - ((1.0 - p) * (hi - lo) * (hi - mo)).max(0.0).sqrt()
    }
}

/// `∫ xᵖ (c₀ + c₁x) dx` between `x0` and `x1` (`ref_prob._int_xp_lin`). `powf` and not `powi`: Python's `**` calls the
/// `pow` of the C library, and so does `powf`.
fn int_xp_lin(p: i32, c0: f64, c1: f64, x0: f64, x1: f64) -> f64 {
    let (e1, e2) = (f64::from(p + 1), f64::from(p + 2));
    let prim = |x: f64| c0 * x.powf(e1) / e1 + c1 * x.powf(e2) / e2;
    prim(x1) - prim(x0)
}

/// `∫ xᵖ f(x) dx` over `[a, b]` of the triangular `(lo, mo, hi)`, not divided by the mass (`ref_prob._tri_moment`): the
/// rising branch `f = 2(x − lo)/((hi − lo)(mo − lo))` over `[lo, mo]` and the falling one
/// `f = 2(hi − x)/((hi − lo)(hi − mo))` over `[mo, hi]`, each cut to `[a, b]`.
pub fn tri_moment(p: i32, a: f64, b: f64, lo: f64, mo: f64, hi: f64) -> f64 {
    let mut tot = 0.0;
    if mo > lo {
        let (x0, x1) = (a.max(lo), b.min(mo));
        if x1 > x0 {
            let k = 2.0 / ((hi - lo) * (mo - lo));
            tot += k * int_xp_lin(p, -lo, 1.0, x0, x1);
        }
    }
    if hi > mo {
        let (x0, x1) = (a.max(mo), b.min(hi));
        if x1 > x0 {
            let k = 2.0 / ((hi - lo) * (hi - mo));
            tot += k * int_xp_lin(p, hi, -1.0, x0, x1);
        }
    }
    tot
}

// ---------------------------------------------------------------------------------------------------------------------
// 4. Gaussian copula, Monte Carlo, LHS and Iman-Conover (F9.4)
// ---------------------------------------------------------------------------------------------------------------------

/// The correlation matrix of the normal scores: unit diagonal and the given pairs (`rho` at `[i][j]` and `[j][i]`).
/// `pairs` has been validated: both ids exist, in `vars` (`ref_prob.correlation_matrix`).
pub fn correlation_matrix(vars: &[Variable], pairs: &[ProbCorrelation]) -> Vec<Vec<f64>> {
    let n = vars.len();
    let mut r: Vec<Vec<f64>> = (0..n)
        .map(|i| (0..n).map(|j| if i == j { 1.0 } else { 0.0 }).collect())
        .collect();
    for p in pairs {
        let find = |id: &str| vars.iter().position(|v| v.id == id);
        if let (Some(i), Some(j)) = (find(&p.a), find(&p.b)) {
            r[i][j] = p.rho;
            r[j][i] = p.rho;
        }
    }
    r
}

/// Cholesky-Banachiewicz with sequential sums, in the order of `ref_prob.cholesky`. `None` when the matrix is not
/// positive definite.
#[allow(clippy::needless_range_loop)] // line by line as the reference: the order of the sums is part of the contract
pub fn cholesky(r: &[Vec<f64>]) -> Option<Vec<Vec<f64>>> {
    let n = r.len();
    let mut l = vec![vec![0.0; n]; n];
    for i in 0..n {
        for j in 0..=i {
            let mut s = 0.0;
            for k in 0..j {
                s += l[i][k] * l[j][k];
            }
            if i == j {
                let d = r[i][i] - s;
                if d.is_nan() || d <= 0.0 {
                    return None;
                }
                l[i][i] = d.sqrt();
            } else {
                l[i][j] = (r[i][j] - s) / l[j][j];
            }
        }
    }
    Some(l)
}

/// For each row `s` of `s_rows` solves `L·w = s` by forward substitution, with sequential sums
/// (`ref_prob._lower_solve_rows`): `wᵢ = (sᵢ − Σⱼ<ᵢ Lᵢⱼ wⱼ)/Lᵢᵢ`, subtracting in increasing `j`. `L` is lower triangular
/// with a positive diagonal ([`cholesky`]).
#[allow(clippy::needless_range_loop)] // line by line as the reference: the order of the sums is part of the contract
pub fn lower_solve_rows(l: &[Vec<f64>], s_rows: &[Vec<f64>]) -> Vec<Vec<f64>> {
    let n = l.len();
    s_rows
        .iter()
        .map(|s| {
            let mut w = vec![0.0; n];
            for i in 0..n {
                let mut acc = s[i];
                for j in 0..i {
                    acc -= l[i][j] * w[j];
                }
                w[i] = acc / l[i][i];
            }
            w
        })
        .collect()
}

/// For each row `w` of `w_rows` computes `L·w`, summing in increasing `j` from 0 (`ref_prob._lower_mul_rows`): not a
/// `matmul`, whose order of summation is not reproducible bit by bit (`PROPUESTA.md` §3.1).
#[allow(clippy::needless_range_loop)] // line by line as the reference: the order of the sums is part of the contract
pub fn lower_mul_rows(l: &[Vec<f64>], w_rows: &[Vec<f64>]) -> Vec<Vec<f64>> {
    let n = l.len();
    w_rows
        .iter()
        .map(|w| {
            let mut z = vec![0.0; n];
            for i in 0..n {
                let mut acc = 0.0;
                for j in 0..=i {
                    acc += l[i][j] * w[j];
                }
                z[i] = acc;
            }
            z
        })
        .collect()
}

/// A permutation of `0..n` for variable `j` (stream [`STREAM_SHUFFLE`]): Durstenfeld (1964, *CACM* 7(7), 420) from
/// `i = n − 1` to 1, with `r = below(counter(seed, i, j, shuffle), i + 1)` and the swap of `a[i]` and `a[r]`
/// (`ref_prob.fisher_yates`). The draw of step `i` is the output `k = i` of the stream, so no step depends on the order of
/// the others. `n = 0` and `n = 1` give the trivial permutation.
pub fn fisher_yates(n: usize, seed: u64, j: u64) -> Vec<usize> {
    let mut a: Vec<usize> = (0..n).collect();
    if n > 1 {
        let s0 = stream_state(seed, j, STREAM_SHUFFLE);
        for i in (1..n).rev() {
            let r = below(counter_u64(s0, i as u64), i as u64 + 1) as usize;
            a.swap(i, r);
        }
    }
    a
}

/// One sample of `N` rows: normal scores `z`, uniforms `u` of each marginal and values `x` (`ref_prob.Draw`).
#[derive(Debug, Clone, PartialEq)]
pub struct Draw {
    pub z: Vec<Vec<f64>>,
    pub u: Vec<Vec<f64>>,
    pub x: Vec<Vec<f64>>,
}

/// Monte Carlo with a Gaussian copula (F9.4): `z = L·ε`, `ε_kj = Φ⁻¹(u(seed, k, j, NORMAL))`, `u = Φ(z)`, `x` by the
/// truncated inverse CDF (`ref_prob.draw_mc`). Rows `k0..k0 + n_samples`: each row depends only on `(seed, k, j)`, not on
/// `N`, nor on `k0`, so a block drawn apart is the block of the whole run. `r` is the matrix of [`correlation_matrix`]
/// (positive definite, E-16; the same text as the reference if it is not). Every output is `[k][j]`.
pub fn draw_mc(
    vars: &[Variable],
    r: &[Vec<f64>],
    n_samples: usize,
    seed: u64,
    k0: usize,
) -> Result<Draw, OgsError> {
    let n = vars.len();
    if r.len() != n || r.iter().any(|row| row.len() != n) {
        return Err(OgsError::InvalidModel(format!(
            "la matriz de correlación debe ser de {n} x {n}, una por variable"
        )));
    }
    let l = cholesky(r).ok_or_else(|| {
        OgsError::InvalidModel("la matriz de correlación no es definida positiva".to_string())
    })?;
    let eps: Vec<Vec<f64>> = (0..n_samples)
        .map(|k| {
            let k = (k0 + k) as u64;
            (0..n)
                .map(|j| ndtri(u_of(seed, k, j as u64, STREAM_NORMAL)))
                .collect()
        })
        .collect();
    let z = lower_mul_rows(&l, &eps);
    let u: Vec<Vec<f64>> = z
        .iter()
        .map(|row| row.iter().map(|&v| ndtr(v)).collect())
        .collect();
    let x: Vec<Vec<f64>> = u
        .iter()
        .map(|row| vars.iter().zip(row).map(|(var, &q)| var.ppf(q)).collect())
        .collect();
    Ok(Draw { z, u, x })
}

/// The text of E-22 (`PROPUESTA.md` §6): the reference gives it both when `N` is too small and when the matrix of the
/// scores of the strata or the one that is asked for is not positive definite.
fn lhs_needs_more_samples(correlated: usize, n_samples: usize) -> OgsError {
    OgsError::InvalidModel(format!(
        "latin_hypercube con correlaciones necesita más muestras que variables correlacionadas \
         ({correlated} variables, samples = {n_samples})"
    ))
}

/// Correlation matrix of the columns of `rows` as `numpy.corrcoef(rows, rowvar=False)` does it, with sequential sums:
/// the mean of each column, the sum of the products of the deviations times `1/(m − 1)`, divided by each standard
/// deviation and clipped to `[−1, 1]`. numpy sums with BLAS, whose order is not reproducible: the matrix can differ from
/// the reference in the last bits, which cannot change the ranks of [`draw_lhs`] unless two values of `T` are a few ulp
/// apart (the tests of `m2_sample.rs` check that the permutations coincide).
#[allow(clippy::needless_range_loop)] // the order of the sums is the specification
fn correlation_of_columns(rows: &[Vec<f64>]) -> Vec<Vec<f64>> {
    let m = rows.len();
    let p = rows.first().map_or(0, Vec::len);
    let mut mean = vec![0.0; p];
    for row in rows {
        for c in 0..p {
            mean[c] += row[c];
        }
    }
    for v in &mut mean {
        *v /= m as f64;
    }
    let fact = 1.0 / (m as f64 - 1.0);
    let mut cov = vec![vec![0.0; p]; p];
    for a in 0..p {
        for b in 0..=a {
            let mut sum = 0.0;
            for row in rows {
                sum += (row[a] - mean[a]) * (row[b] - mean[b]);
            }
            let v = sum * fact;
            cov[a][b] = v;
            cov[b][a] = v;
        }
    }
    let sd: Vec<f64> = (0..p).map(|a| cov[a][a].sqrt()).collect();
    for a in 0..p {
        for b in 0..p {
            cov[a][b] = (cov[a][b] / sd[a] / sd[b]).clamp(-1.0, 1.0);
        }
    }
    cov
}

/// Latin hypercube with jitter inside the stratum and Iman-Conover (1982) on the van der Waerden scores when there are
/// correlations (F9.4, `ref_prob.draw_lhs`): `u_kj = (σ_j(k) + v_kj)/N` with `v_kj = u(seed, k, j, JITTER)`, so the jitter
/// goes with the sample `k` and not with the stratum, and `σ_j = π_j` (Fisher-Yates) or, for the variables that are in a
/// pair, the rank of column `j` of `T = S·Q⁻ᵀ·Pᵀ` (`S` the scores `Φ⁻¹((π_j(k) + 1)/(N + 1))` of the strata, `Q Qᵀ` their
/// sample correlation and `P Pᵀ = R` the one that is asked for). The ranks come from a stable sort. Without correlation it
/// does not reorder. E-22 when `C_S` is not positive definite or `N ≤ (correlated variables) + 1`. Every output is `[k][j]`.
pub fn draw_lhs(
    vars: &[Variable],
    r: &[Vec<f64>],
    n_samples: usize,
    seed: u64,
) -> Result<Draw, OgsError> {
    let n = vars.len();
    if r.len() != n || r.iter().any(|row| row.len() != n) {
        return Err(OgsError::InvalidModel(format!(
            "la matriz de correlación debe ser de {n} x {n}, una por variable"
        )));
    }
    let big_n = n_samples;
    // perm[j][k] = π_j(k): the stratum of sample k in variable j
    let mut perm: Vec<Vec<usize>> = (0..n)
        .map(|j| fisher_yates(big_n, seed, j as u64))
        .collect();
    // The variables that are in some pair keep the order that Iman-Conover gives; the rest keep their permutation.
    let sub: Vec<usize> = (0..n)
        .filter(|&j| (0..n).any(|i| i != j && r[j][i] != 0.0))
        .collect();
    if !sub.is_empty() {
        if big_n <= sub.len() + 1 {
            return Err(lhs_needs_more_samples(sub.len(), big_n));
        }
        let scores: Vec<Vec<f64>> = (0..big_n)
            .map(|k| {
                sub.iter()
                    .map(|&j| ndtri((perm[j][k] as f64 + 1.0) / (big_n as f64 + 1.0)))
                    .collect()
            })
            .collect();
        let cs = correlation_of_columns(&scores);
        let r_sub: Vec<Vec<f64>> = sub
            .iter()
            .map(|&a| sub.iter().map(|&b| r[a][b]).collect())
            .collect();
        let (Some(q), Some(p)) = (cholesky(&cs), cholesky(&r_sub)) else {
            return Err(lhs_needs_more_samples(sub.len(), big_n));
        };
        let t = lower_mul_rows(&p, &lower_solve_rows(&q, &scores));
        for (c, &j) in sub.iter().enumerate() {
            // argsort (stable) and then the rank of each sample: ranks[order[position]] = position
            let mut order: Vec<usize> = (0..big_n).collect();
            order.sort_by(|&a, &b| {
                t[a][c]
                    .partial_cmp(&t[b][c])
                    .unwrap_or_else(|| t[a][c].is_nan().cmp(&t[b][c].is_nan()))
            });
            let mut ranks = vec![0; big_n];
            for (position, &sample) in order.iter().enumerate() {
                ranks[sample] = position;
            }
            perm[j] = ranks;
        }
    }
    let u: Vec<Vec<f64>> = (0..big_n)
        .map(|k| {
            (0..n)
                .map(|j| {
                    let v = u_of(seed, k as u64, j as u64, STREAM_JITTER);
                    ((perm[j][k] as f64 + v) / big_n as f64).clamp(U_MIN, U_MAX)
                })
                .collect()
        })
        .collect();
    let z: Vec<Vec<f64>> = u
        .iter()
        .map(|row| row.iter().map(|&q| ndtri(q)).collect())
        .collect();
    let x: Vec<Vec<f64>> = u
        .iter()
        .map(|row| vars.iter().zip(row).map(|(var, &q)| var.ppf(q)).collect())
        .collect();
    Ok(Draw { z, u, x })
}

// ---------------------------------------------------------------------------------------------------------------------
// 5. The correlation that the samples really have (E19c.4)
// ---------------------------------------------------------------------------------------------------------------------

/// Pearson correlation matrix of the columns of `x` (`N × n`), with sequential sums in sample order (the same order whether the
/// evaluation was parallel or not, F9.3) and nothing but `+ − × ÷ √`, so the result is the reference's bit by bit
/// (`ref_prob.pearson_matrix`). The diagonal is 1; a pair in which a column is constant (its variance is 0, the correlation is not
/// defined) is 0, which keeps every number of the report finite.
#[allow(clippy::needless_range_loop)] // the order of the sums is the specification
pub fn pearson_matrix(x: &[Vec<f64>]) -> Vec<Vec<f64>> {
    let (m, n) = (x.len(), x.first().map_or(0, Vec::len));
    let mut mean = vec![0.0; n];
    for row in x {
        for j in 0..n {
            mean[j] += row[j];
        }
    }
    for v in &mut mean {
        *v /= m as f64;
    }
    let dev: Vec<Vec<f64>> = x
        .iter()
        .map(|row| row.iter().zip(&mean).map(|(v, mu)| v - mu).collect())
        .collect();
    let mut cov = vec![vec![0.0; n]; n];
    for a in 0..n {
        for b in a..n {
            let mut sum = 0.0;
            for row in &dev {
                sum += row[a] * row[b];
            }
            cov[a][b] = sum;
            cov[b][a] = sum;
        }
    }
    let mut r = vec![vec![0.0; n]; n];
    for a in 0..n {
        r[a][a] = 1.0;
        for b in (a + 1)..n {
            let (va, vb) = (cov[a][a], cov[b][b]);
            let v = if va > 0.0 && vb > 0.0 {
                (cov[a][b] / (va.sqrt() * vb.sqrt())).clamp(-1.0, 1.0)
            } else {
                0.0
            };
            r[a][b] = v;
            r[b][a] = v;
        }
    }
    r
}

/// The ranks (1 to `N`) of `col`, with the average rank in a tie (`ref_prob.average_ranks`): the order is by value and, among
/// equal values, by position (a stable sort); a group of equal values at the sorted positions `i..=j` takes `(i + j)/2 + 1`.
pub fn average_ranks(col: &[f64]) -> Vec<f64> {
    let n = col.len();
    let mut order: Vec<usize> = (0..n).collect();
    order.sort_by(|&a, &b| {
        col[a]
            .partial_cmp(&col[b])
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let mut ranks = vec![0.0; n];
    let mut i = 0;
    while i < n {
        let mut j = i;
        while j + 1 < n && col[order[j + 1]] == col[order[i]] {
            j += 1;
        }
        let rank = (i + j) as f64 / 2.0 + 1.0;
        for &k in &order[i..=j] {
            ranks[k] = rank;
        }
        i = j + 1;
    }
    ranks
}

/// Spearman correlation matrix: Pearson of the ranks of each column, average ranks in a tie (`ref_prob.spearman_matrix`).
pub fn spearman_matrix(x: &[Vec<f64>]) -> Vec<Vec<f64>> {
    let (m, n) = (x.len(), x.first().map_or(0, Vec::len));
    let columns: Vec<Vec<f64>> = (0..n)
        .map(|j| average_ranks(&x.iter().map(|row| row[j]).collect::<Vec<f64>>()))
        .collect();
    let rows: Vec<Vec<f64>> = (0..m)
        .map(|k| columns.iter().map(|c| c[k]).collect())
        .collect();
    pearson_matrix(&rows)
}

/// `(Pearson, Spearman)` of the physical samples `x` (`N × n`, valid or not): what the report calls `correlation_achieved`
/// (E19c.4). The `rho` that the engine asks for is the one of the normal scores of the copula; this is the one of the values.
pub fn achieved_correlation(x: &[Vec<f64>]) -> (Vec<Vec<f64>>, Vec<Vec<f64>>) {
    (pearson_matrix(x), spearman_matrix(x))
}
