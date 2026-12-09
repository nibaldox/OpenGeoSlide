"""Pruebas del fixture de paridad del puente MB3-D (`gen_mb3_bridge_fixture.py`, `data/mb3_bridge_fixture.json`).

El fixture es lo que el port a TypeScript compara contra `mb3_bridge_proto.py`. Aquí se comprueba que:
  - se regenera byte a byte **sin el motor** (E7): los taludes, los errores y los casos de `required_shear` salen del
    documento, los parámetros y el informe de `ogs wall` guardados, que son entradas del fixture. Así la prueba no depende
    de la versión del motor;
  - aparte, con el CLI (`OGS_BIN` o `target/release/ogs`; sin él se omite), las `rows` guardadas siguen iguales a las que da
    el motor actual a 1e-9: si no, el informe del motor cambió y hay que regenerar el fixture con `--ogs`;
  - el talud de cada caso es el que arma el prototipo hoy con el documento, el informe y los parámetros guardados;
  - tiene la cobertura que se pidió (≥ 30 documentos; con y sin agua; uno y varios estratos; con empotramiento; resistencia
    drenada y no drenada), la semilla fija, ningún FS y ninguna ruta absoluta;
  - los taludes validan con `schema/ogs-0.10.schema.json` (con `jsonschema`), los errores dan el texto guardado y
    `required_shear` da, con curvas sintéticas de FS, las llamadas y el resultado guardados.
"""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
GENERADOR = HERE / "gen_mb3_bridge_fixture.py"
FIXTURE = HERE / "data" / "mb3_bridge_fixture.json"
OGS_BIN = os.environ.get("OGS_BIN", str(REPO / "target" / "release" / "ogs"))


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


GEN = _cargar("gen_mb3_bridge_fixture", GENERADOR)
B = GEN.B


@pytest.fixture(scope="module")
def datos():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def ogs():
    exe = OGS_BIN if os.path.isfile(OGS_BIN) else shutil.which(OGS_BIN)
    if not exe:
        pytest.skip(f"binario ogs no encontrado: {OGS_BIN} (definir OGS_BIN)")
    return exe


