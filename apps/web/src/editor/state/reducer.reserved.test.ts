// MB-E33.10.d (R-P-04 y la nota de diseño del revisor): crear el criterio a mano. Solo el puente crea el muro: `material/upsert` rechaza crear un
// material protegido o volver protegido uno que no lo era (c′ = 5000 kPa con φ′ = 45°, o el id y el nombre reservados juntos), y el puente, que arma
// el documento entero (`doc/load`), sigue creándolo.
import { describe, expect, it } from 'vitest';
import { RIGID_COHESION, RIGID_FRICTION, RIGID_MATERIAL_ID, RIGID_NAME, RIGID_RESERVED_TEXT, isRigidMaterial } from '../../bridge/rigidMaterial';
import { wallToSlope } from '../../bridge/wallToSlope';
import type { Material } from '../../engine/types';
import { WALL_EXAMPLES } from '../../wall/examples';
import { applyPanelCommand } from '../panels/dispatch';
import type { EditorState, ModelDoc } from '../types';
import { createEditorStore } from './store';
import { applyCommand, createInitialState, reduce } from './reducer';
import { baseDoc, mat, square } from './testFixtures';
import { UNIT_FACTORS } from './units';

const TEXT = 'c′ = 5000 kPa con φ′ = 45° (o el id «muro-rigido» con el nombre «Muro (región rígida)») está reservado al muro que crea el puente; use otro valor.';
const fresh = (doc: ModelDoc = baseDoc()): EditorState => createInitialState(doc, 'talud.ogs.json');

/** El comando se rechaza: documento, historial y revisión intactos, y el aviso del contrato. */
function refused(state: EditorState, material: Material): EditorState {
  expect(applyCommand(state.doc, { type: 'material/upsert', material })).toBeNull();
  const next = reduce(state, { type: 'material/upsert', material });
  expect(next.doc).toBe(state.doc);
  expect(next.revision).toBe(state.revision);
  expect(next.history).toBe(state.history);
  expect(next.refusal?.text).toBe(TEXT);
  expect(next.refusal?.n).toBe((state.refusal?.n ?? 0) + 1);
  return next;
}

describe('MB-E33.10.d · el texto del contrato', () => {
  it('RIGID_RESERVED_TEXT es el del contrato', () => {
    expect(RIGID_RESERVED_TEXT).toBe(TEXT);
  });
});

describe('MB-E33.10.d · material/upsert no crea el muro', () => {
  it('un material nuevo con c′ = 5000 kPa y φ′ = 45° (aunque tenga otro id y nombre) se rechaza', () => {
    refused(fresh(), mat('m3', { cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION }));
    refused(fresh(), mat('zocalo', { name: 'Zócalo', cohesion: 5000, friction_angle: 45, unit_weight: 24 }));
  });

  it('un material nuevo con el id y el nombre reservados juntos se rechaza, con las propiedades que sean', () => {
    refused(fresh(), mat(RIGID_MATERIAL_ID, { name: RIGID_NAME, cohesion: 80, friction_angle: 35 }));
  });

  it('volver protegido un suelo que ya estaba: editarlo a 5000 kPa y 45° se rechaza', () => {
    refused(fresh(), mat('m1', { cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION }));
  });

  it('volver protegido un suelo con el id reservado: ponerle el nombre del muro se rechaza', () => {
    const doc: ModelDoc = { ...baseDoc(), materials: [mat('m1'), mat(RIGID_MATERIAL_ID, { name: 'Arena natural', cohesion: 5, friction_angle: 35 })] };
    refused(fresh(doc), mat(RIGID_MATERIAL_ID, { name: RIGID_NAME, cohesion: 5, friction_angle: 35 }));
  });

  it('en imperial: 104 427,17 psf con 45° se rechaza (es el muro) y 5000 psf con 45° se acepta (es una roca)', () => {
    const doc: ModelDoc = { ...baseDoc(), units: 'imperial' };
    refused(fresh(doc), mat('m3', { cohesion: RIGID_COHESION * UNIT_FACTORS.stress, friction_angle: RIGID_FRICTION }));
    const rock = reduce(fresh(doc), { type: 'material/upsert', material: mat('roca', { cohesion: 5000, friction_angle: 45, unit_weight: 135 }) });
    expect(rock.refusal).toBeUndefined();
    expect(rock.doc.materials.map((m) => m.id)).toEqual(['m1', 'm2', 'roca']);
  });

  it('el rechazo repetido sube el contador (el mismo texto se anuncia otra vez)', () => {
    const s1 = refused(fresh(), mat('m3', { cohesion: 5000, friction_angle: 45 }));
    const s2 = refused(s1, mat('m3', { cohesion: 5000, friction_angle: 45 }));
    expect(s2.refusal?.n).toBe(2);
  });

  it('lo permitido: un suelo con el id reservado y otro nombre, y editar un suelo con otros valores', () => {
    const own = mat(RIGID_MATERIAL_ID, { name: 'Arena natural', cohesion: 5, friction_angle: 35 });
    const next = reduce(fresh(), { type: 'material/upsert', material: own });
    expect(next.refusal).toBeUndefined();
    expect(next.doc.materials.map((m) => m.id)).toEqual(['m1', 'm2', RIGID_MATERIAL_ID]);
    const edited = reduce(next, { type: 'material/upsert', material: { ...own, friction_angle: 33 } });
    expect(edited.doc.materials[2]).toMatchObject({ friction_angle: 33 });
    expect(edited.refusal).toBeUndefined();
  });

  it('otra acción que convertiría un material en el muro también se rechaza: units/set de un talud en roca imperial a SI deja c′ = 5000 kPa y φ′ = 45°', () => {
    const rock: ModelDoc = { ...baseDoc(), units: 'imperial', materials: [mat('roca', { cohesion: 5000, friction_angle: 45, unit_weight: 135 })], regions: [{ material: 'roca', polygon: square(0, 0, 10, 10) }] };
    const next = reduce(fresh(rock), { type: 'units/set', units: 'SI' });
    expect(next.doc.units).toBe('imperial');
    // MB-E33.11.b: el mismo texto que el diálogo (que deja la opción deshabilitada), con lo que hay que hacer.
    expect(next.refusal?.text).toBe('Cambiar solo la etiqueta haría que «roca» valga c′ = 5000 kPa con φ′ = 45°, que está reservado al muro del puente: use «Convertir los valores».');
  });
});

