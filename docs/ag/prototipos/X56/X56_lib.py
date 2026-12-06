"""X56 · biblioteca de apoyo: CLI del candidato, resolvedor Bishop de referencia, oráculo cSlope.

Todo en Python estándar + numpy/shapely/scipy. Los comandos de Python se lanzan con
`env -u PYTHONPATH -u PYTHONHOME` (el script X56_run.py lo hace al relanzarse).
Nada de esto toca ~/archivos/opengeoslide ni ~/archivos/opengeoslide-wt/.
"""
from __future__ import annotations

import copy
import json
import math
import os
import re
import subprocess
import tempfile

import numpy as np

HOME = os.path.expanduser("~")
TMPDIR = os.environ.get("TMPDIR", os.path.join(HOME, ".hermes/profiles/open-geoslide/cache/scratch"))
REPO = os.path.join(HOME, "archivos/opengeoslide-wt/ag-int")
CLI = os.path.join(HOME, "archivos/opengeoslide-wt/_coord-bin/cand-30805243/ogs")
CLI_V07 = os.path.join(HOME, "archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs")
CSLOPE_SRC = os.path.join(TMPDIR, "cslope-src")
PROBLEMS_TS = os.path.join(CSLOPE_SRC, "packages/engine/src/verification/problems.ts")
WORK = os.path.join(TMPDIR, "ag-x/X56")
PROTO = os.path.join(TMPDIR, "ag-coord/prototipos")
ROWS = os.path.join(PROTO, "X56_filas")
os.makedirs(WORK, exist_ok=True)
os.makedirs(ROWS, exist_ok=True)

GW_CSLOPE = 9.807  # γw fijo de cSlope 0.1.0 (en las unidades del modelo)


# --------------------------------------------------------------------------- CLI
def run_cli(model: dict, cli: str = CLI, timeout: int = 300) -> dict:
    """Corre `ogs analyze` sobre un modelo (objeto `model`, no el envoltorio)."""
    with tempfile.NamedTemporaryFile("w", suffix=".ogs.json", dir=WORK, delete=False) as f:
        json.dump(model, f)
        path = f.name
    try:
        p = subprocess.run([cli, "analyze", path], capture_output=True, text=True, timeout=timeout)
    finally:
        os.unlink(path)
    if p.returncode != 0 and not p.stdout.strip():
        raise RuntimeError(f"ogs falló ({p.returncode}): {p.stderr[:600]}")
    try:
        return json.loads(p.stdout)
    except Exception as e:  # noqa: BLE001
        raise RuntimeError(f"salida no JSON: {p.stdout[:300]!r} {p.stderr[:600]!r}") from e


def load_case(case_id: str) -> dict:
    d = json.load(open(os.path.join(REPO, "verification/cases", f"{case_id}.json")))
    return d


def fixed_model(model: dict, circle: dict, methods=("bishop",), slices=50, tol=1e-13) -> dict:
    """Copia del modelo con círculo fijo (xc, yc, r) y los métodos pedidos."""
    m = copy.deepcopy(model)
    a = m["analysis"]
    a["methods"] = list(methods)
    a["surface"] = {"type": "circle", **circle}
    a.pop("search", None)
    a["slices"] = slices
    if tol is not None:
        a["tolerance"] = tol
    return m


# --------------------------------------------------------------------------- Bishop
def _is_inert(s):
    return s["weight"] == 0.0 and s["cohesion"] == 0.0 and s["tan_phi"] == 0.0


def bishop(slices: list[dict], tol: float = 1e-14, extra: dict | None = None) -> float:
    """Bishop simplificado sobre dovelas del motor (mismos campos que `slices[]`, incluidas las fuerzas pasivas).

    F = Σ [(c·b + (W* − u·b)·tanφ)/m_α] / Σ [W*·sinα + M],  W* = weight + weight_extra (+ passive_v/F),
    M = driving_extra (+ passive_driving_extra/F).  Resuelve la raíz exacta (no la tolerancia del motor):
    punto fijo y, si falla, Brent sobre h(F) = F·D(F) − N(F) en una malla geométrica (como bishop.rs).
    """
    from scipy.optimize import brentq

    al = np.array([s["alpha"] for s in slices])
    b = np.array([s["width"] for s in slices])
    w0 = np.array([s["weight"] + s.get("weight_extra", 0.0) for s in slices])
    c = np.array([s["cohesion"] for s in slices])
    t = np.array([s["tan_phi"] for s in slices])
    u = np.array([s["pore_pressure"] for s in slices])
    de0 = np.array([s.get("driving_extra", 0.0) for s in slices])
    pv = np.array([s.get("passive_v", 0.0) for s in slices])
    pd = np.array([s.get("passive_driving_extra", 0.0) for s in slices])
    passive = bool(np.any(pv != 0) or np.any(pd != 0))
    inert = np.array([_is_inert(s) for s in slices])
    sin, cos = np.sin(al), np.sin(al) * 0 + np.cos(al)

    def terms(F):
        w = w0 + pv / F
        de = de0 + pd / F
        m = cos + sin * t / F
        if np.any((m[~inert] <= 1e-9) | np.isnan(m[~inert])):
            return None
        N = float(np.sum((c * b + (w - u * b) * t)[~inert] / m[~inert]))
        D = float(np.sum(w * sin + de))
        return N, D

    def g(F):
        r = terms(F)
        if r is None or r[1] <= 0:
            return None
        return r[0] / r[1]

    F = 1.0
    for _ in range(3000):
        gF = g(F)
        if gF is None or not math.isfinite(gF) or gF <= 0:
            break
        if abs(gF - F) < tol * max(1.0, abs(F)):
            return gF
        F = gF

    def h(F):
        r = terms(F)
        return None if r is None else F * r[1] - r[0]

    grid = np.geomspace(1e-3, 1e3, 6000)
    prev = None
    start = F if math.isfinite(F) and F > 0 else 1.0
    best = None
    for f in grid:
        hv = h(f)
        if hv is None:
            prev = None
            continue
        if prev is not None and prev[1] * hv <= 0:
            d = abs(math.log(0.5 * (prev[0] + f)) - math.log(start))
            if best is None or d < best[0]:
                best = (d, prev[0], f)
        prev = (f, hv)
    if best is None:
        return float("nan")
    return brentq(lambda x: h(x) or 1e99, best[1], best[2], xtol=1e-15, rtol=1e-15)


def rel(a, b):
    return (a - b) / b if b else float("nan")


# --------------------------------------------------------------------------- cSlope (oráculo)
def cslope_mod():
    import cslope  # noqa: PLC0415
    return cslope


_PROB = None


def cslope_problems() -> dict:
    """Corpus de cSlope (problems.ts) -> {id: {definition, checks, title, surface}}."""
    global _PROB
    if _PROB is not None:
        return _PROB
    txt = open(PROBLEMS_TS, encoding="utf-8").read()
    blocks = re.split(r'\n  \{\n    id: "', txt)[1:]
    out = {}
    for blk in blocks:
        pid = re.match(r'([^"]+)"', blk).group(1)
        m2 = re.search(r"\n    definition: (\{.*?\}),?\n", blk, re.S)
        mc = re.search(r"\n    checks: \[(.*?)\n    \],", blk, re.S)
        sf = re.search(r'surface: "([^"]+)"', blk)
        out[pid] = {
            "definition": json.loads(m2.group(1)) if m2 else None,
            "checks": [json.loads(x) for x in re.findall(r"\{[^\n]*\}", mc.group(1))] if mc else [],
            "surface": sf.group(1) if sf else None,
            "title": re.search(r'title: "([^"]+)"', blk).group(1),
        }
    _PROB = out
    return out


