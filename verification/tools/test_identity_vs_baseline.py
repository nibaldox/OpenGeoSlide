"""El gate de identidad salta, y cuenta aparte, los modelos con `reinforcements` (F3R-R2, I1): el binario base
(v0.2.0) no puede leerlos, así que compararlos solo daría 143 «diferencias» que no lo son.

    env -u PYTHONPATH -u PYTHONHOME python3 -m pytest -q verification/tools/test_identity_vs_baseline.py
"""

from __future__ import annotations

import importlib.util
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("identity_vs_baseline", os.path.join(HERE, "identity_vs_baseline.py"))
ivb = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ivb)


def _write(tmp, name, **extra):
    path = tmp / name
    path.write_text(json.dumps({"format": "opengeoslide", "version": "0.3", "materials": [], **extra}))
    return str(path)


def test_has_reinforcements_only_when_the_list_is_not_empty():
    assert ivb.has_reinforcements({"reinforcements": [{"id": "A"}]})
    assert not ivb.has_reinforcements({"reinforcements": []})
    assert not ivb.has_reinforcements({"reinforcements": None})
    assert not ivb.has_reinforcements({})


def test_split_models_separates_the_reinforced_ones(tmp_path):
    paths = {
        "plain.json": _write(tmp_path, "plain.json"),
        "empty.json": _write(tmp_path, "empty.json", reinforcements=[]),
        "reinforced.json": _write(tmp_path, "reinforced.json", reinforcements=[{"id": "A"}]),
    }
    plain, skipped = ivb.split_models(paths)
    assert sorted(plain) == ["empty.json", "plain.json"]
    assert sorted(skipped) == ["reinforced.json"]


def test_a_wrapped_case_is_read_through_its_model(tmp_path):
    case = {"id": "V", "model": {"format": "opengeoslide", "reinforcements": [{"id": "A"}]}, "checks": []}
    path = tmp_path / "V.json"
    path.write_text(json.dumps(case))
    plain, skipped = ivb.split_models({"V.json": str(path)})
    assert plain == {} and list(skipped) == ["V.json"]


# ------------------------------------------------------------ F3G: version normalization and ponded water (F5.1)

def test_normalize_version_replaces_only_the_version_of_the_engine():
    assert ivb.normalize_version(b'"engine": "ogs-core 0.3.0",') == b'"engine": "ogs-core <VERSION>",'
    assert ivb.normalize_version(b"ogs-cli 0.4.0-rc.1 (abc)") == b"ogs-cli <VERSION> (abc)"
    assert ivb.normalize_version(b"ogs-core 0.4.0\nogs-core 0.3.0") == b"ogs-core <VERSION>\nogs-core <VERSION>"
    # a model version and any other number stay as they are
    text = b'"version": "0.5", "fos": 1.0300, "slices": 50, "unit_weight": 9.81'
    assert ivb.normalize_version(text) == text


def test_two_runs_of_different_engine_versions_compare_equal_once_normalized():
    a = b'{"engine": "ogs-core 0.3.0", "results": [1.5]}'
    b = b'{"engine": "ogs-core 0.4.0", "results": [1.5]}'
    assert a != b and ivb.normalize_version(a) == ivb.normalize_version(b)
    c = b'{"engine": "ogs-core 0.4.0", "results": [1.6]}'
    assert ivb.normalize_version(a) != ivb.normalize_version(c)


_SLOPE = {"regions": [{"material": "s", "polygon": [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]]}]}


def _with_piezo(*line):
    return {**_SLOPE, "water": {"piezometric_line": [list(p) for p in line]}}


def test_water_over_the_ground_is_detected_from_the_geometry():
    assert not ivb.water_over_ground(_SLOPE)
    assert not ivb.water_over_ground({**_SLOPE, "water": {"unit_weight": 9.81}})
    assert not ivb.water_over_ground({**_SLOPE, "water": {"unit_weight": 9.81, "piezometric_line": None}})
    # under the ground everywhere, and exactly at the ground level of the toe
    assert not ivb.water_over_ground(_with_piezo((0, 24), (100, 24)))
    assert not ivb.water_over_ground(_with_piezo((0, 25), (30, 25), (50, 30), (100, 30)))
    # 2 m over the toe (the example of X20): over the ground for x in [20, 34]
    assert ivb.water_over_ground(_with_piezo((0, 27), (100, 27)))
    # the line extends horizontally beyond its ends, like the engine does
    assert ivb.water_over_ground(_with_piezo((22, 27), (25, 27)))
    # a line that crosses the slope face and goes over the toe only in a short stretch
    assert ivb.water_over_ground(_with_piezo((20, 24), (28, 26), (30, 26), (35, 26)))
    # over the crest platform but not at the toe
    assert ivb.water_over_ground(_with_piezo((20, 20), (60, 36), (70, 36)))


