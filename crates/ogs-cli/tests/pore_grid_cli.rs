//! T1 (F10.10): `ogs pore-grid <csv> --id … --quantity … --interpolation … [--outside …]` imprime el fragmento JSON de un
//! objeto de `water.pore_grids`. El lector y las reglas son los de `ogs-core` (`pore_grid_csv`); aquí se prueba el
//! binario: los argumentos, el fragmento y sus códigos de salida, y que el fragmento, dentro de un modelo v0.10, pasa la
//! validación del motor.

use std::fs;
use std::path::PathBuf;
use std::process::{Command, Output};

const TRIANGLE: &str = "x,y,v\n20,15,24\n70,15,28\n20,25,24\n70,25,28\n";

fn ogs(args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_ogs"))
        .args(args)
        .output()
        .expect("el binario ogs arranca")
}

fn stdout(out: &Output) -> String {
    String::from_utf8(out.stdout.clone()).expect("stdout UTF-8")
}

fn stderr(out: &Output) -> String {
    String::from_utf8(out.stderr.clone()).expect("stderr UTF-8")
}

/// A file in the test scratch directory.
fn scratch(name: &str, text: &str) -> PathBuf {
    scratch_bytes(name, text.as_bytes())
}

fn scratch_bytes(name: &str, bytes: &[u8]) -> PathBuf {
    let path = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(format!("pore_grid_cli_{name}"));
    fs::write(&path, bytes).expect("se escribe el archivo de la prueba");
    path
}

fn grid_args<'a>(path: &'a str, extra: &[&'a str]) -> Vec<&'a str> {
    let mut args = vec![
        "pore-grid",
        path,
        "--id",
        "g1",
        "--quantity",
        "total_head",
        "--interpolation",
        "tin",
    ];
    args.extend_from_slice(extra);
    args
}

fn fragment(csv: &str, name: &str) -> serde_json::Value {
    let path = scratch(name, csv);
    let out = ogs(&grid_args(path.to_str().unwrap(), &[]));
    assert_eq!(out.status.code(), Some(0), "{}", stderr(&out));
    serde_json::from_str(&stdout(&out)).expect("stdout es JSON")
}

/// The v0.10 document of the tests; `grid` goes in `water.pore_grids` and `use_it` makes the first material read it.
fn model(grid: &serde_json::Value, use_it: bool) -> serde_json::Value {
    let mut material = serde_json::json!({
        "id": "soil", "name": "Soil", "model": "mohr_coulomb", "unit_weight": 20.0,
        "cohesion": 3.0, "friction_angle": 19.6
    });
    if use_it {
        material["pore_grid"] = grid["id"].clone();
    }
    serde_json::json!({
        "format": "opengeoslide", "version": "0.10", "units": "SI",
        "materials": [material],
        "regions": [{"material": "soil", "polygon": [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]]}],
        "water": {"unit_weight": 9.81, "pore_grids": [grid]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": ["bishop"], "slices": 20,
                     "surface": {"type": "circle", "xc": 29.35, "yc": 54.35, "r": 29.35}}
    })
}

#[test]
fn it_prints_the_fragment_with_the_fields_of_the_schema() {
    let value = fragment(TRIANGLE, "fields.csv");
    assert_eq!(value["id"], "g1");
    assert_eq!(value["quantity"], "total_head");
    assert_eq!(value["interpolation"], "tin");
    assert_eq!(value["outside"], "error", "sin --outside, error");
    assert_eq!(
        value["points"],
        serde_json::json!([
            [20.0, 15.0, 24.0],
            [70.0, 15.0, 28.0],
            [20.0, 25.0, 24.0],
            [70.0, 25.0, 28.0]
        ])
    );
    assert_eq!(value.as_object().unwrap().len(), 5);
}

#[test]
fn the_options_go_in_any_order_and_outside_is_read() {
    let path = scratch("order.csv", TRIANGLE);
    let path = path.to_str().unwrap();
    let out = ogs(&[
        "pore-grid",
        "--outside",
        "extrapolate",
        "--interpolation",
        "tps",
        "--quantity",
        "pressure_head",
        "--id",
        "g2",
        path,
    ]);
    assert_eq!(out.status.code(), Some(0), "{}", stderr(&out));
    let value: serde_json::Value = serde_json::from_str(&stdout(&out)).unwrap();
    assert_eq!(value["id"], "g2");
    assert_eq!(value["quantity"], "pressure_head");
    assert_eq!(value["interpolation"], "tps");
    assert_eq!(value["outside"], "extrapolate");
}

