"""Pruebas de `verification/prob/` (criterios, casos, arnés). Se corren con

    env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python -m pytest verification/prob -q

No necesitan el motor nuevo: el arnés se prueba contra un `ogs` de mentira (un script de Python) que contesta con la referencia
de identidad de cada caso, y contra otro que se comporta como el CLI v0.7.0 (no lee la versión 0.9). Los checks `oracle_mc` y
`programs` de Monte Carlo usan el SE de las muestras del motor; el `ogs` de mentira las inventa con la media y la desviación de
la referencia (una lognormal), así que esas pruebas comprueban el cableado, no la estadística: la banda `tol_caso` sola ya es
el mínimo de lo que permite el criterio, y se prueba aparte, sin muestras.
"""
from __future__ import annotations

import copy
import glob
import json
import math
import os
import random
import stat
import subprocess
import sys
import textwrap

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "mining"))
# Con `pytest verification` en un solo proceso, `verification/differential/test_differential.py` ya dejó su propio
# `build_cases` en `sys.modules`. Sin esto, el `import` de abajo (y el de `build_mining`) lo reusaría, y
# `build_cases.stems` y `CSLOPE_CREDIT` no existirían. Se carga el de esta carpeta, que queda en estas referencias, y
# después se repone el ajeno: la batería diferencial (`run.py`) lo vuelve a importar mientras corren sus pruebas.
_FOREIGN_BUILD_CASES = sys.modules.get("build_cases")
if _FOREIGN_BUILD_CASES is not None and os.path.dirname(os.path.abspath(_FOREIGN_BUILD_CASES.__file__ or "")) != HERE:
    del sys.modules["build_cases"]
else:
    _FOREIGN_BUILD_CASES = None
import build_cases  # noqa: E402
import build_mining  # noqa: E402
import criteria  # noqa: E402
import models  # noqa: E402
import run  # noqa: E402

if _FOREIGN_BUILD_CASES is not None:
    sys.modules["build_cases"] = _FOREIGN_BUILD_CASES

CASES_DIR = os.path.join(HERE, "cases")


def load(path: str) -> dict:
    with open(path) as f:
        return json.load(f)


def all_cases() -> list[dict]:
    return [load(p) for p in sorted(glob.glob(os.path.join(CASES_DIR, "*.json")))]


def row_cases() -> list[dict]:
    return [c for c in all_cases() if "row" in c["source"]]


def mining_cases() -> list[dict]:
    return [c for c in all_cases() if c["source"].get("mining")]


def ref_of(case: dict) -> dict:
    (ident,) = [k for k in case["checks"] if k["criterion"] == "identity" and k["method"] == case["checks"][0]["method"]][:1]
    return load(os.path.join(REPO, ident["reference"]))


# ------------------------------------------------------------------------------------------------------- los casos
def test_the_26_rows_are_cases_and_the_cases_are_up_to_date():
    stems = build_cases.stems()
    assert len(stems) == 26
    rows = row_cases()
    assert len(rows) == 26
    assert len({c["id"] for c in all_cases()}) == len(all_cases()), "ids de caso repetidos"
    for stem in stems:
        case = build_cases.case_of(stem)
        on_disk = load(os.path.join(CASES_DIR, case["id"] + ".json"))
        assert on_disk == json.loads(build_cases.dump(case)), f"{case['id']}: cases/ no está al día, corra build_cases.py"


