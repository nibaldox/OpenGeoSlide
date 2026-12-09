// Cortante requerido con el motor real (MB3-D2, E6 D-4 y E7): FHWA ej. 1 como muro 0.3 de un estrato, búsqueda gruesa, el objetivo 1,3. El FS
// sale del motor de taludes de `src/wasm/ogs_wasm.js` a través del cliente (`EngineClient` + `createDispatcher` + el motor wasm: el mismo camino
// que el worker, sin el hilo) y el informe del muro, del WASM de muros sobre `wallDocument(doc)`. Da el mismo cortante que
// `mb3_bridge_proto.required_shear` con el CLI (que lo corre `ogs analyze`) dentro de la tolerancia de 1 kN/m.
//
// Con `OGS_V08_ENGINE` definido (y el WASM generado por `scripts/build-wasm.sh`); sin ellos se omite. Con `OGS_BIN` también corre el CLI de
// `ogs` sobre los mismos taludes y compara con el WASM.
//
// El valor de referencia sale del prototipo con el CLI de MB3-int (fe30bd6b):
//   t = test_mb3_bridge_proto;  doc = t.fhwa_one_stratum()
//   B.required_shear(doc, 1.3, OGS, search=t.COARSE)   # COARSE = {n_entry: 8, n_exit: 8, n_radius: 8}
//   → ok, shear = 130.46875 (lo = 129.6875), FS = 1,3008, 10 corridas de Bishop + 1 de los tres (Bishop 1,3008 / Spencer 1,3118 / M-P 1,3063).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EngineClient, type PortEvent, type PortLike } from '../engine/client';
import { createDispatcher, type Request } from '../engine/protocol';
import { createWasmEngine, type WasmModule } from '../engine/wasmEngine';
import { realEngines, haveCli } from '../engine/realEngines.testutil';
import { loadRealWallModule, wallWasmBuilt } from '../wall/realWasm';
import { clientEvaluator, requiredShear, type Evaluate, type RequiredShearProgress } from './requiredShear03';
import { loadRealSlopeModule, slopeWasmBuilt } from './slopeWasm.testutil';
import { slopeFromWall, wallDocument } from './wallToSlope03';

const haveEngines = process.env.OGS_V08_ENGINE !== undefined && slopeWasmBuilt && wallWasmBuilt;
const SLOW = 300_000;
const COARSE = { n_entry: 8, n_exit: 8, n_radius: 8 };
const PROTOTYPE = { shear: 130.46875, lo: 129.6875, phase1: 10, phase2: 1, fs: { bishop: 1.3008, spencer: 1.3118, morgenstern_price: 1.3063 } };

/** FHWA ej. 1 (`examples/fhwa-ejemplo-1.ogw.json`) como muro 0.3: un estrato (φ′ = 33° también bajo el sello), sin agua. Es `fhwa_one_stratum()` del prototipo. */
function fhwaOneStratum(): Record<string, unknown> {
  const ex = JSON.parse(readFileSync(new URL('../../../../examples/fhwa-ejemplo-1.ogw.json', import.meta.url), 'utf8')) as {
    wall: { height: number };
    ground: { retained: { unit_weight: number; friction_angle: number }; surcharge: number };
    anchors: { spacing: number };
  };
  const soil = ex.ground.retained;
  return {
    format: 'opengeoslide-wall',
    version: '0.3',
    units: 'SI',
    meta: { id: 'fhwa-1-un-estrato', title: 'FHWA ej. 1 con un solo estrato' },
    wall: { type: 'anchored_wall', construction: 'secant_pile', height: ex.wall.height, profile_spacing: ex.anchors.spacing },
    ground: {
      strata: [{ name: 'arena', top_depth: 0.0, unit_weight: soil.unit_weight, unit_weight_sat: soil.unit_weight, friction_angle: soil.friction_angle }],
      water: 'none',
      surcharge: { pressure: ex.ground.surcharge, coefficient: 'ka' },
    },
    anchors: ex.anchors,
  };
}

/** El informe del muro 0.3 que consume el puente: el del WASM de muros sobre `wallDocument(doc)`. */
async function wallReport(doc: Record<string, unknown>): Promise<{ rows: unknown[] }> {
  const wall = (await loadRealWallModule())!;
  return JSON.parse(wall.wall_design_json(JSON.stringify(wallDocument(doc)))) as { rows: unknown[] };
}

/** Un `EngineClient` sobre el despachador del worker y el motor wasm real: el mismo camino de mensajes que el Worker, en el hilo de la prueba. */
async function realClient(): Promise<EngineClient> {
  const real = (await loadRealSlopeModule())!;
  const wasm: WasmModule = { default: () => Promise.resolve(undefined), analyze_json: (json) => real.analyze_json(json) };
  const dispatch = createDispatcher(() => Promise.resolve({ engine: createWasmEngine(() => Promise.resolve(wasm)), fallbackReason: null }));
  const listeners: Record<string, ((event: PortEvent) => void)[]> = {};
  const port: PortLike = {
    postMessage(message: Request) {
      void dispatch(message).then((response) => (listeners.message ?? []).forEach((l) => l({ data: response })));
    },
    addEventListener(type, listener) {
      (listeners[type] ??= []).push(listener);
    },
  };
  return new EngineClient(port);
}

