// Formulario de materiales de la v0.10 (briefs/10_CONTRATOS_AG.md F10.2, F10.3, F10.5, F10.10 y E20b §1; pista WEB-mat): fuente de la presión de
// poros (una sola por material), Hu, B̄, «su peso genera exceso» y la envolvente R del desembalse. Lógica pura: del modelo al formulario y de vuelta,
// los rangos, las exclusiones (cada combinación inválida es imposible de armar o da su error) y las razones de bloqueo de cada control.
import { describe, expect, it } from 'vitest';
import type { JointSpec, Material, Point } from '../../engine/types';
import {
  evaluateMaterialCard,
  formForModel,
  materialFormsEqual,
  materialFromForm,
  materialToForm,
  materialsEqual,
  switchMaterialModel,
  type MaterialForm,
} from './forms';
import {
  NO_WATER_V10,
  V10_TEXT,
  bbarBlockedReason,
  bbarFillBlockedReason,
  drawdownBlockedReason,
  drawdownExcludesReason,
  gridSource,
  huBlockedReason,
  lineSource,
  parsePressureSource,
  pressureSourceOf,
  pressureSourceOptions,
  setDrawdownOn,
  setPressureSource,
  waterV10Context,
  type WaterV10Context,
} from './waterV10Form';
import { addJointBlockedReason, anisotropyBlockedReason } from './forms';
import type { ModelDoc } from '../types';

const MC: Material = { id: 'm', name: 'Arcilla', model: 'mohr_coulomb', unit_weight: 19, unit_weight_sat: null, cohesion: 10, friction_angle: 28, ru: null };
const UNDRAINED: Material = { id: 'm', name: 'Arcilla', model: 'undrained', unit_weight: 18, unit_weight_sat: null, ru: null, undrained_strength: 60 };
const HB: Material = { id: 'm', name: 'Roca', model: 'hoek_brown', unit_weight: 26, unit_weight_sat: null, ru: null, ucs: 60000, gsi: 55, mi: 12, disturbance: 0.7 };
const ANISOTROPY: Point[] = [[-90, 1], [90, 1]];
const JOINT: JointSpec = { dip: 70, dip_direction: 'left', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30 } };

const CTX_LINES: WaterV10Context = { lineIds: ['nivel_alto', 'nivel_bajo'], gridIds: ['g1'], hasDefaultLine: true, rapidDrawdown: null };
const RAPID = (method: 'duncan_3_stage' | 'usace_2_stage' | 'bbar'): WaterV10Context => ({ lineIds: [], gridIds: [], hasDefaultLine: true, rapidDrawdown: method });

const ctx = { otherIds: [], editing: null } as const;
const outcome = (form: MaterialForm, editing: Material | null = null) => materialFromForm(form, { otherIds: [], editing });
const errorsOf = (form: MaterialForm): Record<string, string> => {
  const r = outcome(form);
  return r.ok ? {} : r.errors;
};
const valueOf = (form: MaterialForm, editing: Material | null = null): Material => {
  const r = outcome(form, editing);
  if (!r.ok) throw new Error(`el formulario no es válido: ${JSON.stringify(r.errors)}`);
  return r.value;
};
const form = (m: Material = MC, patch: Partial<MaterialForm> = {}): MaterialForm => ({ ...materialToForm(m), ...patch });