#[test]
fn the_fragment_inside_a_v010_model_passes_the_validation_of_the_engine() {
    let grid = fragment(TRIANGLE, "validate.csv");
    for use_it in [false, true] {
        let doc = model(&grid, use_it);
        let parsed: ogs_core::model::Model =
            serde_json::from_value(doc).expect("el modelo se lee con el fragmento");
        ogs_core::loads::validate_document(&parsed)
            .unwrap_or_else(|e| panic!("el motor rechaza el fragmento (use_it = {use_it}): {e}"));
    }
}

#[test]
fn the_cli_analyzes_a_model_whose_grid_nobody_reads() {
    let grid = fragment(TRIANGLE, "unused.csv");
    let path = scratch("unused.ogs.json", &model(&grid, false).to_string());
    let out = ogs(&["analyze", path.to_str().unwrap()]);
    assert_eq!(out.status.code(), Some(0), "{}", stderr(&out));
}

/// Desde W1b-int el motor lee la grilla; ya no queda el stub `AG-W1c`/`AG-W1b`. `TRIANGLE` cubre y ∈ [15, 25], mientras
/// que las bases del círculo del modelo van de y = 25 a 35. Con `outside: error` (el valor por omisión del fragmento),
/// la superficie es inválida con motivo `pore_grid_outside` (F10.4, E20q §1) y el CLI sale con 2.
#[test]
fn a_model_whose_grid_does_not_cover_the_surface_stops_with_pore_grid_outside() {
    let grid = fragment(TRIANGLE, "used.csv");
    let path = scratch("used.ogs.json", &model(&grid, true).to_string());
    let out = ogs(&["analyze", path.to_str().unwrap()]);
    assert_eq!(out.status.code(), Some(2), "{}", stderr(&out));
    assert!(
        stderr(&out).contains("pore_grid_outside"),
        "{}",
        stderr(&out)
    );
}

/// Una grilla de `total_head` salida de `ogs pore-grid` que cubre todo el modelo, constante en y y lineal en x por tramos
/// (columnas en x = 20, 30, 50 y 70), da el mismo FS que su línea piezométrica (E20q; la lente G midió una diferencia
/// ≤ 3e-15). La línea queda bajo el terreno y por encima de las bases centrales: si el motor no leyera la grilla, el FS
/// sería el del talud seco (0,98580 frente a 0,73693).
#[test]
fn a_model_that_reads_a_grid_that_covers_it_gives_the_fs_of_its_line() {
    const COVER: &str = "x,y,v\n20,15,24.9\n30,15,24.9\n50,15,33\n70,15,33\n20,40,24.9\n30,40,24.9\n50,40,33\n70,40,33\n";
    let grid = fragment(COVER, "cover.csv");
    let fos = |doc: serde_json::Value, name: &str| -> f64 {
        let path = scratch(name, &doc.to_string());
        let out = ogs(&["analyze", path.to_str().unwrap()]);
        assert_eq!(out.status.code(), Some(0), "{}", stderr(&out));
        let report: serde_json::Value =
            serde_json::from_str(&stdout(&out)).expect("stdout es JSON");
        assert_eq!(report["results"][0]["status"], "converged");
        report["results"][0]["fos"]
            .as_f64()
            .expect("el FS es un número")
    };
    let from_grid = fos(model(&grid, true), "cover.ogs.json");
    let mut with_line = model(&grid, false);
    with_line["water"]["piezometric_line"] =
        serde_json::json!([[20.0, 24.9], [30.0, 24.9], [50.0, 33.0], [70.0, 33.0]]);
    let from_line = fos(with_line, "cover_line.ogs.json");
    let dry = fos(
        {
            let mut d = model(&grid, false);
            d["water"].as_object_mut().unwrap().remove("pore_grids");
            d
        },
        "cover_dry.ogs.json",
    );
    assert!(
        (from_grid - from_line).abs() <= 1e-12 * from_line,
        "grilla {from_grid}, línea {from_line}"
    );
    assert!(
        (from_grid - dry).abs() > 0.1,
        "grilla {from_grid}, seco {dry}"
    );
}

