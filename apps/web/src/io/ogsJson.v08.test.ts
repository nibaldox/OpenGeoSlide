// Formato v0.8 en la web (F8.1 a F8.7, M1-0W): la tabla única «campo → versión» con los campos de F8.1, la versión mínima al guardar, la
// puerta de apertura con el mensaje del motor, la ida y vuelta sin pérdida de cada campo nuevo (presente y ausente, también dentro de `joints`)
// y el orden canónico de las claves. Nada de esto envía un modelo v0.8 al motor real: el binario de referencia es el de la v0.6.0 y no lee la 0.8.
// La comprobación con el motor nuevo (que acepte el archivo que guarda la web y devuelva un informe válido) está en `report/identity.v08.mjs`,
// detrás de `OGS_V08_ENGINE`; aquí no hay tests omitidos.
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../editor/types';
import { applyCommand } from '../editor/state/reducer';
import { baseDoc } from '../editor/state/testFixtures';
import { validateLocal } from '../editor/state/validateLocal';
import { OGS_V08, OGS_VERSIONS } from '../engine/materialModels';
import {
  VERSION_FIELD_TABLE,
  canonicalDoc,
  describePath,
  engineModel,
  minimalVersion,
  openOgsJson,
  saveOgsJson,
  v08Fields,
} from './ogsJson';

type Json = Record<string, unknown>;

const MC: Json = { id: 'mc', name: 'Suelo', model: 'mohr_coulomb', unit_weight: 20, cohesion: 10, friction_angle: 25 };
const HB: Json = { id: 'hb', name: 'Roca', model: 'hoek_brown', unit_weight: 26, ucs: 60000, gsi: 55, mi: 12, disturbance: 0.7 };
const BB: Json = { id: 'bb', name: 'Estratificación', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 };
const SN: Json = {
  id: 'sn',
  name: 'Arcilla',
  model: 'shear_normal',
  unit_weight: 20,
  ru: 0.3,
  strength_curve: [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]],
};
const UND: Json = { id: 'un', name: 'Lutita', model: 'undrained', unit_weight: 20, undrained_strength: 40, anisotropy: [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]] };
const RES: Json = { id: 'rs', name: 'Residual', model: 'mohr_coulomb', unit_weight: 22, cohesion: 20, friction_angle: 30, residual: { cohesion: 5, friction_angle: 22 } };
const JB: Json = { dip: 35, dip_direction: 'right', a: 10, b: 20, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } };
const JS: Json = { dip: 55, dip_direction: 'left', a: 5, b: 15, strength: { model: 'shear_normal', strength_curve: [[0, 0], [50, 30], [500, 260]] } };
const JM: Json = { dip: 70, dip_direction: 'left', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30, residual: { cohesion: 0, friction_angle: 24 } } };
const JM2: Json = { dip: 0, dip_direction: 'right', a: 0, b: 90, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 20 } };
const ROCK_JOINTS: Json = { id: 'rj', name: 'Roca con juntas', model: 'mohr_coulomb', unit_weight: 25, cohesion: 80, friction_angle: 40, joints: [JB, JS, JM, JM2] };
const HB_JOINTS: Json = { ...HB, id: 'hj', name: 'Macizo con juntas', joints: [JB] };

/** Un modelo con todos los campos de F8.1 y las cuatro familias de juntas con las tres leyes. */
const ALL_FIELDS: Json[] = [ROCK_JOINTS, HB_JOINTS, BB, SN, UND, RES];

function model(version: string, materials: Json[] = [MC], analysis: Json = {}, extra: Json = {}): Json {
  return {
    format: 'opengeoslide',
    version,
    meta: {},
    units: 'SI',
    materials,
    regions: materials.map((m, i) => ({ material: m.id, polygon: [[i * 10, 0], [i * 10 + 10, 0], [i * 10 + 10, 10], [i * 10, 10]] })),
    slope: { direction: 'auto' },
    analysis: { methods: ['spencer'], surface: { type: 'circle', xc: 5, yc: 20, r: 12 }, ...analysis },
    ...extra,
  };
}