describe('fuente de la presión: la deducida y la elegida (F10.2.1)', () => {
  it('un material sin campos v0.10 y sin ru usa la línea por defecto; con ru, ru', () => {
    expect(pressureSourceOf(form())).toBe('default');
    expect(pressureSourceOf(form({ ...MC, ru: 0.2 }))).toBe('ru');
  });

  it('piezometric y pore_grid entran al formulario y salen igual; `dry` es una palabra, no un id', () => {
    expect(pressureSourceOf(form({ ...MC, piezometric: 'nivel_alto' }))).toBe('line:nivel_alto');
    expect(pressureSourceOf(form({ ...MC, piezometric: 'dry' }))).toBe('dry');
    expect(pressureSourceOf(form({ ...MC, pore_grid: 'g1' }))).toBe('grid:g1');
    expect(valueOf(form({ ...MC, piezometric: 'nivel_alto' })).piezometric).toBe('nivel_alto');
    expect(valueOf(form({ ...MC, piezometric: 'dry' })).piezometric).toBe('dry');
    expect(valueOf(form({ ...MC, pore_grid: 'g1' })).pore_grid).toBe('g1');
    expect(parsePressureSource(lineSource('a:b'))).toEqual({ kind: 'line', id: 'a:b' });
    expect(parsePressureSource(gridSource('g'))).toEqual({ kind: 'grid', id: 'g' });
  });

  it('un material sin campos de la v0.10 da el formulario y el material de siempre (sin claves nuevas)', () => {
    const f = materialToForm(MC);
    for (const k of ['pressureSource', 'hu', 'bbar', 'bbar_fill', 'drawdownOn', 'drawdown_c_r', 'drawdown_phi_r']) expect(k in f, k).toBe(false);
    const v = valueOf(f);
    for (const k of ['piezometric', 'pore_grid', 'hu', 'bbar', 'bbar_fill', 'drawdown']) expect(k in v, k).toBe(false);
  });

  it('elegir una fuente vacía lo que la fuente nueva no admite: ru solo con ru, Hu solo con una línea', () => {
    const base = form({ ...MC, ru: 0.2 });
    const toLine = setPressureSource(base, lineSource('nivel_alto'));
    expect(toLine.ru).toBe('');
    expect(pressureSourceOf(toLine)).toBe('line:nivel_alto');
    const withHu = form({ ...MC, piezometric: 'nivel_alto', hu: 0.8 });
    expect(withHu.hu).toBe('0,8');
    expect(setPressureSource(withHu, 'dry').hu).toBe('');
    expect(setPressureSource(withHu, gridSource('g1')).hu).toBe('');
    expect(setPressureSource(withHu, 'ru').hu).toBe('');
    expect(setPressureSource(withHu, 'default').hu).toBe('0,8'); // la línea por defecto también es una línea
    expect(setPressureSource(withHu, lineSource('nivel_bajo')).hu).toBe('0,8');
  });

  it('elegir `ru` sin escribirlo es un borrador: falta el valor (no se inventa)', () => {
    const f = setPressureSource(form(), 'ru');
    expect(pressureSourceOf(f)).toBe('ru');
    expect(errorsOf(f).ru).toContain('desde 0 hasta menos de 1');
    const ok = valueOf({ ...f, ru: '0,3' });
    expect(ok.ru).toBe(0.3);
    expect('piezometric' in ok).toBe(false);
  });

  it('volver a la línea por defecto quita piezometric y pore_grid del material', () => {
    const f = setPressureSource(form({ ...MC, piezometric: 'nivel_alto' }), 'default');
    expect(pressureSourceOf(f)).toBe('default');
    const v = valueOf(f);
    expect('piezometric' in v).toBe(false);
    expect('pore_grid' in v).toBe(false);
  });

  it('con una fuente que no es ru, un ru escrito es un error (F10.2.2: piezometric con ru, pore_grid con ru)', () => {
    expect(errorsOf({ ...form(), pressureSource: 'line:nivel_alto', ru: '0,2' }).ru).toBe("el material tiene piezometric y ru: un material usa una sola fuente de presión");
    expect(errorsOf({ ...form(), pressureSource: 'grid:g1', ru: '0,2' }).ru).toBe("el material tiene pore_grid y ru: un material usa una sola fuente de presión");
    expect(errorsOf({ ...form(), pressureSource: 'dry', ru: '0,2' }).ru).toBe("el material tiene piezometric y ru: un material usa una sola fuente de presión");
  });

  it('una fuente con id vacío (la opción deshabilitada) no es un valor', () => {
    expect(errorsOf({ ...form(), pressureSource: 'line:' }).pressureSource).toBeDefined();
    expect(errorsOf({ ...form(), pressureSource: 'grid:' }).pressureSource).toBeDefined();
  });
});

