"""Comprueba que el código Rust de PROPUESTA.md (los bloques marcados `// @compile`) compila y se comporta como dice el texto.

Extrae los bloques de PROPUESTA.md (generador §2.1, tipos de entrada §5.1, tipos de salida §5.2), arma una caja desechable en
$TMPDIR/m2c1/typecheck (solo serde y serde_json, sin tocar el repo) y corre `cargo test --offline` con:
  - el generador: los u64 de la sonda s01 y el vector de Vigna;
  - la entrada: el ejemplo de F9.1 da la vuelta sin campos de más, `null` es ausente, un campo o variante desconocidos se rechazan;
  - la salida: `sondas/s07_v101.out.json` (la salida de ref_prob.py) se lee con `deny_unknown_fields` y se vuelve a escribir idéntica.

Uso: env -u PYTHONPATH -u PYTHONHOME $TMPDIR/oracle-venv/bin/python tipos_check.py
"""
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
T = os.environ.get("TMPDIR", "/tmp")
DIR = os.path.join(T, "m2c1", "typecheck")

PRE = '''#![allow(dead_code)]
use serde::{Deserialize, Serialize};
pub type Point = [f64; 2];
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MethodKind { Bishop, Spencer, MorgensternPrice, JanbuSimplified, JanbuCorrected }
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SolveStatus { Converged, NotConverged, Invalid }
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Circle { pub xc: f64, pub yc: f64, pub r: f64 }
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum SurfaceOut { Circle(Circle), Polyline { points: Vec<Point> } }
'''

TESTS = r'''
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    #[test]
    fn generator_matches_reference() {
        let s0 = stream_state(0, 0, 0);
        assert_eq!(s0, 0xa706dd2f4d197e6f);
        let want = [0x238275bc38fcbe91u64, 0xf89a2566b5822c54, 0x47200e1d9780fa44, 0xe710dc7a64e2470a, 0xa8638de0a181ac7f];
        for (k, w) in want.iter().enumerate() { assert_eq!(counter_u64(s0, k as u64), *w, "k={k}"); }
        assert_eq!(to_unit(want[0]), 0.13870941014555427);
        let s1 = stream_state(0, 1, 0);
        assert_eq!(counter_u64(s1, 0), 0x44e5b98100c67fb0);
        assert_eq!(to_unit(u64::MAX), 1.0 - 1.0 / 9007199254740992.0);
        assert!(to_unit(0) > 0.0);
        // SplitMix64 de global.rs con semilla 0: primera salida de Vigna
        assert_eq!(next_from(0), 0xe220a8397b1dcdaf);
        assert_eq!(below(u64::MAX, 10), 9);
    }

    const F91: &str = r#"{
      "variables": [
        { "id": "c_arcilla", "target": { "material": "arcilla", "param": "cohesion" }, "dist": "normal", "sd": 4.0, "min": 0.0, "source": "ensayos CD, informe X" },
        { "id": "phi_arcilla", "target": { "material": "arcilla", "param": "friction_angle" }, "dist": "lognormal", "sd": 2.5 },
        { "id": "napa", "target": { "water": "piezometric_shift" }, "dist": "uniform", "min": -1.5, "max": 1.0 },
        { "id": "kh", "target": { "seismic": "kh" }, "dist": "triangular", "min": 0.0, "max": 0.15 }
      ],
      "correlations": [ { "a": "c_arcilla", "b": "phi_arcilla", "rho": -0.5 } ],
      "reliability": { "method": "monte_carlo", "samples": 5000, "seed": 0, "mode": "fixed_surface", "store_samples": false },
      "sensitivity": { "points": 11, "span_sd": 2.0 }
    }"#;

    #[test]
    fn contract_example_roundtrips_without_adding_fields() {
        let spec: ProbabilisticSpec = serde_json::from_str(F91).unwrap();
        assert_eq!(spec.variables.len(), 4);
        assert_eq!(spec.reliability.as_ref().unwrap().samples(), 5000);
        assert_eq!(spec.sensitivity.as_ref().unwrap().points(), 11);
        let back: Value = serde_json::to_value(&spec).unwrap();
        let orig: Value = serde_json::from_str(F91).unwrap();
        assert_eq!(back, orig, "skip_serializing_if: ida y vuelta idéntica");
        let minimal: ProbabilisticSpec = serde_json::from_value(json!({
            "variables": [{"id": "a", "target": {"material": "m", "param": "cohesion"}, "dist": "normal", "sd": 1.0}],
            "reliability": {"method": "taylor"}})).unwrap();
        let r = minimal.reliability.unwrap();
        assert_eq!((r.samples(), r.seed(), r.mode(), r.store_samples()), (1000, 0, ProbMode::FixedSurface, false));
        assert!(minimal.correlations.is_empty() && minimal.sensitivity.is_none());
        let v = serde_json::to_value(&minimal.variables[0]).unwrap();
        assert!(v.get("min").is_none() && v.get("source").is_none(), "{v}");
    }

    #[test]
    fn null_is_absent_and_unknown_fields_are_rejected() {
        let spec: ProbabilisticSpec = serde_json::from_value(json!({
            "variables": [{"id": "a", "target": {"material": "m", "param": "cohesion"}, "dist": "uniform", "min": 1.0, "max": 2.0, "sd": null, "source": null}],
            "sensitivity": {"points": null}})).unwrap();
        assert!(spec.variables[0].sd.is_none() && spec.sensitivity.unwrap().points() == 11);
        let e = serde_json::from_value::<ProbVariable>(json!({"id": "a", "target": {"water": "piezometric_shift"}, "dist": "normal", "sd": 1.0, "mean": 3.0})).unwrap_err();
        assert!(e.to_string().contains("unknown field `mean`"), "{e}");
        let e = serde_json::from_value::<ProbVariable>(json!({"id": "a", "target": {"material": "m", "param": "cohesion"}, "dist": "beta", "sd": 1.0})).unwrap_err();
        assert!(e.to_string().contains("unknown variant `beta`"), "{e}");
        let e = serde_json::from_value::<ReliabilitySpec>(json!({"method": "sobol"})).unwrap_err();
        assert!(e.to_string().contains("unknown variant `sobol`"), "{e}");
    }

    fn read(name: &str) -> String {
        let d = std::env::var("PROB_DIR").expect("PROB_DIR");
        std::fs::read_to_string(format!("{d}/{name}")).unwrap()
    }

    #[test]
    fn model_of_s07_parses_as_input() {
        let m: Value = serde_json::from_str(&read("s07_v101.model.ogs.json")).unwrap();
        let spec: ProbabilisticSpec = serde_json::from_value(m["analysis"]["probabilistic"].clone()).unwrap();
        assert_eq!(spec.variables.len(), 3);
        assert_eq!(spec.correlations[0].rho, -0.5);
    }

    #[test]
    fn python_reports_parse_as_output_with_deny_unknown_fields() {
        for file in ["s07_v101.out.json"] {
            let v: Value = serde_json::from_str(&read(file)).unwrap();
            for (name, rep) in v.as_object().unwrap() {
                let r: ProbabilisticReport = serde_json::from_value(rep.clone()).unwrap_or_else(|e| panic!("{name}: {e}"));
                assert_eq!(r.variables.len(), 3);
                assert_eq!(r.correlation.len(), 3);
                let rel = r.reliability.as_ref().unwrap();
                let m0 = &rel.results[0];
                assert_eq!(m0.method, MethodKind::Bishop);
                if name == "taylor" {
                    assert!(m0.pof.is_none() && m0.histogram.is_none() && rel.samples.is_none() && rel.seed.is_none());
                    assert_eq!(m0.taylor.as_ref().unwrap().terms.len(), 3);
                } else {
                    assert_eq!(rel.samples, Some(2000));
                    assert!(m0.pof.is_some() && m0.histogram.as_ref().unwrap().counts.len() == 30);
                }
                // vuelve a serializar sin inventar campos: Option::None no aparece
                let back = serde_json::to_value(&r).unwrap();
                assert_eq!(back, *rep, "{name}: la salida de Rust es la de la referencia");
            }
        }
    }
}
'''

