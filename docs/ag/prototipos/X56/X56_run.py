#!/usr/bin/env python3
"""X56 · regenera todas las filas de aceptación de AG-1 (presión de poros) con un solo comando:

    env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python $TMPDIR/ag-coord/prototipos/X56_run.py [sección ...]

Secciones: val pz hu bbar grid d1 (por omisión, todas). Escribe `X56_filas/<fila>.json` y `X56_filas/_resumen.json`.
Usa solo lectura sobre ~/archivos/opengeoslide-wt/ag-int (casos), el CLI del candidato y el oráculo cSlope 0.1.0.
Las filas con datos que solo existen en los .sli de Slide2 llevan `solo_slide2: true` y NO copian esos datos al JSON.
"""
from __future__ import annotations

import copy
import json
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from X56_lib import *  # noqa: F401,F403,E402

SUMMARY = {}
ORACLE = {"program": "cslope", "version": "0.1.0 (fuente 0f07e7a)", "engine": "Rust, Bishop simplificado"}


def trim(sl):
    keys = ("x_left", "x_right", "width", "alpha", "weight", "weight_extra", "driving_extra", "cohesion", "tan_phi", "pore_pressure", "material")
    return [{k: (round(s[k], 10) if isinstance(s[k], float) else s[k]) for k in keys if k in s} for s in sl]


def write_row(rid, capability, source, model, surface, slices, prototype, oracle, published=None, solo=False, notes=""):
    row = {"id": rid, "capability": capability, "source": source, "model": model, "surface": surface,
           "slices": {"n": len(slices or []), "list": trim(slices) if slices else []},
           "prototype": prototype, "oracle": oracle, "published": published, "solo_slide2": solo, "notes": notes}
    with open(os.path.join(ROWS, f"{rid}.json"), "w") as f:
        json.dump(row, f, indent=1, ensure_ascii=False, default=float)
    SUMMARY[rid] = {"prototype": prototype, "oracle": oracle, "published": published, "solo_slide2": solo}
    print(f"[fila] {rid}: {json.dumps(prototype, default=float)[:200]} | {json.dumps(oracle, default=float)[:160]}", flush=True)


def csF(doc):
    r = cslope_mod().analyse(doc)
    return r["minFOS"], r


def circ_of(cs):
    return {"xc": cs["cx"], "yc": cs["cy"], "r": cs["radius"]}


def cs_fixed(model, circle, N, head="vertical"):
    doc, _ = to_cslope_v10(model, circle, nslices=N, head=head)
    F, r = csF(doc)
    return F, r, doc


# ------------------------------------------------------------------------------------------------ 1. validación
def sec_val():
    rows = []
    for cid in ["V070", "V069b", "V044b", "V101", "V025", "V021a", "V082b", "V003", "V066a", "V066c"]:
        m = load_case(cid)["model"]
        o = run_cli(m)
        r = next(x for x in o["results"] if x["method"] == "bishop")
        r2 = run_cli(fixed_model(m, r["surface"], slices=m["analysis"].get("slices", 50)))["results"][0]
        F = bishop(r2["slices"])
        rows.append({"caso": cid, "cli_fos": r2["fos"], "python": F, "err_rel": abs(F - r2["fos"]) / r2["fos"], "n_dovelas": len(r2["slices"]),
                     "agua_embalsada": "water_above_ground" in (r2.get("warnings") or []), "pasivos": any("passive_v" in s for s in r2["slices"])})
    worst = max(r["err_rel"] for r in rows)
    write_row("val_bishop", "Resolvedor de referencia Bishop (Python) sobre las dovelas del CLI", "oráculo: CLI del candidato 30805243 (tolerancia 1e-13)",
              {"nota": "10 modelos de verification/cases (circulo crítico del CLI, círculo fijo, tolerancia del motor 1e-13)"}, None, None,
              {"max_err_rel": worst, "criterio": "<= 1e-9", "cumple": worst <= 1e-9, "casos": rows}, {"program": "ogs analyze", "engine": "ogs-core 0.7.0"})
    assert worst <= 1e-9, worst


# ------------------------------------------------------------------------------------------------ 2. piezométricas por material
def v066d_model():
    P = cslope_problems()
    a = load_case("V066a")["model"]
    dd = P["V066d"]["definition"]
    m = copy.deepcopy(a)
    m["version"] = "0.10"
    m["meta"] = {"id": "V066d", "title": "Leshchinsky & Han, muro MSE con agua hw = 3 m (V066d)",
                 "notes": "V066a con los refuerzos del problema d; capas rellenas y bloques secos (piezométrica seca); línea 6.001 en vez de un salto vertical."}
    for r, c in zip(m["reinforcements"], dd["reinforcements"]):
        r["tensile_capacity"] = c["tensileCapacity"]
        r["pullout"]["length1"] = c["pullout"]["length1"]
        r["pullout"]["length2"] = c["pullout"]["length2"]
    cp = dd["customSearchPlanes"][0]
    circle = {"xc": cp["cx"], "yc": cp["cy"], "r": cp["radius"]}
    m["analysis"]["surface"] = {"type": "circle", **circle}
    m["water"] = {"unit_weight": 9.807, "piezometric_line": [[0, 6], [6, 6], [6.001, 9], [24, 9]],
                  "piezometrics": [{"id": "dry", "line": [[0, -100], [24, -100]]}]}
    for mat in m["materials"]:
        if mat["id"] in ("reinforced_and_retained_fill", "blocks"):
            mat["piezometric"] = "dry"
    return m, circle


