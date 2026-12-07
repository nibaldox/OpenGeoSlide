"""Tests for the ogs -> cSlope converter (run with pytest, see README.md)."""

from __future__ import annotations

import json
import os
import re
import sys

import pytest
from shapely.geometry import Point, Polygon

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from to_cslope import (  # noqa: E402
    UnsupportedModel,
    circle_from_plane,
    interior_boundaries,
    regions_of,
    ogs_to_cslope,
    piezo_from_water_table,
    plane_from_circle,
    resolve_direction,
    water_table_from_piezo,
    water_above_ground,
    outline_of,
)

FIXTURE = os.path.join(HERE, "fixtures", "V047a.json")


def _material(mid: str, gamma: float = 18.0, **extra) -> dict:
    base = {"id": mid, "name": mid, "model": "mohr_coulomb", "unit_weight": gamma,
            "unit_weight_sat": None, "cohesion": 5.0, "friction_angle": 30.0, "ru": None}
    base.update(extra)
    return base


def stacked_model(**overrides) -> dict:
    """Two rectangles stacked on each other: fill above clay, one shared edge at y=10."""
    model = {
        "format": "opengeoslide", "version": "0.1", "meta": {"id": "T-stacked"}, "units": "SI",
        "materials": [_material("fill", 18.0), _material("clay", 17.0)],
        "regions": [
            {"material": "fill", "polygon": [[0, 10], [0, 15], [40, 15], [40, 10]]},
            {"material": "clay", "polygon": [[0, 0], [0, 10], [40, 10], [40, 0]]},
        ],
        "slope": {"direction": "left_to_right"},
        "analysis": {"methods": ["bishop"], "slices": 50,
                     "surface": {"type": "circle", "xc": 20.0, "yc": 20.0, "r": 15.0}},
    }
    model.update(overrides)
    return model


def _check(kind: str = "fixed", method: str = "bishop") -> dict:
    return {"method": method, "kind": kind, "published": 1.0, "tolerance": 0.05}


def test_stacked_regions_give_one_outline_one_boundary_two_assignments():
    model = stacked_model()
    doc = ogs_to_cslope(model, _check()).document
    d = doc["definition"]

    # one outline: the 40 x 15 rectangle, area 600
    outline = Polygon(d["coordinates"])
    assert outline.is_valid
    assert outline.area == pytest.approx(600.0)
    assert outline.bounds == pytest.approx((0.0, 0.0, 40.0, 15.0))

    # one interior boundary: the shared edge y = 10, from x = 0 to x = 40
    assert len(d["materialBoundaries"]) == 1
    edge = d["materialBoundaries"][0]["coordinates"]
    assert {tuple(p) for p in (edge[0], edge[-1])} == {(0.0, 10.0), (40.0, 10.0)}
    assert all(abs(y - 10.0) < 1e-12 for _, y in edge)

    # two assignments, each at an interior point of its own region
    assigns = {a["materialName"]: a["point"] for a in d["regionAssignments"]}
    assert set(assigns) == {"fill", "clay"}
    assert 10.0 < assigns["fill"][1] < 15.0
    assert 0.0 < assigns["clay"][1] < 10.0
    assert Polygon([(0, 10), (0, 15), (40, 15), (40, 10)]).contains(Point(assigns["fill"]))
    assert Polygon([(0, 0), (0, 10), (40, 10), (40, 0)]).contains(Point(assigns["clay"]))


def test_interior_boundaries_empty_for_single_region():
    model = stacked_model(regions=[{"material": "fill", "polygon": [[0, 0], [0, 15], [40, 15], [40, 0]]}])
    polys = regions_of(model)
    assert interior_boundaries(polys) == []
    d = ogs_to_cslope(model, _check()).document["definition"]
    assert "materialBoundaries" not in d
    assert [a["materialName"] for a in d["regionAssignments"]] == ["fill"]


def test_piezometric_line_round_trip():
    pts = [[0.0, 12.0], [40.0, 6.0], [55.0, 6.0]]
    wt = water_table_from_piezo(pts)
    assert wt["mode"] == "custom"
    # F5.3: ponded water is automatic in every version -> free water, line not clipped to the ground
    assert wt["freeWater"] is True and wt["followBoundary"] is False
    assert piezo_from_water_table(wt) == pts


def test_piezometric_line_is_sorted_left_to_right():
    wt = water_table_from_piezo([[40.0, 6.0], [0.0, 12.0]])
    assert piezo_from_water_table(wt) == [[0.0, 12.0], [40.0, 6.0]]


def test_fixed_circle_round_trip():
    circle = {"type": "circle", "xc": 120.0, "yc": 90.0, "r": 80.0}
    plane = plane_from_circle(circle)
    assert plane == {"cx": 120.0, "cy": 90.0, "radius": 80.0}
    assert circle_from_plane(plane) == circle


def test_fixed_check_uses_custom_plane_only():
    model = stacked_model(analysis={"methods": ["bishop"], "slices": 50,
                                    "surface": {"type": "circle", "xc": 20.0, "yc": 20.0, "r": 15.0}})
    doc = ogs_to_cslope(model, _check("fixed")).document
    assert doc["definition"]["customPlanesOnly"] is True
    assert doc["definition"]["customSearchPlanes"] == [{"cx": 20.0, "cy": 20.0, "radius": 15.0}]
    assert "analysisLimits" not in doc["definition"]


def test_ru_with_piezometric_line_and_saturated_weight_is_refused():
    model = stacked_model(
        materials=[_material("fill", 18.0, unit_weight_sat=19.0, ru=0.2), _material("clay", 17.0)],
        water={"unit_weight": 9.81, "piezometric_line": [[0, 5.0], [40, 5.0]]},
    )
    with pytest.raises(UnsupportedModel):
        ogs_to_cslope(model, _check("fixed"))


def test_ru_with_piezometric_line_uses_dry_water_line():
    model = stacked_model(
        materials=[_material("fill", 18.0, ru=0.2), _material("clay", 17.0)],
        water={"unit_weight": 9.81, "piezometric_line": [[0, 5.0], [40, 5.0]]},
    )
    conv = ogs_to_cslope(model, _check("fixed"))
    mats = {m["name"]: m for m in conv.document["definition"]["materials"]}
    assert mats["fill"]["model"]["ru"] == 0.2
    assert mats["fill"]["waterTableId"] == "ogs-ru-no-water"
    assert "waterTableId" not in mats["clay"]
    assert conv.document["definition"]["waterTables"][0]["id"] == "ogs-ru-no-water"
    assert any("gamma_w" in n for n in conv.notes)


def test_fixture_converts_with_expected_mapping():
    with open(FIXTURE, encoding="utf-8") as fh:
        case = json.load(fh)
    ch = case["checks"][0]
    conv = ogs_to_cslope(case["model"], ch)
    d, o = conv.document["definition"], conv.document["options"]
    assert conv.orientation == "rtl"          # y_top(20)=25 is not > y_top(70)=35
    assert d["orientation"] == "rtl"
    assert d["analysisLimits"] == {"entryLeftX": 49.9, "entryRightX": 55.2,
                                   "exitLeftX": 26.9, "exitRightX": 30.2}
    assert d["waterTable"]["value"] == [[0.0, 12.0], [40.0, 6.0], [55.0, 6.0]]
    assert o["method"] == "Bishop" and o["slices"] == 50 and o["searchMethod"] == "circular"
    assert o["compositeSurfaces"] is False


def test_spencer_maps_to_morgenstern_price_constant():
    with open(FIXTURE, encoding="utf-8") as fh:
        case = json.load(fh)
    o = ogs_to_cslope(case["model"], {"method": "spencer", "kind": "search"}).document["options"]
    assert o["method"] == "Morgenstern-Price"
    assert o["intersliceFunction"] == "constant"


def test_fixture_document_is_valid_for_cslope():
    cs = pytest.importorskip("cslope")
    with open(FIXTURE, encoding="utf-8") as fh:
        case = json.load(fh)
    for method in ("bishop", "spencer"):
        doc = ogs_to_cslope(case["model"], {"method": method, "kind": "search"}).document
        errors = [i for i in cs.validate(doc) if i["severity"] == "error"]
        assert errors == [], errors


# ------------------------------------------------ direction (E1 / E1b, R2-05)

def _dam_model(direction: str = "auto", search: dict | None = None, surface: dict | None = None) -> dict:
    """Symmetric dam: both toes at y = 0, crest from x = 20 to x = 30 at y = 10."""
    analysis: dict = {"methods": ["bishop"], "slices": 50}
    if search is not None:
        analysis["search"] = search
    if surface is not None:
        analysis["surface"] = surface
    return {
        "format": "opengeoslide", "version": "0.1", "meta": {"id": "T-dam"}, "units": "SI",
        "materials": [_material("dam", 18.0)],
        "regions": [{"material": "dam", "polygon": [[0, -5], [0, 0], [20, 10], [30, 10], [50, 0], [50, -5]]}],
        "slope": {"direction": direction},
        "analysis": analysis,
    }


def _dam_outline() -> Polygon:
    return outline_of(regions_of(_dam_model()))


def _search(entry: list, exit_: list) -> dict:
    return {"type": "circular_entry_exit", "entry": entry, "exit": exit_}


def test_e1_ranges_midpoints_give_the_direction():
    outline = _dam_outline()
    to_right = _dam_model(search=_search([5, 15], [35, 45]))
    to_left = _dam_model(search=_search([35, 45], [5, 15]))
    assert resolve_direction(to_right, outline, "search") == "ltr"
    assert resolve_direction(to_left, outline, "search") == "rtl"


def test_e1b_equal_midpoints_fall_through_and_fail_on_symmetric_dam():
    # Midpoints 25 and 25: E1b sends the decision to rule 2, which is a tie on this dam.
    model = _dam_model(search=_search([20, 30], [15, 35]))
    with pytest.raises(UnsupportedModel):
        resolve_direction(model, _dam_outline(), "search")


def test_e1_crest_rule_uses_the_higher_end():
    # Asymmetric slope: y_top(0) = 15 > y_top(50) = 0, so the mass moves towards +x.
    model = _dam_model()
    model["regions"] = [{"material": "dam", "polygon": [[0, -5], [0, 15], [20, 15], [50, 0], [50, -5]]}]
    outline = outline_of(regions_of(model))
    assert resolve_direction(model, outline) == "ltr"
    model["regions"][0]["polygon"] = [[0, -5], [0, 0], [50, 15], [50, -5]]  # crest on the right
    assert resolve_direction(model, outline_of(regions_of(model))) == "rtl"


def test_e1_fixed_circle_higher_crossing_is_the_entry():
    # Circle (30, 40, 32) crosses the left face at y = 9.76 and the right face at y = 8.20:
    # the entry is on the left and the mass moves to +x.
    right = _dam_model(surface={"type": "circle", "xc": 30.0, "yc": 40.0, "r": 32.0})
    assert resolve_direction(right, _dam_outline(), "fixed") == "ltr"
    # Its mirror image (x -> 50 - x) crosses the other way.
    left = _dam_model(surface={"type": "circle", "xc": 20.0, "yc": 40.0, "r": 32.0})
    assert resolve_direction(left, _dam_outline(), "fixed") == "rtl"


def test_e1_fixed_circle_tie_is_undetermined():
    # Circle (25, 40, 35) crosses both faces at the same height: rule 4.
    model = _dam_model(surface={"type": "circle", "xc": 25.0, "yc": 40.0, "r": 35.0})
    with pytest.raises(UnsupportedModel, match="slope.direction"):
        resolve_direction(model, _dam_outline(), "fixed")
    with pytest.raises(UnsupportedModel):
        ogs_to_cslope(model, {"method": "bishop", "kind": "fixed", "published": 1.0, "tolerance": 0.05})


def test_e1_explicit_direction_always_wins():
    model = _dam_model(direction="right_to_left", search=_search([5, 15], [35, 45]))
    assert resolve_direction(model, _dam_outline(), "search") == "rtl"


def test_e1_search_check_ignores_the_fixed_surface():
    # Search present: ogs-core ignores analysis.surface, so rule 3 must not decide.
    model = _dam_model(search=_search([20, 30], [15, 35]),
                       surface={"type": "circle", "xc": 30.0, "yc": 40.0, "r": 32.0})
    with pytest.raises(UnsupportedModel):
        resolve_direction(model, _dam_outline(), "search")


# ----------------------------------------- water and units (R2-05, imperial)

def test_imperial_piezometric_line_with_62_4_is_refused():
    model = stacked_model(units="imperial",
                          water={"unit_weight": 62.4, "piezometric_line": [[0, 5.0], [40, 5.0]]})
    with pytest.raises(UnsupportedModel, match="waterUnitWeight"):
        ogs_to_cslope(model, _check("fixed"))


def test_piezometric_line_with_other_water_weight_is_refused():
    model = stacked_model(water={"unit_weight": 10.0, "piezometric_line": [[0, 5.0], [40, 5.0]]})
    with pytest.raises(UnsupportedModel):
        ogs_to_cslope(model, _check("fixed"))


def test_piezometric_line_with_9_81_converts_and_notes_the_si_unit():
    model = stacked_model(water={"unit_weight": 9.81, "piezometric_line": [[0, 5.0], [40, 5.0]]})
    conv = ogs_to_cslope(model, _check("fixed"))
    assert any("kN/m3" in n and "9.807" in n for n in conv.notes)


def test_imperial_water_weight_near_cslope_number_notes_pcf():
    model = stacked_model(units="imperial",
                          water={"unit_weight": 9.81, "piezometric_line": [[0, 5.0], [40, 5.0]]})
    conv = ogs_to_cslope(model, _check("fixed"))
    assert any("pcf" in n for n in conv.notes) and not any("kN/m3" in n for n in conv.notes)


def test_imperial_model_without_water_converts():
    model = stacked_model(units="imperial")
    conv = ogs_to_cslope(model, _check("fixed"))
    assert "waterTable" not in conv.document["definition"]


def test_min_m_alpha_note_also_for_spencer():
    model = stacked_model(analysis={"methods": ["spencer"], "slices": 50, "min_m_alpha": 0.3,
                                    "surface": {"type": "circle", "xc": 20.0, "yc": 20.0, "r": 15.0}})
    conv = ogs_to_cslope(model, {"method": "spencer", "kind": "fixed", "published": 1.0, "tolerance": 0.05})
    assert any("min_m_alpha" in n for n in conv.notes)


# ------------------------------------------- seismic coefficients and loads (schema v0.2)

V047A_CIRCLE = {"type": "circle", "xc": 29.54334963719809, "yc": 53.63784815923435,
                "r": 28.641487934160704}


def v047a_fixed(mirror: bool = False, **extra) -> dict:
    """V047a with the fixed circle of its Bishop search (the X1 experiment), version 0.2.

    ``mirror=False`` is the original right-to-left geometry. ``mirror=True`` is its mirror image
    (x -> -x, left_to_right).
    """
    sign = -1.0 if mirror else 1.0
    circle = dict(V047A_CIRCLE, xc=sign * V047A_CIRCLE["xc"])
    polygon = [[sign * x, y] for x, y in [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]]]
    model = {
        "format": "opengeoslide", "version": "0.2", "meta": {"id": "T-v047a"}, "units": "SI",
        "materials": [_material("soil", 20.0, cohesion=3.0, friction_angle=19.6)],
        "regions": [{"material": "soil", "polygon": polygon}],
        "slope": {"direction": "left_to_right" if mirror else "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 50, "tolerance": 1e-5, "max_iterations": 500,
                     "min_m_alpha": 0.2, "surface": circle},
    }
    model.update(extra)
    return model


def _with(model: dict, *, seismic=None, loads=None) -> dict:
    model = json.loads(json.dumps(model))
    if seismic is not None:
        model["analysis"]["seismic"] = seismic
    if loads is not None:
        model["loads"] = loads
    return model


def _mapped(model: dict, method: str = "bishop") -> dict:
    return ogs_to_cslope(model, {"method": method, "kind": "fixed"}).document


def test_seismic_maps_to_options_and_zero_is_omitted():
    opts = _mapped(_with(v047a_fixed(), seismic={"kh": 0.1, "kv": -0.05}))["options"]
    assert opts["seismicHorizontal"] == 0.1 and opts["seismicVertical"] == -0.05
    opts = _mapped(_with(v047a_fixed(), seismic={"kh": 0.2, "kv": 0.0}))["options"]
    assert opts["seismicHorizontal"] == 0.2 and "seismicVertical" not in opts
    for seismic in ({"kh": 0.0, "kv": 0.0}, {}, {"kh": 0}):
        opts = _mapped(_with(v047a_fixed(), seismic=seismic))["options"]
        assert "seismicHorizontal" not in opts and "seismicVertical" not in opts
    opts = _mapped(v047a_fixed())["options"]
    assert "seismicHorizontal" not in opts and "seismicVertical" not in opts


def test_seismic_is_the_same_for_both_orientations_and_for_spencer():
    for mirror in (False, True):
        for method in ("bishop", "spencer"):
            d = _mapped(_with(v047a_fixed(mirror), seismic={"kh": 0.1, "kv": 0.05}), method)
            assert d["options"]["seismicHorizontal"] == 0.1
            assert d["options"]["seismicVertical"] == 0.05


@pytest.mark.parametrize("seismic, match", [
    ({"kh": 1.0}, r"kh debe estar en \[0, 1\)"),
    ({"kh": -0.1}, r"kh debe estar en \[0, 1\)"),
    ({"kv": 1.0}, r"kv debe estar en \(-1, 1\)"),
    ({"kv": -1.0}, r"kv debe estar en \(-1, 1\)"),
    ({"kh": float("nan")}, "finito"),
    ({"kh": float("inf")}, "finito"),
    ({"kh": "0.1"}, "finito"),
    ({"kx": 0.1}, "desconocidos"),
])
def test_seismic_out_of_range_or_malformed_is_refused(seismic, match):
    with pytest.raises(UnsupportedModel, match=match):
        _mapped(_with(v047a_fixed(), seismic=seismic))


def test_loads_map_to_udls_and_line_loads():
    loads = [
        {"type": "udl", "id": "u1", "x1": 50.0, "x2": 70.0, "q": 20.0},
        {"type": "line", "id": "l1", "x": 40.0, "p": 20.0, "angle": 10.0},
        {"type": "udl", "x1": 20.0, "x2": 30.0, "q": 5.0},
        {"type": "line", "x": 45.0, "p": 8.0},
    ]
    d = _mapped(_with(v047a_fixed(), loads=loads))["definition"]
    # no `id`: cslope 0.1.0 reports it as an unknown key
    assert d["udls"] == [
        {"magnitude": 20.0, "x1": 50.0, "x2": 70.0, "direction": "vertical"},
        {"magnitude": 5.0, "x1": 20.0, "x2": 30.0, "direction": "vertical"},
    ]
    assert d["lineLoads"] == [
        {"x": 40.0, "magnitude": 20.0, "angle": 10.0},
        {"x": 45.0, "magnitude": 8.0, "angle": 0.0},
    ]
    d = _mapped(v047a_fixed())["definition"]
    assert "udls" not in d and "lineLoads" not in d