def cs_options(method="Bishop", slices=50, **kw) -> dict:
    o = {
        "method": method,
        "slices": slices,
        "tolerance": 1e-5,
        "maxIterations": 500,
        "searchMethod": "circular",
        "compositeSurfaces": False,
        "iterations": 1000,
        "refinedIterations": 500,
    }
    if method == "Morgenstern-Price":
        o["intersliceFunction"] = "half-sine"
    o.update(kw)
    return o


def cs_run(definition: dict, options: dict) -> dict:
    cs = cslope_mod()
    doc = {"format": "cslope-analysis", "formatVersion": 1, "definition": definition, "options": options}
    issues = cs.validate(doc)
    errs = [i for i in issues if i.get("severity") == "error"]
    if errs:
        return {"errors": [e["message"][:300] for e in errs], "fos": None}
    res = cs.analyse(doc)
    return {"fos": res["minFOS"], "res": res, "warnings": [i.get("code") for i in issues]}


# =========================================================================== prototipo de la física v0.10
# Formato propuesto (ver X56.md §0): campos nuevos, todos exigen "version": "0.10"
#   water.piezometrics: [{id, line}]               piezométricas con nombre (además de water.piezometric_line)
#   materials[].piezometric: "<id>" | "dry"        línea del material; "dry" = sin presión (reservado); ausente = línea por defecto
#   materials[].hu: número ≥ 0 | "auto"            u = Hu·γw·h; "auto" = cos²α de la línea del material
#   materials[].bbar / bbar_fill, loads[].excess_pore_pressure    (B̄: sección 3)
#   water.pore_grids / materials[].pore_grid                      (grilla: sección 4)
V10_MAT_KEYS = ("piezometric", "hu", "bbar", "bbar_fill", "pore_grid")
V10_WATER_KEYS = ("piezometrics", "pore_grids")
DRY = "dry"


def strip_v10(model10: dict):
    """(modelo v0.9 con solo la línea por defecto, extensiones). Quita los campos v0.10."""
    m = copy.deepcopy(model10)
    ext = {"mat": {}, "lines": {}}
    m["version"] = "0.9" if m.get("version") == "0.10" else m.get("version")
    w = m.get("water") or {}
    for p in w.pop("piezometrics", None) or []:
        ext["lines"][p["id"]] = [tuple(map(float, q)) for q in p["line"]]
    ext["grids"] = w.pop("pore_grids", None) or []
    for mat in m["materials"]:
        e = {k: mat.pop(k) for k in V10_MAT_KEYS if k in mat}
        ext["mat"][mat["id"]] = e
    for ld in m.get("loads", []) or []:
        if "excess_pore_pressure" in ld:
            ext.setdefault("load_excess", {})[ld.get("id")] = ld.pop("excess_pore_pressure")
    if not w:
        m.pop("water", None)
    return m, ext


def _line_y(line, x, side="mid"):
    """y de una polilínea [(x,y)…] en x, extendida en horizontal; en un salto vertical, `side` elige el tramo."""
    xs = [p[0] for p in line]
    ys = [p[1] for p in line]
    if x <= xs[0]:
        return ys[0] if not (side == "left" and False) else ys[0]
    if x >= xs[-1]:
        return ys[-1]
    for i in range(len(xs) - 1):
        if xs[i] <= x <= xs[i + 1]:
            if xs[i + 1] == xs[i]:
                return ys[i + 1] if side == "right" else ys[i]
            if x == xs[i] and side == "left" and i > 0 and xs[i] == xs[i - 1]:
                return ys[i]
            return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i])
    return ys[-1]


def head_factor(line, x_left, x_right):
    """cos²θ de la secante de la línea sobre la base de la dovela (cSlope `head_factor`); 1 con salto vertical."""
    yl = _line_y(line, x_left, "right")
    yr = _line_y(line, x_right, "left")
    if yl == yr:
        return 1.0
    for k in range(1, len(line)):
        xs = line[k][0]
        if xs == line[k - 1][0] and line[k][1] != line[k - 1][1] and x_left < xs < x_right:
            return 1.0
    return math.cos(math.atan((yr - yl) / (x_right - x_left))) ** 2


def densified_default(model09: dict, ext: dict) -> dict:
    """Modelo v0.9 cuya línea por defecto lleva además los vértices de las otras líneas (colineales):
    el rebanado del motor corta en todos los vértices de piezométrica (slicer.rs 265), como cSlope con todas las líneas."""
    m = copy.deepcopy(model09)
    xs = sorted({p[0] for ln in ext["lines"].values() for p in ln})
    w = m.setdefault("water", {"unit_weight": 9.81})
    base = w.get("piezometric_line")
    synthetic = False
    if base is None:
        lo = min(p[0] for r in m["regions"] for p in r["polygon"])
        hi = max(p[0] for r in m["regions"] for p in r["polygon"])
        ymin = min(p[1] for r in m["regions"] for p in r["polygon"])
        base = [[lo, ymin - 1e4], [hi, ymin - 1e4]]
        w["piezometric_line"] = base
        synthetic = True
    line = [tuple(p) for p in base]
    have = {p[0] for p in line}
    for x in xs:
        if x not in have and line[0][0] < x < line[-1][0]:
            line.append((x, _line_y(line, x)))
            line.sort()
    w["piezometric_line"] = [list(p) for p in line]
    m["_synthetic_default"] = synthetic  # marca interna: se quita antes de llamar al CLI
    return m


def surface_material_pond(dm: dict, ext: dict) -> dict:
    """Variante «cSlope 0f07e7a»: el agua libre sale de la línea del material de la superficie en cada x (en vez de la
    línea por defecto, A3). Solo para medir la diferencia: el CLI recibe, como línea por defecto, la compuesta.
    Se mantienen la línea por defecto original para u y γsat (las recalcula `proto_slices` desde `ext`)."""
    from shapely.geometry import Point  # noqa: PLC0415
    m = copy.deepcopy(dm)
    polys = region_polys(m)
    mats = m["materials"]
    default = [tuple(p) for p in (m.get("water") or {}).get("piezometric_line", [])]
    xs = sorted({p[0] for _, pl in polys for p in pl.exterior.coords} | {p[0] for ln in ext["lines"].values() for p in ln}
                | {p[0] for p in default})
    union = None
    for _, pl in polys:
        union = pl if union is None else union.union(pl)

    def top_y(x):
        from shapely.geometry import LineString  # noqa: PLC0415
        seg = union.intersection(LineString([(x, -1e6), (x, 1e6)]))
        return seg.bounds[3]

    comp = []
    for a, b in zip(xs[:-1], xs[1:]):
        xm = 0.5 * (a + b)
        yg = top_y(xm)
        mi = next(i for i, pl in polys if pl.buffer(1e-9).contains(Point(xm, yg - 1e-6)))
        pid = ext["mat"].get(mats[mi]["id"], {}).get("piezometric")
        ln = default if pid is None else ([] if pid == DRY else ext["lines"][pid])
        if not ln:
            ya, yb = -1e4, -1e4
        else:
            ya, yb = _line_y(ln, a, "right"), _line_y(ln, b, "left")
        comp.append((a + (1e-6 if comp else 0), ya))
        comp.append((b - 1e-6, yb))
    comp[0] = (xs[0], comp[0][1])
    comp[-1] = (xs[-1], comp[-1][1])
    m.setdefault("water", {})["piezometric_line"] = [list(p) for p in comp]
    return m


