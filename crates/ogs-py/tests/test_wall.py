"""Diseño de muros: ``wall_design``, ``wall_design_json`` y ``wall_version`` con el wheel instalado.

Cifras de referencia: FHWA-IF-99-015 (apéndice A, ejemplo 1), Craig (ejemplo 6.4), Kramer (ejemplo 11.1) y Das (tablestaca),
con la tolerancia fijada para cada cifra (0,5 %, 1 %, 0,5 % y 1,5 %). El muro continuo anclado (``anchored_wall``, 0.3) se prueba con
el FHWA ej. 1 escrito como 0.3 (``examples/muro-continuo-anclado.ogw.json``, MB3-E9 E-9) y con Das ej. 10.3 (``basal``, FS 2,86).
El texto de ``ogs wall`` se compara solo si ``OGS_BIN`` apunta a un binario ``ogs`` de la misma rama; si no, esa prueba se omite.
"""

import copy
import json
import os
import subprocess
import tomllib
from pathlib import Path

import pytest

import opengeoslide

REPO_ROOT = Path(__file__).resolve().parents[3]
EXAMPLES = REPO_ROOT / "examples"
WALL_CARGO_TOML = REPO_ROOT / "crates" / "ogs-wall" / "Cargo.toml"
WORKSPACE_CARGO_TOML = REPO_ROOT / "Cargo.toml"
DATA = REPO_ROOT / "crates" / "ogs-wall" / "tests" / "data"
README = REPO_ROOT / "crates" / "ogs-py" / "README.md"

FHWA = "fhwa-ejemplo-1.ogw.json"
CRAIG = "craig-ejemplo-6-4.ogw.json"
KRAMER = "kramer-ejemplo-11-1.ogw.json"
DAS = "das-tablestaca.ogw.json"
TYPES = {
    FHWA: "soldier_pile_lagging",
    CRAIG: "cantilever_retaining",
    KRAMER: "earth_thrust",
    DAS: "cantilever_sheet_pile",
}


ANCHORED = "muro-continuo-anclado.ogw.json"  # examples/: FHWA ej. 1 como 0.3
DAS_10_3 = DATA / "mb3e_das_ejemplo_10_3.ogw.json"  # fondo (basal, das_chang)
CALTRANS_10_2 = DATA / "mb3e_caltrans_ejemplo_10_2.ogw.json"  # fondo (terzaghi), con avisos de fila y de Ns


def load_text(name: str) -> str:
    return (EXAMPLES / name).read_text(encoding="utf-8")


def load(name: str) -> dict:
    return json.loads(load_text(name))


