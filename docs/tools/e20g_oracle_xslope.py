#!/usr/bin/env python3
"""E20g · El oráculo xslope 1.1.0 del G-5 del USACE con `unit_weight_sat ≠ unit_weight` (peso del suelo retenido).

Uso (entorno del oráculo: xslope 1.1.0, numpy y shapely; el binario `ogs` del commit bajo prueba):

    env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python \\
        docs/tools/e20g_oracle_xslope.py --ogs $CARGO_TARGET_DIR/release/ogs [--gamma-sat 140] [--n 12 100 400]

Correspondencia de modelo, la misma que fijó la fila fina de E20b §8 (`docs/ag/contrato/build_filas_ag2.py`,
`xslope_usace`), con una sola entrada distinta: `gamma_sat` del material.

- Geometría del EM 1110-2-1902 (ap. G, fig. G-5), no el `.sli` de Slide2: el polígono `(0, −20) (0, 0) (222, 74)
  (312, 110) (380, 110) (380, −20)`, en pies; círculo `(169,5; 210,0; R)`, con `R = 209,9` (el de la fila fina).
- Material Mohr-Coulomb `γ = 135 pcf`, `γsat = 140 pcf` (o el de `--gamma-sat`), `c′ = 0`, `φ′ = 30°`, con la envolvente
  R de G-5/G-6: `d = c_r·cos φ_r·cos φ′/(1 − sin φ_r)`, `tan ψ = sin φ_r·cos φ′/(1 − sin φ_r)` con `c_r = 1200 psf`,
  `φ_r = 16°` (`kc1_envelope` del prototipo X57).
- `piezo_line` = línea de **antes** (El. 103), `piezo_line2` = línea de **después** (El. 24), `gamma_water = 62,4 pcf`
  (el del modelo; cSlope usa 9,807 kN/m³ por omisión y no es el mismo problema).
- xslope pesa las dovelas con la línea de la etapa 1 en las tres etapas (`slice.py`, «Water table for the gamma/gamma_sat
  weight split»: «rapid drawdown deliberately keys weight to the PRE-drawdown (stage-1) surfaces»), que es la regla de
  E20g §1. Las presiones de poros, el agua embalsada y el empuje cambian de etapa (`u2`, `dloads2`).
- Discretización: `num_slices = n` divisiones (xslope agrega sus propios cortes), `analysis = "single_surface"`, y la
  tolerancia de convergencia de los solvers fijada en 1e-8 (`xslope_tolerance`, como en la fila fina: `run_lem_analysis`
  no pasa tolerancia al solver). Bishop y Spencer (= Morgenstern-Price con función constante).
- Motor: el mismo documento (`docs/ag/contrato/filas_ag2/AG2_usace_oraculo_xslope_bishop_n400.json`) con
  `materials[0].unit_weight_sat` agregado, `slices = n`, `tolerance = 1e-12`, métodos `bishop` y `spencer`.
- **Mismo método en los dos lados (E20i §3).** `spencer` del motor es Morgenstern-Price con función de interslice constante
  (`f = 1`), que es lo que es Spencer; `morgenstern_price` sin `analysis.interslice` usa `half_sine` (E13d), otro método. La
  versión de E20g emparejaba el `spencer` de xslope con el `morgenstern_price` por omisión del motor (`half_sine`) y
  registró como «Spencer» una cifra que era la de ese método. Con `--check-constant` se verifica además que el `spencer` del
  motor y su `morgenstern_price` con `interslice: {function: constant}` dan el mismo FS.

El G-5 publicado usa `γ = γsat` (hipótesis de pesos iguales sobre y bajo el agua, ap. G §G-4): no verifica por sí solo el
caso `γsat ≠ γ`; por eso la fila de E20g se compara contra xslope, y la fila fina de E20b §8 (`γ = γsat`) se repite aquí
como control (`--gamma-sat 135`).

Salida: una tabla por `n` y método con las etapas de xslope y del motor, la desviación relativa del FS final y la de las
etapas 1 y 2, y un bloque JSON reproducible al final.
"""

from __future__ import annotations

import argparse
import contextlib
import functools
import io
import json
import math
import os
import subprocess
import sys
import tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
GW = 62.4                                   # pcf, el `water.unit_weight` del modelo del USACE
USACE_POLY = [(0, -20), (0, 0), (222, 74), (312, 110), (380, 110), (380, -20)]
CIRCLE = (169.5, 210.0, 209.9)              # el de la fila fina de E20b §8 (R de Slide2 #96)
# (method of xslope, method of the engine): Bishop with Bishop and Spencer with Spencer (E20i §3).
METHOD_PAIRS = (("bishop", "bishop"), ("spencer", "spencer"))
XSLOPE_TOL = 1e-8                           # tolerancia de convergencia de los solvers de xslope
ROW = os.path.join(ROOT, "docs", "ag", "contrato", "filas_ag2", "AG2_usace_oraculo_xslope_bishop_n400.json")


