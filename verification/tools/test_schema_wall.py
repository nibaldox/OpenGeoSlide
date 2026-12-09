"""Pruebas de schema/ogw-0.1.schema.json (documento de muro .ogw.json v0.1) y de schema/ogw-0.2.schema.json (v0.2).

El esquema y el motor (`ogs wall`) deben aceptar y rechazar los mismos documentos, salvo las reglas que solo valida
el motor, que se listan aparte con su motivo. La parte de la 0.2 (al final del archivo) prueba además los cuatro
tipos de muro, los documentos de `crates/ogs-wall/tests/data/` y los inválidos de `tests/mb2_types.rs`:

- `RECHAZA_EN_AMBOS`: el esquema rechaza y el motor sale con código 2 y el mensaje del documento;
- `SOLO_MOTOR`: el esquema acepta y el motor rechaza (la prueba fija que el esquema no tiene esa regla; si algún día
  la expresa, el caso pasa a `RECHAZA_EN_AMBOS`);
- `VALIDOS`: el esquema acepta y el motor sale con código 0.

Además: cada objeto del esquema rechaza campos desconocidos; el ejemplo público es copia byte a byte del documento de
las pruebas del crate; y el esquema admite los dos documentos de `crates/ogs-wall/tests/data/` de la versión 0.1.

Se corre desde la raíz del repositorio, con el binario compilado (`cargo build --release -p ogs-cli`):

    OGS_BIN=target/release/ogs env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project \\
        --with jsonschema --with pytest python -m pytest -q -p no:cacheprovider verification/tools/test_schema_wall.py
"""

from __future__ import annotations

import copy
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
SCHEMA = REPO / "schema" / "ogw-0.1.schema.json"
SCHEMA_02 = REPO / "schema" / "ogw-0.2.schema.json"
EXAMPLE = REPO / "examples" / "fhwa-ejemplo-1.ogw.json"
DATA = REPO / "crates" / "ogs-wall" / "tests" / "data"
OGS_BIN = os.environ.get("OGS_BIN", str(REPO / "target" / "release" / "ogs"))

MISSING = object()  # valor de `_cambiar` que quita el campo


def _sin_faltantes(valor):
    """Un bloque con `MISSING` en algún campo: el campo se quita (como `_cambiar`)."""
    if isinstance(valor, dict):
        return {k: _sin_faltantes(v) for k, v in valor.items() if v is not MISSING}
    return valor


def _ogs() -> str:
    exe = OGS_BIN if os.path.isfile(OGS_BIN) else shutil.which(OGS_BIN)
    if not exe:
        pytest.fail(f"binario ogs no encontrado: {OGS_BIN} (definir OGS_BIN)")
    return exe


def _cargar(ruta: Path) -> dict:
    return json.loads(ruta.read_text(encoding="utf-8"))


def _cambiar(doc: dict, cambios: list) -> dict:
    """Copia de `doc` con `(ruta, valor)` aplicados en orden; una ruta es `a.b.0.c` (índices en listas)."""
    d = copy.deepcopy(doc)
    for ruta, valor in cambios:
        partes = ruta.split(".")
        nodo = d
        for p in partes[:-1]:
            nodo = nodo[int(p)] if isinstance(nodo, list) else nodo[p]
        ult = partes[-1]
        if valor is MISSING:
            if isinstance(nodo, list):
                del nodo[int(ult)]
            else:
                del nodo[ult]
        elif isinstance(nodo, list):
            nodo[int(ult)] = _sin_faltantes(valor)
        else:
            nodo[ult] = _sin_faltantes(valor)
    return d


def _motor(doc: dict, tmp_path: Path) -> subprocess.CompletedProcess:
    ruta = tmp_path / "documento.ogw.json"
    ruta.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    return subprocess.run([_ogs(), "wall", str(ruta)], capture_output=True, text=True, timeout=120)


def _esquema() -> Draft202012Validator:
    return Draft202012Validator(json.loads(SCHEMA.read_text(encoding="utf-8")))


BASE = _cargar(EXAMPLE)

# Rechazados por el esquema y por el motor: (id, cambios, path del motor, mensaje del motor).
RECHAZA_EN_AMBOS = [
    ("tres_filas", [("anchors.rows", [{"depth": 2.5}, {"depth": 4.0}, {"depth": 6.25}])],
     "anchors.rows", "se requieren exactamente 2 filas de anclajes (hay 3)"),
    ("cohesion_5", [("ground.retained.cohesion", 5.0)],
     "ground.retained.cohesion", "solo se admite 0 en la versión 0.1 (arena sin cohesión)"),
    ("agua_freatica", [("ground.water", "water_table")],
     "ground.water", 'solo se admite "none" en la versión 0.1'),
    ("friccion_55_bajo_fondo", [("ground.below_subgrade.friction_angle", 55.0)],
     "ground.below_subgrade.friction_angle", "debe estar entre 0 y 50 grados, sin incluirlos"),
    ("inclinacion_50", [("anchors.inclination", 50.0)],
     "anchors.inclination", "debe estar entre 0 y 45 grados"),
    ("grilla_theta_hasta_50", [("optimization.inclination.to", 50.0)],
     "optimization.inclination.to", "debe estar entre 0 y 45 grados"),
    ("altura_cero", [("wall.height", 0.0)], "wall.height", "debe ser mayor que 0"),
    ("unidades_us", [("units", "US")], "units", 'solo se admite "SI"'),
    ("version_0_9", [("version", "0.9")], "version", 'versión no admitida: "0.9"; este motor lee la 0.1, la 0.2 y la 0.3'),
    ("formato_otro", [("format", "otro")], "format", 'se esperaba "opengeoslide-wall"'),
    ("campo_desconocido_en_anclajes", [("anchors.extra", 1)],
     "anchors", "el documento no coincide con el esquema:"),
    ("muro_como_arreglo", [("wall", ["soldier_pile_lagging", 10.0, 0.6, 100.0])],
     "wall", "el documento no coincide con el esquema:"),
    ("torón_sin_smts", [("anchors.tendon", {"type": "strand"})],
     "anchors.tendon.strand_smts", 'es obligatorio con type "strand"'),
    ("barra_con_smts", [("anchors.tendon", {"type": "bar", "strand_smts": 260.7})],
     "anchors.tendon.strand_smts", 'no corresponde con type "bar"'),
    ("paso_de_grilla_cero", [("optimization.spacing.step", 0.0)],
     "optimization.spacing", "step debe ser mayor que 0"),
    ("id_vacio", [("meta.id", "")], "meta.id", "no puede estar vacío"),
    ("sobrecarga_negativa", [("ground.surcharge", -1.0)],
     "ground.surcharge", "debe ser mayor o igual que 0"),
    ("r_mayor_que_1", [("pile.allowable_ratio", 1.2)],
     "pile.allowable_ratio", "debe ser mayor que 0 y como máximo 1"),
    ("spt_no_entero", [("anchors.bond.ultimate_transfer",
                        {"table": "fhwa_table_6", "soil": "sand", "density": "loose", "spt_n": 2.5})],
     "anchors.bond.ultimate_transfer.spt_n",
     "debe ser un número entero, con parte decimal nula y dentro del rango de 64 bits"),
    ("suelo_fuera_de_la_tabla_6", [("anchors.bond.ultimate_transfer",
                                    {"table": "fhwa_table_6", "soil": "gravel", "density": "loose"})],
     "anchors.bond.ultimate_transfer", 'combinación no válida de la tabla 6 de FHWA: soil "gravel" con density "loose"'),
    ("objetivo_desconocido", [("optimization.objective", {"embedment": "maximum", "count": "ceil"})],
     "optimization", "el documento no coincide con el esquema:"),
]

