#!/usr/bin/env python3
"""Differential battery: ogs (CLI) vs cSlope 0.1.0 on the synthetic cases of build_cases.py.

For each case and method (bishop, spencer) it compares two checks:

- search: ogs' circular_entry_exit search against cSlope's own search over the same ranges,
  same method and slice count. Criterion E9b (contract §4.4.6): FS_ogs <= FS_cSlope * 1.01.
  A lower ogs FS means ogs searched more thoroughly, which is acceptable.
- fixed: the same representative circle in both engines. Criterion E9b: |FS_ogs - FS_cSlope|
  / FS_cSlope <= 0.005.

The verdict goes into REPORT.md and report.json. The script exits 0 whenever it can run,
even if checks fail; only execution errors (no cases, no ogs binary, no cslope) exit non-zero.

Phase 3a (contract F3.8) adds a second block, after the one above and without changing it: Morgenstern-Price with
the half-sine function and corrected Janbu on the fixed circle of each of the 14 models, plus the v0.3 models
D15-D23 (undrained Su, M-P functions, fixed polylines). Each capability the engine may not have yet (undrained, Morgenstern-Price,
Janbu, polyline) is probed first with a tiny model; a check that needs one the engine lacks is `pendiente`, never
a failure. With `--require-f3` a pending or failing check makes the exit code non-zero (use it at integration).

The v0.4 block (briefs/F3R_R1.md, task V; contract F4.12) comes third: the models D24-D27 of `cases_f3r/` (passive nails,
a TEM wall with geosynthetics, an anchored sheet pile, a row of piles) on their fixed circle, with Bishop, Morgenstern-Price
and corrected Janbu, at 0.5 % of the oracle. Its probe (`reinforcements_active`, `reinforcements_passive`) runs V047a with the
anchor of the rows 1 and 2 of F4.13 and compares Bishop with the oracle figure to 0.1 %: an engine that has no forces, or
whose methods lack the terms divided by F, leaves the checks `pendiente`. `--require-f3r` makes pending checks fail.

The v0.5 block (briefs/F3G_G1.md, task V; contracts F5.2, F5.3 and, for D40-D42, F5.10) comes fourth: the models D28-D42 of
`cases_f3g/` (reservoirs at the toe and on a dam face, dry, filled and automatic tension cracks, combinations, and three
Ito-Matsui pile rows), each one in search and on its fixed circle, with Bishop and Spencer, at E9b's criteria. Its probe
(`ponded_water`, `tension_crack`, `lateral_pressure`) runs V047a with a reservoir 2 m above the toe and with a crack of 2 m
filled at 25 %, and the row X22-V013c with an Ito-Matsui pile, and compares Bishop with the oracle figure to 0.1 %: an
engine without them leaves the checks `pendiente`. `--require-f3g` makes pending checks fail (use it when integrating).

Usage (from the worktree root):

  export TMPDIR="$(mktemp -d)"
  uv run --python 3.13 --no-project --with cslope==0.1.0 --with shapely \\
    python verification/differential/run.py [--ogs PATH] [--cases DIR] [--out DIR]
"""

from __future__ import annotations

import argparse
import copy
import datetime as _dt
import glob
import importlib.util
import json
import os
import platform
import shutil
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
HARNESS = os.path.normpath(os.path.join(HERE, "..", "harness"))
sys.path.insert(0, HARNESS)  # to_cslope.py and harness run.py are reused, not copied
sys.path.insert(0, HERE)     # build_cases.py: the models of the capability probes

import build_cases  # noqa: E402
from to_cslope import UnsupportedModel, ogs_to_cslope, outline_of, regions_of, water_above_ground  # noqa: E402

# harness/run.py is imported by file path under a distinct module name: both scripts are named run.py.
_spec = importlib.util.spec_from_file_location("harness_run", os.path.join(HARNESS, "run.py"))
harness_run = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(harness_run)  # type: ignore[union-attr]
run_ogs = harness_run.run_ogs
run_cslope = harness_run.run_cslope
# E18l §4, E18o §1, E18p §1: the M1 classification (representación, no exactas, cierre) lives in m1_medicion.py
_m1_spec = importlib.util.spec_from_file_location("m1_medicion", os.path.join(HERE, "m1_medicion.py"))
m1_medicion = importlib.util.module_from_spec(_m1_spec)
_m1_spec.loader.exec_module(m1_medicion)  # type: ignore[union-attr]
OGS_TIMEOUT_S = harness_run.OGS_TIMEOUT_S

# Default binary: the release build of this worktree (cargo build --release -p ogs-cli), not another checkout.
DEFAULT_OGS = os.environ.get(
    "OGS_BIN", os.path.normpath(os.path.join(HERE, "..", "..", "target", "release", "ogs")))
METHODS = ("bishop", "spencer")
KINDS = ("search", "fixed")
EXPECTED_CASES = 14
EXPECTED_CASES_F3 = 9
EXPECTED_CASES_F3R = 4
EXPECTED_CASES_F3G = 15
CASES_F3_DIR = os.path.join(HERE, "cases_f3")
CASES_F3R_DIR = os.path.join(HERE, "cases_f3r")
CASES_F3G_DIR = os.path.join(HERE, "cases_f3g")
SEARCH_MAX_REL = 0.01    # E9b: FS_ogs <= FS_cSlope * (1 + 0.01)
FIXED_MAX_REL = 0.005    # E9b: |FS_ogs - FS_cSlope| / FS_cSlope <= 0.005
REPORT_VERSION = "5"
VERDICT_OK = "OK"
# Fixed surface where both engines declare no solution (ogs not_converged/invalid, cSlope EngineError): a match.
VERDICT_BOTH_NO_SOLUTION = "OK (concordancia: ambos sin solución)"
PASS_VERDICTS = (VERDICT_OK, VERDICT_BOTH_NO_SOLUTION)
# Fixed circle tangent to the model bottom (E15f, E15j-7): cSlope's circle passes under the bottom by at most its own
# search limit (1e-6), ogs rejects it (NoValidSurface), and the tolerance is not relaxed. It is not a match and not a
# failure: an explicit state with its cause. It is not in PASS_VERDICTS (it does not count as OK).
VERDICT_EXPLAINED = "explicado (E15f, E15j-7)"
EXPLAINED_VERDICTS = (VERDICT_EXPLAINED,)
# E18l §4a, §4c, E18m §1: a check whose cSlope reference has a critical slice in a joint ramp, or (fixed, nonlinear
# laws) a closure above 1e-3. Not in PASS_VERDICTS: an M1 check with it fails --require-m1 unless it is retained.
VERDICT_INCONCLUSIVE = "referencia no concluyente"
TANGENT_BASE_MAX = 1e-6    # E15f: the limit of cSlope's search; a circle farther under the bottom is a real failure
# Informative ogs warnings (contract §4.5 / E5, E7d, E10a, E11a′): notes, not warnings. Any other code is a warning
# that the report lists. One source (E16z): test_f3b.py compares this list with INFORMATIVE_WARNINGS in
# crates/ogs-core/tests/acceptance.rs.
OGS_INFORMATIVE_WARNINGS = (
    "negative_effective_normal",
    "truncated_mass",
    "negative_lambda",
    "load_outside_mass",
    "multiple_admissible_roots",
    "reinforcement_outside_mass",
    "reinforcement_compression_ignored",
    "reinforcement_active_compression",
    "structural_checks_not_covered",
    "water_above_ground",   # F5.3: a note, the ponded water is included
    "water_unit_weight_default",   # E15m-6: imperial, water in use and no water.unit_weight
    "hoek_brown_low_confinement",   # F6.7
    "shansep_nonpositive_stress",   # F6.7
    "non_circular_large_change",   # F6.7
    "non_circular_not_refined",   # E16x
    "nonlinear_tension",   # F8.10, E18c
    "shear_normal_extrapolated",   # F8.10, E18c
    "joint_step",   # E18l §2: a family of joints with A = B governs part of a base
    "joint_tie",   # E18l §2: two families of the same orientation govern the same part of a base
    "pond_vs_material_line",   # F10.2.6: ponded water over a base whose material takes its pressure from another source
    "piezometric_line_extended",   # F10.2.3, F10.8: a named line (not the default one) was extended in horizontal when it was read
    "pore_grid_extrapolated",   # F10.4: queries of a `tps` grid outside its hull, extrapolated by declaration
    "rapid_drawdown_no_undrained",   # E20b §7: a drawdown with no material with `drawdown` (or `bbar`): the strength does not change
    "interslice_shear_not_evaluated",   # E20i §2: E13k is not evaluated: a face crosses a material with `drawdown` in stage 2 or 3
    "dry_unit_weight_sat_ignored",   # E20r §3: a `dry` material declares `unit_weight_sat` ≠ `unit_weight`: it is ignored, the material weighs γ
)


# Phase 3a (contract F3.8)
F3_NEW_METHODS = ("morgenstern_price", "janbu_corrected")
CAPABILITIES = ("undrained", "morgenstern_price", "janbu_corrected", "polyline")
VERDICT_PENDING = "pendiente"
EXIT_F3_PENDING = 3
EXIT_F3R_PENDING = 4
EXIT_F3G_PENDING = 5
# v0.4 (reinforcements): what the engine must have to run a check; see probe_f3r
CAPABILITIES_F3R = ("reinforcements_active", "reinforcements_passive")
# v0.5 (tension crack and ponded water): what the engine must have to run a check; see probe_f3g
CAPABILITIES_F3G = ("ponded_water", "tension_crack", "lateral_pressure")


# ------------------------------------------------------------------ cases

