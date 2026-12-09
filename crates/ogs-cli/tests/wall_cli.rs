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

const KRAMER: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../ogs-wall/tests/data/kramer_ejemplo_11_1.ogw.json"
);
const DAS: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../ogs-wall/tests/data/das_tablestaca.ogw.json"
);
const CRAIG: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../ogs-wall/tests/data/craig_ejemplo_6_4.ogw.json"
);
const S2_WALL: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../ogs-wall/tests/data/sintetico_s2_muro.ogw.json"
);

/// The JSON report of a file, from the binary.
fn json_of(path: &str) -> serde_json::Value {
    let out = ogs(&["wall", path]);
    assert_eq!(out.status.code(), Some(0), "stderr: {}", stderr(&out));
    serde_json::from_str(&stdout(&out)).expect("el informe es JSON")
}

/// The lines of a CSV output, without the empty piece after the last CRLF.
fn csv_lines(path: &str) -> Vec<String> {
    let out = ogs(&["wall", path, "--csv"]);
    assert_eq!(out.status.code(), Some(0), "stderr: {}", stderr(&out));
    let text = stdout(&out);
    assert!(text.ends_with("\r\n"), "CRLF al final");
    text.split("\r\n")
        .filter(|l| !l.is_empty())
        .map(str::to_string)
        .collect()
}

/// `value` is within `tol` (relative) of `expected`.
fn within(value: f64, expected: f64, tol: f64, what: &str) {
    assert!(
        (value - expected).abs() <= tol * expected,
        "{what}: {value} frente a {expected} (tolerancia {tol})"
    );
}

#[test]
fn kramer_gives_pae_at_0_5_percent_of_72_3_in_the_row_of_0_15() {
    let report = json_of(KRAMER);
    assert_eq!(report["wall_type"], "earth_thrust");
    let pae = report["seismic"]["rows"][0]["pae"].as_f64().expect("P_AE");
    within(pae, 72.3, 0.005, "P_AE");
}

#[test]
fn das_gives_embedment_at_1_5_percent_of_5_46_and_max_moment_at_0_5_percent_of_209_39() {
    let report = json_of(DAS);
    assert_eq!(report["wall_type"], "cantilever_sheet_pile");
    let sheet = &report["sheet_pile"];
    within(sheet["embedment"].as_f64().expect("D"), 5.46, 0.015, "D");
    within(
        sheet["max_moment"].as_f64().expect("M_máx"),
        209.39,
        0.005,
        "M_máx",
    );
}

#[test]
fn craig_gives_fs_overturning_2_58_at_1_percent() {
    let report = json_of(CRAIG);
    assert_eq!(report["wall_type"], "cantilever_retaining");
    let fs = report["stability"]["cases"][0]["fs_overturning"]
        .as_f64()
        .expect("FS al volcamiento");
    within(fs, 2.58, 0.01, "FS al volcamiento");
}

#[test]
fn csv_of_das_has_the_header_and_six_points() {
    let lines = csv_lines(DAS);
    assert_eq!(lines.len(), 7, "cabecera más 6 puntos: {lines:?}");
    assert_eq!(lines[0], "depth,net_pressure");
}

#[test]
fn csv_of_s2_has_its_three_cases_and_not_the_sweep() {
    let lines = csv_lines(S2_WALL);
    assert_eq!(lines.len(), 4, "cabecera más 3 casos: {lines:?}");
    assert!(
        lines[0].starts_with("id,active_h,active_v,"),
        "{}",
        lines[0]
    );
    assert!(lines[1].starts_with("rankine,"));
    assert!(lines[3].starts_with("coulomb_wedge_without_adhesion,"));
}

#[test]
fn csv_of_kramer_has_the_header_and_one_row() {
    let lines = csv_lines(KRAMER);
    assert_eq!(lines.len(), 2, "cabecera más 1 fila: {lines:?}");
    assert_eq!(
        lines[0],
        "kh,psi,kae,pae,delta_pae,delta_pae_horizontal,delta_pae_seed_whitman,resultant_height,overturning_moment,status"
    );
    assert!(lines[1].ends_with(",ok"), "{}", lines[1]);
}

#[test]
fn usage_says_which_table_each_type_gives() {
    let out = ogs(&[]);
    assert_eq!(out.status.code(), Some(2));
    let usage = stderr(&out);
    for field in [
        "v0.1 a v0.3",
        "cantilever_retaining",
        "earth_thrust",
        "cantilever_sheet_pile",
        "anchored_wall",
        "cargas de los anclajes del muro continuo",
        "casos del muro en voladizo",
        "filas sísmicas del empuje",
        "diagrama de la tablestaca",
        "docs/empujes-y-muros.md",
    ] {
        assert!(usage.contains(field), "el uso no menciona {field}: {usage}");
    }
}
