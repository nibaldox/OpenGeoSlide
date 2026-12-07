// WEB-integ · tarea 4 (F10.9): el objetivo `{"water": "piezometric_shift", "piezometric": "<id>"}` de una variable aleatoria, en la validación local.
//
// La tabla es de paridad con el motor (`crates/ogs-core/src/prob/validate.rs`): un caso por regla, con el veredicto y el mensaje exacto del primer error.
//  1. siempre: el editor da el veredicto del motor y, si rechaza, su PRIMER error lleva el texto del motor;
//  2. siempre: el texto fijo de cada mensaje existe en `validate.rs`;
//  3. con OGS_BIN: el binario real da el mismo veredicto y el mismo mensaje. Un caso válido SE ANALIZA (código 0): el motor ya no tiene stubs (W1a integrada) y
//     un `not yet implemented` o cualquier otro fallo que no sea el rechazo del modelo es un fallo de la prueba, no un «aceptó».
//       OGS_BIN=<ogs> npx vitest run src/editor/state/probabilistic.namedLine.ag.test.ts
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Point, ProbVariable } from '../../engine/types';
import type { ModelDoc } from '../types';
import { validateProbabilistic } from './probabilistic';
import { openOgsJson } from '../../io/ogsJson';
import { validateLocal } from './validateLocal';

const OGS_BIN = process.env.OGS_BIN;
const haveEngine = OGS_BIN !== undefined && existsSync(OGS_BIN);
const ENGINE_SOURCE = readFileSync(fileURLToPath(new URL('../../../../../crates/ogs-core/src/prob/validate.rs', import.meta.url)), 'utf8');

const AFTER: Point[] = [[20, 24], [70, 24]];
const ALTO = { id: 'alto', line: [[20, 28], [70, 28]] as Point[] };
const BAJO = { id: 'bajo', line: [[20, 22], [70, 22]] as Point[] };

const variable = (id: string, target: unknown): ProbVariable => ({ id, target, dist: 'uniform', min: -1, max: 1 }) as unknown as ProbVariable;

/** Talud de ACADS 1(a) v0.10 con la línea por defecto, dos líneas con nombre y un bloque probabilístico con `variables`. */
function doc(variables: ProbVariable[], edit: (d: ModelDoc) => void = () => {}): ModelDoc {
  const d: ModelDoc = {
    format: 'opengeoslide',
    version: '0.10',
    meta: { id: 'f109', title: 'F10.9' },
    units: 'SI',
    materials: [{ id: 'm', name: 'Material', model: 'mohr_coulomb', unit_weight: 20, cohesion: 12, friction_angle: 30 }],
    regions: [{ material: 'm', polygon: [[20, 20], [20, 25], [30, 25], [50, 35], [70, 35], [70, 20]] }],
    water: { unit_weight: 9.81, piezometric_line: AFTER, piezometrics: [ALTO, BAJO] },
    slope: { direction: 'auto' },
    analysis: {
      methods: ['bishop'],
      slices: 30,
      surface: { type: 'circle', xc: 26.17, yc: 59.59, r: 34.8 },
      probabilistic: { variables, reliability: { method: 'monte_carlo', samples: 20, seed: 1 } },
    },
  };
  edit(d);
  return d;
}

interface Case {
  name: string;
  doc: ModelDoc;
  verdict: 'accept' | 'reject';
  message?: string;
  /** Ruta del campo del primer error (lo que el panel muestra junto al selector). */
  path?: string;
}

const VB = '/analysis/probabilistic/variables/0';
const WATER = { water: 'piezometric_shift' };
const ALLOWED = 'unit_weight, cohesion, friction_angle, ru, undrained_strength, strength_gradient, ucs, gsi, mi, disturbance';

