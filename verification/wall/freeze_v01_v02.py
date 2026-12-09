#!/usr/bin/env python3
"""Congela el informe, el CSV y el error de cada `.ogw.json` 0.1 y 0.2 del repositorio (contrato MB3, §0.3).

Uso: python3 verification/wall/freeze_v01_v02.py --ogs <binario> [--out crates/ogs-wall/tests/data/mb3_frozen_v01_v02.json]

El binario es el de la base del bloque MB3: `ag-integracion` en `be9d5be3`. La prueba
`crates/ogs-wall/tests/mb3_frozen_v01_v02.rs` exige que `design_json` y `csv::output_csv` den hoy **el mismo texto,
byte a byte**. Así, generalizar el motor para la 0.3 no puede mover la 0.1 ni la 0.2, ni en 1 ULP.

Solo usa la biblioteca estándar. Las rutas del fixture son relativas a la raíz del repositorio.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]


def run(ogs: str, path: pathlib.Path, *extra: str) -> tuple[str | None, str | None]:
    # Bytes sin traducir: el CSV es RFC 4180 (CRLF) y text=True lo convertiría en LF.
    r = subprocess.run([ogs, "wall", str(path), *extra], capture_output=True, timeout=600)
    stdout, stderr = r.stdout.decode("utf-8"), r.stderr.decode("utf-8")
    if r.returncode == 0:
        out = stdout
        # El informe JSON sale con println!; el CSV, con print! (sin salto final extra).
        return (out[:-1] if not extra and out.endswith("\n") else out), None
    err = stderr
    if err.startswith("ogs: "):
        err = err[len("ogs: "):]
    return None, err.rstrip("\n")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ogs", required=True)
    ap.add_argument("--out", default=str(ROOT / "crates/ogs-wall/tests/data/mb3_frozen_v01_v02.json"))
    a = ap.parse_args(argv)
    files = subprocess.run(["git", "ls-files", "*.ogw.json"], cwd=ROOT, capture_output=True, text=True,
                           check=True).stdout.split()
    cases = {}
    for rel in sorted(files):
        doc = json.loads((ROOT / rel).read_text(encoding="utf-8"))
        if doc.get("version") not in ("0.1", "0.2"):
            continue
        report, error = run(a.ogs, ROOT / rel)
        csv, csv_error = run(a.ogs, ROOT / rel, "--csv")
        cases[rel] = {"report": report, "error": error, "csv": csv, "csv_error": csv_error}
    pathlib.Path(a.out).write_text(json.dumps(cases, ensure_ascii=False, indent=1, sort_keys=True) + "\n",
                                   encoding="utf-8")
    ok = sum(1 for c in cases.values() if c["report"] is not None)
    print(f"{len(cases)} documentos 0.1/0.2 congelados ({ok} con informe, {len(cases) - ok} con error)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