def test_line_load_angle_goes_through_unchanged_in_both_orientations():
    load = {"type": "line", "id": "l1", "x": 40.0, "p": 20.0, "angle": 10.0}
    for mirror in (False, True):
        x = -40.0 if mirror else 40.0
        d = _mapped(_with(v047a_fixed(mirror), loads=[dict(load, x=x)]))["definition"]
        assert d["lineLoads"][0]["angle"] == 10.0 and d["lineLoads"][0]["x"] == x
        assert d["orientation"] == ("ltr" if mirror else "rtl")


def test_zero_loads_are_omitted_with_a_note():
    loads = [{"type": "udl", "id": "u0", "x1": 50.0, "x2": 70.0, "q": 0.0},
             {"type": "line", "id": "l0", "x": 40.0, "p": 0.0, "angle": 5.0}]
    conv = ogs_to_cslope(_with(v047a_fixed(), loads=loads), _check("fixed"))
    assert "udls" not in conv.document["definition"] and "lineLoads" not in conv.document["definition"]
    assert any("u0" in n for n in conv.notes) and any("l0" in n for n in conv.notes)


@pytest.mark.parametrize("loads, match", [
    ([{"type": "udl", "id": "u", "x1": 70.0, "x2": 50.0, "q": 1.0}], "x1 >= x2"),
    ([{"type": "udl", "id": "u", "x1": 50.0, "x2": 50.0, "q": 1.0}], "x1 >= x2"),
    ([{"type": "udl", "id": "u", "x1": 50.0, "x2": 70.0, "q": -1.0}], "q < 0"),
    ([{"type": "line", "id": "l", "x": 40.0, "p": -1.0, "angle": 0.0}], "p < 0"),
    ([{"type": "line", "id": "l", "x": 40.0, "p": 1.0, "angle": 91.0}], "angle fuera"),
    ([{"type": "line", "id": "l", "x": 40.0, "p": 1.0, "angle": -90.5}], "angle fuera"),
    ([{"type": "udl", "id": "a", "x1": 1.0, "x2": 2.0, "q": 1.0},
      {"type": "udl", "id": "a", "x1": 3.0, "x2": 4.0, "q": 1.0}], "repetido"),
    ([{"type": "patch", "id": "p"}], "no soportado"),
    ([{"type": "udl", "id": "u", "x1": 1.0, "x2": 2.0, "q": 1.0, "direction": "normal"}], "desconocidos"),
    ([{"type": "udl", "id": "u", "x1": 1.0, "x2": 2.0, "q": float("nan")}], "finito"),
])
def test_invalid_loads_are_refused(loads, match):
    with pytest.raises(UnsupportedModel, match=match):
        _mapped(_with(v047a_fixed(), loads=loads))


def test_loads_and_seismic_need_version_0_2():
    loads = [{"type": "udl", "id": "u", "x1": 50.0, "x2": 70.0, "q": 20.0}]
    for kwargs in ({"loads": loads}, {"seismic": {"kh": 0.1, "kv": 0.0}}):
        model = _with(v047a_fixed(), **kwargs)
        model["version"] = "0.1"
        with pytest.raises(UnsupportedModel, match='requieren version "0.2"'):
            _mapped(model)
    # a v0.1 model without the new fields converts exactly as before
    model = v047a_fixed()
    model["version"] = "0.1"
    d = _mapped(model)
    assert "udls" not in d["definition"] and "seismicHorizontal" not in d["options"]


def test_v0_1_document_is_identical_to_v0_2_without_the_new_fields():
    a, b = v047a_fixed(), v047a_fixed()
    a["version"] = "0.1"
    assert _mapped(a) == _mapped(b)


# --- the oracle: angle convention (ltr and rtl), seismic and udl, mirror symmetry (cslope 0.1.0)

def _fos(cs, model: dict, method: str = "bishop") -> float:
    doc = _mapped(model, method)
    errors = [i for i in cs.validate(doc) if i.get("severity") == "error"]
    assert not errors, errors
    return cs.analyse(doc)["minFOS"]


def _mirror_load(load: dict) -> dict:
    out = dict(load)
    if "x" in out:
        out["x"] = -out["x"]
        out["angle"] = -out.get("angle", 0.0)
    else:
        out["x1"], out["x2"] = -load["x2"], -load["x1"]
    return out


LINE = {"type": "line", "id": "l1", "x": 40.0, "p": 20.0, "angle": 0.0}


def test_oracle_line_load_angle_convention_in_both_orientations():
    cs = pytest.importorskip("cslope")
    rtl_base = _fos(cs, v047a_fixed())
    ltr_base = _fos(cs, v047a_fixed(True))
    assert rtl_base == pytest.approx(ltr_base, rel=1e-9)
    assert rtl_base == pytest.approx(0.9850842466548518, rel=1e-9)

    def fos(mirror: bool, angle: float) -> float:
        load = dict(LINE, angle=angle)
        load = _mirror_load(load) if mirror else load
        # `_mirror_load` flips the sign for the mirror image; undo it to express the angle in the model frame.
        if mirror:
            load["angle"] = angle
        return _fos(cs, _with(v047a_fixed(mirror), loads=[load]))

    rtl = {a: fos(False, a) for a in (0.0, 10.0, -10.0)}
    ltr = {a: fos(True, a) for a in (0.0, 10.0, -10.0)}
    # reference values: oracle output quoted in the module docstring
    assert rtl[0.0] == pytest.approx(0.9836208911149462, rel=1e-9)
    assert rtl[10.0] == pytest.approx(0.9920950618992327, rel=1e-9)
    assert rtl[-10.0] == pytest.approx(0.9753135037279751, rel=1e-9)
    assert ltr[0.0] == pytest.approx(0.9836208911149332, rel=1e-9)
    assert ltr[10.0] == pytest.approx(0.9753135037279624, rel=1e-9)
    assert ltr[-10.0] == pytest.approx(0.9920950618992197, rel=1e-9)
    # direction of the effect: +x against the sliding raises F, along the sliding lowers it
    assert rtl[10.0] > rtl[0.0] > rtl[-10.0]
    assert ltr[10.0] < ltr[0.0] < ltr[-10.0]
    # mirror symmetry: x -> -x, ltr, and the angle with the opposite sign give the same F
    for angle in (10.0, -10.0):
        assert ltr[-angle] == pytest.approx(rtl[angle], rel=1e-9)


def test_oracle_seismic_and_udl_are_mirror_symmetric():
    cs = pytest.importorskip("cslope")
    base = _fos(cs, v047a_fixed())
    for seismic in ({"kh": 0.1, "kv": 0.0}, {"kh": 0.0, "kv": 0.1}, {"kh": 0.0, "kv": -0.1}):
        a = _fos(cs, _with(v047a_fixed(), seismic=seismic))
        b = _fos(cs, _with(v047a_fixed(True), seismic=seismic))
        assert a == pytest.approx(b, rel=1e-9), seismic
    kh = _fos(cs, _with(v047a_fixed(), seismic={"kh": 0.1, "kv": 0.0}))
    kv_down = _fos(cs, _with(v047a_fixed(), seismic={"kh": 0.0, "kv": 0.1}))
    kv_up = _fos(cs, _with(v047a_fixed(), seismic={"kh": 0.0, "kv": -0.1}))
    assert kh == pytest.approx(0.7905926841940195, rel=1e-4)   # X1 §2.2 T1
    assert kv_down < base < kv_up                                 # kv > 0 is downward: heavier, lower F
    udl = {"type": "udl", "id": "u1", "x1": 50.0, "x2": 70.0, "q": 20.0}
    a = _fos(cs, _with(v047a_fixed(), loads=[udl]))
    b = _fos(cs, _with(v047a_fixed(True), loads=[_mirror_load(udl)]))
    assert a == pytest.approx(b, rel=1e-9)
    assert a == pytest.approx(0.9590357325570893, rel=1e-4)    # X1 §2.2 T4
    assert a < base
    # Spencer (Morgenstern-Price with a constant function) also accepts the fields
    sp0 = _fos(cs, v047a_fixed(), "spencer")
    sp = _fos(cs, _with(v047a_fixed(), seismic={"kh": 0.1, "kv": 0.0}), "spencer")
    sp_ltr = _fos(cs, _with(v047a_fixed(True), seismic={"kh": 0.1, "kv": 0.0}), "spencer")
    assert sp < sp0 and sp == pytest.approx(sp_ltr, rel=1e-9)
    assert sp == pytest.approx(0.7909056976112471, rel=5e-4)   # X1 §2.2 T1 MP-constante (other options)


# --- schema v0.3 (contract F3.8): undrained, polyline, Morgenstern-Price and Janbu

V047A_POLYLINE = [[30, 25.000001], [35, 25.520953], [40, 26.973391], [45, 29.525055], [51.29111842105263, 35.0]]


def v03_model(**analysis) -> dict:
    """V047a fixed circle as a v0.3 model; `analysis` entries replace the ones of the circle model."""
    model = v047a_fixed()
    model["version"] = "0.3"
    model["analysis"].update(analysis)
    return model


def _undrained(model: dict, **fields) -> dict:
    mat = model["materials"][0]
    mat.pop("cohesion"), mat.pop("friction_angle")
    mat.update(model="undrained", undrained_strength=25.0, **fields)
    return model


def _doc(model: dict, method: str, kind: str = "fixed", **options) -> dict:
    return ogs_to_cslope(model, {"method": method, "kind": kind, "options": options}).document


def test_undrained_maps_to_cslope_undrained_without_gradient():
    d = _doc(_undrained(v03_model()), "bishop")["definition"]
    assert d["materials"][0]["model"] == {"kind": "undrained", "unitWeight": 20.0, "undrainedShearStrength": 25.0}


def test_undrained_gradient_datum_and_limit_map_to_surefdepth_surateofchange_sumax():
    model = _undrained(v03_model(), strength_datum=35.0, strength_gradient=1.5, strength_limit=60.0)
    model["materials"][0]["undrained_strength"] = 10.0
    mdl = _doc(model, "bishop")["definition"]["materials"][0]["model"]
    assert mdl == {"kind": "undrained", "unitWeight": 20.0, "undrainedShearStrength": 10.0,
                   "suRefDepth": 35.0, "suRateOfChange": 1.5, "suMax": 60.0}


def test_undrained_keeps_unit_weight_sat_and_ru_like_mohr_coulomb():
    model = _undrained(v03_model())
    model["materials"][0].update(unit_weight_sat=21.0, ru=0.2)
    mdl = _doc(model, "bishop")["definition"]["materials"][0]["model"]
    assert mdl["unitWeightSat"] == 21.0 and mdl["ru"] == 0.2


@pytest.mark.parametrize("fields, match", [
    ({"strength_datum": 35.0}, "van juntos"),
    ({"strength_gradient": 1.0, "strength_datum": None}, "van juntos"),
    ({"strength_limit": 50.0}, "sin strength_gradient"),
    ({"undrained_strength": float("nan")}, "finito"),
    ({"bogus": 1}, "desconocidos"),
])
def test_undrained_with_inconsistent_fields_is_refused(fields, match):
    model = _undrained(v03_model())
    model["materials"][0].update(fields)
    with pytest.raises(UnsupportedModel, match=match):
        _doc(model, "bishop")


def test_polyline_maps_to_customsurfaces_with_customplanesonly_and_no_axis():
    model = v03_model(surface={"type": "polyline", "points": V047A_POLYLINE})
    d = _doc(model, "spencer")["definition"]
    assert d["customSurfaces"] == [{"points": [[float(x), float(y)] for x, y in V047A_POLYLINE]}]
    assert d["customPlanesOnly"] is True and "customSearchPlanes" not in d


def test_polyline_with_x_not_increasing_is_refused():
    model = v03_model(surface={"type": "polyline", "points": [[30, 25], [30, 26], [40, 27]]})
    with pytest.raises(UnsupportedModel, match="strictly increasing"):
        _doc(model, "spencer")


def test_bishop_on_a_polyline_is_refused_like_the_engine_does():
    model = v03_model(surface={"type": "polyline", "points": V047A_POLYLINE})
    with pytest.raises(UnsupportedModel, match="solo admite superficies circulares"):
        _doc(model, "bishop")


def test_direction_of_a_fixed_polyline_is_its_higher_end_to_its_lower_end():
    model = v03_model(surface={"type": "polyline", "points": V047A_POLYLINE})
    model["slope"] = {"direction": "auto"}
    d = _doc(model, "spencer")
    assert d["definition"]["orientation"] == "rtl"            # the right end (y = 35) is the entry


@pytest.mark.parametrize("function, expected", [
    ("constant", "constant"), ("half_sine", "half-sine"), ("clipped_sine", "clipped-sine"),
    ("trapezoidal", "trapezoidal"),
])
def test_morgenstern_price_functions_map_to_kebab_case(function, expected):
    model = v03_model(methods=["morgenstern_price"], interslice={"function": function})
    doc = _doc(model, "morgenstern_price")
    assert doc["options"]["method"] == "Morgenstern-Price" and doc["options"]["intersliceFunction"] == expected
    assert "intersliceDataPoints" not in doc["options"]


def test_morgenstern_price_data_points_and_default_function():
    pts = [[0.0, 0.0], [0.5, 1.0], [1.0, 0.0]]
    model = v03_model(methods=["morgenstern_price"], interslice={"function": "data_points", "points": pts})
    opts = _doc(model, "morgenstern_price")["options"]
    assert opts["intersliceFunction"] == "data-point-specified" and opts["intersliceDataPoints"] == pts
    # without `interslice` the function is half_sine (F3.4), cSlope's default
    assert _doc(v03_model(methods=["morgenstern_price"]), "morgenstern_price")["options"][
        "intersliceFunction"] == "half-sine"
    # a check can carry its own function (the importer writes one per model, but the converter is general)
    opts = _doc(model, "morgenstern_price", interslice={"function": "constant"})["options"]
    assert opts["intersliceFunction"] == "constant"


@pytest.mark.parametrize("interslice, match", [
    ({"function": "parabolic"}, "desconocida"),
    ({"function": "data_points"}, "al menos 2 puntos"),
    ({"function": "half_sine", "points": [[0, 1], [1, 1]]}, "solo se admite con data_points"),
])
def test_invalid_interslice_is_refused(interslice, match):
    with pytest.raises(UnsupportedModel, match=match):
        _doc(v03_model(methods=["morgenstern_price"], interslice=interslice), "morgenstern_price")


def test_spencer_is_still_morgenstern_price_with_a_constant_function():
    opts = _doc(v03_model(), "spencer")["options"]
    assert opts["method"] == "Morgenstern-Price" and opts["intersliceFunction"] == "constant"


def test_janbu_maps_to_janbu_with_the_correction_flag():
    simple = _doc(v03_model(), "janbu_simplified")["options"]
    corrected = _doc(v03_model(), "janbu_corrected")["options"]
    assert simple["method"] == corrected["method"] == "Janbu"
    assert simple["janbuCorrection"] is False and corrected["janbuCorrection"] is True
    assert "intersliceFunction" not in simple


def test_v0_3_fields_need_version_0_3_and_name_the_first_one():
    cases = [
        (lambda m: _undrained(m), "bishop", 'model: "undrained" requiere version "0.3"'),
        (lambda m: m["analysis"].update(surface={"type": "polyline", "points": V047A_POLYLINE}), "spencer",
         'surface.type: "polyline" requiere version "0.3"'),
        (lambda m: None, "morgenstern_price", "methods: morgenstern_price requiere version"),
        (lambda m: None, "janbu_corrected", "methods: janbu_corrected requiere version"),
    ]
    for mutate, method, match in cases:
        model = v03_model(methods=[method])
        mutate(model)
        model["version"] = "0.2"
        with pytest.raises(UnsupportedModel, match=match):
            _doc(model, method)
    old = v047a_fixed()
    assert _doc(old, "bishop")["options"]["method"] == "Bishop"      # 0.1 / 0.2 without v0.3 fields: as before


def test_v0_3_loads_and_seismic_are_accepted():
    model = _with(v03_model(), seismic={"kh": 0.1, "kv": 0.0})
    assert _doc(model, "spencer")["options"]["seismicHorizontal"] == 0.1


# --- the oracle reproduces the F3.8 values (cslope 0.1.0, 50 slices, tolerance 1e-5; reproduced by the coordinator)

ORACLE_CIRCLE = [
    ("M-P constant", "spencer", None, 0.9841002710),
    ("M-P half_sine", "morgenstern_price", None, 0.9840779260),
    ("Janbu simplificado", "janbu_simplified", None, 0.9452285578),
    ("Janbu corregido", "janbu_corrected", None, 0.9883537594),
]
ORACLE_POLYLINE = [
    ("M-P constant", "spencer", 0.9991304877),
    ("M-P half_sine", "morgenstern_price", 0.9999384297),
    ("Janbu corregido", "janbu_corrected", 0.9993458659),
]


def _oracle_fos(cs, model: dict, method: str) -> float:
    doc = _doc(model, method)
    errors = [i for i in cs.validate(doc) if i.get("severity") == "error"]
    assert not errors, errors
    result = cs.analyse(doc)
    assert result["criticalSurface"].get("converged", True), (method, result["criticalSurface"])
    return result["minFOS"]


@pytest.mark.parametrize("name, method, interslice, expected", ORACLE_CIRCLE)
def test_oracle_circle_values_of_f3_8(name, method, interslice, expected):
    cs = pytest.importorskip("cslope")
    model = v03_model(methods=[method])
    assert _oracle_fos(cs, model, method) == pytest.approx(expected, rel=1e-9), name


@pytest.mark.parametrize("name, method, expected", ORACLE_POLYLINE)
def test_oracle_polyline_values_of_f3_8(name, method, expected):
    cs = pytest.importorskip("cslope")
    model = v03_model(methods=[method], surface={"type": "polyline", "points": V047A_POLYLINE})
    assert _oracle_fos(cs, model, method) == pytest.approx(expected, rel=1e-9), name


