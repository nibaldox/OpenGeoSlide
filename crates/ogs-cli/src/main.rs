//! `ogs` command-line front end for ogs-core.

mod bench;
mod pore_grid;

use std::env;
use std::fs;
use std::process::ExitCode;

const USAGE: &str = "uso: ogs --version | ogs analyze <archivo.ogs.json> | ogs wall <archivo.ogw.json> [--csv] | \
ogs bench <caso.json> [--reps N] \
[--method bishop|spencer|morgenstern_price|janbu_simplified|janbu_corrected|all] (all = los cinco métodos)\n\
ogs pore-grid <archivo.csv> --id <id> --quantity <total_head|pressure_head|pore_pressure> --interpolation <tin|tps> \
[--outside <error|extrapolate>] imprime el fragmento JSON de un objeto de water.pore_grids (formato \"0.10\"): id, quantity, \
interpolation, outside (error por omisión) y points [[x, y, v], …]; el CSV tiene las columnas x,y,v con encabezado opcional, \
separador coma, punto y coma o tabulación (la coma decimal solo con los dos últimos), líneas vacías y comentarios # \
ignorados; pide tres puntos no colineales y sin dos iguales, extrapolate solo con tps (TIN no extrapola) y hasta 2000 puntos \
con tps; un error de una fila nombra su línea (la misma lectura que opengeoslide.pore_grid_from_csv en Python; ogs pore-grid --help da el detalle)\n\
ogs wall calcula un muro: el muro berlinés de dos filas de anclajes en arena (.ogw.json v0.1 a v0.3; docs/muro-anclado.md), \
el muro en voladizo (wall.type \"cantilever_retaining\"), el empuje sísmico de un relleno (\"earth_thrust\") y la tablestaca \
en voladizo en arena (\"cantilever_sheet_pile\"), los tres de la v0.2 (docs/empujes-y-muros.md), y el muro continuo anclado \
con N filas, N estratos, napa y sobrecarga (\"anchored_wall\", v0.3). Imprime el informe JSON; \
con --csv, la tabla de su tipo (RFC 4180): las alternativas del muro berlinés, los casos del muro en voladizo, las filas \
sísmicas del empuje, el diagrama de la tablestaca o las cargas de los anclajes del muro continuo\n\
el modelo es un .ogs.json v0.1 a v0.9; analysis.probabilistic (variables aleatorias, confiabilidad y sensibilidad: variables, \
correlations, reliability y sensitivity) pide \"version\": \"0.9\" y el informe trae probabilistic; \
analysis.search.non_circular.global pide \"version\": \"0.7\" \
(algorithm, generated, seed, polish); con un material model \"barton_bandis\" (phi_r, jrc, jcs) o model \"shear_normal\" \
(strength_curve, pares [σ′n, τ]), con anisotropy (pares [α, f]), joints (familias de juntas: dip, dip_direction, a, b y \
strength), residual (cohesion, friction_angle) o analysis.strength_state (peak o residual) pide \"version\": \"0.8\" y \
strength.slices trae las entradas barton_bandis, shear_normal, joint (joint, rock_fraction) y anisotropy (factor); \
con refuerzos (anchor, nail, geosynthetic, pile y sheet_pile) pide \"version\": \"0.4\" \
y cada método del informe trae reinforcement_forces; \
con analysis.tension_crack (grieta de tracción: depth, un número o \"auto\", y water_fill de 0 a 1), con lateral_pressure \
(presión de suelo de Ito-Matsui en un pile, en lugar de force; agrega soil_force, governs y arm a cada cruce) o con capacity \
(topes shear y moment de ese pilote) pide \"version\": \"0.5\" y, con grieta, el informe trae tension_crack; \
con un material model \"hoek_brown\" (ucs, gsi, mi, disturbance), model \"shansep\" (objeto shansep con ratio, exponent y \
exactamente una de ocr, pop u ocr_by_elevation) o con analysis.search.non_circular (seeds y max_vertices, no admite bishop) \
pide \"version\": \"0.6\"; con hoek_brown o shansep, cada método del informe trae strength: con Hoek-Brown, passes (pasadas del lazo) y, por dovela \
de roca, normal_stress; con SHANSEP, vertical_stress y ocr por dovela; con non_circular, search.non_circular trae seeds, \
evaluated, seed_fos y polyline_fos (ogs bench --method all omite bishop con non_circular); \
una piezométrica sobre el terreno suma el agua embalsada en todas las versiones (cambia el FS frente a la v0.3.0); \
con un pile o una sheet_pile con force se calcula solo la estabilidad global, con el elemento como una fuerza dada, y el pilote \
de Ito-Matsui estima la fuerza del suelo entre pilotes rígidos pero no es el diseño del pilote \
(formato y limitaciones: docs/formato-ogs-json.md y docs/limitaciones.md)";

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    match args.as_slice() {
        ["--version"] | ["-V"] => {
            println!("ogs {}", ogs_core::VERSION);
            ExitCode::SUCCESS
        }
        ["analyze", path] => run_analyze(path),
        ["wall", path] if !path.starts_with("--") => run_wall(path, false),
        ["wall", path, "--csv"] | ["wall", "--csv", path] if !path.starts_with("--") => {
            run_wall(path, true)
        }
        ["bench", rest @ ..] => bench::run(rest),
        ["pore-grid", rest @ ..] => pore_grid::run(rest),
        _ => {
            eprintln!("{USAGE}");
            ExitCode::from(2)
        }
    }
}

