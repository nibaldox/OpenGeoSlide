#!/usr/bin/env python3
"""Oráculo público de los casos de verificación del muro continuo anclado (formato 0.3, MB3-E9 E-7).

Un solo lugar para las cifras publicadas de los seis casos E a J: cada cifra con su valor, su tolerancia (la de las pruebas del
motor: `crates/ogs-wall/tests/mb3a_published.rs`, `mb3d_basal_published.rs` y `mb3b_rows.rs`), la ruta de su valor en el informe de
`ogs wall` y la fuente con su página. `tools/gen_cases.py` lee este archivo y genera `cases/*.json`; ningún otro sitio repite estos
números. Solo cifras y citas: ningún texto ni figura de los libros.

Qué es independiente y qué no:
  - Das 9.5, NYSDOT, Das 10.3 y Caltrans: el script recalcula la cifra con la fórmula cerrada del libro, sin importar el motor, y la
    compara con lo publicado (comprobaciones de la salida). Es lo que hace un oráculo.
  - USS p. 116 y el FHWA ej. 1: la cifra publicada no se recalcula aquí (USS necesita la lectura de una carta, y el FHWA lo hace
    `oraculo.py`); `test_oraculo_mb3.py` fija que las del FHWA son las de `oraculo.py`.

Conversiones exactas de los libros (las de E0-a): ft → m, pcf → kN/m³, psf → kPa, kip/ft → kN/m.

Uso:
    python3 oraculo_mb3.py --out RUTA    # escribe los seis bloques en RUTA y comprueba lo que se puede recalcular

Cada bloque: `fuente` (referencia y páginas), `documento` (archivo del caso en `crates/ogs-wall/tests/data`), `comparacion`
(`clave` → `publicado` y `tolerancia_absoluta` en la unidad del informe, `tolerancia_relativa` = tolerancia absoluta / publicado,
`unidad`, `ruta`, `fuente`, `pagina`, `nota`) y las cifras del libro que el caso no compara (`no_comparadas`).
"""
import argparse
import json
import math as m
import sys
from pathlib import Path

FT = 0.3048
PCF = 0.1570874638
PSF = 0.04788025898
KIP_FT = 14.5939029

def _arriba(x, cifras=6):
    """`x` con `cifras` cifras significativas, redondeado hacia arriba: la fracción escrita nunca es más estricta que la exacta."""
    exponente = m.floor(m.log10(x)) - cifras + 1
    return float(f"{m.ceil(round(x / 10 ** exponente, 6)) * 10 ** exponente:.{cifras}g}")


def cifra(publicado, unidad, ruta, fuente, pagina, *, abs_=None, rel=None, nota=None):
    """Una cifra publicada. La tolerancia se da absoluta (media cifra impresa, o la de la prueba del motor) o relativa; la relativa
    de una absoluta es `abs / publicado` con seis cifras significativas, redondeada hacia arriba."""
    assert (abs_ is None) != (rel is None), "una tolerancia, absoluta o relativa"
    return {"publicado": publicado, "tolerancia_absoluta": abs_,
            "tolerancia_relativa": rel if rel is not None else _arriba(abs_ / publicado),
            "unidad": unidad, "ruta": ruta, "fuente": fuente, "pagina": pagina, "nota": nota}


def kn_m(kip_ft):
    """La cifra del libro en kN/m, con tres decimales (lo que se muestra); las tolerancias se convierten sin redondear."""
    return round(kip_ft * KIP_FT, 3)


# ---------------------------------------------------------------------------- las seis fuentes
FHWA = "FHWA ej. 1"
FHWA_FIG = "FHWA ej. 1, fig. A-3"
DAS95 = "Das ej. 9.5"
NYSDOT = "NYSDOT GDP-11"
DAS103 = "Das ej. 10.3"
USS = "USS, cofferdam 1"
CALTRANS = "Caltrans ej. 10-2"