describe('opciones del selector de fuente (F10.10)', () => {
  const values = (f: MaterialForm, c: WaterV10Context) => pressureSourceOptions(f, c).map((o) => [o.value, o.disabled]);

  it('con ids, una opción por línea y por grilla, en el orden: defecto, líneas, seco, grillas, ru', () => {
    expect(values(form(), CTX_LINES)).toEqual([
      ['default', false],
      ['line:nivel_alto', false],
      ['line:nivel_bajo', false],
      ['dry', false],
      ['grid:g1', false],
      ['ru', false],
    ]);
    expect(pressureSourceOptions(form(), CTX_LINES)[1]!.label).toBe('Línea «nivel_alto»');
  });

  it('sin ninguna línea o grilla, esa opción queda deshabilitada con su motivo', () => {
    const opts = pressureSourceOptions(form(), NO_WATER_V10);
    expect(opts.map((o) => [o.value, o.disabled])).toEqual([['default', false], ['line:', true], ['dry', false], ['grid:', true], ['ru', false]]);
    expect(opts.find((o) => o.value === 'line:')!.reason).toBe(V10_TEXT.noLines);
    expect(opts.find((o) => o.value === 'grid:')!.reason).toBe(V10_TEXT.noGrids);
  });

  it('el id de un archivo que el modelo no tiene sigue visible, deshabilitado no: se puede cambiar', () => {
    const opts = pressureSourceOptions(form({ ...MC, piezometric: 'fantasma' }), CTX_LINES);
    const ghost = opts.find((o) => o.value === 'line:fantasma')!;
    expect(ghost.label).toContain('fantasma');
    expect(ghost.label).toContain('no existe');
  });

  it('con desembalse rápido solo quedan la línea por defecto y «seco»', () => {
    const rapid: WaterV10Context = { ...CTX_LINES, rapidDrawdown: 'duncan_3_stage' };
    expect(values(form(), rapid)).toEqual([['default', false], ['line:nivel_alto', true], ['line:nivel_bajo', true], ['dry', false], ['grid:g1', true], ['ru', true]]);
    expect(pressureSourceOptions(form(), rapid)[1]!.reason).toBe(V10_TEXT.rapidOnlyDefault);
  });

  it('con envolvente R solo queda la línea por defecto', () => {
    const f = { ...form(), drawdownOn: true };
    const opts = pressureSourceOptions(f, { ...CTX_LINES, rapidDrawdown: 'duncan_3_stage' });
    expect(opts.filter((o) => !o.disabled).map((o) => o.value)).toEqual(['default']);
    expect(opts.find((o) => o.value === 'dry')!.reason).toBe(V10_TEXT.drawdownOnlyDefault);
  });
});