def load_cases(cases_dir: str) -> list[dict]:
    if not os.path.isdir(cases_dir):
        raise SystemExit(f"error: directorio de casos no encontrado: {cases_dir}")
    paths = sorted(glob.glob(os.path.join(cases_dir, "*.ogs.json")))
    if not paths:
        raise SystemExit(f"error: no hay casos (*.ogs.json) en {cases_dir}")
    cases, errors = [], []
    for path in paths:
        try:
            with open(path, encoding="utf-8") as fh:
                model = json.load(fh)
            if model.get("format") != "opengeoslide":
                raise ValueError("format != opengeoslide")
            analysis = model.get("analysis") or {}
            if not analysis.get("search") or not analysis.get("surface"):
                raise ValueError("el caso necesita analysis.search y analysis.surface")
            cases.append({"id": model["meta"]["id"], "title": model["meta"].get("title", ""),
                          "model": model, "path": os.path.relpath(path, start=os.getcwd())})
        except (OSError, ValueError, KeyError, TypeError) as exc:
            errors.append(f"{path}: {exc}")
    if errors:
        for err in errors:
            print(f"caso inválido: {err}", file=sys.stderr)
        raise SystemExit(1)
    return cases


# ------------------------------------------------------------------ checks

def _rel(a: float | None, b: float | None) -> float | None:
    if a is None or b is None or b == 0:
        return None
    return (a - b) / b


def cslope_declares_no_solution(cs: dict) -> bool:
    """cSlope declares the check without a solution: EngineError ('No valid slip surface …') or a result with
    ``criticalSurface.converged == False`` (status ``not_converged``).

    The second case returns a ``minFOS`` that is the closest pair of Fm/Ff, not a root of the equilibrium
    (docs/fase1/exploracion/X6.md; for example R3-01b: 0,0830 not converged against the real root 0,2685). That
    number is never a reference value: it counts as «oráculo sin solución», the same as an EngineError.
    """
    if cs["error"] and cs["error"].startswith("EngineError"):
        return True
    return not cs["error"] and cs["status"] not in (None, "converged")


def cslope_no_solution_text(cs: dict) -> str:
    """Why cSlope has no solution, for the reason column."""
    if cs["error"]:
        return cs["error"]
    return f"no convergido (status {cs['status']}, minFOS {cs['fos']:.4f} no es una raíz)" if cs["fos"] is not None \
        else f"no convergido (status {cs['status']})"


def evaluate(kind: str, ogs: dict, cs: dict) -> tuple[str, str]:
    """Verdict and reason for one check ('OK' | 'OK (concordancia…)' | 'FALLA' | 'sin dato').

    A method that does not converge is a failure of ogs even when it reports a number (its FS is
    not a valid result, contract E4a/E4d), so the ogs status is checked before the FS is compared.

    No-solution rule (W9, fixed surface only): when both engines declare the surface without a solution
    (ogs not_converged/invalid and cSlope EngineError or converged = false), the verdict is
    VERDICT_BOTH_NO_SOLUTION. When only one of them declares it, the check is FALLA. A cSlope result with
    converged = false is a «sin solución» of the oracle, never a reference FS (X6). An ogs execution error is never
    a declaration: it stays sin dato.
    """
    if ogs["error"]:
        return "sin dato", f"ogs: {ogs['error']}"
    ogs_no = ogs["status"] not in (None, "converged") or ogs["fos"] is None
    cs_no = cslope_declares_no_solution(cs)
    if ogs_no and cs_no:
        if kind == "fixed":
            return VERDICT_BOTH_NO_SOLUTION, (
                f"ambos motores declaran la superficie sin solución: ogs {ogs['status']}, cSlope {cslope_no_solution_text(cs)}")
        return "FALLA", f"ogs no válido (status {ogs['status']}, FS {ogs['fos']}); cSlope sin solución"
    if ogs_no:
        return "FALLA", f"ogs no válido (status {ogs['status']}, FS {ogs['fos']})"
    if cs_no:
        return "FALLA", f"solo cSlope declara la superficie sin solución ({cslope_no_solution_text(cs)}); ogs da FS {ogs['fos']:.4f}"
    if cs["error"]:
        return "sin dato", f"cSlope: {cs['error']}"
    if cs["fos"] is None:
        return "sin dato", "cSlope sin FS"
    if kind == "search":
        limit = cs["fos"] * (1.0 + SEARCH_MAX_REL)
        if ogs["fos"] <= limit:
            return VERDICT_OK, ""
        return "FALLA", f"ogs {ogs['fos']:.4f} > cSlope·1,01 = {limit:.4f} (ogs no conservador)"
    rel = abs(ogs["fos"] - cs["fos"]) / cs["fos"]
    if rel <= FIXED_MAX_REL:
        return VERDICT_OK, ""
    return "FALLA", f"|Δ| = {rel * 100:.2f} % > 0,5 %"


def tangent_base_explanation(model: dict, kind: str, ogs: dict, cs: dict) -> str | None:
    """The cause (E15f, E15j-7) when a fixed circle is rejected by ogs for passing under the model bottom by a hair.

    Applies only to a fixed circle where ogs answers `NoValidSurface: el arco de deslizamiento sale del modelo` and
    cSlope gives a FS, and where the lowest point of the circle (yc − r) is under the lowest y of the regions by more
    than zero and at most TANGENT_BASE_MAX (the search limit of cSlope, 1e-6). Anything else returns None and the
    verdict of `evaluate` stands. No tolerance is relaxed: the circle really leaves the model by that amount.
    """
    if kind != "fixed" or not ogs.get("error") or "NoValidSurface" not in ogs["error"] \
            or "sale del modelo" not in ogs["error"] or cs.get("fos") is None or cs.get("error"):
        return None
    surface = (model.get("analysis") or {}).get("surface") or {}
    if surface.get("type") != "circle":
        return None
    ys = [pt[1] for region in model.get("regions") or [] for pt in region["polygon"]]
    if not ys:
        return None
    under = min(ys) - (surface["yc"] - surface["r"])
    if not 0.0 < under <= TANGENT_BASE_MAX:
        return None
    return (f"círculo fijo tangente al fondo: el de cSlope pasa {under:.2e} bajo el fondo (y = {min(ys):g}), más que "
            f"la tolerancia del motor, que lo rechaza (NoValidSurface); cSlope da FS {cs['fos']:.4f}. "
            f"Se explica por E15f y E15j-7; no se relaja la tolerancia")


def non_informative_warnings(warnings: list[str]) -> list[str]:
    """ogs warnings that are not informative notes (OGS_INFORMATIVE_WARNINGS), in order, without repeats."""
    out: list[str] = []
    for w in warnings:
        if w not in OGS_INFORMATIVE_WARNINGS and w not in out:
            out.append(w)
    return out


def run_check(cs_module, ogs_binary: str, case: dict, method: str, kind: str, m1: bool = False) -> dict:
    check = {"method": method, "kind": kind}
    model = case["model"]

    t0 = time.perf_counter()
    ogs = run_ogs(ogs_binary, model, check, OGS_TIMEOUT_S)
    ogs_s = time.perf_counter() - t0

    cs: dict = {"fos": None, "status": None, "error": None, "warnings": []}
    notes: list[str] = []
    m1_ref = None
    t0 = time.perf_counter()
    try:
        if m1:
            # E18o §1: R+, and R− when a critical slice of R+ is in one of its ramps (medicion.reference)
            m1_ref = m1_medicion.reference(model, check, lambda doc: run_cslope(cs_module, doc))
            conv, cs = m1_ref["conv"], m1_ref["cs"]
        else:
            conv = ogs_to_cslope(model, check)
            cs = run_cslope(cs_module, conv.document)
        notes = conv.notes
    except UnsupportedModel as exc:
        cs["error"] = f"conversión no soportada: {exc}"
    except Exception as exc:  # keep the battery running; the failure is recorded
        cs["error"] = f"conversión fallida: {type(exc).__name__}: {exc}"
    cs_s = time.perf_counter() - t0

    verdict, reason = evaluate(kind, ogs, cs)
    m1_info = None
    if m1_ref is not None:
        if m1_ref["reason"] and cs["fos"] is not None:
            verdict, reason = VERDICT_INCONCLUSIVE, m1_ref["reason"]
        elif m1_ref["representation"] == "R−":
            reason = (f"{reason} " if reason else "") + "(representación R−)"
        label = m1_ref["representation"] or ("no concluyente" if m1_ref["reason"] else "sin junta")
        m1_info = {"representacion": label,
                   "no_exactas_R+": m1_ref["inexact_plus"], "no_exactas_R-": m1_ref["inexact_minus"],
                   "cierre": m1_ref["closure"]["max"] if m1_ref["closure"] else None,
                   "tension": m1_ref["tension"]}
    return {
        "case_id": case["id"],
        "title": case["title"],
        "method": method,
        "kind": kind,
        "criterion": "búsqueda: ogs ≤ cSlope·1,01" if kind == "search" else "fija: |Δ| ≤ 0,5 %",
        "ogs": {"fos": ogs["fos"], "status": ogs["status"], "error": ogs["error"],
                "engine": ogs["engine"], "seconds": round(ogs_s, 4), "warnings": ogs["warnings"]},
        "cslope": {"fos": cs["fos"], "status": cs["status"], "error": cs["error"],
                   "warnings": cs["warnings"], "seconds": round(cs_s, 4)},
        "delta_pct": None if _rel(ogs["fos"], cs["fos"]) is None else round(_rel(ogs["fos"], cs["fos"]) * 100, 4),
        "verdict": verdict,
        "reason": reason,
        "notes": notes,
        "m1": m1_info,
    }


def summarize(checks: list[dict]) -> dict:
    out = {}
    for kind in KINDS:
        rows = [c for c in checks if c["kind"] == kind]
        out[kind] = {
            "OK": sum(1 for c in rows if c["verdict"] in PASS_VERDICTS),
            "ambos_sin_solucion": sum(1 for c in rows if c["verdict"] == VERDICT_BOTH_NO_SOLUTION),
            "FALLA": sum(1 for c in rows if c["verdict"] == "FALLA"),
            "sin dato": sum(1 for c in rows if c["verdict"] == "sin dato"),
            "N": len(rows),
        }
    out["ogs_seconds"] = round(sum(c["ogs"]["seconds"] for c in checks), 3)
    out["cslope_seconds"] = round(sum(c["cslope"]["seconds"] for c in checks), 3)
    return out


# ------------------------------------------------------------------ Phase 3a: v0.3 models, M-P, Janbu, polyline

