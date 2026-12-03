// MB-E33.1: el puente talud → muro reconoce el material del muro con el criterio único de `rigidMaterial.ts` (R-C-06): un talud con el
// material del puente (por sus propiedades, o por su id y nombre) bloquea; un suelo que solo usa el id reservado (R-W-06) no.
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../editor/types';
import type { Material, Point } from '../engine/types';
import { WALL_KINDS } from '../wall/types';
import { slopeToWall, FROM_WALL_TEXT } from './slopeToWall';
import { RIGID_NAME } from './rows';

const CUT: Point[] = [[0, -12], [0, 6], [20, 6], [20, 0], [40, 0], [40, -12]];
const doc = (material: Material): ModelDoc =>
  ({
    format: 'opengeoslide',
    version: '0.3',
    meta: { id: 'corte', title: 'Corte' },
    units: 'SI',
    materials: [material],
    regions: [{ material: material.id, polygon: CUT }],
    analysis: { methods: ['bishop'] },
  }) as unknown as ModelDoc;
const mat = (over: Partial<Material>): Material => ({ id: 'arena', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 32, ...over }) as Material;
const blocks = (m: Material, kind: (typeof WALL_KINDS)[number] = 'soldier_pile_lagging'): boolean => slopeToWall(doc(m), kind).rows.some((r) => r.id === 'from-wall' && r.status === 'block');

describe('slopeToWall · material del muro rígido (MB-E33.1)', () => {
  it('el material del puente bloquea en los cuatro tipos, con el texto de MB-E31.9', () => {
    for (const kind of WALL_KINDS) {
      const r = slopeToWall(doc(mat({ id: 'muro-rigido', name: RIGID_NAME, cohesion: 5000, friction_angle: 45 })), kind);
      expect(r.blockers, kind).toBe(1);
      expect(r.rows[0]).toMatchObject({ id: 'from-wall', status: 'block', note: FROM_WALL_TEXT });
    }
  });

  it('(a) con otro id y otro nombre pero las propiedades del puente, bloquea (R-W-01)', () => {
    expect(blocks(mat({ id: 'estructura', name: 'Hormigón', cohesion: 5000, friction_angle: 45 }))).toBe(true);
  });

  it('(b) con el id y el nombre del puente y las propiedades editadas, bloquea', () => {
    expect(blocks(mat({ id: 'muro-rigido', name: RIGID_NAME, cohesion: 0, friction_angle: 30 }))).toBe(true);
  });

  it('el id reservado con un suelo propio (R-W-06) no bloquea: es un talud como cualquiera', () => {
    const r = slopeToWall(doc(mat({ id: 'muro-rigido', name: 'Arena natural', cohesion: 0, friction_angle: 35 })), 'cantilever_sheet_pile');
    expect(r.rows.some((x) => x.id === 'from-wall')).toBe(false);
    expect(r.blockers).toBe(0);
  });

  it('el mismo criterio que la revisión (R-C-06): ni el id «muro-rigido-bajo-fondo» ni el nombre del muro bastan por sí solos', () => {
    expect(blocks(mat({ id: 'muro-rigido-bajo-fondo', name: 'Roca intacta' }))).toBe(false);
    expect(blocks(mat({ id: 'suelo-normal', name: RIGID_NAME }))).toBe(false);
  });

  it('con `fromWall` (el talud trae el origen del muro) bloquea igual, sin material rígido', () => {
    const r = slopeToWall(doc(mat({})), 'soldier_pile_lagging', { fromWall: true });
    expect(r.rows[0]).toMatchObject({ id: 'from-wall', status: 'block' });
  });
});
