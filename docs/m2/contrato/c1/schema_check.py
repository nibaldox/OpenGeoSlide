"""Aplica `schema_fragmento.json` a `schema/ogs-0.8.schema.json` (en memoria; no escribe en schema/), y valida con `jsonschema`:
los modelos del repo (≤ 0.8) siguen valiendo, el modelo v0.9 de la fila V101 vale, y los documentos inválidos se rechazan.
Marca además lo que JSON Schema **no** puede expresar (lo valida solo el motor)."""
import copy
import glob
import json
import os

import jsonschema

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))


def build():
    s = json.load(open(os.path.join(REPO, "schema", "ogs-0.8.schema.json")))
    f = json.load(open(os.path.join(HERE, "schema_fragmento.json")))
    s["$id"] = "ogs-0.9.schema.json"
    s["title"] = "OpenGeoSlide model (.ogs.json) v0.9"
    s["properties"]["version"]["enum"].append(f["version_enum_add"])
    s["$defs"]["analysis"]["properties"]["probabilistic"] = f["analysis_property"]
    s["$defs"].update(f["defs"])
    s["allOf"].append(f["root_allof_gate"])
    return s


def main():
    schema = build()
    jsonschema.Draft202012Validator.check_schema(schema)
    val = jsonschema.Draft202012Validator(schema)
    ok = bad = 0
    files = sorted(glob.glob(os.path.join(REPO, "verification", "cases", "*.json")))
    for p in files:
        d = json.load(open(p))
        m = d.get("model", d)
        if not isinstance(m, dict) or "materials" not in m:
            continue
        errs = list(val.iter_errors(m))
        ok += not errs
        bad += bool(errs)
    print(f"modelos de verification/cases validados con el esquema 0.9: {ok} válidos, {bad} inválidos (el 0.8 acepta los mismos: la identidad)")
    base = json.load(open(os.path.join(HERE, "sondas", "s07_v101.model.ogs.json")))
    print("modelo v0.9 de la fila V101 (sondas/s07_v101.model.ogs.json):", "válido" if not list(val.iter_errors(base)) else list(val.iter_errors(base))[0].message)
    for name in ("examples/acads1a.ogs.json", "examples/rajo_estratificado.ogs.json"):
        m = json.load(open(os.path.join(REPO, name)))
        print(f"{name}: {'válido' if not list(val.iter_errors(m)) else 'INVÁLIDO'}; con version 0.9 declarada: ", end="")
        m["version"] = "0.9"
        print("válido" if not list(val.iter_errors(m)) else "INVÁLIDO")

    def with_prob(mut, version="0.9"):
        m = copy.deepcopy(base)
        m["version"] = version
        mut(m["analysis"]["probabilistic"])
        return m

    var0 = lambda p: p["variables"][0]
    cases = [
        ("bloque con version 0.8 (compuerta)", lambda m: with_prob(lambda p: None, "0.8"), False),
        ("bloque null con version 0.8 (cuenta como ausente)", lambda m: dict(copy.deepcopy(base), version="0.8", analysis=dict(base["analysis"], probabilistic=None)), True),
        ("campo desconocido en una variable", lambda m: with_prob(lambda p: var0(p).update(mean=3.0)), False),
        ("dist beta", lambda m: with_prob(lambda p: var0(p).update(dist="beta")), False),
        ("normal sin sd", lambda m: with_prob(lambda p: var0(p).pop("sd")), False),
        ("sd <= 0", lambda m: with_prob(lambda p: var0(p).update(sd=0)), False),
        ("uniform con sd", lambda m: with_prob(lambda p: var0(p).update(dist="uniform", min=1, max=2)), False),
        ("uniform sin max", lambda m: with_prob(lambda p: (var0(p).pop("sd"), var0(p).update(dist="uniform", min=1))), False),
        ("target con dos formas", lambda m: with_prob(lambda p: var0(p).update(target={"material": "soil", "param": "cohesion", "water": "piezometric_shift"})), False),
        ("param fuera de alcance (phi_r)", lambda m: with_prob(lambda p: var0(p).update(target={"material": "soil", "param": "phi_r"})), False),
        ("id vacío", lambda m: with_prob(lambda p: var0(p).update(id="")), False),
        ("rho = 1", lambda m: with_prob(lambda p: p["correlations"][0].update(rho=1.0)), False),
        ("samples = 5", lambda m: with_prob(lambda p: p["reliability"].update(samples=5)), False),
        ("samples = 100001", lambda m: with_prob(lambda p: p["reliability"].update(samples=100001)), False),
        ("seed negativa", lambda m: with_prob(lambda p: p["reliability"].update(seed=-1)), False),
        ("seed 2^53", lambda m: with_prob(lambda p: p["reliability"].update(seed=9007199254740992)), False),
        ("method desconocido", lambda m: with_prob(lambda p: p["reliability"].update(method="sobol")), False),
        ("taylor con samples", lambda m: with_prob(lambda p: p["reliability"].update(method="taylor")), False),
        ("taylor sin samples ni seed", lambda m: with_prob(lambda p: p.update(reliability={"method": "taylor"})), True),
        ("taylor con search_per_sample", lambda m: with_prob(lambda p: p.update(reliability={"method": "taylor", "mode": "search_per_sample"})), False),
        ("sin reliability ni sensitivity", lambda m: with_prob(lambda p: (p.pop("reliability", None), p.pop("sensitivity", None))), False),
        ("solo sensitivity vacío", lambda m: with_prob(lambda p: (p.pop("reliability", None), p.update(sensitivity={}))), True),
        ("points = 2", lambda m: with_prob(lambda p: p.update(sensitivity={"points": 2})), False),
        ("points = 102", lambda m: with_prob(lambda p: p.update(sensitivity={"points": 102})), False),
        ("span_sd = 6", lambda m: with_prob(lambda p: p.update(sensitivity={"span_sd": 6})), False),
        ("variables vacío", lambda m: with_prob(lambda p: p.update(variables=[])), False),
        # lo que JSON Schema no expresa (el motor lo rechaza con E-xx): el esquema lo acepta
        ("[motor] points = 10 (par): E-20", lambda m: with_prob(lambda p: p.update(sensitivity={"points": 10})), True),
        ("[motor] id repetido: E-04b", lambda m: with_prob(lambda p: p["variables"].append(copy.deepcopy(p["variables"][0]))), True),
        ("[motor] material inexistente: E-06", lambda m: with_prob(lambda p: var0(p).update(target={"material": "zz", "param": "cohesion"})), True),
        ("[motor] min > max: E-11c", lambda m: with_prob(lambda p: var0(p).update(min=5, max=1)), True),
        ("[motor] correlación con id inexistente: E-15", lambda m: with_prob(lambda p: p["correlations"][0].update(b="zz")), True),
        ("[motor] search_per_sample sin analysis.search: E-17", lambda m: with_prob(lambda p: p["reliability"].update(mode="search_per_sample")), True),
    ]
    wrong = 0
    for name, make, expect_valid in cases:
        m = make(None)
        valid = not list(val.iter_errors(m))
        flag = "ok " if valid == expect_valid else "MAL"
        wrong += valid != expect_valid
        print(f"{flag} {'válido  ' if valid else 'inválido'} {name}")
    print("casos:", len(cases), "con resultado inesperado:", wrong)


if __name__ == "__main__":
    main()
