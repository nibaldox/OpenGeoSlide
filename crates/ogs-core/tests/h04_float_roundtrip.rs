//! H-04 (E20s §2): lectura exacta de los números del documento.
//!
//! `serde_json` sin la feature `float_roundtrip` lee algunos números con hasta 1 ULP de error. Con la feature, todo
//! número se lee como el `f64` más cercano, igual que `str::parse::<f64>` (biblioteca estándar), `float()` de Python
//! y `JSON.parse` de JavaScript. Esta prueba de propiedad es el oráculo, con dos partes:
//!
//! - (a) todos los JSON del repositorio, token numérico a token numérico, comparando por bits `serde_json` con
//!   `str::parse::<f64>`;
//! - (b) al menos 100 000 `f64` aleatorios con semilla fija, escritos de cuatro formas, más cadenas decimales
//!   directas y puntos medios entre `f64` vecinos (el caso más difícil del redondeo).
//!
//! Sin la feature, la parte (a) falla (es la prueba RED). La raíz del repositorio sale de `CARGO_MANIFEST_DIR`.

use std::fs;
use std::path::{Path, PathBuf};

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("raíz del repositorio")
}

/// Nombres de directorio que nunca contienen documentos del repositorio.
const SKIP_DIRS: &[&str] = &["node_modules", "target", ".git", "dist"];

fn json_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(rd) = fs::read_dir(dir) else { return };
    let mut entries: Vec<PathBuf> = rd.filter_map(|e| e.ok()).map(|e| e.path()).collect();
    entries.sort();
    for p in entries {
        let Ok(meta) = fs::symlink_metadata(&p) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
            if SKIP_DIRS.contains(&name) {
                continue;
            }
            json_files(&p, out);
        } else if p.extension().and_then(|s| s.to_str()) == Some("json") {
            out.push(p);
        }
    }
}

/// Los JSON del repositorio: `crates/*/tests/data`, `verification`, `docs`, `examples` y los fixtures de `apps/web`.
fn repo_json_files() -> Vec<PathBuf> {
    let root = repo_root();
    let mut files = Vec::new();
    if let Ok(rd) = fs::read_dir(root.join("crates")) {
        let mut crates: Vec<PathBuf> = rd.filter_map(|e| e.ok()).map(|e| e.path()).collect();
        crates.sort();
        for c in crates {
            json_files(&c.join("tests").join("data"), &mut files);
        }
    }
    for d in ["verification", "docs", "examples", "apps/web"] {
        json_files(&root.join(d), &mut files);
    }
    files.sort();
    files.dedup();
    files
}

/// Los tokens numéricos del texto JSON, fuera de las cadenas.
fn number_tokens(text: &str) -> Vec<(usize, &str)> {
    let b = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    let mut in_string = false;
    while i < b.len() {
        let c = b[i];
        if in_string {
            if c == b'\\' {
                i += 2;
                continue;
            }
            if c == b'"' {
                in_string = false;
            }
            i += 1;
            continue;
        }
        if c == b'"' {
            in_string = true;
            i += 1;
            continue;
        }
        if c == b'-' || c.is_ascii_digit() {
            let start = i;
            while i < b.len()
                && (b[i].is_ascii_digit() || matches!(b[i], b'-' | b'+' | b'.' | b'e' | b'E'))
            {
                i += 1;
            }
            out.push((start, &text[start..i]));
            continue;
        }
        i += 1;
    }
    out
}

/// El token abreviado para los mensajes (los hay de cientos de cifras).
fn short(tok: &str) -> String {
    if tok.len() > 60 {
        format!("{}…({} car.)", &tok[..40], tok.len())
    } else {
        tok.to_string()
    }
}

/// Lee `tok` con `serde_json` (por `f64` y por `Value`) y con la biblioteca estándar. `Err` describe una diferencia.
/// `Ok(false)` si el token no es un número JSON válido para ninguno de los dos lectores (se ignora y se cuenta).
fn compare_token(tok: &str) -> Result<bool, String> {
    let shown = short(tok);
    let std_v = tok.parse::<f64>();
    let sj_v = serde_json::from_str::<f64>(tok);
    // Fuera de rango, la biblioteca estándar da ∞ y `serde_json` rechaza el número: ambos son «no finito», y un
    // documento con ese token es inválido en los dos casos. No es un error de lectura.
    if matches!(std_v, Ok(v) if v.is_infinite()) {
        return match sj_v {
            Err(_) => Ok(false),
            Ok(v) => Err(format!("«{shown}»: std=∞ serde_json={v:e}")),
        };
    }
    let (std_v, sj_v) = match (std_v, sj_v) {
        (Ok(a), Ok(b)) => (a, b),
        (Err(_), Err(_)) => return Ok(false),
        (a, b) => return Err(format!("«{shown}»: std={a:?} serde_json={b:?}")),
    };
    if std_v.to_bits() != sj_v.to_bits() {
        return Err(format!(
            "«{shown}»: std={std_v:.17e} ({:#018x}) serde_json={sj_v:.17e} ({:#018x})",
            std_v.to_bits(),
            sj_v.to_bits()
        ));
    }
    // El mismo texto leído como `Value` (la ruta de los documentos sin tipo) debe dar los mismos bits.
    let value = serde_json::from_str::<serde_json::Value>(tok)
        .map_err(|e| format!("«{shown}»: Value: {e}"))?;
    if let Some(v) = value.as_f64() {
        if v.to_bits() != std_v.to_bits() {
            return Err(format!("«{shown}»: Value={v:.17e} std={std_v:.17e}"));
        }
    }
    Ok(true)
}

