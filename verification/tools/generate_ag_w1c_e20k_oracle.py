"""AG-W1c, E20k: casos y oráculo de la extrapolación y del bloque polinómico de la TPS.

Genera `crates/ogs-core/tests/data/ag_w1c_e20k_oracle.json`: grillas (centrado de valores, bloque polinómico,
datos ordinarios con desplazamientos, escalas y permutaciones) con la spline exacta de los **mismos bits `f64`** de
la entrada en aritmética decimal a 100 y a 150 dígitos (`generate_ag_w1c_e20f_oracle.oracle`, que comprueba que las
dos precisiones coinciden y que `Pᵀw = 0`). Es independiente del algoritmo de Rust: la prueba
`crates/ogs-core/tests/ag_w1c_e20k.rs` compara cada consulta aceptada con `1e-9·rango`, o exige un rechazo
explícito, y exige la aceptación de los casos marcados `must_accept` (datos geotécnicos ordinarios).

Uso (con el Python de oráculos): `python3 verification/tools/generate_ag_w1c_e20k_oracle.py [--check]`.
`--check` regenera y compara con el archivo versionado, sin escribirlo.
"""
import json
import random
import struct
import sys
from decimal import Decimal as D
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from generate_ag_w1c_e20f_oracle import oracle  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "crates/ogs-core/tests/data/ag_w1c_e20k_oracle.json"


def bits(x):
    return struct.pack(">d", x).hex()


def case(cid, group, points, queries, extrapolate=True, must_accept=False):
    return {"id": cid, "group": group, "points": points, "queries": queries, "extrapolate": extrapolate, "must_accept": must_accept}


def plane(x, y):
    return x + 0.5 * y


def borehole(dy, shift=0.0, mul=1.0):
    pts = [(0.0, 0.0), (0.1, dy), (0.2, -dy), (50.0, 0.0), (100.0, 0.0)]
    return [(x, y, plane(x, y) * mul + shift) for x, y in pts]


def far_pure_c(dy):
    fv = lambda x, y: 512.0 + 0.2 * (x + 0.3) + 0.2 * (y + 0.3)
    pts = [(-0.3, -0.3), (1000.0, 1000.0 + dy), (1025.0, 1025.0), (1050.0, 1050.0 - dy), (1100.0, 1100.0)]
    return [(x, y, 512.0 if i == 0 else fv(x, y)) for i, (x, y) in enumerate(pts)]


