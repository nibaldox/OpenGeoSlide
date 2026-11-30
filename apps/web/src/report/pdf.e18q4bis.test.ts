// E18q §4 bis (coordinador): qué prueba la identidad y qué no. La identidad (E17f §2 y E18n) compara bytes con `previousRules`; un defecto en
// código común aparece en las dos salidas y da DIFERENTE (a). Cuando la regla nueva y la anterior eligen lo mismo, las salidas son iguales byte a
// byte (b). La figura de un método es la misma en sus operaciones de dibujo, la elija la regla nueva o la anterior (c), para cada método con
// dovelas de dos modelos (circular y polilínea). E18t §1 (RM1C3P-01): las tres salidas de (a) usan la misma compresión; §2 (RM1C3P-02): (c) cubre
// cada método, no solo Bishop.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { MethodReport, Point } from '../engine/types';
import type { ModelDoc } from '../editor/types';
import { buildReportContent, primaryResult } from './content';
import { loadCaseDoc } from './fixtures';
import { m1Fixture, m1Report } from './m1Fixtures';
import { buildReportPdfWith, type FontLoader } from './pdf';
import type { ReportInput } from './types';

// Un gancho en la construcción de jsPDF: la prueba anota cada llamada de dibujo de la instancia (sin tocar el módulo).
const hook = vi.hoisted(() => ({ onDoc: null as null | ((d: Record<string, (...a: unknown[]) => unknown>) => void) }));
vi.mock('jspdf', async (importOriginal) => {
  const mod = await importOriginal<typeof import('jspdf')>();
  class Hooked extends mod.jsPDF {
    constructor(...args: ConstructorParameters<typeof mod.jsPDF>) {
      super(...args);
      hook.onDoc?.(this as unknown as Record<string, (...a: unknown[]) => unknown>);
    }
  }
  return { ...mod, jsPDF: Hooked };
});

const loadFont: FontLoader = async (file) => new Uint8Array(readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url)));
const FIXED = '2026-11-29T12:00:00Z';
const RealDate = Date;

/** Reloj y azar fijos (como los guiones de identidad): jsPDF saca la fecha y el /ID de ellos. */
async function frozen<T>(fn: () => Promise<T>): Promise<T> {
  const t0 = new RealDate(FIXED).getTime();
  const realRandom = Math.random;
  let seed = 12345;
  globalThis.Date = class extends RealDate {
    constructor(value?: string | number | Date) {
      super(value ?? t0);
    }
    static override now(): number {
      return t0;
    }
  } as unknown as DateConstructor;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  try {
    return await fn();
  } finally {
    globalThis.Date = RealDate;
    Math.random = realRandom;
  }
}

type Opts = { previousRules?: boolean; compress?: boolean };

async function pdfBytes(input: ReportInput, opts: Opts = {}): Promise<Uint8Array> {
  return frozen(async () => new Uint8Array(await (await buildReportPdfWith(input, { loadFont, ...opts })).arrayBuffer()));
}

type Op = [string, string];
const DRAW_OPS = ['text', 'line', 'lines', 'rect', 'circle', 'setDrawColor', 'setLineWidth', 'setFillColor', 'setFont', 'setFontSize', 'setTextColor', 'addPage'];

/** Registra las llamadas de dibujo de la instancia; `alter` puede cambiar los argumentos (la inyección de (a) y de (c)). */
async function recordOps(
  input: ReportInput,
  opts: Opts = {},
  alter?: (name: string, args: unknown[]) => unknown[],
): Promise<{ ops: Op[]; bytes: Uint8Array }> {
  const ops: Op[] = [];
  hook.onDoc = (d) => {
    for (const name of DRAW_OPS) {
      const orig = d[name];
      if (typeof orig !== 'function') continue;
      d[name] = (...args: unknown[]) => {
        const a = alter ? alter(name, args) : args;
        ops.push([name, JSON.stringify(a)]);
        return orig.apply(d, a);
      };
    }
  };
  try {
    const bytes = await pdfBytes(input, opts);
    return { ops, bytes };
  } finally {
    hook.onDoc = null;
  }
}

const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** Operaciones de la sección `title` (sus encabezados llevan el número: «3. Sección analizada»), hasta el de la sección siguiente. */
function sectionOps(ops: Op[], input: ReportInput, title: string): Op[] {
  const titles = buildReportContent(input).sections.map((s) => s.title);
  const next = titles[titles.indexOf(title) + 1];
  const headingText = (op: Op): string => {
    const first = (JSON.parse(op[1]) as unknown[])[0];
    return typeof first === 'string' ? first.replace(/^\d+\. /, '') : '';
  };
  const isHeading = (op: Op, t: string | undefined): boolean => op[0] === 'text' && t !== undefined && headingText(op) === t;
  const start = ops.findIndex((op) => isHeading(op, title));
  const end = ops.findIndex((op, i) => i > start && isHeading(op, next));
  if (start < 0 || end < 0) throw new Error(`no se encontró la sección «${title}» o «${next}»`);
  return ops.slice(start, end);
}

