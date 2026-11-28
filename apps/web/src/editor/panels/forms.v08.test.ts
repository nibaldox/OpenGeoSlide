// Formulario de materiales de la v0.8 (briefs/07_CONTRATOS_M1.md F8.2 a F8.7 y F8.11; brief M1-1 W-A): Barton-Bandis, curva τ–σ′n,
// moduladora, residual, juntas y el estado de resistencia. Lógica pura: del modelo al formulario y de vuelta, errores, cambio de modelo
// (que nunca cae en la rama de Mohr-Coulomb sin serlo, X42 §7) y los textos que el panel muestra.
import { describe, expect, it } from 'vitest';
import { MATERIAL_MODEL_VALUES } from '../../engine/materialModels';
import type { JointSpec, Material, MaterialModel, Point } from '../../engine/types';
import { saveOgsJson } from '../../io/ogsJson';
import { applyCommand } from '../state/reducer';
import { validateLocal } from '../state/validateLocal';
import type { ModelDoc } from '../types';
import { planModelChange } from './MaterialsPanel';
import { curveTau } from './strengthCurves';
import {
  DEFAULT_ANISOTROPY,
  DIP_DIRECTION_OPTIONS,
  JOINTS_AND_ANISOTROPY_TEXT,
  JOINT_MODEL_OPTIONS,
  MATERIAL_MODEL_OPTIONS,
  STRENGTH_STATE_NOTE,
  STRENGTH_STATE_OPTIONS,
  addJoint,
  addJointBlockedReason,
  anisotropyBlockedReason,
  defaultCurveRows,
  equivalentCurve,
  evaluateMaterialCard,
  formForModel,
  insertPairRow,
  jointErrorKey,
  jointFromFormOutcome,
  jointHasErrors,
  jointSummary,
  jointSummaryPending,
  jointToForm,
  materialFormsEqual,
  materialFromForm,
  materialToForm,
  materialUpsertCommand,
  materialsEqual,
  newJointForm,
  newMaterialForm,
  pairRowsPending,
  pairTableErrors,
  pairsToRows,
  removeJoint,
  removePairRow,
  setAnisotropyOn,
  setJointResidualOn,
  setResidualOn,
  strengthStateCommand,
  strengthStateKeptText,
  strengthStateMissingText,
  strengthStateOf,
  switchMaterialModel,
  unitLabels,
  type JointForm,
  type MaterialForm,
} from './forms';

const SI = unitLabels('SI');
const CURVE: Point[] = [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]];
const ANISOTROPY: Point[] = [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]];
const JOINT_BB: JointSpec = { dip: 35, dip_direction: 'right', a: 10, b: 20, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } };
const JOINT_MC: JointSpec = { dip: 70, dip_direction: 'left', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30, residual: { cohesion: 0, friction_angle: 24 } } };
const JOINT_CURVE: JointSpec = { dip: 50, dip_direction: 'left', a: 0, b: 90, strength: { model: 'shear_normal', strength_curve: CURVE } };

const MC: Material = { id: 'm', name: 'Lutita', model: 'mohr_coulomb', unit_weight: 24, unit_weight_sat: null, cohesion: 40, friction_angle: 32, ru: null };
const UNDRAINED: Material = { id: 'm', name: 'Arcilla', model: 'undrained', unit_weight: 18, unit_weight_sat: null, ru: null, undrained_strength: 60 };
const HB: Material = { id: 'm', name: 'Roca', model: 'hoek_brown', unit_weight: 26, unit_weight_sat: null, ru: null, ucs: 60000, gsi: 55, mi: 12, disturbance: 0.7 };
const SHANSEP: Material = { id: 'm', name: 'Arcilla', model: 'shansep', unit_weight: 18, unit_weight_sat: null, ru: null, shansep: { ratio: 0.25, ocr: 2 } };
const BB: Material = { id: 'm', name: 'Estratificación', model: 'barton_bandis', unit_weight: 26, unit_weight_sat: null, ru: null, phi_r: 28, jrc: 8, jcs: 50000 };
const SHEAR: Material = { id: 'm', name: 'Arcilla', model: 'shear_normal', unit_weight: 20, unit_weight_sat: null, ru: 0.3, strength_curve: CURVE };
const BY_MODEL: Record<MaterialModel, Material> = { mohr_coulomb: MC, undrained: UNDRAINED, hoek_brown: HB, shansep: SHANSEP, barton_bandis: BB, shear_normal: SHEAR };

const ctx = (editing: Material | null = null) => ({ otherIds: [] as string[], editing });
const roundTrip = (m: Material) => materialFromForm(materialToForm(m), ctx(m));
const errorsOf = (form: MaterialForm): Record<string, string> => {
  const r = materialFromForm(form, ctx());
  return r.ok ? {} : r.errors;
};

