"""s05 · Truncamiento exacto por la CDF (F9.2): ninguna muestra fuera, media y desviación empíricas contra las teóricas de la distribución
truncada (a 3·SE), y la masa pequeña de las colas. Referencia teórica: scipy.stats (truncnorm), solo para comparar."""
import math

import numpy as np
from common import rp, synthetic_model, prob_of
from scipy import stats

mdl = synthetic_model()


def vars_of(variables):
    return rp.validate_probabilistic(prob_of(mdl, variables=variables, reliability={"method": "monte_carlo"}))


def row(name, v, X, ref_mean=None, ref_sd=None, N=None):
    em, es = v.effective_moments()
    m = X.mean()
    se = es / math.sqrt(len(X))
    inside = bool(((X >= v.a) & (X <= v.b)).all())
    msg = (f"   {name:<46} dentro de [a, b]: {inside}  media emp. {m:.6f} vs teórica {em:.6f}  ({(m - em) / se:+.2f} SE)  "
           f"sd emp. {X.std(ddof=1):.6f} vs {es:.6f}")
    if ref_mean is not None:
        msg += f"  | scipy: {ref_mean:.6f} / {ref_sd:.6f}"
    print(msg)
    return abs(m - em) <= 3 * se and inside


N = 200_000
ok = []
print(f"== Normal truncada en [μ − σ, μ + σ] (F9.9), MC y LHS, N = {N} ==")
vs = vars_of([{"id": "c", "target": {"material": "m", "param": "cohesion"}, "dist": "normal", "sd": 4.0, "min": 16.0, "max": 24.0}])
v = vs[0]
t = stats.truncnorm(-1.0, 1.0, loc=20.0, scale=4.0)
for tag, f in (("MC", rp.draw_mc), ("LHS", rp.draw_lhs)):
    X = f(vs, np.eye(1), N, 11).X[:, 0]
    ok.append(row(f"normal c=20 sd=4 [16, 24] {tag}", v, X, t.mean(), t.std()))
print(f"   masa F(b) − F(a) = {v.mass:.6f} (teórica {stats.norm.cdf(1) - stats.norm.cdf(-1):.6f})")

print()
print("== Normal con el dominio físico solo (cohesión ≥ 0, sd grande: se recorta mucha masa) ==")
vs = vars_of([{"id": "c", "target": {"material": "m", "param": "cohesion"}, "dist": "normal", "sd": 10.0}])
v = vs[0]
t = stats.truncnorm(-2.0, np.inf, loc=20.0, scale=10.0)
X = rp.draw_mc(vs, np.eye(1), N, 12).X[:, 0]
ok.append(row("normal c=20 sd=10 [0, ∞)", v, X, t.mean(), t.std()))
print(f"   min(X) = {X.min():.3e} (>= 0: {bool((X >= 0).all())}); muestras exactamente en 0: {int((X == 0).sum())} (sin masa puntual)")

print()
print("== Lognormal truncada ==")
vs = vars_of([{"id": "c", "target": {"material": "m", "param": "cohesion"}, "dist": "lognormal", "sd": 8.0, "min": 8.0, "max": 40.0}])
v = vs[0]
X = rp.draw_mc(vs, np.eye(1), N, 13).X[:, 0]
s2 = math.log1p((8.0 / 20.0) ** 2)
sig = math.sqrt(s2)
mu = math.log(20.0) - s2 / 2
t = stats.lognorm(s=sig, scale=math.exp(mu))
lo, hi = t.cdf(8.0), t.cdf(40.0)
xs = np.linspace(8.0, 40.0, 400001)
pdf = t.pdf(xs) / (hi - lo)
rm = np.trapezoid(xs * pdf, xs)
rs = math.sqrt(np.trapezoid(xs * xs * pdf, xs) - rm * rm)
ok.append(row("lognormal c=20 sd=8 [8, 40]", v, X, rm, rs))