def region_polys(model: dict):
    from shapely.geometry import Polygon  # noqa: PLC0415
    idx = {mat["id"]: i for i, mat in enumerate(model["materials"])}
    return [(idx[r["material"]], Polygon(r["polygon"]).buffer(0)) for r in model["regions"]]


def column_weight(model, polys, s, line_of_mat):
    """Peso de la dovela integrando los polígonos (shapely): γ·A_sobre + γsat·A_bajo, con la línea de **cada tramo**
    (la del material de ese tramo; `line_of_mat(i)` -> polilínea o None). Es la regla de cSlope (`water_for_weight(m.material)`)."""
    from shapely.geometry import Polygon  # noqa: PLC0415
    xl, xr = s["x_left"], s["x_right"]
    BIG = 1e6
    above_chord = Polygon([(xl, s["y_base_left"]), (xr, s["y_base_right"]), (xr, BIG), (xl, BIG)])
    W = 0.0
    for i, poly in polys:
        mat = model["materials"][i]
        piece = poly.intersection(above_chord)
        if piece.is_empty or piece.area <= 0:
            continue
        gs = mat.get("unit_weight_sat")
        ln = line_of_mat(i)
        if gs is None or ln is None:
            W += mat["unit_weight"] * piece.area
            continue
        pts = [(xl, -BIG)] + [(x, y) for x, y in _clip_line(ln, xl, xr)] + [(xr, -BIG)]
        under = Polygon(pts).buffer(0)
        below = piece.intersection(under).area
        W += gs * below + mat["unit_weight"] * (piece.area - below)
    return W


def _clip_line(line, xl, xr):
    pts = [(xl, _line_y(line, xl, "right"))]
    for x, y in line:
        if xl < x < xr:
            pts.append((x, y))
    pts.append((xr, _line_y(line, xr, "left")))
    return pts


def proto_slices(model10: dict, circle: dict, nslices: int = 50, extra_cb=None, cli=CLI, u_arc=False, rule="tramo", free_water="default"):
    """Dovelas del prototipo v0.10 sobre un círculo fijo: (slices, info).

    1. modelo v0.9 con la línea por defecto densificada -> CLI -> dovelas (rebanado, agua embalsada, grieta, refuerzos);
    2. se recalcula, por dovela, el peso (γsat con la línea de cada tramo), u (línea del material de la base, Hu) y los
       términos que dependen del peso (kv·W); lo demás (agua embalsada: solo la línea por defecto, A3) se conserva.
    """
    m09, ext = strip_v10(model10)
    dm = densified_default(m09, ext)
    if free_water == "surface":
        dm = surface_material_pond(dm, ext)
    fm = fixed_model(dm, circle, slices=nslices)
    fm.pop("_synthetic_default", None)
    out = run_cli(fm, cli=cli)
    r = out["results"][0]
    gw = (dm.get("water") or {}).get("unit_weight", 9.81)
    mats = dm["materials"]
    default_line = None
    if dm.get("water", {}).get("piezometric_line") and not dm.get("_synthetic_default"):
        default_line = [tuple(p) for p in dm["water"]["piezometric_line"]]

    def line_of_idx(i):
        e = ext["mat"].get(mats[i]["id"], {})
        pid = e.get("piezometric")
        if pid == DRY:
            return None
        if pid is not None:
            return ext["lines"][pid]
        return default_line

    polys = region_polys(dm)
    seismic = dm["analysis"].get("seismic") or {}
    kv = seismic.get("kv", 0.0) or 0.0
    new = []
    info = {"cli_fos": r["fos"], "n": len(r["slices"]), "warnings": r.get("warnings")}
    use_gsat = any(m.get("unit_weight_sat") is not None for m in mats)
    for s in r["slices"]:
        s = dict(s)
        if s["weight"] == 0 and s["tan_phi"] == 0 and s["cohesion"] == 0:
            new.append(s)
            continue
        i = s["material"]
        mat = mats[i]
        e = ext["mat"].get(mat["id"], {})
        if use_gsat:
            W = column_weight(dm, polys, s, (lambda j, _i=i: line_of_idx(_i)) if rule == "base" else line_of_idx)
            dW = W - s["weight"]
            s["weight"] = W
            s["weight_extra"] += kv * dW
        xm = 0.5 * (s["x_left"] + s["x_right"])
        ymid = 0.5 * (s["y_base_left"] + s["y_base_right"])
        if u_arc:  # convención del oráculo: u a la cota del arco en x_mid (el motor usa el punto medio de la cuerda)
            ymid = circle["yc"] - math.sqrt(circle["r"] ** 2 - (xm - circle["xc"]) ** 2)
        ln = line_of_idx(i)
        hu = e.get("hu", 1.0)
        if ln is None:
            u_line = 0.0
        else:
            h = hu if not isinstance(hu, str) else head_factor(ln, s["x_left"], s["x_right"])
            u_line = gw * max(0.0, _line_y(ln, xm) - ymid) * h
        s["_u_line"] = u_line  # u del agua sola (sin ru, sin exceso)
        if mat.get("ru") is not None:
            s["pore_pressure"] = mat["ru"] * s["weight"] / s["width"]
        else:
            s["pore_pressure"] = u_line
        new.append(s)
    if extra_cb:
        new = extra_cb(new, dm, ext, gw)
    return new, info, fm


def proto_fos(model10, circle, nslices=50, **kw):  # kw: u_arc, rule
    sl, info, fm = proto_slices(model10, circle, nslices, **kw)
    return bishop(sl), sl, info


# ------------------------------------------------------------------ oráculo: documento cSlope desde un modelo v0.10
_HARNESS = False


def to_cslope_v10(model10: dict, circle: dict | None = None, nslices=50, method="bishop", search=None, head="vertical"):
    """Documento cSlope desde un modelo v0.10: el harness del repo convierte la parte v0.9 y aquí se parchean las
    piezométricas por material (`waterTables` + `waterTableId`), el modo de carga (`porePressureHead`) y Hu."""
    import sys  # noqa: PLC0415
    global _HARNESS
    if not _HARNESS:
        sys.path.insert(0, os.path.join(REPO, "verification/harness"))
        _HARNESS = True
    from to_cslope import ogs_to_cslope  # noqa: PLC0415
    m09, ext = strip_v10(model10)
    m09 = copy.deepcopy(m09)
    m09["version"] = "0.8"  # el harness del repo llega hasta 0.8; los campos 0.9 (MB-F) no entran en estas filas
    if circle is not None:
        m09["analysis"]["surface"] = {"type": "circle", **circle}
        m09["analysis"].pop("search", None)
        kind = "fixed"
    else:
        kind = "search"
        m09["analysis"].pop("surface", None)
        if search:
            m09["analysis"]["search"] = search
        elif "search" not in m09["analysis"]:
            m09["analysis"]["search"] = {"type": "circular_entry_exit", "n_entry": 20, "n_exit": 20, "n_radius": 20, "max_radius_factor": 5.0,
                                         "min_width": None, "refine": True}
    m09["analysis"]["slices"] = nslices
    check = {"method": method, "kind": kind, "published": 1.0, "tolerance": 0.1, "options": {"slices": nslices}}
    conv = ogs_to_cslope(m09, check)
    doc = conv.document
    d = doc["definition"]
    if ext["lines"]:
        d["waterTables"] = [{"id": k, "coordinates": [list(p) for p in v], "followBoundary": False}
                            for k, v in ext["lines"].items()]
    pid_by_name = {}
    for mid, e in ext["mat"].items():
        if "piezometric" in e:
            pid_by_name[mid] = e["piezometric"]  # el harness usa el `id` del material como nombre cSlope
    if any(v == DRY for v in pid_by_name.values()) and DRY not in ext["lines"]:
        xs = [p[0] for p in d["coordinates"]]
        ys = [p[1] for p in d["coordinates"]]
        d.setdefault("waterTables", []).append({"id": DRY, "coordinates": [[min(xs), min(ys) - 1e4], [max(xs), min(ys) - 1e4]],
                                              "followBoundary": False})
    for mm in d["materials"]:
        if mm["name"] in pid_by_name:
            mm["waterTableId"] = pid_by_name[mm["name"]]
    # B̄: bBar / bBarLoad por material y excessPorePressure por carga (cSlope)
    for mm in d["materials"]:
        e = ext["mat"].get(mm["id"] if "id" in mm else mm["name"], {})
        if e.get("bbar"):
            mm["model"]["bBar"] = e["bbar"]
        if e.get("bbar_fill"):
            mm["model"]["bBarLoad"] = True
    udls = [ld for ld in model10.get("loads", []) or [] if ld.get("type") == "udl"]
    for ld, du in zip(udls, d.get("udls", []) or []):
        ex = ld.get("excess_pore_pressure")
        if ex is True:
            du["excessPorePressure"] = [{"material": mid, "ratio": e["bbar"]} for mid, e in ext["mat"].items() if e.get("bbar")]
        elif isinstance(ex, list):
            du["excessPorePressure"] = [{"material": q["material"], "ratio": q["ratio"]} for q in ex]
    if head:
        doc["options"]["porePressureHead"] = head
    return doc, conv


