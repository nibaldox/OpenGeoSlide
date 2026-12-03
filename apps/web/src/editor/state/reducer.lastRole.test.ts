// MB-E37.2 (R-S-02): quitar el último material con rol (sin uso) cuando otro material pasaría entonces a cumplir el criterio heredado (5000/45 en SI, o el id y el nombre reservados) se
// sigue rechazando, pero con un texto que nombra la causa en lugar del genérico `RIGID_RESERVED_TEXT`. El texto, singular y plural, sale de `bridge/rigidMaterial.ts`; el reductor lo muestra
// solo en ese caso. Quitar el muro cuando no hay ese suelo sigue funcionando.
import { describe, expect, it } from 'vitest';
import { lastRoleText, RIGID_MATERIAL_ID, RIGID_NAME, RIGID_RESERVED_TEXT } from '../../bridge/rigidMaterial';
import type { Material } from '../../engine/types';
import type { EditorState, ModelDoc } from '../types';
import { unitsLabelRefusal } from './protection';
import { createInitialState, reduce } from './reducer';
import { baseDoc, mat, square } from './testFixtures';

const concrete = (over: Partial<Material> = {}): Material => mat('concreto', { name: 'Concreto', unit_weight: 24, cohesion: 3500, friction_angle: 40, role: 'rigid_wall', ...over });
const rock = (id: string, name: string): Material => mat(id, { name, unit_weight: 24, cohesion: 5000, friction_angle: 45 });

/** Un documento del puente con el muro sin región (sin uso) y los materiales que se pidan. */
const docWith = (...extra: Material[]): ModelDoc => ({
  ...baseDoc(),
  version: '0.9',
  materials: [mat('m1'), ...extra, concrete()],
  regions: [{ material: 'm1', polygon: square(0, 0, 10, 10) }],
});
const fresh = (doc: ModelDoc): EditorState => createInitialState(doc, 'puente.ogs.json');
const remove = (doc: ModelDoc, materialId = 'concreto'): EditorState => reduce(fresh(doc), { type: 'material/remove', materialId });

const TAIL = '(c′ = 5000 kPa con φ′ = 45°, o el id y el nombre reservados)';
const ONE = `Sin «Concreto» el modelo ya no tendría un material con rol, y «Roca» ${TAIL} se leería como el muro: cambie antes ese material.`;
const TWO = `Sin «Concreto» el modelo ya no tendría un material con rol, y «Roca» y «Basalto» ${TAIL} se leerían como el muro: cambie antes esos materiales.`;
const THREE = `Sin «Concreto» el modelo ya no tendría un material con rol, y «Roca», «Basalto» y «Gabro» ${TAIL} se leerían como el muro: cambie antes esos materiales.`;

describe('MB-E37.2 · el texto', () => {
  it('singular y plural, con el nombre del muro y de los suelos', () => {
    expect(lastRoleText('Concreto', ['Roca'])).toBe(ONE);
    expect(lastRoleText('Concreto', ['Roca', 'Basalto'])).toBe(TWO);
    expect(lastRoleText('Concreto', ['Roca', 'Basalto', 'Gabro'])).toBe(THREE);
  });

  it('no deja de ser un texto de la aplicación: sin «_» ni el valor técnico del rol, y distinto del genérico', () => {
    for (const text of [ONE, TWO, THREE]) {
      expect(text).not.toContain('_');
      expect(text).not.toContain('rigid_wall');
      expect(text).not.toBe(RIGID_RESERVED_TEXT);
    }
    expect(lastRoleText('Concreto', ['Roca'])).not.toContain('_');
  });
});

