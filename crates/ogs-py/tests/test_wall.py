"""Diseño de muros: ``wall_design``, ``wall_design_json`` y ``wall_version`` con el wheel instalado.

Cifras de referencia: FHWA-IF-99-015 (apéndice A, ejemplo 1), Craig (ejemplo 6.4), Kramer (ejemplo 11.1) y Das (tablestaca),
con la tolerancia fijada para cada cifra (0,5 %, 1 %, 0,5 % y 1,5 %). El texto de ``ogs wall`` se compara solo si ``OGS_BIN``
apunta a un binario ``ogs`` de la misma rama; si no, esa prueba se omite.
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


def load_text(name: str) -> str:
    return (EXAMPLES / name).read_text(encoding="utf-8")


def load(name: str) -> dict:
    return json.loads(load_text(name))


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
