#!/usr/bin/env python3
"""E20j §2 · La envolvente R del desembalse (G-5 a G-12) en aritmética de alta precisión (`decimal`, 80 dígitos).

El denominador `1 − sin φ_r` de G-5/G-6 se anula en `f64` para `φ_r ≥ 89,9999994°` (el ángulo está admitido: `φ_r < 90°`).
Este script evalúa las mismas entradas con `decimal` (seno y coseno por serie de Taylor, π por la fórmula de Machin), sin
dependencias, para:

1. imprimir la tabla `(c_r, φ_r, φ′, d, tan ψ)` que el test `ag2_e20i.rs` (`ENVELOPE_HP`) compara con el motor:

       python3 docs/tools/e20j_envelope_hp.py --table

2. verificar, para un informe `ogs analyze` de un modelo con `drawdown` (DWW), la `τff` de **cada dovela** con los
   `σ′c`, `τc` que el propio informe trae (las tensiones de la etapa 1 de esa dovela), `c′`, `φ′`, `c_r` y `φ_r` del
   modelo, con las mismas reglas que el motor (G-5 a G-12, `σ′c < 0` tomado como 0, `Kc` acotado a `[1, Kf]`, recurso
   `mín(τ₁, τ_Kf)`):

       ogs analyze modelo.ogs.json > informe.json
       python3 docs/tools/e20j_envelope_hp.py --model modelo.ogs.json --report informe.json [--method bishop]

   Imprime por dovela el `τff` del motor, el de alta precisión y su diferencia relativa, y falla (código 1) si alguna
   pasa de `--tol` (1e-9 por omisión). Solo compara la dovela con las tensiones de la etapa 1 que el informe trae: no
   resuelve el equilibrio en alta precisión (el FS de un modelo vecino, `φ_r = 89,999°`, no es un oráculo de este).
"""

from __future__ import annotations

import argparse
import json
import sys
from decimal import Decimal, getcontext

getcontext().prec = 80
D = Decimal


def _arctan_inv(n: int) -> Decimal:
    """`arctan(1/n)` por la serie de Gregory."""
    x = D(1) / D(n)
    term, total, k, sign = x, D(0), 1, 1
    eps = D(10) ** -(getcontext().prec + 5)
    while abs(term) > eps:
        total += sign * term / k
        term *= x * x
        k += 2
        sign = -sign
    return total


PI = 4 * (4 * _arctan_inv(5) - _arctan_inv(239))


def sin_cos(x: Decimal) -> tuple[Decimal, Decimal]:
    """`(sin x, cos x)` por Taylor, con `x` reducido a `[−π, π]`."""
    two_pi = 2 * PI
    x = x % two_pi
    if x > PI:
        x -= two_pi
    eps = D(10) ** -(getcontext().prec + 5)
    s, c = D(0), D(0)
    term, k = x, 1
    while abs(term) > eps:
        s += term
        term = -term * x * x / ((k + 1) * (k + 2))
        k += 2
    term, k = D(1), 0
    while abs(term) > eps:
        c += term
        term = -term * x * x / ((k + 1) * (k + 2))
        k += 2
    return s, c


def rad(deg: float | Decimal) -> Decimal:
    return D(deg) * PI / D(180)


def envelope(c_r: float, phi_r: float, phi: float) -> tuple[Decimal, Decimal]:
    """G-5 y G-6: `d = c_r·cos φ_r·cos φ′/(1 − sin φ_r)` y `tan ψ = sin φ_r·cos φ′/(1 − sin φ_r)`."""
    sin_r, cos_r = sin_cos(rad(phi_r))
    _, cos_p = sin_cos(rad(phi))
    den = D(1) - sin_r
    return D(c_r) * cos_r * cos_p / den, sin_r * cos_p / den


