//! Tablas CSV de un `Output` (contrato MB §4, C1, y P2.6, X2-CSV).
//!
//! Formato RFC 4180: fin de línea CRLF (también tras la última fila), campos separados por coma, un campo con coma,
//! comilla, CR o LF va entre comillas dobles y sus comillas se duplican. Los números van con `{}` de Rust (punto
//! decimal); `null` es celda vacía. Una celda de **texto** (`profile`, `reasons`, `id`, `status`) que empiece por `=`,
//! `+`, `-`, `@`, tabulador o retorno de carro lleva `'` delante, como `apps/web/src/io/csv.ts` (MB-E13); los números
//! no cambian.
//!
//! Cada tipo de muro tiene su tabla (P2.6, §3 de X12): el muro berlinés, sus alternativas (`alternatives_csv`); el muro
//! en voladizo, sus casos (`retaining_cases_csv`); el empuje sísmico, sus filas (`seismic_csv`); la tablestaca, el
//! diagrama (`diagram_csv`). `output_csv` elige la de un `Output`.

use std::fmt::Write;

use crate::report::{
    Alternative, AnchoredReport, Output, Reason, Report, SheetPileBlock, StabilityReport,
};
use crate::retaining::Case;
use crate::seismic::{SeismicRow, SeismicStatus, SeismicTable};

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

/// Cabecera de los casos del muro en voladizo (P2.6, §3 de X12).
pub const RETAINING_HEADER: [&str; 14] = [
    "id",
    "active_h",
    "active_v",
    "surcharge_h",
    "surcharge_v",
    "passive_h",
    "passive_v",
    "normal",
    "fs_sliding",
    "fs_sliding_without_passive",
    "resisting_moment",
    "overturning_moment",
    "fs_overturning",
    "wedge_angle",
];

/// Cabecera de las filas del empuje sísmico (P2.6, §3 de X12).
pub const SEISMIC_HEADER: [&str; 10] = [
    "kh",
    "psi",
    "kae",
    "pae",
    "delta_pae",
    "delta_pae_horizontal",
    "delta_pae_seed_whitman",
    "resultant_height",
    "overturning_moment",
    "status",
];

/// Cabecera del diagrama de la tablestaca (P2.6, §3 de X12).
pub const DIAGRAM_HEADER: [&str; 2] = ["depth", "net_pressure"];

/// Cabecera de las cargas del muro continuo anclado (MB3 §3): las columnas de la ola A y, al final, las de la B
/// (MB3-E3). La ola C no agrega columnas.
pub const ANCHORED_HEADER: [&str; 12] = [
    "row",
    "depth",
    "tributary_load",
    "hinge_load",
    "inclination",
    "spacing",
    "design_load",
    "unbonded_length",
    "bond_length",
    "anchor_length",
    "strands",
    "feasible",
];

/// La tabla de alternativas del informe del muro berlinés, en RFC 4180 (ver el módulo).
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

/// La tabla del `Output` de un documento, según su tipo (ver el módulo).
pub fn output_csv(output: &Output) -> String {
    match output {
        Output::SoldierPile(report) => alternatives_csv(report),
        Output::Retaining(report) => retaining_cases_csv(&report.stability),
        Output::EarthThrust(report) => seismic_csv(&report.seismic),
        Output::SheetPile(report) => diagram_csv(&report.sheet_pile),
        Output::Anchored(report) => anchored_loads_csv(report),
    }
}

/// Los casos del muro en voladizo: una fila por caso, en el orden del informe.
pub fn retaining_cases_csv(stability: &StabilityReport) -> String {
    let mut out = String::new();
    push_record(&mut out, &names(&RETAINING_HEADER));
    for case in &stability.cases {
        push_record(&mut out, &case_row(case));
    }
    out
}

/// Las filas del barrido sísmico: una fila por `k_h`.
pub fn seismic_csv(table: &SeismicTable) -> String {
    let mut out = String::new();
    push_record(&mut out, &names(&SEISMIC_HEADER));
    for row in &table.rows {
        push_record(&mut out, &seismic_row(row));
    }
    out
}

