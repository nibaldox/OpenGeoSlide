//! MB3-A, step 4: the anchor loads of `anchored_wall` by tributary areas and by the hinge method (`anchored::loads`,
//! contract MB3 §3 and D-MB3-5), with the published cases of O-A3.
//!
//! The published figures (with their citations) are in `tests/data/mb3a_published.json`.
//!
//! - **GEC 4, example 2** (FHWA-IF-99-015, appendix A, pp. A-23 to A-25): the tributary loads of a three-row wall on the
//!   trapezoid of fig. A-8 (`p_e = 90,7 kPa`, no reduction under the last row): T₁ = 223, T₂ = 204 and T₃ = 238 kN/m, with
//!   the tolerance of the book (±0,5 kN/m). The book computes with `p_e = 91` and prints 224, 205 and 239; the test also
//!   checks those. The load of the last row of the book includes the part under it (the toe acts as a cantilever fixed
//!   at the last anchor), which is `anchors[2] + seal` here.
//! - **USS Steel Sheet Piling Design Manual (1984), braced cofferdam, problem 3** (p. 120): the hinge method on the Peck
//!   diagram of the case: T = 32,43, 35,39 and 42,86 kip/ft, and 12,67 kip/ft at the bottom, converted to SI with the
//!   factor of E0-a (1 kip/ft = 14,5939029 kN/m). The tolerances are the ones of the case: 0,005, 0,02 and 0,02 kip/ft; 0,02
//!   at the bottom.

use ogs_wall::anchored::diagram::Diagram;
use ogs_wall::anchored::loads::{hinge, tributary};
use serde_json::Value;
use std::path::PathBuf;

/// The published figures and their citations (`tests/data/mb3a_published.json`).
fn published(case: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/data/mb3a_published.json");
    let all: Value =
        serde_json::from_str(&std::fs::read_to_string(path).expect("existe")).expect("es JSON");
    all["cases"][case].clone()
}

/// `(value, tol_abs)` of the figure `field` in `list`.
fn figure(list: &Value, field: &str) -> (f64, f64) {
    let found = list
        .as_array()
        .expect("una lista de cifras")
        .iter()
        .find(|f| f["field"] == field)
        .unwrap_or_else(|| panic!("no hay la cifra {field}"));
    (
        found["value"].as_f64().unwrap(),
        found["tol_abs"].as_f64().unwrap(),
    )
}

fn numbers(value: &Value) -> Vec<f64> {
    value
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_f64().unwrap())
        .collect()
}

fn close(a: f64, b: f64, tol: f64) {
    assert!(
        (a - b).abs() <= tol * b.abs().max(1.0),
        "{a} ≠ {b} (tol. {tol})"
    );
}

fn near(a: f64, b: f64, abs: f64) {
    assert!((a - b).abs() <= abs, "{a} ≠ {b} (± {abs})");
}

/// A constant pressure `p` over `[0, h]`.
fn uniform(p: f64, h: f64) -> Diagram {
    Diagram::new([[0.0, p, h, p]])
}

// --- By hand ---------------------------------------------------------------------------------------------------------

#[test]
fn tributary_limits_are_the_midpoints_between_supports() {
    // Uniform 10 kPa over 6 m, rows at 2 and 4: the limits are 3 and 5; the loads 30, 20 and 10 kN/m.
    let t = tributary(&uniform(10.0, 6.0), 6.0, &[2.0, 4.0]);
    assert_eq!(t.limits, vec![3.0, 5.0]);
    close(t.anchors[0], 30.0, 1e-12);
    close(t.anchors[1], 20.0, 1e-12);
    close(t.seal, 10.0, 1e-12);
}

#[test]
fn tributary_of_one_row_splits_at_the_middle_between_the_row_and_the_seal() {
    let t = tributary(&uniform(10.0, 6.0), 6.0, &[2.0]);
    assert_eq!(t.limits, vec![4.0]);
    close(t.anchors[0], 40.0, 1e-12);
    close(t.seal, 20.0, 1e-12);
}

