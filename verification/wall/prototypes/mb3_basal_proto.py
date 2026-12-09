#!/usr/bin/env python3
"""Prototipo MB3-D0a: estabilidad de fondo (levantamiento, «bottom heave») del muro continuo anclado, `.ogw.json` 0.3.

Solo biblioteca estándar. No es el motor: es la especificación ejecutable del bloque `basal` propuesto para MB3-D.
Importa `mb3_proto.py` (A a C) y no lo modifica: del documento 0.3 toma `wall.height` (H), los estratos, la napa y
`ground.surcharge.pressure` (q) ya validados, y agrega el bloque `basal` y `ground.strata[].undrained_strength` (c_u).

Convenciones: z positiva hacia abajo desde el terreno retenido; kN, m, kPa; ángulos en grados; por metro de muro.

Métodos (`basal.method`):
  - `das_chang`: Das, Principles of Foundation Engineering, 7.ª ed. (SI), ec. 10.16, p. 521 (Chang 2000), con q:
        FS = [5,14·c·(1 + 0,2·B″/L) + S/B′] / (σv + q),   B′ = min(T, B/√2),   B″ = √2·B′,   S = ∫ c_u dz en [0, H]
    con c = c_u del estrato bajo el sello promediado en la profundidad B′. Es la fórmula por defecto (D-MB3-4).
  - `terzaghi`: Terzaghi (1943) con un bloque de 0,7·B (o D si el estrato firme está a menos de 0,7·B), con q y
    Nc de dato: Caltrans, Trenching and Shoring Manual, cap. 10 (jul. 2025), ecs. 10-3-2 a 10-3-5, pp. 10-17 a 10-20;
    equivale a GEC 4 (FHWA-IF-99-015) ecs. 34 y 36 (pp. 105-106) con q agregada:
        FS = c·Nc·b / (σv·b + q·b − S),   b = min(0,7·B, D)
  - `bjerrum_eide`: «zapata negativa» de Bjerrum y Eide (1956) con Nc de dato: USS, Steel Sheet Piling Design Manual
    (1984), p. 116, y GEC 4 ec. 37 (p. 107) con q agregada:
        FS = c·Nc / (σv + q)

σv es la tensión vertical TOTAL neta en el sello (MB3-E6, D-2): el peso total de la columna retenida (γ sobre la napa,
γsat bajo ella) menos el contrapeso del agua del lado excavado, γw·máx(0, H − z_e). Con agua al mismo nivel a ambos lados
(z_e = z_w) equivale a γ′ bajo la napa, que es la convención de USS p. 116; con la excavación agotada (z_e = H, la
omisión) no hay contrapeso. Un solo FS: no hay contraste de convenciones.
Ns = σv/c y su aviso (Ns > 4, GEC 4 ap. C, p. C-1).

Uso:
    python3 mb3_basal_proto.py documento.ogw.json
"""
from __future__ import annotations

import importlib.util
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("mb3_proto", HERE / "mb3_proto.py")
assert _spec is not None and _spec.loader is not None
P = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(P)

ModelError = P.ModelError

TOL = P.TOL  # 1e-9: tolerancia de las comparaciones contra el mínimo y contra Ns = 4 (como en anchors.rs)
NC_STRIP = 5.14  # Nc de la zapata continua lisa (Chang 2000; Das ec. 10.16)
NC_MAX = 12.0  # tope de validación de `nc` (las figuras de Nc de GEC 4 y de USS llegan a ≈ 10)
BLOCK = 0.7  # ancho del bloque de Terzaghi en múltiplos de B (Caltrans 10-3-2)
METHODS = ("das_chang", "terzaghi", "bjerrum_eide")
FS_MIN = {"permanent": 2.5, "temporary": 1.5}  # GEC 4 (FHWA-IF-99-015), §5.8.2.2, p. 107
NS_LIMIT = 4.0  # GEC 4, ap. C, p. C-1: Ns > 4 es arcilla blanda a media bajo el sello
NC_CHART = (5.14, 9.0)  # rango de Nc de las figuras (franja lisa a cuadrado profundo); fuera de él, aviso
FIELDS = ("method", "width", "length", "nc", "firm_depth", "condition")


def _need(cond, path, msg):
    if not cond:
        raise ModelError(f"{path}: {msg}")


