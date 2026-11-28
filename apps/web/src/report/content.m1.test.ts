// Informe con las capacidades de M1 (F8.2 a F8.6, F8.10): tablas de materiales, juntas, moduladora, residual, estado de resistencia, parámetros por método
// y avisos, con el informe armado a mano (`m1Fixtures`). Un modelo sin campos v0.8 no cambia (identidad con la v0.6.0).
import { describe, expect, it } from 'vitest';
import { describeWarning } from '../engine/warnings';
import { hoekBrownFixture, shansepFixture } from './f3bFixtures';
import { buildReportContent, type ReportBlock, type ReportSection } from './content';
import { m1Fixture } from './m1Fixtures';
import {
  ANISOTROPY_REPORT_NOTE,
  BARTON_BANDIS_REPORT_NOTE,
  JOINTS_REPORT_NOTE,
  RESIDUAL_REPORT_NOTE,
  RESIDUAL_STATE_NOTE,
  SHEAR_NORMAL_REPORT_NOTE,
  hasNewLoopLaws,
  jointStrengthText,
  loopPassesLabel,
  m1MethodParameterRows,
} from './m1Content';

type Table = Extract<ReportBlock, { kind: 'table' }>;
const section = (id: ReportSection['id'], input = m1Fixture().input): ReportSection => buildReportContent(input).sections.find((s) => s.id === id)!;
const tables = (s: ReportSection): Table[] => s.blocks.filter((b): b is Table => b.kind === 'table');
const table = (s: ReportSection, title: string): Table => tables(s).find((t) => t.title === title)!;
const paragraphs = (s: ReportSection): string[] => s.blocks.flatMap((b) => (b.kind === 'paragraph' ? [b.text] : []));

describe('informe: materiales de M1', () => {
  const materials = section('materials');

  it('Barton-Bandis: φr, JRC y JCS, con su nota', () => {
    const t = table(materials, 'Materiales Barton-Bandis');
    expect(t.header).toEqual(['Id', 'φr (°)', 'JRC', 'JCS (kPa)']);
    expect(t.rows).toEqual([['estrato', '28', '8', '50000']]);
    expect(paragraphs(materials)).toContain(BARTON_BANDIS_REPORT_NOTE);
  });

  it('curva τ–σ′n: una tabla por material, con la coma decimal', () => {
    const t = table(materials, 'Curva τ–σ′n del material arcilla');
    expect(t.header).toEqual(['σ′n (kPa)', 'τ (kPa)']);
    expect(t.rows).toEqual([['0', '0'], ['1', '1,4'], ['10', '8,8334'], ['100', '55,735'], ['1000', '351,66']]);
    expect(paragraphs(materials)).toContain(SHEAR_NORMAL_REPORT_NOTE);
  });

  it('moduladora como tabla, con el marco del deslizamiento en el título y el signo en la nota', () => {
    const t = table(materials, 'Moduladora de la resistencia del material lutita (α en el marco del deslizamiento)');
    expect(t.header).toEqual(['α (°)', 'f']);
    expect(t.rows).toEqual([['-90', '1'], ['10', '1'], ['25', '0,6'], ['45', '0,6'], ['60', '1'], ['90', '1']]);
    const note = paragraphs(materials).find((x) => x === ANISOTROPY_REPORT_NOTE)!;
    expect(note).toContain('positiva donde la base baja en el sentido del deslizamiento');
    expect(note).toContain('no se refleja');
    expect(note).toContain('SLOPE/W');
  });

  it('residual: pico y residual de cada material Mohr-Coulomb que lo trae', () => {
    const t = table(materials, 'Resistencia residual');
    expect(t.header).toEqual(['Id', 'c pico (kPa)', 'c residual (kPa)', 'φ pico (°)', 'φ residual (°)']);
    expect(t.rows).toEqual([['resid', '20', '5', '30', '22']]);
    expect(paragraphs(materials)).toContain(RESIDUAL_REPORT_NOTE);
  });

  it('juntas: material, familia, buzamiento, sentido, A, B, ley y parámetros', () => {
    const t = table(materials, 'Juntas');
    expect(t.header).toEqual(['Material', 'Familia', 'Buzamiento (°)', 'Buza hacia', 'A (°)', 'B (°)', 'Ley', 'Parámetros de la ley']);
    expect(t.rows).toEqual([
      ['roca', '1', '35', 'Derecha', '10', '20', 'Barton-Bandis', 'φr = 26°; JRC = 6; JCS = 40000 kPa'],
      ['roca', '2', '55', 'Izquierda', '5', '15', 'Curva τ–σ′n', 'curva τ–σ′n (kPa): (0; 0) (50; 30) (500; 260)'],
      ['roca', '3', '70', 'Izquierda', '5', '5', 'Mohr-Coulomb', 'c = 0 kPa; φ = 30°; residual c = 0 kPa, φ = 24°'],
      ['macizo', '1', '30', 'Izquierda', '10', '20', 'Mohr-Coulomb', 'c = 0 kPa; φ = 28°'],
    ]);
    const note = paragraphs(materials).find((x) => x === JOINTS_REPORT_NOTE)!;
    // Las dos convenciones de ángulo y las reglas de F8.5 y F8.8.
    expect(note).toContain('marco del modelo');
    expect(note).toContain('menor');
    expect(note).toContain('escalón');
    expect(note).toContain('ley de la roca');
  });

  it('la tabla principal conserva sus columnas y rotula el modelo de cada material', () => {
    const main = tables(materials)[0]!;
    expect(main.header).toEqual(['Id', 'Nombre', 'Modelo', 'γ (kN/m³)', 'γsat (kN/m³)', 'c (kPa)', 'φ (°)', 'ru']);
    expect(main.rows.map((r) => [r[0], r[2]])).toEqual([
      ['estrato', 'Barton-Bandis'],
      ['arcilla', 'Curva τ–σ′n'],
      ['resid', 'Mohr-Coulomb'],
      ['lutita', 'No drenado (Su)'],
      ['roca', 'Mohr-Coulomb'],
      ['macizo', 'Hoek-Brown'],
    ]);
  });

  it('en imperial, los esfuerzos van en psf', () => {
    const { input } = m1Fixture();
    const imperial = { ...input, model: { ...input.model, units: 'imperial' } };
    const m = section('materials', imperial);
    expect(table(m, 'Materiales Barton-Bandis').header[3]).toBe('JCS (psf)');
    expect(table(m, 'Curva τ–σ′n del material arcilla').header).toEqual(['σ′n (psf)', 'τ (psf)']);
    expect(table(m, 'Juntas').rows[0]![7]).toBe('φr = 26°; JRC = 6; JCS = 40000 psf');
  });
});