def test_every_row_has_its_identity_and_the_criteria_of_e19a7():
    binding_programs_mc = binding_programs_taylor = 0
    for c in row_cases():
        assert c["model"]["version"] == "0.9"
        rel = c["model"]["analysis"]["probabilistic"]["reliability"]
        kinds = [k["criterion"] for k in c["checks"]]
        assert kinds.count("identity") == 1
        ident = c["checks"][kinds.index("identity")]
        assert ident["binding"] is True
        assert os.path.isfile(os.path.join(REPO, ident["reference"])), ident["reference"]
        if rel["method"] == "taylor":
            assert "oracle_taylor" in kinds and "oracle_mc" not in kinds
        else:
            assert "oracle_mc" in kinds and rel["samples"] == 10000 and rel["seed"] == 0
        for k in c["checks"]:
            if k["criterion"] == "programs" and k["binding"]:
                if rel["method"] == "taylor":
                    binding_programs_taylor += 1
                else:
                    binding_programs_mc += 1
    # FILAS.md §4.2: 10 filas MC con la banda programs vinculante; m2_rows.rs la exige además en los 3 Taylor con programs
    assert binding_programs_mc == 10
    assert binding_programs_taylor == 3


def test_v062_rows_are_decided_by_the_f92_band_and_their_oracle_check_is_informative():
    v062 = [c for c in row_cases() if c["id"].startswith("V062")]
    assert len(v062) == 9
    for c in v062:
        by = {k["criterion"]: k for k in c["checks"]}
        assert by["oracle_mc"]["binding"] is False
        assert by["ref_f92"]["binding"] is True and len(by["ref_f92"]["band"]) == 2
        assert by["programs"]["binding"] is False


def test_the_references_are_the_figures_of_the_rows():
    for c in row_cases():
        ref = ref_of(c)
        (r,) = ref["reliability"]["results"]
        rel = c["model"]["analysis"]["probabilistic"]["reliability"]
        assert r["method"] == c["checks"][0]["method"] and r["status"] == "converged"
        if rel["method"] == "taylor":
            assert r["n_failed"] == 0 and "pof" not in r
        else:
            assert r["n_valid"] + r["n_failed"] == rel["samples"]
            assert "samples" not in r, "la referencia no guarda las muestras"
        assert ref["_meta"]["fila"] and ref["_meta"]["ref_prob_sha256"]


# --------------------------------------------------------------------------------------------- batería de minería
def test_mining_battery_has_three_models_with_taylor_and_monte_carlo_and_is_up_to_date():
    cases = {c["id"]: c for c in mining_cases()}
    assert sorted(cases) == sorted(i for i, *_ in build_mining.CASE_LIST)
    assert {c["model"]["meta"]["id"].split("_napa")[0] for c in cases.values()} == {"rajo_hoek_brown", "botadero_mohr_coulomb", "relave_su_gradiente"}
    oracle = load(build_mining.ORACLE_OUT)
    for item in build_mining.CASE_LIST:
        case = build_mining.case_for(item, oracle)
        assert cases[case["id"]] == json.loads(build_cases.dump(case)), f"{case['id']}: cases/ no está al día, corra build_mining.py --stage cases"
    assert {rel_of(c) for i, c in cases.items() if i.endswith("-taylor")} == {"taylor"}
    assert {rel_of(c) for i, c in cases.items() if i.endswith("-mc")} == {"monte_carlo"}
    assert rel_of(cases["MIN-rajo-napa-kh-lhs"]) == "latin_hypercube"


def rel_of(case: dict) -> str:
    return case["model"]["analysis"]["probabilistic"]["reliability"]["method"]


def test_mining_models_use_a_fixed_surface_from_the_bishop_search_and_variables_of_every_kind():
    surfaces = load(build_mining.SURFACES)
    assert sorted(surfaces) == sorted(models.MODELS)
    params = set()
    for c in mining_cases():
        a = c["model"]["analysis"]
        assert c["model"]["version"] == "0.9" and "search" not in a and a["surface"]["type"] == "circle"
        mid = {i: m for i, m, *_ in build_mining.CASE_LIST}[c["id"]]
        assert a["surface"] == surfaces[mid]["surface"]
        for v in a["probabilistic"]["variables"]:
            params.add(v["target"].get("param") or v["target"].get("water") or "seismic")
        # las variables del bloque son las de `models.variables` (salvo la variante de napa y kh)
        if c["id"] != "MIN-rajo-napa-kh-lhs":
            assert a["probabilistic"]["variables"] == models.variables(mid)[0]
            assert a["probabilistic"]["correlations"] == models.variables(mid)[1]
    assert {"gsi", "mi", "ucs", "disturbance", "unit_weight", "cohesion", "friction_angle", "undrained_strength",
            "strength_gradient", "piezometric_shift", "seismic"} <= params, params


