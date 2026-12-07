//! `ogs pore-grid <archivo.csv> --id <id> --quantity <…> --interpolation <…> [--outside <…>]` (F10.10).
//!
//! Imprime en stdout el fragmento JSON de un objeto de `water.pore_grids`. El lector del CSV y las reglas de la grilla
//! son los de `ogs_core::pore_grid_csv` (los mismos del wheel, `opengeoslide.pore_grid_from_csv`); este módulo solo lee
//! el archivo y los argumentos. Todo error sale con el código 2, como el resto de los subcomandos.

use std::fs;
use std::process::ExitCode;

/// `ogs pore-grid --help`: the usage of the subcommand, on stdout, with the exit code 0. The general usage of `ogs` (`main.rs`)
/// also lists the command; this one adds the format of the CSV and the errors.
pub const USAGE: &str = "uso: ogs pore-grid <archivo.csv> --id <id> --quantity <total_head|pressure_head|pore_pressure> \
--interpolation <tin|tps> [--outside <error|extrapolate>] | ogs pore-grid --help\n\
\n\
Imprime en stdout el fragmento JSON de un objeto de water.pore_grids (formato \"0.10\"): id, quantity, interpolation, outside \
(error por omisión) y points [[x, y, v], …], en el orden del archivo. Es el mismo lector que opengeoslide.pore_grid_from_csv.\n\
\n\
  --id <id>                          id de la grilla\n\
  --quantity <…>                     total_head, pressure_head o pore_pressure\n\
  --interpolation <tin|tps>          tin o tps\n\
  --outside <error|extrapolate>      política fuera de la envolvente; extrapolate solo con tps (TIN no extrapola)\n\
  -h, --help                         imprime esta ayuda y sale con 0\n\
\n\
CSV: columnas x,y,v con encabezado opcional (si lo hay, es x,y,v); separador coma, punto y coma o tabulación (la coma decimal solo con \
los dos últimos); se ignoran las líneas vacías y las que empiezan por #; archivo UTF-8 de hasta 2 MB. Pide tres puntos no colineales \
y sin dos iguales, y hasta 2000 puntos con tps. Un error de una fila nombra su línea (InvalidCsv: línea N: …); un archivo que no es \
UTF-8 es InvalidCsv: el archivo no es UTF-8. Todo error sale con el código 2.";

/// The options of the command, as written (the names are checked by `ogs_core::pore_grid_csv`).
#[derive(Debug, Default, PartialEq)]
struct Options<'a> {
    path: Option<&'a str>,
    id: Option<&'a str>,
    quantity: Option<&'a str>,
    interpolation: Option<&'a str>,
    outside: Option<&'a str>,
}

fn parse_args<'a>(args: &[&'a str]) -> Result<Options<'a>, String> {
    let mut options = Options::default();
    let mut rest = args.iter().copied();
    while let Some(arg) = rest.next() {
        let slot = match arg {
            "--id" => &mut options.id,
            "--quantity" => &mut options.quantity,
            "--interpolation" => &mut options.interpolation,
            "--outside" => &mut options.outside,
            flag if flag.starts_with("--") => {
                return Err(format!("pore-grid: opción desconocida {flag}"));
            }
            file => {
                if options.path.replace(file).is_some() {
                    return Err("pore-grid: se espera un solo archivo CSV".to_string());
                }
                continue;
            }
        };
        let value = rest
            .next()
            .ok_or_else(|| format!("pore-grid: {arg} necesita un valor"))?;
        if slot.replace(value).is_some() {
            return Err(format!("pore-grid: {arg} está repetido"));
        }
    }
    Ok(options)
}

pub fn run(args: &[&str]) -> ExitCode {
    if args.iter().any(|arg| matches!(*arg, "--help" | "-h")) {
        println!("{USAGE}");
        return ExitCode::SUCCESS;
    }
    match fragment(args) {
        Ok(json) => {
            println!("{json}");
            ExitCode::SUCCESS
        }
        Err(msg) => {
            eprintln!("ogs: {msg}");
            ExitCode::from(2)
        }
    }
}

fn fragment(args: &[&str]) -> Result<String, String> {
    let options = parse_args(args)?;
    let path = options
        .path
        .ok_or("pore-grid: falta el archivo CSV (ogs pore-grid <archivo.csv> --id … --quantity … --interpolation …)")?;
    let id = options.id.ok_or("pore-grid: falta --id")?;
    let quantity = options
        .quantity
        .ok_or("pore-grid: falta --quantity (total_head, pressure_head o pore_pressure)")?;
    let interpolation = options
        .interpolation
        .ok_or("pore-grid: falta --interpolation (tin o tps)")?;
    let bytes = fs::read(path).map_err(|err| format!("no se puede leer {path}: {err}"))?;
    let text = ogs_core::pore_grid_csv::decode_csv(&bytes)?;
    ogs_core::pore_grid_csv::pore_grid_csv_to_json(
        text,
        id,
        quantity,
        interpolation,
        options.outside.unwrap_or("error"),
    )
}

#[cfg(test)]
mod tests {
    use super::{Options, parse_args};

    #[test]
    fn the_options_go_in_any_order() {
        let a = parse_args(&["g.csv", "--id", "g1", "--quantity", "total_head"]).unwrap();
        let b = parse_args(&["--quantity", "total_head", "--id", "g1", "g.csv"]).unwrap();
        assert_eq!(a, b);
        assert_eq!(
            a,
            Options {
                path: Some("g.csv"),
                id: Some("g1"),
                quantity: Some("total_head"),
                ..Options::default()
            }
        );
    }

    #[test]
    fn a_repeated_or_unknown_option_and_a_missing_value_are_errors() {
        assert!(parse_args(&["--id", "a", "--id", "b"]).is_err());
        assert!(parse_args(&["--nope", "1"]).is_err());
        assert!(parse_args(&["g.csv", "--id"]).is_err());
        assert!(parse_args(&["a.csv", "b.csv"]).is_err());
    }
}
