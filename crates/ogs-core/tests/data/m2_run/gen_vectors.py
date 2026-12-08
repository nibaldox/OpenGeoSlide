"""Genera `vectors.json`: las cifras de `docs/m2/contrato/c1/ref_prob.py` contra las que `tests/m2_run.rs` prueba los
estadísticos de `crates/ogs-core/src/prob/run.rs` (M2-E2): suma secuencial, μ y σ, percentil tipo 7, histograma de 30 clases,
Wilson, β normal y lognormal, Φ(−β), los errores estándar del método delta y `reliability_stats` con sus códigos.

Cada número de punto flotante se escribe como `"f64:<16 dígitos hexadecimales del patrón IEEE>"`: antes de E20s (H-04) el JSON de
decimales de `serde_json` (sin `float_roundtrip`) podía errar en el último bit y la prueba compara bit a bit lo que es
exacto; la codificación hexadecimal se mantiene: no depende del lector.

Uso (desde esta carpeta):
    env -u PYTHONPATH -u PYTHONHOME PYTHONDONTWRITEBYTECODE=1 <python con numpy> gen_vectors.py
"""
import json
import math
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, "..", "..", "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO, "docs", "m2", "contrato", "c1"))
import ref_prob as rp  # noqa: E402


def enc(o):
    """Los floats pasan a texto hexadecimal; los enteros, las cadenas y los nulos quedan como están."""
    if isinstance(o, (bool, str)) or o is None:
        return o
    if isinstance(o, (int, np.integer)):
        return int(o)
    if isinstance(o, (float, np.floating)):
        return "f64:" + struct.pack(">d", float(o)).hex()
    if isinstance(o, np.ndarray):
        return [enc(v) for v in o.tolist()]
    if isinstance(o, (list, tuple)):
        return [enc(v) for v in o]
    if isinstance(o, dict):
        return {k: enc(v) for k, v in o.items()}
    raise TypeError(type(o))


rng = np.random.default_rng(20260102)

# ---------------------------------------------------------------------------------------------------- estadísticos
arrays = {
    "a2": np.array([1.25, 0.8]),
    "a10": rng.normal(1.3, 0.15, 10),
    "a100": rng.normal(1.3, 0.15, 100),
    "a1000": rng.normal(1.3, 0.15, 1000),
    "a5000": rng.lognormal(0.3, 0.1, 5000),
    "ties": rng.integers(6, 14, 64) / 8.0,  # valores repetidos: el histograma y los percentiles con empates
    "const": np.full(7, 1.3),
}
stats = {}
for name, a in arrays.items():
    mu, sd = rp.mean_sd(a)
    s = np.sort(a)
    lo, hi, counts = rp.histogram30(a)
    item = {
        "values": a, "seq_sum": rp.seq_sum(a), "mean": mu, "sd": sd,
        "percentiles": [[p, rp.percentile7(s, p)] for p in (0.0, 0.05, 0.123456, 0.5, 0.95, 1.0)],
        "histogram": {"min": lo, "max": hi, "counts": counts},
    }
    if sd > 0.0:
        item["se_beta_normal"] = rp.se_beta_normal(a)
        item["se_beta_lognormal"] = rp.se_beta_lognormal(a)
    stats[name] = item

wilson = [[k, n, *rp.wilson(k, n)] for k, n in
          [(0, 10), (0, 1), (0, 1000), (1, 100), (5, 2000), (10, 50), (50, 50), (1, 1), (250, 1000), (999, 1000), (3, 20000)]]
betas = []
for mu, sd in [(1.333916, 0.128404), (0.9, 0.2), (1.0, 0.1), (2.0, 0.0), (-0.5, 0.3), (0.0, 0.1), (5.0, 1e-3), (1.2, 3.0),
               (1.5, 1e-12), (1.0 + 1e-13, 2e-13)]:
    bn, bl = rp.beta_normal(mu, sd), rp.beta_lognormal(mu, sd)
    betas.append({"mu": mu, "sd": sd, "normal": bn, "lognormal": bl, "pof_normal": rp.pof_from_beta(bn),
                  "pof_lognormal": rp.pof_from_beta(bl)})
