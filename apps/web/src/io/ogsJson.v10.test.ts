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
import type { ModelDoc } from '../editor/types';
import { engineModel, minimalVersion, openOgsJson, saveOgsJson, VERSION_FIELD_TABLE, v09Fields, v10Fields } from './ogsJson';

type Json = Record<string, unknown>;

const LINE = { id: 'colgada', line: [[20, 22], [70, 28]] };
const GRID = { id: 'g1', quantity: 'total_head', interpolation: 'tin', points: [[0, 0, 1], [1, 0, 1], [0, 1, 1]] };
// AG-2 (E20b §1): el desembalse rápido y la envolvente R.
const RD: Json = { method: 'duncan_3_stage', piezometric_line_before: [[0, 10], [20, 10]] };
const ENV: Json = { c_r: 1200, phi_r: 16 };

/** Presa homogénea con la línea de después (la de hoy) y, con `withDrawdown`, el desembalse 10 → 2. */
function dam(withDrawdown: boolean, version = '0.10'): Json {
  return {
    format: 'opengeoslide',
    version,
    meta: { id: 'presa', title: 'Presa homogénea' },
    units: 'SI',
    materials: [{ id: 'dam', name: 'Dam', model: 'mohr_coulomb', unit_weight: 20, cohesion: 5, friction_angle: 30, ...(withDrawdown ? { drawdown: ENV } : {}) }],
    regions: [{ material: 'dam', polygon: [[0, 0], [0, 12], [30, 12], [50, 0]] }],
    water: { unit_weight: 9.81, piezometric_line: [[0, 2], [50, 2]] },
    slope: { direction: 'auto' },
    analysis: {
      methods: ['bishop', 'spencer'],
      slices: 25,
      surface: { type: 'circle', xc: 22, yc: 30, r: 22 },
      ...(withDrawdown ? { rapid_drawdown: RD } : {}),
    },
  };
}

const open = (m: unknown) => openOgsJson(JSON.stringify(m));
const docOf = (m: unknown): ModelDoc => {
  const r = open(m);
  expect(r.issues.filter((i) => i.severity === 'error'), 'el archivo debe abrirse').toEqual([]);
  return r.doc as ModelDoc;
};
const saved = (doc: ModelDoc): Json => JSON.parse(saveOgsJson(doc)) as Json;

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
      // AG-2 (E20b §1): la envolvente R del material y el desembalse rápido
      [withMaterial({ drawdown: { c_r: 1200, phi_r: 16 } }), 'materials[0].drawdown', '/materials/0/drawdown'],
      [model({ analysis: { methods: ['bishop'], slices: 20, rapid_drawdown: RD } }), 'analysis.rapid_drawdown', '/analysis/rapid_drawdown'],
    ];
    for (const [m, field, path] of cases) {
      const found = v10Fields(m);
      expect(found.length, field).toBe(1);
      expect(found[0], field).toMatchObject({ field, path });
    }
  });

  it('el orden es el de F10.1: el agua, material por material (piezometric, pore_grid, hu, bbar, bbar_fill, drawdown), las cargas, el desembalse y el objetivo', () => {
    const all = model({
      water: { piezometrics: [LINE], pore_grids: [GRID] },
      loads: [{ type: 'udl', x1: 1, x2: 2, q: 3, excess_pore_pressure: false }],
      analysis: {
        methods: ['bishop'],
        slices: 20,
        rapid_drawdown: RD,
        probabilistic: { variables: [{ id: 'n', target: { water: 'piezometric_shift', piezometric: 'colgada' } }] },
      },
    });
    (all.materials as Json[])[0] = { id: 'a', name: 'A', model: 'mohr_coulomb', unit_weight: 20, cohesion: 3, friction_angle: 20, bbar_fill: true, hu: 0.5, piezometric: 'dry', drawdown: ENV };
    expect(v10Fields(all).map((f) => f.field)).toEqual([
      'water.piezometrics',
      'water.pore_grids',
      'materials[0].piezometric',
      'loads[0].excess_pore_pressure',
      'analysis.rapid_drawdown',
      'analysis.probabilistic.variables[0].target.piezometric',
    ]);
    // dentro del material, `drawdown` es el último: con `bbar_fill` presente gana `bbar_fill`; solo, nombra `drawdown`
    expect(withMaterial({ bbar_fill: true, drawdown: ENV })).toBeDefined();
    expect(v10Fields(withMaterial({ bbar_fill: true, drawdown: ENV })).map((f) => f.field)).toEqual(['materials[0].bbar_fill']);
    expect(v10Fields(withMaterial({ drawdown: ENV })).map((f) => f.field)).toEqual(['materials[0].drawdown']);
  });

  it('`null`, ausente y un modelo vacío no son campo', () => {
    expect(v10Fields({})).toEqual([]);
    expect(v10Fields(null)).toEqual([]);
    expect(v10Fields(model())).toEqual([]);
    const nulls = withMaterial({ piezometric: null, pore_grid: null, hu: null, bbar: null, bbar_fill: null, drawdown: null });
    nulls.water = { piezometrics: null, pore_grids: null };
    nulls.loads = [{ type: 'udl', x1: 1, x2: 2, q: 3, excess_pore_pressure: null }];
    nulls.analysis = { methods: ['bishop'], slices: 20, rapid_drawdown: null };
    expect(v10Fields(nulls)).toEqual([]);
  });
});

