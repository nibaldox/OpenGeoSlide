// El muro rígido bloquea sin origen (MB-E32.1, R-2-01 y R-2-05), con el motor real. El talud de `fixtures/fhwa_h98_kh_cambiado.ogs.json` es el
// del berlinés de FHWA con H = 9,8 m que crea el puente, con la búsqueda estrechada para que la crítica entre en el muro (entrada −8,4 a
// −2,2 m, salida 0,1 a 3,2 m, radio máximo 1,5) y k_h = 0,01: lo que la web guarda tras cambiar k_h (el origen se descarta) y lo que se reabre
// desde el archivo (no hay origen). El CLI da 4 de 55 bases en `muro-rigido` en cada método: Bishop 7,876, Spencer 7,938, M-P 7,831.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Model } from '../engine/types';
import { analyzeWithWasm, slopeWasmBuilt } from './slopeWasm.testutil';
import { BLOCKED_NO_ORIGIN_TEXT, buildWallReview, reviewSection, startWallState } from './wallReview';

const model = JSON.parse(readFileSync(new URL('./fixtures/fhwa_h98_kh_cambiado.ogs.json', import.meta.url), 'utf8')) as Model;

describe.skipIf(!slopeWasmBuilt)('el talud del muro con H = 9,8 m y k_h = 0,01 (R-2-01, R-2-05)', () => {
  it('los tres métodos tienen bases en el material del muro y el bloque bloquea sin origen, con el origen descartado y con el sismo cambiado', async () => {
    const report = await analyzeWithWasm(model);
    const rigid = model.materials.findIndex((m) => m.id === 'muro-rigido');
    for (const r of report.results) {
      expect(r.status, r.method).toBe('converged');
      expect(r.slices.filter((s) => s.material === rigid).length, r.method).toBeGreaterThan(0);
    }
    const run = { report, doc: model };
    // Guardar y reabrir: sin origen.
    const reopened = buildWallReview(null, model, run, true)!;
    expect(reopened.review.status).toBe('blocked');
    expect(reopened.review.crossing).toEqual(['bishop', 'spencer', 'morgenstern_price']);
    expect(reopened.text.status).toBe(BLOCKED_NO_ORIGIN_TEXT);
    // Cambiar k_h tras el cruce: el origen del talud con k_h = 0 se descarta y el cruce bloquea igual.
    const before = { ...model, analysis: { ...model.analysis, seismic: { kh: 0, kv: 0 } } };
    const origin = { regions: JSON.stringify(model.regions), rigid: [], foot: [0, 0] as [number, number], anchors: [] };
    const changed = buildWallReview(startWallState(origin, before), model, run, true)!;
    expect(changed.review.status).toBe('blocked');
    expect(changed.review.originState).toBe('changed');
    const section = reviewSection(changed.review, changed.text);
    expect(section.methods.map((m) => m.fs)).toEqual(['FS no válido', 'FS no válido', 'FS no válido']);
  }, 120_000);
});
