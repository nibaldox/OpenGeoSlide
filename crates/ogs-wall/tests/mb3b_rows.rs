//! MB3-B, step 1: the free length, the margin χ, the minimum and the cover of the first row, and the neutrality of the
//! anchors of FHWA example 1 and S1 written as 0.3 against the 0.1 design (contract MB3 §B and MB3-E3; E0-b §4).
//!
//! The rows are read through `anchored::rows::design`, which gets the tributary and hinge loads of the anchors (A).

use ogs_wall::anchored::rows::{self, Designed};
use ogs_wall::anchored::{loads, pressure};
use ogs_wall::model::{AnchoredDocument, Document};
use ogs_wall::{design_json, parse};
use serde_json::{Value, json};

const FHWA_V01: &str = include_str!("data/fhwa_ejemplo_1.ogw.json");
const FHWA_V03: &str = include_str!("data/mb3a_fhwa_ejemplo_1.ogw.json");
const S1_V01: &str = include_str!("data/sintetico_s1.ogw.json");
const S1_V03: &str = include_str!("data/mb3b_s1.ogw.json");
const BASE: &str = include_str!("data/mb3a_base.ogw.json");

fn edit(base: &str, mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(base).expect("el ejemplo es JSON");
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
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

/// The rows of a document, with the loads of A.
fn designed(text: &str) -> Designed {
    let doc = document(text);
    let model = pressure::Model::from_document(&doc);
    let c = pressure::components(&model);
    let tributary = loads::tributary(&c.total, model.height, &model.rows);
    let hinge = loads::hinge(&c.total, model.height, &model.rows);
    rows::design(&doc, &tributary.anchors, &hinge.anchors).expect("las filas se diseñan")
}

fn close(a: f64, b: f64, tol: f64, what: &str) {
    let scale = a.abs().max(b.abs()).max(1.0);
    assert!(
        (a - b).abs() <= tol * scale,
        "{what}: {a:e} contra {b:e} (tol {tol:e})"
    );
}

// --- Neutrality (O-B1) ---------------------------------------------------------------------------------------------------

/// The anchors of a 0.1 report and of the 0.3 rows, with the same θ and s, to 1e-12 (relative).
fn assert_neutral(v01: &str, v03: &str) {
    let old: Value = serde_json::from_str(&design_json(v01).expect("0.1 se diseña")).unwrap();
    let new = designed(v03);
    let d = &old["design"];
    let list = |key: &str| -> Vec<f64> {
        d[key]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_f64().unwrap())
            .collect()
    };
    assert_eq!(new.rows.len(), 2);
    for (i, row) in new.rows.iter().enumerate() {
        close(
            row.design_load,
            list("design_load")[i],
            1e-12,
            &format!("design_load[{i}]"),
        );
        close(
            row.unbonded_length,
            list("unbonded_length")[i],
            1e-12,
            &format!("unbonded_length[{i}]"),
        );
        close(
            row.unbonded_geometric,
            list("unbonded_geometric")[i],
            1e-12,
            &format!("unbonded_geometric[{i}]"),
        );
        close(
            row.crossing_length,
            list("crossing_length")[i],
            1e-12,
            &format!("crossing_length[{i}]"),
        );
        close(
            row.bond_required,
            list("bond_required")[i],
            1e-12,
            &format!("bond_required[{i}]"),
        );
        close(
            row.bond_length,
            list("bond_length")[i],
            1e-12,
            &format!("bond_length[{i}]"),
        );
        close(
            row.anchor_length,
            list("anchor_length")[i],
            1e-12,
            &format!("anchor_length[{i}]"),
        );
        close(
            row.vertical_load,
            list("vertical_load")[i],
            1e-12,
            &format!("vertical_load[{i}]"),
        );
        close(
            f64::from(row.strands.expect("strand")),
            d["strands"][i].as_f64().unwrap(),
            0.0,
            &format!("strands[{i}]"),
        );
        assert!(row.feasible, "la fila {i} es viable en el 0.1 y en la 0.3");
    }
    close(
        new.rows[0].cover.expect("la fila 1 tiene recubrimiento"),
        d["cover"].as_f64().unwrap(),
        1e-12,
        "cover",
    );
    assert_eq!(new.rows[1].cover, None, "el recubrimiento es de la fila 1");
}

#[test]
fn fhwa_example_1_anchors_are_neutral_against_the_01_design() {
    assert_neutral(FHWA_V01, FHWA_V03);
}

