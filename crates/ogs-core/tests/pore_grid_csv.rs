//! T1 (F10.4 y F10.10): el lector de CSV de grillas de presión que comparten `ogs pore-grid` y
//! `opengeoslide.pore_grid_from_csv`. Las reglas son las del motor: aquí se comprueba el parser (encabezado, separador,
//! columnas, números, líneas del CSV) y que sus errores de validación son los mismos textos de `pore::validate`.

use ogs_core::model::{PoreGridSpec, PoreInterpolation, PoreOutside, PoreQuantity};
use ogs_core::pore_grid_csv::{MAX_CSV_BYTES, parse_pore_grid_csv, pore_grid_csv_to_json};

const TRIANGLE: &str = "0,0,10\n10,0,12\n0,10,14\n";

fn tin(text: &str) -> Result<PoreGridSpec, String> {
    parse_pore_grid_csv(
        text,
        "g1",
        PoreQuantity::TotalHead,
        PoreInterpolation::Tin,
        PoreOutside::Error,
    )
}

fn tps(text: &str, outside: PoreOutside) -> Result<PoreGridSpec, String> {
    parse_pore_grid_csv(
        text,
        "g1",
        PoreQuantity::PorePressure,
        PoreInterpolation::Tps,
        outside,
    )
}

fn err(r: Result<PoreGridSpec, String>) -> String {
    r.expect_err("el CSV debía rechazarse")
}

/// `n` puntos no colineales y distintos, en una malla de 50 columnas.
fn lattice(n: usize) -> String {
    (0..n)
        .map(|i| format!("{},{},{}\n", i % 50, i / 50, (i % 7) as f64))
        .collect()
}

#[test]
fn the_spec_carries_the_arguments_and_the_points_in_file_order() {
    let g = tin("10,0,12\n0,0,10\n0,10,14\n").unwrap();
    assert_eq!(g.id, "g1");
    assert_eq!(g.quantity, PoreQuantity::TotalHead);
    assert_eq!(g.interpolation, PoreInterpolation::Tin);
    assert_eq!(g.outside, Some(PoreOutside::Error));
    assert_eq!(
        g.points,
        vec![[10.0, 0.0, 12.0], [0.0, 0.0, 10.0], [0.0, 10.0, 14.0]]
    );
}

#[test]
fn the_header_is_optional_and_the_result_is_the_same() {
    let plain = tin(TRIANGLE).unwrap();
    for header in ["x,y,v", "X,Y,V", " x , y , v "] {
        let text = format!("{header}\n{TRIANGLE}");
        assert_eq!(tin(&text).unwrap(), plain, "encabezado {header:?}");
    }
}

#[test]
fn a_header_that_is_not_x_y_v_is_an_error_that_names_the_line() {
    let e = err(tin("x,y,valor\n0,0,10\n10,0,12\n0,10,14\n"));
    assert!(e.starts_with("InvalidCsv: línea 1"), "{e}");
    assert!(e.contains("x,y,v"), "{e}");
}

#[test]
fn a_row_with_some_numbers_is_data_not_a_header() {
    let e = err(tin("0,0,abc\n10,0,12\n0,10,14\n"));
    assert!(e.starts_with("InvalidCsv: línea 1"), "{e}");
    assert!(e.contains("columna 3"), "{e}");
    assert!(e.contains("abc"), "{e}");
}

#[test]
fn semicolon_and_tab_are_separators_and_the_decimal_comma_goes_with_them() {
    let plain = tin("0.5,0,10.25\n10,0,12\n0,10,14\n").unwrap();
    assert_eq!(
        tin("0,5;0;10,25\n10;0;12\n0;10;14\n").unwrap(),
        plain,
        "punto y coma con coma decimal"
    );
    assert_eq!(
        tin("0.5;0;10.25\n10;0;12\n0;10;14\n").unwrap(),
        plain,
        "punto y coma con punto decimal"
    );
    assert_eq!(
        tin("x\ty\tv\n0,5\t0\t10,25\n10\t0\t12\n0\t10\t14\n").unwrap(),
        plain,
        "tabulación"
    );
}

#[test]
fn the_decimal_comma_is_not_read_with_the_comma_separator() {
    // «0,5,0,10» son cuatro columnas con «,»: la coma decimal solo vale con otro separador (precedente: csv.ts, R11).
    let e = err(tin("0,5,0,10\n10,0,12\n0,10,14\n"));
    assert!(e.starts_with("InvalidCsv: línea 1"), "{e}");
    assert!(e.contains("4"), "{e}");
}

