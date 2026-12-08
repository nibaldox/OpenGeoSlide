"""Test vectors of the sampling of M2 (`crates/ogs-core/src/prob/sample.rs`), generated with the executable specification
`docs/m2/contrato/c1/ref_prob.py` (E19a.1). The Rust tests (`tests/m2_sample.rs`) read the JSON files that this script
writes next to itself.

    cd <repo> && env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python crates/ogs-core/tests/data/m2/gen_vectors.py [section ...]

Sections: `achieved` (`achieved.json`: the Pearson and Spearman correlation of the physical samples, E19c.4), `ndtri` (`ndtri.json`: Φ⁻¹ and φ), `marginals` (`marginals.json`: the truncated marginals, `ppf`, the moments, the
standard normal windows and the triangular moments), `cholesky` (`cholesky.json`: Cholesky of 3 matrices and the products by
rows), `mc` (`draws_mc.json`: Monte Carlo with a Gaussian copula), `fisher_yates` (`fisher_yates.json`: permutations) and `lhs`
(`draws_lhs.json`: Latin hypercube with Iman-Conover). No argument writes all of them. numpy only: `ref_prob.py` has no scipy; this script
uses scipy for a cross-check when it is installed (it does not change the vectors).

Encoding. Every `f64` is stored as its 64 bits in hexadecimal (16 characters, big endian), never as a decimal: before E20s
(H-04) `serde_json` without the `float_roundtrip` feature could read a decimal one ulp away, and a bit-exact vector must
stay bit-exact (the hexadecimal encoding stays: it does not depend on the reader). A list
of `f64` is one string with the 16 characters of each value one after another. Integers (permutations) are plain JSON
numbers. Each file says in `exact` which of its vectors the reference computes with operations that are exact in `f64`
(compare bit by bit) and in `ulp` how many ulp of difference the Rust test tolerates in the others (transcendental
functions: `exp`, `ln` and the `libm` of numpy against that of Rust).
"""
from __future__ import annotations

import json
import math
import re
import struct
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[4] / "docs" / "m2" / "contrato" / "c1"))
sys.dont_write_bytecode = True

import numpy as np  # noqa: E402

import ref_prob as rp  # noqa: E402


def hx(x: float) -> str:
    return struct.pack(">d", float(x)).hex()


def hxs(xs) -> str:
    return "".join(hx(x) for x in np.asarray(xs, dtype=np.float64).reshape(-1))


def write(name: str, obj: dict) -> None:
    path = HERE / name
    text = json.dumps(obj, indent=1, sort_keys=False)
    # a list of integers (a permutation) on one line: 1000 values per line instead of 1000 lines
    text = re.sub(r"\[\s*(-?\d+(?:,\s*-?\d+)*)\s*\]", lambda m: "[" + re.sub(r"\s+", "", m.group(1)) + "]", text)
    assert json.loads(text) == obj
    path.write_text(text + "\n", encoding="utf-8")
    print(f"{name}: {path.stat().st_size} bytes")