def mina_rows(kind):
    m = mine_wall(kind)
    # círculo de partida: búsqueda del CLI en el modelo v0.9 (solo el lago)
    m09, _ = strip_v10(m)
    m09["analysis"].pop("surface", None)
    m09["analysis"]["search"] = {"type": "circular_entry_exit", "n_entry": 16, "n_exit": 16, "n_radius": 12, "max_radius_factor": 5.0,
                                 "min_width": None, "refine": True}
    c0 = run_cli(m09)["results"][0]["surface"]
    return m, c0


def sec_pz():
    # --- V066d
    m, circle = v066d_model()
    Fp, sl, info = proto_fos(m, circle, 50, u_arc=True)
    Fs, r, doc = cs_fixed(m, circle, 50)
    write_row("pz_V066d", "AG-1 piezométricas por material (dos líneas: seca en relleno y bloques; línea por defecto en la cimentación)",
              "cSlope V066d (MIT); publicado: Program D en Leshchinsky & Han (2004)", m, {"type": "circle", **circle}, sl,
              {"bishop": Fp, "n_dovelas": info["n"], "tol": "1e-13 (motor) y raíz exacta (Python)"},
              {**ORACLE, "ajustes": "50 dovelas, círculo fijo, porePressureHead vertical", "bishop": Fs, "n_dovelas": len(r["criticalSlices"]),
               "desv_rel": rel(Fp, Fs)}, {"valor": 1.01, "por": "Program D"}, False,
              "Reproduce V066d con waterTables + waterTableId. Las dos líneas coinciden en el modelo ogs con un salto vertical convertido a 1 mm.")
    # --- minas
    for kind in ["2u", "seca"]:
        m, c0 = mina_rows(kind)
        # círculo fijo: el crítico del CLI; N = 50 y N = 400
        Fp50, sl50, i50 = proto_fos(m, c0, 50, u_arc=True)
        Fp400, _, _ = proto_fos(m, c0, 400, u_arc=True)
        F50, r50, _ = cs_fixed(m, c0, 50)
        F400, r400, _ = cs_fixed(m, c0, 400)
        # piso de la comparación: el mismo modelo con todas las líneas = línea por defecto
        mb = copy.deepcopy(m)
        for mat in mb["materials"]:
            mat.pop("piezometric", None)
        mb["water"].pop("piezometrics")
        b400, _, _ = proto_fos(mb, c0, 400, u_arc=True)
        bcs400, _, _ = cs_fixed(mb, c0, 400)
        write_row(f"pz_mina_{kind}_fijo", f"AG-1 piezométricas por material, pared de rajo «{kind}», círculo fijo",
                  "oráculo (cSlope); modelo sintético de X56", m, {"type": "circle", **c0}, sl50,
                  {"bishop_N50": Fp50, "bishop_N400": Fp400, "n_dovelas_N50": i50["n"]},
                  {**ORACLE, "bishop_N50": F50, "bishop_N400": F400, "desv_rel_N50": rel(Fp50, F50), "desv_rel_N400": rel(Fp400, F400),
                   "piso_N400_mismo_modelo_sin_lineas_propias": rel(b400, bcs400)}, None, False,
                  "El piso (desviación del motor frente a cSlope con todas las líneas iguales) es 6e-5 con N = 400; la regla nueva queda dentro de él.")
        # búsqueda: cSlope y prototipo
        doc, _ = to_cslope_v10(m, None, nslices=50, head="vertical")
        Fcs, rr = csF(doc)
        cs_c = circ_of(rr["criticalSurface"])
        t = time.time()
        Fq, cq, nev = proto_search(m, cs_c, nslices=50, maxfev=120, u_arc=True)
        Fcs_q, _, _ = cs_fixed(m, cq, 50)
        write_row(f"pz_mina_{kind}_busqueda", f"AG-1 piezométricas por material, pared de rajo «{kind}», búsqueda",
                  "oráculo (cSlope, su propia búsqueda)", m, {"type": "search", "start": cs_c}, None,
                  {"bishop_min_local": Fq, "circulo": cq, "evaluaciones": nev, "s": time.time() - t},
                  {**ORACLE, "minFOS_busqueda_cslope": Fcs, "circulo_cslope": cs_c, "cslope_en_circulo_del_prototipo_N50": Fcs_q,
                   "desv_rel_en_circulo_del_prototipo": rel(Fq, Fcs_q), "prototipo_menos_busqueda_cslope": rel(Fq, Fcs)}, None, False,
                  "Búsqueda del prototipo: Nelder-Mead local desde el círculo crítico de cSlope (50 dovelas).")
    # --- regla de la columna γsat
    m, c0 = mina_rows("2u")
    c = {"xc": 22.3125, "yc": 72.66709064732963, "r": 73.07256476930874}
    out = {}
    for N in (50, 150, 400):
        Fcs, _, _ = cs_fixed(m, c, N)
        out[N] = {"cslope": Fcs}
        for rule in ("tramo", "base"):
            Fp, _, _ = proto_fos(m, c, N, u_arc=True, rule=rule)
            out[N][rule] = {"FS": Fp, "desv_rel": rel(Fp, Fcs)}
    write_row("pz_regla_columna_gsat", "Regla de la columna γsat con varias líneas: «línea del material de cada tramo» frente a «línea de la base»",
              "cSlope slices.rs 539-565 (`water_for_weight(m.material)`)", m, {"type": "circle", **c}, None,
              {"por_N": {str(k): v for k, v in out.items()}}, {**ORACLE, "nota": "con N = 400 el prototipo «tramo» queda en el piso (6e-5); «base» a 1e-3"}, None, False,
              "Gana «tramo»: cada fragmento de la columna pesa γsat bajo la línea de SU material.")
    # --- agua libre (A3): modelos con conflicto en el pie
    res = {}
    circs = {"2u": {"xc": 22.3125, "yc": 72.66709064732963, "r": 73.07256476930874}}
    for kind in ["2u"]:
        mk = mine_wall(kind, conflict=True)
        c = circs[kind]
        Fcs, _, _ = cs_fixed(mk, c, 400)
        for fw in ("default", "surface"):
            Fp, _, _ = proto_fos(mk, c, 400, u_arc=True, free_water=fw)
            res[fw] = {"FS": Fp, "desv_vs_cslope": rel(Fp, Fcs)}
        res["cslope"] = Fcs
    write_row("pz_agua_libre_A3", "A3: agua libre solo desde la línea por defecto (Slide2) frente a la línea del material de la superficie (cSlope 0f07e7a)",
              "Slide2: ayuda «Add Water Table» y «Groundwater» (base de conocimientos); cSlope slices.rs 896-931", mk, {"type": "circle", **c}, None,
              {"A3_default": res["default"], "emulacion_cslope_surface": res["surface"]},
              {**ORACLE, "bishop_N400": res["cslope"]}, None, False,
              "El lago cubre el pie y las líneas de los materiales lo ignoran (modelo «de conflicto»). A3 = Slide2 (la línea piezométrica nunca crea agua libre; el peso del "
              "agua embalsada actúa con independencia de la presión en el material). cSlope toma la línea del material de la superficie, que es consistente pero no es Slide2.")


