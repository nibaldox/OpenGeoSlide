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
    assert run.summarize_m1(rows) == {"OK": 1, "FALLA": 1, "sin dato": 1, "N": 3, "retenidos": 0, "search": 1, "fixed": 2}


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


class RetainedFailure(Exception):
    """El fallo retenido de `hold.json` (E18l §4b): el único que el `xfail` acepta. Cualquier otro resultado es un fallo."""


# E18l §4b: la causa exacta de cada retenido. M1-BB-02 con Spencer en el círculo fijo: `not_converged` sin FS y con el
# aviso `no_lambda_root` (E18i). Otro resultado, aunque sea `converged` con FS 1000, no es la causa retenida.
RETAINED_CAUSE = {"M1-BB-02|spencer|fixed": ("not_converged", "no_lambda_root")}


def is_retained_cause(key: str, ogs: dict) -> bool:
    """True when the ogs result is exactly the retained cause of `key` (status, no FS and the only warning of the cause)."""
    if key not in RETAINED_CAUSE:
        return False
    status, warning = RETAINED_CAUSE[key]
    return (ogs.get("error") is None and ogs.get("status") == status and ogs.get("fos") is None
            and list(ogs.get("warnings") or []) == [warning])


def is_retained_tension_cause(case_id: str, method: str, kind: str) -> bool:
    """E18q §2 quater: True when the reference of the check is inconclusive for exactly its recorded tension cause (the
    retained entries of hold.json that name the tension rule). Its reference is cSlope's, so the ogs side is not compared."""
    key = f"{case_id}|{method}|{kind}"
    spec = run.load_m1_hold_tension().get(key)
    if spec is None:
        return False
    cslope = pytest.importorskip("cslope")
    case = next(c for c in m1_cases() if c["id"] == case_id)
    ref = run.m1_medicion.reference(case["model"], {"method": method, "kind": kind},
                                    lambda doc: run.run_cslope(cslope, doc))
    return run.m1_medicion.tension_cause_matches(ref["tension"], spec)


def check_against_oracle(case_id: str, method: str, kind: str, ogs: dict) -> None:
    """El criterio E9b del check contra el oráculo. Un retenido exacto lanza RetainedFailure; el resto, AssertionError.
    E18q §2 quater (corregido): un retenido por la ley de tracción se acepta solo si el FS de ogs cumple el criterio del
    check frente al FS de cSlope (búsqueda: ogs ≤ 1,01·cSlope; fija: |Δ| ≤ 0,5 %); fuera de criterio es AssertionError."""
    key = f"{case_id}|{method}|{kind}"
    if is_retained_cause(key, ogs):
        raise RetainedFailure(run.load_m1_hold()[key])
    ref = oracle_fos(case_id, method, kind)
    verdict, reason = run.evaluate(kind, ogs, {"fos": ref, "status": "converged", "error": None, "warnings": []})
    if is_retained_tension_cause(case_id, method, kind):
        if verdict in run.PASS_VERDICTS:
            raise RetainedFailure(run.load_m1_hold()[key])
        raise AssertionError(f"{case_id} {method} {kind}: retenido por tracción, pero ogs {ogs['fos']} sale del criterio "
                             f"frente a cSlope {ref}: {reason}")
    assert verdict in run.PASS_VERDICTS, f"{case_id} {method} {kind}: ogs {ogs['fos']} frente a cSlope {ref}: {reason}"


def _plan_params() -> list:
    """Un parámetro por check; los retenidos (`cases_m1/hold.json`) van como xfail estricto que solo acepta su causa exacta
    (`raises=RetainedFailure`, E18l §4b): otro fallo de ese check sale como falla, y si la causa deja de salir, el test avisa."""
    hold = run.load_m1_hold()
    params = []
    for i, (case, method, kind) in enumerate(run.m1_plan(m1_cases())):
        key = f"{case['id']}|{method}|{kind}"
        marks = ([pytest.mark.xfail(reason="retenido: " + hold[key][:160], strict=True, raises=RetainedFailure)]
                 if key in hold else [])
        params.append(pytest.param(i, id=f"{case['id']}-{method}-{kind}", marks=marks))
    return params