/// El diagrama de la tablestaca: una fila por punto `[z, p]`.
pub fn diagram_csv(block: &SheetPileBlock) -> String {
    let mut out = String::new();
    push_record(&mut out, &names(&DIAGRAM_HEADER));
    for [depth, pressure] in block.diagram {
        push_record(&mut out, &[num(depth), num(pressure)]);
    }
    out
}

/// Las cargas del muro continuo anclado (MB3 §3 y MB3-E3): una fila por anclaje (`row` desde 1) y una última, `seal`, con
/// la profundidad `H` y la reacción del sello. Las columnas del diseño de la fila (ola B) van al final; la fila `seal`
/// las deja vacías.
pub fn anchored_loads_csv(report: &AnchoredReport) -> String {
    let loads = &report.loads;
    let mut out = String::new();
    push_record(&mut out, &names(&ANCHORED_HEADER));
    let rows = loads.tributary.anchors.len();
    for (i, design) in report.rows.iter().enumerate() {
        push_record(
            &mut out,
            &[
                (i + 1).to_string(),
                num(loads.supports[i]),
                num(loads.tributary.anchors[i]),
                num(loads.hinge.anchors[i]),
                num(design.inclination),
                num(design.spacing),
                num(design.design_load),
                num(design.unbonded_length),
                num(design.bond_length),
                num(design.anchor_length),
                strand(design.strands),
                flag(design.feasible),
            ],
        );
    }
    let mut seal = vec![
        "seal".to_string(),
        num(loads.supports[rows]),
        num(loads.tributary.seal),
        num(loads.hinge.seal),
    ];
    seal.resize(ANCHORED_HEADER.len(), String::new());
    push_record(&mut out, &seal);
    out
}

fn names(list: &[&str]) -> Vec<String> {
    list.iter().map(|name| (*name).to_string()).collect()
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

/// MB-E13: una celda de texto que empieza por una fórmula de hoja de cálculo lleva `'` delante.
fn text(value: &str) -> String {
    match value.chars().next() {
        Some('=' | '+' | '-' | '@' | '\t' | '\r') => format!("'{value}"),
        _ => value.to_string(),
    }
}

fn row(alt: &Alternative) -> Vec<String> {
    vec![
        num(alt.spacing),
        num(alt.inclination),
        flag(alt.feasible),
        text(&reasons(&alt.reasons)),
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
        text(&alt.profile.clone().unwrap_or_default()),
        opt(alt.drilled_total),
        opt(alt.drilled_total_adopted),
        opt(alt.objective),
    ]
}

fn case_row(case: &Case) -> Vec<String> {
    vec![
        text(case_id(case)),
        num(case.active_h),
        num(case.active_v),
        num(case.surcharge_h),
        num(case.surcharge_v),
        num(case.passive_h),
        num(case.passive_v),
        num(case.normal),
        opt(case.fs_sliding),
        num(case.fs_sliding_without_passive),
        num(case.resisting_moment),
        num(case.overturning_moment),
        num(case.fs_overturning),
        opt(case.wedge_angle),
    ]
}

/// The `id` of a case: the text of the report.
fn case_id(case: &Case) -> &'static str {
    use crate::retaining::CaseId;
    match case.id {
        CaseId::Rankine => "rankine",
        CaseId::CoulombCorrespondingStates => "coulomb_corresponding_states",
        CaseId::CoulombWedgeWithoutAdhesion => "coulomb_wedge_without_adhesion",
    }
}

fn seismic_row(row: &SeismicRow) -> Vec<String> {
    vec![
        num(row.kh),
        opt(row.psi),
        opt(row.kae),
        opt(row.pae),
        opt(row.delta_pae),
        opt(row.delta_pae_horizontal),
        num(row.delta_pae_seed_whitman),
        opt(row.resultant_height),
        opt(row.overturning_moment),
        text(match row.status {
            SeismicStatus::Ok => "ok",
            SeismicStatus::NoSolution => "no_solution",
        }),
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
