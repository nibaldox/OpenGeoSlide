// Panel de materiales de la v0.10 (briefs/10_CONTRATOS_AG.md F10.2, F10.3, F10.5, F10.10 y E20b §1; pista WEB-mat), con el panel real sobre el
// renderizador mínimo (`hookHarness.ts`) y el almacén real, con el motor simulado (la física de W1a no está integrada):
//  - el selector único de la fuente de presión, sus opciones y su efecto en el modelo;
//  - Hu, B̄ y «su peso genera exceso»: cuándo se habilitan y qué escriben;
//  - la envolvente R del desembalse y todo lo que excluye (E20b §1, E20c §2-3);
//  - la accesibilidad de cada estado y los punteros `data-path` que usan los Diagnósticos.
import { createElement, useSyncExternalStore, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('./hookHarness')).hookOverrides }));

import type { JointSpec, Material, Point } from '../../engine/types';
import { makeDoc } from '../canvas/fakeStore';
import { createEditorStore } from '../state';
import { validateLocal } from '../state/validateLocal';
import type { EditorStore, ModelDoc } from '../types';
import { changeEvent, mount, type HostNode, type Mounted } from './hookHarness';
import { MATERIAL_RANGES_NOTE, MaterialsPanel, NewMaterial } from './MaterialsPanel';
import { V10_TEXT } from './waterV10Form';
import { DocEpochContext } from './useStoreSelector';

type Node = { props: Record<string, any> };

const LINE_A: Point[] = [[0, 9], [60, 9]];
const LINE_B: Point[] = [[0, 6], [60, 6]];
const GRID = { id: 'g1', quantity: 'total_head' as const, interpolation: 'tin' as const, points: [[0, 0, 5], [60, 0, 5], [0, 20, 5], [60, 20, 5]] as [number, number, number][] };
const JOINT: JointSpec = { dip: 70, dip_direction: 'left', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30 } };

interface Opts {
  first?: Partial<Material>;
  /** Con líneas con nombre y una grilla en el modelo. */
  named?: boolean;
  rapid?: 'duncan_3_stage' | 'usace_2_stage' | 'bbar';
}

/** El modelo de prueba del lienzo (materiales `m1` y `m2`, Mohr-Coulomb, con línea por defecto), con `m1` ajustado y el agua que se pida. */
function docWith({ first, named = false, rapid }: Opts = {}): ModelDoc {
  const d = structuredClone(makeDoc()) as unknown as ModelDoc;
  d.version = '0.10';
  if (first) {
    const base: Material = first.model && first.model !== 'mohr_coulomb' ? { id: 'm1', name: 'Arcilla', model: first.model, unit_weight: 18 } : (d.materials[0] as Material);
    d.materials = [{ ...base, ...first }, d.materials[1] as Material];
  }
  if (named) d.water = { ...d.water, piezometrics: [{ id: 'nivel_alto', line: LINE_A }, { id: 'nivel_bajo', line: LINE_B }], pore_grids: [GRID] };
  if (rapid) d.analysis = { ...d.analysis, rapid_drawdown: { method: rapid, piezometric_line_before: [[0, 12], [60, 12]] } };
  return d;
}

function EpochHost({ store, children }: { store: EditorStore; children: ReactNode }) {
  const epoch = useSyncExternalStore(store.subscribe, () => store.getState().docEpoch);
  return createElement(DocEpochContext as never, { value: epoch }, children);
}
const mountPanel = (store: EditorStore): Mounted => mount(() => createElement(EpochHost as never, { store }, createElement(MaterialsPanel as never, { store })));
const mountNew = (store: EditorStore): Mounted =>
  mount(() => createElement(EpochHost as never, { store }, createElement(NewMaterial as never, { store, ids: ['m1', 'm2'], units: 'SI', initiallyOpen: true })));

