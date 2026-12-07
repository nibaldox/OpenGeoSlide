"""T1 (F10.10): ``opengeoslide.pore_grid_from_csv`` con el wheel instalado.

Lee un CSV ``x,y,v`` y devuelve el objeto de ``water.pore_grids``. El lector y las reglas son los de ``ogs-core``
(``pore_grid_csv``), los mismos de ``ogs pore-grid``: el texto de la CLI se compara solo si ``OGS_BIN`` apunta a un
binario ``ogs`` de la misma rama; si no, esa prueba se omite. Los errores son ``ValueError``, como en ``analyze``.
"""

import copy
import json
import os
import subprocess
from pathlib import Path

import pytest

import opengeoslide
from opengeoslide import _core

TRIANGLE = "x,y,v\n20,15,24\n70,15,28\n20,25,24\n70,25,28\n"
EXPECTED = {
    "id": "g1",
    "quantity": "total_head",
    "interpolation": "tin",
    "outside": "error",
    "points": [[20.0, 15.0, 24.0], [70.0, 15.0, 28.0], [20.0, 25.0, 24.0], [70.0, 25.0, 28.0]],
}
CIRCLE = {"type": "circle", "xc": 29.35, "yc": 54.35, "r": 29.35}


def write(tmp_path: Path, text: str, name: str = "grid.csv") -> Path:
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


def model_with(grid: dict) -> dict:
    return {
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [{"id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 20.0,
                       "cohesion": 3.0, "friction_angle": 19.6}],
        "regions": [{"material": "soil", "polygon": [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]]}],
        "water": {"unit_weight": 9.81, "pore_grids": [copy.deepcopy(grid)]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 20, "surface": CIRCLE},
    }


def test_it_returns_the_object_of_water_pore_grids(tmp_path):
    grid = opengeoslide.pore_grid_from_csv(write(tmp_path, TRIANGLE), "g1", "total_head", "tin")
    assert grid == EXPECTED
    assert isinstance(grid, dict)


def test_outside_is_error_by_default_and_a_str_path_works(tmp_path):
    path = str(write(tmp_path, TRIANGLE))
    default = opengeoslide.pore_grid_from_csv(path, "g1", "total_head", "tin")
    assert default["outside"] == "error"
    explicit = opengeoslide.pore_grid_from_csv(path, "g1", "total_head", "tin", outside="error")
    assert explicit == default
    spline = opengeoslide.pore_grid_from_csv(path, "g2", "pressure_head", "tps", "extrapolate")
    assert (spline["id"], spline["quantity"], spline["interpolation"], spline["outside"]) == (
        "g2", "pressure_head", "tps", "extrapolate")


def test_the_header_and_the_separator_do_not_change_the_object(tmp_path):
    body = "20,15,24\n70,15,28\n20,25,24\n70,25,28\n"
    variants = [
        body,
        "# comentario\n\nX,Y,V\n" + body,
        "\ufeff" + TRIANGLE.replace(",", ";"),
        "x\ty\tv\n" + body.replace(",", "\t"),
    ]
    for i, text in enumerate(variants):
        got = opengeoslide.pore_grid_from_csv(write(tmp_path, text, f"v{i}.csv"), "g1", "total_head", "tin")
        assert got == EXPECTED, i


def test_the_object_goes_into_a_v010_model_that_the_engine_accepts(tmp_path):
    grid = opengeoslide.pore_grid_from_csv(write(tmp_path, TRIANGLE), "g1", "total_head", "tin")
    # la grilla declarada y sin material que la lea: el motor valida y analiza
    report = opengeoslide.analyze(model_with(grid))
    assert report["results"][0]["status"] == "converged"


def test_a_material_that_reads_a_grid_that_does_not_cover_the_surface_stops_with_pore_grid_outside(tmp_path):
    """Desde W1b-int el motor lee la grilla. ``TRIANGLE`` cubre y ∈ [15, 25] y las bases del círculo van de y = 25 a 35:
    con ``outside: error``, ``ValueError`` con el motivo ``pore_grid_outside`` (F10.4, E20q §1)."""
    grid = opengeoslide.pore_grid_from_csv(write(tmp_path, TRIANGLE), "g1", "total_head", "tin")
    doc = model_with(grid)
    doc["materials"][0]["pore_grid"] = "g1"
    with pytest.raises(ValueError, match="pore_grid_outside"):
        opengeoslide.analyze(doc)


