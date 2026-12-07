//! CSV import of a pressure grid (F10.4 and F10.10): the one reader behind `ogs pore-grid` and
//! `opengeoslide.pore_grid_from_csv`.
//!
//! The engine reads no file (F10.4): this module takes the **text** of the CSV and answers the object of
//! `water.pore_grids` ([`PoreGridSpec`]) or its JSON fragment. The CLI and the wheel read the file themselves and call
//! [`pore_grid_csv_to_json`], so there is a single parser and a single set of rules. A file that is not UTF-8 is the error
//! [`NOT_UTF8`] (`InvalidCsv: el archivo no es UTF-8`): [`decode_csv`] is what the CLI calls on the bytes it reads.
//!
//! The format, with the precedent of the web importer (`apps/web/src/io/csv.ts`):
//! - three columns `x,y,v`; the header is **optional**: the first record is a header when none of its fields is a
//!   number, and then it must be `x`, `y`, `v` (any case, spaces around are ignored); a record with some numbers is
//!   data, so a typo in a number is an error of its column and not a silent header;
//! - the separator is the one the first record uses: `;`, a tab, or `,`. The decimal comma (`0,5`) is read only with
//!   `;` or a tab, never with the comma separator (csv.ts, R11);
//! - empty lines and lines that start with `#` are ignored (the exports of the web write a `# …` line before the
//!   header); a BOM and CRLF are ignored; the file is at most 2 MB;
//! - every number is finite. Errors of one record name its **line in the file** (comments and empty lines count).
//!
//! The rules of the points are the engine's, not copies: they are [`crate::pore_grid::check_points`], the function
//! that [`crate::pore::validate`] and [`crate::pore_grid::PoreGridModel::build`] call, so the texts are the engine's
//! (`InvalidModel: la grilla 'g1' …`). The only addition is that a repeated `(x, y)` also names the two lines of the
//! CSV. A syntax error of the CSV is `InvalidCsv: línea N: …`.

use crate::model::{PoreGridSpec, PoreInterpolation, PoreOutside, PoreQuantity};
use crate::pore_grid::check_points;

/// Largest CSV accepted, in bytes (the same cap as the web importer, `apps/web/src/io/csv.ts`).
pub const MAX_CSV_BYTES: usize = 2 * 1024 * 1024;

/// The error of a file that is not UTF-8 (UTF-16, Latin-1…), the same in the CLI, the wheel and the web. The reader takes
/// text, so the one that opens the file calls [`decode_csv`] first.
pub const NOT_UTF8: &str = "InvalidCsv: el archivo no es UTF-8";

/// The text of the bytes of a CSV file, or [`NOT_UTF8`]. A BOM stays in the text: [`parse_pore_grid_csv`] drops the one at
/// the start.
pub fn decode_csv(bytes: &[u8]) -> Result<&str, String> {
    std::str::from_utf8(bytes).map_err(|_| NOT_UTF8.to_string())
}

/// The part of the engine's message for a repeated point after which the lines of the CSV are added.
const DUPLICATE_TEXT: &str = "tiene dos puntos con el mismo (x, y)";

fn csv_error(line: usize, why: impl std::fmt::Display) -> String {
    format!("InvalidCsv: línea {line}: {why}")
}

/// One `x,y,v` record with the line of the file it came from.
struct Row {
    line: usize,
    point: [f64; 3],
}

/// The separator of a record: `;` and the tab win over the comma, which is also the default.
fn separator(record: &str) -> char {
    if record.contains(';') {
        ';'
    } else if record.contains('\t') {
        '\t'
    } else {
        ','
    }
}

/// `0,5` is `0.5` when the separator is not the comma (csv.ts, R11); any other field is read as it is.
fn normalize(field: &str, sep: char) -> String {
    let decimal_comma = sep != ',' && {
        let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
        let body = field.strip_prefix(['+', '-']).unwrap_or(field);
        matches!(body.split_once(','), Some((a, b)) if digits(a) && digits(b))
    };
    if decimal_comma {
        field.replacen(',', ".", 1)
    } else {
        field.to_string()
    }
}

/// A number of the CSV, or `None` when the field is not a number at all. Rust also reads `inf` and `nan`: they are
/// numbers here and the caller rejects them as not finite.
fn number(field: &str, sep: char) -> Option<f64> {
    normalize(field, sep).parse::<f64>().ok()
}

fn read_rows(text: &str) -> Result<Vec<Row>, String> {
    if text.len() > MAX_CSV_BYTES {
        return Err("InvalidCsv: el CSV supera el límite de 2 MB".to_string());
    }
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut separator_of_file: Option<char> = None;
    let mut rows = Vec::new();
    for (index, raw) in text.split('\n').enumerate() {
        let line = index + 1;
        let record = raw.trim_end_matches('\r');
        let trimmed = record.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let first = separator_of_file.is_none();
        let sep = *separator_of_file.get_or_insert_with(|| separator(record));
        let fields: Vec<&str> = record.split(sep).map(str::trim).collect();
        if first && fields.iter().all(|f| number(f, sep).is_none()) {
            let names: Vec<String> = fields.iter().map(|f| f.to_lowercase()).collect();
            if names != ["x", "y", "v"] {
                return Err(csv_error(
                    line,
                    format!("el encabezado debe ser x,y,v (o no haber encabezado), no «{trimmed}»"),
                ));
            }
            continue;
        }
        if fields.len() != 3 {
            return Err(csv_error(
                line,
                format!("se esperaban 3 columnas (x, y, v) y hay {}", fields.len()),
            ));
        }
        let mut point = [0.0; 3];
        for (column, field) in fields.iter().enumerate() {
            let value = number(field, sep).ok_or_else(|| {
                csv_error(
                    line,
                    format!("la columna {} no es un número: «{field}»", column + 1),
                )
            })?;
            if !value.is_finite() {
                return Err(csv_error(
                    line,
                    format!("la columna {} es un valor no finito: «{field}»", column + 1),
                ));
            }
            point[column] = value;
        }
        rows.push(Row { line, point });
    }
    Ok(rows)
}

