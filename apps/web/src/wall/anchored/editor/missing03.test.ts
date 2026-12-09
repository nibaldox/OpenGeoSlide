// MB3-E-T1 paso 3 · `missingFields`, y el resumen y el estado de cada paso (`stepStates`) del editor 0.3 (MB3-E9 E-3). Puro, sin el motor.

import { describe, expect, it } from 'vitest';
import type { Doc } from '../../form';
import base from '../fixtures/tres_filas_napa_basal.ogw.json';
import { edited } from './validate03.cases';
import { missingFields03 } from './missing03';
import { skeleton03 } from './skeleton03';
import { stepStates03 } from './summaries03';
import { editor } from './index';

const paths = (doc: Doc): string[] => missingFields03(doc).map((m) => m.path);

describe('missingFields03', () => {
  it('el esqueleto pide, por paso y en el orden del formulario, lo obligatorio que no tiene valor por omisión', () => {
    expect(paths(skeleton03())).toEqual([
      'wall.construction',
      'wall.height',
      'ground.strata[0].unit_weight',
      'ground.strata[0].friction_angle',
      'anchors.inclination',
      'anchors.spacing',
      'anchors.tendon.type',
      'anchors.bond.ultimate_transfer',
      'anchors.bond.factor_of_safety',
      'anchors.bond.min_length',
      'anchors.bond.max_length',
      'anchors.bond.length_step',
      'anchors.min_cover',
      'anchors.rows[0].depth',
    ]);
  });

  it('cada faltante lleva su paso, el rótulo del paso, el rótulo del campo y la subsección si el formulario la titula', () => {
    const list = missingFields03(skeleton03());
    expect(list[0]).toEqual({ step: 'muro', stepLabel: 'Muro', path: 'wall.construction', label: 'Construcción del muro' });
    expect(list.find((m) => m.path === 'ground.strata[0].unit_weight')).toEqual({
      step: 'suelo',
      stepLabel: 'Suelo',
      path: 'ground.strata[0].unit_weight',
      label: 'Peso unitario γ',
      section: 'Estrato 1',
    });
    expect(list.find((m) => m.path === 'anchors.rows[0].depth')).toMatchObject({ step: 'anclajes', label: 'Profundidad z', section: 'Fila 1' });
    // Los campos sin subsección van primero dentro del paso.
    const anchors = list.filter((m) => m.step === 'anclajes');
    expect(anchors.findIndex((m) => m.section !== undefined)).toBe(anchors.length - 1);
  });

  it('la subsección del estrato lleva su nombre si lo tiene', () => {
    const doc = edited(['ground.strata[1].unit_weight', undefined], ['ground.strata[1].name', 'arena densa']);
    expect(missingFields03(doc)).toEqual([expect.objectContaining({ path: 'ground.strata[1].unit_weight', section: 'Estrato 2: arena densa' })]);
  });

  it('un documento completo no tiene faltantes', () => {
    expect(paths(base as Doc)).toEqual([]);
  });

  it('wall.profile_spacing solo con pilotes secantes; wall.embedment.depth solo con «given»', () => {
    expect(paths(edited(['wall.profile_spacing', undefined]))).toEqual(['wall.profile_spacing']);
    expect(paths(edited(['wall.construction', 'diaphragm'], ['wall.profile_spacing', undefined], ['structure.catalog', undefined]))).toEqual([]);
    expect(paths(edited(['wall.embedment.depth', undefined]))).toEqual(['wall.embedment.depth']);
    expect(paths(edited(['wall.embedment', { method: 'none' }]))).toEqual([]);
    expect(paths(edited(['wall.embedment', undefined]))).toEqual([]);
  });

  it('γ_sat solo donde la napa cruza el estrato dentro de H', () => {
    expect(paths(edited(['ground.strata[1].unit_weight_sat', undefined]))).toEqual(['ground.strata[1].unit_weight_sat']);
    // El estrato 1 (0 a 4 m) queda sobre la napa (z_w = 5 m): no lo necesita.
    expect(paths(edited(['ground.strata[0].unit_weight_sat', undefined]))).toEqual([]);
    // Sin napa, o con la napa bajo H, ningún estrato lo necesita.
    expect(paths(edited(['ground.water', 'none'], ['ground.strata[1].unit_weight_sat', undefined]))).toEqual([]);
    expect(paths(edited(['ground.water.table_depth', 12], ['ground.water.excavation_depth', undefined], ['ground.strata[1].unit_weight_sat', undefined]))).toEqual([]);
  });

  it('el coeficiente K de la sobrecarga solo con q > 0', () => {
    expect(paths(edited(['ground.surcharge.coefficient', undefined]))).toEqual(['ground.surcharge.coefficient']);
    expect(paths(edited(['ground.surcharge', { pressure: 0 }]))).toEqual([]);
    expect(paths(edited(['ground.surcharge', {}]))).toEqual(['ground.surcharge.pressure']);
  });

  it('θ y s: la común si alguna fila no trae la suya', () => {
    expect(paths(edited(['anchors.inclination', undefined]))).toEqual(['anchors.inclination']);
    expect(paths(edited(['anchors.spacing', undefined]))).toEqual(['anchors.spacing']);
    // Con las tres filas propias no hace falta la común.
    expect(paths(edited(['anchors.inclination', undefined], ['anchors.rows[0].inclination', 10], ['anchors.rows[2].inclination', 12]))).toEqual([]);
  });

  it('el torón pide su SMTS; la barra no', () => {
    expect(paths(edited(['anchors.tendon.strand_smts', undefined]))).toEqual(['anchors.tendon.strand_smts']);
    expect(paths(edited(['anchors.tendon', { type: 'bar' }]))).toEqual([]);
    expect(paths(edited(['anchors.tendon', {}]))).toEqual(['anchors.tendon.type']);
  });

  it('q_u común salvo con by_stratum; el de una fila con su bulbo propio, si no queda by_stratum', () => {
    expect(paths(edited(['anchors.bond.ultimate_transfer', undefined]))).toEqual(['anchors.bond.ultimate_transfer']);
    expect(paths(edited(['anchors.bond.by_stratum', true], ['anchors.bond.ultimate_transfer', undefined]))).toEqual([]);
    expect(paths(edited(['anchors.bond.by_stratum', true], ['anchors.bond.ultimate_transfer', undefined], ['anchors.rows[1].bond', { by_stratum: false }]))).toEqual(['anchors.rows[1].bond.ultimate_transfer']);
  });

  it('cada fila pide su profundidad', () => {
    expect(paths(edited(['anchors.rows[1].depth', undefined]))).toEqual(['anchors.rows[1].depth']);
  });

  it('la sección y el fondo cuentan solo si están en el documento', () => {
    expect(paths(edited(['structure', undefined], ['basal', undefined]))).toEqual([]);
    expect(paths(edited(['structure', {}]))).toEqual(['structure.steel_yield', 'structure.allowable_ratio']);
    expect(paths(edited(['basal', {}]))).toEqual(['basal.method', 'basal.width', 'basal.condition']);
  });

  it('Nc solo con terzaghi y bjerrum_eide', () => {
    expect(paths(edited(['basal.method', 'terzaghi'], ['basal.length', undefined]))).toEqual(['basal.nc']);
    expect(paths(edited(['basal.method', 'bjerrum_eide'], ['basal.length', undefined]))).toEqual(['basal.nc']);
    expect(paths(edited())).toEqual([]);
  });

  it('c_u de los estratos que cruza el mecanismo de fondo (y no los demás)', () => {
    // das_chang con B = 12: B′ = 8,49 m bajo H = 10: cruza el estrato 2 (desde 4 m), no el 1 (de 0 a 4 m).
    expect(paths(edited(['ground.strata[1].undrained_strength', undefined]))).toEqual(['ground.strata[1].undrained_strength']);
    expect(paths(edited(['ground.strata[0].undrained_strength', undefined]))).toEqual([]);
    // Un estrato firme a 12 m limita el mecanismo a T = 2 m: el estrato 2 sigue cruzado.
    expect(paths(edited(['basal.firm_depth', 12], ['ground.strata[1].undrained_strength', undefined]))).toEqual(['ground.strata[1].undrained_strength']);
    // Sin fondo, c_u no se pide.
    expect(paths(edited(['basal', undefined], ['ground.strata[1].undrained_strength', undefined]))).toEqual([]);
  });

  it('un documento sin la forma esperada no lanza', () => {
    for (const d of [{}, { wall: 3, ground: 'x', anchors: [], basal: [] }, { ground: { strata: [null, 1] }, anchors: { rows: [3] } }] as Doc[]) {
      expect(() => missingFields03(d)).not.toThrow();
    }
  });

  it('todo campo que puede faltar tiene rótulo (ninguno sale con su ruta)', () => {
    const worst: Doc = {
      meta: {},
      wall: { height: 10, embedment: { method: 'given' }, construction: 'secant_pile' },
      ground: { strata: [{}, { top_depth: 5 }], water: { }, surcharge: { pressure: 5 } },
      anchors: { rows: [{ bond: { by_stratum: false } }, {}], tendon: { type: 'strand' }, bond: { by_stratum: true } },
      structure: {},
      basal: { method: 'terzaghi', width: 8 },
    };
    const list = missingFields03(worst);
    expect(list.length).toBeGreaterThan(20);
    for (const m of list) expect(m.label, m.path).not.toBe(m.path);
    expect(list.map((m) => m.path)).toEqual(expect.arrayContaining(['ground.strata[1].undrained_strength', 'ground.water.table_depth', 'ground.surcharge.coefficient', 'anchors.rows[0].bond.ultimate_transfer', 'basal.nc']));
  });

  it('la tabla 6 pide su suelo y su densidad; un catálogo propio pide cada dato de sus perfiles', () => {
    expect(paths(edited(['anchors.bond.ultimate_transfer', { table: 'fhwa_table_6' }]))).toEqual(['anchors.bond.ultimate_transfer.soil', 'anchors.bond.ultimate_transfer.density']);
    expect(paths(edited(['anchors.bond.ultimate_transfer', { table: 'fhwa_table_6', soil: 'sand', density: 'loose' }]))).toEqual([]);
    expect(missingFields03(edited(['structure.catalog', [{}]])).map((m) => [m.path, m.section])).toEqual([
      ['structure.catalog[0].id', 'Perfil 1'],
      ['structure.catalog[0].section_modulus', 'Perfil 1'],
      ['structure.catalog[0].depth', 'Perfil 1'],
      ['structure.catalog[0].flange_width', 'Perfil 1'],
    ]);
  });

  it('editor.missingFields es esta función', () => {
    expect(editor.missingFields(skeleton03())).toEqual(missingFields03(skeleton03()));
  });
});