#[test]
fn blank_lines_comments_bom_and_crlf_are_ignored_and_lines_count_from_the_file() {
    let text = "\u{feff}# grilla de prueba\r\n\r\nx,y,v\r\n0,0,10\r\n   \r\n# otra\r\n10,0,12\r\n0,10,14\r\n";
    assert_eq!(tin(text).unwrap(), tin(TRIANGLE).unwrap());
    // el error de la fila 7 del archivo, contando comentarios y líneas vacías
    let bad = "# c\n\nx,y,v\n0,0,10\n\n# d\n10,0\n0,10,14\n";
    let e = err(tin(bad));
    assert!(e.starts_with("InvalidCsv: línea 7"), "{e}");
}

#[test]
fn rows_with_two_or_four_columns_name_the_line_and_the_count() {
    let e = err(tin("0,0,10\n10,0\n0,10,14\n"));
    assert!(e.starts_with("InvalidCsv: línea 2"), "{e}");
    assert!(e.contains("3 columnas") && e.contains("hay 2"), "{e}");
    let e = err(tin("0,0,10\n10,0,12\n0,10,14,99\n"));
    assert!(e.starts_with("InvalidCsv: línea 3"), "{e}");
    assert!(e.contains("3 columnas") && e.contains("hay 4"), "{e}");
    let e = err(tin("0,0,10,\n10,0,12\n0,10,14\n"));
    assert!(e.starts_with("InvalidCsv: línea 1"), "{e}");
}

#[test]
fn non_finite_numbers_name_the_line_and_the_column() {
    for (bad, line, col) in [
        ("0,0,10\nNaN,0,12\n0,10,14\n", 2, "columna 1"),
        ("0,0,10\n10,inf,12\n0,10,14\n", 2, "columna 2"),
        ("0,0,10\n10,0,12\n0,10,-Infinity\n", 3, "columna 3"),
        ("0,0,1e999\n10,0,12\n0,10,14\n", 1, "columna 3"),
    ] {
        let e = err(tin(bad));
        assert!(e.starts_with(&format!("InvalidCsv: línea {line}")), "{e}");
        assert!(e.contains(col) && e.contains("no finito"), "{e}");
    }
}

#[test]
fn a_text_that_is_not_a_number_is_an_error_with_the_text() {
    let e = err(tin("0,0,10\n10,0,1x2\n0,10,14\n"));
    assert!(e.starts_with("InvalidCsv: línea 2"), "{e}");
    assert!(e.contains("columna 3") && e.contains("1x2"), "{e}");
}

#[test]
fn duplicates_name_both_lines_and_keep_the_engine_text() {
    let e = err(tin("# c\n0,0,10\n10,0,12\n0,10,14\n0.0,-0.0,99\n"));
    assert!(
        e.starts_with("InvalidModel: la grilla 'g1' tiene dos puntos con el mismo (x, y): (0, 0)"),
        "{e}"
    );
    assert!(e.contains("líneas 2 y 5"), "{e}");
}

#[test]
fn collinear_and_too_few_points_are_the_engine_errors() {
    let e = err(tin("0,0,1\n1,1,2\n2,2,3\n"));
    assert!(e.starts_with("InvalidModel: la grilla 'g1' tiene todos sus puntos sobre una recta"));
    let e = err(tin("0,0,1\n1,1,2\n"));
    assert!(e.starts_with(
        "InvalidModel: la grilla 'g1' necesita al menos 3 puntos no colineales, no 2"
    ));
    let e = err(tin("x,y,v\n"));
    assert!(e.contains("no 0"), "{e}");
    let e = err(tin(""));
    assert!(e.contains("no 0"), "{e}");
}

#[test]
fn tin_does_not_extrapolate_and_tps_does() {
    let e = err(parse_pore_grid_csv(
        TRIANGLE,
        "g1",
        PoreQuantity::TotalHead,
        PoreInterpolation::Tin,
        PoreOutside::Extrapolate,
    ));
    assert_eq!(
        e,
        "InvalidModel: la grilla 'g1': TIN no extrapola: usa tps o agrega puntos en el borde"
    );
    let g = tps(TRIANGLE, PoreOutside::Extrapolate).unwrap();
    assert_eq!(g.outside, Some(PoreOutside::Extrapolate));
}

#[test]
fn tps_takes_2000_points_and_not_2001_while_tin_takes_both() {
    assert_eq!(
        tps(&lattice(2000), PoreOutside::Error)
            .unwrap()
            .points
            .len(),
        2000
    );
    let e = err(tps(&lattice(2001), PoreOutside::Error));
    assert!(
        e.starts_with("InvalidModel: la grilla 'g1' tiene 2001 puntos y tps admite hasta 2000")
    );
    assert!(e.contains("tin"), "{e}");
    assert_eq!(tin(&lattice(2001)).unwrap().points.len(), 2001);
}

