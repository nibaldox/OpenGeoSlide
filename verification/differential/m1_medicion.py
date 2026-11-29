#!/usr/bin/env python3
"""Medición de la batería M1 (E18l §4, E18m §1): rampa del conversor, cierre del oráculo y muestreo de Barton-Bandis.

- (a) Rampa (E18m §1): se miran las dovelas reales de cSlope (`criticalSlices`, después del cálculo), en la superficie
  fija y en la búsqueda. Una dovela está en la rampa si su α queda dentro del intervalo abierto a más de 1e-4° de sus
  bordes; a menos de 1e-4° de un borde, cuenta como dovela en el borde (se informa, no cambia la clasificación).
- (c) Cierre (E18l §4c): en los checks de superficie fija con una ley no lineal (`shear_normal`, `barton_bandis`), el
  cierre de cSlope por dovela, c + σ′n·tan φ contra τ de la ley del modelo, con σ′n = N′/ℓ de `criticalSlices`. El cierre
  relativo es |c + σ′n·tan φ − τ| / max(|τ|, τ̄), con τ̄ la media de |τ| en las dovelas no lineales del check (E18l §1b).
  Por encima de 1e-3 el check es «referencia no concluyente».
- (d) Muestreo (E18l §4d): error relativo del muestreo de Barton-Bandis (`barton_bandis_points`) frente a la fórmula de
  F8.2, en las σ′n de las dovelas del lazo de ogs (salida de `$OGS_BIN`). Debe ser ≤ 0,02 %.

Un check es «referencia no concluyente» si alguna dovela de cSlope está en la rampa, o si, en fija, el cierre pasa de 1e-3.

Uso (medición completa, sin escribir archivos versionados):
    env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with cslope==0.1.0 --with shapely \
      --with jsonschema python verification/differential/m1_medicion.py --ogs "$OGS_BIN"
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import math
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Callable

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / "harness"), str(HERE)]

from to_cslope import (BB_LOW, barton_bandis_points, barton_bandis_tau,  # noqa: E402
                       piecewise_linear, ramp_hits)

CLOSURE_MAX_REL = 1e-3        # E18l §4c: cierre relativo por encima del cual la referencia no es concluyente
BB_SAMPLING_MAX_REL = 2e-4    # E18l §4d: el muestreo de Barton-Bandis, ≤ 0,02 % en las σ′n del lazo de ogs


def nonlinear_law(model: dict, name: str | None) -> Callable[[float], float] | None:
    """τ(σ′n) of the model's material ``name`` when its law is not linear (F8.2, F8.3); None for the other laws.

    ``barton_bandis`` is the formula of F8.2 (the reference of the closure); ``shear_normal`` is the curve by pieces
    of F8.3, extended by its first and last piece as cSlope does.
    """
    for m in model.get("materials", []):
        if m.get("id") != name:
            continue
        if m.get("model") == "barton_bandis":
            phi_r, jrc, jcs = float(m["phi_r"]), float(m["jrc"]), float(m["jcs"])
            return lambda sigma: barton_bandis_tau(phi_r, jrc, jcs, sigma)
        if m.get("model") == "shear_normal":
            pts = [[float(a), float(b)] for a, b in m["strength_curve"]]
            return lambda sigma: piecewise_linear(pts, sigma)
    return None


def closure_rows(model: dict, slices: list[dict] | None) -> tuple[list[dict], int]:
    """Per nonlinear slice of cSlope: σ′n, τ of the model's law and c + σ′n·tan φ. Returns (rows, slices with σ′n ≤ 0).

    σ′n = normalForce / baseLength (cSlope's criticalSlices, N′/ℓ). Slices in tension have no τ in F8.2/F8.3 and are
    counted apart.
    """
    rows: list[dict] = []
    tension = 0
    for s in slices or []:
        name = (s.get("baseMaterial") or {}).get("name")
        law = nonlinear_law(model, name)
        if law is None:
            continue
        sigma = float(s["normalForce"]) / float(s["baseLength"])
        if sigma <= 0.0:
            tension += 1
            continue
        tau = law(sigma)
        lhs = float(s["cohesion"]) + sigma * math.tan(math.radians(float(s["frictionAngle"])))
        rows.append({"material": name, "sigma": sigma, "tau": tau, "closure_lhs": lhs, "diff": lhs - tau})
    return rows, tension


def closure_max(rows: list[dict]) -> dict | None:
    """Largest relative closure of the rows: |diff| / max(|τ|, τ̄), τ̄ the mean of |τ| (E18l §1b); absolute if τ̄ = 0."""
    if not rows:
        return None
    tau_bar = sum(abs(r["tau"]) for r in rows) / len(rows)
    best = None
    for r in rows:
        denom = max(abs(r["tau"]), tau_bar)
        rel = abs(r["diff"]) / denom if denom > 0.0 else abs(r["diff"])
        if best is None or rel > best["rel"]:
            best = {"rel": rel, "material": r["material"], "sigma": r["sigma"], "tau": r["tau"], "diff": r["diff"]}
    return best


def classify(conv, model: dict, check: dict, cs: dict) -> dict:
    """Ramp, edge and closure of one converted check, and its verdict reason (E18l §4a, §4c; E18m §1).

    ``cs`` is the result of ``run_cslope`` (with its ``slices``). ``reason`` is None unless the reference is
    inconclusive: a cSlope critical slice in the ramp (any kind of check), or, on a fixed surface, a closure above 1e-3.
    """
    slices = cs.get("slices")
    inside, edge = ramp_hits(conv, slices)
    closure = None
    if check.get("kind") == "fixed":
        rows, tension = closure_rows(model, slices)
        closure = {"max": closure_max(rows), "rows": len(rows), "tension": tension}
    reason = None
    if inside:
        name, alpha = inside[0]
        reason = (f"referencia no concluyente: {len(inside)} dovelas críticas de cSlope con la base en la rampa de 0,01° "
                  f"de la moduladora de la junta del material '{name}' (α = {alpha:.9g}°)")
    elif closure and closure["max"] is not None and closure["max"]["rel"] > CLOSURE_MAX_REL:
        best = closure["max"]
        reason = (f"referencia no concluyente: el cierre de cSlope con la ley del modelo es {best['rel']:.3g} (> 1e-3) "
                  f"en el material '{best['material']}', σ′n = {best['sigma']:.6g}")
    return {"ramp": inside, "edge": edge, "closure": closure, "reason": reason}


def bb_sampling(material: dict, sigmas: list[float]) -> dict:
    """Error relativo del muestreo de Barton-Bandis frente a la fórmula de F8.2, en las σ′n de las dovelas (E18l §4d).

    Only σ′n > 0 (tension has τ = 0 in both, F8.2). ``below_first_node`` counts the dovelas under the first node of
    the sampling, 1e-6·JCS (the points are (0, 0) and then log-spaced from there).
    """
    phi_r, jrc, jcs = float(material["phi_r"]), float(material["jrc"]), float(material["jcs"])
    pts = barton_bandis_points(phi_r, jrc, jcs)
    first = jcs * BB_LOW
    worst = {"rel": 0.0, "sigma": None}
    below = tension = positive = 0
    for sigma in sigmas:
        if sigma <= 0.0:
            tension += 1
            continue
        positive += 1
        if sigma < first:
            below += 1
        exact = barton_bandis_tau(phi_r, jrc, jcs, sigma)
        if exact <= 0.0:
            continue
        rel = abs(piecewise_linear(pts, sigma) - exact) / exact
        if rel > worst["rel"]:
            worst = {"rel": rel, "sigma": sigma}
    return {"max_rel": worst["rel"], "sigma_at_max": worst["sigma"], "n": positive, "tension": tension,
            "below_first_node": below, "first_node": first}


def ogs_results(exe: str, model: dict, timeout: float = 900.0) -> list[dict]:
    """All the results of ``$OGS_BIN analyze`` on the model as it is (every method, its search): the lazo's slices."""
    with tempfile.TemporaryDirectory(prefix="m1-medicion-") as tmp:
        path = os.path.join(tmp, "model.ogs.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(model, fh, ensure_ascii=False)
        proc = subprocess.run([exe, "analyze", path], capture_output=True, text=True, timeout=timeout)
    if proc.returncode != 0:
        raise RuntimeError(f"ogs analyze: exit {proc.returncode}: {(proc.stderr or proc.stdout)[:200]}")
    return json.loads(proc.stdout)["results"]


def ogs_barton_bandis_sigmas(results: list[dict]) -> list[float]:
    """σ′n of the dovelas of the Barton-Bandis law in the results of ogs (``strength.slices``, law ``barton_bandis``)."""
    out: list[float] = []
    for res in results:
        for sl in (res.get("strength") or {}).get("slices") or []:
            if sl.get("law") == "barton_bandis" and sl.get("normal_stress") is not None:
                out.append(float(sl["normal_stress"]))
    return out


def _load_run():
    spec = importlib.util.spec_from_file_location("differential_run", HERE / "run.py")
    run = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(run)  # type: ignore[union-attr]
    return run


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--ogs", default=os.environ.get("OGS_BIN"), help="binario ogs (por defecto, $OGS_BIN)")
    args = ap.parse_args(argv)
    import cslope  # noqa: PLC0415
    import build_m1  # noqa: PLC0415
    from to_cslope import ogs_to_cslope  # noqa: PLC0415
    run = _load_run()
    cases = [{"id": m["meta"]["id"], "title": m["meta"]["title"], "model": m} for m in build_m1.models()]

    print("(a) rampa y (c) cierre, por check")
    for case, method, kind in run.m1_plan(cases):
        key = f"{case['id']}-{method}-{kind}"
        check = {"method": method, "kind": kind}
        conv = ogs_to_cslope(case["model"], check)
        cs = run.run_cslope(cslope, conv.document)
        c = classify(conv, case["model"], check, cs)
        cl = c["closure"]["max"] if c["closure"] else None
        cl_txt = f"cierre {cl['rel']:.3e} ({cl['material']})" if cl else "cierre –"
        print(f"  {key}: en rampa {len(c['ramp'])}, en el borde {len(c['edge'])}, {cl_txt}"
              f"{'  ← ' + c['reason'] if c['reason'] else ''}")

    if not args.ogs:
        print("(d) sin --ogs ni $OGS_BIN: no se mide el muestreo de Barton-Bandis")
        return 0
    print("(d) muestreo de Barton-Bandis en las σ′n de las dovelas del lazo de ogs")
    worst_all = 0.0
    for case in cases:
        model = case["model"]
        mats = [m for m in model.get("materials", []) if m.get("model") == "barton_bandis"]
        if not mats:
            continue
        s = bb_sampling(mats[0], ogs_barton_bandis_sigmas(ogs_results(args.ogs, model)))
        worst_all = max(worst_all, s["max_rel"])
        print(f"  {case['id']}: error máx {100 * s['max_rel']:.4f} % (σ′n {s['sigma_at_max']}), dovelas {s['n']}, "
              f"bajo el primer nodo ({s['first_node']:.3g}) {s['below_first_node']}, en tracción {s['tension']}")
    print(f"  máximo de la batería: {100 * worst_all:.4f} % (cota {100 * BB_SAMPLING_MAX_REL:g} %)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
