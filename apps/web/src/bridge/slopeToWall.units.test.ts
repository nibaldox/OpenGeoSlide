// MB-E33.10.a (R-P-02, R-P-04): el puente talud → muro reconoce el material del muro con las unidades del talud. En imperial, el muro convertido
// (104 427,17 psf) bloquea con «from-wall»; c′ = 5000 psf con φ′ = 45° (una roca) no.
import { describe, expect, it } from 'vitest';
import { UNIT_FACTORS } from '../editor/state/units';
import type { ModelDoc } from '../editor/types';
import type { Material, Point } from '../engine/types';
import { slopeToWall } from './slopeToWall';

const CUT: Point[] = [[0, -12], [0, 6], [20, 6], [20, 0], [40, 0], [40, -12]];
const doc = (units: string, material: Material): ModelDoc =>
  ({
    format: 'opengeoslide',
    version: '0.3',
    meta: { id: 'corte', title: 'Corte' },
    units,
    materials: [material],
    regions: [{ material: material.id, polygon: CUT }],
    analysis: { methods: ['bishop'] },
  }) as unknown as ModelDoc;
const mat = (over: Partial<Material>): Material => ({ id: 'roca', name: 'Roca', model: 'mohr_coulomb', unit_weight: 135, cohesion: 0, friction_angle: 32, ...over }) as Material;
const fromWall = (d: ModelDoc): boolean => slopeToWall(d, 'soldier_pile_lagging').rows.some((r) => r.id === 'from-wall' && r.status === 'block');

describe('slopeToWall · material del muro rígido con unidades (MB-E33.10.a)', () => {
  it('R-P-02: en imperial, el muro convertido (otro id y nombre) bloquea con «from-wall», no con «units»', () => {
    const d = doc('imperial', mat({ id: 'pantalla', name: 'Pantalla', cohesion: 5000 * UNIT_FACTORS.stress, friction_angle: 45 }));
    expect(fromWall(d)).toBe(true);
    expect(slopeToWall(d, 'soldier_pile_lagging').rows.some((r) => r.id === 'units')).toBe(false);
  });

  it('R-P-04: en imperial, c′ = 5000 psf con φ′ = 45° es una roca: no es «from-wall» (sí bloquea por las unidades)', () => {
    const d = doc('imperial', mat({ cohesion: 5000, friction_angle: 45 }));
    expect(fromWall(d)).toBe(false);
    expect(slopeToWall(d, 'soldier_pile_lagging').rows.some((r) => r.id === 'units' && r.status === 'block')).toBe(true);
  });

  it('en SI sigue bloqueando 5000 kPa con 45°', () => {
    expect(fromWall(doc('SI', mat({ cohesion: 5000, friction_angle: 45 })))).toBe(true);
  });
});
