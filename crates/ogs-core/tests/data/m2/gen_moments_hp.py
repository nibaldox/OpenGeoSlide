"""Independent high-precision reference of the effective moments of the truncated marginals (E19c.3, R-N-02):
`moments_hp.json`, which `tests/m2_moments.rs` reads.

    cd <repo> && env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python crates/ogs-core/tests/data/m2/gen_moments_hp.py [--check] [--mpmath]

Why a second source. `gen_vectors.py` runs `ref_prob.py`, the executable specification: it proves that the engine and the
reference agree (bit by bit, ≤ 4 ulp), not that either is right. The review RM2 (lens N) showed the closed formulas lose
all their digits in a narrow window (a triangular on [49.99999, 50.00001] reported σ = 4.47 instead of 4.1e-6). The
figures here come from a different route, with no code of the product in it:

* `uniform`, `triangular`: **exact rational arithmetic** (`fractions.Fraction`) of the moments of the density on the
  window, then one correctly rounded conversion. The input floats are taken as exact.
* `normal`, `lognormal`: adaptive Gauss-Kronrod quadrature (`scipy.integrate.quad`, `epsrel = 1e-13`, the error that
  scipy estimates is asserted) of the density of the standardized variable, **centred on the window** (the centre and
  the half-width come from exact rationals, so a window of relative width 1e-7 keeps all its digits), with the maximum
  of the exponent subtracted so that nothing overflows or underflows, and, for the lognormal, `expm1(s·t)` so that the
  variance is a sum of squares of small deviations. Tails (one end at infinity) are integrated from the finite end over
  the 12 units where the density is not yet below e⁻⁷².
* `--mpmath` (only when `mpmath` is importable; the oracle environment does not have it): cross-checks every figure of the
  written file against the closed formulas at 400 digits and prints the worst relative error. It writes nothing.

* `lognormal_params`: `(μ, s)` of the logarithm of a lognormal for CV from 1e-8 to 1e160 (E19c.6), with `decimal` at 80 digits.

Every `f64` is its 64 bits in hexadecimal (see `gen_vectors.py`), so what the Rust test reads is what was computed.
`--check` regenerates in memory and fails if the versioned file differs.
"""
from __future__ import annotations

import json
import math
import struct
import sys
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
INF = math.inf
TINY = 1e-290

# Tolerances of E19c.3 (the engine must meet them against this file).
MEAN_REL = 1e-9
SD_REL = 1e-6


def hx(x: float) -> str:
    return struct.pack(">d", float(x)).hex()


def fr(x: float) -> Fraction:
    return Fraction(x)


# ---------------------------------------------------------------------------------------------------------------------
# exact rational moments (uniform, triangular)
# ---------------------------------------------------------------------------------------------------------------------
def uniform_exact(a: float, b: float) -> tuple[float, float]:
    a_, b_ = fr(a), fr(b)
    return float((a_ + b_) / 2), math.sqrt(float((b_ - a_) ** 2 / 12))


def triangular_exact(a: float, b: float, lo: float, mo: float, hi: float) -> tuple[float, float]:
    """Mean and sd of the triangular (lo, mo, hi) truncated to [a, b] with exact rationals: the moments of order 0 to 2 of
    a density that is linear on each side of the mode are polynomials, integrated exactly."""
    fa, fb, flo, fmo, fhi = map(fr, (a, b, lo, mo, hi))

    def piece(p: Fraction, q: Fraction, c0: Fraction, c1: Fraction) -> list[Fraction]:
        # ∫ x^k (c0 + c1 x) dx over [p, q], k = 0, 1, 2
        def prim(x: Fraction, k: int) -> Fraction:
            return c0 * x ** (k + 1) / (k + 1) + c1 * x ** (k + 2) / (k + 2)

        return [prim(q, k) - prim(p, k) for k in range(3)]

    tot = [Fraction(0)] * 3
    if fmo > flo:  # f = 2 (x − lo) / ((hi − lo)(mo − lo))
        p, q = max(fa, flo), min(fb, fmo)
        if q > p:
            k = 2 / ((fhi - flo) * (fmo - flo))
            for i, v in enumerate(piece(p, q, -k * flo, k)):
                tot[i] += v
    if fhi > fmo:  # f = 2 (hi − x) / ((hi − lo)(hi − mo))
        p, q = max(fa, fmo), min(fb, fhi)
        if q > p:
            k = 2 / ((fhi - flo) * (fhi - fmo))
            for i, v in enumerate(piece(p, q, k * fhi, -k)):
                tot[i] += v
    mean = tot[1] / tot[0]
    var = tot[2] / tot[0] - mean * mean
    return float(mean), math.sqrt(float(var))