CARGO = '''[package]
name = "typecheck"
version = "0.0.0"
edition = "2021"
[dependencies]
serde = { version = "1", features = ["derive"] }
serde_json = "1"
'''


def main() -> int:
    text = open(os.path.join(HERE, "PROPUESTA.md"), encoding="utf-8").read()
    blocks = re.findall(r"```rust\n// @compile\n(.*?)```", text, flags=re.S)
    if len(blocks) != 3:
        print("se esperaban 3 bloques `// @compile` (generador, entrada, salida) y hay", len(blocks))
        return 1
    gen, inp, out = blocks
    out = out.replace("#[derive(Debug, Clone, PartialEq, Serialize)]",
                      "#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]\n#[serde(deny_unknown_fields)]")
    os.makedirs(os.path.join(DIR, "src"), exist_ok=True)
    open(os.path.join(DIR, "Cargo.toml"), "w").write(CARGO)
    open(os.path.join(DIR, "src", "main.rs"), "w").write(PRE + gen + "\n" + inp + "\n" + out + TESTS + "\nfn main() {}\n")
    env = dict(os.environ, PROB_DIR=os.path.join(HERE, "sondas"))
    p = subprocess.run(["cargo", "test", "--offline"], cwd=DIR, env=env, capture_output=True, text=True)
    # las rutas absolutas no van en archivos versionados: $TMPDIR en lugar del directorio real
    print((p.stdout + p.stderr).replace(T, "$TMPDIR"), end="")
    return p.returncode


if __name__ == "__main__":
    sys.exit(main())