# ------------------------------------------------------------------------------------------------ 3. Hu
def sec_hu():
    pub = {"a": (1.532, "Slide2 #27 Tabla 27.4 (grieta seca)"), "b": (1.511, "Slide2 #27 + grieta con 6 ft de agua"), "c": (1.396, "Slide2 #27 Tabla 27.2 (círculo único)"),
           "d": (1.376, "Slide2 #27 Tabla 27.3 (búsqueda)")}
    for v in "abc":
        m = v082_model(v)
        circle = {k: m["analysis"]["surface"][k] for k in ("xc", "yc", "r")}
        out = {}
        for hu, head in (("auto", "phreatic-correction"), (1.0, "vertical")):
            mm = copy.deepcopy(m)
            mm["materials"][0]["hu"] = hu
            for N in (50, 400):
                Fp, sl, info = proto_fos(mm, circle, N, u_arc=True)
                Fs, r, _ = cs_fixed(mm, circle, N, head)
                out[f"hu_{hu}_N{N}"] = {"proto": Fp, "cslope": Fs, "desv_rel": rel(Fp, Fs), "n_dovelas": [info["n"], len(r["criticalSlices"])]}
            if hu == "auto":
                keep = sl
        write_row(f"hu_V082{v}", f"AG-1 Hu automático (cos²α): Slide2 #27 / V082{v}", "manual público de verificación de Slide2, problema 27 (Sharma 1996, XSTABL); cSlope V082" + v,
                  m, {"type": "circle", **circle}, keep, {"resultados": out}, {**ORACLE, "porePressureHead": "phreatic-correction frente a vertical"},
                  {"valor": pub[v][0], "por": pub[v][1], "bishop": True}, False,
                  "Hu `auto` reproduce phreatic-correction de cSlope; Hu = 1 reproduce el modo vertical. La geometría y la freática vienen de los casos versionados V082a/b "
                  "(freática leída de la Fig. 27.1).")
    # V082d búsqueda
    m = v082_model("d")
    doc, _ = to_cslope_v10(m, None, nslices=50, head="phreatic-correction")
    Fcs, rr = csF(doc)
    cs_c = circ_of(rr["criticalSurface"])
    m_fixed = copy.deepcopy(m)
    m_fixed["analysis"].pop("search")
    for dx in (0.0, 0.01, -0.01, 0.03, -0.03, 0.1):  # el círculo de cSlope termina en un vértice del terreno: el motor lo rechaza a veces
        cc = dict(cs_c)
        cc["xc"] += dx
        try:
            m_fixed["analysis"]["surface"] = {"type": "circle", **cc}
            Fp, sl, info = proto_fos(m_fixed, cc, 50, u_arc=True)
            cs_c = cc
            break
        except RuntimeError:
            continue
    Fc, _, _ = cs_fixed(m_fixed, cs_c, 50, "phreatic-correction")
    Fq, cq, nev = proto_search(m_fixed, cs_c, nslices=50, maxfev=100, u_arc=True)
    write_row("hu_V082d", "AG-1 Hu automático: Slide2 #27 / V082d (búsqueda con límites de entrada y salida)", "manual público Slide2 #27, Tabla 27.3; cSlope V082d",
              m, {"type": "search", "entry": [36.576, 54.864], "exit": [11.5824, 21.336]}, sl,
              {"en_circulo_cslope": Fp, "minimo_local_prototipo": Fq, "circulo_prototipo": cq}, {**ORACLE, "minFOS_busqueda": Fcs, "circulo": cs_c, "cslope_en_su_circulo": Fc,
              "desv_rel_mismo_circulo": rel(Fp, Fc)}, {"valor": 1.376, "por": "Slide2 #27 Tabla 27.3"}, False,
              "El mínimo de cSlope con 8000 iteraciones (1.369) queda por debajo del publicado (1.376): es de la búsqueda, no de la regla de Hu.")
    # V051
    c = load_case("V051")["model"]
    m = copy.deepcopy(c)
    m["version"] = "0.10"
    m["analysis"] = {"methods": ["bishop"], "slices": 50, "tolerance": 1e-5, "max_iterations": 500, "min_m_alpha": 0.2,
                     "search": {"type": "circular_entry_exit", "n_entry": 20, "n_exit": 20, "n_radius": 20, "max_radius_factor": 5.0, "min_width": None, "refine": True}}
    for mat in m["materials"]:
        mat["hu"] = "auto"
    doc, _ = to_cslope_v10(m, None, head="phreatic-correction")
    Fcs, rr = csF(doc)
    cs_c = circ_of(rr["criticalSurface"])
    res = {}
    for hu, head in (("auto", "phreatic-correction"), (1.0, "vertical")):
        mm = copy.deepcopy(m)
        for mat in mm["materials"]:
            mat["hu"] = hu
        for N in (50, 400):
            Fp, sl, info = proto_fos(mm, cs_c, N, u_arc=True)
            Fs, r, _ = cs_fixed(mm, cs_c, N, head)
            res[f"hu_{hu}_N{N}"] = {"proto": Fp, "cslope": Fs, "desv_rel": rel(Fp, Fs)}
    write_row("hu_V051", "AG-1 Hu automático: ACADS 4 (V051), Bishop sobre el círculo crítico de cSlope", "cSlope V051 (Giam & Donald 1989); publicado 0.707 = Spencer no circular optimizado",
              m, {"type": "circle", **cs_c}, sl, {"resultados": res}, {**ORACLE, "minFOS_bishop_circular": Fcs},
              {"valor": 0.707, "por": "Commercial program A (optimized), Spencer no circular: NO comparable con Bishop circular", "bishop": False}, False,
              "El check publicado de V051 es Spencer no circular; el prototipo solo resuelve Bishop. La regla cos²α se verifica con Bishop sobre la misma geometría.")
    # constantes e identidades
    m = v082_model("c")
    circle = {k: m["analysis"]["surface"][k] for k in ("xc", "yc", "r")}
    out = {}
    for hu in (0.0, 0.5, 1.0, "auto"):
        mm = copy.deepcopy(m)
        mm["materials"][0]["hu"] = hu
        Fp, _, _ = proto_fos(mm, circle, 50, u_arc=True)
        out[str(hu)] = Fp
    mm = copy.deepcopy(m)
    mm["materials"][0].pop("hu")
    out["sin_campo"] = proto_fos(mm, circle, 50, u_arc=True)[0]
    mdry = copy.deepcopy(m)
    mdry["materials"][0]["piezometric"] = DRY
    out["piezometric_dry"] = proto_fos(mdry, circle, 50, u_arc=True)[0]
    write_row("hu_constantes", "AG-1 Hu constante (0; 0,5; 1) y auto", "Slide2 ayuda «Water Parameters» (Hu = 0 es seco; Hu = 1 hidrostático)", m, {"type": "circle", **circle}, None,
              {"FS": out, "identidades": {"hu1_igual_sin_campo": out["1.0"] == out["sin_campo"], "hu0_menos_dry_por_gsat": out["0.0"] - out["piezometric_dry"]}},
              {"program": "ninguno (cSlope no tiene Hu constante)"}, None, False,
              "Hu = 0 anula u pero conserva γsat bajo la línea; `piezometric: dry` también quita γsat. Hu = 1 es idéntico a no declarar el campo.")
    # fuera de rango: línea corta
    mc = copy.deepcopy(m)
    mc["water"]["piezometric_line"] = [[11.5824, 19.2024], [31.635192, 24.999696]]
    res = {}
    for hu, head in (("auto", "phreatic-correction"), (1.0, "vertical")):
        mm = copy.deepcopy(mc)
        mm["materials"][0]["hu"] = hu
        Fp, _, _ = proto_fos(mm, circle, 400, u_arc=True)
        Fs, _, _ = cs_fixed(mm, circle, 400, head)
        res[str(hu)] = {"proto": Fp, "cslope": Fs, "desv_rel": rel(Fp, Fs)}
    write_row("hu_fuera_de_rango", "AG-1 Hu automático: α fuera del rango de la línea (se extiende en horizontal: cos²α = 1) y en un vértice (la secante de la dovela = el tramo)",
              "cSlope slices.rs 861-890 (`head_factor`), X52", mc, {"type": "circle", **circle}, None, {"resultados": res}, ORACLE, None, False,
              "La línea cubre solo x = 11.6-31.6; fuera se extiende horizontal (cos²α = 1) en ambos. Los vértices de la línea son aristas de dovela: ninguna dovela los cruza.")


