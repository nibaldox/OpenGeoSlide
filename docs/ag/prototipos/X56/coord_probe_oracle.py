"""Reproducción independiente, por el coordinador, de las cifras del oráculo de X56 (evidencia de 10_CONTRATOS_AG.md).

Usa las definiciones PROPIAS del corpus de cSlope (`problems.ts` de la fuente 0f07e7a), no la conversión de X56, y
corre el cSlope 0.1.0 instalado en el círculo fijo de cada fila con N = 50 y N = 400 dovelas. Compara con las cifras de
cSlope que registran las filas de X56.

Uso (entorno del oráculo de `docs/verificacion.md`; `CSLOPE_SRC` apunta a un clon de cSlope en 0f07e7a):
    CSLOPE_SRC=<clon> python docs/ag/prototipos/X56/coord_probe_oracle.py
Resultado registrado (5-dic-2026): V082a/b ≤ 1,6e-15; V104b-d 0; V082c 1,4e-8 (redondeo de la conversión pie → m);
V066d 1,7e-6 (X56 corre 1 mm el salto vertical de la línea, porque el motor exige x estrictamente creciente).
"""
import json
import os
import sys

import cslope

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("CSLOPE_SRC") or os.path.join(os.environ.get("TMPDIR", "/tmp"), "cslope-src")
PROBLEMS = os.path.join(SRC, "packages/engine/src/verification/problems.ts")
FILAS = os.path.join(HERE, "X56_filas")
txt = open(PROBLEMS, encoding="utf-8").read()
dec = json.JSONDecoder()


def definition(pid: str) -> dict:
    i = txt.index(f'    id: "{pid}",')
    j = txt.index("    definition: ", i) + len("    definition: ")
    obj, _ = dec.raw_decode(txt, j)
    return obj


def run(pid: str, circle: dict, n: int, head: str | None, method: str = "Bishop", **extra) -> float:
    d = json.loads(json.dumps(definition(pid)))
    d["customSearchPlanes"] = [{"cx": circle["xc"], "cy": circle["yc"], "radius": circle["r"]}]
    d["customPlanesOnly"] = True
    opts = {"method": method, "slices": n, "tolerance": 1e-5, "maxIterations": 500, "searchMethod": "circular",
            "compositeSurfaces": False, "iterations": 1000, "refinedIterations": 500}
    if head:
        opts["porePressureHead"] = head
    opts.update(extra)
    doc = {"format": "cslope-analysis", "formatVersion": 1, "definition": d, "options": opts}
    errs = [i for i in cslope.validate(doc) if i.get("severity") == "error"]
    if errs:
        raise SystemExit(f"{pid}: {errs[0]['message'][:200]}")
    return float(cslope.analyse(doc)["minFOS"])


def fila(name: str) -> dict:
    return json.load(open(os.path.join(FILAS, name + ".json"), encoding="utf-8"))


out = {}
# La grieta de V082a/b va en las opciones del check del corpus, no en la definición.
CRACK = {"V082a": {"tensionCrackDepth": 3.3528},
         "V082b": {"tensionCrackDepth": 3.3528, "tensionCrackWater": 0.54545},
         "V082c": {}}
for v in ("V082a", "V082b", "V082c"):
    r = fila("hu_" + v)
    res = r["prototype"]["resultados"]
    for n in (50, 400):
        for head, key in (("phreatic-correction", "hu_auto"), ("vertical", "hu_1.0")):
            mine = run(v, r["surface"], n, head, **CRACK[v])
            x56 = res[f"{key}_N{n}"]["cslope"]
            out[f"{v} {key} N{n}"] = (mine, x56, (x56 - mine) / mine)
for v in ("V104b", "V104c", "V104d"):
    r = fila("bbar_" + v)
    res = r["prototype"]["resultados"]
    for n in (50, 400):
        mine = run(v, r["surface"], n, None)
        x56 = res[f"N{n}_F3_all"]["cslope"]
        out[f"{v} N{n}"] = (mine, x56, (x56 - mine) / mine)
r = fila("pz_V066d")
mine = run("V066d", r["surface"], 50, None)
out["V066d N50"] = (mine, r["oracle"]["bishop"], (r["oracle"]["bishop"] - mine) / mine)

w = max(len(k) for k in out)
print(f"{'fila':<{w}}  {'coordinador':>12}  {'X56':>12}  desv")
for k, (a, b, d) in out.items():
    print(f"{k:<{w}}  {a:12.8f}  {b:12.8f}  {d:+.2e}")
worst = max(abs(d) for _, _, d in out.values())
print(f"desviación máxima: {worst:.2e} (criterio 1e-5)")
sys.exit(0 if worst <= 1e-5 else 1)
