// T2 · maqueta del Lienzo de la 0.3 (E9 E-5, como `berlinLayout`): el perfil a la izquierda y las presiones apiladas a la derecha con la misma escala de
// profundidad y z = 0 a la misma altura; apiladas en vertical en un ancho de teléfono. La escala es una de `SCALES_03` (normalizadas, como las de `geometry.ts`) y
// «no recorta nada»: si ni la más chica cabe, la figura conserva su tamaño y el hueco se desplaza.

import { describe, expect, it } from 'vitest';
import { CASES_03 } from './fixtures.testutil';
import { FRONT_MIN_PX, GAP, LABEL_COLUMN_FULL, LABEL_LINE_PX, LABEL_COLUMN_SHORT, PAD, PRESSURE_FOOT, PRESSURE_W, SCALES_03, layout03, projector, spreadLabels, ticksFor } from './layout03';
import { docOf, profileGeometry, type ProfileGeometry, type XZ } from './profile03';
import { pxPerMeterAt } from '../../figures/geometry';

const points = (g: ProfileGeometry): XZ[] => [
  { x: g.box.x1, z: g.box.z1 },
  { x: 0, z: g.height },
  g.plane!.from,
  g.plane!.to,
  ...g.rows.flatMap((r) => [r.origin, r.freeEnd, r.tip, r.crossing, ...r.segments.flatMap((s) => [s.from, s.to])]),
];

const STAGES = [
  { w: 1100, h: 640 },
  { w: 900, h: 560 },
  { w: 760, h: 420 },
  { w: 640, h: 700 },
  { w: 366, h: 480 },
  { w: 300, h: 400 },
] as const;

describe.each(CASES_03.map((c) => [c.name, c] as const))('maqueta de %s', (_name, c) => {
  const g = profileGeometry(c.report, docOf(c.text));
  const boxH = g.box.z1 - g.box.z0;

  it.each(STAGES.map((s) => [`${s.w}×${s.h}`, s] as const))('en %s: una escala de la serie, y todo lo dibujado cae dentro del svg (nada se recorta)', (_label, s) => {
    const lay = layout03({ stageWidth: s.w, stageHeight: s.h, box: g.box });
    expect(SCALES_03).toContain(lay.denominator);
    expect(lay.pxPerMeter).toBeCloseTo(pxPerMeterAt(lay.denominator), 9);
    const to = projector(lay);
    // A la izquierda del muro cabe la excavación del perfil (al menos `FRONT_MIN_PX`, para los estratos y la napa) y a la derecha todo hasta la caja y la columna de rótulos.
    expect(lay.frontPx).toBeGreaterThanOrEqual(FRONT_MIN_PX);
    expect(lay.frontPx).toBeGreaterThanOrEqual(-g.box.x0 * lay.pxPerMeter - 1e-9);
    expect(to.x(0)).toBeCloseTo(PAD.left + lay.frontPx, 9);
    const all = [...points(g), { x: g.box.x0, z: 0 }];
    for (const p of all) {
      expect(to.x(p.x), 'x').toBeGreaterThanOrEqual(PAD.left - 1e-9);
      expect(to.x(p.x), 'x').toBeLessThanOrEqual(lay.profile.width - PAD.right - lay.labelColumn + 1e-9);
      expect(to.z(p.z), 'z').toBeGreaterThanOrEqual(PAD.top - 1e-9);
      expect(to.z(p.z), 'z').toBeLessThanOrEqual(lay.profile.height - PAD.bottom + 1e-9);
    }
    expect(lay.profile.width).toBeCloseTo(PAD.left + lay.frontPx + g.box.x1 * lay.pxPerMeter + lay.labelColumn + PAD.right, 6);
    expect(lay.profile.height).toBeCloseTo(PAD.top + boxH * lay.pxPerMeter + PAD.bottom, 6);
  });

  it.each(STAGES.map((s) => [`${s.w}×${s.h}`, s] as const))('en %s: la mayor escala que cabe, y si cabe el svg no pasa del hueco', (_label, s) => {
    const lay = layout03({ stageWidth: s.w, stageHeight: s.h, box: g.box });
    const frontM = -g.box.x0;
    const widthFor = (denominator: number) => PAD.left + Math.max(frontM * pxPerMeterAt(denominator), FRONT_MIN_PX) + g.box.x1 * pxPerMeterAt(denominator) + lay.labelColumn + PAD.right;
    const heightFor = (denominator: number) => PAD.top + boxH * pxPerMeterAt(denominator) + PAD.bottom;
    const availW = lay.direction === 'row' ? s.w - GAP - PRESSURE_W : s.w;
    const fitsAt = (denominator: number) => widthFor(denominator) <= availW && (lay.direction === 'column' || heightFor(denominator) <= s.h);
    expect(lay.fits).toBe(fitsAt(lay.denominator));
    if (lay.fits) {
      const finer = SCALES_03.slice(0, SCALES_03.indexOf(lay.denominator));
      for (const d of finer) expect(fitsAt(d), `1:${d} cabría`).toBe(false);
    } else {
      expect(lay.denominator).toBe(SCALES_03[SCALES_03.length - 1]);
      expect(lay.scrolls).toBe(true);
    }
  });

  it('las presiones comparten la escala y la altura de z = 0 con el perfil (lado a lado) o van debajo (apiladas)', () => {
    const row = layout03({ stageWidth: 1100, stageHeight: 640, box: g.box });
    expect(row.direction).toBe('row');
    expect(row.pressure.height).toBe(row.profile.height + PRESSURE_FOOT);
    expect(row.pressure.width).toBe(PRESSURE_W);
    expect(row.pressure.top).toBe(PAD.top);
    const col = layout03({ stageWidth: 366, stageHeight: 480, box: g.box });
    expect(col.direction).toBe('column');
    expect(col.pressure.width).toBeLessThanOrEqual(366);
    expect(col.pxPerMeter).toBeGreaterThan(0);
  });
});