export const CASES: Case[] = [
  { name: 'línea con nombre que existe', doc: doc([variable('napa', { ...WATER, piezometric: 'alto' })]), verdict: 'accept' },
  { name: 'sin `piezometric`: la línea por defecto, como en la v0.9', doc: doc([variable('napa', WATER)]), verdict: 'accept' },
  { name: '`piezometric: null` es la línea por defecto', doc: doc([variable('napa', { ...WATER, piezometric: null })]), verdict: 'accept' },
  { name: 'una con nombre y otra por defecto no chocan', doc: doc([variable('a', { ...WATER, piezometric: 'alto' }), variable('b', WATER)]), verdict: 'accept' },
  { name: 'dos líneas con nombre distintas no chocan', doc: doc([variable('a', { ...WATER, piezometric: 'alto' }), variable('b', { ...WATER, piezometric: 'bajo' })]), verdict: 'accept' },
  { name: 'línea con nombre sin línea por defecto', doc: doc([variable('napa', { ...WATER, piezometric: 'alto' })], (d) => delete d.water!.piezometric_line), verdict: 'accept' },
  {
    name: 'la línea con nombre no existe',
    doc: doc([variable('napa', { ...WATER, piezometric: 'nope' })]),
    verdict: 'reject',
    message: "la variable 'napa': la piezométrica 'nope' no existe en water.piezometrics",
    path: `${VB}/target/piezometric`,
  },
  {
    name: 'no hay water.piezometrics',
    doc: doc([variable('napa', { ...WATER, piezometric: 'alto' })], (d) => delete d.water!.piezometrics),
    verdict: 'reject',
    message: "la variable 'napa': la piezométrica 'alto' no existe en water.piezometrics",
    path: `${VB}/target/piezometric`,
  },
  {
    name: 'el id vacío tampoco existe',
    doc: doc([variable('napa', { ...WATER, piezometric: '' })]),
    verdict: 'reject',
    message: "la variable 'napa': la piezométrica '' no existe en water.piezometrics",
    path: `${VB}/target/piezometric`,
  },
  {
    name: 'sin línea por defecto ni nombre',
    doc: doc([variable('napa', WATER)], (d) => delete d.water!.piezometric_line),
    verdict: 'reject',
    message: "la variable 'napa': water.piezometric_shift requiere water.piezometric_line",
    path: `${VB}/target`,
  },
  {
    name: '`piezometric` con un target de material',
    doc: doc([variable('c', { material: 'm', param: 'cohesion', piezometric: 'alto' })]),
    verdict: 'reject',
    message: "la variable 'c': target.piezometric solo se admite con target.water",
    path: `${VB}/target/piezometric`,
  },
  {
    name: '`piezometric` con un target sísmico',
    doc: doc([variable('k', { seismic: 'kh', piezometric: 'alto' })]),
    verdict: 'reject',
    message: "la variable 'k': target.piezometric solo se admite con target.water",
    path: `${VB}/target/piezometric`,
  },
  {
    name: 'dos variables sobre la misma línea con nombre',
    doc: doc([variable('a', { ...WATER, piezometric: 'alto' }), variable('b', { ...WATER, piezometric: 'alto' })]),
    verdict: 'reject',
    message: "las variables 'a' y 'b' apuntan al mismo campo",
    path: '/analysis/probabilistic/variables/1/target',
  },
  {
    name: 'dos variables sobre la línea por defecto',
    doc: doc([variable('a', WATER), variable('b', { ...WATER, piezometric: null })]),
    verdict: 'reject',
    message: "las variables 'a' y 'b' apuntan al mismo campo",
    path: '/analysis/probabilistic/variables/1/target',
  },
  // F10.9: hu, bbar, bbar_fill, las grillas y la fuente de presión no son variables aleatorias; el texto del motor lleva la causa.
  ...(
    [
      ['hu', 'Hu es un dato de la fuente de presión del material y no una variable aleatoria'],
      ['bbar', 'B̄ es un dato del material y no una variable aleatoria'],
      ['bbar_fill', 'bbar_fill es una opción del material y no una variable aleatoria'],
      ['pore_grid', 'las grillas de presión de poros son datos y no variables aleatorias'],
      ['piezometric', 'la fuente de presión de un material es una elección y no una variable aleatoria (para desplazar una línea usa target.water)'],
    ] as const
  ).map(
    ([param, cause]): Case => ({
      name: `${param} no es una variable aleatoria (param de un material)`,
      doc: doc([variable('x', { material: 'm', param })]),
      verdict: 'reject',
      message: `el parámetro '${param}' de la variable 'x' no admite variables aleatorias en la versión 0.10: ${cause} (admite: ${ALLOWED})`,
      path: `${VB}/target/param`,
    }),
  ),
  // La causa va aunque el documento sea de la 0.9 (el motor la fija en «0.10»: son campos de la 0.10).
  {
    name: 'hu como param en un documento 0.9 lleva la misma causa',
    doc: doc([variable('x', { material: 'm', param: 'hu' })], (d) => {
      d.version = '0.9';
      delete d.water!.piezometrics;
    }),
    verdict: 'reject',
    message: `el parámetro 'hu' de la variable 'x' no admite variables aleatorias en la versión 0.10: Hu es un dato de la fuente de presión del material y no una variable aleatoria (admite: ${ALLOWED})`,
    path: `${VB}/target/param`,
  },
  // K1-02: un param fuera de alcance nombra la versión del documento.
  {
    name: 'phi_r en un documento 0.10 nombra la versión 0.10',
    doc: doc([variable('x', { material: 'm', param: 'phi_r' })]),
    verdict: 'reject',
    message: `el parámetro 'phi_r' de la variable 'x' no admite variables aleatorias en la versión 0.10 (admite: ${ALLOWED})`,
    path: `${VB}/target/param`,
  },
  {
    name: 'phi_r en un documento 0.9 sigue nombrando la versión 0.9',
    doc: doc([variable('x', { material: 'm', param: 'phi_r' })], (d) => {
      d.version = '0.9';
      delete d.water!.piezometrics;
    }),
    verdict: 'reject',
    message: `el parámetro 'phi_r' de la variable 'x' no admite variables aleatorias en la versión 0.9 (admite: ${ALLOWED})`,
    path: `${VB}/target/param`,
  },
  ...(['hu', 'bbar', 'pore_grid', 'pore_grids'] as const).map(
    (water): Case => ({
      name: `target.water "${water}" no es una variable aleatoria`,
      doc: doc([variable('x', { water })]),
      verdict: 'reject',
      message: `la variable 'x': el target water solo admite "piezometric_shift" ('${water}' no es una variable aleatoria: hu, B̄ y las grillas son datos)`,
      path: `${VB}/target`,
    }),
  ),
  // O-4.2: `bbar_fill` es una opción del material: como `target.water` lleva la misma causa que como `param`.
  {
    name: 'target.water \"bbar_fill\" no es una variable aleatoria (la causa de su param)',
    doc: doc([variable('x', { water: 'bbar_fill' })]),
    verdict: 'reject',
    message: 'la variable \'x\': el target water solo admite \"piezometric_shift\" (bbar_fill es una opción del material y no una variable aleatoria)',
    path: `${VB}/target`,
  },
  {
    name: 'target.water desconocido, sin causa',
    doc: doc([variable('x', { water: 'foo' })]),
    verdict: 'reject',
    message: 'la variable \'x\': el target water solo admite "piezometric_shift"',
    path: `${VB}/target`,
  },
  {
    name: 'piezometric "dry" no es una línea',
    doc: doc([variable('x', { ...WATER, piezometric: 'dry' })]),
    verdict: 'reject',
    message: 'la variable \'x\': piezometric "dry" no es una línea (es «sin presión»): no hay nada que desplazar',
    path: `${VB}/target/piezometric`,
  },
  {
    name: 'piezometric "dry" sin water.piezometrics: «dry» se dice antes que «no existe»',
    doc: doc([variable('x', { ...WATER, piezometric: 'dry' })], (d) => delete d.water!.piezometrics),
    verdict: 'reject',
    message: 'la variable \'x\': piezometric "dry" no es una línea (es «sin presión»): no hay nada que desplazar',
    path: `${VB}/target/piezometric`,
  },
];