def test_split_ponded_separates_the_models_with_water_over_the_ground(tmp_path):
    def write(name, **extra):
        path = tmp_path / name
        path.write_text(json.dumps({"format": "opengeoslide", "version": "0.3", "materials": [], **extra}))
        return str(path)

    paths = {
        "dry.json": write("dry.json", **_SLOPE),
        "piezo_under.json": write("piezo_under.json", **_with_piezo((0, 22), (100, 22))),
        "pond.json": write("pond.json", **_with_piezo((0, 27), (100, 27))),
    }
    dry, ponded = ivb.split_ponded(paths)
    assert sorted(dry) == ["dry.json", "piezo_under.json"] and sorted(ponded) == ["pond.json"]


def test_include_reinforced_keeps_the_models_with_reinforcements(tmp_path):
    path = tmp_path / "r.json"
    path.write_text(json.dumps({"format": "opengeoslide", "version": "0.4", "materials": [], "reinforcements": [{"id": "A"}]}))
    assert ivb.split_models({"r.json": str(path)}) == ({}, {"r.json": str(path)})
    assert ivb.split_models({"r.json": str(path)}, include_reinforced=True) == ({"r.json": str(path)}, {})


# ------------------------------------------------------------ F3G: the models with a crack are skipped (F5.1)

def test_has_tension_crack_only_when_the_field_is_present():
    assert ivb.has_tension_crack({"analysis": {"tension_crack": {"depth": 2.0, "water_fill": 0.0}}})
    assert ivb.has_tension_crack({"analysis": {"tension_crack": {"depth": "auto", "water_fill": 1.0}}})
    assert not ivb.has_tension_crack({"analysis": {"tension_crack": None}})
    assert not ivb.has_tension_crack({"analysis": {}})
    assert not ivb.has_tension_crack({})


def test_split_cracked_separates_the_models_that_the_v0_3_baseline_cannot_read(tmp_path):
    paths = {
        "plain.json": _write(tmp_path, "plain.json", analysis={"methods": ["bishop"]}),
        "cracked.json": _write(tmp_path, "cracked.json", analysis={"tension_crack": {"depth": 2.0, "water_fill": 1.0}}),
        "cracked-ponded.json": _write(tmp_path, "cracked-ponded.json", **_with_piezo((0, 40), (100, 40)),
                                      analysis={"tension_crack": {"depth": "auto", "water_fill": 0.0}}),
        "ponded.json": _write(tmp_path, "ponded.json", **_with_piezo((0, 40), (100, 40))),
    }
    rest, cracked = ivb.split_cracked(paths)
    assert sorted(rest) == ["plain.json", "ponded.json"]
    assert sorted(cracked) == ["cracked-ponded.json", "cracked.json"]


def test_split_ito_matsui_separates_the_piles_with_lateral_pressure(tmp_path):
    ito = {"reinforcements": [{"id": "P1", "type": "pile", "lateral_pressure": {"model": "ito_matsui", "diameter": 0.8}}]}
    force = {"reinforcements": [{"id": "P1", "type": "pile", "force": 100.0}]}
    assert ivb.has_lateral_pressure(ito) and not ivb.has_lateral_pressure(force) and not ivb.has_lateral_pressure({})
    paths = {"ito.json": _write(tmp_path, "ito.json", **ito), "force.json": _write(tmp_path, "force.json", **force),
             "plain.json": _write(tmp_path, "plain.json", analysis={"methods": ["bishop"]})}
    rest, skipped = ivb.split_ito_matsui(paths)
    assert sorted(rest) == ["force.json", "plain.json"] and sorted(skipped) == ["ito.json"]



