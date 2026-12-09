"""Pruebas del puente MB3-D0b (`mb3_bridge_proto.py`): del muro 0.3 y su informe al `.ogs.json` 0.10 de la estabilidad global.

Necesitan el CLI (`OGS_BIN` o `target/release/ogs`) para el informe del muro y para `ogs analyze`; sin él se omiten.
Python con la biblioteca estándar, pytest y jsonschema. Los documentos son del repositorio o inventados aquí: la
regresión académica es privada y vive fuera del repositorio (como en el contrato MB3, D-MB3-11).
"""
import copy
import importlib.util
import json
import math
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]


def _load(name):
    spec = importlib.util.spec_from_file_location(name, HERE / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


P = _load("mb3_proto")
B = _load("mb3_bridge_proto")

OGS_BIN = os.environ.get("OGS_BIN", str(ROOT / "target" / "release" / "ogs"))
# Búsqueda gruesa para que las pruebas corran en segundos: la fidelidad del FS no es lo que se prueba aquí.
COARSE = {"n_entry": 8, "n_exit": 8, "n_radius": 8}


def _entorno():
    env = dict(os.environ)
    env.pop("PYTHONPATH", None)
    env.pop("PYTHONHOME", None)
    return env


@pytest.fixture(scope="module")
def ogs():
    exe = OGS_BIN if os.path.isfile(OGS_BIN) else shutil.which(OGS_BIN)
    if not exe:
        pytest.skip(f"binario ogs no encontrado: {OGS_BIN} (definir OGS_BIN)")
    return exe


@pytest.fixture(scope="module")
def schema():
    jsonschema = pytest.importorskip("jsonschema")
    data = json.loads((ROOT / "schema" / "ogs-0.10.schema.json").read_text(encoding="utf-8"))
    return jsonschema.Draft202012Validator(data)


def _run(ogs, verb, doc):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "doc.json"
        path.write_text(json.dumps(doc), encoding="utf-8")
        r = subprocess.run([ogs, verb, str(path)], capture_output=True, text=True, env=_entorno())
    assert r.returncode == 0, r.stderr or r.stdout
    return json.loads(r.stdout)


def wall_report(ogs, doc):
    """Informe real de `ogs wall` (la forma que consume el puente en producción).

    Al motor le llega `B.wall_document(doc)`, el punto único de lo que se le pasa: el documento tal cual, con
    `wall.embedment = {method: "given"}`, `wall.shear_capacity` y `undrained_strength`, que el motor admite desde D1 (E6 D-1, E7).
    """
    return _run(ogs, "wall", B.wall_document(doc))


def analyze(ogs, slope):
    return _run(ogs, "analyze", slope)


def fs_min(result):
    fos = [m["fos"] for m in result["results"] if m["status"] == "converged"]
    assert fos, [m["status"] for m in result["results"]]
    return min(fos)


# ------------------------------------------------------------------------------------------ documentos
def three_strata(water=None, surcharge=True):
    """Muro de pilotes secantes inventado para la prueba: tres estratos, dos filas, napa y sobrecarga opcionales."""
    doc = {
        "format": "opengeoslide-wall", "version": "0.3", "units": "SI",
        "meta": {"id": "puente-tres-estratos", "title": "Tres estratos (prueba del puente)"},
        "wall": {"type": "anchored_wall", "construction": "secant_pile", "height": 8.0, "profile_spacing": 1.2},
        "ground": {"strata": [
            {"name": "relleno", "top_depth": 0.0, "unit_weight": 18.0, "unit_weight_sat": 20.0, "friction_angle": 31.0},
            {"name": "arena", "top_depth": 3.0, "unit_weight": 19.5, "unit_weight_sat": 20.5, "friction_angle": 35.0},
            {"name": "grava", "top_depth": 11.0, "unit_weight": 20.5, "unit_weight_sat": 21.5, "friction_angle": 39.0}],
            "water": "none"},
        "anchors": {"rows": [{"depth": 1.5, "inclination": 20.0}, {"depth": 5.5, "inclination": 15.0}], "spacing": 2.0,
                    "min_cover": 4.5, "tendon": {"type": "strand", "strand_smts": 260.7},
                    "bond": {"ultimate_transfer": 120.0, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 25.0, "length_step": 0.5},
                    "unbonded": {"min_length": 4.5, "margin": "auto"}},
        "structure": {"steel_yield": 345.0, "allowable_ratio": 0.55},
    }
    if surcharge:
        doc["ground"]["surcharge"] = {"pressure": 20.0, "coefficient": "ka"}
    if water is not None:
        doc["ground"]["water"] = water
    return doc


def one_stratum(**kw):
    doc = three_strata(**kw)
    doc["ground"]["strata"] = [doc["ground"]["strata"][1] | {"top_depth": 0.0}]
    return doc


# Capacidad de corte de las pruebas que no la miden: el puente ya no la inventa (E6 D-1), hay que darla.
SHEAR = 500.0


def slope_of(doc, report, **kw):
    """`B.slope_from_wall` con la capacidad de corte de las pruebas (`SHEAR`) si no se da otra."""
    kw.setdefault("shear_capacity", SHEAR)
    return B.slope_from_wall(doc, report, **kw)


def bridge(ogs, doc, **kw):
    kw.setdefault("search", COARSE)
    return slope_of(doc, wall_report(ogs, doc), **kw)


# ------------------------------------------------------------------------------------------ paso 1: estratos y búsqueda
def test_el_talud_valida_con_el_esquema_010_y_el_motor_lo_corre(ogs, schema):
    slope = bridge(ogs, three_strata())
    assert slope["version"] == "0.10" and slope["format"] == "opengeoslide"
    errors = sorted(schema.iter_errors(slope), key=lambda e: list(e.path))
    assert not errors, [(list(e.path), e.message) for e in errors[:3]]
    result = analyze(ogs, slope)
    assert fs_min(result) > 0.0


def test_una_region_por_estrato_a_cada_lado_del_muro(ogs):
    slope = bridge(ogs, three_strata())
    h = 8.0
    mats = {m["id"]: m for m in slope["materials"]}
    back = [r for r in slope["regions"] if max(x for x, _ in r["polygon"]) <= 0.0]
    front = [r for r in slope["regions"] if min(x for x, _ in r["polygon"]) >= 0.0]
    assert len(back) + len(front) == len(slope["regions"])

    def span(r):
        ys = [y for _, y in r["polygon"]]
        return min(ys), max(ys)

    # detrás: tres estratos desde la superficie (y = H), con los contactos de la columna
    back.sort(key=lambda r: -span(r)[1])
    assert [round(span(r)[1], 6) for r in back] == [h, h - 3.0, h - 11.0]
    assert [round(span(r)[0], 6) for r in back[:2]] == [h - 3.0, h - 11.0]
    # delante: desde el sello (y = 0): el relleno no existe y la arena empieza en el sello
    front.sort(key=lambda r: -span(r)[1])
    assert [round(span(r)[1], 6) for r in front] == [0.0, h - 11.0]
    # los materiales son los del estrato correspondiente
    gamma = {m["id"]: m["unit_weight"] for m in slope["materials"]}
    assert [gamma[r["material"]] for r in back] == [18.0, 19.5, 20.5]
    assert [gamma[r["material"]] for r in front] == [19.5, 20.5]
    assert all(mats[r["material"]]["cohesion"] == 0.0 for r in back + front)
    assert [mats[r["material"]]["friction_angle"] for r in back] == [31.0, 35.0, 39.0]


def test_la_malla_cubre_regiones_sin_huecos_ni_solapes(ogs):
    """El área de las regiones es el rectángulo de cada lado menos lo que no existe (sobre el sello, delante)."""
    slope = bridge(ogs, three_strata())

    def area(poly):
        return 0.5 * abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1])))

    xs = [x for r in slope["regions"] for x, _ in r["polygon"]]
    ys = [y for r in slope["regions"] for _, y in r["polygon"]]
    x_l, x_r, y_b = min(xs), max(xs), min(ys)
    expect = (0.0 - x_l) * (8.0 - y_b) + (x_r - 0.0) * (0.0 - y_b)
    assert sum(area(r["polygon"]) for r in slope["regions"]) == pytest.approx(expect, rel=1e-12)


def test_la_busqueda_entra_detras_del_muro_y_sale_delante(ogs):
    slope = bridge(ogs, three_strata())
    search = slope["analysis"]["search"]
    x_l = min(x for r in slope["regions"] for x, _ in r["polygon"])
    x_r = max(x for r in slope["regions"] for x, _ in r["polygon"])
    assert search["type"] == "circular_entry_exit"
    assert search["entry"][0] == x_l and search["entry"][1] < 0.0
    assert search["exit"][0] > 0.0 and search["exit"][1] == x_r
    assert (search["n_entry"], search["n_exit"], search["n_radius"]) == (8, 8, 8)
    assert slope["slope"] == {"direction": "left_to_right"}
    assert slope["analysis"]["methods"] == ["bishop", "spencer", "morgenstern_price"]


def test_sin_agua_no_hay_agua_ni_materiales_por_lado(ogs):
    slope = bridge(ogs, three_strata())
    assert not slope.get("water")
    assert all("piezometric" not in m for m in slope["materials"])
    assert len(slope["materials"]) == 3  # un material por estrato: los dos lados comparten


def test_la_sobrecarga_es_una_carga_uniforme_hasta_la_cara_del_muro(ogs):
    slope = bridge(ogs, three_strata())
    x_l = min(x for r in slope["regions"] for x, _ in r["polygon"])
    assert slope["loads"] == [{"type": "udl", "id": "sobrecarga", "x1": x_l, "x2": 0.0, "q": 20.0}]
    assert not bridge(ogs, three_strata(surcharge=False)).get("loads")


# ------------------------------------------------------------------------------------------ paso 2: agua por material
DEFAULT = "por-defecto"  # la clave de `_lines` para `water.piezometric_line`


def _lines(slope):
    """Las líneas del agua del talud por nombre: `DEFAULT` es la línea por defecto y el resto son `water.piezometrics[]`."""
    water = slope["water"]
    lines = {p["id"]: p["line"] for p in water.get("piezometrics") or []}
    return {DEFAULT: water["piezometric_line"], **lines}


def _by_id(slope):
    return {m["id"]: m for m in slope["materials"]}


