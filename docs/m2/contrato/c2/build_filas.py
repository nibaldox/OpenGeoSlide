"""Genera filas/<clave>.json (una por fila de reliability de cSlope; 26) a partir de oraculo/cases.json, del conversor
cslope_to_ogs.py, de verification.json (programs/published) y de las corridas del oráculo (oraculo/semillas, oraculo/trunc).
Uso: ORACLE_SRC=$TMPDIR/cslope-src env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python build_filas.py
Si existe taylor/resultados.json y trunc_ogs/resultados.json los incorpora a cada fila."""
import json, os, statistics as st, math, copy
from cslope_to_ogs import convert, slug, FIELD_OGS

SRC = os.path.expandvars("$ORACLE_SRC")
C = json.load(open("oraculo/cases.json"))
VER = json.load(open(SRC + "/packages/website/src/content/generated/verification.json"))["reliability"]
ORA = json.load(open("oraculo/oraculo_out.json"))                     # semilla 1 (la de cSlope)
S20 = json.load(open("oraculo/semillas/mc_seeds0-19_trunc_cslope.json"))
SE = {r["idx"]: r for r in json.load(open("oraculo/semillas/se_delta.json"))}
TR = json.load(open("oraculo/trunc/resumen.json")); TR = {r["idx"]: r for r in TR}
TAY = json.load(open("taylor/resultados.json")) if os.path.exists("taylor/resultados.json") else {}
TOG = json.load(open("trunc_ogs/resultados.json")) if os.path.exists("trunc_ogs/resultados.json") else {}

PROG = {"Commercial program A": "Slide2 v7.0 (manual 2022)", "Commercial program A (lognormal)": "Slide2 v7.0 (manual 2022), β lognormal",
        "Commercial program B": "SLOPE/W (manual Oct 2022)", "Program D": "Program D (no identificado)",
        "Duncan (2000)": "Duncan (2000)", "Hassan & Wolff (1999)": "Hassan & Wolff (1999)"}
TAG = {"Commercial program A": "s2", "Commercial program A (lognormal)": "s2", "Commercial program B": "sw", "Program D": "pD",
       "Duncan (2000)": "dun", "Hassan & Wolff (1999)": "hw"}
STAT = {  # entradas retenidas: causa
    5: "El formato congelado (F9.0/F9.2.1) no incluye `strength_gradient` de `undrained` como variable; V023 varía la tasa de la "
       "resistencia con la profundidad (suRateOfChange, σ = 0,1885 kPa/m). Ver «Decisiones pedidas» D1.",
}
SEED, N = 0, 10000

def surf_tag(e):
    d = e["definition"]
    if d.get("customSearchPlanes"):
        p = d["customSearchPlanes"][0]; return f'c{p["cx"]}_{p["cy"]}_{p["radius"]}'
    return "arco41"

def build_vars(e, base):
    mats = [m["id"] for m in base["materials"]]
    out = []
    for v in e["variables"]:
        mid = mats[v["material"]]; param = FIELD_OGS[v["field"]]
        mat = next(m for m in base["materials"] if m["id"] == mid)
        if v["field"] == "unitWeight":
            assert mat.get("unit_weight_sat") is None, "cSlope desplaza γsat con γ; ogs no: revisar"
        out.append({"id": f"{mid}_{param}", "target": {"material": mid, "param": param}, "dist": v.get("distribution") or "normal",
                    "sd": v["sd"], "source": f'cSlope 0f07e7a reliability-cases.ts {e["id"]}: {e["reference"]}'})
    return out

def build_corr(e, vs):
    return [{"a": vs[c["a"]]["id"], "b": vs[c["b"]]["id"], "rho": c["rho"]} for c in (e["correlations"] or [])]

