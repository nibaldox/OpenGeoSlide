//! Tabla CSV de alternativas (contrato MB §4, C1): cabecera exacta, RFC 4180 (CRLF, comillas, celdas vacías para
//! `null`), una fila por alternativa y los números que se leen de vuelta exactamente. Los casos son el sintético S1 y
//! modificaciones suyas en memoria; no hay datos del caso académico.

use ogs_wall::report::{Output, Reason, Report};
use ogs_wall::{csv::alternatives_csv, design, parse};
use serde_json::{Value, json};

const S1: &str = include_str!("data/sintetico_s1.ogw.json");

const HEADER: &str = "spacing,inclination,feasible,reasons,piles,anchors,design_load_1,design_load_2,\
vertical_load_1,vertical_load_2,unbonded_length_1,unbonded_length_2,bond_length_1,bond_length_2,\
anchor_length_1,anchor_length_2,cover,strands_1,strands_2,pile_reaction,embedment_min,\
embedment_min_without_active,embedment_adopted,embedment_fs,pile_moment,section_modulus_required,\
profile,drilled_total,drilled_total_adopted,objective";

/// RFC 4180 reader for the tests: quoted fields with `""`, CRLF as the only record end. Panics on a bare LF or
/// a text that does not end with a record end, so a wrong terminator fails the test.
fn read_csv(text: &str) -> Vec<Vec<String>> {
    let mut records = Vec::new();
    let mut record = Vec::new();
    let mut field = String::new();
    let mut quoted = false;
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if quoted {
            if c == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    field.push('"');
                } else {
                    quoted = false;
                }
            } else {
                field.push(c);
            }
            continue;
        }
        match c {
            '"' => {
                assert!(
                    field.is_empty(),
                    "comilla dentro de un campo sin comillas: {field:?}"
                );
                quoted = true;
            }
            ',' => record.push(std::mem::take(&mut field)),
            '\r' => {
                assert_eq!(chars.next(), Some('\n'), "CR sin LF");
                record.push(std::mem::take(&mut field));
                records.push(std::mem::take(&mut record));
            }
            '\n' => panic!("LF sin CR"),
            _ => field.push(c),
        }
    }
    assert!(!quoted, "comilla sin cerrar");
    assert!(
        field.is_empty() && record.is_empty(),
        "el texto no termina con CRLF"
    );
    records
}

fn report_of(input: &str) -> Report {
    match design(&parse(input).expect("el documento es válido")).expect("el diseño corre") {
        Output::SoldierPile(report) => report,
        other => panic!("se esperaba el informe de un muro berlinés, llegó {other:?}"),
    }
}

/// S1 with `edit` applied to the JSON value.
fn s1_edited(edit: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(S1).expect("S1 es JSON");
    edit(&mut doc);
    serde_json::to_string(&doc).expect("un Value se serializa")
}

fn s1_report() -> Report {
    report_of(S1)
}

#[test]
fn header_is_the_exact_list_of_30_columns() {
    let csv = alternatives_csv(&s1_report());
    let first = csv.split("\r\n").next().expect("hay cabecera");
    assert_eq!(first, HEADER);
    assert_eq!(read_csv(&csv)[0].len(), 30);
}

#[test]
fn every_record_ends_with_crlf_and_there_is_no_bare_lf() {
    let csv = alternatives_csv(&s1_report());
    assert!(csv.ends_with("\r\n"), "la última fila lleva CRLF");
    assert!(!csv.replace("\r\n", "").contains('\n'), "hay un LF sin CR");
}

#[test]
fn s1_has_one_row_per_alternative_and_each_row_has_30_fields() {
    let report = s1_report();
    let alternatives = &report
        .optimization
        .as_ref()
        .expect("S1 tiene barrido")
        .alternatives;
    let records = read_csv(&alternatives_csv(&report));
    assert_eq!(records.len(), 1 + 45, "cabecera más 45 alternativas");
    assert_eq!(alternatives.len(), 45);
    for (record, alt) in records[1..].iter().zip(alternatives) {
        assert_eq!(record.len(), 30, "campos de la fila de s={}", alt.spacing);
        assert_eq!(record[0].parse::<f64>().unwrap(), alt.spacing);
        assert_eq!(record[1].parse::<f64>().unwrap(), alt.inclination);
        assert_eq!(record[2], alt.feasible.to_string());
    }
}