def test_a_material_that_reads_a_grid_that_covers_it_gives_the_fs_of_its_line(tmp_path):
    """Una grilla de ``total_head`` constante en y y lineal en x por tramos da el FS de su línea piezométrica (E20q); sin
    la grilla, el talud seco da otro FS."""
    cover = ("x,y,v\n20,15,24.9\n30,15,24.9\n50,15,33\n70,15,33\n"
             "20,40,24.9\n30,40,24.9\n50,40,33\n70,40,33\n")
    grid = opengeoslide.pore_grid_from_csv(write(tmp_path, cover, "cover.csv"), "g1", "total_head", "tin")
    with_grid = model_with(grid)
    with_grid["materials"][0]["pore_grid"] = "g1"
    with_line = model_with(grid)
    with_line["water"]["piezometric_line"] = [[20.0, 24.9], [30.0, 24.9], [50.0, 33.0], [70.0, 33.0]]
    dry = model_with(grid)
    del dry["water"]["pore_grids"]
    fos = {}
    for name, doc in (("grid", with_grid), ("line", with_line), ("dry", dry)):
        result = opengeoslide.analyze(doc)["results"][0]
        assert result["status"] == "converged", (name, result)
        fos[name] = result["fos"]
    assert fos["grid"] == pytest.approx(fos["line"], rel=1e-12)
    assert abs(fos["grid"] - fos["dry"]) > 0.1, fos


@pytest.mark.parametrize(
    ("text", "needle"),
    [
        ("0,0,10\n10,0\n0,10,14\n", "InvalidCsv: línea 2"),
        ("0,0,10\n10,0,12\n0,10,14,9\n", "InvalidCsv: línea 3"),
        ("0,0,10\nNaN,0,12\n0,10,14\n", "no finito"),
        ("0,0,10\n10,0,abc\n0,10,14\n", "abc"),
        ("0,0,10\n10,0,12\n0,10,14\n0,0,99\n", "el mismo (x, y)"),
        ("0,0,1\n1,1,2\n2,2,3\n", "sobre una recta"),
        ("0,0,1\n1,1,2\n", "al menos 3 puntos"),
        ("x,y,valor\n0,0,10\n", "InvalidCsv: línea 1"),
    ],
)
def test_the_errors_are_value_errors_with_the_message_of_the_engine(tmp_path, text, needle):
    with pytest.raises(ValueError) as info:
        opengeoslide.pore_grid_from_csv(write(tmp_path, text), "g1", "total_head", "tin")
    assert needle in str(info.value)


def test_tin_does_not_extrapolate_and_tps_has_a_cap(tmp_path):
    path = write(tmp_path, TRIANGLE)
    with pytest.raises(ValueError, match="TIN no extrapola: usa tps o agrega puntos en el borde"):
        opengeoslide.pore_grid_from_csv(path, "g1", "total_head", "tin", "extrapolate")
    many = write(tmp_path, "".join(f"{i % 50},{i // 50},{i % 7}\n" for i in range(2001)), "many.csv")
    with pytest.raises(ValueError, match=r"tps admite hasta 2000.*tin"):
        opengeoslide.pore_grid_from_csv(many, "g1", "total_head", "tps")
    assert len(opengeoslide.pore_grid_from_csv(many, "g1", "total_head", "tin")["points"]) == 2001


@pytest.mark.parametrize(
    ("quantity", "interpolation", "outside", "what"),
    [("head", "tin", "error", "quantity"), ("total_head", "linear", "error", "interpolation"),
     ("total_head", "tin", "clamp", "outside")],
)
def test_an_unknown_name_is_a_value_error(tmp_path, quantity, interpolation, outside, what):
    with pytest.raises(ValueError, match=what):
        opengeoslide.pore_grid_from_csv(write(tmp_path, TRIANGLE), "g1", quantity, interpolation, outside)