const open = (m: unknown) => openOgsJson(JSON.stringify(m));
const errors = (m: unknown) => open(m).issues.filter((i) => i.severity === 'error');
const docOf = (m: unknown): ModelDoc => {
  const r = open(m);
  expect(r.issues.filter((i) => i.severity === 'error'), 'el archivo debe abrirse').toEqual([]);
  return r.doc as ModelDoc;
};
const saved = (doc: ModelDoc): Json => JSON.parse(saveOgsJson(doc)) as Json;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Cada campo de F8.1 con un modelo mínimo que lo usa: material (índice 0 o 1) y el nombre que da el motor. */
const F81_CASES: { field: string; build: () => Json }[] = [
  { field: 'materials[1].model = "barton_bandis"', build: () => model('0.7', [MC, BB]) },
  { field: 'materials[1].model = "shear_normal"', build: () => model('0.7', [MC, SN]) },
  { field: 'materials[0].phi_r', build: () => model('0.7', [{ ...MC, phi_r: 28 }]) },
  { field: 'materials[0].jrc', build: () => model('0.7', [{ ...MC, jrc: 8 }]) },
  { field: 'materials[0].jcs', build: () => model('0.7', [{ ...MC, jcs: 5000 }]) },
  { field: 'materials[0].strength_curve', build: () => model('0.7', [{ ...MC, strength_curve: [[0, 0], [1, 1]] }]) },
  { field: 'materials[0].anisotropy', build: () => model('0.7', [{ ...MC, anisotropy: [[-90, 1], [90, 1]] }]) },
  { field: 'materials[0].joints', build: () => model('0.7', [{ ...MC, joints: [JM] }]) },
  { field: 'materials[0].residual', build: () => model('0.7', [{ ...MC, residual: { cohesion: 1, friction_angle: 10 } }]) },
  { field: 'analysis.strength_state', build: () => model('0.7', [MC], { strength_state: 'residual' }) },
];

