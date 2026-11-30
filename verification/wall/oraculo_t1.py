#!/usr/bin/env python3
"""Oráculo público de la Parte 2 del diseño de muros: muro en voladizo, empujes sísmicos y tablestaca.

Segunda implementación de las ecuaciones de §P2 del contrato (briefs/08_CONTRATOS_MB.md), escrita sin
importar el código del motor. Solo biblioteca estándar. Calcula:
  1. Kramer (1996), ejemplo 11.1: empuje activo y Mononobe-Okabe (O6).
  2. Das, tablestaca en voladizo en suelo granular (O7).
  3. Muros en voladizo con factores de seguridad publicados: Craig (O12), BS 8110 (O13) y ASDIP (O14).
  4. Casos sintéticos S2 (muro) y S3 (tablestaca con agua y sin agua): datos inventados, para la
     regresión entre implementaciones (O10).

Uso:
    python3 oraculo_t1.py --out RUTA    # escribe el fixture (bloques 1 a 4) en RUTA y comprueba los valores

La tablestaca se resuelve dos veces: con la cuártica cerrada y con el equilibrio directo de fuerzas y
momentos integrado numéricamente. El pasivo de Coulomb con cohesión también: fórmula de estados
correspondientes y cuña plana minimizada.
"""
import argparse
import json
import math as m
import sys
from pathlib import Path

rad = m.radians

FT = 0.3048  # m por pie
PCF = 0.157087464  # kN/m³ por pcf


# ---------------------------------------------------------------------------- empujes
def rankine_ka(phi):
    return m.tan(rad(45 - phi / 2)) ** 2


def rankine_kp(phi):
    return m.tan(rad(45 + phi / 2)) ** 2


def mo_kae(phi, delta, kh, kv=0.0):
    """Mononobe-Okabe activo, muro vertical y relleno horizontal. None si no hay solución real."""
    f, d, psi = rad(phi), rad(delta), m.atan(kh / (1 - kv))
    if f - psi < 0:
        return None
    root = m.sqrt(m.sin(f + d) * m.sin(f - psi) / m.cos(d + psi))
    return m.cos(f - psi) ** 2 / (m.cos(psi) * m.cos(d + psi) * (1 + root) ** 2)


def coulomb_ka(phi, delta):
    f, d = rad(phi), rad(delta)
    return m.cos(f) ** 2 / (m.cos(d) * (1 + m.sqrt(m.sin(f + d) * m.sin(f) / m.cos(d))) ** 2)


def coulomb_kp(phi, delta):
    f, d = rad(phi), rad(delta)
    return m.cos(f) ** 2 / (m.cos(d) * (1 - m.sqrt(m.sin(f + d) * m.sin(f) / m.cos(d))) ** 2)


def passive_wedge(phi, delta, gamma, c, depth, adhesion):
    """Cuña pasiva plana con cohesión: mínimo de Ph(θ). Devuelve (Ph, Pv hacia arriba sobre el muro, θ)."""
    f, d = rad(phi), rad(delta)

    def ph(theta):
        t = m.tan(theta + f)
        w = gamma * depth ** 2 / (2 * m.tan(theta))
        cl = c * depth / m.sin(theta)
        return ((w + adhesion * depth + cl * m.sin(theta)) * t + cl * m.cos(theta)) / (1 - m.tan(d) * t)

    lo, hi = 1e-6, m.pi / 2 - f - d - 1e-6
    g = (m.sqrt(5) - 1) / 2
    a, b = hi - g * (hi - lo), lo + g * (hi - lo)
    for _ in range(200):
        if ph(a) < ph(b):
            hi, b = b, a
            a = hi - g * (hi - lo)
        else:
            lo, a = a, b
            b = lo + g * (hi - lo)
    theta = (lo + hi) / 2
    p = ph(theta)
    return p, p * m.tan(d) + adhesion * depth, m.degrees(theta)


