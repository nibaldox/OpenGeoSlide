//! AG-0, prueba RED (contract `briefs/10_CONTRATOS_AG.md`, F10.11): recorre las filas de aceptación
//! `docs/ag/contrato/filas/*.json` (directorio sustituible con `OGS_AG_FILAS`) y las corre por su puerta.
//!
//! Las seis puertas de F10.11:
//!
//! - `oracle` y `published`: el FS del método de `expected.method` contra `expected.fos`, con `expected.rel_tol`;
//! - `identity`: el informe del `model` contra el de `identity.reference_model`; `compare: "report_bytes"` serializa ambos
//!   informes y exige los mismos bytes, `compare: "fos_rel"` exige `|ΔFS|/FS ≤ tol` en cada método;
//! - `monotonic`: el FS de `series[]` (una lista de modelos) con `expect: "non_increasing"` (o `"non_decreasing"`);
//! - `equilibrium`: el residuo global (`Fx`, `Fy` y el momento) de Spencer y M-P de `methods`, rearmado aquí desde los campos
//!   de las dovelas (las fuerzas entre dovelas se reconstruyen, no se leen del solver), `≤ residual_tol` (1e-6 por defecto);
//! - `diagnostic`: solo corre e imprime; nunca falla.
//!
//! AG2-0 (E20b §7 y §8) agrega las filas del desembalse rápido, `docs/ag/contrato/filas_ag2/*.json` (directorio sustituible
//! con `OGS_AG2_FILAS`), y dos puertas:
//!
//! - `prototype`: como `oracle`, y además, cuando la fila los trae, `expected.stages` (`{ "1": F₁, "2": F₂, … }`) contra
//!   `results[].rapid_drawdown.stages` con el mismo `rel_tol`, y `expected.warnings`, que deben estar en el informe del
//!   método. `published` también compara las etapas cuando la fila las trae;
//! - `bound`: en cada par de `pairs[]` (`model`, `reference_model`) y en cada método del modelo, `FS(model) ≤ factor·
//!   FS(reference_model)`, con el `factor` de la fila; imprime el cociente máximo.
//!
//! Dos pruebas por directorio:
//!
//! - `ag_filas_parse_and_validate` y `ag2_filas_parse_and_validate` (verdes): cada documento de cada fila (`model`,
//!   `identity.reference_model`, `series[]` y los `pairs[]` de la cota) se lee con `serde_json::from_value::<Model>` y pasa
//!   la validación (`loads::validate_document`) **siempre**; después corre `prepare` (la validación completa y la geometría,
//!   sin correr ningún método). El RED debe caer en el stub (`not yet implemented: AG-W1x` o `AG-W2`), nunca en el lector.
//!
//!   Con `AG-W1c` implementado, `prepare` pasa entero también en los documentos con grilla de presión (`PoreModel::from_model`
//!   construye la grilla que un material usa). La tolerancia estrecha sigue declarada y solo admite el stub `AG-W1c` de un
//!   documento que declara `pore_grid`; cualquier otro pánico o error falla. Lo que sigue en `todo!("AG-W1c")` es la consulta
//!   de la grilla (`pore::initial_pressure`, hasta W1b): eso es lo que deja `RED(AG-W1c)` las filas con grilla de
//!   `ag_filas_red`, no `prepare`.
//! - `ag_filas_red` (roja hasta que llegue la ola 1) y `ag2_filas` (verde desde AG-W2: 15 ok y 2 diag): corren cada fila
//!   dentro de `catch_unwind`, imprimen la tabla `id | puerta | esperado | motor | estado` y fallan si alguna fila de
//!   aceptación no queda en `ok`. El estado `RED(AG-W1x)` (el stub nombrado) es el esperado hoy en las filas de AG-1;
//!   `FALLA` es una aserción que no se cumple;
//!   `ERROR` es cualquier otra cosa (un error del motor o un pánico que no es el stub), y es un defecto de la fila o del
//!   motor, no un RED.
//!
//! Además, `the_gates_work_on_rows_the_engine_already_passes` prueba las puertas con filas del motor de hoy (sin campos
//! v0.10), para que el RED de las olas no dependa de un arnés sin probar, y `ag2_base_ok_reproduces_the_static_factor`
//! corrobora que el estático de cada fila AG2 (sin `rapid_drawdown`, `drawdown` ni `bbar`) da el FS que `base_ok.json`
//! guardó del candidato.

use ogs_core::geometry::PreparedModel;
use ogs_core::loads::validate_document;
use ogs_core::methods::morgenstern_price::interslice_faces;
use ogs_core::model::{IntersliceFunction, IntersliceSpec, MethodKind, Model};
use ogs_core::report::{AnalysisReport, MethodReport, SurfaceOut};
use ogs_core::water;
use ogs_core::{OgsError, Prepared, analyze, prepare};
use serde_json::{Value, json};
use std::fs;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Un solo hilo cambia el gancho de pánico a la vez (las pruebas de un binario corren en paralelo).
static HOOK: Mutex<()> = Mutex::new(());

/// Directorio de filas: la variable de entorno `var`, o `default` bajo la raíz del repositorio.
fn rows_dir(var: &str, default: &str) -> PathBuf {
    match std::env::var_os(var) {
        Some(dir) => PathBuf::from(dir),
        None => PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../..")
            .join(default),
    }
}

/// Directorio de las filas de AG-1: `OGS_AG_FILAS`, o `docs/ag/contrato/filas`.
fn filas_dir() -> PathBuf {
    rows_dir("OGS_AG_FILAS", "docs/ag/contrato/filas")
}

/// Directorio de las filas de AG-2 (el desembalse rápido, E20b §8): `OGS_AG2_FILAS`, o `docs/ag/contrato/filas_ag2`.
fn ag2_filas_dir() -> PathBuf {
    rows_dir("OGS_AG2_FILAS", "docs/ag/contrato/filas_ag2")
}

/// `(id, puerta)` de cada entrada de `INDEX.json` del directorio (una lista de `{ "id", "gate", … }`), por orden de id.
/// Vacío si el archivo no existe o no tiene esa forma.
fn index_entries(dir: &Path) -> Vec<(String, String)> {
    let Ok(text) = fs::read_to_string(dir.join("INDEX.json")) else {
        return Vec::new();
    };
    let Ok(value) = serde_json::from_str::<Value>(&text) else {
        return Vec::new();
    };
    let Some(list) = value.as_array() else {
        return Vec::new();
    };
    let mut entries: Vec<(String, String)> = list
        .iter()
        .filter_map(|e| {
            Some((
                e["id"].as_str()?.to_string(),
                e["gate"].as_str().unwrap_or("").to_string(),
            ))
        })
        .collect();
    entries.sort();
    entries
}

/// `(nombre de archivo sin extensión, contenido)` de cada fila del directorio, por orden de nombre. `INDEX.json`,
/// `base_ok.json` (el estático del candidato de AG-2) y los archivos que empiezan con `_` no son filas.
fn load_rows(dir: &std::path::Path) -> Vec<(String, Value)> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut paths: Vec<PathBuf> = entries
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .filter(|p| {
            let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
            !matches!(name, "INDEX.json" | "base_ok.json") && !name.starts_with('_')
        })
        .collect();
    paths.sort();
    paths
        .into_iter()
        .map(|p| {
            let text = fs::read_to_string(&p).unwrap_or_else(|e| panic!("{}: {e}", p.display()));
            let value: Value = serde_json::from_str(&text)
                .unwrap_or_else(|e| panic!("{}: no es JSON: {e}", p.display()));
            let stem = p
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("?")
                .to_string();
            (stem, value)
        })
        .collect()
}

// ---------------------------------------------------------------------------------------------------- resultados

#[derive(Debug, Clone, PartialEq)]
enum Status {
    /// La fila de aceptación se cumple.
    Ok,
    /// Una fila de diagnóstico: corrió y se imprimió.
    Diag,
    /// Cayó en el stub nombrado de una ola (`AG-W1a`, `AG-W1b`, `AG-W1c`, `AG-W2`): el RED esperado.
    Red(String),
    /// La aserción de la fila no se cumple.
    Fail(String),
    /// Un error del motor, un documento que no se lee o un pánico que no es un stub.
    Error(String),
}

