//! MB3-A, O-A4: invariants of the report of `anchored_wall`, to 1e-9 (contract MB3 §5).
//!
//! They hold for every document of the prototype fixture (53 documents with 1 to 4 strata, every kind of water, 1 to 4 rows
//! and the three kinds of coefficient) and for the base document of the tests:
//!
//! - `Σ tributary.anchors + tributary.seal = total_resultant = Σ hinge.anchors + hinge.seal`;
//! - `resultants.total` is the sum of the components and `∫ total_diagram`;
//! - `apparent_resultant = 1,3·rankine_resultant` and `∫ earth = apparent_resultant`;
//! - with the excavation dewatered (`z_e = H`), lowering `z_w` (a smaller depth, a higher water table) increases
//!   `resultants.water` and `total_resultant`;
//! - `"k0"` gives a `resultants.surcharge` greater than or equal to `"ka"`.

use serde_json::{Value, json};
use std::path::PathBuf;

const BASE: &str = include_str!("data/mb3a_base.ogw.json");
const TOLERANCE: f64 = 1e-9;

fn fixture_documents() -> Vec<Value> {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/data/mb3_proto_fixture.json");
    let fx: Value =
        serde_json::from_str(&std::fs::read_to_string(path).expect("el fixture existe"))
            .expect("es JSON");
    fx["cases"]
        .as_array()
        .expect("cases")
        .iter()
        .map(|c| c["input"].clone())
        .collect()
}

fn base() -> Value {
    serde_json::from_str(BASE).expect("el documento base es JSON")
}

fn report(doc: &Value) -> Value {
    let text = serde_json::to_string(doc).expect("un Value se serializa");
    let out =
        ogs_wall::design_json(&text).unwrap_or_else(|e| panic!("el documento se diseña: {e}"));
    serde_json::from_str(&out).expect("el informe es JSON")
}

fn num(value: &Value) -> f64 {
    value.as_f64().expect("un número")
}

fn sum(value: &Value) -> f64 {
    value.as_array().expect("un arreglo").iter().map(num).sum()
}

fn close(name: &str, a: f64, b: f64) {
    assert!(
        (a - b).abs() <= TOLERANCE * a.abs().max(b.abs()).max(1.0),
        "{name}: {a} ≠ {b}"
    );
}

/// `∫ p dz` of a diagram of pieces `[z0, p0, z1, p1]`.
fn integral(diagram: &Value) -> f64 {
    diagram
        .as_array()
        .expect("un diagrama")
        .iter()
        .map(|p| 0.5 * (num(&p[1]) + num(&p[3])) * (num(&p[2]) - num(&p[0])))
        .sum()
}

fn documents() -> Vec<(String, Value)> {
    let mut docs: Vec<(String, Value)> = fixture_documents()
        .into_iter()
        .map(|d| (d["meta"]["id"].as_str().unwrap().to_string(), d))
        .collect();
    docs.push(("base".to_string(), base()));
    docs
}

#[test]
fn the_loads_add_up_to_the_total_resultant() {
    for (id, doc) in documents() {
        let r = report(&doc);
        let l = &r["loads"];
        let total = num(&l["total_resultant"]);
        close(
            &format!("{id}: tributarias"),
            sum(&l["tributary"]["anchors"]) + num(&l["tributary"]["seal"]),
            total,
        );
        close(
            &format!("{id}: rótula"),
            sum(&l["hinge"]["anchors"]) + num(&l["hinge"]["seal"]),
            total,
        );
        close(
            &format!("{id}: ∫ total_diagram"),
            integral(&r["pressure"]["total_diagram"]),
            total,
        );
    }
}

#[test]
fn the_resultants_add_up_and_match_the_diagrams() {
    for (id, doc) in documents() {
        let r = report(&doc);
        let p = &r["pressure"];
        let res = &p["resultants"];
        let parts = num(&res["earth"]) + num(&res["surcharge"]) + num(&res["water"]);
        close(
            &format!("{id}: total = componentes"),
            num(&res["total"]),
            parts,
        );
        close(
            &format!("{id}: total = total_resultant"),
            num(&res["total"]),
            num(&r["loads"]["total_resultant"]),
        );
        close(
            &format!("{id}: ∫ earth"),
            integral(&p["components"]["earth"]),
            num(&res["earth"]),
        );
        close(
            &format!("{id}: ∫ surcharge"),
            integral(&p["components"]["surcharge"]),
            num(&res["surcharge"]),
        );
        close(
            &format!("{id}: ∫ water"),
            integral(&p["components"]["water"]),
            num(&res["water"]),
        );
        close(
            &format!("{id}: ∫ total_diagram"),
            integral(&p["total_diagram"]),
            num(&res["total"]),
        );
    }
}