# =========================================================================== modelos mineros sintéticos (SI)
def mine_wall(kind="2u", conflict=False):
    """Pared de rajo sintética. Piso del rajo a la izquierda (y = 0), cara a 48°, cresta en y = 120.

    kind="2u": dos unidades, cada una con su piezométrica (A: roca competente con nivel colgado; B: roca argilizada
    depresurizada con drenes horizontales); lago de rajo (línea por defecto) 6 m sobre el piso. Unidad A sobre el contacto y = 40.
    kind="seca": tres unidades: una seca (`dry`, p. ej. roca oxidada drenada), una con su línea y una que usa la línea por defecto.
    """
    ground = [[0, 0], [30, 0], [138, 120], [260, 120]]
    A_poly = [[30, 0.0], [30 + 40 * 108 / 120, 40.0], [30 + 40 * 108 / 120, 40.0]]
    # contacto horizontal a y = 40: A arriba (incluye la cresta), B abajo
    xc = 30 + 40 * 108 / 120  # x de la cara a y = 40
    A = [[xc, 40.0], [138, 120.0], [260, 120.0], [260, 40.0]]
    B = [[0, 0], [30, 0], [xc, 40.0], [260, 40.0], [260, -80.0], [0, -80.0]]
    mats = [
        {"id": "unidad_A", "name": "Unidad A, roca competente", "model": "mohr_coulomb", "unit_weight": 26.0, "unit_weight_sat": 26.4,
         "cohesion": 250.0, "friction_angle": 40.0, "ru": None},
        {"id": "unidad_B", "name": "Unidad B, roca argilizada", "model": "mohr_coulomb", "unit_weight": 22.0, "unit_weight_sat": 23.2,
         "cohesion": 45.0, "friction_angle": 26.0, "ru": None},
    ]
    regs = [{"material": "unidad_A", "polygon": A}, {"material": "unidad_B", "polygon": B}]
    lake = [[0, 6.0], [260, 6.0]]
    lines = {
        "colgado_A": [[0, 6.0], [35.4, 6.0], [60, 25.0], [100, 66.0], [138, 110.0], [260, 118.0]],
        "depres_B": [[0, 6.0], [35.4, 6.0], [90, 22.0], [160, 34.0], [260, 36.0]],
    }
    if conflict:  # el lago (línea por defecto) cubre el piso y el pie, pero las líneas de los materiales lo ignoran
        lines["depres_B"][0:2] = [[0, 0.0], [30, 0.0]]
        lines["colgado_A"][0:2] = [[0, 0.0], [30, 0.0]]
    if kind == "2u":
        mats[0]["piezometric"] = "colgado_A"
        mats[1]["piezometric"] = "depres_B"
        piez = [{"id": k, "line": v} for k, v in lines.items()]
    else:
        # tres unidades: A (seca) sobre C (con línea propia) sobre B (línea por defecto)
        mats[0]["piezometric"] = DRY
        mats.append({"id": "unidad_C", "name": "Unidad C, roca intermedia", "model": "mohr_coulomb", "unit_weight": 24.0,
                     "unit_weight_sat": 24.8, "cohesion": 90.0, "friction_angle": 33.0, "ru": None, "piezometric": "depres_C"})
        C = [[xc, 40.0], [260, 40.0], [260, 0.0], [30, 0.0]]
        B = [[0, 0], [30, 0], [260, 0.0], [260, -80.0], [0, -80.0]]
        regs = [{"material": "unidad_A", "polygon": A}, {"material": "unidad_C", "polygon": C}, {"material": "unidad_B", "polygon": B}]
        piez = [{"id": "depres_C", "line": [[0, 5.0], [34.5, 5.0], [80, 30.0], [160, 38.0], [260, 40.0]]}]
        lake = [[0, 5.0], [90, 5.0], [260, 40.0]]
        if conflict:
            piez[0]["line"][0:2] = [[0, 0.0], [30, 0.0]]
    return {
        "format": "opengeoslide", "version": "0.10",
        "meta": {"id": f"MINA-{kind}", "title": f"Pared de rajo sintética ({kind})", "notes": "Modelo sintético de X56 (SI)."},
        "units": "SI", "materials": mats, "regions": regs,
        "water": {"unit_weight": 9.81, "piezometric_line": lake, "piezometrics": piez},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": 50, "tolerance": 1e-05, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 190.0, "yc": 230.0, "r": 200.0}},
    }


def slices_on_edges(model10, circle, edges, cs=None):
    """Dovelas del prototipo sobre las aristas dadas (lista de (xl, xr)); sin CLI. Para comparar dovela a dovela con
    `criticalSlices` de cSlope: peso (integrado con shapely) y u en el punto medio de la base (cuerda)."""
    m09, ext = strip_v10(model10)
    dm = densified_default(m09, ext)
    mats = dm["materials"]
    gw = (dm.get("water") or {}).get("unit_weight", 9.81)
    default_line = None
    if dm.get("water", {}).get("piezometric_line") and not dm.get("_synthetic_default"):
        default_line = [tuple(p) for p in dm["water"]["piezometric_line"]]
    polys = region_polys(dm)

    def line_of_idx(i):
        e = ext["mat"].get(mats[i]["id"], {})
        pid = e.get("piezometric")
        if pid == DRY:
            return None
        return ext["lines"][pid] if pid is not None else default_line

    xc, yc, r = circle["xc"], circle["yc"], circle["r"]
    out = []
    for xl, xr in edges:
        yl = yc - math.sqrt(r * r - (xl - xc) ** 2)
        yr = yc - math.sqrt(r * r - (xr - xc) ** 2)
        s = {"x_left": xl, "x_right": xr, "y_base_left": yl, "y_base_right": yr, "width": xr - xl}
        xm = 0.5 * (xl + xr)
        ymid = 0.5 * (yl + yr)
        # material de la base: el que contiene (xm, ymid+eps)
        from shapely.geometry import Point  # noqa: PLC0415
        mi = next((i for i, p in polys if p.buffer(1e-9).contains(Point(xm, ymid + 1e-7))), None)
        s["material"] = mi
        s["weight"] = column_weight(dm, polys, s, line_of_idx)
        ln = line_of_idx(mi) if mi is not None else None
        e = ext["mat"].get(mats[mi]["id"], {}) if mi is not None else {}
        hu = e.get("hu", 1.0)
        if mi is None or ln is None:
            s["u"] = 0.0
        else:
            h = hu if not isinstance(hu, str) else head_factor(ln, xl, xr)
            s["u"] = gw * max(0.0, _line_y(ln, xm) - ymid) * h
        out.append(s)
    return out


