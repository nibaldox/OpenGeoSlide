// Validación local y reductor para los materiales y las cargas de la v0.10 (pista WEB-mat): la puerta de la versión, las rutas de cada incidencia, el
// listado completo (el motor se detiene en el primero; el editor dice todos), `null` como ausente y lo que el almacén acepta o rechaza por su forma.
// La paridad con el motor, caso por caso, está en `parity.ag.test.ts`.
import { describe, expect, it } from 'vitest';
import type { Load, Material } from '../../engine/types';
import { makeDoc } from '../canvas/fakeStore';
import type { ModelDoc } from '../types';
import { createEditorStore } from './index';
import { validateLocal } from './validateLocal';

const base = (patch: Partial<ModelDoc> = {}): ModelDoc => ({ ...structuredClone(makeDoc()), version: '0.10', ...patch });
const withMaterial = (m: Partial<Material>, patch: Partial<ModelDoc> = {}): ModelDoc => {
  const d = base(patch);
  d.materials = [{ ...(d.materials[0] as Material), ...m }, d.materials[1] as Material];
  return d;
};
const errors = (d: ModelDoc) => validateLocal(d).filter((i) => i.severity === 'error');
const texts = (d: ModelDoc): string[] => errors(d).map((i) => i.text);

describe('un modelo sin campos de la v0.10 no gana ninguna incidencia', () => {
  it('ni declarado 0.10 ni con `null` en cada campo nuevo', () => {
    expect(errors(base())).toEqual([]);
    const nulls = withMaterial({ piezometric: null, pore_grid: null, hu: null, bbar: null, bbar_fill: null, drawdown: null });
    expect(errors(nulls)).toEqual([]);
    const loads = base({ loads: [{ type: 'udl', id: 'u1', x1: 5, x2: 10, q: 10, excess_pore_pressure: null }] });
    expect(errors(loads)).toEqual([]);
  });

  it('los valores neutros válidos no son error: hu 1, bbar 0, bbar_fill false, excess false', () => {
    const d = withMaterial({ hu: 1, bbar: 0, bbar_fill: false }, { loads: [{ type: 'udl', id: 'u1', x1: 5, x2: 10, q: 10, excess_pore_pressure: false }] });
    expect(errors(d)).toEqual([]);
  });
});

describe('la puerta de la versión sigue siendo la primera', () => {
  it('un campo de la v0.10 con version 0.9 dice «requiere version "0.10"» antes que cualquier regla del material', () => {
    const d = withMaterial({ piezometric: 'dry', hu: 7 }, { version: '0.9' });
    expect(texts(d)[0]).toBe('materials[0].piezometric requiere version "0.10"');
  });
});

describe('rutas: cada incidencia apunta al campo que la causa (los controles del panel las usan para llevar el foco)', () => {
  const path = (d: ModelDoc): string | null => errors(d)[0]?.path ?? null;

  it('piezometric, pore_grid, hu y bbar', () => {
    expect(path(withMaterial({ piezometric: 'x' }))).toBe('/materials/0/piezometric');
    expect(path(withMaterial({ pore_grid: 'x' }))).toBe('/materials/0/pore_grid');
    expect(path(withMaterial({ hu: 3 }))).toBe('/materials/0/hu');
    expect(path(withMaterial({ bbar: 3 }))).toBe('/materials/0/bbar');
    expect(path(withMaterial({ piezometric: 'dry', ru: 0.1 }))).toBe('/materials/0/piezometric');
    expect(path(withMaterial({ drawdown: { c_r: 1, phi_r: 1 } }))).toBe('/materials/0/drawdown');
  });

  it('la envolvente R: c_r y phi_r', () => {
    const rapid = { rapid_drawdown: { method: 'duncan_3_stage' as const, piezometric_line_before: [[0, 9], [60, 9]] as [number, number][] } };
    const d = (drawdown: { c_r: number; phi_r: number }): ModelDoc => ({ ...withMaterial({ drawdown }), analysis: { ...base().analysis, ...rapid } });
    expect(path(d({ c_r: -1, phi_r: 10 }))).toBe('/materials/0/drawdown/c_r');
    expect(path(d({ c_r: 1, phi_r: 95 }))).toBe('/materials/0/drawdown/phi_r');
  });

  it('el exceso de una carga: la ruta lleva el índice de la carga', () => {
    const loads: Load[] = [
      { type: 'udl', id: 'u1', x1: 5, x2: 10, q: 10 },
      { type: 'line', id: 'l1', x: 8, p: 10, angle: 0, excess_pore_pressure: true } as unknown as Load,
    ];
    const issue = errors(base({ loads }))[0]!;
    expect(issue.path).toBe('/loads/1/excess_pore_pressure');
    expect(issue.text).toBe('loads[1].excess_pore_pressure solo se admite en una carga distribuida (udl)');
  });
});

