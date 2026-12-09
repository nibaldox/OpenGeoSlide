// T2 · presiones apiladas del Lienzo (E9 E-5): la suma de las componentes es el diagrama total, las capas tienen el área de las resultantes, y los
// escalones del total salen donde el informe los trae. Con los informes reales de `fixtures/` y de `results/fixtures/`.

import { describe, expect, it } from 'vitest';
import type { DiagramPiece } from '../types03';
import { CASES_03, caseNamed } from './fixtures.testutil';
import { breakpoints, pieceValue, stackedPressure } from './pressure03';

const TOL = 1e-9;

describe('pieceValue: el diagrama por tramos con escalones', () => {
  const pieces: DiagramPiece[] = [
    [0, 2, 4, 6],
    [4, 5, 8, 5],
  ];
  it('interpola dentro de un tramo y es 0 fuera', () => {
    expect(pieceValue(pieces, 2, 1)).toBeCloseTo(4, 12);
    expect(pieceValue(pieces, -1, 1)).toBe(0);
    expect(pieceValue(pieces, 9, -1)).toBe(0);
  });
  it('en un escalón, el valor de arriba (-1) y el de abajo (+1) son distintos', () => {
    expect(pieceValue(pieces, 4, -1)).toBeCloseTo(6, 12);
    expect(pieceValue(pieces, 4, 1)).toBeCloseTo(5, 12);
  });
  it('en el borde del diagrama, el lado de afuera da 0', () => {
    expect(pieceValue(pieces, 0, -1)).toBe(0);
    expect(pieceValue(pieces, 8, 1)).toBe(0);
    expect(pieceValue(pieces, 8, -1)).toBeCloseTo(5, 12);
  });
});

describe.each(CASES_03.map((c) => [c.name, c] as const))('presiones apiladas de %s', (_name, c) => {
  const p = c.report.pressure;
  const stack = stackedPressure(p);
  const zs = breakpoints(p);

  it('la suma de las componentes es el total_diagram a 1e-9, a cada lado de cada quiebre', () => {
    expect(zs.length).toBeGreaterThan(2);
    for (const z of zs) {
      for (const side of [-1, 1] as const) {
        const parts = pieceValue(p.components.earth, z, side) + pieceValue(p.components.surcharge, z, side) + pieceValue(p.components.water, z, side);
        expect(Math.abs(parts - pieceValue(p.total_diagram, z, side)), `z=${z} lado ${side}`).toBeLessThan(TOL);
      }
    }
  });

  it('el borde de arriba de las tres capas apiladas sigue al total (a 1e-9) y cada capa queda sobre la anterior', () => {
    for (const pt of stack.total) {
      const side = pt.side;
      const sum = ['earth', 'surcharge', 'water'].reduce((s, id) => s + pieceValue(p.components[id as 'earth'], pt.z, side), 0);
      expect(Math.abs(sum - pt.p)).toBeLessThan(TOL);
    }
    for (const layer of stack.layers) {
      expect(layer.points.length === 0 || layer.points.length >= 3).toBe(true);
      for (const pt of layer.points) expect(pt.p).toBeGreaterThanOrEqual(-TOL);
    }
  });

  it('el área de cada capa es la resultante del informe, a 1e-9', () => {
    for (const layer of stack.layers) {
      expect(Math.abs(layer.area - p.resultants[layer.id]), layer.id).toBeLessThan(TOL);
    }
    expect(Math.abs(stack.layers.reduce((s, l) => s + l.area, 0) - p.resultants.total)).toBeLessThan(TOL);
  });

  it('la capa del agua está vacía si el informe no trae agua sobre el sello', () => {
    const water = stack.layers.find((l) => l.id === 'water')!;
    expect(water.empty).toBe(p.components.water.length === 0);
    expect(stack.layers.map((l) => l.id)).toEqual(['earth', 'surcharge', 'water']);
  });

  it('pMax es el mayor valor del total y la profundidad llega al último quiebre', () => {
    const top = Math.max(...p.total_diagram.flatMap((t) => [t[1], t[3]]));
    expect(stack.pMax).toBeCloseTo(top, 12);
    expect(stack.zMax).toBeCloseTo(Math.max(...p.total_diagram.map((t) => t[2])), 12);
  });

  it('los escalones del total son los saltos del informe (mismo z, distinto p), de arriba abajo', () => {
    const expected: { z: number; from: number; to: number }[] = [];
    for (let i = 1; i < p.total_diagram.length; i += 1) {
      const a = p.total_diagram[i - 1]!;
      const b = p.total_diagram[i]!;
      if (Math.abs(a[2] - b[0]) < 1e-12 && Math.abs(a[3] - b[1]) > 1e-9) expected.push({ z: b[0], from: a[3], to: b[1] });
    }
    expect(stack.steps.length).toBe(expected.length);
    stack.steps.forEach((s, i) => {
      expect(s.z).toBeCloseTo(expected[i]!.z, 12);
      expect(s.before).toBeCloseTo(expected[i]!.from, 12);
      expect(s.after).toBeCloseTo(expected[i]!.to, 12);
    });
  });
});

describe('casos concretos', () => {
  it('tres_filas_napa_basal: un escalón en el contacto de los estratos (z = 4) y otro en la napa no hay (la presión crece)', () => {
    const stack = stackedPressure(caseNamed('tres_filas_napa_basal').report.pressure);
    expect(stack.steps.map((s) => s.z)).toEqual([4]);
    expect(stack.steps[0]!.before).toBeCloseTo(39.2165289, 6);
    expect(stack.steps[0]!.after).toBeCloseTo(38.7103448, 6);
    expect(stack.pMax).toBeCloseTo(68.140344770794, 9);
  });
  it('fhwa_ejemplo_1: sin agua y con un solo estrato, ningún escalón', () => {
    const stack = stackedPressure(caseNamed('fhwa_ejemplo_1').report.pressure);
    expect(stack.steps).toEqual([]);
    expect(stack.layers.find((l) => l.id === 'water')!.empty).toBe(true);
  });
});
