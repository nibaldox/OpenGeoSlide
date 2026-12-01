import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from '../examples';
import { setAt, type Doc } from '../form';
import { skeletonOf, validateDocument } from '../form02';
import { wallKind, type WallKind } from '../types';
import { fit, num, oneLine, SUMMARY_MAX_CHARS } from './summaries';
import { wallStepStates } from './stepStates';
import { wallSteps } from './steps';

const parse = (file: string): Doc => {
  const example = WALL_EXAMPLES.find((e) => e.file === file);
  if (!example) throw new Error(`no hay ejemplo ${file}`);
  return JSON.parse(example.text) as Doc;
};

const drop = (doc: Doc, path: string): Doc => setAt(doc, path, undefined);

/** Resúmenes de los siete ejemplos, paso a paso (la tabla que fija el texto de cada resumen). */
const TABLE: Record<string, Array<[label: string, status: string, summary: string]>> = {
  fhwa_ejemplo_1: [
    ['Terreno', 'done', 'φ′ 33° / 39° · q 11 kPa'],
    ['Muro y documento', 'done', 'H 10 m · b 0,6 m · L 100 m'],
    ['Anclajes', 'done', '2 filas · θ 15° · s 2,5 m'],
    ['Pilas', 'done', 'Integrado · f y 345 MPa'],
    ['Optimización', 'done', 's 2–3,6 m · θ 10–30°'],
  ],
  sintetico_s1: [
    ['Terreno', 'done', 'φ′ 32° / 36° · q 10 kPa'],
    ['Muro y documento', 'done', 'H 8 m · b 0,6 m · L 100 m'],
    ['Anclajes', 'done', '2 filas · θ 15° · s 2,4 m'],
    ['Pilas', 'done', 'Integrado · f y 345 MPa'],
    ['Optimización', 'done', 's 2–3,6 m · θ 10–30°'],
  ],
  craig_ejemplo_6_4: [
    ['Geometría', 'done', 'vástago 5 m · B 3 m'],
    ['Relleno y cimentación', 'done', 'φ′ 36° / 36° · recubrimiento 0 m'],
    ['Agua y sobrecarga', 'done', 'Sobrecarga q 10 kPa'],
    ['Interfaz y pasivo', 'done', 'δₐ/φ′ 0,75 · Dₚ 0 m'],
    ['Sismo', 'optional', 'Sin sismo'],
    ['Teorías', 'done', 'Rankine'],
  ],
  sintetico_s2_muro: [
    ['Geometría', 'done', 'vástago 3,6 m · B 2,8 m · con llave'],
    ['Relleno y cimentación', 'done', 'φ′ 34° / 30° · recubrimiento 0,5 m'],
    ['Agua y sobrecarga', 'optional', 'Sin sobrecarga'],
    ['Interfaz y pasivo', 'done', 'δₐ/φ′ 0,67 · Dₚ 0,9 m'],
    ['Sismo', 'done', 'kₕ 0–0,7 · kᵥ 0,05 · 2 métodos'],
    ['Teorías', 'done', 'Rankine y Coulomb'],
  ],
  kramer_ejemplo_11_1: [
    ['Muro y documento', 'done', 'H 5 m'],
    ['Terreno', 'done', 'γ 17,27 kN/m³ · φ′ 34°'],
    ['Interfaz', 'done', 'δ 17° · φ′ 34°'],
    ['Sismo', 'done', 'kₕ 0,15 · kᵥ 0,075 · 2 métodos'],
  ],
  das_tablestaca: [
    ['Muro y documento', 'done', 'Altura retenida 5 m'],
    ['Suelo', 'done', 'γ 15,9 / γₛₐₜ 19,33 kN/m³ · φ′ 32°'],
    ['Agua', 'done', 'Nivel a 2 m · γ w 9,81 kN/m³'],
    ['Diseño', 'done', 'FSₚ 1,0 · ficha sin aumento'],
  ],
  sintetico_s3_tablestaca: [
    ['Muro y documento', 'done', 'Altura retenida 4,5 m'],
    ['Suelo', 'done', 'γ 17 / γₛₐₜ 19,5 kN/m³ · φ′ 34°'],
    ['Agua', 'done', 'Nivel a 1,5 m · γ w 9,81 kN/m³'],
    ['Diseño', 'done', 'FSₚ 1,0 · ficha sin aumento'],
  ],
};

