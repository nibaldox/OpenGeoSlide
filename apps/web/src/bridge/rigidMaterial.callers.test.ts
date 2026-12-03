// MB-E35.3: cada llamador del predicado que tiene lógica propia, en los dos modos. En un documento con `role` el muro es solo el material con rol (un suelo de 5000/45 o con el id
// reservado no bloquea, no se protege y no avisa); en uno sin rol, el criterio heredado sigue igual. El predicado mismo está en `rigidMaterial.roles.test.ts`.
import { describe, expect, it } from 'vitest';
import { planSplit } from '../editor/canvas/split';
import { runActions } from '../editor/canvas/gesture';
import { applyCommand, createInitialState, reduce } from '../editor/state/reducer';
import { createEditorStore } from '../editor/state';
import { protectionBreach, unitsLabelRefusal } from '../editor/state/protection';
import { baseDoc, mat, square } from '../editor/state/testFixtures';
import { validateLocal } from '../editor/state/validateLocal';
import type { EditorState, ModelDoc } from '../editor/types';
import type { AnalysisReport, Material, MethodReport, Point } from '../engine/types';
import { RIGID_COHESION, RIGID_FRICTION, RIGID_MATERIAL_ID, RIGID_NAME } from './rigidMaterial';
import { slopeToWall } from './slopeToWall';
import { originSignature, reviewWall, type WallReviewResult } from './wallReview';
import type { WallOrigin } from './wallToSlope';

// Un suelo con las propiedades del criterio heredado (5000/45) y un concreto con rol de otras cifras: cada uno decide el modo del documento.
const rock = (over: Partial<Material> = {}): Material => mat('roca', { name: 'Roca', unit_weight: 24, cohesion: RIGID_COHESION, friction_angle: RIGID_FRICTION, ...over });
const concrete = (over: Partial<Material> = {}): Material => mat('concreto', { name: 'Concreto', unit_weight: 24, cohesion: 3500, friction_angle: 40, role: 'rigid_wall', ...over });
const reservedSoil = (): Material => mat(RIGID_MATERIAL_ID, { name: 'Arena natural', cohesion: 12, friction_angle: 28 });

/** Suelo (región 0), roca de 5000/45 (región 1) y concreto con rol (región 2). */
const withRole = (units = 'SI'): ModelDoc => ({
  ...baseDoc(),
  version: '0.9',
  units,
  materials: [mat('m1'), rock(), concrete()],
  regions: [
    { material: 'm1', polygon: square(0, 0, 10, 10) },
    { material: 'roca', polygon: square(10, 0, 20, 10) },
    { material: 'concreto', polygon: square(20, 0, 30, 10) },
  ],
});
/** El mismo documento sin rol: la roca de 5000/45 es el muro por el criterio heredado, y el concreto es un suelo. */
const legacy = (units = 'SI'): ModelDoc => {
  const doc = withRole(units);
  return { ...doc, version: '0.3', materials: doc.materials.map(({ role: _role, ...m }) => m as Material) };
};

// ───────── reviewWall: el bloqueo del cruce rígido (HUD, tabla, bloque «Revisión del muro», Informe, PDF y CSV leen su `crossing`) ─────────
const ORIGIN: WallOrigin = { regions: '[]', rigid: [[[-0.6, -2], [0, -2], [0, 10], [-0.6, 10]]], foot: [0, -2], anchors: [] };
const resultIn = (material: number): MethodReport =>
  ({
    method: 'bishop',
    fos: 2,
    status: 'converged',
    iterations: 5,
    lambda: null,
    surface: { xc: 3, yc: 11.5, r: Math.hypot(-0.6 - 3, -2.2 - 11.5) },
    slices: [{ x_left: -10, x_right: 10, material }],
    search: null,
    warnings: [],
  }) as unknown as MethodReport;
const report = (r: MethodReport): AnalysisReport => ({ engine: 'test', results: [r] });
const review = (materials: readonly Material[], material: number, origin: WallOrigin | null = ORIGIN): WallReviewResult | null =>
  reviewWall(origin, report(resultIn(material)), { materials, units: 'SI', current: true, changed: false });

