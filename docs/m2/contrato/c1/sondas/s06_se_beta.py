"""s06 · Error estándar de β por el método delta (criterio de F9.9): se compara SE(β̂) predicho desde UNA muestra con la dispersión real de β̂
entre muchas semillas, con una F cerrada (talud infinito) para poder repetir 400 veces. Sin el motor."""
import math

import numpy as np
from common import rp, synthetic_model, prob_of

# F = (c + γ·z·cos²θ·tan φ) / (γ·z·sin θ·cos θ), talud infinito seco, z = 5 m, θ = 25°. c, φ, γ lognormales; ρ(c, φ) = −0,5.
Z_, TH = 5.0, math.radians(25.0)


def F_of(X):
    c, phi, g = X[:, 0], X[:, 1], X[:, 2]
    return (c + g * Z_ * math.cos(TH) ** 2 * np.tan(np.radians(phi))) / (g * Z_ * math.sin(TH) * math.cos(TH))


mdl = synthetic_model()
mdl["materials"][0].update({"cohesion": 3.0, "friction_angle": 28.0, "unit_weight": 18.0})
spec = dict(
    variables=[
        {"id": "c", "target": {"material": "m", "param": "cohesion"}, "dist": "lognormal", "sd": 1.5},
        {"id": "phi", "target": {"material": "m", "param": "friction_angle"}, "dist": "lognormal", "sd": 3.0},
        {"id": "g", "target": {"material": "m", "param": "unit_weight"}, "dist": "lognormal", "sd": 0.9},
    ],
    correlations=[{"a": "c", "b": "phi", "rho": -0.5}],
    reliability={"method": "monte_carlo"},
)
vars_ = rp.validate_probabilistic(prob_of(mdl, **spec))
R = rp.correlation_matrix(vars_, spec["correlations"])
big = rp.draw_mc(vars_, R, 400_000, 999)
Fb = F_of(big.X)
mu, sd = rp.mean_sd(Fb)
print(f"F cerrada (talud infinito): población (N = 400000): μ = {mu:.5f}  σ = {sd:.5f}  β_N = {(mu - 1) / sd:.4f}  β_LN = {rp.beta_lognormal(mu, sd):.4f}")
print(f"   PoF = P(F < 1) = {(Fb < 1).mean():.5f}; asimetría {np.mean(((Fb - mu) / sd) ** 3):+.3f}, curtosis {np.mean(((Fb - mu) / sd) ** 4):.3f}")
print()
print(f"{'N':>6} {'semillas':>8} | {'sd emp. β_N':>12} {'SE delta (media)':>17} {'cociente':>9} | {'sd emp. β_LN':>13} {'SE delta (media)':>17} {'cociente':>9} | {'sd emp. PoF':>11} {'√(p(1−p)/N)':>12}")
for N in (200, 1000, 5000):
    bn, bl, sn, sl, pf = [], [], [], [], []
    S = 400
    for seed in range(S):
        d = rp.draw_mc(vars_, R, N, seed)
        F = F_of(d.X)
        m_, s_ = rp.mean_sd(F)
        bn.append((m_ - 1) / s_)
        bl.append(rp.beta_lognormal(m_, s_))
        sn.append(rp.se_beta_normal(F))
        sl.append(rp.se_beta_lognormal(F))
        pf.append((F < 1).mean())
    print(f"{N:>6} {S:>8} | {np.std(bn, ddof=1):12.4f} {np.mean(sn):17.4f} {np.mean(sn) / np.std(bn, ddof=1):9.3f} | {np.std(bl, ddof=1):13.4f} {np.mean(sl):17.4f} "
          f"{np.mean(sl) / np.std(bl, ddof=1):9.3f} | {np.std(pf, ddof=1):11.5f} {rp.se_pof(np.mean(pf), N):12.5f}")
print()
print("Con la normalidad exacta de F el SE de β_N es √((1 + β²/2)/N); la versión con γ y κ muestrales lo generaliza.")
print("Verificación del gradiente analítico de β_LN contra diferencias finitas (μ, σ de la población):")
h = 1e-6
gm = (rp.beta_lognormal(mu + h, sd) - rp.beta_lognormal(mu - h, sd)) / (2 * h)
gs = (rp.beta_lognormal(mu, sd + h) - rp.beta_lognormal(mu, sd - h)) / (2 * h)
v = sd / mu
s2 = math.log1p(v * v)
dbs = -0.5 * math.log(mu) * s2 ** -1.5 - 0.25 * s2 ** -0.5
ana_m = 1.0 / (mu * math.sqrt(s2)) + dbs * (-2.0 * v * v / (mu * (1 + v * v)))
ana_s = dbs * (2.0 * v / (mu * (1 + v * v)))
print(f"   ∂β/∂μ: analítico {ana_m:.8f}, diferencias finitas {gm:.8f};  ∂β/∂σ: analítico {ana_s:.8f}, diferencias finitas {gs:.8f}")
print()
print("LHS: el SE delta supone muestras independientes y sobrestima (X48 §1.1, XSLOPE); con N = 1000 y 200 semillas:")
bn, sn = [], []
for seed in range(200):
    d = rp.draw_lhs(vars_, R, 1000, seed)
    F = F_of(d.X)
    m_, s_ = rp.mean_sd(F)
    bn.append((m_ - 1) / s_)
    sn.append(rp.se_beta_normal(F))
print(f"   sd emp. β_N (LHS) {np.std(bn, ddof=1):.4f}; SE delta medio {np.mean(sn):.4f}; cociente SE/emp. {np.mean(sn) / np.std(bn, ddof=1):.2f} (> 1: conservador)")