describe('el signo menos de los resúmenes (MB-E26.5)', () => {
  it('un k_v negativo se resume con el signo menos tipográfico (U+2212), no con el guion', () => {
    const doc = setAt(parse('sintetico_s2_muro'), 'seismic.kv', -0.05);
    const summary = wallStepStates('cantilever_retaining', doc, validateDocument(doc)).sismo.summary;
    expect(summary).toBe('kₕ 0–0,7 · kᵥ −0,05 · 2 métodos');
    expect(summary).not.toContain('-');
    const kramer = setAt(parse('kramer_ejemplo_11_1'), 'seismic.kv', -0.075);
    expect(wallStepStates('earth_thrust', kramer, validateDocument(kramer)).sismo.summary).toBe('kₕ 0,15 · kᵥ −0,075 · 2 métodos');
  });

  it('num escribe el signo menos tipográfico y no cambia lo positivo', () => {
    expect(num(-0.05)).toBe('−0,05');
    expect(num(-1234.5)).toBe('−1.234,5');
    expect(num(0.05)).toBe('0,05');
    expect(num(-0)).toBe('0');
  });
});

describe('resúmenes de los siete ejemplos (tabla)', () => {
  it.each(Object.keys(TABLE))('%s: un estado y un resumen por paso, con el texto previsto', (file) => {
    const doc = parse(file);
    const kind = wallKind(doc) as WallKind;
    const states = wallStepStates(kind, doc, validateDocument(doc));
    const rows = wallSteps(kind).map((s) => [s.label, states[s.id]?.status, states[s.id]?.summary] as const);
    expect(rows).toEqual(TABLE[file]);
  });

  it('todos los ejemplos cubren todos los pasos de su tipo, sin errores (validateDocument no da incidencias)', () => {
    expect(Object.keys(TABLE).sort()).toEqual(WALL_EXAMPLES.map((e) => e.file).sort());
    for (const example of WALL_EXAMPLES) {
      expect(validateDocument(parse(example.file)), example.file).toEqual([]);
      const kind = wallKind(parse(example.file)) as WallKind;
      expect(TABLE[example.file]?.length, example.file).toBe(wallSteps(kind).length);
    }
  });
});

describe('forma de los resúmenes', () => {
  const cases: Array<[string, Doc]> = [
    ...WALL_EXAMPLES.map((e): [string, Doc] => [e.file, parse(e.file)]),
    ...(['soldier_pile_lagging', 'cantilever_retaining', 'earth_thrust', 'cantilever_sheet_pile'] as WallKind[]).map(
      (kind): [string, Doc] => [`esqueleto ${kind}`, skeletonOf(kind)],
    ),
  ];

  it.each(cases)('%s: cada resumen es de una línea, no vacío, ≤ 40 caracteres, con coma decimal y sin punto decimal', (_name, doc) => {
    const kind = wallKind(doc) as WallKind;
    const states = wallStepStates(kind, doc, validateDocument(doc));
    for (const step of wallSteps(kind)) {
      const { summary } = states[step.id] as { summary: string };
      expect(summary.trim(), step.label).not.toBe('');
      expect(summary.length, `${step.label}: «${summary}»`).toBeLessThanOrEqual(SUMMARY_MAX_CHARS);
      expect(summary, step.label).not.toMatch(/\n/);
      expect(summary, step.label).not.toMatch(/\d\.\d{1,2}(?!\d)/); // 0.5 sería un punto decimal
    }
  });

  it('los miles llevan punto y los decimales se redondean a dos', () => {
    const doc = setAt(parse('das_tablestaca'), 'wall.retained_height', 1234.567891);
    const states = wallStepStates('cantilever_sheet_pile', doc, []);
    expect(states.muro?.summary).toBe('Altura retenida 1.234,57 m');
  });

  it('un texto que no cabe en 40 caracteres se recorta con «…» en la última palabra que entra', () => {
    const long = 'una descripción de paso que sobrepasa con holgura los cuarenta caracteres permitidos';
    const text = fit(long);
    expect(text.length).toBeLessThanOrEqual(SUMMARY_MAX_CHARS);
    expect(text.endsWith('…')).toBe(true);
    expect(long.startsWith(text.slice(0, -1))).toBe(true);
    expect(fit('corto', long)).toBe('corto');
    expect(oneLine('  dos\nlíneas  ')).toBe('dos líneas');
    expect(oneLine('   ')).toBe('—');
  });
});

