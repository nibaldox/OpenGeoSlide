import { readFileSync } from 'node:fs';
import { loadRealWallModule } from '../realWasm';
import type { WallAnyReport } from '../types';

// Informes reales del motor para las pruebas de las vistas: el ejemplo publicado (`wall/examples`) pasa por el WASM de
// muros. Sin el WASM generado, quien lo llama debe usar `describe.skipIf(!wallWasmBuilt)`.

const EXAMPLES = new URL('../examples/', import.meta.url);

/** El informe del motor para un ejemplo publicado, con su forma real (las guardas de `types.ts` la reconocen). */
export async function realReport(name: string): Promise<WallAnyReport> {
  const module = await loadRealWallModule();
  if (module === null) throw new Error('El motor de muros no está generado (build-wasm.sh)');
  const text = readFileSync(new URL(`${name}.ogw.json`, EXAMPLES), 'utf8');
  return JSON.parse(module.wall_design_json(text)) as WallAnyReport;
}
