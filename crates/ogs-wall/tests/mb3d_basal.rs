//! MB3-D1, step 2: the `basal` block of the report (contract MB3-E6 D-2): the three methods in total stresses, `c_u`
//! averaged over the mechanism, `S = ∫ c_u dz` over `[0, H]`, `Ns`, the stiff stratum and the terms of each method.
//!
//! The documents are the ones of `verification/wall/prototypes/test_mb3_basal_proto.py`, written again here; the
//! arithmetic is the one of `mb3_basal_proto.py` (the fixture `mb3_proto_fixture_basal.json` compares both).

use serde_json::{Value, json};

// The exact conversions of the books (the ones of E0-a): ft → m, pcf → kN/m³, psf → kPa.
const FT: f64 = 0.3048;
const PCF: f64 = 0.1570874638;
const PSF: f64 = 0.04788025898;

fn clay(top: f64, gamma: f64, cu: f64, sat: Option<f64>) -> Value {
    json!({
        "name": "arcilla", "top_depth": top, "unit_weight": gamma, "unit_weight_sat": sat.unwrap_or(gamma),
        "friction_angle": 25.0, "cohesion": 0.0, "undrained_strength": cu
    })
}

fn sand(top: f64) -> Value {
    json!({
        "name": "arena", "top_depth": top, "unit_weight": 18.0, "unit_weight_sat": 18.0,
        "friction_angle": 32.0, "cohesion": 0.0
    })
}

fn document(h: f64, strata: Vec<Value>, basal: Value, q: f64, water: Value) -> Value {
    let surcharge = if q > 0.0 {
        json!({"pressure": q, "coefficient": "ka"})
    } else {
        json!({"pressure": 0.0})
    };
    json!({
        "format": "opengeoslide-wall", "version": "0.3", "units": "SI",
        "meta": {"id": "basal-prueba", "title": "basal-prueba"},
        "wall": {"type": "anchored_wall", "construction": "sheet_pile", "height": h},
        "ground": {"strata": strata, "water": water, "surcharge": surcharge},
        "anchors": {
            "rows": [{"depth": 1.0}], "inclination": 15.0, "spacing": 2.5,
            "tendon": {"type": "strand", "strand_smts": 260.7},
            "bond": {"ultimate_transfer": 100.0, "factor_of_safety": 2.0, "min_length": 4.5, "max_length": 12.0, "length_step": 0.5},
            "unbonded": {"min_length": 4.5, "margin": "auto"}, "min_cover": 4.5
        },
        "basal": basal
    })
}

/// Das ex. 10.3: B = 3 m, L = 20 m, H = 5,5 m, T = 1,5 m, γ = 17 kN/m³, c = 30 kPa, q = 0.
fn das_103() -> Value {
    document(
        5.5,
        vec![clay(0.0, 17.0, 30.0, None)],
        json!({"method": "das_chang", "width": 3.0, "length": 20.0, "firm_depth": 7.0, "condition": "temporary"}),
        0.0,
        json!("none"),
    )
}

/// Caltrans ex. 10-2: H = 30 ft, B = 15 ft, q = 300 psf, c = 500 psf, γ = 120 pcf, Nc = 7,6.
fn caltrans_102() -> Value {
    document(
        30.0 * FT,
        vec![clay(0.0, 120.0 * PCF, 500.0 * PSF, None)],
        json!({"method": "terzaghi", "width": 15.0 * FT, "nc": 7.6, "condition": "temporary"}),
        300.0 * PSF,
        json!("none"),
    )
}

/// USS p. 116: H = 38 ft, B = 50 ft, γ = 115 pcf, γ′ = 53 pcf, water table at 10 ft, q = 300 psf, c = 1000 psf, Nc = 6.
/// `equal` puts the water of the excavated side at the level of the table (the book's convention).
fn uss_p116(equal: bool) -> Value {
    let gw = 62.5 * PCF;
    let mut water = json!({"table_depth": 10.0 * FT, "unit_weight": gw});
    if equal {
        water["excavation_depth"] = json!(10.0 * FT);
    }
    document(
        38.0 * FT,
        vec![clay(0.0, 115.0 * PCF, 1000.0 * PSF, Some(53.0 * PCF + gw))],
        json!({"method": "bjerrum_eide", "width": 50.0 * FT, "nc": 6.0, "condition": "temporary"}),
        300.0 * PSF,
        water,
    )
}

fn report(doc: &Value) -> Value {
    let text = serde_json::to_string(doc).expect("un Value siempre se serializa");
    let out =
        ogs_wall::design_json(&text).unwrap_or_else(|e| panic!("el documento se diseña: {e}"));
    serde_json::from_str(&out).expect("el informe es JSON")
}

