// M1-1 W-A: lo que el armazón dice de la v0.8 (F8.11): el resumen de los pasos «Materiales» y «Análisis», y las categorías del selector de
// ejemplos para los casos con juntas, con la moduladora o con una ley no lineal nueva.
import { describe, expect, it } from 'vitest';
import type { CaseEntry } from '../../cases';
import { loadBuiltinCases, loadDemoExamples } from '../../cases';
import type { JointSpec, Material, Model } from '../../engine/types';
import type { ModelDoc } from '../types';
import { EXAMPLE_KINDS, FEATURED_EXAMPLES, M1_FEATURED_EXAMPLES, exampleKind, featuredEntries, groupExamples } from './ExamplePicker';
import { stepStates } from './shellModel';

const JOINT: JointSpec = { dip: 35, dip_direction: 'left', a: 10, b: 20, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 22 } };
const MC: Material = { id: 'm1', name: 'Suelo', model: 'mohr_coulomb', unit_weight: 20, cohesion: 5, friction_angle: 30 };
const HB: Material = { id: 'm2', name: 'Roca', model: 'hoek_brown', unit_weight: 26, ucs: 20000, gsi: 45, mi: 10, disturbance: 0.7 };
const BB: Material = { id: 'm3', name: 'Estrato', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 };
const SHEAR: Material = { id: 'm4', name: 'Arcilla', model: 'shear_normal', unit_weight: 20, strength_curve: [[0, 0], [100, 50]] };

function doc(materials: Material[], analysis: Partial<ModelDoc['analysis']> = {}): ModelDoc {
  return {
    format: 'opengeoslide',
    version: '0.8',
    meta: {},
    units: 'SI',
    materials,
    regions: [{ material: materials[0]!.id, polygon: [[0, 0], [10, 0], [10, 5], [0, 5]] }],
    analysis: { methods: ['bishop'], slices: 50, surface: { type: 'circle', xc: 5, yc: 8, r: 8 }, ...analysis },
  };
}
const summary = (d: ModelDoc, step: 'materials' | 'analysis'): string => stepStates(d, [], [])[step].summary;

describe('resumen del paso «Materiales» con la v0.8', () => {
  it('nombra los modelos nuevos con su rótulo', () => {
    expect(summary(doc([BB]), 'materials')).toBe('1 material · Barton-Bandis');
    expect(summary(doc([SHEAR]), 'materials')).toBe('1 material · Curva τ–σ′n');
  });

  it('dice si hay juntas o anisotropía, que cambian la resistencia sin cambiar el modelo', () => {
    expect(summary(doc([{ ...MC, joints: [JOINT] }]), 'materials')).toBe('1 material · Mohr-Coulomb · juntas');
    expect(summary(doc([{ ...MC, anisotropy: [[-90, 1], [90, 0.8]] }]), 'materials')).toBe('1 material · Mohr-Coulomb · anisotropía');
    expect(summary(doc([{ ...MC, joints: [JOINT] }, { ...MC, id: 'x', anisotropy: [[-90, 1], [90, 0.8]] }]), 'materials')).toBe('2 materiales · juntas · anisotropía');
  });

  it('sin juntas ni anisotropía el resumen es el de siempre', () => {
    expect(summary(doc([MC]), 'materials')).toBe('1 material · Mohr-Coulomb');
    expect(summary(doc([MC, HB]), 'materials')).toBe('2 materiales · Mohr-Coulomb, Hoek-Brown');
    expect(summary(doc([{ ...MC, joints: [] }]), 'materials')).toBe('1 material · Mohr-Coulomb');
  });

  it('nunca pasa de 40 caracteres: con muchos modelos usa la forma corta y conserva el aviso', () => {
    const many = doc([{ ...MC, joints: [JOINT] }, { ...HB, joints: [JOINT] }, BB, SHEAR]);
    expect(summary(many, 'materials')).toBe('4 materiales · 4 modelos · juntas');
    expect(summary(many, 'materials').length).toBeLessThanOrEqual(40);
  });
});

describe('resumen del paso «Análisis» con el estado de resistencia', () => {
  it('«Residual» se nombra; «Pico» (el predeterminado) no', () => {
    const residual: Material = { ...MC, residual: { cohesion: 1, friction_angle: 20 } };
    expect(summary(doc([residual], { strength_state: 'residual' }), 'analysis')).toBe('Bishop · 50 dovelas · residual');
    expect(summary(doc([residual], { strength_state: 'peak' }), 'analysis')).toBe('Bishop · 50 dovelas');
    expect(summary(doc([residual]), 'analysis')).toBe('Bishop · 50 dovelas');
  });

  it('con muchos métodos, la forma corta también lo dice y cabe en 40 caracteres', () => {
    const all = doc([MC], { methods: ['bishop', 'spencer', 'morgenstern_price', 'janbu_simplified', 'janbu_corrected'], slices: 120, strength_state: 'residual' });
    expect(summary(all, 'analysis')).toBe('5 métodos · 120 dovelas · residual');
    expect(summary(all, 'analysis').length).toBeLessThanOrEqual(40);
  });
});

