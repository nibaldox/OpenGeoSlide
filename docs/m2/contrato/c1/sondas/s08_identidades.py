"""s08 · Identidades de F9.9 que se pueden probar sin el motor nuevo (con el CLI v0.7.0 como evaluador de F): degenerada, determinismo
(por índice con N distinto, sin dependencia del orden ni de los hilos), Taylor ≈ MC en lo lineal y espejo. «Neutralidad» necesita el motor
nuevo (M2-0) y no se prueba aquí."""
import copy
import json
import math
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from common import center, rp, v101_model, v101_prob

ev = rp.CliEvaluator()
base = v101_prob({"method": "monte_carlo", "samples": 200, "seed": 0})
det = ev.deterministic(base)["results"][0]
surf = det["surface"]
F_DET = det["fos"]
print(f"V101 determinista (búsqueda Bishop): FS = {F_DET!r}  superficie {surf}")
F_fixed, _ = ev.fos(rp.apply_sample(base, rp.validate_probabilistic(base), [18.0, 30.0, 18.0]), "bishop", surf)
print(f"FS en la media sobre la superficie fija = {F_fixed!r}  (diferencia con el informe: {abs(F_fixed - F_DET):.2e})")


def pool_run(model, vars_, X, method, surface, workers=12):
    """F de cada fila de X evaluada en paralelo, reunida **por índice** (el orden de llegada no importa)."""
    evs = [rp.CliEvaluator() for _ in range(workers)]
    F = np.full(len(X), np.nan)

    def work(w):
        for k in range(w, len(X), workers):
            f, _ = evs[w].fos(rp.apply_sample(model, vars_, X[k]), method, surface)
            F[k] = np.nan if f is None else f
    with ThreadPoolExecutor(workers) as ex:
        list(ex.map(work, range(workers)))
    for e in evs:
        e.close()
    return F


print()
print("== 1. Degenerada: sd → 1e-12 (normal/lognormal) y min = max ± 1e-9 (uniform); μ_F igual al FS determinista a 1e-9 ==")
m = copy.deepcopy(base)
m["materials"][0]["ru"] = 0.2
m["analysis"]["probabilistic"]["variables"] = [
    {"id": "c", "target": {"material": "soil", "param": "cohesion"}, "dist": "normal", "sd": 1e-12, "source": "degenerada"},
    {"id": "phi", "target": {"material": "soil", "param": "friction_angle"}, "dist": "lognormal", "sd": 1e-12, "source": "degenerada"},
    {"id": "gamma", "target": {"material": "soil", "param": "unit_weight"}, "dist": "lognormal", "sd": 1e-12, "source": "degenerada"},
    {"id": "ru", "target": {"material": "soil", "param": "ru"}, "dist": "uniform", "min": 0.2 - 1e-9, "max": 0.2 + 1e-9, "source": "degenerada"},
]
for method in ("monte_carlo", "latin_hypercube", "taylor"):
    m["analysis"]["probabilistic"]["reliability"] = {"method": method} if method == "taylor" else {"method": method, "samples": 300, "seed": 1}
    m["analysis"]["probabilistic"]["correlations"] = [{"a": "c", "b": "phi", "rho": -0.5}]
    r = rp.probabilistic(m, ev)["reliability"]["results"][0]
    f = r["fos"]
    print(f"   {method:<16} {'μ_F' if 'mean' in f else 'F(valores del modelo)'} = {center(f)!r}  |centro − FS_det| = {abs(center(f) - F_DET):.2e}  σ_F = {f['sd']:.3e}  PoF = {r.get('pof', {}).get('value', '(no informa)')}  "
          f"β_N = {r['beta']['normal']:.3e}  ≤ 1e-9: {abs(center(f) - F_DET) <= 1e-9}")

print()
print("== 2. Determinismo ==")
vars_ = rp.validate_probabilistic(base)
R = rp.correlation_matrix(vars_, base["analysis"]["probabilistic"]["correlations"])
a = rp.draw_mc(vars_, R, 100, 3).X
b = rp.draw_mc(vars_, R, 1000, 3).X[:100]
print("   misma muestra k con N = 100 y N = 1000 (MC), bit a bit:", bool((a == b).all()))
c = rp.draw_mc(vars_, R, 100, 3, k0=500).X
print("   bloque k = 500..599 calculado aparte == filas 500..599 de N = 1000:", bool((c == rp.draw_mc(vars_, R, 1000, 3).X[500:600]).all()))
X = rp.draw_mc(vars_, R, 400, 3).X
t = time.perf_counter()
F_seq = np.array([rp.run_samples(base, vars_, X[k:k + 1], "bishop", surf, ev)[0][0] for k in range(400)])
t_seq = time.perf_counter() - t
t = time.perf_counter()
F_par = pool_run(base, vars_, X, "bishop", surf)
t_par = time.perf_counter() - t
print(f"   F secuencial ({t_seq:.2f} s) y en 12 hilos reunida por índice ({t_par:.2f} s) idénticas bit a bit:", bool((F_seq == F_par).all()))
order = np.random.default_rng(1).permutation(400)
F_perm = np.empty(400)
for k in order:
    F_perm[k] = rp.run_samples(base, vars_, X[k:k + 1], "bishop", surf, ev)[0][0]
