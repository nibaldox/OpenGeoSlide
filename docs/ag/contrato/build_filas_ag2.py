#!/usr/bin/env python3
"""AG-C · generador determinista de las filas de aceptación de AG-2 (desembalse rápido, enmienda E20b).

Hermano de `build_filas.py` (AG-1). Contrato: `briefs/10_CONTRATOS_AG.md`, E20b §1-§8 y F10.11 (puertas `prototype` y
`bound`). Escribe, junto a este archivo:

    filas_ag2/<id>.json   una fila por archivo (forma de F10.11)
    filas_ag2/INDEX.json  lista ordenada de {id, gate, capability}
    filas_ag2/base_ok.json  FS estático del CLI del candidato con `rapid_drawdown`, `drawdown` y los campos v0.10 quitados
    drawdown_unidades.json  cifras exactas de G-5 a G-12 y de la envolvente de 1970 (pruebas de unidad del motor)

El README del directorio (`README.md`) lo escribe `build_filas.py`, que incluye la tabla de AG-2 con las secciones de
este módulo; el `--check` de aquel cubre también estos archivos.

Uso (entorno del oráculo: cslope 0.1.0, xslope 1.1.0, scipy, shapely, numpy; node para el WASM):

    env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python docs/ag/contrato/build_filas_ag2.py [--check] [--no-candidate]

Entorno (ninguna ruta se escribe en los archivos generados): `TMPDIR`; `ORACLE_SRC` (checkout de cSlope en 0f07e7a; por
omisión `$TMPDIR/cslope-src`) con su WASM versionado; `NODE` (por omisión `node`); `OGS_CANDIDATE` (CLI del candidato).

Wrapper de X57 (no se copia ni se edita): `X57_lib`, `X57_em_tables`, `X57_cases` y `X57_run` se importan por ruta, con
`TMPDIR` apuntando a un directorio privado (el `mkdtemp` de X57_lib no ensucia el scratch) y `OGS` = el CLI del candidato.
"""
from __future__ import annotations

import argparse
import atexit
import contextlib
import copy
import functools
import hashlib
import importlib.util
import json
import math
import os
import shutil
import subprocess
import sys
import time
from collections import Counter

sys.dont_write_bytecode = True

HERE = os.path.dirname(os.path.abspath(__file__))
if "build_filas" not in sys.modules:
    _sp = importlib.util.spec_from_file_location("build_filas", os.path.join(HERE, "build_filas.py"))
    _m = importlib.util.module_from_spec(_sp)
    sys.modules["build_filas"] = _m
    _sp.loader.exec_module(_m)
BF = sys.modules["build_filas"]

REPO = BF.REPO
X57_DIR = os.path.join(REPO, "docs", "ag", "prototipos", "X57")
OUT_DIR = HERE
ROWS_DIR = os.path.join(HERE, "filas_ag2")
rnd, clean, dumps, rel = BF.rnd, BF.clean, BF.dumps, BF.rel


# ------------------------------------------------------------------------------------------------ wrapper de X57
def _import_x57():
    work = os.path.join(BF.WORKDIR, "x57")
    os.makedirs(work, exist_ok=True)
    os.environ["TMPDIR"] = work
    saved = list(sys.path)
    mods = {}
    try:
        for name in ("X57_lib", "X57_em_tables", "X57_cases", "X57_run"):
            spec = importlib.util.spec_from_file_location(name, os.path.join(X57_DIR, name + ".py"))
            mod = importlib.util.module_from_spec(spec)
            sys.modules[name] = mod
            spec.loader.exec_module(mod)
            mods[name] = mod
    finally:
        os.environ["TMPDIR"] = BF.REAL_TMP
        sys.path[:] = saved
    mods["X57_lib"].OGS = BF.L.CLI
    atexit.register(shutil.rmtree, mods["X57_lib"]._work, True)
    return mods["X57_lib"], mods["X57_cases"], mods["X57_run"]


L57, C57, R57 = _import_x57()

# ------------------------------------------------------------------------------------------------ constantes
TOL = 1e-12      # filas de prototipo, identidad, cota y diagnóstico: el motor converge a la raíz
TOL_ORACLE = 1e-5  # filas de oráculo: el mismo ajuste que las cifras de referencia del WASM
GW = 62.4
EM_SRC = "USACE EM 1110-2-1902 (2003), ap. G (ejemplo de las figs. G-5 a G-13)"
CS_VERSION_WASM = {"program": "cslope", "source": "0f07e7a"}
BBAR_CASES = {
    "100": dict(h1=0.0, circle=C57.CIRCLE_100, pub=1.212, pub_m=1.20, ver="V069b", line_static=[[0, 0], [300, 100], [373, 100]], xs=(0, 300, 373)),
    "101": dict(h1=50.0, circle=C57.CIRCLE_101, pub=1.417, pub_m=1.41, ver="V070", line_static=[[0, 50], [150, 50], [300, 100], [373, 100]], xs=(0, 150, 300, 373)),
}
X57_CMP: list[tuple[str, str, float, float, int]] = []   # (fila, cifra, mía, X57, decimales de X57)
ROWS: dict[str, dict] = {}
FLAGGED: list[tuple[str, str]] = []


def cmp57(rid, what, mine, theirs, decimals):
    X57_CMP.append((rid, what, float(mine), float(theirs), decimals))


def x57_json(name):
    with open(os.path.join(X57_DIR, "X57_filas", name), encoding="utf-8") as f:
        return json.load(f)


_RES = None


def resumen():
    global _RES
    if _RES is None:
        _RES = x57_json("_resumen.json")
    return _RES


def usace_tab(n, pool, r=210.0):
    for o in resumen()["usace_tabla"]:
        if o["n_req"] == n and o["pool_before"] == pool and abs(o["circle"][2] - r) < 1e-9:
            return o
    raise KeyError((n, pool, r))


# ------------------------------------------------------------------------------------------------ modelos v0.10
def line(y, xs=(0, 380)):
    return [[x, y] for x in xs]


def interp(ln, x):
    for (x0, y0), (x1, y1) in zip(ln, ln[1:]):
        if x0 <= x <= x1:
            return y0 if x1 == x0 else y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return ln[0][1] if x < ln[0][0] else ln[-1][1]


def validate_rd(m):
    """Reglas de E20b §1 que un generador puede comprobar."""
    assert m["version"] == "0.10"
    a, w = m["analysis"], m["water"]
    rd = a.get("rapid_drawdown")
    dd = [x for x in m["materials"] if x.get("drawdown")]
    for ln in ([w["piezometric_line"]] + ([rd["piezometric_line_before"]] if rd else [])):
        assert len(ln) >= 2 and all(ln[i][0] < ln[i + 1][0] for i in range(len(ln) - 1)), "línea inválida"
    if rd:
        assert rd["method"] in ("duncan_3_stage", "usace_2_stage", "bbar")
        xs = sorted({p[0] for p in rd["piezometric_line_before"]} | {p[0] for p in w["piezometric_line"]})
        assert all(interp(rd["piezometric_line_before"], x) >= interp(w["piezometric_line"], x) for x in xs), "línea de antes bajo la de después"
        assert all(k not in a for k in ("tension_crack", "seismic", "probabilistic")) and not m.get("reinforcements")
        assert "janbu_simplified" not in a["methods"] and "janbu_corrected" not in a["methods"]
        if rd["method"] == "bbar":
            assert not dd and any(x.get("bbar") is not None for x in m["materials"])
    else:
        assert not dd
    for x in dd:
        assert x["model"] == "mohr_coulomb" and x["drawdown"]["c_r"] >= 0 and 0 <= x["drawdown"]["phi_r"] < 90
        assert not any(x.get(k) is not None for k in ("piezometric", "pore_grid", "ru", "hu"))
    if "surface" in a:
        assert a["surface"]["type"] == "circle"