#[test]
fn s1_anchors_are_neutral_against_the_01_design() {
    assert_neutral(S1_V01, S1_V03);
}

// --- Free length, χ, minimum and cover -----------------------------------------------------------------------------------

#[test]
fn the_free_length_is_the_crossing_of_the_plane_plus_the_margin() {
    // FHWA ex. 1: H = 10, φ′ = 33°, θ = 15°, χ = max(1,5; H/5) = 2.
    let r = designed(FHWA_V03);
    let alpha = (45.0_f64 + 33.0 / 2.0).to_radians();
    let theta = 15.0_f64.to_radians();
    for (i, z) in [2.5_f64, 6.25].iter().enumerate() {
        let crossing = (10.0 - z) * alpha.cos() / (alpha + theta).sin();
        let geometric = ((10.0 - z) * alpha.cos() + 2.0) / (alpha + theta).sin();
        close(r.rows[i].crossing_length, crossing, 1e-14, "crossing");
        close(r.rows[i].unbonded_geometric, geometric, 1e-14, "geometric");
        close(r.rows[i].margin, 2.0, 0.0, "margin");
        assert_eq!(r.rows[i].depth, *z);
    }
    // Row 2 (3,9 m < 4,5 m) is governed by the minimum; row 1 (7,3 m) by the geometry: its cover is already 4,5 m.
    assert_eq!(r.rows[1].unbonded_governs, rows::Governs::Minimum);
    assert_eq!(r.rows[0].unbonded_governs, rows::Governs::Geometry);
    // With a minimum of 1 m the geometry governs row 2 too.
    let geometry = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["unbonded"]["min_length"] = json!(1.0);
    }));
    assert_eq!(geometry.rows[1].unbonded_governs, rows::Governs::Geometry);
    close(
        geometry.rows[1].unbonded_length,
        geometry.rows[1].unbonded_geometric,
        0.0,
        "geometric length",
    );
}

#[test]
fn the_margin_is_auto_or_the_meters_of_the_document() {
    let r = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["unbonded"]["margin"] = json!(3.0);
    }));
    close(r.rows[0].margin, 3.0, 0.0, "margin");
    let short = designed(&edit(FHWA_V03, |d| {
        d["wall"]["height"] = json!(5.0);
        d["anchors"]["rows"] = json!([{"depth": 1.0}, {"depth": 3.0}]);
    }));
    // H/5 = 1 < 1,5.
    close(short.rows[0].margin, 1.5, 0.0, "margin");
}

#[test]
fn the_minimum_governs_a_short_free_length() {
    let r = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["unbonded"]["min_length"] = json!(20.0);
        d["anchors"]["min_cover"] = json!(0.0);
    }));
    for row in &r.rows {
        close(row.unbonded_length, 20.0, 0.0, "min length");
        assert_eq!(row.unbonded_governs, rows::Governs::Minimum);
        assert!(row.unbonded_geometric < 20.0);
    }
}

#[test]
fn the_cover_is_applied_to_the_first_row_only() {
    // A cover of 9 m on a head at 2,5 m (θ = 15°) lengthens row 1 only.
    let r = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["min_cover"] = json!(9.0);
    }));
    let sin = 15.0_f64.to_radians().sin();
    let first = &r.rows[0];
    close(
        first.cover.unwrap(),
        2.5 + (first.unbonded_length + first.bond_length / 2.0) * sin,
        1e-14,
        "cover",
    );
    assert!(first.cover.unwrap() >= 9.0 - 1e-9);
    assert_eq!(first.unbonded_governs, rows::Governs::Cover);
    assert!(first.feasible);
    // The second row keeps its length (the minimum), although its bulb centre is above 9 m, and the cover is not asked.
    let second = &r.rows[1];
    assert_eq!(second.unbonded_governs, rows::Governs::Minimum);
    assert!(second.bulb_center_depth < 9.0);
    assert_eq!(second.cover, None);
    assert!(second.feasible);
    close(second.unbonded_length, 4.5, 0.0, "free length of row 2");
}

#[test]
fn a_horizontal_anchor_cannot_fix_a_shallow_cover() {
    // MB-E4: with θ = 0 the head is the centre of the bulb; z₁ < c_mín is a reason, not an error.
    let r = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["inclination"] = json!(0.0);
        d["anchors"]["min_cover"] = json!(3.0);
    }));
    assert_eq!(r.rows[0].cover, Some(2.5));
    assert!(!r.rows[0].feasible);
    assert_eq!(r.rows[0].reasons, [rows::RowReason::CoverBelowMin]);
    assert!(r.rows[1].feasible);
    // Within the tolerance of 1e-9 it is fine.
    let ok = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["inclination"] = json!(0.0);
        d["anchors"]["min_cover"] = json!(2.5 + 1e-10);
    }));
    assert!(ok.rows[0].feasible);
}