const textOf = (n: HostNode | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();
const descendants = (n: HostNode): HostNode[] => n.children.flatMap((c) => (typeof c === 'string' ? [] : [c, ...descendants(c)]));
const type = (m: Mounted, node: Node, value: string): void => m.act(() => node.props.onChange(changeEvent(value)));
const blur = (m: Mounted, node: Node): void => m.act(() => node.props.onBlur());
const fill = (m: Mounted, path: string, value: string): void => {
  type(m, m.byPath(path), value);
  blur(m, m.byPath(path));
};
const check = (m: Mounted, node: Node, on: boolean): void => m.act(() => node.props.onChange({ target: { checked: on } }));
const choose = (m: Mounted, node: Node, value: string): void => m.act(() => node.props.onChange(changeEvent(value)));
const press = (m: Mounted, node: Node, key: string): void => m.act(() => node.props.onKeyDown({ key, preventDefault() {}, ctrlKey: false, metaKey: false }));
const mat = (store: EditorStore, i = 0): Material => store.getState().doc.materials[i] as Material;
const testId = (m: Mounted, id: string): HostNode | undefined => m.find((n) => n.props['data-testid'] === id);
const noErrors = (store: EditorStore): void => expect(validateLocal(store.getState().doc).filter((i) => i.severity === 'error')).toEqual([]);

interface Control {
  node: HostNode;
  name: string;
}
function controls(m: Mounted): Control[] {
  const nodes = m.nodes;
  const parent = new Map<HostNode, HostNode>();
  for (const n of nodes) for (const c of n.children) if (typeof c !== 'string') parent.set(c, n);
  const wrappingLabel = (n: HostNode): HostNode | undefined => {
    for (let p = parent.get(n); p; p = parent.get(p)) if (p.type === 'label') return p;
    return undefined;
  };
  return nodes
    .filter((n) => n.type === 'input' || n.type === 'select')
    .map((node) => {
      const aria = node.props['aria-label'] as string | undefined;
      const forLabel = node.props.id ? nodes.find((l) => l.type === 'label' && l.props.htmlFor === node.props.id) : undefined;
      const wrap = wrappingLabel(node);
      const wrapText = wrap ? clean(wrap.children.filter((c) => typeof c === 'string' || c.type !== 'select').map(textOf).join('')) : undefined;
      return { node, name: clean(aria ?? (forLabel ? textOf(forLabel) : (wrapText ?? ''))) };
    });
}
function byName(m: Mounted, name: string): HostNode {
  const found = controls(m).find((c) => c.name === name);
  if (!found) throw new Error(`sin control con el nombre «${name}». Hay: ${controls(m).map((c) => c.name).join(' | ')}`);
  return found.node;
}
const hasName = (m: Mounted, name: string): boolean => controls(m).some((c) => c.name === name);

const SOURCE = 'Material m1: Fuente de la presión de poros';
const source = (m: Mounted): HostNode => byName(m, SOURCE);
const options = (m: Mounted): Array<[string, boolean]> => descendants(source(m)).filter((n) => n.type === 'option').map((o) => [o.props.value as string, Boolean(o.props.disabled)]);
const optionNode = (m: Mounted, value: string): HostNode => descendants(source(m)).find((n) => n.type === 'option' && n.props.value === value)!;

/** Las comprobaciones de accesibilidad del árbol que aplican a estos controles (nombres únicos, ayudas enlazadas, grupos con nombre). */
function a11yProblems(m: Mounted): string[] {
  const problems: string[] = [];
  const nodes = m.nodes;
  const ids = new Set(nodes.map((n) => n.props.id).filter((id): id is string => typeof id === 'string'));
  const all = controls(m);
  for (const c of all) if (c.name === '') problems.push(`control sin nombre: <${c.node.type} data-path="${c.node.props['data-path'] ?? ''}">`);
  const names = all.map((c) => c.name).filter((n) => n !== '');
  for (const dup of new Set(names.filter((n, i) => names.indexOf(n) !== i))) problems.push(`nombre repetido: «${dup}»`);
  for (const n of nodes) {
    for (const attr of ['aria-describedby', 'aria-labelledby'] as const) {
      const value = n.props[attr] as string | undefined;
      if (value === undefined) continue;
      for (const id of value.split(/\s+/)) if (!ids.has(id)) problems.push(`${attr} apunta a un id que no existe: ${id} (en <${n.type}>)`);
    }
    if (n.type === 'fieldset') {
      const legend = n.children.some((c) => typeof c !== 'string' && c.type === 'legend' && clean(textOf(c)) !== '');
      const labelledBy = nodes.find((x) => typeof n.props['aria-labelledby'] === 'string' && x.props.id === n.props['aria-labelledby']);
      if (!legend && !(labelledBy && clean(textOf(labelledBy)) !== '')) problems.push('fieldset sin nombre');
    }
  }
  return problems;
}

// ───────────────────────── Fuente de la presión ─────────────────────────

describe('selector único de la fuente de la presión de poros (F10.2.1, F10.10)', () => {
  it('todo material tiene el selector, con la línea por defecto elegida si no trae nada', () => {
    const m = mountPanel(createEditorStore(docWith()));
    expect(source(m).props.value).toBe('default');
    expect(hasName(m, 'Material m2: Fuente de la presión de poros')).toBe(true);
    expect(m.text()).toContain('Una sola por material');
  });

  it('con ids en el modelo: línea por defecto, una línea por id, seco, una grilla por id y ru, en ese orden', () => {
    const m = mountPanel(createEditorStore(docWith({ named: true })));
    expect(options(m)).toEqual([['default', false], ['line:nivel_alto', false], ['line:nivel_bajo', false], ['dry', false], ['grid:g1', false], ['ru', false]]);
    expect(clean(textOf(optionNode(m, 'line:nivel_alto')))).toBe('Línea «nivel_alto»');
    expect(clean(textOf(optionNode(m, 'dry')))).toBe(V10_TEXT.sourceDry);
  });

  it('sin líneas con nombre ni grillas, esas opciones están deshabilitadas con su motivo (a la vista y en el title)', () => {
    const m = mountPanel(createEditorStore(docWith()));
    expect(options(m)).toEqual([['default', false], ['line:', true], ['dry', false], ['grid:', true], ['ru', false]]);
    expect(optionNode(m, 'line:').props.title).toBe(V10_TEXT.noLines);
    expect(clean(textOf(optionNode(m, 'line:')))).toContain('el modelo no tiene líneas piezométricas con nombre');
    expect(optionNode(m, 'grid:').props.title).toBe(V10_TEXT.noGrids);
  });

  it('elegir una línea escribe `piezometric` en un solo paso, sube la versión y el modelo sigue válido; deshacer lo quita', () => {
    const store = createEditorStore({ ...docWith({ named: true }), version: '0.9' });
    const m = mountPanel(store);
    choose(m, source(m), 'line:nivel_alto');
    expect(mat(store).piezometric).toBe('nivel_alto');
    expect(store.getState().doc.version).toBe('0.10');
    expect(source(m).props.value).toBe('line:nivel_alto');
    noErrors(store);
    store.undo();
    expect(mat(store).piezometric).toBeUndefined();
    expect(store.getState().doc.version).toBe('0.9');
  });

  it('seco escribe `piezometric: "dry"`; la grilla, `pore_grid`; volver a la línea por defecto quita el campo', () => {
    const store = createEditorStore(docWith({ named: true }));
    const m = mountPanel(store);
    choose(m, source(m), 'dry');
    expect(mat(store).piezometric).toBe('dry');
    choose(m, source(m), 'grid:g1');
    expect(mat(store).pore_grid).toBe('g1');
    expect('piezometric' in mat(store)).toBe(false);
    choose(m, source(m), 'default');
    expect('pore_grid' in mat(store) && mat(store).pore_grid != null).toBe(false);
    expect(mat(store).piezometric ?? null).toBeNull();
    noErrors(store);
  });

  it('el campo ru solo se puede escribir con la fuente ru; con ella es obligatorio y entra al modelo al escribirlo', () => {
    const store = createEditorStore(docWith({ named: true }));
    const m = mountPanel(store);
    expect(m.byPath('/materials/0/ru').props.disabled).toBe(true);
    expect(m.text()).toContain('Solo con la fuente «Coeficiente ru»');
    choose(m, source(m), 'ru');
    expect(m.byPath('/materials/0/ru').props.disabled).toBeFalsy();
    expect(mat(store).ru ?? null).toBeNull(); // un borrador: falta el valor
    expect(m.byPath('/materials/0/ru').props.value).toBe('');
    expect(testId(m, 'material-pending')).toBeDefined();
    fill(m, '/materials/0/ru', '0,3');
    expect(mat(store).ru).toBe(0.3);
    expect(mat(store).piezometric ?? null).toBeNull();
    expect(testId(m, 'material-pending')).toBeUndefined();
    noErrors(store);
  });

  it('un material con ru muestra la fuente ru y su valor; elegir una línea quita ru en el mismo paso (nunca las dos)', () => {
    const store = createEditorStore(docWith({ named: true, first: { ru: 0.2 } }));
    const m = mountPanel(store);
    expect(source(m).props.value).toBe('ru');
    expect(m.byPath('/materials/0/ru').props.value).toBe('0,2');
    choose(m, source(m), 'line:nivel_bajo');
    expect(mat(store)).toMatchObject({ piezometric: 'nivel_bajo' });
    expect(mat(store).ru ?? null).toBeNull();
    expect(m.byPath('/materials/0/ru').props.disabled).toBe(true);
    expect(m.byPath('/materials/0/ru').props.value).toBe('');
    store.undo();
    expect(mat(store).ru).toBe(0.2);
    expect(mat(store).piezometric ?? null).toBeNull();
  });

  it('un archivo con un id que el modelo no tiene lo muestra («no existe») y se puede cambiar', () => {
    const store = createEditorStore(docWith({ named: true, first: { piezometric: 'fantasma' } }));
    const m = mountPanel(store);
    expect(source(m).props.value).toBe('line:fantasma');
    expect(clean(textOf(optionNode(m, 'line:fantasma')))).toContain('no existe en el modelo');
    choose(m, source(m), 'default');
    expect(mat(store).piezometric ?? null).toBeNull();
  });

  it('Esc en el selector descarta el borrador (volver a lo que tiene el modelo)', () => {
    const store = createEditorStore(docWith({ named: true }));
    const m = mountPanel(store);
    choose(m, source(m), 'ru'); // borrador
    expect(source(m).props.value).toBe('ru');
    press(m, source(m), 'Escape');
    expect(source(m).props.value).toBe('default');
  });

  it('con desembalse rápido solo la línea por defecto y «seco» están habilitadas; las demás dicen por qué', () => {
    const m = mountPanel(createEditorStore(docWith({ named: true, rapid: 'duncan_3_stage' })));
    expect(options(m)).toEqual([['default', false], ['line:nivel_alto', true], ['line:nivel_bajo', true], ['dry', false], ['grid:g1', true], ['ru', true]]);
    expect(optionNode(m, 'grid:g1').props.title).toBe(V10_TEXT.rapidOnlyDefault);
  });
});

// ───────────────────────── Hu ─────────────────────────

describe('Hu (F10.3)', () => {
  const HU = 'Material m1: Hu';

  it('se escribe con la línea por defecto: un número de 0 a 1 o «auto»; vacío lo quita', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    expect(byName(m, HU).props.disabled).toBeFalsy();
    fill(m, '/materials/0/hu', '0,8');
    expect(mat(store).hu).toBe(0.8);
    expect(store.getState().doc.version).toBe('0.10');
    fill(m, '/materials/0/hu', 'auto');
    expect(mat(store).hu).toBe('auto');
    fill(m, '/materials/0/hu', '');
    expect(mat(store).hu ?? null).toBeNull();
    noErrors(store);
  });

  it('fuera de [0, 1] da el error con el rango y no se guarda; Esc vuelve al valor del modelo', () => {
    const store = createEditorStore(docWith({ first: { hu: 0.5 } }));
    const m = mountPanel(store);
    expect(m.byPath('/materials/0/hu').props.value).toBe('0,5');
    type(m, m.byPath('/materials/0/hu'), '1,5');
    expect(m.byPath('/materials/0/hu').props['aria-invalid']).toBe(true);
    expect(m.text()).toContain('Hu: debe estar entre 0 y 1, o escribir «auto»');
    blur(m, m.byPath('/materials/0/hu'));
    expect(mat(store).hu).toBe(0.5);
    press(m, m.byPath('/materials/0/hu'), 'Escape');
    expect(m.byPath('/materials/0/hu').props.value).toBe('0,5');
  });

  it('con una línea con nombre también; con seco, grilla o ru queda deshabilitado y dice por qué', () => {
    const store = createEditorStore(docWith({ named: true }));
    const m = mountPanel(store);
    choose(m, source(m), 'line:nivel_alto');
    expect(byName(m, HU).props.disabled).toBeFalsy();
    fill(m, '/materials/0/hu', '0,6');
    expect(mat(store).hu).toBe(0.6);
    // Cambiar a seco quita Hu en el mismo paso: la combinación no se puede armar.
    choose(m, source(m), 'dry');
    expect(mat(store).hu ?? null).toBeNull();
    expect(byName(m, HU).props.disabled).toBe(true);
    expect(clean(textOf(testId(m, 'hu-blocked')!))).toBe(`${V10_TEXT.huOnlyLine}.`);
    expect(String(byName(m, HU).props['aria-describedby']).split(' ')).toContain(testId(m, 'hu-blocked')!.props.id);
    choose(m, source(m), 'grid:g1');
    expect(byName(m, HU).props.disabled).toBe(true);
    noErrors(store);
  });

  it('un material no drenado lo muestra deshabilitado (F10.3) y, sin línea por defecto, también', () => {
    const undrained = mountPanel(createEditorStore(docWith({ first: { model: 'undrained', undrained_strength: 40 } })));
    expect(byName(undrained, HU).props.disabled).toBe(true);
    expect(clean(textOf(testId(undrained, 'hu-blocked')!))).toBe(`${V10_TEXT.huUndrained}.`);
    const d = docWith();
    d.water = { unit_weight: 9.81 };
    const noLine = mountPanel(createEditorStore(d));
    expect(byName(noLine, HU).props.disabled).toBe(true);
    expect(clean(textOf(testId(noLine, 'hu-blocked')!))).toBe(`${V10_TEXT.huNoLine}.`);
  });

  it('un Hu que ya traía el archivo no queda atrapado en un campo deshabilitado: se puede vaciar', () => {
    const store = createEditorStore(docWith({ first: { piezometric: 'dry', hu: 0.5 } }));
    const m = mountPanel(store);
    expect(byName(m, HU).props.disabled).toBeFalsy();
    fill(m, '/materials/0/hu', '');
    expect(mat(store).hu ?? null).toBeNull();
  });
});