# ---------------------------------------------------------------------------------------------------------------------
# quadrature (normal, lognormal)
# ---------------------------------------------------------------------------------------------------------------------
def _quad(f, a: float, b: float, points=None, scale: float | None = None) -> float:
    """∫ f over [a, b] to a relative `1e-13` of `scale` (the integral of |f|; by default the value itself: for a first
    moment, which can cancel to almost 0, the caller passes the scale). The error that scipy estimates is asserted."""
    import warnings

    from scipy.integrate import quad

    abs_tol = 0.0 if scale is None else 1e-15 * scale
    with warnings.catch_warnings():
        # "roundoff error detected": scipy cannot reach 1e-13 on some integrands and says so; what counts is the error it
        # estimates, asserted below, and `--mpmath` measures the real one against the closed formulas.
        warnings.simplefilter("ignore", category=Warning)
        val, err = quad(f, a, b, epsabs=abs_tol, epsrel=1e-13, limit=500, points=points)
    assert err <= 1e-11 * (abs(val) if scale is None else scale), f"quad: {val} ± {err} on [{a}, {b}]"
    return val


def normal_quad(m: float, sd: float, a: float, b: float) -> tuple[float, float]:
    m_, sd_ = fr(m), fr(sd)
    if a > -INF and b < INF:
        a_, b_ = fr(a), fr(b)
        h = float((b_ - a_) / (2 * sd_))
        c = float(((a_ + b_) / 2 - m_) / sd_)
        mid = (a_ + b_) / 2
        # weight exp(-c t - t²/2) on [-h, h]; maximum of the exponent at t* = -c, clipped to the window
        tstar = min(max(-c, -h), h)

        def w(t: float) -> float:
            return math.exp(-c * t - 0.5 * t * t + c * tstar + 0.5 * tstar * tstar)

        lo, hi = -h, h
        pts = [tstar] if lo < tstar < hi else None
        # beyond t* ± 12 the weight is below e^-72 of its maximum: clip
        lo, hi = max(lo, tstar - 12.0), min(hi, tstar + 12.0)
        m0 = _quad(w, lo, hi, pts)
        et = _quad(lambda t: t * w(t), lo, hi, pts, scale=m0 * max(abs(lo), abs(hi))) / m0
        vt = _quad(lambda t: (t - et) ** 2 * w(t), lo, hi, pts) / m0
        return float(mid + sd_ * Fraction(et)), sd * math.sqrt(vt)
    # one end at infinity: integrate in z from the finite end
    if a > -INF:  # [a, ∞)
        sign, al = 1.0, float((fr(a) - m_) / sd_)
    else:  # (−∞, b]: reflect
        sign, al = -1.0, float((m_ - fr(b)) / sd_)
    z0 = max(al, 0.0)
    top = al + 12.0 if al >= 0 else 12.0

    def wz(z: float) -> float:
        return math.exp(-0.5 * (z * z - z0 * z0))

    pts = [0.0] if al < 0 < top else None
    m0 = _quad(wz, al, top, pts)
    ez = _quad(lambda z: z * wz(z), al, top, pts, scale=m0 * max(abs(al), abs(top))) / m0
    vz = _quad(lambda z: (z - ez) ** 2 * wz(z), al, top, pts) / m0
    return m + sign * sd * ez, sd * math.sqrt(vz)


def lognormal_params(m: float, sd: float) -> tuple[float, float]:
    s2 = math.log1p((sd / m) ** 2)
    return math.log(m) - 0.5 * s2, math.sqrt(s2)


