#!/usr/bin/env python3
"""Genera los modelos de entrada de la batería diferencial M1 (formato v0.8); solo escribe en `cases_m1/`.

Cada modelo lleva su intención en `meta.notes`. Los círculos fijos son el crítico de la búsqueda Bishop de cSlope sobre el mismo
modelo, sin redondear (`CIRCLES`, que `m1_oracle.py --circles` reproduce y `test_m1.py` verifica), como en F3B. Los modelos
no usan ningún valor publicado: la batería compara motores entre sí (criterios E9b de F8.13: fija |Δ| ≤ 0,5 %; búsqueda de
un lado, FS_ogs ≤ 1,01·FS_cSlope).

Familias, por capacidad de F8.13:

| prefijo | capacidad | modelos |
|---|---|---|
| MOD | moduladora `anisotropy` en Mohr-Coulomb | I-5, I-7 (espejo) e I-6 de X40; talud simple (X38 §3.4); dos sobre ACADS 1(a) |
| UND | moduladora en no drenado | talud simple (X38 §3.4) |
| SHA | moduladora en SHANSEP | V047a con SHANSEP |
| CUR | curva `shear_normal` | I-8 e I-9 de X40; V100 |
| BB  | Barton-Bandis muestreado | los tres juegos de X39 §5 |
| JNT | junta con escalón (a = b) | a favor y en contra del talud, y el espejo |
"""
from __future__ import annotations

import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
V08 = "0.8"
GAMMA_W = 9.807

# --- Geometrías ---------------------------------------------------------------------------------------------------------------
# Talud simple de cSlope (`cslope.examples.simple_slope`): 10 m de alto, 2H:1V, desliza hacia +x.
SIMPLE = [[0, 0], [0, 15], [15, 15], [35, 5], [50, 5], [50, 0]]
# ACADS 1(a) (V047a): desliza hacia -x.
ACADS = [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]]
# X40 §3.3: talud de 20 m, cara de (20, 10) a (50, 25), desliza hacia -x; banda de 1,5 m con tan = 0,3 hacia la cara.
BAND = [[0, 0], [0, 10], [20, 10], [50, 25], [70, 25], [70, 0]]
BAND_UP = [[40, 20], [56.6667, 25]]
BAND_LO = [[32.5, 16.25], [61.6667, 25]]
# V100 (X40 §1.2): talud 1:4, 20 m, desliza hacia -x.
V100_POLYGON = [[0, 0], [0, 10], [16, 10], [96, 30], [112, 30], [112, 0]]
V47A_SHANSEP = {"ratio": 0.25, "exponent": 0.8, "pop": 40.0}

# Círculos fijos: (xc, yc, r) del crítico de Bishop de cSlope sobre el mismo modelo (`m1_oracle.py --circles`).
CIRCLES: dict[str, tuple[float, float, float]] = {}
try:     # el archivo lo escribe `m1_oracle.py --circles`; sin él los modelos salen sin superficie fija
    CIRCLES = {k: tuple(v) for k, v in json.loads((HERE / "cases_m1" / "circles.json").read_text(encoding="utf-8")).items()}
except FileNotFoundError:
    pass


def mirror(points: list, width: float) -> list:
    """x → width − x, con el orden de los vértices invertido para conservar el sentido del recorrido."""
    return [[round(width - x, 6), y] for x, y in points][::-1]


def mc(mid: str, gamma: float, c: float, phi: float, **extra) -> dict:
    return {"id": mid, "name": mid, "model": "mohr_coulomb", "unit_weight": gamma, "unit_weight_sat": None,
            "cohesion": c, "friction_angle": phi, "ru": None, **extra}