function doc(material: Material, analysis: Partial<ModelDoc['analysis']> = {}): ModelDoc {
  return {
    format: 'opengeoslide',
    version: '0.8',
    meta: {},
    units: 'SI',
    materials: [material],
    regions: [{ material: material.id, polygon: [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }],
    slope: { direction: 'auto' },
    analysis: { methods: ['spencer'], slices: 30, surface: { type: 'circle', xc: 26.17, yc: 59.59, r: 34.8 }, ...analysis },
  };
}

describe('selector de modelos y de leyes de junta (F8.11)', () => {
  it('ofrece los seis modelos de la lista única, en su orden, con «Barton-Bandis» y «Curva τ–σ′n»', () => {
    expect(MATERIAL_MODEL_OPTIONS.map((o) => o.value)).toEqual(MATERIAL_MODEL_VALUES);
    expect(MATERIAL_MODEL_OPTIONS.slice(-2).map((o) => o.label)).toEqual(['Barton-Bandis', 'Curva τ–σ′n']);
  });

  it('una junta admite tres leyes, con el mismo rótulo que los materiales', () => {
    expect(JOINT_MODEL_OPTIONS.map((o) => o.label)).toEqual(['Mohr-Coulomb', 'Barton-Bandis', 'Curva τ–σ′n']);
  });

  it('«Buza hacia»: derecha baja hacia +x e izquierda hacia −x', () => {
    expect(DIP_DIRECTION_OPTIONS).toEqual([
      { value: 'right', label: 'Derecha (baja hacia +x)' },
      { value: 'left', label: 'Izquierda (baja hacia −x)' },
    ]);
  });
});

describe('del modelo al formulario y de vuelta, sin pérdida', () => {
  const cases: Array<[string, Material]> = [
    ['Barton-Bandis', BB],
    ['Barton-Bandis con ru y γsat', { ...BB, ru: 0.2, unit_weight_sat: 27 }],
    ['curva τ–σ′n', SHEAR],
    ['Mohr-Coulomb con moduladora', { ...MC, anisotropy: ANISOTROPY }],
    ['no drenado con moduladora', { ...UNDRAINED, anisotropy: ANISOTROPY }],
    ['SHANSEP con moduladora', { ...SHANSEP, anisotropy: ANISOTROPY }],
    ['Mohr-Coulomb con residual', { ...MC, residual: { cohesion: 10, friction_angle: 22 } }],
    ['Mohr-Coulomb con residual y juntas de las tres leyes', { ...MC, residual: { cohesion: 10, friction_angle: 22 }, joints: [JOINT_BB, JOINT_MC, JOINT_CURVE] }],
    ['Hoek-Brown con juntas (el ejemplo del contrato)', { ...HB, joints: [JOINT_BB, JOINT_MC] }],
    ['4 familias', { ...MC, joints: [JOINT_BB, JOINT_MC, JOINT_CURVE, { ...JOINT_MC, dip: 12 }] }],
  ];

  it.each(cases)('%s', (_name, material) => {
    const r = roundTrip(material);
    expect(r.ok, r.ok ? '' : JSON.stringify(r.errors)).toBe(true);
    if (!r.ok) return;
    expect(materialsEqual(r.value, material)).toBe(true);
    // Sin cambios al confirmar: la tarjeta no escribe nada ni queda pendiente.
    expect(evaluateMaterialCard(materialToForm(material), material, ctx(material))).toMatchObject({ commit: null, pending: false, errors: {} });
    // El material que sale del formulario es válido para el reducer y para la validación local.
    expect(applyCommand(doc(material), materialUpsertCommand(r.value))).not.toBeNull();
    expect(validateLocal(doc(r.value)).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('un material sin campos de la v0.8 da el formulario de siempre: ninguna clave nueva', () => {
    for (const m of [MC, UNDRAINED, HB, SHANSEP]) {
      const keys = Object.keys(materialToForm(m));
      for (const k of ['phi_r', 'jrc', 'jcs', 'curveRows', 'anisotropyOn', 'anisotropyRows', 'residualOn', 'residual_cohesion', 'residual_friction_angle', 'joints']) expect(keys, `${m.model}: ${k}`).not.toContain(k);
      const r = roundTrip(m);
      expect(r.ok && Object.keys(r.value).some((k) => ['phi_r', 'jrc', 'jcs', 'strength_curve', 'anisotropy', 'joints', 'residual'].includes(k))).toBe(false);
    }
    expect(Object.keys(newMaterialForm([], 'SI'))).not.toContain('joints');
  });

  it('el material de Barton-Bandis no lleva cohesión ni fricción, y el de curva solo su tabla', () => {
    const bb = roundTrip(BB);
    expect(bb.ok && Object.keys(bb.value).sort()).toEqual(['id', 'jcs', 'jrc', 'model', 'name', 'phi_r', 'ru', 'unit_weight', 'unit_weight_sat']);
    const curve = roundTrip(SHEAR);
    expect(curve.ok && Object.keys(curve.value).sort()).toEqual(['id', 'model', 'name', 'ru', 'strength_curve', 'unit_weight', 'unit_weight_sat']);
    expect(curve.ok && curve.value.strength_curve).toEqual(CURVE);
  });

  it('una junta solo lleva los campos de su ley', () => {
    const r = roundTrip({ ...MC, joints: [JOINT_BB, JOINT_MC, JOINT_CURVE] });
    if (!r.ok) throw new Error('se esperaba un material válido');
    expect(r.value.joints?.map((j) => Object.keys(j.strength).sort())).toEqual([
      ['jcs', 'jrc', 'model', 'phi_r'],
      ['cohesion', 'friction_angle', 'model', 'residual'],
      ['model', 'strength_curve'],
    ]);
    expect(Object.keys(r.value.joints![0]!)).toEqual(['dip', 'dip_direction', 'a', 'b', 'strength']);
  });

  it('acepta coma decimal en los campos nuevos', () => {
    const r = materialFromForm({ ...materialToForm(BB), phi_r: '28,5', jrc: '7,5', jcs: '50000,5' }, ctx(BB));
    expect(r.ok && [r.value.phi_r, r.value.jrc, r.value.jcs]).toEqual([28.5, 7.5, 50000.5]);
  });
});

describe('Barton-Bandis: rangos de F8.2', () => {
  const form = materialToForm(BB);
  it.each([
    ['phi_r', '0', 'Ángulo de fricción residual φr: debe ser mayor que 0 y menor que 70'],
    ['phi_r', '70', 'Ángulo de fricción residual φr: debe ser mayor que 0 y menor que 70'],
    ['jrc', '20,1', 'Coeficiente de rugosidad JRC: debe estar entre 0 y 20'],
    ['jrc', '-1', 'Coeficiente de rugosidad JRC: debe estar entre 0 y 20'],
    ['jcs', '0', 'Resistencia de las paredes JCS: debe ser mayor que 0'],
    ['jcs', '', 'Resistencia de las paredes JCS: falta el valor (debe ser mayor que 0)'],
    ['jrc', 'abc', 'Coeficiente de rugosidad JRC: escriba un número (admite coma o punto decimal)'],
  ] as const)('%s = «%s»', (key, value, message) => {
    expect(errorsOf({ ...form, [key]: value })).toEqual({ [key]: message });
  });

  it('los extremos válidos: JRC 0 y 20, φr 69,9', () => {
    expect(errorsOf({ ...form, jrc: '0' })).toEqual({});
    expect(errorsOf({ ...form, jrc: '20' })).toEqual({});
    expect(errorsOf({ ...form, phi_r: '69,9' })).toEqual({});
  });
});

describe('curva τ–σ′n: la tabla (F8.3)', () => {
  const form = materialToForm(SHEAR);
  const withRows = (rows: Array<[string, string]>): MaterialForm => ({ ...form, curveRows: rows.map(([x, y]) => ({ x, y })) });

  it('una fila es poco: de 2 a 100', () => {
    expect(errorsOf(withRows([['0', '0']]))).toEqual({ curveRows: 'Curva τ–σ′n: la tabla necesita de 2 a 100 filas' });
    const many = Array.from({ length: 101 }, (_, i): [string, string] => [String(i), String(i)]);
    expect(errorsOf(withRows(many))).toEqual({ curveRows: 'Curva τ–σ′n: la tabla necesita de 2 a 100 filas' });
    expect(errorsOf(withRows(many.slice(0, 100)))).toEqual({});
  });

  it('σ′n negativo, repetido o decreciente señala la fila culpable, en la columna σ′n', () => {
    expect(errorsOf(withRows([['-1', '0'], ['10', '8']]))).toEqual({ curveRows: 'Curva τ–σ′n: σ′n debe ser igual o mayor que 0', curve0x: 'Curva τ–σ′n: σ′n debe ser igual o mayor que 0' });
    const order = 'Curva τ–σ′n: σ′n debe ser estrictamente creciente de una fila a la siguiente';
    expect(errorsOf(withRows([['0', '0'], ['10', '8'], ['10', '9']]))).toEqual({ curveRows: order, curve2x: order });
    expect(errorsOf(withRows([['0', '0'], ['10', '8'], ['5', '9']]))).toEqual({ curveRows: order, curve2x: order });
  });

  it('τ negativo señala la fila, en la columna τ', () => {
    const text = 'Curva τ–σ′n: τ debe ser igual o mayor que 0';
    expect(errorsOf(withRows([['0', '0'], ['10', '-1']]))).toEqual({ curveRows: text, curve1y: text });
  });

  it('una celda vacía o que no es un número lleva su propio error, con la fila y la columna', () => {
    expect(errorsOf(withRows([['0', '0'], ['', '8']]))).toEqual({ curve1x: 'Curva τ–σ′n, fila 2, σ′n: escriba un número' });
    expect(errorsOf(withRows([['0', '0'], ['10', 'x']]))).toEqual({ curve1y: 'Curva τ–σ′n, fila 2, τ: escriba un número (admite coma o punto decimal)' });
  });

  it('no exige que τ crezca ni que la curva sea convexa', () => {
    expect(errorsOf(withRows([['0', '10'], ['50', '40'], ['100', '35'], ['400', '150']]))).toEqual({});
  });

  it('una curva nueva parte del origen y una fila por llenar: queda pendiente hasta escribirla', () => {
    expect(defaultCurveRows()).toEqual([{ x: '0', y: '0' }, { x: '', y: '' }]);
    const draft = formForModel(materialToForm(HB), 'shear_normal');
    expect(draft.curveRows).toEqual(defaultCurveRows());
    expect(pairRowsPending(errorsOf(draft), 'curve')).toBe(true);
  });
});

describe('moduladora «Anisotropía por inclinación de la base» (F8.4)', () => {
  const form = materialToForm({ ...MC, anisotropy: ANISOTROPY });
  const withRows = (rows: Array<[string, string]>): MaterialForm => ({ ...form, anisotropyRows: rows.map(([x, y]) => ({ x, y })) });

  it('de 2 a 50 filas', () => {
    expect(errorsOf(withRows([['0', '1']]))).toEqual({ anisoRows: 'Anisotropía: la tabla necesita de 2 a 50 filas' });
    const many = Array.from({ length: 51 }, (_, i): [string, string] => [String(-90 + i * 3.5), '1']);
    expect(errorsOf(withRows(many))).toEqual({ anisoRows: 'Anisotropía: la tabla necesita de 2 a 50 filas' });
    expect(errorsOf(withRows(many.slice(0, 50)))).toEqual({});
  });

  it('α fuera de [−90, 90], α no creciente y f negativo', () => {
    const range = 'Anisotropía: α debe estar entre −90° y 90°';
    expect(errorsOf(withRows([['-90', '1'], ['91', '1']]))).toEqual({ anisoRows: range, aniso1x: range });
    const order = 'Anisotropía: α debe ser estrictamente creciente de una fila a la siguiente';
    expect(errorsOf(withRows([['-90', '1'], ['10', '1'], ['10', '0,6']]))).toEqual({ anisoRows: order, aniso2x: order });
    const factor = 'Anisotropía: el factor f debe ser igual o mayor que 0';
    expect(errorsOf(withRows([['-90', '1'], ['10', '-0,1']]))).toEqual({ anisoRows: factor, aniso1y: factor });
  });

  it('acepta el signo menos tipográfico en α', () => {
    const r = materialFromForm(withRows([['−90', '1'], ['90', '0,8']]), ctx());
    expect(r.ok && r.value.anisotropy).toEqual([[-90, 1], [90, 0.8]]);
  });

  it('al activarla parte de f = 1 en todo el rango (no cambia la resistencia) y al desactivarla sale del material', () => {
    const on = setAnisotropyOn(materialToForm(MC), true);
    expect(on.anisotropyRows).toEqual(pairsToRows(DEFAULT_ANISOTROPY));
    const r = materialFromForm(on, ctx(MC));
    expect(r.ok && r.value.anisotropy).toEqual([[-90, 1], [90, 1]]);
    const off = materialFromForm(setAnisotropyOn(form, false), ctx());
    expect(off.ok && 'anisotropy' in off.value).toBe(false);
  });

  it('solo la admiten Mohr-Coulomb, no drenado y SHANSEP: en los demás no pasa al material', () => {
    for (const model of MATERIAL_MODEL_VALUES) {
      const r = materialFromForm({ ...materialToForm(BY_MODEL[model]), anisotropyOn: true, anisotropyRows: pairsToRows(ANISOTROPY) }, ctx());
      expect(r.ok, model).toBe(true);
      expect(r.ok && 'anisotropy' in r.value, model).toBe(['mohr_coulomb', 'undrained', 'shansep'].includes(model));
    }
  });
});

describe('resistencia residual (F8.6)', () => {
  const form = materialToForm({ ...MC, residual: { cohesion: 10, friction_angle: 22 } });

  it('no puede superar a la de pico, ni ser negativa', () => {
    const c = 'Cohesión residual c_r: debe ser igual o mayor que 0 y no mayor que la cohesión de pico';
    const phi = 'Ángulo de fricción residual φ_r: debe ser igual o mayor que 0, menor que 90 y no mayor que el ángulo de fricción de pico';
    expect(errorsOf({ ...form, residual_cohesion: '41' })).toEqual({ residual_cohesion: c });
    expect(errorsOf({ ...form, residual_cohesion: '-1' })).toEqual({ residual_cohesion: c });
    expect(errorsOf({ ...form, residual_friction_angle: '33' })).toEqual({ residual_friction_angle: phi });
    expect(errorsOf({ ...form, residual_cohesion: '40', residual_friction_angle: '32' })).toEqual({});
  });

  it('bajar la de pico por debajo de la residual también es un error', () => {
    expect(Object.keys(errorsOf({ ...form, cohesion: '5' }))).toEqual(['residual_cohesion']);
  });

  it('al activarla los dos campos quedan vacíos (no se inventa) y la tarjeta queda pendiente', () => {
    const on = setResidualOn(materialToForm(MC), true);
    expect([on.residualOn, on.residual_cohesion, on.residual_friction_angle]).toEqual([true, '', '']);
    const e = evaluateMaterialCard(on, MC, ctx(MC));
    expect(e.pending).toBe(true);
    expect(Object.keys(e.errors).sort()).toEqual(['residual_cohesion', 'residual_friction_angle']);
    expect(e.errors.residual_cohesion).toContain('falta el valor');
  });

  it('al desactivarla sale del material', () => {
    const r = materialFromForm(setResidualOn(form, false), ctx());
    expect(r.ok && 'residual' in r.value).toBe(false);
  });

  it('solo la admite Mohr-Coulomb', () => {
    for (const model of MATERIAL_MODEL_VALUES) {
      const r = materialFromForm({ ...materialToForm(BY_MODEL[model]), residualOn: true, residual_cohesion: '0', residual_friction_angle: '0' }, ctx());
      expect(r.ok && 'residual' in r.value, model).toBe(model === 'mohr_coulomb');
    }
  });
});

describe('juntas (F8.5)', () => {
  const base = materialToForm({ ...MC, joints: [JOINT_BB, JOINT_MC] });
  const withJoint = (k: number, patch: Partial<JointForm>): MaterialForm => ({ ...base, joints: base.joints!.map((j, i) => (i === k ? { ...j, ...patch } : j)) });

  it('una familia nueva no tiene datos: el sentido es obligatorio y no trae valor por defecto', () => {
    const blank = newJointForm();
    expect(blank.dip_direction).toBe('');
    const errors = errorsOf({ ...materialToForm(MC), joints: [blank] });
    expect(Object.keys(errors).sort()).toEqual(['joint0.a', 'joint0.b', 'joint0.cohesion', 'joint0.dip', 'joint0.dip_direction', 'joint0.friction_angle']);
    expect(errors['joint0.dip_direction']).toBe('Familia 1, buza hacia: elija «derecha» o «izquierda»; es obligatorio, también con buzamiento 0° o 90°');
    expect(jointHasErrors(errors, 0)).toBe(true);
    expect(jointHasErrors(errors, 1)).toBe(false);
  });

  it('buzamiento y ventana: 0 ≤ buzamiento ≤ 90 y 0 ≤ A ≤ B ≤ 90', () => {
    expect(errorsOf(withJoint(0, { dip: '91' }))).toEqual({ 'joint0.dip': 'Familia 1, buzamiento: debe estar entre 0 y 90' });
    expect(errorsOf(withJoint(1, { a: '30', b: '10' }))).toEqual({ 'joint1.b': 'Familia 2, ángulo B: debe ser igual o mayor que el ángulo A (0 ≤ A ≤ B ≤ 90)' });
    expect(errorsOf(withJoint(0, { b: '91' }))).toEqual({ 'joint0.b': 'Familia 1, ángulo B: debe estar entre 0 y 90' });
    expect(errorsOf(withJoint(0, { a: '-1' }))).toEqual({ 'joint0.a': 'Familia 1, ángulo A: debe estar entre 0 y 90' });
    expect(errorsOf(withJoint(0, { dip: '0', a: '15', b: '15' }))).toEqual({});
    expect(errorsOf(withJoint(0, { dip: '90', a: '0', b: '90' }))).toEqual({});
  });

  it('los rangos de cada ley son los del material: JRC, φr, JCS, c, φ y la curva', () => {
    expect(errorsOf(withJoint(0, { jrc: '21' }))).toEqual({ 'joint0.jrc': 'Familia 1, coeficiente de rugosidad JRC: debe estar entre 0 y 20' });
    expect(errorsOf(withJoint(0, { phi_r: '70' }))).toEqual({ 'joint0.phi_r': 'Familia 1, ángulo de fricción residual φr: debe ser mayor que 0 y menor que 70' });
    expect(errorsOf(withJoint(1, { friction_angle: '90', residualOn: false }))).toEqual({ 'joint1.friction_angle': 'Familia 2, ángulo de fricción φ: debe ser igual o mayor que 0 y menor que 90' });
    expect(errorsOf(withJoint(1, { residual_friction_angle: '31' }))).toEqual({
      'joint1.residual_friction_angle': 'Familia 2, ángulo de fricción residual φ_r: debe ser igual o mayor que 0, menor que 90 y no mayor que el ángulo de fricción de pico',
    });
    const curve = errorsOf(withJoint(0, { model: 'shear_normal', curveRows: [{ x: '0', y: '0' }, { x: '10', y: '-2' }] }));
    expect(curve).toEqual({ 'joint0.curveRows': 'Familia 1, curva τ–σ′n: τ debe ser igual o mayor que 0', 'joint0.curve1y': 'Familia 1, curva τ–σ′n: τ debe ser igual o mayor que 0' });
    expect(pairRowsPending(curve, jointErrorKey(0, 'curve'))).toBe(true);
    expect(pairRowsPending(curve, 'curve')).toBe(false);
    expect(Object.keys(pairTableErrors(curve, jointErrorKey(0, 'curve')))).toHaveLength(2);
  });

  it('cambiar la ley de una familia solo lee los campos de la ley nueva', () => {
    const r = materialFromForm(withJoint(0, { model: 'mohr_coulomb', cohesion: '3', friction_angle: '25' }), ctx());
    expect(r.ok && r.value.joints?.[0]?.strength).toEqual({ model: 'mohr_coulomb', cohesion: 3, friction_angle: 25 });
  });

  it('la residual de una junta: casilla, campos vacíos al activarla y fuera al desactivarla', () => {
    const on = setJointResidualOn(jointToForm({ ...JOINT_MC, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 30 } }), true);
    expect([on.residualOn, on.residual_cohesion, on.residual_friction_angle]).toEqual([true, '', '']);
    expect(jointFromFormOutcome(0, on).ok).toBe(false);
    const off = jointFromFormOutcome(0, setJointResidualOn(jointToForm(JOINT_MC), false));
    expect(off.ok && 'residual' in off.value.strength).toBe(false);
  });

  it('hasta 4 familias; con 4, «Agregar» queda bloqueado con su motivo', () => {
    let form = materialToForm(MC);
    for (let i = 0; i < 4; i += 1) {
      expect(addJointBlockedReason(form)).toBeNull();
      form = addJoint(form);
    }
    expect(form.joints).toHaveLength(4);
    expect(addJointBlockedReason(form)).toBe('Un material admite hasta 4 familias de juntas');
    expect(addJoint(form)).toBe(form);
    expect(removeJoint(form, 1).joints).toHaveLength(3);
    expect(errorsOf({ ...materialToForm(MC), joints: Array.from({ length: 5 }, () => jointToForm(JOINT_MC)) }).joints).toBe('Juntas: un material admite hasta 4 familias; quite alguna');
  });

  it('quitar la última familia deja el material sin `joints`', () => {
    const r = materialFromForm(removeJoint(materialToForm({ ...MC, joints: [JOINT_MC] }), 0), ctx());
    expect(r.ok && 'joints' in r.value).toBe(false);
  });

  it('solo las admiten Mohr-Coulomb y Hoek-Brown', () => {
    for (const model of MATERIAL_MODEL_VALUES) {
      const r = materialFromForm({ ...materialToForm(BY_MODEL[model]), joints: [jointToForm(JOINT_MC)] }, ctx());
      expect(r.ok && 'joints' in r.value, model).toBe(['mohr_coulomb', 'hoek_brown'].includes(model));
    }
  });
});

describe('juntas y moduladora no van juntas en un material (F8.7)', () => {
  it('con juntas, la moduladora queda bloqueada, y al revés, con el mismo motivo', () => {
    const withJoints = materialToForm({ ...MC, joints: [JOINT_MC] });
    expect(anisotropyBlockedReason(withJoints)).toBe(JOINTS_AND_ANISOTROPY_TEXT);
    expect(addJointBlockedReason(withJoints)).toBeNull();
    const withAnisotropy = materialToForm({ ...MC, anisotropy: ANISOTROPY });
    expect(addJointBlockedReason(withAnisotropy)).toBe(JOINTS_AND_ANISOTROPY_TEXT);
    expect(anisotropyBlockedReason(withAnisotropy)).toBeNull();
    expect(addJoint(withAnisotropy)).toBe(withAnisotropy);
  });

  it('un archivo ajeno con las dos cosas se abre con el error en el formulario', () => {
    expect(errorsOf(materialToForm({ ...MC, joints: [JOINT_MC], anisotropy: ANISOTROPY }))).toEqual({ joints: JOINTS_AND_ANISOTROPY_TEXT });
  });

  it('en Hoek-Brown no hay moduladora que bloquee las juntas, ni en no drenado juntas que bloqueen la moduladora', () => {
    expect(addJointBlockedReason({ ...materialToForm(HB), anisotropyOn: true })).toBeNull();
    expect(anisotropyBlockedReason({ ...materialToForm(UNDRAINED), joints: [jointToForm(JOINT_MC)] })).toBeNull();
  });
});

describe('resumen de una familia en una frase (X42 §2.2)', () => {
  it('con transición: el buzamiento, el sentido, la ventana con su significado y la ley', () => {
    expect(jointSummary(JOINT_BB, 0, SI)).toBe(
      'Familia 1: junta a 35° que buza hacia la derecha. Rige la junta si el ángulo entre la base de la dovela y la junta es de hasta 10°; ' +
        'entre 10° y 20° la resistencia pasa linealmente de la junta a la roca; desde 20° rige la roca. Ley de la junta: Barton-Bandis (φr 26°, JRC 6, JCS 40000 kPa).',
    );
  });

  it('con escalón (A = B) y residual', () => {
    expect(jointSummary(JOINT_MC, 1, SI)).toBe(
      'Familia 2: junta a 70° que buza hacia la izquierda. Rige la junta si el ángulo entre la base de la dovela y la junta es de hasta 5°; ' +
        'si es mayor, rige la roca (escalón, sin transición). Ley de la junta: Mohr-Coulomb (c 0 kPa, φ 30°; residual: c 0 kPa, φ 24°).',
    );
  });

  it('con curva y en imperial', () => {
    expect(jointSummary(JOINT_CURVE, 2, unitLabels('imperial'))).toContain('Ley de la junta: curva τ–σ′n de 5 puntos.');
    expect(jointSummary({ ...JOINT_MC, strength: { model: 'mohr_coulomb', cohesion: 100, friction_angle: 30 } }, 0, unitLabels('imperial'))).toContain('Mohr-Coulomb (c 100 psf, φ 30°)');
  });

  it('una familia incompleta lo dice', () => {
    expect(jointSummaryPending(2)).toBe('Familia 3: faltan datos o hay un valor fuera de rango; complete el buzamiento, el sentido, la ventana A y B y la resistencia para que entre al modelo.');
  });
});

describe('tablas de pares: agregar y quitar filas', () => {
  const rows = pairsToRows([[0, 0], [10, 8], [100, 50]]);

  it('entre dos filas, a medio camino de las dos columnas', () => {
    expect(insertPairRow(rows, 0)).toEqual(pairsToRows([[0, 0], [5, 4], [10, 8], [100, 50]]));
  });

  it('después de la última, un paso más allá con la misma segunda columna', () => {
    expect(insertPairRow(rows, 2)).toEqual(pairsToRows([[0, 0], [10, 8], [100, 50], [190, 50]]));
  });

  it('con tope: α no pasa de 90 y, en 90, no cabe otra fila', () => {
    expect(insertPairRow(pairsToRows([[-90, 1], [60, 1]]), 1, { maxX: 90 })?.[2]).toEqual({ x: '90', y: '1' });
    expect(insertPairRow(pairsToRows(DEFAULT_ANISOTROPY), 1, { maxX: 90 })).toBeNull();
  });

  it('con una celda que no es un número no se inserta', () => {
    expect(insertPairRow([{ x: '0', y: '0' }, { x: '', y: '' }], 0)).toBeNull();
    expect(insertPairRow([{ x: 'a', y: '0' }], 0)).toBeNull();
  });

  it('quitar respeta el mínimo de 2 filas', () => {
    expect(removePairRow(rows, 1)).toEqual(pairsToRows([[0, 0], [100, 50]]));
    expect(removePairRow(rows.slice(0, 2), 0)).toBeNull();
  });
});

describe('cambio de modelo: nunca cae en la rama de Mohr-Coulomb sin serlo (X42 §7)', () => {
  const pairs = MATERIAL_MODEL_VALUES.flatMap((from) => MATERIAL_MODEL_VALUES.filter((to) => to !== from).map((to) => [from, to] as const));

  it.each(pairs)('%s → %s: el material sale con el modelo pedido y sin campos de otro modelo', (from, to) => {
    const out = switchMaterialModel(BY_MODEL[from], to, 'SI');
    expect(out.model).toBe(to);
    expect([out.id, out.name, out.unit_weight]).toEqual([BY_MODEL[from].id, BY_MODEL[from].name, BY_MODEL[from].unit_weight]);
    // Solo Mohr-Coulomb lleva cohesión y fricción.
    expect('cohesion' in out, 'cohesion').toBe(to === 'mohr_coulomb');
    expect('friction_angle' in out, 'friction_angle').toBe(to === 'mohr_coulomb');
    // La validación local no encuentra campos prohibidos en el material convertido.
    const forbidden = validateLocal(doc(out)).filter((i) => i.severity === 'error' && i.text.includes('no admite el campo'));
    expect(forbidden.map((i) => i.text)).toEqual([]);
  });

  it.each(pairs)('%s → %s: o es un comando que el reducer acepta, o es un borrador de la tarjeta', (from, to) => {
    const material = BY_MODEL[from];
    const change = planModelChange(material, materialToForm(material), to, 'SI');
    expect(['command', 'draft']).toContain(change.kind);
    if (change.kind === 'command') {
      const next = applyCommand(doc(material), materialUpsertCommand(change.material));
      expect(next?.materials[0]?.model).toBe(to);
      expect(validateLocal(next as ModelDoc).filter((i) => i.severity === 'error')).toEqual([]);
    } else if (change.kind === 'draft') {
      expect(change.form.model).toBe(to);
      expect(materialFromForm(change.form, ctx(material)).ok).toBe(false);
      expect(applyCommand(doc(material), materialUpsertCommand(switchMaterialModel(material, to, 'SI')))).toBeNull();
    }
  });

  it('qué cambios son un comando y cuáles un borrador', () => {
    const kind = (from: MaterialModel, to: MaterialModel): string => planModelChange(BY_MODEL[from], materialToForm(BY_MODEL[from]), to, 'SI').kind;
    // A Hoek-Brown, SHANSEP y Barton-Bandis siempre faltan datos: borrador.
    for (const from of MATERIAL_MODEL_VALUES) {
      for (const to of ['hoek_brown', 'shansep', 'barton_bandis'] as const) if (from !== to) expect(kind(from, to), `${from} → ${to}`).toBe('draft');
      for (const to of ['mohr_coulomb', 'undrained'] as const) if (from !== to) expect(kind(from, to), `${from} → ${to}`).toBe('command');
    }
    // A la curva: comando si hay una recta equivalente (Mohr-Coulomb o Su constante); si no, borrador.
    expect(kind('mohr_coulomb', 'shear_normal')).toBe('command');
    expect(kind('undrained', 'shear_normal')).toBe('command');
    expect(kind('hoek_brown', 'shear_normal')).toBe('draft');
    expect(kind('barton_bandis', 'shear_normal')).toBe('draft');
    expect(planModelChange(BB, materialToForm(BB), 'barton_bandis', 'SI').kind).toBe('reset');
  });

  it('Mohr-Coulomb → curva: la recta de dos puntos da la misma resistencia, también fuera de la tabla', () => {
    const out = switchMaterialModel(MC, 'shear_normal', 'SI');
    expect(out.strength_curve).toHaveLength(2);
    for (const sigma of [0, 37, 100, 250, 5000]) {
      expect(curveTau(out.strength_curve as Point[], sigma)).toBeCloseTo(40 + sigma * Math.tan((32 * Math.PI) / 180), 9);
    }
    expect(equivalentCurve(MC, 'imperial')?.[1]?.[0]).toBe(2000);
  });

  it('no drenado con Su constante → curva horizontal; con Su variable no hay equivalente', () => {
    expect(switchMaterialModel(UNDRAINED, 'shear_normal', 'SI').strength_curve).toEqual([[0, 60], [100, 60]]);
    expect(equivalentCurve({ ...UNDRAINED, strength_datum: 10, strength_gradient: 2 })).toBeNull();
    expect(equivalentCurve(HB)).toBeNull();
  });

  it('curva → Mohr-Coulomb: el c y el φ de su primer tramo (ida y vuelta desde Mohr-Coulomb)', () => {
    const back = switchMaterialModel(switchMaterialModel(MC, 'shear_normal', 'SI'), 'mohr_coulomb', 'SI');
    expect(back.cohesion).toBeCloseTo(40, 9);
    expect(back.friction_angle).toBeCloseTo(32, 9);
  });

  it('Barton-Bandis ↔ Mohr-Coulomb: φr parte de φ, y de vuelta c = 0 y φ = φr', () => {
    expect(switchMaterialModel(MC, 'barton_bandis', 'SI').phi_r).toBe(32);
    expect('phi_r' in switchMaterialModel({ ...MC, friction_angle: 75 }, 'barton_bandis', 'SI')).toBe(false);
    expect(switchMaterialModel(BB, 'mohr_coulomb', 'SI')).toMatchObject({ cohesion: 0, friction_angle: 28 });
    const draft = planModelChange(MC, materialToForm(MC), 'barton_bandis', 'SI');
    expect(draft.kind === 'draft' && [draft.form.phi_r, draft.form.jrc ?? '', draft.form.jcs ?? '']).toEqual(['32', '', '']);
  });

  it('las juntas pasan entre Mohr-Coulomb y Hoek-Brown, y la moduladora entre Mohr-Coulomb, no drenado y SHANSEP', () => {
    const jointed: Material = { ...MC, joints: [JOINT_BB, JOINT_MC] };
    const toHb = switchMaterialModel(jointed, 'hoek_brown', 'SI');
    expect(toHb.joints).toEqual(jointed.joints);
    expect(toHb.joints).not.toBe(jointed.joints);
    expect('joints' in switchMaterialModel(jointed, 'undrained', 'SI')).toBe(false);
    const modulated: Material = { ...MC, anisotropy: ANISOTROPY };
    expect(switchMaterialModel(modulated, 'undrained', 'SI').anisotropy).toEqual(ANISOTROPY);
    expect(switchMaterialModel(modulated, 'shansep', 'SI').anisotropy).toEqual(ANISOTROPY);
    expect('anisotropy' in switchMaterialModel(modulated, 'hoek_brown', 'SI')).toBe(false);
    expect('anisotropy' in switchMaterialModel(modulated, 'barton_bandis', 'SI')).toBe(false);
  });

  it('la residual es del par de pico: no pasa a otro modelo', () => {
    for (const to of MATERIAL_MODEL_VALUES) {
      if (to !== 'mohr_coulomb') expect('residual' in switchMaterialModel({ ...MC, residual: { cohesion: 1, friction_angle: 2 } }, to, 'SI'), to).toBe(false);
    }
  });
});

describe('igualdad de materiales y de formularios con los campos de la v0.8', () => {
  it('un cambio en cualquier campo nuevo se nota', () => {
    const full: Material = { ...MC, residual: { cohesion: 10, friction_angle: 22 }, joints: [JOINT_BB, JOINT_MC] };
    expect(materialsEqual(full, structuredClone(full))).toBe(true);
    expect(materialsEqual(full, { ...full, residual: { cohesion: 9, friction_angle: 22 } })).toBe(false);
    expect(materialsEqual(full, { ...full, joints: [JOINT_BB] })).toBe(false);
    expect(materialsEqual(full, { ...full, joints: [{ ...JOINT_BB, dip_direction: 'left' }, JOINT_MC] })).toBe(false);
    expect(materialsEqual(BB, { ...BB, jrc: 9 })).toBe(false);
    expect(materialsEqual(SHEAR, { ...SHEAR, strength_curve: [...CURVE.slice(0, 4), [1000, 352]] })).toBe(false);
    expect(materialsEqual({ ...MC, anisotropy: ANISOTROPY }, MC)).toBe(false);
  });

  it('null y ausente son lo mismo, en cualquier nivel', () => {
    expect(materialsEqual(MC, { ...MC, residual: null, joints: null, anisotropy: null, phi_r: null })).toBe(true);
    const a: Material = { ...MC, joints: [{ ...JOINT_BB, strength: { ...JOINT_BB.strength, cohesion: null, residual: null } }] };
    expect(materialsEqual(a, { ...MC, joints: [JOINT_BB] })).toBe(true);
  });

  it('los formularios distinguen las casillas, las tablas y las familias', () => {
    const form = materialToForm({ ...MC, joints: [JOINT_MC] });
    expect(materialFormsEqual(form, structuredClone(form))).toBe(true);
    expect(materialFormsEqual(form, addJoint(form))).toBe(false);
    expect(materialFormsEqual(form, setResidualOn(form, true))).toBe(false);
    expect(materialFormsEqual(materialToForm(MC), setAnisotropyOn(materialToForm(MC), true))).toBe(false);
    expect(materialFormsEqual(materialToForm(SHEAR), { ...materialToForm(SHEAR), curveRows: defaultCurveRows() })).toBe(false);
    expect(materialFormsEqual(materialToForm(BB), { ...materialToForm(BB), jcs: '1' })).toBe(false);
  });

  it('una familia nueva sin datos deja la tarjeta pendiente y no escribe nada', () => {
    const e = evaluateMaterialCard(addJoint(materialToForm(MC)), MC, ctx(MC));
    expect(e).toMatchObject({ pending: true, commit: null, valid: null });
  });
});

describe('estado de resistencia (F8.6)', () => {
  it('dos opciones, «Pico» primero; ausente es «pico»', () => {
    expect(STRENGTH_STATE_OPTIONS).toEqual([{ value: 'peak', label: 'Pico' }, { value: 'residual', label: 'Residual' }]);
    expect(strengthStateOf({})).toBe('peak');
    expect(strengthStateOf({ strength_state: null })).toBe('peak');
    expect(strengthStateOf({ strength_state: 'residual' })).toBe('residual');
  });

  it('«Residual» escribe el campo y «Pico» lo quita: un modelo sin otros campos de la 0.8 se guarda de nuevo con su versión mínima', () => {
    const base = { ...doc(MC), version: '0.2' as const };
    const cmd = strengthStateCommand(base, 'residual');
    expect(cmd).toEqual({ type: 'analysis/patch', patch: { strength_state: 'residual' } });
    const residual = applyCommand(base, cmd!) as ModelDoc;
    expect([residual.analysis.strength_state, residual.version]).toEqual(['residual', '0.8']);
    const back = applyCommand(residual, strengthStateCommand(residual, 'peak')!) as ModelDoc;
    expect('strength_state' in back.analysis).toBe(false);
    // En memoria la versión no baja (el motor acepta una mayor); al guardar se recalcula la mínima.
    expect((JSON.parse(saveOgsJson(residual)) as { version: string }).version).toBe('0.8');
    expect((JSON.parse(saveOgsJson(back)) as { version: string }).version).toBe('0.2');
    expect(strengthStateCommand(base, 'peak')).toBeNull();
    expect(strengthStateCommand(residual, 'residual')).toBeNull();
  });

  it('la nota dice qué cambia y qué materiales conservan su resistencia', () => {
    for (const text of ['Mohr-Coulomb', 'JRC = 0', '«No drenado (Su)»', 'Hoek-Brown', 'SHANSEP', '«Curva τ–σ′n»', 'conservan su resistencia', 'se guarda sin usarla']) {
      expect(STRENGTH_STATE_NOTE).toContain(text);
    }
  });

  it('lista lo que falta: cada material Mohr-Coulomb y cada junta Mohr-Coulomb sin residual', () => {
    const rock: Material = { ...HB, id: 'roca', joints: [JOINT_BB, { ...JOINT_MC, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30 } }] };
    const materials = [{ ...MC, id: 'lutita' }, rock, { ...MC, id: 'ok', residual: { cohesion: 1, friction_angle: 2 } }, { ...UNDRAINED, id: 'arcilla' }];
    expect(strengthStateMissingText({ materials })).toBe(
      'Estado de resistencia: con «Residual» falta la resistencia residual del material «lutita»; de la familia 2 de juntas del material «roca». ' +
        'Defínala en el panel «Materiales» o vuelva a «Pico».',
    );
    expect(strengthStateMissingText({ materials }, 'peak')).toBe(
      'Para calcular con «Residual» falta la resistencia residual del material «lutita»; de la familia 2 de juntas del material «roca». Defínala en el panel «Materiales».',
    );
    expect(strengthStateMissingText({ materials: [materials[2]!, materials[3]!, BB] })).toBeNull();
  });

  it('nombra los materiales del modelo que conservan su resistencia, con su modelo', () => {
    const materials = [{ ...MC, id: 'lutita' }, { ...UNDRAINED, id: 'arcilla' }, { ...HB, id: 'roca' }, { ...SHEAR, id: 'falla' }, { ...BB, id: 'estrato' }];
    expect(strengthStateKeptText({ materials })).toBe('En este modelo conservan su resistencia: «arcilla» (No drenado (Su)), «roca» (Hoek-Brown), «falla» (Curva τ–σ′n).');
    expect(strengthStateKeptText({ materials: [MC, BB] })).toBeNull();
  });
});
