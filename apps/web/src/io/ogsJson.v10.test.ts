// AG-0 (F10.1, v0.10): la tabla «campo → versión» de AG-1, con el orden de `first_v10_field` del motor, `null` como ausente, el campo
// `target.piezometric` del bloque probabilístico y las versiones como tuplas (mayor, menor). Los textos de rechazo del motor real
// (`<campo> requiere version "0.10"`) se contrastan en la prueba del CLI de verification/tools/test_schema.py; aquí se fija la tabla de la web.
import { describe, expect, it } from 'vitest';
import {
  OGS_V09,
  OGS_V10,
  OGS_VERSIONS,
  parseOgsVersion,
  supportedVersionsText,
  unknownVersionMessage,
  versionAtLeast,
} from '../engine/materialModels';
import type { KnownOgsVersion } from '../engine/materialModels';
import { VERSION_FIELD_TABLE, v09Fields, v10Fields } from './ogsJson';

type Json = Record<string, unknown>;

const LINE = { id: 'colgada', line: [[20, 22], [70, 28]] };
const GRID = { id: 'g1', quantity: 'total_head', interpolation: 'tin', points: [[0, 0, 1], [1, 0, 1], [0, 1, 1]] };

function model(extra: Json = {}): Json {
  return {
    format: 'opengeoslide',
    version: '0.10',
    materials: [{ id: 'a', name: 'A', model: 'mohr_coulomb', unit_weight: 20, cohesion: 3, friction_angle: 20 }],
    regions: [{ material: 'a', polygon: [[0, 0], [0, 5], [10, 5], [10, 0]] }],
    analysis: { methods: ['bishop'], slices: 20 },
    ...extra,
  };
}

const withMaterial = (patch: Json, index = 0): Json => {
  const m = model();
  const mats = [...(m.materials as Json[])];
  mats[index] = { ...mats[index], ...patch };
  return { ...m, materials: mats };
};

describe('F10.1: las versiones como tuplas (mayor, menor)', () => {
  it('parseOgsVersion lee `<dígitos>.<dígitos>` y nada más', () => {
    expect(parseOgsVersion('0.10')).toEqual([0, 10]);
    expect(parseOgsVersion('0.9')).toEqual([0, 9]);
    expect(parseOgsVersion('1.0')).toEqual([1, 0]);
    for (const bad of ['', '0', '0.', '.9', '0.09', '00.9', '0.9 ', ' 0.9', 'v0.9', '0.9.1', '0,9', '-0.9', '0.x', 0.9, null, undefined]) {
      expect(parseOgsVersion(bad), String(bad)).toBeNull();
    }
  });

  it('0.9 < 0.10 < 0.11, y el orden de texto no es el de las versiones', () => {
    expect(versionAtLeast('0.10', '0.9')).toBe(true);
    expect(versionAtLeast('0.9', '0.10')).toBe(false);
    expect(versionAtLeast('0.11', '0.10')).toBe(true);
    expect(versionAtLeast('0.10', '0.11' as KnownOgsVersion)).toBe(false);
    expect(['0.10', '0.9'].sort()).toEqual(['0.10', '0.9']); // el texto pone la 0.10 antes de la 0.9
    const tuples = OGS_VERSIONS.map((v) => parseOgsVersion(v) as readonly [number, number]);
    for (let i = 1; i < tuples.length; i += 1) {
      const [a, b] = [tuples[i - 1] as readonly [number, number], tuples[i] as readonly [number, number]];
      expect(a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]), `${OGS_VERSIONS[i - 1]} < ${OGS_VERSIONS[i]}`).toBe(true);
    }
    expect(OGS_V09).toBe('0.9');
    expect(OGS_V10).toBe('0.10');
    expect(OGS_VERSIONS.at(-1)).toBe(OGS_V10);
  });

  it('el mensaje de versión desconocida enumera las diez y la 0.11 es desconocida', () => {
    expect(unknownVersionMessage('0.11')).toBe(
      'version debe ser "0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9" o "0.10", no "0.11"',
    );
    expect(supportedVersionsText()).toBe('0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9 y 0.10');
  });
});

