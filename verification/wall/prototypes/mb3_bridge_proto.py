#!/usr/bin/env python3
"""Prototipo MB3-D0b: del muro continuo anclado 0.3 y su informe al `.ogs.json` 0.10 de la estabilidad global.

Solo biblioteca estándar (el CLI `ogs` se llama como proceso). No es el motor: es la especificación ejecutable del puente
de MB3-D (§D del contrato `briefs/11_CONTRATOS_MB3.md`), que sucede al puente 0.9 de `apps/web/src/bridge/wallToSlope.ts`.

Qué arma `slope_from_wall(doc, report)`:
  - una región por estrato a cada lado del muro (detrás hasta la superficie; delante desde el sello);
  - el agua: el nivel del lado excavado es la línea por defecto (`water.piezometric_line`, la única que embalsa agua sobre el
    sello) y la napa de atrás, si está a otro nivel, va en `water.piezometrics[]` y la usan los materiales de atrás;
  - los anclajes activos con su carga de diseño, su tramo libre y su bulbo, tomados de las filas del informe;
  - el muro como `sheet_pile` con su capacidad de corte.
Y `required_shear(...)`: la bisección del cortante del muro que da un FS objetivo con `ogs analyze`.

Ejes (los del puente 0.9): la cara expuesta del muro está en x = 0, el terreno retenido a la izquierda (x < 0) y la
excavación a la derecha; la cota 0 es el sello (el fondo de la excavación) y la superficie retenida está en y = H. Una
profundidad `z` desde el terreno retenido es la cota y = H − z.
"""
from __future__ import annotations

import importlib.util
import json
import math
import os
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

_HERE = Path(__file__).resolve().parent


