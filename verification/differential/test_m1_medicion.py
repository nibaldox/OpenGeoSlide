"""Medición de la batería M1 (E18l §4, E18o §1): representación del escalón, cierre del oráculo y muestreo de Barton-Bandis.

- Representación (E18o §1): R+ primero; R− solo cuando una dovela crítica de cSlope cae en una rampa de R+; si las dos
  tienen dovelas en rampa, el check es «referencia no concluyente». Sin tolerancia angular.
- Cierre (E18l §4c): en la superficie fija con ley no lineal, el cierre por dovela de cSlope es ≤ 1e-3.
- Muestreo (E18l §4d): en las σ′n de las dovelas del lazo de ogs, el error del muestreo de Barton-Bandis es ≤ 0,02 %.
"""
from __future__ import annotations

import importlib.util
import json
import math
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / "harness"), str(HERE)]

import build_m1  # noqa: E402
from to_cslope import (Conversion, UnsupportedModel, contract_value, inexact_hits, joint_contract,  # noqa: E402
                       modifier_ramps, modulator_value, ogs_to_cslope, step_window_modifier)

spec = importlib.util.spec_from_file_location("differential_run", HERE / "run.py")
run = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run)  # type: ignore[union-attr]
medicion = run.m1_medicion
from test_m1 import engine  # noqa: E402,F401  (fixture: ogs binary or skip with its reason)

BB_SAMPLING_MAX_REL = 2e-4   # E18l §4d: ≤ 0,02 %

# E18o §1: el modelo `edge_44.99995` (a = b = 44,99995°, la base horizontal con δ = a + 5·10⁻⁵° cae en la rampa de R+).
EDGE_44_99995 = {"format": "opengeoslide", "version": "0.8", "units": "SI",
                 "materials": [{"id": "r", "name": "R", "model": "mohr_coulomb", "unit_weight": 19, "cohesion": 20,
                                "friction_angle": 40,
                                "joints": [{"dip": 45, "dip_direction": "right", "a": 44.99995, "b": 44.99995,
                                            "strength": {"model": "mohr_coulomb", "cohesion": 10, "friction_angle": 20}}]}],
                 "regions": [{"material": "r", "polygon": [[0, 0], [0, 15], [15, 15], [35, 5], [50, 5], [50, 0]]}],
                 "slope": {"direction": "left_to_right"},
                 "analysis": {"methods": ["spencer"], "slices": 40, "tolerance": 1e-7, "max_iterations": 1000,
                              "surface": {"type": "polyline", "points": [[12, 15], [19, 9], [25, 4], [30, 4], [38, 5]]}}}

# E18a, E18l §4a: el modelo de la lente A (`step_44.999`), con la junta con escalón a = b = 44,999.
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


def _run_cs(doc):
    cslope = pytest.importorskip("cslope")
    return run.run_cslope(cslope, doc)


def _battery():
    """(clave, caso, check, referencia) de cada check de la batería M1."""
    cases = [{"id": m["meta"]["id"], "title": m["meta"]["title"], "model": m} for m in build_m1.models()]
    out = []
    for case, method, kind in run.m1_plan(cases):
        check = {"method": method, "kind": kind}
        out.append((f"{case['id']}-{method}-{kind}", case, check, medicion.reference(case["model"], check, _run_cs)))
    return out


def _ogs(engine_exe, model, check):
    return run.harness_run.run_ogs(engine_exe, model, check, run.OGS_TIMEOUT_S)


# ------------------------------------------------------------------------ la moduladora y la rampa (E18o §1)

def test_m1_ramp_intervals_of_both_representations_of_lente_a():
    """`step_44.999`, R+ (rampas del lado de la roca) y R− (del lado de la junta), en el marco del deslizamiento."""
    conv = ogs_to_cslope(LENTE_A_STEP, {"method": "spencer", "kind": "fixed"})
    assert conv.joint_side == "+"
    lo, hi = conv.joint_ramps["r"]
    assert lo == pytest.approx((-0.009, 0.001), abs=1e-12)
    assert hi == pytest.approx((89.999, 90.009), abs=1e-12)
    minus = ogs_to_cslope(LENTE_A_STEP, {"method": "spencer", "kind": "fixed"}, joint_side="-")
    lo, hi = minus.joint_ramps["r"]
    assert lo == pytest.approx((0.001, 0.011), abs=1e-12)
    assert hi == pytest.approx((89.989, 89.999), abs=1e-12)
    assert modifier_ramps([[0.0, 1.0], [1.0, 1.0], [2.0, 1.0]]) == []        # sin rampa: solo meseta