def test_mining_oracle_checks_are_the_ones_the_tolerances_say_and_the_variant_is_identity_only():
    for c in mining_cases():
        methods = c["model"]["analysis"]["methods"]
        by = {}
        for k in c["checks"]:
            by.setdefault(k["method"], []).append(k)
        assert sorted(by) == sorted(methods)
        for method, ks in by.items():
            kinds = [k["criterion"] for k in ks]
            assert kinds.count("identity") == 1
            if c["id"] == "MIN-rajo-napa-kh-lhs":
                assert kinds == ["identity"]
            elif rel_of(c) == "taylor":
                assert "oracle_taylor" in kinds and all(k["tol_rel"] == 0.005 for k in ks if k["criterion"] == "oracle_taylor")
            else:
                for k in ks:
                    if k["criterion"] == "oracle_mc":
                        # E19b.5: la PoF a 0,10 relativo a la referencia (el 0,02 absoluto no discriminaba con PoF de 0,01-0,04)
                        if k["quantity"] == "pof":
                            assert k["tol_caso_rel"] == 0.10 and k["tol_caso"] == 0.10 * k["ref"] and 0.0 < k["ref"] < 0.2, k
                        else:
                            assert k["tol_caso"] == 0.04
                        assert k["seeds"] == 20 and k["se_ref"] > 0
        if c["id"].startswith("MIN-rajo-") and c["id"] != "MIN-rajo-napa-kh-lhs":
            assert methods == ["bishop"]  # con Spencer el motor no converge en el rajo HB (no_lambda_root): ver README


def test_mining_oracle_summary_has_20_seeds_per_model_and_method_and_the_oracle_agrees_with_the_reference_in_the_mean():
    oracle = load(build_mining.ORACLE_OUT)
    assert oracle["semillas"] == list(range(20)) and oracle["muestras"] == 10000
    res = oracle["resultados"]
    assert sorted(res) == sorted(f"{m}|{x}" for m in models.MODELS for x in ("bishop", "spencer"))
    for key, r in res.items():
        assert len(r["mc"]["pf_by_seed"]) == 20 and len(r["mc"]["beta_lognormal_by_seed"]) == 20
    # el FS del oráculo en la media coincide con el de ref_prob (CLI v0.7.0) a 0,5 % (E9b, superficie fija)
    for case_id in ("MIN-rajo-taylor", "MIN-botadero-taylor", "MIN-relave-taylor"):
        ref = load(os.path.join(HERE, "refs", case_id + ".json"))
        mid = {"rajo": "rajo_hoek_brown", "botadero": "botadero_mohr_coulomb", "relave": "relave_su_gradiente"}[case_id.split("-")[1]]
        for r in ref["reliability"]["results"]:
            o = res[f"{mid}|{r['method']}"]["taylor"]["fos"]
            center = r["fos"]["at_model_values"]  # Taylor (E19c.2): F en los valores del modelo, no una media
            assert abs(center - o) <= 0.005 * o, (case_id, r["method"], center, o)


# ------------------------------------------------------------------------------------------- criterios, por unidad
def test_close_is_1e_minus_12_relative_or_1e_minus_15_absolute():
    assert criteria.close(1.0, 1.0 + 0.9e-12)
    assert not criteria.close(1.0, 1.0 + 2e-12)
    assert criteria.close(0.0, 9e-16)
    assert not criteria.close(0.0, 2e-15)
    assert criteria.close(1e-20, 5e-20)  # cerca de 0 vale el piso absoluto


