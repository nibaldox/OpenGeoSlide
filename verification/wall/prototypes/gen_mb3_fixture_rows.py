#!/usr/bin/env python3
"""Generador del fixture de filas de anclajes de MB3-B (contrato MB3 §B y MB3-E3): el bloque `rows` que calcula
`design_rows()` del prototipo `mb3_proto.py` (con `envelope = "fhwa_layered"`, sin `surcharge_default`).

Solo biblioteca estándar. Escribe `crates/ogs-wall/tests/data/mb3_proto_fixture_rows.json`, que la prueba de Rust
`mb3b_proto_fixture_rows.rs` compara campo por campo con el motor (1e-9 de la escala del campo) y que
`test_mb3_fixture_rows.py` regenera byte a byte.

Uso:
    python3 verification/wall/prototypes/gen_mb3_fixture_rows.py --out crates/ogs-wall/tests/data/mb3_proto_fixture_rows.json

Documentos:
  - los 53 de `gen_mb3_fixture.py` (se importan sin modificarlo), con su bloque `rows`;
  - los de MB3-E5 (H-B-01), semilla 20261208 + 2, al final: `by_stratum` con el cover de la fila 1 gobernando (`cover_docs`);
  - los de MB3-E12-3 (`spt_docs`), al final y sin azar: tres documentos con la tabla 6 y `spt_n` (común y de la fila fuera del
    rango, solo de la fila, y en los extremos del rango, que está dentro);
  - los propios, semilla 20261208 + 1: `by_stratum`, `start: "auto"`, `bond_allowed: false`, θ = 0 y tabla 6, por ciclos
    sistemáticos, más casos de borde escritos a mano (ningún estrato que admita bulbo, recubrimiento inalcanzable con
    θ = 0, bulbo sobre tres estratos, barra, ...).

Lo que el prototipo no hace igual que el motor, y cómo lo traduce este generador:
  - el prototipo lee la tabla 6 (MB3-E12-3: resuelve el q_u y el rango del N del SPT con las cifras de `catalog.rs`);
    `TABLE6` de aquí solo sirve para elegir una combinación válida al azar;
  - el prototipo informa la inviabilidad del bulbo (`bulb_without_allowed_stratum`, `bond_start_no_allowed_stratum`)
    como `errors`; el motor la informa como `reasons` (MB3-E3). El orden de `reasons` es el del contrato:
    `bond_exceeds_max`, `cover_below_min`, `bulb_without_allowed_stratum`, `bond_start_no_allowed_stratum`;
  - `bond_capacity_insufficient` y el error de un estrato sin `bond_ultimate_transfer` no existen en el prototipo
    (levanta `ModelError`): esos casos van en las pruebas de Rust y aquí no hay documentos que los provoquen. El aviso
    `row_not_feasible` sí se deriva: uno por fila con `reasons` no vacío.
  - los avisos de las filas salen por fila en el orden del contrato (MB3-E9 E-8 y MB3-E12-3): antes que todas, una sola vez,
    `bond_density_mismatch` común (ruta `anchors.bond.ultimate_transfer.spt_n`, si alguna fila usa la tabla común y su N del
    SPT queda fuera del rango) y, por fila, `bond_density_mismatch` de la tabla propia de la fila (ruta
    `anchors.rows[i].bond.ultimate_transfer.spt_n`), `bond_in_weak_stratum`, `row_not_feasible`
    y `anchor_inclination_below_practice` (θ < 10°, con el texto y la ruta del prototipo: `anchors.rows[i].inclination` si la
    fila trae θ propio y `anchors.inclination` si no). El prototipo emite el primero y el último; el del medio se deriva.
"""
from __future__ import annotations

import argparse
import copy
import importlib.util
import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SEED = 20261208 + 1
SEED_COVER = 20261208 + 2  # MB3-E5: su propio generador, para no mover los números de los documentos anteriores
N_OWN = 36  # sistemáticos; los de borde se suman
N_COVER = 16  # MB3-E5 (H-B-01): `by_stratum` con el cover de la fila 1 gobernando