describe('el editor dice todos los errores, en el orden del motor', () => {
  it('dos materiales con problemas distintos dan los dos, el del primer material primero', () => {
    const d = base();
    d.materials = [
      { ...(d.materials[0] as Material), hu: 5 },
      { ...(d.materials[1] as Material), bbar: 5 },
    ];
    expect(texts(d)).toEqual(["el hu del material 'm1' debe estar en [0, 1] o ser \"auto\", no 5", "el bbar del material 'm2' debe estar en [0, 1], no 5"]);
  });

  it('un hu con ru da el rango y después la exclusión, ambos', () => {
    expect(texts(withMaterial({ hu: 5, ru: 0.1 }))).toEqual([
      "el hu del material 'm1' debe estar en [0, 1] o ser \"auto\", no 5",
      "el material 'm1' tiene hu y ru: hu solo se usa con una línea piezométrica",
    ]);
  });
});

describe('un id de piezométrica o de grilla se busca en el modelo', () => {
  it('con la línea y la grilla en el modelo, el material que las usa es válido', () => {
    const water = {
      unit_weight: 9.81,
      piezometrics: [{ id: 'alto', line: [[0, 9], [60, 9]] as [number, number][] }],
      pore_grids: [{ id: 'g1', quantity: 'total_head' as const, interpolation: 'tin' as const, points: [[0, 0, 5], [60, 0, 5], [0, 20, 5]] as [number, number, number][] }],
    };
    expect(errors(withMaterial({ piezometric: 'alto' }, { water }))).toEqual([]);
    expect(errors(withMaterial({ pore_grid: 'g1' }, { water }))).toEqual([]);
    // Una sola incidencia por referencia rota, la del motor (`pore::validate`); la pista del panel de agua va en su `detail` (PUL-1, W-07).
    const missing = errors(withMaterial({ piezometric: 'bajo' }, { water }));
    expect(missing.map((i) => i.text)).toEqual(["el material 'm1' usa la piezométrica 'bajo', que no existe en water.piezometrics"]);
    expect(missing.map((i) => i.code)).toEqual(['editor.out_of_range']);
    expect(missing[0]!.detail).toBe('Elija otra fuente o créela en el panel de agua.');
    const noGrid = errors(withMaterial({ pore_grid: 'nada' }, { water }));
    expect(noGrid.map((i) => [i.code, i.path])).toEqual([['editor.out_of_range', '/materials/0/pore_grid']]);
    expect(noGrid[0]!.detail).toBe('Elija otra fuente o impórtela en el panel de agua.');
  });

  it('`dry` no necesita ninguna línea', () => {
    expect(errors(withMaterial({ piezometric: 'dry' }))).toEqual([]);
  });
});

describe('el almacén acepta lo que el panel escribe y sube la versión (F10.1)', () => {
  it('material/upsert con un campo de la v0.10 sube la versión a 0.10', () => {
    const store = createEditorStore({ ...structuredClone(makeDoc()), version: '0.8' });
    const m = store.getState().doc.materials[0] as Material;
    store.dispatch({ type: 'material/upsert', material: { ...m, piezometric: 'dry' } });
    expect(store.getState().doc.version).toBe('0.10');
    expect((store.getState().doc.materials[0] as Material).piezometric).toBe('dry');
  });

  it('cada campo de la v0.10 de un material pasa la guarda de forma; uno con la forma rota no', () => {
    const store = createEditorStore(structuredClone(makeDoc()));
    const m = store.getState().doc.materials[0] as Material;
    const accepted: Partial<Material>[] = [{ piezometric: 'a' }, { pore_grid: 'g' }, { hu: 0.5 }, { hu: 'auto' }, { bbar: 0.2 }, { bbar_fill: true }, { drawdown: { c_r: 1, phi_r: 2 } }];
    for (const patch of accepted) {
      store.dispatch({ type: 'material/upsert', material: { ...m, ...patch } });
      expect(store.getState().doc.materials[0], JSON.stringify(patch)).toMatchObject(patch);
    }
    const before = store.getState().doc;
    const rejected = [{ piezometric: 3 }, { pore_grid: {} }, { hu: 'mucho' }, { hu: Number.NaN }, { bbar: 'x' }, { bbar_fill: 'si' }, { drawdown: { c_r: 'x', phi_r: 1 } }, { drawdown: 5 }];
    for (const patch of rejected) {
      store.dispatch({ type: 'material/upsert', material: { ...m, ...patch } as unknown as Material });
      expect(store.getState().doc, JSON.stringify(patch)).toBe(before);
    }
  });

  it('load/upsert de una udl con exceso sube la versión; un exceso que no es booleano se rechaza', () => {
    const store = createEditorStore({ ...structuredClone(makeDoc()), version: '0.2' });
    store.dispatch({ type: 'load/upsert', index: null, load: { type: 'udl', id: 'u1', x1: 5, x2: 10, q: 10, excess_pore_pressure: true } });
    expect(store.getState().doc.version).toBe('0.10');
    expect(store.getState().doc.loads?.[0]).toMatchObject({ excess_pore_pressure: true });
    const before = store.getState().doc;
    store.dispatch({ type: 'load/upsert', index: 0, load: { type: 'udl', id: 'u1', x1: 5, x2: 10, q: 10, excess_pore_pressure: 'sí' } as unknown as Load });
    expect(store.getState().doc).toBe(before);
  });
});
