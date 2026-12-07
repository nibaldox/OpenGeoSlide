#!/usr/bin/env python3
"""AG-C · generador determinista de las filas de aceptación de AG-1 (presión de poros, formato v0.10).

Contrato: `briefs/10_CONTRATOS_AG.md` (F10.1 y F10.11). Escribe, junto a este archivo:

    filas/<id>.json   una fila por archivo (forma de F10.11)
    INDEX.json        lista ordenada de {id, gate, capability}
    base_ok.json      FS del CLI del candidato con los campos v0.10 quitados (versión 0.9; no es una referencia)
    README.md         tabla de filas, marcas y diferencias contra X56 (y la tabla de AG-2)

y, por medio de su hermano `build_filas_ag2.py` (desembalse rápido, enmienda E20b; se importa y se corre aquí):

    filas_ag2/<id>.json, filas_ag2/INDEX.json, filas_ag2/base_ok.json   filas de AG-2
    drawdown_unidades.json                                              cifras de G-5 a G-12 y de la envolvente de 1970

Uso (entorno del oráculo: cslope 0.1.0, scipy, shapely, numpy):

    env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python docs/ag/contrato/build_filas.py [--check] [--no-candidate]

Entorno (todas las rutas por variable; ninguna se escribe en los archivos generados):
    TMPDIR        scratch; por omisión `<home>/.hermes/profiles/open-geoslide/cache/scratch`
    CSLOPE_SRC    clon de cSlope en 0f07e7a (por omisión `$TMPDIR/cslope-src`); da el corpus `problems.ts`
    OGS_CANDIDATE CLI del candidato 30805243 (por omisión el de X56_lib: `_coord-bin/cand-30805243/ogs`)
    OGS_V07       CLI de v0.7.0 (solo para la fila D1; si falta, se omite esa columna)

`--check` regenera todo en memoria (AG-1 y AG-2) y sale con 1 si algún archivo difiere (o falta, o sobra una fila).
`--no-candidate` omite `base_ok.json` y `filas_ag2/base_ok.json` (y su verificación en `--check`).

Wrapper sobre X56_lib (no se copia ni se edita): se importa por ruta con TMPDIR apuntando a un directorio privado, de modo
que los `makedirs` de su importación no toquen `ag-coord/`; después se reasignan sus globales: `REPO` (casos y harness del
worktree actual, no `ag-int`), `WORK` (archivos temporales del CLI), `PROBLEMS_TS` (corpus de cSlope).
Las cifras de X56 no se copian: cada cifra se recalcula aquí; las de `X56_filas/` solo se usan para el cuadro de
diferencias del README.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import importlib.util
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import time

sys.dont_write_bytecode = True  # la importación de X56_lib/X56_run no debe dejar __pycache__ en docs/ag/prototipos/

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
X56_DIR = os.path.join(REPO, "docs", "ag", "prototipos", "X56")
OUT_DIR = HERE
ROWS_DIR = os.path.join(HERE, "filas")

REAL_TMP = os.environ.get("TMPDIR") or os.path.join(os.path.expanduser("~"), ".hermes/profiles/open-geoslide/cache/scratch")
WORKDIR = os.path.join(REAL_TMP, "ag-c-work")
os.makedirs(WORKDIR, exist_ok=True)


# ------------------------------------------------------------------------------------------------ wrapper de X56_lib
def _import_x56():
    os.environ["TMPDIR"] = WORKDIR  # los makedirs de la importación caen en el directorio privado
    try:
        spec = importlib.util.spec_from_file_location("X56_lib", os.path.join(X56_DIR, "X56_lib.py"))
        mod = importlib.util.module_from_spec(spec)
        sys.modules["X56_lib"] = mod
        spec.loader.exec_module(mod)
        spec_r = importlib.util.spec_from_file_location("X56_run", os.path.join(X56_DIR, "X56_run.py"))
        run = importlib.util.module_from_spec(spec_r)
        sys.modules["X56_run"] = run
        spec_r.loader.exec_module(run)  # solo sus funciones constructoras de modelos (v066d_model, mina_rows)
    finally:
        os.environ["TMPDIR"] = REAL_TMP
    mod.REPO = REPO
    mod.WORK = os.path.join(WORKDIR, "cli")
    os.makedirs(mod.WORK, exist_ok=True)
    src = os.environ.get("CSLOPE_SRC") or os.path.join(REAL_TMP, "cslope-src")
    mod.CSLOPE_SRC = src
    mod.PROBLEMS_TS = os.path.join(src, "packages/engine/src/verification/problems.ts")
    if os.environ.get("OGS_CANDIDATE"):
        mod.CLI = os.environ["OGS_CANDIDATE"]
    if os.environ.get("OGS_V07"):
        mod.CLI_V07 = os.environ["OGS_V07"]
    run.ROWS = os.path.join(WORKDIR, "x56_rows_unused")
    return mod, run


L, R = _import_x56()
np = L.np
rel = L.rel

N_ORACLE = 400  # F10.11: piso de la comparación ≈ 6e-5
N_LIGHT = 50  # identidad, monotonía y equilibrio: no comparan con cSlope
TOL_FIXED = 1e-12  # analysis.tolerance de los círculos fijos
TOL_EQ = 1e-9  # Spencer / Morgenstern-Price
BISHOP = ("bishop",)
CS_VERSION = {"program": "cslope", "version": "0.1.0", "source": "0f07e7a"}
CORPUS_FLAG = 1e-5
RTOL_GSAT = 3e-4  # F10.11: la única fila de oráculo con rel_tol propio (discrimina la regla «base», +9,9e-4)


# ------------------------------------------------------------------------------------------------ utilidades
def rnd(x, nd=10):
    return None if x is None else round(float(x), nd) + 0.0  # + 0.0 evita «-0.0»


def clean(o):
    """Tipos numpy -> Python; tuplas -> listas; NaN/inf no se admiten."""
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, np.generic):
        o = o.item()
    if isinstance(o, float) and not math.isfinite(o):
        raise ValueError("valor no finito en una fila")
    return o


def _scalar(x):
    return not isinstance(x, (dict, list))


def dumps(o, lvl=0):
    """JSON legible y determinista: arreglos de números en una línea, listas de pares/ternas una por línea."""
    ind = "  " * lvl
    if isinstance(o, dict):
        if not o:
            return "{}"
        items = [f"{ind}  {json.dumps(k, ensure_ascii=False)}: {dumps(v, lvl + 1)}" for k, v in o.items()]
        return "{\n" + ",\n".join(items) + "\n" + ind + "}"
    if isinstance(o, list):
        if not o:
            return "[]"
        if all(_scalar(x) for x in o):
            return "[" + ", ".join(dumps(x) for x in o) + "]"
        if all(isinstance(x, list) and all(_scalar(y) for y in x) for x in o):
            return "[\n" + ",\n".join(f"{ind}  {dumps(x)}" for x in o) + "\n" + ind + "]"
        return "[\n" + ",\n".join(f"{ind}  {dumps(x, lvl + 1)}" for x in o) + "\n" + ind + "]"
    return json.dumps(o, ensure_ascii=False, allow_nan=False)


def scrub(s: str) -> str:
    """Sin rutas en los textos de error: cualquier ruta absoluta queda como <ruta>."""
    s = re.sub(r"(?:/[\w.\-~@+]+){2,}/?", "<ruta>", s)
    return s.strip()[:300]


# ------------------------------------------------------------------------------------------------ modelos
def circle_of(m):
    s = m["analysis"]["surface"]
    return {k: s[k] for k in ("xc", "yc", "r")}


def prep(m, rid, title, notes, *, n, surface=None, search=None, methods=BISHOP, tol=TOL_FIXED):
    """Modelo v0.10 completo de una fila: version 0.10, meta propia, analysis con surface (o search), slices y methods."""
    m = clean(copy.deepcopy(m))
    m["version"] = "0.10"
    m["meta"] = {"id": rid, "title": title, "notes": notes}
    w = m.get("water") or {}
    # traducciones X56 -> F10.1
    ps = w.get("piezometrics")
    if ps:
        ps[:] = [p for p in ps if p["id"] != "dry"]  # «dry» es palabra reservada (F10.2.2): X56 declaraba una línea con ese id
        if not ps:
            w.pop("piezometrics")
    for g in w.get("pore_grids", []) or []:
        if g.get("outside") == "secondary":
            g["outside"] = "extrapolate"  # TPS global: se extrapola, declarado (F10.4)
    a = m["analysis"]
    new = {"methods": list(methods), "slices": n, "tolerance": tol,
           "max_iterations": a.get("max_iterations", 500), "min_m_alpha": a.get("min_m_alpha", 0.2)}
    if surface is not None:
        new["surface"] = {"type": "circle", **{k: surface[k] for k in ("xc", "yc", "r")}}
    else:
        new["search"] = copy.deepcopy(search or a["search"])
    for k, v in a.items():
        if k not in new and k not in ("surface", "search", "methods", "slices", "tolerance"):
            new[k] = v
    m["analysis"] = new
    validate_v10(m)
    return m


def validate_v10(m):
    """Reglas de F10.1-F10.5 que un generador puede comprobar (el motor las hará cumplir; aquí evitan filas inválidas)."""
    assert m.get("version") == "0.10"
    w = m.get("water") or {}
    mats = {x["id"]: x for x in m["materials"]}
    lines = {}
    for p in w.get("piezometrics", []) or []:
        assert p["id"] != "dry" and p["id"] not in lines, f"id de piezométrica inválido: {p['id']}"
        lines[p["id"]] = p["line"]
    grids = {}
    for g in w.get("pore_grids", []) or []:
        assert g["id"] not in grids and g["quantity"] in ("total_head", "pressure_head", "pore_pressure")
        assert g["interpolation"] in ("tin", "tps") and g.get("outside", "error") in ("error", "extrapolate")
        assert not (g.get("outside") == "extrapolate" and g["interpolation"] == "tin")
        pts = g["points"]
        assert 3 <= len(pts) <= 2000 and len({(p[0], p[1]) for p in pts}) == len(pts)
        (x0, y0), (x1, y1) = pts[0][:2], pts[1][:2]
        assert any((p[0] - x0) * (y1 - y0) - (p[1] - y0) * (x1 - x0) != 0 for p in pts[2:]), "puntos colineales"
        grids[g["id"]] = g
    for ln in list(lines.values()) + ([w["piezometric_line"]] if w.get("piezometric_line") else []):
        assert len(ln) >= 2 and all(ln[i][0] < ln[i + 1][0] for i in range(len(ln) - 1)), "línea inválida"
    has_default = bool(w.get("piezometric_line"))
    for mat in mats.values():
        pz, pg, ru = mat.get("piezometric"), mat.get("pore_grid"), mat.get("ru")
        if ru is not None:
            assert pz is None and pg is None, f"{mat['id']}: ru con piezometric/pore_grid"
        assert not (pg and pz)
        assert pz in (None, "dry") or pz in lines, f"{mat['id']}: id inexistente {pz}"
        assert pg is None or pg in grids
        hu = mat.get("hu")
        if hu is not None:
            assert hu == "auto" or 0 <= hu <= 1, "hu fuera de [0, 1]"
            assert ru is None and pg is None and pz != "dry" and mat["model"] != "undrained"
            assert pz in lines or has_default, f"{mat['id']}: hu sin línea"
        if mat.get("bbar") is not None:
            assert 0 <= mat["bbar"] <= 1 and mat["model"] != "undrained"
    for ld in m.get("loads", []) or []:
        if "excess_pore_pressure" in ld:
            assert ld["type"] == "udl"


def mirror(m):
    """Espejo x -> -x de todo el modelo (F10.11): regiones, líneas (x crece), grillas, cargas, superficie y dirección."""
    m = copy.deepcopy(m)
    for key in ("reinforcements", "anchors", "nails"):
        assert not m.get(key), f"el espejo no refleja {key}"
    for r in m["regions"]:
        r["polygon"] = [[0 - p[0], p[1]] for p in reversed(r["polygon"])]  # el orden se invierte: se conserva la orientación
    w = m.get("water") or {}
    if w.get("piezometric_line"):
        w["piezometric_line"] = [[0 - p[0], p[1]] for p in reversed(w["piezometric_line"])]
    for p in w.get("piezometrics", []) or []:
        p["line"] = [[0 - q[0], q[1]] for q in reversed(p["line"])]
    for g in w.get("pore_grids", []) or []:
        g["points"] = [[0 - q[0], q[1], q[2]] for q in g["points"]]
    for ld in m.get("loads", []) or []:
        assert ld["type"] == "udl"
        ld["x1"], ld["x2"] = 0 - ld["x2"], 0 - ld["x1"]
    a = m["analysis"]
    assert "search" not in a and "tension_crack" not in a and "seismic" not in a
    a["surface"]["xc"] = 0 - a["surface"]["xc"]
    flip = {"left_to_right": "right_to_left", "right_to_left": "left_to_right", "auto": "auto"}
    m["slope"]["direction"] = flip[m["slope"]["direction"]]
    return m


def without(m, *, hu=False, bbar=False, bbar_fill=False, excess=False, piezometric=False, pore_grid=False, piezometrics=False, pore_grids=False):
    """Copia del modelo sin los campos v0.10 indicados."""
    m = copy.deepcopy(m)
    for mat in m["materials"]:
        for flag, key in ((hu, "hu"), (bbar, "bbar"), (bbar_fill, "bbar_fill"), (piezometric, "piezometric"), (pore_grid, "pore_grid")):
            if flag:
                mat.pop(key, None)
    if excess:
        for ld in m.get("loads", []) or []:
            ld.pop("excess_pore_pressure", None)
    w = m.get("water")
    if w:
        if piezometrics:
            w.pop("piezometrics", None)
        if pore_grids:
            w.pop("pore_grids", None)
    return m


def head_for(m):
    """`porePressureHead` de cSlope según los Hu del modelo: auto en todos los materiales con línea -> phreatic-correction;
    sin Hu (o 1) -> vertical. Otra combinación no tiene oráculo."""
    hus = [mat.get("hu") for mat in m["materials"] if mat.get("hu") is not None]
    if not hus or all(h == 1 for h in hus):
        return "vertical"
    if all(h == "auto" for h in hus):
        return "phreatic-correction"
    raise ValueError("Hu sin equivalente en cSlope")


# ------------------------------------------------------------------------------------------------ oráculo cSlope
_CRACK = {"V082a": {"tensionCrackDepth": 3.3528}, "V082b": {"tensionCrackDepth": 3.3528, "tensionCrackWater": 0.54545}, "V082c": {}}


def cs_run_doc(doc, method=None, interslice=None):
    cs = L.cslope_mod()
    if method:
        doc["options"]["method"] = method
        if method == "Morgenstern-Price":
            doc["options"]["intersliceFunction"] = interslice or "half-sine"
    errs = [i for i in cs.validate(doc) if i.get("severity") == "error"]
    if errs:
        raise RuntimeError("cSlope: " + errs[0]["message"][:200])
    return cs.analyse(doc)


def cs_fixed(m, circle, n, head, method=None, tol=None, interslice=None):
    """cSlope sobre un círculo fijo. El harness pasa `analysis.tolerance` del modelo a cSlope; `tol` lo sustituye."""
    if tol is not None:
        m = copy.deepcopy(m)
        m["analysis"]["tolerance"] = tol
    doc, _ = L.to_cslope_v10(m, circle, nslices=n, head=head)
    r = cs_run_doc(doc, method, interslice)
    return float(r["minFOS"]), len(r["criticalSlices"])


def cs_search(m, n, head):
    doc, _ = L.to_cslope_v10(m, None, nslices=n, head=head)
    r = cs_run_doc(doc)
    cs = r["criticalSurface"]
    return float(r["minFOS"]), len(r["criticalSlices"]), {"xc": cs["cx"], "yc": cs["cy"], "r": cs["radius"]}


_PTXT = None


def corpus_definition(pid):
    """Definición propia del corpus de cSlope (problems.ts), como `coord_probe_oracle.py`."""
    global _PTXT
    if _PTXT is None:
        _PTXT = open(L.PROBLEMS_TS, encoding="utf-8").read()
    i = _PTXT.index(f'    id: "{pid}",')
    j = _PTXT.index("    definition: ", i) + len("    definition: ")
    obj, _ = json.JSONDecoder().raw_decode(_PTXT, j)
    return obj


def corpus_fos(pid, circle, n, head, tol=1e-5):
    d = json.loads(json.dumps(corpus_definition(pid)))
    d["customSearchPlanes"] = [{"cx": circle["xc"], "cy": circle["yc"], "radius": circle["r"]}]
    d["customPlanesOnly"] = True
    opts = {"method": "Bishop", "slices": n, "tolerance": tol, "maxIterations": 500, "searchMethod": "circular",
            "compositeSurfaces": False, "iterations": 1000, "refinedIterations": 500}
    if head:
        opts["porePressureHead"] = head
    opts.update(_CRACK.get(pid, {}))
    doc = {"format": "cslope-analysis", "formatVersion": 1, "definition": d, "options": opts}
    return float(cs_run_doc(doc)["minFOS"])


FLAGGED = []  # (id, texto)


def oracle(fos, nsl, settings, corpus=None, rid=None):
    s = dict(settings)
    if corpus is not None:
        mine = fos
        dev = rel(corpus, mine)
        s["corpus"] = {"problem": corpus_id_of(rid), "fos": rnd(corpus), "dev_rel": rnd(dev, 12), "flag_threshold": CORPUS_FLAG}
        if abs(dev) > CORPUS_FLAG:
            FLAGGED.append((rid, f"el corpus de cSlope difiere {dev:+.2e} de la conversión (umbral {CORPUS_FLAG:g})"))
    return {**CS_VERSION, "settings": s, "fos": rnd(fos), "n_slices": nsl}


def corpus_id_of(rid):
    return {"pz_V066d": "V066d", "hu_V082a": "V082a", "hu_V082b": "V082b", "hu_V082c": "V082c",
            "bbar_V104b": "V104b", "bbar_V104c": "V104c", "bbar_V104d": "V104d"}[rid]


def settings_fixed(n, head, circle, method="Bishop", tol=TOL_FIXED):
    return {"slices": n, "method": method, "surface": "circle fijo", "circle": {k: circle[k] for k in ("xc", "yc", "r")},
            "porePressureHead": head, "tolerance": tol}


# ------------------------------------------------------------------------------------------------ prototipo
def proto(m, circle, n, **kw):
    F, _, info = L.proto_fos(m, circle, n, u_arc=True, **kw)
    return F, info["n"]


def proto_block(F, nsl, **extra):
    return {"fos": rnd(F), "n_slices": nsl, **{k: (rnd(v) if isinstance(v, float) else v) for k, v in extra.items()}}


def row(rid, capability, gate, model, *, provenance, notes, expected=None, identity=None, series=None, expect=None, methods=None,
        residual_tol=None, oracle_=None, published=None, prototype=None):
    r = {"id": rid, "capability": capability, "gate": gate, "model": model}
    if expected is not None:
        r["expected"] = expected
    if identity is not None:
        r["identity"] = identity
    if series is not None:
        r["series"] = series
        r["expect"] = expect
    if methods is not None:
        r["methods"] = list(methods)
        r["residual_tol"] = residual_tol
    r["oracle"] = oracle_
    r["published"] = published
    r["prototype"] = prototype
    r["provenance"] = provenance
    r["notes"] = notes
    return clean(r)


def pub(value, source, method="bishop"):
    return {"value": value, "source": source, "method": method}


S2_27 = "Slide2, manual de verificación, problema 27 (Sharma 1996), "
# ------------------------------------------------------------------------------------------------ filas
ROWS_OUT: dict[str, dict] = {}
X56_CMP: list[tuple[str, str, float, float]] = []  # (fila, cifra, mía, X56)


def x56(name):
    with open(os.path.join(X56_DIR, "X56_filas", f"{name}.json"), encoding="utf-8") as f:
        return json.load(f)


def cmp56(rid, what, mine, theirs):
    X56_CMP.append((rid, what, float(mine), float(theirs)))


def add(r):
    assert r["id"] not in ROWS_OUT
    ROWS_OUT[r["id"]] = r


# ---------------- oráculo: piezométricas por material
def rows_pz():
    # V066d
    m0, circle = R.v066d_model()
    m = prep(m0, "pz_V066d", "V066d: muro MSE con agua; relleno y bloques secos, cimentación con la línea por defecto",
             "Fila AG-1 pz_V066d (X56_run.py: v066d_model). Dos fuentes de presión: `dry` en relleno y bloques; línea por defecto en la cimentación.",
             n=N_ORACLE, surface=circle)
    F, nsl = proto(m, circle, N_ORACLE)
    Fc, ncs = cs_fixed(m, circle, N_ORACLE, "vertical")
    Fcorp = corpus_fos("V066d", circle, N_ORACLE, None, TOL_FIXED)
    # control contra X56 (N = 50)
    m50 = prep(m0, "pz_V066d", "x", "x", n=50, surface=circle)
    x = x56("pz_V066d")
    cmp56("pz_V066d", "prototipo N=50", proto(m50, circle, 50)[0], x["prototype"]["bishop"])
    cmp56("pz_V066d", "cSlope N=50 (tol 1e-5)", cs_fixed(m50, circle, 50, "vertical", tol=1e-5)[0], x["oracle"]["bishop"])
    add(row("pz_V066d", "piezometrics", "oracle", m, provenance="X56_run.py sec_pz (pz_V066d) + v066d_model; corpus cSlope V066d (problems.ts)",
            notes="Reproduce V066d (publicado 1,01, Program D) con una línea `dry` en relleno y bloques. Traducción X56: X56 declaraba una línea con id «dry» "
                  "(y = −100); en v0.10 «dry» es palabra reservada (F10.2), así que la fila usa solo `piezometric: \"dry\"`. El salto vertical de la línea por defecto "
                  "va en 1 mm (x estrictamente creciente).",
            expected={"method": "bishop", "fos": rnd(Fc), "rel_tol": 1e-3},
            oracle_=oracle(Fc, ncs, settings_fixed(N_ORACLE, "vertical", circle), corpus=Fcorp, rid="pz_V066d"),
            published=pub(1.01, "Leshchinsky & Han (2004), Program D (cSlope V066d)"), prototype=proto_block(F, nsl)))

    # minas
    for kind in ("2u", "seca"):
        mm, c0 = R.mina_rows(kind)
        rid = f"pz_mina_{kind}_fijo"
        m = prep(mm, rid, f"Pared de rajo sintética «{kind}», círculo fijo",
                 f"Fila AG-1 {rid} (X56_run.py: mina_rows). Círculo fijo = crítico del CLI del candidato en el modelo v0.9 (solo el lago).",
                 n=N_ORACLE, surface=c0)
        F, nsl = proto(m, c0, N_ORACLE)
        Fc, ncs = cs_fixed(m, c0, N_ORACLE, "vertical")
        x = x56(rid)
        cmp56(rid, "prototipo N=400", F, x["prototype"]["bishop_N400"])
        cmp56(rid, "cSlope N=400 (tol 1e-5)", cs_fixed(m, c0, N_ORACLE, "vertical", tol=1e-5)[0], x["oracle"]["bishop_N400"])
        add(row(rid, "piezometrics", "oracle", m, provenance=f"X56_run.py sec_pz ({rid}) + mine_wall/mina_rows",
                notes="Modelo sintético de X56 (SI). Piso de la comparación con N = 400: ≈ 6e-5.",
                expected={"method": "bishop", "fos": rnd(Fc), "rel_tol": 1e-3},
                oracle_=oracle(Fc, ncs, settings_fixed(N_ORACLE, "vertical", c0)), prototype=proto_block(F, nsl)))

    # regla de la columna γsat
    mm, _ = R.mina_rows("2u")
    c = {"xc": 22.3125, "yc": 72.66709064732963, "r": 73.07256476930874}
    m = prep(mm, "pz_regla_columna_gsat", "Regla de la columna γsat: cada tramo pesa γsat bajo la línea de su material",
             "Fila AG-1 pz_regla_columna_gsat (X56_run.py sec_pz). Círculo que cruza el contacto A/B del modelo «2u».", n=N_ORACLE, surface=c)
    F, nsl = proto(m, c, N_ORACLE, rule="tramo")
    Fb, _ = proto(m, c, N_ORACLE, rule="base")
    Fc, ncs = cs_fixed(m, c, N_ORACLE, "vertical")
    x = x56("pz_regla_columna_gsat")["prototype"]["por_N"]["400"]
    cmp56("pz_regla_columna_gsat", "prototipo «tramo» N=400", F, x["tramo"]["FS"])
    cmp56("pz_regla_columna_gsat", "prototipo «base» N=400", Fb, x["base"]["FS"])
    cmp56("pz_regla_columna_gsat", "cSlope N=400 (tol 1e-5)", cs_fixed(m, c, N_ORACLE, "vertical", tol=1e-5)[0], x["cslope"])
    add(row("pz_regla_columna_gsat", "piezometrics", "oracle", m, provenance="X56_run.py sec_pz (pz_regla_columna_gsat)",
            notes=(f"rel_tol 3e-4 (F10.11), no 1e-3: con N = 400 la regla adoptada «tramo» (cada tramo pesa γsat bajo la línea de su material; F10.2.5) queda en {rel(F, Fc):+.1e} "
                   f"de cSlope y la alternativa «línea del material de la base» (cifra en `prototype.fos_regla_base`) en {rel(Fb, Fc):+.1e}; con 1e-3 la fila no distinguiría entre las dos reglas. "
                   "El margen de 3e-4 sobre la regla adoptada es de ≈ 4 veces (el piso de la comparación con N = 400 es ≈ 6e-5)."),
            expected={"method": "bishop", "fos": rnd(Fc), "rel_tol": RTOL_GSAT},
            oracle_=oracle(Fc, ncs, settings_fixed(N_ORACLE, "vertical", c)),
            prototype=proto_block(F, nsl, fos_regla_base=Fb, desv_regla_base=rel(Fb, Fc))))


# ---------------- Hu
V082_NOTES = {
    "a": "V082a hoy corre con la altura vertical y la nota PHREATIC_NOTE; con Hu `auto` pasa a v0.10. Grieta seca de 11 ft en `analysis.tension_crack`.",
    "b": "V082b hoy corre con la altura vertical y la nota PHREATIC_NOTE; con Hu `auto` pasa a v0.10. Grieta con 6 ft de agua (`water_fill` 0,54545).",
    "c": "V082c está retenido hoy por el material `undrained` con su = 0 (capa de resistencia cero); el motor lo acepta. Pasa a v0.10 con Hu `auto`.",
}


def rows_hu():
    pubv = {"a": (1.532, "tabla 27.4 (grieta seca de 11 ft)"), "b": (1.511, "problema 27 con grieta con 6 ft de agua"), "c": (1.396, "tabla 27.2 (círculo único)")}
    for v in "abc":
        base = L.v082_model(v)
        circle = circle_of(base)
        rid = f"hu_V082{v}"
        m = prep(base, rid, f"V082{v} (Slide2 #27): Hu automático", f"Fila AG-1 {rid} (X56_run.py sec_hu). Círculo fijo del caso; Hu `auto` = `phreatic-correction` de cSlope.",
                 n=N_ORACLE, surface=circle)
        head = head_for(m)
        F, nsl = proto(m, circle, N_ORACLE)
        Fc, ncs = cs_fixed(m, circle, N_ORACLE, head)
        Fcorp = corpus_fos(f"V082{v}", circle, N_ORACLE, head, TOL_FIXED)
        x = x56(rid)["prototype"]["resultados"]["hu_auto_N400"]
        cmp56(rid, "prototipo N=400", F, x["proto"])
        cmp56(rid, "cSlope N=400 (tol 1e-5)", cs_fixed(m, circle, N_ORACLE, head, tol=1e-5)[0], x["cslope"])
        orc = oracle(Fc, ncs, settings_fixed(N_ORACLE, head, circle), corpus=Fcorp, rid=rid)
        proto_b = proto_block(F, nsl)
        add(row(rid, "hu", "oracle", m, provenance="X56_run.py sec_hu (hu_V082" + v + ")",
                notes=V082_NOTES[v],
                expected={"method": "bishop", "fos": rnd(Fc), "rel_tol": 1e-3}, oracle_=orc, prototype=proto_b,
                published=pub(pubv[v][0], S2_27 + pubv[v][1])))
        add(row(f"pub_hu_V082{v}", "hu", "published", m, provenance="X56_run.py sec_hu (hu_V082" + v + "); publicado: " + S2_27.strip(", "),
                notes=f"Misma geometría y círculo que {rid}; el esperado es la cifra publicada de Slide2 (Bishop). Cifra de cSlope en `oracle`.",
                expected={"method": "bishop", "fos": pubv[v][0], "rel_tol": 1e-2}, oracle_=orc,
                published=pub(pubv[v][0], S2_27 + pubv[v][1]), prototype=proto_b))
        ROWS_OUT[f"pub_hu_V082{v}"]["model"]["meta"] = {"id": f"pub_hu_V082{v}", "title": f"V082{v} (Slide2 #27) publicado: Hu automático", "notes": f"Fila AG-1 pub_hu_V082{v}; modelo idéntico a hu_V082{v}."}

    # fuera de rango
    base = L.v082_model("c")
    circle = circle_of(base)
    mc = copy.deepcopy(base)
    mc["water"]["piezometric_line"] = [[11.5824, 19.2024], [31.635192, 24.999696]]
    m = prep(mc, "hu_fuera_de_rango", "Hu automático con la línea más corta que la superficie",
             "Fila AG-1 hu_fuera_de_rango (X56_run.py sec_hu): la línea cubre x = 11,6-31,6; fuera se prolonga en horizontal (α = 0).", n=N_ORACLE, surface=circle)
    F, nsl = proto(m, circle, N_ORACLE)
    Fc, ncs = cs_fixed(m, circle, N_ORACLE, "phreatic-correction")
    x = x56("hu_fuera_de_rango")["prototype"]["resultados"]["auto"]
    cmp56("hu_fuera_de_rango", "prototipo N=400", F, x["proto"])
    cmp56("hu_fuera_de_rango", "cSlope N=400 (tol 1e-5)", cs_fixed(m, circle, N_ORACLE, "phreatic-correction", tol=1e-5)[0], x["cslope"])
    add(row("hu_fuera_de_rango", "hu", "oracle", m, provenance="X56_run.py sec_hu (hu_fuera_de_rango)",
            notes="Fuera del rango de la línea: prolongación horizontal y aviso de prolongación (F10.2.3); los vértices de la línea son bordes de dovela (F10.2.4).",
            expected={"method": "bishop", "fos": rnd(Fc), "rel_tol": 1e-3}, oracle_=oracle(Fc, ncs, settings_fixed(N_ORACLE, "phreatic-correction", circle)),
            prototype=proto_block(F, nsl)))

    # V051 (Bishop circular sobre el círculo crítico de cSlope)
    c = L.load_case("V051")["model"]
    m0 = copy.deepcopy(c)
    m0["version"] = "0.10"
    m0["analysis"] = {"methods": ["bishop"], "slices": 50, "tolerance": 1e-5, "max_iterations": 500, "min_m_alpha": 0.2,
                      "search": {"type": "circular_entry_exit", "n_entry": 20, "n_exit": 20, "n_radius": 20, "max_radius_factor": 5.0, "min_width": None, "refine": True}}
    for mat in m0["materials"]:
        mat["hu"] = "auto"
    _, _, cs_c = cs_search(m0, 50, "phreatic-correction")
    m = prep(m0, "hu_V051", "ACADS 4 (V051): Hu automático, Bishop circular",
             "Fila AG-1 hu_V051 (X56_run.py sec_hu). Círculo fijo = crítico de la búsqueda Bishop de cSlope (phreatic-correction).", n=N_ORACLE, surface=cs_c)
    F, nsl = proto(m, cs_c, N_ORACLE)
    Fc, ncs = cs_fixed(m, cs_c, N_ORACLE, "phreatic-correction")
    x = x56("hu_V051")["prototype"]["resultados"]["hu_auto_N400"]
    cmp56("hu_V051", "prototipo N=400", F, x["proto"])
    cmp56("hu_V051", "cSlope N=400 (tol 1e-5)", cs_fixed(m, cs_c, N_ORACLE, "phreatic-correction", tol=1e-5)[0], x["cslope"])
    add(row("hu_V051", "hu", "oracle", m, provenance="X56_run.py sec_hu (hu_V051)",
            notes="La cifra publicada de V051 (0,707) es Spencer no circular optimizado: no es comparable con esta fila Bishop circular; se prueba al integrar y se retiene con su causa si no entra (F10.11).",
            expected={"method": "bishop", "fos": rnd(Fc), "rel_tol": 1e-3}, oracle_=oracle(Fc, ncs, settings_fixed(N_ORACLE, "phreatic-correction", cs_c)),
            published=pub(0.707, "ACADS 4 (Giam & Donald 1989), programa A optimizado; no comparable con Bishop circular", "spencer_no_circular"),
            prototype=proto_block(F, nsl)))

    # V082d: publicado, búsqueda
    base = L.v082_model("d")
    m = prep(base, "pub_hu_V082d_busqueda", "V082d (Slide2 #27): Hu automático, búsqueda con límites de entrada y salida",
             "Fila AG-1 pub_hu_V082d_busqueda (X56_run.py sec_hu): la búsqueda de V082d con límites de entrada y salida.", n=50, search=base["analysis"]["search"], tol=1e-5)
    Fcs, ncs, cs_c = cs_search(m, 50, "phreatic-correction")
    mf = copy.deepcopy(m)
    mf["analysis"].pop("search")
    mf2 = None
    for dx in (0.0, 0.01, -0.01, 0.03, -0.03, 0.1):  # el círculo de cSlope termina en un vértice del terreno: el motor lo rechaza a veces
        cc = dict(cs_c)
        cc["xc"] += dx
        mf["analysis"]["surface"] = {"type": "circle", **cc}
        try:
            Fp_at, _ = proto(mf, cc, 50)
            cs_c = cc
            break
        except RuntimeError:
            continue
    Fq, cq, nev = L.proto_search(mf, cs_c, nslices=50, maxfev=100, u_arc=True)
    x = x56("hu_V082d")
    cmp56("pub_hu_V082d_busqueda", "cSlope búsqueda N=50", Fcs, x["oracle"]["minFOS_busqueda"])
    cmp56("pub_hu_V082d_busqueda", "prototipo mínimo local", Fq, x["prototype"]["minimo_local_prototipo"])
    add(row("pub_hu_V082d_busqueda", "hu", "published", m, provenance="X56_run.py sec_hu (hu_V082d)",
            notes="Búsqueda circular con límites de entrada y salida, 50 dovelas (como los casos del repo). El mínimo de cSlope con 8000 iteraciones queda bajo el publicado: es de la búsqueda, no de la regla de Hu.",
            expected={"method": "bishop", "fos": 1.376, "rel_tol": 2e-2},
            oracle_={**CS_VERSION, "settings": {"slices": 50, "method": "Bishop", "surface": "búsqueda circular de cSlope", "porePressureHead": "phreatic-correction", "circle": cs_c, "tolerance": 1e-5},
                     "fos": rnd(Fcs), "n_slices": ncs},
            published=pub(1.376, S2_27 + "tabla 27.3 (búsqueda)"),
            prototype=proto_block(Fq, 50, circulo=cq, evaluaciones=nev, fos_en_circulo_de_cslope=Fp_at)))


# ---------------- B̄
BBAR_PUB = {"b": 1.77, "c": 1.47, "d": 1.33}


def rows_bbar():
    for step in "bcd":
        base = L.v104_model(step)
        loads = base.get("loads", [])
        rid = f"bbar_V104{step}"
        m_search = prep(base, "tmp", "tmp", "tmp", n=50, search=base["analysis"]["search"], tol=1e-5)
        Fs_search, ns_search, cs_c = cs_search(m_search, 50, "vertical")
        m = prep(base, rid, f"V104{step}: B̄ (terraplén sobre arcilla, tutorial de B̄)",
                 f"Fila AG-1 {rid} (X56_run.py sec_bbar). Círculo fijo = crítico de la búsqueda de cSlope; forma F3 con regla de zona «all».", n=N_ORACLE, surface=cs_c)
        cb = L.bbar_cb(form="F3", zone="all", loads=loads)
        F, nsl = proto(m, cs_c, N_ORACLE, extra_cb=cb)
        Fc, ncs = cs_fixed(m, cs_c, N_ORACLE, "vertical")
        Fcorp = corpus_fos(f"V104{step}", cs_c, N_ORACLE, None, TOL_FIXED)
        x = x56(rid)["prototype"]["resultados"]["N400_F3_all"]
        cmp56(rid, "prototipo N=400", F, x["proto"])
        cmp56(rid, "cSlope N=400 (tol 1e-5)", cs_fixed(m, cs_c, N_ORACLE, "vertical", tol=1e-5)[0], x["cslope"])
        orc = oracle(Fc, ncs, settings_fixed(N_ORACLE, "vertical", cs_c), corpus=Fcorp, rid=rid)
        add(row(rid, "bbar", "oracle", m, provenance=f"X56_run.py sec_bbar ({rid}); corpus cSlope V104{step}",
                notes={"b": "B̄ por el peso del relleno (`bbar_fill`).", "c": "Más una carga de 10 kPa en la cresta con `excess_pore_pressure`.",
                       "d": "Más `ru` = 0,4 en el relleno (A2: aditivo)."}[step],
                expected={"method": "bishop", "fos": rnd(Fc), "rel_tol": 1e-3}, oracle_=orc,
                published=pub(BBAR_PUB[step], "Tutorial de B̄ de Slide2 (programa comercial A), V104" + step + " de cSlope"), prototype=proto_block(F, nsl)))
        # publicado, búsqueda (la del caso V104a)
        pid = f"pub_bbar_V104{step}_busqueda"
        mp = prep(base, pid, f"V104{step}: B̄, búsqueda del caso", f"Fila AG-1 {pid}; modelo de {rid} con la búsqueda que usa hoy V104a (20×20×20, refine).",
                  n=50, search=base["analysis"]["search"], tol=1e-5)
        Fq, cq, nev = L.proto_search(mp_fixed(mp, cs_c), cs_c, nslices=50, maxfev=100, u_arc=True, cb_factory=lambda c, loads=loads: L.bbar_cb(form="F3", zone="all", loads=loads))
        x56r = x56(rid)
        cmp56(pid, "cSlope búsqueda N=50", Fs_search, x56r["oracle"]["minFOS_busqueda"])
        cmp56(pid, "prototipo mínimo local", Fq, x56r["prototype"]["minimo_local_con_B"])
        add(row(pid, "bbar", "published", mp, provenance=f"X56_run.py sec_bbar ({rid}: minimo_local_con_B)",
                notes="Búsqueda circular del caso V104a (50 dovelas). El mínimo local del prototipo parte del círculo crítico de cSlope.",
                expected={"method": "bishop", "fos": BBAR_PUB[step], "rel_tol": 2e-2},
                oracle_={**CS_VERSION, "settings": {"slices": 50, "method": "Bishop", "surface": "búsqueda circular de cSlope", "porePressureHead": "vertical", "circle": cs_c, "tolerance": 1e-5},
                         "fos": rnd(Fs_search), "n_slices": ns_search},
                published=pub(BBAR_PUB[step], "Tutorial de B̄ de Slide2 (programa comercial A)"), prototype=proto_block(Fq, 50, circulo=cq, evaluaciones=nev)))


def mp_fixed(m, circle):
    f = copy.deepcopy(m)
    f["analysis"].pop("search", None)
    f["analysis"]["surface"] = {"type": "circle", **circle}
    return f


# ---------------- grilla
def rows_grid():
    # publicado: Slide2 #13 (TPS, geometría pública con las etiquetas redondeadas)
    base = L.slide2_13_model(exact=False)
    circle = {"xc": 25.740, "yc": 14.650, "r": 9.968}
    N13 = 400  # E20o: como las demás filas publicadas de círculo fijo (Slide2 usa 25: ver `limitaciones.md`)
    pts = [tuple(p) for p in base["water"]["pore_grids"][0]["points"]]
    wtl = [tuple(p) for p in base["water"]["piezometric_line"]]

    def grid_proto(m, n, circle, wtl, pts, gid, quantity="pore_pressure", arc=True):
        gr = L.PoreGrid(pts, quantity, "tps", "secondary", m["water"]["unit_weight"])
        mat_grid = {mt["id"]: gid for mt in m["materials"] if mt.get("pore_grid")}
        # `arc`: la convención de X56 (la presión en el arco bajo x_m); `arc=False` es la del motor: la cuerda de la base (E20o §1).
        cb = L.grid_cb({gid: gr}, mat_grid, wt_line=wtl, u_arc_circle=circle if arc else None, gw=m["water"]["unit_weight"])
        return proto(m, circle, n, extra_cb=cb)

    m25 = prep(base, "pub_grid_S2_13", "", "", n=25, surface=circle)
    m = prep(base, "pub_grid_S2_13", "Slide2 #13 (Cubzac-les-Ponts): grilla de presión de poros con TPS",
             "Fila AG-1 pub_grid_S2_13 (X56_run.py sec_grid). Geometría pública del manual (Fig. 13.1: cresta 13,5 y pie 27, etiquetas redondeadas), 44 puntos de la Tabla 13.2.",
             n=N13, surface=circle)
    # E20o: la fila es con N = 400 y la presión en la cuerda (la convención del motor); la cifra de X56 (N = 25, arco) se sigue
    # recalculando aparte para el cuadro de diferencias.
    F25, _ = grid_proto(m25, 25, circle, wtl, pts, "g13")
    x = x56("grid_S2_13")["prototype"]["resultados"]["tps/-/WT"]
    cmp56("pub_grid_S2_13", "prototipo TPS N=25", F25, x["FS"])
    F, nsl = grid_proto(m, N13, circle, wtl, pts, "g13", arc=False)
    add(row("pub_grid_S2_13", "pore_grid", "published", m, provenance="X56_run.py sec_grid (grid_S2_13)",
            notes="Traducción X56: `outside: \"secondary\"` -> `\"extrapolate\"` (TPS global; las bases entre y = 7,2 y la freática en y = 8 quedan sobre la envolvente de los puntos). "
                  "400 dovelas y la presión en la cuerda de la base (E20o; Slide2 usa 25, con las que el motor queda a +1,18 %: `limitaciones.md`). Referencia independiente de Pilot et al.: 1,24. Sin oráculo ejecutable de grillas (cSlope y xslope no las leen).",
            expected={"method": "bishop", "fos": 1.314, "rel_tol": 1e-2},
            oracle_=None, published=pub(1.314, "Slide2, manual de verificación, problema 13 (Cubzac-les-Ponts), tabla 13.3"), prototype=proto_block(F, nsl, desv_vs_publicado=rel(F, 1.314))))

    # diagnóstico: Slide2 #12 (retenido −5,3 %)
    base = L.slide2_12_model(exact=False)
    circle12 = {"xc": 25.193, "yc": 15.283, "r": 7.715}
    pts = [tuple(p) for p in base["water"]["pore_grids"][0]["points"]]
    wtl = [tuple(p) for p in base["water"]["piezometric_line"]]
    m = prep(base, "grid_S2_12", "Slide2 #12 (Lanester): grilla de presión de poros con TPS, retenido",
             "Fila AG-1 grid_S2_12 (X56_run.py sec_grid). Retenido: −5,3 % frente a Slide2, sin causa identificada. Tabla 12.2 (22 puntos), grieta seca de 4 m.", n=30, surface=circle12)
    F, nsl = grid_proto(m, 30, circle12, wtl, pts, "g12")
    x = x56("grid_S2_12")["prototype"]["resultados"]["tps/-/WT"]
    cmp56("grid_S2_12", "prototipo TPS N=30", F, x["FS"])
    m400 = prep(base, "grid_S2_12", "x", "x", n=N_ORACLE, surface=circle12)
    F400, _ = grid_proto(m400, N_ORACLE, circle12, wtl, pts, "g12")
    add(row("grid_S2_12", "pore_grid", "diagnostic", m, provenance="X56_run.py sec_grid (grid_S2_12)",
            notes="Retenido (F10.11, tercera pata): −5,3 % con TPS, sin causa identificada. Traducción X56: `outside: \"secondary\"` -> `\"extrapolate\"`. 30 dovelas como Slide2; `prototype.fos_N400` con 400.",
            oracle_=None, published=pub(1.069, "Slide2, manual de verificación, problema 12 (Lanester), tabla 12.3"),
            prototype=proto_block(F, nsl, desv_vs_publicado=rel(F, 1.069), fos_N400=F400)))

    # identidad: grilla desde la línea (TIN, columnas en los vértices)
    base = L.v082_model("c")
    base["materials"][0].pop("hu")
    circle = circle_of(base)
    line = [tuple(p) for p in base["water"]["piezometric_line"]]
    gw = base["water"]["unit_weight"]
    ys = [float(y) for y in np.linspace(0, 35, 15)]
    gpts = L.grid_from_line(line, gw, xs=[p[0] for p in line], ys=ys, quantity="total_head")
    ref = prep(base, "grid_identidad_desde_linea", "V082c con la línea por defecto (referencia)", "Referencia de grid_identidad_desde_linea: sin grilla.", n=N_LIGHT, surface=circle)
    mg = copy.deepcopy(ref)
    mg["water"]["pore_grids"] = [{"id": "gl", "quantity": "total_head", "points": [list(p) for p in gpts], "interpolation": "tin", "outside": "error"}]
    mg["materials"][0]["pore_grid"] = "gl"
    mg["meta"] = {"id": "grid_identidad_desde_linea", "title": "V082c con una grilla TIN generada desde la línea", "notes": "Fila AG-1 grid_identidad_desde_linea (X56_run.py sec_grid)."}
    validate_v10(mg)
    Fl, nsl = proto(ref, circle, N_LIGHT)
    gr = L.PoreGrid(gpts, "total_head", "tin", "secondary", gw)
    cb = L.grid_cb({"gl": gr}, {"soil_1": "gl"}, wt_line=line, u_arc_circle=circle, gw=gw)
    Fg, _ = proto(mg, circle, N_LIGHT, extra_cb=cb)
    add(row("grid_identidad_desde_linea", "pore_grid", "identity", mg, provenance="X56_run.py sec_grid (grid_identidad_desde_linea)",
            notes="Carga total H = y_línea(x) en 15 cotas (0-35) con columnas en los vértices de la línea (más una fila sobre la línea): TIN es exacto (0 a 1,6e-16 en X56). "
                  "La línea por defecto se conserva: u = 0 sobre ella y la grilla debajo (F10.4); γsat bajo la línea por defecto (F10.2.5).",
            identity={"reference_model": ref, "compare": "fos_rel", "tol": 1e-12}, prototype=proto_block(Fg, nsl, fos_linea=Fl, dif_rel=rel(Fg, Fl)),
            oracle_=None, published=None))


# ---------------- identidad
def same_meta(ref, mod):
    """Par de `report_bytes`: el modelo y su referencia llevan el mismo `meta`, de modo que solo difiere el campo v0.10."""
    ref = copy.deepcopy(ref)
    ref["meta"] = copy.deepcopy(mod["meta"])
    return ref


def rows_identity():
    c = L.v082_model("c")
    circle = circle_of(c)
    # hu: 1 frente a sin campo
    ref = prep(without(c, hu=True), "id_hu1", "V082c sin Hu (referencia)", "Referencia de id_hu1.", n=N_LIGHT, surface=circle)
    mod = copy.deepcopy(ref)
    mod["materials"][0]["hu"] = 1
    mod["meta"] = {"id": "id_hu1", "title": "V082c con hu: 1", "notes": "Fila AG-1 id_hu1: `hu: 1` frente a sin campo (F10.1: neutro bit a bit)."}
    validate_v10(mod)
    Fp, nsl = proto(mod, circle, N_LIGHT)
    Fr, _ = proto(ref, circle, N_LIGHT)
    add(row("id_hu1", "hu", "identity", mod, provenance="X56_run.py sec_hu (hu_constantes: Hu = 1 igual a sin campo); F10.11",
            notes="`hu: 1` debe dar los mismos bytes de informe que el modelo sin el campo.",
            identity={"reference_model": same_meta(ref, mod), "compare": "report_bytes", "tol": 0}, prototype=proto_block(Fp, nsl, dif_rel=rel(Fp, Fr)), oracle_=None, published=None))

    # bbar: 0 frente a sin campo
    b = L.v104_model("c")
    ref = prep(without(b, bbar=True, bbar_fill=True, excess=True), "id_bbar0", "V104c sin campos de B̄ (referencia)", "Referencia de id_bbar0.", n=N_LIGHT,
               surface=circle_of_cs("c"))
    mod = copy.deepcopy(ref)
    for mat in mod["materials"]:
        if mat["id"] != "embankment":
            mat["bbar"] = 0
    mod["meta"] = {"id": "id_bbar0", "title": "V104c con bbar: 0", "notes": "Fila AG-1 id_bbar0: `bbar: 0` en las arcillas frente a sin campo (F10.5: el término se omite)."}
    validate_v10(mod)
    add(row("id_bbar0", "bbar", "identity", mod, provenance="X56_run.py sec_bbar (v104_model); F10.5 y F10.11",
            notes="`bbar: 0` debe dar los mismos bytes de informe que el modelo sin el campo.",
            identity={"reference_model": same_meta(ref, mod), "compare": "report_bytes", "tol": 0}, oracle_=None, published=None, prototype=None))

    # excess_pore_pressure: false frente a sin campo (con B̄ activo en los materiales)
    ref = prep(without(b, excess=True), "id_excess_false", "V104c sin excess_pore_pressure (referencia)", "Referencia de id_excess_false.", n=N_LIGHT, surface=circle_of_cs("c"))
    mod = copy.deepcopy(ref)
    for ld in mod["loads"]:
        ld["excess_pore_pressure"] = False
    mod["meta"] = {"id": "id_excess_false", "title": "V104c con excess_pore_pressure: false", "notes": "Fila AG-1 id_excess_false: `excess_pore_pressure: false` frente a sin campo (B̄ y relleno siguen activos)."}
    validate_v10(mod)
    add(row("id_excess_false", "bbar", "identity", mod, provenance="X56_run.py sec_bbar (v104_model); F10.1 y F10.11",
            notes="`excess_pore_pressure: false` debe dar los mismos bytes de informe que el modelo sin el campo; los materiales conservan `bbar` y `bbar_fill`.",
            identity={"reference_model": same_meta(ref, mod), "compare": "report_bytes", "tol": 0}, oracle_=None, published=None, prototype=None))

    # línea propia idéntica a la por defecto
    ref = prep(without(c, hu=True), "id_linea_igual_defecto", "V082c sin línea propia (referencia)", "Referencia de id_linea_igual_defecto.", n=N_LIGHT, surface=circle)
    mod = copy.deepcopy(ref)
    mod["water"]["piezometrics"] = [{"id": "copia", "line": copy.deepcopy(mod["water"]["piezometric_line"])}]
    mod["materials"][0]["piezometric"] = "copia"
    mod["meta"] = {"id": "id_linea_igual_defecto", "title": "V082c con una línea propia idéntica a la por defecto",
                   "notes": "Fila AG-1 id_linea_igual_defecto: `piezometric: \"copia\"` con una línea igual a la por defecto frente a sin campo (F10.1)."}
    validate_v10(mod)
    Fp, nsl = proto(mod, circle, N_LIGHT)
    Fr, _ = proto(ref, circle, N_LIGHT)
    add(row("id_linea_igual_defecto", "piezometrics", "identity", mod, provenance="F10.1 (valores neutros) y F10.11; modelo de X56_run.py sec_hu (v082_model)",
            notes="Una línea propia idéntica a la por defecto debe dar los mismos bytes de informe que el modelo sin el campo (cada vértice sigue siendo borde de dovela; γsat bajo la misma línea).",
            identity={"reference_model": same_meta(ref, mod), "compare": "report_bytes", "tol": 0}, prototype=proto_block(Fp, nsl, dif_rel=rel(Fp, Fr)), oracle_=None, published=None))

    # espejos
    def mirror_row(rid, cap, orig, title, prov, note, proto_kw=None):
        mir = mirror(orig)
        mir["meta"] = {"id": rid, "title": title, "notes": f"Fila AG-1 {rid}: espejo x -> −x del modelo de referencia (`identity.reference_model`)."}
        validate_v10(mir)
        c0 = orig["analysis"]["surface"]
        Fo, nsl = proto(orig, c0, N_LIGHT, **(proto_kw(orig) if proto_kw else {}))
        cm = mir["analysis"]["surface"]
        Fm, _ = proto(mir, cm, N_LIGHT, **(proto_kw(mir) if proto_kw else {}))
        dif = rel(Fm, Fo)
        assert abs(dif) <= 1e-9, f"{rid}: el espejo no cierra en el prototipo ({dif:.2e})"
        add(row(rid, cap, "identity", mir, provenance=prov, notes=note,
                identity={"reference_model": orig, "compare": "fos_rel", "tol": 1e-9}, prototype=proto_block(Fm, nsl, fos_referencia=Fo, dif_rel=dif),
                oracle_=None, published=None))

    o = prep(c, "ref", "V082c Hu auto (referencia)", "x", n=N_LIGHT, surface=circle)
    o["meta"] = {"id": "id_espejo_hu_auto", "title": "V082c con Hu automático (referencia del espejo)", "notes": "Referencia de id_espejo_hu_auto."}
    mirror_row("id_espejo_hu_auto", "hu", o, "V082c con Hu automático, espejo x -> −x", "F10.11 (espejo); modelo de X56_run.py sec_hu (v082_model)",
               "El espejo refleja regiones, línea, círculo y dirección (auto); Hu `auto` usa cos²α, que no cambia con el signo de la pendiente.")
    o = prep(L.v104_model("c"), "ref", "V104c (referencia)", "x", n=N_LIGHT, surface=circle_of_cs("c"))
    o["meta"] = {"id": "id_espejo_bbar", "title": "V104c con B̄ (referencia del espejo)", "notes": "Referencia de id_espejo_bbar."}
    mirror_row("id_espejo_bbar", "bbar", o, "V104c con B̄, espejo x -> −x", "F10.11 (espejo); modelo de X56_run.py sec_bbar (v104_model)",
               "El espejo refleja la carga (x1, x2), el relleno y la dirección (right_to_left -> left_to_right).",
               proto_kw=lambda mm: {"extra_cb": L.bbar_cb(form="F3", zone="all", loads=mm.get("loads", []))})
    mm, c0 = R.mina_rows("2u")
    o = prep(mm, "ref", "Pared de rajo «2u» (referencia)", "x", n=N_LIGHT, surface=c0)
    o["meta"] = {"id": "id_espejo_lineas", "title": "Pared de rajo «2u» con líneas por material (referencia del espejo)", "notes": "Referencia de id_espejo_lineas."}
    mirror_row("id_espejo_lineas", "piezometrics", o, "Pared de rajo «2u» con líneas por material, espejo x -> −x", "F10.11 (espejo); X56_run.py mina_rows",
               "El espejo invierte el orden de cada línea (por defecto y por material) para que x crezca.")


_CS_CIRCLES = {}


def circle_of_cs(step):
    """Círculo crítico de cSlope para V104<step> (el mismo de las filas bbar_V104*)."""
    if step not in _CS_CIRCLES:
        base = L.v104_model(step)
        m = prep(base, "tmp", "tmp", "tmp", n=50, search=base["analysis"]["search"], tol=1e-5)
        _CS_CIRCLES[step] = cs_search(m, 50, "vertical")[2]
    return _CS_CIRCLES[step]


# ---------------- monotonía
def rows_mono():
    c = L.v082_model("c")
    circle = circle_of(c)
    series, fs = [], []
    for hu in (0, 0.5, 1):
        mm = copy.deepcopy(c)
        mm["materials"][0]["hu"] = hu
        p = prep(mm, "mono_hu_V082c", f"V082c con hu = {hu}", f"Fila AG-1 mono_hu_V082c: hu = {hu} (serie 0, 0,5, 1).", n=N_LIGHT, surface=circle)
        series.append(p)
        fs.append(proto(p, circle, N_LIGHT)[0])
    assert all(a >= b for a, b in zip(fs, fs[1:])), fs
    add(row("mono_hu_V082c", "hu", "monotonic", series[0], series=series, expect="non_increasing",
            provenance="X56_run.py sec_hu (hu_constantes: Hu 0 / 0,5 / 1)", notes="Más Hu, más presión: el FS no crece. Bishop de V082c (círculo fijo).",
            prototype={"fos_series": [rnd(f) for f in fs], "n_slices": N_LIGHT}, oracle_=None, published=None))

    b = L.v104_model("b")
    cs_c = circle_of_cs("b")
    series, fs = [], []
    for bb in (0, 0.5, 1):
        mm = copy.deepcopy(b)
        for mat in mm["materials"]:
            if mat["id"] != "embankment":
                mat["bbar"] = bb
        p = prep(mm, "mono_bbar_V104b", f"V104b con bbar = {bb}", f"Fila AG-1 mono_bbar_V104b: bbar = {bb} (serie 0, 0,5, 1).", n=N_LIGHT, surface=cs_c)
        series.append(p)
        fs.append(proto(p, cs_c, N_LIGHT, extra_cb=L.bbar_cb(form="F3", zone="all", loads=p.get("loads", [])))[0])
    assert all(a >= b_ for a, b_ in zip(fs, fs[1:])), fs
    add(row("mono_bbar_V104b", "bbar", "monotonic", series[0], series=series, expect="non_increasing",
            provenance="X56_run.py sec_bbar (v104_model)", notes="Más B̄, más exceso de presión por el peso del relleno: el FS no crece.",
            prototype={"fos_series": [rnd(f) for f in fs], "n_slices": N_LIGHT}, oracle_=None, published=None))

    mm, c0 = R.mina_rows("2u")
    series, fs = [], []
    for dy in (0.0, 8.0, 16.0):
        m2 = copy.deepcopy(mm)
        for p in m2["water"]["piezometrics"]:
            if p["id"] == "depres_B":
                p["line"] = [[x, y + dy] for x, y in p["line"]]
        p = prep(m2, "mono_linea_mina_2u", f"Pared «2u» con la línea de la unidad B subida {dy:g} m",
                 f"Fila AG-1 mono_linea_mina_2u: línea `depres_B` desplazada +{dy:g} m (serie 0, 8, 16).", n=N_LIGHT, surface=c0)
        series.append(p)
        fs.append(proto(p, c0, N_LIGHT)[0])
    assert all(a >= b_ for a, b_ in zip(fs, fs[1:])), fs
    add(row("mono_linea_mina_2u", "piezometrics", "monotonic", series[0], series=series, expect="non_increasing",
            provenance="X56_run.py mine_wall/mina_rows (pz_mina_2u_fijo)", notes="La línea propia de la unidad B sube 0, 8 y 16 m: más presión y más γsat; el FS no crece (círculo fijo).",
            prototype={"fos_series": [rnd(f) for f in fs], "n_slices": N_LIGHT}, oracle_=None, published=None))


# ---------------- equilibrio
def rows_eq():
    for rid, cap, base, circ, title in (
            ("eq_hu_V082c", "hu", L.v082_model("c"), None, "V082c con Hu automático: Spencer y Morgenstern-Price"),
            ("eq_bbar_V104c", "bbar", L.v104_model("c"), "c", "V104c con B̄: Spencer y Morgenstern-Price")):
        circle = circle_of(base) if circ is None else circle_of_cs(circ)
        m = prep(base, rid, title, f"Fila AG-1 {rid}: residuo global independiente de Spencer y M-P en el círculo fijo.", n=N_LIGHT, surface=circle,
                 methods=("spencer", "morgenstern_price"), tol=TOL_EQ)
        head = head_for(m)
        res = {}
        # cSlope no tiene Spencer: es Morgenstern-Price con la función de fuerzas entre dovelas constante
        for meth, fn in (("spencer", "constant"), ("morgenstern_price", "half-sine")):
            try:
                res[meth] = rnd(cs_fixed(m, circle, N_LIGHT, head, method="Morgenstern-Price", interslice=fn)[0])
            except Exception as e:  # noqa: BLE001
                res[meth] = f"error: {scrub(str(e))}"
        add(row(rid, cap, "equilibrium", m, methods=("spencer", "morgenstern_price"), residual_tol=1e-6,
                provenance="X56_run.py sec_" + ("hu" if circ is None else "bbar") + f" ({'hu_V082c' if circ is None else 'bbar_V104c'}); F10.11 (equilibrio)",
                notes="No se asevera el FS: la puerta pide un residuo global independiente < 1e-6 con cada método. Cifras de cSlope con N = 50 solo informativas.",
                oracle_={**CS_VERSION, "settings": {**settings_fixed(N_LIGHT, head, circle, "Spencer / Morgenstern-Price"), "fos_por_metodo": res, "nota": "spencer = Morgenstern-Price con función constante; morgenstern_price = half-sine"}, "fos": None, "n_slices": None},
                published=None, prototype=None))


# ---------------- diagnóstico
def rows_diag():
    # agua libre A3
    mk = L.mine_wall("2u", conflict=True)
    c = {"xc": 22.3125, "yc": 72.66709064732963, "r": 73.07256476930874}
    m = prep(mk, "pz_agua_libre_A3", "A3: agua libre solo desde la línea por defecto (pared «2u» con conflicto en el pie)",
             "Fila AG-1 pz_agua_libre_A3 (X56_run.py sec_pz): el lago cubre el pie y las líneas de los materiales lo ignoran.", n=N_ORACLE, surface=c)
    Fa, nsl = proto(m, c, N_ORACLE, free_water="default")
    Fs, _ = proto(m, c, N_ORACLE, free_water="surface")
    Fc, ncs = cs_fixed(m, c, N_ORACLE, "vertical")
    x = x56("pz_agua_libre_A3")
    cmp56("pz_agua_libre_A3", "prototipo A3 N=400", Fa, x["prototype"]["A3_default"]["FS"])
    cmp56("pz_agua_libre_A3", "cSlope N=400 (tol 1e-5)", cs_fixed(m, c, N_ORACLE, "vertical", tol=1e-5)[0], x["oracle"]["bishop_N400"])
    add(row("pz_agua_libre_A3", "piezometrics", "diagnostic", m, provenance="X56_run.py sec_pz (pz_agua_libre_A3)",
            notes="Diagnóstico (no se asevera hasta E20a): A3 = Slide2 (solo la línea por defecto crea agua libre); cSlope toma la línea del material de la superficie y difiere en `prototype.desv_a3_vs_cslope` (≈ +2 %). Se documenta; aviso `pond_vs_material_line`.",
            oracle_=oracle(Fc, ncs, settings_fixed(N_ORACLE, "vertical", c)), published=None,
            prototype=proto_block(Fa, nsl, desv_a3_vs_cslope=rel(Fa, Fc), fos_emulacion_cslope_linea_de_superficie=Fs, desv_emulacion_vs_cslope=rel(Fs, Fc))))

    # regla de zona: freática bajada (V104b, rellena sobre suelo no saturado) + V104c y V104d como cifras
    out, cs56 = {}, {}
    for step in "bcd":
        b = L.v104_model(step)
        b["water"]["piezometric_line"] = [[0, 4.3], [23.6, 4.3]]
        loads = b.get("loads", [])
        ms = prep(b, "tmp", "tmp", "tmp", n=50, search=b["analysis"]["search"], tol=1e-5)
        _, _, cs_c = cs_search(ms, 50, "vertical")
        mx = prep(b, "tmp", "tmp", "tmp", n=N_ORACLE, surface=cs_c)
        Fc_, ncs_ = cs_fixed(mx, cs_c, N_ORACLE, "vertical")
        out[step] = {"cslope_N400": rnd(Fc_), "circulo": cs_c}
        cs56[step] = cs_fixed(mx, cs_c, N_ORACLE, "vertical", tol=1e-5)[0]
        for zone in ("none", "load_only", "all"):
            Fz, _ = proto(mx, cs_c, N_ORACLE, extra_cb=L.bbar_cb(form="F3", zone=zone, loads=loads))
            out[step][zone] = {"fos": rnd(Fz), "desv_vs_cslope": rnd(rel(Fz, Fc_), 8)}
        if step == "b":
            mb, cb_, Fcb, ncb = mx, cs_c, Fc_, ncs_
    x = x56("bbar_regla_zona_u_inicial")["prototype"]["resultados"]
    for step in "bcd":
        cmp56("bbar_regla_zona_u_inicial", f"cSlope V104{step} N=400 (tol 1e-5)", cs56[step], x[step]["cslope_N400"])
        for zone in ("none", "load_only", "all"):
            cmp56("bbar_regla_zona_u_inicial", f"prototipo V104{step} {zone}", out[step][zone]["fos"], x[step][zone]["proto"])
    mb["meta"] = {"id": "bbar_regla_zona_u_inicial", "title": "V104b con la freática en y = 4,3: regla de zona de B̄",
                  "notes": "Fila AG-1 bbar_regla_zona_u_inicial (X56_run.py sec_bbar). El modelo es el paso b; las cifras de c y d están en `prototype.pasos`."}
    add(row("bbar_regla_zona_u_inicial", "bbar", "diagnostic", mb, provenance="X56_run.py sec_bbar (bbar_regla_zona_u_inicial)",
            notes="Decisión del usuario → E20a (regla de zona de B̄). cSlope aplica «sin exceso donde u inicial ≤ 0» solo a las cargas; la opción recomendada la aplica también al relleno (zona `all`): "
                  "en el paso b la diferencia es de ≈ +38 %. `none` = sin regla; `load_only` = cSlope; `all` = opción recomendada.",
            oracle_=oracle(Fcb, ncb, {**settings_fixed(N_ORACLE, "vertical", cb_), "nota": "cSlope: regla solo en cargas"}), published=None,
            prototype=proto_block(out["b"]["all"]["fos"], N_ORACLE, pasos=out)))

    # ru y B̄ en el mismo material
    b = L.v104_model("c")
    b["water"]["piezometric_line"] = [[0, 4.3], [23.6, 4.3]]
    for mt in b["materials"]:
        if mt["id"] == "upper_clay":
            mt["ru"] = 0.3
    circle = {"xc": 11.66, "yc": 7.693, "r": 3.267}
    m = prep(b, "bbar_ru_y_bbar_mismo_material", "V104c con la freática baja y ru = 0,3 en la arcilla superior (que también lleva B̄)",
             "Fila AG-1 bbar_ru_y_bbar_mismo_material (X56_run.py sec_bbar). A2: el exceso se suma a ru.", n=N_ORACLE, surface=circle)
    Fc, ncs = cs_fixed(m, circle, N_ORACLE, "vertical")
    res = {}
    for iu in ("line", "line+ru"):
        for zone in ("load_only", "all"):
            Fz, nz = proto(m, circle, N_ORACLE, extra_cb=L.bbar_cb(form="F3", zone=zone, init_u=iu, loads=m["loads"]))
            res[f"{iu}/{zone}"] = {"fos": rnd(Fz), "desv_vs_cslope": rnd(rel(Fz, Fc), 8)}
    x = x56("bbar_ru_y_bbar_mismo_material")["prototype"]["resultados"]
    cmp56("bbar_ru_y_bbar_mismo_material", "cSlope N=400 (tol 1e-5)", cs_fixed(m, circle, N_ORACLE, "vertical", tol=1e-5)[0], x["line/load_only"]["proto"] / (1 + x["line/load_only"]["desv_rel"]))
    for k in res:
        cmp56("bbar_ru_y_bbar_mismo_material", f"prototipo {k}", res[k]["fos"], x[k]["proto"])
    add(row("bbar_ru_y_bbar_mismo_material", "bbar", "diagnostic", m, provenance="X56_run.py sec_bbar (bbar_ru_y_bbar_mismo_material)",
            notes="Diagnóstico: cSlope usa como u inicial de la regla solo la línea (con `ru` y línea seca no hay exceso de carga); Slide2 admite exceso con Ru > 0 (`line+ru`: −2,9 % frente a cSlope). "
                  "A2 (aditivo) se mantiene; la u inicial de la regla es la línea o `ru` [inferido].",
            oracle_=oracle(Fc, ncs, settings_fixed(N_ORACLE, "vertical", circle)), published=None,
            prototype=proto_block(res["line+ru/all"]["fos"], N_ORACLE, variantes=res)))

    # D1
    m0 = copy.deepcopy(L.load_case("V013b")["model"])
    m0["materials"][0]["ru"] = 0.3
    m0["water"] = {"unit_weight": 9.81, "piezometric_line": [[0, 7.0], [35, 7.0]]}
    c = {"xc": 16.0, "yc": 15.0, "r": 15.0}
    m = prep(m0, "d1_pilote_ru_agua_embalsada", "D1: pilote de Ito-Matsui en un material con ru bajo agua embalsada",
             "Fila AG-1 d1_pilote_ru_agua_embalsada (X56_run.py sec_d1). V013b con ru = 0,3 y agua embalsada a y = 7; círculo fijo (16, 15, 15) y 40 dovelas embebidos "
             "(la fila de X56 trae `analysis.search`, que en el CLI da otra superficie).", n=40, surface=c)
    m_d1 = m09_of(m)
    m_d1["version"] = "0.5"  # V013b es v0.5 y no usa nada posterior; así lo leen también el candidato y v0.7.0
    out = {}
    for lab, cli in (("candidato_30805243", L.CLI), ("v0.7.0", L.CLI_V07)):
        if not os.path.exists(cli):
            continue
        r = L.run_cli(m_d1, cli=cli)["results"][0]
        out[lab] = {"fos": rnd(r["fos"]), "fuerza_pilote_kN_por_m": rnd(r["reinforcement_forces"][0]["available"])}
    S = 1.6
    yc = L.run_cli(m_d1)["results"][0]["reinforcement_forces"][0]["y"]
    F_eng = L.ito_matsui_force(10, 20, 20, S, 0.8, 5.0, yc, 7.0, 9.81, 0.3, rule="engine")
    F_new = L.ito_matsui_force(10, 20, 20, S, 0.8, 5.0, yc, 7.0, 9.81, 0.3, rule="ru_total")
    proxy = {}
    for lab, F in (("fuerza_motor", F_eng), ("fuerza_regla_1mru_V", F_new)):
        mm = copy.deepcopy(m_d1)
        p = mm["reinforcements"][0]
        p.pop("lateral_pressure")
        p["force"] = F
        proxy[lab] = {"fuerza_por_pilote": rnd(F), "fos_con_fuerza_constante": rnd(L.run_cli(mm)["results"][0]["fos"])}
    d_fs = proxy["fuerza_regla_1mru_V"]["fos_con_fuerza_constante"] / proxy["fuerza_motor"]["fos_con_fuerza_constante"] - 1
    fs_cli = out["candidato_30805243"]["fos"]
    x = x56("d1_pilote_ru_agua_embalsada")["prototype"]
    cmp56("d1_pilote_ru_agua_embalsada", "fuerza a mano (motor) kN/m", F_eng / S, x["fuerza_a_mano_motor_kN_m"])
    cmp56("d1_pilote_ru_agua_embalsada", "fuerza regla (1−ru)V kN/m", F_new / S, x["fuerza_a_mano_regla_1mru_V_kN_m"])
    cmp56("d1_pilote_ru_agua_embalsada", "FS estimado con la regla", fs_cli * (1 + d_fs), x["fos_estimado_con_regla"])
    cmp56("d1_pilote_ru_agua_embalsada", "FS del candidato", fs_cli, x56("d1_pilote_ru_agua_embalsada")["oracle"]["candidato 30805243"]["fos"])
    add(row("d1_pilote_ru_agua_embalsada", "consumers", "diagnostic", m, provenance="X56_run.py sec_d1 (d1_pilote_ru_agua_embalsada)",
            notes="Decisión del usuario → E20a (D1). El motor suma el peso del agua a σ′v sin su u; también en v0.7.0 (misma fuerza y mismo FS). "
                  "Con la regla del rebanado (1 − ru)·(σ + V) la fuerza baja ≈ 7,9 % y el FS se estima en ≈ −3,8 % (pilote de fuerza constante: estimación). Sin oráculo ejecutable: cálculo a mano (E15i-2) y CLI.",
            oracle_={"program": "ogs", "version": "candidato 30805243", "source": "CLI del candidato y cálculo a mano (E15i-2)", "settings": {"slices": 40, "circle": c, "ru": 0.3, "agua_embalsada_y": 7.0},
                     "fos": rnd(fs_cli), "n_slices": 40},
            published=None,
            prototype={"fos": rnd(fs_cli * (1 + d_fs)), "n_slices": 40, "cambio_fs_rel_estimado": rnd(d_fs, 8), "cambio_fuerza_rel": rnd(F_new / F_eng - 1, 8),
                       "fuerza_a_mano_motor_kN_m": rnd(F_eng / S), "fuerza_a_mano_regla_1mru_V_kN_m": rnd(F_new / S), "clis": out, "proxy_fuerza_constante": proxy}))

    # búsquedas mineras
    for kind in ("2u", "seca"):
        mm, c0 = R.mina_rows(kind)
        rid = f"pz_mina_{kind}_busqueda"
        search = {"type": "circular_entry_exit", "n_entry": 20, "n_exit": 20, "n_radius": 20, "max_radius_factor": 5.0, "min_width": None, "refine": True}
        m = prep(mm, rid, f"Pared de rajo sintética «{kind}», búsqueda",
                 f"Fila AG-1 {rid} (X56_run.py sec_pz): búsqueda circular 20×20×20 con refinamiento (la de cSlope por omisión en X56), 50 dovelas.", n=50, search=search, tol=1e-5)
        Fcs, ncs, cs_c = cs_search(m, 50, "vertical")
        Fq, cq, nev = L.proto_search(mp_fixed(m, cs_c), cs_c, nslices=50, maxfev=120, u_arc=True)
        Fcs_q, _ = cs_fixed(mp_fixed(m, cs_c), cq, 50, "vertical")
        x = x56(rid)
        cmp56(rid, "cSlope búsqueda N=50", Fcs, x["oracle"]["minFOS_busqueda_cslope"])
        cmp56(rid, "prototipo mínimo local", Fq, x["prototype"]["bishop_min_local"])
        cmp56(rid, "cSlope en el círculo del prototipo", Fcs_q, x["oracle"]["cslope_en_circulo_del_prototipo_N50"])
        add(row(rid, "piezometrics", "diagnostic", m, provenance=f"X56_run.py sec_pz ({rid})",
                notes="Búsqueda minera: se corre y se imprime; no se asevera (F10.11). Mínimo local del prototipo por Nelder-Mead desde el círculo crítico de cSlope.",
                oracle_={**CS_VERSION, "settings": {"slices": 50, "method": "Bishop", "surface": "búsqueda circular de cSlope", "porePressureHead": "vertical", "circle": cs_c, "tolerance": 1e-5},
                         "fos": rnd(Fcs), "n_slices": ncs},
                published=None, prototype=proto_block(Fq, 50, circulo=cq, evaluaciones=nev, fos_cslope_en_su_circulo=Fcs_q, desv_en_circulo_del_prototipo=rel(Fq, Fcs_q),
                                                     desv_vs_busqueda_cslope=rel(Fq, Fcs))))


def m09_of(m10):
    return L.strip_v10(m10)[0]


# ------------------------------------------------------------------------------------------------ candidato (base_ok)
def cli_raw(model09, cli):
    with tempfile.NamedTemporaryFile("w", suffix=".ogs.json", dir=L.WORK, delete=False) as f:
        json.dump(model09, f)
        path = f.name
    try:
        p = subprocess.run([cli, "analyze", path], capture_output=True, text=True, timeout=300)
    finally:
        os.unlink(path)
    return p.returncode, p.stdout, p.stderr


def cand_fos(model10, cli):
    """FS del candidato con los campos v0.10 quitados y version 0.9 (no es una referencia)."""
    m09 = m09_of(model10)
    rc, out, err = cli_raw(m09, cli)
    try:
        j = json.loads(out)
    except Exception:  # noqa: BLE001
        return {"error": scrub(err or out) or f"código {rc}"}
    if not isinstance(j, dict) or "results" not in j:
        return {"error": scrub(json.dumps(j)[:300])}
    res = {}
    for r in j["results"]:
        res[r.get("method", "?")] = rnd(r["fos"]) if r.get("fos") is not None else {"error": scrub(str(r.get("error") or r.get("status") or "sin fos"))}
    d = {"fos": res}
    w = sorted({w for r in j["results"] for w in (r.get("warnings") or []) if isinstance(w, str)})
    if w:
        d["warnings"] = w
    return d


def norm_report(text):
    """El informe sin la versión del motor (la identidad normaliza la versión)."""
    return re.sub(r'"(engine|engine_version|version_motor)"\s*:\s*"[^"]*"', '"engine":"<v>"', text)


def build_base_ok(cli):
    out_rows = {}
    ident = {}
    for rid in sorted(ROWS_OUT):
        r = ROWS_OUT[rid]
        if r["gate"] == "monotonic":
            out_rows[rid] = {"series": [cand_fos(s, cli) for s in r["series"]]}
        else:
            out_rows[rid] = cand_fos(r["model"], cli)
        if r["gate"] == "identity":
            ref = r["identity"]["reference_model"]
            a, b = m09_of(r["model"]), m09_of(ref)
            ra = cli_raw(a, cli)
            rb = cli_raw(b, cli)
            ta, tb = norm_report(ra[1]), norm_report(rb[1])
            drop = lambda mm: {k: v for k, v in mm.items() if k != "meta"}  # noqa: E731
            same_in = drop(a) == drop(b)
            entry = {"compare": r["identity"]["compare"], "common_part_identical_input": same_in}
            if same_in:
                entry["report_bytes_equal"] = ta == tb
                entry["sha256_report"] = hashlib.sha256(ta.encode()).hexdigest() if ta == tb else None
            if r["identity"]["compare"] == "fos_rel":
                fa, fb = out_rows[rid].get("fos"), cand_fos(ref, cli).get("fos")
                try:
                    k = next(iter(fa))
                    entry["dif_rel_fos"] = rnd(abs(fa[k] - fb[k]) / abs(fb[k]), 14)
                except Exception:  # noqa: BLE001
                    entry["dif_rel_fos"] = None
            ident[rid] = entry
    sha = None
    if os.path.exists(cli):
        sha = hashlib.sha256(open(cli, "rb").read()).hexdigest()
    return {"candidato": {"cli": "cand-30805243", "sha256": sha, "nota": "Modelos con los campos v0.10 quitados y version 0.9 (strip_v10 de X56_lib). No es una referencia: muestra qué cambia cada campo."},
            "filas": out_rows, "identidad_parte_comun": ident}


# ------------------------------------------------------------------------------------------------ README
def fmt(x, nd=5):
    return "—" if x is None else f"{x:.{nd}f}".replace(".", ",")


def build_readme(index, flagged, base_ok, ag2_section=None):
    L_ = []
    A = L_.append
    A("# Filas de aceptación de AG-1 (presión de poros) y AG-2 (desembalse rápido), formato v0.10\n")
    A("Generado por `build_filas.py` y su hermano `build_filas_ag2.py` (no editar a mano). Contrato: `briefs/10_CONTRATOS_AG.md`, F10.1 y F10.11. Evidencia de partida: `docs/ag/prototipos/X56/`.\n")
    A("## Regenerar y comprobar\n")
    A("```bash")
    A("env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python docs/ag/contrato/build_filas.py          # escribe filas/, filas_ag2/, INDEX.json, base_ok.json, drawdown_unidades.json, README.md")
    A("env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python docs/ag/contrato/build_filas.py --check  # regenera en memoria; sale con 1 si algo difiere")
    A("env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python docs/ag/contrato/build_filas_ag2.py      # solo AG-2: filas_ag2/ y drawdown_unidades.json (con --check, solo esos)")
    A("```\n")
    A("Entorno: `TMPDIR`, `CSLOPE_SRC` (clon de cSlope en `0f07e7a`; por omisión `$TMPDIR/cslope-src`), `OGS_CANDIDATE` (CLI del candidato `30805243`; por omisión el de `X56_lib`) `OGS_V07` (solo D1), `ORACLE_SRC` (checkout de cSlope en `0f07e7a` con su WASM; por omisión `$TMPDIR/cslope-src`) y `NODE` (AG-2). "
      "Dos corridas seguidas dan los mismos bytes; las filas no llevan tiempos, fechas ni rutas. `--no-candidate` omite `base_ok.json`.\n")
    A("## Convenciones\n")
    A("- **Cifras recalculadas:** cada `expected.fos` de oráculo es la cifra de cSlope (0.1.0, `0f07e7a`) recalculada por el generador con N = 400 dovelas y el círculo fijo de la fila; `rel_tol` 1e-3, salvo `pz_regla_columna_gsat` (3e-4, F10.11: discrimina la regla alternativa «base», +9,9e-4). "
      "Las filas `published` llevan la cifra publicada y `rel_tol` 1e-2 (fijo) o 2e-2 (búsqueda). Las filas de diagnóstico no llevan `expected`.")
    A("- **Dovelas:** 400 en las filas de oráculo, en las publicadas de círculo fijo y en los diagnósticos con círculo fijo y oráculo; 50 en identidad, monotonía, equilibrio y búsquedas; las de Slide2 en `grid_S2_12` (30) y D1 (40); `pub_grid_S2_13`, con 400 (E20o).")
    A(f"- **`analysis.tolerance`:** {TOL_FIXED:g} en los círculos fijos (Bishop), {TOL_EQ:g} en Spencer y Morgenstern-Price; las búsquedas conservan 1e-5.")
    A("- **Wrapper de `X56_lib`:** se importa por ruta (sin copiarlo ni editarlo) y se reasignan sus globales `REPO` (casos y harness de este worktree), `WORK` y `PROBLEMS_TS`; también se importa `X56_run` solo por sus constructores de modelos (`v066d_model`, `mina_rows`).")
    A("- **Traducciones X56 → F10.1:** `pore_grids[].outside: \"secondary\"` pasa a `\"extrapolate\"` (TPS global); la línea con id «dry» de V066d se quita (palabra reservada, F10.2); las piezométricas «dry» se declaran solo como `piezometric: \"dry\"`.")
    A("- **Marcas:** una fila se marca si la cifra de cSlope por la conversión (`to_cslope_v10`) y por la definición propia del corpus (`problems.ts`, como `coord_probe_oracle.py`) difieren en más de 1e-5; "
      "el detalle va en `oracle.settings.corpus`. Las filas `solo_slide2` (#10, #11, #13 con la geometría del `.sli`) no entran al repositorio.\n")
    A("## Filas\n")
    A("| id | gate | capability | N | expected | cSlope (corpus) | publicado | nota |")
    A("|---|---|---|---:|---|---|---|---|")
    for e in index:
        r = ROWS_OUT[e["id"]]
        mdl = r["model"]
        n = mdl["analysis"]["slices"]
        ex = r.get("expected")
        exs = f"{fmt(ex['fos'], 5)} (±{ex['rel_tol']:.0e})".replace("e-0", "e-") if ex else ("serie " + r["expect"] if r.get("series") else (f"res. < {r['residual_tol']:.0e}" if r.get("methods") else (f"{r['identity']['compare']} ≤ {r['identity']['tol']:g}" if r.get("identity") else "—")))
        o = r.get("oracle")
        cs = "—"
        if o and o.get("fos") is not None:
            cs = fmt(o["fos"], 5)
            c = o["settings"].get("corpus")
            if c:
                cs += f" / {fmt(c['fos'], 5)} ({c['dev_rel']:+.1e})"
        p = r.get("published")
        ps = fmt(p["value"], 3) if p else "—"
        nota = r["notes"].split(". ")[0].rstrip(".")
        if r["id"] in dict(flagged):
            nota = "**MARCADA** · " + nota
        A(f"| `{r['id']}` | {r['gate']} | {r['capability']} | {n} | {exs} | {cs} | {ps} | {nota[:140].replace('|', '/')} |")
    A("")
    A("`cSlope (corpus)`: cifra de la conversión / cifra de la definición propia del corpus (desviación relativa); solo en V066d, V082a-c y V104b-d.\n")
    gates = {}
    for e in index:
        gates[e["gate"]] = gates.get(e["gate"], 0) + 1
    A("## Cuenta por puerta\n")
    A("| puerta | filas |\n|---|---:|")
    for g in ("oracle", "published", "identity", "monotonic", "equilibrium", "diagnostic"):
        A(f"| {g} | {gates.get(g, 0)} |")
    A(f"| **total** | **{len(index)}** |\n")
    A("## Filas marcadas\n")
    if flagged:
        for rid, txt in flagged:
            A(f"- `{rid}`: {txt}")
    else:
        A("Ninguna: las siete cifras del corpus de cSlope (V066d, V082a-c, V104b-d) coinciden con la conversión a ≤ 1e-5.")
    A("")
    A("## Diferencias contra X56\n")
    A("Cifras que X56 registra para la misma fila, recalculadas aquí con los mismos ajustes (los círculos y las dovelas son los de X56; V066d se compara con N = 50).\n")
    bad = [(a, b, c, d) for a, b, c, d in X56_CMP if abs(rel(c, d)) > 1e-9]
    A(f"Cifras comparadas: {len(X56_CMP)}; con desviación relativa > 1e-9: {len(bad)}.\n")
    A("| fila | cifra | aquí | X56 | desv. relativa |\n|---|---|---:|---:|---:|")
    for a, b, c, d in sorted(X56_CMP, key=lambda t: -abs(rel(t[2], t[3])))[:12]:
        A(f"| `{a}` | {b} | {c:.10f} | {d:.10f} | {rel(c, d):+.1e} |")
    A("\n(Se listan las 12 mayores desviaciones.)\n")
    if base_ok is not None:
        A("## Comprobación con el CLI del candidato (`base_ok.json`)\n")
        n_err = sum(1 for v in base_ok["filas"].values() if isinstance(v, dict) and "error" in v)
        A(f"Cada fila, con los campos v0.10 quitados y la versión 0.9, corre en el candidato `30805243` (ogs-core 0.7.0). Errores: {n_err} de {len(base_ok['filas'])}. "
          "Sirve para ver qué cambia cada campo; no es una referencia. `identidad_parte_comun` demuestra que la parte común de cada par de identidad da los mismos bytes de informe.")
        A("")
    if ag2_section:
        A(ag2_section)
    return "\n".join(L_) + "\n"


# ------------------------------------------------------------------------------------------------ main
def generate(with_candidate: bool):
    for fn in (rows_pz, rows_hu, rows_bbar, rows_grid, rows_identity, rows_mono, rows_eq, rows_diag):
        t = time.time()
        fn()
        print(f"[{fn.__name__}] {time.time() - t:.0f} s", file=sys.stderr, flush=True)
    index = [{"id": rid, "gate": ROWS_OUT[rid]["gate"], "capability": ROWS_OUT[rid]["capability"]} for rid in sorted(ROWS_OUT)]
    base_ok = None
    if with_candidate:
        t = time.time()
        base_ok = build_base_ok(L.CLI)
        print(f"[base_ok] {time.time() - t:.0f} s", file=sys.stderr, flush=True)
    files = {}
    for rid in sorted(ROWS_OUT):
        files[os.path.join("filas", f"{rid}.json")] = dumps(ROWS_OUT[rid]) + "\n"
    files["INDEX.json"] = dumps(index) + "\n"
    if base_ok is not None:
        files["base_ok.json"] = dumps(clean(base_ok)) + "\n"
    # AG-2 (E20b): el hermano se importa aquí, con este módulo ya definido
    sys.modules.setdefault("build_filas", sys.modules[__name__])
    spec = importlib.util.spec_from_file_location("build_filas_ag2", os.path.join(HERE, "build_filas_ag2.py"))
    ag2 = importlib.util.module_from_spec(spec)
    sys.modules["build_filas_ag2"] = ag2
    spec.loader.exec_module(ag2)
    files2, index2, section2 = ag2.generate(with_candidate)
    ag2_flagged = list(ag2.FLAGGED)
    files.update(files2)
    files["README.md"] = build_readme(index, FLAGGED, base_ok, section2)
    return files, index, index2, ag2_flagged


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="regenera en memoria y sale con 1 si algún archivo difiere")
    ap.add_argument("--no-candidate", action="store_true", help="omite base_ok.json")
    args = ap.parse_args()
    t0 = time.time()
    files, index, index2, flagged2 = generate(not args.no_candidate)
    if args.check:
        bad = []
        for rel_path, text in files.items():
            p = os.path.join(OUT_DIR, rel_path)
            if not os.path.exists(p) or open(p, encoding="utf-8").read() != text:
                bad.append(rel_path)
        on_disk = set()
        for sub in ("filas", "filas_ag2"):
            d = os.path.join(OUT_DIR, sub)
            on_disk |= {f"{sub}/{f}" for f in os.listdir(d)} if os.path.isdir(d) else set()
        extra = sorted(on_disk - {k.replace(os.sep, "/") for k in files})
        for b in bad:
            print(f"difiere: {b}")
        for e in extra:
            print(f"sobra: {e}")
        print(f"--check: {len(files)} archivos, {len(bad)} difieren, {len(extra)} sobran ({time.time() - t0:.0f} s)")
        sys.exit(1 if (bad or extra) else 0)
    for sub in ("filas", "filas_ag2"):
        d = os.path.join(OUT_DIR, sub)
        os.makedirs(d, exist_ok=True)
        for f in os.listdir(d):
            if f.endswith(".json"):
                os.unlink(os.path.join(d, f))
    for rel_path, text in files.items():
        with open(os.path.join(OUT_DIR, rel_path), "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    print(f"{len(index)} filas AG-1 y {len(index2)} filas AG-2 escritas; marcadas AG-1: {[r for r, _ in FLAGGED] or 'ninguna'}; AG-2: {[r for r, _ in flagged2] or 'ninguna'}; {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