def test_oracle_undrained_values_of_f3_8():
    cs = pytest.importorskip("cslope")
    constant = _undrained(v03_model())
    assert _oracle_fos(cs, constant, "bishop") == pytest.approx(1.5697595025, rel=1e-9)
    linear = _undrained(v03_model(), strength_datum=35.0, strength_gradient=1.0)
    linear["materials"][0]["undrained_strength"] = 10.0
    assert _oracle_fos(cs, linear, "bishop") == pytest.approx(1.0373275799, rel=1e-9)
    # the limit does not bite here (X11 1.2): a limit of 22 leaves the value as it is
    limited = _undrained(v03_model(), strength_datum=35.0, strength_gradient=1.0, strength_limit=22.0)
    limited["materials"][0]["undrained_strength"] = 10.0
    assert _oracle_fos(cs, limited, "bishop") == pytest.approx(1.0373275799, rel=1e-9)


def test_oracle_other_interslice_functions_on_the_circle():
    cs = pytest.importorskip("cslope")
    expected = {"clipped_sine": 0.9840846639, "trapezoidal": 0.9840713928}      # X11 §2.2
    for fn, value in expected.items():
        model = v03_model(methods=["morgenstern_price"], interslice={"function": fn})
        assert _oracle_fos(cs, model, "morgenstern_price") == pytest.approx(value, rel=1e-9), fn
    model = v03_model(methods=["morgenstern_price"], interslice={
        "function": "data_points", "points": [[0.0, 0.0], [0.5, 1.0], [1.0, 0.0]]})
    assert _oracle_fos(cs, model, "morgenstern_price") == pytest.approx(0.9840869415, rel=1e-9)


def test_oracle_mirror_gives_the_same_fos_for_the_new_methods():
    """Contract F3.8 criterion 4 on the oracle side: x -> -x, with the direction reversed."""
    cs = pytest.importorskip("cslope")
    for method in ("morgenstern_price", "janbu_corrected"):
        a = _oracle_fos(cs, v03_model(methods=[method], surface={"type": "polyline", "points": V047A_POLYLINE}), method)
        mirrored = v03_model(methods=[method], surface={
            "type": "polyline", "points": [[-x, y] for x, y in reversed(V047A_POLYLINE)]})
        mirrored["regions"] = [{"material": "soil", "polygon": [[-x, y] for x, y in
                                                                 [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]]]}]
        mirrored["slope"] = {"direction": "left_to_right"}
        assert _oracle_fos(cs, mirrored, method) == pytest.approx(a, rel=1e-9), method


# --- R10A-11: `auto` with the polyline ends fitted to the ground (E13c)

def _hill_model(points: list[list[float]], direction: str = "auto") -> dict:
    """A symmetric hill (ground y = 10 + x/2 up to the top at x = 20, then back down) with a fixed polyline."""
    model = v03_model(surface={"type": "polyline", "points": points}, methods=["spencer"])
    model["materials"] = [_material("soil", 18.0)]
    model["regions"] = [{"material": "soil", "polygon": [[0, 0], [0, 10], [20, 20], [40, 10], [40, 0]]}]
    model["slope"] = {"direction": direction}
    model["analysis"].pop("search", None)
    return model


def test_auto_direction_uses_the_polyline_ends_fitted_to_the_ground():
    # as written the left end is the higher one (10.5 > 10.4), but both ends lie under the ground and the fitted ones
    # are at (6.5, 13.25) and (28.97, 15.5): the entry is on the right (E13c, R10A-11).
    model = _hill_model([[12, 10.5], [15, 9], [18, 10.4]])
    assert _doc(model, "spencer")["definition"]["orientation"] == "rtl"


def test_fitted_polyline_ends_trim_an_end_over_the_ground_and_extend_one_under_it():
    # the left end, (2, 18), is over the ground (y = 11) and is trimmed where the polyline goes under it, at
    # (5.5, 12.75); the right end, (18, 14), is under the ground (y = 19) and is extended along its segment to
    # the ground of the right flank, at (21.5, 19.25).
    model = _hill_model([[2, 18], [8, 9], [14, 8], [18, 14]])
    (xl, yl), (xr, yr) = _fitted_ends(model)
    assert (xl, yl) == pytest.approx((5.5, 12.75), abs=1e-9)
    assert (xr, yr) == pytest.approx((21.5, 19.25), abs=1e-9)
    assert _doc(model, "spencer")["definition"]["orientation"] == "rtl"     # 19.25 > 12.75: the right end is the entry


def _fitted_ends(model: dict):
    from to_cslope import fitted_polyline_ends
    outline = outline_of(regions_of(model))
    return fitted_polyline_ends(model["analysis"]["surface"]["points"], outline)


def test_fitted_polyline_ends_of_a_polyline_already_on_the_ground_are_unchanged():
    model = _hill_model([[0.0, 10.0], [10.0, 5.0], [30.0, 5.0], [40.0, 10.0]])
    assert _fitted_ends(model) == ((0.0, 10.0), (40.0, 10.0))


# ------------------------------------------------ reinforcements (schema v0.4, E14m)

ORACLE_ROWS_RS = os.path.join(HERE, "..", "..", "crates", "ogs-core", "tests", "f3r_oracle.rs")
_R_METHODS = {"Bishop": ("bishop", None), "MorgensternPriceConstant": ("morgenstern_price", {"function": "constant"}),
              "JanbuSimplified": ("janbu_simplified", None), "JanbuCorrected": ("janbu_corrected", None)}


def v047a_v04(reinforcements: list[dict], method: str = "bishop", interslice=None, mirror: bool = False) -> dict:
    """V047a, fixed circle, version 0.4, with the reinforcements of a row of ``f3r_oracle.rs``."""
    model = v047a_fixed(mirror=mirror)
    model["version"] = "0.4"
    model["analysis"]["methods"] = [method]
    if interslice:
        model["analysis"]["interslice"] = interslice
    model["reinforcements"] = reinforcements
    return model


def _oracle_rows_from_the_rust_test() -> list[tuple[str, str, list[dict], float]]:
    """(label, method, reinforcements, value) of every ``check(...)`` of ``f3r_oracle.rs``: the same rows and values
    that the engine must reproduce, so that the oracle side and the engine side cannot drift apart."""
    import re
    text = open(ORACLE_ROWS_RS, encoding="utf-8").read()
    consts = dict(re.findall(r'const (\w+): &str = r#"(.*?)"#;', text))
    rows = []
    for label, method, const, want in re.findall(
            r'check\(\s*"([^"]+)",\s*Method::(\w+),\s*(\w+),\s*([\d.]+),', text):
        rows.append((label, method, json.loads(consts[const]), float(want)))
    return rows


ORACLE_ROWS = _oracle_rows_from_the_rust_test()


def test_the_rust_oracle_file_has_every_row_and_method():
    labels = {r[0] for r in ORACLE_ROWS}
    # E14o-9 (R11A-09): the two trivial rows inc_up30_pas / inc_up45_pas became cmp30_pas / cmp45_pas (embedded and
    # compressed) and three capx_* rows (bond, interface and tieback below tensile_capacity) were added: 33 labels x 4.
    assert len(ORACLE_ROWS) == 132 and len(labels) == 33
    assert {r[1] for r in ORACLE_ROWS} == set(_R_METHODS)


@pytest.mark.parametrize("label, method, reinforcements, want", ORACLE_ROWS,
                         ids=[f"{r[0]}-{r[1]}" for r in ORACLE_ROWS])
def test_oracle_rows_of_f4_13_and_x17_through_the_converter(label, method, reinforcements, want):
    """The converter reproduces the oracle figure of every row of X17 §4.3 to §4.5 (six decimals: rel 2e-6)."""
    cs = pytest.importorskip("cslope")
    ogs_method, interslice = _R_METHODS[method]
    model = v047a_v04(reinforcements, ogs_method, interslice)
    assert _oracle_fos(cs, model, ogs_method) == pytest.approx(want, rel=2e-6), label


def _one(reinforcement: dict, **kw) -> dict:
    return v047a_v04([reinforcement], **kw)


ANCHOR = {"type": "anchor", "id": "A1", "x1": 52, "y1": 28, "x2": 25, "y2": 28, "application": "active",
          "tensile_capacity": 100, "direction": "axial"}
PILE = {"type": "pile", "id": "P1", "x1": 40, "y1": 33, "x2": 40, "y2": 22, "application": "passive", "force": 60,
        "direction": "angle", "angle": 0, "spacing": 1.5}
SHEET = {"type": "sheet_pile", "id": "S1", "x1": 40, "y1": 33, "x2": 40, "y2": 22, "application": "active",
         "force": 120, "direction": "angle", "angle": 0}


def test_tension_elements_go_to_reinforcements_with_explicit_direction_and_application():
    d = _mapped(_one(ANCHOR))["definition"]
    assert "piles" not in d
    assert d["reinforcements"] == [{"x1": 52.0, "y1": 28.0, "x2": 25.0, "y2": 28.0, "tensileCapacity": 100.0,
                                    "direction": "axial", "application": "active"}]


@pytest.mark.parametrize("kind", ["anchor", "nail", "geosynthetic"])
def test_the_three_tension_types_share_the_target_and_keep_every_optional_field(kind):
    item = dict(ANCHOR, type=kind, application="passive", direction="bisector", end1_capacity=5.0,
                end2_capacity=7.0, spacing=2.5)
    r = _mapped(_one(item))["definition"]["reinforcements"][0]
    assert (r["application"], r["direction"], r["end1Capacity"], r["end2Capacity"], r["spacing"]) == (
        "passive", "bisector", 5.0, 7.0, 2.5)


def test_pullout_models_map_to_the_camel_case_kinds_of_cslope():
    bond = _mapped(_one(dict(ANCHOR, pullout={"model": "bond", "strength": 30, "bonded_length": 10})))
    assert bond["definition"]["reinforcements"][0]["pullout"] == {"kind": "bond", "strength": 30.0, "bondedLength": 10.0}
    plain = _mapped(_one(dict(ANCHOR, pullout={"model": "bond", "strength": 30})))
    assert plain["definition"]["reinforcements"][0]["pullout"] == {"kind": "bond", "strength": 30.0}
    iface = _mapped(_one(dict(ANCHOR, pullout={"model": "interface", "adhesion": 10, "friction_angle": 20,
                                               "coverage": 0.5})))
    assert iface["definition"]["reinforcements"][0]["pullout"] == {
        "kind": "interface", "adhesion": 10.0, "frictionAngle": 20.0, "coverage": 0.5}
    dev = _mapped(_one(dict(ANCHOR, pullout={"model": "development", "length1": 3, "length2": 0})))
    assert dev["definition"]["reinforcements"][0]["pullout"] == {"kind": "development", "length1": 3.0, "length2": 0.0}


def test_piles_go_to_piles_with_the_hyphenated_location_and_explicit_fields():
    d = _mapped(_one(PILE))["definition"]
    assert "reinforcements" not in d
    assert d["piles"] == [{"x1": 40.0, "y1": 33.0, "x2": 40.0, "y2": 22.0, "force": 60.0, "direction": "angle",
                           "application": "passive", "location": "slip-surface", "angle": 0.0, "spacing": 1.5}]


def test_a_sheet_pile_is_a_pile_with_spacing_1_and_the_force_per_metre():
    pile = _mapped(_one(SHEET))["definition"]["piles"][0]
    assert pile["spacing"] == 1.0 and pile["force"] == 120.0 and pile["wall"] is True
    assert pile["location"] == "slip-surface" and pile["application"] == "active"


def test_tangent_and_perpendicular_piles_carry_no_angle():
    for direction in ("tangent", "perpendicular"):
        pile = _mapped(_one(dict(PILE, direction=direction, angle=None)))["definition"]["piles"][0]
        assert pile["direction"] == direction and "angle" not in pile


def test_a_model_with_the_five_types_converts_to_two_lists_and_is_valid_for_cslope():
    cs = pytest.importorskip("cslope")
    items = [ANCHOR, dict(ANCHOR, id="N1", type="nail", y1=27, y2=27), dict(ANCHOR, id="G1", type="geosynthetic",
             y1=26, y2=26), PILE, dict(SHEET, id="S2", x1=45, x2=45)]
    doc = _mapped(v047a_v04(items))
    assert len(doc["definition"]["reinforcements"]) == 3 and len(doc["definition"]["piles"]) == 2
    assert [i for i in cs.validate(doc) if i.get("severity") == "error"] == []


def test_an_empty_or_absent_list_adds_nothing_in_any_version():
    plain = _mapped(v047a_fixed())["definition"]
    for model in (v047a_fixed(reinforcements=[]), v047a_v04([])):
        d = _mapped(model)["definition"]
        assert d == plain and "reinforcements" not in d and "piles" not in d


def test_reinforcements_need_version_0_4():
    for version in ("0.1", "0.2", "0.3"):
        model = _one(ANCHOR)
        model["version"] = version
        with pytest.raises(UnsupportedModel, match='version "0.4"'):
            _mapped(model)


def test_version_0_4_still_admits_loads_seismic_and_the_v0_3_fields():
    model = _with(_one(ANCHOR), seismic={"kh": 0.1}, loads=[{"type": "line", "x": 40, "p": 20}])
    model["analysis"]["methods"] = ["janbu_corrected"]
    d = _mapped(model, "janbu_corrected")
    assert d["options"]["seismicHorizontal"] == 0.1 and d["options"]["janbuCorrection"] is True
    assert d["definition"]["lineLoads"] and d["definition"]["reinforcements"]


@pytest.mark.parametrize("mutate, match", [
    (lambda i: i.update(location="slip_surface"), "location"),          # E14m-3: no such field in v0.4
    (lambda i: i.update(prestress=50), "prestress"),
    (lambda i: i.update(application="both"), "application"),
    (lambda i: i.update(direction="perpendicular"), "direction"),
    (lambda i: i.pop("tensile_capacity"), "tensile_capacity"),
    (lambda i: i.update(id=""), "id"),
    (lambda i: i.update(type="strut"), "type"),
    (lambda i: i.update(pullout={"model": "grout"}), "grout"),
    (lambda i: i.update(pullout={"model": "bond", "strength": 1, "adhesion": 2}), "adhesion"),
])
def test_malformed_reinforcements_are_refused(mutate, match):
    item = dict(ANCHOR)
    mutate(item)
    with pytest.raises(UnsupportedModel, match=match):
        _mapped(_one(item))


# E14o-11 (R11A-11): the converter refuses what `ogs` refuses (F4.2), so that the harness never compares an invalid
# model: before, these five were ACCEPTED while `ogs analyze` answered rc = 2.
RANGE_BOND = {"model": "bond", "strength": 30, "bonded_length": 10}
RANGE_IFACE = {"model": "interface", "adhesion": 10, "friction_angle": 25, "coverage": 0.8}


@pytest.mark.parametrize("base, mutate, match", [
    (PILE, lambda i: i.update(force=-1), "force"),
    (SHEET, lambda i: i.update(force=-0.5), "force"),
    (ANCHOR, lambda i: i.update(x2=i["x1"], y2=i["y1"]), "longitud"),
    (SHEET, lambda i: i.update(x2=41), "x2"),
    (ANCHOR, lambda i: i.update(pullout=dict(RANGE_BOND, bonded_length=30)), "bonded_length"),
    (PILE, lambda i: i.update(direction="angle", angle=90), "angle"),
    (PILE, lambda i: i.update(direction="angle", angle=-90), "angle"),
    (SHEET, lambda i: i.update(direction="angle", angle=90.0), "angle"),
    (ANCHOR, lambda i: i.update(tensile_capacity=-1), "tensile_capacity"),
    (ANCHOR, lambda i: i.update(end1_capacity=-1), "end1_capacity"),
    (ANCHOR, lambda i: i.update(end2_capacity=-1), "end2_capacity"),
    (ANCHOR, lambda i: i.update(spacing=0), "spacing"),
    (ANCHOR, lambda i: i.update(spacing=-2), "spacing"),
    (PILE, lambda i: i.update(spacing=0), "spacing"),
    (ANCHOR, lambda i: i.update(pullout=dict(RANGE_BOND, strength=-1)), "strength"),
    (ANCHOR, lambda i: i.update(pullout=dict(RANGE_BOND, bonded_length=0)), "bonded_length"),
    (ANCHOR, lambda i: i.update(pullout=dict(RANGE_IFACE, adhesion=-1)), "adhesion"),
    (ANCHOR, lambda i: i.update(pullout=dict(RANGE_IFACE, friction_angle=90)), "friction_angle"),
    (ANCHOR, lambda i: i.update(pullout=dict(RANGE_IFACE, friction_angle=-1)), "friction_angle"),
    (ANCHOR, lambda i: i.update(pullout=dict(RANGE_IFACE, coverage=0)), "coverage"),
    (ANCHOR, lambda i: i.update(pullout=dict(RANGE_IFACE, coverage=1.5)), "coverage"),
    (ANCHOR, lambda i: i.update(pullout={"model": "development", "length1": -1, "length2": 0}), "length1"),
    (ANCHOR, lambda i: i.update(pullout={"model": "development", "length1": 0, "length2": -1}), "length2"),
])
def test_values_out_of_range_are_refused_like_ogs_does(base, mutate, match):
    item = dict(base)
    mutate(item)
    with pytest.raises(UnsupportedModel, match=match):
        _mapped(_one(item))


@pytest.mark.parametrize("item", [
    dict(ANCHOR, tensile_capacity=0),                                      # zero capacity is valid (no_capacity)
    dict(PILE, force=0),
    dict(SHEET, force=0),
    dict(PILE, angle=89.99),
    dict(PILE, angle=-89.99),
    dict(ANCHOR, pullout=dict(RANGE_BOND, bonded_length=27)),              # L = 27: equal is valid
    dict(ANCHOR, pullout=dict(RANGE_IFACE, friction_angle=0, adhesion=0, coverage=1)),
    dict(ANCHOR, pullout={"model": "development", "length1": 0, "length2": 0}),
    dict(ANCHOR, end1_capacity=0, end2_capacity=0, spacing=0.001),
])
def test_values_on_the_edge_of_the_range_are_accepted(item):
    _mapped(_one(item))


def test_a_pile_with_location_or_a_wrong_angle_is_refused():
    with pytest.raises(UnsupportedModel, match="location"):
        _mapped(_one(dict(PILE, location="slip_surface")))
    with pytest.raises(UnsupportedModel, match="angle"):
        _mapped(_one(dict(PILE, angle=None)))
    with pytest.raises(UnsupportedModel, match="angle"):
        _mapped(_one(dict(PILE, direction="tangent")))
    with pytest.raises(UnsupportedModel, match="spacing"):
        _mapped(_one(dict(SHEET, spacing=1.0)))


def test_repeated_ids_are_refused():
    with pytest.raises(UnsupportedModel, match="repetido"):
        _mapped(v047a_v04([ANCHOR, dict(ANCHOR, y1=27, y2=27)]))


