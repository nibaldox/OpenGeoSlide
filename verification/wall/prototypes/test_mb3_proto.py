"""Pruebas del prototipo MB3-E0b (`mb3_proto.py`): neutralidad frente a `ogs wall`, equilibrio, monotonía y documentos
aleatorios con semilla fija. Solo biblioteca estándar y pytest.

El binario se busca como en las demás pruebas del repositorio: `OGS_BIN` o `target/release/ogs`. Sin él, la prueba de
neutralidad se omite; el resto no lo necesita.
"""
import copy
import importlib.util
import json
import math
import os
import random
import shutil
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
spec = importlib.util.spec_from_file_location("mb3_proto", HERE / "mb3_proto.py")
P = importlib.util.module_from_spec(spec)
spec.loader.exec_module(P)

OGS_BIN = os.environ.get("OGS_BIN", str(ROOT / "target" / "release" / "ogs"))
FHWA = ROOT / "examples" / "fhwa-ejemplo-1.ogw.json"
SEED = 20261208
N_RANDOM = 40


def _entorno():
    env = dict(os.environ)
    env.pop("PYTHONPATH", None)
    env.pop("PYTHONHOME", None)
    return env


def rel(a, b):
    return abs(a - b) / abs(b) if b else abs(a)


# ------------------------------------------------------------------------------------------ documentos
def fhwa_v03():
    """`examples/fhwa-ejemplo-1.ogw.json` reducido a la forma 0.3: un estrato, sin agua y con `coefficient: "ka"`."""
    ex = json.loads(FHWA.read_text(encoding="utf-8"))
    soil, a = ex["ground"]["retained"], ex["anchors"]
    return {
        "format": "opengeoslide-wall", "version": "0.3", "units": "SI",
        "meta": {"id": "fhwa-ejemplo-1-v03", "title": "FHWA ej. 1 reducido a la 0.3"},
        "wall": {"type": "anchored_wall", "construction": "sheet_pile", "height": ex["wall"]["height"],
                 "profile_spacing": a["spacing"]},
        "ground": {"strata": [{"name": "arena", "top_depth": 0.0, "unit_weight": soil["unit_weight"],
                               "unit_weight_sat": soil["unit_weight"], "friction_angle": soil["friction_angle"], "cohesion": 0.0}],
                   "surcharge": {"pressure": ex["ground"]["surcharge"], "coefficient": "ka"}},
        "anchors": {"rows": [{"depth": r["depth"]} for r in a["rows"]], "inclination": a["inclination"], "spacing": a["spacing"],
                    "min_cover": a["min_cover"], "tendon": {"strand_smts": a["tendon"]["strand_smts"]},
                    "bond": {"ultimate_transfer": a["bond"]["ultimate_transfer"], "factor_of_safety": a["bond"]["factor_of_safety"],
                            "min_length": a["bond"]["min_length"], "max_length": a["bond"]["max_length"],
                            "length_step": a["bond"]["length_step"]},
                    "unbonded": a["unbonded"]},
    }


def synthetic():
    """Caso inventado con napa, tres estratos y dos filas (datos propios de la prueba, no de una obra)."""
    return {
        "format": "opengeoslide-wall", "version": "0.3", "units": "SI",
        "wall": {"type": "anchored_wall", "construction": "diaphragm", "height": 8.5, "profile_spacing": 1.2},
        "ground": {"strata": [
            {"name": "relleno", "top_depth": 0.0, "unit_weight": 16.0, "unit_weight_sat": 18.0, "friction_angle": 28.0, "bond_allowed": False},
            {"name": "arena", "top_depth": 3.5, "unit_weight": 18.5, "unit_weight_sat": 20.0, "friction_angle": 35.0, "bond_allowed": True},
            {"name": "arcilla", "top_depth": 12.0, "unit_weight": 17.0, "unit_weight_sat": 17.5, "friction_angle": 24.0, "bond_allowed": False}],
            "water": {"table_depth": 1.5, "excavation_depth": 8.5}, "surcharge": {"pressure": 120.0, "coefficient": "ka"}},
        "anchors": {"rows": [{"depth": 1.2, "inclination": 25.0}, {"depth": 6.0, "inclination": 12.0}], "spacing": 2.2,
                    "plane_phi": "min", "bond": {"ultimate_transfer": 130.0, "factor_of_safety": 2.0, "length_step": 0.5, "start": "auto"},
                    "unbonded": {"min_length": 4.5, "margin": "auto"}},
    }


def random_doc(rng):
    h = rng.uniform(5.0, 14.0)
    while True:
        tops = [0.0] + sorted(rng.uniform(0.6, h * 1.4) for _ in range(rng.randint(0, 3)))
        if all(b - a > 0.4 for a, b in zip(tops, tops[1:])):
            break
    strata = []
    for i, t in enumerate(tops):
        g = rng.uniform(15.0, 20.0)
        strata.append({"name": f"e{i}", "top_depth": t, "unit_weight": g, "unit_weight_sat": g + rng.uniform(0.5, 3.0),
                       "friction_angle": rng.uniform(24.0, 42.0), "cohesion": 0.0, "bond_allowed": rng.random() < 0.7,
                       "bond_ultimate_transfer": rng.uniform(30.0, 250.0)})
    ground = {"strata": strata, "surcharge": {"pressure": rng.choice([0.0, rng.uniform(5.0, 200.0)]),
                                              "coefficient": rng.choice(["ka", "k0", rng.uniform(0.2, 0.6)])}}
    if rng.random() < 0.65:
        zw = rng.uniform(0.3, h * 0.9)
        ground["water"] = {"table_depth": zw, "excavation_depth": rng.uniform(zw, h)}
    n = rng.randint(1, 4)
    while True:
        zs = sorted(rng.uniform(0.5, h - 0.8) for _ in range(n))
        if all(b - a > 0.7 for a, b in zip(zs, zs[1:])):
            break
    by_stratum = rng.random() < 0.3
    rows = []
    for z in zs:
        row = {"depth": z, "inclination": rng.uniform(5.0, 35.0)}
        if rng.random() < 0.4:
            row["spacing"] = rng.uniform(1.5, 3.5)
        rows.append(row)
    bond = {"factor_of_safety": rng.choice([2.0, 2.5]), "start": rng.choice(["plane", "auto"]),
            "min_length": 4.5, "length_step": rng.choice([None, 0.5])}
    if by_stratum:
        bond["by_stratum"] = True
    else:
        bond["ultimate_transfer"] = rng.uniform(60.0, 300.0)
    bond = {k: v for k, v in bond.items() if v is not None}
    return {"format": "opengeoslide-wall", "version": "0.3", "units": "SI",
            "wall": {"type": "anchored_wall", "height": h, "profile_spacing": rng.uniform(0.6, 1.6)},
            "ground": ground,
            "anchors": {"rows": rows, "spacing": rng.uniform(1.5, 3.5), "plane_phi": rng.choice(["toe", "min", 33.0]), "bond": bond,
                        "unbonded": {"min_length": 4.5, "margin": "auto"}}}