def make_result(**kw) -> dict:
    r = {"method": "bishop", "status": "converged", "n_valid": 1000, "n_failed": 0,
         "fos": {"mean": 1.2, "sd": 0.2}, "pof": {"count": 100, "value": 0.1},
         "beta": {"normal": 1.0, "lognormal": 1.1, "pof_normal": 0.158, "pof_lognormal": 0.135}}
    r.update(kw)
    return r


def test_identity_compares_the_taylor_center_the_warning_the_not_at_mean_list_and_the_achieved_correlation():
    """E19c.2 y E19c.4: el centro de Taylor es `fos.at_model_values`; el aviso `taylor_not_at_mean` y su lista, y la
    `correlation_achieved` del informe (a nivel de `reliability`), se comparan con la referencia."""
    nam = [{"variable": "phi", "value": 8.5, "sd": 8.5, "effective_mean": 10.94, "effective_sd": 6.74}]
    taylor = make_result(fos={"at_model_values": 2.97, "sd": 0.95}, warnings=["taylor_not_at_mean"], pof=None,
                         taylor={"fos_at_model_values": 2.97, "sd": 0.95, "terms": [], "not_at_mean": nam})
    achieved = {"pearson": [[1.0, -0.84], [-0.84, 1.0]], "spearman": [[1.0, -0.89], [-0.89, 1.0]]}
    ref = {"reliability": {"results": [copy.deepcopy(taylor)], "correlation_achieved": copy.deepcopy(achieved)}}
    report = {"reliability": {"results": [copy.deepcopy(taylor)], "correlation_achieved": copy.deepcopy(achieved)}}
    chk = {"criterion": "identity", "method": "bishop", "reference": "x"}
    assert criteria.check_identity(chk, taylor, ref, report)["status"] == "pass"
    # el centro de Taylor
    off = copy.deepcopy(taylor)
    off["fos"]["at_model_values"] *= 1 + 1e-9
    assert "fos.at_model_values" in criteria.check_identity(chk, off, ref, report)["detail"]
    # el aviso que falta
    nowarn = copy.deepcopy(taylor)
    nowarn["warnings"] = []
    assert "warnings" in criteria.check_identity(chk, nowarn, ref, report)["detail"]
    # la lista de variables y sus momentos efectivos
    other = copy.deepcopy(taylor)
    other["taylor"]["not_at_mean"][0]["effective_sd"] *= 1 + 1e-9
    assert "effective_sd" in criteria.check_identity(chk, other, ref, report)["detail"]
    other["taylor"]["not_at_mean"] = []
    assert "taylor.not_at_mean" in criteria.check_identity(chk, other, ref, report)["detail"]
    # la correlación lograda: un número, y el campo que falta
    rep2 = copy.deepcopy(report)
    rep2["reliability"]["correlation_achieved"]["pearson"][0][1] = -0.8401
    assert "correlation_achieved.pearson[0][1]" in criteria.check_identity(chk, taylor, ref, rep2)["detail"]
    rep3 = copy.deepcopy(report)
    del rep3["reliability"]["correlation_achieved"]
    assert "ausente en el motor" in criteria.check_identity(chk, taylor, ref, rep3)["detail"]
    # las evaluaciones fallidas de Taylor (E19c.5) se comparan como lista exacta
    failed = {"variable": "gamma", "direction": "minus", "cause": "invalid: invalid_unit_weight_sat"}
    ref_f = {"reliability": {"results": [make_result(failed_evaluations=[failed])]}}
    assert criteria.check_identity(chk, make_result(failed_evaluations=[dict(failed, direction="plus")]), ref_f)["status"] == "fail"