# ------------------------------------------------------------------------------------------------ 4. B̄
def sec_bbar():
    pub = {"b": 1.77, "c": 1.47, "d": 1.33}
    for step in "bcd":
        m = v104_model(step)
        loads = m.get("loads", [])
        doc, _ = to_cslope_v10(m, None, head="vertical")
        Fcs, rr = csF(doc)
        cs_c = circ_of(rr["criticalSurface"])
        res = {}
        for N in (50, 400):
            Fs, r, _ = cs_fixed(m, cs_c, N)
            for form, zone in (("F3", "none"), ("F3", "load_only"), ("F3", "all")):
                Fp, sl, info = proto_fos(m, cs_c, N, u_arc=True, extra_cb=bbar_cb(form=form, zone=zone, loads=loads))
                res[f"N{N}_{form}_{zone}"] = {"proto": Fp, "cslope": Fs, "desv_rel": rel(Fp, Fs)}
        # búsqueda: efecto
        Fq, cq, nev = proto_search(m, cs_c, nslices=50, maxfev=100, u_arc=True, cb_factory=lambda c, loads=loads: bbar_cb(form="F3", zone="all", loads=loads))
        write_row(f"bbar_V104{step}", f"AG-1 B̄: V104{step} (tutorial de B̄: terraplén sobre arcilla)", "cSlope V104" + step + " (MIT); tutorial público de B̄ de Slide2", m,
                  {"type": "circle", **cs_c}, sl, {"resultados": res, "minimo_local_con_B": Fq, "circulo_min": cq},
                  {**ORACLE, "minFOS_busqueda": Fcs, "circulo": cs_c}, {"valor": pub[step], "por": "Commercial program A (tutorial B-bar)"}, False,
                  "Forma recomendada F3 (B̄ del material de la base para peso del relleno y cargas marcadas) con regla de zona «all»: idéntica a cSlope en V104b-d (u inicial > 0).")
    # regla «sin exceso donde u inicial <= 0»: freática a y = 4.3
    out = {}
    for step in "bcd":
        m = v104_model(step)
        m["water"]["piezometric_line"] = [[0, 4.3], [23.6, 4.3]]
        loads = m.get("loads", [])
        doc, _ = to_cslope_v10(m, None, head="vertical")
        Fcs, rr = csF(doc)
        cs_c = circ_of(rr["criticalSurface"])
        Fs, _, _ = cs_fixed(m, cs_c, 400)
        out[step] = {"cslope_N400": Fs, "circulo": cs_c}
        for zone in ("none", "load_only", "all"):
            Fp, _, _ = proto_fos(m, cs_c, 400, u_arc=True, extra_cb=bbar_cb(form="F3", zone=zone, loads=loads))
            out[step][zone] = {"proto": Fp, "desv_rel_vs_cslope": rel(Fp, Fs)}
    write_row("bbar_regla_zona_u_inicial", "AG-1 B̄: regla «sin exceso donde la u inicial es ≤ 0» (freática bajada a y = 4.3 en V104b-d)",
              "Slide2 base de conocimientos «Groundwater»; SLOPE/W §6.4 requisito 4; cSlope slices.rs 697-701 y 1872-1900", m, None, None,
              {"resultados": out}, {**ORACLE, "nota": "cSlope aplica la regla a las cargas (`load_only`) pero NO al peso del relleno: con la freática baja da +38 % de diferencia contra «all»"},
              None, False, "Fila de diagnóstico: el oráculo se aparta por diseño de Slide2/SLOPE/W en el relleno sobre suelo no saturado; la referencia es la regla documentada (`all`), [inferido] sin cifra de Slide2.")
    # ru y B̄ en el mismo material
    m = v104_model("c")
    m["water"]["piezometric_line"] = [[0, 4.3], [23.6, 4.3]]
    for mt in m["materials"]:
        if mt["id"] == "upper_clay":
            mt["ru"] = 0.3
    circle = {"xc": 11.66, "yc": 7.693, "r": 3.267}
    Fs, _, _ = cs_fixed(m, circle, 400)
    res = {}
    for iu in ("line", "line+ru"):
        for zone in ("load_only", "all"):
            Fp, _, _ = proto_fos(m, circle, 400, u_arc=True, extra_cb=bbar_cb(form="F3", zone=zone, init_u=iu, loads=m["loads"]))
            res[f"{iu}/{zone}"] = {"proto": Fp, "desv_rel": rel(Fp, Fs)}
    write_row("bbar_ru_y_bbar_mismo_material", "AG-1 B̄ con ru en el mismo material (A2: aditivo)", "cSlope slices.rs 684-706, 1872-1900; Slide2 «Groundwater»: «si Ru es 0 no se crea exceso»",
              m, {"type": "circle", **circle}, None, {"resultados": res}, {**ORACLE, "bishop_N400": Fs}, None, False,
              "cSlope usa como u inicial solo la línea (no ru) para las cargas; Slide2 permite el exceso con Ru > 0. Recomendado `line+ru` [inferido]; la fila gatea solo la aditividad.")


