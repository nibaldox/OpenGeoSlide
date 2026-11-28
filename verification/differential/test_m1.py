"""Batería diferencial M1 (F8.13, G4): entradas, plan, cifras del oráculo y, con el motor nuevo, los criterios E9b.

- Las dos primeras partes no necesitan ogs: los modelos salen del generador, validan contra `schema/ogs-0.8.schema.json`, el
  conversor los acepta, cSlope los valida y `cases_m1/oracle.json` se reproduce sin diferencias.
- La tercera parte corre ogs (`OGS_BIN`). Con un motor que no tiene aún las leyes de M1 (la base v0.6.0, que rechaza la versión
  0.8, o un CLI con los stubs `todo!`) los tests se saltan con ese motivo; con el motor de E1 y E2 aplican los criterios.
"""
from __future__ import annotations

import importlib.util
import json
import math
import os
import shutil
import sys
from pathlib import Path

import jsonschema
import pytest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE.parent / "harness"), str(HERE)]

import build_m1  # noqa: E402
from to_cslope import UnsupportedModel, ogs_to_cslope  # noqa: E402

spec = importlib.util.spec_from_file_location("differential_run", HERE / "run.py")
run = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run)  # type: ignore[union-attr]

DIR = HERE / "cases_m1"
OGS_BIN = os.environ.get("OGS_BIN", str(ROOT / "target" / "release" / "ogs"))
MIN_CHECKS = 24


def m1_cases() -> list[dict]:
    return [{"id": m["meta"]["id"], "title": m["meta"]["title"], "model": m} for m in build_m1.models()]


def oracle() -> dict:
    return json.loads((DIR / "oracle.json").read_text(encoding="utf-8"))


def oracle_fos(cid: str, method: str, kind: str) -> float:
    (row,) = [r for r in oracle()["rows"] if (r["id"], r["method"], r["kind"]) == (cid, method, kind)]
    return row["fos"]


# ---------------------------------------------------------------------------------------------------- entradas y plan

def test_m1_inputs_are_reproducible_and_have_the_circles():
    models = build_m1.models()
    assert len(models) == run.EXPECTED_CASES_M1 == 18
    for model in models:
        path = DIR / (model["meta"]["id"] + ".ogs.json")
        assert json.loads(path.read_text(encoding="utf-8")) == model
        assert model["version"] == "0.8" and model["analysis"]["surface"]["type"] == "circle", model["meta"]["id"]
    assert sorted(p.name for p in DIR.glob("*.ogs.json")) == sorted(m["meta"]["id"] + ".ogs.json" for m in models)


def test_m1_covers_every_capacity_of_f8_13():
    ids = [m["meta"]["id"] for m in build_m1.models()]
    by_prefix = {p: [i for i in ids if i.startswith(f"M1-{p}-")] for p in ("MOD", "UND", "SHA", "CUR", "BB", "JNT")}
    assert all(by_prefix.values()), by_prefix
    assert len(by_prefix["BB"]) == 3 and len(by_prefix["JNT"]) >= 3           # los tres juegos de X39 §5; la junta, al menos tres
    models = {m["meta"]["id"]: m for m in build_m1.models()}
    laws = {m["materials"][i]["model"] for m in models.values() for i in range(len(m["materials"]))}
    assert {"barton_bandis", "shear_normal", "undrained", "shansep", "mohr_coulomb"} <= laws
    # la junta a favor y en contra del talud, y el espejo (los tres con dip_direction explícita)
    joints = {cid: m["materials"][0]["joints"][0] for cid, m in models.items() if cid.startswith("M1-JNT-")}
    assert all(j["a"] == j["b"] for j in joints.values())                      # escalón: lo que el conversor sabe pasar
    assert {(j["dip_direction"], models[cid]["slope"]["direction"]) for cid, j in joints.items()} >= {
        ("left", "right_to_left"), ("right", "right_to_left"), ("right", "left_to_right")}
    # la moduladora en Mohr-Coulomb, no drenado y SHANSEP; dos modelos sobre ACADS 1(a), uno sobre SHANSEP
    assert any("anisotropy" in x for m in models.values() for x in m["materials"] if x["model"] == "undrained")
    assert any("anisotropy" in x for m in models.values() for x in m["materials"] if x["model"] == "shansep")
    acads = [cid for cid, m in models.items() if m["regions"][0]["polygon"] == build_m1.ACADS and cid.startswith("M1-MOD-")]
    assert len(acads) == 2


