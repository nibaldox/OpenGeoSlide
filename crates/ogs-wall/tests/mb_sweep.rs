//! Alternatives, sweep, optimum, comparison and sensitivity (contract MB §2.4, §2.5, §4, §6.2 and MB-E6/MB-E7).
//!
//! The S1 cases read the fixture `oraculo_mb.json` and the document `sintetico_s1.ogw.json`. The FHWA values are the
//! published ones of §6.2 (O1), written here as literals with their tolerance. Nothing of the private case is here.

use ogs_wall::report::{Alternative, Reason, UnbondedGoverns};

// --- MB-E6: serialized codes and value types of the report -----------------------------------------------------------

#[test]
fn reason_codes_are_fixed_in_the_report() {
    let codes = [
        (Reason::BondExceedsMax, "bond_exceeds_max"),
        (Reason::CoverBelowMin, "cover_below_min"),
        (Reason::NoProfile, "no_profile"),
        (Reason::SpacingBelow3b, "spacing_below_3b"),
    ];
    for (reason, code) in codes {
        let text = serde_json::to_string(&reason).expect("un Reason siempre se serializa");
        assert_eq!(text, format!("\"{code}\""), "código de {reason:?}");
    }
}

#[test]
fn unbonded_governs_codes_are_fixed_in_the_report() {
    let codes = [
        (UnbondedGoverns::Cover, "cover"),
        (UnbondedGoverns::Minimum, "minimum"),
        (UnbondedGoverns::Geometry, "geometry"),
    ];
    for (governs, code) in codes {
        let text = serde_json::to_string(&governs).expect("un UnbondedGoverns siempre se serializa");
        assert_eq!(text, format!("\"{code}\""), "código de {governs:?}");
    }
}

#[test]
fn piles_and_anchors_are_real_counts() {
    // With `count: "linear"` they are L_muro/s and 2·L_muro/s, not integers (MB-E6): the field must be f64.
    let counts: fn(&Alternative) -> (f64, f64) = |alt| (alt.piles, alt.anchors);
    let _ = counts;
}