def load_data(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def close(value: float, expected: float, percent: float) -> None:
    tolerance = abs(expected) * percent / 100
    assert abs(value - expected) <= tolerance, f"{value} no está a {percent} % de {expected}"


def codes(report: dict) -> list[str]:
    return [warning["code"] for warning in report["warnings"]]


def test_wall_version_matches_ogs_wall_cargo_toml():
    with WALL_CARGO_TOML.open("rb") as f:
        declared = tomllib.load(f)["package"]["version"]
    if isinstance(declared, dict):  # `version.workspace = true`: resolve from the root manifest
        with WORKSPACE_CARGO_TOML.open("rb") as f:
            declared = tomllib.load(f)["workspace"]["package"]["version"]
    assert opengeoslide.wall_version() == declared


def test_wall_functions_are_exported():
    for name in ("wall_design", "wall_design_json", "wall_version"):
        assert name in opengeoslide.__all__
        assert callable(getattr(opengeoslide, name))


def test_fhwa_tie_rod_load_and_hypotheses():
    report = opengeoslide.wall_design(load(FHWA))
    assert report["wall_type"] == "soldier_pile_lagging"
    close(report["loads"]["th"][0], 168.0, 0.5)
    assert len(report["assumptions"]) == 13
    assert "structural_checks_not_covered" in codes(report)


def test_craig_overturning_factor_rankine_case():
    report = opengeoslide.wall_design(load(CRAIG))
    assert report["wall_type"] == "cantilever_retaining"
    rankine = [case for case in report["stability"]["cases"] if case["id"] == "rankine"]
    assert len(rankine) == 1
    close(rankine[0]["fs_overturning"], 2.58, 1.0)
    assert "structural_checks_not_covered" in codes(report)


def test_kramer_mononobe_okabe_thrust_at_kh_015():
    report = opengeoslide.wall_design(load(KRAMER))
    assert report["wall_type"] == "earth_thrust"
    rows = [row for row in report["seismic"]["rows"] if row["kh"] == 0.15]
    assert len(rows) == 1
    close(rows[0]["pae"], 72.3, 0.5)
    assert "structural_checks_not_covered" in codes(report)


def test_das_sheet_pile_embedment():
    report = opengeoslide.wall_design(load(DAS))
    assert report["wall_type"] == "cantilever_sheet_pile"
    close(report["sheet_pile"]["embedment"], 5.46, 1.5)
    assert "structural_checks_not_covered" in codes(report)


@pytest.mark.parametrize("name", sorted(TYPES))
def test_each_example_reports_its_type_and_the_structural_notice(name):
    report = opengeoslide.wall_design(load(name))
    assert report["wall_type"] == TYPES[name]
    assert "structural_checks_not_covered" in codes(report)


def test_wall_design_is_the_parsed_wall_design_json():
    text = load_text(FHWA)
    assert opengeoslide.wall_design(json.loads(text)) == json.loads(opengeoslide.wall_design_json(text))


def test_invalid_document_is_value_error_with_path():
    doc = load(FHWA)
    doc["anchors"]["rows"].append({"depth": 8.0})  # tres filas: el formato exige exactamente dos
    with pytest.raises(ValueError) as info:
        opengeoslide.wall_design(doc)
    message = str(info.value)
    assert message.startswith("InvalidDocument: ")
    assert "anchors.rows" in message
    assert message == "InvalidDocument: anchors.rows: se requieren exactamente 2 filas de anclajes (hay 3)"


def test_invalid_document_through_json_text_is_value_error():
    doc = load(FHWA)
    doc["wall"]["height"] = 0.0
    with pytest.raises(ValueError, match=r"^InvalidDocument: wall\.height: debe ser mayor que 0$"):
        opengeoslide.wall_design_json(json.dumps(doc))


@pytest.mark.parametrize("bad", [float("nan"), float("inf"), float("-inf")])
def test_non_finite_number_is_value_error_with_location(bad):
    doc = copy.deepcopy(load(FHWA))
    doc["wall"]["height"] = bad
    with pytest.raises(ValueError, match=r"^InvalidDocument: .*documento\.wall\.height"):
        opengeoslide.wall_design(doc)


def test_text_that_is_not_json_is_value_error():
    with pytest.raises(ValueError, match=r"^Json: "):
        opengeoslide.wall_design_json("{ esto no es JSON")
    with pytest.raises(ValueError, match=r"^Json: "):
        opengeoslide.wall_design_json('{"wall": NaN}')


@pytest.mark.skipif(not os.environ.get("OGS_BIN"), reason="requiere OGS_BIN con un binario ogs de la misma rama")
def test_wall_design_json_matches_ogs_wall_cli_byte_for_byte():
    proc = subprocess.run(
        [os.environ["OGS_BIN"], "wall", str(EXAMPLES / FHWA)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    # `ogs wall` escribe el informe con println!: el texto de la función más el salto de línea final.
    assert proc.stdout == opengeoslide.wall_design_json(load_text(FHWA)) + "\n"


# ───────────────────────────── anchored_wall (0.3, MB3-E9 E-9) ─────────────────────────────


def test_public_anchored_example_is_the_published_fhwa_03_document():
    assert (EXAMPLES / ANCHORED).read_bytes() == (DATA / "mb3e_fhwa_ejemplo_1.ogw.json").read_bytes()
    doc = load(ANCHORED)
    assert (doc["version"], doc["wall"]["type"]) == ("0.3", "anchored_wall")


def test_anchored_wall_reports_its_type_and_blocks():
    report = opengeoslide.wall_design(load(ANCHORED))
    assert report["wall_type"] == "anchored_wall"
    assert report["document_version"] == "0.3"
    assert list(report)[:3] == ["engine", "document_version", "wall_type"]
    for block in ("assumptions", "pressure", "loads", "rows", "wall", "warnings"):
        assert block in report, block
    assert "basal" not in report  # sin `basal` en el documento no hay bloque de fondo
    pressure = report["pressure"]
    assert set(pressure["components"]) == {"earth", "surcharge", "water"}
    assert pressure["components"]["water"] == []  # sin agua
    assert len(pressure["total_diagram"]) > 0
    loads = report["loads"]
    assert loads["supports"] == [2.5, 6.25, 10.0]
    assert len(loads["tributary"]["anchors"]) == 2 and len(loads["hinge"]["anchors"]) == 2
    assert len(report["rows"]) == 2
    assert set(report["wall"]) >= {"beam", "moments", "m_design"}


def test_anchored_wall_fhwa_figures_and_row_design():
    report = opengeoslide.wall_design(load(ANCHORED))
    close(report["pressure"]["pe"], 43.6, 0.5)
    close(report["loads"]["tributary"]["anchors"][0], 168.0, 0.5)
    close(report["loads"]["tributary"]["anchors"][1], 172.0, 0.5)
    close(report["rows"][0]["design_load"], 435.0, 0.5)
    close(report["rows"][1]["design_load"], 445.0, 0.5)
    assert all(row["feasible"] for row in report["rows"])
    assert all(row["strands"] == 3 for row in report["rows"])


def test_anchored_wall_without_basal_warns_that_the_bottom_is_not_checked():
    report = opengeoslide.wall_design(load(ANCHORED))
    assert set(codes(report)) == {"embedment_not_checked", "stability_below_subgrade_not_checked", "structural_checks_not_covered"}
    by_code = {w["code"]: w for w in report["warnings"]}
    assert by_code["embedment_not_checked"]["path"] == "wall.embedment"
    assert "la estabilidad global y la del fondo no se verifican" in by_code["stability_below_subgrade_not_checked"]["message"]


def test_anchored_wall_basal_das_example_10_3_gives_2_86():
    report = opengeoslide.wall_design(load_data(DAS_10_3))
    basal = report["basal"]
    assert basal["method"] == "das_chang"
    close(basal["fs"], 2.86, 0.2)  # la cifra impresa (±0,005), con el recálculo de E0-a en 2,8607
    assert abs(basal["fs"] - 2.8607) < 1e-4
    assert basal["ok"] is True and basal["fs_min"] == 1.5 and basal["condition"] == "temporary"
    # con `basal` el aviso del fondo cambia: ya se verifica por levantamiento
    message = {w["code"]: w["message"] for w in report["warnings"]}["stability_below_subgrade_not_checked"]
    assert "la estabilidad global no se verifica y el bloque basal cubre solo el levantamiento del fondo" in message


def test_anchored_wall_basal_warnings_of_a_soft_clay_case():
    report = opengeoslide.wall_design(load_data(CALTRANS_10_2))
    close(report["basal"]["fs"], 1.54, 0.4)
    assert {"basal_ns_above_4", "row_not_feasible"} <= set(codes(report))
    warning = next(w for w in report["warnings"] if w["code"] == "basal_ns_above_4")
    assert warning["path"] == "basal"


def test_anchored_wall_documents_use_the_same_engine_as_the_json_function():
    for path in (EXAMPLES / ANCHORED, DAS_10_3):
        text = path.read_text(encoding="utf-8")
        assert opengeoslide.wall_design(json.loads(text)) == json.loads(opengeoslide.wall_design_json(text))


@pytest.mark.parametrize(
    ("edit", "expected"),
    [
        (
            lambda d: d["ground"]["surcharge"].pop("coefficient"),
            'InvalidDocument: ground.surcharge.coefficient: es obligatorio con pressure > 0: "ka", "k0" o un número ≥ 0',
        ),
        (lambda d: d["anchors"].__setitem__("rows", []), "InvalidDocument: anchors.rows: debe tener al menos una fila"),
    ],
)
def test_anchored_wall_invalid_document_is_value_error_with_path(edit, expected):
    doc = load(ANCHORED)
    edit(doc)
    with pytest.raises(ValueError) as info:
        opengeoslide.wall_design(doc)
    assert str(info.value) == expected


def test_anchored_wall_basal_invalid_nc_is_value_error_with_path():
    doc = load_data(CALTRANS_10_2)
    doc["basal"]["nc"] = 20.0
    with pytest.raises(ValueError, match=r"^InvalidDocument: basal\.nc: debe ser mayor que 0 y como máximo 12$"):
        opengeoslide.wall_design(doc)


@pytest.mark.skipif(not os.environ.get("OGS_BIN"), reason="requiere OGS_BIN con un binario ogs de la misma rama")
@pytest.mark.parametrize("path", [EXAMPLES / ANCHORED, DAS_10_3], ids=["fhwa-03", "das-10-3-basal"])
def test_anchored_wall_json_matches_ogs_wall_cli_byte_for_byte(path):
    proc = subprocess.run([os.environ["OGS_BIN"], "wall", str(path)], capture_output=True, text=True, encoding="utf-8", check=True)
    assert proc.stdout == opengeoslide.wall_design_json(path.read_text(encoding="utf-8")) + "\n"


def test_docstring_and_readme_describe_the_03_blocks():
    # El docstring de `wall_design` y el del paquete nombran los bloques del informe de la 0.3 y lo que solo usa el puente.
    for doc, words in (
        (opengeoslide.wall_design.__doc__ or "", ("rows", "wall.beam", "basal", "embedment", "shear_capacity", "puente", "muro-continuo-anclado.ogw.json")),
        (opengeoslide.__doc__ or "", ("rows", "basal", "embedment", "shear_capacity", "puente")),
    ):
        for word in words:
            assert word in doc, word
    assert "cuatro tipos" not in (opengeoslide.__doc__ or "")
    readme = README.read_text(encoding="utf-8")
    assert "cinco tipos" in readme and "cuatro tipos" not in readme
    for word in ("anchored_wall", "0.3", "`basal`", "embedment", "shear_capacity", "muro-continuo-anclado.ogw.json", "ogw-0.3.schema.json"):
        assert word in readme, word
