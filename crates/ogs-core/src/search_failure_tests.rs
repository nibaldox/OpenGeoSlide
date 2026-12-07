//! The message of a circular search without a converged surface (`search_failure_message`): the words of the counts agree in
//! number (PUL-2, K-04), and with several the text is the one that the parsers of the CLI, the wheel and the web already read.

use super::{SearchFailure, search_failure_message};

fn message(evaluated: usize, valid: usize, not_reached: usize, outside: usize) -> String {
    search_failure_message(&SearchFailure {
        method: "bishop",
        evaluated,
        valid,
        not_reached,
        outside,
    })
}

const HEAD: &str = "la búsqueda con bishop no encontró ninguna superficie convergida";

#[test]
fn the_plural_is_the_text_that_the_parsers_read() {
    assert_eq!(
        message(7400, 0, 7397, 0),
        format!(
            "{HEAD} (7400 evaluadas, 0 válidas; 7397 no alcanzan la grieta de tracción, tension_crack_not_reached)"
        )
    );
    assert_eq!(
        message(1820, 0, 0, 0),
        format!("{HEAD} (1820 evaluadas, 0 válidas)")
    );
    assert_eq!(
        message(160, 0, 0, 109),
        format!(
            "{HEAD} (160 evaluadas, 0 válidas; 109 quedan fuera de la envolvente de una grilla de presiones, pore_grid_outside)"
        )
    );
    assert_eq!(
        message(10, 0, 2, 3),
        format!(
            "{HEAD} (10 evaluadas, 0 válidas; 2 no alcanzan la grieta de tracción, tension_crack_not_reached; 3 quedan fuera de la envolvente de una grilla de presiones, pore_grid_outside)"
        )
    );
}

#[test]
fn each_count_of_one_is_said_in_the_singular() {
    assert_eq!(
        message(1, 1, 1, 1),
        format!(
            "{HEAD} (1 evaluada, 1 válida; 1 no alcanza la grieta de tracción, tension_crack_not_reached; 1 queda fuera de la envolvente de una grilla de presiones, pore_grid_outside)"
        )
    );
    // A zero is the plural.
    assert_eq!(
        message(1, 0, 0, 0),
        format!("{HEAD} (1 evaluada, 0 válidas)")
    );
    assert!(message(2, 1, 0, 0).contains("(2 evaluadas, 1 válida)"));
}