KINDS = ("by_stratum", "auto", "weak", "horizontal", "table6", "mixed")
REASON_ORDER = ("bond_exceeds_max", "cover_below_min", "bulb_without_allowed_stratum", "bond_start_no_allowed_stratum")
COMMON_SPT_PATH = "anchors.bond.ultimate_transfer.spt_n"
ROW_KEYS = ("depth", "inclination", "spacing", "design_load", "vertical_load", "design_load_hinge", "crossing_length",
            "unbonded_geometric", "unbonded_length", "unbonded_governs", "margin", "bond_required", "bond_length",
            "anchor_length", "cover", "bulb_center_depth", "x_tip", "strands", "bulb", "feasible", "reasons")

# Tabla 6 de GEC 4 (kN/m): transferencia última por suelo y densidad. Mismas cifras que `catalog::table6`.
TABLE6 = {
    ("sand_and_gravel", "loose"): 145.0, ("sand_and_gravel", "medium_dense"): 220.0, ("sand_and_gravel", "dense"): 290.0,
    ("sand", "loose"): 100.0, ("sand", "medium_dense"): 145.0, ("sand", "dense"): 190.0,
    ("sand_and_silt", "loose"): 70.0, ("sand_and_silt", "medium_dense"): 100.0, ("sand_and_silt", "dense"): 130.0,
    ("silt_clay_low_plasticity", "stiff"): 30.0, ("silt_clay_low_plasticity", "hard"): 60.0,
}


def _load(name: str, filename: str):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


PROTO = _load("mb3_proto", "mb3_proto.py")
GEN_A = _load("gen_mb3_fixture", "gen_mb3_fixture.py")


def r3(x: float) -> float:
    return round(x, 3)


def r1(x: float) -> float:
    return round(x, 1)


# ------------------------------------------------------------------------------------------------ documentos propios
def _bond_common(rng, by_stratum=False, transfer=None, start=None):
    bond = {"factor_of_safety": rng.choice((1.5, 2.0, 2.0, 2.5)), "min_length": rng.choice((3.0, 4.5, 4.5, 6.0)),
            "max_length": rng.choice((12.0, 20.0, 40.0)), "length_step": rng.choice((0.5, 0.5, 1.0))}
    if by_stratum:
        bond["by_stratum"] = True
    else:
        bond["ultimate_transfer"] = transfer if transfer is not None else r3(rng.uniform(40.0, 260.0))
    if start is not None:
        bond["start"] = start
    return bond


def _strata(rng, h, n, transfer=True, allowed=None):
    tops = [0.0]
    while len(tops) < n:
        t = r3(rng.uniform(1.0, h * 1.1))
        if all(abs(t - u) > 0.8 for u in tops):
            tops.append(t)
        tops.sort()
    strata = []
    for i, top in enumerate(tops):
        g = r3(rng.uniform(15.0, 20.0))
        s = {"name": f"e{i + 1}", "top_depth": top, "unit_weight": g, "unit_weight_sat": r3(g + rng.uniform(0.8, 3.0)),
             "friction_angle": r3(rng.uniform(26.0, 40.0)), "cohesion": 0.0}
        if transfer:
            s["bond_ultimate_transfer"] = r3(rng.uniform(25.0, 260.0))
        if allowed is not None:
            s["bond_allowed"] = allowed(i, n)
        strata.append(s)
    return strata


def _rows(rng, h, n):
    while True:
        rows = sorted(r3(rng.uniform(0.6, h - 0.8)) for _ in range(n))
        if all(b - a > 0.7 for a, b in zip(rows, rows[1:])):
            return rows