def test_oracle_the_mirror_of_a_row_gives_the_same_fos():
    """x -> -x, with the direction reversed: the pile and the anchor are mirrored and the FS is the same (X17 §1.3)."""
    cs = pytest.importorskip("cslope")

    def mirrored(items):
        out = []
        for it in items:
            it = dict(it)
            it["x1"], it["x2"] = -it["x1"], -it["x2"]
            out.append(it)
        return out

    for items in ([ANCHOR], [PILE], [SHEET], [dict(PILE, direction="angle", angle=20)]):
        a = _oracle_fos(cs, v047a_v04(items), "bishop")
        b = _oracle_fos(cs, v047a_v04(mirrored(items), mirror=True), "bishop")
        assert b == pytest.approx(a, rel=1e-9), items


def test_oracle_drops_the_active_element_in_compression_that_ogs_applies():
    """X17 §1.5: the installed cSlope (a80f9a0) drops an active element with ``along > 0``; the contract (E14m-1)
    applies it. The two rows are therefore not oracle rows of the engine: this test records what the oracle gives
    (the slope without reinforcement) so that the difference stays documented."""
    cs = pytest.importorskip("cslope")
    base = _oracle_fos(cs, v047a_fixed(), "bishop")
    for x2, y2 in ((59.382686, 41.5), (55.091883, 47.091883)):
        item = dict(ANCHOR, x1=36, y1=28, x2=x2, y2=y2)
        assert _oracle_fos(cs, v047a_v04([item]), "bishop") == pytest.approx(base, rel=1e-9)


# ------------------------------------------------ tension crack and ponded water (schema v0.5, F5.2 / F5.3)

F5_ROWS = os.path.normpath(os.path.join(HERE, "..", "..", "crates", "ogs-core", "tests", "data", "f3g"))


def v05(crack=None, **overrides) -> dict:
    model = stacked_model(**overrides)
    model["version"] = "0.5"
    if crack is not None:
        model["analysis"]["tension_crack"] = crack
    return model


def _options(model: dict, method: str = "bishop") -> dict:
    return ogs_to_cslope(model, _check("fixed", method)).document["options"]


def test_crack_fixed_depth_maps_to_depth_and_water_fraction():
    o = _options(v05({"depth": 2.5, "water_fill": 0.25}))
    assert o["tensionCrackDepth"] == 2.5 and o["tensionCrackWater"] == 0.25
    assert "tensionCrackAuto" not in o


def test_crack_auto_maps_to_auto_without_depth():
    o = _options(v05({"depth": "auto", "water_fill": 1.0}))
    assert o["tensionCrackAuto"] is True and o["tensionCrackWater"] == 1.0
    assert "tensionCrackDepth" not in o


def test_dry_crack_writes_water_zero_explicitly():
    o = _options(v05({"depth": 2, "water_fill": 0}))
    assert o["tensionCrackDepth"] == 2.0 and o["tensionCrackWater"] == 0.0


def test_no_crack_writes_no_crack_option():
    for model in (stacked_model(), v05()):
        assert not [k for k in _options(model) if k.startswith("tensionCrack")]


@pytest.mark.parametrize("crack, match", [
    ({"depth": 2.0}, "water_fill"),                                   # water_fill is required, no default
    ({"water_fill": 1.0}, "depth"),
    ({"depth": 0, "water_fill": 1.0}, "depth"),
    ({"depth": -1.0, "water_fill": 1.0}, "depth"),
    ({"depth": "deep", "water_fill": 1.0}, "depth"),
    ({"depth": float("nan"), "water_fill": 1.0}, "depth"),
    ({"depth": 2.0, "water_fill": 1.5}, "water_fill"),
    ({"depth": 2.0, "water_fill": -0.1}, "water_fill"),
    ({"depth": 2.0, "water_fill": 1.0, "x": 10.0}, "desconocido"),   # deny_unknown_fields, no position field
    ([1, 2], "objeto"),
])
def test_malformed_crack_is_refused_like_the_engine(crack, match):
    with pytest.raises(UnsupportedModel, match=match):
        ogs_to_cslope(v05(crack), _check("fixed"))


def test_crack_needs_version_0_5():
    for version in ("0.1", "0.2", "0.3", "0.4"):
        model = v05({"depth": 2.0, "water_fill": 0.0})
        model["version"] = version
        with pytest.raises(UnsupportedModel, match='tension_crack requiere version "0.5"'):
            ogs_to_cslope(model, _check("fixed"))


def test_version_0_5_admits_everything_of_the_earlier_versions():
    model = v05({"depth": 2.0, "water_fill": 0.0}, loads=[{"type": "line", "x": 30, "p": 20}])
    model["analysis"].update(seismic={"kh": 0.1}, methods=["janbu_corrected"])
    model["reinforcements"] = [dict(ANCHOR)]
    doc = ogs_to_cslope(model, _check("fixed", "janbu_corrected")).document
    assert doc["options"]["seismicHorizontal"] == 0.1 and doc["options"]["janbuCorrection"] is True
    assert doc["options"]["tensionCrackDepth"] == 2.0
    assert doc["definition"]["lineLoads"] and doc["definition"]["reinforcements"]


def test_crack_with_water_has_the_same_water_weight_rule_as_the_piezometric_line():
    imperial = v05({"depth": 2.0, "water_fill": 1.0}, units="imperial", water={"unit_weight": 62.4})
    with pytest.raises(UnsupportedModel, match="waterUnitWeight"):
        ogs_to_cslope(imperial, _check("fixed"))
    dry = v05({"depth": 2.0, "water_fill": 0.0}, units="imperial", water={"unit_weight": 62.4})
    ogs_to_cslope(dry, _check("fixed"))          # a dry crack uses no water weight
    si = ogs_to_cslope(v05({"depth": 2.0, "water_fill": 0.5}), _check("fixed"))
    assert any("9.807" in n for n in si.notes)


def test_default_water_weight_follows_the_units_e15l6():
    from to_cslope import default_water_unit_weight
    assert default_water_unit_weight({"units": "SI"}) == 9.81
    assert default_water_unit_weight({}) == 9.81
    for label in ("imperial", "Imperial", " IMPERIAL ", "imp"):
        assert abs(default_water_unit_weight({"units": label}) - 62.4493) < 1e-3


def test_imperial_without_unit_weight_uses_62_45_and_is_refused_e15l6():
    # Absent water.unit_weight in imperial is 62.45 pcf, as the engine: cSlope (9.807) cannot be faithful.
    crack = v05({"depth": 2.0, "water_fill": 1.0}, units="imperial")
    with pytest.raises(UnsupportedModel, match="62.4"):
        ogs_to_cslope(crack, _check("fixed"))
    piezo = stacked_model(units="Imperial", water={"piezometric_line": [[0, 5.0], [40, 5.0]]})
    with pytest.raises(UnsupportedModel, match="waterUnitWeight"):
        ogs_to_cslope(piezo, _check("fixed"))
    # In SI the default (9.81) converts, as always.
    si = stacked_model(water={"piezometric_line": [[0, 5.0], [40, 5.0]]})
    assert any("9.807" in n for n in ogs_to_cslope(si, _check("fixed")).notes)


def test_piezometric_line_is_always_free_water_not_clipped():
    for version in ("0.1", "0.3", "0.5"):
        model = stacked_model(water={"unit_weight": 9.807, "piezometric_line": [[0, 5.0], [40, 5.0]]})
        model["version"] = version
        wt = ogs_to_cslope(model, _check("fixed")).document["definition"]["waterTable"]
        assert wt == {"mode": "custom", "value": [[0.0, 5.0], [40.0, 5.0]], "freeWater": True, "followBoundary": False}


def test_water_above_ground_helper():
    outline = Polygon([(0, 0), (0, 15), (40, 15), (40, 0)])
    assert not water_above_ground(outline, [[0, 5.0], [40, 5.0]])
    assert not water_above_ground(outline, [[0, 15.0], [40, 15.0]])         # at the ground: nothing is ponded
    assert water_above_ground(outline, [[0, 17.0], [40, 5.0]])
    assert water_above_ground(outline, [[0, 5.0], [40, 15.5]])


def test_ru_under_ponded_water_is_noted_as_not_comparable():
    materials = [_material("fill", 18.0, ru=0.2), _material("clay", 17.0)]
    ponded = stacked_model(materials=materials, water={"unit_weight": 9.807, "piezometric_line": [[0, 17.0], [40, 17.0]]})
    assert any("E15c-ru" in n for n in ogs_to_cslope(ponded, _check("fixed")).notes)
    below = stacked_model(materials=materials, water={"unit_weight": 9.807, "piezometric_line": [[0, 5.0], [40, 5.0]]})
    assert not any("E15c-ru" in n for n in ogs_to_cslope(below, _check("fixed")).notes)


def _rows():
    path = os.path.join(F5_ROWS, "expected.json")
    if not os.path.isfile(path):
        return []
    with open(path, encoding="utf-8") as fh:
        exp = json.load(fh)
    return [(rid, row) for rid, row in sorted(exp["rows"].items())]


@pytest.mark.parametrize("rid, row", _rows())
def test_oracle_rows_of_x21_through_the_converter(rid, row):
    """The 55 rows of X21 (migrated to v0.5 in ``crates/ogs-core/tests/data/f3g``): the converter must reproduce the oracle
    figures that ``expected.json`` records, to 1e-6 (they come from the prototype adapter ``X21_proto/oracle.py``)."""
    cs = pytest.importorskip("cslope")
    with open(os.path.join(F5_ROWS, "rows", f"{rid}.json"), encoding="utf-8") as fh:
        model = json.load(fh)
    if "expect_error" in row:
        # X21-A07: the oracle finds no valid surface (the crack is deeper than the circle)
        doc = ogs_to_cslope(model, {"method": "bishop", "kind": "fixed"}).document
        with pytest.raises(Exception):
            cs.analyse(doc)
        return
    assert row["oracle"], rid
    for method, expected in row["oracle"].items():
        got = _oracle_fos(cs, model, method)
        assert got == pytest.approx(expected, rel=1e-6), (rid, method)


@pytest.mark.parametrize("piezo", [
    [[0, 24.0], [100, 24.0]],                                  # X21-N02: flat, under the ground
    [[0, 24.0], [45, 24.0], [60, 33.0], [100, 33.5]],          # follows the slope from under it
    [[0, 25.0], [30, 25.0], [100, 25.0]],                       # on the ground along the bench (y = 25)
])
@pytest.mark.parametrize("method", ["bishop", "spencer", "janbu_corrected"])
def test_oracle_is_unchanged_without_ponded_water(piezo, method):
    """F5.3 / identity: a piezometric line that never goes above the ground gives the same FS with the old document
    (line clipped to the ground, ``freeWater: false``) and with the new one (free water, not clipped)."""
    cs = pytest.importorskip("cslope")
    with open(os.path.join(F5_ROWS, "rows", "X21-N02.json"), encoding="utf-8") as fh:
        model = json.load(fh)
    model["water"] = {"unit_weight": 9.807, "piezometric_line": piezo}
    assert not water_above_ground(outline_of(regions_of(model)), piezo)
    doc = ogs_to_cslope(model, {"method": method, "kind": "fixed"}).document
    assert doc["definition"]["waterTable"]["freeWater"] is True
    new = cs.analyse(doc)["minFOS"]
    old_doc = json.loads(json.dumps(doc))
    old_doc["definition"]["waterTable"] = {"mode": "custom", "value": doc["definition"]["waterTable"]["value"],
                                           "freeWater": False}
    old = cs.analyse(old_doc)["minFOS"]
    assert new == pytest.approx(old, rel=1e-9)


# ------------------------------------------- Ito-Matsui piles: lateral_pressure and capacity (schema v0.5, E15i-10)

X22_ROWS = os.path.normpath(os.path.join(HERE, "..", "..", "docs", "fase3", "exploracion", "X22_filas"))
IM_METHODS = ("bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected")
IM_PILE = {"type": "pile", "id": "P1", "x1": 40, "y1": 33, "x2": 40, "y2": 22, "application": "passive",
           "direction": "angle", "angle": 0, "spacing": 2.4,
           "lateral_pressure": {"model": "ito_matsui", "diameter": 0.8, "location": "centroid"}}


def _im(item: dict | None = None, version: str = "0.5", **kw) -> dict:
    model = v047a_v04([dict(item or IM_PILE, **kw)])
    model["version"] = version
    return model


def _x22_rows() -> dict:
    with open(os.path.join(X22_ROWS, "resultados.json"), encoding="utf-8") as fh:
        return json.load(fh)["filas"]


def _x22_model(rid: str) -> dict:
    """A row of X22 (documents v0.4 with the proposal) in the final format of E15i-1: version 0.5."""
    with open(os.path.join(X22_ROWS, f"{rid}.json"), encoding="utf-8") as fh:
        model = json.load(fh)
    items = model.get("reinforcements") or []
    if any("lateral_pressure" in r or "capacity" in r for r in items):
        model["version"] = "0.5"
    return model


def test_lateral_pressure_pile_writes_diameter_and_no_force():
    pile = _mapped(_im())["definition"]["piles"][0]
    assert pile == {"x1": 40.0, "y1": 33.0, "x2": 40.0, "y2": 22.0, "diameter": 0.8, "direction": "angle",
                    "application": "passive", "location": "centroid", "angle": 0.0, "spacing": 2.4}
    assert "force" not in pile and "shearCapacity" not in pile and "momentCapacity" not in pile


@pytest.mark.parametrize("location, want", [("centroid", "centroid"), ("slip_surface", "slip-surface")])
def test_lateral_pressure_location_maps_with_the_hyphen(location, want):
    lp = dict(IM_PILE["lateral_pressure"], location=location)
    assert _mapped(_im(lateral_pressure=lp))["definition"]["piles"][0]["location"] == want


@pytest.mark.parametrize("capacity, want", [
    ({"shear": 150.0, "moment": 250.0}, {"shearCapacity": 150.0, "momentCapacity": 250.0}),
    ({"shear": 150.0}, {"shearCapacity": 150.0}),
    ({"moment": 250}, {"momentCapacity": 250.0}),
])
def test_capacity_maps_to_shear_and_moment_capacity(capacity, want):
    pile = _mapped(_im(capacity=capacity))["definition"]["piles"][0]
    assert {k: pile[k] for k in ("shearCapacity", "momentCapacity") if k in pile} == want


def test_a_lateral_pressure_pile_and_a_force_pile_go_together_to_piles():
    cs = pytest.importorskip("cslope")
    model = v047a_v04([dict(IM_PILE, capacity={"shear": 300.0}), dict(PILE, id="P2", x1=45, x2=45)])
    model["version"] = "0.5"
    doc = _mapped(model)
    assert ["force" in p for p in doc["definition"]["piles"]] == [False, True]
    assert [i for i in cs.validate(doc) if i.get("severity") == "error"] == []


def test_lateral_pressure_and_capacity_need_version_0_5():
    """E15i-1: with ``"0.4"`` the error is the one of the contract; before 0.4 the reinforcements already need 0.4."""
    with pytest.raises(UnsupportedModel, match='lateral_pressure requiere version "0.5"'):
        _mapped(_im(version="0.4"))
    with pytest.raises(UnsupportedModel, match='lateral_pressure requiere version "0.5"'):
        _mapped(_im(version="0.4", capacity={"shear": 1.0}))
    for version in ("0.3", "0.2", "0.1"):
        with pytest.raises(UnsupportedModel, match="requiere version"):
            _mapped(_im(version=version))


@pytest.mark.parametrize("change, match", [
    ({"force": 60}, "force"),                                              # exactly one of force / lateral_pressure
    ({"lateral_pressure": None}, "force"),                                 # neither
    ({"lateral_pressure": {"model": "other", "diameter": 0.8, "location": "centroid"}}, "model"),
    ({"lateral_pressure": {"model": "ito_matsui", "diameter": 0, "location": "centroid"}}, "diameter"),
    ({"lateral_pressure": {"model": "ito_matsui", "diameter": -1, "location": "centroid"}}, "diameter"),
    ({"lateral_pressure": {"model": "ito_matsui", "diameter": float("nan"), "location": "centroid"}}, "diameter"),
    ({"lateral_pressure": {"model": "ito_matsui", "location": "centroid"}}, "diameter"),
    ({"lateral_pressure": {"model": "ito_matsui", "diameter": 0.8}}, "location"),              # location is mandatory
    ({"lateral_pressure": {"model": "ito_matsui", "diameter": 0.8, "location": "slip-surface"}}, "location"),
    ({"lateral_pressure": {"model": "ito_matsui", "diameter": 0.8, "location": "centroid", "x": 1}}, "x"),
    ({"x2": 40.5}, "x2"),                                                  # vertical
    ({"spacing": 0.8}, "spacing"),                                         # spacing > diameter, strictly
    ({"spacing": 0.5}, "spacing"),
    ({"capacity": {}}, "capacity"),
    ({"capacity": {"shear": 0}}, "capacity.shear"),
    ({"capacity": {"moment": -5}}, "capacity.moment"),
    ({"capacity": {"shear": 5, "torque": 1}}, "torque"),
    ({"capacity": {"shear": float("inf")}}, "capacity.shear"),
])
def test_invalid_lateral_pressure_piles_are_refused(change, match):
    with pytest.raises(UnsupportedModel, match=match):
        _mapped(_im(**change))


def test_capacity_without_lateral_pressure_is_refused():
    model = v047a_v04([dict(PILE, capacity={"shear": 100})])
    model["version"] = "0.5"
    with pytest.raises(UnsupportedModel, match="capacity"):
        _mapped(model)


def test_a_sheet_pile_takes_neither_lateral_pressure_nor_capacity():
    for extra in ({"lateral_pressure": IM_PILE["lateral_pressure"]}, {"capacity": {"shear": 5}}):
        with pytest.raises(UnsupportedModel, match="desconocidos"):
            _mapped(_im(dict(SHEET, **extra), force=None))


def test_force_piles_convert_exactly_as_before_in_v0_4_and_v0_5():
    """Neutrality: without lateral_pressure the document of a pile is the one of F4/F3R, in any version."""
    old = _mapped(_one(PILE))
    new = v047a_v04([PILE])
    new["version"] = "0.5"
    assert _mapped(new) == old
    pile = old["definition"]["piles"][0]
    assert set(pile) == {"x1", "y1", "x2", "y2", "force", "direction", "application", "location", "angle", "spacing"}


