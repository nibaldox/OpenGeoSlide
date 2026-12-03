"""s12 · E19a.2: `strength_gradient` de `undrained` como parámetro de variable (dominio sin restricción de signo), sobre la fila V023
(`c2/filas/V023__beta-taylor…`, Duncan 2000: γ y gradiente de Su, Taylor con Spencer sobre el círculo de la fila).
Comprueba: validación (E-07 con diez parámetros, E-08, E-12 con lognormal), ventana sin truncar, aplicación de la muestra al campo,
muestras con gradiente negativo (permitidas, el CLI las evalúa), Taylor con el CLI frente a `taylor_ogs` de la fila."""
import copy
import glob
import json
import math
import os

import numpy as np
from common import REPO, rp

row = json.load(open(glob.glob(os.path.join(REPO, "docs/m2/contrato/c2/filas/V023__beta-taylor__*.json"))[0]))
m = row["model"]
mat = m["materials"][0]
print(f"V023: material {mat['id']} ({mat['model']}), γ {mat['unit_weight']}, Su en la cota {mat['strength_datum']} = {mat['undrained_strength']}, gradiente {mat['strength_gradient']}")
vars_ = rp.validate_probabilistic(m)
g = vars_[1]
em, es = g.effective_moments()
print(f"variable {g.id}: param {g.param}, dist {g.dist}, valor {g.value}, sd {g.sd}, ventana [{g.a}, {g.b}], masa recortada {g.lost:g}, efectivas {em} / {es}")
assert g.param == "strength_gradient" and g.a == -math.inf and g.b == math.inf and g.lost == 0.0 and (em, es) == (g.value, g.sd)
print("MATERIAL_PARAMS:", ", ".join(rp.MATERIAL_PARAMS), f"({len(rp.MATERIAL_PARAMS)})")
assert len(rp.MATERIAL_PARAMS) == 10
print("DOMAINS['strength_gradient']:", rp.DOMAINS["strength_gradient"])

print()
print("== errores (texto exacto) ==")


def err(mm):
    try:
        rp.validate_probabilistic(mm)
        return "(sin error)"
    except rp.InvalidModel as e:
        return str(e)


def with_var(mm, **kw):
    mm = copy.deepcopy(mm)
    v = mm["analysis"]["probabilistic"]["variables"][1]
    v.update(kw)
    return mm


print("E-07 (strength_datum, fuera de alcance):", err(with_var(m, target={"material": mat["id"], "param": "strength_datum"})))
from common import synthetic_model  # noqa: E402
mm = synthetic_model()
mm["analysis"]["probabilistic"] = {"variables": [{"id": "x", "target": {"material": "m", "param": "strength_gradient"}, "dist": "normal", "sd": 1.0}],
                                   "reliability": {"method": "monte_carlo"}}
print("E-08 (mohr_coulomb con strength_gradient):", err(mm))
neg = copy.deepcopy(m)
neg["materials"][0]["strength_gradient"] = -0.5
print("E-12 (lognormal con gradiente −0,5):", err(with_var(neg, dist="lognormal", sd=0.1)))
print("normal con gradiente −0,5 (válido, sin restricción de signo):", err(with_var(neg)))
print("lognormal con gradiente 1,539 (válido):", err(with_var(m, dist="lognormal")))
print("min explícito 1,2 (se respeta):", end=" ")
vv = rp.validate_probabilistic(with_var(m, min=1.2))[1]
print(f"ventana [{vv.a}, {vv.b}], masa recortada {vv.lost:.3e}")

print()
print("== apply_sample ==")
x = np.array([v.value for v in vars_])
x[1] = 1.8
sm = rp.apply_sample(m, vars_, x)
print("strength_gradient:", mat["strength_gradient"], "→", sm["materials"][0]["strength_gradient"], "; undrained_strength y strength_datum intactos:",
      (sm["materials"][0]["undrained_strength"], sm["materials"][0]["strength_datum"]) == (mat["undrained_strength"], mat["strength_datum"]))
ev = rp.CliEvaluator()
print("F con gradiente 1,8 sobre el círculo de la fila:", ev.fos_sample(m, vars_, x, "spencer", row["model"]["analysis"]["surface"]))
for gv in (0.0, -0.4):
    x[1] = gv
    print(f"F con gradiente {gv:+}:", ev.fos_sample(m, vars_, x, "spencer", row["model"]["analysis"]["surface"]))

print()
print("== muestreo: el gradiente no se trunca, puede ser negativo (sd 1,2 sobre 1,539: P(< 0) = Φ(−1,283)) ==")
big = with_var(m, sd=1.2)
vb = rp.validate_probabilistic(big)
R = rp.correlation_matrix(vb, [])
d = rp.draw_mc(vb, R, 200_000, 0)
neg_frac = float((d.X[:, 1] < 0).mean())
th = rp.ndtr_s(-1.53946 / 1.2)
print(f"fracción negativa {neg_frac:.5f} contra {th:.5f} (3 SE = {3 * math.sqrt(th * (1 - th) / 200_000):.5f}); media {d.X[:, 1].mean():.4f} sd {d.X[:, 1].std(ddof=1):.4f}")
assert abs(neg_frac - th) < 3 * math.sqrt(th * (1 - th) / 200_000)

print()
print("== Taylor con el CLI frente a la fila ==")
rep = rp.probabilistic(m, ev)
r = rep["reliability"]["results"][0]
t = row["taylor_ogs"]
print(f"F(valores del modelo) {r['fos']['at_model_values']:.6f} (fila {t['fos_media']:.6f})  σ_F {r['fos']['sd']:.6f} (fila {t['sd_fos']:.6f})  β_LN {r['beta']['lognormal']:.6f} (fila {t['beta_lognormal']:.6f})  Φ(−β_LN) {r['beta']['pof_lognormal']:.6f} (fila {t['pof_lognormal']:.6f})")
for tt in r["taylor"]["terms"]:
    print(f"   {tt['variable']:<42} F− {tt['fos_minus']:.6f}  F+ {tt['fos_plus']:.6f}  ΔF/2 {tt['half_delta']:+.6f}")
assert abs(r["beta"]["lognormal"] - t["beta_lognormal"]) < 1e-9
ev.close()