# ------------------------------------------------------------------------------------------ documento
def normalize_basal(doc, m):
    """Valida `basal` y `undrained_strength` del documento `doc` (ya normalizado como `m` por `mb3_proto`)."""
    raw = doc.get("basal")
    _need(raw is not None, "basal", "es obligatorio")
    _need(isinstance(raw, dict), "basal", "debe ser un objeto")
    for key in raw:
        _need(key in FIELDS, f"basal.{key}", "campo desconocido")
    method = raw.get("method")
    _need(method is not None, "basal.method", "es obligatorio")
    _need(method in METHODS, "basal.method", "debe ser " + " o ".join(f'"{x}"' for x in METHODS))
    _need("width" in raw, "basal.width", "es obligatorio")
    width = P._number(raw["width"], "basal.width", 0.0, lo_strict=True)
    length = None
    if raw.get("length") is not None:
        _need(method == "das_chang", "basal.length", "solo se usa con \"das_chang\"")
        length = P._number(raw["length"], "basal.length", 0.0, lo_strict=True)
        _need(length >= width, "basal.length", "debe ser ≥ basal.width")
    nc = None
    if method == "das_chang":
        _need("nc" not in raw, "basal.nc", "solo se usa con \"terzaghi\" y \"bjerrum_eide\"")
    else:
        _need(raw.get("nc") is not None, "basal.nc", f"es obligatorio con \"{method}\" (dato del gráfico de Nc)")
        nc = P._number(raw["nc"], "basal.nc", 0.0, hi=NC_MAX, lo_strict=True)
    h = m["h"]
    firm = raw.get("firm_depth")
    if firm is not None:
        firm = P._number(firm, "basal.firm_depth", 0.0)
        _need(firm > h, "basal.firm_depth", "debe ser mayor que wall.height")
    cond = raw.get("condition")
    _need(cond is not None, "basal.condition", "es obligatorio")
    _need(cond in ("permanent", "temporary"), "basal.condition", "debe ser \"permanent\" o \"temporary\"")

    strata_in = doc["ground"]["strata"]
    cu = []
    for i, s in enumerate(strata_in):
        v = s.get("undrained_strength")
        cu.append(None if v is None else P._number(v, f"ground.strata[{i}].undrained_strength", 0.0, lo_strict=True))
    zw = m["zw"]
    if zw is not None:  # contrato §2: γsat obligatorio si la napa cruza el estrato dentro de [0, H]
        for i, (s, sin) in enumerate(zip(m["strata"], strata_in)):
            if min(s["bottom"], h) - max(s["top"], zw) > 1e-12:
                p = f"ground.strata[{i}].unit_weight_sat"
                _need("unit_weight_sat" in sin, p, "falta: la napa cruza este estrato dentro de la altura excavada")
                _need(s["gamma_sat"] > m["gw"], p, "debe ser mayor que el peso unitario del agua")
    return {"method": method, "width": width, "length": length, "nc": nc, "firm_depth": firm, "condition": cond, "cu": cu}


# ------------------------------------------------------------------------------------------ términos
def sigma_v(m):
    """σv total neta en el sello (kPa): γ sobre la napa, γsat bajo ella, menos γw·máx(0, H − z_e) (MB3-E6, D-2).

    Sin napa activa no hay agua. Con z_e = z_w (agua a igual nivel) da γ′ bajo la napa, como USS p. 116. Se parte de la
    tensión efectiva de A (γ′ bajo la napa) y se le suma el agua que queda sin contrapeso: γw·(z_e − z_w).
    """
    sv_eff = P.effective_stress(m)[-1][3]
    if m["zw"] is None:
        return sv_eff
    return sv_eff + m["gw"] * (m["ze"] - m["zw"])


def _overlap(s, a, b):
    return max(0.0, min(s["bottom"], b) - max(s["top"], a))


def c_base(m, cu, depth):
    """c_u promedio ponderado por espesor en `[H, H + depth]`; error si algún estrato cruzado no lo tiene."""
    h, acc = m["h"], 0.0
    for i, s in enumerate(m["strata"]):
        ov = _overlap(s, h, h + depth)
        if ov <= 1e-12:
            continue
        _need(cu[i] is not None, f"ground.strata[{i}].undrained_strength",
              f"falta: el mecanismo de fondo cruza este estrato (hasta z = {h + depth:.3f} m)")
        acc += cu[i] * ov
    return acc / depth


