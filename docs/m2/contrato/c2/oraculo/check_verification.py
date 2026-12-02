"""Compara la salida de run_oracle.mjs con las 26 filas `computed` de verification.json (a 4 decimales).
Uso: env -u PYTHONPATH -u PYTHONHOME python3 check_verification.py oraculo_out.json  (ORACLE_SRC definido)
Sale con código 1 si alguna fila difiere."""
import json, os, sys
SRC = os.path.expandvars("$ORACLE_SRC")
ver = json.load(open(SRC + "/packages/website/src/content/generated/verification.json"))["reliability"]
out = json.load(open(sys.argv[1]))
byidx = {r["idx"]: r for r in out}
n = bad = 0
for i, e in enumerate(ver):
    if i not in byidx:
        continue
    r = byidx[i]
    assert r["id"] == e["id"], (i, r["id"], e["id"])
    for row in e["rows"]:
        # un id repetido aparece con otras superficies: la posición i identifica la entrada
        chk = next(c for c in r["checks"] if c["q"] == row["quantity"])
        ok = round(chk["value"], 4) == row["computed"]
        n += 1; bad += (not ok)
        print(f'{i:2d} {e["id"]:6s} {row["quantity"]:10s} verification.json={row["computed"]:<8} oraculo={round(chk["value"],4):<8} {"OK" if ok else "DIFIERE"}')
print(f"{n} filas, {bad} difieren")
sys.exit(1 if bad else 0)