def test_m1_hold_lists_only_checks_of_the_plan_and_each_one_has_a_cause():
    hold = run.load_m1_hold()
    plan = {f"{case['id']}|{method}|{kind}" for case, method, kind in run.m1_plan(m1_cases())}
    assert set(hold) <= plan and all(len(cause) > 80 for cause in hold.values())
    # E18g: JNT (200 dovelas) salió; BB-02 Spencer espera el arreglo del lazo (E18l §4b). E18q §2 quater: CUR-02 Bishop,
    # búsqueda y fijo, se retienen con la causa de la ley de tracción.
    assert set(hold) == {"M1-BB-02|spencer|fixed", "M1-CUR-02|bishop|fixed", "M1-CUR-02|bishop|search"}
    assert set(run.load_m1_hold_tension()) == {"M1-CUR-02|bishop|fixed", "M1-CUR-02|bishop|search"}


@pytest.mark.parametrize("index", _plan_params())
def test_m1_ogs_against_the_recorded_oracle_with_the_e9b_criteria(engine, index):
    case, method, kind = run.m1_plan(m1_cases())[index]
    ogs = run.harness_run.run_ogs(engine, case["model"], {"method": method, "kind": kind}, run.OGS_TIMEOUT_S)
    check_against_oracle(case["id"], method, kind, ogs)


def test_m1_retained_classifier_accepts_only_the_exact_cause():
    """E18l §4b: tres entradas. La causa exacta se acepta (RetainedFailure); `converged` con FS 1000 (la inyección de la
    lente A) y `not_converged` con otra causa fallan (AssertionError)."""
    key = "M1-BB-02|spencer|fixed"
    exact = {"error": None, "status": "not_converged", "fos": None, "warnings": ["no_lambda_root"]}
    injected = {"error": None, "status": "converged", "fos": 1000.0, "warnings": []}
    other = {"error": None, "status": "not_converged", "fos": None, "warnings": ["nonlinear_not_converged"]}
    assert is_retained_cause(key, exact) is True
    assert is_retained_cause(key, injected) is False
    assert is_retained_cause(key, other) is False
    with pytest.raises(RetainedFailure):
        check_against_oracle("M1-BB-02", "spencer", "fixed", exact)
    with pytest.raises(AssertionError):
        check_against_oracle("M1-BB-02", "spencer", "fixed", injected)
    with pytest.raises(AssertionError):
        check_against_oracle("M1-BB-02", "spencer", "fixed", other)


def test_m1_retained_tension_classifier_accepts_only_the_recorded_cause():
    """E18q §2 quater: la causa de CUR-02 es la ley de tracción con sus cifras (banda, σ′n −0,547769, cSlope 2,80591, τ 3).
    Otras causas no se aceptan: otro material, otras cifras, ninguna causa de tracción (un FS fuera de tolerancia sin
    dovelas en tracción) o una causa de cSlope distinta del retenido."""
    spec = run.load_m1_hold_tension()["M1-CUR-02|bishop|fixed"]
    exact = {"rel": 0.0155, "material": "banda", "sigma": -0.5477685212692586, "resist": 2.8059064410160572, "tau": 3.0}
    match = run.m1_medicion.tension_cause_matches
    assert match(exact, spec) is True
    assert match({**exact, "material": "otra"}, spec) is False
    assert match({**exact, "sigma": -0.5477, "resist": 2.8059}, spec) is False
    assert match({**exact, "resist": 2.9}, spec) is False
    assert match({**exact, "tau": 2.0}, spec) is False
    assert match(None, spec) is False                        # sin causa de tracción: la referencia no es esta
    ok_ogs = {"fos": 1.117437365446303, "status": "converged", "error": None, "warnings": []}
    cs_ref = {"fos": 1.1172578397418003, "status": "converged", "error": None, "warnings": []}
    row = {"case_id": "M1-CUR-02", "method": "bishop", "kind": "fixed", "verdict": "referencia no concluyente",
           "m1": {"tension": None}, "ogs": ok_ogs, "cslope": cs_ref}
    assert run.m1_held_ok(row, run.load_m1_hold_tension()) is False          # sin causa de tracción
    row["m1"] = {"tension": exact}
    assert run.m1_held_ok(row, run.load_m1_hold_tension()) is True           # causa exacta y ogs en criterio
    row["ogs"] = {**ok_ogs, "fos": 1000.0}                                   # FS de ogs inyectado fuera del criterio
    assert run.m1_held_ok(row, run.load_m1_hold_tension()) is False
    # una causa distinta del retenido de BB-02 (sin entrada de tracción) se mantiene por su entrada, como en E18l §4b
    assert run.m1_held_ok({"case_id": "M1-BB-02", "method": "spencer", "kind": "fixed", "m1": {}}, {}) is True


