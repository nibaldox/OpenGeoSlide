"""AG-W1c, E20f: oráculo independiente del TPS para los contramodelos del cierre.

Resuelve el sistema de la *thin plate spline* (núcleo `r²·ln r`, polinomio de grado 1, suavizado 0) en aritmética
decimal con los **mismos bits `f64`** de la entrada (`Decimal.from_float`, nunca `Decimal(repr(...))`), a 100 y a 150
dígitos, y comprueba que las dos precisiones coinciden. Imprime las constantes de `crates/ogs-core/tests/ag_w1c_e20f.rs`.

Uso: `python3 verification/tools/generate_ag_w1c_e20f_oracle.py` (sin dependencias fuera de la biblioteca estándar).
"""
from decimal import Decimal as D, localcontext


def solve_tps(points, queries, prec):
    with localcontext() as ctx:
        ctx.prec = prec
        p = [(D.from_float(x), D.from_float(y), D.from_float(v)) for x, y, v in points]
        n = len(p)
        m = n + 3

        def phi(a, b):
            d2 = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2
            return D(0) if d2 == 0 else d2 * d2.ln() / 2

        a = [[D(0)] * (m + 1) for _ in range(m)]
        for i in range(n):
            for j in range(n):
                a[i][j] = phi(p[i], p[j])
            for j, val in enumerate((D(1), p[i][0], p[i][1])):
                a[i][n + j] = val
                a[n + j][i] = val
            a[i][m] = p[i][2]
        for k in range(m):
            piv = max(range(k, m), key=lambda i: abs(a[i][k]))
            a[k], a[piv] = a[piv], a[k]
            for i in range(k + 1, m):
                t = a[i][k] / a[k][k]
                for j in range(k, m + 1):
                    a[i][j] -= t * a[k][j]
        w = [D(0)] * m
        for i in range(m - 1, -1, -1):
            w[i] = (a[i][m] - sum(a[i][j] * w[j] for j in range(i + 1, m))) / a[i][i]
        constraints = [sum(w[i] * z for i, z in enumerate(c)) for c in ([D(1)] * n, [u[0] for u in p], [u[1] for u in p])]
        out = []
        for qx, qy in queries:
            q = (D.from_float(qx), D.from_float(qy))
            out.append(sum(w[i] * phi(p[i], q) for i in range(n)) + w[n] + w[n + 1] * q[0] + w[n + 2] * q[1])
        return out, constraints, max(D(1), max(abs(x) for x in w))


def oracle(points, queries):
    v100, c100, scale = solve_tps(points, queries, 100)
    v150, _, _ = solve_tps(points, queries, 150)
    for a, b in zip(v100, v150):
        assert abs(a - b) < D(10) ** -60 * max(abs(a), 1), f"100 and 150 digits disagree: {a} vs {b}"
    assert all(abs(c) < D(10) ** -60 * scale for c in c100), f"P^T w != 0: {c100}"
    return v100


def show(name, points, queries):
    print(f"// {name}")
    for q, v in zip(queries, oracle(points, queries)):
        print(f"//   ({q[0]!r}, {q[1]!r}) -> {v:.17g}   [{v}]")
    print()