describe.skipIf(!haveEngines)('requiredShear con el motor real (OGS_V08_ENGINE): FHWA ej. 1, búsqueda gruesa, objetivo 1,3', () => {
  it('da el cortante del prototipo con el CLI dentro de 1 kN/m, con la misma secuencia de dos fases', async () => {
    const doc = fhwaOneStratum();
    const report = await wallReport(doc);
    expect(report.rows).toHaveLength(2);
    const progress: RequiredShearProgress[] = [];
    const client = await realClient();
    const result = await requiredShear(doc, report, 1.3, clientEvaluator(client), { search: COARSE, onProgress: (p) => progress.push(p) });
    // eslint-disable-next-line no-console
    console.info(`motor real (WASM): ${result.status}, cortante ${result.shear} kN/m (prototipo con el CLI: ${PROTOTYPE.shear}), FS ${result.fs}, ${result.evaluations} corridas (${JSON.stringify(result.evaluations_by_phase)}), ${result.seconds.toFixed(2)} s`);
    expect(result.status).toBe('ok');
    expect(Math.abs(result.shear! - PROTOTYPE.shear)).toBeLessThanOrEqual(1.0);
    expect(result.hi! - result.lo!).toBeLessThanOrEqual(result.tol);
    expect(result.fs).toBeGreaterThanOrEqual(1.3);
    expect(result.fs).toBeCloseTo(PROTOTYPE.fs.bishop, 3);
    expect(result.evaluations_by_phase).toEqual({ phase1: PROTOTYPE.phase1, phase2: PROTOTYPE.phase2 });
    expect(result.not_converged).toEqual([]);
    const last = result.trace.at(-1)!;
    expect(Object.keys(last.methods)).toEqual(['bishop', 'spencer', 'morgenstern_price']);
    for (const [method, fs] of Object.entries(PROTOTYPE.fs)) expect(last.methods[method], method).toBeCloseTo(fs, 3);
    // el progreso: una vez por evaluación, en orden, hasta el final
    expect(progress.map((p) => p.evaluation)).toEqual(result.trace.map((_, i) => i + 1));
    expect(progress.at(-1)!.phase).toBe(2);
    // con F = 0 el muro no aporta nada: la primera evaluación es la de Bishop sin cortante, muy por debajo del objetivo
    expect(result.trace[0]).toMatchObject({ shear: 0, phase: 1 });
    expect(result.trace[0]!.fs).toBeLessThan(0.5);
    client.dispose();
  }, SLOW);

  it('cancelar a la mitad rechaza con BridgeCancelledError', async () => {
    const doc = fhwaOneStratum();
    const report = await wallReport(doc);
    const client = await realClient();
    const controller = new AbortController();
    const result = requiredShear(doc, report, 1.3, clientEvaluator(client, controller.signal), {
      search: COARSE,
      signal: controller.signal,
      onProgress: (p) => {
        if (p.evaluation === 2) controller.abort();
      },
    });
    await expect(result).rejects.toMatchObject({ name: 'BridgeCancelledError' });
    client.dispose();
  }, SLOW);

  it.skipIf(!haveCli)('el CLI de OGS_BIN da el mismo resultado que el WASM sobre los mismos taludes (es el mismo ogs-core)', async () => {
    const doc = fhwaOneStratum();
    const report = await wallReport(doc);
    const cli = realEngines().find((e) => e.label === 'cli')!;
    const viaCli: Evaluate = async (slope) => {
      const out = await cli.run(JSON.stringify(slope));
      if (!out.ok) throw new Error(out.error);
      return out.report.results.map((r) => ({ method: r.method, fos: r.fos, status: r.status }));
    };
    const a = await requiredShear(doc, report, 1.3, viaCli, { search: COARSE });
    const client = await realClient();
    const b = await requiredShear(doc, report, 1.3, clientEvaluator(client), { search: COARSE });
    expect(a.status).toBe('ok');
    expect(Math.abs(a.shear! - PROTOTYPE.shear)).toBeLessThanOrEqual(1.0);
    expect(Math.abs(a.shear! - b.shear!)).toBeLessThanOrEqual(1.0);
    expect(a.trace.map((t) => t.shear)).toEqual(b.trace.map((t) => t.shear));
    client.dispose();
  }, SLOW);

  it('el talud que arma el puente con un cortante dado lo acepta el motor y los tres métodos convergen', async () => {
    const doc = fhwaOneStratum();
    const report = await wallReport(doc);
    const client = await realClient();
    const slope = slopeFromWall(doc, report, { shear_capacity: 130, search: COARSE });
    const { report: analysis } = await client.analyze(JSON.stringify(slope));
    expect(analysis.results.map((r) => r.method)).toEqual(['bishop', 'spencer', 'morgenstern_price']);
    expect(analysis.results.every((r) => r.status === 'converged' && r.fos! > 1)).toBe(true);
    client.dispose();
  }, SLOW);
});
