#!/usr/bin/env python3
"""Oráculo público del diseño de muros berlineses con dos filas de anclajes (Parte 1, bloque MB).

Segunda implementación de las ecuaciones del contrato (briefs/08_CONTRATOS_MB.md, §2), escrita sin
importar el código del motor. Calcula:
  1. el Ejemplo de Diseño 1 de FHWA-IF-99-015 (apéndice A), con sus valores publicados (O1);
  2. el caso sintético S1, con datos inventados, para la regresión entre implementaciones (O4).

Uso:
    python3 oraculo.py --out RUTA    # escribe el fixture (FHWA y S1) en RUTA y comprueba los valores publicados

Las resultantes y el momento del voladizo se integran numéricamente sobre el diagrama, de modo que
no dependen de los coeficientes cerrados (2/3, 23/48, 3/16, 13/54) de la guía.
"""
import argparse
import json
import math as m
import sys
from pathlib import Path

# Perfiles W de AISC Shapes Database v16.0: nombre, Sx (in³), d (in), bf (in). Orden por Sx.
PROFILES = [("W16x26", 38.4, 15.7, 5.50), ("W14x30", 42.0, 13.8, 6.73), ("W16x31", 47.2, 15.9, 5.53),
            ("W18x35", 57.6, 17.7, 6.00), ("W18x40", 68.4, 17.9, 6.02)]
SMTS_STRAND = 260.7  # kN, torón de 15 mm Grado 270 (FHWA tabla 10: 3 torones, 0,6 SMTS = 469 kN)