def model(mid: str, title: str, notes: str, materials: list[dict], regions: list[dict], direction: str,
          methods: tuple[str, ...] = ("bishop", "spencer"), circle: bool = True, water: dict | None = None) -> dict:
    analysis: dict = {"methods": list(methods), "slices": 50, "tolerance": 1e-05, "max_iterations": 500, "min_m_alpha": 0.2,
                      "search": {"type": "circular_entry_exit", "n_entry": 20, "n_exit": 20, "n_radius": 20,
                                 "max_radius_factor": 5.0, "refine": True}}
    if circle and mid in CIRCLES:
        xc, yc, r = CIRCLES[mid]
        analysis["surface"] = {"type": "circle", "xc": xc, "yc": yc, "r": r}
    out = {"format": "opengeoslide", "version": V08, "meta": {"id": mid, "title": title, "notes": notes}, "units": "SI",
           "materials": materials, "regions": regions, "slope": {"direction": direction}, "analysis": analysis}
    if water:
        out["water"] = water
    return out


def one_region(material: str, polygon: list) -> list[dict]:
    return [{"material": material, "polygon": polygon}]


def band_regions(rock: str, band: str, mirrored: bool = False) -> list[dict]:
    """Roca bajo la banda, banda y roca sobre la banda (X40 §3.3): tres polígonos que comparten aristas."""
    lower = [[0, 0], [0, 10], [20, 10], [32.5, 16.25], [61.6667, 25], [70, 25], [70, 0]]
    band_poly = [[32.5, 16.25], [61.6667, 25], [56.6667, 25], [40, 20]]
    upper = [[40, 20], [50, 25], [56.6667, 25]]
    regions = [{"material": rock, "polygon": lower}, {"material": band, "polygon": band_poly},
               {"material": rock, "polygon": upper}]
    if mirrored:
        regions = [{"material": r["material"], "polygon": mirror(r["polygon"], 70)} for r in regions]
    return regions


BAND_FACTOR = 0.8
BAND_PLANAR_NOTE = (
    "Desviación de X40 declarada: la ventana vale {f} y no 0,6. Con 0,6 la superficie crítica de cSlope es el plano de la banda "
    "(círculo de radio 2,4e5 m, el límite de su búsqueda): ni es un círculo ni lo alcanza la búsqueda de ogs (max_radius_factor). "
    "Con {f} el crítico es un círculo de radio ~100 m y el FS baja igual frente a la banda sin moduladora."
)


def aniso_band_model(mid: str, title: str, notes: str, center: float, mirrored: bool = False,
                     methods: tuple[str, ...] = ("bishop", "spencer")) -> dict:
    """I-5 a I-7 de X40: roca MC c = 20, φ = 30 y banda MC c = 5, φ = 20 con una ventana de ancho 6° a cada lado y valor
    `BAND_FACTOR` (X40 usa 0,6; ver `BAND_PLANAR_NOTE`). La función se escribe en el marco del deslizamiento: la misma para el
    modelo y su espejo."""
    window = [[-60.0, 1.0], [center - 6.0, 1.0], [center, BAND_FACTOR], [center + 6.0, 1.0], [60.0, 1.0]]
    rock = mc("roca", 20.0, 20.0, 30.0)
    band = mc("banda", 20.0, 5.0, 20.0, anisotropy=window)
    return model(mid, title, notes, [rock, band], band_regions("roca", "banda", mirrored),
                 "left_to_right" if mirrored else "right_to_left", methods)


def band_shear_normal(mid: str, title: str, notes: str, points: list, methods=("bishop", "spencer")) -> dict:
    rock = mc("roca", 20.0, 20.0, 30.0)
    band = {"id": "banda", "name": "banda", "model": "shear_normal", "unit_weight": 20.0, "unit_weight_sat": None, "ru": None,
            "strength_curve": points}
    return model(mid, title, notes, [rock, band], band_regions("roca", "banda"), "right_to_left", methods)


def v100_points() -> list:
    """La curva de V100: la que ya está en el caso promovido (τ = 1,4·σ′^0,8, 40 puntos log más el origen)."""
    case = json.loads((ROOT / "verification" / "cases" / "V100.json").read_text(encoding="utf-8"))
    return case["model"]["materials"][0]["strength_curve"]