/** Las cadenas literales de un archivo Rust como expresiones regulares: cada `{…}` de un `format!` es un comodín y el resto es texto exacto. */
function rustMessagePatterns(source: string): RegExp[] {
  const out: RegExp[] = [];
  for (const m of source.matchAll(/"((?:[^"\\]|\\[\s\S])*)"/g)) {
    const text = (m[1] ?? '').replace(/\\\n\s*/g, '').replace(/\\"/g, '"').replace(/\{\{/g, '\u0001').replace(/\}\}/g, '\u0002');
    if (text.replace(/\{[^{}]*\}/g, '').length < 16) continue;
    const pattern = text
      .split(/\{[^{}]*\}/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\u0001/g, '\\{').replace(/\u0002/g, '\\}'))
      .join('.*');
    out.push(new RegExp(`^${pattern}$`));
  }
  return out;
}

const firstError = (d: ModelDoc): { text: string; path: string } | undefined => {
  const e = validateProbabilistic(d)[0];
  return e === undefined ? undefined : { text: e.text, path: e.path };
};

describe('F10.9 · validación local del objetivo piezometric_shift con línea con nombre', () => {
  it('la tabla no repite nombres y cubre aceptación y rechazo', () => {
    expect(new Set(CASES.map((c) => c.name)).size).toBe(CASES.length);
    expect(CASES.filter((c) => c.verdict === 'accept').length).toBeGreaterThanOrEqual(6);
    expect(CASES.filter((c) => c.verdict === 'reject').length).toBeGreaterThanOrEqual(10);
    for (const c of CASES) expect(c.verdict === 'reject', c.name).toBe(c.message !== undefined);
  });

  it('cada mensaje de la tabla sale de un `format!` de prob/validate.rs', () => {
    const patterns = rustMessagePatterns(ENGINE_SOURCE);
    expect(patterns.length).toBeGreaterThan(30);
    const missing = CASES.filter((c) => c.message !== undefined && !patterns.some((p) => p.test(c.message as string))).map((c) => `${c.name}: ${c.message}`);
    expect(missing).toEqual([]);
    // La búsqueda no acepta un texto que el motor no tiene.
    expect(patterns.some((p) => p.test("la variable 'napa': la piezométrica 'x' no existe en water.piezometricas"))).toBe(false);
  });

  describe.each(CASES)('$name', (c) => {
    it(`el editor ${c.verdict === 'reject' ? 'rechaza' : 'acepta'} como el motor`, () => {
      const errors = validateProbabilistic(c.doc);
      expect(errors.length > 0 ? 'reject' : 'accept', errors.map((e) => e.text).join(' | ')).toBe(c.verdict);
      const local = validateLocal(c.doc).filter((i) => i.severity === 'error' && (i.path ?? '').startsWith('/analysis/probabilistic'));
      expect(local.length > 0 ? 'reject' : 'accept', local.map((e) => e.text).join(' | ')).toBe(c.verdict);
    });
    if (c.message !== undefined) {
      it('el primer error es el del motor, en el campo que lo causa', () => {
        expect(firstError(c.doc)).toEqual({ text: c.message, path: c.path });
      });
    }
  });
});