/// (a) Todos los JSON del repositorio, token a token.
#[test]
fn h04_a_todos_los_json_del_repositorio_se_leen_con_los_bits_de_std() {
    let files = repo_json_files();
    let mut total_tokens = 0_usize;
    let mut ignored = 0_usize;
    let mut bad_tokens = 0_usize;
    let mut bad_files = 0_usize;
    let mut sample: Vec<String> = Vec::new();
    for f in &files {
        let Ok(text) = fs::read_to_string(f) else {
            continue;
        };
        let mut bad_here = 0_usize;
        for (pos, tok) in number_tokens(&text) {
            match compare_token(tok) {
                Ok(true) => total_tokens += 1,
                Ok(false) => ignored += 1,
                Err(msg) => {
                    total_tokens += 1;
                    bad_here += 1;
                    bad_tokens += 1;
                    if sample.len() < 20 {
                        sample.push(format!(
                            "{}@{pos} {msg}",
                            f.strip_prefix(repo_root()).unwrap_or(f).display()
                        ));
                    }
                }
            }
        }
        if bad_here > 0 {
            bad_files += 1;
        }
    }
    println!(
        "h04 (a): {} archivos, {} tokens numéricos, {} ignorados, {} tokens mal leídos en {} archivos",
        files.len(),
        total_tokens,
        ignored,
        bad_tokens,
        bad_files
    );
    // No vacuidad: la prueba debe recorrer el repositorio de verdad.
    assert!(
        files.len() >= 1000,
        "se esperaban ≥1000 archivos JSON, hay {}",
        files.len()
    );
    assert!(
        total_tokens >= 150_000,
        "se esperaban ≥150 000 tokens, hay {total_tokens}"
    );
    assert_eq!(
        bad_tokens,
        0,
        "{bad_tokens} tokens mal leídos en {bad_files} archivos (E20s §2a); ejemplos:\n{}",
        sample.join("\n")
    );
}

/// SplitMix64 con semilla fija: sin dependencias nuevas y reproducible.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
}

/// Un `f64` finito aleatorio de una de las familias del contrato.
fn random_f64(r: &mut Rng, k: u64) -> f64 {
    let v = match k % 8 {
        // Bits uniformes: exponentes de todo el rango.
        0 | 1 => f64::from_bits(r.next()),
        // Subnormales.
        2 => f64::from_bits(r.next() & 0x000F_FFFF_FFFF_FFFF),
        // Exponentes extremos, por debajo y por encima.
        3 => {
            let e = if r.below(2) == 0 {
                r.below(12)
            } else {
                2035 + r.below(12)
            };
            f64::from_bits((r.below(2) << 63) | (e << 52) | (r.next() & 0x000F_FFFF_FFFF_FFFF))
        }
        // Enteros grandes: más allá de 2^53, hasta 2^64 y por encima.
        4 => {
            let base = (r.next() >> r.below(12)) as f64;
            base * 2f64.powi(r.below(40) as i32)
        }
        // Magnitudes de ingeniería con muchas cifras.
        5 => (r.next() >> 11) as f64 / (1u64 << 53) as f64 * 10f64.powi(r.below(14) as i32 - 6),
        // Decimales de 17 cifras en el rango de los documentos.
        6 => {
            let m = 1.0e16 + r.below(9_000_000_000_000_000) as f64;
            m * 10f64.powi(-(r.below(20) as i32) - 1)
        }
        // Cocientes y raíces, el origen típico de los números de un informe.
        _ => {
            let a = (r.next() >> 11) as f64 + 1.0;
            let b = (r.next() >> 11) as f64 + 1.0;
            if r.below(2) == 0 { a / b } else { a.sqrt() }
        }
    };
    if v.is_finite() { v } else { 1.5 }
}

/// Las cuatro escrituras del contrato.
fn four_writings(v: f64) -> [String; 4] {
    [
        format!("{v:.16e}"),
        format!("{v}"),
        format!("{v:.19e}"),
        format!("{v:.16E}"),
    ]
}