# ------------------------------------------------------------------------------------------ neutralidad
@pytest.fixture(scope="module")
def ogs():
    exe = OGS_BIN if os.path.isfile(OGS_BIN) else shutil.which(OGS_BIN)
    if not exe:
        pytest.skip(f"binario ogs no encontrado: {OGS_BIN} (definir OGS_BIN)")
    return exe


def test_neutralidad_fhwa_ejemplo_1_contra_ogs_wall(ogs):
    r = subprocess.run([ogs, "wall", str(FHWA)], capture_output=True, text=True, env=_entorno())
    assert r.returncode == 0, r.stderr
    o = json.loads(r.stdout)
    m = P.analyze(fhwa_v03())
    pr, ld, rows = m["pressure"], m["loads"], m["design"]["rows"]
    pairs = {
        "ka": (pr["k_a_by_stratum"][0], o["pressure"]["ka_retained"]),
        "rankine_resultant": (pr["rankine_resultant"], o["pressure"]["rankine_resultant"]),
        "apparent_resultant": (pr["apparent_resultant"], o["pressure"]["apparent_resultant"]),
        "pe": (pr["pe"], o["pressure"]["pe"]), "ps": (pr["ps"], o["pressure"]["ps"]),
        "za": (pr["breaks"][0], o["pressure"]["breaks"][0]), "zb": (pr["breaks"][1], o["pressure"]["breaks"][1]),
        "th1": (ld["tributary"]["anchors"][0], o["loads"]["th"][0]), "th2": (ld["tributary"]["anchors"][1], o["loads"]["th"][1]),
        "reaction": (ld["tributary"]["seal"], o["loads"]["reaction"]),
        "m1": (ld["moments"]["m1_cantilever"], o["loads"]["m1"]), "m23": (ld["moments"]["pl2_10_envelope"], o["loads"]["m23"]),
        "m_max": (ld["moments"]["m_max_fhwa_tributary"], o["loads"]["m_max"]),
        "cover": (rows[0]["cover"], o["design"]["cover"]),
    }
    for i in (0, 1):
        for mine, theirs in (("design_load", "design_load"), ("vertical_load", "vertical_load"), ("crossing_length", "crossing_length"),
                             ("unbonded_geometric", "unbonded_geometric"), ("unbonded_length", "unbonded_length"),
                             ("bond_required", "bond_required"), ("bond_length", "bond_length"), ("anchor_length", "anchor_length")):
            pairs[f"{mine}[{i}]"] = (rows[i][mine], o["design"][theirs][i])
    malos = {k: (a, b, rel(a, b)) for k, (a, b) in pairs.items() if rel(a, b) > 1e-12}
    assert not malos, malos
    assert [r["strands"] for r in rows] == o["design"]["strands"]
    assert [r["unbonded_governs"] for r in rows] == o["design"]["unbonded_governs"]
    assert m["warnings"] == [] and m["errors"] == []


def test_fhwa_ejemplo_1_dentro_de_la_tolerancia_publicada():
    """Valores de GEC 4 apéndice A, ejemplo 1 (la misma tabla que `oraculo.py`), sin necesitar el binario."""
    m = P.analyze(fhwa_v03())
    pub = {"pe": (m["pressure"]["pe"], 43.6, 0.005), "ps": (m["pressure"]["ps"], 3.2, 0.03),
           "TH1": (m["loads"]["tributary"]["anchors"][0], 168, 0.005), "TH2": (m["loads"]["tributary"]["anchors"][1], 172, 0.005),
           "R": (m["loads"]["tributary"]["seal"], 37, 0.02), "M1": (m["loads"]["moments"]["m1_cantilever"], 76, 0.01),
           "DL1": (m["design"]["rows"][0]["design_load"], 435, 0.005), "DL2": (m["design"]["rows"][1]["design_load"], 445, 0.005)}
    for k, (calc, book, tol) in pub.items():
        assert rel(calc, book) <= tol, (k, calc, book)