// ───────────────────────── B̄ ─────────────────────────

describe('B̄ y «su peso genera exceso» (F10.5)', () => {
  const BBAR = 'Material m1: B̄';
  const FILL = 'Material m1: Su peso genera exceso (B̄)';

  it('B̄ de 0 a 1: se escribe y se quita; fuera de rango da su error', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    fill(m, '/materials/0/bbar', '0,6');
    expect(mat(store).bbar).toBe(0.6);
    expect(store.getState().doc.version).toBe('0.10');
    type(m, m.byPath('/materials/0/bbar'), '2');
    expect(m.text()).toContain('B̄: debe estar entre 0 y 1');
    blur(m, m.byPath('/materials/0/bbar'));
    expect(mat(store).bbar).toBe(0.6);
    fill(m, '/materials/0/bbar', '');
    expect(mat(store).bbar ?? null).toBeNull();
    noErrors(store);
  });

  it('un material no drenado muestra B̄ deshabilitado con su motivo', () => {
    const m = mountPanel(createEditorStore(docWith({ first: { model: 'undrained', undrained_strength: 40 } })));
    expect(byName(m, BBAR).props.disabled).toBe(true);
    expect(clean(textOf(testId(m, 'bbar-blocked')!))).toBe(`${V10_TEXT.bbarUndrained}.`);
  });

  it('la casilla «su peso genera exceso»: marcada es `bbar_fill: true`; desmarcada quita el campo', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    expect(byName(m, FILL).props.checked).toBe(false);
    check(m, byName(m, FILL), true);
    expect(mat(store).bbar_fill).toBe(true);
    expect(store.getState().doc.version).toBe('0.10');
    check(m, byName(m, FILL), false);
    expect('bbar_fill' in mat(store)).toBe(false);
    noErrors(store);
  });

  it('con desembalse rápido: «su peso genera exceso» queda deshabilitada, y B̄ solo con el método «B̄»', () => {
    const duncan = mountPanel(createEditorStore(docWith({ rapid: 'duncan_3_stage' })));
    expect(byName(duncan, FILL).props.disabled).toBe(true);
    expect(clean(textOf(testId(duncan, 'fill-blocked')!))).toBe(`${V10_TEXT.fillRapid}.`);
    expect(byName(duncan, BBAR).props.disabled).toBe(true);
    expect(clean(textOf(testId(duncan, 'bbar-blocked')!))).toBe(`${V10_TEXT.bbarDrawdownStages}.`);
    const bbarMethod = mountPanel(createEditorStore(docWith({ rapid: 'bbar' })));
    expect(byName(bbarMethod, BBAR).props.disabled).toBeFalsy();
    expect(byName(bbarMethod, FILL).props.disabled).toBe(true);
  });
});

