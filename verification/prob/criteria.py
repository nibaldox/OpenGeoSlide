"""Criterios de aceptación de las filas de confiabilidad de M2 (E19a.7), sobre el informe `probabilistic` del motor.

Un caso de `verification/prob/cases/*.json` trae una lista `checks`; cada check es un criterio con su `criterion`:

- `identity`: el motor reproduce `ref_prob.py` con la misma semilla y N (E19a.7, vinculante en toda fila): conteos idénticos
  (válidas, fallidas, F < 1) y μ, σ, β y Φ(−β) a 1e-12 relativo (1e-15 absoluto cerca de 0); también la causa de las fallidas
  (`failures`), las cotas de la PoF (`pof.bounds`), `failures_seen_by` y los avisos (E19b.4); el centro de Taylor
  (`fos.at_model_values`, E19c.2), las variables de `taylor_not_at_mean` con sus momentos efectivos y la `correlation_achieved`
  de Pearson y Spearman (E19c.4). Misma lógica que `check_identity` de `crates/ogs-core/tests/m2_rows.rs`.
- `oracle_taylor`: Taylor contra el oráculo cSlope, `|ours − ref| ≤ tol_rel·|ref|`.
- `oracle_mc`: Monte Carlo y LHS contra la media de 20 semillas del oráculo, `|ours − ref| ≤ max(tol_caso, 3·SE_dif)` con
  `SE_dif = √(SE_ours² + SE_ref²/20)`; `SE(pof)` binomial y `SE(β_LN)` por el método delta (`PROPUESTA.md` §4) sobre las
  muestras del motor (`store_samples`).
- `programs`: distancia al rango `programs` de cSlope: `≤ max(tol_caso, 3·SE_ours)` en MC y `≤ tol_caso` en Taylor.
- `ref_f92`: banda de la referencia del esquema F9.2 (V062, E19a.4: correlación y truncamiento a la vez).
- `published`: el valor publicado ± `tol_caso` (informativo).

`binding: false` marca los checks informativos: se calculan y se informan, pero no deciden. Ninguna tolerancia se ajusta por
fila (E19a.7): una fila que falla se retiene con su causa en `HOLD.json`, no se relaja.

Solo biblioteca estándar. `evaluate_case(case, report, refs)` devuelve una lista de resultados, uno por check.
"""
from __future__ import annotations

import math
from typing import Any

IDENTITY_FIELDS = (
    ("n_valid", True),
    ("n_failed", True),
    ("pof.count", True),
    ("pof.bounds.low", False),
    ("pof.bounds.high", False),
    ("fos.mean", False),
    ("fos.at_model_values", False),  # Taylor (E19c.2): no tiene `fos.mean`; MC y LHS, al revés
    ("fos.sd", False),
    ("beta.normal", False),
    ("beta.lognormal", False),
    ("beta.pof_normal", False),
    ("beta.pof_lognormal", False),
)


# E19b.4: las listas que se comparan exactas (una lista vacía y un campo ausente son lo mismo).
IDENTITY_LISTS = ("failures", "failures_seen_by", "warnings", "failed_evaluations")  # failed_evaluations: Taylor con fallas (E19c.5)


def _pick(obj: Any, path: str) -> Any:
    for key in path.split("."):
        obj = obj.get(key) if isinstance(obj, dict) else None
    return obj


def close(a: float, b: float) -> bool:
    """`|a − b| ≤ 1e-12·max(|a|, |b|)`, o `≤ 1e-15` cerca de cero (E19a.7)."""
    d = abs(a - b)
    return d <= 1e-12 * max(abs(a), abs(b)) or d <= 1e-15


def result_of(report: dict, method: str) -> dict | None:
    """`probabilistic.reliability.results[]` del método (el motor y la referencia traen un resultado por método)."""
    for r in ((report.get("reliability") or {}).get("results") or []):
        if r.get("method") == method:
            return r
    return None


# ------------------------------------------------------------------------------------------------ SE (PROPUESTA §4)
def moments(x: list[float]) -> tuple[float, float, float, float]:
    """(μ, σ con n − 1, asimetría, curtosis no exceso) como `ref_prob._moments` (media de dos pasadas, suma secuencial)."""
    n = len(x)
    mu = 0.0
    for v in x:
        mu += v
    mu /= n
    s2 = 0.0
    for v in x:
        s2 += (v - mu) * (v - mu)
    sd = math.sqrt(s2 / (n - 1))
    g = k = 0.0
    for v in x:
        d = (v - mu) / sd
        g += d**3
        k += d**4
    return mu, sd, g / n, k / n