# ------------------------------------------------------------------------------------------ equilibrio
def _beam_independent(p, h, zs):
    """Reacciones por doble integración (método de las fuerzas): w = 0 en cada apoyo, ΣF = ∫p y ΣM = ∫p·z.

    Incógnitas: T_1..T_N, R, w₀ y θ₀. Es otra formulación que la de `continuous_beam` (elementos de Hermite).
    """
    sup = zs + [h]
    n = len(sup)
    gauss = ((-math.sqrt(0.6), 5.0 / 9.0), (0.0, 8.0 / 9.0), (math.sqrt(0.6), 5.0 / 9.0))

    def load_term(zj):  # ∫_0^zj (zj − s)·Mp(s) ds, con Mp(s) = ∫_0^s p·(s − ζ) dζ, por tramos (grado ≤ 5)
        cuts = sorted({0.0, zj} | {z for z in p.breaks() if 0.0 < z < zj})
        tot = 0.0
        for a, b in zip(cuts, cuts[1:]):
            for x, w in gauss:
                s = 0.5 * (b - a) * x + 0.5 * (b + a)
                tot += 0.5 * (b - a) * w * (zj - s) * p.moment_about(0.0, s, s)
        return tot

    a_mat, rhs = [], []
    for zj in sup:  # w(z_j) = w0 + θ0·z_j + load_term − Σ_k T_k (z_j − z_k)³/6 = 0
        row = [-(max(zj - zk, 0.0) ** 3) / 6.0 for zk in sup] + [1.0, zj]
        a_mat.append(row)
        rhs.append(-load_term(zj))
    a_mat.append([1.0] * n + [0.0, 0.0])
    rhs.append(p.integral(0.0, h))
    a_mat.append(list(sup) + [0.0, 0.0])
    rhs.append(-p.moment_about(0.0, h, 0.0))
    return P._solve(a_mat, rhs)[:n]


def test_viga_isostatica_con_voladizo_da_la_estatica():
    # p = 10 sobre 6 m, apoyos en z = 2 y z = 6: ΣM respecto de z = 6 da R₁ = 10·6·3/4 = 45 y R₂ = 15.
    p = P.PL([(0.0, 10.0, 6.0, 10.0)])
    assert P.continuous_beam(p, 6.0, [2.0]) == pytest.approx([45.0, 15.0], rel=1e-12)
    # M máximo: en el apoyo, p·2²/2 = 20 (voladizo); positivo entre apoyos, en el cortante nulo z = 2 + 35/10 → 2·… se compara con la estática
    prof = P.moment_profile(p, 6.0, [2.0], [45.0, 15.0])
    assert prof["at_supports"][0] == pytest.approx(-20.0 + 0.0, rel=1e-12) or prof["at_supports"][0] == pytest.approx(20.0, rel=1e-12)
    assert abs(prof["at_supports"][1]) < 1e-12


@pytest.mark.parametrize("doc_fn", [fhwa_v03, synthetic])
def test_viga_coincide_con_la_formulacion_independiente(doc_fn):
    m = P.normalize(doc_fn())
    comps = P.pressure_components(m)
    zs = [r["depth"] for r in m["rows"]]
    fem = P.continuous_beam(comps["total"], m["h"], zs)
    indep = _beam_independent(comps["total"], m["h"], zs)
    for a, b in zip(fem, indep):
        assert abs(a - b) <= 1e-9 * max(1.0, abs(b)), (fem, indep)


def test_viga_los_valores_nodales_no_dependen_de_los_nodos_intermedios():
    m = P.normalize(synthetic())
    comps = P.pressure_components(m)
    zs = [r["depth"] for r in m["rows"]]
    base = P.continuous_beam(comps["total"], m["h"], zs)
    for refine in (1, 3, 8):
        fino = P.continuous_beam(comps["total"], m["h"], zs, refine=refine)
        for a, b in zip(base, fino):
            assert abs(a - b) <= 1e-9 * max(1.0, abs(a)), (refine, base, fino)


def _check_equilibrium(doc, envelope="fhwa_layered"):
    m = P.analyze(doc, envelope)
    h = doc["wall"]["height"]
    zs = [r["depth"] for r in doc["anchors"]["rows"]]
    e = m["pressure"]["resultants"]
    ld = m["loads"]
    p_tot, m_tot = ld["total_resultant"], ld["total_first_moment_about_top"]
    assert rel(e["total"], p_tot) < 1e-12
    scale = max(p_tot, 1.0)
    # viga: ΣR = ∫p y ΣM = 0 respecto de z = 0
    sup = zs + [h]
    r = ld["beam"]["reactions"]
    assert abs(sum(r) - p_tot) <= 1e-9 * scale
    assert abs(sum(a * z for a, z in zip(r, sup)) - m_tot) <= 1e-9 * max(m_tot, 1.0)
    # tributarias y rótula: mismo equilibrio de fuerzas y de momentos
    for name, vec in (("tributary", ld["tributary"]["anchors"] + [ld["tributary"]["seal"]]), ("hinge", ld["hinge"]["anchors"] + [ld["hinge"]["seal"]])):
        assert abs(sum(vec) - p_tot) <= 1e-9 * scale, name
    hinge = ld["hinge"]["anchors"] + [ld["hinge"]["seal"]]
    assert abs(sum(a * z for a, z in zip(hinge, sup)) - m_tot) <= 1e-9 * max(m_tot, 1.0)
    # la rótula tiene M = 0 en el sello y en todos los anclajes salvo el primero
    comps = P.pressure_components(P.normalize(doc), envelope)
    prof = P.moment_profile(comps["total"], h, zs, hinge)
    for v in prof["at_supports"][1:]:
        assert abs(v) <= 1e-9 * max(m_tot, 1.0)
    # M máximo de la viga: por metro y por perfil
    a = doc["wall"]["profile_spacing"]
    assert ld["beam"]["m_max_profile"] == pytest.approx(ld["beam"]["m_max"] * a, rel=1e-15)
    assert ld["moments"]["m_max_profile"]["beam"] == pytest.approx(ld["beam"]["m_max"] * a, rel=1e-15)
    return m


@pytest.mark.parametrize("doc_fn", [fhwa_v03, synthetic])
@pytest.mark.parametrize("envelope", P.ENVELOPES)
def test_equilibrio_de_viga_tributarias_y_rotula(doc_fn, envelope):
    _check_equilibrium(doc_fn(), envelope)


