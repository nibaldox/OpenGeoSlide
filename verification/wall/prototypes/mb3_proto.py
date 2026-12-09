#!/usr/bin/env python3
"""Prototipo MB3-E0b: muro continuo anclado con N estratos, napa, K·q y N filas de anclajes (`.ogw.json` 0.3 propuesto).

Solo biblioteca estándar. No es el motor: es el oráculo de exploración del bloque MB3. Lee la forma 0.3 propuesta
(briefs/MB3_E0.md) y entrega un informe en dict con:

  - `pressure`: las tres componentes por separado (envolvente aparente efectiva, K·q por estrato y agua neta) y el total;
  - `loads`: cargas de anclaje por áreas tributarias y por el método de la rótula (GEC 4 §5.3.3, fig. 34), viga continua
    sobre apoyos rígidos (reacciones, M por metro y M·a) y momentos de las tres vías;
  - `design`: por fila, largo libre (plano 45° + φ′/2, más χ), bulbo con su tramo z, los estratos que atraviesa y su
    adherencia;
  - `warnings` y `errors` (`bond_in_weak_stratum`, `continuous_beam_uplift`, `bond_density_mismatch` de MB3-E12-3, ...).

Las opciones de las decisiones abiertas del plan MB3 se pasan como parámetros de `analyze` para poder medirlas:
  - decisión 1 (K de la sobrecarga): `surcharge.coefficient` ∈ {"ka", "k0", número}. Si falta, error, salvo que se pase
    `surcharge_default="ka"` (alternativa «Ka por omisión, con aviso»);
  - decisión 2 (envolvente con estratos): `envelope` ∈ {"fhwa_layered", "terzaghi_peck", "averaged"}.

Convenciones: z positiva hacia abajo desde el terreno retenido; kN, m, kPa; ángulos en grados. Todas las integrales se
hacen de forma exacta sobre diagramas lineales por tramos (con escalones permitidos), sin cuadratura numérica salvo la
carga consistente de la viga (Gauss de 3 puntos, exacta para el grado 4 que aparece).

Uso:
    python3 mb3_proto.py documento.ogw.json [--envelope fhwa_layered|terzaghi_peck|averaged] [--surcharge-default ka]
"""
from __future__ import annotations

import argparse
import json
import math
import sys

GAMMA_W = 9.81  # kN/m³
TOL = 1e-9  # tolerancia de las comparaciones de largos (igual que anchors.rs)
THETA_PRACTICE_MIN = 10.0  # MB3-E9 E-8: por debajo de esta inclinación (°) sale `anchor_inclination_below_practice`
ENVELOPES = ("fhwa_layered", "terzaghi_peck", "averaged")
PLANE_PHI = ("toe", "min")  # además de un número en grados
# MB3-E12-3: tabla 6 de GEC 4 (FHWA-IF-99-015 §5.3.6): q_u en kN/m por suelo y densidad, y el rango del N del SPT por
# densidad. Las mismas cifras que `catalog::table6`. El prototipo solo la usa para resolver el q_u y para el aviso
# `bond_density_mismatch`; los supuestos (`bond_transfer`) son del motor.
TABLE6_TRANSFER = {
    ("sand_and_gravel", "loose"): 145.0, ("sand_and_gravel", "medium_dense"): 220.0, ("sand_and_gravel", "dense"): 290.0,
    ("sand", "loose"): 100.0, ("sand", "medium_dense"): 145.0, ("sand", "dense"): 190.0,
    ("sand_and_silt", "loose"): 70.0, ("sand_and_silt", "medium_dense"): 100.0, ("sand_and_silt", "dense"): 130.0,
    ("silt_clay_low_plasticity", "stiff"): 30.0, ("silt_clay_low_plasticity", "hard"): 60.0,
}
TABLE6_SPT = {"loose": (4, 10), "medium_dense": (11, 30), "dense": (31, 50), "stiff": (10, 20), "hard": (21, 40)}


class ModelError(ValueError):
    """Documento inválido: el texto empieza por la ruta del campo."""


def _need(cond, path, msg):
    if not cond:
        raise ModelError(f"{path}: {msg}")


def _number(value, path, lo=None, hi=None, lo_strict=False):
    _need(isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value), path,
          "debe ser un número finito")
    if lo is not None:
        _need(value > lo if lo_strict else value >= lo, path, f"debe ser {'>' if lo_strict else '≥'} {lo}")
    if hi is not None:
        _need(value <= hi, path, f"debe ser ≤ {hi}")
    return float(value)


def _table6(ref, path):
    """Resuelve `{table, soil, density, spt_n?}` a su fila de la tabla 6: `q_u`, el rango del N y el N (entero) si lo hay."""
    _need(ref.get("table") == "fhwa_table_6", path + ".table", "debe ser fhwa_table_6")
    key = (ref.get("soil"), ref.get("density"))
    _need(key in TABLE6_TRANSFER, path, f"combinación no válida de la tabla 6 de FHWA: soil \"{key[0]}\" con density \"{key[1]}\"")
    spt_n = ref.get("spt_n")
    if spt_n is not None:
        spt_n = _number(spt_n, path + ".spt_n", 0.0)
        _need(spt_n == int(spt_n), path + ".spt_n", "debe ser un número entero")
        spt_n = int(spt_n)
    return {"soil": key[0], "density": key[1], "q_u": TABLE6_TRANSFER[key], "spt": TABLE6_SPT[key[1]], "spt_n": spt_n}


def density_mismatch(table, path):
    """MB3-E12-3 (como `BondDensityMismatch` de la 0.1): el aviso si el N del SPT queda fuera del rango de la densidad de
    la fila de la tabla 6 (los extremos están dentro), y `None` si no hay N o está dentro. No cambia la factibilidad."""
    n, (lo, hi) = table["spt_n"], table["spt"]
    if n is None or lo <= n <= hi:
        return None
    return {"code": "bond_density_mismatch", "path": path,
            "message": f"el N del SPT ({n}) queda fuera del rango {lo}–{hi} de la densidad «{table['density']}» de la tabla 6"
                       f" (suelo «{table['soil']}»)"}


