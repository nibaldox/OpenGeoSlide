//! MB3-B, step 2: the bulb by stratum (`by_stratum`, a fixed point), `start: "auto"`, the weak strata, the infeasibility
//! in `reasons` and the warnings (`bond_in_weak_stratum`, `row_not_feasible`) (contract MB3 §B and MB3-E3).

use ogs_wall::WallError;
use ogs_wall::anchored::rows::{self, Designed, RowReason};
use ogs_wall::anchored::{loads, pressure};
use ogs_wall::model::{AnchoredDocument, Document};
use ogs_wall::parse;
use ogs_wall::report::WarningCode;
use serde_json::{Value, json};

const FHWA_V03: &str = include_str!("data/mb3a_fhwa_ejemplo_1.ogw.json");

/// A 10 m wall, one row at 2 m with θ = 30° (s = 2,5 m), the strata `strata` and the bond `bond`.
fn wall(strata: Value, bond: Value, mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(FHWA_V03).expect("el ejemplo es JSON");
    doc["ground"]["strata"] = strata;
    doc["ground"]["surcharge"] = json!({"pressure": 0.0});
    doc["anchors"]["rows"] = json!([{"depth": 2.0}]);
    doc["anchors"]["inclination"] = json!(30.0);
    doc["anchors"]["bond"] = bond;
    doc["anchors"]["min_cover"] = json!(0.0);
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

fn stratum(name: &str, top: f64, q: Option<f64>, allowed: bool) -> Value {
    let mut s = json!({
        "name": name, "top_depth": top, "unit_weight": 18.0, "friction_angle": 32.0, "cohesion": 0.0,
        "bond_allowed": allowed
    });
    if let Some(q) = q {
        s["bond_ultimate_transfer"] = json!(q);
    }
    s
}

fn by_stratum() -> Value {
    json!({"by_stratum": true, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 40.0, "length_step": 0.5})
}

fn uniform(q: f64) -> Value {
    json!({"ultimate_transfer": q, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 40.0, "length_step": 0.5})
}

fn document(text: &str) -> AnchoredDocument {
    match parse(text).expect("el documento se lee") {
        Document::AnchoredWall(doc) => {
            doc.validate().expect("el documento es válido");
            doc
        }
        _ => panic!("se esperaba un anchored_wall"),
    }
}

fn try_design(text: &str) -> Result<Designed, WallError> {
    let doc = document(text);
    let model = pressure::Model::from_document(&doc);
    let c = pressure::components(&model);
    let tributary = loads::tributary(&c.total, model.height, &model.rows);
    let hinge = loads::hinge(&c.total, model.height, &model.rows);
    rows::design(&doc, &tributary.anchors, &hinge.anchors)
}

fn designed(text: &str) -> Designed {
    try_design(text).expect("las filas se diseñan")
}

fn close(a: f64, b: f64, tol: f64, what: &str) {
    let scale = a.abs().max(b.abs()).max(1.0);
    assert!(
        (a - b).abs() <= tol * scale,
        "{what}: {a:e} contra {b:e} (tol {tol:e})"
    );
}

fn step_up(v: f64, step: f64) -> f64 {
    ((v / step) - 1e-9).ceil() * step
}

// --- by_stratum -----------------------------------------------------------------------------------------------------------

#[test]
fn by_stratum_with_one_transfer_everywhere_is_the_uniform_bond() {
    let strata = json!([
        stratum("a", 0.0, Some(100.0), true),
        stratum("b", 5.0, Some(100.0), true),
        stratum("c", 9.0, Some(100.0), true)
    ]);
    let by = designed(&wall(strata.clone(), by_stratum(), |_| {}));
    let uni = designed(&wall(strata, uniform(100.0), |_| {}));
    for (a, b) in by.rows.iter().zip(&uni.rows) {
        close(a.bond_required, b.bond_required, 1e-13, "required");
        assert_eq!(a.bond_length, b.bond_length);
        assert_eq!(a.unbonded_length, b.unbonded_length);
    }
}

#[test]
fn by_stratum_accumulates_the_transfer_of_each_stratum_along_the_anchor() {
    let strata = json!([
        stratum("suelto", 0.0, Some(30.0), true),
        stratum("denso", 6.0, Some(150.0), true)
    ]);
    let r = designed(&wall(strata, by_stratum(), |_| {}));
    let row = &r.rows[0];
    let sin = 0.5;
    let need = row.design_load * 2.0;
    // The bulb starts in the loose stratum (z_start < 6) and does not fit in it: it passes to the dense one.
    let start = 2.0 + row.unbonded_length * sin;
    assert!(
        start < 6.0,
        "el bulbo empieza en el estrato suelto: {start}"
    );
    let first = (6.0 - start) / sin;
    assert!(30.0 * first < need, "no cabe en el estrato suelto");
    let expected = first + (need - 30.0 * first) / 150.0;
    close(row.bond_required, expected, 1e-13, "required");
    close(
        row.bond_length,
        step_up(expected, 0.5).max(4.5),
        1e-13,
        "adopted",
    );
    assert_eq!(row.bulb.segments.len(), 2);
    assert_eq!(row.bulb.segments[0].stratum, "suelto");
    assert_eq!(row.bulb.segments[1].stratum, "denso");
    assert_eq!(row.bulb.segments[0].q_u, Some(30.0));
    assert_eq!(row.bulb.segments[1].q_u, Some(150.0));
    // A bulb that fits in the first stratum uses its transfer alone.
    let small = designed(&wall(
        json!([
            stratum("suelto", 0.0, Some(3000.0), true),
            stratum("denso", 6.0, Some(150.0), true)
        ]),
        by_stratum(),
        |_| {},
    ));
    close(
        small.rows[0].bond_required,
        small.rows[0].design_load * 2.0 / 3000.0,
        1e-13,
        "first stratum alone",
    );
}

#[test]
fn the_bond_length_is_a_fixed_point_of_the_free_length() {
    // The loose stratum is the one above 4 m. A cover of 7 m pushes the start of the bulb below the contact: the bond
    // length must be recomputed with the transfer of the dense stratum, not the one of the first pass.
    let strata = json!([
        stratum("suelto", 0.0, Some(40.0), true),
        stratum("denso", 4.0, Some(200.0), true)
    ]);
    let r = designed(&wall(strata, by_stratum(), |d| {
        d["anchors"]["min_cover"] = json!(7.0);
        d["anchors"]["unbonded"] = json!({"min_length": 1.0, "margin": 0.1});
    }));
    let row = &r.rows[0];
    let start = 2.0 + row.unbonded_length * 0.5;
    assert!(
        start >= 4.0,
        "el bulbo empieza en el estrato denso: {start}"
    );
    assert_eq!(row.bulb.segments.len(), 1);
    close(
        row.bond_required,
        row.design_load * 2.0 / 200.0,
        1e-13,
        "second pass",
    );
    assert_eq!(row.unbonded_governs, rows::Governs::Cover);
    close(row.cover.unwrap(), 7.0, 1e-12, "the cover is reached");
}

#[test]
fn a_horizontal_by_stratum_anchor_uses_the_stratum_of_the_head() {
    let strata = json!([
        stratum("a", 0.0, Some(60.0), true),
        stratum("b", 1.0, Some(240.0), true)
    ]);
    let r = designed(&wall(strata, by_stratum(), |d| {
        d["anchors"]["inclination"] = json!(0.0);
    }));
    // The head is at 2 m: stratum b.
    close(
        r.rows[0].bond_required,
        r.rows[0].design_load * 2.0 / 240.0,
        1e-13,
        "required",
    );
    assert_eq!(r.rows[0].bulb.segments[0].stratum, "b");
}

#[test]
fn a_stratum_that_the_bulb_crosses_without_transfer_is_an_error_of_the_document() {
    let strata = json!([
        stratum("suelto", 0.0, Some(30.0), true),
        stratum("sin dato", 6.0, None, true)
    ]);
    match try_design(&wall(strata, by_stratum(), |_| {})) {
        Err(WallError::InvalidDocument { path, message }) => {
            assert_eq!(path, "ground.strata[1].bond_ultimate_transfer");
            assert_eq!(message, "falta: la fila 1 usa by_stratum");
        }
        other => panic!("se esperaba el error del documento, llegó {other:?}"),
    }
    // The stratum of the head too (horizontal).
    match try_design(&wall(
        json!([stratum("sin dato", 0.0, None, true)]),
        by_stratum(),
        |d| d["anchors"]["inclination"] = json!(0.0),
    )) {
        Err(WallError::InvalidDocument { path, message }) => {
            assert_eq!(path, "ground.strata[0].bond_ultimate_transfer");
            assert_eq!(message, "falta: la fila 1 usa by_stratum");
        }
        other => panic!("se esperaba el error del documento, llegó {other:?}"),
    }
    // A stratum that the bulb does not need is not asked for the transfer.
    let ok = designed(&wall(
        json!([
            stratum("suelto", 0.0, Some(3000.0), true),
            stratum("sin dato", 9.0, None, true)
        ]),
        by_stratum(),
        |_| {},
    ));
    assert!(ok.rows[0].feasible);
}

#[test]
fn a_last_stratum_without_adherence_cannot_carry_the_load() {
    let strata = json!([
        stratum("a", 0.0, Some(10.0), true),
        stratum("b", 6.0, Some(0.0), true)
    ]);
    let r = designed(&wall(strata, by_stratum(), |_| {}));
    let row = &r.rows[0];
    assert!(!row.feasible);
    assert!(row.reasons.contains(&RowReason::BondCapacityInsufficient));
    // The numbers stay finite: the required length is what the strata above the last one can give.
    let start = 2.0 + row.unbonded_length * 0.5;
    close(row.bond_required, (6.0 - start) / 0.5, 1e-13, "required");
    assert!(row.bond_length.is_finite() && row.anchor_length.is_finite());
    // Zero adherence in a horizontal anchor, too.
    let flat = designed(&wall(
        json!([stratum("a", 0.0, Some(0.0), true)]),
        by_stratum(),
        |d| d["anchors"]["inclination"] = json!(0.0),
    ));
    assert_eq!(flat.rows[0].reasons, [RowReason::BondCapacityInsufficient]);
    assert!(flat.rows[0].bond_length.is_finite());
}

// --- start: "auto" ---------------------------------------------------------------------------------------------------------

fn weak_over_sand(start: &str) -> String {
    let mut bond = uniform(100.0);
    bond["start"] = json!(start);
    wall(
        json!([
            stratum("relleno", 0.0, Some(20.0), false),
            stratum("arena", 5.0, Some(100.0), true)
        ]),
        bond,
        |d| {
            d["anchors"]["rows"] = json!([{"depth": 1.0}]);
            d["anchors"]["inclination"] = json!(20.0);
        },
    )
}

#[test]
fn auto_lengthens_the_free_length_to_the_first_stratum_that_admits_bond() {
    let plane = designed(&weak_over_sand("plane"));
    let auto = designed(&weak_over_sand("auto"));
    let sin = 20.0_f64.to_radians().sin();
    // With the plane the bulb starts in the weak fill (z < 5); with «auto» it starts at the contact.
    assert!(plane.rows[0].bulb.z_start < 5.0);
    close(
        auto.rows[0].unbonded_length,
        (5.0 - 1.0) / sin,
        1e-13,
        "ext",
    );
    close(auto.rows[0].bulb.z_start, 5.0, 1e-13, "z_start");
    assert_eq!(auto.rows[0].unbonded_governs, rows::Governs::BondStratum);
    assert_eq!(auto.rows[0].bulb.segments.len(), 1);
    assert_eq!(auto.rows[0].bulb.segments[0].stratum, "arena");
    assert_eq!(auto.rows[0].bulb.weak_length, 0.0);
    assert!(auto.rows[0].feasible && auto.warnings.is_empty());
    // The default is «plane».
    assert_eq!(plane.rows[0].unbonded_governs, rows::Governs::Geometry);
}

#[test]
fn auto_does_not_shorten_a_free_length_that_already_starts_in_an_allowed_stratum() {
    let text = |start: &str| {
        let mut bond = uniform(100.0);
        bond["start"] = json!(start);
        wall(
            json!([
                stratum("relleno", 0.0, Some(20.0), false),
                stratum("arena", 1.5, Some(100.0), true)
            ]),
            bond,
            |_| {},
        )
    };
    let auto = designed(&text("auto"));
    let plane = designed(&text("plane"));
    assert_eq!(auto.rows[0].unbonded_length, plane.rows[0].unbonded_length);
    assert_ne!(auto.rows[0].unbonded_governs, rows::Governs::BondStratum);
}

#[test]
fn auto_with_no_stratum_that_admits_bond_is_a_reason() {
    let mut bond = uniform(100.0);
    bond["start"] = json!("auto");
    let r = designed(&wall(
        json!([
            stratum("a", 0.0, Some(20.0), false),
            stratum("b", 5.0, Some(20.0), false)
        ]),
        bond,
        |_| {},
    ));
    let row = &r.rows[0];
    assert!(!row.feasible);
    assert_eq!(
        row.reasons,
        [
            RowReason::BulbWithoutAllowedStratum,
            RowReason::BondStartNoAllowedStratum
        ]
    );
    assert!(row.bond_length.is_finite());
}

#[test]
fn auto_is_ignored_by_a_horizontal_anchor() {
    let mut bond = uniform(100.0);
    bond["start"] = json!("auto");
    let r = designed(&wall(
        json!([
            stratum("a", 0.0, Some(20.0), false),
            stratum("b", 5.0, Some(100.0), true)
        ]),
        bond,
        |d| d["anchors"]["inclination"] = json!(0.0),
    ));
    // The head is in the stratum that does not admit bond and a horizontal anchor never leaves it.
    assert_eq!(r.rows[0].reasons, [RowReason::BulbWithoutAllowedStratum]);
}

// --- Weak strata and warnings -----------------------------------------------------------------------------------------------

#[test]
fn a_bulb_through_a_weak_stratum_warns_with_the_length_inside_it() {
    let r = designed(&wall(
        json!([
            stratum("relleno", 0.0, Some(100.0), false),
            stratum("arena", 6.0, Some(100.0), true)
        ]),
        uniform(100.0),
        |d| d["anchors"]["min_cover"] = json!(0.0),
    ));
    let row = &r.rows[0];
    // The bulb starts at z ≈ 4,9 m and crosses the contact at 6 m.
    assert_eq!(row.bulb.segments.len(), 2);
    let weak = &row.bulb.segments[0];
    assert!(!weak.bond_allowed && row.bulb.segments[1].bond_allowed);
    close(row.bulb.weak_length, weak.length, 0.0, "weak length");
    assert!(row.feasible, "un estrato débil solo avisa");
    assert_eq!(r.warnings.len(), 1);
    let w = &r.warnings[0];
    assert_eq!(w.code, WarningCode::BondInWeakStratum);
    assert_eq!(w.path, "anchors.rows[0]");
    assert_eq!(
        w.message,
        format!(
            "el bulbo pasa por relleno ({:.2} m de {:.2} m)",
            weak.length, row.bond_length
        )
    );
}

#[test]
fn the_weak_strata_are_listed_once_and_sorted() {
    let r = designed(&wall(
        json!([
            stratum("z limo", 0.0, Some(100.0), false),
            stratum("a arcilla", 3.5, Some(100.0), false),
            stratum("z limo", 5.0, Some(100.0), false),
            stratum("arena", 7.5, Some(100.0), true)
        ]),
        {
            let mut b = uniform(30.0);
            b["max_length"] = json!(80.0);
            b
        },
        |_| {},
    ));
    let w = &r.warnings[0];
    assert_eq!(w.code, WarningCode::BondInWeakStratum);
    assert!(
        w.message
            .starts_with("el bulbo pasa por a arcilla, z limo ("),
        "{}",
        w.message
    );
}

#[test]
fn a_bulb_with_no_allowed_stratum_is_infeasible_and_gives_no_weak_warning() {
    let r = designed(&wall(
        json!([stratum("relleno", 0.0, Some(100.0), false)]),
        uniform(100.0),
        |_| {},
    ));
    assert_eq!(r.rows[0].reasons, [RowReason::BulbWithoutAllowedStratum]);
    assert!(!r.rows[0].feasible);
    let codes: Vec<_> = r.warnings.iter().map(|w| w.code).collect();
    assert_eq!(codes, [WarningCode::RowNotFeasible]);
    assert_eq!(r.warnings[0].path, "anchors.rows[0]");
    assert!(
        r.warnings[0]
            .message
            .contains("bulb_without_allowed_stratum"),
        "{}",
        r.warnings[0].message
    );
}

#[test]
fn one_row_not_feasible_warning_per_row_in_order_with_its_reasons() {
    let r = designed(&wall(
        json!([stratum("arena", 0.0, Some(100.0), true)]),
        {
            let mut b = uniform(100.0);
            b["max_length"] = json!(5.0);
            b
        },
        |d| {
            d["anchors"]["rows"] = json!([{"depth": 2.0}, {"depth": 5.0}, {"depth": 8.0}]);
            // Horizontal anchors cannot lengthen their free length to reach the cover (MB-E4).
            d["anchors"]["inclination"] = json!(0.0);
            d["anchors"]["min_cover"] = json!(30.0);
        },
    ));
    let flags: Vec<bool> = r.rows.iter().map(|row| row.feasible).collect();
    assert_eq!(flags, [false, false, false]);
    // Row 1 breaks the maximum bond length and the cover; the others only the maximum (the cover is of row 1).
    assert_eq!(
        r.rows[0].reasons,
        [RowReason::BondExceedsMax, RowReason::CoverBelowMin]
    );
    assert_eq!(r.rows[1].reasons, [RowReason::BondExceedsMax]);
    let not_feasible: Vec<_> = r
        .warnings
        .iter()
        .filter(|w| w.code == WarningCode::RowNotFeasible)
        .map(|w| w.path.as_str())
        .collect();
    assert_eq!(
        not_feasible,
        ["anchors.rows[0]", "anchors.rows[1]", "anchors.rows[2]"]
    );
    assert!(
        r.warnings[0]
            .message
            .contains("bond_exceeds_max, cover_below_min"),
        "{}",
        r.warnings[0].message
    );
}

#[test]
fn a_feasible_design_has_no_warnings() {
    let r = designed(FHWA_V03);
    assert!(
        r.rows
            .iter()
            .all(|row| row.feasible && row.reasons.is_empty())
    );
    assert!(r.warnings.is_empty());
}
