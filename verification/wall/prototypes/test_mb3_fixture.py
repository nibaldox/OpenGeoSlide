"""Pruebas del fixture O-A2 de MB3-A (`gen_mb3_fixture.py`, solo biblioteca estándar; se corren con pytest).

El fixture `crates/ogs-wall/tests/data/mb3_proto_fixture.json` se regenera en un directorio temporal y se compara byte a
byte con el versionado, como `test_oraculo_mb.py`. Además se comprueba la cobertura que pide el contrato MB3 §5 (al menos
40 documentos; 1 a 4 estratos; agua «none», agotada, parcial y con la napa en el sello o bajo él; 1 a 4 filas; q con
«ka», «k0» y un número) y que los bloques del fixture son los que entrega el prototipo hoy, sin pasar por el generador.
"""
import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
GENERADOR = HERE / "gen_mb3_fixture.py"
PROTOTIPO = HERE / "mb3_proto.py"
FIXTURE = REPO / "crates" / "ogs-wall" / "tests" / "data" / "mb3_proto_fixture.json"


def _entorno():
    env = dict(os.environ)
    env.pop("PYTHONPATH", None)
    env.pop("PYTHONHOME", None)
    return env


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    assert spec is not None and spec.loader is not None
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


def test_fixture_reproducible_byte_a_byte(tmp_path):
    salida = tmp_path / "mb3_proto_fixture.json"
    r = subprocess.run([sys.executable, str(GENERADOR), "--out", str(salida)],
                       env=_entorno(), capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    assert salida.read_bytes() == FIXTURE.read_bytes()


def test_fixture_tiene_la_semilla_y_la_cobertura_del_contrato():
    datos = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert datos["seed"] == 20261208
    casos = datos["cases"]
    assert len(casos) >= 40
    assert len({c["id"] for c in casos}) == len(casos)
    etiquetas = lambda clave: {c["tags"][clave] for c in casos}  # noqa: E731
    assert etiquetas("strata") >= {1, 2, 3, 4}
    assert etiquetas("rows") >= {1, 2, 3, 4}
    assert etiquetas("water") >= {"none", "dewatered", "partial", "below"}
    assert etiquetas("coefficient") >= {"ka", "k0", "number"}
    # La etiqueta es lo que el documento dice, no un rótulo suelto.
    for c in casos:
        doc = c["input"]
        assert len(doc["ground"]["strata"]) == c["tags"]["strata"]
        assert len(doc["anchors"]["rows"]) == c["tags"]["rows"]
        assert doc["version"] == "0.3" and doc["wall"]["type"] == "anchored_wall"
        agua = doc["ground"]["water"]
        h = doc["wall"]["height"]
        if c["tags"]["water"] == "none":
            assert agua == "none"
        elif c["tags"]["water"] == "below":
            assert agua["table_depth"] >= h
        elif c["tags"]["water"] == "dewatered":
            assert agua["table_depth"] < h and agua.get("excavation_depth", h) == h
        else:
            assert agua["table_depth"] <= agua["excavation_depth"] < h


def test_los_bloques_del_fixture_son_los_del_prototipo():
    prototipo = _cargar("mb3_proto", PROTOTIPO)
    datos = json.loads(FIXTURE.read_text(encoding="utf-8"))
    for c in datos["cases"]:
        informe = prototipo.analyze(c["input"])
        presion = {k: v for k, v in informe["pressure"].items() if k not in ("envelope", "apparent_to_rankine")}
        assert c["pressure"] == json.loads(json.dumps(presion)), c["id"]
        for clave in ("supports", "total_resultant", "tributary", "hinge"):
            assert c["loads"][clave] == json.loads(json.dumps(informe["loads"][clave])), (c["id"], clave)
        assert set(c["loads"]) == {"supports", "total_resultant", "tributary", "hinge"}
        assert "envelope" not in c["pressure"] and "apparent_to_rankine" not in c["pressure"]
