//! Muro en voladizo de la Parte 2 (contrato MB P2.3, MV-1 a MV-6; §P2.7: O10 a O14 y O11).
//!
//! Las entradas son las del fixture `oraculo_mb2.json` (`sintetico_s2_muro`, `craig_ejemplo_6_4`,
//! `bs8110_ejemplo_3_16` y `asdip_ejemplo_2`), leídas con `serde_json`. Las cifras publicadas van con su tolerancia
//! relativa; las calculadas por el oráculo, a 1e-9 relativo salvo que se diga otra cosa.

use std::f64::consts::FRAC_PI_2;

use ogs_wall::earth::{coulomb_ka, coulomb_kp, rankine_ka, rankine_kp};
use ogs_wall::retaining::{Case, CaseId, Geometry, Options, Soil, cases, passive_wedge, weights};
use serde_json::Value;

const ORACULO: &str = include_str!("data/oraculo_mb2.json");

fn fixture() -> Value {
    serde_json::from_str(ORACULO).expect("oraculo_mb2.json es JSON válido")
}

fn block<'a>(fx: &'a Value, name: &str) -> &'a Value {
    fx.get(name)
        .unwrap_or_else(|| panic!("falta el bloque {name}"))
}

fn num(v: &Value, key: &str) -> f64 {
    v.get(key)
        .and_then(Value::as_f64)
        .unwrap_or_else(|| panic!("falta el número {key}"))
}

/// `|a − b| ≤ rel·|b|`.
fn close(a: f64, b: f64, rel: f64) -> bool {
    (a - b).abs() <= rel * b.abs()
}

/// 1e-9 relativo al fixture, con un suelo absoluto de 1e-12 para las cifras que valen cero.
fn same(name: &str, got: f64, want: f64) {
    assert!(
        (got - want).abs() <= 1e-9 * want.abs() + 1e-12,
        "{name}: {got} frente a {want}"
    );
}

fn soil(v: &Value) -> Soil {
    Soil {
        unit_weight: num(v, "gamma"),
        friction_angle: num(v, "phi"),
        cohesion: num(v, "c"),
    }
}

/// Geometría del bloque. Sin llave cuando `key_d` es 0 (Craig, BS 8110 y ASDIP no tienen llave).
fn geometry(e: &Value) -> Geometry {
    let depth = num(e, "key_d");
    Geometry {
        stem_height: num(e, "stem_h"),
        stem_thickness: num(e, "stem_t"),
        base_thickness: num(e, "base_t"),
        toe: num(e, "toe"),
        heel: num(e, "heel"),
        key: (depth > 0.0).then(|| (depth, num(e, "key_w"), num(e, "key_offset"))),
        unit_weight: num(e, "gamma_c"),
    }
}

/// `D_p` de MV-3 con `to_key_bottom`: el recubrimiento frontal más la profundidad de la llave (0 sin llave).
fn passive_depth(e: &Value) -> f64 {
    num(e, "front_cover") + num(e, "key_d")
}

/// Opciones del bloque: los δ que resolvió el oráculo, la sobrecarga de `entradas` (0 si no la trae) y ρ = 1.
fn options(block: &Value) -> Options {
    let e = &block["entradas"];
    Options {
        delta_active: num(block, "delta_activo"),
        delta_base: num(block, "delta_base"),
        base_adhesion: 0.0,
        surcharge: e.get("sobrecarga").and_then(Value::as_f64).unwrap_or(0.0),
        passive_depth: passive_depth(e),
        passive_reduction: 1.0,
    }
}

/// Entradas completas de un bloque: geometría, relleno, fundación y opciones.
fn inputs(block: &Value) -> (Geometry, Soil, Soil, Options) {
    let e = &block["entradas"];
    (
        geometry(e),
        soil(&e["relleno"]),
        soil(&e["fundacion"]),
        options(block),
    )
}

/// Nombre del oráculo (`pesos[].parte`) → nombre del informe (P2.6).
fn part_name(oracle: &str) -> &'static str {
    match oracle {
        "vastago" => "stem",
        "losa" => "base",
        "llave" => "key",
        "suelo_sobre_talon" => "soil_over_heel",
        other => panic!("parte sin nombre en el informe: {other}"),
    }
}

