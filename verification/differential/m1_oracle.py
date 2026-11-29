#!/usr/bin/env python3
"""Cifras de cSlope 0.1.0 para la batería M1: escribe `cases_m1/oracle.json` (y, con `--circles`, `cases_m1/circles.json`).

Cada check del plan (`run.m1_plan`) se convierte con `ogs_to_cslope` y se corre con `cslope.analyse` (vía `run_cslope`). Un check
que cSlope no resuelve (EngineError o `converged: false`) no es cifra de referencia: va a `no_solution` con su causa. No necesita ogs.

    # 1. los círculos fijos: el crítico de Bishop de cSlope sobre cada modelo (sin superficie fija en los modelos)
    env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with cslope==0.1.0 --with shapely \\
      python verification/differential/m1_oracle.py --circles
    python verification/differential/build_m1.py            # reescribe cases_m1/*.ogs.json con los círculos
    # 2. las cifras
    ... python verification/differential/m1_oracle.py       # reescribe cases_m1/oracle.json
    ... python verification/differential/m1_oracle.py --check   # reproduce oracle.json y falla si algo cambia (sin escribir)
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / "harness"), str(HERE)]

import build_m1  # noqa: E402
import cslope  # noqa: E402
from to_cslope import ogs_to_cslope  # noqa: E402

spec = importlib.util.spec_from_file_location("differential_run", HERE / "run.py")
run = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run)

ORACLE = HERE / "cases_m1" / "oracle.json"
CIRCLES = HERE / "cases_m1" / "circles.json"


def cases() -> list[dict]:
    return [{"id": m["meta"]["id"], "title": m["meta"]["title"], "model": m} for m in build_m1.models()]


def critical_circle(model: dict) -> tuple[float, float, float]:
    """The critical circle of cSlope's Bishop search on the model, without rounding."""
    doc = ogs_to_cslope(model, {"method": "bishop", "kind": "search"}).document
    crit = cslope.analyse(doc)["criticalSurface"]
    return crit["cx"], crit["cy"], crit["radius"]


def write_circles() -> int:
    circles = {m["meta"]["id"]: list(critical_circle(m)) for m in build_m1.models()}
    CIRCLES.write_text(json.dumps(circles, indent=2) + "\n", encoding="utf-8")
    print(f"{len(circles)} círculos")
    return 0


def build_oracle() -> dict:
    """Rows: the cSlope FS of each check in its reference representation (E18o §1). A row has the field
    ``representacion`` only when it is R− ("R−"); without it the row is R+, as before E18o. A check with no reference
    (no solution, or «referencia no concluyente») goes to ``no_solution`` with its cause, except a check retained for
    its tension cause (E18q §2 quater, hold.json): its row keeps cSlope's FS, as the retained checks of E18l §4b do."""
    rows, no_solution = [], []
    hold_tension = run.load_m1_hold_tension()
    for case, method, kind in run.m1_plan(cases()):
        check = {"method": method, "kind": kind}
        ref = run.m1_medicion.reference(case["model"], check, lambda doc: run.run_cslope(cslope, doc))
        result = ref["cs"]
        key = {"id": case["id"], "method": method, "kind": kind}
        retained = run.m1_medicion.tension_cause_matches(ref["tension"], hold_tension[f"{case['id']}|{method}|{kind}"]) \
            if f"{case['id']}|{method}|{kind}" in hold_tension else False
        if ref["reason"] and result["fos"] is not None and not retained:
            no_solution.append({**key, "status": "referencia no concluyente", "reason": ref["reason"]})
        elif run.cslope_declares_no_solution(result):
            no_solution.append({**key, "status": result["status"], "reason": run.cslope_no_solution_text(result)})
        else:
            row = {**key, "fos": result["fos"], "converged": True}
            if ref["representation"] == "R−":
                row["representacion"] = "R−"
            rows.append(row)
    return {"source": f"cslope {cslope.__version__} mediante ogs_to_cslope", "fixed_max_rel": run.FIXED_MAX_REL,
            "search_max_rel": run.SEARCH_MAX_REL, "no_solution": no_solution, "rows": rows}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--circles", action="store_true", help="escribe cases_m1/circles.json y termina")
    ap.add_argument("--check", action="store_true", help="reproduce oracle.json sin escribir y falla si difiere")
    args = ap.parse_args()
    if args.circles:
        return write_circles()
    data = build_oracle()
    text = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    if args.check:
        same = ORACLE.read_text(encoding="utf-8") == text
        print("oracle.json se reproduce sin diferencias" if same else "oracle.json DIFIERE de la corrida")
        return 0 if same else 1
    ORACLE.write_text(text, encoding="utf-8")
    print(f"{len(data['rows'])} filas con FS, {len(data['no_solution'])} sin solución")
    return 0


if __name__ == "__main__":
    sys.exit(main())