def compare_with_cslope(model10, circle, cs_slices, w_tol=None):
    edges = [(s["xLeft"], s["xRight"]) for s in cs_slices]
    mine = slices_on_edges(model10, circle, edges)
    dw, du, worst = 0.0, 0.0, None
    for a, b in zip(mine, cs_slices):
        wr = abs(a["weight"] - b["weight"]) / max(abs(b["weight"]), 1e-9)
        ur = abs(a["u"] - b["porePressure"]) / max(abs(b["porePressure"]), 1.0)
        if wr > dw:
            dw, worst = wr, (a["x_left"], a["weight"], b["weight"])
        du = max(du, ur)
    return {"max_rel_weight": dw, "max_rel_u": du, "worst_weight": worst, "n": len(edges)}


def v082_model(variant: str) -> dict:
    """Slide2 #27 / cSlope V082a-d (Sharma 1996, XSTABL; manual de verificación de Slide2, problema 27), en SI.
    a: grieta seca de 11 ft; b: grieta con 6 ft de agua; c: capa de resistencia cero; d: igual a c, con búsqueda.
    Geometría y propiedades: Tabla 27.1 y Fig. 27.1 del manual (la línea freática se lee de la figura; lecturas ya
    versionadas en verification/cases/V082a.json)."""
    base = copy.deepcopy(load_case("V082a")["model"])
    m = copy.deepcopy(base)
    m["version"] = "0.10"
    m["meta"] = {"id": f"V082{variant}-hu", "title": f"Slide2 #27 / V082{variant}: Hu automático (cos²α)", "notes": "X56"}
    a = m["analysis"]
    if variant == "a":
        pass
    elif variant == "b":
        a["tension_crack"] = {"depth": 3.3528, "water_fill": 0.54545}
    else:
        a.pop("tension_crack", None)
        # capa de resistencia cero: la segunda región pasa a la unidad 2 (undrained, su = 0: el original de cSlope y de Slide2)
        m["regions"][0]["material"] = "soil_2_zero_strength"
    m["materials"][0]["hu"] = "auto"
    if variant == "d":
        a.pop("surface")
        a["search"] = {"type": "circular_entry_exit", "n_entry": 20, "n_exit": 20, "n_radius": 20, "max_radius_factor": 5.0,
                       "entry": [36.576, 54.864], "exit": [11.5824, 21.336], "min_width": None, "refine": True}
    return m


# =========================================================================== B̄ (exceso de presión por carga)
def fill_weight_of(dm, polys, s, use_sat=False):
    """Peso, sobre la cuerda de la base, de los materiales marcados `bbar_fill` (γ del material; cSlope usa γ)."""
    from shapely.geometry import Polygon  # noqa: PLC0415
    xl, xr, BIG = s["x_left"], s["x_right"], 1e6
    above = Polygon([(xl, s["y_base_left"]), (xr, s["y_base_right"]), (xr, BIG), (xl, BIG)])
    W = 0.0
    for i, poly in polys:
        mt = dm["materials"][i]
        if not mt.get("_bbar_fill"):
            continue
        piece = poly.intersection(above)
        if not piece.is_empty:
            W += (mt.get("unit_weight_sat") if use_sat and mt.get("unit_weight_sat") else mt["unit_weight"]) * piece.area
    return W


def bbar_cb(form="F3", zone="load_only", init_u="line", ru_mode="add", loads=None):
    """Devuelve un `extra_cb` de `proto_slices` con la regla de B̄.

    form: "F1" (cSlope: carga con `ratio` propio por material) o "F3" (B̄ del material de la base para todas las fuentes).
    zone: "none" = sin regla; "load_only" = «sin exceso donde u inicial ≤ 0» solo en cargas (lo que hace cSlope);
          "all" = en cargas y en el peso del relleno (SLOPE/W §6.4 requisito 4, Slide2).
    init_u: u inicial de la regla: "line" (solo la línea, como cSlope) o "line+ru" (la línea o ru; Slide2: «si Ru = 0 no se crea exceso»).
    ru_mode: "add" (el exceso se suma a ru, A2) o "replace" (ru sustituye al exceso).
    """
    def cb(slices, dm, ext, gw):
        polys = region_polys(dm)
        mats = dm["materials"]
        for mt in mats:
            mt["_bbar_fill"] = bool(ext["mat"].get(mt["id"], {}).get("bbar_fill"))
        out = []
        for s in slices:
            if s["weight"] == 0 and s["tan_phi"] == 0 and s["cohesion"] == 0:
                out.append(s)
                continue
            mt = mats[s["material"]]
            e = ext["mat"].get(mt["id"], {})
            B = e.get("bbar", 0.0) or 0.0
            u0 = s["pore_pressure"]
            u_init = s["_u_line"] if init_u == "line" else (s["_u_line"] if mt.get("ru") is None else u0)
            allow_load = (zone == "none") or u_init > 0
            allow_fill = (zone in ("none", "load_only")) or u_init > 0
            du = 0.0
            if B != 0.0 and allow_fill:
                du += B * fill_weight_of(dm, polys, s) / s["width"]
            for ld in loads or []:
                ov = min(s["x_right"], ld["x2"]) - max(s["x_left"], ld["x1"])
                if ov <= 0 or not allow_load:
                    continue
                if form == "F1":
                    r = next((q["ratio"] for q in ld.get("excess_pore_pressure", []) if q["material"] == mt["id"]), 0.0)
                    du += r * ld["q"] * ov / s["width"]
                elif ld.get("excess_pore_pressure") is True:
                    du += B * ld["q"] * ov / s["width"]
            if ru_mode == "replace" and mt.get("ru") is not None:
                du = 0.0
            s["pore_pressure"] = u0 + du
            s["_du"] = du
            out.append(s)
        return out
    return cb


def v104_model(step: str, bbar=1.0, ru=0.4, q=10.0) -> dict:
    """V104b-d: terraplén sobre arcilla, tutorial de B̄ (cSlope V104a-d, MIT; el tutorial público de B̄ de Slide2).
    b: B̄ por el peso del relleno; c: + carga de 10 kPa en la cresta con exceso; d: + ru = 0.4 en el relleno."""
    m = copy.deepcopy(load_case("V104a")["model"])
    m["version"] = "0.10"
    m["meta"] = {"id": f"V104{step}-bbar", "title": f"Terraplén sobre arcilla, B̄ = {bbar} (paso {step})", "notes": "X56"}
    for mt in m["materials"]:
        if mt["id"] == "embankment":
            mt["bbar_fill"] = True
        else:
            mt["bbar"] = bbar
    if step in ("c", "d"):
        m["loads"] = [{"type": "udl", "id": "q_cresta", "x1": 13.0, "x2": 20.6, "q": q, "excess_pore_pressure": True}]
    if step == "d":
        for mt in m["materials"]:
            if mt["id"] == "embankment":
                mt["ru"] = ru
    return m