def lognormal_quad(m: float, sd: float, a: float, b: float) -> tuple[float, float]:
    mu, s = lognormal_params(m, sd)
    if a < TINY:  # the open end of the domain (next float after 0) is no limit in a quadrature
        a = 0.0
    if a > 0 and b < INF:
        a_, b_ = fr(a), fr(b)
        h = math.log1p(float((b_ - a_) / a_)) / (2 * s)  # half-width in the standard normal space
        la = math.log(a)
        c = (la + 0.5 * math.log1p(float((b_ - a_) / a_)) - mu) / s
        tstar = min(max(-c, -h), h)

        def w(t: float) -> float:
            return math.exp(-c * t - 0.5 * t * t + c * tstar + 0.5 * tstar * tstar)

        lo, hi = -h, h
        pts = [tstar] if lo < tstar < hi else None
        lo, hi = max(lo, tstar - 12.0), min(hi, tstar + 12.0)
        m0 = _quad(w, lo, hi, pts)
        e1 = _quad(lambda t: math.expm1(s * t) * w(t), lo, hi, pts, scale=m0 * max(abs(math.expm1(s * lo)), abs(math.expm1(s * hi)))) / m0
        v = _quad(lambda t: (math.expm1(s * t) - e1) ** 2 * w(t), lo, hi, pts) / m0
        xc = math.sqrt(a) * math.sqrt(b)  # e^{μ + s c}: the geometric centre of the window
        return xc * (1.0 + e1), xc * math.sqrt(v)
    # [a, ∞), (0, b] or the whole line: in z, from the peak of the density clipped to the window; the variable is
    # y = z − z0, so X = e^{μ + s·z0}·e^{s·y} and expm1(s·y) is of order 1 where the mass is
    al = (math.log(a) - mu) / s if a > 0 else -INF
    be = (math.log(b) - mu) / s if b < INF else INF
    z0 = min(max(0.0, al), be)  # maximum of exp(−z²/2) on the window

    def w0(y: float) -> float:
        z = z0 + y
        return math.exp(-0.5 * (z * z - z0 * z0))

    # the integrand e^{sz}·w0 peaks at z = s + ...: the range is wide enough for it
    lo, hi = max(al - z0, -12.0 - s), min(be - z0, 12.0 + s)
    pts = [-z0] if lo < -z0 < hi else None
    m0 = _quad(w0, lo, hi, pts)
    scale = m0 * max(abs(math.expm1(s * lo)), abs(math.expm1(s * hi)))
    e1 = _quad(lambda y: math.expm1(s * y) * w0(y), lo, hi, pts, scale=scale) / m0
    v = _quad(lambda y: (math.expm1(s * y) - e1) ** 2 * w0(y), lo, hi, pts) / m0
    xr = math.exp(mu + s * z0)
    return xr * (1.0 + e1), xr * math.sqrt(v)


# ---------------------------------------------------------------------------------------------------------------------
# the cases
# ---------------------------------------------------------------------------------------------------------------------
# Domains of the parameters the cases use (F9.2.1): `(lower, upper, lower_open, upper_open)`.
DOMAIN = {
    "piezometric_shift": (-INF, INF, False, False),
    "unit_weight": (0.0, INF, True, False),
    "cohesion": (0.0, INF, False, False),
    "kh": (0.0, 1.0, False, True),
}


def window_of(param: str, lo, hi) -> tuple[float, float]:
    """Effective limits `[a, b]`: `[min, max]` intersected with the domain; an open end is the next float inside."""
    d_lo, d_hi, lo_open, hi_open = DOMAIN[param]
    a_dom = math.nextafter(d_lo, INF) if (lo_open and d_lo > -INF) else d_lo
    b_dom = math.nextafter(d_hi, -INF) if (hi_open and d_hi < INF) else d_hi
    a = a_dom if lo is None else max(lo, a_dom)
    b = b_dom if hi is None else min(hi, b_dom)
    return a, b