describe('MB-E35.3 · reviewWall (el bloqueo del cruce rígido)', () => {
  const roleDoc = [rock(), concrete()];
  const legacyDoc = [rock(), mat('suelo')];

  it('con rol: una base en el concreto con rol bloquea', () => {
    expect(review(roleDoc, 1)?.status).toBe('blocked');
    expect(review(roleDoc, 1)?.crossing).toEqual(['bishop']);
  });

  it('con rol: una base en un suelo de 5000/45 no bloquea', () => {
    expect(review(roleDoc, 0)?.crossing).toEqual([]);
    expect(review(roleDoc, 0)?.status).not.toBe('blocked');
  });

  it('con rol y sin origen: lo mismo (el archivo reabierto de un documento del puente)', () => {
    expect(review(roleDoc, 1, null)?.status).toBe('blocked');
    expect(review(roleDoc, 0, null)).toBeNull();
  });

  it('sin rol (archivo heredado): la roca de 5000/45 bloquea y el concreto sin rol no', () => {
    expect(review(legacyDoc, 0)?.status).toBe('blocked');
    expect(review(legacyDoc, 1)?.crossing).toEqual([]);
  });

  it('`role: null` no es rol: el documento sigue en el criterio heredado', () => {
    expect(review([{ ...rock(), role: null } as Material, mat('suelo')], 0)?.status).toBe('blocked');
  });

  it('la firma del origen sigue al material con rol, no al suelo de 5000/45', () => {
    const sign = (c: Partial<Material>, r: Partial<Material>) =>
      originSignature({ regions: [{ material: 'concreto', polygon: square(0, 0, 1, 1) }], materials: [rock(r), concrete(c)], units: 'SI' });
    expect(sign({ cohesion: 3600 }, {})).not.toBe(sign({}, {}));
    expect(sign({}, { cohesion: 6000 })).toBe(sign({}, {}));
  });
});

// ───────── slopeToWall: «este talud ya es un muro» ─────────
const slope = (materials: Material[]): ModelDoc =>
  ({
    format: 'opengeoslide',
    version: '0.9',
    meta: { id: 'corte', title: 'Corte' },
    units: 'SI',
    materials,
    regions: [{ material: materials[0]!.id, polygon: [[0, -12], [0, 6], [20, 6], [20, 0], [40, 0], [40, -12]] as Point[] }],
    analysis: { methods: ['bishop'] },
  }) as unknown as ModelDoc;
const fromWall = (doc: ModelDoc): boolean => slopeToWall(doc, 'soldier_pile_lagging').rows.some((r) => r.id === 'from-wall' && r.status === 'block');

describe('MB-E35.3 · slopeToWall (el talud que ya es un muro)', () => {
  it('con rol: la región con el concreto con rol es un muro; una roca de 5000/45 en otra región no lo vuelve muro', () => {
    expect(fromWall(slope([concrete()]))).toBe(true);
    const rockRegion = slope([rock(), concrete()]); // la región usa la roca; el concreto con rol está en la lista sin región
    expect(fromWall(rockRegion)).toBe(false);
  });

  it('sin rol: la roca de 5000/45 sigue siendo un muro (criterio heredado)', () => {
    expect(fromWall(slope([rock()]))).toBe(true);
    expect(fromWall(slope([mat('arena', { cohesion: 0, friction_angle: 32 })]))).toBe(false);
  });
});

// ───────── Dividir región ─────────
const LINE: Point[] = [[25, -2], [25, 12]];