describe('stepStates03: el resumen y el estado de cada paso', () => {
  const states = (doc: Doc, issues: { path: string; message: string }[] = [], drafts: string[] = []) => stepStates03(doc, issues, drafts);

  it('el documento completo: cada paso hecho, con un resumen corto', () => {
    const s = states(base as Doc);
    expect(Object.keys(s)).toEqual(['muro', 'suelo', 'agua', 'anclajes', 'seccion', 'fondo']);
    expect(s.muro).toEqual({ summary: 'Pilotes secantes · H 10 m', status: 'done', errorCount: 0 });
    expect(s.suelo).toEqual({ summary: '2 estratos · φ′ 30–34°', status: 'done', errorCount: 0 });
    expect(s.agua).toEqual({ summary: 'Napa a 5 m · q 10 kPa', status: 'done', errorCount: 0 });
    expect(s.anclajes).toEqual({ summary: '3 filas · θ 15–20°', status: 'done', errorCount: 0 });
    expect(s.seccion).toEqual({ summary: 'fy 345 MPa · r 0,55', status: 'done', errorCount: 0 });
    expect(s.fondo).toEqual({ summary: 'Das y Chang · temporal', status: 'done', errorCount: 0 });
  });

  it('los resúmenes del contrato: «3 estratos · …», «2 filas · θ 15°»', () => {
    const doc = edited(['anchors.rows', [{ depth: 2 }, { depth: 6 }]], ['ground.strata[2]', { top_depth: 6, unit_weight: 20, unit_weight_sat: 22, friction_angle: 36, undrained_strength: 40 }], ['ground.water.table_depth', 4]);
    const s = states(doc);
    expect(s.anclajes?.summary).toBe('2 filas · θ 15°');
    expect(s.suelo?.summary).toBe('3 estratos · φ′ 30–36°');
    expect(s.agua?.summary).toBe('Napa a 4 m · q 10 kPa');
  });

  it('con una sola fila y sin napa, los resúmenes no mienten', () => {
    const s = states(edited(['anchors.rows', [{ depth: 3 }]], ['ground.water', 'none'], ['ground.surcharge', undefined], ['ground.strata', [base.ground.strata[0]]], ['basal.method', 'terzaghi'], ['basal.length', undefined], ['basal.nc', 7], ['basal.condition', 'permanent']));
    expect(s.anclajes?.summary).toBe('1 fila · θ 15°');
    expect(s.suelo?.summary).toBe('1 estrato · φ′ 30°');
    expect(s.agua?.summary).toBe('Sin napa · sin sobrecarga');
    expect(s.fondo?.summary).toBe('Terzaghi · permanente');
  });

  it('el esqueleto: «Faltan N datos» en los obligatorios, y «Sin …» en los opcionales', () => {
    const s = states(skeleton03());
    expect(s.muro).toEqual({ summary: 'Faltan 2 datos', status: 'empty', errorCount: 0 });
    expect(s.suelo).toEqual({ summary: 'Faltan 2 datos', status: 'empty', errorCount: 0 });
    expect(s.agua).toEqual({ summary: 'Sin napa · sin sobrecarga', status: 'done', errorCount: 0 });
    expect(s.anclajes).toEqual({ summary: 'Faltan 10 datos', status: 'empty', errorCount: 0 });
    expect(s.seccion).toEqual({ summary: 'Sin sección', status: 'optional', errorCount: 0 });
    expect(s.fondo).toEqual({ summary: 'Sin revisión de fondo', status: 'optional', errorCount: 0 });
  });

  it('un dato que falta en la sección o el fondo, una vez agregados, cuenta en su paso', () => {
    const s = states(edited(['structure', {}], ['basal', {}]));
    expect(s.seccion).toEqual({ summary: 'Faltan 2 datos', status: 'empty', errorCount: 0 });
    expect(s.fondo).toEqual({ summary: 'Faltan 3 datos', status: 'empty', errorCount: 0 });
  });

  it('error › borrador › vacío o hecho; cada incidencia cuenta en el paso de su ruta y las sin paso no cuentan', () => {
    const issues = [
      { path: 'ground.strata[1].unit_weight', message: 'debe ser mayor que 0' },
      { path: 'ground.strata[0].friction_angle', message: 'x' },
      { path: 'anchors.rows[1].depth', message: 'y' },
      { path: '', message: 'z' },
      { path: 'wall.type', message: 'w' },
    ];
    const s = states(base as Doc, issues, ['ground.strata[1].unit_weight', 'ground.water.table_depth', 'anchors.rows[2].depth']);
    expect(s.suelo).toMatchObject({ status: 'error', errorCount: 2 });
    expect(s.anclajes).toMatchObject({ status: 'error', errorCount: 1 });
    expect(s.agua).toMatchObject({ status: 'draft', errorCount: 0 });
    expect(s.muro).toMatchObject({ status: 'done', errorCount: 0 });
  });

  it('todos los resúmenes caben en 40 caracteres y ninguno queda vacío ni lleva «_»', () => {
    for (const doc of [base as Doc, skeleton03(), edited(['structure', {}], ['basal', {}]), edited(['wall.construction', 'sheet_pile'])]) {
      for (const state of Object.values(states(doc))) {
        expect(state.summary.length).toBeGreaterThan(0);
        expect(state.summary.length).toBeLessThanOrEqual(40);
        expect(state.summary).not.toContain('_');
      }
    }
  });

  it('editor.stepStates es esta función', () => {
    expect(editor.stepStates(skeleton03(), [], [])).toEqual(stepStates03(skeleton03(), [], []));
  });
});