/// Compara todas las magnitudes de un caso con el bloque del fixture, con los nombres del oráculo (P2.7).
/// `PQ_h` y `PQ_v` faltan sin sobrecarga: entonces el caso debe dar 0 (MB-E7).
fn same_case(name: &str, case: &Case, want: &Value) {
    let magnitudes = [
        ("PA_h", case.active_h),
        ("PA_v", case.active_v),
        ("PP_h", case.passive_h),
        ("PP_v", case.passive_v),
        ("N", case.normal),
        (
            "FS_deslizamiento",
            case.fs_sliding.expect("N > 0 en el bloque"),
        ),
        (
            "FS_deslizamiento_sin_pasivo",
            case.fs_sliding_without_passive,
        ),
        ("M_resistente", case.resisting_moment),
        ("M_volcante", case.overturning_moment),
        ("FS_volcamiento", case.fs_overturning),
    ];
    for (key, got) in magnitudes {
        same(&format!("{name}.{key}"), got, num(want, key));
    }
    for (key, got) in [("PQ_h", case.surcharge_h), ("PQ_v", case.surcharge_v)] {
        let expected = want.get(key).and_then(Value::as_f64).unwrap_or(0.0);
        same(&format!("{name}.{key}"), got, expected);
    }
}

/// Los tres casos de un bloque contra `cases`, en su orden (P2.6): `rankine`, `coulomb_corresponding_states`
/// y `coulomb_wedge_without_adhesion` (las claves del oráculo son coulomb_estados_correspondientes y coulomb_cuna_sin_adhesion). Solo el de la cuña trae `wedge_angle`.
fn check_cases(name: &str, block: &Value) -> [Case; 3] {
    let (g, backfill, foundation, o) = inputs(block);
    let out = cases(&g, &backfill, &foundation, &o);
    assert_eq!(out[0].id, CaseId::Rankine);
    assert_eq!(out[1].id, CaseId::CoulombCorrespondingStates);
    assert_eq!(out[2].id, CaseId::CoulombWedgeWithoutAdhesion);
    same_case(&format!("{name} rankine"), &out[0], &block["rankine"]);
    same_case(
        &format!("{name} coulomb_corresponding_states"),
        &out[1],
        &block["coulomb_estados_correspondientes"],
    );
    same_case(
        &format!("{name} coulomb_wedge_without_adhesion"),
        &out[2],
        &block["coulomb_cuna_sin_adhesion"],
    );
    assert_eq!(out[0].wedge_angle, None, "{name}: Rankine no lleva θ");
    assert_eq!(out[1].wedge_angle, None, "{name}: MV-4a no lleva θ");
    // MB-E11: la cuña solo existe con pasivo (D_p > 1e-12); sin él, θ = null.
    if o.passive_depth > NO_WEDGE_DEPTH {
        assert!(out[2].wedge_angle.is_some(), "{name}: la cuña lleva θ");
    } else {
        assert_eq!(out[2].wedge_angle, None, "{name}: sin pasivo no hay cuña");
    }
    out
}

/// Umbral de MB-E11: con `D_p` menor o igual que esto no hay cuña pasiva.
const NO_WEDGE_DEPTH: f64 = 1e-12;

/// MB-E11: con `D_p = 0` no hay cuña. El caso de la cuña da `wedge_angle` nulo y `P_Ph = P_Pv = 0` en los tres casos.
fn assert_no_wedge(name: &str, out: &[Case; 3]) {
    assert_eq!(out[2].wedge_angle, None, "{name}: sin cuña, θ = null");
    for case in out {
        assert_eq!(case.passive_h, 0.0, "{name} {:?}: P_Ph nulo", case.id);
        assert_eq!(case.passive_v, 0.0, "{name} {:?}: P_Pv nulo", case.id);
    }
}

/// Magnitud publicada de una clave de `comparacion` (O12 a O14), a partir del caso de Rankine.
fn published_value(key: &str, case: &Case) -> f64 {
    match key {
        "V" => case.normal,
        "M_V" => case.resisting_moment,
        "P_A" => case.active_h,
        "H_total" => case.active_h + case.surcharge_h,
        "M_H" => case.overturning_moment,
        "P_q" => case.surcharge_h,
        "FS_volcamiento" => case.fs_overturning,
        "FS_deslizamiento_sin_pasivo" => case.fs_sliding_without_passive,
        other => panic!("clave de comparación sin correspondencia: {other}"),
    }
}

