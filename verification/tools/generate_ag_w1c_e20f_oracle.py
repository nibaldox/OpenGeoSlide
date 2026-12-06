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
        return out, constraints


def oracle(points, queries):
    v100, c100 = solve_tps(points, queries, 100)
    v150, _ = solve_tps(points, queries, 150)
    for a, b in zip(v100, v150):
        assert abs(a - b) < D(10) ** -60 * max(abs(a), 1), f"100 and 150 digits disagree: {a} vs {b}"
    assert all(abs(c) < D(10) ** -60 for c in c100), f"P^T w != 0: {c100}"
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
