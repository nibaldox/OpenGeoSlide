import { describe, expect, it } from 'vitest';
import type { AnalysisReport, Circle, MethodKind, MethodReport, Point, Region } from '../engine/types';
import { CROSS_TOLERANCE, depthInside, NOT_A_DESIGN_TEXT, penetration, reviewWall, underFootText, VALIDATION_TEXT } from './wallReview';
import type { WallOrigin } from './wallToSlope';

const strip = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

const REGIONS: Region[] = [{ material: 'suelo-retenido', polygon: strip(-30, 0, -0.6, 10) }];
/** Una franja rígida de 0,6 m con el pie en (0; −2), como el berlinés de FHWA (X7a: el pie es la esquina delantera). */
const BERLIN: WallOrigin = { regions: JSON.stringify(REGIONS), rigid: [strip(-0.6, -2, 0, 10)], foot: [0, -2], anchors: [] };

/** Un círculo con la rama inferior dada: dovelas de x = −10 a 10 (el tramo que el motor informa). */
function circleResult(method: MethodKind, c: Circle, over: Partial<MethodReport> = {}, span: [number, number] = [-10, 10]): MethodReport {
  return {
    method,
    fos: 2,
    status: 'converged',
    iterations: 5,
    lambda: null,
    surface: c,
    slices: [{ x_left: span[0], x_right: span[1] } as MethodReport['slices'][number]],
    search: null,
    warnings: [],
    ...over,
  };
}
const report = (...results: MethodReport[]): AnalysisReport => ({ engine: 'ogs-core test', results });

/** Círculo de centro (3; 11,5) cuya rama inferior pasa por y = `yBack` en la esquina trasera de la base de la franja (−0,6). */
function arcThroughBack(yBack: number): Circle {
  const xc = 3;
  const yc = 11.5;
  return { xc, yc, r: Math.hypot(-0.6 - xc, yBack - yc) };
}

describe('depthInside', () => {
  const box = strip(0, 0, 4, 2);
  it('dentro: la distancia al contorno más cercano', () => {
    expect(depthInside([2, 1], box)).toBeCloseTo(1, 12);
    expect(depthInside([0.3, 1], box)).toBeCloseTo(0.3, 12);
  });
  it('fuera o sobre el borde: 0', () => {
    expect(depthInside([5, 1], box)).toBe(0);
    expect(depthInside([2, -0.1], box)).toBe(0);
    expect(depthInside([4, 1], box)).toBe(0);
  });
});

describe('penetration', () => {
  it('una superficie que atraviesa la franja entra la mitad de su ancho', () => {
    const curve = { x0: -5, x1: 5, y: () => 4 };
    expect(penetration(curve, [strip(-0.6, -2, 0, 10)])).toBeCloseTo(0.3, 3);
  });
  it('una superficie que no toca el polígono no entra', () => {
    expect(penetration({ x0: -5, x1: 5, y: () => -3 }, [strip(-0.6, -2, 0, 10)])).toBe(0);
  });
});

