// MB-E33.1 (R-W-06): un material con el id reservado `muro-rigido` que no es el muro (ni sus propiedades ni su nombre) no bloquea; el
// diagnóstico lo dice como nota, con «Ir al campo» al nombre del material.
import { describe, expect, it } from 'vitest';
import { RIGID_NAME } from '../../bridge/rows';
import { UNIT_FACTORS } from './units';
import type { Material, Point } from '../../engine/types';
import type { ModelDoc } from '../types';
import { validateLocal } from './validateLocal';

const CUT: Point[] = [[0, -12], [0, 6], [20, 6], [20, 0], [40, 0], [40, -12]];
const doc = (...materials: Material[]): ModelDoc =>
  ({
    format: 'opengeoslide',
    version: '0.3',
    meta: { id: 'corte', title: 'Corte' },
    units: 'SI',
    materials,
    regions: materials.map((m, i) => ({ material: m.id, polygon: i === 0 ? CUT : [[0, -20], [0, -12], [40, -12], [40, -20]] as Point[] })),
    analysis: { methods: ['bishop'], surface: { type: 'circle', xc: 20, yc: 12, r: 14 } },
  }) as unknown as ModelDoc;
const mat = (over: Partial<Material>): Material => ({ id: 'arena', name: 'Arena', model: 'mohr_coulomb', unit_weight: 18, cohesion: 0, friction_angle: 32, ...over }) as Material;
const reserved = (d: ModelDoc) => validateLocal(d).filter((i) => i.code === 'editor.reserved_material_id');

describe('validateLocal · id reservado del muro rígido (MB-E33.1)', () => {
  it('un suelo con el id «muro-rigido» da una nota (no un error) que lleva a su nombre', () => {
    const issues = reserved(doc(mat({ id: 'muro-rigido', name: 'Arena natural', cohesion: 5, friction_angle: 35 })));
    expect(issues).toEqual([
      {
        source: 'local',
        severity: 'nota',
        code: 'editor.reserved_material_id',
        text: 'El material «Arena natural» usa el identificador reservado «muro-rigido» pero no tiene las propiedades de la región rígida del puente; no se trata como muro.',
        path: '/materials/0/name',
      },
    ]);
    expect(validateLocal(doc(mat({ id: 'muro-rigido', name: 'Arena natural' }))).some((i) => i.severity === 'error')).toBe(false);
  });

  it('el material del puente (con su id) no da la nota: sí es el muro', () => {
    expect(reserved(doc(mat({ id: 'muro-rigido', name: RIGID_NAME, cohesion: 5000, friction_angle: 45 })))).toEqual([]);
    expect(reserved(doc(mat({ id: 'muro-rigido', name: RIGID_NAME, cohesion: 0, friction_angle: 30 })))).toEqual([]);
  });

  it('un talud sin el id reservado no da la nota', () => {
    expect(reserved(doc(mat({})))).toEqual([]);
  });
});

describe('validateLocal · id reservado con unidades (MB-E33.10.a)', () => {
  const imperial = (...materials: Material[]): ModelDoc => ({ ...doc(...materials), units: 'imperial' }) as ModelDoc;
  const WALL_PSF = 5000 * UNIT_FACTORS.stress;

  it('en imperial, c′ = 5000 psf con φ′ = 45° no es el muro: el suelo con el id reservado da la nota', () => {
    expect(reserved(imperial(mat({ id: 'muro-rigido', name: 'Arena natural', cohesion: 5000, friction_angle: 45 })))).toHaveLength(1);
  });

  it('en imperial, el muro convertido con su id y otro nombre sí es el muro: sin nota', () => {
    expect(reserved(imperial(mat({ id: 'muro-rigido', name: 'Pantalla', cohesion: WALL_PSF, friction_angle: 45 })))).toEqual([]);
  });
});