def simpson(f, a, b, n=4000):
    h = (b - a) / n
    return h / 3 * (f(a) + f(b) + 4 * sum(f(a + (2 * i - 1) * h) for i in range(1, n // 2 + 1))
                    + 2 * sum(f(a + 2 * i * h) for i in range(1, n // 2)))


def integral(f, a, b, breaks):
    xs = sorted({a, b, *[x for x in breaks if a < x < b]})
    return sum(simpson(f, u + 1e-13, w - 1e-13) for u, w in zip(xs, xs[1:]))


def ceil_step(v, step):
    return m.ceil(v / step - 1e-9) * step


class Wall:
    """Muro de dos filas de anclajes en arena, diagrama trapezoidal de FHWA fig. 24b."""

    def __init__(self, H, z1, z2, gamma1, phi1, gamma2=None, phi2=None, b=0.6, qs=0.0):
        self.H, self.z1, self.z2, self.g1, self.phi1 = H, z1, z2, gamma1, phi1
        self.g2, self.phi2 = gamma2 or gamma1, phi2 or phi1
        self.b, self.qs = b, qs
        self.H1, self.H2, self.H3 = z1, z2 - z1, H - z2
        self.Ka1 = m.tan(m.radians(45 - phi1 / 2)) ** 2
        self.Ka2 = m.tan(m.radians(45 - self.phi2 / 2)) ** 2
        self.Kp2 = m.tan(m.radians(45 + self.phi2 / 2)) ** 2
        self.P_app = 0.65 * self.Ka1 * gamma1 * H ** 2
        self.P_rankine = 0.5 * self.Ka1 * gamma1 * H ** 2
        self.pe = self.P_app / (H - self.H1 / 3 - self.H3 / 3)
        self.ps = self.Ka1 * qs
        self.za, self.zb = 2 * self.H1 / 3, H - 2 * self.H3 / 3
        mid1, mid2 = (z1 + z2) / 2, (z2 + H) / 2
        I = lambda a, c: integral(self.p, a, c, [self.za, self.zb])
        self.TH1, self.TH2, self.R = I(0, mid1), I(mid1, mid2), I(mid2, H)
        self.M1 = integral(lambda z: self.p(z) * (z1 - z), 0, z1, [self.za])
        self.M23 = (self.pe + self.ps) * max(self.H2, self.H3) ** 2 / 10
        self.Mmax = max(self.M1, self.M23)

    def p(self, z):
        if z < self.za:
            e = self.pe * z / self.za
        elif z <= self.zb:
            e = self.pe
        else:
            e = self.pe * (self.H - z) / (self.H - self.zb)
        return e + self.ps

    def pressures(self):
        keys = ["Ka1", "Ka2", "Kp2", "P_app", "P_rankine", "pe", "ps", "za", "zb", "TH1", "TH2", "R", "M1", "M23", "Mmax"]
        return {k: getattr(self, k) for k in keys}

    def design(self, s, theta, *, q_ult=70.0, fs_bond=2.0, lb_min=4.5, lb_max=12.0, lb_step=0.5, lf_min=4.5,
               cover_min=4.5, fs_passive=1.5, broms="fhwa", count="ceil", fy=345.0, fb_ratio=0.55,
               clearance_mm=100.0, wall_length=100.0):
        # clearance_mm es la holgura total del diámetro = 2·radial_clearance·1000 (contrato §5, pile.radial_clearance);
        # la holgura radial de 0,05 m de FHWA y de S1 da 100 mm.
        t, a = m.radians(theta), m.radians(45 + self.phi1 / 2)
        chi = max(1.5, self.H / 5)
        n = m.ceil(wall_length / s - 1e-12) if count == "ceil" else wall_length / s
        DL = [T * s / m.cos(t) for T in (self.TH1, self.TH2)]
        Lcr = [(self.H - z) * m.cos(a) / m.sin(a + t) for z in (self.z1, self.z2)]
        Lf_geom = [lc + chi / m.sin(a + t) for lc in Lcr]
        Lb_req = [d * fs_bond / q_ult for d in DL]
        Lb = [max(lb_min, ceil_step(v, lb_step)) if lb_step else max(lb_min, v) for v in Lb_req]
        Lf = [max(lf_min, v) for v in Lf_geom]
        if theta == 0:  # MB-15 con θ = 0: c = z₁, sin corrección (extensión del dominio, enmienda MB-E4)
            cover = self.z1
        else:  # recubrimiento del centro del bulbo superior, MB-15
            Lf[0] = max(Lf[0], (cover_min - self.z1) / m.sin(t) - Lb[0] / 2)
            cover = self.z1 + (Lf[0] + Lb[0] / 2) * m.sin(t)
        Rs = self.R * s
        if broms == "fhwa":  # pasivo sobre 3b con FS, menos el activo sobre b bajo el fondo (FHWA §5.5.3)
            # MB-E16 punto 4: la presión activa bajo el fondo incluye la sobrecarga, K_A2·(q + γ₁·H + γ₂·z).
            A = self.b * self.g2 / 2 * (3 * self.Kp2 / fs_passive - self.Ka2)
            B = self.b * self.Ka2 * (self.g1 * self.H + self.qs)
            D = (B + m.sqrt(B * B + 4 * A * Rs)) / (2 * A)
        elif broms == "sin_activo":  # MB-20: pasivo sin activo bajo el fondo (FHWA §5.5.2.1, Broms 1965)
            D = m.sqrt(fs_passive * Rs / (1.5 * self.Kp2 * self.g2 * self.b))
        else:
            raise ValueError(broms)
        D_adopt = ceil_step(D, 0.5)
        active = self.b * self.Ka2 * ((self.g1 * self.H + self.qs) * D_adopt + self.g2 * D_adopt ** 2 / 2)
        fs_adopt = 1.5 * self.Kp2 * self.g2 * self.b * D_adopt ** 2 / (Rs + (active if broms == "fhwa" else 0.0))
        M = self.Mmax * s
        S_req = 1000 * M / (fb_ratio * fy)  # cm³
        prof = next((p for p in PROFILES if p[1] * 2.54 ** 3 >= S_req
                     and m.hypot(p[2], p[3]) * 25.4 <= self.b * 1000 - clearance_mm), None)
        strands = [m.ceil(d / (0.6 * SMTS_STRAND) - 1e-12) for d in DL]
        reasons = []
        if max(Lb) > lb_max + 1e-9:
            reasons.append("bulbo_mayor_que_maximo")
        if cover < cover_min - 1e-9:
            reasons.append("recubrimiento_insuficiente")
        if prof is None:
            reasons.append("sin_perfil")
        if s < 3 * self.b - 1e-9:
            reasons.append("espaciamiento_menor_que_3b")
        ok = not reasons
        L = [Lf[i] + Lb[i] for i in (0, 1)]
        return {
            "s": s, "theta": theta, "n_pilas": n, "n_anclajes": 2 * n, "DL": DL,
            "V": [d * m.sin(t) for d in DL], "chi": chi, "L_cruce": Lcr, "Lf_geom": Lf_geom, "Lf": Lf,
            "Lb_req": Lb_req, "Lb": Lb, "L_total": L, "recubrimiento": cover, "R_pila": Rs, "D_min": D,
            "D_adoptado": D_adopt, "FS_D_adoptado": fs_adopt, "M_pila": M, "S_req_cm3": S_req,
            "perfil": prof[0] if prof else None, "Sx_cm3": prof[1] * 2.54 ** 3 if prof else None,
            "torones": strands, "factible": ok, "razones": reasons,
            "perforacion_anclajes": n * sum(L) if ok else None, "perforacion_pilas": n * (self.H + D) if ok else None,
            "total": n * (self.H + D + sum(L)) if ok else None,
            "total_D_adoptado": n * (self.H + D_adopt + sum(L)) if ok else None,
        }


def sweep(w, **kw):
    return [w.design(i / 10, t, **kw) for i in range(20, 37, 2) for t in range(10, 31, 5)]


def best(rows):
    ok = [r for r in rows if r["factible"]]
    return min(ok, key=lambda r: (r["total"], r["s"], r["theta"]))


def close(a, b, rel):
    return abs(a - b) <= rel * abs(b)


def main():
    parser = argparse.ArgumentParser(description="Oráculo público del diseño de muros (FHWA ej. 1 y S1).")
    parser.add_argument("--out", required=True, metavar="RUTA", help="archivo JSON del fixture a escribir")
    args = parser.parse_args()
    out, checks = {}, []

    # 1. FHWA-IF-99-015, apéndice A, Ejemplo de Diseño 1 -----------------------------------------
    f = Wall(H=10.0, z1=2.5, z2=6.25, gamma1=18.0, phi1=33.0, b=0.6, qs=11.0)
    t = m.radians(15)
    a = m.radians(45 + 33 / 2)
    calc = {"pe": f.pe, "ps": f.ps, "TH1": f.TH1, "TH2": f.TH2, "R": f.R, "M1": f.M1, "M23": f.M23,
            "DL1": f.TH1 * 2.5 / m.cos(t), "DL2": f.TH2 * 2.5 / m.cos(t),
            "Lb_req_max": f.TH2 * 2.5 / m.cos(t) * 2.0 / 100.0,
            "Sreq_grado50_m3": f.Mmax * 2.5 / (0.55 * 345e3), "Sreq_grado36_m3": f.Mmax * 2.5 / (0.55 * 248e3),
            "Lf1_geom": ((10 - 2.5) * m.cos(a) + 2.0) / m.sin(a + t),
            "Lf2_geom": ((10 - 6.25) * m.cos(a) + 2.0) / m.sin(a + t),
            "T_adm_3_torones": 0.6 * 3 * SMTS_STRAND,
            "diametro_min_mm": m.hypot(2 * 93 + 150, 305)}
    pub = {"pe": (43.6, 0.005), "ps": (3.2, 0.03), "TH1": (168, 0.005), "TH2": (172, 0.005), "R": (37, 0.02),
           "M1": (76, 0.01), "M23": (66, 0.01), "DL1": (435, 0.005), "DL2": (445, 0.005), "Lb_req_max": (8.9, 0.01),
           "Sreq_grado50_m3": (0.001001, 0.01), "Sreq_grado36_m3": (0.001393, 0.01),
           "Lf1_geom": (5.7, 0.01), "Lf2_geom": (3.9, 0.01), "T_adm_3_torones": (469, 0.002),
           "diametro_min_mm": (454, 0.002)}
    out["fhwa_ejemplo_1"] = {
        "fuente": "FHWA-IF-99-015 (GEC 4), apéndice A, Design Example 1; largos libres de la figura A-3",
        "entradas": {"H": 10.0, "z": [2.5, 6.25], "gamma": 18.0, "phi": 33.0, "qs": 11.0, "s": 2.5, "theta": 15,
                     "q_ult": 100.0, "fs_bulbo": 2.0, "margen_normal": 2.0},
        "comparacion": {k: {"calculado": calc[k], "publicado": pub[k][0], "tolerancia_relativa": pub[k][1]} for k in pub},
        "nota": "El ejemplo redondea TH y M antes de seguir; por eso DL y Sreq se comparan con 0,5 % y 1 %. "
                "El empotramiento del ejemplo (2,0 m) usa Wang-Reese, no Broms: no sirve de oráculo de Broms.",
    }
    checks += [(f"FHWA ej. 1: {k} = {calc[k]:.5g} (publicado {pub[k][0]})", close(calc[k], pub[k][0], pub[k][1])) for k in pub]

    # 2. Caso sintético S1: datos inventados, para pruebas que sí pueden ir al repositorio ---------
    s1 = Wall(H=8.0, z1=1.8, z2=5.0, gamma1=19.0, phi1=32.0, gamma2=20.0, phi2=36.0, b=0.6, qs=10.0)
    s1_rows = sweep(s1, q_ult=75.0)
    out["sintetico_s1"] = {
        "nota": "Datos inventados (no son de un curso ni de una obra). Solo regresión entre dos implementaciones.",
        "entradas": {"H": 8.0, "z": [1.8, 5.0], "gamma": [19.0, 20.0], "phi": [32.0, 36.0], "b": 0.6, "qs": 10.0,
                     "q_ult": 75.0, "fs_bulbo": 2.0, "fs_pasivo": 1.5},
        "presiones": s1.pressures(), "inicial": s1.design(2.4, 15, q_ult=75.0), "optimo": best(s1_rows),
        "inicial_broms_clase": s1.design(2.4, 15, q_ult=75.0, broms="sin_activo"),
        "inicial_bulbo_sin_redondeo": s1.design(2.4, 15, q_ult=75.0, lb_step=0),
        "factibles": sum(r["factible"] for r in s1_rows), "alternativas": s1_rows,
    }
    checks += [("S1: equilibrio TH1+TH2+R = P_app + ps·H", close(s1.TH1 + s1.TH2 + s1.R, s1.P_app + s1.ps * s1.H, 1e-9)),
               ("S1: hay factibles e infactibles", 0 < sum(r["factible"] for r in s1_rows) < 45)]

    Path(args.out).write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    bad = [name for name, ok in checks if not ok]
    for name, ok in checks:
        print("OK  " if ok else "FALLA", name)
    print(f"{len(checks) - len(bad)}/{len(checks)} comprobaciones; fixture escrito en {args.out}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
