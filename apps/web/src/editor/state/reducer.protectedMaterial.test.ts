// MB-E33.9 (R-E-01): el material del muro rígido no se cambia desde el editor de taludes. `material/upsert` lo rechaza (venga del panel, de la
// paleta, del pegado o de un script), deja un aviso con el texto del contrato y no toca el documento, el historial ni la revisión.
import { describe, expect, it } from 'vitest';
import { RIGID_COHESION, RIGID_FRICTION, RIGID_MATERIAL_ID, RIGID_NAME, RIGID_PROTECTED_TEXT } from '../../bridge/rigidMaterial';
import type { Material } from '../../engine/types';
import type { EditorState, ModelDoc } from '../types';
import { redo, undo } from './history';
import { applyCommand, canApply, createInitialState, reduce } from './reducer';
import { baseDoc, mat, square } from './testFixtures';

const TEXT =
  'Este material representa el muro (región rígida del puente). Para cambiar el muro, edítelo en el diseño de muros y vuelva a crear el talud.';

const wall = (over: Partial<Material> = {}): Material => ({
  id: RIGID_MATERIAL_ID,
  name: RIGID_NAME,
  model: 'mohr_coulomb',
  unit_weight: 23,
  cohesion: RIGID_COHESION,
  friction_angle: RIGID_FRICTION,
  ...over,
});

/** Suelo (m1) con el muro a su derecha, como un talud del puente. */
function withWall(extra: Partial<Material> = {}): ModelDoc {
  return {
    ...baseDoc(),
    version: '0.3',
    materials: [mat('m1'), wall(extra)],
    regions: [
      { material: 'm1', polygon: square(0, 0, 10, 10) },
      { material: RIGID_MATERIAL_ID, polygon: square(10, 0, 20, 10) },
    ],
  };
}

const fresh = (doc = withWall()): EditorState => createInitialState(doc, 'muro.ogs.json');

/** El comando se rechaza: el documento, el historial y la revisión no cambian, y queda el aviso del contrato. */
function refused(state: EditorState, material: Material): EditorState {
  expect(canApply(state.doc, { type: 'material/upsert', material })).toBe(false);
  const next = reduce(state, { type: 'material/upsert', material });
  expect(next.doc).toBe(state.doc);
  expect(next.revision).toBe(state.revision);
  expect(next.history).toBe(state.history);
  expect(next.refusal?.text).toBe(TEXT);
  expect(next.refusal?.n).toBe((state.refusal?.n ?? 0) + 1);
  return next;
}

describe('MB-E33.9 · el texto del contrato', () => {
  it('RIGID_PROTECTED_TEXT es el del contrato', () => {
    expect(RIGID_PROTECTED_TEXT).toBe(TEXT);
  });
});

describe('MB-E33.9 · material/upsert sobre el muro', () => {
  it('rechaza cambiar el nombre', () => {
    refused(fresh(), wall({ name: 'Bloque concreto' }));
  });

  it('rechaza cambiar φ′ o c′ (la secuencia de R-E-01: nombre y después φ′ 45° → 42°)', () => {
    const s0 = fresh();
    const s1 = refused(s0, wall({ name: 'Bloque concreto' }));
    const s2 = refused(s1, wall({ friction_angle: 42 }));
    expect(s2.refusal?.n).toBe(2);
    refused(s2, wall({ cohesion: 4000 }));
    // Aun si el nombre y φ′ llegan a la vez.
    refused(s2, wall({ name: 'Bloque concreto', friction_angle: 42 }));
  });

  it('rechaza cambiar γ, γsat, ru y el modelo', () => {
    refused(fresh(), wall({ unit_weight: 24 }));
    refused(fresh(), wall({ unit_weight_sat: 25 }));
    refused(fresh(), wall({ ru: 0.2 }));
    refused(fresh(), wall({ model: 'undrained', undrained_strength: 100 } as Partial<Material>));
  });

  it('el muro por propiedades (aunque tenga otro id y nombre) también está protegido', () => {
    const doc = { ...withWall(), materials: [mat('m1'), mat('m2', { name: 'Zócalo', cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION })] };
    refused(fresh(doc), mat('m2', { name: 'Zócalo', cohesion: RIGID_COHESION, friction_angle: 44 }));
  });

  it('el muro identificado solo por id y nombre (propiedades editadas a mano) también', () => {
    const doc = withWall({ cohesion: 80, friction_angle: 35 });
    refused(fresh(doc), wall({ cohesion: 80, friction_angle: 30 }));
  });

  it('un upsert idéntico no cambia nada y no avisa', () => {
    const s = fresh();
    const same = reduce(s, { type: 'material/upsert', material: wall() });
    expect(same.doc).toBe(s.doc);
    expect(same.refusal).toBeUndefined();
    expect(same.revision).toBe(s.revision);
  });

  it('applyCommand devuelve null (no lanza) y no muta el documento', () => {
    const doc = withWall();
    const snapshot = JSON.stringify(doc);
    expect(applyCommand(doc, { type: 'material/upsert', material: wall({ friction_angle: 42 }) })).toBeNull();
    expect(JSON.stringify(doc)).toBe(snapshot);
  });
});