def test_excavacion_agotada_la_napa_de_atras_va_por_material_y_la_de_delante_es_la_de_por_defecto(ogs, schema):
    """z_w = 2,5 detrás; sin `excavation_depth` el lado excavado queda agotado hasta el sello (y = 0): es la línea por defecto."""
    slope = bridge(ogs, three_strata(water={"table_depth": 2.5}))
    lines = _lines(slope)
    assert set(lines) == {DEFAULT, "napa-detras"}
    assert {y for _, y in lines["napa-detras"]} == {5.5}  # H − z_w
    assert {y for _, y in lines[DEFAULT]} == {0.0}
    x_l = min(x for r in slope["regions"] for x, _ in r["polygon"])
    x_r = max(x for r in slope["regions"] for x, _ in r["polygon"])
    for line in lines.values():
        assert line[0][0] == x_l and line[-1][0] == x_r
    assert slope["water"]["unit_weight"] == 9.81
    assert not list(schema.iter_errors(slope))
    # los materiales de atrás apuntan a `napa-detras`; los de delante no dicen nada (la línea por defecto); todos traen γsat
    mats = _by_id(slope)
    for r in slope["regions"]:
        xs = [x for x, _ in r["polygon"]]
        assert mats[r["material"]].get("piezometric") == ("napa-detras" if max(xs) <= 0.0 else None)
        assert mats[r["material"]]["unit_weight_sat"] > mats[r["material"]]["unit_weight"]
    # los materiales no se comparten entre lados
    used = [r["material"] for r in slope["regions"]]
    assert len(used) == len(set(used)) == len(slope["materials"])
    assert fs_min(analyze(ogs, slope)) > 0.0


def test_excavacion_parcial_y_unit_weight_del_agua(ogs, schema):
    slope = bridge(ogs, three_strata(water={"table_depth": 2.5, "excavation_depth": 5.0, "unit_weight": 10.0}))
    lines = _lines(slope)
    assert {y for _, y in lines["napa-detras"]} == {5.5}
    assert {y for _, y in lines[DEFAULT]} == {3.0}  # H − z_e
    assert slope["water"]["unit_weight"] == 10.0
    assert not list(schema.iter_errors(slope))
    analyze(ogs, slope)


def test_agua_a_igual_nivel_es_una_sola_linea_por_defecto(ogs, schema):
    """z_w = z_e < H: una sola línea (la de por defecto) y un material por estrato, sin `piezometric`."""
    slope = bridge(ogs, three_strata(water={"table_depth": 2.5, "excavation_depth": 2.5}))
    assert list(_lines(slope)) == [DEFAULT]
    assert {y for _, y in _lines(slope)[DEFAULT]} == {5.5}
    assert len(slope["materials"]) == 3
    assert all("piezometric" not in m for m in slope["materials"])
    assert not list(schema.iter_errors(slope))
    analyze(ogs, slope)


def test_napa_bajo_el_sello_es_una_sola_linea_por_defecto_bajo_la_excavacion(ogs, schema):
    """z_w ≥ H: no hay agua sobre la altura excavada, pero la napa existe bajo el sello y pesa γsat en el suelo."""
    slope = bridge(ogs, three_strata(water={"table_depth": 11.0}))  # H = 8: la napa queda a 3 m bajo el sello
    assert list(_lines(slope)) == [DEFAULT] and set(slope["water"]) == {"unit_weight", "piezometric_line"}
    assert {y for _, y in _lines(slope)[DEFAULT]} == {-3.0}
    assert len(slope["materials"]) == 3 and all("piezometric" not in m for m in slope["materials"])
    assert all(m["unit_weight_sat"] > m["unit_weight"] for m in slope["materials"])
    assert not list(schema.iter_errors(slope))
    analyze(ogs, slope)


def test_napa_justo_en_el_sello(ogs, schema):
    slope = bridge(ogs, three_strata(water={"table_depth": 8.0}))
    assert {y for _, y in _lines(slope)[DEFAULT]} == {0.0}
    assert not list(schema.iter_errors(slope))


def test_napa_bajo_el_sello_se_parece_al_talud_seco(ogs):
    """Una napa muy profunda no cambia el FS: la diferencia es solo el γsat bajo ella."""
    dry = fs_min(analyze(ogs, bridge(ogs, three_strata())))
    deep = fs_min(analyze(ogs, bridge(ogs, three_strata(water={"table_depth": 40.0}))))
    assert deep == pytest.approx(dry, rel=1e-9)


# ------------------------------------------------------------------------------------------ paso 3: anclajes
def _anchors(slope):
    return [r for r in slope.get("reinforcements", []) if r["type"] == "anchor"]


def _rows(report):
    return report.get("rows") or report["design"]["rows"]


def test_cada_fila_es_un_anclaje_activo_con_su_carga_su_tramo_libre_y_su_bulbo(ogs, schema):
    doc = three_strata(water={"table_depth": 2.5})
    report = wall_report(ogs, doc)
    slope = slope_of(doc, report, search=COARSE)
    anchors = _anchors(slope)
    assert [a["id"] for a in anchors] == ["A1", "A2"]
    for a, row in zip(anchors, _rows(report)):
        th = math.radians(row["inclination"])
        length = row["anchor_length"]
        assert a["application"] == "active" and a["direction"] == "axial"
        assert (a["x1"], a["y1"]) == (0.0, pytest.approx(8.0 - row["depth"], abs=1e-6))
        assert a["x2"] == pytest.approx(-length * math.cos(th), abs=1e-5)
        assert a["y2"] == pytest.approx(8.0 - row["depth"] - length * math.sin(th), abs=1e-5)
        assert a["tensile_capacity"] == a["end1_capacity"] == pytest.approx(row["design_load"], rel=1e-9)
        assert a["spacing"] == row["spacing"]
        # el arrancamiento del bulbo es la transferencia admisible: q_u / FS = 120 / 2 (el criterio del puente 0.9)
        assert a["pullout"]["model"] == "bond"
        assert a["pullout"]["strength"] == pytest.approx(60.0, rel=1e-9)
        assert a["pullout"]["bonded_length"] == pytest.approx(row["bond_length"], rel=1e-9)
        # la carga cabe en el bulbo: es lo que el diseño de la fila garantiza
        assert a["pullout"]["strength"] * a["pullout"]["bonded_length"] >= a["tensile_capacity"] * (1 - 1e-9)
    assert not list(schema.iter_errors(slope))
    assert fs_min(analyze(ogs, slope)) > 0.0


def test_el_informe_del_motor_y_el_del_prototipo_dan_el_mismo_talud(ogs):
    doc = three_strata(water={"table_depth": 2.5, "excavation_depth": 5.0})
    from_engine = slope_of(doc, wall_report(ogs, doc), search=COARSE)
    from_proto = slope_of(doc, P.analyze(doc), search=COARSE)
    assert len(_anchors(from_engine)) == len(_anchors(from_proto)) == 2
    for a, b in zip(_anchors(from_engine), _anchors(from_proto)):
        for key in ("x1", "y1", "x2", "y2", "tensile_capacity", "end1_capacity", "spacing"):
            assert a[key] == pytest.approx(b[key], rel=1e-9, abs=1e-9), key
        assert a["pullout"]["strength"] == pytest.approx(b["pullout"]["strength"], rel=1e-9)
        assert a["pullout"]["bonded_length"] == pytest.approx(b["pullout"]["bonded_length"], rel=1e-9)
    assert from_engine["regions"] == from_proto["regions"] and from_engine["water"] == from_proto["water"]


def test_el_modelo_alcanza_la_punta_del_anclaje_mas_largo_con_5_m_de_margen(ogs):
    doc = three_strata()
    doc["anchors"]["bond"]["ultimate_transfer"] = 20.0  # bulbos largos
    doc["anchors"]["bond"]["max_length"] = 60.0
    slope = bridge(ogs, doc)
    reach = max(-a["x2"] for a in _anchors(slope))
    x_l = min(x for r in slope["regions"] for x, _ in r["polygon"])
    assert reach > 10.0 and -x_l >= reach + 5.0 - 1e-6


def deep_contacts():
    """Contactos a 5 y 9 m con anclajes empinados: el bulbo de la fila 1 cruza relleno → arena y el de la 2, arena → grava."""
    doc = three_strata()
    doc["ground"]["strata"][1]["top_depth"] = 5.0
    doc["ground"]["strata"][2]["top_depth"] = 9.0
    doc["anchors"]["rows"] = [{"depth": 1.5, "inclination": 40.0}, {"depth": 5.5, "inclination": 35.0}]
    return doc


def test_by_stratum_la_adherencia_es_la_media_que_exige_la_carga(ogs):
    """Con `by_stratum` el bulbo cruza estratos de q_u distinto: el arrancamiento es la media DL / L_b,req."""
    doc = deep_contacts()
    doc["anchors"]["bond"] = {"by_stratum": True, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 40.0, "length_step": 0.5}
    for s, q in zip(doc["ground"]["strata"], (60.0, 120.0, 200.0)):
        s["bond_ultimate_transfer"] = q
    report = wall_report(ogs, doc)
    rows = _rows(report)
    assert any(len(r["bulb"]["segments"]) > 1 for r in rows), "el caso debe cruzar un contacto"
    slope = slope_of(doc, report, search=COARSE)
    for a, row in zip(_anchors(slope), rows):
        assert a["pullout"]["strength"] == pytest.approx(row["design_load"] / row["bond_required"], rel=1e-12)
        assert a["pullout"]["strength"] * row["bond_length"] >= row["design_load"] * (1 - 1e-9)


def test_bond_basis_ultimate_usa_la_transferencia_ultima(ogs):
    doc = three_strata()
    report = wall_report(ogs, doc)
    ult = slope_of(doc, report, search=COARSE, bond_basis="ultimate")
    assert [a["pullout"]["strength"] for a in _anchors(ult)] == [pytest.approx(120.0)] * 2
    with pytest.raises(B.BridgeError, match="bond_basis"):
        slope_of(doc, report, bond_basis="otra")