def load_f3_cases(cases_dir: str) -> list[dict]:
    """The v0.3 models (D15-D23). A directory without them is an empty list: the block is then skipped."""
    cases = []
    for path in sorted(glob.glob(os.path.join(cases_dir, "*.ogs.json"))):
        with open(path, encoding="utf-8") as fh:
            model = json.load(fh)
        if model.get("format") != "opengeoslide" or not (model.get("analysis") or {}).get("surface"):
            raise SystemExit(f"caso inválido: {path}")
        cases.append({"id": model["meta"]["id"], "title": model["meta"].get("title", ""), "model": model,
                      "path": os.path.relpath(path, start=os.getcwd())})
    return cases


def f3_model(model: dict, method: str) -> dict:
    """The model as the v0.3 block runs it: a copy with version "0.3" (the 0.1 / 0.2 originals are not touched)."""
    out = copy.deepcopy(model)
    out["version"] = "0.3"
    return out


def capabilities_needed(model: dict, method: str) -> list[str]:
    """Engine capabilities a check needs, in the order of CAPABILITIES."""
    needs = set()
    if any(m.get("model") == "undrained" for m in model.get("materials", [])):
        needs.add("undrained")
    if ((model.get("analysis") or {}).get("surface") or {}).get("type") == "polyline":
        needs.add("polyline")
    if method in F3_NEW_METHODS:
        needs.add(method)
    return [c for c in CAPABILITIES if c in needs]


def f3_plan(cases: list[dict], f3_cases: list[dict]) -> list[tuple[dict, str, str, list[str]]]:
    """(case, method, kind, capabilities) of the v0.3 block: contract F3.8.

    - D01-D14: M-P (half_sine, the default) and corrected Janbu on the fixed circle (criterion E9b, 0.5 %);
    - undrained models on a circle: Bishop and Spencer in search and fixed, then the two new methods fixed;
    - the polyline model: Spencer, M-P and corrected Janbu fixed (no Bishop, F3.6; a polyline has no search).
    """
    plan = []
    for case in cases:
        for method in F3_NEW_METHODS:
            plan.append((case, method, "fixed", capabilities_needed(f3_model(case["model"], method), method)))
    for case in f3_cases:
        model = case["model"]
        if model["analysis"]["surface"]["type"] == "polyline":
            for method in model["analysis"]["methods"]:
                plan.append((case, method, "fixed", capabilities_needed(model, method)))
            continue
        for method in ("bishop", "spencer"):
            for kind in KINDS_BY_ORDER:
                plan.append((case, method, kind, capabilities_needed(model, method)))
        for method in F3_NEW_METHODS:
            plan.append((case, method, "fixed", capabilities_needed(model, method)))
    return plan


KINDS_BY_ORDER = ("search", "fixed")


def _probe_model(capability: str) -> tuple[dict, dict]:
    """A tiny, valid model and check for one capability, on a circle that every engine handles (D01)."""
    if capability == "polyline":
        model = build_cases.build_all_f3()["D17"]
        return model, {"method": "spencer", "kind": "fixed"}
    model = build_cases.build_all()["D01"]
    model["version"] = "0.3"
    if capability == "undrained":
        model["materials"] = [build_cases._undrained("soil", "Suelo", 18.0, 40.0)]
        model["regions"][0]["material"] = "soil"
        return model, {"method": "bishop", "kind": "fixed"}
    return model, {"method": capability, "kind": "fixed"}


def probe_capabilities(ogs_binary: str, runner=None) -> dict[str, dict]:
    """Does the engine run each Phase 3a capability? {capability: {supported, detail}}.

    Supported means a converged, finite FS on a tiny model. Anything else is reported as not supported with the
    engine's own message, so the report shows why (an engine that rejects "0.3" or panics at `unimplemented!`).
    """
    runner = runner or run_ogs
    out = {}
    for cap in CAPABILITIES:
        model, check = _probe_model(cap)
        res = runner(ogs_binary, model, check, OGS_TIMEOUT_S)
        ok = not res["error"] and res["fos"] is not None and res["status"] in (None, "converged")
        detail = "" if ok else (res["error"] or f"sin FS (status {res['status']})")
        out[cap] = {"supported": ok, "detail": detail}
    return out


def run_f3_check(cs_module, ogs_binary: str, case: dict, method: str, kind: str, caps: list[str], probe: dict,
                 ogs_runner=None, prepare=None) -> dict:
    """One check of the v0.3 block (or of the v0.4 one, with `prepare` returning the model as it is)."""
    ogs_runner = ogs_runner or run_ogs
    check = {"method": method, "kind": kind}
    model = (prepare or f3_model)(case["model"], method)
    missing = [c for c in caps if not probe[c]["supported"]]

    ogs: dict = {"fos": None, "status": None, "error": None, "engine": None, "warnings": []}
    ogs_s = 0.0
    if not missing:
        t0 = time.perf_counter()
        ogs = ogs_runner(ogs_binary, model, check, OGS_TIMEOUT_S)
        ogs_s = time.perf_counter() - t0

    cs: dict = {"fos": None, "status": None, "error": None, "warnings": []}
    notes: list[str] = []
    t0 = time.perf_counter()
    try:
        conv = ogs_to_cslope(model, check)
        notes = conv.notes
        cs = run_cslope(cs_module, conv.document)
    except UnsupportedModel as exc:
        cs["error"] = f"conversión no soportada: {exc}"
    except Exception as exc:  # keep the battery running; the failure is recorded
        cs["error"] = f"conversión fallida: {type(exc).__name__}: {exc}"
    cs_s = time.perf_counter() - t0

    if missing:
        verdict = VERDICT_PENDING
        reason = "motor sin soporte de " + ", ".join(
            f"{c} ({probe[c]['detail'][:100]})" for c in missing)
    else:
        verdict, reason = evaluate(kind, ogs, cs)
        explanation = tangent_base_explanation(model, kind, ogs, cs) if verdict == "sin dato" else None
        if explanation:
            verdict, reason = VERDICT_EXPLAINED, explanation
    return {
        "case_id": case["id"],
        "title": case["title"],
        "method": method,
        "kind": kind,
        "surface": model["analysis"]["surface"]["type"],
        "capabilities": caps,
        "criterion": "búsqueda: ogs ≤ cSlope·1,01" if kind == "search" else "fija: |Δ| ≤ 0,5 %",
        "ogs": {"fos": ogs["fos"], "status": ogs["status"], "error": ogs["error"], "engine": ogs["engine"],
                "seconds": round(ogs_s, 4), "warnings": ogs["warnings"]},
        "cslope": {"fos": cs["fos"], "status": cs["status"], "error": cs["error"], "warnings": cs["warnings"],
                   "seconds": round(cs_s, 4)},
        "delta_pct": None if _rel(ogs["fos"], cs["fos"]) is None else round(_rel(ogs["fos"], cs["fos"]) * 100, 4),
        "verdict": verdict,
        "reason": reason,
        "notes": notes,
    }



def summarize_f3(rows: list[dict]) -> dict:
    return {
        "OK": sum(1 for r in rows if r["verdict"] in PASS_VERDICTS),
        "ambos_sin_solucion": sum(1 for r in rows if r["verdict"] == VERDICT_BOTH_NO_SOLUTION),
        "explicado": sum(1 for r in rows if r["verdict"] in EXPLAINED_VERDICTS),
        "FALLA": sum(1 for r in rows if r["verdict"] == "FALLA"),
        "sin dato": sum(1 for r in rows if r["verdict"] == "sin dato"),
        "pendiente": sum(1 for r in rows if r["verdict"] == VERDICT_PENDING),
        "N": len(rows),
    }


def f3_markdown(cases: list[dict], f3_cases: list[dict], rows: list[dict], probe: dict) -> list[str]:
    """The `## Fase 3a` section of REPORT.md, as lines."""
    s = summarize_f3(rows)
    L = [
        "## Fase 3a: M-P medio seno, Janbu corregido, no drenado y polilínea (F3.8)",
        "",
        "Se corre, sobre el círculo fijo de cada uno de los 14 modelos, Morgenstern-Price con la función `half_sine` y "
        "Janbu corregido, con el criterio de 0,5 % de E9b. Se agregan nueve modelos v0.3 (`cases_f3/`): "
        "D15 terraplén sobre arcilla blanda con Su lineal, D16 depósito de relaves con Su constante, D17 bloque "
        "deslizante sobre una capa débil con polilínea fija (sin Bishop, F3.6) y, de R10, D18 corte con Su "
        "decreciente y piso, D19 y D20 M-P con `clipped_sine` y `trapezoidal`, D21 polilínea sobre un contacto de "
        "materiales y D22 y D23 polilínea en terreno horizontal con kh y con carga lineal horizontal. Cada capacidad que el motor aún no "
        "tiene se sondea antes con un modelo mínimo; el check que la necesita queda **pendiente**, nunca falla. "
        "El valor de cSlope de un check pendiente igual se calcula y queda como línea base.",
        "",
        "| capacidad | soportada por el motor | detalle |",
        "|---|---|---|",
    ]
    for cap in CAPABILITIES:
        L.append(f"| {cap} | {'sí' if probe[cap]['supported'] else 'no'} | {probe[cap]['detail'] or '—'} |")
    L += [
        "",
        f"**OK {s['OK']}/{s['N']}** · FALLA {s['FALLA']} · sin dato {s['sin dato']} · pendiente {s['pendiente']} "
        f"(de los OK, {s['ambos_sin_solucion']} por concordancia: ambos sin solución).",
        "",
        "| caso | método | tipo | ogs | cSlope | Δ% | veredicto |",
        "|---|---|---|---:|---:|---:|---|",
    ]
    for r in rows:
        L.append("| {cid} | {m} | {k} | {o} | {c} | {d} | {v} |".format(
            cid=r["case_id"], m=r["method"], k=r["kind"] + (" (polilínea)" if r["surface"] == "polyline" else ""),
            o=_fmt(r["ogs"]["fos"], ".4f"), c=_fmt(r["cslope"]["fos"], ".4f"),
            d=_fmt(r["delta_pct"], "+.2f"), v=r["verdict"]))
    fails = [r for r in rows if r["verdict"] not in PASS_VERDICTS and r["verdict"] != VERDICT_PENDING]
    L += ["", "### Fallos y datos faltantes de la Fase 3a", ""]
    if not fails:
        L.append("Ninguno.")
    for r in fails:
        L.append(f"- {r['case_id']} {r['method']}/{r['kind']}: **{r['verdict']}**. {r['reason']}")
    L.append("")
    return L