def test_m1_r_minus_is_the_plateau_shrunk_by_one_ramp_and_r_plus_is_the_window():
    """R+: meseta f en [α_j − a, α_j + a]. R−: meseta f en [α_j − a + 0,01, α_j + a − 0,01], 1 en los bordes."""
    plus = step_window_modifier(20.0, 25.0, 0.4)
    minus = step_window_modifier(20.0, 25.0, 0.4, side="-")
    assert [p for p in plus if p[1] == 0.4] == [[-5.0, 0.4], [45.0, 0.4]]
    plateau = [m for m in minus if m[1] == 0.4]
    assert len(plateau) == 2
    assert plateau[0][0] == pytest.approx(-4.99, abs=1e-12) and plateau[1][0] == pytest.approx(44.99, abs=1e-12)
    ramps = modifier_ramps(minus)
    assert len(ramps) == 2
    assert ramps[0][0] == pytest.approx(-5.0, abs=1e-12) and ramps[0][1] == pytest.approx(-4.99, abs=1e-12)
    assert ramps[1][0] == pytest.approx(44.99, abs=1e-12) and ramps[1][1] == pytest.approx(45.0, abs=1e-12)
    with pytest.raises(UnsupportedModel):                 # R− necesita a > 0,01°
        step_window_modifier(20.0, 0.01, 0.4, side="-")
    with pytest.raises(ValueError):
        step_window_modifier(20.0, 25.0, 0.4, side="x")
    with pytest.raises(ValueError):
        ogs_to_cslope(LENTE_A_STEP, {"method": "spencer", "kind": "fixed"}, joint_side="x")


def test_m1_modulator_is_interpolated_as_the_engine_and_compared_with_the_contract():
    """E18p §1: el valor de la moduladora se interpola de sus puntos (exacto en ellos, lineal entre dos, constante fuera);
    el del contrato es el factor si δ ≤ a y 1 si no, con δ como lo calcula el motor."""
    pts = [[0.0, 1.0], [10.0, 0.4], [90.0, 0.4]]
    assert modulator_value(pts, 0.0) == 1.0 and modulator_value(pts, 10.0) == 0.4     # exacta en los puntos
    assert modulator_value(pts, 5.0) == pytest.approx(0.7, abs=1e-15)                  # lineal entre dos
    assert modulator_value(pts, -3.0) == 1.0 and modulator_value(pts, 95.0) == 0.4    # constante fuera de la lista
    # lente A: δ = |θb − β| con θb = −α (ltr) y β = −45 (right): δ ≤ 44,999 es junta, a = 44,999 y factor 0,5
    window = {**joint_contract(LENTE_A_STEP["materials"][0], "ltr"), "points": []}
    assert window["sign"] == -1.0 and window["beta"] == -45.0 and window["factor"] == 0.5
    assert contract_value(window, 0.0) == 1.0          # δ = 45 > 44,999: roca
    assert contract_value(window, -0.005) == 1.0       # θb = 0,005, δ = 45,005: roca
    assert contract_value(window, 45.0) == 0.5         # θb = −45, δ = 0: junta
    assert contract_value(window, -45.0) == 1.0        # θb = 45, δ = |45 + 45| = 90 > a: roca
    assert contract_value(window, 1.0) == 0.5         # θb = −1, δ = 44 ≤ 44,999: junta
    assert contract_value(window, -1.0) == 1.0         # θb = 1, δ = 46 > 44,999: roca


# ------------------------------------------------------------- (a) edge_44.99995: R− y OK frente a ogs

def test_m1_edge_44_99995_uses_r_minus_and_is_ok_against_ogs(engine):
    """E18o §1 (a): R+ da 2,03802 con 8 dovelas en su rampa (casi junta); R− da 2,65165 sin dovelas en rampa, y ogs
    (Spencer) da 2,6516334608969454. El check queda OK con R−."""
    check = {"method": "spencer", "kind": "fixed"}
    ref = medicion.reference(EDGE_44_99995, check, _run_cs)
    assert ref["representation"] == "R−" and ref["reason"] is None
    assert ref["inexact_plus"] == 8 and ref["inexact_minus"] == 0
    ogs = _ogs(engine, EDGE_44_99995, check)
    assert ogs["fos"] == pytest.approx(2.6516334608969454, rel=1e-6)
    verdict, reason = run.evaluate("fixed", ogs, {"fos": ref["cs"]["fos"], "status": "converged", "error": None,
                                                  "warnings": []})
    assert verdict in run.PASS_VERDICTS, f"ogs {ogs['fos']} frente a cSlope {ref['cs']['fos']}: {reason}"


