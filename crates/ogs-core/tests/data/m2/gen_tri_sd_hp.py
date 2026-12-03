"""Independent reference of the NOMINAL standard deviation of the triangular (E19e.1, R-F-01): `tri_sd_hp.json`, which
`tests/m2_moments.rs` reads.

    cd <repo> && env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python crates/ogs-core/tests/data/m2/gen_tri_sd_hp.py [--check]

The variance of the triangular `(min, moda, max)` is `(a² + b² − a·b)/18` with `a = min − moda`, `b = max − moda`. It is
computed here with exact rationals (`fractions.Fraction`, the input floats taken as exact) and the square root with
`decimal` at 80 digits, then rounded once to a double. The old engine formula, `(min² + max² + moda² − min·max − min·moda
− max·moda)/18`, cancels: on [49.9999999, 50.0000001] it gave 0. Every `f64` is its 64 bits in hexadecimal.
"""
from __future__ import annotations

import json
import struct
import sys
from decimal import Decimal, getcontext
from fractions import Fraction
from pathlib import Path

getcontext().prec = 80
HERE = Path(__file__).resolve().parent


def hx(x: float) -> str:
    return struct.pack(">d", x).hex()


def sd_hp(lo: float, mo: float, hi: float) -> float:
    a, b = Fraction(lo) - Fraction(mo), Fraction(hi) - Fraction(mo)
    var = (a * a + b * b - a * b) / 18
    d = Decimal(var.numerator) / Decimal(var.denominator)
    return float(d.sqrt())


def cases() -> list[dict]:
    out = []
    for mo in (50.0, 1.0e6, 0.3, 1.0e-3):
        for k in range(2, 10):  # relative width 1e-2 .. 1e-9
            w = mo * 10.0 ** -k
            for name, (fl, fr) in {"sym": (1.0, 1.0), "left": (1.0, 0.0), "right": (0.0, 1.0), "skew": (0.9, 0.2)}.items():
                lo, hi = mo - fl * w, mo + fr * w
                if lo == mo and hi == mo:
                    continue
                out.append({"name": f"moda={mo:g} w=1e-{k} {name}", "min": hx(lo), "moda": hx(mo), "max": hx(hi), "sd": hx(sd_hp(lo, mo, hi))})
    lo, mo, hi = 49.9999999, 50.0, 50.0000001  # the window of the lens (R-F-01)
    out.append({"name": "lens 49.9999999..50.0000001", "min": hx(lo), "moda": hx(mo), "max": hx(hi), "sd": hx(sd_hp(lo, mo, hi))})
    return out


def main() -> int:
    doc = {"doc": "Independent reference of the nominal sd of the triangular (E19e.1): exact rationals, f64 as hexadecimal bits.", "rel": 1e-9, "cases": cases()}
    text = json.dumps(doc, indent=1) + "\n"
    path = HERE / "tri_sd_hp.json"
    if "--check" in sys.argv:
        return 0 if path.read_text() == text else 1
    path.write_text(text)
    print(f"{len(doc['cases'])} cases written")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