def se_beta_lognormal(x: list[float]) -> float:
    """SE de β_LN por el método delta (`ref_prob.se_beta_lognormal`)."""
    mu, sd, g, k = moments(x)
    v = sd / mu
    s2 = math.log1p(v * v)
    dbs = -0.5 * math.log(mu) * s2**-1.5 - 0.25 * s2**-0.5
    ds_dmu = -2.0 * v * v / (mu * (1.0 + v * v))
    ds_dsd = 2.0 * v / (mu * (1.0 + v * v))
    gm = 1.0 / (mu * math.sqrt(s2)) + dbs * ds_dmu
    gs = dbs * ds_dsd
    var = gm * gm * sd * sd + gs * gs * sd * sd * (k - 1.0) / 4.0 + 2.0 * gm * gs * g * sd * sd / 2.0
    return math.sqrt(max(var, 0.0) / len(x))


def distance_to(x: float, lo: float, hi: float) -> float:
    return lo - x if x < lo else (x - hi if x > hi else 0.0)


# ------------------------------------------------------------------------------------------------------ cantidades
def quantity_value(result: dict, quantity: str, sampled: bool) -> float | None:
    """La cifra que compara el check: `pof` (conteo, MC y LHS), `beta_lognormal` o `pof_lognormal` (Φ(−β_LN), Taylor)."""
    if quantity == "pof":
        return _pick(result, "pof.value")
    if quantity == "beta_lognormal":
        return _pick(result, "beta.lognormal")
    if quantity == "pof_lognormal":
        return _pick(result, "beta.pof_lognormal")
    raise ValueError(f"cantidad desconocida: {quantity}")


def fos_samples(result: dict) -> list[float]:
    s = ((result.get("samples") or {}).get("fos")) or []
    return [v for v in s if isinstance(v, (int, float))]


def se_ours(result: dict, quantity: str) -> float | None:
    """SE de la cifra del motor desde sus muestras; `None` si el informe no trae `samples.fos`."""
    fos = fos_samples(result)
    if quantity == "pof":
        p = _pick(result, "pof.value")
        return None if p is None or not fos else math.sqrt(p * (1.0 - p) / len(fos))
    if not fos:
        return None
    return se_beta_lognormal(fos)


# -------------------------------------------------------------------------------------------------------- checks
def _res(check: dict, status: str, value=None, expected=None, detail: str = "") -> dict:
    return {
        "criterion": check["criterion"],
        "method": check["method"],
        "quantity": check.get("quantity"),
        "binding": bool(check.get("binding", True)),
        "status": status,  # pass | fail | skipped
        "value": value,
        "expected": expected,
        "detail": detail,
    }


def _matrix_bad(path: str, a: Any, b: Any) -> list[str]:
    """Las diferencias entre dos matrices (listas de listas) de la misma forma, a 1e-12 relativo."""
    if a is None and b is None:
        return []
    if a is None or b is None:
        return [f"{path}: {'ausente' if a is None else 'presente'} en el motor y {'ausente' if b is None else 'presente'} en la referencia"]
    if len(a) != len(b) or any(len(x) != len(y) for x, y in zip(a, b)):
        return [f"{path}: de otra forma"]
    return [f"{path}[{i}][{j}]: {x:.17g} contra {y:.17g}" for i, (ra, rb) in enumerate(zip(a, b))
            for j, (x, y) in enumerate(zip(ra, rb)) if not close(float(x), float(y))]


def check_identity(check: dict, result: dict, ref: dict | None, report: dict | None = None) -> dict:
    if ref is None:
        return _res(check, "fail", detail="falta la referencia de identidad")
    r = result_of(ref, check["method"])
    if r is None:
        return _res(check, "fail", detail=f"la referencia no trae el método {check['method']}")
    bad = []
    # E19c.4: la correlación lograda (Pearson y Spearman de las muestras físicas) está donde hay correlaciones declaradas, y es la misma
    achieved_ours = _pick(report or {}, "reliability.correlation_achieved")
    achieved_ref = _pick(ref, "reliability.correlation_achieved")
    for kind in ("pearson", "spearman"):
        bad += _matrix_bad(f"correlation_achieved.{kind}", (achieved_ours or {}).get(kind), (achieved_ref or {}).get(kind))
    # E19c.2: las variables de `taylor_not_at_mean`, con sus momentos efectivos
    ours_list, ref_list = _pick(result, "taylor.not_at_mean") or [], _pick(r, "taylor.not_at_mean") or []
    if [v["variable"] for v in ours_list] != [v["variable"] for v in ref_list]:
        bad.append(f"taylor.not_at_mean: {[v['variable'] for v in ours_list]} contra {[v['variable'] for v in ref_list]}")
    else:
        for a, b in zip(ours_list, ref_list):
            for key in ("value", "sd", "effective_mean", "effective_sd"):
                if not close(float(a[key]), float(b[key])):
                    bad.append(f"taylor.not_at_mean.{a['variable']}.{key}: {a[key]:.17g} contra {b[key]:.17g}")
    for path, exact in IDENTITY_FIELDS:
        a, b = _pick(result, path), _pick(r, path)
        if a is None and b is None:
            continue
        if a is None or b is None:
            bad.append(f"{path}: {a} contra {b}")
        elif exact:
            if a != b:
                bad.append(f"{path}: {a} contra {b}")
        elif not close(float(a), float(b)):
            bad.append(f"{path}: {a:.17g} contra {b:.17g}")
    for path in IDENTITY_LISTS:
        a, b = _pick(result, path) or [], _pick(r, path) or []
        if a != b:
            bad.append(f"{path}: {a} contra {b}")
    if bad:
        return _res(check, "fail", detail="; ".join(bad))
    center = "fos.mean" if _pick(result, "fos.mean") is not None else "fos.at_model_values"
    return _res(check, "pass", value=_pick(result, center), expected=_pick(r, center),
                detail=f"{len(IDENTITY_FIELDS)} cifras y {len(IDENTITY_LISTS)} listas idénticas a la referencia")


