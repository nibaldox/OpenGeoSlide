// MB-E35.3 y .4 (punto 4 del brief): en el editor el rol del muro no se quita, no se cambia, no se crea y no se agrega a otro material, venga la acción del panel, de la paleta, de un
// pegado, de una importación que agrega, de una copia del material con rol o de «Reemplazar» al importar. El reductor la rechaza con el texto del contrato y no toca el documento, el
// historial ni la revisión. El material con rol es de solo lectura (cualquier cambio de sus cifras se rechaza). «Nuevo material» con 5000/45 se acepta en un documento con rol.
import { describe, expect, it } from 'vitest';
import { RIGID_ROLE_PROTECTED_TEXT, RIGID_ROLE_REFUSAL_TEXT } from '../../bridge/rigidMaterial';
import { applyRegionImport } from '../app/applyImport';
import type { RegionImportPlan } from '../app/importPlan';
import type { Material } from '../../engine/types';
import { createEditorStore } from '../state';
import type { EditorState, ModelDoc } from '../types';
import { protectionBreach } from './protection';
import { applyCommand, canApply, createInitialState, reduce } from './reducer';
import { baseDoc, mat, square } from './testFixtures';

const TEXT = 'El rol de muro rígido solo lo crea el diseño de muros.';
const concrete = (over: Partial<Material> = {}): Material => mat('concreto', { name: 'Concreto', unit_weight: 24, cohesion: 3500, friction_angle: 40, role: 'rigid_wall', ...over });
const rock = (over: Partial<Material> = {}): Material => mat('roca', { name: 'Roca', unit_weight: 24, cohesion: 5000, friction_angle: 45, ...over });

/** Un documento del puente: suelo, una roca de 5000/45 (un suelo propio) y el concreto con rol, cada uno con su región. */
const roleDoc = (): ModelDoc => ({
  ...baseDoc(),
  version: '0.9',
  materials: [mat('m1'), rock(), concrete()],
  regions: [
    { material: 'm1', polygon: square(0, 0, 10, 10) },
    { material: 'roca', polygon: square(10, 0, 20, 10) },
    { material: 'concreto', polygon: square(20, 0, 30, 10) },
  ],
});
/** El mismo documento sin rol (un archivo anterior a MB-E35): la roca de 5000/45 es el muro por el criterio heredado. */
const legacyDoc = (): ModelDoc => ({ ...roleDoc(), version: '0.3', materials: [mat('m1'), rock(), mat('concreto', { name: 'Concreto', unit_weight: 24, cohesion: 3500, friction_angle: 40 })] });
const fresh = (doc: ModelDoc = roleDoc()): EditorState => createInitialState(doc, 'puente.ogs.json');

/** La acción se rechaza con `text`: el documento, el historial y la revisión no cambian, y queda el aviso. */
function refused(state: EditorState, cmd: Parameters<typeof reduce>[1], text = TEXT): EditorState {
  const next = reduce(state, cmd);
  expect(next.doc, JSON.stringify(cmd)).toBe(state.doc);
  expect(next.revision).toBe(state.revision);
  expect(next.history).toBe(state.history);
  expect(next.refusal?.text).toBe(text);
  expect(next.refusal?.n).toBe((state.refusal?.n ?? 0) + 1);
  return next;
}

describe('MB-E35.3 · los textos', () => {
  it('el rechazo es el del contrato y la tarjeta dice que es el muro rígido y que lo crea el diseño de muros', () => {
    expect(RIGID_ROLE_REFUSAL_TEXT).toBe(TEXT);
    expect(RIGID_ROLE_PROTECTED_TEXT).toContain('muro rígido');
    expect(RIGID_ROLE_PROTECTED_TEXT).toContain('lo crea el diseño de muros');
  });

  it('ningún texto visible lleva el valor técnico del rol ni un «_» (regla de los e2e: se ve en la tarjeta y en el mensaje de rechazo)', () => {
    expect(RIGID_ROLE_PROTECTED_TEXT).not.toContain('rigid_wall');
    expect(RIGID_ROLE_PROTECTED_TEXT).not.toContain('_');
    expect(RIGID_ROLE_REFUSAL_TEXT).not.toContain('_');
  });
});

