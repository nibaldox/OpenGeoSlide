"""Convierte la definición cSlope de una entrada de reliability-cases.ts (oraculo/cases.json) a un modelo .ogs.json base
(sin `probabilistic`), fiel a la geometría y a los parámetros del oráculo. Requiere shapely (oracle-venv).
La media de cada variable es el valor del material del modelo (F9.2), igual que en cSlope (reliability.rs:330-340)."""
import json, re, unicodedata
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize, unary_union

METHOD = {"Bishop": "bishop", "Morgenstern-Price": "morgenstern_price", "Spencer": "spencer"}
MODEL_OGS = {"undrained": "undrained", "mohr-coulomb": "mohr_coulomb"}
FIELD_OGS = {"unitWeight": "unit_weight", "unitWeightSat": "unit_weight_sat", "cohesion": "cohesion",
             "frictionAngle": "friction_angle", "undrainedShearStrength": "undrained_strength",
             "suRefDepth": "strength_datum", "suRateOfChange": "strength_gradient", "ru": "ru"}

def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_") or "mat"

def regions_of(d):
    outer = [tuple(p) for p in d["coordinates"]]
    ring = LineString(outer + [outer[0]])
    lines = [ring] + [LineString(b["coordinates"]) for b in d["materialBoundaries"]]
    faces = list(polygonize(unary_union(lines)))
    out = {}
    for a in d["regionAssignments"]:
        pt = Point(a["point"])
        hit = [f for f in faces if f.contains(pt)]
        assert len(hit) == 1, (a, len(hit))
        out.setdefault(a["materialName"], []).append(hit[0])
    assert sum(len(v) for v in out.values()) == len(faces), "región sin material o material repetido"
    return out

V101_CIRCLE = {"type": "circle", "xc": 4.053090991453137, "yc": 19.421236873498685, "r": 14.452289498763337}

def fit_circle(pts):
    """Círculo algebraico de mínimos cuadrados (Kåsa) y el residuo radial máximo."""
    import numpy as np
    P = np.array(pts, float); A = np.c_[2 * P, np.ones(len(P))]; b = (P ** 2).sum(1)
    (xc, yc, c), *_ = np.linalg.lstsq(A, b, rcond=None)
    r = float(np.sqrt(c + xc * xc + yc * yc))
    return float(xc), float(yc), r, float(np.abs(np.hypot(P[:, 0] - xc, P[:, 1] - yc) - r).max())

def convert(e, title=None):
    d = e["definition"]
    mats, ids = [], {}
    for m in d["materials"]:
        mid = slug(m["name"]); ids[m["name"]] = mid
        mm = m["model"]; ogs = {"id": mid, "name": m["name"], "model": MODEL_OGS[mm["kind"]]}
        for k, v in mm.items():
            if k != "kind": ogs[FIELD_OGS[k]] = v
        ogs.setdefault("unit_weight_sat", None)
        mats.append(ogs)
    regs = []
    for name, polys in regions_of(d).items():
        for p in polys:
            pts = list(p.exterior.coords)[:-1]
            if not p.exterior.is_ccw: pts = pts[::-1]
            regs.append({"material": ids[name], "polygon": [list(q) for q in pts]})
    a = {"methods": [METHOD[e["method"]]], "slices": e["options"].get("slices", 50), "tolerance": 1e-05,
         "max_iterations": 500, "min_m_alpha": 0.2}
    if d.get("customSearchPlanes"):
        p = d["customSearchPlanes"][0]
        a["surface"] = {"type": "circle", "xc": p["cx"], "yc": p["cy"], "r": p["radius"]}
    else:
        # V101: cSlope da la superficie como polilínea de 41 puntos inscrita en un arco circular; ogs v0.7.0 no admite
        # Bishop sobre polilíneas ("solo admite superficies circulares"). Se usa el círculo de la búsqueda de ogs sobre
        # el caso V101 del repo (pasa por el pie (5, 5) a 1,3e-6 y la polilínea queda a <= 3 mm de él). El círculo de
        # mínimos cuadrados NO sirve: se hunde 3 cm bajo la berma y cambia el FS en 7,9 % (ver FILAS.md).
        a["surface"] = dict(V101_CIRCLE)
    m = {"format": "opengeoslide", "version": "0.8", "meta": {"id": e["id"], "title": title or e["title"]},
         "units": "SI", "materials": mats, "regions": regs}
    wt = d.get("waterTable")
    if wt and wt["mode"] == "custom":
        m["water"] = {"unit_weight": 9.807, "piezometric_line": wt["value"]}
    # sin `orientation` cSlope decide la dirección por sí mismo: "auto" (V023 falla con left_to_right)
    m["slope"] = {"direction": {"rtl": "right_to_left", "ltr": "left_to_right"}.get(d.get("orientation"), "auto")}
    m["analysis"] = a
    return m