describe('rótulos que no caben en un perfil bajo: la escala no baja de lo que piden los rótulos', () => {
  const c = CASES_03.find((x) => x.name === 'nueve_estratos_por_estrato')!;
  const g = profileGeometry(c.report, docOf(c.text));
  it('con nueve estratos y un hueco muy bajo, el perfil conserva alto para los 9 números (≥ 16 px cada uno) y el hueco se desplaza', () => {
    const lay = layout03({ stageWidth: 1100, stageHeight: 230, box: g.box, bands: 9, rows: 3 });
    const boxPx = (g.box.z1 - g.box.z0) * lay.pxPerMeter;
    expect(boxPx).toBeGreaterThanOrEqual(9 * LABEL_LINE_PX);
    expect(lay.fits).toBe(false);
    expect(lay.scrolls).toBe(true);
  });
  it('sin pedir rótulos, el mismo hueco da una escala menor (el requisito es lo que sube la escala)', () => {
    const plain = layout03({ stageWidth: 1100, stageHeight: 230, box: g.box });
    const asked = layout03({ stageWidth: 1100, stageHeight: 230, box: g.box, bands: 9, rows: 3 });
    expect(plain.pxPerMeter).toBeLessThan(asked.pxPerMeter);
  });
  it('con alto de sobra el requisito no cambia nada', () => {
    const plain = layout03({ stageWidth: 1100, stageHeight: 700, box: g.box });
    const asked = layout03({ stageWidth: 1100, stageHeight: 700, box: g.box, bands: 9, rows: 3 });
    expect(asked.denominator).toBe(plain.denominator);
    expect(asked.fits).toBe(true);
  });
  it('las filas con rótulo completo piden dos líneas cada una', () => {
    const lay = layout03({ stageWidth: 1400, stageHeight: 200, box: g.box, bands: 0, rows: 6 });
    expect(lay.labelMode).toBe('full');
    expect((g.box.z1 - g.box.z0) * lay.pxPerMeter).toBeGreaterThanOrEqual(6 * (2 * LABEL_LINE_PX + 2));
  });
});

describe('rótulos de las filas', () => {
  it('con ancho de sobra, los rótulos van completos; con poco, solo el número de la fila', () => {
    const g = profileGeometry(CASES_03[1]!.report, docOf(CASES_03[1]!.text));
    expect(layout03({ stageWidth: 1400, stageHeight: 700, box: g.box }).labelMode).toBe('full');
    expect(layout03({ stageWidth: 1400, stageHeight: 700, box: g.box }).labelColumn).toBe(LABEL_COLUMN_FULL);
    expect(layout03({ stageWidth: 366, stageHeight: 700, box: g.box }).labelMode).toBe('short');
    expect(layout03({ stageWidth: 366, stageHeight: 700, box: g.box }).labelColumn).toBe(LABEL_COLUMN_SHORT);
  });
});

describe('spreadLabels: separa verticalmente lo que se pisa, sin cambiar el orden ni salir de los límites', () => {
  it('no mueve lo que ya está separado', () => {
    expect(spreadLabels([10, 50, 90], 20, 0, 200)).toEqual([10, 50, 90]);
  });
  it('separa los que quedan a menos de `gap` y conserva el orden', () => {
    const out = spreadLabels([50, 52, 53], 20, 0, 200);
    expect(out[1]! - out[0]!).toBeGreaterThanOrEqual(20);
    expect(out[2]! - out[1]!).toBeGreaterThanOrEqual(20);
    expect(out[0]! + out[1]! + out[2]!).toBeCloseTo(50 + 52 + 53, 6);
  });
  it('respeta los límites aunque haya que empujar contra el borde', () => {
    const out = spreadLabels([180, 190, 195], 20, 0, 200);
    expect(Math.max(...out)).toBeLessThanOrEqual(200);
    expect(Math.min(...out)).toBeGreaterThanOrEqual(0);
    expect(out[1]! - out[0]!).toBeGreaterThanOrEqual(20);
  });
  it('devuelve en el orden de entrada aunque la entrada no venga ordenada', () => {
    const out = spreadLabels([90, 10, 12], 20, 0, 200);
    expect(out[1]!).toBeLessThan(out[2]!);
    expect(out[2]! - out[1]!).toBeGreaterThanOrEqual(20);
    expect(out[0]!).toBe(90);
  });
  it('si no caben todos entre los límites, los reparte parejo (la figura crece, no se pisan)', () => {
    const out = spreadLabels([0, 1, 2, 3], 20, 0, 30);
    for (let i = 1; i < out.length; i += 1) expect(out[i]! - out[i - 1]!).toBeGreaterThanOrEqual(20 - 1e-9);
  });
});

describe('ticksFor: cotas de profundidad redondas y separadas', () => {
  it('elige el paso más chico de 1, 2, 5, 10 m que deje ≥ 22 px entre cotas, de 0 a zMax', () => {
    const t = ticksFor(10.5, 30);
    expect(t[0]).toBe(0);
    expect(t.at(-1)).toBeLessThanOrEqual(10.5);
    expect(t[1]! - t[0]!).toBe(1);
    const sparse = ticksFor(10.5, 8);
    expect(sparse[1]! - sparse[0]!).toBe(5);
    for (let i = 1; i < sparse.length; i += 1) expect((sparse[i]! - sparse[i - 1]!) * 8).toBeGreaterThanOrEqual(22);
  });
});
