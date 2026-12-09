"""Pruebas del prototipo MB3-D0a (`mb3_basal_proto.py`): estabilidad de fondo (levantamiento) del muro anclado.

Oráculos publicados (solo cifras y cita; el texto de los libros no entra al repositorio):
  - Das, Principles of Foundation Engineering, 7.ª ed. (SI), ej. 10.3, pp. 523-524, ec. 10.16 (p. 521): FS = 2,86.
  - USS, Steel Sheet Piling Design Manual (1984), cofferdam, problema 1, p. 116: FS = 2,05 (2,045), con el agua del lado
    excavado a igual nivel que la napa; con la excavación agotada el mismo caso da 1,28 (recálculo propio).
  - Caltrans, Trenching and Shoring Manual, cap. 10 (jul. 2025), ej. 10-2, pp. 10-20 y 10-21: FS = 1,54.
  - Das 7.ª ed., tabla 10.4, p. 522 (Chang 2000): 5 de 7 casos (los otros 2, no reproducibles sin T: la tabla no lo da).

Solo biblioteca estándar y pytest.
"""
import copy
import importlib.util
import json
import math
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("mb3_basal_proto", HERE / "mb3_basal_proto.py")
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)

# Conversiones exactas del libro (las de E0-a): ft → m, pcf → kN/m³, psf → kPa, kip/ft → kN/m.
FT, PCF, PSF, KIP_FT = 0.3048, 0.1570874638, 0.04788025898, 14.5939029


# ------------------------------------------------------------------------------------------ documentos
def anchors_neutros():
    """Las filas no están en el libro (son cortes apuntalados): una fila y valores neutros, que `basal` no usa."""
    return {"rows": [{"depth": 1.0}], "inclination": 15.0, "spacing": 2.5,
            "tendon": {"type": "strand", "strand_smts": 260.7},
            "bond": {"ultimate_transfer": 100.0, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 12.0,
                     "length_step": 0.5},
            "unbonded": {"min_length": 4.5, "margin": "auto"}, "min_cover": 4.5}


def arcilla(top, gamma, cu, name="arcilla", sat=None):
    """Estrato de arcilla de la 0.3: c′ = 0 y φ′ = 25° neutros (la 0.3 exige φ′ > 0; `basal` solo usa c_u y γ)."""
    return {"name": name, "top_depth": top, "unit_weight": gamma, "unit_weight_sat": gamma if sat is None else sat,
            "friction_angle": 25.0, "cohesion": 0.0, "undrained_strength": cu}


def documento(h, strata, basal, q=0.0, water="none", cid="basal-prueba"):
    surcharge = {"pressure": q, "coefficient": "ka"} if q else {"pressure": 0.0}
    return {
        "format": "opengeoslide-wall", "version": "0.3", "units": "SI", "meta": {"id": cid, "title": cid},
        "wall": {"type": "anchored_wall", "construction": "sheet_pile", "height": h},
        "ground": {"strata": strata, "water": water, "surcharge": surcharge},
        "anchors": anchors_neutros(), "basal": basal,
    }


def das_103(**cambios):
    """Das ej. 10.3 (p. 523): B = 3 m, L = 20 m, H = 5,5 m, T = 1,5 m, γ = 17 kN/m³, c = 30 kPa, q = 0."""
    basal = {"method": "das_chang", "width": 3.0, "length": 20.0, "firm_depth": 5.5 + 1.5, "condition": "temporary"}
    basal.update(cambios)
    return documento(5.5, [arcilla(0.0, 17.0, 30.0)], basal, cid="das7-ej10.3-fondo-chang")


def fs(doc):
    return B.basal(doc)["basal"]["fs"]


def con_error(doc, ruta, texto):
    with pytest.raises(B.ModelError) as exc:
        B.basal(doc)
    msg = str(exc.value)
    assert msg.startswith(ruta + ": "), msg
    assert texto in msg, msg


# ------------------------------------------------------------------------------------------ Das-Chang
def test_das_ej_10_3_reproduce_2_86():
    r = B.basal(das_103())["basal"]
    assert r["method"] == "das_chang"
    assert abs(r["fs"] - 2.86) <= 0.005  # tolerancia del libro (mitad de la última cifra impresa)
    assert abs(r["fs"] - 2.8607) <= 1e-4  # recálculo de E0-a
    t = r["terms"]
    assert t["b_prime"] == pytest.approx(1.5, abs=1e-12)  # T = 1,5 < B/√2 = 2,12
    assert t["b_double_prime"] == pytest.approx(math.sqrt(2) * 1.5, abs=1e-12)
    assert t["shape_factor"] == pytest.approx(1 + 0.2 * math.sqrt(2) * 1.5 / 20.0, abs=1e-12)
    assert t["bearing"] == pytest.approx(5.14 * 30.0 * t["shape_factor"], abs=1e-9)
    assert t["shear"] == pytest.approx(30.0 * 5.5 / 1.5, abs=1e-9)
    assert t["denominator"] == pytest.approx(17.0 * 5.5, abs=1e-9)
    assert r["firm"]["t"] == pytest.approx(1.5, abs=1e-12) and r["firm"]["governs"] is True
    assert r["sigma_v"] == pytest.approx(93.5, abs=1e-9)


def test_das_sin_estrato_firme_usa_b_sobre_raiz_2():
    d = das_103()
    del d["basal"]["firm_depth"]
    r = B.basal(d)["basal"]
    assert r["terms"]["b_prime"] == pytest.approx(3.0 / math.sqrt(2), abs=1e-12)
    assert r["firm"]["t"] is None and r["firm"]["governs"] is False
    # T ≥ B/√2 da lo mismo que no tener estrato firme (Das: B′ = B/√2 si T > B/√2)
    d2 = das_103(firm_depth=5.5 + 2.5)
    assert fs(d2) == pytest.approx(r["fs"], abs=1e-12)
    assert B.basal(d2)["basal"]["firm"]["governs"] is False


