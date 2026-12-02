"""Casos de verificación v0.9 de confiabilidad: las 26 filas de `docs/m2/contrato/c2/filas/` con sus criterios de E19a.7.

Genera `verification/prob/cases/<id>.json` (uno por fila; la forma de `verification/cases/*.json`: `id`, `title`, `model`, `checks`,
`source`) y `verification/prob/INDEX.md` (con los casos de minería de `mining/build_mining.py`, si existen). No ejecuta nada:
solo reordena lo que ya está medido (la fila, su criterio, la cifra del oráculo y la referencia de identidad de `docs/m2/contrato/ref/`).

    python3 build_cases.py            # filas + índice
    python3 build_cases.py --index    # solo el índice

Reglas (E19a.7; ninguna se ajusta por fila):
- `identity`: vinculante en las 26 (conteos idénticos; μ, σ, β y Φ(−β) a 1e-12 relativo contra `ref/<clave>.json`).
- Taylor: `oracle_taylor` a 0,5 % relativo; `programs` vinculante donde la fila trae el rango (V022a, V022b, V060b: lo exige
  `m2_rows.rs`); el valor publicado de V023 y V101 es informativo.
- Monte Carlo: `oracle_mc` contra la media de 20 semillas (informativo en V062, E19a.4, y ahí `ref_f92` es el que decide);
  `programs` vinculante solo en las 10 filas de `FILAS.md` (el oráculo lo cumple en ≥ 19 de 20 semillas).
"""
from __future__ import annotations

import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, "..", ".."))
FILAS = os.path.join(REPO, "docs", "m2", "contrato", "c2", "filas")
REF_DIR = "docs/m2/contrato/ref"
CASES = os.path.join(HERE, "cases")

METHOD_COLUMNS = ("bishop", "spencer", "morgenstern_price", "janbu_simplified", "janbu_corrected")
QUANTITY = {"pf-mc": "pof", "beta-mc": "beta_lognormal", "beta-taylor": "beta_lognormal", "pf-taylor": "pof_lognormal"}
CSLOPE_CREDIT = "cSlope (MIT License, Copyright (c) 2026 Zilan Ciftci), https://github.com/ZilanCiftci/cslope"


def stems() -> list[str]:
    with open(os.path.join(FILAS, "INDEX.json")) as f:
        return sorted(n.removesuffix(".json") for n in json.load(f))


def checks_of(row: dict, stem: str) -> list[dict]:
    clave = row["clave"]
    q = clave["cantidad"]
    quantity = QUANTITY[q]
    method = row["model"]["analysis"]["methods"][0]
    c = row["criterio"]
    tol_caso = row["tol_caso"]
    sampled = q.endswith("-mc")
    base = {"method": method, "kind": "fixed"}
    out: list[dict] = [{
        **base, "criterion": "identity", "binding": True, "reference": f"{REF_DIR}/{stem}.json",
        "published_by": "ref_prob.py (docs/m2/contrato/c1), F con el CLI v0.7.0", "tolerance": 1e-12,
        "rule": "mismos conteos (válidas, fallidas, F < 1), misma causa de las fallidas, mismas cotas de la PoF y failures_seen_by, y μ, σ, β, Φ(−β) a 1e-12 relativo (E19a.7, E19b.4)",
    }]
    if sampled:
        f92 = c.get("ref_principal") == "ref_F92"
        out.append({
            **base, "criterion": "oracle_mc", "quantity": quantity, "binding": not f92,
            "ref": c["ref"], "tol_caso": tol_caso, "se_ref": c["se_ref"], "seeds": 20,
            "published_by": "oráculo cSlope 0f07e7a, media de 20 semillas", "tolerance": tol_caso,
            "rule": "|ours − ref| ≤ max(tol_caso, 3·SE_dif), SE_dif = √(SE_ours² + SE_ref²/20)"
                    + (" (informativo en V062: E19a.4)" if f92 else ""),
        })
        if f92:
            out.append({
                **base, "criterion": "ref_f92", "quantity": quantity, "binding": True, "band": c["banda_ref_F92"],
                "ref": c["ref_F92"], "published_by": "esquema de F9.2 medido por C2 (N = 100 000)",
                "rule": "ours dentro de banda_ref_F92 (E19a.4)",
            })
    else:
        out.append({
            **base, "criterion": "oracle_taylor", "quantity": quantity, "binding": True, "ref": c["ref"],
            "tol_rel": c["tol_rel"], "published_by": "oráculo cSlope 0f07e7a (Taylor, search: false)",
            "tolerance": c["tol_rel"], "rule": "|ours − ref| ≤ tol_rel·|ref|",
        })
        beta_oracle = row["taylor_ogs"]["oraculo"]["beta_lognormal"]
        if quantity != "beta_lognormal" or beta_oracle != c["ref"]:
            out.append({
                **base, "criterion": "oracle_taylor", "quantity": "beta_lognormal", "binding": True, "ref": beta_oracle,
                "tol_rel": c["tol_rel"], "published_by": "oráculo cSlope 0f07e7a (Taylor, search: false)",
                "tolerance": c["tol_rel"], "rule": "β_LN contra el del oráculo, |ours − ref| ≤ tol_rel·|ref|",
            })
    fuentes = "; ".join(f"{x['fuente']} {x['valor']}" for x in row.get("fuentes_cslope") or [])
    bp = c.get("banda_programs")
    if bp is not None:
        binding = True if not sampled else bool(bp.get("vinculante"))
        out.append({
            **base, "criterion": "programs", "quantity": quantity, "binding": binding, "min": bp["programs"]["min"],
            "max": bp["programs"]["max"], "tol_caso": tol_caso, "published": row["programs"]["max"],
            "published_by": fuentes, "tolerance": tol_caso,
            "oracle_seeds_passing": bp.get("oraculo_20_semillas_que_la_pasan"),
            "rule": "distancia al rango programs ≤ " + ("max(tol_caso, 3·SE_ours)" if sampled else "tol_caso")
                    + ("" if binding else " (informativo)"),
        })
    bpub = c.get("banda_publicado")
    if bpub is not None:
        out.append({
            **base, "criterion": "published", "quantity": quantity, "binding": False, "published": bpub["publicado"],
            "published_by": bpub["fuente"], "tolerance": bpub["tol_caso"],
            "rule": "|ours − publicado| ≤ tol_caso (informativo: sin programs)",
        })
    return out