describe('v0.8: la tabla «campo → versión» (F8.1)', () => {
  it('es una sola tabla: la puerta 0.8 con v08Fields va antes de la 0.9 y la 0.10, y OGS_VERSIONS termina en 0.10', () => {
    expect(OGS_V08).toBe('0.8');
    expect(OGS_VERSIONS.at(-1)).toBe('0.10');
    expect(VERSION_FIELD_TABLE.at(-3)).toMatchObject({ version: '0.8', fields: v08Fields });
    expect(VERSION_FIELD_TABLE.map((g) => g.version)).toEqual(['0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9', '0.10']);
  });

  it('cada campo de F8.1 sube la versión a 0.8 al guardar (minimalVersion, guardado y engineModel)', () => {
    for (const { field, build } of F81_CASES) {
      const m = build();
      // El primero que nombra el motor es el campo del caso (un modelo `barton_bandis` trae además sus phi_r, jrc y jcs).
      expect(v08Fields(m)[0]?.field, field).toBe(field);
      expect(minimalVersion(m), field).toBe('0.8');
      // Guardado: abre un 0.8 con ese campo y la versión guardada es la 0.8.
      const doc = docOf({ ...m, version: '0.8' });
      expect(saved(doc).version, field).toBe('0.8');
      // El modelo que se envía al motor sube de versión solo si hace falta.
      expect(engineModel({ ...doc, version: '0.2' }).version, field).toBe('0.8');
    }
  });

  it('un campo dentro de joints también sube la versión (la resistencia de la familia y su residual)', () => {
    for (const joint of [JB, JS, JM]) {
      const m = model('0.7', [{ ...MC, joints: [joint] }]);
      expect(minimalVersion(m)).toBe('0.8');
      expect(v08Fields(m).map((f) => f.field)).toEqual(['materials[0].joints']);
    }
    // Sobre una roca Hoek-Brown (v0.6) la junta la lleva a 0.8.
    expect(minimalVersion(model('0.6', [HB]))).toBe('0.6');
    expect(minimalVersion(model('0.6', [HB_JOINTS]))).toBe('0.8');
  });

  it('un modelo sin campos v0.8 conserva su versión mínima', () => {
    expect(minimalVersion(model('0.2'))).toBe('0.2');
    expect(minimalVersion(model('0.6', [HB]))).toBe('0.6');
    expect(minimalVersion(model('0.7', [MC], { search: { type: 'circular_entry_exit', non_circular: { global: {} } } }))).toBe('0.7');
    const doc = docOf(model('0.8', [MC]));
    expect(doc.version).toBe('0.2'); // la web guarda la versión mínima, no la declarada
    expect(saved(doc).version).toBe('0.2');
    expect(v08Fields(model('0.8', [MC, HB]))).toEqual([]);
  });

  it('un null cuenta como ausente: no sube la versión y no se guarda', () => {
    const m = model('0.7', [{ ...MC, phi_r: null, jrc: null, jcs: null, strength_curve: null, anisotropy: null, joints: null, residual: null }], { strength_state: null });
    expect(v08Fields(m)).toEqual([]);
    expect(minimalVersion(m)).toBe('0.2');
    const out = saved(docOf(m));
    expect(out.version).toBe('0.2');
    const mat = (out.materials as Json[])[0]!;
    expect(Object.keys(mat)).toEqual(['id', 'name', 'model', 'unit_weight', 'cohesion', 'friction_angle']);
    expect('strength_state' in (out.analysis as Json)).toBe(false);
  });

  it('el orden de v08Fields es el de E18b: una pasada por material (primero su model, luego sus campos), y al final strength_state', () => {
    const m = model('0.8', [{ ...MC, residual: { cohesion: 1, friction_angle: 10 }, phi_r: 20 }, BB, SN, { ...UND, jrc: 3 }], { strength_state: 'peak' });
    expect(v08Fields(m).map((f) => f.field)).toEqual([
      // material 0: sus campos en el orden phi_r, jrc, jcs, strength_curve, anisotropy, joints, residual
      'materials[0].phi_r',
      'materials[0].residual',
      // material 1: primero su model y después sus campos
      'materials[1].model = "barton_bandis"',
      'materials[1].phi_r',
      'materials[1].jrc',
      'materials[1].jcs',
      'materials[2].model = "shear_normal"',
      'materials[2].strength_curve',
      'materials[3].jrc',
      'materials[3].anisotropy',
      // al final, el estado de resistencia
      'analysis.strength_state',
    ]);
    // El primero que nombra el error de la puerta es el de un material anterior aunque el model nuevo esté en uno posterior.
    expect(errors({ ...m, version: '0.7' })[0]?.text).toBe('materials[0].phi_r requiere version "0.8"');
  });

  it('syncVersion (reducer): agregar un material o un campo v0.8 sube la versión en memoria; un modelo sin ellos no', () => {
    const base = baseDoc();
    expect(base.version).toBe('0.2');
    const withBb = applyCommand(base, { type: 'material/upsert', material: { id: 'bb', name: 'Estrato', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 } });
    expect(withBb?.version).toBe('0.8');
    const withJoints = applyCommand(base, { type: 'material/upsert', material: { id: 'm1', name: 'm1', model: 'mohr_coulomb', unit_weight: 18, cohesion: 10, friction_angle: 25, joints: [JM as never] } });
    expect(withJoints?.version).toBe('0.8');
    const withState = applyCommand(base, { type: 'analysis/patch', patch: { strength_state: 'residual' } });
    expect(withState?.version).toBe('0.8');
    const plain = applyCommand(base, { type: 'material/upsert', material: { id: 'm3', name: 'm3', model: 'mohr_coulomb', unit_weight: 18, cohesion: 10, friction_angle: 25 } });
    expect(plain?.version).toBe('0.2');
  });
});