def test_corpus_documents_carry_no_ito_matsui_key():
    """Neutrality over the published corpus: no force pile of ``cases/`` gets a ``diameter`` or a capacity key.

    V013b-e (Ito-Matsui, promoted into ``cases/`` in cc66c2e) are the only ones with ``lateral_pressure``: their pile
    document must carry ``diameter`` (and no ``force``), so they are checked on the other side of the rule.
    """
    import glob
    root = os.path.normpath(os.path.join(HERE, "..", "cases"))
    seen = 0
    ito_seen = 0
    for path in sorted(glob.glob(os.path.join(root, "V*.json"))):
        with open(path, encoding="utf-8") as fh:
            case = json.load(fh)
        for check in case["checks"][:1]:
            doc = ogs_to_cslope(case["model"], check).document
            ito = any("lateral_pressure" in r for r in case["model"].get("reinforcements") or [])
            for pile in doc["definition"].get("piles", []):
                if ito:
                    ito_seen += 1
                    assert "diameter" in pile and "force" not in pile, path
                    continue
                seen += 1
                assert not {"diameter", "shearCapacity", "momentCapacity"} & set(pile), path
    assert seen >= 2
    assert ito_seen >= 4      # V013b-e


@pytest.mark.parametrize("rid", sorted(_x22_rows()))
def test_oracle_rows_of_x22_through_the_converter(rid):
    """The 28 rows of X22 (Ito-Matsui, fixed circle) through ``ogs_to_cslope``: the five methods reproduce the oracle
    figures of ``resultados.json`` (six decimals, so |Δ| <= 1e-6). The rows were built with the adapter
    ``X22_proto/oracle.py``, which adds the piles to the document by hand."""
    cs = pytest.importorskip("cslope")
    model = _x22_model(rid)
    for method, figures in _x22_rows()[rid]["metodos"].items():
        m = json.loads(json.dumps(model))
        m["analysis"].pop("interslice", None)
        if method == "morgenstern_price":
            m["analysis"]["interslice"] = {"function": "constant"}
        got = _oracle_fos(cs, m, method)
        assert got == pytest.approx(figures["oracle"], abs=1e-6), (rid, method)


# ---------------------------- Hoek-Brown, SHANSEP and non-circular search (schema v0.6, F6.1-F6.5)

X28_ROWS = os.path.normpath(os.path.join(HERE, "..", "..", "docs", "fase3", "exploracion", "X28_filas"))
X29_ROWS = os.path.normpath(os.path.join(HERE, "..", "..", "docs", "fase3", "exploracion", "X29_filas"))
X30_ROWS = os.path.normpath(os.path.join(HERE, "..", "..", "docs", "fase3", "exploracion", "X30_filas"))

HB_MAT = {
    "id": "soil", "name": "Rock", "model": "hoek_brown", "unit_weight": 26.0,
    "ucs": 30000.0, "gsi": 50.0, "mi": 10.0, "disturbance": 0.7,
}
SH_MAT = {
    "id": "soil", "name": "Clay", "model": "shansep", "unit_weight": 18.0,
    "shansep": {"ratio": 0.25, "exponent": 0.8, "ocr": 1.5},
}


def v06_model(material: dict | None = None, **analysis) -> dict:
    model = v047a_fixed()
    model["version"] = "0.6"
    if material is not None:
        model["materials"] = [json.loads(json.dumps(material))]
    model["analysis"].update(analysis)
    return model


def test_hoek_brown_maps_all_fields_and_always_writes_disturbance():
    cs = pytest.importorskip("cslope")
    for d_val in (0.0, 0.7, 1.0):
        conv = ogs_to_cslope(v06_model(dict(HB_MAT, disturbance=d_val)), _check("fixed", "bishop"))
        mat = conv.document["definition"]["materials"][0]["model"]
        assert mat == {
            "kind": "hoek-brown",
            "unitWeight": 26.0,
            "ucs": 30000.0,
            "gsi": 50.0,
            "mi": 10.0,
            "disturbance": d_val,
        }
        assert "disturbance" in mat
        assert any("Hoek-Brown" in n for n in conv.notes)
        assert [i for i in cs.validate(conv.document) if i.get("severity") == "error"] == []


def test_hoek_brown_keeps_unit_weight_sat_and_ru():
    mat = ogs_to_cslope(
        v06_model(dict(HB_MAT, unit_weight_sat=27.0, ru=0.25)),
        _check("fixed", "bishop"),
    ).document["definition"]["materials"][0]["model"]
    assert mat["unitWeightSat"] == 27.0 and mat["ru"] == 0.25


@pytest.mark.parametrize("source, expected_key, expected_val", [
    ({"ocr": 1.5}, "ocr", 1.5),
    ({"pop": 30.0}, "pop", 30.0),
    ({"ocr_by_elevation": [[20.0, 1.0], [35.0, 2.0]]}, "ocrByElevation", [[20.0, 1.0], [35.0, 2.0]]),
])
def test_shansep_maps_ratio_exponent_and_each_ocr_source(source, expected_key, expected_val):
    cs = pytest.importorskip("cslope")
    # Default exponent (0.8) when omitted, and explicit exponent when provided.
    for exp_in, exp_out in ((None, 0.8), (0.85, 0.85)):
        spec = {"ratio": 0.24, **source}
        if exp_in is not None:
            spec["exponent"] = exp_in
        m = dict(SH_MAT, shansep=spec)
        conv = ogs_to_cslope(v06_model(m), _check("fixed", "bishop"))
        mdl = conv.document["definition"]["materials"][0]["model"]
        assert mdl == {
            "kind": "shansep",
            "unitWeight": 18.0,
            "ratio": 0.24,
            "exponent": exp_out,
            expected_key: expected_val,
        }
        assert len({"ocr", "pop", "ocrByElevation"} & set(mdl)) == 1
        assert [i for i in cs.validate(conv.document) if i.get("severity") == "error"] == []


def test_non_circular_search_sets_option_and_notes_cslope_defaults():
    cs = pytest.importorskip("cslope")
    for nc in ({}, {"seeds": 3, "max_vertices": 33}, {"seeds": 5, "max_vertices": 17}, {"seeds": 1, "max_vertices": 9}):
        model = v06_model(methods=["spencer"])
        model["analysis"].pop("surface", None)
        model["analysis"]["search"] = {"type": "circular_entry_exit", "non_circular": nc}
        conv = ogs_to_cslope(model, _check("search", "spencer"))
        assert conv.document["options"]["nonCircularOptimization"] is True
        assert any("nonCircularOptimization=true" in n and "3 semillas" in n for n in conv.notes)
        assert [i for i in cs.validate(conv.document) if i.get("severity") == "error"] == []


def test_every_v06_field_needs_version_0_6_in_contract_order():
    # Each v0.6 field alone is refused below 0.6.
    for version in ("0.1", "0.2", "0.3", "0.4", "0.5"):
        m_hb = v06_model(HB_MAT)
        m_hb["version"] = version
        with pytest.raises(UnsupportedModel, match=r'materials\[0\]\.model = "hoek_brown" requiere version "0\.6"'):
            _mapped(m_hb)
        m_sh = v06_model(SH_MAT)
        m_sh["version"] = version
        with pytest.raises(UnsupportedModel, match=r'materials\[0\]\.model = "shansep" requiere version "0\.6"'):
            _mapped(m_sh)
    for field_name, val in (
        ("ucs", 30000.0), ("gsi", 50.0), ("mi", 10.0), ("disturbance", 0.7),
        ("shansep", {"ratio": 0.25, "ocr": 1.5}),
    ):
        m = v06_model()
        m["version"] = "0.5"
        m["materials"][0][field_name] = val
        with pytest.raises(UnsupportedModel, match=rf'materials\[0\]\.{field_name} requiere version "0\.6"'):
            _mapped(m)
    m_nc = v06_model(methods=["spencer"])
    m_nc["version"] = "0.5"
    m_nc["analysis"].pop("surface", None)
    m_nc["analysis"]["search"] = {"type": "circular_entry_exit", "non_circular": {}}
    with pytest.raises(UnsupportedModel, match=r'analysis\.search\.non_circular requiere version "0\.6"'):
        ogs_to_cslope(m_nc, _check("search", "spencer"))
    # Order: ucs before gsi, material fields before non_circular.
    m_order = v06_model(methods=["spencer"])
    m_order["version"] = "0.5"
    m_order["materials"][0]["gsi"] = 50.0
    m_order["materials"][0]["ucs"] = 30000.0
    m_order["analysis"].pop("surface", None)
    m_order["analysis"]["search"] = {"type": "circular_entry_exit", "non_circular": {}}
    with pytest.raises(UnsupportedModel, match=r'materials\[0\]\.ucs requiere version "0\.6"'):
        ogs_to_cslope(m_order, _check("search", "spencer"))


def test_unknown_version_lists_all_ten_versions():
    for bad in ("0.0", "0.11", "0.010", "1.0", "v0.6", "0.10 "):
        m = v06_model()
        m["version"] = bad
        with pytest.raises(UnsupportedModel,
                           match='"0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9" o "0.10"'):
            _mapped(m)


def test_version_0_7_is_accepted_with_and_without_global_and_0_8_too():
    for nc in ({"seeds": 3, "max_vertices": 33}, {"seeds": 3, "max_vertices": 33, "global": {}},
               {"global": {"algorithm": "annealing", "generated": 100, "seed": 7}}):
        m = v06_model(methods=["spencer"])
        m["version"] = "0.7"
        m["analysis"].pop("surface", None)
        m["analysis"]["search"] = {"type": "circular_entry_exit", "non_circular": nc}
        conv = ogs_to_cslope(m, _check("search", "spencer"))     # sin error: `global` es de ogs y cSlope no lo usa
        assert conv.document["options"]["nonCircularOptimization"] is True
        assert any("búsqueda global (F7.1)" in n for n in conv.notes) == ("global" in nc)
    m = v06_model()
    m["version"] = "0.7"
    assert ogs_to_cslope(m, _check("fixed", "bishop")).document["options"]    # un modelo v0.7 sin búsqueda no circular
    m["version"] = "0.8"                                  # F8.1: the converter takes up to "0.8"
    assert ogs_to_cslope(m, _check("fixed", "bishop")).document["options"]
    for version in ("0.9", "0.10"):                      # F10.1: the converter takes up to "0.10" (a model without fields of AG-1)
        m["version"] = version
        assert ogs_to_cslope(m, _check("fixed", "bishop")).document["options"], version
    m["version"] = "0.11"
    with pytest.raises(UnsupportedModel, match='"0.9" o "0.10"'):
        ogs_to_cslope(m, _check("fixed", "bishop"))


def test_versions_compare_as_pairs_of_integers_and_the_fields_of_ag_1_need_0_10():
    from to_cslope import first_v10_field, version_at_least, version_tuple
    assert version_tuple("0.10") == (0, 10) and version_tuple("0.9") == (0, 9) and version_tuple("0.09") is None
    assert version_at_least("0.10", "0.9") and not version_at_least("0.9", "0.10") and not version_at_least("0.11", "x")
    assert not version_at_least("0.1", "0.10") and version_at_least("0.10", "0.4") and not version_at_least(None, "0.1")
    m = v06_model()
    m["version"] = "0.10"
    assert first_v10_field(m) is None
    m["materials"][0]["hu"] = None                       # a null counts as absent
    assert first_v10_field(m) is None and ogs_to_cslope(m, _check("fixed", "bishop")).document["options"]
    m["materials"][0]["bbar"] = 0.5
    m["water"] = {**(m.get("water") or {}), "pore_grids": []}
    assert first_v10_field(m) == "water.pore_grids"                    # the water goes before the materials
    del m["water"]["pore_grids"]
    assert first_v10_field(m) == "materials[0].bbar"
    # AG-V1a: B̄ has a conversion now (bBar); what keeps no conversion is the grid
    assert ogs_to_cslope(m, _check("fixed", "bishop")).document["definition"]["materials"][0]["model"]["bBar"] == 0.5
    m["materials"][0]["pore_grid"] = "g"
    with pytest.raises(UnsupportedModel, match=r"materials\[0\]\.pore_grid no tiene conversión a cSlope"):
        ogs_to_cslope(m, _check("fixed", "bishop"))
    del m["materials"][0]["pore_grid"]
    m["version"] = "0.9"
    with pytest.raises(UnsupportedModel, match=r'materials\[0\]\.bbar requiere version "0.10"'):
        ogs_to_cslope(m, _check("fixed", "bishop"))


def test_the_fields_of_ag_2_need_0_10_and_the_wheel_is_no_drawdown_oracle():
    """E20b §1: `to_cslope` refuses the drawdown with an explicit message (the wheel 0.1.0 computes the envelope of Kc = 1 without
    cos φ′); the gate of version speaks first under an older version, and the order of the fields is the one of the engine."""
    from to_cslope import first_v10_field
    m = v06_model()
    m["version"] = "0.10"
    m["analysis"]["rapid_drawdown"] = {"method": "duncan_3_stage", "piezometric_line_before": [[0, 10], [60, 10]]}
    m["materials"][0]["drawdown"] = {"c_r": 1200.0, "phi_r": 16.0}
    # the material goes before the analysis
    assert first_v10_field(m) == "materials[0].drawdown"
    with pytest.raises(UnsupportedModel, match=r"materials\[0\]\.drawdown no tiene conversión a cSlope 0\.1\.0 \(AG-2\): "
                                               r"la rueda 0\.1\.0 no sirve de oráculo de desembalse; usar el WASM de 0f07e7a o xslope"):
        ogs_to_cslope(m, _check("fixed", "bishop"))
    del m["materials"][0]["drawdown"]
    assert first_v10_field(m) == "analysis.rapid_drawdown"
    with pytest.raises(UnsupportedModel, match=r"analysis\.rapid_drawdown no tiene conversión.*no sirve de oráculo de desembalse; "
                                               r"usar el WASM de 0f07e7a o xslope"):
        ogs_to_cslope(m, _check("fixed", "bishop"))
    # under an older version the gate speaks first, with the text of the engine
    m["materials"][0]["drawdown"] = {"c_r": 1200.0, "phi_r": 16.0}
    m["version"] = "0.9"
    with pytest.raises(UnsupportedModel, match=r'materials\[0\]\.drawdown requiere version "0.10"'):
        ogs_to_cslope(m, _check("fixed", "bishop"))
    del m["materials"][0]["drawdown"]
    with pytest.raises(UnsupportedModel, match=r'analysis\.rapid_drawdown requiere version "0.10"'):
        ogs_to_cslope(m, _check("fixed", "bishop"))
    # the loads go before the drawdown, and the probabilistic target after it
    m["version"] = "0.10"
    m["materials"][0]["drawdown"] = {"c_r": 1200.0, "phi_r": 16.0}
    m["loads"] = [{"type": "udl", "x1": 20.0, "x2": 30.0, "q": 10.0, "excess_pore_pressure": False}]
    assert first_v10_field(m) == "materials[0].drawdown"
    del m["materials"][0]["drawdown"]
    assert first_v10_field(m) == "loads[0].excess_pore_pressure"
    # a null counts as absent
    m["loads"][0]["excess_pore_pressure"] = None
    m["analysis"]["rapid_drawdown"] = None
    assert first_v10_field(m) is None


def test_version_0_7_drops_global_and_keeps_the_non_circular_search():
    m = v06_model(methods=["spencer"])
    m["version"] = "0.7"
    m["analysis"].pop("surface", None)
    m["analysis"]["search"] = {"type": "circular_entry_exit", "non_circular": {"seeds": 3, "max_vertices": 33, "global": {}}}
    conv = ogs_to_cslope(m, _check("search", "spencer"))
    assert conv.document["options"]["nonCircularOptimization"] is True
    assert any("búsqueda global (F7.1)" in n for n in conv.notes)
    m["version"] = "0.6"
    with pytest.raises(UnsupportedModel, match=r'non_circular\.global requiere version "0\.7"'):
        ogs_to_cslope(m, _check("search", "spencer"))


def test_previous_version_gates_accept_version_0_6():
    model = v05({"depth": 2.0, "water_fill": 0.25}, loads=[{"type": "line", "x": 30, "p": 20}])
    model["version"] = "0.6"
    model["analysis"].update(seismic={"kh": 0.1}, methods=["janbu_corrected"])
    model["reinforcements"] = [dict(IM_PILE, x1=30, x2=30, y1=15, y2=5, capacity={"shear": 150.0})]
    doc = ogs_to_cslope(model, _check("fixed", "janbu_corrected")).document
    assert doc["options"]["tensionCrackDepth"] == 2.0
    assert doc["options"]["seismicHorizontal"] == 0.1
    assert doc["definition"]["piles"][0]["diameter"] == 0.8


@pytest.mark.parametrize("mutate, match", [
    (lambda m: m.pop("ucs"), "requiere el campo 'ucs'"),
    (lambda m: m.pop("gsi"), "requiere el campo 'gsi'"),
    (lambda m: m.pop("mi"), "requiere el campo 'mi'"),
    (lambda m: m.pop("disturbance"), "requiere el campo 'disturbance'"),
    (lambda m: m.update(ucs=0.0), "ucs"),
    (lambda m: m.update(ucs=-10.0), "ucs"),
    (lambda m: m.update(gsi=-0.1), "GSI"),
    (lambda m: m.update(gsi=100.1), "GSI"),
    (lambda m: m.update(mi=0.0), "mi"),
    (lambda m: m.update(disturbance=-0.1), "disturbance"),
    (lambda m: m.update(disturbance=1.1), "disturbance"),
    (lambda m: m.update(cohesion=5.0), "no admite el campo 'cohesion'"),
    (lambda m: m.update(friction_angle=20.0), "no admite el campo 'friction_angle'"),
    (lambda m: m.update(undrained_strength=10.0), "no admite el campo 'undrained_strength'"),
    (lambda m: m.update(shansep={"ratio": 0.25, "ocr": 1.0}), "no admite el campo 'shansep'"),
])
def test_invalid_hoek_brown_materials_are_refused(mutate, match):
    mat = dict(HB_MAT)
    mutate(mat)
    with pytest.raises(UnsupportedModel, match=match):
        _mapped(v06_model(mat))