def test_las_componentes_suman_el_total_y_el_agua_es_hidrostatica():
    m = P.analyze(synthetic())
    pr = m["pressure"]
    assert pr["resultants"]["total"] == pytest.approx(pr["resultants"]["earth"] + pr["resultants"]["surcharge"] + pr["resultants"]["water"], rel=1e-14)
    # agua neta: γw·(H − z_w) al sello (excavación agotada), con la constante bajo el sello igual a ese valor
    h, zw = 8.5, 1.5
    assert pr["water_below_subgrade"] == pytest.approx(P.GAMMA_W * (h - zw), rel=1e-14)
    assert pr["resultants"]["water"] == pytest.approx(0.5 * P.GAMMA_W * (h - zw) ** 2, rel=1e-12)
    # K·q con escalón en el contacto de 3,5 m: Ka(28°) arriba, Ka(35°) abajo
    sur = pr["components"]["surcharge"]
    assert sur[0][1] == pytest.approx(P.ka_rankine(28.0) * 120.0, rel=1e-14)
    assert sur[1][1] == pytest.approx(P.ka_rankine(35.0) * 120.0, rel=1e-14)


def test_rankine_efectivo_por_estrato_con_gamma_prima_bajo_la_napa():
    """P_R,i a mano: σ′v crece con γ sobre la napa y con γsat − γw bajo ella; cada estrato aporta con su propio K_A."""
    s1 = 16.0 * 1.5  # σ′ en la napa (z = 1,5 m)
    s2 = s1 + (18.0 - 9.81) * (3.5 - 1.5)  # en el contacto (z = 3,5 m)
    s3 = s2 + (20.0 - 9.81) * (8.5 - 3.5)
    pr_relleno = P.ka_rankine(28.0) * (0.5 * s1 * 1.5 + 0.5 * (s1 + s2) * 2.0)
    pr_arena = P.ka_rankine(35.0) * 0.5 * (s2 + s3) * 5.0
    m = P.analyze(synthetic())["pressure"]
    assert m["rankine_resultant_by_stratum"] == pytest.approx([pr_relleno, pr_arena, 0.0], rel=1e-13)
    assert m["apparent_resultant"] == pytest.approx(1.3 * (pr_relleno + pr_arena), rel=1e-13)


def test_agua_igual_a_los_dos_lados_no_empuja():
    doc = synthetic()
    doc["ground"]["water"] = {"table_depth": 2.0, "excavation_depth": 2.0}
    m = P.analyze(doc)
    assert m["pressure"]["resultants"]["water"] == 0.0 and m["pressure"]["water_below_subgrade"] == 0.0


# ------------------------------------------------------------------------------------------ monotonía
def test_mas_agua_mas_carga():
    totals, waters = [], []
    for zw in (7.0, 5.0, 3.0, 1.5, 0.5):  # napa cada vez más alta
        doc = synthetic()
        doc["ground"]["water"] = {"table_depth": zw, "excavation_depth": 8.5}
        r = P.analyze(doc)["pressure"]["resultants"]
        totals.append(r["total"])
        waters.append(r["water"])
    assert waters == sorted(waters) and totals == sorted(totals)
    seco = synthetic()
    del seco["ground"]["water"]
    assert P.analyze(seco)["pressure"]["resultants"]["total"] < totals[0]
    # bajar el agua del lado excavado (z_e mayor) aumenta el empuje neto
    previos = []
    for ze in (3.0, 5.0, 8.5):
        doc = synthetic()
        doc["ground"]["water"] = {"table_depth": 1.5, "excavation_depth": ze}
        previos.append(P.analyze(doc)["pressure"]["resultants"]["water"])
    assert previos == sorted(previos) and previos[0] < previos[-1]


def test_k0_mayor_o_igual_que_ka_y_el_numero_se_respeta():
    res = {}
    for k in ("ka", "k0", 0.5):
        doc = synthetic()
        doc["ground"]["surcharge"]["coefficient"] = k
        res[k] = P.analyze(doc)
    assert res["k0"]["pressure"]["resultants"]["surcharge"] >= res["ka"]["pressure"]["resultants"]["surcharge"]
    assert all(k0 >= ka for k0, ka in zip(res["k0"]["pressure"]["k_surcharge_by_stratum"], res["ka"]["pressure"]["k_surcharge_by_stratum"]))
    assert res["k0"]["loads"]["tributary"]["anchors"][0] > res["ka"]["loads"]["tributary"]["anchors"][0]
    assert res[0.5]["pressure"]["k_surcharge_by_stratum"] == [0.5, 0.5, 0.5]


def test_inclinacion_largo_libre_carga_y_profundidad_del_bulbo():
    """Con α + θ < 90°: más θ acorta el largo libre geométrico (sen(α + θ) crece) y sube DL = T·s/cos θ y la profundidad del bulbo.

    El brief propone «más θ, más largo libre»: no es así con la geometría de FHWA §5.3.2, y `ogs wall` coincide con esto
    (FHWA ej. 1: Lf₁ = 5,88 m con 10°, 5,74 m con 15°).
    """
    prev, prev_start, z = None, None, 1.2
    for th in (5.0, 10.0, 15.0, 20.0, 25.0):
        doc = synthetic()
        doc["anchors"]["bond"]["start"] = "plane"
        doc["anchors"]["rows"][0]["inclination"] = th
        row = P.analyze(doc)["design"]["rows"][0]
        assert th + 45.0 + 28.0 / 2 < 90.0
        if prev:
            assert row["unbonded_geometric"] < prev["unbonded_geometric"]
            assert row["design_load"] > prev["design_load"]
            assert z + row["unbonded_geometric"] * math.sin(math.radians(th)) > prev_start  # profundidad del plano + χ
        prev, prev_start = row, z + row["unbonded_geometric"] * math.sin(math.radians(th))


def test_mas_carga_mas_bulbo():
    doc = synthetic()
    lb = []
    for q in (0.0, 60.0, 120.0, 240.0):
        doc["ground"]["surcharge"]["pressure"] = q
        lb.append(P.analyze(doc)["design"]["rows"][0]["bond_required"])
    assert lb == sorted(lb) and lb[0] < lb[-1]