# =========================================================================== grilla de presiones
class PoreGrid:
    """Grilla de presión de poros (x, y, v) con método de interpolación y política fuera de la envolvente.

    quantity: "pore_pressure" (v = u), "pressure_head" (v = hp; u = γw·hp), "total_head" (v = H; u = γw·(H − y)).
    method: "tin" (Delaunay lineal), "tps" (spline de placa delgada global), "ltps" (local, 10 vecinos), "idw" (Shepard, p = 2, 8 vecinos).
    outside (solo `tin`): "secondary" (Slide2: método secundario = TPS local), "nearest", "error".
    El valor negativo se recorta a 0 (A5: sin succión).
    """

    def __init__(self, points, quantity="pore_pressure", method="tin", outside="secondary", gw=9.81, k=10):
        from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator, RBFInterpolator  # noqa: PLC0415
        from scipy.spatial import Delaunay, cKDTree  # noqa: PLC0415
        self.P = np.asarray(points, float)
        self.xy, self.v = self.P[:, :2], self.P[:, 2]
        self.q, self.method, self.outside, self.gw = quantity, method, outside, gw
        self.n_outside = 0
        self.n_query = 0
        self.n_fallback = 0
        self.tree = cKDTree(self.xy)
        if method == "tin":
            self.hull = Delaunay(self.xy)
            self.lin = LinearNDInterpolator(self.hull, self.v)
        if method == "tps":
            self.rbf = RBFInterpolator(self.xy, self.v, kernel="thin_plate_spline")
        self.ltps_k = min(k, len(self.v))
        if method in ("ltps", "tin") and len(self.v) >= 3:
            self.rbf_l = RBFInterpolator(self.xy, self.v, kernel="thin_plate_spline", neighbors=self.ltps_k)
        self.near = NearestNDInterpolator(self.xy, self.v)

    def _local(self, p):
        """TPS local; si falla (vecinos colineales) -> IDW (Slide2: «si Local TPS falla -> Inverse Distance»)."""
        try:
            return float(self.rbf_l(p)[0])
        except np.linalg.LinAlgError:
            self.n_fallback += 1
            return self._idw(p)

    def _idw(self, p):
        kk = min(8, len(self.v))
        d, i = self.tree.query(p[0], k=kk)
        d = np.atleast_1d(d)
        i = np.atleast_1d(i)
        if d[0] < 1e-12:
            return float(self.v[i[0]])
        w = 1.0 / d ** 2
        return float(np.sum(w * self.v[i]) / np.sum(w))

    def value(self, x, y):
        self.n_query += 1
        p = np.array([[x, y]])
        m = self.method
        if m == "tin":
            val = float(self.lin(p)[0])
            if math.isnan(val):
                self.n_outside += 1
                if self.outside == "error":
                    raise ValueError(f"fuera de la envolvente: ({x:.3f}, {y:.3f})")
                val = float(self.near(p)[0]) if self.outside == "nearest" else self._local(p)
            return val
        if m == "tps":
            return float(self.rbf(p)[0])
        if m == "ltps":
            return self._local(p)
        if m == "idw":
            return self._idw(p)
        raise ValueError(m)

    def u(self, x, y):
        v = self.value(x, y)
        if self.q == "pore_pressure":
            u = v
        elif self.q == "pressure_head":
            u = self.gw * v
        else:
            u = self.gw * (v - y)
        return max(0.0, u)


def grid_cb(grids: dict, mat_grid: dict, wt_line=None, u_arc_circle=None, gw=9.81):
    """extra_cb que sustituye u en los materiales con grilla. `wt_line`: «con *Water Table*, u = 0 sobre ella y la grilla
    debajo» (Slide2, ayuda *Water Pressure Grid*). Las dovelas se evalúan en (x_mid, y de la base)."""
    def cb(slices, dm, ext, g):
        out = []
        for s in slices:
            mt = dm["materials"][s["material"]] if not (s["weight"] == 0 and s["tan_phi"] == 0) else None
            if mt is not None and mt["id"] in mat_grid:
                xm = 0.5 * (s["x_left"] + s["x_right"])
                ym = 0.5 * (s["y_base_left"] + s["y_base_right"])
                if u_arc_circle:
                    c = u_arc_circle
                    ym = c["yc"] - math.sqrt(c["r"] ** 2 - (xm - c["xc"]) ** 2)
                if wt_line is not None and ym >= _line_y(wt_line, xm):
                    s["pore_pressure"] = 0.0
                else:
                    s["pore_pressure"] = grids[mat_grid[mt["id"]]].u(xm, ym)
            out.append(s)
        return out
    return cb


def grid_from_line(line, gw, xs=None, ys=None, quantity="pore_pressure", below_only=False, margin=0.0):
    """Puntos de una grilla generados desde una piezométrica: columnas en los vértices (y otras x), filas en `ys` y sobre la línea.
    pore_pressure: u = γw·max(0, y_line − y); total_head: H = y_line(x)."""
    xs = sorted(set(xs if xs is not None else [p[0] for p in line]))
    pts = []
    for x in xs:
        yl = _line_y(line, x)
        rows = sorted(set(list(ys) + [yl])) if ys is not None else [yl]
        for y in rows:
            if below_only and y > yl + 1e-12:
                continue
            if quantity == "pore_pressure":
                pts.append((x, y, gw * max(0.0, yl - y)))
            elif quantity == "total_head":
                pts.append((x, y, yl))
            else:
                pts.append((x, y, max(0.0, yl - y)))
    return pts


def proto_search(model10, start, nslices=50, maxfev=140, cb_factory=None, **kw):
    """Mínimo local de FS (Bishop del prototipo) sobre círculos (xc, yc, r), por Nelder-Mead desde `start`.
    `cb_factory(circle)` -> extra_cb (lo necesitan la grilla y B̄). Devuelve (FS, círculo, n_evaluaciones)."""
    from scipy.optimize import minimize  # noqa: PLC0415
    cnt = [0]

    def f(p):
        cnt[0] += 1
        c = {"xc": float(p[0]), "yc": float(p[1]), "r": float(p[2])}
        try:
            cb = cb_factory(c) if cb_factory else None
            F, _, _ = proto_fos(model10, c, nslices=nslices, extra_cb=cb, **kw)
        except Exception:  # noqa: BLE001
            return 10.0
        return F if math.isfinite(F) and F > 0 else 10.0

    x0 = [start["xc"], start["yc"], start["r"]]
    sc = max(1.0, start["r"] * 0.04)
    simplex = [x0, [x0[0] + sc, x0[1], x0[2]], [x0[0], x0[1] + sc, x0[2]], [x0[0], x0[1], x0[2] + sc]]
    res = minimize(f, x0, method="Nelder-Mead", options={"maxfev": maxfev, "xatol": 1e-3, "fatol": 1e-8, "initial_simplex": simplex})
    c = {"xc": float(res.x[0]), "yc": float(res.x[1]), "r": float(res.x[2])}
    return float(res.fun), c, cnt[0]