# ------------------------------------------------------------------------------------------ diagramas lineales
class PL:
    """Diagrama de presión lineal por tramos: lista de `(z0, p0, z1, p1)` disjuntos y ordenados; admite escalones."""

    def __init__(self, pieces=()):
        self.pieces = sorted((float(a), float(pa), float(b), float(pb)) for a, pa, b, pb in pieces if b > a)

    def interval(self, a, b):
        """Ordenadas `(p(a⁺), p(b⁻))` de un intervalo que no contiene quiebres adentro."""
        mid = 0.5 * (a + b)
        for z0, p0, z1, p1 in self.pieces:
            if z0 - 1e-12 <= mid <= z1 + 1e-12:
                s = (p1 - p0) / (z1 - z0)
                return p0 + s * (a - z0), p0 + s * (b - z0)
        return 0.0, 0.0

    def breaks(self):
        return sorted({z for a, _, b, _ in self.pieces for z in (a, b)})

    def clipped(self, a, b):
        """Tramos `(u, pu, v, pv)` del diagrama dentro de `[a, b]`."""
        out = []
        for z0, p0, z1, p1 in self.pieces:
            u, v = max(a, z0), min(b, z1)
            if v > u:
                s = (p1 - p0) / (z1 - z0)
                out.append((u, p0 + s * (u - z0), v, p0 + s * (v - z0)))
        return out

    def integral(self, a, b):
        """∫_a^b p dz (kN/m)."""
        return sum(0.5 * (pu + pv) * (v - u) for u, pu, v, pv in self.clipped(a, b))

    def moment_about(self, a, b, x0):
        """∫_a^b p(z)·(x0 − z) dz (kN·m/m)."""
        tot = 0.0
        for u, pu, v, pv in self.clipped(a, b):
            n = v - u
            i0 = 0.5 * (pu + pv) * n
            i1 = n * (pu * (2 * u + v) + pv * (u + 2 * v)) / 6.0
            tot += x0 * i0 - i1
        return tot

    def at(self, z, side="below"):
        """p en z; en un escalón toma el valor de abajo (`below`) o de arriba (`above`)."""
        cand = [(z0, p0, z1, p1) for z0, p0, z1, p1 in self.pieces if z0 - 1e-12 <= z <= z1 + 1e-12]
        if not cand:
            return 0.0
        z0, p0, z1, p1 = cand[-1] if side == "below" else cand[0]
        return p0 + (p1 - p0) * (z - z0) / (z1 - z0)

    def max_ordinate(self, a, b):
        return max((max(pu, pv) for u, pu, v, pv in self.clipped(a, b)), default=0.0)

    def as_lists(self):
        return [[a, pa, b, pb] for a, pa, b, pb in self.pieces]

    @staticmethod
    def total(parts):
        """Suma de diagramas: parte en la unión de los quiebres."""
        zs = sorted({z for p in parts for z in p.breaks()})
        pieces = []
        for a, b in zip(zs, zs[1:]):
            pa = pb = 0.0
            for p in parts:
                u, v = p.interval(a, b)
                pa += u
                pb += v
            pieces.append((a, pa, b, pb))
        return PL(pieces)


# ------------------------------------------------------------------------------------------ coeficientes
def ka_rankine(phi):
    return math.tan(math.radians(45.0 - phi / 2.0)) ** 2


def k0_jaky(phi):
    return 1.0 - math.sin(math.radians(phi))


def dec(v, nd):
    """Un número con `nd` decimales y coma decimal, como los textos del motor (MB3-E4)."""
    return f"{v:.{nd}f}".replace(".", ",")


def ceil_step(v, step):
    return math.ceil(v / step - 1e-9) * step