def test_has_v06_fields_detects_the_three_fields_and_the_version():
    assert ivb.has_v06_fields({"version": "0.6"})
    assert ivb.has_v06_fields({"materials": [{"id": "r", "model": "hoek_brown"}]})
    assert ivb.has_v06_fields({"materials": [{"id": "c", "model": "shansep"}]})
    assert ivb.has_v06_fields({"analysis": {"search": {"type": "circular_entry_exit", "non_circular": {"seeds": 3}}}})
    assert not ivb.has_v06_fields({"version": "0.5", "materials": [{"model": "mohr_coulomb"}],
                                   "analysis": {"search": {"type": "circular_entry_exit"}}})
    assert not ivb.has_v06_fields({})


def test_split_v06_separates_the_models_the_v0_4_baseline_cannot_read(tmp_path):
    paths = {"hb.json": _write(tmp_path, "hb.json", materials=[{"id": "r", "model": "hoek_brown"}]),
             "plain.json": _write(tmp_path, "plain.json", analysis={"methods": ["bishop"]})}
    rest, skipped = ivb.split_v06(paths)
    assert sorted(rest) == ["plain.json"] and sorted(skipped) == ["hb.json"]

# ------------------------------------------------------------ E15j-8: declared exceptions to the identity

def _out(evaluated=10040, valid=7451, fos=1.25, extra=None):
    doc = {"engine": "ogs-core <VERSION>", "results": [
        {"method": "bishop", "fos": 1.5, "search": {"evaluated": 10316, "valid": 7720}},
        {"method": "janbu_simplified", "fos": fos, "search": {"evaluated": evaluated, "valid": valid}},
    ]}
    if extra:
        doc["results"][1].update(extra)
    return json.dumps(doc).encode()


_V019 = [
    {"modelo": "V019", "variante": variant, "campos": ["results.*.search.evaluated", "results.*.search.valid"],
     "motivo": "contacto de aire capilar", "enmienda": "E15j-8"}
    for variant in ("search", "search@0.4")
]


def test_the_declared_exceptions_file_is_valid_and_covers_v019():
    entries = ivb.load_exceptions()
    assert sorted((e["modelo"], e["variante"]) for e in entries) == [("V019", "search"), ("V019", "search@0.4")]
    assert all(e["enmienda"] == "E15j-8" and e["motivo"] and e["campos"] for e in entries)


def test_load_exceptions_rejects_an_incomplete_entry(tmp_path):
    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps([{"modelo": "V019", "variante": "search", "campos": ["a"]}]))
    try:
        ivb.load_exceptions(str(bad))
    except ValueError as err:
        assert "motivo" in str(err)
    else:
        raise AssertionError("debía rechazar una excepción sin motivo ni enmienda")
    assert ivb.load_exceptions(None) == []


def test_a_difference_only_in_the_allowed_counters_is_an_accepted_exception():
    a, b = (0, _out(), b""), (0, _out(10088, 7499), b"")
    verdict, paths, entry = ivb.classify("verification/cases/V019.json", "search", a, b, _V019)
    assert verdict == "exception" and entry["enmienda"] == "E15j-8"
    assert paths == "results.1.search.evaluated, results.1.search.valid"
    assert ivb.classify("verification/cases/V019.json", "search@0.4", a, b, _V019)[0] == "exception"
    assert ivb.classify("verification/cases/V019.json", "search", a, a, _V019)[0] == "same"


def test_a_field_that_is_not_allowed_still_counts_even_next_to_the_allowed_ones():
    a = (0, _out(), b"")
    changed = _out(10088, 7499, fos=1.26)
    verdict, what, entry = ivb.classify("verification/cases/V019.json", "search", a, (0, changed, b""), _V019)
    assert verdict == "diff" and entry is None and "results.1.fos" in what
    # a new key in the result (a warning) is a change of shape, reported at the container
    added = _out(10088, 7499, extra={"warnings": ["m_alpha"]})
    verdict, what, entry = ivb.classify("verification/cases/V019.json", "search", a, (0, added, b""), _V019)
    assert verdict == "diff" and entry is None and "results.1" in what


