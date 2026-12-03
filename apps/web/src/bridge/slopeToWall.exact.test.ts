// MB-E32.6: el suelo del puente talud → muro sale de la intersección exacta de los polígonos de las regiones con dos rectángulos
// (retenido y bajo el fondo), sin muestreo. Los modelos son los de las lentes de la revisión RMC (R-1-01, R-1-06, R-2-04, R-3-03,
// R-3-05, R-3-11): capa de 0,20 m, capa justo bajo el fondo, veta entre puntos, cola con H no múltiplo de 0,5 m, arcilla bajo una
// tablestaca, dos regiones del mismo material y capas laterales en el retenido.
import { describe, expect, it } from 'vitest';
import type { Material, Point, Region } from '../engine/types';
import type { ModelDoc } from '../editor/types';
import { clipArea, slopeToWall, type BridgeResult } from './slopeToWall';

const mat = (id: string, name: string, phi: number): Material => ({ id, name, model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: phi });
const sand = mat('s', 'Arena', 35);
const weak = mat('w', 'Estrato débil', 10);
const clay = mat('c', 'Arcilla blanda', 18);

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]];
/** Corte de altura `h`: meseta alta a la izquierda (x ≤ 0, y = h), baja a la derecha (y = 0), cara vertical en x = 0; dominio de −40 a 40. */
function cut(_h: number, materials: Material[], regions: Region[]): ModelDoc {
  return {
    format: 'opengeoslide',
    version: '0.3',
    meta: { id: 'corte', title: 'Corte' },
    units: 'SI',
    materials,
    regions,
    analysis: { methods: ['bishop'] },
  } as ModelDoc;
}
/** Arena en todo el corte salvo las `layers` ([y_alto, y_bajo, material]) bajo el fondo, que se cortan de la arena de abajo. */
function layered(h: number, layers: [number, number, string][], below = 'abajo'): ModelDoc {
  const mats = [sand, weak, clay];
  const regions: Region[] = [{ material: 's', polygon: box(-40, 0, 0, h) }];
  let top = 0;
  for (const [y0, y1, m] of layers) {
    if (y0 < top) regions.push({ material: 's', polygon: box(-40, y0, 40, top) });
    regions.push({ material: m, polygon: box(-40, y1, 40, y0) });
    top = y1;
  }
  regions.push({ material: below === 'abajo' ? 's' : below, polygon: box(-40, -h - 6, 40, top) });
  return cut(h, mats, regions);
}
const blockIds = (r: BridgeResult) => r.rows.filter((x) => x.status === 'block').map((x) => x.id);
const KINDS = ['soldier_pile_lagging', 'cantilever_retaining', 'cantilever_sheet_pile'] as const;

describe('clipArea (polígono ∩ rectángulo)', () => {
  it('un polígono dentro, fuera, parcial y cóncavo', () => {
    expect(clipArea(box(0, 0, 2, 3), [-1, -1, 5, 5])).toBeCloseTo(6, 12);
    expect(clipArea(box(0, 0, 2, 3), [3, 0, 5, 5])).toBe(0);
    expect(clipArea(box(0, 0, 2, 3), [1, 1, 5, 5])).toBeCloseTo(2, 12);
    // «L»: área 3; el rectángulo la corta por el recodo.
    const ell: Point[] = [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]];
    expect(clipArea(ell, [0, 0, 2, 2])).toBeCloseTo(3, 12);
    expect(clipArea(ell, [1, 1, 2, 2])).toBeCloseTo(0, 12);
    expect(clipArea(ell, [0.5, 0.5, 1.5, 1.5])).toBeCloseTo(0.25 * 3, 12);
  });
  it('un triángulo recortado por un rectángulo', () => {
    // triángulo (0,0)-(4,0)-(0,4); rectángulo [0,2]×[0,2]: el cuadrado está dentro salvo la esquina sobre la hipotenusa x + y = 4: lleno.
    expect(clipArea([[0, 0], [4, 0], [0, 4]], [0, 0, 2, 2])).toBeCloseTo(4, 12);
    expect(clipArea([[0, 0], [4, 0], [0, 4]], [0, 0, 4, 4])).toBeCloseTo(8, 12);
  });
});

