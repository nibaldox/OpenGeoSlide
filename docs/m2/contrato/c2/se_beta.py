"""SE del estimador Monte Carlo de β (normal y lognormal) y de la PoF, por el método delta, y su validación contra la
dispersión real del oráculo entre semillas.

Fórmulas (n muestras válidas del FS, momentos muestrales: media μ, desviación σ, asimetría g1 = m3/σ³, curtosis k = m4/σ⁴):
  Var(μ̂) = σ²/n;  Var(σ̂) ≈ σ²(k − 1)/(4n);  Cov(μ̂, σ̂) ≈ σ² g1/(2n)
  SE(β)² = ∇β' Σ ∇β, con ∇β = (∂β/∂μ, ∂β/∂σ), Σ = [[Var μ̂, Cov], [Cov, Var σ̂]]
  β_N  = (μ − 1)/σ                 ->  ∇ = (1/σ, −β/σ)  ->  SE² = (1/n)[1 − β g1 + β²(k − 1)/4]
  β_LN = ln(μ/√(1+V²))/√ln(1+V²), V = σ/μ  ->  gradiente analítico (derivadas centrales en el código).
  SE(pof) = √(p(1 − p)/n)
Citas: método delta, Casella & Berger (2002) *Statistical Inference* 2.ª ed., §5.5.4; varianza y covarianza de los momentos
muestrales, Cramér (1946) *Mathematical Methods of Statistics*, cap. 27 (con m3, m4 muestrales)."""
import json, math, statistics as st, sys

def moments(x):
    n = len(x); mu = sum(x) / n
    m2 = sum((v - mu) ** 2 for v in x) / n; m3 = sum((v - mu) ** 3 for v in x) / n; m4 = sum((v - mu) ** 4 for v in x) / n
    s = math.sqrt(sum((v - mu) ** 2 for v in x) / (n - 1))
    return n, mu, s, m3 / m2 ** 1.5, m4 / m2 ** 2

def beta_n(mu, s): return (mu - 1) / s
def beta_ln(mu, s):
    v2 = (s / mu) ** 2; return math.log(mu / math.sqrt(1 + v2)) / math.sqrt(math.log(1 + v2))

def se_beta(x, kind):
    n, mu, s, g1, k = moments(x)
    f = beta_n if kind == "n" else beta_ln
    h = 1e-6
    dmu = (f(mu * (1 + h), s) - f(mu * (1 - h), s)) / (2 * mu * h)
    ds = (f(mu, s * (1 + h)) - f(mu, s * (1 - h))) / (2 * s * h)
    var = (dmu ** 2 * s ** 2 + ds ** 2 * s ** 2 * (k - 1) / 4 + 2 * dmu * ds * s ** 2 * g1 / 2) / n
    return math.sqrt(var), f(mu, s)

def se_pof(p, n): return math.sqrt(p * (1 - p) / n)

if __name__ == "__main__":
    D = json.load(open(sys.argv[1]))
    out = []
    print("| # | id | método | β_LN medio | SE delta (media 20 sem.) | sd entre semillas | cociente | SE(pof) binomial | sd pof entre semillas |")
    print("|---|---|---|---|---|---|---|---|---|")
    for r in D:
        if "mc" not in r: continue
        se = [se_beta(m["fos_samples"], "ln")[0] for m in r["mc"]]
        bl = [m["betaLognormal"] for m in r["mc"]]; pf = [m["pf"] for m in r["mc"]]
        sen = [se_beta(m["fos_samples"], "n")[0] for m in r["mc"]]; bn = [m["betaNormal"] for m in r["mc"]]
        for m in r["mc"]:  # el β calculado aquí coincide con el del oráculo
            assert abs(beta_ln(*moments(m["fos_samples"])[1:3]) - m["betaLognormal"]) < 1e-9
        pm = st.mean(pf)
        row = dict(idx=r["idx"], id=r["id"], method=r["method"], beta_ln=st.mean(bl), se_delta_ln=st.mean(se), sd_seeds_ln=st.stdev(bl),
                   beta_n=st.mean(bn), se_delta_n=st.mean(sen), sd_seeds_n=st.stdev(bn), pof=pm, se_pof=se_pof(pm, r["mc"][0]["n_valid"]),
                   sd_seeds_pof=st.stdev(pf))
        out.append(row)
        print(f'| {r["idx"]} | {r["id"]} | {r["method"]} | {row["beta_ln"]:.4f} | {row["se_delta_ln"]:.4f} | {row["sd_seeds_ln"]:.4f} | {row["sd_seeds_ln"]/row["se_delta_ln"]:.2f} | {row["se_pof"]:.5f} | {row["sd_seeds_pof"]:.5f} |')
    json.dump(out, open("oraculo/semillas/se_delta.json", "w"), indent=1)