def test_m1_plan_has_at_least_24_checks_and_every_key_once():
    plan = run.m1_plan(m1_cases())
    keys = {(case["id"], method, kind) for case, method, kind in plan}
    assert len(keys) == len(plan) >= MIN_CHECKS
    assert {kind for _, _, kind in plan} == {"search", "fixed"}
    assert ("M1-MOD-02", "bishop", "fixed") in keys and ("M1-JNT-03", "spencer", "search") in keys


def test_m1_recorded_oracle_rows_match_the_plan():
    reference = oracle()
    rows = reference["rows"]
    assert all(row["converged"] and "error" not in row and row["fos"] > 0 for row in rows)
    recorded = {(row["id"], row["method"], row["kind"]) for row in rows}
    expected = {(case["id"], method, kind) for case, method, kind in run.m1_plan(m1_cases())}
    assert len(rows) == len(recorded) and recorded == expected and reference["no_solution"] == []


def test_m1_models_validate_against_the_0_8_schema_and_convert():
    cslope = pytest.importorskip("cslope")
    validator = jsonschema.Draft202012Validator(json.loads((ROOT / "schema" / "ogs-0.8.schema.json").read_text(encoding="utf-8")))
    for case, method, kind in run.m1_plan(m1_cases()):
        model = run.harness_run.model_for_check(case["model"], {"method": method, "kind": kind})
        assert not list(validator.iter_errors(model)), (case["id"], method, kind)
        converted = ogs_to_cslope(case["model"], {"method": method, "kind": kind}).document
        errors = [i for i in cslope.validate(converted) if i.get("severity") == "error"]
        assert not errors, (case["id"], method, kind, errors)


def test_m1_oracle_is_reproduced_without_differences():
    """`m1_oracle.py` con cslope 0.1.0 y el conversor reescribe oracle.json byte a byte; los círculos son los críticos de cSlope."""
    pytest.importorskip("cslope")
    import m1_oracle
    assert m1_oracle.build_oracle() == oracle()
    assert (DIR / "oracle.json").read_text(encoding="utf-8") == json.dumps(oracle(), indent=2, ensure_ascii=False) + "\n"
    circles = json.loads((DIR / "circles.json").read_text(encoding="utf-8"))
    for model in build_m1.models():
        xc, yc, r = m1_oracle.critical_circle({**model, "analysis": {**model["analysis"]}})
        assert (xc, yc, r) == tuple(circles[model["meta"]["id"]]), model["meta"]["id"]
        assert (model["analysis"]["surface"]["xc"], model["analysis"]["surface"]["yc"], model["analysis"]["surface"]["r"]) == (xc, yc, r)


def test_m1_fixed_circles_are_finite_and_not_planar():
    """Un círculo de radio enorme es un plano: ni ogs lo busca ni sirve de fila fija (ver BAND_PLANAR_NOTE)."""
    for model in build_m1.models():
        assert model["analysis"]["surface"]["r"] < 500.0, model["meta"]["id"]


# ------------------------------------------------------------------------------------------ relaciones del oráculo

def test_m1_oracle_relations_of_the_laws_hold_in_cslope():
    """Lo que el oráculo dice de cada modelo, para que una fila no sea ociosa (la capacidad cambia el FS) y para el espejo (G3)."""
    b = lambda cid, kind="fixed", method="bishop": oracle_fos(cid, method, kind)      # noqa: E731
    # el espejo da el mismo FS (la moduladora y la junta se escriben en el marco del deslizamiento, F8.0 y F8.13)
    assert b("M1-MOD-02") == pytest.approx(b("M1-MOD-01"), rel=1e-9)
    assert b("M1-JNT-03") == pytest.approx(b("M1-JNT-01"), rel=1e-9)
    assert b("M1-JNT-03", method="spencer") == pytest.approx(b("M1-JNT-01", method="spencer"), rel=1e-9)
    # la ventana a +16,7° (la base que baja en el sentido del deslizamiento) baja el FS; a -16,7° no cambia nada
    assert b("M1-MOD-01") < 0.95 * b("M1-MOD-03")
    # la junta en contra del talud baja el FS más de 30 % frente a la junta a favor, que casi no lo toca
    assert b("M1-JNT-01") < 0.7 * b("M1-JNT-02")
    # las tres leyes de la curva y de Barton-Bandis dan FS finitos y ordenados como en X39 §5 (talud simple, γ 19)
    assert b("M1-BB-01") > b("M1-BB-02") > b("M1-BB-03") > 1.0