def joint_model(mid: str, title: str, notes: str, dip: float, dip_direction: str, direction: str, mirrored: bool,
                half_width: float = 12.0, factor: float = 0.5) -> dict:
    """Roca MC c = 20, φ = 30 con una junta de escalón (a = b) c = 20·f, φ = 30·f (F8.13: c_j/c_r = φ_j/φ_r)."""
    joint = {"dip": dip, "dip_direction": dip_direction, "a": half_width, "b": half_width,
             "strength": {"model": "mohr_coulomb", "cohesion": 20.0 * factor, "friction_angle": 30.0 * factor}}
    polygon = mirror(BAND, 70) if mirrored else BAND
    return model(mid, title, notes, [mc("roca", 20.0, 20.0, 30.0, joints=[joint])], one_region("roca", polygon), direction)


# E18d §5: en estos modelos la búsqueda circular de ogs con `max_radius_factor` 5 queda sobre el crítico de cSlope (círculos de 84 a 129 m
# en un talud de 70 m de ancho). Se declara 10, con la cifra medida de Bishop frente a cSlope (el oráculo no usa el factor: `m1_oracle.py`
# lo ignora, solo mira el presupuesto n_entry·n_exit·n_radius). Los checks en el círculo fijo no cambian.
RADIUS_FACTOR = 10.0
RADIUS_MEASURED = {          # id: (Δ con factor 5, Δ con factor 10), ogs frente a cSlope, Bishop, búsqueda
    "M1-MOD-01": (0.01302, 0.00263), "M1-MOD-02": (0.01302, 0.00263), "M1-MOD-03": (0.02899, 0.00441),
    "M1-CUR-01": (0.01816, 0.00197), "M1-CUR-02": (0.02296, 0.01131),
}


def models() -> list[dict]:
    rows = _models()
    for m in rows:
        measured = RADIUS_MEASURED.get(m["meta"]["id"])
        if measured is None:
            continue
        m["analysis"]["search"]["max_radius_factor"] = RADIUS_FACTOR
        m["meta"]["notes"] += (f" E18d §5: `max_radius_factor` {RADIUS_FACTOR:g} en la búsqueda; con 5 ogs quedaba {100 * measured[0]:+.2f} % sobre el "
                               f"crítico de cSlope (Bishop) y con {RADIUS_FACTOR:g} queda {100 * measured[1]:+.2f} %.")
    for m in rows:
        cid = m["meta"]["id"]
        if cid in JOINT_SLICES_MEASURED:
            m["analysis"]["slices"] = JOINT_SLICES
            m["meta"]["notes"] += JOINT_SLICES_NOTE.format(slices=JOINT_SLICES, at50=JOINT_SLICES_MEASURED[cid][0], at200=JOINT_SLICES_MEASURED[cid][1])
        if cid == "M1-CUR-02":
            m["analysis"]["search"].update(n_entry=CUR02_MESH, n_exit=CUR02_MESH, n_radius=CUR02_MESH)
            m["meta"]["notes"] += (f" E18g §2: malla de búsqueda {CUR02_MESH}×{CUR02_MESH}×{CUR02_MESH}; con 20×20×20 y `max_radius_factor` 10 ogs quedaba +1,13 % "
                                   "sobre cSlope (1,12244 frente a 1,10989) por la resolución de la malla; "
                                   f"con {CUR02_MESH}×{CUR02_MESH}×{CUR02_MESH} la búsqueda de ogs da 1,10996 y la de cSlope 1,11726 (ogs −0,65 %), y en el círculo fijo de ese oráculo ogs da 1,11744 (+0,02 %). "
                                   "E18k §2: el mínimo de cada motor entre las dos mallas coincide a +0,007 % (1,10996 frente a 1,10989); la búsqueda de los dos es sensible a la malla en este modelo, del orden de ±1 %.")
    return rows


