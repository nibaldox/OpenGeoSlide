#!/usr/bin/env python3
"""Genera `schema/ogs-0.10.schema.json` a partir de `schema/ogs-0.9.schema.json` (briefs/10_CONTRATOS_AG.md, F10.1-F10.5, F10.9, E20b §1 y E20c §2-§3).

El esquema 0.10 es el 0.9 más lo de AG-1 (presión de poros) y lo de AG-2 (desembalse rápido); no se edita a mano. Cambia
cinco `$defs` del 0.9 (`water`, `material`, `udl`, `prob_target` y `analysis`), agrega cinco (`piezometric`, `pore_grid`,
`hu`, `rapid_drawdown` y `drawdown`) y suma una puerta al final de `allOf`: con una versión de 0.1 a 0.9 cada campo nuevo
solo puede ser null o estar ausente (un `null` cuenta como ausente, igual que en ogs-core). Lo demás (todos los `$defs` y
el prefijo de `allOf`) queda idéntico; la prueba `test_the_0_10_schema_keeps_the_0_9_one` de
`verification/tools/test_schema.py` lo comprueba.

Las reglas de E20c §2-§3 que son locales al material (un material con `drawdown` no lleva `joints`, `anisotropy` ni
`piezometric: "dry"`) van en el `allOf` de `material`, con la semántica de null y de lista vacía del motor (`is_some`):
el motor las cumple en todo documento, con o sin `analysis.rapid_drawdown`. La de `dry` con `bbar` depende de
`analysis.rapid_drawdown` (sin él el motor acepta el documento) y queda como diferencia conocida esquema-motor.

Uso, desde la raíz del repositorio:

    env -u PYTHONPATH -u PYTHONHOME python3 schema/tools/gen_0_10.py            # escribe schema/ogs-0.10.schema.json
    env -u PYTHONPATH -u PYTHONHOME python3 schema/tools/gen_0_10.py --check    # falla si el archivo no es el generado

Las comparaciones entre valores y las reglas cruzadas que JSON Schema no puede expresar quedan en el motor y se listan
como diferencias conocidas esquema-motor (`V10_ENGINE_ONLY_TABLE` de `test_schema.py`).
"""

from __future__ import annotations

import argparse
import copy
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SCHEMA_DIR = os.path.abspath(os.path.join(HERE, ".."))
SOURCE = os.path.join(SCHEMA_DIR, "ogs-0.9.schema.json")
TARGET = os.path.join(SCHEMA_DIR, "ogs-0.10.schema.json")

NEW_VERSION = "0.10"
OLD_VERSIONS = ["0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9"]

AG2_DESCRIPTION = (
    " AG-2 (v0.10, briefs/10_CONTRATOS_AG.md E20b §1; desembalse rápido): analysis.rapid_drawdown (objeto con method "
    "\"duncan_3_stage\", \"usace_2_stage\" o \"bbar\" y piezometric_line_before, la línea de antes del desembalse, con "
    "las reglas de la línea por defecto; ambos obligatorios) y materials[i].drawdown (la envolvente R en tensiones "
    "totales: c_r ≥ 0 y 0 ≤ phi_r < 90, solo en un material mohr_coulomb). Los dos exigen version 0.10: con una "
    "versión menor solo pueden ser null o estar ausentes. Un material con drawdown no lleva joints ni anisotropy (E20c §2) "
    "ni piezometric \"dry\" (E20c §3) en el mismo material: lo rechaza el esquema (un null cuenta como ausente, una lista "
    "vacía como presente) y el motor en todo documento, porque sin rapid_drawdown o con method \"bbar\" la envolvente misma "
    "es el error. Lo que JSON Schema no puede expresar y valida solo el motor: "
    "method y piezometric_line_before obligatorios, water.piezometric_line obligatoria con rapid_drawdown, la línea de "
    "antes por encima o al nivel de la de después en todo x, drawdown solo con mohr_coulomb y según el método (sin "
    "rapid_drawdown, con method \"bbar\" o junto con bbar es error), una sola fuente de u (con rapid_drawdown ningún "
    "material admite piezometric con id, pore_grid, ru ni hu; water.piezometrics y water.pore_grids no vacíos también "
    "son error; un material piezometric \"dry\" no admite bbar, E20c §3, regla que relaciona el material con "
    "analysis.rapid_drawdown: sin él el motor acepta el documento) y los incompatibles (analysis.seismic con kh o kv ≠ 0, "
    "reinforcements, grieta de tracción, analysis.probabilistic, bbar_fill, excess_pore_pressure y cualquier método fuera "
    "de bishop, spencer y morgenstern_price)."
)