# ---------------------------------------------------------------------------- muro en voladizo
def cantilever_wall(*, stem_h, stem_t, base_t, toe, heel, key_d, key_w, key_offset, gamma_c,
                    fill, found, front_cover, ratio=2 / 3, delta_a=None, delta_b=None, surcharge=0.0,
                    base_adhesion=0.0):
    """fill y found: dict(gamma, phi, c). Origen de momentos: arista inferior de la puntera (O).

    delta_a y delta_b (grados) reemplazan a ratio·φ cuando se dan (D15). surcharge (kPa) es la sobrecarga
    uniforme sobre el relleno (D14): empuje K·q·H a media altura del plano del talón, sin el peso de la
    sobrecarga sobre el talón. Las claves PQ_h y PQ_v del caso solo se escriben si surcharge != 0.
    """
    B, H = toe + stem_t + heel, stem_h + base_t
    parts = [("vastago", gamma_c * stem_t * stem_h, toe + stem_t / 2),
             ("losa", gamma_c * B * base_t, B / 2),
             ("llave", gamma_c * key_w * key_d, key_offset + key_w / 2),
             ("suelo_sobre_talon", fill["gamma"] * heel * stem_h, toe + stem_t + heel / 2)]
    W = sum(p[1] for p in parts)
    MW = sum(p[1] * p[2] for p in parts)
    Dp = front_cover + key_d
    da = ratio * fill["phi"] if delta_a is None else delta_a
    db = ratio * found["phi"] if delta_b is None else delta_b
    fbase = m.tan(rad(db))
    ka_r, kp_r = rankine_ka(fill["phi"]), rankine_kp(found["phi"])
    ka_c, kp_c = coulomb_ka(fill["phi"], da), coulomb_kp(found["phi"], db)
    kph = kp_c * m.cos(rad(db))
    pa_r = 0.5 * ka_r * fill["gamma"] * H ** 2
    pa_c = 0.5 * ka_c * fill["gamma"] * H ** 2
    pah_c, pav_c = pa_c * m.cos(rad(da)), pa_c * m.sin(rad(da))
    pq_r = ka_r * surcharge * H  # Rankine: horizontal, sin componente vertical
    pq_c = ka_c * surcharge * H
    pqh_c, pqv_c = pq_c * m.cos(rad(da)), pq_c * m.sin(rad(da))
    pp_r = 0.5 * kp_r * found["gamma"] * Dp ** 2 + 2 * found["c"] * m.sqrt(kp_r) * Dp
    # Coulomb con cohesión por estados correspondientes: equivale a una adhesión a = c·tan δ / tan φ.
    tphi = m.tan(rad(found["phi"]))
    adh = found["c"] * fbase / tphi
    pph_cs = 0.5 * kph * found["gamma"] * Dp ** 2 + found["c"] * (kph - 1) / tphi * Dp
    ppv_cs = pph_cs * fbase + adh * Dp
    w_cs = passive_wedge(found["phi"], db, found["gamma"], found["c"], Dp, adh)
    w_0 = passive_wedge(found["phi"], db, found["gamma"], found["c"], Dp, 0.0)

    def case(pah, pav, pqh, pqv, pph, ppv):
        N = W + pav + pqv - ppv
        mr = MW + (pav + pqv) * B
        mo = pah * H / 3 + pqh * H / 2
        out = {"PA_h": pah, "PA_v": pav}
        if surcharge != 0:
            out.update({"PQ_h": pqh, "PQ_v": pqv})
        out.update({"PP_h": pph, "PP_v": ppv, "N": N,
                    "FS_deslizamiento": (N * fbase + base_adhesion * B + pph) / (pah + pqh),
                    "FS_deslizamiento_sin_pasivo": ((W + pav + pqv) * fbase + base_adhesion * B) / (pah + pqh),
                    "M_resistente": mr, "M_volcante": mo, "FS_volcamiento": mr / mo})
        return out

    return {
        "B": B, "H": H, "D_pasivo": Dp, "pesos": [{"parte": n, "W": w, "brazo": x} for n, w, x in parts],
        "W": W, "M_W": MW, "delta_activo": da, "delta_base": db,
        "K_A_rankine": ka_r, "K_P_rankine": kp_r, "K_A_coulomb": ka_c, "K_P_coulomb": kp_c, "K_Ph_coulomb": kph,
        "adhesion_estados_correspondientes": adh,
        "rankine": case(pa_r, 0.0, pq_r, 0.0, pp_r, 0.0),
        "coulomb_estados_correspondientes": case(pah_c, pav_c, pqh_c, pqv_c, pph_cs, ppv_cs),
        "coulomb_cuna_sin_adhesion": case(pah_c, pav_c, pqh_c, pqv_c, w_0[0], w_0[1]),
        "cuna_pasiva": {"con_adhesion": {"PP_h": w_cs[0], "PP_v": w_cs[1], "theta": w_cs[2]},
                        "sin_adhesion": {"PP_h": w_0[0], "PP_v": w_0[1], "theta": w_0[2]}},
    }