describe('Hu (F10.3)', () => {
  it('número en [0, 1] o «auto»; vacío es ausente', () => {
    const line = (hu: string): MaterialForm => ({ ...form(), hu });
    expect(valueOf(line('0,8')).hu).toBe(0.8);
    expect(valueOf(line('0')).hu).toBe(0);
    expect(valueOf(line('1')).hu).toBe(1);
    expect(valueOf(line('auto')).hu).toBe('auto');
    expect(valueOf(line(' Auto ')).hu).toBe('auto');
    expect('hu' in valueOf(line(''))).toBe(false);
    expect(errorsOf(line('1,2')).hu).toBe('Hu: debe estar entre 0 y 1, o escribir «auto»');
    expect(errorsOf(line('-0,1')).hu).toBe('Hu: debe estar entre 0 y 1, o escribir «auto»');
    expect(errorsOf(line('abc')).hu).toBe('Hu: debe estar entre 0 y 1, o escribir «auto»');
  });

  it('Hu = 1 (neutro) se conserva tal cual: abrir y guardar no lo quita', () => {
    const m: Material = { ...MC, hu: 1 };
    expect(valueOf(materialToForm(m), m).hu).toBe(1);
  });

  it('solo con una línea: con ru, seco o grilla es error, y en un no drenado también (F10.3)', () => {
    expect(errorsOf({ ...form(), hu: '0,5', pressureSource: 'ru', ru: '0,1' }).hu).toBe('Hu solo se usa con una línea piezométrica (no con ru, seco ni una grilla)');
    expect(errorsOf({ ...form(), hu: '0,5', pressureSource: 'dry' }).hu).toBe('Hu solo se usa con una línea piezométrica (no con ru, seco ni una grilla)');
    expect(errorsOf({ ...form(), hu: '0,5', pressureSource: 'grid:g1' }).hu).toBe('Hu solo se usa con una línea piezométrica (no con ru, seco ni una grilla)');
    expect(errorsOf({ ...form(UNDRAINED), hu: '0,5' }).hu).toBe(V10_TEXT.huUndrained);
    expect(valueOf({ ...form(), hu: '0,5', pressureSource: 'line:nivel_alto' }).hu).toBe(0.5);
  });

  it('razones de bloqueo del control', () => {
    expect(huBlockedReason(form(), CTX_LINES)).toBeNull();
    expect(huBlockedReason(form({ ...MC, piezometric: 'nivel_alto' }), CTX_LINES)).toBeNull();
    expect(huBlockedReason(form({ ...MC, piezometric: 'dry' }), CTX_LINES)).toBe(V10_TEXT.huOnlyLine);
    expect(huBlockedReason(form({ ...MC, pore_grid: 'g1' }), CTX_LINES)).toBe(V10_TEXT.huOnlyLine);
    expect(huBlockedReason(form({ ...MC, ru: 0.1 }), CTX_LINES)).toBe(V10_TEXT.huOnlyLine);
    expect(huBlockedReason(form(UNDRAINED), CTX_LINES)).toBe(V10_TEXT.huUndrained);
    // La línea por defecto elegida pero inexistente: Hu no tiene a qué aplicarse.
    expect(huBlockedReason(form(), { ...CTX_LINES, hasDefaultLine: false })).toBe(V10_TEXT.huNoLine);
    expect(huBlockedReason(form({ ...MC, piezometric: 'nivel_alto' }), { ...CTX_LINES, hasDefaultLine: false })).toBeNull();
  });
});

describe('B̄ y «su peso genera exceso» (F10.5)', () => {
  it('bbar en [0, 1]; vacío es ausente; 0 es neutro y se conserva', () => {
    expect(valueOf({ ...form(), bbar: '0,6' }).bbar).toBe(0.6);
    expect(valueOf({ ...form(), bbar: '0' }).bbar).toBe(0);
    expect(valueOf({ ...form(), bbar: '1' }).bbar).toBe(1);
    expect('bbar' in valueOf({ ...form(), bbar: '' })).toBe(false);
    expect(errorsOf({ ...form(), bbar: '1,5' }).bbar).toBe('B̄: debe estar entre 0 y 1');
    expect(errorsOf({ ...form(), bbar: '-1' }).bbar).toBe('B̄: debe estar entre 0 y 1');
    expect(errorsOf({ ...form(), bbar: 'x' }).bbar).toContain('escriba un número');
  });

  it('bbar en un material no drenado es error (solo motor, pero el formulario no deja armarlo)', () => {
    expect(errorsOf({ ...form(UNDRAINED), bbar: '0,5' }).bbar).toBe(V10_TEXT.bbarUndrained);
    expect(bbarBlockedReason(form(UNDRAINED), CTX_LINES)).toBe(V10_TEXT.bbarUndrained);
    expect(bbarBlockedReason(form(), CTX_LINES)).toBeNull();
  });

  it('bbar_fill: la casilla marcada es `true`; desmarcada, ausente; un `false` que ya traía el material se conserva', () => {
    expect(valueOf({ ...form(), bbar_fill: true }).bbar_fill).toBe(true);
    expect('bbar_fill' in valueOf({ ...form(), bbar_fill: false })).toBe(false);
    const withFalse: Material = { ...MC, bbar_fill: false };
    expect(materialToForm(withFalse).bbar_fill).toBe(false);
    expect(valueOf(materialToForm(withFalse), withFalse).bbar_fill).toBe(false);
    expect('bbar_fill' in valueOf({ ...materialToForm(withFalse), bbar_fill: false }, MC)).toBe(false);
  });

  it('con desembalse rápido: bbar_fill es incompatible; bbar solo con el método «bbar» (E20b §1)', () => {
    expect(bbarFillBlockedReason(form(), CTX_LINES)).toBeNull();
    for (const m of ['duncan_3_stage', 'usace_2_stage', 'bbar'] as const) expect(bbarFillBlockedReason(form(), RAPID(m)), m).toBe(V10_TEXT.fillRapid);
    expect(bbarBlockedReason(form(), RAPID('bbar'))).toBeNull();
    expect(bbarBlockedReason(form(), RAPID('duncan_3_stage'))).toBe(V10_TEXT.bbarDrawdownStages);
    expect(bbarBlockedReason(form(), RAPID('usace_2_stage'))).toBe(V10_TEXT.bbarDrawdownStages);
    expect(bbarBlockedReason(form({ ...MC, piezometric: 'dry' }), RAPID('bbar'))).toBe(V10_TEXT.bbarDry);
  });
});

