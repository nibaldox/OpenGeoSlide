"""Prueba el criterio de F9.9 contra el propio oráculo: cada una de las 20 semillas (0-19, trunc cSlope) de cada fila MC debe
pasar |valor_semilla − ref_20| ≤ max(tol_caso, 3·SE) y la distancia al intervalo programs ≤ max(tol_caso, 3·SE); además el
cumplimiento LITERAL de «dentro del rango programs» (sin tolerancia). Salida: oraculo/semillas/criterio_vs_oraculo.json."""
import json, glob, statistics as st
F = [json.load(open(n)) for n in sorted(glob.glob("filas/*mc*.json"))]
S20 = json.load(open("oraculo/semillas/mc_seeds0-19_trunc_cslope.json"))
out = []
print("| fila | ref(20 sem.) | tol_caso | 3·SE | semillas que pasan vs oráculo | vs programs+tol | vs programs literal | semilla 1 vs programs literal |")
print("|---|---|---|---|---|---|---|---|")
for f in F:
    i = f["clave"]["entrada"]; q = f["clave"]["cantidad"]; key = "pf" if q == "pf-mc" else "betaLognormal"
    c = f["criterio"]; ref = c["ref"]; tol = max(c["tol_caso"], 3 * c["se_ref"])
    vals = [m[key] for m in S20[i]["mc"]]; pr = f["programs"]
    ok_o = sum(abs(v - ref) <= tol for v in vals)
    lo, hi = (min(pr.values()), max(pr.values())) if pr else (None, None)
    ok_p = sum(lo - tol <= v <= hi + tol for v in vals) if pr else None
    ok_lit = sum(lo <= v <= hi for v in vals) if pr else None
    v1 = f["cifra_oraculo"]["valor"]
    out.append({"fila": f'{f["clave"]["id"]}/{q}/{f["clave"]["metodo"]}', "entrada": i, "ref20": ref, "tol_caso": c["tol_caso"], "tres_se": 3 * c["se_ref"],
                "pasan_vs_oraculo": ok_o, "pasan_vs_programs_con_tol": ok_p, "pasan_programs_literal": ok_lit, "n_semillas": len(vals)})
    print(f'| {f["clave"]["id"]} {q} {f["clave"]["metodo"][:2]} | {ref:.4f} | {c["tol_caso"]} | {3*c["se_ref"]:.4f} | {ok_o}/20 | {ok_p}/20 | {ok_lit}/20 | {"sí" if pr and lo <= v1 <= hi else "no"} |')
json.dump(out, open("oraculo/semillas/criterio_vs_oraculo.json", "w"), indent=1)