def test_una_fila_no_factible_bloquea_el_puente(ogs):
    """Como el puente 0.9 (MB-E31.8): un diseño que el propio muro marca no factible no se revisa."""
    doc = three_strata()
    doc["anchors"]["bond"]["ultimate_transfer"] = 5.0  # bulbo > max_length
    report = wall_report(ogs, doc)
    assert not all(r["feasible"] for r in _rows(report))
    with pytest.raises(B.BridgeError, match="bond_exceeds_max"):
        slope_of(doc, report)
    slope = slope_of(doc, report, allow_infeasible=True, search=COARSE)
    assert len(_anchors(slope)) == 2


def test_el_informe_debe_traer_una_fila_por_anclaje(ogs):
    doc = three_strata()
    report = wall_report(ogs, doc)
    report["rows"] = report["rows"][:1]
    with pytest.raises(B.BridgeError, match="filas"):
        slope_of(doc, report)
    with pytest.raises(B.BridgeError, match="rows"):
        slope_of(doc, {"warnings": []})


def test_el_bulbo_en_un_estrato_debil_queda_anotado(ogs):
    doc = deep_contacts()
    doc["ground"]["strata"][0]["bond_allowed"] = False  # el bulbo de la fila 1 empieza 0,5 m dentro del relleno
    report = wall_report(ogs, doc)
    assert any(r["bulb"]["weak_length"] > 0 for r in _rows(report))
    slope = slope_of(doc, report, search=COARSE)
    assert "bond_in_weak_stratum" in slope["meta"]["notes"] and "A1" in slope["meta"]["notes"]
    assert "bond_in_weak_stratum" not in slope_of(three_strata(), wall_report(ogs, three_strata()))["meta"]["notes"]


# ------------------------------------------------------------------------------------------ paso 4: el muro como sheet_pile
def _wall(slope):
    walls = [r for r in slope.get("reinforcements", []) if r["type"] == "sheet_pile"]
    assert len(walls) == 1
    return walls[0]


def test_el_muro_es_una_sheet_pile_vertical_pasiva_de_la_coronacion_al_sello(ogs, schema):
    doc = three_strata(water={"table_depth": 2.5})
    report = wall_report(ogs, doc)
    slope = slope_of(doc, report, search=COARSE)
    wall = _wall(slope)
    assert wall == {"type": "sheet_pile", "id": "muro", "application": "passive", "x1": 0.0, "y1": 8.0, "x2": 0.0, "y2": 0.0,
                    "force": SHEAR, "direction": "angle", "angle": 0.0}
    assert not list(schema.iter_errors(slope))
    assert [r["id"] for r in slope["reinforcements"]] == ["muro", "A1", "A2"]


def test_la_capacidad_de_corte_explicita_se_valida(ogs):
    doc = three_strata()
    report = wall_report(ogs, doc)
    assert _wall(slope_of(doc, report, shear_capacity=750.0))["force"] == 750.0
    assert _wall(slope_of(doc, report, shear_capacity=0))["force"] == 0.0  # F = 0 de la bisección
    for bad in (-1.0, float("nan"), "mucho", True):
        with pytest.raises(B.BridgeError, match="shear_capacity"):
            slope_of(doc, report, shear_capacity=bad)


def test_el_empotramiento_alarga_el_muro_y_el_modelo(ogs, schema):
    doc = three_strata()
    report = wall_report(ogs, doc)
    short = slope_of(doc, report, search=COARSE)
    long = slope_of(doc, report, embedment=4.0, search=COARSE)
    assert _wall(long)["y2"] == -4.0 and _wall(short)["y2"] == 0.0
    ys = lambda s: min(y for r in s["regions"] for _, y in r["polygon"])  # noqa: E731
    assert ys(long) == ys(short) - 4.0
    assert not list(schema.iter_errors(long))
    for bad in (-0.1, float("inf")):
        with pytest.raises(B.BridgeError, match="embedment"):
            slope_of(doc, report, embedment=bad)


def test_el_fs_crece_con_el_cortante_del_muro(ogs):
    """Sin el muro el corte vertical cae (FS ≈ 0,2); con su cortante el FS sube y es monótono (la bisección lo supone)."""
    doc = three_strata()
    report = wall_report(ogs, doc)
    fs = [fs_min(analyze(ogs, slope_of(doc, report, shear_capacity=f, search=COARSE))) for f in (0.0, 200.0, 800.0, 3200.0)]
    assert fs[0] < 0.5
    assert all(a <= b + 1e-12 for a, b in zip(fs, fs[1:])) and fs[-1] > fs[0] + 0.1, fs


def test_el_agua_neta_baja_el_fs(ogs):
    dry = fs_min(analyze(ogs, bridge(ogs, three_strata(), shear_capacity=1000.0)))
    wet = fs_min(analyze(ogs, bridge(ogs, three_strata(water={"table_depth": 2.5}), shear_capacity=1000.0)))
    assert wet < dry


# ------------------------------------------------------------------------------------------ paso 5: cortante requerido
# Con embedment 0 el FS no pasa de ≈ 1,17 por más cortante que se le dé (la superficie crítica pasa bajo el pie del muro),
# así que las pruebas de la bisección usan un muro de 6 m bajo el sello.
FAST = {"search": COARSE, "methods": ("bishop",), "embedment": 6.0}


def fs_at(ogs, doc, shear, **kw):
    kw = {**FAST, **kw}
    report = wall_report(ogs, doc)
    return fs_min(analyze(ogs, slope_of(doc, report, shear_capacity=shear, **kw)))


def test_required_shear_da_el_cortante_que_cumple_el_fs_objetivo(ogs):
    doc = three_strata(water={"table_depth": 2.5})
    res = B.required_shear(doc, 1.5, ogs, tol=1.0, **FAST)
    assert res["status"] == "ok" and res["hi"] - res["lo"] <= 1.0 and res["shear"] == res["hi"]
    # el extremo que se informa cumple y el de abajo no: el cortante requerido está en (lo, hi]
    assert fs_at(ogs, doc, res["shear"]) >= 1.5
    assert fs_at(ogs, doc, res["lo"]) < 1.5
    assert res["fs"] == pytest.approx(fs_at(ogs, doc, res["shear"]), rel=1e-12)
    # cuesta pocas corridas: el cierre del tramo (dos o tres) y ~log2(tramo / tol)
    assert res["evaluations"] == len(res["trace"]) <= 20


def test_required_shear_es_determinista(ogs):
    doc = three_strata(water={"table_depth": 2.5})
    a = B.required_shear(doc, 1.5, ogs, **FAST)
    b = B.required_shear(doc, 1.5, ogs, **FAST)
    assert (a["shear"], a["fs"], a["trace"]) == (b["shear"], b["fs"], b["trace"])


def test_required_shear_crece_con_el_fs_objetivo(ogs):
    doc = three_strata(water={"table_depth": 2.5})
    shears = [B.required_shear(doc, t, ogs, **FAST)["shear"] for t in (1.0, 1.5, 1.8)]
    assert shears[0] < shears[1] < shears[2]


def test_required_shear_cero_si_el_talud_ya_cumple_sin_el_muro(ogs):
    doc = three_strata()
    res = B.required_shear(doc, 0.05, ogs, **FAST)
    assert res["status"] == "already_met" and res["shear"] == 0.0 and res["evaluations"] == 1


def test_required_shear_inalcanzable_es_un_resultado_con_estado_y_la_traza(ogs):
    """Con el muro hasta el sello el FS se estanca en ≈ 1,17: la superficie crítica pasa bajo su pie y no depende del cortante."""
    doc = three_strata(water={"table_depth": 2.5})
    res = B.required_shear(doc, 1.5, ogs, f_max=1600.0, **{**FAST, "embedment": 0.0})
    assert res["status"] == "unreachable" and res["shear"] is None
    trace = res["trace"]
    assert trace[-1]["shear"] == 1600.0 and trace[0]["shear"] == 0.0 and res["evaluations"] == len(trace)
    assert trace[-1]["fs"] == pytest.approx(trace[-2]["fs"], abs=1e-9) and trace[-1]["fs"] < 1.5  # la meseta
    assert res["fs"] == pytest.approx(max(t["fs"] for t in trace))  # el FS máximo alcanzado


def test_required_shear_valida_sus_argumentos(ogs):
    doc = three_strata()
    for kw in ({"tol": 0.0}, {"tol": -1.0}, {"f_max": 0.0}, {"start": 0.0}):
        with pytest.raises(B.BridgeError):
            B.required_shear(doc, 1.2, ogs, **FAST, **kw)
    for bad in (0.0, -1.0, float("nan")):
        with pytest.raises(B.BridgeError, match="fs_target"):
            B.required_shear(doc, bad, ogs, **FAST)
    with pytest.raises(B.BridgeError, match="ogs"):
        B.required_shear(doc, 1.2, "/no/existe/ogs", **FAST)


def test_required_shear_usa_el_informe_dado_y_el_empotramiento(ogs):
    doc = three_strata(water={"table_depth": 2.5})
    report = wall_report(ogs, doc)
    a = B.required_shear(doc, 1.5, ogs, report=report, **FAST)
    assert a["shear"] == B.required_shear(doc, 1.5, ogs, **FAST)["shear"]
    deep = B.required_shear(doc, 1.5, ogs, report=report, **{**FAST, "embedment": 10.0})
    assert deep["shear"] <= a["shear"]  # un muro más largo cruza más superficies: pide menos cortante


# ------------------------------------------------------------------------------------------ paso 6: neutralidad frente al puente 0.9
BRIDGE09 = HERE / "data" / "bridge09_fhwa1_un_estrato.ogs.json"


def fhwa_one_stratum():
    """FHWA ej. 1 (`examples/fhwa-ejemplo-1.ogw.json`) como muro 0.3: un estrato (φ′ = 33° también bajo el sello), sin agua."""
    ex = json.loads((ROOT / "examples" / "fhwa-ejemplo-1.ogw.json").read_text(encoding="utf-8"))
    soil, anchors = ex["ground"]["retained"], ex["anchors"]
    return {
        "format": "opengeoslide-wall", "version": "0.3", "units": "SI",
        "meta": {"id": "fhwa-1-un-estrato", "title": "FHWA ej. 1 con un solo estrato"},
        "wall": {"type": "anchored_wall", "construction": "secant_pile", "height": ex["wall"]["height"], "profile_spacing": anchors["spacing"]},
        "ground": {"strata": [{"name": "arena", "top_depth": 0.0, "unit_weight": soil["unit_weight"], "unit_weight_sat": soil["unit_weight"],
                               "friction_angle": soil["friction_angle"]}],
                   "water": "none", "surcharge": {"pressure": ex["ground"]["surcharge"], "coefficient": "ka"}},
        "anchors": anchors,
    }


