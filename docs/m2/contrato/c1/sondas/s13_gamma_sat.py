"""s13 · E19a.3: una variable sobre `unit_weight` desplaza `unit_weight_sat` en la misma cantidad (convención de cSlope); si el desplazado
queda ≤ 0, la muestra es fallida con la causa `invalid_unit_weight_sat`. Sobre el modelo sintético de `common.py` (talud de V101 con
una piezométrica y γsat), con el CLI v0.7.0."""
import copy

import numpy as np
from common import rp, synthetic_model

ev = rp.CliEvaluator()
m = synthetic_model()
m["materials"][0].update({"unit_weight": 18.0, "unit_weight_sat": 19.0})
m["water"] = {"piezometric_line": [[-5.0, 6.0], [25.0, 6.0]]}
m["analysis"].pop("seismic", None)


def prob(sd, **kw):
    mm = copy.deepcopy(m)
    mm["analysis"]["probabilistic"] = {"variables": [{"id": "gamma", "target": {"material": "m", "param": "unit_weight"}, "dist": "normal", "sd": sd, "source": "sonda s13"}],
                                       "reliability": {"method": "monte_carlo", "samples": 400, "seed": 0}, **kw}
    return mm


mm = prob(1.0)
vars_ = rp.validate_probabilistic(mm)
surf = rp.fixed_surfaces(mm, ev)[0][1]
print(f"modelo: γ 18, γsat 19, piezométrica a y = 6; superficie de Bishop {{xc {surf['xc']:.3f}, yc {surf['yc']:.3f}, r {surf['r']:.3f}}}")
print()
print("== apply_sample: γ = 20 desplaza γsat 19 → 21 ==")
sm = rp.apply_sample(mm, vars_, np.array([20.0]))
print("unit_weight", m["materials"][0]["unit_weight"], "→", sm["materials"][0]["unit_weight"], "; unit_weight_sat", m["materials"][0]["unit_weight_sat"], "→", sm["materials"][0]["unit_weight_sat"])
assert sm["materials"][0]["unit_weight_sat"] == 21.0 and mm["materials"][0]["unit_weight_sat"] == 19.0
f_shift, _ = ev.fos_sample(mm, vars_, np.array([20.0]), "bishop", surf)
fixed = rp.apply_sample(mm, vars_, np.array([20.0]))
fixed["materials"][0]["unit_weight_sat"] = 19.0  # lo que daba la decisión 3 de C1 (γsat fijo), derogada por E19a.3
f_fixed, _ = ev.fos(fixed, "bishop", surf)
print(f"F con γsat desplazado {f_shift:.6f}; con γsat fijo (derogado) {f_fixed:.6f}; diferencia {f_shift - f_fixed:+.6f}")
assert abs(f_shift - f_fixed) > 1e-4

print()
print("== material sin γsat: nada cambia (null explícito y ausente) ==")
for sat in (None, "ausente"):
    mn = copy.deepcopy(mm)
    if sat is None:
        mn["materials"][0]["unit_weight_sat"] = None
    else:
        mn["materials"][0].pop("unit_weight_sat")
    s2 = rp.apply_sample(mn, vars_, np.array([20.0]))
    print(f"   γsat {sat}: unit_weight_sat tras la muestra = {s2['materials'][0].get('unit_weight_sat')}")
    assert s2["materials"][0].get("unit_weight_sat") is None

print()
print("== γsat desplazado ≤ 0: muestra fallida con su causa (γsat 1,5 con γ 18 → falla si γ ≤ 16,5) ==")
mx = prob(1.5)
mx["materials"][0]["unit_weight_sat"] = 1.5
vx = rp.validate_probabilistic(mx)
for g in (16.5, 16.4, 17.0, 18.0):
    try:
        rp.apply_sample(mx, vx, np.array([g]))
        print(f"   γ = {g}: γsat → {rp.apply_sample(mx, vx, np.array([g]))['materials'][0]['unit_weight_sat']:.4g}")
    except rp.InvalidSample as e:
        print(f"   γ = {g}: InvalidSample({e}) → causa «{e.cause}»")
print("   fos_sample(γ = 16.4):", ev.fos_sample(mx, vx, np.array([16.4]), "bishop", surf))
rep = rp.probabilistic(mx, ev)
r = rep["reliability"]["results"][0]
print(f"   MC N = 400, sd 1,5: n_valid {r['n_valid']}, n_failed {r['n_failed']}, causas {r['failures']}, avisos {r['warnings']}")
assert r["n_failed"] > 0 and r["failures"] and r["failures"][0]["reason"] == "invalid_unit_weight_sat" and "probabilistic_failed_samples" in r["warnings"]
d = rp.draw_mc(vx, rp.correlation_matrix(vx, []), 400, 0)
print(f"   muestras con γ ≤ 16,5 en la malla: {int((d.X[:, 0] <= 16.5).sum())} (= n_failed)")
assert int((d.X[:, 0] <= 16.5).sum()) == r["n_failed"]

print()
print("== Taylor con γsat: el paso γ ± σ también desplaza γsat ==")
mt = prob(1.0)
mt["analysis"]["probabilistic"]["reliability"] = {"method": "taylor"}
rt = rp.probabilistic(mt, ev)["reliability"]["results"][0]
print(f"   β_LN {rt['beta']['lognormal']:.6f}; F± {rt['taylor']['terms'][0]['fos_plus']:.6f} / {rt['taylor']['terms'][0]['fos_minus']:.6f}")
ev.close()
