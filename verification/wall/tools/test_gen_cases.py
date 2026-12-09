"""Pruebas de los casos de verificación de muros (MB-E28; solo biblioteca estándar, se corren con pytest).

La regeneración byte a byte es la prueba principal: los números de `verification/wall/cases/*.json` salen de los oráculos
(`oraculo.py` y `oraculo_t1.py`) y de ningún otro sitio. Las demás pruebas fijan la forma de los JSON y el reparto de checks.
"""
import importlib.util
import json
import re
import subprocess
import sys
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent
WALL_DIR = TOOLS_DIR.parent
REPO = WALL_DIR.parents[1]
GEN = TOOLS_DIR / "gen_cases.py"
CASES = WALL_DIR / "cases"
DATA = REPO / "crates" / "ogs-wall" / "tests" / "data"

# Reparto de MB-E28: A 13 checks, B 6, C 14 (17 menos C13 a C15) y D 7. MB3-E9 E-7 (0.3): E 12, F 2, G 2, H 1, I 1 y J 4.
ESPERADOS = {
    "muro-a-fhwa-ejemplo-1": (13, {"A12", "A15", "A16"}),
    "muro-b-kramer-11-1": (6, {"B1"}),
    "muro-c-das-tablestaca": (14, {"C13", "C14", "C15"}),
    "muro-d-craig-6-4": (7, {"D4"}),
    "muro-e-fhwa-ej1-03": (12, {"E13", "E14", "E15"}),
    "muro-f-das-9-5": (2, set()),
    "muro-g-nysdot": (2, {"G3"}),
    "muro-h-das-10-3": (1, set()),
    "muro-i-uss-p116": (1, set()),
    "muro-j-caltrans-10-2": (6, set()),
}
# Los seis 0.3 tienen un documento `mb3e_*` y sus cifras salen de `oraculo_mb3.py`.
CASOS_03 = {"muro-e-fhwa-ej1-03": "mb3e_fhwa_ejemplo_1", "muro-f-das-9-5": "mb3e_das_ejemplo_9_5", "muro-g-nysdot": "mb3e_nysdot_gdp11",
            "muro-h-das-10-3": "mb3e_das_ejemplo_10_3", "muro-i-uss-p116": "mb3e_uss_p116",
            "muro-j-caltrans-10-2": "mb3e_caltrans_ejemplo_10_2"}
# MB-E31.10: solo Das lleva una nota bajo «Magnitudes publicadas que no se comparan».
CON_NOTA = {"muro-c-das-tablestaca"}
CLAVES_CASO = ["id", "title", "document", "source", "source_note", "checks", "excluded"]
CLAVES_CHECK = {"id", "label", "unit", "path", "published", "tolerance", "published_by", "note"}
RUTA = re.compile(r"^[a-z_0-9]+(\[\d+\]|\[[a-z_]+=[^\]]+\])*(\.[a-z_0-9]+(\[\d+\]|\[[a-z_]+=[^\]]+\])*)*$")


def _cargar():
    return {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(CASES.glob("*.json"))}


def _modulo_gen():
    spec = importlib.util.spec_from_file_location("gen_cases", GEN)
    assert spec is not None and spec.loader is not None
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


