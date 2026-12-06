//! AG2-0, pruebas de unidad de la envolvente del desembalse rápido (contrato `briefs/10_CONTRATOS_AG.md`, E20b §3).
//!
//! `docs/ag/contrato/drawdown_unidades.json` guarda las cifras del prototipo X57 (EM 1110-2-1902, ap. G; psf y grados) y
//! aquí se comparan con las funciones puras de `drawdown.rs`: `kc1_envelope` (G-5, G-6), `Kc1Envelope::tau` (G-9), `kf`
//! (G-7, G-8), `tau_kf` (G-10), `kc` (G-11), `tau_ff_g12` (G-12), `tau_ff` (G-9 a G-12 con el acotado y el *fallback* con
//! su bandera) y `envelope_1970` (G-18, G-19).
//!
//! Cada caso corre dentro de `catch_unwind` e imprime la tabla `caso | esperado | motor | estado`; la prueba falla mientras
//! algún caso no quede en `ok`. Hoy las funciones son `todo!("AG-W2")`: el estado es `RED(AG-W2)`. Cuando W2 las llene, la
//! prueba queda verde sin cambios.
//!
//! Tolerancia `1e-12`, salvo contra la figura (G-5/G-6 y G-8), al 0,1 %. `1e-12` es mixto: `|motor − esperado| ≤
//! tol·máx(1, |esperado|)`, absoluto para valores pequeños y relativo para los demás (en psf las cifras llegan a 1e4, donde
//! 1e-12 absoluto es menos de un ulp). Las cifras del archivo son las del prototipo recalculadas por
//! `docs/ag/contrato/build_filas_ag2.py`; el archivo es del coordinador y aquí solo se lee.

use ogs_core::drawdown::{self, Kc1Envelope, UndrainedStrength};
use serde_json::Value;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::PathBuf;
use std::sync::Mutex;

/// Un solo hilo cambia el gancho de pánico a la vez.
static HOOK: Mutex<()> = Mutex::new(());

/// Tolerancia de las cifras del prototipo.
const TOL: f64 = 1e-12;
/// Tolerancia contra la figura del manual (G-5/G-6 y G-8).
const TOL_FIGURA: f64 = 1e-3;

fn unidades_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../docs/ag/contrato/drawdown_unidades.json")
}

/// El archivo de las cifras.
fn unidades() -> Value {
    let path = unidades_path();
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    serde_json::from_str(&text).expect("drawdown_unidades.json es JSON")
}

fn num(v: &Value) -> f64 {
    v.as_f64()
        .unwrap_or_else(|| panic!("no es un número en drawdown_unidades.json: {v}"))
}

/// `Ok(motor)` cuando `got` está a `tol` de `want` (mixto: `tol·máx(1, |want|)`), o el motivo.
fn close(got: f64, want: f64, tol: f64) -> Result<f64, String> {
    let delta = (got - want).abs();
    if delta <= tol * want.abs().max(1.0) {
        Ok(got)
    } else {
        Err(format!(
            "{got} frente a {want} (|Δ| = {delta:.1e} > {tol:.0e})"
        ))
    }
}

/// Ninguna bandera: `Kc` dentro de `[1, Kf]` y sin *fallback*.
fn no_flags(s: &UndrainedStrength) -> Result<(), String> {
    if s.clamped {
        return Err("clamped = true, se esperaba false".into());
    }
    if s.fallback {
        return Err("fallback = true, se esperaba false".into());
    }
    Ok(())
}

/// Un caso de unidad: lo que se imprime bajo «esperado» y lo que corre.
struct Case {
    name: String,
    expected: String,
    run: Box<dyn FnOnce() -> Result<String, String>>,
}

fn case(
    name: impl Into<String>,
    expected: impl Into<String>,
    run: impl FnOnce() -> Result<String, String> + 'static,
) -> Case {
    Case {
        name: name.into(),
        expected: expected.into(),
        run: Box::new(run),
    }
}

#[derive(Debug, PartialEq)]
enum Status {
    Ok,
    /// El stub de la ola 2 (`AG-W2`): el RED esperado hoy.
    Red(String),
    /// La cifra no se cumple.
    Fail(String),
    /// Cualquier otra cosa.
    Error(String),
}

impl Status {
    fn label(&self) -> String {
        match self {
            Status::Ok => "ok".into(),
            Status::Red(stub) => format!("RED({stub})"),
            Status::Fail(why) => format!("FALLA: {why}"),
            Status::Error(why) => format!("ERROR: {why}"),
        }
    }
}

