#!/usr/bin/env python3
"""Arnés de verificación probabilística (M2, formato v0.9): corre `ogs analyze` sobre cada caso de `verification/prob/cases/`
y aplica sus criterios (`criteria.py`, E19a.7). Escribe `REPORT.md` y `report.json` en `--out`.

    python3 verification/prob/run.py --ogs <binario ogs> [--cases DIR] [--out DIR] [--only SUBCADENA,...] [--jobs N]

- Sin el motor nuevo falla limpio: con el CLI v0.7.0 (que no lee `"version": "0.9"`) imprime «el motor no admite version 0.9 (...)»,
  escribe el `REPORT.md` con ese diagnóstico y termina con código 2, sin traza.
- En los casos Monte Carlo y LHS agrega `store_samples: true` al modelo (el SE de β sale de las muestras del motor, como en
  `m2_rows.rs`); el resto del documento no cambia.
- `HOLD.json` (opcional, en `--cases/..`): `{"<id del caso>": {"criterion": "...", "cause": "..."}}` retiene un check con su causa
  (falla esperada: no cuenta; si pasa, la retención sobra y cuenta como falla).
- Código de salida: 0 si todo check vinculante pasa; 1 si alguno falla; 2 si el motor no puede correr v0.9 o no hay casos.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import copy
import glob
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
import criteria  # noqa: E402

TIMEOUT_S = 900
VERSION_PROBE = "el motor no admite version 0.9"


def load_cases(cases_dir: str, only: list[str]) -> list[dict]:
    out = []
    for p in sorted(glob.glob(os.path.join(cases_dir, "*.json"))):
        with open(p) as f:
            c = json.load(f)
        if "id" not in c or "model" not in c or "checks" not in c:
            raise ValueError(f"{os.path.basename(p)}: el caso no trae id, model y checks")
        if only and not any(o in c["id"] for o in only):
            continue
        out.append(c)
    return out


def load_refs(cases: list[dict]) -> dict[str, dict]:
    refs: dict[str, dict] = {}
    for c in cases:
        for k in c["checks"]:
            path = k.get("reference")
            if path and path not in refs:
                with open(os.path.join(REPO, path)) as f:
                    refs[path] = json.load(f)
    return refs


def tmp_dir() -> str:
    return os.environ.get("TMPDIR") or tempfile.gettempdir()


def run_ogs(ogs: str, model: dict) -> tuple[int, str, str]:
    fd, path = tempfile.mkstemp(suffix=".ogs.json", dir=tmp_dir())
    try:
        with os.fdopen(fd, "w") as f:
            json.dump(model, f)
        p = subprocess.run([ogs, "analyze", path], capture_output=True, text=True, timeout=TIMEOUT_S)
        return p.returncode, p.stdout, p.stderr.strip() or p.stdout.strip()[:500]
    finally:
        os.remove(path)


def engine_version(ogs: str) -> str:
    try:
        p = subprocess.run([ogs, "--version"], capture_output=True, text=True, timeout=30)
        return (p.stdout or p.stderr).strip()
    except (OSError, subprocess.SubprocessError) as e:
        return f"desconocida ({e})"


def probe_v09(ogs: str, case: dict) -> str | None:
    """None si el motor lee `"version": "0.9"`; si no, su mensaje. Se prueba con el modelo del primer caso sin el bloque (una sola
    evaluación determinista, barata): el motor v0.7.0 lo rechaza por la versión, y así el diagnóstico es ese y no el del campo
    `probabilistic` que cualquier motor anterior a v0.9 también rechazaría."""
    m = copy.deepcopy(case["model"])
    m["analysis"].pop("probabilistic", None)
    rc, out, err = run_ogs(ogs, m)
    if rc != 0:
        return err
    try:
        json.loads(out)
    except ValueError:
        return "salida no JSON"
    return None


def run_case(ogs: str, case: dict, refs: dict[str, dict], hold: dict) -> dict:
    model = copy.deepcopy(case["model"])
    rel = model["analysis"]["probabilistic"]["reliability"]
    sampled = rel["method"] != "taylor"
    if sampled:
        rel["store_samples"] = True
    t0 = time.perf_counter()
    rc, out, err = run_ogs(ogs, model)
    dt = time.perf_counter() - t0
    if rc != 0:
        results = [{"criterion": k["criterion"], "method": k["method"], "quantity": k.get("quantity"),
                    "binding": bool(k.get("binding", True)), "status": "fail", "value": None, "expected": None,
                    "detail": f"el motor falló: {err[:300]}"} for k in case["checks"]]
    else:
        try:
            report = json.loads(out).get("probabilistic") or {}
            results = criteria.evaluate_case(case, report, refs)
        except Exception as e:  # noqa: BLE001 - un caso con salida ilegible no detiene el resto
            results = [{"criterion": k["criterion"], "method": k["method"], "quantity": k.get("quantity"),
                        "binding": bool(k.get("binding", True)), "status": "fail", "value": None, "expected": None,
                        "detail": f"salida ilegible: {e}"} for k in case["checks"]]
    held = hold.get(case["id"])
    if held:
        for r in results:
            if r["criterion"] == held.get("criterion", r["criterion"]):
                if r["status"] == "fail":
                    r["status"], r["detail"] = "held", f"retenido: {held['cause']} ({r['detail']})"
                else:
                    r["status"], r["detail"] = "fail", f"XPASS: la retención «{held['cause']}» sobra, quítela de HOLD.json"
    return {"id": case["id"], "title": case["title"], "seconds": round(dt, 2), "results": results}


def verdict(r: dict) -> str:
    if r["status"] == "pass":
        return "pasa"
    if r["status"] == "held":
        return "retenido"
    return "FALLA" if r["binding"] else "informativo (no cumple)"


def fmt(v) -> str:
    if v is None:
        return "—"
    if isinstance(v, list):
        return "[" + ", ".join(f"{x:.5g}" for x in v) + "]"
    return f"{v:.6g}" if isinstance(v, (int, float)) else str(v)


def write_report(out_dir: str, header: list[str], runs: list[dict], summary: dict) -> None:
    lines = ["# Verificación probabilística (M2, v0.9)", "", *header, ""]
    if runs:
        lines += [
            f"Casos: **{summary['cases']}**; checks: **{summary['checks']}** (vinculantes **{summary['binding']}**: "
            f"pasan **{summary['binding_pass']}**, fallan **{summary['binding_fail']}**, retenidos **{summary['held']}**; "
            f"informativos **{summary['info']}**: cumplen **{summary['info_pass']}**).",
            "",
            "| caso | criterio | método | cantidad | vinculante | resultado | valor | referencia | detalle |",
            "|---|---|---|---|---|---|---|---|---|",
        ]
        for run in runs:
            for r in run["results"]:
                lines.append(f"| {run['id']} | {r['criterion']} | {r['method']} | {r.get('quantity') or '—'} | "
                             f"{'sí' if r['binding'] else 'no'} | {verdict(r)} | {fmt(r['value'])} | {fmt(r['expected'])} | {r['detail']} |")
        lines.append("")
    with open(os.path.join(out_dir, "REPORT.md"), "w") as f:
        f.write("\n".join(lines))
    with open(os.path.join(out_dir, "report.json"), "w") as f:
        json.dump({"summary": summary, "header": header, "cases": runs}, f, indent=1, ensure_ascii=False)
        f.write("\n")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--ogs", default=os.environ.get("OGS_BIN"), help="binario ogs (por omisión $OGS_BIN)")
    ap.add_argument("--cases", default=os.path.join(HERE, "cases"))
    ap.add_argument("--out", default=HERE)
    ap.add_argument("--only", default="", help="subcadenas de id de caso, separadas por coma")
    ap.add_argument("--jobs", type=int, default=2)
    a = ap.parse_args()
    if not a.ogs or not os.path.isfile(a.ogs):
        print("falta --ogs <binario ogs> (o $OGS_BIN)", file=sys.stderr)
        return 2
    only = [s for s in a.only.split(",") if s]
    try:
        cases = load_cases(a.cases, only)
    except (OSError, ValueError) as e:
        print(f"casos ilegibles: {e}", file=sys.stderr)
        return 2
    if not cases:
        print("no hay casos que correr", file=sys.stderr)
        return 2
    os.makedirs(a.out, exist_ok=True)
    version = engine_version(a.ogs)
    header = [f"Motor: `{os.path.basename(a.ogs)}` ({version})."]
    problem = probe_v09(a.ogs, cases[0])
    if problem is not None:
        msg = f"{VERSION_PROBE} ({problem})"
        header += [f"**{msg}.** No se corrió ningún caso: este arnés necesita un `ogs` con el bloque `analysis.probabilistic`."]
        write_report(a.out, header, [], {})
        print(msg, file=sys.stderr)
        return 2
    refs = load_refs(cases)
    hold_path = os.path.join(os.path.dirname(os.path.abspath(a.cases)), "HOLD.json")
    hold = json.load(open(hold_path)) if os.path.exists(hold_path) else {}
    with cf.ThreadPoolExecutor(max_workers=max(1, a.jobs)) as ex:
        runs = list(ex.map(lambda c: run_case(a.ogs, c, refs, hold), cases))
    results = [r for run in runs for r in run["results"]]
    binding = [r for r in results if r["binding"]]
    summary = {
        "cases": len(runs),
        "checks": len(results),
        "binding": len(binding),
        "binding_pass": sum(r["status"] == "pass" for r in binding),
        "binding_fail": sum(r["status"] == "fail" for r in binding),
        "held": sum(r["status"] == "held" for r in results),
        "info": len(results) - len(binding),
        "info_pass": sum(r["status"] == "pass" for r in results if not r["binding"]),
    }
    write_report(a.out, header, runs, summary)
    print(f"{summary['cases']} casos, {summary['checks']} checks: vinculantes {summary['binding_pass']}/{summary['binding']} pasan, "
          f"{summary['held']} retenidos; informativos {summary['info_pass']}/{summary['info']} cumplen")
    return 1 if summary["binding_fail"] else 0


if __name__ == "__main__":
    sys.exit(main())
