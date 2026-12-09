"""Pruebas de los seis documentos 0.3 publicados `mb3e_*.ogw.json` (MB3-E9 E-7; el mismo patrón de `test_gen_cases.py`).

- Los de fondo (Das 10.3, USS p. 116 y Caltrans 10-2) son los de `prototypes/test_mb3_basal_proto.py`, con los mismos datos
  (los mismos que los `json!` de `crates/ogs-wall/tests/mb3d_basal_published.rs`); los otros tres, los de `mb3a_*`.
  Solo cambia `meta`, que lleva la fuente con su página y ningún texto del libro.
- Cada documento es copia byte a byte en `apps/web/src/wall/examples/` y valida contra `schema/ogw-0.3.schema.json`.
- Con el CLI (`OGS_BIN` o `target/release/ogs`; sin él se omite) cada cifra de `oraculo_mb3.py` cumple su tolerancia.
"""
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

# Como el resto de verification/wall: sin jsonschema (corrida sin `--with jsonschema`) el módulo se omite, no rompe la colección.
Draft202012Validator = pytest.importorskip("jsonschema").Draft202012Validator

TOOLS_DIR = Path(__file__).resolve().parent
WALL_DIR = TOOLS_DIR.parent
REPO = WALL_DIR.parents[1]
DATA = REPO / "crates" / "ogs-wall" / "tests" / "data"
EJEMPLOS = REPO / "apps" / "web" / "src" / "wall" / "examples"
OGS_BIN = os.environ.get("OGS_BIN", str(REPO / "target" / "release" / "ogs"))

SEIS = ("mb3e_fhwa_ejemplo_1", "mb3e_das_ejemplo_9_5", "mb3e_nysdot_gdp11", "mb3e_das_ejemplo_10_3", "mb3e_uss_p116",
        "mb3e_caltrans_ejemplo_10_2")
DE_MB3A = {"mb3e_fhwa_ejemplo_1": "mb3a_fhwa_ejemplo_1", "mb3e_das_ejemplo_9_5": "mb3a_das_ejemplo_9_5",
           "mb3e_nysdot_gdp11": "mb3a_nysdot_gdp11"}
DEL_PROTOTIPO = {"mb3e_das_ejemplo_10_3": "das_103", "mb3e_uss_p116": "uss_p116", "mb3e_caltrans_ejemplo_10_2": "caltrans_102"}


def _cargar(ruta):
    return json.loads(Path(ruta).read_text(encoding="utf-8"))


def _modulo(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    assert spec is not None and spec.loader is not None
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


def _sin_meta(doc):
    return {k: v for k, v in doc.items() if k != "meta"}


def _ogs():
    exe = OGS_BIN if os.path.isfile(OGS_BIN) else shutil.which(OGS_BIN)
    if not exe:
        pytest.skip(f"binario ogs no encontrado: {OGS_BIN} (definir OGS_BIN)")
    return exe


def test_los_seis_documentos_existen_y_la_web_tiene_la_copia_byte_a_byte():
    for nombre in SEIS:
        original = DATA / f"{nombre}.ogw.json"
        assert original.is_file(), nombre
        assert (EJEMPLOS / original.name).read_bytes() == original.read_bytes(), nombre
        assert original.read_bytes().endswith(b"}\n"), nombre


def test_validan_contra_el_esquema_03_y_son_anchored_wall():
    esquema = Draft202012Validator(_cargar(REPO / "schema" / "ogw-0.3.schema.json"))
    for nombre in SEIS:
        doc = _cargar(DATA / f"{nombre}.ogw.json")
        assert list(esquema.iter_errors(doc)) == [], nombre
        assert doc["version"] == "0.3" and doc["wall"]["type"] == "anchored_wall", nombre


def test_los_tres_de_mb3a_son_los_mismos_datos():
    for nuevo, viejo in DE_MB3A.items():
        assert _sin_meta(_cargar(DATA / f"{nuevo}.ogw.json")) == _sin_meta(_cargar(DATA / f"{viejo}.ogw.json")), nuevo


def test_los_de_fondo_son_los_del_prototipo_con_los_mismos_datos():
    proto = _modulo("test_mb3_basal_proto", REPO / "verification" / "wall" / "prototypes" / "test_mb3_basal_proto.py")
    for nombre, funcion in DEL_PROTOTIPO.items():
        assert _sin_meta(_cargar(DATA / f"{nombre}.ogw.json")) == _sin_meta(getattr(proto, funcion)()), nombre
    # USS p. 116: el agua del lado excavado al nivel de la napa (excavation_depth = table_depth).
    uss = _cargar(DATA / "mb3e_uss_p116.ogw.json")["ground"]["water"]
    assert uss["excavation_depth"] == uss["table_depth"]


def test_meta_lleva_la_fuente_con_su_pagina_y_ningun_texto_del_libro():
    for nombre in SEIS:
        meta = _cargar(DATA / f"{nombre}.ogw.json")["meta"]
        assert list(meta) == ["id", "title", "notes"], nombre
        assert re.fullmatch(r"mb3e-[a-z0-9-]+", meta["id"]), nombre
        # Una página citada (pp. 463-464, p. F-3 o ap. A: el FHWA no la indica) y nada más largo que una nota.
        assert re.search(r"pp?\. [A-Z]?-?\d|página no indicada", meta["notes"]), nombre
        assert len(meta["notes"]) < 500, nombre
        assert "/ho" + "me/" not in json.dumps(meta), nombre


def test_con_el_cli_cada_cifra_del_oraculo_cumple_su_tolerancia(tmp_path):
    exe = _ogs()
    salida = tmp_path / "o.json"
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONHOME")}
    subprocess.run([sys.executable, str(WALL_DIR / "oraculo_mb3.py"), "--out", str(salida)], env=env, check=True, capture_output=True)
    bloques = json.loads(salida.read_text(encoding="utf-8"))
    for nombre in SEIS:
        r = subprocess.run([exe, "wall", str(DATA / f"{nombre}.ogw.json")], capture_output=True, text=True)
        assert r.returncode == 0, (nombre, r.stderr)
        informe = json.loads(r.stdout)
        for clave, fila in bloques[nombre]["comparacion"].items():
            valor = informe
            for paso in re.findall(r"[a-z_0-9]+|\[\d+\]", fila["ruta"]):
                valor = valor[int(paso[1:-1])] if paso.startswith("[") else valor[paso]
            error = abs(valor - fila["publicado"]) / fila["publicado"]
            assert error <= fila["tolerancia_relativa"], f"{nombre}.{clave}: {valor} contra {fila['publicado']} ({error:.3g} > {fila['tolerancia_relativa']:.3g})"