def main():
    os.makedirs("filas", exist_ok=True)
    index = []
    for i, e in enumerate(C):
        base = convert(e)
        vs = build_vars(e, base)
        ver = VER[i]; assert ver["id"] == e["id"]
        for row in ver["rows"]:
            q = row["quantity"]
            checks = [c for c in e["checks"] if c[0] == q]
            tol_caso = max(c[3] for c in checks)
            kind = "taylor" if q.endswith("taylor") else "mc"
            rel = {"method": "taylor" if kind == "taylor" else "monte_carlo", "mode": "fixed_surface"}
            if kind == "mc": rel.update({"samples": N, "seed": SEED, "store_samples": False})
            prob = {"variables": vs}
            cs = build_corr(e, vs)
            if cs: prob["correlations"] = cs
            prob["reliability"] = rel
            model = copy.deepcopy(base)
            model["version"] = "0.9"
            model["meta"]["id"] = f'{e["id"]}-{q}'
            model["meta"]["title"] = f'{e["title"]} ({q})'
            model["meta"]["notes"] = ("Fila de aceptación de confiabilidad M2-C2, convertida de la entrada %d de reliability-cases.ts "
                "(cSlope 0f07e7a). La media de cada variable es el valor del material (F9.2); sin min/max: manda el dominio de F9.2.1." % i)
            model["analysis"]["probabilistic"] = prob
            # oráculo
            o1 = ORA[i]; s20 = S20[i]
            if kind == "taylor":
                oraculo = {"semilla": None, "valor": o1["taylor"]["betaLognormal"] if q == "beta-taylor" else o1["taylor"]["pfLognormal"],
                           "fos_media": o1["taylor"]["fos"], "beta_normal": o1["taylor"]["betaNormal"], "sd_fos": o1["taylor"]["sdFOS"]}
                ref = oraculo["valor"]
            else:
                key = "pf" if q == "pf-mc" else "betaLognormal"
                v1 = next(m[key] for m in o1["mc"]); v20 = [m[key] for m in s20["mc"]]
                oraculo = {"semilla": 1, "muestras": N, "valor": v1, "valor_ref": st.mean(v20), "sd_entre_semillas_0_19": st.stdev(v20),
                           "fos_media": o1["mc"][0]["fos"]}
                ref = st.mean(v20)
                se = SE[i]["se_pof"] if q == "pf-mc" else SE[i]["se_delta_ln"]
                oraculo["se_ref"] = se
            prog = row["programs"]; pubs = row["published"]
            fuentes = [{"valor": c[1], "fuente": PROG[c[2]], "tol_cslope": c[3]} for c in checks]
            fila = {
                "clave": {"id": e["id"], "entrada": i, "cantidad": q, "metodo": e["method"], "superficie": surf_tag(e),
                          "fuente": "+".join(dict.fromkeys(TAG[c[2]] for c in checks))},
                "estado": "retenida" if i in STAT else "lista",
                "causa_retencion": STAT.get(i),
                "cifra_oraculo": oraculo,
                "programs": prog, "publicado": pubs or None, "fuentes_cslope": fuentes, "tol_caso": tol_caso,
                "salida_comparada": {"pf-mc": "probabilistic.methods[m].pof", "beta-mc": "…beta_lognormal", "beta-taylor": "…beta_lognormal",
                                     "pf-taylor": "…pof_lognormal (Φ(−β_lognormal))"}[q],
                "criterio": criterio(kind, q, ref, prog, pubs, tol_caso, oraculo, i),
                "taylor_ogs": TAY.get(f'{i}:{q}'), "truncamiento": trunc_info(i, q), "model": model,
            }
            name = f'{e["id"]}__{q}__{e["method"].lower().replace("morgenstern-price","mp")}__{fila["clave"]["superficie"]}__{fila["clave"]["fuente"]}.json'
            json.dump({"id": f'{e["id"]}-{q}-{i:02d}', **fila}, open("filas/" + name, "w"), indent=1, ensure_ascii=False)
            index.append(name)
    json.dump(index, open("filas/INDEX.json", "w"), indent=1)
    print(len(index), "filas")

def trunc_info(i, q):
    if i not in TR: return None
    t = TR[i]
    r = {"masa_fuera_max_por_variable": max(x["masa_fuera"] for x in t["trunc_masa"]), "oraculo_con_truncamiento_cslope": {"pf": t["on"]["pf"], "beta_ln": t["on"]["beta_ln"]},
         "oraculo_sin_truncamiento": {"pf": t["off"]["pf"], "beta_ln": t["off"]["beta_ln"]}}
    if f"{i}:{q}" in TOG: r["ogs_cdf_vs_rechazo_conjunto"] = TOG[f"{i}:{q}"]
    return r