# ------------------------------------------------------------------------------------------------ 5. grilla
GRIDS = ("tin", "tps", "ltps", "idw")


def grid_measure(m, gname, circle, N, wt, pub, pts):
    gw = m["water"]["unit_weight"]
    g = m["water"]["pore_grids"][0]
    mat_grid = {mt["id"]: g["id"] for mt in m["materials"] if mt.get("pore_grid")}
    res = {}
    for meth in GRIDS:
        for outside in (("secondary", "nearest", "error") if meth == "tin" else ("-",)):
            for use_wt in ((True, False) if wt else (False,)):
                gr = PoreGrid(pts, g["quantity"], meth, outside if outside != "-" else "secondary", gw)
                cb = grid_cb({g["id"]: gr}, mat_grid, wt_line=wt if use_wt else None, u_arc_circle=circle, gw=gw)
                try:
                    F, sl, _ = proto_fos(m, circle, N, u_arc=True, extra_cb=cb)
                except Exception as e:  # noqa: BLE001
                    F = None
                    sl = None
                    res[f"{meth}/{outside}/{'WT' if use_wt else 'sinWT'}"] = {"error": str(e)[:80]}
                    continue
                res[f"{meth}/{outside}/{'WT' if use_wt else 'sinWT'}"] = {"FS": None if (F is None or not math.isfinite(F)) else F,
                    "desv_vs_publicado": None if (F is None or not math.isfinite(F)) else rel(F, pub), "fuera_envolvente": f"{gr.n_outside}/{gr.n_query}"}
    return res