describe('v0.8: apertura y la puerta de versión (F8.1)', () => {
  it('un archivo "0.8" con todos los campos nuevos se abre sin incidencias', () => {
    const r = open(model('0.8', ALL_FIELDS, { strength_state: 'residual' }));
    expect(r.issues).toEqual([]);
    expect(r.doc?.version).toBe('0.8');
    expect(r.doc?.materials).toHaveLength(6);
    expect(r.doc?.analysis.strength_state).toBe('residual');
    expect(r.doc?.materials[0]?.joints?.map((j) => j.strength.model)).toEqual(['barton_bandis', 'shear_normal', 'mohr_coulomb', 'mohr_coulomb']);
  });

  it('un archivo "0.7" con un campo nuevo da el error de la puerta con el mensaje exacto del motor', () => {
    for (const { field, build } of F81_CASES) {
      const e = errors(build()).filter((i) => i.code === 'io.version_fields');
      expect(e[0]?.text, field).toBe(`${field} requiere version "0.8"`);
    }
    // Los dos ejemplos del brief.
    expect(errors(model('0.7', [MC, MC, BB])).map((i) => i.text)).toContain('materials[2].model = "barton_bandis" requiere version "0.8"');
    expect(errors(model('0.7', [MC], { strength_state: 'peak' })).map((i) => i.text)).toContain('analysis.strength_state requiere version "0.8"');
  });

  it('las versiones 0.1 a 0.6 con un campo nuevo dan el mismo error de la puerta', () => {
    for (const v of ['0.2', '0.3', '0.4', '0.5', '0.6']) {
      const e = errors(model(v, [MC, { ...MC, id: 'b', anisotropy: [[-90, 1], [90, 1]] }]));
      expect(e.map((i) => i.text), v).toContain('materials[1].anisotropy requiere version "0.8"');
    }
  });

  it('validateLocal da el mismo texto y el mismo orden que el motor (primer campo en /version)', () => {
    const doc = { ...docOf(model('0.8', [MC, MC, BB, { ...RES, id: 'rs2' }], { strength_state: 'residual' })), version: '0.7' as const };
    const v = validateLocal(doc).filter((i) => i.path === '/version');
    expect(v.map((i) => i.text)).toEqual(['materials[2].model = "barton_bandis" requiere version "0.8"']);
    const only = { ...docOf(model('0.8', [MC], { strength_state: 'peak' })), version: '0.7' as const };
    expect(validateLocal(only).filter((i) => i.path === '/version').map((i) => i.text)).toEqual(['analysis.strength_state requiere version "0.8"']);
    // Con la versión correcta no hay error de versión.
    expect(validateLocal(docOf(model('0.8', [MC, BB]))).filter((i) => i.path === '/version')).toEqual([]);
  });

  it('una versión desconocida enumera las diez', () => {
    const e = errors(model('1.0')).find((i) => i.code === 'io.version');
    expect(e?.text).toContain('0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9 y 0.10');
  });

  it('un modelo de material desconocido nombra los seis modelos', () => {
    const e = errors(model('0.8', [{ ...MC, model: 'otro' }])).find((i) => i.code === 'io.shape');
    expect(e?.text).toBe(
      'El modelo constitutivo del material 1 no se reconoce: debe ser «Mohr-Coulomb» (mohr_coulomb), «No drenado (Su)» (undrained), «Hoek-Brown» (hoek_brown), «SHANSEP» (shansep), «Barton-Bandis» (barton_bandis) o «Curva τ–σ′n» (shear_normal).',
    );
  });
});

