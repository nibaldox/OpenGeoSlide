// MB-E33.10.b (R-P-01, R-P-03, R-P-06): «Dividir región» sobre la región del muro no crea una copia del material protegido con otro id o nombre
// (esa copia dejaba el muro en el modelo sin protección ni bloqueo). Las dos mitades conservan el material del muro, y el anuncio lo dice.
import { describe, expect, it } from 'vitest';
import { isRigidMaterial, RIGID_COHESION, RIGID_FRICTION, RIGID_MATERIAL_ID, RIGID_NAME } from '../../bridge/rigidMaterial';
import type { Material, Point } from '../../engine/types';
import { createEditorStore } from '../state';
import { UNIT_FACTORS } from '../state/units';
import { baseDoc, mat, square } from '../state/testFixtures';
import type { ModelDoc, Selection } from '../types';
import { runActions } from './gesture';
import { planSplit } from './split';

const wall = (over: Partial<Material> = {}): Material => ({
  id: RIGID_MATERIAL_ID,
  name: RIGID_NAME,
  model: 'mohr_coulomb',
  unit_weight: 24,
  cohesion: RIGID_COHESION,
  friction_angle: RIGID_FRICTION,
  ...over,
});

/** Suelo (región 0) y el muro (región 1, x de 10 a 20), como un talud del puente. */
const withWall = (extra: Partial<Material> = {}): ModelDoc => ({
  ...baseDoc(),
  version: '0.3',
  materials: [mat('m1'), wall(extra)],
  regions: [
    { material: 'm1', polygon: square(0, 0, 10, 10) },
    { material: RIGID_MATERIAL_ID, polygon: square(10, 0, 20, 10) },
  ],
});

/** Una línea vertical que atraviesa el muro (región 1) de abajo arriba. */
const LINE: Point[] = [[15, -2], [15, 12]];
const NONE: Selection = { kind: 'none' };
const TEXT = 'Las dos partes conservan el material del muro.';

function split(doc: ModelDoc, selection: Selection = { kind: 'region', regionIndex: 1 }) {
  const plan = planSplit(doc, selection, LINE);
  if (!plan.ok) throw new Error(plan.message);
  return plan;
}

describe('MB-E33.10.b · dividir la región del muro (criterio b, SI)', () => {
  it('R-P-03: ninguna acción crea un material; la región nueva conserva el material del muro', () => {
    const plan = split(withWall({ cohesion: 3500, friction_angle: 40 }));
    expect(plan.actions.some((a) => a.type === 'material/upsert')).toBe(false);
    const add = plan.actions.find((a) => a.type === 'region/add');
    expect(add).toMatchObject({ region: { material: RIGID_MATERIAL_ID } });
  });

  it('con el store real: el documento queda con un solo material del muro y las dos mitades lo usan', () => {
    const store = createEditorStore(withWall({ cohesion: 3500, friction_angle: 40 }));
    runActions(store, split(store.getState().doc).actions);
    const doc = store.getState().doc;
    expect(doc.materials.map((m) => m.id)).toEqual(['m1', RIGID_MATERIAL_ID]);
    expect(doc.regions.map((r) => r.material)).toEqual(['m1', RIGID_MATERIAL_ID, RIGID_MATERIAL_ID]);
    expect(store.getState().refusal).toBeUndefined();
  });

  it('R-P-06: el anuncio dice que las dos partes conservan el material del muro y no manda a editar un material nuevo', () => {
    const plan = split(withWall());
    expect(plan.announce).toContain(TEXT);
    expect(plan.announce).not.toContain('Material nuevo');
    expect(plan.announce).not.toContain('edítelos en Materiales');
    expect(plan.announce).toContain('Ctrl+Z deshace la división.');
    expect(plan.announce).toContain(`«${RIGID_NAME}»`);
  });

  it('se deshace con un solo Ctrl+Z', () => {
    const store = createEditorStore(withWall());
    const before = store.getState().doc;
    runActions(store, split(before).actions);
    expect(store.getState().doc.regions).toHaveLength(3);
    store.undo();
    expect(store.getState().doc).toEqual(before);
  });
});

describe('MB-E33.10.b · dividir la región del muro en imperial (criterio a convertido, R-P-01)', () => {
  /** El muro por propiedades (otro id y otro nombre) ya convertido a imperial. */
  const imperial = (): ModelDoc => {
    const doc = withWall({ id: 'pantalla', name: 'Pantalla de hormigón' });
    return { ...doc, units: 'imperial', materials: [mat('m1'), { ...wall({ id: 'pantalla', name: 'Pantalla de hormigón' }), cohesion: RIGID_COHESION * UNIT_FACTORS.stress, unit_weight: 150 }], regions: [doc.regions[0]!, { material: 'pantalla', polygon: square(10, 0, 20, 10) }] };
  };

  it('la región nueva usa el mismo material, sin copia (el material sigue siendo el muro)', () => {
    const store = createEditorStore(imperial());
    expect(isRigidMaterial(store.getState().doc.materials[1]!, 'imperial', store.getState().doc.materials)).toBe(true);
    runActions(store, split(store.getState().doc).actions);
    const doc = store.getState().doc;
    expect(doc.materials).toHaveLength(2);
    expect(doc.regions.map((r) => r.material)).toEqual(['m1', 'pantalla', 'pantalla']);
  });
});

describe('MB-E33.10.b · lo que sigue permitido al dividir', () => {
  it('si el usuario eligió otro material en el panel para la parte nueva, esa parte lo usa (es reasignar)', () => {
    const doc = withWall();
    const plan = split(doc, { kind: 'material', materialId: 'm1' });
    // La región dividida es la única que la línea divide (la 1); la parte nueva recibe el material elegido.
    expect(plan.actions.some((a) => a.type === 'material/upsert')).toBe(false);
    expect(plan.actions.find((a) => a.type === 'region/add')).toMatchObject({ region: { material: 'm1' } });
    expect(plan.announce).not.toContain(TEXT);
    const store = createEditorStore(doc);
    runActions(store, plan.actions);
    expect(store.getState().doc.regions.map((r) => r.material)).toEqual(['m1', RIGID_MATERIAL_ID, 'm1']);
    expect(store.getState().refusal).toBeUndefined();
  });

  it('dividir un suelo corriente sigue creando el material nuevo con los parámetros del suelo y el anuncio de siempre', () => {
    const doc = withWall();
    const plan = planSplit(doc, NONE, [[5, -2], [5, 12]]);
    if (!plan.ok) throw new Error(plan.message);
    const upsert = plan.actions.find((a) => a.type === 'material/upsert');
    expect(upsert).toMatchObject({ material: { id: 'estrato-3', name: 'Estrato 3', cohesion: 10, friction_angle: 25 } });
    expect(plan.announce).toContain('Material nuevo «Estrato 3» con los parámetros de «m1»: edítelos en Materiales.');
    expect(plan.announce).not.toContain(TEXT);
  });

  it('un material con el id reservado que no es el muro (suelo propio) se divide como cualquier suelo', () => {
    const doc: ModelDoc = { ...withWall(), materials: [mat('m1'), mat(RIGID_MATERIAL_ID, { name: 'Arena natural', cohesion: 5, friction_angle: 35 })] };
    const plan = split(doc);
    expect(plan.actions.some((a) => a.type === 'material/upsert')).toBe(true);
    expect(plan.announce).not.toContain(TEXT);
  });
});