fn basal(doc: &Value) -> Value {
    let r = report(doc);
    assert!(r.get("basal").is_some(), "el informe trae el bloque basal");
    r["basal"].clone()
}

fn close(value: &Value, expected: f64, tolerance: f64, what: &str) {
    let v = value
        .as_f64()
        .unwrap_or_else(|| panic!("{what}: no es un número: {value}"));
    assert!(
        (v - expected).abs() <= tolerance,
        "{what}: {v}, se esperaba {expected} ± {tolerance}"
    );
}

fn fs(doc: &Value) -> f64 {
    basal(doc)["fs"].as_f64().expect("fs es un número")
}

// --- Das-Chang ------------------------------------------------------------------------------------------------------

#[test]
fn das_example_10_3_reproduces_2_86() {
    let b = basal(&das_103());
    assert_eq!(b["method"], "das_chang");
    close(&b["fs"], 2.86, 0.005, "fs (libro)");
    close(&b["fs"], 2.8607, 1e-4, "fs (recálculo de E0-a)");
    let t = &b["terms"];
    let r2 = 2.0_f64.sqrt();
    close(&t["b_prime"], 1.5, 1e-12, "b_prime");
    close(&t["b_double_prime"], r2 * 1.5, 1e-12, "b_double_prime");
    close(
        &t["shape_factor"],
        1.0 + 0.2 * r2 * 1.5 / 20.0,
        1e-12,
        "shape_factor",
    );
    close(
        &t["bearing"],
        5.14 * 30.0 * (1.0 + 0.2 * r2 * 1.5 / 20.0),
        1e-9,
        "bearing",
    );
    close(&t["shear"], 30.0 * 5.5 / 1.5, 1e-9, "shear");
    close(&t["denominator"], 17.0 * 5.5, 1e-9, "denominator");
    close(
        &t["numerator"],
        5.14 * 30.0 * (1.0 + 0.2 * r2 * 1.5 / 20.0) + 30.0 * 5.5 / 1.5,
        1e-9,
        "numerator",
    );
    assert_eq!(b["firm"]["governs"], json!(true));
    close(&b["firm"]["t"], 1.5, 1e-12, "firm.t");
    close(&b["sigma_v"], 93.5, 1e-9, "sigma_v");
    close(&b["mechanism_depth"], 1.5, 1e-12, "mechanism_depth");
    close(&b["c_base"], 30.0, 1e-12, "c_base");
    close(&b["shear_resultant"], 165.0, 1e-9, "shear_resultant");
    close(&b["ns"], 93.5 / 30.0, 1e-12, "ns");
    close(
        &b["ns_with_surcharge"],
        93.5 / 30.0,
        1e-12,
        "ns_with_surcharge",
    );
    close(&b["surcharge"], 0.0, 0.0, "surcharge");
    assert_eq!(b["condition"], "temporary");
    close(&b["fs_min"], 1.5, 0.0, "fs_min");
    assert_eq!(b["ok"], json!(true));
}

#[test]
fn das_without_a_stiff_stratum_uses_b_over_root_2_and_the_infinite_strip() {
    let mut d = das_103();
    d["basal"].as_object_mut().unwrap().remove("firm_depth");
    let b = basal(&d);
    close(
        &b["terms"]["b_prime"],
        3.0 / 2.0_f64.sqrt(),
        1e-12,
        "b_prime",
    );
    assert!(b["firm"]["t"].is_null());
    assert_eq!(b["firm"]["governs"], json!(false));
    // T ≥ B/√2 gives the same as no stiff stratum.
    let mut far = das_103();
    far["basal"]["firm_depth"] = json!(5.5 + 2.5);
    close(
        &basal(&far)["fs"],
        b["fs"].as_f64().unwrap(),
        1e-12,
        "fs con T ≥ B/√2",
    );
    assert_eq!(basal(&far)["firm"]["governs"], json!(false));
    // Without `length` the shape factor is 1.
    d["basal"].as_object_mut().unwrap().remove("length");
    let strip = basal(&d);
    assert_eq!(strip["terms"]["shape_factor"], json!(1.0));
}

