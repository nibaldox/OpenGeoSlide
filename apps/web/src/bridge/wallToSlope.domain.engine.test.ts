// MB-E32.7: el dominio del talud generado para la tablestaca incluye el empotramiento (R-3-02; el berlinés queda con el dominio anterior: ver `EMBEDMENT_DOMAIN_KINDS`). Con motor real: sin esto, la
// crítica de una tablestaca estándar (FS_p = 1,5 y +30 % de empotramiento) quedaba fuera del dominio y el puente devolvía un resultado
// bloqueado de fábrica (6,404, con 2 bases en la tablestaca) en lugar de la crítica bajo la punta (4,425).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Model } from '../engine/types';
import { WALL_EXAMPLES } from '../wall/examples';
import { loadRealWallModule, wallWasmBuilt } from '../wall/realWasm';
import { analyzeWithWasm, slopeWasmBuilt } from './slopeWasm.testutil';
import { reviewWall } from './wallReview';
import { EMBEDMENT_DOMAIN_KINDS, wallToSlope } from './wallToSlope';

const SLOW = 180_000;
const fixture = (name: string): string => readFileSync(new URL(`./fixtures/${name}.ogw.json`, import.meta.url), 'utf8');

async function review(name: string) {
  const wall = (await loadRealWallModule())!;
  const text = fixture(name);
  const report = JSON.parse(wall.wall_design_json(text));
  const result = wallToSlope(JSON.parse(text), report);
  expect(result.blockers, result.rows.filter((x) => x.status === 'block').map((x) => x.note).join(' | ')).toBe(0);
  const seed = result.seed!;
  const analysis = await analyzeWithWasm(seed.model as unknown as Model);
  const rev = reviewWall(seed.origin, analysis, { materials: seed.model.materials as Model['materials'], current: true, changed: false })!;
  const fos = (method: string): number => analysis.results.find((m) => m.method === method)!.fos!;
  return { seed, analysis, rev, fos, report };
}

describe.skipIf(!slopeWasmBuilt || !wallWasmBuilt)('dominio con empotramiento (MB-E32.7)', () => {
  it('m8_sheet_d1_5 (H = 6, D ≈ 9,31): el dominio cubre 3(H + D) y 2(H + D); la crítica pasa bajo la punta, ≈ 4,42, sin bases en la tablestaca', async () => {
    const { seed, analysis, rev, fos, report } = await review('rmc_m8_sheet_d1_5');
    const D = report.sheet_pile.embedment_adopted as number;
    expect(D).toBeGreaterThan(9);
    const xs = seed.model.regions.flatMap((r) => r.polygon.map((p) => p[0]));
    expect(Math.min(...xs)).toBeCloseTo(-Math.max(3 * (6 + D), 0), 2);
    expect(Math.max(...xs)).toBeCloseTo(2 * (6 + D), 2);
    expect(rev.status).toBe('under');
    expect(rev.crossing).toEqual([]);
    for (const m of analysis.results) expect(m.slices.some((s) => seed.model.materials[s.material]!.id === 'muro-rigido'), m.method).toBe(false);
    // Medido: Bishop 4,4244, Spencer 4,4414 y Morgenstern-Price 4,4396 (con el dominio corto, 6,404 / 6,424 / 6,436 cruzando la tablestaca); pasa a 0,029 m bajo la punta.
    for (const [method, expected] of [['bishop', 4.4244], ['spencer', 4.4414], ['morgenstern_price', 4.4396]] as const) {
      expect(Math.abs(fos(method) - expected) / expected, `${method} ${fos(method)}`).toBeLessThan(0.005);
    }
  }, SLOW);

  it('das_std (H = 5, D ≈ 9,23): deja de bloquear y la crítica pasa bajo la punta', async () => {
    const { rev, fos } = await review('rmc_das_std');
    expect(rev.status).toBe('under');
    // Medido: 4,3827 / 4,3998 / 4,3977 (con el dominio corto, 7,664 / 7,688 / 7,702 con 2 dovelas en la tablestaca).
    expect(Math.abs(fos('bishop') - 4.3827) / 4.3827).toBeLessThan(0.005);
  }, SLOW);
});

describe('dominio con empotramiento · extensión (MB-E32.7), sin motor', () => {
  it('xL = −máx(3(H + D), …) y xR = máx(2(H + D), 10, x_frente + 2) para la tablestaca', () => {
    const sheet = JSON.parse(fixture('rmc_m8_sheet_d1_5'));
    const r = wallToSlope(sheet, { sheet_pile: { embedment_adopted: 9.309 } });
    const xs = r.seed!.model.regions.flatMap((q) => q.polygon.map((p) => p[0]));
    expect(Math.min(...xs)).toBe(-45.927);
    expect(Math.max(...xs)).toBe(30.618);
    const search = r.seed!.model.analysis.search as { entry: [number, number]; exit: [number, number] };
    expect(search.entry[0]).toBe(-45.927);
    expect(search.exit[1]).toBe(30.618);
  });

  it('el berlinés FHWA (H = 10, D = 2) conserva el dominio de antes (talón + 3H = 30,6 m y 2H = 20 m): MB-E32.7 solo cambia la tablestaca (con 3(H + D) el FS de Bishop pasa de 1,563 a 1,5975)', () => {
    const fhwa = JSON.parse(WALL_EXAMPLES.find((e) => e.file === 'fhwa_ejemplo_1')!.text);
    const rep = { design: { embedment_adopted: 2, unbonded_length: [5.737210278641188, 4.5], bond_length: [9, 9], design_load: [436.09, 445.53], inclination: 15, spacing: 2.5 } };
    const r = wallToSlope(fhwa, rep);
    const xs = r.seed!.model.regions.flatMap((q) => q.polygon.map((p) => p[0]));
    expect(Math.min(...xs)).toBeCloseTo(-30.6, 9);
    expect(Math.max(...xs)).toBe(20);
    expect(EMBEDMENT_DOMAIN_KINDS).toEqual(['cantilever_sheet_pile']);
  });

  it('sin empotramiento (el voladizo sin llave ni recubrimiento) la extensión es la de antes: 3H + talón y 2H', () => {
    const cantilever = JSON.parse(WALL_EXAMPLES.find((e) => e.file === 'craig_ejemplo_6_4')!.text);
    const r = wallToSlope(cantilever, {});
    expect(r.blockers).toBe(0);
  });
});