describe('textos del diseño y del recubrimiento', () => {
  it('el aumento de la ficha: «sin aumento» con 0, y en porcentaje sin decimales si es entero', () => {
    const doc = (fs: number, increase: number) =>
      setAt(setAt(parse('das_tablestaca'), 'design.passive_factor_of_safety', fs), 'design.embedment_increase', increase);
    expect(wallStepStates('cantilever_sheet_pile', doc(1.5, 0.2), []).diseno?.summary).toBe('FSₚ 1,5 · ficha + 20 %');
    expect(wallStepStates('cantilever_sheet_pile', doc(1, 0.125), []).diseno?.summary).toBe('FSₚ 1,0 · ficha + 12,5 %');
    expect(wallStepStates('cantilever_sheet_pile', doc(2, 0), []).diseno?.summary).toBe('FSₚ 2,0 · ficha sin aumento');
  });

  it('el FS_p sin escribir (1 por omisión) se muestra con un decimal', () => {
    const doc = drop(drop(parse('das_tablestaca'), 'design.passive_factor_of_safety'), 'design.embedment_increase');
    expect(wallStepStates('cantilever_sheet_pile', doc, []).diseno?.summary).toBe('FSₚ 1,0 · ficha sin aumento');
  });

  it('«recubrimiento» si cabe; si no, la forma abreviada «recubrim.» (no hay símbolo D_f en el formulario)', () => {
    const fits = wallStepStates('cantilever_retaining', parse('craig_ejemplo_6_4'), []);
    expect(fits.relleno?.summary).toBe('φ′ 36° / 36° · recubrimiento 0 m');
    const long = setAt(setAt(setAt(parse('craig_ejemplo_6_4'), 'ground.backfill.friction_angle', 36.25), 'ground.foundation.friction_angle', 36.25), 'ground.front_cover', 0.25);
    const short = wallStepStates('cantilever_retaining', long, []);
    expect(short.relleno?.summary).toBe('φ′ 36,25° / 36,25° · recubrim. 0,25 m');
    expect(short.relleno?.summary.length).toBeLessThanOrEqual(SUMMARY_MAX_CHARS);
  });
});

