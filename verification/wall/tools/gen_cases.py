"""Genera los casos de verificación de muros (`verification/wall/cases/*.json`, MB-E28) desde los oráculos públicos.

Los valores publicados y las tolerancias salen de un solo sitio: el bloque `comparacion` que escriben `oraculo.py` (FHWA),
`oraculo_t1.py` (Kramer, Das y Craig) y `oraculo_mb3.py` (los seis casos 0.3, E a J). Este script no tiene números propios salvo una
conversión de unidades (S_req, de m³ a cm³, la unidad del informe). Lo que pone el script es lo que el oráculo no sabe: el rótulo con
subíndices y los motivos de lo que no se publica; y, para los cuatro primeros casos, la ruta de cada valor en el informe JSON de
`ogs wall`, la unidad y la fuente. Los casos 0.3 traen ruta, unidad, tolerancia, fuente y página del propio `oraculo_mb3.py`.

Uso:
    env -u PYTHONPATH -u PYTHONHOME python3 verification/wall/tools/gen_cases.py [--out verification/wall/cases]

Con `--out`, escribe un JSON por caso (UTF-8, sangría de 2, sin escapar la tilde, un salto de línea final). La prueba
`test_gen_cases.py` regenera en un directorio temporal y compara byte a byte con lo versionado.

Rutas (`path`): puntos para entrar en un objeto, `[n]` para un elemento de una lista y `[clave=valor]` para el elemento cuyo
campo `clave` escrito como texto es `valor` (`stability.cases[id=rankine].normal`, `seismic.rows[kh=0.15].kae`).
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
WALL_DIR = HERE.parent
CASES_DIR = WALL_DIR / "cases"
EXAMPLES = "apps/web/src/wall/examples"


def _entorno():
    env = dict(os.environ)
    env.pop("PYTHONPATH", None)
    env.pop("PYTHONHOME", None)
    return env


def cargar_oraculos():
    """Corre los tres oráculos en un directorio temporal y devuelve sus bloques (FHWA, Kramer, Das, Craig y los seis 0.3)."""
    with tempfile.TemporaryDirectory() as tmp:
        bloques = {}
        for script, nombre in (("oraculo.py", "oraculo_mb.json"), ("oraculo_t1.py", "oraculo_mb2.json"), ("oraculo_mb3.py", "oraculo_mb3.json")):
            salida = Path(tmp) / nombre
            r = subprocess.run([sys.executable, str(WALL_DIR / script), "--out", str(salida)],
                               env=_entorno(), capture_output=True, text=True)
            if r.returncode != 0:
                raise RuntimeError(f"{script} falló:\n{r.stdout}{r.stderr}")
            bloques.update(json.loads(salida.read_text(encoding="utf-8")))
    return bloques


def _check(codigo, clave, label, unit, path, published_by, note=None, factor=None):
    return {"codigo": codigo, "clave": clave, "label": label, "unit": unit, "path": path,
            "published_by": published_by, "note": note, "factor": factor}


def _check03(codigo, clave, label, note=None):
    """Un check de un caso 0.3: la ruta, la unidad y la fuente con su página las da `oraculo_mb3.py`."""
    return _check(codigo, clave, label, None, None, None, note)


def _excluido(codigo, clave, label, unit, reason):
    return {"codigo": codigo, "clave": clave, "label": label, "unit": unit, "reason": reason}


DAS_POR = "Das, ej. 9.1 (cifra no confirmada en el libro)"
FHWA_POR = "FHWA-IF-99-015, ap. A, ej. de diseño 1"
FHWA_FIG = "FHWA-IF-99-015, ap. A, ej. de diseño 1, fig. A-3"
FHWA_REDONDEO = ("El ejemplo redondea T_H y M antes de seguir; por eso la tolerancia es de 0,5 % (DL) y de 1 % "
                 "(S_req).")

CASOS = [
    {
        "id": "muro-a-fhwa-ejemplo-1",
        "title": "FHWA ejemplo de diseño 1: muro berlinés anclado",
        "document": f"{EXAMPLES}/fhwa_ejemplo_1.ogw.json",
        "source": "FHWA-IF-99-015, Ground Anchors and Anchored Systems (GEC 4), apéndice A, ejemplo de diseño 1; "
                  "largos libres de la figura A-3.",
        "source_note": "Página no indicada en la fuente consultada. No se compara el empotramiento: el ejemplo usa Wang-Reese y el "
                       "motor usa Broms.",
        "bloque": "fhwa_ejemplo_1",
        "checks": [
            _check("A1", "pe", "p_e", "kPa", "pressure.pe", FHWA_POR),
            _check("A2", "ps", "p_s", "kPa", "pressure.ps", FHWA_POR),
            _check("A3", "TH1", "T_H1", "kN/m", "loads.th[0]", FHWA_POR),
            _check("A4", "TH2", "T_H2", "kN/m", "loads.th[1]", FHWA_POR),
            _check("A5", "R", "R", "kN/m", "loads.reaction", FHWA_POR),
            _check("A6", "M1", "M_1", "kN·m/m", "loads.m1", FHWA_POR),
            _check("A7", "M23", "M_23", "kN·m/m", "loads.m23", FHWA_POR),
            _check("A8", "DL1", "DL_1", "kN", "design.design_load[0]", FHWA_POR, FHWA_REDONDEO),
            _check("A9", "DL2", "DL_2", "kN", "design.design_load[1]", FHWA_POR, FHWA_REDONDEO),
            _check("A10", "Lb_req_max", "L_b,req (máx.)", "m", "design.bond_required[1]", FHWA_POR),
            _check("A11", "Sreq_grado50_m3", "S_req (grado 50)", "cm³", "design.section_modulus_required", FHWA_POR,
                   "El oráculo lo da en m³; aquí va en cm³, la unidad del informe. " + FHWA_REDONDEO, factor=1e6),
            _check("A13", "Lf1_geom", "Largo libre geométrico, fila 1", "m", "design.unbonded_geometric[0]", FHWA_FIG),
            _check("A14", "Lf2_geom", "Largo libre geométrico, fila 2", "m", "design.unbonded_geometric[1]", FHWA_FIG),
        ],
        "excluded": [
            _excluido("A12", "Sreq_grado36_m3", "S_req (grado 36)", "cm³",
                      "Solo se obtiene con otro documento (límite de fluencia de 248 MPa); el documento del caso usa "
                      "el grado 50."),
            _excluido("A15", "T_adm_3_torones", "Carga admisible de 3 torones", "kN",
                      "El informe no la expone: da el número de torones, no su capacidad."),
            _excluido("A16", "diametro_min_mm", "Diámetro mínimo de perforación", "mm", "El informe no la expone."),
        ],
    },
    {
        "id": "muro-b-kramer-11-1",
        "title": "Kramer ejemplo 11.1: empuje sísmico sobre un muro vertical",
        "document": f"{EXAMPLES}/kramer_ejemplo_11_1.ogw.json",
        "source": "Kramer, S. L. (1996). Geotechnical Earthquake Engineering, ejemplo 11.1.",
        "source_note": "Página no indicada en la fuente consultada. Los datos del muro se confirman en el ejemplo 11.3 del mismo libro.",
        "bloque": "kramer_ejemplo_11_1",
        "checks": [
            _check("B2", "PA", "P_A", "kN/m", "seismic.static_thrust", "Kramer (1996), ej. 11.1"),
            _check("B3", "KAE", "K_AE", "", "seismic.rows[kh=0.15].kae", "Kramer (1996), ej. 11.1"),
            _check("B4", "PAE", "P_AE", "kN/m", "seismic.rows[kh=0.15].pae", "Kramer (1996), ej. 11.1"),
            _check("B5", "dPAE", "ΔP_AE", "kN/m", "seismic.rows[kh=0.15].delta_pae", "Kramer (1996), ej. 11.1"),
            _check("B6", "altura_resultante", "Altura de la resultante", "m", "seismic.rows[kh=0.15].resultant_height",
                   "Kramer (1996), ej. 11.1"),
            _check("B7", "M_volcante", "Momento volcante", "kN·m/m", "seismic.rows[kh=0.15].overturning_moment",
                   "Kramer (1996), ej. 11.1"),
        ],
        "excluded": [
            _excluido("B1", "KA", "K_A", "", "El informe no lo expone: da el empuje estático P_A, no el coeficiente."),
        ],
    },
    {
        "id": "muro-c-das-tablestaca",
        "title": "Das ejemplo 9.1: tablestaca en voladizo en arena",
        "document": f"{EXAMPLES}/das_tablestaca.ogw.json",
        "source": "Das, B. M., Principles of Foundation Engineering, 7.ª ed., ejemplo 9.1 (tablestaca en voladizo en "
                  "suelo granular).",
        "source_note": "Cifras transcritas de copias de terceros, no confirmadas en el libro; página no indicada en la fuente consultada. El número de ejemplo "
                       "cambia con la edición (14.1 en la 8.ª y 18.1 en la 9.ª).",
        "excluded_note": "La ficha D y L_4 no se comparan (conflicto de fuentes): «Cumple» en este caso no valida el diseño de la "
                         "ficha, solo los pasos intermedios.",
        "bloque": "das_tablestaca_en_arena",
        "checks": [
            _check("C1", "Ka", "K_A", "", "sheet_pile.ka", DAS_POR),
            _check("C2", "Kp", "K_P", "", "sheet_pile.kp_design", DAS_POR),
            _check("C3", "sigma1", "σ′_1", "kPa", "sheet_pile.sigma1", DAS_POR),
            _check("C4", "sigma2", "σ′_2", "kPa", "sheet_pile.sigma2", DAS_POR),
            _check("C5", "L3", "L_3", "m", "sheet_pile.l3", DAS_POR),
            _check("C6", "P", "P", "kN/m", "sheet_pile.p", DAS_POR),
            _check("C7", "zbar", "z̄", "m", "sheet_pile.zbar", DAS_POR),
            _check("C8", "sigma5", "σ′_5", "kPa", "sheet_pile.sigma5", DAS_POR),
            _check("C9", "A1", "A_1", "m", "sheet_pile.a1", DAS_POR,
                   "Unidad inferida por dimensiones; el oráculo no la indica."),
            _check("C10", "A2", "A_2", "m²", "sheet_pile.a2", DAS_POR,
                   "Unidad inferida por dimensiones; el oráculo no la indica."),
            _check("C11", "A3", "A_3", "m³", "sheet_pile.a3", DAS_POR,
                   "Unidad inferida por dimensiones; el oráculo no la indica."),
            _check("C12", "A4", "A_4", "m⁴", "sheet_pile.a4", DAS_POR,
                   "Unidad inferida por dimensiones; el oráculo no la indica."),
            _check("C16", "z_prima", "z′", "m", "sheet_pile.z_prime", DAS_POR),
            _check("C17", "Mmax", "M_máx", "kN·m/m", "sheet_pile.max_moment", DAS_POR),
        ],
        "excluded": [
            _excluido("C13", "L4", "L_4 (valor del libro)", "m",
                      "Conflicto de fuentes: el libro da 4,8 m por tanteo y la raíz de su propia cuártica es 4,747 m."),
            _excluido("C14", "L4_raiz_de_la_cuartica_publicada", "L_4 (raíz de la cuártica publicada)", "m",
                      "Conflicto de fuentes con el valor del libro (4,8 m): no se elige entre los dos."),
            _excluido("C15", "D", "D (ficha)", "m",
                      "Depende de L_4: 0,66 + 4,8 con el libro y 0,66 + 4,747 con la raíz."),
        ],
    },
    {
        "id": "muro-d-craig-6-4",
        "title": "Craig ejemplo 6.4 (a): muro en voladizo, enfoque tradicional",
        "document": f"{EXAMPLES}/craig_ejemplo_6_4.ogw.json",
        "source": "Craig, R. F., Soil Mechanics, 7.ª ed., ejemplo 6.4 (a), pp. 189-190, tabla 6.3 (enfoque tradicional).",
        "source_note": "Pasivo despreciado, como en el libro, y sobrecarga de 10 kPa. Caso Rankine del informe.",
        "bloque": "craig_ejemplo_6_4",
        "checks": [
            _check("D1", "V", "V", "kN/m", "stability.cases[id=rankine].normal", "Craig, pp. 189-190, tabla 6.3"),
            _check("D2", "M_V", "M_V", "kN·m/m", "stability.cases[id=rankine].resisting_moment",
                   "Craig, pp. 189-190, tabla 6.3"),
            _check("D3", "P_A", "P_A", "kN/m", "stability.cases[id=rankine].active_h", "Craig, pp. 189-190, tabla 6.3"),
            _check("D5", "M_H", "M_H", "kN·m/m", "stability.cases[id=rankine].overturning_moment",
                   "Craig, pp. 189-190, tabla 6.3"),
            _check("D6", "P_q", "P_q", "kN/m", "stability.cases[id=rankine].surcharge_h", "Craig, pp. 189-190, tabla 6.3"),
            _check("D7", "FS_volcamiento", "FS al volcamiento", "", "stability.cases[id=rankine].fs_overturning",
                   "Craig, pp. 189-190, tabla 6.3"),
            _check("D8", "FS_deslizamiento_sin_pasivo", "FS al deslizamiento (sin pasivo)", "",
                   "stability.cases[id=rankine].fs_sliding_without_passive", "Craig, pp. 189-190, tabla 6.3"),
        ],
        "excluded": [
            _excluido("D4", "H_total", "H total", "kN/m",
                      "El informe no la expone: es la suma del empuje activo y el de la sobrecarga."),
        ],
    },
    {
        "id": "muro-e-fhwa-ej1-03",
        "title": "FHWA ejemplo de diseño 1 en 0.3: muro continuo anclado",
        "document": f"{EXAMPLES}/mb3e_fhwa_ejemplo_1.ogw.json",
        "source": "FHWA-IF-99-015, Ground Anchors and Anchored Systems (GEC 4), apéndice A, ejemplo de diseño 1, pp. A-5 a A-9; "
                  "largos libres de la figura A-3 (p. A-8).",
        "source_note": "Cada cifra lleva su página del apéndice A (A-5 a A-9). Es el caso A escrito como 0.3: las cargas salen por áreas "
                       "tributarias. El ejemplo redondea T_H y M: DL con 0,5 %. No se compara el empotramiento.",
        "bloque": "mb3e_fhwa_ejemplo_1",
        "checks": [
            _check03("E1", "pe", "p_e"),
            _check03("E2", "ps", "p_s"),
            _check03("E3", "TH1", "T_H1"),
            _check03("E4", "TH2", "T_H2"),
            _check03("E5", "R", "R"),
            _check03("E6", "M1", "M_1"),
            _check03("E7", "M23", "M_23"),
            _check03("E8", "DL1", "DL_1"),
            _check03("E9", "DL2", "DL_2"),
            _check03("E10", "Lb_req_max", "L_b,req (máx.)"),
            _check03("E11", "Lf1_geom", "Largo libre geométrico, fila 1"),
            _check03("E12", "Lf2_geom", "Largo libre geométrico, fila 2"),
        ],
        "excluded": [
            _excluido("E13", "Sreq_grado50", "S_req (grado 50)", "cm³",
                      "El documento 0.3 no declara «structure»: el informe no calcula la sección."),
            _excluido("E14", "T_adm_3_torones", "Carga admisible de 3 torones", "kN",
                      "El informe no la expone."),
            _excluido("E15", "diametro_min_mm", "Diámetro mínimo de perforación", "mm", "El informe no la expone."),
        ],
    },
    {
        "id": "muro-f-das-9-5",
        "title": "Das ejemplo 9.5: presiones de Rankine con napa y el agua a igual nivel",
        "document": f"{EXAMPLES}/mb3e_das_ejemplo_9_5.ogw.json",
        "source": "Das, B. M., Principles of Foundation Engineering, 7.ª ed. (SI), ejemplo 9.5, pp. 463-464.",
        "source_note": "Solo las presiones, con el agua al mismo nivel a ambos lados. La fila de anclaje es neutra.",
        "bloque": "mb3e_das_ejemplo_9_5",
        "checks": [
            _check03("F1", "sigma1", "σ′_1"),
            _check03("F2", "sigma2", "σ′_2"),
        ],
        "excluded": [],
    },
    {
        "id": "muro-g-nysdot",
        "title": "NYSDOT GDP-11, apéndice F: presiones con la sobrecarga y la napa en el dragado",
        "document": f"{EXAMPLES}/mb3e_nysdot_gdp11.ogw.json",
        "source": "NYSDOT, Geotechnical Design Procedure GDP-11 «Flexible Wall Systems», rev. 4 (2015), apéndice F, ejemplo en SI, "
                  "pp. F-3 a F-5.",
        "source_note": "Solo las presiones. El libro redondea K_A a 0,31 y el motor no (0,3073): la tolerancia, 1,6 %, es ese redondeo.",
        "bloque": "mb3e_nysdot_gdp11",
        "checks": [
            _check03("G1", "p1", "p_1 (K_A·q)"),
            _check03("G2", "p2", "p_2 (suelo en el dragado)"),
        ],
        "excluded": [
            _excluido("G3", "KA", "K_A (valor del libro)", "",
                      "El informe lo da sin redondear (0,3073)."),
        ],
    },
    {
        "id": "muro-h-das-10-3",
        "title": "Das ejemplo 10.3: estabilidad de fondo (Chang)",
        "document": f"{EXAMPLES}/mb3e_das_ejemplo_10_3.ogw.json",
        "source": "Das, B. M., Principles of Foundation Engineering, 7.ª ed. (SI), ejemplo 10.3, pp. 523-524, ec. 10.16 (p. 521; Chang, "
                  "2000).",
        "source_note": "Corte apuntalado: la fila de anclaje es neutra y el fondo no la usa. Se compara la cifra impresa (el recálculo da 2,8607).",
        "bloque": "mb3e_das_ejemplo_10_3",
        "checks": [
            _check03("H1", "fs", "FS de fondo"),
        ],
        "excluded": [],
    },
    {
        "id": "muro-i-uss-p116",
        "title": "USS p. 116: estabilidad de fondo con el agua a igual nivel (Bjerrum-Eide)",
        "document": f"{EXAMPLES}/mb3e_uss_p116.ogw.json",
        "source": "United States Steel, Steel Sheet Piling Design Manual (1984), cofferdam, problema 1, pp. 114-116.",
        "source_note": "Agua del lado excavado a igual nivel que la napa, como el libro. Agotada, el caso da 1,281: recálculo propio, no cifra del libro.",
        "bloque": "mb3e_uss_p116",
        "checks": [
            _check03("I1", "fs", "FS de fondo"),
        ],
        "excluded": [],
    },
    {
        "id": "muro-j-caltrans-10-2",
        "title": "Caltrans ejemplo 10-2: estabilidad de fondo (Terzaghi)",
        "document": f"{EXAMPLES}/mb3e_caltrans_ejemplo_10_2.ogw.json",
        "source": "Caltrans, Trenching and Shoring Manual, cap. 10 (jul. 2025), ejemplo 10-2, pp. 10-20 y 10-21.",
        "source_note": "Cifras del libro en kip/ft, aquí en kN/m (×14,5939029). Q se compara con ±0,06 kip/ft (E8 D-4).",
        "bloque": "mb3e_caltrans_ejemplo_10_2",
        "checks": [
            _check03("J1", "fs", "FS de fondo"),
            _check03("J2", "W", "W (peso del bloque)"),
            _check03("J3", "Q", "Q (empuje)"),
            _check03("J4", "resistencia", "Resistencia total"),
            _check03("J5", "qb", "q·b (sobrecarga)"),
            _check03("J6", "S", "S (corte)"),
        ],
        "excluded": [],
    },
]


def _numero(valor, factor=None):
    if factor is None:
        return valor
    return round(valor * factor, 6)


def construir(caso, bloques):
    """El JSON de un caso: los números del bloque `comparacion` del oráculo y el resto, de esta tabla."""
    bloque = bloques[caso["bloque"]]
    comparacion = bloque["comparacion"]
    checks = []
    for c in caso["checks"]:
        fila = comparacion[c["clave"]]
        if c["path"] is None:  # un caso 0.3: ruta, unidad y fuente con su página las da `oraculo_mb3.py`
            c = {**c, "unit": fila["unidad"], "path": fila["ruta"], "published_by": fila["fuente"] + (f", {fila['pagina']}" if fila["pagina"] else ""),
                 "note": c["note"] or fila["nota"]}
        item = {"id": c["codigo"], "label": c["label"], "unit": c["unit"], "path": c["path"],
                "published": _numero(fila["publicado"], c["factor"]), "tolerance": fila["tolerancia_relativa"],
                "published_by": c["published_by"]}
        if c["note"]:
            item["note"] = c["note"]
        checks.append(item)
    excluded = []
    for e in caso["excluded"]:
        item = {"id": e["codigo"], "label": e["label"], "unit": e["unit"]}
        if e["clave"] in comparacion:
            item["published"] = _numero(comparacion[e["clave"]]["publicado"], 1e6 if e["unit"] == "cm³" else None)
        elif e["clave"] in bloque.get("no_comparadas", {}):
            item["published"] = bloque["no_comparadas"][e["clave"]]
        elif e["clave"] in bloque:
            item["published"] = bloque[e["clave"]]
        item["reason"] = e["reason"]
        excluded.append(item)
    out = {"id": caso["id"], "title": caso["title"], "document": caso["document"], "source": caso["source"],
           "source_note": caso["source_note"], "checks": checks, "excluded": excluded}
    if "excluded_note" in caso:
        out["excluded_note"] = caso["excluded_note"]
    return out


def generar():
    """{nombre de archivo: texto} de todos los casos, en el orden de CASOS."""
    bloques = cargar_oraculos()
    return {f"{c['id']}.json": json.dumps(construir(c, bloques), indent=2, ensure_ascii=False) + "\n" for c in CASOS}


def main():
    parser = argparse.ArgumentParser(description="Genera los casos de verificación de muros desde los oráculos.")
    parser.add_argument("--out", default=str(CASES_DIR), metavar="CARPETA", help="carpeta de salida (por omisión, cases/)")
    args = parser.parse_args()
    salida = Path(args.out)
    salida.mkdir(parents=True, exist_ok=True)
    textos = generar()
    for nombre, texto in textos.items():
        (salida / nombre).write_bytes(texto.encode("utf-8"))
    n = sum(len(json.loads(t)["checks"]) for t in textos.values())
    print(f"{len(textos)} casos, {n} checks, escritos en {salida}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