@pytest.mark.parametrize("mutate, match", [
    (lambda m: m.pop("shansep"), "requiere el campo 'shansep'"),
    (lambda m: m.update(shansep={"ratio": 0.0, "ocr": 1.0}), "shansep.ratio"),
    (lambda m: m.update(shansep={"ratio": 0.25, "exponent": -0.1, "ocr": 1.0}), "shansep.exponent"),
    (lambda m: m.update(shansep={"ratio": 0.25, "exponent": 1.1, "ocr": 1.0}), "shansep.exponent"),
    (lambda m: m.update(shansep={"ratio": 0.25}), "exactamente uno"),
    (lambda m: m.update(shansep={"ratio": 0.25, "ocr": 1.5, "pop": 10.0}), "exactamente uno"),
    (lambda m: m.update(shansep={"ratio": 0.25, "ocr": 0.9}), "shansep.ocr"),
    (lambda m: m.update(shansep={"ratio": 0.25, "pop": -1.0}), "shansep.pop"),
    (lambda m: m.update(shansep={"ratio": 0.25, "ocr_by_elevation": [[0.0, 1.5]]}), "al menos 2 filas"),
    (lambda m: m.update(shansep={"ratio": 0.25, "ocr_by_elevation": [[0.0, 1.5], [10.0, 0.8]]}), "OCR < 1"),
    (lambda m: m.update(shansep={"ratio": 0.25, "ocr_by_elevation": [[5.0, 1.5], [5.0, 1.2]]}), "estrictamente creciente"),
    (lambda m: m.update(shansep={"ratio": 0.25, "ocr": 1.0, "su_min": 5.0}), "desconocidos"),
    (lambda m: m.update(above_water={"cohesion": 0}), "desconocidos"),
    (lambda m: m.update(cohesion=5.0), "no admite el campo 'cohesion'"),
    (lambda m: m.update(ucs=1000.0), "no admite el campo 'ucs'"),
])
def test_invalid_shansep_materials_are_refused(mutate, match):
    mat = json.loads(json.dumps(SH_MAT))
    mutate(mat)
    with pytest.raises(UnsupportedModel, match=match):
        _mapped(v06_model(mat))


def test_f64_and_f65_rejections_match_the_engine():
    # Bishop with non_circular.
    m_nc = v06_model(methods=["bishop", "spencer"])
    m_nc["analysis"].pop("surface", None)
    m_nc["analysis"]["search"] = {"type": "circular_entry_exit", "non_circular": {}}
    with pytest.raises(UnsupportedModel, match="el método bishop no se admite con analysis.search.non_circular"):
        ogs_to_cslope(m_nc, _check("search", "spencer"))
    m_nc["analysis"]["methods"] = ["spencer"]
    with pytest.raises(UnsupportedModel, match="el método bishop no se admite con analysis.search.non_circular"):
        ogs_to_cslope(m_nc, _check("search", "bishop"))
    # Invalid seeds / max_vertices / extra key in non_circular.
    for bad_nc, match in (
        ({"seeds": 0}, r"\[1, 10\]"),
        ({"seeds": 11}, r"\[1, 10\]"),
        ({"seeds": True}, r"\[1, 10\]"),
        ({"max_vertices": 8}, "9, 17 o 33"),
        ({"extra": 1}, "desconocidos"),
    ):
        m_bad = v06_model(methods=["spencer"])
        m_bad["analysis"].pop("surface", None)
        m_bad["analysis"]["search"] = {"type": "circular_entry_exit", "non_circular": bad_nc}
        with pytest.raises(UnsupportedModel, match=match):
            ogs_to_cslope(m_bad, _check("search", "spencer"))
    # Automatic tension crack and Ito-Matsui with hoek_brown or shansep.
    for mat in (HB_MAT, SH_MAT):
        auto = v06_model(mat, tension_crack={"depth": "auto", "water_fill": 0.5})
        with pytest.raises(UnsupportedModel, match='analysis.tension_crack.depth "auto" no se admite'):
            _mapped(auto)
        fixed = v06_model(mat, tension_crack={"depth": 2.0, "water_fill": 0.5})
        assert _mapped(fixed)["options"]["tensionCrackDepth"] == 2.0
        ito = v06_model(mat)
        ito["reinforcements"] = [dict(IM_PILE)]
        with pytest.raises(UnsupportedModel, match=r"lateral_pressure \(Ito-Matsui\) no se admite"):
            _mapped(ito)
        force_pile = v06_model(mat)
        force_pile["reinforcements"] = [dict(PILE)]
        assert _mapped(force_pile)["definition"]["piles"][0]["force"] == 60.0


def _x28_rows() -> list[tuple[str, dict]]:
    with open(os.path.join(X28_ROWS, "resultados.json"), encoding="utf-8") as fh:
        data = json.load(fh)
    return [(r["id"], r) for r in data["filas"]]


@pytest.mark.parametrize("rid, row", _x28_rows(), ids=[f"{r['id']}-{r['metodo']}" for _, r in _x28_rows()])
def test_oracle_rows_of_x28_hoek_brown_through_the_converter(rid, row):
    """Every X28 fixed-circle Hoek-Brown row reproduces the cSlope oracle figure via ``ogs_to_cslope``."""
    cs = pytest.importorskip("cslope")
    with open(os.path.join(X28_ROWS, f"{rid}.json"), encoding="utf-8") as fh:
        model = json.load(fh)["model"]
    method = row["metodo"]
    if method == "morgenstern_price":
        model["analysis"]["interslice"] = {"function": "constant"}
    doc = _doc(model, method)
    assert [i for i in cs.validate(doc) if i.get("severity") == "error"] == []
    res = cs.analyse(doc)
    # A non-converged cSlope value is a diagnostic only, never an oracle reference.
    if rid == "X28-F-SB" and method in ("spencer", "morgenstern_price"):
        assert not res["criticalSurface"].get("converged", True), (rid, method)
        return
    assert res["criticalSurface"].get("converged", True), (rid, method, res["criticalSurface"])
    assert res["minFOS"] == pytest.approx(row["oracle"], abs=1e-6), (rid, method)


def _x30_rows() -> list[tuple[str, str, float]]:
    with open(os.path.join(X30_ROWS, "resultados.json"), encoding="utf-8") as fh:
        data = json.load(fh)
    out = []
    for rid, methods in data["tabla"].items():
        if rid == "X30-F-V105a":
            continue  # carries prototype `above_water`, excluded from v0.6 by F6.3
        for method, vals in methods.items():
            if vals["oracle"] is not None:
                out.append((rid, method, vals["oracle"]))
    return out


@pytest.mark.parametrize("rid, method, want", _x30_rows(), ids=[f"{r}-{m}" for r, m, _ in _x30_rows()])
def test_oracle_rows_of_x30_shansep_through_the_converter(rid, method, want):
    """Every v0.6 SHANSEP row of X30 reproduces the cSlope oracle figure via ``ogs_to_cslope``."""
    cs = pytest.importorskip("cslope")
    with open(os.path.join(X30_ROWS, f"{rid}.json"), encoding="utf-8") as fh:
        entry = json.load(fh)
    model = entry["model"]
    if method == "morgenstern_price":
        model["analysis"]["interslice"] = {"function": "constant"}
    kind = "search" if "search" in model["analysis"] else "fixed"
    if kind == "search":
        doc = ogs_to_cslope(model, {"method": method, "kind": "search"}).document
        assert [i for i in cs.validate(doc) if i.get("severity") == "error"] == []
        result = cs.analyse(doc)
        assert result["criticalSurface"].get("converged", True), (rid, method)
        got = result["minFOS"]
    else:
        got = _oracle_fos(cs, model, method)
    assert got == pytest.approx(want, abs=2e-6), (rid, method)



# ------------------------------------------------------------------------------------------------------------------
# v0.8 (F8.13): modulator, curve, Barton-Bandis and step joints. Every conversion has a model written by hand.
# ------------------------------------------------------------------------------------------------------------------

import math  # noqa: E402

from to_cslope import (  # noqa: E402
    barton_bandis_points,
    barton_bandis_sampling_error,
    barton_bandis_tau,
    first_v08_field,
    joint_window_alpha,
    step_window_modifier,
)

# the simple slope of cSlope (10 m high, 2H:1V, sliding towards +x) and its critical circle with Bishop
SIMPLE_POLYGON = [[0, 0], [0, 15], [15, 15], [35, 5], [50, 5], [50, 0]]
SIMPLE_CIRCLE = {"type": "circle", "xc": 35.11082118499054, "yc": 32.91644557609772, "r": 27.91666062198139}
MC30 = {"id": "soil", "name": "soil", "model": "mohr_coulomb", "unit_weight": 19.0, "cohesion": 5.0, "friction_angle": 30.0}


def v08_model(material: dict | None = None, mirror: bool = False, **analysis) -> dict:
    """Simple slope with one material, version 0.8, fixed circle, explicit direction."""
    polygon = [[50 - x, y] for x, y in SIMPLE_POLYGON] if mirror else SIMPLE_POLYGON
    surface = dict(SIMPLE_CIRCLE, xc=50 - SIMPLE_CIRCLE["xc"]) if mirror else SIMPLE_CIRCLE
    model = {
        "format": "opengeoslide", "version": "0.8", "meta": {"id": "T-v08"}, "units": "SI",
        "materials": [json.loads(json.dumps(material or MC30))],
        "regions": [{"material": (material or MC30)["id"], "polygon": polygon}],
        "slope": {"direction": "right_to_left" if mirror else "left_to_right"},
        "analysis": {"methods": ["bishop"], "slices": 50, "surface": surface},
    }
    model["analysis"].update(analysis)
    return model


def _fos08(model: dict, method: str = "bishop") -> float:
    cs = pytest.importorskip("cslope")
    from run import run_cslope
    res = run_cslope(cs, ogs_to_cslope(model, {"method": method, "kind": "fixed"}).document)
    assert res["error"] is None, res["error"]
    return res["fos"]


def _mat(mid: str = "soil", **fields) -> dict:
    return {"id": mid, "name": mid, "unit_weight": 19.0, **fields}


def test_first_v08_field_follows_the_order_of_e18b():
    model = v08_model()
    assert first_v08_field(model) is None
    model["analysis"]["strength_state"] = "peak"
    assert first_v08_field(model) == "analysis.strength_state"
    # per material, in list order: the model of a material comes before its fields; fields in the order of the table
    m0 = dict(MC30, id="a", anisotropy=[[-90, 1], [90, 1]], residual={"cohesion": 1, "friction_angle": 20})
    m1 = _mat("b", model="barton_bandis", phi_r=28.0, jrc=8.0, jcs=50000.0)
    model["materials"] = [m0, m1]
    assert first_v08_field(model) == "materials[0].anisotropy"
    model["materials"] = [dict(MC30, id="a"), m1]
    assert first_v08_field(model) == 'materials[1].model = "barton_bandis"'
    m2 = dict(MC30, id="c", joints=[{}], residual={"cohesion": 1, "friction_angle": 20})
    model["materials"] = [m2]
    assert first_v08_field(model) == "materials[0].joints"
    # a null counts as absent
    assert first_v08_field({"materials": [dict(MC30, anisotropy=None, joints=None, residual=None)]}) is None


@pytest.mark.parametrize("field, material", [
    ("materials[0].model = \"shear_normal\"", _mat(model="shear_normal", strength_curve=[[0, 0], [100, 50]])),
    ("materials[0].model = \"barton_bandis\"", _mat(model="barton_bandis", phi_r=28.0, jrc=8.0, jcs=50000.0)),
    ("materials[0].anisotropy", dict(MC30, anisotropy=[[-90, 1], [90, 1]])),
    ("materials[0].residual", dict(MC30, residual={"cohesion": 1.0, "friction_angle": 20.0})),
])
def test_the_v08_fields_need_version_0_8(field, material):
    model = v08_model(material)
    model["version"] = "0.7"
    with pytest.raises(UnsupportedModel, match=re.escape(field) + r' requiere version "0\.8"'):
        ogs_to_cslope(model, _check("fixed", "bishop"))
    model["version"] = "0.8"
    assert ogs_to_cslope(model, _check("fixed", "bishop")).document["options"]


def test_shear_normal_keeps_the_points_and_a_straight_line_is_mohr_coulomb():
    cs = pytest.importorskip("cslope")
    points = [[0.0, 5.0], [1000.0, 5.0 + 1000.0 * math.tan(math.radians(30.0))]]
    conv = ogs_to_cslope(v08_model(_mat(model="shear_normal", strength_curve=points, unit_weight_sat=20.0, ru=0.1)),
                         _check("fixed", "bishop"))
    mat = conv.document["definition"]["materials"][0]["model"]
    assert mat == {"kind": "shear-normal", "unitWeight": 19.0, "points": points, "unitWeightSat": 20.0, "ru": 0.1}
    assert [i for i in cs.validate(conv.document) if i.get("severity") == "error"] == []
    # X39 §5: a line (c = 5, tan phi = tan 30) is the Mohr-Coulomb material, to 1e-9
    line = v08_model(_mat(model="shear_normal", strength_curve=points))
    assert _fos08(line) == pytest.approx(_fos08(v08_model()), rel=1e-9)


@pytest.mark.parametrize("curve, why", [
    ([[0, 0]], "de 2 a 100"),
    ([[0, 0], [1, 1], [1, 2]], "estrictamente creciente"),
    ([[0, 0], [1, -1]], "τ ≥ 0"),
    ([[-1, 0], [1, 1]], "σ′n ≥ 0"),
    ([[0, 0], [1]], "pares"),
])
def test_shear_normal_refuses_a_bad_curve(curve, why):
    with pytest.raises(UnsupportedModel, match=re.escape(why)):
        ogs_to_cslope(v08_model(_mat(model="shear_normal", strength_curve=curve)), _check("fixed", "bishop"))


def test_barton_bandis_points_by_hand_for_the_values_of_e18a():
    # E18a: Barton-Choubey JRC 8, JCS 4000, phi_r 20: tau(30, 60, ..., 180) = 22.606219, 41.377736, ... (absolute 1e-5)
    for sigma, tau in zip((30, 60, 90, 120, 150, 180),
                          (22.606219, 41.377736, 58.855187, 75.518406, 91.588242, 107.19213)):
        assert barton_bandis_tau(20.0, 8.0, 4000.0, sigma) == pytest.approx(tau, abs=1e-5)
    assert barton_bandis_tau(20.0, 8.0, 4000.0, 754.81) == pytest.approx(364.79, abs=0.005)
    # F8.2: zero in tension, no roughness term from JCS on, cap of 70° (phi_r 30, JRC 8: 78° at 1e-6·JCS)
    assert barton_bandis_tau(30.0, 8.0, 100.0, -5.0) == 0.0 and barton_bandis_tau(30.0, 8.0, 100.0, 0.0) == 0.0
    assert barton_bandis_tau(30.0, 8.0, 100.0, 150.0) == pytest.approx(150.0 * math.tan(math.radians(30.0)))
    assert barton_bandis_tau(30.0, 8.0, 100.0, 1e-4) == pytest.approx(1e-4 * math.tan(math.radians(70.0)))


def test_barton_bandis_is_sampled_as_zero_plus_200_log_points_and_two_nodes():
    conv = ogs_to_cslope(v08_model(_mat(model="barton_bandis", phi_r=30.0, jrc=8.0, jcs=50000.0)), _check("fixed", "bishop"))
    pts = conv.document["definition"]["materials"][0]["model"]["points"]
    assert pts[0] == [0.0, 0.0]
    sigmas = [p[0] for p in pts]
    assert all(b > a for a, b in zip(sigmas, sigmas[1:]))
    assert sigmas[1] == pytest.approx(1e-6 * 50000.0) and sigmas[-1] == pytest.approx(2.0 * 50000.0)
    assert len(pts) == 1 + 200 + 2 and 50000.0 in sigmas        # (0, 0), 200 log points, JCS and the cap node
    sigma_cap = 50000.0 * 10 ** (-(70.0 - 30.0) / 8.0)         # theta = 70° there
    assert any(math.isclose(x, sigma_cap, rel_tol=1e-12) for x in sigmas)
    # spacing is logarithmic: the ratio of consecutive log points is constant (but around the two inserted nodes)
    ratios = [b / a for a, b in zip(sigmas[2:], sigmas[3:])]
    assert max(ratios) / min(ratios) < 2.0 and min(ratios) < 1.0001 + 0.0762      # nodes split one ratio in two
    assert all(p[1] == pytest.approx(barton_bandis_tau(30.0, 8.0, 50000.0, p[0]), rel=1e-12) for p in pts[1:])
    assert any("Barton-Bandis (F8.13)" in n for n in conv.notes)


@pytest.mark.parametrize("phi_r, jrc, jcs", [(30, 8, 50000), (30, 8, 1000), (30, 16, 100), (25, 4, 100), (20, 8, 4000)])
def test_barton_bandis_sampling_error_is_measured_and_the_nodes_refine_it(phi_r, jrc, jcs):
    """X43 §5.1 measured 0.07 %-0.12 % of its own sampling. Here the 200 log points alone have 0.14 % to 0.68 %; with the two
    exact nodes (JCS and the 70° cap) the largest relative error of tau over [1e-6·JCS, 2·JCS] is <= 0.02 %."""
    bare = [[0.0, 0.0]] + [[s, barton_bandis_tau(phi_r, jrc, jcs, s)]
                           for s in (jcs * 1e-6 * (2e6) ** (i / 199) for i in range(200))]
    err_bare, _ = barton_bandis_sampling_error(phi_r, jrc, jcs, bare, n=4000)
    err, at = barton_bandis_sampling_error(phi_r, jrc, jcs, n=4000)
    assert err <= 2e-4, (err, at)
    assert err_bare <= 7e-3
    assert err < err_bare or err_bare < 2e-4


def test_barton_bandis_with_jrc_zero_is_mohr_coulomb_without_cohesion():
    """X39 §5: JRC = 0 is MC(c = 0, phi_r); the sampled line goes through the origin, so cSlope gives the same FS."""
    bb = v08_model(_mat(model="barton_bandis", phi_r=30.0, jrc=0.0, jcs=50000.0))
    mc = v08_model(_mat(model="mohr_coulomb", cohesion=0.0, friction_angle=30.0))
    assert _fos08(bb) == pytest.approx(_fos08(mc), rel=1e-9)


def test_barton_bandis_rejects_out_of_range_values():
    for fields, why in ((dict(phi_r=70.0, jrc=8.0, jcs=100.0), "phi_r"), (dict(phi_r=0.0, jrc=8.0, jcs=100.0), "phi_r"),
                        (dict(phi_r=30.0, jrc=20.5, jcs=100.0), "JRC"), (dict(phi_r=30.0, jrc=8.0, jcs=0.0), "JCS"),
                        (dict(phi_r=30.0, jrc=8.0), "requiere el campo 'jcs'")):
        with pytest.raises(UnsupportedModel, match=why):
            ogs_to_cslope(v08_model(_mat(model="barton_bandis", **fields)), _check("fixed", "bishop"))
    with pytest.raises(UnsupportedModel, match="no admite el campo 'cohesion'"):
        ogs_to_cslope(v08_model(_mat(model="barton_bandis", phi_r=30.0, jrc=8.0, jcs=100.0, cohesion=1.0)),
                      _check("fixed", "bishop"))
    with pytest.raises(UnsupportedModel, match="no admite el campo 'jrc'"):
        ogs_to_cslope(v08_model(dict(MC30, jrc=8.0)), _check("fixed", "bishop"))