def tau_ff(sigma_c: float, tau_c: float, c: float, phi: float, c_r: float, phi_r: float) -> tuple[Decimal, bool]:
    """`τff` de la dovela y si tomó el recurso `mín(τ₁, τ_Kf)` (G-5 a G-12, E20b §3)."""
    d, tan_psi = envelope(c_r, phi_r, phi)
    s = D(max(sigma_c, 0.0))
    sin_p, cos_p = sin_cos(rad(phi))
    tan_p = sin_p / cos_p
    tau_1 = d + s * tan_psi  # G-9
    tau_kf = D(c) + s * tan_p  # G-10
    sig = D(sigma_c)
    kf = None
    if c == 0:  # G-7
        kf = (1 + sin_p) / (1 - sin_p)
    else:
        cc = D(c) * cos_p
        if sig > cc:  # G-8
            kf = (sig + cc) * (1 + sin_p) / ((sig - cc) * (1 - sin_p))
    s3 = sig + D(tau_c) * (sin_p - 1) / cos_p
    kc = None
    if s3 > 0:  # G-11
        kc = (sig + D(tau_c) * (sin_p + 1) / cos_p) / s3
    if kc is not None and kf is not None and kf - 1 > 0:
        kc = min(max(kc, D(1)), kf)
        return ((kf - kc) * tau_1 + (kc - 1) * tau_kf) / (kf - 1), False  # G-12
    return min(tau_1, tau_kf), True


def table() -> None:
    cases = [
        (1200.0, 16.0, 30.0),
        (1200.0, 89.999, 30.0),
        (1200.0, 89.9999995, 30.0),
        (100.0, 89.9999995, 30.0),
        (0.0, 89.9999995, 30.0),
    ]
    print("(c_r, φ_r, φ′, d, tan ψ)  — `float()` es el `f64` más cercano al valor de 80 dígitos")
    for c_r, phi_r, phi in cases:
        d, t = envelope(c_r, phi_r, phi)
        print(f"    ({c_r!r}, {phi_r!r}, {phi!r}, {float(d)!r}, {float(t)!r}),")


def check(model_path: str, report_path: str, method: str, tol: float) -> int:
    model = json.load(open(model_path))
    report = json.load(open(report_path))
    result = next(r for r in report["results"] if r["method"] == method)
    mats = {i: m for i, m in enumerate(model["materials"])}
    worst, bad = 0.0, 0
    for i, s in enumerate(result["slices"]):
        dd = s.get("drawdown")
        if not dd:
            continue
        m = mats[s["material"]]
        env = m["drawdown"]
        want, fallback = tau_ff(dd["sigma_c"], dd["tau_c"], m["cohesion"], m["friction_angle"], env["c_r"], env["phi_r"])
        got = dd["tau_ff"]
        if got is None:
            print(f"dovela {i:3d}: τff del motor = null  (HP {float(want)!r})")
            bad += 1
            continue
        rel = float(abs(D(got) - want) / max(abs(want), D(1)))
        worst = max(worst, rel)
        flag = "recurso" if fallback else "G-12"
        print(f"dovela {i:3d}: σ′c = {dd['sigma_c']:+.6g}  τff motor = {got!r}  τff HP = {float(want)!r}  rel = {rel:.2e}  [{flag}]")
        bad += rel > tol
    print(f"máxima diferencia relativa = {worst:.3e}  (tol {tol:g});  dovelas fuera de tolerancia: {bad}")
    return 1 if bad else 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--table", action="store_true", help="imprime la tabla de referencia de ENVELOPE_HP")
    ap.add_argument("--model")
    ap.add_argument("--report")
    ap.add_argument("--method", default="bishop")
    ap.add_argument("--tol", type=float, default=1e-9)
    a = ap.parse_args()
    if a.table:
        table()
        return 0
    if a.model and a.report:
        return check(a.model, a.report, a.method, a.tol)
    ap.error("use --table, o --model y --report")
    return 2


if __name__ == "__main__":
    sys.exit(main())