def test_a_missing_file_is_the_usual_os_error_and_the_core_reads_no_file(tmp_path):
    with pytest.raises(FileNotFoundError):
        opengeoslide.pore_grid_from_csv(tmp_path / "no-existe.csv", "g1", "total_head", "tin")
    # el núcleo recibe texto: la lectura del archivo es del envoltorio, no del motor
    assert json.loads(_core.pore_grid_csv_to_json(TRIANGLE, "g1", "total_head", "tin", "error")) == EXPECTED


def test_the_function_is_exported_and_documented():
    assert "pore_grid_from_csv" in opengeoslide.__all__
    doc = opengeoslide.pore_grid_from_csv.__doc__
    for part in ("x,y,v", "water.pore_grids", "ValueError", "0.10", "ogs pore-grid"):
        assert part in doc, part


@pytest.mark.skipif(not os.environ.get("OGS_BIN"), reason="requiere OGS_BIN con un binario ogs de la misma rama")
@pytest.mark.parametrize(
    ("quantity", "interpolation", "outside"),
    [("total_head", "tin", "error"), ("pore_pressure", "tps", "extrapolate"), ("pressure_head", "tps", "error")],
)
def test_it_returns_the_same_object_as_the_cli(tmp_path, quantity, interpolation, outside):
    path = write(tmp_path, "# c\n" + TRIANGLE + "35,20,26.5\n")
    proc = subprocess.run(
        [os.environ["OGS_BIN"], "pore-grid", str(path), "--id", "g1", "--quantity", quantity,
         "--interpolation", interpolation, "--outside", outside],
        capture_output=True, text=True, encoding="utf-8", check=True,
    )
    from_wheel = opengeoslide.pore_grid_from_csv(path, "g1", quantity, interpolation, outside)
    assert json.loads(proc.stdout) == from_wheel
    # `ogs pore-grid` escribe con println!: el texto del núcleo más el salto de línea final
    text = _core.pore_grid_csv_to_json(path.read_text(encoding="utf-8"), "g1", quantity, interpolation, outside)
    assert proc.stdout == text + "\n"


@pytest.mark.skipif(not os.environ.get("OGS_BIN"), reason="requiere OGS_BIN con un binario ogs de la misma rama")
def test_the_error_of_the_cli_is_the_message_of_the_wheel(tmp_path):
    path = write(tmp_path, "0,0,10\n10,0\n0,10,14\n")
    proc = subprocess.run(
        [os.environ["OGS_BIN"], "pore-grid", str(path), "--id", "g1", "--quantity", "total_head",
         "--interpolation", "tin"],
        capture_output=True, text=True, encoding="utf-8",
    )
    assert proc.returncode == 2
    with pytest.raises(ValueError) as info:
        opengeoslide.pore_grid_from_csv(path, "g1", "total_head", "tin")
    assert proc.stderr == f"ogs: {info.value}\n"


def write_bytes(tmp_path: Path, data: bytes, name: str = "grid.csv") -> Path:
    path = tmp_path / name
    path.write_bytes(data)
    return path


def cli_stderr(path: Path) -> str:
    proc = subprocess.run(
        [os.environ["OGS_BIN"], "pore-grid", str(path), "--id", "g1", "--quantity", "total_head",
         "--interpolation", "tin"],
        capture_output=True, text=True, encoding="utf-8",
    )
    assert proc.returncode == 2, proc.stdout
    return proc.stderr


# PUL-1 · W-02: el archivo llega al lector sin traducir los finales de línea (un CR aislado no es un salto: lo mismo que lee
# `ogs pore-grid` con `fs::read_to_string`). Casos 37, 53 y 54 de la revisión W.
CR_CASES = [
    ("37_solo_CR", b"x,y,v\r0,0,10\r10,0,12\r0,10,14\r", "InvalidCsv: línea 1: se esperaban 3 columnas (x, y, v) y hay 9"),
    ("53_CR_aislado_en_medio_cuenta_lineas", b"x,y,v\n0,0,10\n10,0,12\r0,10\n0,10,14\n",
     "InvalidCsv: línea 3: se esperaban 3 columnas (x, y, v) y hay 4"),
    ("54_CR_aislado_tras_encabezado", b"x,y,v\r# comentario\r0,0,10\r10,0\n0,10,14\n",
     "InvalidCsv: línea 1: se esperaban 3 columnas (x, y, v) y hay 6"),
]


