"""s01 · Generador de contador (F9.3): vectores de SplitMix64, los 5 primeros u y z con seed = 0, equivalencia escalar/vectorial,
límites de la conversión a (0, 1) y calidad estadística de la mezcla (uniformidad y correlaciones entre coordenadas)."""
import math

import numpy as np
from common import rp
from scipy import stats  # solo para el contraste; el núcleo (ref_prob.py) no usa scipy

print("== 1. SplitMix64 (la réplica de global.rs:12-26) ==")
g = rp.SplitMix64(0)
out = [g.next() for _ in range(3)]
print("seed 0, tres primeras salidas:", [f"{x:016x}" for x in out])
# Vigna (2015), splitmix64.c, semilla 0: e220a8397b1dcdaf 6e789e6aa1b965f4 06c45d188009454f
ref = [0xE220A8397B1DCDAF, 0x6E789E6AA1B965F4, 0x06C45D188009454F]
print("coincide con el vector publicado de splitmix64.c (Vigna):", out == ref)

print()
print("== 1b. La mezcla de contador = k-ésima salida del SplitMix64 de (seed, j, flujo) ==")
for seed, j, st in ((0, 0, 0), (0, 1, 0), (12345, 7, 2)):
    s0 = rp.stream_state(seed, j, st)
    g = rp.SplitMix64(s0)
    seq = [g.next() for _ in range(5)]
    cnt = [rp.counter_u64(seed, k, j, st) for k in range(5)]
    print(f"   seed={seed} j={j} flujo={st}: s0=0x{s0:016x}; 5 salidas secuenciales == contador k=0..4: {seq == cnt}")

print()
print("== 2. Mezcla de contador: los 5 primeros u y z, seed = 0, flujo NORMAL (0) ==")
print("   u(seed, k, j) = to_unit(counter_u64(seed, k, j, flujo)); z = Φ⁻¹(u)  [AS241]")
for j in (0, 1):
    print(f" variable j = {j}")
    for k in range(5):
        x = rp.counter_u64(0, k, j, rp.STREAM_NORMAL)
        u = rp.to_unit(x)
        z = rp.ndtri_s(u)
        print(f"   k={k}  u64=0x{x:016x}  u={u!r}  z={z!r}")

print()
print("== 3. Escalar y vectorial coinciden bit a bit ==")
rng = np.random.default_rng(7)
bad = 0
for _ in range(2000):
    seed = int(rng.integers(0, 2**63)) * 2 + int(rng.integers(0, 2))
    k, j, st = int(rng.integers(0, 2**62)), int(rng.integers(0, 2**32)), int(rng.integers(0, 256))
    a = rp.counter_u64(seed, k, j, st)
    b = int(rp.counter_u64_np(seed, np.array([k], dtype=np.uint64), j, st)[0])
    bad += a != b
print("discrepancias en 2000 cuádruplas aleatorias:", bad)

print()
print("== 4. Conversión a (0, 1): nunca 0 ni 1, simétrica y exacta ==")
for x in (0, 1, 2**11 - 1, 2**11, 2**63, 2**64 - 1):
    u = rp.to_unit(x)
    print(f"   x=0x{x:016x} -> u={u!r}  (0<u<1: {0.0 < u < 1.0})")
print("   u mínimo = 2^-53 =", rp.U_MIN, "; u máximo = 1 - 2^-53 =", rp.U_MAX, "; 1 - u_max == u_min:", 1.0 - rp.U_MAX == rp.U_MIN)
print("   el numerador (x >> 11) | 1 es impar y < 2^53: u·2^53 es entero exacto en f64")
print("   (el cálculo ingenuo ((x >> 11) + 0.5)/2^53 da 1.0 para x = 2^64 - 1:", float((2**53 - 1) + 0.5) / 2**53, ")")

print()
print("== 5. Calidad: 10^6 puntos del flujo 0, variable 0 ==")
N = 10**6
ks = np.arange(N, dtype=np.uint64)
u0 = rp.u_np(0, ks, 0, 0)
print("   rango:", u0.min(), u0.max(), "; duplicados:", N - len(np.unique(u0)))
h, _ = np.histogram(u0, bins=100, range=(0, 1))
chi2 = ((h - N / 100) ** 2 / (N / 100)).sum()
print(f"   chi² (100 clases, 99 g.l.) = {chi2:.1f}  p = {1 - stats.chi2.cdf(chi2, 99):.3f}")
ks_stat = stats.kstest(u0, "uniform")
print(f"   Kolmogorov-Smirnov: D = {ks_stat.statistic:.2e}  p = {ks_stat.pvalue:.3f}")
z0 = rp.ndtri(u0)
print(f"   z: media {z0.mean():+.5f} (SE 0.001)  sd {z0.std(ddof=1):.5f}  asimetría {stats.skew(z0):+.4f}  curtosis exc. {stats.kurtosis(z0):+.4f}")
print("   correlaciones de Pearson entre coordenadas vecinas (1/sqrt(N) =", f"{1/math.sqrt(N):.4f}):")


def r(a, b):
    return np.corrcoef(a, b)[0, 1]


print(f"     k contra k+1 (misma variable):        {r(u0[:-1], u0[1:]):+.5f}")
print(f"     k contra k+2:                          {r(u0[:-2], u0[2:]):+.5f}")
print(f"     j=0 contra j=1 (mismo k):              {r(u0, rp.u_np(0, ks, 1, 0)):+.5f}")
print(f"     j=0 contra j=255 (mismo k):            {r(u0, rp.u_np(0, ks, 255, 0)):+.5f}")
zs = [r(rp.u_np(0, ks, a, 0), rp.u_np(0, ks, b, 0)) * math.sqrt(N) for a in range(12) for b in range(a + 1, 12)]
print(f"     66 pares j<12 (mismo k): sd de r·sqrt(N) = {np.std(zs):.3f} (esperado 1), máx |r·sqrt(N)| = {np.abs(zs).max():.2f}")
print(f"     seed 0 contra seed 1 (mismo k, j):     {r(u0, rp.u_np(1, ks, 0, 0)):+.5f}")
print(f"     flujo 0 contra flujo 1 (mismo k, j):   {r(u0, rp.u_np(0, ks, 0, 1)):+.5f}")
print(f"     flujo 0 contra flujo 2 (mismo k, j):   {r(u0, rp.u_np(0, ks, 0, 2)):+.5f}")
print(f"     k contra j=1 en k+1 (diagonal):        {r(u0[:-1], rp.u_np(0, ks, 1, 0)[1:]):+.5f}")
# Pares vecinos en el cuadrado unitario: ninguna rejilla visible -> chi² 10x10 de (u_k, u_k+1)
h2, _, _ = np.histogram2d(u0[:-1], u0[1:], bins=10, range=[[0, 1], [0, 1]])
exp = (N - 1) / 100
chi2b = ((h2 - exp) ** 2 / exp).sum()
print(f"   chi² del cuadrado (u_k, u_k+1) 10x10 (99 g.l.) = {chi2b:.1f}  p = {1 - stats.chi2.cdf(chi2b, 99):.3f}")
# Prefijo idéntico con N distinto (F9.3): la fila k no depende de N
a = rp.u_np(5, np.arange(100, dtype=np.uint64), 3, 0)
b = rp.u_np(5, np.arange(1000, dtype=np.uint64), 3, 0)[:100]
print("   u(seed=5, k<100, j=3) con N=100 y con N=1000 idénticos:", bool((a == b).all()))