def rd_model(rid, title, notes, *, method, before, after, n, circle, tol=TOL, methods=("bishop",), drawdown=(1200.0, 16.0), phi=30.0,
             interslice=None, static=False):
    """Modelo del ejemplo del USACE (EM, figs. G-5 y G-6) en pies, pcf y psf. `static`: sin `rapid_drawdown` ni `drawdown`."""
    mat = {"id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0, "cohesion": 0.0, "friction_angle": phi}
    if drawdown and not static:
        mat["drawdown"] = {"c_r": drawdown[0], "phi_r": drawdown[1]}
    an = {"methods": list(methods), "slices": n, "tolerance": tol, "max_iterations": 500, "min_m_alpha": 0.2,
          "surface": {"type": "circle", "xc": circle[0], "yc": circle[1], "r": circle[2]}}
    if interslice:
        an["interslice"] = {"function": interslice}
    if not static:
        an["rapid_drawdown"] = {"method": method, "piezometric_line_before": copy.deepcopy(before)}
    m = {"format": "opengeoslide", "version": "0.10", "meta": {"id": rid, "title": title, "notes": notes}, "units": "imperial",
         "materials": [mat], "regions": [{"material": "dam", "polygon": copy.deepcopy(C57.USACE_POLY)}],
         "water": {"unit_weight": GW, "piezometric_line": copy.deepcopy(after)}, "slope": {"direction": "auto"}, "analysis": an}
    validate_rd(m)
    return m


def morgenstern_model(rid, title, notes, case, *, n=25, tol=TOL, static=False):
    c = BBAR_CASES[case]
    mat = copy.deepcopy(C57.MORG_MAT[0])
    if not static:
        mat["bbar"] = 1.0
    xs = c["xs"]
    after = [[x, c["h1"]] for x in xs]
    an = {"methods": ["bishop"], "slices": n, "tolerance": tol, "max_iterations": 500, "min_m_alpha": 0.2,
          "surface": {"type": "circle", "xc": c["circle"][0], "yc": c["circle"][1], "r": c["circle"][2]}}
    if static:
        pz = copy.deepcopy(c["line_static"])
    else:
        pz = after
        an["rapid_drawdown"] = {"method": "bbar", "piezometric_line_before": [[x, 100.0] for x in xs]}
    m = {"format": "opengeoslide", "version": "0.10", "meta": {"id": rid, "title": title, "notes": notes}, "units": "imperial",
         "materials": [mat], "regions": [{"material": "soil", "polygon": copy.deepcopy(C57.MORG_POLY)}],
         "water": {"unit_weight": GW, "piezometric_line": pz}, "slope": {"direction": "auto"}, "analysis": an}
    validate_rd(m)
    return m


def to09(m10, water_line=None):
    """Modelo v0.9 para el CLI del candidato: sin `rapid_drawdown`, `drawdown` ni `bbar`; con la línea pedida (por omisión la de después)."""
    m = copy.deepcopy(m10)
    m["version"] = "0.9"
    m["analysis"].pop("rapid_drawdown", None)
    for mat in m["materials"]:
        mat.pop("drawdown", None)
        mat.pop("bbar", None)
    if water_line is not None:
        m["water"]["piezometric_line"] = copy.deepcopy(water_line)
    return m


def stage_docs(m10):
    rd = m10["analysis"]["rapid_drawdown"]
    return to09(m10, rd["piezometric_line_before"]), to09(m10)


def env_of(m10):
    return [(x["drawdown"]["c_r"], x["drawdown"]["phi_r"]) if x.get("drawdown") else None for x in m10["materials"]]


def bishop_of(m10):
    a = m10["analysis"]
    return L57.BishopSolver(a["tolerance"], a["max_iterations"], a["min_m_alpha"])


def cli_fos(m09, method="bishop"):
    sl, res = L57.cli_slices(m09, method)
    return res


def slices_pair(m10):
    b, a = stage_docs(m10)
    sb, rb = L57.cli_slices(b)
    sa, ra = L57.cli_slices(a)
    assert rb["status"] == "converged" and ra["status"] == "converged" and len(sb) == len(sa)
    return sb, sa


def proto_rd(m10, solvers=None, kind=None):
    """Prototipo X57 del desembalse del modelo v0.10 (DWW o 1970, con Bishop salvo `solvers`)."""
    sb, sa = slices_pair(m10)
    kind = kind or {"duncan_3_stage": "dww", "usace_2_stage": "ace1970"}[m10["analysis"]["rapid_drawdown"]["method"]]
    sv = bishop_of(m10)
    r = L57.rapid_drawdown(sb, sa, env_of(m10), kind, solvers=solvers or (sv, sv, sv))
    r["_n"] = len(sa)
    return r


def proto_bbar(m10):
    a = m10["analysis"]
    rd = a["rapid_drawdown"]
    h0 = {p[1] for p in rd["piezometric_line_before"]}
    h1 = {p[1] for p in m10["water"]["piezometric_line"]}
    assert len(h0) == 1 and len(h1) == 1, "el prototipo de B̄ solo trata niveles planos"
    sl, res = L57.cli_slices(to09(m10))
    assert res["status"] == "converged"
    bbar = [x["bbar"] for x in m10["materials"] if x.get("bbar") is not None][0]
    u = C57.bbar_drawdown_u(sl, h0.pop(), h1.pop(), bbar, gw=m10["water"]["unit_weight"])
    r = L57.bishop(L57.with_strength(sl, pore=u), a["tolerance"], a["max_iterations"], a["min_m_alpha"])
    r["_n"] = len(sl)
    return r


def stages_of(r):
    st = {"1": rnd(r["fos1"]), "2": rnd(r["fos2"])}
    if r.get("stage3_active"):
        st["3"] = rnd(r["fos3"])
    return st


def warnings_of(r):
    fl = Counter(f for _, f in r["flags"])
    w = []
    if r["fos1"] < 1.0:
        w.append("rapid_drawdown_stage1_unstable")
    if any(k.startswith("kc_clamped") for k in fl):
        w.append("rapid_drawdown_kc_clamped")
    if "kc_fallback" in fl:
        w.append("rapid_drawdown_kc_fallback")
    return w, dict(sorted(fl.items()))


def proto_block(r, **extra):
    w, fl = warnings_of(r)
    d = {"fos": rnd(r["fos"]), "n_slices": r["_n"], "stages": stages_of(r), "drained_slices": int(sum(1 for x in r.get("drained", []) if x))}
    d["kc_flags"] = fl
    d.update({k: (rnd(v) if isinstance(v, float) else v) for k, v in extra.items()})
    return d


def row2(rid, capability, gate, model, *, provenance, notes, expected=None, identity=None, pairs=None, factor=None, oracle=None, published=None, prototype=None):
    r = {"id": rid, "capability": capability, "gate": gate, "model": model}
    if expected is not None:
        r["expected"] = expected
    if identity is not None:
        r["identity"] = identity
    if pairs is not None:
        r["pairs"] = pairs
        r["factor"] = factor
    r.update({"oracle": oracle, "published": published, "prototype": prototype, "provenance": provenance, "notes": notes})
    return clean(r)


def add(r):
    assert r["id"] not in ROWS, r["id"]
    ROWS[r["id"]] = r


def tab_stages(o, key="dww_bishop"):
    d = o[key]
    return d["fos1"], d["fos2"], d["fos3"], d["fos"]


def cmp_usace(rid, r, o, key="dww_bishop"):
    f1, f2, f3, f = tab_stages(o, key)
    cmp57(rid, "F1", r["fos1"], f1, 4)
    cmp57(rid, "F2", r["fos2"], f2, 4)
    if f3 is not None:
        cmp57(rid, "F3", r["fos3"], f3, 4)
    cmp57(rid, "FS final", r["fos"], f, 4)


# ------------------------------------------------------------------------------------------------ filas (a), (b), (j), (d)
CIRC = C57.USACE_CIRCLE
PUB_USACE = {"1": 2.20, "2": 1.52, "3": 1.44}


def rows_usace():
    # (a)
    m = rd_model("AG2_usace_dww_bishop_n12", "USACE (EM G-5): desembalse El. 103 → 24, DWW con Bishop, 12 dovelas",
                 "Fila AG2 AG2_usace_dww_bishop_n12 (X57_run.py sec_usace_filas: AG2-USACE-G5-DWW-BISHOP). Círculo (169,5; 210,0; 210,0); analysis.slices 12 (el motor parte en los vértices del terreno: 14 dovelas).",
                 method="duncan_3_stage", before=line(103), after=line(24), n=12, circle=CIRC)
    r = proto_rd(m)
    r5 = proto_rd(rd_model("x", "x", "x", method="duncan_3_stage", before=line(103), after=line(24), n=12, circle=CIRC, tol=1e-5))
    cmp_usace("AG2_usace_dww_bishop_n12", r5, usace_tab(12, 103))
    w, _ = warnings_of(r)
    assert r["stage3_active"] and r["_n"] == 14 and not w
    expect_a = {"method": "bishop", "fos": rnd(r["fos"]), "stages": stages_of(r), "warnings": w, "rel_tol": 1e-6}
    proto_a = proto_block(r, fos_tol_1e5=r5["fos"])
    add(row2("AG2_usace_dww_bishop_n12", "rapid_drawdown", "prototype", m, expected=expect_a, prototype=proto_a,
             provenance="X57_run.py sec_usace (run_usace) y sec_usace_filas (AG2-USACE-G5-DWW-BISHOP)",
             notes="Puerta `prototype` (F10.11): el esperado es la cifra del prototipo X57 recalculada aquí con el mismo número de dovelas (14 del motor), no un oráculo. "
                   "analysis.tolerance 1e-12 para que el esperado sea la raíz y no dependa del conteo de iteraciones (con 1e-5, como X57: F3 en `prototype.fos_tol_1e5`). Tolerancia de la fila 1e-6.",
             oracle=None, published=None))
    # (b)
    mb = copy.deepcopy(m)
    mb["meta"] = {"id": "AG2_usace_dww_publicado", "title": "USACE (EM G-5): desembalse El. 103 → 24, DWW, cifras publicadas",
                  "notes": "Fila AG2 AG2_usace_dww_publicado; modelo idéntico a AG2_usace_dww_bishop_n12."}
    add(row2("AG2_usace_dww_publicado", "rapid_drawdown", "published", mb,
             expected={"method": "bishop", "fos": 1.44, "stages": {"2": 1.52, "3": 1.44}, "rel_tol": 1e-2}, prototype=proto_a, oracle=None,
             published={"value": 1.44, "source": EM_SRC + ", etapas 2 y 3 (1,52 y 1,44); Slide2 Verification #96 (DWW, 12 dovelas): 1,443", "method": "bishop",
                        "stages": {"1": 2.20, "2": 1.52, "3": 1.44}, "slide2_96": 1.443},
             provenance="X57_run.py sec_usace_filas (published de AG2-USACE-G5-DWW-BISHOP)",
             notes=f"Etapas 2 y 3 del EM a 1 %; la etapa 1 (2,20, EM da 2 cifras) queda {rel(r['fos1'], 2.20):+.1%} y no se asevera. Slide2 #96: 1,443 (prototipo {rel(r['fos'], 1.443):+.2%}). SLOPE/W: 1,46."))
    # (j) cota 110
    mj = rd_model("AG2_usace_cota110", "USACE: cota inicial 110 (descartada), DWW con Bishop, 12 dovelas",
                  "Fila AG2 AG2_usace_cota110 (X57_run.py: AG2-USACE-G5-COTA110-DESCARTADA). Registro: El. 110 es la cota de la corona; el .sli de Slide2 #95/#96 y la fig. G-5 del EM traen 103.",
                  method="duncan_3_stage", before=line(110), after=line(24), n=12, circle=CIRC)
    rj = proto_rd(mj)
    mj1970 = rd_model("x", "x", "x", method="usace_2_stage", before=line(110), after=line(24), n=12, circle=CIRC)
    rj70 = proto_rd(mj1970)
    msw = L57.MSwedishSolver(19.4)
    rj70s = proto_rd(mj1970, solvers=(msw, msw, msw))
    rj5 = proto_rd(rd_model("x", "x", "x", method="duncan_3_stage", before=line(110), after=line(24), n=12, circle=CIRC, tol=1e-5))
    cmp_usace("AG2_usace_cota110", rj5, usace_tab(12, 110))
    cmp57("AG2_usace_cota110", "1970 Bishop", proto_rd(rd_model("x", "x", "x", method="usace_2_stage", before=line(110), after=line(24), n=12, circle=CIRC, tol=1e-5))["fos"],
          usace_tab(12, 110)["ace1970_bishop"]["fos2"], 4)
    add(row2("AG2_usace_cota110", "rapid_drawdown", "diagnostic", mj, prototype=proto_block(rj, ace1970_bishop=rj70["fos"], ace1970_sueco_19_4=rj70s["fos2"]),
             provenance="X57_run.py sec_usace (pool 110) y sec_usace_filas (AG2-USACE-G5-COTA110-DESCARTADA)", oracle=None,
             published={"value": 1.44, "source": EM_SRC + "; con El. 110 el EM no se reproduce (etapa 1 +5 %, etapa 2 −0,7 %, 1970 −3 %)", "method": "bishop"},
             notes="Diagnóstico (no se asevera): la cota 110 es la de la corona; el texto del manual de Slide2 la toma por nivel de agua, pero el .sli y la fig. G-5 traen 103. "
                   "La etapa 3 cae cerca de 1,44 por compensación y no discrimina. `prototype.ace1970_bishop` y `ace1970_sueco_19_4` van contra 1,24 y 1,35 de El. 103."))
    # (d)
    md = rd_model("AG2_usace_1970_bishop_n12", "USACE (EM G-5): desembalse El. 103 → 24, método de 1970 con Bishop, 12 dovelas",
                  "Fila AG2 AG2_usace_1970_bishop_n12 (X57_run.py: AG2-USACE-G5-ACE1970, `ace1970_bishop`). El EM resuelve el 1970 con el método sueco modificado (1,35): ver AG2_usace_1970_publicado_retenida.",
                  method="usace_2_stage", before=line(103), after=line(24), n=12, circle=CIRC)
    rd70 = proto_rd(md)
    rd705 = proto_rd(rd_model("x", "x", "x", method="usace_2_stage", before=line(103), after=line(24), n=12, circle=CIRC, tol=1e-5))
    cmp_usace("AG2_usace_1970_bishop_n12", rd705, usace_tab(12, 103), "ace1970_bishop")
    assert not rd70["stage3_active"]
    add(row2("AG2_usace_1970_bishop_n12", "rapid_drawdown", "prototype", md,
             expected={"method": "bishop", "fos": rnd(rd70["fos"]), "stages": stages_of(rd70), "warnings": warnings_of(rd70)[0], "rel_tol": 1e-6},
             prototype=proto_block(rd70, fos_tol_1e5=rd705["fos"]), oracle=None, published=None,
             provenance="X57_run.py sec_usace (ace1970_bishop) y sec_usace_filas (AG2-USACE-G5-ACE1970)",
             notes="Método de 1970 (G-18 y G-19): dos etapas, s₂ = mín(c′ + σ′c·tan φ′, c_r + σ′c·tan φ_r). Con Bishop da 1,24, no el 1,35 del EM (que usa el sueco modificado con θ = 19,4°). "
                   "Solo se asevera contra el prototipo (1e-6)."))
    # retenida
    mret = copy.deepcopy(md)
    mret["meta"] = {"id": "AG2_usace_1970_publicado_retenida", "title": "USACE (EM G-5): método de 1970, cifra publicada (retenida)",
                    "notes": "Fila AG2 AG2_usace_1970_publicado_retenida; modelo de AG2_usace_1970_bishop_n12."}
    ms = L57.MSwedishSolver(19.4)
    rs = proto_rd(md, solvers=(ms, ms, ms))
    rs5 = L57.rapid_drawdown(*slices_pair(md), env_of(md), "ace1970", solvers=(ms, ms, ms))
    cmp57("AG2_usace_1970_publicado_retenida", "sueco modificado θ 19,4°", rs["fos2"], usace_tab(12, 103)["ace1970_ms19_4"]["fos2"], 4)
    add(row2("AG2_usace_1970_publicado_retenida", "rapid_drawdown", "diagnostic", mret,
             prototype={"fos": rnd(rs["fos2"]), "n_slices": rs["_n"], "metodo": "sueco modificado, θ = 19,4° (pendiente media del talud)", "fos_bishop": rnd(rd70["fos"]),
                        "desv_vs_publicado": rnd(rel(rs["fos2"], 1.35), 8), "stages": {"1": rnd(rs["fos1"]), "2": rnd(rs["fos2"])}},
             oracle=None, published={"value": 1.35, "source": EM_SRC + ", §G-8 (resumen del método de 1970); Slide2 Verification #95: 1,347", "method": "modified_swedish"},
             provenance="X57_run.py sec_usace (ace1970_ms19_4) y sec_usace_filas (AG2-USACE-G5-ACE1970)",
             notes="Retenida: el 1,35 del EM requiere el método sueco modificado con fuerzas laterales de inclinación constante, que va a B5 junto con USACE 1 y 2 (E20b §8, pregunta 3 de X57). "
                   f"Con Bishop el motor da {rd70['fos']:.4f}; el prototipo con el sueco modificado da {rs['fos2']:.4f} ({rel(rs['fos2'], 1.35):+.2%} del EM). Sin `expected`."))


# ------------------------------------------------------------------------------------------------ filas (c): oráculo WASM
NODE_JS = r"""
import { readFileSync } from "node:fs";
import { join } from "node:path";
const DIR = join(process.env.ORACLE_SRC, "packages/engine/src/wasm/");
const glue = await import(DIR + "cslope_wasm.js");
glue.initSync({ module: readFileSync(DIR + "cslope_wasm_bg.wasm") });
const def = glue.to_canonical_slope_definition(JSON.parse(readFileSync(process.argv[2], "utf8")), undefined);
const out = [];
for (const [method, slices, extra] of JSON.parse(process.argv[3])) {
  const options = { method, slices, searchMethod: "circular", compositeSurfaces: false, tolerance: 1e-5,
                    maxIterations: 500, iterations: 1000, refinedIterations: 500, ...extra };
  const r = glue.run_analysis(def, options, null);
  out.push({ method, slices, extra, fos: r.minFOS, n_slices: (r.criticalSlices || []).length });
}
console.log(JSON.stringify(out));
"""
FT, PCF, PSF = 0.3048, 0.157087, 0.0478803


def usace_cslope_definition(circle, before=103.0, after=24.0):
    """Definición de cSlope (SI) del ejemplo del USACE, como `coord_probe_rd.py`: geometría del EM, no del .sli."""
    pts = [[0, 0], [222, 74], [312, 110], [380, 110]]
    outline = [[round(x * FT, 4), round(y * FT, 4)] for x, y in pts] + [[round(380 * FT, 4), 0.0], [0.0, 0.0]]
    mat = {"name": "soil1", "model": {"kind": "mohr-coulomb", "unitWeight": round(135 * PCF, 4), "cohesion": 0.0, "frictionAngle": 30.0,
                                      "drawdownStrength": {"cohesion": round(1200 * PSF, 4), "frictionAngle": 16.0}}}
    lv = lambda y: [[0.0, round(y * FT, 4)], [round(380 * FT, 4), round(y * FT, 4)]]  # noqa: E731
    return {"coordinates": outline, "materials": [mat], "materialBoundaries": [],
            "regionAssignments": [{"point": [round(150 * FT, 4), round(20 * FT, 4)], "materialName": "soil1"}],
            "waterTable": {"mode": "custom", "value": lv(after), "followBoundary": False}, "rapidDrawdown": {"waterBefore": lv(before)},
            "customSearchPlanes": [{"cx": round(circle[0] * FT, 4), "cy": round(circle[1] * FT, 4), "radius": round(circle[2] * FT, 4)}],
            "customPlanesOnly": True}


def check_probe_definition(defn):
    """La definición de este generador es la de `coord_probe_rd.py` (se ejecuta su función constructora, sin correr el resto)."""
    p = os.path.join(X57_DIR, "coord_probe_rd.py")
    src = open(p, encoding="utf-8").read().split("definition = usace_definition()")[0].replace("import cslope\n", "")
    ns = {"__file__": p, "__name__": "coord_probe_rd"}
    exec(compile(src, p, "exec"), ns)  # noqa: S102
    assert ns["usace_definition"]() == defn, "la definición de cSlope difiere de la de coord_probe_rd.py"


def wasm_runs(defn, runs):
    src = os.environ.get("ORACLE_SRC") or os.path.join(BF.REAL_TMP, "cslope-src")
    node = os.environ.get("NODE", "node")
    d = os.path.join(BF.WORKDIR, "ag2")
    os.makedirs(d, exist_ok=True)
    js, dj = os.path.join(d, "rd_wasm.mjs"), os.path.join(d, "usace_def.json")
    open(js, "w", encoding="utf-8").write(NODE_JS)
    json.dump(defn, open(dj, "w"))
    env = {**os.environ, "ORACLE_SRC": src}
    p = subprocess.run([node, js, dj, json.dumps(runs)], capture_output=True, text=True, env=env, timeout=300)
    if p.returncode != 0:
        raise RuntimeError("WASM de cSlope: " + BF.scrub(p.stderr))
    out = json.loads(p.stdout)
    # el script del coordinador (5 decimales) como contraste
    p2 = subprocess.run([node, os.path.join(X57_DIR, "coord_probe_rd_wasm.mjs"), dj], capture_output=True, text=True, env=env, timeout=300)
    if p2.returncode != 0:
        raise RuntimeError("coord_probe_rd_wasm.mjs: " + BF.scrub(p2.stderr))
    return out, p2.stdout, src


XSLOPE_TOL = 1e-8   # tolerancia de convergencia de los solvers de xslope (por omisión: bishop 1e-6, spencer 1e-4)


@contextlib.contextmanager
def xslope_tolerance(tol=XSLOPE_TOL):
    """Fija la tolerancia de convergencia de los solvers de xslope mientras corre el análisis.

    `search.run_lem_analysis` no pasa tolerancia al solver: sus `tol`, `fs_tol` y `max_iter` son de búsqueda y solo se
    usan en `analysis="auto_search"` (en `single_surface` quedan registrados en `options`). El camino real es
    `solve.solve_selected(method, slice_df, rapid=...)` → `advanced.rapid_drawdown(slice_df, method)`, que llama
    `solve.<método>(df)` con los valores por omisión (bishop `tol=1e-6`, spencer `tol=1e-4`). Se reasigna el atributo
    del módulo `xslope.solve` con `functools.partial(..., tol=tol)` durante la corrida: `solve_selected` lo lee con
    `globals()[method_name]` y `rapid_drawdown` con `getattr(solve, method_name)`, los dos en el momento de la llamada.
    Con 1e-12 Spencer no converge (devuelve `None`); con 1e-8 sí, y el resultado es estable.
    """
    import xslope.solve as xs_solve
    saved = {k: getattr(xs_solve, k) for k in ("bishop", "spencer")}
    try:
        for k, f in saved.items():
            setattr(xs_solve, k, functools.partial(f, tol=tol))
        yield
    finally:
        for k, f in saved.items():
            setattr(xs_solve, k, f)


def _xslope_fs(results):
    """Clave del FS de un `results` estático de xslope (sin desembalse)."""
    for k in ("FS", "fs", "FOS", "stage1_FS"):
        if results.get(k) is not None:
            return float(results[k])
    raise KeyError(sorted(results))


def xslope_usace(n, method, circle, *, rapid=True, before=103.0, after=24.0):
    """xslope 1.1.0 (advanced.rapid_drawdown) sobre el ejemplo armado desde la geometría del EM (no desde el .sli).

    `rapid=False` es el estático con `piezo_line` en `after` (sin `rapidDrawdown`).
    """
    import io
    from shapely.geometry import Polygon
    import xslope.slide2 as s2
    from xslope import search
    cr, phir, phi = 1200.0, 16.0, 30.0
    d, psi = L57.kc1_envelope(cr, phir, phi)
    mat = s2._blank_material("dam")
    mat.update(gamma=135.0, option="mc", c=0.0, phi=phi, d=d, psi=psi, u="piezo")
    poly = Polygon([tuple(p) for p in C57.USACE_POLY])
    ground, dom = s2.build_ground_surface_from_polygons([{"polygon": poly, "mat_id": 0}])
    lv = lambda y: [[0.0, y], [380.0, y]]  # noqa: E731
    sd = {"template_version": None, "unit_system": "imperial", "time_unit": None, "gamma_water": GW, "tcrack_depth": 0.0, "tcrack_water": 0.0, "k_seismic": 0.0,
          "k_vertical": 0.0, "max_depth": None, "profile_lines": [], "polygons": [{"polygon": poly, "mat_id": 0}], "domain_polygon": dom, "ground_surface": ground,
          "tcrack_surface": None, "materials": [mat], "piezo_line": lv(before if rapid else after), "piezo_line2": lv(after),
          "piezo_phreatic": True, "piezo_phreatic2": True, "circular": True,
          "circles": [{"Xo": circle[0], "Yo": circle[1], "R": circle[2], "Depth": circle[1] - circle[2]}], "non_circ": [], "dloads": [], "dloads2": [],
          "reinforce_lines": [], "reinforcement_lines": [], "pile_lines": [], "line_loads": [],
          "seepage_bc": {"specified_heads": [], "specified_fluxes": [], "exit_face": []}, "seepage_bc2": {"specified_heads": [], "specified_fluxes": [], "exit_face": []},
          "has_seepage_bc2": False, "mesh": None, "water_loads": "auto"}
    with xslope_tolerance(), contextlib.redirect_stdout(io.StringIO()):
        out = search.run_lem_analysis(sd, method, analysis="single_surface", surface="circular", rapid=rapid, num_slices=n, announce=False)
    r = out["results"]
    if not rapid:
        return {"fos": rnd(_xslope_fs(r))}
    return {"stages": {"1": rnd(r["stage1_FS"]), "2": rnd(r["stage2_FS"]), "3": rnd(r["stage3_FS"])}, "fos": rnd(r["stage3_FS"])}


ORACLE_CIRCLE = (169.5, 210.0, 209.9)
XSLOPE_SOURCE = "geometría del EM (no el .sli); d y ψ de G-5/G-6"


def rows_oracle():
    circle = ORACLE_CIRCLE
    defn = usace_cslope_definition(circle)
    check_probe_definition(defn)
    gw_matched = GW * PCF
    runs = [["Bishop", 100, {}], ["Morgenstern-Price", 100, {"intersliceFunction": "constant"}],
            ["Bishop", 100, {"waterUnitWeight": gw_matched}], ["Morgenstern-Price", 100, {"intersliceFunction": "constant", "waterUnitWeight": gw_matched}],
            ["Bishop", 200, {"waterUnitWeight": gw_matched}], ["Bishop", 400, {"waterUnitWeight": gw_matched}]]
    res, probe_txt, src = wasm_runs(defn, runs)
    probe = {}
    for ln in probe_txt.strip().splitlines():
        k, v = ln.rsplit(":", 1)
        probe[k.strip()] = float(v)
    wasm_path = os.path.join(src, "packages/engine/src/wasm/cslope_wasm_bg.wasm")
    sha = hashlib.sha256(open(wasm_path, "rb").read()).hexdigest()
    info = json.load(open(os.path.join(src, "packages/engine/src/wasm/BUILD-INFO.json"), encoding="utf-8"))
    assert info["wasmSha256"] == sha, "el .wasm no es el de BUILD-INFO.json"
    pkg = json.load(open(os.path.join(src, "packages/engine/package.json"), encoding="utf-8"))
    ref = {"Bishop": 1.43348, "Morgenstern-Price": 1.43487}         # describen la corrida con el γw por omisión de cSlope
    ref_gw = {"Bishop": 1.4338331, "Morgenstern-Price": 1.43522}    # describen la corrida con el γw del modelo
    for method, k in (("Bishop", 0), ("Morgenstern-Price", 1)):
        assert f"{res[k]['fos']:.5f}" == f"{probe[f'{method} n=100']:.5f}", "el WASM de este generador difiere de coord_probe_rd_wasm.mjs"
    # convergencia con n (solo la fila Bishop): el DWW del WASM salta con n, el prototipo y xslope convergen suave
    xs100 = {m: xslope_usace(100, m, circle) for m in ("bishop", "spencer")}
    conv = []
    for n, k in ((100, 2), (200, 4), (400, 5)):
        p = proto_rd(rd_model("x", "x", "x", method="duncan_3_stage", before=line(103), after=line(24), n=n, circle=circle, tol=TOL))
        xs = xs100["bishop"] if n == 100 else xslope_usace(n, "bishop", circle)
        conv.append({"n": n, "wasm": {"fos": rnd(res[k]["fos"]), "n_slices": res[k]["n_slices"]},
                     "prototipo": {"fos": rnd(p["fos"]), "n_slices": p["_n"]}, "xslope": {"fos": rnd(xs["fos"])}})
    conv_txt = ", ".join(f"n = {c['n']}: WASM {c['wasm']['fos']:.6f} ({c['wasm']['n_slices']}), prototipo {c['prototipo']['fos']:.6f} ({c['prototipo']['n_slices']}), xslope {c['xslope']['fos']:.6f}" for c in conv)
    for method, mid, k, meth_key, interslice in (("Bishop", "AG2_usace_oraculo_bishop_n100", 0, "bishop", None),
                                                 ("Morgenstern-Price", "AG2_usace_oraculo_mp_n100", 1, "morgenstern_price", "constant")):
        F_def = res[k]["fos"]          # γw por omisión de cSlope (9,807 kN/m³): solo información
        F, nsl = res[k + 2]["fos"], res[k + 2]["n_slices"]   # γw igualado al del modelo: el oráculo de la fila
        dev_ref = rel(F_def, ref[method])
        if abs(dev_ref) > 1e-5:
            FLAGGED.append((mid, f"la cifra del WASM con el γw por omisión ({F_def:.5f}) difiere {dev_ref:+.1e} de la referencia del coordinador ({ref[method]})"))
        dev_gw = rel(F, ref_gw[method])
        if abs(dev_gw) > 1e-5:
            FLAGGED.append((mid, f"la cifra del WASM con el γw igualado ({F:.7f}) difiere {dev_gw:+.1e} de la cifra del coordinador ({ref_gw[method]})"))
        m = rd_model(mid, f"USACE (EM G-5): desembalse El. 103 → 24, DWW con {method}, 100 dovelas, oráculo cSlope 0f07e7a (WASM)",
                     f"Fila AG2 {mid}. Geometría del EM (figs. G-5 y G-6) con R = 209,9 ft, como `coord_probe_rd.py`. N = 100 en ambos programas.",
                     method="duncan_3_stage", before=line(103), after=line(24), n=100, circle=circle, tol=TOL_ORACLE, methods=(meth_key,), interslice=interslice)
        xs = xs100["bishop" if k == 0 else "spencer"]
        settings = {"commit": "0f07e7a", "wasm_sha256": sha, "wasm_build_source_hash": info["sourceHash"], "runner": "node + cslope_wasm.js (run_analysis)",
                    "method": method, "interslice": interslice, "slices": 100, "tolerance": 1e-5, "max_iterations": 500, "surface": "círculo fijo (169,5; 210,0; 209,9) ft",
                    "definition": "geometría del EM en SI (round 4 decimales), como coord_probe_rd.py",
                    "water_unit_weight": f"{GW:g} pcf = {gw_matched:.6f} kN/m³: el γw del modelo, pasado como `waterUnitWeight`",
                    "fos_water_unit_weight_default_9_807": rnd(F_def), "dev_water_unit_weight_default_9_807": rnd(rel(F_def, F), 8),
                    "reference_coordinator": ref[method], "dev_vs_reference": rnd(dev_ref, 8),
                    "reference_coordinator_gamma_w_igualado": ref_gw[method], "dev_vs_reference_gamma_w_igualado": rnd(dev_gw, 8),
                    "xslope": {"version": "1.1.0", "method": "bishop" if k == 0 else "spencer", "n_slices": 100, **xs,
                               "dev_vs_wasm": rnd(rel(xs["fos"], F), 8), "tolerance": XSLOPE_TOL, "source": XSLOPE_SOURCE}}
        if k == 0:
            settings["convergencia_n"] = conv
        spencer_txt = ("" if k == 0 else " xslope corre Spencer, que equivale a Morgenstern-Price con función constante (no es un método distinto): "
                                          f"da {xs['fos']:.5f}, {rel(xs['fos'], F):+.1e} del WASM, y esa diferencia es de la implementación, no del método. ")
        add(row2(mid, "rapid_drawdown", "oracle", m,
                 expected={"method": meth_key, "fos": rnd(F), "rel_tol": 1e-3},
                 oracle={**CS_VERSION_WASM, "version": pkg["version"] + " (WASM de la fuente)", "settings": settings, "fos": rnd(F), "n_slices": nsl},
                 published=None, prototype=None,
                 provenance="X57/coord_probe_rd.py + coord_probe_rd_wasm.mjs (cSlope 0f07e7a ejecutado); X57_run.py xslope_usace (contraste)",
                 notes=f"Oráculo (F10.11, E20b §8): `expected.fos` es la corrida del WASM con el γw del modelo (62,4 pcf = {gw_matched:.6f} kN/m³), {F:.7f}, "
                       f"a {dev_gw:+.1e} de la cifra del coordinador ({ref_gw[method]}). La corrida con el γw por omisión de cSlope (9,807 kN/m³) da {F_def:.5f} "
                       f"({rel(F_def, F):+.1e}); es la que describen las referencias {ref[method]} del coordinador ({dev_ref:+.1e}) y queda solo como información. "
                       + spencer_txt +
                       "La rueda `cslope 0.1.0` no se usa: su envolvente de Kc = 1 no lleva cos φ′. xslope 1.1.0 se arma desde la geometría del EM (no desde el .sli) "
                       "y queda en `oracle.settings.xslope`. `analysis.tolerance` 1e-5, el de las corridas del WASM."
                       + ("" if k else f" `oracle.settings.convergencia_n`: {conv_txt}; el DWW del WASM salta ±2e-4 con n, mientras que el prototipo y xslope "
                                      "convergen suavemente con un desfase estable de unos −4e-5 (xslope respecto del prototipo).")))
    return {"wasm_ref": ref, "wasm_ref_gw": ref_gw, "wasm": {m: res[i]["fos"] for i, m in enumerate(("Bishop", "Morgenstern-Price"))},
            "wasm_gw": {m: res[i + 2]["fos"] for i, m in enumerate(("Bishop", "Morgenstern-Price"))},
            "wasm_gw_default": {m: res[i]["fos"] for i, m in enumerate(("Bishop", "Morgenstern-Price"))}, "conv": conv, "sha": sha}


def rows_oracle_fino():
    """E20b §8, «oráculo fino»: N = 400 (F10.11) contra xslope 1.1.0 armado desde la geometría del EM."""
    circle = ORACLE_CIRCLE
    xs_b = xslope_usace(400, "bishop", circle)
    xs_s = xslope_usace(400, "spencer", circle)
    settings_b = {"method": "bishop", "slices": 400, "source": XSLOPE_SOURCE, "tolerance": XSLOPE_TOL,
                  "tolerance_como": "search.run_lem_analysis no pasa tolerancia al solver (sus `tol`/`fs_tol` son de búsqueda); solve_selected → "
                                    "advanced.rapid_drawdown llama solve.<método>(df) con los valores por omisión (bishop 1e-6, spencer 1e-4). "
                                    "El generador reasigna xslope.solve.bishop y xslope.solve.spencer con functools.partial(tol=1e-8) mientras corre."}
    settings_s = dict(settings_b, method="spencer")
    # Bishop: el prototipo con n = 400
    mb = rd_model("AG2_usace_oraculo_xslope_bishop_n400", "USACE (EM G-5): desembalse El. 103 → 24, DWW con Bishop, 400 dovelas, oráculo fino xslope 1.1.0",
                  "Fila AG2 AG2_usace_oraculo_xslope_bishop_n400 (E20b §8, «oráculo fino»). Mismo círculo (169,5; 210,0; 209,9) y mismo modelo que "
                  "AG2_usace_oraculo_bishop_n100, con analysis.slices 400 (F10.11) y analysis.tolerance 1e-12.",
                  method="duncan_3_stage", before=line(103), after=line(24), n=400, circle=circle, tol=TOL, methods=("bishop",))
    pb = proto_rd(mb)
    dev_b = rel(xs_b["fos"], pb["fos"])
    add(row2("AG2_usace_oraculo_xslope_bishop_n400", "rapid_drawdown", "oracle", mb,
             expected={"method": "bishop", "fos": xs_b["fos"], "rel_tol": 2e-4},
             oracle={"program": "xslope", "version": "1.1.0", "settings": settings_b},
             published=None, prototype=proto_block(pb, dev_vs_xslope=rnd(dev_b, 8)),
             provenance="X57_run.py xslope_usace (xslope 1.1.0 sobre la geometría del EM); E20b §8",
             notes=f"Oráculo fino (F10.11, E20b §8): `expected.fos` es xslope 1.1.0 con N = 400, {xs_b['fos']:.7f}, tolerancia 2e-4. "
                   f"El prototipo con n = 400 da {pb['fos']:.7f} ({pb['_n']} dovelas); `prototype.dev_vs_xslope` = {dev_b:+.1e} es la desviación de xslope "
                   "respecto del prototipo, con la convención de E20b §8 (el prototipo queda por encima de xslope)."))
    # Spencer (= Morgenstern-Price con función constante): sin prototipo propio
    ms = rd_model("AG2_usace_oraculo_xslope_spencer_n400", "USACE (EM G-5): desembalse El. 103 → 24, DWW con Morgenstern-Price constante, 400 dovelas, oráculo fino xslope 1.1.0 (Spencer)",
                  "Fila AG2 AG2_usace_oraculo_xslope_spencer_n400 (E20b §8, «oráculo fino»). Mismo círculo (169,5; 210,0; 209,9) y mismo modelo que "
                  "AG2_usace_oraculo_mp_n100, con analysis.slices 400 (F10.11) y analysis.tolerance 1e-12. Spencer equivale a Morgenstern-Price con función constante.",
                  method="duncan_3_stage", before=line(103), after=line(24), n=400, circle=circle, tol=TOL, methods=("morgenstern_price",), interslice="constant")
    add(row2("AG2_usace_oraculo_xslope_spencer_n400", "rapid_drawdown", "oracle", ms,
             expected={"method": "morgenstern_price", "fos": xs_s["fos"], "rel_tol": 1e-3},
             oracle={"program": "xslope", "version": "1.1.0", "settings": settings_s},
             published=None, prototype=None,
             provenance="X57_run.py xslope_usace (xslope 1.1.0 sobre la geometría del EM); E20b §8",
             notes=f"Oráculo fino (F10.11, E20b §8): `expected.fos` es el Spencer de xslope 1.1.0 con N = 400, {xs_s['fos']:.7f}, tolerancia 1e-3. "
                   "Spencer equivale a Morgenstern-Price con función constante; no hay prototipo propio (el prototipo X57 no tiene Spencer), de ahí el 0,1 %."))


# ------------------------------------------------------------------------------------------------ filas (e): B̄
def rows_bbar():
    for case, c in BBAR_CASES.items():
        rid = f"AG2_bbar_{case}"
        m = morgenstern_model(rid, f"Slide2 #{case} / Morgenstern (1963): desembalse con B̄ = 1, Bishop",
                              f"Fila AG2 {rid} (X57_run.py sec_bbar: AG2-SLIDE2-{case}-BBAR). Datos de la Tabla {case}.1 del manual público de Slide2; círculo de la fig. {case}.2 (pies, pcf, psf). "
                              "Los vértices de las líneas antes y después coinciden con los de la línea del estático V069b/V070 (misma partición de dovelas).", case)
        r = proto_bbar(m)
        m5 = morgenstern_model("x", "x", "x", case, tol=1e-5)
        r5 = proto_bbar(m5)
        ref_m = morgenstern_model(f"{rid}_ref", f"Estático {c['ver']} en pies sobre el mismo círculo", "Estático con la línea que sigue la cara del talud (V069b / V070 en pies).", case, static=True)
        rs = cli_fos(to09(ref_m))
        # V069b / V070 versionados (SI): mismo círculo escalado, mismo n
        sim = json.load(open(os.path.join(REPO, "verification", "cases", c["ver"] + ".json"), encoding="utf-8"))["model"]
        sim = copy.deepcopy(sim)
        sim["analysis"] = {"methods": ["bishop"], "slices": 25, "tolerance": TOL, "max_iterations": 500, "min_m_alpha": 0.2,
                           "surface": {"type": "circle", "xc": c["circle"][0] * FT, "yc": c["circle"][1] * FT, "r": c["circle"][2] * FT}}
        rsi = cli_fos(sim)
        cmp57(rid, "B̄ = 1 n=25", r5["fos"], resumen()["bbar"][case]["n25"]["bbar1_fos"], 6)
        cmp57(rid, "estático de la línea que sigue la cara", rs["fos"], resumen()["bbar"][case]["n25"]["estatico_linea_que_sigue_la_cara_CLI"], 6)
        assert abs(rel(r["fos"], c["pub"])) <= 1e-3
        proto = {"fos": rnd(r["fos"]), "n_slices": r["_n"], "fos_tol_1e5": rnd(r5["fos"]), "fos_estatico_cli": rnd(rs["fos"]), "dif_rel_vs_estatico": rnd(rel(r["fos"], rs["fos"]), 14),
                 "dev_vs_publicado": rnd(rel(r["fos"], c["pub"]), 8), "fos_V069b_V070_SI_mismo_circulo": rnd(rsi["fos"]), "dev_vs_SI": rnd(rel(r["fos"], rsi["fos"]), 8)}
        src = f"Slide2 Verification #{case} (manual público; DWW con B̄), Morgenstern (1963): {c['pub_m']}"
        add(row2(rid, "rapid_drawdown_bbar", "published", m, expected={"method": "bishop", "fos": c["pub"], "rel_tol": 1e-3}, prototype=proto, oracle=None,
                 published={"value": c["pub"], "source": src, "method": "bishop", "morgenstern_1963": c["pub_m"]},
                 provenance=f"X57_run.py sec_bbar (AG2-SLIDE2-{case}-BBAR)",
                 notes=f"Publicado ±0,1 %: el prototipo da {r['fos']:.6f} ({rel(r['fos'], c['pub']):+.2e} de lo publicado). n = 25 como X57. B̄ = 1: u final = u de la línea de antes − γw·Δh = hidrostática del nivel final. "
                       f"Con B̄ = 1 el FS es el del estático {c['ver']} con la línea sobre la cara (ver `{rid}_igual_{c['ver']}`). Sin oráculo ejecutable (cSlope no tiene B̄ de desembalse)."))
        mi = copy.deepcopy(m)
        mi["meta"] = {"id": f"{rid}_igual_{c['ver']}", "title": f"Slide2 #{case}: B̄ = 1 igual al estático {c['ver']}", "notes": f"Fila AG2 {rid}_igual_{c['ver']}; modelo de {rid}."}
        ref_m["meta"] = {"id": f"{rid}_igual_{c['ver']}_ref", "title": f"Estático {c['ver']} (referencia)", "notes": f"Estático de {c['ver']} en pies sobre el mismo círculo y el mismo n."}
        add(row2(f"{rid}_igual_{c['ver']}", "rapid_drawdown_bbar", "identity", mi,
                 identity={"reference_model": ref_m, "compare": "fos_rel", "tol": 1e-12}, prototype=proto, oracle=None, published=None,
                 provenance=f"X57_run.py sec_bbar (identidad con {c['ver']}); E20b §8",
                 notes=f"B̄ = 1 con el nivel inicial en 100 ft da la misma presión de poros que la línea del estático {c['ver']} (sobre la cara del talud): FS igual a 1e-12. "
                       f"El prototipo da diferencia relativa {abs(rel(r['fos'], rs['fos'])):.1e}. `reference_model` es {c['ver']} en pies (γ 124,8 pcf, c′ 312 psf, φ′ 30°); el caso versionado en SI sobre el círculo escalado da {rsi['fos']:.8f} "
                       f"({rel(rsi['fos'], r['fos']):+.1e}, por la conversión de unidades)."))


# ------------------------------------------------------------------------------------------------ filas (f), (h), (i)
def rows_identity_misc():
    # (f) sin materiales no drenados, línea de antes = después
    m = rd_model("AG2_id_sin_no_drenados", "USACE: desembalse sin materiales no drenados y con el nivel de antes igual al de después",
                 "Fila AG2 AG2_id_sin_no_drenados (X57 §6 I1; E20b §8). DWW sin ningún material con `drawdown` y línea de antes = línea de después = 24: FS y dovelas idénticos al estático.",
                 method="duncan_3_stage", before=line(24), after=line(24), n=12, circle=CIRC, drawdown=None)
    ref = rd_model("AG2_id_sin_no_drenados", m["meta"]["title"], m["meta"]["notes"], method="duncan_3_stage", before=line(24), after=line(24), n=12, circle=CIRC, static=True)
    r = proto_rd(m)
    sb, sa = slices_pair(m)
    st = cli_fos(to09(m))
    assert sb == sa
    add(row2("AG2_id_sin_no_drenados", "rapid_drawdown", "identity", m, identity={"reference_model": ref, "compare": "fos_rel", "tol": 0},
             prototype={"fos": rnd(r["fos"]), "n_slices": r["_n"], "fos_estatico_cli": rnd(st["fos"]), "dif_rel": rnd(rel(r["fos"], st["fos"]), 14), "stages": stages_of(r)},
             oracle=None, published=None, provenance="X57_run.py sec_identidades (I1); E20b §8",
             notes="Sin materiales con `drawdown` el desembalse no cambia la resistencia: aviso informativo `rapid_drawdown_no_undrained`, etapas 1 a 3 idénticas y FS igual al del estático con tol 0. "
                   "Con la envolvente R y 24 → 24 el FS NO es el estático (X57 §6: −4,1 %): la identidad vale solo sin materiales no drenados."))
    # (h) espejo
    a = proto_rd(rd_model("x", "x", "x", method="duncan_3_stage", before=line(103), after=line(24), n=12, circle=CIRC))
    orig = rd_model("AG2_usace_dww_bishop_n12", "USACE (EM G-5): desembalse El. 103 → 24, DWW con Bishop, 12 dovelas (referencia del espejo)",
                    "Referencia de AG2_espejo_usace.", method="duncan_3_stage", before=line(103), after=line(24), n=12, circle=CIRC)
    mir = BF.mirror(orig)
    mir["analysis"]["rapid_drawdown"]["piezometric_line_before"] = [[0 - p[0], p[1]] for p in reversed(orig["analysis"]["rapid_drawdown"]["piezometric_line_before"])]
    mir["meta"] = {"id": "AG2_espejo_usace", "title": "USACE: desembalse DWW con 12 dovelas, espejo x → −x",
                   "notes": "Fila AG2 AG2_espejo_usace: espejo del modelo AG2_usace_dww_bishop_n12 (regiones, líneas de antes y de después con x creciente, círculo xc → −xc; la dirección `auto` se conserva)."}
    validate_rd(mir)
    rm = proto_rd(mir)
    devs = {k: abs(rel(rm[k], a[k])) for k in ("fos1", "fos2", "fos3", "fos")}
    if max(devs.values()) > 1e-9:
        FLAGGED.append(("AG2_espejo_usace", f"el espejo no cierra en el prototipo ({max(devs.values()):.1e})"))
    add(row2("AG2_espejo_usace", "rapid_drawdown", "identity", mir, identity={"reference_model": orig, "compare": "fos_rel", "tol": 1e-9},
             prototype={"fos": rnd(rm["fos"]), "n_slices": rm["_n"], "stages": stages_of(rm), "fos_referencia": rnd(a["fos"]), "dif_rel_max": rnd(max(devs.values()), 14)},
             oracle=None, published=None, provenance="F10.11 (espejo); X57_run.py (run_usace)",
             notes="Espejo x → −x de AG2_usace_dww_bishop_n12: regiones, ambas líneas (se invierte el orden para que x crezca) y círculo. El FS final (y cada etapa) debe coincidir a 1e-9."))
    # (i) etapa 1 inestable
    m = rd_model("AG2_etapa1_inestable", "USACE con φ′ = 14°: la etapa 1 ya es inestable (F₁ < 1), DWW con Bishop, 40 dovelas",
                 "Fila AG2 AG2_etapa1_inestable (X57 §6 I4: USACE_phi14_etapa1_inestable). F₁ < 1 equivale a Kc > Kf en toda dovela: aviso y se continúa, con Kc acotado (E20b §2 y §3).",
                 method="duncan_3_stage", before=line(103), after=line(24), n=40, circle=CIRC, phi=14.0)
    r = proto_rd(m)
    r5 = proto_rd(rd_model("x", "x", "x", method="duncan_3_stage", before=line(103), after=line(24), n=40, circle=CIRC, phi=14.0, tol=1e-5))
    rn5 = L57.rapid_drawdown(*slices_pair(rd_model("x", "x", "x", method="duncan_3_stage", before=line(103), after=line(24), n=40, circle=CIRC, phi=14.0, tol=1e-5)),
                             env_of(m), "dww", kc_clamp=False)
    w, fl = warnings_of(r)
    assert w == ["rapid_drawdown_stage1_unstable", "rapid_drawdown_kc_clamped"], w
    i4 = x57_json("_identidades.json")["I4_acotado_y_respaldo"]["sinteticos"]["USACE_phi14_etapa1_inestable"]
    cmp57("AG2_etapa1_inestable", "F1", r5["fos1"], i4["fos1"], 4)
    cmp57("AG2_etapa1_inestable", "FS final con acotado", r5["fos"], i4["fos_final_con_acotado"], 4)
    cmp57("AG2_etapa1_inestable", "FS final sin acotado", rn5["fos"], i4["fos_final_sin_acotado"], 4)
    nclamp = sum(fl.values())
    cmp57("AG2_etapa1_inestable", "dovelas acotadas", nclamp, sum(i4["banderas_con_acotado"].values()), 0)
    add(row2("AG2_etapa1_inestable", "rapid_drawdown", "prototype", m,
             expected={"method": "bishop", "fos": rnd(r["fos"]), "stages": stages_of(r), "warnings": w, "rel_tol": 1e-6},
             prototype=proto_block(r, kc_clamped_slices=nclamp, fos_sin_acotar_tol_1e5=rn5["fos"], fos_tol_1e5=r5["fos"]), oracle=None, published=None,
             provenance="X57_run.py sec_identidades (I4, sintéticos: USACE_phi14_etapa1_inestable)",
             notes=f"F₁ = {r['fos1']:.4f} < 1: avisos `rapid_drawdown_stage1_unstable` y `rapid_drawdown_kc_clamped` ({nclamp} dovelas acotadas). Resultado conservador: FS final {r['fos']:.4f} con acotado "
                   f"y {rn5['fos']:.4f} sin acotar (`prototype.fos_sin_acotar_tol_1e5`). xslope trata F₁ < 1 como error; aquí se decide avisar y continuar (E20b §2)."))


# ------------------------------------------------------------------------------------------------ fila (g): cota
def usace_pairs(before_level):
    """Los 59 círculos de la malla del USACE de X57 que resuelven, con n = 25.

    Devuelve `(pairs, excess, excess2)`: `excess` es (FS final − FS estático)/FS estático y `excess2` lo mismo con el
    FS de la etapa 2 (`fos2`), que es lo que daría un motor sin etapa 3.
    """
    ymax, ymin = 110.0, -20.0
    dam = {"regions": [{"material": "dam", "polygon": C57.USACE_POLY}]}
    pairs, excess, excess2 = [], [], []
    for circ in R57.circle_grid((0, 380), ymax, ymin):
        circ = tuple(round(float(v), 6) for v in circ)
        m = rd_model("par", "par", "par", method="duncan_3_stage", before=line(before_level), after=line(24), n=25, circle=circ)
        try:
            b, a = stage_docs(m)
            sb, rb = L57.cli_slices(b)
            sa, ra = L57.cli_slices(a)
        except Exception:  # noqa: BLE001
            continue
        if not sb or not sa or len(sb) != len(sa) or rb["status"] != "converged" or ra["status"] != "converged":
            continue
        if C57.tie_slices(dam, sa):
            continue
        try:
            r = L57.rapid_drawdown(sb, sa, env_of(m), "dww", solvers=(bishop_of(m),) * 3)
        except AssertionError:
            continue
        if r.get("status") != "converged":
            continue
        pairs.append((m, circ))
        excess.append((r["fos"] - ra["fos"]) / ra["fos"])
        excess2.append((r["fos2"] - ra["fos"]) / ra["fos"])
    return pairs, excess, excess2


def rows_bound():
    pairs, excess, excess2 = usace_pairs(103)
    assert len(pairs) == 59, len(pairs)
    mx, mn = max(excess), min(excess)
    imx = excess.index(mx)
    circ_mx = pairs[imx][1]
    viol = sum(1 for e in excess if e > 1e-9)
    assert mx <= 0.01, f"el máximo medido {mx:.4%} supera la cota de 1 %"
    # mutación de control: F₂ en lugar del FS final (un motor sin etapa 3)
    mx2 = max(excess2)
    n2 = sum(1 for e in excess2 if e > 0.01)
    assert n2 >= 1, "la mutación de control no falla en ningún par: no hay evidencia de que la cota discrimine"
    # el exceso de xslope en el círculo del máximo (n = 25): DWW frente al estático con la línea en 24
    xs_rd = xslope_usace(25, "bishop", circ_mx)["fos"]
    xs_st = xslope_usace(25, "bishop", circ_mx, rapid=False)["fos"]
    xs_ex = rel(xs_rd, xs_st)
    # la medición antigua 24 → 24 (X57 §6 I2): solo información, esos pares no desembalsan
    pairs24, excess24, _ = usace_pairs(24)
    mx24 = max(excess24) if excess24 else None
    viol24 = sum(1 for e in excess24 if e > 1e-9)
    x57 = x57_json("_identidades.json")["I2_FSrd_menor_o_igual_estatico"]["USACE"]
    cmp57("AG2_cota_usace", "círculos (24 → 24)", len(pairs24), x57["circulos"], 0)
    cmp57("AG2_cota_usace", "violaciones FS_RD > estático (24 → 24)", viol24, x57["violaciones_FS_RD>estatico"], 0)
    cmp57("AG2_cota_usace", "máx (FS_RD − FS_est)/FS_est (24 → 24)", mx24, x57["max_(FS_RD-FS_est)/FS_est"], 6)
    cmp57("AG2_cota_usace", "mín (FS_RD − FS_est)/FS_est (24 → 24)", min(excess24), x57["min_(FS_RD-FS_est)/FS_est"], 6)
    pp = []
    for i, (m, circ) in enumerate(pairs):
        m["meta"] = {"id": f"AG2_cota_usace_{i + 1:02d}", "title": f"USACE: círculo {i + 1} de 59 de la malla de X57, desembalse 103 → 24",
                     "notes": "Par de AG2_cota_usace: desembalse real 103 → 24 (DWW con la envolvente R) frente al estático con la línea de después (mismo círculo y mismo n = 25)."}
        ref = rd_model(f"AG2_cota_usace_{i + 1:02d}_ref", "USACE: estático con la línea de después", "Referencia del par.", method="duncan_3_stage",
                       before=line(24), after=line(24), n=25, circle=circ, static=True)
        pp.append({"model": m, "reference_model": ref})
    add(row2("AG2_cota_usace", "rapid_drawdown", "bound", pp[0]["model"], pairs=pp, factor=1.01,
             prototype={"n_pairs": len(pp), "n_slices": 25, "max_rel_excess": rnd(mx, 8), "max_rel_excess_circle": list(circ_mx),
                        "violations_gt_1e-9": viol, "min_rel_excess": rnd(mn, 8),
                        "xslope_max_circle": {"fos_dww": xs_rd, "fos_estatico": xs_st, "rel_excess": rnd(xs_ex, 8), "n_slices": 25},
                        "mutation_no_stage3_max_rel_excess": rnd(mx2, 8), "mutation_no_stage3_pairs_gt_factor": n2,
                        "info_24_to_24": {"max_rel_excess": rnd(mx24, 8), "violations_gt_1e-9": viol24, "n_pairs": len(pairs24)}},
             oracle=None, published=None, provenance="X57_run.py sec_identidades (I2: malla circle_grid del USACE, 59 círculos válidos); E20b §8",
             notes=f"Puerta `bound` (E20b §8): en cada par FS(model) ≤ 1,01·FS(reference_model), con el desembalse **real** 103 → 24 (DWW, n = 25). "
                   f"`model` del nivel de la fila es el del primer par. La malla es la de X57 §6 I2 (7×6×4 círculos; 59 resuelven). "
                   f"Máximo medido {mx:+.3%} en el círculo ({circ_mx[0]:g}; {circ_mx[1]:g}; {circ_mx[2]:g}), {viol} de {len(pairs)} pares sobre el estático; "
                   f"el mínimo es negativo ({mn:+.1%}). En ese mismo círculo xslope 1.1.0 da DWW {xs_rd:.5f} frente a estático {xs_st:.5f} ({xs_ex:+.3%}): "
                   f"el exceso es propio del método DWW (la etapa 3 compara con las N′ de la etapa 2), no del prototipo, y xslope lo confirma. "
                   f"Mutación de control: con F₂ en lugar del FS final (un motor sin etapa 3) el máximo es {mx2:+.1%} y {n2} de {len(pairs)} pares superarían 1,01. "
                   f"Con 24 → 24 (X57 §6 I2) el máximo era {mx24:+.3%} ({viol24} de {len(pairs24)}), pero esos pares no desembalsan y no se usan."))


# ------------------------------------------------------------------------------------------------ unidades
def unit_figures():
    sinp = lambda p: math.sin(math.radians(p))  # noqa: E731
    cosp = lambda p: math.cos(math.radians(p))  # noqa: E731
    tanp = lambda p: math.tan(math.radians(p))  # noqa: E731
    cr, phir, phi = 1200.0, 16.0, 30.0
    d, psi = L57.kc1_envelope(cr, phir, phi)
    out = {"nota": "Cifras recalculadas por build_filas_ag2.py con X57_lib (EM 1110-2-1902, ap. G); psf y grados. Tolerancia de las pruebas de unidad: 1e-12, salvo G-5/G-6 contra la figura (0,1 %).",
           "ejemplo": {"c_r": cr, "phi_r": phir, "phi": phi, "c": 0.0}}
    out["G5_G6"] = {"d": d, "psi_deg": psi, "tan_psi": tanp(psi), "figura": {"d": 1379.1, "psi_deg": 18.24, "dev_rel_d": rel(d, 1379.1), "dev_rel_psi": rel(psi, 18.24)},
                    "formulas": "d = c_r·cos φ_r·cos φ′/(1 − sin φ_r); tan ψ = sin φ_r·cos φ′/(1 − sin φ_r)",
                    "d_sin_cos_phi_prima_rueda_0_1_0": cr * cosp(phir) / (1 - sinp(phir))}
    kf7 = {}
    for ph in (20.0, 30.0, 35.0):
        kf7[str(ph)] = (1 + sinp(ph)) / (1 - sinp(ph))
    out["G7"] = {"c": 0.0, "kf_por_phi": kf7, "formula": "Kf = (1 + sin φ′)/(1 − sin φ′)"}
    sig = 100.0
    kf8 = L57.tau_ff(sig, 0.0, 10.0, 30.0, cr, phir)[1]["kf"]
    out["G8"] = {"c": 10.0, "sigma_fc": sig, "phi": 30.0, "kf": kf8, "kf_figura": 3.5689, "dev_rel": rel(kf8, 3.5689),
                 "formula": "Kf = (σ′fc + c′·cos φ′)(1 + sin φ′)/((σ′fc − c′·cos φ′)(1 − sin φ′))",
                 "sigma_fc_menor_que_c_cos_phi": {"sigma_fc": 8.0, "kf": None, "flags": L57.tau_ff(8.0, 0.0, 10.0, 30.0, cr, phir)[1]["flags"],
                                                   "tau_ff": L57.tau_ff(8.0, 0.0, 10.0, 30.0, cr, phir)[0], "nota": "Kf no finito: fallback τff = mín(τ(Kc=1), τ(Kc=Kf))"}}
    g9, g10 = [], []
    for sc in (100.0, 1000.0, 5000.0, 20000.0):
        t, info = L57.tau_ff(sc, 0.0, 0.0, phi, cr, phir)
        g9.append({"sigma_c": sc, "tau_kc1": d + sc * tanp(psi), "tau_ff_con_tau_c_0": t, "kc": info["kc"], "dif": abs(t - (d + sc * tanp(psi)))})
        tkf, info2 = L57.tau_ff(sc, sc * tanp(phi), 0.0, phi, cr, phir)
        g10.append({"sigma_c": sc, "tau_kf": sc * tanp(phi), "tau_ff_con_kc_igual_kf": tkf, "kc": info2["kc"], "kf": info2["kf"], "dif": abs(tkf - sc * tanp(phi))})
    out["G9"] = {"c": 0.0, "casos": g9, "formula": "τ(Kc = 1) = d + σ′c·tan ψ"}
    out["G10"] = {"c": 0.0, "casos": g10, "formula": "τ(Kc = Kf) = c′ + σ′c·tan φ′"}
    a_, b_ = (1 + sinp(phi)) / cosp(phi), (1 - sinp(phi)) / cosp(phi)
    g11 = []
    sc = 1000.0
    kf = (1 + sinp(phi)) / (1 - sinp(phi))
    for k0 in (1.0, 1.5, 2.0, 2.5, 3.0):
        tfc = (k0 - 1.0) * sc / (a_ + k0 * b_)
        s1, s3 = sc + tfc * a_, sc - tfc * b_
        t, info = L57.tau_ff(sc, tfc, 0.0, phi, cr, phir)
        t1, tk = d + sc * tanp(psi), sc * tanp(phi)
        g11.append({"kc_dado": k0, "sigma_fc": sc, "tau_fc": tfc, "sigma_1c": s1, "sigma_3c": s3, "kc_recuperado": s1 / s3, "dif": abs(s1 / s3 - k0), "kc_de_tau_ff": info["kc"],
                    "tau_ff": t, "tau_ff_g12": ((kf - k0) * t1 + (k0 - 1.0) * tk) / (kf - 1.0)})
    out["G11"] = {"c": 0.0, "phi": phi, "kf": kf, "casos": g11, "formula": "Kc = σ′1c/σ′3c con σ′1c = σ′fc + τfc(1 + sin φ′)/cos φ′, σ′3c = σ′fc − τfc(1 − sin φ′)/cos φ′; ida: τfc = (Kc − 1)σ′fc/(a + Kc·b)"}
    g12 = []
    for sc in (100.0, 1000.0, 5000.0, 20000.0):
        t1, tk = d + sc * tanp(psi), sc * tanp(phi)
        g12.append({"sigma_c": sc, "tau_kc_1": t1, "tau_kc_kf": tk, "kf": kf})
    out["G12_extremos"] = {"casos": g12, "formula": "τff = ((Kf − Kc)·τ(Kc = 1) + (Kc − 1)·τ(Kc = Kf))/(Kf − 1); Kc = 1 → τ(Kc = 1) y Kc = Kf → τ(Kc = Kf)"}
    # 1970 (G-18 y G-19)
    env70 = []
    for (c, ph, crr, phr, label) in ((0.0, 30.0, 1200.0, 16.0, "ejemplo del EM"), (10.0, 30.0, 1200.0, 16.0, "con c′ = 10"), (0.0, 16.0, 1200.0, 16.0, "paralelas (φ′ = φ_r)")):
        sig_i = None if tanp(ph) == tanp(phr) else (crr - c) / (tanp(ph) - tanp(phr))
        pts = [-50.0, 0.0, 100.0, 1000.0, 5000.0, 20000.0] + ([] if sig_i is None else [sig_i])
        casos = []
        for s in sorted(pts):
            sp = max(0.0, s)
            comp = L57.composite_s2(sp, c, ph, crr, phr)[0]
            mn_ = min(c + sp * tanp(ph), crr + sp * tanp(phr))
            casos.append({"sigma_c": s, "s2": mn_, "s2_composite_s2": comp, "dif": abs(comp - mn_)})
        env70.append({"caso": label, "c": c, "phi": ph, "c_r": crr, "phi_r": phr, "sigma_i": sig_i, "casos": casos})
    out["envolvente_1970"] = {"formula": "s₂ = mín(c′ + σ′c·tan φ′, c_r + σ′c·tan φ_r); σ′c < 0 se toma 0; σi = (c_r − c′)/(tan φ′ − tan φ_r)", "sigma_i_ejemplo": env70[0]["sigma_i"], "figura": {"sigma_i": 4129}, "casos": env70}
    return out


# ------------------------------------------------------------------------------------------------ candidato
def build_base_ok(cli):
    rows, ident = {}, {}
    for rid in sorted(ROWS):
        r = ROWS[rid]
        if r["gate"] == "bound":
            res = [BF.cand_fos(to09(p["model"]), cli) for p in r["pairs"]]
            rows[rid] = {"pairs": [x.get("fos") if "fos" in x else x for x in res]}
        else:
            rows[rid] = BF.cand_fos(to09(r["model"]), cli)
        if r["gate"] == "identity":
            a, b = to09(r["model"]), to09(r["identity"]["reference_model"])
            ra, rb = BF.cli_raw(a, cli), BF.cli_raw(b, cli)
            drop = lambda mm: {k: v for k, v in mm.items() if k != "meta"}  # noqa: E731
            same = drop(a) == drop(b)
            e = {"compare": r["identity"]["compare"], "common_part_identical_input": same}
            if same:
                eq = BF.norm_report(ra[1]) == BF.norm_report(rb[1])
                e["report_bytes_equal"] = eq
                e["sha256_report"] = hashlib.sha256(BF.norm_report(ra[1]).encode()).hexdigest() if eq else None
            fb = BF.cand_fos(b, cli).get("fos")
            fa = rows[rid].get("fos")
            try:
                k = next(iter(fa))
                e["fos_sin_campos_v010"] = fa[k]
                e["fos_referencia"] = fb[k]
                if same or "espejo" in rid:  # en los pares de B̄ el modelo sin `bbar` no es el estático de la referencia: la diferencia sería la del campo
                    e["dif_rel_fos"] = rnd(abs(fa[k] - fb[k]) / abs(fb[k]), 14)
            except Exception:  # noqa: BLE001
                pass
            ident[rid] = e
    return {"candidato": {"cli": "cand-30805243", "sha256": hashlib.sha256(open(cli, "rb").read()).hexdigest(),
                          "nota": "Cada fila con `rapid_drawdown`, `drawdown` y `bbar` quitados y version 0.9: el estático con la línea de después. No es una referencia: muestra qué cambia el desembalse."},
            "filas": rows, "identidad_parte_comun": ident}


# ------------------------------------------------------------------------------------------------ README
def fmt(x, nd=5):
    return BF.fmt(x, nd)


NOT_VERSIONED = [
    ("AG2-SLIDE2-097-PILARCITOS-DWW / -ACE1970", "solo_slide2", "no se versiona: la geometría solo está completa en el .sli de Slide2 (copyright de Rocscience). Medida local: 1,0428 frente a 1,043 (DWW) y 0,8234 frente a 0,823 (1970 con Bishop)."),
    ("AG2-SLIDE2-098-WALTER_BOULDIN-DWW / -ACE1970", "solo_slide2", "no se versiona (.sli). Medida local: 1,0381 frente a 1,039 (DWW) y 0,9312 frente a 0,931 (1970 con Bishop)."),
    ("AG2-SLIDE2-099-PUMPED_STORAGE-DWW / -ACE1970", "retenida y solo_slide2", "no se versiona y no se reproduce: DWW 1,436-1,461 frente a 1,534 de Slide2 y 1,55 de SLOPE/W (xslope: 1,4627 en el mismo círculo); pregunta 1 de X57, decisión del coordinador. 1970: 1,3658 (sueco θ 17,4°) frente a 1,345."),
    ("AG2-SLIDE2-09{7,8,9}-*-LK-RETENIDA (3)", "solo_slide2, retenida", "Lowe-Karafiath: fuera de v0.10 (A7)."),
    ("AG2-SLOPEW-{PILARCITOS,WALTER_BOULDIN,PUMPED_STORAGE}-DWW", "solo_slide2", "no se versionan: geometría del .sli de Slide2."),
    ("AG2-USACE-G5-DWW-SPENCER-THETA", "contraste", "no se versiona: sueco modificado con el θ de Spencer del EM; el prototipo no tiene Spencer propio. El Spencer real de xslope va en `AG2_usace_oraculo_xslope_spencer_n400` (y, con n = 100, en `AG2_usace_oraculo_mp_n100`, `oracle.settings.xslope`)."),
    ("AG2-USACE-G5-COTA110-DESCARTADA", "diagnóstico", "versionada como `AG2_usace_cota110`."),
]


def readme_section(index, rows, flagged, base_ok, wasm):
    L_ = []
    A = L_.append
    A("## Filas de AG-2 (desembalse rápido, E20b): `filas_ag2/`\n")
    A("Generadas por `build_filas_ag2.py` (hermano de `build_filas.py`; `build_filas.py` escribe este README y su `--check` cubre `filas_ag2/` y `drawdown_unidades.json`). "
      "Contrato: `briefs/10_CONTRATOS_AG.md`, E20b §1-§8 y F10.11 (puertas `prototype` y `bound`). Evidencia de partida: `docs/ag/prototipos/X57/` (`X57_lib.py`, `X57_cases.py` y `X57_run.py` se importan por ruta, sin editarlos). "
      "Van aparte porque los tipos de AG-0 todavía no leen `rapid_drawdown`: AG2-0 las conecta al arnés.\n")
    A("Convenciones propias de AG-2:\n")
    A("- **Formato:** `analysis.rapid_drawdown = {method, piezometric_line_before}` y `materials[].drawdown = {c_r, phi_r}`; con `method: \"bbar\"`, `materials[].bbar`. `water.piezometric_line` es la línea de después. "
      "Del borrador de X57 se quitaron `stage3`, `kc_policy`, `interslice` y `theta` (el 1970 con el sueco modificado va a B5).")
    A("- **Unidades:** pies, pcf y psf (γw = 62,4), como el EM y X57 (`units: \"imperial\"`).")
    A(f"- **`analysis.tolerance`:** {TOL:g} en las filas de prototipo, publicadas, identidad, cota y diagnóstico (el esperado es la raíz y no depende del conteo de iteraciones; la cifra con 1e-5, la de X57, queda en `prototype.fos_tol_1e5`); "
      f"{TOL_ORACLE:g} en las filas de oráculo (el ajuste de las corridas del WASM).")
    A("- **Prototipo:** `expected.fos` es el FS final del prototipo X57 recalculado aquí con las mismas dovelas del CLI del candidato; `expected.stages` trae F₁, F₂ y F₃ (F₃ solo si la etapa 3 se activa); `expected.warnings` los avisos de E20b §7.")
    A("- **`bound`:** `pairs` trae `{model, reference_model}` y `factor`; por compatibilidad con las demás puertas, `model` de la fila es el del primer par. "
      "`AG2_cota_usace` usa el desembalse **real** 103 → 24 con `factor` 1,01 (E20b §8) y una mutación de control con F₂ en lugar del FS final.")
    A("- **Oráculo:** cifras de cSlope `0f07e7a` ejecutado como WASM con node (`ORACLE_SRC`), con la definición armada desde la geometría del EM como `coord_probe_rd.py` (se comprueba que sea idéntica) y el `.wasm` verificado contra `BUILD-INFO.json`; "
      "`oracle.settings` registra el commit y el sha256 del `.wasm`. `expected.fos` es la corrida con el γw del modelo (62,4 pcf = 9,802229 kN/m³); la del γw por omisión de cSlope (9,807) queda como información. "
      "La rueda `cslope 0.1.0` no se usa (su envolvente de Kc = 1 no lleva cos φ′). El «oráculo fino» de E20b §8 (N = 400) va contra xslope 1.1.0.\n")
    A("| id | gate | capability | N | expected | oráculo | publicado | nota |")
    A("|---|---|---|---:|---|---|---|---|")
    for e in index:
        r = rows[e["id"]]
        ex = r.get("expected")
        if ex:
            exs = f"{fmt(ex['fos'], 5)} (±{ex['rel_tol']:.0e})".replace("e-0", "e-")
            if ex.get("stages"):
                exs += " · " + "/".join(fmt(ex["stages"][k], 4) for k in sorted(ex["stages"]))
        elif r.get("pairs"):
            exs = f"{len(r['pairs'])} pares ≤ {r['factor']}×"
        elif r.get("identity"):
            exs = f"{r['identity']['compare']} ≤ {r['identity']['tol']:g}"
        else:
            exs = "—"
        o = r.get("oracle")
        cs = fmt(o["fos"], 5) if o and o.get("fos") is not None else (f"{o['program']} {o['version']}" if o else "—")
        p = r.get("published")
        ps = fmt(p["value"], 3) if p else "—"
        nota = r["notes"].split(". ")[0].rstrip(".")
        if r["id"] in dict(flagged):
            nota = "**MARCADA** · " + nota
        A(f"| `{r['id']}` | {r['gate']} | {r['capability']} | {r['model']['analysis']['slices']} | {exs} | {cs} | {ps} | {nota[:130].replace('|', '/')} |")
    A("")
    gates = Counter(e["gate"] for e in index)
    A("Filas por puerta: " + ", ".join(f"{g} {gates[g]}" for g in ("prototype", "published", "oracle", "identity", "bound", "diagnostic") if g in gates) + f"; total {len(index)}.\n")
    A("### Oráculo: cSlope `0f07e7a` (WASM) con el γw del modelo frente a las cifras del coordinador\n")
    A("| fila | `expected.fos` (γw igualado) | cifra del coordinador | desviación | γw por omisión (9,807) | referencia | desviación | xslope 1.1.0 |\n|---|---:|---:|---:|---:|---:|---:|---:|")
    for rid in ("AG2_usace_oraculo_bishop_n100", "AG2_usace_oraculo_mp_n100"):
        o = rows[rid]["oracle"]["settings"]
        A(f"| `{rid}` | {rows[rid]['oracle']['fos']:.8f} | {o['reference_coordinator_gamma_w_igualado']} | {o['dev_vs_reference_gamma_w_igualado']:+.1e} | "
          f"{o['fos_water_unit_weight_default_9_807']:.8f} | {o['reference_coordinator']} | {o['dev_vs_reference']:+.1e} | "
          f"{o['xslope']['fos']:.8f} ({o['xslope']['method']}, {o['xslope']['dev_vs_wasm']:+.1e}) |")
    A(f"\nsha256 del `.wasm`: `{wasm['sha']}`.\n")
    A("### Convergencia con n (fila Bishop, círculo (169,5; 210,0; 209,9), γw igualado)\n")
    A("| n | WASM | dovelas | prototipo | dovelas | xslope Bishop | xslope − prototipo |\n|---:|---:|---:|---:|---:|---:|---:|")
    for c in wasm["conv"]:
        A(f"| {c['n']} | {c['wasm']['fos']:.6f} | {c['wasm']['n_slices']} | {c['prototipo']['fos']:.6f} | {c['prototipo']['n_slices']} | {c['xslope']['fos']:.6f} | "
          f"{rel(c['xslope']['fos'], c['prototipo']['fos']):+.1e} |")
    A("\nEl DWW del WASM salta ±2e-4 con n, mientras que el prototipo y xslope convergen suavemente con un desfase estable de unos −4e-5.\n")
    A("### Oráculo fino: xslope 1.1.0 con N = 400 (E20b §8)\n")
    A("| fila | método de xslope | `expected.fos` | rel_tol | prototipo |\n|---|---|---:|---:|---|")
    for rid in ("AG2_usace_oraculo_xslope_bishop_n400", "AG2_usace_oraculo_xslope_spencer_n400"):
        r = rows[rid]
        pr = r.get("prototype")
        prs = f"{fmt(pr['fos'], 8)} ({pr['dev_vs_xslope']:+.1e})" if pr else "—"
        A(f"| `{rid}` | {r['oracle']['settings']['method']} | {r['expected']['fos']:.8f} | {r['expected']['rel_tol']:.0e} | {prs} |")
    A(f"\nTolerancia de convergencia de xslope: {XSLOPE_TOL:g} (`oracle.settings.tolerance` y `tolerance_como`).\n")
    A("### Cota `AG2_cota_usace`: desembalse real 103 → 24, `factor` 1,01\n")
    bp = rows["AG2_cota_usace"]["prototype"]
    xc = bp["xslope_max_circle"]
    A(f"- Pares: {bp['n_pairs']}, n = {bp['n_slices']}. Máximo medido {bp['max_rel_excess']:+.3%} en el círculo "
      f"({bp['max_rel_excess_circle'][0]:g}; {bp['max_rel_excess_circle'][1]:g}; {bp['max_rel_excess_circle'][2]:g}); "
      f"{bp['violations_gt_1e-9']} de {bp['n_pairs']} sobre el estático; mínimo {bp['min_rel_excess']:+.1%}.")
    A(f"- xslope 1.1.0 en ese círculo: DWW {xc['fos_dww']:.5f} frente a estático {xc['fos_estatico']:.5f} ({xc['rel_excess']:+.3%}).")
    A(f"- Mutación de control (F₂ en lugar del FS final): máximo {bp['mutation_no_stage3_max_rel_excess']:+.1%}; "
      f"{bp['mutation_no_stage3_pairs_gt_factor']} de {bp['n_pairs']} pares superarían 1,01.")
    A(f"- Información: con 24 → 24 el máximo era {bp['info_24_to_24']['max_rel_excess']:+.3%} "
      f"({bp['info_24_to_24']['violations_gt_1e-9']} de {bp['info_24_to_24']['n_pairs']}); esos pares no desembalsan.\n")
    A("### Filas marcadas de AG-2\n")
    if flagged:
        for rid, txt in flagged:
            A(f"- `{rid}`: {txt}")
    else:
        A("Ninguna: las cifras del WASM con el γw igualado coinciden con las del coordinador a ≤ 1e-5, las del γw por omisión con sus referencias a ≤ 1e-5, "
          "el espejo cierra a ≤ 1e-9, la cota de 1,01 se cumple y la mutación de control la rompe.")
    A("")
    A("### Filas de X57 que no se versionan\n")
    A("| fila de X57 | estado | nota |\n|---|---|---|")
    for a, b, c in NOT_VERSIONED:
        A(f"| `{a}` | {b} | {c} |")
    A("")
    A("### Diferencias contra X57\n")
    bad = [t for t in X57_CMP if round(t[2], t[4]) != round(t[3], t[4])]
    A(f"Cifras de X57 recalculadas aquí con los mismos ajustes (`analysis.tolerance` 1e-5, como X57; X57 las guarda redondeadas a 4 o 6 decimales): {len(X57_CMP)}; que difieren al redondear a los decimales de X57: {len(bad)}.\n")
    A("| fila | cifra | aquí | X57 | decimales |\n|---|---|---:|---:|---:|")
    for a, b, c, d, dec in sorted(X57_CMP, key=lambda t: -abs(t[2] - t[3]))[:10]:
        A(f"| `{a}` | {b} | {c:.10f} | {d:.10f} | {dec} |")
    A("\n(Se listan las 10 mayores diferencias absolutas.)\n")
    if base_ok is not None:
        A("### Comprobación con el CLI del candidato (`filas_ag2/base_ok.json`)\n")
        n_err = sum(1 for v in base_ok["filas"].values() if "error" in v)
        A(f"Cada fila, con `rapid_drawdown`, `drawdown` y `bbar` quitados y la versión 0.9, corre en el candidato `30805243` (ogs-core 0.7.0): es el estático con la línea de después. Errores: {n_err} de {len(base_ok['filas'])}. "
          "No es una referencia. `identidad_parte_comun` demuestra que la parte común de cada par de identidad da los mismos bytes de informe cuando la entrada es la misma.\n")
    A("### `drawdown_unidades.json`\n")
    A("Cifras exactas de G-5 y G-6 (d = 1379,1 psf, ψ = 18,239°), G-7, G-8 (3,5689), G-9 (σ′c de 100 a 20 000 psf), G-10 (Kc = Kf), G-11 de ida y vuelta (K = 1 a 3), los extremos de G-12 y la envolvente de 1970 (σi = 4129 psf), "
      "recalculadas por el generador, para las pruebas de unidad del motor (1e-12; G-5 y G-6 contra la figura a 0,1 %).\n")
    return "\n".join(L_)


# ------------------------------------------------------------------------------------------------ main
def generate(with_candidate=True):
    t = time.time()
    rows_usace()
    rows_bbar()
    rows_identity_misc()
    rows_bound()
    wasm = rows_oracle()
    rows_oracle_fino()
    print(f"[ag2 filas] {time.time() - t:.0f} s", file=sys.stderr, flush=True)
    index = [{"id": rid, "gate": ROWS[rid]["gate"], "capability": ROWS[rid]["capability"]} for rid in sorted(ROWS)]
    base_ok = None
    if with_candidate:
        t = time.time()
        base_ok = build_base_ok(BF.L.CLI)
        print(f"[ag2 base_ok] {time.time() - t:.0f} s", file=sys.stderr, flush=True)
    files = {}
    for rid in sorted(ROWS):
        files[f"filas_ag2/{rid}.json"] = dumps(ROWS[rid]) + "\n"
    files["filas_ag2/INDEX.json"] = dumps(index) + "\n"
    if base_ok is not None:
        files["filas_ag2/base_ok.json"] = dumps(clean(base_ok)) + "\n"
    files["drawdown_unidades.json"] = json.dumps(clean(unit_figures()), ensure_ascii=False, indent=1, allow_nan=False) + "\n"
    section = readme_section(index, ROWS, FLAGGED, base_ok, wasm)
    return files, index, section


def check_files(files, only_prefix=("filas_ag2/", "drawdown_unidades.json")):
    bad = []
    for rel_path, text in files.items():
        p = os.path.join(OUT_DIR, rel_path)
        if not os.path.exists(p) or open(p, encoding="utf-8").read() != text:
            bad.append(rel_path)
    on_disk = {f"filas_ag2/{f}" for f in os.listdir(ROWS_DIR)} if os.path.isdir(ROWS_DIR) else set()
    extra = sorted(on_disk - set(files))
    return bad, extra


def write_files(files):
    os.makedirs(ROWS_DIR, exist_ok=True)
    for f in os.listdir(ROWS_DIR):
        if f.endswith(".json"):
            os.unlink(os.path.join(ROWS_DIR, f))
    for rel_path, text in files.items():
        with open(os.path.join(OUT_DIR, rel_path), "w", encoding="utf-8", newline="\n") as f:
            f.write(text)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="regenera en memoria y sale con 1 si algún archivo de AG-2 difiere")
    ap.add_argument("--no-candidate", action="store_true", help="omite filas_ag2/base_ok.json")
    args = ap.parse_args()
    t0 = time.time()
    files, index, _ = generate(not args.no_candidate)
    if args.check:
        bad, extra = check_files(files)
        for b in bad:
            print(f"difiere: {b}")
        for e in extra:
            print(f"sobra: {e}")
        print(f"--check (AG-2): {len(files)} archivos, {len(bad)} difieren, {len(extra)} sobran ({time.time() - t0:.0f} s)")
        sys.exit(1 if (bad or extra) else 0)
    write_files(files)
    print(f"{len(index)} filas AG-2 escritas; marcadas: {[r for r, _ in FLAGGED] or 'ninguna'}; {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
