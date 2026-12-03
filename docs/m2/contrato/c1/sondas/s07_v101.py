"""s07 · Corrida completa de Monte Carlo, LHS y Taylor sobre V101 (la fila de X48 §6.1, caso A) con 2000 muestras, superficie fija:
la superficie crítica de Bishop de la búsqueda determinista (V101.json, `analysis.search`), c, φ y γ lognormales (COV 0,20, 0,10 y 0,05)
y ρ(c, φ) = −0,5. F se evalúa llamando al CLI v0.7.0 por muestra (ref_prob.CliEvaluator). Escribe s07_v101.model.ogs.json (el modelo v0.9
de la fila) y s07_v101.out.json (el informe `probabilistic` de cada método, sin las muestras)."""
import json
import math
import os
import time

import numpy as np
from common import HERE, center, center_name, rp, v101_prob

N, SEED = 2000, 0
ev = rp.CliEvaluator()
out = {}
t_all = time.perf_counter()
for name, rel in (("monte_carlo", {"method": "monte_carlo", "samples": N, "seed": SEED}),
                  ("latin_hypercube", {"method": "latin_hypercube", "samples": N, "seed": SEED}),
                  ("taylor", {"method": "taylor"})):
    model = v101_prob(rel, sensitivity={} if name == "monte_carlo" else None)
    if name == "monte_carlo":
        with open(os.path.join(HERE, "s07_v101.model.ogs.json"), "w") as f:
            json.dump(model, f, indent=1, ensure_ascii=False)
            f.write("\n")
    t0 = ev.calls
    t = time.perf_counter()
    rep = rp.probabilistic(model, ev)
    dt = time.perf_counter() - t
    out[name] = rep
    r = rep["reliability"]["results"][0]
    print(f"== {name} ==  ({ev.calls - t0} llamadas al CLI, {dt:.1f} s, {1000 * dt / max(ev.calls - t0, 1):.2f} ms por llamada)")
    print("   superficie:", r["surface"])
    print(f"   n_valid {r['n_valid']}  n_failed {r['n_failed']}  failures {r['failures']}  status {r['status']}")
    f = r["fos"]
    print(f"   FS: {center_name(f)} {center(f):.6f}  sd {f['sd']:.6f}" + (f"  min {f['min']:.4f}  p5 {f['p5']:.4f}  p50 {f['p50']:.4f}  p95 {f['p95']:.4f}  max {f['max']:.4f}" if "min" in f else ""))
    if "pof" in r:
        p = r["pof"]
        print(f"   PoF por conteo: {p['count']} de {r['n_valid']} = {p['value']:.5f}; Wilson 95 % [{p['ci_low']:.5f}, {p['ci_high']:.5f}]"
              + (f"; regla de tres: {p['upper_bound']:.5f}" if "upper_bound" in p else ""))
    b = r["beta"]
    print(f"   β normal {b['normal']:.4f} (Φ(−β) = {b['pof_normal']:.5f});  β lognormal {b['lognormal']:.4f} (Φ(−β) = {b['pof_lognormal']:.5f})")
    print("   avisos:", r["warnings"])
    if "histogram" in r:
        h = r["histogram"]
        print(f"   histograma (30 clases en [{h['min']:.4f}, {h['max']:.4f}]): suma {sum(h['counts'])}  {h['counts']}")
    if "taylor" in r:
        for t_ in r["taylor"]["terms"]:
            print(f"   Taylor {t_['variable']:<6} F+ {t_['fos_plus']:.6f}  F− {t_['fos_minus']:.6f}  pasos ({t_['step_plus']:.3f}, {t_['step_minus']:.3f})  ΔF/2 = {t_['half_delta']:+.6f}")
    if "sensitivity" in rep:
        s = rep["sensitivity"]["results"][0]
        print(f"   sensibilidad ({rep['sensitivity']['points']} puntos, ±{rep['sensitivity']['span_sd']} sd), tornado:")
        for v in s["variables"]:
            print(f"      {v['variable']:<6} FS bajo {v['fos_at_low']:.5f}  FS alto {v['fos_at_high']:.5f}  swing {v['swing']:.5f}   valores [{v['values'][0]:.3f} … {v['values'][-1]:.3f}]")
print()
print(f"== Errores estándar (método delta, PROPUESTA §4) con las muestras de MC y de LHS ==")
vars_ = rp.validate_probabilistic(v101_prob({"method": "monte_carlo", "samples": N, "seed": SEED}))
R = rp.correlation_matrix(vars_, [{"a": "c", "b": "phi", "rho": -0.5}])
for name, f in (("monte_carlo", rp.draw_mc), ("latin_hypercube", rp.draw_lhs)):
    d = f(vars_, R, N, SEED)
    F, why = rp.run_samples(v101_prob({"method": "monte_carlo"}), vars_, d.X, "bishop", out["monte_carlo"]["reliability"]["results"][0]["surface"], ev)
    Fv = F[~np.isnan(F)]
    mu, sd = rp.mean_sd(Fv)
    print(f"   {name:<16} SE(β_N) = {rp.se_beta_normal(Fv):.4f}   SE(β_LN) = {rp.se_beta_lognormal(Fv):.4f}   SE(PoF) con p = 0,0015: {rp.se_pof(0.0015, len(Fv)):.5f}")
print("   (con LHS el SE delta es conservador: asume muestras independientes; X48 midió β_LN sd entre semillas 0,096 (MC) y 0,019 (LHS+IC) con N = 500)")
print()
print("== Contraste con X48 (§4.1, §6.3), ogs v0.7.0, mismas COV y ρ ==")
print("   Taylor X48: F(μ) 1,333916  σF 0,128404  β_LN 2,9520  Pf_LN 0,001579   | aquí:",
      f"F(μ) {out['taylor']['reliability']['results'][0]['fos']['at_model_values']:.6f}  σF {out['taylor']['reliability']['results'][0]['fos']['sd']:.6f}  "
      f"β_LN {out['taylor']['reliability']['results'][0]['beta']['lognormal']:.4f}  Pf_LN {out['taylor']['reliability']['results'][0]['beta']['pof_lognormal']:.6f}")
print("   MC X48 (N=500, 30 semillas): β_LN 2,976 ± 0,096; LHS+IC: 2,956 ± 0,019 | aquí N = 2000 semilla 0 (arriba).")
print(f"   tiempo total {time.perf_counter() - t_all:.1f} s; llamadas al CLI {ev.calls}")
with open(os.path.join(HERE, "s07_v101.out.json"), "w") as f:
    json.dump(out, f, indent=1, ensure_ascii=False)
    f.write("\n")
ev.close()