# Aceptados por el esquema y rechazados por el motor: (id, cambios, path del motor, mensaje, motivo).
SOLO_MOTOR = [
    ("z2_no_menor_que_H", [("anchors.rows.1.depth", 10.0)],
     "anchors.rows[1].depth", "las profundidades deben cumplir 0 < z₁ < z₂ < H",
     "compara dos campos con wall.height"),
    ("tabla_6_combinacion_no_valida", [("anchors.bond.ultimate_transfer",
                                        {"table": "fhwa_table_6", "soil": "sand", "density": "stiff"})],
     "anchors.bond.ultimate_transfer",
     'combinación no válida de la tabla 6 de FHWA: soil "sand" con density "stiff"',
     "la combinación de soil y density es una tabla de dos entradas; el esquema solo enumera los nombres"),
    ("broms_sin_empotramiento_finito", [("pile.embedment.factor_of_safety", 100.0)],
     "pile.embedment.factor_of_safety",
     "con este factor de seguridad el pasivo reducido no supera al activo (3·K_P/FS ≤ K_A): no hay empotramiento finito",
     "depende de φ′₂ de ground.below_subgrade y de FS_p"),
    ("bulbo_max_menor_que_min", [("anchors.bond.max_length", 4.0)],
     "anchors.bond.max_length", "debe ser mayor o igual que min_length",
     "compara dos campos del bulbo"),
    ("holgura_sin_espacio_util", [("pile.radial_clearance", 0.31)],
     "pile.radial_clearance", "la holgura deja sin espacio útil la perforación (b − 2·holgura ≤ 0)",
     "compara la holgura con wall.shaft_diameter"),
    ("catalogo_con_id_repetido", [("pile.catalog", [
        {"id": "W1", "section_modulus": 100.0, "depth": 400.0, "flange_width": 150.0},
        {"id": "W1", "section_modulus": 200.0, "depth": 500.0, "flange_width": 160.0}])],
     "pile.catalog", 'id repetido: "W1"', "unicidad entre los elementos de un arreglo"),
    ("grilla_con_paso_que_no_divide", [("optimization.spacing.to", 3.5)],
     "optimization.spacing", "to − from debe ser múltiplo de step",
     "relación entre tres campos de la grilla"),
    ("grilla_desde_mayor_que_hasta", [("optimization.spacing.from", 3.8)],
     "optimization.spacing", "from debe ser menor o igual que to",
     "relación entre dos campos de la grilla"),
]

VALIDOS = [
    ("fhwa_ejemplo_1", []),
    ("sin_barrido", [("optimization", MISSING)]),
    ("barra_sin_tramo_libre_propio", [("anchors.tendon", {"type": "bar"}), ("anchors.unbonded", MISSING)]),
    ("catalogo_propio", [("pile.catalog", [
        {"id": "W14x30", "section_modulus": 42.0, "depth": 350.0, "flange_width": 171.0},
        {"id": "W16x26", "section_modulus": 38.4, "depth": 399.0, "flange_width": 140.0}])]),
    ("margen_en_metros_objetivo_adoptado_lineal", [
        ("anchors.unbonded.margin", 2.0),
        ("optimization.objective", {"embedment": "adopted", "count": "linear"})]),
    # MB-E16 punto 6: el motor acepta 8.0 como 8, igual que el esquema (entero JSON con punto decimal nulo).
    ("spt_con_punto_decimal", [("anchors.bond.ultimate_transfer",
                                {"table": "fhwa_table_6", "soil": "sand_and_gravel",
                                 "density": "medium_dense", "spt_n": 8.0})]),
    ("tabla_6_con_spt_y_justificacion", [
        ("anchors.bond.ultimate_transfer",
         {"table": "fhwa_table_6", "soil": "sand_and_gravel", "density": "medium_dense", "spt_n": 20}),
        ("anchors.bond.justification", "dato de prueba")]),
]


def test_el_esquema_es_draft_2020_12_valido():
    Draft202012Validator.check_schema(json.loads(SCHEMA.read_text(encoding="utf-8")))


def test_cada_objeto_rechaza_campos_desconocidos():
    esquema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    faltan: list[str] = []

    def recorrer(nodo, ruta):
        if isinstance(nodo, dict):
            if nodo.get("type") == "object" and nodo.get("additionalProperties") is not False:
                faltan.append(ruta)
            for k, v in nodo.items():
                if k != "const" and k != "enum":
                    recorrer(v, f"{ruta}/{k}")
        elif isinstance(nodo, list):
            for i, v in enumerate(nodo):
                recorrer(v, f"{ruta}/{i}")

    recorrer(esquema, "")
    assert faltan == []


def test_ejemplo_publico_es_copia_del_documento_de_las_pruebas():
    assert EXAMPLE.read_bytes() == (DATA / "fhwa_ejemplo_1.ogw.json").read_bytes()


@pytest.mark.parametrize("nombre", ["fhwa_ejemplo_1.ogw.json", "sintetico_s1.ogw.json"])
def test_el_esquema_acepta_los_documentos_de_la_version_0_1(nombre):
    errores = list(_esquema().iter_errors(_cargar(DATA / nombre)))
    assert errores == [], errores[0].message if errores else ""


@pytest.mark.parametrize("caso", RECHAZA_EN_AMBOS, ids=lambda c: c[0])
def test_esquema_y_motor_rechazan_el_mismo_documento(caso, tmp_path):
    nombre, cambios, path, mensaje = caso
    doc = _cambiar(BASE, cambios)
    assert list(_esquema().iter_errors(doc)), f"el esquema debería rechazar «{nombre}»"
    p = _motor(doc, tmp_path)
    assert p.returncode == 2, p.stdout + p.stderr
    esperado = f"InvalidDocument: {path}: {mensaje}"
    assert esperado in p.stderr, f"stderr: {p.stderr!r}; se esperaba {esperado!r}"


@pytest.mark.parametrize("caso", SOLO_MOTOR, ids=lambda c: c[0])
def test_solo_el_motor_valida_esta_regla(caso, tmp_path):
    nombre, cambios, path, mensaje, motivo = caso
    assert motivo, "cada regla del motor lleva su motivo"
    doc = _cambiar(BASE, cambios)
    assert list(_esquema().iter_errors(doc)) == [], f"el esquema no debe expresar «{nombre}»: {motivo}"
    p = _motor(doc, tmp_path)
    assert p.returncode == 2, p.stdout + p.stderr
    esperado = f"InvalidDocument: {path}: {mensaje}"
    assert esperado in p.stderr, f"stderr: {p.stderr!r}; se esperaba {esperado!r}"