# ------------------------------------------------------------------------------------------ documento
def normalize(doc, surcharge_default=None):
    """Valida el documento 0.3 y devuelve el modelo con los valores por omisión resueltos."""
    _need(isinstance(doc, dict), "", "la raíz debe ser un objeto")
    _need(doc.get("format") == "opengeoslide-wall", "format", "debe ser opengeoslide-wall")
    _need(doc.get("version") == "0.3", "version", "el prototipo solo lee la 0.3")
    wall = doc.get("wall", {})
    _need(wall.get("type") == "anchored_wall", "wall.type", "debe ser anchored_wall")
    h = _number(wall.get("height"), "wall.height", 0.0, lo_strict=True)
    a_prof = wall.get("profile_spacing")
    a_prof = None if a_prof is None else _number(a_prof, "wall.profile_spacing", 0.0, lo_strict=True)

    ground = doc.get("ground", {})
    strata_in = ground.get("strata")
    _need(isinstance(strata_in, list) and strata_in, "ground.strata", "debe tener al menos un estrato")
    strata = []
    for i, s in enumerate(strata_in):
        p = f"ground.strata[{i}]"
        top = _number(s.get("top_depth"), p + ".top_depth", 0.0)
        gamma = _number(s.get("unit_weight"), p + ".unit_weight", 0.0, lo_strict=True)
        gsat = _number(s.get("unit_weight_sat", gamma), p + ".unit_weight_sat", 0.0, lo_strict=True)
        phi = _number(s.get("friction_angle"), p + ".friction_angle", 0.0, 89.0)
        _need(_number(s.get("cohesion", 0.0), p + ".cohesion", 0.0) == 0.0, p + ".cohesion",
              "el prototipo (como la 0.3 propuesta) solo admite c′ = 0")
        qb = s.get("bond_ultimate_transfer")
        qb = None if qb is None else _number(qb, p + ".bond_ultimate_transfer", 0.0)
        strata.append({"name": s.get("name", f"estrato {i + 1}"), "top": top, "gamma": gamma, "gamma_sat": gsat,
                       "phi": phi, "q_bond": qb, "bond_allowed": bool(s.get("bond_allowed", True))})
    _need(strata[0]["top"] == 0.0, "ground.strata[0].top_depth", "el primer estrato empieza en 0")
    for i in range(len(strata) - 1):
        _need(strata[i + 1]["top"] > strata[i]["top"], f"ground.strata[{i + 1}].top_depth", "deben ir en orden creciente")
        strata[i]["bottom"] = strata[i + 1]["top"]
    strata[-1]["bottom"] = math.inf

    water = ground.get("water")
    if water == "none":  # como en la 0.1 y la 0.2
        water = None
    gw, zw, ze = GAMMA_W, None, None
    if water:
        gw = _number(water.get("unit_weight", GAMMA_W), "ground.water.unit_weight", 0.0, lo_strict=True)
        zw = _number(water.get("table_depth"), "ground.water.table_depth", 0.0)
        if zw < h:  # una napa bajo el sello no actúa sobre la altura excavada
            ze = _number(water.get("excavation_depth", h), "ground.water.excavation_depth", 0.0)
            _need(zw <= ze <= h + 1e-12, "ground.water.excavation_depth",
                  "debe estar entre table_depth y height (el agua del lado excavado no sube sobre la de atrás)")
            ze = min(ze, h)
        else:
            zw = None
    sur = ground.get("surcharge", {})
    q = _number(sur.get("pressure", 0.0), "ground.surcharge.pressure", 0.0)
    coef, defaulted = sur.get("coefficient"), False
    if coef is None:
        _need(q == 0.0 or surcharge_default is not None, "ground.surcharge.coefficient",
              "es obligatorio (decisión 1): \"ka\", \"k0\" o un número")
        coef, defaulted = (surcharge_default or "ka"), q != 0.0
    _need(coef in ("ka", "k0") or (isinstance(coef, (int, float)) and not isinstance(coef, bool) and coef >= 0),
          "ground.surcharge.coefficient", "debe ser \"ka\", \"k0\" o un número ≥ 0")

    anc = doc.get("anchors", {})
    rows_in = anc.get("rows")
    _need(isinstance(rows_in, list) and rows_in, "anchors.rows", "debe tener al menos una fila")
    common_bond, common_unb = anc.get("bond", {}), anc.get("unbonded", {})
    rows = []
    for i, r in enumerate(rows_in):
        p = f"anchors.rows[{i}]"
        bond, unb = {**common_bond, **r.get("bond", {})}, {**common_unb, **r.get("unbonded", {})}
        depth = _number(r.get("depth"), p + ".depth", 0.0, lo_strict=True)
        _need(depth < h, p + ".depth", "debe ser menor que wall.height")
        _need(not rows or depth > rows[-1]["depth"], p + ".depth", "deben ir en orden creciente")
        by_stratum = bool(bond.get("by_stratum", False))
        qu = bond.get("ultimate_transfer")
        _need(by_stratum or qu is not None, p + ".bond", "falta ultimate_transfer (o by_stratum)")
        # MB3-E12-3: la tabla 6 como q_u. `own` dice si la fila trae su q_u (ruta de la fila) o toma el común (ruta común).
        own_qu = "ultimate_transfer" in r.get("bond", {})
        table = None
        if isinstance(qu, dict) and not by_stratum:
            table = _table6(qu, f"{p}.bond.ultimate_transfer" if own_qu else "anchors.bond.ultimate_transfer")
            qu = table["q_u"]
        margin = unb.get("margin", "auto")
        _need(margin == "auto" or isinstance(margin, (int, float)), p + ".unbonded.margin", "\"auto\" o un número")
        start = bond.get("start", "plane")
        _need(start in ("plane", "auto"), p + ".bond.start", "debe ser plane o auto")
        rows.append({
            "depth": depth,
            "theta": _number(r.get("inclination", anc.get("inclination")), p + ".inclination", 0.0, 89.0),
            # MB3-E9 E-8: el campo de donde sale θ (la ruta del aviso de inclinación): el de la fila, o el común.
            "theta_path": p + ".inclination" if "inclination" in r else "anchors.inclination",
            "spacing": _number(r.get("spacing", anc.get("spacing")), p + ".spacing", 0.0, lo_strict=True),
            "q_u": None if by_stratum else _number(qu, p + ".bond.ultimate_transfer", 0.0, lo_strict=True),
            "table": table, "table_own": own_qu,
            "by_stratum": by_stratum, "fs": _number(bond.get("factor_of_safety"), p + ".bond.factor_of_safety", 0.0, lo_strict=True),
            "lb_min": _number(bond.get("min_length", 4.5), p + ".bond.min_length", 0.0),
            "lb_max": None if bond.get("max_length") is None else _number(bond["max_length"], p + ".bond.max_length", 0.0),
            "lb_step": None if bond.get("length_step") is None else _number(bond["length_step"], p + ".bond.length_step", 0.0, lo_strict=True),
            "lf_min": _number(unb.get("min_length", 4.5), p + ".unbonded.min_length", 0.0),
            "margin": margin, "start": start,
        })
    smts = anc.get("tendon", {}).get("strand_smts")
    return {"h": h, "a_prof": a_prof, "construction": wall.get("construction"),
            "embedment": wall.get("embedment", {}).get("method", "none"), "strata": strata, "gw": gw, "zw": zw, "ze": ze,
            "q": q, "coef": coef, "coef_defaulted": defaulted, "rows": rows, "min_cover": _number(anc.get("min_cover", 4.5), "anchors.min_cover", 0.0),
            "smts": None if smts is None else _number(smts, "anchors.tendon.strand_smts", 0.0, lo_strict=True),
            "plane_phi": anc.get("plane_phi", "min")}  # MB3 D-MB3-7: "min" por omisión (conservador)


def stratum_at(m, z):
    """Índice del estrato en z; en un contacto, el de abajo."""
    idx = 0
    for i, s in enumerate(m["strata"]):
        if s["top"] <= z + 1e-12:
            idx = i
    return idx


