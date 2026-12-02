"""Genera `prob_errors_s10.json`: los 38 casos de `docs/m2/contrato/c1/sondas/s10_errores.py` (documento inválido y mensaje exacto de
`ref_prob.validate_probabilistic`) para la prueba de la validación local de la web (`probabilistic.test.ts`).

Correr desde la raíz del repo, con el entorno del oráculo (numpy):
    env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python apps/web/src/editor/state/data/gen_prob_errors.py

Cada caso: {id, model, expected}. `expected` es el texto sin el prefijo `InvalidModel: `, o `null` si la referencia acepta el documento.
"""
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), *[".."] * 6))
SONDAS = os.path.join(ROOT, "docs", "m2", "contrato", "c1", "sondas")
sys.path.insert(0, SONDAS)
src = open(os.path.join(SONDAS, "s10_errores.py"), encoding="utf-8").read()
# Se ejecuta la definición de los casos sin el ciclo que los imprime.
head = src.split("fails = 0")[0]
ns: dict = {}
os.chdir(SONDAS)
exec(compile(head, "s10_errores.py", "exec"), ns)
out = []
for cid, model, expected in ns["CASES"]:
    msg = expected[len("InvalidModel: "):] if expected.startswith("InvalidModel: ") else None
    out.append({"id": cid, "model": model, "expected": msg})
path = os.path.join(os.path.dirname(__file__), "prob_errors_s10.json")
with open(path, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
    f.write("\n")
print(len(out), "casos", sum(c["expected"] is None for c in out), "sin error")