# ------------------------------------------------------------------ v0.4: reinforcements (D24-D27)

def load_f3r_cases(cases_dir: str) -> list[dict]:
    """The v0.4 models D24-D27. A directory without them is an empty list: the block is then skipped."""
    cases = load_f3_cases(cases_dir)
    for case in cases:
        if case["model"].get("version") != "0.4" or not case["model"].get("reinforcements"):
            raise SystemExit(f"caso inválido (version 0.4 con reinforcements): {case['path']}")
    return cases


def f3r_model(model: dict, method: str) -> dict:
    """The model as the v0.4 block runs it: as written (version 0.4)."""
    return copy.deepcopy(model)


def f3r_capabilities_needed(model: dict) -> list[str]:
    """Capabilities of the reinforcements a model needs: the active forces, the passive ones (divided by F)."""
    applications = {item["application"] for item in model.get("reinforcements", [])}
    return [c for c, app in zip(CAPABILITIES_F3R, ("active", "passive")) if app in applications]


def f3r_plan(f3r_cases: list[dict]) -> list[tuple[dict, str, str, list[str]]]:
    """(case, method, kind, capabilities): every method of each v0.4 model on its fixed circle."""
    return [(case, method, "fixed", f3r_capabilities_needed(case["model"]))
            for case in f3r_cases for method in case["model"]["analysis"]["methods"]]


def probe_f3r(ogs_binary: str, runner=None) -> dict[str, dict]:
    """Does the engine run the reinforcements? {capability: {supported, detail}}.

    The probe is V047a with the fixed circle and the anchor of the rows 1 (active) and 2 (passive) of F4.13. It is
    supported if Bishop gives the figure of the oracle to 0.1 % (`build_cases.PROBE_F3R_BISHOP`). A stub that panics, an
    engine that ignores the force or one whose methods lack the terms divided by F is reported as not supported, with
    its own message or with the value it gave.
    """
    runner = runner or run_ogs
    out = {}
    for cap in CAPABILITIES_F3R:
        res = runner(ogs_binary, build_cases.probe_f3r_model(cap), {"method": "bishop", "kind": "fixed"}, OGS_TIMEOUT_S)
        want = build_cases.PROBE_F3R_BISHOP[cap]
        if res["error"] or res["fos"] is None or res["status"] not in (None, "converged"):
            out[cap] = {"supported": False, "detail": res["error"] or f"sin FS (status {res['status']})"}
        elif abs(res["fos"] - want) / want > build_cases.PROBE_F3R_TOLERANCE:
            out[cap] = {"supported": False,
                        "detail": f"Bishop {res['fos']:.6f} frente a {want:.6f} del oráculo (> 0,1 %)"}
        else:
            out[cap] = {"supported": True, "detail": ""}
    return out


def f3r_markdown(rows: list[dict], probe: dict) -> list[str]:
    """The `## v0.4` section of REPORT.md, as lines."""
    s = summarize_f3(rows)
    L = [
        "## v0.4: refuerzos (D24 a D27)",
        "",
        "Cuatro modelos en `cases_f3r/` con su círculo fijo, que cruza los refuerzos: D24 talud con clavos pasivos (`bond`), "
        "D25 muro TEM con geosintéticos (`development` e `interface`, `axial` y `tangent`), D26 tablestaca anclada "
        "(tablestaca pasiva y anclaje activo) y D27 fila de pilotes. Bishop, Morgenstern-Price (`half_sine`) y Janbu "
        "corregido, con el criterio de 0,5 % de E9b. La sonda de cada capacidad es V047a con el anclaje de las filas 1 "
        "(activo) y 2 (pasivo) de F4.13: se acepta si Bishop da la cifra del oráculo a 0,1 %. El check que necesita una "
        "capacidad que el motor no tiene queda **pendiente**, nunca falla; el valor de cSlope se calcula igual y queda "
        "como línea base. No hay búsqueda con refuerzos: las fuerzas dependen de la superficie.",
        "",
        "| capacidad | soportada por el motor | detalle |",
        "|---|---|---|",
    ]
    for cap in CAPABILITIES_F3R:
        L.append(f"| {cap} | {'sí' if probe[cap]['supported'] else 'no'} | {probe[cap]['detail'] or '—'} |")
    L += [
        "",
        f"**OK {s['OK']}/{s['N']}** · FALLA {s['FALLA']} · sin dato {s['sin dato']} · pendiente {s['pendiente']}.",
        "",
        "| caso | método | ogs | cSlope | Δ% | veredicto |",
        "|---|---|---:|---:|---:|---|",
    ]
    for r in rows:
        L.append("| {cid} | {m} | {o} | {c} | {d} | {v} |".format(
            cid=r["case_id"], m=r["method"], o=_fmt(r["ogs"]["fos"], ".4f"), c=_fmt(r["cslope"]["fos"], ".4f"),
            d=_fmt(r["delta_pct"], "+.2f"), v=r["verdict"]))
    fails = [r for r in rows if r["verdict"] not in PASS_VERDICTS and r["verdict"] != VERDICT_PENDING]
    L += ["", "### Fallos y datos faltantes de v0.4", ""]
    if not fails:
        L.append("Ninguno.")
    for r in fails:
        L.append(f"- {r['case_id']} {r['method']}/{r['kind']}: **{r['verdict']}**. {r['reason']}")
    L.append("")
    return L


# ------------------------------------------------------------------ v0.5: tension crack and ponded water (D28-D39)

def load_f3g_cases(cases_dir: str) -> list[dict]:
    """The v0.5 models D28-D42. A directory without them is an empty list: the block is then skipped."""
    cases = load_f3_cases(cases_dir)
    for case in cases:
        model = case["model"]
        crack = (model.get("analysis") or {}).get("tension_crack")
        if not (model.get("analysis") or {}).get("search"):
            raise SystemExit(f"caso inválido (el bloque v0.5 necesita analysis.search y analysis.surface): {case['path']}")
        if crack is not None and model.get("version") != "0.5":
            raise SystemExit(f"caso inválido (tension_crack requiere version 0.5): {case['path']}")
    return cases


def f3g_model(model: dict, method: str) -> dict:
    """The model as the v0.5 block runs it: as written (its own minimum version)."""
    return copy.deepcopy(model)


def f3g_capabilities_needed(model: dict) -> list[str]:
    """Capabilities of F3G a model needs: ponded water (the piezometric line above the ground), the crack and the
    Ito-Matsui pile (`lateral_pressure`, E15i)."""
    needs = set()
    piezo = (model.get("water") or {}).get("piezometric_line")
    if piezo and water_above_ground(outline_of(regions_of(model)), piezo):
        needs.add("ponded_water")
    if (model.get("analysis") or {}).get("tension_crack") is not None:
        needs.add("tension_crack")
    if any("lateral_pressure" in r for r in model.get("reinforcements") or []):
        needs.add("lateral_pressure")
    return [c for c in CAPABILITIES_F3G if c in needs]


def f3g_plan(f3g_cases: list[dict]) -> list[tuple[dict, str, str, list[str]]]:
    """(case, method, kind, capabilities): every method of each v0.5 model in search and on its fixed circle."""
    return [(case, method, kind, f3g_capabilities_needed(case["model"]))
            for case in f3g_cases for method in case["model"]["analysis"]["methods"] for kind in KINDS_BY_ORDER]


def probe_f3g(ogs_binary: str, runner=None) -> dict[str, dict]:
    """Does the engine run the ponded water and the crack? {capability: {supported, detail}}.

    The probe is V047a with the fixed circle of F3.8, Bishop, with the piezometric line at y = 27 (X21-P01) or a crack of
    2 m filled at 25 % (X21-W025). It is supported if Bishop gives the oracle figure to 0.1 %
    (`build_cases.PROBE_F3G_BISHOP`). A stub that panics, an engine that leaves the water out (the base v0.3.0 gives 0.848
    for the pond) or one that rejects version 0.5 is reported as not supported, with its own message or with the value it gave.
    """
    runner = runner or run_ogs
    out = {}
    for cap in CAPABILITIES_F3G:
        res = runner(ogs_binary, build_cases.probe_f3g_model(cap), {"method": "bishop", "kind": "fixed"}, OGS_TIMEOUT_S)
        want = build_cases.PROBE_F3G_BISHOP[cap]
        if res["error"] or res["fos"] is None or res["status"] not in (None, "converged"):
            out[cap] = {"supported": False, "detail": res["error"] or f"sin FS (status {res['status']})"}
        elif abs(res["fos"] - want) / want > build_cases.PROBE_F3G_TOLERANCE:
            out[cap] = {"supported": False,
                        "detail": f"Bishop {res['fos']:.6f} frente a {want:.6f} del oráculo (> 0,1 %)"}
        else:
            out[cap] = {"supported": True, "detail": ""}
    return out