def as_bridge09(slope):
    """El talud 0.10 con la representación del puente 0.9: franja rígida de 0,6 m (c′ = 5000 kPa, φ′ = 45°) en lugar de la
    `sheet_pile`, la sobrecarga hasta su cara trasera y la entrada de la búsqueda 0,5 m detrás de ella."""
    v = copy.deepcopy(slope)
    strip = 0.6
    x_l = min(x for r in v["regions"] for x, _ in r["polygon"])
    back = next(r for r in v["regions"] if max(x for x, _ in r["polygon"]) <= 0.0)
    y_lo = min(y for _, y in back["polygon"])
    y_hi = max(y for _, y in back["polygon"])
    soil = back["material"]
    rect = lambda x0, x1, y0, y1: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]  # noqa: E731
    v["materials"].append({"id": "muro-rigido", "name": "Muro (región rígida)", "model": "mohr_coulomb", "unit_weight": 18.0,
                           "cohesion": 5000.0, "friction_angle": 45.0, "role": "rigid_wall"})
    v["regions"] = [r for r in v["regions"] if r is not back] + [
        {"material": soil, "polygon": rect(x_l, 0.0, y_lo, 0.0)}, {"material": soil, "polygon": rect(x_l, -strip, 0.0, y_hi)},
        {"material": "muro-rigido", "polygon": rect(-strip, 0.0, 0.0, y_hi)}]
    v["loads"][0]["x2"] = -strip
    v["analysis"]["search"]["entry"] = [x_l, -strip - 0.5]
    v["reinforcements"] = [r for r in v["reinforcements"] if r["type"] != "sheet_pile"]
    return v


def fs_by_method(result):
    return {m["method"]: m["fos"] for m in result["results"] if m["status"] == "converged"}


def test_neutralidad_con_el_puente_09_los_anclajes_son_los_mismos(ogs):
    """Con un estrato y sin agua los anclajes del 0.10 son los del 0.9 (el informe 0.3 es el del 0.1: MB3-E3, ≤ 1e-12)."""
    old = json.loads(BRIDGE09.read_text(encoding="utf-8"))
    doc = fhwa_one_stratum()
    new = slope_of(doc, wall_report(ogs, doc))
    olds = [r for r in old["reinforcements"] if r["type"] == "anchor"]
    news = _anchors(new)
    assert len(olds) == len(news) == 2
    for a, b in zip(olds, news):
        for key in ("x1", "y1", "x2", "y2", "tensile_capacity", "end1_capacity", "spacing"):
            assert b[key] == pytest.approx(a[key], abs=2e-6, rel=1e-7), key  # el 0.9 redondea a 6 decimales
        assert b["pullout"] == {"model": "bond", "strength": pytest.approx(a["pullout"]["strength"], rel=1e-9),
                                "bonded_length": pytest.approx(a["pullout"]["bonded_length"], rel=1e-9)}
    assert new["loads"][0]["q"] == old["loads"][0]["q"] and new["analysis"]["slices"] == old["analysis"]["slices"]
    assert new["analysis"]["methods"] == old["analysis"]["methods"]


def test_neutralidad_con_el_puente_09_el_fs_se_parece(ogs):
    """FHWA ej. 1 con un estrato y sin agua: el FS del puente 0.10 frente al del 0.9, mismos anclajes y misma búsqueda (30³).

    Medido (CLI de fe30bd6b), Bishop / Spencer / M-P: 0.9 = 1,4896 / 1,4894 / 1,4925; 0.10 con el muro «rígido»
    (cortante 1000 kN/m, la meseta: desde ≈ 300 kN/m no cambia) = 1,4689 / 1,4706 / 1,4724, o sea −1,4 % / −1,3 % / −1,3 %.
    La diferencia es toda la representación del muro: poniendo en el 0.10 la franja rígida de 0,6 m del 0.9 (y su entrada
    de búsqueda) el FS vuelve a 1,4896 / 1,4894 / 1,4925, con diferencias < 1e-4. En el 0.9 la franja de 0,6 m ocupa el
    lugar del suelo detrás de la cara, y la superficie no puede pasar por ella; en el 0.10 el muro no tiene espesor, el suelo
    llega hasta su cara y el FS es algo menor (del lado seguro).
    """
    old = json.loads(BRIDGE09.read_text(encoding="utf-8"))
    fs09 = fs_by_method(analyze(ogs, old))
    doc = fhwa_one_stratum()
    rigid = slope_of(doc, wall_report(ogs, doc), shear_capacity=1000.0)
    fs10 = fs_by_method(analyze(ogs, rigid))
    assert set(fs09) == set(fs10) == set(B.METHODS)
    for method in B.METHODS:
        gap = (fs10[method] - fs09[method]) / fs09[method]
        assert -0.025 < gap < 0.0, (method, fs09[method], fs10[method], gap)
    # la diferencia se explica por la representación del muro: con la del 0.9 dentro del 0.10, el FS es el del 0.9
    fs_as09 = fs_by_method(analyze(ogs, as_bridge09(rigid)))
    for method in B.METHODS:
        assert fs_as09[method] == pytest.approx(fs09[method], rel=1e-4), method


def test_con_el_cortante_de_la_viga_como_capacidad_el_fs_es_menor_que_con_el_muro_rigido(ogs):
    """El 0.9 no tiene un cortante: la franja es rígida. En el 0.10, tomar el cortante de la viga (≈ 94 kN/m en FHWA ej. 1,
    una demanda, no una capacidad) como si lo fuera no basta para impedir que la superficie cruce el muro, y el FS baja;
    `required_shear` dice cuánto hace falta."""
    doc = fhwa_one_stratum()
    report = wall_report(ogs, doc)
    default = fs_min(analyze(ogs, slope_of(doc, report, shear_capacity=report["wall"]["shear_max"], search=COARSE)))
    rigid = fs_min(analyze(ogs, slope_of(doc, report, shear_capacity=1000.0, search=COARSE)))
    assert default < rigid


# ------------------------------------------------------------------------------------------ paso 7: casos de borde
@pytest.mark.parametrize("water, materials", [(None, 1), ({"table_depth": 2.5}, 2), ({"table_depth": 2.5, "excavation_depth": 5.0}, 2),
                                              ({"table_depth": 12.0}, 1)])
def test_un_solo_estrato(ogs, schema, water, materials):
    """Un estrato: un material, o dos (uno por lado) si la napa tiene distinto nivel a ambos lados del muro."""
    slope = bridge(ogs, one_stratum(water=water))
    assert len(slope["materials"]) == materials
    assert len(slope["regions"]) == 2  # una detrás y otra delante
    assert not list(schema.iter_errors(slope))
    assert fs_min(analyze(ogs, slope)) > 0.0


def test_napa_bajo_el_sello_no_agrega_agua_neta(ogs):
    """z_w ≥ H: el diagrama de presiones no lleva agua y el talud tiene una sola napa: no hay diferencia entre los dos lados."""
    doc = three_strata(water={"table_depth": 9.5})
    report = wall_report(ogs, doc)
    assert report["pressure"]["components"]["water"] == []
    slope = slope_of(doc, report, search=COARSE)
    assert list(_lines(slope)) == [DEFAULT] and {y for _, y in _lines(slope)[DEFAULT]} == {-1.5}


def test_contacto_justo_en_el_sello(ogs, schema):
    doc = three_strata()
    doc["ground"]["strata"][1]["top_depth"] = 8.0  # la arena empieza en el sello
    doc["ground"]["strata"][2]["top_depth"] = 12.0
    doc["anchors"]["rows"] = [{"depth": 1.5, "inclination": 20.0}, {"depth": 5.5, "inclination": 15.0}]
    slope = bridge(ogs, doc)
    assert not list(schema.iter_errors(slope))
    front = [r for r in slope["regions"] if min(x for x, _ in r["polygon"]) >= 0.0]
    assert [max(y for _, y in r["polygon"]) for r in front] == [0.0, -4.0]  # arena y grava delante; nada del relleno
    assert fs_min(analyze(ogs, slope)) > 0.0


def test_un_estrato_bajo_el_fondo_del_modelo_no_genera_regiones(ogs, schema):
    doc = three_strata()
    doc["ground"]["strata"][2]["top_depth"] = 40.0  # el modelo llega a 16 m de profundidad
    slope = bridge(ogs, doc)
    assert len(slope["materials"]) == 2
    assert not list(schema.iter_errors(slope))


def test_napa_en_la_superficie(ogs, schema):
    slope = bridge(ogs, three_strata(water={"table_depth": 0.0}))
    assert {y for _, y in _lines(slope)["napa-detras"]} == {8.0}
    assert not list(schema.iter_errors(slope))
    analyze(ogs, slope)


def test_las_tres_construcciones_dan_el_mismo_talud(ogs):
    """secant_pile, diaphragm y sheet_pile son muros continuos: solo cambia la sección, que el talud no usa."""
    slopes = []
    for construction in ("secant_pile", "diaphragm", "sheet_pile"):
        doc = three_strata(water={"table_depth": 2.5})
        doc["wall"]["construction"] = construction
        if construction != "secant_pile":
            del doc["wall"]["profile_spacing"]
        if construction == "diaphragm":
            del doc["structure"]
        slopes.append(slope_of(doc, P.analyze(doc), shear_capacity=500.0))
    assert slopes[0] == slopes[1] == slopes[2]


def test_un_documento_invalido_se_propaga_como_error_del_prototipo(ogs):
    doc = three_strata()
    doc["ground"]["strata"][0]["cohesion"] = 5.0
    with pytest.raises(B.ModelError, match="cohesion"):
        slope_of(doc, P.analyze(three_strata()))


