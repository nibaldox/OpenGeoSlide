//! M2-0 (`briefs/09_CONTRATOS_M2.md`, E19a.9): the part of the sampling that wave 0 implements and that E1 and E2 share, with
//! the test vector of `docs/m2/contrato/c1/PROPUESTA.md` §2.1 (measured with `ref_prob.py`, `sondas/s01_generador.py`):
//!
//! - the counter generator: `next_from`, `stream_state`, `counter_u64`, `to_unit`, `below`, `u_of`, bit by bit;
//! - `erfc` of fdlibm and `ndtr` against the `libm` of the system (2 ulp, `s02`), and the identities of `Φ`;
//! - `cholesky` against `numpy.linalg.cholesky`.
//!
//! One test is `#[ignore]`d: the `z` column of the table of §2.1 needs `ndtri` (AS241), which is M2-E1's. E1 removes the
//! `ignore` and makes it pass.

use ogs_core::prob::sample::{
    GAMMA, STREAM_JITTER, STREAM_NORMAL, STREAM_SHUFFLE, below, cholesky, counter_u64, erfc, ndtr,
    next_from, stream_state, to_unit, u_of,
};

/// `(k, u64, u, z)` of `PROPUESTA.md` §2.1 for `seed = 0`, `j = 0` and `j = 1`, stream `NORMAL`.
type Row = (u64, u64, f64, f64);

const J0: [Row; 5] = [
    (
        0,
        0x238275bc38fcbe91,
        0.13870941014555427,
        -1.0861360155993325,
    ),
    (
        1,
        0xf89a2566b5822c54,
        0.9711020828012883,
        1.8972433006136586,
    ),
    (
        2,
        0x47200e1d9780fa44,
        0.2778328726049074,
        -0.5892915009733445,
    ),
    (
        3,
        0xe710dc7a64e2470a,
        0.9026010321439425,
        1.2965155225618992,
    ),
    (
        4,
        0xa8638de0a181ac7f,
        0.6577690766730543,
        0.4063821315546673,
    ),
];
const J1: [Row; 5] = [
    (
        0,
        0x44e5b98100c67fb0,
        0.2691303195904541,
        -0.6154453662176393,
    ),
    (1, 0xa73822ac2ea54ab1, 0.653200308834717, 0.3939751549707776),
    (
        2,
        0x9403b3663716577c,
        0.5781814693974295,
        0.19724341043974994,
    ),
    (
        3,
        0x81e08d6d33187e20,
        0.5073326484299246,
        0.018381258911326682,
    ),
    (4, 0x7d7bf7203f310e5d, 0.49017281091, -0.024635601750271983),
];

#[test]
fn splitmix64_with_seed_0_gives_the_published_vector_of_vigna() {
    // `next_from(state)` is the output after adding γ to `state`: the first three outputs of `SplitMix64(0)` are the
    // ones of `splitmix64.c` (Vigna), the vector that `global.rs` also reproduces.
    let mut state = 0_u64;
    let mut out = Vec::new();
    for _ in 0..3 {
        out.push(next_from(state));
        state = state.wrapping_add(GAMMA);
    }
    assert_eq!(
        out,
        [0xe220a8397b1dcdaf, 0x6e789e6aa1b965f4, 0x06c45d188009454f]
    );
}

#[test]
fn the_state_of_each_stream_is_the_one_of_the_reference() {
    assert_eq!(stream_state(0, 0, STREAM_NORMAL), 0xa706dd2f4d197e6f);
    assert_eq!(stream_state(0, 1, STREAM_NORMAL), 0x08b4fda8c892b50e);
    assert_eq!(stream_state(12345, 7, STREAM_SHUFFLE), 0xea98505de6ad619d);
    // The three streams of one `(seed, j)` do not share a state, and neighbouring seeds and variables do not either.
    let states = [
        stream_state(5, 3, STREAM_NORMAL),
        stream_state(5, 3, STREAM_JITTER),
        stream_state(5, 3, STREAM_SHUFFLE),
        stream_state(6, 3, STREAM_NORMAL),
        stream_state(5, 4, STREAM_NORMAL),
    ];
    for (i, a) in states.iter().enumerate() {
        for b in &states[i + 1..] {
            assert_ne!(a, b);
        }
    }
}

