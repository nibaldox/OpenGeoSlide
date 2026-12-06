"""X57 · modelos de los casos (EM 1110-2-1902 ap. G, Slide2 #97-#101) y búsqueda de círculos.

Geometría del ejemplo del USACE: figs. G-5/G-6 del EM (dominio público). Geometría de #97-#99: solo está completa en el
`.sli` de Slide2 (la figura del manual público rotula pocas coordenadas): esas filas son `solo_slide2: true`; solo se
toman cifras (coordenadas, propiedades, niveles), nunca texto del archivo. #100-#101: Morgenstern (1963) y V069/V070.
"""
import json
import math
import os
import re
import zipfile

from shapely.geometry import Polygon
from shapely.ops import unary_union

import X57_lib as L

SLIDE2_DIR = os.path.join(L.HOME, "Documentos/OpenGeoSlide/referencias/slide2-9.045/Example_Files/Slope_Stability_Verification/")
GW = 62.4  # γw de las cifras del EM y de Slide2 (pcf)


# --------------------------------------------------------------------------------------------------------------
# lectura numérica del .sli (solo coordenadas, propiedades y niveles)
# --------------------------------------------------------------------------------------------------------------
def read_sli(name):
    z = zipfile.ZipFile(SLIDE2_DIR + name)
    sli = [x for x in z.namelist() if x.endswith(".sli")][0]
    t = z.read(sli).decode("latin-1").replace("\r", "")
    L_ = t.split("\n")
    out = {"file": name}
    mats = {}
    for ln in L_:
        m = re.match(r"\s+(soil\d+)\s*=\s*(.*)", ln)
        if m:
            kv = dict(re.findall(r"(\w+):\s*(-?[\d.eE+-]+)", m.group(2)))
            mats[m.group(1)] = {k: float(v) for k, v in kv.items() if k in ("c", "phi", "uw", "rd_undrained", "rd_cr", "rd_phir", "bbar", "wtable")}
    i = L_.index("vertices:")
    V = {}
    j = i + 1
    while L_[j].strip():
        m = re.match(r"\s*(\d+)\s+x:\s*(\S+)\s+y:\s*(\S+)", L_[j])
        V[int(m.group(1))] = (float(m.group(2)), float(m.group(3)))
        j += 1
    k = L_.index("cells:")
    tri = []
    j = k + 1
    while L_[j].strip():
        m = re.match(r"\s*\d+\s+vertices:\s*\[([\d,]+)\]\s*material:\s*(\S+)", L_[j])
        if m:
            tri.append(([int(x) for x in m.group(1).split(",")], m.group(2)))
        j += 1
    for key in ("water table", "drawdown line"):
        for idx, ln in enumerate(L_):
            if ln.startswith(key + ":"):
                m = re.search(r"vertices:\s*\[([\d,]+)\]", L_[idx + 1])
                out[key] = [V[int(x)] for x in m.group(1).split(",")]
    out["materials"] = mats
    out["slices_sli"] = [int(x) for x in re.findall(r"slices:\s*(\d+)", t)][:1]
    by = {}
    for ids, m in tri:
        by.setdefault(m, []).append(Polygon([V[i] for i in ids]).buffer(0))
    out["regions"] = {m: unary_union(ps) for m, ps in by.items()}
    return out


def _polys(geom):
    if geom.is_empty:
        return []
    if geom.geom_type == "Polygon":
        return [geom]
    return [g for g in geom.geoms if g.geom_type == "Polygon" and g.area > 1e-9]


def _clean_coords(poly):
    pts = [(round(x, 6), round(y, 6)) for x, y in poly.exterior.coords][:-1]
    out = []
    for p in pts:
        if not out or out[-1] != p:
            out.append(p)
    return [list(p) for p in out]


def align_lines(a, b, xmin=None, xmax=None):
    """Dos polilíneas piezométricas con el mismo conjunto de abscisas (puntos colineales añadidos)."""
    xs = sorted(set([p[0] for p in a] + [p[0] for p in b]))

    def interp(line, x):
        for (x0, y0), (x1, y1) in zip(line, line[1:]):
            if x0 <= x <= x1:
                return y0 if x1 == x0 else y0 + (y1 - y0) * (x - x0) / (x1 - x0)
        return line[0][1] if x < line[0][0] else line[-1][1]

    return [[x, interp(a, x)] for x in xs], [[x, interp(b, x)] for x in xs]


def base_doc(title, ident, regions, materials, line, n_slices, circle, method="bishop", units="imperial", gw=GW):
    return {
        "format": "opengeoslide", "version": "0.3", "meta": {"id": ident, "title": title}, "units": units,
        "materials": materials, "regions": regions,
        "water": {"unit_weight": gw, "piezometric_line": line},
        "slope": {"direction": "auto"},
        "analysis": {"methods": [method], "slices": n_slices, "tolerance": 1e-5, "max_iterations": 500, "min_m_alpha": 0.2,
                     "surface": {"type": "circle", "xc": circle[0], "yc": circle[1], "r": circle[2]}},
    }


