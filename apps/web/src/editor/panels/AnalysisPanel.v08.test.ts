// Panel de análisis: «Estado de resistencia: Pico / Residual» (briefs/07_CONTRATOS_M1.md F8.6 y F8.11; brief M1-1 W-A, punto 6), con el
// panel real sobre el renderizador mínimo (`hookHarness.ts`) y el almacén real.
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), ...(await import('./hookHarness')).hookOverrides }));

import type { JointSpec, Material } from '../../engine/types';
import { saveOgsJson } from '../../io/ogsJson';
import { makeDoc } from '../canvas/fakeStore';
import { createEditorStore } from '../state';
import { validateLocal } from '../state/validateLocal';
import type { EditorStore, ModelDoc } from '../types';
import { AnalysisPanel } from './AnalysisPanel';
import { STRENGTH_STATE_NOTE } from './forms';
import { mount, type HostNode, type Mounted } from './hookHarness';

const JOINT_MC: JointSpec = { dip: 30, dip_direction: 'left', a: 10, b: 20, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22 } };
const textOf = (n: HostNode | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Modelo de prueba (materiales `m1` y `m2`, Mohr-Coulomb) con los materiales que se pidan. */
function docWith(materials?: Material[], analysis: Partial<ModelDoc['analysis']> = {}): ModelDoc {
  const d = structuredClone(makeDoc()) as unknown as ModelDoc;
  if (materials) {
    d.materials = materials;
    d.regions = d.regions.map((r, i) => ({ ...r, material: materials[Math.min(i, materials.length - 1)]!.id }));
  }
  d.analysis = { ...d.analysis, ...analysis };
  if (analysis.strength_state || materials) d.version = '0.8';
  return d;
}
const mountPanel = (store: EditorStore): Mounted => mount(() => createElement(AnalysisPanel as never, { store }));
const block = (m: Mounted): HostNode => m.find((n) => n.props['data-testid'] === 'strength-state')!;
const radios = (m: Mounted): HostNode[] => m.nodes.filter((n) => n.type === 'input' && n.props.type === 'radio');
const radio = (m: Mounted, value: 'peak' | 'residual'): HostNode => radios(m).find((n) => n.props.value === value)!;
const pick = (m: Mounted, value: 'peak' | 'residual'): void => m.act(() => radio(m, value).props.onChange());
const missing = (m: Mounted): HostNode | undefined => m.find((n) => n.props['data-testid'] === 'strength-state-missing');
const state = (store: EditorStore): unknown => store.getState().doc.analysis.strength_state;

const mc = (id: string, extra: Partial<Material> = {}): Material => ({ id, name: id, model: 'mohr_coulomb', unit_weight: 20, cohesion: 10, friction_angle: 30, ...extra });
const RESIDUAL = { cohesion: 2, friction_angle: 20 };

describe('estado de resistencia en el panel de análisis (F8.6)', () => {
  it('es un grupo «Estado de resistencia» con dos opciones, «Pico» marcada por defecto', () => {
    const m = mountPanel(createEditorStore(docWith()));
    expect(block(m).type).toBe('fieldset');
    expect(clean(textOf(block(m).children.find((c) => typeof c !== 'string' && c.type === 'legend')!))).toBe('Estado de resistencia');
    expect(radios(m).map((r) => [r.props.value, r.props.checked])).toEqual([['peak', true], ['residual', false]]);
    // Las dos opciones son del mismo grupo y cada una va dentro de su etiqueta.
    expect(new Set(radios(m).map((r) => r.props.name)).size).toBe(1);
    const labels = m.nodes.filter((n) => n.type === 'label' && n.children.some((c) => typeof c !== 'string' && c.props.type === 'radio'));
    expect(labels.map((l) => clean(textOf(l)))).toEqual(['Pico', 'Residual']);
    expect(radio(m, 'peak').props['data-path']).toBe('/analysis/strength_state');
  });

  it('la nota de F8.6 está junto al selector y las dos opciones la enlazan', () => {
    const m = mountPanel(createEditorStore(docWith()));
    const ids = String(radio(m, 'residual').props['aria-describedby']).split(' ');
    const note = m.find((n) => n.props.id === ids[0])!;
    expect(clean(textOf(note))).toContain(STRENGTH_STATE_NOTE);
    expect(STRENGTH_STATE_NOTE).toContain('Los materiales «No drenado (Su)», Hoek-Brown, SHANSEP y «Curva τ–σ′n» conservan su resistencia.');
    for (const id of ids) expect(m.find((n) => n.props.id === id), id).toBeDefined();
    expect(radio(m, 'peak').props['aria-describedby']).toBe(radio(m, 'residual').props['aria-describedby']);
  });

  it('nombra los materiales de este modelo que conservan su resistencia', () => {
    const materials: Material[] = [mc('lutita', { residual: RESIDUAL }), { id: 'arcilla', name: 'Arcilla', model: 'undrained', unit_weight: 18, undrained_strength: 40 }];
    const m = mountPanel(createEditorStore(docWith(materials)));
    expect(clean(textOf(block(m)))).toContain('En este modelo conservan su resistencia: «arcilla» (No drenado (Su)).');
    expect(clean(textOf(block(mountPanel(createEditorStore(docWith())))))).not.toContain('En este modelo conservan su resistencia');
  });

  it('con «Pico», avisa de lo que faltaría para «Residual», sin tono de error', () => {
    const m = mountPanel(createEditorStore(docWith()));
    const note = missing(m)!;
    expect(clean(textOf(note))).toBe('Para calcular con «Residual» falta la resistencia residual de el material «m1»; el material «m2». Defínala en el panel «Materiales».');
    expect(note.props.role).toBeUndefined();
    expect(note.props.className).toBe('ep-note small');
  });

  it('elegir «Residual» lo escribe en el modelo; si a una capa Mohr-Coulomb le falta la residual, es un error que la nombra', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    pick(m, 'residual');
    expect(state(store)).toBe('residual');
    expect(store.getState().doc.version).toBe('0.8');
    expect(radio(m, 'residual').props.checked).toBe(true);
    const note = missing(m)!;
    expect(note.props.role).toBe('alert');
    expect(note.props.className).toBe('ep-error');
    expect(clean(textOf(note))).toBe(
      'Estado de resistencia: con «Residual» falta la resistencia residual de el material «m1»; el material «m2». Defínala en el panel «Materiales» o vuelva a «Pico».',
    );
    expect(String(radio(m, 'residual').props['aria-describedby']).split(' ')).toContain(note.props.id);
    // La validación local lo rechaza con el mensaje del motor, uno por material.
    expect(validateLocal(store.getState().doc).filter((i) => i.severity === 'error').map((i) => [i.path, i.text])).toEqual([
      ['/materials/0/residual', 'materials[0].residual es obligatorio con analysis.strength_state "residual"'],
      ['/materials/1/residual', 'materials[1].residual es obligatorio con analysis.strength_state "residual"'],
    ]);
  });

  it('volver a «Pico» quita el campo: el archivo vuelve a su versión mínima', () => {
    const store = createEditorStore(docWith());
    const m = mountPanel(store);
    pick(m, 'residual');
    pick(m, 'peak');
    expect('strength_state' in store.getState().doc.analysis).toBe(false);
    expect((JSON.parse(saveOgsJson(store.getState().doc)) as { version: string }).version).toBe('0.2');
    // Elegir la opción que ya está marcada no escribe nada (no suma un paso al historial).
    const before = store.getState().history.past.length;
    pick(m, 'peak');
    expect(store.getState().history.past.length).toBe(before);
    store.undo();
    expect(state(store)).toBe('residual');
  });

  it('con todas las residuales definidas no hay aviso y «Residual» es válido', () => {
    const store = createEditorStore(docWith([mc('a', { residual: RESIDUAL, joints: [{ ...JOINT_MC, strength: { ...JOINT_MC.strength, residual: { cohesion: 0, friction_angle: 15 } } }] })]));
    const m = mountPanel(store);
    expect(missing(m)).toBeUndefined();
    pick(m, 'residual');
    expect(missing(m)).toBeUndefined();
    expect(validateLocal(store.getState().doc).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('una junta Mohr-Coulomb sin residual también cuenta', () => {
    const store = createEditorStore(docWith([mc('roca', { residual: RESIDUAL, joints: [JOINT_MC] })], { strength_state: 'residual' }));
    const m = mountPanel(store);
    expect(clean(textOf(missing(m)!))).toContain('falta la resistencia residual de la familia 1 de juntas del material «roca».');
    expect(validateLocal(store.getState().doc).find((i) => i.severity === 'error')?.text).toBe('materials[0].joints[0].strength.residual es obligatorio con analysis.strength_state "residual"');
  });

  it('un modelo sin capas Mohr-Coulomb no pide nada', () => {
    const store = createEditorStore(docWith([{ id: 'e', name: 'Estrato', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 }], { strength_state: 'residual' }));
    expect(missing(mountPanel(store))).toBeUndefined();
    expect(radio(mountPanel(store), 'residual').props.checked).toBe(true);
  });
});

describe('la nota de la grieta nombra los cuatro modelos no lineales (F8.7, E18b)', () => {
  const crackNote = (m: Mounted): string => clean(textOf(m.find((n) => n.props['data-testid'] === 'crack-f65-note')!));

  it('con Barton-Bandis o con la curva, la grieta usa una profundidad fija y lo dice', () => {
    for (const material of [
      { id: 'e', name: 'Estrato', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 },
      { id: 'e', name: 'Arcilla', model: 'shear_normal', unit_weight: 20, strength_curve: [[0, 0], [100, 50]] },
    ] as Material[]) {
      const m = mountPanel(createEditorStore(docWith([material], { tension_crack: { depth: 2, water_fill: 1 } })));
      expect(crackNote(m)).toBe('Con materiales Hoek-Brown, SHANSEP, Barton-Bandis o de curva τ–σ′n la grieta usa una profundidad fija (la profundidad automática de Rankine requiere c y φ constantes).');
    }
  });

  it('con Mohr-Coulomb y una junta Barton-Bandis no hay nota: las juntas no cuentan para esta regla', () => {
    const joint: JointSpec = { dip: 30, dip_direction: 'left', a: 10, b: 20, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } };
    const m = mountPanel(createEditorStore(docWith([mc('roca', { joints: [joint] })], { tension_crack: { depth: 'auto', water_fill: 1 } })));
    expect(m.find((n) => n.props['data-testid'] === 'crack-f65-note')).toBeUndefined();
  });
});
