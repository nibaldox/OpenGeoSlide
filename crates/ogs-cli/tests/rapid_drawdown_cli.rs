//! `ogs analyze` con una resistencia no finita en una búsqueda de desembalse rápido (contrato E20l §2): el binario sale
//! con el código 2 de todo error del motor (el mismo que el de SHANSEP, E16y), no escribe un informe y nombra en el error
//! la causa, la candidata, la etapa, la dovela y el campo. Los documentos son los de la revisión, en `ogs-core`.

use std::process::{Command, Output};

const DATA: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../ogs-core/tests/data/ag2_e20l"
);

fn analyze(name: &str) -> Output {
    Command::new(env!("CARGO_BIN_EXE_ogs"))
        .args(["analyze", &format!("{DATA}/{name}.ogs.json")])
        .output()
        .expect("el binario ogs arranca")
}

#[test]
fn a_search_with_a_non_finite_candidate_fails_with_exit_code_2_and_names_it() {
    for name in ["t02_circular_search", "t02_noncircular_search"] {
        let out = analyze(name);
        let stderr = String::from_utf8(out.stderr).expect("stderr UTF-8");
        assert_eq!(out.status.code(), Some(2), "{name}: {stderr}");
        assert!(
            out.stdout.is_empty(),
            "{name}: un informe en un análisis que falla"
        );
        assert!(
            stderr.starts_with("ogs: NoValidSurface: rapid_drawdown_non_finite_strength"),
            "{name}: {stderr}"
        );
        for part in [
            "etapa",
            "dovela",
            "cohesion",
            "Candidata de la búsqueda: círculo (xc = ",
        ] {
            assert!(stderr.contains(part), "{name}: falta «{part}» en {stderr}");
        }
    }
}

/// La superficie fija con la misma causa sale igual (código 2, mismo código estable), sin la línea de la candidata.
#[test]
fn a_fixed_surface_with_a_non_finite_strength_keeps_its_exit_code_and_message() {
    let out = analyze("t02_fixed_nonfinite");
    let stderr = String::from_utf8(out.stderr).expect("stderr UTF-8");
    assert_eq!(out.status.code(), Some(2), "{stderr}");
    assert!(
        stderr.contains("rapid_drawdown_non_finite_strength"),
        "{stderr}"
    );
    assert!(!stderr.contains("Candidata"), "{stderr}");
}