def shear_resultant(m, cu):
    """S = ∫ c_u dz en `[0, H]` (kN/m): la cohesión de la columna retenida. Un estrato sin c_u aporta 0 (conservador)."""
    return sum(cu[i] * _overlap(s, 0.0, m["h"]) for i, s in enumerate(m["strata"]) if cu[i] is not None)


def dec(v, nd=2):
    """Número con coma decimal, como los textos del motor (MB3-E4)."""
    return f"{v:.{nd}f}".replace(".", ",")


def fs_text(fs, fs_min):
    """FS del aviso `basal_fs_below_minimum` (MB3-E8 D-2, H-F-04): 2 decimales, salvo que el redondeo llegue al mínimo
    (un FS 1,5 − 2,5e-9 está bajo el mínimo por más que TOL y diría «1,50 es menor que el mínimo 1,5»): entonces va el piso
    a 2 decimales, ⌊100·fs⌋/100."""
    if float(f"{fs:.2f}") >= fs_min:
        return dec(math.floor(100.0 * fs) / 100.0)
    return dec(fs)


def _fs(method, nc, c, sv, q, s_res, depth, length):
    """FS y términos del método para una tensión vertical `sv` dada. `depth` es B′ (Das, Bjerrum-Eide) o el bloque."""
    if method == "das_chang":
        b2 = math.sqrt(2.0) * depth
        shape = 1.0 if length is None else 1.0 + 0.2 * b2 / length
        bearing, shear, den = NC_STRIP * c * shape, s_res / depth, sv + q
        return (bearing + shear) / den, {"b_prime": depth, "b_double_prime": b2, "shape_factor": shape,
                                         "bearing": bearing, "shear": shear, "numerator": bearing + shear,
                                         "denominator": den}
    if method == "terzaghi":
        weight, surcharge = sv * depth, q * depth
        driving, resisting = weight + surcharge - s_res, c * nc * depth
        return (resisting / driving if driving > 0.0 else None), {
            "block_width": depth, "weight": weight, "surcharge_load": surcharge, "shear_resistance": s_res,
            "driving": driving, "resisting": resisting, "nc": nc}
    den = sv + q  # bjerrum_eide
    return c * nc / den, {"resisting": c * nc, "denominator": den, "nc": nc}


def assumptions(method):
    """Textos fijos del informe (contrato §4: un `assumptions` por regla)."""
    rule = {
        "das_chang": "Fondo: Das, Principles of Foundation Engineering, 7.ª ed., ec. 10.16, p. 521 (Chang 2000), con la"
                     " sobrecarga q: FS = [5,14·c·(1 + 0,2·B″/L) + S/B′]/(σv + q), con B′ = mín(T, B/√2) y B″ = √2·B′.",
        "terzaghi": "Fondo: Terzaghi (1943) con un bloque de 0,7·B (D si el estrato firme está más cerca), con q y Nc de"
                    " dato: Caltrans, Trenching and Shoring Manual, cap. 10, ecs. 10-3-2 a 10-3-5 (GEC 4, ecs. 34 y 36,"
                    " con q agregada): FS = c·Nc·b/(σv·b + q·b − S).",
        "bjerrum_eide": "Fondo: «zapata negativa» de Bjerrum y Eide con Nc de dato: USS 1984, p. 116 (GEC 4, ec. 37,"
                        " con q agregada): FS = c·Nc/(σv + q).",
    }[method]
    return [
        rule,
        "σv: tensiones totales. Peso total de la columna retenida (γ sobre la napa y γsat bajo ella) menos el contrapeso"
        " del agua del lado excavado, γw·máx(0, H − z_e); con la excavación agotada (z_e = H) no hay contrapeso. Con"
        " agua al mismo nivel a ambos lados (z_e = z_w) equivale a γ′ bajo la napa, el caso de USS 1984, p. 116.",
        "c_u: promedio ponderado por espesor entre el sello y la profundidad del mecanismo (B′ o el bloque); S = ∫ c_u dz"
        " sobre [0, H] y un estrato sin c_u aporta 0 (conservador).",
        "q es una sobrecarga uniforme y extensa, sumada en vertical (sin K). El sifonamiento en arena y la estabilidad"
        " global no se verifican aquí (GEC 4, p. 105).",
        "FS mínimo de 2,5 en condición permanente y de 1,5 en temporal (GEC 4, p. 107).",
    ]