def test_das_el_largo_infinito_es_la_omision_de_length():
    d = das_103()
    del d["basal"]["length"]
    r = B.basal(d)["basal"]
    assert r["terms"]["shape_factor"] == 1.0
    assert r["fs"] < fs(das_103())  # el largo finito suma resistencia (esquinas)


def test_das_incluye_la_sobrecarga_q_en_el_denominador():
    d = das_103()
    sin_q = fs(d)
    d["ground"]["surcharge"] = {"pressure": 150.0, "coefficient": "ka"}
    r = B.basal(d)["basal"]
    assert r["terms"]["denominator"] == pytest.approx(17.0 * 5.5 + 150.0, abs=1e-9)
    assert r["fs"] == pytest.approx(sin_q * 93.5 / (93.5 + 150.0), abs=1e-12)  # el numerador no cambia
    assert r["fs"] < 1.5  # con 150 kPa de edificios la sobrecarga decide (D4)


def test_un_estrato_partido_en_dos_da_el_mismo_fs():
    base = das_103()
    partido = copy.deepcopy(base)
    partido["ground"]["strata"] = [arcilla(0.0, 17.0, 30.0, "a"), arcilla(2.0, 17.0, 30.0, "b"),
                                   arcilla(6.0, 17.0, 30.0, "c")]
    assert fs(partido) == pytest.approx(fs(base), abs=1e-12)


def test_cu_se_promedia_en_la_profundidad_del_mecanismo_y_la_arena_no_resiste_por_cohesion():
    # arena de 0 a 2 m (sin c_u) sobre arcilla blanda (20 kPa) hasta 6,5 m y arcilla firme (40 kPa) bajo 6,5 m.
    # Mecanismo: B′ = T = 1,5 m bajo el sello (5,5 m): 1,0 m a 20 kPa y 0,5 m a 40 kPa.
    d = das_103()
    arena = {"name": "arena", "top_depth": 0.0, "unit_weight": 18.0, "unit_weight_sat": 18.0, "friction_angle": 32.0,
             "cohesion": 0.0}
    d["ground"]["strata"] = [arena, arcilla(2.0, 17.0, 20.0, "blanda"), arcilla(6.5, 17.0, 40.0, "firme")]
    r = B.basal(d)["basal"]
    assert r["c_base"] == pytest.approx((1.0 * 20.0 + 0.5 * 40.0) / 1.5, abs=1e-12)
    assert r["shear_resultant"] == pytest.approx(20.0 * (5.5 - 2.0), abs=1e-12)  # la arena aporta 0 (conservador)
    assert r["sigma_v"] == pytest.approx(18.0 * 2.0 + 17.0 * 3.5, abs=1e-12)


def test_la_napa_usa_el_peso_efectivo_bajo_la_napa():
    d = das_103()
    d["ground"]["strata"][0]["unit_weight_sat"] = 18.5
    d["ground"]["water"] = {"table_depth": 2.0, "excavation_depth": 2.0}
    r = B.basal(d)["basal"]
    assert r["sigma_v"] == pytest.approx(17.0 * 2.0 + (18.5 - 9.81) * 3.5, abs=1e-12)


def test_sigma_v_es_de_tensiones_totales_con_el_contrapeso_del_agua_excavada():
    # MB3-E6 D-2: σv = Σγ·dz (γ sobre la napa, γsat bajo ella) − γw·máx(0, H − z_e)
    h, zw, sat, gw = 5.5, 2.0, 18.5, 9.81
    total = 17.0 * zw + sat * (h - zw)
    for ze in (2.0, 3.5, 5.0, 5.5):
        d = das_103()
        d["ground"]["strata"][0]["unit_weight_sat"] = sat
        d["ground"]["water"] = {"table_depth": zw, "excavation_depth": ze}
        r = B.basal(d)["basal"]
        assert r["sigma_v"] == pytest.approx(total - gw * max(0.0, h - ze), abs=1e-12), ze
        assert r["ns"] == pytest.approx(r["sigma_v"] / 30.0, abs=1e-12)
        assert r["ns_with_surcharge"] == pytest.approx(r["sigma_v"] / 30.0, abs=1e-12)  # q = 0
    # excavación agotada por omisión (z_e = H): sin contrapeso
    d = das_103()
    d["ground"]["strata"][0]["unit_weight_sat"] = sat
    d["ground"]["water"] = {"table_depth": zw}
    assert B.basal(d)["basal"]["sigma_v"] == pytest.approx(total, abs=1e-12)
    # los tres métodos usan el mismo σv neto (agotada: sin contrapeso; a igual nivel: γ′ bajo la napa)
    gwp, sat_u = 62.5 * PCF, 53 * PCF + 62.5 * PCF
    das = das_103()
    das["ground"]["strata"][0]["unit_weight_sat"] = sat
    das["ground"]["water"] = {"table_depth": zw, "excavation_depth": 3.5}
    sv_das = total - 9.81 * (h - 3.5)
    assert B.basal(das)["basal"]["terms"]["denominator"] == pytest.approx(sv_das, abs=1e-12)
    terz = caltrans_102()
    terz["ground"]["strata"][0]["unit_weight_sat"] = sat
    terz["ground"]["water"] = {"table_depth": 3.0, "excavation_depth": 6.0}
    r = B.basal(terz)["basal"]
    sv_t = 120 * PCF * 3.0 + sat * (30 * FT - 3.0) - 9.81 * (30 * FT - 6.0)
    assert r["sigma_v"] == pytest.approx(sv_t, abs=1e-9)
    assert r["terms"]["weight"] == pytest.approx(sv_t * r["terms"]["block_width"], abs=1e-9)
    bj = B.basal(uss_p116_agotado())["basal"]
    assert bj["terms"]["denominator"] == pytest.approx(bj["sigma_v"] + bj["surcharge"], abs=1e-12)
    assert bj["sigma_v"] == pytest.approx((115 * 10 + sat_u / PCF * 28) * PCF * FT, abs=1e-9)


