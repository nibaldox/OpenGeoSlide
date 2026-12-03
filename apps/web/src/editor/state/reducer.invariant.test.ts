// MB-E33.10.c: la invariante de la protección en el reductor, por acción. Ninguna acción deja con el mismo id un material que era protegido y ya no lo
// es, ni agrega una copia sin protección: se rechaza, con el aviso del punto 9, sin tocar el documento, el historial ni la revisión.
import { describe, expect, it, vi } from 'vitest';
import { isRigidMaterial, RIGID_COHESION, RIGID_FRICTION, RIGID_MATERIAL_ID, RIGID_NAME, RIGID_PROTECTED_TEXT } from '../../bridge/rigidMaterial';
import type { Material } from '../../engine/types';
import { applyRegionImport } from '../app/applyImport';
import type { RegionImportPlan } from '../app/importPlan';
import type { EditorCommand, EditorState, ModelDoc } from '../types';
import { createEditorStore } from './store';
import { redo, undo } from './history';
import { applyCommand, createInitialState, reduce } from './reducer';
import { baseDoc, mat, square } from './testFixtures';

// La conversión de unidades se puede estropear a voluntad: un redondeo de ida y vuelta que sale de la tolerancia (o un error futuro de `units.ts`).
const drift = vi.hoisted(() => ({ factor: 1 }));
vi.mock('./units', async (importOriginal) => {
  const real = await importOriginal<typeof import('./units')>();
  return {
    ...real,
    convertDocUnits: (doc: ModelDoc, to: 'SI' | 'imperial'): ModelDoc => {
      const out = real.convertDocUnits(doc, to);
      return drift.factor === 1 ? out : { ...out, materials: out.materials.map((m) => (typeof m.cohesion === 'number' ? { ...m, cohesion: m.cohesion * drift.factor } : m)) };
    },
  };
});

const wallB = (over: Partial<Material> = {}): Material => ({ id: RIGID_MATERIAL_ID, name: RIGID_NAME, model: 'mohr_coulomb', unit_weight: 24, cohesion: 3500, friction_angle: 40, ...over });
const wallA = (over: Partial<Material> = {}): Material => ({ id: 'pantalla', name: 'Pantalla de hormigón', model: 'mohr_coulomb', unit_weight: 24, cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION, ...over });

/** Suelo (región 0) y el muro (región 1). */
const withWall = (wall: Material): ModelDoc => ({
  ...baseDoc(),
  version: '0.3',
  materials: [mat('m1'), wall],
  regions: [
    { material: 'm1', polygon: square(0, 0, 10, 10) },
    { material: wall.id, polygon: square(10, 0, 20, 10) },
  ],
});
const fresh = (doc: ModelDoc): EditorState => createInitialState(doc, 'muro.ogs.json');

/** El comando se rechaza: documento, historial y revisión intactos, y el aviso del contrato. */
function refused(state: EditorState, cmd: EditorCommand, text = RIGID_PROTECTED_TEXT): EditorState {
  expect(applyCommand(state.doc, cmd)).toBeNull();
  const next = reduce(state, cmd);
  expect(next.doc).toBe(state.doc);
  expect(next.revision).toBe(state.revision);
  expect(next.history).toBe(state.history);
  expect(next.refusal?.text).toBe(text);
  expect(next.refusal?.n).toBe((state.refusal?.n ?? 0) + 1);
  return next;
}

describe.each([
  ['(b) por id y nombre', () => withWall(wallB())],
  ['(a) por propiedades', () => withWall(wallA())],
])('MB-E33.10.c · units/convert SI → imperial → SI con el muro %s', (_name, make) => {
  it('cada conversión se acepta y el muro sigue protegido (también tras varias idas y vueltas)', () => {
    let state = fresh(make());
    for (let i = 0; i < 6; i += 1) {
      const to = i % 2 === 0 ? 'imperial' : 'SI';
      const next = reduce(state, { type: 'units/convert', units: to });
      expect(next.refusal, `paso ${i + 1}`).toBeUndefined();
      expect(next.doc.units).toBe(to);
      expect(next.doc.materials.some((m) => isRigidMaterial(m, next.doc.units, next.doc.materials)), `paso ${i + 1}`).toBe(true);
      state = next;
    }
    expect(state.history.past).toHaveLength(6);
  });
});

describe('MB-E33.10.c · units/convert con un redondeo que sale de la tolerancia', () => {
  it('(a) por propiedades: se rechaza (la protección no se pierde por la deriva de una conversión)', () => {
    drift.factor = 1 + 1e-6;
    try {
      refused(fresh(withWall(wallA())), { type: 'units/convert', units: 'imperial' });
    } finally {
      drift.factor = 1;
    }
  });

  it('(b) por id y nombre: la identidad sostiene la protección y la conversión se acepta', () => {
    drift.factor = 1 + 1e-6;
    try {
      const next = reduce(fresh(withWall(wallB())), { type: 'units/convert', units: 'imperial' });
      expect(next.refusal).toBeUndefined();
      expect(next.doc.units).toBe('imperial');
    } finally {
      drift.factor = 1;
    }
  });
});