#[test]
fn das_adds_the_surcharge_to_the_denominator_only() {
    let base = fs(&das_103());
    let mut d = das_103();
    d["ground"]["surcharge"] = json!({"pressure": 150.0, "coefficient": "ka"});
    let b = basal(&d);
    close(
        &b["terms"]["denominator"],
        17.0 * 5.5 + 150.0,
        1e-9,
        "denominator",
    );
    close(&b["fs"], base * 93.5 / (93.5 + 150.0), 1e-12, "fs");
    close(&b["surcharge"], 150.0, 0.0, "surcharge");
    close(
        &b["ns_with_surcharge"],
        (93.5 + 150.0) / 30.0,
        1e-12,
        "ns con q",
    );
}

#[test]
fn a_stratum_split_in_three_gives_the_same_fs() {
    let split = document(
        5.5,
        vec![
            clay(0.0, 17.0, 30.0, None),
            clay(2.0, 17.0, 30.0, None),
            clay(6.0, 17.0, 30.0, None),
        ],
        das_103()["basal"].clone(),
        0.0,
        json!("none"),
    );
    close(&basal(&split)["fs"], fs(&das_103()), 1e-12, "fs");
}

#[test]
fn cu_is_averaged_over_the_mechanism_and_the_sand_adds_no_cohesion() {
    // Sand 0-2 m (no c_u), soft clay (20 kPa) to 6,5 m and stiff clay (40 kPa) below. The mechanism is B′ = T = 1,5 m under
    // the seal (5,5 m): 1,0 m of 20 kPa and 0,5 m of 40 kPa.
    let mut d = das_103();
    d["ground"]["strata"] = json!([
        sand(0.0),
        clay(2.0, 17.0, 20.0, None),
        clay(6.5, 17.0, 40.0, None)
    ]);
    let b = basal(&d);
    close(
        &b["c_base"],
        (1.0 * 20.0 + 0.5 * 40.0) / 1.5,
        1e-12,
        "c_base",
    );
    close(
        &b["shear_resultant"],
        20.0 * (5.5 - 2.0),
        1e-12,
        "S: la arena aporta 0",
    );
    close(&b["sigma_v"], 18.0 * 2.0 + 17.0 * 3.5, 1e-12, "sigma_v");
}

/// The smallest width at or after `start` for which `f(width) == target` exactly (a few ULP are enough): it puts the stiff
/// stratum exactly at the depth of the mechanism, where `T < depth` is false and the stratum does not govern.
fn width_with_exact_depth(start: f64, target: f64, f: impl Fn(f64) -> f64) -> f64 {
    (0..64)
        .map(|k| f64::from_bits(start.to_bits() + k))
        .find(|w| f(*w) == target)
        .expect("hay un ancho con la profundidad exacta")
}

#[test]
fn a_stiff_stratum_exactly_at_the_depth_of_the_mechanism_does_not_govern() {
    // H = 6 m and T = 4 m exactly: the stratum governs only when it is strictly nearer than the mechanism.
    let root2 = 2.0_f64.sqrt();
    let width = width_with_exact_depth(4.0 * root2, 4.0, |w| w / root2);
    let mut d = das_103();
    d["wall"]["height"] = json!(6.0);
    d["basal"] = json!({"method": "das_chang", "width": width, "firm_depth": 10.0, "condition": "temporary"});
    let b = basal(&d);
    assert_eq!(b["firm"]["governs"], json!(false));
    assert_eq!(b["firm"]["t"], json!(4.0));
    close(&b["mechanism_depth"], 4.0, 0.0, "mechanism_depth");
    // The same with the block of Terzaghi: 0,7·B = 5 m exactly and T = 5 m.
    let width = width_with_exact_depth(5.0 / 0.7, 5.0, |w| 0.7 * w);
    let mut d = caltrans_102();
    d["wall"]["height"] = json!(6.0);
    d["basal"] = json!({"method": "terzaghi", "width": width, "nc": 7.6, "firm_depth": 11.0, "condition": "temporary"});
    let b = basal(&d);
    assert_eq!(b["firm"]["governs"], json!(false));
    close(&b["terms"]["block_width"], 5.0, 0.0, "block_width");
}

// --- The water and the total stress ------------------------------------------------------------------------------------

#[test]
fn sigma_v_is_total_with_the_counterweight_of_the_excavated_water() {
    // σv = Σγ·dz (γ over the table, γsat under it) − γw·max(0, H − z_e).
    let (h, zw, sat, gw) = (5.5, 2.0, 18.5, 9.81);
    let total = 17.0 * zw + sat * (h - zw);
    for ze in [2.0, 3.5, 5.0, 5.5] {
        let mut d = das_103();
        d["ground"]["strata"][0]["unit_weight_sat"] = json!(sat);
        d["ground"]["water"] = json!({"table_depth": zw, "excavation_depth": ze});
        let b = basal(&d);
        close(
            &b["sigma_v"],
            total - gw * f64::max(0.0, h - ze),
            1e-12,
            &format!("sigma_v con z_e = {ze}"),
        );
        close(&b["ns"], b["sigma_v"].as_f64().unwrap() / 30.0, 1e-12, "ns");
    }
    // Dewatered by default (z_e = H): no counterweight.
    let mut d = das_103();
    d["ground"]["strata"][0]["unit_weight_sat"] = json!(sat);
    d["ground"]["water"] = json!({"table_depth": zw});
    close(&basal(&d)["sigma_v"], total, 1e-12, "sigma_v agotada");
}