def test_anisotropy_of_a_mohr_coulomb_material_is_the_same_pairs_and_a_constant_one_is_mohr_coulomb():
    pairs = [[-90, 0.5], [0, 1.0], [90, 1.5]]                    # X38 §3.4
    conv = ogs_to_cslope(v08_model(dict(MC30, anisotropy=pairs)), _check("fixed", "bishop"))
    assert conv.document["definition"]["materials"][0]["model"] == {
        "kind": "anisotropic-function", "unitWeight": 19.0, "cohesion": 5.0, "frictionAngle": 30.0,
        "modifierFunction": [[-90.0, 0.5], [0.0, 1.0], [90.0, 1.5]]}
    # G2 on the oracle: a constant modulator m is MC(c·m, phi·m); m = 1 is MC (X38 §3.4: exact)
    for m in (1.0, 0.8, 1.5):
        const = v08_model(dict(MC30, anisotropy=[[-90, m], [90, m]]))
        ref = v08_model(dict(MC30, cohesion=5.0 * m, friction_angle=30.0 * m))
        assert _fos08(const) == pytest.approx(_fos08(ref), rel=1e-9)


def test_anisotropy_is_in_the_sliding_frame_and_is_not_reflected_with_the_mirror():
    """F8.0, X38 §3.4: the model and its mirror give the same FS with the same function; reflecting the function changes it."""
    pairs = [[-90, 0.5], [0, 1.0], [90, 1.5]]
    reflected = [[-a, f] for a, f in pairs][::-1]
    ltr = _fos08(v08_model(dict(MC30, anisotropy=pairs)))
    rtl = _fos08(v08_model(dict(MC30, anisotropy=pairs), mirror=True))
    assert rtl == pytest.approx(ltr, rel=1e-9)
    other = _fos08(v08_model(dict(MC30, anisotropy=reflected)))
    assert abs(other - ltr) / ltr > 0.05
    assert _fos08(v08_model(dict(MC30, anisotropy=reflected), mirror=True)) == pytest.approx(other, rel=1e-9)


def test_anisotropy_of_undrained_and_shansep_goes_to_the_model_key():
    cs = pytest.importorskip("cslope")
    pairs = [[-45, 0.82], [0, 1.0], [60, 1.5]]
    und = v08_model(_mat(model="undrained", undrained_strength=30.0, anisotropy=pairs))
    und["version"] = "0.8"
    doc = ogs_to_cslope(und, _check("fixed", "bishop")).document
    assert doc["definition"]["materials"][0]["model"] == {
        "kind": "undrained", "unitWeight": 19.0, "undrainedShearStrength": 30.0,
        "anisotropy": [[-45.0, 0.82], [0.0, 1.0], [60.0, 1.5]]}
    assert [i for i in cs.validate(doc) if i.get("severity") == "error"] == []
    sh = v08_model(_mat(model="shansep", shansep={"ratio": 0.25, "exponent": 0.8, "ocr": 1.5}, anisotropy=pairs))
    doc = ogs_to_cslope(sh, _check("fixed", "bishop")).document
    assert doc["definition"]["materials"][0]["model"]["anisotropy"] == [[-45.0, 0.82], [0.0, 1.0], [60.0, 1.5]]
    assert doc["definition"]["materials"][0]["model"]["kind"] == "shansep"
    assert [i for i in cs.validate(doc) if i.get("severity") == "error"] == []
    # a modulator of 1 everywhere changes nothing (G2)
    one = v08_model(_mat(model="undrained", undrained_strength=30.0, anisotropy=[[-90, 1.0], [90, 1.0]]))
    plain = v08_model(_mat(model="undrained", undrained_strength=30.0))
    assert _fos08(one) == pytest.approx(_fos08(plain), rel=1e-9)


@pytest.mark.parametrize("bad, why", [
    ([[0, 1.0]], "de 2 a 50"),
    ([[0, 1.0], [0, 1.0]], "estrictamente creciente"),
    ([[-91, 1.0], [0, 1.0]], "α en [-90, 90]"),
    ([[0, -0.1], [10, 1.0]], "f ≥ 0"),
])
def test_anisotropy_refuses_a_bad_function(bad, why):
    with pytest.raises(UnsupportedModel, match=re.escape(why)):
        ogs_to_cslope(v08_model(dict(MC30, anisotropy=bad)), _check("fixed", "bishop"))


def test_anisotropy_where_the_contract_forbids_it_is_refused():
    pairs = [[-90, 1.0], [90, 1.0]]
    hb = _mat(model="hoek_brown", ucs=30000.0, gsi=50.0, mi=10.0, disturbance=0.0, anisotropy=pairs)
    with pytest.raises(UnsupportedModel, match="no admite el campo 'anisotropy'"):
        ogs_to_cslope(v08_model(hb), _check("fixed", "bishop"))
    with pytest.raises(UnsupportedModel, match="no admite el campo 'anisotropy'"):
        ogs_to_cslope(v08_model(_mat(model="shear_normal", strength_curve=[[0, 0], [10, 5]], anisotropy=pairs)),
                      _check("fixed", "bishop"))
    both = dict(MC30, anisotropy=pairs, joints=[{"dip": 30, "dip_direction": "right", "a": 5, "b": 5,
                                                 "strength": {"model": "mohr_coulomb", "cohesion": 1, "friction_angle": 6}}])
    with pytest.raises(UnsupportedModel, match="joints y anisotropy a la vez"):
        ogs_to_cslope(v08_model(both), _check("fixed", "bishop"))


# ------------------------------------------------------------------------------------------------ joints with a step

def test_the_window_of_a_joint_moves_to_the_sliding_frame_with_alpha_j_equal_s_beta():
    right, left = {"dip": 25, "dip_direction": "right"}, {"dip": 25, "dip_direction": "left"}
    # beta = -dip (right) or +dip (left); s = +1 for rtl and -1 for ltr (the `sign` of slicer.rs)
    assert joint_window_alpha(right, "ltr") == 25.0 and joint_window_alpha(left, "ltr") == -25.0
    assert joint_window_alpha(right, "rtl") == -25.0 and joint_window_alpha(left, "rtl") == 25.0
    # the mirror of a model reflects the dip direction and the orientation: the same alpha_j
    assert joint_window_alpha(right, "ltr") == joint_window_alpha(left, "rtl")
    # E18a, slice 7 of Compound: base 48.5° to the right, family at 50.5° to the right, sliding to the right
    assert joint_window_alpha({"dip": 50.5, "dip_direction": "right"}, "ltr") == 50.5


def test_step_window_by_hand():
    # inside: window of ±5° around 25°, factor 0.4, ramps of 0.01°
    assert step_window_modifier(25.0, 5.0, 0.4) == [[-90.0, 1.0], [20 - 0.01, 1.0], [20.0, 0.4], [30.0, 0.4],
                                                    [30.01, 1.0], [90.0, 1.0]]
    # leaves [-90, 90] by the top: alpha_j = 85, a = 10 -> [75, 90] and [-90, -85] (modulo 180)
    assert step_window_modifier(85.0, 10.0, 0.4) == [[-90.0, 0.4], [-85.0, 0.4], [-85.0 + 0.01, 1.0], [75.0 - 0.01, 1.0],
                                                     [75.0, 0.4], [90.0, 0.4]]
    # by the bottom: alpha_j = -80, a = 15 -> [-90, -65] and [100 - 180... = 85, 90]
    assert step_window_modifier(-80.0, 15.0, 0.4) == [[-90.0, 0.4], [-65.0, 0.4], [-65.0 + 0.01, 1.0], [85.0 - 0.01, 1.0],
                                                      [85.0, 0.4], [90.0, 0.4]]
    # a half width of 90° or more covers the whole range
    assert step_window_modifier(10.0, 90.0, 0.7) == [[-90.0, 0.7], [90.0, 0.7]]


def _joint_material(dip=25.0, direction="right", a=5.0, b=5.0, c_r=20.0, phi_r=30.0, f=0.4, **strength):
    joint = {"dip": dip, "dip_direction": direction, "a": a, "b": b,
             "strength": {"model": "mohr_coulomb", "cohesion": c_r * f, "friction_angle": phi_r * f, **strength}}
    return _mat(model="mohr_coulomb", cohesion=c_r, friction_angle=phi_r, joints=[joint])


@pytest.mark.parametrize("direction, mirror, alpha_j", [
    ("right", False, 25.0),     # ltr, the joint dips to the right: adverse, alpha_j > 0
    ("left", False, -25.0),     # ltr, the joint dips into the slope: alpha_j < 0
    ("left", True, 25.0),       # the mirror (rtl) of the first one
    ("right", True, -25.0),     # the mirror of the second one
])
def test_a_step_joint_becomes_a_modulator_in_the_sliding_frame(direction, mirror, alpha_j):
    cs = pytest.importorskip("cslope")
    conv = ogs_to_cslope(v08_model(_joint_material(direction=direction), mirror=mirror), _check("fixed", "bishop"))
    mat = conv.document["definition"]["materials"][0]["model"]
    assert mat["kind"] == "anisotropic-function" and (mat["cohesion"], mat["frictionAngle"]) == (20.0, 30.0)
    assert mat["modifierFunction"] == step_window_modifier(alpha_j, 5.0, 0.4)
    assert any("junta con escalón" in n for n in conv.notes)
    assert [i for i in cs.validate(conv.document) if i.get("severity") == "error"] == []


def test_a_step_joint_and_its_mirror_give_the_same_fs_and_a_joint_over_the_whole_range_is_the_joint_material():
    adverse = _fos08(v08_model(_joint_material(dip=20.0, direction="right", a=12.0, b=12.0)))
    mirrored = _fos08(v08_model(_joint_material(dip=20.0, direction="left", a=12.0, b=12.0), mirror=True))
    assert mirrored == pytest.approx(adverse, rel=1e-9)
    assert adverse < _fos08(v08_model(dict(MC30, cohesion=20.0)))              # weaker than the rock alone
    # a = b = 90: the joint governs every base, so it is MC(c_j, phi_j) (G2: a = b = 90 = the joint in all the bases)
    everywhere = v08_model(_joint_material(a=90.0, b=90.0, f=0.6))
    joint_only = v08_model(dict(MC30, cohesion=12.0, friction_angle=18.0))
    assert _fos08(everywhere) == pytest.approx(_fos08(joint_only), rel=1e-9)


@pytest.mark.parametrize("mutate, why", [
    (lambda m: m["joints"][0].update(a=2.0, b=8.0), "ventana con rampa"),
    (lambda m: m["joints"][0]["strength"].update(cohesion=15.0), "c_j/c_r = φ_j/φ_r"),
    (lambda m: m["joints"].append(dict(m["joints"][0])), "2 familias"),
    (lambda m: m["joints"][0].update(strength={"model": "barton_bandis", "phi_r": 25.0, "jrc": 6.0, "jcs": 4000.0}),
     "la ley de la junta (barton_bandis)"),
    (lambda m: m["joints"][0].update(a=0.0, b=0.0), "a = b = 0"),
    (lambda m: m["joints"][0].update(dip_direction="up"), "dip_direction"),
    (lambda m: m.update(friction_angle=0.0), "φ de roca igual a 0"),
])
def test_a_joint_without_conversion_is_refused_with_a_message(mutate, why):
    material = _joint_material()
    mutate(material)
    with pytest.raises(UnsupportedModel, match=re.escape(why)):
        ogs_to_cslope(v08_model(material), _check("fixed", "bishop"))


def test_joints_on_a_hoek_brown_rock_have_no_conversion():
    hb = _mat(model="hoek_brown", ucs=30000.0, gsi=50.0, mi=10.0, disturbance=0.0,
              joints=[{"dip": 30, "dip_direction": "right", "a": 5, "b": 5,
                       "strength": {"model": "mohr_coulomb", "cohesion": 1, "friction_angle": 6}}])
    with pytest.raises(UnsupportedModel, match="joints sobre hoek_brown no tiene conversión"):
        ogs_to_cslope(v08_model(hb), _check("fixed", "bishop"))
    shear = _mat(model="shear_normal", strength_curve=[[0, 0], [10, 5]], joints=[{}])
    with pytest.raises(UnsupportedModel, match="no admite el campo 'joints'"):
        ogs_to_cslope(v08_model(shear), _check("fixed", "bishop"))


def test_the_ratio_condition_allows_a_zero_cohesion_rock():
    material = _joint_material(c_r=0.0, f=0.5)
    material["joints"][0]["strength"]["cohesion"] = 0.0
    mat = ogs_to_cslope(v08_model(material), _check("fixed", "bishop")).document["definition"]["materials"][0]["model"]
    assert mat["kind"] == "anisotropic-function" and mat["cohesion"] == 0.0 and mat["frictionAngle"] == 30.0


def test_the_residual_state_has_no_conversion_but_peak_and_a_stored_residual_do():
    residual = {"cohesion": 1.0, "friction_angle": 20.0}
    model = v08_model(dict(MC30, residual=residual))
    assert ogs_to_cslope(model, _check("fixed", "bishop")).document["definition"]["materials"][0]["model"] == {
        "kind": "mohr-coulomb", "unitWeight": 19.0, "cohesion": 5.0, "frictionAngle": 30.0}
    model["analysis"]["strength_state"] = "peak"
    assert ogs_to_cslope(model, _check("fixed", "bishop")).document["options"]
    model["analysis"]["strength_state"] = "residual"
    with pytest.raises(UnsupportedModel, match='strength_state "residual" no tiene conversión'):
        ogs_to_cslope(model, _check("fixed", "bishop"))
    model["version"] = "0.7"
    model["analysis"]["strength_state"] = "peak"
    model["materials"][0].pop("residual")
    with pytest.raises(UnsupportedModel, match=r'analysis\.strength_state requiere version "0\.8"'):
        ogs_to_cslope(model, _check("fixed", "bishop"))


def test_the_two_interaction_rejections_name_the_four_nonlinear_materials_e18b():
    nonlinear = [_mat(model="barton_bandis", phi_r=30.0, jrc=8.0, jcs=1000.0),
                 _mat(model="shear_normal", strength_curve=[[0, 0], [10, 5]])]
    for material in nonlinear:
        model = v08_model(material, tension_crack={"depth": "auto", "water_fill": 0.0})
        with pytest.raises(UnsupportedModel, match=r'"auto" no se admite con materiales hoek_brown, shansep, barton_bandis '
                                                   r'o shear_normal; use una profundidad fija'):
            ogs_to_cslope(model, _check("fixed", "bishop"))
        model = v08_model(material)
        model["reinforcements"] = [dict(IM_PILE, x1=30, x2=30, y1=15, y2=5)]
        with pytest.raises(UnsupportedModel, match=r"lateral_pressure \(Ito-Matsui\) no se admite con materiales "
                                                   r"hoek_brown, shansep, barton_bandis o shear_normal"):
            ogs_to_cslope(model, _check("fixed", "bishop"))
    # the joints do not count: they look at the `model` of the material (E18b)
    rock = v08_model(_joint_material(), tension_crack={"depth": "auto", "water_fill": 0.0})
    assert "tensionCrackAuto" in ogs_to_cslope(rock, _check("fixed", "bishop")).document["options"]


# ============================================================ v0.10 -> cSlope (AG-V1a, F10.11 «Tres patas», punto 2)
# Per-material lines, Hu `auto`, B̄. cSlope has no constant Hu and no grids: those are refused with a message.

import copy  # noqa: E402
import shutil  # noqa: E402
import subprocess  # noqa: E402

from to_cslope import DRY_LINE_ID  # noqa: E402

AG_ROWS = os.path.normpath(os.path.join(HERE, "..", "..", "docs", "ag", "contrato", "filas"))
CSLOPE_V10_PIN = "cslope==0.1.0"
# the rows of acceptance that the converter must reproduce with cSlope 0.1.0 (the figures came from the same program)
V10_ORACLE_ROWS = ("pz_V066d", "hu_V082a", "hu_V082b", "hu_V082c", "bbar_V104b", "bbar_V104c", "bbar_V104d")
V10_ORACLE_REL_TOL = 1e-9
# more rows with a cSlope oracle at a fixed circle: they use own lines (A3, γsat column rule), the Hu of V051 and the
# diagnostic rows of B̄. The search rows run cSlope's own search and are not part of this list.
V10_ORACLE_EXTRA_ROWS = ("pz_mina_2u_fijo", "pz_mina_seca_fijo", "pz_regla_columna_gsat", "pz_agua_libre_A3", "hu_V051",
                         "hu_fuera_de_rango", "bbar_regla_zona_u_inicial", "bbar_ru_y_bbar_mismo_material")
LINE_A = [[0.0, 6.0], [40.0, 12.0]]


def v10_model(materials=None, water="default", loads=None, **analysis) -> dict:
    """Two stacked rectangles (fill above clay) with the version 0.10, a default line and a fixed circle."""
    model = stacked_model()
    model["version"] = "0.10"
    model["materials"] = materials if materials is not None else [_material("fill", 18.0), _material("clay", 17.0)]
    if water == "default":
        water = {"unit_weight": 9.807, "piezometric_line": [[0, 5.0], [40, 5.0]]}
    if water is not None:
        model["water"] = water
    if loads is not None:
        model["loads"] = loads
    model["analysis"].update(analysis)
    return model


def _with_lines(**clay) -> dict:
    """The default line, a line `colgado` and the clay on it (+ extra fields of the clay)."""
    water = {"unit_weight": 9.807, "piezometric_line": [[0, 5.0], [40, 5.0]],
             "piezometrics": [{"id": "colgado", "line": LINE_A}]}
    return v10_model([_material("fill", 18.0), _material("clay", 17.0, piezometric="colgado", **clay)], water=water)


def _conv(model: dict, kind: str = "fixed", method: str = "bishop"):
    return ogs_to_cslope(model, _check(kind, method))


def _definition_of_materials(conv) -> dict:
    return {m["name"]: m for m in conv.document["definition"]["materials"]}


# ---- lines per material
def test_v10_lines_per_material_become_water_tables_and_water_table_id():
    conv = _conv(_with_lines())
    d = conv.document["definition"]
    assert d["waterTable"]["value"] == [[0.0, 5.0], [40.0, 5.0]]               # the default line stays the main one
    assert [(t["id"], t["coordinates"]) for t in d["waterTables"]] == [("colgado", [[0.0, 6.0], [40.0, 12.0]])]
    mats = _definition_of_materials(conv)
    assert mats["clay"]["waterTableId"] == "colgado"
    assert "waterTableId" not in mats["fill"]                                    # no field: the default line
    assert "porePressureHead" not in conv.document["options"]


