"""s03 · Correlación lograda (F9.4, aceptación ±0,02 con N >= 1000): Monte Carlo (z = L·ε) y LHS con Iman-Conover (van der Waerden).
Se mide la correlación de Pearson de los **puntajes normales** de cada variable (z para MC, Φ⁻¹(u) para LHS)."""
import itertools

import numpy as np
from common import rp, synthetic_model, prob_of

# 4 variables normales (c, φ, γ, ru del mismo material) con tres pares correlacionados y los demás en cero.
PAIRS = [("c", "phi", -0.5), ("phi", "g", 0.3), ("g", "ru", 0.8)]
spec = dict(
    variables=[
        {"id": "c", "target": {"material": "m", "param": "cohesion"}, "dist": "normal", "sd": 4.0},
        {"id": "phi", "target": {"material": "m", "param": "friction_angle"}, "dist": "normal", "sd": 3.0},
        {"id": "g", "target": {"material": "m", "param": "unit_weight"}, "dist": "normal", "sd": 0.9},
        {"id": "ru", "target": {"material": "m", "param": "ru"}, "dist": "normal", "sd": 0.04, "min": 0.0, "max": 0.2},
    ],
    correlations=[{"a": a, "b": b, "rho": r} for a, b, r in PAIRS],
    reliability={"method": "monte_carlo", "samples": 1000},
)
model = prob_of(synthetic_model(), **spec)
vars_ = rp.validate_probabilistic(model)
R = rp.correlation_matrix(vars_, spec["correlations"])
n = len(vars_)
print("matriz pedida R:")
print(np.array2string(R, precision=2))
print("pares (i, j) con ρ pedido:", {(a, b): r for a, b, r in PAIRS})
print()
print(f"{'método':<6} {'N':>6} {'semillas':>8} | desv. máx. |ρ lograda − ρ pedida| sobre los 6 pares de las 4 variables")
print(f"{'':<6} {'':>6} {'':>8} | {'media':>8} {'peor':>8} | {'≤ 0,02':>7} | ρ lograda de los 3 pares pedidos (media sobre semillas)")
worst_all = 0.0
for method in ("MC", "LHS"):
    for N in (1000, 10000):
        seeds = range(20 if N == 1000 else 8)
        devs, got, zmax = [], [], []
        for s in seeds:
            d = (rp.draw_mc if method == "MC" else rp.draw_lhs)(vars_, R, N, s)
            C = np.corrcoef(d.Z, rowvar=False)
            off = [abs(C[i, j] - R[i, j]) for i, j in itertools.combinations(range(n), 2)]
            devs.append(max(off))
            # desviación en unidades del error estándar de un coeficiente muestral: (1 − ρ²)/sqrt(N)
            zmax.append(max(abs(C[i, j] - R[i, j]) / ((1 - R[i, j] ** 2) / np.sqrt(N)) for i, j in itertools.combinations(range(n), 2)))
            got.append([C[0, 1], C[1, 2], C[2, 3]])
        devs = np.array(devs)
        worst_all = max(worst_all, devs.max())
        g = np.mean(got, axis=0)
        print(f"{method:<6} {N:>6} {len(devs):>8} | {devs.mean():8.4f} {devs.max():8.4f} | {str(bool((devs <= 0.02).all())):>7} | "
              f"{g[0]:+.4f} {g[1]:+.4f} {g[2]:+.4f}   máx |dev|/SE = {max(zmax):.2f}  (SE = (1 − ρ²)/√N)")
print(f"peor desviación en todo el barrido: {worst_all:.4f}")
print("Lectura: LHS con Iman-Conover cumple ±0,02 con mucho margen (peor 0,004). Monte Carlo NO puede cumplirlo con N = 1000: el error")
print("estándar de un coeficiente muestral ya es (1 − ρ²)/√N ≈ 0,024 a 0,032 (el MC logra la matriz «en esperanza»). Fracción de las")
fr = []
for s_ in range(200):
    d = rp.draw_mc(vars_, R, 1000, 100 + s_)
    C = np.corrcoef(d.Z, rowvar=False)
    fr += [abs(C[i, j] - R[i, j]) <= 0.02 for i, j in itertools.combinations(range(n), 2)]
print(f"parejas (semilla, par) de MC con N = 1000 que quedan a ±0,02: {np.mean(fr):.2f} (200 semillas x 6 pares)")
print()
print("Control: LHS sin Iman-Conover (columnas independientes) no logra la correlación (la trampa de X48 §6.3c):")
noc = prob_of(synthetic_model(), **{**spec, "correlations": []})
v2 = rp.validate_probabilistic(noc)
d = rp.draw_lhs(v2, np.eye(n), 1000, 0)
print(f"   ρ(c, φ) de LHS sin correlación (pedida {PAIRS[0][2]}): {np.corrcoef(d.Z, rowvar=False)[0, 1]:+.4f}")
print()
print("Correlación de los valores (no de los puntajes) en variables lognormales: se mide, no se exige")
spec_ln = dict(spec)
spec_ln["variables"] = [dict(v, dist="lognormal") for v in spec["variables"][:3]] + [spec["variables"][3]]
spec_ln["variables"][0]["sd"] = 8.0  # COV 0,4 sobre la media 20
m_ln = prob_of(synthetic_model(), **spec_ln)
v3 = rp.validate_probabilistic(m_ln)
R3 = rp.correlation_matrix(v3, spec["correlations"])
for method in ("MC", "LHS"):
    d = (rp.draw_mc if method == "MC" else rp.draw_lhs)(v3, R3, 10000, 1)
    print(f"   {method}: ρ puntajes (c, φ) = {np.corrcoef(d.Z, rowvar=False)[0, 1]:+.4f}; ρ valores (c, φ) = {np.corrcoef(d.X, rowvar=False)[0, 1]:+.4f}"
          f"; ρ puntajes (γ, ru) = {np.corrcoef(d.Z, rowvar=False)[2, 3]:+.4f}")