print()
print("== Uniforme y triangular recortadas por el dominio (φ ≤ 89) ==")
vs = vars_of([{"id": "phi", "target": {"material": "m", "param": "friction_angle"}, "dist": "uniform", "min": 20.0, "max": 95.0}])
v = vs[0]
X = rp.draw_mc(vs, np.eye(1), N, 14).X[:, 0]
print(f"   uniforme φ en [20, 95]: límites efectivos [{v.a}, {v.b}]; máx de la muestra {X.max():.6f}; masa {v.mass:.5f} (teórica {69/75:.5f})")
ok.append(row("uniforme φ [20, 95] → [20, 89]", v, X, 54.5, 69 / math.sqrt(12)))
vs = vars_of([{"id": "phi", "target": {"material": "m", "param": "friction_angle"}, "dist": "triangular", "min": 10.0, "max": 100.0}])
v = vs[0]
X = rp.draw_mc(vs, np.eye(1), N, 15).X[:, 0]
tri = stats.triang(c=(30.0 - 10.0) / 90.0, loc=10.0, scale=90.0)
xs = np.linspace(10.0, 89.0, 400001)
pdf = tri.pdf(xs) / (tri.cdf(89.0))
rm = np.trapezoid(xs * pdf, xs)
rs = math.sqrt(np.trapezoid(xs * xs * pdf, xs) - rm * rm)
ok.append(row("triangular φ [10, 30, 100] → [10, 89]", v, X, rm, rs))

print()
print("== Extremos abiertos: «el siguiente flotante» ==")
vs = vars_of([{"id": "g", "target": {"material": "m", "param": "unit_weight"}, "dist": "normal", "sd": 9.0}])
print(f"   unit_weight (0, ∞): a = {vs[0].a!r} (nextafter(0, +∞))")
vs = vars_of([{"id": "ru", "target": {"material": "m", "param": "ru"}, "dist": "normal", "sd": 0.5}])
v = vs[0]
X = rp.draw_mc(vs, np.eye(1), N, 16).X[:, 0]
print(f"   ru [0, 1): b = {v.b!r} (nextafter(1, −∞) = 1 − 2^-53); máx de {N} muestras = {X.max()!r} < 1: {bool(X.max() < 1.0)}")
t = stats.truncnorm((0 - 0.1) / 0.5, (1 - 0.1) / 0.5, loc=0.1, scale=0.5)
ok.append(row("normal ru=0,1 sd=0,5 [0, 1)", v, X, t.mean(), t.std()))

print()
print("== Ventana con el valor del modelo en su borde inferior (min = μ): rama por simetría de _trunc_std_normal (za = 0) ==")
vs = vars_of([{"id": "c", "target": {"material": "m", "param": "cohesion"}, "dist": "normal", "sd": 4.0, "min": 20.0}])
v = vs[0]
X = rp.draw_mc(vs, np.eye(1), N, 17).X[:, 0]
t = stats.halfnorm(loc=20.0, scale=4.0)
ok.append(row("normal c=20 sd=4 [20, ∞) (media normal media)", v, X, t.mean(), t.std()))
print("   (como el valor del modelo debe quedar dentro de [min, max] (E-13), la ventana siempre contiene la media: no hay colas aisladas)")

print()
print("== Masa nula (F9.2): F(b) − F(a) < 1e-12 → InvalidModel ==")
mdl2 = synthetic_model()
mdl2["materials"][0]["cohesion"] = 120.0
try:
    rp.validate_probabilistic(prob_of(mdl2, variables=[{"id": "c", "target": {"material": "m", "param": "cohesion"}, "dist": "normal", "sd": 4.0,
                                                       "min": 120.0 - 1e-12, "max": 120.0 + 1e-12}], reliability={"method": "monte_carlo"}))
    print("   sin error (inesperado)")
except rp.InvalidModel as e:
    print("   ", e)
print("   (ventana de ±1e-12 alrededor de la media con sd = 4: masa ≈ 2e-13)")
print()
print("Todas las comprobaciones de media a 3·SE y de límites:", all(ok))
