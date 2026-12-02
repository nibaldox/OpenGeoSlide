"""Genera la tabla de FILAS.md (entre las marcas) a partir de filas/*.json. Uso: python3 genera_filas_md.py"""
import json, re
rows = []
for n in json.load(open("filas/INDEX.json")):
    f = json.load(open("filas/" + n)); rows.append((n, f))
def fmt(x, d=4): return "—" if x is None else f"{x:.{d}f}".replace(".", ",")
lines = ["| # | fila (clave) | archivo | variables (σ) | método | oráculo (sem. 1 / ref 20 sem.) | programs / publicado | Taylor ogs | criterio (banda) | estado |",
         "|---|---|---|---|---|---|---|---|---|---|"]
for k, (n, f) in enumerate(rows, 1):
    c = f["clave"]; o = f["cifra_oraculo"]; cr = f["criterio"]; P = f["model"]["analysis"]["probabilistic"]
    vs = "; ".join(f'{v["id"].replace("_undrained_strength","_Su").replace("_friction_angle","_φ").replace("_cohesion","_c").replace("_unit_weight","_γ").replace("_strength_gradient","_gradSu")} {v["sd"]}' for v in P["variables"])
    corr = " ρ: " + ", ".join(f'{x["rho"]}' for x in P.get("correlations", [])) if P.get("correlations") else ""
    orc = fmt(o["valor"]) + ("" if o.get("valor_ref") is None else f' / {fmt(o["valor_ref"])}')
    pr = f["programs"]; pub = f["publicado"]
    pp = (f'{fmt(pr["min"], 4)}–{fmt(pr["max"], 4)}' if pr["min"] != pr["max"] else fmt(pr["min"], 4)) if pr else f'{pub[0]["value"]} ({pub[0]["source"]})'
    t = f["taylor_ogs"]
    tg = f'{fmt(t["ours"], 4)} ({100*t["dif_rel"]:+.2f} %)'.replace(".", ",") if t else "—"
    if cr["regla"].startswith("Taylor"):
        crit = "±0,5 % rel." + (" y Φ(−β)" if c["cantidad"] == "pf-taylor" else "") + (f' ; programs ±{f["criterio"]["banda_programs"]["tol_caso"]}' if "banda_programs" in cr else (f' ; publ. ±{cr["banda_publicado"]["tol_caso"]} (inf.)' if "banda_publicado" in cr else ""))
    else:
        b = cr["banda_ref_F92"] if cr.get("ref_principal") == "ref_F92" else cr["banda_oraculo"]
        crit = f'[{fmt(b[0])}; {fmt(b[1])}]' + (" ref F9.2 (D2)" if cr.get("ref_principal") == "ref_F92" else "")
        bp = cr.get("banda_programs")
        if bp: crit += " ; programs " + ("vinc." if bp.get("vinculante") else "inf.")
    est = f["estado"] + ("" if f["estado"] == "lista" else " (D1)")
    lines.append(f'| {k} | {c["id"]} {c["cantidad"]} {c["metodo"]} {c["superficie"]} {c["fuente"]} | `{n}` | {vs}{corr} | {c["metodo"]} | {orc} | {pp} | {tg} | {crit} | {est} |')
open("filas/TABLA.md", "w").write("\n".join(lines) + "\n")
print("\n".join(lines))

# --- FILAS.md ---
tpl = open("FILAS.tpl.md").read()
tl = ["| fila | cantidad | ogs | oráculo | dif. rel. | μ_F ogs / oráculo | σ_F ogs / oráculo | corridas | 0,5 % |", "|---|---|---|---|---|---|---|---|---|"]
for n, f in rows:
    t = f["taylor_ogs"]
    if not t: continue
    c = f["clave"]
    tl.append(f'| {c["id"]} {c["metodo"]} | {t["cantidad"]} | {t["ours"]:.5f} | {t["ref"]:.5f} | {100*t["dif_rel"]:+.3f} % | {t["fos_media"]:.5f} / {t["oraculo"]["fos_media"]:.5f} | {t["sd_fos"]:.5f} / {t["oraculo"]["sd_fos"]:.5f} | {t["corridas_cli"]} | {"sí" if t["cumple_0_5_pct"] else "NO"} |')
crit = json.load(open("oraculo/semillas/criterio_vs_oraculo.json"))
cl = ["| fila | ref (20 sem.) | tol_caso | 3·SE | pasan vs oráculo | pasan vs programs ± tol | pasan «dentro de programs» literal |", "|---|---|---|---|---|---|---|"]
for r in crit:
    cl.append(f'| {r["fila"]} | {r["ref20"]:.4f} | {r["tol_caso"]} | {r["tres_se"]:.4f} | {r["pasan_vs_oraculo"]}/20 | {"—" if r["pasan_vs_programs_con_tol"] is None else str(r["pasan_vs_programs_con_tol"]) + "/20"} | {"—" if r["pasan_programs_literal"] is None else str(r["pasan_programs_literal"]) + "/20"} |')
nvinc = sum(1 for n, f in rows if (f["criterio"].get("banda_programs") or {}).get("vinculante"))
out = tpl.replace("{{TABLA}}", "\n".join(lines)).replace("{{TAYLOR}}", "\n".join(tl)).replace("{{CRIT}}", "\n".join(cl)).replace("{{NVINC}}", str(nvinc))
open("FILAS.md", "w").write(out)
print("FILAS.md", len(out), "bytes; vinculantes", nvinc)