#[test]
fn a_water_table_below_the_seal_is_no_water() {
    let mut d = das_103();
    d["ground"]["strata"][0]["unit_weight_sat"] = json!(18.5);
    d["ground"]["water"] = json!({"table_depth": 6.0, "excavation_depth": 6.0});
    close(&basal(&d)["sigma_v"], 93.5, 1e-12, "sigma_v");
}

#[test]
fn all_the_methods_share_the_net_sigma_v() {
    let mut terz = caltrans_102();
    terz["ground"]["strata"][0]["unit_weight_sat"] = json!(18.5);
    terz["ground"]["water"] = json!({"table_depth": 3.0, "excavation_depth": 6.0});
    let b = basal(&terz);
    let sv = 120.0 * PCF * 3.0 + 18.5 * (30.0 * FT - 3.0) - 9.81 * (30.0 * FT - 6.0);
    close(&b["sigma_v"], sv, 1e-9, "sigma_v (terzaghi)");
    close(
        &b["terms"]["weight"],
        sv * b["terms"]["block_width"].as_f64().unwrap(),
        1e-9,
        "weight",
    );
    let bj = basal(&uss_p116(false));
    close(
        &bj["terms"]["denominator"],
        bj["sigma_v"].as_f64().unwrap() + bj["surcharge"].as_f64().unwrap(),
        1e-12,
        "denominator (bjerrum)",
    );
}

#[test]
fn there_is_a_single_fs_and_no_water_convention_field() {
    for doc in [uss_p116(true), uss_p116(false), das_103()] {
        let b = basal(&doc);
        assert!(b.get("fs_total_stress").is_none());
    }
}

// --- Terzaghi and Bjerrum-Eide ------------------------------------------------------------------------------------------

#[test]
fn caltrans_example_10_2_reproduces_1_54() {
    let b = basal(&caltrans_102());
    assert_eq!(b["method"], "terzaghi");
    close(&b["fs"], 1.54, 0.005, "fs (libro)");
    close(&b["fs"], 1.5376, 1e-4, "fs (recálculo de E0-a)");
    let kip_ft = 14.5939029;
    let t = &b["terms"];
    close(&t["block_width"], 0.7 * 15.0 * FT, 1e-12, "block_width");
    close(&t["weight"], 37.8 * kip_ft, 0.05 * kip_ft, "weight");
    close(
        &t["surcharge_load"],
        3.15 * kip_ft,
        0.005 * kip_ft,
        "surcharge_load",
    );
    close(
        &t["shear_resistance"],
        15.0 * kip_ft,
        0.05 * kip_ft,
        "shear_resistance",
    );
    close(&t["driving"], 26.0 * kip_ft, 0.05 * kip_ft, "driving");
    close(&t["resisting"], 40.0 * kip_ft, 0.15 * kip_ft, "resisting");
    assert_eq!(t["nc"], json!(7.6));
    close(
        &t["driving"],
        t["weight"].as_f64().unwrap() + t["surcharge_load"].as_f64().unwrap()
            - t["shear_resistance"].as_f64().unwrap(),
        1e-9,
        "driving = W + q·b − S",
    );
}

#[test]
fn terzaghi_with_a_near_stiff_stratum_uses_d_instead_of_0_7_b() {
    let mut d = caltrans_102();
    d["basal"]["firm_depth"] = json!(30.0 * FT + 6.0 * FT);
    let b = basal(&d);
    let (dd, c, g, q, h) = (6.0 * FT, 500.0 * PSF, 120.0 * PCF, 300.0 * PSF, 30.0 * FT);
    close(&b["terms"]["block_width"], dd, 1e-12, "block_width");
    close(
        &b["fs"],
        c * 7.6 * dd / (g * h * dd + q * dd - c * h),
        1e-9,
        "fs",
    );
    assert_eq!(b["firm"]["governs"], json!(true));
    let mut far = caltrans_102();
    far["basal"]["firm_depth"] = json!(30.0 * FT + 12.0 * FT);
    let f = basal(&far);
    close(
        &f["terms"]["block_width"],
        0.7 * 15.0 * FT,
        1e-12,
        "block_width",
    );
    assert_eq!(f["firm"]["governs"], json!(false));
}