describe('MB-E35.3 · el rol no se quita', () => {
  it('material/upsert del material con rol sin el rol, o con `null`, se rechaza', () => {
    const { role: _role, ...without } = concrete();
    refused(fresh(), { type: 'material/upsert', material: without as Material });
    refused(fresh(), { type: 'material/upsert', material: concrete({ role: null }) });
  });

  it('un cambio del valor del rol se rechaza', () => {
    refused(fresh(), { type: 'material/upsert', material: concrete({ role: 'otro' as unknown as 'rigid_wall' }) });
  });

  it('quitar el rol a la vez que se cambian las cifras para que ya no parezca el muro se rechaza igual', () => {
    refused(fresh(), { type: 'material/upsert', material: { ...concrete({ cohesion: 1, friction_angle: 10 }), role: null } });
  });

  it('quitar el rol a un material con las cifras del criterio heredado (5000/45) también se rechaza: el modo del rol no se pierde', () => {
    const doc: ModelDoc = { ...roleDoc(), materials: [mat('m1'), rock(), concrete({ cohesion: 5000, friction_angle: 45 })] };
    refused(fresh(doc), { type: 'material/upsert', material: concrete({ cohesion: 5000, friction_angle: 45, role: null }) });
  });

  it('doc/replace (importación con «Reemplazar») que deja el material sin el rol se rechaza', () => {
    const state = fresh();
    const { role: _role, ...without } = concrete();
    refused(state, { type: 'doc/replace', doc: { ...state.doc, materials: [mat('m1'), rock(), without as Material] }, fileName: null });
  });
});

describe('MB-E35.3 · el rol no se crea ni se agrega', () => {
  it('un material nuevo con rol (panel, paleta o pegado) se rechaza, con rol en el documento y sin él', () => {
    const nuevo = mat('otro-muro', { name: 'Otro muro', role: 'rigid_wall' });
    refused(fresh(), { type: 'material/upsert', material: nuevo });
    refused(fresh(legacyDoc()), { type: 'material/upsert', material: nuevo });
  });

  it('agregarle el rol a otro material (la roca de 5000/45, un suelo) se rechaza', () => {
    refused(fresh(), { type: 'material/upsert', material: rock({ role: 'rigid_wall' }) });
    refused(fresh(legacyDoc()), { type: 'material/upsert', material: rock({ role: 'rigid_wall' }) });
  });

  it('duplicar el material con rol (una copia con otro id y otro nombre) se rechaza', () => {
    refused(fresh(), { type: 'material/upsert', material: { ...concrete(), id: 'concreto-2', name: 'Concreto (copia)' } });
  });

  it('una importación que agrega no puede traer un material con rol: el gesto no cambia el documento', () => {
    const store = createEditorStore(roleDoc());
    const before = store.getState().doc;
    const plan: RegionImportPlan = {
      newMaterials: [mat('capa-muro', { name: 'Capa muro', role: 'rigid_wall' })],
      regions: [{ material: 'capa-muro', polygon: square(30, 0, 40, 10) }],
      skipped: 0,
      notes: [],
    };
    applyRegionImport(store, plan, 'add');
    expect(store.getState().doc.materials.map((m) => m.id)).toEqual(before.materials.map((m) => m.id));
    expect(store.getState().refusal?.text).toBe(TEXT);
  });

  it('doc/replace que agrega un material con rol se rechaza; doc/load (abrir un archivo) sí se acepta', () => {
    const state = fresh(legacyDoc());
    refused(state, { type: 'doc/replace', doc: { ...roleDoc(), version: '0.9' }, fileName: null });
    const loaded = reduce(state, { type: 'doc/load', doc: roleDoc(), fileName: 'otro.ogs.json' });
    expect(loaded.doc.materials[2]?.role).toBe('rigid_wall');
    expect(loaded.refusal).toBeUndefined();
  });
});

