"""Test vectors of the sampling of M2 (`crates/ogs-core/src/prob/sample.rs`), generated with the executable specification
`docs/m2/contrato/c1/ref_prob.py` (E19a.1). The Rust tests (`tests/m2_sample.rs`) read the JSON files that this script
writes next to itself.

    cd <repo> && env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python crates/ogs-core/tests/data/m2/gen_vectors.py [section ...]

Sections: `ndtri` (`ndtri.json`, `phi`). No argument writes all of them. numpy only: `ref_prob.py` has no scipy; this script
uses scipy for a cross-check when it is installed (it does not change the vectors).

Encoding. Every `f64` is stored as its 64 bits in hexadecimal (16 characters, big endian), never as a decimal: `serde_json`
without the `float_roundtrip` feature can read a decimal one ulp away, and a bit-exact vector must stay bit-exact. A list
of `f64` is one string with the 16 characters of each value one after another. Integers (permutations) are plain JSON
numbers. Each file says in `exact` which of its vectors the reference computes with operations that are exact in `f64`
(compare bit by bit) and in `ulp` how many ulp of difference the Rust test tolerates in the others (transcendental
functions: `exp`, `ln` and the `libm` of numpy against that of Rust).
"""
from __future__ import annotations

import json
import math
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
    path.write_text(json.dumps(obj, indent=1, sort_keys=False) + "\n", encoding="utf-8")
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


SECTIONS = {"ndtri": section_ndtri}

if __name__ == "__main__":
    wanted = sys.argv[1:] or list(SECTIONS)
    for name in wanted:
        SECTIONS[name]()
