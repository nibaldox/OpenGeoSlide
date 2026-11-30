//! Private regression of the MB block (contract §6.3). Ignored unless `OGS_MB_PRIVADO` names the manifest.
//!
//! This file holds no figure, name or datum of the case: the manifest gives the oracle, the block, the document,
//! the Broms block and the variants (`variantes`, each with its `regla` and its `cambios`), and every expected value
//! is read from the oracle. Manifest, oracle and document live outside the repository.
//!
//! Run it with `OGS_MB_PRIVADO=<manifest> cargo test -p ogs-wall --release --test mb_private -- --ignored`.

use std::path::{Path, PathBuf};

use ogs_wall::pile;
use serde_json::{Value, json};

/// Tolerance of the regression (§6.2, O4).
const TOL: f64 = 1e-9;
/// Tolerance of a published value (§6.3, Broms).
const TOL_PUBLISHED: f64 = 0.02;
/// MB-24: the near tie is expected when the oracle's gap between the two best is below this.
const NEAR_TIE_GAP: f64 = 0.005;

/// Report field → oracle key of an alternative (§4, correspondence table).
const ALT_FIELDS: &[(&str, &str)] = &[
    ("spacing", "s"),
    ("inclination", "theta"),
    ("piles", "n_pilas"),
    ("anchors", "n_anclajes"),
    ("design_load", "DL"),
    ("vertical_load", "V"),
    ("margin", "chi"),
    ("crossing_length", "L_cruce"),
    ("unbonded_geometric", "Lf_geom"),
    ("unbonded_length", "Lf"),
    ("bond_required", "Lb_req"),
    ("bond_length", "Lb"),
    ("anchor_length", "L_total"),
    ("cover", "recubrimiento"),
    ("strands", "torones"),
    ("pile_reaction", "R_pila"),
    ("embedment_min", "D_min"),
    ("embedment_adopted", "D_adoptado"),
    ("embedment_fs", "FS_D_adoptado"),
    ("pile_moment", "M_pila"),
    ("section_modulus_required", "S_req_cm3"),
    ("profile", "perfil"),
    ("profile_section_modulus", "Sx_cm3"),
    ("feasible", "factible"),
    ("drilled_anchors", "perforacion_anclajes"),
    ("drilled_piles", "perforacion_pilas"),
    ("drilled_total", "total"),
    ("drilled_total_adopted", "total_D_adoptado"),
];

/// Oracle reason → report code (§4).
const REASON_CODES: &[(&str, &str)] = &[
    ("bulbo_mayor_que_maximo", "bond_exceeds_max"),
    ("recubrimiento_insuficiente", "cover_below_min"),
    ("sin_perfil", "no_profile"),
    ("espaciamiento_menor_que_3b", "spacing_below_3b"),
];

// --- helpers ---------------------------------------------------------------------------------------------------------

fn read_json(path: &Path) -> Value {
    let text = std::fs::read_to_string(path)
        .unwrap_or_else(|e| panic!("no se lee {}: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("no es JSON {}: {e}", path.display()))
}

/// A text field of the manifest or the oracle.
fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key]
        .as_str()
        .unwrap_or_else(|| panic!("se esperaba texto en «{key}»"))
}

/// A number at `path`, with the path in the panic message.
fn num(v: &Value, path: &[&str]) -> f64 {
    path.iter()
        .fold(v, |node, key| match (node, key.parse::<usize>()) {
            (Value::Array(items), Ok(i)) => items.get(i).unwrap_or(&Value::Null),
            _ => &node[*key],
        })
        .as_f64()
        .unwrap_or_else(|| panic!("se esperaba un número en {path:?}"))
}

/// `a` within relative `rel` of `b` (absolute, with 1e-12, when `b` is 0).
fn close(a: f64, b: f64, rel: f64) -> bool {
    if b == 0.0 {
        a.abs() <= 1e-12
    } else {
        (a - b).abs() <= rel * b.abs()
    }
}

/// JSON equality with numbers within `rel`, element by element; `null` only against `null`.
fn same(actual: &Value, expected: &Value, rel: f64) -> bool {
    match (actual, expected) {
        (Value::Null, Value::Null) => true,
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(p, q)| same(p, q, rel))
        }
        (Value::Number(_), Value::Number(_)) => close(
            actual.as_f64().unwrap_or(f64::NAN),
            expected.as_f64().unwrap_or(f64::NAN),
            rel,
        ),
        _ => actual == expected,
    }
}

/// Sets `path` in a JSON document, creating the objects on the way.
fn set(doc: &mut Value, path: &[&str], value: Value) {
    let (last, parents) = path.split_last().expect("una ruta no vacía");
    let mut node = doc;
    for key in parents {
        node = node
            .as_object_mut()
            .expect("objeto")
            .entry(key.to_string())
            .or_insert_with(|| json!({}));
    }
    node.as_object_mut()
        .expect("objeto")
        .insert(last.to_string(), value);
}