/** Modelo pequeño: un material (ninguna tabla de materiales pasa de página) y título corto (el pie sin abreviar). */
function pequeno(input: ReportInput, results = input.results): ReportInput {
  const mat = input.model.materials[0]!;
  return {
    ...input,
    results,
    model: {
      ...input.model,
      meta: { ...input.model.meta, title: 'Talud corto' },
      materials: [mat],
      regions: input.model.regions.filter((r) => r.material === mat.id),
    },
  };
}

// --- Modelos de la prueba (c): un circular (m1Fixture, con `spencer` en otra superficie para distinguir las figuras) y uno de polilínea. ---

/** Resultados de `m1Fixture` con los FS dados y en el orden dado: la regla anterior elige el primero convergido; la nueva, el de menor FS. */
function conFsCircular(fos: Record<string, number>, order: string[]): MethodReport[] {
  const base = m1Report().results;
  return order.map((m) => {
    const r = base.find((x) => x.method === m) as MethodReport;
    return { ...r, method: m, fos: fos[m] as number, surface: m === 'spencer' ? { ...r.surface, r: 30 } : r.surface } as unknown as MethodReport;
  });
}

const POLI_FITTED: Point[] = [[30, 25], [35, 25.520953], [40, 26.973391], [45, 29.525055], [51.29111842105263, 35]];
const POLI_OTRA: Point[] = [[30, 25], [35, 26.4], [40, 28.1], [45, 30.2], [51.29111842105263, 35]];
const POLI_SLICES = Array.from({ length: 4 }, (_, i) => ({
  x_left: POLI_FITTED[i]![0], x_right: POLI_FITTED[i + 1]![0], y_base_left: POLI_FITTED[i]![1], y_base_right: POLI_FITTED[i + 1]![1], y_top_mid: 33, width: 5, alpha: 0.2, base_length: 5.1,
  weight: 100, cohesion: 5, tan_phi: 0.3, pore_pressure: 0, material: 0, weight_extra: 0, h_force: 0, h_moment_base: 0, driving_extra: 0, y_centroid: 0,
}));

/** Entrada de polilínea: el caso V047a con superficie polilínea fija; `morgenstern_price` usa `POLI_FITTED`, `janbu_corrected` otra polilínea. */
function poliBase(): ReportInput {
  const model: ModelDoc = loadCaseDoc('V047a');
  model.version = '0.3';
  model.analysis = { ...model.analysis, search: null, methods: ['morgenstern_price', 'janbu_corrected'], surface: { type: 'polyline', points: POLI_FITTED } };
  return {
    generatedAt: '2026-11-28T10:00:00Z',
    engineName: 'ogs-core 0.1.0',
    model,
    modelSha256: '3'.repeat(64),
    results: [],
    warnings: [],
    checks: [],
    disclaimer: '',
  };
}
function conFsPoli(fos: Record<string, number>, order: string[]): MethodReport[] {
  return order.map((m) => ({
    method: m,
    fos: fos[m] as number,
    status: 'converged',
    iterations: 6,
    lambda: m === 'morgenstern_price' ? 0.31 : null,
    surface: { points: m === 'janbu_corrected' ? POLI_OTRA : POLI_FITTED },
    slices: POLI_SLICES,
    search: null,
    warnings: [],
  }) as unknown as MethodReport);
}

interface Caso {
  nombre: string;
  base: ReportInput;
  metodos: [string, string];
  resultados: (fos: Record<string, number>, order: string[]) => MethodReport[];
}
const CASOS: Caso[] = [
  { nombre: 'circular (m1Fixture)', base: m1Fixture().input, metodos: ['bishop', 'spencer'], resultados: conFsCircular },
  { nombre: 'polilínea (V047a)', base: poliBase(), metodos: ['morgenstern_price', 'janbu_corrected'], resultados: conFsPoli },
];

// Calentamiento: la primera construcción carga jsPDF y las fuentes (consume azar distinto); se descarta.
await pdfBytes(pequeno(m1Fixture().input));

