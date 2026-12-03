"""s11 · De punta a punta con parámetros que no son c, φ y γ: Hoek-Brown (gsi, mi, ucs, disturbance), desplazamiento de la piezométrica y kh,
sobre `examples/rajo_estratificado.ogs.json` con una piezométrica y kh agregados; MC, LHS, Taylor y sensibilidad con dos métodos (bishop, spencer);
y el modo `search_per_sample` sobre V101 (30 muestras). Comprueba que cada campo llega al CLI por la misma ruta del análisis determinista."""
import copy
import json
import os
import time

import numpy as np
from common import REPO, center, rp, v101_prob

ev = rp.CliEvaluator()
m = json.load(open(os.path.join(REPO, "examples", "rajo_estratificado.ogs.json")))
xs = [p[0] for r in m["regions"] for p in r["polygon"]]
ys = [p[1] for r in m["regions"] for p in r["polygon"]]
x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
m["water"] = {"piezometric_line": [[x0, y0 + 0.75 * (y1 - y0)], [x1, y0 + 0.75 * (y1 - y0)]]}  # y = 62,5
m["analysis"]["seismic"] = {"kh": 0.01, "kv": 0.0}
m["version"] = "0.9"
S = lambda i, t, d, **kw: {"id": i, "target": t, "dist": d, "source": "sonda s11", **kw}
m["analysis"]["probabilistic"] = {
    "variables": [
        S("gsi", {"material": "macizo", "param": "gsi"}, "normal", sd=5.0),
        S("mi", {"material": "macizo", "param": "mi"}, "lognormal", sd=2.4),
        S("ucs", {"material": "macizo", "param": "ucs"}, "lognormal", sd=9000.0),
        S("D", {"material": "macizo", "param": "disturbance"}, "uniform", min=0.5, max=0.9),
        S("gamma", {"material": "macizo", "param": "unit_weight"}, "normal", sd=1.0),
        S("napa", {"water": "piezometric_shift"}, "uniform", min=-15.0, max=15.0),
        S("kh", {"seismic": "kh"}, "triangular", min=0.0, max=0.03),
    ],
    "correlations": [{"a": "gsi", "b": "mi", "rho": 0.4}],
    "reliability": {"method": "monte_carlo", "samples": 300, "seed": 0},
    "sensitivity": {"points": 5, "span_sd": 1.5},
}
print(f"rajo: x en [{x0}, {x1}], y en [{y0}, {y1}]; piezométrica a y = {m['water']['piezometric_line'][0][1]:.1f}; kh = 0,01")
vars_ = rp.validate_probabilistic(m)
for v in vars_:
    em, es = v.effective_moments()
    print(f"   {v.id:<6} {v.dist:<10} valor {v.value:<10g} sd {v.sd:<10.4g} ventana [{v.a:.6g}, {v.b:.6g}]  media/sd efectivas {em:.5g} / {es:.4g}  truncada: {v.lost >= 1e-6}")
print("   masa recortada de gsi (dominio [0, 100]):", f"{vars_[0].lost:.2e}", "; de D:", f"{vars_[3].lost:.2e}")

print()
print("== apply_sample: el modelo de una muestra cambia solo el campo apuntado ==")
x = np.array([v.value for v in vars_])
x[1] = 14.0
x[5] = 2.5
x[6] = 0.02
sm = rp.apply_sample(m, vars_, x)
print("   mi:", m["materials"][0]["mi"], "→", sm["materials"][0]["mi"], "; piezométrica y:", m["water"]["piezometric_line"][0][1], "→", sm["water"]["piezometric_line"][0][1],
      "; kh:", m["analysis"]["seismic"]["kh"], "→", sm["analysis"]["seismic"]["kh"])
