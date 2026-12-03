"""s15 · Lognormal con CV extremo (E19c.6, R-N-05): los parámetros del logaritmo sin desbordar y el rechazo (E-12b).

`q² = (sd/media)²` desborda desde q = 1,3e154: `s = ∞`, `μ = −∞` y todas las muestras valían 0 para una distribución positiva
(la lente N con Su = 50 y sd = 1e160). Ahora `ln(1 + q²) = 2·ln q + ln1p(1/q²)` para q > 1e8. Se compara con `decimal` a 80 dígitos
para CV de 1e-8 a 1e160 y se muestra qué daba la fórmula anterior y qué dan las muestras. E-12b solo rechaza cuando `sd/media`
mismo desborda."""
import copy
import decimal
import math

from common import rp, synthetic_model, prob_of

decimal.getcontext().prec = 80
D = decimal.Decimal


def old_params(mean, sd):
    """La fórmula de E19a como la evaluaba el motor (`(q * q).ln_1p()`; en Python `q ** 2` lanzaba OverflowError)."""
    q = sd / mean
    s2 = math.log1p(q * q)
    return math.log(mean) - 0.5 * s2, math.sqrt(s2)


def exact(mean, sd):
    q = D(sd) / D(mean)
    s2 = (1 + q * q).ln()
    return float(D(mean).ln() - s2 / 2), float(s2.sqrt())


def var_of(mean, sd):
    mdl = synthetic_model()
    for m in mdl["materials"]:
        if m["id"] == "m":
            m["cohesion"] = mean
    spec = [{"id": "c", "target": {"material": "m", "param": "cohesion"}, "dist": "lognormal", "sd": sd}]
    return rp.validate_probabilistic(prob_of(mdl, variables=spec, reliability={"method": "monte_carlo"}))[0]


print("== Parámetros del logaritmo (media 50): E19a → E19c, y el valor exacto (decimal, 80 dígitos) ==")
print(f"   {'CV':>8} {'s E19a':>11} {'s E19c':>11} {'s exacta':>11}   {'μ E19a':>11} {'μ E19c':>11} {'μ exacta':>11}   {'mediana de las muestras':>24}")
worst = 0.0
for e in (-8, -6, -3, -1, 0, 1, 4, 8, 12, 50, 100, 150, 154, 155, 156, 160):
    cv = 10.0 ** e
    mean, sd = 50.0, 50.0 * cv
    mu_o, s_o = old_params(mean, sd)
    mu_n, s_n = rp._lognormal_params(mean, sd) or (math.nan, math.nan)
    mu_x, s_x = exact(mean, sd)
    worst = max(worst, abs(s_n - s_x) / s_x, abs(mu_n - mu_x) / max(abs(mu_x), abs(math.log(mean)), s_x * s_x / 2))
    v = var_of(mean, sd)
    median = float(v.ppf(__import__("numpy").array([0.5]))[0])
    print(f"   {cv:>8.0e} {s_o:>11.5g} {s_n:>11.5g} {s_x:>11.5g}   {mu_o:>11.5g} {mu_n:>11.5g} {mu_x:>11.5g}   {median:>24.6e}")
print(f"   peor error relativo de E19c contra el exacto: {worst:.1e}")
assert worst < 1e-14

print()
print("== Las muestras de la lente (Su = 50, sd = 1e160, lognormal): cuantiles de F⁻¹(u) ==")
v = var_of(50.0, 1e160)
import numpy as np

us = np.array([1e-4, 0.01, 0.5, 0.99, 0.9999])
print("   u:        ", "  ".join(f"{u:>10g}" for u in us))
print("   E19c x:   ", "  ".join(f"{x:>10.3e}" for x in v.ppf(us)))
assert np.all(v.ppf(us) > 0.0) and np.all(np.isfinite(v.ppf(us)))
print("   (con la fórmula de E19a: s = ∞, μ = −∞ y todas las muestras valían 0)")

print()
print("== E-12b: solo desborda el cociente sd/media ==")
for mean, sd in ((20.0, 1e308), (1e-10, 1e308), (1e-20, 1e300), (1e-300, 1e10)):
    q = sd / mean
    try:
        v = var_of(mean, sd)
        print(f"   media {mean:g}, sd {sd:g}: q = {q:g}, acepta; s = {v.sig_ln:.6g}, μ = {v.mu_ln:.6g}")
    except rp.InvalidModel as err:
        text = str(err)
        print(f"   media {mean:g}, sd {sd:g}: q = {q:g}, rechaza: {text[:110]}…{text[-62:]}")

print()
print("== _fmt escribe los números como el `{}` de Rust (para que el texto de E-12b sea el mismo) ==")
for x in (30.0, 0.1, 1e-7, 1e-10, 1e16, 1e22, 1.5e300, -0.0, 123456.789):
    t = rp._fmt(x)
    print(f"   {x!r:>10} → {t[:40]}{'…(' + str(len(t)) + ' caracteres)' if len(t) > 40 else ''}")
