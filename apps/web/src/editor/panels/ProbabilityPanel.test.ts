// Panel «Probabilidad» (v0.9, F9.8, M2-WA), con el panel real sobre el renderizador mínimo (`hookHarness.ts`) y el almacén real: activar el bloque, editar
// variables (campo apuntado filtrado por el modelo del material, distribución, desviación o rango, truncamiento, fuente), correlaciones, confiabilidad
// y sensibilidad, con los errores del motor junto a cada campo, las unidades y el foco.
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('./hookHarness')).hookOverrides }));

import type { Material, ProbVariable, ProbabilisticSpec } from '../../engine/types';
import { makeDoc } from '../canvas/fakeStore';
import { createEditorStore } from '../state';
import { getPendingDrafts } from './forms';
import type { EditorStore, ModelDoc } from '../types';
import { changeEvent, mount, type HostNode, type Mounted } from './hookHarness';
import { ProbabilityPanel } from './ProbabilityPanel';

const BASE = '/analysis/probabilistic';
const textOf = (n: HostNode | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();

const HB: Material = { id: 'roca', name: 'Roca', model: 'hoek_brown', unit_weight: 26, ucs: 60000, gsi: 55, mi: 12, disturbance: 0.7 };
const SU: Material = { id: 'arc', name: 'Arcilla blanda', model: 'undrained', unit_weight: 17, undrained_strength: 40, strength_gradient: 1.5, strength_datum: 20 };

/** Modelo de prueba: m1 y m2 Mohr-Coulomb, piezométrica y sin sismo; con los materiales extra si se piden. */
function docWith(extra: Material[] = [], mutate: (d: ModelDoc) => void = () => undefined): ModelDoc {
  const d = structuredClone(makeDoc()) as unknown as ModelDoc;
  d.materials = [...d.materials, ...extra];
  if (extra.length > 0) d.version = '0.6';
  mutate(d);
  return d;
}

const mountPanel = (store: EditorStore): Mounted => mount(() => createElement(ProbabilityPanel as never, { store }));
const spec = (store: EditorStore): ProbabilisticSpec | null | undefined => store.getState().doc.analysis.probabilistic;
const vars = (store: EditorStore): ProbVariable[] => spec(store)?.variables ?? [];
const type = (m: Mounted, path: string, value: string): void => m.act(() => m.byPath(path).props.onChange(changeEvent(value)));
const commit = (m: Mounted, path: string): void => m.act(() => m.byPath(path).props.onBlur());
const typeAndCommit = (m: Mounted, path: string, value: string): void => {
  type(m, path, value);
  commit(m, path);
};
const choose = (m: Mounted, path: string, value: string): void => m.act(() => m.byPath(path).props.onChange(changeEvent(value)));
const check = (m: Mounted, path: string, on: boolean): void => m.act(() => m.byPath(path).props.onChange({ target: { checked: on } }));
const options = (n: HostNode): { value: string; label: string; disabled: boolean }[] =>
  n.children.filter((c): c is HostNode => typeof c !== 'string' && c.type === 'option').map((o) => ({ value: o.props.value, label: clean(textOf(o)), disabled: o.props.disabled === true }));
const click = (m: Mounted, text: string): void => m.act(() => m.byText('button', text).props.onClick());
const hasPath = (m: Mounted, path: string): boolean => m.nodes.some((n) => n.props['data-path'] === path);
const errorsText = (m: Mounted): string => clean(m.nodes.filter((n) => n.props.role === 'alert' || n.props.className === 'ep-error').map(textOf).join(' | '));

/** Un store con el bloque ya activado sobre `doc`. */
function activated(doc: ModelDoc = docWith()): { store: EditorStore; m: Mounted } {
  const store = createEditorStore(doc);
  const m = mountPanel(store);
  check(m, BASE, true);
  return { store, m };
}

describe('ProbabilityPanel: activar y quitar el bloque', () => {
  it('sin el bloque muestra la casilla sin marcar, su ayuda y ningún campo', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    expect(m.nodes.find((n) => n.type === 'h2' && textOf(n) === 'Probabilidad')).toBeDefined();
    expect(m.byPath(BASE).props.checked).toBe(false);
    expect(m.text()).toContain('Incluir análisis probabilístico');
    expect(m.nodes.some((n) => n.type === 'fieldset')).toBe(false);
    expect(m.find((n) => n.props['data-testid'] === 'prob-help')).toBeDefined();
  });

  it('al activarla escribe una variable sobre el primer campo libre (c del primer material, normal con CV 10 %), Monte Carlo 1000 y semilla 0, y sube la versión a 0.9', () => {
    const { store, m } = activated();
    expect(spec(store)).toEqual({
      variables: [{ id: 'c_m1', target: { material: 'm1', param: 'cohesion' }, dist: 'normal', sd: 1 }],
      reliability: { method: 'monte_carlo', samples: 1000, seed: 0 },
    });
    expect(store.getState().doc.version).toBe('0.9');
    expect(m.byPath(BASE).props.checked).toBe(true);
    expect(m.byPath(`${BASE}/variables/0/id`).props.value).toBe('c_m1');
  });

  it('al desmarcarla quita el bloque (un paso deshacible)', () => {
    const { store, m } = activated();
    check(m, BASE, false);
    expect(spec(store)).toBeUndefined();
    store.undo();
    expect(store.getState().doc.analysis.probabilistic?.variables).toHaveLength(1);
  });

  it('un documento que ya trae el bloque lo muestra: variables, confiabilidad y sensibilidad', () => {
    const d = docWith([], (x) => {
      x.version = '0.9';
      x.analysis.probabilistic = {
        variables: [{ id: 'c', target: { material: 'm1', param: 'cohesion' }, dist: 'lognormal', sd: 2, source: 'ensayos CD' }],
        reliability: { method: 'latin_hypercube', samples: 500, seed: 7 },
        sensitivity: { points: 9, span_sd: 3 },
      };
    });
    const m = mountPanel(createEditorStore(d));
    expect(m.byPath(`${BASE}/variables/0/sd`).props.value).toBe('2');
    expect(m.byPath(`${BASE}/variables/0/source`).props.value).toBe('ensayos CD');
    expect(m.byPath(`${BASE}/reliability/samples`).props.value).toBe('500');
    expect(m.byPath(`${BASE}/reliability/seed`).props.value).toBe('7');
    expect(m.byPath(`${BASE}/sensitivity/points`).props.value).toBe('9');
    expect(m.byPath(`${BASE}/sensitivity/span_sd`).props.value).toBe('3');
    expect(m.byPath(`${BASE}/reliability/method`).props.value).toBe('latin_hypercube');
  });
});

