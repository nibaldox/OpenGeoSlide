// Los motores reales que una prueba de Node puede correr para contrastar a la web con ellos (MB-E35): el WASM de `src/wasm/` (si está generado) y el CLI de `OGS_BIN` (si se
// pasa). Sin ninguno, la prueba se omite. Solo para pruebas: no se importa desde código de producción.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeWithWasm, slopeWasmBuilt } from '../bridge/slopeWasm.testutil';
import type { AnalysisReport } from './types';

export const OGS_BIN = process.env.OGS_BIN;
export const haveCli = OGS_BIN !== undefined && existsSync(OGS_BIN);
/** Hay al menos un motor real para contrastar (para `describe.skipIf(!haveRealEngine)`). */
export const haveRealEngine = slopeWasmBuilt || haveCli;

export type EngineOutcome = { ok: true; report: AnalysisReport } | { ok: false; error: string };

export interface RealEngine {
  label: 'wasm' | 'cli';
  run(modelJson: string): Promise<EngineOutcome>;
}

function cliRun(modelJson: string): EngineOutcome {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-e35w-'));
  try {
    const file = join(dir, 'm.ogs.json');
    writeFileSync(file, modelJson);
    const r = spawnSync(OGS_BIN as string, ['analyze', file], { encoding: 'utf8', maxBuffer: 1 << 28 });
    return r.status === 0 ? { ok: true, report: JSON.parse(r.stdout) as AnalysisReport } : { ok: false, error: `${r.stderr}${r.stdout}`.trim() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Los motores reales disponibles: el WASM y, con `OGS_BIN`, el CLI. Los dos son el mismo `ogs-core`, así que sus informes coinciden. */
export function realEngines(): RealEngine[] {
  const out: RealEngine[] = [];
  if (slopeWasmBuilt) {
    out.push({
      label: 'wasm',
      run: async (json) => {
        try {
          return { ok: true, report: await analyzeWithWasm(json) };
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
    });
  }
  if (haveCli) out.push({ label: 'cli', run: (json) => Promise.resolve(cliRun(json)) });
  return out;
}
