#!/usr/bin/env python3
"""Generador del fixture de `wall` de MB3-C (contrato MB3 §C y MB3-E3): documentos `.ogw.json` 0.3 y el bloque `wall` que
calcula el prototipo `mb3_proto.py` (con `envelope = "fhwa_layered"`, sin `surcharge_default`).

Solo biblioteca estándar. Importa los documentos de `gen_mb3_fixture.py` (A) **sin modificarlo** y agrega documentos con
`structure` (pilote secante con catálogo propio o el de W, tablestaca, pantalla), con levantamiento de la viga y sin perfil
suficiente. Escribe `crates/ogs-wall/tests/data/mb3_proto_fixture_wall.json`, que la prueba de Rust `mb3c_proto_fixture.rs`
compara campo por campo con el motor (1e-9 de la escala del campo). `test_mb3_fixture_wall.py` lo regenera y lo compara
byte a byte.

Mapa de nombres (prototipo → motor):
- `loads.beam` → `wall.beam` (sin `m_max_profile`): `reactions`, `uplift`, `m_max`, `z_m_max`, `m_support`,
  `sum_reactions`, `shear_max`;
- `loads.moments` → `wall.moments`: `m1_cantilever`, `pl2_10_envelope`, `m_max_hinge`, `z_m_max_hinge`, `m_max_beam`;
- `loads.beam.m_max` → `wall.m_design` y `wall.shear_max`; `loads.beam.m_max_profile` → `wall.m_design_profile` (`null`
  salvo con `secant_pile`);
- `wall.section`: el prototipo no tiene sección. Aquí se calcula con una formulación independiente de `pile.rs` (la tabla
  de W de AISC v16.0 escrita de nuevo y `S = 1000·M·a/(r·f_y)`) a partir de los números del prototipo;
- `warnings`: los códigos de C (`continuous_beam_uplift` y los de la sección) que el motor debe dar, y el texto de
  `structural_checks_not_covered`, que (MB3-E5, H-B-03) sale siempre: `section` con sección (`structure` en `secant_pile` o
  `sheet_pile`) y `generic` sin ella o en una pantalla.

Uso:
    python3 verification/wall/prototypes/gen_mb3_fixture_wall.py --out crates/ogs-wall/tests/data/mb3_proto_fixture_wall.json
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
SEED = 20261208
SEED_WALL = SEED + 3  # la semilla de los documentos agregados: otra que la de A, para no repetir sus valores
N_EXTRA = 27


def _load(name: str, file: str):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


GEN_A = _load("gen_mb3_fixture", "gen_mb3_fixture.py")  # carga mb3_proto.py y no se modifica
PROTO = GEN_A.PROTO

CM3_PER_IN3 = 2.54 * 2.54 * 2.54
# AISC Shapes Database v16.0: (id, S_x in³, d in, b_f in), de nuevo aquí para no depender de `catalog.rs`.
W_SHAPES = (("W16x26", 38.4, 15.7, 5.50), ("W14x30", 42.0, 13.8, 6.73), ("W16x31", 47.2, 15.9, 5.53),
            ("W18x35", 57.6, 17.7, 6.00), ("W18x40", 68.4, 17.9, 6.02))
WALL_KEYS_BEAM = ("reactions", "uplift", "m_max", "z_m_max", "m_support", "sum_reactions", "shear_max")
WALL_KEYS_MOMENTS = ("m1_cantilever", "pl2_10_envelope", "m_max_hinge", "z_m_max_hinge", "m_max_beam")


def r3(x: float) -> float:
    return round(x, 3)


def builtin_profiles():
    return [{"id": i, "section_modulus": s * CM3_PER_IN3, "depth": d * 25.4, "flange_width": b * 25.4}
            for i, s, d, b in W_SHAPES]


def expected_section(doc, m_design, shear_max):
    """Sección esperada por una formulación independiente de `anchored/section.rs`, y sus códigos de aviso."""
    structure = doc.get("structure")
    if structure is None:
        return None, []
    fy, ratio = structure["steel_yield"], structure["allowable_ratio"]
    construction = doc["wall"]["construction"]
    if construction == "sheet_pile":
        return {"section_modulus_required": 1000.0 * m_design / (ratio * fy)}, []
    if construction == "diaphragm":
        return {"m_design": m_design, "shear_max": shear_max}, ["structural_design_not_covered"]
    m_profile = m_design * doc["wall"]["profile_spacing"]
    required = 1000.0 * m_profile / (ratio * fy)
    catalog = structure.get("catalog", "builtin_w_shapes")
    profiles = builtin_profiles() if catalog == "builtin_w_shapes" else [dict(p) for p in catalog]
    profiles.sort(key=lambda p: p["section_modulus"])
    chosen = next((p for p in profiles if p["section_modulus"] >= required), None)
    section = {"m_design_profile": m_profile, "section_modulus_required": required, "profile": chosen}
    return section, ["no_profile" if chosen is None else "profile_fit_not_checked"]


def wall_block(doc):
    """El bloque `wall` esperado del documento, con los nombres del motor, y los códigos de aviso de C."""
    report = PROTO.analyze(doc)
    beam, moments = report["loads"]["beam"], report["loads"]["moments"]
    construction = doc["wall"]["construction"]
    m_design, shear_max = beam["m_max"], beam["shear_max"]
    section, codes = expected_section(doc, m_design, shear_max)
    if beam["uplift"]:
        codes = ["continuous_beam_uplift"] + codes
    wall = {
        "beam": {k: beam[k] for k in WALL_KEYS_BEAM},
        "moments": {k: moments[k] for k in WALL_KEYS_MOMENTS},
        "m_design": m_design,
        "m_design_profile": beam["m_max_profile"] if construction == "secant_pile" else None,
        "shear_max": shear_max,
        "section": section,
    }
    has_section = doc.get("structure") is not None and construction != "diaphragm"
    return wall, {"c_codes": codes, "structural_checks_not_covered": True,
                  "structural_checks_text": "section" if has_section else "generic"}


def with_structure(doc, rng, kind):
    """Copia de `doc` con `structure` (y `profile_spacing` aleatorio con `secant_pile`); `kind`: catálogo de W o propio."""
    out = copy.deepcopy(doc)
    structure: dict = {"steel_yield": r3(rng.uniform(250.0, 420.0)), "allowable_ratio": r3(rng.uniform(0.5, 0.66))}
    if out["wall"]["construction"] == "secant_pile":
        out["wall"]["profile_spacing"] = r3(rng.uniform(0.4, 1.5))
        if kind == "custom":
            # desordenado a propósito: el motor busca por S creciente, no por el orden del documento
            structure["catalog"] = [
                {"id": "P-grande", "section_modulus": r3(rng.uniform(2500.0, 4000.0)), "depth": 420.0, "flange_width": 180.0},
                {"id": "P-chico", "section_modulus": r3(rng.uniform(150.0, 500.0)), "depth": 250.0, "flange_width": 120.0},
                {"id": "P-medio", "section_modulus": r3(rng.uniform(800.0, 1800.0)), "depth": 330.0, "flange_width": 150.0},
                {"id": "P-ancho", "section_modulus": r3(rng.uniform(600.0, 1200.0)), "depth": 900.0, "flange_width": 700.0},
            ]
        else:
            structure["catalog"] = "builtin_w_shapes"
    out["structure"] = structure
    return out


def extras(rng: random.Random):
    """Documentos agregados por C: `(documento, etiquetas)`. Cada uno parte de un documento de A (mismas entradas de suelo)."""
    base_rng = random.Random(GEN_A.SEED)
    base = [GEN_A.systematic(i, base_rng) for i in range(GEN_A.N_RANDOM)]
    out = []

    # 1. con structure: los tres tipos de muro, catálogo de W y propio con el pilote secante (15 documentos)
    for j in range(15):
        doc, tags = base[(j * 4 + 1) % len(base)]
        doc = copy.deepcopy(doc)
        doc["wall"]["construction"] = GEN_A.CONSTRUCTIONS[j % 3]
        if j % 3 == 0:
            doc["wall"]["profile_spacing"] = 1.2
        else:
            doc["wall"].pop("profile_spacing", None)
        doc = with_structure(doc, rng, "custom" if (j // 3) % 2 == 0 else "builtin")
        doc["meta"] = {"id": f"wall-structure-{j + 1:02d}", "title": f"MB3-C fixture con structure {j + 1} (sintético)"}
        out.append((doc, {"group": "structure", **tags}))

    # 2. levantamiento de la viga: filas cerca del sello, un voladizo largo sobre la primera (6 documentos)
    for j in range(6):
        h = r3(rng.uniform(5.0, 9.0))
        n_rows = 1 + j % 3
        rows = sorted(r3(h - rng.uniform(0.2, 0.9) * (k + 1) * 0.5) for k in range(n_rows))
        if any(b - a < 0.15 for a, b in zip(rows, rows[1:])) or rows[0] <= 0.3:
            rows = [r3(h - 0.4 * (n_rows - k)) for k in range(n_rows)]
        strata = [{"name": "e1", "top_depth": 0.0, "unit_weight": r3(rng.uniform(16.0, 20.0)),
                   "unit_weight_sat": 21.0, "friction_angle": r3(rng.uniform(25.0, 40.0)), "cohesion": 0.0}]
        water = "none" if j % 2 == 0 else {"table_depth": r3(rng.uniform(0.5, h / 2)), "excavation_depth": h}
        sur = {"pressure": r3(rng.uniform(10.0, 80.0)), "coefficient": "ka"}
        construction = GEN_A.CONSTRUCTIONS[j % 3]
        doc = GEN_A.document(f"wall-uplift-{j + 1:02d}", h, strata, water, sur, rows, construction)
        doc["meta"]["title"] = f"MB3-C fixture con levantamiento {j + 1} (sintético)"
        if j % 2 == 0:
            doc = with_structure(doc, rng, "builtin")
        out.append((doc, {"group": "uplift", "strata": 1, "water": "none" if water == "none" else "dewatered",
                          "coefficient": "ka", "rows": n_rows}))

    # 3. sin perfil suficiente: una sobrecarga fuerte y un pilote secante con el catálogo de W (3 documentos)
    for j in range(3):
        h = r3(rng.uniform(8.0, 12.0))
        strata = [{"name": "e1", "top_depth": 0.0, "unit_weight": 19.0, "unit_weight_sat": 21.0,
                   "friction_angle": r3(rng.uniform(26.0, 34.0)), "cohesion": 0.0}]
        rows = [r3(h * 0.25), r3(h * 0.5), r3(h * 0.75)][: 1 + j]
        doc = GEN_A.document(f"wall-noprofile-{j + 1:02d}", h, strata, "none",
                             {"pressure": r3(rng.uniform(250.0, 400.0)), "coefficient": "k0"}, rows, "secant_pile")
        doc["meta"]["title"] = f"MB3-C fixture sin perfil suficiente {j + 1} (sintético)"
        doc = with_structure(doc, rng, "builtin")
        doc["wall"]["profile_spacing"] = r3(rng.uniform(2.5, 3.5))
        out.append((doc, {"group": "noprofile", "strata": 1, "water": "none", "coefficient": "k0", "rows": len(rows)}))

    # 4. primera fila profunda (voladizo de 60 % de H), con y sin agua (3 documentos)
    for j in range(3):
        h = r3(rng.uniform(7.0, 11.0))
        strata = [{"name": "e1", "top_depth": 0.0, "unit_weight": 18.0, "unit_weight_sat": 20.0, "friction_angle": 33.0,
                   "cohesion": 0.0},
                  {"name": "e2", "top_depth": r3(h * 0.4), "unit_weight": 19.5, "unit_weight_sat": 21.0,
                   "friction_angle": r3(rng.uniform(28.0, 38.0)), "cohesion": 0.0}]
        water = {"table_depth": r3(h * 0.3), "excavation_depth": r3(h * 0.7)} if j == 2 else "none"
        rows = [r3(h * 0.6)] if j == 0 else [r3(h * 0.6), r3(h * 0.85)]
        doc = GEN_A.document(f"wall-deep-{j + 1:02d}", h, strata, water, {"pressure": 25.0, "coefficient": 0.4}, rows,
                             GEN_A.CONSTRUCTIONS[j])
        doc["meta"]["title"] = f"MB3-C fixture con voladizo largo {j + 1} (sintético)"
        doc = with_structure(doc, rng, "builtin")
        out.append((doc, {"group": "deep", "strata": 2, "water": "none" if water == "none" else "partial",
                          "coefficient": "number", "rows": len(rows)}))
    assert len(out) == N_EXTRA, len(out)
    return out


def build():
    rng_a = random.Random(GEN_A.SEED)
    docs = [(d, {"group": "a", **t}) for d, t in [GEN_A.systematic(i, rng_a) for i in range(GEN_A.N_RANDOM)] + GEN_A.edges()]
    docs += extras(random.Random(SEED_WALL))
    cases = []
    for doc, tags in docs:
        wall, expect = wall_block(doc)
        tags = {**tags, "construction": doc["wall"]["construction"], "structure": doc.get("structure") is not None,
                "uplift": wall["beam"]["uplift"]}
        cases.append({"id": doc["meta"]["id"], "tags": tags, "input": doc, "wall": wall, "expect": expect})
    return {"seed": SEED, "seed_extras": SEED_WALL,
            "source": "verification/wall/prototypes/mb3_proto.py (envelope fhwa_layered); section: formulación independiente",
            "cases": cases}


def main(argv=None):
    parser = argparse.ArgumentParser(description="Fixture de `wall` de MB3-C (documentos 0.3 y bloque del prototipo).")
    parser.add_argument("--out", required=True, metavar="RUTA", help="archivo JSON del fixture a escribir")
    args = parser.parse_args(argv)
    fixture = build()
    Path(args.out).write_text(json.dumps(fixture, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    cases = fixture["cases"]
    print(f"{len(cases)} documentos; semillas {SEED} y {SEED_WALL}")
    print(f"  con levantamiento: {sum(c['tags']['uplift'] for c in cases)}; con structure: {sum(c['tags']['structure'] for c in cases)}")
    print(f"  sin perfil: {sum('no_profile' in c['expect']['c_codes'] for c in cases)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