def _load_proto():
    spec = importlib.util.spec_from_file_location("mb3_proto", _HERE / "mb3_proto.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


PROTO = _load_proto()
ModelError = PROTO.ModelError  # el error de un documento 0.3 inválido: `slope_from_wall` lo deja pasar

# Dovelas y malla de la búsqueda (las del puente 0.9: `SLICES` y `SEARCH_GRID` de wallToSlope.ts).
SLICES = 50
SEARCH_GRID = 30
METHODS = ("bishop", "spencer", "morgenstern_price")
# Separación de la entrada detrás de la cara del muro y de la salida delante de ella, m (`ENTRY_MARGIN` y `EXIT_MARGIN`).
ENTRY_MARGIN = 0.5
EXIT_MARGIN = 0.1
BACK_WATER = "napa-detras"  # id de la piezométrica de la napa de atrás, si está a otro nivel que el lado excavado
BOTTOM_MIN = 5.0  # el modelo baja bajo el pie del muro lo mayor entre H y este valor, m


NOTE = ("Talud creado desde un muro continuo anclado (.ogw.json 0.3) para revisar su estabilidad global con el motor de "
        "taludes, sin cambiar el muro. El muro es una sheet_pile pasiva con una fuerza de corte dada (el talud no la calcula) y "
        "los anclajes son refuerzos activos con la carga de diseño del informe. No reemplaza el diseño estructural del muro "
        "ni la capacidad de soporte.")


class BridgeError(ValueError):
    """El puente no puede armar el talud (datos que faltan o diseño no factible)."""


def clean(v):
    """Redondea a 6 decimales: quita el ruido de coma flotante de las diferencias de cotas (como `clean` del puente 0.9)."""
    return round(float(v), 6) + 0.0


def _rect(x0, x1, y0, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def _water(doc, m, x_l, x_r):
    """El agua del talud: `{"split", "back", "block"}`, o `None` si el documento no tiene agua (E6 D-3).

    El nivel del lado excavado `z_e` (`excavation_depth`; por omisión el sello, y = 0) es **la línea por defecto**
    (`water.piezometric_line`): es la única que crea agua embalsada (A3), así que el agua sobre el sello cuenta, como en el
    agua neta de A. Los materiales sin `piezometric` la usan: los de delante, y todos si hay un solo nivel.
    Si la napa de atrás `z_w` está a otro nivel, va en `water.piezometrics[]` como `napa-detras` y la usan los materiales de
    atrás (`split`; `back` es su id). Con `z_w ≥ H` no hay agua sobre la altura excavada y el prototipo (`normalize`) descarta
    la napa, pero bajo el sello sigue ahí: una sola línea, la de por defecto, a la misma cota a ambos lados. Con `z_w = z_e`
    también es una sola línea.
    """
    raw = doc.get("ground", {}).get("water")
    if raw in (None, "none"):
        return None
    h, z_w = m["h"], float(raw["table_depth"])
    z_e = m["ze"] if m["zw"] is not None else z_w
    y_back, y_front = clean(h - z_w), clean(h - z_e)
    split = abs(y_back - y_front) > 1e-9

    def line(y):
        return [[x_l, y], [x_r, y]]

    block = {"unit_weight": m["gw"], "piezometric_line": line(y_front)}
    if split:
        block["piezometrics"] = [{"id": BACK_WATER, "line": line(y_back)}]
    return {"split": split, "back": BACK_WATER, "block": block}


def _report_rows(report, m):
    """Las filas de anclajes del informe: `rows` en el de `ogs wall` y `design.rows` en el de `mb3_proto.analyze`."""
    rows = report.get("rows") if isinstance(report, dict) else None
    if rows is None and isinstance(report, dict) and isinstance(report.get("design"), dict):
        rows = report["design"].get("rows")
    if not isinstance(rows, list):
        raise BridgeError("report: el informe no trae las filas de anclajes (\"rows\" o \"design.rows\")")
    if len(rows) != len(m["rows"]):
        raise BridgeError(f"report: trae {len(rows)} filas y el documento {len(m['rows'])}: no es el informe de este muro")
    for i, (r, d) in enumerate(zip(rows, m["rows"])):
        if abs(r["depth"] - d["depth"]) > 1e-9:
            raise BridgeError(f"report: la fila {i + 1} está a {r['depth']} m y el documento la pone a {d['depth']} m")
    return rows


def _anchors(m, rows, h, bond_basis, allow_infeasible):
    """Los anclajes activos del talud, `(reinforcements, alcance, notas)`.

    Cabeza en la cara del muro (x = 0, y = H − z), hacia el terreno retenido (x < 0) y hacia abajo en θ. Largo = tramo libre
    + bulbo del informe. `tensile_capacity` y `end1_capacity` son la carga de diseño; el arrancamiento es `bond` con la
    transferencia **admisible** (q_u / FS, el criterio del puente 0.9) sobre el bulbo. Con `by_stratum` (q_u distinta por
    estrato) la adherencia es `DL / L_b,req`: la media que la carga exige, que da la misma capacidad total que la suma por
    estrato y funciona con la tabla 6 de FHWA sin leerla. Con `bond_basis="ultimate"` se multiplica por el FS de la fila.
    """
    if bond_basis not in ("allowable", "ultimate"):
        raise BridgeError('bond_basis: debe ser "allowable" o "ultimate"')
    out, notes, reach = [], [], 0.0
    for i, (r, d) in enumerate(zip(rows, m["rows"])):
        if not r.get("feasible", True) and not allow_infeasible:
            raise BridgeError(f"anchors.rows[{i}]: el muro no es factible ({', '.join(r.get('reasons') or ['sin causa'])}): "
                              "corríjalo en el muro o pase allow_infeasible=True")
        th = math.radians(r["inclination"])
        length = r["anchor_length"]
        head_y = clean(h - r["depth"])
        dl = r["design_load"]
        strength = dl / r["bond_required"] if r["bond_required"] > 0.0 else 0.0
        if bond_basis == "ultimate":
            strength *= d["fs"]
        tip = [clean(-length * math.cos(th)), clean(head_y - length * math.sin(th))]
        reach = max(reach, -tip[0])
        out.append({"type": "anchor", "id": f"A{i + 1}", "application": "active", "x1": 0.0, "y1": head_y, "x2": tip[0],
                    "y2": tip[1], "tensile_capacity": dl, "end1_capacity": dl, "spacing": r["spacing"], "direction": "axial",
                    "pullout": {"model": "bond", "strength": strength, "bonded_length": min(r["bond_length"], length)}})
        weak = (r.get("bulb") or {}).get("weak_length", 0.0)
        if weak > 0.0:
            notes.append(f"bond_in_weak_stratum: el bulbo del anclaje A{i + 1} pasa {weak:.2f} m por estratos sin adherencia permitida")
    return out, reach, notes


def _wall(h, embedment, shear):
    """El muro: una `sheet_pile` vertical (fuerza de corte constante por metro de muro) de la coronación al pie, pasiva."""
    return {"type": "sheet_pile", "id": "muro", "application": "passive", "x1": 0.0, "y1": clean(h), "x2": 0.0,
            "y2": clean(-embedment), "force": shear, "direction": "angle", "angle": 0.0}


SIDES = ("detras", "delante")


def _is_number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


EMBEDMENT_METHODS = ("none", "given")


def wall_document(doc):
    """El documento 0.3 que se le pasa al motor (`ogs wall`): el punto único de «lo que entiende el motor» (E6 D-1, E7).

    Desde MB3-D1 el motor admite `wall.embedment = {method: "given", depth}`, `wall.shear_capacity` y
    `ground.strata[].undrained_strength`, y con `basal` exige `undrained_strength` en los estratos que cruza el mecanismo de
    fondo; por eso no se quita ni se cambia nada. Devuelve el documento tal cual, como copia superficial (la raíz es nueva; lo
    demás se comparte): no modifica `doc`. Un documento que no es un objeto se devuelve igual, y el motor lo juzga con su
    mensaje. Todo documento pasa por aquí antes de llegar a `ogs wall`, para que un cambio futuro del contrato con el motor
    viva en un solo lugar.
    """
    if not isinstance(doc, dict):
        return doc
    return dict(doc)


def _engine_view(doc):
    """`wall_document(doc)` para `PROTO.normalize`, que lee `wall.embedment.method`: un `wall.embedment` que no es un objeto no
    llega (lo rechaza `_wall_fields` con su mensaje, después de `normalize`, como el resto de los campos del puente)."""
    view = wall_document(doc)
    if isinstance(view, dict) and isinstance(view.get("wall"), dict) and not isinstance(view["wall"].get("embedment", {}), dict):
        view = {**view, "wall": {k: v for k, v in view["wall"].items() if k != "embedment"}}
    return view


def _undrained(doc, strength):
    """Los c_u por estrato (en el orden del documento) que usa `strength`: `[None, …]` si es `"drained"` o el estrato no trae c_u."""
    if strength not in ("drained", "undrained") or not isinstance(strength, str):
        raise BridgeError('strength: debe ser "drained" o "undrained"')
    out = []
    for i, s in enumerate(doc["ground"]["strata"]):
        cu = s.get("undrained_strength")
        if "undrained_strength" in s and not (_is_number(cu) and cu > 0.0):
            raise BridgeError(f"ground.strata[{i}].undrained_strength: debe ser un número finito > 0 (kPa)")
        out.append(cu if strength == "undrained" else None)
    if strength == "undrained" and all(c is None for c in out):
        raise BridgeError('strength: "undrained" pide al menos un estrato con undrained_strength (c_u); '
                          "ninguno lo trae y el talud saldría drenado")
    return out


def _embedment_of(wall):
    """El largo del muro bajo el sello que dice `wall.embedment` de la 0.3 (E7), `None` si no lo dice: ausente o `{method: "none"}`."""
    emb = wall.get("embedment")
    if emb is None:
        return None
    if not isinstance(emb, dict):
        raise BridgeError("wall.embedment: debe ser un objeto ({\"method\": \"none\"} o {\"method\": \"given\", \"depth\": m})")
    method = emb.get("method", "none")
    if method not in EMBEDMENT_METHODS:
        raise BridgeError('wall.embedment.method: la 0.3 admite "none" y "given" (el empotramiento no se verifica)')
    if method == "none":
        return None
    depth = emb.get("depth")
    if not (_is_number(depth) and depth >= 0.0):
        raise BridgeError("wall.embedment.depth: debe ser un número finito ≥ 0 (m bajo el sello)")
    return depth


def _wall_fields(doc):
    """`(embedment, shear_capacity)` del documento (`None` si no están) ya validados: E6 D-1 y E7."""
    wall = doc.get("wall", {})
    embedment, shear = _embedment_of(wall), wall.get("shear_capacity")
    if "shear_capacity" in wall and not (_is_number(shear) and shear > 0.0):
        raise BridgeError("wall.shear_capacity: debe ser un número finito > 0 (kN por metro de muro)")
    return embedment, shear


def _overrides(m, material_overrides):
    """Normaliza `material_overrides` a `{(índice de estrato, lado): {campo: valor}}`, con error si algo no existe."""
    out = {}
    names = [s["name"] for s in m["strata"]]
    for key, value in (material_overrides or {}).items():
        if isinstance(key, int) and not isinstance(key, bool) and 0 <= key < len(names):
            idx = key
        elif isinstance(key, str) and names.count(key) == 1:
            idx = names.index(key)
        else:
            raise BridgeError(f"material_overrides: {key!r} no es un estrato (índice 0–{len(names) - 1} o nombre único)")
        if not isinstance(value, dict):
            raise BridgeError(f"material_overrides[{key!r}]: debe ser un objeto de campos")
        for field, v in value.items():
            if field in SIDES:
                if not isinstance(v, dict):
                    raise BridgeError(f"material_overrides[{key!r}].{field}: debe ser un objeto de campos")
                out.setdefault((idx, field), {}).update(v)
            else:
                for side in SIDES:
                    out.setdefault((idx, side), {}).setdefault(field, v)
    return out


def _extent(extent, h, embedment, reach):
    """Extensión del modelo: `(atrás, delante, bajo el sello)` en m. Por omisión la del puente 0.9 (`xL`, `xR` y `yB` de wallToSlope.ts)."""
    given = dict(extent or {})
    unknown = sorted(set(given) - {"back", "front", "below"})
    if unknown:
        raise BridgeError(f"extent: campo desconocido {unknown[0]!r} (back, front, below)")
    for key, v in given.items():
        if not (isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and v > 0.0):
            raise BridgeError(f"extent.{key}: debe ser un número finito > 0")
    back = given.get("back", clean(max(3.0 * (h + embedment), reach + 5.0, 10.0)))
    if back <= reach:
        raise BridgeError(f"extent.back: {back:g} m no cubre el alcance de los anclajes ({reach:.2f} m)")
    return float(back), float(given.get("front", max(2.0 * (h + embedment), 10.0))), float(
        given.get("below", embedment + max(h, BOTTOM_MIN)))


def slope_from_wall(doc, report, *, embedment=None, shear_capacity=None, methods=METHODS, slices=SLICES, search=None,
                    bond_basis="allowable", allow_infeasible=False, extent=None, material_overrides=None,
                    strength="drained"):
    """Talud `.ogs.json` 0.10 de la estabilidad global de un muro `anchored_wall` 0.3.

    `doc` es el documento 0.3 y `report` el informe de `ogs wall` (o el de `mb3_proto.analyze`).
    `embedment` es el empotramiento bajo el sello, m. El parámetro explícito manda sobre `wall.embedment` del documento (E7:
    `{method: "given", depth}`, con depth ≥ 0; `{method: "none"}` vale 0 y un número suelto es `BridgeError`, «debe ser un
    objeto»); sin ninguno es 0 (la 0.3 no lo verifica: `embedment_not_checked`).
    `search` reemplaza campos de la búsqueda circular (`n_entry`, `n_exit`, `n_radius`, `max_radius_factor`, `refine`).
    `shear_capacity` es la fuerza de corte del muro (kN por metro de muro), un dato que el talud no calcula. El parámetro
    explícito manda sobre `wall.shear_capacity` del documento (> 0). **Sin ninguna, `BridgeError`** («wall.shear_capacity:
    falta; calcule el cortante requerido»): el cortante de la viga es una demanda, no una capacidad, y el puente no inventa
    una (E6 D-3); lo que falta es el cortante requerido (`required_shear`), que pasa F explícito.
    El motor admite `wall.shear_capacity` y `wall.embedment = {method: "given"}` (D1): a `ogs wall` se le pasa `wall_document(doc)`,
    el documento tal cual.
    `strength` es la resistencia de los estratos: `"drained"` (por omisión: φ′ y c′ = 0, como A) o `"undrained"`: los estratos
    con `ground.strata[].undrained_strength` (c_u > 0) pasan al modelo `undrained` del 0.10, a ambos lados del muro, y los
    demás siguen con φ′. Sin ningún c_u, `"undrained"` es un `BridgeError` (sería el talud drenado sin avisar).
    `bond_basis` es la transferencia del bulbo: `"allowable"` (q_u / FS, como el puente 0.9) o `"ultimate"` (q_u).
    Una fila no factible del informe es un `BridgeError`, salvo con `allow_infeasible=True`.
    `extent` fija `back`, `front` y `below` (m detrás del muro, delante de él y bajo el sello); por omisión, los del puente 0.9.
    `material_overrides` cambia campos del material de un estrato (clave: índice 0-based o nombre) en ambos lados o solo en
    uno (`"detras"`, `"delante"`): es la vía para lo que la 0.3 no expresa (c′ ≠ 0, SHANSEP); un valor `None` quita el campo.
    """
    m = PROTO.normalize(_engine_view(doc))
    h = m["h"]
    cu = _undrained(doc, strength)
    doc_embedment, doc_shear = _wall_fields(doc)
    if embedment is None:
        embedment = 0.0 if doc_embedment is None else doc_embedment
    if not (_is_number(embedment) and embedment >= 0.0):
        raise BridgeError("embedment: debe ser un número finito ≥ 0")
    if shear_capacity is None:
        shear_capacity = doc_shear
    if shear_capacity is None:
        raise BridgeError("wall.shear_capacity: falta; calcule el cortante requerido")
    if not (_is_number(shear_capacity) and shear_capacity >= 0.0):
        raise BridgeError("shear_capacity: debe ser un número finito ≥ 0 (kN por metro de muro)")
    anchors, reach, notes = _anchors(m, _report_rows(report, m), h, bond_basis, allow_infeasible)
    over = _overrides(m, material_overrides)
    back, front, below = _extent(extent, h, embedment, reach)
    x_l, x_r = -back, front
    depth_bottom = h + below  # profundidad del fondo del modelo

    water = _water(doc, m, x_l, x_r)
    split = water is not None and water["split"]
    materials, regions = [], []
    made = set()

    def material(i, s, side):
        """Un material por estrato; con agua a distinto nivel, uno por estrato y lado (`material.piezometric`)."""
        mid = f"estrato-{i + 1}" + (f"-{side}" if split else "")
        if mid not in made:
            made.add(mid)
            mat = {"id": mid, "name": s["name"] + (f" ({side})" if split else ""), "model": "mohr_coulomb",
                   "unit_weight": s["gamma"], "cohesion": 0.0, "friction_angle": s["phi"]}
            if cu[i] is not None:  # `strength="undrained"` y el estrato trae c_u
                mat.update(model="undrained", undrained_strength=cu[i])
                del mat["cohesion"], mat["friction_angle"]
            if water is not None:
                mat["unit_weight_sat"] = s["gamma_sat"]
                if split and side == "detras":
                    mat["piezometric"] = water["back"]  # los demás usan la línea por defecto
            for field, v in over.get((i, side), {}).items():
                mat.pop(field, None) if v is None else mat.__setitem__(field, v)
            materials.append(mat)
        return mid

    for i, s in enumerate(m["strata"]):
        top, bottom = s["top"], min(s["bottom"], depth_bottom)
        if top >= depth_bottom:
            continue
        regions.append({"material": material(i, s, "detras"), "polygon": _rect(x_l, 0.0, clean(h - bottom), clean(h - top))})
        front_top = max(top, h)
        if bottom - front_top > 1e-9:
            regions.append({"material": material(i, s, "delante"),
                            "polygon": _rect(0.0, x_r, clean(h - bottom), clean(h - front_top))})

    grid = {"n_entry": SEARCH_GRID, "n_exit": SEARCH_GRID, "n_radius": SEARCH_GRID, "max_radius_factor": 5, "min_width": None,
            "refine": True}
    grid.update(search or {})
    loads = []
    if m["q"] > 0.0:
        loads.append({"type": "udl", "id": "sobrecarga", "x1": x_l, "x2": 0.0, "q": m["q"]})
    title = doc.get("meta", {}).get("title") or doc.get("meta", {}).get("id") or "sin título"
    return {
        "format": "opengeoslide", "version": "0.10",
        "meta": {"id": "estabilidad-global", "title": f"Estabilidad global de «{title}»", "notes": " ".join([NOTE, *notes])},
        "units": doc.get("units", "SI"),
        "materials": materials, "regions": regions, **({"water": water["block"]} if water else {}), "loads": loads,
        "reinforcements": [_wall(h, embedment, float(shear_capacity)), *anchors],
        "slope": {"direction": "left_to_right"},
        "analysis": {"methods": list(methods), "slices": slices, "tolerance": 1e-5, "max_iterations": 500, "min_m_alpha": 0.2,
                     "search": {"type": "circular_entry_exit", "entry": [x_l, clean(-ENTRY_MARGIN)],
                                "exit": [clean(EXIT_MARGIN), x_r], **grid}},
    }


# ------------------------------------------------------------------------------------------ el CLI y el cortante requerido
def _ogs_exe(ogs_bin):
    exe = ogs_bin if os.path.isfile(str(ogs_bin)) else shutil.which(str(ogs_bin))
    if not exe:
        raise BridgeError(f"ogs_bin: no se encontró el CLI «ogs» ({ogs_bin!r})")
    return exe


def run_ogs(ogs_bin, verb, document, timeout=600):
    """Corre `ogs <verb> <archivo>` sobre un documento (dict) y devuelve su salida JSON. `PYTHONPATH` y `PYTHONHOME` no pasan."""
    exe = _ogs_exe(ogs_bin)
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONHOME")}
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "documento.json"
        path.write_text(json.dumps(document), encoding="utf-8")
        run = subprocess.run([exe, verb, str(path)], capture_output=True, text=True, env=env, timeout=timeout)
    if run.returncode != 0:
        raise BridgeError(f"ogs {verb}: {(run.stderr or run.stdout).strip()}")
    return json.loads(run.stdout)


def global_fs(result):
    """El FS de un resultado de `ogs analyze`: el menor entre los métodos que convergieron, y el FS de cada uno."""
    by_method = {r["method"]: r["fos"] for r in result["results"] if r.get("status") == "converged" and r.get("fos") is not None}
    if not by_method:
        raise BridgeError("ogs analyze: ningún método convergió: " + ", ".join(f"{r['method']} {r.get('status')}" for r in result["results"]))
    return min(by_method.values()), by_method


def required_shear(doc, fs_target, ogs_bin, *, report=None, tol=1.0, start=100.0, f_max=100000.0, timeout=600, **bridge):
    """Cortante del muro (kN por metro de muro) que da `fs_target` con `ogs analyze`, en dos fases (E6 D-4).

    **Función:** FS(F) es el menor FS entre los métodos de `methods` que convergen, con el talud de `slope_from_wall(...,
    shear_capacity=F)`. F entra como una fuerza constante que se suma donde la superficie cruza el muro, así que FS no
    decrece con F (el menor entre superficies que no decrecen cada una).

    **Método (determinista: sin azar, y `ogs analyze` lo es):**
      1. *Fase 1, solo Bishop* (el método barato: ≈ 1/9 del costo de los tres en FHWA ej. 1). F = 0: si cumple, el cierre es 0.
         Si no, cota de arriba por duplicación, F = `start`, 2·`start`, … hasta `f_max`, y bisección en (lo, hi] hasta
         hi − lo ≤ `tol`. Si Bishop no llega al objetivo con `f_max`, el resultado es `unreachable`.
         *Fallback (E8 D-3):* si en un F la corrida de Bishop no tiene ningún método convergido, ese F se repite con todos los
         `methods` y ese FS rige la fase 1 en ese F. Esa corrida se cuenta y se traza en la fase 1 (la de Bishop, que no da
         FS, no), y la caché se comparte con la fase 2. Si en ese F no converge ningún método de `methods`, es `BridgeError`.
      2. *Fase 2, todos los métodos en el F de la fase 1* (`hi`). Como el menor de los tres no supera a Bishop, el cortante
         requerido de los tres es ≥ ese F. Si el menor de los que convergen llega al objetivo, ese F es el resultado (una
         sola corrida de los tres). Si no, la bisección sigue con el menor de los tres desde ese F: cota de arriba por
         duplicación hasta `f_max` y bisección a `tol`. Si no hay cota, `unreachable`.
      Con un solo método (`methods=("bishop",)`, por ejemplo) no hay fase 2.
    El cortante informado es **hi**, el menor F evaluado que cumple con todos los métodos; el cortante exacto está en (lo, hi].
    Con `tol` = 1 kN/m el resultado difiere a lo más `tol` del de una bisección de una fase con los tres métodos (D0b).

    **Resultado, siempre un dict con `status`** (excepciones solo para datos inválidos o si el motor falla: `BridgeError`):
      - `"ok"`: `shear` = hi, `fs` el FS global en `shear`, `lo`, `hi`.
      - `"already_met"`: F = 0 cumple con todos los métodos; `shear` = 0.
      - `"unreachable"`: ningún F ≤ `f_max` cumple (la superficie crítica no depende del muro: pasa, por ejemplo, bajo su
        pie); `shear`, `lo` y `hi` son `None` y `fs` es el FS máximo alcanzado en la última fase corrida. La `trace`
        permite ver la meseta. Es un resultado y no una excepción: no es un error del dato sino una respuesta («ningún
        cortante basta»), y la web la muestra como tal.
    `not_converged` lista `{method, status}` de los métodos que no convergieron en el F final (nunca se descartan en silencio;
    el FS global es el menor de los que sí). `trace` es la lista de corridas, `{shear, fs, phase, methods: {método: FS},
    not_converged}` en orden; `evaluations` las cuenta y `evaluations_by_phase` / `seconds_by_phase` las reparten.
    **Tolerancia:** `tol` es absoluta, en kN/m (1,0 por omisión).

    `report` es el informe de `ogs wall` del documento (si no se da, se corre sobre `wall_document(doc)`). El resto de `bridge`
    (`embedment`, `methods`, `search`, `slices`, `bond_basis`, `allow_infeasible`, `strength`, …) pasa a `slope_from_wall`:
    sin `embedment` rige `wall.embedment` del documento. `wall.shear_capacity` del documento no pesa: F es explícito.
    """
    for name, value in (("fs_target", fs_target), ("tol", tol), ("start", start), ("f_max", f_max)):
        if not (isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and value > 0.0):
            raise BridgeError(f"{name}: debe ser un número finito > 0")
    if "shear_capacity" in bridge:
        raise BridgeError("shear_capacity: es la incógnita de required_shear")
    methods = tuple(bridge.pop("methods", METHODS))
    if not methods or len(set(methods)) != len(methods):
        raise BridgeError("methods: debe tener al menos un método y sin repetir")
    fast = ("bishop",) if "bishop" in methods else methods[:1]
    two_phase = set(methods) != set(fast)
    _ogs_exe(ogs_bin)
    t0 = time.monotonic()
    if report is None:
        report = run_ogs(ogs_bin, "wall", wall_document(doc), timeout)
    trace, cache = [], {}
    count, seconds = {"phase1": 0, "phase2": 0}, {"phase1": 0.0, "phase2": 0.0}

    def run(shear, names, phase, soft=False):
        """Una corrida de `ogs analyze` con los métodos `names` (en la caché por cortante y métodos).

        Con `soft`, una corrida sin ningún método convergido da `None` (se guarda, sin contarla ni trazarla) en vez de
        `BridgeError`: es la de Bishop de la fase 1, que tiene el fallback de E8 D-3."""
        if (shear, names) not in cache:
            t1 = time.monotonic()
            slope = slope_from_wall(doc, report, shear_capacity=shear, methods=names, **bridge)
            result = run_ogs(ogs_bin, "analyze", slope, timeout)
            if soft and not any(r.get("status") == "converged" and r.get("fos") is not None for r in result["results"]):
                cache[(shear, names)] = None
                return None
            fs, by_method = global_fs(result)
            bad = [{"method": r["method"], "status": r.get("status")} for r in result["results"]
                   if not (r.get("status") == "converged" and r.get("fos") is not None)]
            cache[(shear, names)] = {"shear": shear, "fs": fs, "phase": phase, "methods": by_method, "not_converged": bad}
            trace.append(cache[(shear, names)])
            count[f"phase{phase}"] += 1
            seconds[f"phase{phase}"] += time.monotonic() - t1
        return cache[(shear, names)]

    def result(status, shear, lo, hi, entry):
        return {"status": status, "shear": shear, "fs": entry["fs"], "lo": lo, "hi": hi, "tol": float(tol),
                "evaluations": len(trace), "evaluations_by_phase": dict(count), "trace": trace, "methods": list(methods),
                "not_converged": entry["not_converged"], "seconds": time.monotonic() - t0, "seconds_by_phase": dict(seconds)}

    def unreachable(phase):
        """Sin cota: el FS máximo de las corridas de la última fase y la traza."""
        best = max((t for t in trace if t["phase"] == phase), key=lambda t: t["fs"])
        return {**result("unreachable", None, None, None, best), "fs": best["fs"],
                "not_converged": trace[-1]["not_converged"]}

    def search(fs_of, lo, hi, phase):
        """Cota de arriba por duplicación desde `hi` y bisección hasta `tol`: `(lo, hi)` o `None` si no hay cota hasta `f_max`."""
        while fs_of(hi) < fs_target:
            if hi >= f_max:
                return None
            lo, hi = hi, min(2.0 * hi, float(f_max))
        while hi - lo > tol:
            mid = 0.5 * (lo + hi)
            lo, hi = (lo, mid) if fs_of(mid) >= fs_target else (mid, hi)
        return lo, hi

    def fs1(f):
        """FS de la fase 1 en F: el de Bishop, o (E8 D-3) el de todos los métodos si Bishop no converge en ese F."""
        entry = run(f, fast, 1, soft=two_phase)
        return (entry if entry is not None else run(f, methods, 1))["fs"]

    if fs1(0.0) >= fs_target:
        lo1 = hi1 = 0.0
    else:
        bracket = search(fs1, 0.0, float(start), 1)
        if bracket is None:
            return unreachable(1)
        lo1, hi1 = bracket
    if not two_phase:
        return result("already_met" if hi1 == 0.0 else "ok", hi1, lo1, hi1, cache[(hi1, fast)])
    fs2 = lambda f: run(f, methods, 2)["fs"]  # noqa: E731
    if fs2(hi1) >= fs_target:
        lo, hi = lo1, hi1
    else:  # Bishop no gobernaba en hi1: la bisección sigue con el menor de los tres desde ese F
        bracket = search(fs2, hi1, min(max(2.0 * hi1, float(start)), float(f_max)), 2)
        if bracket is None:
            return unreachable(2)
        lo, hi = bracket
    return result("already_met" if hi == 0.0 else "ok", hi, lo, hi, cache[(hi, methods)])
