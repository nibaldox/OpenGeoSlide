// WEB-integ · tarea 4 (F10.9): el selector de línea del objetivo «Línea piezométrica (desplazamiento vertical)» del panel «Probabilidad», con el panel real
// sobre el renderizador mínimo y el almacén real. El selector se llena con `water.piezometrics`; sin elección se usa la línea por defecto, como en la v0.9.
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('./hookHarness')).hookOverrides }));

import type { ProbVariable, ProbabilisticSpec } from '../../engine/types';
import { makeDoc } from '../canvas/fakeStore';
import { createEditorStore } from '../state';
import type { EditorStore, ModelDoc } from '../types';
import { changeEvent, mount, type HostNode, type Mounted } from './hookHarness';
import { ProbabilityPanel } from './ProbabilityPanel';

const BASE = '/analysis/probabilistic';
const textOf = (n: HostNode | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();
const options = (n: HostNode): { value: string; label: string; disabled: boolean }[] =>
  n.children.filter((c): c is HostNode => typeof c !== 'string' && c.type === 'option').map((o) => ({ value: o.props.value, label: clean(textOf(o)), disabled: o.props.disabled === true }));
const choose = (m: Mounted, path: string, value: string): void => m.act(() => m.byPath(path).props.onChange(changeEvent(value)));
const hasPath = (m: Mounted, path: string): boolean => m.nodes.some((n) => n.props['data-path'] === path);
const check = (m: Mounted, path: string, on: boolean): void => m.act(() => m.byPath(path).props.onChange({ target: { checked: on } }));
const errorsText = (m: Mounted): string => clean(m.nodes.filter((n) => n.props.role === 'alert' || n.props.className === 'ep-error').map(textOf).join(' | '));

const ALTO = { id: 'alto', line: [[0, 9], [60, 9]] as [number, number][] };
const BAJO = { id: 'bajo', line: [[0, 3], [60, 3]] as [number, number][] };
const NAPA: ProbVariable = { id: 'napa', target: { water: 'piezometric_shift' }, dist: 'normal', sd: 0.5 };

function docWith(mutate: (d: ModelDoc) => void = () => undefined): ModelDoc {
  const d = structuredClone(makeDoc()) as unknown as ModelDoc;
  d.version = '0.10';
  d.water = { ...d.water, unit_weight: 9.81, piezometrics: [ALTO, BAJO] };
  mutate(d);
  return d;
}
const withSpec = (variables: ProbVariable[]) => (d: ModelDoc): void => {
  d.analysis.probabilistic = { variables, reliability: { method: 'monte_carlo', samples: 100, seed: 0 } };
};
const spec = (store: EditorStore): ProbabilisticSpec | null | undefined => store.getState().doc.analysis.probabilistic;
const mountPanel = (store: EditorStore): Mounted => mount(() => createElement(ProbabilityPanel as never, { store }));
const SEL = `${BASE}/variables/0/target/piezometric`;

describe('ProbabilityPanel: selector de línea piezométrica (F10.9)', () => {
  it('con una variable sobre la piezométrica y líneas con nombre, el selector las lista: la de por defecto primero', () => {
    const store = createEditorStore(docWith(withSpec([NAPA])));
    const m = mountPanel(store);
    expect(options(m.byPath(SEL)).map((o) => [o.value, o.disabled])).toEqual([['', false], ['alto', false], ['bajo', false]]);
    expect(m.byPath(SEL).props.value).toBe('');
  });

  it('elegir una línea escribe target.piezometric; volver a «por defecto» lo quita (el target es el de la v0.9)', () => {
    const store = createEditorStore(docWith(withSpec([NAPA])));
    const m = mountPanel(store);
    choose(m, SEL, 'alto');
    expect(spec(store)?.variables[0]?.target).toEqual({ water: 'piezometric_shift', piezometric: 'alto' });
    expect(store.getState().doc.version).toBe('0.10');
    expect(m.byPath(SEL).props.value).toBe('alto');
    choose(m, SEL, '');
    expect(spec(store)?.variables[0]?.target).toEqual({ water: 'piezometric_shift' });
    expect(Object.keys(spec(store)!.variables[0]!.target)).toEqual(['water']);
  });

  it('la línea que ya usa otra variable aparece deshabilitada', () => {
    const other: ProbVariable = { id: 'napa_bajo', target: { water: 'piezometric_shift', piezometric: 'bajo' }, dist: 'normal', sd: 0.5 };
    const store = createEditorStore(docWith(withSpec([NAPA, other])));
    const m = mountPanel(store);
    expect(options(m.byPath(SEL)).map((o) => [o.value, o.disabled])).toEqual([['', false], ['alto', false], ['bajo', true]]);
  });

  it('una línea que no existe se dice junto al selector, con el texto del motor, y el selector la conserva', () => {
    const ghost: ProbVariable = { id: 'napa', target: { water: 'piezometric_shift', piezometric: 'fantasma' }, dist: 'normal', sd: 0.5 };
    const store = createEditorStore(docWith(withSpec([ghost])));
    const m = mountPanel(store);
    expect(options(m.byPath(SEL)).find((o) => o.value === 'fantasma')?.label).toContain('no existe');
    expect(m.byPath(SEL).props['aria-invalid']).toBe(true);
    expect(errorsText(m)).toContain("la variable 'napa': la piezométrica 'fantasma' no existe en water.piezometrics");
  });

  it('un modelo sin líneas con nombre no muestra el selector (la v0.9 queda igual)', () => {
    const store = createEditorStore(docWith((d) => { delete d.water!.piezometrics; withSpec([NAPA])(d); }));
    const m = mountPanel(store);
    expect(hasPath(m, SEL)).toBe(false);
  });

  it('un target de material o de sismo no muestra el selector', () => {
    const store = createEditorStore(docWith(withSpec([{ id: 'c', target: { material: 'm1', param: 'cohesion' }, dist: 'normal', sd: 1 }])));
    const m = mountPanel(store);
    expect(hasPath(m, SEL)).toBe(false);
    choose(m, `${BASE}/variables/0/target`, 'water');
    expect(hasPath(m, SEL)).toBe(true);
    expect(spec(store)?.variables[0]?.target).toEqual({ water: 'piezometric_shift' });
    choose(m, `${BASE}/variables/0/target`, 'seismic');
    expect(hasPath(m, SEL)).toBe(false);
    expect(spec(store)?.variables[0]?.target).toEqual({ seismic: 'kh' });
  });

  it('al pasar el campo a «línea piezométrica» sin línea por defecto, elige la primera línea con nombre', () => {
    const store = createEditorStore(docWith((d) => { delete d.water!.piezometric_line; withSpec([{ id: 'c', target: { material: 'm1', param: 'cohesion' }, dist: 'normal', sd: 1 }])(d); }));
    const m = mountPanel(store);
    choose(m, `${BASE}/variables/0/target`, 'water');
    expect(spec(store)?.variables[0]?.target).toEqual({ water: 'piezometric_shift', piezometric: 'alto' });
  });

  it('activar el bloque en un modelo v0.10 sin línea por defecto apunta a una línea con nombre y no deja errores', () => {
    const store = createEditorStore(docWith((d) => { delete d.water!.piezometric_line; d.materials = [{ ...d.materials[0]!, ru: undefined }]; d.regions = d.regions.map((r) => ({ ...r, material: d.materials[0]!.id })); }));
    const m = mountPanel(store);
    check(m, BASE, true);
    expect(spec(store)?.variables.length).toBeGreaterThan(0);
    expect(errorsText(m)).toBe('');
  });

  it('el desplazamiento se comprueba como una longitud con la línea con nombre (sd por omisión sugerida y la unidad)', () => {
    const store = createEditorStore(docWith(withSpec([{ ...NAPA, target: { water: 'piezometric_shift', piezometric: 'alto' } }])));
    const m = mountPanel(store);
    expect(m.byPath(`${BASE}/variables/0/sd`).props.value).toBe('0,5');
    expect(clean(textOf(m.find((n) => n.props['data-testid'] === 'prob-stats')!))).toContain('m');
  });
});
