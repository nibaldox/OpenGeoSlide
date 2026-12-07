//! AG-W1c, E20k: la cuarta revisión de cierre del TPS (extrapolación).
//!
//! Contramodelos del coordinador (`closure_r5.rs`) y del revisor, con el oráculo de 100 dígitos de
//! `verification/tools/generate_ag_w1c_e20k_oracle.py` sobre los mismos bits `f64` de la entrada:
//!
//! 1. **Centrado de valores.** `rhs = (v − value_shift)/value_scale` se redondeaba antes de calcular los residuos:
//!    la perturbación `O(ε)` del lado derecho era invisible para el residuo y, con sondeos casi colineales, el
//!    dominio del polinomio (`scale[1] = dy`) la amplificaba por `|q_y/dy|` en la extrapolación.
//! 2. **Bloque polinómico.** Al ensamblar, las coordenadas `hats` del polinomio ignoraban la parte baja de la
//!    diferencia con el origen (`xy_lo`), que la consulta sí usa.
//! 3. **Procedencia de `floor_norm`** (prueba interna en `pore_grid.rs`) y el desbordamiento del centro de valores.
//!
//! Cada valor aceptado debe estar a `1e-9·rango` de la spline exacta (más la cuantización de `f64` del
//! resultado), o rechazarse con `InvalidModel` que nombre la grilla; nunca recortarse ni ocultarse en la
//! presión.

use ogs_core::OgsError;
use ogs_core::model::{PoreGridSpec, PoreInterpolation, PoreOutside, PoreQuantity};
use ogs_core::pore_grid::PoreGridModel;
use serde_json::Value;

fn spec(points: Vec<[f64; 3]>, extrapolate: bool) -> PoreGridSpec {
    PoreGridSpec {
        id: "e20k".into(),
        quantity: PoreQuantity::PorePressure,
        points,
        interpolation: PoreInterpolation::Tps,
        outside: Some(if extrapolate {
            PoreOutside::Extrapolate
        } else {
            PoreOutside::Error
        }),
    }
}

fn ulp(x: f64) -> f64 {
    let a = x.abs();
    f64::from_bits(a.to_bits() + 1) - a
}

/// `Ok(true)` accepted and right, `Ok(false)` refused explicitly (build or query), `Err` a wrong or unexplained result.
fn judge(
    tag: &str,
    model: &Result<PoreGridModel, String>,
    q: [f64; 2],
    expected: f64,
    range: f64,
) -> Result<bool, String> {
    let model = match model {
        Ok(m) => m,
        Err(why) => {
            return if why.contains("la grilla 'e20k'") && !why.contains("singular") {
                Ok(false)
            } else {
                Err(format!("{tag}: unexplained build refusal: {why}"))
            };
        }
    };
    // The quantization of the result is inevitable: one ulp of the value on top of the tolerance.
    let tolerance = 1e-9 * range + ulp(expected);
    match model.interpolate(q[0], q[1]) {
        Ok(g) => {
            if (g.value - expected).abs() > tolerance {
                return Err(format!(
                    "{tag} {q:?}: interpolate {} vs oracle {expected} (error/range {:e})",
                    g.value,
                    (g.value - expected).abs() / range
                ));
            }
            // The pressure of a pore-pressure grid is the value clipped at zero: it must not hide anything.
            match model.pressure(9.81, q[0], q[1]) {
                Ok((u, _)) if (u - expected.max(0.0)).abs() <= tolerance => Ok(true),
                Ok((u, _)) => Err(format!(
                    "{tag} {q:?}: pressure {u} vs oracle {} (interpolate {})",
                    expected.max(0.0),
                    g.value
                )),
                Err(e) => Err(format!(
                    "{tag} {q:?}: interpolate accepted but pressure failed: {e:?}"
                )),
            }
        }
        Err(OgsError::InvalidModel(why)) => {
            if !(why.contains("la grilla 'e20k'") && !why.contains("singular")) {
                return Err(format!("{tag} {q:?}: unexplained refusal: {why}"));
            }
            match model.pressure(9.81, q[0], q[1]) {
                Err(OgsError::InvalidModel(_)) => Ok(false),
                other => Err(format!(
                    "{tag} {q:?}: interpolate refused but pressure gave {other:?}"
                )),
            }
        }
        Err(other) => Err(format!("{tag} {q:?}: {other:?}")),
    }
}

