// Lógica pura del diálogo «Revisar la estabilidad global» de la 0.3 (MB3-E9 E-6): hechos del documento, opciones, textos y vistas del resultado.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FS_TARGET_TEXT,
  bridgeInput,
  errorView,
  factsOf,
  initialForm,
  parseNumber,
  progressText,
  resultView,
  validateForm,
  type DialogForm,
} from './wallToSlope03.dialog';

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');
const FHWA = read('../../../../crates/ogs-wall/tests/data/mb3a_fhwa_ejemplo_1.ogw.json');
const TRES = read('../wall/anchored/fixtures/tres_filas_napa_basal.ogw.json');

const facts = (text: string) => factsOf(text)!;

describe('factsOf', () => {
  it('FHWA 0.3: sin empotramiento ni cortante dados, sin c_u; el slug sale de meta.id', () => {
    expect(facts(FHWA)).toEqual({ embedment: 0, givenShear: null, hasUndrained: false, slug: 'mb3a-fhwa-ejemplo-1' });
  });
  it('3 filas: empotramiento dado 3, cortante dado 150 y c_u en algún estrato', () => {
    expect(facts(TRES)).toEqual({ embedment: 3, givenShear: 150, hasUndrained: true, slug: 'mb3e-seam-3-filas-napa-basal' });
  });
  it('un texto que no es JSON o no es un objeto da null (el motor ya lo habría rechazado)', () => {
    expect(factsOf('no es json')).toBeNull();
    expect(factsOf('[]')).toBeNull();
  });
  it('sin meta.id el slug es «muro»; con acentos y espacios se limpia', () => {
    const doc = JSON.parse(FHWA) as { meta: { id: string } };
    doc.meta.id = 'Muro Ñandú  #2';
    expect(facts(JSON.stringify(doc)).slug).toBe('muro-nandu-2');
    delete (doc as Partial<typeof doc>).meta;
    expect(facts(JSON.stringify(doc)).slug).toBe('muro');
  });
});

describe('initialForm', () => {
  it('sin cortante dado: «requerido», FS objetivo 1,3, empotramiento del documento y resistencia drenada', () => {
    expect(initialForm(facts(FHWA))).toEqual({ embedment: '0', shear: 'required', fsTarget: FS_TARGET_TEXT, strength: 'drained' });
    expect(FS_TARGET_TEXT).toBe('1,3');
  });
  it('con cortante dado: «dado» y el empotramiento del documento con coma decimal', () => {
    expect(initialForm(facts(TRES))).toEqual({ embedment: '3', shear: 'given', fsTarget: '1,3', strength: 'drained' });
    const doc = JSON.parse(TRES) as { wall: { embedment: { depth: number } } };
    doc.wall.embedment.depth = 2.5;
    expect(initialForm(facts(JSON.stringify(doc))).embedment).toBe('2,5');
  });
});

describe('parseNumber', () => {
  it.each([
    ['1,3', 1.3],
    ['1.3', 1.3],
    [' 12 ', 12],
    ['0', 0],
    ['1e2', 100],
  ])('%s → %s', (text, value) => expect(parseNumber(text)).toBe(value));
  it.each(['', ' ', 'abc', '1,2,3', 'Infinity', 'NaN', '1 2', '--1'])('«%s» no es un número', (text) => expect(parseNumber(text)).toBeNull());
});