describe('slopeToWall · suelo bajo el fondo por intersección exacta (MB-E32.6)', () => {
  it('R-1-01 / R-2-04: una capa de 0,20 m entre −0,70 y −0,90 bloquea en los tres tipos', () => {
    for (const kind of KINDS) {
      const r = slopeToWall(layered(7, [[-0.7, -0.9, 'w']]), kind);
      expect(blockIds(r), kind).toContain('below-strata');
      expect(r.patches, kind).toEqual([]);
      const row = r.rows.find((x) => x.id === 'below-strata')!;
      expect(row.slope, kind).toContain('«Arena»');
      expect(row.slope, kind).toContain('«Estrato débil»');
    }
  });

  it('R-3-05: una capa de 0,40 m justo bajo el fondo y una veta de 0,35 m entre puntos del muestreo bloquean', () => {
    for (const kind of KINDS) {
      expect(blockIds(slopeToWall(layered(6, [[0, -0.4, 'c']]), kind)), `${kind} capa`).toContain('below-strata');
      expect(blockIds(slopeToWall(layered(6, [[-1.05, -1.4, 'c']]), kind)), `${kind} veta`).toContain('below-strata');
    }
  });

  it('R-3-05: el tramo final con H = 5,4 m (arcilla desde −5,1) bloquea', () => {
    for (const kind of KINDS) expect(blockIds(slopeToWall(layered(5.4, [[-5.1, -12, 'c']]), kind)), kind).toContain('below-strata');
  });

  it('una capa más allá de H bajo el fondo, o apenas bajo ella, no bloquea al berlinés ni al voladizo; la tablestaca revisa 2H (MB-E33.3)', () => {
    for (const kind of ['soldier_pile_lagging', 'cantilever_retaining'] as const) {
      expect(blockIds(slopeToWall(layered(6, [[-6.5, -8, 'c']]), kind)), `${kind} a 6,5`).not.toContain('below-strata');
      expect(blockIds(slopeToWall(layered(6, [[-6.0001, -8, 'c']]), kind)), `${kind} a 6,0001`).not.toContain('below-strata');
    }
    // La tablestaca (H = 6, 2H = 12): la capa a 6,5 m ya cae en su zona; una a más de 12 m no.
    expect(blockIds(slopeToWall(layered(6, [[-6.5, -8, 'c']]), 'cantilever_sheet_pile'))).toContain('below-strata');
    expect(blockIds(slopeToWall(layered(6, [[-12.5, -14, 'c']]), 'cantilever_sheet_pile'))).not.toContain('below-strata');
  });

  it('R-3-03: la arcilla bajo el fondo de una tablestaca en arena bloquea; el berlinés y el voladizo ya la veían', () => {
    const doc = cut(6, [sand, clay], [
      { material: 's', polygon: box(-15, 0, 0, 6) },
      { material: 'c', polygon: box(-15, -10, 15, 0) },
    ]);
    const sheet = slopeToWall(doc, 'cantilever_sheet_pile');
    expect(blockIds(sheet)).toContain('below-strata');
    expect(sheet.patches).toEqual([]);
    expect(sheet.notCarried).toEqual([]);
    expect(sheet.rows.find((x) => x.id === 'below-strata')!.slope).toMatch(/«Arena».*«Arcilla blanda»|«Arcilla blanda».*«Arena»/);
    // Para el berlinés y el voladizo, dos suelos distintos (retenido y bajo el fondo) sí caben: no bloquean.
    for (const kind of ['soldier_pile_lagging', 'cantilever_retaining'] as const) expect(blockIds(slopeToWall(doc, kind)), kind).not.toContain('below-strata');
  });

  it('la tablestaca con el mismo suelo a los dos lados no bloquea', () => {
    expect(blockIds(slopeToWall(layered(6, []), 'cantilever_sheet_pile'))).toEqual([]);
  });

  it('el rectángulo es [x_cara − H, x_cara + 2H]: una veta fuera de él no bloquea y dentro sí (meseta alta a la derecha)', () => {
    // Espejo: retenido a la derecha de x = 0, excavación a la izquierda, H = 5. Bajo el fondo la zona es [−5, 10] × [−5, 0].
    const veta = (x0: number, x1: number): ModelDoc =>
      cut(5, [sand, weak], [
        { material: 's', polygon: box(0, 0, 40, 5) },
        { material: 's', polygon: box(-40, -2, 40, 0) },
        { material: 'w', polygon: box(x0, -3, x1, -2) },
        { material: 's', polygon: box(-40, -3, x0, -2) },
        { material: 's', polygon: box(x1, -3, 40, -2) },
        { material: 's', polygon: box(-40, -12, 40, -3) },
      ]);
    expect(blockIds(slopeToWall(veta(10.5, 20), 'soldier_pile_lagging'))).not.toContain('below-strata');
    expect(blockIds(slopeToWall(veta(9, 12), 'soldier_pile_lagging'))).toContain('below-strata');
    expect(blockIds(slopeToWall(veta(-8, -5.5), 'soldier_pile_lagging'))).not.toContain('below-strata');
    expect(blockIds(slopeToWall(veta(-6, -4), 'soldier_pile_lagging'))).toContain('below-strata');
  });
});

