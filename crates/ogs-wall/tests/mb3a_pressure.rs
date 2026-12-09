//! MB3-A, step 3: the pressure by component of `anchored_wall` (`anchored::pressure`, contract MB3 §3 and D-MB3-1, 2, 9).
//!
//! The expected values are worked by hand from the contract: `P_R,i = ∫ K_A,i·σ′v dz` over the stratum, `P_ap = 1,3·ΣP_R,i`,
//! the trapezoid of fig. 24 with `z_a = 2·z₁/3`, `z_b = H − 2·(H − z_N)/3` and `p_e = P_ap / (H − z₁/3 − (H − z_N)/3)`,
//! the surcharge `K·q` with a step at each contact, and the net water `γw·[(z − z_w)⁺ − (z − z_e)⁺]`.

use ogs_wall::Document;
use ogs_wall::anchored::diagram::Side;
use ogs_wall::anchored::pressure::{Coefficient, Components, Model, Stratum, components};

const BASE: &str = include_str!("data/mb3a_base.ogw.json");

fn close(a: f64, b: f64, tol: f64) {
    assert!(
        (a - b).abs() <= tol * b.abs().max(1.0),
        "{a} ≠ {b} (tolerancia relativa {tol})"
    );
}

/// `K_A` by the closed form (1 − sin φ)/(1 + sin φ), independent of the `tan²(45° − φ/2)` of the engine.
fn ka(phi: f64) -> f64 {
    let s = phi.to_radians().sin();
    (1.0 - s) / (1.0 + s)
}

fn k0(phi: f64) -> f64 {
    1.0 - phi.to_radians().sin()
}

/// A model from `(top, γ, γ_sat, φ′)` rows; each stratum ends where the next begins.
#[allow(clippy::too_many_arguments)]
fn model(
    height: f64,
    strata: &[(f64, f64, f64, f64)],
    water: Option<(f64, f64)>,
    gamma_w: f64,
    surcharge: f64,
    coefficient: Coefficient,
    rows: &[f64],
) -> Model {
    let strata = strata
        .iter()
        .enumerate()
        .map(|(i, &(top, gamma, gamma_sat, phi))| Stratum {
            top,
            bottom: strata.get(i + 1).map_or(f64::INFINITY, |next| next.0),
            gamma,
            gamma_sat,
            phi,
        })
        .collect();
    Model {
        height,
        strata,
        gamma_w,
        water_table: water.map(|w| w.0),
        excavation_level: water.map(|w| w.1),
        surcharge,
        coefficient,
        rows: rows.to_vec(),
    }
}

fn dry(h: f64, strata: &[(f64, f64, f64, f64)], rows: &[f64]) -> Components {
    components(&model(h, strata, None, 9.81, 0.0, Coefficient::Ka, rows))
}

#[test]
fn one_stratum_envelope_is_the_trapezoid_of_fig_24() {
    // γ = 18, φ′ = 30° (K_A = 1/3), H = 6, rows at 2 and 4: P_R = ½·(1/3)·18·36 = 108, P_ap = 140,4.
    let c = dry(6.0, &[(0.0, 18.0, 18.0, 30.0)], &[2.0, 4.0]);
    close(c.k_a[0], 1.0 / 3.0, 1e-12);
    close(c.rankine_by_stratum[0], 108.0, 1e-12);
    close(c.rankine_resultant, 108.0, 1e-12);
    close(c.apparent_resultant, 140.4, 1e-12);
    // H − z₁/3 − (H − z_N)/3 = 6 − 2/3 − 2/3 = 14/3.
    let pe = 140.4 / (14.0 / 3.0);
    close(c.pe, pe, 1e-12);
    close(c.breaks[0], 4.0 / 3.0, 1e-12);
    close(c.breaks[1], 6.0 - 4.0 / 3.0, 1e-12);
    let p = c.earth.pieces();
    assert_eq!(p.len(), 3);
    close(p[0][3], pe, 1e-12);
    close(p[1][1], pe, 1e-12);
    close(p[1][3], pe, 1e-12);
    close(p[2][1], pe, 1e-12);
    close(p[2][3], 0.0, 1e-12);
    close(c.earth.integral(0.0, 6.0), 140.4, 1e-12);
}

