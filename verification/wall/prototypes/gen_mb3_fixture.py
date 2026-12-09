#!/usr/bin/env python3
"""Generador del fixture O-A2 del bloque MB3-A (contrato MB3 §5): documentos `.ogw.json` 0.3 con semilla fija y los
bloques `pressure` y `loads` que calcula el prototipo `mb3_proto.py` (con `envelope = "fhwa_layered"`, sin
`surcharge_default`).

Solo biblioteca estándar. Escribe `crates/ogs-wall/tests/data/mb3_proto_fixture.json`, que la prueba de Rust
`mb3a_proto_fixture.rs` compara campo por campo con el motor (1e-9 de la escala del campo). `test_mb3_fixture.py` lo
regenera y lo compara byte a byte.

Uso:
    python3 verification/wall/prototypes/gen_mb3_fixture.py --out crates/ogs-wall/tests/data/mb3_proto_fixture.json

Los documentos cubren, de forma sistemática y no solo al azar: 1 a 4 estratos; agua `"none"`, agotada (`z_e = H`),
parcial (`z_w ≤ z_e < H`) y con la napa en el sello o bajo él (`z_w ≥ H`); 1 a 4 filas de anclajes; y la sobrecarga con
`"ka"`, `"k0"` y un número. Los valores se redondean a 3 decimales para que los documentos sean legibles.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SEED = 20261208
N_RANDOM = 48
WATER_KINDS = ("none", "dewatered", "partial", "below")
COEFFICIENTS = ("ka", "k0", "number")
CONSTRUCTIONS = ("secant_pile", "diaphragm", "sheet_pile")

_spec = importlib.util.spec_from_file_location("mb3_proto", HERE / "mb3_proto.py")
assert _spec is not None and _spec.loader is not None
PROTO = importlib.util.module_from_spec(_spec)
sys.modules["mb3_proto"] = PROTO
_spec.loader.exec_module(PROTO)


def r3(x: float) -> float:
    return round(x, 3)


def document(case_id, h, strata, water, surcharge, rows, construction):
    """Documento 0.3 completo y válido para el motor (con los campos de B y C que A lee y valida)."""
    wall = {"type": "anchored_wall", "construction": construction, "height": h}
    if construction == "secant_pile":
        wall["profile_spacing"] = 1.2
    ground = {"strata": strata, "water": water}
    if surcharge is not None:
        ground["surcharge"] = surcharge
    return {
        "format": "opengeoslide-wall", "version": "0.3", "units": "SI",
        "meta": {"id": case_id, "title": f"MB3-A fixture {case_id} (sintético)"},
        "wall": wall, "ground": ground,
        "anchors": {
            "rows": [{"depth": z} for z in rows], "inclination": 15.0, "spacing": 2.5,
            "tendon": {"type": "strand", "strand_smts": 260.7},
            "bond": {"ultimate_transfer": 100.0, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 12.0,
                     "length_step": 0.5},
            "unbonded": {"min_length": 4.5, "margin": "auto"}, "min_cover": 4.5, "plane_phi": "min"},
    }


def systematic(index: int, rng: random.Random):
    """El `index`-ésimo documento: estratos, agua, coeficiente y filas cíclicos; los valores, al azar."""
    n_strata = 1 + index % 4
    water_kind = WATER_KINDS[(index // 4) % 4]
    coefficient = COEFFICIENTS[index % 3]
    n_rows = 1 + (index // 3) % 4
    h = r3(rng.uniform(5.0, 14.0))
    tops = [0.0]
    while len(tops) < n_strata:
        t = r3(rng.uniform(0.8, h * 1.3))  # un estrato puede empezar bajo el sello: no aporta presión
        if all(abs(t - u) > 0.4 for u in tops):
            tops.append(t)
        tops.sort()
    strata = []
    for i, top in enumerate(tops):
        g = r3(rng.uniform(15.0, 20.0))
        strata.append({"name": f"e{i + 1}", "top_depth": top, "unit_weight": g,
                       "unit_weight_sat": r3(g + rng.uniform(0.8, 3.0)), "friction_angle": r3(rng.uniform(24.0, 42.0)),
                       "cohesion": 0.0})
    if water_kind == "none":
        water = "none"
    else:
        if water_kind == "below":
            water = {"table_depth": r3(h + rng.uniform(0.0, 3.0))}
            if index % 8 == 0:
                water["excavation_depth"] = 50.0  # sin uso: la napa no actúa sobre la altura excavada
        else:
            zw = r3(rng.uniform(0.3, h * 0.85))
            water = {"table_depth": zw, "unit_weight": 9.81 if index % 2 else 10.0}
            if water_kind == "partial":
                water["excavation_depth"] = r3(rng.uniform(zw, h - 0.2))
            elif index % 2:
                water["excavation_depth"] = h
    q = r3(rng.uniform(5.0, 150.0))
    surcharge = {"pressure": q, "coefficient": {"ka": "ka", "k0": "k0", "number": r3(rng.uniform(0.2, 0.7))}[coefficient]}
    while True:
        rows = sorted(r3(rng.uniform(0.5, h - 0.8)) for _ in range(n_rows))
        if all(b - a > 0.7 for a, b in zip(rows, rows[1:])):
            break
    tags = {"strata": n_strata, "water": water_kind, "coefficient": coefficient, "rows": n_rows}
    doc = document(f"fixture-{index + 1:02d}", h, strata, water, surcharge, rows, CONSTRUCTIONS[index % 3])
    return doc, tags


def edges():
    """Casos de borde con valores a mano: la napa en el sello, ΔU = 0, un estrato que empieza en H y q = 0."""
    base = [{"name": "arena", "top_depth": 0.0, "unit_weight": 18.0, "unit_weight_sat": 20.0, "friction_angle": 32.0,
             "cohesion": 0.0}]
    two = base + [{"name": "grava", "top_depth": 4.0, "unit_weight": 19.0, "unit_weight_sat": 21.0,
                   "friction_angle": 38.0, "cohesion": 0.0}]
    at_h = base + [{"name": "bajo el sello", "top_depth": 8.0, "unit_weight": 20.0, "friction_angle": 36.0,
                    "cohesion": 0.0}]
    cases = [
        ("la napa justo en el sello", document("edge-01", 8.0, two, {"table_depth": 8.0}, {"pressure": 20.0, "coefficient": "ka"},
                                                [2.0, 5.0], "sheet_pile"), "below", "ka", 2, 2),
        ("agua a igual nivel a ambos lados (ΔU = 0)", document("edge-02", 9.15, base, {"table_depth": 3.05, "excavation_depth": 3.05, "unit_weight": 9.81},
                                                              {"pressure": 0.0}, [1.53], "sheet_pile"), "partial", "none", 1, 1),
        ("un estrato que empieza en H", document("edge-03", 8.0, at_h, "none", {"pressure": 15.0, "coefficient": "k0"},
                                                [2.0, 4.0, 6.0], "diaphragm"), "none", "k0", 2, 3),
        ("sin sobrecarga y con la napa en la superficie", document("edge-04", 6.0, two, {"table_depth": 0.0, "excavation_depth": 3.0},
                                                                  None, [1.5, 3.5], "diaphragm"), "partial", "none", 2, 2),
        ("una sola fila y napa parcial con k numérico", document("edge-05", 7.5, two, {"table_depth": 2.5, "excavation_depth": 6.0},
                                                                 {"pressure": 40.0, "coefficient": 0.45}, [3.0], "secant_pile"),
         "partial", "number", 2, 1),
    ]
    out = []
    for note, doc, water, coefficient, n_strata, n_rows in cases:
        out.append((doc, {"strata": n_strata, "water": water, "coefficient": coefficient, "rows": n_rows, "note": note}))
    return out


def blocks(doc):
    """`pressure` y `loads` del prototipo en los nombres del contrato §3 (sin `envelope` ni `apparent_to_rankine`)."""
    report = PROTO.analyze(doc)
    pressure = {k: v for k, v in report["pressure"].items() if k not in ("envelope", "apparent_to_rankine")}
    loads = {k: report["loads"][k] for k in ("supports", "total_resultant", "tributary", "hinge")}
    return pressure, loads


def build():
    rng = random.Random(SEED)
    docs = [systematic(i, rng) for i in range(N_RANDOM)] + edges()
    cases = []
    for doc, tags in docs:
        pressure, loads = blocks(doc)
        cases.append({"id": doc["meta"]["id"], "tags": tags, "input": doc, "pressure": pressure, "loads": loads})
    return {"seed": SEED, "source": "verification/wall/prototypes/mb3_proto.py (envelope fhwa_layered)", "cases": cases}


def main(argv=None):
    parser = argparse.ArgumentParser(description="Fixture O-A2 de MB3-A (documentos 0.3 y bloques del prototipo).")
    parser.add_argument("--out", required=True, metavar="RUTA", help="archivo JSON del fixture a escribir")
    args = parser.parse_args(argv)
    fixture = build()
    Path(args.out).write_text(json.dumps(fixture, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    cases = fixture["cases"]
    print(f"{len(cases)} documentos; semilla {SEED}")
    for key in ("strata", "rows"):
        print(f"  {key}: {sorted({c['tags'][key] for c in cases})}")
    for key in ("water", "coefficient"):
        print(f"  {key}: {sorted({c['tags'][key] for c in cases})}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
