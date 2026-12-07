// AG WEB-agua (F10.2, F10.4): validación local de las piezométricas con nombre, las grillas y las referencias de los materiales.
// Cada incidencia lleva la ruta del campo del panel de agua (`data-path`).
import { describe, expect, it } from 'vitest';
import type { PoreGrid } from '../../engine/types';
import type { ModelDoc } from '../types';
import { baseDoc, mat } from './testFixtures';
import { validateLocal } from './validateLocal';

const grid = (id = 'g1', extra: Partial<PoreGrid> = {}): PoreGrid => ({ id, quantity: 'total_head', points: [[0, 0, 5], [10, 0, 4], [5, 8, 3]], interpolation: 'tin', ...extra });
const withWater = (water: NonNullable<ModelDoc['water']>, materials = baseDoc().materials): ModelDoc => ({ ...baseDoc(), version: '0.10', materials, water: { unit_weight: 9.81, ...water } });
const issues = (doc: ModelDoc, code: string) => validateLocal(doc).filter((i) => i.code === code);

describe('piezométricas con nombre', () => {
  it('un modelo válido no da incidencias de agua', () => {
    const doc = withWater({ piezometrics: [{ id: 'a', line: [[0, 1], [10, 2]] }], pore_grids: [grid()] });
    expect(validateLocal(doc).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('id vacío, "dry" y repetido: error en /water/piezometrics/<i>/id', () => {
    const doc = withWater({ piezometrics: [{ id: '', line: [[0, 1], [10, 2]] }, { id: 'dry', line: [[0, 1], [10, 2]] }, { id: 'a', line: [[0, 1], [10, 2]] }, { id: 'a', line: [[0, 1], [10, 2]] }] });
    const got = issues(doc, 'editor.piezometric_id');
    expect(got.map((i) => [i.severity, i.path])).toEqual([
      ['error', '/water/piezometrics/0/id'],
      ['error', '/water/piezometrics/1/id'],
      ['error', '/water/piezometrics/3/id'],
    ]);
    // Los textos son los del motor (`pore::validate`), con la posición que él cuenta.
    expect(got.map((i) => i.text)).toEqual([
      'el id de la piezométrica 0 está vacío',
      'el id de la piezométrica 1 no puede ser "dry": es la palabra reservada de «sin presión»',
      "el id de piezométrica 'a' está repetido",
    ]);
  });

  it('la línea sigue las reglas de la línea por defecto: ≥ 2 puntos, números y x estrictamente creciente', () => {
    const doc = withWater({ piezometrics: [{ id: 'a', line: [[0, 1]] }, { id: 'b', line: [[0, 1], [5, 2], [5, 3]] }, { id: 'c', line: [[0, 1], [Number.NaN, 2]] }] });
    expect(issues(doc, 'editor.piezometric_line').map((i) => i.path)).toEqual(['/water/piezometrics/0/line', '/water/piezometrics/2/line/1']);
    const order = issues(doc, 'editor.piezo_order');
    expect(order.map((i) => i.path)).toEqual(['/water/piezometrics/1/line/2']);
    expect(order[0]!.text).toBe("la piezométrica 'b' debe tener x estrictamente creciente");
    expect(order[0]!.detail).toMatch(/«b», punto 3/);
  });

  it('un material que apunta a una línea inexistente es un solo error del motor en su campo; "dry" y las existentes valen', () => {
    const materials = [mat('m1', { piezometric: 'a' }), mat('m2', { piezometric: 'dry' }), mat('m3', { piezometric: 'zz' })];
    const doc = withWater({ piezometrics: [{ id: 'a', line: [[0, 1], [10, 2]] }] }, materials);
    expect(issues(doc, 'editor.out_of_range').map((i) => [i.path, i.severity])).toEqual([['/materials/2/piezometric', 'error']]);
  });
});

describe('grillas de presiones', () => {
  it('id vacío o repetido: error en /water/pore_grids/<i>/id', () => {
    const doc = withWater({ pore_grids: [grid(''), grid('g'), grid('g')] });
    expect(issues(doc, 'editor.pore_grid').filter((i) => i.path?.endsWith('/id')).map((i) => i.path)).toEqual(['/water/pore_grids/0/id', '/water/pore_grids/2/id']);
  });

  it('los puntos con las reglas y textos de F10.4, en /water/pore_grids/<i>/points', () => {
    const doc = withWater({
      pore_grids: [grid('a', { points: [[0, 0, 1], [1, 1, 1]] }), grid('b', { points: [[0, 0, 1], [1, 1, 2], [2, 2, 3]] }), grid('c', { points: [[0, 0, 1], [0, 0, 2], [1, 3, 3]] })],
    });
    const got = issues(doc, 'editor.pore_grid');
    expect(got.map((i) => i.path)).toEqual(['/water/pore_grids/0/points', '/water/pore_grids/1/points', '/water/pore_grids/2/points']);
    expect(got[0]!.text).toBe("la grilla 'a' necesita al menos 3 puntos no colineales, no 2");
    expect(got[1]!.text).toContain('sobre una recta');
    expect(got[2]!.text).toContain('el mismo (x, y)');
  });

  it('extrapolate con tin es un error en /outside con el texto del contrato', () => {
    const got = issues(withWater({ pore_grids: [grid('a', { outside: 'extrapolate' })] }), 'editor.pore_grid');
    expect(got.map((i) => i.path)).toEqual(['/water/pore_grids/0/outside']);
    expect(got[0]!.text).toContain('TIN no extrapola: usa tps o agrega puntos en el borde');
    expect(issues(withWater({ pore_grids: [grid('a', { interpolation: 'tps', outside: 'extrapolate' })] }), 'editor.pore_grid')).toEqual([]);
  });

  it('cantidad o interpolación fuera de la lista: error en su campo', () => {
    const bad = { ...grid('a'), quantity: 'x', interpolation: 'idw' } as unknown as PoreGrid;
    expect(issues(withWater({ pore_grids: [bad] }), 'editor.pore_grid').map((i) => i.path)).toEqual(['/water/pore_grids/0/quantity', '/water/pore_grids/0/interpolation']);
  });

  it('un material con una grilla inexistente es un error en /materials/<i>/pore_grid', () => {
    const doc = withWater({ pore_grids: [grid()] }, [mat('m1', { pore_grid: 'g1' }), mat('m2', { pore_grid: 'nada' })]);
    expect(issues(doc, 'editor.out_of_range').map((i) => i.path)).toEqual(['/materials/1/pore_grid']);
  });
});

describe('γw imperial con agua con nombre', () => {
  it('un γw en kN/m³ en un modelo imperial con líneas con nombre es el mismo error de unidades', () => {
    const doc = { ...withWater({ unit_weight: 9.81, piezometrics: [{ id: 'a', line: [[0, 1], [10, 2]] }] }), units: 'imperial' };
    expect(issues(doc, 'editor.water_unit_weight').map((i) => i.path)).toEqual(['/water/unit_weight']);
  });
});