def f3g_markdown(rows: list[dict], probe: dict) -> list[str]:
    """The `## v0.5` section of REPORT.md, as lines."""
    s = summarize_f3(rows)
    L = [
        "## v0.5: grieta de tracción, agua embalsada y pilotes de Ito-Matsui (D28 a D42)",
        "",
        "Quince modelos en `cases_f3g/`: embalse al pie y en el talud (D28, D29), cara vertical con embalse (D30), presa con "
        "embalse (D31), grieta seca, llena y automática (D32 a D35), y combinados: embalse y grieta llena (D36), presa con "
        "grieta automática (D37), sismo con embalse y grieta (D38) y arcilla no drenada (D39); y tres filas de pilotes de "
        "Ito-Matsui (E15i) en el talud de Cai y Ugai: φ = 0 (D40), c-φ con la fuerza en el cruce y tope de corte (D41) y bajo "
        "el agua (D42). Cada uno en búsqueda y en su círculo fijo, con Bishop y Spencer, con los criterios de E9b. La sonda de "
        "cada capacidad es V047a: el embalse de 2 m al pie (X21-P01) y la grieta de 2 m llena al 25 % (X21-W025); para "
        "`lateral_pressure`, la fila X22-V013c con un pilote de Ito-Matsui. Se acepta si Bishop da la cifra del oráculo a "
        "0,1 %. El check que necesita una capacidad que el motor no tiene queda **pendiente**, nunca falla; el valor de "
        "cSlope se calcula igual y queda como línea base.",
        "",
        "| capacidad | soportada por el motor | detalle |",
        "|---|---|---|",
    ]
    for cap in CAPABILITIES_F3G:
        L.append(f"| {cap} | {'sí' if probe[cap]['supported'] else 'no'} | {probe[cap]['detail'] or '—'} |")
    L += [
        "",
        f"**OK {s['OK']}/{s['N']}** · explicado {s['explicado']} · FALLA {s['FALLA']} · sin dato {s['sin dato']} · "
        f"pendiente {s['pendiente']}. «Explicado» no cuenta como OK ni como falla: el motor rechaza un círculo fijo que "
        "pasa por debajo del fondo del modelo en menos de 1e-6 (E15f, E15j-7) y no se relaja la tolerancia.",
        "",
        "| caso | método | tipo | ogs | cSlope | Δ% | veredicto |",
        "|---|---|---|---:|---:|---:|---|",
    ]
    for r in rows:
        L.append("| {cid} | {m} | {k} | {o} | {c} | {d} | {v} |".format(
            cid=r["case_id"], m=r["method"], k=r["kind"], o=_fmt(r["ogs"]["fos"], ".4f"),
            c=_fmt(r["cslope"]["fos"], ".4f"), d=_fmt(r["delta_pct"], "+.2f"), v=r["verdict"]))
    fails = [r for r in rows if r["verdict"] not in PASS_VERDICTS and r["verdict"] not in EXPLAINED_VERDICTS
             and r["verdict"] != VERDICT_PENDING]
    explained = [r for r in rows if r["verdict"] in EXPLAINED_VERDICTS]
    L += ["", "### Fallos y datos faltantes de v0.5", ""]
    if not fails:
        L.append("Ninguno.")
    for r in fails:
        L.append(f"- {r['case_id']} {r['method']}/{r['kind']}: **{r['verdict']}**. {r['reason']}")
    if explained:
        L += ["", "### Explicados de v0.5", ""]
        for r in explained:
            L.append(f"- {r['case_id']} {r['method']}/{r['kind']}: **{r['verdict']}**. {r['reason']}")
    L.append("")
    return L


# ------------------------------------------------------------------ outputs

def _fmt(v, spec: str) -> str:
    return "—" if v is None else format(v, spec)


def _verdict_row(search: dict, fixed: dict) -> str:
    """Row verdict: OK only if both checks pass; FALLA beats sin dato; names what failed."""
    failed = [(name, c["verdict"]) for name, c in (("búsqueda", search), ("fija", fixed))
              if c["verdict"] not in PASS_VERDICTS]
    if not failed:
        return next((c["verdict"] for c in (search, fixed) if c["verdict"] != VERDICT_OK), VERDICT_OK)
    label = "FALLA" if any(v == "FALLA" for _, v in failed) else "sin dato"
    return label + " (" + ", ".join(name for name, _ in failed) + ")"


def _warnings_cell(sr: dict, fx: dict) -> str:
    """Non-informative ogs warnings of the two checks of a row, per check; '—' when there are none."""
    parts = []
    for name, c in (("búsqueda", sr), ("fija", fx)):
        warnings = non_informative_warnings(c["ogs"]["warnings"])
        if warnings:
            parts.append(f"{name}: {', '.join(warnings)}")
    return " · ".join(parts) if parts else "—"


def write_markdown(path: str, cases: list[dict], checks: list[dict], summary: dict, meta: dict,
                   f3_lines: list[str] | None = None, f3r_lines: list[str] | None = None,
                   f3g_lines: list[str] | None = None) -> None:
    by_key = {(c["case_id"], c["method"], c["kind"]): c for c in checks}
    L: list[str] = []
    L.append("# Batería diferencial: ogs vs cSlope 0.1.0 (W9)")
    L.append("")
    L.append(f"Generado: {meta['generated_at']} · casos: {len(cases)} · checks: {len(checks)} "
             f"(búsqueda + superficie fija, bishop y spencer)")
    L.append("")
    L.append("## Motores")
    L.append("")
    L.append(f"- **ogs**: `{meta['ogs']['binary']}` · versión: {meta['ogs']['version'] or '—'}")
    L.append(f"- **cSlope**: {meta['cslope']['package']} · motor {meta['cslope']['engine_build']} · "
             f"esquema {meta['cslope']['schema_version']} · Python {meta['python']}")
    L.append("")
    L.append("## Criterio (E9b, briefs/00_CONTRATOS.md §4.4.6)")
    L.append("")
    L.append("- **Búsqueda**: `FS_ogs ≤ FS_cSlope · 1,01`, con el mismo método, número de dovelas y rangos. "
             "Un FS de ogs menor es más exhaustivo y se acepta.")
    L.append("- **Superficie fija**: `|FS_ogs − FS_cSlope| / FS_cSlope ≤ 0,5 %`, con el mismo círculo.")
    L.append("- **Concordancia (W9)**: si ogs declara la superficie fija sin solución (`not_converged` o `invalid`) "
             "y cSlope también (`EngineError` o `converged: false`), el veredicto es "
             "`OK (concordancia: ambos sin solución)`. Si solo uno de los dos la declara, es `FALLA`.")
    L.append("- Un resultado de cSlope con `converged: false` (el par Fm/Ff más cercano, no una raíz; X6) es un "
             "oráculo sin solución, igual que un `EngineError`, y nunca es un valor de referencia: su `minFOS` "
             "figura en la tabla pero no se compara.")
    L.append("- El veredicto no detiene la batería: el exit code es 0 aunque haya fallos.")
    L.append("")
    L.append("## Resumen")
    L.append("")
    s, f = summary["search"], summary["fixed"]
    L.append(f"**búsqueda OK {s['OK']}/{s['N']}** · **fija OK {f['OK']}/{f['N']}**")
    L.append("")
    L.append("| criterio | OK | de ellos, ambos sin solución | FALLA | sin dato |")
    L.append("|---|---:|---:|---:|---:|")
    L.append(f"| búsqueda | {s['OK']} | {s['ambos_sin_solucion']} | {s['FALLA']} | {s['sin dato']} |")
    L.append(f"| fija | {f['OK']} | {f['ambos_sin_solucion']} | {f['FALLA']} | {f['sin dato']} |")
    L.append("")
    L.append(f"Tiempo total: ogs {summary['ogs_seconds']} s · cSlope {summary['cslope_seconds']} s.")
    L.append("")
    L.append("## Tabla de línea base")
    L.append("")
    L.append("| caso | método | búsqueda ogs | búsqueda cSlope | Δ% búsqueda | fija ogs | fija cSlope | Δ% fija "
             "| avisos ogs (no informativos) | veredicto |")
    L.append("|---|---|---:|---:|---:|---:|---:|---:|---|---|")
    for case in cases:
        for method in METHODS:
            sr = by_key[(case["id"], method, "search")]
            fx = by_key[(case["id"], method, "fixed")]
            L.append("| {cid} {title} | {m} | {so} | {sc} | {sd} | {fo} | {fc} | {fd} | {w} | {v} |".format(
                cid=case["id"], title=case["title"], m=method,
                so=_fmt(sr["ogs"]["fos"], ".4f"), sc=_fmt(sr["cslope"]["fos"], ".4f"),
                sd=_fmt(sr["delta_pct"], "+.2f"),
                fo=_fmt(fx["ogs"]["fos"], ".4f"), fc=_fmt(fx["cslope"]["fos"], ".4f"),
                fd=_fmt(fx["delta_pct"], "+.2f"),
                w=_warnings_cell(sr, fx),
                v=_verdict_row(sr, fx)))
    L.append("")
    L.append("Δ% = (FS_ogs − FS_cSlope) / FS_cSlope · 100. El veredicto de la fila combina las dos comprobaciones.")
    L.append("Avisos de ogs: se listan por comprobación los códigos que no son informativos "
             "(`negative_effective_normal`, `truncated_mass` y `negative_lambda` son notas informativas). "
             "`—` significa que no hay avisos no informativos.")
    L.append("")
    n_warned = sum(1 for c in checks if non_informative_warnings(c["ogs"]["warnings"]))
    L.append(f"Checks de ogs con avisos no informativos: {n_warned} de {len(checks)}.")
    L.append("")
    fails = [c for c in checks if c["verdict"] not in PASS_VERDICTS]
    L.append("## Fallos y motivos")
    L.append("")
    if not fails:
        L.append("Ninguno.")
    for c in fails:
        L.append(f"- {c['case_id']} {c['method']}/{c['kind']}: **{c['verdict']}**. {c['reason']}")
    L.append("")
    L.append("## Tiempos por check")
    L.append("")
    L.append("| caso | método | tipo | ogs s | cSlope s |")
    L.append("|---|---|---|---:|---:|")
    for c in checks:
        L.append(f"| {c['case_id']} | {c['method']} | {c['kind']} | {c['ogs']['seconds']:.3f} | "
                 f"{c['cslope']['seconds']:.3f} |")
    L.append("")
    notes = sorted({(c["case_id"], n) for c in checks for n in c["notes"]})
    if notes:
        L.append("## Notas de conversión")
        L.append("")
        for cid, n in notes:
            L.append(f"- {cid}: {n}")
        L.append("")
    errs = sorted({f"{c['case_id']} {c['method']}/{c['kind']} {engine}: {err}"
                   for c in checks for engine, err in (("ogs", c["ogs"]["error"]),
                                                       ("cSlope", c["cslope"]["error"]))
                   if err})
    if errs:
        L.append("## Errores y rechazos de motor")
        L.append("")
        for e in errs:
            L.append(f"- {e}")
        L.append("")
    if f3_lines:
        L.extend(f3_lines)
    if f3r_lines:
        L.extend(f3r_lines)
    if f3g_lines:
        L.extend(f3g_lines)
    L.append("## Reproducir")
    L.append("")
    L.append("```")
    L.append('export TMPDIR="$(mktemp -d)"')
    L.append("uv run --python 3.13 --no-project --with cslope==0.1.0 --with shapely \\")
    L.append("  python verification/differential/run.py --ogs PATH_BINARIO_OGS")
    L.append("```")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(L) + "\n")