describe('MB-E33.9 · lo que sigue permitido', () => {
  it('editar otro material', () => {
    const s = fresh();
    const next = reduce(s, { type: 'material/upsert', material: mat('m1', { friction_angle: 31 }) });
    expect(next.doc.materials.find((m) => m.id === 'm1')?.friction_angle).toBe(31);
    expect(next.revision).toBe(s.revision + 1);
    expect(next.refusal).toBeUndefined();
  });

  it('agregar un material nuevo; uno con las propiedades del muro ya no (MB-E33.10.d: solo el puente crea el muro)', () => {
    const s = fresh();
    const next = reduce(s, { type: 'material/upsert', material: mat('m3') });
    expect(next.doc.materials.map((m) => m.id)).toEqual(['m1', RIGID_MATERIAL_ID, 'm3']);
    const rigidCopy = mat('m4', { cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION });
    const refusedCopy = reduce(next, { type: 'material/upsert', material: rigidCopy });
    expect(refusedCopy.doc).toBe(next.doc);
    expect(refusedCopy.refusal?.text).toContain('está reservado al muro que crea el puente');
  });

  it('un suelo propio con el id reservado que no cumple el criterio sigue editable', () => {
    const doc = { ...withWall(), materials: [mat('m1'), mat(RIGID_MATERIAL_ID, { name: 'Arena natural', cohesion: 5, friction_angle: 35 })] };
    const s = fresh(doc);
    const next = reduce(s, { type: 'material/upsert', material: mat(RIGID_MATERIAL_ID, { name: 'Arena fina', cohesion: 5, friction_angle: 33 }) });
    expect(next.doc.materials[1]).toMatchObject({ name: 'Arena fina', friction_angle: 33 });
    expect(next.refusal).toBeUndefined();
  });

  it('asignar la región del muro a un suelo quita el muro del modelo; deshacer y rehacer lo conservan', () => {
    const s0 = fresh();
    const s1 = reduce(s0, { type: 'region/setMaterial', regionIndex: 1, materialId: 'm1' });
    expect(s1.doc.regions.map((r) => r.material)).toEqual(['m1', 'm1']);
    const back = undo(s1);
    expect(back.doc).toEqual(s0.doc);
    expect(back.doc.regions[1]!.material).toBe(RIGID_MATERIAL_ID);
    const again = redo(back);
    expect(again.doc.regions.map((r) => r.material)).toEqual(['m1', 'm1']);
  });

  it('con la región reasignada, el material sin uso se puede quitar', () => {
    const s1 = reduce(fresh(), { type: 'region/setMaterial', regionIndex: 1, materialId: 'm1' });
    const s2 = reduce(s1, { type: 'material/remove', materialId: RIGID_MATERIAL_ID });
    expect(s2.doc.materials.map((m) => m.id)).toEqual(['m1']);
  });

  it('abrir otro documento (doc/load) no pasa por la protección; reemplazar el documento en curso (doc/replace, la importación) sí pasa por la invariante (MB-E33.10.c)', () => {
    const s = fresh();
    const edited = withWall({ name: 'Bloque concreto', friction_angle: 42 });
    expect(reduce(s, { type: 'doc/load', doc: edited, fileName: 'a.ogs.json' }).doc.materials[1]).toMatchObject({ name: 'Bloque concreto' });
    const replaced = reduce(s, { type: 'doc/replace', doc: edited, fileName: 'a.ogs.json' });
    expect(replaced.doc).toBe(s.doc);
    expect(replaced.refusal?.text).toBe(TEXT);
  });
});