def test_identity_detects_a_count_and_a_figure_off_by_more_than_1e_minus_12():
    ref = {"reliability": {"results": [make_result()]}}
    chk = {"criterion": "identity", "method": "bishop", "reference": "x"}
    ok = criteria.check_identity(chk, make_result(), ref)
    assert ok["status"] == "pass"
    bad = criteria.check_identity(chk, make_result(n_failed=1), ref)
    assert bad["status"] == "fail" and "n_failed" in bad["detail"]
    mean = make_result(fos={"mean": 1.2 * (1 + 3e-12), "sd": 0.2})
    assert criteria.check_identity(chk, mean, ref)["status"] == "fail"
    near = make_result(fos={"mean": 1.2 * (1 + 5e-13), "sd": 0.2})
    assert criteria.check_identity(chk, near, ref)["status"] == "pass"
    nullb = make_result(beta={"normal": None, "lognormal": None, "pof_normal": None, "pof_lognormal": None})
    assert criteria.check_identity(chk, nullb, ref)["status"] == "fail"  # un null donde la referencia trae un número
    assert criteria.check_identity(chk, make_result(), None)["status"] == "fail"


def test_identity_compares_the_cause_of_the_failed_samples_and_the_fields_of_e19b():
    """E19b.4: la identidad con `ref_prob.py` compara también la causa de las fallidas, las cotas de la PoF, `failures_seen_by`
    y los avisos (la causa era `truncated_mass` en la referencia, `no_lambda_root` en el motor)."""
    chk = {"criterion": "identity", "method": "spencer", "reference": "x"}
    failed = {"n_valid": 1768, "n_failed": 232, "pof": {"count": 14, "value": 14 / 1768, "bounds": {"low": 0.007, "high": 0.123}},
              "failures": [{"status": "not_converged", "reason": "no_lambda_root", "count": 232}],
              "failures_seen_by": [{"method": "bishop", "n_converged": 232, "n_below_one": 23}],
              "warnings": ["probabilistic_failed_samples", "pof_failed_sensitive"]}
    ref = {"reliability": {"results": [make_result(method="spencer", **failed)]}}
    assert criteria.check_identity(chk, make_result(method="spencer", **failed), ref)["status"] == "pass"
    other = copy.deepcopy(failed)
    other["failures"][0]["reason"] = "truncated_mass"
    bad = criteria.check_identity(chk, make_result(method="spencer", **other), ref)
    assert bad["status"] == "fail" and "failures" in bad["detail"] and "truncated_mass" in bad["detail"]
    other = copy.deepcopy(failed)
    other["pof"]["bounds"]["high"] = 0.124
    assert "pof.bounds.high" in criteria.check_identity(chk, make_result(method="spencer", **other), ref)["detail"]
    other = copy.deepcopy(failed)
    other["failures_seen_by"][0]["n_below_one"] = 22
    assert "failures_seen_by" in criteria.check_identity(chk, make_result(method="spencer", **other), ref)["detail"]
    other = copy.deepcopy(failed)
    del other["failures_seen_by"]
    assert criteria.check_identity(chk, make_result(method="spencer", **other), ref)["status"] == "fail"
    other = copy.deepcopy(failed)
    other["warnings"] = ["probabilistic_failed_samples"]
    assert "warnings" in criteria.check_identity(chk, make_result(method="spencer", **other), ref)["detail"]
    # sin fallidas: una lista vacía y un campo ausente son lo mismo
    clean = {"reliability": {"results": [make_result(failures=[], warnings=[])]}}
    assert criteria.check_identity({**chk, "method": "bishop"}, make_result(), clean)["status"] == "pass"


def lognormal_samples(mu: float, sd: float, n: int, seed: int = 7) -> list[float]:
    s2 = math.log1p((sd / mu) ** 2)
    rng = random.Random(seed)
    return [math.exp(math.log(mu) - 0.5 * s2 + math.sqrt(s2) * rng.gauss(0.0, 1.0)) for _ in range(n)]