describe('informe: estado de resistencia', () => {
  it('el encabezado del análisis lo dice y, con residual, agrega la nota de F8.6', () => {
    const model = section('model');
    const kv = model.blocks.find((b) => b.kind === 'kv') as Extract<ReportBlock, { kind: 'kv' }>;
    expect(kv.rows).toContainEqual(['Estado de resistencia', 'Residual']);
    expect(paragraphs(model)).toContain(RESIDUAL_STATE_NOTE);
    expect(RESIDUAL_STATE_NOTE).toContain('JRC = 0');
    expect(RESIDUAL_STATE_NOTE).toMatch(/conservan su resistencia de pico/);
  });

  it('con «peak» dice Pico y no agrega la nota; sin el campo, no hay fila', () => {
    const { input } = m1Fixture();
    const peak = section('model', { ...input, model: { ...input.model, analysis: { ...input.model.analysis, strength_state: 'peak' } } });
    const kv = peak.blocks.find((b) => b.kind === 'kv') as Extract<ReportBlock, { kind: 'kv' }>;
    expect(kv.rows).toContainEqual(['Estado de resistencia', 'Pico']);
    expect(paragraphs(peak)).not.toContain(RESIDUAL_STATE_NOTE);
    const none = section('model', { ...input, model: { ...input.model, analysis: { ...input.model.analysis, strength_state: undefined } } });
    const kv2 = none.blocks.find((b) => b.kind === 'kv') as Extract<ReportBlock, { kind: 'kv' }>;
    expect(kv2.rows.map((r) => r[0])).not.toContain('Estado de resistencia');
  });
});