def test_no_hay_fs_total_stress_ni_aviso_de_convencion_del_agua():
    # un solo FS (MB3-E6 D-2): la convención del agua ya no es un contraste aparte
    for doc in (uss_p116(), uss_p116_agotado(), das_103()):
        res = B.basal(doc)
        assert "fs_total_stress" not in res["basal"]
        assert "basal_water_convention_governs" not in codes(res)
    assert "fs_total_stress" not in B.analyze(uss_p116_agotado())["basal"]


# ------------------------------------------------------------------------------------------ validación
def test_sin_bloque_basal_es_un_error():
    d = das_103()
    del d["basal"]
    con_error(d, "basal", "es obligatorio")


def test_basal_debe_ser_un_objeto():
    d = das_103()
    d["basal"] = [d["basal"]]
    con_error(d, "basal", "debe ser un objeto")


def test_campo_desconocido_se_rechaza_con_su_ruta():
    con_error(das_103(profundidad=3.0), "basal.profundidad", "campo desconocido")


def test_method_obligatorio_y_acotado():
    d = das_103()
    del d["basal"]["method"]
    con_error(d, "basal.method", "es obligatorio")
    con_error(das_103(method="chang_2000"), "basal.method", "debe ser")


@pytest.mark.parametrize("valor", [0.0, -1.0, math.inf, True, "3"])
def test_width_debe_ser_positivo(valor):
    con_error(das_103(width=valor), "basal.width", "")


def test_width_obligatorio():
    d = das_103()
    del d["basal"]["width"]
    con_error(d, "basal.width", "")


def test_length_no_puede_ser_menor_que_el_ancho():
    con_error(das_103(length=2.9), "basal.length", "debe ser ≥ basal.width")
    assert fs(das_103(length=3.0)) > 0  # B/L = 1 (cuadrado) es válido
    con_error(das_103(length=0.0), "basal.length", "")


def test_nc_no_se_usa_con_das_chang():
    con_error(das_103(nc=6.0), "basal.nc", "solo se usa con")


def test_firm_depth_debe_estar_bajo_el_sello():
    con_error(das_103(firm_depth=5.5), "basal.firm_depth", "debe ser mayor que wall.height")
    con_error(das_103(firm_depth=3.0), "basal.firm_depth", "debe ser mayor que wall.height")


def test_condition_obligatorio_y_acotado():
    d = das_103()
    del d["basal"]["condition"]
    con_error(d, "basal.condition", "es obligatorio")
    con_error(das_103(condition="provisional"), "basal.condition", "\"permanent\" o \"temporary\"")


def test_falta_undrained_strength_en_el_estrato_del_mecanismo():
    d = das_103()
    del d["ground"]["strata"][0]["undrained_strength"]
    con_error(d, "ground.strata[0].undrained_strength", "falta: el mecanismo de fondo cruza este estrato")


def test_falta_undrained_strength_solo_importa_si_el_mecanismo_cruza_el_estrato():
    # T = 1,5 m: el mecanismo llega a 7,0 m; un estrato desde 7,0 m sin c_u no se cruza.
    d = das_103()
    d["ground"]["strata"].append({"name": "roca", "top_depth": 7.0, "unit_weight": 24.0, "friction_angle": 40.0})
    assert fs(d) == pytest.approx(fs(das_103()), abs=1e-12)
    d["basal"]["firm_depth"] = 5.5 + 2.2  # el mecanismo llega a 5,5 + 2,12 = 7,62 m y cruza la roca
    con_error(d, "ground.strata[1].undrained_strength", "falta")


@pytest.mark.parametrize("valor", [0.0, -5.0, True, "30"])
def test_undrained_strength_debe_ser_positivo(valor):
    d = das_103()
    d["ground"]["strata"][0]["undrained_strength"] = valor
    con_error(d, "ground.strata[0].undrained_strength", "")


def test_napa_exige_unit_weight_sat_en_los_estratos_que_cruza():
    d = das_103()
    del d["ground"]["strata"][0]["unit_weight_sat"]
    d["ground"]["water"] = {"table_depth": 2.0}
    con_error(d, "ground.strata[0].unit_weight_sat", "falta: la napa cruza este estrato dentro de la altura excavada")
    d["ground"]["strata"][0]["unit_weight_sat"] = 9.0
    con_error(d, "ground.strata[0].unit_weight_sat", "debe ser mayor que el peso unitario del agua")


def test_el_documento_debe_ser_un_muro_anclado_0_3():
    d = das_103()
    d["version"] = "0.2"
    with pytest.raises(B.ModelError):
        B.basal(d)


def test_el_informe_es_json_estricto():
    r = B.basal(das_103())
    assert json.loads(json.dumps(r, allow_nan=False)) == r