describe('v0.8: ida y vuelta sin pérdida y orden canónico (F8.2 a F8.6)', () => {
  it('abrir → guardar → abrir → guardar es estable y no pierde ningún campo', () => {
    const src = model('0.8', ALL_FIELDS, { strength_state: 'residual' });
    const doc1 = docOf(src);
    const text1 = saveOgsJson(doc1);
    const doc2 = docOf(JSON.parse(text1));
    expect(saveOgsJson(doc2)).toBe(text1);
    expect(doc2).toEqual(doc1);
    // Cada valor sobrevive tal cual (sin redondeo): materiales, juntas y tablas.
    const out = JSON.parse(text1) as Json;
    expect(out.version).toBe('0.8');
    expect((out.materials as Json[]).map((m) => m.id)).toEqual(ALL_FIELDS.map((m) => m.id));
    expect(out.materials).toEqual(ALL_FIELDS);
    expect((out.analysis as Json).strength_state).toBe('residual');
  });

  it('las cuatro familias de juntas con las tres leyes y la residual de una junta vuelven iguales', () => {
    const doc = docOf(model('0.8', [ROCK_JOINTS]));
    const joints = (saved(doc).materials as Json[])[0]!.joints as Json[];
    expect(joints).toHaveLength(4);
    expect(joints).toEqual([JB, JS, JM, JM2]);
    expect(((joints[2]!.strength as Json).residual as Json)).toEqual({ cohesion: 0, friction_angle: 24 });
    expect(joints.map((j) => (j.strength as Json).model)).toEqual(['barton_bandis', 'shear_normal', 'mohr_coulomb', 'mohr_coulomb']);
  });

  it('cada campo nuevo, presente y ausente: el presente se conserva y el ausente no aparece', () => {
    const fields: { key: string; material: Json; value: unknown }[] = [
      { key: 'phi_r', material: BB, value: 28 },
      { key: 'jrc', material: BB, value: 8 },
      { key: 'jcs', material: BB, value: 50000 },
      { key: 'strength_curve', material: SN, value: SN.strength_curve },
      { key: 'anisotropy', material: UND, value: UND.anisotropy },
      { key: 'joints', material: ROCK_JOINTS, value: ROCK_JOINTS.joints },
      { key: 'residual', material: RES, value: RES.residual },
    ];
    for (const { key, material, value } of fields) {
      const present = (saved(docOf(model('0.8', [material]))).materials as Json[])[0]!;
      expect(present[key], key).toEqual(value);
      // Ausente: el mismo material sin ese campo no lo escribe (y no aparece un `null` ni un valor por defecto).
      const without = clone(material);
      delete without[key];
      const absent = (saved(docOf(model('0.8', [without]))).materials as Json[])[0]!;
      expect(key in absent, key).toBe(false);
      expect(Object.keys(absent), key).toEqual(Object.keys(without));
    }
    // analysis.strength_state: «peak» y «residual» se conservan; ausente no se escribe.
    expect((saved(docOf(model('0.8', [MC], { strength_state: 'peak' }))).analysis as Json).strength_state).toBe('peak');
    expect((saved(docOf(model('0.8', [MC], { strength_state: 'residual' }))).analysis as Json).strength_state).toBe('residual');
    expect('strength_state' in (saved(docOf(model('0.2', [MC]))).analysis as Json)).toBe(false);
  });

  it('un residual con «peak» se acepta y se guarda sin usarlo (F8.6)', () => {
    const doc = docOf(model('0.8', [RES], { strength_state: 'peak' }));
    expect(((saved(doc).materials as Json[])[0]!.residual)).toEqual({ cohesion: 5, friction_angle: 22 });
  });

  it('las claves salen en el orden canónico, también las internas de joints[k], strength y residual', () => {
    const scrambled: Json = {
      residual: { friction_angle: 22, cohesion: 5 },
      joints: [
        {
          strength: { residual: { friction_angle: 24, cohesion: 0 }, friction_angle: 30, cohesion: 0, model: 'mohr_coulomb' },
          b: 20,
          a: 10,
          dip_direction: 'right',
          dip: 35,
        },
        { strength: { jcs: 40000, jrc: 6, phi_r: 26, model: 'barton_bandis' }, b: 20, a: 10, dip_direction: 'left', dip: 35 },
        { strength: { strength_curve: [[0, 0], [1, 1]], model: 'shear_normal' }, b: 20, a: 10, dip_direction: 'left', dip: 35 },
      ],
      jcs: 1,
      anisotropy: [[-90, 1], [90, 1]],
      strength_curve: [[0, 0], [1, 1]],
      jrc: 2,
      phi_r: 3,
      friction_angle: 25,
      cohesion: 10,
      unit_weight: 20,
      model: 'mohr_coulomb',
      name: 'x',
      id: 'x',
    };
    const out = (saved(docOf(model('0.8', [scrambled])) ).materials as Json[])[0]!;
    expect(Object.keys(out)).toEqual(['id', 'name', 'model', 'unit_weight', 'cohesion', 'friction_angle', 'phi_r', 'jrc', 'jcs', 'strength_curve', 'anisotropy', 'joints', 'residual']);
    const joints = out.joints as Json[];
    for (const j of joints) expect(Object.keys(j)).toEqual(['dip', 'dip_direction', 'a', 'b', 'strength']);
    expect(Object.keys(joints[0]!.strength as Json)).toEqual(['model', 'cohesion', 'friction_angle', 'residual']);
    expect(Object.keys((joints[0]!.strength as Json).residual as Json)).toEqual(['cohesion', 'friction_angle']);
    expect(Object.keys(joints[1]!.strength as Json)).toEqual(['model', 'phi_r', 'jrc', 'jcs']);
    expect(Object.keys(joints[2]!.strength as Json)).toEqual(['model', 'strength_curve']);
    expect(Object.keys(out.residual as Json)).toEqual(['cohesion', 'friction_angle']);
    // `strength_state` va al final de `analysis`.
    const analysis = saved(docOf(model('0.8', [MC], { strength_state: 'peak', tension_crack: { depth: 2, water_fill: 0 }, seismic: { kh: 0.1, kv: 0 } }))).analysis as Json;
    expect(Object.keys(analysis).at(-1)).toBe('strength_state');
  });

  it('los nulos dentro de una junta no se escriben (un null es ausente)', () => {
    const j = { dip: 10, dip_direction: 'left', a: 1, b: 2, strength: { model: 'barton_bandis', cohesion: null, friction_angle: null, phi_r: 20, jrc: 5, jcs: 100, strength_curve: null, residual: null } };
    const out = (saved(docOf(model('0.8', [{ ...MC, joints: [j] }]))).materials as Json[])[0]!;
    expect(((out.joints as Json[])[0]!.strength)).toEqual({ model: 'barton_bandis', phi_r: 20, jrc: 5, jcs: 100 });
  });

  it('canonicalDoc lleva la versión mínima y no cambia los datos', () => {
    const doc = docOf(model('0.8', [BB]));
    expect(canonicalDoc({ ...doc, version: '0.2' }).version).toBe('0.8');
  });
});