def test_m1_cur02_retained_tension_needs_ogs_inside_the_check_criterion():
    """E18q §2 quater (corregido): el retenido de CUR-02 por la ley de tracción exige, además, que el FS de ogs cumpla el
    criterio del check frente a cSlope (búsqueda ogs ≤ 1,01·cSlope; fija |Δ| ≤ 0,5 %). Con la causa exacta y un FS de ogs
    inyectado fuera del criterio (1000), no se acepta: AssertionError, no RetainedFailure. BB-02 no cambia (su causa es ogs)."""
    for kind in ("fixed", "search"):
        ref = oracle_fos("M1-CUR-02", "bishop", kind)
        with pytest.raises(RetainedFailure):                                  # FS de ogs en el criterio: retenido
            check_against_oracle("M1-CUR-02", "bishop", kind,
                                 {"error": None, "status": "converged", "fos": ref, "warnings": []})
        with pytest.raises(AssertionError, match="sale del criterio"):        # FS inyectado fuera: no se acepta
            check_against_oracle("M1-CUR-02", "bishop", kind,
                                 {"error": None, "status": "converged", "fos": 1000.0, "warnings": []})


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


# ------------------------------------------------------------------ identidades de juntas con ley no lineal (G2, ≤ 1e-9)
# E1 no pudo probarlas sin la ley de E2: se prueban aquí, en ogs, con los cinco métodos y en dos geometrías (el modelo y su espejo).

ALL_METHODS = ("bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected")
# σ′n mínimo que ogs informa por dovela con ley no lineal, por id de modelo. G2 pide las identidades "sin tracción": en σ′n ≤ 0 la curva da
# τ = max(0, τ(0)) y la junta Barton-Bandis τ = 0 (F8.2, F8.3), mientras que Mohr-Coulomb da c + σ′n·tan φ; con tracción ya no son iguales.
MIN_SIGMA: dict[str, float] = {}


def _all_methods_fos(exe: str, model: dict, tmp_path) -> dict[str, float]:
    """FS de los cinco métodos en el círculo fijo del modelo (sin búsqueda), en una sola corrida de ogs."""
    import subprocess
    doc = json.loads(json.dumps(model))
    doc["analysis"]["methods"] = list(ALL_METHODS)
    doc["analysis"].pop("search", None)
    path = tmp_path / f"{doc['meta']['id']}.ogs.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    proc = subprocess.run([exe, "analyze", str(path)], capture_output=True, text=True, timeout=run.OGS_TIMEOUT_S)
    assert proc.returncode == 0, proc.stderr[:300]
    out = {}
    for res in json.loads(proc.stdout)["results"]:
        assert res["status"] == "converged" and res["fos"] is not None, (doc["meta"]["id"], res["method"], res["status"])
        out[res["method"]] = res["fos"]
        for sl in ((res.get("strength") or {}).get("slices", [])):
            if sl.get("normal_stress") is None:
                continue
            MIN_SIGMA[doc["meta"]["id"]] = min(MIN_SIGMA.get(doc["meta"]["id"], math.inf), sl["normal_stress"])
    assert sorted(out) == sorted(ALL_METHODS)
    return out


