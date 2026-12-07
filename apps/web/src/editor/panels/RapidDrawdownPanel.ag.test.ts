// Panel de análisis: la entrada «Desembalse rápido» (E20b §1; briefs/AG_WEB_rd.md), con el panel real sobre el renderizador mínimo
// (`hookHarness.ts`) y el almacén real. Sigue el patrón de AnalysisPanel.v08.test.ts.
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('./hookHarness')).hookOverrides }));

import type { Material } from '../../engine/types';
import { saveOgsJson } from '../../io/ogsJson';
import { makeDoc } from '../canvas/fakeStore';
import { createEditorStore } from '../state';
import { validateLocal } from '../state/validateLocal';
import type { EditorStore, ModelDoc } from '../types';
import { AnalysisPanel } from './AnalysisPanel';
import { getPendingDrafts } from './forms';
import { changeEvent, mount, type HostNode, type Mounted } from './hookHarness';
import { DocEpochContext } from './useStoreSelector';

const textOf = (n: HostNode | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();

function docWith(edit: (d: ModelDoc) => void = () => {}): ModelDoc {
  const d = structuredClone(makeDoc()) as unknown as ModelDoc;
  edit(d);
  return d;
}
const mountPanel = (store: EditorStore): Mounted =>
  mount(() => createElement(DocEpochContext as never, { value: store.getState().docEpoch }, createElement(AnalysisPanel as never, { store })));

const PATH = '/analysis/rapid_drawdown';
const block = (m: Mounted): HostNode | undefined => m.find((n) => n.props['data-testid'] === 'rapid-drawdown');
const toggle = (m: Mounted): HostNode => m.byPath(PATH);
const methodRadio = (m: Mounted, value: string): HostNode => m.nodes.find((n) => n.type === 'input' && n.props.type === 'radio' && n.props.value === value && String(n.props['aria-describedby']).includes('-hint-'))!;
const rd = (store: EditorStore): unknown => store.getState().doc.analysis.rapid_drawdown;
const turnOn = (m: Mounted): void => m.act(() => toggle(m).props.onChange({ target: { checked: true } }));
const cell = (m: Mounted, i: number, axis: 'x' | 'y'): HostNode => m.byPath(`${PATH}/piezometric_line_before/${i}/${axis}`);
const type = (m: Mounted, node: HostNode, value: string): void => m.act(() => node.props.onChange(changeEvent(value)));
const commit = (m: Mounted, node: HostNode): void => m.act(() => node.props.onBlur());
const errorsOf = (store: EditorStore): string[] => validateLocal(store.getState().doc).filter((i) => i.severity === 'error').map((i) => i.text);

describe('desembalse rápido en el panel de análisis (E20b §1)', () => {
  it('es un grupo «Desembalse rápido», apagado por defecto y sin escribir nada en el modelo', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    expect(block(m)?.type).toBe('fieldset');
    expect(clean(textOf(block(m)!.children.find((c) => typeof c !== 'string' && c.type === 'legend')!))).toBe('Desembalse rápido');
    expect(toggle(m).props.type).toBe('checkbox');
    expect(toggle(m).props.checked).toBe(false);
    expect(m.nodes.some((n) => n.props['data-path'] === `${PATH}/method`)).toBe(false);
    expect(rd(store)).toBeUndefined();
  });

  it('al encender: Duncan de 3 etapas preseleccionado y una línea de antes válida sobre la de después; el archivo pasa a la 0.10', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    turnOn(m);
    const spec = rd(store) as { method: string; piezometric_line_before: number[][] };
    expect(spec.method).toBe('duncan_3_stage');
    // La de después es [[0, 8], [30, 8], [60, 6]]: la de antes tiene sus mismos x y queda por encima.
    expect(spec.piezometric_line_before.map((p) => p[0])).toEqual([0, 30, 60]);
    const after = [8, 8, 6];
    spec.piezometric_line_before.forEach((p, i) => expect(p[1]).toBeGreaterThan(after[i]!));
    expect(store.getState().doc.version).toBe('0.10');
    expect((JSON.parse(saveOgsJson(store.getState().doc)) as { version: string }).version).toBe('0.10');
    expect(errorsOf(store)).toEqual([]);
    expect(toggle(m).props.checked).toBe(true);
  });

  it('los tres métodos son del mismo grupo, con su explicación enlazada y el de Duncan marcado', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    turnOn(m);
    const inputs = ['duncan_3_stage', 'usace_2_stage', 'bbar'].map((v) => methodRadio(m, v));
    expect(inputs.map((r) => r.props.checked)).toEqual([true, false, false]);
    expect(new Set(inputs.map((r) => r.props.name)).size).toBe(1);
    const labels = m.nodes.filter((n) => n.type === 'label' && n.children.some((c) => typeof c !== 'string' && c.props.type === 'radio' && String(c.props['aria-describedby']).includes('-hint-')));
    expect(labels.map((l) => clean(textOf(l)))).toEqual(['Duncan, Wright y Wong (3 etapas)', 'USACE (2 etapas, envolvente de 1970)', 'B̄ (exceso de presión de poros)']);
    for (const r of inputs) {
      const note = m.find((n) => n.props.id === r.props['aria-describedby']);
      expect(note, String(r.props.value)).toBeDefined();
    }
    expect(clean(textOf(m.find((n) => n.props.id === inputs[0]!.props['aria-describedby'])!))).toContain('Recomendado por el USACE');
  });

  it('elegir otro método lo escribe y conserva la línea de antes', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    turnOn(m);
    const before = (rd(store) as { piezometric_line_before: unknown }).piezometric_line_before;
    m.act(() => methodRadio(m, 'usace_2_stage').props.onChange());
    expect(rd(store)).toEqual({ method: 'usace_2_stage', piezometric_line_before: before });
    m.act(() => methodRadio(m, 'bbar').props.onChange());
    expect((rd(store) as { method: string }).method).toBe('bbar');
    expect(methodRadio(m, 'bbar').props.checked).toBe(true);
    // Elegir el método que ya está marcado no suma un paso al historial.
    const steps = store.getState().history.past.length;
    m.act(() => methodRadio(m, 'bbar').props.onChange());
    expect(store.getState().history.past.length).toBe(steps);
  });

  it('apagarlo quita el campo (el archivo vuelve a su versión mínima) y deshacer lo devuelve', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    turnOn(m);
    m.act(() => toggle(m).props.onChange({ target: { checked: false } }));
    expect('rapid_drawdown' in store.getState().doc.analysis).toBe(false);
    expect((JSON.parse(saveOgsJson(store.getState().doc)) as { version: string }).version).toBe('0.2');
    store.undo();
    expect((rd(store) as { method: string }).method).toBe('duncan_3_stage');
  });

  it('la tabla de la línea de antes se edita y confirma; un valor inválido no se guarda y queda como borrador', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    turnOn(m);
    type(m, cell(m, 1, 'y'), '15,5');
    commit(m, cell(m, 1, 'y'));
    expect((rd(store) as { piezometric_line_before: number[][] }).piezometric_line_before[1]).toEqual([30, 15.5]);
    // x que no crece: no se guarda, el campo se marca y el borrador cuenta como pendiente.
    type(m, cell(m, 1, 'x'), '0');
    commit(m, cell(m, 1, 'x'));
    expect((rd(store) as { piezometric_line_before: number[][] }).piezometric_line_before[1]).toEqual([30, 15.5]);
    expect(cell(m, 1, 'x').props['aria-invalid']).toBe(true);
    expect(getPendingDrafts(store)).toContain('Desembalse rápido: línea de antes');
    m.act(() => cell(m, 1, 'x').props.onKeyDown({ key: 'Escape', preventDefault() {} }));
    expect(getPendingDrafts(store)).not.toContain('Desembalse rápido: línea de antes');
  });

  it('agregar y quitar puntos de la línea de antes; el mínimo es de 2', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    turnOn(m);
    m.act(() => m.byLabel('Agregar un punto a la línea de antes').props.onClick());
    expect((rd(store) as { piezometric_line_before: unknown[] }).piezometric_line_before).toHaveLength(4);
    m.act(() => m.byLabel('Quitar el punto 4 de la línea de antes').props.onClick());
    m.act(() => m.byLabel('Quitar el punto 3 de la línea de antes').props.onClick());
    expect((rd(store) as { piezometric_line_before: unknown[] }).piezometric_line_before).toHaveLength(2);
    expect(m.byLabel('Quitar el punto 1 de la línea de antes').props.disabled).toBe(true);
  });

  it('dice cuál es la línea de después (la del panel «Agua»); sin ella lo dice como error y navega a ella', () => {
    const withAfter = createEditorStore(docWith());
    const m1 = mountPanel(withAfter);
    turnOn(m1);
    const after = m1.find((n) => n.props['data-testid'] === 'rapid-drawdown-after')!;
    expect(clean(textOf(after))).toContain('Línea de después: la piezométrica del panel «Agua» (3 puntos)');
    expect(after.props.role).toBeUndefined();

    const noAfter = createEditorStore(docWith((d) => delete (d.water as { piezometric_line?: unknown }).piezometric_line));
    const m2 = mountPanel(noAfter);
    turnOn(m2);
    const missing = m2.find((n) => n.props['data-testid'] === 'rapid-drawdown-after')!;
    expect(clean(textOf(missing))).toContain('Falta la línea de después: cree la piezométrica en el panel «Agua»');
    expect(missing.props.role).toBe('alert');
    expect(errorsOf(noAfter)).toContain('con analysis.rapid_drawdown, water.piezometric_line es obligatoria (es la línea de después del desembalse)');
  });

  it('los errores del desembalse aparecen en el panel con el texto del motor: línea de antes bajo la de después', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    turnOn(m);
    type(m, cell(m, 1, 'y'), '2');
    commit(m, cell(m, 1, 'y'));
    const issues = m.find((n) => n.props['data-testid'] === 'rapid-drawdown-issues')!;
    expect(issues.props.role).toBe('alert');
    expect(clean(textOf(issues))).toContain('analysis.rapid_drawdown.piezometric_line_before queda por debajo de water.piezometric_line en x = 30 (2 < 8)');
  });

  it('lista las incompatibilidades del modelo: sismo, grieta y refuerzos', () => {
    const store = createEditorStore(docWith((d) => {
      d.analysis.seismic = { kh: 0.1, kv: 0 };
      d.analysis.tension_crack = { depth: 2, water_fill: 1 };
    }));
    const m = mountPanel(store);
    turnOn(m);
    const text = clean(textOf(m.find((n) => n.props['data-testid'] === 'rapid-drawdown-issues')!));
    expect(text).toContain('analysis.seismic con kh o kv distintos de 0 es incompatible con analysis.rapid_drawdown');
    expect(text).toContain('analysis.tension_crack es incompatible con analysis.rapid_drawdown');
  });

  it('sin errores del desembalse no hay lista de errores', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    turnOn(m);
    expect(m.find((n) => n.props['data-testid'] === 'rapid-drawdown-issues')).toBeUndefined();
  });

  it('con el desembalse, Janbu no se puede marcar y dice por qué; Bishop, Spencer y Morgenstern-Price sí', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    // Los cinco métodos del fieldset «Métodos», en el orden de la interfaz.
    const checkboxes = (): HostNode[] => {
      const group = m.find((n) => n.type === 'fieldset' && n.children.some((c) => typeof c !== 'string' && c.type === 'legend' && textOf(c) === 'Métodos'))!;
      const inputs: HostNode[] = [];
      const walk = (n: HostNode | string): void => {
        if (typeof n === 'string') return;
        if (n.type === 'input' && n.props.type === 'checkbox') inputs.push(n);
        n.children.forEach(walk);
      };
      walk(group);
      return inputs;
    };
    expect(checkboxes().map((c) => c.props.disabled)).toEqual([false, false, false, false, false]);
    turnOn(m);
    expect(checkboxes().map((c) => c.props.disabled)).toEqual([false, false, false, true, true]);
    const note = m.find((n) => n.props.id === checkboxes()[3]!.props['aria-describedby'])!;
    expect(clean(textOf(note))).toContain('"janbu_simplified" no se admite con analysis.rapid_drawdown (solo bishop, spencer y morgenstern_price)');
  });

  it('el desembalse con materiales que traen envolvente R es válido y la nota remite al panel «Materiales»', () => {
    const dd: Material = { id: 'm1', name: 'Arcilla', model: 'mohr_coulomb', unit_weight: 18, cohesion: 10, friction_angle: 25, drawdown: { c_r: 20, phi_r: 12 } };
    const store = createEditorStore(docWith((d) => {
      d.materials = [dd, d.materials[1]!];
      d.version = '0.10';
    }));
    const m = mountPanel(store);
    expect(errorsOf(store)).toContain('materials[0].drawdown exige analysis.rapid_drawdown');
    turnOn(m);
    expect(errorsOf(store)).toEqual([]);
    expect(clean(textOf(block(m)!))).toContain('panel «Materiales»');
  });
});