// ───────────────────────── Envolvente R ─────────────────────────

describe('envolvente R del desembalse (E20b §1, E20c §2-3)', () => {
  const BOX = 'Material m1: Definir la envolvente R del desembalse';

  it('se muestra en Mohr-Coulomb y no en los demás modelos', () => {
    expect(testId(mountPanel(createEditorStore(docWith())), 'drawdown-block')).toBeDefined();
    for (const first of [
      { model: 'undrained', undrained_strength: 40 },
      { model: 'hoek_brown', ucs: 30000, gsi: 50, mi: 10, disturbance: 0.7 },
    ] as Partial<Material>[]) {
      expect(mountPanel(createEditorStore(docWith({ first }))).find((n) => n.props['data-path'] === '/materials/0/drawdown'), String(first.model)).toBeUndefined();
    }
  });

  it('sin desembalse en el análisis la casilla está deshabilitada y dice dónde activarlo', () => {
    const m = mountPanel(createEditorStore(docWith()));
    expect(byName(m, BOX).props.disabled).toBe(true);
    expect(clean(textOf(testId(m, 'drawdown-blocked')!))).toBe(`${V10_TEXT.drawdownNoAnalysis}.`);
    expect(String(byName(m, BOX).props['aria-describedby']).split(' ')).toContain(testId(m, 'drawdown-blocked')!.props.id);
  });

  it('con el método B̄ también está deshabilitada, y dice que ese método lee B̄', () => {
    const m = mountPanel(createEditorStore(docWith({ rapid: 'bbar' })));
    expect(byName(m, BOX).props.disabled).toBe(true);
    expect(clean(textOf(testId(m, 'drawdown-blocked')!))).toBe(`${V10_TEXT.drawdownBbarMethod}.`);
  });

  it('al marcarla pide c_R y φ_R (no los inventa) y entra al modelo cuando están; desmarcarla la quita', () => {
    const store = createEditorStore(docWith({ rapid: 'duncan_3_stage' }));
    const m = mountPanel(store);
    expect(byName(m, BOX).props.disabled).toBeFalsy();
    check(m, byName(m, BOX), true);
    expect(mat(store).drawdown ?? null).toBeNull();
    expect(m.byPath('/materials/0/drawdown/c_r').props.value).toBe('');
    expect(testId(m, 'material-pending')).toBeDefined();
    fill(m, '/materials/0/drawdown/c_r', '25');
    expect(mat(store).drawdown ?? null).toBeNull();
    fill(m, '/materials/0/drawdown/phi_r', '16');
    expect(mat(store).drawdown).toEqual({ c_r: 25, phi_r: 16 });
    expect(store.getState().doc.version).toBe('0.10');
    expect(testId(m, 'material-pending')).toBeUndefined();
    noErrors(store);
    check(m, byName(m, BOX), false);
    expect(mat(store).drawdown ?? null).toBeNull();
    noErrors(store);
  });

  it('c_R ≥ 0 y 0 ≤ φ_R < 90: un valor fuera de rango no se guarda y el error dice el rango', () => {
    const store = createEditorStore(docWith({ rapid: 'usace_2_stage', first: { drawdown: { c_r: 25, phi_r: 16 } } }));
    const m = mountPanel(store);
    expect(m.byPath('/materials/0/drawdown/c_r').props.value).toBe('25');
    fill(m, '/materials/0/drawdown/phi_r', '90');
    expect(mat(store).drawdown).toEqual({ c_r: 25, phi_r: 16 });
    expect(m.text()).toContain('Ángulo de fricción de la envolvente R, φ_R: debe ser igual o mayor que 0 y menor que 90');
    fill(m, '/materials/0/drawdown/c_r', '-1');
    expect(m.text()).toContain('Cohesión de la envolvente R, c_R: debe ser igual o mayor que 0');
  });

  it('con envolvente R la fuente queda en la línea por defecto: el selector está deshabilitado y dice por qué', () => {
    const m = mountPanel(createEditorStore(docWith({ rapid: 'duncan_3_stage', first: { drawdown: { c_r: 25, phi_r: 16 } } })));
    expect(source(m).props.value).toBe('default');
    expect(source(m).props.disabled).toBe(true);
    expect(clean(textOf(testId(m, 'source-locked')!))).toBe(`${V10_TEXT.drawdownOnlyDefault}.`);
    expect(byName(m, 'Material m1: Hu').props.disabled).toBe(true);
  });

  it('no se puede definir con otra fuente, con Hu, con B̄ ni con juntas o anisotropía: la casilla dice cuál es el estorbo', () => {
    const reason = (first: Partial<Material>): string => clean(textOf(testId(mountPanel(createEditorStore(docWith({ rapid: 'duncan_3_stage', first }))), 'drawdown-blocked')!));
    expect(reason({ piezometric: 'dry' })).toBe(`${V10_TEXT.drawdownSource}.`);
    expect(reason({ ru: 0.1 })).toBe(`${V10_TEXT.drawdownSource}.`);
    expect(reason({ hu: 0.5 })).toBe(`${V10_TEXT.drawdownHu}.`);
    expect(reason({ joints: [JOINT] })).toBe(`${V10_TEXT.drawdownJointsAnisotropy}.`);
    expect(reason({ anisotropy: [[-90, 1], [90, 1]] })).toBe(`${V10_TEXT.drawdownJointsAnisotropy}.`);
  });

  it('con la envolvente puesta, «Agregar una familia de juntas» y la anisotropía quedan deshabilitadas con el motivo (E20c §2)', () => {
    const store = createEditorStore(docWith({ rapid: 'duncan_3_stage', first: { drawdown: { c_r: 25, phi_r: 16 } } }));
    const m = mountPanel(store);
    const add = m.byLabel('Material m1: agregar una familia de juntas');
    expect(add.props.disabled).toBe(true);
    expect(add.props.title).toBe(V10_TEXT.drawdownJoints);
    expect(byName(m, 'Material m1: Modular la resistencia según la inclinación de la base').props.disabled).toBe(true);
    expect(clean(textOf(testId(m, 'anisotropy-blocked')!))).toBe(`${V10_TEXT.drawdownAnisotropy}.`);
  });
});

