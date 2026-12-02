"""Taylor (FOSM, F9.4) con el CLI de ogs v0.7.0: 2n + 1 corridas sobre la superficie fija de cada fila Taylor.
Lee filas/*.json (analysis.probabilistic del propio archivo: variables, correlaciones), aplica cada valor al campo del
material, corre `ogs analyze` y calcula  μ_F = F(μ),  σ_F² = Σij ρij (ΔFi/2)(ΔFj/2),  β_N = (μ_F − 1)/σ_F,
β_LN = ln(μ_F/√(1+V²))/√ln(1+V²), V = σ_F/μ_F,  Φ(−β_LN) con erfc.  Con truncamiento el paso se recorta al dominio
(F9.2.1) y se usa la diferencia centrada con el paso real (ninguna fila Taylor recorta: verificado abajo).
Salida: taylor/resultados.json (clave "entrada:cantidad"). Uso: OGS=<ogs v0.7.0> python3 taylor/taylor_ogs.py"""
import json, math, os, subprocess, sys, tempfile
OGS = os.environ.get("OGS", os.path.expanduser("~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs"))
DOM = {"unit_weight": (0.0, math.inf), "cohesion": (0.0, math.inf), "undrained_strength": (0.0, math.inf),
       "friction_angle": (0.0, 89.0), "ru": (0.0, 1.0), "strength_gradient": (-math.inf, math.inf)}  # strength_gradient: sin dominio (D1)
def phi(x): return 0.5 * math.erfc(-x / math.sqrt(2))
def fos(model):
    m = json.loads(json.dumps(model)); m["analysis"].pop("probabilistic"); m["version"] = "0.8"
    with tempfile.NamedTemporaryFile("w", suffix=".ogs.json", delete=False) as t: json.dump(m, t); p = t.name
    try:
        r = json.loads(subprocess.run([OGS, "analyze", p], capture_output=True, text=True).stdout)["results"][0]
    finally: os.unlink(p)
    assert r["status"] == "converged", r["status"]
    return r["fos"]
def get(model, tgt):
    return next(m for m in model["materials"] if m["id"] == tgt["material"])[tgt["param"]]
def with_value(model, tgt, x):
    m = json.loads(json.dumps(model)); next(a for a in m["materials"] if a["id"] == tgt["material"])[tgt["param"]] = x; return m
def beta_ln(mu, s):
    v2 = (s / mu) ** 2; return math.log(mu / math.sqrt(1 + v2)) / math.sqrt(math.log(1 + v2))
out = {}
ORA = json.load(open("oraculo/oraculo_out.json"))
for name in json.load(open("filas/INDEX.json")):
    f = json.load(open("filas/" + name))
    if not f["clave"]["cantidad"].endswith("taylor"): continue
    M = f["model"]; P = M["analysis"]["probabilistic"]; V = P["variables"]; n = len(V)
    f0 = fos(M); dF = []; terms = []; clipped = False
    for v in V:
        mu = get(M, v["target"]); s = v["sd"]; lo, hi = DOM[v["target"]["param"]]
        a, b = max(lo, mu - s), min(hi, mu + s); clipped |= (a != mu - s or b != mu + s)
        Fa, Fb = fos(with_value(M, v["target"], a)), fos(with_value(M, v["target"], b))
        d = (Fb - Fa) * (2 * s) / (b - a)            # derivada centrada con el paso real × 2σ
        dF.append(d); terms.append({"id": v["id"], "mean": mu, "sd": s, "x_minus": a, "x_plus": b, "F_minus": Fa, "F_plus": Fb, "dF": d})
    idx = {v["id"]: k for k, v in enumerate(V)}
    rho = [[1.0 if i == j else 0.0 for j in range(n)] for i in range(n)]
    for c in P.get("correlations", []): rho[idx[c["a"]]][idx[c["b"]]] = rho[idx[c["b"]]][idx[c["a"]]] = c["rho"]
    var = sum(rho[i][j] * dF[i] / 2 * dF[j] / 2 for i in range(n) for j in range(n))
    sd = math.sqrt(var); bl = beta_ln(f0, sd / 1.0); bn = (f0 - 1) / sd
    o = ORA[f["clave"]["entrada"]]["taylor"]
    r = {"corridas_cli": 2 * n + 1, "fos_media": f0, "sd_fos": sd, "beta_normal": bn, "beta_lognormal": bl, "pof_lognormal": phi(-bl),
         "paso_recortado": clipped, "terminos": terms,
         "oraculo": {"fos_media": o["fos"], "sd_fos": o["sdFOS"], "beta_normal": o["betaNormal"], "beta_lognormal": o["betaLognormal"], "pof_lognormal": o["pfLognormal"]}}
    q = f["clave"]["cantidad"]; ours = r["beta_lognormal"] if q == "beta-taylor" else r["pof_lognormal"]; ref = f["cifra_oraculo"]["valor"]
    r["cantidad"] = q; r["ours"] = ours; r["ref"] = ref; r["dif_rel"] = ours / ref - 1
    r["cumple_0_5_pct"] = abs(ours / ref - 1) <= 0.005
    out[f'{f["clave"]["entrada"]}:{q}'] = r
    print(f'{"OK " if r["cumple_0_5_pct"] else "NO "} {name[:58]:58s} ogs {ours:.5f} oráculo {ref:.5f} {100*(ours/ref-1):+.3f} %  (μF {f0:.5f} vs {o["fos"]:.5f}; σF {sd:.5f} vs {o["sdFOS"]:.5f})')
json.dump(out, open("taylor/resultados.json", "w"), indent=1)