def _joint_variant(base_id: str, mid: str, joint_strength: dict, rock: dict | None = None, residual: bool = False,
                   a: float = 8.0, b: float = 25.0) -> dict:
    """El modelo `base_id` (junta en contra del talud, o su espejo) con otra ley de junta y una ventana con rampa (a < b)."""
    model = json.loads(json.dumps({m["meta"]["id"]: m for m in build_m1.models()}[base_id]))
    model["meta"] = {"id": mid, "title": mid}
    # círculo y dovelas propios de las identidades: el crítico a 200 dovelas de la batería (E18g) deja dovelas en tracción (σ′n < 0), donde la ley
    # no lineal y Mohr-Coulomb difieren por diseño (F8.2, F8.3); este círculo, el crítico de cSlope a 50 dovelas, tiene σ′n > 0 en todas
    model["analysis"]["slices"] = 50
    model["analysis"]["surface"] = {"type": "circle", "xc": IDENTITY_CIRCLES[base_id][0], "yc": IDENTITY_CIRCLES[base_id][1], "r": IDENTITY_CIRCLES[base_id][2]}
    (material,) = model["materials"]
    material.update(rock or {})
    joint = material["joints"][0]
    joint.update(a=a, b=b, strength=joint_strength)
    if residual:
        model["analysis"]["strength_state"] = "residual"
    return model


IDENTITY_CIRCLES = {"M1-JNT-01": (14.269360617643855, 69.08694243727459, 59.364152797272766),
                    "M1-JNT-03": (55.730639382356145, 69.08694243727459, 59.364152797272766)}
JOINT_BASES = ("M1-JNT-01", "M1-JNT-03")          # en contra del talud, hacia -x y hacia +x (el espejo)


@pytest.mark.parametrize("base", JOINT_BASES)
def test_m1_joint_barton_bandis_with_jrc_zero_is_a_mohr_coulomb_joint_0_phi_r(engine, tmp_path, base):
    """JRC = 0: τ = σ′n·tan φr, la junta Mohr-Coulomb (c = 0, φr); la dovela entra al lazo y converge al mismo FS (≤ 1e-9)."""
    bb = _joint_variant(base, "T-bb0", {"model": "barton_bandis", "phi_r": 18.0, "jrc": 0.0, "jcs": 5000.0})
    mc_joint = _joint_variant(base, "T-mc0", {"model": "mohr_coulomb", "cohesion": 0.0, "friction_angle": 18.0})
    got, ref = _all_methods_fos(engine, bb, tmp_path), _all_methods_fos(engine, mc_joint, tmp_path)
    assert MIN_SIGMA["T-bb0"] > 0.0, MIN_SIGMA["T-bb0"]
    for method in ALL_METHODS:
        assert math.isclose(got[method], ref[method], rel_tol=1e-9), (base, method, got[method], ref[method])
    # el control: con JRC = 8 la junta es más fuerte y el FS cambia (la fila no es ociosa)
    rough = _joint_variant(base, "T-bb8", {"model": "barton_bandis", "phi_r": 18.0, "jrc": 8.0, "jcs": 5000.0})
    assert _all_methods_fos(engine, rough, tmp_path)["bishop"] > 1.001 * ref["bishop"]


@pytest.mark.parametrize("base", JOINT_BASES)
def test_m1_joint_with_a_straight_curve_is_the_equivalent_mohr_coulomb_joint(engine, tmp_path, base):
    """Una curva recta (0, c)–(1000, c + 1000·tan φ) es la junta Mohr-Coulomb (c, φ) (≤ 1e-9, todos los métodos)."""
    c, phi = 4.0, 35.0        # (4, 17) deja una dovela con σ′n = −0,008 kPa y la identidad se rompe en 9e-7 (tracción, F8.3): ver MIN_SIGMA
    line = _joint_variant(base, "T-sn", {"model": "shear_normal",
                                         "strength_curve": [[0.0, c], [1000.0, c + 1000.0 * math.tan(math.radians(phi))]]})
    mc_joint = _joint_variant(base, "T-mcj", {"model": "mohr_coulomb", "cohesion": c, "friction_angle": phi})
    got, ref = _all_methods_fos(engine, line, tmp_path), _all_methods_fos(engine, mc_joint, tmp_path)
    assert MIN_SIGMA["T-sn"] > 0.0, MIN_SIGMA["T-sn"]
    for method in ALL_METHODS:
        assert math.isclose(got[method], ref[method], rel_tol=1e-9), (base, method, got[method], ref[method])