describe('MB-E33.10.c · material/upsert', () => {
  it('rechaza una copia del muro bajo otro id y otro nombre (la que dejaba «Dividir región»)', () => {
    const s = fresh(withWall(wallB()));
    refused(s, { type: 'material/upsert', material: { ...wallB(), id: 'estrato-3', name: 'Estrato 3' } });
  });

  it('en un gesto (como el de dividir), la copia rechazada no deja material ni región a medias', () => {
    const store = createEditorStore(withWall(wallB()));
    store.beginGesture('Dividir región');
    store.dispatch({ type: 'material/upsert', material: { ...wallB(), id: 'estrato-3', name: 'Estrato 3' } });
    store.dispatch({ type: 'region/add', region: { material: 'estrato-3', polygon: square(30, 0, 40, 10) } });
    store.endGesture();
    expect(store.getState().doc.materials.map((m) => m.id)).toEqual(['m1', RIGID_MATERIAL_ID]);
    expect(store.getState().doc.regions).toHaveLength(2);
    expect(store.getState().refusal?.text).toBe(RIGID_PROTECTED_TEXT);
  });

  it('sigue permitido: un material nuevo distinto, editar otro material y quitar el muro sin uso', () => {
    const s = fresh(withWall(wallB()));
    expect(reduce(s, { type: 'material/upsert', material: mat('m3', { cohesion: 99 }) }).doc.materials).toHaveLength(3);
    expect(reduce(s, { type: 'material/upsert', material: mat('m1', { friction_angle: 31 }) }).refusal).toBeUndefined();
    const reassigned = reduce(s, { type: 'region/setMaterial', regionIndex: 1, materialId: 'm1' });
    expect(reduce(reassigned, { type: 'material/remove', materialId: RIGID_MATERIAL_ID }).doc.materials.map((m) => m.id)).toEqual(['m1']);
  });
});

describe('MB-E33.10.c · importación de regiones (`applyImport.ts`)', () => {
  const plan = (newMaterials: Material[], regions: RegionImportPlan['regions']): RegionImportPlan => ({ regions, newMaterials, skipped: 0, notes: [] });

  it('agregar una capa que se llama como el muro crea un material propio (no es el muro) y deja el muro intacto', () => {
    const store = createEditorStore(withWall(wallB()));
    const imported = mat('muro_region_rigida', { name: RIGID_NAME });
    applyRegionImport(store, plan([imported], [{ material: 'muro_region_rigida', polygon: square(30, 0, 40, 10) }]), 'add');
    const doc = store.getState().doc;
    expect(doc.materials.map((m) => m.id)).toEqual(['m1', RIGID_MATERIAL_ID, 'muro_region_rigida']);
    expect(doc.materials[1]).toEqual(wallB());
    expect(store.getState().refusal).toBeUndefined();
    expect(isRigidMaterial(doc.materials[2]!, doc.units, doc.materials)).toBe(false);
  });

  it('agregar con una copia del muro entre los materiales nuevos se rechaza entera: ni el material ni su región entran', () => {
    const store = createEditorStore(withWall(wallB()));
    const copy = { ...wallB(), id: 'capa-muro', name: 'Capa muro' };
    applyRegionImport(store, plan([copy], [{ material: 'capa-muro', polygon: square(30, 0, 40, 10) }]), 'add');
    const doc = store.getState().doc;
    expect(doc.materials.map((m) => m.id)).toEqual(['m1', RIGID_MATERIAL_ID]);
    expect(doc.regions).toHaveLength(2);
    expect(store.getState().refusal?.text).toBe(RIGID_PROTECTED_TEXT);
  });

  it('reemplazar las regiones conserva el material del muro, protegido, aunque ya no lo use ninguna región', () => {
    const store = createEditorStore(withWall(wallA()));
    applyRegionImport(store, plan([], [{ material: 'm1', polygon: square(0, 0, 50, 10) }]), 'replace');
    const doc = store.getState().doc;
    expect(doc.regions.map((r) => r.material)).toEqual(['m1']);
    expect(doc.materials.some((m) => isRigidMaterial(m, doc.units, doc.materials))).toBe(true);
    expect(store.getState().refusal).toBeUndefined();
  });

  it('reemplazar con una copia del muro entre los materiales nuevos también se rechaza (doc/replace pasa por la invariante)', () => {
    const store = createEditorStore(withWall(wallB()));
    const copy = { ...wallB(), id: 'capa-muro', name: 'Capa muro' };
    applyRegionImport(store, plan([copy], [{ material: 'capa-muro', polygon: square(0, 0, 50, 10) }]), 'replace');
    expect(store.getState().doc.materials.map((m) => m.id)).toEqual(['m1', RIGID_MATERIAL_ID]);
    expect(store.getState().refusal?.text).toBe(RIGID_PROTECTED_TEXT);
  });
});

describe('MB-E33.10.c · lo que la invariante no toca', () => {
  it('reasignar la región del muro, deshacer y rehacer', () => {
    const s0 = fresh(withWall(wallB()));
    const s1 = reduce(s0, { type: 'region/setMaterial', regionIndex: 1, materialId: 'm1' });
    expect(s1.refusal).toBeUndefined();
    expect(s1.doc.regions.map((r) => r.material)).toEqual(['m1', 'm1']);
    expect(undo(s1).doc).toEqual(s0.doc);
    expect(redo(undo(s1)).doc.regions.map((r) => r.material)).toEqual(['m1', 'm1']);
  });

  it('abrir otro documento (doc/load) no pasa por la invariante: es otro modelo', () => {
    const s = fresh(withWall(wallB()));
    const edited = withWall(wallB({ name: 'Bloque concreto' }));
    expect(reduce(s, { type: 'doc/load', doc: edited, fileName: 'a.ogs.json' }).doc.materials[1]).toMatchObject({ name: 'Bloque concreto' });
  });
});