def case(name: str, param: str, dist: str, value: float, sd, lo, hi) -> dict:
    """One case: the input (`value`, `sd`, `min`, `max`) and the reference `mean`/`sd_eff` of the distribution truncated to
    the effective window (`[min, max]` ∩ the domain of `param`). For `uniform` and `triangular`, `min`/`max` are the support
    (the triangle is `(min, value, max)`) and the domain is what truncates."""
    a, b = window_of(param, lo, hi)
    if dist == "normal":
        mean, sd_eff = normal_quad(value, sd, a, b)
    elif dist == "lognormal":
        mean, sd_eff = lognormal_quad(value, sd, a, b)
    elif dist == "uniform":
        mean, sd_eff = uniform_exact(max(a, lo), min(b, hi))
    else:
        mean, sd_eff = triangular_exact(max(a, lo), min(b, hi), lo, value, hi)
    return {
        "name": name,
        "param": param,
        "dist": dist,
        "value": hx(value),
        "sd": None if sd is None else hx(sd),
        "min": None if lo is None else hx(lo),
        "max": None if hi is None else hx(hi),
        "mean": hx(mean),
        "sd_eff": hx(sd_eff),
    }


REL_WIDTHS = [1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7]  # full width of the window in units of sd (normal), of the log (lognormal)


def normal_cases() -> list[dict]:
    out: list[dict] = []
    # (value, sd): the lens' one, a small one and one with a large value and a small sd
    for value, sd in ((50.0, 10.0), (0.3, 0.2), (1000.0, 0.1)):
        for c in (-30.0, -8.0, -3.0, 0.0, 0.5, 2.5, 5.0, 8.0, 12.0, 20.0, 30.0):
            for w in REL_WIDTHS + [0.5, 1.0, 3.0, 4.0, 8.0]:
                h = w / 2
                lo, hi = value + sd * (c - h), value + sd * (c + h)
                if not hi > lo:
                    continue
                out.append(case(f"normal v={value:g} sd={sd:g} c={c:g} w={w:g}", "piezometric_shift", "normal", value, sd, lo, hi))
        for c in (-30.0, -12.0, -5.0, -2.0, 0.0, 2.0, 5.0, 12.0, 20.0, 30.0):
            out.append(case(f"normal v={value:g} sd={sd:g} [c={c:g}, inf)", "piezometric_shift", "normal", value, sd, value + sd * c, None))
            out.append(case(f"normal v={value:g} sd={sd:g} (-inf, c={c:g}]", "piezometric_shift", "normal", value, sd, None, value + sd * c))
    # the lens' windows: Su = 50 ± 10 truncated at 49.99999, 50.00001 (R-N-02) and at [49, 51] (R-N-01)
    for lo, hi in ((49.99999, 50.00001), (49.0, 51.0), (49.9, 50.1), (40.0, 60.0)):
        out.append(case(f"normal lens [{lo}, {hi}]", "piezometric_shift", "normal", 50.0, 10.0, lo, hi))
    return out


def lognormal_cases() -> list[dict]:
    out: list[dict] = []
    for value, cv in ((50.0, 0.4), (50.0, 1e-6), (50.0, 1e-3), (50.0, 0.02), (50.0, 3.0), (20.0, 0.1), (0.3, 1.0), (50.0, 10.0)):
        sd = value * cv
        mu, s = lognormal_params(value, sd)
        for c in (-30.0, -8.0, -3.0, 0.0, 0.5, 2.5, 5.0, 8.0, 12.0, 30.0):
            for w in REL_WIDTHS + [0.5, 1.0, 3.0, 4.0, 8.0]:
                h = w / 2
                lo, hi = math.exp(mu + s * (c - h)), math.exp(mu + s * (c + h))
                if not (hi > lo > 0) or hi == INF:
                    continue
                out.append(case(f"lognormal v={value:g} cv={cv:g} c={c:g} w={w:g}", "unit_weight", "lognormal", value, sd, lo, hi))
        for c in (-8.0, -3.0, 0.0, 2.0, 5.0, 12.0, 30.0):
            lo = math.exp(mu + s * c)
            if lo > 0 and lo < INF:
                out.append(case(f"lognormal v={value:g} cv={cv:g} [c={c:g}, inf)", "unit_weight", "lognormal", value, sd, lo, None))
            hi = math.exp(mu + s * c)
            if 0 < hi < INF:
                out.append(case(f"lognormal v={value:g} cv={cv:g} (0, c={c:g}]", "unit_weight", "lognormal", value, sd, None, hi))
    # the lens: Su = 50, sd = 20, window [49.99999, 50.00001]
    for lo, hi in ((49.99999, 50.00001), (49.0, 51.0), (40.0, 60.0)):
        out.append(case(f"lognormal lens [{lo}, {hi}]", "unit_weight", "lognormal", 50.0, 20.0, lo, hi))
    return out