describe('MB-E35.3 · el material con rol es de solo lectura; lo demás se edita', () => {
  it('cambiar sus cifras se rechaza con el texto de la tarjeta (no con el del rol: el rol sigue ahí)', () => {
    refused(fresh(), { type: 'material/upsert', material: concrete({ friction_angle: 41 }) }, RIGID_ROLE_PROTECTED_TEXT);
    refused(fresh(), { type: 'material/upsert', material: concrete({ name: 'Otro nombre' }) }, RIGID_ROLE_PROTECTED_TEXT);
  });

  it('un upsert idéntico no cambia nada y no se rechaza', () => {
    const state = fresh();
    const next = reduce(state, { type: 'material/upsert', material: concrete() });
    expect(next.refusal).toBeUndefined();
    expect(next.doc.materials[2]).toEqual(concrete());
  });

  it('«Nuevo material» con 5000/45 se acepta en un documento con rol, y la roca de 5000/45 se edita', () => {
    const state = fresh();
    expect(reduce(state, { type: 'material/upsert', material: mat('propio', { cohesion: 5000, friction_angle: 45 }) }).refusal).toBeUndefined();
    const edited = reduce(state, { type: 'material/upsert', material: rock({ cohesion: 5100 }) });
    expect(edited.refusal).toBeUndefined();
    expect(edited.doc.materials[1]?.cohesion).toBe(5100);
  });

  it('asignar la región del muro a otro material, deshacer y rehacer, y convertir las unidades, conservan el rol', () => {
    let state = fresh();
    state = reduce(state, { type: 'units/convert', units: 'imperial' });
    expect(state.refusal).toBeUndefined();
    expect(state.doc.materials[2]?.role).toBe('rigid_wall');
    const reassigned = reduce(fresh(), { type: 'region/setMaterial', regionIndex: 2, materialId: 'm1' });
    expect(reassigned.refusal).toBeUndefined();
    expect(reassigned.doc.materials[2]?.role).toBe('rigid_wall');
  });

  it('quitar el material con rol sin región se acepta (el muro sale del modelo); en uso no se puede', () => {
    const unused: ModelDoc = { ...roleDoc(), regions: roleDoc().regions.filter((r) => r.material !== 'concreto'), materials: [mat('m1'), concrete()] };
    const next = reduce(fresh(unused), { type: 'material/remove', materialId: 'concreto' });
    expect(next.refusal).toBeUndefined();
    expect(next.doc.materials.map((m) => m.id)).toEqual(['m1']);
    expect(canApply(roleDoc(), { type: 'material/remove', materialId: 'concreto' })).toBe(false);
  });

  it('quitar el material con rol cuando hay un suelo de 5000/45 se rechaza: el suelo pasaría a ser el muro por el criterio heredado', () => {
    const doc: ModelDoc = { ...roleDoc(), regions: roleDoc().regions.filter((r) => r.material !== 'concreto') };
    const next = reduce(fresh(doc), { type: 'material/remove', materialId: 'concreto' });
    // MB-E37.2: el texto nombra la causa (el suelo que se leería como el muro), no el genérico de «reservado».
    expect(next.refusal?.text).toBe(
      'Sin «Concreto» el modelo ya no tendría un material con rol, y «Roca» (c′ = 5000 kPa con φ′ = 45°, o el id y el nombre reservados) se leería como el muro: cambie antes ese material.',
    );
    expect(next.doc).toBe(fresh(doc).doc);
  });
});

describe('MB-E35.3 · protectionBreach: `role`', () => {
  const doc = (materials: Material[]) => ({ materials, units: 'SI' });
  it('quitar, cambiar o crear el rol; sin cambios de rol no hay brecha por el rol', () => {
    const { role: _role, ...without } = concrete();
    expect(protectionBreach(doc([concrete()]), doc([without as Material]))).toBe('role');
    expect(protectionBreach(doc([concrete()]), doc([concrete({ role: null })]))).toBe('role');
    expect(protectionBreach(doc([mat('a')]), doc([mat('a'), concrete()]))).toBe('role');
    expect(protectionBreach(doc([mat('a')]), doc([mat('a', { role: 'rigid_wall' })]))).toBe('role');
    expect(protectionBreach(doc([concrete()]), doc([concrete({ unit_weight: 25 })]))).toBeNull();
    expect(protectionBreach(doc([mat('a')]), doc([mat('a', { role: null })]))).toBeNull();
  });

  it('applyCommand devuelve null en cada caso (nada cambia)', () => {
    const d = roleDoc();
    expect(applyCommand(d, { type: 'material/upsert', material: concrete({ role: null }) })).toBeNull();
    expect(applyCommand(d, { type: 'material/upsert', material: mat('otro', { role: 'rigid_wall' }) })).toBeNull();
  });
});
