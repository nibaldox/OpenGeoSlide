//! The message of a circular search without a converged surface (`search_failure_message`): the words of the counts agree in
//! number (PUL-2, K-04), and with several the text is the one that the parsers of the CLI, the wheel and the web already read.

use super::{MinWidth, SearchFailure, search_failure_message};

fn message(evaluated: usize, valid: usize, not_reached: usize, outside: usize) -> String {
    search_failure_message(&SearchFailure {
        method: "bishop",
        evaluated,
        valid,
        not_reached,
        outside,
        sliding: "right_to_left",
        min_width: MinWidth::Default(0.6),
        has_direction_pairs: false,
        widest_pair: None,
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

#[test]
fn only_a_search_with_nothing_evaluated_names_the_ranges() {
    assert_eq!(
        message(0, 0, 0, 0),
        format!(
            "{HEAD} (0 evaluadas, 0 válidas): los rangos entry/exit no generan ninguna candidata para el sentido right_to_left; revise entry y exit (por ejemplo, invertidos)"
        )
    );
    for (e, v, k, o) in [(1, 0, 0, 0), (3, 0, 0, 1), (5, 0, 2, 0), (160, 49, 0, 0)] {
        let text = message(e, v, k, o);
        assert!(
            !text.contains("entry/exit") && !text.contains("revise"),
            "{text}"
        );
    }
}

fn with_min_width(has_direction_pairs: bool) -> String {
    search_failure_message(&SearchFailure {
        method: "bishop",
        evaluated: 0,
        valid: 0,
        not_reached: 0,
        outside: 0,
        sliding: "left_to_right",
        min_width: MinWidth::Document(1000.0),
        has_direction_pairs,
        // The ranges at fault have pairs in the other direction, narrower than `min_width` (P-04).
        widest_pair: Some(30.0),
    })
}

#[test]
fn a_min_width_of_the_document_is_named_with_the_ranges_that_generate_nothing() {
    assert_eq!(
        with_min_width(false),
        format!(
            "{HEAD} (0 evaluadas, 0 válidas): los rangos entry/exit no generan ninguna candidata para el sentido left_to_right; revise entry y exit (por ejemplo, invertidos) y min_width (1000)"
        )
    );
}

/// O-2.1 (review L): the ranges do generate candidates and `min_width` discards all of them, so it is the only cause named.
#[test]
fn a_min_width_of_the_document_that_discards_every_candidate_of_good_ranges_is_the_only_cause() {
    assert_eq!(
        with_min_width(true),
        format!(
            "{HEAD} (0 evaluadas, 0 válidas): ninguna candidata alcanza min_width (1000); reduzca min_width"
        )
    );
}

/// PUL-5, P-01 (review P): without a `min_width` in the document the search uses the default, 1 % of the width of the model. With
/// pairs in the direction of the slope the default is the cause and the message names it as such; without pairs it is the ranges,
/// and the default is not named (the document fixed nothing).
#[test]
fn a_default_min_width_is_named_as_the_default_when_the_pairs_exist() {
    let text = |min_width: MinWidth, has_direction_pairs: bool| {
        search_failure_message(&SearchFailure {
            method: "bishop",
            evaluated: 0,
            valid: 0,
            not_reached: 0,
            outside: 0,
            sliding: "left_to_right",
            min_width,
            has_direction_pairs,
            widest_pair: None,
        })
    };
    assert_eq!(
        text(MinWidth::Default(0.6), true),
        format!(
            "{HEAD} (0 evaluadas, 0 válidas): ninguna candidata alcanza el ancho mínimo por omisión (0.6 = 1 % del ancho del modelo); fije search.min_width menor"
        )
    );
    // The product of the fraction by the width has the noise of the floats: the text rounds it away.
    let noisy = 0.01 * 70.0;
    assert_ne!(noisy.to_string(), "0.7");
    assert!(
        text(MinWidth::Default(noisy), true).contains("(0.7 = 1 % del ancho del modelo)"),
        "{}",
        text(MinWidth::Default(noisy), true)
    );
    let ranges = text(MinWidth::Default(0.6), false);
    assert!(
        ranges.contains("los rangos entry/exit no generan"),
        "{ranges}"
    );
    assert!(!ranges.contains("min_width"), "{ranges}");
}

/// PUL-5, P-04 (review P): with the ranges at fault, the `min_width` of the document is named only if it also discards the pairs of
/// the ranges: it is above 0 and the widest pair (with ground at both points, in either direction) is narrower than it.
#[test]
fn a_min_width_of_the_document_is_named_with_the_ranges_only_if_it_also_discards_the_pairs() {
    let text = |w: f64, widest_pair: Option<f64>| {
        search_failure_message(&SearchFailure {
            method: "bishop",
            evaluated: 0,
            valid: 0,
            not_reached: 0,
            outside: 0,
            sliding: "left_to_right",
            min_width: MinWidth::Document(w),
            has_direction_pairs: false,
            widest_pair,
        })
    };
    let named = |t: &str| t.contains(" y min_width (");
    // Narrower than every pair, or 0: nothing was discarded.
    assert!(!named(&text(1.0, Some(20.0))));
    assert!(!named(&text(0.0, Some(20.0))));
    assert!(!named(&text(0.0, None)));
    // No pair at all (no ground under the ranges): there is nothing for `min_width` to discard.
    assert!(!named(&text(1000.0, None)));
    // The limit is inclusive, like the filter of the search: the pair as wide as `min_width` reaches it.
    assert!(!named(&text(20.0, Some(20.0))));
    // Wider than the widest pair: it hinders too.
    assert!(named(&text(20.5, Some(20.0))));
    assert!(
        text(1000.0, Some(30.0))
            .ends_with("revise entry y exit (por ejemplo, invertidos) y min_width (1000)")
    );
}