describe('envolvente R del desembalse (E20b §1, E20c §2-3)', () => {
  const on = (patch: Partial<MaterialForm> = {}): MaterialForm => ({ ...form(), drawdownOn: true, drawdown_c_r: '1200', drawdown_phi_r: '16', ...patch });

  it('la envolvente entra al formulario y sale igual', () => {
    const m: Material = { ...MC, drawdown: { c_r: 1200, phi_r: 16 } };
    const f = materialToForm(m);
    expect(f).toMatchObject({ drawdownOn: true, drawdown_c_r: '1200', drawdown_phi_r: '16' });
    expect(valueOf(f).drawdown).toEqual({ c_r: 1200, phi_r: 16 });
    expect(materialsEqual(m, valueOf(f))).toBe(true);
  });

  it('c_r ≥ 0 y 0 ≤ phi_r < 90, con los textos del motor', () => {
    expect(valueOf(on({ drawdown_c_r: '0', drawdown_phi_r: '0' })).drawdown).toEqual({ c_r: 0, phi_r: 0 });
    expect(valueOf(on({ drawdown_phi_r: '89,9' })).drawdown).toEqual({ c_r: 1200, phi_r: 89.9 });
    expect(errorsOf(on({ drawdown_c_r: '-1' })).drawdown_c_r).toBe('Cohesión de la envolvente R, c_R: debe ser igual o mayor que 0');
    expect(errorsOf(on({ drawdown_phi_r: '90' })).drawdown_phi_r).toBe('Ángulo de fricción de la envolvente R, φ_R: debe ser igual o mayor que 0 y menor que 90');
    expect(errorsOf(on({ drawdown_phi_r: '-1' })).drawdown_phi_r).toContain('menor que 90');
    expect(errorsOf(on({ drawdown_c_r: '' })).drawdown_c_r).toContain('falta el valor');
    expect(errorsOf(on({ drawdown_phi_r: '' })).drawdown_phi_r).toContain('falta el valor');
  });

  it('al activarla los dos valores quedan vacíos (un dato de ensayo no se inventa): es un borrador', () => {
    const f = setDrawdownOn(form(), true);
    expect(f).toMatchObject({ drawdownOn: true, drawdown_c_r: '', drawdown_phi_r: '' });
    expect(Object.keys(errorsOf(f)).sort()).toEqual(['drawdown_c_r', 'drawdown_phi_r']);
    const card = evaluateMaterialCard(f, MC, ctx);
    expect(card.pending).toBe(true);
    expect(card.commit).toBeNull();
    const off = setDrawdownOn(on(), false);
    expect('drawdown' in valueOf(off)).toBe(false);
  });

  it('solo en Mohr-Coulomb: en otro modelo la envolvente no pasa al material', () => {
    expect('drawdown' in valueOf({ ...form(UNDRAINED), drawdownOn: true, drawdown_c_r: '1', drawdown_phi_r: '1' })).toBe(false);
    expect('drawdown' in valueOf({ ...form(HB), drawdownOn: true, drawdown_c_r: '1', drawdown_phi_r: '1' })).toBe(false);
  });

  it('exclusiones: con drawdown no van ru, grilla, línea propia, seco, hu, juntas ni anisotropía', () => {
    expect(errorsOf(on({ pressureSource: 'ru', ru: '0,1' })).drawdown).toBe(V10_TEXT.drawdownSource);
    expect(errorsOf(on({ pressureSource: 'grid:g1' })).drawdown).toBe(V10_TEXT.drawdownSource);
    expect(errorsOf(on({ pressureSource: 'line:nivel_alto' })).drawdown).toBe(V10_TEXT.drawdownSource);
    expect(errorsOf(on({ pressureSource: 'dry' })).drawdown).toBe(V10_TEXT.drawdownSource);
    expect(errorsOf(on({ hu: '0,5' })).drawdown).toBe(V10_TEXT.drawdownHu);
    expect(errorsOf(on({ joints: [form({ ...MC, joints: [JOINT] }).joints![0]!] })).drawdown).toContain('juntas');
    expect(errorsOf(on({ anisotropyOn: true, anisotropyRows: [{ x: '-90', y: '1' }, { x: '90', y: '1' }] })).drawdown).toContain('anisotropía');
    expect(Object.keys(errorsOf(on()))).toEqual([]);
  });

  it('razones de bloqueo: sin desembalse, método bbar, fuente, hu, bbar, juntas o anisotropía', () => {
    expect(drawdownBlockedReason(form(), CTX_LINES)).toBe(V10_TEXT.drawdownNoAnalysis);
    expect(drawdownBlockedReason(form(), RAPID('bbar'))).toBe(V10_TEXT.drawdownBbarMethod);
    expect(drawdownBlockedReason(form(), RAPID('duncan_3_stage'))).toBeNull();
    expect(drawdownBlockedReason(form(), RAPID('usace_2_stage'))).toBeNull();
    expect(drawdownBlockedReason(form({ ...MC, piezometric: 'dry' }), RAPID('duncan_3_stage'))).toBe(V10_TEXT.drawdownSource);
    expect(drawdownBlockedReason(form({ ...MC, ru: 0.1 }), RAPID('duncan_3_stage'))).toBe(V10_TEXT.drawdownSource);
    expect(drawdownBlockedReason({ ...form(), hu: '0,5' }, RAPID('duncan_3_stage'))).toBe(V10_TEXT.drawdownHu);
    expect(drawdownBlockedReason({ ...form(), bbar: '0,5' }, RAPID('duncan_3_stage'))).toBe(V10_TEXT.drawdownBbar);
    expect(drawdownBlockedReason(form({ ...MC, joints: [JOINT] }), RAPID('duncan_3_stage'))).toBe(V10_TEXT.drawdownJointsAnisotropy);
    expect(drawdownBlockedReason(form({ ...MC, anisotropy: ANISOTROPY }), RAPID('duncan_3_stage'))).toBe(V10_TEXT.drawdownJointsAnisotropy);
  });

  it('con la envolvente puesta, agregar juntas y activar la anisotropía quedan bloqueados (E20c §2)', () => {
    const f = on();
    expect(drawdownExcludesReason(f, 'joints')).toBe(V10_TEXT.drawdownJoints);
    expect(drawdownExcludesReason(f, 'anisotropy')).toBe(V10_TEXT.drawdownAnisotropy);
    expect(drawdownExcludesReason(form(), 'joints')).toBeNull();
    expect(addJointBlockedReason(f)).toBe(V10_TEXT.drawdownJoints);
    expect(anisotropyBlockedReason(f)).toBe(V10_TEXT.drawdownAnisotropy);
    expect(addJointBlockedReason(form())).toBeNull();
    expect(anisotropyBlockedReason(form())).toBeNull();
  });
});

