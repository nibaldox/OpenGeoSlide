// Motor WASM del talud (ogs-core) para las pruebas de Node, sin navegador: carga src/wasm/ogs_wasm.js con los bytes del .wasm. Si el módulo
// no está generado (build-wasm.sh no corrió), devuelve null y las pruebas que lo usan se omiten con `skipIf`. Solo para pruebas: no se
// importa desde código de producción. Igual que `wall/realWasm.ts`, pero del motor de taludes.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AnalysisReport, Model } from '../engine/types';

const glueUrl = new URL('../wasm/ogs_wasm.js', import.meta.url);
const wasmUrl = new URL('../wasm/ogs_wasm_bg.wasm', import.meta.url);

interface SlopeModule {
  default(input?: unknown): Promise<unknown>;
  analyze_json(input: string): string;
}

let cached: Promise<SlopeModule | null> | null = null;

/** El módulo del talud, o null si no está generado. Una sola carga por proceso de pruebas. */
export function loadRealSlopeModule(): Promise<SlopeModule | null> {
  cached ??= (async () => {
    if (!existsSync(fileURLToPath(glueUrl)) || !existsSync(fileURLToPath(wasmUrl))) return null;
    const glue = (await import(/* @vite-ignore */ fileURLToPath(glueUrl))) as SlopeModule;
    await glue.default({ module_or_path: readFileSync(fileURLToPath(wasmUrl)) });
    return glue;
  })();
  return cached;
}

/** Existe el módulo generado (para `it.skipIf`). Síncrono. */
export const slopeWasmBuilt = existsSync(fileURLToPath(glueUrl)) && existsSync(fileURLToPath(wasmUrl));

/** Corre el motor sobre un modelo y devuelve su informe. */
export async function analyzeWithWasm(model: Model | string): Promise<AnalysisReport> {
  const mod = await loadRealSlopeModule();
  if (!mod) throw new Error('ogs_wasm.js no está generado');
  return JSON.parse(mod.analyze_json(typeof model === 'string' ? model : JSON.stringify(model))) as AnalysisReport;
}