#[test]
fn the_vertical_load_and_the_hinge_load_use_the_inclination() {
    let r = designed(BASE);
    // The base has θ = 20° and s = 2 in row 2.
    let doc = document(BASE);
    let model = pressure::Model::from_document(&doc);
    let c = pressure::components(&model);
    let t = loads::tributary(&c.total, model.height, &model.rows);
    let h = loads::hinge(&c.total, model.height, &model.rows);
    let th = 20.0_f64.to_radians();
    close(
        r.rows[1].design_load,
        t.anchors[1] * 2.0 / th.cos(),
        1e-15,
        "dl",
    );
    close(
        r.rows[1].vertical_load,
        r.rows[1].design_load * th.sin(),
        1e-15,
        "vertical",
    );
    close(
        r.rows[1].design_load_hinge,
        h.anchors[1] * 2.0 / th.cos(),
        1e-15,
        "hinge",
    );
    assert_eq!(r.rows[1].inclination, 20.0);
    assert_eq!(r.rows[1].spacing, 2.0);
    assert_eq!(r.rows[0].inclination, 15.0);
    assert_eq!(r.rows[0].spacing, 2.5);
}

#[test]
fn the_plane_phi_is_the_minimum_of_the_retained_strata_by_default() {
    // Base: φ′ = 30° over 4 m and 34° under it.
    let by_default = designed(BASE);
    close(by_default.rows[0].bulb.plane_phi, 30.0, 0.0, "min");
    let toe = designed(&edit(BASE, |d| {
        d["anchors"]["plane_phi"] = json!("toe");
    }));
    close(toe.rows[0].bulb.plane_phi, 34.0, 0.0, "toe");
    let number = designed(&edit(BASE, |d| {
        d["anchors"]["plane_phi"] = json!(36.5);
    }));
    close(number.rows[0].bulb.plane_phi, 36.5, 0.0, "number");
    // A larger φ′ gives a steeper plane and a shorter free length (D-MB3-7: «min» is the conservative one).
    assert!(toe.rows[0].unbonded_geometric < by_default.rows[0].unbonded_geometric);
    // A stratum that starts under the seal is not retained: it does not enter «min» and it is not «toe».
    let below = designed(&edit(BASE, |d| {
        d["ground"]["strata"][1]["top_depth"] = json!(10.0);
        d["ground"]["strata"][1]["friction_angle"] = json!(20.0);
        d["ground"]["water"] = json!("none");
    }));
    close(below.rows[0].bulb.plane_phi, 30.0, 0.0, "retained only");
    let below_toe = designed(&edit(BASE, |d| {
        d["ground"]["strata"][1]["top_depth"] = json!(10.0);
        d["ground"]["strata"][1]["friction_angle"] = json!(20.0);
        d["ground"]["water"] = json!("none");
        d["anchors"]["plane_phi"] = json!("toe");
    }));
    close(below_toe.rows[0].bulb.plane_phi, 30.0, 0.0, "toe retained");
}

#[test]
fn without_plane_phi_the_default_is_the_minimum() {
    // D-MB3-7: absent means «min»; the base writes it, so it is removed here.
    let absent = |mutate: fn(&mut Value)| {
        designed(&edit(BASE, |d| {
            d["anchors"].as_object_mut().unwrap().remove("plane_phi");
            mutate(d);
        }))
    };
    let r = absent(|_| {});
    close(r.rows[0].bulb.plane_phi, 30.0, 0.0, "default");
    let explicit = designed(BASE);
    for (a, b) in r.rows.iter().zip(&explicit.rows) {
        assert_eq!(a.unbonded_length, b.unbonded_length);
    }
    // With the smaller φ′ under the seal the default is that one, not the stratum of the toe.
    let under = absent(|d| {
        d["ground"]["strata"][1]["friction_angle"] = json!(22.0);
        d["ground"]["water"] = json!("none");
    });
    close(
        under.rows[0].bulb.plane_phi,
        22.0,
        0.0,
        "default under the first stratum",
    );
}