#[test]
fn an_empty_id_and_an_oversized_file_are_errors() {
    let e = err(parse_pore_grid_csv(
        TRIANGLE,
        "",
        PoreQuantity::TotalHead,
        PoreInterpolation::Tin,
        PoreOutside::Error,
    ));
    assert!(e.contains("id de la grilla está vacío"), "{e}");
    let big = format!("# {}\n{TRIANGLE}", "x".repeat(MAX_CSV_BYTES));
    let e = err(tin(&big));
    assert!(e.starts_with("InvalidCsv:") && e.contains("2 MB"), "{e}");
}

/// A v0.10 document with the grid of `points` in `water.pore_grids`, as the engine reads it.
fn engine_error(points: &str, interpolation: &str, outside: &str) -> String {
    let doc = format!(
        r#"{{"format":"opengeoslide","version":"0.10","units":"SI",
        "materials":[{{"id":"soil","name":"Soil","model":"mohr_coulomb","unit_weight":20.0,"cohesion":3.0,"friction_angle":19.6}}],
        "regions":[{{"material":"soil","polygon":[[20,20],[20,25],[30,25],[50,35],[70,35],[70,20]]}}],
        "water":{{"unit_weight":9.81,"pore_grids":[{{"id":"g1","quantity":"total_head","interpolation":"{interpolation}","outside":"{outside}","points":{points}}}]}},
        "slope":{{"direction":"right_to_left"}},
        "analysis":{{"methods":["bishop"],"slices":20,"surface":{{"type":"circle","xc":29.35,"yc":54.35,"r":29.35}}}}}}"#
    );
    ogs_core::analyze_json(&doc).expect_err("el motor debía rechazar la grilla")
}

#[test]
fn the_validation_errors_are_the_text_of_the_engine() {
    // colineales
    assert_eq!(
        err(tin("0,0,1\n1,1,2\n2,2,3\n")),
        engine_error("[[0,0,1],[1,1,2],[2,2,3]]", "tin", "error")
    );
    // menos de 3 puntos
    assert_eq!(
        err(tin("0,0,1\n1,1,2\n")),
        engine_error("[[0,0,1],[1,1,2]]", "tin", "error")
    );
    // tin con extrapolate
    assert_eq!(
        err(parse_pore_grid_csv(
            TRIANGLE,
            "g1",
            PoreQuantity::TotalHead,
            PoreInterpolation::Tin,
            PoreOutside::Extrapolate
        )),
        engine_error("[[0,0,10],[10,0,12],[0,10,14]]", "tin", "extrapolate")
    );
    // duplicado: el motor dice lo mismo, el CSV agrega las líneas
    let engine = engine_error("[[0,0,10],[10,0,12],[0,10,14],[0,0,99]]", "tin", "error");
    assert!(
        err(tin("0,0,10\n10,0,12\n0,10,14\n0,0,99\n")).starts_with(&engine),
        "{engine}"
    );
}

#[test]
fn the_json_fragment_has_the_fields_of_the_schema_and_reads_back_as_the_same_spec() {
    let text = pore_grid_csv_to_json(
        "x,y,v\n0,0,10\n10,0,12.5\n0,10,14\n",
        "g1",
        "total_head",
        "tin",
        "error",
    )
    .unwrap();
    let value: serde_json::Value = serde_json::from_str(&text).unwrap();
    let object = value.as_object().unwrap();
    let mut keys: Vec<&str> = object.keys().map(String::as_str).collect();
    keys.sort_unstable();
    assert_eq!(
        keys,
        ["id", "interpolation", "outside", "points", "quantity"]
    );
    assert_eq!(value["id"], "g1");
    assert_eq!(value["quantity"], "total_head");
    assert_eq!(value["interpolation"], "tin");
    assert_eq!(value["outside"], "error");
    assert_eq!(
        value["points"],
        serde_json::json!([[0.0, 0.0, 10.0], [10.0, 0.0, 12.5], [0.0, 10.0, 14.0]])
    );
    let spec: PoreGridSpec = serde_json::from_str(&text).expect("el fragmento es un PoreGridSpec");
    assert_eq!(
        spec,
        tin("0,0,10\n10,0,12.5\n0,10,14\n").unwrap(),
        "el JSON y el spec son el mismo objeto"
    );
}

