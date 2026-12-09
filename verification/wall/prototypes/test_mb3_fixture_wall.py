"""Pruebas del fixture de `wall` de MB3-C (`gen_mb3_fixture_wall.py`, solo biblioteca estándar; se corren con pytest).

El fixture `crates/ogs-wall/tests/data/mb3_proto_fixture_wall.json` se regenera en un directorio temporal y se compara byte
a byte con el versionado, como `test_mb3_fixture.py`. Además se comprueba la cobertura del contrato MB3 §C (los tres tipos de
muro con y sin `structure`, el levantamiento de la viga, el caso sin perfil suficiente, 1 a 4 filas), que los bloques del
fixture son los que entrega el prototipo hoy (sin pasar por el generador) y que el fixture de A no se modificó: los
documentos de A van primero y son los mismos.
"""
import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
GENERADOR = HERE / "gen_mb3_fixture_wall.py"
PROTOTIPO = HERE / "mb3_proto.py"
DATOS = REPO / "crates" / "ogs-wall" / "tests" / "data"
FIXTURE = DATOS / "mb3_proto_fixture_wall.json"
FIXTURE_A = DATOS / "mb3_proto_fixture.json"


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


def _casos():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


def test_fixture_reproducible_byte_a_byte(tmp_path):
    salida = tmp_path / "mb3_proto_fixture_wall.json"
    r = subprocess.run([sys.executable, str(GENERADOR), "--out", str(salida)],
                       env=_entorno(), capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    assert salida.read_bytes() == FIXTURE.read_bytes()


def test_fixture_tiene_la_semilla_y_la_cobertura_del_contrato():
    datos = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert datos["seed"] == 20261208
    casos = datos["cases"]
    assert len(casos) >= 70
    assert len({c["id"] for c in casos}) == len(casos)
    assert {c["tags"]["rows"] for c in casos} >= {1, 2, 3, 4}
    for tipo in ("secant_pile", "diaphragm", "sheet_pile"):
        con = [c for c in casos if c["tags"]["construction"] == tipo and c["tags"]["structure"]]
        sin = [c for c in casos if c["tags"]["construction"] == tipo and not c["tags"]["structure"]]
        assert len(con) >= 5 and len(sin) >= 5, tipo
    assert sum(c["tags"]["uplift"] for c in casos) >= 10
    assert sum(not c["tags"]["uplift"] for c in casos) >= 10
    codigos = [c["expect"]["c_codes"] for c in casos]
    for codigo in ("continuous_beam_uplift", "profile_fit_not_checked", "no_profile", "structural_design_not_covered"):
        assert sum(codigo in lista for lista in codigos) >= 2, codigo
    # Un catálogo propio y desordenado, para que el motor busque por S creciente y no por el orden del documento.
    propios = [c["input"]["structure"]["catalog"] for c in casos
               if isinstance(c["input"].get("structure", {}).get("catalog"), list)]
    assert len(propios) >= 3
    assert any([p["section_modulus"] for p in cat] != sorted(p["section_modulus"] for p in cat) for cat in propios)


def test_las_etiquetas_son_lo_que_el_documento_dice():
    for c in _casos():
        doc, etiquetas = c["input"], c["tags"]
        assert doc["version"] == "0.3" and doc["wall"]["type"] == "anchored_wall"
        assert doc["wall"]["construction"] == etiquetas["construction"]
        assert ("structure" in doc) == etiquetas["structure"]
        assert len(doc["anchors"]["rows"]) == etiquetas["rows"]
        assert c["wall"]["beam"]["uplift"] == etiquetas["uplift"]
        assert (c["wall"]["section"] is None) == (not etiquetas["structure"])
        assert (c["wall"]["m_design_profile"] is not None) == (etiquetas["construction"] == "secant_pile")


def test_los_documentos_de_a_van_primero_y_no_cambian():
    fixture_a = json.loads(FIXTURE_A.read_text(encoding="utf-8"))["cases"]
    mios = _casos()
    assert len(mios) > len(fixture_a)
    for a, m in zip(fixture_a, mios):
        assert m["input"] == a["input"], a["id"]


def test_los_bloques_del_fixture_son_los_del_prototipo():
    prototipo = _cargar("mb3_proto", PROTOTIPO)
    for c in _casos():
        informe = prototipo.analyze(c["input"])
        beam, momentos = informe["loads"]["beam"], informe["loads"]["moments"]
        w = c["wall"]
        for clave in ("reactions", "uplift", "m_max", "z_m_max", "m_support", "sum_reactions", "shear_max"):
            assert w["beam"][clave] == json.loads(json.dumps(beam[clave])), (c["id"], clave)
        assert set(w["beam"]) == {"reactions", "uplift", "m_max", "z_m_max", "m_support", "sum_reactions", "shear_max"}
        for clave in ("m1_cantilever", "pl2_10_envelope", "m_max_hinge", "z_m_max_hinge", "m_max_beam"):
            assert w["moments"][clave] == json.loads(json.dumps(momentos[clave])), (c["id"], clave)
        assert set(w["moments"]) == {"m1_cantilever", "pl2_10_envelope", "m_max_hinge", "z_m_max_hinge", "m_max_beam"}
        assert w["m_design"] == beam["m_max"] and w["shear_max"] == beam["shear_max"]
        if c["tags"]["construction"] == "secant_pile":
            assert w["m_design_profile"] == beam["m_max_profile"]
        else:
            assert w["m_design_profile"] is None
        assert set(w) == {"beam", "moments", "m_design", "m_design_profile", "shear_max", "section"}
        # La viga equilibra la carga (ΣR = ∫p) en cada documento del fixture.
        assert abs(w["beam"]["sum_reactions"] - informe["loads"]["total_resultant"]) <= 1e-9 * max(1.0, informe["loads"]["total_resultant"])


def test_el_aviso_generico_sale_siempre_con_el_texto_de_e5():
    """MB3-E5 (H-B-03): `structural_checks_not_covered` sale siempre; con sección (`structure` en `secant_pile` o
    `sheet_pile`) tiene el texto de E5, y sin ella o en una pantalla, el genérico."""
    casos = _casos()
    assert all(c["expect"]["structural_checks_not_covered"] is True for c in casos)
    for c in casos:
        con_seccion = "structure" in c["input"] and c["input"]["wall"]["construction"] != "diaphragm"
        assert c["expect"]["structural_checks_text"] == ("section" if con_seccion else "generic"), c["id"]
    assert {c["expect"]["structural_checks_text"] for c in casos} == {"section", "generic"}