def test_m1_straight_curve_is_mohr_coulomb_in_cslope():
    """X39 §5 y X40 I-2: la recta (c = 3, tan φ = tan 16°) en shear-normal es el Mohr-Coulomb c 3, φ 16 (identidad G2 de las leyes del lazo)."""
    cslope = pytest.importorskip("cslope")
    models = {m["meta"]["id"]: m for m in build_m1.models()}
    straight = models["M1-CUR-01"]
    as_mc = json.loads(json.dumps(straight))
    for mat in as_mc["materials"]:
        if mat["id"] == "banda":
            mat.clear()
            mat.update(build_m1.mc("banda", 20.0, 3.0, 16.0))
    fos = lambda m: run.run_cslope(cslope, ogs_to_cslope(m, {"method": "bishop", "kind": "fixed"}).document)["fos"]  # noqa: E731
    assert fos(straight) == pytest.approx(fos(as_mc), rel=1e-9)


def test_m1_barton_bandis_models_are_the_sampled_curves_of_the_converter():
    cslope = pytest.importorskip("cslope")
    for cid, (phi_r, jrc, jcs) in (("M1-BB-01", (30, 8, 50000)), ("M1-BB-02", (30, 16, 100)), ("M1-BB-03", (25, 4, 100))):
        model = {m["meta"]["id"]: m for m in build_m1.models()}[cid]
        mat = model["materials"][0]
        assert (mat["phi_r"], mat["jrc"], mat["jcs"]) == (phi_r, jrc, jcs)
        doc = ogs_to_cslope(model, {"method": "bishop", "kind": "fixed"}).document
        points = doc["definition"]["materials"][0]["model"]["points"]
        assert points[0] == [0.0, 0.0] and len(points) in (202, 203)
        import to_cslope
        err, _ = to_cslope.barton_bandis_sampling_error(phi_r, jrc, jcs, points, n=4000)
        assert err < 2e-4                                   # el error medido del muestreo, ≤ 0,02 %
        assert [i for i in cslope.validate(doc) if i.get("severity") == "error"] == []


def test_m1_unsupported_joints_are_refused_by_the_converter():
    """La batería solo lleva juntas con escalón; una con rampa no tiene conversión y el conversor lo dice."""
    model = json.loads(json.dumps({m["meta"]["id"]: m for m in build_m1.models()}["M1-JNT-01"]))
    model["materials"][0]["joints"][0]["a"] = 5.0
    with pytest.raises(UnsupportedModel, match="ventana con rampa"):
        ogs_to_cslope(model, {"method": "bishop", "kind": "fixed"})


def test_m1_block_is_skipped_without_the_option(monkeypatch):
    enabled = lambda *argv: run.m1_enabled(run.parse_args(list(argv)))     # noqa: E731
    monkeypatch.delenv("OGS_DIFFERENTIAL_M1", raising=False)
    assert not enabled()
    assert enabled("--include-m1") and enabled("--require-m1")
    monkeypatch.setenv("OGS_DIFFERENTIAL_M1", "1")
    assert enabled()
    assert run.EXIT_M1_PENDING == 7


def test_m1_summary_counts_by_verdict_and_kind():
    rows = [{"verdict": "OK", "kind": "fixed"}, {"verdict": "FALLA", "kind": "search"}, {"verdict": "sin dato", "kind": "fixed"}]
    assert run.summarize_m1(rows) == {"OK": 1, "FALLA": 1, "sin dato": 1, "N": 3, "search": 1, "fixed": 2}


