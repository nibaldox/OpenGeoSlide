"""s16 · Taylor es el método de Duncan (2000), evaluado en los valores del modelo, y lo dice (E19c.2, E19c.5; R-N-01, R-N-04, R-N-06).

La revisión RM2 (lente N) midió que Taylor informaba `fos.mean = F(valor del modelo)` como si fuera la media, y un Φ(−β) que con
truncamiento fuerte o una marginal asimétrica no se parece a la PoF (Su en [49, 51]: Φ(−β_N) = 0,578 con PoF exacta 1; uniforme
[0, 55] con valor 50: 0,550 contra 0,945; triangular: 0,563 contra 0,967). El método no cambia (V022a/b, V060b, V023 y V101 siguen
igual): cambia lo que se informa: el centro se llama `fos.at_model_values`, el aviso `taylor_not_at_mean` nombra las variables cuya
media o σ efectivas se apartan de lo que Taylor usa, y una evaluación fallida da `taylor_evaluation_failed` con su causa y cuál fue.

F se evalúa con el CLI v0.7.0 (`ref_prob.CliEvaluator`), sobre el modelo de la lente: la geometría de V001, Su = 50 y un círculo fijo,
en el que el FS de Bishop es lineal en Su (FS = k·Su, k = 0,0192398…): la media y la PoF exactas salen de la distribución."""
import json
import math
import os

from common import REPO, rp


def lens_model():
    with open(os.path.join(REPO, "verification", "cases", "V001.json")) as f:
        m = json.load(f)["model"]
    m["version"] = "0.9"
    m["materials"] = [dict(id="soil", name="soil", model="undrained", unit_weight=18.82, undrained_strength=50)]
    a = m["analysis"]
    a.pop("search", None)
    a["surface"] = dict(type="circle", xc=24.499, yc=50.278, r=35.906)
    a["methods"] = ["bishop"]
    a["tolerance"] = 1e-9
    return m


def with_variable(model, **var):
    m = json.loads(json.dumps(model))
    v = {"id": "su", "target": {"material": "soil", "param": "undrained_strength"}, "source": "prueba sintetica"}
    v.update(var)
    m["analysis"]["probabilistic"] = {"variables": [v], "reliability": {"method": "taylor"}}
    return m


def f_phi(x):
    return rp.ndtr_s(x)


ev = rp.CliEvaluator()
try:
    base = lens_model()
    model0 = with_variable(base, dist="normal", sd=10)
    f50 = ev.fos_sample(model0, rp.validate_probabilistic(model0), [50.0], "bishop", None)[0]
    assert f50 is not None
    k = f50 / 50.0
    print(f"FS = k·Su con k = {k:.12f} (círculo fijo de V001; Su = 50 da FS = {50 * k:.10f})")
    print()
    print("== Casos de la lente (Su = 50): lo que informa Taylor y la distribución exacta ==")
    print(f"   {'caso':<36} {'F(valores)':>10} {'σ_F':>8} {'β_N':>8} {'Φ(−β_N)':>8}   {'PoF exacta':>10} {'media exacta F':>14}   aviso (variables)")
    cases = [
        ("normal sd 10, truncada [49, 51]", dict(dist="normal", sd=10, min=49, max=51),
         lambda: (1.0, None)),
        ("uniforme [0, 55]", dict(dist="uniform", min=0, max=55),
         lambda: (min(1.0 / k, 55) / 55.0, k * 27.5)),
        ("triangular [0, 55], moda 50", dict(dist="triangular", min=0, max=55),
         lambda: (1.0 - (55 - 1.0 / k) ** 2 / (55.0 * 5.0), k * 35.0)),
        ("normal sd 10, sin truncar", dict(dist="normal", sd=10), lambda: (None, None)),
        ("lognormal sd 20", dict(dist="lognormal", sd=20), lambda: (None, None)),
    ]
    for name, var, exact in cases:
        rep = rp.probabilistic(with_variable(base, **var), ev)
        r = rep["reliability"]["results"][0]
        pof, mean_f = exact()
        warn = ",".join(w for w in r["warnings"] if w.startswith("taylor"))
        names = ",".join(f"{e['variable']} (μ {e['effective_mean']:.4g}, σ {e['effective_sd']:.4g})" for e in r["taylor"].get("not_at_mean", []))
        print(f"   {name:<36} {r['fos']['at_model_values']:>10.6f} {r['fos']['sd']:>8.5f} {r['beta']['normal']:>8.4f} {r['beta']['pof_normal']:>8.4f}   "
              f"{'—' if pof is None else format(pof, '.4f'):>10} {'—' if mean_f is None else format(mean_f, '.6f'):>14}   {warn} {names}")
        assert "fos" in r and "mean" not in r["fos"] and "fos_mean" not in r["taylor"]
        assert ("taylor_not_at_mean" in r["warnings"]) == (name in ("normal sd 10, truncada [49, 51]", "uniforme [0, 55]", "triangular [0, 55], moda 50"))

    print()
    print("== Las filas publicadas de Taylor: aviso, y β lognormal que no cambia con E19c ==")
    stems = [
        "V101__beta-taylor__bishop__arco41__hw",
        "V022a__beta-taylor__bishop__c37.369_42.429_27.429__pD",
        "V022b__beta-taylor__bishop__c40.256_29.437_24.437__pD",
        "V023__beta-taylor__spencer__c-2.00833_125.03841_167.5129__dun",
        "V060b__beta-taylor__bishop__c340.248_283.967_125.967__pD",
    ]
    for stem in stems:
        with open(os.path.join(REPO, "docs", "m2", "contrato", "c2", "filas", stem + ".json")) as f:
            model = json.load(f)["model"]
        rep = rp.probabilistic(model, ev)
        r = rep["reliability"]["results"][0]
        print(f"   {stem.split('__')[0]:<6} F(valores) {r['fos']['at_model_values']:.6f}  β_LN {r['beta']['lognormal']:.5f}  "
              f"{'taylor_not_at_mean' if 'taylor_not_at_mean' in r['warnings'] else 'sin aviso'}")
        for e in r["taylor"].get("not_at_mean", []):
            print(f"          {e['variable']}: media {e['effective_mean']:.5g} (valor del modelo {e['value']:.5g}), "
                  f"σ {e['effective_sd']:.5g} (nominal {e['sd']:.5g})")
        assert ("taylor_not_at_mean" in r["warnings"]) == stem.startswith("V060b")

    print()
    print("== Taylor con una evaluación fallida (γ normal con sd 15 y γsat = 10: el lado − da γsat < 0) ==")
    m = with_variable(base, dist="normal", sd=15)
    m["materials"][0]["unit_weight_sat"] = 10.0
    m["analysis"]["probabilistic"]["variables"][0] = {"id": "gamma", "target": {"material": "soil", "param": "unit_weight"},
                                                       "dist": "normal", "sd": 15}
    rep = rp.probabilistic(m, ev)
    r = rep["reliability"]["results"][0]
    print(json.dumps({k: r[k] for k in ("status", "message", "n_valid", "n_failed", "failures", "failed_evaluations")}, ensure_ascii=False, indent=1))
    assert r["message"] == "taylor_evaluation_failed" and "fos" not in r
finally:
    ev.close()