@pytest.mark.parametrize("caso", VALIDOS, ids=lambda c: c[0])
def test_esquema_y_motor_aceptan_el_mismo_documento(caso, tmp_path):
    nombre, cambios = caso
    doc = _cambiar(BASE, cambios)
    assert list(_esquema().iter_errors(doc)) == [], f"el esquema rechaza «{nombre}»"
    p = _motor(doc, tmp_path)
    assert p.returncode == 0, p.stderr
    informe = json.loads(p.stdout)
    assert informe["document_version"] == "0.1"
    assert informe["warnings"][0]["code"] == "structural_checks_not_covered"


def test_los_casos_cubren_todas_las_cotas_del_esquema():
    # Cada cota numérica del esquema aparece en al menos un caso (protege contra cotas sin probar).
    cubiertos = {ruta for _, cambios, *_ in RECHAZA_EN_AMBOS for ruta, _ in cambios}
    for requerido in ["wall.height", "ground.below_subgrade.friction_angle",
                      "anchors.inclination", "ground.surcharge", "pile.allowable_ratio", "meta.id",
                      "optimization.spacing.step", "units", "version", "format", "ground.water"]:
        assert requerido in cubiertos, requerido


# --- Esquema 0.2 (MB2-X3): muro berlinés en las dos versiones, y los tres tipos de la Parte 2 --------------------------

BASES_02 = {
    "craig": "craig_ejemplo_6_4.ogw.json",
    "s2": "sintetico_s2_muro.ogw.json",
    "kramer": "kramer_ejemplo_11_1.ogw.json",
    "das": "das_tablestaca.ogw.json",
    "s3_agua": "sintetico_s3_tablestaca.ogw.json",
    "s3_seco": "sintetico_s3_seco.ogw.json",
    "bs8110": "bs8110_ejemplo_3_16.ogw.json",
    "asdip": "asdip_ejemplo_2.ogw.json",
}
DOCS_02 = list(BASES_02.values())


def _esquema_02() -> Draft202012Validator:
    return Draft202012Validator(json.loads(SCHEMA_02.read_text(encoding="utf-8")))


def _base_02(nombre: str) -> dict:
    return _cargar(DATA / BASES_02[nombre])


# Rechazados por el esquema 0.2 y por el motor: (id, base, cambios, path, mensaje; «el documento no coincide con el
# esquema:» es el prefijo del mensaje de un error de esquema del motor).
RECHAZA_02 = [
    ("friccion_pared_con_razon_y_angulo", "craig", [("interface.wall_friction", 27.0)],
     "interface", "indique exactamente uno de wall_friction_ratio y wall_friction"),
    ("friccion_pared_sin_ninguna", "craig", [("interface.wall_friction_ratio", MISSING)],
     "interface", "indique exactamente uno de wall_friction_ratio y wall_friction"),
    ("friccion_base_con_razon_y_angulo", "s2", [("interface.base_friction", 20.0)],
     "interface", "indique exactamente uno de base_friction_ratio y base_friction"),
    ("friccion_base_sin_ninguna", "s2", [("interface.base_friction_ratio", MISSING)],
     "interface", "indique exactamente uno de base_friction_ratio y base_friction"),
    ("razon_de_pared_1_5", "s2", [("interface.wall_friction_ratio", 1.5)],
     "interface.wall_friction_ratio", "debe estar entre 0 y 1"),
    ("razon_de_base_negativa", "craig", [("interface.base_friction_ratio", -0.1)],
     "interface.base_friction_ratio", "debe estar entre 0 y 1"),
    ("cohesion_del_relleno_5", "craig", [("ground.backfill.cohesion", 5.0)],
     "ground.backfill.cohesion", "solo se admite 0 en el relleno (arena sin cohesión)"),
    ("recubrimiento_negativo", "s2", [("ground.front_cover", -0.1)],
     "ground.front_cover", "debe ser mayor o igual que 0"),
    ("teorias_vacias", "s2", [("stability.theories", [])],
     "stability.theories", "indique una o dos teorías distintas"),
    ("teorias_repetidas", "s2", [("stability.theories", ["rankine", "rankine"])],
     "stability.theories", "indique una o dos teorías distintas"),
    ("reduccion_del_pasivo_0", "s2", [("stability.passive.reduction", 0.0)],
     "stability.passive.reduction", "debe ser mayor que 0 y como máximo 1"),
    ("reduccion_del_pasivo_1_5", "s2", [("stability.passive.reduction", 1.5)],
     "stability.passive.reduction", "debe ser mayor que 0 y como máximo 1"),
    ("cohesion_de_coulomb_no_admitida", "s2", [("stability.passive.coulomb_cohesion", "otra")],
     "stability", "el documento no coincide con el esquema:"),
    ("kv_igual_a_1", "s2", [("seismic.kv", 1.0)],
     "seismic.kv", "debe estar entre −1 y 1, sin incluirlos"),
    ("kh_de_lista_negativo", "kramer", [("seismic.kh", [0.1, -0.2])],
     "seismic.kh[1]", "debe ser mayor o igual que 0"),
    ("kh_de_grilla_desde_negativo", "s2", [("seismic.kh", {"from": -0.1, "to": 0.5, "step": 0.1})],
     "seismic.kh.from", "debe ser mayor o igual que 0"),
    ("kh_de_grilla_paso_cero", "s2", [("seismic.kh", {"from": 0.0, "to": 0.5, "step": 0.0})],
     "seismic.kh", "step debe ser mayor que 0"),
    ("metodos_sismicos_vacios", "kramer", [("seismic.methods", [])],
     "seismic.methods", "indique uno o dos métodos distintos"),
    ("agua_sin_gamma_sat", "s3_agua", [("ground.soil.unit_weight_sat", MISSING)],
     "ground.soil.unit_weight_sat", "es obligatorio con agua"),
    ("factor_del_pasivo_0_9", "das", [("design.passive_factor_of_safety", 0.9)],
     "design.passive_factor_of_safety", "debe ser mayor o igual que 1"),
    ("incremento_de_empotramiento_negativo", "das", [("design.embedment_increase", -0.1)],
     "design.embedment_increase", "debe ser mayor o igual que 0"),
    ("agua_distinta_de_none_en_el_empuje", "kramer", [("ground.water", "wet")],
     "ground.water", 'solo se admite "none"'),
    ("agua_objeto_en_el_empuje", "kramer", [("ground.water", {"depth": 1.0})],
     "ground", "el documento no coincide con el esquema:"),
    ("campo_desconocido_en_estabilidad", "s2", [("stability.extra", 1)],
     "stability", "el documento no coincide con el esquema:"),
    ("campo_desconocido_en_muro_de_empuje", "kramer", [("wall.extra", 1)],
     "wall", "el documento no coincide con el esquema:"),
    ("campo_desconocido_en_diseno", "das", [("design.extra", 1)],
     "design", "el documento no coincide con el esquema:"),
    ("campo_desconocido_en_terreno", "craig", [("ground.extra", 1)],
     "ground", "el documento no coincide con el esquema:"),
    ("seccion_de_otro_tipo", "craig", [("anchors", {})],
     "", "el documento no coincide con el esquema:"),
    ("altura_retenida_cero", "das", [("wall.retained_height", 0.0)],
     "wall.retained_height", "debe ser mayor que 0"),
    ("cohesion_de_la_tablestaca", "das", [("ground.soil.cohesion", 2.0)],
     "ground.soil.cohesion", "solo se admite 0 en el relleno (arena sin cohesión)"),
    ("teoria_de_la_tablestaca_distinta_de_rankine", "das", [("design.theory", "coulomb")],
     "design", "el documento no coincide con el esquema:"),
    ("peso_unitario_como_texto", "s2", [("wall.unit_weight", "24")],
     "wall", "el documento no coincide con el esquema:"),
    ("muro_en_voladizo_con_version_0_1", "craig", [("version", "0.1")],
     "version", 'el tipo "cantilever_retaining" pide "version": "0.2"'),
    ("empuje_con_version_0_1", "kramer", [("version", "0.1")],
     "version", 'el tipo "earth_thrust" pide "version": "0.2"'),
    ("tablestaca_con_version_0_1", "das", [("version", "0.1")],
     "version", 'el tipo "cantilever_sheet_pile" pide "version": "0.2"'),
    ("version_0_9_en_muro_en_voladizo", "craig", [("version", "0.9")],
     "version", 'versión no admitida: "0.9"; este motor lee la 0.1, la 0.2 y la 0.3'),
]