#[test]
fn the_envelope_with_n_rows_integrates_to_the_apparent_resultant() {
    for rows in [&[3.0][..], &[1.0, 2.0, 4.0, 5.0], &[0.5, 5.5]] {
        let c = dry(6.0, &[(0.0, 18.0, 18.0, 30.0)], rows);
        close(c.earth.integral(0.0, 6.0), c.apparent_resultant, 1e-12);
        let (h1, h3) = (rows[0], 6.0 - rows[rows.len() - 1]);
        close(c.breaks[0], 2.0 * h1 / 3.0, 1e-12);
        close(c.breaks[1], 6.0 - 2.0 * h3 / 3.0, 1e-12);
        close(
            c.pe,
            c.apparent_resultant / (6.0 - h1 / 3.0 - h3 / 3.0),
            1e-12,
        );
    }
}

#[test]
fn the_rankine_diagram_has_a_step_at_the_contact_of_two_strata() {
    // 0–3 m: γ = 18, φ′ = 30°; below: γ = 20, φ′ = 36°. σ′v(3) = 54, σ′v(6) = 114.
    let c = dry(
        6.0,
        &[(0.0, 18.0, 18.0, 30.0), (3.0, 20.0, 20.0, 36.0)],
        &[2.0, 4.0],
    );
    let (ka1, ka2) = (ka(30.0), ka(36.0));
    close(c.k_a[0], ka1, 1e-12);
    close(c.k_a[1], ka2, 1e-12);
    let p = c.rankine_diagram.pieces();
    assert_eq!(p.len(), 2);
    close(p[0][3], ka1 * 54.0, 1e-12);
    close(p[1][1], ka2 * 54.0, 1e-12);
    close(p[1][3], ka2 * 114.0, 1e-12);
    // P_R,1 = ½·K₁·54·3 and P_R,2 = K₂·(54 + 114)/2·3.
    close(c.rankine_by_stratum[0], ka1 * 81.0, 1e-12);
    close(c.rankine_by_stratum[1], ka2 * 252.0, 1e-12);
    close(c.rankine_resultant, ka1 * 81.0 + ka2 * 252.0, 1e-12);
    close(c.apparent_resultant, 1.3 * c.rankine_resultant, 1e-12);
    close(
        c.rankine_diagram.integral(0.0, 6.0),
        c.rankine_resultant,
        1e-12,
    );
}

#[test]
fn below_the_water_table_the_stress_uses_the_buoyant_weight() {
    // Das, 7th ed., ex. 9.5: γ = 16, γ_sat = 19,5, φ′ = 30°, water table at 3,05 m and the dredge at 9,15 m; the water
    // is at the same level on both sides (z_e = z_w), so the net water is 0.
    let m = model(
        9.15,
        &[(0.0, 16.0, 19.5, 30.0)],
        Some((3.05, 3.05)),
        9.81,
        0.0,
        Coefficient::Ka,
        &[1.53],
    );
    let c = components(&m);
    let p = c.rankine_diagram.pieces();
    assert_eq!(p.len(), 2);
    close(p[0][3], 16.0 * 3.05 / 3.0, 1e-12);
    close(p[1][3], (16.0 * 3.05 + (19.5 - 9.81) * 6.1) / 3.0, 1e-12);
    assert_eq!(c.water_below_subgrade, 0.0);
    close(c.water.integral(0.0, 9.15), 0.0, 1e-12);
}

#[test]
fn the_net_water_is_constant_below_the_excavation_level() {
    // γw = 10, water table at 2 m, level in the excavation at 5 m, H = 8: net = 10·3 = 30 from 5 m to the seal.
    let m = model(
        8.0,
        &[(0.0, 18.0, 20.0, 30.0)],
        Some((2.0, 5.0)),
        10.0,
        0.0,
        Coefficient::Ka,
        &[2.0, 5.0],
    );
    let c = components(&m);
    assert_eq!(
        c.water.pieces(),
        &[[2.0, 0.0, 5.0, 30.0], [5.0, 30.0, 8.0, 30.0]]
    );
    close(c.water.integral(0.0, 8.0), 45.0 + 90.0, 1e-12);
    close(c.water_below_subgrade, 30.0, 1e-12);
    // The water is its own component: the earth does not change with the level of the excavation.
    let dewatered = components(&model(
        8.0,
        &[(0.0, 18.0, 20.0, 30.0)],
        Some((2.0, 8.0)),
        10.0,
        0.0,
        Coefficient::Ka,
        &[2.0, 5.0],
    ));
    assert_eq!(dewatered.earth, c.earth);
    close(dewatered.water.integral(0.0, 8.0), 0.5 * 60.0 * 6.0, 1e-12);
    close(dewatered.water_below_subgrade, 60.0, 1e-12);
}