describe('validateForm', () => {
  const ok: DialogForm = { embedment: '3', shear: 'required', fsTarget: '1,3', strength: 'drained' };
  it('un formulario válido no tiene errores', () => expect(validateForm(ok, facts(TRES))).toEqual({}));
  it('empotramiento: número ≥ 0', () => {
    expect(validateForm({ ...ok, embedment: '' }, facts(TRES)).embedment).toBe('El empotramiento debe ser un número mayor o igual que 0 m.');
    expect(validateForm({ ...ok, embedment: '-1' }, facts(TRES)).embedment).toBe('El empotramiento debe ser un número mayor o igual que 0 m.');
    expect(validateForm({ ...ok, embedment: '0' }, facts(TRES))).toEqual({});
  });
  it('FS objetivo: solo se exige al calcular el requerido, y debe ser > 0', () => {
    expect(validateForm({ ...ok, fsTarget: '0' }, facts(TRES)).fsTarget).toBe('El FS objetivo debe ser un número mayor que 0.');
    expect(validateForm({ ...ok, fsTarget: 'x' }, facts(TRES)).fsTarget).toBeDefined();
    expect(validateForm({ ...ok, shear: 'given', fsTarget: 'x' }, facts(TRES))).toEqual({});
  });
  it('«dado» sin wall.shear_capacity no se puede; «no drenada» sin c_u tampoco', () => {
    expect(validateForm({ ...ok, shear: 'given' }, facts(FHWA)).shear).toBe('El documento no trae la capacidad de corte del muro: calcule el cortante requerido.');
    expect(validateForm({ ...ok, strength: 'undrained' }, facts(FHWA)).strength).toBe('Ningún estrato tiene resistencia no drenada.');
    expect(validateForm({ ...ok, strength: 'undrained' }, facts(TRES))).toEqual({});
  });
});

describe('bridgeInput: lo que el diálogo le pasa al puente', () => {
  const doc = (text: string) => JSON.parse(text) as Record<string, unknown>;
  it('«requerido»: el documento va sin wall.shear_capacity (si no, el talud llevaría la dada) y se pide el cálculo con el FS objetivo', () => {
    const input = bridgeInput(doc(TRES), { embedment: '2,5', shear: 'required', fsTarget: '1,5', strength: 'undrained' }, facts(TRES));
    expect((input.doc.wall as Record<string, unknown>).shear_capacity).toBeUndefined();
    expect((doc(TRES).wall as Record<string, unknown>).shear_capacity).toBe(150); // el original no se toca
    expect(input.options).toEqual({ embedment: 2.5, strength: 'undrained' });
    expect(input.required).toEqual({ fs_target: 1.5 });
  });
  it('«dado»: el documento tal cual, sin cálculo requerido', () => {
    const given = doc(TRES);
    const input = bridgeInput(given, { embedment: '3', shear: 'given', fsTarget: '1,3', strength: 'drained' }, facts(TRES));
    expect(input.doc).toBe(given);
    expect((input.doc.wall as Record<string, unknown>).shear_capacity).toBe(150);
    expect(input.options).toEqual({ embedment: 3, strength: 'drained' });
    expect(input.required).toBeNull();
  });
});

describe('progressText (contrato E-6)', () => {
  it('«evaluación N · fase 1/2 · F = … kN/m · FS = …» con coma decimal y dos decimales', () => {
    expect(progressText({ evaluation: 3, phase: 1, shear: 130.46875, fs: 1.30084 })).toBe('evaluación 3 · fase 1/2 · F = 130,47 kN/m · FS = 1,30');
    expect(progressText({ evaluation: 11, phase: 2, shear: 0, fs: 0.9 })).toBe('evaluación 11 · fase 2/2 · F = 0 kN/m · FS = 0,90');
  });
});

