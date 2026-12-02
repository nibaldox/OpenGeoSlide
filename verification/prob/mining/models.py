"""Los modelos sintéticos de minería de la batería probabilística de M2 (F9.9, pata 3): un rajo con macizo Hoek-Brown, napa y `kh`, un
botadero Mohr-Coulomb con c y φ correlacionados y un relave con Su y gradiente de Su.

Son valores típicos, sin mina real detrás (no hay valor publicado). Cada modelo es un talud de una sola superficie circular fija (la crítica
de Bishop con el modelo en la media, calculada con el CLI v0.7.0 sobre el documento determinista) evaluada con Bishop y con Spencer, de modo
que las muestras se comparan sobre la misma superficie en el motor, en `ref_prob.py` y en el oráculo. Las variables son solo las que el
oráculo cSlope sabe variar (campos del modelo del material, normal y lognormal): la napa y `kh` del rajo son valores fijos del documento.
Los parámetros se eligieron para que el FS en la media quede entre 1,15 y 1,45 y la PoF entre 1 % y 30 % con las sd de abajo (probadas con
el CLI); ninguna variable tiene masa fuera de su dominio mayor que 1e-4, de modo que la CDF exacta de F9.2 y el rechazo de cSlope dan la
misma ley (E19a.4 no interviene).

`variables_oraculo(model)` devuelve las variables del bloque con el formato de `analyse_reliability` del WASM de cSlope.
"""
from __future__ import annotations

import copy
import math

SEARCH = {"type": "circular_entry_exit", "n_entry": 20, "n_exit": 20, "n_radius": 20, "max_radius_factor": 5.0, "refine": True}
RELIABILITY_MC = {"method": "monte_carlo", "samples": 10000, "seed": 0, "mode": "fixed_surface", "store_samples": False}
RELIABILITY_TAYLOR = {"method": "taylor", "mode": "fixed_surface"}


def _base(model_id: str, title: str, notes: str, materials: list, regions: list, analysis: dict, **extra) -> dict:
    return {
        "format": "opengeoslide",
        "version": "0.8",
        "meta": {"id": model_id, "title": title, "notes": notes},
        "units": "SI",
        "materials": materials,
        "regions": regions,
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop", "spencer"], "slices": 50, "tolerance": 1e-5, "max_iterations": 500, "min_m_alpha": 0.2,
                     "search": copy.deepcopy(SEARCH), **analysis},
        **extra,
    }


def rajo_hoek_brown() -> dict:
    """Pared de rajo de 100 m (55° global) en un macizo Hoek-Brown (σci 50 MPa, GSI 45, mi 11, D 0,8) con una napa que sube hacia la cresta y
    `kh` = 0,05. Desliza hacia −x. Solo Bishop: con Spencer sobre esta pared el motor no converge (`no_lambda_root`, la guarda de admisibilidad
    `m_α` de E11b; X51) en 1,4 % de las muestras con el círculo de Bishop y en 4,1 % con el de Spencer, y el oráculo sí converge, de modo que la
    PoF de los dos no se refiere a las mismas muestras; la variante de napa y kh (`MIN-rajo-napa-kh-lhs`, solo identidad) conserva Spencer para
    ejercitar el conteo de fallidas por causa, las cotas de la PoF y `failures_seen_by` (E19b)."""
    top = 65
    return _base(
        "rajo_hoek_brown", "Rajo con macizo Hoek-Brown, napa y kh (batería probabilística M2)",
        "Sintético, sin valor publicado. Pared de 100 m a 57° global, macizo Hoek-Brown (σci 50 MPa, GSI 45, mi 11, D 0,8, γ 26), piezométrica "
        "que sube desde y = −8 hasta y = 55 en la cresta y kh = 0,05. Variables: GSI, mi, σci, D y γ.",
        [{"id": "macizo", "name": "Macizo Hoek-Brown", "model": "hoek_brown", "unit_weight": 26.0, "unit_weight_sat": None,
          "ucs": 50000.0, "gsi": 45.0, "mi": 11.0, "disturbance": 0.8}],
        [{"material": "macizo", "polygon": [[-100, -50], [-100, 0], [0, 0], [top, 100], [250, 100], [250, -50]]}],
        {"methods": ["bishop"], "seismic": {"kh": 0.05, "kv": 0.0}},
        water={"piezometric_line": [[-100, -8], [0, -3], [top, 55], [250, 75]]},
    )


def botadero_mohr_coulomb() -> dict:
    """Botadero de 40 m a 36° sobre una fundación competente; el material del botadero tiene c y φ correlacionados."""
    run = round(40.0 / math.tan(math.radians(36.0)), 4)
    return _base(
        "botadero_mohr_coulomb", "Botadero Mohr-Coulomb con c y φ correlacionados (batería probabilística M2)",
        "Sintético, sin valor publicado. Botadero de 40 m a 36° (γ 19, c 10 kPa, φ 33°) sobre una fundación competente (c 150 kPa, φ 40°). "
        "Variables: c, φ y γ del botadero, con ρ(c, φ) = −0,5.",
        [{"id": "botadero", "name": "Material de botadero", "model": "mohr_coulomb", "unit_weight": 19.0, "unit_weight_sat": None,
          "cohesion": 10.0, "friction_angle": 33.0, "ru": 0.0},
         {"id": "base", "name": "Fundación competente", "model": "mohr_coulomb", "unit_weight": 24.0, "unit_weight_sat": None,
          "cohesion": 150.0, "friction_angle": 40.0}],
        [{"material": "base", "polygon": [[-100, -40], [-100, 0], [250, 0], [250, -40]]},
         {"material": "botadero", "polygon": [[0, 0], [run, 40], [250, 40], [250, 0]]}],
        {},
    )