def test_an_undeclared_model_or_variant_still_counts():
    a, b = (0, _out(), b""), (0, _out(10088, 7499), b"")
    assert ivb.classify("verification/cases/V020.json", "search", a, b, _V019)[0] == "diff"
    assert ivb.classify("verification/cases/V019.json", "fixed", a, b, _V019)[0] == "diff"
    assert ivb.classify("verification/cases/V019.json", "search", a, b, [])[0] == "diff"


def test_a_different_status_or_stderr_is_never_excepted():
    a = (0, _out(), b"")
    assert ivb.classify("V019.json", "search", a, (2, _out(10088, 7499), b""), _V019) == ("diff", "status+stdout", None)
    assert ivb.classify("V019.json", "search", a, (0, _out(10088, 7499), b"aviso"), _V019) == ("diff", "stdout+stderr", None)
    assert ivb.classify("V019.json", "search", a, (0, b"no es json", b""), _V019)[0] == "diff"


def test_a_change_in_the_shape_of_the_json_is_not_covered_by_the_counters():
    a = (0, _out(), b"")
    shorter = json.loads(_out(10088, 7499))
    shorter["results"].pop()
    assert ivb.classify("V019.json", "search", a, (0, json.dumps(shorter).encode(), b""), _V019)[0] == "diff"
    assert ivb.json_diff_paths({"a": 1}, {"a": 1.0}) == ["a"]
    assert ivb.json_diff_paths({"a": [1, {"b": 2}]}, {"a": [1, {"b": 3}]}) == ["a.1.b"]
    assert ivb.json_diff_paths({"a": 1}, {"b": 1}) == ["$"]


def test_a_model_with_v06_fields_has_no_variants_at_0_4_when_it_is_included(tmp_path):
    """`--include-v06`: the baseline of v0.5.1 reads version 0.6, so these models run; version 0.4 cannot hold their fields."""
    stub = tmp_path / "ogs"
    stub.write_text("#!/bin/sh\necho '{\"engine\": \"ogs-core 0.5.1\", \"results\": [{\"surface\": {\"xc\": 1, \"yc\": 2, \"r\": 3}}]}'\n")
    stub.chmod(0o755)
    path = _write(tmp_path, "nc.json", analysis={"methods": ["spencer"], "search": {"non_circular": {}}})
    ivb.STATS.clear()
    assert ivb.check("nc", path, str(stub), str(stub), str(tmp_path)) == []
    variants = {variant for variant, _ in ivb.STATS}
    assert {"own", "search", "fixed"} <= variants
    assert not any(v.endswith("@0.4") for v in variants)


def test_a_version_07_model_is_compared_as_it_is_with_the_v0_6_0_baseline(tmp_path):
    """D-X41-6: the baseline of M1 (v0.6.0) reads the version 0.7, so the model keeps its global search."""
    doc = {"format": "opengeoslide", "version": "0.7", "materials": [],
           "analysis": {"search": {"non_circular": {"seeds": 3, "global": {}}}}}
    path = tmp_path / "v07.json"
    path.write_text(json.dumps({"model": doc}))
    loaded = ivb._load(str(path))
    assert loaded == doc
    assert ivb.has_v07_fields(loaded) and not ivb.has_v07_fields({"analysis": {"search": {"non_circular": {}}}})
    # The old reduction for the v0.5.1 baseline is still there, and does not modify its input.
    stripped = ivb.without_global(doc)
    assert stripped["version"] == "0.6" and stripped["analysis"]["search"]["non_circular"] == {"seeds": 3}
    assert doc["version"] == "0.7" and "global" in doc["analysis"]["search"]["non_circular"]
    other = {"version": "0.6", "materials": []}
    assert ivb.without_global(other) is other


# ------------------------------------------------------------ M1 (F8.1): base v0.6.0, the models of v0.8 and @0.8

