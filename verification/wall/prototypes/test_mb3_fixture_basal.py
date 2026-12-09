"""Pruebas del fixture de `basal` de MB3-D1 (`gen_mb3_fixture_basal.py`, solo biblioteca estándar; se corren con pytest).

El fixture `crates/ogs-wall/tests/data/mb3_proto_fixture_basal.json` se regenera en un directorio temporal y se compara
byte a byte con el versionado, como `test_mb3_fixture_rows.py`. Además se comprueba la cobertura que pide MB3-D1 (al menos
60 documentos: los tres métodos, con y sin agua, el estrato firme gobernando y sin gobernar, una y varias arcillas, q nula
y alta, las dos condiciones), que las etiquetas dicen lo que el documento dice, que el bloque es el que entrega el
prototipo hoy, que los generadores de A no cambian, y los casos de error.
"""
import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
GENERADOR = HERE / "gen_mb3_fixture_basal.py"
GENERADOR_A = HERE / "gen_mb3_fixture.py"
PROTOTIPO = HERE / "mb3_basal_proto.py"
DATOS = REPO / "crates" / "ogs-wall" / "tests" / "data"
FIXTURE = DATOS / "mb3_proto_fixture_basal.json"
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
    sys.modules[nombre] = modulo
    spec.loader.exec_module(modulo)
    return modulo


