#!/usr/bin/env bash
# Compila los crates WebAssembly y genera los bindings JS que consume la app web.
# Salida: apps/web/src/wasm/ogs_wasm.js (motor de OGS) y ogs_wall_wasm.js (diseño de muros), cada uno con
# su .d.ts y su .wasm. Si falla, la app usa el motor simulado.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "$script_dir/../../.." && pwd)"
out_dir="$repo_root/apps/web/src/wasm"
target_dir="${CARGO_TARGET_DIR:-target}"

cd "$repo_root"

echo "[1/4] cargo build -p ogs-wasm (wasm32-unknown-unknown, release)"
cargo build -p ogs-wasm --target wasm32-unknown-unknown --release

echo "[2/4] wasm-bindgen --target web -> apps/web/src/wasm (ogs_wasm)"
wasm-bindgen --target web --out-dir "$out_dir" \
  "$target_dir/wasm32-unknown-unknown/release/ogs_wasm.wasm"

echo "[3/4] cargo build -p ogs-wall-wasm (wasm32-unknown-unknown, release)"
cargo build -p ogs-wall-wasm --target wasm32-unknown-unknown --release

echo "[4/4] wasm-bindgen --target web -> apps/web/src/wasm (ogs_wall_wasm)"
wasm-bindgen --target web --out-dir "$out_dir" \
  "$target_dir/wasm32-unknown-unknown/release/ogs_wall_wasm.wasm"

echo "Listo: $out_dir/ogs_wasm.js y $out_dir/ogs_wall_wasm.js"