describe('selector de ejemplos: categorías de la v0.8', () => {
  const model = (materials: Material[], extra: Partial<Model> = {}): Model => ({ ...doc(materials), ...extra }) as Model;

  it('la categoría de la resistencia no lineal nombra los cuatro modelos', () => {
    expect(EXAMPLE_KINDS.find((k) => k.id === 'nonlinear')?.label).toBe('Resistencia no lineal (Hoek-Brown, SHANSEP, Barton-Bandis o curva τ–σ′n)');
    expect(exampleKind(model([BB]))).toBe('nonlinear');
    expect(exampleKind(model([MC, SHEAR]))).toBe('nonlinear');
    expect(exampleKind(model([HB]))).toBe('nonlinear');
  });

  it('un caso con juntas o con la moduladora va a «Con juntas o anisotropía», sea cual sea su roca', () => {
    expect(EXAMPLE_KINDS.find((k) => k.id === 'joints')?.label).toBe('Con juntas o anisotropía');
    expect(exampleKind(model([{ ...MC, joints: [JOINT] }]))).toBe('joints');
    expect(exampleKind(model([{ ...HB, joints: [JOINT] }]))).toBe('joints');
    expect(exampleKind(model([{ ...MC, anisotropy: [[-90, 1], [90, 0.8]] }]))).toBe('joints');
    // Antes que la grieta y que la búsqueda no circular: el rasgo nuevo es el que se busca.
    expect(exampleKind(model([{ ...MC, joints: [JOINT] }], { analysis: { ...doc([MC]).analysis, tension_crack: { depth: 1, water_fill: 1 } } }))).toBe('joints');
    // Los refuerzos siguen primero.
    expect(EXAMPLE_KINDS.map((k) => k.id).slice(0, 3)).toEqual(['reinforced', 'joints', 'nonlinear']);
  });

  it('una lista de juntas vacía o un material sin campos nuevos no cambia de categoría', () => {
    expect(exampleKind(model([{ ...MC, joints: [] }]))).toBe('homogeneous');
    expect(exampleKind(model([MC]))).toBe('homogeneous');
  });

  it('el catálogo agrupa en «Con juntas o anisotropía» los casos publicados con juntas o moduladora y el ejemplo de demostración', () => {
    const cases = loadBuiltinCases();
    const withNew = cases.filter((c) => exampleKind(c.caseData.model) === 'joints');
    const group = groupExamples(cases).find((g) => g.kind === 'joints');
    expect(group?.entries).toEqual(withNew);
    // El ejemplo de demostración de M1 (E18h §1) está en ese grupo, después de los casos publicados.
    const demos = loadDemoExamples();
    expect(demos.length).toBeGreaterThan(0);
    expect(withNew.slice(-demos.length)).toEqual(demos);
    for (const c of withNew) expect(c.caseData.model.materials.some((m) => (m.joints?.length ?? 0) > 0 || (m.anisotropy?.length ?? 0) > 0), c.key).toBe(true);
    expect(groupExamples(cases).flatMap((g) => g.entries)).toHaveLength(cases.length);
  });
});

describe('ejemplo destacado de M1: el rajo estratificado (E18h §1)', () => {
  const entry = (id: string, materials: Material[]): CaseEntry => ({ key: `caso:${id}`, label: id, caseData: { id, title: `Título de ${id}`, model: doc(materials) as Model } as CaseEntry['caseData'] });

  it('es el ejemplo de minería, con el id de su archivo, y no está entre los destacados de siempre', () => {
    expect(M1_FEATURED_EXAMPLES).toEqual([{ id: 'rajo_estratificado', tag: 'Rajo con juntas' }]);
    expect(FEATURED_EXAMPLES.map((f) => f.id)).not.toContain('rajo_estratificado');
  });

  it('el catálogo lo trae como ejemplo de demostración: su botón va al final, con su rótulo y el título del archivo', () => {
    const cases = loadBuiltinCases();
    const demo = loadDemoExamples().find((e) => e.caseData.id === 'rajo_estratificado')!;
    const featured = featuredEntries(cases);
    expect(featured.map((f) => f.entry.caseData.id)).toEqual([...FEATURED_EXAMPLES.map((f) => f.id), 'rajo_estratificado']);
    const last = featured[featured.length - 1]!;
    expect(last.entry).toEqual(demo);
    expect(last.entry.key).toBe('example:rajo_estratificado');
    expect(last.tag).toBe('Rajo con juntas');
    // Sin entrada en `exampleTitles.ts`: el título es el del archivo.
    expect(last.title).toBe(demo.caseData.model.meta.title);
    expect(exampleKind(last.entry.caseData.model)).toBe('joints');
  });

  it('sin el ejemplo en el catálogo no hay botón (la regla de los demás destacados)', () => {
    const without = loadBuiltinCases().filter((c) => c.caseData.id !== 'rajo_estratificado');
    expect(featuredEntries(without).map((f) => f.entry.caseData.id)).toEqual(FEATURED_EXAMPLES.map((f) => f.id));
  });

  it('un caso con ese id y título propio se mostraría con ese título', () => {
    const cases = [...loadBuiltinCases().filter((c) => c.caseData.id !== 'rajo_estratificado'), entry('rajo_estratificado', [{ ...HB, joints: [JOINT] }])];
    const featured = featuredEntries(cases);
    expect(featured[featured.length - 1]).toMatchObject({ tag: 'Rajo con juntas', title: 'Título de rajo_estratificado' });
  });
});