# Aceptados por el esquema 0.2 y rechazados por el motor: (id, base, cambios, path, mensaje, motivo). Son las reglas
# que el esquema no expresa (P2.5, en `description` del esquema).
SOLO_MOTOR_02 = [
    ("llave_fuera_de_la_losa", "s2", [("wall.key.offset", 2.5)],
     "wall.key", "la llave debe quedar bajo la losa (offset + width ≤ B)",
     "compara offset + width con B = toe + espesor + talón, campos de tres objetos"),
    ("roce_de_pared_sobre_phi_1", "craig",
     [("interface", {"wall_friction": 40.0, "base_friction_ratio": 0.75, "base_adhesion": 0.0})],
     "interface.wall_friction", "debe estar entre 0 y 36 grados",
     "compara δ_a con φ′₁ de ground.backfill; el esquema solo acota por 50"),
    ("roce_de_base_sobre_phi_2", "s2",
     [("interface", {"wall_friction_ratio": 0.6, "base_friction": 31.0, "base_adhesion": 0.0})],
     "interface.base_friction", "debe estar entre 0 y 30 grados",
     "compara δ_b con φ′₂ de ground.foundation"),
    ("roce_de_pared_del_empuje_sobre_phi", "kramer", [("interface.wall_friction", 35.0)],
     "interface.wall_friction", "debe estar entre 0 y 34 grados",
     "compara δ_a con φ′₁ de ground.backfill"),
    ("agua_mas_profunda_que_la_altura", "s3_agua", [("ground.water.depth", 6.0)],
     "ground.water.depth", "debe estar entre 0 y retained_height",
     "compara la profundidad del agua con retained_height"),
    ("gamma_sat_no_mayor_que_gamma_w", "s3_agua", [("ground.soil.unit_weight_sat", 9.0)],
     "ground.soil.unit_weight_sat", "debe ser mayor que γ_w = 9,81 kN/m³",
     "compara γ_sat (ground.soil) con γ_w (ground.water o 9,81), dos objetos"),
    ("kh_grilla_con_paso_que_no_divide", "s2", [("seismic.kh", {"from": 0.0, "to": 0.72, "step": 0.05})],
     "seismic.kh", "to − from debe ser múltiplo de step",
     "relación entre tres campos de la grilla"),
    ("kh_grilla_desde_mayor_que_hasta", "s2", [("seismic.kh", {"from": 0.8, "to": 0.5, "step": 0.05})],
     "seismic.kh", "from debe ser menor o igual que to",
     "relación entre dos campos de la grilla"),
]

VALIDOS_02 = [
    ("kramer", "earth_thrust"),
    ("das", "cantilever_sheet_pile"),
    ("craig", "cantilever_retaining"),
    ("s2", "cantilever_retaining"),
    ("bs8110", "cantilever_retaining"),
    ("asdip", "cantilever_retaining"),
    ("s3_agua", "cantilever_sheet_pile"),
    ("s3_seco", "cantilever_sheet_pile"),
]


def _rechazo_esperado(path: str, mensaje: str) -> str:
    return f"InvalidDocument: {path}: {mensaje}" if path else f"InvalidDocument: {mensaje}"


def test_el_esquema_02_es_draft_2020_12_valido():
    Draft202012Validator.check_schema(json.loads(SCHEMA_02.read_text(encoding="utf-8")))


def test_02_cada_objeto_rechaza_campos_desconocidos():
    esquema = json.loads(SCHEMA_02.read_text(encoding="utf-8"))
    faltan: list[str] = []

    def recorrer(nodo, ruta):
        if isinstance(nodo, dict):
            if nodo.get("type") == "object" and nodo.get("additionalProperties") is not False:
                faltan.append(ruta)
            for k, v in nodo.items():
                if k != "const" and k != "enum":
                    recorrer(v, f"{ruta}/{k}")
        elif isinstance(nodo, list):
            for i, v in enumerate(nodo):
                recorrer(v, f"{ruta}/{i}")

    recorrer(esquema, "")
    assert faltan == []


def test_02_los_ejemplos_publicos_son_copias_de_los_documentos_de_las_pruebas():
    for publico, prueba in [("kramer-ejemplo-11-1.ogw.json", "kramer_ejemplo_11_1.ogw.json"),
                            ("das-tablestaca.ogw.json", "das_tablestaca.ogw.json"),
                            ("craig-ejemplo-6-4.ogw.json", "craig_ejemplo_6_4.ogw.json")]:
        assert (REPO / "examples" / publico).read_bytes() == (DATA / prueba).read_bytes(), publico


def test_02_los_ejemplos_del_documento_son_los_de_examples():
    # Los bloques `ogw-ejemplo` de docs/empujes-y-muros.md llevan el mismo documento que examples/.
    texto = (REPO / "docs" / "empujes-y-muros.md").read_text(encoding="utf-8")
    bloques = dict(re.findall(r"<!-- ogw-ejemplo nombre=(\S+).*?-->\s*```json\n(.*?)```", texto, re.S))
    equivalencias = {
        "kramer-11-1": "kramer-ejemplo-11-1.ogw.json",
        "das-tablestaca": "das-tablestaca.ogw.json",
        "craig-6-4": "craig-ejemplo-6-4.ogw.json",
    }
    assert set(bloques) == set(equivalencias)
    for nombre, archivo in equivalencias.items():
        assert json.loads(bloques[nombre]) == _cargar(REPO / "examples" / archivo), nombre


@pytest.mark.parametrize("nombre", ["fhwa_ejemplo_1.ogw.json", "sintetico_s1.ogw.json"])
@pytest.mark.parametrize("version", ["0.1", "0.2"])
def test_02_acepta_el_muro_berlines_en_las_dos_versiones(nombre, version):
    doc = _cambiar(_cargar(DATA / nombre), [("version", version)])
    errores = list(_esquema_02().iter_errors(doc))
    assert errores == [], errores[0].message if errores else ""