# ------------------------------------------------------------------------------------------ presiones
def effective_stress(m):
    """Tensión vertical efectiva por peso propio, lineal por tramos en [0, H]: `(a, σ′(a), b, σ′(b), estrato)`."""
    h, zw = m["h"], m["zw"]
    cuts = {0.0, h} | {s["top"] for s in m["strata"] if 0.0 < s["top"] < h}
    if zw is not None and 0.0 < zw < h:
        cuts.add(zw)
    zs = sorted(cuts)
    out, acc = [], 0.0
    for a, b in zip(zs, zs[1:]):
        i = stratum_at(m, 0.5 * (a + b))
        s = m["strata"][i]
        below = zw is not None and 0.5 * (a + b) > zw
        g = (s["gamma_sat"] - m["gw"]) if below else s["gamma"]
        out.append((a, acc, b, acc + g * (b - a), i))
        acc += g * (b - a)
    return out


def rankine_by_stratum(m):
    """P_R por estrato (kN/m): ∫ K_A,i·σ′v dz sobre el tramo del estrato dentro de [0, H]."""
    pr = [0.0] * len(m["strata"])
    for a, sa, b, sb, i in effective_stress(m):
        pr[i] += ka_rankine(m["strata"][i]["phi"]) * 0.5 * (sa + sb) * (b - a)
    return pr


def apparent_resultant(m, envelope):
    """Resultante de la envolvente aparente (kN/m) según la opción de la decisión 2, con los datos que usó."""
    h = m["h"]
    pr = rankine_by_stratum(m)
    if envelope == "fhwa_layered":
        return 1.3 * sum(pr), {"rule": "1,3·ΣP_R,i (efectivo, por estrato)"}
    seg = effective_stress(m)
    gamma_bar = seg[-1][3] / h  # γ efectivo medio sobre H
    thick = [0.0] * len(m["strata"])
    for a, _, b, _, i in seg:
        thick[i] += b - a
    if envelope == "terzaghi_peck":
        phi = min(m["strata"][i]["phi"] for i, t in enumerate(thick) if t > 0)
        rule = "0,65·K_A(φ′ mínimo)·γ′ medio·H²"
    elif envelope == "averaged":
        phi = sum(m["strata"][i]["phi"] * t for i, t in enumerate(thick)) / h
        rule = "0,65·K_A(φ′ medio por espesor)·γ′ medio·H²"
    else:
        raise ModelError(f"envelope: {envelope!r} no es una opción ({', '.join(ENVELOPES)})")
    return 0.65 * ka_rankine(phi) * gamma_bar * h * h, {"rule": rule, "phi": phi, "gamma_effective_mean": gamma_bar}


def pressure_components(m, envelope="fhwa_layered"):
    h = m["h"]
    zs = [r["depth"] for r in m["rows"]]
    h1, h3 = zs[0], h - zs[-1]
    p_ap, info = apparent_resultant(m, envelope)
    pe = p_ap / (h - h1 / 3.0 - h3 / 3.0)
    za, zb = 2.0 * h1 / 3.0, h - 2.0 * h3 / 3.0
    earth = PL([(0.0, 0.0, za, pe), (za, pe, zb, pe), (zb, pe, h, 0.0)])
    ks, kq = [], []
    for s in m["strata"]:
        k = ka_rankine(s["phi"]) if m["coef"] == "ka" else k0_jaky(s["phi"]) if m["coef"] == "k0" else float(m["coef"])
        ks.append(k)
        kq.append(k * m["q"])
    sur = PL([(s["top"], kq[i], min(s["bottom"], h), kq[i]) for i, s in enumerate(m["strata"]) if s["top"] < h])
    zw, ze, gw = m["zw"], m["ze"], m["gw"]
    below = 0.0
    if zw is None:
        water = PL()
    else:
        net = gw * (ze - zw)
        water = PL([(zw, 0.0, ze, net)] + ([(ze, net, h, net)] if ze < h else []))
        below = net
    total = PL.total([earth, sur, water])
    return {"earth": earth, "surcharge": sur, "water": water, "total": total, "p_ap": p_ap, "pe": pe, "za": za, "zb": zb,
            "envelope_info": info, "k_surcharge": ks, "kq": kq, "water_below_subgrade": below,
            "rankine": rankine_by_stratum(m)}


# ------------------------------------------------------------------------------------------ cargas
def tributary(p, h, zs):
    """Áreas tributarias (fig. 34): cargas por fila y reacción del sello, kN/m."""
    mids = [0.5 * (a + b) for a, b in zip(zs, zs[1:] + [h])]
    cuts = [0.0] + mids
    t = [p.integral(a, b) for a, b in zip(cuts[:-1], cuts[1:])]
    return {"limits": mids, "anchors": t, "seal": p.integral(mids[-1], h)}


def hinge(p, h, zs):
    """Método de la rótula (GEC 4 §5.3.3, fig. 34): rótulas en el sello y en cada anclaje salvo el primero.

    T1 sale de ΣM = 0 respecto del segundo anclaje (o del sello si hay una fila); el resto de cada tramo va al anclaje
    que lo sostiene; cada tramo intermedio se resuelve como simplemente apoyado.
    """
    n = len(zs)
    supports = zs + [h]
    t = [0.0] * n
    if n == 1:
        t[0] = p.moment_about(0.0, h, h) / (h - zs[0])
        return {"anchors": t, "seal": p.integral(0.0, h) - t[0]}
    t[0] = p.moment_about(0.0, zs[1], zs[1]) / (zs[1] - zs[0])
    t[1] += p.integral(0.0, zs[1]) - t[0]  # T_2u
    for k in range(1, n):  # tramos [z_k, z_{k+1}], el último termina en el sello
        a, b = supports[k], supports[k + 1]
        lower = p.moment_about(a, b, b) / (b - a)  # reacción del tramo en su apoyo superior (z_k)
        t[k] += lower
        upper = p.integral(a, b) - lower
        if k + 1 < n:
            t[k + 1] += upper
        else:
            return {"anchors": t, "seal": upper}
    raise AssertionError("inalcanzable")