fn run_analyze(path: &str) -> ExitCode {
    let input = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(err) => {
            eprintln!("ogs: no se puede leer {path}: {err}");
            return ExitCode::from(2);
        }
    };
    match ogs_core::analyze_json(&input) {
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

fn run_wall(path: &str, csv: bool) -> ExitCode {
    let input = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(err) => {
            eprintln!("ogs: no se puede leer {path}: {err}");
            return ExitCode::from(2);
        }
    };
    if csv {
        // `alternatives_csv` already ends every record with CRLF: `print!` keeps the file exact.
        match wall_csv(&input) {
            Ok(table) => {
                print!("{table}");
                ExitCode::SUCCESS
            }
            Err(msg) => {
                eprintln!("ogs: {msg}");
                ExitCode::from(2)
            }
        }
    } else {
        match ogs_wall::design_json(&input) {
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
}

fn wall_csv(input: &str) -> Result<String, String> {
    let doc = ogs_wall::parse(input).map_err(|e| e.to_string())?;
    let output = ogs_wall::design(&doc).map_err(|e| e.to_string())?;
    Ok(ogs_wall::csv::output_csv(&output))
}

#[cfg(test)]
mod tests {
    use super::USAGE;

    /// C1: the help lists the wall command, its CSV option, the format and the public doc.
    #[test]
    fn usage_lists_the_wall_command() {
        for field in [
            "ogs wall <archivo.ogw.json> [--csv]",
            "muro berlinés",
            ".ogw.json v0.1",
            "docs/muro-anclado.md",
            "RFC 4180",
        ] {
            assert!(USAGE.contains(field), "USAGE does not mention {field}");
        }
    }

    /// C1/X12 and MB3-A: the help names the v0.2 types and `anchored_wall` (v0.3), the CSV table of each one and the document
    /// of the formats.
    #[test]
    fn usage_lists_the_v02_types_and_their_tables() {
        for field in [
            "v0.1 a v0.3",
            "cantilever_retaining",
            "earth_thrust",
            "cantilever_sheet_pile",
            "anchored_wall",
            "cargas de los anclajes del muro continuo",
            "docs/empujes-y-muros.md",
            "casos del muro en voladizo",
        ] {
            assert!(USAGE.contains(field), "USAGE does not mention {field}");
        }
    }

    /// E15l-25 (B-12a): the help lists what the v0.5 format adds and drops the note from before Ito-Matsui.
    #[test]
    fn usage_lists_the_v05_fields_and_the_structural_limit() {
        for field in [
            "tension_crack",
            "lateral_pressure",
            "capacity",
            "soil_force",
            "\"0.5\"",
        ] {
            assert!(USAGE.contains(field), "USAGE does not mention {field}");
        }
        assert!(
            !USAGE.contains("solo se calcula la estabilidad global"),
            "USAGE keeps the note from before Ito-Matsui: {USAGE}"
        );
    }

    /// F9.1: the help names the versions v0.1 to v0.9 and the block `analysis.probabilistic`.
    #[test]
    fn usage_lists_the_v09_fields() {
        for field in [
            "v0.1 a v0.9",
            "analysis.probabilistic",
            "variables aleatorias",
            "correlations",
            "reliability",
            "sensitivity",
            "\"0.9\"",
            "el informe trae probabilistic",
        ] {
            assert!(USAGE.contains(field), "USAGE does not mention {field}");
        }
        assert!(!USAGE.contains("v0.1 a v0.8"), "{USAGE}");
    }

    /// F8.9: the help names the v0.8 fields and entries (and, since F9.1, the versions v0.1 to v0.9).
    #[test]
    fn usage_lists_the_v08_fields() {
        for field in [
            "v0.1 a v0.9",
            "barton_bandis",
            "phi_r",
            "jrc",
            "jcs",
            "shear_normal",
            "strength_curve",
            "anisotropy",
            "joints",
            "dip_direction",
            "residual",
            "analysis.strength_state",
            "\"0.8\"",
            "joint (joint, rock_fraction)",
            "anisotropy (factor)",
        ] {
            assert!(USAGE.contains(field), "USAGE does not mention {field}");
        }
        assert!(!USAGE.contains("v0.1 a v0.6"), "{USAGE}");
    }

    /// F10.10 (T1): the help lists `ogs pore-grid`, its options and the CSV rules.
    #[test]
    fn usage_lists_the_pore_grid_command() {
        for field in [
            "ogs pore-grid <archivo.csv> --id <id>",
            "--quantity <total_head|pressure_head|pore_pressure>",
            "--interpolation <tin|tps>",
            "[--outside <error|extrapolate>]",
            "water.pore_grids",
            "x,y,v",
            "pore_grid_from_csv",
            "\"0.10\"",
        ] {
            assert!(USAGE.contains(field), "USAGE does not mention {field}");
        }
    }

    /// F6.1: the help names the v0.6 fields (Hoek-Brown, SHANSEP and the non-circular search).
    #[test]
    fn usage_lists_the_v06_fields() {
        for field in [
            "hoek_brown",
            "ucs",
            "gsi",
            "mi",
            "disturbance",
            "shansep",
            "ocr_by_elevation",
            "non_circular",
            "max_vertices",
            "\"0.6\"",
            "strength",
            "passes",
            "normal_stress",
            "vertical_stress",
            "ocr",
            "seed_fos",
            "polyline_fos",
            "search.non_circular",
        ] {
            assert!(USAGE.contains(field), "USAGE does not mention {field}");
        }
    }
}