#[test]
fn a_water_table_below_the_subgrade_has_no_water_component() {
    let c = components(&model(
        8.0,
        &[(0.0, 18.0, 20.0, 30.0)],
        None,
        10.0,
        0.0,
        Coefficient::Ka,
        &[2.0, 5.0],
    ));
    assert!(c.water.is_empty());
    assert_eq!(c.water_below_subgrade, 0.0);
}

#[test]
fn the_surcharge_has_a_step_at_each_contact_with_ka() {
    // q = 20: K_A of each stratum.
    let m = model(
        6.0,
        &[(0.0, 18.0, 18.0, 30.0), (3.0, 20.0, 20.0, 36.0)],
        None,
        9.81,
        20.0,
        Coefficient::Ka,
        &[2.0, 4.0],
    );
    let c = components(&m);
    close(c.k_surcharge[0], ka(30.0), 1e-12);
    close(c.k_surcharge[1], ka(36.0), 1e-12);
    let p = c.surcharge.pieces();
    assert_eq!(p.len(), 2);
    close(p[0][1], ka(30.0) * 20.0, 1e-12);
    close(p[0][3], ka(30.0) * 20.0, 1e-12);
    close(p[1][1], ka(36.0) * 20.0, 1e-12);
    close(c.surcharge.at(3.0, Side::Above), ka(30.0) * 20.0, 1e-12);
    close(c.surcharge.at(3.0, Side::Below), ka(36.0) * 20.0, 1e-12);
    // `ps` is the largest K·q among the strata above the seal.
    close(c.ps, ka(30.0) * 20.0, 1e-12);
    close(
        c.surcharge.integral(0.0, 6.0),
        3.0 * ka(30.0) * 20.0 + 3.0 * ka(36.0) * 20.0,
        1e-12,
    );
}

#[test]
fn ps_ignores_a_stratum_that_starts_at_or_below_the_seal() {
    // MB3-E2 (lens R, H-R-08): the stratum under the seal has the larger K·q (φ′ 20° against 36°), and `ps` must
    // still be the K·q of the retained stratum.
    let c = components(&model(
        6.0,
        &[(0.0, 18.0, 18.0, 36.0), (6.0, 18.0, 18.0, 20.0)],
        None,
        9.81,
        20.0,
        Coefficient::Ka,
        &[2.0, 4.0],
    ));
    assert!(ka(20.0) > ka(36.0));
    close(c.ps, ka(36.0) * 20.0, 1e-12);
}

#[test]
fn k0_and_a_number_are_the_other_coefficients() {
    let strata = [(0.0, 18.0, 18.0, 30.0), (3.0, 20.0, 20.0, 36.0)];
    let k0c = components(&model(
        6.0,
        &strata,
        None,
        9.81,
        20.0,
        Coefficient::K0,
        &[2.0, 4.0],
    ));
    close(k0c.k_surcharge[0], k0(30.0), 1e-12);
    close(k0c.k_surcharge[1], k0(36.0), 1e-12);
    close(k0c.ps, k0(30.0) * 20.0, 1e-12);
    close(
        k0c.surcharge.integral(0.0, 6.0),
        3.0 * 10.0 + 3.0 * k0(36.0) * 20.0,
        1e-12,
    );
    // A number applies over the whole height, with no step.
    let num = components(&model(
        6.0,
        &strata,
        None,
        9.81,
        20.0,
        Coefficient::Number(0.5),
        &[2.0, 4.0],
    ));
    assert_eq!(num.k_surcharge, vec![0.5, 0.5]);
    close(num.ps, 10.0, 1e-12);
    close(num.surcharge.integral(0.0, 6.0), 60.0, 1e-12);
    // Jaky gives more than Rankine, for the same q: the order of D-MB3-1.
    let kac = components(&model(
        6.0,
        &strata,
        None,
        9.81,
        20.0,
        Coefficient::Ka,
        &[2.0, 4.0],
    ));
    assert!(k0c.surcharge.integral(0.0, 6.0) >= kac.surcharge.integral(0.0, 6.0));
}