fn panic_message(payload: &(dyn std::any::Any + Send)) -> String {
    payload
        .downcast_ref::<String>()
        .cloned()
        .or_else(|| payload.downcast_ref::<&str>().map(|s| (*s).to_string()))
        .unwrap_or_default()
}

/// Corre cada caso con el gancho de pánico en silencio: `(caso, esperado, motor, estado)`.
fn run_cases(cases: Vec<Case>) -> Vec<(String, String, String, Status)> {
    let _guard = HOOK.lock().unwrap_or_else(|p| p.into_inner());
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let table = cases
        .into_iter()
        .map(|c| {
            let out = catch_unwind(AssertUnwindSafe(c.run));
            let (engine, status) = match out {
                Ok(Ok(text)) => (text, Status::Ok),
                Ok(Err(why)) => ("—".into(), Status::Fail(why)),
                Err(payload) => {
                    let message = panic_message(payload.as_ref());
                    if message.contains("AG-W2") {
                        ("—".into(), Status::Red("AG-W2".into()))
                    } else {
                        ("—".into(), Status::Error(format!("pánico: {message}")))
                    }
                }
            };
            (c.name, c.expected, engine, status)
        })
        .collect();
    std::panic::set_hook(previous);
    table
}

/// Las cifras del ejemplo (`c_r`, `φ_r`, `φ′`): las secciones G-9 a G-12 y la de 1970 las usan.
struct Ejemplo {
    c_r: f64,
    phi_r: f64,
    phi: f64,
}