// ───────────────────────── Material nuevo ─────────────────────────

describe('formulario de material nuevo', () => {
  it('trae el mismo selector, con el prefijo «Nuevo material», y el material nace con la fuente elegida', () => {
    const store = createEditorStore(docWith({ named: true }));
    const m = mountNew(store);
    const select = byName(m, 'Nuevo material: Fuente de la presión de poros');
    expect(select.props.value).toBe('default');
    choose(m, select, 'line:nivel_alto');
    type(m, byName(m, 'Nuevo material: Hu'), '0,7');
    type(m, byName(m, 'Nuevo material: B̄'), '0,5');
    m.act(() => m.byText('button', 'Agregar material').props.onClick());
    expect(mat(store, 2)).toMatchObject({ id: 'm3', piezometric: 'nivel_alto', hu: 0.7, bbar: 0.5 });
    noErrors(store);
  });

  it('elegir ru sin escribirlo deja «Agregar material» deshabilitado; con el valor, lo habilita', () => {
    const store = createEditorStore(docWith());
    const m = mountNew(store);
    choose(m, byName(m, 'Nuevo material: Fuente de la presión de poros'), 'ru');
    expect(m.byText('button', 'Agregar material').props.disabled).toBe(true);
    type(m, byName(m, 'Nuevo material: Coeficiente de presión de poros ru'), '0,25');
    expect(m.byText('button', 'Agregar material').props.disabled).toBe(false);
  });
});

