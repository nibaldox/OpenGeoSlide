"""AG-W1c, E20k: baterías de barrido de la TPS contra el oráculo Decimal.

Genera grillas pseudoaleatorias deterministas (datos ordinarios en marcos local, UTM y en mm; presiones y cargas
totales; permutaciones; constantes y casi constantes; sondeos casi colineales en direcciones arbitrarias, pares y
racimos cercanos, nodos lejanos), las ejecuta con el ejecutable de pruebas de `ag_w1c_e20k.rs`
(`e20k_battery_runner`, con los mismos bits `f64`) y compara cada consulta con la spline exacta de esos bits a 100 y
150 dígitos (`generate_ag_w1c_e20f_oracle.oracle`). Una consulta aceptada debe estar a `1e-9·rango` más un ulp del
valor (la cuantización de `f64`); un rechazo explícito (`InvalidModel` que nombra la grilla) es una respuesta válida y
se cuenta. `pressure` debe ser el valor recortado a cero del oráculo. Sale con código 1 si hay un valor aceptado
fuera de tolerancia o un rechazo sin explicación.

Uso (con el Python de oráculos, desde la raíz del repositorio y con `CARGO_TARGET_DIR` configurado):

    python3 verification/tools/check_ag_w1c_e20k_battery.py --seed 1 --count 150 [--keep DIR]
"""
import argparse
import json
import math
import os
import random
import struct
import subprocess
import sys
import tempfile
from decimal import Decimal as D
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from generate_ag_w1c_e20f_oracle import oracle  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]


def bits(x):
    return struct.pack(">d", x).hex()


def unbits(h):
    return struct.unpack(">d", bytes.fromhex(h))[0]


def ulp(x):
    a = abs(x)
    return math.nextafter(a, math.inf) - a


def frame(rnd):
    """A frame of coordinates: (name, x offset, y offset, scale)."""
    return rnd.choice([("local", 0.0, 0.0, 1.0), ("utm", 500000.0, 7500000.0, 1.0), ("mm", 0.0, 0.0, 1e3), ("km", 0.0, 0.0, 1e-3), ("neg", -250.0, -1200.0, 1.0)])


def level(rnd):
    """A level of the values: (name, offset, multiplier)."""
    return rnd.choice([("p0", 0.0, 1.0), ("head1000", 1000.0, 1.0), ("neg", -37.0, 1.0), ("x1e3", 0.0, 1e3), ("x1e-3", 0.0, 1e-3), ("p50", 50.0, 1.0)])


def queries_for(rnd, pts, count=6):
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    w, h = max(x1 - x0, 1e-3), max(y1 - y0, 1e-3)
    out = []
    for k in range(count):
        f = 0.0 if k < count // 2 else rnd.choice([0.2, 1.0, 3.0])
        out.append((x0 - f * w + rnd.random() * w * (1 + 2 * f), y0 - f * h + rnd.random() * h * (1 + 2 * f)))
    return out


def ordinary(rnd, n):
    pts = []
    while len(pts) < n:
        x, y = round(rnd.uniform(0, 100), 2), round(rnd.uniform(0, 40), 2)
        if all(abs(x - a) + abs(y - b) > 2 for a, b, _ in pts):
            pts.append((x, y, 100.0 - 0.5 * y + 6.0 * math.sin(x / 17.0) + rnd.uniform(-2, 2)))
    return pts


def collinear(rnd):
    n = rnd.randint(3, 8)
    ang = rnd.uniform(0, math.pi)
    c, s = math.cos(ang), math.sin(ang)
    dy = 10 ** rnd.uniform(-14, -3)
    ts = sorted(rnd.sample(range(0, 100), n))
    pts = []
    for t in ts:
        d = rnd.choice([-1, 0, 1]) * dy
        pts.append((t * c - d * s, t * s + d * c, 10.0 + 0.4 * t + rnd.uniform(-3, 3)))
    return pts, dy


def borehole(rnd):
    """Boreholes on the line `y = 0` with offsets `0, ±dy` (the coordinator's and the reviewer's family)."""
    n = rnd.randint(4, 8)
    dy = 10 ** rnd.uniform(-15, -3)
    xs = sorted(rnd.sample(range(0, 100), n))
    a, b = rnd.uniform(-1, 1), rnd.uniform(-1, 1)
    pts = []
    for x in xs:
        y = rnd.choice([-1, 0, 0, 1]) * dy
        pts.append((float(x), y, 40.0 + a * x + b * y + rnd.choice([0.0, 0.0, rnd.uniform(-2, 2)])))
    return pts


def pair(rnd):
    pts = ordinary(rnd, rnd.randint(4, 10))
    k = rnd.randrange(len(pts))
    d = 10 ** rnd.uniform(-7, -2)
    x, y, v = pts[k]
    pts.append((x + d, y + rnd.choice([0.0, d * 0.5]), v + rnd.uniform(-0.2, 0.2)))
    return pts


def cluster(rnd):
    pts = ordinary(rnd, rnd.randint(4, 8))
    r = 10 ** rnd.uniform(-5, -2)
    x, y, v = pts[0]
    for dx, dy in [(r, 0.0), (0.0, r), (r, r)]:
        pts.append((x + dx, y + dy, v + rnd.uniform(-0.2, 0.2)))
    return pts


def far_node(rnd):
    far = 10 ** rnd.uniform(3, 5)
    dy = 10 ** rnd.uniform(-7, -3)
    pts = [(-0.3, -0.3, 512.0), (far, far + dy, 512.0 + 0.2 * far), (far + 25, far + 25, 520.0), (far + 50, far + 50 - dy, 530.0), (far + 100, far + 100, 540.0 + rnd.random())]
    return pts