@pytest.mark.parametrize("nombre", DOCS_02)
def test_02_acepta_los_ocho_documentos_de_la_version_0_2(nombre):
    errores = list(_esquema_02().iter_errors(_cargar(DATA / nombre)))
    assert errores == [], errores[0].message if errores else ""


@pytest.mark.parametrize("caso", RECHAZA_EN_AMBOS, ids=lambda c: c[0])
def test_02_rechaza_el_muro_berlines_lo_que_rechaza_la_0_1(caso):
    nombre, cambios, _path, _mensaje = caso
    doc = _cambiar(_cargar(EXAMPLE), cambios)
    assert list(_esquema_02().iter_errors(doc)), f"el esquema 0.2 debería rechazar «{nombre}»"


@pytest.mark.parametrize("caso", SOLO_MOTOR, ids=lambda c: c[0])
def test_02_acepta_el_muro_berlines_lo_que_solo_valida_el_motor(caso):
    nombre, cambios, *_ = caso
    doc = _cambiar(_cargar(EXAMPLE), cambios)
    assert list(_esquema_02().iter_errors(doc)) == [], f"el esquema 0.2 no debe expresar «{nombre}»"


@pytest.mark.parametrize("caso", RECHAZA_02, ids=lambda c: c[0])
def test_02_esquema_y_motor_rechazan_el_mismo_documento(caso, tmp_path):
    nombre, base, cambios, path, mensaje = caso
    doc = _cambiar(_base_02(base), cambios)
    assert list(_esquema_02().iter_errors(doc)), f"el esquema 0.2 debería rechazar «{nombre}»"
    p = _motor(doc, tmp_path)
    assert p.returncode == 2, p.stdout + p.stderr
    esperado = _rechazo_esperado(path, mensaje)
    assert esperado in p.stderr, f"stderr: {p.stderr!r}; se esperaba {esperado!r}"


@pytest.mark.parametrize("caso", SOLO_MOTOR_02, ids=lambda c: c[0])
def test_02_solo_el_motor_valida_esta_regla_de_0_2(caso, tmp_path):
    nombre, base, cambios, path, mensaje, motivo = caso
    assert motivo, "cada regla del motor lleva su motivo"
    doc = _cambiar(_base_02(base), cambios)
    assert list(_esquema_02().iter_errors(doc)) == [], f"el esquema 0.2 no debe expresar «{nombre}»: {motivo}"
    p = _motor(doc, tmp_path)
    assert p.returncode == 2, p.stdout + p.stderr
    esperado = _rechazo_esperado(path, mensaje)
    assert esperado in p.stderr, f"stderr: {p.stderr!r}; se esperaba {esperado!r}"


@pytest.mark.parametrize("nombre, tipo", VALIDOS_02, ids=lambda c: c if isinstance(c, str) else None)
def test_02_esquema_y_motor_aceptan_los_ocho_documentos(nombre, tipo, tmp_path):
    doc = _base_02(nombre)
    assert list(_esquema_02().iter_errors(doc)) == [], f"el esquema 0.2 rechaza «{nombre}»"
    p = _motor(doc, tmp_path)
    assert p.returncode == 0, p.stderr
    informe = json.loads(p.stdout)
    assert informe["wall_type"] == tipo
    assert informe["document_version"] == "0.2"
    assert informe["warnings"][0]["code"] == "structural_checks_not_covered"


def test_02_el_muro_berlines_da_el_mismo_informe_en_0_1_y_0_2(tmp_path):
    a = _motor(_cargar(EXAMPLE), tmp_path)
    b = _motor(_cambiar(_cargar(EXAMPLE), [("version", "0.2")]), tmp_path)
    assert a.returncode == 0 and b.returncode == 0, a.stderr + b.stderr
    informe_a, informe_b = json.loads(a.stdout), json.loads(b.stdout)
    assert informe_a["document_version"] == "0.1" and informe_b["document_version"] == "0.2"
    informe_a["document_version"] = informe_b["document_version"] = None
    assert informe_a == informe_b



# --- Esquema 0.3 (MB3-A): superconjunto de la 0.2, más `anchored_wall` ------------------------------------------------

SCHEMA_03 = REPO / "schema" / "ogw-0.3.schema.json"
FIXTURE_03 = DATA / "mb3_proto_fixture.json"
BASES_03 = {
    "base": "mb3a_base.ogw.json",
    "fhwa": "mb3a_fhwa_ejemplo_1.ogw.json",
    "das": "mb3a_das_ejemplo_9_5.ogw.json",
    "nysdot": "mb3a_nysdot_gdp11.ogw.json",
}
DOCS_01_02 = ["fhwa_ejemplo_1.ogw.json", "sintetico_s1.ogw.json"] + DOCS_02


def _esquema_03() -> Draft202012Validator:
    return Draft202012Validator(json.loads(SCHEMA_03.read_text(encoding="utf-8")))


def _base_03(nombre: str) -> dict:
    return _cargar(DATA / BASES_03[nombre])


# MB3-D1: la resistencia no drenada de los dos estratos de la base y los tres bloques `basal` válidos (H = 10 m).
CU = [("ground.strata.0.undrained_strength", 40.0), ("ground.strata.1.undrained_strength", 60.0)]
BASAL_DAS = {"method": "das_chang", "width": 8.0, "length": 20.0, "firm_depth": 14.0, "condition": "temporary"}
BASAL_TERZAGHI = {"method": "terzaghi", "width": 8.0, "nc": 6.0, "condition": "permanent"}
BASAL_BJERRUM = {"method": "bjerrum_eide", "width": 8.0, "nc": 6.5, "condition": "temporary"}