def basal(doc):
    """Estabilidad de fondo del documento 0.3 con bloque `basal`.

    Devuelve `{"basal": bloque, "warnings": [...], "assumptions": [...]}`; el bloque es el del informe propuesto.
    """
    m = P.normalize(doc)
    b = normalize_basal(doc, m)
    h, width, length, method, nc = m["h"], b["width"], b["length"], b["method"], b["nc"]
    t = None if b["firm_depth"] is None else b["firm_depth"] - h
    root2 = math.sqrt(2.0)
    sv, q = sigma_v(m), m["q"]
    s_res = shear_resultant(m, b["cu"])
    if method == "terzaghi":
        # Caltrans 10-3.01: si el estrato firme está a D ≤ 0,7·B, el bloque mide D (W, q y Qu); S no cambia.
        depth = BLOCK * width if t is None else min(BLOCK * width, t)
        governs = t is not None and t < BLOCK * width
    else:
        depth = width / root2 if t is None else min(t, width / root2)  # B′ (Das; GEC 4 ec. 35 y 36)
        governs = t is not None and t < width / root2
    c = c_base(m, b["cu"], depth)
    fs, terms = _fs(method, nc, c, sv, q, s_res, depth, length)
    fs_min = FS_MIN[b["condition"]]
    ok = fs is None or fs >= fs_min - TOL
    ns, ns_q = sv / c, (sv + q) / c
    block = {
        "method": method, "condition": b["condition"], "fs": fs, "fs_min": fs_min, "ok": ok, "ns": ns,
        "ns_with_surcharge": ns_q, "sigma_v": sv, "surcharge": q, "c_base": c, "shear_resultant": s_res,
        "mechanism_depth": depth, "firm": {"t": t, "governs": governs}, "terms": terms,
    }
    warnings = []
    if nc is not None and not NC_CHART[0] <= nc <= NC_CHART[1]:
        warnings.append({"code": "basal_nc_outside_chart", "path": "basal.nc", "message": (
            f"Nc = {dec(nc)} queda fuera del rango de las figuras de Bjerrum y Eide ({dec(NC_CHART[0])} a"
            f" {dec(NC_CHART[1])}); revise la lectura del gráfico")})
    if ns > NS_LIMIT + TOL:
        warnings.append({"code": "basal_ns_above_4", "path": "basal", "message": (
            f"Ns = σv/c_u = {dec(ns)} supera 4 (GEC 4, ap. C, p. C-1): con arcilla blanda a media bajo el sello no se"
            " desarrolla pasivo bajo el último anclaje y la presión sobre el muro queda desbalanceada; el FS de fondo"
            " no cubre ese efecto")})
    if fs is None:
        warnings.append({"code": "basal_no_uplift_load", "path": "basal", "message": (
            "la cohesión de la columna retenida iguala o supera su peso y la sobrecarga sobre el bloque: no hay empuje"
            " neto de levantamiento y el FS no se define")})
    elif not ok:
        cond = {"permanent": "permanente", "temporary": "temporal"}[b["condition"]]
        warnings.append({"code": "basal_fs_below_minimum", "path": "basal", "message": (
            f"FS de fondo = {fs_text(fs, fs_min)} es menor que el mínimo {dec(fs_min, 1)} de la condición {cond} (GEC 4, p. 107);"
            " con un FS menor las cargas sobre el último anclaje crecen y hay que evaluarlas con equilibrio límite o"
            " con Henkel")})
    return {"basal": block, "warnings": warnings, "assumptions": assumptions(method)}


def analyze(doc):
    """Informe de A (`mb3_proto.analyze`, sin tocar) más el bloque `basal` si el documento lo trae."""
    rep = P.analyze(doc)
    rep["engine"] = "mb3_basal_proto 0.1"
    if "basal" in doc:
        res = basal(doc)
        rep["basal"] = res["basal"]
        rep["warnings"] = rep["warnings"] + res["warnings"]
        rep["assumptions"] = list(rep.get("assumptions", [])) + res["assumptions"]  # se agregan a las de A (MB3-E6 D-2)
    return rep


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 1:
        sys.stderr.write("uso: mb3_basal_proto.py documento.ogw.json\n")
        return 2
    with open(argv[0], encoding="utf-8") as fh:
        doc = json.load(fh)
    json.dump(analyze(doc), sys.stdout, indent=1, ensure_ascii=False)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
