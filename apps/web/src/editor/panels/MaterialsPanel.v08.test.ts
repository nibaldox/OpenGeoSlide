// Panel de materiales de la v0.8 (briefs/07_CONTRATOS_M1.md F8.11; brief M1-1 W-A, puntos 1 a 6 y 10), con el panel real sobre el
// renderizador mínimo (`hookHarness.ts`) y el almacén real: se elige un modelo, se escribe en un campo, se pulsa un botón y se mira el modelo.
//  - Barton-Bandis y curva τ–σ′n desde el selector, con su borrador o su comando;
//  - la tabla de la curva y la de la moduladora: agregar, quitar, bloqueo de las filas pendientes y Esc;
//  - la residual, las juntas (hasta 4, con su resumen) y la exclusión de juntas y moduladora;
//  - accesibilidad de cada estado: nombre de cada control, `aria-describedby` que existe, tablas con encabezados y gráficos con nombre.
import { createElement, useSyncExternalStore, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('./hookHarness')).hookOverrides }));

import type { JointSpec, Material, Point } from '../../engine/types';
import { makeDoc } from '../canvas/fakeStore';
import { createEditorStore } from '../state';
import { validateLocal } from '../state/validateLocal';
import type { EditorStore, ModelDoc } from '../types';
import { JOINTS_AND_ANISOTROPY_TEXT, ROWS_PENDING_NOTE, ROWS_PENDING_REASON, getPendingDrafts, hasPendingDrafts, jointSummary, jointSummaryPending, unitLabels } from './forms';
import { changeEvent, keyEvent, mount, type HostNode, type Mounted } from './hookHarness';
import { ANISOTROPY_HELP, ANISOTROPY_SLOPEW_NOTE, JOINTS_HELP, RESIDUAL_HELP } from './MaterialV08';
import { MATERIAL_RANGES_NOTE, MaterialsPanel, NewMaterial } from './MaterialsPanel';
import { DocEpochContext } from './useStoreSelector';

type Node = { props: Record<string, any> };

const CURVE: Point[] = [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]];
const ANISOTROPY: Point[] = [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]];
const JOINT_BB: JointSpec = { dip: 35, dip_direction: 'right', a: 10, b: 20, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } };
const JOINT_MC: JointSpec = { dip: 70, dip_direction: 'left', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30, residual: { cohesion: 0, friction_angle: 24 } } };
const JOINT_CURVE: JointSpec = { dip: 50, dip_direction: 'left', a: 0, b: 90, strength: { model: 'shear_normal', strength_curve: CURVE } };

/** El modelo de prueba del lienzo (materiales `m1` y `m2`, Mohr-Coulomb), con `m1` reemplazado si se pide. */
function docWith(first?: Partial<Material>, version: ModelDoc['version'] = '0.8'): ModelDoc {
  const d = structuredClone(makeDoc()) as unknown as ModelDoc;
  if (first) {
    const base: Material = first.model && first.model !== 'mohr_coulomb' ? { id: 'm1', name: 'Arcilla', model: first.model, unit_weight: 18 } : (d.materials[0] as Material);
    d.materials = [{ ...base, ...first }, d.materials[1] as Material];
    d.version = version;
  }
  return d;
}

function EpochHost({ store, children }: { store: EditorStore; children: ReactNode }) {
  const epoch = useSyncExternalStore(store.subscribe, () => store.getState().docEpoch);
  return createElement(DocEpochContext as never, { value: epoch }, children);
}
const mountPanel = (store: EditorStore): Mounted => mount(() => createElement(EpochHost as never, { store }, createElement(MaterialsPanel as never, { store })));

const textOf = (n: HostNode | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();
const type = (m: Mounted, node: Node, value: string): void => m.act(() => node.props.onChange(changeEvent(value)));
const blur = (m: Mounted, node: Node): void => m.act(() => node.props.onBlur());
const press = (m: Mounted, node: Node, key: string): void => m.act(() => node.props.onKeyDown(keyEvent(key)));
const check = (m: Mounted, node: Node, on: boolean): void => m.act(() => node.props.onChange({ target: { checked: on } }));
const choose = (m: Mounted, node: Node, value: string): void => m.act(() => node.props.onChange(changeEvent(value)));
const click = (m: Mounted, node: Node): void => m.act(() => node.props.onClick());
/** Escribe y confirma (sale del campo). El nodo se vuelve a buscar: tras escribir, el árbol es otro. */
const fill = (m: Mounted, path: string, value: string): void => {
  type(m, m.byPath(path), value);
  blur(m, m.byPath(path));
};
const mat = (store: EditorStore, i = 0): Material => store.getState().doc.materials[i] as Material;
const testId = (m: Mounted, id: string): HostNode | undefined => m.find((n) => n.props['data-testid'] === id);

/** Control (`input` o `select`) cuyo nombre accesible es `name`: por `<label for>`, por la etiqueta que lo envuelve o por `aria-label`. */
function byName(m: Mounted, name: string): HostNode {
  const found = controls(m).find((c) => c.name === name);
  if (!found) throw new Error(`sin control con el nombre «${name}». Hay: ${controls(m).map((c) => c.name).join(' | ')}`);
  return found.node;
}

interface Control {
  node: HostNode;
  name: string;
}

/** Todos los `input` y `select` del árbol con su nombre accesible. */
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
      // En una etiqueta que envuelve el control, el nombre es su texto sin el de las opciones de un `select`.
      const wrapText = wrap ? clean(wrap.children.filter((c) => typeof c === 'string' || c.type !== 'select').map(textOf).join('')) : undefined;
      return { node, name: clean(aria ?? (forLabel ? textOf(forLabel) : (wrapText ?? ''))) };
    });
}

/**
 * Comprobaciones de accesibilidad del árbol (lo que axe mira en un formulario, sin navegador): nombre de cada control, sin repetidos;
 * cada id de `aria-describedby` y `aria-labelledby` existe; cada tabla tiene título, encabezados de columna y de fila; cada gráfico es
 * una imagen con nombre y descripción; cada `fieldset` tiene leyenda.
 */