def case_of(stem: str) -> dict:
    with open(os.path.join(FILAS, stem + ".json")) as f:
        row = json.load(f)
    clave = row["clave"]
    model = row["model"]
    title = (f"{model['meta'].get('title', clave['id'])} · {clave['metodo']}, superficie {clave['superficie']}, "
             f"fuente {clave['fuente']}")
    return {
        "id": row["id"],
        "title": title,
        "model": model,
        "checks": checks_of(row, stem),
        "source": {
            "reference": model.get("meta", {}).get("title"),
            "derived_from": f"fila docs/m2/contrato/c2/filas/{stem}.json; entrada de reliability de {CSLOPE_CREDIT}",
            "row": f"docs/m2/contrato/c2/filas/{stem}.json",
            "oracle": row["cifra_oraculo"],
            "programs": row["programs"],
            "notes": [
                "Oráculo: WASM de cSlope 0f07e7a (docs/m2/contrato/c2/oraculo/README.md).",
                "La referencia de identidad es la salida de ref_prob.probabilistic con la misma semilla y N (gen_refs.py).",
            ] + (["V023: la fila ya no está retenida: strength_gradient es variable desde E19a.2."] if clave["id"] == "V023" else [])
              + (["V101: círculo crítico de Bishop porque el motor no admite Bishop sobre polilíneas (E13f, E19a.8)."]
                 if clave["id"] == "V101" else []),
        },
    }


def dump(case: dict) -> str:
    return json.dumps(case, indent=1, ensure_ascii=False, allow_nan=False) + "\n"


def write_index() -> None:
    cases = []
    for p in sorted(glob.glob(os.path.join(CASES, "*.json"))):
        with open(p) as f:
            cases.append(json.load(f))
    total = {m: 0 for m in METHOD_COLUMNS}
    rows = []
    binding_n = info_n = 0
    for c in cases:
        per = {m: 0 for m in METHOD_COLUMNS}
        for k in c["checks"]:
            per[k["method"]] += 1
            total[k["method"]] += 1
            if k.get("binding", True):
                binding_n += 1
            else:
                info_n += 1
        rel = c["model"]["analysis"]["probabilistic"]["reliability"]
        kinds = ", ".join(sorted({k["criterion"] for k in c["checks"]}))
        rows.append(f"| {c['id']} | {c['title']} | {rel['method']} | " + " / ".join(str(per[m]) for m in METHOD_COLUMNS)
                    + f" | {kinds} | {c['model']['version']} |")
    n_rows = sum(1 for c in cases if "row" in c["source"])
    text = [
        "# Casos de verificación v0.9: confiabilidad (M2)",
        "",
        "Generado por `build_cases.py` y `mining/build_mining.py`. No editar a mano.",
        f"Fuente de las filas y del oráculo: {CSLOPE_CREDIT}, entradas de `reliability` en el commit `0f07e7a`.",
        "",
        f"Casos: **{len(cases)}** (filas de cSlope: **{n_rows}**; modelos de minería: **{len(cases) - n_rows}**), con **{sum(total.values())}** checks "
        f"(vinculantes: **{binding_n}**; informativos: **{info_n}**).",
        "",
        "Checks por método: Bishop / Spencer / Morgenstern-Price / Janbu simplificado / Janbu corregido.",
        "",
        "| id | título | confiabilidad | checks (B/S/MP/JS/JC) | criterios | versión |",
        "|---|---|---|---|---|---|",
        *rows,
        "",
        "Criterios (`criteria.py`, E19a.7): `identity` (contra `ref_prob.py`, vinculante), `oracle_taylor` (0,5 % relativo), `oracle_mc`",
        "(media de 20 semillas, `max(tol_caso, 3·SE_dif)`), `programs` (rango de los programas comerciales), `ref_f92` (V062) y `published`.",
        "",
    ]
    with open(os.path.join(HERE, "INDEX.md"), "w") as f:
        f.write("\n".join(text))


def main() -> int:
    if "--index" not in sys.argv:
        os.makedirs(CASES, exist_ok=True)
        for stem in stems():
            case = case_of(stem)
            with open(os.path.join(CASES, f"{case['id']}.json"), "w") as f:
                f.write(dump(case))
    write_index()
    print(f"{len(glob.glob(os.path.join(CASES, '*.json')))} casos")
    return 0


if __name__ == "__main__":
    sys.exit(main())