def uniform_cases() -> list[dict]:
    out = []
    # the support is the narrow window; the last two are cut by the domain (kh: [0, 1), cohesion: [0, ∞))
    for lo, hi, value, param in (
        (49.99999, 50.00001, 50.0, "unit_weight"),
        (49.0, 51.0, 50.0, "unit_weight"),
        (0.0, 55.0, 50.0, "unit_weight"),
        (1e-9, 3e-9, 2e-9, "unit_weight"),
        (1000.0, 1000.0001, 1000.00005, "unit_weight"),
        (-3e-6, 1e-6, 0.5e-6, "cohesion"),
        (0.2, 1.0 + 1e-6, 0.5, "kh"),
    ):
        out.append(case(f"uniform [{lo}, {hi}] {param}", param, "uniform", value, None, lo, hi))
    return out


def triangular_cases() -> list[dict]:
    out = []
    # (support min, mode = value, support max, parameter): the lens' ones (R-N-02, R-N-06), modes on a limit, narrow supports
    # at every scale and the supports that the domain cuts (cohesion ≥ 0, kh < 1, unit_weight > 0)
    rows = [
        (49.99999, 50.0, 50.00001, "unit_weight"),
        (0.0, 50.0, 55.0, "unit_weight"),
        (2.0, 2.0, 12.0, "unit_weight"),
        (2.0, 12.0, 12.0, "unit_weight"),
        (2.0, 4.0, 20.0, "unit_weight"),
        (3.9999999, 4.0, 4.0000001, "unit_weight"),
        (40.0, 45.0, 50.0, "unit_weight"),
        (1e-9, 2e-9, 5e-9, "unit_weight"),
        (1000.0, 1000.00005, 1000.0001, "unit_weight"),
        (1000.0, 1000.0, 1000.0001, "unit_weight"),
        (1000.0, 1000.0001, 1000.0001, "unit_weight"),
        (-1e-6, 5e-7, 2e-6, "cohesion"),
        (-1e-6, 1e-6, 2e-6, "cohesion"),
        (-2.0, 3.0, 12.0, "cohesion"),
        (-1.0, -1e-8, 3e-8, "cohesion"),
        (0.0, 0.5, 1.0 + 1e-6, "kh"),
        (0.4, 0.99, 3.0, "kh"),
    ]
    for lo, mo, hi, param in rows:
        out.append(case(f"triangular ({lo}, {mo}, {hi}) {param}", param, "triangular", mo, None, lo, hi))
    return out


def lognormal_params_cases() -> list[dict]:
    """E19c.6: `(μ, s)` of the logarithm of a lognormal of mean 50 and `sd = 50·CV`, for CV from 1e-8 to 1e160 (and two other
    means), with `decimal` at 80 digits: `q = sd/mean`, `s² = ln(1 + q²)`, `μ = ln(mean) − s²/2`. No overflow is possible there."""
    import decimal

    decimal.getcontext().prec = 80
    D = decimal.Decimal
    out = []
    for value in (50.0, 1e-3, 1e6):
        for exp in (-8, -6, -3, -1, 0, 0.5, 1, 2, 4, 8, 12, 30, 80, 100, 150, 154, 155, 156, 160):
            cv = 10.0 ** exp
            sd = value * cv
            if not math.isfinite(sd):
                continue
            q = D(sd) / D(value)
            s2 = (1 + q * q).ln()
            mu = D(value).ln() - s2 / 2
            out.append({"value": hx(value), "sd": hx(sd), "mu": hx(float(mu)), "s": hx(float(s2.sqrt()))})
    return out


def build() -> dict:
    cases = normal_cases() + lognormal_cases() + uniform_cases() + triangular_cases()
    return {
        "doc": (
            "Independent reference of the effective moments of the truncated marginals (E19c.3): scipy quadrature centred "
            "on the window (normal, lognormal) and exact rationals (uniform, triangular). f64 as hexadecimal bits. "
            "`min`/`max` null: no limit on that side (for the triangular they are always present)."
        ),
        "mean_rel": MEAN_REL,
        "sd_rel": SD_REL,
        "cases": cases,
        "lognormal_params": lognormal_params_cases(),
    }