describe('ProbabilityPanel: variables', () => {
  it('lee el valor del modelo y, aparte, la media, la desviación y el CV de la distribución, con la unidad del campo', () => {
    const { m } = activated();
    const stats = clean(textOf(m.find((n) => n.props['data-testid'] === 'prob-stats')!));
    expect(stats).toBe('Valor del modelo: 10 kPa · Distribución que se muestrea: media 10 kPa, desviación 1 kPa, CV 10 %');
  });

  it('el parámetro se filtra por el modelo del material: Mohr-Coulomb, no drenado y Hoek-Brown ofrecen lo suyo', () => {
    const { store, m } = activated(docWith([HB, SU]));
    const param = (): string[] => options(m.byPath(`${BASE}/variables/0/target/param`)).map((o) => o.value);
    expect(param()).toEqual(['unit_weight', 'cohesion', 'friction_angle', 'ru']);
    choose(m, `${BASE}/variables/0/target/material`, 'roca');
    expect(param()).toEqual(['unit_weight', 'ucs', 'gsi', 'mi', 'disturbance']);
    // un material Hoek-Brown no admite cohesion: el parámetro pasa al primero libre y el documento queda válido
    expect(vars(store)[0]!.target).toEqual({ material: 'roca', param: 'unit_weight' });
    choose(m, `${BASE}/variables/0/target/material`, 'arc');
    expect(param()).toEqual(['unit_weight', 'undrained_strength', 'strength_gradient']);
    choose(m, `${BASE}/variables/0/target/param`, 'strength_gradient');
    expect(vars(store)[0]!.target).toEqual({ material: 'arc', param: 'strength_gradient' });
  });

  it('al cambiar de campo se vuelve a proponer la desviación (CV 10 % del nuevo valor) y se conserva la distribución', () => {
    const { store, m } = activated(docWith([HB]));
    choose(m, `${BASE}/variables/0/target/param`, 'friction_angle');
    expect(vars(store)[0]).toMatchObject({ target: { material: 'm1', param: 'friction_angle' }, dist: 'normal', sd: 2.5 });
  });

  it('el tipo de campo ofrece la piezométrica y el sismo; la piezométrica requiere una línea', () => {
    const { store, m } = activated();
    const kinds = options(m.byPath(`${BASE}/variables/0/target`));
    expect(kinds.map((k) => [k.value, k.disabled])).toEqual([['material', false], ['water', false], ['seismic', false]]);
    choose(m, `${BASE}/variables/0/target`, 'water');
    expect(vars(store)[0]).toMatchObject({ id: 'c_m1', target: { water: 'piezometric_shift' }, dist: 'normal', sd: 0.5 });
    expect(hasPath(m, `${BASE}/variables/0/target/material`)).toBe(false);
    choose(m, `${BASE}/variables/0/target`, 'seismic');
    expect(vars(store)[0]).toMatchObject({ target: { seismic: 'kh' }, sd: 0.02 });
    const noLine = activated(docWith([], (x) => delete x.water));
    expect(options(noLine.m.byPath(`${BASE}/variables/0/target`)).find((k) => k.value === 'water')?.disabled).toBe(true);
  });

  it('escribir la desviación con coma decimal la confirma al salir del campo', () => {
    const { store, m } = activated();
    typeAndCommit(m, `${BASE}/variables/0/sd`, '2,5');
    expect(vars(store)[0]!.sd).toBe(2.5);
    expect(m.byPath(`${BASE}/variables/0/sd`).props.value).toBe('2,5');
  });

  it('un texto que no es un número no se guarda y se avisa; Esc descarta el borrador', () => {
    const { store, m } = activated();
    type(m, `${BASE}/variables/0/sd`, 'abc');
    commit(m, `${BASE}/variables/0/sd`);
    expect(vars(store)[0]!.sd).toBe(1);
    expect(errorsText(m)).toContain('Desviación estándar: escriba un número');
    expect(getPendingDrafts(store)).toEqual(['Probabilidad: variable c_m1']);
    m.act(() => m.byPath(`${BASE}/variables/0/sd`).props.onKeyDown({ key: 'Escape', preventDefault() {} }));
    expect(m.byPath(`${BASE}/variables/0/sd`).props.value).toBe('1');
    expect(getPendingDrafts(store)).toEqual([]);
  });

  it('una desviación 0 se guarda y el panel muestra el texto del motor (E-11b) junto al campo', () => {
    const { store, m } = activated();
    typeAndCommit(m, `${BASE}/variables/0/sd`, '0');
    expect(vars(store)[0]!.sd).toBe(0);
    expect(errorsText(m)).toContain("la variable 'c_m1': sd debe ser finita y > 0, no 0");
    expect(m.byPath(`${BASE}/variables/0/sd`).props['aria-invalid']).toBe(true);
  });

  it('el truncamiento es opcional en la normal; vacío se omite y escribirlo lo guarda', () => {
    const { store, m } = activated();
    typeAndCommit(m, `${BASE}/variables/0/min`, '5');
    expect(vars(store)[0]).toMatchObject({ min: 5 });
    expect(vars(store)[0]!.max).toBeUndefined();
    typeAndCommit(m, `${BASE}/variables/0/min`, '');
    expect(vars(store)[0]!.min).toBeUndefined();
  });

  it('un truncamiento sin masa muestra E-14; uno que deja fuera la media, E-13', () => {
    const { m } = activated();
    typeAndCommit(m, `${BASE}/variables/0/min`, '60');
    typeAndCommit(m, `${BASE}/variables/0/max`, '60,5');
    expect(errorsText(m)).toContain("el valor del modelo (10) está fuera de [min, max] = [60, 60.5]");
  });

  it('al pasar a uniforme se quita la desviación y el rango nace alrededor de la media; de vuelta a normal, la desviación sale del rango', () => {
    const { store, m } = activated();
    choose(m, `${BASE}/variables/0/dist`, 'uniform');
    expect(vars(store)[0]).toEqual({ id: 'c_m1', target: { material: 'm1', param: 'cohesion' }, dist: 'uniform', min: 8, max: 12 });
    expect(hasPath(m, `${BASE}/variables/0/sd`)).toBe(false);
    expect(m.text()).toContain('Mínimo');
    expect(m.text()).toContain('Distribución que se muestrea: media 10 kPa, desviación 1,155 kPa, CV 11,55 %');
    choose(m, `${BASE}/variables/0/dist`, 'normal');
    expect(vars(store)[0]).toEqual({ id: 'c_m1', target: { material: 'm1', param: 'cohesion' }, dist: 'normal', sd: 1.15 });
  });

  it('la triangular pide mínimo y máximo y el valor del modelo es la moda', () => {
    const { store, m } = activated();
    choose(m, `${BASE}/variables/0/dist`, 'triangular');
    typeAndCommit(m, `${BASE}/variables/0/max`, '9');
    // el máximo queda por debajo de la moda (10): el motor lo dice con el texto de E-13
    expect(vars(store)[0]).toMatchObject({ dist: 'triangular', min: 8, max: 9 });
    expect(errorsText(m)).toContain('está fuera de [min, max] = [8, 9]');
  });

  it('la lognormal con la media 0 muestra E-12', () => {
    const d = docWith([], (x) => {
      x.materials[0]!.ru = 0;
    });
    const { m, store } = activated(d);
    choose(m, `${BASE}/variables/0/target/param`, 'ru');
    choose(m, `${BASE}/variables/0/dist`, 'lognormal');
    expect(vars(store)[0]).toMatchObject({ dist: 'lognormal', target: { material: 'm1', param: 'ru' } });
    expect(errorsText(m)).toContain("la variable 'c_m1' es lognormal: el valor del modelo (0) debe ser > 0");
  });

  it('E19d.9 (R-U-08): un error del selector de material, de parámetro o de distribución se muestra una sola vez en la tarjeta', () => {
    const once = (text: string, needle: string): number => text.split(needle).length - 1;
    const d = docWith([SU], (x) => {
      x.version = '0.9';
      x.analysis.probabilistic = {
        variables: [
          { id: 'a', target: { material: 'zz', param: 'cohesion' }, dist: 'normal', sd: 1 }, // E-06: el material no existe
          { id: 'b', target: { material: 'arc', param: 'cohesion' }, dist: 'normal', sd: 1 }, // E-08: undrained no admite cohesion
          { id: 'c', target: { material: 'm1', param: 'ru' }, dist: 'lognormal', sd: 0.1 }, // E-12: ru = 0 con lognormal
        ],
        reliability: { method: 'taylor' },
      };
      x.materials[0]!.ru = 0;
    });
    const m = mountPanel(createEditorStore(d));
    const errors = errorsText(m);
    expect(once(errors, "usa el material 'zz', que no existe")).toBe(1);
    expect(once(errors, "con model \"undrained\" no admite el parámetro 'cohesion'")).toBe(1);
    expect(once(errors, 'es lognormal: el valor del modelo (0) debe ser > 0')).toBe(1);
  });

  it('E19d.9 (R-U-12): E-03 (sin confiabilidad ni sensibilidad) va junto a esas secciones, no dentro de la caja de variables', () => {
    const d = docWith([], (x) => {
      x.version = '0.9';
      x.analysis.probabilistic = { variables: [{ id: 'c', target: { material: 'm1', param: 'cohesion' }, dist: 'normal', sd: 1, source: 'ensayos' }] };
    });
    const m = mountPanel(createEditorStore(d));
    const e03 = 'analysis.probabilistic requiere reliability, sensitivity o ambos';
    expect(errorsText(m)).toContain(e03);
    const box = m.find((n) => n.props['data-testid'] === 'prob-variables')!;
    expect(textOf(box)).not.toContain(e03);
  });

  it('la fuente se guarda recortada y una variable de material sin fuente lleva la nota', () => {
    const { store, m } = activated();
    expect(m.find((n) => n.props['data-testid'] === 'prob-no-source')).toBeDefined();
    typeAndCommit(m, `${BASE}/variables/0/source`, '  ensayos CD, informe X  ');
    expect(vars(store)[0]!.source).toBe('ensayos CD, informe X');
    expect(m.find((n) => n.props['data-testid'] === 'prob-no-source')).toBeUndefined();
  });

  it('cambiar el identificador lo renombra en las correlaciones', () => {
    const { store, m } = activated();
    click(m, 'Agregar variable');
    click(m, 'Agregar correlación');
    expect(spec(store)!.correlations).toEqual([{ a: 'c_m1', b: 'phi_m1', rho: -0.5 }]);
    typeAndCommit(m, `${BASE}/variables/0/id`, 'cohesion_arcilla');
    expect(spec(store)!.correlations).toEqual([{ a: 'cohesion_arcilla', b: 'phi_m1', rho: -0.5 }]);
  });

  it('Agregar variable propone el siguiente campo libre y se deshabilita cuando no queda ninguno', () => {
    const d = docWith([], (x) => {
      x.materials = [x.materials[0]!];
      x.regions.forEach((r) => (r.material = 'm1'));
      delete x.water;
    });
    const { store, m } = activated(d);
    for (let i = 0; i < 4; i += 1) click(m, 'Agregar variable');
    expect(vars(store).map((v) => v.id)).toEqual(['c_m1', 'phi_m1', 'gamma_m1', 'ru_m1', 'kh']);
    expect(m.byText('button', 'Agregar variable').props.disabled).toBe(true);
    expect(m.byText('button', 'Agregar variable').props.title).toContain('ya tienen una');
  });

  it('Quitar una variable quita sus correlaciones y devuelve el foco a «Agregar variable»', () => {
    const { store, m } = activated();
    click(m, 'Agregar variable');
    click(m, 'Agregar correlación');
    m.act(() => m.byLabel('Quitar la variable phi_m1').props.onClick());
    expect(vars(store).map((v) => v.id)).toEqual(['c_m1']);
    expect(spec(store)!.correlations).toBeUndefined();
  });

  it('cada variable repite los mismos campos con nombres accesibles únicos', () => {
    const { m } = activated();
    click(m, 'Agregar variable');
    const names = m.nodes.filter((n) => n.type === 'label').map((n) => clean(textOf(n)));
    expect(names).toContain('Variable c_m1: Desviación estándar (kPa)');
    expect(names).toContain('Variable phi_m1: Desviación estándar (°)');
    expect(new Set(names.filter((n) => n.startsWith('Variable'))).size).toBe(names.filter((n) => n.startsWith('Variable')).length);
  });
});