def slide2_12_model(exact=True) -> dict:
    """Slide2 #12 (Lanester, Pilot et al. 1982): geometría de la Fig. 12.1, propiedades de la Tabla 12.1, grilla de la Tabla 12.2
    (u en kPa), grieta seca de 4 m y 30 dovelas; freática en y = 10 (la «W» de la figura). Todo del manual público."""
    pts = [(26.5, 9, 20), (31.5, 8.5, 20), (10.5, 9.3, 40), (16, 9.3, 40), (21, 9.3, 40), (26.5, 7.5, 40), (31.5, 6.8, 40),
           (10.5, 8.5, 60), (16, 8.5, 60), (21, 8.2, 60), (26.5, 6, 60), (31.5, 5, 60), (10.5, 7.5, 80), (16, 7.5, 80),
           (21, 5.6, 80), (26, 4.2, 80), (31.5, 3, 80), (10.5, 6, 100), (16, 5, 100), (21, 4.5, 100), (26, 2.5, 100), (31.5, 1.3, 100)]
    mats = [
        {"id": "embankment", "name": "embankment", "model": "mohr_coulomb", "unit_weight": 18.2, "unit_weight_sat": None, "cohesion": 30.0, "friction_angle": 31.0, "ru": None},
        {"id": "soft_clay", "name": "soft clay", "model": "mohr_coulomb", "unit_weight": 14.0, "unit_weight_sat": None, "cohesion": 4.0, "friction_angle": 37.0, "ru": None, "pore_grid": "g12"},
        {"id": "silty_clay", "name": "silty clay", "model": "mohr_coulomb", "unit_weight": 13.2, "unit_weight_sat": None, "cohesion": 7.5, "friction_angle": 33.0, "ru": None, "pore_grid": "g12"},
        {"id": "sandy_clay", "name": "sandy clay", "model": "mohr_coulomb", "unit_weight": 13.7, "unit_weight_sat": None, "cohesion": 8.5, "friction_angle": 35.0, "ru": None, "pore_grid": "g12"},
    ]
    regs = [
        {"material": "embankment", "polygon": [[0, 10], [0, 14], [20, 14], [26, 10]]},
        {"material": "soft_clay", "polygon": [[0, 6], [0, 10], [40, 10], [40, 6]]},
        {"material": "silty_clay", "polygon": [[0, 4], [0, 6], [40, 6], [40, 4]]},
        {"material": "sandy_clay", "polygon": ([[0, 1.3], [0, 4], [40, 4], [40, 1.3], [31.5, 1.3], [26, 1.0], [10, 1.0]] if exact
                                               else [[0, 1], [0, 4], [40, 4], [40, 1]])},
    ]
    return {
        "format": "opengeoslide", "version": "0.10",
        "meta": {"id": "S2-12", "title": "Slide2 #12, Lanester: grilla de u + grieta seca", "notes": "X56"},
        "units": "SI", "materials": mats, "regions": regs,
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 10], [40, 10]],
                  "pore_grids": [{"id": "g12", "quantity": "pore_pressure", "points": [list(p) for p in pts], "interpolation": "tps", "outside": "secondary"}]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": 30, "tolerance": 1e-05, "max_iterations": 500, "min_m_alpha": 0.2,
                     "tension_crack": {"depth": 4.0, "water_fill": 0.0},
                     "search": {"type": "circular_entry_exit", "n_entry": 16, "n_exit": 16, "n_radius": 12, "max_radius_factor": 5.0, "min_width": None, "refine": True}},
    }


def slide2_13_model(exact=True) -> dict:
    """Slide2 #13 (Cubzac-les-Ponts): Fig. 13.1, Tablas 13.1 y 13.2 (44 puntos de u en kPa); freática en y = 8; 25 dovelas."""
    pts = [(11.5, 4.5, 125), (11.5, 5.3, 100), (11.5, 6.8, 50), (11.5, 7.2, 25), (12.75, 3.35, 125), (12.75, 5.2, 100), (12.75, 6.8, 50),
           (12.75, 7.2, 25), (14, 2.3, 125), (14, 5.1, 100), (14, 6.8, 50), (14, 7.2, 25), (16, 2.3, 125), (16, 5.2, 100), (16, 6.8, 50),
           (16, 7.2, 25), (18, 2.3, 125), (18, 5.3, 100), (18, 6.8, 50), (18, 7.2, 25), (20, 1.15, 125), (20, 4.85, 100), (20, 6.8, 50),
           (20, 7.2, 25), (22, 0, 125), (22, 4.4, 100), (22, 6.8, 50), (22, 7.2, 25), (24.5, 3.75, 100), (24.5, 6.45, 50), (24.5, 7.2, 25),
           (27, 3.1, 100), (27, 6.1, 50), (27, 7.2, 25), (29.75, 1.55, 100), (29.75, 5.55, 50), (29.75, 7.2, 25), (32.5, 0, 100),
           (32.5, 5, 50), (32.5, 7.2, 25), (37.25, 4.7, 50), (37.25, 6.85, 25), (42, 4.4, 50), (42, 6.5, 25)]
    mats = [
        {"id": "embankment", "name": "Embankment", "model": "mohr_coulomb", "unit_weight": 21.2, "unit_weight_sat": None, "cohesion": 0.0, "friction_angle": 35.0, "ru": None},
        {"id": "upper_clay", "name": "Upper Clay", "model": "mohr_coulomb", "unit_weight": 15.5, "unit_weight_sat": None, "cohesion": 10.0, "friction_angle": 24.0, "ru": None, "pore_grid": "g13"},
        {"id": "lower_clay", "name": "Lower Clay", "model": "mohr_coulomb", "unit_weight": 15.5, "unit_weight_sat": None, "cohesion": 10.0, "friction_angle": 28.4, "ru": None, "pore_grid": "g13"},
    ]
    regs = [
        {"material": "embankment", "polygon": ([[0, 9], [0, 13.5], [20, 13.5], [26.5, 9]] if exact else [[0, 9], [0, 13.5], [20, 13.5], [27, 9]])},
        {"material": "upper_clay", "polygon": [[0, 6], [0, 9], [44, 9], [44, 6]]},
        {"material": "lower_clay", "polygon": [[0, 0], [0, 6], [44, 6], [44, 0]]},
    ]
    return {
        "format": "opengeoslide", "version": "0.10",
        "meta": {"id": "S2-13", "title": "Slide2 #13, Cubzac-les-Ponts: grilla de u", "notes": "X56"},
        "units": "SI", "materials": mats, "regions": regs,
        "water": {"unit_weight": 9.81, "piezometric_line": [[0, 8], [44, 8]],
                  "pore_grids": [{"id": "g13", "quantity": "pore_pressure", "points": [list(p) for p in pts], "interpolation": "tps", "outside": "secondary"}]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": 25, "tolerance": 1e-05, "max_iterations": 500, "min_m_alpha": 0.2,
                     "search": {"type": "circular_entry_exit", "n_entry": 16, "n_exit": 16, "n_radius": 12, "max_radius_factor": 5.0, "min_width": None, "refine": True}},
    }


def ground_y(model, x):
    from shapely.geometry import LineString  # noqa: PLC0415
    best = None
    for _, p in region_polys(model):
        seg = p.intersection(LineString([(x, -1e6), (x, 1e6)]))
        if not seg.is_empty:
            best = seg.bounds[3] if best is None else max(best, seg.bounds[3])
    return best


def circles_entry_exit(model, xa_rng, xb_rng, na=14, nb=14, nf=8, fmax=4.0, direction=+1):
    """Círculos por entrada (xa) y salida (xb) sobre el terreno y relación r/(cuerda/2) en [1.02, fmax] (como la búsqueda del motor).
    direction = +1: desliza hacia +x (entrada a la izquierda, salida a la derecha)."""
    out = []
    for xa in np.linspace(*xa_rng, na):
        for xb in np.linspace(*xb_rng, nb):
            if (xb - xa) * direction <= 1.0:
                continue
            ya, yb = ground_y(model, xa), ground_y(model, xb)
            if ya is None or yb is None:
                continue
            mx, my = 0.5 * (xa + xb), 0.5 * (ya + yb)
            ch = math.hypot(xb - xa, yb - ya)
            for f in np.geomspace(1.02, fmax, nf):
                r = f * ch / 2
                off = math.sqrt(max(r * r - (ch / 2) ** 2, 0.0))
                nx, ny = -(yb - ya) / ch, (xb - xa) / ch
                if ny < 0:
                    nx, ny = -nx, -ny
                out.append({"xc": mx + nx * off, "yc": my + ny * off, "r": r})
    return out