AG_DESCRIPTION = (
    " AG-1 (v0.10, briefs/10_CONTRATOS_AG.md F10.1 a F10.5 y F10.9; presión de poros): water.piezometrics (lista de "
    "{id, line}: piezométricas con nombre; id no vacío y distinto de \"dry\", line con las reglas de la línea por "
    "defecto), water.pore_grids (lista de {id, quantity total_head, pressure_head o pore_pressure, points de al menos 3 "
    "triples [x, y, v], interpolation tin o tps, outside error por omisión o extrapolate, que exige tps; con tps hasta "
    "2000 puntos}), materials[i].piezometric (id de una piezométrica o \"dry\"), materials[i].pore_grid (id de una "
    "grilla), materials[i].hu (número en [0, 1] o \"auto\"), materials[i].bbar (en [0, 1]), materials[i].bbar_fill "
    "(booleano), loads[i].excess_pore_pressure (booleano, solo en una carga udl) y analysis.probabilistic.variables[i]."
    "target.piezometric (id de una piezométrica, con target.water \"piezometric_shift\"). Todos exigen version 0.10: con "
    "una versión menor solo pueden ser null o estar ausentes (igual que en ogs-core). Un material no puede tener a la vez "
    "ru y piezometric, ru y pore_grid, ni piezometric y pore_grid (una sola fuente de presión por material). Lo que JSON "
    "Schema no puede expresar y valida solo el motor: ids de piezométrica y de grilla existentes y no repetidos, x "
    "estrictamente creciente en cada line, puntos de la grilla (finitos, tres o más no colineales, sin dos con el mismo "
    "(x, y)), hu solo en un material con línea (sin ru, pore_grid ni dry; ni undrained), bbar solo en un material no "
    "undrained, y el desplazamiento de una piezométrica inexistente."
)


