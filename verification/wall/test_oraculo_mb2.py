"""Pruebas del oráculo público de la Parte 2 (solo biblioteca estándar; se corren con pytest)."""
import hashlib
import importlib.util
import json
import math
import os
import subprocess
import sys
from pathlib import Path

WALL_DIR = Path(__file__).resolve().parent
REPO = WALL_DIR.parents[1]
ORACULO = WALL_DIR / "oraculo_t1.py"
DATA = REPO / "crates" / "ogs-wall" / "tests" / "data"
FIXTURE = DATA / "oraculo_mb2.json"

CLAVES = ("kramer_ejemplo_11_1", "das_tablestaca_en_arena", "sintetico_s2_muro", "sintetico_s3_tablestaca",
          "craig_ejemplo_6_4", "bs8110_ejemplo_3_16", "asdip_ejemplo_2", "sintetico_s3_seco")
HEREDADAS = ("kramer_ejemplo_11_1", "das_tablestaca_en_arena", "sintetico_s2_muro", "sintetico_s3_tablestaca")
# sha256 de json.dumps(bloque, indent=1, ensure_ascii=False) en UTF-8: bloques heredados del oráculo del plan.
SHA256_HEREDADAS = {
    "kramer_ejemplo_11_1": "b2a3286a280d9f59e3e8f57c08fcc57e8222793d9b9c3dc776ef2875d2c68017",
    "das_tablestaca_en_arena": "9e575cdce343b2269520074edecd92bd27e368a722fbf1aecc2bb20198d6549a",
    "sintetico_s2_muro": "740338024d3a73f221b87585502b3f8a292eb5fb169b0fb9cac39e406ba600f0",
    "sintetico_s3_tablestaca": "8f6aa4607e7469638e2379e9eec67d72e80e1cedd73afa4c6f1498c07928a5b4",
}
DOCUMENTOS = {
    "kramer_ejemplo_11_1": "kramer_ejemplo_11_1.ogw.json",
    "das_tablestaca_en_arena": "das_tablestaca.ogw.json",
    "sintetico_s2_muro": "sintetico_s2_muro.ogw.json",
    "sintetico_s3_tablestaca": "sintetico_s3_tablestaca.ogw.json",
    "craig_ejemplo_6_4": "craig_ejemplo_6_4.ogw.json",
    "bs8110_ejemplo_3_16": "bs8110_ejemplo_3_16.ogw.json",
    "asdip_ejemplo_2": "asdip_ejemplo_2.ogw.json",
    "sintetico_s3_seco": "sintetico_s3_seco.ogw.json",
}


def _entorno():
    env = dict(os.environ)
    env.pop("PYTHONPATH", None)
    env.pop("PYTHONHOME", None)
    return env


def _cargar_datos():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def _cargar_oraculo():
    spec = importlib.util.spec_from_file_location("oraculo_t1", ORACULO)
    assert spec is not None and spec.loader is not None
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


# ---------------------------------------------------------------------------- mapeo documento → entradas
def _cerca(a, b):
    """Igualdad numérica con tolerancia relativa 1e-9 (los documentos llevan 15 cifras significativas)."""
    if isinstance(b, dict):
        return isinstance(a, dict) and all(k in a and _cerca(a[k], v) for k, v in b.items())
    if isinstance(b, list):
        return isinstance(a, list) and len(a) == len(b) and all(_cerca(x, y) for x, y in zip(a, b))
    if isinstance(b, (int, float)) and not isinstance(b, bool):
        return isinstance(a, (int, float)) and math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-12)
    return a == b