function a11yProblems(m: Mounted): string[] {
  const problems: string[] = [];
  const nodes = m.nodes;
  const ids = new Set(nodes.map((n) => n.props.id).filter((id): id is string => typeof id === 'string'));
  const all = controls(m);
  for (const c of all) if (c.name === '') problems.push(`control sin nombre: <${c.node.type} data-path="${c.node.props['data-path'] ?? ''}">`);
  const names = all.map((c) => c.name).filter((n) => n !== '');
  // Los botones de opción de un mismo grupo comparten el grupo, no el nombre; aquí no hay ninguno.
  for (const dup of new Set(names.filter((n, i) => names.indexOf(n) !== i))) problems.push(`nombre repetido: «${dup}»`);
  for (const n of nodes) {
    for (const attr of ['aria-describedby', 'aria-labelledby'] as const) {
      const value = n.props[attr] as string | undefined;
      if (value === undefined) continue;
      for (const id of value.split(/\s+/)) if (!ids.has(id)) problems.push(`${attr} apunta a un id que no existe: ${id} (en <${n.type}>)`);
    }
    if (n.type === 'button' && clean(n.props['aria-label'] ?? textOf(n)) === '') problems.push('botón sin nombre');
    // WCAG 2.5.3 (axe `label-content-name-mismatch`): el nombre accesible de un botón contiene su texto visible.
    if (n.type === 'button' && typeof n.props['aria-label'] === 'string' && !clean(n.props['aria-label']).toLowerCase().includes(clean(textOf(n)).toLowerCase())) {
      problems.push(`el nombre «${n.props['aria-label']}» no contiene el texto visible «${clean(textOf(n))}»`);
    }
    if (n.type === 'table') {
      const inside = (tag: string): HostNode[] => descendants(n).filter((x) => x.type === tag);
      if (inside('caption').length !== 1 || clean(textOf(inside('caption')[0]!)) === '') problems.push('tabla sin título (<caption>)');
      const head = inside('th').filter((th) => th.props.scope === 'col');
      if (head.length < 2) problems.push('tabla sin encabezados de columna');
      // Un encabezado sin texto visible debe llevar uno para lectores de pantalla.
      for (const th of head) if (clean(textOf(th)) === '') problems.push('encabezado de columna vacío');
    }
    if (n.type === 'svg') {
      if (n.props.role !== 'img') problems.push('gráfico sin role="img"');
      const kids = descendants(n);
      if (!kids.some((k) => k.type === 'title' && clean(textOf(k)) !== '')) problems.push('gráfico sin <title>');
      if (!kids.some((k) => k.type === 'desc' && clean(textOf(k)) !== '')) problems.push('gráfico sin <desc>');
    }
    // Un grupo tiene nombre: su `<legend>` o el título que enlaza con `aria-labelledby` (los grupos de dentro de la tarjeta de un material).
    if (n.type === 'fieldset') {
      const legend = n.children.some((c) => typeof c !== 'string' && c.type === 'legend' && clean(textOf(c)) !== '');
      const labelledBy = nodes.find((x) => typeof n.props['aria-labelledby'] === 'string' && x.props.id === n.props['aria-labelledby']);
      if (!legend && !(labelledBy && clean(textOf(labelledBy)) !== '')) problems.push('fieldset sin nombre (ni leyenda ni aria-labelledby)');
    }
  }
  const bodies = nodes.filter((n) => n.type === 'table' && String(n.props.className).includes('ep-pair-table'));
  for (const t of bodies) {
    for (const tr of descendants(t).filter((x) => x.type === 'tr').slice(1)) {
      if (!tr.children.some((c) => typeof c !== 'string' && c.type === 'th' && c.props.scope === 'row')) problems.push('fila de tabla sin encabezado de fila');
    }
  }
  return problems;
}
const descendants = (n: HostNode): HostNode[] => n.children.flatMap((c) => (typeof c === 'string' ? [] : [c, ...descendants(c)]));

// ───────────────────────── Barton-Bandis ─────────────────────────

