#!/usr/bin/env python3
"""Generador del fixture O-A2 de `basal` de MB3-D1 (contrato MB3-E6 D-2): documentos `.ogw.json` 0.3 con el bloque `basal`
y lo que calcula el prototipo `mb3_basal_proto.py` (`basal()`): el bloque, los avisos y las `assumptions` de fondo.

Solo biblioteca estándar. Importa los prototipos y `gen_mb3_fixture.py` (A) **sin modificarlos**. Escribe
`crates/ogs-wall/tests/data/mb3_proto_fixture_basal.json`, que la prueba de Rust `mb3d_basal_proto_fixture.rs` compara
campo por campo con el motor (1e-9 de la escala del campo) y que `test_mb3_fixture_basal.py` regenera byte a byte.

Uso:
    python3 verification/wall/prototypes/gen_mb3_fixture_basal.py --out crates/ogs-wall/tests/data/mb3_proto_fixture_basal.json

Documentos (semilla 20261208 + 4):
  - `N_SYSTEMATIC` = 72 en dos pasadas de 36 combinaciones: método (3) × agua (4: ninguna, agotada, parcial, a igual
    nivel) × estrato firme (3: ausente, lejano, que gobierna). En cada pasada rotan la estratigrafía (1 arcilla, 2
    arcillas, 3 arcillas, arena sobre arcilla), la sobrecarga q (nula, media y alta) y la condición (permanente y
    temporal);
  - `edges()`: casos de borde y los publicados, con valores a mano;
  - `errors()`: documentos inválidos con el `path` y el mensaje del motor. El prototipo da el mismo `path` en todos y el
    mismo mensaje salvo en las cotas numéricas, donde el motor usa el texto de `positive()` y `non_negative()` (el
    prototipo escribe «debe ser > 0.0»): el fixture guarda los dos.

Lo que el prototipo escribe distinto que el motor, y cómo lo traduce este generador:
  - las `assumptions` del prototipo son textos; el motor las agrega a las de A como `{id, value, kind, source}` y el
    texto del prototipo es el `source` (la prueba compara `source` con el texto, uno a uno);
  - los avisos del prototipo son `{code, path, message}`, como los del motor: se comparan tal cual, y solo los `basal_*`.
"""
from __future__ import annotations

import argparse
import copy
import importlib.util
import json
import math
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SEED = 20261208 + 4  # otra que la de A (+0), filas (+1), cover (+2) y muro (+3)
N_SYSTEMATIC = 72
METHODS = ("das_chang", "terzaghi", "bjerrum_eide")
WATER_KINDS = ("none", "dewatered", "partial", "equal")
FIRM_KINDS = ("none", "far", "near")
STRATA_KINDS = ("one_clay", "two_clays", "three_clays", "sand_over_clay")
Q_KINDS = ("zero", "mid", "high")


def _load(name: str, file: str):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


BASAL = _load("mb3_basal_proto", "mb3_basal_proto.py")  # carga mb3_proto.py y no se modifica
GEN_A = _load("gen_mb3_fixture", "gen_mb3_fixture.py")


def r3(x: float) -> float:
    return round(x, 3)


def r1(x: float) -> float:
    return round(x, 1)


# ------------------------------------------------------------------------------------------------ documentos
def clay(i, top, rng, gamma=None, cu=None):
    g = r3(rng.uniform(15.0, 20.0)) if gamma is None else gamma
    return {"name": f"arcilla {i}", "top_depth": top, "unit_weight": g, "unit_weight_sat": r3(g + rng.uniform(0.8, 3.0)),
            "friction_angle": r3(rng.uniform(20.0, 32.0)), "cohesion": 0.0,
            "undrained_strength": r3(rng.uniform(15.0, 120.0)) if cu is None else cu}


def sand(top, rng):
    g = r3(rng.uniform(17.0, 20.0))
    return {"name": "arena", "top_depth": top, "unit_weight": g, "unit_weight_sat": r3(g + rng.uniform(0.8, 3.0)),
            "friction_angle": r3(rng.uniform(30.0, 38.0)), "cohesion": 0.0}