def test_has_v08_fields_detects_every_field_of_f8_1_and_the_version():
    assert ivb.has_v08_fields({"version": "0.8"})
    for model in ("barton_bandis", "shear_normal"):
        assert ivb.has_v08_fields({"materials": [{"id": "m", "model": model}]})
    for field in ("phi_r", "jrc", "jcs", "strength_curve", "anisotropy", "joints", "residual"):
        assert ivb.has_v08_fields({"materials": [{"id": "m", "model": "mohr_coulomb", field: 1}]}), field
        # a null counts as absent
        assert not ivb.has_v08_fields({"materials": [{"id": "m", "model": "mohr_coulomb", field: None}]}), field
    assert ivb.has_v08_fields({"analysis": {"strength_state": "peak"}})
    assert not ivb.has_v08_fields({"analysis": {"strength_state": None}})
    assert not ivb.has_v08_fields({"version": "0.7", "materials": [{"model": "hoek_brown"}], "analysis": {}})
    assert not ivb.has_v08_fields({})


def test_split_v08_always_separates_the_models_the_v0_6_0_baseline_cannot_read(tmp_path):
    paths = {"bb.json": _write(tmp_path, "bb.json", materials=[{"id": "r", "model": "barton_bandis"}]),
             "v08.json": _write(tmp_path, "v08.json", version="0.8"),
             "plain.json": _write(tmp_path, "plain.json", analysis={"methods": ["bishop"]})}
    rest, skipped = ivb.split_v08(paths)
    assert sorted(rest) == ["plain.json"] and sorted(skipped) == ["bb.json", "v08.json"]


def _stub_engine(tmp_path):
    stub = tmp_path / "ogs"
    stub.write_text("#!/bin/sh\necho '{\"engine\": \"ogs-core 0.6.0\", \"results\": [{\"surface\": {\"xc\": 1, \"yc\": 2, \"r\": 3}}]}'\n")
    stub.chmod(0o755)
    return str(stub)


def test_every_model_runs_the_variants_at_0_8(tmp_path):
    """F8.1: own@0.8, search@0.8 and fixed@0.8 are always on, also without --with-v06."""
    stub = _stub_engine(tmp_path)
    path = _write(tmp_path, "plain.json", analysis={"methods": ["bishop"]})
    ivb.STATS.clear()
    assert ivb.check("plain", path, stub, stub, str(tmp_path)) == []
    variants = {variant for variant, _ in ivb.STATS}
    assert {"own", "own@0.8", "search", "search@0.8", "fixed", "fixed@0.8", "search@0.4", "fixed@0.4"} <= variants


def test_a_global_model_has_no_search_at_0_6(tmp_path):
    """A version 0.7 model with a global search cannot be written as version 0.6: its search@0.6 is not run."""
    stub = _stub_engine(tmp_path)
    path = _write(tmp_path, "g.json", version="0.7",
                  analysis={"methods": ["spencer"], "search": {"non_circular": {"global": {}}}})
    ivb.STATS.clear()
    old = ivb.WITH_V06
    ivb.WITH_V06 = True
    try:
        assert ivb.check("g", path, stub, stub, str(tmp_path)) == []
    finally:
        ivb.WITH_V06 = old
    variants = {variant for variant, _ in ivb.STATS}
    assert "search@0.6" not in variants and {"fixed@0.6", "search@0.8", "fixed@0.8"} <= variants


def test_a_v08_field_never_reaches_the_comparison(tmp_path):
    """The gate always splits the v0.8 models before running anything (their capability is the oracle's)."""
    doc = {"format": "opengeoslide", "version": "0.8", "materials": [{"id": "s", "model": "shear_normal"}]}
    path = tmp_path / "V100.json"
    path.write_text(json.dumps({"id": "V100", "model": doc, "checks": []}))
    rest, skipped = ivb.split_v08({"V100.json": str(path)})
    assert rest == {} and list(skipped) == ["V100.json"]


# ----------------------------------------------------- M2 (F9.1, E19a): base v0.7.0, the block and the variants @0.9

def test_has_v09_fields_only_when_the_block_is_present():
    assert ivb.has_v09_fields({"analysis": {"probabilistic": {"variables": []}}})
    # a null counts as absent, and a plain document that only declares "0.9" is not a v0.9 model (it runs @0.9)
    assert not ivb.has_v09_fields({"analysis": {"probabilistic": None}})
    assert not ivb.has_v09_fields({"version": "0.9", "analysis": {"methods": ["bishop"]}})
    assert not ivb.has_v09_fields({})