describe('reviewWall: cruzar, rozar y pasar bajo el pie (MB-E27.4)', () => {
  it('pasa bajo el pie: sin bloqueo, con la distancia vertical del pie a la superficie', () => {
    const c = arcThroughBack(-2.2); // bajo la base en toda la franja
    const r = reviewWall(BERLIN, REGIONS, report(circleResult('bishop', c)))!;
    expect(r.status).toBe('under');
    expect(r.penetration).toBe(0);
    const expected = -2 - (c.yc - Math.sqrt(c.r ** 2 - (0 - c.xc) ** 2));
    expect(r.depth).toBeCloseTo(expected, 9);
    expect(r.depth!).toBeGreaterThan(0.2);
    expect(underFootText(r.depth!)).toMatch(/^La superficie crítica pasa bajo el pie del muro \(a \d,\d\d m\)\.$/);
  });

  it('roza la esquina de atrás por menos de 0,01 m: no bloquea (rozar es lo normal)', () => {
    const r = reviewWall(BERLIN, REGIONS, report(circleResult('bishop', arcThroughBack(-1.995))))!;
    expect(r.status).toBe('under');
    expect(r.penetration).toBeGreaterThan(0);
    expect(r.penetration).toBeLessThan(CROSS_TOLERANCE);
  });

  it('entra 0,02 m en la esquina: cruza y bloquea', () => {
    const r = reviewWall(BERLIN, REGIONS, report(circleResult('bishop', arcThroughBack(-1.98))))!;
    expect(r.status).toBe('blocked');
    expect(r.penetration).toBeGreaterThan(CROSS_TOLERANCE);
  });

  it('cruza el muro de lado a lado: bloquea con una penetración de media franja o más', () => {
    const r = reviewWall(BERLIN, REGIONS, report(circleResult('bishop', { xc: 3, yc: 11.5, r: 12.5 })))!;
    expect(r.status).toBe('blocked');
    expect(r.penetration).toBeGreaterThan(0.25);
  });

  it('bloquea si cualquier método cruza, aunque el de menor FS pase bajo el pie', () => {
    const under = circleResult('bishop', arcThroughBack(-2.2), { fos: 1.9 });
    const cross = circleResult('spencer', { xc: 3, yc: 11.5, r: 12.5 }, { fos: 2.1 });
    const r = reviewWall(BERLIN, REGIONS, report(under, cross))!;
    expect(r.status).toBe('blocked');
  });

  it('la distancia al pie es la de la superficie del método con el menor FS', () => {
    const deep = circleResult('bishop', arcThroughBack(-2.6), { fos: 2.2 });
    const shallow = circleResult('spencer', arcThroughBack(-2.1), { fos: 1.8 });
    const r = reviewWall(BERLIN, REGIONS, report(deep, shallow))!;
    const c = shallow.surface as Circle;
    expect(r.depth).toBeCloseTo(-2 - (c.yc - Math.sqrt(c.r ** 2 - c.xc ** 2)), 9);
  });

  it('una polilínea se revisa igual: pasa bajo el pie o cruza', () => {
    const poly = (y: number): MethodReport => ({ ...circleResult('spencer', { xc: 0, yc: 0, r: 1 }), surface: { points: [[-10, 8], [-1, y], [1, y], [10, 6]] } });
    expect(reviewWall(BERLIN, REGIONS, report(poly(-2.5)))!.status).toBe('under');
    expect(reviewWall(BERLIN, REGIONS, report(poly(-1.5)))!.status).toBe('blocked');
  });

  it('una superficie que no llega a la vertical del pie no es «bajo el pie»', () => {
    const r = reviewWall(BERLIN, REGIONS, report(circleResult('bishop', { xc: -8, yc: 5, r: 4 }, {}, [-12, -4])))!;
    expect(r.status).toBe('apart');
    expect(r.depth).toBeNull();
  });

  it('con una región cambiada la revisión ya no aplica', () => {
    const edited: Region[] = [{ material: 'suelo-retenido', polygon: strip(-30, 0, -0.6, 11) }];
    const r = reviewWall(BERLIN, edited, report(circleResult('bishop', arcThroughBack(-2.2))))!;
    expect(r.status).toBe('changed');
  });

  it('los métodos que no convergieron no cuentan, y sin ninguno no hay revisión', () => {
    const bad = circleResult('bishop', { xc: 3, yc: 11.5, r: 12.5 }, { status: 'not_converged', fos: null });
    const good = circleResult('spencer', arcThroughBack(-2.2));
    expect(reviewWall(BERLIN, REGIONS, report(bad, good))!.status).toBe('under');
    expect(reviewWall(BERLIN, REGIONS, report(bad))).toBeNull();
    expect(reviewWall(BERLIN, REGIONS, null)).toBeNull();
  });

  it('avisa si el motor dijo reinforcement_outside_mass', () => {
    const r = reviewWall(BERLIN, REGIONS, report(circleResult('bishop', arcThroughBack(-2.2), { warnings: ['reinforcement_outside_mass'] })))!;
    expect(r.outsideMass).toBe(true);
    expect(reviewWall(BERLIN, REGIONS, report(circleResult('bishop', arcThroughBack(-2.2))))!.outsideMass).toBe(false);
  });

  it('en un voladizo (losa y vástago) el pie es la puntera y una superficie por la losa bloquea', () => {
    const slab = strip(-2.05, 0, 0.95, 0.4);
    const stem = strip(-0.3, 0.4, 0, 5.4);
    const regions: Region[] = [{ material: 'suelo-retenido', polygon: strip(-18, 0, -2.05, 5.4) }];
    const origin: WallOrigin = { regions: JSON.stringify(regions), rigid: [slab, stem], foot: [0.95, 0], anchors: [] };
    const under = reviewWall(origin, regions, report(circleResult('bishop', { xc: 1.3, yc: 5.76, r: 6.667 }, {}, [-5, 6])))!;
    expect(under.status).toBe('under');
    expect(under.depth).toBeCloseTo(0 - (5.76 - Math.sqrt(6.667 ** 2 - (0.95 - 1.3) ** 2)), 9);
    const cross = reviewWall(origin, regions, report(circleResult('bishop', { xc: 1.3, yc: 5.76, r: 5.5 }, {}, [-4, 6])))!;
    expect(cross.status).toBe('blocked');
  });
});

describe('textos fijos de la revisión', () => {
  it('el descargo y la línea de validación son los del contrato', () => {
    expect(NOT_A_DESIGN_TEXT).toBe('Esta revisión no reemplaza el diseño estructural del muro ni la capacidad de soporte.');
    expect(VALIDATION_TEXT).toBe('Representación validada contra GEO5 (talud con muro de gravedad, ±2 %). Sin validar contra FHWA-IF-99-015, ej. 1: la fuente no da método ni superficie.');
  });
});
