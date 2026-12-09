//! MB3-BF, H-B-01 (MB3-E5): the free length of row 1 is the *smallest* `L_f ≥ a` whose bulb centre reaches `min_cover`
//! (`cover_min` of `verification/wall/prototypes/mb3_proto.py`), also when the bulb enters a stratum of another transfer.
//!
//! Every expected number was computed with the prototype. The old loop ("`L_f` only grows") stayed above the minimum when
//! the bulb of row 1 went down into a weaker stratum: its `L_b` grew, the centre already passed `min_cover` and `L_f` was
//! left with the excess (bs-140: 6,25 m).

use ogs_wall::anchored::rows::{self, Designed, Governs};
use ogs_wall::anchored::{loads, pressure};
use ogs_wall::model::{AnchoredDocument, Document};
use ogs_wall::parse;
use serde_json::{Value, json};

const BS140: &str = include_str!("data/mb3bf_bs140.ogw.json");
const BASE: &str = include_str!("data/mb3a_base.ogw.json");

fn edit(base: &str, mutate: impl FnOnce(&mut Value)) -> String {
    let mut doc: Value = serde_json::from_str(base).expect("el ejemplo es JSON");
    mutate(&mut doc);
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

fn designed(text: &str) -> Designed {
    let doc: AnchoredDocument = match parse(text).expect("el documento se lee") {
        Document::AnchoredWall(doc) => {
            doc.validate().expect("el documento es válido");
            doc
        }
        _ => panic!("se esperaba un anchored_wall"),
    };
    let model = pressure::Model::from_document(&doc);
    let c = pressure::components(&model);
    let tributary = loads::tributary(&c.total, model.height, &model.rows);
    let hinge = loads::hinge(&c.total, model.height, &model.rows);
    rows::design(&doc, &tributary.anchors, &hinge.anchors).expect("las filas se diseñan")
}

/// The base of A with two strata (`top`, `q` kN/m each) and `by_stratum`: row 1 at 2 m, row 2 at 7 m, θ = 10°.
fn two_strata(upper: f64, lower: f64, contact: f64, step: f64, cover: f64) -> String {
    edit(BASE, |d| {
        d["ground"]["water"] = json!("none");
        let stratum = |name: &str, top: f64, q: f64| {
            json!({"name": name, "top_depth": top, "unit_weight": 18.0, "unit_weight_sat": 20.0,
                   "friction_angle": 32.0, "cohesion": 0.0, "bond_ultimate_transfer": q})
        };
        d["ground"]["strata"] = json!([stratum("a", 0.0, upper), stratum("b", contact, lower)]);
        d["anchors"]["rows"] = json!([{"depth": 2.0}, {"depth": 7.0}]);
        d["anchors"]["inclination"] = json!(10.0);
        d["anchors"]["bond"] = json!({"by_stratum": true, "factor_of_safety": 2.0, "min_length": 4.5,
                                      "max_length": 80.0, "length_step": step});
        d["anchors"]["min_cover"] = json!(cover);
        d["anchors"]["plane_phi"] = json!(30.0);
    })
}

fn close(a: f64, b: f64, what: &str) {
    assert!((a - b).abs() <= 1e-9, "{what}: {a:e} contra {b:e}");
}

#[test]
fn bs_140_gets_the_smallest_free_length_that_reaches_the_cover() {
    // Strong stratum on top (e3, 219,65 kN/m), a weaker one under it (e4, 65,78 kN/m): the old loop gave 63,5976 m and a
    // cover of 8,5447 m.
    let r = designed(BS140);
    let row = &r.rows[0];
    assert_eq!(row.unbonded_governs, Governs::Cover);
    close(row.cover.unwrap(), 8.0, "cover = min_cover");
    close(row.unbonded_length, 57.347_640_316_899_3, "unbonded_length");
    close(row.anchor_length, 74.347_640_316_899_3, "anchor_length");
    close(row.bond_length, 17.0, "bond_length");
    assert!(row.feasible);
}

#[test]
fn a_bulb_that_goes_down_into_a_weaker_stratum_does_not_leave_excess_free_length() {
    // Strong above the contact at 5 m, weak under it (250 and 60 kN/m): the candidate in the strong stratum is too
    // short, the one in the weak stratum has the longer `L_b` (15,5 m). The old loop gave 32,3026 m.
    let r = designed(&two_strata(250.0, 60.0, 5.0, 0.5, 8.0));
    let row = &r.rows[0];
    assert_eq!(row.unbonded_governs, Governs::Cover);
    close(row.cover.unwrap(), 8.0, "cover = min_cover");
    close(row.unbonded_length, 26.802_622_898_861_8, "unbonded_length");
    close(row.bond_length, 15.5, "bond_length");
    assert!(row.unbonded_length < 30.0, "el bucle anterior daba 32,30 m");
    // The second row keeps its minimum: the cover is asked of row 1 only.
    close(r.rows[1].unbonded_length, 4.5, "row 2");
}

#[test]
fn a_bulb_that_goes_down_into_a_stronger_stratum_gets_the_same_minimum() {
    // The inverse: weak above (60), strong under (250): `L_b` goes down with `L_f` and the exact candidate falls short.
    let r = designed(&two_strata(60.0, 250.0, 5.0, 0.5, 8.0));
    let row = &r.rows[0];
    assert_eq!(row.unbonded_governs, Governs::Cover);
    close(row.cover.unwrap(), 8.0, "cover = min_cover");
    close(row.unbonded_length, 32.302_622_898_861_8, "unbonded_length");
    close(row.bond_length, 4.5, "bond_length");
}

#[test]
fn the_rounding_of_the_bond_length_makes_g_jump_and_the_cover_may_exceed_the_minimum() {
    // With `length_step` 0,5 the bulb centre `L_f + L_b/2` jumps when `L_b` goes to the next step: the minimum `L_f` has a
    // cover of 6,0035 m (not 6,0000) and the old loop gave 20,7851 m instead of 19,3055 m.
    let r = designed(&two_strata(250.0, 60.0, 5.8, 0.5, 6.0));
    let row = &r.rows[0];
    assert_eq!(row.unbonded_governs, Governs::Cover);
    close(row.unbonded_length, 19.305_498_493_713_4, "unbonded_length");
    close(row.cover.unwrap(), 6.003_545_298_635_9, "cover");
    close(row.bond_length, 7.5, "bond_length");
    assert!(row.cover.unwrap() >= 6.0);
    assert!(row.unbonded_length < 20.0);
}