BLOQUES = {
    "mb3e_fhwa_ejemplo_1": {
        "fuente": "FHWA-IF-99-015, Ground Anchors and Anchored Systems (GEC 4), apéndice A, ejemplo de diseño 1, pp. A-5 a A-9; "
                  "largos libres de la figura A-3 (p. A-8).",
        "documento": "mb3e_fhwa_ejemplo_1",
        # Publicadas que el informe 0.3 no da: S_req del grado 50 (m³ → cm³, el documento no declara `structure`), la carga admisible
        # de 3 torones (kN) y el diámetro mínimo de perforación (mm).
        "no_comparadas": {"Sreq_grado50": 1001.0, "T_adm_3_torones": 469, "diametro_min_mm": 454},
        "comparacion": {
            # Las del caso A (`oraculo.py`), con las rutas del informe 0.3 y la página del apéndice A de cada una (MB3-E13 H-B1: la hoja impresa A-5 a A-9).
            "pe": cifra(43.6, "kPa", "pressure.pe", FHWA, "p. A-5", rel=0.005),
            "ps": cifra(3.2, "kPa", "pressure.ps", FHWA, "p. A-5", rel=0.03),
            "TH1": cifra(168, "kN/m", "loads.tributary.anchors[0]", FHWA, "p. A-6", rel=0.005),
            "TH2": cifra(172, "kN/m", "loads.tributary.anchors[1]", FHWA, "p. A-6", rel=0.005),
            "R": cifra(37, "kN/m", "loads.tributary.seal", FHWA, "p. A-7", rel=0.02),
            "M1": cifra(76, "kN·m/m", "wall.moments.m1_cantilever", FHWA, "p. A-6", rel=0.01),
            "M23": cifra(66, "kN·m/m", "wall.moments.pl2_10_envelope", FHWA, "p. A-6", rel=0.01),
            "DL1": cifra(435, "kN", "rows[0].design_load", FHWA, "p. A-7", rel=0.005),
            "DL2": cifra(445, "kN", "rows[1].design_load", FHWA, "p. A-7", rel=0.005),
            "Lb_req_max": cifra(8.9, "m", "rows[1].bond_required", FHWA, "p. A-9", rel=0.01),
            "Lf1_geom": cifra(5.7, "m", "rows[0].unbonded_geometric", FHWA_FIG, "p. A-8", rel=0.01),
            "Lf2_geom": cifra(3.9, "m", "rows[1].unbonded_geometric", FHWA_FIG, "p. A-8", rel=0.01),
        },
    },
    "mb3e_das_ejemplo_9_5": {
        "fuente": "Das, B. M., Principles of Foundation Engineering, 7.ª ed. (SI), ejemplo 9.5, pp. 463-464.",
        "documento": "mb3e_das_ejemplo_9_5",
        "comparacion": {
            # Rankine activo en la napa (3,05 m) y en el dragado (9,15 m), con el agua al mismo nivel a ambos lados.
            "sigma1": cifra(16.27, "kPa", "pressure.rankine_diagram[0][3]", DAS95, "p. 463", abs_=0.005),
            "sigma2": cifra(35.97, "kPa", "pressure.rankine_diagram[1][3]", DAS95, "p. 463", abs_=0.005),
        },
    },
    "mb3e_nysdot_gdp11": {
        "fuente": "NYSDOT, Geotechnical Design Procedure GDP-11 «Flexible Wall Systems», rev. 4 (2015), apéndice F, ejemplo en SI, "
                  "pp. F-3 a F-5.",
        "documento": "mb3e_nysdot_gdp11",
        "no_comparadas": {"KA": 0.31},
        "comparacion": {
            # El libro redondea K_A a 0,31 (Rankine con φ′ = 32° da 0,3073): la tolerancia es el redondeo de K_A (0,005/0,31).
            "p1": cifra(5.19, "kPa", "pressure.ps", NYSDOT, "p. F-3", rel=0.016,
                        nota="El libro redondea K_A a 0,31; el motor no (0,3073): tolerancia = 0,005/0,31."),
            "p2": cifra(39.46, "kPa", "pressure.rankine_diagram[0][3]", NYSDOT, "p. F-3", rel=0.016,
                        nota="Misma tolerancia que p_1."),
        },
    },
    "mb3e_das_ejemplo_10_3": {
        "fuente": "Das, B. M., Principles of Foundation Engineering, 7.ª ed. (SI), ejemplo 10.3, pp. 523-524, ec. 10.16 (p. 521; "
                  "Chang, 2000).",
        "documento": "mb3e_das_ejemplo_10_3",
        "comparacion": {
            "fs": cifra(2.86, "", "basal.fs", DAS103, "pp. 523-524", abs_=0.005),
        },
    },
    "mb3e_uss_p116": {
        "fuente": "United States Steel, Steel Sheet Piling Design Manual (1984), cofferdam, problema 1, pp. 114-116.",
        "documento": "mb3e_uss_p116",
        "comparacion": {
            "fs": cifra(2.05, "", "basal.fs", USS, "p. 116", abs_=0.006,
                        nota="El agua del lado excavado a igual nivel que la napa, como el libro."),
        },
    },
    "mb3e_caltrans_ejemplo_10_2": {
        "fuente": "Caltrans, Trenching and Shoring Manual, cap. 10 (jul. 2025), ejemplo 10-2, pp. 10-20 y 10-21.",
        "documento": "mb3e_caltrans_ejemplo_10_2",
        "comparacion": {
            "fs": cifra(1.54, "", "basal.fs", CALTRANS, "pp. 10-20 y 10-21", abs_=0.005),
            # Cifras intermedias del libro en kip/ft, convertidas a kN/m; cada una con la tolerancia de la prueba del motor.
            "W": cifra(kn_m(37.8), "kN/m", "basal.terms.weight", CALTRANS, "pp. 10-20 y 10-21", abs_=0.05 * KIP_FT,
                       nota="Publicada en kip/ft (37,8)."),
            "qb": cifra(kn_m(3.15), "kN/m", "basal.terms.surcharge_load", CALTRANS, "pp. 10-20 y 10-21", abs_=0.005 * KIP_FT,
                        nota="Publicada en kip/ft (3,15)."),
            "S": cifra(kn_m(15.0), "kN/m", "basal.terms.shear_resistance", CALTRANS, "pp. 10-20 y 10-21", abs_=0.05 * KIP_FT,
                       nota="Publicada en kip/ft (15,0)."),
            "Q": cifra(kn_m(26.0), "kN/m", "basal.terms.driving", CALTRANS, "pp. 10-20 y 10-21", abs_=0.06 * KIP_FT,
                       nota="Publicada en kip/ft (26,0), ±0,06 (media cifra más margen, E8 D-4): el valor exacto es 25,95."),
            "resistencia": cifra(kn_m(40.0), "kN/m", "basal.terms.resisting", CALTRANS, "pp. 10-20 y 10-21", abs_=0.15 * KIP_FT,
                                 nota="El libro escribe «≈ 40,0» kip/ft; el exacto es 39,9."),
        },
    },
}