/// Cada `comparacion` del bloque: el valor publicado con su tolerancia y el calculado a 1e-9.
fn check_published(name: &str, block: &Value, case: &Case, keys: usize) {
    let comparacion = block["comparacion"]
        .as_object()
        .unwrap_or_else(|| panic!("{name}: falta comparacion"));
    assert_eq!(
        comparacion.len(),
        keys,
        "{name}: número de cifras publicadas"
    );
    for (key, entry) in comparacion {
        let got = published_value(key, case);
        let calculated = num(entry, "calculado");
        let published = num(entry, "publicado");
        let tolerance = num(entry, "tolerancia_relativa");
        assert!(
            close(got, published, tolerance),
            "{name}: {key} = {got} frente a {published} (tolerancia {tolerance})"
        );
        same(&format!("{name}: {key}"), got, calculated);
    }
}

#[test]
fn s2_weights_arms_and_totals_match_the_fixture() {
    let fx = fixture();
    let s2 = block(&fx, "sintetico_s2_muro");
    let e = &s2["entradas"];
    let (g, backfill) = (geometry(e), soil(&e["relleno"]));
    let parts = weights(&g, &backfill);

    // MV-1 con llave: vástago, losa, llave y suelo sobre el talón, en el orden del oráculo.
    let want = s2["pesos"].as_array().expect("pesos es un arreglo");
    assert_eq!(parts.len(), want.len(), "cuatro partes con llave");
    for (part, expected) in parts.iter().zip(want) {
        let name = part_name(expected["parte"].as_str().expect("parte es texto"));
        assert_eq!(part.0, name);
        same(&format!("{name} peso"), part.1, num(expected, "W"));
        same(&format!("{name} brazo"), part.2, num(expected, "brazo"));
    }
    let total: f64 = parts.iter().map(|p| p.1).sum();
    let moment: f64 = parts.iter().map(|p| p.1 * p.2).sum();
    same("W", total, num(s2, "W"));
    same("M_W", moment, num(s2, "M_W"));

    // B no tiene función propia: el brazo de la losa es B/2.
    let base_arm = parts.iter().find(|p| p.0 == "base").expect("hay losa").2;
    same("B", 2.0 * base_arm, num(s2, "B"));

    // D_pasivo = recubrimiento + profundidad de la llave (MV-3, to_key_bottom).
    same("D_pasivo", passive_depth(e), num(s2, "D_pasivo"));
}

#[test]
fn s2_coefficients_and_adhesion_match_the_fixture() {
    let fx = fixture();
    let s2 = block(&fx, "sintetico_s2_muro");
    let (phi1, phi2) = (34.0, 30.0);
    let (da, db) = (num(s2, "delta_activo"), num(s2, "delta_base"));

    same("K_A_rankine", rankine_ka(phi1), num(s2, "K_A_rankine"));
    same("K_P_rankine", rankine_kp(phi2), num(s2, "K_P_rankine"));
    same("K_A_coulomb", coulomb_ka(phi1, da), num(s2, "K_A_coulomb"));
    same("K_P_coulomb", coulomb_kp(phi2, db), num(s2, "K_P_coulomb"));
    same(
        "K_Ph_coulomb",
        coulomb_kp(phi2, db) * db.to_radians().cos(),
        num(s2, "K_Ph_coulomb"),
    );
    // δ del documento: razón 2/3 del φ′ (wall_friction_ratio y base_friction_ratio).
    same("delta_activo", 2.0 / 3.0 * phi1, da);
    same("delta_base", 2.0 / 3.0 * phi2, db);

    // Adhesión de MV-4a: c′₂·tan δ_b / tan φ′₂, y la misma sale de P_Pv = P_Ph·tan δ_b + a·D_p.
    let e = &s2["entradas"];
    let c2 = num(&e["fundacion"], "c");
    let adhesion = c2 * db.to_radians().tan() / phi2.to_radians().tan();
    same(
        "adhesion_estados_correspondientes",
        adhesion,
        num(s2, "adhesion_estados_correspondientes"),
    );
    let (g, backfill, foundation, o) = inputs(s2);
    let out = cases(&g, &backfill, &foundation, &o);
    let from_case = (out[1].passive_v - out[1].passive_h * db.to_radians().tan()) / o.passive_depth;
    same("a desde P_Pv de MV-4a", from_case, adhesion);
}