# E18g §1: los checks de juntas con escalón (a = b) de la batería se corren con 200 dovelas en los dos motores. A 50 dovelas la partición de
# ogs y la de cSlope difieren en la dovela del borde de la ventana (base 17,975° en ogs y 18,000° en cSlope, borde en 18°) y el FS salta ±1,8 %
# por esa sola dovela, en los dos motores; no es un error de ley.
JOINT_SLICES = 200
JOINT_SLICES_NOTE = (" E18g §1: se corre con {slices} dovelas en los dos motores: a 50 dovelas la partición de ogs y la de cSlope difieren en la dovela del borde de "
                     "la ventana (base 17,975° en ogs y 18,000° en cSlope, borde en 18°) y el FS fijo salta ±1,8 % por esa sola dovela, en los dos motores "
                     "(mover a de 12,00° a 12,03° baja ogs de 1,38598 a 1,36114). Δ de ogs frente a cSlope, círculo fijo, Bishop / Spencer: a 50 dovelas {at50}, a {slices} dovelas {at200}.")
JOINT_SLICES_MEASURED = {          # id: (Δ a 50 dovelas, Δ a 200 dovelas), círculo fijo, Bishop / Spencer
    "M1-JNT-01": ("+1,77 % / +1,79 %", "+0,04 % / +0,04 %"), "M1-JNT-03": ("+1,77 % / +1,79 %", "+0,04 % / +0,04 %"),
    "M1-JNT-04": ("+0,81 % / +1,01 %", "+0,18 % / +0,23 %"), "M1-JNT-02": ("+0,01 % / +0,01 %", "+0,00 % / +0,00 %"),
}
CUR02_MESH = 60


