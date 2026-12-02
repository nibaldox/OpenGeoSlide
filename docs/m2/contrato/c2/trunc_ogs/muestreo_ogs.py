"""Mide, con el motor de ogs v0.7.0 como evaluador de F, la diferencia entre dos esquemas de truncamiento sobre las mismas
variables de una fila MC: (A) el de cSlope: rechazo del vector conjunto + valores por omisión min = 0 / φ ≤ 89,9
(reliability.rs:803-849), y (B) el de F9.2/F9.4: cópula gaussiana y CDF restringida por variable, dominios F9.2.1.
Un generador numpy independiente (no es el generador del contrato; solo importa la ley). Evalúa 1 corrida del CLI por muestra.
Uso: python3 trunc_ogs/muestreo_ogs.py <entradas separadas por coma> [N]   -> trunc_ogs/resultados_<entradas>.json"""
import json, math, os, subprocess, sys, tempfile
from multiprocessing import Pool
import numpy as np
from scipy.special import ndtr, ndtri
sys.path.insert(0, ".")
from se_beta import moments, beta_ln, beta_n, se_beta
OGS = os.environ.get("OGS", os.path.expanduser("~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs"))
DOM = {"unit_weight": (0.0, math.inf), "cohesion": (0.0, math.inf), "undrained_strength": (0.0, math.inf), "friction_angle": (0.0, 89.0)}
CS = {"cohesion": (0.0, math.inf), "friction_angle": (0.0, 89.9), "undrained_strength": (0.0, math.inf), "unit_weight": (0.0, math.inf)}
INDEX = json.load(open("filas/INDEX.json"))
def fila_de(entrada):
    for n in INDEX:
        f = json.load(open("filas/" + n))
        if f["clave"]["entrada"] == entrada and f["clave"]["cantidad"].endswith("mc"): return f
def evalua(args):
    model, tg, vals = args
    m = json.loads(json.dumps(model)); m["analysis"].pop("probabilistic", None); m["version"] = "0.8"
    for t, x in zip(tg, vals): next(a for a in m["materials"] if a["id"] == t["material"])[t["param"]] = float(x)
    with tempfile.NamedTemporaryFile("w", suffix=".ogs.json", delete=False, dir=os.environ.get("TMPDIR")) as f: json.dump(m, f); p = f.name
    try:
        out = subprocess.run([OGS, "analyze", p], capture_output=True, text=True).stdout
        if not out: return None
        r = json.loads(out)["results"][0]
        return r["fos"] if r["status"] == "converged" and r["fos"] and r["fos"] > 0 else None
    finally: os.unlink(p)
def stats(x):
    x = [v for v in x if v is not None]; n, mu, s, g1, k = moments(x)
    return dict(n=n, mu=mu, sd=s, pf=sum(v < 1 for v in x) / n, beta_ln=beta_ln(mu, s), beta_n=beta_n(mu, s), se_beta_ln=se_beta(x, "ln")[0])
def main(entradas, N):
    res = {}
    for ent in entradas:
        f = fila_de(ent); M = f["model"]; P = M["analysis"]["probabilistic"]; V = P["variables"]; n = len(V)
        tg = [v["target"] for v in V]; mu = np.array([next(a for a in M["materials"] if a["id"] == t["material"])[t["param"]] for t in tg])
        sd = np.array([v["sd"] for v in V])
        R = np.eye(n)
        ix = {v["id"]: k for k, v in enumerate(V)}
        for c in P.get("correlations", []): R[ix[c["a"]], ix[c["b"]]] = R[ix[c["b"]], ix[c["a"]]] = c["rho"]
        L = np.linalg.cholesky(R); rng = np.random.default_rng(12345 + ent)
        eps = rng.standard_normal((6 * N, n)); z = eps @ L.T
        # A: rechazo conjunto
        lo = np.array([CS[t["param"]][0] for t in tg]); hi = np.array([CS[t["param"]][1] for t in tg])
        xa = mu + sd * z; ok = ((xa >= lo) & (xa <= hi)).all(1); xa = xa[ok][:N]; acc = ok.mean(); assert len(xa) == N
        # B: CDF restringida por variable sobre los mismos z (u = Φ(z))
        zb = z[:N]; lo2 = np.array([DOM[t["param"]][0] for t in tg]); hi2 = np.array([DOM[t["param"]][1] for t in tg])
        Fa = ndtr((lo2 - mu) / sd); Fb = np.where(np.isinf(hi2), 1.0, ndtr((hi2 - mu) / sd))
        xb = mu + sd * ndtri(np.clip(Fa + ndtr(zb) * (Fb - Fa), 1e-300, 1 - 1e-16))
        with Pool(16) as pool:
            fa = pool.map(evalua, [(M, tg, v) for v in xa], chunksize=64)
            fb = pool.map(evalua, [(M, tg, v) for v in xb], chunksize=64)
        A, B = stats(fa), stats(fb)
        # medias de las variables truncadas por cada esquema (relativas a la media del modelo)
        res[ent] = {"id": f["clave"]["id"], "N": N, "aceptacion_rechazo_conjunto": float(acc), "A_cslope_rechazo": A, "B_cdf_f92": B,
                    "media_vars_A": xa.mean(0).tolist(), "media_vars_B": xb.mean(0).tolist(), "sd_vars_A": xa.std(0, ddof=1).tolist(), "sd_vars_B": xb.std(0, ddof=1).tolist(),
                    "corr_A": float(np.corrcoef(xa[:, 0], xa[:, 1])[0, 1]) if n > 1 else None, "corr_B": float(np.corrcoef(xb[:, 0], xb[:, 1])[0, 1]) if n > 1 else None,
                    "n_fallidas_A": sum(v is None for v in fa), "n_fallidas_B": sum(v is None for v in fb)}
        print(ent, f["clave"]["id"], "A", {k: round(v, 4) for k, v in A.items()}, "B", {k: round(v, 4) for k, v in B.items()}, flush=True)
    json.dump(res, open(f"trunc_ogs/resultados_{'_'.join(map(str, entradas))}.json", "w"), indent=1)
if __name__ == "__main__":
    main([int(x) for x in sys.argv[1].split(",")], int(sys.argv[2]) if len(sys.argv) > 2 else 10000)