/// The document of the manifest with the `cambios` of one variant applied: each one sets its `valor` at its `ruta`.
fn variant_text(cambios: &Value, doc_text: &str) -> String {
    let mut doc: Value = serde_json::from_str(doc_text).expect("el documento es JSON");
    for change in cambios.as_array().expect("cambios es un arreglo") {
        let path: Vec<&str> = change["ruta"]
            .as_array()
            .expect("ruta es un arreglo")
            .iter()
            .map(|key| key.as_str().expect("cada paso de la ruta es texto"))
            .collect();
        set(&mut doc, &path, change["valor"].clone());
    }
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

fn report(text: &str) -> Value {
    let out = ogs_wall::design_json(text).expect("el documento debe ser válido");
    serde_json::from_str(&out).expect("el informe es JSON")
}

/// Every alternative of the block agrees with the report, field by field (§4), reasons in order and objective.
fn assert_alternatives_match(alts: &[Value], oracle_rows: &[Value]) {
    assert_eq!(alts.len(), oracle_rows.len(), "número de alternativas");
    for row in oracle_rows {
        let (s, theta) = (num(row, &["s"]), num(row, &["theta"]));
        let ours = alts
            .iter()
            .find(|a| {
                close(num(a, &["spacing"]), s, 1e-12)
                    && close(num(a, &["inclination"]), theta, 1e-12)
            })
            .unwrap_or_else(|| panic!("no hay alternativa en s = {s}, θ = {theta}"));
        let label = format!("s = {s}, θ = {theta}");
        for (report_key, oracle_key) in ALT_FIELDS {
            assert!(
                same(&ours[*report_key], &row[*oracle_key], TOL),
                "{report_key} (oráculo {oracle_key}) en {label}: {} frente a {}",
                ours[*report_key],
                row[*oracle_key]
            );
        }
        let reasons: Vec<Value> = row["razones"]
            .as_array()
            .expect("razones")
            .iter()
            .map(|code| {
                let code = code.as_str().expect("texto");
                let (_, mapped) = REASON_CODES
                    .iter()
                    .find(|(from, _)| *from == code)
                    .unwrap_or_else(|| panic!("código de oráculo desconocido en {label}"));
                json!(mapped)
            })
            .collect();
        assert_eq!(ours["reasons"], Value::Array(reasons), "reasons en {label}");
        assert!(
            same(&ours["objective"], &row["total"], TOL),
            "objective en {label}"
        );
    }
}

/// The optimum, the feasible count, the comparison, the near tie and the warning `optimum_near_tie` of the base
/// document, against the block.
fn assert_sweep_matches(rep: &Value, block: &Value) {
    let opt = &rep["optimization"];
    assert_eq!(opt["feasible"], block["factibles"], "factibles");
    let best = &block["optimo"];
    assert!(
        close(num(&opt["optimum"], &["spacing"]), num(best, &["s"]), TOL),
        "s del óptimo"
    );
    assert!(
        close(
            num(&opt["optimum"], &["inclination"]),
            num(best, &["theta"]),
            TOL
        ),
        "θ del óptimo"
    );
    assert!(
        same(&opt["optimum"]["objective"], &best["total"], TOL),
        "objetivo del óptimo"
    );
    assert!(
        close(
            num(&opt["comparison"], &["savings"]),
            num(block, &["ahorro_m"]),
            TOL
        ),
        "ahorro en metros"
    );
    assert!(
        close(
            num(&opt["comparison"], &["savings_ratio"]) * 100.0,
            num(block, &["ahorro_pct"]),
            TOL
        ),
        "ahorro en porcentaje del diseño"
    );

    // MB-24: from the oracle's own objectives, the gap between the two best. Below 0,5 % the near tie has two or
    // more entries, the optimum first, and the report carries the warning `optimum_near_tie`; otherwise it does not.
    let mut totals: Vec<f64> = block["alternativas"]
        .as_array()
        .expect("alternativas")
        .iter()
        .filter(|r| r["factible"] == json!(true))
        .map(|r| num(r, &["total"]))
        .collect();
    totals.sort_by(f64::total_cmp);
    let gap = (totals[1] - totals[0]) / totals[0];
    let near = opt["near_tie"].as_array().expect("near_tie");
    let warned = rep["warnings"]
        .as_array()
        .expect("warnings")
        .iter()
        .any(|w| w["code"] == json!("optimum_near_tie"));
    assert_eq!(
        warned,
        gap < NEAR_TIE_GAP,
        "el aviso optimum_near_tie sigue a la brecha del oráculo ({gap})"
    );
    if gap < NEAR_TIE_GAP {
        assert!(
            near.len() >= 2,
            "brecha del oráculo {gap}: el empate tiene {} entradas",
            near.len()
        );
        assert!(
            close(num(&near[0], &["spacing"]), num(best, &["s"]), TOL),
            "el óptimo va primero"
        );
    }
}

/// A variant against the report of its document (§6.3). The `regla` of the manifest says where the result is read:
/// `documento` (the design and the optimization) or `sensibilidad` (the sensitivity block).
fn assert_variant(name: &str, regla: &str, rep: &Value, expected: &Value) {
    let (total, feasible, ranking) = match regla {
        "documento" => (
            &rep["design"]["objective"],
            &rep["optimization"]["feasible"],
            &rep["optimization"]["ranking"],
        ),
        "sensibilidad" => {
            let sens = &rep["optimization"]["sensitivity"];
            (
                &sens["design_objective"],
                &sens["feasible"],
                &sens["ranking"],
            )
        }
        other => panic!("{name}: regla desconocida en el manifiesto: «{other}»"),
    };
    assert!(
        same(total, &expected["inicial_total"], TOL),
        "{name}: inicial_total"
    );
    assert!(
        same(
            &rep["design"]["embedment_min"],
            &expected["inicial_D_min"],
            TOL
        ),
        "{name}: inicial_D_min"
    );
    assert!(
        same(feasible, &expected["factibles"], 0.0),
        "{name}: factibles"
    );
    let best = expected["mejores"].as_array().expect("mejores");
    let ranked = ranking.as_array().expect("ranking");
    assert_eq!(ranked.len(), best.len(), "{name}: número de mejores");
    for (ours, theirs) in ranked.iter().zip(best) {
        assert!(
            same(&ours["spacing"], &theirs["s"], TOL),
            "{name}: s de una mejor"
        );
        assert!(
            same(&ours["inclination"], &theirs["theta"], TOL),
            "{name}: θ de una mejor"
        );
        assert!(
            same(&ours["objective"], &theirs["total"], TOL),
            "{name}: total de una mejor"
        );
    }
}

fn sorted_keys(map: &serde_json::Map<String, Value>) -> Vec<String> {
    let mut keys: Vec<String> = map.keys().cloned().collect();
    keys.sort();
    keys
}

// --- the regression -------------------------------------------------------------------------------------------------

#[test]
#[ignore = "requiere OGS_MB_PRIVADO"]
fn regresion_privada_del_bloque() {
    let manifest_path = PathBuf::from(
        std::env::var("OGS_MB_PRIVADO").expect("OGS_MB_PRIVADO debe apuntar al manifiesto"),
    );
    let manifest = read_json(&manifest_path);
    // The paths of the manifest are relative to its folder (§6.3).
    let folder = manifest_path.parent().unwrap_or(Path::new("."));
    let oracle = read_json(&folder.join(text(&manifest, "oraculo")));
    let block = &oracle[text(&manifest, "bloque")];
    let doc_text = std::fs::read_to_string(folder.join(text(&manifest, "documento")))
        .expect("el documento del manifiesto se lee");

    // 1. The document of the block: 45 alternatives, optimum, comparison, near tie and its warning.
    let base = report(&doc_text);
    assert_alternatives_match(
        base["optimization"]["alternatives"]
            .as_array()
            .expect("alternativas"),
        block["alternativas"].as_array().expect("alternativas"),
    );
    assert_sweep_matches(&base, block);

    // 2. The variants come from the manifest, with their changes and their rule; the oracle gives the expected
    //    values. Both must name the same variants.
    let manifest_variants = manifest["variantes"]
        .as_object()
        .expect("el manifiesto trae variantes");
    let oracle_variants = block["variantes"]
        .as_object()
        .expect("el bloque del oráculo trae variantes");
    assert!(
        !manifest_variants.is_empty(),
        "el manifiesto trae variantes"
    );
    assert_eq!(
        sorted_keys(manifest_variants),
        sorted_keys(oracle_variants),
        "el manifiesto y el oráculo traen las mismas variantes"
    );
    for (name, spec) in manifest_variants {
        let regla = text(spec, "regla");
        let cambios = &spec["cambios"];
        // The sensitivity is read from the report of the document without changes (§6.3).
        assert!(
            regla != "sensibilidad" || cambios.as_array().is_some_and(Vec::is_empty),
            "{name}: la sensibilidad se lee del informe sin cambios"
        );
        let rep = report(&variant_text(cambios, &doc_text));
        assert_variant(name, regla, &rep, &oracle_variants[name]);
    }

    // 3. Broms without active pressure (MB-20, §6.3): φ from K_P, with 1e-9 against the computed value and 2 %
    //    against the published one. Without active pressure the formula uses neither γ₁ nor H.
    let broms = &oracle[text(&manifest, "broms")];
    let e = &broms["entradas"];
    let kp = num(e, &["Kp"]);
    let phi = 2.0 * (kp.sqrt().atan().to_degrees() - 45.0);
    let r_pile = num(e, &["R"]) * num(e, &["s"]);
    let d = pile::broms(
        r_pile,
        num(e, &["b"]),
        0.0,
        0.0,
        0.0,
        num(e, &["gamma"]),
        phi,
        num(e, &["FS"]),
        false,
    );
    let calculated = num(broms, &["D_calculado"]);
    let published = num(broms, &["D_publicado"]);
    assert!(
        close(d, calculated, TOL),
        "D sin activo frente al calculado: {d} frente a {calculated}"
    );
    assert!(
        close(d, published, TOL_PUBLISHED),
        "D sin activo frente al publicado: {d} frente a {published}"
    );
}