/// Todos los casos del archivo, en su orden.
fn build_cases(u: &Value) -> Vec<Case> {
    let ej = Ejemplo {
        c_r: num(&u["ejemplo"]["c_r"]),
        phi_r: num(&u["ejemplo"]["phi_r"]),
        phi: num(&u["ejemplo"]["phi"]),
    };
    let mut cases = Vec::new();

    // G-5 y G-6: la envolvente de Kc = 1, y contra la figura del manual.
    {
        let g = &u["G5_G6"];
        let (d, psi, tan_psi) = (num(&g["d"]), num(&g["psi_deg"]), num(&g["tan_psi"]));
        let (fd, fpsi) = (num(&g["figura"]["d"]), num(&g["figura"]["psi_deg"]));
        cases.push(case(
            "G-5/G-6 d, ψ y tan ψ de la envolvente de Kc = 1 (figura al 0,1 %)",
            format!("d {d}, ψ {psi}, tan ψ {tan_psi}"),
            move || {
                let e: Kc1Envelope = drawdown::kc1_envelope(ej.c_r, ej.phi_r, ej.phi);
                close(e.d, d, TOL)?;
                close(e.psi_deg, psi, TOL)?;
                close(e.tan_psi, tan_psi, TOL)?;
                close(e.d, fd, TOL_FIGURA)?;
                close(e.psi_deg, fpsi, TOL_FIGURA)?;
                Ok(format!("d {}, ψ {}, tan ψ {}", e.d, e.psi_deg, e.tan_psi))
            },
        ));
    }

    // G-7: Kf con c′ = 0, por φ′ (no lee σ′fc).
    {
        let g = &u["G7"];
        let c = num(&g["c"]);
        for (key, want) in g["kf_por_phi"].as_object().expect("G7.kf_por_phi") {
            let phi: f64 = key.parse().expect("una clave de G7.kf_por_phi es un φ′");
            let want = num(want);
            cases.push(case(
                format!("G-7 Kf con φ′ = {key}"),
                format!("{want}"),
                move || {
                    let got = drawdown::kf(c, phi, 1000.0).ok_or("Kf no finito")?;
                    close(got, want, TOL).map(|x| x.to_string())
                },
            ));
        }
    }

    // G-8: Kf con c′ > 0; con σ′fc ≤ c′·cos φ′ no es finito y τff toma el fallback.
    {
        let g = &u["G8"];
        let (c, sigma_fc, phi, kf, kf_figura) = (
            num(&g["c"]),
            num(&g["sigma_fc"]),
            num(&g["phi"]),
            num(&g["kf"]),
            num(&g["kf_figura"]),
        );
        cases.push(case(
            "G-8 Kf con c′ > 0 (figura al 0,1 %)",
            format!("{kf} (figura {kf_figura})"),
            move || {
                let got = drawdown::kf(c, phi, sigma_fc).ok_or("Kf no finito")?;
                close(got, kf, TOL)?;
                close(got, kf_figura, TOL_FIGURA)?;
                Ok(got.to_string())
            },
        ));
        let m = &g["sigma_fc_menor_que_c_cos_phi"];
        let (sigma_fc2, tau_ff) = (num(&m["sigma_fc"]), num(&m["tau_ff"]));
        cases.push(case(
            "G-8 σ′fc ≤ c′·cos φ′: Kf no finito, τff = mín(τ₁, τ_Kf) con la bandera kc_fallback",
            format!("τff {tau_ff}, Kf —, fallback"),
            move || {
                if drawdown::kf(c, phi, sigma_fc2).is_some() {
                    return Err("Kf debía no ser finito".into());
                }
                let env = drawdown::kc1_envelope(ej.c_r, ej.phi_r, phi);
                let s = drawdown::tau_ff(sigma_fc2, 0.0, c, phi, &env);
                let t = close(s.tau_ff, tau_ff, TOL)?;
                if !s.fallback || s.kf.is_some() || s.kc.is_some() {
                    return Err(format!(
                        "fallback {}, Kf {:?}, Kc {:?}: se esperaba el fallback",
                        s.fallback, s.kf, s.kc
                    ));
                }
                Ok(format!("τff {t}, Kf —, fallback {}", s.fallback))
            },
        ));
    }

    // G-9: τ(Kc = 1) = d + σ′c·tan ψ; con τc = 0, Kc = 1 y τff = τ(Kc = 1).
    {
        let g = &u["G9"];
        let c = num(&g["c"]);
        for k in g["casos"].as_array().expect("G9.casos") {
            let (sigma_c, tau_kc1, tau_ff, kc) = (
                num(&k["sigma_c"]),
                num(&k["tau_kc1"]),
                num(&k["tau_ff_con_tau_c_0"]),
                num(&k["kc"]),
            );
            cases.push(case(
                format!("G-9 τ(Kc = 1) con σ′c = {sigma_c}"),
                format!("{tau_kc1}"),
                move || {
                    let env = drawdown::kc1_envelope(ej.c_r, ej.phi_r, ej.phi);
                    close(env.tau(sigma_c), tau_kc1, TOL).map(|x| x.to_string())
                },
            ));
            cases.push(case(
                format!("G-9 a G-12 τff con σ′c = {sigma_c} y τc = 0 (Kc = 1)"),
                format!("{tau_ff}, Kc {kc}, sin banderas"),
                move || {
                    let env = drawdown::kc1_envelope(ej.c_r, ej.phi_r, ej.phi);
                    let s = drawdown::tau_ff(sigma_c, 0.0, c, ej.phi, &env);
                    let t = close(s.tau_ff, tau_ff, TOL)?;
                    let got_kc = s.kc.ok_or("Kc es None")?;
                    close(got_kc, kc, TOL)?;
                    no_flags(&s)?;
                    Ok(format!("τff {t}, Kc {got_kc}, sin banderas"))
                },
            ));
        }
    }

    // G-10: τ(Kc = Kf) = c′ + σ′c·tan φ′; con τfc = σ′fc·tan φ′, Kc = Kf y τff = τ(Kc = Kf).
    {
        let g = &u["G10"];
        let c = num(&g["c"]);
        for k in g["casos"].as_array().expect("G10.casos") {
            let (sigma_c, tau_kf, tau_ff, kc, kf) = (
                num(&k["sigma_c"]),
                num(&k["tau_kf"]),
                num(&k["tau_ff_con_kc_igual_kf"]),
                num(&k["kc"]),
                num(&k["kf"]),
            );
            cases.push(case(
                format!("G-10 τ(Kc = Kf) con σ′c = {sigma_c}"),
                format!("{tau_kf}"),
                move || {
                    close(drawdown::tau_kf(c, ej.phi, sigma_c), tau_kf, TOL).map(|x| x.to_string())
                },
            ));
            cases.push(case(
                format!("G-9 a G-12 τff con σ′c = {sigma_c} y τfc = σ′fc·tan φ′ (Kc = Kf)"),
                format!("{tau_ff}, Kc {kc}, Kf {kf}, sin fallback"),
                move || {
                    let env = drawdown::kc1_envelope(ej.c_r, ej.phi_r, ej.phi);
                    let tau_fc = sigma_c * ej.phi.to_radians().tan();
                    let s = drawdown::tau_ff(sigma_c, tau_fc, c, ej.phi, &env);
                    let t = close(s.tau_ff, tau_ff, TOL)?;
                    let got_kc = s.kc.ok_or("Kc es None")?;
                    close(got_kc, kc, TOL)?;
                    let got_kf = s.kf.ok_or("Kf es None")?;
                    close(got_kf, kf, TOL)?;
                    // Kc sits on Kf here, to the last bit: whether the clamp touches it is not asserted, the fallback is
                    if s.fallback {
                        return Err("fallback = true, se esperaba false".into());
                    }
                    Ok(format!("τff {t}, Kc {got_kc}, Kf {got_kf}, sin fallback"))
                },
            ));
        }
    }

    // G-11: Kc = σ′1c/σ′3c a partir de σ′fc y τfc; G-12 con esos mismos datos y en su forma cerrada.
    {
        let g = &u["G11"];
        let (c, phi, kf) = (num(&g["c"]), num(&g["phi"]), num(&g["kf"]));
        for k in g["casos"].as_array().expect("G11.casos") {
            let (kc_dado, sigma_fc, tau_fc, kc_recuperado, kc_de_tau_ff, tau_ff, tau_ff_g12) = (
                num(&k["kc_dado"]),
                num(&k["sigma_fc"]),
                num(&k["tau_fc"]),
                num(&k["kc_recuperado"]),
                num(&k["kc_de_tau_ff"]),
                num(&k["tau_ff"]),
                num(&k["tau_ff_g12"]),
            );
            cases.push(case(
                format!("G-11 Kc con σ′fc = {sigma_fc} y τfc = {tau_fc:.6}"),
                format!("{kc_recuperado} (Kc dado {kc_dado})"),
                move || {
                    let got = drawdown::kc(sigma_fc, tau_fc, phi).ok_or("Kc es None")?;
                    close(got, kc_recuperado, TOL).map(|x| x.to_string())
                },
            ));
            cases.push(case(
                format!("G-9 a G-12 τff con σ′fc = {sigma_fc} y τfc = {tau_fc:.6}"),
                format!("{tau_ff}, Kc {kc_de_tau_ff}, Kf {kf}, sin banderas"),
                move || {
                    let env = drawdown::kc1_envelope(ej.c_r, ej.phi_r, phi);
                    let s = drawdown::tau_ff(sigma_fc, tau_fc, c, phi, &env);
                    let t = close(s.tau_ff, tau_ff, TOL)?;
                    let got_kc = s.kc.ok_or("Kc es None")?;
                    close(got_kc, kc_de_tau_ff, TOL)?;
                    let got_kf = s.kf.ok_or("Kf es None")?;
                    close(got_kf, kf, TOL)?;
                    no_flags(&s)?;
                    Ok(format!("τff {t}, Kc {got_kc}, Kf {got_kf}, sin banderas"))
                },
            ));
            cases.push(case(
                format!("G-12 τff con Kc = {kc_dado} (forma cerrada)"),
                format!("{tau_ff_g12}"),
                move || {
                    let env = drawdown::kc1_envelope(ej.c_r, ej.phi_r, phi);
                    let tau_kc1 = env.tau(sigma_fc);
                    let tau_kf = drawdown::tau_kf(c, phi, sigma_fc);
                    close(
                        drawdown::tau_ff_g12(kc_dado, kf, tau_kc1, tau_kf),
                        tau_ff_g12,
                        TOL,
                    )
                    .map(|x| x.to_string())
                },
            ));
        }
    }

    // G-12 en sus extremos: Kc = 1 da τ(Kc = 1) y Kc = Kf da τ(Kc = Kf), con los datos del archivo.
    {
        let g = &u["G12_extremos"];
        for k in g["casos"].as_array().expect("G12_extremos.casos") {
            let (sigma_c, tau_kc1, tau_kf, kf) = (
                num(&k["sigma_c"]),
                num(&k["tau_kc_1"]),
                num(&k["tau_kc_kf"]),
                num(&k["kf"]),
            );
            cases.push(case(
                format!("G-12 extremos con σ′c = {sigma_c}"),
                format!("Kc = 1 → {tau_kc1}; Kc = Kf → {tau_kf}"),
                move || {
                    let a = close(drawdown::tau_ff_g12(1.0, kf, tau_kc1, tau_kf), tau_kc1, TOL)?;
                    let b = close(drawdown::tau_ff_g12(kf, kf, tau_kc1, tau_kf), tau_kf, TOL)?;
                    Ok(format!("Kc = 1 → {a}; Kc = Kf → {b}"))
                },
            ));
        }
    }

    // 1970 (G-18, G-19): s₂ = mín(c′ + σ′c·tan φ′, c_r + σ′c·tan φ_r), con σ′c < 0 tomado como 0.
    {
        let g = &u["envolvente_1970"];
        for group in g["casos"].as_array().expect("envolvente_1970.casos") {
            let label = group["caso"].as_str().unwrap_or("?").to_string();
            let (c, phi, c_r, phi_r) = (
                num(&group["c"]),
                num(&group["phi"]),
                num(&group["c_r"]),
                num(&group["phi_r"]),
            );
            for k in group["casos"]
                .as_array()
                .expect("casos de un grupo de 1970")
            {
                let (sigma_c, s2) = (num(&k["sigma_c"]), num(&k["s2"]));
                cases.push(case(
                    format!("1970 s₂ [{label}] con σ′c = {sigma_c}"),
                    format!("{s2}"),
                    move || {
                        close(
                            drawdown::envelope_1970(sigma_c, c, phi, c_r, phi_r),
                            s2,
                            TOL,
                        )
                        .map(|x| x.to_string())
                    },
                ));
            }
        }
    }
    cases
}