def test_regeneracion_byte_a_byte(tmp_path):
    import os
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONHOME")}
    r = subprocess.run([sys.executable, str(GEN), "--out", str(tmp_path)], env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    regenerados = sorted(p.name for p in tmp_path.glob("*.json"))
    versionados = sorted(p.name for p in CASES.glob("*.json"))
    assert regenerados == versionados == sorted(f"{c}.json" for c in ESPERADOS)
    for nombre in versionados:
        assert (tmp_path / nombre).read_bytes() == (CASES / nombre).read_bytes(), nombre


def test_checks_y_excluidos_por_caso():
    casos = _cargar()
    assert set(casos) == set(ESPERADOS)
    for nombre, (n, excluidos) in ESPERADOS.items():
        assert len(casos[nombre]["checks"]) == n, nombre
        assert {e["id"] for e in casos[nombre]["excluded"]} == excluidos, nombre
    assert sum(len(c["checks"]) for c in casos.values()) == 64
    # Los seis casos 0.3 (E a J) suman las 24 comprobaciones que citan la documentación (12 + 2 + 2 + 1 + 1 + 6).
    assert [len(casos[i]["checks"]) for i in CASOS_03] == [12, 2, 2, 1, 1, 6]


def test_forma_de_cada_caso_y_de_cada_check():
    for nombre, caso in _cargar().items():
        assert list(caso) == CLAVES_CASO + (["excluded_note"] if nombre in CON_NOTA else []), nombre
        assert caso["id"] == nombre
        ids = [c["id"] for c in caso["checks"]]
        assert len(ids) == len(set(ids)), nombre
        for c in caso["checks"]:
            assert set(c) <= CLAVES_CHECK and set(c) >= CLAVES_CHECK - {"note"}, (nombre, c["id"])
            assert isinstance(c["published"], (int, float)) and c["published"] > 0, (nombre, c["id"])
            assert 0 < c["tolerance"] <= 0.03, (nombre, c["id"])
            assert RUTA.match(c["path"]), (nombre, c["path"])
            assert c["label"] and c["published_by"], (nombre, c["id"])
        for e in caso["excluded"]:
            assert e["id"] not in ids and e["reason"], (nombre, e["id"])


def test_documento_existe_y_es_el_de_los_ejemplos_de_la_web():
    for nombre, caso in _cargar().items():
        doc = REPO / caso["document"]
        assert doc.is_file(), (nombre, caso["document"])
        assert caso["document"].startswith("apps/web/src/wall/examples/")
        # El documento de la web es copia byte a byte del de las pruebas del motor (examples.test.ts).
        assert doc.read_bytes() == (DATA / doc.name).read_bytes(), doc.name


def test_los_numeros_son_los_del_oraculo():
    gen = _modulo_gen()
    bloques = gen.cargar_oraculos()
    casos = _cargar()
    for spec in gen.CASOS:
        comparacion = bloques[spec["bloque"]]["comparacion"]
        por_id = {c["id"]: c for c in casos[spec["id"]]["checks"]}
        for c in spec["checks"]:
            fila = comparacion[c["clave"]]
            esperado = fila["publicado"] * c["factor"] if c["factor"] else fila["publicado"]
            assert abs(por_id[c["codigo"]]["published"] - esperado) <= 1e-9 * abs(esperado), c["codigo"]
            assert por_id[c["codigo"]]["tolerance"] == fila["tolerancia_relativa"], c["codigo"]


def test_sin_rutas_locales_ni_nombres_del_curso():
    for p in CASES.glob("*.json"):
        texto = p.read_text(encoding="utf-8")
        # Las rutas locales no entran en lo versionado (el literal se arma por partes para no ser él mismo un hallazgo).
        assert "/ho" + "me/" not in texto and "/Us" + "ers/" not in texto, p.name
        assert texto.endswith("}\n"), p.name


def test_fuentes_con_pagina_o_sin_ella_dicho_y_das_no_confirmado():
    """MB-E31.10: cada caso da sus páginas (pp.) o dice «página no indicada en la fuente consultada»; Das, además, no confirmado."""
    for nombre, caso in _cargar().items():
        texto = caso["source"] + " " + caso["source_note"]
        assert re.search(r"pp?\. [A-Z]?-?\d|[Pp]ágina no indicada en la fuente consultada", texto), nombre
        assert "El oráculo no indica páginas" not in texto, nombre
    das = _cargar()["muro-c-das-tablestaca"]
    assert all("no confirmada en el libro" in c["published_by"] for c in das["checks"])
    assert "no valida el diseño de la ficha" in das["excluded_note"]


def test_los_casos_03_salen_de_oraculo_mb3():
    """Valor, tolerancia, ruta, unidad y fuente con su página son los de `oraculo_mb3.py`; ningún número vive en `gen_cases.py`."""
    import os
    import tempfile
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONHOME")}
    with tempfile.TemporaryDirectory() as tmp:
        salida = Path(tmp) / "o.json"
        r = subprocess.run([sys.executable, str(WALL_DIR / "oraculo_mb3.py"), "--out", str(salida)], env=env, capture_output=True, text=True)
        assert r.returncode == 0, r.stdout + r.stderr
        bloques = json.loads(salida.read_text(encoding="utf-8"))
    casos = _cargar()
    for caso_id, bloque in CASOS_03.items():
        caso = casos[caso_id]
        assert caso["document"] == f"apps/web/src/wall/examples/{bloque}.ogw.json", caso_id
        todas = bloques[bloque]["comparacion"]
        # Cada cifra del oráculo es un check del caso (MB3-E13 H-B2: Caltrans compara también q·b y S, las seis); se parean por la ruta del informe.
        por_ruta = {fila["ruta"]: fila for fila in todas.values()}
        assert len(por_ruta) == len(todas), caso_id
        assert sorted(c["path"] for c in caso["checks"]) == sorted(por_ruta), caso_id
        for check in caso["checks"]:
            fila = por_ruta[check["path"]]
            esperado = fila["publicado"]
            assert abs(check["published"] - esperado) <= 1e-6 * abs(esperado), (caso_id, check["id"])
            assert check["tolerance"] == fila["tolerancia_relativa"], (caso_id, check["id"])
            assert check["path"] == fila["ruta"] and check["unit"] == fila["unidad"], (caso_id, check["id"])
            assert check["published_by"].startswith(fila["fuente"]), (caso_id, check["id"])
            assert fila["pagina"] is None or check["published_by"].endswith(fila["pagina"]), (caso_id, check["id"])
        for e in caso["excluded"]:
            assert e["reason"], (caso_id, e["id"])


def test_caltrans_compara_q_con_0_06_kip_ft_y_sus_cifras_en_kn_m():
    """E8 D-4: Q = 26,0 kip/ft con ±0,06; el caso publica en kN/m (×14,5939029), la unidad del informe."""
    caso = _cargar()["muro-j-caltrans-10-2"]
    q = next(c for c in caso["checks"] if c["path"] == "basal.terms.driving")
    assert abs(q["published"] - 26.0 * 14.5939029) < 1e-3
    assert abs(q["tolerance"] * q["published"] - 0.06 * 14.5939029) < 1e-4
    assert {c["unit"] for c in caso["checks"] if c["path"].startswith("basal.terms")} == {"kN/m"}
