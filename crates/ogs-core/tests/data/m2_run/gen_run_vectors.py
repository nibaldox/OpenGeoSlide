"""Genera `run_vectors.json`: el factor de seguridad de cada fila de una muestra, calculado por el CLI de la v0.7.0 a través de
`ref_prob.py` (`apply_sample` + `CliEvaluator.fos`), contra el que la prueba de `crates/ogs-core/src/prob/run.rs`
(`cross_check_*`) verifica `apply_sample`, `evaluate_sample` y `run_samples` del motor nuevo.

Esas muestras no vienen del generador: son filas fijas (`rng` de numpy con semilla) dentro del dominio de cada variable, de
modo que el cruce no depende del muestreo de M2-E1. Cada escenario es un modelo v0.9 (un caso de `verification/cases/` o de
`docs/m2/contrato/` con un bloque `probabilistic` agregado), sus filas `x` y, por método, la superficie del informe
determinista y el `F` (o la causa) de cada fila. Un `float` va como `"f64:<hex>"` (ver `gen_vectors.py`).

Uso (desde esta carpeta; el CLI de identidad es el de `ref_prob.OGS_CLI`):
    env -u PYTHONPATH -u PYTHONHOME PYTHONDONTWRITEBYTECODE=1 <python con numpy> gen_run_vectors.py
"""
import copy
import json
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, "..", "..", "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO, "docs", "m2", "contrato", "c1"))
import ref_prob as rp  # noqa: E402


def enc(o):
    if isinstance(o, (bool, str)) or o is None:
        return o
    if isinstance(o, (int, np.integer)):
        return int(o)
    if isinstance(o, (float, np.floating)):
        return "f64:" + struct.pack(">d", float(o)).hex()
    if isinstance(o, np.ndarray):
        return [enc(v) for v in o.tolist()]
    if isinstance(o, (list, tuple)):
        return [enc(v) for v in o]
    if isinstance(o, dict):
        return {k: enc(v) for k, v in o.items()}
    raise TypeError(type(o))



SENS_POINTS, SENS_SPAN = 7, 1.7


def sens_ref(model, vars_, surfaces, ev):
    """La sensibilidad de la referencia (7 puntos, ±1,7 sd) en la superficie fija de cada método."""
    out = []
    for method, surface, _ in surfaces:
        rows_ = rp.sensitivity(model, vars_, method, surface, ev, SENS_POINTS, SENS_SPAN)
        out.append({"method": method, "variables": [
            {"variable": r["variable"], "values": enc(r["values"]), "fos": enc(r["fos"]), "failure": r["failure"],
             "fos_at_low": enc(r["fos_at_low"]), "fos_at_high": enc(r["fos_at_high"]), "swing": enc(r["swing"])}
            for r in rows_]})
    return out


def load_case(name):
    return json.load(open(os.path.join(REPO, "verification", "cases", name + ".json")))["model"]


def variables_for(model, kinds):
    """Variables del bloque para el modelo: c, φ, γ de cada material Mohr-Coulomb, Su de cada `undrained`, la napa y kh."""
    out = []
    S = lambda i, t, d, **kw: {"id": i, "target": t, "dist": d, "source": "cruce con la v0.7.0", **kw}
    for m in model["materials"]:
        mid = m["id"]
        if m["model"] == "mohr_coulomb":
            c, phi, g = m.get("cohesion") or 0.0, m.get("friction_angle") or 0.0, m["unit_weight"]
            if "c" in kinds:
                out.append(S(f"c_{mid}", {"material": mid, "param": "cohesion"}, "normal", sd=max(0.1 * c, 1.0)))
            if "phi" in kinds:
                out.append(S(f"phi_{mid}", {"material": mid, "param": "friction_angle"}, "lognormal" if phi > 0 else "normal",
                             sd=max(0.08 * phi, 1.0)))
            # E19a.3: con `unit_weight_sat` el motor nuevo desplaza γsat y la referencia (v0.7.0) no: el cruce no la usa ahí.
            if "gamma" in kinds and m.get("unit_weight_sat") is None:
                out.append(S(f"g_{mid}", {"material": mid, "param": "unit_weight"}, "normal", sd=0.05 * g))
        elif m["model"] == "undrained" and "su" in kinds:
            out.append(S(f"su_{mid}", {"material": mid, "param": "undrained_strength"}, "normal",
                         sd=0.1 * m["undrained_strength"]))
    wl = (model.get("water") or {}).get("piezometric_line")
    if wl and "napa" in kinds:
        out.append(S("napa", {"water": "piezometric_shift"}, "uniform", min=-1.0, max=1.0))
    seis = model["analysis"].get("seismic")
    if seis is not None and "kh" in kinds:
        kh = seis.get("kh", 0.0)
        out.append(S("kh", {"seismic": "kh"}, "triangular", min=0.0, max=2.0 * kh + 0.05))
    return out


def rows(vars_, n, rng):
    """Fila 0 en la media, fila 1 en el extremo inferior de la ventana, fila 2 en el superior y n − 3 al azar dentro."""
    lo = np.array([max(v.a, v.value - 2.5 * v.sd) if v.dist in ("normal", "lognormal") else max(v.a, v.min_in) for v in vars_])
    hi = np.array([min(v.b, v.value + 2.5 * v.sd) if v.dist in ("normal", "lognormal") else min(v.b, v.max_in) for v in vars_])
    mean = np.array([v.value for v in vars_])
    X = np.vstack([mean, lo, hi, lo + rng.random((n - 3, len(vars_))) * (hi - lo)])
    return X