# ---------------------------------------------------------------------------------------------------------------------
# ndtri and phi
# ---------------------------------------------------------------------------------------------------------------------
def section_ndtri() -> None:
    ps: list[float] = []
    # (a) mesh of the centre and both shoulders: 800 points of (0, 1)
    ps += [i / 801.0 for i in range(1, 801)]
    # (b) lower tail from 10^-0.3 down to 10^-300 (the end of the range of AS241: `1e-300`), 600 points
    ps += [10.0 ** (-x) for x in np.linspace(0.3, 300.0, 600)]
    # (c) upper tail: 1 - 10^-x down to the neighbour of 1, 300 points (the values 1 - p are quantized in f64)
    ps += [1.0 - 10.0 ** (-x) for x in np.linspace(0.3, 15.9, 300)]
    # (d) the two branch points of AS241, one and a few ulps to each side: |q| = 0.425 and r = 5 (p = e^-25)
    for edge in (0.075, 0.925, math.exp(-25.0), 1.0 - math.exp(-25.0)):
        v = edge
        for _ in range(4):
            v = math.nextafter(v, 0.0)
        for _ in range(9):
            ps.append(v)
            v = math.nextafter(v, 1.0)
    # (e) the extremes of `to_unit` and the middle
    ps += [rp.U_MIN, rp.U_MAX, 0.5, math.nextafter(0.5, 0.0), math.nextafter(0.5, 1.0), 5e-324, rp.ONE_MINUS]
    # (f) 300 uniforms of the counter generator (seed 0, variable 0), as the engine will draw them
    ps += [rp.u_of(0, k, 0) for k in range(300)]
    p = np.array(ps, dtype=np.float64)
    z = rp.ndtri(p)
    assert np.all(np.isfinite(z)), "the vectors only use p in (0, 1)"
    try:  # cross-check of the reference against scipy (does not change the vectors)
        from scipy.special import ndtri as sp_ndtri

        rel = np.abs(z - sp_ndtri(p)) / np.maximum(np.abs(sp_ndtri(p)), 1e-300)
        print(f"ndtri: max relative difference against scipy = {rel.max():.3e}")
        assert rel.max() < 5e-15
    except ImportError:
        print("ndtri: scipy is not installed, the cross-check is skipped")
    # the density at 120 points: the grid, the tails and the limits
    zs = [x for x in np.linspace(-40.0, 40.0, 81)] + [rp.ndtri_s(q) for q in (rp.U_MIN, 1e-10, 0.1, 0.5, 0.9, rp.U_MAX)]
    zs += [0.0, 1e-300, -1e-300, 37.5, -37.5, 38.6, -38.6]
    zs_np = np.array(zs, dtype=np.float64)
    phi = np.array([rp._phi(float(v)) for v in zs_np])
    write(
        "ndtri.json",
        {
            "doc": "ndtri (AS241) and phi: `z = ref_prob.ndtri(p)`, `phi = ref_prob._phi(z)`; f64 as hexadecimal bits",
            "n_ndtri": int(len(p)),
            "ulp": 4,
            "exact": [],
            "p": hxs(p),
            "z": hxs(z),
            "n_phi": int(len(zs_np)),
            "phi_z": hxs(zs_np),
            "phi": hxs(phi),
        },
    )


# ---------------------------------------------------------------------------------------------------------------------
# truncated marginals, effective moments
# ---------------------------------------------------------------------------------------------------------------------
INF = math.inf

# name, parameter, distribution, value of the model, sd, min, max. One per branch of `ppf` and of `effective_moments`:
# no truncation, truncation by `min`/`max`, truncation by the domain of the parameter, the reflected branch (`za >= 0`),
# open ends of the domain (`ru`, `kh`), a mode on a limit, and the degenerate `sd` of the identity of F9.9.
MARGINALS = [
    ("normal_free", "unit_weight", "normal", 18.0, 1.0, None, None),
    ("normal_min_max", "cohesion", "normal", 10.0, 4.0, 2.0, 20.0),
    ("normal_min_only", "cohesion", "normal", 10.0, 4.0, 3.0, None),
    ("normal_max_only", "cohesion", "normal", 10.0, 4.0, None, 14.0),
    ("normal_reflected_min_eq_mean", "cohesion", "normal", 10.0, 4.0, 10.0, None),
    ("normal_reflected_narrow", "cohesion", "normal", 10.0, 4.0, 10.0, 10.5),
    ("normal_symmetric_one_sd", "cohesion", "normal", 10.0, 4.0, 6.0, 14.0),
    ("normal_domain_friction", "friction_angle", "normal", 30.0, 15.0, None, None),
    ("normal_domain_friction_narrow", "friction_angle", "normal", 30.0, 15.0, 25.0, 35.0),
    ("normal_open_end_ru", "ru", "normal", 0.3, 0.3, None, None),
    ("normal_open_end_ru_tiny_mean", "ru", "normal", 0.001, 0.5, None, None),
    ("normal_kh_open_end", "kh", "normal", 0.15, 0.2, None, None),
    ("normal_gsi", "gsi", "normal", 60.0, 15.0, None, None),
    ("normal_no_domain_shift", "piezometric_shift", "normal", 0.0, 0.5, None, None),
    ("normal_no_domain_shift_cut", "piezometric_shift", "normal", 0.0, 0.5, -0.4, 0.9),
    ("normal_degenerate_sd", "cohesion", "normal", 10.0, 1e-12, None, None),
    ("normal_far_tail_min", "cohesion", "normal", 10.0, 1e-3, 10.0, 10.005),
    ("lognormal_free", "unit_weight", "lognormal", 20.0, 2.0, None, None),
    ("lognormal_high_cov", "cohesion", "lognormal", 10.0, 15.0, None, None),
    ("lognormal_reflected_min", "cohesion", "lognormal", 10.0, 8.0, 9.0, None),
    ("lognormal_reflected_min_max", "cohesion", "lognormal", 10.0, 8.0, 9.0, 12.0),
    ("lognormal_min_max", "cohesion", "lognormal", 10.0, 3.0, 4.0, 25.0),
    ("lognormal_domain_friction", "friction_angle", "lognormal", 30.0, 12.0, None, None),
    ("lognormal_degenerate_sd", "cohesion", "lognormal", 10.0, 1e-12, None, None),
    ("lognormal_ru", "ru", "lognormal", 0.2, 0.15, None, None),
    ("lognormal_mi", "mi", "lognormal", 10.0, 3.0, None, None),
    ("uniform_free", "cohesion", "uniform", 8.0, None, 5.0, 15.0),
    ("uniform_domain_cut", "cohesion", "uniform", 5.0, None, -5.0, 15.0),
    ("uniform_shift", "piezometric_shift", "uniform", 0.0, None, -1.5, 1.0),
    ("uniform_kh_open_end", "kh", "uniform", 0.05, None, 0.0, 2.0),
    ("triangular_free", "kh", "triangular", 0.1, None, 0.0, 0.2),
    ("triangular_asymmetric", "cohesion", "triangular", 4.0, None, 2.0, 20.0),
    ("triangular_domain_cut", "cohesion", "triangular", 3.0, None, -2.0, 12.0),
    ("triangular_mode_on_min", "cohesion", "triangular", 2.0, None, 2.0, 12.0),
    ("triangular_mode_on_max", "cohesion", "triangular", 12.0, None, 2.0, 12.0),
    ("triangular_shift", "piezometric_shift", "triangular", 0.0, None, -1.0, 2.5),
    ("triangular_kh_open_end", "kh", "triangular", 0.5, None, 0.0, 3.0),
]