F3B_DIR = os.path.join(HERE, "cases_f3b")
HB_PRODUCT_MAX_REL = 0.001    # F6.8: producto contra el prototipo de la envolvente completa, ≤ 0,1 %
VERDICT_F68 = "OK (F6.8: envolvente completa)"
VERDICT_E16T = "explicado (E16t)"
# Search where cSlope's critical circle is inadmissible for ogs (contract §4.2): some m_α < min_m_alpha gives `Invalid`
# ("m_alpha"), while cSlope keeps it with its own `steep-entry-tension` warning (an unreliable FS, by cSlope's account).
# ogs' minimum is then over a smaller admissible set and may be above cSlope's. Explained with the measured circle, not
# relaxed: any other search above cSlope·1,01 stays a failure.
VERDICT_MALPHA = "explicado (§4.2: m_α)"
# E16z (R15A-09): the m_α explanation holds only while the search stays near cSlope; above this factor it is a FALLA,
# so a regression of the search on a steep bank cannot hide under "explicado". The measured case is +1,785 %.
MALPHA_MAX_FACTOR = 1.05
PASS_VERDICTS_F3B = PASS_VERDICTS + (VERDICT_F68, VERDICT_E16T, VERDICT_MALPHA)
F3B_EXPLAINED_VERDICTS = (VERDICT_E16T, VERDICT_MALPHA)


def f3b_reference(name: str) -> dict:
    """cases_f3b/prototype.json or oracle.json, keyed by (id, method, kind)."""
    with open(os.path.join(F3B_DIR, name), encoding="utf-8") as fh:
        return {(r["id"], r["method"], r["kind"]): r for r in json.load(fh)["rows"]}


def f3b_evaluate(case: dict, method: str, kind: str, ogs: dict, cs: dict, proto: dict | None) -> tuple[str, str]:
    """Verdict of a F3B check.

    Hoek-Brown on a fixed circle (F6.8, E16q): cSlope takes the tangent of σ3 = 0 for every σ′n ≤ sn(0); the product uses
    the complete envelope, which is conservative where slices are in low confinement (up to -3 % in SB). The product is
    therefore gated against the independent prototype of the complete envelope at 0,1 %, and against cSlope at 0,5 %
    unless the prototype itself differs from cSlope by more than that (`OK (F6.8…)`). The other rows keep E9b.

    SB with Spencer on its fixed circle (E16t): the rule of cSlope has no root for λ, so cSlope is not a reference. The
    product has one; it is reported against the prototype without a gate (F6.8) and the verdict is `explicado (E16t)`.
    """
    plain = evaluate(kind, ogs, cs)
    if ogs["error"] or kind != "fixed" or proto is None or proto.get("product") is None:
        return plain
    ogs_ok = not ogs["error"] and ogs["status"] in (None, "converged") and ogs["fos"] is not None
    gap = abs(ogs["fos"] - proto["product"]) / proto["product"] if ogs_ok else None
    if cslope_declares_no_solution(cs) and method in ("spencer", "morgenstern_price"):
        if not ogs_ok:
            return "FALLA", f"ogs sin solución (status {ogs['status']}) donde el prototipo de F6.8 converge"
        return VERDICT_E16T, (
            f"cSlope no tiene raíz de λ con su regla de bajo confinamiento ({cslope_no_solution_text(cs)}); no es "
            f"referencia. Prototipo de la envolvente completa {proto['product']:.6f}; ogs {ogs['fos']:.6f} "
            f"({gap * 100:+.3f} %, sin gate: F6.8)")
    if not ogs_ok or cs["error"] or cs["fos"] is None or cslope_declares_no_solution(cs):
        return plain
    if gap > HB_PRODUCT_MAX_REL:
        return "FALLA", (f"ogs {ogs['fos']:.6f} difiere {gap * 100:.3f} % del prototipo de la envolvente completa "
                         f"{proto['product']:.6f} (> 0,1 %, F6.8)")
    if plain[0] in PASS_VERDICTS:
        return plain
    return VERDICT_F68, (f"|Δ cSlope| = {abs(ogs['fos'] - cs['fos']) / cs['fos'] * 100:.2f} % > 0,5 %: cSlope usa la tangente "
                         f"de σ3 = 0 en bajo confinamiento; ogs coincide con el prototipo de la envolvente completa "
                         f"{proto['product']:.6f} ({gap * 100:+.3f} %)")


def f3b_malpha_explains(ogs_on_cslope_circle: dict, cslope_warnings: list[str]) -> bool:
    """`True` when ogs declares cSlope's critical circle inadmissible by m_α (§4.2) and cSlope itself flags it with
    `steep-entry-tension`: the search difference is the admissibility rule, not the physics (VERDICT_MALPHA)."""
    return (ogs_on_cslope_circle.get("error") is None
            and ogs_on_cslope_circle.get("status") == "invalid"
            and "m_alpha" in (ogs_on_cslope_circle.get("warnings") or [])
            and any(str(w).startswith("steep-entry-tension") for w in cslope_warnings or []))


def f3b_search_explanation(cs_module, exe: str, case: dict, method: str) -> dict | None:
    """For a failed F3B search: cSlope's critical circle, and ogs on that circle as a fixed surface."""
    try:
        conv = ogs_to_cslope(case["model"], {"method": method, "kind": "search"})
        crit = (cs_module.analyse(conv.document) or {}).get("criticalSurface") or {}
    except Exception as exc:  # the explanation is optional; the failure stands without it
        return {"error": f"{type(exc).__name__}: {exc}"}
    if crit.get("cx") is None or crit.get("radius") is None:
        return None
    circle = {"type": "circle", "xc": crit["cx"], "yc": crit["cy"], "r": crit["radius"]}
    model = copy.deepcopy(case["model"])
    model.setdefault("analysis", {})["surface"] = circle
    ogs_fixed = run_ogs(exe, model, {"method": method, "kind": "fixed"}, OGS_TIMEOUT_S)
    return {"cslope_circle": circle, "ogs_on_cslope_circle": {k: ogs_fixed[k] for k in ("fos", "status", "error",
                                                                                       "warnings")}}


def f3b_check(cs_module, exe: str, case: dict, method: str, kind: str, prototypes: dict) -> dict:
    """Run one F3B differential check and re-judge it with `f3b_evaluate` (and `f3b_malpha_explains` on searches)."""
    row = run_check(cs_module, exe, case, method, kind)
    proto = prototypes.get((case["id"], method, kind))
    row["verdict"], row["reason"] = f3b_evaluate(case, method, kind, row["ogs"], row["cslope"], proto)
    if kind == "search" and row["verdict"] == "FALLA" and row["ogs"]["fos"] is not None:
        explanation = f3b_search_explanation(cs_module, exe, case, method)
        if explanation:
            row["explanation"] = explanation
            cs_fos = row["cslope"]["fos"]
            within = cs_fos is not None and row["ogs"]["fos"] <= MALPHA_MAX_FACTOR * cs_fos     # E16z
            if within and f3b_malpha_explains(explanation.get("ogs_on_cslope_circle") or {}, row["cslope"]["warnings"]):
                c = explanation["cslope_circle"]
                row["verdict"] = VERDICT_MALPHA
                row["reason"] = (f"{row['reason']}; el círculo crítico de cSlope (xc {c['xc']:.4f}, yc {c['yc']:.4f}, "
                                 f"r {c['r']:.4f}) es inadmisible en ogs por m_α < min_m_alpha (§4.2) y cSlope lo marca "
                                 f"con steep-entry-tension; no se relaja el criterio")
    if proto and proto.get("product") is not None:
        row["prototype"] = {"fos": proto["product"], "compat": proto.get("compat"),
                            "source": "F6.8, X28_proto (regla cut), cases_f3b/prototype.json"}
    return row


def summarize_f3b(rows: list[dict]) -> dict:
    """OK counts the plain matches and the F6.8 ones; E16t rows are explained, not matched against cSlope."""
    out = {"OK": sum(1 for r in rows if r["verdict"] in PASS_VERDICTS + (VERDICT_F68,)),
           "explicado": sum(1 for r in rows if r["verdict"] in F3B_EXPLAINED_VERDICTS),
           "FALLA": sum(1 for r in rows if r["verdict"] == "FALLA"),
           "sin dato": sum(1 for r in rows if r["verdict"] == "sin dato"), "N": len(rows)}
    for kind in KINDS:
        out[kind] = sum(1 for r in rows if r["kind"] == kind)
    return out


def f3b_plan(cases: list[dict]) -> list[tuple[dict, str, str]]:
    """F3B comparisons: search for every model and the fixed circle where the model has one (45 checks)."""
    plan = []
    for case in cases:
        model = case["model"]
        kinds = ("search", "fixed") if model["analysis"].get("surface") else ("search",)
        for method in model["analysis"]["methods"]:
            for kind in kinds:
                plan.append((case, method, kind))
    return plan


# ------------------------------------------------------------------ M1 (F8.13): moduladora, curva, Barton-Bandis y junta con escalón
M1_DIR = os.path.join(HERE, "cases_m1")
EXPECTED_CASES_M1 = 18
EXIT_M1_PENDING = 7