/// The lines of the first two rows with the same `(x, y)` **in the canonical order of `check_points`** (by `x`, then `y`;
/// `-0.0` and `0.0` are the same coordinate), which is the point its message names: with two repeated points the first
/// one of the file may not be the one reported. The sort is stable, so the two lines are the first two of that point.
fn first_duplicate(rows: &[Row]) -> Option<(usize, usize)> {
    let key = |row: &Row| [row.point[0] + 0.0, row.point[1] + 0.0];
    let mut sorted: Vec<&Row> = rows.iter().collect();
    sorted.sort_by(|a, b| {
        let (a, b) = (key(a), key(b));
        a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1]))
    });
    sorted
        .windows(2)
        .find(|w| key(w[0]) == key(w[1]))
        .map(|w| (w[0].line, w[1].line))
}

/// Parses `x,y,v` rows into the object of `water.pore_grids`, in the order of the file. `Err` carries the Spanish
/// reason: `InvalidCsv: línea N: …` for a record, `InvalidModel: …` (the engine's text) for the grid.
pub fn parse_pore_grid_csv(
    text: &str,
    id: &str,
    quantity: PoreQuantity,
    interpolation: PoreInterpolation,
    outside: PoreOutside,
) -> Result<PoreGridSpec, String> {
    if id.is_empty() {
        return Err("InvalidModel: el id de la grilla está vacío".to_string());
    }
    let rows = read_rows(text)?;
    let points: Vec<[f64; 3]> = rows.iter().map(|r| r.point).collect();
    if let Err(why) = check_points(id, interpolation, outside, &points) {
        let mut message = format!("InvalidModel: {why}");
        if why.contains(DUPLICATE_TEXT)
            && let Some((a, b)) = first_duplicate(&rows)
        {
            message.push_str(&format!(" (líneas {a} y {b} del CSV)"));
        }
        return Err(message);
    }
    Ok(PoreGridSpec {
        id: id.to_string(),
        quantity,
        points,
        interpolation,
        outside: Some(outside),
    })
}

fn unknown(what: &str, value: &str, allowed: &str) -> String {
    format!("InvalidModel: {what} debe ser {allowed}, no «{value}»")
}

/// The JSON of `spec` as a fragment to paste in `water.pore_grids`: the fields of the schema, one point per line.
fn to_json(spec: &PoreGridSpec) -> String {
    let word = |value: &str| serde_json::to_string(value).expect("a str is JSON");
    let quantity = match spec.quantity {
        PoreQuantity::TotalHead => "total_head",
        PoreQuantity::PressureHead => "pressure_head",
        PoreQuantity::PorePressure => "pore_pressure",
    };
    let interpolation = match spec.interpolation {
        PoreInterpolation::Tin => "tin",
        PoreInterpolation::Tps => "tps",
    };
    let outside = match spec.outside() {
        PoreOutside::Error => "error",
        PoreOutside::Extrapolate => "extrapolate",
    };
    let number = |v: f64| serde_json::to_string(&v).expect("the points are finite");
    let points: Vec<String> = spec
        .points
        .iter()
        .map(|p| format!("    [{}, {}, {}]", number(p[0]), number(p[1]), number(p[2])))
        .collect();
    format!(
        "{{\n  \"id\": {},\n  \"quantity\": {},\n  \"interpolation\": {},\n  \"outside\": {},\n  \"points\": [\n{}\n  ]\n}}",
        word(&spec.id),
        word(quantity),
        word(interpolation),
        word(outside),
        points.join(",\n")
    )
}

/// The same as [`parse_pore_grid_csv`] from the names written in the document (`total_head`, `tin`, `error`, …),
/// answering the JSON fragment. It is what the CLI and the wheel call.
pub fn pore_grid_csv_to_json(
    text: &str,
    id: &str,
    quantity: &str,
    interpolation: &str,
    outside: &str,
) -> Result<String, String> {
    let quantity = match quantity {
        "total_head" => PoreQuantity::TotalHead,
        "pressure_head" => PoreQuantity::PressureHead,
        "pore_pressure" => PoreQuantity::PorePressure,
        other => {
            return Err(unknown(
                "quantity",
                other,
                "total_head, pressure_head o pore_pressure",
            ));
        }
    };
    let interpolation = match interpolation {
        "tin" => PoreInterpolation::Tin,
        "tps" => PoreInterpolation::Tps,
        other => return Err(unknown("interpolation", other, "tin o tps")),
    };
    let outside = match outside {
        "error" => PoreOutside::Error,
        "extrapolate" => PoreOutside::Extrapolate,
        other => return Err(unknown("outside", other, "error o extrapolate")),
    };
    parse_pore_grid_csv(text, id, quantity, interpolation, outside).map(|spec| to_json(&spec))
}