def _solve(a, b):
    """Eliminación gaussiana con pivote parcial (sistemas chicos y densos)."""
    n = len(b)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for c in range(n):
        piv = max(range(c, n), key=lambda r: abs(m[r][c]))
        m[c], m[piv] = m[piv], m[c]
        for r in range(c + 1, n):
            f = m[r][c] / m[c][c]
            if f:
                for k in range(c, n + 1):
                    m[r][k] -= f * m[c][k]
    x = [0.0] * n
    for r in range(n - 1, -1, -1):
        x[r] = (m[r][n] - sum(m[r][k] * x[k] for k in range(r + 1, n))) / m[r][r]
    return x


_GAUSS3 = ((-math.sqrt(0.6), 5.0 / 9.0), (0.0, 8.0 / 9.0), (math.sqrt(0.6), 5.0 / 9.0))


def continuous_beam(p, h, zs, refine=0):
    """Viga Euler-Bernoulli (EI constante), voladizo sobre el primer anclaje y apoyos rígidos en cada anclaje y en el sello.

    Elementos de Hermite con carga consistente. En 1D los valores nodales son exactos para cualquier carga, así que
    basta un nodo por apoyo; `refine` agrega nodos intermedios (solo para comprobar esa exactitud). Devuelve las
    reacciones `[fila 1, ..., fila N, sello]` (positivas = el apoyo empuja contra la carga).
    """
    nodes = [0.0] + zs + [h]
    if refine:
        fine = []
        for a, b in zip(nodes, nodes[1:]):
            fine += [a + (b - a) * j / (refine + 1) for j in range(refine + 1)]
        fine.append(h)
        nodes = fine
    supports = {min(range(len(nodes)), key=lambda i: abs(nodes[i] - z)) for z in zs + [h]}
    nn = len(nodes)
    k_glob = [[0.0] * (2 * nn) for _ in range(2 * nn)]
    f_glob = [0.0] * (2 * nn)
    for e in range(nn - 1):
        x0, x1 = nodes[e], nodes[e + 1]
        length = x1 - x0
        ke = [[12, 6 * length, -12, 6 * length], [6 * length, 4 * length ** 2, -6 * length, 2 * length ** 2],
              [-12, -6 * length, 12, -6 * length], [6 * length, 2 * length ** 2, -6 * length, 4 * length ** 2]]
        fe = [0.0] * 4
        for u, pu, v, pv in p.clipped(x0, x1):
            for xg, wg in _GAUSS3:
                zz = 0.5 * (v - u) * xg + 0.5 * (v + u)
                load = pu + (pv - pu) * (zz - u) / (v - u)
                t = (zz - x0) / length
                shape = (1 - 3 * t * t + 2 * t ** 3, length * (t - 2 * t * t + t ** 3), 3 * t * t - 2 * t ** 3,
                         length * (-t * t + t ** 3))
                for i in range(4):
                    fe[i] += 0.5 * (v - u) * wg * load * shape[i]
        idx = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3]
        for i in range(4):
            f_glob[idx[i]] += fe[i]
            for j in range(4):
                k_glob[idx[i]][idx[j]] += ke[i][j] / length ** 3
    fixed = {2 * i for i in supports}
    free = [d for d in range(2 * nn) if d not in fixed]
    u = [0.0] * (2 * nn)
    sol = _solve([[k_glob[i][j] for j in free] for i in free], [f_glob[i] for i in free])
    for d, v in zip(free, sol):
        u[d] = v
    reac = {}
    for i in supports:
        reac[i] = -(sum(k_glob[2 * i][j] * u[j] for j in range(2 * nn)) - f_glob[2 * i])
    order = [min(supports, key=lambda i: abs(nodes[i] - z)) for z in zs + [h]]
    return [reac[i] for i in order]


def moment_profile(p, h, zs, reactions):
    """M(z) por estática a partir de las reacciones `[T_1..T_N, R]` (apoyos en z_1..z_N y H).

    Devuelve `{max_abs, z_at_max, max_pos, max_neg, at_supports}` en kN·m/m. Los extremos se buscan de forma exacta: en
    los quiebres, en los apoyos y en los ceros del cortante de cada tramo (cuadrática).
    """
    sup = list(zip(zs + [h], reactions))

    def shear_after(z):  # V(z⁺) con los apoyos en z_k ≤ z
        return p.integral(0.0, z) - sum(r for zk, r in sup if zk <= z + 1e-12)

    def moment(z):
        return p.moment_about(0.0, z, z) - sum(r * (z - zk) for zk, r in sup if zk <= z + 1e-12)

    cuts = sorted(set(p.breaks()) | {0.0, h} | {zk for zk, _ in sup})
    cand = list(cuts)
    for a, b in zip(cuts, cuts[1:]):
        pa, pb = p.interval(a, b)
        v0, length = shear_after(a), b - a
        qa, qb = 0.5 * (pb - pa) / length, pa  # V(a+t) = v0 + pa·t + (pb−pa)/(2L)·t²
        roots = []
        if abs(qa) < 1e-14:
            if abs(qb) > 1e-14:
                roots.append(-v0 / qb)
        else:
            disc = qb * qb - 4 * qa * v0
            if disc >= 0:
                sq = math.sqrt(disc)
                roots += [(-qb + sq) / (2 * qa), (-qb - sq) / (2 * qa)]
        cand += [a + t for t in roots if 0.0 < t < length]
    vals = [(moment(z), z) for z in cand]
    best = max(vals, key=lambda t: abs(t[0]))
    # MB3 §C (MB3-E3): cortante máximo. Con p ≥ 0, V crece entre apoyos, así que |V| máximo está a un lado de un apoyo:
    # V(z_k⁻) = ∫₀^z_k p − Σ_{z_j < z_k} R_j y V(z_k⁺) = V(z_k⁻) − R_k.
    shear = []
    for zk, rk in sup:
        before = p.integral(0.0, zk) - sum(r for zj, r in sup if zj < zk - 1e-12)
        shear += [abs(before), abs(before - rk)]
    return {"max_abs": abs(best[0]), "z_at_max": best[1], "max_pos": max(v for v, _ in vals), "max_neg": min(v for v, _ in vals),
            "at_supports": [moment(zk) for zk, _ in sup], "shear_max": max(shear)}