impl Status {
    fn label(&self) -> String {
        match self {
            Status::Ok => "ok".to_string(),
            Status::Diag => "diag".to_string(),
            Status::Red(stub) => format!("RED({stub})"),
            Status::Fail(why) => format!("FALLA: {why}"),
            Status::Error(why) => format!("ERROR: {why}"),
        }
    }
}

struct Outcome {
    expected: String,
    engine: String,
    status: Status,
}

/// El nombre del stub de una ola en el mensaje de un pánico (`not yet implemented: AG-W1a`, `not yet implemented: AG-W2`).
fn stub_name(message: &str) -> Option<String> {
    let at = message.find("AG-W")?;
    let name: String = message[at..]
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '-')
        .collect();
    Some(name)
}

/// Un documento como modelo: lo lee `serde_json::from_value::<Model>` y lo analiza `analyze`. Un pánico de un stub sube
/// como `Err(Red)`; un error, como `Err(Error)`.
fn analyze_doc(doc: &Value) -> Result<(Model, AnalysisReport), Status> {
    let model: Model = serde_json::from_value(doc.clone())
        .map_err(|e| Status::Error(format!("el documento no se lee: {e}")))?;
    match catch_unwind(AssertUnwindSafe(|| analyze(&model))) {
        Ok(Ok(report)) => Ok((model, report)),
        Ok(Err(e)) => Err(Status::Error(e.to_string())),
        Err(payload) => Err(panic_status(&payload)),
    }
}

fn panic_message(payload: &(dyn std::any::Any + Send)) -> String {
    payload
        .downcast_ref::<String>()
        .cloned()
        .or_else(|| payload.downcast_ref::<&str>().map(|s| (*s).to_string()))
        .unwrap_or_default()
}

fn panic_status(payload: &Box<dyn std::any::Any + Send>) -> Status {
    let message = panic_message(payload.as_ref());
    match stub_name(&message) {
        Some(stub) => Status::Red(stub),
        None => Status::Error(format!("pánico: {message}")),
    }
}

fn method_name(r: &MethodReport) -> String {
    serde_json::to_value(r.method)
        .ok()
        .and_then(|v| v.as_str().map(str::to_string))
        .unwrap_or_default()
}

fn fos_of(report: &AnalysisReport, method: &str) -> Option<f64> {
    report
        .results
        .iter()
        .find(|r| method_name(r) == method)
        .and_then(|r| r.fos)
}

/// El método de la fila: `expected.method`, o el primero de `methods` de la fila, o el primero del modelo.
fn row_method(row: &Value, model: &Value) -> String {
    row["expected"]["method"]
        .as_str()
        .or_else(|| row["methods"][0].as_str())
        .or_else(|| model["analysis"]["methods"][0].as_str())
        .unwrap_or("bishop")
        .to_string()
}

fn f(v: Option<f64>) -> String {
    v.map_or("—".to_string(), |x| format!("{x:.6}"))
}

// ---------------------------------------------------------------------------------------------------- las puertas

/// Lo que una puerta de FS mira además del FS (`F10.11`, E20b §7 y §8).
#[derive(Debug, Clone, Copy)]
struct ExpectedChecks {
    /// `expected.stages` contra `results[].rapid_drawdown.stages`, con el mismo `rel_tol`.
    stages: bool,
    /// `expected.warnings`: cada código debe estar en el informe del método.
    warnings: bool,
}