def test_documentos_aleatorios_dan_taludes_validos_que_el_motor_corre(ogs, schema):
    """Semilla fija (la del bloque, 20261208): 1 a 4 estratos, agua ninguna, agotada, parcial o profunda, 1 a 4 filas."""
    import random
    rng = random.Random(20261208)
    tested = 0
    for _ in range(40):
        h = rng.uniform(5.0, 14.0)
        tops = [0.0] + sorted(rng.uniform(0.8, h * 1.6) for _ in range(rng.randint(0, 3)))
        if any(b - a < 0.4 for a, b in zip(tops, tops[1:])):
            continue
        strata = []
        for i, t in enumerate(tops):
            g = rng.uniform(15.0, 20.0)
            strata.append({"name": f"e{i}", "top_depth": t, "unit_weight": g, "unit_weight_sat": g + rng.uniform(0.5, 3.0),
                           "friction_angle": rng.uniform(26.0, 40.0), "bond_ultimate_transfer": rng.uniform(60.0, 250.0)})
        ground = {"strata": strata, "water": "none"}
        if rng.random() < 0.4:
            ground["surcharge"] = {"pressure": rng.uniform(5.0, 100.0), "coefficient": rng.choice(["ka", "k0", 0.4])}
        water = rng.choice([None, "partial", "exhausted", "deep"])
        if water == "partial":
            zw = rng.uniform(0.3, h * 0.8)
            ground["water"] = {"table_depth": zw, "excavation_depth": rng.uniform(zw, h)}
        elif water == "exhausted":
            ground["water"] = {"table_depth": rng.uniform(0.3, h * 0.8)}
        elif water == "deep":
            ground["water"] = {"table_depth": h + rng.uniform(0.0, 5.0)}
        n = rng.randint(1, 4)
        zs = sorted(rng.uniform(0.5, h - 0.8) for _ in range(n))
        if any(b - a < 0.7 for a, b in zip(zs, zs[1:])):
            continue
        doc = {"format": "opengeoslide-wall", "version": "0.3", "units": "SI", "meta": {"id": f"azar-{tested}", "title": "azar"},
               "wall": {"type": "anchored_wall", "construction": "diaphragm", "height": h}, "ground": ground,
               "anchors": {"rows": [{"depth": z, "inclination": rng.uniform(5.0, 35.0)} for z in zs], "spacing": rng.uniform(1.5, 3.5),
                           "min_cover": 4.5, "tendon": {"type": "strand", "strand_smts": 260.7},
                           "bond": {"ultimate_transfer": rng.uniform(80.0, 300.0), "factor_of_safety": 2.0, "min_length": 4.5,
                                    "max_length": 60.0, "length_step": 0.5},
                           "unbonded": {"min_length": 4.5, "margin": "auto"}}}
        report = P.analyze(doc)
        slope = slope_of(doc, report, allow_infeasible=True, embedment=rng.choice([0.0, 3.0]), search={**COARSE, "n_radius": 5},
                                  methods=("bishop",), slices=30)
        assert not list(schema.iter_errors(slope))
        analyze(ogs, slope)  # corre sin error (puede no converger en un talud degenerado)
        tested += 1
    assert tested >= 15


# ------------------------------------------------------------------------------------------ paso 8: extensión del modelo y materiales ajenos a la 0.3
def _extent(slope):
    xs = [x for r in slope["regions"] for x, _ in r["polygon"]]
    ys = [y for r in slope["regions"] for _, y in r["polygon"]]
    return min(xs), max(xs), min(ys)


def test_la_extension_por_omision_sigue_el_puente_09(ogs):
    """H = 8, sin empotramiento: detrás 3·(H + D) (o el alcance de los anclajes + 5 m), delante 2·(H + D) o 10 m, y bajo el pie lo mayor entre H y 5 m."""
    slope = bridge(ogs, three_strata())
    x_l, x_r, y_b = _extent(slope)
    reach = max(-a["x2"] for a in _anchors(slope))
    assert x_l == -max(24.0, reach + 5.0) and x_r == 16.0 and y_b == -8.0


def test_extent_reemplaza_los_lados_y_el_fondo(ogs, schema):
    doc = three_strata()
    report = wall_report(ogs, doc)
    slope = slope_of(doc, report, extent={"back": 40.0, "front": 12.0, "below": 6.0}, search=COARSE)
    assert _extent(slope) == (-40.0, 12.0, -6.0)
    assert slope["analysis"]["search"]["entry"][0] == -40.0 and slope["analysis"]["search"]["exit"][1] == 12.0
    assert slope["loads"][0]["x1"] == -40.0
    assert not list(schema.iter_errors(slope))
    partial = slope_of(doc, report, extent={"below": 20.0}, search=COARSE)
    assert _extent(partial)[2] == -20.0 and _extent(partial)[:2] == _extent(slope_of(doc, report, search=COARSE))[:2]


@pytest.mark.parametrize("extent, match", [({"back": 5.0}, "alcance"), ({"front": 0.0}, "front"), ({"below": -1.0}, "below"),
                                           ({"arriba": 1.0}, "arriba")])
def test_extent_invalido(ogs, extent, match):
    doc = three_strata()
    with pytest.raises(B.BridgeError, match=match):
        slope_of(doc, wall_report(ogs, doc), extent=extent)


def test_material_overrides_cambia_el_material_de_un_estrato(ogs, schema):
    """Lo que la 0.3 no expresa (c′ ≠ 0, resistencia no drenada, SHANSEP) entra aquí, por estrato (índice o nombre) y lado."""
    doc = three_strata(water={"table_depth": 2.5})
    report = wall_report(ogs, doc)
    shansep = {"model": "shansep", "shansep": {"ratio": 0.25, "exponent": 0.85, "ocr": 1.0}, "cohesion": None, "friction_angle": None}
    slope = slope_of(doc, report, search=COARSE, material_overrides={
        "grava": {"cohesion": 80.0}, 1: {"delante": {"friction_angle": 33.0}}, 0: {"detras": shansep}})
    mats = _by_id(slope)
    assert mats["estrato-3-detras"]["cohesion"] == 80.0 and mats["estrato-3-delante"]["cohesion"] == 80.0
    assert mats["estrato-2-delante"]["friction_angle"] == 33.0 and mats["estrato-2-detras"]["friction_angle"] == 35.0
    assert mats["estrato-1-detras"]["model"] == "shansep" and "cohesion" not in mats["estrato-1-detras"]
    assert "friction_angle" not in mats["estrato-1-detras"]
    assert not list(schema.iter_errors(slope))
    analyze(ogs, slope)


def test_material_overrides_invalido(ogs):
    doc = three_strata()
    report = wall_report(ogs, doc)
    for bad in ({"nube": {"cohesion": 1.0}}, {7: {"cohesion": 1.0}}, {0: 5}, {0: {"detras": 5}}):
        with pytest.raises(B.BridgeError, match="material_overrides"):
            slope_of(doc, report, material_overrides=bad)


# ------------------------------------------------------------------------------------------ D0b2 · paso 2: wall.embedment y wall.shear_capacity (E6 D-1)
# El motor admite `wall.shear_capacity` y `wall.embedment = {method: "given"}` (E7; lo agregó MB3-D1); las pruebas que corren
# `ogs wall` le pasan `B.wall_document(doc)`, que es el documento tal cual.
def given(depth):
    """`wall.embedment` de la 0.3 (E7): el largo del muro bajo el sello, dado y no verificado."""
    return {"method": "given", "depth": depth}


def with_wall(doc, **fields):
    doc = copy.deepcopy(doc)
    doc["wall"].update(fields)
    return doc


def test_wall_document_devuelve_el_documento_tal_cual_y_no_toca_el_original(ogs):
    doc = with_wall(three_strata(), embedment=given(4.0), shear_capacity=750.0)
    doc["ground"]["strata"][0]["undrained_strength"] = 40.0
    frozen = copy.deepcopy(doc)
    out = B.wall_document(doc)
    assert out == doc and out is not doc  # copia superficial: la raíz es nueva, lo demás se comparte
    assert out["wall"]["embedment"] == given(4.0) and out["wall"]["shear_capacity"] == 750.0  # `given` y la capacidad llegan al motor
    assert out["ground"]["strata"][0]["undrained_strength"] == 40.0  # c_u también
    assert list(out["wall"]) == list(doc["wall"])  # el orden de las claves no cambia
    out["meta"] = {"id": "otro"}
    assert doc == frozen  # el original no se modifica
    # ya no hay interruptor: el motor admite los campos del puente
    assert not hasattr(B, "ENGINE_ADMITS_GIVEN")
    # `{method: "none"}`, un número suelto y los documentos que no son objetos pasan igual (el motor los juzga con su mensaje)
    for emb in ({"method": "none"}, 4.0, {"method": "free_earth"}):
        assert B.wall_document(with_wall(three_strata(), embedment=emb))["wall"]["embedment"] == emb
    assert B.wall_document(None) is None and B.wall_document("x") == "x"
    # el informe del muro no depende de los campos del puente, salvo el texto de `embedment_not_checked` con `given` (MB3-E8 D-1)
    with_fields, without = wall_report(ogs, doc), wall_report(ogs, three_strata())
    assert with_fields["warnings"][0]["message"] == (
        "el empotramiento dado (wall.embedment.depth = 4,00 m) no se verifica; el puente al talud lo usa tal cual")
    with_fields["warnings"][0]["message"] = without["warnings"][0]["message"]
    assert with_fields == without


def test_el_empotramiento_sale_del_documento_y_el_parametro_manda(ogs, schema):
    doc = with_wall(three_strata(), shear_capacity=500.0)
    report = wall_report(ogs, doc)
    assert _wall(B.slope_from_wall(doc, report, search=COARSE))["y2"] == 0.0  # sin embedment, 0
    from_doc = B.slope_from_wall(with_wall(doc, embedment=given(4.0)), report, search=COARSE)
    assert _wall(from_doc)["y2"] == -4.0
    assert not list(schema.iter_errors(from_doc))
    explicit = B.slope_from_wall(with_wall(doc, embedment=given(4.0)), report, embedment=2.0, search=COARSE)
    assert _wall(explicit)["y2"] == -2.0  # el parámetro explícito manda sobre el campo
    zero = B.slope_from_wall(with_wall(doc, embedment=given(4.0)), report, embedment=0.0, search=COARSE)
    assert _wall(zero)["y2"] == 0.0  # 0 explícito también manda
    legacy = B.slope_from_wall(with_wall(doc, embedment={"method": "none"}), report, search=COARSE)
    assert _wall(legacy)["y2"] == 0.0  # `{method: "none"}` vale 0
    assert _wall(B.slope_from_wall(with_wall(doc, embedment=given(0.0)), report, search=COARSE))["y2"] == 0.0