def loads(m, comps):
    p, h = comps["total"], m["h"]
    zs = [r["depth"] for r in m["rows"]]
    trib, hin = tributary(p, h, zs), hinge(p, h, zs)
    beam_r = continuous_beam(p, h, zs)
    # momentos
    m1 = comps["total"].moment_about(0.0, zs[0], zs[0])  # voladizo sobre el primer anclaje (M en el apoyo 1)
    spans = [b - a for a, b in zip(zs, zs[1:] + [h])]
    # Ordenada de tierra + K·q, sin agua (FHWA ej. 1). K·q, como `ps`, solo de los estratos sobre el sello (MB3-E3).
    p_env = comps["pe"] + max((q for s, q in zip(m["strata"], comps["kq"]) if s["top"] < h), default=0.0)
    p_tot = p.max_ordinate(zs[0], h)
    pl2_env, pl2_tot = p_env * max(spans) ** 2 / 10.0, p_tot * max(spans) ** 2 / 10.0
    mp_hinge = moment_profile(p, h, zs, hin["anchors"] + [hin["seal"]])
    mp_beam = moment_profile(p, h, zs, beam_r)
    mp_trib = moment_profile(p, h, zs, trib["anchors"] + [trib["seal"]])
    a = m["a_prof"]
    scale = (lambda v: None if a is None else v * a)
    return {
        "supports": zs + [h], "total_resultant": p.integral(0.0, h), "total_first_moment_about_top": -p.moment_about(0.0, h, 0.0),
        "tributary": trib, "hinge": hin,
        "beam": {"reactions": beam_r, "uplift": any(r < -1e-9 for r in beam_r), "m_max": mp_beam["max_abs"],
                 "z_m_max": mp_beam["z_at_max"], "m_support": mp_beam["at_supports"], "m_max_profile": scale(mp_beam["max_abs"]),
                 "sum_reactions": sum(beam_r), "shear_max": mp_beam["shear_max"]},
        "moments": {
            "m1_cantilever": m1, "pl2_10_envelope": pl2_env, "pl2_10_total": pl2_tot,
            "m_max_fhwa_tributary": max(abs(m1), pl2_env), "m_max_fhwa_tributary_total": max(abs(m1), pl2_tot),
            "m_max_hinge": mp_hinge["max_abs"], "z_m_max_hinge": mp_hinge["z_at_max"],
            "m_max_tributary_statics": mp_trib["max_abs"], "m_max_beam": mp_beam["max_abs"],
            "m_max_profile": {"fhwa_tributary": scale(max(abs(m1), pl2_env)), "hinge": scale(mp_hinge["max_abs"]),
                              "beam": scale(mp_beam["max_abs"])},
        },
    }


# ------------------------------------------------------------------------------------------ anclajes
def plane_angle_phi(m):
    """φ′ del plano crítico: `toe` (estrato sobre el sello), `min` (el menor de los estratos retenidos) o un número."""
    mode = m["plane_phi"]
    if isinstance(mode, (int, float)) and not isinstance(mode, bool):
        return float(mode)
    _need(mode in PLANE_PHI, "anchors.plane_phi", "debe ser \"toe\", \"min\" o un número")
    retained = [s for s in m["strata"] if s["top"] < m["h"]]
    return retained[-1]["phi"] if mode == "toe" else min(s["phi"] for s in retained)


def _bulb_segments(m, z_head, theta, l_start, l_end):
    """Tramos del bulbo `[l_start, l_end]` (m a lo largo del anclaje) por estrato: z, largo, adherencia y si admite."""
    sin = math.sin(math.radians(theta))
    out = []
    if sin <= 0.0:  # horizontal: todo el bulbo en el estrato de la cabeza
        i = stratum_at(m, z_head)
        s = m["strata"][i]
        return [{"stratum": s["name"], "index": i, "z0": z_head, "z1": z_head, "length": l_end - l_start,
                 "q_u": s["q_bond"], "bond_allowed": s["bond_allowed"]}]
    z0, z1 = z_head + l_start * sin, z_head + l_end * sin
    for i, s in enumerate(m["strata"]):
        lo, hi = max(s["top"], z0), min(s["bottom"], z1)
        if hi - lo > 1e-12:
            out.append({"stratum": s["name"], "index": i, "z0": lo, "z1": hi, "length": (hi - lo) / sin,
                        "q_u": s["q_bond"], "bond_allowed": s["bond_allowed"]})
    return out


def _bond_required(m, row, dl, z_head, l_start):
    """L_b,req = DL·FS/q_u; con `by_stratum` se acumula la adherencia de cada estrato a lo largo del anclaje."""
    need = dl * row["fs"]
    if not row["by_stratum"]:
        return need / row["q_u"]
    sin = math.sin(math.radians(row["theta"]))
    if sin <= 0.0:  # horizontal: un solo estrato
        q = m["strata"][stratum_at(m, z_head)]["q_bond"]
        _need(q, "ground.strata", "by_stratum necesita bond_ultimate_transfer > 0 en el estrato de la cabeza")
        return need / q
    z = z_head + l_start * sin
    done = total = 0.0
    for i in range(stratum_at(m, z), len(m["strata"])):
        s = m["strata"][i]
        q = s["q_bond"]
        _need(q is not None, f"ground.strata[{i}].bond_ultimate_transfer", "falta (la fila usa by_stratum)")
        length = (s["bottom"] - max(z, s["top"])) / sin if math.isfinite(s["bottom"]) else math.inf
        if q * length >= need - done:
            _need(q > 0, f"ground.strata[{i}].bond_ultimate_transfer", "el bulbo no alcanza la carga: la adherencia es 0")
            return total + (need - done) / q
        done += q * length
        total += length
    raise ModelError("anchors.rows: el bulbo no alcanza la carga con la adherencia de los estratos")