def test_v10_lines_without_a_default_line_and_unused_lines():
    water = {"unit_weight": 9.807, "piezometrics": [{"id": "a", "line": LINE_A}, {"id": "b", "line": [[0, 1.0], [40, 2.0]]}]}
    model = v10_model([_material("fill", 18.0), _material("clay", 17.0, piezometric="b")], water=water)
    conv = _conv(model)
    d = conv.document["definition"]
    assert "waterTable" not in d
    assert [t["id"] for t in d["waterTables"]] == ["a", "b"]                     # list order; an unused line is still written
    assert _definition_of_materials(conv)["clay"]["waterTableId"] == "b"


def test_v10_line_writes_the_points_as_they_come_and_no_free_water_of_its_own_choice():
    water = {"unit_weight": 9.807, "piezometrics": [{"id": "a", "line": LINE_A}]}
    conv = _conv(v10_model([_material("fill", 18.0, piezometric="a"), _material("clay", 17.0)], water=water))
    entry = conv.document["definition"]["waterTables"][0]
    assert entry["coordinates"] == LINE_A
    assert entry["followBoundary"] is False


@pytest.mark.parametrize(
    "line",
    [
        [[0, 5], [200, 5], [200, 7]],        # x repetida (caso `linea_x_no_estrictamente_creciente` de la revisión W, W-05)
        [[40.0, 12.0], [0.0, 6.0]],          # decreciente: el motor no ordena la línea, la rechaza
        [[0, 5], [10, 6], [5, 7]],           # una x que retrocede en medio
        [[0, 5], [0, 5]],
    ],
)
def test_v10_line_with_x_not_strictly_increasing_is_refused_with_the_text_of_the_engine(line):
    """PUL-1 · W-05: F10.2.2, la regla del motor (``pore.rs``): x estrictamente creciente, sin ordenar la línea."""
    water = {"unit_weight": 9.807, "piezometrics": [{"id": "colgado", "line": line}]}
    model = v10_model([_material("fill", 18.0, piezometric="colgado"), _material("clay", 17.0)], water=water)
    with pytest.raises(UnsupportedModel) as info:
        _conv(model)
    assert str(info.value) == "la piezométrica 'colgado' debe tener x estrictamente creciente"


def test_v10_dry_is_the_water_line_far_below_and_is_shared_with_ru():
    dry = [_material("fill", 18.0, piezometric="dry"), _material("clay", 17.0)]
    conv = _conv(v10_model(dry))
    d = conv.document["definition"]
    tables = d["waterTables"]
    assert [t["id"] for t in tables] == [DRY_LINE_ID] and tables[0]["freeWater"] is False
    assert tables[0]["coordinates"][0][1] < -900.0                               # far below: no pressure
    assert _definition_of_materials(conv)["fill"]["waterTableId"] == DRY_LINE_ID
    # a `dry` and a `ru` together share the one dry line; own lines go first
    both = _with_lines()
    both["materials"] = [_material("fill", 18.0, piezometric="dry"), _material("clay", 17.0, piezometric="colgado"),
                         _material("silt", 17.0, ru=0.2)]
    both["regions"].append({"material": "silt", "polygon": [[0, -5], [0, 0], [40, 0], [40, -5]]})
    tables = _conv(both).document["definition"]["waterTables"]
    assert [t["id"] for t in tables] == ["colgado", DRY_LINE_ID]


def test_v10_dry_without_default_line_and_with_saturated_weight_converts():
    model = v10_model([_material("fill", 18.0, unit_weight_sat=19.0, piezometric="dry"), _material("clay", 17.0)], water=None)
    conv = _conv(model)
    assert _definition_of_materials(conv)["fill"]["waterTableId"] == DRY_LINE_ID
    assert _definition_of_materials(conv)["fill"]["model"]["unitWeightSat"] == 19.0


@pytest.mark.parametrize("mutate, match", [
    (lambda m: m["materials"][1].update(piezometric="no_existe"), r"piezometric 'no_existe'.*no está en water\.piezometrics"),
    (lambda m: m["water"]["piezometrics"].__setitem__(0, {"id": "dry", "line": LINE_A}), r"'dry' es una palabra reservada"),
    (lambda m: m["water"]["piezometrics"].append({"id": "colgado", "line": LINE_A}), r"id de piezométrica repetido: 'colgado'"),
    (lambda m: m["water"]["piezometrics"].__setitem__(0, {"id": "", "line": LINE_A}), r"water\.piezometrics\[0\]\.id"),
    (lambda m: m["water"]["piezometrics"].__setitem__(0, {"id": "colgado", "line": [[0, 1.0]]}), r"al menos 2 puntos"),
    (lambda m: m["water"]["piezometrics"].__setitem__(0, {"id": DRY_LINE_ID, "line": LINE_A}), r"reservado por el arnés"),
    (lambda m: m["materials"][1].update(ru=0.2), r"clay.*una sola fuente de presión.*ru"),
    (lambda m: m["materials"][1].update(piezometric=5), r"clay\.piezometric"),
])
def test_v10_line_rejections(mutate, match):
    model = _with_lines()
    mutate(model)
    with pytest.raises(UnsupportedModel, match=match):
        _conv(model)


def test_v10_own_lines_with_other_water_weight_are_refused():
    model = _with_lines()
    model["water"]["unit_weight"] = 10.0
    with pytest.raises(UnsupportedModel, match=r"water\.unit_weight=10\.0"):
        _conv(model)
    model["water"]["unit_weight"] = 9.81                                           # the default of ogs: accepted with a note
    assert any("9.81" in n for n in _conv(model).notes)


def test_v10_note_when_the_default_line_pond_and_a_material_line_may_conflict():
    model = _with_lines()
    model["water"]["piezometric_line"] = [[0, 5.0], [40, 20.0]]                  # above the ground (15) on the right
    assert any("agua libre" in n and "pz_agua_libre_A3" in n for n in _conv(model).notes)
    assert not any("pz_agua_libre_A3" in n for n in _conv(_with_lines()).notes)


# ---- Hu
def _auto(model: dict, *ids) -> dict:
    for m in model["materials"]:
        if m["id"] in ids:
            m["hu"] = "auto"
    return model


def test_v10_hu_auto_in_every_material_with_a_line_is_phreatic_correction():
    conv = _conv(_auto(v10_model(), "fill", "clay"))
    assert conv.document["options"]["porePressureHead"] == "phreatic-correction"
    # also with own lines
    conv = _conv(_auto(_with_lines(), "fill", "clay"))
    assert conv.document["options"]["porePressureHead"] == "phreatic-correction"
    assert any("phreatic-correction" in n for n in conv.notes)


def test_v10_hu_auto_ignores_the_materials_without_a_line_or_without_pressure_effect():
    # ru (no line), dry (no pressure) and undrained (phi = 0) do not count in «all the materials with a line»
    model = v10_model([_material("fill", 18.0, hu="auto"), _material("clay", 17.0, ru=0.2),
                       _material("silt", 17.0, piezometric="dry"),
                       {"id": "su", "name": "su", "model": "undrained", "unit_weight": 18.0, "undrained_strength": 30.0,
                        "unit_weight_sat": None, "ru": None}])
    model["regions"].append({"material": "silt", "polygon": [[0, -5], [0, 0], [40, 0], [40, -5]]})
    model["regions"].append({"material": "su", "polygon": [[0, -10], [0, -5], [40, -5], [40, -10]]})
    assert _conv(model).document["options"]["porePressureHead"] == "phreatic-correction"


def test_v10_hu_one_is_neutral_and_identical_to_the_model_without_the_field():
    base = _conv(v10_model()).document
    for hu in (1, 1.0):
        model = v10_model([_material("fill", 18.0, hu=hu), _material("clay", 17.0, hu=hu)])
        assert _conv(model).document == base


@pytest.mark.parametrize("materials, match", [
    ([_material("fill", 18.0, hu="auto"), _material("clay", 17.0, hu=1.0)], r"mezcla de Hu.*auto.*clay"),
    ([_material("fill", 18.0, hu="auto"), _material("clay", 17.0)], r"mezcla de Hu.*auto.*clay"),
    ([_material("fill", 18.0, hu=0.5), _material("clay", 17.0)], r"fill\.hu = 0\.5.*cSlope 0\.1\.0 no tiene Hu constante"),
    ([_material("fill", 18.0, hu=0.0), _material("clay", 17.0)], r"fill\.hu = 0\.0.*no tiene Hu constante"),
    ([_material("fill", 18.0, hu=1.5), _material("clay", 17.0)], r"fill\.hu.*\[0, 1\]"),
    ([_material("fill", 18.0, hu=-0.1), _material("clay", 17.0)], r"fill\.hu.*\[0, 1\]"),
    ([_material("fill", 18.0, hu="otro"), _material("clay", 17.0)], r"fill\.hu.*\"auto\""),
    ([_material("fill", 18.0, hu=True), _material("clay", 17.0)], r"fill\.hu.*\"auto\""),
    ([_material("fill", 18.0, hu="auto", ru=0.2), _material("clay", 17.0)], r"fill\.hu.*ru"),
    ([_material("fill", 18.0, hu="auto", piezometric="dry"), _material("clay", 17.0)], r"fill\.hu.*dry"),
])
def test_v10_hu_rejections(materials, match):
    with pytest.raises(UnsupportedModel, match=match):
        _conv(v10_model(materials))


def test_v10_hu_without_any_line_is_refused():
    with pytest.raises(UnsupportedModel, match=r"fill\.hu.*sin línea"):
        _conv(v10_model([_material("fill", 18.0, hu="auto"), _material("clay", 17.0)], water=None))


# ---- B̄
def _bbar_model(**load) -> dict:
    mats = [_material("fill", 18.0, bbar_fill=True), _material("clay", 17.0, bbar=0.6)]
    loads = [dict({"type": "udl", "id": "q", "x1": 10.0, "x2": 20.0, "q": 15.0}, **load)]
    return v10_model(mats, loads=loads)


def test_v10_bbar_bbar_fill_and_excess_pore_pressure_map_to_bBar_bBarLoad_and_excessPorePressure():
    conv = _conv(_bbar_model(excess_pore_pressure=True))
    mats = _definition_of_materials(conv)
    assert mats["clay"]["model"]["bBar"] == 0.6 and "bBarLoad" not in mats["clay"]["model"]
    assert mats["fill"]["model"]["bBarLoad"] is True and "bBar" not in mats["fill"]["model"]
    udl = conv.document["definition"]["udls"][0]
    assert udl["excessPorePressure"] == [{"material": "clay", "ratio": 0.6}]    # the ratio is the B̄ of the base material


def test_v10_excess_ratio_is_the_bbar_of_each_material_with_bbar():
    model = _bbar_model(excess_pore_pressure=True)
    model["materials"][0]["bbar"] = 0.25
    udl = _conv(model).document["definition"]["udls"][0]
    assert udl["excessPorePressure"] == [{"material": "fill", "ratio": 0.25}, {"material": "clay", "ratio": 0.6}]


def test_v10_neutral_bbar_fields_are_identical_to_their_absence():
    base = _conv(v10_model(loads=[{"type": "udl", "id": "q", "x1": 10.0, "x2": 20.0, "q": 15.0}])).document
    neutral = v10_model([_material("fill", 18.0, bbar=0.0), _material("clay", 17.0, bbar=0.0, bbar_fill=False)],
                        loads=[{"type": "udl", "id": "q", "x1": 10.0, "x2": 20.0, "q": 15.0, "excess_pore_pressure": False}])
    assert _conv(neutral).document == base
    # `excess_pore_pressure: true` without any B̄ > 0 adds nothing either; the flag alone is accepted by cSlope
    flag = v10_model([_material("fill", 18.0, bbar_fill=True), _material("clay", 17.0)],
                     loads=[{"type": "udl", "id": "q", "x1": 10.0, "x2": 20.0, "q": 15.0, "excess_pore_pressure": True}])
    assert "excessPorePressure" not in _conv(flag).document["definition"]["udls"][0]


@pytest.mark.parametrize("mutate, match", [
    (lambda m: m["materials"][1].update(bbar=1.5), r"clay\.bbar.*\[0, 1\]"),
    (lambda m: m["materials"][1].update(bbar=-0.1), r"clay\.bbar.*\[0, 1\]"),
    (lambda m: m["materials"][1].update(bbar="x"), r"clay\.bbar"),
    (lambda m: m["materials"][1].update(bbar_fill="yes"), r"clay\.bbar_fill.*booleano"),
    (lambda m: m["loads"][0].update(excess_pore_pressure="yes"), r"loads\[0\]\.excess_pore_pressure.*booleano"),
    (lambda m: m["loads"][0].update(excess_pore_pressure=[{"material": "clay", "ratio": 0.5}]), r"excess_pore_pressure.*booleano"),
    (lambda m: m["loads"].append({"type": "line", "id": "p", "x": 5.0, "p": 10.0, "excess_pore_pressure": True}),
     r"carga 1 \(line\) con campos desconocidos: excess_pore_pressure"),
    (lambda m: m["materials"][1].update(model="undrained", undrained_strength=30.0),
     r"clay\.bbar.*undrained"),
])
def test_v10_bbar_rejections(mutate, match):
    model = _bbar_model(excess_pore_pressure=True)
    mutate(model)
    with pytest.raises(UnsupportedModel, match=match):
        _conv(model)


def test_v10_bbar_with_ru_in_the_same_material_converts_with_a_note_of_the_difference():
    model = _bbar_model(excess_pore_pressure=True)
    model["materials"][0].update(ru=0.4)
    conv = _conv(model)
    assert any("bbar_ru_y_bbar_mismo_material" in n for n in conv.notes)


# ---- what has no conversion
@pytest.mark.parametrize("mutate, field, why", [
    (lambda m: m["water"].update(pore_grids=[{"id": "g", "quantity": "pore_pressure", "points": [], "interpolation": "tin"}]),
     "water.pore_grids", "cSlope 0.1.0 no tiene grillas de presión de poros"),
    (lambda m: m["materials"][1].update(pore_grid="g"), "materials[1].pore_grid", "cSlope 0.1.0 no tiene grillas de presión de poros"),
    (lambda m: m["analysis"].update(rapid_drawdown={"method": "duncan_3_stage"}), "analysis.rapid_drawdown",
     "no sirve de oráculo de desembalse"),
    (lambda m: m["materials"][1].update(drawdown={"c_r": 1.0, "phi_r": 10.0}), "materials[1].drawdown",
     "no sirve de oráculo de desembalse"),
    (lambda m: m["analysis"].update(probabilistic={"variables": [{"target": {"piezometric": "colgado"}}]}),
     "analysis.probabilistic.variables[0].target.piezometric", "cSlope 0.1.0 no tiene análisis probabilístico"),
])
def test_v10_fields_without_conversion_say_why_even_after_converted_ones(mutate, field, why):
    model = _with_lines(bbar=0.5)                    # converted fields first: the unsupported one must still be found
    model["materials"][0]["hu"] = None
    mutate(model)
    with pytest.raises(UnsupportedModel) as err:
        _conv(model)
    text = str(err.value)
    assert field in text and "no tiene conversión a cSlope 0.1.0" in text and why in text


def test_v10_fields_need_version_0_10_before_anything_else():
    model = _with_lines()
    model["version"] = "0.9"
    with pytest.raises(UnsupportedModel, match=r'water\.piezometrics requiere version "0\.10"'):
        _conv(model)


def test_v10_converted_documents_are_valid_for_cslope():
    cs = pytest.importorskip("cslope")
    models = [_with_lines(), _auto(_with_lines(), "fill", "clay"), _bbar_model(excess_pore_pressure=True),
              v10_model([_material("fill", 18.0, piezometric="dry"), _material("clay", 17.0)])]
    for model in models:
        issues = cs.validate(_conv(model).document)
        assert [i for i in issues if i.get("severity") == "error"] == []


# ---- the reproduction with cSlope 0.1.0 (F10.11 leg 2): the rows of acceptance, the FS of the row at <= 1e-9
def _cslope_runner_script() -> str:
    return (
        "import json, sys\n"
        f"sys.path.insert(0, {HERE!r})\n"
        "import cslope as cs\n"
        "from run import run_cslope\n"
        "docs = json.load(sys.stdin)\n"
        "print(json.dumps({k: run_cslope(cs, d) for k, d in docs.items()}))\n"
    )


def run_cslope_documents(docs: dict) -> dict:
    """{name: run_cslope(...)} with `run.py`'s `run_cslope`: in this interpreter if cSlope is installed; else with
    `uv run --python 3.13 --no-project --with cslope==0.1.0 --with shapely` (as `run.py` documents). Skips if neither."""
    try:
        import cslope as cs  # noqa: PLC0415
    except ImportError:
        cs = None
    if cs is not None:
        from run import run_cslope  # noqa: PLC0415
        return {k: run_cslope(cs, d) for k, d in docs.items()}
    uv = shutil.which("uv")
    if uv is None:
        pytest.skip("cslope no está instalado y no hay uv: instala cslope==0.1.0 o usa uv")
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONHOME")}
    proc = subprocess.run([uv, "run", "--python", "3.13", "--no-project", "--with", CSLOPE_V10_PIN, "--with", "shapely",
                           "python", "-c", _cslope_runner_script()],
                          input=json.dumps(docs), capture_output=True, text=True, timeout=600, env=env)
    if proc.returncode != 0:
        pytest.skip(f"uv no pudo correr cslope==0.1.0: {proc.stderr.strip().splitlines()[-1:]}")
    return json.loads(proc.stdout)


def _ag_row(name: str) -> dict:
    with open(os.path.join(AG_ROWS, f"{name}.json"), encoding="utf-8") as f:
        return json.load(f)


@pytest.fixture(scope="module")
def v10_oracle_results() -> dict:
    docs = {}
    for name in V10_ORACLE_ROWS + V10_ORACLE_EXTRA_ROWS:
        row = _ag_row(name)
        slices = row["model"]["analysis"]["slices"]
        check = {"method": "bishop", "kind": "fixed", "published": 1.0, "tolerance": 0.1, "options": {"slices": slices}}
        docs[name] = ogs_to_cslope(row["model"], check).document
    return {"docs": docs, "results": run_cslope_documents(docs)}


@pytest.mark.parametrize("name", V10_ORACLE_ROWS + V10_ORACLE_EXTRA_ROWS)
def test_v10_rows_reproduce_the_recorded_cslope_fos(name, v10_oracle_results):
    row = _ag_row(name)
    got = v10_oracle_results["results"][name]
    assert got["error"] is None, got
    want = row["oracle"]["fos"]
    rel = abs(got["fos"] - want) / want
    assert rel <= V10_ORACLE_REL_TOL, f"{name}: cSlope {got['fos']!r} frente a oracle.fos {want!r} (rel {rel:.3e})"
    # the document asks cSlope for the head the row recorded
    head = v10_oracle_results["docs"][name]["options"].get("porePressureHead", "vertical")
    assert head == row["oracle"]["settings"]["porePressureHead"]