describe('slopeToWall · suelo retenido por intersección exacta (MB-E32.6)', () => {
  it('R-1-06 / R-3-11a: dos regiones del mismo material, apiladas o en el mismo lado, no bloquean', () => {
    const stacked = cut(6, [sand], [
      { material: 's', polygon: box(-15, 3, 0, 6) },
      { material: 's', polygon: box(-15, 0, 0, 3) },
      { material: 's', polygon: box(-15, -10, 15, 0) },
    ]);
    const side = cut(6, [sand], [
      { material: 's', polygon: box(-1, 0, 0, 6) },
      { material: 's', polygon: box(-15, 0, -1, 6) },
      { material: 's', polygon: box(-15, -10, 15, 0) },
    ]);
    for (const kind of KINDS) {
      expect(blockIds(slopeToWall(stacked, kind)), `${kind} apiladas`).toEqual([]);
      expect(blockIds(slopeToWall(side, kind)), `${kind} lado`).toEqual([]);
    }
  });

  it('R-3-11b: 1 m de arena junto a la cara y arcilla detrás (capas laterales dentro de 2H) bloquea', () => {
    const lateral = cut(6, [sand, clay], [
      { material: 's', polygon: box(-1, 0, 0, 6) },
      { material: 'c', polygon: box(-15, 0, -1, 6) },
      { material: 's', polygon: box(-15, -10, 15, 0) },
    ]);
    for (const kind of KINDS) {
      const r = slopeToWall(lateral, kind);
      expect(blockIds(r), kind).toContain('retained-strata');
      const row = r.rows.find((x) => x.id === 'retained-strata')!;
      expect(row.slope, kind).toContain('«Arena»');
      expect(row.slope, kind).toContain('«Arcilla blanda»');
    }
  });

  it('un material lateral más allá de 2H de la cara no bloquea; dentro de 2H, sí', () => {
    const far = (x: number) =>
      cut(6, [sand, clay], [
        { material: 's', polygon: box(x, 0, 0, 6) },
        { material: 'c', polygon: box(-30, 0, x, 6) },
        { material: 's', polygon: box(-30, -10, 15, 0) },
      ]);
    expect(blockIds(slopeToWall(far(-12.5), 'soldier_pile_lagging'))).not.toContain('retained-strata');
    expect(blockIds(slopeToWall(far(-11), 'soldier_pile_lagging'))).toContain('retained-strata');
  });

  it('un estrato con área despreciable (< 1e-6·H²) no cuenta', () => {
    // Una tira de arcilla de 1e-6 m de ancho y 6 m de alto (6e-6 m² < 3,6e-5 m²) dentro de la arena retenida.
    const sliver = cut(6, [sand, clay], [
      { material: 's', polygon: box(-15, 0, -5, 6) },
      { material: 'c', polygon: box(-5, 0, -4.999999, 6) },
      { material: 's', polygon: box(-4.999999, 0, 0, 6) },
      { material: 's', polygon: box(-15, -10, 15, 0) },
    ]);
    expect(blockIds(slopeToWall(sliver, 'soldier_pile_lagging'))).not.toContain('retained-strata');
  });

  it('los dos estratos retenidos apilados siguen bloqueando, con el nombre de cada material y la zona', () => {
    const doc = cut(6, [sand, clay], [
      { material: 's', polygon: box(-15, 3, 0, 6) },
      { material: 'c', polygon: box(-15, -10, 0, 3) },
      { material: 's', polygon: box(0, -10, 15, 0) },
    ]);
    const row = slopeToWall(doc, 'soldier_pile_lagging').rows.find((x) => x.id === 'retained-strata')!;
    expect(row).toMatchObject({ status: 'block', note: 'el muro admite un solo estrato retenido', goTo: '/regions/0/material' });
    expect(row.datum).toContain('retenido');
    expect(row.slope).toContain('«Arena»');
  });
});