def own(index: int, rng: random.Random):
    """El `index`-ésimo documento propio: el tipo cicla; los valores, al azar."""
    kind = KINDS[index % len(KINDS)]
    variant = (index // len(KINDS)) % 2  # cada tipo en dos versiones
    h = r3(rng.uniform(7.0, 14.0))
    n_strata = 2 + (index // 2) % 3
    n_rows = 1 + index % 4
    water = "none" if index % 3 else {"table_depth": r3(rng.uniform(0.5, h * 0.6))}
    surcharge = {"pressure": r3(rng.uniform(0.0, 60.0)), "coefficient": rng.choice(("ka", "k0", 0.4))}
    rows = _rows(rng, h, n_rows)
    features = [kind]
    transfer, start = None, None
    by_stratum = False
    if kind == "by_stratum":
        strata = _strata(rng, h, n_strata)
        by_stratum = True
    elif kind == "auto":
        strata = _strata(rng, h, n_strata, allowed=lambda i, n: i != 0 and (i % 2 == 1 or i == n - 1))
        by_stratum = bool(variant)
        transfer = None if by_stratum else r3(rng.uniform(60.0, 200.0))
        start = "auto"
        if by_stratum:
            features.append("by_stratum")
    elif kind == "weak":
        strata = _strata(rng, h, n_strata, allowed=lambda i, n: (i + variant) % 2 == 0 or i == n - 1)
        transfer = r3(rng.uniform(60.0, 200.0))
    elif kind == "horizontal":
        strata = _strata(rng, h, n_strata, allowed=lambda i, n: (i + variant) % 3 != 1)
        by_stratum = bool(variant)
        transfer = None if by_stratum else r3(rng.uniform(60.0, 200.0))
        if by_stratum:
            features.append("by_stratum")
    elif kind == "table6":
        strata = _strata(rng, h, n_strata, transfer=False, allowed=lambda i, n: i != 1 or bool(variant))
        soil, density = rng.choice(sorted(TABLE6))
        transfer = {"table": "fhwa_table_6", "soil": soil, "density": density}
    else:  # mixed: filas con datos propios y estratos con adherencia
        strata = _strata(rng, h, n_strata, allowed=lambda i, n: i % 2 == 0 or i == n - 1)
        transfer = r3(rng.uniform(50.0, 180.0))
        start = "auto" if variant else "plane"
    bond = _bond_common(rng, by_stratum, transfer, start=start)
    doc = GEN_A.document(f"rows-{index + 1:02d}", h, strata, water, surcharge, rows, GEN_A.CONSTRUCTIONS[index % 3])
    anchors = doc["anchors"]
    anchors["bond"] = bond
    anchors["inclination"] = 0.0 if kind == "horizontal" else r1(rng.uniform(5.0, 35.0))
    anchors["spacing"] = r1(rng.uniform(1.5, 3.5))
    anchors["min_cover"] = rng.choice((0.0, 3.0, 4.5, 6.0))
    plane_phi = rng.choice(("min", "toe", r1(rng.uniform(28.0, 42.0)), None))
    if plane_phi is None:  # sin plane_phi: el valor por omisión del contrato (D-MB3-7) es «min»
        anchors.pop("plane_phi", None)
        features.append("plane_phi_default")
    else:
        anchors["plane_phi"] = plane_phi
    anchors["unbonded"] = {"min_length": rng.choice((3.0, 4.5)), "margin": rng.choice(("auto", r1(rng.uniform(0.5, 3.0))))}
    if index % 5 == 4:
        anchors["tendon"] = {"type": "bar"}
        features.append("bar")
    if kind == "horizontal" and n_rows > 1 and variant:  # una fila inclinada entre las horizontales
        anchors["rows"][-1]["inclination"] = r1(rng.uniform(10.0, 30.0))
        features.append("mixed_inclination")
    if kind == "mixed":
        row = anchors["rows"][rng.randrange(n_rows)]
        row["bond"] = {"factor_of_safety": 1.5, "max_length": rng.choice((6.0, 40.0))}
        row["unbonded"] = {"min_length": 6.0}
        row["inclination"] = r1(rng.uniform(5.0, 40.0))
        row["spacing"] = r1(rng.uniform(1.5, 3.5))
        features.append("row_overrides")
    if isinstance(plane_phi, float):
        features.append("plane_phi_number")
    return doc, {"origin": "own", "features": features}


def edges():
    """Casos de borde con valores a mano."""
    def sand(name, top, q, allowed=True, phi=33.0):
        s = {"name": name, "top_depth": top, "unit_weight": 18.0, "friction_angle": phi, "cohesion": 0.0,
             "bond_allowed": allowed}
        if q is not None:
            s["bond_ultimate_transfer"] = q
        return s

    def doc(case_id, h, strata, rows, anchors_patch, water="none"):
        d = GEN_A.document(case_id, h, strata, water, {"pressure": 12.0, "coefficient": "ka"}, rows, "sheet_pile")
        d["anchors"].update(anchors_patch)
        return d

    uniform = {"ultimate_transfer": 100.0, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 12.0, "length_step": 0.5}
    strat = {"by_stratum": True, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 40.0, "length_step": 0.5}
    out = []
    # 1: ningún estrato admite el bulbo y start auto: las dos razones del bulbo.
    out.append((doc("rows-edge-01", 9.0, [sand("a", 0.0, 50.0, False), sand("b", 4.0, 80.0, False)], [1.5, 4.0],
                    {"bond": {**uniform, "start": "auto"}}),
                {"origin": "edge", "features": ["auto", "none_allowed"]}))
    # 2: bulbo horizontal en un estrato que no admite adherencia.
    out.append((doc("rows-edge-02", 8.0, [sand("a", 0.0, 50.0, False), sand("b", 3.0, 80.0, True)], [1.0, 5.0],
                    {"bond": uniform, "inclination": 0.0}),
                {"origin": "edge", "features": ["horizontal", "weak"]}))
    # 3: θ = 0 y recubrimiento inalcanzable en la fila 1.
    out.append((doc("rows-edge-03", 8.0, [sand("a", 0.0, 100.0)], [2.0, 5.0],
                    {"bond": uniform, "inclination": 0.0, "min_cover": 4.5}),
                {"origin": "edge", "features": ["horizontal", "cover_unreachable"]}))
    # 4: bulbo por estrato sobre tres estratos.
    out.append((doc("rows-edge-04", 12.0, [sand("a", 0.0, 20.0), sand("b", 5.0, 35.0), sand("c", 7.0, 150.0)], [2.0],
                    {"bond": strat, "inclination": 30.0}),
                {"origin": "edge", "features": ["by_stratum"]}))
    # 5: barra con adherencia por estrato.
    out.append((doc("rows-edge-05", 10.0, [sand("a", 0.0, 40.0), sand("b", 6.0, 220.0)], [2.5, 6.0],
                    {"bond": strat, "tendon": {"type": "bar"}}),
                {"origin": "edge", "features": ["by_stratum", "bar"]}))
    # 6: el máximo del bulbo no alcanza.
    out.append((doc("rows-edge-06", 10.0, [sand("a", 0.0, 100.0)], [2.0, 5.0, 8.0],
                    {"bond": {**uniform, "max_length": 5.0}}),
                {"origin": "edge", "features": ["bond_exceeds_max"]}))
    # 7: start auto con el primer estrato con adherencia a mayor profundidad que el plano.
    out.append((doc("rows-edge-07", 10.0, [sand("a", 0.0, 50.0, False), sand("b", 6.5, 120.0)], [1.0, 3.0, 5.0],
                    {"bond": {**uniform, "start": "auto"}, "inclination": 20.0}),
                {"origin": "edge", "features": ["auto"]}))
    # 8: un estrato que empieza bajo el sello no entra en «min» ni en «toe».
    out.append((doc("rows-edge-08", 8.0, [sand("a", 0.0, 100.0, True, 34.0), sand("bajo el sello", 8.0, 100.0, True, 20.0)],
                    [2.0, 5.0], {"bond": uniform, "plane_phi": "toe"}),
                {"origin": "edge", "features": ["plane_phi_toe"]}))
    # 9: tabla 6 con `spt_n` (se resuelve a número para el prototipo).
    table = {"table": "fhwa_table_6", "soil": "sand", "density": "dense", "spt_n": 40}
    out.append((doc("rows-edge-09", 10.0, [sand("a", 0.0, 100.0)], [2.0, 6.0],
                    {"bond": {**uniform, "ultimate_transfer": table}}),
                {"origin": "edge", "features": ["table6"]}))
    # 10: la cabeza horizontal justo sobre un contacto sigue en su estrato.
    out.append((doc("rows-edge-10", 9.0, [sand("a", 0.0, 60.0), sand("b", 2.5, 150.0)], [2.0, 6.0],
                    {"bond": uniform, "inclination": 0.0, "min_cover": 0.0}),
                {"origin": "edge", "features": ["horizontal", "contact_below_head"]}))
    return out


def cover_docs():
    """MB3-E5 (H-B-01): `N_COVER` documentos `by_stratum` en los que gobierna el cover de la fila 1 y el menor tramo libre
    cambia de Lb (un estrato más débil o más fuerte debajo, el bulbo baja con el cover). Alternan el estrato de abajo
    (más débil / más fuerte), `length_step` 0,5 y 1,0 y `start: "auto"` (la primera capa sin adherencia), con θ de 10° a 45°.
    Un documento se acepta si el prototipo da `unbonded_governs == "cover"` y, sin cover, otro Lb: así la bisección actúa."""
    rng = random.Random(SEED_COVER)
    thetas = (10.0, 15.0, 20.0, 25.0, 30.0, 35.0, 40.0, 45.0)
    docs = []
    for k in range(N_COVER):
        weaker = k % 2 == 0
        step = 0.5 if (k // 2) % 2 == 0 else 1.0
        auto = k % 4 == 3
        theta = thetas[(3 * k + k // 8) % len(thetas)]
        for _ in range(500):
            h = r3(rng.uniform(12.0, 16.0))  # con θ alto el cover solo gobierna en un muro alto
            z1 = r3(rng.uniform(1.5, 3.0))
            n = 3 if auto or k % 3 == 2 else 2  # con `auto` hacen falta un estrato sin adherencia y dos con ella
            tops = [0.0] + sorted(r3(rng.uniform(z1 + 0.5, 0.85 * h)) for _ in range(n - 1))
            if any(b - a < 1.0 for a, b in zip(tops, tops[1:])):
                continue
            strong = [r1(rng.uniform(180.0, 280.0)) for _ in range(n)]
            weak = [r1(rng.uniform(40.0, 95.0)) for _ in range(n)]
            q = strong[:-1] + weak[-1:] if weaker else weak[:-1] + strong[-1:]
            strata = []
            for i, (top, transfer) in enumerate(zip(tops, q)):
                g = r3(rng.uniform(16.0, 20.0))
                st = {"name": f"e{i + 1}", "top_depth": top, "unit_weight": g, "unit_weight_sat": r3(g + 2.0),
                      "friction_angle": r3(rng.uniform(28.0, 38.0)), "cohesion": 0.0, "bond_ultimate_transfer": transfer}
                if auto:
                    st["bond_allowed"] = i != 0
                strata.append(st)
            rows = [z1, r3(z1 + rng.uniform(2.0, 4.0)), r3(h * rng.uniform(0.7, 0.85))]  # solo se usan 2 o 3
            doc = GEN_A.document(f"rows-cover-{k + 1:02d}", h, strata, "none", {"pressure": r3(rng.uniform(0.0, 30.0)), "coefficient": "ka"}, rows[:2 + k % 2], GEN_A.CONSTRUCTIONS[k % 3])
            anchors = doc["anchors"]
            anchors["bond"] = {"by_stratum": True, "factor_of_safety": rng.choice((1.5, 2.0, 2.5)), "min_length": 4.5,
                               "max_length": 80.0, "length_step": step}
            if auto:
                anchors["bond"]["start"] = "auto"
            anchors["inclination"] = theta
            anchors["spacing"] = r1(rng.uniform(2.0, 3.5))
            anchors["min_cover"] = r1(rng.uniform(6.0, 0.95 * h))
            anchors["plane_phi"] = r1(rng.uniform(30.0, 42.0))
            anchors["unbonded"] = {"min_length": 3.0, "margin": "auto"}
            free = copy.deepcopy(doc)
            free["anchors"]["min_cover"] = 0.0
            row, row_free = (PROTO.analyze(d)["design"]["rows"][0] for d in (doc, free))
            report = PROTO.analyze(doc)
            if report["errors"] or row["unbonded_governs"] != "cover" or row["bond_length"] == row_free["bond_length"]:
                continue
            features = ["by_stratum", "cover_by_stratum", "below_weaker" if weaker else "below_stronger", f"lb_step_{step:.1f}",
                        f"theta_{theta:g}"] + (["auto"] if auto else [])
            docs.append((doc, {"origin": "cover", "features": features}))
            break
        else:
            raise RuntimeError(f"rows-cover-{k + 1:02d}: sin documento que cumpla")
    return docs


def spt_docs():
    """MB3-E12-3: tres documentos con la tabla 6 y `spt_n`, escritos a mano (sin azar; no mueven los demás):
      - `rows-spt-01`: la tabla común con N fuera del rango (arena suelta, N = 20) y la tabla propia de la fila 2 también
        fuera (arena y limo densos, N = 25), y el bulbo de la fila 1 pasa por el relleno: el orden común, fila 2 y estrato débil;
      - `rows-spt-02`: la tabla común sin N y dos tablas propias fuera del rango, por debajo (fila 1) y por encima (fila 3);
      - `rows-spt-03`: los extremos del rango (31 y 10 en arena densa y suelta), que están dentro: sin aviso.
    """
    def sand(name, top, allowed=True):
        return {"name": name, "top_depth": top, "unit_weight": 18.0, "unit_weight_sat": 20.0, "friction_angle": 33.0, "cohesion": 0.0,
                "bond_allowed": allowed}

    def table(soil, density, spt_n=None):
        t = {"table": "fhwa_table_6", "soil": soil, "density": density}
        if spt_n is not None:
            t["spt_n"] = spt_n
        return t

    bond = {"factor_of_safety": 2.0, "min_length": 4.5, "max_length": 40.0, "length_step": 0.5}
    out = []
    # 1: común y fila 2 fuera del rango; la fila 1 con θ = 10° pasa por el relleno.
    d = GEN_A.document("rows-spt-01", 10.0, [sand("relleno", 0.0, False), sand("arena", 3.0)], "none",
                       {"pressure": 10.0, "coefficient": "ka"}, [1.5, 4.0, 6.5], "sheet_pile")
    d["anchors"].update({"inclination": 10.0, "min_cover": 0.0, "bond": {**bond, "ultimate_transfer": table("sand", "loose", 20)}})
    d["anchors"]["rows"][1]["bond"] = {"ultimate_transfer": table("sand_and_silt", "dense", 25)}
    out.append((d, {"origin": "spt", "features": ["table6", "spt_common", "spt_row"]}))
    # 2: solo las tablas propias de las filas, una por debajo del rango y otra por encima; la común no trae N.
    d = GEN_A.document("rows-spt-02", 11.0, [sand("arena", 0.0), sand("grava", 6.0)], "none",
                       {"pressure": 0.0, "coefficient": "ka"}, [2.0, 5.0, 8.0], "diaphragm")
    d["anchors"].update({"inclination": 15.0, "min_cover": 3.0, "bond": {**bond, "ultimate_transfer": table("sand", "medium_dense")}})
    d["anchors"]["rows"][0]["bond"] = {"ultimate_transfer": table("sand_and_gravel", "dense", 30)}
    d["anchors"]["rows"][2]["bond"] = {"ultimate_transfer": table("silt_clay_low_plasticity", "stiff", 21)}
    out.append((d, {"origin": "spt", "features": ["table6", "spt_row"]}))
    # 3: N justo en los extremos: 31 (mínimo de la densa) en la común y 10 (máximo de la suelta) en la fila 2.
    d = GEN_A.document("rows-spt-03", 9.0, [sand("arena", 0.0)], "none", {"pressure": 5.0, "coefficient": "ka"}, [2.0, 5.5], "secant_pile")
    d["anchors"].update({"inclination": 20.0, "min_cover": 3.0, "bond": {**bond, "ultimate_transfer": table("sand", "dense", 31)}})
    d["anchors"]["rows"][1]["bond"] = {"ultimate_transfer": table("sand", "loose", 10)}
    out.append((d, {"origin": "spt", "features": ["table6", "spt_limit"]}))
    return out


# ------------------------------------------------------------------------------------------------ prototipo
def _row_index(path):
    return int(path.split("[")[1].split("]")[0])


def rows_block(doc):
    """`rows` y los avisos de las filas, como los entrega el prototipo, en los nombres del contrato (MB3-E3)."""
    report = PROTO.analyze(doc)
    from_errors = {}
    for err in report["errors"]:
        from_errors.setdefault(_row_index(err["path"]), set()).add(err["code"])
    weak = {_row_index(w["path"]): w for w in report["warnings"] if w["code"] == "bond_in_weak_stratum"}
    # MB3-E12-3: el común (sin índice en la ruta) va una vez, antes que todo; el de la tabla propia de la fila, primero en su grupo.
    common = [w for w in report["warnings"] if w["code"] == "bond_density_mismatch" and w["path"] == COMMON_SPT_PATH]
    density = {_row_index(w["path"]): w for w in report["warnings"]
               if w["code"] == "bond_density_mismatch" and w["path"] != COMMON_SPT_PATH}
    # El de la inclinación no trae el índice en la ruta (`anchors.inclination` es común a las filas): el texto empieza con
    # «fila N:» y a lo más sale uno por fila.
    low_theta = {int(w["message"].split(":")[0].split()[1]) - 1: w
                 for w in report["warnings"] if w["code"] == "anchor_inclination_below_practice"}
    rows, warnings = [], list(common)
    for i, row in enumerate(report["design"]["rows"]):
        reasons = set(row["reasons"]) | from_errors.get(i, set())
        row = {k: row[k] for k in ROW_KEYS}
        row["reasons"] = [r for r in REASON_ORDER if r in reasons]
        row["feasible"] = not row["reasons"]
        rows.append(row)
        if i in density:
            warnings.append(density[i])
        if i in weak:
            warnings.append({"code": "bond_in_weak_stratum", "path": weak[i]["path"], "message": weak[i]["message"]})
        if row["reasons"]:
            warnings.append({"code": "row_not_feasible", "path": f"anchors.rows[{i}]"})
        if i in low_theta:
            warnings.append({"code": "anchor_inclination_below_practice", "path": low_theta[i]["path"],
                             "message": low_theta[i]["message"]})
    return rows, warnings


def build():
    rng = random.Random(SEED)
    docs = [(c["input"], {"origin": "A", "features": []}) for c in GEN_A.build()["cases"]]
    docs += [own(i, rng) for i in range(N_OWN)] + edges() + cover_docs() + spt_docs()
    cases = []
    for doc, tags in docs:
        rows, warnings = rows_block(doc)
        cases.append({"id": doc["meta"]["id"], "tags": tags, "input": doc, "rows": rows, "warnings": warnings})
    return {"seed": SEED, "seed_cover": SEED_COVER, "source": "verification/wall/prototypes/mb3_proto.py (design_rows, envelope fhwa_layered)",
            "cases": cases}


def main(argv=None):
    parser = argparse.ArgumentParser(description="Fixture de filas de MB3-B (documentos 0.3 y el bloque rows del prototipo).")
    parser.add_argument("--out", required=True, metavar="RUTA", help="archivo JSON del fixture a escribir")
    args = parser.parse_args(argv)
    fixture = build()
    Path(args.out).write_text(json.dumps(fixture, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    cases = fixture["cases"]
    own_cases = [c for c in cases if c["tags"]["origin"] != "A"]
    reasons = sorted({r for c in cases for row in c["rows"] for r in row["reasons"]})
    print(f"{len(cases)} documentos ({len(cases) - len(own_cases)} de A, {len(own_cases)} propios); semilla {SEED}")
    print(f"  razones de inviabilidad: {reasons}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