# --------------------------------------------------------------------------------------------------------------
# EM 1110-2-1902 ap. G, fig. G-5 / G-6
# --------------------------------------------------------------------------------------------------------------
USACE_POLY = [[0, -20], [0, 0], [222, 74], [312, 110], [380, 110], [380, -20]]
USACE_CIRCLE = (169.5, 210.0, 210.0)


def usace_stage_models(pool_before, pool_after=24.0, n=12, circle=USACE_CIRCLE):
    mat = [{"id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0, "cohesion": 0.0, "friction_angle": 30.0}]
    reg = [{"material": "dam", "polygon": USACE_POLY}]
    b = base_doc("USACE G-5 antes", "usace-g5-before", reg, mat, [[0, pool_before], [380, pool_before]], n, circle)
    a = base_doc("USACE G-5 despues", "usace-g5-after", reg, mat, [[0, pool_after], [380, pool_after]], n, circle)
    return b, a, [(1200.0, 16.0)]


# --------------------------------------------------------------------------------------------------------------
# Slide2 #97-#99 (solo_slide2)
# --------------------------------------------------------------------------------------------------------------
def dam_from_sli(name, cr_override=None):
    """Modelo de presa de un `.sli` de desembalse: devuelve (regions, materials, env, line_before, line_after)."""
    s = read_sli(name)
    mats, regs, env, ids = [], [], [], []
    for k, (mname, geom) in enumerate(sorted(s["regions"].items())):
        p = s["materials"][mname]
        mid = f"m{k + 1}"
        ids.append(mname)
        mats.append({"id": mid, "name": mname, "model": "mohr_coulomb", "unit_weight": p["uw"], "cohesion": p["c"], "friction_angle": p["phi"]})
        for poly in _polys(geom):
            regs.append({"material": mid, "polygon": _clean_coords(poly)})
        e = None
        if p.get("rd_undrained", 0) == 1:
            cr = p["rd_cr"] if not cr_override or mname not in cr_override else cr_override[mname]
            e = (cr, p["rd_phir"])
        env.append(e)
    xs = [x for r in regs for x, _ in r["polygon"]]
    xmin, xmax = min(xs), max(xs)
    lb, la = align_lines(s["water table"], s["drawdown line"])
    return {"regions": regs, "materials": mats, "env": env, "names": ids, "line_before": lb, "line_after": la, "xrange": (xmin, xmax), "slices_sli": s["slices_sli"]}


def stage_docs(dam, circle, n, title, ident):
    b = base_doc(title + " antes", ident + "-before", dam["regions"], dam["materials"], dam["line_before"], n, circle)
    a = base_doc(title + " despues", ident + "-after", dam["regions"], dam["materials"], dam["line_after"], n, circle)
    return b, a


def _boundaries(dam):
    if "_bnd" not in dam:
        from shapely.geometry import LineString
        lines = []
        for r in dam["regions"]:
            pts = r["polygon"]
            lines.append(LineString(pts + [pts[0]]))
        dam["_bnd"] = unary_union(lines)
    return dam["_bnd"]


def tie_slices(dam, slices, tol=1e-6):
    """Dovelas cuya cuerda de la base queda sobre una frontera de materiales (el material se decide por ruido de redondeo)."""
    from shapely.geometry import Point
    bnd = _boundaries(dam)
    out = []
    for i, s in enumerate(slices):
        if s["width"] < 1e-9:
            continue
        xm = 0.5 * (s["x_left"] + s["x_right"])
        ym = 0.5 * (s["y_base_left"] + s["y_base_right"])
        if Point(xm, ym).distance(bnd) < tol:
            out.append(i)
    return out


def eval_circle(dam, circle, n, method="dww", solvers=None, kc_clamp=True, strict=True):
    """FS final (y etapas) de un círculo; None si el CLI no resuelve la superficie o (strict) si una cuerda cae sobre una frontera."""
    b, a = stage_docs(dam, circle, n, "t", "t")
    try:
        sb, rb = L.cli_slices(b)
        sa, ra = L.cli_slices(a)
    except Exception:
        return None
    if not sb or not sa or len(sb) != len(sa) or rb["status"] != "converged" or ra["status"] != "converged":
        return None
    if strict and tie_slices(dam, sa):
        return None
    try:
        return L.rapid_drawdown(sb, sa, dam["env"], method, kc_clamp=kc_clamp, solvers=solvers)
    except AssertionError:
        return None


def stable_eval(dam, circle, n, method="dww", solvers=None, delta=0.01, tol=2e-3):
    """FS del círculo y su estabilidad frente a una sacudida de ±delta en cada coordenada.

    Un círculo cuya base roza una frontera de capas puede cambiar de material por ruido de redondeo (la cuerda de una dovela
    queda exactamente sobre la frontera): el FS salta un 6 % entre dos círculos que difieren 1e-4. Esos círculos no son un
    mínimo creíble. Devuelve (res, spread) con spread = máx |FS_j − FS| / FS."""
    res = eval_circle(dam, circle, n, method, solvers)
    if not res or res.get("status") != "converged":
        return res, None
    f0 = res["fos"]
    spread = 0.0
    for k in range(3):
        for sgn in (-1, 1):
            c = list(circle)
            c[k] += sgn * delta
            r = eval_circle(dam, tuple(c), n, method, solvers)
            if not r or r.get("status") != "converged":
                continue
            spread = max(spread, abs(r["fos"] - f0) / f0)
    return res, spread


def search_critical(dam, n, method="dww", solvers=None, center_grid=None, seed=1, verbose=False, tol=2e-3):
    """Mínimo del FS final sobre círculos (malla gruesa + Nelder-Mead). Devuelve (fos, circle, resultado, evaluaciones).

    Un candidato que mejora el mejor valor se acepta solo si su vecindad es estable (`stable_eval`)."""
    from scipy.optimize import minimize
    import numpy as np
    xmin, xmax = dam["xrange"]
    ys = [y for r in dam["regions"] for _, y in r["polygon"]]
    ymax, ymin = max(ys), min(ys)
    H = ymax - ymin
    W = xmax - xmin
    evals = [0]
    cache = {}
    best = [1e3]

    def f(v):
        key = tuple(round(x, 4) for x in v)
        if key in cache:
            return cache[key]
        xc, yc, r = v
        evals[0] += 1
        if r <= 5 or yc - r > ymax:
            cache[key] = 1e3
            return 1e3
        res = eval_circle(dam, (xc, yc, r), n, method, solvers)
        val = res["fos"] if res and res.get("status") == "converged" and res["fos"] == res["fos"] else 1e3
        if val < best[0]:
            _, spread = stable_eval(dam, (xc, yc, r), n, method, solvers)
            if spread is None or spread > tol:
                val = 1e3
            else:
                best[0] = val
        cache[key] = val
        return val

    cands = []
    gx = np.linspace(xmin + 0.1 * W, xmax - 0.05 * W, 7)
    gy = np.linspace(ymax + 0.1 * H, ymax + 1.6 * H, 6)
    for xc in gx:
        for yc in gy:
            for rr in (np.linspace(0.6, 1.4, 5)):
                r = (yc - ymin) * rr
                v = f((xc, yc, r))
                if v < 1e2:
                    cands.append((v, (xc, yc, r)))
    cands.sort()
    bestv = (1e3, None)
    for v0, x0 in cands[:4]:
        r = minimize(f, x0, method="Nelder-Mead", options={"xatol": 1e-3, "fatol": 1e-7, "maxiter": 220})
        if r.fun < bestv[0]:
            bestv = (r.fun, tuple(r.x))
    if bestv[1] is None:
        return None
    res = eval_circle(dam, bestv[1], n, method, solvers)
    return bestv[0], bestv[1], res, evals[0]


# --------------------------------------------------------------------------------------------------------------
# Desembalse con B̄ (Slide2 #100/#101, Morgenstern 1963; casos versionados V069b y V070)
# --------------------------------------------------------------------------------------------------------------
MORG_POLY = [[0, 0], [300, 100], [373, 100], [373, 0]]       # V069b/V070 en pies (91,44 m = 300 ft; 30,48 m = 100 ft)
MORG_MAT = [{"id": "soil", "name": "Morgenstern soil", "model": "mohr_coulomb", "unit_weight": 124.8, "cohesion": 312.0, "friction_angle": 30.0}]
CIRCLE_100 = (87.280, 319.953, 318.831)      # fig. 100.2 del manual público de Slide2
CIRCLE_101 = (167.844, 236.387, 202.133)     # fig. 101.2


def morg_doc(line, circle, n=25, ident="morg"):
    return base_doc("Morgenstern", ident, [{"material": "soil", "polygon": MORG_POLY}], MORG_MAT, line, n, circle)


def bbar_drawdown_u(slices, h0, h1, bbar, gw=GW, rule_unsat=True, clip=True):
    """u final por dovela: u_pre − B̄·γw·(columna de agua retirada sobre el terreno), con u_pre de la línea inicial h0.

    rule_unsat : sin exceso donde la u inicial es ≤ 0 (Slide2, SLOPE/W §6.4).  clip : u final ≥ 0."""
    out = []
    for s in slices:
        yb = 0.5 * (s["y_base_left"] + s["y_base_right"])
        u_pre = gw * max(0.0, h0 - yb)
        removed = max(0.0, h0 - s["y_top_mid"]) - max(0.0, h1 - s["y_top_mid"])
        du = -bbar * gw * removed
        if rule_unsat and u_pre <= 0.0:
            du = 0.0
        u = u_pre + du
        out.append(max(0.0, u) if clip else u)
    return out