describe('F10.1: v10Fields y la tabla campo → versión', () => {
  it('es la última puerta de la tabla, después de la 0.9', () => {
    expect(VERSION_FIELD_TABLE.at(-1)).toMatchObject({ version: '0.10', fields: v10Fields });
    expect(VERSION_FIELD_TABLE.at(-2)).toMatchObject({ version: '0.9', fields: v09Fields });
  });

  it('nombra cada campo con la ruta y el nombre del motor', () => {
    const cases: [Json, string, string][] = [
      [model({ water: { piezometrics: [LINE] } }), 'water.piezometrics', '/water/piezometrics'],
      [model({ water: { pore_grids: [GRID] } }), 'water.pore_grids', '/water/pore_grids'],
      [withMaterial({ piezometric: 'dry' }), 'materials[0].piezometric', '/materials/0/piezometric'],
      [withMaterial({ pore_grid: 'g1' }), 'materials[0].pore_grid', '/materials/0/pore_grid'],
      [withMaterial({ hu: 'auto' }), 'materials[0].hu', '/materials/0/hu'],
      [withMaterial({ bbar: 0.5 }), 'materials[0].bbar', '/materials/0/bbar'],
      [withMaterial({ bbar_fill: false }), 'materials[0].bbar_fill', '/materials/0/bbar_fill'],
      [
        model({ loads: [{ type: 'line', x: 1, p: 1 }, { type: 'udl', x1: 1, x2: 2, q: 3, excess_pore_pressure: true }] }),
        'loads[1].excess_pore_pressure',
        '/loads/1/excess_pore_pressure',
      ],
      [
        model({
          analysis: {
            methods: ['bishop'],
            slices: 20,
            probabilistic: { variables: [{ id: 'n', target: { water: 'piezometric_shift', piezometric: 'colgada' } }] },
          },
        }),
        'analysis.probabilistic.variables[0].target.piezometric',
        '/analysis/probabilistic/variables/0/target/piezometric',
      ],
    ];
    for (const [m, field, path] of cases) {
      const found = v10Fields(m);
      expect(found.length, field).toBe(1);
      expect(found[0], field).toMatchObject({ field, path });
    }
  });

  it('el orden es el de F10.1: el agua, material por material (piezometric, pore_grid, hu, bbar, bbar_fill), las cargas y el objetivo', () => {
    const all = model({
      water: { piezometrics: [LINE], pore_grids: [GRID] },
      loads: [{ type: 'udl', x1: 1, x2: 2, q: 3, excess_pore_pressure: false }],
      analysis: {
        methods: ['bishop'],
        slices: 20,
        probabilistic: { variables: [{ id: 'n', target: { water: 'piezometric_shift', piezometric: 'colgada' } }] },
      },
    });
    (all.materials as Json[])[0] = { id: 'a', name: 'A', model: 'mohr_coulomb', unit_weight: 20, cohesion: 3, friction_angle: 20, bbar_fill: true, hu: 0.5, piezometric: 'dry' };
    expect(v10Fields(all).map((f) => f.field)).toEqual([
      'water.piezometrics',
      'water.pore_grids',
      'materials[0].piezometric',
      'loads[0].excess_pore_pressure',
      'analysis.probabilistic.variables[0].target.piezometric',
    ]);
  });

  it('`null`, ausente y un modelo vacío no son campo', () => {
    expect(v10Fields({})).toEqual([]);
    expect(v10Fields(null)).toEqual([]);
    expect(v10Fields(model())).toEqual([]);
    const nulls = withMaterial({ piezometric: null, pore_grid: null, hu: null, bbar: null, bbar_fill: null });
    nulls.water = { piezometrics: null, pore_grids: null };
    nulls.loads = [{ type: 'udl', x1: 1, x2: 2, q: 3, excess_pore_pressure: null }];
    expect(v10Fields(nulls)).toEqual([]);
  });
});
