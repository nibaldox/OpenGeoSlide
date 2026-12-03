"""s10 · Textos de error `InvalidModel` de PROPUESTA §6: cada caso construye un documento inválido y comprueba el mensaje exacto que
emite `ref_prob.validate_probabilistic`. La salida es la tabla Id → texto que el motor debe reproducir."""
import copy

from common import rp, synthetic_model

base = synthetic_model()
base["materials"].append({"id": "u", "name": "Arcilla", "model": "undrained", "unit_weight": 17.0, "undrained_strength": 25.0})
base["materials"].append({"id": "r", "name": "Roca", "model": "hoek_brown", "unit_weight": 26.0, "ucs": 60.0, "gsi": 3.0, "mi": 10.0, "disturbance": 0.0})
V = lambda **kw: {"id": "x", "target": {"material": "m", "param": "cohesion"}, "dist": "normal", "sd": 4.0, **kw}
REL = {"method": "monte_carlo", "samples": 1000}


def doc(variables=None, correlations=None, reliability=REL, sensitivity=None, version="0.9", mutate=None, **an):
    m = copy.deepcopy(base)
    m["version"] = version
    p = {"variables": variables if variables is not None else [V()]}
    if correlations is not None:
        p["correlations"] = correlations
    if reliability is not None:
        p["reliability"] = reliability
    if sensitivity is not None:
        p["sensitivity"] = sensitivity
    m["analysis"]["probabilistic"] = p
    m["analysis"].update(an)
    if mutate:
        mutate(m)
    return m


def nowater(m):
    m.pop("water")


def resid(m):
    m["analysis"]["strength_state"] = "residual"
    m["materials"][0]["residual"] = {"cohesion": 2.0, "friction_angle": 20.0}


