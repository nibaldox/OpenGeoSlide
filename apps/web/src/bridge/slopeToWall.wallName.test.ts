// MB-E37.5 (R-S-06): la fila de bloqueo «from-wall» de `slopeToWall` nombra el material del muro que usa la región (el primero de la lista que cumple el predicado y tiene región), no la
// constante `RIGID_NAME`. Solo con `fromWall` y sin una región así, usa la constante.
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../editor/types';
import type { Material, Point } from '../engine/types';
import { RIGID_MATERIAL_ID, RIGID_NAME } from './rigidMaterial';
import { slopeToWall } from './slopeToWall';

const CUT: Point[] = [[0, -12], [0, 6], [20, 6], [20, 0], [40, 0], [40, -12]];
const mat = (over: Partial<Material>): Material => ({ id: 'arena', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 32, ...over }) as Material;
const doc = (materials: Material[], regionMaterials: string[], version = '0.9'): ModelDoc =>
  ({
    format: 'opengeoslide',
    version,
    meta: { id: 'corte', title: 'Corte' },
    units: 'SI',
    materials,
    regions: regionMaterials.map((material) => ({ material, polygon: CUT })),
    analysis: { methods: ['bishop'] },
  }) as unknown as ModelDoc;
const fromWallRow = (d: ModelDoc, options?: { fromWall?: boolean }) => slopeToWall(d, 'soldier_pile_lagging', options).rows.find((r) => r.id === 'from-wall');

describe('MB-E37.5 · el nombre del muro en la fila de bloqueo', () => {
  it('con rol: el material con rol que usa la región, con su nombre', () => {
    const row = fromWallRow(doc([mat({}), mat({ id: 'concreto', name: 'Hormigón del voladizo', role: 'rigid_wall' })], ['arena', 'concreto']));
    expect(row).toMatchObject({ status: 'block', slope: 'material «Hormigón del voladizo»' });
  });

  it('con rol y dos materiales con rol: el primero de la lista que tiene región', () => {
    const materials = [mat({}), mat({ id: 'sin-region', name: 'Muro sin región', role: 'rigid_wall' }), mat({ id: 'franja', name: 'Franja', role: 'rigid_wall' }), mat({ id: 'losa', name: 'Losa', role: 'rigid_wall' })];
    expect(fromWallRow(doc(materials, ['arena', 'losa', 'franja']))?.slope).toBe('material «Franja»');
  });

  it('heredado, por propiedades: el nombre del material de 5000/45 que usa la región', () => {
    const row = fromWallRow(doc([mat({ id: 'estructura', name: 'Hormigón armado', cohesion: 5000, friction_angle: 45 })], ['estructura'], '0.3'));
    expect(row?.slope).toBe('material «Hormigón armado»');
  });

  it('el material del puente conserva su nombre', () => {
    const row = fromWallRow(doc([mat({ id: RIGID_MATERIAL_ID, name: RIGID_NAME, role: 'rigid_wall' })], [RIGID_MATERIAL_ID]));
    expect(row?.slope).toBe(`material «${RIGID_NAME}»`);
  });

  it('solo con `fromWall` y sin una región con el muro, usa la constante', () => {
    expect(fromWallRow(doc([mat({})], ['arena']), { fromWall: true })?.slope).toBe(`material «${RIGID_NAME}»`);
    // El muro sin región tampoco cuenta: con `fromWall` y el muro sin usar, la constante.
    const unused = doc([mat({}), mat({ id: 'concreto', name: 'Hormigón', role: 'rigid_wall' })], ['arena']);
    expect(fromWallRow(unused, { fromWall: true })?.slope).toBe(`material «${RIGID_NAME}»`);
  });

  it('con `fromWall` y una región con el muro, nombra ese material', () => {
    const d = doc([mat({}), mat({ id: 'concreto', name: 'Hormigón', role: 'rigid_wall' })], ['arena', 'concreto']);
    expect(fromWallRow(d, { fromWall: true })?.slope).toBe('material «Hormigón»');
  });
});
