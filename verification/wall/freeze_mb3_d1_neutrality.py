#!/usr/bin/env python3
"""Congela el informe y el CSV de ~50 documentos 0.3 sin `basal` (MB3-D1, neutralidad de MB3-E6).

Uso: python3 verification/wall/freeze_mb3_d1_neutrality.py --ogs <binario> [--out crates/ogs-wall/tests/data/mb3d_neutrality_base.json]

El binario es el de la integración de MB3 antes de MB3-D1 (A, B y C del muro anclado). La prueba
`crates/ogs-wall/tests/mb3d_neutrality.rs` exige que `design_json` y `csv::output_csv` den hoy **el mismo texto, byte a
byte**, para cada documento: agregar `basal`, `undrained_strength`, `wall.embedment` con `given` y `wall.shear_capacity` no
puede mover el informe de un documento que no los trae.

Los documentos salen de los fixtures de A, de filas (B) y de muro (C) y de los `mb3*.ogw.json` de `tests/data`: se guardan
dentro del fixture (`input`), así que la prueba no depende de otros archivos. Solo biblioteca estándar.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
DATA = ROOT / "crates/ogs-wall/tests/data"
N_A, N_ROWS, N_WALL = 27, 10, 10  # de los fixtures: cada dos de A, los primeros propios de B y los primeros con `structure` de C


def documents() -> dict[str, dict]:
    """`{id: documento}` en un orden fijo."""
    out: dict[str, dict] = {}
    fixture_a = json.loads((DATA / "mb3_proto_fixture.json").read_text(encoding="utf-8"))["cases"]
    for case in fixture_a[::2][:N_A]:
        out[f"A:{case['id']}"] = case["input"]
    rows = json.loads((DATA / "mb3_proto_fixture_rows.json").read_text(encoding="utf-8"))["cases"]
    for case in [c for c in rows if c["tags"]["origin"] != "A"][:N_ROWS]:
        out[f"B:{case['id']}"] = case["input"]
    wall = json.loads((DATA / "mb3_proto_fixture_wall.json").read_text(encoding="utf-8"))["cases"]
    for case in [c for c in wall if c["tags"]["structure"]][:N_WALL]:
        out[f"C:{case['id']}"] = case["input"]
    # Los de A a D (`mb3a_`, `mb3b_`, `mb3bf_`): los `mb3e_*` son los casos de T4 y tres traen `basal` (MB3-OP2: el glob
    # `mb3*` ya no reproducía la base de 53 documentos).
    for path in sorted(DATA.glob("mb3[a-d]*.ogw.json")):
        out[path.name] = json.loads(path.read_text(encoding="utf-8"))
    return out


def run(ogs: str, path: pathlib.Path, *extra: str) -> str:
    # Bytes sin traducir: el CSV es RFC 4180 (CRLF) y text=True lo convertiría en LF.
    r = subprocess.run([ogs, "wall", str(path), *extra], capture_output=True, timeout=600)
    if r.returncode != 0:
        raise SystemExit(f"{path}: {r.stderr.decode('utf-8')}")
    out = r.stdout.decode("utf-8")
    # El informe JSON sale con println!; el CSV, con print! (sin salto final extra).
    return out[:-1] if not extra and out.endswith("\n") else out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ogs", required=True)
    ap.add_argument("--out", default=str(DATA / "mb3d_neutrality_base.json"))
    a = ap.parse_args(argv)
    cases = {}
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp) / "documento.ogw.json"
        for case_id, doc in documents().items():
            assert "basal" not in doc, case_id
            path.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
            cases[case_id] = {"input": doc, "report": run(a.ogs, path), "csv": run(a.ogs, path, "--csv")}
    pathlib.Path(a.out).write_text(json.dumps(cases, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{len(cases)} documentos 0.3 sin basal congelados")
    return 0


if __name__ == "__main__":
    sys.exit(main())