@pytest.mark.parametrize("base", JOINT_BASES)
def test_m1_barton_bandis_joint_in_the_residual_state_has_jrc_zero(engine, tmp_path, base):
    """F8.6: con `strength_state` residual la junta Barton-Bandis toma JRC = 0 (τ = σ′n·tan φr); la roca Mohr-Coulomb usa su residual."""
    rock = {"residual": {"cohesion": 20.0, "friction_angle": 30.0}}      # residual igual al pico en la roca: solo cambia la junta
    residual = _joint_variant(base, "T-res", {"model": "barton_bandis", "phi_r": 18.0, "jrc": 8.0, "jcs": 5000.0}, rock, residual=True)
    mc_joint = _joint_variant(base, "T-mcr", {"model": "mohr_coulomb", "cohesion": 0.0, "friction_angle": 18.0})
    got, ref = _all_methods_fos(engine, residual, tmp_path), _all_methods_fos(engine, mc_joint, tmp_path)
    assert MIN_SIGMA["T-res"] > 0.0, MIN_SIGMA["T-res"]
    for method in ALL_METHODS:
        assert math.isclose(got[method], ref[method], rel_tol=1e-9), (base, method, got[method], ref[method])
    peak = _joint_variant(base, "T-pk", {"model": "barton_bandis", "phi_r": 18.0, "jrc": 8.0, "jcs": 5000.0}, rock)
    assert _all_methods_fos(engine, peak, tmp_path)["bishop"] > 1.001 * got["bishop"]      # el pico es más fuerte: la fila no es ociosa


# ------------------------------------------------------------------ Compound Strength: criterio de un lado (E18a §4, E18f)

COMPOUND_CASES = {"COMPOUND-I": ROOT / "verification" / "pending" / "M1" / "COMPOUND-I.json",       # E18f: la aceptación compara a dos lados
                  "COMPOUND-D": ROOT / "verification" / "cases" / "COMPOUND-D.json"}


@pytest.mark.parametrize("cid", sorted(COMPOUND_CASES))
def test_m1_compound_one_sided_criterion(engine, cid, capsys):
    """FS ≤ publicado·(1 + 3,45 %) y FS ≥ 0,9·publicado (E18a §4); la tolerancia del caso no cambia. Imprime FS, publicado y Δ con signo."""
    case = json.loads(COMPOUND_CASES[cid].read_text(encoding="utf-8"))
    (check,) = case["checks"]
    assert (check["method"], check["kind"], check["tolerance"]) == ("morgenstern_price", "search", 0.0345)
    ogs = run.harness_run.run_ogs(engine, case["model"], check, run.OGS_TIMEOUT_S)
    assert ogs["status"] == "converged" and ogs["fos"] is not None, (ogs["status"], ogs["error"])
    published, fos = check["published"], ogs["fos"]
    delta = 100.0 * (fos - published) / published
    with capsys.disabled():
        print(f"\n{cid}: FS ogs {fos:.5f} · publicado {published} · Δ {delta:+.2f} % · límites [{0.9 * published:.4f}, {published * 1.0345:.4f}]")
    assert fos <= published * (1.0 + check["tolerance"]), f"{cid}: FS {fos:.5f} sobre el publicado + 3,45 %: FALLA"
    assert fos >= 0.9 * published, f"{cid}: FS {fos:.5f} < 0,9·publicado: el coordinador lo investiga antes de aceptar el caso"