def test_oracle_mc_band_is_max_of_tol_caso_and_3_se_dif():
    fos = lognormal_samples(1.3, 0.3, 2000)
    result = make_result(pof={"count": 400, "value": 0.2}, samples={"fos": fos})
    se = math.sqrt(0.2 * 0.8 / 2000)
    chk = {"criterion": "oracle_mc", "method": "bishop", "quantity": "pof", "ref": 0.2, "tol_caso": 0.001, "se_ref": 0.004, "seeds": 20}
    se_dif = math.sqrt(se**2 + 0.004**2 / 20)
    assert criteria.check_oracle_mc(chk, result)["status"] == "pass"  # |Δ| = 0 siempre pasa
    off = copy.deepcopy(result)
    off["pof"]["value"] = 0.2 + 2.5 * se_dif
    assert criteria.check_oracle_mc(chk, off)["status"] == "pass"  # dentro de 3·SE_dif aunque pase tol_caso
    off["pof"]["value"] = 0.2 + 3.6 * se_dif
    assert criteria.check_oracle_mc(chk, off)["status"] == "fail"
    chk["tol_caso"] = 0.05  # tol_caso manda cuando es mayor
    assert criteria.check_oracle_mc(chk, off)["status"] == "pass"
    nosamples = make_result(pof={"count": 400, "value": 0.2})
    assert criteria.check_oracle_mc(chk, nosamples)["status"] == "fail"  # sin samples.fos no hay SE: falla, no pasa en vacío


def test_oracle_taylor_programs_band_and_published():
    r = make_result(beta={"normal": 1.0, "lognormal": 0.8, "pof_normal": 0.1, "pof_lognormal": 0.2})
    t = {"criterion": "oracle_taylor", "method": "bishop", "quantity": "beta_lognormal", "ref": 0.8, "tol_rel": 0.005}
    assert criteria.check_oracle_taylor(t, r)["status"] == "pass"
    assert criteria.check_oracle_taylor({**t, "ref": 0.8 / 1.0051}, r)["status"] == "fail"
    p = {"criterion": "programs", "method": "bishop", "quantity": "beta_lognormal", "min": 0.75, "max": 0.78, "tol_caso": 0.03}
    assert criteria.check_programs(p, r, False)["status"] == "pass"  # a 0.02 del rango
    assert criteria.check_programs({**p, "max": 0.7}, r, False)["status"] == "fail"  # a 0.1
    pub = {"criterion": "published", "method": "bishop", "quantity": "beta_lognormal", "published": 0.9, "tolerance": 0.03}
    assert criteria.check_published(pub, r)["status"] == "fail"
    band = {"criterion": "ref_f92", "method": "bishop", "quantity": "beta_lognormal", "band": [0.7, 0.9]}
    assert criteria.check_band(band, r)["status"] == "pass"


def test_distance_and_se_match_the_python_reference():
    # ref_prob._moments / se_beta_lognormal: el mismo método delta (se compara con una malla de FS fija)
    fos = lognormal_samples(1.4, 0.25, 5000, seed=3)
    mu, sd, g, k = criteria.moments(fos)
    assert abs(mu - 1.4) < 0.02 and abs(sd - 0.25) < 0.02 and 0.0 < g < 2.0 and 2.0 < k < 8.0
    assert 0.0 < criteria.se_beta_lognormal(fos) < 0.2
    assert criteria.distance_to(0.5, 0.6, 0.8) == pytest.approx(0.1)
    assert criteria.distance_to(0.7, 0.6, 0.8) == 0.0
    assert criteria.distance_to(0.9, 0.6, 0.8) == pytest.approx(0.1)


