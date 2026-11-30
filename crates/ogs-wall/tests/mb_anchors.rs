//! Pruebas de los anclajes (contrato MB §2.2, MB-10 a MB-16; MB-E4 para `θ = 0`).
//!
//! Las cifras publicadas de FHWA-IF-99-015 (O1) van como literales con su tolerancia. Las de regresión del caso
//! sintético S1 (O4) se leen del fixture `oraculo_mb.json` con `serde_json` y se comparan con 1e-9 relativo.

use ogs_wall::anchors::{
    CoverError, bond, cover_fix, critical_angle, crossing_length, margin_auto, strands, unbonded,
};
use serde_json::Value;

const FIXTURE: &str = include_str!("data/oraculo_mb.json");

/// Tolerancia relativa de la regresión contra el fixture (O4).
const REL_FIXTURE: f64 = 1e-9;
/// Tolerancia relativa de las identidades sin redondeo de por medio.
const REL_EXACT: f64 = 1e-12;

/// Parámetros de S1 que el fixture no trae (contrato §3): bulbo de 4,5 a 12 m con paso 0,5, tramo libre mínimo
/// 4,5 m con margen automático, recubrimiento mínimo 4,5 m y torones de 260,7 kN.
const S1_BOND_MIN: f64 = 4.5;
const S1_BOND_MAX: f64 = 12.0;
const S1_BOND_STEP: f64 = 0.5;
const S1_FREE_MIN: f64 = 4.5;
const S1_COVER_MIN: f64 = 4.5;
const S1_SMTS: f64 = 260.7;

fn close(a: f64, b: f64, rel: f64) -> bool {
    (a - b).abs() <= rel * b.abs()
}

fn assert_close(actual: f64, expected: f64, rel: f64, what: &str) {
    assert!(
        close(actual, expected, rel),
        "{what}: {actual} frente a {expected} (tolerancia relativa {rel})"
    );
}

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("el fixture es JSON")
}

fn num(v: &Value) -> f64 {
    v.as_f64().expect("se esperaba un número")
}

fn pair(v: &Value) -> [f64; 2] {
    [num(&v[0]), num(&v[1])]
}

#[test]
fn critical_plane_angle_is_45_plus_half_phi() {
    // MB-10: α = 45° + φ′/2, en grados.
    assert_close(critical_angle(33.0), 61.5, REL_EXACT, "α con φ′ 33°");
    assert_close(critical_angle(32.0), 61.0, REL_EXACT, "α con φ′ 32°");
}

#[test]
fn margin_auto_is_the_larger_of_1_5_and_h_over_5() {
    // MB-12 con margin "auto": máx(1,5; H/5).
    assert_close(margin_auto(10.0), 2.0, REL_EXACT, "margen con H 10");
    assert_close(margin_auto(5.0), 1.5, REL_EXACT, "margen con H 5");
}

#[test]
fn fhwa_figure_a3_geometric_free_lengths() {
    // FHWA fig. A-3: H 10 m, φ′ 33°, θ 15°, margen 2,0 m; filas a 2,5 y 6,25 m. Publicado: 5,7 y 3,9 m (1 %).
    let row1 = unbonded(10.0, 2.5, 33.0, 15.0, 2.0, 4.5);
    let row2 = unbonded(10.0, 6.25, 33.0, 15.0, 2.0, 4.5);
    assert_close(row1.geometric, 5.7, 0.01, "L_f,geom fila 1 (FHWA fig. A-3)");
    assert_close(row2.geometric, 3.9, 0.01, "L_f,geom fila 2 (FHWA fig. A-3)");
}

#[test]
fn fhwa_row_two_is_raised_to_the_minimum_free_length() {
    // Fila 2 de FHWA con tramo libre mínimo de 4,5 m: el adoptado es el mínimo, no el geométrico (MB-13).
    let row2 = unbonded(10.0, 6.25, 33.0, 15.0, 2.0, 4.5);
    assert!(
        row2.geometric < 4.5,
        "el geométrico debe quedar bajo el mínimo"
    );
    assert_close(row2.adopted, 4.5, REL_EXACT, "L_f adoptado de la fila 2");
    let row1 = unbonded(10.0, 2.5, 33.0, 15.0, 2.0, 4.5);
    assert_close(
        row1.adopted,
        row1.geometric,
        REL_EXACT,
        "L_f adoptado de la fila 1 sobre el mínimo",
    );
}

#[test]
fn free_length_is_crossing_length_plus_margin_term() {
    // MB-13 = MB-11 + χ/sin(α + θ): el margen se suma sobre el seno, no sobre el largo de cruce.
    let (h, z, phi, theta, chi) = (10.0, 2.5, 33.0, 15.0, 2.0);
    let alpha_plus_theta = (critical_angle(phi) + theta).to_radians();
    let cross = crossing_length(h, z, phi, theta);
    let geom = unbonded(h, z, phi, theta, chi, 0.0).geometric;
    assert_close(
        geom,
        cross + chi / alpha_plus_theta.sin(),
        REL_EXACT,
        "L_f,geom = L_cruce + χ/sin(α+θ)",
    );
}

