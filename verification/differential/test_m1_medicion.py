"""Medición de la batería M1 (E18l §4, E18m §1): rampa, borde, cierre del oráculo y muestreo de Barton-Bandis.

- Rampa (E18m §1): la clasificación se mira sobre las dovelas reales de cSlope, después del cálculo. Una dovela en la
  rampa (más de 1e-4° de sus bordes) hace la referencia «no concluyente»; en el borde, se informa y no cambia nada.
- Cierre (E18l §4c): en la superficie fija con ley no lineal, el cierre por dovela de cSlope es ≤ 1e-3; por encima,
  «referencia no concluyente».
- Muestreo (E18l §4d): en las σ′n de las dovelas del lazo de ogs, el error del muestreo de Barton-Bandis es ≤ 0,02 %.
"""
from __future__ import annotations

import importlib.util
import math
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / "harness"), str(HERE)]

import build_m1  # noqa: E402
from to_cslope import Conversion, UnsupportedModel, base_in_ramp, modifier_ramps, ogs_to_cslope  # noqa: E402

spec = importlib.util.spec_from_file_location("differential_run", HERE / "run.py")
run = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run)  # type: ignore[union-attr]
medicion = run.m1_medicion
from test_m1 import engine  # noqa: E402,F401  (fixture: ogs binary or skip with its reason)

BB_SAMPLING_MAX_REL = 2e-4   # E18l §4d: ≤ 0,02 %

# E18l §4a, E18m §1: el modelo de la lente A (`step_44.999`), con la junta con escalón a = b = 44,999.
LENTE_A_STEP = {"format": "opengeoslide", "version": "0.8", "units": "SI",
                "materials": [{"id": "r", "name": "R", "model": "mohr_coulomb", "unit_weight": 19, "cohesion": 20,
                               "friction_angle": 40,
                               "joints": [{"dip": 45, "dip_direction": "right", "a": 44.999, "b": 44.999,
                                           "strength": {"model": "mohr_coulomb", "cohesion": 10, "friction_angle": 20}}]}],
                "regions": [{"material": "r", "polygon": [[0, 0], [0, 15], [15, 15], [35, 5], [50, 5], [50, 0]]}],
                "slope": {"direction": "left_to_right"},
                "analysis": {"methods": ["spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected"],
                             "slices": 40, "tolerance": 1e-07, "max_iterations": 1000,
                             "surface": {"type": "polyline", "points": [[12, 15], [19, 9], [25, 4], [30, 4], [38, 5]]}}}


def _battery():
    """(clave, tipo, clasificación) de cada check de la batería M1, con cSlope."""
    cslope = pytest.importorskip("cslope")
    cases = [{"id": m["meta"]["id"], "title": m["meta"]["title"], "model": m} for m in build_m1.models()]
    out = []
    for case, method, kind in run.m1_plan(cases):
        check = {"method": method, "kind": kind}
        conv = ogs_to_cslope(case["model"], check)
        cs = run.run_cslope(cslope, conv.document)
        out.append((f"{case['id']}-{method}-{kind}", case, check, medicion.classify(conv, case["model"], check, cs)))
    return out


# ------------------------------------------------------------------------------------------ (a) la rampa

def test_m1_ramp_intervals_of_the_step_window_of_lente_a():
    """Los dos rampas de la ventana de `step_44.999` (f = 1 en la meseta, 0,01° de rampa): (−0,009; 0,001) y (89,999; 90,009)."""
    conv = ogs_to_cslope(LENTE_A_STEP, {"method": "spencer", "kind": "fixed"})
    (lo, hi) = conv.joint_ramps["r"]
    assert lo == pytest.approx((-0.009, 0.001), abs=1e-12)
    assert hi == pytest.approx((89.999, 90.009), abs=1e-12)
    assert modifier_ramps([[0.0, 1.0], [1.0, 1.0], [2.0, 1.0]]) == []        # sin rampa: solo meseta


def test_m1_base_classification_against_a_ramp():
    """Dentro de la rampa (más de 1e-4° de los bordes): «ramp»; a menos de 1e-4° de un borde: «edge»; fuera: None."""
    ramps = [(-0.009, 0.001)]
    assert base_in_ramp(0.0, ramps) == "ramp"
    assert base_in_ramp(-0.00895, ramps) == "edge"          # 5e-5° del borde inferior
    assert base_in_ramp(0.00095, ramps) == "edge"           # 5e-5° del borde superior
    assert base_in_ramp(0.0005, ramps) == "ramp"            # 5e-4° de cada borde
    assert base_in_ramp(0.001, ramps) == "edge"             # el borde mismo, en el lado de la meseta
    assert base_in_ramp(40.6, ramps) is None
    assert base_in_ramp(-0.0095, ramps) is None             # fuera de la rampa y de su franja de borde


def test_m1_lente_a_step_44999_fixed_surface_is_not_refused_and_is_inconclusive():
    """E18m §1, con el valor de la lente A: no se rechaza antes de convertir; cSlope tiene dovelas con la base en la rampa
    de (−0,009; 0,001), y el check queda «referencia no concluyente». (E18m cita α = 45° y (44,999; 45,009); el modelo real
    da α = 0° y la rampa (−0,009; 0,001), 1e-3° del borde superior. Se mide sobre las dovelas, no sobre la cita.)"""
    cslope = pytest.importorskip("cslope")
    check = {"method": "spencer", "kind": "fixed"}
    conv = ogs_to_cslope(LENTE_A_STEP, check)                      # no debe lanzar UnsupportedModel
    cs = run.run_cslope(cslope, conv.document)
    assert cs["fos"] is not None and cs["error"] is None
    c = medicion.classify(conv, LENTE_A_STEP, check, cs)
    assert c["ramp"], "ninguna dovela de cSlope en la rampa"
    assert all(name == "r" and a == pytest.approx(0.0, abs=1e-9) for name, a in c["ramp"])
    assert c["reason"] is not None and c["reason"].startswith("referencia no concluyente")