def sec_grid():
    cases = [
        ("12", lambda: slide2_12_model(exact=False), {"xc": 25.193, "yc": 15.283, "r": 7.715}, 30, 1.069, [(0, 10), (40, 10)], None, False,
         "Slide2 #12 manual público: Tabla 12.2 (22 puntos de u), Tabla 12.1, Fig. 12.1 (etiquetas redondeadas), anotación de la Fig. 12.2 (círculo crítico). Variante exacta (fondo y= 1.3) en la fila `grid_S2_12x`."),
        ("13", lambda: slide2_13_model(exact=False), {"xc": 25.740, "yc": 14.650, "r": 9.968}, 25, 1.314, [(0, 8), (44, 8)], None, False,
         "Slide2 #13 manual público: Tabla 13.2 (44 puntos), Tabla 13.1, Fig. 13.1 y anotación de la Fig. 13.2 (círculo crítico; el extremo izquierdo y = 13.5 fija la cresta). Pie del terraplén en 27 (etiqueta) frente a 26.5 (.sli)."),
        ("13x", lambda: slide2_13_model(exact=True), {"xc": 25.740, "yc": 14.650, "r": 9.968}, 25, 1.314, [(0, 8), (44, 8)], None, True,
         "Geometría exacta solo en el .sli (pie en 26.5)."),
    ]
    summary = {}
    for name, mk, circle, N, pub, wtl, _, solo, note in cases:
        m = mk()
        pts = m["water"]["pore_grids"][0]["points"]
        res = grid_measure(m, name, circle, N, [tuple(p) for p in wtl], pub, pts)
        _, sl, _ = proto_fos(m, circle, N, u_arc=True, extra_cb=grid_cb({"g12" if "12" in name else "g13": PoreGrid(pts, "pore_pressure", "tps", "secondary", 9.81)},
                              {mt["id"]: ("g12" if "12" in name else "g13") for mt in m["materials"] if mt.get("pore_grid")}, wt_line=[tuple(p) for p in wtl], u_arc_circle=circle))
        m2 = copy.deepcopy(m)
        write_row(f"grid_S2_{name}", f"AG-1 grilla de presión de poros: Slide2 #{name[:2]} (TPS en Slide2)", "manual público de verificación de Slide2, problema " + name[:2], m2,
                  {"type": "circle", **circle}, sl, {"resultados": res}, {"program": "Slide2 (manual)", "nota": "sin oráculo ejecutable de grilla (ni cSlope ni xslope la leen)"},
                  {"valor": pub, "por": "Slide2 Bishop (Tabla 12.3 / 13.3); referencia de Pilot et al.: 1.13 (#12) y 1.24 (#13)"}, solo, note)
    for num, mk, circle, pub, wt, by in ((10, slide2_10_model, {"xc": 34.608, "yc": 43.194, "r": 19.353}, 1.498, [(15, 26), (32, 26), (65, 32)], "TIN"),
                                         (11, slide2_11_model, {"xc": 12.169, "yc": 12.814, "r": 8.4}, 1.037, None, "TPS")):
        try:
            pts = sli_grid_points(num)
        except Exception as e:  # noqa: BLE001
            print("sin .sli para", num, e)
            continue
        m = mk(pts)
        res = grid_measure(m, str(num), circle, 25, [tuple(p) for p in wt] if wt else None, pub, pts)
        gname = m["water"]["pore_grids"][0]["id"]
        mshow = copy.deepcopy(m)
        mshow["water"]["pore_grids"][0]["points"] = f"solo_slide2: {len(pts)} puntos del .sli (no se copian)"
        write_row(f"grid_S2_{num}", f"AG-1 grilla: Slide2 #{num} ({by} en Slide2); puntos solo en el .sli", "manual público Slide2 #" + str(num) + " (geometría y círculo crítico de las figuras)",
                  mshow, {"type": "circle", **circle}, None, {"resultados": res, "n_puntos": len(pts)}, {"program": "Slide2 (manual)"},
                  {"valor": pub, "por": "Slide2 Bishop"}, True, "Los valores de la grilla son una digitalización de la figura del flujo (#10) o de isobaras (#11) que solo está en el .sli.")
    # identidad grilla desde línea
    m = v082_model("c")
    m["materials"][0].pop("hu")  # la grilla se genera desde u = γw·h vertical (Hu = 1)
    circle = {k: m["analysis"]["surface"][k] for k in ("xc", "yc", "r")}
    line = [tuple(p) for p in m["water"]["piezometric_line"]]
    gw = m["water"]["unit_weight"]
    base, _, _ = proto_fos(m, circle, 50, u_arc=True)
    out = {"linea": base}
    xs_all = list(np.linspace(line[0][0], line[-1][0], 25))
    for quantity in ("pore_pressure", "total_head"):
        for dens, ys in (("5 cotas", np.linspace(0, 35, 5)), ("15 cotas", np.linspace(0, 35, 15)), ("40 cotas", np.linspace(0, 35, 40))):
            for xs_kind, xs in (("vertices", None), ("vertices+25", xs_all)):
                pts = grid_from_line(line, gw, xs=([p[0] for p in line] + ([] if xs is None else list(xs))), ys=list(ys), quantity=quantity)
                for meth in GRIDS:
                    gr = PoreGrid(pts, quantity, meth, "secondary", gw)
                    mm = copy.deepcopy(m)
                    mm["materials"][0]["pore_grid"] = "gl"
                    F, _, _ = proto_fos(mm, circle, 50, u_arc=True, extra_cb=grid_cb({"gl": gr}, {"soil_1": "gl"}, wt_line=None, u_arc_circle=circle, gw=gw))
                    out[f"{quantity}/{dens}/{xs_kind}/{meth}"] = {"FS": F, "err_rel": rel(F, base), "fuera": f"{gr.n_outside}/{gr.n_query}"}
                    # con la regla de la freática (u = 0 sobre ella)
                    gr2 = PoreGrid(pts, quantity, meth, "secondary", gw)
                    F2, _, _ = proto_fos(mm, circle, 50, u_arc=True, extra_cb=grid_cb({"gl": gr2}, {"soil_1": "gl"}, wt_line=line, u_arc_circle=circle, gw=gw))
                    out[f"{quantity}/{dens}/{xs_kind}/{meth}/WT"] = {"FS": F2, "err_rel": rel(F2, base)}
    write_row("grid_identidad_desde_linea", "AG-1 identidad: grilla generada desde la piezométrica de V082c reproduce el FS de la línea", "oráculo (propio prototipo)", m,
              {"type": "circle", **circle}, None, {"resultados": out}, {"program": "la propia línea piezométrica"}, None, False,
              "Cada método con y sin la regla «u = 0 sobre la freática»; carga total (H = y_línea(x)) y presión de poros (u = γw·h⁺).")
    # costo por consulta (µs) de cada método
    import timeit
    pts = sli_grid_points(10)
    q = [(30 + 20 * i / 400, 22 + 6 * ((i * 7) % 400) / 400) for i in range(400)]
    cost = {}
    for meth in GRIDS:
        gr = PoreGrid(pts, "total_head", meth, "secondary", 9.81)
        t = timeit.timeit(lambda: [gr.value(x, y) for x, y in q], number=3) / (3 * len(q))
        cost[meth] = t * 1e6
    SUMMARY["grid_costo_us_por_consulta_python"] = cost
    print("[costo grilla, µs/consulta (Python, scipy)]", cost)