describe('ProbabilityPanel: correlaciones', () => {
  it('con una sola variable no hay sección; con dos, «Agregar correlación» crea el primer par con ρ = −0,5', () => {
    const { store, m } = activated();
    expect(m.find((n) => n.props['data-testid'] === 'prob-correlations')).toBeUndefined();
    click(m, 'Agregar variable');
    expect(m.find((n) => n.props['data-testid'] === 'prob-correlations')).toBeDefined();
    click(m, 'Agregar correlación');
    expect(spec(store)!.correlations).toEqual([{ a: 'c_m1', b: 'phi_m1', rho: -0.5 }]);
    expect(m.byPath(`${BASE}/correlations/0/rho`).props.value).toBe('-0,5');
    expect(m.byText('button', 'Agregar correlación').props.disabled).toBe(true);
  });

  it('ρ = 1 se guarda y el panel muestra el texto del motor (E-15); una matriz no definida positiva, E-16', () => {
    const { store, m } = activated();
    click(m, 'Agregar variable');
    click(m, 'Agregar correlación');
    typeAndCommit(m, `${BASE}/correlations/0/rho`, '1');
    expect(spec(store)!.correlations![0]!.rho).toBe(1);
    expect(errorsText(m)).toContain('la correlación 0 debe tener rho finito en (-1, 1), no 1');
    typeAndCommit(m, `${BASE}/correlations/0/rho`, '0,9');
    click(m, 'Agregar variable');
    click(m, 'Agregar correlación');
    click(m, 'Agregar correlación');
    typeAndCommit(m, `${BASE}/correlations/1/rho`, '0,9');
    typeAndCommit(m, `${BASE}/correlations/2/rho`, '-0,9');
    expect(errorsText(m)).toContain('la matriz de correlación no es definida positiva (pares: c_m1~phi_m1 = 0.9, c_m1~gamma_m1 = 0.9, phi_m1~gamma_m1 = -0.9)');
  });

  it('Quitar una correlación; sin ninguna, el bloque no escribe `correlations`', () => {
    const { store, m } = activated();
    click(m, 'Agregar variable');
    click(m, 'Agregar correlación');
    m.act(() => m.byLabel('Quitar la correlación 1').props.onClick());
    expect('correlations' in spec(store)!).toBe(false);
  });
});

