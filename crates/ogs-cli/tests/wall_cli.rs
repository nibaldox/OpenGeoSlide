//! `ogs wall` (contrato MB §4, C1): el binario, sus códigos de salida y la tabla `--csv`. Los documentos son el ejemplo
//! público de FHWA, el sintético S1 y copias modificadas en un directorio de la prueba; no hay datos del caso académico.

use std::fs;
use std::path::PathBuf;
use std::process::{Command, Output};

const FHWA: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../ogs-wall/tests/data/fhwa_ejemplo_1.ogw.json"
);
const S1: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../ogs-wall/tests/data/sintetico_s1.ogw.json"
);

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

/// A file in the test scratch directory, with `edit` applied to the JSON of `source`.
fn edited_copy(source: &str, name: &str, edit: impl FnOnce(&mut serde_json::Value)) -> PathBuf {
    let mut doc: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(source).expect("el ejemplo existe"))
            .expect("JSON");
    edit(&mut doc);
    let path = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(name);
    fs::write(
        &path,
        serde_json::to_string_pretty(&doc).expect("serializa"),
    )
    .expect("escribe la copia");
    path
}

#[test]
fn json_report_of_fhwa_exits_0_and_th0_is_168_within_half_a_percent() {
    let out = ogs(&["wall", FHWA]);
    assert_eq!(out.status.code(), Some(0), "stderr: {}", stderr(&out));
    let report: serde_json::Value =
        serde_json::from_str(&stdout(&out)).expect("el informe es JSON");
    let th0 = report["loads"]["th"][0]
        .as_f64()
        .expect("loads.th[0] es un número");
    assert!((th0 - 168.0).abs() / 168.0 <= 0.005, "loads.th[0] = {th0}");
    assert_eq!(report["document_version"], "0.1");
}

#[test]
fn json_report_is_the_same_text_as_design_json() {
    let input = fs::read_to_string(FHWA).expect("FHWA");
    let out = ogs(&["wall", FHWA]);
    assert_eq!(
        stdout(&out),
        format!(
            "{}\n",
            ogs_wall::design_json(&input).expect("FHWA se diseña")
        )
    );
}

#[test]
fn document_with_three_anchor_rows_exits_2_and_names_anchors_rows() {
    let path = edited_copy(FHWA, "wall_cli_tres_filas.ogw.json", |doc| {
        doc["anchors"]["rows"]
            .as_array_mut()
            .expect("filas")
            .push(serde_json::json!({ "depth": 3.0 }));
    });
    let out = ogs(&["wall", path.to_str().unwrap()]);
    assert_eq!(out.status.code(), Some(2));
    assert!(
        stderr(&out).starts_with("ogs: "),
        "stderr: {}",
        stderr(&out)
    );
    assert!(
        stderr(&out).contains("anchors.rows"),
        "stderr: {}",
        stderr(&out)
    );
    assert!(stdout(&out).is_empty());
}

#[test]
fn missing_file_exits_2_with_read_error() {
    let out = ogs(&["wall", "no-existe-muro.ogw.json"]);
    assert_eq!(out.status.code(), Some(2));
    assert!(
        stderr(&out).starts_with("ogs: no se puede leer no-existe-muro.ogw.json"),
        "stderr: {}",
        stderr(&out)
    );
}

#[test]
fn missing_file_with_csv_exits_2() {
    let out = ogs(&["wall", "no-existe-muro.ogw.json", "--csv"]);
    assert_eq!(out.status.code(), Some(2));
    assert!(
        stderr(&out).starts_with("ogs: no se puede leer"),
        "stderr: {}",
        stderr(&out)
    );
}

#[test]
fn wall_without_file_prints_usage_and_exits_2() {
    for args in [&["wall"][..], &["wall", "--csv"][..]] {
        let out = ogs(args);
        assert_eq!(out.status.code(), Some(2), "{args:?}");
        assert!(
            stderr(&out).starts_with("uso: ogs "),
            "{args:?}: {}",
            stderr(&out)
        );
    }
}

#[test]
fn csv_of_s1_has_46_lines_of_30_fields_and_the_optimum_row() {
    let out = ogs(&["wall", S1, "--csv"]);
    assert_eq!(out.status.code(), Some(0), "stderr: {}", stderr(&out));
    let text = stdout(&out);
    assert!(text.ends_with("\r\n"), "CRLF al final");
    let lines: Vec<&str> = text.split("\r\n").collect();
    // `split` leaves an empty piece after the last CRLF.
    assert_eq!(lines.last(), Some(&""));
    let records = &lines[..lines.len() - 1];
    assert_eq!(records.len(), 46, "cabecera más 45 alternativas");
    for line in records {
        assert!(
            !line.contains('"'),
            "S1 no tiene celdas con comillas: {line}"
        );
        assert_eq!(line.split(',').count(), 30, "campos de: {line}");
    }
    assert!(
        records.iter().any(|line| line.starts_with("3.4,15,")),
        "falta la fila del óptimo 3,4 m y 15°"
    );
}

#[test]
fn csv_flag_may_come_before_the_path() {
    let after = ogs(&["wall", S1, "--csv"]);
    let before = ogs(&["wall", "--csv", S1]);
    assert_eq!(after.status.code(), Some(0));
    assert_eq!(stdout(&after), stdout(&before));
}

#[test]
fn csv_of_a_document_without_optimization_is_header_plus_one_row() {
    let path = edited_copy(S1, "wall_cli_sin_optimizacion.ogw.json", |doc| {
        doc.as_object_mut().expect("objeto").remove("optimization");
    });
    let out = ogs(&["wall", path.to_str().unwrap(), "--csv"]);
    assert_eq!(out.status.code(), Some(0), "stderr: {}", stderr(&out));
    assert_eq!(
        stdout(&out).split("\r\n").filter(|l| !l.is_empty()).count(),
        2
    );
}