def u_grid() -> np.ndarray:
    """200 uniforms: the extremes of `to_unit`, the tails, 190 midpoints, the middle and 3 of the generator."""
    u = [rp.U_MIN, 1e-12, 1e-6]
    u += [(k + 0.5) / 190.0 for k in range(190)]
    u += [0.5, 1.0 - 1e-6, 1.0 - 1e-12, rp.U_MAX]
    u += [rp.u_of(0, k, 0) for k in range(3)]
    assert len(u) == 200
    return np.array(u, dtype=np.float64)


def make_variable(index: int, param: str, dist: str, value: float, sd, lo, hi) -> rp.Variable:
    v = rp.Variable(
        id=f"v{index}", index=index, target={}, param=param, dist=dist, value=value, sd_in=sd, min_in=lo, max_in=hi,
        source=None,
    )
    v.prepare()
    return v


def opt(x) -> str | None:
    return None if x is None else hx(x)


def section_marginals() -> None:
    u = u_grid()
    cases = []
    for i, (name, param, dist, value, sd, lo, hi) in enumerate(MARGINALS):
        v = make_variable(i, param, dist, value, sd, lo, hi)
        x = v.ppf(u)
        assert np.all(np.isfinite(x)) and np.all(x >= v.a) and np.all(x <= v.b), name
        em, es = v.effective_moments()
        cases.append(
            {
                "name": name,
                "param": param,
                "dist": dist,
                "value": hx(value),
                "sd": opt(sd),
                "min": opt(lo),
                "max": opt(hi),
                # `prepare`: the effective limits, the derived constants and the mass of the truncation
                "prepared": {k: hx(getattr(v, k)) for k in ("a", "b", "sd", "mu_ln", "sig_ln", "za", "zb", "mass", "lost")},
                "x": hxs(x),
                "effective_mean": hx(em),
                "effective_sd": hx(es),
            }
        )
    # windows of the standard normal for `trunc_std_normal`: whole line, centred, both halves, far tails, tiny windows
    windows = [
        (-INF, INF), (-1.0, 1.0), (-INF, 0.0), (0.0, INF), (0.0, 1e-3), (1e-9, 2e-9), (3.0, 5.0), (8.0, 9.0), (-9.0, -8.0),
        (-INF, -6.0), (6.0, INF), (-2.5, 0.3), (-0.2, 40.0), (37.0, 38.0), (-38.0, -37.0), (1.0, 1.0 + 1e-6),
    ]
    std_windows = []
    uw = np.array([rp.U_MIN, 1e-9] + [(k + 0.5) / 48.0 for k in range(48)] + [1.0 - 1e-9, rp.U_MAX], dtype=np.float64)
    for za, zb in windows:
        z = rp._trunc_std_normal(uw, za, zb)
        assert np.all(np.isfinite(z))
        std_windows.append({"za": hx(za), "zb": hx(zb), "z": hxs(z)})
    # `tri_moment` for p = 0, 1, 2 on windows of a triangular distribution (including a mode on a limit)
    tri = []
    for lo, mo, hi in [(0.0, 0.1, 0.2), (2.0, 4.0, 20.0), (-2.0, 3.0, 12.0), (2.0, 2.0, 12.0), (2.0, 12.0, 12.0), (-1.0, 0.0, 2.5)]:
        for a, b in [(lo, hi), (lo + 0.1 * (hi - lo), hi - 0.2 * (hi - lo)), (mo, hi), (lo, mo), (max(lo, 0.0), hi)]:
            vals = [rp._tri_moment(p, a, b, lo, mo, hi) for p in (0, 1, 2)]
            tri.append({"lo": hx(lo), "mo": hx(mo), "hi": hx(hi), "a": hx(a), "b": hx(b), "m": hxs(vals)})
    write(
        "marginals.json",
        {
            "doc": "truncated marginals (`Variable.prepare`, `ppf`, `effective_moments`), `trunc_std_normal` and `tri_moment`",
            "ulp": 4,
            "exact": [],
            "u": hxs(u),
            "cases": cases,
            "uw": hxs(uw),
            "std_windows": std_windows,
            "tri_moments": tri,
        },
    )