def strata_for(kind, h, rng):
    """Estratos de la estratigrafía `kind`. La arena solo está sobre el sello: el mecanismo cruza solo arcillas."""
    if kind == "one_clay":
        return [clay(1, 0.0, rng)]
    if kind == "two_clays":
        return [clay(1, 0.0, rng), clay(2, r3(rng.uniform(0.3, 0.9) * h), rng)]
    if kind == "three_clays":
        t1 = r3(rng.uniform(0.2, 0.5) * h)
        return [clay(1, 0.0, rng), clay(2, t1, rng), clay(3, r3(t1 + rng.uniform(0.4, 1.2) * h), rng)]
    return [sand(0.0, rng), clay(1, r3(rng.uniform(0.25, 0.7) * h), rng)]


def water_for(kind, h, rng):
    if kind == "none":
        return "none"
    zw = r3(rng.uniform(0.3, h * 0.7))
    water = {"table_depth": zw, "unit_weight": 9.81 if rng.random() < 0.7 else 10.0}
    if kind == "partial":
        water["excavation_depth"] = r3(rng.uniform(zw + 0.2, h - 0.2))
    elif kind == "equal":
        water["excavation_depth"] = zw
    elif rng.random() < 0.5:  # agotada: con `excavation_depth = H` explícito o sin él
        water["excavation_depth"] = h
    return water


def document(case_id, h, strata, water, q, basal, construction="sheet_pile", rows=None):
    """Documento 0.3 válido para el motor: el de A (`gen_mb3_fixture.document`) más `basal`."""
    surcharge = {"pressure": q, "coefficient": "ka"} if q > 0.0 else {"pressure": 0.0}
    doc = GEN_A.document(case_id, h, strata, water, surcharge, rows or [r3(min(1.5, h / 3.0))], construction)
    doc["meta"]["title"] = f"MB3-D1 fixture {case_id} (sintético)"
    doc["basal"] = basal
    return doc