describe('v0.8: rechazos de forma al abrir', () => {
  const ioShape = (m: unknown) => errors(m).filter((i) => i.code === 'io.shape');
  it('campos desconocidos dentro de joints, strength y residual dan io.unknown_field', () => {
    const mk = (extra: Json): Json => ({ ...MC, joints: [{ ...JM, ...extra }] });
    const bad1 = errors(model('0.8', [mk({ extra: 1 })])).find((i) => i.code === 'io.unknown_field');
    expect(bad1?.path).toBe('/materials/0/joints/0/extra');
    const bad2 = errors(model('0.8', [{ ...MC, joints: [{ ...JM, strength: { ...(JM.strength as Json), cohesionx: 1 } }] }])).find((i) => i.code === 'io.unknown_field');
    expect(bad2?.path).toBe('/materials/0/joints/0/strength/cohesionx');
    const bad3 = errors(model('0.8', [{ ...MC, residual: { cohesion: 1, friction_angle: 2, otro: 3 } }])).find((i) => i.code === 'io.unknown_field');
    expect(bad3?.path).toBe('/materials/0/residual/otro');
  });

  it('formas inválidas: números, tablas, sentido del buzamiento, ley de la junta y estado de resistencia', () => {
    expect(ioShape(model('0.8', [{ ...BB, jrc: 'x' }])).map((i) => i.path)).toEqual(['/materials/0/jrc']);
    expect(ioShape(model('0.8', [{ ...SN, strength_curve: [[0, 0], [1]] }])).map((i) => i.path)).toEqual(['/materials/0/strength_curve']);
    expect(ioShape(model('0.8', [{ ...UND, anisotropy: 'no' }])).map((i) => i.path)).toEqual(['/materials/0/anisotropy']);
    expect(ioShape(model('0.8', [{ ...RES, residual: { cohesion: 1 } }])).map((i) => i.path)).toEqual(['/materials/0/residual/friction_angle']);
    expect(ioShape(model('0.8', [{ ...ROCK_JOINTS, joints: [{ ...JM, dip_direction: 'up' }] }])).map((i) => i.path)).toEqual(['/materials/0/joints/0/dip_direction']);
    expect(ioShape(model('0.8', [{ ...ROCK_JOINTS, joints: [{ ...JM, strength: { model: 'otra' } }] }])).map((i) => i.path)).toEqual(['/materials/0/joints/0/strength/model']);
    expect(ioShape(model('0.8', [{ ...ROCK_JOINTS, joints: [{ ...JM, a: null }] }])).map((i) => i.path)).toEqual(['/materials/0/joints/0/a']);
    expect(ioShape(model('0.8', [MC], { strength_state: 'otro' })).map((i) => i.path)).toEqual(['/analysis/strength_state']);
    // Un modelo con tabla de juntas vacía conserva la lista (el motor la rechazará con su propio mensaje: de 1 a 4 familias).
    expect(docOf(model('0.8', [{ ...MC, joints: [] }])).materials[0]?.joints).toEqual([]);
  });

  it('los números no finitos dentro de una tabla se señalan', () => {
    const text = JSON.stringify(model('0.8', [SN])).replace('8.8334', '1e999');
    const e = openOgsJson(text).issues.filter((i) => i.severity === 'error');
    expect(e.map((i) => i.code)).toEqual(['io.non_finite']);
    expect(e[0]?.path).toBe('/materials/0/strength_curve/2/1');
  });

  it('describePath nombra las juntas y las tablas con palabras de la interfaz', () => {
    expect(describePath('/materials/0/joints')).toBe('el material 1 (juntas)');
    expect(describePath('/materials/0/joints/2')).toBe('el material 1 (junta 3)');
    expect(describePath('/materials/0/joints/2/dip_direction')).toBe('el material 1 (junta 3, sentido del buzamiento)');
    expect(describePath('/materials/0/joints/1/strength/jcs')).toBe('el material 1 (junta 2, resistencia, resistencia de las paredes JCS)');
    expect(describePath('/materials/0/joints/1/strength/strength_curve/3')).toBe('el material 1 (junta 2, resistencia, curva τ–σ′n, fila 4)');
    expect(describePath('/materials/0/joints/1/strength/residual/cohesion')).toBe('el material 1 (junta 2, resistencia, residual, cohesión)');
    expect(describePath('/materials/2/strength_curve/0')).toBe('el material 3 (curva τ–σ′n, fila 1)');
    expect(describePath('/materials/2/residual/friction_angle')).toBe('el material 3 (resistencia residual, ángulo de fricción)');
    expect(describePath('/analysis/strength_state')).toBe('la configuración del análisis (estado de resistencia)');
  });
});

describe('v0.8: validación local de los modelos nuevos (M1-0W: solo la plomería)', () => {
  it('Barton-Bandis y la curva no caen en las reglas de Mohr-Coulomb (no piden cohesión ni fricción)', () => {
    const doc = docOf(model('0.8', [BB, SN]));
    const errs = validateLocal(doc).filter((i) => i.severity === 'error' && i.path?.startsWith('/materials'));
    expect(errs).toEqual([]);
  });

  it('comparten con Hoek-Brown las restricciones de F8.7: la grieta automática se rechaza', () => {
    for (const m of [BB, SN]) {
      const doc = docOf(model('0.8', [m], { tension_crack: { depth: 'auto', water_fill: 0 } }));
      const e = validateLocal(doc).filter((i) => i.path === '/analysis/tension_crack/depth');
      expect(e.map((i) => i.text), String(m.model)).toEqual(['analysis.tension_crack.depth "auto" no se admite con materiales hoek_brown, shansep, barton_bandis o shear_normal; use una profundidad fija']);
    }
  });
});