def kc1_envelope(c_r: float, phi_r_deg: float, phi_deg: float) -> tuple[float, float]:
    """G-5 y G-6: `d` y `ψ` (grados) de la envolvente de `Kc = 1`, con `cos φ′` como el USACE y xslope."""
    (pr, p) = (math.radians(phi_r_deg), math.radians(phi_deg))
    d = c_r * math.cos(pr) * math.cos(p) / (1.0 - math.sin(pr))
    tan_psi = math.sin(pr) * math.cos(p) / (1.0 - math.sin(pr))
    return d, math.degrees(math.atan(tan_psi))


@contextlib.contextmanager
def xslope_tolerance(tol: float = XSLOPE_TOL):
    """Fija la tolerancia de convergencia de los solvers de xslope mientras corre el análisis (como la fila fina)."""
    import xslope.solve as xs_solve
    saved = {k: getattr(xs_solve, k) for k in ("bishop", "spencer")}
    try:
        for k, f in saved.items():
            setattr(xs_solve, k, functools.partial(f, tol=tol))
        yield
    finally:
        for k, f in saved.items():
            setattr(xs_solve, k, f)


def xslope_usace(n: int, method: str, gamma_sat: float | None) -> dict:
    """xslope 1.1.0 (`advanced.rapid_drawdown`) sobre el G-5 armado desde la geometría del EM, con `gamma_sat`."""
    from shapely.geometry import Polygon
    import xslope.slide2 as s2
    from xslope import search
    d, psi = kc1_envelope(1200.0, 16.0, 30.0)
    mat = s2._blank_material("dam")
    mat.update(gamma=135.0, gamma_sat=gamma_sat, option="mc", c=0.0, phi=30.0, d=d, psi=psi, u="piezo")
    poly = Polygon(USACE_POLY)
    ground, dom = s2.build_ground_surface_from_polygons([{"polygon": poly, "mat_id": 0}])
    lv = lambda y: [[0.0, y], [380.0, y]]  # noqa: E731
    sd = {"template_version": None, "unit_system": "imperial", "time_unit": None, "gamma_water": GW, "tcrack_depth": 0.0,
          "tcrack_water": 0.0, "k_seismic": 0.0, "k_vertical": 0.0, "max_depth": None, "profile_lines": [],
          "polygons": [{"polygon": poly, "mat_id": 0}], "domain_polygon": dom, "ground_surface": ground,
          "tcrack_surface": None, "materials": [mat], "piezo_line": lv(103.0), "piezo_line2": lv(24.0),
          "piezo_phreatic": True, "piezo_phreatic2": True, "circular": True,
          "circles": [{"Xo": CIRCLE[0], "Yo": CIRCLE[1], "R": CIRCLE[2], "Depth": CIRCLE[1] - CIRCLE[2]}], "non_circ": [],
          "dloads": [], "dloads2": [], "reinforce_lines": [], "reinforcement_lines": [], "pile_lines": [], "line_loads": [],
          "seepage_bc": {"specified_heads": [], "specified_fluxes": [], "exit_face": []},
          "seepage_bc2": {"specified_heads": [], "specified_fluxes": [], "exit_face": []}, "has_seepage_bc2": False,
          "mesh": None, "water_loads": "auto"}
    with xslope_tolerance(), contextlib.redirect_stdout(io.StringIO()):
        out = search.run_lem_analysis(sd, method, analysis="single_surface", surface="circular", rapid=True,
                                      num_slices=n, announce=False)
    r = out["results"]
    return {"stages": {"1": r["stage1_FS"], "2": r["stage2_FS"], "3": r["stage3_FS"]}, "fos": r["stage3_FS"],
            "n_drained": int(sum(1 for x in r.get("stage3_drained", []) if x))}


def ogs_usace(n: int, method: str, gamma_sat: float | None, ogs: str, interslice: dict | None = None) -> dict:
    """El motor sobre la fila fina de E20b §8 con `unit_weight_sat` agregado y `slices = n`."""
    with open(ROW, encoding="utf-8") as fh:
        doc = json.load(fh)["model"]
    doc["analysis"]["methods"] = [method]
    doc["analysis"]["slices"] = n
    doc["analysis"]["tolerance"] = 1e-12
    if interslice is not None:
        doc["analysis"]["interslice"] = interslice
    if gamma_sat is None:
        doc["materials"][0].pop("unit_weight_sat", None)
    else:
        doc["materials"][0]["unit_weight_sat"] = gamma_sat
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "g5.ogs.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(doc, fh)
        proc = subprocess.run([ogs, "analyze", path], capture_output=True, text=True, timeout=600)
    if proc.returncode != 0:
        raise SystemExit(f"ogs salió con {proc.returncode}: {proc.stderr.strip()[:500]}")
    res = json.loads(proc.stdout)["results"][0]
    if res["status"] != "converged":
        raise SystemExit(f"ogs no convergió: {res['status']}")
    block = res["rapid_drawdown"]
    return {"stages": {str(s["stage"]): s["fos"] for s in block["stages"]}, "fos": block["fos_final"],
            "n_drained": block["drained_slices"], "n_slices": len(res["slices"])}