# ---------------------------------------------- (b) step_44.999 de la lente A: R− y OK frente a ogs

def test_m1_lente_a_step_44999_uses_r_minus_and_is_ok_against_ogs(engine):
    """E18o §1 (b): R+ tiene la base horizontal (α = 0) en su rampa (−0,009; 0,001) y R− no; el check queda OK."""
    check = {"method": "spencer", "kind": "fixed"}
    ref = medicion.reference(LENTE_A_STEP, check, _run_cs)
    assert ref["representation"] == "R−" and ref["reason"] is None
    assert ref["inexact_plus"] >= 1 and ref["inexact_minus"] == 0
    ogs = _ogs(engine, LENTE_A_STEP, check)
    verdict, reason = run.evaluate("fixed", ogs, {"fos": ref["cs"]["fos"], "status": "converged", "error": None,
                                                  "warnings": []})
    assert verdict in run.PASS_VERDICTS, f"ogs {ogs['fos']} frente a cSlope {ref['cs']['fos']}: {reason}"


# -------------------------------- (c) dovelas en la rampa de R+ y en la de R−: referencia no concluyente

def test_m1_a_model_with_slices_in_both_representations_is_inconclusive():
    """E18o §1 (c): la polilínea de la lente A con una ventana de la junta que tiene un borde 0,005° bajo la inclinación
    de un tramo (su dovela cae en la rampa de R+) y el otro borde 0,005° sobre la inclinación del otro tramo (cae en
    la rampa de R−). Las dos corridas tienen dovelas en rampa: «referencia no concluyente», sin tolerancia."""
    alpha1 = math.degrees(math.atan(6.0 / 7.0))     # tramo (12,15)–(19,9), α = atan(6/7) en el marco ltr (sign −1)
    alpha2 = math.degrees(math.atan(5.0 / 6.0))     # tramo (19,9)–(25,4), α = atan(5/6)
    hi = alpha1 - 0.005                              # R+: α1 ∈ (hi; hi + 0,01), en la rampa de R+
    lo = alpha2 - 0.005                              # R−: α2 ∈ (lo; lo + 0,01), en la rampa de R−
    model = {**LENTE_A_STEP, "materials": [{**LENTE_A_STEP["materials"][0], "joints": [
        {"dip": (lo + hi) / 2, "dip_direction": "right", "a": (hi - lo) / 2, "b": (hi - lo) / 2,
         "strength": {"model": "mohr_coulomb", "cohesion": 10, "friction_angle": 20}}]}]}
    ref = medicion.reference(model, {"method": "spencer", "kind": "fixed"}, _run_cs)
    assert ref["inexact_plus"] >= 1 and ref["inexact_minus"] is not None and ref["inexact_minus"] >= 1
    assert ref["representation"] is None
    assert ref["reason"] is not None and ref["reason"].startswith("referencia no concluyente")
    assert "R+" in ref["reason"] and "R−" in ref["reason"]


# ------------------------------- (E18p §3) el borde δ = a en R− y la dovela en la rampa de R+

def e18p_model(dip: float) -> dict:
    """Polilínea con un tramo horizontal (α = 0, δ = a con β = −dip) y otro con α = −0,005° (δ = a + 0,005° si a = dip),
    sobre un talud de 2:1 con juntas de escalón a = b = dip (E18p §3). El último vértice queda sobre el terreno."""
    import math as _m
    k = _m.tan(_m.radians(0.005))
    d = (5.0 / 3.0) / (2.0 / 3.0 + k)
    x3, y3 = 30.0 + d, 5.0 + k * d
    assert abs((20.0 - (2.0 / 3.0) * (x3 - 10.0)) - y3) < 1e-9          # el vértice está sobre el terreno
    return {"format": "opengeoslide", "version": "0.8", "units": "SI",
            "materials": [{"id": "r", "name": "R", "model": "mohr_coulomb", "unit_weight": 19, "cohesion": 20,
                           "friction_angle": 40,
                           "joints": [{"dip": dip, "dip_direction": "right", "a": dip, "b": dip,
                                       "strength": {"model": "mohr_coulomb", "cohesion": 10, "friction_angle": 20}}]}],
            "regions": [{"material": "r", "polygon": [[0, 0], [0, 20], [10, 20], [40, 0]]}],
            "slope": {"direction": "left_to_right"},
            "analysis": {"methods": ["spencer"], "slices": 40, "tolerance": 1e-7, "max_iterations": 1000,
                         "surface": {"type": "polyline", "points": [[10, 20], [20, 5], [30, 5], [x3, y3]]}}}


