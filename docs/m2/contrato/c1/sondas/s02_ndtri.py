"""s02 · Φ⁻¹ (AS241, Wichura 1988) y Φ (por erfc): error máximo contra scipy en 10^6 puntos."""
import math

import numpy as np
from common import rp
from scipy.special import ndtr, ndtri

rng = np.random.default_rng(2026)
n1, n2, n3 = 400_000, 300_000, 300_000
u = np.concatenate([
    (np.arange(1, n1 + 1) - 0.5) / n1,  # malla uniforme del centro
    10.0 ** rng.uniform(-300.0, math.log10(0.5), n2),  # cola inferior hasta 1e-300
    1.0 - 10.0 ** rng.uniform(-16.0, math.log10(0.5), n3),  # cola superior hasta 1 - 1e-16
])
u = u[(u > 0.0) & (u < 1.0)]
print(f"== AS241 (rp.ndtri) contra scipy.special.ndtri en {len(u)} puntos ==")
print(f"   {n1} de malla uniforme, {n2} en la cola inferior (1e-300 a 0,5), {len(u) - n1 - n2} en la cola superior")
a, b = rp.ndtri(u), ndtri(u)
rel = np.abs(a - b) / np.abs(b)
mask = np.abs(b) > 1e-8
print(f"   error relativo máximo (|z| > 1e-8): {rel[mask].max():.3e}  en u = {u[mask][rel[mask].argmax()]!r}")
print(f"   error absoluto máximo: {np.abs(a - b).max():.3e}  en u = {u[np.abs(a - b).argmax()]!r}  (|z| = {abs(b[np.abs(a - b).argmax()]):.2f})")
for lo, hi, name in ((0.0, 1e-100, "u < 1e-100"), (1e-100, 1e-10, "1e-100 <= u < 1e-10"), (1e-10, 0.075, "1e-10 <= u < 0.075"),
                     (0.075, 0.925, "central 0,075 a 0,925"), (0.925, 1.0, "u >= 0,925")):
    m = (u >= lo) & (u < hi) & mask
    if m.any():
        print(f"   {name:<24} n={int(m.sum()):7d}  rel máx {rel[m].max():.2e}  abs máx {np.abs(a - b)[m].max():.2e}")
pd = np.arange(1, 2**20, 7, dtype=np.float64) / 2**20  # p diádico: 1 − p es exacto en f64
print("   simetría Φ⁻¹(1 − p) = −Φ⁻¹(p) con p diádico (exacto):", f"{np.abs(rp.ndtri(1.0 - pd) + rp.ndtri(pd)).max():.2e}")
print("   extremos: Φ⁻¹(2^-53) =", rp.ndtri_s(rp.U_MIN), "; Φ⁻¹(1 - 2^-53) =", rp.ndtri_s(rp.U_MAX))
print("   Φ⁻¹(0) =", rp.ndtri_s(0.0), "; Φ⁻¹(1) =", rp.ndtri_s(1.0), "(el motor nunca los pide: u está en (0, 1))")

print()
print("== erfc propio (portación de fdlibm s_erf.c, rp.erfc_msun) y Φ = ½·erfc(−x/√2) ==")
import math
import struct
xe = np.concatenate([np.linspace(-26.5, 26.5, 400_000), rng.normal(size=300_000) * 3.0, [0.0, 1e-20, -1e-20, 0.84375, 1.25, 1 / 0.35, 6.0, -6.0]])
ae = np.array([rp.erfc_msun(float(v)) for v in xe])
be = np.array([math.erfc(float(v)) for v in xe])
norm = be > 2.3e-308
ulp = np.abs(ae - be)[norm] / np.spacing(be[norm])
print(f"   erfc_msun contra math.erfc (libm) en {len(xe)} puntos de [-26,5, 26,5]: error máximo {ulp.max():.1f} ulp ({(np.abs(ae - be)[norm] / be[norm]).max():.2e} relativo; {int(norm.sum())} resultados normales)")
print("   (más allá de x ≈ 26,6 el resultado es subnormal y puede diferir en 1 unidad de 4,9e-324: sin consecuencia, Φ(−37,6) ya es 1e-309)")
print("   casos especiales: erfc(+inf) =", rp.erfc_msun(math.inf), "; erfc(-inf) =", rp.erfc_msun(-math.inf), "; erfc(0) =", rp.erfc_msun(0.0),
      "; erfc(28) =", rp.erfc_msun(28.0), "; erfc(-28) =", rp.erfc_msun(-28.0))
x = np.concatenate([np.linspace(-38.0, 8.0, 600_000), rng.normal(size=400_000) * 3.0])
pa, pb = rp.ndtr(x), ndtr(x)
r2 = np.abs(pa - pb) / np.where(pb > 0, pb, 1.0)
print(f"   Φ propio contra scipy.special.ndtr en {len(x)} puntos de [-38, 8]: error relativo máximo {r2[pb > 2.3e-308].max():.3e}"
      f" (x = {x[pb > 2.3e-308][r2[pb > 2.3e-308].argmax()]:.3f})")
print("   ida y vuelta Φ(Φ⁻¹(u)) contra u (malla central, error relativo máximo):",
      f"{(np.abs(rp.ndtr(rp.ndtri(u[:n1])) - u[:n1]) / u[:n1]).max():.2e}")
xx = np.linspace(-8, 8, 100001)
rt = np.abs(rp.ndtri(rp.ndtr(xx)) - xx)
print("   ida y vuelta Φ⁻¹(Φ(x)) contra x (error absoluto máximo):")
for lo, hi in ((-8, 0), (0, 4), (4, 6), (6, 8)):
    m = (xx >= lo) & (xx <= hi)
    print(f"      x en [{lo}, {hi}]: {rt[m].max():.2e}" + ("   (Φ(x) se acerca a 1 y pierde bits: es inherente a f64; el generador solo llega a |z| = 8,21)" if lo == 6 else ""))
try:
    import mpmath as mp
    mp.mp.dps = 40
    x0 = -37.675
    exact = mp.ncdf(mp.mpf(x0))
    print("   (mpmath disponible) en x = -37,675: relativo de erfc/libm:", float(abs(mp.mpf(float(rp.ndtr(np.array([x0]))[0])) - exact) / exact),
          "; relativo de scipy.ndtr:", float(abs(mp.mpf(float(ndtr(x0))) - exact) / exact))
except ImportError:
    print("   (mpmath no está instalado: no se contrasta la cola extrema contra precisión arbitraria)")