#[test]
fn fhwa_bond_length_rounds_up_to_9_m() {
    // FHWA: DL 445 kN, FS 2, 100 kN/m. Requerido 8,9 m (1 %); adoptado 9,0 m con paso 0,5 (exacta).
    let b = bond(445.0, 2.0, 100.0, 4.5, 12.0, Some(0.5));
    assert_close(b.required, 8.9, 0.01, "bulbo requerido (FHWA)");
    assert_close(b.adopted, 9.0, REL_EXACT, "bulbo adoptado (FHWA)");
    assert!(!b.exceeds_max);
    let raw = bond(445.0, 2.0, 100.0, 4.5, 12.0, None);
    assert_close(raw.adopted, 8.9, REL_EXACT, "bulbo sin redondeo (MB-25)");
}

#[test]
fn bond_at_exactly_the_maximum_is_not_exceeded() {
    // DL 600, FS 2, q 100: requerido 12,0 exacto; el tope es 12,0 (no hay deriva de coma flotante).
    let b = bond(600.0, 2.0, 100.0, 4.5, 12.0, Some(0.5));
    assert_close(b.required, 12.0, REL_EXACT, "bulbo requerido en el techo");
    assert_close(b.adopted, 12.0, REL_EXACT, "bulbo adoptado en el techo");
    assert!(!b.exceeds_max);
    let above = bond(601.0, 2.0, 100.0, 4.5, 12.0, Some(0.5));
    assert!(
        above.exceeds_max,
        "12,02 m con paso 0,5 sube a 12,5 y supera el máximo"
    );
    assert_close(
        above.adopted,
        12.5,
        REL_EXACT,
        "bulbo adoptado sobre el techo",
    );
}

#[test]
fn s1_bond_at_3_6_m_and_30_deg_exceeds_the_maximum() {
    // DL = TH2 del fixture · 3,6 / cos 30°; requerido ≈ 13,8 m > 12 m.
    let fx = fixture();
    let th2 = num(&fx["sintetico_s1"]["presiones"]["TH2"]);
    let dl = th2 * 3.6 / 30f64.to_radians().cos();
    let b = bond(dl, 2.0, 75.0, S1_BOND_MIN, S1_BOND_MAX, Some(S1_BOND_STEP));
    assert!(
        b.exceeds_max,
        "S1 a 3,6 m y 30° debe exceder el bulbo máximo"
    );
    assert!(b.required > S1_BOND_MAX);
}

#[test]
fn fhwa_row_two_needs_three_strands() {
    // DL 445 kN y SMTS 260,7 kN: 445 / (0,6 · 260,7) = 2,85, redondeado a 3 (MB-16).
    assert_eq!(strands(445.0, 260.7), 3);
}

#[test]
fn s1_initial_design_cover_governs_the_first_free_length() {
    // S1 con s 2,4 m y θ 15°: el recubrimiento alarga L_f1 hasta 6,43199892392194 y deja c en 4,5 (MB-15).
    let fx = fixture();
    let init = &fx["sintetico_s1"]["inicial"];
    let th1 = num(&fx["sintetico_s1"]["presiones"]["TH1"]);
    let s1 = &fx["sintetico_s1"]["entradas"];
    let h = num(&s1["H"]);
    let z1 = pair(&s1["z"])[0];
    let phi1 = num(&s1["phi"][0]);
    let dl1 = th1 * 2.4 / 15f64.to_radians().cos();
    let lb1 = bond(
        dl1,
        num(&s1["fs_bulbo"]),
        num(&s1["q_ult"]),
        S1_BOND_MIN,
        S1_BOND_MAX,
        Some(S1_BOND_STEP),
    )
    .adopted;
    let lf1 = unbonded(h, z1, phi1, 15.0, margin_auto(h), S1_FREE_MIN).adopted;
    let (lf1_fixed, cover) = cover_fix(z1, lf1, lb1, 15.0, S1_COVER_MIN)
        .expect("con θ 15° el recubrimiento es alcanzable");
    assert_close(
        lb1,
        num(&init["Lb"][0]),
        REL_FIXTURE,
        "bulbo 1 del diseño inicial",
    );
    assert_close(
        lf1_fixed,
        num(&init["Lf"][0]),
        REL_FIXTURE,
        "L_f1 del diseño inicial (recubrimiento)",
    );
    assert_close(
        cover,
        num(&init["recubrimiento"]),
        REL_FIXTURE,
        "recubrimiento del diseño inicial",
    );
    assert!(lf1_fixed > lf1, "el recubrimiento debe gobernar");
}

#[test]
fn theta_zero_unreachable_cover_is_an_error() {
    // MB-E4: con θ = 0, c = z₁; z₁ 1,8 < c_mín 4,5 es inviable.
    assert_eq!(
        cover_fix(1.8, 5.0, 8.0, 0.0, 4.5),
        Err(CoverError::Unreachable { cover: 1.8 })
    );
}