describe('Barton-Bandis desde el selector (F8.2)', () => {
  it('el selector ofrece «Barton-Bandis» y «Curva τ–σ′n»', () => {
    const m = mountPanel(createEditorStore(docWith()));
    const options = descendants(byName(m, 'Material m1: Modelo')).filter((n) => n.type === 'option').map((o) => [o.props.value, textOf(o)]);
    expect(options).toEqual([
      ['mohr_coulomb', 'Mohr-Coulomb'],
      ['undrained', 'No drenado (Su)'],
      ['hoek_brown', 'Hoek-Brown'],
      ['shansep', 'SHANSEP'],
      ['barton_bandis', 'Barton-Bandis'],
      ['shear_normal', 'Curva τ–σ′n'],
    ]);
  });

  it('elegirlo es un borrador (faltan JRC y JCS): φr parte de φ, y al completarlo entra al modelo en un solo paso', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    choose(m, byName(m, 'Material m1: Modelo'), 'barton_bandis');
    expect(mat(store).model).toBe('mohr_coulomb'); // todavía no se escribió nada
    expect(byName(m, 'Material m1: Modelo').props.value).toBe('barton_bandis');
    expect(m.byPath('/materials/0/phi_r').props.value).toBe('25');
    expect(hasPendingDrafts(store)).toBe(true);
    expect(getPendingDrafts(store)).toEqual(['Material m1']);
    expect(testId(m, 'material-pending')).toBeDefined();
    // Los campos de Mohr-Coulomb ya no están.
    expect(m.find((n) => n.props['data-path'] === '/materials/0/cohesion')).toBeUndefined();

    fill(m, '/materials/0/jrc', '8');
    expect(mat(store).model).toBe('mohr_coulomb');
    fill(m, '/materials/0/jcs', '50000');
    expect(mat(store)).toMatchObject({ id: 'm1', model: 'barton_bandis', phi_r: 25, jrc: 8, jcs: 50000 });
    expect('cohesion' in mat(store)).toBe(false);
    expect(store.getState().doc.version).toBe('0.8');
    expect(hasPendingDrafts(store)).toBe(false);
    expect(validateLocal(store.getState().doc).filter((i) => i.severity === 'error')).toEqual([]);
    store.undo();
    expect(mat(store)).toMatchObject({ model: 'mohr_coulomb', cohesion: 10, friction_angle: 25 });
  });

  it('cada campo tiene su unidad, su ayuda y su error con el rango', () => {
    const store = createEditorStore(docWith({ model: 'barton_bandis', phi_r: 28, jrc: 8, jcs: 50000 }));
    const m = mountPanel(store);
    expect(controls(m).map((c) => c.name)).toEqual(
      expect.arrayContaining(['Material m1: Ángulo de fricción residual φr (°)', 'Material m1: Coeficiente de rugosidad JRC', 'Material m1: Resistencia de las paredes JCS (kPa)']),
    );
    expect(m.text()).toContain('en kPa (no en MPa): 50 MPa son 50000 kPa');
    type(m, m.byPath('/materials/0/jrc'), '25');
    const jrc = m.byPath('/materials/0/jrc');
    expect(jrc.props['aria-invalid']).toBe(true);
    expect(m.text()).toContain('Coeficiente de rugosidad JRC: debe estar entre 0 y 20');
    blur(m, jrc);
    expect(mat(store).jrc).toBe(8); // no se guardó
    press(m, m.byPath('/materials/0/jrc'), 'Escape');
    expect(m.byPath('/materials/0/jrc').props.value).toBe('8');
  });

  it('muestra la envolvente en un gráfico con su tabla de respaldo, y un aviso mientras los valores no sirven', () => {
    const store = createEditorStore(docWith({ model: 'barton_bandis', phi_r: 28, jrc: 8, jcs: 50000 }));
    const m = mountPanel(store);
    const chart = testId(m, 'barton-bandis-chart')!;
    expect(textOf(chart)).toContain('Envolvente de Barton-Bandis con φr = 28°, JRC = 8 y JCS = 50000 kPa');
    expect(descendants(chart).filter((n) => n.type === 'tr')).toHaveLength(7);
    type(m, m.byPath('/materials/0/jcs'), '');
    expect(testId(m, 'barton-bandis-chart')).toBeUndefined();
    expect(m.text()).toContain('El gráfico de Barton-Bandis se dibuja cuando sus valores son válidos.');
  });

  it('en imperial la unidad y la ayuda de JCS cambian', () => {
    const d = docWith({ model: 'barton_bandis', phi_r: 28, jrc: 8, jcs: 1_000_000 });
    d.units = 'imperial';
    const m = mountPanel(createEditorStore(d));
    expect(controls(m).map((c) => c.name)).toContain('Material m1: Resistencia de las paredes JCS (psf)');
    expect(m.text()).toContain('en psf (no en ksi)');
  });

  it('un material nuevo de Barton-Bandis se agrega con sus tres valores', () => {
    const store = createEditorStore(docWith());
    const m = mount(() => createElement(EpochHost as never, { store }, createElement(NewMaterial as never, { store, ids: ['m1', 'm2'], units: 'SI', initiallyOpen: true })));
    choose(m, byName(m, 'Nuevo material: Modelo'), 'barton_bandis');
    expect(m.byText('button', 'Agregar material').props.disabled).toBe(true);
    type(m, byName(m, 'Nuevo material: Ángulo de fricción residual φr (°)'), '30');
    type(m, byName(m, 'Nuevo material: Coeficiente de rugosidad JRC'), '10');
    type(m, byName(m, 'Nuevo material: Resistencia de las paredes JCS (kPa)'), '80000');
    expect(a11yProblems(m)).toEqual([]);
    click(m, m.byText('button', 'Agregar material'));
    expect(mat(store, 2)).toMatchObject({ id: 'm3', model: 'barton_bandis', phi_r: 30, jrc: 10, jcs: 80000 });
  });
});

// ───────────────────────── Curva τ–σ′n ─────────────────────────