# ---------------------------------------------------------------------------- barrido sísmico
def seismic_sweep(H, gamma, phi, delta, khs, kv=0.0):
    f0 = 0.5 * gamma * H ** 2 * (1 - kv)
    pa = 0.5 * gamma * H ** 2 * coulomb_ka(phi, delta)
    rows = []
    for kh in khs:
        k = mo_kae(phi, delta, kh, kv)
        pae = None if k is None else f0 * k
        rows.append({"kh": kh, "psi": m.degrees(m.atan(kh / (1 - kv))), "KAE": k, "PAE": pae,
                     "dPAE": None if pae is None else pae - pa,
                     "dPAE_horizontal": None if pae is None else (pae - pa) * m.cos(rad(delta)),
                     "dPAE_seed_whitman": 0.5 * gamma * H ** 2 * 0.75 * kh})
    return {"PA_coulomb": pa, "kh_limite": m.tan(rad(phi)) * (1 - kv), "filas": rows}


# ---------------------------------------------------------------------------- tablestaca en voladizo
def simpson(f, a, b, n=600):
    h = (b - a) / n
    return h / 3 * (f(a) + f(b) + 4 * sum(f(a + (2 * i - 1) * h) for i in range(1, n // 2 + 1))
                    + 2 * sum(f(a + 2 * i * h) for i in range(1, n // 2)))


def integral(f, a, b, breaks):
    xs = sorted({a, b, *[x for x in breaks if a < x < b]})
    return sum(simpson(f, u, w) for u, w in zip(xs, xs[1:]))


def sheet_pile(*, L1, L2, gamma, gamma_sat, phi, gamma_w=9.81, fs_passive=1.0, gamma_sub=None):
    """Tablestaca en voladizo en arena homogénea; agua a L1 bajo el coronamiento, igual a ambos lados.

    gamma_sub (kN/m³), si se da, reemplaza a γ_sat − γ_w (caso sin agua: γ′ = γ).
    """
    ka, kp = rankine_ka(phi), rankine_kp(phi) / fs_passive
    gp = gamma_sat - gamma_w if gamma_sub is None else gamma_sub
    k = gp * (kp - ka)
    s1, s2 = ka * gamma * L1, ka * (gamma * L1 + gp * L2)
    L3 = s2 / k
    areas = [(0.5 * s1 * L1, L3 + L2 + L1 / 3), (s1 * L2, L3 + L2 / 2), (0.5 * (s2 - s1) * L2, L3 + L2 / 3),
             (0.5 * s2 * L3, 2 * L3 / 3)]
    P = sum(a for a, _ in areas)
    zbar = sum(a * x for a, x in areas) / P
    s5 = (gamma * L1 + gp * L2) * kp + gp * L3 * (kp - ka)
    A = [s5 / k, 8 * P / k, 6 * P * (2 * zbar * k + s5) / k ** 2, P * (6 * zbar * s5 + 4 * P) / k ** 2]
    q = lambda x: x ** 4 + A[0] * x ** 3 - A[1] * x ** 2 - A[2] * x - A[3]
    lo, hi = 0.0, 1.0
    while q(hi) < 0:
        hi *= 2
    for _ in range(200):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if q(mid) < 0 else (lo, mid)
    L4 = (lo + hi) / 2
    D = L3 + L4
    s3, s4 = k * L4, s5 + k * L4
    L5 = (s3 * L4 - 2 * P) / (s3 + s4)
    zp = m.sqrt(2 * P / k)
    Mmax = P * (zbar + zp) - k * zp ** 3 / 6
    L = L1 + L2

    # Comprobación independiente: presión neta por tramos y equilibrio integrado numéricamente.
    def net(z):
        if z <= L1:
            return ka * gamma * z
        if z <= L:
            return ka * (gamma * L1 + gp * (z - L1))
        y = z - L
        if y <= D - L5:
            return s2 - k * y
        top = s2 - k * (D - L5)
        return top + (s4 - top) * (y - (D - L5)) / L5

    br = [L1, L, L + L3, L + D - L5]
    F = integral(net, 0, L + D, br)
    Mpie = integral(lambda z: net(z) * (L + D - z), 0, L + D, br)
    z0 = L + L3 + zp
    V0 = integral(net, 0, z0, br)
    Mnum = integral(lambda z: net(z) * (z0 - z), 0, z0, br)
    return {"Ka": ka, "Kp": kp, "gamma_sumergido": gp, "sigma1": s1, "sigma2": s2, "L3": L3, "P": P, "zbar": zbar,
            "sigma5": s5, "A1": A[0], "A2": A[1], "A3": A[2], "A4": A[3], "L4": L4, "D": D,
            "sigma3": s3, "sigma4": s4, "L5": L5, "z_prima": zp, "z_Mmax_desde_coronamiento": z0, "Mmax": Mmax,
            "largo_total": L + D,
            "diagrama": [[0.0, 0.0], [L1, s1], [L, s2], [L + L3, 0.0], [L + D - L5, -s3 * (D - L5 - L3) / L4],
                         [L + D, s4]],
            "residuos": {"fuerza": F, "momento_al_pie": Mpie, "corte_en_z_Mmax": V0, "Mmax_numerico": Mnum}}


# ---------------------------------------------------------------------------- comprobaciones
def close(a, b, rel):
    return abs(a - b) <= rel * abs(b)


def comparacion(filas):
    """filas: {clave: (calculado, publicado, tolerancia_relativa)} -> bloque «comparacion»."""
    return {k: {"calculado": c, "publicado": p, "tolerancia_relativa": t} for k, (c, p, t) in filas.items()}


def check_comparacion(prefijo, bloque, checks):
    for k, v in bloque["comparacion"].items():
        checks.append((f"{prefijo}: {k} = {v['calculado']:.5g} (publicado {v['publicado']})",
                       close(v["calculado"], v["publicado"], v["tolerancia_relativa"])))


def main():
    parser = argparse.ArgumentParser(description="Oráculo público de la Parte 2 del diseño de muros.")
    parser.add_argument("--out", required=True, metavar="RUTA", help="archivo JSON del fixture a escribir")
    args = parser.parse_args()
    out, checks = {}, []

    # 1. Kramer (1996), Geotechnical Earthquake Engineering, ejemplo 11.1: H = 5 m, ρ = 1,76 Mg/m³, φ = 34°,
    # δ = 17°, muro vertical, relleno horizontal, kh = 0,15, kv = 0,075.
    g = 1.76 * 9.81
    ka, kae = coulomb_ka(34, 17), mo_kae(34, 17, 0.15, 0.075)
    assert kae is not None
    pa, pae = 0.5 * ka * g * 25, 0.5 * kae * g * 25 * (1 - 0.075)
    hres = (pa * 5 / 3 + (pae - pa) * 0.6 * 5) / pae
    calc = {"KA": ka, "PA": pa, "KAE": kae, "PAE": pae, "dPAE": pae - pa, "altura_resultante": hres,
            "M_volcante": pae * m.cos(rad(17)) * hres}
    pub = {"KA": (0.256, 0.005), "PA": (55.3, 0.005), "KAE": (0.362, 0.005), "PAE": (72.3, 0.005),
           "dPAE": (17.0, 0.02), "altura_resultante": (1.98, 0.01), "M_volcante": (137.0, 0.01)}
    out["kramer_ejemplo_11_1"] = {
        "fuente": "Kramer, S. L. (1996). Geotechnical Earthquake Engineering, ejemplo 11.1. Los datos del muro se "
                  "confirman en el ejemplo 11.3 del mismo libro (extracto en el material del curso).",
        "entradas": {"H": 5.0, "densidad": 1.76, "phi": 34.0, "delta": 17.0, "kh": 0.15, "kv": 0.075},
        "comparacion": {k: {"calculado": calc[k], "publicado": pub[k][0], "tolerancia_relativa": pub[k][1]} for k in pub},
    }
    checks += [(f"Kramer 11.1: {k} = {calc[k]:.5g} (publicado {pub[k][0]})", close(calc[k], pub[k][0], pub[k][1]))
               for k in pub]

    # 2. Das, Principles of Foundation Engineering: tablestaca en voladizo en suelo granular
    # (L1 = 2 m, L2 = 3 m, γ = 15,9, γsat = 19,33 kN/m³, φ′ = 32°). El libro redondea Ka = 0,307 y Kp = 3,25.
    d = sheet_pile(L1=2.0, L2=3.0, gamma=15.9, gamma_sat=19.33, phi=32.0)
    pub = {"Ka": (0.307, 0.002), "Kp": (3.25, 0.002), "sigma1": (9.763, 0.002), "sigma2": (18.53, 0.002),
           "L3": (0.66, 0.01), "P": (58.32, 0.005), "zbar": (2.23, 0.005), "sigma5": (214.66, 0.005),
           "A1": (7.66, 0.005), "A2": (16.65, 0.005), "A3": (151.93, 0.01), "A4": (230.72, 0.01),
           "L4": (4.8, 0.015), "D": (5.46, 0.015), "z_prima": (2.04, 0.005), "Mmax": (209.39, 0.005)}
    # El libro da L4 ≈ 4,8 m por tanteo. La raíz exacta de la cuártica que él mismo publica es 4,75 m.
    pq = lambda x: x ** 4 + 7.66 * x ** 3 - 16.65 * x ** 2 - 151.93 * x - 230.72
    lo, hi = 4.0, 5.5
    for _ in range(100):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if pq(mid) < 0 else (lo, mid)
    l4_pub = (lo + hi) / 2
    out["das_tablestaca_en_arena"] = {
        "fuente": "Das, B. M. Principles of Foundation Engineering, capítulo de tablestacas, ejemplo de tablestaca en "
                  "voladizo en suelo granular (ejemplo 9.1 en la 7.ª edición). Cifras leídas de una transcripción "
                  "docente del ejemplo; confirmar el número de ejemplo con el libro.",
        "entradas": {"L1": 2.0, "L2": 3.0, "gamma": 15.9, "gamma_sat": 19.33, "phi": 32.0, "gamma_w": 9.81},
        "comparacion": {k: {"calculado": d[k], "publicado": pub[k][0], "tolerancia_relativa": pub[k][1]} for k in pub},
        "L4_raiz_de_la_cuartica_publicada": l4_pub,
        "nota": "L4 y D se comparan con 1,5 %: el libro redondea L4 a 4,8 m por tanteo, y la raíz de su cuártica es "
                "4,75 m.",
        "residuos": d["residuos"],
    }
    checks.append((f"Das tablestaca: L4 = {d['L4']:.4f} frente a la raíz de la cuártica publicada, {l4_pub:.4f}",
                   close(d["L4"], l4_pub, 0.003)))
    checks += [(f"Das tablestaca: {k} = {d[k]:.5g} (publicado {pub[k][0]})", close(d[k], pub[k][0], pub[k][1]))
               for k in pub]

    # 3. Sintéticos (datos inventados) ------------------------------------------------------------
    s_fill, s_found = {"gamma": 19.0, "phi": 34.0, "c": 0.0}, {"gamma": 19.5, "phi": 30.0, "c": 8.0}
    s_geo = dict(stem_h=3.6, stem_t=0.4, base_t=0.5, toe=0.8, heel=1.6, key_d=0.4, key_w=0.4, key_offset=0.8,
                 gamma_c=24.0, front_cover=0.5)
    s_khs = [round(0.05 * i, 2) for i in range(15)]
    out["sintetico_s2_muro"] = {
        "nota": "Datos inventados. Solo regresión entre dos implementaciones.",
        "entradas": {**s_geo, "relleno": s_fill, "fundacion": s_found},
        **cantilever_wall(fill=s_fill, found=s_found, **s_geo),
        "sismo": {"entradas": {"H": 4.1, "gamma": 19.0, "phi": 34.0, "delta": 2 * 34.0 / 3, "kv": 0.05},
                  **seismic_sweep(4.1, 19.0, 34.0, 2 * 34.0 / 3, s_khs, kv=0.05)},
    }
    out["sintetico_s3_tablestaca"] = {
        "nota": "Datos inventados. Solo regresión entre dos implementaciones.",
        "entradas": {"L1": 1.5, "L2": 3.0, "gamma": 17.0, "gamma_sat": 19.5, "phi": 34.0, "gamma_w": 9.81},
        "fs_1": sheet_pile(L1=1.5, L2=3.0, gamma=17.0, gamma_sat=19.5, phi=34.0),
        "fs_pasivo_1_5": sheet_pile(L1=1.5, L2=3.0, gamma=17.0, gamma_sat=19.5, phi=34.0, fs_passive=1.5),
    }
    s3 = out["sintetico_s3_tablestaca"]
    none_rows = [x["kh"] for x in out["sintetico_s2_muro"]["sismo"]["filas"] if x["KAE"] is None]
    checks += [("S3: equilibrio con FS = 1 y con FS = 1,5", all(abs(s3[k]["residuos"]["fuerza"]) < 1e-6
                and abs(s3[k]["residuos"]["momento_al_pie"]) < 1e-6 for k in ("fs_1", "fs_pasivo_1_5"))),
               ("S3: reducir el pasivo aumenta la ficha", s3["fs_pasivo_1_5"]["D"] > s3["fs_1"]["D"]),
               (f"S2: el barrido tiene filas sin solución (kh = {none_rows})", len(none_rows) >= 1)]

    # 4. Muros en voladizo con factores de seguridad publicados (O12, O13, O14) ----------------------
    # Craig: el libro desprecia el pasivo y usa δ_b = 27°; la sobrecarga de 10 kPa es el caso D14. Para
    # que el roce del muro sea coherente con el de la base, δ_a = 27° (razón 0,75 de φ′ = 36°).
    craig_soil = {"gamma": 17.0, "phi": 36.0, "c": 0.0}
    craig_geo = dict(stem_h=5.0, stem_t=0.30, base_t=0.40, toe=0.95, heel=1.75, key_d=0.0, key_w=0.0,
                     key_offset=0.0, gamma_c=23.5, front_cover=0.0)
    craig = cantilever_wall(fill=dict(craig_soil), found=dict(craig_soil), delta_a=27.0, delta_b=27.0,
                            surcharge=10.0, **craig_geo)
    cr = craig["rankine"]
    out["craig_ejemplo_6_4"] = {
        "fuente": "Craig, R. F. Soil Mechanics, 7.ª ed., ejemplo 6.4 (a), pp. 189-190, enfoque tradicional (tabla "
                  "6.3). Pasivo despreciado, como en el libro.",
        "entradas": {**craig_geo, "relleno": dict(craig_soil), "fundacion": dict(craig_soil), "delta_a": 27.0,
                     "delta_b": 27.0, "sobrecarga": 10.0},
        **craig,
        "comparacion": comparacion({
            "V": (cr["N"], 212.3, 0.002),
            "M_V": (cr["M_resistente"], 397.3, 0.002),
            "P_A": (cr["PA_h"], 64.4, 0.005),
            "H_total": (cr["PA_h"] + cr["PQ_h"], 78.4, 0.005),
            "M_H": (cr["M_volcante"], 153.8, 0.005),
            "P_q": (cr["PQ_h"], 14.0, 0.01),
            "FS_volcamiento": (cr["FS_volcamiento"], 2.58, 0.01),
            "FS_deslizamiento_sin_pasivo": (cr["FS_deslizamiento_sin_pasivo"], 1.38, 0.01),
        }),
    }
    check_comparacion("Craig 6.4", out["craig_ejemplo_6_4"], checks)
    checks.append(("Craig 6.4: el pasivo es nulo (D_p = 0)", cr["PP_h"] == 0.0 and cr["PP_v"] == 0.0))

    # BS 8110: μ = 0,4 en la base, δ_b = atan(0,4); el roce del muro se toma igual (no interviene con Rankine).
    bs_angle = m.degrees(m.atan(0.4))
    bs_soil = {"gamma": 19.0, "phi": 30.0, "c": 0.0}
    bs = cantilever_wall(stem_h=5.0, stem_t=0.4, base_t=0.4, toe=0.7, heel=2.9, key_d=0.0, key_w=0.0,
                         key_offset=0.0, gamma_c=24.0, fill=dict(bs_soil), found=dict(bs_soil), front_cover=0.0,
                         delta_a=bs_angle, delta_b=bs_angle)
    out["bs8110_ejemplo_3_16"] = {
        "fuente": "«Design of reinforced concrete elements to BS 8110», ejemplo 3.16, pp. 125-126 (capítulo «Retaining "
                  "walls»). Fuente secundaria: autor y título exacto por confirmar.",
        "entradas": {"stem_h": 5.0, "stem_t": 0.4, "base_t": 0.4, "toe": 0.7, "heel": 2.9, "key_d": 0.0,
                     "key_w": 0.0, "key_offset": 0.0, "gamma_c": 24.0, "front_cover": 0.0,
                     "relleno": dict(bs_soil), "fundacion": dict(bs_soil), "delta_a": bs_angle,
                     "delta_b": bs_angle, "sobrecarga": 0.0},
        **bs,
        "comparacion": comparacion({
            "FS_deslizamiento_sin_pasivo": (bs["rankine"]["FS_deslizamiento_sin_pasivo"], 1.56, 0.01),
            "FS_volcamiento": (bs["rankine"]["FS_volcamiento"], 4.94, 0.01),
        }),
    }
    check_comparacion("BS 8110 3.16", out["bs8110_ejemplo_3_16"], checks)
    checks.append(("BS 8110 3.16: sin sobrecarga, la salida no trae PQ_h", "PQ_h" not in bs["rankine"]))

    # ASDIP: datos en pies y libras, convertidos a SI (1 ft = 0,3048 m; 1 pcf = 0,157087464 kN/m³).
    # Fricción de la base: (2/3)·φ2 = 22°; roce del muro: (2/3)·φ1, como la razón por omisión del oráculo.
    asd_soil = {"gamma": 125.0 * PCF, "phi": 32.0, "c": 0.0}
    asd_found = {"gamma": 125.0 * PCF, "phi": 33.0, "c": 0.0}
    asd_geo = dict(stem_h=8.0 * FT, stem_t=1.0 * FT, base_t=1.0 * FT, toe=1.0 * FT, heel=4.0 * FT,
                   key_d=0.0, key_w=0.0, key_offset=0.0, gamma_c=150.0 * PCF, front_cover=0.0)
    asd = cantilever_wall(fill=dict(asd_soil), found=dict(asd_found), delta_a=(2.0 / 3.0) * 32.0,
                          delta_b=(2.0 / 3.0) * 33.0, **asd_geo)
    out["asdip_ejemplo_2"] = {
        "fuente": "ASDIP, «Cantilever Stability Example» (2.0), manual de software; en unidades de EE. UU. "
                  "(convertidas a SI aquí).",
        "entradas": {**asd_geo, "relleno": dict(asd_soil), "fundacion": dict(asd_found),
                     "delta_a": (2.0 / 3.0) * 32.0, "delta_b": (2.0 / 3.0) * 33.0, "sobrecarga": 0.0},
        **asd,
        "comparacion": comparacion({
            "FS_volcamiento": (asd["rankine"]["FS_volcamiento"], 4.4, 0.01),
            "FS_deslizamiento_sin_pasivo": (asd["rankine"]["FS_deslizamiento_sin_pasivo"], 1.58, 0.01),
        }),
    }
    check_comparacion("ASDIP 2.0", out["asdip_ejemplo_2"], checks)

    # Tablestaca sin agua (S3 seco): γ′ = γ, sin pasivo reducido (FS_p = 1).
    seco = sheet_pile(L1=4.5, L2=0.0, gamma=17.0, gamma_sat=17.0, phi=34.0, gamma_sub=17.0)
    out["sintetico_s3_seco"] = {
        "nota": "Datos inventados. Solo regresión entre dos implementaciones.",
        "entradas": {"L1": 4.5, "L2": 0.0, "gamma": 17.0, "gamma_sat": 17.0, "gamma_sub": 17.0, "phi": 34.0,
                     "fs_pasivo": 1.0},
        "fs_1": seco,
    }
    r = seco["residuos"]
    checks += [
        ("S3 seco: fuerza neta nula (1e-9·P)", abs(r["fuerza"]) < 1e-9 * seco["P"]),
        ("S3 seco: momento al pie nulo (1e-9·P·(H+D))", abs(r["momento_al_pie"]) < 1e-9 * seco["P"] * (4.5 + seco["D"])),
        ("S3 seco: corte en la profundidad de M_máx nulo (1e-9·P)", abs(r["corte_en_z_Mmax"]) < 1e-9 * seco["P"]),
        ("S3 seco: M_máx integrado igual a la cuártica (1e-9)", close(r["Mmax_numerico"], seco["Mmax"], 1e-9)),
        ("S3 seco: γ′ = γ", seco["gamma_sumergido"] == 17.0),
        ("S3 seco: σ′₁ = σ′₂ con L2 = 0", close(seco["sigma1"], seco["sigma2"], 1e-12)),
    ]

    Path(args.out).write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    bad = [name for name, ok in checks if not ok]
    for name, ok in checks:
        print("OK  " if ok else "FALLA", name)
    print(f"{len(checks) - len(bad)}/{len(checks)} comprobaciones; fixture escrito en {args.out}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