fn print_table(table: &[(String, String, String, Status)]) {
    let width = table
        .iter()
        .map(|(n, ..)| n.chars().count())
        .max()
        .unwrap_or(4)
        .max(4);
    println!(
        "{:<width$} | {:<42} | {:<44} | estado",
        "caso", "esperado", "motor"
    );
    for (name, expected, engine, status) in table {
        println!(
            "{name:<width$} | {expected:<42} | {engine:<44} | {}",
            status.label()
        );
    }
}

/// El archivo trae cada sección que estas pruebas leen (si una cambia de forma, la prueba lo dice aquí y no en un caso).
#[test]
fn drawdown_unidades_has_every_section() {
    let u = unidades();
    for key in [
        "ejemplo",
        "G5_G6",
        "G7",
        "G8",
        "G9",
        "G10",
        "G11",
        "G12_extremos",
        "envolvente_1970",
    ] {
        assert!(
            u[key].is_object(),
            "falta la sección {key} en drawdown_unidades.json"
        );
    }
    let cases = build_cases(&u);
    assert!(!cases.is_empty());
    println!("{} casos de unidad en drawdown_unidades.json", cases.len());
}

/// Las funciones puras del stub contra las cifras del prototipo: hoy `RED(AG-W2)` en cada caso que entra a una función;
/// verde sin cambios cuando W2 las llene.
#[test]
fn ag2_unidades() {
    let cases = build_cases(&unidades());
    let table = run_cases(cases);
    print_table(&table);
    let count =
        |pred: &dyn Fn(&Status) -> bool| table.iter().filter(|(_, _, _, s)| pred(s)).count();
    let (ok, red, fail, error) = (
        count(&|s| *s == Status::Ok),
        count(&|s| matches!(s, Status::Red(_))),
        count(&|s| matches!(s, Status::Fail(_))),
        count(&|s| matches!(s, Status::Error(_))),
    );
    println!(
        "{} casos: {ok} ok, {red} RED (stub), {fail} FALLA, {error} ERROR",
        table.len()
    );
    let pending: Vec<String> = table
        .iter()
        .filter(|(_, _, _, s)| !matches!(s, Status::Ok))
        .map(|(n, _, e, s)| format!("{n}: {} [motor: {e}]", s.label()))
        .collect();
    assert!(
        pending.is_empty(),
        "{} de {} casos sin cumplir ({red} en el stub, {fail} con la cifra rota, {error} con error):\n{}",
        pending.len(),
        table.len(),
        pending.join("\n")
    );
}

/// Sin el stub, el estado de cada caso: el clasificador de `run_cases` lee el nombre del stub en el pánico.
#[test]
fn the_status_of_a_case_is_read_from_its_panic() {
    let cases = vec![
        case("ok", "1", || Ok("1".into())),
        case("fail", "1", || Err("1 frente a 2".into())),
        case("stub", "1", || panic!("not yet implemented: AG-W2")),
        case("other", "1", || panic!("index out of bounds")),
    ];
    let table = run_cases(cases);
    let statuses: Vec<Status> = table.into_iter().map(|(_, _, _, s)| s).collect();
    assert_eq!(statuses[0], Status::Ok);
    assert!(matches!(&statuses[1], Status::Fail(why) if why == "1 frente a 2"));
    assert_eq!(statuses[2], Status::Red("AG-W2".into()));
    assert_eq!(
        statuses[3],
        Status::Error("pánico: index out of bounds".into())
    );
}