pof_beta = [[b, rp.pof_from_beta(b)] for b in (-40.0, -8.2, -1.0, 0.0, 0.5, 1.0, 2.6005, 2.952, 8.2, 38.0)]
se_pof = [[p, n, rp.se_pof(p, n)] for p, n in [(0.0, 100), (0.0025, 2000), (0.5, 1000), (1.0, 50), (0.2, 7)]]

# ----------------------------------------------------------------------------------------------- reliability_stats
V = lambda i: rp.Variable(id=f"v{i}", index=i, target={}, param="cohesion", dist="normal", value=1.0, sd_in=0.1,
                          min_in=None, max_in=None, source=None)
CAUSES = {"nv": "invalid: no_valid_surface", "wa": "not_converged: no_lambda_root", "np": "converged: non_positive_fos",
          "bare": "not_converged", "adm": "not_converged: no_admissible_root"}


def case(name, F, why, store=False, nvars=3):
    F = np.array([np.nan if f is None else f for f in F], dtype=float)
    N = len(F)
    X = rng.normal(0.0, 1.0, (N, nvars))
    vars_ = [V(i) for i in range(nvars)]
    expected = rp.reliability_stats(F, list(why), X, vars_, store)

    def split(w):
        if w is None:
            return None
        st, _, reason = w.partition(": ")
        return [st, reason]

    return {"name": name, "store": store, "nvars": nvars,
            "f": [None if np.isnan(f) else float(f) for f in F], "causes": [split(w) for w in why],
            "x": X, "expected": expected}


def draw_with_failures(n, mean, sd, failures):
    """n valores normales; `failures` = [(índice, causa)] los reemplaza por muestras fallidas."""
    F = list(rng.normal(mean, sd, n))
    why = [None] * n
    for idx, key in failures:
        F[idx], why[idx] = None, CAUSES[key]
    return F, why


cases = []
F, w = draw_with_failures(400, 1.15, 0.12, [])
cases.append(case("normal", F, w))
F, w = draw_with_failures(500, 1.3, 0.12, [])
cases.append(case("few_failures", F, w))
F, w = draw_with_failures(300, 2.0, 0.1, [])
cases.append(case("zero_count", F, w))
F, w = draw_with_failures(1000, 1.1, 0.2, [])
cases.append(case("many_failures", F, w))
F, w = draw_with_failures(300, 1.3, 0.1, [(3, "nv"), (7, "wa"), (8, "wa"), (40, "np"), (41, "wa"), (200, "nv"), (299, "wa")])
cases.append(case("failed_over_1pct", F, w))
F, w = draw_with_failures(200, 1.3, 0.1, [(3, "nv"), (7, "wa")])
cases.append(case("failed_exactly_1pct_no_warning", F, w))
F, w = draw_with_failures(200, 1.3, 0.1, [(3, "nv"), (7, "wa"), (9, "wa")])
cases.append(case("failed_over_1pct_by_one", F, w))
cases.append(case("constant_fos", [1.3] * 50, [None] * 50))
cases.append(case("constant_fos_below_one", [0.8] * 20, [None] * 20))
F, w = draw_with_failures(30, 1.3, 0.1, [(i, "wa") for i in range(30) if i != 11])
cases.append(case("one_valid", F, w))
F, w = draw_with_failures(12, 1.3, 0.1, [(i, "nv") for i in range(12)])
cases.append(case("none_valid", F, w))
F, w = draw_with_failures(40, 1.2, 0.2, [(1, "bare"), (5, "nv"), (9, "np"), (20, "adm"), (21, "bare")])
cases.append(case("store_samples_and_sorted_causes", F, w, store=True))
# E19b.1 y E19b.3: las cotas de la PoF con fallidas, con y sin el aviso `pof_failed_sensitive` (conteos exactos).
cases.append(case("bounds_without_warning", [0.9] * 40 + [1.3] * 360 + [None] * 5, [None] * 400 + [CAUSES["wa"]] * 5))
cases.append(case("bounds_and_warning", [0.9] * 10 + [1.3] * 190 + [None] * 30, [None] * 200 + [CAUSES["wa"]] * 30))
cases.append(case("bounds_edge_exactly_double", [0.9] * 20 + [1.3] * 180 + [None] * 25, [None] * 200 + [CAUSES["nv"]] * 25))
cases.append(case("zero_count_with_failures", [1.3 + 1e-3 * i for i in range(290)] + [None] * 10, [None] * 290 + [CAUSES["wa"]] * 10))
cases.append(case("two_valid_one_below", [0.95, 1.05] + [None] * 98, [None] * 2 + [CAUSES["wa"]] * 98))