# --------------------------------------------------------------------------------- el arnés, con un ogs de mentira
STUB = textwrap.dedent(
    '''\
    #!/usr/bin/env python3
    """ogs de mentira: contesta con la referencia de identidad del caso cuyo modelo recibe (con `PERTURB` mueve la media)."""
    import glob, json, math, os, random, sys
    mode = os.environ.get("STUB_MODE", "ref")
    if sys.argv[1] == "--version":
        print("ogs-stub"); sys.exit(0)
    model = json.load(open(sys.argv[2]))
    if mode == "v07" and model.get("version") == "0.9":
        print('ogs: InvalidModel: version debe ser "0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7" o "0.8", no "0.9"', file=sys.stderr); sys.exit(2)
    if "probabilistic" not in model["analysis"]:
        print(json.dumps({"results": []})); sys.exit(0)
    rel = model["analysis"]["probabilistic"]["reliability"]
    store = rel.pop("store_samples", None)
    for p in glob.glob(os.path.join(os.environ["STUB_CASES"], "*.json")):
        case = json.load(open(p))
        crel = case["model"]["analysis"]["probabilistic"]["reliability"]
        crel.pop("store_samples", None)  # el arnés lo fija en los Monte Carlo y LHS: se compara sin él
        if case["model"] == model:
            ident = [k for k in case["checks"] if k["criterion"] == "identity"][0]
            ref = json.load(open(os.path.join(os.environ["STUB_REPO"], ident["reference"])))
            break
    else:
        print("ogs: caso desconocido", file=sys.stderr); sys.exit(2)
    ref.pop("_meta", None)
    for r in ref["reliability"]["results"]:
        center = "mean" if "mean" in r["fos"] else "at_model_values"  # Taylor (E19c.2) no tiene media
        if mode == "perturb":
            r["fos"][center] *= 1 + 1e-9
        if store:
            mu, sd, n = r["fos"][center], r["fos"]["sd"], r["n_valid"]
            s2 = math.log1p((sd / mu) ** 2)
            rng = random.Random(5)
            r["samples"] = {"fos": [math.exp(math.log(mu) - 0.5 * s2 + math.sqrt(s2) * rng.gauss(0, 1)) for _ in range(n)]}
    print(json.dumps({"results": [], "probabilistic": ref}))
    '''
)


@pytest.fixture()
def stub(tmp_path):
    path = tmp_path / "ogs"
    path.write_text(STUB)
    path.chmod(path.stat().st_mode | stat.S_IXUSR)
    env = {**os.environ, "STUB_CASES": CASES_DIR, "STUB_REPO": REPO, "TMPDIR": str(tmp_path)}
    return path, env


def run_harness(stub, out, *extra, mode="ref"):
    path, env = stub
    env = {**env, "STUB_MODE": mode}
    return subprocess.run([sys.executable, os.path.join(HERE, "run.py"), "--ogs", str(path), "--out", str(out), *extra],
                          capture_output=True, text=True, env=env, timeout=900)


def test_harness_with_an_engine_that_answers_the_reference_passes_every_binding_check(stub, tmp_path):
    p = run_harness(stub, tmp_path / "out", "--jobs", "4")
    report = load(str(tmp_path / "out" / "report.json"))
    failing = [(run_["id"], r["criterion"], r["detail"][:200]) for run_ in report["cases"] for r in run_["results"]
               if r["status"] == "fail" and r["binding"]]
    assert p.returncode == 0, (p.stdout + p.stderr, failing[:5])
    s = report["summary"]
    assert s["cases"] == len(all_cases()) and s["binding_fail"] == 0 and s["held"] == 0
    assert s["binding_pass"] == s["binding"] > 0
    md = (tmp_path / "out" / "REPORT.md").read_text()
    assert "FALLA" not in md and "Motor: `ogs`" in md


def test_harness_fails_a_row_whose_mean_moves_by_1e_minus_9(stub, tmp_path):
    p = run_harness(stub, tmp_path / "out", "--only", "V022a-beta-taylor", mode="perturb")
    assert p.returncode == 1, p.stdout + p.stderr
    report = load(str(tmp_path / "out" / "report.json"))
    failing = [r for run_ in report["cases"] for r in run_["results"] if r["status"] == "fail"]
    assert [r["criterion"] for r in failing] == ["identity"]  # solo la identidad (1e-12) lo ve; los criterios de 0,5 % no


