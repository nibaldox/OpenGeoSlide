"""s17 · La correlación que tienen las muestras físicas (E19c.4, R-N-03): `correlation_achieved { pearson, spearman }`.

El `rho` de las correlaciones es el de los puntajes normales de la cópula gaussiana (E19a), no el de los valores físicos. Sin truncar,
una marginal normal conserva el coeficiente; con truncamiento o una marginal asimétrica, no: la revisión RM2 (lente N) midió que
ρ = −0,9 sobre c y φ truncadas da Pearson −0,84 con LHS de 4000 muestras (+0,9 da +0,89). Un ingeniero que declara el coeficiente
que estimó de sus ensayos de c y φ cree que ese es el de las variables: el informe ahora trae el logrado, de Pearson y de Spearman, sobre
todas las muestras físicas (es una propiedad de la entrada, no del resultado). Sin evaluar F: solo el muestreo de `ref_prob.py`."""
import numpy as np

from common import rp


def variable(i, param, dist, value, sd, lo, hi):
    target = {"material": "m", "param": param}
    v = rp.Variable(id=f"v{i}", index=i, target=target, param=param, dist=dist, value=value, sd_in=sd, min_in=lo, max_in=hi, source=None)
    v.prepare()
    return v


def draw(method, vars_, rho, n, seed):
    R = rp.correlation_matrix(vars_, [{"a": vars_[0].id, "b": vars_[1].id, "rho": rho}])
    return (rp.draw_mc if method == "monte_carlo" else rp.draw_lhs)(vars_, R, n, seed).X


c_free = variable(0, "cohesion", "normal", 40.0, 10.0, None, None)
phi_free = variable(1, "friction_angle", "normal", 20.0, 5.0, None, None)
c_cut = variable(0, "cohesion", "normal", 40.0, 10.0, 35.0, 60.0)
phi_cut = variable(1, "friction_angle", "normal", 20.0, 5.0, 18.0, 35.0)
c_ln = variable(0, "cohesion", "lognormal", 40.0, 25.0, None, None)
phi_ln = variable(1, "friction_angle", "lognormal", 20.0, 8.0, None, None)
c_tri = variable(0, "cohesion", "triangular", 40.0, None, 10.0, 90.0)
phi_tri = variable(1, "friction_angle", "uniform", 20.0, None, 10.0, 30.0)

print("== ρ pedido (puntajes normales) y correlación de las muestras físicas ==")
print(f"   {'variables':<34} {'método':<16} {'N':>5} {'ρ':>6}   {'Pearson':>9} {'Spearman':>9}")
rows = [
    ("c, φ normales sin truncar", [c_free, phi_free]),
    ("c, φ normales truncadas [35, 60], [18, 35]", [c_cut, phi_cut]),
    ("c, φ lognormales (CV 0,63 y 0,4)", [c_ln, phi_ln]),
    ("c triangular, φ uniforme", [c_tri, phi_tri]),
]
for name, vs in rows:
    for method, n, seed in (("latin_hypercube", 4000, 11), ("monte_carlo", 4000, 11)):
        for rho in (-0.9, 0.9, -0.5):
            X = draw(method, vs, rho, n, seed)
            P, S = rp.pearson_matrix(X), rp.spearman_matrix(X)
            print(f"   {name:<34} {method:<16} {n:>5} {rho:>6.1f}   {P[0, 1]:>9.5f} {S[0, 1]:>9.5f}")

print()
print("== El caso de la lente: LHS de 4000, c y φ truncadas, ρ = −0,9 y +0,9 (la lente midió −0,84056 y +0,89115) ==")
for rho in (-0.9, 0.9):
    X = draw("latin_hypercube", [c_cut, phi_cut], rho, 4000, 11)
    print(f"   ρ = {rho:+.1f}: Pearson {rp.pearson_matrix(X)[0, 1]:+.5f}  Spearman {rp.spearman_matrix(X)[0, 1]:+.5f}")
X = draw("latin_hypercube", [c_cut, phi_cut], -0.9, 4000, 11)
assert abs(rp.pearson_matrix(X)[0, 1] + 0.84056) < 5e-4

print()
print("== Empates y columna constante ==")
col = np.array([1.0, 1.0, 2.0, 3.0, 3.0])
print("   rangos de (1, 1, 2, 3, 3):", rp.average_ranks(col).tolist(), "(rango promedio en un empate)")
X = np.column_stack([np.arange(6.0), np.full(6, 2.5)])
print("   columna constante: Pearson", rp.pearson_matrix(X).tolist(), "(la correlación no está definida: 0, no NaN)")