#[test]
fn a_stratum_that_starts_at_the_height_adds_nothing_above_the_seal() {
    let m = model(
        6.0,
        &[(0.0, 18.0, 18.0, 30.0), (6.0, 20.0, 20.0, 45.0)],
        None,
        9.81,
        20.0,
        Coefficient::Ka,
        &[2.0, 4.0],
    );
    let c = components(&m);
    // It still has its K_A in the list, but no pressure, no resultant and no `ps` (K_A(45°) is the smaller one).
    assert_eq!(c.k_a.len(), 2);
    close(c.k_a[1], ka(45.0), 1e-12);
    close(c.rankine_by_stratum[1], 0.0, 1e-12);
    assert_eq!(c.surcharge.pieces().len(), 1);
    close(c.ps, ka(30.0) * 20.0, 1e-12);
    assert_eq!(c.rankine_diagram.pieces().len(), 1);
}

#[test]
fn the_total_is_the_sum_of_the_three_components() {
    let m = model(
        8.0,
        &[(0.0, 18.0, 20.0, 30.0), (4.0, 19.0, 21.0, 34.0)],
        Some((2.0, 6.0)),
        9.81,
        15.0,
        Coefficient::Ka,
        &[2.0, 5.0],
    );
    let c = components(&m);
    let sum = |d: &ogs_wall::anchored::diagram::Diagram| d.integral(0.0, 8.0);
    close(
        sum(&c.total),
        sum(&c.earth) + sum(&c.surcharge) + sum(&c.water),
        1e-12,
    );
    // And ordinate by ordinate, at the middle of an interval without breaks.
    let z = 3.0;
    close(
        c.total.at(z, Side::Below),
        c.earth.at(z, Side::Below) + c.surcharge.at(z, Side::Below) + c.water.at(z, Side::Below),
        1e-12,
    );
}

#[test]
fn the_model_comes_from_the_document_with_its_defaults() {
    let Document::AnchoredWall(doc) = ogs_wall::parse(BASE).expect("el documento base se lee")
    else {
        panic!("el documento base es un anchored_wall");
    };
    let m = Model::from_document(&doc);
    assert_eq!(m.height, 10.0);
    assert_eq!(m.rows, vec![2.0, 5.0, 8.0]);
    assert_eq!(m.water_table, Some(5.0));
    assert_eq!(m.excavation_level, Some(8.0));
    assert_eq!(m.gamma_w, 9.81);
    assert_eq!(m.surcharge, 10.0);
    assert_eq!(m.coefficient, Coefficient::Ka);
    assert_eq!(m.strata.len(), 2);
    assert_eq!((m.strata[0].top, m.strata[0].bottom), (0.0, 4.0));
    assert_eq!((m.strata[1].top, m.strata[1].bottom), (4.0, f64::INFINITY));
    assert_eq!(
        (m.strata[1].gamma, m.strata[1].gamma_sat, m.strata[1].phi),
        (19.0, 21.0, 34.0)
    );
}

#[test]
fn the_model_ignores_a_water_table_at_or_below_the_height() {
    for text in [
        BASE.replace("\"table_depth\": 5.0", "\"table_depth\": 10.0"),
        BASE.replace("\"table_depth\": 5.0", "\"table_depth\": 14.0"),
    ] {
        let Document::AnchoredWall(doc) = ogs_wall::parse(&text).expect("se lee") else {
            panic!("anchored_wall");
        };
        let m = Model::from_document(&doc);
        assert_eq!(m.water_table, None);
        assert_eq!(m.excavation_level, None);
    }
    // Without water, and without `excavation_depth`: H.
    let text = BASE.replace("\"excavation_depth\": 8.0,", "");
    let Document::AnchoredWall(doc) = ogs_wall::parse(&text).expect("se lee") else {
        panic!("anchored_wall");
    };
    assert_eq!(Model::from_document(&doc).excavation_level, Some(10.0));
}