def design_rows(m, tr_loads, hin_loads):
    h = m["h"]
    phi = plane_angle_phi(m)
    alpha = math.radians(45.0 + phi / 2.0)
    warnings, errors, rows_out = [], [], []
    # MB3-E12-3: el aviso común va una vez, antes de los de las filas, si alguna fila usa la tabla común.
    common = next((row["table"] for row in m["rows"] if row["table"] and not row["table_own"]), None)
    mismatch = density_mismatch(common, "anchors.bond.ultimate_transfer.spt_n") if common else None
    if mismatch:
        warnings.append(mismatch)
    for i, row in enumerate(m["rows"]):
        z, s, th_deg = row["depth"], row["spacing"], row["theta"]
        th = math.radians(th_deg)
        path = f"anchors.rows[{i}]"
        chi = max(1.5, h / 5.0) if row["margin"] == "auto" else float(row["margin"])
        dl = tr_loads[i] * s / math.cos(th)
        crossing = (h - z) * math.cos(alpha) / math.sin(alpha + th)
        geometric = ((h - z) * math.cos(alpha) + chi) / math.sin(alpha + th)
        lf = max(row["lf_min"], geometric)
        governs = "geometry" if geometric >= row["lf_min"] else "minimum"
        sin = math.sin(th)
        cover_failed = False

        def bulb(x):
            req = _bond_required(m, row, dl, z, x)
            return req, max(row["lb_min"], ceil_step(req, row["lb_step"]) if row["lb_step"] else req)

        def cover_min(a):
            """MB3-E4 (lente B, H-B-01): el menor Lf ≥ a con el centro del bulbo de la fila 1 a `min_cover` o más.

            g(Lf) = Lf + Lb(Lf)/2 crece con Lf (bajar el bulbo δ no acorta Lb en más de δ), salvo los saltos del
            redondeo de Lb, de a lo más un paso. Si Lb no cambia entre a y el candidato C − Lb(a)/2, este es exacto (la
            adherencia uniforme siempre: el mismo número que la 0.1). Si cambia, se acota el menor Lf con g ≥ C entre
            un Lf que no cumple y uno que cumple y se biseca: el bucle «Lf solo crece» se quedaba en el de arriba
            cuando el bulbo entraba en un estrato de menor adherencia.
            """
            c = (m["min_cover"] - z) / sin
            lb_a = bulb(a)[1]
            x = c - lb_a / 2.0
            if x <= a:
                return a
            lb_x = bulb(x)[1]
            if lb_x == lb_a:
                return x
            lo, hi = a, x
            if x + lb_x / 2.0 < c:  # el bulbo entró en un estrato más fuerte: Lb bajó y x no alcanza
                lo = x
                for _ in range(50):
                    nxt = c - bulb(hi)[1] / 2.0
                    if nxt <= hi:
                        break
                    hi = nxt
                if hi + bulb(hi)[1] / 2.0 < c:  # sin cota que cumpla: el bucle de arriba sigue desde ahí
                    return hi
            for _ in range(200):
                mid = 0.5 * (lo + hi)
                if mid <= lo or mid >= hi:
                    break
                if mid + bulb(mid)[1] / 2.0 >= c:
                    hi = mid
                else:
                    lo = mid
            return hi

        lb_req = lb = 0.0
        for _ in range(50):  # el arranque `auto` y el recubrimiento solo alargan Lf; se repite hasta que ninguno lo mueve
            new = lf
            if i == 0:  # MB-15: recubrimiento del centro del bulbo superior
                if th_deg > 0:
                    cov = cover_min(new)
                    if cov > new:
                        new, governs = cov, "cover"
                else:
                    cover_failed = z < m["min_cover"] - TOL
            if row["start"] == "auto" and th_deg > 0:
                j = stratum_at(m, z + new * sin)
                if not m["strata"][j]["bond_allowed"]:
                    nxt = next((k for k in range(j + 1, len(m["strata"])) if m["strata"][k]["bond_allowed"]), None)
                    if nxt is None:
                        errors.append({"code": "bond_start_no_allowed_stratum", "path": path + ".bond.start",
                                       "message": "ningún estrato admite el bulbo bajo la cabeza del anclaje"})
                    else:
                        ext = (m["strata"][nxt]["top"] - z) / sin
                        if ext > new:
                            new, governs = ext, "bond_stratum"
            if new <= lf + 1e-15:
                break
            lf = new
        lb_req, lb = bulb(lf)
        cover = z + (lf + lb / 2.0) * sin if th_deg > 0 else z
        segs = _bulb_segments(m, z, th_deg, lf, lf + lb)
        weak = [g for g in segs if not g["bond_allowed"]]
        # MB3-E12-3: la fila con tabla propia avisa primero en su grupo, antes de `bond_in_weak_stratum`.
        if row["table"] and row["table_own"]:
            mismatch = density_mismatch(row["table"], f"{path}.bond.ultimate_transfer.spt_n")
            if mismatch:
                warnings.append(mismatch)
        if segs and not any(g["bond_allowed"] for g in segs):
            errors.append({"code": "bulb_without_allowed_stratum", "path": path,
                           "message": "el bulbo no tiene tramo en un estrato que admita adherencia"})
        elif weak:
            warnings.append({"code": "bond_in_weak_stratum", "path": path,
                             "message": "el bulbo pasa por " + ", ".join(sorted({g["stratum"] for g in weak}))
                             + f" ({sum(g['length'] for g in weak):.2f} m de {lb:.2f} m)"})
        if th_deg < THETA_PRACTICE_MIN:  # MB3-E9 E-8 (O-P1): no cambia la factibilidad; va tras el aviso del estrato débil
            warnings.append({"code": "anchor_inclination_below_practice", "path": row["theta_path"],
                             "message": f"fila {i + 1}: θ = {dec(th_deg, 1)}° está por debajo de la práctica habitual (10° a 45°;"
                                        " GEC 4 recomienda 15° a 30° para la inyección): con un anclaje casi horizontal el"
                                        " recubrimiento exige tramos libres muy largos"})
        reasons = []
        if row["lb_max"] is not None and lb > row["lb_max"] + TOL:
            reasons.append("bond_exceeds_max")
        if (i == 0 and (cover < m["min_cover"] - TOL or cover_failed)):
            reasons.append("cover_below_min")
        z_end = z + (lf + lb) * sin
        rows_out.append({
            "depth": z, "inclination": th_deg, "spacing": s, "design_load": dl, "vertical_load": dl * sin,
            "design_load_hinge": hin_loads[i] * s / math.cos(th), "crossing_length": crossing,
            "unbonded_geometric": geometric, "unbonded_length": lf, "unbonded_governs": governs, "margin": chi,
            "bond_required": lb_req, "bond_length": lb, "anchor_length": lf + lb, "cover": cover if i == 0 else None,
            "bulb_center_depth": cover, "x_tip": (lf + lb) * math.cos(th),
            "strands": None if m["smts"] is None else math.ceil(dl / (0.6 * m["smts"]) - 1e-12),
            "bulb": {"z_start": z + lf * sin, "z_end": z_end, "segments": segs,
                     "weak_length": sum(g["length"] for g in weak), "plane_phi": phi},
            "feasible": not reasons, "reasons": reasons})
    return rows_out, warnings, errors


