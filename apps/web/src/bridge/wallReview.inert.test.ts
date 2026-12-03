// MB-E37.1 (R-S-01): el cruce del muro se cuenta solo con bases de suelo. Una dovela aérea toma el `material` de la región que tiene debajo (`slicer.rs`), así que una superficie que pasa por
// el aire sobre el muro tiene bases «en» el material del muro sin cruzarlo: no bloquea, en los dos modos (con rol y heredado). Una base de suelo en el muro sí bloquea. La regla de «inerte» es
// la misma de MB-E35.7.a (`isInertSlice` de `engine/rigidWall.ts`): no hay una segunda copia en `bridge/wallReview.ts`.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isInertSlice } from '../engine/rigidWall';
import type { AnalysisReport, Circle, MethodReport, Point } from '../engine/types';
import { buildWallReview, reviewWall, type ReviewContext, type WallReviewResult } from './wallReview';
import { RIGID_NAME, type WallOrigin } from './wallToSlope';

type Slice = MethodReport['slices'][number];
const soil = (material: number, x: number): Slice => ({ x_left: x, x_right: x + 1, material, weight: 120, cohesion: 5, tan_phi: 0.5 }) as Slice;
const air = (material: number, x: number): Slice => ({ x_left: x, x_right: x + 1, material, weight: 0, cohesion: 0, tan_phi: 0 }) as Slice;

const strip = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** Una franja rígida con el pie en (0; −2). La superficie de las pruebas pasa por debajo de ella (y = −5 en la vertical del pie): no la cruza por geometría. */
const BERLIN: WallOrigin = { regions: '[]', rigid: [strip(-0.6, -2, 0, 10)], foot: [0, -2], anchors: [] };
const DEEP: Circle = { xc: 3, yc: 11.5, r: Math.hypot(-0.6 - 3, -5 - 11.5) };

const result = (slices: Slice[]): MethodReport => ({ method: 'bishop', fos: 2, status: 'converged', iterations: 5, lambda: null, surface: DEEP, slices, search: null, warnings: [] });
const report = (...results: MethodReport[]): AnalysisReport => ({ engine: 'ogs-core test', results });

const WITH_ROLE = [
  { id: 'suelo', name: 'Suelo' },
  { id: 'hormigon', name: 'Hormigón', role: 'rigid_wall' },
];
const LEGACY = [
  { id: 'suelo', name: 'Suelo' },
  { id: 'muro-rigido', name: RIGID_NAME },
];
const ctx = (materials: ReviewContext['materials']): ReviewContext => ({ materials, current: true, changed: false });

const blocked = (r: WallReviewResult | null): boolean => r?.status === 'blocked';

describe('MB-E37.1 · el predicado de inerte es único', () => {
  it('`isInertSlice` es el de `ogs_core`: peso, cohesión y tan φ todos en cero', () => {
    expect(isInertSlice({ weight: 0, cohesion: 0, tan_phi: 0 })).toBe(true);
    expect(isInertSlice({ weight: 1, cohesion: 0, tan_phi: 0 })).toBe(false);
    expect(isInertSlice({ weight: 0, cohesion: 1, tan_phi: 0 })).toBe(false);
    expect(isInertSlice({ weight: 0, cohesion: 0, tan_phi: 0.1 })).toBe(false);
  });

  it('`bridge/wallReview.ts` no repite la regla: llama al predicado de `engine/rigidWall.ts`', () => {
    const source = readFileSync(new URL('./wallReview.ts', import.meta.url), 'utf8');
    expect(source).toContain('isInertSlice');
    expect(source).not.toMatch(/weight\s*===\s*0/);
  });
});

describe.each([
  ['con rol', WITH_ROLE, 1],
  ['heredado (sin rol)', LEGACY, 1],
])('MB-E37.1 · %s', (_label, materials, wall) => {
  const origins: [string, WallOrigin | null][] = [
    ['con el origen vigente', BERLIN],
    ['sin origen', null],
  ];

  it.each(origins)('dovelas aéreas sobre el muro y ninguna base de suelo en él: no bloquea (%s)', (_o, origin) => {
    const slices = [soil(0, -3), soil(0, -2), air(wall, -1), air(wall, 0), air(wall, 1), air(0, 2)];
    const review = reviewWall(origin, report(result(slices)), ctx(materials));
    expect(blocked(review)).toBe(false);
    if (origin !== null) expect(review?.crossing).toEqual([]);
  });

  it.each(origins)('una base de suelo en el muro sí bloquea (%s)', (_o, origin) => {
    const slices = [soil(0, -3), air(wall, -1), soil(wall, 0), air(wall, 1)];
    const review = reviewWall(origin, report(result(slices)), ctx(materials));
    expect(blocked(review)).toBe(true);
    expect(review?.crossing).toEqual(['bishop']);
  });

  it('el bloqueo por método: solo el que tiene una base de suelo en el muro cruza', () => {
    const clean = result([soil(0, -3), air(wall, -1)]);
    const crossing: MethodReport = { ...result([soil(0, -3), soil(wall, 0)]), method: 'spencer' };
    const review = reviewWall(BERLIN, report(clean, crossing), ctx(materials));
    expect(review?.crossing).toEqual(['spencer']);
  });

  it('la medida al pie no cambia: la superficie bajo el pie dentro del muro (`depth < 0`) bloquea aunque todas sus bases en el muro sean aéreas', () => {
    const through: Circle = { xc: 3, yc: 11.5, r: Math.hypot(-0.6 - 3, 1 - 11.5) }; // pasa por y = 1 en x = −0,6, por encima del fondo de la franja
    const review = reviewWall(BERLIN, report({ ...result([soil(0, -3), air(wall, -1)]), surface: through }), ctx(materials));
    expect(blocked(review)).toBe(true);
  });

  it('el bloque entero (buildWallReview, que alimenta chip, HUD, tabla, Informe, PDF y CSV) no bloquea con solo bases aéreas', () => {
    const run = { report: report(result([soil(0, -3), air(wall, -1), air(wall, 0)])), doc: { materials, units: 'SI' } };
    const doc = { materials, regions: [], units: 'SI' } as unknown as Parameters<typeof buildWallReview>[1];
    const built = buildWallReview(null, doc, run, true);
    expect(built?.text.blocked ?? false).toBe(false);
    expect(built?.review.status === 'blocked').toBe(false);
  });
});
