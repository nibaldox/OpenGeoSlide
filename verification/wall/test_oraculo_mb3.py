"""Pruebas del oráculo de los casos 0.3 (MB3-E9 E-7; solo biblioteca estándar, se corren con pytest).

Fijan que las cifras de `oraculo_mb3.py` son las de las pruebas del motor y las de los demás oráculos, que cada cifra trae su
ruta, su fuente y su página, y que lo recalculable se recalcula.
"""
import importlib.util
import json
import os
import re
import subprocess
import sys
from pathlib import Path

WALL_DIR = Path(__file__).resolve().parent
REPO = WALL_DIR.parents[1]
ORACULO = WALL_DIR / "oraculo_mb3.py"
DATA = REPO / "crates" / "ogs-wall" / "tests" / "data"

SEIS = ("mb3e_fhwa_ejemplo_1", "mb3e_das_ejemplo_9_5", "mb3e_nysdot_gdp11", "mb3e_das_ejemplo_10_3", "mb3e_uss_p116",
        "mb3e_caltrans_ejemplo_10_2")
RUTA = re.compile(r"^[a-z_0-9]+(\[\d+\])*(\.[a-z_0-9]+(\[\d+\])*)*$")
KIP_FT = 14.5939029


def _entorno():
    return {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONHOME")}


def _correr(tmp_path):
    salida = tmp_path / "oraculo_mb3.json"
    r = subprocess.run([sys.executable, str(ORACULO), "--out", str(salida)], env=_entorno(), capture_output=True, text=True)
    return r, salida


def _modulo(nombre):
    spec = importlib.util.spec_from_file_location(nombre, WALL_DIR / f"{nombre}.py")
    assert spec is not None and spec.loader is not None
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


def test_el_oraculo_corre_y_todas_sus_comprobaciones_pasan(tmp_path):
    r, salida = _correr(tmp_path)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "FALLA" not in r.stdout
    assert re.search(r"\n(\d+)/\1 comprobaciones;", r.stdout), r.stdout
    assert list(json.loads(salida.read_text(encoding="utf-8"))) == list(SEIS)


def test_cada_cifra_trae_ruta_fuente_y_pagina(tmp_path):
    _, salida = _correr(tmp_path)
    bloques = json.loads(salida.read_text(encoding="utf-8"))
    for nombre, bloque in bloques.items():
        assert bloque["documento"] == nombre and bloque["fuente"], nombre
        assert re.search(r"pp?\. [A-Z]?-?\d|apéndice A", bloque["fuente"]), nombre
        assert bloque["comparacion"], nombre
        for clave, fila in bloque["comparacion"].items():
            quien = f"{nombre}.{clave}"
            assert RUTA.match(fila["ruta"]), quien
            assert fila["fuente"] and fila["unidad"] is not None, quien
            assert fila["publicado"] > 0 and 0 < fila["tolerancia_relativa"] <= 0.03, quien
            # Todas llevan su página (MB3-E13 H-B1: el FHWA ya no es la excepción: sus cifras están en las páginas A-5 a A-9 del apéndice A).
            assert fila["pagina"] is not None, quien
            assert re.fullmatch(r"pp?\. [A-Z]?-?\d[\d-]*( y \d[\d-]*)?", fila["pagina"]), quien


# Las páginas del apéndice A del GEC 4 (FHWA-IF-99-015) en que está cada cifra del ejemplo 1: la hoja impresa «A-5» a «A-9»; las dos de la figura A-3 van en la A-8.
PAGINAS_FHWA = {"pe": "p. A-5", "ps": "p. A-5", "TH1": "p. A-6", "TH2": "p. A-6", "M1": "p. A-6", "M23": "p. A-6", "R": "p. A-7", "DL1": "p. A-7", "DL2": "p. A-7",
                "Lf1_geom": "p. A-8", "Lf2_geom": "p. A-8", "Lb_req_max": "p. A-9"}


def test_las_cifras_del_fhwa_traen_su_pagina_del_apendice_a(tmp_path):
    _, salida = _correr(tmp_path)
    bloque = json.loads(salida.read_text(encoding="utf-8"))["mb3e_fhwa_ejemplo_1"]
    assert {clave: fila["pagina"] for clave, fila in bloque["comparacion"].items()} == PAGINAS_FHWA
    assert "pp. A-5 a A-9" in bloque["fuente"]
    assert "no indicada" not in json.dumps(bloque, ensure_ascii=False)


def test_las_cifras_del_fhwa_son_las_del_caso_a(tmp_path):
    base = tmp_path / "oraculo_mb.json"
    r = subprocess.run([sys.executable, str(WALL_DIR / "oraculo.py"), "--out", str(base)], env=_entorno(), capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    a = json.loads(base.read_text(encoding="utf-8"))["fhwa_ejemplo_1"]["comparacion"]
    _, salida = _correr(tmp_path)
    nuevo = json.loads(salida.read_text(encoding="utf-8"))["mb3e_fhwa_ejemplo_1"]["comparacion"]
    assert set(nuevo) == {"pe", "ps", "TH1", "TH2", "R", "M1", "M23", "DL1", "DL2", "Lb_req_max", "Lf1_geom", "Lf2_geom"}
    for clave, fila in nuevo.items():
        assert fila["publicado"] == a[clave]["publicado"], clave
        assert fila["tolerancia_relativa"] == a[clave]["tolerancia_relativa"], clave


def test_das_y_nysdot_son_las_cifras_de_mb3a_published(tmp_path):
    _, salida = _correr(tmp_path)
    bloques = json.loads(salida.read_text(encoding="utf-8"))
    pub = json.loads((DATA / "mb3a_published.json").read_text(encoding="utf-8"))["cases"]
    das = {f["field"]: f for f in pub["das7-ej9.5"]["figures"]}
    for clave in ("sigma1", "sigma2"):
        fila = bloques["mb3e_das_ejemplo_9_5"]["comparacion"][clave]
        assert fila["publicado"] == das[clave]["value"] and fila["tolerancia_absoluta"] == das[clave]["tol_abs"], clave
        assert fila["pagina"] == f"p. {das[clave]['page']}", clave
    ny = {f["field"]: f for f in pub["nysdot-gdp11"]["figures"]}
    bloque = bloques["mb3e_nysdot_gdp11"]
    assert bloque["no_comparadas"]["KA"] == pub["nysdot-gdp11"]["inputs"]["ka_of_the_book"]
    for clave, campo in (("p1", "p1_surcharge"), ("p2", "p2_soil_at_dredge")):
        fila = bloque["comparacion"][clave]
        assert fila["publicado"] == ny[campo]["value"] and fila["pagina"] == f"p. {ny[campo]['page']}", clave
        assert fila["tolerancia_relativa"] == pub["nysdot-gdp11"]["tol_rel_rounding_of_ka"], clave


def test_fondo_es_lo_que_miden_las_pruebas_del_motor(tmp_path):
    _, salida = _correr(tmp_path)
    c = json.loads(salida.read_text(encoding="utf-8"))
    das = c["mb3e_das_ejemplo_10_3"]["comparacion"]["fs"]
    assert (das["publicado"], das["tolerancia_absoluta"]) == (2.86, 0.005)
    uss = c["mb3e_uss_p116"]["comparacion"]["fs"]
    assert (uss["publicado"], uss["tolerancia_absoluta"]) == (2.05, 0.006)
    cal = c["mb3e_caltrans_ejemplo_10_2"]["comparacion"]
    assert (cal["fs"]["publicado"], cal["fs"]["tolerancia_absoluta"]) == (1.54, 0.005)
    # E8 D-4 (H-F-05): el empuje Q = 26,0 kip/ft se compara con ±0,06 (media cifra más margen), no con ±0,05.
    assert abs(cal["Q"]["publicado"] - 26.0 * KIP_FT) < 1e-3  # con tres decimales (379,441)
    assert abs(cal["Q"]["tolerancia_absoluta"] - 0.06 * KIP_FT) < 1e-5
    assert cal["Q"]["tolerancia_relativa"] >= cal["Q"]["tolerancia_absoluta"] / cal["Q"]["publicado"]  # nunca más estricta que la absoluta
    for clave, (valor, tol) in {"W": (37.8, 0.05), "qb": (3.15, 0.005), "S": (15.0, 0.05), "resistencia": (40.0, 0.15)}.items():
        assert abs(cal[clave]["publicado"] - valor * KIP_FT) < 1e-3, clave
        assert abs(cal[clave]["tolerancia_absoluta"] - tol * KIP_FT) < 1e-5, clave


def test_la_tolerancia_relativa_es_la_absoluta_sobre_la_publicada_con_seis_cifras_hacia_arriba(tmp_path):
    _, salida = _correr(tmp_path)
    for nombre, bloque in json.loads(salida.read_text(encoding="utf-8")).items():
        for clave, fila in bloque["comparacion"].items():
            if fila["tolerancia_absoluta"] is None:
                continue
            exacta = fila["tolerancia_absoluta"] / fila["publicado"]
            assert exacta <= fila["tolerancia_relativa"] <= exacta * (1 + 1e-5), f"{nombre}.{clave}"
            assert len(f"{fila['tolerancia_relativa']:.6g}".replace(".", "").lstrip("0")) <= 6, f"{nombre}.{clave}"


def test_el_modulo_se_importa_sin_efectos():
    modulo = _modulo("oraculo_mb3")
    assert list(modulo.BLOQUES) == list(SEIS)
    assert all(ok for _, ok in modulo.comprobaciones())
