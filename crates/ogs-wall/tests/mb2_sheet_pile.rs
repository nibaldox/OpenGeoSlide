//! Tablestaca en voladizo de la Parte 2 (contrato MB §P2.4, TV-1 a TV-9; §P2.7: Das publicado, S3 con y sin agua).
//!
//! Las cifras publicadas de Das van como literales con su tolerancia relativa. Las cifras de S3 y de Das calculadas
//! por el oráculo se leen del fixture `oraculo_mb2.json` con `serde_json`, a 1e-9 relativo.

use ogs_wall::sheet_pile::{SheetPileInput, SheetPileResult, solve};
use serde_json::Value;

const ORACULO: &str = include_str!("data/oraculo_mb2.json");

/// Agua del oráculo (`gamma_w` por omisión de las entradas de Das y S3).
const GAMMA_W: f64 = 9.81;

fn fixture() -> Value {
    serde_json::from_str(ORACULO).expect("oraculo_mb2.json es JSON válido")
}

fn block<'a>(fx: &'a Value, name: &str) -> &'a Value {
    fx.get(name)
        .unwrap_or_else(|| panic!("falta el bloque {name}"))
}

fn num(v: &Value, key: &str) -> f64 {
    v[key]
        .as_f64()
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

/// Das (O7, publicado): `(clave del oráculo, cifra publicada, tolerancia relativa)`, las 16 de la tabla del plan.
const DAS_PUBLISHED: [(&str, f64, f64); 16] = [
    ("Ka", 0.307, 0.002),
    ("Kp", 3.25, 0.002),
    ("sigma1", 9.763, 0.002),
    ("sigma2", 18.53, 0.002),
    ("L3", 0.66, 0.01),
    ("P", 58.32, 0.005),
    ("zbar", 2.23, 0.005),
    ("sigma5", 214.66, 0.005),
    ("A1", 7.66, 0.005),
    ("A2", 16.65, 0.005),
    ("A3", 151.93, 0.01),
    ("A4", 230.72, 0.01),
    ("L4", 4.8, 0.015),
    ("D", 5.46, 0.015),
    ("z_prima", 2.04, 0.005),
    ("Mmax", 209.39, 0.005),
];

/// Das: L₁ = 2 m, L₂ = 3 m, γ = 15,9, γ_sat = 19,33 kN/m³, φ′ = 32°, FS_p = 1.
fn das_input() -> SheetPileInput {
    SheetPileInput {
        l1: 2.0,
        l2: 3.0,
        gamma: 15.9,
        gamma_submerged: 19.33 - GAMMA_W,
        phi_deg: 32.0,
        fs_passive: 1.0,
    }
}

/// Cifra de Das del oráculo para la clave `key` de la tabla de comparación.
fn das_value(r: &SheetPileResult, key: &str) -> f64 {
    match key {
        "Ka" => r.ka,
        "Kp" => r.kp_design,
        "sigma1" => r.sigma1,
        "sigma2" => r.sigma2,
        "L3" => r.l3,
        "P" => r.p,
        "zbar" => r.zbar,
        "sigma5" => r.sigma5,
        "A1" => r.a1,
        "A2" => r.a2,
        "A3" => r.a3,
        "A4" => r.a4,
        "L4" => r.l4,
        "D" => r.embedment,
        "z_prima" => r.z_prime,
        "Mmax" => r.max_moment,
        other => panic!("clave de Das sin campo: {other}"),
    }
}

/// Entradas de S3 con agua (`gamma_w` del bloque) y el FS del pasivo: `γ′ = γ_sat − γ_w`.
fn s3_water_input(entradas: &Value, fs: f64) -> SheetPileInput {
    let gamma_w = num(entradas, "gamma_w");
    SheetPileInput {
        l1: num(entradas, "L1"),
        l2: num(entradas, "L2"),
        gamma: num(entradas, "gamma"),
        gamma_submerged: num(entradas, "gamma_sat") - gamma_w,
        phi_deg: num(entradas, "phi"),
        fs_passive: fs,
    }
}

/// S3 sin agua: L₂ = 0 y γ′ = γ.
fn s3_dry_input(entradas: &Value, fs: f64) -> SheetPileInput {
    SheetPileInput {
        l1: num(entradas, "L1"),
        l2: 0.0,
        gamma: num(entradas, "gamma"),
        gamma_submerged: num(entradas, "gamma"),
        phi_deg: num(entradas, "phi"),
        fs_passive: fs,
    }
}

/// Compara cada cifra del bloque de S3 del oráculo (`sintetico_s3_*`) con la salida, a 1e-9 relativo.
fn compare_block(name: &str, r: &SheetPileResult, want: &Value) {
    let fields = [
        ("Ka", r.ka),
        ("Kp", r.kp_design),
        ("gamma_sumergido", r.gamma_submerged),
        ("sigma1", r.sigma1),
        ("sigma2", r.sigma2),
        ("L3", r.l3),
        ("P", r.p),
        ("zbar", r.zbar),
        ("sigma5", r.sigma5),
        ("A1", r.a1),
        ("A2", r.a2),
        ("A3", r.a3),
        ("A4", r.a4),
        ("L4", r.l4),
        ("D", r.embedment),
        ("sigma3", r.sigma3),
        ("sigma4", r.sigma4),
        ("L5", r.l5),
        ("z_prima", r.z_prime),
        ("z_Mmax_desde_coronamiento", r.max_moment_depth),
        ("Mmax", r.max_moment),
    ];
    for (key, got) in fields {
        same(&format!("{name}.{key}"), got, num(want, key));
    }
    same(
        &format!("{name}.largo_total"),
        r.l1 + r.l2 + r.embedment,
        num(want, "largo_total"),
    );
    let points = want["diagrama"].as_array().expect("diagrama es un arreglo");
    assert_eq!(points.len(), 6, "{name}: el diagrama tiene seis puntos");
    for (i, point) in points.iter().enumerate() {
        let z = point[0].as_f64().expect("z del diagrama");
        let p = point[1].as_f64().expect("p del diagrama");
        same(&format!("{name}.diagrama[{i}].z"), r.diagram[i][0], z);
        same(&format!("{name}.diagrama[{i}].p"), r.diagram[i][1], p);
    }
}

/// TV-9: los residuos de la presión neta, con las tolerancias de §P2.4.
fn assert_residuals(name: &str, r: &SheetPileResult, height_plus_d: f64) {
    let res = r.residuals;
    assert!(
        res.force.abs() < 1e-9 * r.p,
        "{name}: fuerza residual {} (límite {})",
        res.force,
        1e-9 * r.p
    );
    assert!(
        res.moment_at_toe.abs() < 1e-9 * r.p * height_plus_d,
        "{name}: momento al pie residual {}",
        res.moment_at_toe
    );
    assert!(
        res.shear_at_max_moment.abs() < 1e-9 * r.p,
        "{name}: corte en M_máx residual {}",
        res.shear_at_max_moment
    );
    assert!(
        res.max_moment_integrated.abs() <= 1e-9 * r.max_moment,
        "{name}: M_máx integrado menos cerrado {} (M_máx {})",
        res.max_moment_integrated,
        r.max_moment
    );
}

#[test]
fn das_published_values_within_their_tolerance() {
    let r = solve(&das_input());
    for (key, published, tol) in DAS_PUBLISHED {
        let got = das_value(&r, key);
        assert!(
            close(got, published, tol),
            "Das {key}: {got} frente a {published} (tolerancia {tol})"
        );
    }
}

#[test]
fn das_l4_against_the_published_quartic_root() {
    // El libro redondea L₄ a 4,8 m por tanteo; la raíz de su cuártica publicada es 4,747 m (O7, 0,3 %).
    let r = solve(&das_input());
    assert!(
        close(r.l4, 4.747, 0.003),
        "L₄ {} frente a la raíz publicada 4,747",
        r.l4
    );
}

#[test]
fn das_matches_the_regression_block_to_1e9() {
    let fx = fixture();
    let want = block(&fx, "das_tablestaca_en_arena");
    let r = solve(&das_input());
    let comparacion = want["comparacion"]
        .as_object()
        .expect("comparacion es un objeto");
    for (key, entry) in comparacion {
        same(
            &format!("das.{key}"),
            das_value(&r, key),
            num(entry, "calculado"),
        );
    }
    assert_eq!(comparacion.len(), 16, "el bloque de Das trae 16 cifras");
    assert_residuals("das", &r, 5.0 + r.embedment);
}

#[test]
fn s3_with_water_fs_1_matches_the_fixture() {
    let fx = fixture();
    let bloque = block(&fx, "sintetico_s3_tablestaca");
    let want = &bloque["fs_1"];
    let r = solve(&s3_water_input(&bloque["entradas"], 1.0));
    compare_block("s3 agua FS 1", &r, want);
    assert_residuals(
        "s3 agua FS 1",
        &r,
        num(&bloque["entradas"], "L1") + num(&bloque["entradas"], "L2") + r.embedment,
    );
    let integrated = r.max_moment + r.residuals.max_moment_integrated;
    same(
        "s3 agua FS 1: Mmax_numerico",
        integrated,
        num(&want["residuos"], "Mmax_numerico"),
    );
}

#[test]
fn s3_with_water_fs_1_5_matches_the_fixture() {
    let fx = fixture();
    let bloque = block(&fx, "sintetico_s3_tablestaca");
    let want = &bloque["fs_pasivo_1_5"];
    let r = solve(&s3_water_input(&bloque["entradas"], 1.5));
    compare_block("s3 agua FS 1,5", &r, want);
    assert_residuals(
        "s3 agua FS 1,5",
        &r,
        num(&bloque["entradas"], "L1") + num(&bloque["entradas"], "L2") + r.embedment,
    );
    let integrated = r.max_moment + r.residuals.max_moment_integrated;
    same(
        "s3 agua FS 1,5: Mmax_numerico",
        integrated,
        num(&want["residuos"], "Mmax_numerico"),
    );
}

#[test]
fn reducing_the_passive_factor_lengthens_the_sheet_pile() {
    let fx = fixture();
    let bloque = block(&fx, "sintetico_s3_tablestaca");
    let fs1 = solve(&s3_water_input(&bloque["entradas"], 1.0));
    let fs15 = solve(&s3_water_input(&bloque["entradas"], 1.5));
    assert!(
        fs15.embedment > fs1.embedment,
        "con FS_p 1,5 la ficha ({}) debe ser mayor que con FS_p 1 ({})",
        fs15.embedment,
        fs1.embedment
    );
}

#[test]
fn s3_dry_matches_the_fixture_with_gamma_submerged_equal_gamma() {
    let fx = fixture();
    let bloque = block(&fx, "sintetico_s3_seco");
    let r = solve(&s3_dry_input(&bloque["entradas"], 1.0));
    assert_eq!(r.l2, 0.0, "sin agua, L₂ = 0");
    assert_eq!(
        r.gamma_submerged,
        num(&bloque["entradas"], "gamma"),
        "sin agua, γ′ = γ"
    );
    assert_eq!(r.sigma1, r.sigma2, "con L₂ = 0, σ′₁ = σ′₂");
    compare_block("s3 seco", &r, &bloque["fs_1"]);
    assert_residuals("s3 seco", &r, 4.5 + r.embedment);
    let integrated = r.max_moment + r.residuals.max_moment_integrated;
    same(
        "s3 seco: Mmax_numerico",
        integrated,
        num(&bloque["fs_1"]["residuos"], "Mmax_numerico"),
    );
}

#[test]
fn dry_diagram_repeats_the_point_at_the_water_level() {
    // TV-4 y §P2.4: sin agua, (L₁, σ′₁) coincide con (L₁+L₂, σ′₂) y se informa igual (seis puntos).
    let fx = fixture();
    let bloque = block(&fx, "sintetico_s3_seco");
    let r = solve(&s3_dry_input(&bloque["entradas"], 1.0));
    assert_eq!(
        r.diagram[1], r.diagram[2],
        "los puntos 2 y 3 del diagrama coinciden"
    );
    assert_eq!(
        r.diagram[0],
        [0.0, 0.0],
        "el primer punto del diagrama es el origen"
    );
}

#[test]
fn quartic_root_satisfies_tv6_with_its_coefficients() {
    // TV-6: L₄⁴ + A₁L₄³ − A₂L₄² − A₃L₄ − A₄ = 0, evaluado con los coeficientes de la salida.
    let r = solve(&das_input());
    let x = r.l4;
    let q = x.powi(4) + r.a1 * x.powi(3) - r.a2 * x.powi(2) - r.a3 * x - r.a4;
    let scale =
        x.powi(4) + r.a1.abs() * x.powi(3) + r.a2.abs() * x.powi(2) + r.a3.abs() * x + r.a4.abs();
    assert!(
        q.abs() <= 1e-9 * scale,
        "residuo de la cuártica {q} (escala {scale})"
    );
}