# ---------------------------------------------------------------------------------------------------------------------
# Cholesky and the triangular products by rows
# ---------------------------------------------------------------------------------------------------------------------
def mat_hex(m) -> str:
    return hxs(np.asarray(m, dtype=np.float64))


def section_cholesky() -> None:
    mats = {
        "r3": [[1.0, -0.5, 0.2], [-0.5, 1.0, 0.3], [0.2, 0.3, 1.0]],
        "r4": [[1.0, -0.7, 0.4, 0.0], [-0.7, 1.0, 0.1, 0.25], [0.4, 0.1, 1.0, -0.35], [0.0, 0.25, -0.35, 1.0]],
        "r5": [
            [1.0, 0.6, -0.3, 0.0, 0.15],
            [0.6, 1.0, 0.2, -0.1, 0.0],
            [-0.3, 0.2, 1.0, 0.45, -0.25],
            [0.0, -0.1, 0.45, 1.0, 0.5],
            [0.15, 0.0, -0.25, 0.5, 1.0],
        ],
    }
    out = []
    for name, r in mats.items():
        R = np.array(r)
        L = rp.cholesky(R)
        assert L is not None
        n = len(r)
        # 20 rows of normal scores from the counter generator (seed 3): the input of both products
        S = np.array([[rp.ndtri_s(rp.u_of(3, k, j)) for j in range(n)] for k in range(20)])
        out.append(
            {
                "name": name,
                "n": n,
                "r": mat_hex(R),
                "l": mat_hex(L),
                "s": mat_hex(S),
                "solve": mat_hex(rp._lower_solve_rows(L, S)),
                "mul": mat_hex(rp._lower_mul_rows(L, S)),
            }
        )
    not_pd = [[1.0, 0.9, -0.9], [0.9, 1.0, 0.9], [-0.9, 0.9, 1.0]]
    assert rp.cholesky(np.array(not_pd)) is None
    write(
        "cholesky.json",
        {
            "doc": "Cholesky of three matrices and the products by rows `_lower_solve_rows`, `_lower_mul_rows`: bit by bit",
            "exact": ["l", "solve", "mul"],
            "ulp": 0,
            "matrices": out,
            "not_positive_definite": mat_hex(not_pd),
        },
    )


