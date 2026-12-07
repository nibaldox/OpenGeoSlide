// AG WEB-agua (F10.2, F10.4, F10.10): comandos `water/piezometric/*` y `water/poreGrid/*` del reductor.
// Regla de referencias rotas (precedente: `material/remove` se bloquea si una región lo usa): renombrar actualiza en cascada las referencias,
// borrar una línea o una grilla en uso se rechaza (el comando es inválido y el documento no cambia).
import { describe, expect, it } from 'vitest';
import type { PoreGrid } from '../../engine/types';
import type { EditorCommand } from '../types';
import { applyCommand, isSelectionValid, reduce } from './reducer';
import { createEditorStore } from './store';
import { baseDoc, mat } from './testFixtures';

const L1 = [[0, 4], [20, 3]] as [number, number][];
const grid = (id = 'g1', extra: Partial<PoreGrid> = {}): PoreGrid => ({
  id,
  quantity: 'total_head',
  points: [[0, 0, 5], [10, 0, 4], [5, 8, 3]],
  interpolation: 'tin',
  ...extra,
});
const add = (id: string, line = L1): EditorCommand => ({ type: 'water/piezometric/add', id, line });

describe('water/piezometric/add', () => {
  it('agrega la línea al final, sube la versión a 0.10 y no toca la línea por defecto', () => {
    const doc = baseDoc();
    const next = applyCommand(doc, add('colgado'));
    expect(next?.water?.piezometrics).toEqual([{ id: 'colgado', line: L1 }]);
    expect(next?.water?.piezometric_line).toEqual(doc.water?.piezometric_line);
    expect(next?.version).toBe('0.10');
    const two = applyCommand(next!, add('otra'));
    expect(two?.water?.piezometrics?.map((p) => p.id)).toEqual(['colgado', 'otra']);
  });

  it('copia los puntos (el comando no comparte referencias con el documento)', () => {
    const line: [number, number][] = [[0, 4], [20, 3]];
    const next = applyCommand(baseDoc(), add('a', line));
    line[0]![1] = 99;
    expect(next?.water?.piezometrics?.[0]?.line[0]).toEqual([0, 4]);
  });

  it('rechaza id vacío, "dry" o repetido, y líneas inválidas', () => {
    const doc = applyCommand(baseDoc(), add('a'))!;
    expect(applyCommand(doc, add(''))).toBeNull();
    expect(applyCommand(doc, add('   '))).toBeNull();
    expect(applyCommand(doc, add('dry'))).toBeNull();
    expect(applyCommand(doc, add('a'))).toBeNull();
    expect(applyCommand(doc, add('b', [[0, 1]]))).toBeNull();
    expect(applyCommand(doc, add('b', [[5, 1], [5, 2]]))).toBeNull();
    expect(applyCommand(doc, add('b', [[5, 1], [4, 2]]))).toBeNull();
    expect(applyCommand(doc, add('b', [[0, 1], [Number.NaN, 2]]))).toBeNull();
  });
});

describe('water/piezometric/setLine', () => {
  it('reemplaza la línea de un id y rechaza un id inexistente o una línea inválida', () => {
    const doc = applyCommand(baseDoc(), add('a'))!;
    const next = applyCommand(doc, { type: 'water/piezometric/setLine', id: 'a', line: [[0, 1], [10, 2], [20, 3]] });
    expect(next?.water?.piezometrics).toEqual([{ id: 'a', line: [[0, 1], [10, 2], [20, 3]] }]);
    expect(applyCommand(doc, { type: 'water/piezometric/setLine', id: 'zz', line: L1 })).toBeNull();
    expect(applyCommand(doc, { type: 'water/piezometric/setLine', id: 'a', line: [[3, 1], [3, 2]] })).toBeNull();
  });
});