# ------------------------------------------------------------------------------------------ Terzaghi (Caltrans) y Bjerrum-Eide (USS)
def caltrans_102(**cambios):
    """Caltrans ej. 10-2 (pp. 10-20 y 10-21): H = 30 ft, B = 15 ft, L = 45 ft, q = 300 psf, c = 500 psf, γ = 120 pcf.
    Nc = 7,6 es lectura de la fig. 10-15 (H/B = 2, L/B = 3): dato del libro, no se calcula (por eso no hay `length`)."""
    basal = {"method": "terzaghi", "width": 15 * FT, "nc": 7.6, "condition": "temporary"}
    basal.update(cambios)
    return documento(30 * FT, [arcilla(0.0, 120 * PCF, 500 * PSF)], basal, q=300 * PSF,
                     cid="caltrans-ej10-2-fondo-terzaghi-07B")


def uss_p116(**cambios):
    """USS 1984, cofferdam, problema 1 (pp. 114-116): H = 38 ft, B = 50 ft, γ = 115 pcf, γ′ = 53 pcf, napa a 10 ft,
    q = 300 psf, c = 1000 psf, γw = 62,5 pcf y Nc = 6,0 (lectura de la fig. 61, H/B = 0,76). El libro imprime «58/50»:
    es 38/50 (errata 6 de E0-a, solo de texto). El libro aplica γ′ bajo la napa: es el agua a igual nivel a ambos lados,
    así que el documento lleva `excavation_depth = table_depth` (MB3-E6, D-2). `uss_p116_agotado()` es el mismo caso con
    la excavación agotada."""
    gw = 62.5 * PCF
    basal = {"method": "bjerrum_eide", "width": 50 * FT, "nc": 6.0, "condition": "temporary"}
    basal.update(cambios)
    return documento(38 * FT, [arcilla(0.0, 115 * PCF, 1000 * PSF, sat=53 * PCF + gw)], basal, q=300 * PSF,
                     water={"table_depth": 10 * FT, "excavation_depth": 10 * FT, "unit_weight": gw},
                     cid="uss84-bc1-fondo-estabilidad-nc")



def uss_p116_agotado(**cambios):
    """El caso USS p. 116 con la excavación agotada (`excavation_depth` ausente = H): sin contrapeso del agua."""
    d = uss_p116(**cambios)
    del d["ground"]["water"]["excavation_depth"]
    return d


def test_caltrans_ej_10_2_reproduce_1_54():
    r = B.basal(caltrans_102())["basal"]
    assert r["method"] == "terzaghi"
    assert abs(r["fs"] - 1.54) <= 0.005  # tolerancia del libro
    assert abs(r["fs"] - 1.5376) <= 1e-4  # recálculo de E0-a
    t = r["terms"]
    assert t["block_width"] == pytest.approx(0.7 * 15 * FT, abs=1e-12)
    # cifras intermedias del libro (kip/ft → kN/m), con la tolerancia de cada una
    assert t["weight"] == pytest.approx(37.8 * KIP_FT, abs=0.05 * KIP_FT)
    assert t["surcharge_load"] == pytest.approx(3.15 * KIP_FT, abs=0.005 * KIP_FT)
    assert t["shear_resistance"] == pytest.approx(15.0 * KIP_FT, abs=0.05 * KIP_FT)
    assert t["driving"] == pytest.approx(26.0 * KIP_FT, abs=0.06 * KIP_FT)  # el libro: 26,0 ± 0,05; exacto 25,95 (MB3-E8 H-F-05: ±0,06)
    assert t["resisting"] == pytest.approx(40.0 * KIP_FT, abs=0.15 * KIP_FT)  # el libro escribe «≈ 40,0»; exacto 39,9
    assert t["nc"] == 7.6
    assert t["driving"] == pytest.approx(t["weight"] + t["surcharge_load"] - t["shear_resistance"], abs=1e-9)


def test_terzaghi_con_estrato_firme_cercano_usa_d_en_vez_de_0_7b():
    # Caltrans p. 10-19, pasos 1 a 6: si D ≤ 0,7·B, el bloque mide D (W, q y Qu); S no cambia.
    d = caltrans_102(firm_depth=30 * FT + 6 * FT)  # D = 6 ft < 0,7·B = 10,5 ft
    r = B.basal(d)["basal"]
    dd = 6 * FT
    c, g, q, h = 500 * PSF, 120 * PCF, 300 * PSF, 30 * FT
    assert r["terms"]["block_width"] == pytest.approx(dd, abs=1e-12)
    assert r["fs"] == pytest.approx(c * 7.6 * dd / (g * h * dd + q * dd - c * h), abs=1e-9)
    assert r["firm"]["governs"] is True
    # con D ≥ 0,7·B el estrato firme no gobierna
    r2 = B.basal(caltrans_102(firm_depth=30 * FT + 12 * FT))["basal"]
    assert r2["terms"]["block_width"] == pytest.approx(0.7 * 15 * FT, abs=1e-12) and r2["firm"]["governs"] is False


def test_uss_p116_reproduce_2_05_con_napa_y_q():
    r = B.basal(uss_p116())["basal"]
    assert r["method"] == "bjerrum_eide"
    assert abs(r["fs"] - 2.05) <= 0.006  # tolerancia del libro (el libro redondea 2,045)
    assert abs(r["fs"] - 2.045) <= 1e-3  # recálculo de E0-a (2,0450)
    # agua del lado excavado al nivel de la napa (excavation_depth = table_depth): σv = γ·10 ft + γ′·28 ft (γ′ = 53 pcf)
    # y el término de q = 300 psf
    assert r["sigma_v"] == pytest.approx((115 * 10 + 53 * 28) * PCF * FT, abs=1e-9)
    assert r["terms"]["denominator"] == pytest.approx(r["sigma_v"] + 300 * PSF, abs=1e-12)
    assert r["terms"]["resisting"] == pytest.approx(1000 * PSF * 6.0, abs=1e-12)