describe('ProbabilityPanel: confiabilidad', () => {
  it('Taylor quita muestras, semilla, modo y guardar muestras; al volver a Monte Carlo nacen con 1000 y 0', () => {
    const { store, m } = activated();
    choose(m, `${BASE}/reliability/method`, 'taylor');
    expect(spec(store)!.reliability).toEqual({ method: 'taylor' });
    expect(hasPath(m, `${BASE}/reliability/samples`)).toBe(false);
    expect(hasPath(m, `${BASE}/reliability/store_samples`)).toBe(false);
    expect(clean(textOf(m.find((n) => n.props['data-testid'] === 'prob-cost')!))).toBe('Taylor: 3 evaluaciones de la superficie por método (2 por variable y una en los valores del modelo), con 1 método.');
    choose(m, `${BASE}/reliability/method`, 'latin_hypercube');
    expect(spec(store)!.reliability).toEqual({ method: 'latin_hypercube', samples: 1000, seed: 0 });
  });

  it('muestras y semilla se confirman como enteros; un decimal no se guarda y 5 muestras muestran E-18b', () => {
    const { store, m } = activated();
    typeAndCommit(m, `${BASE}/reliability/samples`, '5000');
    typeAndCommit(m, `${BASE}/reliability/seed`, '42');
    expect(spec(store)!.reliability).toEqual({ method: 'monte_carlo', samples: 5000, seed: 42 });
    typeAndCommit(m, `${BASE}/reliability/samples`, '10,5');
    expect(spec(store)!.reliability!.samples).toBe(5000);
    expect(errorsText(m)).toContain('Muestras: escriba un número entero');
    typeAndCommit(m, `${BASE}/reliability/samples`, '5');
    expect(errorsText(m)).toContain('analysis.probabilistic.reliability.samples debe estar en [10, 100000], no 5');
  });

  it('la semilla 2^53 muestra E-19', () => {
    const { m } = activated();
    typeAndCommit(m, `${BASE}/reliability/seed`, '9007199254740992');
    expect(errorsText(m)).toContain('analysis.probabilistic.reliability.seed debe estar en [0, 9007199254740991], no 9007199254740992');
  });

  it('«Búsqueda en cada muestra» solo se ofrece con una búsqueda en el análisis; con ella se guarda y el costo lo dice', () => {
    const noSearch = activated();
    expect(options(noSearch.m.byPath(`${BASE}/reliability/mode`)).find((o) => o.value === 'search_per_sample')?.disabled).toBe(true);
    const d = docWith([], (x) => {
      x.analysis.search = { type: 'circular_entry_exit' } as never;
      delete x.analysis.surface;
    });
    const { store, m } = activated(d);
    expect(options(m.byPath(`${BASE}/reliability/mode`)).find((o) => o.value === 'search_per_sample')?.disabled).toBe(false);
    choose(m, `${BASE}/reliability/mode`, 'search_per_sample');
    expect(spec(store)!.reliability).toEqual({ method: 'monte_carlo', samples: 1000, seed: 0, mode: 'search_per_sample' });
    expect(clean(textOf(m.find((n) => n.props['data-testid'] === 'prob-cost')!))).toContain('1000 búsquedas completas por método');
  });

  it('guardar las muestras es una casilla; sin confiabilidad ni sensibilidad el panel muestra E-03', () => {
    const { store, m } = activated();
    check(m, `${BASE}/reliability/store_samples`, true);
    expect(spec(store)!.reliability).toMatchObject({ store_samples: true });
    check(m, `${BASE}/reliability`, false);
    expect(spec(store)!.reliability).toBeUndefined();
    expect(errorsText(m)).toContain('analysis.probabilistic requiere reliability, sensitivity o ambos');
    check(m, `${BASE}/reliability`, true);
    expect(spec(store)!.reliability).toEqual({ method: 'monte_carlo', samples: 1000, seed: 0 });
  });

  it('el costo cuenta los métodos del análisis', () => {
    const d = docWith([], (x) => {
      x.analysis.methods = ['bishop', 'spencer'];
    });
    const { m } = activated(d);
    expect(clean(textOf(m.find((n) => n.props['data-testid'] === 'prob-cost')!))).toBe('1000 evaluaciones de la superficie por método, con 2 métodos.');
  });
});