describe('water/piezometric/rename', () => {
  const withUse = () => {
    let doc = applyCommand(baseDoc(), add('a'))!;
    doc = applyCommand(doc, add('b'))!;
    return { ...doc, materials: [mat('m1', { piezometric: 'a' }), mat('m2', { piezometric: 'dry' })] };
  };

  it('cambia el id y actualiza en cascada los materiales que la usan (no los demás)', () => {
    const next = applyCommand(withUse(), { type: 'water/piezometric/rename', id: 'a', to: 'napa' });
    expect(next?.water?.piezometrics?.map((p) => p.id)).toEqual(['napa', 'b']);
    expect(next?.materials.map((m) => m.piezometric)).toEqual(['napa', 'dry']);
  });

  it('actualiza también el objetivo piezometric_shift de las variables probabilísticas', () => {
    const doc = withUse();
    const probabilistic = {
      variables: [
        { id: 'v1', distribution: { type: 'normal', mean: 0, std: 1 }, target: { water: 'piezometric_shift', piezometric: 'a' } },
        { id: 'v2', distribution: { type: 'normal', mean: 0, std: 1 }, target: { water: 'piezometric_shift' } },
      ],
    };
    const withProb = { ...doc, analysis: { ...doc.analysis, probabilistic } } as unknown as typeof doc;
    const next = applyCommand(withProb, { type: 'water/piezometric/rename', id: 'a', to: 'napa' });
    const vars = (next?.analysis as unknown as { probabilistic: typeof probabilistic }).probabilistic.variables;
    expect(vars[0]!.target).toEqual({ water: 'piezometric_shift', piezometric: 'napa' });
    expect(vars[1]!.target).toEqual({ water: 'piezometric_shift' });
  });

  it('rechaza un id vacío, "dry", repetido o inexistente; renombrar a sí mismo no cambia nada', () => {
    const doc = withUse();
    for (const to of ['', ' ', 'dry', 'b']) expect(applyCommand(doc, { type: 'water/piezometric/rename', id: 'a', to }), to).toBeNull();
    expect(applyCommand(doc, { type: 'water/piezometric/rename', id: 'zz', to: 'x' })).toBeNull();
    expect(applyCommand(doc, { type: 'water/piezometric/rename', id: 'a', to: 'a' })).toBe(doc);
  });
});

describe('water/piezometric/remove', () => {
  it('borra una línea sin uso; al borrar la última quita la clave water.piezometrics', () => {
    const doc = applyCommand(applyCommand(baseDoc(), add('a'))!, add('b'))!;
    const one = applyCommand(doc, { type: 'water/piezometric/remove', id: 'a' });
    expect(one?.water?.piezometrics?.map((p) => p.id)).toEqual(['b']);
    const none = applyCommand(one!, { type: 'water/piezometric/remove', id: 'b' });
    expect(none?.water).toBeDefined();
    expect('piezometrics' in (none?.water ?? {})).toBe(false);
  });

  it('se bloquea si un material la usa o una variable probabilística la desplaza', () => {
    const doc = applyCommand(baseDoc(), add('a'))!;
    const used = { ...doc, materials: [mat('m1', { piezometric: 'a' }), mat('m2')] };
    expect(applyCommand(used, { type: 'water/piezometric/remove', id: 'a' })).toBeNull();
    const prob = { ...doc, analysis: { ...doc.analysis, probabilistic: { variables: [{ id: 'v', distribution: { type: 'normal', mean: 0, std: 1 }, target: { water: 'piezometric_shift', piezometric: 'a' } }] } } } as unknown as typeof doc;
    expect(applyCommand(prob, { type: 'water/piezometric/remove', id: 'a' })).toBeNull();
    expect(applyCommand(doc, { type: 'water/piezometric/remove', id: 'zz' })).toBeNull();
  });
});

