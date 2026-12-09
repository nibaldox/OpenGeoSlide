#!/usr/bin/env python3
"""Generador del fixture de paridad del puente MB3-D (D0b2): documentos `.ogw.json` 0.3, su informe de `ogs wall` y el
talud `.ogs.json` 0.10 que arma `mb3_bridge_proto.slope_from_wall`. Es lo que el port a TypeScript (`apps/web/src/bridge/`,
MB3-D2) compara contra el prototipo.

Escribe `verification/wall/prototypes/data/mb3_bridge_fixture.json`. Solo biblioteca estándar; semilla fija (20261208, la del
bloque) y sin rutas absolutas en la salida.

El fixture guarda el informe de `ogs wall` como **entrada** (E7). Hay dos formas de escribirlo:
  - `--ogs` (o `OGS_BIN` o `target/release/ogs`): corre `ogs wall` sobre los documentos del generador, guarda los informes y
    deriva todo lo demás. Es lo que se hace cuando cambia el informe del motor;
  - `--from-fixture`: **no usa el motor**. Lee los documentos, los parámetros y los informes guardados del fixture y regenera
    desde ellos los taludes, los errores y los casos de `required_shear`. La salida es la misma, byte a byte, mientras no
    cambie el puente (`mb3_bridge_proto.py`); es lo que comprueba `test_mb3_bridge_fixture.py`, así la prueba no depende de la
    versión del motor.

Uso:
    OGS_BIN=<ogs> python3 verification/wall/prototypes/gen_mb3_bridge_fixture.py \\
        --out verification/wall/prototypes/data/mb3_bridge_fixture.json
    python3 verification/wall/prototypes/gen_mb3_bridge_fixture.py --from-fixture \\
        --out verification/wall/prototypes/data/mb3_bridge_fixture.json

El fixture **no lleva FS**: compara la estructura del talud (materiales, regiones, agua, refuerzos, cargas y análisis), que
no depende de un solver. Secciones:
  - `cases`: documentos 0.3 (con los campos del puente `wall.embedment = {method: "given", depth}`, `wall.shear_capacity` y
    `strata[].undrained_strength` cuando los tienen), `params` (los argumentos de `slope_from_wall`), el `report` de `ogs wall` sobre `wall_document(doc)`
    y el `slope` 0.10. El port compara el talud con 1e-9 relativo en los números y exacto en lo demás.
  - `errors`: entradas que el puente rechaza, con la clase y el texto exacto del error.
  - `required_shear`: la lógica de las dos fases con curvas de FS sintéticas por método (sin motor): las llamadas que hace
    y el resultado. El port la prueba con un solver falso.
Los casos cubren, de forma sistemática y no solo al azar: 1 a 4 estratos; agua ninguna, agotada, parcial, a igual nivel, en el
sello y bajo él; `wall.embedment` ausente, en el documento, en el parámetro o en ambos (manda el parámetro);
`wall.shear_capacity` en el documento o en el parámetro; resistencia drenada o no drenada; 1 a 3 filas; sobrecarga con
`"ka"`, `"k0"` y un número; y los bordes (napa en la superficie, contacto en el sello, estrato bajo el modelo, `by_stratum`,
`bond_basis`, `extent`, `search`, `material_overrides`).
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
SEED = 20261208
N_RANDOM = 30
WATER_KINDS = ("none", "dewatered", "partial", "equal", "at_seal", "below")
EMBEDMENT_KINDS = ("absent", "document", "param", "param_over_document")
COEFFICIENTS = ("ka", "k0", "number")
CONSTRUCTIONS = ("secant_pile", "diaphragm", "sheet_pile")
OUT_DEFAULT = HERE / "data" / "mb3_bridge_fixture.json"

_spec = importlib.util.spec_from_file_location("mb3_bridge_proto", HERE / "mb3_bridge_proto.py")
assert _spec is not None and _spec.loader is not None
B = importlib.util.module_from_spec(_spec)
sys.modules["mb3_bridge_proto"] = B
_spec.loader.exec_module(B)


def r3(x: float) -> float:
    return round(x, 3)


# ------------------------------------------------------------------------------------------ documentos
def anchors_block(rows, bond=None, inclination=None):
    return {"rows": [{"depth": z, **({"inclination": inclination[i]} if inclination else {})} for i, z in enumerate(rows)],
            "inclination": 15.0, "spacing": 2.5, "min_cover": 4.5, "tendon": {"type": "strand", "strand_smts": 260.7},
            "bond": bond or {"ultimate_transfer": 110.0, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 60.0,
                             "length_step": 0.5},
            "unbonded": {"min_length": 4.5, "margin": "auto"}}


def document(case_id, h, strata, water, surcharge, rows, construction, wall_extra=None, anchors=None):
    """Documento 0.3 válido para el motor, más los campos del puente que pida `wall_extra` y los `undrained_strength` de `strata`."""
    wall = {"type": "anchored_wall", "construction": construction, "height": h}
    if construction == "secant_pile":
        wall["profile_spacing"] = 1.2
    wall.update(wall_extra or {})
    ground = {"strata": strata, "water": water}
    if surcharge is not None:
        ground["surcharge"] = surcharge
    return {"format": "opengeoslide-wall", "version": "0.3", "units": "SI",
            "meta": {"id": case_id, "title": f"MB3-D0b2 fixture {case_id} (sintético)"},
            "wall": wall, "ground": ground, "anchors": anchors or anchors_block(rows),
            **({"structure": {"steel_yield": 345.0, "allowable_ratio": 0.55}} if construction != "diaphragm" else {})}


def water_for(kind, h, rng):
    """El campo `ground.water` de un tipo de agua, con los niveles al azar (`None` cuando el tipo no cabe en `h`)."""
    if kind == "none":
        return "none"
    if kind == "below":
        return {"table_depth": r3(h + rng.uniform(0.4, 5.0))}
    if kind == "at_seal":
        return {"table_depth": h}
    zw = r3(rng.uniform(0.4, h * 0.6))
    water = {"table_depth": zw}
    if kind == "partial":
        water["excavation_depth"] = r3(rng.uniform(zw + 0.5, h - 0.4))
    elif kind == "equal":
        water["excavation_depth"] = zw
    if rng.random() < 0.3:
        water["unit_weight"] = 10.0
    return water


def systematic(index, rng):
    """El `index`-ésimo caso: estratos, agua, empotramiento, resistencia y filas cíclicos; los valores, al azar."""
    n_strata = 1 + index % 4
    kind = WATER_KINDS[index % 6]
    embedment_kind = EMBEDMENT_KINDS[(index // 2) % 4]
    undrained = (index // 3) % 2 == 1
    shear_kind = ("document", "param", "param_over_document")[(index // 4) % 3]
    coefficient = COEFFICIENTS[index % 3]
    n_rows = 1 + (index // 5) % 3
    h = r3(rng.uniform(6.0, 13.0))
    tops = [0.0]
    while len(tops) < n_strata:
        t = r3(rng.uniform(1.0, h * 1.3))  # un estrato puede empezar bajo el sello
        if all(abs(t - u) > 0.6 for u in tops):
            tops.append(t)
        tops.sort()
    strata, cu_count = [], 0
    for i, top in enumerate(tops):
        g = r3(rng.uniform(16.0, 20.0))
        stratum = {"name": f"e{i + 1}", "top_depth": top, "unit_weight": g, "unit_weight_sat": r3(g + rng.uniform(0.8, 3.0)),
                   "friction_angle": r3(rng.uniform(26.0, 41.0))}
        if (i % 2 == 0 and undrained) or (not undrained and i == 0 and index % 5 == 0):  # drenada con c_u presente: se ignora
            stratum["undrained_strength"] = r3(rng.uniform(25.0, 120.0))
            cu_count += 1
        strata.append(stratum)
    surcharge = {"pressure": r3(rng.uniform(5.0, 60.0)), "coefficient": {"ka": "ka", "k0": "k0", "number": r3(rng.uniform(0.25, 0.65))}[coefficient]}
    while True:
        rows = sorted(r3(rng.uniform(0.6, h - 1.0)) for _ in range(n_rows))
        if all(b - a > 0.8 for a, b in zip(rows, rows[1:])):
            break
    wall_extra, params = {}, {}
    shear = r3(rng.uniform(150.0, 900.0))
    if shear_kind == "document":
        wall_extra["shear_capacity"] = shear
    elif shear_kind == "param":
        params["shear_capacity"] = shear
    else:
        wall_extra["shear_capacity"] = r3(shear * 0.5)
        params["shear_capacity"] = shear
    emb = r3(rng.uniform(1.0, 7.0))
    if embedment_kind == "document":
        wall_extra["embedment"] = {"method": "given", "depth": emb}
    elif embedment_kind == "param":
        params["embedment"] = emb
    elif embedment_kind == "param_over_document":
        wall_extra["embedment"] = {"method": "given", "depth": r3(emb + 2.0)}
        params["embedment"] = emb
    if undrained and cu_count:
        params["strength"] = "undrained"
    tags = {"strata": n_strata, "water": kind, "embedment": embedment_kind, "shear": shear_kind, "rows": n_rows,
            "strength": params.get("strength", "drained"), "coefficient": coefficient, "undrained_strata": cu_count}
    doc = document(f"puente-{index + 1:02d}", h, strata, water_for(kind, h, rng), surcharge, rows, CONSTRUCTIONS[index % 3], wall_extra)
    return doc, params, tags


def base_strata():
    return [{"name": "relleno", "top_depth": 0.0, "unit_weight": 17.8, "unit_weight_sat": 19.8, "friction_angle": 29.0},
            {"name": "arena", "top_depth": 3.0, "unit_weight": 19.0, "unit_weight_sat": 20.5, "friction_angle": 34.0, "undrained_strength": 70.0},
            {"name": "grava", "top_depth": 9.0, "unit_weight": 20.0, "unit_weight_sat": 21.5, "friction_angle": 38.0}]


# MB3-E18-1: las referencias a la tabla 6 de los casos nuevos.
SAND_MEDIUM = {"table": "fhwa_table_6", "soil": "sand", "density": "medium_dense"}
GRAVEL_DENSE = {"table": "fhwa_table_6", "soil": "sand_and_gravel", "density": "dense", "spt_n": 35}


def table6_bond(ref, spt_n=None):
    """El `bond` común con la tabla 6 como `ultimate_transfer` (con `spt_n` si se pide)."""
    return {"ultimate_transfer": {**ref, **({"spt_n": spt_n} if spt_n is not None else {})}, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 60.0,
            "length_step": 0.5}


def with_row_bond(doc, index, bond):
    """El documento con `bond` en la fila `index` (una fila que trae su propio `ultimate_transfer`)."""
    doc["anchors"]["rows"][index]["bond"] = bond
    return doc


def edges():
    """Bordes con valores a mano: `(documento, params, etiquetas)`."""
    ss = base_strata
    q = {"pressure": 25.0, "coefficient": "ka"}
    cases = [
        ("napa en la superficie", document("borde-01", 8.0, ss(), {"table_depth": 0.0}, q, [1.5, 5.0], "diaphragm",
                                           {"shear_capacity": 400.0}), {}, {"water": "surface"}),
        ("contacto en el sello", document("borde-02", 8.0, [ss()[0], {**ss()[1], "top_depth": 8.0}, {**ss()[2], "top_depth": 12.0}], "none",
                                          q, [1.5, 5.5], "diaphragm", {"shear_capacity": 400.0}), {}, {"water": "none"}),
        ("estrato bajo el fondo del modelo", document("borde-03", 8.0, [ss()[0], ss()[1], {**ss()[2], "top_depth": 40.0}], "none", q,
                                                      [2.0], "sheet_pile", {"shear_capacity": 300.0}), {}, {"water": "none"}),
        ("by_stratum con contactos cruzados por el bulbo", document(
            "borde-04", 8.0, [{**s, "bond_ultimate_transfer": t} for s, t in zip([ss()[0], {**ss()[1], "top_depth": 5.0}, {**ss()[2], "top_depth": 9.0}],
                                                                                  (60.0, 120.0, 200.0))], "none", q, [1.5, 5.5], "diaphragm",
            {"shear_capacity": 500.0}, anchors_block([1.5, 5.5], {"by_stratum": True, "factor_of_safety": 2.0, "min_length": 4.5,
                                                                  "max_length": 40.0, "length_step": 0.5}, [40.0, 35.0])), {}, {"water": "none"}),
        ("bond_basis ultimate", document("borde-05", 8.0, ss(), {"table_depth": 2.5}, q, [1.5, 5.5], "diaphragm",
                                         {"shear_capacity": 500.0}), {"bond_basis": "ultimate"}, {"water": "dewatered"}),
        ("extent, search, methods y slices", document("borde-06", 8.0, ss(), {"table_depth": 2.5, "excavation_depth": 5.0}, q, [1.5, 5.5],
                                                      "diaphragm", {"shear_capacity": 500.0}),
         {"extent": {"back": 40.0, "front": 12.0, "below": 6.0}, "search": {"n_entry": 12, "n_exit": 12, "n_radius": 6, "refine": False},
          "methods": ["bishop", "spencer"], "slices": 30}, {"water": "partial"}),
        ("material_overrides por nombre y lado", document("borde-07", 8.0, ss(), {"table_depth": 2.5}, q, [1.5, 5.5], "diaphragm",
                                                           {"shear_capacity": 500.0}),
         {"material_overrides": {"grava": {"cohesion": 60.0}, "arena": {"delante": {"friction_angle": 36.0}},
                                 "relleno": {"detras": {"model": "shansep", "cohesion": None, "friction_angle": None,
                                                        "shansep": {"ratio": 0.25, "exponent": 0.85, "ocr": 1.0}}}}}, {"water": "dewatered"}),
        ("no drenada, agua a igual nivel y empotramiento por parámetro", document(
            "borde-08", 9.0, ss(), {"table_depth": 3.0, "excavation_depth": 3.0}, q, [2.0, 6.0], "diaphragm", {"shear_capacity": 650.0}),
         {"strength": "undrained", "embedment": 3.5}, {"water": "equal"}),
        ("bulbo en un estrato sin adherencia", document(
            "borde-09", 8.0, [{**ss()[0], "bond_allowed": False}, {**ss()[1], "top_depth": 5.0}, {**ss()[2], "top_depth": 9.0}], "none", q,
            [1.5, 5.5], "diaphragm", {"shear_capacity": 500.0}, anchors_block([1.5, 5.5], None, [40.0, 35.0])), {}, {"water": "none"}),
        ("fila no factible con allow_infeasible", document(
            "borde-10", 8.0, ss(), "none", q, [1.5, 5.5], "diaphragm", {"shear_capacity": 500.0},
            anchors_block([1.5, 5.5], {"ultimate_transfer": 5.0, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 25.0,
                                       "length_step": 0.5})), {"allow_infeasible": True}, {"water": "none"}),
        ("un solo estrato, napa parcial y sin sobrecarga", document(
            "borde-11", 7.0, [ss()[1] | {"top_depth": 0.0}], {"table_depth": 1.5, "excavation_depth": 4.0}, None, [3.0], "sheet_pile",
            {"shear_capacity": 350.0, "embedment": {"method": "none"}}), {}, {"water": "partial"}),
        # MB3-E18-1: la tabla 6 de FHWA como `ultimate_transfer` (común, de la fila y con `bond_basis`): el puente la resuelve como `_table6`.
        ("tabla 6 común, con N del SPT", document("borde-12", 8.0, ss(), {"table_depth": 2.5}, q, [1.5, 5.5], "diaphragm", {"shear_capacity": 500.0},
                                              anchors_block([1.5, 5.5], table6_bond(SAND_MEDIUM, spt_n=20))), {}, {"water": "dewatered"}),
        ("tabla 6 de una fila y un número en la otra", with_row_bond(
            document("borde-13", 8.0, ss(), "none", q, [1.5, 5.5], "diaphragm", {"shear_capacity": 500.0}), 0, {"ultimate_transfer": GRAVEL_DENSE}),
         {}, {"water": "none"}),
        ("tabla 6 común con bond_basis ultimate", document("borde-14", 8.0, ss(), {"table_depth": 2.5}, q, [1.5, 5.5], "diaphragm", {"shear_capacity": 500.0},
                                                          anchors_block([1.5, 5.5], table6_bond(SAND_MEDIUM))), {"bond_basis": "ultimate"}, {"water": "dewatered"}),
    ]
    return [(doc, params, {"note": note, "strata": len(doc["ground"]["strata"]), "rows": len(doc["anchors"]["rows"]),
                           "embedment": "param" if "embedment" in params else
                           "legacy_object" if doc["wall"].get("embedment") == {"method": "none"} else "absent",
                           "shear": "document", "strength": params.get("strength", "drained"), "coefficient": "edge", **extra})
            for note, doc, params, extra in cases]


# ------------------------------------------------------------------------------------------ el informe, el talud y los errores
def find_ogs(arg):
    for cand in (arg, os.environ.get("OGS_BIN"), str(REPO / "target" / "release" / "ogs")):
        if cand and os.path.isfile(cand):
            return cand
    raise SystemExit("no se encontró el CLI «ogs»: --ogs, OGS_BIN o target/release/ogs")


def case_input(ogs, doc, params, tags):
    """La entrada de un caso: el documento, los parámetros y el informe de `ogs wall` (sobre `wall_document(doc)`)."""
    report = B.run_ogs(ogs, "wall", B.wall_document(doc))
    if not all(r.get("feasible", True) for r in report["rows"]):
        params = {**params, "allow_infeasible": True}
    return {"id": doc["meta"]["id"], "tags": tags, "input": doc, "params": params, "report": report}


def with_methods_tuple(params):
    """Los parámetros de `slope_from_wall` guardados en JSON (`methods` es una lista) como los recibe el puente."""
    return {**params, **({"methods": tuple(params["methods"])} if "methods" in params else {})}


def build_case(entry):
    """El caso del fixture (entrada + talud) a partir de la entrada guardada: no usa el motor."""
    slope = B.slope_from_wall(entry["input"], entry["report"], **with_methods_tuple(entry["params"]))
    return {"id": entry["id"], "tags": entry["tags"], "input": entry["input"], "params": entry["params"],
            "report": entry["report"], "slope": slope}


def error_cases():
    """Entradas que el puente rechaza: `(id, documento, parámetros, documento del informe)`; el informe es el de ese último."""
    ss = base_strata
    good = document("error-base", 8.0, ss(), {"table_depth": 2.5}, {"pressure": 25.0, "coefficient": "ka"}, [1.5, 5.5], "diaphragm",
                    {"shear_capacity": 500.0})

    def edit(fn):
        d = json.loads(json.dumps(good))
        fn(d)
        return d

    infeasible = document("error-infeasible", 8.0, ss(), "none", None, [1.5, 5.5], "diaphragm", {"shear_capacity": 500.0},
                          anchors_block([1.5, 5.5], {"ultimate_transfer": 5.0, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 25.0,
                                                     "length_step": 0.5}))
    no_cu = edit(lambda d: [s.pop("undrained_strength", None) for s in d["ground"]["strata"]])
    return [
        ("sin_capacidad_de_corte", edit(lambda d: d["wall"].pop("shear_capacity")), {}, None),
        ("empotramiento_del_documento_negativo", edit(lambda d: d["wall"].update(embedment={"method": "given", "depth": -1.0})), {}, good),
        ("empotramiento_del_documento_sin_profundidad", edit(lambda d: d["wall"].update(embedment={"method": "given"})), {}, good),
        ("empotramiento_del_documento_numero_suelto", edit(lambda d: d["wall"].update(embedment=4.0)), {}, good),
        ("capacidad_de_corte_del_documento_cero", edit(lambda d: d["wall"].update(shear_capacity=0.0)), {}, good),
        ("parametro_embedment_negativo", good, {"embedment": -0.5}, None),
        ("parametro_shear_capacity_negativo", good, {"shear_capacity": -3.0}, None),
        ("strength_invalida", good, {"strength": "otra"}, None),
        ("undrained_sin_c_u", no_cu, {"strength": "undrained"}, None),
        ("c_u_cero", edit(lambda d: d["ground"]["strata"][1].update(undrained_strength=0.0)), {}, good),
        ("fila_no_factible", infeasible, {}, None),
        ("extent_no_cubre_los_anclajes", good, {"extent": {"back": 5.0}}, None),
        ("material_overrides_sin_estrato", good, {"material_overrides": {"nube": {"cohesion": 1.0}}}, None),
        ("documento_con_c_prima", edit(lambda d: d["ground"]["strata"][0].update(cohesion=5.0)), {}, good),
    ] + table6_errors()


def table6_errors():
    """MB3-E18-1: los errores de `_table6` en la ruta común y en la de la fila; el informe es el de un documento válido con tabla 6 (común y de la fila)."""
    ok = with_row_bond(document("error-base-t6", 8.0, base_strata(), {"table_depth": 2.5}, {"pressure": 25.0, "coefficient": "ka"}, [1.5, 5.5], "diaphragm",
                                {"shear_capacity": 500.0}, anchors_block([1.5, 5.5], table6_bond(SAND_MEDIUM))), 1, {"ultimate_transfer": GRAVEL_DENSE})

    def edit(fn):
        d = json.loads(json.dumps(ok))
        fn(d)
        return d

    def common(**ref):
        return edit(lambda d: d["anchors"]["bond"].update(ultimate_transfer=ref))

    def row(index, **ref):
        return edit(lambda d: d["anchors"]["rows"][index].update(bond={"ultimate_transfer": ref}))

    return [
        ("tabla_6_comun_tabla_invalida", common(table="otra", soil="sand", density="medium_dense"), {}, ok),
        ("tabla_6_comun_combinacion_invalida", common(table="fhwa_table_6", soil="sand", density="stiff"), {}, ok),
        ("tabla_6_comun_sin_suelo", common(table="fhwa_table_6", density="loose"), {}, ok),
        ("tabla_6_comun_spt_n_no_entero", common(table="fhwa_table_6", soil="sand", density="dense", spt_n=12.5), {}, ok),
        ("tabla_6_comun_spt_n_no_numero", common(table="fhwa_table_6", soil="sand", density="dense", spt_n="doce"), {}, ok),
        ("tabla_6_fila_tabla_invalida", row(1, table="otra", soil="sand", density="dense"), {}, ok),
        ("tabla_6_fila_combinacion_invalida", row(0, table="fhwa_table_6", soil="silt_clay_low_plasticity", density="dense"), {}, ok),
        ("tabla_6_fila_spt_n_no_entero", row(1, table="fhwa_table_6", soil="sand", density="dense", spt_n=30.5), {}, ok),
    ]


def error_input(ogs, case_id, doc, params, report_doc):
    """La entrada de un caso de error: el informe es el de `report_doc` (o el del propio documento) sobre `wall_document`."""
    report = B.run_ogs(ogs, "wall", B.wall_document(report_doc or doc))
    return {"id": case_id, "input": doc, "params": params, "report": report}


def build_error(entry):
    """El error que da el puente con la entrada guardada: clase y texto exactos."""
    try:
        B.slope_from_wall(entry["input"], entry["report"], **with_methods_tuple(entry["params"]))
    except (B.BridgeError, B.ModelError) as err:
        return {**entry, "error": type(err).__name__, "message": str(err)}
    raise SystemExit(f"{entry['id']}: el puente debía rechazar la entrada")


# ------------------------------------------------------------------------------------------ required_shear con curvas sintéticas
class FakeEngine:
    """Reemplaza `run_ogs` para `ogs analyze`: FS por método en función del cortante F de la `sheet_pile` y las curvas de datos.

    Una curva es `{a, b, cap?, converges?}`: FS(F) = mín(a + F / b, cap); sin convergencia no hay FS. Guarda `(F, métodos)`.
    """

    def __init__(self, curves):
        self.curves, self.calls = curves, []

    def fs(self, method, force):
        c = self.curves[method]
        if not c.get("converges", True):
            return None
        value = c["a"] + force / c["b"]
        return value if c.get("cap") is None else min(value, c["cap"])

    def __call__(self, ogs_bin, verb, document, timeout=600):
        assert verb == "analyze"
        force = document["reinforcements"][0]["force"]
        names = list(document["analysis"]["methods"])
        self.calls.append([force, names])
        results = []
        for name in names:
            fs = self.fs(name, force)
            results.append({"method": name, "fos": fs, "status": "converged" if fs is not None else "not_converged"})
        return {"results": results}


def curves(bishop=(0.5, 100.0), spencer=(0.6, 130.0), mp=(0.55, 120.0), mods=None):
    out = {"bishop": {"a": bishop[0], "b": bishop[1]}, "spencer": {"a": spencer[0], "b": spencer[1]},
           "morgenstern_price": {"a": mp[0], "b": mp[1]}}
    for name, spec in (mods or {}).items():
        out[name].update(spec)
    return out


REQUIRED_SHEAR_CASES = (
    ("spencer_gobierna", curves(), {}), ("bishop_gobierna", curves(spencer=(0.7, 80.0), mp=(0.6, 70.0)), {}),
    ("ya_cumple", curves(bishop=(2.0, 1e9), spencer=(2.0, 1e9), mp=(2.0, 1e9)), {}),
    ("bishop_cumple_sin_muro_y_spencer_no", curves(bishop=(2.0, 1e9)), {}),
    ("un_metodo_no_converge", curves(mods={"spencer": {"converges": False}}), {}),
    ("meseta_en_la_fase_1", curves(mods={"bishop": {"cap": 1.2}}), {"f_max": 1000.0}),
    ("meseta_en_la_fase_2", curves(mods={"spencer": {"cap": 1.25}}), {"f_max": 1000.0}),
    ("solo_bishop", curves(), {"methods": ["bishop"]}),
    ("objetivo_y_tolerancia", curves(), {"fs_target": 1.45, "tol": 0.25, "start": 50.0}),
    # MB3-E8 D-3 (H-P3): Bishop no converge en ningún F de la fase 1; ese F se repite con los tres métodos y rige la fase 1.
    ("bishop_no_converge_en_la_fase_1", curves(mods={"bishop": {"converges": False}}), {}),
)


def required_shear_inputs():
    """La entrada de cada caso de `required_shear`: las curvas, el objetivo y las opciones (guardadas en el fixture)."""
    out = []
    for case_id, cv, opts in REQUIRED_SHEAR_CASES:
        opts = dict(opts)
        target = opts.pop("fs_target", 1.3)
        out.append({"id": case_id, "curves": cv, "fs_target": target, "options": opts})
    return out


def build_required_shear(entries, doc, report):
    """Las llamadas y el resultado de `required_shear` con las curvas guardadas: no usa el motor (`FakeEngine`)."""
    out = []
    for entry in entries:
        engine = FakeEngine(entry["curves"])
        opts = entry["options"]
        kwargs = with_methods_tuple(opts)
        real = B.run_ogs
        setattr(B, "run_ogs", engine)  # `required_shear` llama a `run_ogs` del módulo
        try:
            res = B.required_shear(doc, entry["fs_target"], sys.executable, report=report, **kwargs)
        finally:
            setattr(B, "run_ogs", real)
        keep = ("status", "shear", "fs", "lo", "hi", "tol", "evaluations", "evaluations_by_phase", "methods", "not_converged")
        trace = [{k: t[k] for k in ("shear", "fs", "phase", "methods", "not_converged")} for t in res["trace"]]
        out.append({"id": entry["id"], "curves": entry["curves"], "fs_target": entry["fs_target"], "options": opts,
                    "calls": engine.calls, "expected": {**{k: res[k] for k in keep}, "trace": trace}})
    return out


def engine_inputs(ogs):
    """Las entradas que sí necesitan el motor: los informes de `ogs wall`. `{"cases", "errors", "required_shear"}`."""
    rng = random.Random(SEED)
    items = [systematic(i, rng) for i in range(N_RANDOM)] + edges()
    return {"cases": [case_input(ogs, doc, params, tags) for doc, params, tags in items],
            "errors": [error_input(ogs, *e) for e in error_cases()],
            "required_shear": required_shear_inputs()}


def stored_inputs(fixture):
    """Las entradas guardadas en un fixture ya escrito: es lo único que `derive` necesita (sin motor)."""
    keep = ("id", "tags", "input", "params", "report")
    return {"cases": [{k: c[k] for k in keep} for c in fixture["cases"]],
            "errors": [{k: e[k] for k in ("id", "input", "params", "report")} for e in fixture["errors"]],
            "required_shear": [{k: r[k] for k in ("id", "curves", "fs_target", "options")} for r in fixture["required_shear"]]}


def derive(raw):
    """El fixture completo desde sus entradas (documentos, parámetros e informes): taludes, errores y `required_shear`."""
    cases = [build_case(entry) for entry in raw["cases"]]
    first = cases[0]
    return {"seed": SEED, "source": "verification/wall/prototypes/mb3_bridge_proto.py", "engine": first["report"]["engine"],
            "tolerance": {"relative": 1e-9, "note": "números del talud con 1e-9 de tolerancia relativa; el resto, exacto"},
            "cases": cases, "errors": [build_error(e) for e in raw["errors"]],
            "required_shear": build_required_shear(raw["required_shear"], first["input"], first["report"])}


def render(fixture):
    return json.dumps(fixture, indent=1, ensure_ascii=False, allow_nan=False) + "\n"


def build(ogs):
    return derive(engine_inputs(ogs))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Fixture de paridad del puente MB3-D (documentos 0.3, informe y talud 0.10).")
    parser.add_argument("--out", default=str(OUT_DEFAULT), metavar="RUTA", help="archivo JSON a escribir")
    parser.add_argument("--ogs", default=None, metavar="CLI", help="el CLI ogs (por omisión OGS_BIN o target/release/ogs)")
    parser.add_argument("--from-fixture", action="store_true",
                        help="no usa el motor: regenera desde los documentos, parámetros e informes guardados en --out")
    args = parser.parse_args(argv)
    if args.from_fixture:
        fixture = derive(stored_inputs(json.loads(Path(args.out).read_text(encoding="utf-8"))))
    else:
        fixture = build(find_ogs(args.ogs))
    Path(args.out).write_text(render(fixture), encoding="utf-8")
    cases = fixture["cases"]
    print(f"{len(cases)} documentos, {len(fixture['errors'])} errores, {len(fixture['required_shear'])} casos de required_shear; semilla {SEED}")
    for key in ("strata", "water", "embedment", "shear", "strength", "rows"):
        print(f"  {key}: {sorted({str(c['tags'][key]) for c in cases})}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
