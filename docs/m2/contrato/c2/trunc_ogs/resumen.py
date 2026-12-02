"""Une trunc_ogs/resultados_*.json en trunc_ogs/resultados.json (clave "entrada:cantidad") y imprime la tabla A (cSlope) frente a B (F9.2)."""
import glob, json, math
R = {}
for f in glob.glob("trunc_ogs/resultados_*.json"): R.update({int(k): v for k, v in json.load(open(f)).items()})
ORA = json.load(open("oraculo/semillas/se_delta.json")); ORA = {r["idx"]: r for r in ORA}
out = {}
print("| # | id | método | acept. rechazo conjunto | ρ lograda A / B | μ_F A / B | β_LN cSlope(20 sem.) | β_LN A (ogs) | β_LN B (ogs) | Δ(B−A) | SE(Δ)≈ | pof A / B |")
print("|---|---|---|---|---|---|---|---|---|---|---|---|")
for i in sorted(R):
    r = R[i]; A, B = r["A_cslope_rechazo"], r["B_cdf_f92"]
    d = B["beta_ln"] - A["beta_ln"]; se = math.hypot(A["se_beta_ln"], B["se_beta_ln"]) * 0.5  # SE con ε comunes ≈ la mitad (cota gruesa)
    for q, a, b in (("beta-mc", A["beta_ln"], B["beta_ln"]), ("pf-mc", A["pf"], B["pf"])):
        out[f"{i}:{q}"] = {"N": r["N"], "A_cslope_rechazo": a, "B_cdf_f92": b, "delta_B_menos_A": b - a, "se_B_beta_ln": B["se_beta_ln"],
                           "aceptacion_rechazo_conjunto": r["aceptacion_rechazo_conjunto"], "corr_A": r["corr_A"], "corr_B": r["corr_B"]}
    print(f'| {i} | {r["id"]} | | {r["aceptacion_rechazo_conjunto"]:.3f} | {r["corr_A"]:.3f} / {r["corr_B"]:.3f} | {A["mu"]:.4f} / {B["mu"]:.4f} | {ORA[i]["beta_ln"]:.4f} | {A["beta_ln"]:.4f} | {B["beta_ln"]:.4f} | {d:+.4f} | {math.hypot(A["se_beta_ln"],B["se_beta_ln"]):.4f} | {A["pf"]:.4f} / {B["pf"]:.4f} |')
json.dump(out, open("trunc_ogs/resultados.json", "w"), indent=1)
