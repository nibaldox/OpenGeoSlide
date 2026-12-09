//! MB3-C, published oracles (contract MB3 §C, MB3-E3). The figures and their citations are in
//! `tests/data/mb3c_published.json` (only figures, no text or drawings of the sources).
//!
//! Both are unit tests of the moments of `anchored::beam` over the diagram that the source gives:
//!
//! - **GEC 4, appendix A, example 2** (pp. A-23 to A-25 and A-29): the trapezoid of fig. A-8 with three rows. The moments
//!   `M₁` (cantilever over the first row), `M₂` (`pl²/10`) and `M₄` (cantilever under the last row), and the largest one
//!   per profile `M·s`. The book prints `M₄ = 103` and `M·s = 258`: the arithmetic gives 102,4 and 256 (erratum 10 of
//!   E0-a), and the corrected values are the ones compared.
//! - **GEC 4, appendix C** (pp. C-1 and C-2): the cantilever under the last anchor over the net active-minus-passive
//!   pressure of the case: `M_A = 721 kN·m/m`. The case has no support under the last anchor, so it cannot be a whole
//!   document; the moment is taken on the net diagram built from the ordinates of the book.

use ogs_wall::anchored::beam;
use ogs_wall::anchored::diagram::Diagram;
use serde_json::Value;
use std::path::PathBuf;

fn published() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/data/mb3c_published.json");
    serde_json::from_str(&std::fs::read_to_string(path).expect("existe")).expect("es JSON")
}

fn figure(case: &str, list: &str, field: &str) -> (f64, f64) {
    let p = published();
    let found = p["cases"][case][list]
        .as_array()
        .expect("lista de cifras")
        .iter()
        .find(|f| f["field"] == field)
        .unwrap_or_else(|| panic!("no hay la cifra {field} en {case}"))
        .clone();
    (
        found["value"].as_f64().expect("value"),
        found["tol_abs"].as_f64().expect("tol_abs"),
    )
}

fn assert_within(name: &str, engine: f64, (published, tol): (f64, f64)) {
    let error = (engine - published).abs();
    eprintln!(
        "MB3-C {name}: motor {engine}, publicado {published}, error {error:e} (tolerancia del libro {tol})"
    );
    assert!(error <= tol, "{name}: {engine} contra {published} ± {tol}");
}

/// The trapezoid of fig. A-8: a ramp from 0 to `pe` over `2·z₁/3` and constant down to the base.
fn ej2_diagram(pe: f64, rows: &[f64], height: f64) -> Diagram {
    let ramp = 2.0 * rows[0] / 3.0;
    Diagram::new([[0.0, 0.0, ramp, pe], [ramp, pe, height, pe]])
}