if __name__ == "__main__":
    d = 1e-15
    borehole = [(0.0, 0.0, 10.0), (25.0, d, 20.0), (50.0, 0.0, 35.0), (75.0, -d, 45.0), (100.0, 0.0, 60.0)]
    show("borehole dy=1e-15 (the coordinator's countermodel)", borehole, [(50.0, 10.0), (50.0, 50.0), (25.0, 0.0), (12.5, 0.0)])
    for dy in (1e-8, 1e-12, 1e-14):
        pts = [(0.0, 0.0, 10.0), (25.0, dy, 20.0), (50.0, 0.0, 35.0), (75.0, -dy, 45.0), (100.0, 0.0, 60.0)]
        show(f"borehole dy={dy:.0e}", pts, [(50.0, 10.0), (12.5, 0.0)])

    def pair(d, dv=0.1):
        return [(0.0, 0.0, 10.0), (10.0, 0.0, 20.0), (0.0, 10.0, 30.0), (10.0, 10.0, 40.0), (5.0, 5.0, 25.0), (5.0 + d, 5.0, 25.0 + dv)]

    q = [(2.5, 2.5), (100.0, 100.0), (5.0, 5.0)]
    show("close pair d=3e-6", pair(3e-6), q)
    show("close pair d=3e-6, values +1e6", [(x, y, v + 1e6) for x, y, v in pair(3e-6)], q)
    show("close pair d=3e-6, values x1e-4", [(x, y, v * 1e-4) for x, y, v in pair(3e-6)], q)
    small = [(0.0, 0.0, 1e-6), (10.0, 0.0, 2e-6), (0.0, 10.0, 3e-6), (10.0, 10.0, 4e-6), (5.0, 5.0, 2.5e-6), (5.0 + 1e-7, 5.0, 2.51e-6)]
    show("close pair d=1e-7, values ~1e-6", small, q)
    show("close pair d=1e-3", pair(1e-3), q)
    show("close pair d=1e-3, values x1e-7", [(x, y, v * 1e-7) for x, y, v in pair(1e-3)], q)
    show("close pair d=1e-4", pair(1e-4), q)

    def cluster(r):
        return [(0.0, 0.0, 10.0), (10.0, 0.0, 20.0), (0.0, 10.0, 30.0), (10.0, 10.0, 40.0), (5.0, 5.0, 25.0), (5.0 + r, 5.0, 25.05), (5.0, 5.0 + r, 24.95), (5.0 + r, 5.0 + r, 25.1)]

    show("cluster of four r=1e-2 (the reviewer's probe 3b)", cluster(1e-2), [(2.5, 2.5), (20.0, 20.0)])
    show("cluster of four r=1e-3", cluster(1e-3), [(2.5, 2.5), (20.0, 20.0)])

    def line_with_offline(h):
        return [(0.0, 0.0, 10.0), (25.0, 0.0, 20.0), (50.0, 0.0, 35.0), (75.0, 0.0, 45.0), (100.0, 0.0, 60.0), (50.0, h, 36.0)]

    # The exact spline of five boreholes on a line and one 1 cm off it is huge off the line: the bound certifies
    # the numerics, not the physical sense of the data.
    show("line + one borehole 1e-2 off it", line_with_offline(1e-2), [(50.0, 10.0), (25.0, 5.0)])
    show("line + one borehole 1e-6 off it", line_with_offline(1e-6), [(50.0, 10.0)])

    # E20h: the coordinator's countermodels of the third review (closure_r4, closure_subnormal) and their variants.
    plane = lambda lo, hi: [(0.0, 0.0, lo), (10.0, 0.0, lo), (0.0, 10.0, hi), (10.0, 10.0, hi)]
    show("E20h §1: plane 1000 +/- 0.0005 m (refused at the node by the old offset bound)", plane(1000.0, 1000.001), [(5.0, 5.0), (3.0, 7.0), (15.0, 5.0)])
    show("E20h §1: plane 3500 +/- 0.0025 m", plane(3500.0, 3500.005), [(5.0, 5.0)])
    show("E20h §1: plane 1e6..1e6+1", plane(1e6, 1e6 + 1.0), [(5.0, 5.0)])
    show("E20h §1: plane -1000..-999.999", plane(-1000.0, -999.999), [(5.0, 5.0)])
    show("E20h §1: plane in mm, 3.5e6 +/- 5", plane(3.5e6, 3500005.0), [(5.0, 5.0)])
    interior = [(-1e-5, 0.0, 0.0), (-1e-5, 8e-5, 1.0), (0.0, 0.99, 0.0), (0.0, -0.99, 0.0), (0.72, 0.72, 0.0), (0.72, -0.72, 0.0), (0.98, 0.0, 0.0)]
    exterior = [(0.0, -1e-4, 0.0), (0.0, 0.0, 1.0), (0.0, 1e-4, 0.0), (0.99999, 0.001, 0.0), (0.99999, -0.001, 0.0)]
    q_in = [(0.7282615431826874, -0.685288668657455), (0.3, 0.0)]
    q_out = [(0.3530194012193304, 0.9356160015533859), (0.6, 0.8), (0.5, 0.5)]
    # Before E20h: -8.673489830167522 (1.45e-9 of error) and -4.516246603536229 (8.86e-9), accepted.
    show("E20h §2: interior, kernels at r = 1 (closure_r4)", interior, q_in)
    show("E20h §2: exterior with extrapolation, kernels at r = 1 (closure_r4)", exterior, q_out)
    for name, f in [("x1e6", lambda v: v * 1e6), ("+1e6", lambda v: v + 1e6), ("x1e-7", lambda v: v * 1e-7), ("x1e-300", lambda v: v * 1e-300)]:
        show(f"E20h §1: interior {name}", [(x, y, f(v)) for x, y, v in interior], q_in)
        show(f"E20h §1: exterior {name}", [(x, y, f(v)) for x, y, v in exterior], q_out)
    # The subnormal grid of the coordinator: the tolerance 1e-9*range underflows to 0 in f64.
    s = 1e-320
    show("E20h §3: values 1e-320 (closure_subnormal; refused: not representable to 1e-9 of the range)", [(0.0, 0.0, s), (10.0, 0.0, 2 * s), (0.0, 10.0, 3 * s), (10.0, 10.0, 5 * s)], [(2.5, 7.5)])
    show("E20h §3: the same grid x1e300", [(0.0, 0.0, s * 1e300), (10.0, 0.0, 2 * s * 1e300), (0.0, 10.0, 3 * s * 1e300), (10.0, 10.0, 5 * s * 1e300)], [(2.5, 7.5)])
    show("E20h §3: boreholes dy=1e-21 (refused off the line)", [(0.0, 0.0, 10.0), (35.0, 1e-21, 25.0), (50.0, 0.0, 35.0), (65.0, -1e-21, 40.0), (100.0, 0.0, 60.0)], [(50.0, 200.0), (50.0, 10.0)])
    show("E20h §3: a pair at distance exactly 1 in the normalized domain (the f64 kernel is 0, the low part is not)", [(0.0, 0.0, 1.0), (-0.25, 0.0, 2.0), (0.25, 5e-9, 4.0), (0.0, 0.25, 8.0)], [(0.1, 0.1), (0.25, 0.0), (-0.25, 2.5e-9)])
    for d in [3e-5, 1e-5]:
        show(f"close pair d={d:.0e}", pair(d), [(2.5, 2.5), (100.0, 100.0)])
    for r in [1e-4, 3e-5]:
        show(f"cluster of four r={r:.0e}", cluster(r), [(2.5, 2.5), (20.0, 20.0)])
