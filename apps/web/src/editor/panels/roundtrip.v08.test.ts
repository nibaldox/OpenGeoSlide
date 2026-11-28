// Ida y vuelta de un modelo con las cinco capacidades de M1 (briefs/07_CONTRATOS_M1.md F8.11; brief M1-1 W-A, punto 9): los materiales
// Barton-Bandis y de curva τ–σ′n, la moduladora, las juntas (con las tres leyes) y la residual con el estado de resistencia.
// Se guarda y se abre igual, también después de pasar cada material por el formulario del panel y de convertir las unidades.
// La forma del JSON (orden de claves, puerta de la versión) la fija `io/ogsJson.v08.test.ts` (M1-0W); aquí se mira el camino del editor.
// Con `OGS_V08_ENGINE` y un `OGS_BIN` que conozca la 0.8, el motor acepta el archivo que guarda el editor y lo calcula.
import { describe, expect, it } from 'vitest';
import type { JointSpec, Material, Point } from '../../engine/types';
import { minimalVersion, openOgsJson, saveOgsJson, v08Fields } from '../../io/ogsJson';
import { createEditorStore } from '../state';
import { engineRun, haveEngine, OGS_BIN } from '../state/engineRun.testutil';
import { convertDocUnits } from '../state/units';
import { validateLocal } from '../state/validateLocal';
import type { ModelDoc } from '../types';
import { evaluateMaterialCard, materialFromForm, materialToForm, materialUpsertCommand, strengthStateCommand } from './forms';

const haveV08Engine = process.env.OGS_V08_ENGINE !== undefined && haveEngine;

const CURVE: Point[] = [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]];
const ANISOTROPY: Point[] = [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]];
const JOINTS: JointSpec[] = [
  { dip: 30, dip_direction: 'left', a: 10, b: 25, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } },
  { dip: 70, dip_direction: 'right', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30, residual: { cohesion: 0, friction_angle: 24 } } },
  { dip: 12, dip_direction: 'left', a: 0, b: 8, strength: { model: 'shear_normal', strength_curve: [[0, 0], [50, 30], [500, 260]] } },
];

/**
 * Talud de 10 m (2:1) en cinco capas horizontales, con un círculo fijo profundo que corta las cinco (sale 7 m delante del pie, a 4 m bajo él):
 *  - `base` (no drenado con moduladora), `falla` (curva τ–σ′n), `macizo` (Hoek-Brown con tres familias de juntas, una por ley),
 *    `estrato` (Barton-Bandis) y `cobertura` (Mohr-Coulomb con moduladora y residual);
 *  - el estado de resistencia «residual».
 */
export function fiveCapabilities(): ModelDoc {
  // Copia profunda: las tablas y las juntas son constantes del módulo, y un test que edita el modelo no debe cambiarlas para los demás.
  return structuredClone<ModelDoc>({
    format: 'opengeoslide',
    version: '0.8',
    meta: { id: 'm1-cinco', title: 'Las cinco capacidades de M1' },
    units: 'SI',
    materials: [
      { id: 'base', name: 'Arcilla de base', model: 'undrained', unit_weight: 19, undrained_strength: 80, anisotropy: [[-90, 1], [0, 0.9], [90, 1]] },
      { id: 'falla', name: 'Zona de falla', model: 'shear_normal', unit_weight: 20, ru: 0.1, strength_curve: CURVE },
      { id: 'macizo', name: 'Macizo', model: 'hoek_brown', unit_weight: 26, ucs: 20000, gsi: 45, mi: 10, disturbance: 0.7, joints: JOINTS },
      { id: 'estrato', name: 'Estratificación', model: 'barton_bandis', unit_weight: 25, phi_r: 28, jrc: 8, jcs: 50000 },
      { id: 'cobertura', name: 'Cobertura', model: 'mohr_coulomb', unit_weight: 20, cohesion: 12, friction_angle: 30, anisotropy: ANISOTROPY, residual: { cohesion: 4, friction_angle: 22 } },
    ],
    regions: [
      { material: 'base', polygon: [[20, 20], [70, 20], [70, 22], [20, 22]] },
      { material: 'falla', polygon: [[20, 22], [70, 22], [70, 25], [30, 25], [20, 25]] },
      { material: 'macizo', polygon: [[30, 25], [70, 25], [70, 28], [36, 28]] },
      { material: 'estrato', polygon: [[36, 28], [70, 28], [70, 31], [42, 31]] },
      { material: 'cobertura', polygon: [[42, 31], [70, 31], [70, 35], [50, 35]] },
    ],
    slope: { direction: 'right_to_left' },
    analysis: { methods: ['spencer', 'morgenstern_price'], slices: 40, strength_state: 'residual', surface: { type: 'circle', xc: 38, yc: 52, r: 31 } },
  });
}