#[test]
fn s2_three_cases_match_the_fixture_in_every_magnitude() {
    let fx = fixture();
    let s2 = block(&fx, "sintetico_s2_muro");
    let out = check_cases("S2", s2);

    // H (MV-6, con la presión de Rankine sin sobrecarga): M_volcante = P_Ah·H/3.
    same(
        "H",
        3.0 * out[0].overturning_moment / out[0].active_h,
        num(s2, "H"),
    );
    // Rankine sin sobrecarga: N = W (no hay componente vertical del empuje ni de la sobrecarga).
    same("N de Rankine = W", out[0].normal, num(s2, "W"));
    // θ de la cuña (MV-4b, sin adhesión) contra el fixture.
    same(
        "theta de la cuña",
        out[2].wedge_angle.expect("la cuña lleva θ"),
        num(&s2["cuna_pasiva"]["sin_adhesion"], "theta"),
    );
}

#[test]
fn wedge_with_mv4a_adhesion_reproduces_mv4a() {
    let fx = fixture();
    let s2 = block(&fx, "sintetico_s2_muro");
    let e = &s2["entradas"];
    let (phi2, db) = (30.0, num(s2, "delta_base"));
    let (g2, c2, dp) = (
        num(&e["fundacion"], "gamma"),
        num(&e["fundacion"], "c"),
        passive_depth(e),
    );
    let adhesion = num(s2, "adhesion_estados_correspondientes");

    let (ph, pv, theta) = passive_wedge(phi2, db, g2, c2, dp, adhesion);
    let want = &s2["cuna_pasiva"]["con_adhesion"];
    same("cuña con adhesión: P_Ph", ph, num(want, "PP_h"));
    same("cuña con adhesión: P_Pv", pv, num(want, "PP_v"));
    same("cuña con adhesión: theta", theta, num(want, "theta"));

    // La misma cifra sale del caso de MV-4a (estados correspondientes).
    let (g, backfill, foundation, o) = inputs(s2);
    let mv4a = cases(&g, &backfill, &foundation, &o)[1];
    same("MV-4a frente a la cuña: P_Ph", mv4a.passive_h, ph);
    same("MV-4a frente a la cuña: P_Pv", mv4a.passive_v, pv);
}

#[test]
fn wedge_without_adhesion_is_the_minimum_over_theta() {
    // Mínimo sobre una grilla fina de θ en (1e-6, π/2 − φ′₂ − δ_b − 1e-6): la sección áurea no da menos.
    let (phi, delta, gamma, c, depth, adhesion) = (30.0_f64, 20.0_f64, 19.5, 8.0, 0.9, 0.0);
    let (f, d) = (phi.to_radians(), delta.to_radians());
    let ph = |theta: f64| {
        let t = (theta + f).tan();
        let w = gamma * depth * depth / (2.0 * theta.tan());
        let cl = c * depth / theta.sin();
        ((w + adhesion * depth + cl * theta.sin()) * t + cl * theta.cos()) / (1.0 - d.tan() * t)
    };
    let (lo, hi) = (1e-6, FRAC_PI_2 - f - d - 1e-6);
    let n = 200_000;
    let grid_min = (0..=n)
        .map(|i| ph(lo + (hi - lo) * i as f64 / n as f64))
        .fold(f64::INFINITY, f64::min);
    let (p, _, _) = passive_wedge(phi, delta, gamma, c, depth, adhesion);
    assert!(
        p <= grid_min * (1.0 + 1e-9),
        "la cuña no es el mínimo: {p} frente a la grilla {grid_min}"
    );
    assert!(
        (grid_min - p) <= 1e-6 * p,
        "la grilla y la cuña difieren: {grid_min} frente a {p}"
    );
}

#[test]
fn passive_wedge_without_depth_is_null() {
    let (p, pv, _) = passive_wedge(30.0, 20.0, 19.5, 8.0, 0.0, 0.0);
    assert_eq!(p, 0.0);
    assert_eq!(pv, 0.0);
}