def cases():
    out = []
    # --- 1. centrado de valores (E20k §1): sondeos casi colineales, v = x + y/2 ---
    qs_bh = [(50.0, -80.0), (50.0, -110.0), (50.0, 50.0), (50.0, 10.0), (120.0, 30.0), (-20.0, -60.0), (50.0, 0.5), (25.0, 0.0)]
    for dy in (1e-3, 1e-5, 1e-7, 1e-9, 1e-11, 1e-13, 1e-14, 1e-15):
        out.append(case(f"K1_borehole_dy_{dy:.0e}", "k1", borehole(dy), qs_bh))
    for dy in (1e-7, 1e-12, 1e-14, 1e-15):
        out.append(case(f"K1_borehole_dy_{dy:.0e}_plus1000", "k1", borehole(dy, 1000.0), qs_bh))
        out.append(case(f"K1_borehole_dy_{dy:.0e}_minus35", "k1", borehole(dy, -35.0), qs_bh))
        out.append(case(f"K1_borehole_dy_{dy:.0e}_x1e-3", "k1", borehole(dy, 0.0, 1e-3), qs_bh))
    # Presiones 10..60 kPa de cinco sondeos casi alineados (el caso del documento de límites).
    for dy in (1e-3, 1e-6, 1e-9, 1e-12, 1e-15):
        pts = [(0.0, 0.0, 10.0), (25.0, dy, 20.0), (50.0, 0.0, 35.0), (75.0, -dy, 45.0), (100.0, 0.0, 60.0)]
        out.append(case(f"K1_pressure_boreholes_dy_{dy:.0e}", "k1", pts, [(50.0, 10.0), (50.0, 50.0), (25.0, 0.0), (12.5, 0.0), (50.0, -20.0), (110.0, 5.0)]))
    # Presión que cambia de signo y se recorta a cero: valores de un plano que cruza el cero.
    for dy in (1e-8, 1e-12, 1e-14):
        pts = [(0.0, 0.0, -20.0), (0.1, dy, -19.9), (0.2, -dy, -19.8), (50.0, 0.0, 30.0), (100.0, 0.0, 80.0)]
        out.append(case(f"K1_sign_change_dy_{dy:.0e}", "k1", pts, [(50.0, -80.0), (50.0, 80.0), (10.0, 20.0), (0.0, -50.0)]))
    # Datos ordinarios con un nodo cercano a cero y otro lejano (presiones 0..100 kPa).
    for dy in (1e-4, 1e-8):
        pts = [(0.0, 0.0, 0.1), (0.1, dy, 0.17), (0.2, -dy, 0.23), (50.0, 0.0, 50.1), (100.0, 0.0, 99.9)]
        out.append(case(f"K1_near_zero_node_dy_{dy:.0e}", "k1", pts, [(50.0, -60.0), (50.0, 60.0), (30.0, 5.0)]))
    # Coordenadas UTM (la rejilla de los sondeos desplazada) y escala de coordenadas.
    e0, n0 = 500000.0, 7500000.0
    for dy in (1e-7, 1e-5):
        pts = [(e0 + x, n0 + y, v) for x, y, v in borehole(dy)]
        out.append(case(f"K1_utm_borehole_dy_{dy:.0e}", "k1", pts, [(e0 + 50.0, n0 - 80.0), (e0 + 50.0, n0 + 50.0), (e0 + 120.0, n0 + 30.0)]))
    # --- 2. bloque polinómico (E20k §2): un nodo lejano, valores exactos por Sterbenz ---
    qs_far = [(-200000.0, 200000.0), (-5000.0, 5000.0), (-500.0, 500.0), (-50.0, 40.0), (1060.0, 1060.5), (1025.0, 1025.3), (1075.0, 1075.0), (500.0, 600.0), (-30000.0, -20000.0)]
    for dy in (1e-4, 1e-5, 1e-6, 7e-7, 1e-7):
        out.append(case(f"K2_far_dy_{dy:.0e}", "k2", far_pure_c(dy), qs_far))
    # Los mismos puntos con otro origen y otra escala de coordenadas (la asimetría depende de `xy_lo`).
    for k, (sx, sy) in enumerate([(3.0, -7.0), (0.5, 0.25), (1e-3, 1e-3), (16.0, 16.0)]):
        pts = [(x * 2.0 + sx, y * 2.0 + sy, v) for x, y, v in far_pure_c(7e-7)]
        qs = [(x * 2.0 + sx, y * 2.0 + sy) for x, y in qs_far[:6]]
        out.append(case(f"K2_far_dy_7e-07_moved_{k}", "k2", pts, qs))
    # Un nodo lejano y un racimo (la diferencia con el origen no es representable en una sola `f64`).
    for far in (1.0e3, 1.0e4, 1.0e5):
        pts = [(0.0, 0.0, 5.0), (far, far + 1e-3, 7.0 + 1e-4 * far), (far + 3.0, far, 8.0), (far + 5.0, far - 1e-3, 9.0), (far + 9.0, far + 7.0, 11.0), (far + 2.0, far + 4.0, 6.0)]
        out.append(case(f"K2_far_node_{far:.0e}", "k2", pts, [(far - 30.0, far + 20.0), (far + 4.0, far + 3.0), (2 * far, 2 * far), (-far, far), (far + 4.5, far + 0.2)]))
    # --- 3. datos ordinarios: desplazamientos, escalas, permutaciones, UTM, constantes ---
    rnd = random.Random(2026)
    base = []
    while len(base) < 18:
        x, y = round(rnd.uniform(0, 100), 2), round(rnd.uniform(0, 40), 2)
        if all(abs(x - a) + abs(y - b) > 3 for a, b, _ in base):
            base.append((x, y, round(100.0 - 0.5 * y + 6.0 * __import__("math").sin(x / 17.0) + rnd.uniform(-1.5, 1.5), 3)))
    qs_ord = [(50.0, 20.0), (3.5, 38.0), (97.0, 1.5), (120.0, 50.0), (-25.0, -10.0), (50.0, 60.0), (10.0, -30.0)]
    out.append(case("ORD_base", "ord", base, qs_ord, must_accept=True))
    out.append(case("ORD_base_no_extrapolation_interior", "ord", base, [(50.0, 20.0), (3.5, 38.0), (97.0, 1.5)], extrapolate=False, must_accept=True))
    perm = list(base)
    rnd.shuffle(perm)
    out.append(case("ORD_base_permuted", "ord", perm, qs_ord, must_accept=True))
    out.append(case("ORD_base_reversed", "ord", base[::-1], qs_ord, must_accept=True))
    for name, f in [("plus1000", lambda v: v + 1000.0), ("minus500", lambda v: v - 500.0), ("x1e3", lambda v: v * 1e3), ("x1e-3", lambda v: v * 1e-3), ("minus_pressure", lambda v: v - 100.0)]:
        out.append(case(f"ORD_values_{name}", "ord", [(x, y, f(v)) for x, y, v in base], qs_ord, must_accept=True))
    out.append(case("ORD_utm", "ord", [(e0 + x, n0 + y, v) for x, y, v in base], [(e0 + x, n0 + y) for x, y in qs_ord], must_accept=True))
    out.append(case("ORD_utm_permuted", "ord", [(e0 + x, n0 + y, v) for x, y, v in perm], [(e0 + x, n0 + y) for x, y in qs_ord], must_accept=True))
    out.append(case("ORD_coordinates_km", "ord", [(x * 1e-3, y * 1e-3, v) for x, y, v in base], [(x * 1e-3, y * 1e-3) for x, y in qs_ord], must_accept=True))
    out.append(case("ORD_coordinates_mm", "ord", [(x * 1e3, y * 1e3, v) for x, y, v in base], [(x * 1e3, y * 1e3) for x, y in qs_ord], must_accept=True))
    # Presiones que se recortan a cero: el talud con el nivel freático bajo.
    out.append(case("ORD_clipped_pressures", "ord", [(x, y, v - 98.0) for x, y, v in base], qs_ord, must_accept=True))
    out.append(case("CONST_100", "const", [(x, y, 100.0) for x, y, _ in base], qs_ord, must_accept=True))
    out.append(case("CONST_0_1", "const", [(x, y, 0.1) for x, y, _ in base], qs_ord, must_accept=True))
    # Casi constantes: un plano de pendiente mínima sobre un nivel alto.
    out.append(case("NEAR_CONST_1000_slope_1e-4", "const", [(x, y, 1000.0 + 1e-4 * (x + y)) for x, y, _ in base], qs_ord))
    out.append(case("NEAR_CONST_100_slope_1e-3", "const", [(x, y, 100.0 + 1e-3 * (x - y)) for x, y, _ in base], qs_ord, must_accept=True))
    # Plano exacto (v = a + b x + c y): la spline es el plano.
    out.append(case("PLANE_exact", "ord", [(x, y, 30.0 + 0.25 * x - 0.5 * y) for x, y, _ in base], qs_ord, must_accept=True))
    # Rejilla regular 5 × 4.
    reg = [(10.0 * i, 10.0 * j, 80.0 - 2.0 * j + 3.0 * ((i - 2) ** 2) * 0.1) for i in range(5) for j in range(4)]
    out.append(case("ORD_regular_5x4", "ord", reg, [(15.0, 15.0), (25.0, 5.0), (60.0, 35.0), (-10.0, 15.0), (20.0, 45.0)], must_accept=True))
    # --- 4. valores enormes (E20k §3): finitos, con rango finito; antes `vmin + vmax` desbordaba ---
    for name, lo, hi in [("pos", 1.0e308, 1.2e308), ("neg", -1.2e308, -1.0e308), ("mid", 9.0e307, 9.5e307), ("small_range", 1.7e308, 1.7000001e308)]:
        pts = [(0.0, 0.0, lo), (10.0, 0.0, lo + 0.25 * (hi - lo)), (0.0, 10.0, lo + 0.5 * (hi - lo)), (10.0, 10.0, hi), (4.0, 7.0, lo + 0.75 * (hi - lo))]
        out.append(case(f"HUGE_values_{name}", "huge", pts, [(2.5, 7.5), (5.0, 5.0), (8.0, 1.0)]))
    return out


def build():
    result = []
    for c in cases():
        pts = c["points"]
        rng = max(p[2] for p in pts) - min(p[2] for p in pts)
        exp = oracle([tuple(p) for p in pts], c["queries"])
        entry = {
            "id": c["id"],
            "group": c["group"],
            "extrapolate": c["extrapolate"],
            "must_accept": c["must_accept"],
            "points": [[bits(v) for v in p] for p in pts],
            "range": bits(rng),
            "queries": [{"q": [bits(q[0]), bits(q[1])], "expected": format(e, ".40e")} for q, e in zip(c["queries"], exp)],
        }
        result.append(entry)
    return result


if __name__ == "__main__":
    text = json.dumps(build(), indent=1) + "\n"
    if "--check" in sys.argv:
        assert OUT.read_text() == text, "el archivo versionado no coincide con el oráculo"
        print("ok:", OUT)
    else:
        OUT.write_text(text)
        print("escrito:", OUT, len(text), "bytes")