fn borehole(dy: f64) -> Vec<[f64; 3]> {
    let f = |x: f64, y: f64| x + 0.5 * y;
    vec![
        [0.0, 0.0, f(0.0, 0.0)],
        [0.1, dy, f(0.1, dy)],
        [0.2, -dy, f(0.2, -dy)],
        [50.0, 0.0, f(50.0, 0.0)],
        [100.0, 0.0, f(100.0, 0.0)],
    ]
}

/// E20k §1: `dy = 1e-14`, `(50, -80)`. Before: `-6,570817932442317` (pressure clipped to 0) against `10,0319711…`.
#[test]
fn e20k_1_value_centering_sign_inversion_dy_1e_14() {
    let model = PoreGridModel::build(&spec(borehole(1e-14), true));
    let oracle: f64 = "10.031971113494364497559382125753516586564586773010099"
        .parse()
        .unwrap();
    judge("k1a", &model, [50.0, -80.0], oracle, 100.0).unwrap();
}

/// E20k §1: `dy = 1e-15`, `(50, -110)`. Before: `53,748262765028414` against `-4,956039718945244` (pressure 0).
#[test]
fn e20k_1_value_centering_sign_inversion_dy_1e_15() {
    let model = PoreGridModel::build(&spec(borehole(1e-15), true));
    let oracle: f64 = "-4.956039718945244480588725572186433278241399030713672"
        .parse()
        .unwrap();
    judge("k1b", &model, [50.0, -110.0], oracle, 100.0).unwrap();
}

/// E20k §2: the far node, exact centered values (Sterbenz), `dy = 7e-7`, `(-200000, 200000)`.
/// Before: `512,1244166597021` against `512,12439094045200826` (5,84e-8 of the range).
#[test]
fn e20k_2_polynomial_block_uses_the_low_part_of_the_coordinates() {
    let dy = 7e-7_f64;
    let fv = |x: f64, y: f64| 512.0 + 0.2 * (x + 0.3) + 0.2 * (y + 0.3);
    let p = vec![
        [-0.3, -0.3, 512.0],
        [1000.0, 1000.0 + dy, fv(1000.0, 1000.0 + dy)],
        [1025.0, 1025.0, fv(1025.0, 1025.0)],
        [1050.0, 1050.0 - dy, fv(1050.0, 1050.0 - dy)],
        [1100.0, 1100.0, fv(1100.0, 1100.0)],
    ];
    let range = fv(1100.0, 1100.0) - 512.0;
    let model = PoreGridModel::build(&spec(p, true));
    let oracle: f64 = "512.12439094045200826315860033218789837006206404123345"
        .parse()
        .unwrap();
    judge("k2", &model, [-200000.0, 200000.0], oracle, range).unwrap();
}

fn from_bits(v: &Value) -> f64 {
    f64::from_bits(u64::from_str_radix(v.as_str().unwrap(), 16).unwrap())
}

/// The sweeps of `generate_ag_w1c_e20k_oracle.py`: near-collinear boreholes at several offsets and scales, far
/// nodes, ordinary grids with offsets, units, UTM, permutations and clipped pressures. Every query is either the
/// oracle to `1e-9·range` or an explicit refusal; the cases marked `must_accept` (ordinary geotechnical data) must
/// never be refused.
#[test]
fn e20k_sweep_against_the_decimal_oracle() {
    let cases: Vec<Value> =
        serde_json::from_str(include_str!("data/ag_w1c_e20k_oracle.json")).unwrap();
    let (mut accepted, mut refused) = (0, 0);
    let mut failures = Vec::new();
    for c in &cases {
        let id = c["id"].as_str().unwrap();
        let points: Vec<[f64; 3]> = c["points"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| {
                let p = p.as_array().unwrap();
                [from_bits(&p[0]), from_bits(&p[1]), from_bits(&p[2])]
            })
            .collect();
        let range = from_bits(&c["range"]);
        let model = PoreGridModel::build(&spec(points, c["extrapolate"].as_bool().unwrap()));
        let must = c["must_accept"].as_bool().unwrap();
        if must && model.is_err() {
            failures.push(format!(
                "{id}: refused at build: {:?}",
                model.as_ref().err()
            ));
            continue;
        }
        for q in c["queries"].as_array().unwrap() {
            let qq = [from_bits(&q["q"][0]), from_bits(&q["q"][1])];
            let expected: f64 = q["expected"].as_str().unwrap().parse().unwrap();
            match judge(id, &model, qq, expected, range) {
                Ok(true) => accepted += 1,
                Ok(false) => {
                    refused += 1;
                    println!("refused: {id} {qq:?}");
                    if must {
                        failures.push(format!("{id} {qq:?}: refused, but it is ordinary data"));
                    }
                }
                Err(why) => failures.push(why),
            }
        }
    }
    println!("sweep: {accepted} accepted within 1e-9*range, {refused} refused explicitly");
    assert!(
        failures.is_empty(),
        "{} failures:\n{}",
        failures.len(),
        failures.join("\n")
    );
    assert!(accepted > 0);
}

