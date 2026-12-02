"""Efecto del truncamiento por omisión de cSlope y dispersión por semilla del oráculo (20 semillas, N = 10 000).
Entradas: semillas/mc_seeds0-19_trunc_cslope.json, trunc/mc_seeds0-19_trunc_off.json, cases.json.
Salida: trunc/resumen.json y una tabla Markdown por stdout."""
import json, math, statistics as st
ON = json.load(open("semillas/mc_seeds0-19_trunc_cslope.json"))
OFF = json.load(open("trunc/mc_seeds0-19_trunc_off.json"))
CASES = json.load(open("cases.json"))
def phi(x): return 0.5 * math.erfc(-x / math.sqrt(2))
NONNEG = {"cohesion", "frictionAngle", "undrainedShearStrength", "unitWeight"}
def mean_of(c, v):
    m = c["definition"]["materials"][v["material"]]["model"]
    return m[v["field"]]
def trunc_mass(c):
    """Masa normal fuera de [min, max] de cSlope por variable (independientes; sin correlación)."""
    out = []
    for v in c["variables"]:
        mu, sd = mean_of(c, v), v["sd"]
        lo = 0.0 if v["field"] in NONNEG else None
        hi = 89.9 if v["field"] == "frictionAngle" else None
        p = (phi((lo - mu) / sd) if lo is not None else 0) + ((1 - phi((hi - mu) / sd)) if hi is not None else 0)
        out.append(dict(material=c["definition"]["materials"][v["material"]]["name"], field=v["field"], mean=mu, sd=sd, masa_fuera=p))
    return out
rows = []
for a, b in zip(ON, OFF):
    if "mc" not in a: continue
    c = CASES[a["idx"]]
    def agg(r, key):
        x = [m[key] for m in r["mc"]]
        return st.mean(x), st.stdev(x)
    pf1, pf1s = agg(a, "pf"); pf0, pf0s = agg(b, "pf")
    b1, b1s = agg(a, "betaLognormal"); b0, b0s = agg(b, "betaLognormal")
    n1, n1s = agg(a, "betaNormal"); n0, n0s = agg(b, "betaNormal")
    m1, _ = agg(a, "meanFOS"); m0, _ = agg(b, "meanFOS")
    s1, _ = agg(a, "sdFOS"); s0, _ = agg(b, "sdFOS")
    seed1 = next(m for m in a["mc"] if m["seed"] == c["seed"])
    rows.append(dict(idx=a["idx"], id=a["id"], method=a["method"], fos_media=seed1["fos"],
        trunc_masa=trunc_mass(c), correlations=c["correlations"],
        seed1=dict(pf=seed1["pf"], beta_ln=seed1["betaLognormal"], beta_n=seed1["betaNormal"], mu=seed1["meanFOS"], sd=seed1["sdFOS"]),
        on=dict(pf=pf1, pf_sd=pf1s, beta_ln=b1, beta_ln_sd=b1s, beta_n=n1, beta_n_sd=n1s, mu=m1, sd=s1),
        off=dict(pf=pf0, pf_sd=pf0s, beta_ln=b0, beta_ln_sd=b0s, beta_n=n0, beta_n_sd=n0s, mu=m0, sd=s0),
        failed_max=max(m["failed"] for m in a["mc"])))
json.dump(rows, open("trunc/resumen.json", "w"), indent=1)
print("| # | id | método | FS media | masa fuera (máx) | pf con trunc | pf sin trunc | Δpf | β_LN con | β_LN sin | Δβ_LN | sd entre semillas β_LN |")
print("|---|---|---|---|---|---|---|---|---|---|---|---|")
for r in rows:
    mm = max(t["masa_fuera"] for t in r["trunc_masa"])
    print(f'| {r["idx"]} | {r["id"]} | {r["method"]} | {r["fos_media"]:.4f} | {mm:.4f} | {r["on"]["pf"]:.4f} | {r["off"]["pf"]:.4f} | {r["off"]["pf"]-r["on"]["pf"]:+.4f} | {r["on"]["beta_ln"]:.4f} | {r["off"]["beta_ln"]:.4f} | {r["off"]["beta_ln"]-r["on"]["beta_ln"]:+.4f} | {r["on"]["beta_ln_sd"]:.4f} |')
