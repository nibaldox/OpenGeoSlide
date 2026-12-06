"""Coordinador: el desembalse del ejemplo del USACE (EM 1110-2-1902, ap. G, figs. G-5 y G-6, dominio público) en tres
oráculos, como evidencia de la enmienda E20b de `briefs/10_CONTRATOS_AG.md`.

- cSlope `0f07e7a` ejecutado: el WASM versionado de su checkout (el oráculo de M2, `docs/m2/contrato/c2/oraculo/`),
  vía `coord_probe_rd_wasm.mjs`.
- La rueda `cslope 0.1.0`, para mostrar su envolvente de Kc = 1 sin cos φ′ (+7,9 %).
- Las cifras del prototipo X57 (`X57_filas/_resumen.json`), con la misma geometría del EM.

La definición se arma aquí desde el EM (no desde ningún `.sli`): terreno (0, 0)-(222, 74)-(312, 110)-(380, 110) ft;
γ = 135 pcf, c′ = 0, φ′ = 30°, cR = 1200 psf, φR = 16°; agua antes El. 103 y después El. 24; círculo (169,5; 210,0),
R = 209,9 ft (el de Slide2 #96).

Uso: ORACLE_SRC=<checkout de cSlope en 0f07e7a> python docs/ag/prototipos/X57/coord_probe_rd.py
Resultado registrado (5-dic-2026), Bishop: WASM n = 12 / 40 / 100 → 1,44000 / 1,43379 / 1,43318; M-P constante n = 40
→ 1,43687; rueda 0.1.0 n = 40 → 1,54714.
"""
import json
import os
import subprocess
import sys

import cslope

HERE = os.path.dirname(os.path.abspath(__file__))
FT, PCF, PSF = 0.3048, 0.157087, 0.0478803


def usace_definition() -> dict:
    pts = [[0, 0], [222, 74], [312, 110], [380, 110]]
    outline = [[round(x * FT, 4), round(y * FT, 4)] for x, y in pts] + [[round(380 * FT, 4), 0.0], [0.0, 0.0]]
    mat = {"name": "soil1", "model": {"kind": "mohr-coulomb", "unitWeight": round(135 * PCF, 4), "cohesion": 0.0,
                                      "frictionAngle": 30.0,
                                      "drawdownStrength": {"cohesion": round(1200 * PSF, 4), "frictionAngle": 16.0}}}
    level = lambda y: [[0.0, round(y * FT, 4)], [round(380 * FT, 4), round(y * FT, 4)]]  # noqa: E731
    return {"coordinates": outline, "materials": [mat], "materialBoundaries": [],
            "regionAssignments": [{"point": [round(150 * FT, 4), round(20 * FT, 4)], "materialName": "soil1"}],
            "waterTable": {"mode": "custom", "value": level(24.0), "followBoundary": False},
            "rapidDrawdown": {"waterBefore": level(103.0)},
            "customSearchPlanes": [{"cx": round(169.5 * FT, 4), "cy": round(210.0 * FT, 4), "radius": round(209.9 * FT, 4)}],
            "customPlanesOnly": True}


definition = usace_definition()
tmp = os.path.join(os.environ.get("TMPDIR", "/tmp"), "ag_e20b_usace_definition.json")
json.dump(definition, open(tmp, "w"))

wasm = subprocess.run(["node", os.path.join(HERE, "coord_probe_rd_wasm.mjs"), tmp], capture_output=True, text=True,
                      env={**os.environ}, timeout=300)
print("== cSlope 0f07e7a (WASM ejecutado)")
print(wasm.stdout.strip() or wasm.stderr.strip())

print("== rueda cslope 0.1.0")
for n in (40,):
    o = {"method": "Bishop", "slices": n, "searchMethod": "circular", "compositeSurfaces": False, "tolerance": 1e-5,
         "maxIterations": 500, "iterations": 1000, "refinedIterations": 500}
    r = cslope.analyse({"format": "cslope-analysis", "formatVersion": 1, "definition": definition, "options": o})
    print(f"Bishop n={n}: {r['minFOS']:.5f}")

res = json.load(open(os.path.join(HERE, "X57_filas", "_resumen.json"), encoding="utf-8"))
print("== prototipo X57 (tabla del USACE, El. 103; n pedido → dovelas del motor)")
for row in res.get("usace_tabla", []) if isinstance(res.get("usace_tabla"), list) else []:
    print(json.dumps(row, ensure_ascii=False)[:200])
if isinstance(res.get("usace_tabla"), dict):
    for k, v in res["usace_tabla"].items():
        print(k, json.dumps(v, ensure_ascii=False)[:200])
sys.exit(wasm.returncode)