#[test]
fn hinge_with_one_row_takes_moments_about_the_seal() {
    // Uniform 10 kPa over 6 m, a row at 3 m, hinge at the seal: T = ∫p·(6 − z) dz / (6 − 3) = 180/3 = 60 and the seal
    // takes the rest (0).
    let h = hinge(&uniform(10.0, 6.0), 6.0, &[3.0]);
    close(h.anchors[0], 60.0, 1e-12);
    close(h.seal, 0.0, 1e-9);
}

#[test]
fn hinge_with_two_rows_solves_each_span_as_simply_supported() {
    // Uniform 10 kPa over 6 m, rows at 2 and 4. Span 0–4 with the hinge at 4: ΣM about 4 gives T₁ = 80/2 = 40, so the
    // hinge takes 0 from that span; span 4–6 gives 10 to the second row and 10 to the seal.
    let h = hinge(&uniform(10.0, 6.0), 6.0, &[2.0, 4.0]);
    close(h.anchors[0], 40.0, 1e-12);
    close(h.anchors[1], 10.0, 1e-12);
    close(h.seal, 10.0, 1e-12);
}

#[test]
fn both_methods_add_up_to_the_total_resultant() {
    // A pressure with a step, a ramp and a constant part; four rows.
    let p = Diagram::new([
        [0.0, 0.0, 1.5, 20.0],
        [1.5, 32.0, 4.0, 32.0],
        [4.0, 40.0, 7.0, 55.0],
        [7.0, 55.0, 9.0, 12.0],
    ]);
    let rows = [1.0, 3.0, 5.5, 7.5];
    let total = p.integral(0.0, 9.0);
    let t = tributary(&p, 9.0, &rows);
    close(t.anchors.iter().sum::<f64>() + t.seal, total, 1e-12);
    let h = hinge(&p, 9.0, &rows);
    close(h.anchors.iter().sum::<f64>() + h.seal, total, 1e-12);
    // The hinge method is not the tributary one.
    assert!((h.anchors[0] - t.anchors[0]).abs() > 1.0);
}

#[test]
fn a_step_at_a_limit_goes_to_the_stratum_below_it() {
    // 10 kPa over the first 3 m and 30 kPa below; rows at 2 and 4 (the limit between them is 3, the step).
    let p = Diagram::new([[0.0, 10.0, 3.0, 10.0], [3.0, 30.0, 6.0, 30.0]]);
    let t = tributary(&p, 6.0, &[2.0, 4.0]);
    close(t.anchors[0], 30.0, 1e-12);
    close(t.anchors[1], 30.0 * 2.0, 1e-12);
    close(t.seal, 30.0, 1e-12);
}

// --- GEC 4, example 2: tributary loads -------------------------------------------------------------------------------

/// The trapezoid of fig. A-8 with `p_e`: a ramp from 0 to `p_e` over `2·z₁/3` and `p_e` down to the base (no reduction).
fn gec4_envelope(pe: f64) -> Diagram {
    let za = 2.0 * 2.0 / 3.0;
    Diagram::new([[0.0, 0.0, za, pe], [za, pe, 8.0, pe]])
}

const GEC4_ROWS: [f64; 3] = [2.0, 4.25, 6.5];

#[test]
fn gec4_example_2_tributary_loads_at_pe_90_7() {
    let case = published("gec4-ej2");
    assert_eq!(case["inputs"]["pe"], 90.7);
    assert_eq!(numbers(&case["inputs"]["rows"]), GEC4_ROWS);
    let t = tributary(&gec4_envelope(90.7), 8.0, &GEC4_ROWS);
    assert_eq!(t.limits, vec![3.125, 5.375, 7.25]);
    let list = &case["figures_at_pe"];
    for (engine, field) in [
        (t.anchors[0], "T1"),
        (t.anchors[1], "T2"),
        // The book's T₃ is the load of the last row with the toe as a cantilever fixed on it.
        (t.anchors[2] + t.seal, "T3"),
    ] {
        let (value, tol) = figure(list, field);
        eprintln!(
            "O-A3 GEC 4 ej. 2 {field} (pe = 90,7): motor {engine}, publicado {value}, error {:e}",
            (engine - value).abs()
        );
        near(engine, value, tol);
    }
    // The same loads, split: 170,1 on the last row and 68,0 on the seal.
    close(t.anchors[2], 90.7 * (7.25 - 5.375), 1e-12);
    close(t.seal, 90.7 * 0.75, 1e-12);
}

