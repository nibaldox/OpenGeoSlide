// Validación de la estabilidad global del puente muro → talud con el WASM real (MB-E27.5). Como `wall/results02.test.ts`: corre el motor
// en Node (src/wasm/*.wasm; sin los módulos generados, las pruebas se omiten).
//
// - GEO5, manual de ingeniería, cap. 8 (talud con muro de gravedad): VALIDADO. Sobre la superficie publicada, Bishop, Spencer y
//   Morgenstern-Price caen dentro de ±2 % de 1,82, 1,79 y 1,80; con búsqueda restringida, Bishop dentro de ±3 % de 1,82. Los modelos
//   son los de `fixtures/` (fuente y página en su `meta.notes`).
// - FHWA-IF-99-015, ap. A, ej. 1, por el puente: NO VALIDADO. La fuente publica FS = 2,5 y 2,6 («el mínimo tras cada anclaje») sin
//   método, programa ni superficie. El FS del motor se fija como regresión (±0,5 %), no como acuerdo con lo publicado.
// - Craig, ejemplo 6.4, por el puente: sin FS publicado; regresión (±0,5 %).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Model } from '../engine/types';
import { WALL_EXAMPLES } from '../wall/examples';
import { loadRealWallModule, wallWasmBuilt } from '../wall/realWasm';
import { analyzeWithWasm, slopeWasmBuilt } from './slopeWasm.testutil';
import { reviewWall } from './wallReview';
import { RIGID_COHESION, RIGID_FRICTION, wallToSlope } from './wallToSlope';

const fixture = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const within = (value: number, expected: number, tol: number): void => {
  expect(Math.abs(value - expected) / expected, `${value} frente a ${expected}`).toBeLessThanOrEqual(tol);
};
const fos = (r: Awaited<ReturnType<typeof analyzeWithWasm>>, method: string): number => {
  const m = r.results.find((x) => x.method === method)!;
  expect(m.status, method).toBe('converged');
  return m.fos!;
};

/** El motor corre una sola vez por modelo: la búsqueda 30 × 30 × 30 con tres métodos tarda unos 10 s en Node. */
const memo = <T,>(make: () => Promise<T>): (() => Promise<T>) => {
  let value: Promise<T> | undefined;
  return () => (value ??= make());
};
const SLOW = 120_000;

describe.skipIf(!slopeWasmBuilt)('GEO5, manual de ingeniería, cap. 8: talud con muro de gravedad (validado)', () => {
  const fija = JSON.parse(fixture('geo5_cap8_fija.ogs.json')) as Model;
  const restringida = JSON.parse(fixture('geo5_cap8_restringida.ogs.json')) as Model;
  const runFija = memo(() => analyzeWithWasm(fija));
  const runRestringida = memo(() => analyzeWithWasm(restringida));

  it('la región rígida del fixture usa los mismos c′ y φ′ que el puente', () => {
    for (const model of [fija, restringida]) {
      const rigid = model.materials.find((m) => m.id === 'rigido')!;
      expect(rigid.cohesion).toBe(RIGID_COHESION);
      expect(rigid.friction_angle).toBe(RIGID_FRICTION);
      expect(rigid.unit_weight).toBe(23); // el γ del muro de gravedad publicado (p. 71)
    }
  });

  it('el fixture cita la fuente y la página', () => {
    expect(fija.meta.notes).toContain('GEO5');
    expect(fija.meta.notes).toContain('cap. 8');
    expect(fija.meta.notes).toMatch(/p\. 73|pp\. 68 a 76/);
    expect(restringida.meta.notes).toBe(fija.meta.notes);
  });

  it('sobre la superficie publicada (17,61; 3,08; R 7,81): Bishop, Spencer y Morgenstern-Price dentro de ±2 % de 1,82, 1,79 y 1,80', async () => {
    const r = await runFija();
    // Medido: 1,8364 (+0,9 %), 1,8001 (+0,6 %) y 1,8066 (+0,4 %).
    within(fos(r, 'bishop'), 1.82, 0.02);
    within(fos(r, 'spencer'), 1.79, 0.02);
    within(fos(r, 'morgenstern_price'), 1.8, 0.02);
    const surface = r.results[0]!.surface as { xc: number; yc: number; r: number };
    expect([surface.xc, surface.yc, surface.r]).toEqual([17.61, 3.08, 7.81]);
  }, SLOW);

  it('con búsqueda restringida (entrada 19,5 a 40; salida 0 a 16,5): Bishop dentro de ±3 % de 1,82', async () => {
    const r = await runRestringida();
    // Medido: 1,7867 (−1,8 %).
    within(fos(r, 'bishop'), 1.82, 0.03);
  }, SLOW);

  it('la superficie crítica no cruza el muro: pasa bajo su pie (la restringida roza la esquina por 0,014 m)', async () => {
    for (const [model, run, foot] of [[fija, runFija, 0.148], [restringida, runRestringida, 0.014]] as const) {
      const r = await run();
      const rigid = model.regions.filter((x) => x.material === 'rigido').map((x) => x.polygon);
      const origin = { regions: JSON.stringify(model.regions), rigid, foot: [16.8, -4.54] as [number, number], anchors: [] };
      const review = reviewWall(origin, model.regions, r)!;
      expect(review.status).toBe('under');
      expect(review.penetration).toBeLessThanOrEqual(0.01);
      expect(review.depth!).toBeCloseTo(foot, 2);
    }
  }, SLOW);
});