#[test]
fn a_bad_row_exits_with_2_and_names_the_line() {
    let path = scratch("badrow.csv", "x,y,v\n0,0,10\n10,0\n0,10,14\n");
    let out = ogs(&grid_args(path.to_str().unwrap(), &[]));
    assert_eq!(out.status.code(), Some(2));
    assert!(out.stdout.is_empty(), "un fragmento en un CSV inválido");
    assert!(
        stderr(&out).starts_with("ogs: InvalidCsv: línea 3"),
        "{}",
        stderr(&out)
    );
}

#[test]
fn the_engine_rules_exit_with_2_and_their_text() {
    let collinear = scratch("collinear.csv", "0,0,1\n1,1,2\n2,2,3\n");
    let out = ogs(&grid_args(collinear.to_str().unwrap(), &[]));
    assert_eq!(out.status.code(), Some(2));
    assert!(out.stdout.is_empty());
    assert!(
        stderr(&out).contains("todos sus puntos sobre una recta"),
        "{}",
        stderr(&out)
    );

    let path = scratch("tin_extrapolate.csv", TRIANGLE);
    let out = ogs(&grid_args(
        path.to_str().unwrap(),
        &["--outside", "extrapolate"],
    ));
    assert_eq!(out.status.code(), Some(2));
    assert!(
        stderr(&out).contains("TIN no extrapola: usa tps o agrega puntos en el borde"),
        "{}",
        stderr(&out)
    );

    let many: String = (0..2001)
        .map(|i| format!("{},{},{}\n", i % 50, i / 50, i % 7))
        .collect();
    let path = scratch("many.csv", &many);
    let mut args = grid_args(path.to_str().unwrap(), &[]);
    let last = args.len() - 1;
    args[last] = "tps";
    let out = ogs(&args);
    assert_eq!(out.status.code(), Some(2));
    assert!(
        stderr(&out).contains("tps admite hasta 2000") && stderr(&out).contains("tin"),
        "{}",
        stderr(&out)
    );
}

#[test]
fn a_missing_file_and_missing_or_wrong_arguments_exit_with_2() {
    let out = ogs(&grid_args("/no/existe/grilla.csv", &[]));
    assert_eq!(out.status.code(), Some(2));
    assert!(
        stderr(&out).starts_with("ogs: no se puede leer /no/existe/grilla.csv"),
        "{}",
        stderr(&out)
    );

    let path = scratch("args.csv", TRIANGLE);
    let path = path.to_str().unwrap();
    for (args, needle) in [
        (vec!["pore-grid"], "pore-grid"),
        (
            vec![
                "pore-grid",
                path,
                "--quantity",
                "total_head",
                "--interpolation",
                "tin",
            ],
            "--id",
        ),
        (
            vec!["pore-grid", path, "--id", "g1", "--interpolation", "tin"],
            "--quantity",
        ),
        (
            vec!["pore-grid", path, "--id", "g1", "--quantity", "total_head"],
            "--interpolation",
        ),
        (
            vec![
                "pore-grid",
                path,
                "--id",
                "g1",
                "--quantity",
                "head",
                "--interpolation",
                "tin",
            ],
            "quantity",
        ),
        (
            vec![
                "pore-grid",
                path,
                "--id",
                "g1",
                "--quantity",
                "total_head",
                "--interpolation",
                "tin",
                "--bogus",
                "1",
            ],
            "--bogus",
        ),
        (
            vec![
                "pore-grid",
                path,
                path,
                "--id",
                "g1",
                "--quantity",
                "total_head",
                "--interpolation",
                "tin",
            ],
            "un solo archivo",
        ),
    ] {
        let out = ogs(&args);
        assert_eq!(out.status.code(), Some(2), "{args:?}");
        assert!(out.stdout.is_empty(), "{args:?}");
        assert!(stderr(&out).contains(needle), "{args:?}: {}", stderr(&out));
    }
}

