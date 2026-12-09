//! MB3-D1, published oracles of `basal` (contract MB3-E6 D-2 and MB3-E7). Only figures and citations: no text or
//! drawings of the sources. The tolerance of each one is half of the last printed digit, or the rounding propagated
//! (the `tolerancia_del_libro` of E0-a); a figure with an erratum enters with the recalculated value and the erratum
//! noted. The documents are the ones of `verification/wall/prototypes/test_mb3_basal_proto.py`.
//!
//! | Oracle | Source | Figure |
//! |---|---|---|
//! | Das ex. 10.3 | Das, *Principles of Foundation Engineering*, 7th ed. (SI), ex. 10.3, pp. 523-524, eq. 10.16 on p. 521 (Chang 2000) | FS 2,86 (2,8607) |
//! | USS p. 116, water at equal level | USS, *Steel Sheet Piling Design Manual* (1984), cofferdam problem 1, pp. 114-116 | FS 2,05 (2,045) |
//! | USS p. 116, dewatered | same case, own recalculation (MB3-E6 D-2) | FS 1,281 |
//! | Caltrans ex. 10-2 | Caltrans, *Trenching and Shoring Manual*, ch. 10 (Jul. 2025), ex. 10-2, pp. 10-20 and 10-21 | FS 1,54 (1,5376) |
//! | Das table 10.4 | Das 7th ed., table 10.4, p. 522 (cases of Bjerrum and Eide 1956, FS of Chang 2000) | 5 of 7 cases |
//! | Ns of GEC 4 | FHWA-IF-99-015 (GEC 4), appendix C, p. C-1 | Ns 5,88 |
//! | N₀ of USS | USS (1984), p. 114 | 4,67 and 2,93 |

use serde_json::{Value, json};

// The exact conversions of the books (the ones of E0-a): ft → m, pcf → kN/m³, psf → kPa, kip/ft → kN/m.
const FT: f64 = 0.3048;
const PCF: f64 = 0.1570874638;
const PSF: f64 = 0.04788025898;

fn clay(top: f64, gamma: f64, cu: f64, sat: Option<f64>) -> Value {
    json!({
        "name": "arcilla", "top_depth": top, "unit_weight": gamma, "unit_weight_sat": sat.unwrap_or(gamma),
        "friction_angle": 25.0, "cohesion": 0.0, "undrained_strength": cu
    })
}