def test_la_capacidad_de_corte_sale_del_documento_y_el_parametro_manda(ogs):
    doc = with_wall(three_strata(), shear_capacity=750.0)
    report = wall_report(ogs, doc)
    assert _wall(B.slope_from_wall(doc, report, search=COARSE))["force"] == 750.0
    assert _wall(B.slope_from_wall(doc, report, shear_capacity=320.0, search=COARSE))["force"] == 320.0
    assert _wall(B.slope_from_wall(doc, report, shear_capacity=0, search=COARSE))["force"] == 0.0  # F = 0 de la bisección


def test_sin_capacidad_de_corte_el_puente_no_inventa_una(ogs):
    """El cortante de la viga es una demanda, no una capacidad (E6 D-1/D-3): sin dato, `BridgeError`."""
    doc = three_strata()
    for report in (wall_report(ogs, doc), P.analyze(doc)):
        with pytest.raises(B.BridgeError) as info:
            B.slope_from_wall(doc, report)
        assert str(info.value) == "wall.shear_capacity: falta; calcule el cortante requerido"


@pytest.mark.parametrize("fields, match", [
    ({"embedment": given(-1.0)}, r"wall\.embedment\.depth"), ({"embedment": given(float("inf"))}, r"wall\.embedment\.depth"),
    ({"embedment": given(True)}, r"wall\.embedment\.depth"), ({"embedment": given("mucho")}, r"wall\.embedment\.depth"),
    ({"embedment": {"method": "given"}}, r"wall\.embedment\.depth"),
    ({"embedment": 4.0}, r"wall\.embedment: debe ser un objeto"), ({"embedment": True}, r"wall\.embedment: debe ser un objeto"),
    ({"embedment": "mucho"}, r"wall\.embedment: debe ser un objeto"), ({"embedment": [3.0]}, r"wall\.embedment: debe ser un objeto"),
    ({"embedment": {"method": "free_earth"}}, r"wall\.embedment\.method"),
    ({"shear_capacity": 0.0}, r"wall\.shear_capacity"), ({"shear_capacity": -5.0}, r"wall\.shear_capacity"),
    ({"shear_capacity": float("nan")}, r"wall\.shear_capacity"), ({"shear_capacity": "mucho"}, r"wall\.shear_capacity"),
    ({"shear_capacity": False}, r"wall\.shear_capacity")])
def test_los_campos_del_puente_del_documento_se_validan(ogs, fields, match):
    doc = with_wall(three_strata(), **{"shear_capacity": 500.0, **fields})
    report = wall_report(ogs, three_strata())
    with pytest.raises(B.BridgeError, match=match):
        B.slope_from_wall(doc, report)


def test_required_shear_toma_el_empotramiento_del_documento_y_no_la_capacidad(ogs):
    """F es explícito en cada corrida: `wall.shear_capacity` del documento no pesa; `wall.embedment` sí (y el parámetro manda)."""
    base = three_strata(water={"table_depth": 2.5})
    fast = {"search": COARSE, "methods": ("bishop",)}
    a = B.required_shear(with_wall(base, embedment=given(6.0)), 1.5, ogs, **fast)
    b = B.required_shear(with_wall(base, embedment=given(6.0), shear_capacity=17.0), 1.5, ogs, **fast)
    c = B.required_shear(base, 1.5, ogs, embedment=6.0, **fast)
    d = B.required_shear(with_wall(base, embedment=given(1.0)), 1.5, ogs, embedment=6.0, **fast)
    assert (a["shear"], a["trace"]) == (b["shear"], b["trace"]) == (c["shear"], c["trace"]) == (d["shear"], d["trace"])


# ------------------------------------------------------------------------------------------ D0b2 · paso 3: el agua del lado excavado es la línea por defecto (E6 D-3)
def old_water(slope):
    """El talud con el agua de D0b: toda napa como `water.piezometrics[]` asignada por material, sin línea por defecto.

    Con dos niveles, `napa-delante` (el del lado excavado) va a los materiales de delante; con uno, `napa` a todos. Como una
    línea de material nunca crea agua embalsada (A3), este talud no cuenta el agua sobre el sello: es lo que se compara.
    """
    old = copy.deepcopy(slope)
    water = old["water"]
    default = water.pop("piezometric_line")
    back = water.get("piezometrics") or []
    if back:
        water["piezometrics"] = [*back, {"id": "napa-delante", "line": default}]
        for mat in old["materials"]:
            mat.setdefault("piezometric", "napa-delante")
    else:
        water["piezometrics"] = [{"id": "napa", "line": default}]
        for mat in old["materials"]:
            mat["piezometric"] = "napa"
    return old


BISHOP = {"methods": ("bishop",)}


def test_el_nivel_del_lado_excavado_es_la_linea_por_defecto_y_la_napa_de_atras_va_por_material(ogs, schema):
    slope = bridge(ogs, three_strata(water={"table_depth": 2.5, "excavation_depth": 5.0}))
    water = slope["water"]
    assert {y for _, y in water["piezometric_line"]} == {3.0}  # H − z_e: 3 m de agua sobre el sello
    assert [p["id"] for p in water["piezometrics"]] == ["napa-detras"]
    assert {y for _, y in water["piezometrics"][0]["line"]} == {5.5}  # H − z_w
    back_side = lambda m: m["id"].endswith("-detras")  # noqa: E731
    assert all(m["piezometric"] == "napa-detras" for m in slope["materials"] if back_side(m))
    assert all("piezometric" not in m for m in slope["materials"] if not back_side(m))  # los de delante usan la línea por defecto
    assert not list(schema.iter_errors(slope))
    analyze(ogs, slope)


def test_agua_embalsada_sobre_el_sello_sube_el_fs(ogs):
    """z_e = 5 < H: 3 m de agua sobre el sello empujan el pie del talud hacia dentro: el FS sube frente a no contarla."""
    doc = with_wall(three_strata(water={"table_depth": 2.5, "excavation_depth": 5.0}), embedment=given(6.0))
    slope = bridge(ogs, doc, **BISHOP)
    new, old = fs_min(analyze(ogs, slope)), fs_min(analyze(ogs, old_water(slope)))
    assert new > old + 1e-3, (new, old)


def test_agua_a_igual_nivel_sobre_el_sello_tambien_cuenta(ogs):
    """z_w = z_e = 2,5 < H: una sola línea, la de por defecto, a 5,5 m sobre el sello: el estanque pesa."""
    doc = with_wall(three_strata(water={"table_depth": 2.5, "excavation_depth": 2.5}), embedment=given(6.0))
    slope = bridge(ogs, doc, **BISHOP)
    assert set(slope["water"]) == {"unit_weight", "piezometric_line"}
    assert all("piezometric" not in m for m in slope["materials"]) and len(slope["materials"]) == 3
    new, old = fs_min(analyze(ogs, slope)), fs_min(analyze(ogs, old_water(slope)))
    assert new > old + 1e-3, (new, old)


def test_con_la_excavacion_agotada_el_talud_no_cambia_frente_a_la_version_anterior(ogs):
    """z_e = H (el valor por omisión): la línea de delante es el sello, sin agua sobre él: da el mismo FS que la línea por material."""
    doc = with_wall(three_strata(water={"table_depth": 2.5}), embedment=given(6.0))
    slope = bridge(ogs, doc, **BISHOP)
    assert {y for _, y in slope["water"]["piezometric_line"]} == {0.0}
    new, old = fs_min(analyze(ogs, slope)), fs_min(analyze(ogs, old_water(slope)))
    assert new == pytest.approx(old, rel=1e-9)


# ------------------------------------------------------------------------------------------ D0b2 · paso 4: strength = "undrained" (E6 D-3)
def with_cu(doc, cu=(55.0, 85.0, None)):
    """El documento con `undrained_strength` en los estratos que la tienen (c_u en kPa; `None` = sin dato)."""
    doc = copy.deepcopy(doc)
    for stratum, c in zip(doc["ground"]["strata"], cu):
        if c is not None:
            stratum["undrained_strength"] = c
    return doc


def test_wall_document_conserva_undrained_strength_de_los_estratos(ogs):
    doc = with_cu(three_strata())
    out = B.wall_document(doc)
    assert [s.get("undrained_strength") for s in out["ground"]["strata"]] == [55.0, 85.0, None]  # el motor la admite (D1)
    assert out["ground"]["strata"] == doc["ground"]["strata"]
    assert wall_report(ogs, doc) == wall_report(ogs, three_strata())


def test_por_omision_la_resistencia_es_drenada_aunque_haya_c_u(ogs):
    doc = with_cu(three_strata(water={"table_depth": 2.5}))
    report = wall_report(ogs, doc)
    default = slope_of(doc, report, search=COARSE)
    assert default == slope_of(doc, report, search=COARSE, strength="drained")
    assert default == slope_of(three_strata(water={"table_depth": 2.5}), report, search=COARSE)
    assert {m["model"] for m in default["materials"]} == {"mohr_coulomb"}


@pytest.mark.parametrize("water", [None, {"table_depth": 2.5}, {"table_depth": 2.5, "excavation_depth": 5.0}])
def test_strength_undrained_pasa_los_estratos_con_c_u_al_modelo_undrained_a_ambos_lados(ogs, schema, water):
    doc = with_cu(three_strata(water=water))
    slope = bridge(ogs, doc, strength="undrained")
    mats = slope["materials"]
    by_stratum = lambda n: [m for m in mats if m["id"].startswith(f"estrato-{n}")]  # noqa: E731
    # el relleno (estrato 1) solo existe detrás del muro; la arena y la grava, a los dos lados (un material por lado si la napa los separa)
    assert [len(by_stratum(n)) for n in (1, 2, 3)] == ([1, 2, 2] if water else [1, 1, 1])
    for n, cu in ((1, 55.0), (2, 85.0)):
        for m in by_stratum(n):
            assert m["model"] == "undrained" and m["undrained_strength"] == cu
            assert m.get("cohesion") is None and m.get("friction_angle") is None
    for m in by_stratum(3):  # sin c_u: sigue con φ′
        assert m["model"] == "mohr_coulomb" and m["friction_angle"] == 39.0 and m["cohesion"] == 0.0
    assert not list(schema.iter_errors(slope))
    drained = bridge(ogs, doc)
    assert fs_min(analyze(ogs, slope)) != pytest.approx(fs_min(analyze(ogs, drained)), rel=1e-3)