@pytest.mark.parametrize(("name", "data", "message"), CR_CASES, ids=[c[0] for c in CR_CASES])
def test_a_lone_cr_is_not_a_line_break_in_the_wheel(tmp_path, name, data, message):
    with pytest.raises(ValueError) as info:
        opengeoslide.pore_grid_from_csv(write_bytes(tmp_path, data), "g1", "total_head", "tin")
    assert str(info.value) == message


@pytest.mark.skipif(not os.environ.get("OGS_BIN"), reason="requiere OGS_BIN con un binario ogs de la misma rama")
@pytest.mark.parametrize(("name", "data", "message"), CR_CASES, ids=[c[0] for c in CR_CASES])
def test_the_cr_cases_give_the_same_error_as_the_cli(tmp_path, name, data, message):
    path = write_bytes(tmp_path, data)
    with pytest.raises(ValueError) as info:
        opengeoslide.pore_grid_from_csv(path, "g1", "total_head", "tin")
    assert cli_stderr(path) == f"ogs: {info.value}\n"


def test_crlf_files_still_read(tmp_path):
    crlf = TRIANGLE.replace("\n", "\r\n").encode("utf-8")
    grid = opengeoslide.pore_grid_from_csv(write_bytes(tmp_path, crlf), "g1", "total_head", "tin")
    assert grid == EXPECTED


# PUL-1 · W-03: un archivo que no es UTF-8 es el mismo error en la CLI, el wheel y la web (casos 26, 26c y 41 de la revisión W):
# ``ValueError("InvalidCsv: el archivo no es UTF-8")``, y no un ``UnicodeDecodeError`` con el texto de Python.
_BODY = "0,0,10\n10,0,12\n0,10,14\n"
NOT_UTF8_CASES = [
    ("26_utf16le_bom", b"\xff\xfe" + _BODY.encode("utf-16-le")),
    ("26c_utf16be_bom", b"\xfe\xff" + _BODY.encode("utf-16-be")),
    ("41_latin1_en_comentario", b"# ca\xf1a\n" + _BODY.encode("ascii")),
]


@pytest.mark.parametrize(("name", "data"), NOT_UTF8_CASES, ids=[c[0] for c in NOT_UTF8_CASES])
def test_a_file_that_is_not_utf8_is_the_reader_error(tmp_path, name, data):
    with pytest.raises(ValueError) as info:
        opengeoslide.pore_grid_from_csv(write_bytes(tmp_path, data), "g1", "total_head", "tin")
    assert not isinstance(info.value, UnicodeDecodeError)
    assert str(info.value) == "InvalidCsv: el archivo no es UTF-8"


@pytest.mark.skipif(not os.environ.get("OGS_BIN"), reason="requiere OGS_BIN con un binario ogs de la misma rama")
@pytest.mark.parametrize(("name", "data"), NOT_UTF8_CASES, ids=[c[0] for c in NOT_UTF8_CASES])
def test_the_encoding_error_of_the_cli_is_the_message_of_the_wheel(tmp_path, name, data):
    path = write_bytes(tmp_path, data)
    with pytest.raises(ValueError) as info:
        opengeoslide.pore_grid_from_csv(path, "g1", "total_head", "tin")
    assert cli_stderr(path) == f"ogs: {info.value}\n"


def test_utf8_with_accents_and_a_leading_bom_still_read(tmp_path):
    for data in ("# caña\n" + TRIANGLE, "\ufeff" + TRIANGLE):
        grid = opengeoslide.pore_grid_from_csv(write_bytes(tmp_path, data.encode("utf-8")), "g1", "total_head", "tin")
        assert grid == EXPECTED
