// Motor WASM real para las pruebas de Node (sin navegador). Carga src/wasm/ogs_wall_wasm.js con los bytes del .wasm.
// Si el módulo no está generado (build-wasm.sh no corrió), devuelve null y las pruebas que lo usan se omiten con skipIf.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { WallModule } from './wasm';

const glueUrl = new URL('../wasm/ogs_wall_wasm.js', import.meta.url);
const wasmUrl = new URL('../wasm/ogs_wall_wasm_bg.wasm', import.meta.url);

let cached: Promise<WallModule | null> | null = null;

/** El módulo de muros, o null si no está generado. Una sola carga por proceso de pruebas. */
export function loadRealWallModule(): Promise<WallModule | null> {
  cached ??= (async () => {
    if (!existsSync(fileURLToPath(glueUrl)) || !existsSync(fileURLToPath(wasmUrl))) return null;
    const glue = (await import(/* @vite-ignore */ fileURLToPath(glueUrl))) as WallModule;
    await glue.default({ module_or_path: readFileSync(fileURLToPath(wasmUrl)) });
    return glue;
  })();
  return cached;
}

/** Existe el módulo generado (para `it.skipIf`). Síncrono. */
export const wallWasmBuilt = existsSync(fileURLToPath(glueUrl)) && existsSync(fileURLToPath(wasmUrl));