#[test]
fn the_json_entry_reads_the_names_and_rejects_the_unknown_ones() {
    for (quantity, interpolation, outside, what) in [
        ("head", "tin", "error", "quantity"),
        ("total_head", "linear", "error", "interpolation"),
        ("total_head", "tin", "clamp", "outside"),
        ("Total_Head", "tin", "error", "quantity"),
    ] {
        let e = pore_grid_csv_to_json(TRIANGLE, "g1", quantity, interpolation, outside)
            .expect_err("nombre desconocido");
        assert!(e.starts_with("InvalidModel:") && e.contains(what), "{e}");
    }
    let ok = pore_grid_csv_to_json(TRIANGLE, "g1", "pressure_head", "tps", "extrapolate").unwrap();
    assert!(ok.contains("\"pressure_head\"") && ok.contains("\"extrapolate\""));
}

#[test]
fn the_id_is_escaped_in_the_json() {
    let text = pore_grid_csv_to_json(TRIANGLE, "a\"b\\c", "total_head", "tin", "error").unwrap();
    let value: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(value["id"], "a\"b\\c");
}

/// PUL-1 · W-01: el lector recorta lo que `str::trim` (`White_Space`) y nada más. La web recorta lo mismo
/// (`waterNamed.csvParity.ag.test.ts`, casos 27, 28 y 29). Un U+FEFF en medio del archivo no es un espacio.
#[test]
fn trim_is_white_space_so_a_bom_inside_is_an_error_and_a_nel_is_a_space() {
    let e = err(tin("x,y,v\n0,0,10\n\u{feff}10,0,12\n0,10,14\n"));
    assert!(
        e.starts_with("InvalidCsv: línea 3: la columna 1 no es un número"),
        "{e}"
    );
    let e = err(tin("0,0,10\n10,\u{feff}0,12\n0,10,14\n"));
    assert!(
        e.starts_with("InvalidCsv: línea 2: la columna 2 no es un número"),
        "{e}"
    );
    let g = tin("0,0,10\n10,\u{85}0,12\n0,10,14\n").unwrap();
    assert_eq!(g, tin(TRIANGLE).unwrap());
}

/// PUL-1 · W-03: los bytes que no son UTF-8 son el error del lector (el mismo en la CLI, el wheel y la web); el BOM se queda
/// en el texto y el lector quita el del inicio.
#[test]
fn bytes_that_are_not_utf8_are_the_reader_error() {
    use ogs_core::pore_grid_csv::{NOT_UTF8, decode_csv};
    assert_eq!(NOT_UTF8, "InvalidCsv: el archivo no es UTF-8");
    for bytes in [
        &b"\xff\xfex\x00,\x00"[..],
        b"\xfe\xff\x00x",
        b"# ca\xf1a\n0,0,1\n",
    ] {
        assert_eq!(decode_csv(bytes).unwrap_err(), NOT_UTF8);
    }
    let with_bom = decode_csv(b"\xef\xbb\xbf0,0,10\n10,0,12\n0,10,14\n").unwrap();
    assert!(with_bom.starts_with('\u{feff}'));
    assert_eq!(tin(with_bom).unwrap(), tin(TRIANGLE).unwrap());
    assert_eq!(decode_csv("# caña\n".as_bytes()).unwrap(), "# caña\n");
}

/// PUL-1 · W-04: las líneas del mensaje son las del punto que reporta `check_points`, el primero en el orden canónico (por x y
/// luego y), y no las del primer duplicado que aparece en el archivo. Caso 40 de la revisión W.
#[test]
fn the_lines_of_a_duplicate_are_those_of_the_point_the_engine_reports() {
    // (5, 5) se repite primero en el archivo (líneas 1 y 2), pero el motor reporta (0, 0), el primero en orden canónico.
    let e = err(tin("5,5,1\n5,5,2\n0,0,3\n0,0,4\n"));
    assert_eq!(
        e,
        "InvalidModel: la grilla 'g1' tiene dos puntos con el mismo (x, y): (0, 0) (líneas 3 y 4 del CSV)"
    );
    // con los puntos repetidos entremezclados: las dos primeras líneas de (0, 0)
    let e = err(tin("# c\n5,5,1\n0,0,2\n5,5,3\n0,0,4\n0,0,5\n"));
    assert!(e.contains("(0, 0) (líneas 3 y 5 del CSV)"), "{e}");
    // -0 y 0 son el mismo punto, y se ordena por x antes que por y
    let e = err(tin("1,0,1\n-0.0,2,2\n1,0,3\n0.0,2,4\n"));
    assert!(e.contains("(0, 2) (líneas 2 y 4 del CSV)"), "{e}");
}