# ------------------------------------------------------------------------------------------------ 6. D1
def sec_d1():
    m = copy.deepcopy(load_case("V013b")["model"])
    m["materials"][0]["ru"] = 0.3
    m["water"] = {"unit_weight": 9.81, "piezometric_line": [[0, 7.0], [35, 7.0]]}
    c = {"xc": 16.0, "yc": 15.0, "r": 15.0}
    out = {}
    for lab, cli in (("candidato 30805243", CLI), ("v0.7.0", CLI_V07)):
        r = run_cli(fixed_model(m, c, slices=40), cli=cli)["results"][0]
        out[lab] = {"fos": r["fos"], "fuerza_pilote_kN_por_m": r["reinforcement_forces"][0]["available"], "soil_force": r["reinforcement_forces"][0]["soil_force"]}
    yc = out["candidato 30805243"] and run_cli(fixed_model(m, c, slices=40))["results"][0]["reinforcement_forces"][0]["y"]
    S = 1.6
    F_eng = ito_matsui_force(10, 20, 20, S, 0.8, 5.0, yc, 7.0, 9.81, 0.3, rule="engine")
    F_new = ito_matsui_force(10, 20, 20, S, 0.8, 5.0, yc, 7.0, 9.81, 0.3, rule="ru_total")
    proxy = {}
    for lab, F in (("F_motor", F_eng), ("F_regla_(1-ru)V", F_new)):
        mm = copy.deepcopy(m)
        p = mm["reinforcements"][0]
        p.pop("lateral_pressure")
        p["force"] = F
        proxy[lab] = {"fuerza_por_pilote": F, "fos_con_fuerza_constante": run_cli(fixed_model(mm, c, slices=40))["results"][0]["fos"]}
    d_fs = proxy["F_regla_(1-ru)V"]["fos_con_fuerza_constante"] / proxy["F_motor"]["fos_con_fuerza_constante"] - 1
    fs_cli = out["candidato 30805243"]["fos"]
    write_row("d1_pilote_ru_agua_embalsada", "A9/D1: pilote de Ito-Matsui en material con ru bajo agua embalsada (reinforcement.rs 1494-1513)", "oráculo: cálculo a mano (E15i-2) + CLI del candidato", m, {"type": "circle", **c}, None,
              {"fuerza_a_mano_motor_kN_m": F_eng / S, "fuerza_a_mano_regla_1mru_V_kN_m": F_new / S, "cambio_fuerza_rel": F_new / F_eng - 1, "fos_estimado_con_regla": fs_cli * (1 + d_fs),
               "cambio_fs_rel_estimado": d_fs, "proxy_fuerza_constante": proxy},
              {"program": "ogs", **out, "desv_fuerza_a_mano_vs_cli": rel(F_eng / S, out["candidato 30805243"]["fuerza_pilote_kN_por_m"])}, None, False,
              "Defecto confirmado: el motor suma el peso del agua a σ′v sin su u (neto V en vez de (1 − ru)·V). También en v0.7.0 (mismo FS y misma fuerza). "
              "El cambio de FS se estima con un pilote de fuerza constante (la ubicación del punto de aplicación no es idéntica a la de Ito-Matsui: el valor es una estimación).")


SECTIONS = {"val": sec_val, "pz": sec_pz, "hu": sec_hu, "bbar": sec_bbar, "grid": sec_grid, "d1": sec_d1}


def main():
    want = sys.argv[1:] or list(SECTIONS)
    path = os.path.join(ROWS, "_resumen.json")
    prev = json.load(open(path)) if os.path.exists(path) else {}
    for s in want:
        t = time.time()
        print(f"=== sección {s}", flush=True)
        SECTIONS[s]()
        print(f"--- {s}: {time.time() - t:.0f} s", flush=True)
    prev.update(SUMMARY)
    json.dump(prev, open(path, "w"), indent=1, ensure_ascii=False, default=float)


if __name__ == "__main__":
    main()