describe('E18q §4 bis (a): un defecto inyectado en código común da DIFERENTE', () => {
  for (const compress of [false, true]) {
    it(`compress=${compress}: con el defecto, las dos salidas difieren de la limpia; sin él, las tres son iguales`, async () => {
      const input = pequeno(m1Fixture().input);
      // Control: las dos reglas eligen lo mismo (`bishop`: primero y de menor FS).
      expect(primaryResult(input.results)?.method).toBe('bishop');
      expect(primaryResult(input.results, true)?.method).toBe('bishop');
      // Las tres salidas con la misma compresión (E18t §1): la limpia, la del espía sin cambios y la de previousRules con el espía sin cambios.
      const limpia = await pdfBytes(input, { compress });
      const espia = await recordOps(input, { compress });
      const espiaPrev = await recordOps(input, { compress, previousRules: true });
      expect(bytesEqual(espia.bytes, limpia)).toBe(true);
      expect(bytesEqual(espiaPrev.bytes, limpia)).toBe(true);
      // La inyección: cada `line` se desplaza 0,3 mm en y1 (la primitiva de las tablas y de la figura, común a las dos reglas).
      const shift = (name: string, args: unknown[]) => (name === 'line' ? [args[0], (args[1] as number) + 0.3, args[2], args[3]] : args);
      const defecto = await recordOps(input, { compress }, shift);
      const defectoPrev = await recordOps(input, { compress, previousRules: true }, shift);
      expect(defecto.ops.some((o) => o[0] === 'line')).toBe(true);
      expect(bytesEqual(limpia, defecto.bytes)).toBe(false);
      // Lo que compara la identidad: la salida con previousRules contra la base (la limpia). Con el defecto no es igual: DIFERENTE.
      expect(bytesEqual(limpia, defectoPrev.bytes)).toBe(false);
    });
  }
});

describe('E18q §4 bis (b): cuando las dos reglas eligen lo mismo, las salidas son iguales byte a byte', () => {
  it('el método que rige es el primero que converge, sin tracción, con un informe sin tablas que pasen de página y título corto: default === previousRules', async () => {
    const input = pequeno(m1Fixture().input);
    expect(input.model.analysis.tension_crack ?? null).toBeNull();
    // Las dos reglas eligen `bishop` (FS 1.412, primero y de menor FS): la figura es la misma.
    expect(input.results[0]!.method).toBe('bishop');
    for (const compress of [false, true]) {
      const dflt = await pdfBytes(input, { compress });
      const prev = await pdfBytes(input, { compress, previousRules: true });
      expect(bytesEqual(dflt, prev), `compress=${compress}`).toBe(true);
    }
  });
});

// Desplaza en y (7 mm) las primitivas de la figura; las de las tablas también, pero la comparación se hace sobre la sección de la figura.
const desplazaY = (name: string, args: unknown[]): unknown[] => {
  const yArg: Record<string, number> = { line: 1, lines: 2, circle: 1, rect: 1 };
  const i = yArg[name];
  if (i === undefined) return args;
  const copia = [...args];
  copia[i] = (copia[i] as number) + 7;
  return copia;
};

describe('E18q §4 bis (c): la figura de cada método es la misma, elija la regla nueva o la anterior', () => {
  for (const caso of CASOS) {
    const [m1, m2] = caso.metodos;
    for (const [M, O] of [[m1, m2], [m2, m1]] as const) {
      it(`${caso.nombre}: la figura de «${M}» es la misma con la regla anterior (solo) y con la nueva (solo); «${O}» da otra`, async () => {
        // «M» tiene FS 1,6 en las dos entradas. Con [M 1,6, O 1,4] la regla anterior elige M (primero) y la nueva O (menor FS);
        // con [O 1,8, M 1,6] la anterior elige O (primero) y la nueva M (menor FS). Así M lo elige solo una regla en cada entrada.
        const anterior = pequeno(caso.base, caso.resultados({ [M]: 1.6, [O]: 1.4 }, [M, O]));
        const nueva = pequeno(caso.base, caso.resultados({ [M]: 1.6, [O]: 1.8 }, [O, M]));
        expect(primaryResult(anterior.results)?.method).toBe(O);
        expect(primaryResult(anterior.results, true)?.method).toBe(M);
        expect(primaryResult(nueva.results)?.method).toBe(M);
        expect(primaryResult(nueva.results, true)?.method).toBe(O);
        const titulo = 'Sección analizada';
        const figAnterior = sectionOps((await recordOps(anterior, { previousRules: true })).ops, anterior, titulo);
        const figNueva = sectionOps((await recordOps(nueva)).ops, nueva, titulo);
        expect(figAnterior.length).toBeGreaterThan(20);
        expect(figAnterior).toEqual(figNueva);
        // Control: con la regla nueva, `anterior` dibuja O: sus operaciones de figura no son las de M.
        const figO = sectionOps((await recordOps(anterior)).ops, anterior, titulo);
        expect(figO).not.toEqual(figAnterior);
        // Control negativo: un desplazamiento solo de la figura que elige la regla nueva debe distinguirse de la de la regla anterior.
        const figDesplazada = sectionOps((await recordOps(nueva, {}, desplazaY)).ops, nueva, titulo);
        expect(figDesplazada).not.toEqual(figAnterior);
      });
    }
  }
});