# ---------------------------------------------------------------------------------------------------------------------
# draws: Monte Carlo and LHS
# ---------------------------------------------------------------------------------------------------------------------
# (name, parameter, distribution, value, sd, min, max): normal truncated by `min` and lognormal truncated by the domain and
# a triangular (three variables); and a set of four that has the four distributions.
SET3 = [
    ("c_normal_min", "cohesion", "normal", 10.0, 3.0, 1.0, None),
    ("phi_lognormal", "friction_angle", "lognormal", 30.0, 6.0, None, None),
    ("kh_triangular", "kh", "triangular", 0.1, None, 0.0, 0.3),
]
SET4 = [
    ("c_normal_cut", "cohesion", "normal", 12.0, 4.0, 2.0, 22.0),
    ("phi_lognormal", "friction_angle", "lognormal", 28.0, 5.0, None, None),
    ("gamma_uniform", "unit_weight", "uniform", 19.0, None, 17.0, 21.0),
    ("shift_triangular", "piezometric_shift", "triangular", 0.0, None, -1.0, 2.5),
]
# correlation pairs by position: none, full (every variable is in a pair) and partial (one variable is not)
CORR3 = {
    "none": [],
    "full": [(0, 1, -0.5), (1, 2, 0.3), (0, 2, 0.2)],
    "partial": [(0, 1, -0.7)],
}
CORR4 = {"two_pairs": [(0, 1, -0.5), (2, 3, 0.3)]}


def descriptor(i: int, row) -> dict:
    name, param, dist, value, sd, lo, hi = row
    return {"name": name, "param": param, "dist": dist, "value": hx(value), "sd": opt(sd), "min": opt(lo), "max": opt(hi)}


def draw_case(method: str, rows, corr_name: str, pairs, n: int, seed: int, full: bool) -> dict:
    vars_ = [make_variable(i, r[1], r[2], r[3], r[4], r[5], r[6]) for i, r in enumerate(rows)]
    R = rp.correlation_matrix(vars_, [{"a": f"v{i}", "b": f"v{j}", "rho": rho} for i, j, rho in pairs])
    d = rp.draw_mc(vars_, R, n, seed) if method == "mc" else rp.draw_lhs(vars_, R, n, seed)
    assert np.all(np.isfinite(d.Z)) and np.all(np.isfinite(d.X))
    return {
        "name": f"{method}_{len(rows)}vars_{corr_name}_n{n}_seed{seed}",
        "method": method,
        "n": n,
        "seed": seed,
        "vars": [descriptor(i, r) for i, r in enumerate(rows)],
        "pairs": [[i, j, hx(rho)] for i, j, rho in pairs],
        "z": hxs(d.Z),
        "u": hxs(d.U) if full else None,  # u only where the file stays small: N = 50
        "x": hxs(d.X),
    }


def section_mc() -> None:
    cases = []
    for corr_name, pairs in CORR3.items():
        cases.append(draw_case("mc", SET3, corr_name, pairs, 50, 0, True))
    for corr_name in ("none", "full"):
        cases.append(draw_case("mc", SET3, corr_name, CORR3[corr_name], 1000, 7, False))
    cases.append(draw_case("mc", SET4, "two_pairs", CORR4["two_pairs"], 50, 11, True))
    write(
        "draws_mc.json",
        {
            "doc": "draw_mc of ref_prob.py: z = L·eps, u = Phi(z), x by the truncated inverse CDF; rows [k][j]; f64 as hexadecimal bits",
            "ulp": 4,
            "exact": [],
            "cases": cases,
        },
    )


def section_fisher_yates() -> None:
    cases = []
    # n = 1, 2, 10 and 1000, with several (seed, j): integers, so bit by bit
    for n in (1, 2, 10, 1000):
        for seed, j in ((0, 0), (0, 1), (12345, 7), (9007199254740991, 3)):
            p = rp.fisher_yates(n, seed, j)
            assert sorted(p.tolist()) == list(range(n))
            cases.append({"n": n, "seed": seed, "j": j, "perm": [int(v) for v in p]})
    write(
        "fisher_yates.json",
        {
            "doc": "fisher_yates of ref_prob.py (Durstenfeld with Lemire's `below`): integers, bit by bit",
            "exact": ["perm"],
            "cases": cases,
        },
    )


def strata_of(U: np.ndarray, n: int, seed: int) -> np.ndarray:
    """The permutations [k][j] that `draw_lhs` used, recovered from its `u` and checked: `u = (perm + v)/N` bit by bit."""
    N, nv = U.shape
    perm = np.empty((N, nv), dtype=np.int64)
    ks = np.arange(N, dtype=np.uint64)
    for j in range(nv):
        v = rp.u_np(seed, ks, j, rp.STREAM_JITTER)
        perm[:, j] = np.rint(U[:, j] * N - v).astype(np.int64)
        again = np.clip((perm[:, j] + v) / N, rp.U_MIN, rp.U_MAX)
        assert np.array_equal(again, U[:, j]), "u is not (perm + v)/N"
        assert sorted(perm[:, j].tolist()) == list(range(N)), "not a permutation"
    return perm