/// Los métodos de `analysis.methods` de un documento (para la puerta `bound`); `["bishop"]` si no los declara.
fn model_methods(model: &Value) -> Vec<String> {
    model["analysis"]["methods"]
        .as_array()
        .map(|m| {
            m.iter()
                .filter_map(|x| x.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_else(|| vec!["bishop".into()])
}

/// `expected.stages` (`{ "1": F₁, "2": F₂, … }`, por número de etapa) contra las etapas del bloque `rapid_drawdown` del
/// método, con `rel_tol`; `Ok(None)` cuando la fila no trae etapas. Devuelve lo que se imprime bajo «motor».
fn check_stages(expected: &Value, r: &MethodReport) -> Result<Option<String>, Status> {
    let Some(stages) = expected["stages"].as_object().filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    let tol = expected["rel_tol"].as_f64().unwrap_or(0.0);
    let Some(block) = &r.rapid_drawdown else {
        return Err(Status::Error(
            "expected.stages: el informe del método no trae el bloque rapid_drawdown".into(),
        ));
    };
    let mut keys: Vec<&String> = stages.keys().collect();
    keys.sort_by_key(|k| k.parse::<u32>().unwrap_or(u32::MAX));
    let mut shown = Vec::new();
    for key in keys {
        let stage: u32 = key.parse().map_err(|_| {
            Status::Error(format!(
                "expected.stages: la etapa {key:?} no es un número entero"
            ))
        })?;
        let Some(want) = stages[key].as_f64() else {
            return Err(Status::Error(format!(
                "expected.stages[\"{key}\"] no es un número"
            )));
        };
        let Some(got) = block.stages.iter().find(|s| s.stage == stage) else {
            return Err(Status::Error(format!(
                "el bloque rapid_drawdown no trae la etapa {stage}"
            )));
        };
        let Some(got) = got.fos else {
            return Err(Status::Error(format!(
                "la etapa {stage} no dio FS ({:?})",
                block
                    .stages
                    .iter()
                    .find(|s| s.stage == stage)
                    .map(|s| s.status)
            )));
        };
        if (got - want).abs() / want.abs() > tol {
            return Err(Status::Fail(format!(
                "etapa {stage}: {got:.6} frente a {want:.6} (|Δ|/FS = {:.2e})",
                (got - want).abs() / want.abs()
            )));
        }
        shown.push(format!("{stage}: {got:.6}"));
    }
    Ok(Some(shown.join(", ")))
}

/// `expected.warnings`: cada código debe estar en los avisos del método. Nada cuando la fila no los trae.
fn check_warnings(expected: &Value, r: &MethodReport) -> Result<(), Status> {
    let Some(codes) = expected["warnings"].as_array() else {
        return Ok(());
    };
    for code in codes {
        let Some(code) = code.as_str() else {
            return Err(Status::Error(
                "expected.warnings: un código no es texto".into(),
            ));
        };
        if !r.warnings.iter().any(|w| w == code) {
            return Err(Status::Fail(format!("falta el aviso {code}")));
        }
    }
    Ok(())
}

/// Compara el informe con `expected`: el FS del método con `rel_tol`, y las etapas y los avisos que `checks` pida. `Ok` con
/// lo que se imprime bajo «motor»; `Err` con el estado de la fila.
fn check_expected(
    row: &Value,
    report: &AnalysisReport,
    method: &str,
    checks: ExpectedChecks,
) -> Result<String, Status> {
    let expected = &row["expected"];
    let (Some(want), Some(tol)) = (expected["fos"].as_f64(), expected["rel_tol"].as_f64()) else {
        return Err(Status::Error(
            "la fila no trae expected.fos y expected.rel_tol".into(),
        ));
    };
    let Some(r) = report.results.iter().find(|r| method_name(r) == method) else {
        return Err(Status::Error(format!(
            "el informe no trae el método {method}"
        )));
    };
    let Some(got) = r.fos else {
        return Err(Status::Error(format!(
            "el método {method} no dio FS ({:?})",
            r.status
        )));
    };
    if (got - want).abs() / want.abs() > tol {
        return Err(Status::Fail(format!(
            "{got:.6}: |Δ|/FS = {:.2e}",
            (got - want).abs() / want.abs()
        )));
    }
    let mut shown = vec![format!("{got:.6}")];
    if checks.stages
        && let Some(text) = check_stages(expected, r)?
    {
        shown.push(format!("etapas {text}"));
    }
    checks
        .warnings
        .then(|| check_warnings(expected, r))
        .transpose()?;
    Ok(shown.join("; "))
}

/// Las puertas de FS (`oracle`, `published`, `prototype`): el FS del método de `expected.method` contra `expected.fos`, con
/// `expected.rel_tol`; `published` compara también las etapas, y `prototype` las etapas y los avisos.
fn gate_fs(row: &Value, checks: ExpectedChecks) -> Outcome {
    let expected = &row["expected"];
    let method = row_method(row, &row["model"]);
    let label = match (expected["fos"].as_f64(), expected["rel_tol"].as_f64()) {
        (Some(want), Some(tol)) => {
            let mut label = format!("{want:.6} ±{tol:.0e} ({method})");
            if checks.stages && expected["stages"].is_object() {
                label.push_str(" + etapas");
            }
            if checks.warnings && expected["warnings"].is_array() {
                label.push_str(" + avisos");
            }
            label
        }
        _ => "—".to_string(),
    };
    match analyze_doc(&row["model"]) {
        Err(status) => Outcome {
            expected: label,
            engine: "—".into(),
            status,
        },
        Ok((_, report)) => match check_expected(row, &report, &method, checks) {
            Ok(engine) => Outcome {
                expected: label,
                engine,
                status: Status::Ok,
            },
            Err(status) => Outcome {
                expected: label,
                engine: "—".into(),
                status,
            },
        },
    }
}

fn gate_oracle(row: &Value) -> Outcome {
    gate_fs(
        row,
        ExpectedChecks {
            stages: false,
            warnings: false,
        },
    )
}

fn gate_published(row: &Value) -> Outcome {
    gate_fs(
        row,
        ExpectedChecks {
            stages: true,
            warnings: false,
        },
    )
}

fn gate_prototype(row: &Value) -> Outcome {
    gate_fs(
        row,
        ExpectedChecks {
            stages: true,
            warnings: true,
        },
    )
}

/// E20b §8, puerta `bound`: en cada par de `pairs[]` y en cada método del modelo del par, `FS(model) ≤ factor·FS(reference_model)`,
/// con el `factor` de la fila (1 si no lo trae). Corren todos los pares: el error de cualquier documento se reporta antes que
/// un stub; bajo «motor» van el cociente máximo `FS(model)/FS(reference_model)` y los pares sobre la cota, o, cuando algún
/// documento no dio FS, cuántas referencias lo dieron.
fn gate_bound(row: &Value) -> Outcome {
    let factor = row["factor"].as_f64().unwrap_or(1.0);
    let Some(pairs) = row["pairs"].as_array().filter(|p| !p.is_empty()) else {
        return Outcome {
            expected: "—".into(),
            engine: "—".into(),
            status: Status::Error("la fila no trae pairs[]".into()),
        };
    };
    let label = format!("FS ≤ {factor}·FS_ref; {} pares", pairs.len());
    let (mut first_error, mut first_red) = (None, None);
    let (mut refs_ok, mut worst, mut over) = (0_usize, 0.0_f64, 0_usize);
    for (k, pair) in pairs.iter().enumerate() {
        if pair["reference_model"].is_null() {
            first_error.get_or_insert_with(|| format!("pairs[{k}] no trae reference_model"));
            continue;
        }
        let methods = model_methods(&pair["model"]);
        let reference = analyze_doc(&pair["reference_model"]);
        let model = analyze_doc(&pair["model"]);
        match &reference {
            Ok((_, b)) => {
                refs_ok += 1;
                if let Ok((_, a)) = &model {
                    for name in &methods {
                        match (fos_of(a, name), fos_of(b, name)) {
                            (Some(x), Some(y)) => {
                                worst = worst.max(x / y);
                                if x > factor * y {
                                    over += 1;
                                }
                            }
                            _ => {
                                first_error.get_or_insert_with(|| {
                                    format!(
                                        "pairs[{k}]: el método {name} no dio FS en ambos documentos"
                                    )
                                });
                            }
                        }
                    }
                }
            }
            Err(Status::Error(w)) => {
                first_error.get_or_insert_with(|| format!("pairs[{k}].reference_model: {w}"));
            }
            Err(status) => {
                first_red.get_or_insert_with(|| status.clone());
            }
        }
        match &model {
            Err(Status::Error(w)) => {
                first_error.get_or_insert_with(|| format!("pairs[{k}].model: {w}"));
            }
            Err(status) => {
                first_red.get_or_insert_with(|| status.clone());
            }
            Ok(_) => {}
        }
    }
    let complete = first_error.is_none() && first_red.is_none();
    let status = if let Some(w) = first_error {
        Status::Error(w)
    } else if let Some(red) = first_red {
        red
    } else if over > 0 {
        Status::Fail(format!(
            "{over} de {} pares por encima de la cota; cociente máximo {worst:.6}",
            pairs.len()
        ))
    } else {
        Status::Ok
    };
    let engine = if complete {
        format!(
            "cociente máx {worst:.6}; {over}/{} sobre la cota",
            pairs.len()
        )
    } else {
        format!("{refs_ok}/{} referencias con FS", pairs.len())
    };
    Outcome {
        expected: label,
        engine,
        status,
    }
}

fn gate_identity(row: &Value) -> Outcome {
    let spec = &row["identity"];
    let compare = spec["compare"].as_str().unwrap_or("report_bytes");
    let tol = spec["tol"].as_f64().unwrap_or(0.0);
    let label = format!("{compare} tol {tol:.0e}");
    let (model, reference) = (&row["model"], &spec["reference_model"]);
    if reference.is_null() {
        return Outcome {
            expected: label,
            engine: "—".into(),
            status: Status::Error("la fila no trae identity.reference_model".into()),
        };
    }
    let (a, b) = match (analyze_doc(model), analyze_doc(reference)) {
        (Ok(a), Ok(b)) => (a, b),
        (Err(status), _) | (_, Err(status)) => {
            return Outcome {
                expected: label,
                engine: "—".into(),
                status,
            };
        }
    };
    match compare {
        "report_bytes" => {
            let (x, y) = (
                serde_json::to_string(&a.1).unwrap_or_default(),
                serde_json::to_string(&b.1).unwrap_or_default(),
            );
            let same = x == y;
            Outcome {
                expected: label,
                engine: if same {
                    "iguales".into()
                } else {
                    format!("{} ≠ {} bytes", x.len(), y.len())
                },
                status: if same {
                    Status::Ok
                } else {
                    Status::Fail("los informes difieren".into())
                },
            }
        }
        "fos_rel" => {
            let mut worst = 0.0_f64;
            for r in &a.1.results {
                let name = method_name(r);
                match (r.fos, fos_of(&b.1, &name)) {
                    (Some(x), Some(y)) => worst = worst.max((x - y).abs() / y.abs()),
                    _ => {
                        return Outcome {
                            expected: label,
                            engine: "—".into(),
                            status: Status::Error(format!("el método {name} no dio FS en ambos")),
                        };
                    }
                }
            }
            Outcome {
                expected: label,
                engine: format!("{worst:.2e}"),
                status: if worst <= tol {
                    Status::Ok
                } else {
                    Status::Fail(format!("|Δ|/FS = {worst:.2e}"))
                },
            }
        }
        other => Outcome {
            expected: label,
            engine: "—".into(),
            status: Status::Error(format!("identity.compare desconocido: {other}")),
        },
    }
}

fn gate_monotonic(row: &Value) -> Outcome {
    let expect = row["expect"].as_str().unwrap_or("non_increasing");
    let Some(series) = row["series"].as_array().filter(|s| s.len() >= 2) else {
        return Outcome {
            expected: expect.into(),
            engine: "—".into(),
            status: Status::Error("la fila no trae series[] de al menos dos modelos".into()),
        };
    };
    let method = row_method(row, &series[0]);
    let mut values = Vec::new();
    for doc in series {
        match analyze_doc(doc) {
            Err(status) => {
                return Outcome {
                    expected: expect.into(),
                    engine: "—".into(),
                    status,
                };
            }
            Ok((_, report)) => match fos_of(&report, &method) {
                Some(v) => values.push(v),
                None => {
                    return Outcome {
                        expected: expect.into(),
                        engine: "—".into(),
                        status: Status::Error(format!("el método {method} no dio FS")),
                    };
                }
            },
        }
    }
    let ok = values.windows(2).all(|w| match expect {
        "non_decreasing" => w[1] >= w[0] - 1e-12 * w[0].abs(),
        _ => w[1] <= w[0] + 1e-12 * w[0].abs(),
    });
    let shown: Vec<String> = values.iter().map(|v| format!("{v:.5}")).collect();
    Outcome {
        expected: format!("{expect} ({method})"),
        engine: shown.join(" → "),
        status: if ok {
            Status::Ok
        } else {
            Status::Fail("la serie no es monótona".into())
        },
    }
}

/// `E` de las fuerzas entre dovelas, reconstruidas desde los campos de las dovelas (no del solver). El cortante entre
/// dovelas es `X = λ·f·E`, con `f` el valor de la función en cada cara (`faces`: `1` en Spencer): la recurrencia de la
/// carga de una dovela es `E_{k+1}·D_der = E_k·D_izq + q`, con `D = (sin α − λ f cos α)·tan φ + (cos α + λ f sin α)·F` y
/// `q = F·W*·sin α − R + (F·cos α + tan φ·sin α)·H`, y `W* = weight + weight_extra`, `R = (W* cos α − u·b)·tan φ + c·b`.
fn interslice(r: &MethodReport, fos: f64, lambda: f64, faces: &[f64]) -> Vec<f64> {
    let mut e = vec![0.0];
    for (k, s) in r.slices.iter().enumerate() {
        let (sin, cos) = s.alpha.sin_cos();
        let w = s.total_weight();
        let d = |f: f64| (sin - lambda * f * cos) * s.tan_phi + (cos + lambda * f * sin) * fos;
        let resist =
            (w * cos - s.pore_pressure * s.base_length) * s.tan_phi + s.cohesion * s.base_length;
        let thrust = (fos * cos + s.tan_phi * sin) * s.h_force;
        let q = fos * w * sin - resist + thrust;
        let last = *e.last().unwrap_or(&0.0);
        e.push((last * d(faces[k]) + q) / d(faces[k + 1]));
    }
    e
}

fn is_air(s: &ogs_core::slicer::Slice) -> bool {
    s.weight == 0.0 && s.cohesion == 0.0 && s.tan_phi == 0.0
}

/// `(Fx, Fy, M)` normalizados de toda la masa: las fuerzas entre `Σ W*` y el momento entre `Σ |W*·rx|`, con `N'` y `S` de
/// la recurrencia de `interslice`, el peso del suelo en el punto medio de la base y las fuerzas entre dovelas
/// cancelándose. El momento del agua y de las cargas sobre el centro de un círculo sale de `R·driving_extra`
/// (`s·m_o + s·V·(xm − xo)`), como en `f3g1a_water.rs`; una polilínea con fuerzas extra no está cubierta.
fn global_residual(model: &Model, r: &MethodReport) -> Result<(f64, f64, f64), String> {
    let lambda = r.lambda.ok_or("el método no trae λ")?;
    let fos = r.fos.ok_or("el método no trae FS")?;
    if model.analysis.seismic.is_some() {
        return Err("la puerta equilibrium no cubre filas con sismo".into());
    }
    let s_dir = water::sliding_sign(&PreparedModel::new(model).map_err(|e| e.to_string())?);
    let (o, radius) = match &r.surface {
        SurfaceOut::Circle(c) => ((c.xc, c.yc), Some(c.r)),
        SurfaceOut::Polyline { .. } => {
            let s = r.slices.first().ok_or("sin dovelas")?;
            (
                (
                    0.5 * (s.x_left + s.x_right),
                    0.5 * (s.y_base_left + s.y_base_right),
                ),
                None,
            )
        }
    };
    if radius.is_none()
        && r.slices
            .iter()
            .any(|s| s.weight_extra != 0.0 || s.h_force != 0.0)
    {
        return Err("la puerta equilibrium no cubre polilíneas con agua o cargas".into());
    }
    let faces = match r.method {
        MethodKind::MorgensternPrice => {
            let spec = model.analysis.interslice.clone().unwrap_or(IntersliceSpec {
                function: IntersliceFunction::HalfSine,
                points: None,
            });
            interslice_faces(&r.slices, spec.function, spec.points.as_deref())
        }
        _ => vec![1.0; r.slices.len() + 1],
    };
    let e = interslice(r, fos, lambda, &faces);
    let (mut fx, mut fy, mut mo, mut sw, mut sm) = (0.0, 0.0, 0.0, 0.0, 0.0);
    for (k, sl) in r.slices.iter().enumerate() {
        if is_air(sl) {
            continue;
        }
        let (sin, cos) = sl.alpha.sin_cos();
        let w = sl.total_weight();
        let n_eff = w * cos - sl.pore_pressure * sl.base_length - sl.h_force * sin
            + sin * (e[k + 1] - e[k])
            - cos * lambda * (faces[k + 1] * e[k + 1] - faces[k] * e[k]);
        let shear = (sl.cohesion * sl.base_length + n_eff * sl.tan_phi) / fos;
        let n = n_eff + sl.pore_pressure * sl.base_length;
        let (dx, dy) = (sl.x_right - sl.x_left, sl.y_base_right - sl.y_base_left);
        let len = dx.hypot(dy);
        let (tx, ty) = (dx / len, dy / len);
        let (nx, ny) = (-dy / len, dx / len);
        let (xm, ym) = (
            0.5 * (sl.x_left + sl.x_right),
            0.5 * (sl.y_base_left + sl.y_base_right),
        );
        let (bx, by) = (n * nx - shear * s_dir * tx, n * ny - shear * s_dir * ty);
        let (re_fx, re_v) = (s_dir * sl.h_force, sl.weight_extra);
        let re_mo = radius.map_or(0.0, |rad| {
            s_dir * rad * sl.driving_extra - re_v * (xm - o.0)
        });
        fx += bx + re_fx;
        fy += by - sl.weight - re_v;
        mo += (xm - o.0) * by - (ym - o.1) * bx;
        mo += -(xm - o.0) * sl.weight + re_mo;
        sw += sl.weight + re_v;
        sm += (sl.weight * (xm - o.0)).abs() + re_v * (xm - o.0).abs();
    }
    Ok((fx / sw, fy / sw, mo / sm))
}

fn gate_equilibrium(row: &Value) -> Outcome {
    let tol = row["residual_tol"].as_f64().unwrap_or(1e-6);
    let methods: Vec<String> = row["methods"]
        .as_array()
        .map(|m| {
            m.iter()
                .filter_map(|x| x.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_else(|| vec!["spencer".into(), "morgenstern_price".into()]);
    let label = format!("residuo < {tol:.0e} ({})", methods.join(", "));
    let (model, report) = match analyze_doc(&row["model"]) {
        Ok(ok) => ok,
        Err(status) => {
            return Outcome {
                expected: label,
                engine: "—".into(),
                status,
            };
        }
    };
    let mut shown = Vec::new();
    let mut worst = 0.0_f64;
    for name in &methods {
        let Some(r) = report.results.iter().find(|r| &method_name(r) == name) else {
            return Outcome {
                expected: label,
                engine: "—".into(),
                status: Status::Error(format!("el informe no trae el método {name}")),
            };
        };
        match global_residual(&model, r) {
            Ok((fx, fy, m)) => {
                let res = fx.abs().max(fy.abs()).max(m.abs());
                shown.push(format!("{name} {res:.1e}"));
                worst = worst.max(res);
            }
            Err(why) => {
                return Outcome {
                    expected: label,
                    engine: "—".into(),
                    status: Status::Error(why),
                };
            }
        }
    }
    Outcome {
        expected: label,
        engine: shown.join("; "),
        status: if worst <= tol {
            Status::Ok
        } else {
            Status::Fail(format!("residuo {worst:.1e}"))
        },
    }
}

fn gate_diagnostic(row: &Value) -> Outcome {
    let method = row_method(row, &row["model"]);
    match analyze_doc(&row["model"]) {
        Err(Status::Red(stub)) => Outcome {
            expected: "diagnóstico".into(),
            engine: "—".into(),
            status: Status::Red(stub),
        },
        Err(status) => Outcome {
            expected: "diagnóstico".into(),
            engine: "—".into(),
            status,
        },
        Ok((_, report)) => Outcome {
            expected: "diagnóstico".into(),
            engine: f(fos_of(&report, &method)),
            status: Status::Diag,
        },
    }
}

/// Corre una fila por su puerta. Un pánico que escapa (de las puertas mismas) es un `Error`.
fn run_row(row: &Value) -> (String, Outcome) {
    let gate = row["gate"].as_str().unwrap_or("?").to_string();
    let run = catch_unwind(AssertUnwindSafe(|| match gate.as_str() {
        "oracle" => gate_oracle(row),
        "published" => gate_published(row),
        "prototype" => gate_prototype(row),
        "bound" => gate_bound(row),
        "identity" => gate_identity(row),
        "monotonic" => gate_monotonic(row),
        "equilibrium" => gate_equilibrium(row),
        "diagnostic" => gate_diagnostic(row),
        other => Outcome {
            expected: "—".into(),
            engine: "—".into(),
            status: Status::Error(format!("puerta desconocida: {other}")),
        },
    }));
    let outcome = run.unwrap_or_else(|payload| Outcome {
        expected: "—".into(),
        engine: "—".into(),
        status: panic_status(&payload),
    });
    (gate, outcome)
}

/// Corre todas las filas con el gancho de pánico en silencio (un stub que cae no imprime su traza) y devuelve la tabla.
fn run_rows(rows: &[(String, Value)]) -> Vec<(String, String, Outcome)> {
    let _guard = HOOK.lock().unwrap_or_else(|p| p.into_inner());
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let table = rows
        .iter()
        .map(|(id, row)| {
            let (gate, outcome) = run_row(row);
            (id.clone(), gate, outcome)
        })
        .collect();
    std::panic::set_hook(previous);
    table
}

fn print_table(table: &[(String, String, Outcome)]) {
    let width = table
        .iter()
        .map(|(id, ..)| id.chars().count())
        .max()
        .unwrap_or(2)
        .max(2);
    println!(
        "{:<width$} | {:<11} | {:<34} | {:<30} | estado",
        "id", "puerta", "esperado", "motor"
    );
    for (id, gate, o) in table {
        println!(
            "{id:<width$} | {gate:<11} | {:<34} | {:<30} | {}",
            o.expected,
            o.engine,
            o.status.label()
        );
    }
}

// ----------------------------------------------------------------------------------------------------- las pruebas

/// Cada documento de una fila: `model`, `identity.reference_model`, `series[]` y, en la cota (`bound`), los `model` y
/// `reference_model` de cada par.
fn documents(row: &Value) -> Vec<(String, &Value)> {
    let mut docs = Vec::new();
    if !row["model"].is_null() {
        docs.push(("model".to_string(), &row["model"]));
    }
    if !row["identity"]["reference_model"].is_null() {
        docs.push((
            "identity.reference_model".to_string(),
            &row["identity"]["reference_model"],
        ));
    }
    if let Some(series) = row["series"].as_array() {
        docs.extend(series.iter().map(|d| ("series[]".to_string(), d)));
    }
    if let Some(pairs) = row["pairs"].as_array() {
        for (k, pair) in pairs.iter().enumerate() {
            docs.push((format!("pairs[{k}].model"), &pair["model"]));
            docs.push((
                format!("pairs[{k}].reference_model"),
                &pair["reference_model"],
            ));
        }
    }
    docs
}

/// Las puertas de F10.11 y de E20b §8 que el arnés corre.
const GATES: [&str; 8] = [
    "oracle",
    "published",
    "prototype",
    "bound",
    "identity",
    "monotonic",
    "equilibrium",
    "diagnostic",
];

// --------------------------------------------------------------------------------- el pánico tolerado de W1c

/// El mensaje de `todo!("AG-W1c")` de la consulta de la grilla (`pore::initial_pressure`, hasta W1b): el único pánico
/// que la tolerancia admite, y solo en un documento que declara una grilla de presión.
const W1C_STUB: &str = "not yet implemented: AG-W1c";

/// Corre `f` con el gancho de pánico en silencio (un stub que cae no imprime su traza). Toma [`HOOK`], así que no se
/// puede llamar desde dentro de [`run_rows`].
fn silent<T>(f: impl FnOnce() -> T) -> std::thread::Result<T> {
    let _guard = HOOK.lock().unwrap_or_else(|p| p.into_inner());
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let out = catch_unwind(AssertUnwindSafe(f));
    std::panic::set_hook(previous);
    out
}

/// `true` cuando el modelo declara una grilla de presión (F10.4): `water.pore_grids` con alguna grilla, o un material
/// con `pore_grid`. El stub de W1c solo se alcanza con uno de los dos.
fn declares_pore_grid(model: &Model) -> bool {
    let grids = model
        .water
        .as_ref()
        .and_then(|w| w.pore_grids.as_deref())
        .is_some_and(|g| !g.is_empty());
    grids || model.materials.iter().any(|m| m.pore_grid.is_some())
}

/// Lo que `check_doc` encontró en un documento de una fila.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DocCheck {
    /// `prepare` pasó entero.
    Prepared,
    /// Validó, y `prepare` llegó al stub `AG-W1c` con una grilla declarada.
    ToleratedW1c,
}

/// Un documento de una fila: se lee con `serde_json::from_value::<Model>` y valida **siempre**; después `prepare` con
/// `run`. `Err` es el motivo por el que la fila no sirve.
fn check_doc_with(
    doc: &Value,
    run: impl FnOnce(&Model) -> Result<Prepared, OgsError>,
) -> Result<DocCheck, String> {
    let model: Model =
        serde_json::from_value(doc.clone()).map_err(|e| format!("no se lee como modelo: {e}"))?;
    // La validación va aparte y antes: `prepare` la llama primero, pero un pánico del stub no debe poder saltársela.
    validate_document(&model).map_err(|e| format!("no valida: {e}"))?;
    let grid = declares_pore_grid(&model);
    match silent(|| run(&model)) {
        Ok(Ok(_)) => Ok(DocCheck::Prepared),
        Ok(Err(e)) => Err(format!("no valida: {e}")),
        Err(payload) => {
            let message = panic_message(payload.as_ref());
            if grid && message.contains(W1C_STUB) {
                Ok(DocCheck::ToleratedW1c)
            } else {
                Err(format!("pánico: {message}"))
            }
        }
    }
}

fn check_doc(doc: &Value) -> Result<DocCheck, String> {
    check_doc_with(doc, prepare)
}

/// Recorre las filas de `dir`: cada documento se lee, valida y pasa `prepare` (con la única tolerancia, la del stub `AG-W1c`
/// en un documento con grilla). Con `index`, las filas del directorio son además las de su `INDEX.json`, con la misma puerta.
fn parse_and_validate(dir: &Path, index: bool) {
    let rows = load_rows(dir);
    println!("{} filas en {}", rows.len(), dir.display());
    assert!(
        !rows.is_empty(),
        "no hay filas de aceptación en {}: las trae el redactor de filas; la variable de entorno cambia el directorio",
        dir.display()
    );
    let mut bad = Vec::new();
    let mut tolerated = Vec::new();
    let mut docs_total = 0_usize;
    for (id, row) in &rows {
        let gate = row["gate"].as_str().unwrap_or("");
        if !GATES.contains(&gate) {
            bad.push(format!("{id}: puerta desconocida {gate:?}"));
        }
        let docs = documents(row);
        if docs.is_empty() {
            bad.push(format!(
                "{id}: la fila no trae ningún documento (model, identity.reference_model, series o pairs)"
            ));
        }
        for (what, doc) in docs {
            docs_total += 1;
            match check_doc(doc) {
                Ok(DocCheck::Prepared) => {}
                Ok(DocCheck::ToleratedW1c) => {
                    tolerated.push(format!("{id} [{what}]"));
                    println!("{id} [{what}]: valida; `prepare` llega al stub AG-W1c");
                }
                Err(why) => bad.push(format!("{id} [{what}]: {why}")),
            }
        }
    }
    if index {
        let entries = index_entries(dir);
        if !entries.is_empty() {
            let found: Vec<(String, String)> = rows
                .iter()
                .map(|(id, row)| (id.clone(), row["gate"].as_str().unwrap_or("").to_string()))
                .collect();
            if found != entries {
                bad.push(format!(
                    "las filas del directorio no son las de INDEX.json:\n  directorio: {found:?}\n  INDEX.json: {entries:?}"
                ));
            }
        }
    }
    println!(
        "{docs_total} documento(s) en {} filas: {} validan y pasan `prepare`; {} validan y `prepare` llega al stub AG-W1c",
        rows.len(),
        docs_total - tolerated.len(),
        tolerated.len()
    );
    assert!(
        bad.is_empty(),
        "{} problema(s) en las filas de {}:\n{}",
        bad.len(),
        dir.display(),
        bad.join("\n")
    );
}

/// Corre cada fila de `dir` por su puerta dentro de `catch_unwind` e imprime la tabla; falla mientras alguna fila de
/// aceptación no quede en `ok` (o `diag`).
fn red(dir: &Path) {
    let rows = load_rows(dir);
    println!("{} filas en {}", rows.len(), dir.display());
    assert!(
        !rows.is_empty(),
        "no hay filas de aceptación en {}: llegan con docs/ag/contrato/ (el redactor de filas); la variable de entorno cambia el directorio",
        dir.display()
    );
    let table = run_rows(&rows);
    print_table(&table);
    let count =
        |pred: &dyn Fn(&Status) -> bool| table.iter().filter(|(_, _, o)| pred(&o.status)).count();
    let (ok, diag) = (count(&|s| *s == Status::Ok), count(&|s| *s == Status::Diag));
    let (red, fail) = (
        count(&|s| matches!(s, Status::Red(_))),
        count(&|s| matches!(s, Status::Fail(_))),
    );
    let error = count(&|s| matches!(s, Status::Error(_)));
    println!(
        "{} filas: {ok} ok, {diag} diag, {red} RED (stub), {fail} FALLA, {error} ERROR",
        table.len()
    );
    let pending: Vec<String> = table
        .iter()
        .filter(|(_, _, o)| !matches!(o.status, Status::Ok | Status::Diag))
        .map(|(id, gate, o)| format!("{id} [{gate}]: {}", o.status.label()))
        .collect();
    assert!(
        pending.is_empty(),
        "{} de {} filas sin cumplir ({red} en un stub, {fail} con la aserción rota, {error} con error):\n{}",
        pending.len(),
        table.len(),
        pending.join("\n")
    );
}

#[test]
fn ag_filas_parse_and_validate() {
    parse_and_validate(&filas_dir(), false);
}

#[test]
fn ag_filas_red() {
    red(&filas_dir());
}

#[test]
fn ag2_filas_parse_and_validate() {
    parse_and_validate(&ag2_filas_dir(), true);
}

#[test]
fn ag2_filas() {
    red(&ag2_filas_dir());
}

/// `base_ok.json` de las filas AG2: el estático de cada fila, sin `rapid_drawdown`, `drawdown` ni `bbar` (su nota), corre en el
/// motor de hoy y da el FS que el candidato dio, `round(FS, 10)`: `|FS − base| ≤ 5e-11` (la respuesta del coordinador a la
/// pregunta de AG2-0). Los avisos del estático son los que guardó el candidato, cuando los trae. Es verde hoy y sigue siéndolo
/// cuando W2 llegue: no lee ningún campo del desembalse.
#[test]
fn ag2_base_ok_reproduces_the_static_factor() {
    let dir = ag2_filas_dir();
    let base = fs::read_to_string(dir.join("base_ok.json"))
        .unwrap_or_else(|e| panic!("base_ok.json: {e}"));
    let base: Value = serde_json::from_str(&base).expect("base_ok.json es JSON");
    let rows = load_rows(&dir);
    let mut bad = Vec::new();
    let mut checked = 0_usize;
    for (id, row) in &rows {
        let Some(entry) = base["filas"].get(id) else {
            bad.push(format!("{id}: base_ok.json no trae la fila"));
            continue;
        };
        if row["gate"] == "bound" {
            let (Some(pairs), Some(saved)) = (row["pairs"].as_array(), entry["pairs"].as_array())
            else {
                bad.push(format!("{id}: la fila o base_ok.json no trae pairs[]"));
                continue;
            };
            if saved.len() != pairs.len() {
                bad.push(format!(
                    "{id}: base_ok.json trae {} pares y la fila {}",
                    saved.len(),
                    pairs.len()
                ));
                continue;
            }
            for (k, (pair, want)) in pairs.iter().zip(saved).enumerate() {
                checked += 1;
                // the cota saved only the factor of safety of each pair, so its notes are not compared
                if let Err(why) = static_matches(&pair["model"], want, None) {
                    bad.push(format!("{id} pairs[{k}].model: {why}"));
                }
            }
            continue;
        }
        checked += 1;
        // the candidate saved the notes only when there were some: none saved means none expected
        let expected: &[Value] = entry["warnings"].as_array().map_or(&[], Vec::as_slice);
        if let Err(why) = static_matches(&row["model"], &entry["fos"], Some(expected)) {
            bad.push(format!("{id}: {why}"));
        }
    }
    println!(
        "{checked} estático(s) de {} filas cotejados con base_ok.json",
        rows.len()
    );
    assert!(checked > 0, "nada que cotejar en {}", dir.display());
    assert!(
        bad.is_empty(),
        "{} estático(s) sin reproducir el FS del candidato:\n{}",
        bad.len(),
        bad.join("\n")
    );
}

/// El documento sin los campos del desembalse (su nota de `base_ok.json`: `rapid_drawdown`, `drawdown` y `bbar`, y la versión
/// 0.9), como lo corrió el candidato.
fn without_drawdown(doc: &Value) -> Value {
    let mut doc = doc.clone();
    doc["version"] = json!("0.9");
    if let Some(analysis) = doc["analysis"].as_object_mut() {
        analysis.remove("rapid_drawdown");
    }
    for material in doc["materials"].as_array_mut().into_iter().flatten() {
        if let Some(m) = material.as_object_mut() {
            for key in [
                "drawdown",
                "bbar",
                "bbar_fill",
                "piezometric",
                "pore_grid",
                "hu",
            ] {
                m.remove(key);
            }
        }
    }
    doc
}

/// `Err` cuando el estático del documento no da, en cada método de `want` (`{ método: FS }`), el FS guardado a `5e-11`, o
/// cuando sus avisos (sin duplicados, en cualquier orden) no son `warnings`; `None` no mira los avisos.
fn static_matches(doc: &Value, want: &Value, warnings: Option<&[Value]>) -> Result<(), String> {
    let (_, report) = analyze_doc(&without_drawdown(doc))
        .map_err(|s| format!("el estático no corrió: {}", s.label()))?;
    let want = want
        .as_object()
        .ok_or("base_ok.json no trae el FS del estático")?;
    for (method, base) in want {
        let base = base
            .as_f64()
            .ok_or_else(|| format!("el FS guardado de {method} no es un número"))?;
        let got =
            fos_of(&report, method).ok_or_else(|| format!("el estático no dio FS en {method}"))?;
        if (got - base).abs() > 5e-11 {
            return Err(format!(
                "{method}: {got:.12} frente a {base}, |Δ| = {:.1e}",
                (got - base).abs()
            ));
        }
    }
    let Some(want) = warnings else {
        return Ok(());
    };
    let mut got: Vec<String> = report
        .results
        .iter()
        .flat_map(|r| r.warnings.iter().cloned())
        .collect();
    got.sort();
    got.dedup();
    let want: Vec<String> = want
        .iter()
        .filter_map(|w| w.as_str().map(str::to_string))
        .collect();
    if got != want {
        return Err(format!("avisos {got:?} frente a {want:?}"));
    }
    Ok(())
}

/// ACADS 1(a) con línea piezométrica y círculo fijo (Bishop, Spencer y M-P): el motor de hoy, sin campos v0.10.
fn wet(version: &str, methods: Value) -> Value {
    json!({
        "format": "opengeoslide", "version": version, "units": "SI",
        "materials": [{"id": "soil", "name": "Soil", "model": "mohr_coulomb",
                       "unit_weight": 20.0, "cohesion": 3.0, "friction_angle": 19.6}],
        "regions": [{"material": "soil", "polygon": [[20,20],[20,25],[30,25],[50,35],[70,35],[70,20]]}],
        "water": {"unit_weight": 9.81, "piezometric_line": [[20,23],[30,23.5],[50,29],[70,30]]},
        "slope": {"direction": "right_to_left"},
        "analysis": {"methods": methods, "slices": 50, "tolerance": 1e-12, "max_iterations": 2000,
                     "surface": {"type": "circle", "xc": 29.54334963719809, "yc": 53.63784815923435, "r": 28.641487934160704}}
    })
}

fn with_ru(mut doc: Value, ru: f64) -> Value {
    doc["materials"][0]["ru"] = json!(ru);
    doc
}

fn row_of(gate: &str, extra: Value) -> Value {
    let mut row = json!({"id": "t", "capability": "t", "gate": gate});
    for (k, v) in extra.as_object().unwrap() {
        row[k] = v.clone();
    }
    row
}

fn statuses(rows: Vec<(&str, Value)>) -> Vec<Status> {
    let rows: Vec<(String, Value)> = rows
        .into_iter()
        .map(|(id, v)| (id.to_string(), v))
        .collect();
    run_rows(&rows)
        .into_iter()
        .map(|(_, _, o)| o.status)
        .collect()
}

#[test]
fn the_gates_work_on_rows_the_engine_already_passes() {
    let base = wet("0.10", json!(["bishop"]));
    let fos = {
        let (_, report) = analyze_doc(&base).expect("the base analyzes");
        fos_of(&report, "bishop").expect("bishop")
    };
    // A field that still needs the physics of a wave (AG-W1a and AG-W1b-b landed: lines, `dry`, `Hu` and B̄ run; the query of
    // a grid is AG-W1c).
    let hu_half = {
        let mut d = base.clone();
        d["water"]["pore_grids"] = json!([{
            "id": "g", "quantity": "pore_pressure", "interpolation": "tin",
            "points": [[20, 20, 10], [70, 20, 10], [45, 35, 10]]
        }]);
        d["materials"][0]["pore_grid"] = json!("g");
        d
    };
    // the same slope with the pool above the ground inside the mass: its report carries the note `water_above_ground`
    let ponded = {
        let mut d = wet("0.10", json!(["bishop"]));
        d["water"]["piezometric_line"] = json!([[20, 23], [30, 30], [50, 40], [70, 30]]);
        d
    };
    let (fos_ponded, ponded_warnings) = {
        let (_, report) = analyze_doc(&ponded).expect("the ponded model analyzes");
        let r = &report.results[0];
        let warnings = r.warnings.clone();
        assert!(
            warnings.iter().any(|w| w == "water_above_ground"),
            "the ponded model must carry its note: {warnings:?}"
        );
        (
            r.fos.expect("bishop converges on the ponded model"),
            json!(warnings),
        )
    };
    let two_methods = wet("0.10", json!(["bishop", "spencer"]));
    let st = statuses(vec![
        // oracle / published: the FS of the engine itself, and one that is far away
        (
            "oracle_ok",
            row_of(
                "oracle",
                json!({"model": base, "expected": {"method": "bishop", "fos": fos, "rel_tol": 1e-9}}),
            ),
        ),
        (
            "published_ok",
            row_of(
                "published",
                json!({"model": base, "expected": {"method": "bishop", "fos": fos * 1.005, "rel_tol": 1e-2}}),
            ),
        ),
        (
            "oracle_far",
            row_of(
                "oracle",
                json!({"model": base, "expected": {"method": "bishop", "fos": fos * 1.2, "rel_tol": 1e-3}}),
            ),
        ),
        // identity: the same document with and without a neutral field, and with a real difference
        (
            "identity_bytes_ok",
            row_of(
                "identity",
                json!({"model": wet("0.10", json!(["bishop"])),
            "identity": {"reference_model": wet("0.9", json!(["bishop"])), "compare": "report_bytes", "tol": 0.0}}),
            ),
        ),
        (
            "identity_bytes_differs",
            row_of(
                "identity",
                json!({"model": with_ru(base.clone(), 0.2),
            "identity": {"reference_model": base, "compare": "report_bytes", "tol": 0.0}}),
            ),
        ),
        (
            "identity_fos_rel_ok",
            row_of(
                "identity",
                json!({"model": base,
            "identity": {"reference_model": base, "compare": "fos_rel", "tol": 1e-12}}),
            ),
        ),
        (
            "identity_fos_rel_differs",
            row_of(
                "identity",
                json!({"model": with_ru(base.clone(), 0.2),
            "identity": {"reference_model": base, "compare": "fos_rel", "tol": 1e-12}}),
            ),
        ),
        // monotonic: more pore pressure lowers the FS; the reverse order does not
        (
            "monotonic_ok",
            row_of(
                "monotonic",
                json!({"expect": "non_increasing", "series": [
            with_ru(base.clone(), 0.0), with_ru(base.clone(), 0.2), with_ru(base.clone(), 0.4)]}),
            ),
        ),
        (
            "monotonic_broken",
            row_of(
                "monotonic",
                json!({"expect": "non_increasing", "series": [
            with_ru(base.clone(), 0.4), with_ru(base.clone(), 0.2), with_ru(base.clone(), 0.0)]}),
            ),
        ),
        // equilibrium: Spencer and M-P close the whole mass; a tolerance of 0 cannot be met
        (
            "equilibrium_ok",
            row_of(
                "equilibrium",
                json!({"model": wet("0.10", json!(["spencer", "morgenstern_price"])),
            "methods": ["spencer", "morgenstern_price"], "residual_tol": 1e-6}),
            ),
        ),
        (
            "equilibrium_tol_zero",
            row_of(
                "equilibrium",
                json!({"model": wet("0.10", json!(["spencer"])),
            "methods": ["spencer"], "residual_tol": 0.0}),
            ),
        ),
        // diagnostic: it runs and never fails, also when the engine says nothing
        ("diagnostic", row_of("diagnostic", json!({"model": base}))),
        // the stubs: a field that needs the physics of a wave falls in its stub, by name
        (
            "stub_bbar",
            row_of(
                "oracle",
                json!({"model": hu_half, "expected": {"method": "bishop", "fos": 1.0, "rel_tol": 1e-3}}),
            ),
        ),
        (
            "stub_in_a_series",
            row_of(
                "monotonic",
                json!({"expect": "non_increasing", "series": [base.clone(), hu_half.clone()]}),
            ),
        ),
        // prototype (E20b §8): the FS as `oracle`; the stages need the block `rapid_drawdown` of the report; the notes
        // of the row must be in the report
        (
            "prototype_ok",
            row_of(
                "prototype",
                json!({"model": base, "expected": {"method": "bishop", "fos": fos, "rel_tol": 1e-9}}),
            ),
        ),
        (
            "prototype_stages_need_the_block",
            row_of(
                "prototype",
                json!({"model": base, "expected": {"method": "bishop", "fos": fos, "rel_tol": 1e-9, "stages": {"1": fos}}}),
            ),
        ),
        (
            "prototype_warnings_ok",
            row_of(
                "prototype",
                json!({"model": ponded, "expected": {"method": "bishop", "fos": fos_ponded, "rel_tol": 1e-9, "warnings": ponded_warnings}}),
            ),
        ),
        (
            "prototype_warning_missing",
            row_of(
                "prototype",
                json!({"model": ponded, "expected": {"method": "bishop", "fos": fos_ponded, "rel_tol": 1e-9,
                                                     "warnings": ["rapid_drawdown_stage1_unstable"]}}),
            ),
        ),
        // published compares the stages too
        (
            "published_stages_need_the_block",
            row_of(
                "published",
                json!({"model": base, "expected": {"method": "bishop", "fos": fos, "rel_tol": 1e-2, "stages": {"1": fos}}}),
            ),
        ),
        // bound (E20b §8): every pair under the factor, in every method of the pair; a factor below 1 fails
        (
            "bound_ok",
            row_of(
                "bound",
                json!({"model": with_ru(base.clone(), 0.2), "factor": 1.0,
                       "pairs": [{"model": with_ru(base.clone(), 0.2), "reference_model": base.clone()},
                                 {"model": with_ru(base.clone(), 0.4), "reference_model": base}]}),
            ),
        ),
        (
            "bound_two_methods_ok",
            row_of(
                "bound",
                json!({"model": with_ru(two_methods.clone(), 0.2), "factor": 1.0,
                       "pairs": [{"model": with_ru(two_methods.clone(), 0.2), "reference_model": two_methods}]}),
            ),
        ),
        (
            "bound_factor_below_one",
            row_of(
                "bound",
                json!({"model": base, "factor": 0.99,
                       "pairs": [{"model": base, "reference_model": base}]}),
            ),
        ),
        (
            "bound_without_pairs",
            row_of("bound", json!({"model": base, "factor": 1.0})),
        ),
        (
            "bound_stub_in_a_pair",
            row_of(
                "bound",
                json!({"model": hu_half, "factor": 1.0,
                       "pairs": [{"model": hu_half, "reference_model": base}]}),
            ),
        ),
        // other things that are not a stub
        ("unknown_gate", row_of("oraculo", json!({"model": base}))),
        (
            "unreadable_model",
            row_of(
                "oracle",
                json!({"model": {"format": "x"}, "expected": {"fos": 1.0, "rel_tol": 1e-3}}),
            ),
        ),
    ]);
    let want = [
        Status::Ok,
        Status::Ok,
        Status::Fail(String::new()),
        Status::Ok,
        Status::Fail(String::new()),
        Status::Ok,
        Status::Fail(String::new()),
        Status::Ok,
        Status::Fail(String::new()),
        Status::Ok,
        Status::Fail(String::new()),
        Status::Diag,
        Status::Red("AG-W1c".into()),
        Status::Red("AG-W1c".into()),
        Status::Ok,
        Status::Error(String::new()),
        Status::Ok,
        Status::Fail(String::new()),
        Status::Error(String::new()),
        Status::Ok,
        Status::Ok,
        Status::Fail(String::new()),
        Status::Error(String::new()),
        Status::Red("AG-W1c".into()),
        Status::Error(String::new()),
        Status::Error(String::new()),
    ];
    assert_eq!(st.len(), want.len());
    for (k, (got, want)) in st.iter().zip(&want).enumerate() {
        let same = match (got, want) {
            (Status::Fail(_), Status::Fail(_)) | (Status::Error(_), Status::Error(_)) => true,
            (a, b) => a == b,
        };
        assert!(same, "fila {k}: {got:?}, se esperaba {want:?}");
    }
}

#[test]
fn the_stub_names_are_read_from_the_panic_message() {
    assert_eq!(
        stub_name("not yet implemented: AG-W1a"),
        Some("AG-W1a".to_string())
    );
    assert_eq!(
        stub_name("not yet implemented: AG-W1c: grilla"),
        Some("AG-W1c".to_string())
    );
    assert_eq!(
        stub_name("not yet implemented: AG-W2"),
        Some("AG-W2".to_string())
    );
    assert_eq!(stub_name("index out of bounds"), None);
}

/// El tolerado de `ag_filas_parse_and_validate`: con `AG-W1c` implementado, `prepare` pasa entero también con
/// `pore_grid`; la tolerancia estrecha sigue viva para el stub `AG-W1c` de un documento con grilla declarada (se
/// comprueba con un stub simulado, porque `PoreGridModel::build` ya no cae), y cualquier otro pánico, el propio stub
/// sin grilla declarada y un error del motor siguen fallando.
#[test]
fn only_the_w1c_stub_of_a_grid_document_is_tolerated() {
    let plain = wet("0.10", json!(["bishop"]));
    let mut with_grid = plain.clone();
    with_grid["water"]["pore_grids"] = json!([{
        "id": "g", "quantity": "pore_pressure", "interpolation": "tin",
        "points": [[20, 20, 10], [70, 20, 10], [45, 35, 10]]
    }]);
    with_grid["materials"][0]["pore_grid"] = json!("g");

    // El `prepare` de verdad: valida, construye la grilla válida que el material usa (AG-W1c) y pasa entero.
    assert_eq!(check_doc(&with_grid), Ok(DocCheck::Prepared));
    // Sin grilla, `prepare` pasa entero.
    assert_eq!(check_doc(&plain), Ok(DocCheck::Prepared));

    // La tolerancia estrecha sigue viva: el stub `AG-W1c` de un documento con grilla declarada se tolera.
    let tolerated = check_doc_with(&with_grid, |_| panic!("{W1C_STUB}"));
    assert_eq!(
        tolerated,
        Ok(DocCheck::ToleratedW1c),
        "el stub con grilla declarada se tolera: {tolerated:?}"
    );
    // El stub de W1c sin grilla declarada: falla (la tolerancia es por documento, no por mensaje).
    let undeclared = check_doc_with(&plain, |_| panic!("{W1C_STUB}"));
    assert!(
        matches!(&undeclared, Err(why) if why.contains(W1C_STUB)),
        "el stub sin grilla declarada debe fallar: {undeclared:?}"
    );
    // Otro pánico, en el mismo documento con grilla: falla.
    let other = check_doc_with(&with_grid, |_| panic!("index out of bounds"));
    assert!(
        matches!(&other, Err(why) if why.contains("index out of bounds")),
        "otro pánico debe fallar: {other:?}"
    );
    // Y un error del motor no se tolera.
    let failing = check_doc_with(&with_grid, |_| Err(OgsError::NoSurface));
    assert!(
        matches!(&failing, Err(why) if why.contains("valida")),
        "un error de `prepare` debe fallar: {failing:?}"
    );
}

#[test]
fn rows_and_index_files_are_told_apart() {
    let dir = std::env::temp_dir().join(format!("ag_filas_unit_{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("b.json"), "{\"gate\": \"diagnostic\"}").unwrap();
    fs::write(dir.join("a.json"), "{\"gate\": \"diagnostic\"}").unwrap();
    fs::write(dir.join("INDEX.json"), "[]").unwrap();
    fs::write(dir.join("base_ok.json"), "{\"filas\": {}}").unwrap();
    fs::write(dir.join("_resumen.json"), "{}").unwrap();
    fs::write(dir.join("notas.txt"), "x").unwrap();
    let names: Vec<String> = load_rows(&dir).into_iter().map(|(id, _)| id).collect();
    fs::remove_dir_all(&dir).ok();
    assert_eq!(names, ["a", "b"]);
    assert!(
        load_rows(&dir).is_empty(),
        "a missing directory has no rows"
    );
}

/// `INDEX.json` de las filas AG2 es el índice de las filas del directorio: cada entrada `{id, gate}` es una fila, y
/// `index_entries` las lee en orden de id; sin el archivo, o con otra forma, no dice nada.
#[test]
fn the_index_of_the_rows_directory_is_read_by_id_and_gate() {
    let dir = std::env::temp_dir().join(format!("ag_filas_index_{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    assert!(index_entries(&dir).is_empty(), "no INDEX.json");
    fs::write(
        dir.join("INDEX.json"),
        r#"[{"id": "z", "gate": "bound", "capability": "x"}, {"id": "a", "gate": "prototype"}]"#,
    )
    .unwrap();
    assert_eq!(
        index_entries(&dir),
        [
            ("a".to_string(), "prototype".to_string()),
            ("z".to_string(), "bound".to_string())
        ]
    );
    fs::write(dir.join("INDEX.json"), "{\"rows\": []}").unwrap();
    assert!(index_entries(&dir).is_empty(), "another shape says nothing");
    fs::remove_dir_all(&dir).ok();
    // the rows of the repository: the AG2 directory has its index
    assert!(
        !index_entries(&ag2_filas_dir()).is_empty(),
        "filas_ag2/INDEX.json lists its rows"
    );
}