def _generar(script, salida):
    r = subprocess.run([sys.executable, str(script), "--out", str(salida)], env=_entorno(), capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    return salida.read_bytes()


def _datos():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def test_fixture_reproducible_byte_a_byte(tmp_path):
    assert _generar(GENERADOR, tmp_path / "mb3_proto_fixture_basal.json") == FIXTURE.read_bytes()


def test_el_generador_no_cambia_el_fixture_de_a(tmp_path):
    # El generador de `basal` importa el de A y el prototipo: el de A sigue dando su fixture versionado, byte a byte.
    assert _generar(GENERADOR_A, tmp_path / "mb3_proto_fixture.json") == FIXTURE_A.read_bytes()


def test_hay_al_menos_60_documentos_con_ids_distintos_y_semilla_fija():
    datos = _datos()
    casos = datos["cases"]
    assert len(casos) >= 60
    assert len({c["id"] for c in casos}) == len(casos)
    assert datos["seed"] == 20261208 + 4
    assert len(datos["errors"]) >= 20


def test_cobertura_de_las_combinaciones_que_pide_el_contrato():
    casos = [c for c in _datos()["cases"] if c["tags"]["origin"] == "systematic"]
    for metodo in ("das_chang", "terzaghi", "bjerrum_eide"):
        for agua in ("none", "dewatered", "partial", "equal"):
            for firme in ("none", "far", "near"):
                n = [c for c in casos if (c["tags"]["method"], c["tags"]["water"], c["tags"]["firm"]) == (metodo, agua, firme)]
                assert len(n) >= 2, (metodo, agua, firme)
    assert {c["tags"]["strata"] for c in casos} == {"one_clay", "two_clays", "three_clays", "sand_over_clay"}
    assert {c["tags"]["surcharge"] for c in casos} == {"zero", "mid", "high"}
    assert {c["tags"]["condition"] for c in casos} == {"permanent", "temporary"}


def test_las_etiquetas_son_lo_que_el_documento_dice():
    for c in _datos()["cases"]:
        doc, t, basal = c["input"], c["tags"], c["input"]["basal"]
        assert basal["method"] == t["method"] and basal["condition"] == t["condition"]
        if t["origin"] != "systematic":
            continue
        agua, h = doc["ground"]["water"], doc["wall"]["height"]
        if t["water"] == "none":
            assert agua == "none"
        else:
            assert agua["table_depth"] < h
            ze = agua.get("excavation_depth", h)
            assert {"dewatered": ze == h, "equal": ze == agua["table_depth"], "partial": agua["table_depth"] < ze < h}[t["water"]]
        if t["firm"] == "none":
            assert "firm_depth" not in basal and not c["basal"]["firm"]["governs"]
        elif t["firm"] == "near":
            assert c["basal"]["firm"]["governs"] is True
        else:
            assert c["basal"]["firm"]["governs"] is False and c["basal"]["firm"]["t"] > basal["width"]
        arcillas = [s for s in doc["ground"]["strata"] if "undrained_strength" in s]
        assert {"one_clay": len(arcillas) == 1 and len(doc["ground"]["strata"]) == 1,
                "two_clays": len(arcillas) == 2, "three_clays": len(arcillas) == 3,
                "sand_over_clay": len(arcillas) == 1 and len(doc["ground"]["strata"]) == 2}[t["strata"]]
        q = doc["ground"]["surcharge"]["pressure"]
        assert {"zero": q == 0.0, "mid": 0.0 < q < 80.0, "high": q >= 80.0}[t["surcharge"]]


def test_el_bloque_es_el_del_prototipo_hoy():
    proto = _cargar("mb3_basal_proto", PROTOTIPO)
    for c in _datos()["cases"]:
        res = proto.basal(c["input"])
        assert json.loads(json.dumps(res["basal"])) == c["basal"], c["id"]
        assert res["warnings"] == c["warnings"], c["id"]
        assert res["assumptions"] == c["assumptions"], c["id"]
        # El informe completo del prototipo (A a C con `basal`) trae los avisos de fondo al final.
        informe = proto.analyze(c["input"])
        assert informe["warnings"][len(informe["warnings"]) - len(c["warnings"]):] == c["warnings"], c["id"]
        assert informe["assumptions"][-5:] == c["assumptions"], c["id"]


def test_los_cuatro_avisos_salen_y_no_salen():
    casos = _datos()["cases"]
    for codigo in ("basal_ns_above_4", "basal_fs_below_minimum", "basal_nc_outside_chart", "basal_no_uplift_load"):
        con = [c for c in casos if any(w["code"] == codigo for w in c["warnings"])]
        assert con and len(con) < len(casos), codigo
    assert all((c["basal"]["fs"] is None) == any(w["code"] == "basal_no_uplift_load" for w in c["warnings"]) for c in casos)
    assert all(c["basal"]["ok"] == (not any(w["code"] == "basal_fs_below_minimum" for w in c["warnings"])) for c in casos)


def test_los_oraculos_publicados_estan_en_el_fixture():
    casos = {c["id"]: c for c in _datos()["cases"]}
    publicados = {"basal-edge-01": 2.8607, "basal-edge-02": 1.5376, "basal-edge-03": 2.045, "basal-edge-04": 1.281}
    for id_, fs in publicados.items():
        assert abs(casos[id_]["basal"]["fs"] - fs) <= 1e-3, id_
    assert abs(casos["basal-edge-05"]["basal"]["ns"] - 5.88) <= 0.005


def test_los_errores_dan_la_ruta_del_prototipo_y_su_mensaje_o_el_del_motor():
    proto = _cargar("mb3_basal_proto", PROTOTIPO)
    distintos = []
    for e in _datos()["errors"]:
        try:
            proto.basal(e["input"])
        except proto.ModelError as exc:
            path, _, mensaje = str(exc).partition(": ")
        else:
            raise AssertionError(f"{e['id']}: el prototipo acepta el documento")
        assert path == e["path"] == e["proto_path"], e["id"]
        assert mensaje == e["proto_message"], e["id"]
        if mensaje != e["message"]:
            distintos.append(e["id"])
            # Solo las cotas numéricas: el prototipo escribe «debe ser > 0.0», el motor el texto de `positive()`.
            assert e["same_message"] is False and "debe ser" in mensaje, e["id"]
        else:
            assert e["same_message"] is True
    assert 0 < len(distintos) <= 10, distintos


def test_sin_rutas_del_equipo_en_el_fixture_ni_en_el_generador():
    ruta_home = "/ho" + "me/"
    assert ruta_home not in FIXTURE.read_text(encoding="utf-8")
    assert ruta_home not in GENERADOR.read_text(encoding="utf-8")