def build(base: dict) -> dict:
    s = copy.deepcopy(base)
    defs = s["$defs"]

    # --- cabecera
    s["$id"] = "ogs-0.10.schema.json"
    s["title"] = base["title"].replace("v0.9", "v0.10")
    assert s["title"] != base["title"], "el título del 0.9 ya no dice v0.9"
    desc = base["description"]
    assert desc.startswith("Formato de modelo v0.9 ") and "Admite version 0.1 a 0.9." in desc
    desc = desc.replace("Formato de modelo v0.9 ", "Formato de modelo v0.10 ", 1)
    desc = desc.replace("Admite version 0.1 a 0.9.", "Admite version 0.1 a 0.10.", 1)
    s["description"] = desc + AG_DESCRIPTION + AG2_DESCRIPTION
    s["properties"]["version"] = {"enum": [*base["properties"]["version"]["enum"], NEW_VERSION]}

    # --- defs nuevas
    defs["rapid_drawdown"] = {
        "description": (
            "AG-2 (E20b §1): el desembalse rápido. `method` es obligatorio: `duncan_3_stage` (el que recomienda el "
            "USACE), `usace_2_stage` o `bbar`. `piezometric_line_before` es la línea de antes del desembalse y es "
            "obligatoria, con las reglas de la línea por defecto (al menos 2 puntos; x estrictamente creciente y "
            "«en todo x por encima o al nivel de la de después» solo lo valida el motor)."
        ),
        "type": "object",
        "additionalProperties": False,
        "required": ["method", "piezometric_line_before"],
        "properties": {
            "method": {"enum": ["duncan_3_stage", "usace_2_stage", "bbar"]},
            "piezometric_line_before": {"$ref": "#/$defs/polyline"},
        },
    }
    defs["drawdown"] = {
        "description": (
            "AG-2 (E20b §1): la envolvente R del material, en tensiones totales (CU): `c_r` ≥ 0 y `0 ≤ phi_r < 90` "
            "(grados). Solo en un material `mohr_coulomb`; un material sin `drawdown` drena libremente en todas las "
            "etapas."
        ),
        "type": "object",
        "additionalProperties": False,
        "required": ["c_r", "phi_r"],
        "properties": {
            "c_r": {"type": "number", "minimum": 0},
            "phi_r": {"type": "number", "minimum": 0, "exclusiveMaximum": 90},
        },
    }

    defs["piezometric"] = {
        "description": (
            "AG-1 (F10.2): una piezométrica con nombre. `id` no vacío y distinto de \"dry\" (reservado: sin presión); `line` "
            "con las reglas de la línea por defecto (al menos 2 puntos; x estrictamente creciente solo lo valida el motor)."
        ),
        "type": "object",
        "additionalProperties": False,
        "required": ["id", "line"],
        "properties": {
            "id": {"type": "string", "minLength": 1, "not": {"const": "dry"}},
            "line": {"$ref": "#/$defs/polyline"},
        },
    }
    defs["pore_grid"] = {
        "description": (
            "AG-1 (F10.4): grilla de presiones como puntos [x, y, v] dentro del documento. `quantity` es la magnitud de v "
            "(total_head y pressure_head, longitudes; pore_pressure, tensión). `interpolation` es obligatoria: tin "
            "(Delaunay) o tps (thin plate spline, hasta 2000 puntos). `outside` (por omisión error) decide qué pasa fuera "
            "de la envolvente convexa; extrapolate exige tps. Los puntos (tres o más no colineales, sin dos iguales en "
            "(x, y)) los valida el motor."
        ),
        "type": "object",
        "additionalProperties": False,
        "required": ["id", "quantity", "points", "interpolation"],
        "properties": {
            "id": {"type": "string", "minLength": 1},
            "quantity": {"enum": ["total_head", "pressure_head", "pore_pressure"]},
            "points": {
                "type": "array",
                "minItems": 3,
                "items": {
                    "type": "array",
                    "prefixItems": [{"type": "number"}, {"type": "number"}, {"type": "number"}],
                    "items": False,
                    "minItems": 3,
                    "maxItems": 3,
                },
            },
            "interpolation": {"enum": ["tin", "tps"]},
            "outside": {"enum": ["error", "extrapolate"], "default": "error"},
        },
        "allOf": [
            {
                "description": "TIN no extrapola: `outside: extrapolate` solo con `tps`.",
                "if": {"required": ["interpolation"], "properties": {"interpolation": {"const": "tin"}}},
                "then": {"properties": {"outside": {"const": "error"}}},
            },
            {
                "description": "tps resuelve un sistema denso: hasta 2000 puntos (con más, usar tin).",
                "if": {"required": ["interpolation"], "properties": {"interpolation": {"const": "tps"}}},
                "then": {"properties": {"points": {"maxItems": 2000}}},
            },
        ],
    }
    defs["hu"] = {
        "description": "AG-1 (F10.3): Hu, un número en [0, 1] o \"auto\" (cos²α de la línea del material). Ausente es 1.",
        "anyOf": [{"type": "number", "minimum": 0, "maximum": 1}, {"const": "auto"}],
    }

    # --- water
    water = defs["water"]["properties"]
    water["piezometrics"] = {
        "description": "AG-1 (F10.2, solo version 0.10): piezométricas con nombre, además de la línea por defecto. Un null cuenta como ausente.",
        "anyOf": [{"type": "array", "items": {"$ref": "#/$defs/piezometric"}}, {"type": "null"}],
    }
    water["pore_grids"] = {
        "description": "AG-1 (F10.4, solo version 0.10): grillas de presiones. Un null cuenta como ausente.",
        "anyOf": [{"type": "array", "items": {"$ref": "#/$defs/pore_grid"}}, {"type": "null"}],
    }

    # --- material
    mat = defs["material"]
    mat["properties"]["piezometric"] = {
        "description": (
            "AG-1 (F10.2, solo version 0.10): la piezométrica del material, el id de una de water.piezometrics o \"dry\" "
            "(sin presión). Ausente: la línea por defecto. No se combina con ru ni con pore_grid. Un null cuenta como ausente."
        ),
        "type": ["string", "null"],
        "minLength": 1,
    }
    mat["properties"]["pore_grid"] = {
        "description": "AG-1 (F10.4, solo version 0.10): el id de una de water.pore_grids. No se combina con ru ni con piezometric. Un null cuenta como ausente.",
        "type": ["string", "null"],
        "minLength": 1,
    }
    mat["properties"]["hu"] = {
        "description": (
            "AG-1 (F10.3, solo version 0.10): Hu, un número en [0, 1] o \"auto\"; ausente es 1. Solo con una línea (el motor "
            "rechaza hu con ru, pore_grid, dry o sin línea, y en un material undrained). Un null cuenta como ausente."
        ),
        "anyOf": [{"$ref": "#/$defs/hu"}, {"type": "null"}],
    }
    mat["properties"]["bbar"] = {
        "description": "AG-1 (F10.5, solo version 0.10): B̄ en [0, 1] del material cuando su base recibe un incremento de tensión vertical; ausente es 0. Un null cuenta como ausente.",
        "type": ["number", "null"],
        "minimum": 0,
        "maximum": 1,
    }
    mat["properties"]["bbar_fill"] = {
        "description": "AG-1 (F10.5, solo version 0.10): el peso de este material genera exceso de presión (relleno de la segunda etapa); ausente es false. Un null cuenta como ausente.",
        "type": ["boolean", "null"],
    }
    # --- AG-2: la envolvente R del desembalse, solo en `mohr_coulomb` (el esquema distingue el modelo)
    mat["properties"]["drawdown"] = {
        "description": (
            "AG-2 (E20b §1, solo version 0.10): la envolvente R del material (CU, tensiones totales), con c_r ≥ 0 y "
            "0 ≤ phi_r < 90. Solo en un material mohr_coulomb, y sin `joints`, sin `anisotropy` (E20c §2) y sin "
            "`piezometric: \"dry\"` (E20c §3) en el mismo material: un material seco no tiene presión de agua retenida ni "
            "resistencia no drenada, y una junta o el modificador decidirían la resistencia drenada de la etapa 1. Un material "
            "sin drawdown drena libremente en todas las etapas y los conserva. Un null cuenta como ausente."
        ),
        "anyOf": [{"$ref": "#/$defs/drawdown"}, {"type": "null"}],
    }
    both = {"type": "string"}
    for a, b, why in (
        ("ru", "piezometric", "piezometric con ru"),
        ("ru", "pore_grid", "pore_grid con ru"),
        ("piezometric", "pore_grid", "pore_grid con piezometric"),
    ):
        pa = {"type": "number"} if a == "ru" else both
        mat["allOf"].append(
            {
                "description": f"AG-1 (F10.2): una sola fuente de presión por material; {why} es error (un null cuenta como ausente).",
                "if": {"required": [a, b], "properties": {a: pa, b: both}},
                "then": False,
            }
        )
    # La restricción «solo en mohr_coulomb» va como una rama nueva al final de `allOf`: el prefijo del 0.9 queda intacto
    # (la prueba `test_the_0_10_schema_keeps_the_0_9_one` de `verification/tools/test_schema.py` lo comprueba).
    mat["allOf"].append(
        {
            "description": "AG-2 (E20b §1): drawdown solo en un material mohr_coulomb (un null cuenta como ausente).",
            "if": {"required": ["drawdown"], "properties": {"drawdown": {"type": "object"}}},
            "then": {"properties": {"model": {"const": "mohr_coulomb"}}},
        }
    )
    # E20c §2-§3: tres reglas locales del material, que el motor cumple en todo documento (sin `analysis.rapid_drawdown`,
    # o con `method: "bbar"`, la envolvente misma es el error y el documento se rechaza igual). La envolvente es un objeto
    # (un null cuenta como ausente); `joints` y `anisotropy` están presentes cuando son una lista, aunque esté vacía, como
    # el `is_some` del motor (una lista vacía ya la rechazan los rangos del 0.8); `piezometric` solo cuenta cuando es
    # exactamente "dry" (un null u otro id no cuentan). En otro material no llegan a la envolvente.
    for section, other, present, why in (
        (2, "joints", {"type": "array"}, "la junta decidiría la resistencia drenada de la etapa 1 y quedaría fuera de la no drenada de la etapa 2"),
        (2, "anisotropy", {"type": "array"}, "el modificador decidiría la resistencia drenada de la etapa 1 y no va con la no drenada de la etapa 2"),
        (3, "piezometric", {"const": "dry"}, "un material seco no tiene presión de agua retenida ni resistencia no drenada que calcular"),
    ):
        counts = ("un null cuenta como ausente y una lista vacía como presente" if other != "piezometric"
                  else "solo cuenta el valor \"dry\": un null u otro id cuentan como ausente")
        mat["allOf"].append(
            {
                "description": f"AG-2 (E20c §{section}): {other} no va con drawdown en el mismo material ({why}; {counts}).",
                "if": {"required": ["drawdown", other], "properties": {"drawdown": {"type": "object"}, other: present}},
                "then": False,
            }
        )

    # --- carga distribuida
    defs["udl"]["properties"]["excess_pore_pressure"] = {
        "description": "AG-1 (F10.5, solo version 0.10): la carga genera exceso de presión de poros (B̄ del material de la base); ausente es false. Solo en cargas udl. Un null cuenta como ausente.",
        "type": ["boolean", "null"],
    }

    # --- M2: objetivo del desplazamiento de la piezométrica (F10.9)
    water_branch = next(b for b in defs["prob_target"]["oneOf"] if b.get("required") == ["water"])
    water_branch["properties"]["piezometric"] = {
        "description": "AG-1 (F10.9, solo version 0.10): el id de la piezométrica que se desplaza; ausente: la línea por defecto. Un null cuenta como ausente.",
        "type": ["string", "null"],
        "minLength": 1,
    }

    # --- AG-2: el desembalse rápido (E20b §1)
    defs["analysis"]["properties"]["rapid_drawdown"] = {
        "description": (
            "AG-2 (E20b §1, solo version 0.10): el desembalse rápido, con `method` y `piezometric_line_before` "
            "obligatorios. `water.piezometric_line` es la línea de después y es obligatoria con este campo. Un null "
            "cuenta como ausente."
        ),
        "anyOf": [{"$ref": "#/$defs/rapid_drawdown"}, {"type": "null"}],
    }

    # --- puerta de versión (al final de allOf: el prefijo del 0.9 queda igual)
    s["allOf"].append(
        {
            "description": "Versiones 0.1 a 0.9: ningún campo de AG-1 ni de AG-2 (F10.1 y E20b §1; un null cuenta como ausente).",
            "if": {"properties": {"version": {"enum": list(OLD_VERSIONS)}}},
            "then": {
                "properties": {
                    "water": {
                        "properties": {"piezometrics": {"type": "null"}, "pore_grids": {"type": "null"}},
                    },
                    "materials": {
                        "items": {
                            "properties": {
                                "piezometric": {"type": "null"},
                                "pore_grid": {"type": "null"},
                                "hu": {"type": "null"},
                                "bbar": {"type": "null"},
                                "bbar_fill": {"type": "null"},
                                "drawdown": {"type": "null"},
                            }
                        }
                    },
                    "loads": {"items": {"properties": {"excess_pore_pressure": {"type": "null"}}}},
                    "analysis": {
                        "properties": {
                            "rapid_drawdown": {"type": "null"},
                            "probabilistic": {
                                "properties": {
                                    "variables": {
                                        "items": {
                                            "properties": {
                                                "target": {"properties": {"piezometric": {"type": "null"}}}
                                            }
                                        }
                                    }
                                }
                            },
                        }
                    },
                }
            },
        }
    )
    return s


def render(schema: dict) -> str:
    return json.dumps(schema, indent=2, ensure_ascii=False) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n\n")[0])
    ap.add_argument("--check", action="store_true", help="falla si schema/ogs-0.10.schema.json no es lo que genera el script")
    args = ap.parse_args()
    with open(SOURCE, encoding="utf-8") as fh:
        base = json.load(fh)
    text = render(build(base))
    if args.check:
        with open(TARGET, encoding="utf-8") as fh:
            current = fh.read()
        if current != text:
            print("schema/ogs-0.10.schema.json no coincide con el generado por schema/tools/gen_0_10.py", file=sys.stderr)
            return 1
        print("schema/ogs-0.10.schema.json coincide con el generado")
        return 0
    with open(TARGET, "w", encoding="utf-8") as fh:
        fh.write(text)
    print(f"escrito {os.path.relpath(TARGET)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