def test_has_v09_fields_with_a_material_role():
    """MB-E35: `materials[i].role` needs version 0.9 and the v0.7.0 baseline cannot read it; a null is absent."""
    assert ivb.has_v09_fields({"materials": [{"id": "a"}, {"id": "w", "role": "rigid_wall"}]})
    assert not ivb.has_v09_fields({"materials": [{"id": "a", "role": None}]})
    assert not ivb.has_v09_fields({"materials": [{"id": "a"}]})


def test_split_v09_always_separates_the_models_with_the_block(tmp_path):
    paths = {"prob.json": _write(tmp_path, "prob.json", analysis={"probabilistic": {"variables": []}}),
             "plain.json": _write(tmp_path, "plain.json", analysis={"methods": ["bishop"]})}
    rest, skipped = ivb.split_v09(paths)
    assert sorted(rest) == ["plain.json"] and sorted(skipped) == ["prob.json"]


def test_every_model_runs_the_variants_at_0_9(tmp_path):
    """F9.1: own@0.9, search@0.9 and fixed@0.9 are always on, run by the new binary only."""
    stub = _stub_engine(tmp_path)
    path = _write(tmp_path, "plain.json", analysis={"methods": ["bishop"]})
    ivb.STATS.clear()
    assert ivb.check("plain", path, stub, stub, str(tmp_path)) == []
    variants = {variant for variant, _ in ivb.STATS}
    assert {"own@0.9", "search@0.9", "fixed@0.9", "own@0.8", "search@0.8", "fixed@0.8"} <= variants


def test_a_v08_model_has_no_variants_at_0_4_or_0_6_when_it_is_included(tmp_path):
    """`--include-v08` runs the v0.8 models (the v0.7.0 baseline reads them) without the variants that cannot hold them."""
    stub = _stub_engine(tmp_path)
    path = _write(tmp_path, "bb.json", version="0.8", materials=[{"id": "r", "model": "barton_bandis"}],
                  analysis={"methods": ["spencer"]})
    ivb.STATS.clear()
    old = ivb.WITH_V06
    ivb.WITH_V06 = True
    try:
        assert ivb.check("bb", path, stub, stub, str(tmp_path)) == []
    finally:
        ivb.WITH_V06 = old
    variants = {variant for variant, _ in ivb.STATS}
    assert {"own", "own@0.8", "own@0.9", "search", "fixed", "search@0.9", "fixed@0.9"} <= variants
    assert not variants & {"search@0.4", "fixed@0.4", "search@0.6", "fixed@0.6"}


# ------------------------------------------- AG (F10.1, AG-0): base = the candidate that reads 0.9, the fields of 0.10 and @0.10

def test_v10_field_class_names_the_first_field_of_ag_1_and_a_null_is_absent():
    assert ivb.v10_field_class({"water": {"piezometrics": [{"id": "a", "line": []}]}}) == "water.piezometrics"
    assert ivb.v10_field_class({"water": {"pore_grids": []}}) == "water.pore_grids"
    assert ivb.v10_field_class({"materials": [{"id": "a"}, {"id": "b", "hu": "auto"}]}) == "materials[].hu"
    for name in ("piezometric", "pore_grid", "bbar", "bbar_fill"):
        assert ivb.v10_field_class({"materials": [{"id": "a", name: "x"}]}) == f"materials[].{name}"
    assert ivb.v10_field_class({"loads": [{"type": "udl", "excess_pore_pressure": False}]}) == "loads[].excess_pore_pressure"
    target = {"analysis": {"probabilistic": {"variables": [
        {"id": "n", "target": {"water": "piezometric_shift", "piezometric": "colgada"}}]}}}
    assert ivb.v10_field_class(target) == "analysis.probabilistic.variables[].target.piezometric"
    # the water goes before the materials (the order of F10.1)
    both = {"water": {"pore_grids": []}, "materials": [{"id": "a", "hu": 0.5}]}
    assert ivb.v10_field_class(both) == "water.pore_grids"
    # a null counts as absent, and a plain document that only declares "0.10" is not a v0.10 model (it runs @0.10)
    nulls = {"version": "0.10", "water": {"piezometrics": None, "pore_grids": None, "piezometric_line": []},
             "materials": [{"id": "a", "piezometric": None, "pore_grid": None, "hu": None, "bbar": None, "bbar_fill": None}],
             "loads": [{"type": "udl", "excess_pore_pressure": None}],
             "analysis": {"probabilistic": {"variables": [{"id": "n", "target": {"water": "piezometric_shift", "piezometric": None}}]}}}
    assert ivb.v10_field_class(nulls) is None and not ivb.has_v10_fields(nulls)
    assert not ivb.has_v10_fields({}) and not ivb.has_v10_fields({"water": None, "materials": None, "loads": None})