def lhs_case(rows, corr_name: str, pairs, n: int, seed: int, full: bool) -> dict:
    vars_ = [make_variable(i, r[1], r[2], r[3], r[4], r[5], r[6]) for i, r in enumerate(rows)]
    R = rp.correlation_matrix(vars_, [{"a": f"v{i}", "b": f"v{j}", "rho": rho} for i, j, rho in pairs])
    d = rp.draw_lhs(vars_, R, n, seed)
    assert np.all(np.isfinite(d.Z)) and np.all(np.isfinite(d.X))
    perm = strata_of(d.U, n, seed)
    # Iman-Conover must be robust to the last bits of `corrcoef`: the smallest relative gap between neighbours of `T`
    # is the margin by which the permutation survives a different order of summation (reported, not stored)
    return {
        "name": f"lhs_{len(rows)}vars_{corr_name}_n{n}_seed{seed}",
        "method": "lhs",
        "n": n,
        "seed": seed,
        "vars": [descriptor(i, r) for i, r in enumerate(rows)],
        "pairs": [[i, j, hx(rho)] for i, j, rho in pairs],
        "perm": [[int(v) for v in perm[:, j]] for j in range(len(rows))],
        "z": hxs(d.Z),
        "u": hxs(d.U) if full else None,
        "x": hxs(d.X),
    }


def iman_conover_margin(rows, pairs, n: int, seed: int) -> float:
    """Smallest gap between consecutive sorted values of each column of `T`, relative to the scale of `T`: how far the
    ranks are from a tie, to be compared with the 1e-15 that an order of summation can move `T` by."""
    vars_ = [make_variable(i, r[1], r[2], r[3], r[4], r[5], r[6]) for i, r in enumerate(rows)]
    R = rp.correlation_matrix(vars_, [{"a": f"v{i}", "b": f"v{j}", "rho": rho} for i, j, rho in pairs])
    nv = len(rows)
    perm = np.empty((n, nv), dtype=np.int64)
    for j in range(nv):
        perm[:, j] = rp.fisher_yates(n, seed, j)
    sub = [j for j in range(nv) if any(R[j, i] != 0.0 for i in range(nv) if i != j)]
    if not sub:
        return math.inf
    S = rp.ndtri((perm[:, sub].astype(np.float64) + 1.0) / (n + 1.0))
    Cs = np.corrcoef(S, rowvar=False).reshape(len(sub), len(sub))
    T = rp._lower_mul_rows(rp.cholesky(R[np.ix_(sub, sub)]), rp._lower_solve_rows(rp.cholesky(Cs), S))
    gaps = [np.diff(np.sort(T[:, c])).min() / max(np.abs(T[:, c]).max(), 1.0) for c in range(len(sub))]
    return float(min(gaps))


def section_lhs() -> None:
    cases = []
    margin = math.inf
    for corr_name, pairs in CORR3.items():
        cases.append(lhs_case(SET3, corr_name, pairs, 50, 0, True))
        margin = min(margin, iman_conover_margin(SET3, pairs, 50, 0))
    for corr_name in ("none", "full"):
        cases.append(lhs_case(SET3, corr_name, CORR3[corr_name], 1000, 7, False))
        margin = min(margin, iman_conover_margin(SET3, CORR3[corr_name], 1000, 7))
    cases.append(lhs_case(SET4, "two_pairs", CORR4["two_pairs"], 50, 11, True))
    margin = min(margin, iman_conover_margin(SET4, CORR4["two_pairs"], 50, 11))
    print(f"lhs: smallest relative gap between neighbouring values of T: {margin:.3e} (a summation order moves T by ~1e-15)")
    assert margin > 1e-10
    write(
        "draws_lhs.json",
        {
            "doc": "draw_lhs of ref_prob.py (Fisher-Yates strata, jitter, Iman-Conover on van der Waerden scores): the "
            "permutations `perm[j][k]` bit by bit, `u = (perm + v)/N` bit by bit, `z` and `x` to 4 ulp; f64 as hexadecimal bits",
            "ulp": 4,
            "exact": ["perm", "u"],
            "cases": cases,
        },
    )


