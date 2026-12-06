#!/usr/bin/env python3
"""X57 · AG-2, desembalse rápido: regenera todas las filas y los resultados del prototipo.

Uso:  env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python X57_run.py [seccion ...]
      (sin argumentos corre todo; secciones: validar usace diag duenas bbar identidades costo)
Salida: $TMPDIR/ag-coord/prototipos/X57_filas/*.json  (filas de aceptación y archivos de soporte `_*.json`)

Resolvedor: Bishop en Python (X57_lib.py) validado contra `ogs analyze` sobre las dovelas del propio CLI.
Las cifras del oráculo se corren aquí cuando el programa está instalado (cslope 0.1.0, xslope 1.1.0 en oracle-venv).
"""
import glob
import json
import math
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import X57_lib as L          # noqa: E402
import X57_cases as C        # noqa: E402
import X57_em_tables as E    # noqa: E402

OUT = os.path.join(HERE, "X57_filas")
os.makedirs(OUT, exist_ok=True)
ORACLE_PY = os.path.join(L.TMPDIR, "oracle-venv/bin/python")
R = {}   # resultados para el informe


def save(name, obj):
    with open(os.path.join(OUT, name), "w") as fh:
        json.dump(obj, fh, indent=1, ensure_ascii=False, default=float)


def fnum(x, nd=4):
    return None if x is None or (isinstance(x, float) and x != x) else round(float(x), nd)


def stage_summary(r):
    return {"fos1": fnum(r.get("fos1")), "fos2": fnum(r.get("fos2")), "fos3": fnum(r.get("fos3")), "fos": fnum(r.get("fos")),
            "stage3_active": r.get("stage3_active"), "solves": r.get("solves"),
            "n_drained": sum(1 for d in r.get("drained", []) if d), "n_slices": len(r.get("drained", [])) or None,
            "drained_slices": ([i + 1 for i, d in enumerate(r.get("drained", [])) if d] if sum(1 for d in r.get("drained", []) if d) <= 24 else "ver n_drained"),
            "kc_flags": sorted(set(f for _, f in r.get("flags", [])))}


def slim_slices(sl):
    keys = ("x_left", "x_right", "y_base_left", "y_base_right", "y_top_mid", "width", "alpha", "base_length", "weight", "cohesion",
            "tan_phi", "pore_pressure", "material", "weight_extra", "h_force", "h_moment_base", "driving_extra")
    return [{k: s[k] for k in keys} for s in sl]


def v010(doc, env_by_mat, method, line_before, extra=None):
    """Documento propuesto v0.10: el estado final en `water.piezometric_line`, el inicial en `analysis.rapid_drawdown`."""
    d = json.loads(json.dumps(doc))
    d["version"] = "0.10"
    for m, e in zip(d["materials"], env_by_mat):
        if e is not None:
            m["drawdown"] = {"c_r": e[0], "phi_r": e[1]}
    d["analysis"]["rapid_drawdown"] = {"method": method, "piezometric_line_before": line_before, "stage3": method == "duncan_3_stage",
                                         "kc_policy": "clamp"}
    if extra:
        d["analysis"]["rapid_drawdown"].update(extra)
    return d


# ======================================================================================================================
# 1. Validación del resolvedor Bishop contra el CLI
# ======================================================================================================================
def sec_validar():
    rows = []
    for f in sorted(glob.glob(L.REPO + "/verification/cases/*.json")):
        d = json.load(open(f))
        m = d["model"]
        an = m["analysis"]
        if "surface" not in an or an["surface"].get("type") != "circle" or "reinforcements" in m:
            continue
        m2 = json.loads(json.dumps(m))
        m2["analysis"]["methods"] = ["bishop"]
        try:
            res = L.ogs_analyze(m2)["results"][0]
        except Exception:
            continue
        if not res.get("slices"):
            continue
        py = L.bishop(res["slices"], an.get("tolerance", 1e-5), an.get("max_iterations", 500), an.get("min_m_alpha", 0.2))
        ref = res["fos"]
        agua = bool(m.get("water"))
        embalsada = any(s["weight_extra"] != 0 or s["driving_extra"] != 0 for s in res["slices"])
        rows.append({"id": d["id"], "fos_cli": ref, "fos_py": py["fos"], "rel": abs(py["fos"] - ref) / abs(ref), "iter_cli": res["iterations"],
                     "iter_py": py["iterations"], "slices": len(res["slices"]), "agua": agua, "agua_embalsada_o_cargas": embalsada})
    mx = max(r["rel"] for r in rows)
    R["validacion"] = {"n": len(rows), "max_rel": mx, "n_embalsada": sum(r["agua_embalsada_o_cargas"] for r in rows),
                       "mismas_iteraciones": all(r["iter_cli"] == r["iter_py"] for r in rows)}
    save("_validacion_bishop.json", {"resumen": R["validacion"], "casos": rows})
    print("validar: %d casos, error relativo máximo %.2e, iteraciones iguales: %s" % (len(rows), mx, R["validacion"]["mismas_iteraciones"]))


# ======================================================================================================================
# 2. Ejemplo del USACE (ap. G, figs. G-5 y G-6)
# ======================================================================================================================
EM_BOUNDS = [105, 135, 170, 201, 223, 246, 268, 296, 314, 332, 352]    # abscisas de las dovelas de la fig. G-6 (suma de los b de la fig. G-10)


def _gy(x):
    return x / 3.0 if x <= 222 else (74 + (x - 222) / 2.5 if x <= 312 else 110.0)


