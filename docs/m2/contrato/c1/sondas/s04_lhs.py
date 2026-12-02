"""s04 · LHS: un punto por estrato y por variable (también con Iman-Conover), marginales y reordenamiento por rango."""
import numpy as np
from common import rp, synthetic_model, prob_of
from scipy import stats

spec = dict(
    variables=[
        {"id": "c", "target": {"material": "m", "param": "cohesion"}, "dist": "lognormal", "sd": 6.0},
        {"id": "phi", "target": {"material": "m", "param": "friction_angle"}, "dist": "normal", "sd": 3.0},
        {"id": "g", "target": {"material": "m", "param": "unit_weight"}, "dist": "uniform", "min": 16.0, "max": 20.0},
        {"id": "kh", "target": {"seismic": "kh"}, "dist": "triangular", "min": 0.0, "max": 0.15},
    ],
    correlations=[{"a": "c", "b": "phi", "rho": -0.5}, {"a": "g", "b": "kh", "rho": 0.4}],
    reliability={"method": "latin_hypercube", "samples": 1000},
)
model = prob_of(synthetic_model(), **spec)
vars_ = rp.validate_probabilistic(model)
R = rp.correlation_matrix(vars_, spec["correlations"])
print("== Un punto por estrato (LHS con y sin Iman-Conover) ==")
for N in (10, 100, 1000, 10000):
    for tag, RR in (("con correlación", R), ("sin correlación", np.eye(4))):
        d = rp.draw_lhs(vars_, RR, N, 3)
        ok = all(sorted(np.floor(d.U[:, j] * N).astype(int)) == list(range(N)) for j in range(4))
        print(f"   N={N:5d} {tag}: cada estrato tiene exactamente un punto en las 4 variables: {ok}")

print()
print("== Fisher-Yates: permutación válida y sin dependencia del orden ==")
p = rp.fisher_yates(1000, 0, 0)
print("   es permutación de 0..999:", sorted(p.tolist()) == list(range(1000)))
cnt = np.zeros((6, 6), int)
for s in range(30000):
    q = rp.fisher_yates(6, s, 0)
    cnt[q[0], 0] += 0
    cnt[q[0], q[1]] += 1
exp = 30000 / 30
mask = ~np.eye(6, dtype=bool)
chi = (((cnt - exp) ** 2) / exp)[mask].sum()
print(f"   (q0, q1) en 30000 semillas, N=6: chi² = {chi:.1f} con 29 g.l. (p = {1 - stats.chi2.cdf(chi, 29):.3f})")
pos = np.zeros((6, 6), int)
for s in range(30000):
    q = rp.fisher_yates(6, s, 1)
    for i, v in enumerate(q):
        pos[v, i] += 1
chi2 = ((pos - 5000.0) ** 2 / 5000.0).sum()
print(f"   posición de cada elemento (N=6, 30000 semillas): chi² = {chi2:.1f} con 25 g.l. (p = {1 - stats.chi2.cdf(chi2, 25):.3f})")

print()
print("== Marginales de LHS (Kolmogorov-Smirnov contra la distribución teórica, N=10000) ==")
d = rp.draw_lhs(vars_, R, 10000, 5)
for j, v in enumerate(vars_):
    print(f"   {v.id:<4} ({v.dist:<10}) KS(u contra U(0,1)): D = {stats.kstest(d.U[:, j], 'uniform').statistic:.2e}; "
          f"media {d.X[:, j].mean():.5f}, desv. {d.X[:, j].std(ddof=1):.5f}")
print("   (con LHS el KS es mucho menor que 1/sqrt(N) = %.1e: la malla de estratos es casi exacta)" % (1 / np.sqrt(10000)))
print()
print("== Efecto de la correlación en la LHS: la matriz de rangos de Iman-Conover (Spearman) ==")
d = rp.draw_lhs(vars_, R, 5000, 2)
rho_s = stats.spearmanr(d.X).statistic
print("   Spearman de los valores:\n", np.array2string(rho_s, precision=3))
print("   Pearson de los puntajes:\n", np.array2string(np.corrcoef(d.Z, rowvar=False), precision=3))
print()
print("== LHS depende de N (los estratos) y MC no: la fila k de MC es la misma con N distinto; la de LHS, no ==")
a = rp.draw_mc(vars_, R, 100, 7).X
b = rp.draw_mc(vars_, R, 1000, 7).X[:100]
print("   MC fila k<100 con N=100 y N=1000 idénticas (bit a bit):", bool((a == b).all()))
a = rp.draw_lhs(vars_, np.eye(4), 100, 7).X
b = rp.draw_lhs(vars_, np.eye(4), 1000, 7).X[:100]
print("   LHS fila k<100 con N=100 y N=1000 idénticas:", bool((a == b).all()), "(esperado: no; los estratos cambian con N)")