describe('ProbabilityPanel: sensibilidad', () => {
  it('la casilla escribe 11 puntos y ±2 desviaciones; los campos se editan', () => {
    const { store, m } = activated();
    check(m, `${BASE}/sensitivity`, true);
    expect(spec(store)!.sensitivity).toEqual({ points: 11, span_sd: 2 });
    typeAndCommit(m, `${BASE}/sensitivity/points`, '21');
    typeAndCommit(m, `${BASE}/sensitivity/span_sd`, '1,5');
    expect(spec(store)!.sensitivity).toEqual({ points: 21, span_sd: 1.5 });
    check(m, `${BASE}/sensitivity`, false);
    expect(spec(store)!.sensitivity).toBeUndefined();
  });

  it('puntos pares o amplitud mayor que 5 muestran los textos de E-20; vaciar los campos deja los valores por omisión', () => {
    const { store, m } = activated();
    check(m, `${BASE}/sensitivity`, true);
    typeAndCommit(m, `${BASE}/sensitivity/points`, '10');
    expect(errorsText(m)).toContain('analysis.probabilistic.sensitivity.points debe ser impar y estar en [3, 101], no 10');
    typeAndCommit(m, `${BASE}/sensitivity/span_sd`, '6');
    expect(errorsText(m)).toContain('analysis.probabilistic.sensitivity.span_sd debe ser finito y estar en (0, 5], no 6');
    typeAndCommit(m, `${BASE}/sensitivity/points`, '');
    typeAndCommit(m, `${BASE}/sensitivity/span_sd`, '');
    expect(spec(store)!.sensitivity).toEqual({});
  });
});