def check_oracle_taylor(check: dict, result: dict) -> dict:
    ours = quantity_value(result, check["quantity"], False)
    if ours is None:
        return _res(check, "fail", detail="el informe no trae la cantidad")
    ref, tol = check["ref"], check["tol_rel"]
    ok = abs(ours - ref) <= tol * abs(ref)
    return _res(check, "pass" if ok else "fail", ours, ref,
                f"|Δ| = {abs(ours - ref):.6g} frente a {tol * abs(ref):.6g} ({tol:.3%} de la referencia)")


def check_oracle_mc(check: dict, result: dict) -> dict:
    q = check["quantity"]
    ours = quantity_value(result, q, True)
    se = se_ours(result, q)
    if ours is None or se is None:
        return _res(check, "fail", detail="el informe no trae la cantidad o samples.fos (store_samples)")
    se_dif = math.sqrt(se * se + check["se_ref"] ** 2 / check["seeds"])
    tol = max(check["tol_caso"], 3.0 * se_dif)
    d = abs(ours - check["ref"])
    return _res(check, "pass" if d <= tol else "fail", ours, check["ref"],
                f"|Δ| = {d:.5g} frente a max(tol_caso {check['tol_caso']}, 3·SE_dif {3 * se_dif:.5g}) = {tol:.5g}")


def check_programs(check: dict, result: dict, sampled: bool) -> dict:
    q = check["quantity"]
    ours = quantity_value(result, q, sampled)
    if ours is None:
        return _res(check, "fail", detail="el informe no trae la cantidad")
    d = distance_to(ours, check["min"], check["max"])
    allowed = check["tol_caso"]
    if sampled:
        se = se_ours(result, q)
        if se is None:
            return _res(check, "fail", detail="falta samples.fos (store_samples)")
        allowed = max(allowed, 3.0 * se)
    return _res(check, "pass" if d <= allowed else "fail", ours, [check["min"], check["max"]],
                f"a {d:.5g} del rango programs (permitido {allowed:.5g})")


def check_band(check: dict, result: dict) -> dict:
    ours = quantity_value(result, check["quantity"], True)
    if ours is None:
        return _res(check, "fail", detail="el informe no trae la cantidad")
    lo, hi = check["band"]
    return _res(check, "pass" if lo <= ours <= hi else "fail", ours, [lo, hi], f"banda [{lo:.5g}, {hi:.5g}]")


def check_published(check: dict, result: dict) -> dict:
    ours = quantity_value(result, check["quantity"], False)
    if ours is None:
        return _res(check, "fail", detail="el informe no trae la cantidad")
    d = abs(ours - check["published"])
    return _res(check, "pass" if d <= check["tolerance"] else "fail", ours, check["published"],
                f"|Δ| = {d:.5g} frente a {check['tolerance']} ({check.get('published_by', '')})")


def evaluate_check(check: dict, report: dict, refs: dict[str, dict], sampled: bool) -> dict:
    """Aplica un check al informe `probabilistic` del motor. `refs` mapea la ruta de la referencia a su contenido."""
    result = result_of(report, check["method"])
    if result is None:
        return _res(check, "fail", detail=f"el informe no trae el método {check['method']}")
    if result.get("status") != "converged":
        return _res(check, "fail", detail=f"estado {result.get('status')}: {result.get('message')}")
    kind = check["criterion"]
    if kind == "identity":
        return check_identity(check, result, refs.get(check["reference"]), report)
    if kind == "oracle_taylor":
        return check_oracle_taylor(check, result)
    if kind == "oracle_mc":
        return check_oracle_mc(check, result)
    if kind == "programs":
        return check_programs(check, result, sampled)
    if kind == "ref_f92":
        return check_band(check, result)
    if kind == "published":
        return check_published(check, result)
    raise ValueError(f"criterio desconocido: {kind}")


def evaluate_case(case: dict, report: dict, refs: dict[str, dict]) -> list[dict]:
    method = case["model"]["analysis"]["probabilistic"]["reliability"]["method"]
    sampled = method != "taylor"
    return [evaluate_check(c, report, refs, sampled) for c in case["checks"]]
