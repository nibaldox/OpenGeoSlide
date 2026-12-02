"""Batería probabilística de minería (F9.9, pata 3): arma los casos `verification/prob/cases/MIN-*.json` desde los modelos de `models.py`.

Etapas (por omisión, todas):

    ORACLE_SRC=$TMPDIR/cslope-src env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python build_mining.py [--stage surface|refs|oracle|cases] [--jobs N]

1. `surface`: la superficie fija de cada modelo = el círculo crítico de Bishop con el modelo en la media (CLI v0.7.0, búsqueda
   determinista). Se guarda en `mining/surfaces.json` (versionado) para que los casos no dependan de repetir la búsqueda.
2. `refs`: la referencia de identidad de cada caso, `ref_prob.probabilistic(model)` con el CLI v0.7.0 (misma semilla y N que el caso),
   en `verification/prob/refs/<id>.json`.
3. `oracle`: Taylor y Monte Carlo con 20 semillas (0-19) del oráculo cSlope (WASM 0f07e7a, `run_oracle_docs.mjs`) sobre el mismo
   modelo convertido con `verification/harness/to_cslope.py`; resumen en `mining/oracle_out.json` (versionado; las muestras no se guardan).
4. `cases`: los casos, con los criterios de E19a.7 y la cifra del oráculo, y el índice de `verification/prob/INDEX.md`.

Tolerancias de los checks Monte Carlo (fijadas antes de ver resultados): `tol_caso` de la PoF a 0,10 relativo a la referencia (E19b.5; con
PoF de 0,01-0,04 el 0,02 absoluto de cSlope no discriminaba) y 0,04 absoluto en β_LN (el de cSlope); Taylor a 0,5 % relativo en β_LN (y en
Φ(−β) si el valor del oráculo es ≥ 1e-3). Con `max(tol_caso, 3·SE_dif)` (E19a.7).
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import copy
import glob
import json
import math
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
PROB = os.path.dirname(HERE)
REPO = os.path.normpath(os.path.join(PROB, "..", ".."))
sys.path.insert(0, HERE)
sys.path.insert(0, PROB)
sys.path.insert(0, os.path.join(REPO, "docs", "m2", "contrato", "c1"))
sys.path.insert(0, os.path.join(REPO, "verification", "harness"))
import build_cases  # noqa: E402
import criteria  # noqa: E402
import models  # noqa: E402

CASES = os.path.join(PROB, "cases")
REFS = os.path.join(PROB, "refs")
SURFACES = os.path.join(HERE, "surfaces.json")
ORACLE_OUT = os.path.join(HERE, "oracle_out.json")
SEEDS = list(range(20))
N_MC = 10000
TOL_POF_REL, TOL_BETA, TOL_REL = 0.10, 0.04, 0.005  # E19b.5: la PoF a 0,10 relativo a la referencia
METHODS = ["bishop", "spencer"]
ORACLE_METHOD = {"bishop": "Bishop", "spencer": "Spencer"}

# (id del caso, modelo, confiabilidad, ¿contra el oráculo?)
CASE_LIST = [
    ("MIN-rajo-taylor", "rajo_hoek_brown", models.RELIABILITY_TAYLOR, True),
    ("MIN-rajo-mc", "rajo_hoek_brown", models.RELIABILITY_MC, True),
    ("MIN-botadero-taylor", "botadero_mohr_coulomb", models.RELIABILITY_TAYLOR, True),
    ("MIN-botadero-mc", "botadero_mohr_coulomb", models.RELIABILITY_MC, True),
    ("MIN-relave-taylor", "relave_su_gradiente", models.RELIABILITY_TAYLOR, True),
    ("MIN-relave-mc", "relave_su_gradiente", models.RELIABILITY_MC, True),
    # solo identidad: la napa (desplazamiento) y kh como variables, que el oráculo no varía
    ("MIN-rajo-napa-kh-lhs", "rajo_hoek_brown", {"method": "latin_hypercube", "samples": 2000, "seed": 0, "mode": "fixed_surface",
                                                 "store_samples": False}, False),
]


def tmp_dir() -> str:
    return os.environ.get("TMPDIR") or tempfile.gettempdir()


# ------------------------------------------------------------------------------------------------------ superficies
def stage_surface() -> dict:
    import ref_prob as rp
    ev = rp.CliEvaluator()
    out = {}
    try:
        for mid, make in models.MODELS.items():
            m = make()
            rep = ev.deterministic(m)
            by = {r["method"]: r for r in rep["results"]}
            for name, r in by.items():
                assert r["status"] == "converged", (mid, name, r["status"])
            s = by["bishop"]["surface"]
            out[mid] = {"surface": {"type": "circle", "xc": s["xc"], "yc": s["yc"], "r": s["r"]},
                        "fos_search": {k: v["fos"] for k, v in by.items()}}
            print(f"{mid}: círculo de Bishop {out[mid]['surface']}; FS de la búsqueda {out[mid]['fos_search']}")
    finally:
        ev.close()
    with open(SURFACES, "w") as f:
        json.dump(out, f, indent=1)
        f.write("\n")
    return out


def surfaces() -> dict:
    with open(SURFACES) as f:
        return json.load(f)


def model_of(mid: str, reliability: dict, case_id: str) -> dict:
    """El documento v0.9 del caso: el modelo con su superficie fija y el bloque probabilístico."""
    m = models.MODELS[mid]()
    m["version"] = "0.9"
    a = m["analysis"]
    a.pop("search")
    a["surface"] = copy.deepcopy(surfaces()[mid]["surface"])
    vs, corr = models.variables(mid)
    if case_id == "MIN-rajo-napa-kh-lhs":
        src = models.SRC
        vs = [v for v in vs if v["id"] in ("gsi", "mi")] + [
            {"id": "napa", "target": {"water": "piezometric_shift"}, "dist": "uniform", "min": -10.0, "max": 2.5, "source": src},
            {"id": "kh", "target": {"seismic": "kh"}, "dist": "triangular", "min": 0.0, "max": 0.12, "source": src},
        ]
        a["methods"] = ["bishop", "spencer"]  # Spencer falla en ~12 % de las muestras (no_lambda_root, X51): ejercita el conteo de fallidas por causa
        m["meta"]["id"] = "rajo_hoek_brown_napa_kh"
        m["meta"]["title"] = "Rajo con macizo Hoek-Brown: la napa y kh como variables (solo identidad con ref_prob.py)"
        m["meta"]["notes"] += " Variante: además de GSI y mi (ρ 0,4), el desplazamiento de la napa (uniforme −10 a +2,5 m) y kh (triangular 0 a 0,12, moda 0,05); LHS."
    a["probabilistic"] = {"variables": vs, "correlations": corr, "reliability": copy.deepcopy(reliability)}
    return m


# -------------------------------------------------------------------------------------------------------- referencias
def one_ref(item: tuple) -> tuple[str, str]:
    import ref_prob as rp
    case_id, mid, rel, _ = item
    m = model_of(mid, rel, case_id)
    ev = rp.CliEvaluator()
    try:
        rep = rp.probabilistic(m, ev)
        calls = ev.calls
    finally:
        ev.close()
    r = m["analysis"]["probabilistic"]["reliability"]
    meta = {"fila": case_id, "generador": "verification/prob/mining/build_mining.py",
            "motor_de_F": "ogs v0.7.0 (CLI, superficie fija; versión 0.8 del documento por muestra)",
            "ref_prob_sha256": sha256(rp.__file__), "metodo": r["method"], "samples": r.get("samples"),
            "seed": r.get("seed", 0) if r["method"] != "taylor" else None, "llamadas_al_cli": calls}
    return case_id, json.dumps({"_meta": meta, **rep}, indent=1, ensure_ascii=False, allow_nan=False) + "\n"


def sha256(path: str) -> str:
    import hashlib
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def stage_refs(jobs: int) -> None:
    os.makedirs(REFS, exist_ok=True)
    with cf.ProcessPoolExecutor(max_workers=jobs) as ex:
        for case_id, text in ex.map(one_ref, CASE_LIST):
            with open(os.path.join(REFS, case_id + ".json"), "w") as f:
                f.write(text)
            print(f"{case_id}: referencia escrita")


# ------------------------------------------------------------------------------------------------------------ oráculo
def oracle_request(mid: str, method: str, taylor: bool, mc: bool) -> dict:
    import ref_prob as rp
    import to_cslope as tc
    m = model_of(mid, models.RELIABILITY_TAYLOR, "")
    vars_ = rp.validate_probabilistic(m)
    det = copy.deepcopy(m)
    det["version"] = "0.8"
    det["analysis"].pop("probabilistic")
    conv = tc.ogs_to_cslope(det, {"method": method, "kind": "fixed", "options": {"slices": det["analysis"]["slices"]}})
    doc = conv.document
    corr = []
    ids = [v.id for v in vars_]
    for p in m["analysis"]["probabilistic"]["correlations"]:
        corr.append({"a": ids.index(p["a"]), "b": ids.index(p["b"]), "rho": p["rho"]})
    return {"id": f"{mid}|{method}", "definition": doc["definition"], "options": doc["options"],
            "variables": models.variables_oraculo(m, vars_), "correlations": corr, "taylor": taylor,
            "mc": {"samples": N_MC, "seeds": SEEDS} if mc else None, "dump": mc}


def stage_oracle() -> dict:
    src = os.environ.get("ORACLE_SRC")
    if not src:
        sys.exit("falta ORACLE_SRC (checkout de cSlope en 0f07e7a)")
    reqs = [oracle_request(mid, meth, True, True) for mid in models.MODELS for meth in METHODS]
    d = tempfile.mkdtemp(dir=tmp_dir())
    fin, fout = os.path.join(d, "in.json"), os.path.join(d, "out.json")
    with open(fin, "w") as f:
        json.dump(reqs, f)
    p = subprocess.run(["node", os.path.join(HERE, "run_oracle_docs.mjs"), fin, fout], capture_output=True, text=True, timeout=1500)
    if p.returncode != 0:
        sys.exit(f"el oráculo falló: {p.stderr[-1500:]}")
    raw = json.load(open(fout))
    out = {}
    for row in raw:
        mid, method = row["id"].split("|")
        if "taylor_error" in row:
            sys.exit(f"{row['id']}: Taylor del oráculo: {row['taylor_error']}")
        pofs = [r["pf"] for r in row["mc"]]
        betas = [r["betaLognormal"] for r in row["mc"]]
        se_b = [criteria.se_beta_lognormal(r["fos_samples"]) for r in row["mc"]]
        n_valid = [r["n_valid"] for r in row["mc"]]
        pof_mean = sum(pofs) / len(pofs)
        out[row["id"]] = {
            "taylor": {k: row["taylor"][k] for k in ("fos", "sdFOS", "betaNormal", "betaLognormal", "pfLognormal")},
            "mc": {"seeds": SEEDS, "samples": N_MC, "n_valid_min": min(n_valid), "pf_mean": pof_mean, "pf_by_seed": pofs,
                   "beta_lognormal_mean": sum(betas) / len(betas), "beta_lognormal_by_seed": betas,
                   "se_pof_ref": math.sqrt(pof_mean * (1 - pof_mean) / N_MC) if 0.0 < pof_mean < 1.0 else 0.0,
                   "se_beta_lognormal_ref": sum(se_b) / len(se_b)},
        }
    meta = {"oraculo": "cSlope 0f07e7a, WASM versionado (docs/m2/contrato/c2/oraculo/README.md)", "semillas": SEEDS, "muestras": N_MC,
            "taylor": "search: false, superficie fija", "resultados": out}
    with open(ORACLE_OUT, "w") as f:
        json.dump(meta, f, indent=1)
        f.write("\n")
    for k, v in out.items():
        print(k, "FS", round(v["taylor"]["fos"], 5), "β_LN Taylor", round(v["taylor"]["betaLognormal"], 4), "MC β_LN", round(v["mc"]["beta_lognormal_mean"], 4),
              "pof", round(v["mc"]["pf_mean"], 4))
    return out


# --------------------------------------------------------------------------------------------------------------- casos
def checks_for(case_id: str, mid: str, rel: dict, oracle: dict | None) -> list[dict]:
    out: list[dict] = []
    taylor = rel["method"] == "taylor"
    for method in model_of(mid, rel, case_id)["analysis"]["methods"]:
        base = {"method": method, "kind": "fixed"}
        out.append({**base, "criterion": "identity", "binding": True, "reference": f"verification/prob/refs/{case_id}.json",
                    "published_by": "ref_prob.py (docs/m2/contrato/c1), F con el CLI v0.7.0", "tolerance": 1e-12,
                    "rule": "mismos conteos (válidas, fallidas, F < 1), misma causa de las fallidas, mismas cotas de la PoF y failures_seen_by, y μ, σ, β, Φ(−β) a 1e-12 relativo (E19a.7, E19b.4)"})
        if oracle is None:
            continue
        o = oracle["resultados"][f"{mid}|{method}"]
        if taylor:
            t = o["taylor"]
            out.append({**base, "criterion": "oracle_taylor", "quantity": "beta_lognormal", "binding": True, "ref": t["betaLognormal"],
                        "tol_rel": TOL_REL, "published_by": "oráculo cSlope 0f07e7a (Taylor, search: false)", "tolerance": TOL_REL,
                        "rule": "|ours − ref| ≤ tol_rel·|ref|"})
            if t["pfLognormal"] >= 1e-3:
                out.append({**base, "criterion": "oracle_taylor", "quantity": "pof_lognormal", "binding": True, "ref": t["pfLognormal"],
                            "tol_rel": TOL_REL, "published_by": "oráculo cSlope 0f07e7a (Taylor, search: false)", "tolerance": TOL_REL,
                            "rule": "Φ(−β_LN) a 0,5 % relativo (la cifra del oráculo es ≥ 1e-3)"})
        else:
            m = o["mc"]
            out.append({**base, "criterion": "oracle_mc", "quantity": "beta_lognormal", "binding": True, "ref": m["beta_lognormal_mean"],
                        "tol_caso": TOL_BETA, "se_ref": m["se_beta_lognormal_ref"], "seeds": len(SEEDS), "tolerance": TOL_BETA,
                        "published_by": "oráculo cSlope 0f07e7a, media de 20 semillas",
                        "rule": "|ours − ref| ≤ max(tol_caso, 3·SE_dif), SE_dif = √(SE_ours² + SE_ref²/20)"})
            if m["pf_mean"] > 0.0:
                out.append({**base, "criterion": "oracle_mc", "quantity": "pof", "binding": True, "ref": m["pf_mean"],
                            "tol_caso": TOL_POF_REL * m["pf_mean"], "tol_caso_rel": TOL_POF_REL,
                            "se_ref": m["se_pof_ref"], "seeds": len(SEEDS), "tolerance": TOL_POF_REL * m["pf_mean"],
                            "published_by": "oráculo cSlope 0f07e7a, media de 20 semillas",
                            "rule": "|ours − ref| ≤ max(tol_caso, 3·SE_dif), SE_dif = √(SE_ours² + SE_ref²/20); tol_caso = 0,10·ref (E19b.5)"})
    return out


def case_for(item: tuple, oracle: dict) -> dict:
    case_id, mid, rel, vs_oracle = item
    m = model_of(mid, rel, case_id)
    notes = [
        "Modelo sintético de minería, sin valor publicado: la referencia es el oráculo cSlope 0f07e7a y ref_prob.py.",
        "Superficie fija: el círculo crítico de Bishop con el modelo en la media (mining/surfaces.json).",
        "Oráculo: Taylor con search: false y Monte Carlo con 20 semillas sobre el documento convertido con verification/harness/to_cslope.py "
        "(mining/oracle_out.json).",
    ]
    if not vs_oracle:
        notes.append("La napa y kh como variables no están en cSlope (reliability.rs solo varía campos del modelo del material): solo identidad con ref_prob.py.")
    return {
        "id": case_id,
        "title": m["meta"]["title"] + f" · {rel['method']}",
        "model": m,
        "checks": checks_for(case_id, mid, rel, oracle if vs_oracle else None),
        "source": {
            "reference": "Batería diferencial sintética de minería (F9.9, pata 3), sin valor publicado.",
            "derived_from": "modelos de verification/prob/mining/models.py; oráculo " + build_cases.CSLOPE_CREDIT,
            "mining": True,
            "notes": notes,
        },
    }


def stage_cases() -> None:
    with open(ORACLE_OUT) as f:
        oracle = json.load(f)
    os.makedirs(CASES, exist_ok=True)
    for item in CASE_LIST:
        case = case_for(item, oracle)
        with open(os.path.join(CASES, case["id"] + ".json"), "w") as f:
            f.write(build_cases.dump(case))
    build_cases.write_index()
    print(f"{len(CASE_LIST)} casos de minería escritos; {len(glob.glob(os.path.join(CASES, '*.json')))} casos en total")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--stage", choices=["surface", "refs", "oracle", "cases"], default=None)
    ap.add_argument("--jobs", type=int, default=os.cpu_count() or 4)
    a = ap.parse_args()
    stages = [a.stage] if a.stage else ["surface", "refs", "oracle", "cases"]
    if "surface" in stages:
        stage_surface()
    if "refs" in stages:
        stage_refs(a.jobs)
    if "oracle" in stages:
        stage_oracle()
    if "cases" in stages:
        stage_cases()
    return 0


if __name__ == "__main__":
    sys.exit(main())