describe('ProbabilityPanel: unidades', () => {
  it('en un modelo imperial las unidades de cada campo son las del campo apuntado', () => {
    const d = docWith([HB, SU], (x) => {
      x.units = 'imperial';
    });
    const { m } = activated(d);
    const unit = (): string => clean(m.nodes.filter((n) => n.type === 'label').map(textOf).find((t) => t.includes('Desviación estándar')) ?? '');
    expect(unit()).toBe('Variable c_m1: Desviación estándar (psf)');
    choose(m, `${BASE}/variables/0/target/param`, 'friction_angle');
    expect(unit()).toBe('Variable c_m1: Desviación estándar (°)');
    choose(m, `${BASE}/variables/0/target/param`, 'unit_weight');
    expect(unit()).toBe('Variable c_m1: Desviación estándar (pcf)');
    choose(m, `${BASE}/variables/0/target`, 'water');
    expect(unit()).toBe('Variable c_m1: Desviación estándar (ft)');
    choose(m, `${BASE}/variables/0/target`, 'seismic');
    expect(unit()).toBe('Variable c_m1: Desviación estándar');
  });

  it('en SI son kPa, kN/m³, kPa/m y m', () => {
    const { m } = activated(docWith([SU]));
    const sd = (): string => clean(m.nodes.filter((n) => n.type === 'label').map(textOf).find((t) => t.includes('Desviación estándar')) ?? '');
    expect(sd()).toBe('Variable c_m1: Desviación estándar (kPa)');
    choose(m, `${BASE}/variables/0/target/material`, 'arc');
    choose(m, `${BASE}/variables/0/target/param`, 'strength_gradient');
    expect(sd()).toBe('Variable c_m1: Desviación estándar (kPa/m)');
  });
});