describe('curva τ–σ′n: tabla y gráfico (F8.3)', () => {
  const curveDoc = (): ModelDoc => docWith({ model: 'shear_normal', strength_curve: CURVE });
  const cell = (m: Mounted, row: number, col: 0 | 1): HostNode => m.byPath(`/materials/0/strength_curve/${row}/${col}`);
  const curve = (store: EditorStore): Point[] => mat(store).strength_curve as Point[];
  const add = (m: Mounted, row: number): HostNode => m.byLabel(`Material m1: Curva τ–σ′n, agregar una fila después de la fila ${row}`);
  const remove = (m: Mounted, row: number): HostNode => m.byLabel(`Material m1: Curva τ–σ′n, quitar la fila ${row}`);

  it('desde Mohr-Coulomb, elegir «Curva τ–σ′n» es un comando: la recta de dos puntos con la misma resistencia', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    choose(m, byName(m, 'Material m1: Modelo'), 'shear_normal');
    expect(mat(store).model).toBe('shear_normal');
    expect(curve(store)[0]).toEqual([0, 10]);
    expect(curve(store)[1]![1]).toBeCloseTo(10 + 100 * Math.tan((25 * Math.PI) / 180), 9);
    expect(hasPendingDrafts(store)).toBe(false);
    expect(cell(m, 0, 1).props.value).toBe('10');
    store.undo();
    expect(mat(store).model).toBe('mohr_coulomb');
  });

  it('la tabla tiene una fila por punto, con sus nombres, y el gráfico la describe', () => {
    const m = mountPanel(createEditorStore(curveDoc()));
    expect(m.nodes.filter((n) => typeof n.props['data-path'] === 'string' && n.props['data-path'].startsWith('/materials/0/strength_curve/'))).toHaveLength(10);
    expect(cell(m, 2, 0).props['aria-label']).toBe('Material m1: Curva τ–σ′n, fila 3, σ′n');
    expect(cell(m, 2, 1).props['aria-label']).toBe('Material m1: Curva τ–σ′n, fila 3, τ');
    const table = m.find((n) => n.type === 'table' && String(n.props.className).includes('ep-pair-table'))!;
    expect(descendants(table).filter((n) => n.type === 'th' && n.props.scope === 'col').map((th) => clean(textOf(th)))).toEqual(['#', 'σ′n (kPa)', 'τ (kPa)', 'Acciones']);
    expect(textOf(testId(m, 'curve-chart')!)).toContain('Curva τ–σ′n de 5 puntos, de σ′n = 0 kPa (τ = 0) a σ′n = 1000 kPa (τ = 351,7).');
  });

  it('editar una celda y salir del campo la guarda; Intro también', () => {
    const store = createEditorStore(curveDoc());
    const m = mountPanel(store);
    type(m, cell(m, 1, 1), '1,5');
    expect(curve(store)[1]).toEqual([1, 1.4]);
    blur(m, cell(m, 1, 1));
    expect(curve(store)[1]).toEqual([1, 1.5]);
    type(m, cell(m, 4, 1), '360');
    press(m, cell(m, 4, 1), 'Enter');
    expect(curve(store)[4]).toEqual([1000, 360]);
  });

  it('Ctrl+Intro no se cancela en la celda: lo recibe el atajo «Comprobar»', () => {
    const m = mountPanel(createEditorStore(curveDoc()));
    const e = keyEvent('Enter', { ctrlKey: true });
    m.act(() => cell(m, 0, 0).props.onKeyDown(e));
    expect(e.defaultPrevented).toBe(false);
    const plain = keyEvent('Enter');
    m.act(() => cell(m, 0, 0).props.onKeyDown(plain));
    expect(plain.defaultPrevented).toBe(true);
  });

  it('«Agregar» pone una fila a medio camino (o después de la última) y «Quitar» la saca; cada uno es un paso', () => {
    const store = createEditorStore(curveDoc());
    const m = mountPanel(store);
    click(m, add(m, 3));
    expect(curve(store)).toHaveLength(6);
    expect(curve(store)[3]).toEqual([55, 32.2842]);
    click(m, add(m, 6));
    expect(curve(store)[6]).toEqual([1900, 351.66]);
    click(m, remove(m, 7));
    click(m, remove(m, 4));
    expect(curve(store)).toEqual(CURVE);
    store.undo();
    expect(curve(store)).toHaveLength(6);
  });

  it('no se puede bajar de 2 filas ni pasar de 100', () => {
    const two = createEditorStore(docWith({ model: 'shear_normal', strength_curve: [[0, 0], [100, 50]] }));
    const m = mountPanel(two);
    expect(remove(m, 1).props.disabled).toBe(true);
    expect(remove(m, 1).props.title).toBe('Mínimo 2 filas');
    const full = createEditorStore(docWith({ model: 'shear_normal', strength_curve: Array.from({ length: 100 }, (_, i): Point => [i, i]) }));
    const f = mountPanel(full);
    const addLast = f.byLabel('Material m1: Curva τ–σ′n, agregar una fila después de la fila 100');
    expect(addLast.props.disabled).toBe(true);
    expect(addLast.props.title).toBe('La tabla admite hasta 100 filas');
  });

  it('con una fila que no se puede aplicar, «Agregar» y «Quitar» quedan deshabilitados, con el motivo y la nota enlazada', () => {
    const store = createEditorStore(curveDoc());
    const m = mountPanel(store);
    type(m, cell(m, 2, 0), '0,5'); // menor que la fila anterior: σ′n ya no crece
    for (const b of [add(m, 1), remove(m, 1), add(m, 5), remove(m, 5)]) {
      expect(b.props.disabled).toBe(true);
      expect(b.props.title).toBe(ROWS_PENDING_REASON);
      expect(b.props['aria-describedby']).toBeTruthy();
    }
    const note = testId(m, 'rows-pending-note')!;
    expect(note.props.id).toBe(add(m, 1).props['aria-describedby']);
    expect(m.text()).toContain(ROWS_PENDING_NOTE);
    expect(m.text()).toContain('Curva τ–σ′n: σ′n debe ser estrictamente creciente de una fila a la siguiente');
    expect(cell(m, 2, 0).props['aria-invalid']).toBe(true);
    // La celda inválida enlaza la lista de errores de la tabla.
    const errorsId = cell(m, 2, 0).props['aria-describedby'] as string;
    expect(m.find((n) => n.props.id === errorsId && n.props.role === 'alert')).toBeDefined();
    blur(m, cell(m, 2, 0));
    expect(curve(store)).toEqual(CURVE); // el modelo no cambió
    expect(hasPendingDrafts(store)).toBe(true);
    expect(testId(m, 'curve-chart')).toBeUndefined();
    // Un clic forzado en el botón deshabilitado tampoco cambia el modelo.
    click(m, add(m, 1));
    expect(curve(store)).toEqual(CURVE);
    // Esc descarta el borrador y libera los botones.
    press(m, cell(m, 2, 0), 'Escape');
    expect(cell(m, 2, 0).props.value).toBe('10');
    expect(add(m, 1).props.disabled).toBe(false);
    expect(m.text()).not.toContain(ROWS_PENDING_NOTE);
    expect(hasPendingDrafts(store)).toBe(false);
  });

  it('una curva nueva (desde Hoek-Brown no hay equivalente) es un borrador con una fila por llenar', () => {
    const store = createEditorStore(docWith({ model: 'hoek_brown', ucs: 30000, gsi: 50, mi: 10, disturbance: 0.7 }));
    const m = mountPanel(store);
    choose(m, byName(m, 'Material m1: Modelo'), 'shear_normal');
    expect(mat(store).model).toBe('hoek_brown');
    expect([cell(m, 0, 0).props.value, cell(m, 0, 1).props.value, cell(m, 1, 0).props.value]).toEqual(['0', '0', '']);
    type(m, cell(m, 1, 0), '200');
    type(m, cell(m, 1, 1), '120');
    blur(m, cell(m, 1, 1));
    expect(mat(store)).toMatchObject({ model: 'shear_normal', strength_curve: [[0, 0], [200, 120]] });
    expect('ucs' in mat(store)).toBe(false);
  });
});

// ───────────────────────── Moduladora ─────────────────────────