def _grilla(g):
    """Grilla {from, to, step} de §2.5 del contrato: enteros con 10^d y valores (F + k·P) / 10^d."""
    for d in range(7):
        escala = 10 ** d
        enteros = [round(x * escala) for x in (g["from"], g["to"], g["step"])]
        if all(math.isclose(x * escala, n, abs_tol=1e-9 * max(1.0, abs(x * escala)))
               for x, n in zip((g["from"], g["to"], g["step"]), enteros)):
            f, t, p = enteros
            return [(f + k * p) / escala for k in range((t - f) // p + 1)]
    raise AssertionError(f"grilla sin escala entera: {g}")


def _suelo(s):
    return {"gamma": s["unit_weight"], "phi": s["friction_angle"], "c": s["cohesion"]}


def _friccion(interface, clave_grados, clave_razon, phi):
    """Roce en grados, o razón por el ángulo de fricción del suelo (D15)."""
    if clave_grados in interface:
        return interface[clave_grados]
    return interface[clave_razon] * phi


def _muro_en_voladizo(doc):
    w, g, i = doc["wall"], doc["ground"], doc.get("interface", {})
    stem, base, key = w["stem"], w["base"], w.get("key", {})
    relleno, fundacion = g["backfill"], g["foundation"]
    return {"stem_h": stem["height"], "stem_t": stem["thickness"], "base_t": base["thickness"],
            "toe": base["toe"], "heel": base["heel"], "key_d": key.get("depth", 0.0),
            "key_w": key.get("width", 0.0), "key_offset": key.get("offset", 0.0), "gamma_c": w["unit_weight"],
            "front_cover": g["front_cover"], "relleno": _suelo(relleno), "fundacion": _suelo(fundacion),
            "delta_a": _friccion(i, "wall_friction", "wall_friction_ratio", relleno["friction_angle"]),
            "delta_b": _friccion(i, "base_friction", "base_friction_ratio", fundacion["friction_angle"]),
            "sobrecarga": g.get("surcharge", 0.0)}


def _sismo_muro(doc):
    w, g, i, s = doc["wall"], doc["ground"], doc.get("interface", {}), doc["seismic"]
    relleno = g["backfill"]
    khs = _grilla(s["kh"]) if isinstance(s["kh"], dict) else list(s["kh"])
    return {"H": w["stem"]["height"] + w["base"]["thickness"], "gamma": relleno["unit_weight"],
            "phi": relleno["friction_angle"],
            "delta": _friccion(i, "wall_friction", "wall_friction_ratio", relleno["friction_angle"]),
            "kv": s["kv"], "kh": khs}


def _empuje_sismico(doc):
    w, g, s = doc["wall"], doc["ground"], doc["seismic"]
    kh = s["kh"]
    return {"H": w["height"], "densidad": g["backfill"]["unit_weight"] / 9.81,
            "phi": g["backfill"]["friction_angle"], "delta": doc["interface"]["wall_friction"],
            "kh": kh[0] if len(kh) == 1 else kh, "kv": s["kv"]}


def _tablestaca(doc):
    w, g, d = doc["wall"], doc["ground"], doc["design"]
    s, agua = g["soil"], g["water"]
    retenida = w["retained_height"]
    if agua == "none":
        gw, l1, l2, gsub = None, retenida, 0.0, s["unit_weight"]
    else:
        gw, l1 = agua["unit_weight"], agua["depth"]
        l2 = retenida - l1
        gsub = s["unit_weight_sat"] - gw
    return {"L1": l1, "L2": l2, "gamma": s["unit_weight"], "gamma_sat": s.get("unit_weight_sat"),
            "phi": s["friction_angle"], "gamma_w": gw, "gamma_sub": gsub,
            "fs_pasivo": d["passive_factor_of_safety"]}


MAPEO = {"earth_thrust": _empuje_sismico, "cantilever_retaining": _muro_en_voladizo,
         "cantilever_sheet_pile": _tablestaca}


# ---------------------------------------------------------------------------- pruebas
def test_fixture_reproducible_byte_a_byte(tmp_path):
    salida = tmp_path / "oraculo_mb2.json"
    r = subprocess.run([sys.executable, str(ORACULO), "--out", str(salida)],
                       env=_entorno(), capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    assert salida.read_bytes() == FIXTURE.read_bytes()


def test_fixture_tiene_exactamente_ocho_bloques():
    assert set(_cargar_datos()) == set(CLAVES)


def test_bloques_heredados_sha256_fijos():
    datos = _cargar_datos()
    for clave in HEREDADAS:
        texto = json.dumps(datos[clave], indent=1, ensure_ascii=False)
        assert hashlib.sha256(texto.encode("utf-8")).hexdigest() == SHA256_HEREDADAS[clave], clave


def test_comparaciones_dentro_de_tolerancia():
    datos = _cargar_datos()
    for clave in CLAVES:
        for nombre, v in datos[clave].get("comparacion", {}).items():
            assert abs(v["calculado"] - v["publicado"]) <= v["tolerancia_relativa"] * abs(v["publicado"]), (clave, nombre)


def test_publicados_de_la_parte_2_completos():
    datos = _cargar_datos()
    assert set(datos["craig_ejemplo_6_4"]["comparacion"]) == {
        "V", "M_V", "P_A", "H_total", "M_H", "P_q", "FS_volcamiento", "FS_deslizamiento_sin_pasivo"}
    assert set(datos["bs8110_ejemplo_3_16"]["comparacion"]) == {"FS_deslizamiento_sin_pasivo", "FS_volcamiento"}
    assert set(datos["asdip_ejemplo_2"]["comparacion"]) == {"FS_volcamiento", "FS_deslizamiento_sin_pasivo"}


def test_documentos_coinciden_con_las_entradas_de_su_bloque():
    datos = _cargar_datos()
    for clave, nombre in DOCUMENTOS.items():
        doc = json.loads((DATA / nombre).read_text(encoding="utf-8"))
        assert doc["format"] == "opengeoslide-wall" and doc["version"] == "0.2" and doc["units"] == "SI", nombre
        bloque = datos[clave]
        mapeado = MAPEO[doc["wall"]["type"]](doc)
        for k, v in bloque["entradas"].items():
            assert k in mapeado, f"{nombre}: falta {k} en el documento"
            assert _cerca(mapeado[k], v), f"{nombre}: {k} = {mapeado[k]} frente a {v}"
        if "sismo" in bloque:
            sismo = _sismo_muro(doc)
            for k, v in bloque["sismo"]["entradas"].items():
                assert _cerca(sismo[k], v), f"{nombre}: sismo.{k} = {sismo[k]} frente a {v}"
            assert _cerca(sismo["kh"], [f["kh"] for f in bloque["sismo"]["filas"]]), nombre


def test_extensiones_con_omision_identica_y_sobrecarga():
    o = _cargar_oraculo()
    geo = dict(stem_h=3.6, stem_t=0.4, base_t=0.5, toe=0.8, heel=1.6, key_d=0.4, key_w=0.4, key_offset=0.8,
               gamma_c=24.0, front_cover=0.5)
    fill = {"gamma": 19.0, "phi": 34.0, "c": 0.0}
    found = {"gamma": 19.5, "phi": 30.0, "c": 8.0}
    base = o.cantilever_wall(fill=fill, found=found, **geo)
    assert "PQ_h" not in base["rankine"] and "PQ_v" not in base["coulomb_estados_correspondientes"]
    explicito = o.cantilever_wall(fill=fill, found=found, delta_a=2 / 3 * 34.0, delta_b=2 / 3 * 30.0,
                                  surcharge=0.0, base_adhesion=0.0, **geo)
    assert explicito == base
    con_q = o.cantilever_wall(fill=fill, found=found, surcharge=10.0, **geo)
    assert math.isclose(con_q["rankine"]["PQ_h"], o.rankine_ka(34.0) * 10.0 * base["H"], rel_tol=1e-12)
    assert con_q["rankine"]["PQ_v"] == 0.0
