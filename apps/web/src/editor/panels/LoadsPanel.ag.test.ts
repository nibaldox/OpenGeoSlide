// Cargas `udl` con exceso de presión de poros (briefs/10_CONTRATOS_AG.md F10.5, F10.10 y E20b §1; pista WEB-mat): «genera exceso (B̄)» en el formulario y
// en el panel de cargas (el panel real sobre `hookHarness.ts` y el almacén real, con el motor simulado). En una carga lineal la opción no aparece.
import { createElement, useSyncExternalStore, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('./hookHarness')).hookOverrides }));

import type { Load } from '../../engine/types';
import { makeDoc } from '../canvas/fakeStore';
import { createEditorStore } from '../state';
import { validateLocal } from '../state/validateLocal';
import type { EditorStore, ModelDoc } from '../types';
import { loadFromForm, loadToForm, loadsEqual, setUdlExcess, type LoadForm } from './forms';
import { changeEvent, mount, type HostNode, type Mounted } from './hookHarness';
import { LoadsPanel } from './LoadsPanel';
import { DocEpochContext } from './useStoreSelector';
import { EXCESS_TEXT, excessBlockedReason, NO_WATER_V10 } from './waterV10Form';

const UDL: Load = { type: 'udl', id: 'u1', x1: 5, x2: 15, q: 20 };
const LINE: Load = { type: 'line', id: 'l1', x: 10, p: 30, angle: 0 };
const ctx = { xRange: [0, 60] as [number, number], otherIds: [], index: 0 };

describe('formulario de la carga distribuida', () => {
  it('una udl sin el campo da el formulario de siempre (sin clave `excess`) y la misma carga de vuelta', () => {
    const form = loadToForm(UDL);
    expect('excess' in form).toBe(false);
    const r = loadFromForm(form, ctx);
    expect(r.ok && r.value).toEqual(UDL);
    expect(r.ok && 'excess_pore_pressure' in r.value).toBe(false);
  });

  it('excess_pore_pressure entra al formulario y sale igual, también un `false` que ya traía (neutro: se conserva)', () => {
    for (const excess of [true, false]) {
      const load: Load = { ...UDL, excess_pore_pressure: excess };
      const form = loadToForm(load);
      expect((form as { excess?: boolean }).excess).toBe(excess);
      const r = loadFromForm(form, ctx);
      expect(r.ok && r.value).toEqual(load);
    }
  });

  it('`null` es ausente', () => {
    expect('excess' in loadToForm({ ...UDL, excess_pore_pressure: null })).toBe(false);
  });

  it('marcar la casilla es `true`; desmarcarla quita el campo (no deja un `false` que subiría la versión)', () => {
    const on = setUdlExcess(loadToForm(UDL) as Extract<LoadForm, { type: 'udl' }>, true);
    expect((on as { excess?: boolean }).excess).toBe(true);
    const off = setUdlExcess(on, false);
    expect('excess' in off).toBe(false);
    const r = loadFromForm(off, ctx);
    expect(r.ok && 'excess_pore_pressure' in r.value).toBe(false);
  });

  it('una carga lineal no tiene el campo: el formulario no lo lleva y el valor no lo escribe', () => {
    const form = loadToForm({ ...LINE, excess_pore_pressure: true } as unknown as Load);
    expect('excess' in form).toBe(false);
    const r = loadFromForm(form, ctx);
    expect(r.ok && 'excess_pore_pressure' in r.value).toBe(false);
  });

  it('loadsEqual ve el campo nuevo (sin esto, cambiar la casilla no se confirmaría)', () => {
    expect(loadsEqual(UDL, { ...UDL, excess_pore_pressure: true })).toBe(false);
    expect(loadsEqual(UDL, { ...UDL, excess_pore_pressure: false })).toBe(false);
    expect(loadsEqual({ ...UDL, excess_pore_pressure: null }, UDL)).toBe(true);
    expect(loadsEqual({ ...UDL, excess_pore_pressure: true }, { ...UDL, excess_pore_pressure: true })).toBe(true);
  });

  it('con desembalse rápido la opción queda bloqueada, y sin él no', () => {
    expect(excessBlockedReason(NO_WATER_V10)).toBeNull();
    for (const m of ['duncan_3_stage', 'usace_2_stage', 'bbar'] as const) expect(excessBlockedReason({ ...NO_WATER_V10, rapidDrawdown: m })).toBe(EXCESS_TEXT.rapid);
  });
});

// ───────────────────────── Panel ─────────────────────────