/** El mismo valor sin las claves en `null` (el formato las lee como ausentes, F8.1). */
function withoutNulls<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => withoutNulls(v)) as T;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null).map(([k, v]) => [k, withoutNulls(v)])) as T;
}

const errors = (doc: ModelDoc): string[] => validateLocal(doc).filter((i) => i.severity === 'error').map((i) => `${i.path}: ${i.text}`);
const reopen = (doc: ModelDoc): ModelDoc => {
  const opened = openOgsJson(saveOgsJson(doc));
  expect(opened.issues.filter((i) => i.severity === 'error')).toEqual([]);
  return opened.doc as ModelDoc;
};

describe('un modelo con las cinco capacidades de M1', () => {
  it('es válido y usa cada campo de la v0.8', () => {
    const doc = fiveCapabilities();
    expect(errors(doc)).toEqual([]);
    expect(v08Fields(doc).map((f) => f.field)).toEqual([
      'materials[0].anisotropy',
      'materials[1].model = "shear_normal"',
      'materials[1].strength_curve',
      'materials[2].joints',
      'materials[3].model = "barton_bandis"',
      'materials[3].phi_r',
      'materials[3].jrc',
      'materials[3].jcs',
      'materials[4].anisotropy',
      'materials[4].residual',
      'analysis.strength_state',
    ]);
    expect(minimalVersion(doc)).toBe('0.8');
  });

  it('se guarda y se abre igual, y volver a guardarlo da el mismo texto', () => {
    const doc = fiveCapabilities();
    const text = saveOgsJson(doc);
    const back = reopen(doc);
    expect(back).toEqual(doc);
    expect(saveOgsJson(back)).toBe(text);
    expect((JSON.parse(text) as { version: string }).version).toBe('0.8');
  });

  it('abrir cada tarjeta del panel no cambia nada: ningún comando, y lo que el formulario lee es lo que el archivo trae', () => {
    const doc = fiveCapabilities();
    const store = createEditorStore(reopen(doc));
    const before = saveOgsJson(store.getState().doc);
    for (const material of store.getState().doc.materials) {
      const others = store.getState().doc.materials.filter((m) => m.id !== material.id).map((m) => m.id);
      // La tarjeta recién abierta no tiene nada que aplicar: el panel no envía ningún comando.
      const card = evaluateMaterialCard(materialToForm(material), material, { otherIds: others, editing: material });
      expect(card, material.id).toMatchObject({ errors: {}, pending: false, commit: null });
      // Lo que el formulario escribiría es el mismo material; los opcionales vacíos (γsat, ru) van como `null`, que el formato lee como ausentes.
      const again = materialFromForm(materialToForm(material), { otherIds: others, editing: material });
      expect(again.ok, material.id).toBe(true);
      if (again.ok) expect(withoutNulls(again.value), material.id).toEqual(material);
    }
    expect(saveOgsJson(store.getState().doc)).toBe(before);
  });

  it('editar un campo de cada capacidad desde el formulario se guarda y se abre con el valor nuevo, y lo demás igual', () => {
    const store = createEditorStore(fiveCapabilities());
    const edit = (index: number, change: (form: ReturnType<typeof materialToForm>) => ReturnType<typeof materialToForm>): void => {
      const material = store.getState().doc.materials[index] as Material;
      const r = materialFromForm(change(materialToForm(material)), { otherIds: [], editing: material });
      expect(r.ok, r.ok ? '' : JSON.stringify(r.errors)).toBe(true);
      if (r.ok) store.dispatch(materialUpsertCommand(r.value));
    };
    edit(1, (f) => ({ ...f, curveRows: f.curveRows!.map((row, i) => (i === 4 ? { ...row, y: '360' } : row)) }));
    edit(2, (f) => ({ ...f, joints: f.joints!.map((j, k) => (k === 0 ? { ...j, jrc: '7,5', dip_direction: 'right' as const } : j)) }));
    edit(3, (f) => ({ ...f, jcs: '60000' }));
    edit(4, (f) => ({ ...f, residual_cohesion: '3', anisotropyRows: f.anisotropyRows!.map((row, i) => (i === 2 ? { ...row, y: '0,5' } : row)) }));
    store.dispatch(strengthStateCommand(store.getState().doc, 'peak')!);

    const back = withoutNulls(reopen(store.getState().doc));
    const expected = fiveCapabilities();
    expected.materials[1]!.strength_curve![4] = [1000, 360];
    expected.materials[2]!.joints![0] = { ...JOINTS[0]!, dip_direction: 'right', strength: { ...JOINTS[0]!.strength, jrc: 7.5 } };
    expected.materials[3]!.jcs = 60000;
    expected.materials[4]!.residual = { cohesion: 3, friction_angle: 22 };
    expected.materials[4]!.anisotropy![2] = [25, 0.5];
    delete expected.analysis.strength_state;
    expect(back).toEqual(expected);
    expect(errors(back)).toEqual([]);
  });

  it('en imperial también: convertir, guardar, abrir y volver al SI da el mismo modelo', () => {
    const doc = fiveCapabilities();
    const imperial = reopen(convertDocUnits(doc, 'imperial'));
    expect(imperial.units).toBe('imperial');
    expect(errors(imperial)).toEqual([]);
    // Lo que no tiene unidad no cambió.
    expect(imperial.materials[4]!.anisotropy).toEqual(ANISOTROPY);
    expect(imperial.materials[2]!.joints!.map((j) => [j.dip, j.dip_direction, j.a, j.b])).toEqual(JOINTS.map((j) => [j.dip, j.dip_direction, j.a, j.b]));
    expect(imperial.analysis.strength_state).toBe('residual');
    const back = convertDocUnits(imperial, 'SI');
    const flat = (value: unknown, path = ''): Array<[string, unknown]> =>
      typeof value === 'object' && value !== null ? Object.entries(value).flatMap(([k, v]) => flat(v, `${path}/${k}`)) : [[path, value]];
    // El orden de las claves es el canónico del archivo, no el de este literal: se compara campo por campo.
    const a = flat(doc).sort(([p], [q]) => (p < q ? -1 : p > q ? 1 : 0));
    const b = new Map(flat(back));
    expect([...b.keys()].sort()).toEqual(a.map(([p]) => p));
    a.forEach(([path, value]) => {
      const other = b.get(path);
      if (typeof value === 'number') expect(Math.abs((other as number) - value) / Math.max(Math.abs(value), 1e-300) < 1e-9 || Math.abs((other as number) - value) < 1e-12, path).toBe(true);
      else expect(other, path).toBe(value);
    });
  });

  it('quitar las cinco capacidades desde el editor devuelve el archivo a una versión anterior a la 0.8', () => {
    const store = createEditorStore(fiveCapabilities());
    store.dispatch(strengthStateCommand(store.getState().doc, 'peak')!);
    const plain: Material = { id: 'x', name: 'x', model: 'mohr_coulomb', unit_weight: 20, cohesion: 10, friction_angle: 30 };
    store.getState().doc.materials.forEach((m) => {
      const form = materialToForm({ ...plain, id: m.id, name: m.name });
      const r = materialFromForm(form, { otherIds: [], editing: m });
      if (r.ok) store.dispatch(materialUpsertCommand(r.value));
    });
    expect(v08Fields(store.getState().doc)).toEqual([]);
    // Queda en la 0.3 por el método Morgenstern-Price; sin él, en la 0.2.
    expect((JSON.parse(saveOgsJson(store.getState().doc)) as { version: string }).version).toBe('0.3');
    store.dispatch({ type: 'analysis/patch', patch: { methods: ['spencer'] } });
    expect((JSON.parse(saveOgsJson(store.getState().doc)) as { version: string }).version).toBe('0.2');
  });
});