def test_rajo_estratificado_example_validates_against_the_0_8_schema():
    """`examples/rajo_estratificado.ogs.json` (F8.13): macizo Hoek-Brown, estratificación Barton-Bandis que buza hacia fuera del talud y
    una familia Mohr-Coulomb; sin valor publicado. cSlope no tiene ventana de juntas con rampa ni Hoek-Brown con juntas: el conversor lo rechaza."""
    model = json.loads((ROOT / "examples" / "rajo_estratificado.ogs.json").read_text(encoding="utf-8"))
    schema = json.loads((ROOT / "schema" / "ogs-0.8.schema.json").read_text(encoding="utf-8"))
    assert list(jsonschema.Draft202012Validator(schema).iter_errors(model)) == []
    (material,) = model["materials"]
    assert model["version"] == "0.8" and material["model"] == "hoek_brown"
    bedding, family = material["joints"]
    assert bedding["strength"]["model"] == "barton_bandis" and family["strength"]["model"] == "mohr_coulomb"
    # buza hacia fuera del talud: el deslizamiento es hacia -x y la estratificación baja hacia -x (`left`), con un buzamiento menor que el de la cara
    assert model["slope"]["direction"] == "right_to_left" and bedding["dip_direction"] == "left"
    polygon = model["regions"][0]["polygon"]
    (x0, y0), (x1, y1) = polygon[2], polygon[3]
    assert bedding["dip"] < math.degrees(math.atan2(y1 - y0, x1 - x0))
    with pytest.raises(UnsupportedModel, match="joints sobre hoek_brown no tiene conversión"):
        ogs_to_cslope(model, {"method": "bishop", "kind": "search"})


# ------------------------------------------------------------------------------------------ con el motor (fase B)

def _engine_status() -> tuple[bool, str]:
    """(listo, motivo): corre una fila de cada capacidad. Un motor sin las leyes de M1 deja los tests saltados con su motivo."""
    exe = OGS_BIN if os.path.isfile(OGS_BIN) else shutil.which(OGS_BIN)
    if not exe:
        return False, f"binario ogs no encontrado: {OGS_BIN} (definir OGS_BIN)"
    cases = {c["id"]: c for c in m1_cases()}
    for cid in ("M1-MOD-01", "M1-JNT-01", "M1-BB-01", "M1-CUR-03"):
        res = run.harness_run.run_ogs(exe, cases[cid]["model"], {"method": "bishop", "kind": "fixed"}, run.OGS_TIMEOUT_S)
        text = res["error"] or ""
        if res["fos"] is None and any(t in text for t in ("not yet implemented", "M1-E1", "M1-E2", "version debe ser", "unknown field",
                                                                  "joints.rs", "nonlinear.rs")):
            return False, f"el motor {OGS_BIN} no tiene aún las leyes de M1 ({cid}: {text[:90]})"
    return True, ""


@pytest.fixture(scope="module")
def engine():
    ready, reason = _engine_status()
    if not ready:
        pytest.skip(reason)
    return OGS_BIN if os.path.isfile(OGS_BIN) else shutil.which(OGS_BIN)


def _plan_ids() -> list[str]:
    return [f"{case['id']}-{method}-{kind}" for case, method, kind in run.m1_plan(m1_cases())]


@pytest.mark.parametrize("index", range(len(run.m1_plan(m1_cases()))), ids=_plan_ids())
def test_m1_ogs_against_the_recorded_oracle_with_the_e9b_criteria(engine, index):
    case, method, kind = run.m1_plan(m1_cases())[index]
    ogs = run.harness_run.run_ogs(engine, case["model"], {"method": method, "kind": kind}, run.OGS_TIMEOUT_S)
    ref = oracle_fos(case["id"], method, kind)
    verdict, reason = run.evaluate(kind, ogs, {"fos": ref, "status": "converged", "error": None, "warnings": []})
    assert verdict in run.PASS_VERDICTS, f"{case['id']} {method} {kind}: ogs {ogs['fos']} frente a cSlope {ref}: {reason}"


def test_m1_ogs_mirror_pairs_agree_to_1e9(engine):
    """G3: el modelo y su espejo dan el mismo FS en ogs (moduladora sin reflejar; junta con dip_direction invertida)."""
    cases = {c["id"]: c for c in m1_cases()}

    def fos(cid, method="bishop"):
        res = run.harness_run.run_ogs(engine, cases[cid]["model"], {"method": method, "kind": "fixed"}, run.OGS_TIMEOUT_S)
        assert res["fos"] is not None, res["error"]
        return res["fos"]
    for a, b, method in (("M1-MOD-01", "M1-MOD-02", "bishop"), ("M1-JNT-01", "M1-JNT-03", "bishop"),
                         ("M1-JNT-01", "M1-JNT-03", "spencer")):
        assert math.isclose(fos(a, method), fos(b, method), rel_tol=1e-9), (a, b, method)