describe('MB-E35.3 · Dividir región', () => {
  it('con rol: dividir la región del concreto conserva el material con rol en las dos partes, sin copia', () => {
    const store = createEditorStore(withRole());
    const plan = planSplit(store.getState().doc, { kind: 'region', regionIndex: 2 }, LINE);
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.actions.some((a) => a.type === 'material/upsert')).toBe(false);
    runActions(store, plan.actions);
    const doc = store.getState().doc;
    expect(doc.materials.map((m) => m.id)).toEqual(['m1', 'roca', 'concreto']);
    expect(doc.regions.map((r) => r.material)).toEqual(['m1', 'roca', 'concreto', 'concreto']);
    expect(store.getState().refusal).toBeUndefined();
    expect(plan.announce).toContain('Las dos partes conservan el material del muro.');
  });

  it('con rol: dividir la región de la roca de 5000/45 sí crea el material nuevo (es un suelo)', () => {
    const doc = withRole();
    const plan = planSplit(doc, { kind: 'region', regionIndex: 1 }, [[15, -2], [15, 12]]);
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.actions.some((a) => a.type === 'material/upsert')).toBe(true);
    expect(plan.announce).not.toContain('conservan el material del muro');
  });

  it('sin rol: dividir la roca de 5000/45 conserva su material (criterio heredado)', () => {
    const plan = planSplit(legacy(), { kind: 'region', regionIndex: 1 }, [[15, -2], [15, 12]]);
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.actions.some((a) => a.type === 'material/upsert')).toBe(false);
    expect(plan.announce).toContain('Las dos partes conservan el material del muro.');
  });
});

// ───────── El reductor: protección, invariante y anuncios ─────────
const fresh = (doc: ModelDoc): EditorState => createInitialState(doc, 'a.ogs.json');

describe('MB-E35.3 · el reductor', () => {
  it('con rol: «Nuevo material» con 5000/45 se acepta (un suelo propio)', () => {
    const next = reduce(fresh(withRole()), { type: 'material/upsert', material: mat('propio', { name: 'Mi roca', cohesion: 5000, friction_angle: 45 }) });
    expect(next.refusal).toBeUndefined();
    expect(next.doc.materials.map((m) => m.id)).toContain('propio');
  });

  it('con rol: un suelo con el id reservado y el nombre reservado se acepta y se edita', () => {
    const base = reduce(fresh(withRole()), { type: 'material/upsert', material: mat(RIGID_MATERIAL_ID, { name: RIGID_NAME, cohesion: 15, friction_angle: 30 }) });
    expect(base.refusal).toBeUndefined();
    const edited = reduce(base, { type: 'material/upsert', material: mat(RIGID_MATERIAL_ID, { name: RIGID_NAME, cohesion: 16, friction_angle: 30 }) });
    expect(edited.refusal).toBeUndefined();
  });

  it('con rol: la roca de 5000/45 se edita (no está protegida); el concreto con rol no', () => {
    const state = fresh(withRole());
    const rockEdited = reduce(state, { type: 'material/upsert', material: rock({ friction_angle: 44 }) });
    expect(rockEdited.refusal).toBeUndefined();
    expect(rockEdited.doc.materials[1]?.friction_angle).toBe(44);
    const wallEdited = reduce(state, { type: 'material/upsert', material: concrete({ friction_angle: 41 }) });
    expect(wallEdited.refusal?.text).toBeTruthy();
    expect(wallEdited.doc).toBe(state.doc);
  });

  it('sin rol: «Nuevo material» con 5000/45 se rechaza, con el texto reservado de MB-E33.10.d', () => {
    const next = reduce(fresh(legacy()), { type: 'material/upsert', material: mat('propio', { cohesion: 5000, friction_angle: 45 }) });
    expect(next.refusal?.text).toContain('está reservado al muro que crea el puente');
  });

  it('el anuncio de reasignar dice que el muro ya no está solo si el material con rol era el de esa región', () => {
    const toSoil = reduce(fresh(withRole()), { type: 'region/setMaterial', regionIndex: 2, materialId: 'm1' });
    expect(toSoil.announcement?.text).toBe('La región del muro quedó con «m1»: el muro ya no está en el modelo y el FS es el de ese material.');
    // La roca de 5000/45 no es el muro de un documento con rol: reasignarla no anuncia nada.
    expect(reduce(fresh(withRole()), { type: 'region/setMaterial', regionIndex: 1, materialId: 'm1' }).announcement).toBeUndefined();
    // Con el muro en dos regiones, el anuncio nombra la que sigue (solo la del material con rol, no la roca).
    const two = withRole();
    two.regions = [...two.regions, { material: 'concreto', polygon: square(30, 0, 40, 10) }];
    const text = reduce(fresh(two), { type: 'region/setMaterial', regionIndex: 2, materialId: 'm1' }).announcement?.text ?? '';
    expect(text).toContain('el muro sigue en el modelo en la región 4 («Concreto»)');
    expect(text).not.toContain('«Roca»');
  });

  it('sin rol: reasignar la región de la roca de 5000/45 anuncia que el muro ya no está (criterio heredado)', () => {
    const next = reduce(fresh(legacy()), { type: 'region/setMaterial', regionIndex: 1, materialId: 'm1' });
    expect(next.announcement?.text).toContain('el muro ya no está en el modelo');
  });
});