def systematic(index, rng):
    """El `index`-ésimo documento: las combinaciones de método, agua y estrato firme en dos pasadas; los valores, al azar."""
    combo, pass_ = index % 36, index // 36
    method = METHODS[combo % 3]
    water_kind = WATER_KINDS[(combo // 3) % 4]
    firm_kind = FIRM_KINDS[combo // 12]
    strata_kind = STRATA_KINDS[(index + pass_) % 4]
    q_kind = Q_KINDS[(index // 3 + pass_) % 3]
    condition = ("permanent", "temporary")[(index // 5) % 2]
    h = r3(rng.uniform(4.0, 12.0))
    width = r3(rng.uniform(0.6 * h, 2.2 * h))
    q = {"zero": 0.0, "mid": r3(rng.uniform(5.0, 40.0)), "high": r3(rng.uniform(80.0, 220.0))}[q_kind]
    basal = {"method": method, "width": width, "condition": condition}
    if method == "das_chang":
        if rng.random() < 0.7:
            basal["length"] = r3(width * rng.uniform(1.0, 4.0))
    else:
        basal["nc"] = r1(rng.uniform(5.0, 9.6))  # algunos fuera del rango de las figuras (5,14 a 9,0)
    block = 0.7 * width  # < B/√2: T menor que el bloque gobierna los tres métodos
    if firm_kind == "far":
        basal["firm_depth"] = r3(h + rng.uniform(1.1, 2.5) * width)
    elif firm_kind == "near":
        basal["firm_depth"] = r3(h + rng.uniform(0.25, 0.95) * block)
    strata = strata_for(strata_kind, h, rng)
    water = water_for(water_kind, h, rng)
    rows = sorted(r3(rng.uniform(0.5, h - 0.8)) for _ in range(1 + index % 3))
    rows = [z for k, z in enumerate(rows) if k == 0 or z - rows[k - 1] > 0.7]
    doc = document(f"basal-{index + 1:02d}", h, strata, water, q, basal, GEN_A.CONSTRUCTIONS[index % 3], rows)
    tags = {"method": method, "water": water_kind, "firm": firm_kind, "strata": strata_kind, "surcharge": q_kind,
            "condition": condition, "origin": "systematic"}
    return doc, tags


# ------------------------------------------------------------------------------------------------ bordes y publicados
FT, PCF, PSF = 0.3048, 0.1570874638, 0.04788025898  # las conversiones exactas del libro (las de E0-a)


def _arcilla(top, gamma, cu, name="arcilla", sat=None):
    return {"name": name, "top_depth": top, "unit_weight": gamma, "unit_weight_sat": gamma if sat is None else sat,
            "friction_angle": 25.0, "cohesion": 0.0, "undrained_strength": cu}


def edges():
    """Casos de borde y los publicados, a mano. Cada uno lleva en `tags.note` lo que prueba."""
    out = []

    def add(case_id, h, strata, water, q, basal, note, **tags):
        doc = document(case_id, h, strata, water, q, basal)
        info = {"origin": "edge", "note": note, "method": basal["method"], "condition": basal["condition"], **tags}
        out.append((doc, info))

    gw = 62.5 * PCF
    add("basal-edge-01", 5.5, [_arcilla(0.0, 17.0, 30.0)], "none", 0.0,
        {"method": "das_chang", "width": 3.0, "length": 20.0, "firm_depth": 7.0, "condition": "temporary"},
        "Das 7.ª ed., ej. 10.3 (FS 2,86)", published=True)
    add("basal-edge-02", 30 * FT, [_arcilla(0.0, 120 * PCF, 500 * PSF)], "none", 300 * PSF,
        {"method": "terzaghi", "width": 15 * FT, "nc": 7.6, "condition": "temporary"},
        "Caltrans, ej. 10-2 (FS 1,54)", published=True)
    add("basal-edge-03", 38 * FT, [_arcilla(0.0, 115 * PCF, 1000 * PSF, sat=53 * PCF + gw)],
        {"table_depth": 10 * FT, "excavation_depth": 10 * FT, "unit_weight": gw}, 300 * PSF,
        {"method": "bjerrum_eide", "width": 50 * FT, "nc": 6.0, "condition": "temporary"},
        "USS p. 116 con agua a igual nivel (FS 2,045)", published=True)
    add("basal-edge-04", 38 * FT, [_arcilla(0.0, 115 * PCF, 1000 * PSF, sat=53 * PCF + gw)],
        {"table_depth": 10 * FT, "unit_weight": gw}, 300 * PSF,
        {"method": "bjerrum_eide", "width": 50 * FT, "nc": 6.0, "condition": "temporary"},
        "USS p. 116 con la excavación agotada (FS 1,281, bajo el mínimo)", published=True)
    add("basal-edge-05", 10.0, [_arcilla(0.0, 18.8, 32.0)], "none", 0.0,
        {"method": "bjerrum_eide", "width": 12.0, "nc": 6.0, "condition": "temporary"},
        "GEC 4, ap. C: Ns = 5,88", published=True)
    add("basal-edge-06", 5.0, [_arcilla(0.0, 17.0, 100.0)], "none", 0.0,
        {"method": "terzaghi", "width": 3.0, "nc": 6.0, "condition": "permanent"},
        "terzaghi sin empuje neto de levantamiento: fs es null", no_uplift=True)
    add("basal-edge-07", 4.0, [_arcilla(0.0, 20.0, 25.0)], "none", 20.0,
        {"method": "bjerrum_eide", "width": 8.0, "nc": 6.0, "condition": "temporary"},
        "FS igual al mínimo 1,5 (1,4999999999999998 en coma flotante): cumple")
    add("basal-edge-08", 8.0, [_arcilla(0.0, 18.0, 45.0, sat=20.0)], {"table_depth": 9.0, "excavation_depth": 50.0}, 10.0,
        {"method": "das_chang", "width": 10.0, "condition": "temporary"},
        "napa bajo el sello (z_w ≥ H): sin agua; excavation_depth no se lee")
    add("basal-edge-09", 6.3, [_arcilla(0.0, 19.0, 22.0)], "none", 0.0,
        {"method": "das_chang", "width": 8.5, "length": 8.5 / 0.7, "condition": "temporary"},
        "Das, tabla 10.4: Jernbanetorget (FS 1,26)", published=True)
    add("basal-edge-10", 9.0, [_arcilla(0.0, 17.0, 20.0, "blanda"), _arcilla(5.0, 18.0, 45.0, "media"),
                               _arcilla(11.0, 19.0, 90.0, "firme")], "none", 15.0,
        {"method": "das_chang", "width": 14.0, "firm_depth": 15.0, "condition": "permanent"},
        "c_u promediada sobre dos estratos bajo el sello, con S de dos estratos")
    add("basal-edge-11", 7.0, [_arcilla(0.0, 17.0, 40.0)], "none", 0.0,
        {"method": "das_chang", "width": 6.0, "length": 6.0, "condition": "temporary"},
        "franja cuadrada: length = width, B/L = 1")
    add("basal-edge-12", 6.0, [_arcilla(0.0, 17.0, 60.0)], "none", 30.0,
        {"method": "bjerrum_eide", "width": 12.0, "nc": 12.0, "condition": "temporary"},
        "Nc = 12, el tope de validación (fuera del rango de las figuras)")
    add("basal-edge-13", 6.0, [_arcilla(0.0, 17.0, 35.0, sat=18.5)], {"table_depth": 0.0, "excavation_depth": 3.0}, 0.0,
        {"method": "terzaghi", "width": 9.0, "nc": 6.5, "firm_depth": 9.0, "condition": "temporary"},
        "napa en la superficie y excavación parcial, con el estrato firme gobernando el bloque")
    add("basal-edge-14", 6.0, [_arcilla(0.0, 17.0, 35.0, sat=18.5)], {"table_depth": 2.0, "excavation_depth": 2.0}, 12.0,
        {"method": "das_chang", "width": 9.0, "length": 18.0, "condition": "permanent"},
        "agua a igual nivel con la napa a 2 m y q")
    # MB3-E8 D-2 (H-F-04): FS bajo el mínimo por más que TOL cuyo redondeo a 2 decimales llega al mínimo; el aviso lleva el piso.
    add("basal-edge-15", 10.0, [_arcilla(0.0, 18.0, 45.0)], "none", 0.0,
        {"method": "bjerrum_eide", "width": 12.0, "nc": 6.0 - 1e-8, "condition": "temporary"},
        "FS = 1,5 − 2,5e-9: bajo el mínimo temporal por más que TOL; el aviso dice «1,49», no «1,50»")
    add("basal-edge-16", 10.0, [_arcilla(0.0, 18.0, 75.0)], "none", 0.0,
        {"method": "bjerrum_eide", "width": 12.0, "nc": 6.0 - 1e-8, "condition": "permanent"},
        "FS = 2,5 − 4,2e-9: bajo el mínimo permanente por más que TOL; el aviso dice «2,49», no «2,50»")
    return out


# ------------------------------------------------------------------------------------------------ errores
def _edit(doc, change):
    d = copy.deepcopy(doc)
    change(d)
    return d


def _set(path, value):
    def change(d):
        node = d
        parts = path.split(".")
        for p in parts[:-1]:
            node = node[int(p)] if isinstance(node, list) else node[p]
        last = parts[-1]
        if value is _DEL:
            del node[int(last) if isinstance(node, list) else last]
        elif isinstance(node, list):
            node[int(last)] = value
        else:
            node[last] = value
    return change


_DEL = object()
_NUM_POSITIVE = "debe ser mayor que 0"  # texto del motor (`positive`); el prototipo escribe «debe ser > 0.0»


def errors():
    """Documentos inválidos: `(id, documento, path, mensaje del motor)`. El `path` es el del prototipo en todos."""
    rng = random.Random(SEED + 100)
    base = document("basal-error", 8.0, [clay(1, 0.0, rng, 18.0, 40.0), clay(2, 4.0, rng, 19.0, 60.0)], "none", 10.0,
                    {"method": "das_chang", "width": 8.0, "length": 20.0, "firm_depth": 12.0, "condition": "temporary"})
    terz = _edit(base, _set("basal", {"method": "terzaghi", "width": 8.0, "nc": 6.0, "condition": "permanent"}))
    specs = [
        ("basal_no_es_objeto", _edit(base, _set("basal", [base["basal"]])), "basal", "debe ser un objeto"),
        ("campo_desconocido", _edit(base, _set("basal.profundidad", 3.0)), "basal.profundidad", "campo desconocido"),
        ("sin_method", _edit(base, _set("basal.method", _DEL)), "basal.method", "es obligatorio"),
        ("method_desconocido", _edit(base, _set("basal.method", "chang_2000")), "basal.method",
         'debe ser "das_chang" o "terzaghi" o "bjerrum_eide"'),
        ("sin_width", _edit(base, _set("basal.width", _DEL)), "basal.width", "es obligatorio"),
        ("width_cero", _edit(base, _set("basal.width", 0.0)), "basal.width", _NUM_POSITIVE),
        ("width_negativo", _edit(base, _set("basal.width", -2.0)), "basal.width", _NUM_POSITIVE),
        ("width_texto", _edit(base, _set("basal.width", "8")), "basal.width", "debe ser un número finito"),
        ("width_booleano", _edit(base, _set("basal.width", True)), "basal.width", "debe ser un número finito"),
        ("length_menor_que_width", _edit(base, _set("basal.length", 7.9)), "basal.length", "debe ser ≥ basal.width"),
        ("length_cero", _edit(base, _set("basal.length", 0.0)), "basal.length", _NUM_POSITIVE),
        ("length_con_terzaghi", _edit(terz, _set("basal.length", 20.0)), "basal.length", 'solo se usa con "das_chang"'),
        ("nc_con_das_chang", _edit(base, _set("basal.nc", 6.0)), "basal.nc",
         'solo se usa con "terzaghi" y "bjerrum_eide"'),
        ("terzaghi_sin_nc", _edit(terz, _set("basal.nc", _DEL)), "basal.nc",
         'es obligatorio con "terzaghi" (dato del gráfico de Nc)'),
        ("bjerrum_sin_nc", _edit(terz, lambda d: (d["basal"].update(method="bjerrum_eide"), d["basal"].pop("nc"))),
         "basal.nc", 'es obligatorio con "bjerrum_eide" (dato del gráfico de Nc)'),
        ("nc_cero", _edit(terz, _set("basal.nc", 0.0)), "basal.nc", "debe ser mayor que 0 y como máximo 12"),
        ("nc_12_5", _edit(terz, _set("basal.nc", 12.5)), "basal.nc", "debe ser mayor que 0 y como máximo 12"),
        ("firm_depth_en_el_sello", _edit(base, _set("basal.firm_depth", 8.0)), "basal.firm_depth",
         "debe ser mayor que wall.height"),
        ("firm_depth_sobre_el_sello", _edit(base, _set("basal.firm_depth", 5.0)), "basal.firm_depth",
         "debe ser mayor que wall.height"),
        ("firm_depth_negativo", _edit(base, _set("basal.firm_depth", -1.0)), "basal.firm_depth",
         "debe ser mayor o igual que 0"),
        ("sin_condition", _edit(base, _set("basal.condition", _DEL)), "basal.condition", "es obligatorio"),
        ("condition_desconocida", _edit(base, _set("basal.condition", "provisional")), "basal.condition",
         'debe ser "permanent" o "temporary"'),
        ("cu_cero", _edit(base, _set("ground.strata.0.undrained_strength", 0.0)),
         "ground.strata[0].undrained_strength", _NUM_POSITIVE),
        ("cu_negativa", _edit(base, _set("ground.strata.1.undrained_strength", -5.0)),
         "ground.strata[1].undrained_strength", _NUM_POSITIVE),
        ("falta_cu_en_el_estrato_del_mecanismo", _edit(base, lambda d: (d["basal"].pop("firm_depth"),
                                                                       d["ground"]["strata"][1].pop("undrained_strength"))),
         "ground.strata[1].undrained_strength", "falta: el mecanismo de fondo cruza este estrato (hasta z = 13.657 m)"),
        ("falta_cu_con_terzaghi", _edit(terz, _set("ground.strata.1.undrained_strength", _DEL)),
         "ground.strata[1].undrained_strength", "falta: el mecanismo de fondo cruza este estrato (hasta z = 13.600 m)"),
        ("napa_sin_peso_saturado", _edit(base, lambda d: (d["ground"].update(water={"table_depth": 2.0}),
                                                          d["ground"]["strata"][0].pop("unit_weight_sat"))),
         "ground.strata[0].unit_weight_sat", "falta: la napa cruza este estrato dentro de la altura excavada"),
    ]
    out = []
    for case_id, doc, path, message in specs:
        out.append({"id": case_id, "input": doc, "path": path, "message": message})
    return out


def proto_error(doc):
    """`(path, mensaje)` del `ModelError` del prototipo para `doc`."""
    try:
        BASAL.basal(doc)
    except BASAL.ModelError as exc:
        path, _, message = str(exc).partition(": ")
        return path, message
    raise AssertionError("el prototipo aceptó un documento inválido: " + doc["meta"]["id"])


# ------------------------------------------------------------------------------------------------ salida
def expected(doc):
    """El bloque, los avisos y las `assumptions` de `basal` para `doc`, como los da el prototipo."""
    res = BASAL.basal(doc)
    rep = BASAL.analyze(doc)  # el informe completo de A a C con `basal`: el documento tiene que ser válido para todos
    assert rep["basal"] == res["basal"]
    if res["warnings"]:  # los de `basal` van al final de los del informe completo
        assert rep["warnings"][-len(res["warnings"]):] == res["warnings"]
    block = json.loads(json.dumps(res["basal"], allow_nan=False))  # JSON estricto: sin NaN ni infinitos
    return block, res["warnings"], res["assumptions"]


def build():
    rng = random.Random(SEED)
    docs = [systematic(i, rng) for i in range(N_SYSTEMATIC)] + edges()
    cases = []
    for doc, tags in docs:
        block, warnings, assumptions = expected(doc)
        cases.append({"id": doc["meta"]["id"], "tags": tags, "input": doc, "basal": block, "warnings": warnings,
                      "assumptions": assumptions})
    errs = []
    for e in errors():
        proto_path, proto_message = proto_error(e["input"])
        assert proto_path == e["path"], (e["id"], proto_path, e["path"])
        errs.append({**e, "proto_path": proto_path, "proto_message": proto_message,
                     "same_message": proto_message == e["message"]})
    return {"seed": SEED, "source": "verification/wall/prototypes/mb3_basal_proto.py (basal)", "cases": cases,
            "errors": errs}


def main(argv=None):
    parser = argparse.ArgumentParser(description="Fixture O-A2 de `basal` de MB3-D1 (documentos 0.3 y bloque del prototipo).")
    parser.add_argument("--out", required=True, metavar="RUTA", help="archivo JSON del fixture a escribir")
    args = parser.parse_args(argv)
    fixture = build()
    Path(args.out).write_text(json.dumps(fixture, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    cases = fixture["cases"]
    print(f"{len(cases)} documentos y {len(fixture['errors'])} errores; semilla {SEED}")
    for key in ("method", "water", "firm", "strata", "surcharge", "condition"):
        print(f"  {key}: {sorted({c['tags'][key] for c in cases if key in c['tags']})}")
    codes = sorted({w['code'] for c in cases for w in c['warnings']})
    print(f"  avisos: {codes}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
