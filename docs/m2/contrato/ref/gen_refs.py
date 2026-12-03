"""Genera las referencias de identidad de las 26 filas de confiabilidad (E19a.7, «identidad con la referencia»).

Para cada fila de `../c2/filas/` (según `INDEX.json`) corre `ref_prob.probabilistic(model)` con la misma semilla y el mismo N
de la fila, evaluando F con el CLI v0.7.0 (`ref_prob.CliEvaluator`; el modelo de cada muestra baja a la versión 0.8, que ese
CLI sí lee), y escribe `<clave>.json` en esta carpeta. El archivo es la salida de `ref_prob.probabilistic` (forma de
`PROPUESTA.md` §5.2: `reliability.results[0]` con `n_valid`, `n_failed`, `fos.{mean,sd}` (Taylor: `fos.{at_model_values,sd}`, E19c.2), `pof.count` y
`beta.{normal,lognormal,pof_normal,pof_lognormal}`, más percentiles, histograma e intervalo de Wilson), sin `samples`, y un
bloque `_meta` de procedencia que `m2_rows.rs` no lee.

Uso (desde cualquier carpeta; TMPDIR apunta al scratch):

    env -u PYTHONPATH -u PYTHONHOME PYTHONDONTWRITEBYTECODE=1 $TMPDIR/oracle-venv/bin/python gen_refs.py [--jobs 20] [--rows <subcadena>,...] [--check]

- `--jobs N`: filas en paralelo (procesos; cada fila evalúa sus muestras en orden, así que el resultado no depende de N).
- `--rows`: solo las filas cuya clave contiene alguna de las subcadenas.
- `--check`: no escribe; vuelve a generar las filas elegidas y falla (código 1) si difieren de los archivos versionados.
- `OGS` (variable de entorno): otro binario con la misma semántica que el v0.7.0 (por omisión el de `ref_prob.OGS_CLI`).

Escribe también `TABLA.md` (cifras por fila) cuando corre completo. No hay rutas absolutas ni marcas de tiempo en lo versionado.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import hashlib
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
C2 = os.path.join(HERE, "..", "c2", "filas")
sys.path.insert(0, os.path.join(HERE, "..", "c1"))
import ref_prob as rp  # noqa: E402


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        h.update(f.read())
    return h.hexdigest()


def stems() -> list[str]:
    with open(os.path.join(C2, "INDEX.json")) as f:
        return sorted(n.removesuffix(".json") for n in json.load(f))


def reference(stem: str) -> dict:
    """La referencia de una fila: `ref_prob.probabilistic` más `_meta`."""
    with open(os.path.join(C2, stem + ".json")) as f:
        row = json.load(f)
    model = row["model"]
    ev = rp.CliEvaluator(os.environ.get("OGS", rp.OGS_CLI))
    try:
        rep = rp.probabilistic(model, ev)
        calls = ev.calls
    finally:
        ev.close()
    rel = model["analysis"]["probabilistic"]["reliability"]
    meta = {
        "fila": stem,
        "id": row["id"],
        "generador": "docs/m2/contrato/ref/gen_refs.py",
        "ref_prob_sha256": sha256(rp.__file__),
        "motor_de_F": "ogs v0.7.0 (CLI, superficie fija; versión 0.8 del documento por muestra)",
        "metodo": rel["method"],
        "samples": rel.get("samples"),
        "seed": rel.get("seed", 0) if rel["method"] != "taylor" else None,
        "llamadas_al_cli": calls,
    }
    return {"_meta": meta, **rep}


def dump(ref: dict) -> str:
    return json.dumps(ref, indent=1, ensure_ascii=False, allow_nan=False) + "\n"


def one(stem: str) -> tuple[str, str]:
    return stem, dump(reference(stem))


def table(texts: dict[str, str]) -> str:
    out = [
        "# Referencias de identidad de las 26 filas (generado por `gen_refs.py`; no editar a mano)",
        "",
        "Cifras de `ref_prob.probabilistic` (F con el CLI v0.7.0). `m2_rows.rs` exige que el motor las reproduzca: conteos idénticos y",
        "μ, σ, β y Φ(−β) a 1e-12 relativo. «Oráculo» es la cifra de la fila (`cifra_oraculo.valor_ref` en MC, `criterio.ref` en Taylor).",
        "",
        "| fila | método | n válidas / falladas | F < 1 | μ_F (Taylor: F en los valores del modelo) | σ_F | β_N | β_LN | Φ(−β_LN) | PoF por conteo | cantidad | ref | oráculo |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for stem in sorted(texts):
        ref = json.loads(texts[stem])
        r = ref["reliability"]["results"][0]
        with open(os.path.join(C2, stem + ".json")) as f:
            row = json.load(f)
        q = row["clave"]["cantidad"]
        b, fo = r["beta"], r["fos"]
        pof = r.get("pof")
        if q.startswith("pf"):
            mine = pof["value"] if pof else b["pof_lognormal"]
        else:
            mine = b["lognormal"]
        oracle = row["criterio"]["ref"]
        out.append(
            f"| `{stem}` | {ref['_meta']['metodo']} | {r['n_valid']} / {r['n_failed']} | {pof['count'] if pof else '—'} | "
            f"{fo['mean'] if 'mean' in fo else fo['at_model_values']:.6f} | {fo['sd']:.6f} | {b['normal']:.5f} | {b['lognormal']:.5f} | {b['pof_lognormal']:.5f} | "
            f"{pof['value'] if pof else '—'} | {q} | {mine:.5f} | {oracle:.5f} |"
        )
    out.append("")
    return "\n".join(out)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--jobs", type=int, default=os.cpu_count() or 4)
    ap.add_argument("--rows", default="")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    want = [s for s in a.rows.split(",") if s]
    chosen = [s for s in stems() if not want or any(w in s for w in want)]
    if not chosen:
        print("ninguna fila elegida", file=sys.stderr)
        return 2
    texts: dict[str, str] = {}
    t0 = time.perf_counter()
    with cf.ProcessPoolExecutor(max_workers=a.jobs) as ex:
        for stem, text in ex.map(one, chosen):
            texts[stem] = text
            print(f"{stem}: listo ({time.perf_counter() - t0:.0f} s)", flush=True)
    if a.check:
        bad = 0
        for stem, text in texts.items():
            path = os.path.join(HERE, stem + ".json")
            old = open(path).read() if os.path.exists(path) else ""
            if old != text:
                bad += 1
                print(f"DIFIERE: {stem}")
        print(f"{len(texts)} filas, {bad} difieren")
        return 1 if bad else 0
    for stem, text in texts.items():
        with open(os.path.join(HERE, stem + ".json"), "w") as f:
            f.write(text)
    if len(chosen) == len(stems()):
        with open(os.path.join(HERE, "TABLA.md"), "w") as f:
            f.write(table(texts))
    print(f"{len(texts)} referencias escritas")
    return 0


if __name__ == "__main__":
    sys.exit(main())
