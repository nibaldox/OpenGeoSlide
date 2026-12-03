"""Utilidades de las sondas de M2-C1. Correr todo con
`env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python sNN_*.py > sNN_*.out.txt` desde esta carpeta."""
import copy
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import ref_prob as rp  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", "..", ".."))


def v101_model():
    """V101 (verification/cases/V101.json, clave `model`), tal cual: version 0.1 y búsqueda circular con Bishop."""
    with open(os.path.join(REPO, "verification", "cases", "V101.json")) as f:
        return json.load(f)["model"]


# La especificación de incertidumbre del caso A de X48 §6.1 (la «fila de X48»): c, φ y γ lognormales con COV 0,20, 0,10 y
# 0,05 sobre las medias del modelo (18 kPa, 30°, 18 kN/m³), y ρ(c, φ) = −0,5 en puntajes normales.
def v101_prob(reliability, sensitivity=None, case="A"):
    cov = {"A": (0.20, 0.10, 0.05), "B": (0.40, 0.20, 0.10)}[case]
    m = v101_model()
    m["version"] = "0.9"
    prob = {
        "variables": [
            {"id": "c", "target": {"material": "soil", "param": "cohesion"}, "dist": "lognormal",
             "sd": round(18.0 * cov[0], 12), "source": "X48 §6.1, caso " + case},
            {"id": "phi", "target": {"material": "soil", "param": "friction_angle"}, "dist": "lognormal",
             "sd": round(30.0 * cov[1], 12), "source": "X48 §6.1, caso " + case},
            {"id": "gamma", "target": {"material": "soil", "param": "unit_weight"}, "dist": "lognormal",
             "sd": round(18.0 * cov[2], 12), "source": "X48 §6.1, caso " + case},
        ],
        "correlations": [{"a": "c", "b": "phi", "rho": -0.5}],
        "reliability": reliability,
    }
    if sensitivity is not None:
        prob["sensitivity"] = sensitivity
    m["analysis"]["probabilistic"] = prob
    return m


def synthetic_model(extra_materials=(), **kw):
    """Modelo mínimo (un talud) con un material mohr_coulomb 'm' (c 20, φ 30, γ 18, ru 0,1), una piezométrica y kh = 0,05, para
    probar el muestreo y la validación sin el motor. La geometría es la de V101."""
    m = v101_model()
    m["version"] = "0.9"
    mat = m["materials"][0]
    mat.update({"id": "m", "cohesion": 20.0, "friction_angle": 30.0, "unit_weight": 18.0, "ru": 0.1})
    for r in m["regions"]:
        r["material"] = "m"
    m["water"] = {"piezometric_line": [[0.0, 3.0], [20.0, 3.0]]}
    m["analysis"]["seismic"] = {"kh": 0.05, "kv": 0.0}
    m["analysis"].update(kw)
    return m


def prob_of(model, **spec):
    m = copy.deepcopy(model)
    m["analysis"]["probabilistic"] = spec
    return m


def center(fos):
    """El centro del FS de un método: la media en Monte Carlo y LHS (`fos.mean`); en Taylor (E19c.2) no es una media sino F en los
    valores del modelo (`fos.at_model_values`)."""
    return fos["mean"] if "mean" in fos else fos["at_model_values"]


def center_name(fos):
    return "media" if "mean" in fos else "F(valores del modelo)"