def test_strength_se_valida(ogs):
    doc = with_cu(three_strata())
    report = wall_report(ogs, doc)
    for bad in ("otra", None, 1, True):
        with pytest.raises(B.BridgeError, match="strength"):
            slope_of(doc, report, strength=bad)
    with pytest.raises(B.BridgeError, match="undrained_strength"):  # pide c_u y ningún estrato la trae
        slope_of(three_strata(), wall_report(ogs, three_strata()), strength="undrained")
    for bad in (0.0, -3.0, float("nan"), "firme", True):
        broken = with_cu(three_strata(), (bad, None, None))
        with pytest.raises(B.BridgeError, match=r"ground\.strata\[0\]\.undrained_strength"):
            slope_of(broken, report, strength="undrained")
        with pytest.raises(B.BridgeError, match=r"undrained_strength"):  # un dato inválido lo es también con la opción drenada
            slope_of(broken, report)


def test_material_overrides_actua_despues_de_strength(ogs, schema):
    doc = with_cu(three_strata())
    slope = bridge(ogs, doc, strength="undrained", material_overrides={0: {"undrained_strength": 40.0}})
    assert _by_id(slope)["estrato-1"]["undrained_strength"] == 40.0 and _by_id(slope)["estrato-2"]["undrained_strength"] == 85.0
    assert not list(schema.iter_errors(slope))


# ------------------------------------------------------------------------------------------ D0b2 · paso 5: required_shear en dos fases (E6 D-4)
# Con el motor falso se prueba la lógica de las fases, rápido y con FS conocidos; con el real, que el resultado es el de la
# bisección con los tres métodos y que cuesta menos.
class FakeEngine:
    """Reemplaza `B.run_ogs` para `ogs analyze`: FS sintético por método en función del cortante F de la `sheet_pile`.

    `curves` es `{método: f(F)}`; `f` devuelve el FS, o `None` si el método no converge. Guarda las llamadas `(F, métodos)`.
    """

    def __init__(self, curves):
        self.curves, self.calls = curves, []

    def __call__(self, ogs_bin, verb, document, timeout=600):
        assert verb == "analyze"
        force = document["reinforcements"][0]["force"]
        names = tuple(document["analysis"]["methods"])
        self.calls.append((force, names))
        results = []
        for name in names:
            fs = self.curves[name](force)
            results.append({"method": name, "fos": fs, "status": "converged" if fs is not None else "not_converged"})
        return {"results": results}


def fake_required_shear(monkeypatch, ogs, curves, target=1.3, **kw):
    engine = FakeEngine(curves)
    monkeypatch.setattr(B, "run_ogs", engine)
    doc = three_strata()
    report = wall_report(ogs, doc)  # el real (antes del reemplazo no: `wall_report` usa `_run`, no `B.run_ogs`)
    return B.required_shear(doc, target, ogs, report=report, **kw), engine


LINEAR = {"bishop": lambda f: 0.5 + f / 100.0, "spencer": lambda f: 0.6 + f / 130.0, "morgenstern_price": lambda f: 0.55 + f / 120.0}
THREE = ("bishop", "spencer", "morgenstern_price")


def test_fase_1_solo_con_bishop_y_fase_2_con_los_tres_en_ese_f(monkeypatch, ogs):
    """Bishop cruza 1,3 en F = 80; Spencer, el menor de los tres, en 91: la fase 2 sigue desde el F de Bishop."""
    res, engine = fake_required_shear(monkeypatch, ogs, LINEAR, search=COARSE)
    phase1 = [c for c in engine.calls if c[1] == ("bishop",)]
    phase2 = [c for c in engine.calls if c[1] == THREE]
    assert len(phase1) + len(phase2) == len(engine.calls) == res["evaluations"]
    assert engine.calls[: len(phase1)] == phase1  # primero todas las de la fase 1
    hi1 = phase1[-1][0]
    assert 80.0 <= hi1 <= 81.0 and phase2[0][0] == hi1  # la fase 2 arranca en el F que cierra la fase 1
    assert res["status"] == "ok" and 91.0 <= res["shear"] <= 92.0 and res["hi"] - res["lo"] <= 1.0
    assert res["fs"] >= 1.3 and res["fs"] == pytest.approx(0.6 + res["shear"] / 130.0)  # Spencer es el menor
    assert [t["phase"] for t in res["trace"]] == [1] * len(phase1) + [2] * len(phase2)
    assert all(set(t["methods"]) == {"bishop"} for t in res["trace"] if t["phase"] == 1)
    assert all(set(t["methods"]) == set(THREE) for t in res["trace"] if t["phase"] == 2)
    assert res["evaluations_by_phase"] == {"phase1": len(phase1), "phase2": len(phase2)}
    assert res["not_converged"] == []


def test_si_bishop_ya_da_el_menor_la_fase_2_es_una_sola_corrida(monkeypatch, ogs):
    curves = {**LINEAR, "spencer": lambda f: 0.7 + f / 80.0, "morgenstern_price": lambda f: 0.6 + f / 70.0}  # Bishop gobierna
    res, engine = fake_required_shear(monkeypatch, ogs, curves, search=COARSE)
    assert res["evaluations_by_phase"]["phase2"] == 1
    assert res["shear"] == [c[0] for c in engine.calls if c[1] == ("bishop",)][-1]  # el cortante de la fase 1


def test_ya_cumple_sin_el_muro_es_already_met_con_las_dos_fases_en_f_0(monkeypatch, ogs):
    flat = {name: (lambda f: 2.0) for name in THREE}
    res, engine = fake_required_shear(monkeypatch, ogs, flat, search=COARSE)
    assert res["status"] == "already_met" and res["shear"] == 0.0 and res["fs"] == 2.0
    assert engine.calls == [(0.0, ("bishop",)), (0.0, THREE)]


def test_si_bishop_cumple_sin_el_muro_pero_otro_metodo_no_la_fase_2_sigue_desde_cero(monkeypatch, ogs):
    curves = {**LINEAR, "bishop": lambda f: 2.0}
    res, engine = fake_required_shear(monkeypatch, ogs, curves, search=COARSE)
    assert engine.calls[:2] == [(0.0, ("bishop",)), (0.0, THREE)]
    assert res["status"] == "ok" and 91.0 <= res["shear"] <= 92.0  # Spencer manda


def test_los_metodos_que_no_convergen_en_el_f_final_se_informan(monkeypatch, ogs):
    curves = {**LINEAR, "spencer": lambda f: None}
    res, _ = fake_required_shear(monkeypatch, ogs, curves, search=COARSE)
    assert res["status"] == "ok" and 90.0 <= res["shear"] <= 91.0  # el menor de los que convergen (M-P) cruza en 90
    assert res["not_converged"] == [{"method": "spencer", "status": "not_converged"}]
    assert res["fs"] == pytest.approx(0.55 + res["shear"] / 120.0)


def test_sin_cota_en_la_fase_1_es_unreachable_con_el_fs_maximo_y_la_traza(monkeypatch, ogs):
    plateau = {**LINEAR, "bishop": lambda f: min(0.5 + f / 100.0, 1.2)}
    res, engine = fake_required_shear(monkeypatch, ogs, plateau, search=COARSE, f_max=1000.0)
    assert res["status"] == "unreachable" and res["shear"] is None and res["fs"] == pytest.approx(1.2)
    assert res["trace"][0]["shear"] == 0.0 and res["trace"][-1]["shear"] == 1000.0
    assert all(t["phase"] == 1 for t in res["trace"]) and all(c[1] == ("bishop",) for c in engine.calls)  # nunca llegó a la fase 2
    assert res["evaluations"] == len(res["trace"])


def test_sin_cota_en_la_fase_2_es_unreachable_con_el_menor_de_los_tres(monkeypatch, ogs):
    plateau = {**LINEAR, "spencer": lambda f: min(0.6 + f / 130.0, 1.25)}
    res, _ = fake_required_shear(monkeypatch, ogs, plateau, search=COARSE, f_max=1000.0)
    assert res["status"] == "unreachable" and res["shear"] is None and res["fs"] == pytest.approx(1.25)
    assert res["trace"][-1]["shear"] == 1000.0 and res["trace"][-1]["phase"] == 2


def test_si_ningun_metodo_converge_es_un_error_del_motor(monkeypatch, ogs):
    dead = {name: (lambda f: None) for name in THREE}
    with pytest.raises(B.BridgeError, match="ningún método convergió"):
        fake_required_shear(monkeypatch, ogs, dead, search=COARSE)


def test_con_un_solo_metodo_no_hay_fase_2(monkeypatch, ogs):
    res, engine = fake_required_shear(monkeypatch, ogs, LINEAR, search=COARSE, methods=("bishop",))
    assert all(c[1] == ("bishop",) for c in engine.calls) and res["evaluations_by_phase"] == {"phase1": len(engine.calls), "phase2": 0}
    assert res["status"] == "ok" and 80.0 <= res["shear"] <= 81.0


# MB3-E8 D-3 (H-P3): si la corrida de la fase 1 no tiene ningún método convergido en un F, ese F se repite con todos los métodos,
# ese FS rige la fase 1, la corrida se cuenta y se traza en la fase 1 y la caché se comparte con la fase 2.
BISHOP_DEAD = {**LINEAR, "bishop": lambda f: None}


