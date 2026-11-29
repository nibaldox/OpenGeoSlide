#!/usr/bin/env python3
"""Medición de la batería M1 (E18l §4, E18o §1): referencia de cada check, cierre del oráculo y muestreo de Barton-Bandis.

- Representación del escalón (E18o §1, E18p §1). Se corre cSlope con R+ (las rampas están del lado de la roca de cada
  borde: δ en (a; a + 0,01°)). Una dovela crítica es «no exacta» cuando el valor de la moduladora en su α, interpolado
  como cSlope, no es el del contrato (el factor si δ ≤ a, con δ como lo calcula el motor; 1 si no). Si ninguna dovela de
  R+ es no exacta, la referencia es R+. Si alguna lo es, se corre con R− (las rampas del lado de la junta: δ en
  (a − 0,01°; a)); si ninguna dovela de R− es no exacta, la referencia es R−. Si las dos corridas tienen dovelas no
  exactas, el check es «referencia no concluyente». Sin tolerancia.
- Cierre (E18l §4c): en la superficie fija con ley no lineal, el cierre por dovela de cSlope (c + σ′n·tan φ contra τ de
  la ley del modelo) es ≤ 1e-3; por encima, «referencia no concluyente».
- Muestreo (E18l §4d): en las σ′n de las dovelas del lazo de ogs, el error del muestreo de Barton-Bandis es ≤ 0,02 %.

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

from to_cslope import (BB_LOW, UnsupportedModel, barton_bandis_points, barton_bandis_tau,  # noqa: E402
                       inexact_hits, ogs_to_cslope, piecewise_linear)

CLOSURE_MAX_REL = 1e-3        # E18l §4c: cierre relativo por encima del cual la referencia no es concluyente
BB_SAMPLING_MAX_REL = 2e-4    # E18l §4d: el muestreo de Barton-Bandis, ≤ 0,02 % en las σ′n del lazo de ogs
REP_PLUS, REP_MINUS = "R+", "R−"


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


def has_joints(model: dict) -> bool:
    """True when some material of the model has a step joint (the only case with a representation, E18o §1)."""
    return any(m.get("joints") is not None for m in model.get("materials", []))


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
    """Inexact slices, closure and the closure reason of one converted check (E18l §4c, E18p §1).

    ``cs`` is the result of ``run_cslope`` (with its ``slices``). ``reason`` is None unless the closure of a fixed
    surface is above 1e-3. Representation and exactness of the reference: :func:`reference`.
    """
    slices = cs.get("slices")
    inexact = inexact_hits(conv, slices)
    closure = None
    if check.get("kind") == "fixed":
        rows, tension = closure_rows(model, slices)
        closure = {"max": closure_max(rows), "rows": len(rows), "tension": tension}
    reason = None
    if inexact:
        name, alpha = inexact[0]
        reason = (f"referencia no concluyente: {len(inexact)} dovelas críticas de cSlope no exactas (la moduladora de la "
                  f"junta del material '{name}' no es la del contrato en α = {alpha:.9g}°)")
    elif closure and closure["max"] is not None and closure["max"]["rel"] > CLOSURE_MAX_REL:
        best = closure["max"]
        reason = (f"referencia no concluyente: el cierre de cSlope con la ley del modelo es {best['rel']:.3g} (> 1e-3) "
                  f"en el material '{best['material']}', σ′n = {best['sigma']:.6g}")
    return {"inexact": inexact, "closure": closure, "reason": reason}


def reference(model: dict, check: dict, run_cs: Callable[[dict], dict]) -> dict:
    """The cSlope reference of one check, in R+ and, when needed, in R− (E18o §1).

    ``run_cs(document) -> result`` runs cSlope (``run_cslope``). Returns a dict with ``conv`` (the converted check of the
    representation used), ``cs`` (its cSlope result), ``representation`` (``R+``, ``R−``, or None when the reference is
    not concluyente or the model has no step joint), ``inexact_plus`` and ``inexact_minus`` (dovelas no exactas de cada
    representación; ``inexact_minus`` None when R− was not run), ``closure`` and ``reason`` (None unless the reference is
    «referencia no concluyente»). Raises UnsupportedModel when R+ cannot be converted, as ``ogs_to_cslope`` does.
    """
    conv_p = ogs_to_cslope(model, check, joint_side="+")
    cs_p = run_cs(conv_p.document)
    if not has_joints(model):
        c = classify(conv_p, model, check, cs_p)
        return {"conv": conv_p, "cs": cs_p, "representation": None, "inexact_plus": None, "inexact_minus": None,
                "closure": c["closure"], "reason": c["reason"]}
    hits_p = inexact_hits(conv_p, cs_p.get("slices"))
    if not hits_p:
        c = classify(conv_p, model, check, cs_p)
        return {"conv": conv_p, "cs": cs_p, "representation": REP_PLUS, "inexact_plus": 0, "inexact_minus": None,
                "closure": c["closure"], "reason": c["reason"]}
    try:
        conv_m = ogs_to_cslope(model, check, joint_side="-")
    except UnsupportedModel as exc:
        reason = (f"referencia no concluyente: {len(hits_p)} dovelas de cSlope no exactas en R+ y R− no se puede "
                  f"construir ({exc})")
        return {"conv": conv_p, "cs": cs_p, "representation": None, "inexact_plus": len(hits_p), "inexact_minus": None,
                "closure": None, "reason": reason}
    cs_m = run_cs(conv_m.document)
    hits_m = inexact_hits(conv_m, cs_m.get("slices"))
    if hits_m:
        n_p, (name, alpha) = len(hits_p), hits_m[0]
        reason = (f"referencia no concluyente: dovelas de cSlope no exactas en R+ ({n_p}) y en R− ({len(hits_m)}; "
                  f"material '{name}', α = {alpha:.9g}°)")
        return {"conv": conv_p, "cs": cs_p, "representation": None, "inexact_plus": n_p, "inexact_minus": len(hits_m),
                "closure": None, "reason": reason}
    c = classify(conv_m, model, check, cs_m)
    return {"conv": conv_m, "cs": cs_m, "representation": REP_MINUS, "inexact_plus": len(hits_p), "inexact_minus": 0,
            "closure": c["closure"], "reason": c["reason"]}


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
    run = _load_run()
    cases = [{"id": m["meta"]["id"], "title": m["meta"]["title"], "model": m} for m in build_m1.models()]

    print("(a) representación del escalón y (c) cierre, por check")
    for case, method, kind in run.m1_plan(cases):
        key = f"{case['id']}-{method}-{kind}"
        check = {"method": method, "kind": kind}
        ref = reference(case["model"], check, lambda doc: run.run_cslope(cslope, doc))
        cl = ref["closure"]["max"] if ref["closure"] else None
        cl_txt = f"cierre {cl['rel']:.3e} ({cl['material']})" if cl else "cierre –"
        rep = ref["representation"] or ("no concluyente" if ref["reason"] else "sin junta")
        dovelas = "" if ref["inexact_plus"] is None else f", no exactas R+ {ref['inexact_plus']}, R− {ref['inexact_minus']}"
        print(f"  {key}: {rep}{dovelas}, {cl_txt}{'  ← ' + ref['reason'] if ref['reason'] else ''}")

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