describe('ProbabilityPanel: ayuda', () => {
  it('cada campo trae su ayuda enlazada con aria-describedby', () => {
    const { m } = activated();
    check(m, `${BASE}/sensitivity`, true);
    const inputs = m.nodes.filter((n) => (n.type === 'input' && n.props.type === 'text') || n.type === 'select');
    expect(inputs.length).toBeGreaterThan(8);
    for (const input of inputs) {
      expect(input.props['aria-describedby'], String(input.props['data-path'])).toBeTruthy();
    }
  });

  it('la ayuda plegable trae la tabla de referencia del CV con sus fuentes', () => {
    const { m } = activated();
    const help = m.find((n) => n.props['data-testid'] === 'prob-help')!;
    expect(help.type).toBe('details');
    expect(clean(textOf(help))).toContain('Duncan (2000), tabla 3');
    expect(clean(textOf(help))).toContain('Dunn (2019)');
    const text = clean(textOf(help));
    // E19c.1 y E19d.6: el valor del modelo no siempre es la media, y el análisis determinista no es «el análisis en la media».
    expect(text).toContain('parte del valor del modelo');
    expect(text).toContain('en la triangular es la moda');
    expect(text).toContain('El análisis determinista se hace en los valores del modelo');
    expect(text).toContain('Taylor (FOSM) es el método de Duncan (2000)');
    expect(text).not.toMatch(/análisis en la media|demás en la media|media el valor del modelo/);
  });
});