describe.skipIf(!slopeWasmBuilt || !wallWasmBuilt)('el puente muro → talud con el motor real', () => {
  const run = async (file: string) => {
    const wall = (await loadRealWallModule())!;
    const example = WALL_EXAMPLES.find((e) => e.file === file)!;
    const result = wallToSlope(JSON.parse(example.text), JSON.parse(wall.wall_design_json(example.text)));
    expect(result.blockers, result.rows.filter((x) => x.status === 'block').map((x) => x.note).join(' | ')).toBe(0);
    const seed = result.seed!;
    const report = await analyzeWithWasm(seed.model);
    return { seed, report, review: reviewWall(seed.origin, seed.model.regions, report)! };
  };

  it('FHWA, ej. 1 (no validado): regresión del FS dentro de ±0,5 %, los anclajes intervienen y la crítica no cruza el muro', async () => {
    const { report, review } = await run('fhwa_ejemplo_1');
    // FS publicado: 2,5 y 2,6, el mínimo tras el anclaje superior y el inferior; FHWA-IF-99-015, ap. A, p. A-9 (PDF p. 215), sin método, programa
    // ni superficie. El motor da −18,9 % (Bishop), −18,1 % (Spencer) y −17,8 % (Morgenstern-Price) contra 2,5: NO VALIDADO. X7a midió −11 a −14 %
    // con una representación distinta (sin sobrecarga, con la arena densa desde 1 m sobre el fondo, franja de 0,3 m): sin la sobrecarga de
    // 11 kPa este modelo da 2,107, a 1,5 % de su 2,139. Estas cifras son del motor, no de la fuente.
    within(fos(report, 'bishop'), 2.0272, 0.005);
    within(fos(report, 'spencer'), 2.0467, 0.005);
    within(fos(report, 'morgenstern_price'), 2.0542, 0.005);
    expect(review.status).toBe('under');
    expect(review.penetration).toBe(0);
    const forces = report.results[0]!.reinforcement_forces ?? [];
    expect(forces.map((f) => [f.id, f.status])).toEqual([['A1', 'applied'], ['A2', 'applied']]);
    expect(report.results.every((r) => !r.warnings.includes('reinforcement_outside_mass'))).toBe(true);
    // Cada rasgo entró en el cálculo: las dovelas pasan por los dos suelos y nunca por la región rígida.
    const names = new Set(report.results[0]!.slices.map((s) => s.material));
    expect([...names].sort()).toEqual([0, 1]);
  }, SLOW);

  it('Craig, ejemplo 6.4: regresión del FS dentro de ±0,5 % y la crítica pasa bajo la losa', async () => {
    const { report, review, seed } = await run('craig_ejemplo_6_4');
    within(fos(report, 'bishop'), 1.5259, 0.005);
    within(fos(report, 'spencer'), 1.5278, 0.005);
    within(fos(report, 'morgenstern_price'), 1.5339, 0.005);
    expect(review.status).toBe('under');
    expect(review.penetration).toBe(0);
    // Bajo la losa de la base: el pie es la esquina delantera de la losa (0,95; 0).
    expect(seed.origin.foot).toEqual([0.95, 0]);
    expect(review.depth!).toBeGreaterThan(0.5);
    const names = new Set(report.results[0]!.slices.map((s) => s.material));
    expect([...names].sort()).toEqual([0, 1]);
  }, SLOW);

  it('el voladizo con llave y sismo (S2) y la tablestaca con agua (Das) convergen con los tres métodos y ninguna crítica los cruza', async () => {
    for (const file of ['sintetico_s2_muro', 'das_tablestaca']) {
      const { report, review } = await run(file);
      expect(report.results.map((r) => r.status), file).toEqual(['converged', 'converged', 'converged']);
      expect(review.status, file).toBe('under');
    }
  }, SLOW);
});