# Rechazados por el esquema 0.3 y por el motor: (id, base, cambios, path, mensaje).
RECHAZA_03 = [
    ("estratos_vacios", "base", [("ground.strata", [])], "ground.strata", "debe tener al menos un estrato"),
    ("primer_estrato_bajo_0", "base", [("ground.strata.0.top_depth", 0.5)],
     "ground.strata[0].top_depth", "el primer estrato empieza en 0"),
    ("cohesion_5", "base", [("ground.strata.1.cohesion", 5.0)],
     "ground.strata[1].cohesion", "la 0.3 solo admite cohesion = 0"),
    ("friccion_55", "base", [("ground.strata.0.friction_angle", 55.0)],
     "ground.strata[0].friction_angle", "debe estar entre 0 y 50 grados, sin incluirlos"),
    ("sobrecarga_sin_coeficiente", "base", [("ground.surcharge.coefficient", MISSING)],
     "ground.surcharge.coefficient", 'es obligatorio con pressure > 0: "ka", "k0" o un número ≥ 0'),
    ("coeficiente_negativo", "base", [("ground.surcharge.coefficient", -0.1)],
     "ground.surcharge.coefficient", "debe ser mayor o igual que 0"),
    ("agua_con_flujo", "base", [("ground.water.flow", {"gradient": 0.1})],
     "ground", "el documento no coincide con el esquema:"),
    ("filas_vacias", "base", [("anchors.rows", [])], "anchors.rows", "debe tener al menos una fila"),
    ("falta_inclinacion", "base", [("anchors.inclination", MISSING)],
     "anchors.rows[0].inclination", "falta: ni la fila ni anchors lo indican"),
    ("falta_separacion", "base", [("anchors.spacing", MISSING)],
     "anchors.rows[0].spacing", "falta: ni la fila ni anchors lo indican"),
    ("inclinacion_50", "base", [("anchors.inclination", 50.0)],
     "anchors.inclination", "debe estar entre 0 y 45 grados"),
    ("falta_profile_spacing_con_secant_pile", "base", [("wall.profile_spacing", MISSING)],
     "wall.profile_spacing", "es obligatorio con secant_pile"),
    ("profile_spacing_con_sheet_pile", "base", [("wall.construction", "sheet_pile"), ("structure", MISSING)],
     "wall.profile_spacing", "solo se usa con secant_pile"),
    ("catalogo_con_tablestaca", "base",
     [("wall.construction", "sheet_pile"), ("wall.profile_spacing", MISSING)],
     "structure.catalog", "solo se usa con secant_pile"),
    ("empotramiento_free_earth", "base", [("wall.embedment.method", "free_earth")],
     "wall.embedment.method", 'la 0.3 admite "none" y "given" (el empotramiento no se verifica)'),
    ("con_barrido", "base", [("optimization", {"spacing": {"from": 2.0, "to": 3.0, "step": 0.5},
                                                "inclination": {"from": 10.0, "to": 20.0, "step": 5.0}})],
     "optimization", "la 0.3 no tiene barrido"),
    ("bloque_basal_incompleto", "base", [("basal", {"method": "das_chang"})],
     "basal.width", "es obligatorio"),
    ("coeficiente_desconocido", "base", [("ground.surcharge.coefficient", "kp")],
     "ground", "el documento no coincide con el esquema:"),
    ("torón_sin_smts", "base", [("anchors.tendon", {"type": "strand"})],
     "anchors.tendon.strand_smts", 'es obligatorio con type "strand"'),
    ("barra_con_smts", "base", [("anchors.tendon", {"type": "bar", "strand_smts": 260.7})],
     "anchors.tendon.strand_smts", 'no corresponde con type "bar"'),
    ("by_stratum_con_transferencia", "base", [("anchors.bond.by_stratum", True)],
     "anchors.bond.ultimate_transfer", "no corresponde con by_stratum: true"),
    ("sin_transferencia_ni_by_stratum", "base", [("anchors.bond.ultimate_transfer", MISSING)],
     "anchors.bond.ultimate_transfer", "es obligatorio salvo con by_stratum: true"),
    ("plane_phi_55", "base", [("anchors.plane_phi", 55.0)],
     "anchors.plane_phi", "debe estar entre 0 y 50 grados, sin incluirlos"),
    ("plane_phi_desconocido", "base", [("anchors.plane_phi", "max")],
     "anchors", "el documento no coincide con el esquema:"),
    ("recubrimiento_negativo", "base", [("anchors.min_cover", -1.0)],
     "anchors.min_cover", "debe ser mayor o igual que 0"),
    ("razon_admisible_1_2", "base", [("structure.allowable_ratio", 1.2)],
     "structure.allowable_ratio", "debe ser mayor que 0 y como máximo 1"),
    ("campo_desconocido_en_estrato", "base", [("ground.strata.0.extra", 1)],
     "ground", "el documento no coincide con el esquema:"),
    ("anchored_wall_con_version_0_1", "base", [("version", "0.1")],
     "version", 'el tipo "anchored_wall" pide "version": "0.3"'),
    ("anchored_wall_con_version_0_2", "base", [("version", "0.2")],
     "version", 'el tipo "anchored_wall" pide "version": "0.3"'),
    ("version_0_9", "base", [("version", "0.9")],
     "version", 'versión no admitida: "0.9"; este motor lee la 0.1, la 0.2 y la 0.3'),
    # MB3-D1 (E6 D-1 y E7): `basal`, `undrained_strength`, `wall.embedment` con `given` y `wall.shear_capacity`.
    ("basal_sin_method", "base", CU + [("basal", {"width": 8.0, "condition": "temporary"})],
     "basal.method", "es obligatorio"),
    ("basal_method_desconocido", "base", CU + [("basal", {**BASAL_DAS, "method": "chang_2000"})],
     "basal.method", 'debe ser "das_chang" o "terzaghi" o "bjerrum_eide"'),
    ("basal_campo_desconocido", "base", CU + [("basal", {**BASAL_DAS, "profundidad": 3.0})],
     "basal.profundidad", "campo desconocido"),
    ("basal_sin_width", "base", CU + [("basal", {"method": "das_chang", "condition": "temporary"})],
     "basal.width", "es obligatorio"),
    ("basal_width_cero", "base", CU + [("basal", {**BASAL_DAS, "width": 0.0})],
     "basal.width", "debe ser mayor que 0"),
    ("basal_width_texto", "base", CU + [("basal", {**BASAL_DAS, "width": "8"})],
     "basal.width", "debe ser un número finito"),
    ("basal_length_cero", "base", CU + [("basal", {**BASAL_DAS, "length": 0.0})],
     "basal.length", "debe ser mayor que 0"),
    ("basal_length_con_terzaghi", "base", CU + [("basal", {**BASAL_TERZAGHI, "length": 20.0})],
     "basal.length", 'solo se usa con "das_chang"'),
    ("basal_das_chang_con_nc", "base", CU + [("basal", {**BASAL_DAS, "nc": 6.0})],
     "basal.nc", 'solo se usa con "terzaghi" y "bjerrum_eide"'),
    ("basal_terzaghi_sin_nc", "base", CU + [("basal", {**BASAL_TERZAGHI, "nc": MISSING})],
     "basal.nc", 'es obligatorio con "terzaghi" (dato del gráfico de Nc)'),
    ("basal_bjerrum_sin_nc", "base", CU + [("basal", {**BASAL_BJERRUM, "nc": MISSING})],
     "basal.nc", 'es obligatorio con "bjerrum_eide" (dato del gráfico de Nc)'),
    ("basal_nc_13", "base", CU + [("basal", {**BASAL_TERZAGHI, "nc": 13.0})],
     "basal.nc", "debe ser mayor que 0 y como máximo 12"),
    ("basal_nc_cero", "base", CU + [("basal", {**BASAL_BJERRUM, "nc": 0.0})],
     "basal.nc", "debe ser mayor que 0 y como máximo 12"),
    ("basal_firm_depth_negativo", "base", CU + [("basal", {**BASAL_DAS, "firm_depth": -1.0})],
     "basal.firm_depth", "debe ser mayor o igual que 0"),
    ("basal_sin_condition", "base", CU + [("basal", {"method": "das_chang", "width": 8.0})],
     "basal.condition", "es obligatorio"),
    ("basal_condition_desconocida", "base", CU + [("basal", {**BASAL_DAS, "condition": "provisional"})],
     "basal.condition", 'debe ser "permanent" o "temporary"'),
    ("basal_no_es_objeto", "base", CU + [("basal", [BASAL_DAS])],
     "basal", "debe ser un objeto"),
    ("resistencia_no_drenada_cero", "base", [("ground.strata.0.undrained_strength", 0.0)],
     "ground.strata[0].undrained_strength", "debe ser mayor que 0"),
    ("resistencia_no_drenada_negativa", "base", [("ground.strata.1.undrained_strength", -5.0)],
     "ground.strata[1].undrained_strength", "debe ser mayor que 0"),
    ("empotramiento_given_sin_depth", "base", [("wall.embedment", {"method": "given"})],
     "wall.embedment.depth", 'es obligatorio con method "given"'),
    ("empotramiento_given_negativo", "base", [("wall.embedment", {"method": "given", "depth": -0.5})],
     "wall.embedment.depth", "debe ser mayor o igual que 0"),
    ("empotramiento_none_con_depth", "base", [("wall.embedment", {"method": "none", "depth": 3.0})],
     "wall.embedment.depth", 'solo se usa con method "given"'),
    ("empotramiento_numero_suelto", "base", [("wall.embedment", 4.5)],
     "wall.embedment", "debe ser un objeto"),
    ("capacidad_de_corte_cero", "base", [("wall.shear_capacity", 0.0)],
     "wall.shear_capacity", "debe ser mayor que 0"),
    ("capacidad_de_corte_negativa", "base", [("wall.shear_capacity", -300.0)],
     "wall.shear_capacity", "debe ser mayor que 0"),
]

