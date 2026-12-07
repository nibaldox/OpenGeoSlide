#!/usr/bin/env python3
"""cSlope 0.1.0 figures for the mining battery of AG (F10.11, leg 3): writes `cases_ag/oracle.json`.

Every check of the plan (`build_ag.plan`: each model, each method, search and fixed circle) is converted with `ogs_to_cslope`
(v0.10: lines per material, `dry`, Hu `auto`, B̄) and run with `cslope.analyse` through `run_cslope`. A check that cSlope does not
solve is not a reference figure: it goes to `no_solution` with its cause, as in the runner. No ogs is needed.

    $VENV/bin/python verification/differential/ag_oracle.py             # writes cases_ag/oracle.json
    $VENV/bin/python verification/differential/ag_oracle.py --circles   # prints the CIRCLES of build_ag.py

`--circles` runs the cSlope search with Bishop on each model without a circle and prints the critical circle, rounded to 6
decimals, to paste in `build_ag.CIRCLES`.  The venv is any with cslope==0.1.0 and shapely (see harness/README.md).
"""
from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / "harness"), str(HERE)]

import build_ag  # noqa: E402
import cslope  # noqa: E402
from to_cslope import ogs_to_cslope  # noqa: E402

spec = importlib.util.spec_from_file_location("differential_run", HERE / "run.py")
run = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run)


def cases() -> list[dict]:
    return [{"id": m["meta"]["id"], "title": m["meta"]["title"], "model": m} for m in build_ag.models()]


def critical_circles() -> dict[str, tuple[float, float, float]]:
    """The circle of the cSlope search with Bishop for each model (without `surface`), rounded to 6 decimals."""
    out = {}
    for model in build_ag.models(circles={}):
        result = run.run_cslope(cslope, ogs_to_cslope(model, {"method": "bishop", "kind": "search"}).document)
        s = result["surface"]
        out[model["meta"]["id"]] = (round(s["xc"], 6), round(s["yc"], 6), round(s["r"], 6))
    return out


def main(argv: list[str]) -> int:
    if "--circles" in argv:
        print("CIRCLES: dict[str, tuple[float, float, float]] = {")
        for key, (xc, yc, r) in critical_circles().items():
            print(f'    "{key}": ({xc!r}, {yc!r}, {r!r}),')
        print("}")
        return 0
    rows, no_solution = [], []
    for case, method, kind in build_ag.plan(cases()):
        result = run.run_cslope(cslope, ogs_to_cslope(case["model"], {"method": method, "kind": kind}).document)
        key = {"id": case["id"], "method": method, "kind": kind}
        if run.cslope_declares_no_solution(result):
            no_solution.append({**key, "status": result["status"], "reason": run.cslope_no_solution_text(result)})
        else:
            rows.append({**key, "fos": result["fos"], "converged": True,
                         "warnings": [w.split(":")[0] for w in result["warnings"]]})
    data = {"source": f"cslope {cslope.__version__} mediante ogs_to_cslope", "fixed_max_rel": run.FIXED_MAX_REL,
            "search_max_rel": run.SEARCH_MAX_REL, "no_solution": no_solution, "rows": rows}
    (build_ag.CASES_DIR / "oracle.json").write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(rows)} filas con FS, {len(no_solution)} sin solución")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
