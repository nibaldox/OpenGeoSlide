"""Pruebas del fixture de filas de MB3-B (`gen_mb3_fixture_rows.py`, solo biblioteca estándar; se corren con pytest).

El fixture `crates/ogs-wall/tests/data/mb3_proto_fixture_rows.json` se regenera en un directorio temporal y se compara
byte a byte con el versionado, como `test_mb3_fixture.py`. Además se comprueba la cobertura que pide MB3-E3 (los documentos
de A más al menos 20 propios con `by_stratum`, `start: "auto"`, `bond_allowed: false`, θ = 0 y tabla 6), que el generador
no modifica el de A (su fixture sigue siendo el versionado) y que el bloque `rows` es el que entrega el prototipo hoy.
"""
import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
GENERADOR = HERE / "gen_mb3_fixture_rows.py"
GENERADOR_A = HERE / "gen_mb3_fixture.py"
PROTOTIPO = HERE / "mb3_proto.py"
DATOS = REPO / "crates" / "ogs-wall" / "tests" / "data"
FIXTURE = DATOS / "mb3_proto_fixture_rows.json"
FIXTURE_A = DATOS / "mb3_proto_fixture.json"
RUTA_COMUN = "anchors.bond.ultimate_transfer.spt_n"
RUTA_FILA = "anchors.rows[{}].bond.ultimate_transfer.spt_n"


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