def rel(a: float | None, b: float) -> float | None:
    return None if a is None else (a - b) / abs(b)


def main() -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("--ogs", default=os.path.join(ROOT, "target", "release", "ogs"))
    ap.add_argument("--gamma-sat", type=float, nargs="+", default=[140.0],
                    help="γsat del material en pcf (135 = el control de la fila fina de E20b §8)")
    ap.add_argument("--n", type=int, nargs="+", default=[12, 100, 400])
    ap.add_argument("--check-constant", action="store_true",
                    help="verifica que `spencer` del motor = `morgenstern_price` con interslice constante, y muestra la cifra de "
                         "`morgenstern_price` por omisión (half_sine) como otro método")
    ap.add_argument("--json", action="store_true", help="solo el bloque JSON")
    args = ap.parse_args()
    import xslope
    out = {"xslope": xslope.__version__, "gamma": 135.0, "gamma_w": GW, "circle": CIRCLE, "tolerance": XSLOPE_TOL,
           "rows": []}
    for gamma_sat in args.gamma_sat:
        for n in args.n:
            # E20i §3: the same method on both sides. `spencer` of the engine is Morgenstern-Price with a constant function of
            # interslice (f = 1), which is what Spencer is; `morgenstern_price` without `interslice` is `half_sine` (E13d), a
            # different method that is not compared with the Spencer of xslope.
            for method, ogs_method in METHOD_PAIRS:
                xs = xslope_usace(n, method, gamma_sat)
                og = ogs_usace(n, ogs_method, gamma_sat, args.ogs)
                row = {"gamma_sat": gamma_sat, "n": n, "method": method,
                       "xslope": {k: (round(v, 6) if isinstance(v, float) else v) for k, v in xs.items() if k != "stages"}
                       | {"stages": {k: round(v, 6) for k, v in xs["stages"].items()}},
                       "ogs": {k: (round(v, 6) if isinstance(v, float) else v) for k, v in og.items() if k != "stages"}
                       | {"stages": {k: round(v, 6) for k, v in og["stages"].items()}},
                       "dev_fos": rel(og["fos"], xs["fos"]),
                       "dev_stage1": rel(og["stages"]["1"], xs["stages"]["1"]),
                       "dev_stage2": rel(og["stages"]["2"], xs["stages"]["2"])}
                if args.check_constant and method == "spencer":
                    const = ogs_usace(n, "morgenstern_price", gamma_sat, args.ogs, {"function": "constant"})
                    half = ogs_usace(n, "morgenstern_price", gamma_sat, args.ogs)
                    row["ogs_mp_constant_fos"] = const["fos"]
                    row["ogs_mp_half_sine_fos"] = half["fos"]
                    row["spencer_equals_mp_constant"] = abs(const["fos"] - og["fos"]) <= 1e-9 * abs(og["fos"])
                out["rows"].append(row)
                if not args.json:
                    print(f"γsat = {gamma_sat:g} pcf, n = {n}, {method}:")
                    print(f"  xslope {xslope.__version__}: F₁ {xs['stages']['1']:.6f}  F₂ {xs['stages']['2']:.6f}  "
                          f"F₃ {xs['stages']['3']:.6f}  (drenadas {xs['n_drained']})")
                    print(f"  ogs:              F₁ {og['stages']['1']:.6f}  F₂ {og['stages']['2']:.6f}  "
                          f"F₃ {og['stages']['3']:.6f}  (drenadas {og['n_drained']}, dovelas {og['n_slices']})")
                    print(f"  desviación del motor respecto de xslope: FS final {row['dev_fos']:+.2e}, "
                          f"etapa 1 {row['dev_stage1']:+.2e}, etapa 2 {row['dev_stage2']:+.2e}")
                    if "ogs_mp_constant_fos" in row:
                        print(f"  motor: Spencer {og['fos']:.6f}, M-P constante {row['ogs_mp_constant_fos']:.6f} "
                              f"(iguales: {row['spencer_equals_mp_constant']}), M-P half_sine {row['ogs_mp_half_sine_fos']:.6f} "
                              f"(otro método)")
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