#[test]
fn the_envelope_is_1_3_times_the_rankine_resultant() {
    for (id, doc) in documents() {
        let p = &report(&doc)["pressure"];
        close(
            &format!("{id}: P_ap = 1,3·ΣP_R"),
            num(&p["apparent_resultant"]),
            1.3 * num(&p["rankine_resultant"]),
        );
        close(
            &format!("{id}: ΣP_R,i = P_R"),
            sum(&p["rankine_resultant_by_stratum"]),
            num(&p["rankine_resultant"]),
        );
        close(
            &format!("{id}: ∫ earth = P_ap"),
            integral(&p["components"]["earth"]),
            num(&p["apparent_resultant"]),
        );
        // The Rankine diagram integrates to the Rankine resultant.
        close(
            &format!("{id}: ∫ rankine_diagram = P_R"),
            integral(&p["rankine_diagram"]),
            num(&p["rankine_resultant"]),
        );
    }
}

#[test]
fn with_the_excavation_dewatered_a_higher_water_table_pushes_more() {
    // H = 10 m; the water table goes from 9 m up to the surface in steps of 1 m, with z_e = H.
    let mut previous: Option<(f64, f64, f64)> = None;
    for zw in (0..=9).rev().map(f64::from) {
        let mut doc = base();
        doc["ground"]["water"] = json!({"table_depth": zw});
        let r = report(&doc);
        let water = num(&r["pressure"]["resultants"]["water"]);
        let total = num(&r["loads"]["total_resultant"]);
        // ½·γw·(H − z_w)²
        close(
            &format!("agua con z_w = {zw}"),
            water,
            0.5 * 9.81 * (10.0 - zw) * (10.0 - zw),
        );
        if let Some((pz, pw, pt)) = previous {
            assert!(water > pw, "el agua no aumenta al bajar z_w de {pz} a {zw}");
            assert!(
                total > pt,
                "la resultante total no aumenta al bajar z_w de {pz} a {zw}"
            );
        }
        previous = Some((zw, water, total));
    }
}

#[test]
fn k0_gives_at_least_the_surcharge_of_ka() {
    for (id, doc) in documents() {
        if doc["ground"]
            .get("surcharge")
            .is_none_or(|s| num(&s["pressure"]) == 0.0)
        {
            continue;
        }
        let with = |coefficient: &str| {
            let mut d = doc.clone();
            d["ground"]["surcharge"]["coefficient"] = json!(coefficient);
            num(&report(&d)["pressure"]["resultants"]["surcharge"])
        };
        let (ka, k0) = (with("ka"), with("k0"));
        assert!(k0 >= ka * (1.0 - TOLERANCE), "{id}: K₀ {k0} < K_A {ka}");
        // And it is a surcharge: positive when there is pressure over a stratum above the seal.
        assert!(ka > 0.0, "{id}: la sobrecarga de K_A es 0");
    }
}

#[test]
fn the_water_never_changes_the_envelope_below_the_water_level_of_the_excavation() {
    // The excavation level only moves the net water: the earth component does not depend on it.
    let mut a = base();
    let mut b = base();
    a["ground"]["water"] = json!({"table_depth": 3.0, "excavation_depth": 5.0});
    b["ground"]["water"] = json!({"table_depth": 3.0, "excavation_depth": 9.0});
    let (ra, rb) = (report(&a), report(&b));
    assert_eq!(
        ra["pressure"]["components"]["earth"],
        rb["pressure"]["components"]["earth"]
    );
    assert_eq!(
        ra["pressure"]["components"]["surcharge"],
        rb["pressure"]["components"]["surcharge"]
    );
    // A deeper level of the water in the excavation means more net water.
    assert!(
        num(&rb["pressure"]["resultants"]["water"]) > num(&ra["pressure"]["resultants"]["water"])
    );
}