#[test]
fn theta_zero_reachable_cover_keeps_the_free_length() {
    // MB-E4: con θ = 0, z₁ 5,0 ≥ c_mín 4,5: L_f1 no cambia y c = z₁.
    assert_eq!(cover_fix(5.0, 5.3, 8.0, 0.0, 4.5), Ok((5.3, 5.0)));
    // Tolerancia de 1e-9 en el límite: c_mín − 5e-10 es alcanzable; c_mín − 2e-9, no.
    assert!(cover_fix(4.5 - 5e-10, 5.3, 8.0, 0.0, 4.5).is_ok());
    assert!(cover_fix(4.5 - 2e-9, 5.3, 8.0, 0.0, 4.5).is_err());
}

#[test]
fn s1_all_forty_five_alternatives_match_the_fixture() {
    let fx = fixture();
    let s1 = &fx["sintetico_s1"];
    let e = &s1["entradas"];
    let h = num(&e["H"]);
    let z = pair(&e["z"]);
    let phi1 = num(&e["phi"][0]);
    let fs = num(&e["fs_bulbo"]);
    let q_ult = num(&e["q_ult"]);
    let th = [num(&s1["presiones"]["TH1"]), num(&s1["presiones"]["TH2"])];
    let chi = margin_auto(h);
    let alts = s1["alternativas"]
        .as_array()
        .expect("lista de alternativas");
    assert_eq!(alts.len(), 45);

    let mut cover_governs = 0;
    let mut bond_exceeds = 0;
    for alt in alts {
        let s = num(&alt["s"]);
        let theta = num(&alt["theta"]);
        let who = format!("s {s} θ {theta}");
        let cos = theta.to_radians().cos();
        let sin = theta.to_radians().sin();
        let dl = [th[0] * s / cos, th[1] * s / cos];
        let fx_dl = pair(&alt["DL"]);
        let fx_v = pair(&alt["V"]);
        let fx_lf_geom = pair(&alt["Lf_geom"]);
        let fx_lb_req = pair(&alt["Lb_req"]);
        let fx_lb = pair(&alt["Lb"]);
        let fx_lcruce = pair(&alt["L_cruce"]);
        let fx_lf = pair(&alt["Lf"]);

        assert_close(chi, num(&alt["chi"]), REL_FIXTURE, &format!("margen {who}"));

        let mut free = [0.0; 2];
        let mut bonds = Vec::with_capacity(2);
        for (i, zi) in z.iter().enumerate() {
            assert_close(dl[i], fx_dl[i], REL_FIXTURE, &format!("DL{} {who}", i + 1));
            assert_close(
                dl[i] * sin,
                fx_v[i],
                REL_FIXTURE,
                &format!("V{} {who}", i + 1),
            );
            assert_close(
                crossing_length(h, *zi, phi1, theta),
                fx_lcruce[i],
                REL_FIXTURE,
                &format!("L_cruce{} {who}", i + 1),
            );
            let ub = unbonded(h, *zi, phi1, theta, chi, S1_FREE_MIN);
            assert_close(
                ub.geometric,
                fx_lf_geom[i],
                REL_FIXTURE,
                &format!("Lf_geom{} {who}", i + 1),
            );
            free[i] = ub.adopted;
            let bd = bond(
                dl[i],
                fs,
                q_ult,
                S1_BOND_MIN,
                S1_BOND_MAX,
                Some(S1_BOND_STEP),
            );
            assert_close(
                bd.required,
                fx_lb_req[i],
                REL_FIXTURE,
                &format!("Lb_req{} {who}", i + 1),
            );
            assert_close(
                bd.adopted,
                fx_lb[i],
                REL_FIXTURE,
                &format!("Lb{} {who}", i + 1),
            );
            assert_eq!(
                strands(dl[i], S1_SMTS) as f64,
                num(&alt["torones"][i]),
                "torones{} {who}",
                i + 1
            );
            bonds.push(bd);
        }

        let (lf1, cover) = cover_fix(z[0], free[0], bonds[0].adopted, theta, S1_COVER_MIN)
            .expect("con θ de la grilla el recubrimiento es alcanzable");
        if lf1 > free[0] {
            cover_governs += 1;
        }
        assert_close(lf1, fx_lf[0], REL_FIXTURE, &format!("Lf1 {who}"));
        assert_close(free[1], fx_lf[1], REL_FIXTURE, &format!("Lf2 {who}"));
        assert_close(
            cover,
            num(&alt["recubrimiento"]),
            REL_FIXTURE,
            &format!("recubrimiento {who}"),
        );

        let exceeds = bonds[0].exceeds_max || bonds[1].exceeds_max;
        let razones = alt["razones"].as_array().expect("razones");
        let fixture_exceeds = razones.iter().any(|r| r == "bulbo_mayor_que_maximo");
        assert_eq!(exceeds, fixture_exceeds, "bulbo sobre el máximo {who}");
        if exceeds {
            bond_exceeds += 1;
        }
    }

    assert_eq!(
        45 - bond_exceeds,
        num(&s1["factibles"]) as usize,
        "alternativas viables"
    );
    assert_eq!(bond_exceeds, 9, "inviables por bulbo");
    assert_eq!(
        cover_governs, 17,
        "alternativas donde gobierna el recubrimiento"
    );
}