# Aceptados por el esquema 0.3 y rechazados por el motor: (id, base, cambios, path, mensaje, motivo).
SOLO_MOTOR_03 = [
    ("estratos_fuera_de_orden", "base", [("ground.strata.1.top_depth", 0.0)],
     "ground.strata[1].top_depth", "deben ir en orden creciente",
     "compara cada top_depth con el del estrato anterior"),
    ("basal_length_menor_que_width", "base", CU + [("basal", {**BASAL_DAS, "length": 7.9})],
     "basal.length", "debe ser ≥ basal.width", "compara length con width"),
    ("basal_firm_depth_sobre_el_sello", "base", CU + [("basal", {**BASAL_DAS, "firm_depth": 10.0})],
     "basal.firm_depth", "debe ser mayor que wall.height", "compara firm_depth con wall.height"),
    ("basal_falta_resistencia_no_drenada_en_el_estrato_cruzado", "base",
     [("ground.strata.0.undrained_strength", 40.0), ("basal", {**BASAL_DAS, "firm_depth": MISSING})],
     "ground.strata[1].undrained_strength", "falta: el mecanismo de fondo cruza este estrato (hasta z = 15.657 m)",
     "depende de B′ = mín(T, B/√2), de wall.height y de los techos de los estratos"),
    ("falta_peso_saturado_donde_cruza_la_napa", "base", [("ground.strata.1.unit_weight_sat", MISSING)],
     "ground.strata[1].unit_weight_sat", "falta: la napa cruza este estrato dentro de la altura excavada",
     "depende de table_depth, de wall.height y de los techos de los estratos"),
    ("peso_saturado_no_mayor_que_gamma_w", "base", [("ground.strata.1.unit_weight_sat", 9.0)],
     "ground.strata[1].unit_weight_sat", "debe ser mayor que el peso unitario del agua",
     "compara unit_weight_sat con water.unit_weight (9,81 por omisión)"),
    ("nivel_de_la_excavacion_bajo_la_altura", "base", [("ground.water.excavation_depth", 11.0)],
     "ground.water.excavation_depth", "debe estar entre table_depth y height",
     "compara excavation_depth con table_depth y wall.height"),
    ("fila_en_la_altura", "base", [("anchors.rows.2.depth", 10.0)],
     "anchors.rows[2].depth", "debe ser menor que wall.height", "compara depth con wall.height"),
    ("filas_fuera_de_orden", "base", [("anchors.rows.1.depth", 2.0)],
     "anchors.rows[1].depth", "deben ir en orden creciente", "compara cada depth con el de la fila anterior"),
    ("bulbo_max_menor_que_min", "base", [("anchors.bond.max_length", 4.0)],
     "anchors.bond.max_length", "debe ser mayor o igual que min_length", "compara dos campos del bulbo"),
    ("bulbo_de_fila_max_menor_que_el_min_comun", "base", [("anchors.rows.1.bond", {"max_length": 3.0})],
     "anchors.rows[1].bond.max_length", "debe ser mayor o igual que min_length",
     "compara el campo de la fila con el del bulbo común (mezcla campo a campo)"),
    ("tabla_6_combinacion_no_valida", "base",
     [("anchors.bond.ultimate_transfer", {"table": "fhwa_table_6", "soil": "sand", "density": "stiff"})],
     "anchors.bond.ultimate_transfer", 'combinación no válida de la tabla 6 de FHWA: soil "sand" con density "stiff"',
     "la combinación de soil y density es una tabla de dos entradas; el esquema solo enumera los nombres"),
    ("fila_con_by_stratum_y_transferencia_comun", "base", [("anchors.rows.1.bond", {"by_stratum": True})],
     "anchors.rows[1].bond.by_stratum", "no corresponde con by_stratum: true",
     "la fila hereda ultimate_transfer del bulbo común: depende de la mezcla"),
    ("catalogo_propio_con_id_repetido", "base", [("structure.catalog", [
        {"id": "W1", "section_modulus": 100.0, "depth": 400.0, "flange_width": 150.0},
        {"id": "W1", "section_modulus": 200.0, "depth": 500.0, "flange_width": 160.0}])],
     "structure.catalog", 'id repetido: "W1"', "unicidad entre los elementos de un arreglo"),
]


def test_el_esquema_03_es_draft_2020_12_valido():
    Draft202012Validator.check_schema(json.loads(SCHEMA_03.read_text(encoding="utf-8")))


def test_03_cada_objeto_rechaza_campos_desconocidos():
    esquema = json.loads(SCHEMA_03.read_text(encoding="utf-8"))
    faltan: list[str] = []

    def recorrer(nodo, ruta):
        if isinstance(nodo, dict):
            if nodo.get("type") == "object" and nodo.get("additionalProperties") is not False:
                faltan.append(ruta)
            for k, v in nodo.items():
                if k != "const" and k != "enum":
                    recorrer(v, f"{ruta}/{k}")
        elif isinstance(nodo, list):
            for i, v in enumerate(nodo):
                recorrer(v, f"{ruta}/{i}")

    recorrer(esquema, "")
    assert faltan == []


@pytest.mark.parametrize("nombre", DOCS_01_02)
def test_03_acepta_los_documentos_de_la_0_1_y_la_0_2_tal_como_estan(nombre):
    errores = list(_esquema_03().iter_errors(_cargar(DATA / nombre)))
    assert errores == [], errores[0].message if errores else ""


@pytest.mark.parametrize("nombre", DOCS_01_02)
def test_03_esquema_y_motor_aceptan_los_documentos_de_la_0_1_y_la_0_2_con_la_version_0_3(nombre, tmp_path):
    doc = _cambiar(_cargar(DATA / nombre), [("version", "0.3")])
    assert list(_esquema_03().iter_errors(doc)) == [], f"el esquema 0.3 rechaza «{nombre}» con version 0.3"
    p = _motor(doc, tmp_path)
    assert p.returncode == 0, p.stderr
    assert json.loads(p.stdout)["document_version"] == "0.3"


