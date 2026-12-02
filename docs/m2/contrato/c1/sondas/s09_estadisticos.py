"""s09 · Estadísticos, PoF, Wilson, regla de tres, β y la salida con store_samples, contra implementaciones independientes (numpy/scipy)."""
import json
import math

import numpy as np
from common import rp
from scipy import stats

rng = np.random.default_rng(5)
print("== Percentiles tipo 7 (Hyndman y Fan 1996) contra numpy.percentile(method='linear') ==")
bad = 0
for n in (2, 3, 10, 101, 2000, 100000):
    x = np.sort(rng.normal(size=n))
    for p in (0.05, 0.5, 0.95):
        bad += abs(rp.percentile7(x, p) - np.percentile(x, 100 * p)) > 1e-12
print("   discrepancias > 1e-12 en 18 casos:", int(bad))
print()
print("== Media, σ (n − 1) y suma secuencial ==")
x = rng.normal(1.3, 0.2, 100000)
mu, sd = rp.mean_sd(x)
print(f"   μ {mu!r} vs numpy {x.mean()!r}; σ {sd!r} vs numpy(ddof=1) {x.std(ddof=1)!r}; |dif| {abs(sd - x.std(ddof=1)):.1e}")
print()
print("== Histograma de 30 clases entre mínimo y máximo ==")
lo, hi, cnt = rp.histogram30(x)
ref, edges = np.histogram(x, bins=30, range=(x.min(), x.max()))
print(f"   suma {sum(cnt)} = n; igual a numpy.histogram: {cnt == ref.tolist()}; diferencias de clase: {int(np.abs(np.array(cnt) - ref).sum())}")
print("   caso degenerado (todos iguales):", rp.histogram30(np.full(10, 1.25)))
print()
print("== Intervalo de Wilson al 95 % contra scipy.stats.binomtest(...).proportion_ci(method='wilson') ==")
mx = 0.0
for n in (50, 2000, 10000):
    for k in (0, 1, 3, 25, n // 2, n - 1, n):
        a = rp.wilson(k, n)
        b = stats.binomtest(k, n).proportion_ci(confidence_level=0.95, method="wilson")
        mx = max(mx, abs(a[0] - b.low), abs(a[1] - b.high))
print(f"   diferencia máxima en 21 casos: {mx:.2e}")
print("   z usado:", rp.Z95, "= Φ⁻¹(0,975) =", rp.ndtri_s(0.975))
print()
print("== Regla de tres: conteo 0 y límite superior 3/n ==")
for n in (100, 1000, 10000):
    p_up = 3.0 / n
    print(f"   n = {n:5d}: cota 3/n = {p_up:.5f}; Wilson superior con k=0 = {rp.wilson(0, n)[1]:.5f} (≈ z²/(n + z²) = {rp.Z95 ** 2 / (n + rp.Z95 ** 2):.5f}); "
          f"P(0 fallas | p = 3/n) = {(1 - p_up) ** n:.4f} (≈ e^-3 = {math.exp(-3):.4f})")
print()
print("== β: fórmulas exactas cuando F es lognormal ==")
mu_l, s_l = 0.31, 0.12
mean = math.exp(mu_l + s_l ** 2 / 2)
sdv = mean * math.sqrt(math.expm1(s_l ** 2))
print(f"   F ~ LN(μ_ln = {mu_l}, σ_ln = {s_l}): β_LN = {rp.beta_lognormal(mean, sdv)!r} debe ser μ_ln/σ_ln = {mu_l / s_l!r}")
print(f"   Φ(−β_LN) = {rp.ndtr_s(-rp.beta_lognormal(mean, sdv))!r}; P(F < 1) exacta = {stats.lognorm(s=s_l, scale=math.exp(mu_l)).cdf(1.0)!r}")
print("   μ ≤ 0 → β_LN nulo:", rp.beta_lognormal(-0.5, 0.2), "; σ = 0 → β nulo (cociente no finito, ver PROPUESTA §9):", rp.beta_normal(1.2, 0.0))
print()
print("== reliability_stats con fallidas y con store_samples (forma de la salida) ==")
F = np.array([1.2, 1.5, np.nan, 0.9, 1.1, np.nan, 1.4, 1.3, 1.25, 1.6, 1.05, 1.45])
why = [None, None, "not_converged: no_convergence", None, None, "invalid: m_alpha", None, None, None, None, None, None]
X = np.arange(12 * 2, dtype=float).reshape(12, 2)
class V:  # solo para ids
    def __init__(self, i): self.id = i
out = rp.reliability_stats(F, why, X, [V("c"), V("phi")], True)
print(json.dumps({k: v for k, v in out.items() if k != "samples"}, indent=1, ensure_ascii=False))
print("   samples.fos:", out["samples"]["fos"][:4], "...; samples.failure:", out["samples"]["failure"][:4], "...")
print()
print("== Menos de 2 válidas → NotConverged(\"prob_no_valid_samples\") sin estadísticos ==")
out = rp.reliability_stats(np.array([1.2, np.nan, np.nan]), [None, "invalid: x", "invalid: x"], np.zeros((3, 1)), [V("c")], False)
print("  ", {k: v for k, v in out.items()})

print()
print("== FS constante (todas las válidas idénticas): σ = 0 exacto, β nulo y la nota prob_constant_fos (decisión 12 de PROPUESTA §9) ==")
out = rp.reliability_stats(np.full(50, 1.3), [None] * 50, np.zeros((50, 1)), [V("c")], False)
print("  ", {k: out[k] for k in ("warnings", "beta", "pof")}, "; sd:", out["fos"]["sd"])