# E19b.2: lo que ven los otros métodos en las fallidas de cada uno (tres métodos, una columna de F por método).
def fsb_case(name, cols):
    Fs = [np.array([np.nan if f is None else f for f in c], dtype=float) for c in cols]
    names = ["bishop", "spencer", "janbu_simplified"][: len(cols)]
    return {"name": name, "methods": names, "columns": [[None if np.isnan(f) else float(f) for f in F] for F in Fs],
            "expected": [rp.failures_seen_by(i, names, Fs) for i in range(len(cols))]}


fsb = [
    fsb_case("three_methods", [[0.8, 1.1, None, 0.9, None, 1.5, None], [None, 1.2, None, 0.7, 1.4, None, None],
                               [0.95, None, 1.0, 0.99, None, 0.5, 2.0]]),
    fsb_case("one_method", [[0.8, None, 1.2]]),
    fsb_case("no_failures", [[0.8, 1.1], [0.7, 1.2]]),
    fsb_case("exactly_one_is_not_below_one", [[None, None, 1.2], [1.0, 1.0 - 1e-16, 0.5]]),
]

# E19b.4: la razón del estado dentro de `warnings` del CLI: el primer aviso que no es una nota anterior a ella.
reasons = [[w, rp.status_reason(w)] for w in [
    [], ["truncated_mass"], ["truncated_mass", "no_lambda_root", "hoek_brown_low_confinement"],
    ["no_lambda_root"], ["water_above_ground", "truncated_mass", "no_admissible_root"],
    ["water_unit_weight_default", "load_outside_mass", "reinforcement_outside_mass", "structural_checks_not_covered",
     "truncated_driving_mass", "effective_width_below_min", "effective_ends_outside_range", "max_iterations", "truncated_mass"],
    ["reinforcement_compression_ignored", "reinforcement_active_compression", "m_alpha_below_min"],
    ["hoek_brown_low_confinement"], ["non_positive_fos"],
]]
assert [r for _, r in reasons] == ["", "", "no_lambda_root", "no_lambda_root", "no_admissible_root", "max_iterations",
                                   "m_alpha_below_min", "hoek_brown_low_confinement", "non_positive_fos"], reasons

out = {"stats": stats, "wilson": wilson, "betas": betas, "pof_beta": pof_beta, "se_pof": se_pof, "reliability_stats": cases, "failures_seen_by": fsb, "status_reason": reasons}
# Los avisos que cada caso debe llevar (un control de la propia generación: si el RNG cambia, el generador se detiene).
want = {"normal": [], "few_failures": ["pof_few_failures"], "zero_count": ["pof_zero_count"], "many_failures": [],
        "failed_over_1pct": ["probabilistic_failed_samples"], "failed_exactly_1pct_no_warning": [],
        "failed_over_1pct_by_one": ["probabilistic_failed_samples"], "constant_fos": ["prob_constant_fos", "pof_zero_count"],
        "constant_fos_below_one": ["prob_constant_fos"], "one_valid": ["probabilistic_failed_samples"],
        "none_valid": ["probabilistic_failed_samples"]}
for c in cases:
    if c["name"] in want:
        got = c["expected"]["warnings"]
        # `failed_over_1pct*` además llevan la nota de la PoF que les toque: se comprueba la presencia del aviso pedido.
        assert all(x in got for x in want[c["name"]]), (c["name"], got, want[c["name"]])
        if c["name"] in ("normal", "many_failures"):
            assert got == [], (c["name"], got)
        if c["name"] == "failed_exactly_1pct_no_warning":
            assert "probabilistic_failed_samples" not in got and c["expected"]["n_failed"] == 2, (c["name"], got)

with open(os.path.join(HERE, "vectors.json"), "w") as fh:
    json.dump(enc(out), fh, separators=(",", ":"))
    fh.write("\n")
print("vectors.json:", {k: (len(v) if hasattr(v, "__len__") else v) for k, v in out.items()})
for c in cases:
    e = c["expected"]
    print(f"  {c['name']:<34} n_valid {e['n_valid']:>4} n_failed {e['n_failed']:>3} pof {e.get('pof', {}).get('count')} avisos {e['warnings']}")