describe('water/poreGrid/upsert y remove', () => {
  const up = (g: PoreGrid, index: number | null = null): EditorCommand => ({ type: 'water/poreGrid/upsert', index, grid: g });

  it('agrega con index null (sube la versión a 0.10) y reemplaza con un índice', () => {
    const next = applyCommand(baseDoc(), up(grid()));
    expect(next?.water?.pore_grids).toEqual([grid()]);
    expect(next?.version).toBe('0.10');
    const two = applyCommand(next!, up(grid('g2')))!;
    const edited = applyCommand(two, up(grid('g1', { quantity: 'pore_pressure' }), 0));
    expect(edited?.water?.pore_grids?.map((g) => [g.id, g.quantity])).toEqual([['g1', 'pore_pressure'], ['g2', 'total_head']]);
  });

  it('rechaza id vacío o repetido, índice fuera de rango y puntos que no cumplen F10.4', () => {
    const doc = applyCommand(baseDoc(), up(grid()))!;
    expect(applyCommand(doc, up(grid('')))).toBeNull();
    expect(applyCommand(doc, up(grid('g1')))).toBeNull(); // repetido (index null)
    expect(applyCommand(doc, up(grid('g2'), 5))).toBeNull();
    expect(applyCommand(doc, up(grid('g2', { points: [[0, 0, 1], [1, 1, 1]] })))).toBeNull(); // < 3
    expect(applyCommand(doc, up(grid('g2', { points: [[0, 0, 1], [1, 1, 1], [2, 2, 1]] })))).toBeNull(); // colineales
    expect(applyCommand(doc, up(grid('g2', { points: [[0, 0, 1], [0, 0, 2], [2, 2, 1]] })))).toBeNull(); // duplicado
    expect(applyCommand(doc, up(grid('g2', { points: [[0, 0, 1], [1, 0, Number.NaN], [2, 2, 1]] })))).toBeNull(); // no finito
    expect(applyCommand(doc, up(grid('g2', { outside: 'extrapolate' })))).toBeNull(); // tin no extrapola
    expect(applyCommand(doc, up(grid('g2', { interpolation: 'tps', outside: 'extrapolate' })))).not.toBeNull();
  });

  it('cambiar el id de una grilla en uso actualiza en cascada el material', () => {
    const doc = applyCommand(baseDoc(), up(grid()))!;
    const used = { ...doc, materials: [mat('m1', { pore_grid: 'g1' }), mat('m2')] };
    const next = applyCommand(used, up(grid('malla'), 0));
    expect(next?.water?.pore_grids?.[0]?.id).toBe('malla');
    expect(next?.materials.map((m) => m.pore_grid)).toEqual(['malla', undefined]);
  });

  it('remove: borra la grilla sin uso, quita la clave al quedar vacía y se bloquea si un material la usa', () => {
    const doc = applyCommand(baseDoc(), up(grid()))!;
    const none = applyCommand(doc, { type: 'water/poreGrid/remove', id: 'g1' });
    expect('pore_grids' in (none?.water ?? {})).toBe(false);
    const used = { ...doc, materials: [mat('m1', { pore_grid: 'g1' }), mat('m2')] };
    expect(applyCommand(used, { type: 'water/poreGrid/remove', id: 'g1' })).toBeNull();
    expect(applyCommand(doc, { type: 'water/poreGrid/remove', id: 'zz' })).toBeNull();
  });
});

describe('selección con agua con nombre', () => {
  it('named_piezo_point y pore_grid son válidas solo si existen; rename la sigue y remove la deja en none', () => {
    const doc = applyCommand(applyCommand(baseDoc(), add('a'))!, { type: 'water/poreGrid/upsert', index: null, grid: grid() })!;
    expect(isSelectionValid({ kind: 'named_piezo_point', id: 'a', index: 1 }, doc)).toBe(true);
    expect(isSelectionValid({ kind: 'named_piezo_point', id: 'a', index: 2 }, doc)).toBe(false);
    expect(isSelectionValid({ kind: 'named_piezo_point', id: 'x', index: 0 }, doc)).toBe(false);
    expect(isSelectionValid({ kind: 'pore_grid', id: 'g1' }, doc)).toBe(true);
    expect(isSelectionValid({ kind: 'pore_grid', id: 'x' }, doc)).toBe(false);

    const store = createEditorStore(doc);
    store.dispatch({ type: 'ui/select', selection: { kind: 'named_piezo_point', id: 'a', index: 1 } });
    store.dispatch({ type: 'water/piezometric/rename', id: 'a', to: 'b' });
    expect(store.getState().ui.selection).toEqual({ kind: 'named_piezo_point', id: 'b', index: 1 });
    store.dispatch({ type: 'ui/select', selection: { kind: 'pore_grid', id: 'g1' } });
    store.dispatch({ type: 'water/poreGrid/upsert', index: 0, grid: grid('g9') });
    expect(store.getState().ui.selection).toEqual({ kind: 'pore_grid', id: 'g9' });
    store.dispatch({ type: 'water/poreGrid/remove', id: 'g9' });
    expect(store.getState().ui.selection).toEqual({ kind: 'none' });
  });

  it('deshacer devuelve el documento anterior en un solo paso (renombrar con cascada)', () => {
    const doc0 = applyCommand(baseDoc(), add('a'))!;
    const doc = { ...doc0, materials: [mat('m1', { piezometric: 'a' }), mat('m2')] };
    const store = createEditorStore(doc);
    store.dispatch({ type: 'water/piezometric/rename', id: 'a', to: 'b' });
    expect(store.getState().doc.materials[0]?.piezometric).toBe('b');
    store.undo();
    expect(store.getState().doc).toEqual(doc);
    expect(reduce(store.getState(), { type: 'water/piezometric/remove', id: 'a' })).toBe(store.getState());
  });
});