/// Resta una unidad a un entero decimal positivo escrito como cadena, sin ceros a la izquierda.
fn decrement(digits: &str) -> String {
    let mut d: Vec<u8> = digits.bytes().collect();
    let mut i = d.len();
    while i > 0 {
        i -= 1;
        if d[i] == b'0' {
            d[i] = b'9';
        } else {
            d[i] -= 1;
            break;
        }
    }
    let s = String::from_utf8(d).expect("ascii");
    let t = s.trim_start_matches('0');
    if t.is_empty() {
        "0".to_string()
    } else {
        t.to_string()
    }
}

/// Cifras decimales exactas del punto medio entre el positivo finito `a` y el `f64` siguiente: `(digits, exp10)` con
/// valor `digits × 10^exp10`. El punto medio es `(2m+1) · 2^(e-1)`, exacto en binario; en decimal tiene muchas cifras.
fn midpoint_decimal(a: f64) -> (String, i32) {
    let bits = a.to_bits();
    let biased = ((bits >> 52) & 0x7FF) as i32;
    let frac = bits & 0x000F_FFFF_FFFF_FFFF;
    let (m, e) = if biased == 0 {
        (frac, -1074)
    } else {
        (frac | (1 << 52), biased - 1075)
    };
    let m2 = 2 * m + 1; // el punto medio vale m2 · 2^(e-1)
    let q = e - 1;
    // Dígitos decimales, menos significativo primero.
    let mut d: Vec<u8> = Vec::new();
    let mut x = m2;
    while x > 0 {
        d.push((x % 10) as u8);
        x /= 10;
    }
    let (times, mul) = if q >= 0 { (q, 2u32) } else { (-q, 5u32) };
    for _ in 0..times {
        let mut carry = 0u32;
        for digit in d.iter_mut() {
            let t = *digit as u32 * mul + carry;
            *digit = (t % 10) as u8;
            carry = t / 10;
        }
        while carry > 0 {
            d.push((carry % 10) as u8);
            carry /= 10;
        }
    }
    let s: String = d.iter().rev().map(|c| char::from(b'0' + c)).collect();
    (s, if q >= 0 { 0 } else { q })
}

/// (b) f64 aleatorios, cuatro escrituras cada uno, más cadenas decimales directas y puntos medios.
#[test]
fn h04_b_f64_aleatorios_con_semilla_fija_se_leen_con_los_bits_de_std() {
    const N: u64 = 120_000;
    let mut r = Rng(0x0DD1_CE5E_ED04_0E20);
    let mut tokens = 0_usize;
    let mut bad = 0_usize;
    let mut sample: Vec<String> = Vec::new();
    let mut check = |tok: &str, tokens: &mut usize| {
        *tokens += 1;
        match compare_token(tok) {
            Ok(_) => {}
            Err(msg) => {
                bad += 1;
                if sample.len() < 20 {
                    sample.push(msg);
                }
            }
        }
    };
    for k in 0..N {
        let v = random_f64(&mut r, k);
        for w in four_writings(v) {
            check(&w, &mut tokens);
        }
        // Cadena decimal directa: 15 a 25 cifras con exponente aleatorio, no producida por un f64.
        let digits = 15 + r.below(11) as usize;
        let mut s = String::new();
        s.push(char::from(b'1' + r.below(9) as u8));
        for _ in 1..digits {
            s.push(char::from(b'0' + r.below(10) as u8));
        }
        let exp = r.below(640) as i32 - 330;
        check(&format!("{}.{}e{}", &s[..1], &s[1..], exp), &mut tokens);
        // Punto medio exacto entre dos f64 vecinos, con todas sus cifras (el caso límite del redondeo), y el mismo
        // punto medio desplazado una unidad en la cifra 40 posterior (justo por encima y justo por debajo).
        if k % 16 == 0 {
            let a = v.abs();
            if a.is_finite() && a < f64::MAX {
                let (digits, e10) = midpoint_decimal(a);
                check(&format!("{digits}e{e10}"), &mut tokens);
                check(
                    &format!("{digits}{}1e{}", "0".repeat(40), e10 - 41),
                    &mut tokens,
                );
                let below = decrement(&digits);
                check(
                    &format!("{below}{}e{}", "9".repeat(40), e10 - 40),
                    &mut tokens,
                );
            }
        }
    }
    println!("h04 (b): {N} f64, {tokens} tokens, {bad} diferencias");
    const { assert!(N >= 100_000) };
    assert_eq!(
        bad,
        0,
        "{bad} diferencias en {tokens} tokens (E20s §2b); ejemplos:\n{}",
        sample.join("\n")
    );
}