#[test]
fn the_counter_is_the_k_th_output_of_the_sequence_of_its_state() {
    for (seed, j, stream) in [
        (0, 0, STREAM_NORMAL),
        (0, 1, STREAM_NORMAL),
        (12345, 7, STREAM_SHUFFLE),
        (9007199254740991, 255, STREAM_JITTER),
    ] {
        let s0 = stream_state(seed, j, stream);
        let mut state = s0;
        for k in 0..64_u64 {
            let sequential = next_from(state);
            state = state.wrapping_add(GAMMA);
            assert_eq!(counter_u64(s0, k), sequential, "seed {seed} j {j} k {k}");
        }
        // Direct access far away, and the largest `k`.
        let far = 1_000_000_007_u64;
        assert_eq!(
            counter_u64(s0, far),
            next_from(s0.wrapping_add(far.wrapping_mul(GAMMA)))
        );
        let _ = counter_u64(s0, u64::MAX);
    }
}

#[test]
fn the_ten_pairs_of_the_table_of_the_proposal_u64_and_u() {
    for (j, table) in [(0_u64, J0), (1, J1)] {
        for (k, x, u, _z) in table {
            let got = counter_u64(stream_state(0, j, STREAM_NORMAL), k);
            assert_eq!(got, x, "j {j} k {k}: {got:#x}");
            assert_eq!(to_unit(got), u, "j {j} k {k}");
            assert_eq!(u_of(0, k, j, STREAM_NORMAL), u, "j {j} k {k}");
        }
    }
}

/// The `z` column of the same table: `z = Φ⁻¹(u)` by AS241 (`PROPUESTA.md` §2.2), M2-E1's. Relative 1e-14.
#[test]
#[ignore = "M2-E1: ndtri (AS241) is a stub; E1 removes this ignore"]
fn the_ten_pairs_of_the_table_of_the_proposal_z() {
    for (j, table) in [(0_u64, J0), (1, J1)] {
        for (k, _x, u, z) in table {
            let got = ogs_core::prob::sample::ndtri(u);
            assert!(
                (got - z).abs() <= 1e-14 * z.abs().max(1.0),
                "j {j} k {k}: {got} against {z}"
            );
        }
    }
}

#[test]
fn a_sample_does_not_depend_on_the_number_of_samples_or_the_order() {
    // F9.3: `u(seed, k, j)` is a pure function of its three coordinates. Row `k` is the same whether it is drawn first,
    // last, or after another row, and whatever the `N` of the run is.
    let forward: Vec<f64> = (0..200).map(|k| u_of(5, k, 3, STREAM_NORMAL)).collect();
    let backward: Vec<f64> = (0..200)
        .rev()
        .map(|k| u_of(5, k, 3, STREAM_NORMAL))
        .collect();
    let backward: Vec<f64> = backward.into_iter().rev().collect();
    assert_eq!(forward, backward);
    let block: Vec<f64> = (150..200).map(|k| u_of(5, k, 3, STREAM_NORMAL)).collect();
    assert_eq!(&forward[150..200], &block[..]);
}

#[test]
fn to_unit_is_never_0_or_1_and_is_symmetric() {
    let min = 1.0 / 9_007_199_254_740_992.0;
    let max = 1.0 - min;
    assert_eq!(to_unit(0), min);
    assert_eq!(to_unit(1), min);
    assert_eq!(to_unit(0x7ff), min);
    assert_eq!(to_unit(0x800), min);
    assert_eq!(to_unit(0x1000), 3.0 * min);
    assert_eq!(to_unit(u64::MAX), max);
    assert_eq!(to_unit(0x8000_0000_0000_0000), 0.5 + min);
    // The naive `((x >> 11) + 0.5)/2⁵³` gives exactly 1.0 for `x = 2⁶⁴ − 1`: this one does not.
    assert!(((u64::MAX >> 11) as f64 + 0.5) / 9_007_199_254_740_992.0 == 1.0);
    assert!(max < 1.0);
    // u ↔ 1 − u: the numerator `(x >> 11) | 1` is odd, so `1 − u` is also a value of the image.
    for x in [0_u64, 12345, 0xdead_beef_cafe_f00d, u64::MAX - 1, u64::MAX] {
        let u = to_unit(x);
        assert!(0.0 < u && u < 1.0);
        let mirror = 1.0 - u;
        assert!(0.0 < mirror && mirror < 1.0);
        assert_eq!(mirror, to_unit(!x), "{x:#x}");
    }
}