def test_fixture_se_regenera_byte_a_byte_desde_sus_entradas_sin_el_motor(tmp_path, datos):
    assert GEN.render(GEN.derive(GEN.stored_inputs(datos))).encode("utf-8") == FIXTURE.read_bytes()
    # y por la línea de comandos, con `--from-fixture` y sin CLI (`OGS_BIN` fuera del entorno)
    salida = tmp_path / "mb3_bridge_fixture.json"
    salida.write_bytes(FIXTURE.read_bytes())
    entorno = {k: v for k, v in _entorno().items() if k != "OGS_BIN"}
    r = subprocess.run([sys.executable, str(GENERADOR), "--from-fixture", "--out", str(salida)], env=entorno, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    assert salida.read_bytes() == FIXTURE.read_bytes()


def _comparar(guardado, actual, ruta=""):
    """Los números a 1e-9 relativo (o absoluto, si el valor es 0) y todo lo demás exacto: la lista de diferencias."""
    if isinstance(guardado, bool) or isinstance(actual, bool) or not (isinstance(guardado, (int, float)) and isinstance(actual, (int, float))):
        if isinstance(guardado, dict) and isinstance(actual, dict):
            if list(guardado) != list(actual):
                return [f"{ruta}: claves {list(guardado)} != {list(actual)}"]
            return [d for k in guardado for d in _comparar(guardado[k], actual[k], f"{ruta}.{k}")]
        if isinstance(guardado, list) and isinstance(actual, list):
            if len(guardado) != len(actual):
                return [f"{ruta}: {len(guardado)} elementos != {len(actual)}"]
            return [d for i, (a, b) in enumerate(zip(guardado, actual)) for d in _comparar(a, b, f"{ruta}[{i}]")]
        return [] if guardado == actual and type(guardado) is type(actual) else [f"{ruta}: {guardado!r} != {actual!r}"]
    return [] if abs(guardado - actual) <= 1e-9 * max(1.0, abs(guardado)) else [f"{ruta}: {guardado!r} != {actual!r}"]


def test_las_rows_guardadas_siguen_siendo_las_del_motor_actual(datos, ogs):
    """Si falla, el informe del motor cambió: regenerar el fixture con el generador y `--ogs`."""
    # el informe de un error es el de su `report_doc` si el documento del error no lo admite el motor (p. ej. c′ ≠ 0, o un empotramiento negativo, una capacidad o un c_u inválidos, que el motor de D1 también valida)
    informe_de = {case_id: report_doc or doc for case_id, doc, _params, report_doc in GEN.error_cases()}
    diferencias = []
    for c in datos["cases"] + datos["errors"]:
        documento = informe_de.get(c["id"], c["input"])
        actual = B.run_ogs(ogs, "wall", B.wall_document(documento))
        diferencias += [f"{c['id']}{d}" for d in _comparar(c["report"]["rows"], actual["rows"], ".rows")]
    assert not diferencias, diferencias[:5]


def test_fixture_tiene_la_semilla_la_cobertura_pedida_y_ninguna_ruta_absoluta(datos):
    assert datos["seed"] == 20261208
    casos = datos["cases"]
    assert len(casos) >= 30 and len({c["id"] for c in casos}) == len(casos)
    etiquetas = lambda clave: {str(c["tags"][clave]) for c in casos}  # noqa: E731
    assert etiquetas("strata") >= {"1", "2", "3", "4"} and etiquetas("rows") >= {"1", "2", "3"}
    assert etiquetas("water") >= {"none", "dewatered", "partial", "equal", "at_seal", "below"}
    assert etiquetas("embedment") >= {"absent", "document", "param", "param_over_document"}
    assert etiquetas("shear") >= {"document", "param", "param_over_document"}
    assert etiquetas("strength") == {"drained", "undrained"}
    assert len(datos["errors"]) >= 8 and len(datos["required_shear"]) >= 8
    texto = FIXTURE.read_text(encoding="utf-8")
    assert ("/" + "home" + "/") not in texto and "\\\\" not in texto  # ni rutas absolutas de Linux ni de Windows


def test_las_etiquetas_dicen_lo_que_el_caso_tiene(datos):
    for c in datos["cases"]:
        doc, slope, tags, params = c["input"], c["slope"], c["tags"], c["params"]
        assert len(doc["ground"]["strata"]) == tags["strata"] and len(doc["anchors"]["rows"]) == tags["rows"]
        assert doc["version"] == "0.3" and slope["version"] == "0.10" and c["report"]["document_version"] == "0.3"
        water, h = doc["ground"]["water"], doc["wall"]["height"]
        piezometrics = slope.get("water", {}).get("piezometrics") or []
        if tags["water"] == "none":
            assert water == "none" and "water" not in slope
        else:
            assert "piezometric_line" in slope["water"]
        if tags["water"] in ("dewatered", "partial"):
            assert [p["id"] for p in piezometrics] == ["napa-detras"]  # dos niveles: la napa de atrás va por material
        elif tags["water"] in ("equal", "at_seal", "below"):
            assert piezometrics == [] and all("piezometric" not in m for m in slope["materials"])  # una sola línea, la de por defecto
        if tags["water"] == "below":
            assert water["table_depth"] > h
        emb_doc, emb_param = doc["wall"].get("embedment"), params.get("embedment")
        emb_doc = emb_doc["depth"] if isinstance(emb_doc, dict) and emb_doc["method"] == "given" else 0.0
        expected_y2 = -(emb_param if emb_param is not None else emb_doc)
        assert next(r for r in slope["reinforcements"] if r["type"] == "sheet_pile")["y2"] == pytest.approx(expected_y2, abs=1e-9)
        assert (params.get("strength") == "undrained") == (tags["strength"] == "undrained")
        undrained = [m for m in slope["materials"] if m["model"] == "undrained"]
        assert bool(undrained) == (tags["strength"] == "undrained")


def test_el_talud_guardado_es_el_que_arma_el_prototipo_hoy(datos):
    for c in datos["cases"]:
        params = {**c["params"], **({"methods": tuple(c["params"]["methods"])} if "methods" in c["params"] else {})}
        assert B.slope_from_wall(c["input"], c["report"], **params) == c["slope"], c["id"]
        assert set(c["slope"]) <= {"format", "version", "meta", "units", "materials", "regions", "water", "loads", "reinforcements",
                                   "slope", "analysis"}


def test_el_fixture_no_lleva_fs(datos):
    def claves(node):
        if isinstance(node, dict):
            for k, v in node.items():
                yield k
                yield from claves(v)
        elif isinstance(node, list):
            for v in node:
                yield from claves(v)

    for c in datos["cases"]:
        assert not {"fos", "fs", "results"} & set(claves(c["slope"])), c["id"]


def test_los_taludes_validan_con_el_esquema_010(datos):
    jsonschema = pytest.importorskip("jsonschema")
    esquema = json.loads((REPO / "schema" / "ogs-0.10.schema.json").read_text(encoding="utf-8"))
    validador = jsonschema.Draft202012Validator(esquema)
    for c in datos["cases"]:
        errores = sorted(validador.iter_errors(c["slope"]), key=lambda e: list(e.path))
        assert not errores, (c["id"], [(list(e.path), e.message) for e in errores[:3]])


def test_los_errores_dan_la_clase_y_el_texto_guardados(datos):
    clases = {"BridgeError": B.BridgeError, "ModelError": B.ModelError}
    for e in datos["errors"]:
        with pytest.raises(clases[e["error"]]) as info:
            B.slope_from_wall(e["input"], e["report"], **e["params"])
        assert type(info.value).__name__ == e["error"] and str(info.value) == e["message"], e["id"]


def test_required_shear_con_curvas_sinteticas_da_las_llamadas_y_el_resultado_guardados(datos, monkeypatch):
    primero = datos["cases"][0]
    for caso in datos["required_shear"]:
        engine = GEN.FakeEngine(caso["curves"])
        monkeypatch.setattr(B, "run_ogs", engine)
        opciones = {**caso["options"], **({"methods": tuple(caso["options"]["methods"])} if "methods" in caso["options"] else {})}
        # `ogs_bin` solo debe existir (`required_shear` lo comprueba): `run_ogs` está reemplazado y el CLI no se corre
        res = B.required_shear(primero["input"], caso["fs_target"], sys.executable, report=primero["report"], **opciones)
        esperado = caso["expected"]
        assert engine.calls == caso["calls"], caso["id"]
        assert {k: res[k] for k in esperado if k != "trace"} == {k: v for k, v in esperado.items() if k != "trace"}, caso["id"]
        assert [{k: t[k] for k in ("shear", "fs", "phase", "methods", "not_converged")} for t in res["trace"]] == esperado["trace"], caso["id"]
    estados = {c["expected"]["status"] for c in datos["required_shear"]}
    assert estados == {"ok", "already_met", "unreachable"}


def test_el_informe_guardado_trae_bond_transfer_como_quinto_supuesto(datos):
    """MB3-E12-1: todo informe 0.3 trae `bond_transfer` después de `cohesion`; el puente no lo lee, pero el informe guardado es el
    del motor (entrada del fixture) y debe tenerlo."""
    informes = [c["report"] for c in datos["cases"] + datos["errors"]]
    assert len(informes) >= 40
    for informe in informes:
        ids = [a["id"] for a in informe["assumptions"]]
        assert ids[:5] == ["apparent_envelope", "surcharge_coefficient", "water_pressure", "cohesion", "bond_transfer"], ids