def test_uss_sin_la_napa_da_el_fs_con_peso_total():
    d = uss_p116()
    d["ground"]["water"] = "none"
    r = B.basal(d)["basal"]
    assert r["sigma_v"] == pytest.approx(115 * PCF * 38 * FT, abs=1e-9)
    assert r["fs"] == pytest.approx(1000 * PSF * 6.0 / (115 * PCF * 38 * FT + 300 * PSF), abs=1e-12)


def test_sin_corte_de_cohesion_terzaghi_y_bjerrum_coinciden():
    # Arena sobre la arcilla hasta el sello (S = 0): el bloque 0,7·B se simplifica y queda c·Nc/(σv + q).
    arena = {"name": "arena", "top_depth": 0.0, "unit_weight": 18.0, "unit_weight_sat": 18.0, "friction_angle": 32.0}
    mal = {"method": "terzaghi", "width": 6.0, "nc": 6.5, "condition": "temporary"}
    d = documento(5.0, [arena, arcilla(5.0, 17.0, 25.0)], mal, q=20.0)
    f_t = B.basal(d)["basal"]
    assert f_t["shear_resultant"] == 0.0
    d["basal"]["method"] = "bjerrum_eide"
    f_b = B.basal(d)["basal"]
    assert f_b["fs"] == pytest.approx(f_t["fs"], abs=1e-12)
    assert f_b["fs"] == pytest.approx(25.0 * 6.5 / (18.0 * 5.0 + 20.0), abs=1e-12)


def test_terzaghi_sin_empuje_neto_de_levantamiento_no_tiene_fs():
    d = documento(5.0, [arcilla(0.0, 17.0, 100.0)], {"method": "terzaghi", "width": 3.0, "nc": 6.0,
                                                      "condition": "temporary"})
    r = B.basal(d)["basal"]
    assert r["terms"]["driving"] < 0 and r["fs"] is None
    json.dumps(r, allow_nan=False)


def test_nc_es_obligatorio_con_terzaghi_y_bjerrum_eide():
    for method in ("terzaghi", "bjerrum_eide"):
        d = caltrans_102(method=method)
        del d["basal"]["nc"]
        con_error(d, "basal.nc", "es obligatorio")


@pytest.mark.parametrize("valor", [0.0, -6.0, 12.5, True, "6"])
def test_nc_debe_estar_en_el_rango(valor):
    con_error(caltrans_102(nc=valor), "basal.nc", "")


def test_length_solo_se_usa_con_das_chang():
    con_error(caltrans_102(length=45 * FT), "basal.length", "solo se usa con \"das_chang\"")
    con_error(uss_p116(length=100.0), "basal.length", "solo se usa con \"das_chang\"")


def test_method_acepta_los_tres():
    assert B.METHODS == ("das_chang", "terzaghi", "bjerrum_eide")


# ------------------------------------------------------------------------------------------ Ns, FS mínimo, avisos e informe
def codes(res):
    return [w["code"] for w in res["warnings"]]


def test_ns_de_gec4_ap_c_es_5_88_y_avisa():
    # GEC 4, ap. C, p. C-1: γ = 18,8 kN/m³, H = 10 m (5 m + 5 m), S_u = 32 kPa → Ns = 5,88 (> 4).
    doc = documento(10.0, [arcilla(0.0, 18.8, 32.0)], {"method": "bjerrum_eide", "width": 12.0, "nc": 6.0,
                                                      "condition": "temporary"})
    res = B.basal(doc)
    assert abs(res["basal"]["ns"] - 5.88) <= 0.005
    assert "basal_ns_above_4" in codes(res)
    w = next(w for w in res["warnings"] if w["code"] == "basal_ns_above_4")
    assert w["path"] == "basal" and "5,88" in w["message"] and "C-1" in w["message"]


def test_ns_umbral_estricto_en_4():
    # σv = 93,5 kPa: con c_u = 23,375 kPa Ns vale exactamente 4 (no avisa); con 23,3 kPa pasa de 4 (avisa)
    for cu, avisa in ((23.375, False), (23.3, True), (30.0, False)):
        doc = das_103()
        doc["ground"]["strata"][0]["undrained_strength"] = cu
        res = B.basal(doc)
        assert ("basal_ns_above_4" in codes(res)) is avisa, cu
        assert res["basal"]["ns"] == pytest.approx(93.5 / cu, abs=1e-12)


def test_ns_de_uss_con_y_sin_napa_son_los_del_libro():
    # USS p. 114: N₀ = (γ·H + q)/c = 4,67 sin napa y 2,93 con napa a 10 ft y agua a igual nivel (γ′ bajo ella)
    con_napa = B.basal(uss_p116())["basal"]
    assert abs(con_napa["ns_with_surcharge"] - 2.93) <= 0.005
    d = uss_p116()
    d["ground"]["water"] = "none"
    sin_napa = B.basal(d)["basal"]
    assert abs(sin_napa["ns_with_surcharge"] - 4.67) <= 0.005
    assert sin_napa["ns"] == pytest.approx(115 * PCF * 38 * FT / (1000 * PSF), abs=1e-12)  # sin q (GEC 4)