#[test]
fn gec4_example_2_tributary_loads_at_the_pe_of_the_book_formulas() {
    // The book rounds p_e to 91 in the formulas and prints TH1 = 224, TH2 = 205 and TH3 = 239, each ± 0,5.
    let case = published("gec4-ej2");
    assert_eq!(case["inputs"]["pe_used_in_the_formulas"], 91.0);
    let t = tributary(&gec4_envelope(91.0), 8.0, &GEC4_ROWS);
    let list = &case["figures_at_pe_used_in_the_formulas"];
    for (engine, field) in [
        (t.anchors[0], "TH1"),
        (t.anchors[1], "TH2"),
        (t.anchors[2] + t.seal, "TH3"),
    ] {
        let (value, tol) = figure(list, field);
        eprintln!(
            "O-A3 GEC 4 ej. 2 {field} (pe = 91): motor {engine}, publicado {value}, error {:e}",
            (engine - value).abs()
        );
        near(engine, value, tol);
    }
}

#[test]
fn gec4_example_2_hinge_is_far_from_the_tributary_loads() {
    // Not published: the hinge loads on the same diagram, recalculated in E0-a (T₁ = 262, T₂ = 165, T₃ = 170, R = 68 kN/m)
    // against 223, 204 and 238 by tributary areas. The sums agree.
    let h = hinge(&gec4_envelope(90.7), 8.0, &GEC4_ROWS);
    near(h.anchors[0], 261.8, 0.1);
    near(h.anchors[1], 165.3, 0.1);
    near(h.anchors[2], 170.1, 0.1);
    near(h.seal, 68.0, 0.1);
    let t = tributary(&gec4_envelope(90.7), 8.0, &GEC4_ROWS);
    close(
        h.anchors.iter().sum::<f64>() + h.seal,
        t.anchors.iter().sum::<f64>() + t.seal,
        1e-12,
    );
}

// --- USS 1984, cofferdam 3: the hinge method ---------------------------------------------------------------------------

#[test]
fn uss_1984_cofferdam_3_hinge_loads() {
    // Peck's diagram of the case: p_max from 0,3·H to 0,85·H, linear to 0 at the top and at the bottom of the 46 ft cut;
    // struts at 10, 20 and 33 ft. Published in kip/ft, converted with the factor of E0-a.
    let case = published("uss84-bc3");
    let inp = &case["inputs"];
    let (pmax, h) = (
        inp["pmax_kpa"].as_f64().unwrap(),
        inp["height"].as_f64().unwrap(),
    );
    let rows = numbers(&inp["rows"]);
    let kip = case["kip_per_ft_in_kn_per_m"].as_f64().unwrap();
    let (top, bottom) = (
        inp["ramp_top_fraction"].as_f64().unwrap(),
        inp["ramp_bottom_starts_at_fraction"].as_f64().unwrap(),
    );
    let p = Diagram::new([
        [0.0, 0.0, top * h, pmax],
        [top * h, pmax, bottom * h, pmax],
        [bottom * h, pmax, h, 0.0],
    ]);
    let result = hinge(&p, h, &rows);
    let list = &case["figures"];
    for (engine, field) in [
        (result.anchors[0], "T1_hinge"),
        (result.anchors[1], "T2_hinge"),
        (result.anchors[2], "T3_hinge"),
        (result.seal, "R_bottom"),
    ] {
        let (value, tol) = figure(list, field);
        eprintln!(
            "O-A3 USS 1984 cofferdam 3 {field}: motor {} kip/ft, publicado {value}, error {:e}",
            engine / kip,
            (engine / kip - value).abs()
        );
        near(engine, value * kip, tol * kip);
    }
    close(
        result.anchors.iter().sum::<f64>() + result.seal,
        p.integral(0.0, h),
        1e-12,
    );
}