describe.skipIf(!haveV08Engine)(`el motor acepta el archivo que guarda el editor (OGS_V08_ENGINE, motor: ${OGS_BIN})`, () => {
  it('con las cinco capacidades y el estado «residual»: cada método converge y la superficie corta las cinco capas, cada una con su ley', () => {
    const r = engineRun(reopen(fiveCapabilities()));
    expect(r.code, r.out.slice(0, 400)).toBe(0);
    expect(r.results.map((x) => x.method)).toEqual(['spencer', 'morgenstern_price']);
    for (const x of r.results) {
      expect(x.status, x.method).toBe('converged');
      expect(Number.isFinite(x.fos), `${x.method}: ${x.status}`).toBe(true);
      const full = x as unknown as { slices: Array<{ material: number }>; strength: { slices: Array<{ law: string }> } };
      expect([...new Set(full.slices.map((s) => s.material))].sort()).toEqual([0, 1, 2, 3, 4]);
      // Moduladora (cobertura y base), Barton-Bandis (estrato), las juntas del macizo y la curva (falla).
      expect([...new Set(full.strength.slices.map((e) => e.law))].sort()).toEqual(['anisotropy', 'barton_bandis', 'joint', 'shear_normal']);
    }
  });

  it('con «pico» el FS no es menor que con «residual» (el estado se usa)', () => {
    const residual = engineRun(fiveCapabilities());
    const peakDoc = fiveCapabilities();
    delete peakDoc.analysis.strength_state;
    const peak = engineRun(peakDoc);
    expect([residual.code, peak.code]).toEqual([0, 0]);
    expect(peak.results[0]!.fos as number).toBeGreaterThan(residual.results[0]!.fos as number);
  });

  it('en imperial da el mismo FS', () => {
    const si = engineRun(fiveCapabilities());
    const imp = engineRun(convertDocUnits(fiveCapabilities(), 'imperial'));
    expect([si.code, imp.code]).toEqual([0, 0]);
    expect(Math.abs((si.results[0]!.fos as number) - (imp.results[0]!.fos as number))).toBeLessThan(1e-6);
  });
});