def test_fs_minimo_2_5_permanente_y_1_5_temporal():
    assert B.FS_MIN == {"permanent": 2.5, "temporary": 1.5}
    perm = B.basal(das_103(condition="permanent"))
    assert perm["basal"]["fs_min"] == 2.5 and perm["basal"]["ok"] is True  # 2,86
    temp = B.basal(caltrans_102())
    assert temp["basal"]["fs_min"] == 1.5 and temp["basal"]["ok"] is True  # 1,54
    perm_c = B.basal(caltrans_102(condition="permanent"))
    assert perm_c["basal"]["ok"] is False and "basal_fs_below_minimum" in codes(perm_c)
    w = next(w for w in perm_c["warnings"] if w["code"] == "basal_fs_below_minimum")
    assert w["path"] == "basal" and "1,54" in w["message"] and "2,5" in w["message"] and "p. 107" in w["message"]
    assert "basal_fs_below_minimum" not in codes(temp)


def test_el_fs_igual_al_minimo_cumple():
    # c·Nc/(σv + q) = 25·6/100 = 1,5; en coma flotante sale 1,4999999999999998: la comparación tiene tolerancia 1e-9
    doc = documento(4.0, [arcilla(0.0, 20.0, 25.0)], {"method": "bjerrum_eide", "width": 8.0, "nc": 6.0,
                                                     "condition": "temporary"}, q=20.0)
    r = B.basal(doc)
    assert r["basal"]["fs"] == pytest.approx(1.5, abs=1e-12) and r["basal"]["ok"] is True and "basal_fs_below_minimum" not in codes(r)
    doc["basal"]["condition"] = "permanent"
    assert B.basal(doc)["basal"]["ok"] is False


def _fs_en_el_borde(nc, cu, condition="temporary"):
    """Arcilla de c_u kPa y γ = 18 kN/m³ bajo H = 10 m (σv = 180 kPa, sin agua ni sobrecarga): FS = c_u·Nc/180."""
    doc = documento(10.0, [arcilla(0.0, 18.0, cu)], {"method": "bjerrum_eide", "width": 12.0, "nc": nc,
                                                     "condition": condition})
    r = B.basal(doc)
    w = next((w for w in r["warnings"] if w["code"] == "basal_fs_below_minimum"), None)
    return r["basal"]["fs"], w


def _texto_del_fs(w):
    return w["message"].removeprefix("FS de fondo = ").split(" es menor")[0]


def test_el_fs_en_el_borde_del_minimo_nunca_se_imprime_como_el_minimo():
    # MB3-E8 D-2 (H-F-04): FS = 1,5 − 2,5e-9 está bajo el mínimo por más que TOL (1e-9) y avisa, pero con 2 decimales diría
    # «1,50 es menor que el mínimo 1,5». Si el redondeo llega al mínimo, va el piso a 2 decimales.
    fs, w = _fs_en_el_borde(6.0 - 1e-8, 45.0)
    assert fs == pytest.approx(1.5 - 2.5e-9, abs=1e-12)
    assert _texto_del_fs(w) == "1,49" and "es menor que el mínimo 1,5 de la condición temporal" in w["message"]
    fs, w = _fs_en_el_borde(6.0 - 1e-8, 75.0, "permanent")  # 2,5 − 4,2e-9
    assert 2.5 - 1e-8 < fs < 2.5 - 1e-9
    assert _texto_del_fs(w) == "2,49"
    # 1,4951: bajo 1,5 y redondea a 1,50 → piso 1,49
    assert _texto_del_fs(_fs_en_el_borde(5.9804, 45.0)[1]) == "1,49"


def test_un_fs_fuera_del_borde_mantiene_el_redondeo_normal():
    for nc, cu, esperado in [(5.744, 45.0, "1,44"), (5.9796, 45.0, "1,49"), (4.0, 45.0, "1,00"), (5.0, 35.0, "0,97")]:
        assert _texto_del_fs(_fs_en_el_borde(nc, cu)[1]) == esperado, (nc, cu)
    fs, w = _fs_en_el_borde(5.9, 75.0, "permanent")
    assert fs == pytest.approx(2.458333, abs=1e-6) and _texto_del_fs(w) == "2,46"
    assert _fs_en_el_borde(5.9, 90.0, "permanent")[1] is None


def test_un_fs_dentro_de_la_tolerancia_del_minimo_cumple_sin_aviso():
    fs, w = _fs_en_el_borde(6.0 - 1e-9, 45.0)  # 1,5 − 2,5e-10
    assert fs < 1.5 and w is None


def test_sin_empuje_neto_avisa_y_cumple():
    d = documento(5.0, [arcilla(0.0, 17.0, 100.0)], {"method": "terzaghi", "width": 3.0, "nc": 6.0,
                                                      "condition": "permanent"})
    r = B.basal(d)
    assert r["basal"]["fs"] is None and r["basal"]["ok"] is True
    assert codes(r).count("basal_no_uplift_load") == 1


def test_uss_p116_con_la_excavacion_agotada_da_1_28():
    # MB3-E6 D-2: el mismo caso con z_e = H (sin contrapeso) es el FS de tensiones totales: 1,28, bajo el mínimo temporal
    r = B.basal(uss_p116_agotado())
    sv = (115 * 10 + 115.5 * 28) * PCF * FT
    assert r["basal"]["sigma_v"] == pytest.approx(sv, abs=1e-9)
    assert r["basal"]["fs"] == pytest.approx(1000 * PSF * 6.0 / (sv + 300 * PSF), abs=1e-9)  # recálculo propio
    assert abs(r["basal"]["fs"] - 1.28) <= 0.005
    assert r["basal"]["ok"] is False and "basal_fs_below_minimum" in codes(r)
    # agua al mismo nivel a ambos lados: el caso del libro, 2,045 y sin aviso
    r2 = B.basal(uss_p116())
    assert abs(r2["basal"]["fs"] - 2.045) <= 1e-3 and r2["basal"]["ok"] is True and codes(r2) == []


