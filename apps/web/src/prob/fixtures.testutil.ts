// Utilidades de pruebas de M2-WB: los modelos de `docs/m2/e2e/fixtures/` y su informe con el motor WASM (src/wasm, sin navegador).
// Solo para pruebas: no se importa desde código de producción.

import { readFileSync } from 'node:fs';
import { analyzeWithWasm, slopeWasmBuilt } from '../bridge/slopeWasm.testutil';
import type { ModelDoc } from '../editor/types';
import type { AnalysisReport } from '../engine/types';
import { openOgsJson } from '../io/ogsJson';
import type { EngineRun } from '../editor/app/reportInput';

/** El WASM generado es el del bloque M2 (admite `analysis.probabilistic`); con el de la v0.7.0 las pruebas con motor se omiten. */
export const probEngineBuilt = slopeWasmBuilt;

export function fixtureText(name: string): string {
  return readFileSync(new URL(`../../../../docs/m2/e2e/fixtures/${name}.ogs.json`, import.meta.url), 'utf8');
}

export interface Analyzed {
  doc: ModelDoc;
  report: AnalysisReport;
  run: EngineRun;
}

export async function analyzeFixture(name: string): Promise<Analyzed> {
  const text = fixtureText(name);
  const opened = openOgsJson(text);
  if (!opened.doc) throw new Error(`${name}: ${JSON.stringify(opened.issues)}`);
  const doc = opened.doc;
  const report = await analyzeWithWasm(text);
  const run: EngineRun = { revision: 1, doc, json: text, sha256: 'a'.repeat(64), report, elapsedMs: 5, checkedAt: '2026-12-02T12:00:00.000Z' };
  return { doc, report, run };
}
