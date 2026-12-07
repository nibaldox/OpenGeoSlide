// WEB-integ · tarea 4 (F10.9): el objetivo `piezometric_shift` con una línea con nombre, en el formulario del panel «Probabilidad» (lógica pura).
//  - la variable guarda `target.piezometric` solo si se eligió una línea; sin elección, el target es el de la v0.9 (la línea por defecto);
//  - el selector se llena con `water.piezometrics` y deshabilita la línea que ya usa otra variable;
//  - `hu`, `bbar` y las grillas no son campos aleatorios: no hay opción para ellos.
import { describe, expect, it } from 'vitest';
import type { ProbVariable, ProbabilisticSpec } from '../../engine/types';
import { makeDoc } from '../canvas/fakeStore';
import type { ModelDoc } from '../types';
import {
  addVariable,
  kindOptions,
  newVariable,
  nextFreeTarget,
  paramOptions,
  retarget,
  suggestVariableId,
  targetOfForm,
  usedTargets,
  variableFromForm,
  variableToForm,
  waterLineOptions,
} from './probabilityForm';

const ALTO = { id: 'alto', line: [[0, 8], [20, 8]] as [number, number][] };
const BAJO = { id: 'bajo', line: [[0, 2], [20, 2]] as [number, number][] };

/** Modelo v0.10 con la línea por defecto y dos líneas con nombre. */
const doc = (mutate: (d: ModelDoc) => void = () => undefined): ModelDoc => {
  const d = structuredClone(makeDoc()) as unknown as ModelDoc;
  d.version = '0.10';
  d.water = { ...d.water, unit_weight: 9.81, piezometric_line: d.water?.piezometric_line ?? [[0, 5], [20, 5]], piezometrics: [ALTO, BAJO] };
  mutate(d);
  return d;
};
const NAPA: ProbVariable = { id: 'napa', target: { water: 'piezometric_shift' }, dist: 'normal', sd: 0.5 };
const NAPA_ALTO: ProbVariable = { id: 'napa_alto', target: { water: 'piezometric_shift', piezometric: 'alto' }, dist: 'normal', sd: 0.5 };
const spec = (...variables: ProbVariable[]): ProbabilisticSpec => ({ variables, reliability: { method: 'monte_carlo', samples: 100, seed: 0 } });

describe('variables sobre una línea con nombre: formulario ⇄ documento', () => {
  it('ida y vuelta: el id de la línea va y vuelve en el target', () => {
    const f = variableToForm(NAPA_ALTO);
    expect(f).toMatchObject({ id: 'napa_alto', kind: 'water', piezometric: 'alto' });
    expect(variableFromForm(f)).toEqual({ ok: true, value: { id: 'napa_alto', target: { water: 'piezometric_shift', piezometric: 'alto' }, dist: 'normal', sd: 0.5 } });
  });

  it('sin línea elegida el target es el de la v0.9, sin la clave piezometric', () => {
    const f = variableToForm(NAPA);
    expect(f.piezometric ?? '').toBe('');
    expect(targetOfForm(f)).toEqual({ water: 'piezometric_shift' });
    expect(Object.keys(targetOfForm(f))).toEqual(['water']);
    const withNull = variableToForm({ ...NAPA, target: { water: 'piezometric_shift', piezometric: null } });
    expect(Object.keys(targetOfForm(withNull))).toEqual(['water']);
  });

  it('`piezometric` solo viaja con el tipo «línea piezométrica»', () => {
    expect(targetOfForm({ kind: 'seismic', material: '', param: '', piezometric: 'alto' })).toEqual({ seismic: 'kh' });
    expect(targetOfForm({ kind: 'material', material: 'm1', param: 'cohesion', piezometric: 'alto' })).toEqual({ material: 'm1', param: 'cohesion' });
  });

  it('retarget da la misma desviación sugerida con y sin línea con nombre (el desplazamiento es una longitud)', () => {
    const d = doc();
    const a = retarget({ ...variableToForm(NAPA), sd: '' }, d);
    const b = retarget({ ...variableToForm(NAPA_ALTO), sd: '' }, d);
    expect(b.sd).toBe(a.sd);
  });
});