describe('estados del talud: error › borrador › vacío u opcional › hecho', () => {
  it('un paso con una incidencia está en error, con su número, y conserva su resumen', () => {
    const doc = setAt(parse('fhwa_ejemplo_1'), 'anchors.rows[0].depth', 0);
    const states = wallStepStates('soldier_pile_lagging', doc, validateDocument(doc));
    expect(states.anclajes).toEqual({ summary: '2 filas · θ 15° · s 2,5 m', status: 'error', errorCount: 1 });
    expect(states.terreno?.status).toBe('done');
  });

  it('el error gana al borrador, y un borrador gana a «hecho» y a «opcional»', () => {
    const doc = setAt(parse('fhwa_ejemplo_1'), 'anchors.rows[0].depth', 0);
    const states = wallStepStates('soldier_pile_lagging', doc, validateDocument(doc), ['anchors.rows[0].depth', 'pile.catalog[0].depth', 'optimization.spacing.from']);
    expect(states.anclajes?.status).toBe('error');
    expect(states.pilas?.status).toBe('draft');
    expect(states.terreno?.status).toBe('done');
  });

  it('un borrador gana a «hecho» y también a «opcional»', () => {
    const done = wallStepStates('cantilever_retaining', parse('craig_ejemplo_6_4'), [], ['stability.passive.depth']);
    expect(done.interfaz?.status).toBe('draft');
    const optional = wallStepStates('cantilever_retaining', drop(parse('craig_ejemplo_6_4'), 'ground.surcharge'), [], ['ground.surcharge']);
    expect(optional.agua).toEqual({ summary: 'Sin sobrecarga', status: 'draft', errorCount: 0 });
  });

  it('un paso obligatorio con campos sin rellenar está en «empty» y dice cuántos faltan', () => {
    const doc = drop(parse('fhwa_ejemplo_1'), 'ground.below_subgrade.cohesion');
    const states = wallStepStates('soldier_pile_lagging', doc, validateDocument(doc));
    expect(states.terreno).toEqual({ summary: 'Falta 1 dato', status: 'empty', errorCount: 0 });
  });

  it('un paso opcional con datos a medias está en «empty»', () => {
    const doc = drop(parse('fhwa_ejemplo_1'), 'optimization.spacing.step');
    const states = wallStepStates('soldier_pile_lagging', doc, []);
    expect(states.optimizacion).toEqual({ summary: 'Falta 1 dato', status: 'empty', errorCount: 0 });
    const off = wallStepStates('soldier_pile_lagging', drop(parse('fhwa_ejemplo_1'), 'optimization'), []);
    expect(off.optimizacion).toEqual({ summary: 'Sin barrido', status: 'optional', errorCount: 0 });
  });

  it('el torón pide su carga de rotura SMTS; la barra, no', () => {
    const strand = wallStepStates('soldier_pile_lagging', drop(parse('fhwa_ejemplo_1'), 'anchors.tendon.strand_smts'), []);
    expect(strand.anclajes).toEqual({ summary: 'Falta 1 dato', status: 'empty', errorCount: 0 });
    const bar = wallStepStates(
      'soldier_pile_lagging',
      setAt(drop(parse('fhwa_ejemplo_1'), 'anchors.tendon.strand_smts'), 'anchors.tendon', { type: 'bar' }),
      [],
    );
    expect(bar.anclajes?.status).toBe('done');
  });

  it('el sismo del voladizo sin k_h está en «empty» con tres datos que faltan', () => {
    const doc = setAt(parse('craig_ejemplo_6_4'), 'seismic', { kv: 0, methods: ['mononobe_okabe'] });
    const states = wallStepStates('cantilever_retaining', doc, validateDocument(doc));
    expect(states.sismo).toEqual({ summary: 'Faltan 3 datos', status: 'empty', errorCount: 0 });
  });

  it('en el empuje sísmico el sismo es obligatorio: sin bloque, «empty» con sus tres datos que faltan (MB-E23)', () => {
    const states = wallStepStates('earth_thrust', drop(parse('kramer_ejemplo_11_1'), 'seismic'), []);
    expect(states.sismo).toEqual({ summary: 'Faltan 3 datos', status: 'empty', errorCount: 0 });
  });

  it('una llave sin offset deja «Geometría» con un dato que falta, aunque el motor no lo diga', () => {
    const doc = drop(parse('sintetico_s2_muro'), 'wall.key.offset');
    const states = wallStepStates('cantilever_retaining', doc, validateDocument(doc));
    expect(states.geometria).toEqual({ summary: 'Falta 1 dato', status: 'empty', errorCount: 0 });
  });

  it('un solo dato que falta dice «Falta 1 dato» en el paso y en el chip; dos o más, «Faltan N datos» (MB-E23 gramática)', () => {
    const one = setAt(parse('craig_ejemplo_6_4'), 'stability.theories', []);
    expect(wallStepStates('cantilever_retaining', one, []).teorias.summary).toBe('Falta 1 dato');
    const two = drop(drop(parse('craig_ejemplo_6_4'), 'wall.stem.height'), 'wall.stem.thickness');
    expect(wallStepStates('cantilever_retaining', two, []).geometria.summary).toBe('Faltan 2 datos');
  });

  it('sin teorías: «empty» con «Falta 1 dato» (la teoría es obligatoria, MB-E23), también con la incidencia del motor (MB-E26.4: ausencia no es error)', () => {
    const doc = setAt(parse('craig_ejemplo_6_4'), 'stability.theories', []);
    expect(wallStepStates('cantilever_retaining', doc, []).teorias).toEqual({ summary: 'Falta 1 dato', status: 'empty', errorCount: 0 });
    expect(validateDocument(doc).map((i) => i.path)).toEqual(['stability.theories']);
    expect(wallStepStates('cantilever_retaining', doc, validateDocument(doc)).teorias).toEqual({ summary: 'Falta 1 dato', status: 'empty', errorCount: 0 });
    // Un valor inválido (dos veces la misma teoría) sí es un error.
    const bad = setAt(parse('craig_ejemplo_6_4'), 'stability.theories', ['rankine', 'rankine']);
    expect(wallStepStates('cantilever_retaining', bad, validateDocument(bad)).teorias.status).toBe('error');
  });

  it('la tablestaca con nivel freático pide γ_sat (su ausencia no es un error); sin agua, el paso «Agua» es opcional con «Sin agua»', () => {
    const level = drop(parse('das_tablestaca'), 'ground.soil.unit_weight_sat');
    const states = wallStepStates('cantilever_sheet_pile', level, validateDocument(level));
    expect(validateDocument(level).map((i) => i.path)).toEqual(['ground.soil.unit_weight_sat']);
    expect(states.suelo).toEqual({ summary: 'Falta 1 dato', status: 'empty', errorCount: 0 });
    expect(wallStepStates('cantilever_sheet_pile', level, []).suelo).toEqual({
      summary: 'Falta 1 dato',
      status: 'empty',
      errorCount: 0,
    });
    const dry = setAt(parse('das_tablestaca'), 'ground.water', 'none');
    expect(wallStepStates('cantilever_sheet_pile', dry, []).agua).toEqual({ summary: 'Sin agua', status: 'optional', errorCount: 0 });
  });

  it('un documento vacío de cada tipo: obligatorios en «empty», opcionales en «optional»; con valores por omisión, «done»', () => {
    // El esqueleto trae el diseño sin datos, salvo lo que el contrato da por omisión: el diseño de la tablestaca (FS_p 1,
    // incremento 0) y el barrido sísmico inicial del empuje sísmico ya están completos.
    const complete: Record<string, string> = { 'cantilever_sheet_pile diseno': 'done', 'earth_thrust sismo': 'done' };
    for (const kind of ['soldier_pile_lagging', 'cantilever_retaining', 'earth_thrust', 'cantilever_sheet_pile'] as WallKind[]) {
      const doc = skeletonOf(kind);
      const states = wallStepStates(kind, doc, validateDocument(doc));
      for (const step of wallSteps(kind)) {
        // Con una incidencia del esqueleto (p. ej. torón sin SMTS, que validateLocal ya marca), el paso está en «error».
        const hasIssue = (states[step.id]?.errorCount ?? 0) > 0;
        const expected = complete[`${kind} ${step.id}`] ?? (hasIssue ? 'error' : step.optional ? 'optional' : 'empty');
        expect(states[step.id]?.status, `${kind} ${step.label}`).toBe(expected);
      }
    }
  });

  it('las incidencias y los borradores sin paso no se muestran bajo ningún paso', () => {
    const doc = parse('craig_ejemplo_6_4');
    const states = wallStepStates('cantilever_retaining', doc, [{ path: 'format', message: 'x' }], ['units']);
    expect(Object.values(states).every((s) => s.status !== 'error' && s.status !== 'draft')).toBe(true);
  });

});