def render(obj: dict) -> str:
    return json.dumps(obj, indent=1, sort_keys=False) + "\n"


# ---------------------------------------------------------------------------------------------------------------------
# optional: closed formulas at 400 digits (mpmath)
# ---------------------------------------------------------------------------------------------------------------------
def mpmath_check(obj: dict) -> None:
    import mpmath as mp

    mp.mp.dps = 400

    def dec(h: str | None):
        return None if h is None else struct.unpack(">d", bytes.fromhex(h))[0]

    def mass(al, be):
        phi_c = lambda x: mp.mpf(1) if x == mp.inf else (mp.mpf(0) if x == -mp.inf else mp.ncdf(x))
        return phi_c(-al) - phi_c(-be) if al >= 0 else phi_c(be) - phi_c(al)

    def npdf(x):
        return mp.mpf(0) if x in (mp.inf, -mp.inf) else mp.npdf(x)

    worst_mean = worst_sd = 0.0
    where_m = where_s = ""
    for c in obj["cases"]:
        dist, value, sd, lo, hi = c["dist"], dec(c["value"]), dec(c["sd"]), dec(c["min"]), dec(c["max"])
        want_m, want_s = dec(c["mean"]), dec(c["sd_eff"])
        a = -mp.inf if lo is None else mp.mpf(lo)
        b = mp.inf if hi is None else mp.mpf(hi)
        if dist == "normal":
            m_, s_ = mp.mpf(value), mp.mpf(sd)
            al, be = (a - m_) / s_, (b - m_) / s_
            z = mass(al, be)
            pa, pb = npdf(al), npdf(be)
            m1 = (pa - pb) / z
            apa = al * pa if al != -mp.inf else 0
            bpb = be * pb if be != mp.inf else 0
            var = 1 + (apa - bpb) / z - m1 * m1
            ref_m, ref_s = m_ + s_ * m1, s_ * mp.sqrt(var)
        elif dist == "lognormal":
            m_, s_ = mp.mpf(value), mp.mpf(sd)
            s2 = mp.log(1 + (s_ / m_) ** 2)
            s, mu = mp.sqrt(s2), mp.log(m_) - s2 / 2
            al = (mp.log(a) - mu) / s if a > 0 else -mp.inf
            be = (mp.log(b) - mu) / s if b < mp.inf else mp.inf
            z = mass(al, be)

            def mk(k):
                return mp.exp(k * mu + k * k * s2 / 2) * mass(al - k * s, be - k * s) / z

            m1, m2 = mk(1), mk(2)
            ref_m, ref_s = m1, mp.sqrt(m2 - m1 * m1)
        else:
            continue  # uniform and triangular are exact rationals already
        # the mean is compared as the test does: relative to max(|mean|, sd_eff) (a window centred on 0 has mean ≈ 0)
        em = float(abs(mp.mpf(want_m) - ref_m) / max(abs(ref_m), ref_s))
        es = float(abs(mp.mpf(want_s) - ref_s) / ref_s)
        if em > worst_mean:
            worst_mean, where_m = em, c["name"]
        if es > worst_sd:
            worst_sd, where_s = es, c["name"]
    print(
        "mpmath check: worst error of the file against the closed formulas at 400 digits: "
        f"mean {worst_mean:.2e} ({where_m}), sd {worst_sd:.2e} ({where_s})"
    )


def main() -> int:
    args = sys.argv[1:]
    obj = build()
    text = render(obj)
    path = HERE / "moments_hp.json"
    if "--mpmath" in args:
        mpmath_check(json.loads(path.read_text(encoding="utf-8")))
        return 0
    if "--check" in args:
        if path.read_text(encoding="utf-8") != text:
            print("moments_hp.json differs from what the generator writes")
            return 1
        print("moments_hp.json: identical")
        return 0
    path.write_text(text, encoding="utf-8")
    print(f"moments_hp.json: {len(obj['cases'])} cases, {len(obj['lognormal_params'])} lognormal parameter pairs, {path.stat().st_size} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