def _cerca(a, b, tol):
    return abs(a - b) <= tol


def comprobaciones():
    """Recalculos independientes (fórmulas cerradas de los libros). Devuelve [(nombre, ok)]."""
    out = []
    comp = {k: v["comparacion"] for k, v in BLOQUES.items()}
    # Das ej. 9.5: Rankine activo, φ′ = 30°, γ = 16 sobre la napa (3,05 m) y γ′ = 19,5 − 9,81 bajo ella hasta 9,15 m.
    ka = m.tan(m.radians(45 - 30 / 2)) ** 2
    s1 = ka * 16.0 * 3.05
    s2 = s1 + ka * (19.5 - 9.81) * (9.15 - 3.05)
    d = comp["mb3e_das_ejemplo_9_5"]
    out += [(f"Das 9.5: σ′_1 = {s1:.4f} (publicado {d['sigma1']['publicado']})", _cerca(s1, d["sigma1"]["publicado"], d["sigma1"]["tolerancia_absoluta"])),
            (f"Das 9.5: σ′_2 = {s2:.4f} (publicado {d['sigma2']['publicado']})", _cerca(s2, d["sigma2"]["publicado"], d["sigma2"]["tolerancia_absoluta"]))]
    # NYSDOT: con el K_A redondeado del libro (0,31) el libro mismo da 5,19 y 39,46 (K_A·q y K_A·γ·H).
    n = comp["mb3e_nysdot_gdp11"]
    kab = BLOQUES["mb3e_nysdot_gdp11"]["no_comparadas"]["KA"]
    p1, p2 = kab * 16.75, kab * 19.0 * 6.7
    out += [(f"NYSDOT: p_1 = {p1:.4f} con el K_A del libro (publicado {n['p1']['publicado']})", _cerca(p1, n["p1"]["publicado"], 0.005)),
            (f"NYSDOT: p_2 = {p2:.4f} con el K_A del libro (publicado {n['p2']['publicado']})", _cerca(p2, n["p2"]["publicado"], 0.005))]
    # Das ej. 10.3 (ec. 10.16, Chang): B′ = T = 1,5 m, 5,14·c·(1 + 0,2·B″/L) + c·H/B′ sobre γ·H, con B″ = √2·B′.
    c, h, t, g, length = 30.0, 5.5, 1.5, 17.0, 20.0
    fs = (5.14 * c * (1 + 0.2 * m.sqrt(2) * t / length) + c * h / t) / (g * h)
    f = comp["mb3e_das_ejemplo_10_3"]["fs"]
    out.append((f"Das 10.3: FS = {fs:.4f} (publicado {f['publicado']}; recálculo de E0-a 2,8607)", _cerca(fs, f["publicado"], f["tolerancia_absoluta"]) and _cerca(fs, 2.8607, 1e-4)))
    # Caltrans: el FS del libro es la razón entre la resistencia y el empuje (kip/ft impresos: 40,0 / 26,0 = 1,538).
    k = comp["mb3e_caltrans_ejemplo_10_2"]
    fs_c = k["resistencia"]["publicado"] / k["Q"]["publicado"]
    out.append((f"Caltrans: 40,0 / 26,0 = {fs_c:.4f} (FS publicado {k['fs']['publicado']})", _cerca(fs_c, k["fs"]["publicado"], k["fs"]["tolerancia_absoluta"])))
    # Las tolerancias relativas son absoluta/publicada (o la relativa dada), siempre una fracción.
    for bloque, datos in comp.items():
        for clave, fila in datos.items():
            ok = 0 < fila["tolerancia_relativa"] <= 0.03 and fila["publicado"] > 0
            if fila["tolerancia_absoluta"] is not None:
                exacta = fila["tolerancia_absoluta"] / fila["publicado"]
                ok = ok and exacta <= fila["tolerancia_relativa"] <= exacta * (1 + 1e-5)  # seis cifras, hacia arriba
            out.append((f"{bloque}.{clave}: tolerancia relativa {fila['tolerancia_relativa']:.4g}", ok))
    return out


def main():
    parser = argparse.ArgumentParser(description="Oráculo público de los casos 0.3 del muro continuo anclado.")
    parser.add_argument("--out", required=True, metavar="RUTA", help="archivo JSON a escribir")
    args = parser.parse_args()
    Path(args.out).write_text(json.dumps(BLOQUES, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    checks = comprobaciones()
    for nombre, ok in checks:
        print("OK  " if ok else "FALLA", nombre)
    bad = [n for n, ok in checks if not ok]
    print(f"{len(checks) - len(bad)}/{len(checks)} comprobaciones; fixture escrito en {args.out}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