describe('moduladora «Anisotropía por inclinación de la base» (F8.4)', () => {
  const box = (m: Mounted): HostNode => byName(m, 'Material m1: Modular la resistencia según la inclinación de la base');
  const cell = (m: Mounted, row: number, col: 0 | 1): HostNode => m.byPath(`/materials/0/anisotropy/${row}/${col}`);

  it('está en Mohr-Coulomb, no drenado y SHANSEP, y no en Hoek-Brown, Barton-Bandis ni la curva', () => {
    const has = (first?: Partial<Material>): boolean => testId(mountPanel(createEditorStore(docWith(first))), 'anisotropy-block') !== undefined;
    expect(has()).toBe(true);
    expect(has({ model: 'undrained', undrained_strength: 40 })).toBe(true);
    expect(has({ model: 'shansep', shansep: { ratio: 0.25, ocr: 2 } })).toBe(true);
    const others = createEditorStore({ ...docWith({ model: 'hoek_brown', ucs: 30000, gsi: 50, mi: 10, disturbance: 0.7 }), materials: [
      { id: 'm1', name: 'a', model: 'hoek_brown', unit_weight: 25, ucs: 30000, gsi: 50, mi: 10, disturbance: 0.7 },
      { id: 'm2', name: 'b', model: 'barton_bandis', unit_weight: 25, phi_r: 28, jrc: 8, jcs: 50000 },
    ] });
    const m = mountPanel(others);
    expect(m.nodes.filter((n) => n.props['data-testid'] === 'anisotropy-block')).toHaveLength(0);
  });

  it('al marcar la casilla entra con f = 1 en todo el rango; la tabla se edita y al desmarcarla sale del modelo', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    expect(box(m).props.checked).toBe(false);
    check(m, box(m), true);
    expect(mat(store).anisotropy).toEqual([[-90, 1], [90, 1]]);
    expect(store.getState().doc.version).toBe('0.8');
    click(m, m.byLabel('Material m1: Anisotropía por inclinación de la base, agregar una fila después de la fila 1'));
    expect(mat(store).anisotropy).toEqual([[-90, 1], [0, 1], [90, 1]]);
    type(m, cell(m, 1, 1), '0,6');
    blur(m, cell(m, 1, 1));
    expect(mat(store).anisotropy).toEqual([[-90, 1], [0, 0.6], [90, 1]]);
    expect(textOf(testId(m, 'anisotropy-chart')!)).toContain('con f entre 0,6 y 1');
    check(m, box(m), false);
    expect('anisotropy' in mat(store)).toBe(false);
  });

  it('la ayuda explica el signo de α y la nota de SLOPE/W aparece con la tabla (E18a §3)', () => {
    const m = mountPanel(createEditorStore(docWith({ anisotropy: ANISOTROPY })));
    const text = m.text();
    expect(ANISOTROPY_HELP).toContain('α es positiva donde la base baja en el sentido del deslizamiento (el escarpe) y negativa donde sube, hacia el pie');
    expect(text).toContain(ANISOTROPY_HELP);
    expect(text).toContain('En Mohr-Coulomb, f multiplica la cohesión c y el ángulo de fricción φ en grados (no tan φ).');
    expect(ANISOTROPY_SLOPEW_NOTE).toContain('Si trae la función de SLOPE/W, revise el signo de α');
    expect(clean(textOf(testId(m, 'anisotropy-slopew-note')!))).toBe(ANISOTROPY_SLOPEW_NOTE);
    // La casilla enlaza su ayuda.
    const noteId = box(m).props['aria-describedby'] as string;
    expect(clean(textOf(m.find((n) => n.props.id === noteId)!))).toContain(ANISOTROPY_HELP);
  });

  it('el efecto que se explica es el del modelo: Su en no drenado y en SHANSEP', () => {
    expect(mountPanel(createEditorStore(docWith({ model: 'undrained', undrained_strength: 40, anisotropy: ANISOTROPY }))).text()).toContain('f multiplica Su después de aplicar el límite de Su');
    expect(mountPanel(createEditorStore(docWith({ model: 'shansep', shansep: { ratio: 0.25, ocr: 2 }, anisotropy: ANISOTROPY }))).text()).toContain('En SHANSEP, f multiplica Su.');
  });

  it('α no pasa de 90: en la última fila no cabe otra, y un valor fuera de rango no se guarda', () => {
    const store = createEditorStore(docWith({ anisotropy: ANISOTROPY }));
    const m = mountPanel(store);
    const addLast = m.byLabel('Material m1: Anisotropía por inclinación de la base, agregar una fila después de la fila 6');
    expect(addLast.props.disabled).toBe(true);
    type(m, cell(m, 5, 0), '95');
    blur(m, cell(m, 5, 0));
    expect(mat(store).anisotropy).toEqual(ANISOTROPY);
    expect(m.text()).toContain('Anisotropía: α debe estar entre −90° y 90°');
  });
});

// ───────────────────────── Residual ─────────────────────────

describe('resistencia residual en Mohr-Coulomb (F8.6)', () => {
  const box = (m: Mounted): HostNode => byName(m, 'Material m1: Definir la resistencia residual');

  it('solo la ofrece Mohr-Coulomb', () => {
    expect(testId(mountPanel(createEditorStore(docWith())), 'residual-block')).toBeDefined();
    expect(testId(mountPanel(createEditorStore({ ...docWith(), materials: [{ id: 'm1', name: 'a', model: 'undrained', unit_weight: 18, undrained_strength: 40 }] })), 'residual-block')).toBeUndefined();
  });

  it('al marcarla pide los dos valores (no los inventa) y entra al modelo cuando están; desmarcarla la quita', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    check(m, box(m), true);
    expect('residual' in mat(store)).toBe(false);
    expect(hasPendingDrafts(store)).toBe(true);
    expect(m.byPath('/materials/0/residual/cohesion').props.value).toBe('');
    fill(m, '/materials/0/residual/cohesion', '4');
    expect('residual' in mat(store)).toBe(false);
    fill(m, '/materials/0/residual/friction_angle', '18');
    expect(mat(store).residual).toEqual({ cohesion: 4, friction_angle: 18 });
    expect(hasPendingDrafts(store)).toBe(false);
    check(m, box(m), false);
    expect('residual' in mat(store)).toBe(false);
  });

  it('no admite una residual mayor que la de pico', () => {
    const store = createEditorStore(docWith({ residual: { cohesion: 4, friction_angle: 18 } }));
    const m = mountPanel(store);
    fill(m, '/materials/0/residual/cohesion', '11');
    expect(mat(store).residual).toEqual({ cohesion: 4, friction_angle: 18 });
    expect(m.text()).toContain('Cohesión residual c_r: debe ser igual o mayor que 0 y no mayor que la cohesión de pico');
  });

  it('la casilla enlaza la nota de cuándo se usa', () => {
    const m = mountPanel(createEditorStore(docWith()));
    const noteId = box(m).props['aria-describedby'] as string;
    expect(clean(textOf(m.find((n) => n.props.id === noteId)!))).toBe(RESIDUAL_HELP);
    expect(RESIDUAL_HELP).toContain('estado de resistencia «Residual» del panel «Análisis»');
  });
});

// ───────────────────────── Juntas ─────────────────────────