#[test]
fn the_plane_angle_is_45_plus_half_phi() {
    // With φ′ = 30°: α = 60°, and the crossing of a head at z with θ = 0 is (H − z)·cos α / sin α.
    let r = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["inclination"] = json!(0.0);
        d["anchors"]["plane_phi"] = json!(30.0);
        d["anchors"]["min_cover"] = json!(0.0);
    }));
    let alpha = 60.0_f64.to_radians();
    close(
        r.rows[0].crossing_length,
        7.5 * alpha.cos() / alpha.sin(),
        1e-14,
        "crossing θ = 0",
    );
}

// --- Strands, the tendon and the bond with a uniform transfer -----------------------------------------------------------------

#[test]
fn the_strands_are_the_load_over_the_0_6_smts_rounded_up() {
    let r = designed(FHWA_V03);
    for row in &r.rows {
        let n = (row.design_load / (0.6 * 260.7) - 1e-12).ceil();
        assert_eq!(f64::from(row.strands.unwrap()), n);
    }
    let bar = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["tendon"] = json!({"type": "bar"});
    }));
    assert!(bar.rows.iter().all(|row| row.strands.is_none()));
    // The bar has a shorter default minimum free length (3,0 m, as in the 0.1).
    let bar_min = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["tendon"] = json!({"type": "bar"});
        d["anchors"]["unbonded"] = json!({"margin": 0.1});
        d["anchors"]["min_cover"] = json!(0.0);
    }));
    close(bar_min.rows[1].unbonded_length, 3.0, 0.0, "bar minimum");
}

#[test]
fn the_uniform_bond_is_dl_fs_over_q_rounded_to_the_step() {
    let r = designed(FHWA_V03);
    for row in &r.rows {
        let required = row.design_load * 2.0 / 100.0;
        close(row.bond_required, required, 1e-14, "required");
        let rounded = ((required / 0.5) - 1e-9).ceil() * 0.5;
        close(row.bond_length, rounded.max(4.5), 1e-14, "adopted");
        close(
            row.anchor_length,
            row.unbonded_length + row.bond_length,
            1e-14,
            "anchor",
        );
    }
}

#[test]
fn table_6_gives_the_uniform_transfer() {
    // Sand, dense: 190 kN/m (the 0.1 reads the same table).
    let table = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["bond"]["ultimate_transfer"] =
            json!({"table": "fhwa_table_6", "soil": "sand", "density": "dense"});
    }));
    let number = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["bond"]["ultimate_transfer"] = json!(190.0);
    }));
    for (a, b) in table.rows.iter().zip(&number.rows) {
        assert_eq!(a.bond_required, b.bond_required);
        assert_eq!(a.bond_length, b.bond_length);
    }
}

#[test]
fn the_minimum_bond_length_and_the_maximum_that_makes_a_row_infeasible() {
    let r = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["bond"]["ultimate_transfer"] = json!(10_000.0);
    }));
    for row in &r.rows {
        close(row.bond_length, 4.5, 0.0, "minimum");
    }
    // 20 kN/m: the bond passes 12 m: infeasible, not an error of the document.
    let weak = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["bond"]["ultimate_transfer"] = json!(20.0);
    }));
    for row in &weak.rows {
        assert!(row.bond_length > 12.0);
        assert!(!row.feasible);
        assert!(row.reasons.contains(&rows::RowReason::BondExceedsMax));
    }
}

#[test]
fn a_row_can_override_the_common_anchor_data() {
    let r = designed(&edit(FHWA_V03, |d| {
        d["anchors"]["rows"][1]["bond"] = json!({"ultimate_transfer": 200.0});
        d["anchors"]["rows"][1]["unbonded"] = json!({"min_length": 30.0});
    }));
    close(
        r.rows[1].bond_required,
        r.rows[1].design_load * 2.0 / 200.0,
        1e-14,
        "row bond",
    );
    close(r.rows[1].unbonded_length, 30.0, 0.0, "row minimum");
    // Row 1 keeps the common values.
    close(
        r.rows[0].bond_required,
        r.rows[0].design_load * 2.0 / 100.0,
        1e-14,
        "common bond",
    );
}

#[test]
fn the_tip_and_the_centre_of_the_bulb_follow_the_geometry() {
    let r = designed(FHWA_V03);
    let th = 15.0_f64.to_radians();
    for row in &r.rows {
        close(row.x_tip, row.anchor_length * th.cos(), 1e-14, "x_tip");
        close(
            row.bulb_center_depth,
            row.depth + (row.unbonded_length + row.bond_length / 2.0) * th.sin(),
            1e-14,
            "centre",
        );
        close(
            row.bulb.z_start,
            row.depth + row.unbonded_length * th.sin(),
            1e-14,
            "z_start",
        );
        close(
            row.bulb.z_end,
            row.depth + row.anchor_length * th.sin(),
            1e-14,
            "z_end",
        );
    }
}

