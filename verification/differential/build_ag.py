#!/usr/bin/env python3
"""Mining differential battery of AG (F10.11, «Tres patas», leg 3), phase A: four synthetic v0.10 models.

Each model runs as a search and as a fixed circle (the critical circle of the cSlope search, see `CIRCLES`), with Bishop and
Spencer, against cSlope 0.1.0. Phase A fixes the inputs and the cSlope figures (`cases_ag/oracle.json`, written by
`ag_oracle.py`); the engine side is pending until AG-W1a (lines per material, Hu, γsat) and AG-W1b (B̄) land: `test_ag.py`
carries the engine checks marked pending, and phase B only has to remove the mark.

Nothing here is a published value and nothing comes from a `.sli`: the geometries are synthetic and documented below. SI units
(m, kN/m³, kPa), γw = 9.807 (cSlope 0.1.0 ignores `waterUnitWeight`), 50 slices.

Usage (from the worktree root), twice gives the same bytes:

    $VENV/bin/python verification/differential/build_ag.py

Writes only `verification/differential/cases_ag/<id>.ogs.json`.

The four models
---------------

``AG-PZ-2U`` — pit wall with two units and a perched water table (own line).
    The pit floor is at y = 0 (x ≤ 40) and the wall rises at 45° to the crest at y = 60 (x = 100), then level ground to
    x = 260; the bottom of the model is y = −60. Unit A (competent rock, γ 25.5 / γsat 26.2, c 100 kPa, φ 44°) lies over the
    horizontal contact at y = 25, unit B (altered rock, γ 22 / γsat 23, c 35 kPa, φ 30°) below it. A carries its own line
    ``colgado`` (a perched level inside the competent rock that rises from the wall into the crest, 20 to 56 m); B takes the
    default line, the depressurised water table of the pit (always under the floor, so there is no pond). The critical
    surface crosses the contact: it exercises the line of the material of the base and the rule of the column with γsat under
    two lines (F10.2). Measured with cSlope: the FS is 5.6 % lower than with the default line alone.

``AG-PZ-SECA`` — wall with a dry unit and a pit lake.
    The same pit with a 55 m wall and the contact at y = 22. Unit D (oxidised, drained rock, γ 25 / γsat 25.8, c 120 kPa,
    φ 36°) is ``piezometric: "dry"`` (u = 0 and γ instead of γsat) over unit C (γ 23 / γsat 24, c 60 kPa, φ 28°) that takes the
    default line: the lake at y = 12 over the floor (ponded water over the floor and the toe, A3), rising as a water table
    inside the wall to y = 37 at x = 85 and 50 at x = 150. Measured: the FS is 7.6 % higher than if D used the default line.

``AG-BB-BOT`` — waste dump with B̄ on a saturated foundation.
    A dump of waste rock 30 m high on a 12 m layer of soft clay over firm rock: ground at y = 0, dump crest at y = 30 from
    x = 0 to 90 and slope 2H:1V to the toe at x = 150. The default line is the ground (y = 0): the clay is saturated, the dump
    is above the line. The dump (``bbar_fill``, γ 19, c 6 kPa, φ 38°) loads the clay (``bbar`` 0.7, γ 17 / γsat 18, c 15 kPa,
    φ 20°) as it is placed; a haul-road load of 40 kPa between x = 50 and 80 on the crest has ``excess_pore_pressure: true``.
    The rock (γ 25 / γsat 25.5, c 100 kPa, φ 35°) has no B̄. Measured: the FS is 36 % lower than without B̄.

``AG-HU-FREATICA`` — Hu ``auto`` with a steep phreatic line.
    A cut of 40 m at 2H:1V (toe at x = 60, crest at x = 140) in two layers (contact at y = 15, level ground to x = 200).
    Every material uses ``hu: "auto"`` and the phreatic line falls steeply near the face (47° between its vertices at
    x = 125 and 140), where cos²α is far from 1. Measured: the FS is 6.9 % higher than with Hu = 1 (X56 measured +0.8 to
    +0.9 % in V082 with a gentle line).

The searches limit the entry and the exit (as the models of the earlier batteries do): a circular search over the whole width
of a cohesive rock finds circles that enter the crest at 75° to 90°, where cSlope flags the FS as unreliable
(``steep-entry-tension``). Entries 30 m (2U) and 35 m (SECA) or more behind the crest of the pit walls and exits on the face give circles with no
such warning in the four models. The circles of the fixed checks are the ones of the cSlope search with Bishop, rounded to
6 decimals (see `CIRCLES`); the engine rejects a circle that leaves the model by more than 1e-6 (E15f) and none does.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
CASES_DIR = HERE / "cases_ag"

GAMMA_W = 9.807
SLICES = 50
METHODS = ["bishop", "spencer"]

# Critical circle (xc, yc, r) of the cSlope search with Bishop, per model: the fixed check of every method. Printed by
# `ag_oracle.py --circles` and rounded to 6 decimals. AG-BB-BOT: the circle of the search (116.115425, 77.970928, 89.970928) is
# tangent to the contact between the clay and the rock (y = -12), where the slice bases alternate between two materials by
# rounding; the radius is reduced by 1 m so that the whole arc stays inside the clay (a representative, not a critical, circle).
CIRCLES: dict[str, tuple[float, float, float]] = {
    "AG-PZ-2U": (49.387652, 96.465625, 88.476508),
    "AG-PZ-SECA": (60.621926, 81.010683, 74.093676),
    "AG-BB-BOT": (116.115425, 77.970928, 88.970928),
    "AG-HU-FREATICA": (78.768883, 85.610164, 89.204814),
}


def _material(mid: str, name: str, gamma: float, c: float, phi: float, gamma_sat: float | None = None, **extra) -> dict:
    m = {"id": mid, "name": name, "model": "mohr_coulomb", "unit_weight": gamma, "unit_weight_sat": gamma_sat,
         "cohesion": c, "friction_angle": phi, "ru": None}
    m.update(extra)
    return m


def _search(entry: list[float], exit_: list[float]) -> dict:
    return {"type": "circular_entry_exit", "n_entry": 20, "n_exit": 20, "n_radius": 20, "max_radius_factor": 5.0,
            "min_width": None, "refine": True, "entry": entry, "exit": exit_}


def _analysis(entry: list[float], exit_: list[float]) -> dict:
    return {"methods": list(METHODS), "slices": SLICES, "tolerance": 1e-05, "max_iterations": 500, "min_m_alpha": 0.2,
            "search": _search(entry, exit_)}


def _x_at(y: float, toe_x: float, slope: float) -> float:
    """x of the face of a wall that rises with `slope` (dy/dx) from (toe_x, 0), at height y."""
    return toe_x + y / slope


def pit_wall_2u(angle: float = 45.0, crest_y: float = 60.0, contact: float = 25.0) -> dict:
    slope = math.tan(math.radians(angle))
    toe = 40.0
    x_contact = round(_x_at(contact, toe, slope), 4)
    x_crest = round(_x_at(crest_y, toe, slope), 4)
    unit_a = [[x_contact, contact], [x_crest, crest_y], [260.0, crest_y], [260.0, contact]]
    unit_b = [[0.0, 0.0], [toe, 0.0], [x_contact, contact], [260.0, contact], [260.0, -60.0], [0.0, -60.0]]
    return {
        "format": "opengeoslide", "version": "0.10",
        "meta": {"id": "AG-PZ-2U", "title": "Pared de rajo, dos unidades y nivel colgado",
                 "notes": "Unidad A (roca competente) con su línea colgada sobre B (roca alterada, línea por defecto "
                          "deprimida). F10.11 punto 3; geometría sintética de build_ag.py."},
        "units": "SI",
        "materials": [
            _material("unidad_A", "Unidad A, roca competente", 25.5, 100.0, 44.0, 26.2, piezometric="colgado"),
            _material("unidad_B", "Unidad B, roca alterada", 22.0, 35.0, 30.0, 23.0),
        ],
        "regions": [{"material": "unidad_A", "polygon": unit_a}, {"material": "unidad_B", "polygon": unit_b}],
        "water": {
            "unit_weight": GAMMA_W,
            "piezometric_line": [[0.0, -12.0], [60.0, -8.0], [140.0, 6.0], [260.0, 22.0]],
            "piezometrics": [{"id": "colgado", "line": [[0.0, 0.0], [65.0, 20.0], [100.0, 40.0], [170.0, 52.0],
                                                         [260.0, 56.0]]}],
        },
        "slope": {"direction": "right_to_left"},
        "analysis": _analysis([x_crest + 30.0, x_crest + 60.0], [48.0, 80.0]),
    }


def pit_wall_dry_lake(angle: float = 45.0, crest_y: float = 55.0, contact: float = 22.0) -> dict:
    slope = math.tan(math.radians(angle))
    toe = 40.0
    x_contact = round(_x_at(contact, toe, slope), 4)
    x_crest = round(_x_at(crest_y, toe, slope), 4)
    unit_d = [[x_contact, contact], [x_crest, crest_y], [260.0, crest_y], [260.0, contact]]
    unit_c = [[0.0, 0.0], [toe, 0.0], [x_contact, contact], [260.0, contact], [260.0, -60.0], [0.0, -60.0]]
    return {
        "format": "opengeoslide", "version": "0.10",
        "meta": {"id": "AG-PZ-SECA", "title": "Pared con una unidad seca y lago de rajo",
                 "notes": "Unidad D seca (piezometric: dry) sobre C con la línea por defecto: el lago de 12 m sobre el piso "
                          "sube como freática dentro de la pared. El agua embalsada sale de la línea por defecto (A3). "
                          "F10.11 punto 3; geometría sintética de build_ag.py."},
        "units": "SI",
        "materials": [
            _material("unidad_D", "Unidad D, roca oxidada drenada", 25.0, 120.0, 36.0, 25.8, piezometric="dry"),
            _material("unidad_C", "Unidad C, roca alterada", 23.0, 60.0, 28.0, 24.0),
        ],
        "regions": [{"material": "unidad_D", "polygon": unit_d}, {"material": "unidad_C", "polygon": unit_c}],
        "water": {"unit_weight": GAMMA_W,
                  "piezometric_line": [[0.0, 12.0], [55.0, 12.0], [85.0, 37.0], [150.0, 50.0], [260.0, 53.0]]},
        "slope": {"direction": "right_to_left"},
        "analysis": _analysis([x_crest + 35.0, x_crest + 65.0], [48.0, 80.0]),
    }


def waste_dump_bbar() -> dict:
    dump = [[0.0, 0.0], [0.0, 30.0], [90.0, 30.0], [150.0, 0.0]]
    clay = [[0.0, -12.0], [0.0, 0.0], [240.0, 0.0], [240.0, -12.0]]
    rock = [[0.0, -40.0], [0.0, -12.0], [240.0, -12.0], [240.0, -40.0]]
    return {
        "format": "opengeoslide", "version": "0.10",
        "meta": {"id": "AG-BB-BOT", "title": "Botadero con B̄ sobre una fundación saturada",
                 "notes": "Botadero de 30 m (bbar_fill) sobre 12 m de arcilla blanda saturada (bbar 0,7), con una carga de "
                          "camino de 40 kPa con exceso. Línea por defecto en el terreno. F10.11 punto 3; geometría "
                          "sintética de build_ag.py."},
        "units": "SI",
        "materials": [
            _material("botadero", "Botadero, roca de desmonte", 19.0, 6.0, 38.0, bbar_fill=True),
            _material("arcilla", "Fundación de arcilla blanda", 17.0, 15.0, 20.0, 18.0, bbar=0.7),
            _material("roca", "Roca firme", 25.0, 100.0, 35.0, 25.5),
        ],
        "regions": [{"material": "botadero", "polygon": dump}, {"material": "arcilla", "polygon": clay},
                    {"material": "roca", "polygon": rock}],
        "water": {"unit_weight": GAMMA_W, "piezometric_line": [[0.0, 0.0], [240.0, 0.0]]},
        "loads": [{"type": "udl", "id": "camino", "x1": 50.0, "x2": 80.0, "q": 40.0, "excess_pore_pressure": True}],
        "slope": {"direction": "left_to_right"},
        "analysis": _analysis([10.0, 40.0], [130.0, 180.0]),
    }


def cut_steep_phreatic() -> dict:
    slope = 0.5  # dy/dx of the face: 2H:1V
    toe_x, crest_y = 60.0, 40.0
    crest_x = toe_x + crest_y / slope
    upper = [[toe_x + 15.0 / slope, 15.0], [crest_x, crest_y], [200.0, crest_y], [200.0, 15.0]]
    lower = [[0.0, 0.0], [toe_x, 0.0], [toe_x + 15.0 / slope, 15.0], [200.0, 15.0], [200.0, -30.0], [0.0, -30.0]]
    return {
        "format": "opengeoslide", "version": "0.10",
        "meta": {"id": "AG-HU-FREATICA", "title": "Hu auto con una freática empinada",
                 "notes": "Corte de 40 m 2H:1V en dos capas con hu auto; freática que cae con hasta 47° cerca de la cara. "
                          "F10.11 punto 3; geometría sintética de build_ag.py."},
        "units": "SI",
        "materials": [
            _material("capa_alta", "Capa superior, limo arenoso", 19.0, 12.0, 30.0, 20.0, hu="auto"),
            _material("capa_baja", "Capa inferior, arcilla limosa", 20.0, 25.0, 26.0, 20.5, hu="auto"),
        ],
        "regions": [{"material": "capa_alta", "polygon": upper}, {"material": "capa_baja", "polygon": lower}],
        "water": {"unit_weight": GAMMA_W,
                  "piezometric_line": [[0.0, 2.0], [60.0, 3.0], [100.0, 8.0], [125.0, 20.0], [140.0, 36.0],
                                       [200.0, 38.0]]},
        "slope": {"direction": "right_to_left"},
        "analysis": _analysis([145.0, 200.0], [40.0, 80.0]),
    }


def models(circles: dict[str, tuple[float, float, float]] | None = None) -> list[dict]:
    """The four models; each carries `analysis.surface` when `circles` (default: `CIRCLES`) has its circle."""
    circles = CIRCLES if circles is None else circles
    rows = [pit_wall_2u(), pit_wall_dry_lake(), waste_dump_bbar(), cut_steep_phreatic()]
    for model in rows:
        circle = circles.get(model["meta"]["id"])
        if circle is not None:
            xc, yc, r = circle
            model["analysis"]["surface"] = {"type": "circle", "xc": xc, "yc": yc, "r": r}
    return rows


def plan(cases: list[dict]) -> list[tuple[dict, str, str]]:
    """The checks of the battery: every method of every model, as a search and as its fixed circle (16 with four models)."""
    out = []
    for case in cases:
        kinds = ("search", "fixed") if case["model"]["analysis"].get("surface") else ("search",)
        for method in case["model"]["analysis"]["methods"]:
            for kind in kinds:
                out.append((case, method, kind))
    return out


def render(model: dict) -> str:
    """The text of a case file: the bytes that `main` writes and that the tests compare."""
    return json.dumps(model, indent=2, ensure_ascii=False) + "\n"


def main() -> None:
    CASES_DIR.mkdir(exist_ok=True)
    rows = models()
    for model in rows:
        (CASES_DIR / (model["meta"]["id"] + ".ogs.json")).write_text(render(model), encoding="utf-8")
    print(f"{len(rows)} modelos AG")


if __name__ == "__main__":
    main()
