// AG WEB-agua (F10.10): ida y vuelta de un .ogs.json v0.10 con piezométricas con nombre y grillas de presiones: abrirlo, editarlo con los
// comandos del editor (los del panel de agua y del lienzo) y guardarlo conserva todo, con el orden de claves del motor.
import { describe, expect, it } from 'vitest';
import { createEditorStore } from '../editor/state';
import { convertDocUnits } from '../editor/state/units';
import type { ModelDoc } from '../editor/types';
import { minimalVersion, openOgsJson, saveOgsJson } from './ogsJson';

type Json = Record<string, unknown>;

const FILE: Json = {
  format: 'opengeoslide',
  version: '0.10',
  meta: { id: 'agua', title: 'Agua con nombre' },
  units: 'SI',
  materials: [
    { id: 'a', name: 'Relleno', model: 'mohr_coulomb', unit_weight: 20, cohesion: 5, friction_angle: 30, piezometric: 'colgada' },
    { id: 'b', name: 'Base', model: 'mohr_coulomb', unit_weight: 22, cohesion: 8, friction_angle: 32, pore_grid: 'malla' },
  ],
  regions: [
    { material: 'a', polygon: [[0, 10], [0, 20], [30, 20], [50, 10]] },
    { material: 'b', polygon: [[0, 0], [0, 10], [50, 10], [50, 0]] },
  ],
  water: {
    unit_weight: 9.81,
    piezometric_line: [[0, 6], [50, 6]],
    piezometrics: [
      { id: 'colgada', line: [[0, 14], [25, 13], [50, 10]] },
      { id: 'otra', line: [[0, 8], [50, 7]] },
    ],
    pore_grids: [
      { id: 'malla', quantity: 'total_head', points: [[0, 0, 12], [50, 0, 9], [25, 10, 11], [0, 10, 13]], interpolation: 'tin' },
      { id: 'tps', quantity: 'pore_pressure', points: [[0, 0, 100], [50, 0, 80], [25, 10, 60], [0, 10, 70]], interpolation: 'tps', outside: 'extrapolate' },
    ],
  },
  slope: { direction: 'auto' },
  analysis: { methods: ['bishop'], slices: 25, surface: { type: 'circle', xc: 22, yc: 30, r: 22 } },
};

const open = (m: unknown): ModelDoc => {
  const r = openOgsJson(JSON.stringify(m));
  expect(r.issues.filter((i) => i.severity === 'error'), 'el archivo debe abrirse').toEqual([]);
  return r.doc as ModelDoc;
};
const saved = (doc: ModelDoc): Json => JSON.parse(saveOgsJson(doc)) as Json;
const clone = <T,>(v: T): T => structuredClone(v);

describe('ida y vuelta del agua con nombre', () => {
  it('abrir y guardar sin editar conserva el archivo, con la versión 0.10 y las claves en orden', () => {
    const out = saved(open(FILE));
    expect(out.version).toBe('0.10');
    expect(out.water).toEqual(FILE.water);
    expect(Object.keys(out.water as Json)).toEqual(['unit_weight', 'piezometric_line', 'piezometrics', 'pore_grids']);
    expect(Object.keys((out.water as { pore_grids: Json[] }).pore_grids[1]!)).toEqual(['id', 'quantity', 'points', 'interpolation', 'outside']);
    expect(out.materials).toEqual(FILE.materials);
    // El guardado es idempotente byte a byte.
    expect(saveOgsJson(open(out))).toBe(saveOgsJson(open(FILE)));
  });

  it('editar con los comandos del panel (renombrar, agregar punto, reemplazar grilla) y guardar conserva todo lo demás', () => {
    const store = createEditorStore(open(FILE));
    store.dispatch({ type: 'water/piezometric/rename', id: 'colgada', to: 'napa' });
    store.dispatch({ type: 'water/piezometric/setLine', id: 'otra', line: [[0, 8], [20, 7.5], [50, 7]] });
    store.dispatch({ type: 'water/piezometric/add', id: 'nueva', line: [[0, 3], [50, 3]] });
    store.dispatch({ type: 'water/poreGrid/upsert', index: 0, grid: { id: 'malla', quantity: 'pressure_head', points: [[0, 0, 12], [50, 0, 9], [25, 10, 11]], interpolation: 'tin' } });
    const out = saved(store.getState().doc);
    const water = out.water as { piezometrics: Json[]; pore_grids: Json[]; piezometric_line: unknown };
    expect(water.piezometric_line).toEqual([[0, 6], [50, 6]]);
    expect(water.piezometrics).toEqual([
      { id: 'napa', line: [[0, 14], [25, 13], [50, 10]] },
      { id: 'otra', line: [[0, 8], [20, 7.5], [50, 7]] },
      { id: 'nueva', line: [[0, 3], [50, 3]] },
    ]);
    expect(water.pore_grids[0]).toEqual({ id: 'malla', quantity: 'pressure_head', points: [[0, 0, 12], [50, 0, 9], [25, 10, 11]], interpolation: 'tin' });
    expect(water.pore_grids[1]).toEqual((FILE.water as { pore_grids: Json[] }).pore_grids[1]);
    // La cascada del renombrado llegó al material, y el archivo guardado se vuelve a abrir igual.
    expect((out.materials as Json[])[0]!.piezometric).toBe('napa');
    expect(saveOgsJson(open(out))).toBe(saveOgsJson(store.getState().doc));
  });

  it('borrar la última línea y la última grilla (sin uso) quita las claves y el archivo sigue siendo válido', () => {
    const f = clone(FILE) as Json;
    (f.materials as Json[]).forEach((m) => {
      delete m.piezometric;
      delete m.pore_grid;
    });
    const store = createEditorStore(open(f));
    for (const id of ['colgada', 'otra']) store.dispatch({ type: 'water/piezometric/remove', id });
    for (const id of ['malla', 'tps']) store.dispatch({ type: 'water/poreGrid/remove', id });
    const out = saved(store.getState().doc);
    expect(Object.keys(out.water as Json)).toEqual(['unit_weight', 'piezometric_line']);
    // Sin campos 0.10 el modelo guardado baja a la versión mínima que exige su contenido.
    expect(minimalVersion(out)).not.toBe('0.10');
    expect(open(out).water).toEqual({ unit_weight: 9.81, piezometric_line: [[0, 6], [50, 6]] });
  });

  it('un archivo 0.9 al que el editor agrega una línea con nombre se guarda como 0.10', () => {
    const f = clone(FILE) as Json;
    f.version = '0.9';
    delete (f.water as Json).piezometrics;
    delete (f.water as Json).pore_grids;
    (f.materials as Json[]).forEach((m) => {
      delete m.piezometric;
      delete m.pore_grid;
    });
    const store = createEditorStore(open(f));
    store.dispatch({ type: 'water/piezometric/add', id: 'a', line: [[0, 3], [50, 3]] });
    expect(saved(store.getState().doc).version).toBe('0.10');
  });

  it('la conversión a imperial y de vuelta conserva el agua con nombre y se guarda igual', () => {
    const back = convertDocUnits(convertDocUnits(open(FILE), 'imperial'), 'SI');
    const w = saved(back).water as { piezometrics: { id: string; line: number[][] }[]; pore_grids: { points: number[][] }[] };
    expect(w.piezometrics.map((p) => p.id)).toEqual(['colgada', 'otra']);
    expect(w.piezometrics[0]!.line[1]![0]).toBeCloseTo(25, 9);
    expect(w.pore_grids[1]!.points[2]![2]).toBeCloseTo(60, 9);
  });
});