#[test]
fn below_is_in_range_and_without_modulo_bias() {
    for n in [1_u64, 2, 3, 7, 100, 1_000_003] {
        for x in [0_u64, 1, u64::MAX / 3, u64::MAX / 2, u64::MAX - 1, u64::MAX] {
            assert!(below(x, n) < n, "x {x} n {n}");
        }
    }
    assert_eq!(below(0, 10), 0);
    assert_eq!(below(u64::MAX, 10), 9);
    assert_eq!(below(1 << 63, 10), 5);
    // It is the high half of the 128-bit product: exactly uniform over a full period of the multiplier.
    let n = 6_u64;
    let mut counts = [0_u32; 6];
    for i in 0..60_000_u64 {
        counts[below(i.wrapping_mul(307_445_734_561_825_860), n) as usize] += 1;
    }
    assert!(
        counts.iter().all(|&c| c > 9_000 && c < 11_000),
        "{counts:?}"
    );
}

// ---------------------------------------------------------------------------------------------------- erfc and Φ

/// `math.erfc(x)` of Python (the `libm` of the system), `repr` of each value.
const ERFC_TABLE: [(f64, f64); 30] = [
    (-9.0, 2.0),
    (-6.0, 2.0),
    (-3.5, 1.9999992569016276),
    (-2.0, 1.9953222650189528),
    (-1.3, 1.9340079449406524),
    (-1.0, 1.8427007929497148),
    (-0.7, 1.6778011938374184),
    (-0.3, 1.3286267594591274),
    (-1e-09, 1.0000000011283792),
    (0.0, 1.0),
    (1e-09, 0.9999999988716208),
    (0.2, 0.7772974107895215),
    (0.5, 0.4795001221869535),
    (0.84, 0.23485728854500548),
    (0.85, 0.22933194239164748),
    (1.0, 0.15729920705028513),
    (1.2, 0.08968602177036464),
    (1.3, 0.06599205505934755),
    (1.9, 0.0072095707647425325),
    (2.0, 0.004677734981047266),
    (2.857, 5.3358260086846374e-05),
    (2.86, 5.24011730443978e-05),
    (3.0, 2.209049699858544e-05),
    (5.0, 1.537459794428035e-12),
    (8.0, 1.1224297172982926e-29),
    (12.0, 1.3562611692059042e-64),
    (20.0, 5.395865611607901e-176),
    (26.0, 5.663192408856143e-296),
    (27.0, 5.23705e-319),
    (30.0, 0.0),
];

#[test]
fn erfc_of_fdlibm_agrees_with_the_libm_of_the_system() {
    for (x, want) in ERFC_TABLE {
        let got = erfc(x);
        if want < 1e-300 {
            // the denormal range: only the order of magnitude is meaningful
            assert!(
                (got - want).abs() <= 1e-317,
                "erfc({x}) = {got:e} against {want:e}"
            );
        } else {
            assert!(
                (got - want).abs() <= 1e-14 * want,
                "erfc({x}) = {got:e} against {want:e}: {:e} relative",
                ((got - want) / want).abs()
            );
        }
    }
    assert!(erfc(f64::NAN).is_nan());
    assert_eq!(erfc(f64::INFINITY), 0.0);
    assert_eq!(erfc(f64::NEG_INFINITY), 2.0);
}