// --- The segments of the bulb by stratum -----------------------------------------------------------------------------------

#[test]
fn the_segments_cut_the_bulb_at_the_contacts() {
    // Base: contact at 4 m. The row at 2 m with θ = 15° has its bulb deeper than 4 m only when it is long enough.
    let r = designed(&edit(BASE, |d| {
        d["anchors"]["inclination"] = json!(45.0);
        d["anchors"]["rows"] = json!([{"depth": 1.0}]);
        d["anchors"]["plane_phi"] = json!(49.0);
        d["anchors"]["bond"]["min_length"] = json!(8.0);
        d["anchors"]["unbonded"] = json!({"min_length": 1.0, "margin": 0.1});
        d["anchors"]["min_cover"] = json!(0.0);
    }));
    let row = &r.rows[0];
    let sin = 45.0_f64.to_radians().sin();
    assert!(row.bulb.z_start < 4.0 && row.bulb.z_end > 4.0);
    assert_eq!(row.bulb.segments.len(), 2);
    let (a, b) = (&row.bulb.segments[0], &row.bulb.segments[1]);
    assert_eq!((a.index, b.index), (0, 1));
    assert_eq!(
        (a.stratum.as_str(), b.stratum.as_str()),
        ("relleno", "arena")
    );
    close(a.z0, row.bulb.z_start, 1e-15, "a.z0");
    close(a.z1, 4.0, 0.0, "a.z1");
    close(b.z0, 4.0, 0.0, "b.z0");
    close(b.z1, row.bulb.z_end, 1e-15, "b.z1");
    close(a.length, (a.z1 - a.z0) / sin, 1e-15, "a.length");
    close(
        a.length + b.length,
        row.bond_length,
        1e-13,
        "the segments add up to the bulb",
    );
    assert_eq!((a.q_u, b.q_u), (None, Some(120.0)));
    assert!(a.bond_allowed && b.bond_allowed);
}

#[test]
fn a_horizontal_bulb_is_one_segment_in_the_stratum_of_the_head() {
    let r = designed(&edit(BASE, |d| {
        d["anchors"]["inclination"] = json!(0.0);
        d["anchors"]["rows"][1]["inclination"] = json!(0.0);
        d["anchors"]["min_cover"] = json!(0.0);
    }));
    // Row 1 (z = 2 m, relleno), row 2 (5 m, arena) and row 3 (8 m, arena).
    let names = ["relleno", "arena", "arena"];
    for (row, name) in r.rows.iter().zip(names) {
        assert_eq!(row.bulb.segments.len(), 1);
        let s = &row.bulb.segments[0];
        assert_eq!(s.stratum, name);
        assert_eq!((s.z0, s.z1), (row.depth, row.depth));
        close(s.length, row.bond_length, 0.0, "length");
        close(row.bulb.z_start, row.depth, 0.0, "z_start");
        close(row.bulb.z_end, row.depth, 0.0, "z_end");
        close(row.x_tip, row.anchor_length, 0.0, "x_tip");
        close(row.bulb_center_depth, row.depth, 0.0, "centre");
    }
}

#[test]
fn a_horizontal_head_just_over_a_contact_stays_in_its_stratum() {
    // The head is at 2 m and the contact at 2,5 m: the bulb is in the stratum of the head, not in the one below.
    let r = designed(&edit(BASE, |d| {
        d["ground"]["strata"][1]["top_depth"] = json!(2.5);
        d["ground"]["water"] = json!("none");
        d["anchors"]["inclination"] = json!(0.0);
        d["anchors"]["rows"] = json!([{"depth": 2.0}]);
        d["anchors"]["min_cover"] = json!(0.0);
    }));
    assert_eq!(r.rows[0].bulb.segments[0].stratum, "relleno");
    assert_eq!(r.rows[0].bulb.segments[0].index, 0);
}

#[test]
fn a_stratum_name_defaults_to_its_position() {
    let r = designed(&edit(FHWA_V03, |d| {
        d["ground"]["strata"][0]
            .as_object_mut()
            .unwrap()
            .remove("name");
    }));
    assert_eq!(r.rows[0].bulb.segments[0].stratum, "estrato 1");
}