print("   F evaluada en orden aleatorio == F en orden de índice:", bool((F_perm == F_seq).all()))
s1 = rp.reliability_stats(F_seq, [None] * 400, X, vars_, False)
s2 = rp.reliability_stats(F_par, [None] * 400, X, vars_, False)
print("   estadísticos (μ, σ, percentiles, PoF, β, histograma) idénticos, comparados como JSON:", json.dumps(s1) == json.dumps(s2))
print("   np.sum (por pares) frente a la suma secuencial en orden de índice (por qué el contrato exige acumular en orden):",
      f"{float(np.sum(F_seq)) - rp.seq_sum(F_seq):+.3e}", "(unos pocos ulp: no es bit a bit)")
r1 = rp.probabilistic(base, ev)
r2 = rp.probabilistic(base, ev)
print("   dos corridas completas del mismo documento: informes idénticos:", json.dumps(r1, sort_keys=True) == json.dumps(r2, sort_keys=True))
b2 = copy.deepcopy(base)
b2["analysis"]["probabilistic"]["reliability"]["seed"] = 1
print("   semilla distinta: informe distinto:", json.dumps(rp.probabilistic(b2, ev), sort_keys=True) != json.dumps(r1, sort_keys=True))

print()
print("== 3. Taylor ≈ MC en lo lineal (c y φ de σ chica, γ casi fija; N = 100000, 12 hilos) ==")
lin = copy.deepcopy(base)
lin["analysis"]["probabilistic"]["variables"] = [
    {"id": "c", "target": {"material": "soil", "param": "cohesion"}, "dist": "normal", "sd": 0.4, "source": "lineal"},
    {"id": "phi", "target": {"material": "soil", "param": "friction_angle"}, "dist": "normal", "sd": 0.4, "source": "lineal"},
    {"id": "gamma", "target": {"material": "soil", "param": "unit_weight"}, "dist": "normal", "sd": 0.1, "source": "lineal"},
]
lin["analysis"]["probabilistic"]["reliability"] = {"method": "taylor"}
rt = rp.probabilistic(lin, ev)["reliability"]["results"][0]
vl = rp.validate_probabilistic(lin)
Rl = rp.correlation_matrix(vl, lin["analysis"]["probabilistic"]["correlations"])
t = time.perf_counter()
dl = rp.draw_mc(vl, Rl, 100_000, 0)
Fl = pool_run(lin, vl, dl.X, "bishop", surf)
okF = ~np.isnan(Fl)
mu, sd = rp.mean_sd(Fl[okF])
print(f"   100000 muestras en {time.perf_counter() - t:.0f} s; válidas {int(okF.sum())}")
bn_mc, bl_mc = rp.beta_normal(mu, sd), rp.beta_lognormal(mu, sd)
bn_t, bl_t = rt["beta"]["normal"], rt["beta"]["lognormal"]
print(f"   MC:     μ_F {mu:.6f}  σ_F {sd:.6f}  β_N {bn_mc:.4f}  β_LN {bl_mc:.4f}  SE(β_N) {rp.se_beta_normal(Fl[okF]):.4f}")
print(f"   Taylor: F(valores del modelo) {rt['fos']['at_model_values']:.6f}  σ_F {rt['fos']['sd']:.6f}  β_N {bn_t:.4f}  β_LN {bl_t:.4f}")
print(f"   diferencia relativa β_N {abs(bn_t - bn_mc) / bn_mc:.3%}  β_LN {abs(bl_t - bl_mc) / bl_mc:.3%}  (criterio 2 %)")

print()
print("== 4. Espejo: el modelo espejado en x da la misma salida probabilística ==")
mir = copy.deepcopy(base)
for r_ in mir["regions"]:
    r_["polygon"] = [[-x, y] for x, y in reversed(r_["polygon"])]
dm = ev.deterministic(mir)["results"][0]
print(f"   FS determinista original {F_DET!r}; espejado {dm['fos']!r}; superficie espejada {dm['surface']}")
X = rp.draw_mc(vars_, R, 300, 5).X
Fa = rp.run_samples(base, vars_, X, "bishop", surf, ev)[0]
Fb = rp.run_samples(mir, vars_, X, "bishop", dm["surface"], ev)[0]
print(f"   300 muestras: máx |F original − F espejada| = {np.nanmax(np.abs(Fa - Fb)):.2e}")
sa = rp.reliability_stats(Fa, [None] * 300, X, vars_, False)
sb = rp.reliability_stats(Fb, [None] * 300, X, vars_, False)
print(f"   μ: {sa['fos']['mean']!r} vs {sb['fos']['mean']!r}; σ: {sa['fos']['sd']!r} vs {sb['fos']['sd']!r}; mismos conteos: {sa['pof']['count'] == sb['pof']['count']}")
ev.close()