# ------------------------------------------------------------------------------------------ decisiones y avisos
def test_decision_1_coeficiente_obligatorio_o_ka_por_omision_con_aviso():
    doc = synthetic()
    del doc["ground"]["surcharge"]["coefficient"]
    with pytest.raises(P.ModelError, match="ground.surcharge.coefficient"):
        P.analyze(doc)
    m = P.analyze(doc, surcharge_default="ka")
    assert m["warnings"][0]["code"] == "surcharge_coefficient_defaulted"
    doc["ground"]["surcharge"]["coefficient"] = "ka"
    assert m["pressure"]["resultants"] == P.analyze(doc)["pressure"]["resultants"]


def test_decision_2_con_un_estrato_sin_agua_las_tres_envolventes_coinciden():
    doc = fhwa_v03()
    ref = P.analyze(doc)["pressure"]
    for env in ("terzaghi_peck", "averaged"):
        assert rel(P.analyze(doc, env)["pressure"]["apparent_resultant"], ref["apparent_resultant"]) < 1e-14


def test_decision_2_con_estratos_las_envolventes_difieren_y_terzaghi_peck_es_la_mas_conservadora_en_phi():
    res = {env: P.analyze(synthetic(), env)["pressure"]["apparent_resultant"] for env in P.ENVELOPES}
    assert len({round(v, 6) for v in res.values()}) == 3
    assert res["terzaghi_peck"] > res["averaged"]  # φ′ mínimo > φ′ medio ⇒ K_A mayor, mismo γ′ medio


def test_avisos_bond_in_weak_stratum_y_continuous_beam_uplift():
    doc = synthetic()
    doc["anchors"]["bond"]["start"] = "plane"
    doc["anchors"]["min_cover"] = 0.0  # sin recubrimiento mínimo, el bulbo de 10° queda en el relleno
    doc["anchors"]["rows"][0]["inclination"] = 10.0
    m = P.analyze(doc)
    codes = [w["code"] for w in m["warnings"]]
    assert "bond_in_weak_stratum" in codes  # el bulbo de la fila 1 empieza en el relleno
    assert m["design"]["rows"][0]["bulb"]["weak_length"] > 0
    # con start = auto el bulbo se corre a la arena y el aviso desaparece de la fila 1
    doc["anchors"]["bond"]["start"] = "auto"
    m2 = P.analyze(doc)
    assert m2["design"]["rows"][0]["bulb"]["segments"][0]["bond_allowed"] is True
    assert m2["design"]["rows"][0]["unbonded_governs"] == "bond_stratum"
    assert all(w["path"] != "anchors.rows[0]" for w in m2["warnings"] if w["code"] == "bond_in_weak_stratum")
    # con la fila inferior a 7,0 m (último tramo de 1,5 m) el apoyo del sello sale traccionado y la viga lo avisa; las
    # cargas de diseño siguen siendo las tributarias
    doc["anchors"]["rows"][1]["depth"] = 7.0
    m = P.analyze(doc)
    assert m["loads"]["beam"]["reactions"][-1] < 0
    assert "continuous_beam_uplift" in [w["code"] for w in m["warnings"]]
    assert m["design"]["rows"][1]["design_load"] == pytest.approx(
        m["loads"]["tributary"]["anchors"][1] * 2.2 / math.cos(math.radians(12.0)), rel=1e-14)
    base = P.analyze(synthetic())  # con la fila a 6,0 m el sello queda comprimido y no hay aviso
    assert base["loads"]["beam"]["reactions"][-1] > 0
    assert "continuous_beam_uplift" not in [w["code"] for w in base["warnings"]]


AVISO_INCLINACION = "anchor_inclination_below_practice"


def _texto_inclinacion(fila, theta_txt):
    return (f"fila {fila}: θ = {theta_txt}° está por debajo de la práctica habitual (10° a 45°; GEC 4 recomienda 15° a 30° "
            "para la inyección): con un anclaje casi horizontal el recubrimiento exige tramos libres muy largos")


def _avisos_inclinacion(report):
    return [w for w in report["warnings"] if w["code"] == AVISO_INCLINACION]


def test_aviso_de_inclinacion_con_theta_propio_usa_la_ruta_de_la_fila():
    # MB3-E9 E-8: θ < 10° en la fila → un aviso por fila, con la ruta del campo de donde sale θ.
    doc = synthetic()
    doc["anchors"]["rows"][0]["inclination"] = 9.9
    avisos = _avisos_inclinacion(P.analyze(doc))
    assert avisos == [{"code": AVISO_INCLINACION, "path": "anchors.rows[0].inclination",
                       "message": _texto_inclinacion(1, "9,9")}]


def test_aviso_de_inclinacion_con_theta_comun_usa_anchors_inclination_y_sale_por_fila():
    doc = synthetic()
    for r in doc["anchors"]["rows"]:
        del r["inclination"]
    doc["anchors"]["inclination"] = 9.9
    avisos = _avisos_inclinacion(P.analyze(doc))
    assert [(w["path"], w["message"]) for w in avisos] == [
        ("anchors.inclination", _texto_inclinacion(1, "9,9")), ("anchors.inclination", _texto_inclinacion(2, "9,9"))]
    # una fila con θ propio y otra con el común: cada una con su ruta
    doc["anchors"]["rows"][1]["inclination"] = 5.0
    avisos = _avisos_inclinacion(P.analyze(doc))
    assert [(w["path"], w["message"]) for w in avisos] == [
        ("anchors.inclination", _texto_inclinacion(1, "9,9")), ("anchors.rows[1].inclination", _texto_inclinacion(2, "5,0"))]


def test_aviso_de_inclinacion_en_el_borde_de_10_grados():
    doc = synthetic()
    doc["anchors"]["rows"][0]["inclination"] = 10.0
    doc["anchors"]["rows"][1]["inclination"] = 10.0
    assert _avisos_inclinacion(P.analyze(doc)) == []
    doc["anchors"]["rows"][0]["inclination"] = 10.0 - 1e-9
    avisos = _avisos_inclinacion(P.analyze(doc))
    assert [w["message"] for w in avisos] == [_texto_inclinacion(1, "10,0")]  # el texto redondea; el umbral no
    doc["anchors"]["rows"][0]["inclination"] = 45.0
    assert _avisos_inclinacion(P.analyze(doc)) == []