#[test]
fn terzaghi_without_net_uplift_has_no_fs() {
    let d = document(
        5.0,
        vec![clay(0.0, 17.0, 100.0, None)],
        json!({"method": "terzaghi", "width": 3.0, "nc": 6.0, "condition": "temporary"}),
        0.0,
        json!("none"),
    );
    let b = basal(&d);
    assert!(b["fs"].is_null());
    assert!(b["terms"]["driving"].as_f64().unwrap() < 0.0);
    assert_eq!(b["ok"], json!(true));
}

#[test]
fn uss_p116_gives_2_045_with_equal_water_and_1_281_with_the_excavation_dewatered() {
    let b = basal(&uss_p116(true));
    assert_eq!(b["method"], "bjerrum_eide");
    close(&b["fs"], 2.045, 1e-3, "fs a igual nivel");
    close(
        &b["sigma_v"],
        (115.0 * 10.0 + 53.0 * 28.0) * PCF * FT,
        1e-9,
        "sigma_v",
    );
    close(
        &b["terms"]["resisting"],
        1000.0 * PSF * 6.0,
        1e-12,
        "resisting",
    );
    close(
        &b["terms"]["denominator"],
        b["sigma_v"].as_f64().unwrap() + 300.0 * PSF,
        1e-12,
        "denominator",
    );
    let dewatered = basal(&uss_p116(false));
    let sv = (115.0 * 10.0 + 115.5 * 28.0) * PCF * FT;
    close(&dewatered["sigma_v"], sv, 1e-9, "sigma_v agotada");
    close(
        &dewatered["fs"],
        1000.0 * PSF * 6.0 / (sv + 300.0 * PSF),
        1e-9,
        "fs agotada",
    );
    close(
        &dewatered["fs"],
        1.28,
        0.005,
        "fs agotada (libro recalculado)",
    );
    assert_eq!(dewatered["ok"], json!(false));
}

#[test]
fn without_cohesion_over_the_seal_terzaghi_and_bjerrum_coincide() {
    // Sand down to the seal (S = 0): the block of 0,7·B cancels and FS = c·Nc/(σv + q).
    let mut d = document(
        5.0,
        vec![sand(0.0), clay(5.0, 17.0, 25.0, None)],
        json!({"method": "terzaghi", "width": 6.0, "nc": 6.5, "condition": "temporary"}),
        20.0,
        json!("none"),
    );
    let terzaghi = basal(&d);
    assert_eq!(terzaghi["shear_resultant"], json!(0.0));
    d["basal"]["method"] = json!("bjerrum_eide");
    let bjerrum = basal(&d);
    close(
        &bjerrum["fs"],
        terzaghi["fs"].as_f64().unwrap(),
        1e-12,
        "fs",
    );
    close(
        &bjerrum["fs"],
        25.0 * 6.5 / (18.0 * 5.0 + 20.0),
        1e-12,
        "fs = c·Nc/(σv + q)",
    );
}

// --- Das table 10.4 and the minimum FS -----------------------------------------------------------------------------------

#[test]
fn the_fs_equal_to_the_minimum_complies_even_with_float_noise() {
    // c·Nc/(σv + q) = 25·6/100 = 1,5 and in floating point it is 1,4999999999999998.
    let d = document(
        4.0,
        vec![clay(0.0, 20.0, 25.0, None)],
        json!({"method": "bjerrum_eide", "width": 8.0, "nc": 6.0, "condition": "temporary"}),
        20.0,
        json!("none"),
    );
    let b = basal(&d);
    close(&b["fs"], 1.5, 1e-12, "fs");
    assert_eq!(b["ok"], json!(true));
    let mut permanent = d.clone();
    permanent["basal"]["condition"] = json!("permanent");
    let p = basal(&permanent);
    assert_eq!(p["ok"], json!(false));
    close(&p["fs_min"], 2.5, 0.0, "fs_min permanente");
    let mut weaker = d;
    weaker["ground"]["strata"][0]["undrained_strength"] = json!(24.99);
    let w = basal(&weaker);
    close(&w["fs"], 1.4994, 1e-12, "fs");
    assert_eq!(w["ok"], json!(false));
}

#[test]
fn the_report_without_basal_has_no_block() {
    let mut d = das_103();
    d.as_object_mut().unwrap().remove("basal");
    let r = report(&d);
    assert!(r.get("basal").is_none());
}