describe('MB-E33.10.d · el puente sigue creando el muro', () => {
  const wallDoc = JSON.parse(WALL_EXAMPLES.find((e) => e.file === 'fhwa_ejemplo_1')!.text) as Record<string, unknown>;
  const report = { design: { embedment_adopted: 2, unbonded_length: [5.7, 4.5], bond_length: [9, 9], design_load: [436, 445], inclination: 15, spacing: 2.5 } };

  it('el documento del talud que arma el puente (doc/load) trae el muro protegido y entra sin rechazo', () => {
    const seed = wallToSlope(wallDoc, report).seed!;
    const model = seed.model as unknown as ModelDoc;
    expect(model.materials.some((m) => m.id === RIGID_MATERIAL_ID && isRigidMaterial(m, model.units, model.materials))).toBe(true);
    const next = reduce(fresh(), { type: 'doc/load', doc: model, fileName: null });
    expect(next.refusal).toBeUndefined();
    expect(next.doc).toBe(model);
    expect(next.doc.materials.find((m) => m.id === RIGID_MATERIAL_ID)).toMatchObject({ name: RIGID_NAME, cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION });
  });

  it('cargar el talud del puente sobre un documento que ya tenía el muro tampoco se rechaza (otro documento)', () => {
    const model = wallToSlope(wallDoc, report).seed!.model as unknown as ModelDoc;
    const loaded = reduce(fresh(), { type: 'doc/load', doc: model, fileName: null });
    expect(reduce(loaded, { type: 'doc/load', doc: model, fileName: null }).refusal).toBeUndefined();
  });
});

describe('MB-E33.10.d · los formularios saben si el reductor rechazó', () => {
  it('applyPanelCommand devuelve el aviso del rechazo (y null si el comando entró)', () => {
    const store = createEditorStore(baseDoc());
    expect(applyPanelCommand(store, { type: 'material/upsert', material: mat('m3', { cohesion: 5000, friction_angle: 45 }) })).toBe(TEXT);
    expect(store.getState().doc.materials).toHaveLength(2);
    expect(applyPanelCommand(store, { type: 'material/upsert', material: mat('m3') })).toBeNull();
    expect(store.getState().doc.materials).toHaveLength(3);
  });

  it('un comando inválido que no es un rechazo de la protección devuelve null', () => {
    const store = createEditorStore(baseDoc());
    expect(applyPanelCommand(store, { type: 'material/remove', materialId: 'm1' })).toBeNull();
  });
});