def test_m1_battery_has_no_base_in_a_ramp_and_reports_its_edges(capsys):
    """E18m §1: 0 dovelas en la rampa en todos los checks de la batería. Las dovelas en el borde se informan por check."""
    rows = _battery()
    inside = {key: c["ramp"] for key, _, _, c in rows if c["ramp"]}
    assert inside == {}, f"bases en la rampa: {inside}"
    with capsys.disabled():
        for key, _, _, c in rows:
            if c["edge"]:
                print(f"\n{key}: dovelas en el borde {[(n, round(a, 7)) for n, a in c['edge']]}")
    assert not [key for key, _, _, c in rows if c["reason"]]


# --------------------------------------------------------------------------------------- (c) el cierre

def test_m1_battery_fixed_closure_is_within_1e3_and_reports_its_maximum(capsys):
    """E18l §4c: en los checks de superficie fija con ley no lineal, el cierre de cSlope por dovela ≤ 1e-3; se informa el mayor."""
    rows = _battery()
    worst = []
    for key, case, check, c in rows:
        cl = c["closure"]
        if cl is None or cl["max"] is None:
            continue
        worst.append((cl["max"]["rel"], key, cl["max"]["material"], cl["rows"], cl["tension"]))
        assert cl["max"]["rel"] <= medicion.CLOSURE_MAX_REL, f"{key}: cierre {cl['max']['rel']:.3e}"
    assert worst, "ningún check de superficie fija con ley no lineal"
    with capsys.disabled():
        for rel, key, mat, n, tension in sorted(worst, reverse=True)[:5]:
            print(f"\n{key}: cierre {rel:.3e} (material {mat}), dovelas {n}, en tracción {tension}")


def test_m1_closure_above_1e3_is_inconclusive():
    """E18l §4c: un cierre de 3e-3 (τ = 5, c + σ′n·tan φ = 5,015) hace la referencia no concluyente; uno exacto, no."""
    model = {"materials": [{"id": "banda", "model": "shear_normal", "unit_weight": 20,
                            "strength_curve": [[0.0, 0.0], [100.0, 50.0]]}]}
    phi_exact = math.degrees(math.atan(0.5))
    model_slice = lambda phi: {"baseMaterial": {"name": "banda"}, "normalForce": 10.0, "baseLength": 1.0,  # noqa: E731
                               "cohesion": 0.0, "frictionAngle": phi, "alpha": 0.0}
    exact = medicion.classify(Conversion(document={}), model, {"method": "spencer", "kind": "fixed"},
                              {"fos": 1.0, "slices": [model_slice(phi_exact)]})
    assert exact["closure"]["max"]["rel"] < 1e-12 and exact["reason"] is None
    off = medicion.classify(Conversion(document={}), model, {"method": "spencer", "kind": "fixed"},
                            {"fos": 1.0, "slices": [model_slice(math.degrees(math.atan(0.5015)))]})
    assert off["closure"]["max"]["rel"] == pytest.approx(3e-3, rel=1e-2)
    assert off["reason"] is not None and off["reason"].startswith("referencia no concluyente")
    # en búsqueda el cierre no clasifica: la regla de cierre es de la superficie fija (E18l §4c)
    search = medicion.classify(Conversion(document={}), model, {"method": "spencer", "kind": "search"},
                               {"fos": 1.0, "slices": [model_slice(math.degrees(math.atan(0.5015)))]})
    assert search["closure"] is None and search["reason"] is None


# -------------------------------------------------------------------------- (d) el muestreo de Barton-Bandis

def test_m1_barton_bandis_sampling_error_on_the_ogs_dovelas_within_0_02pct(engine, capsys):
    """E18l §4d: en las σ′n de las dovelas del lazo de ogs (fijo y búsqueda, todos los métodos), el error relativo del
    muestreo de Barton-Bandis es ≤ 0,02 %, para cada modelo de la batería. Se informa el máximo y las dovelas bajo el primer nodo."""
    results_out = []
    for case in (m for m in build_m1.models() if any(x.get("model") == "barton_bandis" for x in m["materials"])):
        model = case["meta"]["id"]
        mat = next(x for x in case["materials"] if x.get("model") == "barton_bandis")
        s = medicion.bb_sampling(mat, medicion.ogs_barton_bandis_sigmas(medicion.ogs_results(engine, case)))
        results_out.append((model, s))
        assert s["n"] > 0
        assert s["max_rel"] <= BB_SAMPLING_MAX_REL, f"{model}: error {s['max_rel']:.3e} en σ′n {s['sigma_at_max']}"
    with capsys.disabled():
        for model, s in results_out:
            print(f"\n{model}: error máx {100 * s['max_rel']:.4f} % (σ′n {s['sigma_at_max']}), dovelas {s['n']}, "
                  f"bajo el primer nodo {s['below_first_node']}")