def test_aviso_de_inclinacion_con_theta_cero_y_la_factibilidad_no_cambia():
    doc = synthetic()
    doc["anchors"]["min_cover"] = 0.0
    doc["anchors"]["rows"][0]["inclination"] = 0.0
    rep = P.analyze(doc)
    assert [w["message"] for w in _avisos_inclinacion(rep)] == [_texto_inclinacion(1, "0,0")]
    assert rep["design"]["rows"][0]["feasible"] is True and rep["design"]["rows"][0]["reasons"] == []
    # con un recubrimiento inalcanzable la fila es inviable por su razón de siempre, y el aviso sale igual
    doc["anchors"]["min_cover"] = 4.5
    rep = P.analyze(doc)
    assert rep["design"]["rows"][0]["reasons"] == ["cover_below_min"] and not rep["design"]["rows"][0]["feasible"]
    assert len(_avisos_inclinacion(rep)) == 1
    # la fila con θ ≥ 10° queda como era
    ok = P.analyze(synthetic())
    assert _avisos_inclinacion(ok) == [] and all(r["feasible"] for r in ok["design"]["rows"])


def test_aviso_de_inclinacion_no_cambia_nada_mas_y_va_tras_el_de_estrato_debil_de_su_fila():
    doc = synthetic()
    doc["anchors"]["bond"]["start"] = "plane"
    doc["anchors"]["min_cover"] = 0.0
    base = P.analyze(doc)
    doc["anchors"]["rows"][0]["inclination"] = 9.9  # con 9,9° el bulbo aún pasa en parte por el relleno
    rep = P.analyze(doc)
    assert "bond_in_weak_stratum" in [w["code"] for w in rep["warnings"]]
    filas = [(w["code"], w["path"]) for w in rep["warnings"] if w["code"] in ("bond_in_weak_stratum", AVISO_INCLINACION)]
    assert filas.index(("bond_in_weak_stratum", "anchors.rows[0]")) + 1 == filas.index((AVISO_INCLINACION, "anchors.rows[0].inclination"))
    # fuera del aviso nuevo, los avisos de la fila 2 y el resto del informe siguen su cálculo
    assert [w for w in rep["warnings"] if w["code"] != AVISO_INCLINACION and w["path"].startswith("anchors.rows[1]")] == \
        [w for w in base["warnings"] if w["path"].startswith("anchors.rows[1]")]
    assert rep["design"]["rows"][1] == base["design"]["rows"][1]


def test_error_si_ningun_estrato_admite_el_bulbo():
    doc = synthetic()
    for s in doc["ground"]["strata"]:
        s["bond_allowed"] = False
    assert [e["code"] for e in P.analyze(doc)["errors"]] and "bulb_without_allowed_stratum" in [e["code"] for e in P.analyze(doc)["errors"]]


def test_by_stratum_acumula_la_adherencia_a_lo_largo_del_anclaje():
    doc = synthetic()
    doc["anchors"]["bond"].pop("ultimate_transfer")
    doc["anchors"]["bond"]["by_stratum"] = True
    doc["anchors"]["bond"]["start"] = "plane"
    doc["anchors"]["bond"]["length_step"] = 0.25
    for s, q in zip(doc["ground"]["strata"], (40.0, 150.0, 60.0)):
        s["bond_ultimate_transfer"] = q
    m = P.analyze(doc)
    for row in m["design"]["rows"]:
        cap = sum(g["q_u"] * g["length"] for g in row["bulb"]["segments"])
        assert cap >= row["design_load"] * 2.0 - 1e-9  # la longitud adoptada alcanza la carga con FS
        assert sum(g["length"] for g in row["bulb"]["segments"]) == pytest.approx(row["bond_length"], rel=1e-12)


# ------------------------------------------------------------------------------------------ documentos aleatorios
def test_documentos_aleatorios_con_semilla_fija_no_rompen_los_invariantes():
    rng = random.Random(SEED)
    n_ok = 0
    for k in range(N_RANDOM):
        doc = random_doc(rng)
        h = doc["wall"]["height"]
        for env in P.ENVELOPES:
            m = _check_equilibrium(doc, env)
            sup_depths = [r["depth"] for r in doc["anchors"]["rows"]]
            assert len(m["design"]["rows"]) == len(sup_depths)
            assert all(r >= -1e-9 for r in m["loads"]["tributary"]["anchors"]), (k, env)  # presiones ≥ 0 ⇒ cargas ≥ 0
            for i, row in enumerate(m["design"]["rows"]):
                assert row["unbonded_length"] >= row["unbonded_geometric"] - 1e-12 or row["unbonded_governs"] != "geometry"
                assert row["unbonded_length"] >= 4.5 - 1e-12
                assert row["bond_length"] >= row["bond_required"] - 1e-12 and row["bond_length"] >= 4.5 - 1e-12
                assert row["anchor_length"] == pytest.approx(row["unbonded_length"] + row["bond_length"], rel=1e-14)
                segs = row["bulb"]["segments"]
                assert sum(g["length"] for g in segs) == pytest.approx(row["bond_length"], rel=1e-9)
                assert row["bulb"]["z_end"] >= row["bulb"]["z_start"]
                weak = sum(g["length"] for g in segs if not g["bond_allowed"])
                assert (weak > 1e-9) == any(w["code"] == "bond_in_weak_stratum" and w["path"] == f"anchors.rows[{i}]" for w in m["warnings"]) \
                    or not any(g["bond_allowed"] for g in segs)
            assert m["loads"]["beam"]["uplift"] == any(w["code"] == "continuous_beam_uplift" for w in m["warnings"])
        # K0 ≥ Ka sobre el mismo documento, y el agua nunca resta carga total frente al caso seco
        d_ka, d_k0 = copy.deepcopy(doc), copy.deepcopy(doc)
        d_ka["ground"]["surcharge"]["coefficient"], d_k0["ground"]["surcharge"]["coefficient"] = "ka", "k0"
        r_ka, r_k0 = P.analyze(d_ka), P.analyze(d_k0)
        assert r_k0["pressure"]["resultants"]["surcharge"] >= r_ka["pressure"]["resultants"]["surcharge"] - 1e-12
        if "water" in doc["ground"]:
            # con la excavación agotada (z_e = H) el agua no resta carga total frente al caso seco (γsat ≥ γ y 1,3·K_A < 1);
            # con z_e < H no vale: la tensión efectiva baja y el agua neta es menor.
            agotada, seco = copy.deepcopy(doc), copy.deepcopy(doc)
            agotada["ground"]["water"]["excavation_depth"] = h
            del seco["ground"]["water"]
            assert P.analyze(agotada)["pressure"]["resultants"]["total"] >= P.analyze(seco)["pressure"]["resultants"]["total"] - 1e-9
        n_ok += 1
    assert n_ok == N_RANDOM >= 20