/// E20k §3: the center of the values must not overflow when the data and their range are finite (it did:
/// `vmin + vmax` was `inf` for `[1e308, 1.2e308]`, and the grid was refused as «singular»). A range that does
/// overflow is refused with that reason.
#[test]
fn e20k_3_huge_values_are_resolved_or_refused_for_the_right_reason() {
    for (lo, hi) in [(1.0e308, 1.2e308), (-1.2e308, -1.0e308), (9.0e307, 9.5e307)] {
        let points = vec![
            [0.0, 0.0, lo],
            [10.0, 0.0, hi],
            [0.0, 10.0, hi],
            [10.0, 10.0, lo],
            [4.0, 7.0, 0.5 * lo + 0.5 * hi],
        ];
        let model = PoreGridModel::build(&spec(points, true))
            .unwrap_or_else(|e| panic!("[{lo:e}, {hi:e}] is finite data with a finite range: {e}"));
        let g = model.interpolate(4.0, 7.0).unwrap();
        assert!((g.value - (0.5 * lo + 0.5 * hi)).abs() <= 1e-9 * (hi - lo));
    }
    for (lo, hi) in [(-1.2e308, 1.2e308), (-f64::MAX, f64::MAX)] {
        let points = vec![
            [0.0, 0.0, lo],
            [10.0, 0.0, hi],
            [0.0, 10.0, hi],
            [10.0, 10.0, lo],
        ];
        let why = PoreGridModel::build(&spec(points, true)).expect_err("the range overflows f64");
        assert!(
            why.contains("la grilla 'e20k'") && why.contains("desborda"),
            "{why}"
        );
    }
}

/// The runner of the batteries of `verification/tools/check_ag_w1c_e20k_battery.py` (it is not a test: it is
/// ignored unless the tool asks for it). Reads `OGS_E20K_CASES` (`id`, `extrapolate`, `points` and `queries` as the
/// hexadecimal bits of the `f64`) and writes `OGS_E20K_RESULTS` with the build outcome and, per query, the bits of
/// `interpolate` and `pressure` or the refusal, so that the tool can compare them with the Decimal oracle.
#[test]
#[ignore = "driven by verification/tools/check_ag_w1c_e20k_battery.py"]
fn e20k_battery_runner() {
    let (Some(cases), Some(results)) = (
        std::env::var_os("OGS_E20K_CASES"),
        std::env::var_os("OGS_E20K_RESULTS"),
    ) else {
        return;
    };
    let cases: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(cases).unwrap()).unwrap();
    let hex = |x: f64| Value::String(format!("{:016x}", x.to_bits()));
    let mut out = Vec::new();
    for c in &cases {
        let points: Vec<[f64; 3]> = c["points"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| [from_bits(&p[0]), from_bits(&p[1]), from_bits(&p[2])])
            .collect();
        let model = PoreGridModel::build(&spec(points, c["extrapolate"].as_bool().unwrap()));
        let mut entry = serde_json::Map::new();
        entry.insert("id".into(), c["id"].clone());
        let mut rows = Vec::new();
        match &model {
            Err(why) => {
                entry.insert("build".into(), Value::String(why.clone()));
            }
            Ok(m) => {
                entry.insert("build".into(), Value::String("ok".into()));
                for q in c["queries"].as_array().unwrap() {
                    let (x, y) = (from_bits(&q[0]), from_bits(&q[1]));
                    let row = match (m.interpolate(x, y), m.pressure(9.81, x, y)) {
                        (Ok(g), Ok((u, _))) => {
                            serde_json::json!({"value": hex(g.value), "pressure": hex(u)})
                        }
                        (Err(e), _) | (_, Err(e)) => serde_json::json!({"error": format!("{e:?}")}),
                    };
                    rows.push(row);
                }
            }
        }
        entry.insert("rows".into(), Value::Array(rows));
        out.push(Value::Object(entry));
    }
    std::fs::write(results, serde_json::to_string(&out).unwrap()).unwrap();
}