def test_v10_field_class_names_the_fields_of_ag_2_in_the_order_of_the_gate():
    """E20b §1: `materials[].drawdown` is the last field of the material and `analysis.rapid_drawdown` goes after the loads and
    before the probabilistic target, as in `loads.rs::first_v10_field`."""
    rd = {"method": "duncan_3_stage", "piezometric_line_before": [[0, 10], [50, 10]]}
    assert ivb.v10_field_class({"materials": [{"id": "a", "drawdown": {"c_r": 1200, "phi_r": 16}}]}) == "materials[].drawdown"
    assert ivb.v10_field_class({"analysis": {"rapid_drawdown": rd}}) == "analysis.rapid_drawdown"
    assert ivb.has_v10_fields({"analysis": {"rapid_drawdown": rd}})
    # inside the material: every other field goes first
    assert ivb.v10_field_class({"materials": [{"id": "a", "bbar_fill": False, "drawdown": {"c_r": 1, "phi_r": 1}}]}) == "materials[].bbar_fill"
    # the materials go before the loads and the analysis; the loads before the drawdown; the target is still the last one
    assert ivb.v10_field_class({"analysis": {"rapid_drawdown": rd}, "materials": [{"id": "a", "drawdown": {"c_r": 1, "phi_r": 1}}]}) == "materials[].drawdown"
    assert ivb.v10_field_class({"analysis": {"rapid_drawdown": rd}, "loads": [{"type": "udl", "excess_pore_pressure": True}]}) == "loads[].excess_pore_pressure"
    target = {"analysis": {"rapid_drawdown": rd, "probabilistic": {"variables": [
        {"id": "n", "target": {"water": "piezometric_shift", "piezometric": "colgada"}}]}}}
    assert ivb.v10_field_class(target) == "analysis.rapid_drawdown"
    # a null counts as absent
    nulls = {"materials": [{"id": "a", "drawdown": None}], "analysis": {"rapid_drawdown": None}}
    assert ivb.v10_field_class(nulls) is None and not ivb.has_v10_fields(nulls)


def test_a_v10_field_never_reaches_the_comparison(tmp_path):
    """The gate always splits the models with a field of AG-1 before running anything (the baseline cannot read them)."""
    plain = tmp_path / "plain.json"
    plain.write_text(json.dumps({"format": "opengeoslide", "version": "0.2", "materials": [{"id": "s"}]}))
    wet = tmp_path / "wet.json"
    wet.write_text(json.dumps({"format": "opengeoslide", "version": "0.10", "materials": [{"id": "s", "hu": 0.5}]}))
    rest, skipped = ivb.split_v10({"plain.json": str(plain), "wet.json": str(wet)})
    assert list(rest) == ["plain.json"] and list(skipped) == ["wet.json"]


def test_every_model_runs_the_variants_at_0_10_only_with_v10(tmp_path):
    """F10.1: `--with-v10` adds own@0.10, search@0.10 and fixed@0.10, run by the new binary only."""
    stub = _stub_engine(tmp_path)
    path = _write(tmp_path, "plain.json", analysis={"methods": ["bishop"]})
    at_0_10 = {"own@0.10", "search@0.10", "fixed@0.10"}
    old = ivb.WITH_V10
    try:
        ivb.WITH_V10 = True
        ivb.STATS.clear()
        assert ivb.check("plain", path, stub, stub, str(tmp_path)) == []
        assert at_0_10 <= {variant for variant, _ in ivb.STATS}
        ivb.WITH_V10 = False
        ivb.STATS.clear()
        assert ivb.check("plain", path, stub, stub, str(tmp_path)) == []
        assert not at_0_10 & {variant for variant, _ in ivb.STATS}
    finally:
        ivb.WITH_V10 = old
