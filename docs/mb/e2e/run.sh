#!/usr/bin/env bash
# Guion e2e de la página de muros (MB-WE): construye la web (vite build), la sirve con `vite preview` en
# OGS_PORT_PREVIEW (5195 por omisión, con --strictPort), corre muros.mjs (Chrome headless) y para el servidor.
# Sale con el código de muros.mjs: 0 si todas las comprobaciones pasan. Escribe en OUT (por omisión $TMPDIR/mb-e2e):
# muros.log (la salida del guion), resumen.json, build.log, preview.log y las capturas.
# Uso: TMPDIR=<scratch> bash docs/mb/e2e/run.sh
# Variables: OGS_PORT_PREVIEW, OUT, OGS_Q (playwright-core; ver README.md), OGS_CHROME (Chrome; por omisión
# /usr/bin/google-chrome-stable), OGS_REPO (raíz del repo; por omisión, la que contiene este guion).
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="${OGS_REPO:-$(cd "$here/../../.." && pwd)}"
web="$repo/apps/web"
tmp="${TMPDIR:-/tmp}"
port="${OGS_PORT_PREVIEW:-5195}"
out="${OUT:-$tmp/mb-e2e}"
export OGS_URL="http://127.0.0.1:$port/" OUT="$out" OGS_Q="${OGS_Q:-$tmp/mb-e2e/Q}"
mkdir -p "$out"

inicio=$(date +%s.%N)
fin() { echo "DURACION ${1} s: $(awk -v a="$inicio" -v b="$(date +%s.%N)" 'BEGIN { printf "%.1f", b - a }') s desde el inicio"; }

if curl -fsS -o /dev/null "$OGS_URL" 2>/dev/null; then
  echo "EL PUERTO $port YA ESTÁ EN USO: pare el servidor que lo ocupa o fije OGS_PORT_PREVIEW" >&2
  exit 2
fi
if [ ! -f "$web/src/wasm/ogs_wall_wasm.js" ]; then
  echo "[0] falta el WASM de muros: bash apps/web/scripts/build-wasm.sh"
  bash "$web/scripts/build-wasm.sh" > "$out/wasm.log" 2>&1 || { echo "FALLO build-wasm.sh (ver $out/wasm.log)" >&2; exit 2; }
fi
if [ ! -x "$web/node_modules/.bin/vite" ]; then
  echo "FALTA node_modules en apps/web (enlácelo o instale con pnpm)" >&2
  exit 2
fi

echo "[1] vite build"
(cd "$web" && ./node_modules/.bin/vite build) > "$out/build.log" 2>&1 || { echo "FALLO vite build (ver $out/build.log)" >&2; exit 2; }
tail -n 2 "$out/build.log"

echo "[2] vite preview en el puerto $port (configuración del guion: sin CORS de preview, ver vite.preview.config.ts)"
(cd "$web" && exec ./node_modules/.bin/vite preview --config "$here/vite.preview.config.ts" --host 127.0.0.1 --port "$port" --strictPort) > "$out/preview.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null; wait "$server" 2>/dev/null' EXIT
for _ in $(seq 1 60); do
  curl -fsS -o /dev/null "$OGS_URL" 2>/dev/null && break
  sleep 0.5
done
curl -fsS -o /dev/null "$OGS_URL" || { echo "NO RESPONDE $OGS_URL (ver $out/preview.log)" >&2; exit 2; }

echo "[3] muros.mjs (Chrome headless, claro y oscuro, sin conexión)"
node "$here/muros.mjs" > "$out/muros.log" 2>&1
rc=$?
cat "$out/muros.log"
echo "CODIGO $rc"
fin "run.sh"
exit "$rc"