@pytest.mark.parametrize("nombre", ["craig_ejemplo_6_4.ogw.json", "kramer_ejemplo_11_1.ogw.json",
                                    "das_tablestaca.ogw.json", "fhwa_ejemplo_1.ogw.json"])
def test_03_el_informe_de_los_tipos_viejos_no_cambia_con_la_version_0_3(nombre, tmp_path):
    original = _cargar(DATA / nombre)
    a = _motor(original, tmp_path)
    b = _motor(_cambiar(original, [("version", "0.3")]), tmp_path)
    assert a.returncode == 0 and b.returncode == 0, a.stderr + b.stderr
    informe_a, informe_b = json.loads(a.stdout), json.loads(b.stdout)
    informe_a["document_version"] = informe_b["document_version"] = None
    assert informe_a == informe_b


@pytest.mark.parametrize("caso", RECHAZA_03, ids=lambda c: c[0])
def test_03_esquema_y_motor_rechazan_el_mismo_documento(caso, tmp_path):
    nombre, base, cambios, path, mensaje = caso
    doc = _cambiar(_base_03(base), cambios)
    assert list(_esquema_03().iter_errors(doc)), f"el esquema 0.3 debería rechazar «{nombre}»"
    p = _motor(doc, tmp_path)
    assert p.returncode == 2, p.stdout + p.stderr
    esperado = _rechazo_esperado(path, mensaje)
    assert esperado in p.stderr, f"stderr: {p.stderr!r}; se esperaba {esperado!r}"


@pytest.mark.parametrize("caso", SOLO_MOTOR_03, ids=lambda c: c[0])
def test_03_solo_el_motor_valida_esta_regla(caso, tmp_path):
    nombre, base, cambios, path, mensaje, motivo = caso
    assert motivo, "cada regla del motor lleva su motivo"
    doc = _cambiar(_base_03(base), cambios)
    assert list(_esquema_03().iter_errors(doc)) == [], f"el esquema 0.3 no debe expresar «{nombre}»: {motivo}"
    p = _motor(doc, tmp_path)
    assert p.returncode == 2, p.stdout + p.stderr
    esperado = _rechazo_esperado(path, mensaje)
    assert esperado in p.stderr, f"stderr: {p.stderr!r}; se esperaba {esperado!r}"


@pytest.mark.parametrize("nombre", sorted(BASES_03))
def test_03_esquema_y_motor_aceptan_los_documentos_de_anchored_wall(nombre, tmp_path):
    doc = _base_03(nombre)
    assert list(_esquema_03().iter_errors(doc)) == [], f"el esquema 0.3 rechaza «{nombre}»"
    p = _motor(doc, tmp_path)
    assert p.returncode == 0, p.stderr
    informe = json.loads(p.stdout)
    assert informe["wall_type"] == "anchored_wall"
    assert informe["document_version"] == "0.3"
    assert [w["code"] for w in informe["warnings"]][0] == "embedment_not_checked"


def test_03_esquema_y_motor_aceptan_los_documentos_del_fixture(tmp_path):
    casos = json.loads(FIXTURE_03.read_text(encoding="utf-8"))["cases"]
    assert len(casos) >= 40
    esquema = _esquema_03()
    for caso in casos:
        doc = caso["input"]
        errores = list(esquema.iter_errors(doc))
        assert errores == [], f"{caso['id']}: {errores[0].message}"
        p = _motor(doc, tmp_path)
        assert p.returncode == 0, f"{caso['id']}: {p.stderr}"


def test_03_los_valores_por_omision_son_validos(tmp_path):
    doc = _cambiar(_base_03("base"), [("wall.embedment", MISSING), ("ground.water", "none"),
                                      ("ground.surcharge", MISSING), ("structure", MISSING),
                                      ("anchors.plane_phi", MISSING), ("anchors.unbonded", MISSING)])
    assert list(_esquema_03().iter_errors(doc)) == []
    assert _motor(doc, tmp_path).returncode == 0


def test_03_una_fila_trae_su_propia_inclinacion_y_separacion(tmp_path):
    doc = _cambiar(_base_03("base"), [("anchors.inclination", MISSING), ("anchors.spacing", MISSING)])
    for fila in doc["anchors"]["rows"]:
        fila["inclination"], fila["spacing"] = 10.0, 2.0
    assert list(_esquema_03().iter_errors(doc)) == []
    assert _motor(doc, tmp_path).returncode == 0


# --- MB3-D1: `basal`, `undrained_strength`, `wall.embedment` con `given` y `wall.shear_capacity` -------------------------

# Aceptados por el esquema y por el motor: (id, cambios sobre la base).
VALIDOS_03_D = [
    ("basal_das_chang", CU + [("basal", BASAL_DAS)]),
    ("basal_das_chang_sin_length_ni_firm_depth", CU + [("basal", {**BASAL_DAS, "length": MISSING, "firm_depth": MISSING})]),
    ("basal_das_chang_cuadrado", CU + [("basal", {**BASAL_DAS, "length": 8.0})]),
    ("basal_terzaghi", CU + [("basal", BASAL_TERZAGHI)]),
    ("basal_bjerrum_eide", CU + [("basal", BASAL_BJERRUM)]),
    ("basal_nc_12", CU + [("basal", {**BASAL_BJERRUM, "nc": 12.0})]),
    ("empotramiento_given", [("wall.embedment", {"method": "given", "depth": 4.5})]),
    ("empotramiento_given_cero", [("wall.embedment", {"method": "given", "depth": 0.0})]),
    ("capacidad_de_corte", [("wall.shear_capacity", 350.0)]),
    ("resistencia_no_drenada_sin_basal", CU),
    ("el_puente_completo", CU + [("wall.embedment", {"method": "given", "depth": 3.0}),
                                   ("wall.shear_capacity", 420.0), ("basal", BASAL_BJERRUM)]),
]


@pytest.mark.parametrize("caso", VALIDOS_03_D, ids=lambda c: c[0])
def test_03_esquema_y_motor_aceptan_los_campos_de_mb3_d1(caso, tmp_path):
    nombre, cambios = caso
    doc = _cambiar(_base_03("base"), cambios)
    assert list(_esquema_03().iter_errors(doc)) == [], f"el esquema 0.3 rechaza «{nombre}»"
    p = _motor(doc, tmp_path)
    assert p.returncode == 0, p.stderr
    informe = json.loads(p.stdout)
    assert ("basal" in informe) == ("basal" in doc)
    assert [w["code"] for w in informe["warnings"]][0] == "embedment_not_checked"


def test_03_los_campos_de_mb3_d1_solo_existen_en_anchored_wall():
    # `basal` en un tipo de la 0.1 o la 0.2 es un campo desconocido, también con la versión 0.3.
    for nombre in ("fhwa_ejemplo_1.ogw.json", "craig_ejemplo_6_4.ogw.json"):
        doc = _cambiar(_cargar(DATA / nombre), [("version", "0.3"), ("basal", BASAL_DAS)])
        assert list(_esquema_03().iter_errors(doc)), nombre