// ───────────────────────── Accesibilidad y punteros ─────────────────────────

describe('accesibilidad y punteros JSON', () => {
  const states: Array<[string, ModelDoc]> = [
    ['sin campos de la v0.10', docWith()],
    ['con líneas y grillas en el modelo', docWith({ named: true })],
    ['línea con nombre, Hu y B̄', docWith({ named: true, first: { piezometric: 'nivel_alto', hu: 'auto', bbar: 0.4, bbar_fill: true } })],
    ['seco', docWith({ first: { piezometric: 'dry' } })],
    ['ru', docWith({ first: { ru: 0.2 } })],
    ['no drenado', docWith({ first: { model: 'undrained', undrained_strength: 40 } })],
    ['desembalse de tres etapas con envolvente R', docWith({ rapid: 'duncan_3_stage', first: { drawdown: { c_r: 25, phi_r: 16 } } })],
    ['desembalse con el método B̄', docWith({ rapid: 'bbar', first: { bbar: 0.3 } })],
  ];
  it.each(states)('%s: cada control tiene nombre único, las ayudas enlazadas existen y cada grupo tiene nombre', (_name, doc) => {
    expect(a11yProblems(mountPanel(createEditorStore(doc)))).toEqual([]);
  });

  it('también con errores a la vista y en el formulario de material nuevo', () => {
    const store = createEditorStore(docWith({ named: true }));
    const m = mountPanel(store);
    type(m, m.byPath('/materials/0/hu'), '9');
    type(m, m.byPath('/materials/0/bbar'), '9');
    expect(a11yProblems(m)).toEqual([]);
    const fresh = mountNew(createEditorStore(docWith({ named: true })));
    expect(a11yProblems(fresh)).toEqual([]);
    expect(controls(fresh).every((c) => c.name.startsWith('Nuevo material'))).toBe(true);
  });

  it('cada campo de la v0.10 lleva su puntero JSON (`data-path`), el de las incidencias de la validación', () => {
    const m = mountPanel(createEditorStore(docWith({ rapid: 'duncan_3_stage', first: { drawdown: { c_r: 25, phi_r: 16 } } })));
    const paths = m.nodes.map((n) => n.props['data-path']).filter((p): p is string => typeof p === 'string' && p.startsWith('/materials/0/'));
    expect(paths).toEqual(expect.arrayContaining(['/materials/0/piezometric', '/materials/0/hu', '/materials/0/bbar', '/materials/0/bbar_fill', '/materials/0/drawdown', '/materials/0/drawdown/c_r', '/materials/0/drawdown/phi_r']));
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('los grupos nuevos no agregan leyendas a la tarjeta: la única leyenda es la suya', () => {
    const m = mountPanel(createEditorStore(docWith({ rapid: 'duncan_3_stage', first: { drawdown: { c_r: 25, phi_r: 16 } } })));
    const cards = m.nodes.filter((n) => n.type === 'fieldset' && String(n.props.className).split(' ').includes('ep-card'));
    expect(cards.map((card) => descendants(card).filter((n) => n.type === 'legend').map((l) => clean(textOf(l))))).toEqual([['Material m1'], ['Material m2']]);
  });

  it('la nota de rangos del pie nombra las reglas de la v0.10', () => {
    for (const text of ['Hu en [0, 1] o «auto»', 'B̄ en [0, 1]', 'c_R ≥ 0 y φ_R en [0, 90)', 'una sola fuente de presión']) expect(MATERIAL_RANGES_NOTE).toContain(text);
  });
});
