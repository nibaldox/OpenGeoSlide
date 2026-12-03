// Rol explícito del muro en el formato (MB-E35.1, v0.9): `materials[i].role` solo vale con la versión 0.9 y su único valor es «rigid_wall»; `null` cuenta como
// ausente; al guardar va después de `name`. Los rechazos tienen el texto exacto del motor (`loads.rs`: `materials[i].role requiere version "0.9"` y
// `materials[i].role debe ser "rigid_wall"`); con una versión anterior manda la puerta de versión, y con `role` y `analysis.probabilistic` el error
// nombra primero el rol (MB-E35.7.b). Los mismos textos se contrastan con el motor real en `ogsJson.role.engine.test.ts`.
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../editor/types';
import { applyCommand } from '../editor/state/reducer';
import { validateLocal } from '../editor/state/validateLocal';
import { analyzeMock } from '../engine/mockEngine';
import { VERSION_FIELD_TABLE, canonicalDoc, engineModel, minimalVersion, openOgsJson, saveOgsJson, v09Fields } from './ogsJson';

type Json = Record<string, unknown>;

const SOIL: Json = { id: 'suelo', name: 'Suelo', model: 'mohr_coulomb', unit_weight: 20, cohesion: 3, friction_angle: 19.6 };
const WALL: Json = { id: 'muro', name: 'Muro', model: 'mohr_coulomb', unit_weight: 24, cohesion: 5000, friction_angle: 45 };
const PROB: Json = {
  variables: [{ id: 'c', target: { material: 'suelo', param: 'cohesion' }, dist: 'normal', sd: 1, min: 0, source: 'ensayos' }],
  reliability: { method: 'monte_carlo', samples: 100, seed: 0, mode: 'fixed_surface', store_samples: false },
};