def criterio(kind, q, ref, prog, pubs, tol_caso, o, i=None):
    if kind == "taylor":
        c = {"regla": "Taylor determinista: |ours − ref| ≤ 0,5 % relativo de ref en β_lognormal"
                      + ("" if q == "beta-taylor" else " y en Φ(−β) (valor ≥ 1e-3)"), "ref": ref, "tol_rel": 0.005,
             "banda_oraculo": [ref * 0.995, ref * 1.005]}
        if prog: c["banda_programs"] = {"regla": "distancia de ours al intervalo programs ≤ tol_caso", "programs": prog, "tol_caso": tol_caso,
                                       "banda": [min(prog.values()) - tol_caso, max(prog.values()) + tol_caso]}
        elif pubs: c["banda_publicado"] = {"regla": "|ours − publicado| ≤ tol_caso (informativa: no hay programs)", "publicado": pubs[0]["value"],
                                           "fuente": pubs[0]["source"], "tol_caso": tol_caso, "banda": [pubs[0]["value"] - tol_caso, pubs[0]["value"] + tol_caso]}
        return c
    tol = max(tol_caso, 3 * o["se_ref"])
    c = {"regla": "MC con seed y samples fijos: |ours − ref| ≤ max(tol_caso, 3·SE), SE de ours (pof: binomial; β: delta, oraculo/../se_beta.py)",
         "ref": ref, "tol_caso": tol_caso, "se_ref": o["se_ref"], "tolerancia_efectiva_con_se_ref": tol, "banda_oraculo": [ref - tol, ref + tol]}
    if prog:
        lo, hi = min(prog.values()), max(prog.values())
        vals = [m["pf" if q == "pf-mc" else "betaLognormal"] for m in S20[i]["mc"]]
        npass = sum(lo - tol <= v <= hi + tol for v in vals)
        c["banda_programs"] = {"regla": "distancia de ours al intervalo programs ≤ max(tol_caso, 3·SE)", "programs": prog,
                              "banda": [lo - tol, hi + tol], "oraculo_20_semillas_que_la_pasan": npass,
                              "vinculante": npass >= 19}
        if npass < 19:
            c["banda_programs"]["regla"] = ("INFORMATIVA en esta fila: el propio oráculo la incumple con %d de 20 semillas (sesgo cSlope-programa "
                                            "≈ tol_caso); " % (20 - npass)) + c["banda_programs"]["regla"]
    t = TOG.get(f"{i}:{q}")
    if t:
        b = t["B_cdf_f92"]; a = t["A_cslope_rechazo"]
        c["medido_con_ogs_N100000"] = {"A_rechazo_conjunto_cslope": a, "B_cdf_F92": b, "dentro_banda_oraculo_B": ref - tol <= b <= ref + tol,
                                      "dentro_banda_programs_B": (lo - tol <= b <= hi + tol) if prog else None}
        # regla estructural (no depende del resultado): variables correlacionadas Y truncamiento con masa > 1e-3 -> las dos
        # semánticas difieren (rechazo conjunto frente a CDF por variable); la referencia principal es la de F9.2 medida con ogs.
        if TR[i]["correlations"] and max(x["masa_fuera"] for x in TR[i]["trunc_masa"]) > 1e-3:
            c["semantica_truncamiento_distinta"] = True
            c["ref_principal"] = "ref_F92"; c["ref_F92"] = b; c["banda_ref_F92"] = [b - tol, b + tol]
            if "banda_programs" in c:
                c["banda_programs"]["vinculante"] = False
                c["banda_programs"]["regla"] = ("INFORMATIVA en esta fila (D2: el β publicado queda más cerca del esquema de cSlope que del de F9.2); "
                                                "distancia de ours al intervalo programs ≤ max(tol_caso, 3·SE)")
            c["nota"] = ("cSlope trunca por rechazo del vector conjunto (reliability.rs:821-849); F9.2 por CDF de cada marginal. Con "
                         "correlación las leyes difieren: la banda contra el oráculo es informativa y la de aceptación es banda_ref_F92 "
                         "(mismo evaluador ogs, muestreo independiente en numpy/scipy). Decisión D2.")
    return c

if __name__ == "__main__":
    main()
