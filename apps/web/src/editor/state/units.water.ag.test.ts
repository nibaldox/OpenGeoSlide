// AG WEB-agua: la conversión de unidades de las piezométricas con nombre y de las grillas (una prueba por campo).
//  - se convierten como longitud: x e y de cada línea con nombre; x e y de cada punto de una grilla; `v` si la cantidad es total_head o pressure_head;
//  - se convierte como esfuerzo: `v` si la cantidad es pore_pressure.
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../types';
import { baseDoc } from './testFixtures';
import { UNIT_FACTORS, convertDocUnits } from './units';

const L = UNIT_FACTORS.length;
const S = UNIT_FACTORS.stress;
const doc = (): ModelDoc => ({
  ...baseDoc(),
  version: '0.10',
  water: {
    unit_weight: 9.81,
    piezometrics: [{ id: 'a', line: [[0, 1], [10, 2]] }],
    pore_grids: [
      { id: 'h', quantity: 'total_head', points: [[0, 0, 5], [10, 0, 4], [5, 8, 3]], interpolation: 'tin' },
      { id: 'hp', quantity: 'pressure_head', points: [[0, 0, 5], [10, 0, 4], [5, 8, 3]], interpolation: 'tps', outside: 'extrapolate' },
      { id: 'p', quantity: 'pore_pressure', points: [[0, 0, 50], [10, 0, 40], [5, 8, 30]], interpolation: 'tin' },
    ],
  },
});

describe('convertDocUnits con agua con nombre', () => {
  const imp = convertDocUnits(doc(), 'imperial');
  it('la línea con nombre: x e y como longitud, el id intacto', () => {
    expect(imp.water?.piezometrics?.[0]?.id).toBe('a');
    expect(imp.water?.piezometrics?.[0]?.line).toEqual([[0, L], [10 * L, 2 * L]]);
  });
  it('total_head y pressure_head: x, y y v como longitud', () => {
    expect(imp.water?.pore_grids?.[0]?.points[1]).toEqual([10 * L, 0, 4 * L]);
    expect(imp.water?.pore_grids?.[1]?.points[2]).toEqual([5 * L, 8 * L, 3 * L]);
  });
  it('pore_pressure: x, y como longitud y v como esfuerzo', () => {
    expect(imp.water?.pore_grids?.[2]?.points[1]).toEqual([10 * L, 0, 40 * S]);
  });
  it('los metadatos de la grilla (id, cantidad, interpolación, outside) no cambian', () => {
    expect(imp.water?.pore_grids?.map((g) => [g.id, g.quantity, g.interpolation, g.outside])).toEqual([['h', 'total_head', 'tin', undefined], ['hp', 'pressure_head', 'tps', 'extrapolate'], ['p', 'pore_pressure', 'tin', undefined]]);
  });
  it('ida y vuelta SI → imperial → SI conserva los valores (hasta el redondeo)', () => {
    const back = convertDocUnits(imp, 'SI');
    const g = back.water?.pore_grids?.[2]?.points[0];
    expect(g?.[2]).toBeCloseTo(50, 9);
    expect(back.water?.piezometrics?.[0]?.line[1]?.[0]).toBeCloseTo(10, 9);
  });
  it('un modelo solo con líneas con nombre (sin línea por defecto) escribe γw explícito al pasar a imperial', () => {
    const d: ModelDoc = { ...baseDoc(), version: '0.10', water: { piezometrics: [{ id: 'a', line: [[0, 1], [10, 2]] }] } };
    expect(convertDocUnits(d, 'imperial').water?.unit_weight).toBeCloseTo(62.4493, 3);
  });
});