def test_harness_fails_clean_with_an_engine_that_does_not_read_version_0_9(stub, tmp_path):
    p = run_harness(stub, tmp_path / "out", mode="v07")
    assert p.returncode == 2
    assert "el motor no admite version 0.9" in p.stderr and "Traceback" not in p.stderr + p.stdout
    md = (tmp_path / "out" / "REPORT.md").read_text()
    assert "el motor no admite version 0.9" in md and "No se corrió ningún caso" in md


def test_harness_without_binary_or_cases_exits_2(stub, tmp_path):
    p = subprocess.run([sys.executable, os.path.join(HERE, "run.py")], capture_output=True, text=True, env={**os.environ, "OGS_BIN": ""})
    assert p.returncode == 2 and "falta --ogs" in p.stderr
    empty = tmp_path / "vacio"
    empty.mkdir()
    q = run_harness(stub, tmp_path / "out", "--cases", str(empty))
    assert q.returncode == 2 and "no hay casos" in q.stderr


def test_hold_keeps_a_failing_check_visible_and_xpass_fails(stub, tmp_path):
    cases = tmp_path / "work" / "cases"
    cases.mkdir(parents=True)
    src = load(os.path.join(CASES_DIR, "V022a-beta-taylor-02.json"))
    (cases / "V022a-beta-taylor-02.json").write_text(json.dumps(src))
    # el motor perturbado falla la identidad: con la retención queda `held`, sin ella falla
    hold = tmp_path / "work" / "HOLD.json"
    hold.write_text(json.dumps({"V022a-beta-taylor-02": {"criterion": "identity", "cause": "causa de prueba"}}))
    p = run_harness(stub, tmp_path / "o1", "--cases", str(cases), mode="perturb")
    assert p.returncode == 0, p.stdout + p.stderr
    assert load(str(tmp_path / "o1" / "report.json"))["summary"]["held"] == 1
    # XPASS: con el motor correcto la retención sobra y falla
    q = run_harness(stub, tmp_path / "o2", "--cases", str(cases))
    assert q.returncode == 1
    assert "XPASS" in (tmp_path / "o2" / "REPORT.md").read_text()
    hold.unlink()
    r = run_harness(stub, tmp_path / "o3", "--cases", str(cases), mode="perturb")
    assert r.returncode == 1


def test_rows_pass_their_criteria_with_the_reference_as_the_engine_even_without_the_3_se_widening():
    """Con la referencia (`ref_prob.py`, su propio muestreo independiente del de cSlope) como si fuera el motor, cada check
    vinculante de oráculo y de programs pasa solo con `tol_caso` (sin ensanchar con 3·SE): lo que cada fila promete antes del ruido
    de muestreo. Es la prueba de que las filas y las referencias son coherentes entre sí. Los informativos (V062 contra cSlope y
    programs, E19a.4; los valores publicados) pueden no cumplir y no cuentan; en V062 decide la banda de F9.2."""
    checked = 0
    for c in row_cases():
        (r,) = ref_of(c)["reliability"]["results"]
        sampled = c["model"]["analysis"]["probabilistic"]["reliability"]["method"] != "taylor"
        for k in c["checks"]:
            if not k.get("binding", True) or k["criterion"] == "identity":
                continue
            ours = criteria.quantity_value(r, k["quantity"], sampled)
            assert ours is not None, c["id"]
            if k["criterion"] == "oracle_mc":
                assert abs(ours - k["ref"]) <= k["tol_caso"], (c["id"], ours, k["ref"])
            elif k["criterion"] == "oracle_taylor":
                assert abs(ours - k["ref"]) <= k["tol_rel"] * abs(k["ref"]), (c["id"], ours, k["ref"])
            elif k["criterion"] == "programs":
                assert criteria.distance_to(ours, k["min"], k["max"]) <= k["tol_caso"], (c["id"], ours, k)
            elif k["criterion"] == "ref_f92":
                assert k["band"][0] <= ours <= k["band"][1], (c["id"], ours, k["band"])
            checked += 1
    assert checked >= 40