def test_m1_e18p_horizontal_at_delta_a_and_a_slice_in_the_r_plus_ramp_is_inconclusive():
    """E18p §3: a = b = 45° con bases horizontales en δ = a y un tramo en δ = a + 0,005° (en la rampa de R+): «referencia no
    concluyente». R+ falla por el tramo (no exacto en R+); R− falla por las horizontales (la moduladora vale 1 en δ = a)."""
    model = e18p_model(45)
    check = {"method": "spencer", "kind": "fixed"}
    ref = medicion.reference(model, check, _run_cs)
    assert ref["representation"] is None
    assert ref["reason"] is not None and ref["reason"].startswith("referencia no concluyente")
    conv_p = ogs_to_cslope(model, check, joint_side="+")
    hits_p = inexact_hits(conv_p, _run_cs(conv_p.document)["slices"])
    assert hits_p and all(abs(a + 0.005) < 1e-9 for _, a in hits_p), hits_p      # R+: solo el tramo (α = −0,005°)
    conv_m = ogs_to_cslope(model, check, joint_side="-")
    hits_m = inexact_hits(conv_m, _run_cs(conv_m.document)["slices"])
    assert hits_m and all(abs(a) < 1e-9 for _, a in hits_m), hits_m               # R−: solo las horizontales (α = 0)


def test_m1_e18p_r_minus_was_accepted_by_the_open_ramp_rule_of_642ddb6():
    """E18p §3, la variante de a = b = 30° (el borde inferior de la rampa de R− queda en +1,6·10⁻¹⁵, y así α = 0 no cae
    dentro). La regla de intervalo abierto de 642ddb6 aceptaba R−; la regla de E18p la rechaza por las horizontales."""
    model = e18p_model(30)
    check = {"method": "spencer", "kind": "fixed"}
    conv_m = ogs_to_cslope(model, check, joint_side="-")
    cs_m = _run_cs(conv_m.document)
    old_rule = [s for s in cs_m["slices"] if any(r0 < math.degrees(float(s["alpha"])) < r1
                                                 for r0, r1 in conv_m.joint_ramps["r"])]
    assert old_rule == []                                                         # 642ddb6 aceptaba R−
    new_rule = inexact_hits(conv_m, cs_m["slices"])
    assert new_rule and all(abs(a) < 1e-9 for _, a in new_rule)                  # E18p: las horizontales, no exactas
    ref = medicion.reference(model, check, _run_cs)
    assert ref["representation"] is None and ref["reason"].startswith("referencia no concluyente")
    conv_p = ogs_to_cslope(model, check, joint_side="+")
    assert inexact_hits(conv_p, _run_cs(conv_p.document)["slices"])             # R+ falla por el tramo


# -------------------------------------------------- la batería: representación y rampa de cada check

def test_m1_battery_inconclusive_are_only_the_two_retained_tension_causes_and_r_minus_only_where_expected(capsys):
    """E18o §1, E18q §2 quater: en la batería, los únicos checks no concluyentes son M1-CUR-02 Bishop (búsqueda y fijo),
    cada uno por su causa de tracción con las cifras de hold.json; R− solo aparece en M1-JNT-04 búsqueda Spencer."""
    rows = _battery()
    inconclusive = [key for key, _, _, r in rows if r["reason"]]
    assert sorted(inconclusive) == ["M1-CUR-02-bishop-fixed", "M1-CUR-02-bishop-search"], f"no concluyentes: {inconclusive}"
    spec = run.load_m1_hold_tension()
    for _, case, check, r in rows:
        if r["reason"]:
            held = f"{case['id']}|{check['method']}|{check['kind']}"
            assert medicion.tension_cause_matches(r["tension"], spec[held]), held
    minus = [key for key, _, _, r in rows if r["representation"] == "R−"]
    assert minus == ["M1-JNT-04-spencer-search"], minus
    with capsys.disabled():
        for key, _, _, r in rows:
            if r["inexact_plus"] is not None:
                print(f"\n{key}: {r['representation']}, no exactas R+ {r['inexact_plus']}, R− {r['inexact_minus']}")