describe('el contexto de agua que lee el panel', () => {
  const doc = (water: ModelDoc['water'], rapid?: ModelDoc['analysis']['rapid_drawdown']): Pick<ModelDoc, 'water' | 'analysis'> => ({
    water,
    analysis: { methods: ['bishop'], ...(rapid ? { rapid_drawdown: rapid } : {}) },
  });

  it('ids de líneas y grillas, línea por defecto y método del desembalse', () => {
    expect(waterV10Context(doc(undefined))).toEqual(NO_WATER_V10);
    expect(
      waterV10Context(
        doc(
          { piezometric_line: [[0, 1], [1, 1]], piezometrics: [{ id: 'a', line: [[0, 0], [1, 0]] }], pore_grids: [{ id: 'g', quantity: 'total_head', interpolation: 'tin', points: [[0, 0, 1], [1, 0, 1], [0, 1, 1]] }] },
          { method: 'usace_2_stage', piezometric_line_before: [[0, 2], [1, 2]] },
        ),
      ),
    ).toEqual({ lineIds: ['a'], gridIds: ['g'], hasDefaultLine: true, rapidDrawdown: 'usace_2_stage' });
    expect(waterV10Context(doc({ piezometrics: null, pore_grids: null, piezometric_line: null })).hasDefaultLine).toBe(false);
  });
});