def test_viga_aleatoria_coincide_con_la_formulacion_independiente():
    rng = random.Random(SEED + 1)
    for _ in range(25):
        doc = random_doc(rng)
        m = P.normalize(doc)
        comps = P.pressure_components(m)
        zs = [r["depth"] for r in m["rows"]]
        fem = P.continuous_beam(comps["total"], m["h"], zs)
        indep = _beam_independent(comps["total"], m["h"], zs)
        for a, b in zip(fem, indep):
            assert abs(a - b) <= 1e-8 * max(1.0, abs(b)), (fem, indep)


def test_la_semilla_fija_reproduce_los_mismos_documentos():
    a = [random_doc(random.Random(SEED)) for _ in range(2)]
    assert a[0] == a[1]
    assert json.dumps(a[0], sort_keys=True) != json.dumps(random_doc(random.Random(SEED + 2)), sort_keys=True)


def test_documento_invalido_nombra_el_campo():
    doc = synthetic()
    doc["ground"]["strata"][1]["top_depth"] = 0.0
    with pytest.raises(P.ModelError, match=r"ground\.strata\[1\]\.top_depth"):
        P.analyze(doc)
    doc = synthetic()
    doc["anchors"]["rows"][1]["depth"] = 9.0
    with pytest.raises(P.ModelError, match=r"anchors\.rows\[1\]\.depth"):
        P.analyze(doc)
    doc = synthetic()
    doc["ground"]["water"]["excavation_depth"] = 1.0
    with pytest.raises(P.ModelError, match="excavation_depth"):
        P.analyze(doc)


# ------------------------------------------------------------------------------------------ MB3-E12-3: bond_density_mismatch
AVISO_DENSIDAD = "bond_density_mismatch"
RUTA_COMUN = "anchors.bond.ultimate_transfer.spt_n"


def _tabla(soil="sand", density="dense", spt_n=None):
    t = {"table": "fhwa_table_6", "soil": soil, "density": density}
    if spt_n is not None:
        t["spt_n"] = spt_n
    return t


def _texto_densidad(n, lo, hi, density, soil):
    # MB3-E12-3: el texto de la 0.1 (`report.rs`, `BondDensityMismatch`).
    return f"el N del SPT ({n}) queda fuera del rango {lo}–{hi} de la densidad «{density}» de la tabla 6 (suelo «{soil}»)"


def _avisos_densidad(report):
    return [(w["path"], w["message"]) for w in report["warnings"] if w["code"] == AVISO_DENSIDAD]


def _con_tabla(**tabla):
    """`synthetic()` con la tabla 6 como q_u común; el bulbo de la fila 1 pasa por el relleno (`bond_in_weak_stratum`)."""
    doc = synthetic()
    doc["anchors"]["bond"]["start"] = "plane"
    doc["anchors"]["min_cover"] = 0.0
    doc["anchors"]["rows"][0]["inclination"] = 10.0
    doc["anchors"]["bond"]["ultimate_transfer"] = _tabla(**tabla)
    return doc


def test_densidad_con_n_dentro_del_rango_no_avisa_y_el_limite_exacto_tampoco():
    # arena densa: N de 31 a 50 (catalog::table6); los dos extremos están dentro
    for n in (31, 40, 50, 40.0):
        assert _avisos_densidad(P.analyze(_con_tabla(spt_n=n))) == [], n
    # un paso fuera de cada extremo sí avisa, con el N entero y el rango del suelo
    assert _avisos_densidad(P.analyze(_con_tabla(spt_n=30))) == [(RUTA_COMUN, _texto_densidad(30, 31, 50, "dense", "sand"))]
    assert _avisos_densidad(P.analyze(_con_tabla(spt_n=51.0))) == [(RUTA_COMUN, _texto_densidad(51, 31, 50, "dense", "sand"))]


def test_densidad_con_n_fuera_y_tabla_comun_avisa_una_vez_con_la_ruta_comun():
    doc = _con_tabla(spt_n=20)  # dos filas usan la tabla común: el aviso sale una sola vez
    assert [r.get("bond") for r in doc["anchors"]["rows"]] == [None, None]
    rep = P.analyze(doc)
    assert _avisos_densidad(rep) == [(RUTA_COMUN, _texto_densidad(20, 31, 50, "dense", "sand"))]
    # sale antes de los avisos de las filas (con la arena suelta, q_u = 100 kN/m, el bulbo de la fila 1 pasa por el relleno)
    rep = P.analyze(_con_tabla(density="loose", spt_n=20))
    codigos = [w["code"] for w in rep["warnings"]]
    assert "bond_in_weak_stratum" in codigos and codigos[0] == AVISO_DENSIDAD
    assert codigos.index(AVISO_DENSIDAD) < codigos.index("bond_in_weak_stratum")
    # cada tabla con su rango: arcilla rígida de 10 a 20
    rep = P.analyze(_con_tabla(soil="silt_clay_low_plasticity", density="stiff", spt_n=25))
    assert _avisos_densidad(rep) == [(RUTA_COMUN, _texto_densidad(25, 10, 20, "stiff", "silt_clay_low_plasticity"))]