CASES = [
    ("E-01", doc(version="0.8"), 'InvalidModel: analysis.probabilistic requiere version "0.9"'),
    ("E-02", doc(variables=[]), "InvalidModel: analysis.probabilistic.variables está vacío"),
    ("E-03", doc(reliability=None), "InvalidModel: analysis.probabilistic requiere reliability, sensitivity o ambos"),
    ("E-04", doc(variables=[V(id="")]), "InvalidModel: el id de la variable 0 está vacío o tiene espacios al inicio o al final"),
    # E19d.8: tampoco con espacios al inicio o al final (los de `char::is_whitespace` de Rust: U+0085 sí, U+FEFF no).
    ("E-04c", doc(variables=[V(id="   ")]), "InvalidModel: el id de la variable 0 está vacío o tiene espacios al inicio o al final"),
    ("E-04d", doc(variables=[V(id=" x\t")]), "InvalidModel: el id de la variable 0 está vacío o tiene espacios al inicio o al final"),
    ("E-04e", doc(variables=[V(id="\u0085x")]), "InvalidModel: el id de la variable 0 está vacío o tiene espacios al inicio o al final"),
    ("E-04f", doc(variables=[V(id="a b"), V(id="x\ufeff", target={"material": "m", "param": "friction_angle"})]),
     "OK (espacios dentro del id y U+FEFF al final: no son espacios de borde)"),
    ("E-04b", doc(variables=[V(), V(target={"material": "m", "param": "friction_angle"})]), "InvalidModel: id de variable duplicado: 'x'"),
    ("E-05", doc(variables=[V(target={})]), "InvalidModel: la variable 'x' debe tener exactamente un target: {material, param}, {water} o {seismic}"),
    ("E-05b", doc(variables=[V(target={"material": "m"})]), "InvalidModel: la variable 'x' debe tener exactamente un target: {material, param}, {water} o {seismic}"),
    ("E-06", doc(variables=[V(target={"material": "zz", "param": "cohesion"})]), "InvalidModel: la variable 'x' usa el material 'zz', que no existe"),
    ("E-07", doc(variables=[V(target={"material": "m", "param": "phi_r"})]),
     "InvalidModel: el parámetro 'phi_r' de la variable 'x' no admite variables aleatorias en la versión 0.9 (admite: unit_weight, cohesion, friction_angle, ru, undrained_strength, strength_gradient, ucs, gsi, mi, disturbance)"),
    ("E-08", doc(variables=[V(target={"material": "u", "param": "cohesion"})]),
     "InvalidModel: la variable 'x': el material 'u' con model \"undrained\" no admite el parámetro 'cohesion'"),
    ("E-09", doc(variables=[V(target={"water": "level"})]), 'InvalidModel: la variable \'x\': el target water solo admite "piezometric_shift"'),
    ("E-09s", doc(variables=[V(target={"seismic": "kv"})]), 'InvalidModel: la variable \'x\': el target seismic solo admite "kh"'),
    ("E-09b", doc(variables=[V(target={"water": "piezometric_shift"})], mutate=nowater),
     "InvalidModel: la variable 'x': water.piezometric_shift requiere water.piezometric_line"),
    ("E-10", doc(variables=[V(id="a"), V(id="b")]), "InvalidModel: las variables 'a' y 'b' apuntan al mismo campo"),
    ("E-11", doc(variables=[V(sd=None)]), "InvalidModel: la variable 'x' con dist \"normal\" requiere el campo 'sd'"),
    ("E-11u", doc(variables=[V(dist="uniform", sd=None, min=10.0)]), "InvalidModel: la variable 'x' con dist \"uniform\" requiere el campo 'max'"),
    ("E-11s", doc(variables=[V(dist="triangular", min=10.0, max=30.0)]), "InvalidModel: la variable 'x' con dist \"triangular\" no admite el campo 'sd'"),
    ("E-11b", doc(variables=[V(sd=0.0)]), "InvalidModel: la variable 'x': sd debe ser finita y > 0, no 0"),
    ("E-11c", doc(variables=[V(min=30.0, max=10.0)]), "InvalidModel: la variable 'x': min debe ser menor que max (30 y 10)"),
    ("E-12", doc(variables=[V(dist="lognormal", target={"material": "m", "param": "ru"})], mutate=lambda m: m["materials"][0].update(ru=0.0)),
     "InvalidModel: la variable 'x' es lognormal: el valor del modelo (0) debe ser > 0"),
    ("E-12b", doc(variables=[V(dist="lognormal", target={"material": "m", "param": "ru"}, sd=1e300)], mutate=lambda m: m["materials"][0].update(ru=1e-10)),
     "InvalidModel: la variable 'x' es lognormal: la desviación (1" + "0" * 300 + ") es demasiado grande para la media (0.0000000001)"),
    ("E-13", doc(variables=[V(target={"material": "m", "param": "friction_angle"}, dist="normal", sd=1.0)],
                 mutate=lambda m: m["materials"][0].update(friction_angle=89.5)),
     "InvalidModel: la variable 'x': el valor del modelo (89.5) está fuera del dominio de friction_angle: [0, 89]"),
    ("E-13b", doc(variables=[V(min=25.0, max=40.0)]), "InvalidModel: la variable 'x': el valor del modelo (20) está fuera de [min, max] = [25, 40]"),
    ("E-13c", doc(variables=[V(target={"material": "r", "param": "gsi"}, sd=5.0)]),
     "OK (con el dominio [0, 100] propuesto; con [5, 100] del contrato daría E-13: GSI = 3 fuera del dominio)"),
    ("E-14", doc(variables=[V(min=20.0 - 1e-12, max=20.0 + 1e-12)]),
     "InvalidModel: la truncación de la variable 'x' deja una probabilidad nula (F(max) − F(min) < 1e-12)"),
    ("E-15", doc(variables=[V(id="a"), V(id="b", target={"material": "m", "param": "friction_angle"})], correlations=[{"a": "a", "b": "zz", "rho": 0.5}]),
     "InvalidModel: la correlación 0 nombra la variable 'zz', que no existe"),
    ("E-15b", doc(variables=[V(id="a"), V(id="b", target={"material": "m", "param": "friction_angle"})], correlations=[{"a": "a", "b": "a", "rho": 0.5}]),
     "InvalidModel: la correlación 0 une la variable 'a' consigo misma"),
    ("E-15c", doc(variables=[V(id="a"), V(id="b", target={"material": "m", "param": "friction_angle"})], correlations=[{"a": "a", "b": "b", "rho": 1.0}]),
     "InvalidModel: la correlación 0 debe tener rho finito en (-1, 1), no 1"),
    ("E-15d", doc(variables=[V(id="a"), V(id="b", target={"material": "m", "param": "friction_angle"})],
                  correlations=[{"a": "a", "b": "b", "rho": 0.5}, {"a": "b", "b": "a", "rho": 0.5}]),
     "InvalidModel: el par ('b', 'a') está repetido en analysis.probabilistic.correlations"),
    ("E-16", doc(variables=[V(id="a"), V(id="b", target={"material": "m", "param": "friction_angle"}), V(id="c", target={"material": "m", "param": "unit_weight"})],
                 correlations=[{"a": "a", "b": "b", "rho": 0.9}, {"a": "b", "b": "c", "rho": 0.9}, {"a": "a", "b": "c", "rho": -0.9}]),
     "InvalidModel: la matriz de correlación no es definida positiva (pares: a~b = 0.9, b~c = 0.9, a~c = -0.9)"),
    ("E-17", doc(reliability={"method": "monte_carlo", "mode": "search_per_sample"}, search=None),
     'InvalidModel: analysis.probabilistic.reliability.mode "search_per_sample" requiere analysis.search'),
    ("E-17b", doc(reliability={"method": "taylor", "mode": "search_per_sample"}),
     'InvalidModel: analysis.probabilistic.reliability.mode "search_per_sample" no se admite con method "taylor"'),
    ("E-18", doc(reliability={"method": "taylor", "samples": 1000}), 'InvalidModel: analysis.probabilistic.reliability.samples no se admite con method "taylor"'),
    ("E-18b", doc(reliability={"method": "monte_carlo", "samples": 5}), "InvalidModel: analysis.probabilistic.reliability.samples debe estar en [10, 100000], no 5"),
    ("E-19", doc(reliability={"method": "monte_carlo", "seed": 9007199254740992}),
     "InvalidModel: analysis.probabilistic.reliability.seed debe estar en [0, 9007199254740991], no 9007199254740992"),
    ("E-20", doc(sensitivity={"points": 10}), "InvalidModel: analysis.probabilistic.sensitivity.points debe ser impar y estar en [3, 101], no 10"),
    ("E-20b", doc(sensitivity={"span_sd": 6.0}), "InvalidModel: analysis.probabilistic.sensitivity.span_sd debe ser finito y estar en (0, 5], no 6"),
    ("E-22", doc(variables=[V(id="a"), V(id="b", target={"material": "m", "param": "friction_angle"})], correlations=[{"a": "a", "b": "b", "rho": 0.5}],
                 reliability={"method": "latin_hypercube", "samples": 10}),
     "OK en la validación (10 > 2 + 1); el motor falla en la muestra si C_S no es definida positiva (ver E-22 en PROPUESTA §6)"),
    ("R-1", doc(variables=[V(target={"material": "m", "param": "cohesion"}, min=1.0, max=30.0)], mutate=resid, ),
     "OK: bajo strength_state = residual, `cohesion` apunta a residual.cohesion (2): el valor del modelo es 2 y está en [1, 30]"),
]
fails = 0
for cid, m, expected in CASES:
    try:
        vs = rp.validate_probabilistic(m)
        got = "OK" if not expected.startswith("OK") else expected
        if cid == "R-1":
            got = f"OK: bajo strength_state = residual, `cohesion` apunta a residual.cohesion (2): el valor del modelo es {vs[0].value:g} y está en [1, 30]"
        if cid == "E-13c":
            got = f"OK (con el dominio [0, 100] propuesto; con [5, 100] del contrato daría E-13: GSI = {vs[0].value:g} fuera del dominio)"
    except rp.InvalidModel as e:
        got = str(e)
    ok = got == expected
    fails += not ok
    print(f"{'ok ' if ok else 'MAL'} {cid:<6} {got}")
    if not ok:
        print(f"       esperado: {expected}")
print()
print("casos:", len(CASES), "fallos:", fails)