describe('informe: parámetros por método y avisos de F8.10', () => {
  const results = section('results');
  const params = table(results, 'Parámetros por método');

  it('las pasadas se rotulan del lazo no lineal y se informan las dovelas gobernadas por una junta y la moduladora', () => {
    expect(params.rows).toEqual([
      ['Bishop simplificado', 'Pasadas del lazo de resistencia no lineal', '9'],
      ['Bishop simplificado', 'Dovelas con la base gobernada por una junta', '2 de 6 (familias 1, 3)'],
      ['Bishop simplificado', 'Factor de la moduladora (mínimo a máximo)', '0,600 a 0,600 en 1 dovela'],
      ['Spencer', 'Pasadas del lazo de resistencia no lineal', '10'],
      ['Spencer', 'Dovelas con la base gobernada por una junta', '2 de 6 (familias 1, 3)'],
      ['Spencer', 'Factor de la moduladora (mínimo a máximo)', '0,600 a 0,600 en 1 dovela'],
    ]);
  });

  it('los avisos nuevos de F8.10 salen en «Avisos y notas» con su texto y su severidad', () => {
    const warnings = section('warnings');
    const list = warnings.blocks.find((b) => b.kind === 'list') as Extract<ReportBlock, { kind: 'list' }>;
    const tension = describeWarning('nonlinear_tension');
    const extrapolated = describeWarning('shear_normal_extrapolated');
    expect(list.items).toContainEqual({ severity: 'nota', label: 'Bishop simplificado', text: tension.text });
    expect(list.items).toContainEqual({ severity: 'nota', label: 'Spencer', text: extrapolated.text });
    expect(list.items.filter((i) => i.text === tension.text)).toHaveLength(2);
  });

  it('`nonlinear_not_converged` sale como aviso', () => {
    const { input } = m1Fixture();
    const bad = { ...input, results: input.results.map((r) => ({ ...r, warnings: ['nonlinear_not_converged'] })) };
    const list = section('warnings', bad).blocks.find((b) => b.kind === 'list') as Extract<ReportBlock, { kind: 'list' }>;
    expect(list.items.every((i) => i.severity === 'aviso')).toBe(true);
    expect(list.items[0]!.text).toBe(describeWarning('nonlinear_not_converged').text);
  });

  it('la moduladora de SHANSEP (`factor`) también cuenta, y las dovelas de Hoek-Brown solas siguen con el rótulo de siempre', () => {
    const r = m1Fixture().report.results[0]!;
    const sh = { ...r, strength: { slices: [{ index: 0, law: 'shansep' as const, vertical_stress: 10, ocr: 1.2, factor: 0.8 }, { index: 1, law: 'shansep' as const, vertical_stress: 12, ocr: 1.1, factor: 1.25 }] } };
    expect(m1MethodParameterRows('X', sh as never)).toEqual([['X', 'Factor de la moduladora (mínimo a máximo)', '0,800 a 1,250 en 2 dovelas']]);
    const hb = hoekBrownFixture().report.results[0]!;
    expect(hasNewLoopLaws(hb)).toBe(false);
    expect(loopPassesLabel(hb)).toBe('Pasadas del lazo de Hoek-Brown');
    expect(m1MethodParameterRows('X', hb)).toEqual([]);
    expect(loopPassesLabel(r)).toBe('Pasadas del lazo de resistencia no lineal');
  });
});

describe('informe: un modelo sin campos v0.8 no cambia (identidad con la v0.6.0)', () => {
  it('Hoek-Brown y SHANSEP no traen ninguno de los bloques, filas ni notas de M1', () => {
    for (const { input } of [hoekBrownFixture(), shansepFixture()]) {
      const text = JSON.stringify(buildReportContent(input));
      for (const needle of ['Estado de resistencia', 'Juntas', 'Moduladora', 'Resistencia residual', 'Barton-Bandis', 'Curva τ–σ′n', 'gobernada por una junta', 'lazo de resistencia no lineal']) {
        expect(text, needle).not.toContain(needle);
      }
    }
    expect(JSON.stringify(buildReportContent(hoekBrownFixture().input))).toContain('Pasadas del lazo de Hoek-Brown');
  });

  it('el texto de los parámetros de una junta cubre las tres leyes', () => {
    expect(jointStrengthText({ model: 'shear_normal', strength_curve: Array.from({ length: 8 }, (_, i) => [i, i * 2] as [number, number]) }, 'kPa')).toBe(
      'curva τ–σ′n (kPa): (0; 0) (1; 2) (2; 4) … (7; 14) (8 puntos)',
    );
  });
});