/// PUL-1 · W-03: un archivo que no es UTF-8 da el error del lector, en español y con su forma (`InvalidCsv: …`), y no el
/// de la lectura del sistema. Casos 26 (UTF-16 LE con BOM), 26c (UTF-16 BE con BOM) y 41 (Latin-1 en un comentario) de la
/// revisión W; el wheel y la web dicen lo mismo (`test_pore_grid_csv.py`, `waterNamed.csvParity.ag.test.ts`).
#[test]
fn a_file_that_is_not_utf8_exits_with_2_and_the_reader_error() {
    let body = "0,0,10\n10,0,12\n0,10,14\n";
    let utf16le: Vec<u8> = [0xff, 0xfe]
        .into_iter()
        .chain(body.encode_utf16().flat_map(u16::to_le_bytes))
        .collect();
    let utf16be: Vec<u8> = [0xfe, 0xff]
        .into_iter()
        .chain(body.encode_utf16().flat_map(u16::to_be_bytes))
        .collect();
    let latin1: Vec<u8> = b"# ca\xf1a\n"
        .iter()
        .chain(body.as_bytes())
        .copied()
        .collect();
    for (name, bytes) in [
        ("26_utf16le_bom", utf16le),
        ("26c_utf16be_bom", utf16be),
        ("41_latin1_en_comentario", latin1),
    ] {
        let path = scratch_bytes(&format!("{name}.csv"), &bytes);
        let out = ogs(&grid_args(path.to_str().unwrap(), &[]));
        assert_eq!(out.status.code(), Some(2), "{name}");
        assert!(out.stdout.is_empty(), "{name}");
        assert_eq!(
            stderr(&out),
            "ogs: InvalidCsv: el archivo no es UTF-8\n",
            "{name}"
        );
    }
    // UTF-8 válido con acento: se lee.
    let path = scratch(
        "42_utf8_valido_acento.csv",
        "# caña\n0,0,10\n10,0,12\n0,10,14\n",
    );
    assert_eq!(
        ogs(&grid_args(path.to_str().unwrap(), &[])).status.code(),
        Some(0)
    );
}

/// PUL-1: `ogs pore-grid --help` (o `-h`, en cualquier posición) imprime el uso del subcomando en stdout y sale con 0; no pide el archivo
/// ni los argumentos. Hoy ningún otro subcomando tiene `--help` (el uso general sale por stderr con el código 2 ante un subcomando desconocido).
#[test]
fn help_prints_the_usage_of_the_subcommand_and_exits_with_0() {
    let path = scratch("help.csv", TRIANGLE);
    let path = path.to_str().unwrap();
    for args in [
        vec!["pore-grid", "--help"],
        vec!["pore-grid", "-h"],
        vec!["pore-grid", path, "--id", "g1", "--help"],
        vec!["pore-grid", "--quantity", "total_head", "-h"],
    ] {
        let out = ogs(&args);
        assert_eq!(out.status.code(), Some(0), "{args:?}: {}", stderr(&out));
        assert!(out.stderr.is_empty(), "{args:?}: {}", stderr(&out));
        let text = stdout(&out);
        for needle in [
            "uso: ogs pore-grid <archivo.csv> --id <id>",
            "--quantity <total_head|pressure_head|pore_pressure>",
            "--interpolation <tin|tps>",
            "[--outside <error|extrapolate>]",
            "water.pore_grids",
            "x,y,v",
            "--help",
        ] {
            assert!(
                text.contains(needle),
                "{args:?}: falta {needle:?} en {text}"
            );
        }
    }
}

/// La ayuda no cambia lo demás: sin argumentos sigue pidiendo el archivo (con el código 2) y el resto de los subcomandos no tiene `--help`.
#[test]
fn help_does_not_change_the_errors_of_the_command() {
    let out = ogs(&["pore-grid"]);
    assert_eq!(out.status.code(), Some(2));
    assert!(
        stderr(&out).contains("pore-grid: falta el archivo CSV"),
        "{}",
        stderr(&out)
    );
    let out = ogs(&["pore-grid", "--bogus"]);
    assert_eq!(out.status.code(), Some(2));
    assert!(
        stderr(&out).contains("opción desconocida --bogus"),
        "{}",
        stderr(&out)
    );
}