# ------------------------------------------------------------------------------------------ informe
def analyze(doc, envelope="fhwa_layered", surcharge_default=None):
    """Informe completo del documento 0.3. `envelope` y `surcharge_default` son las opciones de las decisiones 2 y 1."""
    m = normalize(doc, surcharge_default)
    comps = pressure_components(m, envelope)
    ld = loads(m, comps)
    rows, warnings, errors = design_rows(m, ld["tributary"]["anchors"], ld["hinge"]["anchors"])
    if m["coef_defaulted"]:
        warnings.insert(0, {"code": "surcharge_coefficient_defaulted", "path": "ground.surcharge.coefficient",
                            "message": f"sin coeficiente: se usó {m['coef']!r} (decisión 1, alternativa)"})
    if ld["beam"]["uplift"]:
        names = ["fila %d" % (i + 1) for i in range(len(m["rows"]))] + ["sello"]
        neg = [n for n, r in zip(names, ld["beam"]["reactions"]) if r < -1e-9]
        # MB3-E4: con la magnitud frente a la resultante (el motor usa coma decimal y una cifra).
        r_min, total = min(ld["beam"]["reactions"]), ld["beam"]["sum_reactions"]
        dec = lambda v: f"{v:.1f}".replace(".", ",")  # noqa: E731
        msg = ("la viga continua de apoyos rígidos levanta en " + ", ".join(neg)
               + f": la reacción más negativa es {dec(r_min)} kN/m, un {dec(100 * abs(r_min) / total)} % de la"
               + f" resultante total ({dec(total)} kN/m); las cargas de diseño de los anclajes siguen siendo las"
               + " tributarias y el momento de diseño es el de la viga")
        if abs(r_min) > total:
            msg += (": la reacción negativa supera la resultante, así que los apoyos rígidos no representan el muro;"
                    " revise la separación entre las filas y el último tramo contra el sello")
        warnings.append({"code": "continuous_beam_uplift", "path": "loads.beam", "message": msg})
    h = m["h"]
    em = comps["earth"].integral(0, h), comps["surcharge"].integral(0, h), comps["water"].integral(0, h)
    pr = comps["rankine"]
    return {
        "engine": "mb3_proto 0.1", "document_version": "0.3",
        "options": {"envelope": envelope, "surcharge_coefficient": m["coef"], "plane_phi": plane_angle_phi(m)},
        "pressure": {
            "k_a_by_stratum": [ka_rankine(s["phi"]) for s in m["strata"]], "k_surcharge_by_stratum": comps["k_surcharge"],
            "rankine_resultant_by_stratum": pr, "rankine_resultant": sum(pr), "apparent_resultant": comps["p_ap"],
            "apparent_to_rankine": comps["p_ap"] / sum(pr), "envelope": comps["envelope_info"], "pe": comps["pe"],
            "ps": max(kq for s, kq in zip(m["strata"], comps["kq"]) if s["top"] < h), "breaks": [comps["za"], comps["zb"]],
            # MB3 §3: diagrama de Rankine efectivo K_A,i·σ′v por tramos (oráculo de Das 9.5 y NYSDOT), sin el 1,3
            "rankine_diagram": [[a, ka_rankine(m["strata"][i]["phi"]) * sa, b, ka_rankine(m["strata"][i]["phi"]) * sb]
                                for a, sa, b, sb, i in effective_stress(m)],
            "components": {"earth": comps["earth"].as_lists(), "surcharge": comps["surcharge"].as_lists(),
                           "water": comps["water"].as_lists()},
            "total_diagram": comps["total"].as_lists(),
            "resultants": {"earth": em[0], "surcharge": em[1], "water": em[2], "total": sum(em)},
            "water_below_subgrade": comps["water_below_subgrade"],
        },
        "loads": ld, "design": {"rows": rows}, "warnings": warnings, "errors": errors,
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description="Prototipo MB3-E0b (muro continuo anclado con agua y estratos).")
    ap.add_argument("document", help="documento .ogw.json 0.3")
    ap.add_argument("--envelope", default="fhwa_layered", choices=ENVELOPES)
    ap.add_argument("--surcharge-default", choices=("ka", "k0"), default=None)
    args = ap.parse_args(argv)
    with open(args.document, encoding="utf-8") as fh:
        doc = json.load(fh)
    json.dump(analyze(doc, args.envelope, args.surcharge_default), sys.stdout, indent=1, ensure_ascii=False)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