print("   el documento original no cambió (copia profunda):", m["materials"][0]["mi"] == 12.0 and "probabilistic" in m["analysis"])
for method in ("monte_carlo", "latin_hypercube", "taylor"):
    mm = copy.deepcopy(m)
    mm["analysis"]["probabilistic"]["reliability"] = {"method": method} if method == "taylor" else {"method": method, "samples": 300, "seed": 0}
    if method != "monte_carlo":
        mm["analysis"]["probabilistic"].pop("sensitivity")
    t = time.perf_counter()
    rep = rp.probabilistic(mm, ev)
    dt = time.perf_counter() - t
    print()
    print(f"== {method} ==  ({dt:.1f} s)   avisos globales: {rep['warnings']}")
    for r in rep["reliability"]["results"]:
        if r["status"] != "converged":
            print(f"   {r['method']:<8} status {r['status']} ({r['message']}); n_valid {r['n_valid']} n_failed {r['n_failed']}; fallidas por causa: {r['failures']}")
            continue
        f = r["fos"]
        b = r["beta"]
        print(f"   {r['method']:<8} superficie {{xc {r['surface']['xc']:.2f}, yc {r['surface']['yc']:.2f}, r {r['surface']['r']:.2f}}}  n_valid {r['n_valid']} n_failed {r['n_failed']}  "
              f"FS {'μ' if 'mean' in f else 'F(valores)'} {center(f):.4f} σ {f['sd']:.4f}  β_N {b['normal']:.3f}  β_LN {b['lognormal']:.3f}" + (f"  PoF {r['pof']['count']}/{r['n_valid']}" if "pof" in r else "") + f"  {r['warnings']}")
    if method == "monte_carlo":
        for res in rep["sensitivity"]["results"]:
            print(f"   tornado {res['method']} (5 puntos, ±1,5 sd):")
            for v in res["variables"]:
                fl = "null" if v["fos_at_low"] is None else f"{v['fos_at_low']:.4f}"
                fh = "null" if v["fos_at_high"] is None else f"{v['fos_at_high']:.4f}"
                sw = "null" if v["swing"] is None else f"{v['swing']:.4f}"
                bad = [(round(x, 4), c) for x, f, c in zip(v["values"], v["fos"], v["failure"]) if f is None]
                print(f"      {v['variable']:<6} FS [{fl} → {fh}] swing {sw}" + (f"   sin FS en {len(bad)} de {len(v['values'])} puntos: {bad[0]}" if bad else ""))
    if method == "taylor":
        for r in rep["reliability"]["results"]:
            if r["status"] != "converged":
                continue
            print(f"   Taylor {r['method']}: " + "; ".join(f"{t_['variable']} ΔF/2={t_['half_delta']:+.4f}" for t_ in r["taylor"]["terms"]))

print()
print("== search_per_sample sobre V101, 30 muestras (cada muestra repite la búsqueda del documento) ==")
v = v101_prob({"method": "monte_carlo", "samples": 30, "seed": 0, "mode": "search_per_sample"})
t = time.perf_counter()
rep = rp.probabilistic(v, ev)
dt = time.perf_counter() - t
r = rep["reliability"]["results"][0]
print(f"   {dt:.1f} s ({1000 * dt / 30:.0f} ms por muestra; X49 midió 70 ms por búsqueda de V101); n_valid {r['n_valid']}; FS μ {r['fos']['mean']:.4f} σ {r['fos']['sd']:.4f} (fixed_surface con N = 2000: μ 1.3371 σ 0.1312)")
vf = v101_prob({"method": "monte_carlo", "samples": 30, "seed": 0, "mode": "fixed_surface"})
rf = rp.probabilistic(vf, ev)["reliability"]["results"][0]
a = rp.draw_mc(rp.validate_probabilistic(v), rp.correlation_matrix(rp.validate_probabilistic(v), v["analysis"]["probabilistic"]["correlations"]), 30, 0).X
Fs, _ = rp.run_samples(v, rp.validate_probabilistic(v), a, "bishop", None, ev)
Ff, _ = rp.run_samples(v, rp.validate_probabilistic(v), a, "bishop", rep["reliability"]["results"][0]["surface"], ev)
print(f"   mismas 30 muestras: FS de búsqueda por muestra ≤ FS de superficie fija en {int((Fs <= Ff + 1e-12).sum())} de 30; mínimo de la diferencia {np.min(Fs - Ff):+.4f}, máx {np.max(Fs - Ff):+.4f}")
print("   (la búsqueda por muestra puede hallar una superficie con FS menor que el círculo fijo: la PoF de la ladera es ≥ la de la superficie fija, X48 §2.2)")
ev.close()
