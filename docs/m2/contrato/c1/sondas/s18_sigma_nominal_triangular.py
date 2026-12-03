"""s18 · σ nominal estable de la triangular (E19e.1, R-F-01): `ref_prob.Variable.sd` contra la referencia independiente
`crates/ogs-core/tests/data/m2/tri_sd_hp.json` (racionales exactos y raíz con `decimal` a 80 dígitos; la genera `gen_tri_sd_hp.py`)
en ventanas de ancho relativo 1e-2 a 1e-9 y en el soporte de la lente [49,9999999; 50,0000001] (que la fórmula con cuadrados grandes
daba 0). Criterio de E19e.1: error relativo ≤ 1e-9. Se imprime también lo que daba la fórmula de antes (copiada tal cual)."""
import json
import math
import os
import struct

from common import REPO, rp

PATH = os.path.join(REPO, "crates", "ogs-core", "tests", "data", "m2", "tri_sd_hp.json")
REL = 1e-9


def f64(h):
    return struct.unpack(">d", bytes.fromhex(h))[0]


def old_sd(lo, mo, hi):
    return math.sqrt(max((lo * lo + hi * hi + mo * mo - lo * hi - lo * mo - hi * mo) / 18.0, 0.0))


cases = json.load(open(PATH))["cases"]
worst, worst_old, bad = 0.0, 0.0, []
for c in cases:
    lo, mo, hi, want = f64(c["min"]), f64(c["moda"]), f64(c["max"]), f64(c["sd"])
    v = rp.Variable(id="v", index=0, target={"material": "m", "param": "undrained_strength"}, param="undrained_strength",
                    dist="triangular", value=mo, sd_in=None, min_in=lo, max_in=hi, source=None)
    v.prepare()
    err = abs(v.sd / want - 1.0)
    worst, worst_old = max(worst, err), max(worst_old, abs(old_sd(lo, mo, hi) / want - 1.0))
    if not err <= REL:
        bad.append(c["name"])
lens = next(c for c in cases if c["name"].startswith("lens"))
lo, mo, hi, want = f64(lens["min"]), f64(lens["moda"]), f64(lens["max"]), f64(lens["sd"])
print(f"{len(cases)} ventanas (ancho relativo 1e-2 a 1e-9): peor error relativo de σ nominal {worst:.2e} (límite {REL:g}); {len(bad)} fuera")
print(f"fórmula de antes: peor error {worst_old:.2e}")
print(f"lente [{lo!r}; {hi!r}] moda {mo!r}: σ exacta {want:.9e}, antes {old_sd(lo, mo, hi):.9e}")
assert not bad, bad