def test_nc_fuera_del_rango_de_los_graficos_avisa():
    for nc, avisa in ((5.14, False), (9.0, False), (5.0, True), (9.5, True)):
        r = B.basal(caltrans_102(nc=nc))
        assert ("basal_nc_outside_chart" in codes(r)) is avisa, nc
    w = next(w for w in B.basal(caltrans_102(nc=9.5))["warnings"] if w["code"] == "basal_nc_outside_chart")
    assert w["path"] == "basal.nc"


def test_las_arcillas_blandas_sin_avisos_extra_en_das_103():
    assert codes(B.basal(das_103())) == []


def test_assumptions_fijos_por_metodo():
    for doc, cita in ((das_103(), "ec. 10.16"), (caltrans_102(), "10-3-2"), (uss_p116(), "p. 116")):
        a = B.basal(doc)["assumptions"]
        assert any(cita in t for t in a), a
        assert any("tensiones totales" in t and "USS 1984, p. 116" in t and "mismo nivel" in t and
                   "γw·máx(0, H − z_e)" in t for t in a)
        assert not any("fs_total_stress" in t for t in a)
        assert any("GEC 4" in t and "p. 107" in t for t in a)
        assert any("sifonamiento" in t.lower() for t in a)
        assert all(isinstance(t, str) and t for t in a)


def test_analyze_agrega_basal_sin_tocar_los_bloques_de_a():
    doc = das_103()
    sin = copy.deepcopy(doc)
    del sin["basal"]
    base = B.P.analyze(sin)
    rep = B.analyze(doc)
    assert rep["engine"].startswith("mb3_basal_proto") and rep["document_version"] == "0.3"
    for k in ("pressure", "loads", "design", "errors", "options"):
        assert json.dumps(rep[k], sort_keys=True) == json.dumps(base[k], sort_keys=True)
    assert rep["warnings"][:len(base["warnings"])] == base["warnings"]  # los de A, primero y sin cambios
    assert rep["basal"]["fs"] == fs(doc)
    # sin `assumptions` en A (el prototipo A no las emite), el informe lleva solo las de `basal`
    assert rep["assumptions"] == B.basal(doc)["assumptions"]
    # sin bloque `basal`, el informe es el de A (el bloque es opcional en el informe, obligatorio en la función)
    assert "basal" not in B.analyze(sin)


def test_analyze_agrega_las_assumptions_de_basal_a_las_de_a(monkeypatch):
    # MB3-E6 D-2: las `assumptions` de `basal` se agregan a las de A, no las reemplazan. El prototipo A no emite
    # `assumptions` (el motor sí), así que se simula un A que las trae.
    doc = das_103()
    de_a = ["A: regla uno", "A: regla dos"]
    original = B.P.analyze

    def analyze_con_assumptions(d):
        rep = original(d)
        rep["assumptions"] = list(de_a)
        return rep

    monkeypatch.setattr(B.P, "analyze", analyze_con_assumptions)
    rep = B.analyze(doc)
    propias = B.basal(doc)["assumptions"]
    assert rep["assumptions"] == de_a + propias
    assert len(rep["assumptions"]) == 2 + len(propias)
    assert de_a == ["A: regla uno", "A: regla dos"]  # la lista de A no se muta


def test_cli_imprime_el_informe(tmp_path, capsys):
    p = tmp_path / "d.ogw.json"
    p.write_text(json.dumps(das_103()), encoding="utf-8")
    assert B.main([str(p)]) == 0
    out = json.loads(capsys.readouterr().out)
    assert abs(out["basal"]["fs"] - 2.8607) <= 1e-4
    assert B.main([]) == 2


def test_la_tolerancia_del_minimo_no_deja_pasar_un_fs_menor():
    doc = documento(4.0, [arcilla(0.0, 20.0, 24.99)], {"method": "bjerrum_eide", "width": 8.0, "nc": 6.0,
                                                      "condition": "temporary"}, q=20.0)
    r = B.basal(doc)
    assert r["basal"]["fs"] == pytest.approx(1.4994, abs=1e-12) and r["basal"]["ok"] is False
    assert "basal_fs_below_minimum" in codes(r)


# ------------------------------------------------------------------------------------------ Das tabla 10.4 (Chang 2000)
# Das 7.ª ed., tabla 10.4, p. 522: casos de Bjerrum y Eide (1956) con el FS de Chang (2000) por la ec. 10.16.
# (sitio, B (m), B/L, H (m), H/B, γ (kN/m³), c (kPa), q (kPa), FS publicado)
TABLA_10_4 = [
    ("Fornebu, Oslo", 5.0, 1.0, 3.0, 0.60, 17.5, 7.5, 0.0, 1.05),
    ("Drammen, almacén", 4.8, 0.0, 2.4, 0.50, 19.0, 12.0, 15.0, 1.05),
    ("Drammen, alcantarillado", 5.5, 0.69, 3.5, 0.64, 18.0, 10.0, 10.0, 0.92),
    ("Grey Wedels Plass, Oslo", 5.8, 0.72, 4.5, 0.78, 18.0, 14.0, 10.0, 1.07),
    ("Jernbanetorget, Oslo", 8.5, 0.70, 6.3, 0.74, 19.0, 22.0, 0.0, 1.26),
    ("Freia, Oslo", 5.0, 0.0, 5.0, 1.00, 19.0, 16.0, 0.0, 1.10),
    ("Metro de Chicago", 16.0, 0.0, 11.3, 0.70, 19.0, 35.0, 0.0, 1.00),
]
# No reproducibles sin T (la tabla no lo da; MB3-E8 H-F-01): con la ec. 10.16 y T ≥ B/√2 estos 2 casos dan 1,00 y 1,16 frente a 1,05.
# Fornebu reproduce 1,05 con T = 1,77 m; Drammen almacén, con ningún T. La exclusión se mantiene.
NO_REPRODUCIBLES_SIN_T = ("Fornebu, Oslo", "Drammen, almacén")
CASOS_QUE_REPRODUCEN = [r for r in TABLA_10_4 if r[0] not in NO_REPRODUCIBLES_SIN_T]