function model(version: string, role: unknown, analysis: Json = {}): Json {
  const wall: Json = role === undefined ? { ...WALL } : { id: 'muro', name: 'Muro', role, model: 'mohr_coulomb', unit_weight: 24, cohesion: 5000, friction_angle: 45 };
  return {
    format: 'opengeoslide',
    version,
    meta: {},
    units: 'SI',
    materials: [SOIL, wall],
    regions: [
      { material: 'muro', polygon: [[20, 20], [20, 25], [30, 25], [45, 32.5], [45, 20]] },
      { material: 'suelo', polygon: [[45, 20], [45, 32.5], [50, 35], [70, 35], [70, 20]] },
    ],
    slope: { direction: 'right_to_left' },
    analysis: { methods: ['bishop'], slices: 50, surface: { type: 'circle', xc: 29.54334963719809, yc: 53.63784815923435, r: 28.641487934160704 }, ...analysis },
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

describe('MB-E35.1: el rol en la tabla campo → versión', () => {
  it('v09Fields nombra `materials[i].role` por material y antes de analysis.probabilistic', () => {
    const m = model('0.9', 'rigid_wall', { probabilistic: PROB });
    expect(v09Fields(m).map((f) => f.field)).toEqual(['materials[1].role', 'analysis.probabilistic']);
    expect(v09Fields(m)[0]).toMatchObject({ path: '/materials/1/role' });
    expect(VERSION_FIELD_TABLE.at(-1)).toMatchObject({ version: '0.9', fields: v09Fields });
  });

  it('`null` y ausente no son campo (como los demás Option del formato)', () => {
    expect(v09Fields(model('0.9', null))).toEqual([]);
    expect(v09Fields(model('0.9', undefined))).toEqual([]);
    expect(minimalVersion(model('0.9', null))).not.toBe('0.9');
  });

  it('el rol sube la versión mínima a 0.9 y engineModel la sube para el motor', () => {
    const doc = docOf(model('0.9', 'rigid_wall'));
    expect(minimalVersion(doc)).toBe('0.9');
    const old = { ...doc, version: '0.2' as ModelDoc['version'] };
    expect(engineModel(old).version).toBe('0.9');
    expect(saved(old).version).toBe('0.9');
  });
});

describe('MB-E35.1: abrir con el texto exacto del motor', () => {
  it('con una versión anterior a la 0.9: `materials[1].role requiere version "0.9"` (io.version_fields, ruta del campo)', () => {
    for (const v of ['0.2', '0.5', '0.7', '0.8']) {
      const e = errors(model(v, 'rigid_wall')).find((i) => i.code === 'io.version_fields');
      expect(e, `versión ${v}`).toMatchObject({ text: 'materials[1].role requiere version "0.9"', path: '/materials/1/role' });
    }
  });

  it('con otro valor y la versión 0.9: `materials[1].role debe ser "rigid_wall"`', () => {
    for (const bad of ['wall', 'Rigid_Wall', '', 5, true, ['rigid_wall'], { a: 1 }]) {
      const es = errors(model('0.9', bad));
      expect(es.map((i) => i.text), JSON.stringify(bad)).toEqual(['materials[1].role debe ser "rigid_wall"']);
      expect(es[0]).toMatchObject({ path: '/materials/1/role' });
    }
  });

  it('con otro valor y una versión anterior manda la puerta de versión, no el valor', () => {
    for (const bad of ['wall', 5, ['x']]) {
      expect(errors(model('0.8', bad)).map((i) => i.text), JSON.stringify(bad)).toEqual(['materials[1].role requiere version "0.9"']);
    }
  });

  it('con `role` y `analysis.probabilistic` en una versión anterior, el primer error nombra el rol', () => {
    const es = errors(model('0.8', 'rigid_wall', { probabilistic: PROB }));
    expect(es[0]?.text).toBe('materials[1].role requiere version "0.9"');
    expect(es.map((i) => i.text)).toContain('analysis.probabilistic requiere version "0.9"');
  });

  it('`role: null` se abre en cualquier versión como un material sin rol, sin error y sin escribirlo', () => {
    for (const v of ['0.2', '0.8', '0.9']) {
      const doc = docOf(model(v, null));
      expect(doc.materials[1]).not.toHaveProperty('role');
      expect(JSON.stringify(canonicalDoc(doc))).not.toContain('"role"');
      expect(minimalVersion(doc)).not.toBe('0.9');
    }
  });

  it('abre el 0.9 con rol, conserva el valor y la versión', () => {
    const doc = docOf(model('0.9', 'rigid_wall'));
    expect(doc.version).toBe('0.9');
    expect(doc.materials[1]?.role).toBe('rigid_wall');
    expect(doc.materials[0]).not.toHaveProperty('role');
  });
});

describe('MB-E35.1: guardar', () => {
  it('`role` va después de `name` y antes de `model`, y la versión es la 0.9', () => {
    const shuffled = { cohesion: 5000, friction_angle: 45, unit_weight: 24, model: 'mohr_coulomb', role: 'rigid_wall', name: 'Muro', id: 'muro' };
    const m = model('0.9', 'rigid_wall');
    (m.materials as Json[])[1] = shuffled;
    const out = saved(docOf(m));
    const wall = (out.materials as Json[])[1]!;
    expect(Object.keys(wall).slice(0, 4)).toEqual(['id', 'name', 'role', 'model']);
    expect(out.version).toBe('0.9');
  });

  it('ida y vuelta sin pérdida: lo guardado se abre igual y se guarda igual', () => {
    const doc = docOf(model('0.9', 'rigid_wall'));
    const text = saveOgsJson(doc);
    const again = docOf(JSON.parse(text));
    expect(again.materials).toEqual(doc.materials);
    expect(saveOgsJson(again)).toBe(text);
  });
});

describe('MB-E35.1: el editor mantiene la versión (syncVersion) y validateLocal da los mismos textos', () => {
  it('un documento con rol y version 0.8 pasa a 0.9 con cualquier edición', () => {
    const doc = { ...docOf(model('0.9', 'rigid_wall')), version: '0.8' as ModelDoc['version'] };
    const next = applyCommand(doc, { type: 'meta/patch', patch: { title: 'x' } });
    expect(next?.version).toBe('0.9');
  });

  it('validateLocal: version < 0.9 con rol → el texto del motor en /version', () => {
    const doc = { ...docOf(model('0.9', 'rigid_wall')), version: '0.8' as ModelDoc['version'] };
    expect(validateLocal(doc).find((i) => i.path === '/version')?.text).toBe('materials[1].role requiere version "0.9"');
  });

  it('validateLocal: con la 0.9 y un valor que no es «rigid_wall» → `debe ser "rigid_wall"` en la ruta del campo', () => {
    const doc = docOf(model('0.9', 'rigid_wall'));
    const bad = { ...doc, materials: doc.materials.map((m, i) => (i === 1 ? ({ ...m, role: 'otro' } as unknown as typeof m) : m)) };
    const e = validateLocal(bad).find((i) => i.severity === 'error' && i.path === '/materials/1/role');
    expect(e?.text).toBe('materials[1].role debe ser "rigid_wall"');
  });

  it('validateLocal: un documento con rol válido no tiene errores de rol', () => {
    expect(validateLocal(docOf(model('0.9', 'rigid_wall'))).filter((i) => i.severity === 'error')).toEqual([]);
  });
});

describe('MB-E35.1: el motor simulado trata el rol como el motor', () => {
  const run = (m: unknown) => analyzeMock(JSON.stringify(m));

  it('el rol no cambia la física: el mismo FS y las mismas rebanadas con y sin rol', () => {
    const withRole = run(model('0.9', 'rigid_wall')).results[0]!;
    const without = run(model('0.9', undefined)).results[0]!;
    expect(withRole.fos).toBe(without.fos);
    expect(withRole.slices).toEqual(without.slices);
  });

  it('agrega rigid_wall_crossed si una base de suelo cae en el muro, y solo con el rol', () => {
    expect(run(model('0.9', 'rigid_wall')).results[0]!.warnings).toContain('rigid_wall_crossed');
    expect(run(model('0.9', undefined)).results[0]!.warnings).not.toContain('rigid_wall_crossed');
  });

  it('rechaza el rol con una versión anterior y un valor distinto, con el texto del motor', () => {
    expect(() => run(model('0.8', 'rigid_wall'))).toThrow('materials[1].role requiere version "0.9"');
    expect(() => run(model('0.9', 'otro'))).toThrow('materials[1].role debe ser "rigid_wall"');
  });
});
