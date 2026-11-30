//! WebAssembly entry points for ogs-wall (muro berlinés anclado, `.ogw.json` v0.1).

use std::sync::Once;

use wasm_bindgen::prelude::*;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = console, js_name = error)]
    fn console_error(message: &str);
}

static PANIC_HOOK: Once = Once::new();

/// Installs a panic hook once. On `wasm32-unknown-unknown` a panic aborts, so the JS side only sees
/// an opaque `WebAssembly.RuntimeError`; the hook keeps the message and location in the console
/// (emitted before the trap). The instance must still be treated as unusable after a panic.
fn ensure_panic_hook() {
    PANIC_HOOK.call_once(|| {
        std::panic::set_hook(Box::new(|info| {
            console_error(&format!("ogs-wall-wasm: pánico en el diseño: {info}"));
        }));
    });
}

/// `.ogw.json` in, pretty JSON report out. Errors are returned as JS strings (`Display` of
/// `WallError`: `InvalidDocument: …` or `Json: …`).
#[wasm_bindgen]
pub fn wall_design_json(input: &str) -> Result<String, JsValue> {
    ensure_panic_hook();
    ogs_wall::design_json(input).map_err(|e| JsValue::from_str(&e))
}

/// `.ogw.json` in, alternatives table out (RFC 4180, CRLF; columns of `ogs_wall::csv`). Same error
/// format as `wall_design_json`.
#[wasm_bindgen]
pub fn wall_alternatives_csv(input: &str) -> Result<String, JsValue> {
    ensure_panic_hook();
    let doc = ogs_wall::parse(input).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let report = ogs_wall::design(&doc).map_err(|e| JsValue::from_str(&e.to_string()))?;
    Ok(ogs_wall::csv::alternatives_csv(&report))
}

/// Wall engine version (`ogs-wall` crate version).
#[wasm_bindgen]
pub fn version() -> String {
    ensure_panic_hook();
    ogs_wall::VERSION.to_string()
}