#[test]
fn zero_foundation_cohesion_makes_both_coulomb_variants_coincide() {
    // Con c′₂ = 0 la cuña sin adhesión (MV-4b) y el pasivo de estados correspondientes (MV-4a) dan lo mismo:
    // la cuña plana de Coulomb es el coeficiente de Coulomb.
    let fx = fixture();
    let s2 = block(&fx, "sintetico_s2_muro");
    let (g, backfill, mut foundation, o) = inputs(s2);
    foundation.cohesion = 0.0;
    let out = cases(&g, &backfill, &foundation, &o);
    same(
        "PP_h: cuña frente a MV-4a con c′₂ = 0",
        out[2].passive_h,
        out[1].passive_h,
    );
    same(
        "PP_v: cuña frente a MV-4a con c′₂ = 0",
        out[2].passive_v,
        out[1].passive_v,
    );
    same(
        "FS: cuña frente a MV-4a con c′₂ = 0",
        out[2].fs_sliding.expect("N > 0 en el bloque"),
        out[1].fs_sliding.expect("N > 0 en el bloque"),
    );
}

#[test]
fn passive_reduction_lowers_the_sliding_factor_and_not_the_overturning() {
    let fx = fixture();
    let s2 = block(&fx, "sintetico_s2_muro");
    let (g, backfill, foundation, mut o) = inputs(s2);
    let full = cases(&g, &backfill, &foundation, &o);
    o.passive_reduction = 0.5;
    let reduced = cases(&g, &backfill, &foundation, &o);
    let base_arm = weights(&g, &backfill)
        .iter()
        .find(|p| p.0 == "base")
        .expect("hay losa")
        .2;
    let b = 2.0 * base_arm;
    let tan_db = o.delta_base.to_radians().tan();

    for (f, r) in full.iter().zip(&reduced) {
        assert!(
            r.fs_sliding.unwrap() < f.fs_sliding.unwrap(),
            "ρ baja el FS al deslizamiento ({:?})",
            r.id
        );
        // MV-5: ρ multiplica solo P_Ph en el numerador; N, P_Ph y P_Pv se informan sin reducir.
        let expected = (f.normal * tan_db + o.base_adhesion * b + 0.5 * f.passive_h)
            / (f.active_h + f.surcharge_h);
        same(
            &format!("FS con ρ = 0,5 ({:?})", r.id),
            r.fs_sliding.unwrap(),
            expected,
        );
        same("N sin cambio", r.normal, f.normal);
        same("P_Ph sin cambio", r.passive_h, f.passive_h);
        same(
            "FS sin pasivo sin cambio",
            r.fs_sliding_without_passive,
            f.fs_sliding_without_passive,
        );
        same(
            "FS de volcamiento sin cambio",
            r.fs_overturning,
            f.fs_overturning,
        );
    }
}

#[test]
fn base_adhesion_adds_its_resistance_to_the_sliding_factor() {
    let fx = fixture();
    let s2 = block(&fx, "sintetico_s2_muro");
    let (g, backfill, foundation, mut o) = inputs(s2);
    let base = cases(&g, &backfill, &foundation, &o);
    let base_arm = weights(&g, &backfill)
        .iter()
        .find(|p| p.0 == "base")
        .expect("hay losa")
        .2;
    o.base_adhesion = 10.0;
    let with_adhesion = cases(&g, &backfill, &foundation, &o);
    for (b0, b1) in base.iter().zip(&with_adhesion) {
        let driving = b0.active_h + b0.surcharge_h;
        same(
            "c_a·B/(P_Ah + P_qh) en el FS sin pasivo",
            b1.fs_sliding_without_passive - b0.fs_sliding_without_passive,
            10.0 * 2.0 * base_arm / driving,
        );
    }
}

