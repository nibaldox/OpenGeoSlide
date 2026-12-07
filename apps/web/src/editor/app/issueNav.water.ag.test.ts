// AG WEB-agua: las incidencias locales del agua con nombre (`validateLocal`) llevan al control del panel de agua y seleccionan el elemento.
import { describe, expect, it } from 'vitest';
import type { PoreGrid } from '../../engine/types';
import { selectionForPath } from '../panels/forms';
import type { ModelDoc } from '../types';
import { newDoc } from './docTemplates';
import { issueTarget } from './issueNav';

const grid = (id: string, n = 3): PoreGrid => ({ id, quantity: 'total_head', interpolation: 'tin', points: Array.from({ length: n }, (_, i) => [i, (i * i) % 7, 1] as [number, number, number]) });
function doc(): ModelDoc {
  return {
    ...newDoc(),
    version: '0.10',
    water: { piezometrics: [{ id: 'a', line: [[0, 1], [5, 2], [9, 3]] }], pore_grids: [grid('g1'), grid('big', 60)] },
  } as ModelDoc;
}

describe('issueTarget del agua con nombre', () => {
  it('piezométrica: el id y cada punto', () => {
    expect(issueTarget('/water/piezometrics/0/id', doc())).toMatchObject({ tab: 'water', fieldPath: '/water/piezometrics/0/id' });
    expect(issueTarget('/water/piezometrics/0/line/2', doc())).toMatchObject({ tab: 'water', fieldPath: '/water/piezometrics/0/line/2/x', selection: { kind: 'named_piezo_point', id: 'a', index: 2 } });
    expect(issueTarget('/water/piezometrics/0/line/1/y', doc())).toMatchObject({ fieldPath: '/water/piezometrics/0/line/1/x' });
    expect(issueTarget('/water/piezometrics/0/line', doc())).toMatchObject({ fieldPath: '/water/piezometrics/0/line/0/x', selection: { kind: 'named_piezo_point', id: 'a', index: 0 } });
    expect(issueTarget('/water/piezometrics/5/id', doc())).toBeNull();
  });
  it('grilla: id, cantidad, interpolación, outside y puntos, y selecciona la grilla', () => {
    for (const f of ['id', 'quantity', 'interpolation', 'outside']) {
      expect(issueTarget(`/water/pore_grids/0/${f}`, doc())).toMatchObject({ tab: 'water', fieldPath: `/water/pore_grids/0/${f}`, selection: { kind: 'pore_grid', id: 'g1' } });
    }
    expect(issueTarget('/water/pore_grids/0/points', doc())).toMatchObject({ fieldPath: '/water/pore_grids/0/points/0/x' });
    // Con más de 50 puntos la tabla no se edita en el panel: el destino es el id de la grilla.
    expect(issueTarget('/water/pore_grids/1/points', doc())).toMatchObject({ fieldPath: '/water/pore_grids/1/id' });
    expect(issueTarget('/water/pore_grids/9/id', doc())).toBeNull();
  });
  it('selectionForPath con los punteros del agua con nombre', () => {
    expect(selectionForPath('/water/piezometrics/0/line/1', doc())).toEqual({ kind: 'named_piezo_point', id: 'a', index: 1 });
    expect(selectionForPath('/water/pore_grids/1/points', doc())).toEqual({ kind: 'pore_grid', id: 'big' });
    expect(selectionForPath('/water/pore_grids/7', doc())).toEqual({ kind: 'none' });
  });
});
