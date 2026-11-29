// M1 W3 (E18l §5, RM1-B-06, RM1-C-01, RM1-A-07 y RM1-C-02): Diagnósticos agrega tres avisos locales, antes de calcular: una familia con A = B,
// dos familias del mismo material con la misma orientación y una curva τ–σ′n que baja. Cada uno lleva su texto y el foco al control correspondiente.
import { describe, expect, it } from 'vitest';
import { issueTarget } from '../app/issueNav';
import { m1Fixture } from '../../report/m1Fixtures';
import type { JointSpec, Material } from '../../engine/types';
import type { ModelDoc } from '../types';
import { validateLocal } from './validateLocal';

const FAMILY: JointSpec = { dip: 35, dip_direction: 'right', a: 5, b: 15, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30 } };

function docWith(materials: Material[]): ModelDoc {
  return { ...m1Fixture().model, materials } as ModelDoc;
}

const roca = (joints: JointSpec[]): Material => ({ id: 'roca', name: 'Roca', model: 'mohr_coulomb', unit_weight: 25, cohesion: 80, friction_angle: 40, joints });
const arcilla = (strength_curve: [number, number][]): Material => ({ id: 'arcilla', name: 'Arcilla', model: 'shear_normal', unit_weight: 20, strength_curve });
const CLEAN_CURVE: [number, number][] = [[0, 0], [50, 30], [100, 55], [400, 200]];

describe('Diagnósticos: el escalón A = B (joint_step local)', () => {
  it('una familia con A = B da un aviso con su texto y el foco al ángulo B de esa familia', () => {
    const doc = docWith([roca([FAMILY, { ...FAMILY, dip: 60, a: 8, b: 8 }]), arcilla(CLEAN_CURVE)]);
    const issues = validateLocal(doc).filter((i) => i.code === 'editor.joint_step');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ source: 'local', severity: 'aviso', path: '/materials/0/joints/1/b' });
    expect(issues[0]!.text).toBe('Escalón (A = B): el FS puede cambiar varios por ciento con el número de dovelas. Use A < B, o compare varias particiones.');
    const target = issueTarget(issues[0]!.path, doc);
    expect(target).toMatchObject({ tab: 'materials', fieldPath: '/materials/0/joints/1/b' });
  });

  it('con A < B no hay aviso de escalón', () => {
    const issues = validateLocal(docWith([roca([FAMILY]), arcilla(CLEAN_CURVE)])).filter((i) => i.code === 'editor.joint_step');
    expect(issues).toEqual([]);
  });
});

describe('Diagnósticos: dos familias con la misma orientación (joint_tie local)', () => {
  it('dos familias del mismo material con el mismo buzamiento y sentido dan un aviso que nombra las dos, con foco en el buzamiento de la segunda', () => {
    const doc = docWith([roca([FAMILY, { ...FAMILY, a: 2, b: 30 }]), arcilla(CLEAN_CURVE)]);
    const issues = validateLocal(doc).filter((i) => i.code === 'editor.joint_tie');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'aviso', path: '/materials/0/joints/1/dip' });
    expect(issues[0]!.text).toBe('Las familias 1 y 2 tienen la misma orientación: gobierna la de menor número, y la otra no se usa.');
    expect(issueTarget(issues[0]!.path, doc)).toMatchObject({ tab: 'materials', fieldPath: '/materials/0/joints/1/dip' });
  });

  it('mismo buzamiento con sentido distinto, o distinto buzamiento, no es empate', () => {
    expect(validateLocal(docWith([roca([FAMILY, { ...FAMILY, dip_direction: 'left' }]), arcilla(CLEAN_CURVE)])).some((i) => i.code === 'editor.joint_tie')).toBe(false);
    expect(validateLocal(docWith([roca([FAMILY, { ...FAMILY, dip: 36 }]), arcilla(CLEAN_CURVE)])).some((i) => i.code === 'editor.joint_tie')).toBe(false);
  });

  it('las familias de materiales distintos no se comparan entre sí', () => {
    const other: Material = { ...roca([{ ...FAMILY }]), id: 'roca2', name: 'Roca 2' };
    expect(validateLocal(docWith([roca([FAMILY]), other, arcilla(CLEAN_CURVE)])).some((i) => i.code === 'editor.joint_tie')).toBe(false);
  });
});

describe('Diagnósticos: una curva τ–σ′n que baja (curve_descends local)', () => {
  it('una curva del material que baja entre dos puntos da el aviso con las σ′n de esos puntos y el foco a la τ del segundo', () => {
    const doc = docWith([roca([FAMILY]), arcilla([[0, 0], [50, 30], [100, 25], [400, 200]])]);
    const issues = validateLocal(doc).filter((i) => i.code === 'editor.curve_descends');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'aviso', path: '/materials/1/strength_curve/2/1' });
    expect(issues[0]!.text).toBe(
      'La curva baja entre σ′n = 50 y σ′n = 100. Con una curva que baja, el resultado del lazo puede no ser único, y el FS puede cambiar con el número de dovelas.',
    );
    expect(issueTarget(issues[0]!.path, doc)).toMatchObject({ tab: 'materials', fieldPath: '/materials/1/strength_curve/2/1' });
  });

  it('una curva de una junta que baja tiene su foco en la celda de esa junta', () => {
    const jointCurve: JointSpec = { ...FAMILY, strength: { model: 'shear_normal', strength_curve: [[0, 0], [100, 60], [200, 50]] } };
    const doc = docWith([roca([jointCurve]), arcilla(CLEAN_CURVE)]);
    const issues = validateLocal(doc).filter((i) => i.code === 'editor.curve_descends');
    expect(issues).toHaveLength(1);
    expect(issues[0]!.path).toBe('/materials/0/joints/0/strength/strength_curve/2/1');
    expect(issueTarget(issues[0]!.path, doc)).toMatchObject({ tab: 'materials', fieldPath: '/materials/0/joints/0/strength/strength_curve/2/1' });
  });

  it('una curva creciente no da aviso; una curva no válida (σ′n sin orden) no se juzga aquí: lo dice su propio error', () => {
    expect(validateLocal(docWith([roca([FAMILY]), arcilla(CLEAN_CURVE)])).some((i) => i.code === 'editor.curve_descends')).toBe(false);
    const unordered: [number, number][] = [[0, 0], [100, 25], [50, 30]];
    expect(validateLocal(docWith([roca([FAMILY]), arcilla(unordered)])).some((i) => i.code === 'editor.curve_descends')).toBe(false);
  });
});

describe('avisos locales de juntas y curvas: textos sin voseo', () => {
  it('ninguno de los tres usa formas de voseo', () => {
    const doc = docWith([roca([FAMILY, { ...FAMILY, a: 8, b: 8, dip: 35 }]), arcilla([[0, 0], [50, 30], [100, 25]])]);
    const texts = validateLocal(doc).filter((i) => i.code.startsWith('editor.joint_') || i.code === 'editor.curve_descends').map((i) => i.text);
    expect(texts.length).toBeGreaterThanOrEqual(3);
    for (const t of texts) expect(t).not.toMatch(/\b(usted|vos|podés|tenés|sabés|querés|considerá|indicá)\b/i);
  });
});