#[test]
fn without_key_the_passive_depth_is_the_front_cover() {
    // Sin llave, key.depth = 0 y D_p = recubrimiento (MV-3). El pasivo de Rankine con esa profundidad.
    let fx = fixture();
    let s2 = block(&fx, "sintetico_s2_muro");
    let e = &s2["entradas"];
    let mut g = geometry(e);
    g.key = None;
    let front = num(e, "front_cover");
    let (kp, gamma2, c2) = (
        rankine_kp(30.0),
        num(&e["fundacion"], "gamma"),
        num(&e["fundacion"], "c"),
    );
    let mut o = options(s2);
    o.passive_depth = front;
    let backfill = soil(&e["relleno"]);
    let foundation = soil(&e["fundacion"]);
    let out = cases(&g, &backfill, &foundation, &o);
    let expected = 0.5 * kp * gamma2 * front * front + 2.0 * c2 * kp.sqrt() * front;
    same(
        "PP_h de Rankine con D_p = recubrimiento",
        out[0].passive_h,
        expected,
    );
    // Sin llave, el informe no tiene la pieza «llave».
    assert!(weights(&g, &backfill).iter().all(|p| p.0 != "key"));
}

#[test]
fn craig_6_4_published_and_calculated() {
    let fx = fixture();
    let craig = block(&fx, "craig_ejemplo_6_4");
    let out = check_cases("Craig 6.4", craig);
    // Ejemplo (a) con pasivo despreciado: D_p = 0, sin cuña y con pasivo nulo en los tres casos (MV-3, MV-4a, MV-4b).
    assert_no_wedge("Craig 6.4", &out);
    // V = W: el peso de la sobrecarga sobre el talón no entra (D14, como Craig).
    same(
        "N = W (sin peso de la sobrecarga)",
        out[0].normal,
        num(craig, "W"),
    );
    check_published("Craig 6.4", craig, &out[0], 8);
}

#[test]
fn bs8110_3_16_published_and_calculated() {
    let fx = fixture();
    let bs = block(&fx, "bs8110_ejemplo_3_16");
    let out = check_cases("BS 8110 3.16", bs);
    assert_no_wedge("BS 8110 3.16", &out);
    check_published("BS 8110 3.16", bs, &out[0], 2);
}

#[test]
fn asdip_2_0_published_and_calculated() {
    let fx = fixture();
    let asdip = block(&fx, "asdip_ejemplo_2");
    let out = check_cases("ASDIP 2.0", asdip);
    assert_no_wedge("ASDIP 2.0", &out);
    check_published("ASDIP 2.0", asdip, &out[0], 2);
}

#[test]
fn wedge_case_needs_a_passive_depth_above_1e_minus_12() {
    // MB-E11: D_p ≤ 1e-12 no tiene cuña (θ = null, sin búsqueda); por encima del umbral, sí hay θ y pasivo.
    let fx = fixture();
    let s2 = block(&fx, "sintetico_s2_muro");
    let (g, backfill, foundation, mut o) = inputs(s2);
    for depth in [0.0, 1e-13, NO_WEDGE_DEPTH] {
        o.passive_depth = depth;
        let out = cases(&g, &backfill, &foundation, &o);
        assert_eq!(out[2].wedge_angle, None, "D_p = {depth}: sin cuña");
        assert_eq!(out[2].passive_h, 0.0, "D_p = {depth}: P_Ph nulo");
        assert_eq!(out[2].passive_v, 0.0, "D_p = {depth}: P_Pv nulo");
    }
    o.passive_depth = 1e-9;
    let out = cases(&g, &backfill, &foundation, &o);
    assert!(out[2].wedge_angle.is_some(), "D_p = 1e-9 lleva cuña");
    assert!(out[2].passive_h.is_finite() && out[2].passive_h > 0.0);
}

#[test]
fn s2_base_width_and_height_are_exact() {
    // P2.3: B = toe + espesor del vástago + talón = 0,8 + 0,4 + 1,6 = 2,8; H = h del vástago + losa = 3,6 + 0,5 = 4,1.
    let fx = fixture();
    let s2 = block(&fx, "sintetico_s2_muro");
    let g = geometry(&s2["entradas"]);
    assert!(
        (g.base_width() - 2.8).abs() <= 1e-12,
        "B = {}",
        g.base_width()
    );
    assert!((g.height() - 4.1).abs() <= 1e-12, "H = {}", g.height());
    assert!((g.base_width() - num(s2, "B")).abs() <= 1e-12);
    assert!((g.height() - num(s2, "H")).abs() <= 1e-12);
}