def test_densidad_con_n_fuera_y_tabla_propia_de_la_fila_usa_la_ruta_de_la_fila():
    doc = _con_tabla()  # la tabla común sin spt_n
    doc["anchors"]["rows"][1]["bond"] = {"ultimate_transfer": _tabla(soil="sand_and_silt", density="loose", spt_n=12)}
    rep = P.analyze(doc)
    assert _avisos_densidad(rep) == [("anchors.rows[1].bond.ultimate_transfer.spt_n",
                                      _texto_densidad(12, 4, 10, "loose", "sand_and_silt"))]


def test_densidad_con_tabla_comun_y_propia_da_el_comun_primero_y_luego_el_de_la_fila_antes_de_su_estrato_debil():
    doc = _con_tabla(spt_n=20)
    doc["anchors"]["rows"][0]["bond"] = {"ultimate_transfer": _tabla(density="loose", spt_n=11)}  # tabla propia en la fila 1
    rep = P.analyze(doc)
    # la fila 2 sigue con la tabla común: el aviso común va una vez; el de la fila 1 va primero en su grupo
    assert _avisos_densidad(rep) == [
        (RUTA_COMUN, _texto_densidad(20, 31, 50, "dense", "sand")),
        ("anchors.rows[0].bond.ultimate_transfer.spt_n", _texto_densidad(11, 4, 10, "loose", "sand"))]
    orden = [(w["code"], w["path"]) for w in rep["warnings"] if w["code"] in (AVISO_DENSIDAD, "bond_in_weak_stratum")]
    assert orden == [(AVISO_DENSIDAD, RUTA_COMUN), (AVISO_DENSIDAD, "anchors.rows[0].bond.ultimate_transfer.spt_n"),
                     ("bond_in_weak_stratum", "anchors.rows[0]")]


def test_densidad_sin_fila_que_use_la_tabla_comun_no_hay_aviso_comun():
    # todas las filas traen su q_u: la tabla común con N fuera no se usa
    doc = _con_tabla(spt_n=20)
    for r in doc["anchors"]["rows"]:
        r["bond"] = {"ultimate_transfer": 100.0}
    assert _avisos_densidad(P.analyze(doc)) == []
    # una fila con su tabla propia dentro del rango tampoco avisa, y la otra sí usa la común
    doc["anchors"]["rows"][0]["bond"] = {"ultimate_transfer": _tabla(spt_n=45)}
    assert _avisos_densidad(P.analyze(doc)) == []
    del doc["anchors"]["rows"][1]["bond"]
    assert [p for p, _ in _avisos_densidad(P.analyze(doc))] == [RUTA_COMUN]
    # con by_stratum no hay q_u de tabla: ni la fila ni el común avisan
    doc = _con_tabla(spt_n=20)
    del doc["anchors"]["bond"]["ultimate_transfer"]
    doc["anchors"]["bond"]["by_stratum"] = True
    for s in doc["ground"]["strata"]:
        s["bond_ultimate_transfer"] = 120.0
    assert _avisos_densidad(P.analyze(doc)) == []


def test_densidad_con_tabla_sin_spt_n_o_con_q_u_numerico_no_avisa():
    assert _avisos_densidad(P.analyze(_con_tabla())) == []
    doc = _con_tabla()
    doc["anchors"]["bond"]["ultimate_transfer"] = 190.0
    assert _avisos_densidad(P.analyze(doc)) == []
    doc["anchors"]["rows"][0]["bond"] = {"ultimate_transfer": 150.0}
    assert _avisos_densidad(P.analyze(doc)) == []


def test_densidad_la_tabla_6_da_el_q_u_de_su_fila_y_el_aviso_no_cambia_la_factibilidad():
    # el prototipo resuelve la tabla a su q_u (arena densa: 190 kN/m, como catalog::table6)
    con_tabla, numero = _con_tabla(), _con_tabla()
    numero["anchors"]["bond"]["ultimate_transfer"] = 190.0
    assert P.analyze(con_tabla)["design"] == P.analyze(numero)["design"]
    # con N fuera de rango, el diseño y el resto del informe son los mismos; solo se suma el aviso
    fuera = P.analyze(_con_tabla(spt_n=20))
    sin = P.analyze(_con_tabla())
    assert fuera["design"] == sin["design"] and fuera["loads"] == sin["loads"] and fuera["errors"] == sin["errors"]
    assert [w for w in fuera["warnings"] if w["code"] != AVISO_DENSIDAD] == sin["warnings"]
    # también con una fila no factible
    doc = _con_tabla(spt_n=20)
    doc["anchors"]["bond"]["max_length"] = 3.0
    doc["anchors"]["bond"]["min_length"] = 1.0
    rep = P.analyze(doc)
    assert any(not r["feasible"] for r in rep["design"]["rows"])
    sin_n = _con_tabla()
    sin_n["anchors"]["bond"]["max_length"] = 3.0
    sin_n["anchors"]["bond"]["min_length"] = 1.0
    assert rep["design"] == P.analyze(sin_n)["design"]


def test_densidad_una_combinacion_que_la_tabla_no_tiene_nombra_el_campo():
    with pytest.raises(P.ModelError, match=r"anchors\.bond\.ultimate_transfer"):
        P.analyze(_con_tabla(soil="sand", density="hard"))
    doc = _con_tabla()
    doc["anchors"]["rows"][1]["bond"] = {"ultimate_transfer": _tabla(soil="sand", density="stiff")}
    with pytest.raises(P.ModelError, match=r"anchors\.rows\[1\]\.bond\.ultimate_transfer"):
        P.analyze(doc)
