"""Mining differential battery of AG, phase A (F10.11 leg 3): inputs, cSlope figures and the pending engine side.

- the four models are the committed ones, and the generator is reproducible (same bytes twice);
- the models are valid v0.10 documents (schema) and carry what each one is meant to exercise;
- the recorded cSlope figures (`cases_ag/oracle.json`) are the plan's, and cSlope 0.1.0 still gives them;
- the engine side is **pending**: AG-W1a (lines per material, Hu, γsat) and AG-W1b (B̄) are not integrated, and the engine stops
  at `todo!("AG-W1a")` / `todo!("AG-W1b")`. The body of the check exists and its logic is tested with a fake engine;
  phase B only removes the entries of `ENGINE_PENDING` (the skip names the wave).
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import jsonschema
import pytest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE.parent / "harness"), str(HERE)]

import build_ag  # noqa: E402
from test_differential import run  # noqa: E402
from to_cslope import ogs_to_cslope  # noqa: E402

CASES = HERE / "cases_ag"
ORACLE = json.loads((CASES / "oracle.json").read_text(encoding="utf-8"))
IDS = ["AG-PZ-2U", "AG-PZ-SECA", "AG-BB-BOT", "AG-HU-FREATICA"]
ORACLE_REL_TOL = 1e-9
OGS_BIN = os.environ.get("OGS_BIN", str(ROOT / "target" / "release" / "ogs"))

# Phase B (after AG-W1a and AG-W1b): delete the entries. The reason names the wave that the model waits for.
ENGINE_PENDING = {
    "AG-PZ-2U": "AG-W1a: líneas por material y γsat de la columna (el motor se detiene en todo!(\"AG-W1a\"))",
    "AG-PZ-SECA": "AG-W1a: piezometric dry y agua embalsada con líneas por material (todo!(\"AG-W1a\"))",
    "AG-BB-BOT": "AG-W1b: B̄ y exceso de las cargas (todo!(\"AG-W1b\"))",
    "AG-HU-FREATICA": "AG-W1a: Hu auto (todo!(\"AG-W1a\"))",
}


def cases() -> list[dict]:
    return [{"id": m["meta"]["id"], "title": m["meta"]["title"], "model": m} for m in build_ag.models()]


def plan() -> list[tuple[dict, str, str]]:
    return build_ag.plan(cases())


def _by_id(model_id: str) -> dict:
    return next(m for m in build_ag.models() if m["meta"]["id"] == model_id)


# ------------------------------------------------------------------ inputs
def test_the_four_models_are_the_committed_files_and_the_generator_is_reproducible():
    first = [build_ag.render(m) for m in build_ag.models()]
    second = [build_ag.render(m) for m in build_ag.models()]
    assert first == second                                          # byte for byte
    assert [m["meta"]["id"] for m in build_ag.models()] == IDS
    files = sorted(p.name for p in CASES.glob("*.ogs.json"))
    assert files == sorted(f"{i}.ogs.json" for i in IDS)           # no stray file in the directory
    for model, text in zip(build_ag.models(), first):
        assert (CASES / (model["meta"]["id"] + ".ogs.json")).read_text(encoding="utf-8") == text


def test_the_generator_run_twice_writes_identical_bytes(tmp_path, monkeypatch):
    monkeypatch.setattr(build_ag, "CASES_DIR", tmp_path / "a")
    build_ag.main()
    monkeypatch.setattr(build_ag, "CASES_DIR", tmp_path / "b")
    build_ag.main()
    for i in IDS:
        name = f"{i}.ogs.json"
        assert (tmp_path / "a" / name).read_bytes() == (tmp_path / "b" / name).read_bytes() == (CASES / name).read_bytes()


def test_the_plan_is_every_method_as_search_and_fixed_circle():
    p = plan()
    assert len(p) == 16 == len({(c["id"], m, k) for c, m, k in p})
    assert {(c["id"], m, k) for c, m, k in p} == {(i, m, k) for i in IDS for m in ("bishop", "spencer")
                                                  for k in ("search", "fixed")}


def test_models_are_valid_v0_10_documents_and_use_only_synthetic_inputs():
    validator = jsonschema.Draft202012Validator(json.loads((ROOT / "schema" / "ogs-0.10.schema.json").read_text()))
    for model in build_ag.models():
        assert model["version"] == "0.10" and model["units"] == "SI"
        assert not list(validator.iter_errors(model)), model["meta"]["id"]
        assert model["water"]["unit_weight"] == 9.807                  # cSlope 0.1.0 ignores waterUnitWeight
        assert model["analysis"]["slices"] == 50 and model["analysis"]["methods"] == ["bishop", "spencer"]
        assert "surface" in model["analysis"] and "search" in model["analysis"]
        assert ".sli" not in json.dumps(model)


def test_each_model_exercises_its_feature():
    two = _by_id("AG-PZ-2U")
    assert [p["id"] for p in two["water"]["piezometrics"]] == ["colgado"]
    assert {m["id"]: m.get("piezometric") for m in two["materials"]} == {"unidad_A": "colgado", "unidad_B": None}
    assert all(m["unit_weight_sat"] > m["unit_weight"] for m in two["materials"])      # γsat decides the weight of the column
    dry = _by_id("AG-PZ-SECA")
    assert {m["id"]: m.get("piezometric") for m in dry["materials"]} == {"unidad_D": "dry", "unidad_C": None}
    assert "piezometrics" not in dry["water"]
    lake = dry["water"]["piezometric_line"]
    assert lake[0][1] > 0.0                                                  # the lake is over the pit floor (y = 0): A3 ponded water
    bb = _by_id("AG-BB-BOT")
    mats = {m["id"]: m for m in bb["materials"]}
    assert mats["botadero"]["bbar_fill"] is True and mats["arcilla"]["bbar"] == 0.7 and "bbar" not in mats["roca"]
    assert [l.get("excess_pore_pressure") for l in bb["loads"]] == [True]
    assert bb["water"]["piezometric_line"] == [[0.0, 0.0], [240.0, 0.0]]     # the line is the ground: the clay is saturated
    hu = _by_id("AG-HU-FREATICA")
    assert all(m["hu"] == "auto" for m in hu["materials"])
    import math
    line = hu["water"]["piezometric_line"]
    steepest = max(math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) for a, b in zip(line, line[1:]))
    assert steepest > 40.0


def test_fixed_circles_stay_inside_the_model_and_leave_the_contacts():
    for model in build_ag.models():
        s = model["analysis"]["surface"]
        ys = [p[1] for r in model["regions"] for p in r["polygon"]]
        assert s["yc"] - s["r"] > min(ys) + 1.0, model["meta"]["id"]         # E15f: nowhere near the bottom
    bb = _by_id("AG-BB-BOT")["analysis"]["surface"]
    assert bb["yc"] - bb["r"] > -12.0 + 0.5                                  # inside the clay, off the contact with the rock


# ------------------------------------------------------------------ cSlope figures
def test_recorded_oracle_rows_match_the_plan():
    rows = ORACLE["rows"]
    recorded = {(r["id"], r["method"], r["kind"]) for r in rows}
    none = {(r["id"], r["method"], r["kind"]) for r in ORACLE["no_solution"]}
    assert len(rows) == len(recorded) and not recorded & none
    assert recorded | none == {(c["id"], m, k) for c, m, k in plan()}
    assert none == set() and len(rows) == 16                                  # cSlope solves the 16 checks
    assert ORACLE["source"].startswith("cslope 0.1.0")
    assert all(r["converged"] and r["fos"] > 0 for r in rows)
    # no check is a unreliable cSlope answer: steep-entry warnings (tension at a steep entry) would make the FS doubtful
    assert not [r for r in rows if any(w.startswith("steep-entry") for w in r["warnings"])]


def _cslope_figures(docs: dict) -> dict:
    """{key: FS} with `run_cslope` of the harness: in-process if cSlope is installed, else with uv (as harness/run.py)."""
    try:
        import cslope  # noqa: PLC0415
        return {k: run.run_cslope(cslope, d)["fos"] for k, d in docs.items()}
    except ImportError:
        pass
    uv = shutil.which("uv")
    if uv is None:
        pytest.skip("cslope no está instalado y no hay uv")
    script = ("import json, sys\n"
              f"sys.path[:0] = [{str(HERE.parent / 'harness')!r}]\n"
              "import cslope as cs\nfrom run import run_cslope\n"
              "docs = json.load(sys.stdin)\nprint(json.dumps({k: run_cslope(cs, d)['fos'] for k, d in docs.items()}))\n")
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONHOME")}
    proc = subprocess.run([uv, "run", "--python", "3.13", "--no-project", "--with", "cslope==0.1.0", "--with", "shapely",
                           "python", "-c", script], input=json.dumps(docs), capture_output=True, text=True, timeout=900, env=env)
    if proc.returncode != 0:
        pytest.skip(f"uv no pudo correr cslope==0.1.0: {proc.stderr.strip().splitlines()[-1:]}")
    return json.loads(proc.stdout)


def test_cslope_0_1_0_still_gives_the_recorded_figures():
    docs = {f"{c['id']}|{m}|{k}": ogs_to_cslope(c["model"], {"method": m, "kind": k}).document for c, m, k in plan()}
    got = _cslope_figures(docs)
    for row in ORACLE["rows"]:
        key = f"{row['id']}|{row['method']}|{row['kind']}"
        assert abs(got[key] - row["fos"]) / row["fos"] <= ORACLE_REL_TOL, (key, got[key], row["fos"])


def test_cases_convert_and_cslope_validates_the_documents():
    cslope = pytest.importorskip("cslope")
    for case, method, kind in plan():
        document = ogs_to_cslope(case["model"], {"method": method, "kind": kind}).document
        errors = [i for i in cslope.validate(document) if i.get("severity") == "error"]
        assert not errors, (case["id"], method, kind, errors)


def test_each_feature_moves_the_cslope_fos_by_more_than_the_comparison_floor():
    """The checks are not idle: neutralising the v0.10 field of a model changes the cSlope FS far above 0.5 % (E9b)."""
    cslope = pytest.importorskip("cslope")
    import copy
    expected_min = {"AG-PZ-2U": 0.03, "AG-PZ-SECA": 0.03, "AG-BB-BOT": 0.2, "AG-HU-FREATICA": 0.03}
    for model in build_ag.models():
        plain = copy.deepcopy(model)
        for m in plain["materials"]:
            for k in ("piezometric", "hu", "bbar", "bbar_fill"):
                m.pop(k, None)
        plain["water"].pop("piezometrics", None)
        for load in plain.get("loads", []):
            load.pop("excess_pore_pressure", None)
        fos = {}
        for tag, mdl in (("v10", model), ("plain", plain)):
            fos[tag] = run.run_cslope(cslope, ogs_to_cslope(mdl, {"method": "bishop", "kind": "fixed"}).document)["fos"]
        assert abs(fos["v10"] - fos["plain"]) / fos["plain"] > expected_min[model["meta"]["id"]], (model["meta"]["id"], fos)


# ------------------------------------------------------------------ engine side (pending)
def engine_check(binary: str, case: dict, method: str, kind: str) -> tuple[str, str]:
    """The engine check of phase B: ogs on the case against the recorded cSlope figure, with the rules of E9b (run.evaluate)."""
    row = next(r for r in ORACLE["rows"] if (r["id"], r["method"], r["kind"]) == (case["id"], method, kind))
    ogs = run.run_ogs(binary, case["model"], {"method": method, "kind": kind}, run.OGS_TIMEOUT_S)
    return run.evaluate(kind, ogs, {"fos": row["fos"], "status": "converged", "error": None, "warnings": []})


def _engine_params():
    out = []
    for case, method, kind in plan():
        marks = [pytest.mark.skip(reason=ENGINE_PENDING[case["id"]])] if case["id"] in ENGINE_PENDING else []
        out.append(pytest.param(case, method, kind, id=f"{case['id']}-{method}-{kind}", marks=marks))
    return out


@pytest.mark.parametrize("case, method, kind", _engine_params())
def test_engine_matches_cslope(case, method, kind):
    binary = OGS_BIN if os.path.isfile(OGS_BIN) else shutil.which(OGS_BIN)
    if not binary:
        pytest.fail(f"binario ogs no encontrado: {OGS_BIN} (definir OGS_BIN)")
    verdict, reason = engine_check(binary, case, method, kind)
    assert verdict in run.PASS_VERDICTS, f"{case['id']} {method}/{kind}: {verdict} {reason}"


def test_the_pending_marks_name_the_wave_and_cover_every_engine_check():
    params = _engine_params()
    assert len(params) == 16
    for p in params:
        marks = [m for m in p.marks if m.name == "skip"]
        assert len(marks) == 1 and ("AG-W1a" in marks[0].kwargs["reason"] or "AG-W1b" in marks[0].kwargs["reason"])


def test_engine_check_logic_with_a_fake_engine(monkeypatch):
    """The body of the pending check works: the figure of cSlope passes, +1 % on a fixed circle fails, a search above does too."""
    case = cases()[3]
    row = next(r for r in ORACLE["rows"] if (r["id"], r["method"], r["kind"]) == (case["id"], "bishop", "fixed"))

    def fake(fos):
        return lambda binary, model, check, timeout: {"fos": fos, "status": "converged", "error": None, "engine": "fake",
                                                     "warnings": [], "forces": [], "surface": None}

    monkeypatch.setattr(run, "run_ogs", fake(row["fos"]))
    assert engine_check("ogs", case, "bishop", "fixed")[0] == "OK"
    monkeypatch.setattr(run, "run_ogs", fake(row["fos"] * 1.01))
    assert engine_check("ogs", case, "bishop", "fixed")[0] == "FALLA"
    search = next(r for r in ORACLE["rows"] if (r["id"], r["method"], r["kind"]) == (case["id"], "bishop", "search"))
    monkeypatch.setattr(run, "run_ogs", fake(search["fos"] * 1.02))
    assert engine_check("ogs", case, "bishop", "search")[0] == "FALLA"
    monkeypatch.setattr(run, "run_ogs", fake(search["fos"] * 0.9))              # a lower FS in a search is not conservative-failing
    assert engine_check("ogs", case, "bishop", "search")[0] == "OK"