def _generar(script, salida):
    r = subprocess.run([sys.executable, str(script), "--out", str(salida)], env=_entorno(), capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    return salida.read_bytes()


def test_fixture_reproducible_byte_a_byte(tmp_path):
    assert _generar(GENERADOR, tmp_path / "mb3_proto_fixture_rows.json") == FIXTURE.read_bytes()


def test_el_generador_no_cambia_el_fixture_de_a(tmp_path):
    # El generador de filas importa el de A: el de A sigue dando su fixture versionado, byte a byte.
    assert _generar(GENERADOR_A, tmp_path / "mb3_proto_fixture.json") == FIXTURE_A.read_bytes()


def test_el_fixture_incluye_los_documentos_de_a_y_suma_los_propios():
    datos = json.loads(FIXTURE.read_text(encoding="utf-8"))
    fixture_a = json.loads(FIXTURE_A.read_text(encoding="utf-8"))
    casos = datos["cases"]
    de_a = [c for c in casos if c["tags"]["origin"] == "A"]
    propios = [c for c in casos if c["tags"]["origin"] != "A"]
    assert [c["input"] for c in de_a] == [c["input"] for c in fixture_a["cases"]]
    assert len(propios) >= 20
    assert len({c["id"] for c in casos}) == len(casos)


def test_cobertura_de_los_documentos_propios():
    datos = json.loads(FIXTURE.read_text(encoding="utf-8"))
    casos = [c for c in datos["cases"] if c["tags"]["origin"] != "A"]
    rasgos = {f for c in casos for f in c["tags"]["features"]}
    assert rasgos >= {"by_stratum", "auto", "weak", "horizontal", "table6", "bar", "row_overrides", "none_allowed",
                      "cover_unreachable", "mixed_inclination", "plane_phi_number", "plane_phi_toe",
                      "plane_phi_default", "contact_below_head"}
    # La etiqueta es lo que el documento dice, no un rótulo suelto.
    for c in casos:
        doc, rasgos_c = c["input"], c["tags"]["features"]
        bond = doc["anchors"]["bond"]
        estratos = doc["ground"]["strata"]
        if "by_stratum" in rasgos_c:
            assert bond.get("by_stratum") is True and "ultimate_transfer" not in bond
            assert all("bond_ultimate_transfer" in s for s in estratos)
        if "auto" in rasgos_c:
            assert bond["start"] == "auto"
        if "plane_phi_default" in rasgos_c:
            assert "plane_phi" not in doc["anchors"]
        if "table6" in rasgos_c:
            assert isinstance(bond["ultimate_transfer"], dict)
        if "bar" in rasgos_c:
            assert doc["anchors"]["tendon"] == {"type": "bar"}
            assert all(f["strands"] is None for f in c["rows"])
        if "horizontal" in rasgos_c:
            assert doc["anchors"]["inclination"] == 0.0 or any(r.get("inclination") == 0.0 for r in doc["anchors"]["rows"])
        if "weak" in rasgos_c or "auto" in rasgos_c:
            assert any(s.get("bond_allowed") is False for s in estratos)
    # Las razones de inviabilidad y los gobiernos que el contrato nombra salen en el fixture.
    filas = [f for c in datos["cases"] for f in c["rows"]]
    assert {r for f in filas for r in f["reasons"]} == {"bond_exceeds_max", "cover_below_min", "bulb_without_allowed_stratum",
                                                         "bond_start_no_allowed_stratum"}
    assert {f["unbonded_governs"] for f in filas} == {"geometry", "minimum", "cover", "bond_stratum"}
    for f in filas:
        assert f["feasible"] == (not f["reasons"])


def test_el_bloque_rows_es_el_del_prototipo():
    prototipo = _cargar("mb3_proto", PROTOTIPO)
    generador = _cargar("gen_mb3_fixture_rows", GENERADOR)
    datos = json.loads(FIXTURE.read_text(encoding="utf-8"))
    for c in datos["cases"]:
        informe = prototipo.analyze(c["input"])  # el prototipo lee la tabla 6 (MB3-E12-3)
        crudo = informe["design"]["rows"]
        assert len(crudo) == len(c["rows"]) == len(c["input"]["anchors"]["rows"]), c["id"]
        for fila, esperada in zip(crudo, c["rows"]):
            for clave, valor in esperada.items():
                if clave in ("reasons", "feasible"):
                    continue  # traducidos de `errors` del prototipo a `reasons` (MB3-E3)
                assert json.loads(json.dumps(fila[clave])) == valor, (c["id"], clave)
            assert set(esperada["reasons"]) >= set(fila["reasons"])
        weak = [w for w in informe["warnings"] if w["code"] == "bond_in_weak_stratum"]
        assert [w for w in c["warnings"] if w["code"] == "bond_in_weak_stratum"] == weak, c["id"]
        incl = [w for w in informe["warnings"] if w["code"] == "anchor_inclination_below_practice"]
        assert [w for w in c["warnings"] if w["code"] == "anchor_inclination_below_practice"] == incl, c["id"]
        dens = [w for w in informe["warnings"] if w["code"] == "bond_density_mismatch"]
        assert [w for w in c["warnings"] if w["code"] == "bond_density_mismatch"] == dens, c["id"]
        # un `row_not_feasible` por fila inviable, en orden de filas
        no_viables = [f"anchors.rows[{i}]" for i, f in enumerate(c["rows"]) if not f["feasible"]]
        assert [w["path"] for w in c["warnings"] if w["code"] == "row_not_feasible"] == no_viables, c["id"]


def _texto_inclinacion(fila, theta):
    # MB3-E9 E-8: el texto del contrato, con θ a 1 decimal y coma decimal.
    return (f"fila {fila}: θ = {theta:.1f}".replace(".", ",") + "° está por debajo de la práctica habitual (10° a 45°; GEC 4 "
            "recomienda 15° a 30° para la inyección): con un anclaje casi horizontal el recubrimiento exige tramos libres muy largos")


def test_aviso_de_inclinacion_por_debajo_de_la_practica_en_el_orden_del_contrato():
    """MB3-E9 E-8 (O-P1): por fila, `bond_in_weak_stratum`, luego `row_not_feasible` y luego
    `anchor_inclination_below_practice`, este con la ruta del campo de donde sale θ; la fila con θ ≥ 10° no lo trae."""
    datos = json.loads(FIXTURE.read_text(encoding="utf-8"))
    con_aviso = propios = comunes = 0
    for c in datos["cases"]:
        anchors = c["input"]["anchors"]
        esperados = [w for w in c["warnings"] if w["code"] == "bond_density_mismatch" and w["path"] == RUTA_COMUN]  # E12-3: el común va primero
        for i, fila in enumerate(c["rows"]):
            theta = anchors["rows"][i].get("inclination", anchors.get("inclination"))
            assert fila["inclination"] == theta, c["id"]
            esperados += [w for w in c["warnings"] if w["code"] == "bond_density_mismatch" and w["path"] == RUTA_FILA.format(i)]
            esperados += [w for w in c["warnings"] if w["code"] == "bond_in_weak_stratum" and w["path"] == f"anchors.rows[{i}]"]
            esperados += [w for w in c["warnings"] if w["code"] == "row_not_feasible" and w["path"] == f"anchors.rows[{i}]"]
            if theta < 10.0:
                propia = "inclination" in anchors["rows"][i]
                esperados.append({"code": "anchor_inclination_below_practice",
                                  "path": f"anchors.rows[{i}].inclination" if propia else "anchors.inclination",
                                  "message": _texto_inclinacion(i + 1, theta)})
                propios += propia
                comunes += not propia
        assert c["warnings"] == esperados, c["id"]
        con_aviso += any(w["code"] == "anchor_inclination_below_practice" for w in c["warnings"])
    assert con_aviso >= 10 and propios >= 2 and comunes >= 5, (con_aviso, propios, comunes)
    # el borde: ninguna fila con θ = 10° ni más trae el aviso (lo comprueba la igualdad de arriba) y alguna fila con θ = 0 sí
    assert any(f["inclination"] == 0.0 for c in datos["cases"] for f in c["rows"])


def test_documentos_by_stratum_en_los_que_gobierna_el_cover():
    """MB3-E5 (H-B-01): al menos 12 documentos `by_stratum` en los que el cover de la fila 1 gobierna, con un estrato más
    débil y con uno más fuerte debajo, `length_step` 0,5 y 1,0, `start: "auto"` y θ de 10° a 45°."""
    datos = json.loads(FIXTURE.read_text(encoding="utf-8"))
    cubiertos = [c for c in datos["cases"] if "cover_by_stratum" in c["tags"]["features"]]
    assert len(cubiertos) >= 12
    rasgos = {f for c in cubiertos for f in c["tags"]["features"]}
    assert rasgos >= {"below_weaker", "below_stronger", "lb_step_0.5", "lb_step_1.0", "auto"}
    for c in cubiertos:
        anchors = c["input"]["anchors"]
        assert anchors["bond"]["by_stratum"] is True
        assert c["rows"][0]["unbonded_governs"] == "cover", c["id"]
        assert f"lb_step_{anchors['bond']['length_step']:.1f}" in c["tags"]["features"], c["id"]
        assert ("auto" in c["tags"]["features"]) == (anchors["bond"].get("start") == "auto"), c["id"]
    thetas = [c["input"]["anchors"]["inclination"] for c in cubiertos]
    assert min(thetas) <= 10.0 and max(thetas) >= 45.0
    # Los 99 documentos anteriores no cambian: ids y entradas de A y propios.
    assert len({c["id"] for c in datos["cases"]}) == len(datos["cases"])


def _rango(prototipo, tabla):
    return prototipo.TABLE6_SPT[tabla["density"]]


def test_documentos_de_la_densidad_de_la_tabla_6_comun_por_fila_y_en_el_limite():
    """MB3-E12-3: el fixture trae documentos con `spt_n` fuera del rango (tabla común y tabla de la fila) y en el límite
    exacto (dentro: sin aviso), y cada aviso `bond_density_mismatch` sale solo donde el N queda fuera de verdad."""
    prototipo = _cargar("mb3_proto", PROTOTIPO)
    datos = json.loads(FIXTURE.read_text(encoding="utf-8"))
    por_rasgo = {r: [c for c in datos["cases"] if r in c["tags"]["features"]] for r in ("spt_common", "spt_row", "spt_limit")}
    assert all(por_rasgo.values()), {r: len(v) for r, v in por_rasgo.items()}
    avisos = {}
    for c in datos["cases"]:
        anchors = c["input"]["anchors"]
        comun = anchors["bond"].get("ultimate_transfer")
        esperados = []
        usa_comun = any("ultimate_transfer" not in r.get("bond", {}) for r in anchors["rows"])
        if isinstance(comun, dict) and usa_comun and comun.get("spt_n") is not None:
            lo, hi = _rango(prototipo, comun)
            if not lo <= comun["spt_n"] <= hi:
                esperados.append(RUTA_COMUN)
        for i, r in enumerate(anchors["rows"]):
            propia = r.get("bond", {}).get("ultimate_transfer")
            if isinstance(propia, dict) and propia.get("spt_n") is not None:
                lo, hi = _rango(prototipo, propia)
                if not lo <= propia["spt_n"] <= hi:
                    esperados.append(RUTA_FILA.format(i))
        dados = [w["path"] for w in c["warnings"] if w["code"] == "bond_density_mismatch"]
        assert dados == esperados, c["id"]
        avisos[c["id"]] = dados
    assert any(RUTA_COMUN in avisos[c["id"]] for c in por_rasgo["spt_common"])
    assert any(p.startswith("anchors.rows[") for c in por_rasgo["spt_row"] for p in avisos[c["id"]])
    # el límite exacto: N en cada extremo del rango, sin aviso, y el documento sí lleva `spt_n`
    for c in por_rasgo["spt_limit"]:
        assert avisos[c["id"]] == [], c["id"]
        tablas = [c["input"]["anchors"]["bond"]["ultimate_transfer"]] + [
            r["bond"]["ultimate_transfer"] for r in c["input"]["anchors"]["rows"] if "ultimate_transfer" in r.get("bond", {})]
        ns = [(t["spt_n"], _rango(prototipo, t)) for t in tablas if isinstance(t, dict) and "spt_n" in t]
        assert ns and all(n in rango for n, rango in ns) and any(n == rango[0] for n, rango in ns) \
            and any(n == rango[1] for n, rango in ns), c["id"]
    assert len({c["id"] for c in datos["cases"]}) == len(datos["cases"])