def doc_tabla(fila):
    """Cada caso como documento 0.3: arcilla profunda (sin `firm_depth`, B′ = B/√2), q de la tabla y largo B/(B/L).
    El libro no trae anclajes (cortes apuntalados): filas neutras de `anchors_neutros`, que `basal` no usa."""
    site, b, b_l, h, _, gamma, c, q, _ = fila
    basal = {"method": "das_chang", "width": b, "condition": "temporary"}
    if b_l > 0.0:
        basal["length"] = b / b_l
    return documento(h, [arcilla(0.0, gamma, c)], basal, q=q, cid="das7-tab10.4-" + site)


def test_la_tabla_10_4_tiene_7_casos_y_5_reproducen():
    assert len(TABLA_10_4) == 7 and len(CASOS_QUE_REPRODUCEN) == 5
    for site, b, _, h, h_b, *_ in TABLA_10_4:
        assert round(h / b, 2) == pytest.approx(h_b, abs=0.011), site  # H/B de la tabla: control de la transcripción


@pytest.mark.parametrize("fila", CASOS_QUE_REPRODUCEN, ids=[r[0] for r in CASOS_QUE_REPRODUCEN])
def test_tabla_10_4_reproduce_a_menos_de_0_8_por_ciento(fila):
    publicado = fila[-1]
    calculado = fs(doc_tabla(fila))
    assert abs(calculado - publicado) <= 0.01  # tolerancia del libro: dos decimales y datos redondeados
    assert abs(calculado - publicado) / publicado <= 0.008  # el peor es Jernbanetorget, 0,76 %


def test_tabla_10_4_los_dos_casos_no_reproducibles_sin_t_se_excluyen():
    # El recálculo de E0-a da 1,0024 y 1,1578 frente a 1,05 y 1,05 (−4,5 % y +10,3 %). T finito subiría el
    # FS (cH/B′ crece), así que T explicaría Fornebu, pero no Drammen almacén (1,16 > 1,05 con cualquier T).
    esperado = {"Fornebu, Oslo": 1.0024, "Drammen, almacén": 1.1578}
    for fila in TABLA_10_4:
        if fila[0] in NO_REPRODUCIBLES_SIN_T:
            calculado = fs(doc_tabla(fila))
            assert calculado == pytest.approx(esperado[fila[0]], abs=1e-4)
            assert abs(calculado - fila[-1]) / fila[-1] > 0.04
    almacen = next(f for f in TABLA_10_4 if f[0] == "Drammen, almacén")
    for t in (0.5, 1.0, 2.0, 3.4, 10.0):  # cualquier estrato firme a T bajo el sello solo sube el FS
        d = doc_tabla(almacen)
        d["basal"]["firm_depth"] = almacen[3] + t
        assert fs(d) >= fs(doc_tabla(almacen)) - 1e-12
        assert fs(d) > 1.05 * 1.04  # ningún T da 1,05 (el mínimo es 1,1578, con T ≥ B′)
    # Fornebu sí: con T = 1,77 m bajo el sello da el 1,05 de la tabla
    fornebu = next(f for f in TABLA_10_4 if f[0] == "Fornebu, Oslo")
    d = doc_tabla(fornebu)
    d["basal"]["firm_depth"] = fornebu[3] + 1.77
    assert abs(fs(d) - 1.05) <= 0.005


def test_los_oraculos_son_documentos_validos_para_el_informe_completo():
    # cada caso pasa también por `analyze` (A a C con las filas neutras): no solo por `basal`
    for doc in (das_103(), caltrans_102(), uss_p116(), *[doc_tabla(f) for f in TABLA_10_4]):
        rep = B.analyze(doc)
        assert rep["basal"]["fs"] is not None and rep["errors"] == []


# ------------------------------------------------------------------------------------------ higiene del repositorio
def test_el_informe_de_la_pista_no_se_versiona_y_no_hay_rutas_del_equipo():
    # MB3-D0a2: el informe de la pista vive fuera del repositorio
    assert not (HERE / "informe_mb3_d0a.md").exists()
    ruta_home = "/ho" + "me/"  # sin rutas absolutas del equipo en ningún archivo del prototipo
    for f in HERE.iterdir():
        if f.is_file() and f.suffix in (".py", ".md", ".json"):
            assert ruta_home not in f.read_text(encoding="utf-8"), f.name


def test_el_readme_describe_las_tensiones_totales_del_fondo():
    # MB3-E6 D-2: un solo FS, σv total neto, USS con agua a igual nivel (2,045) y agotada (1,28)
    readme = (HERE / "README.md").read_text(encoding="utf-8")
    assert "fs_total_stress" not in readme and "basal_water_convention_governs" not in readme
    for texto in ("tensiones totales", "γw·máx(0, H − z_e)", "excavation_depth", "2,045", "1,28", "2,93", "agotada"):
        assert texto in readme, texto