fn ej2_inputs() -> (f64, Vec<f64>, f64, f64, f64) {
    let p = published();
    let i = &p["cases"]["gec4-ej2"]["inputs"];
    let rows: Vec<f64> = i["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_f64().unwrap())
        .collect();
    (
        i["height"].as_f64().unwrap(),
        rows,
        i["pe_used_in_the_formulas"].as_f64().unwrap(),
        i["pe"].as_f64().unwrap(),
        i["profile_spacing"].as_f64().unwrap(),
    )
}

fn spans(rows: &[f64], h: f64) -> Vec<f64> {
    rows.iter()
        .zip(rows[1..].iter().chain([&h]))
        .map(|(a, b)| b - a)
        .collect()
}

const L: &str = "figures_at_pe_used_in_the_formulas";

#[test]
fn gec4_example_2_cantilever_over_the_first_row_m1() {
    let (h, rows, pe, _, _) = ej2_inputs();
    let p = ej2_diagram(pe, &rows, h);
    let m1 = beam::m1_cantilever(&p, rows[0]);
    // (13/54)·H₁²·pe, the book's closed form of the same diagram.
    assert!((m1 - 13.0 / 54.0 * rows[0] * rows[0] * pe).abs() < 1e-9);
    assert_within("GEC 4 ej. 2 M1", m1, figure("gec4-ej2", L, "M1"));
}

#[test]
fn gec4_example_2_pl2_over_10_between_the_rows_m2() {
    let (h, rows, pe, _, _) = ej2_inputs();
    // p_env = pe + ps with ps = 0 (no surcharge); the longest span between supports is 2,25 m.
    let m2 = beam::pl2_10(pe, &spans(&rows, h));
    assert!((m2 - pe * 2.25 * 2.25 / 10.0).abs() < 1e-12);
    assert_within("GEC 4 ej. 2 M2", m2, figure("gec4-ej2", L, "M2"));
}

#[test]
fn gec4_example_2_cantilever_under_the_last_row_m4_with_the_erratum() {
    let (h, rows, pe, _, _) = ej2_inputs();
    let p = ej2_diagram(pe, &rows, h);
    let last = *rows.last().unwrap();
    let m4 = beam::cantilever_moment(&p, last, h, last).abs();
    // 91·1,5²/2 = 102,375: the book prints 103 (erratum 10), the corrected 102 is the figure compared.
    assert!((m4 - pe * 1.5 * 1.5 / 2.0).abs() < 1e-9, "{m4}");
    assert_within(
        "GEC 4 ej. 2 M4 (corregido)",
        m4,
        figure("gec4-ej2", L, "M4"),
    );
    let printed = published()["cases"]["gec4-ej2"]["book_printed_with_errata"]["M4"]
        .as_f64()
        .unwrap();
    assert!(
        (m4 - printed).abs() > 0.5,
        "el valor impreso (103) no entra en la tolerancia: es la errata"
    );
}

#[test]
fn gec4_example_2_largest_moment_per_profile() {
    let (h, rows, pe, _, a) = ej2_inputs();
    let p = ej2_diagram(pe, &rows, h);
    let last = *rows.last().unwrap();
    let m1 = beam::m1_cantilever(&p, rows[0]);
    let m2 = beam::pl2_10(pe, &spans(&rows, h));
    let m4 = beam::cantilever_moment(&p, last, h, last).abs();
    let ms = m1.max(m2).max(m4) * a;
    // M4 governs: 102,375·2,5 = 255,94 (the book prints 258 = 103·2,5, erratum 10).
    assert!(m4 > m1 && m4 > m2);
    assert_within(
        "GEC 4 ej. 2 M·s (corregido)",
        ms,
        figure("gec4-ej2", L, "M_s"),
    );
}

#[test]
fn gec4_example_2_with_the_pe_of_the_envelope_90_7() {
    // With pe = 90,7 (the envelope of the figure) the same moments follow with the same formulas, 0,3 % lower.
    let (h, rows, pe, pe_env, _) = ej2_inputs();
    let p = ej2_diagram(pe_env, &rows, h);
    let m1 = beam::m1_cantilever(&p, rows[0]);
    assert!(
        (m1 / beam::m1_cantilever(&ej2_diagram(pe, &rows, h), rows[0]) - pe_env / pe).abs() < 1e-12
    );
}

#[test]
fn gec4_appendix_c_moment_at_the_last_anchor() {
    let p = published();
    let c = &p["cases"]["gec4-apC"];
    let o = &c["ordinates_kpa"];
    let get = |k: &str| o[k].as_f64().unwrap();
    let (za, zb, zc) = (
        c["inputs"]["z_last_anchor"].as_f64().unwrap(),
        c["inputs"]["z_seal"].as_f64().unwrap(),
        c["inputs"]["z_toe"].as_f64().unwrap(),
    );
    // Net pressure under the last anchor: the active ordinate minus the passive one, with a step at the seal where the
    // undrained strength drops (112 above, 124 − 64 = 60 below).
    let net = Diagram::new([
        [za, get("pAA"), zb, get("pAB_plus")],
        [
            zb,
            get("pAB_minus") - get("pPB"),
            zc,
            get("pAC") - get("pPC"),
        ],
    ]);
    let m_a = beam::cantilever_moment(&net, za, zc, za).abs();
    // By hand: the rectangle 65·2,5²/2, the triangle ½·2,5·47·(2/3)·2,5 and the net 60 over 2 m at 3,5 m.
    let by_hand = 65.0 * 2.5 * 2.5 / 2.0 + 0.5 * 2.5 * 47.0 * (2.0 / 3.0 * 2.5) + 60.0 * 2.0 * 3.5;
    assert!((m_a - by_hand).abs() < 1e-9, "{m_a} contra {by_hand}");
    let (value, tol) = {
        let f = &c["figures"][0];
        (f["value"].as_f64().unwrap(), f["tol_abs"].as_f64().unwrap())
    };
    assert_within("GEC 4 ap. C M_A", m_a, (value, tol));
}