function engineVerdict(model: unknown, bin: string = OGS_BIN as string): { verdict: 'accept' | 'reject' | 'crash'; message: string; out: string } {
  const dir = mkdtempSync(join(tmpdir(), 'ogs-parity-f109-'));
  try {
    const file = join(dir, 'm.ogs.json');
    writeFileSync(file, JSON.stringify(model));
    const r = spawnSync(bin, ['analyze', file], { encoding: 'utf8', maxBuffer: 1 << 28 });
    const out = `${r.stderr}${r.stdout}`;
    const first = out.trim().split('\n')[0] ?? '';
    if (r.status === 0) return { verdict: 'accept', message: '', out };
    const invalid = /^ogs: (InvalidModel|NoSurface): (.*)$/.exec(first);
    if (invalid) return { verdict: 'reject', message: invalid[2] ?? '', out };
    // Sin tolerancia al stub: lo que no es un análisis (0) ni el rechazo del modelo (`InvalidModel`) es un fallo del motor.
    return { verdict: 'crash', message: first, out };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe.skipIf(!haveEngine)(`F10.9 · el binario OGS_BIN dice lo mismo que la tabla (${OGS_BIN})`, () => {
  describe.each(CASES)('$name', (c) => {
    it(`el motor ${c.verdict === 'reject' ? 'rechaza' : 'acepta'}${c.message ? ' con el mismo mensaje' : ''}`, () => {
      const r = engineVerdict(c.doc);
      expect(r.verdict, r.out.slice(0, 400)).toBe(c.verdict);
      if (c.message !== undefined) expect(r.message).toBe(c.message);
    });
  });
});

// F10.9: `pore_grid`, `hu` y `bbar` sueltos en `target` no son campos del objetivo: el motor los rechaza al leer el documento (serde estricto,
// nombrando el campo) y el editor al abrirlo (forma estricta de `ogsJson.ts`), antes de la validación de M2.
describe.each(['pore_grid', 'hu', 'bbar'])('F10.9 · `%s` suelto en target', (key) => {
  const model = (): unknown => JSON.parse(JSON.stringify(doc([variable('x', { ...WATER, [key]: key === 'pore_grid' ? 'g' : 1 })])));

  it('el editor lo rechaza al abrir y nombra el campo', () => {
    const r = openOgsJson(JSON.stringify(model()));
    const unknown = r.issues.filter((i) => i.code === 'io.unknown_field');
    expect(unknown.map((i) => i.path)).toEqual([`${VB}/target/${key}`]);
    expect(unknown[0]?.text).toContain(`«${key}»`);
  });

  it.skipIf(!haveEngine)('el binario OGS_BIN lo rechaza y nombra el campo', () => {
    const r = engineVerdict(model());
    expect(r.verdict, r.out.slice(0, 400)).toBe('reject');
    expect(r.message).toContain(`unknown field \`${key}\``);
  });
});

// J-obs-4 (parte M2): el veredicto de la prueba ya no cuenta un stub como «aceptó». Un binario que responde `not yet implemented: AG-W1a` es `crash`.
describe.skipIf(process.platform === 'win32')('F10.9 · engineVerdict no tolera el stub de AG-W', () => {
  it.each([
    ['not yet implemented: AG-W1a', 101],
    ['ogs: NoValidSurface: no hay superficie', 2],
  ])('un binario que dice «%s» es un fallo, no un caso aceptado', (text, code) => {
    const dir = mkdtempSync(join(tmpdir(), 'ogs-fake-'));
    try {
      const bin = join(dir, 'fake-ogs');
      writeFileSync(bin, `#!/bin/sh\necho '${text}' >&2\nexit ${code}\n`, { mode: 0o755 });
      const r = engineVerdict(CASES[0]?.doc, bin);
      expect(r.verdict).toBe('crash');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('un binario que sale con 0 acepta y uno que rechaza el modelo rechaza con su texto', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ogs-fake-'));
    try {
      const ok = join(dir, 'ok');
      writeFileSync(ok, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      expect(engineVerdict(CASES[0]?.doc, ok).verdict).toBe('accept');
      const bad = join(dir, 'bad');
      writeFileSync(bad, "#!/bin/sh\necho 'ogs: InvalidModel: el texto' >&2\nexit 2\n", { mode: 0o755 });
      expect(engineVerdict(CASES[0]?.doc, bad)).toMatchObject({ verdict: 'reject', message: 'el texto' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
