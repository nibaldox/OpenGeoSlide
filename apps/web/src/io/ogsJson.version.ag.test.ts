// AG WEB-avisos (F10.1): la compuerta de apertura y de guardado compara las versiones del formato como tuplas (mayor, menor):
// 0.9 < 0.10 < 0.11. Ni como texto (`'0.10' < '0.9'`) ni como número (`parseFloat('0.10')` es 0,1, menor que 0,9).
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../editor/types';
import { engineModel, minimalVersion, openOgsJson, saveOgsJson } from './ogsJson';

type Json = Record<string, unknown>;

/** Un modelo mínimo; `extra` pisa campos (los materiales llevan `role` de la v0.9 o `bbar` de la v0.10 según el caso). */
function model(version: string, material: Json = {}, analysis: Json = {}): Json {
  return {
    format: 'opengeoslide',
    version,
    meta: { id: 'v', title: 'Versiones' },
    units: 'SI',
    materials: [{ id: 'a', name: 'A', model: 'mohr_coulomb', unit_weight: 20, cohesion: 5, friction_angle: 30, ...material }],
    regions: [{ material: 'a', polygon: [[0, 0], [0, 12], [30, 12], [50, 0]] }],
    water: { unit_weight: 9.81, piezometric_line: [[0, 2], [50, 2]] },
    slope: { direction: 'auto' },
    analysis: { methods: ['bishop'], slices: 25, surface: { type: 'circle', xc: 22, yc: 30, r: 22 }, ...analysis },
  };
}

const V09_FIELD: Json = { role: 'rigid_wall' }; // materials[0].role exige la 0.9
const V10_FIELD: Json = { bbar: 0.5 }; // materials[0].bbar exige la 0.10

const open = (m: unknown) => openOgsJson(JSON.stringify(m));
const errors = (m: unknown): string[] => open(m).issues.filter((i) => i.severity === 'error').map((i) => `${i.code}: ${i.text}`);
const saved = (doc: ModelDoc): Json => JSON.parse(saveOgsJson(doc)) as Json;
const docOf = (m: unknown): ModelDoc => {
  const r = open(m);
  expect(r.issues.filter((i) => i.severity === 'error'), 'el archivo debe abrirse').toEqual([]);
  return r.doc as ModelDoc;
};

describe('apertura: la puerta de versión compara tuplas (F10.1)', () => {
  it('un archivo 0.10 abre un campo de la 0.9 (con texto, «0.10» < «0.9» y se rechazaría; con parseFloat, 0,1 < 0,9)', () => {
    expect(errors(model('0.10', V09_FIELD))).toEqual([]);
  });

  it('un archivo 0.10 abre un campo de la 0.10, y uno 0.9 lo rechaza con el texto exacto del motor', () => {
    expect(errors(model('0.10', V10_FIELD))).toEqual([]);
    expect(errors(model('0.9', V10_FIELD))).toEqual(['io.version_fields: materials[0].bbar requiere version "0.10"']);
  });

  it('un archivo 0.9 abre un campo de la 0.9 y un 0.1 no (la 0.1 es anterior a la 0.9, aunque «0.1» > «0.09» como número)', () => {
    expect(errors(model('0.9', V09_FIELD))).toEqual([]);
    expect(errors(model('0.1', V09_FIELD))).toEqual(['io.version_fields: materials[0].role requiere version "0.9"']);
  });

  it('un archivo 0.1 no abre un campo de la 0.10: el 1 de «0.1» no es el 10 de «0.10»', () => {
    expect(errors(model('0.1', V10_FIELD))).toEqual(['io.version_fields: materials[0].bbar requiere version "0.10"']);
  });

  it('la 0.11 es desconocida: se rechaza con la lista de las diez versiones, con o sin campos', () => {
    for (const m of [model('0.11'), model('0.11', V10_FIELD)]) {
      const r = open(m);
      expect(r.doc).toBeNull();
      expect(r.issues.map((i) => i.code)).toEqual(['io.version']);
      expect(r.issues[0]!.text).toContain('"0.11"');
      expect(r.issues[0]!.text).toContain('0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9 y 0.10');
    }
  });

  it('una versión escrita como número (0.9 o 0.1) o con otra forma («0.09», «0.10 », «v0.10») no es una versión', () => {
    for (const v of [0.9, 0.1, 0.1, '0.09', '0.10 ', 'v0.10', '0.100', '00.10', '0.9.1']) {
      const r = open(model(v as string));
      expect(r.doc, String(v)).toBeNull();
      expect(r.issues.map((i) => i.code), String(v)).toEqual(['io.version']);
    }
  });
});

describe('guardado: la versión mínima y la del motor salen de las tuplas (F10.1)', () => {
  it('un modelo con un campo de la 0.9 se guarda como 0.9 y uno con un campo de la 0.10, como 0.10', () => {
    expect(minimalVersion(model('0.10', V09_FIELD))).toBe('0.9');
    expect(minimalVersion(model('0.10', V10_FIELD))).toBe('0.10');
    expect(saved(docOf(model('0.10', V09_FIELD))).version).toBe('0.9');
    expect(saved(docOf(model('0.9', V09_FIELD))).version).toBe('0.9');
    expect(saved(docOf(model('0.10', V10_FIELD))).version).toBe('0.10');
  });

  it('con campos de la 0.9 y de la 0.10 a la vez se guarda como 0.10 (la mayor, no la de mayor texto)', () => {
    expect(minimalVersion(model('0.10', { ...V09_FIELD, ...V10_FIELD }))).toBe('0.10');
    expect(saved(docOf(model('0.10', { ...V09_FIELD, ...V10_FIELD }))).version).toBe('0.10');
  });

  it('engineModel no baja una 0.10 a la 0.9 por tener un campo de la 0.9, y sube una 0.9 a la 0.10 si trae uno de la 0.10', () => {
    const asDoc = (m: Json): ModelDoc => m as unknown as ModelDoc;
    expect(engineModel(asDoc(model('0.10', V09_FIELD))).version).toBe('0.10');
    expect(engineModel(asDoc(model('0.9', V09_FIELD))).version).toBe('0.9');
    expect(engineModel(asDoc(model('0.9', V10_FIELD))).version).toBe('0.10');
    expect(engineModel(asDoc(model('0.1', V10_FIELD))).version).toBe('0.10');
    expect(engineModel(asDoc(model('0.10', V10_FIELD))).version).toBe('0.10');
  });
});