def make_cases(seed, count):
    rnd = random.Random(seed)
    makers = ["ordinary", "permuted", "collinear", "borehole", "borehole", "pair", "cluster", "far", "const", "near_const", "dense"]
    cases = []
    for k in range(count):
        kind = makers[k % len(makers)]
        fname, ox, oy, fs = frame(rnd)
        lname, vo, vm = level(rnd)
        if kind == "ordinary":
            pts = ordinary(rnd, rnd.randint(4, 30))
        elif kind == "permuted":
            pts = ordinary(rnd, rnd.randint(4, 20))
            rnd.shuffle(pts)
        elif kind == "collinear":
            pts, _ = collinear(rnd)
        elif kind == "borehole":
            pts = borehole(rnd)
        elif kind == "pair":
            pts = pair(rnd)
        elif kind == "cluster":
            pts = cluster(rnd)
        elif kind == "far":
            pts = far_node(rnd)
        elif kind == "const":
            pts = [(x, y, 100.0) for x, y, _ in ordinary(rnd, rnd.randint(4, 15))]
        elif kind == "near_const":
            e = 10 ** rnd.uniform(-8, -3)
            pts = [(x, y, 100.0 + e * (x + 2 * y) / 100.0) for x, y, _ in ordinary(rnd, rnd.randint(4, 15))]
        else:
            pts = ordinary(rnd, rnd.randint(30, 45))
        qs = queries_for(rnd, pts)
        # The frame and the level (the arithmetic is the one of the input: the oracle sees the same bits).
        P = [(x * fs + ox, y * fs + oy, v * vm + vo) for x, y, v in pts]
        Q = [(x * fs + ox, y * fs + oy) for x, y in qs]
        cases.append({"id": f"{kind}_{k:04d}_{fname}_{lname}", "extrapolate": True, "points": P, "queries": Q})
    return cases


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--count", type=int, default=100)
    ap.add_argument("--keep", help="directory in which to keep cases.json and results.json")
    ap.add_argument("--results", help="skip the run and check this results.json (for the cases of --seed/--count)")
    args = ap.parse_args()
    cases = make_cases(args.seed, args.count)
    work = Path(args.keep) if args.keep else Path(tempfile.mkdtemp())
    work.mkdir(parents=True, exist_ok=True)
    wire = [{"id": c["id"], "extrapolate": c["extrapolate"], "points": [[bits(v) for v in p] for p in c["points"]], "queries": [[bits(v) for v in q] for q in c["queries"]]} for c in cases]
    (work / "cases.json").write_text(json.dumps(wire))
    results_path = Path(args.results) if args.results else work / "results.json"
    if not args.results:
        env = dict(os.environ, OGS_E20K_CASES=str(work / "cases.json"), OGS_E20K_RESULTS=str(results_path))
        subprocess.run(["cargo", "test", "--release", "--offline", "-p", "ogs-core", "--test", "ag_w1c_e20k", "e20k_battery_runner", "--", "--ignored"], cwd=ROOT, env=env, check=True, capture_output=True)
    results = {r["id"]: r for r in json.loads(results_path.read_text())}
    accepted = refused_build = refused_query = singular = 0
    worst = 0.0
    bad = []
    by_kind = {}
    for c in cases:
        r = results[c["id"]]
        kind = c["id"].split("_")[0]
        stat = by_kind.setdefault(kind, [0, 0, 0, 0.0])
        pts = c["points"]
        rng = max(p[2] for p in pts) - min(p[2] for p in pts)
        if r["build"] != "ok":
            if "la grilla 'e20k'" not in r["build"]:
                bad.append(f"{c['id']}: unexplained build refusal: {r['build']}")
            if "singular" in r["build"]:
                # Rows of points that the f64 matrix cannot tell from collinear: the system is numerically singular.
                singular += 1
            refused_build += len(c["queries"])
            stat[1] += len(c["queries"])
            continue
        exp = oracle(pts, c["queries"])
        for q, e, row in zip(c["queries"], exp, r["rows"]):
            ef = float(e)
            if "error" in row:
                if "InvalidModel" not in row["error"] or "la grilla 'e20k'" not in row["error"]:
                    bad.append(f"{c['id']} {q}: unexplained refusal: {row['error']}")
                refused_query += 1
                stat[2] += 1
                continue
            tol = 1e-9 * rng + ulp(ef)
            err = abs(unbits(row["value"]) - ef)
            perr = abs(unbits(row["pressure"]) - max(0.0, ef))
            ratio = err / rng if rng > 0 else err
            worst = max(worst, ratio)
            stat[3] = max(stat[3], ratio)
            if err > tol or perr > tol:
                bad.append(f"{c['id']} {q}: value {unbits(row['value'])!r} pressure {unbits(row['pressure'])!r} vs oracle {ef!r}: error/range {ratio:.3e}")
            accepted += 1
            stat[0] += 1
    print(f"seed {args.seed}: {len(cases)} grids; queries: {accepted} accepted, {refused_query} refused at the query, {refused_build} refused at the build ({singular} grids as numerically singular); worst accepted error/range {worst:.3e}")
    for kind, (a, rb, rq, w) in sorted(by_kind.items()):
        print(f"  {kind:12s} accepted {a:4d}  refused(build) {rb:4d}  refused(query) {rq:4d}  worst error/range {w:.2e}")
    for b in bad:
        print("VIOLATION:", b)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