def scenario(name, model, kinds, methods=None, n=40, search_per_sample=False, seed=7):
    model = copy.deepcopy(model)
    model["version"] = "0.9"
    if methods:
        model["analysis"]["methods"] = methods
    model["analysis"]["probabilistic"] = {"variables": variables_for(model, kinds),
                                          "reliability": {"method": "monte_carlo", "samples": 100, "seed": 0}}
    vars_ = rp.validate_probabilistic(model)
    X = rows(vars_, n, np.random.default_rng(seed))
    return evaluate(name, model, vars_, X, n, search_per_sample)


def evaluate(name, model, vars_, X, n, search_per_sample):
    ev = rp.CliEvaluator()
    res = []
    surfaces = rp.fixed_surfaces(model, ev)
    for method, surface, _ in surfaces:
        F, why = rp.run_samples(model, vars_, X, method, None if search_per_sample else surface, ev)
        res.append({"method": method, "surface": surface, "f": enc([None if np.isnan(f) else float(f) for f in F]), "causes": why})
    sens = None if search_per_sample else sens_ref(model, vars_, surfaces, ev)
    ev.close()
    ok = sum(1 for r in res for f in r["f"] if f is not None)
    bad = sum(1 for r in res for f in r["f"] if f is None)
    print(f"  {name:<28} {len(vars_)} variables, {n} filas, métodos {[r['method'] for r in res]}: {ok} válidas, {bad} fallidas")
    return {"name": name, "search_per_sample": search_per_sample, "model": model, "x": enc(X), "results": res,
            "sensitivity": sens, "sensitivity_points": SENS_POINTS, "sensitivity_span_sd": SENS_SPAN}


def rajo():
    m = json.load(open(os.path.join(REPO, "examples", "rajo_estratificado.ogs.json")))
    xs = [p[0] for r in m["regions"] for p in r["polygon"]]
    ys = [p[1] for r in m["regions"] for p in r["polygon"]]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    m["water"] = {"piezometric_line": [[x0, y0 + 0.75 * (y1 - y0)], [x1, y0 + 0.75 * (y1 - y0)]]}  # y = 62,5, como s11
    m["analysis"]["seismic"] = {"kh": 0.01, "kv": 0.0}
    m["version"] = "0.9"
    S = lambda i, t, d, **kw: {"id": i, "target": t, "dist": d, "source": "sonda s11", **kw}
    m["analysis"]["probabilistic"] = {"variables": [
        S("gsi", {"material": "macizo", "param": "gsi"}, "normal", sd=5.0),
        S("mi", {"material": "macizo", "param": "mi"}, "lognormal", sd=2.4),
        S("ucs", {"material": "macizo", "param": "ucs"}, "lognormal", sd=9000.0),
        S("D", {"material": "macizo", "param": "disturbance"}, "uniform", min=0.5, max=0.9),
        S("gamma", {"material": "macizo", "param": "unit_weight"}, "normal", sd=1.0),
        S("napa", {"water": "piezometric_shift"}, "uniform", min=-15.0, max=15.0),
        S("kh", {"seismic": "kh"}, "triangular", min=0.0, max=0.03)],
        "correlations": [{"a": "gsi", "b": "mi", "rho": 0.4}],
        "reliability": {"method": "monte_carlo", "samples": 100, "seed": 0}}
    return m


def with_given_block(name, model, n, search_per_sample=False, seed=11):
    """Escenario con el bloque que el modelo ya trae (s11, V101)."""
    model = copy.deepcopy(model)
    vars_ = rp.validate_probabilistic(model)
    X = rows(vars_, n, np.random.default_rng(seed))
    return evaluate(name, model, vars_, X, n, search_per_sample)


v101_row = json.load(open(os.path.join(REPO, "docs", "m2", "contrato", "c2", "filas",
                                       "V101__beta-taylor__bishop__arco41__hw.json")))["model"]
v101_row["analysis"]["methods"] = ["bishop", "spencer", "janbu_simplified", "janbu_corrected", "morgenstern_price"]
v101_search = json.load(open(os.path.join(REPO, "docs", "m2", "contrato", "c1", "sondas", "s07_v101.model.ogs.json")))

print("escenarios:")
out = [
    with_given_block("v101_fijo_5_metodos", v101_row, 40),
    with_given_block("s11_rajo_hoek_brown_napa_kh", rajo(), 60),
    with_given_block("v101_busqueda_por_muestra", v101_search, 8, search_per_sample=True),
    scenario("rocplane_r1_polilinea_grieta", load_case("ROCPLANE-R1"), {"c", "phi", "gamma", "napa", "kh"}),
    scenario("v014_polilinea_refuerzos", load_case("V014"), {"c", "phi", "gamma"}),
    scenario("v066b_refuerzos_spencer", load_case("V066b"), {"c", "phi", "gamma"}),
    scenario("v048_busqueda_grieta", load_case("V048"), {"c", "phi", "gamma"}),
    scenario("v072b_busqueda_grieta_napa", load_case("V072b"), {"c", "phi", "gamma", "napa"}),
    scenario("v086c_su_grieta", load_case("V086c"), {"c", "phi", "gamma", "su"}),
    scenario("v050a_polilinea_agua", load_case("V050a"), {"c", "phi", "gamma", "napa"}),
    scenario("v048_busqueda_por_muestra_grieta", load_case("V048"), {"c", "phi"}, methods=["bishop"], n=6, search_per_sample=True),
]
with open(os.path.join(HERE, "run_vectors.json"), "w") as fh:
    json.dump(out, fh, separators=(",", ":"))
    fh.write("\n")
print("run_vectors.json escrito")
