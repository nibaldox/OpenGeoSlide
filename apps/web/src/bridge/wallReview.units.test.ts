// MB-E33.10.a y .e (R-P-02, R-P-04, R-P-07): la revisión del muro reconoce el material rígido con las unidades del documento, y la firma del
// origen incluye las unidades.
import { describe, expect, it } from 'vitest';
import { convertDocUnits, UNIT_FACTORS } from '../editor/state/units';
import type { ModelDoc } from '../editor/types';
import type { AnalysisReport, MethodReport, Point } from '../engine/types';
import { buildWallReview, originSignature, reviewWall, startWallState, wallChanged, type ReviewContext, type SignedDoc } from './wallReview';
import { RIGID_NAME, type WallOrigin } from './wallToSlope';

const WALL_PSF = 5000 * UNIT_FACTORS.stress;
const strip = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const BERLIN: WallOrigin = { regions: '[]', rigid: [strip(-0.6, -2, 0, 10)], foot: [0, -2], anchors: [] };

const method = (m: 'bishop' | 'spencer', material: number): MethodReport => ({
  method: m,
  fos: 2,
  status: 'converged',
  iterations: 5,
  lambda: null,
  surface: { xc: 0, yc: 0, r: 1 },
  slices: [{ x_left: -10, x_right: 10, material } as MethodReport['slices'][number]],
  search: null,
  warnings: [],
});
const report = (material: number): AnalysisReport => ({ engine: 'ogs-core test', results: [method('bishop', material), method('spencer', material)] });

const SOIL = { id: 'suelo', name: 'Suelo', cohesion: 2, friction_angle: 30 };
const ctx = (materials: ReviewContext['materials'], units: string, over: Partial<ReviewContext> = {}): ReviewContext => ({ materials, units, current: true, changed: false, ...over });

describe('reviewWall · el criterio (a) con las unidades del modelo calculado (MB-E33.10.a)', () => {
  it('R-P-02: en imperial, la región con las propiedades del puente convertidas (otro id y nombre) bloquea, sin origen y con origen', () => {
    const materials = [SOIL, { id: 'pantalla', name: 'Pantalla', cohesion: WALL_PSF, friction_angle: 45 }];
    for (const origin of [null, BERLIN]) {
      const r = reviewWall(origin, report(1), ctx(materials, 'imperial'));
      expect(r?.status, String(origin)).toBe('blocked');
      expect(r?.crossing).toEqual(['bishop', 'spencer']);
    }
  });

  it('R-P-04: en imperial, un talud de roca con c′ = 5000 psf y φ′ = 45° no es un muro: sin origen no hay bloque, y con la base en la roca no bloquea', () => {
    const materials = [{ id: 'roca-caliza', name: 'Caliza meteorizada', cohesion: 5000, friction_angle: 45 }];
    expect(reviewWall(null, report(0), ctx(materials, 'imperial'))).toBeNull();
  });

  it('el mismo material (5000, 45°) es el muro en SI y no en imperial', () => {
    const materials = [{ id: 'x', name: 'X', cohesion: 5000, friction_angle: 45 }];
    expect(reviewWall(null, report(0), ctx(materials, 'SI'))?.status).toBe('blocked');
    expect(reviewWall(null, report(0), ctx(materials, 'imperial'))).toBeNull();
  });

  it('buildWallReview toma las unidades del modelo que se calculó (`run.doc`), no las del que se ve', () => {
    const doc = (units: string, cohesion: number): SignedDoc & { units: string; meta: { title: string } } => ({
      units,
      meta: { title: 't' },
      regions: [{ material: 'x', polygon: strip(0, 0, 1, 1) }],
      materials: [{ id: 'x', name: 'X', model: 'mohr_coulomb', cohesion, friction_angle: 45, unit_weight: 24 }],
      analysis: { seismic: null },
    });
    const run = (units: string, cohesion: number) => ({ report: report(0), doc: doc(units, cohesion) });
    expect(buildWallReview(null, doc('imperial', WALL_PSF), run('imperial', WALL_PSF), true)?.review.status).toBe('blocked');
    expect(buildWallReview(null, doc('imperial', 5000), run('imperial', 5000), true)).toBeNull();
  });
});

describe('originSignature · incluye las unidades (MB-E33.10.e, R-P-07)', () => {
  const doc = (units?: string): SignedDoc & { units?: string } => ({
    units,
    regions: [{ material: 'muro-rigido', polygon: strip(0, 0, 1, 1) }],
    materials: [{ id: 'muro-rigido', name: RIGID_NAME, model: 'mohr_coulomb', cohesion: 5000, friction_angle: 45, unit_weight: 24 }],
    analysis: { seismic: null },
  });

  it('cambiar solo la etiqueta de unidades cambia la firma (y descarta el origen)', () => {
    expect(originSignature(doc('imperial'))).not.toBe(originSignature(doc('SI')));
    const state = startWallState(BERLIN, doc('SI') as unknown as ModelDoc);
    expect(wallChanged(state, doc('SI') as unknown as ModelDoc)).toBe(false);
    expect(wallChanged(state, doc('imperial') as unknown as ModelDoc)).toBe(true);
  });

  it('una etiqueta ausente vale SI', () => {
    expect(originSignature(doc(undefined))).toBe(originSignature(doc('SI')));
  });

  it('el material rígido de la firma se reconoce con las unidades (imperial: 104 427,17 psf)', () => {
    const imp = convertDocUnits({ ...doc('SI'), version: '0.3' } as unknown as ModelDoc, 'imperial');
    expect(originSignature(imp)).toContain('104427');
    expect(originSignature(imp)).toContain('"rigid":[["muro-rigido"');
  });
});