def m1_plan(cases: list[dict]) -> list[tuple[dict, str, str]]:
    """M1 comparisons (F8.13): the search of every method of the model and its fixed circle, where the model has one."""
    plan = []
    for case in cases:
        model = case["model"]
        kinds = ("search", "fixed") if model["analysis"].get("surface") else ("search",)
        for method in model["analysis"]["methods"]:
            for kind in kinds:
                plan.append((case, method, kind))
    return plan


def _hold_entries(directory: str = M1_DIR) -> dict:
    path = os.path.join(directory, "hold.json")
    if not os.path.isfile(path):
        return {}
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def load_m1_hold(directory: str = M1_DIR) -> dict[str, str]:
    """Checks of M1 that the engine does not reproduce, retained with their cause (`cases_m1/hold.json`): {"id|method|kind": cause}.
    An entry is the cause text, or an object with ``causa`` (the text) and ``tension`` (E18q §2 quater, see below)."""
    return {k: (v["causa"] if isinstance(v, dict) else v) for k, v in _hold_entries(directory).items()}


def load_m1_hold_tension(directory: str = M1_DIR) -> dict[str, dict]:
    """The retained checks whose cause is the tension rule of E18q §2: {"id|method|kind": {material, sigma, resist, tau}}.
    Only those entries are accepted on the cause's figures (``m1_medicion.tension_cause_matches``)."""
    return {k: v["tension"] for k, v in _hold_entries(directory).items() if isinstance(v, dict) and "tension" in v}


def m1_key(row: dict) -> str:
    return f"{row['case_id']}|{row['method']}|{row['kind']}"


def m1_held_ok(row: dict, hold_tension: dict[str, dict]) -> bool:
    """A check listed in hold.json is retained only when its cause is the recorded one (E18q §2 quater). A check whose
    entry names the tension rule is held only with that tension cause, to its figures, and with the FS of ogs inside the
    criterion of the check against cSlope's FS (search: ogs ≤ 1,01·cSlope; fixed: |Δ| ≤ 0,5 %): the reference is
    inconclusive, the ogs FS is still watched. The others (BB-02, E18l §4b) are held by their entry and their oracle test."""
    spec = hold_tension.get(m1_key(row))
    if spec is None:
        return True
    if not m1_medicion.tension_cause_matches((row.get("m1") or {}).get("tension"), spec):
        return False
    verdict, _ = evaluate(row["kind"], row["ogs"], row["cslope"])
    return verdict in PASS_VERDICTS


def m1_unretained_failures(rows: list[dict], hold: dict[str, str]) -> list[dict]:
    """Rows that do not pass and are not retained: what `--require-m1` fails on. A retained row that passes is reported, not failed."""
    return [r for r in rows if r["verdict"] not in PASS_VERDICTS and not (r.get("held") and m1_key(r) in hold)]


def load_m1_cases(directory: str = M1_DIR) -> list[dict]:
    """The M1 models (`cases_m1/*.ogs.json`), as cases with id, title and model."""
    cases = []
    for path in sorted(glob.glob(os.path.join(directory, "*.ogs.json"))):
        with open(path, encoding="utf-8") as fh:
            model = json.load(fh)
        cases.append({"id": model["meta"]["id"], "title": model["meta"]["title"], "model": model,
                      "path": os.path.relpath(path, start=os.getcwd())})
    return cases


def m1_enabled(args: argparse.Namespace) -> bool:
    """M1 runs on request: option, require variant or OGS_DIFFERENTIAL_M1=1 (like F3B)."""
    return bool(args.include_m1 or args.require_m1 or os.environ.get("OGS_DIFFERENTIAL_M1") == "1")


def summarize_m1(rows: list[dict]) -> dict:
    out = {"OK": sum(1 for r in rows if r["verdict"] in PASS_VERDICTS),
           "FALLA": sum(1 for r in rows if r["verdict"] == "FALLA"),
           "sin dato": sum(1 for r in rows if r["verdict"] == "sin dato"), "N": len(rows),
           "retenidos": sum(1 for r in rows if r["verdict"] not in PASS_VERDICTS and r.get("held"))}
    for kind in KINDS:
        out[kind] = sum(1 for r in rows if r["kind"] == kind)
    return out


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--ogs", default=DEFAULT_OGS, help="binario ogs (ogs analyze <modelo>)")
    ap.add_argument("--cases", default=os.path.join(HERE, "cases"), help="directorio con *.ogs.json")
    ap.add_argument("--out", default=HERE, help="directorio de REPORT.md y report.json")
    ap.add_argument("--cases-f3", default=CASES_F3_DIR, help="directorio con los modelos v0.3 (D15-D23)")
    ap.add_argument("--cases-f3r", default=CASES_F3R_DIR, help="directorio con los modelos v0.4 (D24-D27)")
    ap.add_argument("--cases-f3g", default=CASES_F3G_DIR, help="directorio con los modelos v0.5 (D28-D39)")
    ap.add_argument("--require-f3g", action="store_true",
                    help=f"salir con código {EXIT_F3G_PENDING} si algún check de v0.5 (grieta y agua embalsada) queda "
                         "pendiente, falla o no tiene dato (para la integración)")
    ap.add_argument("--require-f3r", action="store_true",
                    help=f"salir con código {EXIT_F3R_PENDING} si algún check de v0.4 (refuerzos) queda pendiente, "
                         "falla o no tiene dato (para la integración)")
    ap.add_argument("--require-f3", action="store_true",
                    help=f"salir con código {EXIT_F3_PENDING} si algún check de la Fase 3a queda pendiente, "
                         "falla o no tiene dato (para la integración)")
    ap.add_argument("--include-f3b", action="store_true", help="ejecutar la batería F3B (Hoek-Brown, SHANSEP y no circular, formato v0.6); sin esta opción se omite (opcional desde B1); también la activa OGS_DIFFERENTIAL_F3B=1")
    ap.add_argument("--require-f3b", action="store_true", help="activar F3B y fallar si algún check no pasa")
    ap.add_argument("--include-m1", action="store_true", help="ejecutar la batería M1 (moduladora, curva, Barton-Bandis y junta con escalón, formato v0.8); sin esta opción se omite; también la activa OGS_DIFFERENTIAL_M1=1")
    ap.add_argument("--require-m1", action="store_true", help=f"activar M1 y salir con código {EXIT_M1_PENDING} si algún check no pasa")
    return ap.parse_args(argv)