def relave_su() -> dict:
    """Talud de relave (15 m, 2,5H:1V) con Su que crece con la profundidad bajo la cresta (cota de referencia y = 15) sobre una fundación firme."""
    return _base(
        "relave_su_gradiente", "Relave con Su y gradiente de Su (batería probabilística M2)",
        "Sintético, sin valor publicado. Talud de relave de 15 m a 2,5H:1V, Su = 15 kPa en la cota de la cresta (y = 15) y +1,5 kPa por metro de "
        "profundidad, γ 16, sobre una fundación firme. Variables: Su, gradiente de Su y γ, con ρ(Su, gradiente) = 0,5.",
        [{"id": "relave", "name": "Relave", "model": "undrained", "unit_weight": 16.0, "unit_weight_sat": None,
          "undrained_strength": 15.0, "strength_datum": 15.0, "strength_gradient": 1.5},
         {"id": "base", "name": "Fundación competente", "model": "mohr_coulomb", "unit_weight": 22.0, "unit_weight_sat": None,
          "cohesion": 120.0, "friction_angle": 38.0}],
        [{"material": "base", "polygon": [[-100, -20], [-100, 0], [200, 0], [200, -20]]},
         {"material": "relave", "polygon": [[0, 0], [37.5, 15], [200, 15], [200, 0]]}],
        {},
    )


def _var(vid: str, material: str, param: str, dist: str, sd: float, source: str, **kw) -> dict:
    return {"id": vid, "target": {"material": material, "param": param}, "dist": dist, "sd": sd, "source": source, **kw}


SRC = "batería sintética de minería M2-V1 (sin valor publicado)"


def variables(model_id: str) -> tuple[list, list]:
    """(variables, correlaciones) del modelo, sin el bloque de confiabilidad."""
    if model_id == "rajo_hoek_brown":
        return ([
            _var("gsi", "macizo", "gsi", "normal", 5.0, SRC),
            _var("mi", "macizo", "mi", "lognormal", 2.2, SRC),
            _var("ucs", "macizo", "ucs", "lognormal", 10000.0, SRC),
            _var("disturbance", "macizo", "disturbance", "normal", 0.05, SRC, max=1.0),
            _var("gamma", "macizo", "unit_weight", "normal", 1.0, SRC),
        ], [{"a": "gsi", "b": "mi", "rho": 0.4}])
    if model_id == "botadero_mohr_coulomb":
        return ([
            _var("c", "botadero", "cohesion", "normal", 2.0, SRC),
            _var("phi", "botadero", "friction_angle", "normal", 2.5, SRC),
            _var("gamma", "botadero", "unit_weight", "normal", 0.8, SRC),
        ], [{"a": "c", "b": "phi", "rho": -0.5}])
    if model_id == "relave_su_gradiente":
        return ([
            _var("su", "relave", "undrained_strength", "normal", 3.0, SRC),
            _var("gradiente", "relave", "strength_gradient", "normal", 0.4, SRC),
            _var("gamma", "relave", "unit_weight", "normal", 0.5, SRC),
        ], [{"a": "su", "b": "gradiente", "rho": 0.5}])
    raise KeyError(model_id)


MODELS = {"rajo_hoek_brown": rajo_hoek_brown, "botadero_mohr_coulomb": botadero_mohr_coulomb, "relave_su_gradiente": relave_su}

# Campo del material de ogs -> campo del modelo de material de cSlope (`reliability.rs`, `model_value`)
CSLOPE_FIELD = {
    "unit_weight": "unitWeight", "cohesion": "cohesion", "friction_angle": "frictionAngle",
    "undrained_strength": "undrainedShearStrength", "strength_gradient": "suRateOfChange",
    "ucs": "ucs", "gsi": "gsi", "mi": "mi", "disturbance": "disturbance",
}


def variables_oraculo(model: dict, vars_) -> list[dict]:
    """Las variables del bloque como las lee `analyse_reliability` del WASM de cSlope: índice de material (en el orden del documento),
    campo, sd, distribución y, cuando la ventana efectiva de ogs (dominio ∩ [min, max]) es finita y no es el 0 abierto, `min` y `max`
    iguales, de modo que ambos motores truncan igual (la masa recortada es < 1e-4 en todas)."""
    ids = [m["id"] for m in model["materials"]]
    out = []
    for v in vars_:
        o = {"material": ids.index(v.target["material"]), "field": CSLOPE_FIELD[v.param], "sd": v.sd_in}
        if v.dist == "lognormal":
            o["distribution"] = "lognormal"
        if math.isfinite(v.a) and v.a > 1e-300:
            o["min"] = v.a
        if math.isfinite(v.b):
            o["max"] = v.b
        out.append(o)
    return out