/// A document of the 0.3 with neutral anchors (the books have no anchored rows: they are braced cuts), which `basal`
/// does not use.
fn document(h: f64, strata: Vec<Value>, basal: Value, q: f64, water: Value) -> Value {
    let surcharge = if q > 0.0 {
        json!({"pressure": q, "coefficient": "ka"})
    } else {
        json!({"pressure": 0.0})
    };
    json!({
        "format": "opengeoslide-wall", "version": "0.3", "units": "SI",
        "meta": {"id": "basal-publicado", "title": "basal-publicado"},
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

fn basal(doc: &Value) -> Value {
    let text = serde_json::to_string(doc).expect("un Value siempre se serializa");
    let out =
        ogs_wall::design_json(&text).unwrap_or_else(|e| panic!("el documento se diseña: {e}"));
    let report: Value = serde_json::from_str(&out).expect("el informe es JSON");
    report["basal"].clone()
}

/// Compares with the figure of the book and prints the line of the table of the report.
fn within(name: &str, engine: f64, published: f64, tolerance: f64) {
    let error = (engine - published).abs();
    eprintln!(
        "MB3-D1 {name}: motor {engine:.6}, publicado {published}, error {error:.2e} (tolerancia {tolerance})"
    );
    assert!(
        error <= tolerance,
        "{name}: {engine} contra {published} ± {tolerance}"
    );
}

fn number(v: &Value) -> f64 {
    v.as_f64().expect("un número")
}

// --- Das, ex. 10.3 (7th ed., pp. 523-524) --------------------------------------------------------------------------------

/// B = 3 m, L = 20 m, H = 5,5 m, T = 1,5 m, γ = 17 kN/m³, c = 30 kPa, q = 0.
fn das_103() -> Value {
    document(
        5.5,
        vec![clay(0.0, 17.0, 30.0, None)],
        json!({"method": "das_chang", "width": 3.0, "length": 20.0, "firm_depth": 5.5 + 1.5, "condition": "temporary"}),
        0.0,
        json!("none"),
    )
}

#[test]
fn das_example_10_3_gives_2_86() {
    let b = basal(&das_103());
    within("Das ej. 10.3 (libro)", number(&b["fs"]), 2.86, 0.005);
    within(
        "Das ej. 10.3 (recálculo de E0-a)",
        number(&b["fs"]),
        2.8607,
        1e-4,
    );
}

// --- USS (1984), cofferdam problem 1 (pp. 114-116) -------------------------------------------------------------------------

/// H = 38 ft, B = 50 ft, γ = 115 pcf, γ′ = 53 pcf, table at 10 ft, q = 300 psf, c = 1000 psf, γw = 62,5 pcf and Nc = 6,0
/// (reading of fig. 61, H/B = 0,76). The book prints «58/50»: it is 38/50 (erratum 6 of E0-a, text only). The book applies
/// `γ′` under the table: the water of the excavated side is at the level of the table (`excavation_depth = table_depth`).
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

#[test]
fn uss_p116_gives_2_05_with_the_water_at_equal_level() {
    let b = basal(&uss_p116(true));
    within(
        "USS p. 116 a igual nivel (libro)",
        number(&b["fs"]),
        2.05,
        0.006,
    );
    within(
        "USS p. 116 a igual nivel (recálculo de E0-a)",
        number(&b["fs"]),
        2.045,
        1e-3,
    );
    assert_eq!(b["ok"], json!(true));
}

#[test]
fn uss_p116_dewatered_gives_1_281_under_the_minimum() {
    let b = basal(&uss_p116(false));
    within("USS p. 116 agotada", number(&b["fs"]), 1.281, 1e-3);
    within("USS p. 116 agotada (1,28)", number(&b["fs"]), 1.28, 0.005);
    assert_eq!(b["ok"], json!(false));
}

// --- Caltrans, ex. 10-2 (pp. 10-20 and 10-21) -------------------------------------------------------------------------------

/// H = 30 ft, B = 15 ft, q = 300 psf, c = 500 psf, γ = 120 pcf. Nc = 7,6 is the reading of fig. 10-15 (H/B = 2, L/B = 3):
/// a datum of the book, not calculated (so there is no `length`).
fn caltrans_102() -> Value {
    document(
        30.0 * FT,
        vec![clay(0.0, 120.0 * PCF, 500.0 * PSF, None)],
        json!({"method": "terzaghi", "width": 15.0 * FT, "nc": 7.6, "condition": "temporary"}),
        300.0 * PSF,
        json!("none"),
    )
}

#[test]
fn caltrans_example_10_2_gives_1_54() {
    let b = basal(&caltrans_102());
    within("Caltrans ej. 10-2 (libro)", number(&b["fs"]), 1.54, 0.005);
    within(
        "Caltrans ej. 10-2 (recálculo de E0-a)",
        number(&b["fs"]),
        1.5376,
        1e-4,
    );
    // The intermediate figures of the book (kip/ft → kN/m), each one with its tolerance.
    let kip_ft = 14.5939029;
    let t = &b["terms"];
    within(
        "Caltrans W",
        number(&t["weight"]),
        37.8 * kip_ft,
        0.05 * kip_ft,
    );
    within(
        "Caltrans q·b",
        number(&t["surcharge_load"]),
        3.15 * kip_ft,
        0.005 * kip_ft,
    );
    within(
        "Caltrans S",
        number(&t["shear_resistance"]),
        15.0 * kip_ft,
        0.05 * kip_ft,
    );
    // Q = 26,0 is printed with one decimal (±0,05) and the exact value is 25,95: the tolerance is half of the last digit plus a
    // margin (±0,06), because ±0,05 falls right on the edge (MB3-E8 H-F-05).
    within(
        "Caltrans empuje",
        number(&t["driving"]),
        26.0 * kip_ft,
        0.06 * kip_ft,
    );
    // The book writes «≈ 40,0»; the exact value is 39,9.
    within(
        "Caltrans resistencia",
        number(&t["resisting"]),
        40.0 * kip_ft,
        0.15 * kip_ft,
    );
}

// --- Das, table 10.4 (7th ed., p. 522, Chang 2000) ---------------------------------------------------------------------------

/// One case of the table: the site, `B` (m), `B/L`, `H` (m), `γ` (kN/m³), `c` (kPa), `q` (kPa) and the FS published. The
/// table has no `T`: the mechanism is `B′ = B/√2` in a deep clay (no `firm_depth`). `B/L = 0` is the strip.
struct Row {
    site: &'static str,
    width: f64,
    b_over_l: f64,
    height: f64,
    gamma: f64,
    cu: f64,
    q: f64,
    fs: f64,
}

const TABLE_10_4: [Row; 7] = [
    Row {
        site: "Fornebu, Oslo",
        width: 5.0,
        b_over_l: 1.0,
        height: 3.0,
        gamma: 17.5,
        cu: 7.5,
        q: 0.0,
        fs: 1.05,
    },
    Row {
        site: "Drammen, almacén",
        width: 4.8,
        b_over_l: 0.0,
        height: 2.4,
        gamma: 19.0,
        cu: 12.0,
        q: 15.0,
        fs: 1.05,
    },
    Row {
        site: "Drammen, alcantarillado",
        width: 5.5,
        b_over_l: 0.69,
        height: 3.5,
        gamma: 18.0,
        cu: 10.0,
        q: 10.0,
        fs: 0.92,
    },
    Row {
        site: "Grey Wedels Plass, Oslo",
        width: 5.8,
        b_over_l: 0.72,
        height: 4.5,
        gamma: 18.0,
        cu: 14.0,
        q: 10.0,
        fs: 1.07,
    },
    Row {
        site: "Jernbanetorget, Oslo",
        width: 8.5,
        b_over_l: 0.70,
        height: 6.3,
        gamma: 19.0,
        cu: 22.0,
        q: 0.0,
        fs: 1.26,
    },
    Row {
        site: "Freia, Oslo",
        width: 5.0,
        b_over_l: 0.0,
        height: 5.0,
        gamma: 19.0,
        cu: 16.0,
        q: 0.0,
        fs: 1.10,
    },
    Row {
        site: "Metro de Chicago",
        width: 16.0,
        b_over_l: 0.0,
        height: 11.3,
        gamma: 19.0,
        cu: 35.0,
        q: 0.0,
        fs: 1.00,
    },
];
/// Not reproducible without `T` (the table does not give it; MB3-E8 H-F-01): with eq. 10.16 and `T ≥ B/√2` these two give 1,00
/// and 1,16 against 1,05. Fornebu reproduces 1,05 with `T = 1,77 m`; Drammen (warehouse) reproduces it with no `T`, because a
/// finite `T` only raises the FS. The exclusion stays.
const NOT_REPRODUCIBLE_WITHOUT_T: [&str; 2] = ["Fornebu, Oslo", "Drammen, almacén"];

fn table_document(row: &Row) -> Value {
    let mut basal = json!({"method": "das_chang", "width": row.width, "condition": "temporary"});
    if row.b_over_l > 0.0 {
        basal["length"] = json!(row.width / row.b_over_l);
    }
    document(
        row.height,
        vec![clay(0.0, row.gamma, row.cu, None)],
        basal,
        row.q,
        json!("none"),
    )
}

#[test]
fn das_table_10_4_reproduces_five_of_seven_cases_within_0_8_percent() {
    let mut checked = 0;
    for row in TABLE_10_4
        .iter()
        .filter(|r| !NOT_REPRODUCIBLE_WITHOUT_T.contains(&r.site))
    {
        let fs = number(&basal(&table_document(row))["fs"]);
        within(&format!("Das tabla 10.4 {}", row.site), fs, row.fs, 0.01);
        assert!(
            (fs - row.fs).abs() / row.fs <= 0.008,
            "{}: {fs} contra {}",
            row.site,
            row.fs
        );
        checked += 1;
    }
    assert_eq!(checked, 5);
}

#[test]
fn das_table_10_4_the_two_cases_not_reproducible_without_t_are_left_out() {
    // The recalculation of E0-a gives 1,0024 and 1,1578 against 1,05 and 1,05 (−4,5 % and +10,3 %).
    for (site, expected) in [("Fornebu, Oslo", 1.0024), ("Drammen, almacén", 1.1578)] {
        let row = TABLE_10_4
            .iter()
            .find(|r| r.site == site)
            .expect("está en la tabla");
        let fs = number(&basal(&table_document(row))["fs"]);
        within(
            &format!("{site} (no reproducible sin T)"),
            fs,
            expected,
            1e-4,
        );
        assert!((fs - row.fs).abs() / row.fs > 0.04, "{site} sí reproduce");
    }
}

#[test]
fn das_table_10_4_fornebu_reproduces_1_05_with_t_1_77_and_drammen_with_no_t() {
    let row = |site: &str| TABLE_10_4.iter().find(|r| r.site == site).unwrap();
    let with_t = |row: &Row, t: f64| {
        let mut doc = table_document(row);
        doc["basal"]["firm_depth"] = json!(row.height + t);
        number(&basal(&doc)["fs"])
    };
    // Fornebu: a firm layer at T = 1,77 m under the seal gives the 1,05 of the table (to its last digit).
    let fornebu = row("Fornebu, Oslo");
    within("Fornebu con T = 1,77 m", with_t(fornebu, 1.77), 1.05, 0.005);
    // Drammen (warehouse): a finite T only raises the FS (min. 1,1578 for T ≥ B′), so no T gives 1,05.
    let drammen = row("Drammen, almacén");
    let deep = number(&basal(&table_document(drammen))["fs"]);
    for t in [0.5, 1.0, 2.0, 3.4, 10.0, 100.0] {
        let fs = with_t(drammen, t);
        assert!(fs >= deep - 1e-12, "T = {t}: {fs} < {deep}");
        assert!(fs > 1.05 * 1.04, "T = {t}: {fs} reproduce 1,05");
    }
}

// --- Ns (GEC 4, appendix C, p. C-1) and N₀ (USS, p. 114) ----------------------------------------------------------------------

#[test]
fn ns_of_gec_4_appendix_c_is_5_88_and_warns() {
    // γ = 18,8 kN/m³, H = 10 m (5 m + 5 m), S_u = 32 kPa: Ns = 5,88 (> 4).
    let doc = document(
        10.0,
        vec![clay(0.0, 18.8, 32.0, None)],
        json!({"method": "bjerrum_eide", "width": 12.0, "nc": 6.0, "condition": "temporary"}),
        0.0,
        json!("none"),
    );
    let text = serde_json::to_string(&doc).unwrap();
    let report: Value = serde_json::from_str(&ogs_wall::design_json(&text).unwrap()).unwrap();
    within(
        "Ns de GEC 4 ap. C",
        number(&report["basal"]["ns"]),
        5.88,
        0.005,
    );
    assert!(
        report["warnings"]
            .as_array()
            .unwrap()
            .iter()
            .any(|w| w["code"] == "basal_ns_above_4")
    );
}

#[test]
fn n0_of_uss_p114_is_4_67_without_water_and_2_93_with_the_water_at_equal_level() {
    let mut without = uss_p116(true);
    without["ground"]["water"] = json!("none");
    let b = basal(&without);
    within(
        "N₀ de USS sin napa",
        number(&b["ns_with_surcharge"]),
        4.67,
        0.005,
    );
    // Without q, Ns is the weight of the column over c (GEC 4).
    within(
        "Ns de USS sin napa",
        number(&b["ns"]),
        115.0 * PCF * 38.0 * FT / (1000.0 * PSF),
        1e-12,
    );
    let with = basal(&uss_p116(true));
    within(
        "N₀ de USS con napa",
        number(&with["ns_with_surcharge"]),
        2.93,
        0.005,
    );
    // Dewatered (E7): N₀ = 4,684.
    let dewatered = basal(&uss_p116(false));
    within(
        "N₀ de USS agotada",
        number(&dewatered["ns_with_surcharge"]),
        4.684,
        0.001,
    );
}