describe('resultView', () => {
  const base = { notes: ['Una nota del puente.'], slope: { format: 'opengeoslide' } };
  const required = (over: Record<string, unknown>) => ({
    status: 'ok',
    shear: 130.46875,
    fs: 1.3008,
    lo: 129.6875,
    hi: 130.46875,
    tol: 1,
    evaluations: 11,
    evaluations_by_phase: { phase1: 10, phase2: 1 },
    trace: [],
    methods: ['bishop', 'spencer', 'morgenstern_price'],
    not_converged: [],
    seconds: 12.34,
    seconds_by_phase: { phase1: 10, phase2: 2.34 },
    ...over,
  });

  it('ok: cortante requerido, FS, evaluaciones por fase y tiempo; ofrece abrir con el nombre <slug>-estabilidad-global.ogs.json', () => {
    const v = resultView({ ...base, shear: { value: 130.46875, source: 'required' }, required_shear: required({}) } as never, 'mi-muro');
    expect(v.kind).toBe('ok');
    expect(v.rows).toEqual([
      ['Cortante requerido', '130,47 kN/m'],
      ['FS con ese cortante', '1,30'],
      ['Evaluaciones', '11 (fase 1: 10 · fase 2: 1)'],
      ['Tiempo', '12,3 s'],
    ]);
    expect(v.notes).toEqual(['Una nota del puente.']);
    expect(v.open).toEqual({ text: JSON.stringify({ format: 'opengeoslide' }), fileName: 'mi-muro-estabilidad-global.ogs.json' });
  });
  it('already_met: cortante 0 y se puede abrir', () => {
    const v = resultView({ ...base, shear: { value: 0, source: 'required' }, required_shear: required({ status: 'already_met', shear: 0, evaluations: 1, evaluations_by_phase: { phase1: 1, phase2: 0 } }) } as never, 'm');
    expect(v.kind).toBe('already_met');
    expect(v.rows[0]).toEqual(['Cortante requerido', '0 kN/m']);
    expect(v.open).not.toBeNull();
  });
  it('unreachable: el FS máximo, sin abrir el talud', () => {
    const v = resultView({ slope: null, notes: ['Ningún cortante basta…'], shear: null, required_shear: required({ status: 'unreachable', shear: null, fs: 0.8512 }) } as never, 'm');
    expect(v.kind).toBe('unreachable');
    expect(v.rows[0]).toEqual(['FS máximo', '0,85']);
    expect(v.open).toBeNull();
  });
  it('los métodos que no convergieron se informan con su nombre', () => {
    const v = resultView({ ...base, shear: { value: 5, source: 'required' }, required_shear: required({ not_converged: [{ method: 'morgenstern_price', status: 'no_convergence' }] }) } as never, 'm');
    expect(v.rows.at(-1)).toEqual(['No convergieron', 'Morgenstern-Price']);
  });
  it('las notas del puente salen sin el código de aviso («bond_in_weak_stratum: …»), con mayúscula inicial', () => {
    const v = resultView({ ...base, notes: ['bond_in_weak_stratum: el bulbo del anclaje A1 pasa 1.50 m por estratos sin adherencia permitida', 'Otra.'], shear: { value: 5, source: 'required' }, required_shear: required({}) } as never, 'm');
    expect(v.notes).toEqual(['El bulbo del anclaje A1 pasa 1.50 m por estratos sin adherencia permitida', 'Otra.']);
  });
  it('dado: sin cálculo requerido, el cortante dado y se puede abrir', () => {
    const v = resultView({ ...base, shear: { value: 150, source: 'given' }, required_shear: null } as never, 'm');
    expect(v.kind).toBe('given');
    expect(v.rows).toEqual([['Cortante dado', '150 kN/m']]);
    expect(v.open).not.toBeNull();
  });
});

describe('errorView', () => {
  const named = (name: string, message: string): Error => Object.assign(new Error(message), { name });
  it('ModelError con ruta de campo: el texto y el «Ir al campo»', () => {
    expect(errorView(named('ModelError', 'ground.strata[0].top_depth: el primer estrato empieza en 0'))).toEqual({
      message: 'ground.strata[0].top_depth: el primer estrato empieza en 0',
      path: 'ground.strata[0].top_depth',
    });
  });
  it('BridgeError con ruta del documento: «Ir al campo»; con una opción del puente (embedment) no', () => {
    expect(errorView(named('BridgeError', 'wall.shear_capacity: falta; calcule el cortante requerido')).path).toBe('wall.shear_capacity');
    expect(errorView(named('BridgeError', 'embedment: debe ser un número finito ≥ 0')).path).toBeNull();
    expect(errorView(named('BridgeError', 'ogs analyze: ningún método convergió: bishop failed')).path).toBeNull();
  });
  it('cualquier otro error: texto propio y el mensaje', () => {
    expect(errorView(new Error('boom'))).toEqual({ message: 'No se pudo calcular: boom', path: null });
    expect(errorView('x')).toEqual({ message: 'No se pudo calcular: x', path: null });
  });
});
