"""Valida el modelo base de cada fila (sin `probabilistic`, versión 0.8) con el CLI v0.7.0 y compara su FS con el FS en la
media del oráculo. Salida: filas/BASE_OK.json. Uso: OGS=<ruta al ogs v0.7.0> python3 validar_base.py"""
import json, os, subprocess, sys, tempfile
OGS = os.environ.get("OGS", os.path.expanduser("~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs"))
res = {}; bad = 0
for name in json.load(open("filas/INDEX.json")):
    f = json.load(open("filas/" + name)); m = json.loads(json.dumps(f["model"]))
    m["analysis"].pop("probabilistic"); m["version"] = "0.8"
    with tempfile.NamedTemporaryFile("w", suffix=".ogs.json", delete=False) as t: json.dump(m, t); p = t.name
    r = subprocess.run([OGS, "analyze", p], capture_output=True, text=True); os.unlink(p)
    j = json.loads(r.stdout); x = j["results"][0]
    ref = f["cifra_oraculo"]["fos_media"]
    ok = x["status"] == "converged" and abs(x["fos"] / ref - 1) < 2e-4
    bad += (not ok)
    res[name] = {"engine": j["engine"], "status": x["status"], "fos_ogs": x["fos"], "fos_oraculo": ref, "dif_rel": x["fos"] / ref - 1}
    print(f'{"OK " if ok else "MAL"} {name[:62]:62s} ogs {x["fos"]:.5f} oráculo {ref:.5f} {100*(x["fos"]/ref-1):+.4f} %')
json.dump(res, open("filas/BASE_OK.json", "w"), indent=1)
print(len(res), "filas;", bad, "fuera de 0,02 %"); sys.exit(1 if bad else 0)