function EpochHost({ store, children }: { store: EditorStore; children: ReactNode }) {
  const epoch = useSyncExternalStore(store.subscribe, () => store.getState().docEpoch);
  return createElement(DocEpochContext as never, { value: epoch }, children);
}
const mountPanel = (store: EditorStore): Mounted => mount(() => createElement(EpochHost as never, { store }, createElement(LoadsPanel as never, { store })));
const textOf = (n: HostNode | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();
const check = (m: Mounted, node: { props: Record<string, any> }, on: boolean): void => m.act(() => node.props.onChange({ target: { checked: on } }));
const testId = (m: Mounted, id: string): HostNode | undefined => m.find((n) => n.props['data-testid'] === id);
const load = (store: EditorStore, i = 0): Load => store.getState().doc.loads![i] as Load;

function docWith(loads: Load[], rapid?: 'duncan_3_stage' | 'usace_2_stage' | 'bbar'): ModelDoc {
  const d = structuredClone(makeDoc()) as unknown as ModelDoc;
  d.loads = loads;
  if (rapid) d.analysis = { ...d.analysis, rapid_drawdown: { method: rapid, piezometric_line_before: [[0, 12], [60, 12]] } };
  return d;
}

const BOX = (n: number): string => `Carga ${n}: Genera exceso de presión de poros (B̄)`;
const boxByName = (m: Mounted, name: string): HostNode => {
  const nodes = m.nodes;
  const input = nodes.find((n) => {
    if (n.type !== 'input' || n.props.type !== 'checkbox') return false;
    const label = nodes.find((l) => l.type === 'label' && l.props.htmlFor === n.props.id);
    return label !== undefined && clean(textOf(label)) === name;
  });
  if (!input) throw new Error(`sin casilla «${name}»`);
  return input;
};

describe('panel de cargas: «genera exceso (B̄)» (F10.5, F10.10)', () => {
  it('una carga distribuida la tiene, con su puntero JSON y la casilla desmarcada si el campo falta', () => {
    const m = mountPanel(createEditorStore(docWith([UDL])));
    const box = boxByName(m, BOX(1));
    expect(box.props.checked).toBe(false);
    expect(box.props['data-path']).toBe('/loads/0/excess_pore_pressure');
    expect(m.text()).toContain('B̄ del material de la base');
  });

  it('una carga lineal no la tiene', () => {
    const m = mountPanel(createEditorStore(docWith([LINE])));
    expect(m.find((n) => n.props['data-path'] === '/loads/0/excess_pore_pressure')).toBeUndefined();
    expect(m.text()).not.toContain('Genera exceso de presión de poros');
  });

  it('con las dos cargas, solo la distribuida', () => {
    const m = mountPanel(createEditorStore(docWith([LINE, UDL])));
    expect(m.nodes.filter((n) => n.props['data-path'] === '/loads/1/excess_pore_pressure')).toHaveLength(1);
    expect(m.nodes.filter((n) => n.props['data-path'] === '/loads/0/excess_pore_pressure')).toHaveLength(0);
  });

  it('marcarla escribe `excess_pore_pressure: true` en un solo paso y sube la versión a 0.10; deshacer lo quita', () => {
    const store = createEditorStore({ ...docWith([UDL]), version: '0.9' });
    const m = mountPanel(store);
    check(m, boxByName(m, BOX(1)), true);
    expect(load(store)).toMatchObject({ excess_pore_pressure: true });
    expect(store.getState().doc.version).toBe('0.10');
    expect(boxByName(m, BOX(1)).props.checked).toBe(true);
    expect(validateLocal(store.getState().doc).filter((i) => i.severity === 'error')).toEqual([]);
    store.undo();
    expect('excess_pore_pressure' in load(store)).toBe(false);
    expect(store.getState().doc.version).toBe('0.9');
  });

  it('desmarcarla quita el campo', () => {
    const store = createEditorStore(docWith([{ ...UDL, excess_pore_pressure: true }]));
    const m = mountPanel(store);
    expect(boxByName(m, BOX(1)).props.checked).toBe(true);
    check(m, boxByName(m, BOX(1)), false);
    expect('excess_pore_pressure' in load(store)).toBe(false);
  });

  it('con desembalse rápido queda deshabilitada y dice por qué; una ya marcada se puede desmarcar', () => {
    const blocked = mountPanel(createEditorStore(docWith([UDL], 'duncan_3_stage')));
    expect(boxByName(blocked, BOX(1)).props.disabled).toBe(true);
    const note = testId(blocked, 'excess-blocked')!;
    expect(clean(textOf(note))).toBe(`${EXCESS_TEXT.rapid}.`);
    expect(String(boxByName(blocked, BOX(1)).props['aria-describedby']).split(' ')).toContain(note.props.id);
    const marked = createEditorStore(docWith([{ ...UDL, excess_pore_pressure: true }], 'duncan_3_stage'));
    const m = mountPanel(marked);
    expect(boxByName(m, BOX(1)).props.disabled).toBeFalsy();
    check(m, boxByName(m, BOX(1)), false);
    expect('excess_pore_pressure' in load(marked)).toBe(false);
  });

  it('cambiar otro campo de la carga no pierde el exceso', () => {
    const store = createEditorStore(docWith([{ ...UDL, excess_pore_pressure: true }]));
    const m = mountPanel(store);
    m.act(() => m.byPath('/loads/0/q').props.onChange(changeEvent('25')));
    m.act(() => m.byPath('/loads/0/q').props.onBlur());
    expect(load(store)).toMatchObject({ q: 25, excess_pore_pressure: true });
  });

  it('cada casilla tiene un nombre único y sus ayudas enlazadas existen', () => {
    const m = mountPanel(createEditorStore(docWith([UDL, { ...UDL, id: 'u2', excess_pore_pressure: true }], 'bbar')));
    const ids = new Set(m.nodes.map((n) => n.props.id).filter((id): id is string => typeof id === 'string'));
    for (const n of m.nodes) {
      const value = n.props['aria-describedby'] as string | undefined;
      if (value !== undefined) for (const id of value.split(/\s+/)) expect(ids.has(id), `${id} en <${n.type}>`).toBe(true);
    }
    expect(boxByName(m, BOX(1))).not.toBe(boxByName(m, BOX(2)));
  });
});