describe('MB-E35.3 · la invariante (protectionBreach) y «Solo cambiar la etiqueta» (unitsLabelRefusal)', () => {
  it('con rol: convertir a imperial conserva el material con rol y no marca la roca (el rol no depende de las cifras)', () => {
    const doc = withRole();
    const converted = applyCommand(doc, { type: 'units/convert', units: 'imperial' });
    expect(converted).not.toBeNull();
    expect(protectionBreach(doc, converted!)).toBeNull();
  });

  it('con rol, la etiqueta imperial se rechaza por el material con rol (cambiaría su c′ en kPa), no por la roca', () => {
    const doc = withRole();
    const text = unitsLabelRefusal(doc, 'imperial');
    expect(text).toContain('Cambiaría la resistencia del muro del puente sin convertirla');
    // Sin material con rol en el modelo y con una roca de 5000/45: en modo heredado el rechazo lo da la roca; con un rol, un suelo de 5000/45 solo no lo da.
    const onlyRockWithRoleElsewhere = { ...doc, materials: [mat('m1'), rock(), concrete()], regions: doc.regions.filter((r) => r.material !== 'concreto') };
    expect(unitsLabelRefusal(onlyRockWithRoleElsewhere, 'imperial')).toContain('«Concreto»');
  });

  it('con rol y un material del muro sin región, el texto lo nombra y dice cómo quitarlo; la roca no se nombra', () => {
    const doc = { ...withRole(), regions: withRole().regions.filter((r) => r.material !== 'concreto') };
    const text = unitsLabelRefusal(doc, 'imperial') ?? '';
    expect(text).toContain('El material «Concreto» del muro sigue en la lista aunque ninguna región lo usa');
    expect(text).not.toContain('Roca');
  });

  it('con rol, «Solo cambiar la etiqueta» entre etiquetas que no cambian los kPa se ofrece', () => {
    expect(unitsLabelRefusal(withRole(), 'metrico')).toBeNull();
  });

  it('con rol, la etiqueta no puede volver protegido (`created`) a un suelo: el modo del rol no tiene ese caso', () => {
    const imperial = { ...withRole('imperial'), materials: [mat('m1'), rock({ cohesion: RIGID_COHESION * 20.885434 }), concrete()] };
    expect(protectionBreach(imperial, { materials: imperial.materials, units: 'SI' })).toBeNull();
  });

  it('sin rol, la etiqueta imperial se rechaza por la roca de 5000/45 (criterio heredado)', () => {
    expect(unitsLabelRefusal(legacy(), 'imperial')).toContain('Cambiaría la resistencia del muro del puente sin convertirla');
  });
});

// ───────── validateLocal: la nota del id reservado ─────────
describe('MB-E35.3 · la nota del id reservado (MB-E33.1)', () => {
  const noted = (doc: ModelDoc) => validateLocal(doc).filter((i) => i.code === 'editor.reserved_material_id');
  const withReserved = (role: boolean): ModelDoc => {
    const base = role ? withRole() : legacy();
    return { ...base, materials: [...base.materials, reservedSoil()], regions: [...base.regions, { material: RIGID_MATERIAL_ID, polygon: square(30, 0, 40, 10) }] };
  };

  it('sin rol, un suelo con el id reservado recibe la nota', () => {
    expect(noted(withReserved(false))).toHaveLength(1);
  });

  it('con rol, el id reservado ya no se avisa: un suelo es un suelo', () => {
    expect(noted(withReserved(true))).toEqual([]);
  });
});