# --------------------------------------------------------------------------------------- (c) el cierre

def test_m1_battery_fixed_closure_is_within_1e3_and_reports_its_maximum(capsys):
    """E18l §4c: en los checks de superficie fija con ley no lineal, el cierre de cSlope por dovela ≤ 1e-3; se informa el mayor."""
    rows = _battery()
    worst = []
    for key, case, check, r in rows:
        cl = r["closure"]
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
    assert search["closure"]["max"] is None and search["reason"] is None


# ----------------------------------- (E18q) la referencia exacta en tracción y el borde numérico

FIXTURES = HERE / "fixtures_m1"


def test_m1_numeric_edge_boundary_threshold_is_inconclusive(capsys):
    """E18q §1: `boundary-threshold` tiene 13 bases de cSlope en R+ con |δ − a| ≤ 1e-9° (8,9·10⁻¹⁶° en α = −7,125°). La
    referencia es no concluyente «(borde numérico)», sin representación; la tolerancia es la única angular de la medición."""
    model = json.loads((FIXTURES / "boundary_threshold.ogs.json").read_text(encoding="utf-8"))
    ref = medicion.reference(model, {"method": "spencer", "kind": "fixed"}, _run_cs)
    assert ref["reason"] is not None and ref["reason"].startswith("referencia no concluyente (borde numérico)")
    assert ref["representation"] is None and ref["tension"] is None
    assert "13 bases" in ref["reason"] and "α = -7.1250163489°" in ref["reason"]
    assert medicion.BOUNDARY_EPS_DEG == 1e-9


def test_m1_tension_test_ru_065_is_inconclusive_by_the_contract_tension_rule():
    """E18q §2: `tension-test` (ru = 0,65, Bishop fijo). En la dovela con σ′n = −1,215 cSlope aplica 1,906 y el contrato da
    τ = 3 (F8.3, τ(0) = 3): error relativo 0,0817 > 1e-3. La referencia es no concluyente por tracción, y el retenido no
    se confunde con el borde ni con el cierre."""
    model = json.loads((FIXTURES / "tension_test.ogs.json").read_text(encoding="utf-8"))
    ref = medicion.reference(model, {"method": "bishop", "kind": "fixed"}, _run_cs)
    assert ref["reason"] is not None and ref["reason"].startswith("referencia no concluyente: en tracción")
    assert ref["tension"]["material"] == "r" and ref["tension"]["tau"] == pytest.approx(3.0)
    assert ref["tension"]["sigma"] == pytest.approx(-1.2153544, abs=1e-6)
    assert ref["tension"]["resist"] == pytest.approx(1.906181, abs=1e-6)
    assert ref["tension"]["rel"] == pytest.approx(0.0817, abs=1e-3)
    assert ref["representation"] is None and ref["closure"]["max"] is not None   # la tracción es la única causa


def test_m1_cur02_bishop_retained_cause_is_exactly_the_tension_law():
    """E18q §2 quater: M1-CUR-02 Bishop, búsqueda y fijo, quedan no concluyentes por una sola causa: la dovela de tracción
    (banda, σ′n −0,547769, cSlope 2,80591 frente a τ = 3). Su cierre y su representación no son la causa."""
    cases = {m["meta"]["id"]: m for m in build_m1.models()}
    spec = run.load_m1_hold_tension()
    for kind in ("fixed", "search"):
        ref = medicion.reference(cases["M1-CUR-02"], {"method": "bishop", "kind": kind}, _run_cs)
        key = f"M1-CUR-02|bishop|{kind}"
        assert ref["reason"].startswith("referencia no concluyente: en tracción"), key
        assert medicion.tension_cause_matches(ref["tension"], spec[key]), key
        assert ref["tension"]["material"] == "banda" and ref["tension"]["tau"] == pytest.approx(3.0)
        assert f"{ref['tension']['sigma']:.6g}" == "-0.547769" and f"{ref['tension']['resist']:.6g}" == "2.80591"
        assert ref["inexact_plus"] is None and ref["representation"] is None


# -------------------------------------------------------------------------- (d) muestreo de Barton-Bandis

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