def sweep(model10, circles, variants, nslices=50, u_arc=True, rule="tramo", log=None):
    """Para cada círculo: un solo CLI (rebanado y términos del agua embalsada); cada variante recalcula u y resuelve.
    variants: {nombre: fn(circle) -> extra_cb(slices, dm, ext, gw)}. Devuelve {nombre: [(FS, círculo), ...]}."""
    res = {k: [] for k in variants}
    for c in circles:
        try:
            sl, info, fm = proto_slices(model10, c, nslices, u_arc=u_arc, rule=rule)
        except Exception:  # noqa: BLE001
            continue
        gw = (fm.get("water") or {}).get("unit_weight", 9.81)
        for name, mk in variants.items():
            s2 = [dict(s) for s in sl]
            try:
                s2 = mk(c)(s2, fm, None, gw)
                F = bishop(s2)
            except Exception:  # noqa: BLE001
                continue
            if math.isfinite(F) and F > 0:
                res[name].append((F, c))
    return res


SLIDE2_DIR = os.path.join(HOME, "Documentos/OpenGeoSlide/referencias/slide2-9.045/Example_Files/Slope_Stability_Verification")


def sli_grid_points(num: int):
    """Puntos (x, y, v) de la sección `pore pressures:` del .sli de Slide2 (solo para medir; no se copian a las filas versionadas)."""
    import zipfile  # noqa: PLC0415
    z = zipfile.ZipFile(os.path.join(SLIDE2_DIR, f"slope stability #{num:03d}.slim"))
    name = [n for n in z.namelist() if n.endswith(".sli")][0]
    L = z.read(name).decode("latin1").splitlines()
    i = [k for k, ln in enumerate(L) if ln.strip().startswith("pore pressures:")][0]
    pts = []
    for ln in L[i + 1:]:
        mm = re.match(r"^\s*\d+\s+x:\s*(\S+)\s+y:\s*(\S+)\s+v:\s*(\S+)", ln)
        if not mm:
            break
        pts.append(tuple(float(g) for g in mm.groups()))
    return pts


def slide2_10_model(points) -> dict:
    """Slide2 #10 (ACADS 5, Giam & Donald 1989): Fig. 10.1 (excavación 1:2, agua embalsada a y = 26 y freática hasta (65, 32)),
    Tabla 10.1 (c' = 11, φ' = 28, γ = 20), grilla de **carga total** (137 puntos, solo en el .sli), TIN, 25 dovelas."""
    return {
        "format": "opengeoslide", "version": "0.10",
        "meta": {"id": "S2-10", "title": "Slide2 #10, ACADS 5: grilla de carga total + agua embalsada", "notes": "X56"},
        "units": "SI",
        "materials": [{"id": "soil", "name": "soil", "model": "mohr_coulomb", "unit_weight": 20.0, "unit_weight_sat": None, "cohesion": 11.0,
                       "friction_angle": 28.0, "ru": None, "pore_grid": "g10"}],
        "regions": [{"material": "soil", "polygon": [[15, 25], [30, 25], [50, 35], [65, 35], [65, 20], [15, 20]]}],
        "water": {"unit_weight": 9.81, "piezometric_line": [[15, 26], [32, 26], [65, 32]],
                  "pore_grids": [{"id": "g10", "quantity": "total_head", "points": [list(p) for p in points], "interpolation": "tin", "outside": "secondary"}]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": 25, "tolerance": 1e-05, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 34.608, "yc": 43.194, "r": 19.353}},
    }


def slide2_11_model(points) -> dict:
    """Slide2 #11 (Saint-Alban, Pilot et al. 1982): Fig. 11.1, Tabla 11.1, grilla de **presión de poros** (solo en el .sli), TPS."""
    return {
        "format": "opengeoslide", "version": "0.10",
        "meta": {"id": "S2-11", "title": "Slide2 #11, Saint-Alban: grilla de u", "notes": "X56"},
        "units": "SI",
        "materials": [
            {"id": "embankment", "name": "embankment", "model": "mohr_coulomb", "unit_weight": 18.8, "unit_weight_sat": None, "cohesion": 0.0, "friction_angle": 44.0, "ru": None},
            {"id": "clay", "name": "clay foundation", "model": "mohr_coulomb", "unit_weight": 16.68, "unit_weight_sat": None, "cohesion": 2.0, "friction_angle": 28.0, "ru": None, "pore_grid": "g11"}],
        "regions": [{"material": "embankment", "polygon": [[0, 8], [0, 12], [8, 12], [14, 8]]},
                    {"material": "clay", "polygon": [[0, 0], [0, 8], [22, 8], [22, 0]]}],
        "water": {"unit_weight": 9.81,
                  "pore_grids": [{"id": "g11", "quantity": "pore_pressure", "points": [list(p) for p in points], "interpolation": "tps", "outside": "secondary"}]},
        "slope": {"direction": "auto"},
        "analysis": {"methods": ["bishop"], "slices": 25, "tolerance": 1e-05, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": 12.169, "yc": 12.814, "r": 8.4}},
    }


# =========================================================================== D1: pilote de Ito-Matsui con ru bajo agua embalsada
def ito_matsui_paper(s, d, phi_deg):
    d2 = s - d
    if phi_deg < 0.01:
        return s * (3 * math.log(s / d2) + d / d2 * math.tan(math.pi / 8)) - 2 * d, d
    phi = math.radians(phi_deg)
    n = math.tan(math.pi / 4 + 0.5 * phi) ** 2
    sn, tp = math.sqrt(n), math.tan(phi)
    x = sn * tp + n - 1
    ratio = (s / d2) ** x
    e = math.exp(d / d2 * n * tp * math.tan(math.pi / 8 + 0.25 * phi))
    g = (2 * tp + 2 * sn + 1 / sn) / x
    a1 = s * ratio * ((e - 2 * sn * tp - 1) / (n * tp) + g) - (s * g - 2 * d2 / sn)
    a2 = (s * ratio * e - d2) / n
    return a1, a2


def ito_matsui_force(c, phi_deg, gamma, spacing, d, y_top, y_cross, z_water, gw, ru, rule="engine", n=4000):  # ru=None: u de la línea
    """∫ p dy de y_cross a y_top (suelo homogéneo, columna sin γsat); p = c·A1 + σ′v·A2 (E15i-2).
    rule="engine": σ′v = σtotal − ru·σsuelo, con σtotal que incluye el agua libre (reinforcement.rs 1494-1513).
    rule="ru_total": σ′v = (1 − ru)·(σsuelo + V), la regla del rebanado (water.rs 416-419)."""
    a1, a2 = ito_matsui_paper(spacing, d, phi_deg)
    a1b, a2b = ito_matsui_paper(spacing, d, 0.0)
    a1, a2 = max(a1, a1b), max(a2, a2b)
    V = gw * max(0.0, z_water - y_top)
    F = 0.0
    ys = np.linspace(y_cross, y_top, n + 1)
    ym = 0.5 * (ys[1:] + ys[:-1])
    for y in ym:
        s_soil = gamma * (y_top - y)
        if ru is None:
            sig = max(0.0, s_soil + V - gw * max(0.0, z_water - y))
        elif rule == "engine":
            sig = max(0.0, s_soil + V - ru * s_soil)
        else:
            sig = max(0.0, (1 - ru) * (s_soil + V))
        F += (c * a1 + sig * a2) * (ys[1] - ys[0])
    return F