describe('v0.10 (AG-2, E20b §1): el desembalse rápido entra y sale sin pérdida', () => {
  it('abre, guarda con la versión mínima 0.10 y vuelve a abrir igual (ida y vuelta)', () => {
    const doc = docOf(dam(true));
    expect(minimalVersion(doc)).toBe('0.10');
    const text = saveOgsJson(doc);
    const out = JSON.parse(text) as Json;
    expect(out.version).toBe('0.10');
    expect((out.materials as Json[])[0]!.drawdown).toEqual(ENV);
    expect((out.analysis as Json).rapid_drawdown).toEqual(RD);
    const again = docOf(JSON.parse(text));
    expect(again.materials[0]!.drawdown).toEqual(ENV);
    expect(again.analysis.rapid_drawdown).toEqual(RD);
    expect(saveOgsJson(again)).toBe(text);
    // el modelo que se manda al motor conserva la 0.10 y el bloque
    expect(engineModel(doc).version).toBe('0.10');
    expect(engineModel(doc).analysis.rapid_drawdown).toEqual(RD);
  });

  it('los tres métodos y la línea de antes salen tal cual, y las claves internas en el orden del contrato', () => {
    for (const method of ['duncan_3_stage', 'usace_2_stage', 'bbar'] as const) {
      const m = dam(true);
      (m.analysis as Json).rapid_drawdown = { piezometric_line_before: [[0, 10], [50, 10]], method };
      const out = saved(docOf(m));
      expect((out.analysis as Json).rapid_drawdown, method).toEqual({ method, piezometric_line_before: [[0, 10], [50, 10]] });
    }
    const m = dam(true);
    (m.materials as Json[])[0]!.drawdown = { phi_r: 16, c_r: 1200 };
    const out = saved(docOf(m));
    const material = (out.materials as Json[])[0]!;
    expect(Object.keys(material)).toEqual(['id', 'name', 'model', 'unit_weight', 'cohesion', 'friction_angle', 'drawdown']);
    expect(Object.keys(material.drawdown as Json)).toEqual(['c_r', 'phi_r']);
    const analysis = out.analysis as Json;
    expect(Object.keys(analysis).at(-1)).toBe('rapid_drawdown');
    expect(Object.keys(analysis.rapid_drawdown as Json)).toEqual(['method', 'piezometric_line_before']);
  });

  it('`bbar` (AG-1) entra y sale junto con el método `bbar`', () => {
    const m = dam(true);
    (m.analysis as Json).rapid_drawdown = { method: 'bbar', piezometric_line_before: [[0, 10], [50, 10]] };
    delete (m.materials as Json[])[0]!.drawdown;
    (m.materials as Json[])[0]!.bbar = 1;
    const out = saved(docOf(m));
    expect((out.materials as Json[])[0]!.bbar).toBe(1);
    expect((out.materials as Json[])[0]!.drawdown).toBeUndefined();
    expect(v10Fields(out).map((f) => f.field)).toEqual(['materials[0].bbar', 'analysis.rapid_drawdown']);
  });

  it('un `null` es ausente: no se escribe y no sube la versión mínima', () => {
    const m = dam(false);
    (m.materials as Json[])[0]!.drawdown = null;
    (m.analysis as Json).rapid_drawdown = null;
    (m.analysis as Json).probabilistic = null;
    const doc = docOf({ ...m, version: '0.9' });
    expect(minimalVersion(doc)).not.toBe('0.10');
    expect(versionAtLeast('0.10', minimalVersion(doc))).toBe(true);
    const out = saved(doc);
    expect((out.materials as Json[])[0]!.drawdown).toBeUndefined();
    expect((out.analysis as Json).rapid_drawdown).toBeUndefined();
    expect(v10Fields(out)).toEqual([]);
  });

  it('la compuerta de la web nombra los dos campos con el texto exacto del motor', () => {
    const m = dam(true);
    m.version = '0.9';
    const errors = open(m).issues.filter((i) => i.severity === 'error');
    expect(errors.map((i) => [i.code, i.path, i.text])).toContainEqual([
      'io.version_fields',
      '/materials/0/drawdown',
      'materials[0].drawdown requiere version "0.10"',
    ]);
    expect(errors.map((i) => [i.code, i.path, i.text])).toContainEqual([
      'io.version_fields',
      '/analysis/rapid_drawdown',
      'analysis.rapid_drawdown requiere version "0.10"',
    ]);
    // `analysis.rapid_drawdown` solo, sin la envolvente: es el único campo que nombra
    const only = dam(true);
    only.version = '0.9';
    delete (only.materials as Json[])[0]!.drawdown;
    expect(open(only).issues.filter((i) => i.severity === 'error').map((i) => i.text)).toEqual(['analysis.rapid_drawdown requiere version "0.10"']);
  });
});