describe('MB-E37.2 · el rechazo del reductor', () => {
  it('con un suelo de 5000/45: rechaza con el texto singular y no toca el documento ni el historial', () => {
    const state = fresh(docWith(rock('roca', 'Roca')));
    const next = reduce(state, { type: 'material/remove', materialId: 'concreto' });
    expect(next.refusal?.text).toBe(ONE);
    expect(next.refusal?.n).toBe(1);
    expect(next.doc).toBe(state.doc);
    expect(next.history).toBe(state.history);
    expect(next.revision).toBe(state.revision);
  });

  it('con dos suelos de 5000/45: el plural', () => {
    expect(remove(docWith(rock('roca', 'Roca'), rock('basalto', 'Basalto'))).refusal?.text).toBe(TWO);
  });

  it('con un suelo que usa el id y el nombre reservados (un suelo mientras haya rol): lo nombra', () => {
    const reserved = mat(RIGID_MATERIAL_ID, { name: RIGID_NAME, unit_weight: 18, cohesion: 12, friction_angle: 25 });
    const next = remove(docWith(reserved));
    expect(next.refusal?.text).toBe(`Sin «Concreto» el modelo ya no tendría un material con rol, y «${RIGID_NAME}» ${TAIL} se leería como el muro: cambie antes ese material.`);
  });

  it('el suelo que no cumple el criterio no se nombra: solo los que se leerían como el muro', () => {
    const next = remove(docWith(rock('roca', 'Roca'), mat('arena', { name: 'Arena' })));
    expect(next.refusal?.text).toBe(ONE);
  });

  it('quitar el muro cuando no hay ese suelo sigue funcionando', () => {
    const next = remove(docWith(mat('arena', { name: 'Arena', cohesion: 0, friction_angle: 33 })));
    expect(next.refusal).toBeUndefined();
    expect(next.doc.materials.map((m) => m.id)).toEqual(['m1', 'arena']);
  });

  it('con otro material con rol que se queda no hay causa: quitar uno de dos muros se acepta aunque haya un suelo de 5000/45', () => {
    const second = concrete({ id: 'franja', name: 'Franja' });
    const doc: ModelDoc = { ...docWith(rock('roca', 'Roca')), materials: [mat('m1'), rock('roca', 'Roca'), concrete(), second] };
    const next = remove(doc);
    expect(next.refusal).toBeUndefined();
    expect(next.doc.materials.map((m) => m.id)).toEqual(['m1', 'roca', 'franja']);
  });

  it('el texto genérico sigue en los demás casos de `created`: «Nuevo material» con 5000/45 en un archivo sin rol', () => {
    const legacy: ModelDoc = { ...baseDoc(), version: '0.3' };
    const next = reduce(fresh(legacy), { type: 'material/upsert', material: rock('roca', 'Roca') });
    expect(next.refusal?.text).toBe(RIGID_RESERVED_TEXT);
  });

  it('el rechazo del rol no cambia: quitar el rol sigue dando el texto del diseño de muros', () => {
    const doc = docWith(rock('roca', 'Roca'));
    const next = reduce(fresh(doc), { type: 'material/upsert', material: concrete({ role: null }) });
    expect(next.refusal?.text).toBe('El rol de muro rígido solo lo crea el diseño de muros.');
  });
});

describe('MB-E37.2 · el diálogo de unidades no promete algo que el reductor rechace sin explicarlo', () => {
  it('con el muro sin uso y un suelo de 5000/45, «Solo cambiar la etiqueta» manda a quitar el muro, y quitarlo se rechaza con la causa y la salida (cambiar ese material)', () => {
    const doc = docWith(rock('roca', 'Roca'));
    expect(unitsLabelRefusal(doc, 'imperial')).toContain('quítelo en Materiales para cambiar solo la etiqueta');
    expect(remove(doc).refusal?.text).toContain('cambie antes ese material');
    // Cambiado el suelo, el muro se quita y la etiqueta se puede cambiar.
    const changed = reduce(fresh(doc), { type: 'material/upsert', material: mat('roca', { name: 'Roca', cohesion: 5100, friction_angle: 45 }) });
    expect(changed.refusal).toBeUndefined();
    const removed = reduce(changed, { type: 'material/remove', materialId: 'concreto' });
    expect(removed.refusal).toBeUndefined();
    expect(unitsLabelRefusal(removed.doc, 'imperial')).toBeNull();
  });
});