# ---------------------------------------------------------------------------------------------------------------------
# achieved correlation (E19c.4)
# ---------------------------------------------------------------------------------------------------------------------
SET_LENS = [
    ("c_normal_cut", "cohesion", "normal", 40.0, 10.0, 35.0, 60.0),
    ("phi_normal_cut", "friction_angle", "normal", 20.0, 5.0, 18.0, 35.0),
]


def achieved_case(name: str, X: np.ndarray) -> dict:
    """The matrices of `ref_prob.pearson_matrix` and `spearman_matrix` for the physical samples `X` (N x n): only `+ - * / sqrt` in
    sample order, so the engine must give the same 64 bits."""
    assert np.all(np.isfinite(X))
    return {
        "name": name,
        "n_rows": int(X.shape[0]),
        "n_cols": int(X.shape[1]),
        "x": hxs(X),
        "pearson": hxs(rp.pearson_matrix(X)),
        "spearman": hxs(rp.spearman_matrix(X)),
    }


def section_achieved() -> None:
    cases = []

    def draws(method, rows, pairs, n, seed):
        vars_ = [make_variable(i, r[1], r[2], r[3], r[4], r[5], r[6]) for i, r in enumerate(rows)]
        R = rp.correlation_matrix(vars_, [{"a": f"v{i}", "b": f"v{j}", "rho": rho} for i, j, rho in pairs])
        return (rp.draw_mc if method == "mc" else rp.draw_lhs)(vars_, R, n, seed).X

    cases.append(achieved_case("mc_3vars_full_n1000_seed7", draws("mc", SET3, CORR3["full"], 1000, 7)))
    cases.append(achieved_case("lhs_3vars_full_n1000_seed7", draws("lhs", SET3, CORR3["full"], 1000, 7)))
    cases.append(achieved_case("mc_4vars_two_pairs_n500_seed11", draws("mc", SET4, CORR4["two_pairs"], 500, 11)))
    cases.append(achieved_case("lhs_4vars_two_pairs_n500_seed11", draws("lhs", SET4, CORR4["two_pairs"], 500, 11)))
    # the case of the review: rho = -0.9 on c and phi truncated: the values have Pearson of about -0.84, not -0.9
    cases.append(achieved_case("lhs_lens_rho-0.9_truncated_n1000_seed11", draws("lhs", SET_LENS, [(0, 1, -0.9)], 1000, 11)))
    # ties: a discrete column, a column of two values and a continuous one
    rng = np.random.default_rng(3)
    ties = np.column_stack([rng.integers(0, 5, 200).astype(float), rng.integers(0, 2, 200).astype(float), rng.random(200)])
    cases.append(achieved_case("ties_discrete_n200", ties))
    # a constant column: its correlation with the others is 0 (not NaN)
    const = np.column_stack([rng.random(50), np.full(50, 2.5), rng.random(50)])
    cases.append(achieved_case("constant_column_n50", const))
    lens = next(c for c in cases if c["name"].startswith("lhs_lens"))
    p = np.array([f64_from_hex(lens["pearson"][16 * i:16 * i + 16]) for i in range(4)]).reshape(2, 2)
    print(f"achieved: LHS rho = -0.9 truncated: Pearson {p[0, 1]:.5f} (the review measured -0.84056 with N = 4000)")
    write(
        "achieved.json",
        {
            "doc": "pearson_matrix and spearman_matrix of ref_prob.py (E19c.4) of the physical samples `x` (n_rows x n_cols, row major): "
            "sequential sums and only + - * / sqrt, so the engine gives the same bits; the ties take the average rank; f64 as hexadecimal bits",
            "ulp": 0,
            "exact": ["pearson", "spearman"],
            "cases": cases,
        },
    )


def f64_from_hex(h: str) -> float:
    return struct.unpack(">d", bytes.fromhex(h))[0]


SECTIONS = {
    "ndtri": section_ndtri,
    "marginals": section_marginals,
    "cholesky": section_cholesky,
    "mc": section_mc,
    "fisher_yates": section_fisher_yates,
    "lhs": section_lhs,
    "achieved": section_achieved,
}


if __name__ == "__main__":
    wanted = sys.argv[1:] or list(SECTIONS)
    for name in wanted:
        SECTIONS[name]()