def f3b_enabled(args: argparse.Namespace) -> bool:
    """F3B runs only on request: option, require variant or OGS_DIFFERENTIAL_F3B=1 (opt-in since B1)."""
    return bool(args.include_f3b or args.require_f3b or os.environ.get("OGS_DIFFERENTIAL_F3B") == "1")


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    exe = args.ogs if os.path.isfile(args.ogs) else shutil.which(args.ogs)
    if not exe or not os.path.isfile(exe):
        print(f"error: binario ogs no encontrado: {args.ogs}", file=sys.stderr)
        return 1
    try:
        import cslope as cs_module
    except ImportError as exc:
        print(f"error: cslope no importable ({exc}); ejecutar con uv --with cslope==0.1.0", file=sys.stderr)
        return 1

    cases = load_cases(args.cases)
    if len(cases) != EXPECTED_CASES:
        print(f"error: se esperaban {EXPECTED_CASES} casos y hay {len(cases)}", file=sys.stderr)
        return 1

    checks = []
    for case in cases:
        for method in METHODS:
            for kind in KINDS:
                checks.append(run_check(cs_module, exe, case, method, kind))
        print(f"{case['id']} listo", flush=True)
    summary = summarize(checks)

    # Phase 3a block: after the one above, which it does not touch
    f3_cases = load_f3_cases(args.cases_f3) if os.path.isdir(args.cases_f3) else []
    f3_rows: list[dict] = []
    probe: dict = {}
    if f3_cases:
        if len(f3_cases) != EXPECTED_CASES_F3:
            print(f"error: se esperaban {EXPECTED_CASES_F3} modelos v0.3 y hay {len(f3_cases)}", file=sys.stderr)
            return 1
        probe = probe_capabilities(exe)
        for case, method, kind, caps in f3_plan(cases, f3_cases):
            f3_rows.append(run_f3_check(cs_module, exe, case, method, kind, caps, probe))
        print(f"fase 3a: {summarize_f3(f3_rows)}", flush=True)

    # v0.4 block (reinforcements): after the two above, which it does not touch
    f3r_cases = load_f3r_cases(args.cases_f3r) if os.path.isdir(args.cases_f3r) else []
    f3r_rows: list[dict] = []
    f3r_probe: dict = {}
    if f3r_cases:
        if len(f3r_cases) != EXPECTED_CASES_F3R:
            print(f"error: se esperaban {EXPECTED_CASES_F3R} modelos v0.4 y hay {len(f3r_cases)}", file=sys.stderr)
            return 1
        f3r_probe = probe_f3r(exe)
        for case, method, kind, caps in f3r_plan(f3r_cases):
            f3r_rows.append(run_f3_check(cs_module, exe, case, method, kind,
                                         [c for c in caps], f3r_probe, prepare=f3r_model))
        print(f"v0.4: {summarize_f3(f3r_rows)}", flush=True)

    # v0.5 block (tension crack and ponded water): after the three above, which it does not touch
    f3g_cases = load_f3g_cases(args.cases_f3g) if os.path.isdir(args.cases_f3g) else []
    f3g_rows: list[dict] = []
    f3g_probe: dict = {}
    if f3g_cases:
        if len(f3g_cases) != EXPECTED_CASES_F3G:
            print(f"error: se esperaban {EXPECTED_CASES_F3G} modelos v0.5 y hay {len(f3g_cases)}", file=sys.stderr)
            return 1
        f3g_probe = probe_f3g(exe)
        for case, method, kind, caps in f3g_plan(f3g_cases):
            f3g_rows.append(run_f3_check(cs_module, exe, case, method, kind, [c for c in caps], f3g_probe,
                                         prepare=f3g_model))
        print(f"v0.5: {summarize_f3(f3g_rows)}", flush=True)

    f3b_cases: list[dict] = []
    f3b_rows: list[dict] = []
    if f3b_enabled(args):
        paths = sorted(glob.glob(os.path.join(HERE, "cases_f3b", "*.ogs.json")))
        if len(paths) != 12:
            print(f"error: se esperaban 12 modelos F3B y hay {len(paths)}", file=sys.stderr)
            return 1
        for path in paths:
            with open(path, encoding="utf-8") as fh:
                model = json.load(fh)
            case = {"id": model["meta"]["id"], "title": model["meta"]["title"], "model": model,
                    "path": os.path.relpath(path, start=os.getcwd())}
            f3b_cases.append(case)
        prototypes = f3b_reference("prototype.json")
        for case, method, kind in f3b_plan(f3b_cases):
            f3b_rows.append(f3b_check(cs_module, exe, case, method, kind, prototypes))
            print(f"{case['id']} {method} {kind} listo (F3B)", flush=True)
        print(f"F3B: {summarize_f3b(f3b_rows)}", flush=True)

    # M1 block (F8.13): after the ones above, which it does not touch
    m1_cases: list[dict] = []
    m1_rows: list[dict] = []
    if m1_enabled(args):
        m1_cases = load_m1_cases()
        if len(m1_cases) != EXPECTED_CASES_M1:
            print(f"error: se esperaban {EXPECTED_CASES_M1} modelos M1 y hay {len(m1_cases)}", file=sys.stderr)
            return 1
        m1_hold = load_m1_hold()
        m1_hold_tension = load_m1_hold_tension()
        for case, method, kind in m1_plan(m1_cases):
            row = run_check(cs_module, exe, case, method, kind, m1=True)
            if m1_key(row) in m1_hold and m1_held_ok(row, m1_hold_tension):
                row["held"] = m1_hold[m1_key(row)]
            m1_rows.append(row)
            print(f"{case['id']} {method} {kind} listo (M1)", flush=True)
        print(f"M1: {summarize_m1(m1_rows)}", flush=True)

    ogs_version = next((c["ogs"]["engine"] for c in checks if c["ogs"]["engine"]), None)
    meta = {
        "generated_at": _dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "ogs": {"binary": exe, "version": ogs_version},
        "cslope": {"package": f"cslope {cs_module.__version__}", "engine_build": cs_module.ENGINE_BUILD,
                   "schema_version": cs_module.SCHEMA_VERSION},
        "python": platform.python_version(),
    }
    os.makedirs(args.out, exist_ok=True)
    report = {
        "report_version": REPORT_VERSION,
        "generated_at": meta["generated_at"],
        "criteria": {"search_max_rel": SEARCH_MAX_REL, "fixed_max_rel": FIXED_MAX_REL,
                     "source": "briefs/00_CONTRATOS.md §4.4.6 (E9b)"},
        "engines": {**meta, "platform": platform.platform()},
        "cases": [{"id": c["id"], "title": c["title"], "path": c["path"]} for c in cases],
        "summary": summary,
        "checks": checks,
    }
    if f3_cases:
        report["f3"] = {
            "criteria": {"fixed_max_rel": FIXED_MAX_REL, "search_max_rel": SEARCH_MAX_REL,
                         "source": "briefs/02_CONTRATOS_FASE3.md F3.8"},
            "capabilities": probe,
            "cases": [{"id": c["id"], "title": c["title"], "path": c["path"]} for c in f3_cases],
            "summary": summarize_f3(f3_rows),
            "checks": f3_rows,
        }
    if f3r_cases:
        report["f3r"] = {
            "criteria": {"fixed_max_rel": FIXED_MAX_REL, "probe_max_rel": build_cases.PROBE_F3R_TOLERANCE,
                         "source": "briefs/03_CONTRATOS_REFUERZOS.md F4.12"},
            "capabilities": f3r_probe,
            "cases": [{"id": c["id"], "title": c["title"], "path": c["path"]} for c in f3r_cases],
            "summary": summarize_f3(f3r_rows),
            "checks": f3r_rows,
        }
    if f3g_cases:
        report["f3g"] = {
            "criteria": {"fixed_max_rel": FIXED_MAX_REL, "search_max_rel": SEARCH_MAX_REL,
                         "probe_max_rel": build_cases.PROBE_F3G_TOLERANCE,
                         "source": "briefs/04_CONTRATOS_GRIETA_AGUA.md F5.6"},
            "capabilities": f3g_probe,
            "cases": [{"id": c["id"], "title": c["title"], "path": c["path"]} for c in f3g_cases],
            "summary": summarize_f3(f3g_rows),
            "checks": f3g_rows,
        }
    if f3b_cases:
        report["f3b"] = {"criteria": {"fixed_max_rel": FIXED_MAX_REL, "search_max_rel": SEARCH_MAX_REL,
                                      "source": "F6.8, F6.10, F6.12; diferencias de envolvente indicadas en notes"},
                         "cases": [{"id": c["id"], "title": c["title"], "path": c["path"]} for c in f3b_cases],
                         "summary": summarize_f3b(f3b_rows), "checks": f3b_rows}
    if m1_cases:
        report["m1"] = {"criteria": {"fixed_max_rel": FIXED_MAX_REL, "search_max_rel": SEARCH_MAX_REL,
                                     "source": "briefs/07_CONTRATOS_M1.md F8.13 (E9b)"},
                        "cases": [{"id": c["id"], "title": c["title"], "path": c["path"]} for c in m1_cases],
                        "summary": summarize_m1(m1_rows), "checks": m1_rows}
    with open(os.path.join(args.out, "report.json"), "w", encoding="utf-8") as fh:
        json.dump(report, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    write_markdown(os.path.join(args.out, "REPORT.md"), cases, checks, summary, meta,
                   f3_markdown(cases, f3_cases, f3_rows, probe) if f3_cases else None,
                   f3r_markdown(f3r_rows, f3r_probe) if f3r_cases else None,
                   f3g_markdown(f3g_rows, f3g_probe) if f3g_cases else None)

    if f3b_cases:
        with open(os.path.join(args.out, "REPORT.md"), "a", encoding="utf-8") as fh:
            fh.write("\n## F3B: Hoek-Brown, SHANSEP y búsqueda no circular\n\n")
            f3b_summary = summarize_f3b(f3b_rows)
            fh.write(f"**OK {f3b_summary['OK']}/{f3b_summary['N']}** · explicado {f3b_summary['explicado']} · "
                     f"FALLA {f3b_summary['FALLA']} · sin dato {f3b_summary['sin dato']}\n\n")
            fh.write("| Caso | Método | Tipo | OGS | cSlope | Prototipo F6.8 | Veredicto | Motivo |\n"
                     "|---|---|---|---:|---:|---:|---|---|\n")
            for row in f3b_rows:
                proto = (row.get("prototype") or {}).get("fos")
                fh.write(f"| {row['case_id']} | {row['method']} | {row['kind']} | {row['ogs']['fos']} | "
                         f"{row['cslope']['fos']} | {proto if proto is not None else ''} | {row['verdict']} | "
                         f"{row['reason']} |\n")
    if m1_cases:
        with open(os.path.join(args.out, "REPORT.md"), "a", encoding="utf-8") as fh:
            fh.write("\n## M1: moduladora, curva, Barton-Bandis y junta con escalón\n\n")
            m1_summary = summarize_m1(m1_rows)
            fh.write(f"**OK {m1_summary['OK']}/{m1_summary['N']}** · FALLA {m1_summary['FALLA']} (retenidos {m1_summary['retenidos']}, con su causa en `cases_m1/hold.json`) · sin dato {m1_summary['sin dato']}\n\n")
            fh.write("| Caso | Método | Tipo | OGS | cSlope | Δ % | Veredicto | Motivo |\n|---|---|---|---:|---:|---:|---|---|\n")
            for row in m1_rows:
                fh.write(f"| {row['case_id']} | {row['method']} | {row['kind']} | {row['ogs']['fos']} | {row['cslope']['fos']} | "
                         f"{row['delta_pct']} | {row['verdict']}{' (retenido)' if row.get('held') and row['verdict'] not in PASS_VERDICTS else ''} | {row['reason']} |\n")
    print(f"búsqueda OK {summary['search']['OK']}/{summary['search']['N']}")
    print(f"fija OK {summary['fixed']['OK']}/{summary['fixed']['N']}")
    print(f"wrote {os.path.join(args.out, 'REPORT.md')} and report.json")
    if args.require_f3b and (not f3b_rows or any(row["verdict"] not in PASS_VERDICTS_F3B for row in f3b_rows)):
        print("--require-f3b: hay checks F3B con fallo o sin dato", file=sys.stderr)
        return 6
    if args.require_m1:
        held = [m1_key(r) for r in m1_rows if r["verdict"] not in PASS_VERDICTS and r.get("held")]
        if held:
            print(f"M1: {len(held)} checks retenidos con su causa (cases_m1/hold.json): {', '.join(held)}", flush=True)
        if not m1_rows or m1_unretained_failures(m1_rows, load_m1_hold()):
            print("--require-m1: hay checks M1 con fallo o sin dato que no están retenidos", file=sys.stderr)
            return EXIT_M1_PENDING
    if args.require_f3 and f3_rows and summarize_f3(f3_rows)["OK"] != len(f3_rows):
        print("--require-f3: hay checks de la Fase 3a pendientes, con fallo o sin dato", file=sys.stderr)
        return EXIT_F3_PENDING
    if args.require_f3r and f3r_rows and summarize_f3(f3r_rows)["OK"] != len(f3r_rows):
        print("--require-f3r: hay checks de v0.4 pendientes, con fallo o sin dato", file=sys.stderr)
        return EXIT_F3R_PENDING
    if args.require_f3g and f3g_rows and summarize_f3(f3g_rows)["OK"] + summarize_f3(f3g_rows)["explicado"] != len(f3g_rows):
        print("--require-f3g: hay checks de v0.5 pendientes, con fallo o sin dato", file=sys.stderr)
        return EXIT_F3G_PENDING
    return 0


if __name__ == "__main__":
    sys.exit(main())