def _models() -> list[dict]:
    rows: list[dict] = []
    # ---------------------------------------------------------------------------------------- moduladora (Mohr-Coulomb)
    rows.append(aniso_band_model(
        "M1-MOD-01", "X40 I-5: banda con ventana de 0,8 en α = +16,7°",
        "X40 I-5. Roca MC c 20, φ 30; banda MC c 5, φ 20 con una moduladora de 0,8 en α = +16,7° (±6°). La base que baja en el "
        "sentido del deslizamiento es la débil: el FS baja frente a la banda sin moduladora. " + BAND_PLANAR_NOTE.format(f=BAND_FACTOR), 16.7))
    rows.append(aniso_band_model(
        "M1-MOD-02", "X40 I-7: espejo de I-5 (x → 70 − x, desliza hacia +x)",
        "X40 I-7. El espejo de M1-MOD-01 con la misma función: la moduladora va con el sentido del deslizamiento (F8.0), no se "
        "refleja. El FS es el de M1-MOD-01 (G3). " + BAND_PLANAR_NOTE.format(f=BAND_FACTOR), 16.7, mirrored=True, methods=("bishop",)))
    rows.append(aniso_band_model(
        "M1-MOD-03", "X40 I-6: banda con ventana de 0,8 en α = −16,7° (sin efecto)",
        "X40 I-6. Ninguna base de la banda cae en la ventana de −16,7°: el FS es el de la banda sin moduladora. Control del signo. "
        + BAND_PLANAR_NOTE.format(f=BAND_FACTOR),
        -16.7, methods=("bishop",)))
    am = [[-90.0, 0.5], [0.0, 1.0], [90.0, 1.5]]
    rows.append(model(
        "M1-MOD-04", "X38 §3.4: talud simple con la moduladora M = [(−90, 0,5), (0, 1), (90, 1,5)]",
        "X38 §3.4 (`af_M`). Talud simple de cSlope, MC c 5, φ 30, γ 19, moduladora lineal en α: c·f y φ·f por dovela.",
        [mc("suelo", 19.0, 5.0, 30.0, anisotropy=am)], one_region("suelo", SIMPLE), "left_to_right"))
    rows.append(model(
        "M1-MOD-05", "ACADS 1(a) con la moduladora M = [(−90, 0,5), (0, 1), (90, 1,5)]",
        "Brief V1: primer modelo sobre ACADS 1(a) (V047a, MC c 3, φ 19,6, γ 20), con la moduladora de X38 §3.4.",
        [mc("suelo", 20.0, 3.0, 19.6, anisotropy=am)], one_region("suelo", ACADS), "right_to_left"))
    rows.append(model(
        "M1-MOD-06", "ACADS 1(a) con una moduladora escalonada alrededor de α = +20°",
        "Brief V1: segundo modelo sobre ACADS 1(a), con la moduladora de ventana [(−60, 1), (10, 1), (20, 0,7), (30, 1), (60, 1)]: "
        "solo las bases entre 10° y 30° pierden resistencia.",
        [mc("suelo", 20.0, 3.0, 19.6, anisotropy=[[-60.0, 1.0], [10.0, 1.0], [20.0, 0.7], [30.0, 1.0], [60.0, 1.0]])],
        one_region("suelo", ACADS), "right_to_left"))
    # ---------------------------------------------------------------------------------------- moduladora (no drenado)
    rows.append(model(
        "M1-UND-01", "X38 §3.4: talud simple no drenado, Su = 30 kPa con moduladora [(−45, 0,82), (0, 1), (60, 1,5)]",
        "X38 §3.4 (`undrained_aniso`). Su 30 kPa, γ 19; el factor multiplica Su (cSlope: `anisotropy` del modelo undrained).",
        [{"id": "arcilla", "name": "arcilla", "model": "undrained", "unit_weight": 19.0, "unit_weight_sat": None,
          "undrained_strength": 30.0, "ru": None, "anisotropy": [[-45.0, 0.82], [0.0, 1.0], [60.0, 1.5]]}],
        one_region("arcilla", SIMPLE), "left_to_right", methods=("bishop", "spencer")))
    # ---------------------------------------------------------------------------------------- moduladora (SHANSEP)
    rows.append(model(
        "M1-SHA-01", "V047a con SHANSEP (S = 0,25, m = 0,8, POP 40 kPa) y la moduladora [(−45, 0,82), (0, 1), (60, 1,5)]",
        "SHANSEP sobre V047a (S 0,25, m 0,8, POP 40 kPa, γ 20) con una moduladora: el factor multiplica Su (cSlope: `anisotropy` del modelo shansep). "
        "Desviación declarada de la fila X30 (OCR 1): con OCR 1 la Su es casi nula bajo la superficie y el crítico de cSlope es una superficie somera de "
        "radio 257 m (su límite); con POP 40 kPa el crítico es un círculo de radio ~27 m.",
        [{"id": "suelo", "name": "suelo", "model": "shansep", "unit_weight": 20.0, "unit_weight_sat": 20.0,
          "shansep": dict(V47A_SHANSEP), "anisotropy": [[-45.0, 0.82], [0.0, 1.0], [60.0, 1.5]]}],
        one_region("suelo", ACADS), "right_to_left"))
    # ---------------------------------------------------------------------------------------- curva τ-σ′n
    rows.append(band_shear_normal(
        "M1-CUR-01", "X40 I-8: banda con shear_normal recta (c = 3, φ = 16°)",
        "X40 I-8, con la recta (c = 3, φ = 16°) en lugar de (c = 0, φ = 12°) de X40: con la recta de X40 el crítico de cSlope es el plano de la "
        "banda (radio 2,4e5 m), que ni es un círculo ni lo alcanza la búsqueda de ogs. La recta es Mohr-Coulomb (X39 §5). Roca MC c 20, φ 30.",
        [[0.0, 3.0], [1000.0, round(3.0 + 1000 * math.tan(math.radians(16.0)), 9)]]))
    rows.append(band_shear_normal(
        "M1-CUR-02", "X40 I-9: banda con la curva τ = 3 + 25(1 − exp(−σ′/60)), 0 a 600 kPa",
        "X40 I-9, con una ordenada en el origen de 3 kPa sumada a la curva 25(1 − exp(−σ′/60)) de X40 (misma razón que M1-CUR-01: sin ella el "
        "crítico es el plano de la banda). La curva con meseta se muestrea cada 20 kPa y cSlope y ogs la leen por tramos.",
        [[float(s), round(3.0 + 25 * (1 - math.exp(-s / 60.0)), 4)] for s in range(0, 601, 20)], methods=("bishop",)))
    v100 = {"id": "clay", "name": "clay", "model": "shear_normal", "unit_weight": 20.0, "unit_weight_sat": None, "ru": 0.3,
            "strength_curve": v100_points()}
    rows.append(model(
        "M1-CUR-03", "V100: la curva de potencia τ = 1,4·σ′^0,8 con ru = 0,3 (Jiang, Baker y Yamagami)",
        "El modelo de V100 (verification/cases/V100.json) como fila diferencial: curva de 40 puntos más el origen, ru 0,3.",
        [v100], one_region("clay", V100_POLYGON), "right_to_left"))
    # ---------------------------------------------------------------------------------------- Barton-Bandis (X39 §5)
    for i, (phi_r, jrc, jcs) in enumerate([(30.0, 8.0, 50000.0), (30.0, 16.0, 100.0), (25.0, 4.0, 100.0)], 1):
        rows.append(model(
            f"M1-BB-{i:02d}", f"Barton-Bandis muestreado: φr {phi_r:g}, JRC {jrc:g}, JCS {jcs:g}",
            f"X39 §5, juego {i} de los tres de la exploración: talud simple de cSlope, γ 19, φr {phi_r:g}°, JRC {jrc:g}, JCS {jcs:g} kPa. "
            "El conversor lo muestrea como shear-normal (0, 0) más 200 puntos log entre 1e-6·JCS y 2·JCS, con los nodos de JCS y del tope de 70°.",
            [{"id": "junta", "name": "junta", "model": "barton_bandis", "unit_weight": 19.0, "unit_weight_sat": None, "ru": None,
              "phi_r": phi_r, "jrc": jrc, "jcs": jcs}], one_region("junta", SIMPLE), "left_to_right"))
    # ---------------------------------------------------------------------------------------- junta con escalón
    rows.append(joint_model(
        "M1-JNT-01", "Junta con escalón en contra del talud: dip 30° `left`, desliza hacia −x",
        "Roca MC c 20, φ 30 con una familia de juntas (a = b = 12°, c 10, φ 15: f = 0,5). Buza hacia la cara: α_j = +30° en el "
        "marco del deslizamiento, la base crítica cae en la ventana (en contra del talud).",
        30.0, "left", "right_to_left", mirrored=False))
    rows.append(joint_model(
        "M1-JNT-02", "Junta con escalón a favor del talud: dip 30° `right`, desliza hacia −x",
        "Misma roca y junta que M1-JNT-01 con el buzamiento hacia el interior del macizo: α_j = −30°, ninguna base crítica cae en la "
        "ventana (a favor del talud).",
        30.0, "right", "right_to_left", mirrored=False))
    rows.append(joint_model(
        "M1-JNT-03", "Espejo de M1-JNT-01: dip 30° `right`, desliza hacia +x",
        "El espejo de M1-JNT-01 (x → 70 − x, `dip_direction` invertida): α_j = +30° otra vez (F8.13: α_j = s·β, s = −1 de izquierda a "
        "derecha). El FS es el de M1-JNT-01 (G3).",
        30.0, "right", "left_to_right", mirrored=True))
    rows.append(joint_model(
        "M1-JNT-04", "Junta con escalón ancha y débil en contra del talud: dip 20° `left`, a = b = 25°, f = 0,4",
        "Una ventana de 20° ± 25° (de −5° a 45°) con c 8 y φ 12 en una roca c 20, φ 30: la ventana cubre casi toda la base del "
        "deslizamiento, así que el FS es cercano al de la junta sola.",
        20.0, "left", "right_to_left", mirrored=False, half_width=25.0, factor=0.4))
    return rows


def main() -> None:
    directory = HERE / "cases_m1"
    directory.mkdir(exist_ok=True)
    rows = models()
    for m in rows:
        (directory / (m["meta"]["id"] + ".ogs.json")).write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(rows)} modelos M1")


if __name__ == "__main__":
    main()