#[test]
fn erfc_is_continuous_across_its_branches() {
    // The branch points of the implementation: 2⁻⁵⁶, 1/4, 0.84375, 1.25, 1/0.35 and 28. One ulp on each side.
    for edge in [2f64.powi(-56), 0.25, 0.84375, 1.25, 1.0 / 0.35, 28.0] {
        for sign in [1.0, -1.0] {
            let x = sign * edge;
            let (lo, hi) = (
                f64::from_bits(x.to_bits() - 1),
                f64::from_bits(x.to_bits() + 1),
            );
            let (a, b) = (erfc(lo), erfc(hi));
            if a.max(b) == 0.0 {
                continue; // 28 is past the underflow of the function
            }
            assert!(
                ((a - b) / a.max(b)).abs() < 1e-14,
                "erfc around {x}: {a:e} {b:e}"
            );
        }
    }
}

#[test]
fn ndtr_is_phi_with_its_symmetry_and_limits() {
    const NDTR_TABLE: [(f64, f64); 12] = [
        (-8.2, 1.2019351542735898e-16),
        (-5.0, 2.8665157187919455e-07),
        (-3.0, 0.0013498980316300957),
        (-1.5, 0.06680720126885809),
        (-0.5, 0.30853753872598694),
        (0.0, 0.5),
        (0.5, 0.6914624612740131),
        (1.0, 0.8413447460685429),
        (1.5, 0.9331927987311419),
        (3.0, 0.9986501019683699),
        (5.0, 0.9999997133484281),
        (8.2, 0.9999999999999999),
    ];
    for (z, want) in NDTR_TABLE {
        let got = ndtr(z);
        assert!(
            (got - want).abs() <= 1e-14 * want,
            "ndtr({z}) = {got:e} against {want:e}"
        );
    }
    assert_eq!(ndtr(f64::INFINITY), 1.0);
    assert_eq!(ndtr(f64::NEG_INFINITY), 0.0);
    // Φ(−x) = 1 − Φ(x), to the rounding of the subtraction.
    for x in [0.1, 0.9, 1.7, 2.5, 4.0] {
        assert!((ndtr(-x) + ndtr(x) - 1.0).abs() < 1e-15, "{x}");
    }
    // The tail keeps its relative precision where `1 − Φ(x)` loses it.
    assert!((ndtr(-30.0) - 4.906713927148764e-198).abs() <= 1e-14 * 4.906713927148764e-198);
}

// ------------------------------------------------------------------------------------------------------ cholesky

#[test]
fn cholesky_matches_numpy_and_refuses_what_is_not_positive_definite() {
    let r = vec![
        vec![1.0, 0.3, -0.2, 0.1],
        vec![0.3, 1.0, 0.5, 0.0],
        vec![-0.2, 0.5, 1.0, 0.4],
        vec![0.1, 0.0, 0.4, 1.0],
    ];
    let want = [
        [1.0, 0.0, 0.0, 0.0],
        [0.3, 0.9539392014169457, 0.0, 0.0],
        [-0.2, 0.5870395085642742, 0.7844645405527362, 0.0],
        [
            0.1,
            -0.031448545101657545,
            0.5589309851438244,
            0.822561330757253,
        ],
    ];
    let l = cholesky(&r).expect("positive definite");
    for i in 0..4 {
        for j in 0..4 {
            assert!(
                (l[i][j] - want[i][j]).abs() < 1e-15,
                "[{i}][{j}] {} {}",
                l[i][j],
                want[i][j]
            );
        }
    }
    // The identity gives the identity (the Monte Carlo of independent variables: `z = ε` exactly).
    let id = vec![vec![1.0, 0.0], vec![0.0, 1.0]];
    assert_eq!(cholesky(&id), Some(id));
    // The matrix of the probe of E-16 (0.9, 0.9, −0.9) is not positive definite; a singular one is not either.
    let bad = vec![
        vec![1.0, 0.9, -0.9],
        vec![0.9, 1.0, 0.9],
        vec![-0.9, 0.9, 1.0],
    ];
    assert_eq!(cholesky(&bad), None);
    assert_eq!(cholesky(&[vec![1.0, 1.0], vec![1.0, 1.0]]), None);
}