def test_si_bishop_no_converge_en_la_fase_1_rige_el_fs_de_los_tres_en_ese_f(monkeypatch, ogs):
    res, engine = fake_required_shear(monkeypatch, ogs, BISHOP_DEAD, search=COARSE)
    assert res["status"] == "ok" and 91.0 <= res["shear"] <= 92.0  # Spencer, el menor de los dos que convergen, cruza en 91
    assert res["fs"] == pytest.approx(0.6 + res["shear"] / 130.0) and res["fs"] >= 1.3
    # cada F de la fase 1 corre Bishop y, como no converge, los tres métodos: las dos llamadas van seguidas y en ese orden
    assert engine.calls[0:2] == [(0.0, ("bishop",)), (0.0, THREE)]
    assert len(engine.calls) == 2 * res["evaluations"]
    assert all(c[1] == ("bishop",) for c in engine.calls[0::2]) and all(c[1] == THREE for c in engine.calls[1::2])
    assert [c[0] for c in engine.calls[0::2]] == [c[0] for c in engine.calls[1::2]]
    # la corrida de los tres es la de la fase 1: se cuenta y se traza ahí, y la fase 2 la toma de la caché (cero corridas)
    assert res["evaluations"] == len(res["trace"]) == res["evaluations_by_phase"]["phase1"] > 0
    assert res["evaluations_by_phase"]["phase2"] == 0
    assert all(t["phase"] == 1 and set(t["methods"]) == {"spencer", "morgenstern_price"} for t in res["trace"])
    assert all(t["not_converged"] == [{"method": "bishop", "status": "not_converged"}] for t in res["trace"])
    assert res["not_converged"] == [{"method": "bishop", "status": "not_converged"}]
    assert res["hi"] == res["shear"] and res["hi"] - res["lo"] <= 1.0
    assert len(set(engine.calls)) == len(engine.calls)  # la caché: ninguna llamada se repite


def test_el_fallback_solo_se_usa_en_los_f_donde_bishop_no_converge(monkeypatch, ogs):
    # Bishop converge desde F = 60: antes de eso rige el FS de los tres; desde ahí, el de Bishop solo (fase 1) y la fase 2 sigue.
    curves = {**LINEAR, "bishop": lambda f: None if f < 60.0 else 0.5 + f / 100.0}
    res, engine = fake_required_shear(monkeypatch, ogs, curves, search=COARSE)
    assert res["status"] == "ok" and 91.0 <= res["shear"] <= 92.0  # Spencer manda en la fase 2, como en LINEAR
    fallback = [t for t in res["trace"] if t["phase"] == 1 and set(t["methods"]) != {"bishop"}]
    assert fallback and all(t["shear"] < 60.0 for t in fallback)
    assert all(set(t["methods"]) == {"bishop"} for t in res["trace"] if t["phase"] == 1 and t["shear"] >= 60.0)
    assert len(set(engine.calls)) == len(engine.calls)


def test_sin_cota_en_la_fase_1_con_el_fallback_informa_los_metodos_que_no_convergieron(monkeypatch, ogs):
    plateau = {**BISHOP_DEAD, "spencer": lambda f: min(0.6 + f / 130.0, 1.25)}
    res, _ = fake_required_shear(monkeypatch, ogs, plateau, search=COARSE, f_max=1000.0)
    assert res["status"] == "unreachable" and res["shear"] is None and res["fs"] == pytest.approx(1.25)
    assert res["trace"][-1]["shear"] == 1000.0 and all(t["phase"] == 1 for t in res["trace"])
    assert res["not_converged"] == [{"method": "bishop", "status": "not_converged"}]


def test_si_en_ese_f_no_converge_ningun_metodo_sigue_siendo_un_error_del_motor(monkeypatch, ogs):
    dead = {name: (lambda f: None) for name in THREE}
    engine = FakeEngine(dead)
    monkeypatch.setattr(B, "run_ogs", engine)
    doc = three_strata()
    report = wall_report(ogs, doc)
    with pytest.raises(B.BridgeError) as exc:
        B.required_shear(doc, 1.3, ogs, report=report, search=COARSE)
    assert str(exc.value) == ("ogs analyze: ningún método convergió: bishop not_converged, spencer not_converged, "
                              "morgenstern_price not_converged")
    assert engine.calls == [(0.0, ("bishop",)), (0.0, THREE)]  # primero Bishop, después los tres en el mismo F, y se detiene


def test_si_methods_es_solo_bishop_y_no_converge_nada_cambia(monkeypatch, ogs):
    engine = FakeEngine({"bishop": lambda f: None, "spencer": lambda f: 2.0, "morgenstern_price": lambda f: 2.0})
    monkeypatch.setattr(B, "run_ogs", engine)
    doc = three_strata()
    report = wall_report(ogs, doc)
    with pytest.raises(B.BridgeError) as exc:
        B.required_shear(doc, 1.3, ogs, report=report, search=COARSE, methods=("bishop",))
    assert str(exc.value) == "ogs analyze: ningún método convergió: bishop not_converged"
    assert engine.calls == [(0.0, ("bishop",))]  # no hay otros métodos a los que recurrir


def naive_required_shear(ogs, doc, target, tol=1.0, start=100.0, **bridge):
    """La bisección de una fase (la de D0b): los tres métodos en cada corrida. Es el oráculo del resultado de las dos fases."""
    report = wall_report(ogs, doc)
    runs = []

    def fs(shear):
        runs.append(shear)
        return fs_min(analyze(ogs, B.slope_from_wall(doc, report, shear_capacity=shear, **bridge)))

    assert fs(0.0) < target
    lo, hi = 0.0, start
    while fs(hi) < target:
        lo, hi = hi, 2.0 * hi
    while hi - lo > tol:
        mid = 0.5 * (lo + hi)
        lo, hi = (lo, mid) if fs(mid) >= target else (mid, hi)
    return hi, len(runs)


@pytest.mark.parametrize("label, doc, target, embedment, bishop_governs", [
    ("FHWA ej. 1", fhwa_one_stratum(), 1.3, 0.0, True),
    ("tres estratos, agua parcial", three_strata(water={"table_depth": 2.5, "excavation_depth": 5.0}), 1.5, 4.0, False)])
def test_las_dos_fases_dan_el_cortante_de_la_biseccion_con_los_tres_metodos(ogs, label, doc, target, embedment, bishop_governs):
    """Mismo resultado que la bisección de una fase con los tres métodos (a `tol`). Si Bishop gobierna, la fase 2 es una sola
    corrida de los tres métodos; si no (aquí Spencer en F ≈ 200), la fase 2 sigue y no cuesta más corridas de los tres que la
    bisección de una fase (más las de Bishop, que son baratas)."""
    kw = {"search": COARSE, "embedment": embedment}
    res = B.required_shear(doc, target, ogs, **kw)
    oracle, naive_runs = naive_required_shear(ogs, doc, target, **kw)
    assert res["status"] == "ok" and abs(res["shear"] - oracle) <= 1.0, (label, res["shear"], oracle)
    # el extremo que se informa cumple con los tres métodos y el de abajo no
    report = wall_report(ogs, doc)
    fs_at = lambda f: fs_min(analyze(ogs, B.slope_from_wall(doc, report, shear_capacity=f, **kw)))  # noqa: E731
    assert fs_at(res["shear"]) >= target and fs_at(res["lo"]) < target
    assert res["fs"] == pytest.approx(fs_at(res["shear"]), rel=1e-12)
    full_runs = res["evaluations_by_phase"]["phase2"]
    assert full_runs == 1 if bishop_governs else 1 < full_runs <= naive_runs, (full_runs, naive_runs)
    assert set(res["trace"][-1]["methods"]) == set(B.METHODS) and res["not_converged"] == []


# ------------------------------------------------------------------------------------------ MB3-D3: de punta a punta con el motor de D1
def basal_clay_doc(cu=60.0):
    """Muro de tres estratos con arcilla bajo el sello (H = 8 m), `basal`, empotramiento dado y capacidad de corte dada.

    Con `basal` el motor exige `undrained_strength` en los estratos que cruza el mecanismo de fondo (aquí la arcilla, que empieza
    en el sello): `wall_document()` no puede quitarlo.
    """
    doc = three_strata()
    doc["ground"]["strata"][2] = {"name": "arcilla", "top_depth": 8.0, "unit_weight": 18.0, "unit_weight_sat": 18.0,
                                  "friction_angle": 25.0, "undrained_strength": cu}
    doc["wall"].update(embedment=given(4.0), shear_capacity=650.0)
    doc["basal"] = {"method": "das_chang", "width": 6.0, "length": 20.0, "firm_depth": 16.0, "condition": "temporary"}
    return doc


def test_ogs_wall_acepta_basal_embedment_given_y_capacidad_y_el_puente_las_usa(ogs, schema):
    doc = basal_clay_doc()
    assert B.wall_document(doc) == doc  # al motor le llega el documento tal cual
    report = wall_report(ogs, doc)
    # el informe trae `basal`, calculado por el motor sobre la arcilla bajo el sello
    assert report["basal"]["method"] == "das_chang" and report["basal"]["ok"] is True
    assert report["basal"]["fs"] >= report["basal"]["fs_min"] and report["basal"]["c_base"] == pytest.approx(60.0)
    assert report["basal"]["mechanism_depth"] > 0.0
    # los campos del puente no cambian las filas del muro: son las del mismo documento sin `basal`, empotramiento ni capacidad
    plain = copy.deepcopy(doc)
    del plain["basal"], plain["wall"]["embedment"], plain["wall"]["shear_capacity"]
    plain_report = wall_report(ogs, plain)
    assert "basal" not in plain_report and report["rows"] == plain_report["rows"]
    # el puente arma el talud con el largo dado bajo el sello (y2 = -4) y la capacidad del documento (fuerza = 650)
    slope = B.slope_from_wall(doc, report, search=COARSE)
    sheet = _wall(slope)
    assert sheet["y1"] == 8.0 and sheet["y2"] == -4.0 and sheet["force"] == 650.0
    assert not list(schema.iter_errors(slope))
    assert all(r["status"] == "converged" for r in analyze(ogs, slope)["results"])
    # los parámetros mandan sobre los campos del documento
    explicit = _wall(B.slope_from_wall(doc, report, embedment=2.0, shear_capacity=320.0, search=COARSE))
    assert explicit["y2"] == -2.0 and explicit["force"] == 320.0


def test_con_basal_el_motor_exige_c_u_en_la_arcilla_bajo_el_sello_y_wall_document_no_lo_quita(ogs):
    doc = basal_clay_doc()
    del doc["ground"]["strata"][2]["undrained_strength"]
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "doc.json"
        path.write_text(json.dumps(B.wall_document(doc)), encoding="utf-8")
        r = subprocess.run([ogs, "wall", str(path)], capture_output=True, text=True, env=_entorno())
    assert r.returncode != 0
    assert "ground.strata[2].undrained_strength: falta" in (r.stderr or r.stdout)