describe('MB-E33.10.e y MB-E33.11.b · «Solo cambiar la etiqueta» (units/set) con el muro en el modelo', () => {
  const T_CONVERT = 'Cambiaría la resistencia del muro del puente sin convertirla: use «Convertir los valores».';
  const T_SI_FIRST = 'Cambie primero la etiqueta a «SI» (el muro ya cuenta en SI) y después use «Convertir los valores».';
  const wall = (over: Partial<Material> = {}): Material => ({ id: RIGID_MATERIAL_ID, name: RIGID_NAME, model: 'mohr_coulomb', unit_weight: 24, cohesion: 3500, friction_angle: 40, ...over });
  const withWall = (m: Material): ModelDoc => ({ ...baseDoc(), materials: [mat('m1'), m], regions: [{ material: 'm1', polygon: square(0, 0, 10, 10) }, { material: m.id, polygon: square(10, 0, 20, 10) }] });

  it('se rechaza lo que quitaría la protección (por propiedades, y en imperial), sin tocar el documento, el historial ni la revisión', () => {
    for (const [doc, to] of [
      [withWall(wall({ id: 'pantalla', name: 'Pantalla', cohesion: 5000, friction_angle: 45 })), 'imperial'],
      [{ ...withWall(wall({ id: 'pantalla', name: 'Pantalla', cohesion: 5000 * UNIT_FACTORS.stress, friction_angle: 45 })), units: 'imperial' }, 'SI'],
    ] as [ModelDoc, string][]) {
      const s = fresh(doc);
      const next = reduce(s, { type: 'units/set', units: to });
      expect(applyCommand(s.doc, { type: 'units/set', units: to })).toBeNull();
      expect(next.doc).toBe(s.doc);
      expect(next.history).toBe(s.history);
      expect(next.revision).toBe(s.revision);
      expect(next.refusal).toEqual({ n: 1, text: T_CONVERT });
    }
  });

  it('MB-E33.11.d: con el muro por id y nombre (el del puente) la etiqueta tampoco se acepta: le cambiaría la resistencia', () => {
    const s = fresh(withWall(wall()));
    const next = reduce(s, { type: 'units/set', units: 'imperial' });
    expect(next.refusal).toEqual({ n: 1, text: T_CONVERT });
    expect(next.doc).toBe(s.doc);
  });

  it('un sistema sin convención: «SI» entra sin tocar el muro; la imperial se rechaza con el texto de qué hacer primero', () => {
    const doc = { ...withWall(wall({ id: 'pantalla', name: 'Pantalla', cohesion: 5000, friction_angle: 45 })), units: 'kPa' };
    const si = reduce(fresh(doc), { type: 'units/set', units: 'SI' });
    expect(si.refusal).toBeUndefined();
    expect(si.doc.materials).toEqual(doc.materials);
    expect(reduce(fresh(doc), { type: 'units/set', units: 'imperial' }).refusal?.text).toBe(T_SI_FIRST);
  });

  it('«Convertir los valores» (units/convert) sí se acepta y el muro sigue protegido', () => {
    const next = reduce(fresh(withWall(wall())), { type: 'units/convert', units: 'imperial' });
    expect(next.refusal).toBeUndefined();
    expect(next.doc.units).toBe('imperial');
  });

  it('sin el muro la etiqueta se cambia como siempre; con el material del muro sin región, el texto lo nombra; quitado el material, entra', () => {
    expect(reduce(fresh(), { type: 'units/set', units: 'imperial' }).doc.units).toBe('imperial');
    const reassigned = reduce(fresh(withWall(wall({ id: 'pantalla', name: 'Pantalla', cohesion: 5000, friction_angle: 45 }))), { type: 'region/setMaterial', regionIndex: 1, materialId: 'm1' });
    const refused = reduce(reassigned, { type: 'units/set', units: 'imperial' });
    expect(refused.refusal?.text).toBe('El material «Pantalla» del muro sigue en la lista aunque ninguna región lo usa: quítelo en Materiales para cambiar solo la etiqueta, o use «Convertir los valores».');
    expect(refused.refusal?.text).not.toContain('El modelo tiene el muro del puente');
    const removed = reduce(reassigned, { type: 'material/remove', materialId: 'pantalla' });
    const set = reduce(removed, { type: 'units/set', units: 'imperial' });
    expect(set.refusal).toBeUndefined();
    expect(set.doc.units).toBe('imperial');
  });

  it('la misma etiqueta no es un cambio: no se rechaza ni avisa', () => {
    const s = fresh(withWall(wall()));
    const next = reduce(s, { type: 'units/set', units: 'SI' });
    expect(next.refusal).toBeUndefined();
  });
});