#[test]
fn numbers_read_back_exactly_and_null_is_an_empty_cell() {
    let report = s1_report();
    let alternatives = &report.optimization.as_ref().expect("barrido").alternatives;
    let records = read_csv(&alternatives_csv(&report));
    for (record, alt) in records[1..].iter().zip(alternatives) {
        // `{}` prints the shortest text that reads back as the same f64.
        assert_eq!(record[7].parse::<f64>().unwrap(), alt.design_load[1]);
        assert_eq!(record[19].parse::<f64>().unwrap(), alt.pile_reaction);
        assert_eq!(
            record[29],
            alt.objective.map(|v| v.to_string()).unwrap_or_default()
        );
        assert_eq!(
            record[27],
            alt.drilled_total.map(|v| v.to_string()).unwrap_or_default()
        );
        assert_eq!(record[26], alt.profile.clone().unwrap_or_default());
    }
    // S1 has infeasible rows: their objective is an empty cell.
    let infeasible = records[1..]
        .iter()
        .find(|r| r[2] == "false")
        .expect("S1 tiene inviables");
    assert_eq!(infeasible[29], "", "objective null es celda vacía");
    assert_eq!(infeasible[3], "bond_exceeds_max");
}

#[test]
fn optimum_row_has_spacing_3_4_and_inclination_15() {
    let report = s1_report();
    let optimum = report
        .optimization
        .as_ref()
        .and_then(|o| o.optimum.as_ref())
        .expect("S1 tiene óptimo");
    let csv = alternatives_csv(&report);
    assert!(csv.contains("\r\n3.4,15,"), "falta la fila del óptimo");
    let records = read_csv(&csv);
    let row = records
        .iter()
        .find(|r| r[0] == "3.4" && r[1] == "15")
        .expect("fila 3.4,15");
    assert_eq!(
        row[29].parse::<f64>().unwrap(),
        optimum.objective.expect("óptimo con objetivo")
    );
}

#[test]
fn without_optimization_there_is_one_row_with_the_document_design() {
    let report = report_of(&s1_edited(|doc| {
        doc.as_object_mut().unwrap().remove("optimization");
    }));
    assert!(report.optimization.is_none());
    let records = read_csv(&alternatives_csv(&report));
    assert_eq!(records.len(), 2, "cabecera y una fila");
    assert_eq!(records[1][0], "2.4");
    assert_eq!(records[1][1], "15");
    assert_eq!(records[1][4], "42", "N = ceil(100/2.4) pilas");
    assert_eq!(records[1][5], "84", "2N anclajes");
}

#[test]
fn profile_with_comma_and_quotes_is_quoted_and_reads_back() {
    let report = report_of(&s1_edited(|doc| {
        doc["pile"]["catalog"] = json!([
            { "id": "Perfil \"A\", B", "section_modulus": 5000.0, "depth": 400.0, "flange_width": 200.0 }
        ]);
    }));
    let csv = alternatives_csv(&report);
    let design_profile = report
        .design
        .profile
        .clone()
        .expect("el catálogo propio trae perfil");
    assert_eq!(design_profile, "Perfil \"A\", B");
    assert!(
        csv.contains("\"Perfil \"\"A\"\", B\""),
        "celda sin escapar: {}",
        csv.lines().nth(1).unwrap_or("")
    );
    let records = read_csv(&csv);
    for record in &records[1..] {
        assert_eq!(record.len(), 30);
        assert_eq!(record[26], "Perfil \"A\", B");
    }
}

#[test]
fn reasons_are_joined_with_semicolon_and_empty_strands_are_empty_cells() {
    let mut report = report_of(&s1_edited(|doc| {
        doc.as_object_mut().unwrap().remove("optimization");
        doc["anchors"]["tendon"] = json!({ "type": "bar" });
    }));
    report.design.feasible = false;
    report.design.reasons = vec![Reason::BondExceedsMax, Reason::CoverBelowMin];
    let records = read_csv(&alternatives_csv(&report));
    let row = &records[1];
    assert_eq!(row[2], "false");
    assert_eq!(row[3], "bond_exceeds_max;cover_below_min");
    assert_eq!(row[17], "", "strands_1 null (barra)");
    assert_eq!(row[18], "", "strands_2 null (barra)");
}

#[test]
fn strands_are_written_as_integers_when_the_tendon_is_a_strand() {
    let report = report_of(&s1_edited(|doc| {
        doc.as_object_mut().unwrap().remove("optimization");
    }));
    let records = read_csv(&alternatives_csv(&report));
    let row = &records[1];
    assert!(row[17].parse::<u32>().is_ok(), "strands_1 = {:?}", row[17]);
    assert!(row[18].parse::<u32>().is_ok(), "strands_2 = {:?}", row[18]);
}