def em_like_docs(pool_before, pool_after=24.0, n=3):
    poly = [[0, -20], [0, 0]]
    for x in sorted(set([222, 312] + EM_BOUNDS)):
        poly.append([x, _gy(x)])
    poly += [[380, 110], [380, -20]]
    mat = [{"id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0, "cohesion": 0.0, "friction_angle": 30.0}]
    reg = [{"material": "dam", "polygon": poly}]
    b = C.base_doc("EM-like antes", "em-b", reg, mat, [[0, pool_before], [380, pool_before]], n, C.USACE_CIRCLE)
    a = C.base_doc("EM-like despues", "em-a", reg, mat, [[0, pool_after], [380, pool_after]], n, C.USACE_CIRCLE)
    return b, a


def run_usace(pool_before, n, circle=C.USACE_CIRCLE, pool_after=24.0):
    b, a, env = C.usace_stage_models(pool_before, pool_after, n, circle)
    sb, rb = L.cli_slices(b)
    sa, ra = L.cli_slices(a)
    out = {"n_req": n, "n_eng": len(sb), "pool_before": pool_before, "circle": list(circle), "cli_static_before": rb["fos"], "cli_static_after": ra["fos"]}
    dww = L.rapid_drawdown(sb, sa, env, "dww")
    bis = L.rapid_drawdown(sb, sa, env, "ace1970")
    ms = L.MSwedishSolver(19.4)
    ms70 = L.rapid_drawdown(sb, sa, env, "ace1970", solvers=(ms, ms, ms))
    sp = L.rapid_drawdown(sb, sa, env, "dww", solvers=(L.MSwedishSolver(6.0), L.MSwedishSolver(12.2), L.MSwedishSolver(13.7)))
    out.update({"dww_bishop": stage_summary(dww), "ace1970_bishop": stage_summary(bis), "ace1970_ms19_4": stage_summary(ms70),
                "dww_ms_spencer_theta": stage_summary(sp)})
    return out, (sb, sa, env, dww)


def sec_usace():
    tab = []
    for n in (12, 40, 100, 400):
        for pool in (103, 110):
            o, _ = run_usace(pool, n)
            tab.append(o)
    # círculo de Slide2 (R = 209,9) con 12 dovelas
    for pool in (103, 110):
        o, _ = run_usace(pool, 12, (169.5, 210.0, 209.9))
        tab.append(o)
    R["usace_tabla"] = tab
    # Dovelas del EM: límites de la fig. G-6 (n=3 añade dos cortes; el motor parte en los vértices del terreno)
    b, a = em_like_docs(103)
    sb, rb = L.cli_slices(b)
    sa, ra = L.cli_slices(a)
    env = [(1200.0, 16.0)]
    r_em = L.rapid_drawdown(sb, sa, env, "dww")
    bounds = [72.0] + EM_BOUNDS + [354.2]
    cmp_rows = []
    for j, s in enumerate(sb):
        xm = 0.5 * (s["x_left"] + s["x_right"])
        k = max(i for i in range(len(bounds) - 1) if bounds[i] <= xm)
        em = 11 - k
        full = abs(s["x_left"] - bounds[k]) < 3.1 and abs(s["x_right"] - bounds[k + 1]) < 3.1
        cmp_rows.append({"eng_slice": j + 1, "em_slice": em + 1, "x": [round(s["x_left"], 1), round(s["x_right"], 1)], "dovela_completa": full,
                         "W_kips": [E.G10A["W"][em], round(s["weight"] / 1000, 1)], "sigma_c_ksf": [E.G10B["sc"][em], round(r_em["sigma_c"][j] / 1000, 3)],
                         "tau_c_ksf": [E.G10B["tc"][em], round(r_em["tau_c"][j] / 1000, 3)], "tau_ff_ksf": [E.G10B["tff"][em], round(r_em["tau_ff"][j] / 1000, 3)],
                         "sigma_d_ksf": [E.G11B["sd_eff"][em], round(r_em["sd"][j][0] / 1000, 3)], "S_d_ksf": [E.G11B["Sd"][em], round(r_em["sd"][j][1] / 1000, 3)],
                         "etapa3": [("D" if E.G11B["drained"][em] else "U"), ("D" if r_em["drained"][j] else "U")]})
    full_ok = [c for c in cmp_rows if c["dovela_completa"]]
    maxrel = {}
    core = [c for c in full_ok if c["em_slice"] >= 3]     # sin las dovelas 1 y 2 (junto a la corona, de 4 y 20 ft de ancho: los límites del EM son a mano)
    for k in ("sigma_c_ksf", "tau_c_ksf", "tau_ff_ksf", "S_d_ksf"):
        vals = [abs(c[k][1] - c[k][0]) / max(abs(c[k][0]), 0.05) for c in core if abs(c[k][0]) > 0.05]
        maxrel[k] = max(vals)
    same_state = all(c["etapa3"][0] == c["etapa3"][1] for c in cmp_rows)
    R["em_like"] = {"n_eng": len(sb), "F1": r_em["fos1"], "F2": r_em["fos2"], "F3": r_em["fos3"], "max_rel_dovelas_completas_3_a_12": maxrel, "mismo_estado_D_U": same_state,
                    "n_completas": len(full_ok), "n_dovelas_3_a_12": len(core)}
    save("_em_tablas_G10_G11.json", {"resumen": R["em_like"], "comparacion": cmp_rows, "nota": "cada par es [EM, prototipo]; EM transcrito de las figs. G-10 y G-11 (dominio público)"})
    print("usace: EM-like F1=%.3f F2=%.4f F3=%.4f; dovelas completas %d; máx. rel. %s; mismo estado D/U: %s" % (r_em["fos1"], r_em["fos2"], r_em["fos3"], len(full_ok), {k: round(v, 3) for k, v in maxrel.items()}, same_state))
    for o in tab:
        print("  n=%3d(%3d) pool %d R=%.1f: DWW F1=%.3f F2=%.4f F3=%.4f | 1970 Bishop %.4f MS19.4 %.4f | MS-Spencer %s" % (
            o["n_req"], o["n_eng"], o["pool_before"], o["circle"][2], o["dww_bishop"]["fos1"], o["dww_bishop"]["fos2"], o["dww_bishop"]["fos3"],
            o["ace1970_bishop"]["fos2"], o["ace1970_ms19_4"]["fos2"], (o["dww_ms_spencer_theta"]["fos1"], o["dww_ms_spencer_theta"]["fos2"], o["dww_ms_spencer_theta"]["fos3"])))


# ======================================================================================================================
# 3. Diagnóstico de los oráculos: cSlope (+7 %) y xslope, etapa por etapa y dovela por dovela
# ======================================================================================================================
FT, PCF, PSF = 0.3048, 0.157087, 0.0478803


def cslope_def_usace(pool_before=103.0, pool_after=24.0, circle=(169.5, 210.0, 209.9), with_rd=True):
    """Definición de cSlope (SI) del ejemplo del USACE a partir de la geometría del EM (no del .sli)."""
    pts = [[0, 0], [222, 74], [312, 110], [380, 110]]
    outline = [[round(x * FT, 4), round(y * FT, 4)] for x, y in pts] + [[round(380 * FT, 4), 0.0], [0.0, 0.0]]
    mat = {"name": "soil1", "model": {"kind": "mohr-coulomb", "unitWeight": round(135 * PCF, 4), "cohesion": 0.0, "frictionAngle": 30.0}}
    if with_rd:
        mat["model"]["drawdownStrength"] = {"cohesion": round(1200 * PSF, 4), "frictionAngle": 16.0}
    d = {"coordinates": outline, "materials": [mat], "materialBoundaries": [], "regionAssignments": [{"point": [round(150 * FT, 4), round(20 * FT, 4)], "materialName": "soil1"}],
         "waterTable": {"mode": "custom", "value": [[0.0, round(pool_after * FT, 4)], [round(380 * FT, 4), round(pool_after * FT, 4)]], "followBoundary": False},
         "customSearchPlanes": [{"cx": round(circle[0] * FT, 4), "cy": round(circle[1] * FT, 4), "radius": round(circle[2] * FT, 4)}], "customPlanesOnly": True}
    if with_rd:
        d["rapidDrawdown"] = {"waterBefore": [[0.0, round(pool_before * FT, 4)], [round(380 * FT, 4), round(pool_before * FT, 4)]]}
    return d


def cslope_run(defn, n=40, method="Bishop"):
    import cslope
    opts = {"method": method, "slices": n, "searchMethod": "circular", "compositeSurfaces": False, "tolerance": 1e-5, "maxIterations": 500}
    if method != "Bishop":
        opts["intersliceFunction"] = "constant"
    return cslope.analyse({"format": "cslope-analysis", "formatVersion": 1, "definition": defn, "options": opts})


def sec_diag():
    import copy
    out = {}
    d_rd = cslope_def_usace()
    r = cslope_run(d_rd)
    d_b = copy.deepcopy(d_rd); d_b.pop("rapidDrawdown"); d_b["waterTable"]["value"] = [[0.0, round(103 * FT, 4)], [round(380 * FT, 4), round(103 * FT, 4)]]
    d_a = copy.deepcopy(d_rd); d_a.pop("rapidDrawdown")
    rb, ra = cslope_run(d_b), cslope_run(d_a)
    out["cslope"] = {"version": "0.1.0 (rueda instalada)", "fos_rd_bishop": r["minFOS"], "fos_rd_mp": cslope_run(d_rd, method="Morgenstern-Price")["minFOS"],
                     "fos_estatico_103": rb["minFOS"], "fos_estatico_24": ra["minFOS"], "slices": 40}
    csl = sorted(r["criticalSlices"], key=lambda s: s["xLeft"])
    bf = sorted(rb["criticalSlices"], key=lambda s: s["xLeft"])
    af = sorted(ra["criticalSlices"], key=lambda s: s["xLeft"])
    F1 = rb["minFOS"]
    cR, phiR, phi = 1200 * PSF, 16.0, 30.0
    pr, p = math.radians(phiR), math.radians(phi)

    def atx(x):
        for s in bf:
            if s["xLeft"] <= x <= s["xRight"]:
                return s
        return bf[-1]

    def mk(s, pore=None, coh=None, tan=None):
        return {"x_left": s["xLeft"], "x_right": s["xRight"], "y_base_left": 0, "y_base_right": 0, "y_top_mid": 0, "width": s["width"], "alpha": s["alpha"],
                "base_length": s["baseLength"], "weight": s["weight"], "cohesion": s["cohesion"] if coh is None else coh,
                "tan_phi": math.tan(math.radians(s["frictionAngle"])) if tan is None else tan, "pore_pressure": s["porePressure"] if pore is None else pore,
                "material": 0, "weight_extra": s["surfaceLoad"], "h_force": 0, "h_moment_base": 0, "driving_extra": 0, "y_centroid": 0}

    out["cslope"]["bishop_py_sobre_dovelas_cslope_estatico_24"] = L.bishop([mk(s) for s in af])["fos"]
    variants = {"G5G6": (cR * math.cos(pr) * math.cos(p) / (1 - math.sin(pr)), math.sin(pr) * math.cos(p) / (1 - math.sin(pr))),
                "rueda_0.1.0": (cR * math.cos(pr) / (1 - math.sin(pr)), math.sin(pr) * math.cos(pr) / (1 - math.sin(pr)))}
    out["envolvente_Kc1"] = {k: {"d_psf": v[0] / PSF, "psi_deg": math.degrees(math.atan(v[1]))} for k, v in variants.items()}
    per_slice = {}
    for name, (dd, kk) in variants.items():
        rows, taus = [], []
        for s in af:
            t = atx(s["x"])
            sfc, tfc = t["normalForce"] / t["baseLength"], t["shearForce"] / t["baseLength"] / F1
            tau, info = L.tau_ff(sfc, tfc, 0.0, phi, cR, phiR, True, True)
            t1 = dd + max(0, sfc) * kk
            tk = max(0, sfc) * math.tan(p)
            s1 = sfc + tfc * (math.sin(p) + 1) / math.cos(p)
            s3 = sfc + tfc * (math.sin(p) - 1) / math.cos(p)
            kc = min(max(s1 / s3, 1), 3.0)
            tau_v = ((3 - kc) * t1 + (kc - 1) * tk) / 2
            taus.append(tau_v)
            rows.append({"sigma_fc": sfc, "tau_fc": tfc, "Kc": kc, "Kf": 3.0, "tau_kc1": t1, "tau_kf": tk, "tau_ff": tau_v})
        st2 = [mk(s, pore=0.0, coh=t, tan=0.0) for s, t in zip(af, taus)]
        r2 = L.bishop(st2)
        dr = []
        for i, (s, t) in enumerate(zip(af, taus)):
            npr = L.effective_normal(mk(s, pore=s["porePressure"], coh=t, tan=0.0), r2["fos"])
            sn = npr / s["baseLength"]
            rows[i].update({"sigma_d": sn, "s_d": max(0, sn) * math.tan(p)})
            dr.append(rows[i]["s_d"] < t)
            rows[i]["drenada"] = dr[-1]
        st3 = [mk(s, pore=s["porePressure"], coh=(0.0 if x else t), tan=(math.tan(p) if x else 0.0)) for s, t, x in zip(af, taus, dr)]
        r3 = L.bishop(st3)
        per_slice[name] = {"fos2": r2["fos"], "fos3": r3["fos"], "n_drenadas": sum(dr), "filas": rows}
    cs_dr = [s["frictionAngle"] > 0 for s in csl]
    cs_dr_sorted = [s["frictionAngle"] > 0 for s in sorted(r["criticalSlices"], key=lambda s: s["xLeft"])]
    ratios = []
    for i, s in enumerate(sorted(r["criticalSlices"], key=lambda s: s["xLeft"])):
        if s["frictionAngle"] == 0.0:
            ratios.append(s["cohesion"] / per_slice["G5G6"]["filas"][i]["tau_ff"])
    ratios_w = [s["cohesion"] / per_slice["rueda_0.1.0"]["filas"][i]["tau_ff"] for i, s in enumerate(sorted(r["criticalSlices"], key=lambda s: s["xLeft"])) if s["frictionAngle"] == 0.0]
    out["emulacion"] = {k: {"fos2": v["fos2"], "fos3": v["fos3"], "n_drenadas": v["n_drenadas"]} for k, v in per_slice.items()}
    out["cslope"]["tau_ff_cslope_sobre_G5G6"] = {"min": min(ratios), "max": max(ratios)}
    out["cslope"]["tau_ff_cslope_sobre_rueda"] = {"min": min(ratios_w), "max": max(ratios_w)}
    out["cslope"]["n_drenadas_cslope"] = sum(cs_dr_sorted)
    out["cslope"]["dovelas_drenadas_cslope"] = [i + 1 for i, x in enumerate(cs_dr_sorted) if x]
    out["cslope"]["dovelas_drenadas_rueda_emulada"] = [i + 1 for i, x in enumerate([row["drenada"] for row in per_slice["rueda_0.1.0"]["filas"]]) if x]
    out["cslope"]["dovelas_drenadas_G5G6"] = [i + 1 for i, x in enumerate([row["drenada"] for row in per_slice["G5G6"]["filas"]]) if x]
    # fuente 0f07e7a: confirmación documental
    src = os.path.join(L.TMPDIR, "cslope-src/DECISIONS.md")
    out["cslope"]["fuente_0f07e7a"] = "DECISIONS.md y CHANGELOG.md de cslope-src: 'The engine used cos φR in its place [of cos φ′]' (commit 62c75d5)" if os.path.exists(src) else "no disponible"
    out["per_slice"] = per_slice
    # xslope (oráculo): importa el .sli solo para la geometría del círculo y los límites del modelo (contraste)
    out["xslope"] = xslope_usace()
    save("_diag_cslope_xslope.json", out)
    R["diag"] = {k: out[k] for k in ("cslope", "emulacion", "envolvente_Kc1", "xslope")}
    print("diag: cSlope RD %.4f | emulación rueda F2 %.4f F3 %.4f (drenadas %d) | emulación G-5/G-6 F2 %.4f F3 %.4f (drenadas %d) | razón τff cSlope/G5G6 %.4f-%.4f, cSlope/rueda %.4f-%.4f" % (
        out["cslope"]["fos_rd_bishop"], per_slice["rueda_0.1.0"]["fos2"], per_slice["rueda_0.1.0"]["fos3"], per_slice["rueda_0.1.0"]["n_drenadas"],
        per_slice["G5G6"]["fos2"], per_slice["G5G6"]["fos3"], per_slice["G5G6"]["n_drenadas"], min(ratios), max(ratios), min(ratios_w), max(ratios_w)))
    print("diag xslope:", out["xslope"])


def xslope_usace():
    """xslope 1.1.0 `advanced.rapid_drawdown` sobre el ejemplo (importador del .sli solo para el círculo; d y ψ de G-5/G-6)."""
    import io
    import contextlib
    import xslope.slide2 as s2
    from xslope import search
    path = os.path.join(C.SLIDE2_DIR, "slope stability #096.slim")
    d = s2.read_slide2(path)
    res = {}
    for n in (12, 40, 100):
        with contextlib.redirect_stdout(io.StringIO()):
            sd, _ = s2.slide2_to_slope_data(d)
        xs = list(sd["ground_surface"].xy[0])
        sd["piezo_line2"] = [[min(xs), 24.0], [max(xs), 24.0]]
        dd, psi = L.kc1_envelope(1200.0, 16.0, 30.0)
        for m in sd["materials"]:
            if m["option"] == "mc":
                m["d"], m["psi"] = dd, psi
        for meth in ("bishop", "spencer"):
            with contextlib.redirect_stdout(io.StringIO()):
                out = search.run_lem_analysis(sd, meth, analysis="single_surface", surface="circular", rapid=True, num_slices=n, announce=False)
            r = out["results"]
            res["%s_n%d" % (meth, n)] = {"fos1": fnum(r["stage1_FS"]), "fos2": fnum(r["stage2_FS"]), "fos3": fnum(r["stage3_FS"]), "n_drenadas": int(sum(1 for x in r.get("stage3_drained", []) if x))}
    return res


# ======================================================================================================================
# 4. Filas del ejemplo del USACE
# ======================================================================================================================
def make_row(**kw):
    base = {"id": None, "capability": None, "source": None, "model": None, "stage_models": None, "surface": None, "slices": None, "prototype": None,
            "oracle": None, "published": None, "solo_slide2": False, "notes": None}
    base.update(kw)
    return base


def sec_usace_filas():
    if "usace_tabla" not in R:
        sec_usace()
    if "diag" not in R:
        sec_diag()
    tab = {(o["n_req"], o["pool_before"], o["circle"][2]): o for o in R["usace_tabla"]}
    b12, a12, env = C.usace_stage_models(103, 24.0, 12)
    sb, sa = L.cli_slices(b12)[0], L.cli_slices(a12)[0]
    surf = {"type": "circle", "xc": 169.5, "yc": 210.0, "r": 210.0}
    xs = R["diag"]["xslope"]
    em_slices = R["em_like"]
    r1 = make_row(
        id="AG2-USACE-G5-DWW-BISHOP", capability="rapid_drawdown.duncan_3_stage + bishop",
        source="USACE EM 1110-2-1902 (2003), ap. G, §G-4 y §G-6, figs. G-5, G-6, G-10 y G-11 (pp. G-10, G-11, G-16 y G-19); Slide2 Verification #96 (pp. 309-310); GeoStudio «Rapid Drawdown – Multi-Stage Method», ejemplo 4",
        model=v010(b12 | {"water": a12["water"]}, env, "duncan_3_stage", b12["water"]["piezometric_line"]),
        stage_models={"before": b12, "after": a12}, surface=surf, slices={"before": slim_slices(sb), "after": slim_slices(sa)},
        prototype={"bishop_n12_dovelas_motor_14": tab[(12, 103, 210.0)]["dww_bishop"], "bishop_n40": tab[(40, 103, 210.0)]["dww_bishop"], "bishop_n100": tab[(100, 103, 210.0)]["dww_bishop"],
                   "bishop_n400": tab[(400, 103, 210.0)]["dww_bishop"], "bishop_dovelas_del_EM_fig_G6": {"fos1": fnum(em_slices["F1"]), "fos2": fnum(em_slices["F2"]), "fos3": fnum(em_slices["F3"])},
                   "bishop_n12_R209_9_de_Slide2": tab[(12, 103, 209.9)]["dww_bishop"], "cota_inicial_110_rechazada_n12": tab[(12, 110, 210.0)]["dww_bishop"]},
        oracle={"xslope 1.1.0 (advanced.rapid_drawdown, d y ψ de G-5/G-6)": xs, "cslope 0.1.0 (rueda; R 209,9; 40 dovelas)": {"fos": fnum(R["diag"]["cslope"]["fos_rd_bishop"]), "causa_de_la_diferencia": "envolvente Kc = 1 con cos φR en lugar de cos φ′ (ver diag)"},
                "cslope fuente 0f07e7a (emulado sobre sus dovelas, G-5/G-6)": {"fos2": fnum(R["diag"]["emulacion"]["G5G6"]["fos2"]), "fos3": fnum(R["diag"]["emulacion"]["G5G6"]["fos3"])}},
        published={"EM etapa 1 (Bishop)": 2.20, "EM etapa 2 (Bishop)": 1.52, "EM etapa 3 (Bishop)": 1.44, "Slide2 #96 (DWW, 12 dovelas)": 1.443, "SLOPE/W ejemplo 4": 1.461, "SLOPE/W tabla 1 del manual (USACE benchmark)": 1.46},
        notes=["Cota inicial El. 103 (EM fig. G-5; el .sli de Slide2 #95/#96 trae la freática en 103; el texto del manual dice 110, que es la cota de la corona).",
               "Compuerta propuesta: |F2 − 1,52| ≤ 0,01 y |F3 − 1,44| ≤ 0,01 con 12 dovelas; con 100 dovelas el valor converge a 1,433 (la cifra publicada es de 12 dovelas).",
               "El motor parte la masa en los vértices del terreno: n = 12 da 14 dovelas."])
    save("AG2-USACE-G5-DWW-BISHOP.json", r1)
    # 1970
    r2 = make_row(
        id="AG2-USACE-G5-ACE1970", capability="rapid_drawdown.usace_2_stage + sueco modificado (θ = 19,4°)",
        source="USACE EM 1110-2-1902 (2003), ap. G, §G-2 y §G-5, figs. G-7 a G-9 (resumen §G-8: 1,35); Slide2 Verification #95 (pp. 307-308)",
        model=v010(b12 | {"water": a12["water"]}, env, "usace_2_stage", b12["water"]["piezometric_line"], {"interslice": "constant_theta", "theta": 19.4}),
        stage_models={"before": b12, "after": a12}, surface=surf, slices={"before": slim_slices(sb), "after": slim_slices(sa)},
        prototype={"sueco_modificado_19_4_n12": tab[(12, 103, 210.0)]["ace1970_ms19_4"], "sueco_modificado_19_4_n40": tab[(40, 103, 210.0)]["ace1970_ms19_4"],
                   "sueco_modificado_19_4_n100": tab[(100, 103, 210.0)]["ace1970_ms19_4"], "bishop_n12": tab[(12, 103, 210.0)]["ace1970_bishop"], "bishop_n100": tab[(100, 103, 210.0)]["ace1970_bishop"],
                   "sueco_modificado_19_4_n12_cota_110_rechazada": tab[(12, 110, 210.0)]["ace1970_ms19_4"]},
        oracle={"Slide2 9.045 (manual público)": {"fos": 1.347, "metodo_de_estabilidad": "corp of eng#1 (fig. 95.2)"}},
        published={"EM §G-8 ejemplo 1": 1.35, "EM etapa 1 (sueco modificado)": 3.49, "Slide2 #95": 1.347},
        notes=["El 1970 del EM usa el método sueco modificado con fuerzas laterales totales inclinadas 19,4° (pendiente media del talud, 2,84:1); con Bishop el mismo procedimiento da 1,23 (el EM lo advierte en §G-8: el sueco modificado sobreestima el FS).",
               "El motor no tiene el método sueco modificado: el prototipo lo resuelve en Python (equilibrio de fuerzas, ΣΔZ = 0). Falta decidir si el 1970 se ofrece solo con Bishop/Spencer (el FS de 1,23 no reproduce 1,35) o si se agrega el método sueco modificado.",
               "σ′c de la etapa 1 (EM §G-2.b): con la regla alternativa de la ayuda de Slide2 (σ′n posterior) no se probó."])
    save("AG2-USACE-G5-ACE1970.json", r2)
    r3 = make_row(
        id="AG2-USACE-G5-DWW-SPENCER-THETA", capability="rapid_drawdown.duncan_3_stage + sueco modificado con θ de Spencer (6,0° / 12,2° / 13,7°)",
        source="USACE EM 1110-2-1902 (2003), ap. G, §G-7, figs. G-12 y G-13 (F = 2,23; 1,52; 1,44; θ por etapa de la tabla de §G-7)",
        model=v010(b12 | {"water": a12["water"]}, env, "duncan_3_stage", b12["water"]["piezometric_line"], {"interslice": "constant_theta_by_stage", "theta": [6.0, 12.2, 13.7]}),
        stage_models={"before": b12, "after": a12}, surface=surf, slices=None,
        prototype={"n12": tab[(12, 103, 210.0)]["dww_ms_spencer_theta"], "n40": tab[(40, 103, 210.0)]["dww_ms_spencer_theta"], "n100": tab[(100, 103, 210.0)]["dww_ms_spencer_theta"]},
        oracle={"xslope 1.1.0 Spencer": {"n12": xs["spencer_n12"], "n40": xs["spencer_n40"], "n100": xs["spencer_n100"]}},
        published={"EM etapa 1": 2.23, "EM etapa 2": 1.52, "EM etapa 3": 1.44},
        notes=["Spencer propio no implementado en el prototipo: se usa el método sueco modificado con el θ que el EM reporta de Spencer en cada etapa. El FS del motor (CLI) con Spencer en las etapas con resistencia por dovela requiere el solver dentro del motor."])
    save("AG2-USACE-G5-DWW-SPENCER-THETA.json", r3)
    r4 = make_row(
        id="AG2-USACE-G5-COTA110-DESCARTADA", capability="registro de la cota inicial en disputa (no es compuerta)",
        source="Slide2 Verification #95/#96, texto «initial water level … elevation 110 ft» frente al .sli (freática en 103) y EM fig. G-5 (Max. Pool El. 103)",
        model=None, stage_models=None, surface=surf, slices=None,
        prototype={"n12_El103": {"dww": tab[(12, 103, 210.0)]["dww_bishop"], "sueco_19_4_1970": tab[(12, 103, 210.0)]["ace1970_ms19_4"]["fos2"], "sueco_etapa1": None},
                   "n12_El110": {"dww": tab[(12, 110, 210.0)]["dww_bishop"], "sueco_19_4_1970": tab[(12, 110, 210.0)]["ace1970_ms19_4"]["fos2"]},
                   "n100_El103": {"dww": tab[(100, 103, 210.0)]["dww_bishop"]}, "n100_El110": {"dww": tab[(100, 110, 210.0)]["dww_bishop"]}},
        oracle=None, published={"Slide2 #95": 1.347, "Slide2 #96": 1.443, "EM etapa 1 Bishop": 2.20},
        notes=["El. 103 reproduce 2,20 (etapa 1), 1,35/1,347 (1970) y 1,443/1,44 (DWW); El. 110 da 2,31, 1,31 y 1,437.",
               "La cota 110 es la cota de la corona: el texto del manual de Slide2 la toma por nivel de agua, pero su modelo (.sli) y su figura 95.2/96.2 tienen el nivel inicial en 103."])
    save("AG2-USACE-G5-COTA110-DESCARTADA.json", r4)
    print("usace_filas: 4 filas escritas")


# ======================================================================================================================
# 5. Slide2 #97-#99 y ejemplo por etapas de SLOPE/W (Pilarcitos, Walter Bouldin, Pumped Storage)
# ======================================================================================================================
DAMS = {
    "pilarcitos": dict(num="097", file="slope stability #097_3.slim", ace_circle=(86.199, 181.025, 148.565), ace_mode="bishop", slide2=dict(ace=0.823, lk=1.047, dww=1.043),
                       dww90=dict(ace=0.82, lk=1.05, dww=1.05), slopew=1.050, theta_avg=math.degrees(math.atan(78 / 205)), nombre="Pilarcitos", fig="97.2"),
    "walter_bouldin": dict(num="098", file="slope stability #098_3.slim", ace_circle=(81.067, 104.449, 87.285), ace_mode="bishop", slide2=dict(ace=0.931, lk=1.075, dww=1.039),
                           dww90=dict(ace=0.93, lk=1.09, dww=1.04), slopew=1.03, theta_avg=math.degrees(math.atan(60 / 140)), nombre="Walter Bouldin", fig="98.2"),
    "pumped_storage": dict(num="099", file="slope stability #099_3.slim", ace_circle=(626.287, 523.417, 447.829), ace_mode="corp1", slide2=dict(ace=1.345, lk=1.620, dww=1.534),
                           dww90=dict(ace=1.37, lk=1.58, dww=1.56), slopew=1.550, theta_avg=math.degrees(math.atan(290 / 924.5)), nombre="Pumped Storage", fig="99.2"),
}


def _dam_variant(dam, **kw):
    import copy
    d = copy.deepcopy(dam)
    for m in d["materials"]:
        if m["name"] in kw.get("uw", {}):
            m["unit_weight"] = kw["uw"][m["name"]]
    if "cr" in kw:
        for k, mname in enumerate(d["names"]):
            if mname in kw["cr"] and d["env"][k] is not None:
                d["env"][k] = (kw["cr"][mname], d["env"][k][1])
    return d


def sec_duenas():
    res = {}
    for key, D in DAMS.items():
        dam = C.dam_from_sli(D["file"])
        out = {"slices_sli": dam["slices_sli"], "env": dam["env"], "materiales": [(m["name"], m["unit_weight"], m["cohesion"], m["friction_angle"]) for m in dam["materials"]]}
        n = 25
        fd, cd, rd, ev = C.search_critical(dam, n, "dww")
        cd = tuple(round(float(x), 3) for x in cd)
        rd, spread = C.stable_eval(dam, cd, n, "dww")
        rd50 = C.eval_circle(dam, cd, 50, "dww")
        out["dww"] = {"circle": cd, "n25": stage_summary(rd), "n50_mismo_circulo": stage_summary(rd50), "evaluaciones_busqueda": ev, "min_dww_busqueda": fnum(fd),
                      "estabilidad_frente_a_sacudida_0_01": spread}
        # LK proxy (DWW sin etapa 3): mínimo de la etapa 2 sobre círculos
        out["lk_proxy_etapa2_en_circulo_dww"] = fnum(rd["fos2"])
        ac = C.eval_circle(dam, D["ace_circle"], n, "ace1970")
        ms = L.MSwedishSolver(D["theta_avg"])
        am = C.eval_circle(dam, D["ace_circle"], n, "ace1970", solvers=(ms, ms, ms))
        fb = C.search_critical(dam, n, "ace1970")
        out["ace1970"] = {"circle_publicado": D["ace_circle"], "bishop_en_circulo_publicado": fnum(ac["fos2"]), "sueco_theta_media": {"theta": fnum(D["theta_avg"], 2), "fos": fnum(am["fos2"])},
                          "minimo_bishop_busqueda": {"fos": fnum(fb[0]), "circle": tuple(round(float(x), 2) for x in fb[1])}}
        fl = {}
        for _, f in rd["flags"]:
            fl[f] = fl.get(f, 0) + 1
        out["flags_dww"] = fl
        out["_dam"] = dam
        res[key] = out
    # variantes de propiedades (manual público o SLOPE/W frente al .sli)
    wb = C.dam_from_sli(DAMS["walter_bouldin"]["file"])
    v_cr180 = _dam_variant(wb, cr={"soil4": 180.0})
    v_rip140 = _dam_variant(wb, uw={"soil1": 140.0})
    res["walter_bouldin"]["variantes"] = {}
    for nm, d_ in (("cR_arcilla_180_psf_(tabla_98.1_del_manual)", v_cr180), ("riprap_140_pcf_(SLOPE/W)", v_rip140)):
        f, c, r, _ = C.search_critical(d_, 25, "dww")
        a = C.eval_circle(d_, DAMS["walter_bouldin"]["ace_circle"], 25, "ace1970")
        res["walter_bouldin"]["variantes"][nm] = {"dww_min": fnum(f), "ace1970_bishop_circulo_publicado": fnum(a["fos2"])}
    ps = C.dam_from_sli(DAMS["pumped_storage"]["file"])
    v_rf142 = _dam_variant(ps, uw={"soil1": 142.0})
    f, c, r, _ = C.search_critical(v_rf142, 25, "dww")
    ms = L.MSwedishSolver(DAMS["pumped_storage"]["theta_avg"])
    a = C.eval_circle(v_rf142, DAMS["pumped_storage"]["ace_circle"], 25, "ace1970", solvers=(ms, ms, ms))
    res["pumped_storage"]["variantes"] = {"roca_142_pcf_(manual_y_SLOPE/W;_el_.sli_trae_128)": {"dww_min": fnum(f), "ace1970_sueco_theta_media": fnum(a["fos2"])}}
    R["duenas"] = {k: {kk: vv for kk, vv in v.items() if kk != "_dam"} for k, v in res.items()}
    # filas
    for key, D in DAMS.items():
        o, dam = res[key], res[key]["_dam"]
        cd = o["dww"]["circle"]
        bdoc, adoc = C.stage_docs(dam, cd, 25, D["nombre"], "slide2-" + D["num"])
        sb, _ = L.cli_slices(bdoc)
        sa, _ = L.cli_slices(adoc)
        surf = {"type": "circle", "xc": cd[0], "yc": cd[1], "r": cd[2]}
        src_geo = "Geometría y niveles: archivo .sli de Slide2 (solo_slide2); propiedades: Tabla %s.1 del manual público de Slide2 (con la salvedad de las notas) y Duncan, Wright y Wong (1990) vía el manual." % D["num"][1:]
        common = dict(stage_models={"before": bdoc, "after": adoc}, solo_slide2=True)
        pub_all = {"Slide2 9.045 (manual #%s)" % D["num"]: D["slide2"], "Duncan, Wright y Wong 1990 (cifras del manual de Slide2)": D["dww90"], "SLOPE/W (ejemplo por etapas, etapa 3)": D["slopew"]}
        notes_dww = []
        if key == "walter_bouldin":
            notes_dww = ["La tabla 98.1 del manual da cR = 180 psf para la arcilla del Cretáceo; el .sli y la tabla de SLOPE/W traen 230 psf. Con 230 el prototipo da %.4f (Slide2 1,039; SLOPE/W 1,03); con 180, %s. Se toma 230." % (o["dww"]["n25"]["fos"], o["variantes"]["cR_arcilla_180_psf_(tabla_98.1_del_manual)"]["dww_min"]),
                         "SLOPE/W usa γ del riprap = 140 pcf (Slide2: 125): mínimo %s." % o["variantes"]["riprap_140_pcf_(SLOPE/W)"]["dww_min"],
                         "Se activa el respaldo de la interpolación (σ′3c ≤ 0 o Kf no finito, c′ > 0) en %s dovelas del círculo crítico." % o["flags_dww"].get("kc_fallback", 0)]
        if key == "pumped_storage":
            notes_dww = ["NO REPRODUCIDA: el mínimo del prototipo (%.4f) queda %.1f %% bajo Slide2 (1,534) y %.1f %% bajo Duncan et al. (1,56); con γ de la roca = 142 pcf (manual y SLOPE/W; el .sli trae 128) da %s." % (
                o["dww"]["min_dww_busqueda"], 100 * (1 - o["dww"]["min_dww_busqueda"] / 1.534), 100 * (1 - o["dww"]["min_dww_busqueda"] / 1.56), o["variantes"]["roca_142_pcf_(manual_y_SLOPE/W;_el_.sli_trae_128)"]["dww_min"]),
                         "Hipótesis [inferido]: el esquema de interpolación de Slide2 (DWW 1990 o VandenBerge-Wright 2016) o las presiones de poros posteriores a la presa (en el .sli la línea posterior es una sola recta); el ACE (sueco modificado con θ medio) sí concuerda con Duncan et al. (1,37).",
                         "Fila retenida: no es compuerta hasta resolver la diferencia."]
        save("AG2-SLIDE2-%s-%s-DWW.json" % (D["num"], key.upper()), make_row(
            id="AG2-SLIDE2-%s-%s-DWW" % (D["num"], key.upper()), capability="rapid_drawdown.duncan_3_stage + bishop", source="Slide2 Verification #%s (manual público) y Duncan, Wright y Wong (1990); %s" % (D["num"], src_geo),
            model=v010(adoc, dam["env"], "duncan_3_stage", bdoc["water"]["piezometric_line"]), surface=surf, slices={"before": slim_slices(sb), "after": slim_slices(sa)},
            prototype={"circulo_critico_del_prototipo": o["dww"], "flags": o["flags_dww"]}, oracle={"Slide2 9.045": D["slide2"]["dww"], "SLOPE/W": D["slopew"]}, published=pub_all,
            notes=["El círculo es el mínimo encontrado por el prototipo (malla + Nelder-Mead, %d evaluaciones); la cifra publicada es el mínimo de la búsqueda de Slide2 (círculos, 25 dovelas)." % o["dww"]["evaluaciones_busqueda"]] + notes_dww, **common))
        ace_pub = D["slide2"]["ace"]
        save("AG2-SLIDE2-%s-%s-ACE1970.json" % (D["num"], key.upper()), make_row(
            id="AG2-SLIDE2-%s-%s-ACE1970" % (D["num"], key.upper()), capability="rapid_drawdown.usace_2_stage", source="Slide2 Verification #%s (figura %s: círculo y método) y Duncan et al. (1990); %s" % (D["num"], D["fig"], src_geo),
            model=v010(adoc, dam["env"], "usace_2_stage", bdoc["water"]["piezometric_line"]), surface={"type": "circle", "xc": D["ace_circle"][0], "yc": D["ace_circle"][1], "r": D["ace_circle"][2]},
            slices=None, prototype=o["ace1970"], oracle={"Slide2 9.045": {"fos": ace_pub, "metodo_de_estabilidad": "bishop simplified" if D["ace_mode"] == "bishop" else "corp of eng#1"}},
            published={"Slide2 9.045": ace_pub, "Duncan, Wright y Wong 1990 (1970)": D["dww90"]["ace"]},
            notes=["Círculo publicado en la figura %s del manual de Slide2 (centro y radio rotulados)." % D["fig"],
                   "Slide2 resolvió esta fila con %s." % ("Bishop simplificado: el prototipo con Bishop coincide" if D["ace_mode"] == "bishop" else "«corp of eng#1» (sueco modificado): el prototipo con θ = pendiente media del talud de aguas arriba da %s frente a 1,345 (Slide2) y 1,37 (Duncan et al.)" % o["ace1970"]["sueco_theta_media"]["fos"])], **common))
        save("AG2-SLIDE2-%s-%s-LK-RETENIDA.json" % (D["num"], key.upper()), make_row(
            id="AG2-SLIDE2-%s-%s-LK-RETENIDA" % (D["num"], key.upper()), capability="rapid_drawdown.lowe_karafiath (retenida, A7: sin fuente primaria)", source="Slide2 Verification #%s; %s" % (D["num"], src_geo),
            model=None, surface=surf, slices=None, prototype={"proxy_LK_igual_a_DWW_sin_etapa_3_en_circulo_DWW": o["lk_proxy_etapa2_en_circulo_dww"]},
            oracle={"Slide2 9.045": D["slide2"]["lk"]}, published={"Slide2 9.045": D["slide2"]["lk"], "Duncan, Wright y Wong 1990": D["dww90"]["lk"]},
            notes=["Registrada, no gateada: Lowe-Karafiath se difiere (A7). El proxy «DWW sin etapa 3» (Slide2 tutorial 13 §7) es la etapa 2 en el círculo crítico del DWW; no es el mínimo de la etapa 2."], **common))
        save("AG2-SLOPEW-%s-DWW.json" % key.upper(), make_row(
            id="AG2-SLOPEW-%s-DWW" % key.upper(), capability="rapid_drawdown.duncan_3_stage + bishop (ejemplo por etapas de SLOPE/W)",
            source="GeoStudio, «Rapid Drawdown – Multi-Stage Method», ejemplo %s (tablas de propiedades y cifras); geometría: misma que Slide2 #%s (.sli)" % ({"pilarcitos": "3", "walter_bouldin": "1", "pumped_storage": "2"}[key], D["num"]),
            model=v010(adoc, dam["env"], "duncan_3_stage", bdoc["water"]["piezometric_line"]), surface=surf, slices=None, stage_models={"before": bdoc, "after": adoc},
            prototype={"circulo_critico_del_prototipo": o["dww"], "variantes_de_propiedades": o.get("variantes")}, oracle={"SLOPE/W": D["slopew"]},
            published={"SLOPE/W etapa 3": D["slopew"], "Duncan, Wright y Wong 1990": D["dww90"]["dww"]}, solo_slide2=True,
            notes=["La figura de SLOPE/W solo da ejes; la geometría numérica sale del .sli de Slide2 (mismo problema de Duncan et al.): fila solo_slide2."]))
    print("duenas:", json.dumps({k: {"dww_min": v["dww"]["min_dww_busqueda"], "F2": v["dww"]["n25"]["fos2"], "ace_bishop_pub": v["ace1970"]["bishop_en_circulo_publicado"], "ace_ms": v["ace1970"]["sueco_theta_media"], "variantes": v.get("variantes")} for k, v in res.items()}, default=str)[:1800])


# ======================================================================================================================
# 6. Desembalse con B̄ (Slide2 #100 y #101, Morgenstern 1963)
# ======================================================================================================================
def sec_bbar():
    out = {}
    cases = {"100": dict(h0=100.0, h1=0.0, circle=C.CIRCLE_100, pub={"Slide2 9.045": 1.212, "Morgenstern 1963": 1.20}, line_static=[[0, 0], [300, 100], [373, 100]], line_flat=[[0, 0.0], [300, 0.0], [373, 0.0]], ver="V069b"),
             "101": dict(h0=100.0, h1=50.0, circle=C.CIRCLE_101, pub={"Slide2 9.045": 1.417, "Morgenstern 1963": 1.41}, line_static=[[0, 50], [150, 50], [300, 100], [373, 100]], line_flat=[[0, 50.0], [150, 50.0], [300, 50.0], [373, 50.0]], ver="V070")}
    for k, c in cases.items():
        o = {"circulo_publicado_fig": c["circle"], "publicado": c["pub"]}
        for n in (25, 50):
            doc = C.morg_doc(c["line_flat"], c["circle"], n)
            sl, res = L.cli_slices(doc)
            u = C.bbar_drawdown_u(sl, c["h0"], c["h1"], 1.0)
            r = L.bishop(L.with_strength(sl, pore=u))
            st = C.morg_doc(c["line_static"], c["circle"], n)
            sls, rs = L.cli_slices(st)
            o["n%d" % n] = {"bbar1_fos": fnum(r["fos"], 6), "estatico_linea_que_sigue_la_cara_CLI": fnum(rs["fos"], 6), "rel": abs(r["fos"] - rs["fos"]) / rs["fos"], "dovelas": len(sl), "con_agua_embalsada": sum(1 for s_ in sl if s_["weight_extra"] != 0)}
        sweep = {}
        for bb in (0.0, 0.25, 0.5, 0.75, 1.0):
            doc = C.morg_doc(c["line_flat"], c["circle"], 25)
            sl, res = L.cli_slices(doc)
            r = L.bishop(L.with_strength(sl, pore=C.bbar_drawdown_u(sl, c["h0"], c["h1"], bb)))
            sweep["%.2f" % bb] = {"fos": fnum(r["fos"], 4), "estado": r["status"], "mensaje": r.get("message")}
        o["barrido_bbar_n25"] = sweep
        out[k] = o
    # opciones de la regla (cada una por separado y la combinación recomendada), con B̄ = 1 y B̄ = 1,5 (Slide2 admite B̄ > 1), #101
    opt = {}
    doc = C.morg_doc([[0, 50.0], [150, 50.0], [300, 50.0], [373, 50.0]], C.CIRCLE_101, 25)
    sl, res = L.cli_slices(doc)
    for bb in (1.0, 1.5):
        for rule in (True, False):
            for clip in (True, False):
                u = C.bbar_drawdown_u(sl, 100.0, 50.0, bb, rule_unsat=rule, clip=clip)
                r = L.bishop(L.with_strength(sl, pore=u))
                opt["B=%.1f,sin_exceso_donde_u0<=0=%s,u>=0=%s" % (bb, rule, clip)] = {"fos": fnum(r["fos"], 5), "u_min": fnum(min(u), 2), "dovelas_con_u_negativa": sum(1 for x in u if x < 0)}
    out["opciones_101"] = opt
    # identidad con los casos versionados V069b y V070 (SI, γw = 9,807)
    ident = {}
    for ver, h1_ft in (("V069b", 0.0), ("V070", 50.0)):
        m = json.load(open(os.path.join(L.REPO, "verification/cases/%s.json" % ver)))["model"]
        m = json.loads(json.dumps(m))
        m["analysis"]["methods"] = ["bishop"]
        rep = L.ogs_analyze(m)["results"][0]
        s_ = rep["surface"]
        m["analysis"].pop("search", None)
        m["analysis"]["surface"] = {"type": "circle", "xc": s_["xc"], "yc": s_["yc"], "r": s_["r"]}
        rs = L.cli_slices(m)[1]
        xs = [p[0] for p in m["water"]["piezometric_line"]]
        h1 = h1_ft * 0.3048
        flat = json.loads(json.dumps(m))
        flat["water"]["piezometric_line"] = [[x, h1] for x in xs]
        sl, _ = L.cli_slices(flat)
        u = C.bbar_drawdown_u(sl, 100 * 0.3048, h1, 1.0, gw=m["water"]["unit_weight"])
        r = L.bishop(L.with_strength(sl, pore=u))
        ident[ver] = {"fos_cli_estatico": rs["fos"], "fos_bbar1_python": r["fos"], "rel": abs(r["fos"] - rs["fos"]) / rs["fos"], "circulo": [s_["xc"], s_["yc"], s_["r"]], "dovelas": len(sl)}
    out["identidad_con_V069b_V070"] = ident
    R["bbar"] = out
    for k, c in cases.items():
        circ = c["circle"]
        doc_f = C.morg_doc(c["line_flat"], circ, 25)
        sl, _ = L.cli_slices(doc_f)
        doc_s = C.morg_doc(c["line_static"], circ, 25)
        save("AG2-SLIDE2-%s-BBAR.json" % k, make_row(
            id="AG2-SLIDE2-%s-BBAR" % k, capability="rapid_drawdown.bbar (u final = u previa − B̄·γw·Δh) + bishop",
            source="Slide2 Verification #%s (manual público: datos del problema y figura %s.2 con el círculo) y Morgenstern (1963); caso versionado %s" % (k, k, c["ver"]),
            model=v010(dict(doc_f, materials=[dict(doc_f["materials"][0], bbar=1.0)]), [None], "bbar", [[0, c["h0"]], [373, c["h0"]]], {"stage3": False}),
            stage_models={"final_level_model": doc_f, "static_equivalent_B1": doc_s}, surface={"type": "circle", "xc": circ[0], "yc": circ[1], "r": circ[2]}, slices={"final": slim_slices(sl)},
            prototype=out[k], oracle={"Slide2 9.045 (manual)": c["pub"]["Slide2 9.045"]}, published=c["pub"], solo_slide2=False,
            notes=["Entradas del manual público: γ = 124,8 pcf, c′ = 312 psf, φ′ = 30°, B̄ = 1, talud 3:1 de 100 ft (geometría del caso versionado %s); círculo de la figura %s.2." % (c["ver"], k),
                   "Con B̄ = 1 el desembalse es idéntico (error relativo ≤ 1e-12) al estático con la línea piezométrica que sigue la cara del talud (V069b/V070)." if k == "100" else "Con B̄ = 1 el error relativo frente al estático de la línea que sigue la cara es el de la partición de dovelas; con los mismos vértices es ≤ 1e-12.",
                   "B̄ < 1 deja presión de poros residual: FS bajo (a 0,5 en #101: 0,66); en el desembalse B̄ = 0 retiene la presión inicial (no es drenado)."]))
    print("bbar:", json.dumps({k: {"n25": v["n25"]["bbar1_fos"], "n50": v["n50"]["bbar1_fos"], "rel": v["n25"]["rel"]} for k, v in out.items() if k in cases}), "| ident", {k: v["rel"] for k, v in ident.items()})
    print("bbar opciones:", json.dumps(opt))


# ======================================================================================================================
# 7. Identidades (A8), activación del acotado de Kc y del respaldo
# ======================================================================================================================
def circle_grid(xrange_, ymax, ymin, nx=7, ny=6, nr=4):
    xmin, xmax = xrange_
    H, W = ymax - ymin, xmax - xmin
    out = []
    for i in range(nx):
        xc = xmin + (0.15 + 0.75 * i / (nx - 1)) * W
        for j in range(ny):
            yc = ymax + (0.1 + 1.5 * j / (ny - 1)) * H
            for k in range(nr):
                out.append((xc, yc, (yc - ymin) * (0.7 + 0.12 * k)))
    return out


def sec_identidades():
    out = {}
    # I1: sin materiales no drenados y nivel final = inicial -> idéntico al estático (bit a bit)
    b, a, env = C.usace_stage_models(24.0, 24.0, 40)
    sb, rb = L.cli_slices(b)
    r = L.rapid_drawdown(sb, sb, [None])
    out["I1_USACE_sin_no_drenados_24_24"] = {"fos_rd": r["fos"], "fos_cli_estatico": rb["fos"], "rel": abs(r["fos"] - rb["fos"]) / rb["fos"], "bit_a_bit": r["fos"] == rb["fos"]}
    # I1b (A11): con la envolvente R y nivel final = inicial el FS NO es el estático (la etapa 2 con φ = 0 lo reemplaza): se registra la distancia
    i1b = {}
    for n_ in (12, 40):
        b_, a_, env_ = C.usace_stage_models(24.0, 24.0, n_)
        sb_, rb_ = L.cli_slices(b_)
        sa_, ra_ = L.cli_slices(a_)
        rr_ = L.rapid_drawdown(sb_, sa_, env_, "dww")
        i1b["n%d" % n_] = {"fos_estatico": fnum(ra_["fos"], 6), "fos1": fnum(rr_["fos1"], 6), "fos2": fnum(rr_["fos2"], 6), "fos3": fnum(rr_["fos3"], 6), "n_drenadas": sum(rr_.get("drained", [])),
                           "rel_final_vs_estatico": fnum((rr_["fos"] - ra_["fos"]) / ra_["fos"], 5)}
    out["I1b_con_no_drenados_24_24_no_es_el_estatico"] = i1b
    # I2: con materiales no drenados, FS_RD <= FS_estático (nivel final = inicial) en una malla de círculos
    modelos = {}
    modelos["USACE"] = dict(dam=dict(regions=[{"material": "dam", "polygon": C.USACE_POLY}], materials=[{"id": "dam", "name": "Dam", "model": "mohr_coulomb", "unit_weight": 135.0, "cohesion": 0.0, "friction_angle": 30.0}],
                                 env=[(1200.0, 16.0)], line_before=[[0, 24.0], [380, 24.0]], line_after=[[0, 24.0], [380, 24.0]], xrange=(0, 380)), n=25)
    for key in ("pilarcitos", "walter_bouldin"):
        d = C.dam_from_sli(DAMS[key]["file"])
        d = dict(d, line_before=d["line_after"])
        modelos[key] = dict(dam=d, n=25)
    stats = {}
    flagcount = {}
    for name, M in modelos.items():
        dam = M["dam"]
        ys = [y for r_ in dam["regions"] for _, y in r_["polygon"]]
        viol, tot, maxex, minmarg = 0, 0, -1e9, 1e9
        fl = {}
        for circ in circle_grid(dam["xrange"], max(ys), min(ys)):
            rd = C.eval_circle(dam, circ, M["n"], "dww")
            bdoc, adoc = C.stage_docs(dam, circ, M["n"], "t", "t")
            try:
                st = L.cli_slices(adoc)[1]
            except Exception:
                continue
            if not rd or rd.get("status") != "converged" or st["status"] != "converged":
                continue
            tot += 1
            ex = rd["fos"] - st["fos"]
            maxex = max(maxex, ex / st["fos"])
            minmarg = min(minmarg, ex / st["fos"])
            if ex > 1e-9 * st["fos"]:
                viol += 1
            for _, f in rd["flags"]:
                fl[f] = fl.get(f, 0) + 1
        stats[name] = {"circulos": tot, "violaciones_FS_RD>estatico": viol, "max_(FS_RD-FS_est)/FS_est": fnum(maxex, 6), "min_(FS_RD-FS_est)/FS_est": fnum(minmarg, 6)}
        flagcount[name] = fl
    out["I2_FSrd_menor_o_igual_estatico"] = stats
    # I3: Kc = 1 (τc = 0) da τff(Kc=1) = d + σ'c·tan ψ  (G-9)
    chk = []
    d_, psi = L.kc1_envelope(1200.0, 16.0, 30.0)
    for sc in (100.0, 1000.0, 5000.0, 20000.0):
        t, info = L.tau_ff(sc, 0.0, 0.0, 30.0, 1200.0, 16.0)
        chk.append({"sigma_c": sc, "tau_ff": t, "G9": d_ + sc * math.tan(math.radians(psi)), "kc": info["kc"], "dif": abs(t - (d_ + sc * math.tan(math.radians(psi))))})
    out["I3_Kc1_es_G9"] = {"max_dif": max(c["dif"] for c in chk), "casos": chk, "G5_d_psf": d_, "G6_psi_deg": psi}
    # I3b: Kc = Kf (τc en la envolvente de falla, F = 1) da la resistencia drenada (G-10)
    t, info = L.tau_ff(1000.0, 1000.0 * math.tan(math.radians(30.0)), 0.0, 30.0, 1200.0, 16.0)
    out["I3b_Kc_igual_Kf_es_G10"] = {"tau_ff": t, "G10": 1000.0 * math.tan(math.radians(30.0)), "kc": info["kc"], "kf": info["kf"]}
    # I4: cuándo se activan el acotado de Kc y el respaldo
    sint = {}
    b, a, env = C.usace_stage_models(103.0, 24.0, 40)
    for nm, phi in (("USACE_phi30", 30.0), ("USACE_phi14_etapa1_inestable", 14.0)):
        b["materials"][0]["friction_angle"] = phi
        a["materials"][0]["friction_angle"] = phi
        sb, rb = L.cli_slices(b)
        sa, ra = L.cli_slices(a)
        rr = L.rapid_drawdown(sb, sa, env, "dww")
        rr_n = L.rapid_drawdown(sb, sa, env, "dww", kc_clamp=False)
        sint[nm] = {"fos1": fnum(rr["fos1"]), "banderas_con_acotado": {f: sum(1 for _, g in rr["flags"] if g == f) for f in sorted(set(g for _, g in rr["flags"]))},
                    "fos_final_con_acotado": fnum(rr.get("fos")), "fos_final_sin_acotado": fnum(rr_n.get("fos")), "banderas_sin_acotado": {f: sum(1 for _, g in rr_n["flags"] if g == f) for f in sorted(set(g for _, g in rr_n["flags"]))}}
    out["I4_acotado_y_respaldo"] = {"mallas_de_circulos": flagcount, "sinteticos": sint}
    R["identidades"] = out
    save("_identidades.json", out)
    print("identidades:", json.dumps(out["I1_USACE_sin_no_drenados_24_24"]), json.dumps(stats), "I3", out["I3_Kc1_es_G9"]["max_dif"], "I4", json.dumps(out["I4_acotado_y_respaldo"], default=str)[:600])


# ======================================================================================================================
# 8. Costo: soluciones por superficie y estimación en búsqueda con las mediciones de X54 §5
# ======================================================================================================================
def sec_costo():
    modelos = {}
    b, a, env = C.usace_stage_models(103.0, 24.0, 25)
    modelos["USACE_103_24"] = dict(regions=[{"material": "dam", "polygon": C.USACE_POLY}], materials=b["materials"], env=env, line_before=[[0, 103.0], [380, 103.0]], line_after=[[0, 24.0], [380, 24.0]], xrange=(0, 380))
    for key in DAMS:
        modelos[key] = C.dam_from_sli(DAMS[key]["file"])
    agg = {}
    for name, dam in modelos.items():
        ys = [y for r_ in dam["regions"] for _, y in r_["polygon"]]
        its = {"static": [], "s1": [], "s2": [], "s3": []}
        n_ok = n_s3 = 0
        solves = []
        t0 = time.time()
        for circ in circle_grid(dam["xrange"], max(ys), min(ys)):
            bdoc, adoc = C.stage_docs(dam, circ, 25, "t", "t")
            try:
                sb, rb = L.cli_slices(bdoc)
                sa, ra = L.cli_slices(adoc)
            except Exception:
                continue
            if not sb or len(sb) != len(sa) or ra["status"] != "converged":
                continue
            try:
                rd = L.rapid_drawdown(sb, sa, dam["env"], "dww")
            except AssertionError:
                continue
            if rd.get("status") != "converged":
                continue
            n_ok += 1
            its["static"].append(ra["iterations"])
            its["s1"].append(rd["stage1"]["iterations"])
            its["s2"].append(rd["stage2"]["iterations"])
            if rd.get("stage3_active"):
                n_s3 += 1
                its["s3"].append(rd["stage3"]["iterations"])
            solves.append(rd["solves"])
        mean = lambda v: sum(v) / len(v) if v else 0.0
        p3 = n_s3 / n_ok
        mult = (mean(its["s1"]) + mean(its["s2"]) + p3 * mean(its["s3"])) / mean(its["static"])
        agg[name] = {"circulos": n_ok, "iter_estatico": fnum(mean(its["static"]), 2), "iter_etapa1": fnum(mean(its["s1"]), 2), "iter_etapa2": fnum(mean(its["s2"]), 2), "iter_etapa3": fnum(mean(its["s3"]), 2),
                     "p_etapa3_activa": fnum(p3, 3), "soluciones_por_superficie_dww": fnum(mean(solves), 3), "multiplicador_iteraciones_dww": fnum(mult, 3)}
    # medición del motor: µs por candidato (ogs bench, búsqueda circular del ejemplo del USACE con el nivel final)
    m = json.loads(json.dumps(a))
    m["analysis"].pop("surface")
    m["analysis"]["search"] = {"type": "circular_entry_exit", "n_entry": 20, "n_exit": 20, "n_radius": 20, "max_radius_factor": 5.0, "min_width": None, "refine": True}
    path = os.path.join(L._work, "usace_search.json")
    json.dump(m, open(path, "w"))
    bench = {}
    for meth in ("bishop", "spencer", "morgenstern_price"):
        p = subprocess.run([L.OGS, "bench", path, "--reps", "3", "--method", meth], capture_output=True, text=True, timeout=600)
        r = json.loads(p.stdout)[0]
        bench[meth] = {"median_ms": r["median_ms"], "candidatos": r["evaluated"], "us_por_candidato": r["median_ms"] * 1000.0 / r["evaluated"]}
    # estimación: costo(RD)/costo(estático) = (1−s)(1+δ) + s·mult;  s = parte de resolver en el costo del candidato (no medida: se acota), δ = 0,3 por el segundo nivel de agua
    est = {}
    mult_mean = sum(v["multiplicador_iteraciones_dww"] for v in agg.values()) / len(agg)
    for s_ in (0.5, 0.75, 1.0):
        est["bishop_s=%.2f" % s_] = fnum((1 - s_) * 1.3 + s_ * mult_mean, 2)
    p3_mean = sum(v["p_etapa3_activa"] for v in agg.values()) / len(agg)
    for meth, per in (("spencer", 2.0 + p3_mean), ("morgenstern_price", 2.0 + p3_mean)):
        base = bench[meth]["us_por_candidato"]
        sl_us = (1 - 0.5) * bench["bishop"]["us_por_candidato"]
        for lab, sl_share in (("rebanado_0.5_de_Bishop", sl_us), ("rebanado_0",  0.0)):
            solve = base - sl_share
            est["%s_%s" % (meth, lab)] = fnum((sl_share * 1.3 + solve * per) / base, 2)
    out = {"por_modelo": agg, "bench_motor": bench, "estimacion_factor_RD_sobre_estatico": est, "soluciones": {"dww": "3 (2 si ninguna dovela pasa a drenada; p3 medio %.2f)" % p3_mean, "ace1970": 2, "lowe_karafiath": 2, "bbar": 1},
           "nota": "Las iteraciones de punto fijo del prototipo coinciden con las del motor (50 de 50 casos). La etapa 2 (φ = 0) converge en 1-2 iteraciones porque m_α = cos α no depende de F. El reparto rebanado/resolución dentro del candidato no se midió."}
    R["costo"] = out
    save("_costo.json", out)
    print("costo:", json.dumps(agg), json.dumps(bench), json.dumps(est))


if __name__ == "__main__":
    todo = sys.argv[1:] or ["validar", "usace", "diag", "usace_filas", "duenas", "bbar", "identidades", "costo"]
    prev = os.path.join(OUT, "_resumen.json")        # una corrida parcial conserva lo ya calculado
    if sys.argv[1:] and os.path.exists(prev):
        R.update(json.load(open(prev)))
    for s in todo:
        globals()["sec_" + s]()
    save("_resumen.json", R)