describe('selector de línea', () => {
  it('se llena con la línea por defecto y con water.piezometrics, en ese orden', () => {
    const opts = waterLineOptions(doc(), spec(), 0);
    expect(opts.map((o) => [o.value, o.disabled])).toEqual([['', false], ['alto', false], ['bajo', false]]);
    expect(opts[0]?.label).toMatch(/por defecto/i);
    expect(opts[1]?.label).toContain('alto');
  });

  it('deshabilita la línea que ya usa otra variable, y la de la propia variable no', () => {
    const s = spec(NAPA, NAPA_ALTO);
    expect(waterLineOptions(doc(), s, 2).map((o) => [o.value, o.disabled])).toEqual([['', true], ['alto', true], ['bajo', false]]);
    expect(waterLineOptions(doc(), s, 1).map((o) => [o.value, o.disabled])).toEqual([['', true], ['alto', false], ['bajo', false]]);
    expect(waterLineOptions(doc(), s, 2).find((o) => o.disabled)?.reason).toMatch(/ya hay una variable/i);
  });

  it('sin línea por defecto, «por defecto» no se ofrece y se ofrecen las líneas con nombre', () => {
    const d = doc((x) => delete x.water!.piezometric_line);
    const opts = waterLineOptions(d, spec(), 0);
    expect(opts.find((o) => o.value === '')?.disabled).toBe(true);
    expect(opts.filter((o) => !o.disabled).map((o) => o.value)).toEqual(['alto', 'bajo']);
  });

  it('un modelo v0.9 (sin líneas con nombre) solo ofrece la línea por defecto', () => {
    const d = doc((x) => delete x.water!.piezometrics);
    expect(waterLineOptions(d, spec(), 0).map((o) => o.value)).toEqual(['']);
  });

  it('el campo «línea piezométrica» queda disponible mientras quede alguna línea libre', () => {
    const all = spec(NAPA, NAPA_ALTO, { ...NAPA_ALTO, id: 'napa_bajo', target: { water: 'piezometric_shift', piezometric: 'bajo' } });
    expect(kindOptions(doc(), all, 3).find((k) => k.value === 'water')?.disabled).toBe(true);
    expect(kindOptions(doc(), spec(NAPA, NAPA_ALTO), 2).find((k) => k.value === 'water')?.disabled).toBe(false);
    expect(kindOptions(doc((x) => delete x.water!.piezometric_line), spec(), 0).find((k) => k.value === 'water')?.disabled).toBe(false);
    expect(kindOptions(doc((x) => delete x.water), spec(), 0).find((k) => k.value === 'water')?.disabled).toBe(true);
  });

  it('usedTargets distingue la línea por defecto de cada línea con nombre', () => {
    expect([...usedTargets(spec(NAPA, NAPA_ALTO))].sort()).toEqual(['water', 'water:alto']);
  });
});

describe('hu, bbar y las grillas no son campos aleatorios', () => {
  it('los parámetros que ofrece un material no incluyen hu ni bbar', () => {
    const values = paramOptions(doc(), null, 'm1', 0).map((o) => o.value);
    for (const p of ['hu', 'bbar', 'bbar_fill', 'pore_grid', 'piezometric']) expect(values).not.toContain(p);
  });
});

describe('agregar variables', () => {
  it('«Agregar variable» sigue usando la línea por defecto primero (v0.9) y no inventa una línea con nombre', () => {
    const d = doc();
    const used = spec(
      ...['cohesion', 'friction_angle', 'unit_weight', 'ru'].flatMap((p) => d.materials.map((m, i): ProbVariable => ({ id: `${p}${i}`, target: { material: m.id, param: p as never }, dist: 'normal', sd: 1 }))),
    );
    expect(nextFreeTarget(d, used)).toEqual({ water: 'piezometric_shift' });
    expect(nextFreeTarget(d, addVariable(used, NAPA))).toEqual({ seismic: 'kh' });
  });

  it('sin línea por defecto, la primera línea con nombre libre', () => {
    const d = doc((x) => delete x.water!.piezometric_line);
    const used = spec(
      ...['cohesion', 'friction_angle', 'unit_weight', 'ru'].flatMap((p) => d.materials.map((m, i): ProbVariable => ({ id: `${p}${i}`, target: { material: m.id, param: p as never }, dist: 'normal', sd: 1 }))),
    );
    expect(nextFreeTarget(d, used)).toEqual({ water: 'piezometric_shift', piezometric: 'alto' });
    expect(nextFreeTarget(d, addVariable(used, NAPA_ALTO))).toEqual({ water: 'piezometric_shift', piezometric: 'bajo' });
  });

  it('el id sugerido para una línea con nombre lleva el id de la línea', () => {
    expect(suggestVariableId({ water: 'piezometric_shift' }, [])).toBe('napa');
    expect(suggestVariableId({ water: 'piezometric_shift', piezometric: 'alto' }, [])).toBe('napa_alto');
    expect(suggestVariableId({ water: 'piezometric_shift', piezometric: 'alto' }, ['napa_alto'])).toBe('napa_alto_2');
  });

  it('newVariable en un modelo sin línea por defecto apunta a la línea con nombre y no deja ningún error del motor', () => {
    const d = doc((x) => delete x.water!.piezometric_line);
    const free = spec(
      ...['cohesion', 'friction_angle', 'unit_weight', 'ru'].flatMap((p) => d.materials.map((m, i): ProbVariable => ({ id: `${p}${i}`, target: { material: m.id, param: p as never }, dist: 'normal', sd: 1 }))),
    );
    const v = newVariable(d, free);
    expect(v?.target).toEqual({ water: 'piezometric_shift', piezometric: 'alto' });
    expect(v?.id).toBe('napa_alto');
  });
});