describe('juntas (F8.5)', () => {
  const addButton = (m: Mounted): HostNode => m.byLabel('Material m1: agregar una familia de juntas');
  const j = (k: number, suffix: string): string => `/materials/0/joints/${k}/${suffix}`;
  const summary = (m: Mounted, k: number): HostNode => testId(m, `joint-summary-${k}`)!;

  it('están en Mohr-Coulomb y en Hoek-Brown, y no en los demás modelos', () => {
    expect(testId(mountPanel(createEditorStore(docWith())), 'joints-block')).toBeDefined();
    expect(testId(mountPanel(createEditorStore({ ...docWith(), materials: [{ id: 'm1', name: 'a', model: 'hoek_brown', unit_weight: 25, ucs: 30000, gsi: 50, mi: 10, disturbance: 0.7 }] })), 'joints-block')).toBeDefined();
    for (const material of [
      { id: 'm1', name: 'a', model: 'undrained', unit_weight: 18, undrained_strength: 40 },
      { id: 'm1', name: 'a', model: 'shansep', unit_weight: 18, shansep: { ratio: 0.25, ocr: 2 } },
      { id: 'm1', name: 'a', model: 'barton_bandis', unit_weight: 25, phi_r: 28, jrc: 8, jcs: 50000 },
      { id: 'm1', name: 'a', model: 'shear_normal', unit_weight: 20, strength_curve: CURVE },
    ] as Material[]) {
      expect(testId(mountPanel(createEditorStore({ ...docWith(), materials: [material] })), 'joints-block'), material.model).toBeUndefined();
    }
  });

  it('una familia nueva es un borrador hasta tener buzamiento, sentido, ventana y resistencia; entonces entra al modelo', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    expect(m.text()).toContain(JOINTS_HELP);
    click(m, addButton(m));
    expect('joints' in mat(store)).toBe(false);
    expect(hasPendingDrafts(store)).toBe(true);
    expect(clean(textOf(summary(m, 0)))).toBe(jointSummaryPending(0));
    expect(summary(m, 0).props['data-state']).toBe('pending');
    // El sentido no trae valor por defecto: hay que elegirlo.
    const direction = byName(m, 'Material m1, familia 1: Buza hacia');
    expect(direction.props.value).toBe('');
    expect(direction.props['aria-invalid']).toBe(true);

    fill(m, j(0, 'dip'), '35');
    choose(m, byName(m, 'Material m1, familia 1: Buza hacia'), 'left');
    fill(m, j(0, 'a'), '10');
    fill(m, j(0, 'b'), '20');
    fill(m, j(0, 'strength/cohesion'), '2');
    expect('joints' in mat(store)).toBe(false);
    fill(m, j(0, 'strength/friction_angle'), '22');
    const expected: JointSpec = { dip: 35, dip_direction: 'left', a: 10, b: 20, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22 } };
    expect(mat(store).joints).toEqual([expected]);
    expect(store.getState().doc.version).toBe('0.8');
    expect(hasPendingDrafts(store)).toBe(false);
    expect(clean(textOf(summary(m, 0)))).toBe(jointSummary(expected, 0, unitLabels('SI')));
    expect(summary(m, 0).props['data-state']).toBe('ok');
    expect(validateLocal(store.getState().doc).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('el resumen de cada familia describe su grupo (se lee al entrar en él)', () => {
    const m = mountPanel(createEditorStore(docWith({ joints: [JOINT_BB, JOINT_MC] })));
    for (const k of [0, 1]) {
      const card = testId(m, `joint-${k}`)!;
      expect(card.type).toBe('fieldset');
      expect(card.props['aria-describedby']).toBe(summary(m, k).props.id);
    }
    expect(clean(textOf(summary(m, 0)))).toBe(jointSummary(JOINT_BB, 0, unitLabels('SI')));
    expect(clean(textOf(summary(m, 1)))).toContain('Familia 2: junta a 70° que buza hacia la izquierda.');
    const title = (card: HostNode): string => clean(textOf(m.find((n) => n.props.id === card.props['aria-labelledby'])!));
    expect(title(testId(m, 'joint-1')!)).toBe('Familia 2 de 2 de juntas');
    expect(title(testId(m, 'joints-block')!)).toBe('Juntas');
  });

  it('cambiar la ley muestra los campos de la ley nueva y guarda solo esos', () => {
    const store = createEditorStore(docWith({ joints: [JOINT_MC] }));
    const m = mountPanel(store);
    expect(m.find((n) => n.props['data-path'] === j(0, 'strength/jrc'))).toBeUndefined();
    choose(m, byName(m, 'Material m1, familia 1: Ley de la junta'), 'barton_bandis');
    expect(m.find((n) => n.props['data-path'] === j(0, 'strength/cohesion'))).toBeUndefined();
    expect(mat(store).joints).toEqual([JOINT_MC]); // borrador: faltan φr, JRC y JCS
    fill(m, j(0, 'strength/phi_r'), '26');
    fill(m, j(0, 'strength/jrc'), '6');
    fill(m, j(0, 'strength/jcs'), '40000');
    expect(mat(store).joints?.[0]?.strength).toEqual({ model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 });
    // A la curva: su tabla, con una fila por llenar.
    choose(m, byName(m, 'Material m1, familia 1: Ley de la junta'), 'shear_normal');
    type(m, m.byPath(j(0, 'strength/strength_curve/1/0')), '300');
    type(m, m.byPath(j(0, 'strength/strength_curve/1/1')), '140');
    blur(m, m.byPath(j(0, 'strength/strength_curve/1/1')));
    expect(mat(store).joints?.[0]?.strength).toEqual({ model: 'shear_normal', strength_curve: [[0, 0], [300, 140]] });
  });

  it('la residual de una junta Mohr-Coulomb: casilla y dos campos', () => {
    const store = createEditorStore(docWith({ joints: [{ ...JOINT_MC, strength: { model: 'mohr_coulomb', cohesion: 3, friction_angle: 30 } }] }));
    const m = mountPanel(store);
    check(m, byName(m, 'Material m1, familia 1: Definir la resistencia residual de la junta'), true);
    expect(mat(store).joints?.[0]?.strength.residual).toBeUndefined();
    fill(m, j(0, 'strength/residual/cohesion'), '1');
    fill(m, j(0, 'strength/residual/friction_angle'), '24');
    expect(mat(store).joints?.[0]?.strength.residual).toEqual({ cohesion: 1, friction_angle: 24 });
    fill(m, j(0, 'strength/residual/friction_angle'), '31');
    expect(mat(store).joints?.[0]?.strength.residual).toEqual({ cohesion: 1, friction_angle: 24 });
    expect(m.text()).toContain('Familia 1, ángulo de fricción residual φ_r: debe ser igual o mayor que 0, menor que 90 y no mayor que el ángulo de fricción de pico');
  });

  it('hasta 4 familias: con 4, «Agregar» queda deshabilitado con su motivo; «Quitar la familia» la saca del modelo', () => {
    const store = createEditorStore(docWith({ joints: [JOINT_BB, JOINT_MC, JOINT_CURVE, { ...JOINT_MC, dip: 12 }] }));
    const m = mountPanel(store);
    expect(addButton(m).props.disabled).toBe(true);
    expect(addButton(m).props.title).toBe('Un material admite hasta 4 familias de juntas');
    const reason = m.find((n) => n.props.id === addButton(m).props['aria-describedby'])!;
    expect(clean(textOf(reason))).toBe('Un material admite hasta 4 familias de juntas.');
    expect(clean(textOf(m.byLabel('Material m1: quitar la familia 2 de juntas')))).toBe('Quitar la familia 2');
    expect(clean(textOf(addButton(m)))).toBe('Agregar una familia de juntas');
    click(m, m.byLabel('Material m1: quitar la familia 2 de juntas'));
    expect(mat(store).joints).toEqual([JOINT_BB, JOINT_CURVE, { ...JOINT_MC, dip: 12 }]);
    expect(addButton(m).props.disabled).toBe(false);
    for (const k of [2, 1, 0]) click(m, m.byLabel(`Material m1: quitar la familia ${k + 1} de juntas`));
    expect('joints' in mat(store)).toBe(false);
  });

  it('un valor fuera de rango no se guarda y el error nombra la familia', () => {
    const store = createEditorStore(docWith({ joints: [JOINT_BB, JOINT_MC] }));
    const m = mountPanel(store);
    fill(m, j(1, 'dip'), '95');
    expect(mat(store).joints?.[1]?.dip).toBe(70);
    expect(m.text()).toContain('Familia 2, buzamiento: debe estar entre 0 y 90');
    expect(summary(m, 1).props['data-state']).toBe('pending');
    expect(summary(m, 0).props['data-state']).toBe('ok');
    fill(m, j(1, 'dip'), '60');
    expect(mat(store).joints?.[1]?.dip).toBe(60);
  });
});

// ───────────────────────── F8.7 ─────────────────────────

describe('juntas y moduladora no van juntas en un material (F8.7)', () => {
  it('con juntas, la casilla de la moduladora queda deshabilitada y dice por qué', () => {
    const m = mountPanel(createEditorStore(docWith({ joints: [JOINT_MC] })));
    const box = byName(m, 'Material m1: Modular la resistencia según la inclinación de la base');
    expect(box.props.disabled).toBe(true);
    const blocked = testId(m, 'anisotropy-blocked')!;
    expect(clean(textOf(blocked))).toBe(`${JOINTS_AND_ANISOTROPY_TEXT}.`);
    expect(String(box.props['aria-describedby']).split(' ')).toContain(blocked.props.id);
  });

  it('con la moduladora, «Agregar una familia de juntas» queda deshabilitado y dice por qué', () => {
    const store = createEditorStore(docWith({ anisotropy: ANISOTROPY }));
    const m = mountPanel(store);
    const add = m.byLabel('Material m1: agregar una familia de juntas');
    expect(add.props.disabled).toBe(true);
    expect(add.props.title).toBe(JOINTS_AND_ANISOTROPY_TEXT);
    expect(clean(textOf(testId(m, 'joints-blocked')!))).toBe(`${JOINTS_AND_ANISOTROPY_TEXT}.`);
    click(m, add);
    expect('joints' in mat(store)).toBe(false);
  });

  it('un archivo con las dos cosas se puede arreglar desde el panel: se desmarca la moduladora o se quitan las familias', () => {
    const store = createEditorStore(docWith({ joints: [JOINT_MC], anisotropy: ANISOTROPY }));
    const m = mountPanel(store);
    expect(m.text()).toContain(JOINTS_AND_ANISOTROPY_TEXT);
    const box = byName(m, 'Material m1: Modular la resistencia según la inclinación de la base');
    expect(box.props.disabled).toBe(false); // marcada: se puede desmarcar
    check(m, box, false);
    expect('anisotropy' in mat(store)).toBe(false);
    expect(mat(store).joints).toEqual([JOINT_MC]);
    expect(validateLocal(store.getState().doc).filter((i) => i.severity === 'error')).toEqual([]);
  });
});

// ───────────────────────── Accesibilidad ─────────────────────────

describe('accesibilidad del panel con cada capacidad (brief, punto 10)', () => {
  const states: Array<[string, ModelDoc]> = [
    ['sin campos de la v0.8', docWith()],
    ['Barton-Bandis', docWith({ model: 'barton_bandis', phi_r: 28, jrc: 8, jcs: 50000 })],
    ['curva τ–σ′n', docWith({ model: 'shear_normal', strength_curve: CURVE })],
    ['moduladora', docWith({ anisotropy: ANISOTROPY })],
    ['residual', docWith({ residual: { cohesion: 4, friction_angle: 18 } })],
    ['juntas de las tres leyes', docWith({ residual: { cohesion: 4, friction_angle: 18 }, joints: [JOINT_BB, JOINT_MC, JOINT_CURVE] })],
    ['Hoek-Brown con juntas', { ...docWith(), materials: [{ id: 'm1', name: 'Roca', model: 'hoek_brown', unit_weight: 26, ucs: 60000, gsi: 55, mi: 12, disturbance: 0.7, joints: [JOINT_BB, JOINT_MC] }] }],
    ['dos materiales con juntas (los nombres no se repiten entre tarjetas)', { ...docWith(), materials: [
      { id: 'm1', name: 'a', model: 'mohr_coulomb', unit_weight: 18, cohesion: 10, friction_angle: 25, joints: [JOINT_BB, JOINT_CURVE] },
      { id: 'm2', name: 'b', model: 'mohr_coulomb', unit_weight: 24, cohesion: 50, friction_angle: 35, joints: [JOINT_BB, JOINT_CURVE], residual: { cohesion: 1, friction_angle: 2 } },
    ] }],
  ];

  it.each(states)('%s: cada control tiene nombre, las ayudas enlazadas existen y las tablas y los gráficos están rotulados', (_name, doc) => {
    const m = mountPanel(createEditorStore(doc));
    expect(a11yProblems(m)).toEqual([]);
  });

  it('también con errores y filas pendientes a la vista', () => {
    const store = createEditorStore(docWith({ residual: { cohesion: 4, friction_angle: 18 }, joints: [JOINT_BB, JOINT_CURVE] }));
    const m = mountPanel(store);
    type(m, m.byPath('/materials/0/joints/1/strength/strength_curve/2/0'), '0,5');
    type(m, m.byPath('/materials/0/joints/0/strength/jrc'), '99');
    type(m, m.byPath('/materials/0/residual/cohesion'), '99');
    click(m, m.byLabel('Material m1: agregar una familia de juntas'));
    expect(a11yProblems(m)).toEqual([]);
    // Cada campo con error lo declara y enlaza su mensaje.
    for (const path of ['/materials/0/joints/0/strength/jrc', '/materials/0/residual/cohesion', '/materials/0/joints/2/dip']) {
      const field = m.byPath(path);
      expect(field.props['aria-invalid'], path).toBe(true);
      const ids = String(field.props['aria-describedby']).split(' ');
      expect(ids.some((id) => String(m.find((n) => n.props.id === id)?.props.className).includes('ep-error')), path).toBe(true);
    }
  });

  it('el formulario de material nuevo con la curva y con juntas', () => {
    const store = createEditorStore(docWith());
    const m = mount(() => createElement(EpochHost as never, { store }, createElement(NewMaterial as never, { store, ids: ['m1', 'm2'], units: 'SI', initiallyOpen: true })));
    click(m, m.byLabel('Nuevo material: agregar una familia de juntas'));
    expect(a11yProblems(m)).toEqual([]);
    choose(m, byName(m, 'Nuevo material: Modelo'), 'shear_normal');
    expect(a11yProblems(m)).toEqual([]);
    expect(controls(m).every((c) => c.name.startsWith('Nuevo material'))).toBe(true);
  });

  it('cada campo de la v0.8 lleva su puntero JSON (`data-path`), el mismo de las incidencias de la validación', () => {
    const m = mountPanel(createEditorStore(docWith({ residual: { cohesion: 4, friction_angle: 18 }, joints: [JOINT_BB, JOINT_MC, JOINT_CURVE] })));
    const paths = m.nodes.map((n) => n.props['data-path']).filter((p): p is string => typeof p === 'string' && p.startsWith('/materials/0/'));
    expect(paths).toEqual(
      expect.arrayContaining([
        '/materials/0/residual',
        '/materials/0/residual/cohesion',
        '/materials/0/residual/friction_angle',
        '/materials/0/anisotropy',
        '/materials/0/joints/0/dip',
        '/materials/0/joints/0/dip_direction',
        '/materials/0/joints/0/a',
        '/materials/0/joints/0/b',
        '/materials/0/joints/0/strength/model',
        '/materials/0/joints/0/strength/phi_r',
        '/materials/0/joints/0/strength/jrc',
        '/materials/0/joints/0/strength/jcs',
        '/materials/0/joints/1/strength/cohesion',
        '/materials/0/joints/1/strength/friction_angle',
        '/materials/0/joints/1/strength/residual',
        '/materials/0/joints/1/strength/residual/cohesion',
        '/materials/0/joints/1/strength/residual/friction_angle',
        '/materials/0/joints/2/strength/strength_curve/0/0',
        '/materials/0/joints/2/strength/strength_curve/4/1',
      ]),
    );
    expect(new Set(paths).size).toBe(paths.length);
  });

  // Los recorridos e2e de las fases anteriores enumeran los materiales con `fieldset.ep-card legend` (y `fieldset.ep-new legend` para el
  // formulario nuevo): los grupos de la v0.8 no agregan leyendas dentro de la tarjeta; se nombran con `aria-labelledby`.
  it('en la tarjeta de un material y en «Nuevo material», la única leyenda es la de la tarjeta', () => {
    const full = docWith({ residual: { cohesion: 4, friction_angle: 18 }, joints: [JOINT_BB, JOINT_MC, JOINT_CURVE] });
    const m = mountPanel(createEditorStore(full));
    const cards = m.nodes.filter((n) => n.type === 'fieldset' && String(n.props.className).split(' ').includes('ep-card'));
    expect(cards.length).toBe(full.materials.length);
    expect(cards.map((card) => descendants(card).filter((n) => n.type === 'legend').map((l) => clean(textOf(l))))).toEqual(full.materials.map((x) => [`Material ${x.id}`]));
    const store = createEditorStore(docWith());
    const fresh = mount(() => createElement(EpochHost as never, { store }, createElement(NewMaterial as never, { store, ids: ['m1', 'm2'], units: 'SI', initiallyOpen: true })));
    click(fresh, fresh.byLabel('Nuevo material: agregar una familia de juntas'));
    const form = fresh.nodes.find((n) => n.type === 'fieldset' && String(n.props.className).split(' ').includes('ep-new'))!;
    expect(descendants(form).filter((n) => n.type === 'legend')).toHaveLength(1);
    // Cada grupo de dentro sigue teniendo nombre.
    for (const [mounted, root] of [[m, cards[0]!], [fresh, form]] as const) {
      const groups = descendants(root).filter((n) => n.type === 'fieldset');
      expect(groups.length).toBeGreaterThan(2);
      for (const group of groups) {
        const named = mounted.find((x) => x.props.id === group.props['aria-labelledby']);
        expect(named && clean(textOf(named)), String(group.props['data-testid'])).toBeTruthy();
      }
    }
  });

  it('la nota de rangos del pie nombra las reglas de la v0.8', () => {
    for (const text of ['Barton-Bandis: φr mayor que 0 y menor que 70, JRC en [0, 20] y JCS mayor que 0', 'de 2 a 100 filas', 'de 2 a 50 filas', 'de 1 a 4 familias', 'ninguno mayor que el de pico']) {
      expect(MATERIAL_RANGES_NOTE).toContain(text);
    }
  });
});