describe('cambio de modelo y borradores', () => {
  it('switchMaterialModel conserva la fuente, Hu, B̄ y el relleno; la envolvente R solo vive en Mohr-Coulomb', () => {
    const m: Material = { ...MC, piezometric: 'nivel_alto', hu: 'auto', bbar: 0.4, bbar_fill: true, drawdown: { c_r: 5, phi_r: 5 } };
    const hb = switchMaterialModel(m, 'hoek_brown');
    expect(hb).toMatchObject({ piezometric: 'nivel_alto', hu: 'auto', bbar: 0.4, bbar_fill: true });
    expect('drawdown' in hb).toBe(false);
    const un = switchMaterialModel(m, 'undrained');
    expect(un).toMatchObject({ piezometric: 'nivel_alto', bbar_fill: true });
    expect('hu' in un).toBe(false); // un material no drenado no admite Hu ni B̄ (F10.3, F10.5)
    expect('bbar' in un).toBe(false);
    expect('drawdown' in un).toBe(false);
    const grid = switchMaterialModel({ ...MC, pore_grid: 'g1' }, 'barton_bandis');
    expect(grid.pore_grid).toBe('g1');
  });

  it('formForModel (el borrador de la tarjeta) vacía lo que el modelo nuevo no admite', () => {
    const f: MaterialForm = { ...form(), hu: '0,5', bbar: '0,2', drawdownOn: true, drawdown_c_r: '1', drawdown_phi_r: '1' };
    const un = formForModel(f, 'undrained');
    expect(un.hu).toBe('');
    expect(un.bbar).toBe('');
    expect(un.drawdownOn).toBe(false);
    const hb = formForModel(f, 'hoek_brown');
    expect(hb.hu).toBe('0,5');
    expect(hb.drawdownOn).toBe(false);
  });

  it('materialsEqual y materialFormsEqual ven cada campo nuevo (sin esto un cambio no se confirma ni se deshace)', () => {
    const variants: Partial<Material>[] = [{ piezometric: 'a' }, { pore_grid: 'g' }, { hu: 0.5 }, { hu: 'auto' }, { bbar: 0.3 }, { bbar_fill: true }, { drawdown: { c_r: 1, phi_r: 2 } }];
    for (const v of variants) {
      expect(materialsEqual(MC, { ...MC, ...v }), JSON.stringify(v)).toBe(false);
      expect(materialFormsEqual(materialToForm(MC), materialToForm({ ...MC, ...v })), JSON.stringify(v)).toBe(false);
    }
    expect(materialsEqual({ ...MC, hu: null, bbar: null, piezometric: null, drawdown: null }, MC)).toBe(true);
    expect(materialsEqual({ ...MC, drawdown: { c_r: 1, phi_r: 2 } }, { ...MC, drawdown: { phi_r: 2, c_r: 1 } })).toBe(true);
  });

  it('una tarjeta cuyo cambio solo es de la v0.10 es un comando, y confirmar sin cambios no lo es', () => {
    const f = { ...form(), pressureSource: 'line:nivel_alto' };
    const card = evaluateMaterialCard(f, MC, ctx);
    expect(card.commit).toMatchObject({ piezometric: 'nivel_alto' });
    expect(evaluateMaterialCard(materialToForm({ ...MC, piezometric: 'nivel_alto' }), { ...MC, piezometric: 'nivel_alto' }, ctx).commit).toBeNull();
  });
});
