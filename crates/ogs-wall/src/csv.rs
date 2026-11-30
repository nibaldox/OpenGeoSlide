//! Tabla CSV de alternativas de un `Report` (contrato MB §4, C1).
//!
//! Con `optimization`, una fila por alternativa del barrido, en su orden. Sin `optimization`, una sola fila: el diseño
//! del documento. Formato RFC 4180: fin de línea CRLF (también tras la última fila), campos separados por coma, un
//! campo con coma, comilla o salto de línea va entre comillas dobles y sus comillas se duplican. Los números van con
//! `{}` de Rust (punto decimal); `null` es celda vacía; `reasons` se unen con `;`.

use std::fmt::Write;

use crate::report::{Alternative, Reason, Report};

/// Cabecera de la tabla, en este orden (contrato MB §4, C1).
pub const HEADER: [&str; 30] = [
    "spacing",
    "inclination",
    "feasible",
    "reasons",
    "piles",
    "anchors",
    "design_load_1",
    "design_load_2",
    "vertical_load_1",
    "vertical_load_2",
    "unbonded_length_1",
    "unbonded_length_2",
    "bond_length_1",
    "bond_length_2",
    "anchor_length_1",
    "anchor_length_2",
    "cover",
    "strands_1",
    "strands_2",
    "pile_reaction",
    "embedment_min",
    "embedment_min_without_active",
    "embedment_adopted",
    "embedment_fs",
    "pile_moment",
    "section_modulus_required",
    "profile",
    "drilled_total",
    "drilled_total_adopted",
    "objective",
];

/// La tabla de alternativas del informe, en RFC 4180 (ver el módulo).
pub fn alternatives_csv(report: &Report) -> String {
    let rows: Vec<&Alternative> = match &report.optimization {
        Some(optimization) => optimization.alternatives.iter().collect(),
        None => vec![&report.design],
    };
    let mut out = String::new();
    let header: Vec<String> = HEADER.iter().map(|name| (*name).to_string()).collect();
    push_record(&mut out, &header);
    for alternative in rows {
        push_record(&mut out, &row(alternative));
    }
    out
}

fn push_record(out: &mut String, cells: &[String]) {
    let line: Vec<String> = cells.iter().map(|cell| escape(cell)).collect();
    // `write!` into a `String` cannot fail.
    let _ = write!(out, "{}\r\n", line.join(","));
}

/// RFC 4180: un campo con coma, comilla, CR o LF va entre comillas dobles, con las comillas duplicadas.
fn escape(cell: &str) -> String {
    if cell.contains([',', '"', '\r', '\n']) {
        format!("\"{}\"", cell.replace('"', "\"\""))
    } else {
        cell.to_string()
    }
}

fn row(alt: &Alternative) -> Vec<String> {
    vec![
        num(alt.spacing),
        num(alt.inclination),
        flag(alt.feasible),
        reasons(&alt.reasons),
        num(alt.piles),
        num(alt.anchors),
        num(alt.design_load[0]),
        num(alt.design_load[1]),
        num(alt.vertical_load[0]),
        num(alt.vertical_load[1]),
        num(alt.unbonded_length[0]),
        num(alt.unbonded_length[1]),
        num(alt.bond_length[0]),
        num(alt.bond_length[1]),
        num(alt.anchor_length[0]),
        num(alt.anchor_length[1]),
        num(alt.cover),
        strand(alt.strands.map(|s| s[0])),
        strand(alt.strands.map(|s| s[1])),
        num(alt.pile_reaction),
        num(alt.embedment_min),
        num(alt.embedment_min_without_active),
        num(alt.embedment_adopted),
        num(alt.embedment_fs),
        num(alt.pile_moment),
        num(alt.section_modulus_required),
        alt.profile.clone().unwrap_or_default(),
        opt(alt.drilled_total),
        opt(alt.drilled_total_adopted),
        opt(alt.objective),
    ]
}

fn num(value: f64) -> String {
    value.to_string()
}

fn opt(value: Option<f64>) -> String {
    value.map(num).unwrap_or_default()
}

fn flag(value: bool) -> String {
    value.to_string()
}

fn strand(value: Option<u32>) -> String {
    value.map(|n| n.to_string()).unwrap_or_default()
}

/// Códigos de §2.4, los mismos que el informe escribe en JSON.
fn reasons(list: &[Reason]) -> String {
    list.iter()
        .map(|reason| match reason {
            Reason::BondExceedsMax => "bond_exceeds_max",
            Reason::CoverBelowMin => "cover_below_min",
            Reason::NoProfile => "no_profile",
            Reason::SpacingBelow3b => "spacing_below_3b",
        })
        .collect::<Vec<_>>()
        .join(";")
}
